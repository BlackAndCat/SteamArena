"""按同一路线验真实追车、倒出、回拖和横竖屏。运行 python -B tools/cauldron-lab-check.py。"""
import pathlib
import runpy
import sys

sys.dont_write_bytecode = True
from browser_probe import browser, evaluate, preview_server, wait_for_lab

Static = runpy.run_path(str(pathlib.Path(__file__).with_name('terrain-viewport-check.py')))['Static']


def check(c, base):
    """使用独立的临时档。浏览器自己跑固定步，不从 Node 导入帧结果。"""
    def js(expr):
        return evaluate(c, expr)

    c.sock.settimeout(120)
    c.call('Page.enable')
    c.call('Page.addScriptToEvaluateOnNewDocument', {'source': """
      localStorage.setItem('steam_arena_save_v4', '{}');
      localStorage.setItem('steam_arena_blueprints_v2', '[]');
      window.audit = {before:JSON.stringify(localStorage), errors:[]};
      addEventListener('error', e=>audit.errors.push(e.message));
      addEventListener('unhandledrejection', e=>audit.errors.push(String(e.reason)));
      for (const key of ['setItem','removeItem','clear']) {
        const orig = Storage.prototype[key];
        Storage.prototype[key] = function (...args) {
          audit.errors.push([key,args[0]]); return orig.apply(this,args);
        };
      }
    """})

    def visit(query):
        c.call('Page.navigate', {'url': base + '/tools/cauldron-lab.html?' + query})
        wait_for_lab(c, 'CauldronLab')
        assert js("SA.S.previewOnly && !SA.Audio && !document.title && !document.body.innerText.trim()")
        js("""window.seek = n => {
          const u=document.querySelector('input');
          u.value=n; u.dispatchEvent(new Event('input'));
          const b=CauldronLab.state;
          if (Math.round(b.t*60)!==n) throw Error('定位失败 '+n);
          const m=b.mobs.find(o=>o.kind==='cauldron');
          if (!m) return null;
          return [m.id,m.x,m.hp,m.max,b.p.pivX,b.p.vx,m.vx,m.x-m.w/2-b.bridge.bounds(b.p).right,!!m.withdraw];
        }; void 0""")

    def guarded():
        assert js("!audit.errors.length && audit.before===JSON.stringify(localStorage)"), js('audit')

    for seed, wait, touch in [(20261233, 901, 1114), (20261237, 868, 1169)]:
        visit(f'seed={seed}&frame=660')
        assert not js(f'seek({wait-1})')[-1] and js(f'seek({wait})')[-1]
        assert js(f'seek({touch-1})')[7] > 0
        contact = js(f'seek({touch})')
        assert contact[0] == 10 and abs(contact[7]) < 1e-6
        for frame in [touch+1, 1240, 1360, 1620]:
            row = js(f'seek({frame})')
            assert row[0] == 10 and row[2] == row[3] == contact[2] and row[8], row
            assert abs(row[7]) < 1e-6 and abs(row[5]-row[6]) < 1e-6, row
        assert not row[5] and js(f'seek({touch})') == contact
        guarded()
        print(seed, contact, row)

    # 暂停时倒拖到追上后的第一秒。触摸按住倒车键，松开后再退回相同步，原输入也应一起重放。
    c.call('Emulation.setTouchEmulationEnabled', {'enabled': True})
    for width, height in [(1366,768), (844,390), (390,844), (320,568), (568,320)]:
        c.call('Emulation.setDeviceMetricsOverride', {'width':width, 'height':height,
               'deviceScaleFactor':1, 'mobile':width<1000})
        point = js("""(async()=>{
          await new Promise(requestAnimationFrame);
          for(const el of document.querySelectorAll('canvas,button,input')){
            const r=el.getBoundingClientRect(), hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
            if(!el.contains(hit)||r.left<0||r.right>innerWidth+1||r.bottom>innerHeight+1||r.top<0)
              throw Error(JSON.stringify([el.id,r]));
          }
          const rect=document.querySelector('#left').getBoundingClientRect();
          return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};
        })()""")
        if width != 390:
            continue
        js('seek(1220)')
        c.call('Input.dispatchTouchEvent', {'type':'touchStart', 'touchPoints':[point]})
        js("""(async()=>{
          const left=document.querySelector('#left');
          if(left.getAttribute('aria-pressed')!=='true') throw Error('未捕获');
          const play=document.querySelector('#play');
          play.click();
          while (+document.querySelector('input').value < 1340) await new Promise(requestAnimationFrame);
          play.click();
        })()""")
        c.call('Input.dispatchTouchEvent', {'type':'touchEnd','touchPoints':[]})
        row = js('seek(1340)')
        assert row[7] > 70 and js('seek(1210);seek(1340)') == row, row
        assert js("document.querySelector('#left').getAttribute('aria-pressed')==='false'")
        js("document.querySelector('#reset').click();seek(1340)")
        assert abs(js('seek(1340)')[7]) < 1e-6
        print('触屏倒出间距', row[7])
    guarded()


if __name__ == '__main__':
    with preview_server(Static) as server, browser(window_size=(1366,768)) as session:
        check(session, f'http://127.0.0.1:{server.server_port}')
