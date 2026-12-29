"""Display copies of reviewed organ masks in the body map and its scan preview.

Input mask axes are head-to-foot, posterior, left. The illustration uses a
piecewise level map. Keep the true source mesh in Scans for private cases.
"""
from base64 import b64encode

import fast_simplification
import numpy as np
from scipy import ndimage as ndi
from skimage.measure import approximate_polygon, find_contours, marching_cubes


def contour(mask):
    """Trace the original label independently from the smoothed 3D surface."""
    paths = []
    for line in find_contours(np.pad(mask, 1), 0.5):
        if len(line) < 6:
            continue
        xy = (approximate_polygon(line, tolerance=.55)[:, ::-1] - .5)
        xy *= 256 / np.array(mask.shape[::-1])
        paths.append(xy.round(1).ravel().tolist())
    return paths


def surface(mask, spacing, rows, levels, sigma_mm=1.6):
    """Compact triangle buffers with coordinates in the 1800-unit body view."""
    bounds = ndi.find_objects(mask, max_label=1)[0]
    if not bounds:
        raise ValueError('Empty outline')
    crop = tuple(slice(max(0, b.start-4), min(n, b.stop+4)) for b, n in zip(bounds, mask.shape))
    step = np.asarray(spacing)
    field = ndi.gaussian_filter(mask[crop], sigma_mm/step, output=np.float32, mode='nearest')
    vertices, faces, _, _ = marching_cubes(field, .5, gradient_direction='ascent', allow_degenerate=False)
    vertices = (vertices + [b.start for b in crop]) * step
    if len(faces) > 16000:
        vertices, faces = fast_simplification.simplify(vertices, faces, target_count=16000, agg=6)
    if len(vertices) > 65535 or not len(faces):
        raise ValueError('Invalid surface size')
    # Non-shrinking display smoothing, never used for the 2D contours.
    edges = np.vstack((faces[:, [0,1]], faces[:, [1,2]], faces[:, [2,0]])).T
    a, b = np.hstack((edges, edges[::-1]))
    degree = np.bincount(a, minlength=len(vertices))[:, None]
    for _ in range(5):
        for weight in (.46, -.48):
            total = np.column_stack([np.bincount(a, weights=x[b], minlength=len(vertices)) for x in vertices.T])
            vertices += weight*(total/np.maximum(degree,1)-vertices)
    k, r, c = vertices.T
    x = c - step[2]*(mask.shape[2]-1)*.5
    y = (1-np.interp(k/step[0], rows, levels))*1800
    z = step[1]*(mask.shape[1]-1)*.5-r
    xyz = np.column_stack([x,y,z])
    if not np.isfinite(xyz).all() or np.max(np.abs(xyz)) >= 2047:
        raise ValueError('Outside the display grid')
    # The display transform reverses the input winding.
    indices = faces
    return dict(points=b64encode(np.rint(xyz*16).astype('<i2').tobytes()).decode(),
                triangles=b64encode(indices.astype('<u2').tobytes()).decode())


def mapped(label, mask, series, levels):
    """Include a personal outline only if one verified sweep covers it in full."""
    refs = [(idx, l) for idx,l in enumerate(levels) if l['series']==series['id']]
    if not refs:
        return None
    mask = mask[::-1].astype(bool)
    z = np.where(mask.any(axis=(1,2)))[0]
    if not len(z):
        return None
    refs = [(i,l) for i,l in refs if z[0] <= len(mask)-l['slice'] <= z[-1]]
    rows = [len(mask)-l['slice'] for _,l in refs]
    if (len(rows)<3 or rows!=list(range(z[0],z[-1]+1))
            or refs[-1][0]-refs[0][0]+1!=len(refs) or any(l.get('gap') for _,l in refs[1:])):
        return None
    spacing = np.linalg.norm(np.array(series['affine'])[:3,:3], axis=0)
    # This layer assumes a centred scan. Do not mix multiple unregistered stacks.
    if np.prod(np.array(mask.shape)*spacing) <= 0:
        return None
    outlines = {str(i):contour(mask[k]) for k,(i,l) in zip(rows,refs)}
    outlines = {k:v for k,v in outlines.items() if v}
    if not outlines:
        return None
    try:
        display = surface(mask, spacing, rows, [l['level'] for _,l in refs], sigma_mm=.8)
    except (ValueError,RuntimeError):
        return None
    return dict(name=label, series=series['id'], paths=outlines, **display)
