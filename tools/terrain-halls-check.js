// 巨构回放。运行 node tools/terrain-halls-check.js，只走正式固定步和隔离的内存存档。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');
const env = lab(), { SA, start, debug, rig, part } = env;

// 同一门高抛炮瞄同一辆车。第一发破掉整跨，第二发穿过缺口。预瞄、其他跨和重开均不受损。
{
  const b = start('crystal', rig(true), rig(false)), { ter } = b;
  // 增程后的高弧线改用近距车位，让出顶、入顶仍经过同一跨玻璃；两车之间保留实体间隙。
  debug.place('p', 628); debug.place('e', 820);
  assert(env.api.frontEdge(b.e) > env.api.frontEdge(b.p) && !b.contact);
  const goal = part('e', 'boiler'), i = b.p.weapons.findIndex(a => a.cell.id === 'mortar');
  const { panes, falling } = ter.works, count = ter.solids.length, hits = [];
  for (let n = 0; n < 12; n++) assert.equal(debug.trace('p', i, ...goal.xy).blocked, 'cover');
  assert.ok(panes.every(a => a.hp === 26)); assert.equal(falling.length, 0);
  b.onEvent = (type, e) => { if (type === 'impact' && e.p) hits.push(e); };
  b.replayDriver = s => {
    if (s !== b.p) return;
    s.sel = 'mortar'; s.target = goal; s.fireHeld = b.t > 1.7 && s.events.fire < 2;
  };
  debug.step(3.2);
  assert.equal(hits[0]?.terrain, 'glass');
  const broken = panes.filter(a => a.hp === 0);
  assert.equal(broken.length, 1);
  assert.ok(broken[0].pieces.every(p => !ter.solids.includes(p)));
  assert.equal(ter.solids.length, count - broken[0].pieces.length);
  assert.ok(falling.length > 1 && falling.every(p => p.kind === 'glass'));
  assert.ok(!debug.sweep(hits[0].x, 400, hits[0].x, 0, 0));
  debug.step(4.8);
  assert.ok(hits[1]?.car && hits[1].damage > 0);
  assert.equal(falling.length, 0);
  assert.equal(start('crystal', rig(true), rig(false)).ter.solids.length, count);
}

// 破坏层重算地面和掩体后，屋架仍保持世界高度。两次重建不能把天窗跟着玻璃地板压下来。
{
  const b = start('crystal', rig(true), rig(false)), { ter } = b;
  const ray = () => debug.sweep(843, 400, 843, 0, 0);
  const y = ray().y;
  for (let n = 0; n < 2; n++) {
    SA.TerrainDamage.impact(ter, 'cannon_heavy', 843);
    assert.ok(ter.damage.revision && Math.abs(ray().y - y) < 0.01);
  }
}

// 碎片从窗洞落到最先接触的实体上，移开车辆或在上方加一块挡板都能免伤。
for (const mode of ['roof', 'away', 'cover']) {
  const b = start('crystal', rig(true), rig(false)), { ter, p } = b;
  debug.place('p', mode === 'away' ? 472 : 840); debug.step(0.2);
  const hp = () => { let n = 0; SA.V.each(p.v, cell => { n += cell.hp; }); return n; };
  const hit = debug.sweep(843, 400, 843, 0, 0), before = hp();
  ter.works.impact(b.e, 'mortar', hit);
  if (mode === 'cover') ter.solids.push({ x0: 755, x1: 946, y0: 282, y1: 295, kind: 'iron' });
  debug.step(0.1); assert.equal(hp(), before);
  debug.step(2);
  assert.equal(ter.works.falling.length, 0);
  assert.equal(hp() < before, mode === 'roof');
}
// 两侧各走一遍三块玻璃。双组腿可全程踩铁梁，单组腿在触不到岸时允许踏实完整玻璃。
for (const heavy of [true, false]) for (const dir of [-1, 1]) {
  const v = vehicle(env, true, heavy), other = rig(false);
  const b = start('crystal', dir > 0 ? v : other, dir > 0 ? other : v), s = dir > 0 ? b.p : b.e;
  debug.place(s.side, 640 - dir * 652);
  b.replayDriver = a => { if (a === s) s.dir = dir; };
  let bridged = false;
  while (b.t < 12 && dir * (s.pivX - 640) < -131) {
    debug.step(1 / 60);
    assert.ok(s.support && !s.support.air && !s.dead && !b.done);
    const { points, lo, hi } = s.support;
    for (const g of b.ter.gaps) {
      const onGlass = points.some(p => p.load && p.x + p.spec.r > g.left && p.x - p.spec.r < g.right);
      if (heavy) assert.ok(!onGlass);
      if (lo < g.left && hi > g.right && !onGlass) bridged = true;
    }
  }
  assert.ok(bridged && b.t < 12);
}
console.log('水晶宫预瞄、破窗、穿窗实弹、落片遮挡、避让、重开和两侧跨梁通过。');
