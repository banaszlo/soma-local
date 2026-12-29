"""Build a self-contained, private atlas using a reviewed answer from your own AI."""
import argparse
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import stat
import sys

import numpy as np
from PIL import Image

from tools.atlas import body_layers, overview, reports, scans, surfaces

ROOT = Path(__file__).resolve().parent
LIMIT = 170 * 1024 * 1024
REF = re.compile(r'\b(?:series|seria|serii)\s*#?(\d+)[\s,;:/-]+(?:image|instance|obraz|obrazek|instance number|img)\s*#?(\d+)\b', re.I)


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


def private_dir(path):
    if path.is_symlink() or getattr(path.lstat(), 'st_file_attributes', 0) & 0x400:
        raise ValueError('Use ordinary private directories outside the project.')
    base = path.resolve(strict=True)
    if base == ROOT or ROOT in base.parents or not base.is_dir():
        raise ValueError('Use a separate case directory outside this project.')
    return base


def read_private(path, limit):
    mode = path.lstat().st_mode
    if not stat.S_ISREG(mode) or not mode & 0o444 or not 0 < path.stat().st_size <= limit:
        raise ValueError('Invalid, empty, unreadable or oversized input file.')
    return path.read_bytes()


def save(path, text):
    # Exclusive creation prevents following a link or overwriting an earlier result.
    with path.open('x', encoding='utf-8') as f:
        f.write(text)


def make_request(folder):
    stacks, warnings = scans.load_scans(private_dir(folder / 'scans'))
    texts = reports.extract_reports(private_dir(folder / 'reports'))
    catalog, frames = [], {}
    signature = hashlib.sha256()
    for s in stacks:
        p = s['pixels']
        affine = s['affine']
        if not np.isfinite(p).all():
            raise ValueError('Invalid intensities.')
        signature.update(memoryview(np.ascontiguousarray(p)).cast('B'))
        signature.update(encode([s['frame'], s['inverted'], None if affine is None else affine.tolist()]).encode())
        key = frames.setdefault(s['frame'], 'F' + str(len(frames)+1)) if s['frame'] else ''
        catalog.append({**{k:s[k] for k in ('id','date','number','description','instances','plane')},
                        'shape':list(p.shape), 'frame_group':key, 'regular_grid':affine is not None})
    request = dict(reports=texts, series=catalog, warnings=warnings)
    signature.update(encode(request).encode())
    request['case_id'] = signature.hexdigest()
    return request, stacks


def unique_keys(pairs):
    if len(dict(pairs)) != len(pairs):
        raise ValueError('Duplicate JSON keys.')
    return dict(pairs)


def check(request, answer):
    if not isinstance(answer, dict) or set(answer) != {'case_id','series','findings'}:
        raise ValueError('Return case_id, series and findings only.')
    if answer['case_id'] != request['case_id']:
        raise ValueError('The analysis is for different input. Prepare the case again.')
    selected = answer['series']
    catalog = {s['id']:s for s in request['series']}
    if (not isinstance(selected,list) or not 1 <= len(selected) <= 24
            or not all(isinstance(s,str) and s in catalog for s in selected)
            or len(set(selected)) != len(selected)):
        raise ValueError('Choose 1 to 24 different catalog series.')
    texts = {r['id']:r for r in request['reports']}
    findings = reports.validate(request['reports'],answer['findings'])
    for item in findings:
        for record in item['history']:
            if 'series' not in record:
                continue
            # The AI may only connect a quote to one unambiguous DICOM instance.
            refs = REF.findall(record['quote'])
            if len(refs) != 1 or record['series'] not in selected:
                raise ValueError('Drop the link or quote exactly one explicit series and image reference.')
            number, instance = refs[0]
            day = texts[record['report']]['date']
            candidates = [(s['id'],i+1) for s in catalog.values() if s['date']==day and s['number']==number
                          for i,n in enumerate(s['instances']) if n==int(instance)]
            if candidates != [(record['series'],record['slice'])]:
                raise ValueError('Image reference is ambiguous or inconsistent. Omit series and slice.')
    return findings


def previews(pixels, inverted):
    lo, hi = np.percentile(pixels.ravel()[::max(1,pixels.size//500000)], [0.2,99.95])
    if not hi > lo:
        lo, hi = float(pixels.min()), float(pixels.max())
    scale = 255 / max(hi-lo, 1e-8)
    for frame in pixels:
        grey = np.clip((frame.astype(float)-lo)*scale,0,255).astype('uint8')
        image = Image.fromarray(255 - grey if inverted else grey)
        image.thumbnail((600,600),Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        image.save(buf, 'JPEG', quality=91)
        yield base64.b64encode(buf.getvalue()).decode('ascii')


def outlines(folder, case_id, s):
    parent = folder/'masks'
    if not parent.exists():
        return
    sub = private_dir(parent)/case_id
    if not sub.exists():
        raise ValueError('No masks for this case. Check your case ID.')
    for file in sorted(private_dir(sub).glob(s['id']+'--*.npy')):
        label = file.stem.split('--',1)[1]
        if not re.fullmatch(r'[\w -]{1,48}', label):
            raise ValueError('Use a short outline label with letters, digits or spaces.')
        raw = read_private(file, s['pixels'].size + 4096)
        mask = np.load(io.BytesIO(raw), allow_pickle=False)
        if not isinstance(mask,np.ndarray) or mask.dtype not in (np.uint8, np.bool_):
            raise ValueError('Outline must be a binary uint8 or boolean array.')
        yield label,mask


def make_atlas(folder, request, stacks, answer, synthetic=False):
    findings = check(request,answer)
    dates = {r['id']:r['date'] for r in request['reports']}
    warnings = list(request['warnings'])
    catalog = {s['id']:s for s in request['series']}
    data, size = [], 0
    selected = [s for s in stacks if s['id'] in answer['series']]
    grids = [dict(catalog[s['id']], affine=s['affine'], images=[None]*len(s['pixels'])) for s in selected]
    levels = overview.load(folder,request['case_id'],grids)
    organs = []
    for s in selected:
        sid = s['id']
        entry = dict(catalog[sid], images=[], surfaces=[], affine=None)
        for img in previews(s['pixels'], s['inverted']):
            size += len(img)
            if size > LIMIT:
                raise ValueError('This atlas would be too large. Select fewer series.')
            entry['images'].append(img)
        affine = s['affine']
        if affine is not None:
            entry['affine'] = affine.tolist()
            try:
                entry['surfaces'].append(dict(label='Signal boundary', **surfaces.mesh(s['pixels'],affine)))
            except ValueError:
                warnings.append(sid+' has no reliable surface. Inspect the slices.')
            for label,mask in outlines(folder, request['case_id'], s):
                if len(entry['surfaces']) >= 12:
                    raise ValueError('Too many outlines in one series.')
                if label == 'Signal boundary':
                    raise ValueError('Use a distinct label for each mask.')
                entry['surfaces'].append(dict(label=label, **surfaces.mesh(s['pixels'],affine,mask)))
                if levels and not synthetic:
                    layer = body_layers.mapped(label, mask, entry, levels)
                    if layer:
                        organs.append(layer)
                        size += len(encode(layer))
                    else:
                        warnings.append(sid+' · '+label+' is only available in Scans. Check the mapped range.')
        elif any(True for _ in outlines(folder, request['case_id'], s)):
            raise ValueError('An outline requires a regular series.')
        size += len(encode(entry['surfaces']))
        if size > LIMIT:
            raise ValueError('This atlas would be too large. Select fewer series or masks.')
        data.append(entry)
    used = {h['report'] for f in findings for h in f['history']}
    if len(used) < len(dates):
        warnings.append('Some supplied reports are not cited in the summary.')
    payload = dict(organs=organs, dates=dates, series=data, seriesCount=len(stacks), findings=findings, overview=levels,
                   warnings=warnings, synthetic=synthetic)
    template = (ROOT/'tools/atlas/view.html').read_text(encoding='utf-8')
    if template.count('__SOMA_DATA__') != 1:
        raise ValueError('Missing atlas template.')
    safe = encode(payload).replace('<',r'\u003c').replace('>',r'\u003e').replace('&',r'\u0026')
    save(folder/'Soma Atlas.html',template.replace('__SOMA_DATA__',safe))
    print(f"Built Soma Atlas.html with {len(data)} of {len(stacks)} series, {len(findings)} topics, "
          f"{sum(len(s['surfaces']) for s in data)} surfaces and {len(warnings)} review notes.")


def example(folder):
    sample = ROOT/'dist/example.zip'
    if hashlib.sha256(sample.read_bytes()).hexdigest() != '053cbc4ac611a056d2932322c802342213363a037da798a832bab29e8bee34d0':
        raise ValueError('Unexpected demonstration archive.')
    (folder/'scans').mkdir()
    shutil.copyfile(sample,folder/'scans/example.zip')
    (folder/'reports').mkdir()
    for y in (2022,2024,2026):
        name = f'{y}-05-04.txt'
        shutil.copyfile(ROOT/'samples/reports'/name,folder/'reports'/name)


def execute(action, folder):
    if action=='rehearsal':
        if ROOT in folder.resolve().parents:
            raise ValueError('Choose a new directory outside the project.')
        folder.mkdir(mode=0o700)
        example(folder)
    folder = private_dir(folder)
    request, stacks = make_request(folder)
    if action in ('rehearsal','prepare'):
        save(folder/'request.json',json.dumps(request, ensure_ascii=False, indent=2))
        print(f"Private request.json ready. {len(stacks)} series, {len(request['reports'])} reports.")
        for warning in request['warnings']:
            print(warning)
        if action=='prepare':
            return
        answer = json.loads((ROOT/'samples/response.json').read_text(encoding='utf-8'))
        answer['case_id'] = request['case_id']
        save(folder/'analysis.json',json.dumps(answer,indent=2))
        save(folder/'overview.json', json.dumps(dict(case_id=request['case_id'],reviewed=True,
             segments=[dict(series='S003',region='Head',first=48,last=1,top=0.005,bottom=0.105)]),indent=2))
        # Exact artificial insert masks from the equations used in tests/generate.py.
        mask_dir = folder/'masks'/request['case_id']
        mask_dir.mkdir(parents=True)
        z,y,x = np.ogrid[:48,:240,:240]
        for s, radius in zip(stacks,(5,9,13)):
            sphere = (x-81.5)**2+(y-123.5)**2+((z-24)*3.6)**2 <= radius**2
            np.save(mask_dir/(s['id']+'--Test insert.npy'),sphere)
    answer = json.loads(read_private(folder/'analysis.json',4*1024*1024).decode('utf-8'),
                        object_pairs_hook=unique_keys)
    if action=='check':
        check(request,answer)
        print('Structural checks passed. Verify the interpretation and every link against the originals.')
        return
    make_atlas(folder, request, stacks, answer, action=='rehearsal')


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['rehearsal','prepare','check','build'])
    parser.add_argument('folder',type=Path,help='Private case directory outside the repository')
    args = parser.parse_args()
    try:
        execute(args.action,args.folder)
    except FileExistsError:
        sys.exit('Output exists. Preserve it and choose a new case or move the prior output aside.')
    except OSError:
        sys.exit('Check case layout, file permissions and free space.')
    except (UnicodeError,json.JSONDecodeError):
        sys.exit('Use valid UTF-8 text and strict JSON.')
    except ValueError as exc:
        sys.exit(str(exc))


if __name__ == '__main__':
    main()
