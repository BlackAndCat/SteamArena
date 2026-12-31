"""用真实签位和原伤害入口复验战败后返回赛程、换图、再出战和刷新，不访问玩家档案。"""
import argparse
import base64
import pathlib
import runpy
import time

from browser_probe import ROOT, browser, evaluate, preview_server

Static = runpy.run_path(str(ROOT / 'tools/terrain-viewport-check.py'))['Static']


def check(c, origin, w, h, language, out):
    """只用开发入口搭建通关档；从第一次出战起以真实输入操作。"""
    c.sock.settimeout(90)
    c.call('Page.enable')
    c.call('Emulation.setDeviceMetricsOverride', dict(width=w, height=h, deviceScaleFactor=1, mobile=w < 1000))
    c.call('Emulation.setTouchEmulationEnabled', dict(enabled=w < 1000, maxTouchPoints=5))
    c.call('Page.addScriptToEvaluateOnNewDocument', dict(source="""
      window.errors=[];
      addEventListener('error',e=>errors.push(e.error?.stack||e.message));
      addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
      window.rows=()=>[...document.querySelectorAll('.offer-row')];
      window.atField=id=>rows().find(r=>r.querySelector('.offer-tier span')?.textContent===SA.TERRAINS[id].name);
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
                raise AssertionError((expr, js('[window.SA?.current, window.errors, window.rows?.().length, window.SA?.S?.d?.pressureDraw]')))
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
                c.call('Input.dispatchTouchEvent', dict(type=kind, touchPoints=[dict(p,id=7)] if kind=='touchStart' else []))
        else:
            for kind in ['mousePressed', 'mouseReleased']:
                c.call('Input.dispatchMouseEvent', dict(type=kind, button='left', **p, clickCount=1,
                                                      buttons=int(kind=='mousePressed')))

    c.call('Page.navigate', dict(url=origin + '/?lang=' + language))
    wait('!!window.SA?.Editor && !!document.querySelector(".title-skip:enabled")', 60)
    click('document.querySelector(".title-skip:enabled")')
    wait("SA.current==='garage' && !document.querySelector('.title')")
    assert js('SA.I18n.locale') == language
    js("""SA.dev.unlockAll(true);SA.S.d.pressureDraw={field:'parade',stars:2};
        if(!SA.S.save())throw Error('临时档保存失败');
        SA.nav('arena','commercial',true);SA.Arena.select('pressure:parade');""")
    wait("atField('parade')?.ariaPressed==='true'")
    assert js('rows().length') == 4
    go = 'document.querySelector(".ar-go .px-thr canvas, .m-fight-btn")'
    click(go)
    wait("SA.current==='battle' && SA.Battle.debug.B?.opts.stageKey==='pressure:parade' && SA.Battle.debug.B.t>0")
    # 只破坏本次战局的真实驾驶舱，战报、原车战损、赛程入口和奖金均由正式代码决定。
    js("""(()=>{const db=SA.Battle.debug,b=db.B,targets=[];
        SA.V.each(b.p.v,(cell,r,c,layer)=>{if(SA.isCockpit(cell.id))targets.push([r,c,layer,cell.hp])});
        if(!targets.length)throw Error('车上找不到驾驶舱');
        for(const p of targets)db.damage('p',...p);
        db.step(.1); SA.Battle.skipResult();
    })()""")
    wait("!!document.querySelector('#modal.battle-report:not([hidden])') && !document.querySelector('.result-door')")
    capture('report')
    click("""[...document.querySelectorAll('#modal button')].find(b=>b.textContent===SA.Config.text('ui_challenge_fixtures'))""")
    wait("SA.current==='arena' && document.querySelector('#modal').hidden && !!atField('parade')")
    assert js('SA.S.d.commercialRecord.results.at(-1)===false && !SA.S.previewOnly')
    capture('list')
    assert js("rows().length===15 && new Set(rows().map(r=>r.dataset.pageKey)).size===15"), js("rows().map(r=>r.dataset.pageKey)")
    assert js("atField('parade').ariaPressed==='true' && SA.S.d.pressureDraw.stars===2")
    # 触屏实滑到最后一张。程序滚动会绕开溢出裁切，无法验证玩家能否触及末场。
    if w < 1000:
        js("window.listBox=atField('parade').parentNode")
        assert js('listBox.scrollHeight>listBox.clientHeight && !!center(atField("parade"))')
        for _ in range(12):
            if js("!!center(atField('dover'))"):
                break
            start = js("""(()=>{const r=listBox.getBoundingClientRect();
                  return {x:r.x+r.width*.5,y:r.y+r.height*.83,delta:r.height*.64}})()""")
            # 惯性滚动中的轻触只会刹停。等浏览器发出本轮结束事件，再检验一次点击是否能选中。
            before = js("""window.stopped=false;
              listBox.addEventListener('scrollend',()=>window.stopped=true,{once:true});
              listBox.scrollTop""")
            for step in range(7):
                p = dict(id=8, x=start['x'], y=start['y'] - start['delta'] * step / 6)
                c.call('Input.dispatchTouchEvent', dict(type='touchMove' if step else 'touchStart', touchPoints=[p]))
                time.sleep(.025)
            c.call('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
            wait('window.stopped')
            assert js('listBox.scrollTop') > before
        assert js("!!center(atField('dover')) && atField('parade').ariaPressed==='true'")
        assert js("""rows().every(r=>[...r.children].every(el=>
          el.getBoundingClientRect().bottom <= r.getBoundingClientRect().bottom + 1))""")
    click("atField('dover')", scroll=w>=1000)
    wait("atField('dover')?.ariaPressed==='true'")
    assert js("SA.S.d.pressureDraw.field==='parade'")
    capture('switch')
    assert js("!!center(atField('dover')) && !!center(document.querySelector('.ar-poster'))")
    click(go)
    wait("SA.current==='battle' && SA.Battle.debug.B?.opts.stageKey==='pressure:dover'")
    assert js('SA.Battle.debug.B.opts.gauntlet.stars===2 && !errors.length')
    c.call('Page.reload')
    wait("!!window.SA?.Editor && !!document.querySelector('.title-go')", 60)
    click('document.querySelector(".title-go")')
    wait("SA.current==='arena' && !document.querySelector('.title')")
    js("SA.Arena.open('commercial',true)")
    wait("!!atField('dover')")
    assert js("rows().length===4 && SA.S.d.pressureDraw.stars===2 && !errors.length")
    print(language,w,h,'真实败局、选图、出赛、续档通过',flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=pathlib.Path)
    args = parser.parse_args()
    if args.out:
        args.out.mkdir(parents=True, exist_ok=True)
    with preview_server(Static) as server:
        for sample in [(1366,768,'zh-CN'), (844,390,'en'), (390,844,'zh-CN'),
                       (568,320,'zh-CN'), (320,568,'en'), (960,540,'en')]:
            with browser(window_size=(1366,768)) as client:
                check(client, f'http://127.0.0.1:{server.server_port}', *sample, args.out)
