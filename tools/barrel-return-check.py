"""实车急点一次。用同一炮位的静止帧检查侧绘和转身投影，不写玩家存档。"""
import pathlib
import runpy
import time

from browser_probe import browser, evaluate, preview_server

Static = runpy.run_path(str(pathlib.Path(__file__).with_name('terrain-viewport-check.py')))['Static']
RUN = r"""(ids=>{
  const d=SA.Battle.debug, raf=window.requestAnimationFrame, draw=SA.SPR.renderVehicle;
  window.requestAnimationFrame=fn=>fn.name==='loop'?0:raf(fn);
  // 只截取战斗正式传给侧视的动作参数，不代算后坐档位。
  let opts;
  SA.SPR.renderVehicle=function(v,o) {
    if(v===d.B?.p.v) opts=o;
    return draw(v,o);
  };
  // 记录实车提交给乙稿画笔的炮位与弹体。以同一帧的规则弹心反查实际错开量。
  const out=[], fire=SA.FireView, {streak,exhaust}=fire;
  let flash,flights,peakError;
  fire.exhaust=(g,col,t,x,y,axis,...args)=>{
    if(col.s===d.B.p) {
      if(!Number.isFinite(t+x+y+axis)||col.w.cell!==col.s.weapons[0].cell)throw Error(col.id);
      flash++;
    }
    return exhaust(g,col,t,x,y,axis,...args);
  };
  fire.streak=(g,p,vx,...args)=>{
    const sh=d.B.shots.find(o=>o.from===d.B.p&&o.vx===vx);
    if(sh) {
      if(!(p.u>0&&p.u<1&&p.duration>0&&p.distance>=0))throw Error(sh.weaponCell.id);
      peakError=Math.max(peakError,Math.hypot(p.x-sh.x,p.y-sh.y));
      flights++;
    }
    return streak(g,p,vx,...args);
  };
  try {
    for(const id of ids) {
      flash=flights=peakError=0;
      const setup=SA.CampUI.terrainTrial('foundry',false), m=SA.MODULES[id], h=SA.fp(id).h;
      const base=[[10,4,'track'],[10,6,'track'],[10,8,'track'],[10,10,'track'],[8,4,'boiler'],[8,6,'boiler'],[6,6,'cockpit']];
      if(m.layer==='side') base.push([8,8,'armor']);
      const cells=base.map(a=>[0,...a,4]);
      cells.push([+(m.layer==='side'),10-h,8,id,5]);
      const v=SA.V.fromCells('',cells);
      Object.assign(setup.trial,{vehicle:v,selected:id,seed:7104});
      SA.Battle.start(setup);
      const b=d.B, s=b.p, w=s.weapons[0];
      b.intro=null;b.frozen=true;b.fireMode='manual';b.replayDriver=()=>{};
      s.timers[w.key]=0;
      for(let i=0;i<160&&!s.events.fire;i++){
        b.keys.fire=i===0;d.aimWorld(s.pivX+540,b.ter.at(s.pivX+540)-60);
        d.step(1/60);
      }
      b.keys.fire=false;
      if(!s.events.fire)throw Error(id);
      const rounds=b.shots.filter(sh=>sh.from===s).length;
      const mouths=b.parts.filter(p=>p.type==='brake'&&p.col.s===s).length;
      const key=w.key, deg=s.elev[key];
      const back=()=>SA.SPR.barrelBack(w.cell,opts.dyn.recoilOf(key),opts.motion?.[key]);
      const load=opts.motion[key].load;
      if(id==='siege_cannon')d.step(.25);
      // 只让该炮离开原位。固定车体姿态，逐像素比较实装侧视和转身投影。
      const g=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
      g.canvas.width=620;g.canvas.height=320;
      function turn(motion) {
        g.clearRect(-302,-312,620,320);
        SA.TurnView.draw(g,s,{pivotX:SA.SPR.PADX+8*24,motion,progress:.19,fromFacing:1,time:0});
        return g.canvas.toDataURL();
      }
      g.translate(302,312);
      function side(k,phase) {
        g.clearRect(-302,-312,620,320);
        SA.SPR.drawModule(g,id,0,-152,{a:deg,mt:w.cell.mt,workPhase:phase,recoil:k,
          motion:{...opts.motion?.[key],k:k?opts.motion?.[key]?.k:0}});
        return g.canvas.toDataURL();
      }
      const saved=w.cell.workPhase, kick=opts.dyn.recoilOf(key);
      const shifted=side(kick,saved)!==side(0,0);
      const peak=back(), a=turn(opts.motion),savedAnim=s.anim;
      s.anim={...savedAnim,recoilOf:()=>0};
      w.cell.workPhase=0;
      const still=turn();
      s.anim=savedAnim;w.cell.workPhase=saved;
      const values=[peak];
      for(const dt of [.067,.1,.15,.2,.25,.3,.42]){d.step(dt);values.push(back())}
      out.push({id,load,values,shifted,turn:a!==still,rounds,mouths,flash,flights,peakError});
    }
  } finally {
    window.requestAnimationFrame=raf;SA.SPR.renderVehicle=draw;
    Object.assign(fire,{streak,exhaust});
  }
  return out;
})(["cannon_s","cannon_m","cannon","cannon_heavy","cannon_giant","side_cannon","mortar_s","mortar","knight_cannon","knight_gun","siege_cannon","scatter_gun","mg_s","mg","mg2","mg_heavy"])"""


def check(c, url):
    c.call('Page.enable')
    c.call('Page.navigate', dict(url=url))
    deadline = time.monotonic() + 45
    while not evaluate(c, "!!window.SA?.Battle?.debug?.B"):
        assert time.monotonic() < deadline
        time.sleep(.1)
    rows = evaluate(c, RUN)
    for row in rows:
        print(row)
    for row in rows:
        dist = row['values']
        assert row['shifted'] and row['turn'] and dist[0] > 0 and dist[-1] == 0, row
        assert all(a >= b for a, b in zip(dist, dist[1:])), row
        # 一门七管共用一个制退器，其余三种轻机枪与骑士机枪仍走原画笔。
        if row['id'] in ('mg_s', 'mg', 'mg2', 'knight_gun'):
            assert not (row['mouths'] or row['flash'] or row['flights']), row
        else:
            assert row['rounds'] == (7 if row['id'] == 'scatter_gun' else 1), row
            assert row['mouths'] == 1 and row['flash'] and row['flights'] >= row['rounds'], row
            assert 0 < row['peakError'] <= 8.000001, row
        if row['id'] == 'cannon_giant':
            assert row['load'] in range(4), row


if __name__ == '__main__':
    with preview_server(Static) as server, browser(window_size=(1280, 800)) as client:
        check(client, f'http://127.0.0.1:{server.server_port}/?feel=1&terrain=foundry&warAudio=0')
