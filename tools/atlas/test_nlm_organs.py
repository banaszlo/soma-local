"""Check the downloadable Visible Human tour without a scanner, model or network."""
from base64 import b64decode
from io import BytesIO
import json
from pathlib import Path
import unittest

import numpy as np
from PIL import Image


class ReferenceOrgans(unittest.TestCase):
    def test_packed_geometry_and_source_contours(self):
        page = (Path(__file__).resolve().parents[2] / 'Example Atlas.html').read_text('utf-8')
        data = json.loads(page.split('id="case">')[1].split('</script>')[0])
        self.assertEqual(data['reference'], 'nlm')
        self.assertEqual(len(data['overview']), 294)
        self.assertEqual(sum(len(o['paths']) for o in data['organs']), 220)
        self.assertCountEqual([o['name'] for o in data['organs']], [
            'Brain', 'Right lung', 'Left lung', 'Heart', 'Liver',
            'Spleen', 'Stomach', 'Right kidney', 'Left kidney'])
        for organ in data['organs']:
            name = organ['name']
            with self.subTest(organ=name):
                xyz = np.frombuffer(b64decode(organ['points'], validate=True), '<i2').reshape(-1, 3) / 16
                faces = np.frombuffer(b64decode(organ['triangles'], validate=True), '<u2').reshape(-1, 3)
                self.assertTrue(0 < len(faces) <= 16000 and faces.max() < len(xyz))
                a, b, c = xyz[faces].transpose(1, 0, 2)
                self.assertTrue((np.linalg.norm(np.cross(b-a, c-a), axis=1) > 0).all())
                self.assertGreater(np.sum(a * np.cross(b, c)), 0)

                indices = sorted(map(int, organ['paths']))
                self.assertEqual(indices, list(range(indices[0], indices[-1]+1)))
                # The smoothed surface should end within one displayed step of the contours.
                ends = [(1-data['overview'][i]['level'])*1800 for i in (indices[0], indices[-1])]
                np.testing.assert_allclose([xyz[:, 1].max(), xyz[:, 1].min()], ends, atol=8)
                for i in indices:
                    frame = data['overview'][i]
                    curves = organ['paths'][str(i)]
                    self.assertTrue(any(len(p) >= 8 for p in curves))
                    xy = np.vstack([np.asarray(p).reshape(-1, 2) for p in curves])
                    self.assertTrue(((0 <= xy) & (xy <= 256)).all())
                    self.assertTrue(all(p[:2] == p[-2:] for p in curves))
                    if name == 'Brain':
                        self.assertTrue(0 <= i < 32 and frame['source'].startswith('Axial MRI · head'))
                        if i >= 12:  # Source slices 14–33 omit anterior facial anatomy.
                            self.assertGreaterEqual(xy[:, 1].min(), 120)
                            for key in ('image', 'image2'):
                                with Image.open(BytesIO(b64decode(frame[key]))) as image:
                                    self.assertEqual(np.asarray(image)[:120].max(), 0)
                    else:
                        self.assertTrue(56 <= i < 124 and 'coronal station 4 ·' in frame['source'])
                    # Radiological view puts the donor's right at screen left.
                    if name.startswith(('Right ', 'Left ')):
                        side = -1 if name.startswith('Right ') else 1
                        self.assertTrue((side * xyz[:, 0] > 0).all())
                        self.assertTrue((side * (xy[:, 0] - 128) > 0).all())
