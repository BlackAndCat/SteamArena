// 吊索和帆布囊只接受实际扫中那一段的炮击。按双方真实模块、地面轮廓和风向验收。
// 运行 node tools/terrain-rigging-check.js。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { debug, start, rig, SA } = lab(), dt = 1 / 60;
const battle = (quad = true) => start('mooring', rig(quad), rig(false));
function hp(s) {
  let sum = 0;
  SA.V.each(s.v, c => { sum += c.hp || 0; });
  return sum;
}
function aim(q, dy = 0) {
  const y = q.y + dy;
  return debug.sweep(q.x - 32, y, q.x + 32, y, 0);
}
for (const right of [false, true]) {
  const side = right ? 'e' : 'p', from = right ? 'p' : 'e';
  function setup(i) {
    const b = battle(), w = b.ter.works, { items } = w.rigging, q = items[i];
    debug.place(side, q.x); debug.place(from, right ? -510 : 1660);
    debug.step(0.25);
    return { b, w, items, q, s: b[side], owner: b[from] };
  }
  // 两端各从外囊引爆。预瞄不扣耐久，空角漏过。先有爆风再有余火，另一组完整。
  {
    const i = right ? 5 : 0, d = right ? -1 : 1, { w, items, q, s, owner } = setup(i);
    const before = hp(s);
    assert.ok(!debug.sweep(q.x - 69, q.y - 39, q.x - 53, q.y - 39, 0));
    for (let n = 0; n < 21; n++) assert.equal(aim(q).result.cover.rig, i);
    assert.equal(q.hp, 18);
    w.impact(owner, 'cannon_s', aim(q));
    debug.step(dt);
    assert.ok(q.burst && !items[i + d].burst && !w.climate.zones.length && hp(s) < before);
    debug.step(0.52);
    assert.ok(items[i + d].burst > q.burst && items[i + d * 2].burst > items[i + d].burst);
    const after = hp(s);
    debug.step(1.1);
    assert.ok(items.filter(c => c.burst).length === 3 && !aim(q) && hp(s) < after - 4);
    assert.ok(w.climate.zones.length === 3 && w.climate.zones.every(z => z.fire > 3));
    debug.step(5);
    assert.ok(w.climate.zones.every(z => !z.fire));
  }
  // 先中锚身，再断索。只砸到最上层装甲一次，地面留下真实弹坑，挡在车顶的实物则会接住锚。
  for (const blocked of [false, true]) {
    const { b, w, q, s, owner } = setup(right ? 7 : 6), before = hp(s);
    w.impact(owner, 'cannon_s', aim(q));
    assert.ok(q.hp === 18 && aim(q, -77).result.cover.role === 'cable');
    if (!right) assert.equal(debug.sweep(q.x - 57, q.y - 77, q.x, q.y - 77).result.cover.role, 'canvas');
    if (blocked) b.ter.solids.push({ x0: q.x - 60, x1: q.x + 60, y0: q.y + 46, y1: q.y + 54 });
    const y = b.ter.at(q.x);
    w.impact(owner, 'cannon_s', aim(q, -77));
    debug.step(1.45);
    assert.ok(q.landed && !aim(q, -77));
    assert.equal(!!q.struck, !blocked);
    assert.equal(b.ter.at(q.x) > y, !blocked);
    assert.equal(hp(s) < before, !blocked);
    const after = hp(s);
    debug.step(0.5);
    assert.equal(hp(s), after);
  }
}
// 同一阵风中，低矮履带可逆行，轻四足迎风倒退。无风场重开不继承风力或机关状态。
for (const quad of [false, true]) {
  const b = battle(quad);
  debug.place('p', 690); debug.place('e', 1500); debug.step(2.2);
  b.replayDriver = s => { if (s === b.p) s.dir = -1; };
  debug.step(4);
  assert.ok(quad ? b.p.pivX > 900 : b.p.pivX < 450);
}
{
  const b = battle(), w = b.ter.works, c = w.climate;
  assert.ok(!c.zones.length && w.rigging.items.every(q => q.hp === 18));
  debug.place('p', -520); debug.place('e', 1720);
  for (const sign of [1, -1]) {
    debug.step(sign === 1 ? 4 : 6.6);
    assert.ok(sign * c.wind > 567);
    // 固定此刻的风，逐帧弹道和预判用相同加速度，曲射弹迎风能折返，反向时同样生效。
    for (const id of ['mg_s', 'cannon_heavy', 'mortar']) {
      let sh = { x: 640, y: 611, vx: -sign * 215, vy: -174, g: 203, weapon: SA.MODULES[id] };
      const prediction = c.forecast(sh)(1);
      for (let i = 0; i < 60; i++) sh = c.flight(sh, dt);
      assert.ok(sign * sh.vx > 0 && Math.abs(sh.x - prediction.x) < 0.001);
    }
  }
  const next = start('artery', rig(true), rig(false));
  debug.step(dt);
  assert.ok(!next.p.windPush && !next.ter.works.rigging);
}
// 井口两侧错相。先打低处和打半空中的台面各一次，异地挖坑重建后仍要带着车和弹坑落回。
for (const quad of [false, true]) for (const right of [false, true]) {
  const b = start('pithead', rig(quad), rig(quad)), c = b.ter.works.motion.cells[+right], s = right ? b.e : b.p;
  const x = c.x + 51, shot = () => debug.sweep(c.x0 - 45, c.rest - 70, c.x1 + 45, c.rest - 70, 0);
  debug.place(right ? 'p' : 'e', right ? -590 : 1760); debug.place(right ? 'e' : 'p', c.x);
  b.replayDriver = car => { car.dir = 0; };
  debug.step(1);
  const yo = s.yo;
  assert.ok(!shot());
  if (!right) SA.TerrainDamage.impact(b.ter, 'cannon_heavy', x);
  debug.step(c.delay - 0.35);
  assert.ok(c.warn === false && c.lift > 0 && c.lift < 146);
  if (right) SA.TerrainDamage.impact(b.ter, 'cannon_heavy', x);
  const depth = b.ter.at(x) - c.y;
  assert.ok(depth > 12);
  SA.TerrainDamage.impact(b.ter, 'cannon_heavy', c.x + 189);
  debug.step(1.27);
  assert.ok(c.lift === 146 && s.yo < yo - 128 && s.support.points.some(p => p.load > 0));
  assert.ok(shot()?.result === 'ground' && Math.abs(shot().x - c.x0) < 3);
  assert.ok(Math.abs(b.ter.at(x) - c.y - depth) < 0.01);
  debug.step(3.6);
  assert.ok(!s.dead && Math.abs(s.yo - yo) < 18 && c.lift === 0 && !shot());
  assert.ok(Math.abs(b.ter.at(x) - c.y - depth) < 0.01);
}
// 摆动后的真实索段可点射，击中矿斗外壳不放绳。离索后保留惯性，偏离落点的车辆无伤。
for (let i = 0; i < 3; i++) {
  const b = start('pithead', rig(false), rig(false)), w = b.ter.works, q = w.rigging.items[i];
  assert.ok(Number.isFinite(q.rail) && q.vx === 0);
  debug.place('e', 1650); debug.step(1);
  w.impact(b.e, 'cannon_s', aim(q));
  const hit = aim(q, -77), x = q.x, vx = q.vx;
  assert.ok(q.hp === 18 && hit.result.cover.role === 'cable' && hit.result.cover.rig === i);
  debug.place('p', x + vx * 0.6);
  const before = hp(b.p), other = hp(b.e);
  w.impact(b.e, 'cannon_s', hit);
  debug.step(1.6);
  assert.ok((q.x - x) * vx > 0 && q.landed && q.struck && b.ter.damage.revision);
  assert.ok(hp(b.p) < before && hp(b.e) === other && w.rigging.items.filter(c => c.landed).length === 1);
}
console.log('吊具通过 · 预瞄、断索、遮挡、砸车开坑、三囊连爆、余火、横风、货台、移动弹坑与矿斗');
