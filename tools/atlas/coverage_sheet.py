"""Plan a body sweep locally after running soma.py prepare."""
import argparse
from html import escape
import json
import os
from pathlib import Path
import sys

import numpy as np

import soma
from tools.atlas import overview


PAGE = """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'">
<title>Soma · MRI coverage</title>
<style>
body{background:#f6f5f2;color:#182f36;font:15px/1.5 system-ui;margin:3vw auto;padding:0 4vw;max-width:1160px}
h1,h2,p{margin:0 0 8px}h2{font-size:18px}strong{color:#007584}p,small{color:#52676b}
article{background:white;border-radius:20px;margin-top:18px;padding:20px}
section{display:flex;gap:8px;overflow:auto}figure{min-width:129px;max-width:300px;flex:1;margin:0}
img{display:block;width:100%;aspect-ratio:1;object-fit:contain;background:black;border-radius:9px}
figcaption{text-align:center;font-size:13px;font-variant-numeric:tabular-nums;margin-top:4px}
</style><body>
<strong>Soma · Private worksheet</strong><h1>MRI coverage</h1>
<p>Choose one exam date for the body slider. Check the original images for landmarks, motion, gaps and overlap.
Compare heights only within the same known scanner frame. A geometry check alone cannot confirm alignment.</p>
<p>Numbers below are positions in the prepared series, starting at 1. Candidates appear head to foot.
Review these sample views before creating overview.json. Keep this page private.</p>
"""


def row(item, stack):
    n, rows, columns = item['shape']
    affine = stack['affine']
    spacing = 'Unknown spacing'
    if affine is not None:
        spacing = f'{np.linalg.norm(affine[:3,0]):.2f} mm between slices'
    indices = np.rint(np.linspace(0, n-1, min(n, 5))).astype(int)
    try:
        if not item['date']:
            raise ValueError('Missing exam date.')
        z, step, _ = overview._geometry(dict(item, affine=affine, images=[None]*n))
    except ValueError as exc:
        status = 'Detail only · ' + escape(str(exc))
    else:
        status = f'<strong>Slider candidate</strong> · Approx. height {z+step*(n-1):.1f} to {z:.1f} mm'
        indices = indices[::-1]
    title = ' · '.join(escape(s) for s in (item['date'] or 'Undated', item['id'], item['description'], item['plane']))
    frame = escape(item['frame_group'] or 'unknown')
    images = soma.previews(stack['pixels'][indices], stack['inverted'])
    cards = ''.join(f'<figure><img alt="Slice {i+1}" loading="lazy" src="data:image/jpeg;base64,{img}">'
                    f'<figcaption>Slice {i+1}</figcaption></figure>' for i, img in zip(indices, images))
    return (f'<article><h2>{title}</h2><p>{status}<br>{n} slices · {rows} × {columns} pixels · '
            f'{spacing} · Frame {frame}</p><section>{cards}</section></article>')


def build(folder):
    folder = soma.private_dir(folder)
    request = json.loads(soma.read_private(folder/'request.json', 32*1024*1024).decode('utf-8'),
                         object_pairs_hook=soma.unique_keys)
    current, stacks = soma.make_request(folder)
    if request != current:
        raise ValueError('This request no longer matches the case. Prepare a fresh case.')
    parts = [PAGE] + [f'<p>{escape(w)}</p>' for w in current['warnings']]
    for item, stack in zip(current['series'], stacks, strict=True):
        parts.append(row(item, stack))
        if sum(map(len, parts)) > soma.LIMIT:
            raise ValueError('Too many previews. Prepare a smaller selection.')
    soma.save(folder/'Coverage.html', '\n'.join(parts) + '</body></html>')


if __name__ == '__main__':
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    try:
        build(parser.parse_args().folder)
    except FileExistsError:
        sys.exit('Coverage.html already exists. Preserve it and use a fresh folder.')
    except (OSError, ValueError, RecursionError):
        sys.exit('Check private folder access, request.json and unchanged source files. Run prepare in a fresh case if needed.')
    print('Open Coverage.html locally. Review coverage before making a body map.')
