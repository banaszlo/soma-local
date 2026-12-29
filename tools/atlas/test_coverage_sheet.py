"""Check the offline worksheet with only the bundled artificial test object."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import soma
from tools.atlas import coverage_sheet


class CoverageTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        soma.example(self.folder)
        self.path = self.folder/'request.json'
        self.out = self.folder/'Coverage.html'

    def test_build(self):
        request, stacks = soma.make_request(self.folder)
        self.path.write_text(json.dumps(request))
        coverage_sheet.build(self.folder)
        page = self.out.read_text(encoding='utf-8')
        self.assertEqual(page.count('Slider candidate'), 3)
        self.assertEqual(page.count('data:image/jpeg;base64,'), 15)
        self.assertLess(page.index('Slice 48'), page.index('Slice 1<'))
        self.assertNotIn('PHANTOM-A', page)
        self.assertNotIn('Round insert', page)
        self.assertFalse((self.folder/'overview.json').exists())
        with self.assertRaises(FileExistsError):
            coverage_sheet.build(self.folder)
        item = dict(request['series'][0], plane='Coronal', description='<script>')
        detail = coverage_sheet.row(item, stacks[0])
        self.assertIn('Detail only', detail)
        self.assertNotIn('<script>', detail)

    def test_invalid_request(self):
        with self.assertRaises(FileNotFoundError):
            coverage_sheet.build(self.folder)
        for data in (b'', b'{', b'\xff', b'{"case_id":"wrong"}'):
            self.path.write_bytes(data)
            with self.assertRaises(ValueError):
                coverage_sheet.build(self.folder)
        self.path.chmod(0)
        try:
            if not self.path.stat().st_mode & 0o444:
                with self.assertRaises(ValueError):
                    coverage_sheet.build(self.folder)
        finally:
            self.path.chmod(0o600)
        self.assertFalse(self.out.exists())


if __name__ == '__main__':
    unittest.main()
