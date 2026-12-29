"""Verify optional body navigation with artificial geometry and the bundled sample."""
from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import soma
from tools.atlas import overview


class OverviewTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.path = self.folder / 'overview.json'
        self.data = [dict(id='S001', date='2022-05-04', frame_group='F1', plane='Axial',
                          regular_grid=True, shape=[10, 4, 8], images=['preview']*10,
                          affine=[[0, 0, 1.5, 0], [0, 2, 0, 0], [3, 0, 0, 0], [0, 0, 0, 1]])]
        self.start = dict(series='S001',region='Head',first=10,last=6,top=0.01,bottom=0.05)
        self.next = dict(series='S001',region='Neck',first=5,last=2,top=0.06,bottom=0.09)

    def load(self, *segments, **override):
        obj = dict(case_id='test', reviewed=True, segments=list(segments))
        obj.update(override)
        self.path.write_text(json.dumps(obj), encoding='utf-8')
        return overview.load(self.folder, 'test', self.data)

    def test_bad_file(self):
        def read():
            return overview.load(self.folder, 'test', self.data)
        self.assertEqual(read(), [])
        for raw in (b'', b'null', b'{', b'\xff', b'{"a":1,"a":2}', b' '*(256*1024+1)):
            self.path.write_bytes(raw)
            with self.assertRaises(ValueError):
                read()
        self.load(self.start)
        self.path.chmod(0)
        try:
            if not self.path.stat().st_mode & 0o444:
                with self.assertRaises(ValueError):
                    read()
        finally:
            self.path.chmod(0o600)
        self.path.unlink()
        try:
            self.path.symlink_to(self.folder/'missing')
        except OSError:
            self.skipTest('No symbolic link support')
        with self.assertRaises(ValueError):
            read()

    def test_consent_case_and_selection(self):
        for change in (dict(reviewed=1), dict(reviewed=False), dict(case_id='another'),
                       dict(segments=[]), dict(segments=None), dict(extra=1)):
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.load(self.start, **change)
        for change in (dict(series='missing'), dict(first=11), dict(last=0), dict(last=False),
                       dict(first=2), dict(top=-.1), dict(top=True), dict(bottom=2),
                       dict(top=.05), dict(bottom=float('nan')), dict(region='Invented'),
                       dict(width=30), dict(gap_before=True)):
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.load(dict(self.start, **change))

    def test_order_and_gaps(self):
        levels = self.load(self.start, self.next)
        self.assertEqual([x['slice'] for x in levels], list(range(10,1,-1)))
        self.assertAlmostEqual(levels[2]['level'],.03)
        self.assertEqual(levels[5],dict(series='S001',region='Neck',slice=5,level=.06,width=12.0))
        for patch in (dict(first=6), dict(first=4), dict(top=.05), dict(top=.02),
                      dict(gap_before=True), dict(gap_before=0)):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                self.load(self.start, dict(self.next, **patch))
        single = dict(self.next, first=2, top=.09, gap_before=True)
        self.assertEqual([r['slice'] for r in self.load(self.start,single)], [10,9,8,7,6,2])
        with self.assertRaises(ValueError):
            self.load(dict(self.start, region='Chest'),self.next)

    def test_orientation(self):
        s = self.data[0]
        for r,c in ((0,2),(1,1),(2,0),(0,1)):
            old = s['affine'][r][c]
            s['affine'][r][c] = -old or 1
            with self.assertRaises(ValueError):
                self.load(self.start)
            s['affine'][r][c] = old
        for patch in (dict(plane='Coronal'), dict(regular_grid=False), dict(affine=None),
                      dict(images=[]), dict(date='')):
            self.data[0] = dict(s, **patch)
            with self.assertRaises(ValueError):
                self.load(self.start)

    def test_stations(self):
        other = dict(self.data[0],id='S002')
        self.data.append(other)
        second = dict(self.next,series='S002')
        self.assertEqual(len(self.load(self.start,second)),9)
        with self.assertRaises(ValueError):
            self.load(self.start,dict(second,first=8))
        other['frame_group']='F2'
        with self.assertRaises(ValueError):
            self.load(self.start,second)
        second['gap_before']=True
        self.assertTrue(self.load(self.start,second)[5]['gap'])
        other['date']='2024-05-04'
        with self.assertRaises(ValueError):
            self.load(self.start,second)

    def test_documented_rehearsal(self):
        # Test the JSON as written in the guide against decoded fixture images.
        guide = (soma.ROOT/'docs/WHOLE-BODY.md').read_text(encoding='utf-8')
        spec = json.loads(guide.split('```json\n')[1].split('```')[0])
        soma.example(self.folder)
        request, stacks = soma.make_request(self.folder)
        spec['case_id'] = request['case_id']
        self.path.write_text(json.dumps(spec))
        answer = json.loads((soma.ROOT/'samples/response.json').read_text(encoding='utf-8'))
        answer['case_id'] = request['case_id']
        with redirect_stdout(StringIO()):
            soma.make_atlas(self.folder, request, stacks, answer)
        page = (self.folder/'Soma Atlas.html').read_text(encoding='utf-8')
        levels = json.loads(page.split('id="case">')[1].split('</script>')[0])['overview']
        self.assertEqual(len(levels),39)
        self.assertEqual([x['slice'] for x in levels],list(range(44,5,-1)))
        self.assertAlmostEqual(levels[19]['level'],.06)
        self.assertEqual(levels[19]['width'],240)


if __name__ == '__main__':
    unittest.main()
