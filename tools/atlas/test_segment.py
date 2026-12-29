"""Exercise the local model handoff on synthetic arrays without running a model."""
from contextlib import redirect_stdout
import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import numpy as np

import soma
from tools.atlas import segment


class SegmentTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.case = Path(tmp.name)

    def inputs(self):
        soma.example(self.case)
        request, stacks = soma.make_request(self.case)
        soma.save(self.case/'request.json', soma.encode(request))
        answer = json.loads((soma.ROOT/'samples/response.json').read_text())
        self.case_id = answer['case_id'] = request['case_id']
        soma.save(self.case/'analysis.json', soma.encode(answer))
        self.path = self.case/'proposals'/self.case_id/'S001'
        self.labels = np.zeros(stacks[0]['pixels'].shape, dtype='uint8')
        self.labels[16:25, 82:100, 54:79] = 5
        self.labels[12:22, 105:125, 160:177] = 3

    def propose(self):
        with patch.object(segment, 'infer', return_value=self.labels):
            segment.run(self.case, 'S001')

    def test_isolated_worker(self):
        # A non-square grid with distinct pitches and a reflected axis.
        pixels = np.arange(60, dtype='f').reshape(3, 4, 5)
        stack = dict(pixels=pixels, affine=np.array([[0, 0, 2, 9], [0, -4, 0, 7],
                                                    [3, 0, 0, -5], [0, 0, 0, 1]]))
        def fake(cmd, *, cwd, env, **kwargs):
            self.assertEqual(cmd[1], '-IB')
            compile(cmd[3], 'worker', 'exec')
            self.assertEqual(env['TOTALSEG_HOME_DIR'], str(cwd))
            self.assertTrue(Path(env['TMPDIR']).is_dir())
            self.assertLess(len(env['TMPDIR'].encode()), 65)
            self.assertFalse(json.loads((cwd/'config.json').read_text())['send_usage_stats'])
            np.testing.assert_array_equal(np.load(cwd/'pixels.npy'), pixels.T)
            matrix = np.load(cwd/'affine.npy')
            np.testing.assert_array_equal(matrix, [[-2,0,0,-9], [0,4,0,-7], [0,0,3,-5], [0,0,0,1]])
            np.save(cwd/'prediction.npy', (pixels.T % 6).astype('uint8'))
            if bad:
                matrix[0, 0] *= -1
            np.save(cwd/'grid.npy', matrix)

        with patch.object(segment, 'check_weights'), patch.object(segment.subprocess, 'run', side_effect=fake):
            bad = False
            args = (self.case, stack, Path('python'), self.case)
            np.testing.assert_array_equal(segment.infer(*args), pixels % 6)
            bad = True
            with self.assertRaises(ValueError):
                segment.infer(*args)
        self.assertEqual(list(self.case.iterdir()), [])

    def test_missing_and_untrusted_models(self):
        data = b'fixture'
        name = 'Dataset850_test'
        with patch.dict(segment.WEIGHTS, {name:hashlib.sha256(data).hexdigest()}, clear=True):
            with self.assertRaises(ValueError):
                segment.check_weights(self.case)
            model = self.case/name/segment.TRAINER
            (model/'fold_0').mkdir(parents=True)
            for meta in ('plans.json', 'dataset.json'):
                (model/meta).write_text('{}')
            checkpoint = model/'fold_0/checkpoint_final.pth'
            for value in (None, b'', b'bad'):
                if value is not None:
                    checkpoint.write_bytes(value)
                with self.assertRaises(ValueError):
                    segment.check_weights(self.case)
            checkpoint.write_bytes(data)
            segment.check_weights(self.case)
            checkpoint.chmod(0)
            try:
                if not checkpoint.stat().st_mode & 0o444:
                    with self.assertRaises(ValueError):
                        segment.check_weights(self.case)
            finally:
                checkpoint.chmod(0o600)

    def test_propose_review_build(self):
        self.inputs()
        self.propose()
        self.assertFalse((self.case/'masks').exists())
        self.assertIn('kidney_left', (self.path/'Review.html').read_text())
        with self.assertRaises(FileExistsError):
            self.propose()
        for bad in ([], ['heart'], ['liver', 'liver'], ['unknown']):
            with self.assertRaises(ValueError):
                segment.run(self.case, 'S001', reviewed=bad)
        segment.run(self.case, 'S001', reviewed=['liver'])
        out = self.case/'masks'/self.case_id
        np.testing.assert_array_equal(np.load(out/'S001--Liver.npy'), self.labels == 5)
        with self.assertRaises(FileExistsError):
            segment.run(self.case, 'S001', reviewed=['kidney_left', 'liver'])
        self.assertEqual(len(list(out.iterdir())), 1)
        with redirect_stdout(io.StringIO()):
            soma.execute('build', self.case)
        page = (self.case/'Soma Atlas.html').read_text()
        surfaces = json.loads(page.split('id="case">')[1].split('</script>')[0])['series'][0]['surfaces']
        self.assertEqual([x['label'] for x in surfaces], ['Signal boundary', 'Liver'])

    def test_reviewed_body_map(self):
        self.inputs()
        self.propose()
        segment.run(self.case, 'S001', reviewed=['liver'])
        segment_map = dict(series='S001', region='Abdomen', first=48, last=1, top=.31, bottom=.42)
        soma.save(self.case/'overview.json', soma.encode(dict(case_id=self.case_id,
                  reviewed=True, segments=[segment_map])))
        with redirect_stdout(io.StringIO()):
            soma.execute('build', self.case)
        page = (self.case/'Soma Atlas.html').read_text()
        data = json.loads(page.split('id="case">')[1].split('</script>')[0])
        layer, = data['organs']
        self.assertEqual((layer['name'], layer['series']), ('Liver', 'S001'))
        self.assertEqual([data['overview'][int(i)]['slice'] for i in layer['paths']], list(range(25, 16, -1)))

    def test_stale_case_and_changed_proposal(self):
        self.inputs()
        with self.assertRaises(ValueError):
            segment.run(self.case, 'S999')
        self.propose()
        def approve():
            segment.run(self.case, 'S001', reviewed=['liver'])
        target = self.path/'labels.npy'
        original = target.read_bytes()
        target.unlink()
        with self.assertRaises(FileNotFoundError):
            approve()
        for raw in (b'', b'bad', original[:-1]+b'\x01'):
            target.write_bytes(raw)
            with self.assertRaises(ValueError):
                approve()
        target.write_bytes(original)
        target.chmod(0)
        try:
            if not target.stat().st_mode & 0o444:
                with self.assertRaises(ValueError):
                    approve()
        finally:
            target.chmod(0o600)
        (self.path/'Review.html').write_text('altered')
        with self.assertRaises(ValueError):
            approve()
        (self.case/'reports/2022-05-04.txt').write_text('Different case.')
        with self.assertRaisesRegex(ValueError, 'fresh case'):
            approve()
        self.assertFalse((self.case/'masks').exists())


if __name__ == '__main__':
    unittest.main()
