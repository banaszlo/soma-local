"""Verify the model handoff using only the bundled mathematical test object."""
import copy
import contextlib
import io
import json
from pathlib import Path
import tempfile
import unittest

import soma


class Workflow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        cls.folder = Path(temp.name)
        soma.example(cls.folder)
        cls.request, cls.stacks = soma.make_request(cls.folder)
        cls.answer = json.loads((soma.ROOT/'samples/response.json').read_text(encoding='utf-8'))
        cls.answer['case_id'] = cls.request['case_id']

    def test_prepare_and_check(self):
        with contextlib.redirect_stdout(io.StringIO()):
            soma.execute('prepare',self.folder)
            request = json.loads((self.folder/'request.json').read_text())
            self.assertEqual(self.request,request)
            self.assertNotIn('PHANTOM-A',json.dumps(request))
            self.assertNotIn('pixels',json.dumps(request))
            self.assertNotIn(self.stacks[0]['frame'],json.dumps(request))
            with self.assertRaises(FileExistsError):
                soma.execute('prepare',self.folder)
            soma.save(self.folder/'analysis.json',soma.encode(self.answer))
            soma.execute('check',self.folder)

    def test_unreliable_references(self):
        for key,value in [('slice',24),('series','S002'),('slice',True),
                          ('quote','A round insert measures 10 mm')]:
            data=copy.deepcopy(self.answer)
            data['findings'][0]['history'][0][key]=value
            with self.subTest(key=key),self.assertRaises(ValueError):
                soma.check(self.request,data)
        req=copy.deepcopy(self.request)
        req['series'][0]['instances'][25]=25
        with self.assertRaises(ValueError):
            soma.check(req,self.answer)

    def test_series_and_integrity(self):
        for props in [{'case_id':'wrong'},{'series':['S009']},{'series':[]},
                      {'series':['S001']},{'series':['S001','S001']},{'series':[{}]},
                      {'hidden':1},{'findings':[]}]:
            with self.subTest(props=props),self.assertRaises(ValueError):
                soma.check(self.request,dict(self.answer,**props))
        with self.assertRaises(ValueError):
            json.loads('{"a":false,"a":true}',object_pairs_hook=soma.unique_keys)

    def test_empty_corrupt_missing_and_unreadable(self):
        with tempfile.TemporaryDirectory() as d:
            folder=Path(d)
            soma.example(folder)
            answer=folder/'analysis.json'
            for raw in [None,b'',b'{}',b'{broken',b'\xff']:
                if raw is not None:
                    answer.write_bytes(raw)
                with self.assertRaises((ValueError,FileNotFoundError)):
                    soma.execute('build',folder)
            answer.write_text(soma.encode(self.answer))
            answer.chmod(0)
            try:
                if not answer.stat().st_mode & 0o444:
                    with self.assertRaises(ValueError):
                        soma.execute('build',folder)
            finally:
                answer.chmod(0o600)
            (folder/'reports/2022-05-04.txt').write_text('Changed extract.')
            with self.assertRaisesRegex(ValueError,'different input'):
                soma.execute('build',folder)
            self.assertFalse((folder/'Soma Atlas.html').exists())

    def test_outside_checkout(self):
        with self.assertRaises(ValueError):
            soma.private_dir(soma.ROOT)
        with self.assertRaises(ValueError):
            soma.private_dir(soma.ROOT/'samples')

    def test_untrusted_markup_is_text(self):
        with tempfile.TemporaryDirectory() as d:
            folder=Path(d)
            x='</script><img src=x onerror=alert()>'
            data=copy.deepcopy(self.answer)
            data['findings'][0]['summary']=x
            with contextlib.redirect_stdout(io.StringIO()):
                soma.make_atlas(folder,self.request,self.stacks,data)
            html=(folder/'Soma Atlas.html').read_text(encoding='utf-8')
            self.assertNotIn(x,html)
            payload=json.loads(html.split('id="case">')[1].split('</script>')[0])
            self.assertFalse(payload['synthetic'])
            self.assertEqual(payload['findings'][0]['summary'],x)
            self.assertEqual(sum(len(s['images']) for s in payload['series']),144)
            self.assertNotIn('PHANTOM-A',html)
            self.assertNotIn('case_id',payload)
            self.assertNotIn('reports',payload)

    def test_synthetic_rehearsal(self):
        with tempfile.TemporaryDirectory() as d:
            out=Path(d)/'demo'
            with contextlib.redirect_stdout(io.StringIO()):
                soma.execute('rehearsal',out)
            html=(out/'Soma Atlas.html').read_text(encoding='utf-8')
            payload=json.loads(html.split('id="case">')[1].split('</script>')[0])
            self.assertTrue(payload['synthetic'])
            self.assertEqual(sum(len(s['surfaces']) for s in payload['series']),6)
            self.assertEqual(payload['findings'],self.answer['findings'])
            with self.assertRaises(FileExistsError):
                soma.execute('rehearsal',out)


if __name__ == '__main__':
    unittest.main()
