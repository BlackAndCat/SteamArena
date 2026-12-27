'use strict';
// 诊断车仅检验正式规则算式；虚拟技能点不代表可达成长路线，也不写真实存档。
const assert = require('node:assert/strict');
const { SA } = require('../game-runtime').loadGame();
SA.go = () => {};
let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log('通过：' + name); }
  catch (error) { failed++; console.error('失败：' + name + '；' + error.message); }
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `实际 ${a}，期望 ${b}`);
const cells = (v, id) => { const out = []; SA.V.each(v, cell => { if (!id || cell.id === id) out.push(cell); }); return out; };
function car(id = 'cannon_s', hull = 'rocket', variant = null, mt = 1) {
  const v = SA.V.create('诊断车', hull);
  // 兼容包络只隔离摆放限制，仍保留指定车体的真实加成。
  v.hullLegacy = true;
  for (const [part, r, c] of [['track', 10, 4], ['track', 10, 6], ['track', 10, 8], ['track', 10, 10],
    ['boiler', 8, 4], ['helmet', 7, 4], ['plate', 9, 7], ['tank_tall', 8, 8], [id, 9, 10]]) {
    assert.ok(SA.V.place(v, part, r, c, part === id ? mt : 1).ok, '诊断件摆放失败：' + part);
  }
  if (variant) cells(v, 'track').forEach(cell => { cell.chassisVariant = variant; });
  return v;
}
function start(v, skills = {}) {
  SA.S.reset();
  // 直接装入正式技能树已有等级，跳过经济与前置，专门隔离战斗公式。
  SA.S.d.upgrades.driver = skills;
  SA.S.d.vehicle = v;
  const b = SA.Battle.debug.startSeeded({ mode: 'campaign', enemyVehicle: SA.V.clone(v), terrain: 'flat', frontGap: 1200 }, 4051);
  b.headless = true;
  assert.equal(b.p.isAI, false);
  return b;
}
// 各断言独立收集错误，耐久失败不能遮住持续伤害的回归证据。
for (const [variant, skill, bonus] of [['track:skirmish', 0, -0.09], [null, 0, 0.06],
  ['track:skirmish', 4, 0.15]]) {
  const v = car('cannon_s', 'rocket', variant), tracks = cells(v, 'track');
  tracks[0].hp = 1; tracks[1].hp = Math.floor(tracks[1].hp / 2);
  const source = SA.V.battleCopy(v), b = start(v, { dr_core: skill });
  check(`底盘正负耐久及带伤保底 ${variant}/${skill}`, () => {
    near(SA.V.buildBonuses(v).chassisHp || 0, variant ? -0.15 : 0);
    const actual = cells(b.p.v, 'track'), original = cells(source, 'track');
    actual.forEach((cell, i) => {
      assert.equal(cell.max, Math.max(1, Math.round(original[i].max * (1 + bonus))));
      assert.equal(cell.hp, Math.max(1, Math.round(original[i].hp * (1 + bonus))));
    });
  });
  check(`装甲和对手不吃履带变体 ${variant}/${skill}`, () => {
    const armor = cells(source, 'plate')[0];
    assert.equal(cells(b.p.v, 'plate')[0].max, Math.round(armor.max * (1.06 + skill * 0.06)));
    assert.equal(cells(b.e.v, 'track')[0].max, cells(source, 'track')[0].max);
  });
  check(`计分最大耐久与实装逐件一致 ${variant}/${skill}`, () => near(b.p.startHp, cells(b.p.v).reduce((sum, cell) => sum + cell.max, 0)));
}
check('零耐久增幅保持原值', () => {
  const v = car('cannon_s', 'drake'), base = SA.V.battleCopy(v), b = start(v);
  cells(b.p.v, 'track').forEach((cell, i) => assert.equal(cell.max, cells(base, 'track')[i].max));
});
for (const [id, mt] of [['steamjet', 1], ['steamjet', 3], ['flamer', 4], ['flamer', 5], ['cannon_s', 1], ['cannon_s', 5]]) for (const enhanced of [false, true]) {
  const v = car(id, 'drake', null, mt), b = start(v, enhanced ? { dr_core: 2, rapid: 2, mat_wootz: 1 } : {});
  const w = b.p.weapons[0], base = SA.modForVehicle(w.cell, b.p.v);
  const special = id === 'cannon_s' ? 1 : 1.18;
  const multiplier = special * (enhanced ? 1.12 * 1.12 * (mt === 5 ? 1.12 : 1) : 1);
  const field = id === 'cannon_s' ? 'dmg' : 'dmgPerSec';
  check(`正式伤害仅乘一次 ${id}/${mt}/${enhanced}`, () => near(w.m[field], base[field] * multiplier));
  check(`伤害加成不放大热量且不影响敌方 ${id}/${mt}/${enhanced}`, () => {
    near(w.m.heatPerSec || 0, base.heatPerSec || 0);
    near(w.m.heatToEnemy || 0, base.heatToEnemy || 0);
    near(b.e.weapons[0].m[field], SA.modForVehicle(b.e.weapons[0].cell, b.e.v)[field]);
  });
  check(`真实手操弹丸伤害 ${id}/${mt}/${enhanced}`, () => {
    b.aimScreen = [1100, 460]; b.keys.fire = true; b.keys.tap = true;
    for (let i = 0; i < 60 && !b.shots.some(shot => shot.from === b.p); i++) SA.Battle.debug.step(1 / 60);
    const shot = b.shots.find(item => item.from === b.p);
    assert.ok(shot, '未产生玩家弹丸');
    const tick = base.dmgPerSec && w.m.reload < 1 && w.m.heatPerSec ? w.m.reload : 1;
    near(shot.dmg, base[field] * multiplier * tick);
    near(shot.heatToEnemy, (base.heatToEnemy || 0) * tick);
  });
}
console.log(`成长公式检查：通过 ${passed}，失败 ${failed}`);
if (failed) process.exitCode = 1;
