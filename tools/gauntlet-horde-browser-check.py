"""隔离 Chrome 的终盘压力夹具。python -B tools/gauntlet-horde-browser-check.py [parade pithead dover]
默认逐个运行全部突围场地。人工维持三辆精英、僚机和近战密度，不能用本工具判断胜率。
"""
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from functools import partial
from html5_game_mcp import CDP
from serve import NoCache, PreviewServer

ROOT = pathlib.Path(__file__).resolve().parents[1]
FIELDS = json.loads((ROOT / 'config/rules.json').read_text(encoding='utf-8'))['league']['gauntlet']['fields']

# 计时只包住游戏自己的动画帧回调。测试摆车、补兵、统计、等待刷新和 GPU 完成时间都不计入。
PROBE = r"""
(() => {
  const q = window.probe = { frames: [], sources: [], errors: [] };
  addEventListener('error', e => q.errors.push(e.message));
  addEventListener('unhandledrejection', e => q.errors.push(String(e.reason)));
  // 按实际开始、提前停止及自然结束的交集统计并发，含配乐、环境循环与合成声，不采集音频。
  for (const type of [AudioBufferSourceNode, OscillatorNode]) {
    const active = new WeakMap(), {start, stop} = type.prototype;
    type.prototype.start = function(when, offset, duration) {
      const at = Math.max(this.context.currentTime, when || 0);
      const span = this.loop || !this.buffer ? Infinity : (this.buffer.duration - (offset || 0)) / this.playbackRate.value;
      const s = { at, end: at + Math.min(duration ?? Infinity, span) };
      active.set(this, s);
      q.sources.push(s);
      this.addEventListener('ended', () => { s.end = Math.min(s.end, this.context.currentTime); });
      return start.apply(this, arguments);
    };
    type.prototype.stop = function(when) {
      const s = active.get(this);
      if (s) s.end = Math.min(s.end, Math.max(this.context.currentTime, when || 0));
      return stop.apply(this, arguments);
    };
  }
  // 从压限后的主增益并接静音检测支路。只检查九秒双声道浮点采样，随即断开，不保存音频。
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function(target, ...args) {
    if (target === this.context.destination && this instanceof GainNode) q.output = this;
    return connect.call(this, target, ...args);
  };
  function levels() {
    const src = q.output, ctx = src.context, tap = ctx.createScriptProcessor(2048, 2, 1);
    const meter = q.meter = {rate:ctx.sampleRate, channels:2, seconds:9, peak:0, clips:0};
    let left = meter.rate * meter.seconds;
    src.connect(tap); tap.connect(ctx.destination);
    tap.onaudioprocess = ({inputBuffer}) => {
      const l = inputBuffer.getChannelData(0), r = inputBuffer.getChannelData(1);
      for (let i = 0; i < l.length && left > 0; i++, left--) {
        const v = Math.max(Math.abs(l[i]), Math.abs(r[i]));
        meter.peak = Math.max(meter.peak, v);
        if (v >= 1) meter.clips++;
      }
      if (left) return;
      src.disconnect(tap); tap.disconnect(); tap.onaudioprocess = null;
      meter.complete = true;
    };
  }
  const frame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = fn => fn.name !== 'loop' ? frame(fn) : frame(ts => {
    if (!q.before || q.result) return fn(ts);
    const b = SA.Battle.debug.B;
    q.before(b);
    const begin = performance.now();
    fn(ts);
    const elapsed = performance.now() - begin, c = b.cam;
    const visible = x => x > c.x && x < c.x + c.w;
    const n = b.mobs.filter(m => !m.dead && visible(m.x) && m.y > c.y && m.y - m.h < c.y + c.h).length;
    if (b.ending || b.done || !Number.isFinite(b.p.pivX + b.p.vx + b.t) || b.mobs.some(m => !Number.isFinite(m.x + m.y + m.hp + m.vx + m.vy))) throw Error('战局异常');
    if (b.enemies.filter(e => !e.dead && visible(e.pivX)).length < 2 || !visible(b.wingman.pivX) || n < 12) {
      q.frames.length = 0;
      return;
    }
    if (!q.frames.length) q.at = SA.Audio.ctx().currentTime;
    if (q.frames.length === 240 && !q.meter) levels();
    q.maxMobs = Math.max(q.maxMobs || 0, b.mobs.length);
    q.maxVisible = Math.max(q.maxVisible || 0, n);
    q.frames.push(elapsed);
    if (q.frames.length < 1800) return;
    const stop = SA.Audio.ctx().currentTime, events = [];
    for (const s of q.sources) {
      const a = Math.max(s.at, q.at), z = Math.min(s.end, stop);
      if (a < z) events.push([a, 1], [z, -1]);
    }
    let peak = 0, live = 0;
    for (const [, change] of events.sort((a, z) => a[0] - z[0] || a[1] - z[1])) peak = Math.max(peak, live += change);
    q.frames.sort((a, z) => a - z);
    q.result = {field:b.ter.id, frames:q.frames.length, p90:q.frames[1619], peak, fires:q.fires, crush:b.mobStats.crush,
      maxMobs:q.maxMobs, maxVisible:q.maxVisible, meter:q.meter};
  });
})();
"""
# 车身只在偏离工位后归位。每次把一只地兵送到运动中的前铲，碾压仍由正式接触判定。
DENSE = r"""
(() => {
  const q = probe, b = SA.Battle.debug.B, {bridge,gauntlet:g} = b, ice = b.ter.id === 'floe';
  // 钟锤下、深井和泵站低渠都不能作为长期驻车点，车队改在外侧平台交火。
  const x = ({floe:1810, clock:1780, channel:1530, karst:1170, pithead:1870, pumphouse:1870, dover:1230, crystal:1120})[b.ter.id] ?? 640;
  b.fireMode = 'all'; b.t = 40; g.act = 2; g.progress = 0.8; g.limit = 180; b.mobs.length = 0;
  bridge.place(b.p, x); bridge.place(b.wingman, x - (ice ? 320 : 265));
  // 兵潮镜头不再为远端车辆无限拉远。压缩五辆实车的站位，流冰场全队压在右岸平台。
  const tight = ['clock', 'pithead', 'pumphouse'].includes(b.ter.id);
  let offsets = [298, -546, 571];
  if (tight) offsets = [265, -500, 535];
  if (ice) offsets = [235, -580, 506];
  for (const [i,dx] of offsets.entries())
    bridge.spawnEnemy({...g.ticket.vehicles[i], x:x+dx, spawnSide:dx<0?'left':'right', aim:0.82, boss:i===2, hpMul:1});
  const cars = [...b.allies,...b.enemies], stops = cars.map(s => s.pivX), kinds = Object.keys(SA.BattleMobs.types);
  let next = 40, serial = 0;
  q.fires = 0;
  b.onEvent = type => { if (type === 'fire') q.fires++; };
  q.before = b => {
    for (const [i,s] of cars.entries()) {
      if (s.dead) throw Error('压力车辆提前离场 ' + [i, s.pivX, b.t]);
      s.heat = Math.min(s.heat, 0.5*s.heatMax); s.water = s.waterMax;
      if (Math.abs(s.pivX - stops[i]) > 58) bridge.place(s, stops[i]);
      if (q.frames.length % 4 === 0) SA.V.each(s.v, c => { if (c.hp>0) c.hp = SA.V.maxHp(c,s.v)*4; });
    }
    // 近处维持 26 名杂兵，避免在原先的画外远端补兵。连续帧内的可见数、声源与帧耗门槛不放宽。
    const near = m => !m.dead && Math.abs(m.x-x)<509 && m.y>b.cam.y;
    const need = 26 - b.mobs.filter(near).length;
    for (let i=0; i<need; i++) {
      const n = serial++, left = n%4===0;
      bridge.spawnMob({kind:kinds[n%kinds.length], spawnSide:left?'left':'right', x:x+(left?-1:1)*(158+n*97%241)});
    }
    if (b.t < next) return;
    next += 0.56;
    const m = b.mobs.find(o => near(o) && !o.airborne && o.kind!=='cauldron');
    if (!m) return;
    bridge.place(b.p,x); b.p.vx=139;
    m.x = bridge.bounds(b.p).right + m.w/2 + 1; m.y = bridge.groundAt(m.x);
  };
})();
"""


class Local(NoCache):
    """仅提供本机副本的只读页面，屏蔽长配乐原件，战斗音乐使用已有短分段。"""
    def do_POST(self):
        self.send_error(405)

    def do_GET(self):
        if '.mp3' in self.path.lower():
            self.send_error(403)
        else:
            try:
                super().do_GET()
            except ConnectionError:
                pass  # 换页时浏览器可取消未完成的资源请求。

    def log_message(self, *args):
        pass


def check(c, url, field):
    """在独立临时档从正式商业签入场。读回的统计来自同一场连续高密帧。"""
    def js(expr):
        out = c.call('Runtime.evaluate', dict(expression=expr, returnByValue=True, userGesture=True))
        if 'exceptionDetails' in out:
            raise RuntimeError(out['exceptionDetails'])
        return out['result'].get('value')

    def wait(expr):
        until = time.monotonic() + 100
        while time.monotonic() < until:
            v = js(expr)
            if v:
                return v
            errors = js('window.probe?.errors')
            if errors:
                raise RuntimeError(errors)
            time.sleep(0.25)
        raise TimeoutError((field, expr, js('probe.frames.length')))

    c.call('Page.navigate', {'url': url + '/?feel=1&terrain=channel'})
    wait('!!window.SA?.Battle?.debug?.B')
    js("""const d=structuredClone(SA.S.d); d.opening={phase:'complete',skipped:true};
        localStorage.setItem('steam_arena_save_v4',JSON.stringify(d));""")
    c.call('Page.navigate', {'url': url + '/'})
    wait("!!window.SA?.S?.d && !!document.querySelector('.title-go')")
    js("document.querySelector('.title-go').click()")
    wait("SA.current==='arena' && !!SA.dev?.unlockAll")
    js("""SA.dev.unlockAll();const lib=SA.S.Blueprints, presets=lib.presets();
        lib.applyPlan(lib.plan(presets[4].layout));
        SA.S.d.pressureDraw={field:%s, stars:3}; SA.S.save();
        const original = SA.Battle.start;
        SA.Battle.start = opts => {
          const roll = Math.random;
          Math.random = () => { Math.random = roll; return 20261230/4294967296; };
          try { return original(opts); } finally { Math.random = roll; SA.Battle.start = original; }
        };
        if(!SA.S.gauntletEntries('commercial')[0].start(presets[7])) throw Error('签位未启动');""" % json.dumps(field))
    wait("!!SA.Battle.debug.B?.gauntlet && !SA.Battle.debug.B.intro && SA.Battle.debug.B.t > 1.5")
    js(DENSE)
    result = wait('probe.result')
    print(json.dumps(result), flush=True)
    assert not js('probe.errors.length') and result['field'] == field and result['frames'] == 1800
    meter = result['meter']
    assert meter['complete'] and 0 < meter['peak'] < 1 and not meter['clips'] and result['maxMobs'] <= 80
    assert 0 < result['peak'] <= 18 and result['p90'] < 16.67 and result['fires'] and result['crush']


def run(field, url):
    """每图只连接自己启动的浏览器，退出时回收临时档。"""
    chrome = shutil.which('chrome') or shutil.which('google-chrome') or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
    with tempfile.TemporaryDirectory(prefix='sa-horde-', ignore_cleanup_errors=True) as profile:
        p = subprocess.Popen([chrome, '--headless=new', '--mute-audio', '--no-first-run', '--remote-debugging-port=0',
                              '--disable-background-networking', '--user-data-dir=' + profile, 'about:blank'],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            # Windows 下 Chrome 建好文件后仍可能独占写入，要等端口和调试地址都落盘。
            port = pathlib.Path(profile) / 'DevToolsActivePort'
            for _ in range(160):
                time.sleep(.1)
                try:
                    lines = port.read_text().splitlines()
                except (FileNotFoundError, PermissionError):
                    continue
                if len(lines) >= 2:
                    break
            else:
                raise TimeoutError('隔离浏览器未就绪')
            with urllib.request.urlopen('http://127.0.0.1:' + lines[0] + '/json/list', timeout=5) as data:
                tab = next(t for t in json.load(data) if t['type'] == 'page')
            c = CDP(tab['webSocketDebuggerUrl'])
            c.sock.settimeout(60)
            try:
                c.call('Page.enable')
                c.call('Emulation.setDeviceMetricsOverride', dict(width=1280, height=800, deviceScaleFactor=1, mobile=False))
                c.call('Page.addScriptToEvaluateOnNewDocument', {'source': PROBE})
                check(c, url, field)
            finally:
                try:
                    c.call('Browser.close')
                finally:
                    c.close()
        finally:
            try:
                p.wait(timeout=8)
            except subprocess.TimeoutExpired:
                p.terminate()
                p.wait(timeout=30)


if __name__ == '__main__':
    server = PreviewServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        for name in sys.argv[1:] or [f['field'] for f in FIELDS]:
            run(name, 'http://127.0.0.1:' + str(server.server_port))
    finally:
        server.shutdown()
        server.server_close()
