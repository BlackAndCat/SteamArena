'use strict';
// 诊断车只校验战斗公式，不代表可达成长路线；所有存档和技能均留在独立 VM。
const assert = require('node:assert/strict');
const { SA } = require('../game-runtime').loadGame();
SA.go = () => {};
const debug = SA.Battle.debug, tick = () => debug.step(1 / 60);
const entries = (v, id) => { const out = []; SA.V.each(v, (cell, r, c) => { if (cell.id === id) out.push({ cell, r, c }); }); return out; };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `实际 ${a}，期望 ${b}`);
const failures = [], samples = [];
let passed = 0;
function check(name, fn) { try { fn(); passed++; } catch (error) { failures.push({ name, reason: error.message }); } }
function car(mt, hull = 'rocket') {
  const v = SA.V.create('诊断车', hull); v.hullLegacy = true;
  for (const c of [4, 6, 8, 10]) assert.ok(SA.V.place(v, 'track', 10, c).ok);
  for (const [id, r, c] of [['mine_layer', 8, 4], ['boiler', 8, 8], ['helmet', 7, 8]])
    assert.ok(SA.V.place(v, id, r, c, id === 'mine_layer' ? mt : 1).ok);
  return v;
}
/** 每枚雷都由真实倒车、机构开闸和重力落地生成，不直接写入雷对象。 */
function deploy(mt, fixture, enemy = false) {
  SA.S.reset(); SA.S.d.upgrades.driver = fixture.driver || {}; SA.S.d.upgrades.workshop = fixture.workshop || {};
  SA.S.d.vehicle = car(mt, fixture.hull);
  const b = debug.startSeeded({ mode: 'campaign', enemyVehicle: car(mt, fixture.hull), terrain: 'flat', frontGap: 600 }, 4051);
  b.headless = true;
  const owner = enemy ? b.e : b.p, target = enemy ? b.p : b.e;
  // 给受击底盘充足耐久，防止过量伤害截断；不改材质、护甲或任何输出倍率。
  entries(target.v, 'track').forEach(({ cell }) => { cell.hp = cell.max = 10000; });
  if (!enemy) { b.e.moveT = 1000; b.e.goalX = b.e.x; b.e.hold = true; b.keys.left = true; }
  for (let i = 0; i < (enemy ? 1800 : 180) && !b.mines.some(m => m.from === owner) && !b.ending; i++) tick();
  const mine = b.mines.find(m => m.from === owner);
  assert.ok(mine, '未产生真实倒车地雷');
  assert.strictEqual(mine.from, owner, '地雷所属方不正确');
  assert.ok(enemy ? owner.vx > 0 : owner.vx < 0, '落雷时车辆没有实际倒车');
  b.keys.left = false;
  // 敌方进入长驾驶指令保持，防止后续布雷干扰这枚雷的单次结算。
  b.e.moveT = 1000; b.e.goalX = b.e.x; b.e.hold = true;
  for (const side of [b.p, b.e]) entries(side.v, 'mine_layer').forEach(({ cell }) => { cell.nextMine = 1000; });
  // 原始落点保持不动；分开双方后等待自然落地，再把目标接地履带移到雷上。
  owner.x += enemy ? 450 : -450; owner.homeX = owner.goalX = owner.x;
  for (let i = 0; i < 60; i++) tick();
  assert.ok(b.mines.includes(mine), '未压雷前地雷消失');
  const front = entries(target.v, 'track').at(-1);
  target.x += mine.x - debug.cellCenter(enemy ? 'p' : 'e', front.r, front.c)[0];
  target.homeX = target.goalX = target.x; target.vx = 0;
  const hp = front.cell.hp, before = owner.dealt, ownerTaken = owner.taken;
  tick();
  const loss = hp - front.cell.hp;
  assert.ok(!b.mines.includes(mine), '压雷后没有移除地雷');
  assert.ok(loss > 0, '压雷没有扣除底盘耐久');
  near(loss, SA.armorCut(SA.mod(front.cell), mine.damage));
  near(owner.dealt - before, loss);
  near(owner.taken, ownerTaken);
  const after = front.cell.hp; tick(); near(front.cell.hp, after);
  return { damage: mine.damage, loss, base: SA.mod(entries(owner.v, 'mine_layer')[0].cell).mineDamage };
}
/** 四组开关分别取皆关、仅甲、仅乙、皆开；间接驾驶员倍率继续封顶 45%。 */
const families = [
  ['全伤', 1, { driver: { dr_core: 2 } }, { hull: 'royal_sovereign' }],
  ['车体特种与间接', 1, { hull: 'drake' }, { driver: { ordnance: 5 } }],
  ['车体间接与间接', 1, { hull: 'agincourt' }, { driver: { ordnance: 5 } }],
  ['工坊与驾驶员材质5', 5, { workshop: { ws_wootz: 2 } }, { driver: { mat_wootz: 2 } }],
  ['工坊与驾驶员材质6', 6, { workshop: { ws_aether: 2 } }, { driver: { mat_aether: 2 } }],
  ['驾驶员材质5与间接', 5, { driver: { mat_wootz: 2 } }, { driver: { ordnance: 5 } }],
  ['驾驶员材质6与间接', 6, { driver: { mat_aether: 2 } }, { driver: { ordnance: 5 } }]
];
for (const [name, mt, a, b] of families) for (const mask of [0, 1, 2, 3]) {
  const enabled = [mask & 1 ? a : {}, mask & 2 ? b : {}];
  const fixture = { hull: 'rocket', driver: {}, workshop: {} };
  for (const option of enabled) { if (option.hull) fixture.hull = option.hull; Object.assign(fixture.driver, option.driver); Object.assign(fixture.workshop, option.workshop); }
  check(`${name}/${mask}`, () => {
    const result = deploy(mt, fixture), bonus = SA.V.buildBonuses(SA.S.d.vehicle), effect = SA.S.upgradeEffect;
    // 工坊和驾驶员同类材质加成先相加，再按正式材质上限封顶，不能分别相乘。
    const material = mt === 5 ? Math.min(1, effect('wootzDmg')) : mt >= 6 ? Math.min(1.2, effect('aetherDmg')) : 0;
    const expected = result.base * (1 + Math.min(0.6, effect('allDmg'))) * (1 + (bonus.allDmg || 0)) *
      (1 + (bonus.specialDmg || 0)) * (1 + (bonus.indirectDmg || 0)) *
      (1 + material) * (1 + Math.min(0.45, effect('indirectDmg')));
    samples.push({ name, mask, actual: result.damage, expected }); near(result.damage, expected);
  });
}
check('敌方真实倒车地雷不继承玩家全部加成', () => {
  const result = deploy(6, { hull: 'agincourt', workshop: { ws_aether: 5 }, driver: { dr_core: 5, mat_aether: 5, ordnance: 5 } }, true);
  near(result.damage, result.base);
});
console.log(JSON.stringify({ passed, failed: failures.length, failures, samples }, null, 2));
if (failures.length) process.exitCode = 1;
