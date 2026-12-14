'use strict';

// 历史目录与报告兼容工具；生成入口已停用。
const fs = require('fs');
const path = require('path');
const evolve = require('./evolve');
const config = require('./evolve-config');

/** 只替换本次生成的关卡，保留其余章 / 关的完整报告与各自规则版本。 */
function mergeReports(base, fresh) {
  if (!base?.chapters) return fresh;
  const key = spec => `${spec.chapter}:${spec.stage}`;
  const replaced = new Set(fresh.chapters.flatMap(ch => ch.stages.map(stage => key(stage.spec))));
  const chapters = new Map();
  for (const report of [base, fresh]) for (const ch of report.chapters) {
    if (!chapters.has(ch.chapter)) chapters.set(ch.chapter, { chapter: ch.chapter, name: ch.name, stages: [] });
    const target = chapters.get(ch.chapter);
    for (const stage of ch.stages) {
      if (report === base && replaced.has(key(stage.spec))) continue;
      target.stages.push({ ...stage, rules: stage.rules || report.rules, generatedAt: stage.generatedAt || report.generatedAt });
    }
    target.stages.sort((a, b) => a.spec.stage - b.spec.stage);
  }
  return { ...fresh, chapters: [...chapters.values()].sort((a, b) => a.chapter - b.chapter),
    candidates: [...(base.candidates || []).filter(rec => !replaced.has(key(rec.spec))), ...fresh.candidates],
    selectionFailures: [...(base.selectionFailures || []).filter(rec => !replaced.has(key(rec))), ...fresh.selectionFailures] };
}

/** 只统计本轮实际完成的关卡；各代种群求和是候选评估次数，含重复个体，不含额外最终复测，也不是总战斗局数或独立车辆数。 */
function stageSummaries(report) {
  return (report.chapters || []).flatMap(ch => (ch.stages || []).map(stage => {
    const metrics = stage.generationMetrics;
    const hasEvaluations = Array.isArray(metrics) && metrics.length > 0 && metrics.every(row => Number.isInteger(row.population));
    return { chapter: stage.spec.chapter, stage: stage.spec.stage, name: stage.spec.name,
      population: Number.isInteger(stage.count) ? stage.count : null,
      retainedCandidates: Array.isArray(stage.top) ? stage.top.length : null,
      evaluations: hasEvaluations ? metrics.reduce((sum, row) => sum + row.population, 0) : null };
  }));
}

function catalog() {
  const { SA } = evolve.loadGame();
  const route = evolve.plannedRoute(SA);
  // 预算可先于车体、材料和网格登记；单独暴露逐关表，编辑器不依赖完整生成规格。
  const budgets = JSON.parse(fs.readFileSync(path.join(__dirname, 'evolve-stage-rules.json'), 'utf8'))
    .map(({ chapter, stage, budget }) => ({ chapter, stage, budget }));
  const rows = route.map(({ chapter, stage, entry }) => {
    let spec = null, error = null;
    try { spec = evolve.previewStageSpec(SA, chapter, stage); }
    catch (caught) {
      if (caught.code !== 'EVOLVE_STAGE_CONFIG_MISSING') throw caught;
      error = caught.message;
    }
    const actual = evolve.stageFor(SA, chapter, stage);
    return { chapter, stage, name: spec?.name || actual?.name || entry.car,
      hasVehicle: !!actual?.vehicle, spec, error };
  });
  return { defaults: { population: config.population.size, generations: config.population.generations, games: config.evaluation.quickGames, workers: config.defaultWorkers },
    budgets,
    chapters: SA.CAMPAIGN.map((ch, ci) => ({ chapter: ci, name: ch.name, stages: rows.flatMap((row, index) => {
      if (row.chapter !== ci || !row.spec) return [];
      // 路线只能从已配置关连续向后生成，不能跨过未配置关延伸数量上限。
      let maxAfter = 0;
      while (rows[index + maxAfter + 1]?.spec) maxAfter++;
      return [{ stage: row.stage, name: row.name, budget: row.spec.budget, status: row.spec.budgetStatus,
        previewRuleSource: row.spec.previewRuleSource || null, hasVehicle: row.hasVehicle, maxAfter,
        modules: row.spec.availableMods.map(id => SA.MODULES[id]?.name || id) }];
    }) })).filter(ch => ch.stages.length),
    unavailableStages: rows.filter(row => !row.spec).map(({ chapter, stage, name, error }) => ({ chapter, stage, name, error })) };
}

// 旧服务模块仍可导入只读目录和报告工具，生成调用明确拒绝。
async function generate() {
  throw new Error('进化生成已停用，请使用固定构筑平衡测试。');
}

async function main() {
  if (process.argv[2] === '--catalog') { console.log(JSON.stringify(catalog())); return; }
  throw new Error('进化生成已停用，请使用固定构筑平衡测试。');
}
if (require.main === module) main().catch(error => { console.log(JSON.stringify({ type: 'error', error: error.message })); process.exitCode = 1; });
module.exports = { catalog, generate, mergeReports, stageSummaries };
