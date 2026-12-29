"""Propose organ outlines offline, then import only those a person has reviewed."""
import argparse
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

import soma


# Subset of the total_mr label map. Check against the installed package before use.
ORGANS = dict(spleen=1, kidney_right=2, kidney_left=3, gallbladder=4, liver=5,
              stomach=6, pancreas=7, lung_left=10, lung_right=11, urinary_bladder=16,
              vertebrae=19, spinal_cord=21, heart=22, aorta=23, brain=50)
TRAINER = 'nnUNetTrainer_2000epochs_NoMirroring__nnUNetPlans__3d_fullres'
WEIGHTS = {
    'Dataset850_TotalSegMRI_part1_organs_1088subj': '8577a4c22b5cc43e9ccc5fa6203451ee4b22f54000bf16cfc1c5625439861129',
    'Dataset851_TotalSegMRI_part2_muscles_1088subj': '87d29b95c7e0db6cc402d773e58c24386ab1c40bc6d4923cd8144795bfebb2a0',
}

# Run only the image and its geometry in the model's separate Python environment.
# The built-in downloader also removes old model directories. Disable it entirely.
WORKER = """
from importlib.metadata import version
import json
import sys
import numpy as np
import nibabel as nib

if version('TotalSegmentator') != '2.18.0':
    raise ValueError('Check model version')
from totalsegmentator import python_api as api

def offline(task):
    if task not in (850, 851):
        raise ValueError('Unexpected model')
api.download_pretrained_weights = offline
for label, value in json.loads(sys.argv[1]).items():
    if api.class_map['total_mr'].get(value) != label:
        raise ValueError('Unexpected label map')

pixels = np.load('pixels.npy', allow_pickle=False)
affine = np.load('affine.npy', allow_pickle=False)
image = nib.Nifti1Image(pixels, affine)
out = api.totalsegmentator(image, task='total_mr', device='cpu', ml=True,
                          nr_thr_resamp=1, nr_thr_saving=1, quiet=True)
np.save('prediction.npy', np.asanyarray(out.dataobj), allow_pickle=False)
np.save('grid.npy', out.affine, allow_pickle=False)
"""


def check_weights(weights):
    for name, digest in WEIGHTS.items():
        matches = [p for p in weights.iterdir() if name[:10] in p.name]
        if matches != [weights/name]:
            raise ValueError('Use a folder with exactly one copy of each required MRI model.')
        model = weights/name/TRAINER
        for file in ('plans.json', 'dataset.json'):
            json.loads(soma.read_private(model/file, 8*1024*1024))
        checkpoint = model/'fold_0/checkpoint_final.pth'
        if not checkpoint.is_file() or not checkpoint.stat().st_mode & 0o444:
            raise ValueError('Missing or unreadable local MRI model.')
        with checkpoint.open('rb') as f:
            if hashlib.file_digest(f, 'sha256').hexdigest() != digest:
                raise ValueError('Unrecognized MRI model. Check the original total_mr download.')


def infer(case, stack, python, weights):
    weights = weights.resolve(strict=True)
    check_weights(weights)
    # DICOM: slice, row, column -> left, posterior, superior in mm.
    # NIfTI: column, row, slice -> right, anterior, superior in mm.
    affine = np.diag([-1, -1, 1, 1]) @ stack['affine'][:, [2, 1, 0, 3]]
    # Keep model inputs in the case. Its worker sockets require short paths
    # even if a case is nested deep in the user's home directory.
    with (tempfile.TemporaryDirectory(dir=case) as tmp,
          tempfile.TemporaryDirectory(dir='/tmp' if os.name == 'posix' else None) as scratch):
        work = Path(tmp)
        soma.save(work/'config.json', soma.encode(dict(send_usage_stats=False,
                  statistics_disclaimer_shown=True, prediction_counter=0, totalseg_id='local')))
        np.save(work/'pixels.npy', stack['pixels'].T, allow_pickle=False)
        np.save(work/'affine.npy', affine, allow_pickle=False)
        env = dict(os.environ, TOTALSEG_HOME_DIR=tmp, TOTALSEG_WEIGHTS_PATH=str(weights),
                   TMPDIR=scratch, TEMP=scratch, TMP=scratch, HF_HUB_OFFLINE='1')
        subprocess.run([python.absolute(), '-IB', '-c', WORKER, soma.encode(ORGANS)],
                       cwd=work, env=env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        grid = np.load(work/'grid.npy', allow_pickle=False)
        if grid.shape != affine.shape or not np.allclose(grid, affine, atol=1e-4, rtol=0):
            raise ValueError('The predicted outlines changed image coordinates.')
        return np.load(work/'prediction.npy', allow_pickle=False).T


REVIEW = """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<title>Soma · Organ review</title>
<style>
body{font:16px/1.5 system-ui;color:#172e35;background:#f6f5f2;max-width:760px;margin:3vh auto;padding:0 16px}
strong{color:#007584}h1{font-size:26px;margin:5px 0}div{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
select,input{font:inherit;accent-color:#007584;padding:7px}input[type=range]{flex:1}
canvas{background:black;display:block;margin:16px auto;max-height:62vh;max-width:100%;border-radius:16px}
</style><body><strong>Soma · Private review · __SID__</strong>
<h1>Check the proposed outline</h1>
<p>Inspect every level against the original scan, including both ends and the correct side.
These automatic proposals may be incomplete or wrong. Nothing on this page is approved.</p>
<div><select id="organ" aria-label="Organ"></select><label><input id="show" type="checkbox" checked> Overlay</label></div>
<canvas id="canvas"></canvas><div><input id="level" type="range" min="1" aria-label="Slice"><output id="count"></output></div>
<script>
const data=__DATA__, el=name=>document.getElementById(name)
const canvas=el('canvas'), ctx=canvas.getContext('2d'), organ=el('organ'), level=el('level')
level.max=data.images.length
for(const key of Object.keys(data.labels))organ.add(new Option(key,key))
let rev=0
async function render(){
 const id=++rev, n=Number(level.value)-1
 const scan=new Image(), mask=new Image()
 scan.src='data:image/jpeg;base64,'+data.images[n]
 mask.src='data:image/png;base64,'+data.masks[n]
 await Promise.all([scan.decode(),mask.decode()])
 if(id!==rev)return
 canvas.width=scan.width
 canvas.height=scan.height
 canvas.style.aspectRatio=String(data.ratio)
 canvas.style.width=Math.min(740,innerHeight*.60*data.ratio)+'px'
 canvas.style.height='auto'
 ctx.imageSmoothingEnabled=false
 ctx.drawImage(mask,0,0,canvas.width,canvas.height)
 const ids=ctx.getImageData(0,0,canvas.width,canvas.height).data
 ctx.drawImage(scan,0,0)
 if(el('show').checked){
   const image=ctx.getImageData(0,0,canvas.width,canvas.height)
   for(let i=0;i<ids.length;i+=4)if(ids[i]===data.labels[organ.value][0]){
     image.data[i]*=.38
     image.data[i+1]=image.data[i+1]*.38+145
     image.data[i+2]=image.data[i+2]*.38+158
   }
   ctx.putImageData(image,0,0)
 }
 el('count').textContent='Slice '+(n+1)+' / '+level.max
}
level.oninput=el('show').onchange=render
organ.onchange=()=>{level.value=data.labels[organ.value][1];render()}
organ.onchange()
</script></body></html>"""


def review(stack, labels):
    spacing = np.linalg.norm(stack['affine'][:3, :3], axis=0)
    ratio = labels.shape[2]*spacing[2]/(labels.shape[1]*spacing[1])
    choices = {}
    for key, code in ORGANS.items():
        area = np.count_nonzero(labels == code, axis=(1, 2))
        if area.any():
            choices[key] = [code, int(area.argmax())+1]
    if not choices:
        raise ValueError('No supported structures were proposed for this series.')
    images, masks, size = [], [], 0
    for image, plane in zip(soma.previews(stack['pixels'], stack['inverted']), labels, strict=True):
        buf = io.BytesIO()
        thumb = Image.fromarray(plane)
        thumb.thumbnail((600, 600), Image.Resampling.NEAREST)
        thumb.save(buf, 'PNG')
        masks.append(base64.b64encode(buf.getvalue()).decode('ascii'))
        images.append(image)
        size += len(masks[-1]) + len(image)
        if size > soma.LIMIT:
            raise ValueError('Series too large for a review page.')
    data = dict(labels=choices, images=images, masks=masks, ratio=ratio)
    return REVIEW.replace('__SID__', stack['id']).replace('__DATA__', soma.encode(data))


def subdir(path, create):
    if create:
        path.mkdir(mode=0o700, exist_ok=True)
    return soma.private_dir(path)


def run(folder, sid, *, python=None, weights=None, reviewed=None):
    folder = soma.private_dir(folder)
    request, stacks = soma.make_request(folder)
    if json.loads(soma.read_private(folder/'request.json', 32*1024*1024),
                  object_pairs_hook=soma.unique_keys) != request:
        raise ValueError('First prepare a fresh case with unchanged inputs.')
    analysis = json.loads(soma.read_private(folder/'analysis.json', 4*1024*1024),
                          object_pairs_hook=soma.unique_keys)
    soma.check(request, analysis)
    if sid not in analysis['series']:
        raise ValueError('Choose a series selected in analysis.json.')
    stack = next(s for s in stacks if s['id'] == sid)
    if stack['affine'] is None or min(stack['pixels'].shape) < 3 or stack['inverted']:
        raise ValueError('Choose a regular, non-inverted MRI series.')
    case_id = request['case_id']
    propose = reviewed is None
    root = subdir(folder/'proposals', propose)
    parent = subdir(root/case_id, propose)
    path = parent/sid
    if propose:
        if path.exists():
            raise FileExistsError
        labels = infer(folder, stack, python, weights)
        if labels.dtype != np.uint8 or labels.shape != stack['pixels'].shape or labels.max() > 50:
            raise ValueError('Unexpected model output grid or labels.')
        page = review(stack, labels)
        path.mkdir(mode=0o700)
        with (path/'labels.npy').open('xb') as f:
            np.save(f, labels, allow_pickle=False)
        soma.save(path/'Review.html', page)
        soma.save(path/'review.json', soma.encode(dict(case_id=case_id, series=sid,
                  labels=hashlib.sha256(labels.tobytes()).hexdigest(),
                  page=hashlib.sha256(page.encode()).hexdigest())))
        return

    path = soma.private_dir(path)
    blob = soma.read_private(path/'labels.npy', stack['pixels'].size+4096)
    labels = np.load(io.BytesIO(blob), allow_pickle=False)
    page = soma.read_private(path/'Review.html', soma.LIMIT+1024*1024)
    receipt = json.loads(soma.read_private(path/'review.json', 4096), object_pairs_hook=soma.unique_keys)
    if (not isinstance(labels, np.ndarray) or labels.dtype != np.uint8
            or labels.shape != stack['pixels'].shape or
            receipt != dict(case_id=case_id, series=sid, labels=hashlib.sha256(labels.tobytes()).hexdigest(),
                            page=hashlib.sha256(page).hexdigest())):
        raise ValueError('The proposals or review page changed. Review a new case.')
    if (not reviewed or len(set(reviewed)) != len(reviewed)
            or any(k not in ORGANS or not np.any(labels == ORGANS[k]) for k in reviewed)):
        raise ValueError('Select distinct, present structures that you have checked.')
    dest = subdir(subdir(folder/'masks', True)/case_id, True)
    paths = {k:dest/(sid+'--'+k.replace('_', ' ').capitalize()+'.npy') for k in reviewed}
    if any(p.exists() or p.is_symlink() for p in paths.values()):
        raise FileExistsError
    if len(list(dest.glob(sid+'--*.npy'))) + len(paths) > 11:
        raise ValueError('Use at most 11 outlines per series.')
    for key, target in paths.items():
        with target.open('xb') as f:
            np.save(f, labels == ORGANS[key], allow_pickle=False)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['propose', 'approve'])
    parser.add_argument('folder', type=Path)
    parser.add_argument('series')
    parser.add_argument('--python', type=Path, help='Python in the separate TotalSegmentator environment')
    parser.add_argument('--weights', type=Path, help='Local model directory with Dataset850 and Dataset851')
    parser.add_argument('--reviewed', nargs='+', choices=ORGANS, help='Import only these human-reviewed labels')
    args = parser.parse_args()
    if args.action == 'propose':
        if not args.python or not args.weights or args.reviewed:
            parser.error('Use --python and --weights to propose outlines.')
    elif not args.reviewed or args.python or args.weights:
        parser.error('Use --reviewed with approved labels only.')
    try:
        run(args.folder, args.series, python=args.python, weights=args.weights, reviewed=args.reviewed)
    except FileExistsError:
        sys.exit('Output exists. Preserve it and use a fresh case.')
    except subprocess.CalledProcessError:
        sys.exit('Local inference failed. Check TotalSegmentator 2.18.0, model files and memory.')
    except (OSError, EOFError, ValueError, RecursionError):
        sys.exit('Check access, unchanged inputs, case selection, geometry, models and review files.')
    print('Open proposals/<case_id>/<series>/Review.html locally.' if args.action == 'propose'
          else 'Reviewed outlines imported. Build the atlas to see the surfaces.')


if __name__ == '__main__':
    main()
