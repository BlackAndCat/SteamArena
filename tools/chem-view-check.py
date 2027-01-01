"""车间剖面、武器反装、实车禁用剖面、键盘与双触点。只用临时浏览器和回环只读服务。"""
import argparse
import base64
import json
import pathlib
import runpy
import time

from browser_probe import browser, evaluate, preview_server

HERE = pathlib.Path(__file__).parent
Static = runpy.run_path(str(HERE / 'terrain-viewport-check.py'))['Static']
REPLAY = runpy.run_path(str(HERE / 'steam-circuit-browser-check.py'))['REPLAY']


def check(c, origin, out=None):
    c.sock.settimeout(180)
    c.call('Page.enable')

    def js(expr):
        return evaluate(c, expr)

    def wait(expr, seconds=12):
        deadline = time.monotonic() + seconds
        while not js(expr):
            assert not js("window.errors?.length") and time.monotonic() < deadline, (expr, js('window.errors'))
            time.sleep(.04)

    def key(code='KeyV', mod=0, repeat=False):
        for kind in ['keyDown', 'keyUp']:
            c.call('Input.dispatchKeyEvent', dict(type=kind, key=code[-1].lower(), code=code,
                modifiers=mod, autoRepeat=repeat, windowsVirtualKeyCode=ord(code[-1])))

    def touch(kind, *points):
        c.call('Input.dispatchTouchEvent', dict(type=kind, touchPoints=list(points)))

    def mouse(kind, p):
        c.call('Input.dispatchMouseEvent', dict(type=kind, x=p['x'], y=p['y'], button='left',
                                              buttons=0 if kind == 'mouseReleased' else 1, clickCount=1))

    def screen(w, h):
        c.call('Emulation.setDeviceMetricsOverride', dict(width=w, height=h, deviceScaleFactor=1, mobile=w<1000))
        c.call('Emulation.setTouchEmulationEnabled', dict(enabled=w<1000, maxTouchPoints=5))

    def capture(name):
        if out:
            data = c.call('Page.captureScreenshot', {'format': 'png'})['data']
            (out / (name + '.png')).write_bytes(base64.b64decode(data))

    def click(selector):
        """等按钮中心确实露出，再用手势进入下一页。"""
        sel = json.dumps(selector)
        wait(f"""(()=>{{const el=document.querySelector({sel});if(!el)return false;
            const p=pt(el);return el.contains(document.elementFromPoint(p.x,p.y))}})()""")
        p = js(f'pt(document.querySelector({sel}))')
        mouse('mousePressed', p)
        mouse('mouseReleased', p)

    c.call('Page.addScriptToEvaluateOnNewDocument', dict(source="""
      window.errors=[];
      addEventListener('error', e=>errors.push(e.error?.stack || e.message));
      addEventListener('unhandledrejection', e=>errors.push(String(e.reason)));
      window.btn=()=>document.querySelector('[data-chem],.ed-chem');
      window.enabled=()=>btn()?.getAttribute('aria-pressed')==='true';
      window.noSection=()=>!btn() && !window.ink && !window.recorded &&
        !document.querySelector('.bt [aria-keyshortcuts=V]') && document.querySelectorAll('.deck-tabs button').length===3;
      window.pt=(el,rx=.5)=>{const r=el.getBoundingClientRect();return {x:r.x+r.width*rx,y:r.y+r.height/2}};
      window.saved=()=>JSON.stringify([localStorage.getItem('steam_arena_save_v4'),
        localStorage.getItem('steam_arena_blueprints_v2'),SA.S.d.vehicle]);
    """))

    # 真实标题、车间、续档、海选。普通入口和缺少 feel 的点稿参数都只能得到乙稿。
    screen(1366, 768)
    for query, entry in [('', '.title-skip:enabled'), ('?chem=c&garage=1', '.title-go')]:
        url = origin + '/' + query
        c.call('Page.navigate', dict(url=url))
        wait(f"""location.href==={json.dumps(url)} && !!window.SA?.Editor &&
            !!document.querySelector({json.dumps(entry)})""", 60)
        click(entry)
        # 第一次进赛程会把海选签位写入主档。先正常抽签再取原串，续档也按原路从赛程回车间。
        if not query:
            wait('SA.current==="garage" && !document.querySelector(".title") && !!btn()', 45)
            assert js('!enabled()')
            click('.ed-lever button')
        wait('SA.current==="arena" && !document.querySelector(".title") && !!SA.S.d.camp.qualifiers?.draws.length', 45)
        click('.ar-garage .px-hot')
        wait('SA.current==="garage" && !document.querySelector(".title") && !!btn()', 45)
        assert js("""SA.ChemView.style==='b' && !SA.chemPreview && !SA.S.previewOnly &&
            btn().matches('.ed-chem') && !enabled() && !!localStorage.getItem('steam_arena_save_v4')""")
        if query:
            assert js('saved()') == before
        before = js('saved()')
        key()
        wait('enabled()')
        capture('garage-continue' if query else 'garage-new')
        assert js('saved()') == before and not js('errors.length')
    click('.ed-lever button')
    wait('SA.current==="arena"')
    click('.ar-go .px-thr canvas, .m-fight-btn')
    wait('SA.current==="battle" && !!SA.Battle.debug.B && !!document.querySelector(".dash-deck")', 45)
    js('window.fight=SA.Battle.debug.B')
    wait('!fight.intro && fight.t>0', 30)
    assert js("""noSection() && fight.opts.mode==='campaign' &&
        !fight.trial && !fight.circuit && !SA.S.previewOnly""")
    before = js('saved()')
    key()
    capture('campaign')
    assert js('noSection() && !fight.circuit && !errors.length') and js('saved()') == before
    print('标题新档、车间开关、续档复位、海选无剖面通过', flush=True)

    # 无点稿的试驾必须复用唯一正式脚本。向隔离站点写入基准原串，后续监测写入、误删和静默覆盖。
    url = origin + '/?feel=1&terrain=parade&convoy=1&steam=jet'
    c.call('Page.navigate', dict(url=url))
    wait(f"location.href==={json.dumps(url)} && !!window.SA?.Battle?.debug?.B && !!document.querySelector('.dash-deck')", 60)
    assert js("""!SA.chemPreview && SA.ChemView.style==='b' && noSection() &&
        performance.getEntriesByType('resource').filter(r=>new URL(r.name).pathname==='/js/chem-view.js').length===1 &&
        !performance.getEntriesByType('resource').some(r=>new URL(r.name).pathname==='/tools/chem-view.js')""")
    js("""localStorage.setItem('steam_arena_save_v4',JSON.stringify(SA.S.d));
        localStorage.setItem('steam_arena_blueprints_v2',JSON.stringify([]));""")
    c.call('Page.addScriptToEvaluateOnNewDocument', dict(source="""
      const keys=['steam_arena_save_v4','steam_arena_blueprints_v2'];
      window.original=keys.map(k=>localStorage.getItem(k));
      window.clean=()=>keys.every((k,i)=>original[i] && localStorage.getItem(k)===original[i]);
      for(const name of ['setItem','removeItem','clear']){
        const raw=Storage.prototype[name];
        Storage.prototype[name]=function(k,...args){
          if(this===localStorage && (keys.includes(k)||name==='clear'))errors.push([name,k]);
          return raw.call(this,k,...args);
        };
      }
    """))

    def load(params, garage=False):
        path = origin + '/?feel=1&' + params + ('&garage=1' if garage else '')
        c.call('Page.navigate', dict(url=path))
        ready = "!!window.btn?.()" if garage else "!!window.SA?.Battle?.debug?.B && !!document.querySelector('.dash-deck')"
        wait(f"location.href === {json.dumps(path)} && {ready}", 60)
        assert js('SA.S.previewOnly && !enabled() && clean() && !errors.length'), js('errors')
        if garage:
            # 猫仍按游戏原逻辑生成。只在本次检查让出鼠标落点，不改玩家偏好。
            js('SA.UI.catModeOn=()=>false;SA.Editor.syncCats()')
        else:
            assert js('noSection()')
            js('window.fight=SA.Battle.debug.B;fight.intro=null;fight.frozen=true;SA.Battle.debug.step(.05)')
        js("""(()=>{
          const old=SA.ChemView;
          SA.ChemView={...old, recorder(){window.recorded=true;return old.recorder()}, paint(g,f,take){
            window.currentFrame=f;
            window.ink=take;
            const m=g.getTransform(),c=g.canvas;
            window.cellPoint=(r,col)=>{
              const rect=c.getBoundingClientRect();
              const p=m.transformPoint({x:SA.SPR.PADX+col*SA.K.CELL,y:r*SA.K.CELL});
              return {x:rect.x+p.x*rect.width/c.width,y:rect.y+p.y*rect.height/c.height};
            };
            old.paint(g,f,take)
          }};
        })()""")
        if garage:
            wait("btn().contains(document.elementFromPoint(pt(btn()).x,pt(btn()).y))")
        time.sleep(.18)

    def verify():
        assert js('clean() && !errors.length && (SA.current!=="battle" || noSection())'), js('errors')

    def guarded():
        state = js("enabled()")
        key(mod=2)
        key(mod=8)
        key(repeat=True)
        js("window.input=document.body.appendChild(document.createElement('input'));input.focus()")
        key()
        js("input.remove()")
        assert js("enabled()") == state
        js("SA.UI.settings()")
        wait("!document.querySelector('#modal').hidden")
        key()
        assert js("enabled()") == state
        js("SA.UI.closeModal()")
        wait("document.querySelector('#modal').hidden")

    # 三车同签逐弹对照。分别不按、起步按 V、首发或击毁当步按 V，核对反应、损伤和战报。
    for vehicle, field, group, frames, height, take, switch in [
            ('jet','parade','steamjet',790,40,'a',[364,400,416]),
            ('ram','parade','group2_rear',840,60,'b',[636,638,668]),
            ('flash','dover','flamer',2630,250,'c',[660,1961,2202])]:
        load(f'terrain={field}&steam={vehicle}&convoy=1&chem={take}')
        for presses in [[], [0], switch]:
            settings = json.dumps(dict(vehicle=vehicle,field=field,group=group,frames=frames,
                                       height=height,vFrames=presses,silent=False))
            result = js(f'({REPLAY})({settings})')
            assert js("noSection()")
            if not presses:
                baseline = result
                if out:
                    (out / (vehicle + '.json')).write_text(
                        json.dumps(result, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
                assert any(e['frame'] == switch[-1 if vehicle=='flash' else 0] for e in result['sequence'])
            else:
                assert baseline == result, (vehicle, [k for k in result if result[k]!=baseline[k]])
            verify()
        print(vehicle,len(result['shots']),len(result['sequence']),result['report']['winner'],flush=True)

    # 反装推进仍可用。掉头前、中、后都不接入剖面，也不因按 V 改变炮向。
    load('terrain=parade&steam=ram&convoy=1')
    key()
    js('SA.Battle.debug.step(.1)')
    assert js("""noSection() && !SA.chemPreview && fight.p.facing===1 &&
        SA.SteamCircuit.layout(fight.p.v).paths.some(p=>p.action==='thrust')""")
    capture('side')
    js('fight.frozen=false')
    wait('SA.Battle.debug.canTurn()')
    key('KeyE')
    wait('fight.p.turn?.progress>.25 && (fight.frozen=true)')
    key()
    js('SA.Battle.debug.step(0)')
    assert js('fight.p.turn && noSection()')
    capture('turn')
    js('fight.frozen=false')
    wait('!fight.p.turn && fight.p.facing===-1 && (fight.frozen=true)')
    key()
    js('SA.Battle.debug.step(0)')
    # 储压不足时可用列表可以为空，反装关系与当前实车的逐枪询价仍需吻合。
    assert js("""(()=>{
        const s=fight.p, paths=[], circuit=fight.circuit;
        circuit.visit(s,p=>paths.push(p));
        const ready=s.weapons.filter(w=>circuit.feed(s,w));
        return noSection() && s.facing===-1 && SA.SteamCircuit.layout(s.v).paths.some(p=>p.action==='thrust') &&
          ready.length===paths.length && ready.every((w,i)=>w.r===paths[i].gun.r && w.c===paths[i].gun.c &&
            circuit.feed(s,w).action===paths[i].action);
    })()""")
    capture('reversed')
    verify()
    print('反装推进与实车掉头通过，战斗全程无剖面', flush=True)

    for w,h in [(1366,768), (844,390), (390,844), (320,568), (568,320)]:
        screen(w,h)
        small = w<1000
        test = 'terrain=parade&steam=jet&convoy=1'
        # 先核对选定乙稿和无点稿试驾，再完整运行丙稿的编辑与双触点对照。
        for garage in [True, False]:
            load(test + ('&chem=b' if garage else ''), garage)
            key()
            if garage:
                wait("enabled() && window.ink==='b' && currentFrame.layout.paths.length===2")
            else:
                js('SA.Battle.debug.step(1/60)')
                assert js("noSection() && SA.SteamCircuit.layout(fight.p.v).paths.length===2")
            capture(f'{w}x{h}-' + ('garage' if garage else 'battle'))
            verify()
        test += '&chem=c'
        load(test,True)
        if not small:
            guarded()
        js("window.before=JSON.stringify(SA.S.d.vehicle)")
        key()
        wait('enabled() && window.currentFrame?.layout.paths.length===2')
        assert js('!currentFrame.ready && !currentFrame.history && JSON.stringify(SA.S.d.vehicle)===before')
        # 已装罐移到斜上方。触屏虚影上抬 28 像素，初次移动先让画布进入拖件模式。
        start, dest = js('[cellPoint(9,7.5),cellPoint(7,6.5)]')
        if small:
            start['id']=dest['id']=1
            dest['y']+=28
            touch('touchStart',start)
            touch('touchMove',dict(start,x=start['x']-15))
            touch('touchMove',dest)
        else:
            mouse('mousePressed',start)
            mouse('mouseMoved',dest)
        wait('currentFrame.layout.paths.length===0')
        assert js('JSON.stringify(SA.S.d.vehicle)===before && document.querySelector(".ed-undo").hidden')
        key()
        assert not js('enabled()')
        key()
        assert js('enabled() && JSON.stringify(SA.S.d.vehicle)===before')
        if small:
            touch('touchEnd')
        else:
            mouse('mouseReleased',dest)
        wait('!document.querySelector(".ed-undo").hidden')
        assert js('SA.S.d.vehicle.body[6][6]?.id==="pressure_tank" && !SA.SteamCircuit.layout(SA.S.d.vehicle).paths.length')
        key()
        key('KeyZ',mod=2)
        key()
        wait('enabled() && currentFrame.layout.paths.length===2')
        assert js('JSON.stringify(SA.S.d.vehicle)===before')
        js("""SA.S.d.vehicle=SA.CampUI.convoyTrial('parade',false,'ram').trial.vehicle;
              SA.Editor.open('mods');window.currentFrame=null""")
        assert not js('enabled()')
        if small:
            b = js("pt(btn())")
            touch('touchStart',dict(b,id=3))
            touch('touchEnd')
        else:
            js('btn().click()')
        wait('enabled() && window.currentFrame?.layout.paths[0]?.action==="thrust"')
        if not small:
            # 真实点选已反装的抛射架。F 转正，R 再反装，两次都由车间刷新工程剖面。
            gun = js("""(()=>{const g=currentFrame.layout.paths[0].gun;
                return cellPoint(g.r+g.h/2,g.c+g.w/2)})()""")
            mouse('mousePressed', gun)
            mouse('mouseReleased', gun)
            wait('!!document.querySelector(".fire-control-actions .fire-control-btn.on")')
            js("document.activeElement.blur()")
            for code, facing, action in [('KeyF', 1, 'shell'), ('KeyR', -1, 'thrust')]:
                key(code)
                wait(f"enabled() && currentFrame.layout.paths[0]?.action==='{action}'")
                assert js("(()=>{const g=currentFrame.layout.paths[0].gun;return SA.V.facingOf(SA.S.d.vehicle.body[g.r][g.c])})()") == facing
        verify()
        load(test)
        if not small:
            guarded()
            # 真实暂停键与既有弹窗均应归还焦点。
            c.call('Input.dispatchKeyEvent',dict(type='keyDown',code='Escape',key='Escape',windowsVirtualKeyCode=27))
            c.call('Input.dispatchKeyEvent',dict(type='keyUp',code='Escape',key='Escape',windowsVirtualKeyCode=27))
            wait("!document.querySelector('#modal').hidden")
            key()
            assert not js('enabled()')
            js('SA.UI.closeModal()')
            wait("document.querySelector('#modal').hidden")
        js("""document.querySelector('[data-panel=skills]').click();
            fight.fireMode='manual';fight.keys.fire=true;
            fight.aimScreen=[370,270];
            window.controls=()=>JSON.stringify([fight.keys,fight.p.sel,fight.fireMode,fight.aimScreen,fight.p.timers,
              fight.p.store,fight.p.water,fight.p.heat,fight.wingman.wingMode,document.querySelector('[data-panel=skills]').ariaPressed])""")
        if small:
            # 第二指按当前页签，同时用 V 干扰，不可吞掉第一指的驾驶或移走技能栏。
            steer, button = js("[pt(document.querySelector('.bt-stick'),.78),pt(document.querySelector('[data-panel=skills]'))]")
            steer.update(id=4)
            button.update(id=6)
            touch('touchStart',steer)
            wait('fight.keys.right')
            state = js('controls()')
            touch('touchStart',steer,button)
            key()
            touch('touchEnd',button)
            assert js('noSection() && fight.keys.right') and js('controls()') == state
            touch('touchEnd')
            wait('!fight.keys.right')
            touch('touchStart',button)
            touch('touchCancel')
            assert js('noSection() && !fight.keys.right')
        else:
            state = js('controls()')
            key()
            assert js('noSection()') and js('controls()') == state
        js('SA.Battle.debug.step(1/60)')
        key()
        assert js('noSection() && document.querySelector("[data-panel=skills]").ariaPressed==="true"')
        verify()
        print(w,h,'车间移罐、切换、撤销、换车与战斗触点通过',flush=True)

    # 同一固定步反复按 V 不补发已消耗的喷流，也不能创建剖面记录器。
    screen(1280,720)
    load('terrain=parade&steam=jet&convoy=1&chem=a')
    js("""(()=>{
      const b=fight,d=SA.Battle.debug;
      b.gauntlet.nextPack=Infinity;b.fireMode='hold';d.step(7.2);
      window.jets=0;
      b.onEvent=(type,e)=>{if(type==='steam' && e.unit===b.p.unitId && e.action==='jet')jets++};
      const x=b.p.pivX+280;
      b.aimScreen=[(x-b.cam.x)*b.cam.z,(b.bridge.groundAt(x)-62-b.cam.y)*b.cam.z];
      b.keys.fire=true;b.fireMode='manual';d.step(.1);
    })()""")
    assert js("jets>0 && noSection()")
    js("window.state=()=>JSON.stringify([fight.t,fight.p.water,fight.p.store,fight.p.heat,fight.p.events,jets])")
    before = js("state()")
    key()
    key()
    js("SA.Battle.debug.step(0)")
    assert js("noSection()") and js("state()") == before
    verify()

    # 无回路场次也不出现战斗剖面或由画笔补建反应。
    load('terrain=foundry&chem=b')
    key()
    js('SA.Battle.debug.step(.2)')
    assert js('noSection() && !fight.circuit')
    verify()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=pathlib.Path, help='留存实机截图和逐弹基准')
    args = parser.parse_args()
    if args.out:
        args.out.mkdir(parents=True, exist_ok=True)
    with preview_server(Static) as server, browser(window_size=(1366,768)) as client:
        check(client, f'http://127.0.0.1:{server.server_port}', args.out)
