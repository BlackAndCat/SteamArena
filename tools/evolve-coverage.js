/** 模块覆盖检查与压力测试共用实装关卡。正式车只读，试装全部在副本中进行。 */
'use strict';

const { loadGame } = require('./game-runtime');
const { stageSpec, RNG, randomVehicle } = require('./evolve');
const budgets = require('./evolve-stage-rules.json');

/**
 * 只计必带奖励和无法省略的核心件，装弹机还必须有兼容的轻武器。
 * 各件取本关允许的最低材料价。忽略布局、其他挂点和额外火力后仍超支，才能证明预算不足。
 * 缺少候选或同一件能兼任多个空缺时不作推断，交给原生成器严格验证。
 */
function budgetShortfall(SA, spec) {
  const ids = [...new Set(spec.requiredModules)];
  const roles = [id => SA.MODULES[id].layer === 'chassis', id => SA.isCockpit(id), id => SA.MODULES[id].supply];
  if (ids.includes('autoloader')) roles.push(id => SA.isAutoloaderHost(id));
  const missing = roles.filter(matches => !ids.some(matches));
  if (spec.availableMods.some(id => missing.filter(matches => matches(id)).length > 1)) return null;
  const prices = spec.availableMods.flatMap(id => spec.allowedMaterials
    .filter(mt => mt >= SA.minMt(id) && mt <= SA.maxMt(id))
    .map(mt => ({ id, mt, value: SA.cellValue({ id, mt }) }))).sort((a, b) => a.value - b.value);
  const parts = [...ids.map(id => prices.find(part => part.id === id)),
    ...missing.map(matches => prices.find(part => matches(part.id)))];
  if (parts.some(part => !part)) return null;
  const minimum = parts.reduce((sum, part) => sum + part.value, 0);
  const { chapter, stage, budget } = spec;
  return minimum > budget ? { chapter, stage, budget, minimum, deficit: minimum - budget, parts } : null;
}

/**
 * 常规侧挂必须完全落在同一主体上。单件贴左上角能容纳任意可行的矩形覆盖，
 * 由车辆规则逐一核对宿主，不猜装甲名单。腿件和骑士件另有挂点，不按此判定。
 */
function incompatibleSpec(SA, spec) {
  const probe = SA.V.create(), missingHosts = [];
  for (const id of spec.requiredModules) {
    const part = SA.MODULES[id];
    if (part.layer !== 'side' || part.legPart || part.knight) continue;
    const hosts = Object.keys(SA.MODULES).filter(host => {
      if (SA.MODULES[host].retired || SA.V.layerOf(host) !== 'body') return false;
      probe.body[0][0] = SA.newCell(host, SA.minMt(host));
      return !!SA.V.sideHost(probe, id, 0, 0);
    });
    if (!hosts.some(host => spec.availableMods.includes(host))) missingHosts.push({ id, hosts });
  }
  return missingHosts.length ? { chapter: spec.chapter, stage: spec.stage, missingHosts } : null;
}

/** 正式关卡可以没有随机构筑预算。已填预算的关卡仍按 stageSpec 严格校验。 */
function stageSources(SA) {
  return SA.CAMPAIGN.flatMap((ch, chapter) => ch.stages.flatMap((entry, stage) => {
    if (entry.unfinished) return [];
    const { vehicle } = SA.Camp.stage(chapter, stage);
    const stats = SA.V.stats(vehicle);
    if (!stats.canDeploy || stats.issues.length) throw new Error(`正式车不能出战：${chapter}:${stage}`);
    const configured = budgets.some(row => row.chapter === chapter && row.stage === stage);
    const spec = configured ? stageSpec(SA, chapter, stage) : null;
    const shortfall = spec && budgetShortfall(SA, spec), incompatible = spec && incompatibleSpec(SA, spec);
    return [{ chapter, stage, vehicle, stats, spec, shortfall, incompatible, randomSpec: shortfall || incompatible ? null : spec }];
  }));
}

/** 优先采用真实关卡车。预算池缺少挂件宿主时，在已开放该件的关卡车副本上验证实际装配。 */
function moduleFixture(SA, stages, id) {
  const present = stages.find(row => row.stats.byId[id]);
  if (present) return { ...present, source: 'campaign' };
  const choices = stages.filter(row => row.spec?.availableMods.includes(id));
  for (const row of choices) {
    const vehicle = SA.V.clone(row.vehicle);
    for (let r = 0; r < SA.K.ROWS; r++) for (let c = 0; c < SA.K.COLS; c++) {
      if (!SA.V.place(vehicle, id, r, c).ok) continue;
      const stats = SA.V.stats(vehicle);
      if (stats.canDeploy && !stats.issues.length && stats.byId[id]) return { ...row, vehicle, stats, source: 'workshop' };
      SA.V.remove(vehicle, SA.V.layerOf(id), r, c);
    }
  }
  for (const row of choices.filter(row => row.randomSpec)) for (let attempt = 0; attempt < 80; attempt++) {
    const rng = new RNG(9000 + attempt * 97 + id.length + row.chapter * 101 + row.stage);
    const vehicle = randomVehicle(SA, row.spec, rng, id);
    if (!vehicle) continue;
    const stats = SA.V.stats(vehicle);
    if (stats.canDeploy && !stats.issues.length && stats.byId[id]) return { ...row, vehicle, stats, source: 'random' };
  }
  return null;
}

function run() {
  const { SA } = loadGame(), stages = stageSources(SA);
  const rows = Object.keys(SA.MODULES).filter(id => !SA.MODULES[id].retired).sort().map(id => {
    const fixture = moduleFixture(SA, stages, id);
    if (!fixture) return { module: id, found: false, specs: stages.filter(row => row.spec?.availableMods.includes(id)).length };
    const { chapter, stage, source, vehicle, stats } = fixture;
    return { module: id, found: true, chapter, stage, source, count: stats.byId[id], canDeploy: true, value: stats.value, code: SA.V.encode(vehicle) };
  });
  const untiered = rows.filter(row => row.specs === 0).map(row => row.module);
  return { rules: SA.RULES_VERSION || null, campaignStages: stages.length, configuredStages: stages.filter(row => row.spec).length,
    modules: rows, total: rows.length, found: rows.filter(row => row.found).length, missing: rows.filter(row => !row.found).map(row => row.module), untiered };
}

if (require.main === module) console.log(JSON.stringify(run(), null, 2));

module.exports = { stageSources, moduleFixture, budgetShortfall, incompatibleSpec };
