"""创意工坊试验场回归。隔离浏览器访问真实示例链接，用键鼠、触屏和目录拖放驱动正式画面。"""
import argparse
import base64
import json
import pathlib
import time

from browser_probe import ROOT, evaluate, laboratory


# 每个页面独立收集绘制和异常。标记只在首次导航时写入，后续导航不能掩盖删档。
PROBE = r"""
window.audit = { errors: [], paints: 0 };
addEventListener('error', e => audit.errors.push(e.error?.stack || e.message || e.target.src), true);
addEventListener('unhandledrejection', e => audit.errors.push(String(e.reason)));
console.warn = console.error = (...args) => audit.errors.push(args.map(x => x?.stack || JSON.stringify(x)).join(' '));
if (!sessionStorage.workshopProbe) {
  sessionStorage.workshopProbe = '1';
  localStorage.setItem('steam_arena_save_v4', 'workshop-probe');
}
// 既核对主档原串，也观察有无先改后恢复。工坊调节自身画质时不能读取或改写原版会话档位。
audit.storage = [];
for (const method of ['getItem', 'setItem', 'removeItem', 'clear']) {
  const perform = Storage.prototype[method];
  Storage.prototype[method] = function(key, ...args) {
    if (method !== 'getItem' || key === 'steam_arena_scene_fx_level') {
      audit.storage.push({ storage: this === sessionStorage ? 'session' : 'local', method, key });
    }
    return perform.call(this, key, ...args);
  };
}
const drawImage = CanvasRenderingContext2D.prototype.drawImage;
CanvasRenderingContext2D.prototype.drawImage = function(image, ...args) {
  if (image instanceof ImageBitmap) audit.paints++;
  return drawImage.call(this, image, ...args);
};
// 稀疏取样整张实战画布，透明或单色清屏不能仅凭调用过 drawImage 过关。
audit.colors = () => {
  const canvas = document.querySelector('canvas');
  const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  const colors = new Set();
  for (let i = 0; i < pixels.length; i += 4 * 173) {
    if (pixels[i + 3]) colors.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
  }
  return colors.size;
};
// 手操页接管下一帧的调度时机，保证两次按键落在同一步。输入采样、顿帧、物理与绘制仍由页面执行。
audit.control = () => {
  const frames = new Map();
  let id = 0, now = 0;
  window.requestAnimationFrame = draw => { frames.set(++id, draw); return id; };
  window.cancelAnimationFrame = key => frames.delete(key);
  audit.advance = count => {
    now = Math.max(now, performance.now());
    for (let i = 0; i < count; i++) {
      const pending = [...frames.values()];
      frames.clear();
      now += 100;
      for (const draw of pending) draw(now);
    }
  };
};
audit.inspect = () => {
  const s = ModLab.current.state, p = s.p;
  return {
    stage: s.ter.id, part: SA.PartVariants.idOf(p.weapons[0].cell), ai: p.isAI,
    t: s.t, x: p.x, facing: p.facing, turning: !!p.turn, group: p.sel, mode: s.fireMode || null,
    driving: s.keys.right, firing: p.fireHeld, fired: p.events.fire, aim: s.aimScreen,
    shots: Object.fromEntries(p.weapons.map(w => [SA.PartVariants.idOf(w.cell), p.effects[w.cell.id]?.fire || 0])),
  };
};
"""


def verify(client, endpoint, out):
    """依次访问自动演示和手操入口，全部页面共用同一份临时浏览器资料。"""
    client.call('Page.enable')
    client.call('Page.addScriptToEvaluateOnNewDocument', {'source': PROBE})

    def js(source):
        return evaluate(client, source)

    def wait(condition):
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            if js(condition):
                return
            if errors := js('window.audit?.errors'):
                raise AssertionError((condition, errors))
            time.sleep(0.05)
        raise AssertionError((condition, js('[location.href, window.audit?.errors, window.ModLab?.current?.state.t]')))

    def viewport(width, height):
        client.call('Emulation.setDeviceMetricsOverride', {
            'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False,
        })

    def check_frame(name):
        """同时核对实际画布、包内图像绘制、控制台、主存档和页面隔离。"""
        report = js("""({
          colors: audit.colors(), paints: audit.paints, errors: audit.errors,
          ok: !!ModLab.current && !ModLab.current.failed && !SA.S && !SA.Camp &&
            !document.title && !document.body.innerText.trim() &&
            localStorage.getItem('steam_arena_save_v4') === 'workshop-probe'
        })""")
        assert report['ok'] and not report['errors'], (name, report)
        assert not js('audit.storage'), (name, js('audit.storage'))
        assert report['colors'] > 32 and report['paints'] > 0, (name, report)
        if out:
            out.mkdir(exist_ok=True, parents=True)
            image = client.call('Page.captureScreenshot', {'format': 'png'})['data']
            (out / (name + '.png')).write_bytes(base64.b64decode(image))
        print(name, report, flush=True)
        js('audit.paints = 0')

    def key(code, action=None):
        for kind in ([action] if action else ['keyDown', 'keyUp']):
            client.call('Input.dispatchKeyEvent', {'type': kind, 'code': code})

    def mouse(kind, x=1160, y=338):
        button = 'none' if kind == 'mouseMoved' else 'left'
        client.call('Input.dispatchMouseEvent', {
            'type': kind, 'x': x, 'y': y, 'button': button, 'clickCount': 1,
        })

    def advance(count):
        state = js(f'audit.advance({count}); audit.inspect()')
        if errors := js('audit.errors'):
            raise AssertionError(errors)
        return state

    def restart():
        js('audit.before = ModLab.current; true')
        key('Enter')
        wait('ModLab.current && ModLab.current !== audit.before')
        return advance(3)

    def check_quality():
        """慢帧让当前工坊画笔主动降档，重新挂载后应从设备初始档开始，全程不访问原版会话键。"""
        levels = js("""(() => {
          const preview = ModLab.current;
          const back = SA.Scenes.fxBack;
          const levels = [];
          SA.Scenes.fxBack = (id, pen, frame) => {
            back(id, pen, frame);
            levels.push(frame.quality.level);
          };
          let time = performance.now() + 2000;
          const now = performance.now;
          try {
            performance.now = () => time;
            for (let i = 0; i < 14; i++) {
              time += 100;
              preview.draw();
            }
            preview.attach(document.querySelector('canvas'));
            preview.draw();
            return levels;
          } finally {
            performance.now = now;
            SA.Scenes.fxBack = back;
          }
        })()""")
        assert levels[0] == 2 and 1 in levels and levels[-2:] == [0, 2], levels
        assert not js('audit.storage'), js('audit.storage')
        print('慢帧与重新挂载的独立画质', levels, flush=True)

    def open_example(query, stage, part, manual=False):
        """等新文档就绪再读预览，避免上一页的 ModLab 在导航期间误报成功。"""
        url = endpoint + '/tools/mod-lab.html?pack=' + query + ('&play=1' if manual else '')
        client.call('Page.navigate', {'url': url})
        wait(f'location.href === {json.dumps(url)} && !!window.ModLab')
        js('ModLab.ready')
        assert js('!!ModLab.current && !ModLab.current.failed'), js('audit.errors')
        initial = js('audit.inspect()')
        assert (initial['stage'], initial['part'], initial['ai']) == (stage, part, not manual), initial
        assert initial['t'] == 0, initial
        if query == 'rivetstorm' and not manual:
            check_quality()
        js('audit.before = ModLab.current; audit.paints = 0')
        if manual:
            js('audit.control()')
            mouse('mousePressed')
            wait('ModLab.current && ModLab.current !== audit.before')
            run = advance(5)
            for _ in range(14):
                if run['fired']:
                    break
                run = advance(5)
            mouse('mouseReleased')
            assert run['firing'] and run['fired'] > 0 and run['aim'] == [1160, 338], run
        else:
            mouse('mousePressed')
            mouse('mouseReleased')
            wait('ModLab.current && ModLab.current !== audit.before && ModLab.current.state.t > 0.2')
        check_frame(query.replace('&', '-').replace('=', '-') + ('-manual' if manual else '-demo'))

    def check_drop(manual):
        """暂停新包的一次真实文件读取，再尝试重开旧包。解码结束后必须仍由新包接管。"""
        js("""(() => {
          audit.previous = ModLab.current;
          const read = FileSystemFileHandle.prototype.getFile;
          FileSystemFileHandle.prototype.getFile = async function() {
            if (this.name === 'flux.png') await new Promise(resolve => audit.release = resolve);
            return read.call(this);
          };
        })()""")
        directory = ROOT / 'modding/examples/aurora'
        data = {'items': [], 'files': [str(directory.resolve())], 'dragOperationsMask': 1}
        for kind in ('dragEnter', 'dragOver', 'drop'):
            client.call('Input.dispatchDragEvent', {'type': kind, 'x': 640, 'y': 360, 'data': data})
        wait('!!audit.release')
        for _ in range(3):
            mouse('mousePressed', 640, 350)
            mouse('mouseReleased', 640, 350)
        if manual:
            # 旧局仍在画面上运行。换包期间按下掉头，动作只应交给解码完毕的新车。
            key('Enter')
            key('KeyE')
            assert not advance(2)['turning']
        js('audit.release()')
        wait("ModLab.current && ModLab.current !== audit.previous && audit.inspect().part === 'flux'")
        if manual:
            state = advance(5)
            assert not state['ai'] and state['t'] > 0 and not state['firing'] and state['turning'], state
        else:
            wait('ModLab.current.state.t > 0.2')
        check_frame('drop-manual' if manual else 'drop-demo')

    def keyboard():
        """验证连续按键的顺序、失焦清空、按住时重开，以及实车完成掉头。"""
        start = restart()
        mouse('mouseMoved')
        key('KeyD', 'keyDown')
        key('Space', 'keyDown')
        key('KeyX')
        hold = advance(7)
        assert hold['mode'] == 'hold' and not hold['fired'] and hold['x'] > start['x'], hold
        key('KeyX')
        assert advance(1)['mode'] is None
        key('KeyX')
        key('KeyX')
        run = advance(8)
        assert run['mode'] is None and run['shots']['spinner'] > 0 and run['driving'], run
        js("dispatchEvent(new Event('blur'))")
        stopped = advance(8)
        assert not stopped['firing'] and not stopped['driving'] and stopped['aim'] is None, stopped
        assert stopped['fired'] == run['fired'], (run, stopped)
        key('Space', 'keyUp')
        key('KeyD', 'keyUp')

        # 前后炮射界相反。连切两次后朝左射击，检查真正出膛的后炮。
        restart()
        key('KeyR')
        key('KeyR')
        mouse('mouseMoved', 131, 383)
        key('Space', 'keyDown')
        key('KeyD', 'keyDown')
        rear = advance(12)
        assert rear['group'] == 'group3_rear' and rear['shots']['spur'] > 0, rear
        key('KeyR')
        assert advance(1)['group'] == start['group']
        fresh = restart()
        assert not fresh['fired'] and not fresh['driving'] and not fresh['firing'], fresh
        key('Space', 'keyUp')
        key('KeyD', 'keyUp')
        key('KeyE')
        assert advance(3)['turning']
        turned = advance(26)
        assert not turned['turning'] and turned['facing'] == -fresh['facing'], turned
        check_frame('keyboard-turn')
        print('键盘主炮、后炮发射数', run['shots']['spinner'], rear['shots']['spur'], flush=True)

    def touch():
        """窄屏双指独立捕获。第二指拖瞄时第一指仍在行驶，松手后左上触点单独掉头。"""
        viewport(994, 518)
        client.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 2})

        def send(kind, *points):
            client.call('Input.dispatchTouchEvent', {
                'type': kind, 'touchPoints': [
                    {'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(points, 1)
                ],
            })

        # Chromium 会合并连续的触屏移动。等第二指的真实 pointermove 到页后再推进采样。
        js("""audit.moves = new Set();
            addEventListener('pointermove', e => {
              if (e.pointerType === 'touch') audit.moves.add(Math.round(e.clientX));
            })""")
        start = restart()
        send('touchStart', (113, 437))
        send('touchMove', (252, 432))
        wait('audit.moves.has(252)')
        drive = advance(10)
        assert drive['driving'] and not drive['firing'] and drive['x'] > start['x'], drive
        send('touchStart', (252, 432), (854, 355))
        fire = advance(8)
        assert fire['driving'] and fire['firing'] and fire['shots']['spinner'] > 0, fire
        send('touchMove', (255, 431), (812, 220))
        wait('audit.moves.has(812)')
        aim = advance(5)
        assert aim['driving'] and aim['firing'] and aim['aim'][1] < fire['aim'][1], (fire, aim)
        check_frame('touch-aim')
        send('touchEnd')
        stop = advance(6)
        assert not stop['driving'] and not stop['firing'], stop
        send('touchStart', (96, 47))
        send('touchEnd')
        turned = advance(29)
        assert not turned['turning'] and turned['facing'] == -start['facing'], turned
        check_frame('touch-turn')

    viewport(1280, 720)
    open_example('unknown&stage=missing&player=missing', 'flat', 'comet')
    open_example('rivetstorm&stage=forge&player=breaker', 'foundry', 'repeater')
    check_drop(False)
    for pack, stage, part in [('aurora', 'escarpment', 'flux'), ('rivetstorm', 'tunnel', 'riveter'),
                              ('swarm', 'parade', 'spinner')]:
        open_example(pack, stage, part)
        open_example(pack, stage, part, True)
    keyboard()
    touch()
    check_drop(True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=pathlib.Path, help='可选的实际画面截图目录')
    options = parser.parse_args()
    with laboratory() as session:
        verify(*session, options.out)
