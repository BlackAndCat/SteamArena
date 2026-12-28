// 两张伦敦长场的实车回归。运行 node tools/terrain-london-check.js。
// 独立战斗实例只接管驾驶和扳机。接地、机关、武器散布与后坐一律走正式规则。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');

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

// 八组真实底盘从上下两侧起步、急停、反向。踏面与斜凿边共享折点，脚掌只能由踏面承重。
for (const quad of [false, true]) for (const heavy of [false, true]) for (const dir of [-1, 1]) {
  const car = vehicle(env, quad, heavy), b = start('tower', dir > 0 ? car : rig(false), dir > 0 ? rig(false) : car);
  const { ter } = b, s = dir > 0 ? b.p : b.e;
  assert.equal(ter.points.length, 162);
  near(ter.at(ter.x0 + ter.len) - ter.at(ter.x0), 960);
  assert.equal(b.speed, 1);
  b.p.sel = 'mg_s';
  for (const [l, r] of [[-530, 30], [100, 660], [-440, 1636], [-530, 1790]]) {
    debug.place('p', l); debug.place('e', r);
    assert.ok(roof(b, b.p) > 80 && (api.pivY(b.e) - b.cam.y) * b.cam.z < 680, [quad, heavy, l, r]);
  }
  const from = 640 - dir * 155;
  debug.place(s.side, from);
  function drive(input, frames) {
    b.replayDriver = a => { if (a === s) s.dir = input; };
    for (let i = 0; i < frames; i++) {
      debug.step(dt);
      assert.ok(!s.dead && s.support && !s.support.air);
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
  drive(dir, 210); drive(0, 152);
  const stop = s.pivX;
  assert.ok((stop - from) * dir > 80 && !s.vx);
  drive(-dir, 210); drive(0, 152);
  assert.ok((stop - s.pivX) * dir > 80 && !s.vx);
}

// 同一门重炮在两侧各击发一次。静态预瞄不排壳，跨阶受力的四足在两侧都要比履带稳。
for (const side of ['p', 'e']) {
  const travel = [];
  for (const quad of [false, true]) {
    const b = start('tower', vehicle(env, quad, true), vehicle(env, quad, true)), s = b[side];
    debug.place('p', 457); debug.place('e', 820);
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
  const from = s.x;
  debug.step(1.85);
  if (!heavy) assert.ok(s.airHeight > 0 && !s.support && (s.x - from) * (back ? 1 : -1) > 0);
  debug.step(1.35);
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
for (const fireAt of [0.3, 3]) {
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
