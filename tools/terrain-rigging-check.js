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
console.log('吊具通过 · 双向预瞄、断索、遮挡、砸车开坑、三囊连爆、余火、横风折返与重开');
