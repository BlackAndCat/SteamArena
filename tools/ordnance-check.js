// 同一发从兵群到车件的实射回归。仅在隔离战场布置靶位，不改模块表或正式存档。
'use strict';
const assert = require('node:assert/strict');
const { SA, debug, api } = require('./terrain-check').lab();
const vehicle = () => SA.V.fromCells('', [[10, 6, 'track'], [10, 8, 'track'],
  [8, 6, 'boiler'], [8, 8, 'cockpit'], [7, 7, 'mg_s']].map(p => [0, ...p, 2]));

// 穿透试验把目标放在同一条水平线上。用规则层事件核对每次实际扣血及爆心，保留战斗步的真实先后。
function range(id, hp, dmg, speed = 1200) {
  const b = debug.startSeeded({ mode: 'friendly', terrain: 'flat', mobs: [],
    sandboxVehicle: vehicle(), enemyVehicle: vehicle() }, 48);
  b.replayDriver = () => {};
  b.mobSystem.step = () => {}; // 固定离地靶，避免行走阶段将其落回路面。
  debug.place('p', 320);
  debug.place('e', 880);
  const [tx, y] = api.modCenter(b.e, 'body', 7, 7 + b.eShift);
  const actors = hp.map((health, i) => {
    const x = tx - 220 + i * 72;
    const m = b.bridge.spawnMob({ kind: 'soldier', x, spawnSide: 'right' });
    Object.assign(m, { x, y: y + 10, h: 24, w: 18, hp: health, armor: 0, angle: 0 });
    return m;
  });
  const x = actors.length ? actors[0].x - 20 : tx - 26;
  const shot = { from: b.p, to: b.e, weaponCell: { id }, weapon: { ...SA.MODULES[id] },
    x, y, originX: x, originY: y, vx: speed, vy: 0, g: 0, dmg, big: true };
  const impacts = [], hits = [], mobs = [];
  b.onEvent = (k, d) => {
    if (k === 'impact') impacts.push(d);
    if (k === 'hit') hits.push(d);
    if (k === 'mob' && d.damage) mobs.push(d);
  };
  b.shots.push(shot);
  return { b, shot, actors, impacts, hits, mobs, tx };
}

// 子步内先碰兵，另一端是下一个兵。幸存的后排只损失真实余量，不得复制初始伤害。
{
  const a = range('mg', [1, 1, 100], 20, 24000);
  debug.step(1 / 60);
  assert.deepEqual(a.mobs.map(d => d.id), a.actors.map(m => m.id));
  assert.deepEqual(a.mobs.slice(0, 2).map(d => d.damage), [1, 1]);
  assert(Math.abs(100 - a.actors[2].hp - ((20 - 1) * 0.68 - 1) * 0.68) < 1e-6);
  assert.equal(new Set(a.impacts.map(h => h.strike)).size, 1);
  assert(a.shot.done && a.shot.strike > 0);
}

// 幸存直击兵也只吃一遍爆风。没有从小兵和车辆两个入口各派一次。
{
  const a = range('mortar', [100], 20);
  debug.step(1 / 60);
  assert.deepEqual(a.mobs.map(d => d.cause), ['bullet', 'blast']);
  assert.equal(a.impacts.filter(h => h.splash).length, 1);
}

// 爆炸弹穿完最后一兵立即在出口引爆。没有沿原方向继续飞到远处或依赖镜头。
{
  const a = range('mortar', [1, 1], 80, 12000);
  a.b.e.dead = true;
  debug.step(1 / 60);
  assert.equal(a.impacts.length, 2);
  assert.equal(a.impacts.filter(h => h.splash).length, 1);
  assert(a.shot.done && Math.abs(a.shot.x - a.actors[1].x - 9) < 0.01);
}

// 穿兵后仍有活车，不能早炸。跨步重查车体，直接受击零件还可独立受一次爆风。
{
  const a = range('mortar', [1], 12);
  debug.step(1 / 60);
  assert(!a.shot.done && !a.impacts[0].splash);
  for (let i = 0; i < 20 && !a.shot.done; i++) debug.step(1 / 60);
  const gun = a.hits.filter(h => h.id === 'mg_s');
  assert.deepEqual(gun.map(h => h.source), ['through', 'splash']);
  assert(gun.every(h => h.strike === a.shot.strike));
  assert.equal(a.impacts.filter(h => h.splash).length, 1);
}
console.log('同发穿兵、实扣余量、末敌出口、跨步命中、单一爆风通过');

// 同一面甲、同一发入射预算。实心弹削弱甲面，爆炸弹在表面受阻而波及甲后部件。
function armored(id) {
  const target = SA.V.fromCells('', [[10, 6, 'track'], [10, 8, 'track'], [10, 10, 'track'],
    [8, 6, 'boiler'], [8, 8, 'cockpit'], [8, 10, 'armor_heavy'], [7, 8, 'mg_s']].map(p => [0, ...p, 1]));
  const b = debug.startSeeded({ mode: 'friendly', terrain: 'flat',
    sandboxVehicle: vehicle(), enemyVehicle: target }, 48);
  b.replayDriver = () => {};
  const [tx, y] = api.modCenter(b.e, 'body', 8, 10 + b.eShift);
  const x = tx - 36, weapon = SA.MODULES[id];
  const sh = { from: b.p, to: b.e, weaponCell: { id }, weapon, x, y, originX: x, originY: y,
    vx: 1100, vy: 0, g: 0, dmg: 64, big: true };
  const hits = [];
  b.shots.push(sh);
  b.onEvent = (type, d) => { if (type === 'hit') hits.push(d); };
  debug.step(1 / 60);
  return { hits, sh };
}
const solid = armored('cannon_heavy'), shell = armored('cannon_giant');
assert.equal(solid.hits.length, 1);
assert.equal(solid.hits[0].armor, 'through');
assert.equal(shell.hits[0].armor, 'stop');
assert(shell.sh.detonated && shell.sh.x === shell.sh.contact.x);
const face = shell.hits.filter(h => h.id === 'armor_heavy');
assert.deepEqual(face.map(h => h.source), ['projectile', 'splash']);
assert(solid.hits[0].damage > face[0].damage + face[1].damage);
assert(shell.hits.some(h => h.id === 'cockpit' && h.source === 'splash'));
assert(shell.hits.reduce((v, h) => v + h.damage, 0) > solid.hits[0].damage);
const blast = shell.hits.filter(h => h.source === 'splash');
assert.equal(new Set(blast.map(h => [h.layer, h.r, h.c].join())).size, blast.length);

// 实际兵身上爆炸。近处可毁栏杆与地表共用一次爆源，同帧第二发要能穿越已消失的栏杆。
{
  const b = debug.startSeeded({ mode: 'friendly', terrain: 'parade', mobs: [],
    sandboxVehicle: vehicle(), enemyVehicle: vehicle() }, 48);
  b.replayDriver = () => {};
  b.mobSystem.step = () => {};
  const rail = b.ter.solids.find(p => p.kind === 'rail');
  const x = rail.x0 - 20, y = rail.y0 + 6;
  const actor = b.bridge.spawnMob({ kind: 'soldier', x, spawnSide: 'right' });
  Object.assign(actor, { x, y: y + 4, h: 18, w: 16, angle: 0, hp: 104, armor: 0 });
  const impact = [];
  b.onEvent = (k, d) => { if (k === 'impact') impact.push(d); };
  function shot(id, px, vx) {
    const weapon = SA.MODULES[id];
    const sh = { from: b.p, to: b.e, x: px, y, vx, vy: 0, g: 0, dmg: weapon.dmg, big: true,
      originX: px, originY: y, weaponCell: { id }, weapon };
    b.shots.push(sh);
    return sh;
  }
  const first = shot('cannon_giant', x - 16, 1300);
  const second = shot('cannon_s', x - 16, 9000);
  const impactGround = SA.TerrainDamage.impact, marks = [];
  SA.TerrainDamage.impact = (...args) => { marks.push(args[2]); return impactGround(...args); };
  try { debug.step(1 / 60); }
  finally { SA.TerrainDamage.impact = impactGround; }
  assert(first.done && first.detonated && first.x === x + 8);
  assert.deepEqual(marks, [first.x]);
  assert(rail.hp === 0 && !b.ter.solids.includes(rail));
  assert(!second.done && second.x > rail.x1);
  assert.equal(impact.length, 1);
}
console.log('厚甲与内构分工、爆风逐件去重、地面单次响应、同帧破口通过');
