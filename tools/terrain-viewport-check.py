"""用 python tools/terrain-viewport-check.py 检查主画布与竖屏特写的真实指针和同种子弹着。"""
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

sys.dont_write_bytecode = True
from html5_game_mcp import CDP
from serve import NoCache, PreviewServer

ROOT = pathlib.Path(__file__).resolve().parent.parent


class Static(NoCache):
    """仅在回环地址提供静态游戏和读取接口，禁止测试回写任何配置。"""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        try:
            super().do_GET()
        except ConnectionError:
            # 切换试驾场地时，浏览器会取消上一页仍在下载的资源。
            pass

    def do_POST(self):
        self.send_error(405)

    def log_message(self, *_args):
        pass


# 每次点击从同一份试驾票据重开，冻结时钟，由调试步进推进一倍速模拟。
# 从实际特写画布的取图参数反算 CSS 点，不能调用 aimWorld 代替原生输入。
SETUP = """
(async scope => {
  SA.Battle.start(SA.CampUI.terrainTrial('foundry', false));
  const d = SA.Battle.debug, b = d.B, main = document.querySelector('.bt-stage canvas.px');
  b.intro = null; b.frozen = true; b.replayDriver = () => {}; b.fireMode = 'manual';
  d.place('p', 451); d.place('e', 694);
  const hits = [];
  b.onEvent = (type, e) => { if (type === 'impact') hits.push([e.terrain, e.x, e.y]); };
  window.readShot = () => {
    d.step(1 / 60);
    const aim = b.aim?.slice();
    d.step(0.4);
    return [aim, hits, b.p.events.fire, b.speed];
  };
  const canvas = scope ? document.querySelector('.bt-scope') : main;
  const ctx = canvas.getContext('2d');
  let crop = scope ? null : [0, 0, 1280, 720];
  if (scope) {
    const draw = ctx.drawImage.bind(ctx);
    ctx.drawImage = (src, ...args) => {
      if (src === main) crop = args.slice(0, 4).map(x => x * 1280 / main.width);
      return draw(src, ...args);
    };
  }
  d.step(0.9);
  for (let i = 0; i < 90; i++) {
    await new Promise(requestAnimationFrame);
    if (i > 2 && crop) break;
  }
  if (!crop?.every(Number.isFinite)) throw Error('特写裁框未生成或坐标无效');
  if (scope) {
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const colors = new Set();
    for (let j = 0; j < pixels.length; j += 4 * 37) if (pixels[j + 3]) colors.add(pixels[j]);
    if (colors.size < 16) throw Error('竖屏特写为空');
  }
  const [l, t, w, h] = crop, c = b.cam, rect = canvas.getBoundingClientRect(), wall = b.ter.solids[0];
  const target = [wall.x0, wall.y0 + 27];
  const x = rect.x + rect.width * ((target[0] - c.x) * c.z - l) / w;
  const y = rect.y + rect.height * ((target[1] - c.y) * c.z - t) / h;
  if (document.elementFromPoint(x, y) !== canvas) throw Error('墙边触点被遮住或在裁框外');
  return { x, y, target };
})
"""


# 只改变表现开关。用同一票据点射外坡，核对实弹交点、喷溅起点和半秒后的回收。
GROUND_SHOT = """
(mode => {
  const opts = SA.CampUI.terrainTrial('quarry', false);
  opts.trial.originalView = mode === 'original';
  SA.Scenes.setFx(mode !== 'off');
  SA.Battle.start(opts);
  const d = SA.Battle.debug, b = d.B;
  b.intro = null; b.frozen = true; b.replayDriver = () => {}; b.fireMode = 'manual';
  d.place('p', -257); d.place('e', 545);
  let hit;
  b.onEvent = (type, e) => { if (type === 'impact') hit = [e.terrain, e.x, e.y, b.t]; };
  d.step(0.9);
  d.aimWorld(42, b.ter.at(42));
  b.keys.tap = true;
  for (let i = 0; i < 60 && !hit; i++) d.step(1 / 60);
  const spray = b.parts.filter(p => p.type === 'soil' || p.type === 'soilChip');
  const root = spray.find(p => p.type === 'soil');
  d.step(0.5);
  return [hit, b.p.events.fire, b.p.events.terrainBlock, b.p.dealt, b.speed,
    spray.length, root && [root.x, root.y], spray.some(p => b.parts.includes(p))];
})
"""


def check(cdp):
    """分别用真实鼠标和触摸协议打同一发，不向页面注入任何标记。"""
    def js(expression):
        result = cdp.call('Runtime.evaluate', {'expression': expression, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in result:
            raise AssertionError(result['exceptionDetails'])
        return result['result'].get('value')

    for _ in range(150):
        time.sleep(.1)
        if js('!!window.SA?.Battle?.debug?.B'):
            break
    else:
        raise AssertionError('试驾启动超时')

    reference = None
    for width, height, scope in [(1280, 800, False), (844, 390, False), (390, 844, False), (390, 844, True)]:
        touch = width < 1000
        cdp.call('Emulation.setTouchEmulationEnabled', {'enabled': touch})
        cdp.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height,
            'deviceScaleFactor': 1, 'mobile': touch})
        point = js(SETUP + '(' + json.dumps(scope) + ')')
        xy = {'x': point['x'], 'y': point['y']}
        if touch:
            cdp.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [xy]})
            cdp.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        else:
            for event in ['mousePressed', 'mouseReleased']:
                cdp.call('Input.dispatchMouseEvent', {**xy, 'type': event, 'button': 'left', 'clickCount': 1})
        aim, hits, fired, speed = js('readShot()')
        assert aim and max(abs(u - v) for u, v in zip(aim, point['target'])) < .01, (aim, point)
        assert fired == 1 and speed == 1 and hits and hits[0][:2] == ['brick', point['target'][0]], hits
        if reference is None:
            reference = hits
        assert hits == reference, (width, scope, hits, reference)
        print(width, height, '特写' if scope else '主画布', '世界瞄点', aim, '弹着', hits)

    # 减少动态效果在开场时读取，各组均重新开局，不清除或改写已经生成的粒子。
    reference = None
    for mode in ['on', 'off', 'reduce', 'original']:
        motion = 'reduce' if mode == 'reduce' else 'no-preference'
        cdp.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': motion}]})
        hit, fired, blocked, damage, speed, count, root, kept = js(GROUND_SHOT + '(' + json.dumps(mode) + ')')
        assert hit and hit[0] == 'ground' and (fired, blocked, damage, speed) == (1, 1, 0, 1), (mode, hit)
        if mode == 'on':
            reference = hit
            assert count == 4 and root == hit[1:3], (count, root, hit)
        else:
            assert count == 0 and hit == reference, (mode, count, hit, reference)
        assert not kept, mode
        print('采石坡', mode, '弹着', hit, '喷溅粒子', count)

    # 普通试驾没有重击试验的专用画布。逐帧画过断梁落地的瞬间，并核实远处的坑不会跟着重绘。
    frames = js("""(() => {
      SA.Scenes.setFx(true);
      SA.Battle.start(SA.CampUI.terrainTrial('bridge', false));
      const d = SA.Battle.debug, b = d.B, t = b.ter, post = t.damage.posts[2];
      b.intro = null; b.frozen = true; b.replayDriver = () => {}; b.fireMode = 'manual';
      const g = document.createElement('canvas').getContext('2d');
      function patches() {
        const sheet = SA.TerrainDamageArt.begin(g, t);
        g.restore();
        return sheet.pieces.map(p => p.c);
      }
      for (const x of [150, 1120]) SA.TerrainDamage.impact(t, 'cannon_heavy', x);
      const far = patches(), weapon = SA.MODULES.cannon_giant;
      for (let i = 0; i < 2; i++) {
        b.shots.push({ x: post.x, y: post.y - 6, vx: 0, vy: 960, g: 0, from: b.p, to: b.e,
          weaponCell: { id: 'cannon_giant' }, weapon, dmg: weapon.dmg, big: true });
        d.step(1 / 60);
      }
      let reused = 0;
      for (let i = 0; i < 48; i++) {
        d.step(1 / 60);
        const now = patches();
        if (far.every(p => now.includes(p))) reused++;
      }
      return [post.fall, far.length, reused];
    })()""")
    assert frames == [1, 2, 48], frames
    print('断桥落地与两处远端弹坑贴图复用通过', frames)


def run(checker=check):
    """随机端口与临时档案只属于本轮 Chrome，结束后关闭自己的进程。"""
    chrome = shutil.which('chrome') or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
    with tempfile.TemporaryDirectory(prefix='terrain-view-', ignore_cleanup_errors=True) as profile, \
            PreviewServer(('127.0.0.1', 0), Static) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        # 直接启动试驾页，避免从空白页跳转时浏览器替换调试目标，导致旧连接等不到响应。
        url = f'http://127.0.0.1:{server.server_port}/?feel=1&terrain=foundry&warAudio=0'
        browser = subprocess.Popen([chrome, '--headless=new', '--mute-audio', '--no-first-run',
            '--no-default-browser-check', '--remote-debugging-port=0', f'--user-data-dir={profile}', url],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            port_file = pathlib.Path(profile) / 'DevToolsActivePort'
            for _ in range(80):
                time.sleep(.1)
                # Windows 下 Chrome 刚建文件时仍可能独占写入。等它写完端口和调试地址，
                # 继续使用同一个临时档案及原有启动时限，不能误连其他浏览器。
                try:
                    lines = port_file.read_text().splitlines()
                except (FileNotFoundError, PermissionError):
                    continue
                if len(lines) < 2:
                    continue
                port = int(lines[0])
                with urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list', timeout=3) as response:
                    page = next((p for p in json.load(response) if p['type'] == 'page' and p['url'] == url), None)
                if page:
                    break
            else:
                raise AssertionError('未找到本次隔离浏览器的试驾页')
            cdp = CDP(page['webSocketDebuggerUrl'])
            try:
                checker(cdp)
            finally:
                cdp.close()
        finally:
            browser.terminate()
            browser.wait(timeout=10)
            server.shutdown()


if __name__ == '__main__':
    run()
