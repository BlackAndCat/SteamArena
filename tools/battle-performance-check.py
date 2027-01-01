"""用 python -B tools/battle-performance-check.py 在独立 Chrome 中验证战斗主循环、音画隔离和车间。
只读回环服务、临时档案及静音方式与 terrain-viewport-check 一致，不回写存档或配置。
正式帧时间包含规则、绘制提交和仪表，不包含 GPU 合成或操作系统的显示排队。
"""
import pathlib
import runpy
import time

run = runpy.run_path(str(pathlib.Path(__file__).with_name('terrain-viewport-check.py')))['run']

# 试驾原车作僚机。四节履带和五档抛射架走真实射界、装填及四连射。
SETUP = """(()=>{
  const d=SA.Battle.debug, plan=SA.Gauntlet.plan('retort'), o=SA.CampUI.terrainTrial('retort',false);
  const rack=SA.V.fromCells('',[[10,4,'track'],[10,6,'track'],[10,8,'track'],[10,10,'track'],[8,4,'water'],[8,6,'boiler'],[8,8,'boiler'],[8,10,'water'],[6,6,'rocket_rack'],[7,8,'helmet']].map(p=>[0,...p,5]));
  const pilot=o.trial.vehicle;
  o.trial.vehicle=rack;o.trial.selected='rocket_rack';o.gauntlet=plan;o.enemyVehicle=plan.vehicles.at(-1).vehicle;
  o.allies=[{vehicle:rack},{vehicle:pilot}];o.wingman={layout:[]};
"""


def check(cdp):
    def js(expr):
        res = cdp.call('Runtime.evaluate', dict(expression=expr, returnByValue=True, userGesture=True))
        assert 'exceptionDetails' not in res, res.get('exceptionDetails')
        return res['result'].get('value')

    def wait(expr, attempts=500):
        for _ in range(attempts):
            if js(expr):
                return
            time.sleep(.1)
        raise TimeoutError(expr)

    cdp.sock.settimeout(150)
    wait("!!window.SA?.Battle?.debug?.B")
    # 同样的试驾种子和输入，关掉与开启视听回调逐步比较。取 360 帧，避免进入结算。
    same = js(SETUP + """
      function run(headless) {
        o.trial.seed=7144;
        SA.Battle.start(o);
        const b=d.B, trace=[];
        b.intro=null; b.frozen=true; b.headless=headless; b.fireMode='manual'; b.keys.fire=true;
        b.bridge.spawnEnemy({vehicle:pilot,x:b.p.pivX+910,spawnSide:'right'});
        for(let i=0;i<25;i++)b.bridge.spawnMob({kind:i%3?'soldier':'cauldron',x:b.p.pivX+220+i*30,delay:1});
        b.onEvent=(type,e)=>{if(['mob','fire','ram','contact','hit','break'].includes(type))trace.push([type,b.t,e.id,e.action,e.x,e.y,e.damage,e.angle])};
        for(let i=0;i<360;i++){
          d.aimWorld(b.p.pivX+660+Math.sin(i/23)*360,b.ter.at(b.p.pivX+550)-60+Math.cos(i/36)*110);
          d.step(1/60);
          trace.push([b.t,b.cam.x,b.cam.z,...[...b.allies,...b.enemies].map(s=>[s.pivX,s.vx,s.yo,s.kw,s.tip,s.heat,s.water,s.dealt,s.dead]),
            b.mobs.map(m=>[m.id,m.x,m.y,m.hp]),b.shots.map(p=>[p.x,p.y,p.vx,p.vy])]);
        }
        return trace;
      }
      const off=run(true), on=run(false);
      const i=on.findIndex((x,i)=>JSON.stringify(x)!==JSON.stringify(off[i]));
      return [on.length,off.length,i,on[i]?.slice(0,5),off[i]?.slice(0,5),on.filter(x=>x[0]==='fire').length];
    })()""")
    assert same[0] == same[1] and same[2] == -1 and same[-1] > 0, same
    print("同种子逐步对照", same[0], "条记录一致")

    result = js("""(()=>{
      const b=SA.Battle.debug.B, x=b.p.pivX, y=b.ter.at(x), heard=[], play=SA.Audio.play;
      SA.Audio.play=(name)=>heard.push(name);
      const contacts=[];
      try {
        for (const [kind,speed] of [['crate',16],['ledge',55],['land',135]]) {
          const data={p:true,unit:b.p.unitId,x,y,dir:1,kind,speed,mass:3};
          b.shake=0;
          const v=b.p.anim.body.v;
          SA.Battle.emit('contact',data);
          contacts.push([b.shake,b.p.anim.body.v-v]);
          SA.Battle.emit('contact',data);
        }
        b.shake=0;
        const env=b.parts.length, prior=heard.length;
        SA.Battle.emit('mob',{action:'hit',cause:'heat',kind:'soldier',id:10002,x,y,dir:-1});
        const quiet=!b.shake&&b.parts.length===env&&heard.length===prior;
        const hits=[],hitSounds=[];
        for (const kind of ['soldier','cauldron']) {
          const m=b.bridge.spawnMob({kind,x:x+360,delay:2});
          const start=b.parts.length, before=heard.length;
          b.shake=0;
          b.mobSystem.strike(m,1,'bullet',{x:m.x-5,y:m.y-5});
          hits.push([b.shake,b.parts.slice(start).map(p=>p.type)]);
          hitSounds.push(heard.slice(before));
        }
        const breaks=[];
        for(const [type,action,kind] of [['terrain','break','trunk'],['terrain','break','brick'],
            ['terrainDamage','fracture','girder'],['terrainDamage','collapse','girder']]) {
          b.shake=0;
          SA.Battle.emit(type,{kind,x,y,action});
          breaks.push(b.shake);
        }
        return {contacts,quiet,hits,hitSounds,heard,breaks};
      } finally {SA.Audio.play=play}
    })()""")
    print('接触和跳弹',result,flush=True)
    assert all(shake and kick for shake,kick in result['contacts'])
    assert result['quiet'] and all(result['breaks'])
    assert all(shake and 'spark' in parts for shake,parts in result['hits'])
    # 同一帧先打薄壳再撞锅壁。两次各有一次专声，锅壁弹开不能再叠一层旧通用跳弹。
    assert 'glance' in result['hits'][1][1]
    assert result['hitSounds'] == [['mob.tin-hit'], ['mob.pot-deflect']], result['hitSounds']
    assert 'hit.ricochet' not in result['heard']
    assert result['heard'].count('impact.fall') == 1

    cdp.call('Emulation.setDeviceMetricsOverride',dict(width=1280,height=800,deviceScaleFactor=1,mobile=False))
    js(SETUP + """
      const raf=window.requestAnimationFrame.bind(window), times=[], intervals=[], fired=new WeakSet(), proto=CanvasRenderingContext2D.prototype;
      const get=proto.getImageData, stop=1800;
      let peakVisible = 0;
      let loop, b, peak=0, visible=0, convoy=0, rounds=0, shots=0, hit=0, bad=0, reads=0, prev=0;
      proto.getImageData=function(...args) {
        reads++;
        if (!this.getContextAttributes().willReadFrequently) bad++;
        return get.apply(this,args);
      };
      // 只量正式战斗的动画帧回调。补兵、瞄准输入、提高耐久与统计均放在采样区间外。
      window.requestAnimationFrame=fn=>{
        if (fn.name!=='loop'||loop&&loop!==fn) return raf(fn);
        loop=fn;
        return raf(t=>{
          if (!b || d.B!==b || times.length>=stop) return;
          const n=times.length;
          // 随车镜头不会拉远去包住整段战场。把相同的六种单位布在主车前方到右边缘之间，
          // 保持真实交战压力。只在补兵时定位，已出生的单位完全由正式规则驱动。
          const start = b.p.pivX + 186;
          const ahead = b.cam.x + b.cam.w - 84 - start;
          const span = Math.min(480, Math.max(0, ahead));
          for (let j = 0; j < 90 && b.mobs.length < 80; j++) {
            const fraction = (j * 67 % 940) / 940;
            b.bridge.spawnMob({
              kind: ['soldier', 'sentry', 'mortar_cart', 'cauldron', 'gyro_drone', 'supply_cart'][j % 6],
              x: start + span * fraction,
              delay: 2,
            });
          }
          for(const car of [...b.allies,...b.enemies]) SA.V.each(car.v,c=>{if(c.hp>0)c.hp=Math.max(10000,c.hp)});
          d.aimWorld(b.p.pivX+660+Math.sin(n/23)*360,b.ter.at(b.p.pivX+550)-60+Math.cos(n/36)*110);
          // 上面 360 步继续对照长按。密战中哨兵会打断收圈，每 60 帧实际松键一帧，
          // 让已装好的火箭按手动扳机发射。仍按真实出膛量和帧耗时验收，不修改装填或稳定度。
          b.keys.fire=n%60!==59;
          const begin=performance.now();
          fn(t);
          times.push(performance.now()-begin);
          if(prev) intervals.push(t-prev);
          prev=t;
          if (b.allies.length>=2 && b.enemies.filter(s=>!s.dead).length>=2) convoy++;
          const onScreen = b.mobs.filter(mob => mob.x >= b.cam.x && mob.x < b.cam.x + b.cam.w).length;
          peakVisible = Math.max(peakVisible, onScreen);
          visible += onScreen;
          for(const sh of b.shots) if(sh.weaponCell?.id==='rocket_rack'&&!fired.has(sh)){fired.add(sh);rounds++}
          peak=Math.max(peak,b.parts.length);
          if (times.length===stop || b.done) window.finished=true;
        });
      };
      SA.Battle.start(o);b=d.B;b.intro=null;b.fireMode='manual';
      // 首幕正常等待先锋。压测直接从两辆实车入场开始，仍由原 AI 行驶和开火。
      for(const x of [b.p.pivX+750,b.p.pivX+1100]) b.bridge.spawnEnemy({vehicle:pilot,x,spawnSide:'right'});
      b.onEvent=(type,e)=>{
        if(type==='fire'&&e.id==='rocket_rack') shots++;
        if(type==='mob'&&e.action==='hit') hit++;
      };
      const percentiles=a=>{
        const sorted=a.slice().sort((x,y)=>x-y);
        return [.5,.9,.99,1].map(q=>+sorted[Math.floor(q*(sorted.length-1))]?.toFixed(2));
      };
      window.report=()=>({n:times.length,t:b.t,done:b.done,shots,rounds,peak,hit,reads,bad,
        convoy,peakVisible,visible:visible/times.length,ms:percentiles(times),intervals:percentiles(intervals),
        spikes:times.flatMap((ms,i)=>ms>=16.67?[[i,+ms.toFixed(2)]]:[]).slice(0,20),
        steady:percentiles(times.slice(120)),slow:times.slice(120).filter(ms=>ms>=16.67).length,heap:performance.memory?.usedJSHeapSize});
    })()""")
    wait("window.finished", 1100)
    perf = js("report()")
    print('正式战斗循环，分位数依次为中位、九成、九成九、最长',perf,flush=True)
    assert perf['n'] == 1800 and perf['shots'] >= 4 and perf['rounds'] >= 16 and perf['visible'] > 75
    assert perf['peakVisible'] == 80, perf
    assert perf['convoy'] >= 900 and perf['bad'] == 0 and perf['hit'] > 0 and perf['ms'][1] < 8

    # 仅在临时档案关闭会随机走到炮位并接管鼠标的猫。按当前蓝图检查悬停和选中两种状态。
    js("(()=>{const nav=SA.nav;SA.nav=()=>{};SA.dev.unlockAll();SA.nav=nav;SA.UI.setCatMode(false)})()")
    for w,h in [(1280,800),(844,390),(390,844)]:
        touch=w<1000
        cdp.call('Emulation.setTouchEmulationEnabled',dict(enabled=touch))
        cdp.call('Emulation.setDeviceMetricsOverride',dict(width=w,height=h,deviceScaleFactor=1,mobile=touch))
        js("""(()=>{const v=SA.CampUI.terrainTrial('foundry',false).trial.vehicle;
        window.gun=v.body[6][6];gun.facing=-1;SA.S.d.vehicle=v; SA.Editor.open();
        window.tags=()=>[...document.querySelectorAll('.ed-gun-tags span')].map(t=>{const r=t.getBoundingClientRect();return [t.textContent,r.x,r.y,r.width,r.height,getComputedStyle(t).fontSize]});})()""")
        time.sleep(.65)
        t=js("tags()");print(w,'朝后',t,flush=True)
        assert len(t)==1 and t[0][0].startswith('←')
        _,x,y,tw,th,font=t[0]
        assert 0<=x<w-tw and 0<=y<h-th and int(font[:-2])>=13
        js("delete gun.facing")
        time.sleep(.45)
        print('默认',js('tags()'))
        assert not js("tags().length")
        xy=dict(x=x+tw*.55,y=y+th*.8)
        if touch:
            cdp.call('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[xy]))
            cdp.call('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
        else:
            cdp.call('Input.dispatchMouseEvent',dict(**xy,type='mouseMoved'))
            wait("tags().length===1 && tags()[0][0]==='→'", 20)
            for event in ['mousePressed','mouseReleased']:
                cdp.call('Input.dispatchMouseEvent',dict(**xy,type=event,button='left',clickCount=1))
            cdp.call('Input.dispatchMouseEvent',dict(x=1,y=1,type='mouseMoved'))
        wait("document.querySelectorAll('.fire-control-actions button').length>=5", 25)
        time.sleep(.15)
        print('选中',js("[tags(),document.querySelectorAll('.fire-control-actions button').length]"),flush=True)
        assert js("tags().length===1 && tags()[0][0]==='→'")
        js("document.querySelectorAll('.fire-control-actions button')[2].click()")
        time.sleep(.3)
        print('编组',js("tags()"),flush=True)
        assert js("tags()[0][0]==='→2'")
        js("document.querySelectorAll('.fire-control-actions button')[4].click()")
        time.sleep(.25)
        assert js("!!document.querySelector('.ed-gun-tags span.auto')")
        cdp.call('Input.dispatchMouseEvent',dict(x=1,y=1,type='mouseMoved'))


if __name__ == '__main__':
    run(check)
