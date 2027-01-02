"""本地写接口的 HTTP 回归：验证来源限制和正常保存路径。"""

import http.client
import importlib.util
import json
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.server import ThreadingHTTPServer
from pathlib import Path


class WriteSecurityTests(unittest.TestCase):
    """通过真实回环 HTTP 服务验证当前写接口与停用入口。"""

    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('test_serve', Path(__file__).with_name('serve.py'))
        cls.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.module)

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        (root / 'config').mkdir()
        self.text_file = root / 'config' / 'text.json'
        self.stage_file = root / 'config' / 'stage-cars.json'
        self.text_file.write_text(json.dumps({'version': 1, 'game': 'steam-arena', 'locale': 'zh-CN',
                                             'values': {}, 'removedElements': []}), encoding='utf-8')
        self.text_original = self.text_file.read_bytes()
        self.stage_file.write_bytes((Path(__file__).resolve().parent.parent / 'config' / 'stage-cars.json').read_bytes())
        self.stage_original = self.stage_file.read_bytes()
        self.module.ROOT = str(root)
        self.module.TEXT_ROOT = str(root / 'text')
        self.module.TEXT_FILE = str(self.text_file)
        self.module.STAGE_CARS_FILE = str(self.stage_file)
        self.module.CONFIG_ROOT = str(root / 'config')
        self.content_file = root / 'config' / 'content.json'
        self.rules_file = root / 'evolve-stage-rules.json'
        source = Path(__file__).resolve().parent
        self.content_file.write_bytes((source.parent / 'config' / 'content.json').read_bytes())
        self.rules_file.write_bytes((source / 'evolve-stage-rules.json').read_bytes())
        self.module.CONTENT_FILE = str(self.content_file)
        self.module.STAGE_RULES_FILE = str(self.rules_file)
        self.content_original = self.content_file.read_bytes()
        self.rules_original = self.rules_file.read_bytes()

        module = self.module
        parsed = self.parsed = threading.Event()

        class TestHandler(module.NoCache):
            """仅在测试中模拟非回环客户端地址。"""

            def do_POST(self):
                if self.headers.get('X-Test-Foreign-Client') == '1':
                    self.client_address = ('192.0.2.1', self.client_address[1])
                super().do_POST()

            def _request_json(self):
                parsed.set()
                return super()._request_json()

            def _json(self, status, data):
                super()._json(status, data)
                if self.command == 'POST' and status in (403, 404) and not parsed.is_set():
                    # 正式接口先拒绝，不解析正文。仅在测试服务发送完拒绝响应后收完在途字节，
                    # 防止 Windows 因套接字仍有未读数据而复位连接，掩盖本应核验的 HTTP 状态。
                    self.connection.settimeout(3)
                    self.rfile.read(int(self.headers['Content-Length']))

            def log_message(self, format, *args):
                pass

        self.server = ThreadingHTTPServer(('127.0.0.1', 0), TestHandler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def post(self, endpoint, payload, headers=None):
        """显式设置 Host，避免 HTTP 客户端自动改写测试值。"""
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=3)
        body = json.dumps(payload).encode('utf-8')
        headers = dict(headers or {})
        host = headers.pop('Host', f'127.0.0.1:{self.server.server_port}')
        conn.putrequest('POST', endpoint, skip_host=True)
        conn.putheader('Host', host)
        conn.putheader('Content-Type', 'application/json')
        conn.putheader('Content-Length', str(len(body)))
        for name, value in headers.items():
            conn.putheader(name, value)
        conn.endheaders(body)
        response = conn.getresponse()
        status = response.status
        response.read()
        conn.close()
        return status

    def payloads(self):
        return {
            '/__text/save': {'game': 'steam-arena', 'locale': 'zh-CN', 'values': {'title': '新文本'}, 'removedElements': [],
                             'expected': json.loads(self.text_original)},
            '/__stage-cars/save': {'workbenchVersion': 1, 'target': {'kind': 'stage', 'id': '0:1'},
                                   'record': {'id': '0:1', 'source': 'manual', 'cells': [], 'name': '测试关'}},
            '/__evolve/budget/save': {'chapter': 0, 'stage': 0, 'budget': 400,
                                      'expectedBudget': next(row['budget'] for row in json.loads(self.rules_original)
                                                             if (row['chapter'], row['stage']) == (0, 0))},
        }

    def test_rejects_foreign_host_origin_and_client_before_side_effects(self):
        """逐个入口拒绝伪 Host、跨源 Origin 和非回环客户端。"""
        port = self.server.server_port
        rejected_headers = [
            {'Host': f'attacker.example:{port}'},
            {'Origin': 'null'},
            {'Origin': f'http://127.0.0.1:{port + 1}'},
            {'Origin': f'https://127.0.0.1:{port}'},
            {'Origin': f'http://attacker.example:{port}'},
            {'X-Test-Foreign-Client': '1'},
        ]
        for endpoint, payload in self.payloads().items():
            for headers in rejected_headers:
                with self.subTest(endpoint=endpoint, headers=headers):
                    self.assertEqual(self.post(endpoint, payload, headers), 403)
                    self.assertFalse(self.parsed.is_set(), '拒绝前不应解析请求正文')
                    self.assertEqual(self.text_file.read_bytes(), self.text_original)
                    self.assertEqual(self.stage_file.read_bytes(), self.stage_original)
                    self.assertEqual(self.content_file.read_bytes(), self.content_original)
                    self.assertEqual(self.rules_file.read_bytes(), self.rules_original)

    def test_same_origin_saves_text_and_stage_cars(self):
        """同源浏览器请求仍可实际保存文本和关卡车。"""
        origin = f'http://127.0.0.1:{self.server.server_port}'
        payloads = self.payloads()
        self.assertEqual(self.post('/__text/save', payloads['/__text/save'], {'Origin': origin}), 200)
        self.assertEqual(json.loads(self.text_file.read_text(encoding='utf-8'))['values']['title'], '新文本')
        self.assertEqual(self.post('/__stage-cars/save', payloads['/__stage-cars/save'], {'Origin': origin}), 200)
        self.assertEqual(json.loads(self.stage_file.read_text(encoding='utf-8'))['records']['0:1']['name'], '测试关')

    def test_all_campaign_stages_can_be_saved(self):
        """只更新指定关卡，并保留其余正式记录及目标表。"""
        origin = f'http://127.0.0.1:{self.server.server_port}'
        before = json.loads(self.stage_file.read_text(encoding='utf-8'))
        payload = {'workbenchVersion': 1, 'target': {'kind': 'stage', 'id': '0:1'},
                   'record': {'id': '0:1', 'source': 'manual', 'cells': [], 'name': '新关名'}}
        self.assertEqual(self.post('/__stage-cars/save', payload, {'Origin': origin}), 200)
        self.assertTrue(self.parsed.is_set(), '正常请求应进入正文解析')
        saved = json.loads(self.stage_file.read_text(encoding='utf-8'))
        self.assertEqual(saved['records']['0:1']['name'], '新关名')
        self.assertEqual(saved['records']['0:0'], before['records']['0:0'])
        self.assertEqual(saved['targets'], before['targets'])

    def test_stage_keys_outside_campaign_leave_file_unchanged(self):
        """拒绝旧协议、错目标与越界关卡，失败请求不得触碰正式配置。"""
        origin = f'http://127.0.0.1:{self.server.server_port}'
        valid = self.payloads()['/__stage-cars/save']
        invalid = [
            {'version': 1, 'campaignLayout': 2, 'records': {'0:1': valid['record']}},
            {**valid, 'workbenchVersion': 2},
            {**valid, 'target': {'kind': 'candidate', 'id': '0:1'}},
            {**valid, 'target': {'kind': 'stage', 'id': '0:0'}},
        ]
        invalid += [{**valid, 'target': {'kind': 'stage', 'id': key},
                     'record': {**valid['record'], 'id': key}} for key in ('6:0', '5:6', '../5:2', '05:2', '__proto__')]
        for payload in invalid:
            with self.subTest(payload=payload):
                self.assertEqual(self.post('/__stage-cars/save', payload, {'Origin': origin}), 400)
                self.assertEqual(self.stage_file.read_bytes(), self.stage_original)

    def test_copy_and_config_concurrency(self):
        """两页同时保存不同字段都保留，同字段只接受一个版本。旧整文件入口不能越过字段检查。"""
        path = Path(self.module.CONFIG_ROOT) / 'ui.json'
        self.module.UI_FILE = str(path)
        first = {'messages': {'battle_escape_c21': '甲', 'battle_escape_c22': '乙'}, 'extra': True}
        path.write_text(json.dumps(first), encoding='utf-8')

        def edit(key, old, new):
            return self.post('/__copy/save', {'kind': 'escape', 'id': 'battle_escape_c' + key,
                                              'expectedDesc': old, 'desc': new})

        with ThreadPoolExecutor(max_workers=2) as pool:
            jobs = [pool.submit(edit, '21', '甲', '甲二'), pool.submit(edit, '22', '乙', '乙二')]
            self.assertEqual([job.result() for job in jobs], [200, 200])
            jobs = [pool.submit(edit, '21', '甲二', text) for text in ('甲三', '甲四')]
            self.assertEqual(sorted(job.result() for job in jobs), [200, 409])
        now = json.loads(path.read_bytes())
        self.assertIn(now['messages']['battle_escape_c21'], ('甲三', '甲四'))
        self.assertEqual(now['messages']['battle_escape_c22'], '乙二')
        self.assertTrue(now['extra'])
        stale = {'name': 'ui', 'data': {**first, 'extra': False}}
        self.assertEqual(self.post('/__config/save', stale), 400)
        self.assertEqual(self.post('/__config/save', {**stale, 'expected': first}), 409)
        self.assertEqual(json.loads(path.read_bytes()), now)
        updated = {'name': 'ui', 'expected': now, 'data': {**now, 'extra': False}}
        self.assertEqual(self.post('/__config/save', updated), 200)
        self.assertEqual(self.post('/__config/save', updated), 200)
        self.assertEqual(json.loads(path.read_bytes()), updated['data'])

    def test_copy_catalog_tabs_save_and_add(self):
        """统一文案工作台返回 8 页签，支持开局/胜负小文案保存与新增（并同步英文占位）。"""
        ui_path = Path(self.module.CONFIG_ROOT) / 'ui.json'
        en_path = Path(self.module.CONFIG_ROOT) / 'lang-en.json'
        source_cfg = Path(__file__).resolve().parent.parent / 'config'
        ui_path.write_bytes((source_cfg / 'ui.json').read_bytes())
        en_path.write_bytes((source_cfg / 'lang-en.json').read_bytes())
        old_ui, old_en = self.module.UI_FILE, self.module.LANG_EN_FILE
        self.module.UI_FILE, self.module.LANG_EN_FILE = str(ui_path), str(en_path)
        self.addCleanup(setattr, self.module, 'UI_FILE', old_ui)
        self.addCleanup(setattr, self.module, 'LANG_EN_FILE', old_en)

        status, body = self.get('/__copy/catalog')
        self.assertEqual(status, 200)
        tabs = json.loads(body)['tabs']
        for key in ('modules', 'uniques', 'hulls', 'skills', 'openings', 'escapes', 'victory_notes', 'defeat_notes'):
            self.assertIn(key, tabs)
            self.assertTrue(len(tabs[key]) > 0, f'页签 {key} 不应为空')
        mutter_ids = {row['id'] for row in tabs['victory_notes'] + tabs['defeat_notes'] if row['id'].startswith('arena_mutter_')}
        self.assertEqual(len(mutter_ids), 38)

        # 保存开局的话与战胜/战败小文案，拒绝跨类型键名与跨源请求
        opening = tabs['openings'][0]
        self.assertEqual(self.post('/__copy/save', {
            'kind': 'opening', 'id': opening['id'], 'expectedDesc': opening['desc'], 'desc': '新开局台词'
        }), 200)
        self.assertEqual(self.post('/__copy/save', {
            'kind': 'victory_note', 'id': 'battle_escape_c21', 'expectedDesc': '', 'desc': '越界'
        }), 400)
        self.assertEqual(self.post('/__copy/add', {
            'tab': 'openings', 'cat': 'opening_player', 'desc': '跨源测试'
        }, {'Origin': 'http://evil.invalid'}), 403)
        self.assertEqual(self.post('/__copy/add', {'tab': 'openings', 'cat': 'opening_player', 'desc': '   '}), 400)

        # 正常新增开局的话与战败小文案，同步写入 ui.json 与 lang-en.json
        for tab, cat, text, prefix in (
            ('openings', 'opening_player', '试驾起跑第一句！', 'battle_opening_p'),
            ('victory_notes', '', '赢了今晚加一根香肠。', 'battle_victory_note_'),
            ('defeat_notes', '', '输了先去问银行缓两天。', 'battle_defeat_note_'),
        ):
            conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=3)
            raw = json.dumps({'tab': tab, 'cat': cat, 'desc': text}).encode('utf-8')
            conn.request('POST', '/__copy/add', raw, {
                'Host': f'127.0.0.1:{self.server.server_port}', 'Content-Type': 'application/json'
            })
            resp = conn.getresponse()
            data = json.loads(resp.read())
            conn.close()
            self.assertEqual(resp.status, 200)
            self.assertTrue(data['id'].startswith(prefix))
            self.assertEqual(json.loads(ui_path.read_text(encoding='utf-8'))['messages'][data['id']], text)
            self.assertIn(data['id'], json.loads(en_path.read_text(encoding='utf-8'))['messages'])

    def test_element_deletion_round_trip_and_invalid_list(self):
        """页面编辑器按现行页面键提交删除清单，非法路径不能覆盖已保存文件。"""
        payload = {'version': 1, 'game': 'steam-arena', 'locale': 'zh-CN', 'values': {'title': ''},
                   'removedElements': ['main::screen:arena::div#screen/div:n1'], 'expected': json.loads(self.text_original)}
        self.assertEqual(self.post('/__text/save', payload), 200)
        saved = json.loads(self.text_file.read_text(encoding='utf-8'))
        self.assertEqual(saved['values']['title'], '')
        self.assertEqual(saved['removedElements'], payload['removedElements'])
        payload['removedElements'] = [42]
        self.assertEqual(self.post('/__text/save', payload), 400)
        self.assertEqual(json.loads(self.text_file.read_text(encoding='utf-8')), saved)

    def test_text_history_round_trip_and_legacy_file(self):
        """当前文本稿直接覆盖旧值；历史字段不能把旧值重新回放。"""
        old = {'version': 1, 'game': 'steam-arena', 'locale': 'zh-CN', 'values': {'title': '旧版'},
               'removedElements': [], 'expected': json.loads(self.text_original)}
        self.assertEqual(self.post('/__text/save', old), 200)
        legacy = json.loads(self.text_file.read_text(encoding='utf-8'))
        self.assertNotIn('history', legacy)
        current = {'id': 'v2', 'at': '2026-10-01T00:00:00Z'}
        history = [{'id': 'v1-late', 'at': '2026-09-30T00:00:00Z',
                    'values': {'title': '历史后项', 'kept': '后项'}, 'removedElements': ['main::global::div#hint']},
                   {'id': 'v1-early', 'at': '2026-09-29T00:00:00Z',
                    'values': {'title': '历史前项', 'first': '前项'}, 'removedElements': []}]
        newer = {**old, 'values': {'title': '新版'}, 'activeVersion': current, 'history': history, 'expected': legacy}
        self.assertEqual(self.post('/__text/save', newer), 200)
        self.assertEqual(self.post('/__text/save', old), 409)
        saved = json.loads(self.text_file.read_text(encoding='utf-8'))
        self.assertEqual(saved['values'], {'title': '新版'})
        self.assertEqual(saved['removedElements'], [])
        self.assertTrue(saved['edited'])
        self.assertNotIn('activeVersion', saved)
        self.assertNotIn('history', saved)
        newer['values'] = {'': '非法'}
        self.assertEqual(self.post('/__text/save', newer), 400)
        self.assertEqual(json.loads(self.text_file.read_text(encoding='utf-8')), saved)

    def get(self, endpoint):
        """真实 GET 请求供目录与已停用任务接口检验。"""
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=3)
        conn.request('GET', endpoint)
        response = conn.getresponse()
        result = response.status, response.read()
        conn.close()
        return result

    def test_evolution_endpoints_are_removed(self):
        """旧生成、停止及状态接口全部返回 404，且不写入配置。"""
        for endpoint in ('/__evolve/run', '/__evolve/stop'):
            with self.subTest(endpoint=endpoint):
                self.assertEqual(self.post(endpoint, {}), 404)
        self.assertEqual(self.get('/__evolve/job')[0], 404)
        self.assertEqual(self.stage_file.read_bytes(), self.stage_original)
        self.assertEqual(self.content_file.read_bytes(), self.content_original)
        self.assertEqual(self.rules_file.read_bytes(), self.rules_original)

    def test_manual_catalog_covers_all_fixed_bosses(self):
        """目录包含 34 关，前期手工车与后期固定 Boss 均能读取。"""
        status, body = self.get('/__evolve/config')
        self.assertEqual(status, 200)
        catalog = json.loads(body)
        rows = [stage for chapter in catalog['chapters'] for stage in chapter['stages']]
        self.assertEqual(len(rows), 34)
        self.assertTrue(all(stage['hasVehicle'] for stage in rows))
        self.assertEqual(catalog['chapters'][-1]['stages'][-1]['stage'], 5)

    def test_fixed_boss_save_preserves_existing_manual_records(self):
        """后期固定车经用户保存登记为手工覆盖，其余关卡和内容文件保持原样。"""
        origin = f'http://127.0.0.1:{self.server.server_port}'
        before = json.loads(self.stage_original)
        content = json.loads(self.content_original)
        key = '5:5'
        record = {**content['BOSS_CARS'][key], 'id': key, 'source': 'manual', 'name': '末关测试车'}
        payload = {'workbenchVersion': 1, 'target': {'kind': 'stage', 'id': key}, 'record': record}
        self.assertEqual(self.post('/__stage-cars/save', payload, {'Origin': origin}), 200)
        saved = json.loads(self.stage_file.read_bytes())
        self.assertIn(key, saved['targets'])
        self.assertEqual(saved['records'][key]['cells'], record['cells'])
        self.assertEqual(saved['records'][key]['name'], '末关测试车')
        for old_key, old_record in before['records'].items():
            self.assertEqual(saved['records'][old_key], old_record)
        self.assertEqual(self.content_file.read_bytes(), self.content_original)

    def test_local_budget_save_and_stale_request(self):
        """无 Origin 的本机工具仍可保存预算，旧预算请求不能覆盖新值。"""
        payload = self.payloads()['/__evolve/budget/save']
        self.assertEqual(self.post('/__evolve/budget/save', payload), 200)
        saved = self.rules_file.read_bytes()
        self.assertEqual(self.post('/__evolve/budget/save', {**payload, 'budget': 405}), 409)
        self.assertEqual(self.rules_file.read_bytes(), saved)
        status, body = self.get('/__evolve/config')
        self.assertEqual(status, 200)
        row = next(row for row in json.loads(body)['budgets'] if (row['chapter'], row['stage']) == (0, 0))
        self.assertEqual(row['budget'], 400)


if __name__ == '__main__':
    unittest.main()
