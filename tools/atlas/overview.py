"""Expand reviewed head-to-foot navigation segments into actual source slices."""
import json
import stat
from datetime import date

import numpy as np


REGIONS = ('Head', 'Neck', 'Chest', 'Abdomen', 'Pelvis', 'Thighs', 'Knees', 'Lower legs', 'Feet')


def _unique(items):
    if len(dict(items)) != len(items):
        raise ValueError('Duplicate key in overview.json.')
    return dict(items)


def _read(folder):
    path = folder / 'overview.json'
    try:
        if not folder.is_dir() or folder.is_symlink():
            raise ValueError('Use an ordinary case directory.')
        try:
            info = path.lstat()
        except FileNotFoundError:
            return None
        if (not stat.S_ISREG(info.st_mode) or not info.st_mode & 0o444
                or not 0 < info.st_size <= 256 * 1024):
            raise ValueError('Use a readable, nonempty overview.json up to 256 KiB.')
        obj = json.loads(path.read_text(encoding='utf-8'), object_pairs_hook=_unique)
    except (OSError, UnicodeError, json.JSONDecodeError, RecursionError):
        raise ValueError('Cannot read overview.json. Check permissions and UTF-8 JSON.') from None
    if not isinstance(obj, dict) or set(obj) != {'case_id', 'reviewed', 'segments'}:
        raise ValueError('Supply only case_id, reviewed and segments in overview.json.')
    return obj


def _geometry(series):
    shape = series.get('shape')
    if (series.get('plane') != 'Axial' or series.get('regular_grid') is not True
            or not isinstance(shape, (list, tuple)) or len(shape) != 3
            or not all(type(n) is int and n > 0 for n in shape)
            or not isinstance(series.get('images'),list) or len(series['images']) != shape[0]):
        raise ValueError('Choose a regular axial series with a preview for every slice.')
    # Columns of the affine follow slice, row, column. DICOM patient axes
    # are left, posterior, superior. The overview does not reorient images.
    a = np.asarray(series.get('affine'), dtype=float)
    if (a.shape != (4, 4) or not np.isfinite(a).all()
            or not np.array_equal(a[3], [0, 0, 0, 1])):
        raise ValueError('Missing or invalid patient geometry for the overview.')
    steps = np.linalg.norm(a[:3, :3], axis=0)
    if (not np.all((steps > 0) & (steps <= 100))
            or not np.allclose(a[:3, :3] / steps, np.eye(3)[:, ::-1], atol=0.001)):
        raise ValueError('Use standard axial images without rotation, tilt or reversed axes.')
    centre = a[2, 3] + (shape[1]-1)*a[2, 1]/2 + (shape[2]-1)*a[2, 2]/2
    return float(centre), float(a[2, 0]), float(shape[2]*steps[2])


def load(folder, case_id, data):
    """Return no levels without a file. Reject an invalid map in its entirety."""
    spec = _read(folder)
    if spec is None:
        return []
    if not case_id or spec['case_id'] != case_id or spec['reviewed'] is not True:
        raise ValueError('Confirm the overview belongs to this case and has been reviewed.')
    segments = spec['segments']
    if not isinstance(segments, list) or not segments:
        raise ValueError('Provide at least one reviewed overview segment.')
    catalog = {s['id']: s for s in data}
    if len(catalog) != len(data):
        raise ValueError('Ambiguous overview series.')
    fields = {'series', 'region', 'first', 'last', 'top', 'bottom'}
    result, ends = [], {}
    day, prior_frame = None, None
    for seg in segments:
        if not isinstance(seg, dict) or set(seg) not in (fields, fields | {'gap_before'}):
            raise ValueError('Check the overview segment fields.')
        sid, region = seg['series'], seg['region']
        if not isinstance(sid, str) or sid not in catalog or region not in REGIONS:
            raise ValueError('Choose a selected series and supported overview region.')
        series = catalog[sid]
        if not isinstance(series.get('date'), str) or not series['date'] or (day and day != series['date']):
            raise ValueError('The overview needs one known exam date.')
        day = series['date']
        date.fromisoformat(day)
        origin, step, width = _geometry(series)
        first, last = seg['first'], seg['last']
        top, bottom = seg['top'], seg['bottom']
        if (type(first) is not int or type(last) is not int
                or not 1 <= last <= first <= len(series['images'])):
            raise ValueError('Use descending, one-based slice positions within the series.')
        if (not all(type(n) in (float, int) and 0 <= n <= 1 for n in (top, bottom))
                or top > bottom or (first == last) != (top == bottom)
                or (result and REGIONS.index(region) < REGIONS.index(result[-1]['region']))):
            raise ValueError('Place regions and levels in order from head (0) to feet (1).')
        # Without a known frame, only positions in this same series are comparable.
        frame = ('frame', series['frame_group']) if series.get('frame_group') else ('series', sid)
        gap = bool(result) and frame != prior_frame
        if frame in ends:
            prev_z, prev_step = ends[frame]
            distance = prev_z - (origin + (first-1)*step)
            adjacent = (step + prev_step) / 2
            if distance < adjacent * 0.95:
                raise ValueError('Overview slices overlap or reverse in scanner space.')
            gap = gap or distance > adjacent * 1.05
        if seg.get('gap_before', False) is not gap:
            raise ValueError('Set gap_before to true only after a gap or change of scanner frame.')
        ends[frame] = (origin + (last-1)*step, step)
        prior_frame = frame
        # Interpolate mannequin positions only. Each entry uses a real image.
        for i in range(first, last-1, -1):
            level = bottom if i == last else top + (bottom-top)*(first-i)/(first-last)
            if result and level <= result[-1]['level']:
                raise ValueError('Each overview level must be unique and strictly increasing.')
            result.append(dict(series=sid, slice=i, level=float(level), region=region, width=width))
            if gap and i == first:
                result[-1]['gap'] = True
    return result
