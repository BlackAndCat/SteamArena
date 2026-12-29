// 七种地表等长直道。两侧互换实际车辆和朝向，按实车承重点进段，不以车心代替前脚。
// 运行 node tools/terrain-surface-check.js。浏览器可用 ?feel=1&terrain=lane-ice 复现。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { median, vehicle } = require('./terrain-support-check');
const mid = 640, dt = 1 / 60;
const materials = ['dirt', 'grass', 'mud', 'stone', 'snow', 'ice', 'marsh'];

// 同一侧每个种子改变少许助跑距离，使接缝上的脚步相位不同。整车驶入后才松手或反向。
function stop(env, id, quad, dir, seed, reverse) {
  const { start, debug, rig, g } = env, v = rig(quad), spare = rig(false);
  const b = start('lane-' + id, dir > 0 ? v : spare, dir > 0 ? spare : v, seed);
  const car = dir > 0 ? b.p : b.e, edge = mid - dir * 16 * g;
  debug.place(car.side, edge - dir * (260 + 3 * (seed - 41)));
  let release, entry, speed, distance, slip = 0;
  b.replayDriver = s => { if (s === car) s.dir = release == null ? dir : reverse ? -dir : 0; };
  for (let frame = 0; frame < 810; frame++) {
    debug.step(dt);
    assert(!car.dead && car.support?.points.some(p => p.load), '正常进段失去承重 ' + id);
    const velocity = car.vx * dir;
    if (entry == null && car.support.points.some(p => p.load && dir * (p.x - edge) >= 0)) entry = velocity;
    if (release == null && dir * (car.pivX - edge) >= 80) {
      assert(car.support.points.every(p => !p.load || p.material === id), '有承重脚留在助跑段');
      release = car.pivX; speed = velocity;
    }
    if (release == null) continue;
    slip = Math.max(slip, car.roadSlip * dir);
    if (velocity === 0 && distance == null) distance = (car.pivX - release) * dir;
    if (velocity < 0) assert(reverse && distance > 0, '未停稳就突然反向');
    if (distance != null && (!reverse || velocity < -30)) {
      assert(distance > 0 && entry > 0 && speed > 0);
      if (id === 'ice') assert(slip > 0);
      if (id === 'dirt' || id === 'stone') assert.equal(slip, 0);
      return { entry, speed, distance };
    }
  }
  assert.fail('车辆未在直道内完成制动 ' + [id, dir, seed]);
}

// 统一从材质中段静止给油，含真实蓄汽时间。另测给油六秒后的速度，分开起步和持续拖拽。
function pull(env, id, quad, dir, seed, look) {
  const { start, debug, rig, SA } = env, v = rig(quad), spare = rig(false);
  if (look) SA.V.each(v, c => { if (c.id === (quad ? 'quad' : 'track')) c.look = look; });
  const b = start('lane-' + id, dir > 0 ? v : spare, dir > 0 ? spare : v, seed);
  const s = dir > 0 ? b.p : b.e;
  debug.place(s.side, mid - dir * 360);
  b.replayDriver = a => { if (a === s) a.dir = dir; };
  let at;
  for (let i = 1; i <= 360; i++) {
    debug.step(dt);
    if (at == null && dir * s.vx >= 60) at = i * dt;
  }
  assert(at && !s.dead && s.support?.points.some(p => p.load));
  return { at, top: s.vx * dir };
}

// 追撞车始终在干土上达到相同速度。被撞车第一只脚距材质边界尚有余量，接触后追撞车立即反向。
function impact(env, id, quad, dir, seed) {
  const { start, debug, rig, g } = env, a = rig(false), d = rig(quad);
  const b = start('lane-' + id, dir > 0 ? a : d, dir > 0 ? d : a, seed);
  const attacker = dir > 0 ? b.p : b.e, defender = dir > 0 ? b.e : b.p, edge = mid - dir * 16 * g;
  debug.place(attacker.side, edge - dir * (330 + seed - 41));
  debug.place(defender.side, edge + dir * 48);
  let initial, x;
  b.replayDriver = z => { if (z === attacker) z.dir = x == null ? dir : -dir; };
  for (let frame = 0; frame < 600; frame++) {
    debug.step(dt);
    if (x == null && defender.vx * dir > 0.01) { x = defender.pivX; initial = defender.vx * dir; }
    if (x != null && !defender.vx) {
      assert(!defender.dead && dir * (defender.pivX - x) > 0);
      return { initial, drift: dir * (defender.pivX - x) };
    }
  }
  assert.fail('没有形成有效追撞 ' + id);
}

// 前后脚分别压在泥地和石板上。承重比例应来自真实脚位，悬空脚不计入，经过接缝后俯仰回正。
function joint({ start, rig, debug, SA }, quad, dir) {
  const spec = SA.Terrain.create('lane-dirt', mid, 648).def;
  spec.materials = [[8, 24, dir > 0 ? 'mud' : 'stone'], [24, 40, dir > 0 ? 'stone' : 'mud']];
  const v = rig(quad), spare = rig(false);
  const b = start(spec, dir > 0 ? v : spare, dir > 0 ? spare : v), s = dir > 0 ? b.p : b.e;
  debug.place(s.side, mid - dir * 160);
  b.replayDriver = z => { if (z === s) z.dir = dir; };
  let mixed = 0, angle = 0;
  for (let i = 0; i < 600 && dir * (s.pivX - mid) < 160; i++) {
    debug.step(dt);
    const h = s.support;
    const mud = h.points.reduce((n, p) => n + (p.material === 'mud' ? p.load : 0), 0);
    if (mud > 1e-6 && mud < 1 - 1e-6) {
      mixed++;
      assert(Math.abs(h.road.grip - (0.51 * mud + 1.08 * (1 - mud)) * h.coverage) < 1e-5);
      assert(Math.abs(h.road.roll - (3.8 * mud + 0.85 * (1 - mud))) < 1e-5);
      angle = Math.max(angle, -dir * s.kw);
    }
  }
  assert(mixed > 0 && angle > 0.003 && Math.abs(s.kw) < 0.001, '没有按软硬交界改变和恢复俯仰');
}

// 现有泥速保底不应在冰上生效。用同一辆特殊底盘的干土速度比较，避免混入变体自身的速度加成。
function bonus(env, quad) {
  const look = quad ? 'pedrail' : 'screw', keep = quad ? 0.9 : 1;
  const run = id => pull(env, id, quad, 1, 48, look);
  const dirt = run('dirt'), mud = run('mud'), ice = run('ice');
  assert(mud.top + 0.01 >= keep * dirt.top && mud.at < ice.at && mud.at <= dirt.at / keep + dt);
}

// 同一辆带水箱的重车原地开炮，趁装填给油再松手。开火时的热、水、散布与装填逐帧对照干土。
// 在带痕迹的副本里反复绘制，回放状态应与完全不绘制的一局一致。
function shot(env, id, paint) {
  const { SA, start, debug, rig, part } = env;
  const b = start('lane-' + id, vehicle(env, false, true), rig(true)), s = b.p;
  debug.place('p', mid - 200);
  debug.place('e', mid + 200);
  const aim = part('e', 'boiler').xy, gun = s.weapons.find(w => w.cell.id === 'cannon_heavy');
  const fx = paint && SA.TerrainArt.roadTraces(b.ter), ctx = { save() {}, restore() {}, fillRect() {} };
  const loading = [], impacts = [];
  let fire, braking = false;
  b.replaySeat = s;
  b.replayDriver = z => {
    if (z !== s) return;
    z.sel = gun.cell.id; b.aim = aim;
    z.fireHeld = b.t > 1 && !fire;
    z.dir = fire && loading.length < 120 ? 1 : 0;
  };
  b.onEvent = (type, e) => { if (type === 'impact') impacts.push([b.t, e.id, e.x, e.y, e.damage]); };
  for (let frame = 0; frame < 600 && loading.length < 180; frame++) {
    debug.step(dt);
    if (fx) {
      fx.step([s], b.t);
      fx.draw(ctx, b.t); fx.rims(ctx, [s]);
    }
    if (s.events.fire && !fire) fire = [b.t, s.heat, s.water, s.cool, gun.m.spread, s.reloadTotals[gun.key]];
    if (fire) loading.push(s.timers[gun.key]);
    if (loading.length > 120 && s.roadBrake) braking = true;
  }
  assert(braking && loading.length === 180 && impacts.length && s.events.fire === 1);
  return { fire, loading, impacts, x: s.pivX, water: s.water, heat: s.heat };
}

// 只开一炮，不给油。对照同车同炮的最大后退、制动时间和实际滑动量。
function recoil(env, id, quad) {
  const { start, debug, rig, part } = env;
  const b = start('lane-' + id, vehicle(env, quad, true), rig(true)), s = b.p;
  debug.place('p', 440); debug.place('e', 840);
  const aim = part('e', 'boiler').xy;
  b.replaySeat = s;
  b.replayDriver = z => {
    if (z !== s) return;
    z.sel = 'cannon_heavy'; b.aim = aim;
    z.fireHeld = b.t > 1 && !s.events.fire; z.dir = 0;
  };
  let min = 440, last = 0, fire = 0, slip = 0;
  for (let i = 0; i < 650; i++) {
    debug.step(dt);
    if (!s.events.fire) continue;
    if (!fire) fire = b.t;
    min = Math.min(min, s.pivX);
    if (Math.abs(s.vx) > 0.1) last = b.t;
    slip = Math.max(slip, Math.abs(s.roadSlip));
  }
  assert(s.events.fire === 1 && Math.abs(s.vx) < 0.1);
  return { distance: 440 - min, braking: last - fire, slip };
}

function checkFire(env) {
  for (const quad of [false, true]) {
    const dirt = recoil(env, 'dirt', quad), ice = recoil(env, 'ice', quad);
    assert(ice.distance > 2 * dirt.distance && ice.braking > 2 * dirt.braking && ice.slip > 3 && !dirt.slip);
  }
  const control = shot(env, 'dirt', false);
  for (const id of materials) {
    const base = shot(env, id, false);
    assert.deepEqual(shot(env, id, true), base, '绘制痕迹影响了战斗 ' + id);
    assert.deepEqual(base.fire, control.fire, '地表改变了原地开炮条件 ' + id);
    assert.deepEqual(base.loading, control.loading, '打滑改变了装填 ' + id);
  }
}

// 不同材质拼到同一对外坡，先从沟底起步，接着在坡口反向。接缝两侧的地高仍由原折点决定。
function slopes(env, quad, heavy, dir) {
  const { SA, start, debug, rig, g } = env;
  const spec = SA.Terrain.quarry();
  spec.materials = [[14, 19, 'snow'], [19, 21, 'ice'], [21, 22, 'stone'], [22, 23, 'mud'],
    [23, 25, 'grass'], [25, 26, 'marsh'], [26, 27, 'stone'], [27, 29, 'ice'], [29, 34, 'snow']];
  const v = vehicle(env, quad, heavy), spare = rig(false);
  const b = start(spec, dir > 0 ? v : spare, dir > 0 ? spare : v), s = dir > 0 ? b.p : b.e;
  debug.place(s.side, mid);
  let back = false, slide = 0;
  const distance = () => dir * (s.pivX - mid);
  b.replayDriver = z => { if (z === s) z.dir = back ? -dir : dir; };
  for (let i = 0; i < 2400 && !b.done; i++) {
    if (!back && distance() >= 4 * g) back = true;
    debug.step(dt);
    assert(s.support?.points.some(p => p.load), '滑移换向中失去所有支撑');
    for (const p of s.support.points) if (p.load) {
      assert(!p.air && !p.swing && Math.abs(b.ter.at(p.x) - p.y) < 0.01, '接缝承重点偏离地面');
      if (!p.spec) continue;
      const pose = s.gnd[p.key], [x, lift] = pose.feet[p.index];
      assert(!lift && pose[p.index] <= p.spec.extension(p.index, x) + 0.01, '滑移后超行程');
    }
    if (back && Math.abs(s.roadSlip) > 1 && s.support.points.some(p => p.material === 'ice')) slide++;
    if (back && distance() < -2 * g) break;
  }
  assert(back && slide && !s.dead && distance() < -2 * g, '没有在冰坡反向并返回对岸');
}

// 无界面检查也要逐笔核实画面。每笔明确选色，暂停复画一致，旧雪印不能横在新坑上。
function impressions({ SA, start, debug, rig }) {
  const dots = [], ctx = { save() {}, restore() {}, fillRect(x, y, w, h) {
    assert.match(this.fillStyle, /^#[0-9a-f]{6}$/i, '地表碎屑沿用了上一次画笔');
    assert([x, y, w, h].every(Number.isInteger) && w > 0 && h > 0);
    dots.push([x, y, w, h, this.fillStyle, this.globalAlpha]);
  } };
  for (const coal of [true, false]) {
    const b = start(coal ? 'express' : 'lane-snow', rig(false), rig(true));
    const t = b.ter, fx = SA.TerrainArt.roadTraces(t), s = b.p;
    const x = coal ? t.x0 + 18 * SA.K.CELL * 2 : mid;
    debug.place('p', x);
    b.replayDriver = a => { a.dir = a === s ? 1 : 0; };
    debug.step(0.82);
    const rear = s.support.points.filter(p => p.load).sort((a, b) => a.x - b.x)[0];
    assert(rear && rear.material === (coal ? 'coal' : 'snow') && s.vx > 2);
    const draw = age => {
      dots.length = 0; ctx.globalAlpha = 1;
      fx.draw(ctx, b.t + age);
      return dots.slice();
    };
    fx.step([s], b.t);
    const a = draw(0.05);
    assert(a.length);
    fx.step([s], b.t);
    assert.deepEqual(draw(0.05), a);
    fx.step([], b.t + 0.4);
    const print = draw(0.4);
    assert(print.length, '落屑结束后仍应留下压痕');
    for (const [x, y] of print) {
      assert.equal(t.materialAt(x), rear.material);
      assert(y >= Math.round(t.at(x)) && y <= Math.round(t.at(x)) + 3, '压痕没有贴坡');
    }
    if (!coal) {
      SA.TerrainDamage.impact(t, 'cannon_heavy', rear.x);
      assert(t.at(rear.x) > rear.y + 3);
      assert.equal(draw(0.4).length, 0, '旧印悬在新坑上');
    }
    assert.equal(draw(4).length, 0, '旧印未消退');
    SA.TerrainArt.roadTraces(t).draw(ctx, b.t);
    assert.equal(dots.length, 0, '重试继承了旧印');
  }
  // 浅滩已有水层和入水事件，即使水下的真实脚点落在湿地也不应再起一层平地短波。
  const b = start('ford', rig(false), rig(true)), t = b.ter, fx = SA.TerrainArt.roadTraces(t);
  debug.place('p', t.x0 + 19 * SA.K.CELL * 2);
  b.replayDriver = a => { a.dir = a === b.p ? 1 : 0; };
  debug.step(0.82);
  const loaded = b.p.support.points.filter(p => p.load);
  assert(loaded.length && b.p.vx > 2 && loaded.every(p => t.works.water.depth(p.x, p.y) > 0));
  fx.step([b.p], b.t);
  fx.draw(ctx, b.t); fx.rims(ctx, [b.p]);
  assert.equal(dots.length, 0, '水下重复画痕');
}

function samples(env, quad, dir) {
  const rows = {};
  for (const id of materials) {
    const cases = [];
    for (let seed = 41; seed <= 50; seed++) {
      const run = stop(env, id, quad, dir, seed, false), back = stop(env, id, quad, dir, seed, true);
      assert.equal(run.entry, back.entry);
      cases.push({ ...run, reverse: back.distance, ...pull(env, id, quad, dir, seed), ...impact(env, id, quad, dir, seed) });
    }
    const med = key => median(cases.map(c => c[key]));
    rows[id] = Object.fromEntries(Object.keys(cases[0]).map(k => [k, med(k)]));
    assert(cases.every(c => Math.abs(c.entry - rows.dirt.entry) < 0.01 && Math.abs(c.initial - rows.dirt.initial) < 0.01),
      '进段或受撞初速不同 ' + id);
  }
  const { dirt, ice, mud, snow, grass, stone } = rows;
  assert(ice.distance >= dirt.distance * 1.5 && mud.at >= dirt.at * 1.25);
  assert(mud.distance < dirt.distance && stone.distance < dirt.distance && snow.distance < dirt.distance);
  assert(ice.reverse > dirt.reverse && grass.reverse > grass.distance && ice.drift > dirt.drift && dirt.drift > mud.drift);
  joint(env, quad, dir);
  return rows;
}

if (require.main === module) {
  const env = lab();
  impressions(env);
  checkFire(env);
  for (const quad of [false, true]) {
    const left = samples(env, quad, 1), right = samples(env, quad, -1);
    for (const id of materials) for (const k of Object.keys(left[id]))
      assert(Math.abs(left[id][k] - right[id][k]) < 0.02, '换边结果漂移 ' + [quad, id, k]);
    bonus(env, quad);
    for (const heavy of [false, true]) for (const dir of [1, -1]) slopes(env, quad, heavy, dir);
    console.log(JSON.stringify({ quad, runsPerSide: 10, results: left }));
  }
}
