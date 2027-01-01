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

    # 四场原装对局。首步既核对事件，也截取实际画布用过的裁片，防止只有粒子记录却漏画。
    for scene, frame, unit, cause in [('bullet',3229,42,'bullet'), ('rim',1892,30,'rim'),
                                     ('far',840,5,'rim'), ('shell',2373,23,'shell')]:
        visit(f'scene={scene}&frame={frame-1}')
        assert js("document.querySelector('#left').hidden && document.querySelector('#right').hidden")
        js("""window.cuts=[];
          const original=CanvasRenderingContext2D.prototype.drawImage;
          CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
            if (args.length===8 && image===SA.MobArt.mob('cauldron',0).c) cuts.push(args.slice(0,4));
            return original.call(this,image,...args);
          };
          window.inspect=n=>{
            cuts.length=0; const live=seek(n), b=CauldronLab.state;
            return [live, b.presentation.filter(e=>e.type==='mob' && e.data.action==='death')
              .map(e=>[e.data.id,e.data.cause,e.data.critical]),
              b.parts.filter(p=>p.col?.cut).map(p=>[p.col.piece,p.x,p.y,p.down||false]),
              cuts,b.parts.filter(p=>p.type==='blast_core').length];
          }; void 0""")
        before = js(f'inspect({frame-1})')
        assert before[0][0] == unit and before[0][2] > 0 and before[1:4] == [[], [], []], before
        fatal = js(f'inspect({frame})')
        assert fatal[1] == [[unit,cause,cause=='rim']], fatal
        assert [p[0] for p in fatal[2]] == ['wheel','lip','plate','plate']
        assert sorted(fatal[3]) == [[0,0,62,12],[0,12,31,23],[3,35,56,23],[31,12,31,23]], fatal
        assert fatal[4] == (scene == 'rim'), fatal
        resting = js(f'inspect({frame+180})')
        assert len(resting[2]) == 1 and resting[2][0][3] and resting[3] == [[3,35,56,23]], resting
        assert js(f'inspect({frame+370})')[2:4] == [[],[]]
        assert js(f'inspect({frame})') == fatal
        print(scene, unit, frame, before[0][2], fatal[1], len(fatal[3]), resting[3])
        guarded()

    # 低动效只画翻扣的轮架，不能把爆风和粒子送到画面，存档与普通版一样保持只读。
    c.call('Emulation.setEmulatedMedia', {'features': [{'name':'prefers-reduced-motion','value':'reduce'}]})
    visit('scene=rim&frame=1892')
    assert js("CauldronLab.state.parts.map(p=>[p.col?.piece,p.vx,p.vy,p.down])") == [['wheel',0,0,True]]
    guarded()
    c.call('Emulation.setEmulatedMedia', {'features': []})

    visit('seed=20261237&frame=660')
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

    # 实际试驾 HUD 和画笔。只给普通致命弹留残血，所有弹道都经过正式扫掠。用替身记声音调用，不试听。
    c.call('Emulation.clearDeviceMetricsOverride')
    c.call('Emulation.setTouchEmulationEnabled', {'enabled': False})
    c.call('Page.navigate', {'url': base+'/?feel=1&terrain=parade&convoy=1'})
    rows = js("""(async()=>{
      while(!window.SA?.Battle?.debug?.B?.gauntlet) await new Promise(requestAnimationFrame);
      const d=SA.Battle.debug, rows=[];
      for (const mode of ['hit','exit','bullet','rim','dense','full','off']){
        SA.Scenes.fxOn=()=>mode!=='off';
        SA.Battle.start(SA.CampUI.convoyTrial('parade',false));
        const b=d.B, from=b.p, heard=[], events=[];
        b.intro=null; b.frozen=true; b.replayDriver=()=>{}; b.fireMode='manual';
        b.gauntlet.nextPack=Infinity;
        d.place('p',-935,1); d.place('p',-604); d.step(1.2);
        const m=b.bridge.spawnMob({kind:'cauldron',x:-285,spawnSide:'right'});
        m.x=b.bridge.bounds(from).right+m.w/2+(mode==='hit'?150:0);
        SA.Audio.play=k=>heard.push([Math.round(b.t*60),k]);
        b.onEvent=(type,e)=>{if(type==='mob'&&e.id===m.id)events.push([Math.round(b.t*60),e.action,e.cause]);};
        d.step(1/60);
        if(mode==='dense') b.mobSystem.strike(b.bridge.spawnMob({kind:'soldier',x:-75}),999,'bullet',{from,vx:400});
        if(mode==='full') b.parts=Array.from({length:288},()=>({type:'smoke',x:0,y:0,vx:0,vy:0,life:1,max:1}));
        if(mode==='exit'){m.edge=m.withdraw=true;m.x=b.cam.x+b.cam.w+m.w+20;}
        else {
          const rim=mode==='rim', x=rim?m.x:m.x-m.w/2-7, y=rim?m.y-m.h-8:m.y-m.h*.43;
          if(!rim && mode!=='hit') m.hp=.02;
          b.shots.push({from,to:b.e,weaponCell:{id:'mg_s'},weapon:{...SA.MODULES.mg_s},x,y,originX:x,originY:y,
            vx:rim?0:1200,vy:rim?2100:0,g:0,dmg:SA.MODULES.mg_s.dmg,big:false});
        }
        d.step(1/60);
        const pieces=b.parts.filter(p=>p.col?.cut);
        rows.push([mode,events,m.hp,!!m.dead,b.mobStats.kills,b.mobStats.rim,heard,pieces.map(p=>p.col.piece),
          b.parts.length,pieces.every(p=>p.down),b.shake,b.parts.some(p=>p.type==='spark')]);
      }
      return rows;
    })()""")
    for mode, events, hp, dead, kills, rim, calls, pieces, total, down, shake, sparks in rows:
        # 第 73 步先贴到车沿，第 74 步才离场或中弹。逐步核对七轨的接触声和实际命中声。
        # 密集用例在两步之间先打掉步兵，该次破坏声占用同类声部，两次实杀仍只许一声。
        contact = [] if mode == 'hit' else [[73, 'pot.contact']]
        assert calls[:len(contact)] == contact, (mode, calls)
        rest = calls[len(contact):]
        assert all(step == (73 if mode == 'dense' else 74) for step, _ in rest), (mode, calls)
        heard = [key for _, key in rest]
        if mode=='hit':
            assert hp>0 and not dead and events==[[74,'hit','bullet']] and heard==['hit.ricochet']
            assert not kills and not pieces
        elif mode=='exit':
            assert hp>0 and dead and not (events or kills or heard or pieces)
        else:
            assert dead and not hp and kills==1+(mode=='dense') and rim==(mode=='rim')
            assert events==[[74,'death','rim' if rim else 'bullet']]
            assert heard==(['pot.rim','boom','crush.machine','crush.plate'] if rim else ['crush.machine'])
            assert total <= 288 and len(pieces)=={'off':1,'dense':2,'full':2}.get(mode,4)
            assert pieces==['wheel','lip','plate','plate'][:len(pieces)]
            if mode=='off':
                assert down and not shake and not sparks
        print(mode, events, pieces, heard, total)
    guarded()


if __name__ == '__main__':
    with preview_server(Static) as server, browser(window_size=(1366,768)) as session:
        check(session, f'http://127.0.0.1:{server.server_port}')
