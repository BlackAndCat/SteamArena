"""以真实战斗界面逐步核对选组、自动接管、停火和触控，不访问玩家档案。"""
import argparse
import base64
import pathlib
import runpy
import time

from browser_probe import ROOT, browser, evaluate, preview_server

Static = runpy.run_path(str(ROOT / 'tools/terrain-viewport-check.py'))['Static']

# 和逐步检查共用装车方法，避免浏览器与规则分别维护一辆外观相似但分组不同的车。
fixture = (ROOT / 'tools/fire-ownership-check.js').read_text(encoding='utf-8')
FACTORY = fixture[fixture.index('function chassis('):fixture.index('function scene(')]
assert 'function mount(' in FACTORY


def check(c, origin, w, h, language, out):
    """只接管战斗画面的帧时钟，正式键盘与触点事件照常送到页面。"""
    c.sock.settimeout(90)
    c.call('Page.enable')
    c.call('Emulation.setDeviceMetricsOverride', dict(width=w, height=h, deviceScaleFactor=1, mobile=w < 1000))
    c.call('Emulation.setTouchEmulationEnabled', dict(enabled=w < 1000, maxTouchPoints=5))
    c.call('Page.addScriptToEvaluateOnNewDocument', dict(source="""
      window.errors=[];
      const report=console.error.bind(console);
      console.error=(...args)=>{errors.push(args.map(String).join(' '));report(...args)};
      addEventListener('error',e=>errors.push(e.error?.stack||e.message));
      addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
      window.center=el=>{
        if(!el)return null;
        const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
        return el.contains(document.elementFromPoint(x,y)) ? {x,y} : null;
      };
    """))

    def js(expr):
        return evaluate(c, expr)

    def capture(page):
        if out:
            blob = c.call('Page.captureScreenshot', {'format': 'png'})['data']
            (out / f'{language}-{w}x{h}-{page}.png').write_bytes(base64.b64decode(blob))

    def wait(expr, seconds=30):
        until = time.monotonic() + seconds
        while not js(expr):
            if time.monotonic() >= until or js('window.errors?.length'):
                capture('failure')
                raise AssertionError((expr, js('[window.SA?.current, window.errors, window.fight?.t,window.fight?.p?.sel]')))
            time.sleep(.05)

    def click(elem, scroll=True):
        """只在浏览器命中测试确认按钮露出后点击，手机按真实触点抬起。"""
        wait(f'!!({elem})')
        if scroll:
            js(f"({elem}).scrollIntoView({{block:'nearest',inline:'nearest'}})")
        wait(f'!!center({elem})')
        p = js(f'center({elem})')
        if w < 1000:
            for kind in ['touchStart', 'touchEnd']:
                c.call('Input.dispatchTouchEvent', dict(type=kind, touchPoints=[dict(p, id=7)] if kind == 'touchStart' else []))
        else:
            for kind in ['mousePressed', 'mouseReleased']:
                c.call('Input.dispatchMouseEvent', dict(type=kind, button='left', **p, clickCount=1,
                                                      buttons=int(kind == 'mousePressed')))

    c.call('Page.navigate', dict(url=origin + '/?lang=' + language))
    wait('!!window.SA?.Editor && !!document.querySelector(".title-skip:enabled")', 60)
    click('document.querySelector(".title-skip:enabled")')
    wait("SA.current==='garage' && !document.querySelector('.title')")
    assert js('SA.I18n.locale') == language

    js("""(() => {
      const { V } = SA, assert=(ok,msg)=>{if(!ok)throw Error(msg)};
    """ + FACTORY + """
      const raf=window.requestAnimationFrame.bind(window);
      let next, now;
      window.requestAnimationFrame=fn=>fn.name==='loop' ? (next=fn,1) : raf(fn);
      window.framesTo=n=>{for(let i=0;i<n;i++){
        const call=next;
        if(!call)throw Error('本场没有下一帧');
        next=null; call(now+=1000/60);
      }};
      window.buttons=()=>[...document.querySelectorAll('button.dash-key')];
      window.openRig=settings=>{
        const setup=mount(settings);
        const random=Math.random;
        // 只固定第一次取样。种子抽出后立刻恢复页面原有随机源。
        try{
          Math.random=()=>{Math.random=random;return 61037/4294967296};
          SA.Battle.start({mode:'friendly',...setup,terrain:'flat',boss:true,openingAim:30,frontGap:340});
        }finally{Math.random=random}
        const fight=window.fight=SA.Battle.debug.B;
        now=performance.now();
        window.fired=[];
        fight.onEvent=(type,d,t)=>{if(type==='fire'&&d.p)fired.push([Math.round(t*60),d.id,d.mode]);};
        let count=0;
        while(fight.intro&&count++<500)framesTo(1);
        fight.aimScreen=[870,335];
        framesTo(11);
      };
    })()""")

    def key(code):
        char = ' ' if code == 'Space' else code[-1]
        for name in ['keyDown', 'keyUp']:
            c.call('Input.dispatchKeyEvent', dict(type=name, code=code, key=char.lower(),
                                                  windowsVirtualKeyCode=ord(char)))
        js('framesTo(1)')

    def expect(name, condition):
        """核对真实出膛与当步槽位，读到上一帧的颜色同样算失败。"""
        assert js("buttons().every(b=>b.title && b.title===b.getAttribute('aria-label'))")
        # 等浏览器交付本步的尺寸通知。火控正确但整张战场已被重置的空帧同样不可接受。
        painted = js("""new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
          const c=document.querySelector('.bt-stage > canvas.px');
          const pixel=c.getContext('2d').getImageData(c.width/2,c.height*.38,1,1).data;
          resolve(pixel[0]+pixel[1]+pixel[2]>0);
        })))""")
        if not painted or not js(condition) or js('errors.length'):
            capture(name + '-failure')
            raise AssertionError((name, condition if painted else '战场画布空白', js("""[Math.round(fight.t*60),fight.p.sel,fight.autoAim,
              fight.p.drivers,fired,buttons()[0]?.parentNode.className,buttons().map(b=>b.className),
              fight.parts.filter(p=>p.type==='brake').map(p=>[p.col.id,p.col.automatic]),errors]""")))
        capture(name)

    # 同一步两发，归属按实际炮位分开。副驾那一发不借用主驾驶的火光。
    js('openRig({pair:true,loader:true});framesTo(14)')
    expect('ready', 'Math.round(fight.t*60)===25 && !fired.length && buttons().length===3')
    key('Space')
    expect('together', """JSON.stringify(fired)==='[[26,"mortar_s","copilot"],[26,"cannon_heavy","manual"]]' &&
      fight.parts.some(p=>p.type==='brake' && p.col.id==='mortar_s' && p.col.automatic===true) &&
      fight.parts.some(p=>p.type==='brake' && p.col.id==='cannon_heavy' && p.col.automatic===false) &&
      buttons()[0].matches('.on:not(.co):not(.guard-shot)') && buttons()[1].matches('.co.guard-shot') &&
      getComputedStyle(buttons()[1]).outlineColor==='rgb(180, 249, 255)'""")
    js('framesTo(9)')
    if w < 1000:
        click('buttons()[2]')
        js('framesTo(1)')
    else:
        key('Digit3')
    expect('select', """fight.p.sel==='mg2' && fight.p.coGroups.includes('mg2') &&
      buttons()[2].matches('.on.auto:not(.co)') && buttons()[0].matches('.co') &&
      !document.querySelector('.dash-key.guard-shot')""")
    key('KeyF')
    expect('auto', "fight.autoAim && buttons()[2].matches('.aim-auto .on.auto:not(.co)')")
    js('framesTo(7)')
    key('Space')
    expect('tap', """!fight.autoAim && fight.fireMode==='auto' &&
      JSON.stringify(fired.at(-1))==='[45,"mg2","manual"]' &&
      !document.querySelector('.dash-keys.aim-auto') &&
      !fight.parts.some(p=>p.type==='flash' && p.col==='#78e4ff')""")
    js('framesTo(1)')
    expect('resume', "fight.autoAim && buttons()[2].matches('.aim-auto .on')")
    key('KeyX')
    expect('hold', """fight.fireMode==='hold' && buttons()[2].matches('.fire-stop .on') &&
      !document.querySelector('.dash-key.co,.dash-key.guard-shot,.dash-keys.aim-auto') &&
      getComputedStyle(buttons()[2]).outlineColor==='rgb(239, 96, 65)'""")

    # 单人有装弹机。手动臼炮与托管双联同发，再检验混编时没有装弹机的重炮。
    js('openRig({loader:true});framesTo(89)')
    key('Digit2')
    key('Space')
    expect('loader', """JSON.stringify(fired)==='[[102,"mg2","copilot"],[102,"mortar_s","manual"]]' &&
      buttons()[2].matches('.co.auto.guard-shot') &&
      fight.parts.filter(p=>p.type==='flash' && p.col==='#78e4ff').length===3 &&
      fight.parts.some(p=>p.type==='brake' && p.col.id==='mortar_s' && p.col.automatic===false)""")
    js('openRig({mixed:true,loader:true});framesTo(52)')
    expect('mixed', """JSON.stringify(fired)==='[[63,"cannon_heavy","copilot"]]' &&
      buttons()[1].matches('.co.auto.guard-shot') &&
      fight.parts.some(p=>p.type==='brake' && p.col.id==='cannon_heavy' && p.col.automatic===true)""")

    # 驾驶员离车、返舱走原派修接口，保持原选组不变。
    js('openRig({loader:true});SA.Battle.debug.damage("p",10,0,"body",9999)')
    assert js('SA.Battle.requestRepair()')
    js('framesTo(16)')
    expect('away', "fight.p.drivers===0 && buttons()[0].matches('.fire-stop .on')")
    js('SA.Battle.requestRepair();framesTo(45)')
    expect('back', "fight.p.drivers===1 && !document.querySelector('.dash-keys.fire-stop') && buttons()[2].matches('.co.auto')")
    print(w, h, language, '火控归属与真实按键、触点通过', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=pathlib.Path)
    args = parser.parse_args()
    if args.out:
        args.out.mkdir(parents=True, exist_ok=True)
    with preview_server(Static) as server:
        for sample in [(1366, 768, 'zh-CN'), (844, 390, 'en'), (390, 844, 'zh-CN'), (960, 540, 'en'), (320, 568, 'en'), (568, 320, 'zh-CN')]:
            with browser(window_size=(1366, 768)) as client:
                check(client, f'http://127.0.0.1:{server.server_port}', *sample, args.out)
