"""Make a display mesh for one regular MRI stack in the original patient frame.

The default is a coarse signal envelope. The optional mask is an explicit
outline supplied on precisely the same voxel grid. Neither is a measurement.
"""
import fast_simplification
import numpy as np
from scipy import ndimage as ndi
from skimage.filters import threshold_otsu
from skimage.measure import marching_cubes


def _envelope(signal, spacing):
    # Estimate foreground in the original intensity direction, before display
    # windowing. Suppress noise and avoid closing gaps between separate stacks.
    low, high = np.percentile(signal, [1, 99.5])
    if high <= low:
        raise ValueError("Too little signal contrast to estimate a surface")
    field = np.clip((signal - low) / (high - low), 0, 1)
    field = ndi.gaussian_filter(field, np.minimum(1.2 / spacing, [0.45, 2, 2]))
    foreground = field > max(0.10, 0.65 * threshold_otsu(field))
    for plane in foreground:
        plane[:] = ndi.binary_fill_holes(plane)

    # Keep sizeable disconnected components too, e.g. two limbs.
    labels, count = ndi.label(foreground)
    if not count:
        raise ValueError("No foreground in this series")
    sizes = np.bincount(labels.ravel())
    sizes[0] = 0
    keep = sizes >= max(32, sizes.max() * 0.01)
    foreground = keep[labels]
    if not 0.005 < foreground.mean() < 0.97:
        raise ValueError("No clear background boundary in this series")
    return foreground


def mesh(pixels, affine, mask=None):
    """Return flat triangle buffers. The affine maps [slice, row, column, 1] to mm."""
    data = np.asarray(pixels)
    if (data.ndim != 3 or min(data.shape) < 2 or data.dtype.kind not in 'iuf'
            or not np.isfinite(data).all()):
        raise ValueError("Expected a finite 3D scan")
    transform = np.asarray(affine, dtype=float)
    if (transform.shape != (4, 4) or not np.isfinite(transform).all()
            or not np.array_equal(transform[3], [0, 0, 0, 1])
            or abs(np.linalg.det(transform[:3, :3])) < 1e-8):
        raise ValueError("Invalid patient coordinates")

    origin = transform[:3, 3].copy()
    basis = transform[:3, :3]
    if mask is not None:
        data_mask = np.asarray(mask)
        if (data_mask.shape != data.shape or data_mask.dtype.kind not in 'biuf'
                or not np.all((data_mask == 0) | (data_mask == 1)) or not data_mask.any()):
            raise ValueError("Supply a nonempty binary mask on the original series grid")
        # Crop around the mask so a small organ retains its native resolution.
        bounds = ndi.find_objects(data_mask.astype(bool), max_label=1)[0]
        crop = tuple(slice(max(0, b.start-1), min(n, b.stop+1))
                     for b, n in zip(bounds, data_mask.shape))
        origin += basis @ [b.start for b in crop]
        data = data_mask[crop]

    # Bound memory for large scans. Align the first and last sample centres
    # exactly, including on oblique studies and after cropping a supplied mask.
    shape = np.array(data.shape)
    target = np.minimum(shape, 224)
    basis = basis * ((shape - 1) / (target - 1))
    spacing = np.linalg.norm(basis, axis=0)
    if (target < shape).any():
        data = ndi.zoom(data, target / shape, order=1, output=np.float32)
    if mask is None:
        data = _envelope(data, spacing)
        sigma = np.minimum(2.0 / spacing, [0.75, 2, 2])
    else:
        sigma = np.minimum(0.8 / spacing, 0.65)
    field = ndi.gaussian_filter(data, sigma, output=np.float32, mode='nearest')
    if not field.min() < 0.5 < field.max():
        raise ValueError("No usable surface at this display resolution")
    inside = field > 0.5
    if sum(np.count_nonzero(np.diff(inside, axis=i)) for i in range(3)) > 1_000_000:
        raise ValueError("Surface is too fragmented for a preview")

    vertices, faces = _triangles(field, basis, origin)
    if len(faces) > 20_000:
        # The simplifier can stall on flat or highly repetitive surfaces.
        # Reduce the field once, keeping the endpoints in patient space.
        reduced = np.maximum(2, np.rint(target * np.sqrt(12000 / len(faces))))
        field = ndi.zoom(field, reduced / target, order=1)
        vertices, faces = _triangles(field, basis * ((target - 1) / (reduced - 1)), origin)
    if len(faces) > 20_000 or not np.isfinite(vertices).all():
        raise ValueError("Unable to simplify this surface reliably")
    # Weld vertices that coincide after rounding. Discard collapsed triangles
    # before the viewer computes its shading normals.
    vertices, remap = np.unique(vertices.round(3), axis=0, return_inverse=True)
    faces = remap[faces]
    a, b, c = vertices[faces].transpose(1, 0, 2)
    faces = faces[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-10]
    if not len(faces):
        raise ValueError("No visible triangles")
    return {"vertices": vertices.ravel().tolist(), "faces": faces.ravel().tolist()}


def _triangles(field, basis, origin):
    # Keep open edges at the limits of coverage. Choose outward triangle
    # winding after the voxel-to-patient transformation, including reflections.
    direction = 'ascent' if np.linalg.det(basis) > 0 else 'descent'
    try:
        vertices, faces, _, _ = marching_cubes(
            field, 0.5, gradient_direction=direction, allow_degenerate=False)
    except RuntimeError as exc:
        raise ValueError("No usable surface in this series") from exc
    vertices = vertices @ basis.T + origin
    if len(faces) > 18_000:
        vertices, faces = fast_simplification.simplify(
            vertices, faces, target_count=18_000, agg=6, preserve_border=True)
    return vertices, faces
