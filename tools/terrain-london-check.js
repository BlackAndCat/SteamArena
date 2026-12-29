// 两张伦敦长场的实车回归。运行 node tools/terrain-london-check.js。
// 独立战斗实例只接管驾驶和扳机。接地、机关、武器散布与后坐一律走正式规则。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle, checkStance } = require('./terrain-support-check');

const env = lab(), { SA, api, debug, start, rig, part } = env, dt = 1 / 60;
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, [a, b]);

// 按模块四角实测上装投影。斜放车身的最高点在角上，不能只取未旋转的占格高度。
function roof(b, s) {
  let top = Infinity;
  SA.V.each(s.v, (cell, r, c) => {
    if (!SA.V.alive(cell)) return;
    const f = SA.fp(cell.id), left = api.cellX(s, api.isP(s) ? c : c + f.w - 1);
    for (const x of [left, left + f.w * SA.K.CELL]) for (const y of [api.cellY(r, s), api.cellY(r + f.h, s)])
      top = Math.min(top, (api.toWorld(s, x, y)[1] - b.cam.y) * b.cam.z);
  });
  return top;
}

// 验三处完整平台，不能只在画面上抹平阶沿。每座平台两侧都应接一条下行的斜凿边。
const landings = [[-260, 3, 456], [460, 843, 648], [1300, 1563, 840]];
for (const quad of [false, true]) {
  const b = start('tower', vehicle(env, quad, true), rig(false)), { ter } = b;
  debug.place('e', 1772);
  b.replayDriver = s => { s.dir = 0; };
  for (const [left, right, y] of landings) {
    near(ter.at(left - 7), y - 12); near(ter.at(right + 7), y + 12);
    near(ter.segment(left).slope, 0); near(ter.segment(right - 1).x, left);
    const x = (left + right) / 2;
    debug.place('p', x); debug.step(0.6);
    assert.ok(b.p.support.stable && !b.p.vx);
    near(b.p.pivX, x);
    for (const p of b.p.support.points) if (p.load) near(p.y, y);
  }
  for (const log of ter.solids) {
    near(ter.at(log.x0), log.y1); near(ter.at(log.x1), log.y1);
  }
}

// 按正式底盘改装换腿，保留原车动力、载荷和底盘材料。核实出战后没有退回默认腿型。
function stairCar(quad, heavy, variant) {
  const car = vehicle(env, quad, heavy);
  if (variant) SA.V.each(car, cell => {
    if (cell.id !== 'quad') return;
    cell.chassisVariant = 'quad:' + variant; cell.look = variant;
    SA.fixCell(cell);
    assert.equal(cell.look, variant);
  });
  return car;
}

// 三座平台都从两侧的阶梯驶入、急停和反向。两端允许实际触发滚木，撞击不能让悬空脚承重。
function crossing([left, right], quad, heavy, dir, variant) {
  const car = stairCar(quad, heavy, variant);
  const b = start('tower', dir > 0 ? car : rig(false), dir > 0 ? rig(false) : car);
  const { ter } = b, s = dir > 0 ? b.p : b.e;
  assert.equal(ter.points.length, 106);
  near(ter.at(ter.x0 + ter.len) - ter.at(ter.x0), 624);
  assert.equal(b.speed, 1);
  b.p.sel = 'mg_s';
  if (left === 460 && !variant) for (const [l, r] of [[-530, 30], [100, 660], [-440, 1636], [-530, 1790]]) {
    debug.place('p', l); debug.place('e', r);
    assert.ok(roof(b, b.p) > 80 && (api.pivY(b.e) - b.cam.y) * b.cam.z < 680, [quad, heavy, l, r]);
  }
  const edge = dir > 0 ? left : right, goals = new Map();
  // 中央保留原先的起步位置。两侧从距平台约两级踏步处出发。
  const from = left === 460 ? 640 - dir * 245 : edge - dir * 53;
  debug.place(dir > 0 ? 'e' : 'p', dir > 0 ? 1772 : -530);
  debug.place(s.side, from);
  if (variant) {
    assert.equal(s.support.points.length, heavy ? 8 : 4);
    assert.ok(s.support.points.every(p => p.joint));
  }
  function drive(input, frames) {
    b.replayDriver = a => { a.dir = a === s ? input : 0; };
    for (let i = 0; i < frames; i++) {
      debug.step(dt);
      assert.ok(!s.dead && !s.tip && s.support && !s.support.air);
      if (quad) checkStance(b, s, variant || (heavy ? 'mk2' : 'truss'), dir, goals);
      let weight = 0;
      for (const p of s.support.points) if (p.load) {
        assert.ok(!p.swing && !p.air);
        if (p.spec) near(ter.segment(p.x).slope, 0);
        near(ter.at(p.x), p.y);
        weight += p.load;
      }
      near(weight, 1);
    }
  }
  // 不同车重的滑行距离不同，驶入平台一百像素再松开方向键。
  for (let i = 0; i < 300 && (s.pivX - edge) * dir < 100; i++) drive(dir, 1);
  assert.ok((s.pivX - edge) * dir >= 100, [left, dir, s.pivX]);
  drive(0, 152);
  const stop = s.pivX;
  assert.ok((stop - from) * dir > 80 && stop > left && stop < right && !s.vx, [left, dir, stop]);
  drive(-dir, 210); drive(0, 152);
  assert.ok((s.pivX - edge) * dir < 0 && !s.vx, [left, dir, s.pivX]);
}
for (const landing of landings) for (const quad of [false, true])
  for (const heavy of [false, true]) for (const dir of [-1, 1]) crossing(landing, quad, heavy, dir);
// 双节马腿从中央台倒退，前节空脚回收时会从斜凿边越过 x453 的上阶角。
crossing(landings[1], true, true, 1, 'centaur');

// 单节定长腿在中央平台右侧跨两级起步，或由平台倒下台阶、制动后再驶回。
// 前两趟原先会绕单脚后翻。倒至 920 再返程时，第 466 步曾在另一对脚接地前抬走唯一支脚。
for (const [from, brakeAt] of [[885, 0], [640, 860], [640, 920], [640, 1040]]) {
  const b = start('tower', rig(false), stairCar(true, false, 'knight')), s = b.e, goals = new Map();
  debug.place('p', -530); debug.place('e', from);
  function drive(input) {
    const old = s.kw;
    b.replayDriver = a => { a.dir = a === s ? input : 0; };
    debug.step(dt);
    assert.ok(!s.tip && !s.dead && !s.taken && s.support && !s.support.air, [from, brakeAt, s.pivX]);
    checkStance(b, s, 'knight', -1, goals);
    // 一帧不能跨过从最大仰角到最大俯角的整段响应行程。
    const T = SA.K.BATTLE;
    assert.ok(Math.abs(s.kw - old) <= 2 * T.SETTLE_TILT_MAX * dt * T.SETTLE_TILT_RESPONSE + 1e-6);
  }
  if (brakeAt) {
    for (let i = 0; i < 300 && s.pivX < brakeAt; i++) drive(1);
    assert.ok(s.pivX >= brakeAt);
    for (let i = 0; i < 152; i++) drive(0);
    assert.ok(s.support.stable && !s.vx && s.pivX > brakeAt);
  }
  for (let i = 0; i < 550 && s.pivX > 640; i++) drive(-1);
  assert.ok(s.pivX <= 640 && s.support.stable);
}

// 再往阶沿挪十一像素，后腿已够不到下一块整掌踏面。没有足够支撑时仍应真实倾覆。
{
  const b = start('tower', rig(false), stairCar(true, false, 'knight'));
  debug.place('p', -530); debug.place('e', 874);
  b.replayDriver = a => { a.dir = 0; };
  for (let i = 0; i < 180 && !b.e.dead; i++) debug.step(dt);
  assert.ok(b.e.events.tipped && b.e.dead && !b.e.taken);
}

// 从两侧起步平台倒车越过外段石阶，沿平路驶到真实止挡。持续倒车时锁足不漂，掉头能驶回。
for (const dir of [-1, 1]) for (const quad of [false, true]) for (const heavy of [false, true]) {
  const car = vehicle(env, quad, heavy), b = start('tower', dir < 0 ? car : rig(false), dir > 0 ? car : rig(false));
  const s = dir < 0 ? b.p : b.e, edge = dir < 0 ? b.bounds.left : b.bounds.right;
  b.p.isAI = false;
  b.keys.left = dir < 0;
  b.replayDriver = a => { a.dir = a === s ? dir : 0; };
  for (let i = 0; i < 1800 && Math.abs(s.pivX - edge) > 144; i++) debug.step(dt);
  debug.step(2.4);
  const x = s.pivX, stance = s.support.points.map(p => p.x);
  assert.ok(Math.abs(x - edge) < 144 && !s.dead && s.support.stable, [dir, quad, heavy, edge, x]);
  debug.step(1.4);
  assert.ok(!b.cam.turn && !b.cam.hold && !s.events.corner);
  assert.equal(dir < 0 ? b.bounds.left : b.bounds.right, edge);
  near(s.pivX, x);
  if (quad) assert.deepEqual(s.support.points.map(p => p.x), stance);
  near(b.ter.at(edge - 1), b.ter.at(edge + 1));
  b.keys.left = false; b.keys.right = dir < 0;
  b.replayDriver = a => { a.dir = a === s ? -dir : 0; };
  debug.step(1.8);
  assert.ok(dir * (s.pivX - x) < -24 && !s.dead && s.support.stable);
  for (const p of s.support.points) if (p.load) near(p.y, b.ter.at(p.x));
}

// 同一门重炮在两侧各击发一次。静态预瞄不排壳，跨阶受力的四足在两侧都要比履带稳。
for (const side of ['p', 'e']) {
  const travel = [];
  for (const quad of [false, true]) {
    const b = start('tower', vehicle(env, quad, true), vehicle(env, quad, true)), s = b[side];
    debug.place('p', 217); debug.place('e', 940);
    const goal = part(side === 'p' ? 'e' : 'p', 'helmet'), from = s.x, { rolling } = b.ter.works.stairs;
    debug.trace(side, 0, ...goal.xy);
    assert.equal(rolling.length, 0);
    b.replayDriver = a => {
      if (a === s) { s.sel = 'cannon_heavy'; s.target = goal; s.fireHeld = b.t > 1 && !s.events.fire; }
    };
    debug.step(1.6);
    assert.equal(s.events.fire, 1);
    assert.equal(rolling.filter(p => p.kind === 'shell' && p.owner === s).length, 1);
    debug.step(1);
    travel.push((s.x - from) * (side === 'p' ? -1 : 1));
  }
  assert.ok(travel[0] > travel[1] && travel[1] >= 0, travel);
  if (side === 'e') assert.ok(travel[0] > 12 && travel[1] < 3, travel);
}

// 打脱第一根扣木，下游有车则砸车，无车则被第二根木扣接住。两种情况都只释放一次。
for (const behind of [false, true]) {
  const b = start('tower', rig(false), rig(false)), w = b.ter.works, [a, z] = b.ter.solids;
  if (!behind) debug.place('e', 652);
  const touch = debug.sweep(a.x0 - 10, a.y0 + 8, a.x1, a.y0 + 8, 2);
  assert.equal(touch.result.cover, a);
  w.impact(b.p, 'cannon_heavy', touch);
  debug.step(dt);
  assert.equal(w.stairs.rolling.length, 1);
  assert.equal(w.stairs.rolling[0].kind, 'trunk');
  debug.step(6);
  assert.equal(w.stairs.rolling.length, 0);
  assert.equal(z.hp, z.max);
  assert.equal(b.e.taken, behind ? 0 : 22);
}

// 分别松开两根扣木，再同帧松开。逐段量圆心到有限线段的最短距离，能查出只看圆心下方漏掉的上级阶角。
for (const mask of [1, 2, 3]) {
  const b = debug.startSeeded(SA.CampUI.terrainTrial('tower', true), 48), { ter } = b;
  const { rolling } = ter.works.stairs;
  for (const [i, p] of [...ter.solids].entries()) if (mask & (1 << i))
    ter.works.impact(b.p, 'cannon_heavy', debug.sweep(p.x0 - 10, p.y0 + 8, p.x1, p.y0 + 8, 2));
  let launched = 0, onLanding = 0;
  for (let f = 1; f <= 360; f++) {
    debug.step(dt);
    const logs = rolling.filter(p => p.kind === 'trunk');
    if (f === 1) launched = logs.length;
    for (const p of logs) {
      if (p.x > 550 && p.x < 820 && p.y === 648 - p.r) onLanding++;
      for (let i = 1; i < ter.points.length; i++) {
        const a = ter.points[i - 1], z = ter.points[i];
        if (a.x > p.x + p.r || z.x < p.x - p.r) continue;
        const d = (p.x - a.x + (p.y - a.y) * a.slope) / (1 + a.slope ** 2);
        const u = Math.max(0, Math.min(z.x - a.x, d));
        const gap = Math.hypot(p.x - a.x - u, p.y - a.y - a.slope * u) - p.r;
        assert.ok(gap >= -1e-6 && p.y < ter.at(p.x), [mask, f, p.x, p.y, a.x, gap]);
      }
    }
    if (!logs.length) break;
  }
  assert.equal(launched, mask === 3 ? 2 : 1);
  assert.equal(rolling.filter(p => p.kind === 'trunk').length, 0);
  assert.equal(onLanding > 45, !!(mask & 1));
  assert.equal(b.e.taken, [0, 0, 22, 44][mask]);
}

// 上木滚过中央台后再打下扣。两根松木追及时不能穿身或倒序，完好的下扣仍能拦住上木。
for (const delay of [214, 220, 235, 240, 257, 258]) {
  const b = debug.startSeeded(SA.CampUI.terrainTrial('tower', true), 48);
  const { ter } = b, [upper, lower] = ter.solids, { rolling } = ter.works.stairs;
  function unlock(log) {
    const hit = debug.sweep(log.x0 - 10, log.y0 + 8, log.x1, log.y0 + 8, 2);
    assert.equal(hit.result.cover, log);
    ter.works.impact(b.p, 'cannon_heavy', hit);
  }
  unlock(upper);
  debug.step(dt);
  const back = rolling.find(p => p.kind === 'trunk');
  debug.step((delay - 1) * dt);
  assert.equal(rolling.includes(back), delay < 258);
  unlock(lower);
  let contact = false;
  for (let i = 0; i < 360; i++) {
    debug.step(dt);
    const front = rolling.find(p => p.kind === 'trunk' && p !== back);
    if (!i) assert.ok(front);
    if (!front && !rolling.includes(back)) break;
    if (!front || !rolling.includes(back)) continue;
    const gap = Math.hypot(front.x - back.x, front.y - back.y) - front.r - back.r;
    assert.ok(front.x > back.x && gap >= -1e-6, [delay, i, gap]);
    if (gap < 1e-6) contact = true;
  }
  // 第 214 步的前木恰在相触那一步撞车移除，只有两根都还在画面内时才能再量圆心距。
  assert.equal(contact, delay > 214 && delay < 258);
  assert.equal(rolling.some(p => p.kind === 'trunk'), false);
  assert.equal(b.e.taken, delay < 258 ? 44 : 22);
}

// 铁件只从实际损毁的车身生成。弹壳只记一次输出，平接石不凭空加速，越界回收。
{
  const b = start('tower', rig(false), rig(false)), { ter } = b, w = ter.works.stairs;
  const gun = part('p', 'mortar');
  debug.damage('p', gun.r, gun.c, gun.layer, 500);
  assert.equal(w.rolling.filter(p => p.kind === 'scrap').length, 1);
  debug.place('e', 652);
  w.release('shell', b.p, 270, ter.at(270) - 80);
  debug.step(4);
  assert.equal(b.p.dealt, 7); assert.equal(b.e.taken, 7);
  const x = ter.x0 + ter.len - 42;
  w.release('trunk', null, x, ter.at(x) - 11);
  const log = w.rolling[0], speed = log.vx;
  debug.step(0.5); near(log.vx, speed);
  debug.step(1); assert.equal(w.rolling.length, 0);
}

// 两个方向各扫一遍。高车只命中一次，低上装和收膝的四足都能通过。抛飞不能让车体继续承重。
for (const quad of [false, true]) for (const back of [false, true]) for (const heavy of [false, true]) {
  const b = start('clock', vehicle(env, quad, heavy), rig(false)), s = b.p, w = b.ter.works.clock;
  if (back) debug.step(w.period / 2);
  debug.place('p', w.ox);
  const from = s.x, goals = new Map();
  // 抛起时原落点失效。从重新接地的第一步开始核对精灵脚底和真实承重点。
  function advance(steps) {
    for (let i = 0; i < steps; i++) {
      debug.step(dt);
      if (!s.support || s.support.air) goals.clear();
      else if (quad) checkStance(b, s, heavy ? 'mk2' : 'truss', 1, goals);
    }
  }
  advance(111);
  if (!heavy) assert.ok(s.airHeight > 0 && !s.support && (s.x - from) * (back ? 1 : -1) > 0);
  advance(81);
  assert.equal(s.taken, heavy ? 0 : 23);
  assert.equal(s.events.land || 0, heavy ? 0 : 1);
  assert.ok(s.support.stable && !s.airDuration && !s.airHeight);
}
for (const ai of [false, true]) for (const heavy of [false, true]) {
  const b = start('clock', vehicle(env, true, heavy), rig(false));
  debug.place('p', 640);
  b.replayDriver = ai ? undefined : s => { s.crouchHeld = true; };
  debug.step(1.75);
  assert.equal(b.p.kneel, ai && heavy ? 0 : 1);
  assert.equal(b.p.taken, 0);
  if (!ai) {
    // 摆盘越过车顶后松开收膝，验证从收拢到重新站直的每一步。
    const goals = new Map();
    b.replayDriver = s => { s.crouchHeld = false; };
    for (let i = 0; i < 60; i++) {
      debug.step(dt);
      checkStance(b, b.p, heavy ? 'mk2' : 'truss', 1, goals);
    }
    assert.ok(!b.p.kneel && !b.p.taken && b.p.support.stable);
  }
}

// 双层顶甲站高 168，收到底仍会受击；拆掉最上层后高 144，收膝可过 140 的净空。
// 同高的镂空框架仍然承重，摆盘却能穿过。换边复查完整、失件和镂空三种状态。
for (const side of ['p', 'e']) for (const top of ['plate', 'broken', 'open_frame']) {
  const base = vehicle(env, true, true);
  const roof = top === 'open_frame' ? [0, 5, 2, top, 1] : [0, 5, 7, 'plate', 1];
  const car = SA.V.fromCells('', [...SA.StageCars.cellsOf(base), [0, 6, 7, 'plate', 1], roof]);
  assert.ok(SA.V.stats(car).canDeploy);
  const b = start('clock', side === 'p' ? car : rig(false), side === 'e' ? car : rig(false));
  const s = b[side], clock = b.ter.works.clock;
  debug.place(side, clock.ox);
  b.replayDriver = v => { if (v === s) clock.steer(s, b.t); };
  debug.step(1.3);
  assert.equal(Math.max(...s.frame.hull.map(p => p.h)), 168);
  if (top !== 'open_frame') assert.equal(s.kneel, 0);
  if (top === 'broken') debug.damage(side, 5, s.v.body[5].findIndex(p => p?.id === 'plate'), 'body', 500);
  const before = s.taken;
  debug.step(0.55);
  assert.equal(s.kneel, top === 'plate' ? 0 : 1);
  assert.equal(s.taken - before, top === 'plate' ? 23 : 0);
  assert.equal(s.airHeight > 0, top === 'plate');
}

// 有友军留场时，在上升或下降阶段失去座舱的残车仍应落到桥上。
for (const quad of [false, true]) for (const at of [1.85, 2.25]) {
  const b = debug.startSeeded({ mode: 'friendly', terrain: 'clock',
    allies: [{ vehicle: rig(quad) }, { vehicle: rig(false) }], enemyVehicle: rig(false) }, 48);
  b.p.isAI = true; b.replayDriver = () => {};
  debug.place('p', 640);
  debug.step(at);
  const seat = part('p', 'helmet');
  debug.damage('p', seat.r, seat.c, seat.layer, 500);
  assert.ok(b.p.dead && !b.allies[1].dead && b.p.airHeight > 0);
  debug.step(1.2);
  assert.ok(!b.p.airHeight && !b.p.airDuration && b.p.support.stable);
}

// 静态圆缘与杆缘精确到分像素。换向两侧对称，运动锤扫过一枚静止弹也应拦截。
{
  const b = start('clock', rig(false), rig(false)), w = b.ter.works.clock;
  const t = w.period / 4, [p] = w.path(t, 0), r = w.radius;
  near(p.x, w.ox); near(b.ter.at(p.x) - p.y - r, 140);
  const edge = d => w.contact(p.x - r, p.y + r + 2 + d, 2 * r, 0, 2, [p, p]);
  assert.equal(edge(0.01), null); near(edge(0).t, 0.5);
  for (const time of [0, w.period / 2]) {
    const [a, z] = w.path(time - dt, 2 * dt);
    near(a.x, z.x); near(a.y, z.y);
    const x = (w.ox + a.x) / 2, y = (w.oy + a.y) / 2;
    const hit = w.contact(x - 40 * a.cos, y + 40 * a.sin, 80 * a.cos, -80 * a.sin, 2, [a, a]);
    near(hit.t, (40 - w.half - 2) / 80);
    assert.ok(w.contact(x, y, 15, 0, 1, [a, a]).inside);
  }
  assert.equal(w.contact(p.x - r - 4, p.y, 0, 0, 1, [p, p]), null);
  assert.ok(w.contact(p.x - r - 4, p.y, 0, 0, 1, w.path(t, dt)));
}

// 同一辆车、同一瞄点，分别赶上横扫和空窗。连续预瞄不能推进战斗或把摆锤当成可打坏的柱子。
// 增程后过桥时间延长，提前扣扳机才能在锤头回扫前穿过空窗。
for (const fireAt of [0.3, 2.1]) {
  const b = start('clock', rig(false), rig(false)), clock = b.ter.works.clock;
  debug.place('p', 290); debug.place('e', 990);
  const goal = part('e', 'boiler'), gun = b.p.weapons.findIndex(w => w.cell.id === 'mortar'), hits = [];
  b.onEvent = (type, e) => { if (type === 'impact' && e.p) hits.push(e); };
  b.replayDriver = s => {
    if (s === b.p) { s.sel = 'mortar'; s.target = goal; s.fireHeld = b.t > fireAt && !s.events.fire; }
  };
  for (let i = 0; i < 240 && !b.p.events.fire; i++) debug.step(dt);
  assert.equal(b.p.events.fire, 1); assert.equal(b.shots[0].clockAt, b.t);
  const pose = clock.current, time = b.t, blocked = fireAt < 1;
  for (let i = 0; i < 15; i++) assert.equal(debug.trace('p', gun, ...goal.xy).blocker === 'pendulum', blocked);
  assert.equal(clock.current, pose); assert.equal(b.t, time);
  debug.step(3);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].blocker === 'pendulum', blocked);
  assert.equal(b.ter.solids.length, 0);
}
// 同一架排炮远射和贴锤射击。延迟弹到各自出膛帧才取锤位，已被锤堵住的炮管当帧记一次弹着。
for (const close of [false, true]) {
  const v = rig(false);
  SA.V.each(v, (cell, r, c, layer) => {
    if (cell.id === 'mortar') v[layer][r][c] = SA.newCell('rocket_rack', 2);
  });
  assert.ok(SA.V.stats(v).canDeploy);
  const b = start('clock', v, rig(false)), shots = new Set(), impacts = [];
  debug.place('p', close ? 640 : 290); debug.place('e', close ? 1210 : 990);
  const goal = part('e', 'boiler');
  b.onEvent = (type, e) => { if (type === 'impact' && e.p) impacts.push(e.blocker); };
  b.replayDriver = s => {
    if (s === b.p) { s.sel = 'rocket_rack'; s.target = goal; s.fireHeld = b.t > (close ? 1.6 : 0.3) && !s.events.fire; }
  };
  for (let i = 0; i < 180 && !b.p.events.fire; i++) debug.step(dt);
  assert.equal(b.p.events.fire, SA.MODULES.rocket_rack.salvo);
  assert.equal(b.shots.filter(sh => sh.pending && sh.clockAt == null).length, 3);
  if (close) {
    assert.ok(b.p.airHeight > 0 && b.shots.length === 3);
    assert.deepEqual(impacts, ['pendulum']);
    continue;
  }
  for (let i = 0; i < 30; i++) {
    for (const sh of b.shots) if (!sh.pending && !shots.has(sh)) {
      shots.add(sh);
      near(sh.clockAt, b.t); near(sh.x, sh.originX); near(sh.y, sh.originY);
    }
    debug.step(dt);
  }
  assert.equal(shots.size, 4);
  debug.step(2);
  assert.deepEqual(impacts, Array(4).fill('pendulum'));
}

// 锤下缘迎面截获向上的炮弹。爆点在帧末已落入盘内，仍要让命中瞬间朝外的爆风打到桥上低车。
{
  const b = start('clock', rig(false), vehicle(env, false, true)), w = b.ter.works.clock;
  debug.step(1.65); debug.place('e', 650);
  const weapon = SA.MODULES.mortar;
  const sh = { from: b.p, to: b.e, targets: [b.e], weapon, weaponCell: SA.newCell('mortar', 2),
    big: true, dmg: weapon.dmg, clockAt: b.t, x: 640, y: 518, vx: 0, vy: -1300, g: SA.K.GRAVITY };
  b.shots.push(sh); debug.step(dt);
  const { x, y, key, swing } = sh.contact;
  assert.equal(key, 'pendulum');
  assert.ok(Math.hypot(x - w.current.x, y - w.current.y) < w.radius);
  assert.ok(b.e.taken > 0 && !b.e.airDuration);
  assert.equal(w.contact(x, y, 0, 30, 0, swing), null);
  assert.equal(w.contact(x, y, 0, -30, 0, swing).t, 0);
}
console.log('巨塔往返、接地、取景、重炮和滚落物，钟桥净空、收膝、抛落、擦边、齐射与爆风通过。');
