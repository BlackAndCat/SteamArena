// 大锅小车压车回归。前两条走战役初始化，后两条走只读画布回放。两种部署的升级、速度和波次各自固定。
// node tools/cauldron-check.js
'use strict';
const assert = require('node:assert/strict');
const { SA } = require('./game-runtime').loadGame();
SA.go = SA.nav = SA.UI.topbar = () => {};
SA.S.reset();
SA.dev.unlockAll();
const d = SA.Battle.debug, library = SA.S.Blueprints, presets = library.presets();
const car = n => library.wingman(presets[n - 1]);
const dt = 1 / 60, eps = 1e-6;
const gap = (box, m, dir) => (dir > 0 ? m.x - box.right : box.left - m.x) - m.w / 2;

// 不手放兵，不改车，不干预僚机。静候 205 步，随后保持向右，完整观察到 27 秒。
function chase(seed, preview) {
  const gauntlet = SA.Gauntlet.plan('parade');
  const options = { terrain: 'parade', gauntlet, wingman: presets[3] };
  const p = car(1), e = gauntlet.vehicles.at(-1).vehicle;
  const track = preview && d.playback({ ...options, p, e, manual: true, seed });
  const b = preview ? track.state : d.startSeeded({ ...options, mode: 'campaign', allies: [{ vehicle: p }], enemyVehicle: e }, seed);
  b.intro = null;
  b.fireMode = 'manual';
  let m;
  const log = { seed, overlap: 0, following: 0, events: [] };
  b.onEvent = (type, event) => {
    if (type === 'mob' && event.kind === 'cauldron') log.events.push([event.id, event.action, Math.round(b.t * 60)]);
  };
  for (let i = 1; i <= 1620; i++) {
    if (preview) track.step({ right: i > 205 });
    else { b.keys.right = i > 205; d.step(dt); }
    m ||= b.mobs.find(o => o.kind === 'cauldron');
    if (!m) continue;
    const hull = b.bridge.bounds(b.p);
    const front = gap(hull, m, 1), rear = gap(hull, m, -1);
    if (m.withdraw && !log.retreat) {
      const post = b.ter.solids.find(o => o.x0 < 1000 && o.x1 > 1000);
      assert(post && m.stuck > 3 && Math.abs(m.x - m.w / 2 - post.x1) < 1);
      log.retreat = i;
    }
    if (m.dead || m.y < hull.top || m.y - m.h >= hull.bottom) continue;
    if (front <= eps) log.touch ??= i;
    if (rear > 0) { log.passed ??= i; log.liveHp ??= m.hp; }
    log.overlap = Math.max(log.overlap, Math.min(-front, -rear));
    if (Math.abs(front) < eps && m.vx > 0 && Math.abs(m.vx - b.p.vx) < eps) log.following++;
  }
  log.end = [b.p.vx, m.vx, m.hp, m.max, !!m.dead];
  if (preview) track.dispose();
  return log;
}
const rows = [20261234, 20261238, 20261233, 20261237].map((seed, i) => chase(seed, i >= 2));
console.log(JSON.stringify(rows));
for (const [i, r] of rows.entries()) {
  assert.equal(r.retreat, [838, 883, 901, 868][i]);
  assert.equal(r.touch, [1053, 982, 1114, 1169][i]);
  assert(!r.passed && r.overlap < eps, '活锅穿越 ' + r.seed);
  assert(r.following > 180 && Math.abs(r.end[0]) < eps && r.end[1] === 0);
  assert(r.end[2] > 0 && r.end[2] === r.end[3] && !r.end[4]);
  assert.deepEqual(r.events, [[i < 2 ? 11 : 10, 'spawn', [658, 695, 690, 685][i]]]);
}

// 隔离外围 AI，只控制初始车位、按键与来向。灯柱、低栏和采石沟取真实场地的高度和固体。
function lane(terrain, wing = false) {
  const b = d.startSeeded({ mode: 'friendly', terrain, mobs: [], sandboxVehicle: car(1),
    wingman: wing ? presets[3] : null, enemyVehicle: car(2) }, 20261230);
  b.intro = null;
  b.fireMode = 'manual';
  b.replayDriver = () => {};
  d.place('e', 1700);
  return b;
}
const cases = [['parade', 930, 1], ['parade', 350, -1], ['parade', 423, 1], ['parade', 600, -1],
  ['clock', 330, 1], ['clock', 740, -1], ['quarry', 288, 1], ['quarry', 960, -1]];
for (const [terrain, x, dir] of cases) for (const withdraw of [false, true]) for (const speed of [0, 198]) {
  const b = lane(terrain), s = b.p;
  d.place('p', x - dir * 163);
  const m = b.bridge.spawnMob({ kind: 'cauldron', x, spawnSide: dir > 0 ? 'right' : 'left' });
  m.withdraw = withdraw;
  s.vx = dir * speed;
  b.keys[dir > 0 ? 'right' : 'left'] = true;
  let touching = 0, rise = 0, slope = 0;
  for (let i = 0; i < 260; i++) {
    d.step(dt);
    const dist = gap(b.bridge.bounds(s), m, dir);
    assert(!m.dead && dist >= -eps, [terrain, x, dir, speed, withdraw, i, dist].join(' '));
    if (dist < eps) touching++;
    rise = Math.max(rise, b.bridge.groundAt(m.x) - m.y);
    slope = Math.max(slope, Math.abs(m.angle));
  }
  assert(touching > 10 && !b.mobStats.crush && !b.mobStats.kills);
  if (withdraw && (x === 930 || x === 350)) assert(!m.vx && !s.vx);
  if (withdraw && (x === 423 || x === 600)) assert(rise > 20);
  if (terrain === 'quarry') assert(slope > 0.1);
}

// 后车持续给油顶住前车，不能由编队分离补回驾驶已截掉的位移。
for (const dir of [-1, 1]) for (const withdraw of [false, true]) {
  const b = lane('parade', true), x = dir > 0 ? 930 : 350;
  d.place('p', x - dir * 450);
  d.place('p', x - dir * 192, 1);
  b.convoy.side = dir;
  const m = b.bridge.spawnMob({ kind: 'cauldron', x });
  m.withdraw = withdraw;
  b.keys[dir > 0 ? 'right' : 'left'] = true;
  for (let i = 0; i < 330; i++) {
    d.step(dt);
    const main = b.bridge.bounds(b.p), wing = b.bridge.bounds(b.wingman);
    assert((dir > 0 ? wing.left - main.right : main.left - wing.right) >= 9 - eps);
    assert(gap(wing, m, dir) >= -eps && !m.dead, '编队把前车挤进锅身');
  }
  assert(!b.p.vx && !b.wingman.vx && gap(b.bridge.bounds(b.wingman), m, dir) < eps);
}

// 钟楼原局第六号锅在主车后方，未撤退。旧版在 2239 步与被推行的僚机几乎同中心，随后换侧。
{
  const gauntlet = SA.Gauntlet.plan('clock');
  let contacts = 0;
  const result = SA.Battle.simulate({ terrain: 'clock', seed: 20261235, gauntlet,
    p: car(5), e: gauntlet.vehicles.at(-1).vehicle, wingman: presets[3],
    onStep(b) {
      const pot = b.mobs.find(m => m.id === 6 && m.kind === 'cauldron');
      if (!pot || pot.dead || b.wingman.dead) return;
      const h = b.bridge.bounds(b.wingman);
      if (pot.y < h.top || pot.y - pot.h >= h.bottom) return;
      const dist = gap(h, pot, -1);
      assert(dist >= -eps, '钟楼后车穿锅');
      if (dist < eps) contacts++;
    },
  });
  assert(result.completed && contacts);
}

// 锅车另一头受到本队精英推进时，能走完剩余净空，但不能越过玩家或被对手盖住。
for (const withdraw of [false, true]) {
  const gauntlet = SA.Gauntlet.plan('parade');
  const b = d.startSeeded({ mode: 'campaign', terrain: 'parade', gauntlet, allies: [{ vehicle: car(1) }],
    wingman: presets[3], enemyVehicle: car(2) }, 20261230);
  b.gauntlet.nextPack = Infinity;
  b.intro = null;
  b.fireMode = 'manual';
  d.place('p', 470);
  d.place('p', 202, 1);
  b.bridge.spawnEnemy({ ...gauntlet.vehicles[0], vehicle: car(1), spawnSide: 'right', x: 927 });
  const enemy = b.enemies[0], pot = b.bridge.spawnMob({ kind: 'cauldron', x: 698 });
  pot.withdraw = withdraw;
  b.replayDriver = s => { if (s === enemy) s.dir = -1; };
  for (let i = 0; i < 300; i++) {
    d.step(dt);
    assert(!pot.dead && gap(b.bridge.bounds(b.p), pot, 1) >= -eps, '敌车从另一头顶穿');
  }
  assert(Math.abs(gap(b.bridge.bounds(b.p), pot, 1)) < eps);
  assert(Math.abs(gap(b.bridge.bounds(enemy), pot, -1)) < eps);
}

// 边援在视野外带血回收不会报死亡或计分。这里固定刷点以独立于抽签测清理条件。
{
  const gauntlet = SA.Gauntlet.plan('parade');
  const b = d.startSeeded({ mode: 'campaign', terrain: 'parade', gauntlet, allies: [{ vehicle: car(1) }],
    wingman: presets[3], enemyVehicle: car(2) }, 20261230);
  b.gauntlet.nextPack = Infinity;
  b.intro = null;
  b.fireMode = 'manual';
  b.replayDriver = () => {};
  d.place('p', -555, 1);
  d.place('p', -250);
  const m = b.bridge.spawnMob({ kind: 'cauldron', x: 375 });
  m.edge = true;
  const events = [];
  b.onEvent = (type, e) => { if (type === 'mob' && e.id === m.id) events.push(e.action); };
  for (let i = 0; i < 600 && !m.dead; i++) d.step(dt);
  assert(m.withdraw && m.dead && m.hp === m.max && !b.mobs.includes(m));
  assert(m.x - m.w > b.cam.x + b.cam.w && !events.length && !b.mobStats.kills);
}

// 多锅取最近的可行间距。倒车、已经重叠、隔空经过、吊舱与实物击毁后的当步都要能正确脱离。
{
  const b = lane('clock'), s = b.p;
  d.place('p', 100);
  const far = b.bridge.spawnMob({ kind: 'cauldron', x: 520 });
  const near = b.bridge.spawnMob({ kind: 'cauldron', x: 280 });
  const room = dir => b.mobSystem.cauldronRoom(s, dir);
  assert.equal(room(1), gap(b.bridge.bounds(s), near, 1));
  assert.equal(room(-1), Infinity);
  const y = near.y;
  near.y = b.bridge.bounds(s).top - 1;
  assert.equal(room(1), gap(b.bridge.bounds(s), far, 1));
  near.y = y;
  near.airborne = true;
  assert.equal(room(1), gap(b.bridge.bounds(s), far, 1));
  near.airborne = false;
  near.x = s.pivX + 12;
  assert(!room(1) && room(-1) === Infinity);
  b.mobSystem.strike(near, Infinity, 'bullet', { from: s });
  assert.equal(room(1), gap(b.bridge.bounds(s), far, 1));
  assert.equal(b.mobStats.kills, 1);
}
