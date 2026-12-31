'use strict';

// 序章甲片关回归。检查首胜实物、读档、晋级和正式关卡车。
const assert = require('assert');
const { loadGame } = require('./game-runtime');
const evolve = require('./evolve');

function run() {
  const { SA } = loadGame();
  assert.deepStrictEqual(Array.from(SA.CAMPAIGN[0].stages, s => s.spec.reward), ['tank_s', 'plate', 'bucket']);
  const vehicle = SA.Camp.stage(0, 1).vehicle;
  assert(evolve.legalVehicle(SA, vehicle, evolve.stageSpec(SA, 0, 1)), '甲片关原始车不合法');
  assert(SA.V.stats(vehicle).byId.plate, '甲片关没有装甲片');
  // 作者可调整固定奖励数量；按当前关卡明确配置精确校验发放与读档幂等。
  const plateReward = SA.Camp.stage(0, 1).rewardItems.filter(item => item.id === 'plate')
    .reduce((total, item) => total + item.count, 0);
  assert(Number.isInteger(plateReward) && plateReward > 0, '甲片关缺少有效的甲片实物奖励');
  SA.S.reset();
  const before = SA.S.invCount('plate');
  SA.Camp.win();
  assert.strictEqual(SA.S.d.camp.st, 1);
  assert.strictEqual(SA.Camp.current().spec.reward, 'plate');
  SA.Camp.win();
  assert.strictEqual(SA.S.invCount('plate'), before + plateReward, '已有甲片解锁时实物奖励数量不符');
  assert.strictEqual(SA.Camp.current().spec.reward, 'bucket');
  assert(SA.S.save());
  SA.S.load();
  SA.S.load();
  assert.strictEqual(SA.S.invCount('plate'), before + plateReward, '读档重复发放甲片');
  SA.Camp.win();
  assert.strictEqual(SA.S.d.camp.ch, 1);
  assert.strictEqual(SA.S.d.camp.st, 2, '第三场海选后应直达首场晋级');
  assert.strictEqual(SA.Camp.current().challenge.number, 6);
  assert.strictEqual(SA.Camp.crownWins(), 3);

  // 正式关卡的最终记录和做出来的关一一对应（后台新建关卡时一起登记，占位的空关不算）。
  assert.strictEqual(SA.StageCars.targetKeys().length, SA.CAMPAIGN.reduce((n, ch) => n + ch.stages.filter(st => !st.unfinished).length, 0));
  // 作者表保留原有十五台；后续手工固定车有独立来源，作者保存后仍优先采用作者记录。
  assert.strictEqual(Object.keys(SA.BOSS_CARS).length, 19);
  assert(SA.StageCars.targetKeys().every(key => {
    const [chapter, stage] = key.split(':').map(Number);
    const authored = SA.STAGE_CARS.records[key], fixed = SA.BOSS_CARS[key];
    const source = authored || fixed;
    assert(authored || fixed, '关卡缺少最终车辆记录：' + key);
    if (authored) assert.strictEqual(authored.id, key);
    const original = JSON.stringify(source);
    let expected = source;
    const fitting = SA.BOSS_FITTINGS?.[key], baseline = SA.BOSS_FITTING_BASELINES?.[key];
    const fittingApplied = !!(fitting && (baseline === null ? !SA.STAGE_CARS.records?.[key] : source.updatedAt === baseline));
    if (fittingApplied) {
      const { code, analysis, ...preserved } = source;
      expected = { ...preserved, cells: fitting };
    }
    const replacement = SA.CAMPAIGN[chapter].stages[stage].challenge?.replacementCells;
    if (replacement && expected.cells?.some(([, , , id, , , attrs]) => SA.isParkedPart({ id, ...attrs }))) {
      // 换装关卡只换运行副本，作者原稿和可继续编辑的稳定身份仍须保留。
      const { code, analysis, ...preserved } = expected;
      expected = { ...preserved, cells: replacement,
        unlock: { ...expected.unlock, mods: expected.unlock.mods.filter(id => !SA.isParkedPart(id)) } };
    }
    const actual = SA.StageCars.get(chapter, stage);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), JSON.parse(JSON.stringify(expected)),
      '作者记录、确认改装或封存车替换顺序错误：' + key);
    assert.strictEqual(JSON.stringify(source), original, '读取关卡车辆改写了作者原稿：' + key);
    if (!fittingApplied && !(replacement && source.cells?.some(([, , , id, , , attrs]) => SA.isParkedPart({ id, ...attrs }))))
      assert.strictEqual(actual, source, '没有启用覆盖时应原样优先使用作者记录：' + key);
    const vehicle = SA.Camp.stage(chapter, stage).vehicle;
    const strict = SA.V.checkHullStrict(vehicle);
    const stats = SA.V.stats(vehicle);
    assert(strict.ok, `关卡 ${key} 违反正式车体约束：${strict.issues.join('、')}`);
    assert(stats.canDeploy, `关卡 ${key} 无法出战：${stats.problems?.join('、') || '未知原因'}`);
    return true;
  }));
  return { stages: 3, rewardOnce: true, budget: SA.V.stats(vehicle).value, configComplete: true };
}
if (require.main === module) console.log(JSON.stringify(run(), null, 2));
module.exports = { run };
