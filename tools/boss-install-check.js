// 核对展览室确认的构筑实际进入主线、序战与支线，且作者后续保存始终优先。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { loadGame } = require('./game-runtime');
const { SA } = loadGame();
SA.S.load();
SA.go = () => {};
const original = JSON.parse(fs.readFileSync(require.resolve('../config/stage-cars.json'), 'utf8'));
const saved = JSON.stringify(SA.STAGE_CARS);
const layout = v => JSON.stringify(SA.V.layout(v));
const names = v => SA.V.stats(v).byId;
let main = 0, side = 0;
for (const [id, cells] of Object.entries(SA.BOSS_FITTINGS)) {
  const expected = SA.V.fromCells(id, cells);
  let actual;
  if (id.includes(':')) {
    const [ci, si] = id.split(':').map(Number);
    actual = SA.StageCars.vehicle(SA.StageCars.get(ci, si), id);
    // 晋级赛会另升材质，但作者坐标和武器数量必须一致。
    const promoted = SA.V.clone(expected), tier = SA.Camp.stage(ci, si).challenge.promotion;
    if (tier) SA.V.each(promoted, cell => { cell.id = SA.materialId(cell.id, tier); cell.mt = tier; });
    assert.deepEqual(JSON.stringify(names(SA.Camp.stage(ci, si).vehicle)), JSON.stringify(names(promoted)), id);
    main++;
  } else {
    const ep = SA.Side.find(id).ep;
    // 正式支线会按遭遇编号绑定车体，预期布局也要带上相同的车体身份。
    SA.V.assignHull(expected, 'side:' + id);
    actual = SA.Side.vehicle(ep);
    side++;
  }
  assert.equal(layout(actual), layout(expected), id + ' 应使用确认的完整布局');
  assert(SA.V.stats(actual).canDeploy, id + ' 应可出战');
  assert.equal(SA.StageCars.cellsOf(actual).length, cells.length, id + ' 不能丢失重叠组件');
}
assert.equal(main, 8);
assert.equal(side, 7);
assert.equal(JSON.stringify(SA.STAGE_CARS), saved, '载入新构筑不能写回作者记录');
assert.equal(JSON.stringify(SA.STAGE_CARS), JSON.stringify(original));

// 真实序战入口必须携带新女王号，而不是另存的一台旧演示车。
SA.Battle.start = SA.Battle.startState;
SA.CampUI.openingDuel();
const queen = SA.Battle.debug.B.e.v;
assert.equal(SA.StageCars.cellsOf(queen).length, 33);
assert.equal(names(queen).mortar_s, 2);
assert.equal(names(queen).cannon_heavy, 2);
assert.equal(names(queen).cannon_giant, 1);

// 组件存在之外，还需通过真实 AI、射界和装填验证三种女王武器都能射击。
const queenStage = SA.Camp.stage(5, 5), fired = new Set();
SA.Battle.simulate({ p: queenStage.vehicle, e: queenStage.vehicle, pStyle: 'turtle', pAim: 0.5,
  eStyle: queenStage.style, eAim: queenStage.aim, eBoss: true, eTactic: queenStage.challenge.tactic,
  terrain: queenStage.terrain, seed: 29,
  onEvent(type, event) { if (type === 'fire' && !event.p) fired.add(event.id); } });
for (const id of ['mortar_s', 'cannon_heavy', 'cannon_giant']) assert(fired.has(id), '女王实际未开火 ' + id);

// 没有作者记录的后期 Boss 与已有记录的前期 Boss 都允许下次保存覆盖。
for (const id of ['1:2', '5:5']) {
  const [ci, si] = id.split(':').map(Number);
  const old = SA.STAGE_CARS.records[id];
  const active = SA.StageCars.get(ci, si);
  const replacement = SA.StageCars.makeRecord(ci, si, active, SA.Camp.stage(0, 0).vehicle);
  SA.STAGE_CARS.records[id] = replacement;
  assert.equal(layout(SA.StageCars.vehicle(SA.StageCars.get(ci, si))), layout(SA.StageCars.vehicle(replacement)), id + ' 后续保存应优先');
  if (old) SA.STAGE_CARS.records[id] = old;
  else delete SA.STAGE_CARS.records[id];
}
assert.equal(JSON.stringify(SA.STAGE_CARS), saved);
console.log('15 辆确认构筑、序战新女王、作者原稿与后续保存覆盖检查通过。');
