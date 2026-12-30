"""桌面实机体验检查。默认检查常用简中和窄屏英文，--full 交叉检查两种语言的四档尺寸。

--out 指定截图和 audit.json 的保存位置。独立静音 Chrome 只访问回环静态服务。
已有体验问题供排查，运行异常、关键入口失效和未登记的完全遮挡会以非零状态退出。
"""
import argparse
import base64
import json
import pathlib
import time
from http.server import SimpleHTTPRequestHandler
from urllib.parse import urlsplit

from browser_probe import ROOT, browser, evaluate, preview_server


class Assets(SimpleHTTPRequestHandler):
    """只提供首页和明确的静态资源，拒绝目录列表、存档和工具写接口。"""
    def translate_path(self, path):
        item = (ROOT / urlsplit(path).path.lstrip('/')).resolve()
        if item == ROOT:
            item = ROOT / 'index.html'
        if item in (ROOT / 'index.html', ROOT / 'tools/free-arena.js'):
            return str(item)
        # 只取随仓短音和备用图，避免工具把长配乐整个带入验收会话。
        if item.parent == ROOT / 'assets' and item.suffix == '.png':
            return str(item)
        if item.is_relative_to(ROOT / 'audio') and item.suffix in ('.wav', '.ogg'):
            return str(item)
        if (item.parent, item.suffix) in ((ROOT / 'js', '.js'), (ROOT / 'config', '.json'), (ROOT / 'css', '.css')):
            return str(item)
        return str(ROOT / '.missing')

    def do_GET(self):
        try:
            super().do_GET()
        except ConnectionError:
            # 换页时浏览器可能取消尚未完成的声音预取，脚本与样式传输错误仍要报告。
            if not self.path.startswith('/audio/'):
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
  const el = document.activeElement, r = el.getBoundingClientRect();
  return {id: desk.id(el), modal: !!el.closest('#modal'), body: el === document.body,
    visible: el.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2))};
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
  // 来函有自己的点击处理。只有它实际盖住下层区域时才记录，光有相交的矩形不算。
  const letter = document.querySelector('body > .lic-letter-fly');
  if (letter && !modal) {
    const a = letter.getBoundingClientRect();
    for (const el of document.querySelectorAll('.ar-side-scroll,.bt-stage canvas.px')) {
      const b = el.getBoundingClientRect();
      const x = Math.max(a.x,b.x), y = Math.max(a.y,b.y);
      const w = Math.min(a.right,b.right)-x, h = Math.min(a.bottom,b.bottom)-y;
      if (w>1 && h>1 && letter.contains(document.elementFromPoint(x+w/2,y+h/2)))
        report('来函跨页遮挡', el, new DOMRect(x,y,w,h), desk.id(letter));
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
            # 已确认来函遮挡。其他可见控件五个位置都由别的元素接收点击时，按新回归阻断。
            if issue['kind'] == '五点均被挡' and issue.get('detail') != 'button.lic-letter-fly':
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

    def key(code, kind=None, modifiers=0):
        values = {'Tab': (9, 'Tab'), 'Escape': (27, 'Escape'), 'Space': (32, ' '),
                  'KeyA': (65, 'a'), 'KeyD': (68, 'd'), 'ArrowRight': (39, 'ArrowRight')}
        number, text = values[code]
        for action in ([kind] if kind else ['keyDown', 'keyUp']):
            client.call('Input.dispatchKeyEvent', {
                'type': action, 'code': code, 'key': text, 'windowsVirtualKeyCode': number, 'modifiers': modifiers,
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

    client.call('Emulation.setDeviceMetricsOverride', {
        'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False,
    })
    client.call('Page.navigate', {'url': origin + '/?lang=' + language + '&warAudio=0'})
    wait(f'location.origin === {json.dumps(origin)} && !!window.SA?.Editor && !!document.querySelector(".title-skip:enabled")', 45)
    if js('[SA.I18n.locale, innerWidth, innerHeight, matchMedia("(pointer:fine)").matches]') != [language, width, height, True]:
        raise AssertionError((name, '语言或桌面输入模式未生效'))
    wait('!!SA.BUILD')
    result['build'] = js('SA.BUILD')
    capture('title')
    point('.title-go')
    drag('.title-save')
    signals['selection'] = js('getSelection().toString().length')
    if signals['selection']:
        audit.append('拖过标题存档行选中了文字')
    click('.title-go', 'right')
    click('.title-skip')
    wait('SA.current==="garage" && !document.querySelector(".title") && !!desk.point(".ed-lever button")')
    capture('garage')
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
    elif js('!!desk.point(".lic-env-wax img",.25)'):
        drag('.lic-env-wax img')

    # 设置只操作焦点和关闭键，不触发音量、删档或任何设置项。
    gear = '#side .px-btn:last-child'
    click(gear)
    wait('!!document.querySelector("#modal:not([hidden]) .settings-audio")')
    capture('settings')
    for index in range(1, 18):
        key('Tab')
        focus = js('desk.focus()')
        if not focus['modal'] and not focus['body']:
            signals['tabEscape'] = [index, focus]
            audit.append(f'设置内 Tab 第 {index} 次落到背景控件')
            break
    key('Escape')
    wait('document.querySelector("#modal").hidden && SA.current==="garage"')
    if not js(f'document.activeElement.matches({json.dumps(gear)})'):
        signals['afterEscape'] = js('desk.focus()')
        audit.append('关闭设置后焦点没有返回入口')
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
    key('Escape')
    wait('document.querySelector("#modal").hidden && SA.current==="arena"')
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
    for code, side in [('KeyA', 'left'), ('KeyD', 'right')]:
        key(code, 'keyDown')
        wait('desk.fight.keys.' + side)
        key(code, 'keyUp')
        if js('desk.fight.keys.left || desk.fight.keys.right'):
            raise AssertionError((name, code, '松键后仍在驾驶'))
    signals['drive'] = True
    key('ArrowRight', 'keyDown', 2)
    signals['ctrlRight'] = js('desk.fight.keys.right')
    key('ArrowRight', 'keyUp', 2)
    if signals['ctrlRight']:
        audit.append('战斗 Ctrl+右方向键触发驾驶')
    click('.bt-stage canvas.px', 'right')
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
    key('Escape')
    wait('!document.querySelector("#modal").hidden')
    capture('pause')
    key('Escape')
    wait('document.querySelector("#modal").hidden && SA.current==="battle"')
    click('.bt-settings')
    wait('!!document.querySelector("#modal:not([hidden]) .settings-audio")')
    capture('battle-settings')
    key('Escape')
    wait('document.querySelector("#modal").hidden && SA.current==="battle"')
    signals['events'] = js('desk.events')
    if not any(e['type'] == 'wheel' for e in signals['events']):
        raise AssertionError((name, '未收到车间滚轮事件'))
    for event in signals['events']:
        if not event['prevented']:
            if event['target'] == 'canvas.px' and event['type'] in ('contextmenu', 'wheel'):
                raise AssertionError((name, '画布未阻止浏览器默认动作', event))
            audit.append(f'{event["target"]} 未阻止 {event["type"]}')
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
