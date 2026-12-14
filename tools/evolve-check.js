/*
 * 进化后台的单命令验收入口。
 *
 * 它串起固定种子、并行模拟、规则影响夹具、模块覆盖、战斗常量和真人摘要自测；
 * 任何一项失败都会以非零退出，供任务 F 或提交前检查调用。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const evolve = require('./evolve');
const coverage = require('./evolve-coverage');
const sideHost = require('./evolve-side-host-check');
const calibration = require('./ai-calibration');
const battleConstants = require('./battle-constants-check');
const evolveCandidates = require('./evolve-candidates-check');
const campaignReplay = require('./campaign-replay-check');
const stageSettlement = require('./stage-settlement-check');
const stageMetadata = require('./stage-metadata-check');
const stageStatMultipliers = require('./stage-stat-multipliers-check');
const firstStageFix = require('./first-stage-fix-check');
const evolveRuntime = require('./evolve-runtime-check');
const evolveSelection = require('./evolve-selection-check');
const evolveBudgetRanking = require('./evolve-budget-ranking-check');
const fullWorkshopGrid = require('./full-workshop-grid-check');
const bipedCheck = require('./biped-check');
const harpoonCheck = require('./harpoon-check');
const evolveProgression = require('./evolve-progression-check');
const evolveCatalog = require('./evolve-catalog-check');
const evolveParallelValidation = require('./evolve-parallel-validation-check');
const evolveWorkersLimit = require('./evolve-workers-limit-check');
const evolveDiversity = require('./evolve-diversity-check');
const evolveLocked = require('./evolve-locked-check');
const evolveExtraGenerations = require('./evolve-extra-generations-check');
const evolveSeedRetention = require('./evolve-seed-retention-check');
const evolveBossDiagnostics = require('./evolve-boss-diagnostics-check');
const evolveCompare = require('./evolve-compare-check');
const evolveFirstStage = require('./evolve-first-stage-check');
const trackChain = require('./track-chain-check');
const stageRules = require('./evolve-stage-rules-check');
const manualAuthority = require('./evolve-manual-authority-check');
const evolveArena = require('./evolve-arena-check');
const prologuePlate = require('./prologue-plate-check');
const evolveProgress = require('./evolve-progress-check');
const evolveChapters = require('./evolve-chapters-check');
const pressureChamber = require('./pressure-chamber-check');
const uniqueVariants = require('./unique-variant-check');
const storyDev = require('./story-dev-check');
const yardChat = require('./yard-chat-check');
const yardChatSync = require('./yard-chat-sync-check');
const specialWeapons = require('./special-weapons-check');
const crewClearance = require('./crew-clearance-check');
const sideMount = require('./side-mount-check');
const cockpitPip = require('./cockpit-pip-check');
const mortarSpread = require('./mortar-spread-check');
const meleeRules = require('./melee-rules-check');
const battleRepair = require('./battle-repair-check');
const auditBattle = require('./battle-audit-check');
const auditShare = require('./share-audit-check');
const auditVisual = require('./visual-audit-check');
const aiRush = require('./ai-rush-check');
const gpuHeatBounds = require('./evolve-gpu-heat-bounds-check');
const bossChallenges = require('./boss-challenge-check');

function auxiliaryAimCheck() {
  const { SA } = evolve.loadGame();
  const make = id => SA.V.fromAscii(`辅助件检查·${id}`, SA.STARTER.rows, SA.STARTER.sides || [], 1, [], [...SA.STARTER.subs, [8, 12, id]]);
  const base = SA.V.stats(SA.S.starterVehicle());
  const periscope = SA.V.stats(make('periscope'));
  const lens = SA.V.stats(make('boss_lens'));
  const expected = {
    periscope: { aimShrink: SA.K.AIM_SHRINK + 0.1, aimSpeed: SA.K.AIM_SPEED + 0.25 },
    boss_lens: { aimShrink: SA.K.AIM_SHRINK + 0.12, aimSpeed: SA.K.AIM_SPEED + 0.18 },
  };
  for (const [id, stats] of [['periscope', periscope], ['boss_lens', lens]]) {
    const want = expected[id];
    if (Math.abs(stats.aimShrink - want.aimShrink) > 1e-9 || Math.abs(stats.aimSpeed - want.aimSpeed) > 1e-9)
      throw new Error(`${id} 瞄准统计错误：实际 ${stats.aimShrink}/${stats.aimSpeed}，期望 ${want.aimShrink}/${want.aimSpeed}`);
    if (!(stats.aimShrink > base.aimShrink && stats.aimSpeed > base.aimSpeed)) throw new Error(`${id} 没有高于基础瞄准能力`);
  }
  return {
    base: { aimShrink: base.aimShrink, aimSpeed: base.aimSpeed },
    periscope: { aimShrink: periscope.aimShrink, aimSpeed: periscope.aimSpeed },
    bossLens: { aimShrink: lens.aimShrink, aimSpeed: lens.aimSpeed },
  };
}

function chassisRuleCheck() {
  const { SA } = evolve.loadGame();
  const quad = SA.V.fromAscii('整件四足检查', ['........', '........', '........', '..K.....', '..O.....', '..Q.....']);
  const qs = SA.V.stats(quad);
  if (SA.fp('quad').w !== 4 || SA.fp('quad').h !== 2 || (SA.suspPts('quad') || []).join(',') !== '18,78,20,80')
    throw new Error('四足整件尺寸或固定接地点错误');
  if (qs.issues.length || !qs.canDeploy || qs.byId.quad !== 1) throw new Error(`四足整件布局不合法：${JSON.stringify(qs.issues)}`);

  const biped = SA.V.fromAscii('真双足检查', ['........', '........', '........', '..K.....', '..O.....', '..B.....']);
  const bs = SA.V.stats(biped);
  // 真双足 2×4 子格（1 大格宽 × 2 层，collab §5）：关卡里的旧写法（B 在最底一行）读进来整车上移一层，双足锚在第 ROWS-4 行
  const bAnchor = [];
  SA.V.each(biped, (cell, r, c) => { if (cell.id === 'biped') bAnchor.push([r, c]); });
  if (SA.fp('biped').w !== 2 || SA.fp('biped').h !== 4 || bAnchor.length !== 1 || bAnchor[0][0] !== SA.K.ROWS - 4 || !['平衡', '前倾', '后仰'].includes(bs.balance) || bs.legs !== '正常' || bs.issues.length)
    throw new Error(`双足占格、平衡或分区初值错误：${JSON.stringify({ anchor: bAnchor, balance: bs.balance, legs: bs.legs, issues: bs.issues })}`);
  const invalid = SA.V.create('双足腿区非法检查');
  invalid.body[SA.K.ROWS - 4][6] = SA.newCell('biped');
  invalid.body[SA.V.CH][8] = SA.newCell('armor');
  if (!SA.V.issues(invalid).some(x => x.reason.includes('腿区'))) throw new Error('双足腿区未拦截普通模块');
  const twoBipeds = SA.V.create('双足只能一个检查');
  twoBipeds.body[SA.K.ROWS - 4][4] = SA.newCell('biped'); twoBipeds.body[SA.K.ROWS - 4][8] = SA.newCell('biped');
  if (!SA.V.issues(twoBipeds).some(x => x.reason.includes('只能有一个'))) throw new Error('两个双足没有报不合规');

  const legacy = SA.V.create('旧底盘迁移检查');
  legacy.body[SA.V.CH][4] = SA.newCell('quad');
  legacy.body[SA.V.CH][5] = SA.newCell('quad');
  const migrated = SA.V.migrate(legacy);
  if (SA.V.countIds(migrated).quad !== 1) throw new Error('旧逐格四足未归一为一个整件');
  // 整件四足可以多件首尾相连（车体蜈蚣），隔着空子要报不合规（2026-09-26 用户决定）
  const chain = SA.V.create('四足相连检查');
  chain.body[SA.V.CH][2] = SA.newCell('quad'); chain.body[SA.V.CH][6] = SA.newCell('quad');
  if (SA.V.issues(chain).some(x => x.reason.includes('四足'))) throw new Error('首尾相连的两件四足被误报不合规');
  const gap = SA.V.create('四足隔空检查');
  gap.body[SA.V.CH][2] = SA.newCell('quad'); gap.body[SA.V.CH][7] = SA.newCell('quad');
  if (!SA.V.issues(gap).some(x => x.reason.includes('隔着空子'))) throw new Error('隔空的四足没有报不合规');
  return { quad: { size: `${SA.fp('quad').w}x${SA.fp('quad').h}`, contactPts: SA.suspPts('quad') }, biped: { balance: bs.balance, legs: bs.legs }, legacyQuadCount: SA.V.countIds(migrated).quad };
}

function uniqueRuleCheck() {
  const { SA } = evolve.loadGame();
  const fresh = SA.S.reset();
  if (!fresh.uniqueClaims || SA.S.hasUnique('boss_ram')) throw new Error('唯一件账本初始化错误');
  const initialClaims = Object.keys(fresh.uniqueClaims).length;
  if (SA.S.buy('boss_ram')) throw new Error('唯一件仍可直接购买');
  const first = SA.Camp.salvageOptions([{ id: 'boss_ram', mt: 4, unique: { id: 'boss_ram', mt: 5, once: true, source: 'salvage' } }]);
  if (first.length !== 1 || first[0].mt !== 5 || !first[0].unique) throw new Error(`唯一件固定材料或缴获候选错误：${JSON.stringify(first)}`);
  if (!SA.S.claimUnique(first[0].unique.id, first[0].mt, 'salvage')) throw new Error('唯一件首次领取失败');
  if (SA.Camp.salvageOptions([{ id: 'boss_ram', mt: 5, unique: { id: 'boss_ram', mt: 5, once: true, source: 'salvage' } }]).length) throw new Error('唯一件重复领取未被拦截');
  if (SA.isUnique('periscope') || SA.isUnique('armor_heavy')) throw new Error('支线奖励把普通模块整类锁成唯一件');
  return { initialClaims, claimed: SA.S.d.uniqueClaims.boss_ram };
}

function removedModeCheck() {
  const { SA, context } = evolve.loadGame();
  const fresh = SA.S.reset();
  if (fresh.orders.length || fresh.ordersDone.length) throw new Error('新档仍生成委托');
  if (SA.S.arenaEntries('camp').length !== 1) throw new Error('新档提前显示未来战役场次');
  fresh.camp.ch = 1;
  if (SA.S.arenaEntries('side').length || SA.Camp.sideEntries || SA.Camp.sideWin) throw new Error('旧遭遇战入口仍可用');
  if (SA.S.deliverOrder || SA.S.readyOrders) throw new Error('旧委托接口仍可用');
  fresh.orders = ['farmer']; fresh.ordersDone = ['post']; fresh.camp.sideWins = { dock_patrol: { at: 1 } };
  const before = JSON.stringify(fresh);
  const settlement = SA.S.settleBattle({ mode: 'side', win: true, replay: false, enemyName: '旧遭遇战', opts: { sideId: 'factory_escort' } });
  if (JSON.stringify(fresh) !== before || settlement.lines.length || settlement.pre.length) throw new Error('旧遭遇战请求改变存档或发放奖励');
  for (const [mode, draw] of [['campaign', false], ['tournament', false], ['tournament', true]]) {
    SA.S.settleBattle({ mode, win: !draw, draw, replay: false, enemyName: '回归对手',
      playerVehicle: SA.V.clone(fresh.vehicle), survivors: [], opts: mode === 'campaign' ? { stageKey: '1,0' } : {}, prize: 0 });
    if (JSON.stringify(fresh.orders) !== '["farmer"]' || JSON.stringify(fresh.ordersDone) !== '["post"]')
      throw new Error(`${mode} 结算仍生成委托`);
  }
  const unlocked = SA.S.arenaEntries('camp');
  if (unlocked.length !== 5 || unlocked.filter(entry => entry.replay).length !== 4 ||
      unlocked.filter(entry => entry.next).length !== 1 || unlocked.some(entry => !entry.next && !entry.replay))
    throw new Error('中途进度泄露未来战役关卡');
  let started = false;
  SA.BattleView = { create: () => ({ start: () => { started = true; } }) };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/battle.js'), 'utf8'), context);
  if (SA.Battle.start({ mode: 'side' }) !== false || started) throw new Error('旧遭遇战仍能启动');
  return { sideEntries: 0, orders: 0, legacySettlementIgnored: true };
}

function shareGarageCheck() {
  const { SA } = evolve.loadGame();
  if (typeof SA.S.Cloud.upload !== 'undefined') throw new Error('分享码车库仍保留上传到云端模拟');
  const examples = SA.S.Cloud.list();
  if (!examples.length || examples.some(entry => !SA.V.decode(entry.code))) throw new Error('内置分享码示例无法解码');
  const vehicle = SA.S.starterVehicle();
  const code = SA.V.encode(vehicle), decoded = SA.V.decode(code);
  if (!decoded || SA.V.encode(decoded) !== code) throw new Error('分享码导出 / 导入往返失败');
  return { examples: examples.length, roundTrip: true };
}

function lockedStageCheck() {
  const { SA } = evolve.loadGame();
  const file = path.join(__dirname, '..', 'config', 'stage-cars.json');
  const before = fs.readFileSync(file);
  const original = SA.STAGE_CARS.records;
  const base = SA.CAMPAIGN[0].stages[0];
  const v = base.vehicle || SA.V.fromAscii('锁定夹具', base.rows, base.sides || [], base.mt || 1, base.elite || [], base.subs || []);
  SA.STAGE_CARS.records = { '0:0': SA.StageCars.makeRecord(0, 0, base, v, { locked: true }) };
  let result;
  try { result = evolve.applyStagePatch(SA, 0, 0, { rows: ['........', '........', '........', '........', '...K....', '...TT...'] }); }
  finally { SA.STAGE_CARS.records = original; }
  const after = fs.readFileSync(file);
  if (!result || result.applied || result.reason !== '手工锁定，未改动') throw new Error(`锁定关卡补丁未拒绝：${JSON.stringify(result)}`);
  if (!before.equals(after)) throw new Error('锁定关卡尝试补丁后正式关卡配置发生变化');
  return { rejected: true, unchanged: true, reason: result.reason };
}

async function main() {
  gpuHeatBounds.run();
  const repairedBattle = battleRepair.run();
  // 先跑精确边界，数值错误或坏分享码不能被后面的批量模拟“正常结束”掩盖。
  const audit = { battle: auditBattle.run(), share: auditShare.run(), visual: auditVisual.run() };
  const budgetRanking = evolveBudgetRanking.run();
  const workshopGrid = fullWorkshopGrid.run();
  const biped = bipedCheck.run();
  const harpoon = harpoonCheck.run();
  const constraints = stageRules.run(), tracks = trackChain.run();
  const progression = evolveProgression.run(), diversity = evolveDiversity.run(), lockedEntry = evolveLocked.run();
  const catalog = await evolveCatalog.run();
  const parallelValidation = await evolveParallelValidation.run();
  const workersLimit = await evolveWorkersLimit.run();
  const extraGenerations = await evolveExtraGenerations.run();
  const seedRetention = await evolveSeedRetention.run();
  const bossDiagnostics = evolveBossDiagnostics.run();
  const comparisonReport = evolveCompare.run();
  const check = evolve.check();
  const parallel = await evolve.parallelCheck();
  const impact = evolve.impactCheck();
  const cache = evolve.cacheCheck();
  const modules = coverage.run();
  sideHost.run();
  // 只要求有解锁档位的模块都能生成；还没有档位的（所在关卡在布局 4 里删了）单独列出
  if (modules.found !== modules.total - modules.untiered.length) throw new Error(`模块覆盖不完整：${modules.found}/${modules.total - modules.untiered.length}`);
  const ai = calibration.selfCheck();
  const auxiliaryAim = auxiliaryAimCheck();
  const chassis = chassisRuleCheck();
  const unique = uniqueRuleCheck();
  const removedModes = removedModeCheck();
  const replay = campaignReplay.run();
  const shareGarage = shareGarageCheck();
  const locked = lockedStageCheck();
  const battle = battleConstants.run();
  const selectedView = evolveCandidates.run();
  const runtime = evolveRuntime.run();
  const selection = evolveSelection.run();
  const firstStage = await evolveFirstStage.run();
  const result = { check: { fingerprint: check.fingerprint, campaign: check.campaign, legalMutations: check.legalMutations, mutationOps: check.mutationOps, share: check.share }, parallel, impact, modules: { total: modules.total, found: modules.found, missing: modules.missing, untiered: modules.untiered }, auxiliaryAim, chassis, ai, selectedView };
  result.unique = unique;
  result.removedModes = removedModes;
  result.replay = replay;
  result.stageSettlement = stageSettlement.run();
  result.stageMetadata = await stageMetadata.run();
  result.stageStatMultipliers = stageStatMultipliers.run();
  result.firstStageFix = firstStageFix.run();
  result.shareGarage = shareGarage;
  result.locked = locked;
  result.cache = cache;
  result.battle = battle;
  result.runtime = runtime;
  result.selection = selection;
  result.budgetRanking = budgetRanking;
  result.workshopGrid = workshopGrid;
  result.biped = biped;
  result.harpoon = harpoon;
  result.progression = progression;
  result.catalog = catalog;
  result.parallelValidation = parallelValidation;
  result.workersLimit = workersLimit;
  result.diversity = diversity;
  result.lockedEntry = lockedEntry;
  result.extraGenerations = extraGenerations;
  result.seedRetention = seedRetention;
  result.bossDiagnostics = bossDiagnostics;
  result.comparisonReport = comparisonReport;
  result.firstStage = firstStage;
  result.stageRules = constraints;
  result.manualAuthority = manualAuthority.run();
  result.trackChain = tracks;
  result.arena = await evolveArena.run();
  result.prologuePlate = prologuePlate.run();
  result.progress = await evolveProgress.run();
  result.chapters = await evolveChapters.run();
  result.pressureChamber = pressureChamber.run();
  result.uniqueVariants = uniqueVariants.run();
  result.storyDev = await storyDev.run();
  result.yardChat = { scheduler: await yardChat.run(), sync: await yardChatSync.run() };
  result.specialWeapons = specialWeapons.run();
  result.crewClearance = crewClearance.run();
  result.sideMount = sideMount.run();
  result.cockpitPip = cockpitPip.run();
  result.mortarSpread = mortarSpread.run();
  result.meleeRules = meleeRules.run();
  result.battleRepair = repairedBattle;
  result.audit = audit;
  result.aiRush = aiRush.run();
  result.bossChallenges = bossChallenges.run();
  console.log(JSON.stringify(result, null, 2));
}

main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
