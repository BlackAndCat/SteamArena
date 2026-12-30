// 巨塔慢车专项。直接取第 5、6 场的原车，低挡只在有余功的履带逆坡时起效。
// 运行 node tools/terrain-obstacles-check.js。离线接管油门的长途测试与正式限时对局分开。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { stages } = require('./fixed-balance');
const { SA, api, start, rig, debug, part } = lab();
const all = stages(SA), car = n => all[n - 1].st.vehicle, dt = 1 / 60;
const round = x => +x.toFixed(3);

// 陪测车留在最高平台尽头。右车始终朝左，不翻转车身，不让对撞或自动驾驶帮忙上阶。
function drive(n, dir = -1) {
  const b = start('tower', rig(false), car(n)), s = b.e;
  debug.place('p', b.bounds.left + 100);
  b.championship = true;
  b.replayDriver = a => { a.dir = a === s ? dir : 0; };
  return b;
}

// 正式出生台在倒数第二跑的坡脚。另从最低平台出发走完四跑，车尾越过最高一级才算到达。
function climb(n, full) {
  const b = drive(n), s = b.e, summit = b.ter.points[1].x;
  if (full) debug.place('e', b.bounds.right - 170);
  const from = api.frontEdge(s), rear = () => api.cellX(s, s.minCol) + SA.K.CELL;
  let atLimit, stalled = 0;
  for (let k = 1; k <= 360 * 60 && rear() > summit; k++) {
    debug.step(dt);
    assert(!b.done && !s.dead && !b.contact && !s.tip && !s.events.fire);
    assert(Number.isFinite(s.pivX + s.kw + s.vx) && s.support && !s.support.air);
    stalled = Math.abs(s.vx) < 0.01 ? stalled + 1 : 0;
    assert(stalled < 60, n + ' 号在阶上停住 ' + s.pivX);
    if (k === 90 * 60) atLimit = round(api.frontEdge(s));
  }
  assert(rear() <= summit && b.ter.at(rear()) === b.ter.points[0].y);
  if (!full) assert(atLimit < 843, '原车在限时内未上到中央平台');
  return { n, full, from, atLimit, rear: round(rear()), time: round(b.t) };
}

// 只在本局恢复原来的起步牵引上限。验证旧挡原地失速、新挡可从坡中静止重启，炸掉锅炉后由坡向重力带回坡脚。
function restart(n) {
  const old = drive(n);
  old.ter.def.stairs.crawl = 0.4;
  debug.step(20);
  assert(old.e.dir < 0 && old.e.vx === 0 && old.e.driveAvailableKw > 0);
  const b = drive(n), s = b.e;
  debug.place('e', old.e.pivX);
  debug.step(5);
  assert(s.pivX < old.e.pivX - 20 && s.kw > 0 && s.vx < 0);
  const boiler = part('e', 'boiler_s');
  debug.damage('e', boiler.r, boiler.c, boiler.layer, 10000);
  const stop = s.pivX;
  // 只量断汽后一秒，避免后续失能投降暂停物理步。
  debug.step(1);
  assert(!b.done && !s.dead && !s.tip && s.dir < 0 && s.driveAvailableKw === 0);
  assert(s.kw > 0 && s.vx > 0 && s.pivX > stop + 5);
}

// 右车在同一段陡阶上朝下倒车。两种传动配置下比较逐帧实车位移，核对低挡不会改变下坡速度。
function descend(n, normal) {
  const b = drive(n, 1), s = b.e, path = [];
  if (normal) b.ter.def.stairs.crawl = 0.4;
  debug.place('e', 1060);
  for (let i = 0; i < 16 * 60; i++) { debug.step(dt); path.push(s.pivX); }
  assert(s.pivX > 1300 && !b.contact);
  return path;
}

for (const n of [5, 6]) {
  restart(n);
  assert.deepEqual(descend(n, false), descend(n, true));
  for (const full of [false, true]) console.log(climb(n, full));
}

// 两个曾经全场零发的种子分别从高侧和低侧开局。照常判定射程、散布、战损与结算，不限定胜负。
for (const [p, e, seed] of [[5, 6, 49], [6, 5, 50]]) {
  let first;
  const r = SA.Battle.simulate({ terrain: 'tower', seed, p: car(p), e: car(e),
    pStyle: 'wander', eStyle: 'wander', pAim: 0.8, eAim: 0.8, dt,
    onStep(b) { if (!first && (p === 5 ? b.p : b.e).events.fire) first = round(b.t); } });
  assert(first && r.events.p.fire && r.events.e.fire && r.winner !== 'open');
  console.log({ p, e, seed, first, fire: [r.events.p.fire, r.events.e.fire], time: round(r.t) });
}
