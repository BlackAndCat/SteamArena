"""用独立 Chrome 重放双喷试驾。仅在回环响应中替换扫描线画法并分层计时，不改正式开关。"""
import json
import pathlib
import runpy
import time
from urllib.parse import urlsplit
from browser_probe import browser, preview_server, evaluate

ROOT = pathlib.Path(__file__).resolve().parents[1]
Static = runpy.run_path(str(ROOT / 'tools/terrain-viewport-check.py'))['Static']


class Probe(Static):
    """旧画笔、逐层对照与正式画笔在每个固定步读取同一份战斗快照。"""
    def do_GET(self):
        if urlsplit(self.path).path != '/js/battle-view.js':
            return super().do_GET()
        source = (ROOT / 'js/battle-view.js').read_text(encoding='utf-8')
        # 对照只影响世界画布，不拦截计热、遮挡、碰撞或发射。
        for old, new in [
            ('jetPixels = fit === 1;', 'jetPixels = fit === 1 && !window.probe?.old;'),
            ('    const list = B.mists;', '''    let list = B.mists;
    if(window.probe?.dense && list?.length) list = Array.from({length:8}, (_,j) =>
      ({...list[0],density:1,x:B.p.pivX-242+j*96,seed:j+7}));'''),
            ('    steamJets(t);', '    if(!window.probe?.noJet) steamJets(t);'),
            ('    else drawHeatMists(t);', '    else if(!window.probe?.noMist) drawHeatMists(t);'),
            ('function clipSpray(x, y, radius) {', 'function clipSpray(x, y, radius) { if(window.probe?.noClip){g.save();return;}'),
            ('draw: () => { sync(); draw(); },', '''draw: () => { sync(); const start=performance.now();draw();
              if(window.probe) probe.ms=performance.now()-start; },'''),
            ('    if (!jetPixels || r > 40) {', '''    if(window.probe?.count){probe.discs++;probe.rows+=2*r+1;}
    if (!jetPixels || r > 40) {'''),
            ('    for (const [key, j] of JETS) {', '''    if(window.probe) probe.hist=Math.max(0,...Array.from(JETS.values(), j=>j.hist.length));
    for (const [key, j] of JETS) {'''),
        ]:
            assert source.count(old) == 1, old
            source = source.replace(old, new)
        body = source.encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'text/javascript; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


# 只用夹具维持工作温度，驾驶员、装填、弹道、热雾和每次扳机均走正式规则。
RUN = r"""(async (mode, old)=>{
  const paced=old!==undefined, raf=window.requestAnimationFrame;
  // 冻结时由探针重画，避免实战循环在同一帧重复绘制。
  window.requestAnimationFrame=fn=>fn.name==='loop'?0:raf(fn);
  const convoy=mode==='convoy', d=SA.Battle.debug, opts=SA.CampUI.terrainTrial(convoy?'dover':'foundry',false);
  const parts=[[10,4,'track'],[10,6,'track'],[10,8,'track'],[8,4,'water'],[8,6,'boiler'],[8,8,'flamer'],[9,8,'flamer'],[6,6,'cockpit']];
  const v=SA.V.fromCells(opts.trial.vehicle.name,parts.map(p=>[0,...p,4]));
  Object.assign(opts.trial,{vehicle:v,selected:'flamer',seed:7104});
  if(convoy) {
    opts.gauntlet=SA.Gauntlet.plan('dover');
    opts.allies=[{vehicle:v},{vehicle:opts.enemyVehicle}];opts.wingman={layout:[]};
    opts.enemyVehicle=opts.gauntlet.vehicles.at(-1).vehicle;
  }
  try {SA.Battle.start(opts)} finally {window.requestAnimationFrame=raf}
  const b=d.B; b.intro=null;b.frozen=true;b.fireMode='manual';b.replayDriver=()=>{};
  const draws={old:[],current:[],noJet:[],noMist:[],noClip:[],none:[]};
  const steady=[],frames=[],rule=[],pause=[],restart=[],cold=[],counts=[];
  const both=new Set();let shots=0, maxMist=0, history=0, hits=0;
  const contact=[];
  b.onEvent=(type,e)=>{if(type==='impact'&&e.car&&e.w==='flamer')hits++};
  if(mode==='near') d.place('e',b.p.pivX+238);
  const options={old:{old:true},current:{},noJet:{old:true,noJet:true},noMist:{old:true,noMist:true},
    noClip:{old:true,noClip:true},none:{old:true,noJet:true,noMist:true}};
  const names=Object.keys(options);
  for(let i=0;i<180;i++){
    if(paced) await new Promise(raf);
    b.p.heat=Math.min(b.p.heat,b.p.heatMax*.4);
    if(b.e) b.e.heat=0;
    b.keys.fire=i<110||i>=138;
    d.aimWorld(b.p.pivX+205,b.ter.at(b.p.pivX+175)-64);
    window.probe={old,dense:paced&&mode==='dense'};const start=performance.now();d.step(1/60);const total=performance.now()-start;
    if(!paced && (i===60||i===109||i===137))
      contact.push(b.parts.filter(p=>p.type==='flame_contact').map(p=>[p.col.start,p.life]));
    if(i<8)cold.push(total);
    if(i>=110&&i<138)pause.push(total);
    if(i>=138&&i<146)restart.push(total);
    if(i<30||i>=110) continue;
    rule.push(total-probe.ms);
    if(paced){steady.push(total);frames.push(probe.ms);continue;}
    // 上限工况保留真实双喷射流，复制当前雾团到八个分离位置；不让夹具雾进入下一规则步。
    const raw=b.mists;
    if(mode==='dense'&&raw.length) b.mists=Array.from({length:8},(_,j)=>({...raw[0],density:1,x:b.p.pivX-242+j*96,seed:j+7}));
    maxMist=Math.max(maxMist,b.mists.length);
    for(const s of b.shots)if(s.weapon?.proj==='flame')both.add(s.weaponCell);
    shots=Math.max(shots,b.shots.filter(s=>s.weapon?.proj==='flame').length);
    for(let j=0;j<names.length;j++){
      const name=names[(j+i)%names.length];
      window.probe=options[name];d.step(0);draws[name].push(probe.ms);history=Math.max(history,probe.hist||0);
    }
    if(i===54){
      // 暂停时重复重绘，历史长度不能跟刷新次数一起增长。
      window.probe={};
      for(let j=0;j<20;j++) d.step(0);
      history=Math.max(history,probe.hist);
    }
    if(i%8===0){
      window.probe={count:true,rows:0,discs:0};d.step(0);counts.push([probe.rows,probe.discs]);
    }
    b.mists=raw;
  }
  // 各列依次为中位、P90、最长及超过 16.67 毫秒的最长连续次数。其他耗时包含规则和仪表。
  const stats=a=>{const sorted=a.slice().sort((a,b)=>a-b);let run=0,longest=0;
    for(const n of a){run=n>16.67?run+1:0;longest=Math.max(longest,run)}
    return [.5,.9,1].map(p=>+sorted[Math.ceil(sorted.length*p)-1].toFixed(2)).concat(longest)};
  window.probe=null;
  if(paced) return {mode,old,fires:b.p.events.fire,hits,steady:stats(steady),draw:stats(frames),
    other:stats(rule),cold:stats(cold),pause:stats(pause),restart:stats(restart)};
  return {mode,contact,t:b.t,fires:b.p.events.fire,both:both.size,hits,shots,maxMist,history,
    rows:counts.sort((a,b)=>b[0]-a[0])[0],cold:stats(cold),pause:stats(pause),restart:stats(restart),
    other:stats(rule),draws:Object.fromEntries(names.map(n=>[n,stats(draws[n])]))};
})"""


def check():
    with preview_server(Probe) as server, browser(window_size=(1280, 800)) as c:
        c.sock.settimeout(180)
        c.call('Page.navigate', {'url': f'http://127.0.0.1:{server.server_port}/?feel=1&terrain=foundry&warAudio=0'})
        deadline = time.monotonic() + 60
        while not evaluate(c, "!!window.SA?.Battle?.debug?.B"):
            if time.monotonic() > deadline:
                raise TimeoutError('试驾未就绪')
            time.sleep(.1)
        for mode in ['open', 'near', 'dense', 'convoy']:
            # 顺序交错，首次进入场景的开销另列。每帧只执行一次规则和一次绘制。
            for old in (True, False, False, True):
                paced = evaluate(c, RUN + '(' + json.dumps(mode) + ',' + json.dumps(old) + ')')
                print(json.dumps(paced), flush=True)
            result = evaluate(c, RUN + '(' + json.dumps(mode) + ')')
            assert result['fires'] == paced['fires'] and result['hits'] == paced['hits']
            print(json.dumps(result), flush=True)
            assert result['both'] == 2 and result['fires'] > 10 and result['shots'] >= 2 and result['history'] < 13
            assert 0 < result['maxMist'] <= 8
            if mode == 'near':
                assert result['hits'] > 10
                # 同一次持续接触只续期。停喷后余火逐渐消失，不能重置成一次新起火。
                early, late, tail = result['contact']
                assert len(early) == len(late) == len(tail) == 1
                assert early[0][0] == late[0][0] == tail[0][0] and late[0][1] > tail[0][1]
            if mode == 'open':
                assert not any(result['contact'])
            if mode == 'dense':
                assert result['maxMist'] == 8 and result['rows'][0] > 10000


if __name__ == '__main__':
    check()
