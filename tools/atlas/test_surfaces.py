"""Use generated shapes and the bundled, fictional DICOM stacks only."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np

if __package__:
    from .scans import load_scans
    from .surfaces import mesh
else:
    from scans import load_scans
    from surfaces import mesh


class SurfaceTests(unittest.TestCase):
    def buffers(self, *args):
        output = mesh(*args)
        vertices = np.asarray(output["vertices"]).reshape(-1, 3)
        faces = np.asarray(output["faces"]).reshape(-1, 3)
        self.assertTrue(np.isfinite(vertices).all())
        self.assertTrue(0 < len(faces) <= 20_000)
        self.assertTrue(0 <= faces.min() and faces.max() < len(vertices))
        a, b, c = vertices[faces].transpose(1, 0, 2)
        self.assertTrue((np.linalg.norm(np.cross(b - a, c - a), axis=1) > 0).all())
        return vertices, faces

    def test_bundled_envelopes(self):
        example = Path(__file__).resolve().parents[2] / "dist/example.zip"
        with TemporaryDirectory() as folder:
            (Path(folder) / "sample.zip").write_bytes(example.read_bytes())
            studies, _ = load_scans(Path(folder))
        self.assertEqual(len(studies), 3)
        for series in studies:
            v, f = self.buffers(series["pixels"], series["affine"])
            np.testing.assert_allclose(np.ptp(v, axis=0), [184, 220, 160], atol=5)
            a, b, c = v[f].transpose(1, 0, 2)
            self.assertGreater(np.sum(a * np.cross(b, c)), 0)

    def test_explicit_mask_oblique_transform_and_winding(self):
        z, y, x = np.ogrid[:23, :85, :72]
        mask = ((z-8)/5)**2 + ((y-27)/12)**2 + ((x-42)/15)**2 <= 1
        # A supplied mask is independent of intensity.
        pixels = np.zeros(mask.shape)
        for sign in (-1, 1):
            affine = np.array([[0, -0.6, sign*0.8, 24], [0, 0.8, sign*0.6, -8],
                               [2.4, 0, 0, 90], [0, 0, 0, 1]])
            v, f = self.buffers(pixels, affine, mask)
            center = affine @ [8, 27, 42, 1]
            np.testing.assert_allclose((v.max(0)+v.min(0))/2, center[:3], atol=0.1)
            a, b, c = v[f].transpose(1, 0, 2)
            self.assertGreater(np.sum(a * np.cross(b, c)), 0)

    def test_station_ends_stay_open_at_acquired_limits(self):
        y, x = np.ogrid[:238, :362]
        data = np.broadcast_to((y-119)**2 + (x-181)**2 < 83**2, (76, 238, 362))
        v, f = self.buffers(data.astype("u1"), np.eye(4))
        for end in [0, 75]:
            self.assertTrue((v[:, 0] == end).any())
            self.assertFalse((v[f, 0] == end).all(axis=1).any())

    def test_invalid_inputs(self):
        data = np.zeros((8, 9, 10))
        for bad in [data, data[:1], data[0], data[:0], data + np.nan]:
            with self.assertRaises(ValueError):
                mesh(bad, np.eye(4))
        for bad in [np.eye(3), np.zeros((4, 4)), np.eye(4) + np.nan]:
            with self.assertRaisesRegex(ValueError, "coordinates"):
                mesh(data, bad)
        for bad in [data[0], data, data + 1, data + 2, data + np.nan, data.astype("O")]:
            with self.assertRaises(ValueError):
                mesh(data, np.eye(4), bad)


if __name__ == "__main__":
    unittest.main()
