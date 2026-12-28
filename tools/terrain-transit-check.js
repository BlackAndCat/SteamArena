// 交通巨构按真实车顶、接地和射线验收。运行 node tools/terrain-transit-check.js。
'use strict';
const assert = require('node:assert/strict');
const env = require('./terrain-check').lab(), { SA, start, rig, debug } = env;
const { vehicle } = require('./terrain-support-check');
const dt = 1 / 60;
function hp(s) {
  let value = 0;
  SA.V.each(s.v, c => { value += c.hp || 0; });
  return value;
}

// 试驾迫击炮高出梁底十二像素，矮重车还留十二像素余量。改底盘、换边都不能改变这条界线。
for (const quad of [false, true]) for (const low of [false, true]) for (const side of [0, 1]) {
  const b = start('express', vehicle(env, quad, low), vehicle(env, quad, low));
  const m = b.ter.works.motion, roof = side ? b.e : b.p, shelter = side ? b.p : b.e;
  const warnings = [];
  b.onEvent = (type, data) => {
    if (type === 'terrain' && data.action === 'whistle') warnings.push(b.t);
  };
  debug.place('p', side ? m.bunkers[0] : -272); debug.place('e', side ? 1552 : m.bunkers[1]);
  debug.step(4.8);
  assert.ok(!m.warn && !m.beam);
  const a = hp(roof), d = hp(shelter);
  debug.step(1);
  assert.ok(m.warn && !m.beam && warnings.length === 1);
  debug.step(6.7);
  const h = m.beam, x = h.x0, y = h.y1;
  for (let i = 0; i < 25; i++) {
    assert.equal(debug.sweep(x - 12, y - 2, x + 118, y - 2).result.cover, h);
    assert.ok(!debug.sweep(x - 12, y + 2, x + 118, y + 2));
  }
  debug.step(2.5);
  assert.ok(!m.warn && !m.beam && !b.ter.solids.includes(h));
  assert.ok(!debug.sweep(x - 12, y - 2, x + 118, y - 2));
  assert.equal(a - hp(roof), low ? 0 : 90);
  assert.equal(hp(shelter), d);
  debug.step(11);
  assert.ok(m.warn && warnings.length === 2 && Math.abs(warnings[1] - warnings[0] - 15.8) < dt);
}
// 不给车平移或瞬移。只接管油门，验证两边都来得及从平车越过车钩进入煤斗。
for (const quad of [false, true]) {
  const b = start('express', rig(quad), rig(quad)), m = b.ter.works.motion;
  const before = hp(b.p) + hp(b.e);
  debug.place('p', -260); debug.place('e', 1545);
  b.replayDriver = s => { s.dir = 0; m.steer(s); };
  debug.step(14.7);
  assert.ok(Math.abs(b.p.pivX - m.bunkers[0]) < 50 && Math.abs(b.e.pivX - m.bunkers[1]) < 50);
  assert.equal(hp(b.p) + hp(b.e), before);
}
// 同一节钩，履带咬链比机械腿过得慢。煤斗只改变承重点，停车在锅炉盖旁不会吃到隔空热伤。
const crossing = [];
for (const quad of [false, true]) {
  const b = start('express', rig(quad), rig(quad)), m = b.ter.works.motion, c = m.joints[1];
  debug.place('p', c.x - 155); debug.place('e', 1980);
  b.replayDriver = s => { s.dir = s === b.p ? 1 : 0; };
  let snag = false, mix = false, time = 0, top = Infinity, bottom = -Infinity;
  for (let i = 0; i < 345; i++) {
    debug.step(dt);
    const s = b.p, pts = s.support.points;
    if (s.coupler) snag = true;
    if (s.pivX >= c.x + 110 && !time) time = b.t;
    if (pts.some(p => p.material === 'coal' && p.pull === 0.64) && pts.some(p => p.material === 'stone')) mix = true;
    top = Math.min(top, c.point.y); bottom = Math.max(bottom, c.point.y);
    assert.ok(Math.abs(c.point.y - b.ter.at(c.x)) < 0.001);
  }
  assert.ok(mix && time && !b.p.dead && bottom - top > 32 && snag !== quad);
  crossing.push(time);
}
assert.ok(crossing[0] > crossing[1] + 0.32);
// 用两辆等温的静止车比较，排除刚越过车钩时额外的锅炉消耗。
for (const quad of [false, true]) for (const right of [false, true]) {
  const b = start('express', rig(quad), rig(quad));
  const z = b.ter.works.climate.zones[+right], hot = right ? b.e : b.p, cold = right ? b.p : b.e;
  debug.place('p', right ? 640 : z.x); debug.place('e', right ? z.x : 640);
  b.replayDriver = s => { s.dir = 0; };
  const old = hp(hot), spare = hp(cold);
  debug.step(2);
  assert.ok(old - hp(hot) > 12 && hp(cold) === spare && hot.heat > cold.heat);
}
console.log('装甲列车车顶、限高、穿弹、预警、双侧抢避、松煤、热盖与车钩通过', crossing);
