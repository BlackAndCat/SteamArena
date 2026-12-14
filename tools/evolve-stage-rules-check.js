/* 逐关规则回归：计划关均有显式预算，生成和变异不能越级，评分不再奖励少放件。 */
'use strict';
const assert = require('assert');
const evolve = require('./evolve');
const rules = require('./evolve-stage-rules.json');

function run() {
  const { SA } = evolve.loadGame();
  const planned = SA.CAMPAIGN_MAP.chapters.reduce((sum, chapter) => sum + chapter.stages.length, 0);
  assert.strictEqual(rules.length, planned, '全部已编排挑战应逐关配置预算与模块池');
  const keys = new Set();
  for (const row of rules) {
    const key = `${row.chapter}:${row.stage}`;
    assert(!keys.has(key), `规则重复：${key}`); keys.add(key);
    assert(Number.isFinite(row.budget) && row.budget > 0, `${key} 预算无效`);
    const spec = evolve.previewStageSpec(SA, row.chapter, row.stage);
    assert.strictEqual(spec.budget, row.budget, `${key} 没有采用显式预算`);
    assert(spec.allowedModules.every(id => SA.MODULES[id] && !SA.MODULES[id].retired), `${key} 模块池包含失效件`);
  }
  assert.throws(() => evolve.run({ chapters: 2 }), /仍待审阅/, '未审阅关卡被整批正式生成');
  const first = evolve.stageSpec(SA, 0, 0), second = evolve.stageSpec(SA, 0, 1), third = evolve.stageSpec(SA, 0, 2);
  assert.deepStrictEqual([first.budget, second.budget, third.budget], [360, 420, 485]);
  // 作者记录及实际初始开放才是事实，不再把旧逐关表的五件预设当成完整开局池。
  const expected = new Set(SA.CAMP_START.mods || []);
  const starter = Array.isArray(SA.STARTER.cells) ? SA.V.fromCells('开局车', SA.STARTER.cells) :
    SA.V.fromAscii('开局车', SA.STARTER.rows, SA.STARTER.sides || [], 1, [], SA.STARTER.subs || []);
  SA.V.each(starter, cell => expected.add(cell.id));
  expected.add('cockpit');
  for (const spec of [first, second, third]) {
    const record = SA.StageCars.get(spec.chapter, spec.stage);
    const rewards = [...(record.unlock?.mods || []), ...(record.rewardItems || []).map(item => item?.id)]
      .filter(id => SA.MODULES[id] && !SA.MODULES[id].retired);
    rewards.forEach(id => expected.add(id));
    const available = [...expected].filter(id => SA.MODULES[id] && !SA.MODULES[id].retired &&
      spec.allowedMaterials.some(mt => mt >= SA.minMt(id) && mt <= SA.maxMt(id)));
    assert.deepStrictEqual([...spec.availableMods].sort(), available.sort());
    assert.deepStrictEqual([...spec.requiredModules].sort(), [...new Set(rewards)].sort());
  }

  // 初始车、标尺和变异分别走同一套奖励、材料、预算与摆放规则。
  let generated = 0;
  for (const spec of [first, second, third]) {
    const fallback = evolve.minimalVehicle(SA, spec);
    assert(fallback && evolve.legalVehicle(SA, fallback, spec), '保底构筑未满足奖励与预算');
    for (let seed = 1; seed <= 24; seed++) {
      const vehicle = evolve.randomVehicle(SA, spec, new evolve.RNG(seed));
      assert(vehicle && evolve.legalVehicle(SA, vehicle, spec), `初始种子 ${seed} 非法`); generated++;
      const child = evolve.mutate(SA, vehicle, spec, new evolve.RNG(seed + 100));
      if (child) { assert(evolve.legalVehicle(SA, child, spec), '变异绕过硬约束'); generated++; }
    }
    for (const opponent of evolve.campaignOpponents(SA, spec.chapter, spec.stage, spec))
      assert(evolve.legalVehicle(SA, opponent, spec), '标尺车不合法');
  }
  const future = SA.V.clone(evolve.minimalVehicle(SA, first));
  SA.V.each(future, cell => { if (cell.id === 'mg_s') cell.id = 'rocket_rack'; });
  assert(!evolve.constructionConditions(SA, future, first).modulePool, '未来模块绕过筛选');

  // 两车战斗成绩相同时仍偏好低价；件数本身不再给极简车额外分数。
  const sample = SA.V.stats(evolve.minimalVehicle(SA, second));
  const score = stats => evolve.efficiencyScore(stats, second).total;
  assert(score(sample) > score({ ...sample, value: sample.value + 20 }));
  assert.strictEqual(score(sample), score({ ...sample, count: sample.count + 1 }));
  // 预算规则现按强度 90%、节约 10% 加权，实际造价不足还会另扣预算罚分。
  assert.strictEqual(evolve.fitness({ strength: 300, efficiency: { total: 100 } }), 10);
  assert.strictEqual(evolve.fitness({ strength: 1700, efficiency: { total: 0 } }), 90);
  const plannedSpec = evolve.previewStageSpec(SA, 1, 2);
  const halfBudget = { value: plannedSpec.budget / 2, count: 5 };
  const efficiency = evolve.efficiencyScore(halfBudget, plannedSpec);
  assert.strictEqual(efficiency.total, 50, '造价为预算一半时应得 50 分节约分');
  const expectedScore = 5 - 100 * Math.expm1(1.5) / Math.expm1(3);
  assert(Math.abs(evolve.fitness({ strength: 300, efficiency }) - expectedScore) < 1e-8, '预算缺口罚分计算错误');
  return { stages: rules.length, generated, budgetAndUnlock: true, ranking: '90:10', moduleCountBonus: false };
}

if (require.main === module) console.log(JSON.stringify(run()));
module.exports = { run };
