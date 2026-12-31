"""用隔离的浏览器验全地形四稿同轨、转面、撤炮、实弹和触屏布局。运行 python -B tools/scenery-lab-check.py。"""
import pathlib
import runpy
import sys
import time

sys.dont_write_bytecode = True
from browser_probe import browser, evaluate, preview_server, wait_for_lab

HERE = pathlib.Path(__file__).parent
Static = runpy.run_path(str(HERE / 'terrain-viewport-check.py'))['Static']


# 用同一时刻的真实车辆、弹体、兵列与场地事件做快照。画笔可缓存贴图，不能动这些规则量。
INSTALL = r"""
(() => {
  const lab = SceneryLab, button = id => document.querySelector('#' + id);
  const panes = Array.from(document.querySelectorAll('section canvas'));
  window.seek = n => {
    const u = document.querySelector('input');
    u.value = n; u.dispatchEvent(new Event('input'));
    if (+u.value !== n) throw Error(lab.field + ' 定位失败 ' + u.value + '/' + n);
  };
  window.facts = () => {
    const b = lab.state, w = b.ter.works;
    return JSON.stringify([b.t, lab.shots, b.done, b.aim, b.cam, b.ter.damage?.revision,
      [...b.allies, ...b.enemies].map(s => [s.x, s.y, s.vx, s.vy, s.pivX, s.dead, s.events.fire, s.dealt]),
      b.shots.map(p => [p.x, p.y, p.vx, p.vy]), b.mobs?.map(m => [m.x, m.y, m.hp, m.dead]),
      w?.falling.map(p => [p.source, p.x, p.y, p.at, p.delay, p.fireAt, p.targetX, p.targetY, p.impactAt])]);
  };
  // 四个实际显示面取样。检查每种转面都有可见场景和不同候选，没有空白或透明竖缝。
  window.checkField = field => {
    lab.select(field); seek(91);
    const initial = facts(), b = lab.state;
    if (b.ter.id !== (SA.Scenes.NAMES[field] ? 'flat' : field))
      throw Error(field + ' 场地串用 ' + b.ter.id);
    for (let face = 0; face < 4; face++) {
      const marks = panes.map(c => {
        const {width:w, height:h} = c, g = c.getContext('2d');
        const pixels = new Uint32Array(g.getImageData(0, 0, w, h).data.buffer);
        let hash = 0, colors = new Set();
        for (let x = 0; x < w; ++x) {
          let light = false;
          for (let y = 17; y < h; y += 31) {
            const value = pixels[y*w+x];
            if (value & 0xffffff) light = true;
            colors.add(value);
            hash = Math.imul(hash ^ value, 16777619);
          }
          if (!light) throw Error(field + ' 黑缝 ' + face + '/' + x);
        }
        if (colors.size < 30) throw Error(field + ' 画布缺色');
        return hash;
      });
      if (new Set(marks).size !== 4) throw Error(field + ' 重复画稿 ' + face);
      button('face').click();
      if (facts() !== initial) throw Error(field + ' 转面改变战斗状态');
    }
    panes[2].parentNode.click(); seek(133); panes[2].parentNode.click(); seek(91);
    if (facts() !== initial) throw Error(field + ' 回拖改变战斗状态');
    return !!b.gauntlet;
  };
  // 记录真正送到画笔的发源坐标及同帧点火。只包裹工具函数，不修改地形或手工伪造发射事件。
  const study = SA.SceneryStudy, create = study.create;
  window.log = [];
  study.create = (ter, scene) => {
    const brush = create(ter, scene), paint = brush.muzzle;
    brush.muzzle = (pen, e, time) => {
      const {g} = pen, origin = g.translate, jet = pen.box;
      let xy, core = false;
      g.translate = function (x, y) { xy ||= [x,y]; return origin.call(this, x, y); };
      pen.box = (...args) => { if (args.at(-1) === '#fff5cf') core = true; return jet(...args); };
      try { paint(pen, e, time); }
      finally { g.translate = origin; pen.box = jet; }
      log.push({take:study.take, xy, core, age:time-e.fireAt, at:[e.sourceX,e.sourceY]});
    };
    return brush;
  };
  window.testBattery = (field, frame, mode) => {
    lab.select(field); log.length = 0; seek(frame - 2);
    const quiet = mode === 'before';
    if (lab.shots || quiet !== lab.quietSet || log.length !== (quiet ? 0 : 3) ||
        log.some(x => x.core || x.age >= 0)) throw Error('预警 ' + JSON.stringify(log));
    log.length = 0; seek(frame);
    const w = lab.state.ter.works, shell = w.falling.find(p => p.source === 'battery');
    if (quiet) {
      if (shell || log.length || lab.shots) throw Error('静场误发');
      seek(frame + 79);
      if (lab.shots || w.falling.some(p => p.source === 'battery')) throw Error('静场补发');
      return [];
    }
    if (lab.shots !== 1 || !shell || log.length !== 3 || log.some(x => !x.core || x.age < 0 || x.age >= 1/60
        || x.xy[0] !== shell.sourceX || x.xy[1] !== shell.sourceY)) throw Error(field + ' 口焰 ' + JSON.stringify(log));
    if (!w.batteries.some(g => g.x === shell.sourceX && g.y === shell.sourceY)) throw Error('无炮口');
    const track = [];
    for (const i of [7, 28, 51, 73]) {
      seek(frame + i);
      if (lab.quietSet !== (mode === 'after') || !w.falling.includes(shell)) throw Error('实弹提前消失');
      const u = (lab.state.t-shell.fireAt)/(shell.impactAt-shell.fireAt);
      const x = shell.sourceX + (shell.targetX-shell.sourceX)*u;
      const y = shell.sourceY + (shell.targetY-shell.sourceY)*u - shell.arc*u*(1-u);
      if (Math.abs(shell.x-x) + Math.abs(shell.y-y) > 1e-7) throw Error('弹道偏移');
      track.push([shell.x, shell.y]);
    }
    seek(frame + 76);
    if (w.falling.includes(shell) || lab.shots !== 1) throw Error('落地后残留');
    return [shell.sourceX, shell.sourceY, shell.fireAt, ...track];
  };
})()
"""

def check(c, base):
    """只有明确的样机参数可改变选稿、取景和静场开关，所有场次共享只读服务。"""
    def js(source):
        return evaluate(c, source)

    def visit(query):
        c.call('Page.navigate', {'url': base + '/tools/scenery-lab.html?' + query})
        wait_for_lab(c, 'SceneryLab')
        js(INSTALL)
        assert not js('document.title || document.body.innerText.trim() || window.SA.Audio')
        assert js('Promise.all([...document.images].map(i=>i.decode())).then(()=>SA.S.previewOnly)')

    def guarded():
        assert js('JSON.stringify(localStorage) === audit.before && !audit.errors.length && !audit.writes.length'), js('audit')

    c.sock.settimeout(180)
    c.call('Page.enable')
    c.call('Page.addScriptToEvaluateOnNewDocument', {'source': """
      localStorage.setItem('steam_arena_save_v4','{}');
      localStorage.setItem('steam_arena_blueprints_v2','[]');
      if (location.search.includes('noFx=1')) localStorage.setItem('steam_arena_scene_fx','off');
      window.audit = {errors:[], writes:[], before:JSON.stringify(localStorage)};
      for (const name of ['setItem','removeItem','clear']) {
        const old = Storage.prototype[name];
        Storage.prototype[name] = function (...args) {
          audit.writes.push([name,args[0]]); return old.apply(this,args);
        };
      }
      window.addEventListener('error', e=>audit.errors.push(e.message));
      window.addEventListener('unhandledrejection', e=>audit.errors.push(String(e.reason)));
    """})
    visit('terrain=bad&take=bad&frame=140')
    assert js("SceneryLab.field==='dover' && +document.querySelector('input').value===140 && SceneryLab.shots===1")
    fields = js('SceneryLab.fields')
    assert len(set(fields)) == len(fields) and js('Object.keys(SA.TERRAINS).every(k=>SceneryLab.fields.includes(k))')
    convoy = [field for field in fields if js(f"checkField('{field}')")]
    assert len(convoy) == 12, convoy
    print('场地、转面、战斗快照、回拖', len(fields), len(fields) * 4, convoy, flush=True)
    guarded()

    # 横竖屏在实际 CSS 尺寸点击四栏，保证控件和画面均未出界、被遮挡或错位。
    js("SceneryLab.select('dover');seek(140)")
    for width,height in [(1366,768),(844,390),(390,844),(320,568),(568,320)]:
        c.call('Emulation.setDeviceMetricsOverride', {'width':width,'height':height,'deviceScaleFactor':1,'mobile':width<1000})
        js("""(async()=>{
          await new Promise(requestAnimationFrame);
          const verify = () => {
            for (const e of document.querySelectorAll('section button:not([hidden]),nav>button,footer button:not([hidden]),input')) {
              const r=e.getBoundingClientRect(), hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
              if (!e.contains(hit)||r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1)
                throw Error([innerWidth,innerHeight,e.id,JSON.stringify(r)]);
            }
          };
          verify();
          for (const b of document.querySelectorAll('section button')) {
            b.click(); verify(); b.click(); verify();
          }
        })()""")
        print('画幅', width, height, flush=True)
    guarded()

    # 前、后两个静场边界各验一次。关闭可选特效、启用减少动态后仍需看见真实炮口。
    baseline = {}
    for mode in ['normal','before','after']:
        visit('terrain=dover&quiet=' + mode + '&frame=0')
        for field, frame in [('dover',140),('tower',159)]:
            shot = js(f"testBattery('{field}',{frame},'{mode}')")
            if mode == 'normal':
                baseline[field] = shot
            else:
                assert shot == ([] if mode == 'before' else baseline[field]), (field,mode,shot)
        guarded()
    print('预警撤销、实弹保留、炮位及时刻', {k:v[:3] for k,v in baseline.items()})
    c.call('Emulation.setEmulatedMedia', {'features':[{'name':'prefers-reduced-motion','value':'reduce'}]})
    visit('terrain=tower&frame=159&noFx=1')
    assert js("testBattery('tower',159,'normal')") == baseline['tower']
    # 在真正合成完成的像素上确认前景有提亮。曾经只在铺设车道前染色，实际被后画的贴图完全遮掉。
    for field in ['dover', 'tower', 'clock', 'parade', 'pithead', 'qual']:
        js(f"SceneryLab.select('{field}');seek(100)")
        light = js("""(()=>{
          const {cam,ter,allies,enemies} = SceneryLab.state, cars=allies.concat(enemies);
          return [...document.querySelectorAll('section canvas')].map(c => {
            const w=c.width, h=c.height, pixels=c.getContext('2d').getImageData(0,0,w,h).data;
            const scale=cam.z*w/1280;
            let sum=0,n=0;
            for(let i=12;i<w-12;i+=3) {
              const x=cam.x+i/scale, y=ter.at?.(x) ?? 648;
              if (cars.some(s=>Math.abs(x-s.pivX)<155) || ter.works?.water?.depth(x,y)>0) continue;
              const j=Math.round((y-cam.y-12)*scale);
              if(j<0||j>=h)continue;
              const u=(j*w+i)*4;
              sum+=pixels[u]*.3+pixels[u+1]*.6+pixels[u+2]*.1;n++;
            }
            return Math.round(sum/n*10)/10;
          });
        })()""")
        assert min(light[1:]) > light[0], (field,light)
        print('实景路面', field, light)
    guarded()
    visit('terrain=dover&convoy=0&take=b&face=3&frame=140')
    assert js("""!SceneryLab.state.gauntlet && !SceneryLab.shots && !SceneryLab.state.ter.works.batteries.length &&
      document.querySelector('#quiet').hidden && document.querySelector('section button:not([hidden])').dataset.take==='b'""")
    guarded()

    # 同页复用试驾入口，重载时不能继承上次选稿。普通试驾和无效稿号连工具脚本也不下载。
    for key, take in [('dover&scenery=b', 'b'), ('clock&scenery=c', 'c'),
                      ('parade&steam=jet&chem=b&scenery=a', 'a'), ('flat&scenery=bad', None), ('quarry', None)]:
        c.call('Page.navigate', {'url': base + '/?feel=1&convoy=1&warAudio=0&terrain=' + key})
        deadline = time.monotonic() + 60
        while not js("!!window.SA?.Battle?.debug?.B && !!document.querySelector('.bt-stage canvas.px')"):
            assert time.monotonic() < deadline and not js('window.audit?.errors.length'), js('window.audit')
            time.sleep(.1)
        assert js('SA.S.previewOnly && !!SA.Battle.debug.B.trial')
        assert js('SA.SceneryStudy?.take') == take
        assert js("performance.getEntriesByType('resource').some(x=>x.name.includes('/tools/scenery-view.js'))") == bool(take)
        assert js("localStorage.steam_arena_save_v4==='{}' && localStorage.steam_arena_blueprints_v2==='[]'")
        assert not js('audit.errors.length'), js('audit.errors')


if __name__ == '__main__':
    with preview_server(Static) as server, browser(window_size=(1366,768)) as session:
        check(session, f'http://127.0.0.1:{server.server_port}')
