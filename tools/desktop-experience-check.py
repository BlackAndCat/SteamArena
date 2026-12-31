"""桌面实机体验检查。默认检查常用简中和窄屏英文，--full 交叉检查两种语言的四档尺寸。

--out 指定截图和 audit.json 的保存位置。独立静音 Chrome 只访问回环静态服务。
运行异常、完全遮挡、来函跨页、焦点逸出或组合键误操作会以非零状态退出。
"""
import argparse
import base64
import json
import pathlib
import time
from http.server import SimpleHTTPRequestHandler
from urllib.parse import urlsplit

from browser_probe import ROOT, audio_assets, browser, evaluate, preview_server


class Assets(SimpleHTTPRequestHandler):
    """只提供首页和明确的静态资源，拒绝目录列表、存档和工具写接口。"""
    audio = audio_assets()

    def translate_path(self, path):
        item = (ROOT / urlsplit(path).path.lstrip('/')).resolve()
        if item == ROOT:
            item = ROOT / 'index.html'
        if item in (ROOT / 'index.html', ROOT / 'tools/free-arena.js'):
            return str(item)
        # 只取随仓短音和备用图，避免工具把长配乐整个带入验收会话。
        if item.parent == ROOT / 'assets' and item.suffix == '.png':
            return str(item)
        if item in self.audio:
            return str(item)
        if (item.parent, item.suffix) in ((ROOT / 'js', '.js'), (ROOT / 'config', '.json'), (ROOT / 'css', '.css')):
            return str(item)
        return str(ROOT / '.missing')

    def do_GET(self):
        try:
            super().do_GET()
        except ConnectionError:
            # 换页时浏览器可能取消尚未完成的声音预取，脚本与样式传输错误仍要报告。
            if not self.path.startswith(('/audio/', '/tools/audio-orchestra/')):
                raise

    def log_message(self, *args):
        pass

# 只旁观事件，不阻止浏览器默认动作。菜单与拖拽在事件传播结束后检查，早于游戏的捕获监听不作结论。
PROBE = r"""
window.desk = {errors: [], events: [], blur: 0};
addEventListener('error', e => desk.errors.push(e.error?.stack || e.message));
addEventListener('unhandledrejection', e => desk.errors.push(String(e.reason)));
console.error = (...args) => desk.errors.push(args.map(x => x?.stack || String(x)).join(' '));
addEventListener('blur', () => desk.blur++);
desk.id = el => el?.id ? '#' + el.id : el?.localName + [...(el?.classList || [])].map(c => '.' + c).join('');
for (const type of ['wheel', 'contextmenu', 'dragstart']) {
  addEventListener(type, event => {
    const target = desk.id(event.target);
    setTimeout(() => desk.events.push({type, target, prevented: event.defaultPrevented}), 0);
  }, true);
}
desk.point = (selector, x=.5, y=.5) => {
  for (const el of document.querySelectorAll(selector)) {
    const box = el.getBoundingClientRect();
    const cx = box.left + box.width * x, cy = box.top + box.height * y;
    if (box.width && box.height && el.contains(document.elementFromPoint(cx, cy))) return [cx, cy];
  }
  return null;
};
desk.focus = () => {
  const el = document.activeElement;
  const modal = document.querySelector('#modal:not([hidden])');
  // 各页签名不唯一。按实际节点编号，避免同名按钮或缺页让循环看起来正常。
  const order = modal ? [...modal.querySelectorAll('button, input, select, textarea, [tabindex], a[href]')]
    .filter(item => item.tabIndex >= 0 && !item.matches(':disabled') && !item.closest('[hidden], [inert]') &&
      item.getClientRects().length && getComputedStyle(item).visibility === 'visible') : [];
  const r = el.getBoundingClientRect();
  const target = el.labels?.[0] || el;
  return {id: desk.id(el), index: order.indexOf(el), count: order.length,
    modal: !!modal?.contains(el), visible: target.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2))};
};
desk.layout = () => {
  const modal = document.querySelector('#modal:not([hidden])');
  const drawer = document.querySelector('.ed.drawer-right-open .ed-cat');
  const root = modal || drawer || document.body;
  const issues = [], containers = new Set();
  let checked = 0, deferred = 0;
  // 抽屉收起后按钮仍有宽高。已滚出可视区域的列表项、按设计省略的标签也单列，避免误报。
  const inactive = '[hidden], [inert], .title.out, .ed.mobile-drawers:not(.drawer-right-open) .ed-cat,' +
                   '.ed.mobile-drawers:not(.drawer-left-open) .ed-sheet';
  function clip(el, rect) {
    let cut = rect.left < -2 || rect.top < -2 || rect.right > innerWidth+2 || rect.bottom > innerHeight+2;
    for (let p=el; p && p!==document.body; p=p.parentElement) {
      const s = getComputedStyle(p), box = p.getBoundingClientRect();
      if (s.visibility !== 'visible' || +s.opacity === 0) return 'hidden';
      for (const [overflow, outside] of [
        [s.overflowX, rect.left < box.left-2 || rect.right > box.right+2],
        [s.overflowY, rect.top < box.top-2 || rect.bottom > box.bottom+2]]) {
        if (!outside || overflow === 'visible') continue;
        if (overflow === 'auto' || overflow === 'scroll' || s.textOverflow === 'ellipsis') {
          containers.add(desk.id(p));
          return 'deferred';
        }
        cut = true;
      }
      // 吸附到视口的零件抽屉越过了车间内容区，内容区不再裁切这层。
      if (s.position === 'fixed') break;
    }
    return cut ? 'cut' : 'inside';
  }
  function report(kind, el, rect, detail) {
    issues.push({kind, target: desk.id(el), box: [rect.x, rect.y, rect.width, rect.height].map(Math.round), detail});
  }
  const controls = 'button:enabled, input:enabled, select:enabled, [role=button], .ar-garage .px-hot,' +
                   '.ar-go .px-thr canvas, .ar-go .px-thr-t.r, .ed-stage > canvas, .bt-stage canvas.px';
  for (const el of root.querySelectorAll(controls)) {
    const r = el.getBoundingClientRect();
    if (el.closest(inactive) || !r.width || !r.height) continue;
    const status = clip(el.parentElement, r);
    if (status === 'hidden' || getComputedStyle(el).visibility !== 'visible') continue;
    if (status === 'deferred') { deferred++; continue; }
    checked++;
    if (status === 'cut') report('控件越界', el, r);
    const hit = (x,y) => document.elementFromPoint(r.x+r.width*x,r.y+r.height*y);
    const middle = hit(.5,.5);
    // 自绘复选框通过整个 label 接收点击，钟表和猫咪有各自的画布命中区。
    const target = el.labels?.[0] || el;
    if (middle && !target.contains(middle) && !middle.closest('.workshop-cat-hit')) {
      const partial = [[.2,.2],[.8,.2],[.2,.8],[.8,.8]].some(([x,y])=>target.contains(hit(x,y)));
      report(partial ? '中心被遮' : '五点均被挡', el, r, desk.id(middle.closest('button') || middle));
    }
  }
  // 只测 DOM 里实际排版的文字。图中烘焙的字、画布和字体外观留给截图复核。
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node; (node = walk.nextNode());) {
    const el = node.parentElement;
    if (!node.data.trim() || el.closest(inactive + ',script,style,svg,canvas') || !el.getClientRects().length) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      if (r.width && r.height && clip(el,r) === 'cut') {
        report('疑似裁字', el, r, node.data.trim().slice(0,45));
        break;
      }
    }
  }
  // 移开后仍挂在正文的信封会吃掉下一页的指针。即便两页碰巧没有相交控件也要拦住。
  const letter = document.querySelector('.lic-letter-fly');
  if (letter) {
    const box = letter.getBoundingClientRect();
    if (SA.current !== 'garage' || !letter.closest('#side .top-gap')) {
      report('来函越出车间', letter, box);
    } else if (!modal && !drawer && box.width && box.height && !desk.point('.lic-letter-fly')) {
      report('来函不可点击', letter, box);
    }
  }
  const width = document.scrollingElement.scrollWidth - innerWidth;
  return {checked, deferred, containers:[...containers], extraWidth: width, issues};
};
"""


def run_case(client, origin, language, width, height, out):
    """每种桌面尺寸从新标题开始。使用新回环端口，避免前一局进度污染后续入口。"""
    name = f'{language}-{width}x{height}'
    result = {'case': name, 'pages': {}, 'input': {}, 'audit': []}
    audit, signals = result['audit'], result['input']

    def js(expression):
        return evaluate(client, expression)

    def wait(expression, seconds=15):
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            if js(expression):
                return
            if errors := js('window.desk?.errors'):
                raise AssertionError((name, errors))
            time.sleep(.04)
        raise AssertionError((name, expression, js('[location.href, window.SA?.current, window.desk?.errors]')))

    def frame():
        js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))')

    def capture(page):
        """抓取当前页的布局和可选截图。异常、空白页与根页面横向溢出视为回归。"""
        frame()
        # 只等当前层的有限入场动画，保留来函悬浮等循环效果。入场位置不能当作最终裁切。
        wait("""[...document.querySelectorAll('.lic-letter-fly, .yard-board, .ed-cat')].every(el =>
            el.getAnimations().every(a => a.playState !== 'running' || !Number.isFinite(a.effect.getComputedTiming().endTime)))""")
        report = js('desk.layout()')
        if out:
            data = client.call('Page.captureScreenshot', {'format': 'png'})['data']
            (out / f'{name}-{page}.png').write_bytes(base64.b64decode(data))
        if errors := js('desk.errors'):
            raise AssertionError((name, page, errors))
        if not report['checked'] or report['extraWidth'] > 1:
            raise AssertionError((name, page, report))
        result['pages'][page] = report
        for issue in report['issues']:
            if (issue['kind'] in ('五点均被挡', '来函越出车间', '来函不可点击')
                    or issue.get('detail') == 'button.lic-letter-fly'):
                raise AssertionError((name, page, issue))
            audit.append(f'{page} {issue["kind"]} {issue["target"]}')

    def point(selector, x=.5, y=.5):
        pos = js(f'desk.point({json.dumps(selector)}, {x}, {y})')
        if not pos:
            raise AssertionError((name, '控件无法命中', selector, js('desk.layout().issues')))
        return pos

    def mouse(kind, pos, button='left', **extra):
        client.call('Input.dispatchMouseEvent', {
            'type': kind, 'x': pos[0], 'y': pos[1], 'button': button, **extra,
        })

    def click(selector, button='left'):
        pos = point(selector)
        for kind in ('mousePressed', 'mouseReleased'):
            mouse(kind, pos, button, clickCount=1)

    def key(code, kind=None, modifiers=0, repeat=False):
        values = {'Tab': (9, 'Tab'), 'Escape': (27, 'Escape'), 'Space': (32, ' '), 'Enter': (13, 'Enter'),
                  'KeyA': (65, 'a'), 'KeyD': (68, 'd'), 'ArrowRight': (39, 'ArrowRight')}
        number, text = values[code]
        for action in ([kind] if kind else ['keyDown', 'keyUp']):
            client.call('Input.dispatchKeyEvent', {
                'type': action, 'code': code, 'key': text, 'windowsVirtualKeyCode': number, 'modifiers': modifiers,
                'autoRepeat': repeat,
                # 原生按钮由回车的字符事件激活，仅派 keyDown 不能检验真实的二次打开。
                'text': {'Enter': '\r', 'Space': ' '}.get(code, '') if action == 'keyDown' else '',
            })

    def drag(selector):
        """拖过标题字或来函蜡印，保留原生选择、拖拽的证据，不把内容拖出浏览器。"""
        start = point(selector, .25)
        mouse('mousePressed', start, buttons=1, clickCount=1)
        direction = 1 if selector == '.title-save' else -1
        for dx in (8, 20, 40, 80):
            end = [start[0] + direction * dx, start[1]]
            mouse('mouseMoved', end, buttons=1)
        client.call('Input.cancelDragging')
        mouse('mouseReleased', end, clickCount=1)
        frame()

    def menu(selector, native=False):
        """核对事件确实到达原控件，姓名框保留浏览器编辑菜单。"""
        before = js('desk.events.length')
        click(selector, 'right')
        wait(f'desk.events.slice({before}).some(event => event.type === "contextmenu")')
        event = js(f'desk.events.slice({before}).find(event => event.type === "contextmenu")')
        if event['prevented'] == native:
            raise AssertionError((name, selector, '右键默认动作不符', event))

    def cycle_focus(page):
        """检验每个能点击的控件都能依次抵达并滚入视口，正反两向各走一整圈。"""
        frame()
        first = js('desk.focus()')
        if not first['modal'] or not first['visible'] or first['index'] < 0 or first['count'] < 2:
            raise AssertionError((name, page, '弹窗初始焦点不可用', first))
        for direction in (1, -1):
            for step in range(1, first['count'] + 1):
                key('Tab', modifiers=8 if direction < 0 else 0)
                current = js('desk.focus()')
                expected = (first['index'] + step * direction) % first['count']
                if not current['visible'] or not current['modal'] or current['index'] != expected:
                    raise AssertionError((name, page, '弹窗焦点错误', direction, step, expected, current))
        signals.setdefault('tabCycles', {})[page] = first['count']

    def close_settings(scene, selector):
        """按 Esc 关闭时有的入口随余额栏重建，要回到正在屏幕上的同一功能。"""
        key('Escape')
        wait(f'document.querySelector("#modal").hidden && SA.current === "{scene}"')
        frame()
        if not js(f'document.activeElement.matches({json.dumps(selector)}) && desk.focus().visible'):
            raise AssertionError((name, scene, '关闭设置未归还焦点', js('desk.focus()')))
        signals.setdefault('returned', []).append(scene)

    def test_garage_input():
        """拖动蜡印不会拖出图片，编辑姓名仍能全选和右击，原值不落盘修改。"""
        if js('!!desk.point(".lic-env-wax img",.25)'):
            drag('.lic-env-wax img')
            if js('desk.events.some(event => event.type === "dragstart" && !event.prevented)'):
                raise AssertionError((name, '蜡印可被拖出车间'))
            signals['wax'] = True
        if not js('!!desk.point(".plate-name")'):
            if width > 1100:
                raise AssertionError((name, '宽屏车名输入框不可用'))
            return
        original = js('document.querySelector(".plate-name").value')
        click('.plate-name')
        key('KeyA', modifiers=2)
        if not original or not js("""document.activeElement.matches('.plate-name') &&
            document.activeElement.selectionStart === 0 &&
            document.activeElement.selectionEnd === document.activeElement.value.length"""):
            raise AssertionError((name, '车名不能原生全选'))
        menu('.plate-name', native=True)
        if js('document.querySelector(".plate-name").value') != original:
            raise AssertionError((name, '查看车名意外改值'))
        signals['nativeName'] = True

    def test_drive_input():
        """先分别验证启动和松键，再叠加修饰键与同向多键，避免只查最后一帧漏掉误动。"""
        for code, side in [('KeyA', 'left'), ('KeyD', 'right')]:
            key(code, 'keyDown')
            wait('desk.fight.keys.' + side)
            key(code, 'keyUp')
            if js('desk.fight.keys.left || desk.fight.keys.right'):
                raise AssertionError((name, code, '松键后仍在驾驶'))
        signals['drive'] = True
        for modifier in (2, 1, 4):
            for code in ('ArrowRight', 'KeyA', 'Space'):
                key(code, 'keyDown', modifier)
                if js('desk.fight.keys.left || desk.fight.keys.right || desk.fight.keys.fire || desk.fight.keys.space'):
                    raise AssertionError((name, code, modifier, '组合键启动驾驶或射击'))
                key(code, 'keyUp', modifier)
            key('KeyD', 'keyDown')
            key('ArrowRight', modifiers=modifier)
            if not js('desk.fight.keys.right'):
                raise AssertionError((name, modifier, '组合键误停另一个驾驶键'))
            key('KeyD', 'keyUp', modifier)
            if js('desk.fight.keys.right'):
                raise AssertionError((name, modifier, '修饰键导致油门卡住'))
        signals['ctrlRight'] = False
        for first, second in [('KeyD', 'ArrowRight'), ('ArrowRight', 'KeyD')]:
            key(first, 'keyDown')
            key(second, 'keyDown')
            key(first, 'keyUp')
            if not js('desk.fight.keys.right'):
                raise AssertionError((name, first, '松开一枚同向键误停'))
            key(second, 'keyUp')
            if js('desk.fight.keys.right'):
                raise AssertionError((name, second, '两枚键松开仍在驾驶'))
        key('Space', 'keyDown')
        wait('desk.fight.keys.fire')
        key('Space', 'keyUp', 2)
        if js('desk.fight.keys.fire || desk.fight.keys.space'):
            raise AssertionError((name, '按下修饰键后扳机无法释放'))
        signals['multiKey'] = True

    client.call('Emulation.setDeviceMetricsOverride', {
        'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False,
    })
    client.call('Page.navigate', {'url': origin + '/?lang=' + language})
    wait(f'location.origin === {json.dumps(origin)} && !!window.SA?.Editor && !!document.querySelector(".title-skip:enabled")', 45)
    if js('[SA.I18n.locale, innerWidth, innerHeight, matchMedia("(pointer:fine)").matches]') != [language, width, height, True]:
        raise AssertionError((name, '语言或桌面输入模式未生效'))
    wait('!!SA.BUILD')
    wait("!!SA.Audio?.mix && SA.WarAudio.enabled && SA.Audio.ready('war.ui.lever')")
    result['build'] = js('SA.BUILD')
    capture('title')
    point('.title-go')
    drag('.title-save')
    signals['selection'] = js('getSelection().toString().length')
    if signals['selection']:
        raise AssertionError((name, '拖过标题存档行选中了文字'))
    menu('.title-go')
    click('.title-skip')
    wait('SA.current==="garage" && !document.querySelector(".title") && !!desk.point(".ed-lever button")')
    wait('!!document.querySelector("#side .top-gap .lic-letter-fly")')
    capture('garage')
    if not js('!!desk.point(".lic-letter-fly") || !!desk.point(".ed-lic-crest")'):
        raise AssertionError((name, '来函和盾徽都无法拆信'))
    test_garage_input()
    # 车间猫咪会走过画布中心。缩放选当下裸露的蓝图区域，保留中心遮挡的审计记录。
    canvas = js('[[.12,.12],[.85,.18],[.5,.5],[.12,.8]].map(p => desk.point(".ed-stage > canvas",...p)).find(Boolean)')
    if not canvas:
        raise AssertionError((name, '车间画布未找到可操作区域'))
    for delta in (-100, 100):
        mouse('mouseWheel', canvas, 'none', deltaX=0, deltaY=delta)
        frame()
    if js('scrollX || scrollY'):
        raise AssertionError((name, '车间滚轮带动根页面'))
    if js('!!desk.point(".ed-drawer-tab-right")'):
        click('.ed-drawer-tab-right')
        wait('!!desk.point(".ed-cat .mrow")')
        capture('parts')
        click('.ed-drawer-tab-right')
        wait('!document.querySelector(".drawer-right-open")')

    # 设置只操作焦点和关闭键，不触发音量、删档或任何设置项。
    gear = '#side .px-btn:last-child'
    click(gear)
    wait('!!document.querySelector("#modal:not([hidden]) .settings-audio")')
    capture('settings')
    cycle_focus('garage')
    close_settings('garage', gear)
    key('Enter')
    wait('!!document.querySelector("#modal:not([hidden]) .settings-audio")')
    # 点实际的遮罩空白。鼠标的默认落焦不应覆盖关闭动作归还的齿轮。
    if js('document.elementFromPoint(1, 1).id === "modal"'):
        for kind in ('mousePressed', 'mouseReleased'):
            mouse(kind, [1, 1], clickCount=1)
        wait('document.querySelector("#modal").hidden')
        frame()
        if not js(f'document.activeElement.matches({json.dumps(gear)})'):
            raise AssertionError((name, '点遮罩关闭丢失焦点'))
        signals['backdrop'] = True
    else:
        close_settings('garage', gear)
    click('.ed-lever button')
    wait('SA.current==="arena" && !!desk.point(".ar-go .px-thr canvas, .m-fight-btn")')
    capture('arena')
    click('.ch-tab.tab-commercial')
    wait('!!document.querySelector(".tab-commercial.on")')
    capture('commercial')
    click('.ch-tab.tab-qualifier')
    wait('!!document.querySelector(".tab-qualifier.on")')
    click('.arena-tools .px-btn:last-child')
    wait('!!document.querySelector("#modal:not([hidden]) .settings-audio")')
    cycle_focus('arena')
    close_settings('arena', '.arena-tools .px-btn:last-child')
    click('.ar-go .px-thr canvas, .m-fight-btn')
    wait('SA.current==="battle" && !!SA.Battle.debug.B')
    if js('SA.Battle.debug.B.intro?.mode === "cine"'):
        key('ArrowRight')
    wait('!SA.Battle.debug.B.intro && SA.Battle.debug.B.t>0 && !!desk.point(".bt-settings")')
    capture('battle')

    # 修饰键组合与战斗输入分开观察。临时标签页引起真实 blur，不模拟系统快捷键。
    signals['mode'] = js('desk.fight = SA.Battle.debug.B; desk.fight.opts.mode')
    if signals['mode'] != 'campaign':
        raise AssertionError((name, '海选未进入战役战斗'))
    test_drive_input()
    menu('.bt-stage canvas.px')
    key('KeyD', 'keyDown')
    key('Space', 'keyDown')
    wait('desk.fight.keys.right && desk.fight.keys.fire && desk.fight.p.fireHeld')
    client.call('Page.bringToFront')
    before = js('desk.blur')
    temp = client.call('Target.createTarget', {'url': 'about:blank'})['targetId']
    try:
        client.call('Target.activateTarget', {'targetId': temp})
        wait(f'desk.blur > {before}', 5)
        signals['released'] = js('!Object.values(desk.fight.keys).some(Boolean) && !desk.fight.p.fireHeld && !desk.fight.p.release')
    finally:
        client.call('Page.bringToFront')
        client.call('Target.closeTarget', {'targetId': temp})
    if not signals['released']:
        raise AssertionError((name, '窗口失焦后残留驾驶或扳机'))
    key('KeyD', 'keyUp')
    key('Space', 'keyUp')
    key('Escape', 'keyDown')
    wait('!document.querySelector("#modal").hidden')
    key('Escape', 'keyDown', repeat=True)
    key('Escape', 'keyUp')
    capture('pause')
    paused = js('desk.fight.t')
    cycle_focus('pause')
    if js('desk.fight.t') != paused:
        raise AssertionError((name, '暂停窗口未冻结战斗'))
    key('Escape')
    wait('document.querySelector("#modal").hidden && SA.current==="battle"')
    wait(f'desk.fight.t > {paused}')
    click('.bt-settings')
    wait('!!document.querySelector("#modal:not([hidden]) .settings-audio")')
    capture('battle-settings')
    cycle_focus('battle')
    close_settings('battle', '.bt-settings')
    signals['events'] = js('desk.events')
    wheels = [event for event in signals['events'] if event['type'] == 'wheel']
    if len(wheels) < 2 or not all(event['prevented'] for event in wheels):
        raise AssertionError((name, '车间滚轮未完整接收和拦截', wheels))
    if errors := js('desk.errors'):
        raise AssertionError((name, errors))
    print(name, len(result['pages']), '页', ' ｜ '.join(audit) or '通过', flush=True)
    return result


def main():
    """同一临时浏览器按顺序跑完矩阵，所有站点都只在本机开放。"""
    parser = argparse.ArgumentParser()
    parser.add_argument('--full', action='store_true', help='追加桌面尺寸')
    parser.add_argument('--out', type=pathlib.Path, help='保存原始截图和审计数据的目录')
    args = parser.parse_args()
    sizes = [(1280, 720), (960, 540)]
    if args.full:
        sizes += [(1920, 1080), (800, 450)]
    if args.out:
        args.out.mkdir(exist_ok=True, parents=True)
    reports = []
    with browser(hide_scrollbars=False) as client:
        client.call('Page.enable')
        client.call('Page.addScriptToEvaluateOnNewDocument', {'source': PROBE})
        for width, height in sizes:
            languages = ('zh-CN', 'en') if args.full else ('zh-CN' if width == 1280 else 'en',)
            for language in languages:
                with preview_server(Assets) as server:
                    origin = f'http://127.0.0.1:{server.server_port}'
                    reports.append(run_case(client, origin, language, width, height, args.out))
                if args.out:
                    (args.out / 'audit.json').write_text(json.dumps(reports, indent=2, ensure_ascii=False), encoding='utf-8')


if __name__ == '__main__':
    main()
