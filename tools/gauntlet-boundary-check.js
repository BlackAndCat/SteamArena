// 突围对抗用例。用正式建场和规则步进，只有摆车、指定危机时间和双方同帧失能属于测试布置。
// node tools/gauntlet-boundary-check.js
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
let api, report;
const { SA } = loadGame({ battleView(hooks) {
  api = hooks;
  return { emit() {}, gameSpeed: () => 1, teardown() {}, presentResult(r) { report = r; } };
} });
const { S, V, Battle } = SA;
SA.go = SA.nav = SA.UI.topbar = () => {};
S.reset();
SA.dev.unlockAll();
const presets = S.Blueprints.presets(), car = n => S.Blueprints.wingman(presets[n - 1]);
function field(id, main = 4, wing = 0) {
  report = null;
  const gauntlet = SA.Gauntlet.plan(id);
  return Battle.debug.startSeeded({ mode: 'campaign', terrain: id, allies: [{ vehicle: car(main) }],
    enemyVehicle: car(2), wingman: wing ? presets[wing - 1] : null, gauntlet }, 48);
}
const step = () => api.step(1 / 60);

// 静场最后的来车预告仍可能画到我方全灭的定格帧。限制查询时间，旧版从负无穷找路会一直循环。
{
  const b = field('clock');
  b.gauntlet.quiet = true;
  b.gauntlet.quietUntil = b.t + 0.2;
  assert(SA.Gauntlet.approach(b));
  api.kill(b.p, '测试主车失能');
  const site = require('node:vm').runInNewContext('approach(b)', { approach: SA.Gauntlet.approach, b }, { timeout: 500 });
  assert.equal(site, null);
}

// 首幕的敌车只供预览。即使把它摆到炮口正前方，中心线、扇面和实弹都必须穿过空位并落地。
{
  const b = field('parade');
  b.mobs.length = 0;
  b.bridge.place(b.e, b.p.pivX + 512);
  const i = b.p.weapons.findIndex(w => w.m.indirect), w = b.p.weapons[i];
  assert(w && b.e.reserve && !b.enemies.length);
  const x = b.p.pivX + 500, y = b.bridge.groundAt(x) - 55;
  const trace = Battle.debug.trace('p', i, x, y);
  assert(!trace.hit && trace.blocked === 'hill', '预瞄击中了还没入场的车');
  assert.equal(api.projectileTargets(b.p, b.e, w.m).length, 0);
  const shot = api.launch(b.p, w, trace.aim.a, 0);
  Object.assign(shot, { delay: 0, to: null, targets: [], dmg: w.m.dmg, big: true });
  b.shots.push(shot);
  b.replayDriver = () => {};
  for (let n = 0; n < 600 && !shot.done; n++) step();
  assert(shot.done && !shot.to && Math.hypot(shot.x - trace.end[0], shot.y - trace.end[1]) < 1e-5);
}

// 同一帧双方最后一辆主车失能是平局，僚机存活不改判。另验压轴车先死时剩余敌车仍可受击。
for (const simultaneous of [true, false]) {
  const b = field('parade', 5, 4);
  const boss = b.bridge.spawnEnemy({ vehicle: car(2), x: b.p.pivX + 760, boss: true });
  const other = b.bridge.spawnEnemy({ vehicle: car(2), x: b.p.pivX + 410 });
  b.gauntlet.pending = false;
  api.kill(boss, '测试压轴失能');
  step();
  assert(!b.ending && b.enemies.includes(other) && !other.dead);
  assert(api.projectileTargets(b.wingman, boss, b.wingman.weapons[0].m).includes(other));
  if (simultaneous) api.kill(other, '测试对手失能');
  api.kill(b.p, '测试主车失能');
  step();
  assert(b.ending && !b.wingman.dead && !b.wingman.vx && !b.wingman.fireHeld);
  Battle.skipResult();
  assert(report && !report.win && report.draw === simultaneous);
}

// 矿井原签两车同时摆入。断履带的双锤车只有自己贴身时仍能攻击，不能因先锋接触而推迟失能判定。
for (const near of ['front', 'neither', 'hammer']) {
  const b = field('pithead'), [first, second] = b.gauntlet.ticket.vehicles;
  const front = b.bridge.spawnEnemy({ ...first, x: b.p.pivX + 250 });
  const hammer = b.bridge.spawnEnemy({ ...second, x: b.p.pivX + 750, boss: true });
  const close = near === 'hammer' ? hammer : front;
  if (close === hammer) b.bridge.place(front, b.p.pivX + 750);
  b.bridge.place(close, close.pivX + b.bridge.bounds(b.p).right - b.bridge.bounds(close).left + (near === 'neither' ? 80 : 0));
  b.bridge.damage(hammer, { r: 10, c: hammer.reportShift + 6, layer: 'body' }, 100000);
  assert(!hammer.speed && !hammer.weapons.length && hammer.pistons.length === 2);
  step();
  const touching = b.contactPairs.filter(pair => pair.contact);
  assert(near === 'neither' ? !touching.length : touching.length === 1 && touching[0].enemy === close);
  assert.equal(hammer.flagTime, close === hammer ? 0 : 1 / 60, near + ' 锤车失能判断与实际接触不符');
  if (close === hammer) continue;
  for (let i = 1; i < 120; i++) step();
  assert(!hammer.surrendered && !hammer.dead);
  step();
  assert(hammer.surrendered && hammer.dead && !front.dead);
}

// 先让压轴退场，再让不同车长的夹击车挨打。受击效果和战报都要回到实际那辆车的原图格。
{
  const b = field('parade', 8, 4), hit = [];
  b.mobs.length = 0;
  const boss = b.bridge.spawnEnemy({ vehicle: car(2), x: b.p.pivX + 830, boss: true });
  const other = b.bridge.spawnEnemy({ vehicle: car(5), x: b.p.pivX + 435 });
  api.kill(boss, '测试压轴先退出');
  b.onEvent = (kind, data) => { if (kind === 'hit') hit.push(data); };
  const w = other.weapons[0];
  b.bridge.damage(other, { layer: w.layer, r: w.r, c: w.c, source: 'terrain' }, 1);
  assert.equal(hit[0].unit, other.unitId);
  b.fireMode = 'all';
  for (let n = 0; n < 600 && !other.dead && !b.dealtParts.size; n++) step();
  assert(b.dealtParts.size && hit.some(d => d.attackerP && d.unit === other.unitId));
  assert(Battle.retreat());
  for (let n = 0; n < 180 && !b.ending; n++) step();
  Battle.skipResult();
  assert(report.dealtParts.length > 0);
  assert.equal(new Set(report.enemyGuns.map(g => g.unit)).size, 2);
  for (const p of [...report.dealtParts, ...report.enemyGuns]) {
    assert.equal(report.enemyVehicles[p.unit].vehicle[p.layer][p.r][p.c].id, p.id);
  }
}

// 真人可顶着追击反向驾驶。读方向、热量或实物淹没，不能用镜头前沿冒充伤害或强夺油门。
for (const id of ['retort', 'channel']) {
  const b = field(id, 5);
  b.keys.left = true;
  b.fireMode = 'hold';
  b.t = 46;
  b.bridge.place(b.p, b.bounds.left + 175);
  const heat = b.p.heat;
  for (let i = 0; i < 15 && !b.ending; i++) step();
  assert(b.p.dir === -1 && b.gauntlet.front > b.p.pivX);
  if (id === 'retort') assert(b.p.heat > heat + b.p.heatCapacity);
  else {
    let wet = 0;
    V.each(b.p.v, cell => { if (cell.quench > 0) wet++; });
    assert(wet || b.p.submerged, '锅炉淹水没有短停');
  }
}
console.log(JSON.stringify({ reserve: true, doubleKO: true, playerLoss: true, reverse: ['retort', 'channel'] }));
