// 工作台纯会话回归：目标隔离、导入原子性、给定四件分享码。
// 只在内存加载游戏规则，不写正式关卡配置。
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./game-runtime');
const Workbench = require('./workbench-session');

const { SA, context } = loadGame();
const code = 'SA3:' + Buffer.from(JSON.stringify({ name: '保底候选', cells: [
  { row: 8, col: 3, part: 'boiler' }, { row: 9, col: 2, part: 'helmet' },
  { row: 9, col: 5, part: 'cannon_m' }, { row: 10, col: 2, part: 'track' },
] })).toString('base64');
const session = Workbench.create();
const A = { kind: 'stage', id: '1,4' }, B = { kind: 'stage', id: '1,5' };
const original = SA.V.clone(SA.Camp.stage(0, 0).vehicle);
// 完整种子必须原样保留名称、材料、改装和变体；不使用仅保存布局的玩家分享码作为导出格式。
const seedCar = SA.V.clone(original);
seedCar.name = '完整种子回读';
let seedCell;
SA.V.each(seedCar, cell => { if (!seedCell) seedCell = cell; });
Object.assign(seedCell, { mt: 2, lv: 3 });
// 变体身份会被游戏规则规范化，使用注册过的腿部奖励实例验证合法外观与唯一身份。
const variant = SA.LEG_VARIANTS[0];
const variantCell = [0, 10, 4, variant.id, variant.mt, 2, { look: variant.look, unique: variant.key }];
const variantCar = SA.V.fromCells('变体种子', [variantCell]);
const variantSeed = Workbench.exportVehicle(variantCar, SA);
assert.strictEqual(JSON.parse(variantSeed).cells[0][6].look, variant.look);
assert.strictEqual(JSON.parse(variantSeed).cells[0][6].unique, variant.key);
assert.deepStrictEqual(JSON.parse(Workbench.exportVehicle(Workbench.parseVehicle(variantSeed, '', SA), SA)), JSON.parse(variantSeed));
const seedText = Workbench.exportVehicle(seedCar, SA);
const restoredSeed = Workbench.parseVehicle(seedText, '', SA);
assert.strictEqual(restoredSeed.name, seedCar.name);
assert.deepStrictEqual(JSON.parse(Workbench.exportVehicle(restoredSeed, SA)), JSON.parse(seedText), '完整种子的模块与材料等级变体不得丢失');
assert.strictEqual(Workbench.parseVehicle(seedText, '工作台车名', SA).name, '工作台车名', '显式车名继续优先');
session.select(A, original);
const imported = Workbench.parseVehicle(code, '保底候选', SA);
assert.strictEqual(Object.values(SA.V.countIds(imported)).reduce((a, b) => a + b, 0), 4);
assert.strictEqual(SA.V.stats(imported).canDeploy, true);
session.replace(imported);
const unfinished = Workbench.parseVehicle('[[0,3,4,"track"]]', '半成品', SA);
assert.strictEqual(SA.V.countIds(unfinished).track, 1);
assert.strictEqual(SA.V.stats(unfinished).canDeploy, false, '半成品允许导入继续编辑');
const rejectSave = SA.StageCars.validate({ cells: SA.StageCars.cellsOf(unfinished) }, 0, 0, unfinished);
assert.strictEqual(rejectSave.ok, false, '正式关卡仍拒绝未能出战的草稿');
for (const bad of ['', 'SA3:bad', 'SA2.bad', '{', '[[0,0,0,"copilot"]]', '[[0,0,0,"constructor"]]', '[[0,0,0,"不存在的模块"]]', '[[0,0,0,"track"],[0,0,0,"boiler"]]']) {
  assert.throws(() => session.replace(Workbench.parseVehicle(bad, '', SA)));
  assert.strictEqual(session.vehicle(), imported, '坏码不得更换当前车');
}
const savedA = SA.V.clone(session.requireTarget(A));
session.select(B, original);
assert.throws(() => session.requireTarget(A), /目标已改变/);
assert.strictEqual(SA.V.countIds(savedA).cannon_m, 1, 'A 的快照不受切关影响');
session.select({ kind: 'candidate', id: 'arena-1' }, imported);
assert.throws(() => session.requireTarget(A), /目标已改变/);
assert.strictEqual(session.requireTarget({ kind: 'candidate', id: 'arena-1' }), imported);
// 后台父页不加载 Camp。关卡结构不同的候选应拒绝，当前结构的记录按原索引读取。
const candidate = { version: 1, campaignLayout: SA.CAMPAIGN_LAYOUT - 1, records: [{ id: 'draft',
  record: { name: '候选', spec: { chapter: 0, stage: 1 }, cells: [] },
  parentKey: JSON.stringify([0, 1, []]), favorite: true }] };
context.localStorage.getItem = key => key === 'steam_arena_evolve_arena_v1' ? JSON.stringify(candidate) : null;
SA.Camp = undefined;
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/evolve-arena.js'), 'utf8'), context, { filename: 'js/evolve-arena.js' });
assert.throws(() => SA.EvolveArena.get('draft'), /格式不正确/);
candidate.campaignLayout = SA.CAMPAIGN_LAYOUT;
const restored = SA.EvolveArena.get('draft');
assert.strictEqual(restored.record.spec.stage, 1);
assert.strictEqual(JSON.parse(restored.parentKey)[1], 1);
console.log('工作台会话目标与四件导入检查通过');
