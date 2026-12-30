/*
 * 关卡车资料保存回归：晚期原始车若已有构筑问题，改名字和驾驶员仍可保存；
 * 对模块清单的非法修改必须继续被拦截。仅在独立 VM 中运行，不写项目关卡文件。
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./game-runtime');

async function run() {
  const { SA, context } = loadGame();
  // 无界面夹具要载入真实像素 UI 依赖，才能覆盖退出关卡车设计模式的完整路径。
  for (const file of ['ui-skins.js', 'ui-px.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file), 'utf8'), context, { filename: 'js/' + file });
  context.document.documentElement.style.setProperty = () => {};
  // 保存接口只由内存响应，检查真实请求格式而不写项目配置。
  context.fetch = async (url, options) => {
    assert.strictEqual(url, '/__stage-cars/save');
    assert.strictEqual(options.method, 'POST');
    const packet = JSON.parse(options.body);
    assert(packet.record);
    assert.strictEqual(packet.workbenchVersion, 1);
    assert.strictEqual(packet.target.kind, 'stage');
    assert.strictEqual(packet.target.id, packet.record.id);
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  SA.S.reset();
  // 晋级战会临时提升出场副本的材料。构造和读取原稿都在设计台内完成，避免把升材误当作资料修改。
  SA.Camp.dev.designMode();
  // 在内存里把末关换成一台带悬空甲片、有熟铁件的原车，复现「原车已有构筑问题」
  const keys = SA.StageCars.targetKeys(), [ci, si] = keys[keys.length - 1].split(':').map(Number);
  const brokenCar = SA.V.clone(SA.Camp.stage(ci, si).vehicle);
  assert(!SA.V.occ(brokenCar, 'body')[0][0], '左上角被占，放不下悬空甲片');
  brokenCar.body[0][0] = SA.newCell('plate', 1);
  let upgraded = false;
  SA.V.each(brokenCar, cell => {
    if (!upgraded && cell.id !== 'plate' && SA.minMt(cell.id) <= 1 && SA.maxMt(cell.id) >= 2) { cell.mt = 2; SA.fixCell(cell); upgraded = true; }
  });
  SA.STAGE_CARS.records[`${ci}:${si}`] = { ...SA.StageCars.get(ci, si), cells: SA.StageCars.cellsOf(brokenCar), code: SA.V.encode(brokenCar) };
  SA.StageCars.applyToCampaign();
  const original = SA.Camp.stage(ci, si);
  const baseline = SA.StageCars.makeRecord(ci, si, original, original.vehicle);
  assert(!SA.StageCars.validate(baseline, ci, si, original.vehicle).ok, '末关原始车应能复现已有构筑问题');

  SA.S.d.vehicle = SA.V.clone(original.vehicle);
  SA.S.d.vehicle.name = '独立车名回归';
  const saved = await SA.Camp.dev.saveStageCar(ci, si, { name: '末关资料回归', vehicleName: '独立车名回归', pilot: '测试驾驶员', style: 'rookie', repairFree: true });
  assert.strictEqual(saved.record.name, '末关资料回归');
  assert.strictEqual(saved.record.vehicleName, '独立车名回归');
  assert.strictEqual(saved.record.pilot, '测试驾驶员');
  assert.strictEqual(saved.record.style, 'rookie');
  assert.strictEqual(saved.record.repairFree, true);
  assert(saved.warnings.some(x => x.includes('沿用原关卡车已有问题')));
  assert.strictEqual(JSON.stringify(saved.record.cells), JSON.stringify(baseline.cells));
  assert.strictEqual(SA.StageCars.get(ci, si).name, '末关资料回归');
  assert.strictEqual(SA.Camp.stage(ci, si).name, original.challenge.name);
  assert.strictEqual(SA.Camp.stage(ci, si).style, 'rookie');
  assert.strictEqual(SA.Camp.stage(ci, si).repairFree, true);
  assert.strictEqual(SA.Camp.stage(ci, si).vehicle.name, '独立车名回归');
  assert.strictEqual(SA.Camp.dev.loadStageCar(ci, si).vehicle.name, '独立车名回归');
  // 保存的作者奖励可以额外追加，清空作者奖励后仍需发放挑战保底。
  const rewardBase = SA.Camp.stage(0, 1);
  const rewardItems = [{ id: 'plate', count: 3, mt: 1 }, { id: 'tank_s', count: 2, mt: 1 }];
  const rewardRecord = SA.StageCars.makeRecord(0, 1, rewardBase, rewardBase.vehicle,
    { rewardItems, rewardMoney: false, victoryRepairFree: true });
  assert.strictEqual(JSON.stringify(rewardRecord.rewardItems), JSON.stringify(rewardItems));
  assert.strictEqual(rewardRecord.rewardMoney, false);
  assert.strictEqual(rewardRecord.victoryRepairFree, true);
  SA.STAGE_CARS.records['0:1'] = rewardRecord;
  assert.strictEqual(JSON.stringify(SA.StageCars.merge(rewardBase, 0, 1).rewardItems), JSON.stringify(rewardItems));
  assert.strictEqual(SA.StageCars.merge(rewardBase, 0, 1).rewardMoney, false);
  assert.strictEqual(SA.StageCars.merge(rewardBase, 0, 1).victoryRepairFree, true);
  const cleared = SA.StageCars.makeRecord(0, 1, rewardBase, rewardBase.vehicle, { rewardItems: [] });
  SA.STAGE_CARS.records['0:1'] = cleared;
  assert.deepStrictEqual(Array.from(cleared.rewardItems), []);
  assert.strictEqual(JSON.stringify(SA.StageCars.merge(rewardBase, 0, 1).rewardItems), JSON.stringify([rewardBase.challenge.gift]));
  const completeReward = SA.StageCars.makeRecord(0, 0, SA.Camp.stage(0, 0), SA.Camp.stage(0, 0).vehicle);
  assert(Array.isArray(completeReward.rewardItems) && typeof completeReward.rewardMoney === 'boolean'
    && typeof completeReward.victoryRepairFree === 'boolean', '正式关卡记录必须保存完整奖励字段');
  SA.STAGE_CARS.records['0:1'] = rewardRecord;
  SA.S.reset();
  SA.S.d.camp.ch = 0; SA.S.d.camp.st = 1;
  const plateKey = SA.invKey('plate', 1), tankKey = SA.invKey('tank_s', 1);
  const plateBefore = SA.S.d.inv[plateKey] || 0, tankBefore = SA.S.d.inv[tankKey] || 0;
  SA.Camp.win();
  assert.strictEqual(SA.S.d.inv[plateKey], plateBefore + 3);
  assert.strictEqual(SA.S.d.inv[tankKey], tankBefore + 2);
  SA.S.settleBattle({ mode: 'campaign', replay: true, win: true, opts: { stageKey: '0,1' }, enemyName: '重打关卡车' });
  assert.strictEqual(SA.S.d.inv[plateKey], plateBefore + 3);
  assert.strictEqual(SA.S.d.inv[tankKey], tankBefore + 2);
  SA.STAGE_CARS.records['0:1'] = rewardRecord;
  const battleStart = SA.Battle.start;
  let battleOptions = null;
  SA.Battle.start = options => { battleOptions = options; };
  SA.S.d.camp.ch = ci; SA.S.d.camp.st = si;
  const entry = SA.S.arenaEntries('camp').find(item => item.key === `${ci},${si}`);
  assert.strictEqual(entry.name, original.challenge.name);
  assert(entry.title.includes(original.challenge.name));
  entry.start();
  assert.strictEqual(battleOptions.enemyName, original.challenge.name);
  assert.strictEqual(battleOptions.enemyVehicle.name, '独立车名回归');

  // 没有独立铭牌时仍用作者原名作为车名，挑战标题与战斗对手名称保持一致。
  const legacy = SA.StageCars.makeRecord(0, 0, SA.Camp.stage(0, 0), SA.Camp.stage(0, 0).vehicle, { name: '旧版关卡名' });
  delete legacy.vehicleName;
  SA.STAGE_CARS.records['0:0'] = legacy;
  SA.StageCars.applyToCampaign();
  SA.S.d.camp.ch = 0; SA.S.d.camp.st = 0;
  const oldEntry = SA.S.arenaEntries('camp').find(item => item.key === '0,0');
  assert.strictEqual(oldEntry.name, SA.CAMPAIGN[0].stages[0].challenge.name);
  oldEntry.start();
  assert.strictEqual(battleOptions.enemyName, oldEntry.name);
  assert.strictEqual(battleOptions.enemyVehicle.name, '旧版关卡名');
  SA.Battle.start = battleStart;

  const changed = SA.V.clone(SA.Camp.stage(ci, si).vehicle);
  let downgraded = false;
  SA.V.each(changed, cell => {
    if (!downgraded && cell.mt > 1) { cell.mt--; downgraded = true; }
  });
  assert(downgraded, '末关没有可降级材料，无法验证模块清单防线');
  const changedRecord = SA.StageCars.makeRecord(ci, si, SA.Camp.stage(ci, si), changed);
  const changedCheck = SA.StageCars.validate(changedRecord, ci, si, changed);
  assert.strictEqual(JSON.stringify(changedCheck.errors), JSON.stringify(SA.StageCars.validate(baseline, ci, si, original.vehicle).errors));
  assert.notStrictEqual(JSON.stringify(changedRecord.cells), JSON.stringify(baseline.cells));
  SA.S.d.vehicle = changed;
  await assert.rejects(SA.Camp.dev.saveStageCar(ci, si, { name: '不能保存的材料改动' }), /关卡车不能保存/);
  assert.strictEqual(SA.StageCars.get(ci, si).name, '末关资料回归');
  assert.strictEqual(SA.Camp.stage(ci, si).name, original.challenge.name);

  SA.S.d.vehicle = SA.V.create('非法新构筑');
  await assert.rejects(SA.Camp.dev.saveStageCar(ci, si, { name: '不能保存的车' }), /关卡车不能保存/);
  assert.strictEqual(SA.StageCars.get(ci, si).name, '末关资料回归');
  assert.strictEqual(SA.Camp.stage(ci, si).name, original.challenge.name);
  SA.Camp.dev.exitDesign();
  return { chapter: ci, stage: si, metadataSaved: true, sameErrorsChangedCellsRejected: true, invalidConstructionRejected: true };
}

if (require.main === module) run().then(result => console.log(JSON.stringify(result))).catch(error => { console.error(error.stack || error); process.exitCode = 1; });
module.exports = { run };
