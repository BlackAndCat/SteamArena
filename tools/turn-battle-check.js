// 掉头回归只搭建内存战局。按键请求、装填、车体碰撞、轮足支撑和在途弹都走正式固定步。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
let api;
const { SA } = loadGame({ battleView(hooks) { api = hooks; } });
SA.nav = SA.go = SA.UI.topbar = () => {};
SA.S.reset();
SA.dev.unlockAll();
const debug = SA.Battle.debug, dt = 1 / 60;
const catalog = SA.S.Blueprints, presets = catalog.presets();
const car = n => catalog.wingman(presets[n - 1]);
const close = (a, b) => assert(Math.abs(a - b) < 1e-6, a + ' ≠ ' + b);
const build = cells => SA.V.fromCells('', cells.map(([r, c, id, mt = 1]) => [0, r, c, id, mt]));

// 陪测车默认驻车。需要检查追踪时再交还电脑，主车始终由正式人类输入通道接管。
function start(n, { terrain = 'flat', x = 850, enemyX = 2100, mobs = false } = {}) {
  const vehicle = typeof n === 'number' ? car(n) : n;
  assert(SA.V.stats(vehicle).canDeploy);
  const enemy = car(2);
  const opts = { mode: 'friendly', terrain, sandboxVehicle: vehicle, enemyVehicle: enemy };
  if (mobs || enemyX < x) {
    opts.mobs = [];
    opts.enemies = [{ vehicle: enemy, spawnSide: enemyX < x ? 'left' : 'right' }];
  }
  const b = debug.startSeeded(opts, 32);
  b.replayDriver = () => {};
  debug.place('p', x);
  debug.place('e', enemyX);
  return b;
}

function tick(count = 1) {
  for (let i = 0; i < count; i++) api.step(dt);
}

// 同一个输入周期只消费一次。每步检查真实朝向、进度、停火和实际结束时间。
function turn(b, inspect) {
  const s = b.p, from = s.facing;
  assert(api.canTurn() && debug.requestTurn() && !api.requestTurn() && !debug.canTurn());
  assert.equal(s.turn, null);
  assert.equal(s.facing, from);
  tick();
  const action = s.turn;
  assert(action && action.fromFacing === from && action.targetFacing === -from);
  assert(action.duration >= 0.65 && action.duration <= 2.4);
  let frames = 1;
  while (s.turn) {
    assert(++frames <= 146 && !api.requestTurn());
    close(action.elapsed, (frames - 1) * dt);
    close(action.progress, action.elapsed / action.duration);
    assert.equal(s.facing, action.progress < 0.5 ? from : -from);
    assert(!s.dir && !s.fireHeld && !s.release && !s.focus);
    inspect?.(s);
    tick();
  }
  assert.equal(action.progress, 1);
  assert.equal(s.facing, -from);
  assert.equal(frames, Math.ceil(action.duration / dt));
  return action.duration;
}

// 画面尚未创建、开场、教学、投降、失驱和非真人驾驶都不能积压一次待执行的转身。
assert(!debug.canTurn() && !api.requestTurn());
{
  const b = start(2);
  for (const key of ['done', 'ending', 'watching', 'frozen', 'intro', 'opening', 'pcLesson', 'gunLesson']) {
    b[key] = true;
    assert(!api.requestTurn(), key);
    b[key] = false;
  }
  b.p.isAI = true;
  assert(!api.requestTurn());
  b.p.isAI = false;
  assert(api.requestTurn());
  tick(5);
  const elapsed = b.p.turn.elapsed;
  for (const phase of ['raising', 'asked']) {
    b.surrender = phase;
    tick(30);
    assert.equal(b.p.turn.elapsed, elapsed);
    assert(!api.requestTurn());
  }
  b.surrender = 'refused';
  tick(100);
  assert.equal(b.p.facing, -1);
  assert(!b.p.turn && api.canTurn());
}

// 拆光动力、打断履带或打掉座舱后，旧请求作废；只损坏外甲仍按新外沿原地掉头。
for (const [id, frames] of [['boiler', 0], ['track', 8], ['helmet', 8], ['armor_heavy', 0]]) {
  const b = start(2), s = b.p;
  if (id !== 'armor_heavy') { assert(api.requestTurn()); tick(frames); }
  let hit;
  SA.V.each(s.v, (cell, r, c, layer) => { if (cell.id === id) hit = [r, c, layer]; });
  debug.damage('p', ...hit, 10000);
  tick();
  if (id === 'armor_heavy') {
    const x = s.pivX;
    turn(b, p => close(p.pivX, x));
  } else assert(!api.canTurn() && !s.turn && s.facing === 1);
}

// 两次完整掉头。车身中心、链节相位、承重总量和每只承重脚的位置均不能因网格镜像产生跳变。
const durations = {};
let supports = 0;
for (const n of [1, 2, 5, 8]) {
  for (const [terrain, x] of [['flat', 850], ['quarry', 700], ['tower', 850], ['short', 554]]) {
    const b = start(n, { terrain, x, enemyX: 1500 }), s = b.p;
    const initial = s.x, layout = JSON.stringify(SA.V.layout(s.v));
    for (let i = 0; i < 2; i++) durations[n] = turn(b, p => {
      close(p.pivX, x);
      close(p.anim.phase, 0);
      if (terrain === 'flat') return;
      const h = p.support;
      assert(h && !h.air && h.coverage > 0);
      let load = h.brace?.load || 0;
      for (const foot of h.points) if (foot.load) {
        assert(!foot.air && !foot.swing);
        close(foot.y, b.ter.at(foot.x));
        load += foot.load;
        supports++;
      }
      close(load, 1);
    });
    close(s.x, initial);
    assert.equal(s.facing, 1);
    assert.equal(JSON.stringify(SA.V.layout(s.v)), layout);
  }
}
assert(durations[1] < durations[2] && durations[2] < durations[8]);

// 已经开始的转身遇到一笔未积分的角冲量。与静止车同一物理步对照，由真实支撑判定是否回稳。
function impulseAtHalfway(quad, stationarySteps) {
  const vehicle = SA.CampUI.terrainTrial('quarry', quad).trial.vehicle;
  const battle = start(vehicle);
  const pilot = battle.p;
  let steps = stationarySteps;
  if (stationarySteps === undefined) {
    assert.ok(api.requestTurn());
    steps = 0;
    do {
      tick();
      steps++;
      assert.ok(pilot.turn && steps < 100);
    } while (pilot.turn.elapsed + dt < pilot.turn.duration / 2);
  } else tick(steps);
  pilot.tipV = 0.025;
  assert.ok(!api.requestTurn());
  tick();
  const posture = { tip: pilot.tip, velocity: pilot.tipV };
  assert.equal(pilot.facing, 1);
  tick();
  return { posture, steps, facing: pilot.facing, active: !!pilot.turn };
}

for (const quad of [false, true]) {
  const turning = impulseAtHalfway(quad);
  const still = impulseAtHalfway(quad, turning.steps);
  assert.deepEqual(turning.posture, still.posture);
  // 同一冲量在这台四足上能造成真实抬升，在履带上则被悬挂吸收。
  assert.equal(still.posture.tip > 0, quad);
  assert.equal(turning.active, !quad);
  assert.equal(turning.facing, quad ? 1 : -1);
}

// 驾驶资格、支撑和锚定始终优先。持续受力不能把一次等待续成无限制动。
for (const reason of ['anchor', 'air', 'disabled', 'repeat', 'computer']) {
  const battle = start(2);
  const pilot = battle.p;
  assert.ok(api.requestTurn());
  tick(4);
  if (reason === 'anchor') pilot.anchorUntil = battle.t + 1;
  if (reason === 'air') pilot.airDuration = 0.1;
  if (reason === 'disabled') pilot.speed = 0;
  if (reason === 'computer') pilot.isAI = true;
  if (reason === 'repeat') {
    pilot.tipV = 0.01;
    tick();
    assert.ok(pilot.turn);
  }
  pilot.tipV = 0.01;
  tick();
  assert.ok(!pilot.turn && pilot.facing === 1, reason);
}

// 保持高速行驶时请求制动。中点不能把整幅画布的偏移记入里程，转后按住左右仍按屏幕方向行驶。
for (const n of [1, 2]) {
  const b = start(n), s = b.p;
  b.keys.right = true;
  tick(120);
  const speed = s.vx;
  assert(speed > 80);
  let lastX = s.pivX, lastDistance = s.anim.drive.distance;
  b.keys.fire = true;
  b.aimScreen = [960, 500];
  turn(b, p => {
    assert(p.vx >= 0 && p.vx < speed && !p.events.fire);
    assert(Math.abs(p.pivX - lastX) < 4 && Math.abs(p.anim.drive.distance - lastDistance) < 4);
    lastX = p.pivX;
    lastDistance = p.anim.drive.distance;
  });
  b.keys.fire = false;
  b.fireMode = 'hold';
  tick(80);
  assert(s.vx > 0);
  b.keys.right = false;
  b.keys.left = true;
  tick(240);
  assert(s.vx < 0);
}

// 耳轴和炮口与装配方向同步翻转。预览首段、可用射界、实弹发射方向均取同一个世界朝向。
{
  const b = start(5), s = b.p;
  const old = s.weapons.map(w => api.muzzle(s, w, 0));
  turn(b);
  for (const [i, w] of s.weapons.entries()) {
    const [x, y] = api.muzzle(s, w, 0), dir = s.facing * SA.V.facingOf(w.cell);
    close(x + old[i][0], 2 * s.pivX);
    close(y, old[i][1]);
    const trace = debug.trace('p', i, x + dir * 390, y);
    assert(trace.aim.reach && !trace.aim.behind && !trace.aim.over);
    assert(api.aimAngle(s, w, x - dir * 390, y).behind);
    const shot = api.launch(s, w, trace.aim.a, 0);
    assert((trace.pts[0][0] - shot.x) * dir > 0 && shot.vx * dir > 0);
  }
}

// 普通对战里前炮不能自动朝反侧空射，倒装枪能命中右车；电脑继续跟踪镜像后的真实占格。
for (const n of [2, 5]) {
  const b = start(n, { enemyX: 1345 });
  turn(b);
  b.fireMode = 'all';
  tick(220);
  if (n === 2) assert.equal(b.p.events.fire, 0);
  else assert(b.p.events.hit > 0 && b.p.dealt > 0);
  delete b.replayDriver;
  tick(310);
  assert(b.e.events.hit > 0 && b.e.dealt > 0);
}

// 突围背后的步兵由转后的正装炮消灭。已出膛的高抛弹仍飞向原车，伤害归原发射方。
{
  const b = start(2, { mobs: true });
  turn(b);
  const soldier = b.bridge.spawnMob({ kind: 'soldier', x: 475, spawnSide: 'left' });
  b.fireMode = 'all';
  tick(200);
  assert(soldier.dead && b.mobStats.byGroup.cannon === 1 && !b.mobStats.rear);
}
{
  const b = start(4, { enemyX: 1450 });
  b.fireMode = 'auto';
  for (let i = 0; i < 240 && !b.shots.length; i++) tick();
  const shot = b.shots[0];
  b.fireMode = 'hold';
  turn(b);
  assert(!shot.done && shot.vx > 0 && shot.from === b.p && shot.to === b.e);
  tick(180);
  assert(shot.done && b.p.events.hit === 1 && b.p.dealt > 0 && !b.e.dealt);
}

// 延迟排炮在平地预算、在坡地逐发出膛。两者都只保留已经离开炮口的实弹，不退还装填周期。
for (const id of ['rocket_rack', 'siege_cannon']) for (const terrain of ['flat', 'quarry']) {
  const v = build([[10, 4, 'track'], [10, 6, 'track'], [10, 8, 'track'], [10, 10, 'track'],
    [8, 4, 'boiler'], [7, 4, 'helmet'], [8, 9, id]]);
  const b = start(v, { terrain, enemyX: 1450 }), s = b.p, w = s.weapons[0];
  if (id === 'rocket_rack') {
    b.fireMode = 'auto';
    for (let i = 0; i < 240 && !b.shots.length; i++) tick();
    assert.equal(b.shots.length, 4);
  } else {
    b.aimScreen = [850, 450];
    b.keys.tap = true;
    tick(8);
    assert(w.cell.prime?.elapsed > 0);
  }
  const shot = b.shots[0], timer = s.timers[w.key];
  b.fireMode = 'manual';
  turn(b);
  if (shot) {
    assert.equal(s.events.fire, 1);
    assert(shot.direction > 0 && s.timers[w.key] < timer && s.timers[w.key] > 0);
  } else assert(!w.cell.prime && !s.events.fire);
}

// 同一台前铲车转向后从左右接敌。正面撞击能用铲刃，背面没有铲伤和额外的碾压倍率。
const bucket = build([[7, 6, 'helmet'], [7, 7, 'plate'], [7, 8, 'mg_s'], [8, 6, 'boiler_s', 2],
  [8, 7, 'tank_s'], [8, 8, 'cannon_s'], [9, 7, 'plate'], [10, 6, 'track'], [10, 8, 'bucket']]);
for (const dir of [-1, 1]) {
  const b = start(bucket, { enemyX: 850 + dir * 390 });
  turn(b);
  b.keys[dir < 0 ? 'left' : 'right'] = true;
  for (let i = 0; i < 400 && !b.contact; i++) tick();
  tick(8);
  assert.equal(b.p.events.ram, dir < 0 ? 1 : 0);
  assert(dir < 0 ? b.p.dealt > 0 : b.p.taken > 0 && !b.p.dealt);
  const crowd = start(bucket, { mobs: true });
  turn(crowd);
  const box = crowd.bridge.bounds(crowd.p);
  crowd.bridge.spawnMob({ kind: 'soldier', x: dir < 0 ? box.left - 9 : box.right + 9, spawnSide: dir < 0 ? 'left' : 'right' });
  // 固定贴身相对速度，隔离底盘质量和铲刃倍率。
  for (let i = 0; i < 15; i++) { crowd.p.vx = dir * 34; tick(); }
  assert.equal(crowd.mobStats.crush, dir < 0 ? 1 : 0);
}

console.log(JSON.stringify({ durations, supports, contact: true, fire: true, motion: true }));
