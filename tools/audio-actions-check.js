// 真实动作探针。测试只替换末端出声和时钟，车辆、命中、姿态及战报均由正式程序计算。
'use strict';
const assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const { loadGame } = require('./game-runtime');
let api;
const { SA, context } = loadGame({ battleView(a) { api = a; } });
SA.S.reset(); SA.go = SA.nav = SA.UI.topbar = () => {};
const { Battle } = SA, debug = Battle.debug, dt = 1/60;
const idle = () => {};
context.setInterval = () => 1; context.clearInterval = idle;
for (const name of ['war-audio', 'audio', 'audio-actions', 'battle-audio', 'mob-art', 'gauntlet-view'])
  vm.runInContext(fs.readFileSync(path.resolve('js', name + '.js'), 'utf8'), context, { filename: name });
SA.AudioLab = { battle: idle };
const heard = [], loops = new Set(), report = {};
Object.assign(SA.Audio, { load: idle, ready: () => true, prime: idle,
  play: name => heard.push(name), loop(name, key) { if (!loops.has(key)) heard.push(name); loops.add(key); },
  stop: key => loops.delete(key), stopEffects: () => loops.clear(), duck: idle, setLoop: idle, victoryMix: idle });
const rig = quad => SA.CampUI.terrainTrial('quarry', quad).trial.vehicle;
let view;
function attach(b) {
  view?.dispose();
  heard.length = 0;
  view = SA.BattleAudio.make({getB: () => b, scene: 'qual'});
  const prev = b.onEvent;
  b.onEvent = (type, d, t) => { prev?.(type, d, t); view.event(type, d); };
  return b;
}
function steps(n) { for (let i = 0; i < n; i++) { debug.step(dt); view.tick(dt); } }
function pick(prefix) { return heard.filter(name => prefix.test(name)); }
function counts(list) { const out = {}; for (const k of list) out[k] = (out[k] || 0) + 1; return out; }
// 使用正式步进，把一至两名地兵固定在同一条水平线。只采集声音，不修改模块表或首关车辆。
const vehicle = () => SA.V.fromCells('', [
  [10, 6, 'track'], [10, 8, 'track'], [8, 6, 'boiler'], [8, 8, 'cockpit'], [7, 7, 'mg_s'],
].map(p => [0, ...p, 2]));
// 交接表的映射契约。下列输入只到音频观察器，不向游戏注册未出场的兵种，也不当作实战触发统计。
{
  const b = debug.startSeeded({mode:'friendly',terrain:'flat',mobs:[],sandboxVehicle:vehicle(),enemyVehicle:vehicle()},48);
  const { routes, cues, alternatives, special } = require('./audio-orchestra/mob-sources.json');
  const expected = Object.keys(cues).filter(k => !Object.values(alternatives).includes(k)).map(k => 'mob.' + k).sort();
  const incoming = { gyro_drone:'drop', sapper_hound:'mine', mortar_cart:'mortar', steam_imp:'steamjet' };
  const saved = SA.Audio.load, warm = new Set();
  SA.Audio.load = (keys = []) => keys.forEach(k => warm.add(k));
  attach(b);
  SA.Audio.load = saved;
  assert.equal(expected.length, 54);
  assert.deepEqual([...warm].filter(k => k.startsWith('mob.')).sort(), expected);
  const x = b.p.pivX, types = Object.keys(SA.BattleMobs.types);
  assert(types.every(k => routes[k]));
  const check = (fn, key) => {
    heard.length = 0;
    fn();
    assert.deepEqual(heard, key ? ['mob.' + key] : []);
  };
  let id = 0;
  for (const [kind, row] of Object.entries(routes)) {
    const actor = {id: ++id, kind, x, y: b.cam.y + b.cam.h / 2, h: 12, vx: 1};
    const send = action => view.actions.event('mob', { ...actor, action });
    b.mobs.push(actor);
    check(() => {
      view.actions.tick([]);
      actor.x++;
      view.actions.tick([]);
    }, row.spawn);
    b.mobs.pop();
    check(() => send('prepare'), row.prepare);
    check(() => send('hit'), row.hit);
    const hit = {p:true, source:'mob', incoming:incoming[kind] || kind, damage:1, id:'armor_heavy', x};
    check(() => view.actions.event('hit', hit), row.armor);
    for (const change of [{p:false}, {damage:0}, {id:'boiler'}, {source:'blast'}])
      check(() => view.actions.event('hit', {...hit, ...change}));
    check(() => send('death'), row.death);
    b.t += 1;
  }
  check(() => view.actions.event('hit', {p:true,source:'mob',damage:1,id:'plate',x,incoming:'strafe'}), special['gyro_drone.strafe']);
  report.catalog = { keys:expected.length, routes:id, current:types.length };
}
for (const [kind, hp] of [['stop', [100]], ['exit', [1, 1]], ['line', [1]]]) {
  const b = attach(debug.startSeeded({ mode: 'friendly', terrain: 'flat', mobs: [],
    sandboxVehicle: vehicle(), enemyVehicle: vehicle() }, 48));
  b.replayDriver = b.mobSystem.step = idle;
  debug.place('p', 320);
  debug.place('e', 880);
  const [tx, y] = api.modCenter(b.e, 'body', 7, 7 + b.eShift);
  for (const [i, health] of hp.entries()) {
    const x = tx - 220 + i * 72;
    const mob = b.bridge.spawnMob({ kind: 'soldier', x, spawnSide: 'right' });
    Object.assign(mob, { x, y: y + 10, h: 24, w: 18, hp: health, armor: 0, angle: 0 });
  }
  if (kind === 'exit') b.e.dead = true;
  const x = tx - 240;
  const shot = { from: b.p, to: b.e, weaponCell: { id: 'mortar' }, weapon: { ...SA.MODULES.mortar },
    x, y, originX: x, originY: y, vx: 12000, vy: 0, g: 0, dmg: kind === 'line' ? 12 : 80, big: true };
  b.shots.push(shot);
  for (let i = 0; i < 20 && !shot.done; i++) steps(1);
  const data = report[kind] = counts(pick(/^(blast\.|shell\.mob|mob\.tin-)/));
  assert.equal(pick(/^blast\./).length, 1);
  assert.equal(data[kind === 'stop' ? 'mob.tin-hit' : 'mob.tin-break'], hp.length, JSON.stringify(data));
  assert.equal(pick(/^mob\.tin-(hit|break)$/).length, hp.length, JSON.stringify(data));
  assert.equal(data['shell.mob'], undefined);
  if (kind === 'exit') assert.equal(data['blast.exit'], 1);
  else assert.equal(data['blast.middle'], 1, JSON.stringify(data));
}
// 真实重装甲，不修改穿深或跳弹概率。逐种子查一次挡停、一次跳弹。
for (let seed = 1; seed < 180 && !(report.bounce && report.armor); seed++) {
  const target = SA.V.fromCells('', [[10,6,'track'],[10,8,'track'],[10,10,'track'],[8,6,'boiler'],
    [8,8,'cockpit'],[8,10,'armor_heavy'],[7,8,'mg_s']].map(p=>[0,...p,1]));
  const b = attach(debug.startSeeded({mode:'friendly',terrain:'flat',sandboxVehicle:vehicle(),enemyVehicle:target}, seed));
  b.replayDriver = idle;
  const [tx,y] = api.modCenter(b.e,'body',8,10+b.eShift), x=tx-36;
  const shot={from:b.p,to:b.e,weaponCell:{id:'mortar_s'},weapon:SA.MODULES.mortar_s,
    x,y,originX:x,originY:y,vx:1100,vy:0,g:0,dmg:64,big:true};
  b.shots.push(shot); steps(1);
  if (!shot.done) continue;
  assert.equal(pick(/^blast\./).length, shot.bounced ? 0 : 1);
  report[shot.bounced ? 'bounce' : 'armor'] = { seed, blasts: pick(/^blast\./) };
}
assert(report.bounce && report.armor);
for (const terrain of ['flat','quarry','parade','floe','short']) {
  const b = attach(debug.startSeeded({mode:'friendly',terrain,sandboxVehicle:rig(true),enemyVehicle:rig(false)},48));
  b.p.isAI = true; b.replayDriver = s => {s.dir = 0;};
  steps(20);
  assert.equal(pick(/^quad\./).length,0);
  b.replayDriver = s => {s.dir = s === b.p ? 1 : 0;};
  steps(300);
  report[terrain] = counts(pick(/^quad\./));
  assert(pick(/^quad\.(step|load)/).length, terrain + ' ' + JSON.stringify(report[terrain]));
  const p = b.p, n = heard.length;
  // 反例以相同实车停在空中或零动力，绕过物理推进，验证音频不会按速度发声。
  p.airDuration = 1;
  for(let i=0;i<80;i++) view.actions.tick([p]);
  p.airDuration = 0; p.driveAvailableKw = 0;
  for(let i=0;i<80;i++) view.actions.tick([p]);
  assert.equal(heard.length,n);
}
// 两名乘员、单节履带，分别等到补销或提前撤回。命令走原有交互，测实际相位顺序。
for (const cancel of [false,true]) {
  const car = SA.V.fromCells('', [[0, 8, 6, 'boiler'], [0, 6, 6, 'cockpit_pair'], [0, 10, 6, 'track'],
    [0, 7, 7, 'mg_s'], [1, 8, 6, 'mg']].map(p => [...p, 6]));
  const b = attach(debug.startSeeded({ mode: 'friendly', sandboxVehicle: car,
    enemyVehicle: SA.Camp.stage(0, 0).vehicle, terrain: 'parade', openingAim: 40 }, 124));
  b.headless = true;
  debug.damage('p', 10, 14, 'body', 9999);
  assert(Battle.requestRepair());
  steps(60);
  if (cancel) assert(Battle.requestRepair());
  steps(200);
  const out=report[cancel?'recall':'repair']=pick(/^crew\./);
  assert.deepEqual(out,['crew.out','crew.repair',cancel?'crew.recall':'crew.pin','crew.back']);
}
SA.dev.unlockAll();
const library = SA.S.Blueprints, presets = library.presets();
const ticket = SA.Gauntlet.plan('parade',0);
const convoy = attach(debug.startSeeded({mode:'campaign',terrain:'parade',gauntlet:ticket,
  allies:[{ vehicle:library.wingman(presets[4]) }],wingman:presets[3],enemyVehicle:ticket.vehicles.at(-1).vehicle},20261230));
convoy.gauntlet.nextPack = Infinity;
convoy.bridge.place(convoy.p,370);convoy.bridge.place(convoy.wingman,95);
steps(60);assert(Battle.setWingMode('rush'));steps(540);assert(Battle.setWingMode('rear'));steps(660);
report.orders = pick(/^convoy\./);
assert.deepEqual(report.orders,['convoy.order','convoy.merge','convoy.order','convoy.merge']);
// 炮弹、装药与碎片来自官方样例。逐帧核对母弹和分裂组，不把反应甲交互计作分裂。
const { readSource } = require('./mod-validate');
const source=readSource(path.resolve('modding/examples/rivetstorm'));
const session=SA.ModRuntime.mount([source]);
const request={packId:'rivetstorm',playerId:'bastion',stageId:'duel',seed:48};
const playback=session.preview(request), state=playback.state;
assert(state);
attach(state);
let packs=0, shield=0;
while (!playback.done) {
  playback.step();
  if(state.presentation.some(e=>e.type==='launch'&&e.shot.fragment)) packs++;
  shield+=state.presentation.filter(e=>e.type==='reactive').length;
}
report.mod={packs,shield,...counts(pick(/^(fragment|blast)\./))};
assert.equal(report.mod['fragment.split'],packs);
assert.equal(JSON.stringify(playback.result), JSON.stringify(session.simulate(request)));
view.dispose();playback.dispose();session.dispose();
// 临时载入和仓库反应甲回归相同的工坊装药参数。首发实际抵达且被拦，母弹分裂与反应甲严格分开。
{
  const edited=JSON.parse(source.manifest);
  edited.parts.find(p=>p.id==='repeater').stats.blastRadius=182;
  const m=SA.ModRuntime.mount([{...source,manifest:JSON.stringify(edited)}]);
  const a=m.preview(request);
  attach(a.state);
  while(!a.done && !heard.includes('blast.shield')) a.step();
  report.shield = counts(pick(/^blast\.shield/));
  assert.equal(report.shield['blast.shield'],1);
  view.dispose();a.dispose();m.dispose();
}
// 轻装与多节实车。收脚复位用半步松油门，断节后剩余脚继续独立落地。
{
  const v=SA.V.fromCells('',[[10,4,'quad'],[10,8,'quad'],[8,6,'boiler'],[7,6,'helmet'],[7,7,'mg_s']].map(p=>[0,...p,3]));
  const b=attach(debug.startSeeded({mode:'friendly',terrain:'parade',sandboxVehicle:v,enemyVehicle:rig(false)},48));
  b.p.isAI=true;
  let driving=1;
  b.replayDriver=s=>{s.dir=s===b.p?driving:0;};
  steps(100);
  while(!b.p.runningGear.step && b.t<3) steps(1);
  driving=0; steps(120);
  let damaged=false;
  SA.V.each(b.p.v,(c,r,x)=>{ if(!damaged&&c.id==='quad'){damaged=true;debug.damage('p',r,x,'body',9999);} });
  driving=1; steps(120);
  report.light=counts(pick(/^quad\./));
  assert(report.light['quad.step'] && report.light['quad.break'] && report.light['quad.reset'],JSON.stringify(report.light));
}
{
  const opts=SA.CampUI.chassisTrial('rock');
  const b=attach(debug.startSeeded({mode:'friendly',terrain:opts.terrain,sandboxVehicle:opts.trial.vehicle,enemyVehicle:rig(false)},48));
  b.p.isAI=true;b.replayDriver=s=>{if(s===b.p)s.dir=1;};
  steps(720);report.rock=counts(pick(/^quad\.rock/));
  assert.equal(report.rock['quad.rock'],1);
}
// 同一锅车实物的抵车、锅沿、碎片。兵和蜘蛛调用正式死亡与抛件，首件接触后再次回弹不补响。
{
  const b=attach(debug.startSeeded({mode:'friendly',terrain:'flat',mobs:[],sandboxVehicle:vehicle(),enemyVehicle:vehicle()},48));
  b.replayDriver=idle;
  const pieces=[], old=b.onEvent;
  b.onEvent=(type,d,t)=>{
    old(type,d,t);
    if(type==='mob' && d.action==='death') SA.GauntletView.event(d,view.actions.pieces(d,(tag,x,y,vx,vy,life,col)=>{
      if(col?.piece)pieces.push({x,col,kind:d.kind});
    }),b,{},idle);
  };
  const spawn=kind=>b.bridge.spawnMob({kind,x:630,spawnSide:'right'});
  for(const kind of ['flank_spider','soldier','cauldron']){
    const mob=spawn(kind);
    b.mobSystem.strike(mob,9999,kind==='cauldron'?'rim':kind==='soldier'?'bullet':'detonate',{from:b.p,vx:100});
    for(const p of pieces.filter(p=>p.kind===kind)) {view.actions.land(p,kind==='soldier');view.actions.land(p,false);}
  }
  const pod=spawn('paratroop_pod');
  pod.y=b.ter.at?.(pod.x) ?? 999;
  b.mobSystem.step(dt);
  report.mob=counts(pick(/^(mob|pot|spider|pod)\./));
  for(const k of ['spider-blast','spider-debris','pot-rim','pot-land','mob-water','pod-land']) assert.equal(report.mob['mob.' + k],1,k);
}
// 沿用锅车回归的夹道试位。接触前静默，连续受力不重放，退开后无补声。
{
  const b=attach(debug.startSeeded({mode:'friendly',terrain:'parade',mobs:[],
    sandboxVehicle:library.wingman(presets[0]),enemyVehicle:library.wingman(presets[1])},20261230));
  b.intro=null;b.fireMode='manual';b.replayDriver=idle;debug.place('e',1700);
  debug.place('p',767);
  const pot=b.bridge.spawnMob({kind:'cauldron',x:930,spawnSide:'right'});
  b.keys.right=true;
  assert(!pick(/^mob\.pot-touch/).length);
  steps(260);
  report.pot=counts(pick(/^mob\.pot-touch/));
  assert.equal(report.pot['mob.pot-touch'],1);
  assert(!pot.dead);
}
// 不重复起阀。一次短暂断流可续，暂停中断不补关阀。
{
  const b=attach(debug.startSeeded({mode:'friendly',terrain:'flat',sandboxVehicle:vehicle(),enemyVehicle:vehicle()},48));
  b.replayDriver=idle;
  const fire=()=>view.event('fire',{id:'flamer',p:true,x:320});
  for(const terrain of ['roof','rock','ground'])view.event('impact',{w:'flamer',p:true,x:340,terrain});
  fire();steps(6);fire();steps(6);fire();steps(15);fire();view.stop();steps(20);
  report.jet=counts(pick(/^jet\./));
  assert.equal(report.jet['jet.open'],2);
  assert.equal(report.jet['jet.flow'],2);
  assert.equal(report.jet['jet.close'],1);
  assert.equal(report.jet['jet.ground'],1);
  view.dispose();
}
// 旧试驾书签可以保留原来的碰撞与镜头，声音只按当前两场的车组和动作选取。
{
  const start = Battle.start, load = SA.Audio.load;
  Battle.start = Battle.startState;
  const versions = ['base', 'rules', 'motion', 'prev', ...Array.from({ length: 14 }, (_, n) => 'v' + (n + 2))];
  function trial(round, version) {
    const keys = new Set();
    SA.Audio.load = (names = []) => names.forEach(key => keys.add(key));
    SA.CampUI.feelTrial(round, version);
    const b = attach(debug.B);
    assert.equal(b.trial.version, version);
    view.event('fire', { p:true, id:round === 1 ? 'cannon_s' : 'cannon_heavy', x:b.p.pivX });
    view.event('contact', { x:b.p.pivX, kind:'land', speed:30, mass:5 });
    const calls = heard.slice();
    view.dispose();
    view = null;
    return { keys:[...keys].sort(), calls };
  }
  for (const round of [1, 2]) {
    const main = trial(round);
    assert(main.keys.includes('trial.track.idle') && !main.keys.includes('trial.track.roll'));
    assert(main.calls.includes(round === 1 ? 'cannon.eject' : 'ordnance.heavy'));
    assert(main.calls.includes('impact.fall'));
    for (const version of versions) assert.deepEqual(trial(round, version), main, round + '-' + version);
  }
  SA.Audio.load = load;
  Battle.start = start;
  report.trialBookmarks = versions.length * 2;
}
// 同种子真实战报逐字节比较。仅音画开启时订阅声音观察，不向规则对象写入声音状态。
for(const terrain of ['flat','parade','mine']) {
  const options={p:rig(true),e:rig(false),terrain,seed:20261231,dt};
  const baseline=JSON.stringify(Battle.simulate(options));
  let mixer;
  const actual=JSON.stringify(Battle.simulate({...options,onEvent(k,d) { mixer?.event(k,d); },
    onStep(b) { mixer ||= SA.BattleAudio.make({getB:()=>b,scene:'qual'}); mixer.tick(dt); }}));
  mixer.dispose(); assert.equal(actual,baseline);
  assert(!SA.AudioContact, '退场后未撤下监听');
  report['bytes_'+terrain]=Buffer.byteLength(actual);
}
console.log(JSON.stringify(report,null,2));
