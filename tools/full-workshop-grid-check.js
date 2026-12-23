// 完整车间回归：只使用手工夹具和规则校验，不产车、不运行进化或对局。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const evolve = require('./evolve');
const Workbench = require('./workbench-session');

function run() {
  const { SA, context } = evolve.loadGame();
  const plain = value => JSON.parse(JSON.stringify(value));
  const full = { cols: 8, rows: 6 };
  const checkGrid = value => assert.deepEqual(plain(value), full);
  const configFile = path.join(__dirname, '../config/stage-cars.json'), before = fs.readFileSync(configFile);

  // 新档、重开、旧档的小车间和旧车辆 lim 都在规则加载时归一，不依赖打开编辑器。
  SA.S.load();
  checkGrid(SA.S.d.camp.grid); checkGrid(SA.S.d.vehicle.lim);
  const saved = plain(SA.S.d);
  saved.camp.grid = { cols: 4, rows: 3 }; saved.vehicle.lim = { cols: 5, rows: 3 };
  context.localStorage.getItem = () => JSON.stringify(saved);
  SA.S.load();
  checkGrid(SA.S.d.camp.grid); checkGrid(SA.S.d.vehicle.lim); checkGrid(SA.Camp.grid());
  const modules = plain(SA.S.d.camp.mods), material = SA.S.d.camp.mat;
  SA.Camp.applyUnlock({ grid: { cols: 5, rows: 4 } }, true);
  checkGrid(SA.S.d.camp.grid); checkGrid(SA.S.d.vehicle.lim);
  assert.deepEqual(plain(SA.S.d.camp.mods), modules); assert.equal(SA.S.d.camp.mat, material);
  SA.S.d.vehicle.lim = { cols: 4, rows: 3 };
  SA.Camp.syncLim(); checkGrid(SA.S.d.vehicle.lim);
  SA.S.reset(); checkGrid(SA.S.d.camp.grid); checkGrid(SA.S.d.vehicle.lim);

  // 全部正式关卡沿用完整车间，不以停用进化器的旧预算表决定实际能否出战。
  let stages = 0, planned = 0, unconfigured = 0, missingRules = 0;
  SA.CAMPAIGN.forEach((chapter, ci) => chapter.stages.forEach((stage, si) => {
    if (stage.unfinished) return;
    const actual = SA.Camp.stage(ci, si);
    assert(actual?.vehicle, `${ci}:${si} 正式关卡缺车`);
    checkGrid(actual.vehicle.lim);
    assert(SA.V.stats(actual.vehicle).canDeploy, `${ci}:${si} 正式车不能出战`);
    stages++;
  }));
  assert.strictEqual(stages, 34);
  let number = 0;
  SA.CAMPAIGN_MAP.chapters.forEach((chapter, ci) => chapter.stages.forEach((stage, si) => {
    number++;
    if (number > 15) {
      // 后19关已有正式手工车，但旧进化器没有逐关规格。任何其它异常仍然使检查失败。
      const expected = new RegExp(`第 ${ci + 1} 章第 ${si + 1} 关缺少构筑规则`);
      assert.throws(() => evolve.stageSpec(SA, ci, si), expected);
      assert.throws(() => evolve.previewStageSpec(SA, ci, si), expected);
      unconfigured++; missingRules++;
    } else {
      const actual = evolve.stageSpec(SA, ci, si), preview = evolve.previewStageSpec(SA, ci, si);
      checkGrid(actual.grid); checkGrid(preview.grid);
      assert.deepEqual(preview.requiredModules, actual.requiredModules);
      assert(actual.requiredModules.every(id => actual.allowedModules.includes(id)), '首胜奖励必须符合该关材料上限');
      planned++;
    }
  }));
  assert.strictEqual(number, 34);
  assert.strictEqual(planned, 15);
  assert.strictEqual(unconfigured, 19);
  assert.strictEqual(missingRules, 19);

  // 第七关已能正常预演。在隔离数据中故意放入越级巨炮，仍须被正式和预演入口同时拒绝。
  const invalid = { ...SA, StageCars: { ...SA.StageCars, merge(base, ci, si) {
    const stage = SA.StageCars.merge(base, ci, si);
    return ci === 1 && si === 3 ? { ...stage, rewardItems: [{ id: 'cannon_giant' }] } : stage;
  } } };
  for (const read of [evolve.stageSpec, evolve.previewStageSpec])
    assert.throws(() => read(invalid, 1, 3), /第 2 章第 4 关奖励模块 cannon_giant 未解锁或最低材料超过上限/);

  // 整体移到旧限位之外仍保留原四件模块与连接，作为满格边缘的合法夹具。
  const cells = SA.StageCars.cellsOf(SA.S.starterVehicle()).map(cell => [cell[0], cell[1], cell[2] - 7, ...cell.slice(3)]);
  const edge = SA.V.fromCells('AI生成·满格回归夹具', cells);
  checkGrid(edge.lim); assert(SA.V.stats(edge).canDeploy);
  const spec = { grid: full, allowedModules: cells.map(cell => cell[3]), allowedMaterials: [1], mat: 1,
    requiredModules: [], budget: SA.V.stats(edge).value };
  assert(evolve.legalVehicle(SA, edge, spec));
  const conditions = evolve.constructionConditions(SA, edge, spec);
  assert(Object.values(conditions).every(Boolean));
  assert(!evolve.constructionConditions(SA, edge, { ...spec, budget: spec.budget - 1 }).budget);
  assert(!evolve.constructionConditions(SA, edge, { ...spec, allowedModules: ['track'] }).modulePool);
  assert(!evolve.constructionConditions(SA, edge, { ...spec, allowedMaterials: [2] }).materials);
  assert(!evolve.constructionConditions(SA, edge, { ...spec, requiredModules: ['harpoon'] }).reward);
  assert(!SA.V.placeCheck(edge, 'boiler', 8, SA.K.COLS - 1).ok, '跨右边界仍拒绝');
  assert(!SA.V.placeCheck(edge, 'boiler', SA.K.ROWS - 1, 4).ok, '跨底边界仍拒绝');
  const overflow = SA.V.clone(edge); overflow.body[8][15] = SA.newCell('boiler');
  assert(!evolve.constructionConditions(SA, overflow, spec).grid);
  const broken = SA.V.fromCells('无动力夹具', cells.filter(cell => cell[3] !== 'boiler_s'));
  assert(!evolve.constructionConditions(SA, broken, spec).construction);

  // 底层显式限位仍可供工具负例使用，实际加载与工作台输入则解除旧限位。
  const legacy = SA.V.clone(edge); legacy.lim = { cols: 4, rows: 3 };
  assert(!SA.V.stats(legacy).canDeploy);
  checkGrid(SA.V.migrate(legacy).lim);
  assert(SA.V.stats(legacy).canDeploy);
  checkGrid(Workbench.parseVehicle(JSON.stringify({ name: edge.name, cells, lim: { cols: 5, rows: 3 } }), '', SA).lim);
  // 使用当前开发版的序章首关，所有工作台操作仅发生在测试 VM 内。
  SA.Camp.dev.loadStageCar(0, 0); checkGrid(SA.S.d.camp.grid); checkGrid(SA.S.d.vehicle.lim);
  SA.UI.topbar = () => {}; // 无画面规则回归不初始化界面像素资源。
  SA.Camp.dev.exitDesign(); checkGrid(SA.S.d.camp.grid); checkGrid(SA.S.d.vehicle.lim);
  assert(before.equals(fs.readFileSync(configFile)), '不能改写用户手工关卡数据');
  assert.equal(SA.K.COLS, 16); assert.equal(SA.K.ROWS, 12);
  return { grid: full, subgrid: [16, 12], stages, planned, unconfigured, missingRules,
    excessMaterialRejected: true, oldSave: true,
    legacyReward: true, edgeLegal: true, physicalOverflowRejected: true, otherRulesPreserved: true };
}

if (require.main === module) console.log(JSON.stringify(run()));
module.exports = { run };
