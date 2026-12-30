// 对全部独立图纸重放混合弹着，验证局部材料许可、限深与跨场隔离。真实弹道另见 terrain-damage-check。
'use strict';
const assert = require('node:assert/strict');
const { SA, rig, start, api } = require('./terrain-check').lab();
const fields = [...Object.keys(SA.TERRAINS), 'quarry', 'ridge', 'short', 'wide', 'original', 'notch', 'deep',
  'spur', 'basin', 'wall', ...['dirt', 'grass', 'mud', 'snow', 'marsh', 'stone', 'ice'].map(s => 'lane-' + s)];
const rigid = new Set(['tower', 'clock', 'pumphouse', 'balance', 'engine', 'express', 'channel']);
const weapons = ['mg_s', 'cannon_s', 'mortar', 'cannon_heavy', 'flamer', 'siege_cannon', 'mine_layer', 'harpoon'];
const D = SA.TerrainDamage;
assert.equal(new Set(fields).size, 55);
assert(weapons.every(id => SA.MODULES[id]));
let columns = 0;
for (const id of fields) {
  const p = rig(false), e = rig(true), t = start(id, p, e).ter;
  assert.equal(t.id, id);
  assert.equal(!t.damage, rigid.has(id), id);
  const lo = t.bounds?.left ?? 0, hi = t.bounds?.right ?? t.len;
  const xs = Array.from({ length: 101 }, (_, i) => lo + (hi - lo) * (i + 0.5) / 101);
  const initial = xs.map(x => api.groundAt(x));
  // 各场用同样的相对落点和衰减序列。首发轻弹单独核对，之后反复挖到饱和。
  D.impact(t, 'mg_s', xs[50]);
  assert.deepEqual(xs.map(x => api.groundAt(x)), initial, id);
  for (let i = 1; i < 300; i++) {
    const x = xs[i * 37 % xs.length];
    D.impact(t, weapons[i % weapons.length], x, [1, 0.935, 0.4][i % 3]);
    assert(Number.isFinite(api.groundAt(x)), id + ' 地面高度异常');
  }
  if (rigid.has(id) || id === 'cutwater') assert.deepEqual(xs.map(x => api.groundAt(x)), initial, id);
  else assert(t.damage.grid?.some(p => p.depth > 0), id + ' 全场不可挖');
  for (const p of t.damage?.grid || []) {
    assert(p.depth >= 0 && p.depth <= p.limit + 1e-6, id + ' 超过地层许可 ' + p.x);
    if (id === 'spur' && p.x >= t.x0 + 15.25 * 48 && p.x < t.x0 + 17.25 * 48) assert.equal(p.limit, 0);
    if (id === 'basin' && p.x >= t.x0 && p.x < t.x0 + t.len) assert.equal(p.limit, 32);
    columns++;
  }
  start(id, p, e);
  assert.deepEqual(xs.map(x => api.groundAt(x)), initial, id + ' 重开沿用了旧轮廓');
}
console.log(fields.length, '场', fields.length * 300, '次混合弹着，复核', columns, '列限深及全部初始轮廓');
