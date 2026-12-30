"""模块工作台保存接口的隔离测试，不写真实模块表。"""
import http.client
import json
import os
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from http.server import ThreadingHTTPServer

sys.path.insert(0, str(Path(__file__).resolve().parent))
import serve


class ModuleEditorSaveTest(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory(prefix='module-editor-test-')
        self.path = os.path.join(self.folder.name, 'modules.json')
        with open(serve.MODULES_FILE, 'rb') as source, open(self.path, 'wb') as target:
            target.write(source.read())
        self.original_path = serve.MODULES_FILE
        serve.MODULES_FILE = self.path
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), serve.NoCache)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        serve.MODULES_FILE = self.original_path
        self.folder.cleanup()

    def request(self, payload, origin=True, endpoint='/__modules/save'):
        port = self.server.server_port
        host = f'127.0.0.1:{port}'
        headers = {'Host': host, 'Content-Type': 'application/json'}
        if origin:
            headers['Origin'] = f'http://{host}'
        connection = http.client.HTTPConnection('127.0.0.1', port)
        connection.request('POST', endpoint, json.dumps(payload).encode(), headers)
        response = connection.getresponse()
        result = response.status, json.loads(response.read())
        connection.close()
        return result

    def read(self):
        with open(self.path, 'r', encoding='utf-8') as stream:
            return stream.read()

    def test_sequential_save_preserves_other_module_and_original_source(self):
        expected = json.loads(self.read())
        self.assertEqual(200, self.request({'id': 'track', 'changes': {'name': '测试履带', 'hp': 220, 'susp': {'up': 6}}})[0])
        self.assertEqual(200, self.request({'id': 'boiler', 'expectedDesc': expected['MODULES']['boiler']['desc'],
                                            'changes': {'desc': '测试锅炉'}})[0])
        expected['MODULES']['track'].update(name='测试履带', hp=220)
        expected['MODULES']['track']['susp']['up'] = 6
        expected['MODULES']['boiler']['desc'] = '测试锅炉'
        self.assertEqual(expected, json.loads(self.read()))

    def test_description_conflict_and_retry(self):
        port = self.server.server_port
        connection = http.client.HTTPConnection('127.0.0.1', port)
        connection.request('GET', '/__modules/descriptions')
        rows = json.loads(connection.getresponse().read())['items']
        connection.close()
        items = {row['id']: row['desc'] for row in rows}
        self.assertEqual(56, len(items))
        self.assertFalse(any(key.startswith(('leg_', 'knight_')) or key in ('copilot', 'biped', 'mech_helm') for key in items))
        payload = {'id': 'quad', 'expectedDesc': items['quad'], 'changes': {'desc': '  半句\n\n'}}
        self.assertEqual(200, self.request(payload)[0])
        self.assertEqual(200, self.request(payload)[0])
        saved = self.read()
        payload['changes']['desc'] = '另一个窗口'
        status, data = self.request(payload)
        self.assertEqual((409, '  半句\n\n'), (status, data['desc']))
        self.assertEqual(saved, self.read())
        payload['expectedDesc'] = data['desc']
        self.assertEqual(200, self.request(payload)[0])
        self.assertEqual('另一个窗口', json.loads(self.read())['MODULES']['quad']['desc'])

    def test_module_editor_cannot_overwrite_copy_editor(self):
        """文案台先保存，属性台的过期请求连同本次数值一起拒绝，核对新稿后才能继续。"""
        old = json.loads(self.read())['MODULES']['track']['desc']
        copy = {'kind': 'module', 'id': 'track', 'expectedDesc': old, 'desc': '文案台先存'}
        self.assertEqual(200, self.request(copy, endpoint='/__copy/save')[0])
        saved = self.read()
        edits = {'id': 'track', 'changes': {'desc': '属性台后存', 'hp': 220}}
        self.assertEqual(400, self.request(edits)[0])
        self.assertEqual(409, self.request({**edits, 'expectedDesc': old})[0])
        self.assertEqual(saved, self.read())
        self.assertEqual(200, self.request({**edits, 'expectedDesc': copy['desc']})[0])
        track = json.loads(self.read())['MODULES']['track']
        self.assertEqual(('属性台后存', 220), (track['desc'], track['hp']))

    def test_template_round_trip(self):
        """在临时副本构造动态模板，不依赖某个正式模块恰好还有占位符。"""
        original = json.loads(self.read())['MODULES']['condenser']
        template = '测试 {BATTLE.STORE_RELEASE_PER_SEC}'
        self.assertEqual(200, self.request({'id': 'condenser', 'expectedDesc': serve._description(original),
                                            'changes': {'desc': template}})[0])
        updated = template + '\n新的一行'
        payload = {'id': 'condenser', 'expectedDesc': template, 'changes': {'desc': updated}}
        self.assertEqual(200, self.request(payload)[0])
        saved = json.loads(self.read())['MODULES']['condenser']
        self.assertEqual(updated, saved['descTemplate'])
        self.assertNotIn('desc', saved)
        self.assertEqual(200, self.request({'id': 'condenser', 'expectedDesc': updated, 'changes': {'desc': ''}})[0])
        self.assertNotIn('descTemplate', json.loads(self.read())['MODULES']['condenser'])

    def test_text_and_field_constraints(self):
        original = self.read()
        self.assertEqual(200, self.request({'id': 'track', 'expectedDesc': json.loads(original)['MODULES']['track']['desc'],
                                            'changes': {'name': '模块1', 'desc': 'HP 200\n比例 1/2'}})[0])
        saved = self.read()
        self.assertNotEqual(original, saved)
        invalid = [
            {'h': 13}, {'hp': 0}, {'reload': 0}, {'repairRate': 0}, {'maxMt': 0},
            {'balance': {'toleranceByMt': [0.5]}}, {'mount': ['unknown']},
            {'cat': 'invalid'}, {'lowAlt': 'not_a_module'}, {'name': 'a\nline'},
            {'minMt': 5, 'maxMt': 4}, {'kick': {'ram': 2}},
        ]
        for overrides in invalid:
            with self.subTest(overrides=overrides):
                self.assertEqual(400, self.request({'id': 'track', 'changes': overrides})[0])
                self.assertEqual(saved, self.read())
        self.assertEqual(400, self.request({'id': 'biped', 'changes': {'kick': 12}})[0])
        self.assertEqual(saved, self.read())

    def test_invalid_input_leaves_file_untouched(self):
        original = self.read()
        bad = [
            {'id': 'not_a_module', 'changes': {'hp': 10}},
            {'id': 'track', 'changes': {'unknown': 1}},
            {'id': 'track', 'changes': {'vis': 'other'}},
            {'id': 'track', 'changes': {'hp': float('nan')}},
            {'id': 'track', 'changes': {'hp': float('inf')}},
            {'id': 'track', 'changes': {'w': 0}},
            {'id': 'track', 'changes': {'hp': '200'}},
            {'id': 'track', 'changes': {'__proto__': {'hp': 1}}},
            {'id': 'track', 'changes': {'susp': {'pts': [1, 2]}}},
            {'id': 'track', 'expectedDesc': None, 'changes': {'desc': '测试'}},
            {'id': 'track', 'expectedDesc': '', 'changes': {'hp': 10}},
        ]
        for payload in bad:
            with self.subTest(payload=payload):
                self.assertEqual(400, self.request(payload)[0])
                self.assertEqual(original, self.read())
        self.assertEqual(403, self._foreign_origin_status())
        self.assertEqual(original, self.read())

    def test_spread_bounds(self):
        """抛射上下限既可分别保存，也不能绕过服务端写成倒置区间。"""
        original = self.read()
        for changes in ({'spreadMin': -1}, {'spreadMin': 13}, {'spread': 2}):
            with self.subTest(changes=changes):
                self.assertEqual(400, self.request({'id': 'mortar', 'changes': changes})[0])
                self.assertEqual(original, self.read())
        self.assertEqual(200, self.request({'id': 'mortar', 'changes': {'spreadMin': 4, 'spread': 10}})[0])
        saved = json.loads(self.read())
        self.assertEqual((4, 10), (saved['MODULES']['mortar']['spreadMin'], saved['MODULES']['mortar']['spread']))

    def _foreign_origin_status(self):
        port = self.server.server_port
        connection = http.client.HTTPConnection('127.0.0.1', port)
        connection.request('POST', '/__modules/save', b'{}', {'Host': f'127.0.0.1:{port}', 'Origin': 'http://evil.invalid'})
        response = connection.getresponse()
        status = response.status
        response.read()
        connection.close()
        return status


if __name__ == '__main__':
    unittest.main()
