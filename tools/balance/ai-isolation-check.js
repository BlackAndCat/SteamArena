// 固定对打只比较两份给定车辆。玩家存档、损毁刷新或左右换边不得给任一台 AI 追加成长。
// node tools/balance/ai-isolation-check.js
'use strict';
const assert = require('node:assert/strict');
const { SA } = require('../game-runtime').loadGame();
const { S, V, Battle } = SA;
SA.go = () => {};
S.reset();
const starter = S.starterVehicle();
const levels = { dr_core: 4, precision: 3, rapid: 5, surge_fire: 3, steam: 4, armor: 3, brawler: 4, emergency_vent: 3 };

// 诊断技能仅用来发现误读。记录每次存档查询，即便该局最终没有受益也能查出跨阵营读取。
const calls = new Set();
for (const name of ['upgradeEffect', 'upgradeLevel']) {
  const original = S[name];
  S[name] = (...args) => { calls.add(args.at(-1)); return original(...args); };
}
function simulate(driver, mirror, destroy) {
  S.d.upgrades.driver = driver;
  const events = [], rebuild = [];
  let checked = false;
  const result = Battle.simulate({ p: starter, e: starter, seed: 613, terrain: 'flat', frontGap: 430, mirror,
    onEvent(type, data, t) {
      const b = Battle.debug.B;
      if (type === 'systems' && !checked) {
        checked = true;
        assert(b.p.isAI && b.e.isAI);
        if (destroy) {
          // 失去机枪时锅炉仍完好，重建不应突然取得驾驶员供汽或车体加成。
          const side = b[destroy], gun = side.weapons[0], before = side.supply;
          Battle.debug.damage(destroy, gun.r, gun.c, gun.layer, 100000);
          assert.equal(side.weapons.length, 0);
          rebuild.push([before, side.supply, Object.keys(side.buildBonuses)]);
        }
      }
      if (['fire', 'vent_burst', 'surge_burst', 'hit', 'break'].includes(type)) events.push([t, type, data.p, data.id, data.damage]);
    } });
  assert(checked);
  if (destroy) assert.deepEqual(rebuild, [[30, 30, []]], 'AI 战损后继承了存档或车体成长');
  return { events, result };
}

for (const mirror of [false, true]) for (const destroy of ['p', 'e', null]) {
  const standard = simulate({}, mirror, destroy);
  assert.deepEqual(simulate(levels, mirror, destroy), standard, '相同种子下玩家专精改变了双 AI 对局');
}
assert.deepEqual([...calls], [], '固定车对打不应读取任何驾驶员或工坊专精');

// 再从真人开战，验证正向路径没有因修复 AI 样本而丢失，手动泄压仍正常触发四秒增压。
S.d.vehicle = V.clone(starter);
S.d.upgrades.driver = levels;
const b = Battle.debug.startSeeded({ mode: 'campaign', enemyVehicle: V.clone(starter), terrain: 'flat' }, 613);
assert.equal(b.p.supply, 30 * 1.48);
assert.equal(b.e.supply, 30);
assert.equal(b.p.ventCharges, 2);
b.p.heat = 3000;
assert(Battle.vent());
assert.equal(b.p.ventSurgeUntil, 4);
assert.equal(b.p.ventCharges, 1);
const gun = b.p.weapons[0];
Battle.debug.damage('p', gun.r, gun.c, gun.layer, 100000);
assert.equal(b.p.supply, 30 * 1.48);
assert(calls.has('steamSupply') && calls.has('emergency_vent'));
console.log('双方 AI 同种子换边、毁件重建和真人专精检查通过');
