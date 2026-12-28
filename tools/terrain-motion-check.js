// 活动甲板专项。使用固定步长的实际载具、轴座力矩、脚掌和实弹地面扫掠。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');
const env = lab(), { debug, rig, start } = env;
const same = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' 与 ' + b + ' 不一致');

// 同重同臂不自激，调换两侧重量后角度反号。重试不得继承上一局的角速度和滑移。
for (const heavy of [0, -1, 1]) {
  const b = start('balance', vehicle(env, false, heavy < 0), vehicle(env, false, heavy > 0));
  const { ter } = b, m = ter.works.motion;
  assert.ok(!ter.damage && !m.angle && !m.speed);
  debug.place('p', 0); debug.place('e', 1280);
  const load = [b.p, b.e].reduce((n, s) => n + s.mass * (s.support.com - m.x), 0);
  debug.step(1 / 60); same(load, m.torque);
  debug.step(2);
  if (!heavy) same(m.angle, 0);
  else assert.ok(heavy * m.angle > 0.2);
}

// 两车挤到同侧。转动时每只承重脚与梁的局部横坐标恒定，炮弹碰撞点与车底标高一致。
for (const d of [-1, 1]) {
  const v = vehicle(env, true, true), { p, e, ter } = start('balance', v, v), m = ter.works.motion;
  debug.place('p', 640 + d * 765 - 190); debug.place('e', 640 + d * 765 + 190);
  const u = point => (point.x - m.x - m.depth * Math.sin(m.angle)) / Math.cos(m.angle);
  const locked = new Map([p, e].flatMap(s => s.support.points.map(q => [q, u(q)])));
  for (let i = 0; i < 174; i++) {
    debug.step(1 / 60);
    for (const s of [p, e]) {
      assert.ok(s.support && !s.support.air && !s.dead && !s.tip);
      for (const q of s.support.points) if (q.load) {
        same(q.y, ter.at(q.x)); same(u(q), locked.get(q));
      }
      const x = s.pivX, y = ter.at(x), hit = debug.sweep(x, y - 131, x, y + 32, 0);
      same(hit.y, y); same(ter.segment(x).norm, 1 / Math.cos(m.angle));
      assert.ok(ter.peak <= y && ter.shotBottom >= y + 100);
    }
  }
  same(Math.tan(m.angle), d * .44);
}

// 起步时桥面正在下落。抬脚起点也要跟着桥面，避免用上一帧的旧高度把脚突然拉高。
for (const d of [-1, 1]) {
  const { p, e, ter } = start('balance', rig(true), rig(true));
  debug.place('p', 640 + d * 693 - 285); debug.place('e', 640 + d * 693 + 285);
  const car = d < 0 ? p : e;
  debug.B.replayDriver = s => { if (s === car) s.dir = -d; };
  let steps = 0;
  for (let i = 0; i < 115; i++) {
    debug.step(1 / 60);
    assert.ok(car.support && !car.support.air && !car.tip);
    for (const q of car.support.points) if (q.swing) {
      assert.ok(q.y <= ter.at(q.x) + .001 && ter.at(q.x) - q.y < 24);
      steps++;
    }
  }
  assert.ok(steps > 15);
}

// 重履带松手向下滑，给油后能从最大倾角回爬。持续倒灌的重力不应锁死驱动轮。
{
  const { p, ter } = start('balance', vehicle(env, false, true), rig(false));
  debug.place('p', -103); debug.place('e', 600);
  debug.step(2.2); const x = p.pivX;
  debug.step(1); assert.ok(p.pivX < x - 31 && p.kw < -.4 && ter.at(p.pivX) > 900);
  const low = p.pivX;
  debug.B.replayDriver = s => { if (s === p) s.dir = 1; };
  debug.step(5); assert.ok(p.pivX > low + 14 && !p.tip);
}
console.log('配重桥实际载荷、换边、锁足、同侧极限角、落弹、滑移及回爬通过。');

// 差分机同一柱顶的轮脚应原地升降。炮弹从墙侧或顶部扫入都先撞到这根柱，落下后原路恢复。
for (const q of [false, true]) {
  const { p, ter } = start('engine', rig(q), rig(q)), m = ter.works.motion;
  const c = m.cells[7], base = c.y;
  assert.ok(!ter.damage && m.cells.length === 15 && !c.warn);
  debug.place('p', 640); debug.place('e', 1408);
  debug.step(3.3); assert.ok(c.warn && c.y === base);
  let last = p.yo;
  for (let i = 0; i < 360; i++) {
    debug.step(1 / 60);
    assert.ok(Math.abs(last - p.yo) < 12 && !p.dead && !p.tip);
    last = p.yo;
    same(debug.sweep(c.x, base - 260, c.x, base + 10, 0).y, c.y);
    if (i === 176) {
      same(base - c.y, c.h); same(p.yo, -c.h, 1);
      const h = debug.sweep(441, base - 167, 732, base - 167, 0);
      same(h.x, m.edges[6].x, 1.1);
    }
  }
  same(c.y, base); same(p.yo, 0, 0.01);
  assert.ok(!debug.sweep(441, base - 167, 732, base - 167, 0));
}
// 左右两条缝、两侧阵营都要朝低的一端翻。看见喷汽便撤到柱心则脱险，重开不继承上一局姿态。
for (const q of [false, true]) for (const side of ['p', 'e']) for (const d of [-1, 1]) for (const avoid of [false, true]) {
  const b = start('engine', rig(q), rig(q)), s = b[side], x = 640 - d * 96;
  debug.place('p', side === 'p' ? x : -128); debug.place('e', side === 'e' ? x : 1408);
  debug.step(3.1);
  if (avoid) b.replayDriver = a => { if (a === s) s.dir = d * (s.pivX - x) < 68 ? d : 0; };
  debug.step(3);
  if (avoid) assert.ok(!s.dead && !s.tip && Math.abs(s.pivX - 640) < 46);
  else {
    assert.ok(s.dead && s.events.tipped);
    assert.equal(s.tipAxis.sign, d * (side === 'p' ? 1 : -1));
  }
}
// 高墙升起后不能单步爬到墙顶。待中央柱落下，相同油门不需重按就可驶入。
for (const q of [false, true]) {
  const b = start('engine', rig(q), rig(q));
  debug.place('p', 448); debug.place('e', 1408); debug.step(5.9);
  b.replayDriver = s => { if (s === b.p) s.dir = 1; };
  debug.step(1.45); assert.ok(b.p.pivX <= 496 && b.p.pivX > 478);
  debug.step(2.7); assert.ok(!b.p.tip && b.p.pivX > 640);
}
console.log('差分机整柱升降、左右缝隙翻覆和撤离、侧向挡车、落弹及复通通过。');
