# 本地预览服务器：和 `python -m http.server` 一样，但禁止浏览器缓存。
# 普通 http.server 不发缓存头，浏览器会凭经验缓存 JS，git pull 之后刷新页面可能还在跑旧代码。
# 用法（仓库根目录）：python tools/serve.py        端口默认 5173，可传参数改：python tools/serve.py 8000
import http.server
import json
import math
import os
import re
import sys
import tempfile
import threading
import shutil
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlparse


ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEXT_ROOT = os.path.join(ROOT, 'text')
CONFIG_ROOT = os.path.join(ROOT, 'config')
STAGE_CARS_FILE = os.path.join(CONFIG_ROOT, 'stage-cars.json')
CONTENT_FILE = os.path.join(CONFIG_ROOT, 'content.json')
STAGE_RULES_FILE = os.path.join(ROOT, 'tools', 'evolve-stage-rules.json')
# 新建关卡的构筑预算：没有前一关时用首关上限，否则按战役序号每关 ×1.2（逐关表要求每关增长 15%～30%）
FIRST_STAGE_BUDGET = 360
STAGE_BUDGET_GROWTH = 1.2
MODULES_FILE = os.path.join(CONFIG_ROOT, 'modules.json')
HULLS_FILE = os.path.join(CONFIG_ROOT, 'hulls.json')
RULES_FILE = os.path.join(CONFIG_ROOT, 'rules.json')
UI_FILE = os.path.join(CONFIG_ROOT, 'ui.json')
LANG_EN_FILE = os.path.join(CONFIG_ROOT, 'lang-en.json')
TEXT_FILE = os.path.join(CONFIG_ROOT, 'text.json')
MODULE_SCHEMA_FILE = os.path.join(ROOT, 'tools', 'module-editor-schema.js')
MODULE_SAVE_LOCK = threading.Lock()
SAFE_PART = re.compile(r'^[A-Za-z0-9_-]{1,64}$')
MAX_BODY = 2 * 1024 * 1024


class DescriptionConflict(ValueError):
    def __init__(self, desc):
        super().__init__('这条说明已在别处修改')
        self.current = {'desc': desc}


class ConfigConflict(ValueError):
    """整份稿件已在别处更改。拒绝过期页面，不把完整作者配置回传给错误提示。"""


class StageBudgetConflict(ValueError):
    """预算比较失败时携带最新值，供编辑器刷新，避免旧页面覆盖新设置。"""

    def __init__(self, chapter, stage, budget):
        super().__init__('预算已被其他操作修改，请刷新后再保存')
        self.current = {'chapter': chapter, 'stage': stage, 'budget': budget}


def _module_json_block(source, start, end, variable):
    """只读取工作台标记包围的纯 JSON 赋值，避免解析或重写模块原表。"""
    before, found, remainder = source.partition(start)
    body, closing, after = remainder.partition(end)
    if not found or not closing or end in after or start in before:
        raise ValueError('模块工作台数据标记缺失或重复')
    matched = re.fullmatch(r'\s*' + re.escape(variable) + r'\s*=\s*(.*?)\s*;\s*', body, re.DOTALL)
    if not matched:
        raise ValueError('模块工作台数据格式不合法')
    return json.loads(matched.group(1)), before, after


def _validate_module_overrides(fields, overrides, module_id, allowed_ids):
    """按共享字段白名单校验稀疏覆盖对象，拒绝外观和原型属性。"""
    if not isinstance(overrides, dict):
        raise ValueError('模块属性必须是对象')

    def visit(items, prefix=''):
        for key, value in items.items():
            if not isinstance(key, str) or key in ('__proto__', 'constructor', 'prototype'):
                raise ValueError('模块属性名不合法')
            path = f'{prefix}.{key}' if prefix else key
            rule = fields.get(path)
            children = any(item.startswith(path + '.') for item in fields)
            if isinstance(value, dict) and children:
                if not value:
                    raise ValueError(f'{path} 结构不合法')
                visit(value, path)
                continue
            if rule is None:
                raise ValueError(f'不可编辑的属性：{path}')
            kind = rule['type']
            if kind == 'number':
                if (type(value) not in (int, float) or not math.isfinite(value)
                        or value < rule.get('min', -math.inf)
                        or value > rule.get('max', math.inf)
                        or rule.get('integer') and not float(value).is_integer()):
                    raise ValueError(f'{path} 必须是有效范围内的数字')
            elif kind == 'string':
                if (not isinstance(value, str) or len(value) > rule['maxLength']
                        or any(ord(char) < 32 and (path != 'desc' or char not in '\t\n\r') for char in value)
                        or rule.get('enum') and value not in rule['enum']
                        or rule.get('moduleId') and value not in allowed_ids):
                    raise ValueError(f'{path} 文本不合法')
            elif kind == 'boolean':
                if not isinstance(value, bool):
                    raise ValueError(f'{path} 必须是布尔值')
            elif kind == 'array':
                if (not isinstance(value, list) or len(value) < rule['minItems']
                        or len(value) > rule['maxItems']):
                    raise ValueError(f'{path} 数组不合法')
                for entry in value:
                    if rule['itemType'] == 'number':
                        if (type(entry) not in (int, float) or not math.isfinite(entry)
                                or entry < rule.get('itemMin', -math.inf)):
                            raise ValueError(f'{path} 数组不合法')
                    elif (not isinstance(entry, str) or len(entry) > rule['itemMaxLength']
                          or any(ord(char) < 32 for char in entry)
                          or rule.get('itemEnum') and entry not in rule['itemEnum']):
                        raise ValueError(f'{path} 数组不合法')
            else:
                raise ValueError(f'{path} 字段类型不合法')

    visit(overrides)
    # 只有五个模块在原表限定了材料边界；其余沿用 1～6 阶默认值。
    original_min = {'cannon': 2, 'cannon_heavy': 4, 'cannon_giant': 6, 'flamer': 4}
    original_max = {'steamjet': 3}
    if overrides.get('minMt', original_min.get(module_id, 1)) > overrides.get('maxMt', original_max.get(module_id, 6)):
        raise ValueError('最低材料阶不能超过最高材料阶')



def _stage_data():
    """读取单一关卡内容源。"""
    with open(STAGE_CARS_FILE, 'r', encoding='utf-8') as stream:
        return json.load(stream)


def _json_file(path):
    with open(path, 'r', encoding='utf-8') as stream:
        return json.load(stream)


def _description(module):
    return module.get('desc', module.get('descTemplate', ''))


def _active_module(key, module):
    """作者原稿包含退役型号。目录与写入端只开放现役项，避免绕过前端清单。"""
    return bool(module and not (module.get('retired') or module.get('knight') or module.get('legPart')
                                or key in ('biped', 'mech_helm')))


def _module_descriptions():
    data = _json_file(MODULES_FILE)
    defaults = data['factory']['MODULES']
    rows = []
    for key in data['MODULE_ORDER']:
        module = data['MODULES'][key]
        if not _active_module(key, module):
            continue
        rows.append({'id': key, 'name': module['name'], 'cat': module['cat'],
                     'desc': _description(module), 'original': _description(defaults.get(key, {}))})
    return {'items': rows}


ESCAPE_CAT_BY_KEY = {
    'battle_escape_c21': 'escape_any', 'battle_escape_c22': 'escape_solo', 'battle_escape_c23': 'escape_crew',
    'battle_escape_c24': 'escape_any', 'battle_escape_c25': 'escape_crew', 'battle_escape_c26': 'escape_any',
    'battle_escape_c27': 'escape_crew', 'battle_escape_c28': 'escape_any', 'battle_escape_c29': 'escape_any',
    'battle_escape_c30': 'escape_poor', 'battle_escape_c31': 'escape_poor', 'battle_escape_c32': 'escape_poor',
    'battle_escape_c33': 'escape_poor', 'battle_escape_c34': 'escape_solo', 'battle_escape_c35': 'escape_poor',
    'battle_escape_c36': 'escape_poor', 'battle_escape_c37': 'escape_poor', 'battle_escape_c38': 'escape_poor',
    'battle_escape_c39': 'escape_poor', 'battle_escape_c40': 'escape_any', 'battle_escape_c41': 'escape_any',
    'battle_escape_c42': 'escape_noble', 'battle_escape_c43': 'escape_any', 'battle_escape_c44': 'escape_noble',
    'battle_escape_c45': 'escape_noble', 'battle_escape_c46': 'escape_noble', 'battle_escape_c47': 'escape_noble',
    'battle_escape_c48': 'escape_noble', 'battle_escape_c49': 'escape_noble', 'battle_escape_c50': 'escape_crew',
    'battle_escape_c51': 'escape_any', 'battle_escape_c52': 'escape_any', 'battle_escape_c53': 'escape_crew',
    'battle_escape_c54': 'escape_crew', 'battle_escape_c55': 'escape_any', 'battle_escape_c56': 'escape_friendly',
    'battle_escape_c57': 'escape_solo', 'battle_escape_c58': 'escape_any', 'battle_escape_c59': 'escape_solo',
    'battle_escape_c60': 'escape_solo',
}

OPENING_CAT_PREFIXES = (
    ('battle_opening_p', 'opening_player'),
    ('battle_opening_poor_', 'opening_poor'),
    ('battle_opening_noble_', 'opening_noble'),
    ('battle_opening_crew_', 'opening_crew'),
    ('battle_opening_solo_', 'opening_solo'),
    ('battle_opening_friendly_', 'opening_friendly'),
    ('battle_opening_any_', 'opening_any'),
)
OPENING_CAT_ORDER = {cat: idx for idx, (_, cat) in enumerate(OPENING_CAT_PREFIXES)}

# 此前被暂隐的出战独白/黑色幽默（arena_mutter_*）按语境归档至战胜/战败小文案槽位，保留原键名不变。
VICTORY_MUTTER_KEYS = {
    'arena_mutter_a04', 'arena_mutter_a05', 'arena_mutter_a07', 'arena_mutter_a09',
    'arena_mutter_a16', 'arena_mutter_b08', 'arena_mutter_b18',
    'arena_mutter_thought_04', 'arena_mutter_thought_05', 'arena_mutter_thought_06',
    'arena_mutter_thought_07', 'arena_mutter_thought_08', 'arena_mutter_thought_11',
    'arena_mutter_thought_14', 'arena_mutter_thought_16', 'arena_mutter_thought_19',
    'arena_mutter_thought_23', 'arena_mutter_thought_24',
}


def _opening_cat(key):
    for prefix, cat in OPENING_CAT_PREFIXES:
        if key.startswith(prefix):
            return cat
    return 'opening_any'


def _natural_key(text):
    return [int(p) if p.isdigit() else p for p in re.split(r'(\d+)', text)]


def _next_numbered_key(existing_keys, prefix, min_num=1):
    pattern = re.compile(r'^' + re.escape(prefix) + r'(\d+)$')
    highest = min_num - 1
    for key in existing_keys:
        matched = pattern.match(key)
        if matched:
            highest = max(highest, int(matched.group(1)))
    return f'{prefix}{highest + 1:02d}'


def _copy_catalog():
    """统一文案工作台目录：零部件与材料、专属唯一件、车体架构、工坊技能树、开局的话、战败爆车发言、战胜/战败小文案。"""
    mods = _json_file(MODULES_FILE)
    hulls = _json_file(HULLS_FILE)
    rules = _json_file(RULES_FILE)
    content = _json_file(CONTENT_FILE)
    ui_data = _json_file(UI_FILE)
    en_data = _json_file(LANG_EN_FILE) if os.path.isfile(LANG_EN_FILE) else {}
    defaults = mods.get('factory', {}).get('MODULES', {})

    modules_list = []
    for key in mods.get('MODULE_ORDER', []):
        m = mods['MODULES'][key]
        if not _active_module(key, m):
            continue
        modules_list.append({
            'kind': 'module',
            'id': key,
            'name': m['name'],
            'cat': m['cat'],
            'desc': _description(m),
            'original': _description(defaults.get(key, {})),
            'mech': m.get('mechDesc') or '',
            'hasMech': 'mechDesc' in m,
        })
    for key, info in (mods.get('INGOTS') or {}).items():
        modules_list.append({
            'kind': 'ingot',
            'id': key,
            'name': info.get('name', key),
            'cat': 'ingot',
            'desc': info.get('desc', ''),
            'original': '',
            'mech': info.get('mechDesc', ''),
            'hasMech': True,
        })

    uniques_list = []
    for v in mods.get('LEG_VARIANTS') or []:
        if v.get('id') != 'quad':
            continue
        uniques_list.append({
            'kind': 'variant',
            'id': v['key'],
            'name': v.get('name', v['key']),
            'cat': 'quad_variant',
            'desc': v.get('desc', ''),
            'original': '',
            'bonuses': v.get('bonuses') or {},
        })
    for v in mods.get('TRACK_VARIANTS') or []:
        uniques_list.append({
            'kind': 'track_variant',
            'id': v['key'],
            'name': v.get('name', v['key']),
            'cat': 'track_variant',
            'desc': v.get('desc', ''),
            'original': '',
            'minCount': v.get('minCount') or 0,
            'bonuses': v.get('bonuses') or {},
        })
    for line in content.get('SIDE_LINES') or []:
        for ep in line.get('episodes') or []:
            for item in ep.get('rewardItems') or []:
                if item.get('tuning'):
                    uniques_list.append({
                        'kind': 'trophy',
                        'id': item['key'],
                        'name': item.get('name', item['key']),
                        'cat': 'trophy_weapon',
                        'desc': item.get('desc', ''),
                        'original': '',
                        'mech': item.get('mechDesc', ''),
                        'hasMech': True,
                        'tuning': item.get('tuning') or {},
                    })

    hulls_list = []
    for hull in hulls.get('hulls') or []:
        env = hull.get('envelope') or {}
        load_str = f"{hull['loadKg'] / 1000:.1f} t" if hull.get('loadKg') else '无限制'
        hulls_list.append({
            'kind': 'hull',
            'id': hull['id'],
            'name': hull.get('name', hull['id']),
            'nameEn': hull.get('nameEn', ''),
            'cat': f"T{hull.get('tier', 1)}",
            'faction': hull.get('faction', ''),
            'spec': f"T{hull.get('tier', 1)} · {env.get('cols', 0)}×{env.get('rows', 0)} 格 · 承重 {load_str}",
            'desc': hull.get('desc', ''),
            'original': '',
            'bonuses': hull.get('bonuses') or {},
        })

    skills_list = []
    tree = rules.get('upgradeTree') or {}
    for branch, list_key in (('workshop', 'workshopNodes'), ('driver', 'driverNodes')):
        for node in tree.get(list_key) or []:
            skills_list.append({
                'kind': 'skill',
                'branch': branch,
                'id': node['id'],
                'name': f"{node.get('icon', '')} {node.get('name', node['id'])}".strip(),
                'cat': branch,
                'desc': node.get('flavor', ''),
                'original': node.get('desc', ''),
                'node': {
                    'maxLv': node.get('maxLv', 5),
                    'perLv': node.get('perLv') or {},
                    'milestone': node.get('milestone') or None,
                },
            })

    ui_msgs = ui_data.get('messages') or {}
    en_msgs = en_data.get('messages') or {}

    openings_list = []
    opening_keys = sorted(
        (k for k in ui_msgs if k.startswith('battle_opening_')),
        key=lambda k: (OPENING_CAT_ORDER.get(_opening_cat(k), 99), _natural_key(k)),
    )
    for idx, key in enumerate(opening_keys, 1):
        cat = _opening_cat(key)
        openings_list.append({
            'kind': 'opening',
            'id': key,
            'name': f"{'玩家开局' if cat == 'opening_player' else '对手开局'} #{idx:02d}",
            'cat': cat,
            'desc': ui_msgs.get(key, ''),
            'original': '',
            'enRef': en_msgs.get(key, ''),
        })

    escapes_list = []
    escape_keys = sorted((k for k in ui_msgs if k.startswith('battle_escape_')), key=_natural_key)
    for idx, key in enumerate(escape_keys, 1):
        escapes_list.append({
            'kind': 'escape',
            'id': key,
            'name': f'爆车发言 #{idx:02d}',
            'cat': ESCAPE_CAT_BY_KEY.get(key, 'escape_any'),
            'desc': ui_msgs.get(key, ''),
            'original': '',
            'enRef': en_msgs.get(key, ''),
        })

    def _note_cat(key, default_cat):
        if key.startswith('arena_mutter_thought_'):
            return 'mutter_story'
        if key.startswith('arena_mutter_'):
            return 'mutter_short'
        return default_cat

    victory_keys = sorted(
        (k for k in ui_msgs if k.startswith('battle_victory_note_') or k in VICTORY_MUTTER_KEYS),
        key=lambda k: (0 if k.startswith('battle_victory_note_') else 1, _natural_key(k)),
    )
    victory_notes_list = []
    for idx, key in enumerate(victory_keys, 1):
        victory_notes_list.append({
            'kind': 'victory_note',
            'id': key,
            'name': f'战胜小文案 #{idx:02d}',
            'cat': _note_cat(key, 'post_victory'),
            'desc': ui_msgs.get(key, ''),
            'original': '',
            'enRef': en_msgs.get(key, ''),
        })

    defeat_keys = sorted(
        (k for k in ui_msgs if k.startswith('battle_defeat_note_')
         or (k.startswith('arena_mutter_') and k not in VICTORY_MUTTER_KEYS)),
        key=lambda k: (0 if k.startswith('battle_defeat_note_') else 1, _natural_key(k)),
    )
    defeat_notes_list = []
    for idx, key in enumerate(defeat_keys, 1):
        defeat_notes_list.append({
            'kind': 'defeat_note',
            'id': key,
            'name': f'战败小文案 #{idx:02d}',
            'cat': _note_cat(key, 'post_defeat'),
            'desc': ui_msgs.get(key, ''),
            'original': '',
            'enRef': en_msgs.get(key, ''),
        })

    return {
        'tabs': {
            'modules': modules_list,
            'uniques': uniques_list,
            'hulls': hulls_list,
            'skills': skills_list,
            'openings': openings_list,
            'escapes': escapes_list,
            'victory_notes': victory_notes_list,
            'defeat_notes': defeat_notes_list,
        }
    }


def _stage_catalog():
    """手工工作台直接读取关卡和预算，覆盖全部正式关卡，不启动搜索进程。"""
    content = _json_file(CONTENT_FILE)
    records = _json_file(STAGE_CARS_FILE).get('records', {})
    fixed = content.get('BOSS_CARS', {})
    budgets = [{key: row[key] for key in ('chapter', 'stage', 'budget')}
               for row in _json_file(STAGE_RULES_FILE)]
    by_stage = {(row['chapter'], row['stage']): row['budget'] for row in budgets}
    chapters = []
    for ci, chapter in enumerate(content['CAMPAIGN']):
        stages = []
        for si, stage in enumerate(chapter['stages']):
            record = records.get(f'{ci}:{si}', fixed.get(f'{ci}:{si}', {}))
            stages.append({'stage': si, 'name': stage.get('challenge', {}).get('name') or stage.get('name') or f'{ci}:{si}',
                           'budget': by_stage.get((ci, si)), 'hasVehicle': bool(record.get('cells') or record.get('code'))})
        chapters.append({'chapter': ci, 'name': chapter['name'], 'stages': stages})
    return {'budgets': budgets, 'chapters': chapters, 'unavailableStages': []}


def _write_json(path, data):
    _atomic_bytes(path, (json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode('utf-8'))


def _merge_fields(target, changes):
    """仅合并工作台指定的模块字段，保留外观及未知扩展字段。"""
    for key, value in changes.items():
        if isinstance(value, dict) and isinstance(target.get(key), dict):
            _merge_fields(target[key], value)
        else:
            target[key] = value


def _stage_order(key):
    ci, _, si = key.partition(':')
    return int(ci), int(si)


def _require_workbench_target(payload, record):
    """仅接受新版工作台对明确关卡目标的写入；旧页面已停用。"""
    target = payload.get('target')
    if (payload.get('workbenchVersion') != 1 or not isinstance(target, dict)
            or target.get('kind') != 'stage' or target.get('id') != record.get('id')):
        raise ValueError('旧版工作台已停用，请刷新并使用新版控制台')


def _ordinal(campaign, ci, si):
    """按每章计划关数排出的全战役序号；中间空着的关也算，预算按序号差连续增长。"""
    return sum(max(len(ch.get('stages', [])), int(ch.get('plannedStages') or 0)) for ch in campaign[:ci]) + si


def _write_rules(path, rows):
    """逐关表保持一行一关的手写格式。"""
    def line(row):
        return '{ ' + ', '.join(f'{json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}' for k, v in row.items()) + ' }'
    _atomic_bytes(path, ('[\n' + ',\n'.join('  ' + line(row) for row in rows) + '\n]\n').encode('utf-8'))


def _atomic_bytes(path, content):
    """同目录临时文件替换，出错时不留下半份正式文件。"""
    temporary = None
    try:
        fd, temporary = tempfile.mkstemp(prefix='.publish-', dir=os.path.dirname(path))
        with os.fdopen(fd, 'wb') as stream:
            stream.write(content)
        os.replace(temporary, path)
    finally:
        if temporary and os.path.exists(temporary):
            os.unlink(temporary)


class NoCache(http.server.SimpleHTTPRequestHandler):
    """静态预览服务器，为文本、手工关卡车和进化任务提供受限 JSON 接口。"""

    def _allow_local_write(self):
        """写接口仅接受回环客户端、本机 Host 和同源页面；无 Origin 的本机命令行仍可用。"""
        host = self.headers.get('Host', '')
        try:
            host_url = urlparse('http://' + host)
            valid_host = (len(self.headers.get_all('Host', [])) == 1
                          and host_url.hostname in ('localhost', '127.0.0.1', '::1')
                          and host_url.port == self.server.server_port
                          and host_url.netloc == host and not host_url.username
                          and not host_url.password and not host_url.path)
            origin = self.headers.get('Origin')
            valid_origin = (len(self.headers.get_all('Origin', [])) <= 1
                            and (origin is None or origin == f'http://{host}'))
        except ValueError:
            valid_host = valid_origin = False
        if self.client_address[0] not in ('127.0.0.1', '::1') or not valid_host or not valid_origin:
            self._json(403, {'error': '写入接口只能由本机同源页面访问'})
            return False
        return True

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Expires', '0')
        super().end_headers()

    def _json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _request_json(self):
        """所有写端点共用请求体大小与 JSON 校验。"""
        length = int(self.headers.get('Content-Length', '0'))
        if length <= 0 or length > MAX_BODY:
            raise ValueError('请求体过大或为空')
        payload = json.loads(self.rfile.read(length).decode('utf-8'))
        if not isinstance(payload, dict):
            raise ValueError('JSON 顶层必须是对象')
        return payload

    def do_GET(self):
        parsed = urlparse(self.path)
        try:
            if parsed.path == '/__modules/status':
                self._json(200, {'ok': True})
                return
            if parsed.path == '/__modules/descriptions':
                self._json(200, _module_descriptions())
                return
            if parsed.path == '/__copy/catalog':
                self._json(200, _copy_catalog())
                return
            if parsed.path == '/__config/list':
                if not self._allow_local_write(): return
                self._json(200, {'names': sorted(name[:-5] for name in os.listdir(CONFIG_ROOT)
                                                  if name.endswith('.json') and SAFE_PART.fullmatch(name[:-5]))})
                return
            if parsed.path == '/__evolve/config':
                self._json(200, _stage_catalog())
                return
            if parsed.path == '/__text/load':
                query = parse_qs(parsed.query)
                if query.get('game', [''])[0] != 'steam-arena' or query.get('locale', [''])[0] != 'zh-CN':
                    self._json(400, {'error': 'game 或 locale 不合法'})
                else: self._json(200, _json_file(TEXT_FILE))
                return
            super().do_GET()
        except (OSError, ValueError, TimeoutError) as error:
            self._json(500, {'error': str(error)})

    def do_POST(self):
        endpoint = urlparse(self.path).path
        allowed = ('/__text/save', '/__stage-cars/save', '/__stage-cars/create', '/__modules/save', '/__copy/save', '/__copy/add', '/__battle-speed/save', '/__config/save',
                   '/__evolve/budget/save')
        if endpoint not in allowed:
            self._json(404, {'error': '接口不存在'})
            return
        if not self._allow_local_write(): return
        try:
            payload = self._request_json()
            if endpoint == '/__modules/save': result = self._save_modules(payload)
            elif endpoint == '/__copy/save': result = self._save_copy(payload)
            elif endpoint == '/__copy/add': result = self._add_copy(payload)
            elif endpoint == '/__battle-speed/save': result = self._save_battle_speed(payload)
            elif endpoint == '/__stage-cars/save': result = self._save_stage_cars(payload)
            elif endpoint == '/__stage-cars/create': result = self._create_stage_car(payload)
            elif endpoint == '/__evolve/budget/save': result = self._save_stage_budget(payload)
            elif endpoint == '/__text/save': result = self._save_text(payload)
            else: result = self._save_config(payload)
            self._json(200, {'ok': True, **result})
        except ConfigConflict as error:
            self._json(409, {'error': str(error)})
        except (StageBudgetConflict, DescriptionConflict) as error:
            self._json(409, {'error': str(error), **error.current})
        except (OSError, UnicodeError, ValueError, KeyError, TypeError) as error:
            self._json(400 if isinstance(error, (ValueError, KeyError, TypeError, UnicodeError)) else 500,
                       {'error': str(error)})

    def _save_stage_budget(self, payload):
        """在锁内比较旧预算并仅修改指定规则的预算；计划空关也可设置，不登记或改写手工车。"""
        if set(payload) != {'chapter', 'stage', 'budget', 'expectedBudget'}:
            raise ValueError('预算请求字段不合法')
        ci, si, budget, expected = (payload[key] for key in ('chapter', 'stage', 'budget', 'expectedBudget'))
        if any(type(value) is not int or value < 0 for value in (ci, si)):
            raise ValueError('关卡编号必须是非负整数')
        # 沿用逐关规则的有限正数约束，编辑入口另要求整数，不人为限制可设置预算的上限。
        for value in (budget, *(() if expected is None else (expected,))):
            try:
                valid = type(value) is int and value > 0 and math.isfinite(value)
            except OverflowError:
                valid = False
            if not valid:
                raise ValueError('预算及预期旧预算必须是有限正整数')
        with MODULE_SAVE_LOCK:
            chapters = _json_file(CONTENT_FILE)['CAMPAIGN']
            if ci >= len(chapters) or si >= max(len(chapters[ci].get('stages', [])), chapters[ci].get('plannedStages', 0)):
                raise ValueError('关卡编号不在现有计划内')
            rules = _json_file(STAGE_RULES_FILE)
            rule = next((row for row in rules if (row['chapter'], row['stage']) == (ci, si)), None)
            current = rule['budget'] if rule else None
            if current != expected:
                raise StageBudgetConflict(ci, si, current)
            if rule is None:
                # 仅登记预算，空模块列表与原来的缺行等价，不凭空新增解锁、奖励、材料或网格规则。
                stages = chapters[ci].get('stages', [])
                name = stages[si].get('name') if si < len(stages) else None
                rule = {'chapter': ci, 'stage': si, 'name': name or f'{ci}:{si}',
                        'budget': budget, 'status': 'draft', 'addMods': []}
                rules.append(rule)
                _write_rules(STAGE_RULES_FILE, rules)
            elif current != budget:
                rule['budget'] = budget
                _write_rules(STAGE_RULES_FILE, rules)
        return {'chapter': ci, 'stage': si, 'budget': budget, 'file': 'tools/evolve-stage-rules.json'}

    def _save_modules(self, payload):
        """直接修改当前模块记录；默认基线不参与日常保存。"""
        module_id, changes = payload.get('id'), payload.get('changes')
        with MODULE_SAVE_LOCK:
            data = _json_file(MODULES_FILE)
            active = {key for key in data['MODULE_ORDER'] if _active_module(key, data['MODULES'][key])}
            if not isinstance(module_id, str) or module_id not in active:
                raise ValueError('模块 ID 不存在')
            with open(MODULE_SCHEMA_FILE, 'r', encoding='utf-8') as stream:
                schema_source = stream.read()
            schema, _, _ = _module_json_block(schema_source, '// MODULE_EDITOR_SCHEMA_START',
                                               '// MODULE_EDITOR_SCHEMA_END', 'SA.MODULE_EDITOR_SCHEMA')
            _validate_module_overrides(schema['fields'], changes, module_id, active)
            current = data['MODULES'][module_id]
            # 文案台和模块属性台共用同一把写锁。后者还可同时改数值，说明冲突时整次拒绝。
            if 'desc' in changes or 'expectedDesc' in payload:
                if 'desc' not in changes or not isinstance(payload.get('expectedDesc'), str):
                    raise ValueError('文案保存请求不合法')
                original = _description(current)
                if original == changes['desc'] and len(changes) == 1:
                    return {'id': module_id, 'file': 'config/modules.json'}
                if original != payload['expectedDesc'] and original != changes['desc']:
                    raise DescriptionConflict(original)
                # 保留动态数值的绑定，避免把占位符作为普通说明显示给玩家。
                if re.search(r'\{[A-Z][A-Z0-9_.]*\}', changes['desc']):
                    changes = dict(changes)
                    changes['descTemplate'] = changes.pop('desc')
                    current.pop('desc', None)
            _merge_fields(current, changes)
            if 'desc' in changes:
                current.pop('descTemplate', None)
            if current.get('minMt', 1) > current.get('maxMt', len(data['MATS']) - 1):
                raise ValueError('最低材料阶不能超过最高材料阶')
            if 'spreadMin' in current and current['spreadMin'] > current.get('spread', 0):
                raise ValueError('抛射散布下限不能超过上限')
            _write_json(MODULES_FILE, data)
        return {'id': module_id, 'file': 'config/modules.json'}

    def _save_copy(self, payload):
        """统一文案工作台原子保存接口：支持零部件、稀有材料、四足变体、定制奖杯、车体架构与工坊技能树的 desc 与 mechDesc。"""
        kind = payload.get('kind')
        item_id = payload.get('id')
        desc = payload.get('desc')
        expected = payload.get('expectedDesc')
        field_key = payload.get('field') or 'desc'
        if (not isinstance(kind, str) or not isinstance(item_id, str)
                or not isinstance(desc, str) or not isinstance(expected, str)
                or field_key not in ('desc', 'mechDesc')):
            raise ValueError('文案保存参数不合法')
        if kind == 'module' and field_key == 'desc':
            return self._save_modules({'id': item_id, 'expectedDesc': expected, 'changes': {'desc': desc}})
        with MODULE_SAVE_LOCK:
            if kind == 'module' and field_key == 'mechDesc':
                data = _json_file(MODULES_FILE)
                target = (data.get('MODULES') or {}).get(item_id)
                if not _active_module(item_id, target):
                    raise ValueError('模块 ID 不存在')
                cur = target.get('mechDesc', '')
                if cur == desc:
                    return {'id': item_id, 'file': 'config/modules.json'}
                if cur != expected:
                    raise DescriptionConflict(cur)
                target['mechDesc'] = desc
                _write_json(MODULES_FILE, data)
                return {'id': item_id, 'file': 'config/modules.json'}
            if kind == 'ingot':
                data = _json_file(MODULES_FILE)
                target = (data.get('INGOTS') or {}).get(item_id)
                if not target:
                    raise ValueError('材料 ID 不存在')
                cur = target.get(field_key, '')
                if cur == desc:
                    return {'id': item_id, 'file': 'config/modules.json'}
                if cur != expected:
                    raise DescriptionConflict(cur)
                target[field_key] = desc
                _write_json(MODULES_FILE, data)
                return {'id': item_id, 'file': 'config/modules.json'}
            if kind == 'variant':
                data = _json_file(MODULES_FILE)
                target = next((v for v in (data.get('LEG_VARIANTS') or []) if v.get('id') == 'quad' and v.get('key') == item_id), None)
                if not target:
                    raise ValueError('变体 ID 不存在')
                cur = target.get(field_key, '')
                if cur == desc:
                    return {'id': item_id, 'file': 'config/modules.json'}
                if cur != expected:
                    raise DescriptionConflict(cur)
                target[field_key] = desc
                _write_json(MODULES_FILE, data)
                return {'id': item_id, 'file': 'config/modules.json'}
            if kind == 'track_variant':
                data = _json_file(MODULES_FILE)
                target = next((v for v in (data.get('TRACK_VARIANTS') or []) if v.get('key') == item_id), None)
                if not target:
                    raise ValueError('履带变体 ID 不存在')
                cur = target.get(field_key, '')
                if cur == desc:
                    return {'id': item_id, 'file': 'config/modules.json'}
                if cur != expected:
                    raise DescriptionConflict(cur)
                target[field_key] = desc
                _write_json(MODULES_FILE, data)
                return {'id': item_id, 'file': 'config/modules.json'}
            if kind == 'trophy':
                data = _json_file(CONTENT_FILE)
                target = None
                for line in data.get('SIDE_LINES') or []:
                    for ep in line.get('episodes') or []:
                        for it in ep.get('rewardItems') or []:
                            if it.get('key') == item_id:
                                target = it
                                break
                if not target:
                    raise ValueError('奖杯 ID 不存在')
                cur = target.get(field_key, '')
                if cur == desc:
                    return {'id': item_id, 'file': 'config/content.json'}
                if cur != expected:
                    raise DescriptionConflict(cur)
                target[field_key] = desc
                _write_json(CONTENT_FILE, data)
                return {'id': item_id, 'file': 'config/content.json'}
            if kind == 'hull':
                data = _json_file(HULLS_FILE)
                target = next((h for h in (data.get('hulls') or []) if h.get('id') == item_id), None)
                if not target:
                    raise ValueError('车体 ID 不存在')
                cur = target.get(field_key, '')
                if cur == desc:
                    return {'id': item_id, 'file': 'config/hulls.json'}
                if cur != expected:
                    raise DescriptionConflict(cur)
                target[field_key] = desc
                _write_json(HULLS_FILE, data)
                return {'id': item_id, 'file': 'config/hulls.json'}
            if kind == 'skill':
                data = _json_file(RULES_FILE)
                tree = data.get('upgradeTree') or {}
                target = None
                for lk in ('workshopNodes', 'driverNodes'):
                    for node in tree.get(lk) or []:
                        if node.get('id') == item_id:
                            target = node
                            break
                if not target:
                    raise ValueError('技能节点 ID 不存在')
                tf = 'mechDesc' if field_key == 'mechDesc' else 'flavor'
                cur = target.get(tf, '')
                if cur == desc:
                    return {'id': item_id, 'file': 'config/rules.json'}
                if cur != expected:
                    raise DescriptionConflict(cur)
                target[tf] = desc
                _write_json(RULES_FILE, data)
                return {'id': item_id, 'file': 'config/rules.json'}
            if kind in ('escape', 'opening', 'victory_note', 'defeat_note'):
                valid_key = (
                    (kind == 'escape' and item_id.startswith('battle_escape_'))
                    or (kind == 'opening' and item_id.startswith('battle_opening_'))
                    or (kind == 'victory_note' and (item_id.startswith('battle_victory_note_') or item_id in VICTORY_MUTTER_KEYS))
                    or (kind == 'defeat_note' and (item_id.startswith('battle_defeat_note_')
                                                   or (item_id.startswith('arena_mutter_') and item_id not in VICTORY_MUTTER_KEYS)))
                )
                if not valid_key:
                    raise ValueError('文案键名不合法')
                data = _json_file(UI_FILE)
                msgs = data.get('messages')
                if not isinstance(msgs, dict) or item_id not in msgs:
                    raise ValueError('文案条目不存在')
                cur = msgs.get(item_id, '')
                if cur == desc:
                    return {'id': item_id, 'file': 'config/ui.json'}
                if cur != expected:
                    raise DescriptionConflict(cur)
                msgs[item_id] = desc
                _write_json(UI_FILE, data)
                return {'id': item_id, 'file': 'config/ui.json'}
        raise ValueError('不支持的文案类型')

    def _add_copy(self, payload):
        """在统一文案工作台新增开局发言、爆车发言或胜负小文案，同步写入英文占位以保持多语言校验通过。"""
        tab = payload.get('tab')
        cat = payload.get('cat') or ''
        desc = payload.get('desc')
        if tab not in ('openings', 'escapes', 'victory_notes', 'defeat_notes'):
            raise ValueError('当前页签不支持新增条目')
        if not isinstance(cat, str) or not isinstance(desc, str) or not desc.strip() or len(desc) > 2000:
            raise ValueError('文案内容不能为空且不能超过 2000 字')
        if any(ord(ch) < 32 and ch not in '\t\n\r' for ch in desc):
            raise ValueError('文案包含非法控制字符')
        opening_prefix_by_cat = {c: p for p, c in OPENING_CAT_PREFIXES}
        with MODULE_SAVE_LOCK:
            ui_data = _json_file(UI_FILE)
            msgs = ui_data.get('messages')
            if not isinstance(msgs, dict):
                raise ValueError('config/ui.json 结构不合法')
            if tab == 'openings':
                if cat not in opening_prefix_by_cat:
                    raise ValueError('开局发言分类不合法')
                prefix = opening_prefix_by_cat[cat]
                new_key = _next_numbered_key(msgs.keys(), prefix, 1)
                kind = 'opening'
                label_prefix = '玩家开局' if cat == 'opening_player' else '对手开局'
                count = sum(1 for k in msgs if k.startswith('battle_opening_')) + 1
                name = f'{label_prefix} #{count:02d}'
            elif tab == 'escapes':
                cat = 'escape_any'
                new_key = _next_numbered_key(msgs.keys(), 'battle_escape_c', 61)
                kind = 'escape'
                count = sum(1 for k in msgs if k.startswith('battle_escape_')) + 1
                name = f'爆车发言 #{count:02d}'
            elif tab == 'victory_notes':
                cat = 'post_victory'
                new_key = _next_numbered_key(msgs.keys(), 'battle_victory_note_', 1)
                kind = 'victory_note'
                count = sum(1 for k in msgs if k.startswith('battle_victory_note_') or k in VICTORY_MUTTER_KEYS) + 1
                name = f'战胜小文案 #{count:02d}'
            else:
                cat = 'post_defeat'
                new_key = _next_numbered_key(msgs.keys(), 'battle_defeat_note_', 1)
                kind = 'defeat_note'
                count = sum(1 for k in msgs if k.startswith('battle_defeat_note_')
                            or (k.startswith('arena_mutter_') and k not in VICTORY_MUTTER_KEYS)) + 1
                name = f'战败小文案 #{count:02d}'
            msgs[new_key] = desc
            en_placeholder = f'[Pending EN: {new_key}]'
            _write_json(UI_FILE, ui_data)
            if os.path.isfile(LANG_EN_FILE):
                en_data = _json_file(LANG_EN_FILE)
                en_msgs = en_data.get('messages')
                if isinstance(en_msgs, dict) and new_key not in en_msgs:
                    en_msgs[new_key] = en_placeholder
                    _write_json(LANG_EN_FILE, en_data)
        return {
            'id': new_key,
            'file': 'config/ui.json',
            'item': {
                'kind': kind,
                'id': new_key,
                'name': name,
                'cat': cat,
                'desc': desc,
                'original': '',
                'enRef': en_placeholder,
            },
        }

    def _save_battle_speed(self, payload):
        """在配置锁内只更新战斗速度，不覆盖模块工作台的其它作者改动。"""
        if set(payload) != {'gameSpeed'}:
            raise ValueError('战斗速度请求字段不合法')
        speed = payload['gameSpeed']
        if type(speed) not in (int, float) or not math.isfinite(speed):
            raise ValueError('战斗速度必须是有限数字')
        with MODULE_SAVE_LOCK:
            data = _json_file(MODULES_FILE)
            limits = data['K']['BATTLE']
            minimum, maximum, step = (limits['GAME_SPEED_MIN'], limits['GAME_SPEED_MAX'], limits['GAME_SPEED_STEP'])
            if speed < minimum or speed > maximum or abs((speed - minimum) / step - round((speed - minimum) / step)) > 1e-7:
                raise ValueError('战斗速度超出可选范围')
            data['K']['GAME_SPEED'] = speed
            _write_json(MODULES_FILE, data)
        return {'gameSpeed': speed, 'file': 'config/modules.json'}

    def _save_stage_cars(self, payload):
        """只覆盖工作台正在编辑的一关；固定车首次保存后登记为用户的手工记录。"""
        record = payload.get('record')
        if not isinstance(record, dict) or not isinstance(record.get('id'), str):
            raise ValueError('关卡记录不合法')
        _require_workbench_target(payload, record)
        key = record['id']
        with MODULE_SAVE_LOCK:
            data = _json_file(STAGE_CARS_FILE)
            fixed = _json_file(CONTENT_FILE).get('BOSS_CARS', {})
            if key not in data.get('targets', []) and key not in fixed:
                raise ValueError('关卡编号不合法')
            if record.get('source') != 'manual' or not isinstance(record.get('cells'), list) or len(record['cells']) > 256:
                raise ValueError('手工关卡记录不合法')
            if len(json.dumps(record, ensure_ascii=False, allow_nan=False)) > 500000:
                raise ValueError('关卡记录过大')
            # 后续关卡的固定车不预先写入用户车表，只有明确保存时才建立覆盖记录。
            data['records'][key] = {**data['records'].get(key, fixed.get(key, {})), **record}
            if key not in data.get('targets', []):
                data['targets'] = sorted([*data.get('targets', []), key], key=_stage_order)
            for field in ('rows', 'sides', 'elite', 'subs'):
                data['records'][key].pop(field, None)
            _write_json(STAGE_CARS_FILE, data)
        return {'id': key, 'file': 'config/stage-cars.json'}

    def _create_stage_car(self, payload):
        """首次保存登记计划空位；复用已有预算且不写该文件，缺预算时补行，事务失败恢复原始字节。"""
        record = payload.get('record')
        if not isinstance(record, dict) or not isinstance(record.get('id'), str):
            raise ValueError('关卡记录不合法')
        _require_workbench_target(payload, record)
        match = re.fullmatch(r'(0|[1-9]\d*):(0|[1-9]\d*)', record['id'])
        if not match or record.get('source') != 'manual' or not isinstance(record.get('cells'), list) or not record['cells'] or len(record['cells']) > 256:
            raise ValueError('新关卡记录不合法')
        ci, si = map(int, match.groups())
        if len(json.dumps(record, ensure_ascii=False, allow_nan=False)) > 500000:
            raise ValueError('关卡记录过大')
        with MODULE_SAVE_LOCK:
            content = _json_file(CONTENT_FILE)
            cars = _json_file(STAGE_CARS_FILE)
            rules = _json_file(STAGE_RULES_FILE)
            chapters = content['CAMPAIGN']
            if ci >= len(chapters) or si >= chapters[ci].get('plannedStages', 0):
                raise ValueError('关卡编号不在现有计划内')
            stages = chapters[ci]['stages']
            if si < len(stages) and not stages[si].get('unfinished'):
                raise ValueError('该关卡已经存在，不能覆盖')
            if record['id'] in cars.get('records', {}) or record['id'] in cars.get('targets', []):
                raise ValueError('该关卡已有记录，不能覆盖')
            order = lambda row: (row['chapter'], row['stage'])
            rule = next((row for row in rules if order(row) == (ci, si)), None)
            missing_rule = rule is None
            # 预演规则可能先于正式关登记；已有预算、奖励模块和状态完整保留，连文件字节都不重写。
            if missing_rule:
                before = sorted((row for row in rules if order(row) < (ci, si)), key=order)
                if before:
                    steps = _ordinal(chapters, ci, si) - _ordinal(chapters, before[-1]['chapter'], before[-1]['stage'])
                    budget = int(round(before[-1]['budget'] * STAGE_BUDGET_GROWTH ** steps / 5) * 5)
                else:
                    budget = FIRST_STAGE_BUDGET
                name = str(record.get('name') or record['id']).strip()
                rule = {'chapter': ci, 'stage': si, 'name': name, 'budget': budget, 'status': 'draft', 'addMods': []}
            for index in range(len(stages), si + 1):
                stages.append({'stageRef': f'{ci}:{index}', 'unfinished': True})
            stages[si] = {'stageRef': record['id']}
            records = {**cars.get('records', {}), record['id']: record}
            cars['targets'] = sorted([*cars.get('targets', []), record['id']], key=_stage_order)
            cars['records'] = {key: records[key] for key in sorted(records, key=_stage_order)}
            original = {}
            for path in (CONTENT_FILE, STAGE_CARS_FILE, STAGE_RULES_FILE):
                with open(path, 'rb') as stream: original[path] = stream.read()
            written = []
            writes = [(CONTENT_FILE, lambda: _write_json(CONTENT_FILE, content)),
                      (STAGE_CARS_FILE, lambda: _write_json(STAGE_CARS_FILE, cars))]
            if missing_rule:
                writes.append((STAGE_RULES_FILE, lambda: _write_rules(STAGE_RULES_FILE, sorted([*rules, rule], key=order))))
            try:
                for path, write in writes:
                    write()
                    written.append(path)
            except Exception:
                for path in written:
                    _atomic_bytes(path, original[path])
                raise
        return {'id': record['id'], 'rule': rule, 'file': 'config/content.json + config/stage-cars.json' +
                (' + tools/evolve-stage-rules.json' if missing_rule else '')}

    def _save_text(self, payload):
        """只接受当前文本稿，不按历史版本回放覆盖新稿。"""
        if payload.get('game') != 'steam-arena' or payload.get('locale') != 'zh-CN':
            raise ValueError('game 或 locale 不合法')
        values = payload.get('values')
        hidden = payload.get('removedElements')
        if not isinstance(values, dict) or len(values) > 10000 or not isinstance(hidden, list) or len(hidden) > 10000:
            raise ValueError('文本数据格式不合法')
        if any(not isinstance(k, str) or not k or len(k) > 240 or not isinstance(v, str) or len(v) > 10000
               for k, v in values.items()): raise ValueError('文本值不合法')
        if any(not isinstance(item, str) or not item or len(item) > 2048 for item in hidden):
            raise ValueError('隐藏元素路径不合法')
        with MODULE_SAVE_LOCK:
            data = _json_file(TEXT_FILE)
            # 只比较本次会写入的字段，忽略服务端生成的时间戳。丢失响应后重试同稿可直接确认。
            expected = payload.get('expected')
            if not isinstance(expected, dict):
                raise ValueError('缺少编辑前的文本稿')
            fields = [k for k in ('values', 'removedElements', 'storyMeta') if k in payload]
            if all(data.get(k) == payload[k] for k in fields):
                return {'file': 'config/text.json', 'revision': data.get('updatedAt')}
            if any(data.get(k) != expected.get(k) for k in fields):
                raise ConfigConflict('文本稿已在别处修改，请核对后再保存')
            data.update(values=values, removedElements=hidden, updatedAt=datetime.now(timezone.utc).isoformat(), edited=True)
            if 'storyMeta' in payload: data['storyMeta'] = payload['storyMeta']
            _write_json(TEXT_FILE, data)
        return {'file': 'config/text.json', 'revision': data['updatedAt']}

    def _save_config(self, payload):
        """整文件编辑必须持有打开时的快照。比较与替换同锁，不能覆盖刚保存的单字段。"""
        name, data = payload.get('name'), payload.get('data')
        if not isinstance(name, str) or not SAFE_PART.fullmatch(name) or not isinstance(data, dict):
            raise ValueError('配置名称或内容不合法')
        expected = payload.get('expected')
        if not isinstance(expected, dict):
            raise ValueError('缺少编辑前的配置')
        path = os.path.join(CONFIG_ROOT, name + '.json')
        if not os.path.isfile(path): raise ValueError('配置不存在')
        with MODULE_SAVE_LOCK:
            current = _json_file(path)
            if current != data:
                if current != expected:
                    raise ConfigConflict('配置已在别处修改，请核对后再保存')
                _write_json(path, data)
        return {'file': 'config/' + name + '.json'}

class PreviewServer(http.server.ThreadingHTTPServer):
    """试驾切场会并行取脚本和成批录音，给浏览器的短连接留出等待接受的空间。"""
    request_queue_size = 64
    # Windows 下 SO_REUSEADDR 允许新进程静默叠在旧进程同一端口上，导致浏览器请求仍落到旧版后台。
    allow_reuse_address = os.name != 'nt'

    def server_bind(self):
        if os.name == 'nt':
            import socket
            if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
                self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


if __name__ == '__main__':
    os.chdir(ROOT)
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
    try:
        server = PreviewServer(('127.0.0.1', port), NoCache)
    except OSError as error:
        print(f'端口 {port} 已被占用（可能仍有旧版 tools/serve.py 在后台运行）：{error}', file=sys.stderr)
        print('请先关闭占用的旧 Python 进程，或换一个端口（例如 python -B tools/serve.py 5174）。', file=sys.stderr)
        sys.exit(1)
    print(f'SteamArena: http://localhost:{port}  (no-cache)')
    server.serve_forever()
