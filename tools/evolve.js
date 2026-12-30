/** 无画面模拟与诊断共用的关卡规格、构筑夹具、对局缓存和热量校验。正式战役车只读。 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadGame } = require('./game-runtime');
const config = require('./evolve-config');
const stageRules = require('./evolve-stage-rules.json');

const ROOT = path.resolve(__dirname, '..');
// 指纹只纳入规则和配置文件，画面脚本不影响结果。
const RULE_FILES = [
  'js/modules.js', 'js/vehicle.js', 'js/content.js', 'js/stage-cars.js', 'js/state.js', 'js/camp.js',
  'js/dynamics.js', 'js/battle-mobs.js', 'js/convoy.js', 'js/steam-circuit.js', 'js/gauntlet.js', 'js/battle-effects.js', 'js/battle.js',
  'tools/campaign-map.js', 'tools/evolve-stage-rules.json', 'tools/evolve-config.js',
  ...fs.readdirSync(path.join(ROOT, 'config')).filter(name => name.endsWith('.json')).sort().map(name => `config/${name}`)];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// 对象键排序后再序列化，确保同一规则在不同 Node 版本中得到同一输入。
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  return value;
}

function ruleFingerprint(SA) {
  const source = RULE_FILES.map(file => [file, fs.readFileSync(path.join(ROOT, file), 'utf8')]);
  const payload = stable({
    version: config.rulesVersion,
    gameVersion: SA.RULES_VERSION || null,
    constants: SA.K,
    modules: SA.MODULES,
    terrains: SA.TERRAINS,
    campaigns: SA.CAMPAIGN.map(ch => ({ name: ch.name, unlock: ch.unlock, stages: ch.stages.map(s => ({ name: s.name, terrain: s.terrain, spec: s.spec, uniqueLoot: s.uniqueLoot, unlock: s.unlock, boss: !!s.boss })) })),
    source,
  });
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

// ---------- 可复现随机数 ----------
class RNG {
  constructor(seed = 1) { this.state = (Number(seed) >>> 0) || 1; }
  next() { this.state = (this.state + 0x6D2B79F5) | 0; let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  int(n) { return Math.floor(this.next() * Math.max(1, n)); }
  pick(list) { return list.length ? list[this.int(list.length)] : null; }
  chance(rate) { return this.next() < rate; }
}

function addUnlock(progress, unlock) {
  if (!unlock) return;
  for (const feat of unlock.feat || []) progress.feat.add(feat);
  if (unlock.mat) progress.mat = Math.max(progress.mat, unlock.mat);
  // 历史扩建记录不再影响有效网格，仍照常累计其他解锁。
}

// 读取某一关开始前的解锁状态：本关自己的 unlock 属于打赢后获得，不能提前使用。
function progressAt(SA, chapter, stage) {
  const progress = { feat: new Set(SA.CAMP_START.feat || []), mat: SA.CAMP_START.mat, grid: SA.V.fullGrid() };
  for (let ci = 0; ci <= chapter; ci++) {
    const ch = SA.CAMPAIGN[ci];
    const stop = ci === chapter ? stage : ch.stages.length;
    for (let si = 0; si < stop; si++) {
      const actual = SA.Camp.stage(ci, si) || ch.stages[si];
      addUnlock(progress, actual.unlock);
    }
    if (ci < chapter) {
      addUnlock(progress, ch.unlock);
    }
  }
  return progress;
}

/** 用户显式关卡记录始终权威，与 source 无关；缺字段或空数组都表示没有配置奖励。 */
function authoritativeStageRecord(SA, chapter, stage) {
  const record = SA.StageCars?.get(chapter, stage);
  if (!record) return null;
  // 车体由工作台保存，挑战保底件由内容表配置。预演也用正式合并后的解锁与赠品。
  const current = SA.CAMPAIGN[chapter]?.stages[stage];
  return current?.challenge ? SA.StageCars.merge(current, chapter, stage) : record;
}

/** 实际关卡与预览共用逐关模块来源：历史奖励累计，本关临时预设不传给后关。 */
function stageModuleSpec(SA, chapter, stage, mat) {
  const route = plannedRoute(SA), index = route.findIndex(row => row.chapter === chapter && row.stage === stage);
  const unlocked = new Set(SA.CAMP_START?.mods || []);
  if (SA.STARTER) {
    const starter = Array.isArray(SA.STARTER.cells) ? SA.V.fromCells('开局车', SA.STARTER.cells) :
      SA.V.fromAscii('开局车', SA.STARTER.rows, SA.STARTER.sides || [], 1, [], SA.STARTER.subs || []);
    SA.V.each(starter, cell => unlocked.add(cell.id));
  }
  unlocked.add('cockpit');
  let requiredModules = [];
  for (const row of route.slice(0, index + 1)) {
    if (row.chapter > 0 && row.stage === 0) {
      for (const id of SA.CAMPAIGN[row.chapter - 1].unlock?.mods ?? SA.CAMPAIGN_MAP.chapters[row.chapter - 1].unlockMods ?? []) unlocked.add(id);
    }
    const actual = SA.CAMPAIGN[row.chapter]?.stages[row.stage], manual = authoritativeStageRecord(SA, row.chapter, row.stage);
    const rule = stageRules.find(rule => rule.chapter === row.chapter && rule.stage === row.stage);
    const rewards = manual ? [...(manual.unlock?.mods || []), ...(manual.rewardItems || []).map(item => item?.id)] :
      row.entry.rewardModules || actual?.spec?.requiredModules || (actual?.spec?.reward ? [actual.spec.reward] : []);
    if (manual) {
      for (const id of rewards) unlocked.add(id);
      // 历史手工车的配置仍可用于后关对手。战役调整首胜顺序时，不要求改装原车或提前给玩家解锁。
      if (row.chapter !== chapter || row.stage !== stage)
        for (const item of manual.stageCar?.rewardItems || []) unlocked.add(item.id);
    } else {
      for (const id of [...(rule?.addMods || []), ...(row.entry.unlockMods || []), ...rewards]) unlocked.add(id);
      if (row.chapter === chapter && row.stage === stage) for (const id of rule?.stageMods || []) unlocked.add(id);
    }
    if (row.chapter === chapter && row.stage === stage) requiredModules = [...new Set(rewards.filter(id => SA.MODULES[id] && !SA.MODULES[id].retired))];
  }
  // 只排列已核定集合以保持保底装配优先级，额外真实模块稳定追加；旧表不能复活作者删除的模块。
  const preferred = stageRules.flatMap(row => row.addMods || []).filter(id => unlocked.has(id));
  const ids = [...new Set([...preferred, ...unlocked])].filter(id => SA.MODULES[id] && !SA.MODULES[id].retired);
  for (const id of requiredModules) if (!ids.includes(id) || SA.minMt(id) > mat)
    throw new Error(`第 ${chapter + 1} 章第 ${stage + 1} 关奖励模块 ${id} 未解锁或最低材料超过上限`);
  const allowedMaterials = Array.from({ length: mat }, (_, i) => i + 1);
  const allowedModules = ids.filter(id => allowedMaterials.some(mt => mt >= SA.minMt(id) && mt <= SA.maxMt(id)));
  return { requiredModules, allowedModules, allowedMaterials };
}

function stageSpec(SA, chapter, stage) {
  const ch = SA.CAMPAIGN[chapter], current = ch.stages[stage], progress = progressAt(SA, chapter, stage);
  const actual = SA.Camp.stage(chapter, stage) || current;
  const design = current.spec || {};
  // 预算仍读逐关表，模块奖励由共用权威来源决定，不把奖金或玩家胜后权限叠进敌车上限。
  const index = stageRules.findIndex(row => row.chapter === chapter && row.stage === stage);
  if (index < 0) throw new Error(`第 ${chapter + 1} 章第 ${stage + 1} 关缺少构筑规则`);
  const rule = stageRules[index];
  const planned = SA.CAMPAIGN_MAP?.chapters[chapter]?.stages[stage];
  // 敌车与玩家共享完整车间；旧地图 enemyGrid 只保留为历史配置，不再限制候选。
  const mat = planned?.enemyMaterial || progress.mat, grid = SA.V.fullGrid();
  const { requiredModules, allowedModules, allowedMaterials } = stageModuleSpec(SA, chapter, stage, mat);
  return {
    chapter, stage, name: actual.name, terrain: design.terrain || actual.terrain || 'flat', style: actual.style || null, bounds: ch.bounds,
    lesson: design.lesson || null, performanceMin: Number.isFinite(design.performanceMin) ? design.performanceMin : 0,
    uniqueLoot: (actual.uniqueLoot || []).map(item => ({ ...item })),
    chapterHasBoss: ch.stages.some((row, index) => !!(SA.Camp.stage(chapter, index)?.boss || row.boss)),
    boss: !!actual.boss, rewardModule: requiredModules[0] || null, requiredModules, grid, mat,
    allowedMaterials, allowedModules,
    budget: rule.budget, baseBudget: rule.budget, budgetStatus: rule.status,
    // 喷射武器只进入对应材料池；其他 Boss 奖励仍沿用原先允许提前展示的规则。
    availableMods: allowedModules,
    target: { bossWinRate: design.targetStrength || (actual.boss ? [0.6, 0.7] : [0.65, 0.8]) },
  };
}

// 路线图序号是预演范围的唯一坐标；未创建的计划关不写入正式战役数组。
function plannedRoute(SA) {
  const plan = SA.CAMPAIGN_MAP?.chapters || [];
  if (plan.length !== SA.CAMPAIGN.length || plan.some((ch, ci) => ch.stages.length !== SA.CAMPAIGN[ci].plannedStages))
    throw new Error('战役路线图与计划关数不一致');
  return plan.flatMap((ch, chapter) => ch.stages.map((entry, stage) => ({ chapter, stage, entry })));
}

// 已实施关沿用正式规格；计划关必须有逐关预算与结构化奖励、材料配置；网格统一取物理底图。
function previewStageSpec(SA, chapter, stage) {
  const route = plannedRoute(SA), index = route.findIndex(row => row.chapter === chapter && row.stage === stage);
  if (index < 0) throw new Error('预演关卡不在路线图内');
  const entry = route[index].entry, ruleIndex = stageRules.findIndex(row => row.chapter === chapter && row.stage === stage);
  const saved = authoritativeStageRecord(SA, chapter, stage);
  if (!Array.isArray(entry.rewardModules) && SA.CAMPAIGN[chapter]?.stages[stage] && !SA.CAMPAIGN[chapter].stages[stage].unfinished)
    return stageSpec(SA, chapter, stage);
  if (ruleIndex < 0 || !saved && !Array.isArray(entry.rewardModules) || !Number.isInteger(entry.enemyMaterial)) {
    const error = new Error(`第 ${chapter + 1} 章第 ${stage + 1} 关缺少奖励、材料或预算的结构化生成配置`);
    error.code = 'EVOLVE_STAGE_CONFIG_MISSING'; // 调用方可以据此区分计划关缺配置和非法参数。
    throw error;
  }
  const rule = stageRules[ruleIndex];
  const mat = entry.enemyMaterial;
  if (mat < 1 || mat > SA.MAT_MAX) throw new Error(`第 ${chapter + 1} 章第 ${stage + 1} 关材料上限无效`);
  const { requiredModules, allowedModules, allowedMaterials } = stageModuleSpec(SA, chapter, stage, mat);
  const actual = SA.Camp.stage(chapter, stage);
  const terrain = Object.entries(SA.TERRAINS).find(([, value]) => entry.terrain?.includes(value.name))?.[0];
  return { chapter, stage, name: actual?.name || entry.car, terrain: actual?.terrain || terrain || 'flat', style: actual?.style || null,
    bounds: SA.CAMPAIGN[chapter].bounds, boss: actual?.boss ?? /★/.test(entry.role || ''),
    chapterHasBoss: SA.CAMPAIGN_MAP.chapters[chapter].stages.some(row => /★/.test(row.role || '')),
    rewardModule: requiredModules[0] || null, requiredModules, uniqueLoot: actual?.uniqueLoot || [],
    mat, allowedMaterials, grid: SA.V.fullGrid(),
    allowedModules, availableMods: allowedModules, budget: rule.budget, baseBudget: rule.budget,
    budgetStatus: rule.status,
    target: { bossWinRate: /★/.test(entry.role || '') ? [0.6, 0.7] : [0.65, 0.8] } };
}

function moduleIds(SA, spec, predicate) {
  return spec.availableMods.filter(id => SA.MODULES[id] && (!predicate || predicate(SA.MODULES[id], id)));
}

// 专属件与腿挂件共用正式装配限制；生成器不能为骑士奖励回退成履带车。
function requiresBiped(SA, id) {
  return !!(SA.MODULES[id]?.legPart || (id && SA.isBipedOnly({ id })));
}

function cellValue(SA, id, mt) {
  return SA.cellValue({ id, mt });
}

function materialFor(SA, id, spec) {
  return (spec.allowedMaterials || [spec.mat]).find(mt => mt >= SA.minMt(id) && mt <= SA.maxMt(id)) || null;
}

function regionBounds(SA, v) {
  const region = SA.V.region(v);
  return { c0: region.c0, c1: region.c1, r0: region.r0, bottom: SA.V.CH };
}

// 只用 SA.V.canPut 的 fit=true 分支，避免生成器绕过连通、侧挂和撞击件规则。
function tryPlace(SA, v, id, mt, rng, tries = 120, layer = null) {
  const f = SA.fp(id), bounds = regionBounds(SA, v), moduleLayer = SA.MODULES[id]?.layer, placementLayer = layer || (moduleLayer === 'ram' ? 'ram' : SA.V.layerOf(id)), storageLayer = SA.V.layerOf(id);
  // 腿件挂位在胯和小腿，不能沿用「底盘上方」的普通侧挂搜索范围。
  // 唯一挂点、同类数量和真双足限制仍由正式装配规则判断。
  if (SA.MODULES[id]?.legPart) {
    for (let r = SA.K.ROWS - f.h; r >= bounds.r0; r--)
      for (let c = bounds.c0; c <= bounds.c1 - f.w + 1; c++) {
        const check = SA.V.canPut(v, id, r, c);
        if (check.ok && check.fit) { v.side[r][c] = SA.newCell(id, mt); return true; }
      }
    return false;
  }
  // 撞击件必须放在主体最前端；随机撒在车身中会通过 canPut，但会在出战检查时悬空。
  if (!layer && moduleLayer === 'ram') {
    for (let r = bounds.bottom; r >= bounds.r0; r--)
      for (let c = bounds.c0; c <= bounds.c1 - f.w + 1; c++) {
        const check = SA.V.canPut(v, id, r, c);
        if (check.ok && check.fit) { v[storageLayer][r][c] = SA.newCell(id, mt); return true; }
      }
    return false;
  }
  for (let i = 0; i < tries; i++) {
    const maxR = placementLayer === 'chassis' ? SA.V.chassisRow(id) : bounds.bottom - f.h;
    const r = placementLayer === 'chassis' ? SA.V.chassisRow(id) : bounds.r0 + rng.int(Math.max(1, maxR - bounds.r0 + 1));
    const maxC = bounds.c1 - f.w + 1;
    if (maxC < bounds.c0) return false;
    const c = bounds.c0 + rng.int(maxC - bounds.c0 + 1);
    const check = SA.V.canPut(v, id, r, c);
    if (!check.ok || !check.fit) continue;
    v[storageLayer][r][c] = SA.newCell(id, mt);
    return true;
  }
  return false;
}

// 直射武器优先贴车体前缘，避免生成“stats.canDeploy 但炮口被己方模块挡住”的假合法车。
function tryWeapon(SA, v, id, mt, rng) {
  const f = SA.fp(id), bounds = regionBounds(SA, v);
  if (SA.MODULES[id]?.indirect || SA.MODULES[id]?.layer !== 'body') return tryPlace(SA, v, id, mt, rng);
  const front = bounds.c1 - f.w + 1;
  for (let r = bounds.r0; r <= bounds.bottom - f.h; r++) {
    const check = SA.V.canPut(v, id, r, front);
    if (check.ok && check.fit) { v.body[r][front] = SA.newCell(id, mt); return true; }
  }
  return tryPlace(SA, v, id, mt, rng);
}

function counts(SA, v) {
  return SA.V.countIds(v);
}

function hasWeapon(SA, v) {
  return Object.keys(counts(SA, v)).some(id => isWeapon(SA.MODULES[id]));
}

// 近战撞击件也是武器；底盘自带踢击不能替代独立武器模块。
function isWeapon(m) { return !!(m?.dmg || m?.ram || m?.punch); }

// 构筑夹具共用真实整车检查，防止旧缓存、升级和保底路径漏检。
function constructionConditions(SA, v, spec) {
  const stats = SA.V.stats(v, { deferHeat: true });
  const allowedModules = spec.allowedModules || spec.availableMods || [];
  const allowedMaterials = spec.allowedMaterials || [spec.mat];
  const test = SA.V.create('关卡网格检查'); test.lim = { ...spec.grid };
  const bounds = regionBounds(SA, test);
  let materials = true, grid = v.lim?.cols === spec.grid.cols && v.lim?.rows === spec.grid.rows;
  SA.V.each(v, (cell, r, c) => {
    if (!allowedMaterials.includes(cell.mt || 1) || (cell.mt || 1) < SA.minMt(cell.id) || (cell.mt || 1) > SA.maxMt(cell.id)) materials = false;
    const f = SA.fp(cell.id);
    if (r < bounds.r0 || r + f.h - 1 > bounds.bottom + 1 || c < bounds.c0 || c + f.w - 1 > bounds.c1) grid = false;
  });
  return {
    construction: mandatoryOk(SA, v) && stats.canDeploy && !stats.blocked?.length,
    grid,
    modulePool: Object.keys(counts(SA, v)).every(id => allowedModules.includes(id) && !SA.MODULES[id]?.retired),
    materials,
    budget: Number.isFinite(stats.value) && stats.value <= spec.budget,
    reward: rewardPresent(SA, v, spec),
  };
}

function legalVehicle(SA, v, spec) {
  return Object.values(constructionConditions(SA, v, spec)).every(Boolean);
}

// 关卡候选必须展示本关奖励；标尺和拆奖励对照仍可使用普通合法车。
function rewardPresent(SA, vehicle, spec) {
  const required = spec.requiredModules || (spec.rewardModule ? [spec.rewardModule] : []);
  const existing = counts(SA, vehicle);
  return required.every(id => !!existing[id]);
}

function pickWeapon(SA, spec, rng, style) {
  const ids = moduleIds(SA, spec, m => m.cat === 'firepower');
  const preferred = ids.filter(id => {
    const m = SA.MODULES[id];
    if (style === 'rush') return m.ram || m.heatToEnemy || m.tether;
    if (style === 'kite') return m.indirect || m.tether || m.salvo;
    if (style === 'turtle') return m.indirect || m.splash || m.dmg > 25;
    return true;
  });
  return rng.pick(preferred.length ? preferred : ids);
}

// 侧挂先尝试复用已有装甲；没有合适宿主时才补本关允许的最低价装甲。
function placeSideWithHost(SA, v, spec, id) {
  const mt = materialFor(SA, id, spec), sideSize = SA.fp(id), bounds = regionBounds(SA, v);
  if (mt == null || !spec.availableMods.includes(id)) return false;
  const putSide = () => {
    const bottom = SA.MODULES[id].legPart ? SA.K.ROWS : bounds.bottom;
    for (let r = bottom - sideSize.h; r >= bounds.r0; r--)
      for (let c = bounds.c0; c <= bounds.c1 - sideSize.w + 1; c++) {
        const check = SA.V.canPut(v, id, r, c);
        if (!check.ok || !check.fit) continue;
        v.side[r][c] = SA.newCell(id, mt);
        if (legalVehicle(SA, v, spec)) return true;
        v.side[r][c] = null;
      }
    return false;
  };
  if (putSide()) return true;
  // 腿件依附真双足，骑士手臂依附连通车体；补一块装甲不能替代这些挂接条件。
  if (SA.MODULES[id].legPart || SA.MODULES[id].knight) return false;
  const hosts = moduleIds(SA, spec, (m, hostId) => ['plate', 'armor', 'armor_heavy'].includes(hostId) &&
    SA.fp(hostId).w >= sideSize.w && SA.fp(hostId).h >= sideSize.h)
    .filter(hostId => materialFor(SA, hostId, spec) != null)
    .sort((a, b) => cellValue(SA, a, materialFor(SA, a, spec)) - cellValue(SA, b, materialFor(SA, b, spec)));
  for (const hostId of hosts) {
    const f = SA.fp(hostId), hostMt = materialFor(SA, hostId, spec);
    if (SA.V.stats(v, { deferHeat: true }).value + cellValue(SA, hostId, hostMt) + cellValue(SA, id, mt) > spec.budget) continue;
    for (let r = bounds.bottom - f.h; r >= bounds.r0; r--)
      for (let c = bounds.c0; c <= bounds.c1 - f.w + 1; c++) {
        const check = SA.V.canPut(v, hostId, r, c);
        if (!check.ok || !check.fit) continue;
        v.body[r][c] = SA.newCell(hostId, hostMt);
        if (!SA.V.blockedList(v).length && putSide()) return true;
        v.body[r][c] = null;
      }
  }
  return false;
}

// 随机尝试全部失败时的保底车。保底车只保证必需件和一个武器，
// 这样某一档的预算 / 尺寸变化也不会让种群初始化陷入无限循环。
function minimalVehicle(SA, spec, forcedModule = null) {
  const required = spec.requiredModules || (spec.rewardModule ? [spec.rewardModule] : []);
  if (required.length > 1) return requiredVehicle(SA, spec, new RNG(1009 + spec.chapter * 101 + spec.stage));
  if (!forcedModule) forcedModule = required[0] || null;
  if (forcedModule && !spec.availableMods.includes(forcedModule)) return null;
  const needsBiped = requiresBiped(SA, forcedModule) || required.some(id => requiresBiped(SA, id));
  if (needsBiped && !spec.availableMods.includes('biped')) return null;
  if (forcedModule && required.length === 1 && forcedModule !== required[0] && SA.MODULES[forcedModule]?.layer === 'side') {
    // 先做普通奖励基车时仍保留额外骑士件要求的底盘，随后再挂侧件。
    const baseSpec = needsBiped ? { ...spec, availableMods: spec.availableMods.filter(id =>
      SA.MODULES[id]?.layer !== 'chassis' || id === 'biped') } : spec;
    const requiredBase = minimalVehicle(SA, baseSpec);
    return requiredBase && placeSideWithHost(SA, requiredBase, spec, forcedModule) ? requiredBase : null;
  }
  const v = SA.V.create(`保底候选·${spec.chapter + 1}-${spec.stage + 1}`);
  v.lim = { ...spec.grid };
  const bounds = regionBounds(SA, v), putFirst = (id, preferredRows = null) => {
    const f = SA.fp(id), layer = SA.V.layerOf(id), placementLayer = SA.MODULES[id].layer;
    const rows = preferredRows || (placementLayer === 'chassis' ? [SA.V.chassisRow(id)] : placementLayer === 'ram' ? Array.from({ length: bounds.bottom - bounds.r0 + 1 }, (_, i) => bounds.bottom - i) : Array.from({ length: bounds.bottom - f.h - bounds.r0 + 1 }, (_, i) => bounds.bottom - f.h - i));
    for (const r of rows)
      for (let c = bounds.c0; c <= bounds.c1 - f.w + 1; c++) {
        const check = SA.V.canPut(v, id, r, c);
        if (check.ok && check.fit) {
          const mt = materialFor(SA, id, spec);
          if (mt == null) continue;
          v[layer][r][c] = SA.newCell(id, mt);
          // 保底布局也要预留直射通道；后装的驾驶舱 / 锅炉不能堵住已装武器。
          if (!SA.V.blockedList(v).length) return true;
          v[layer][r][c] = null;
        }
      }
    return false;
  };
  // 覆盖检查或奖励车明确指定底盘时，保底构筑也必须真正使用它；否则整件四足/双足永远只会回退成履带。
  const chassis = needsBiped ? 'biped' : forcedModule && SA.MODULES[forcedModule]?.layer === 'chassis' ? forcedModule :
    (spec.availableMods.includes('track') ? 'track' : (moduleIds(SA, spec, m => m.layer === 'chassis')[0] || 'track'));
  putFirst(chassis);
  // 巨炮和奖励撞击件需要先贴到底盘，再围绕它补齐驾驶舱和锅炉，
  // 否则大尺寸火力件会因没有支撑或撞击件没有挂点而永远生成失败。
  // 侧炮需要完整主体作挂点，必须等锅炉等主体装好后再挂，不能当主体武器抢先摆放。
  const forcedSide = forcedModule && SA.MODULES[forcedModule]?.layer === 'side' ? forcedModule : null;
  const forcedWeapon = forcedModule && !forcedSide && SA.MODULES[forcedModule]?.dmg ? forcedModule : null;
  const forcedRam = forcedModule && SA.MODULES[forcedModule]?.layer === 'ram' ? forcedModule : null;
  if (forcedWeapon) putFirst(forcedWeapon);
  if (forcedRam) putFirst(forcedRam);
  const forcedUtility = forcedModule && !forcedWeapon && !forcedRam && !forcedSide && SA.MODULES[forcedModule]?.layer !== 'chassis' ? putFirst(forcedModule) : false;
  // 巨炮占四行时，驾驶舱和锅炉从炮身上方开始找位置，
  // 放到炮口旁会被判作遮挡，形成“可部署但不能开火”的假候选。
  const highRows = forcedWeapon && SA.fp(forcedWeapon).w >= 4 ? Array.from({ length: bounds.bottom - bounds.r0 + 1 }, (_, i) => bounds.r0 + i) : null;
  // 基础构筑只补底盘、驾驶舱、锅炉、武器；冷却和装甲不属于硬要求。
  // 明确要求展示某奖励件时可额外加入，但同功能必需件不重复购买。
  for (const predicate of [(m, id) => SA.isCockpit(id), m => m.supply]) {
    if (Object.keys(counts(SA, v)).some(id => predicate(SA.MODULES[id], id))) continue;
    // 侧挂宿主另由装甲承担，锅炉只需满足本关原有核心件规则。
    const id = moduleIds(SA, spec, predicate)[0];
    if (!id || !putFirst(id, highRows)) return null;
  }
  const weapon = moduleIds(SA, spec, isWeapon)[0];
  if (forcedSide && !isWeapon(SA.MODULES[forcedSide]) && !hasWeapon(SA, v) && (!weapon || !putFirst(weapon))) return null;
  if (forcedSide && !placeSideWithHost(SA, v, spec, forcedSide)) return null;
  if (!hasWeapon(SA, v) && (!weapon || !putFirst(weapon))) return null;
  // 奖励件可能是冷却、控制或装甲件；保底车也要优先尝试放入，
  // 否则“必须包含奖励件”的章节选择会被保底路径悄悄破坏。
  if (forcedModule && !forcedWeapon && !forcedRam && !forcedSide && SA.MODULES[forcedModule].layer !== 'chassis' && !forcedUtility) putFirst(forcedModule);
  return legalVehicle(SA, v, spec) && (!forcedModule || counts(SA, v)[forcedModule]) ? v : null;
}

function randomVehicle(SA, spec, rng, forcedModule = null) {
  if (forcedModule && !spec.availableMods.includes(forcedModule)) return null;
  const v = SA.V.create(`进化候选·${spec.chapter + 1}-${spec.stage + 1}-${rng.int(100000)}`);
  v.lim = { ...spec.grid };
  const chassisIds = moduleIds(SA, spec, m => m.layer === 'chassis');
  const style = rng.pick(SA.Battle.aiStyles.filter(item => !item.training).map(item => item.id));
  const needsBiped = requiresBiped(SA, forcedModule) ||
    (spec.requiredModules || (spec.rewardModule ? [spec.rewardModule] : [])).some(id => requiresBiped(SA, id));
  if (needsBiped && !chassisIds.includes('biped')) return null;
  const forcedChassis = needsBiped ? 'biped' : forcedModule && SA.MODULES[forcedModule]?.layer === 'chassis' ? forcedModule : null;
  const chassis = forcedChassis || rng.pick(chassisIds) || 'track';
  // 窄预算先留足必需件的钱；额外履带也按整车价值支付，不能固定放两段。
  const minimum = minimalVehicle(SA, spec, forcedModule || chassis);
  const spare = minimum ? Math.max(0, spec.budget - SA.V.stats(minimum, { deferHeat: true }).value) : 0;
  const maxTracks = Math.min(3, Math.floor(spec.grid.cols / 2), 1 + Math.floor(spare / cellValue(SA, chassis, materialFor(SA, chassis, spec))));
  const chassisCount = chassis === 'track' ? 1 + rng.int(maxTracks) : 1;
  for (let i = 0; i < chassisCount; i++) tryPlace(SA, v, chassis, materialFor(SA, chassis, spec), rng, 100, 'chassis');

  const body = [
    moduleIds(SA, spec, (m, id) => SA.isCockpit(id))[0] || 'helmet',
    moduleIds(SA, spec, m => m.supply)[0] || 'boiler',
  ];
  for (const id of body) {
    const forced = forcedModule && SA.MODULES[forcedModule];
    const sameRole = forced && ((SA.isCockpit(id) && SA.isCockpit(forcedModule)) || (SA.MODULES[id].supply && forced.supply));
    const selected = sameRole ? forcedModule : id;
    tryPlace(SA, v, selected, materialFor(SA, selected, spec), rng);
  }

  // 撞击件可独立作战；非武器奖励只补一次，避免占用有限预算。
  const forcedIsWeapon = !!(forcedModule && isWeapon(SA.MODULES[forcedModule]));
  const weapon = forcedIsWeapon ? forcedModule : pickWeapon(SA, spec, rng, style);
  if (weapon && !counts(SA, v)[weapon]) tryWeapon(SA, v, weapon, materialFor(SA, weapon, spec), rng);
  if (forcedModule && !counts(SA, v)[forcedModule]) tryPlace(SA, v, forcedModule, materialFor(SA, forcedModule, spec), rng, 160);
  if (rng.chance(0.55)) {
    const second = pickWeapon(SA, spec, rng, style);
    if (second && second !== weapon) tryWeapon(SA, v, second, materialFor(SA, second, spec), rng);
  }
  const armorIds = moduleIds(SA, spec, m => m.cat === 'structure');
  const coolingIds = moduleIds(SA, spec, m => m.cat === 'cooling');
  const controls = moduleIds(SA, spec, m => m.cat === 'control' && !m.cockpit);
  const energy = moduleIds(SA, spec, m => m.cat === 'energy' && !m.supply);
  const optional = style === 'rush' ? [...armorIds, ...armorIds, ...energy] : [...armorIds, ...coolingIds, ...controls, ...energy];
  const targetCount = 3 + rng.int(6);
  for (let i = 0; i < targetCount; i++) {
    const id = rng.pick(optional);
    if (!id || cellValue(SA, id, materialFor(SA, id, spec)) + SA.V.stats(v, { deferHeat: true }).value > spec.budget) continue;
    tryPlace(SA, v, id, materialFor(SA, id, spec), rng);
  }
  if (spec.availableMods.includes('side_cannon') && rng.chance(0.3)) tryPlace(SA, v, 'side_cannon', materialFor(SA, 'side_cannon', spec), rng, 120, 'side');
  // 有双足且本次模块池已开放腿件时，才抽样安装；旧关卡不额外消耗随机数。
  if (chassis === 'biped') for (const id of moduleIds(SA, spec, m => m.legPart)) {
    const mt = materialFor(SA, id, spec);
    if (mt != null && !counts(SA, v)[id] && rng.chance(0.5) &&
      SA.V.stats(v, { deferHeat: true }).value + cellValue(SA, id, mt) <= spec.budget) tryPlace(SA, v, id, mt, rng);
  }
  if (style === 'rush') {
    const ramIds = moduleIds(SA, spec, m => m.layer === 'ram');
    const ram = rng.pick(ramIds);
    if (ram) tryPlace(SA, v, ram, materialFor(SA, ram, spec), rng);
  }
  if (legalVehicle(SA, v, spec) && (!forcedModule || counts(SA, v)[forcedModule])) return v;
  return minimalVehicle(SA, spec, forcedModule);
}

// 多件奖励的构筑按不同首件重复尝试；底盘、驾驶舱等核心奖励可直接替代旧核心件。
function requiredVehicle(SA, spec, rng) {
  const required = spec.requiredModules || (spec.rewardModule ? [spec.rewardModule] : []);
  // 多奖励逐件构筑时，先按完整清单定底盘；不能因当前首件是通用件而丢失双足要求。
  if (required.some(id => requiresBiped(SA, id))) {
    if (!spec.availableMods.includes('biped')) return null;
    spec = { ...spec, availableMods: spec.availableMods.filter(id =>
      SA.MODULES[id]?.layer !== 'chassis' || id === 'biped') };
  }
  for (let attempt = 0; attempt < 128; attempt++) {
    const first = required.length ? required[attempt % required.length] : null;
    const partial = first ? { ...spec, requiredModules: [first] } : spec;
    const vehicle = randomVehicle(SA, partial, rng, first);
    if (!vehicle) continue;
    for (const id of required) {
      if (counts(SA, vehicle)[id]) continue;
      // 先在现有布局中补奖励；只有放不下时才移走同职责的旧件，避免无条件丢掉已解锁主炮。
      const replacing = [];
      SA.V.each(vehicle, (cell, r, c, layer) => {
        if (required.includes(cell.id)) return;
        if (SA.MODULES[id]?.layer === 'chassis' && SA.MODULES[cell.id]?.layer === 'chassis') replacing.push({ layer, r, c });
        else if (SA.isCockpit(id) && SA.isCockpit(cell.id)) replacing.push({ layer, r, c });
        else if (isWeapon(SA.MODULES[id]) && isWeapon(SA.MODULES[cell.id])) replacing.push({ layer, r, c });
      });
      const mt = materialFor(SA, id, spec);
      if (mt == null) break;
      const place = () => isWeapon(SA.MODULES[id]) ? tryWeapon(SA, vehicle, id, mt, rng) :
        tryPlace(SA, vehicle, id, mt, rng, 160);
      if (!place()) {
        for (const cell of replacing) {
          SA.V.remove(vehicle, cell.layer, cell.r, cell.c);
          if (place()) break;
        }
      }
    }
    if (legalVehicle(SA, vehicle, spec)) return vehicle;
  }
  // 随机车可能被可选件占满；耗尽后从最简车补奖励，先定底盘、最后补侧挂宿主。
  // 底盘的存储层也是 body，必须按模块的实际职责排序，不能用 layerOf 判断。
  const ordered = [...required].sort((a, b) => {
    const priority = id => SA.MODULES[id]?.layer === 'chassis' ? 0 : SA.MODULES[id]?.layer === 'side' ? 2 : 1;
    return priority(a) - priority(b);
  });
  // 不同基础武器的射界不同；逐一复用最简布局，保留相同解锁集合与全部限制。
  for (const weapon of moduleIds(SA, spec, isWeapon)) {
    const first = ordered[0] || null, installed = first ? [first] : [];
    const availableMods = [weapon, ...spec.availableMods.filter(id => id !== weapon)];
    const vehicle = minimalVehicle(SA, { ...spec, availableMods, requiredModules: installed }, first);
    if (!vehicle) continue;
    for (const id of ordered) {
      if (counts(SA, vehicle)[id]) continue;
      const partial = { ...spec, requiredModules: [...installed, id] }, mt = materialFor(SA, id, spec);
      if (mt == null) break;
      // 中间态只检查已补齐的奖励，末尾仍按完整规格验证全部硬条件。
      const placed = SA.MODULES[id]?.layer === 'side' ? placeSideWithHost(SA, vehicle, partial, id) :
        isWeapon(SA.MODULES[id]) ? tryWeapon(SA, vehicle, id, mt, rng) : tryPlace(SA, vehicle, id, mt, rng, 160);
      if (!placed) break;
      installed.push(id);
    }
    if (legalVehicle(SA, vehicle, spec)) return vehicle;
  }
  return null;
}

function mandatoryOk(SA, v) {
  const c = counts(SA, v);
  return Object.keys(c).some(id => SA.MODULES[id]?.layer === 'chassis') &&
    Object.keys(c).some(id => SA.isCockpit(id)) && Object.keys(c).some(id => SA.MODULES[id]?.supply) &&
    hasWeapon(SA, v);
}

function optionalCells(SA, v) {
  const out = [];
  SA.V.each(v, (cell, r, c, layer) => {
    const m = SA.MODULES[cell.id];
    // 冷却、装甲和重复的必需件都允许删除；删掉最后一个必需件会被最终合法性校验拒绝。
    if (m.layer !== 'chassis') out.push({ cell, r, c, layer });
  });
  return out;
}

function mutate(SA, source, spec, rng, trace = null, structuralOnly = false) {
  const out = SA.V.clone(source);
  out.name = `${source.name}·变异${rng.int(100000)}`;
  const op = rng.int(structuralOnly ? 4 : 5);
  if (trace) trace.push(op);
  const cells = optionalCells(SA, out);
  if (op === 0 || !cells.length) {
    const id = rng.pick(spec.availableMods.filter(x => !SA.MODULES[x].retired));
    if (id && cellValue(SA, id, materialFor(SA, id, spec)) + SA.V.stats(out, { deferHeat: true }).value <= spec.budget) tryPlace(SA, out, id, materialFor(SA, id, spec), rng);
  } else if (op === 1) {
    const target = rng.pick(cells);
    if (target) SA.V.remove(out, target.layer, target.r, target.c);
  } else if (op === 2) {
    const target = rng.pick(cells), f = target && SA.fp(target.cell.id);
    if (target && f) {
      const bounds = regionBounds(SA, out);
      const r = bounds.r0 + rng.int(Math.max(1, bounds.bottom - f.h - bounds.r0 + 1));
      const c = bounds.c0 + rng.int(Math.max(1, bounds.c1 - f.w - bounds.c0 + 2));
      SA.V.move(out, target.layer, target.r, target.c, r, c);
    }
  } else if (op === 3) {
    const target = rng.pick(cells);
    const same = target && spec.availableMods.filter(id => SA.V.layerOf(id) === target.layer && SA.fp(id).w === SA.fp(target.cell.id).w && SA.fp(id).h === SA.fp(target.cell.id).h);
    if (target && same?.length) {
      SA.V.remove(out, target.layer, target.r, target.c);
      const id = rng.pick(same), check = SA.V.canPut(out, id, target.r, target.c);
      if (check.ok && check.fit) out[target.layer][target.r][target.c] = SA.newCell(id, materialFor(SA, id, spec));
    }
  } else {
    const target = rng.pick(cells);
    if (target) target.cell.lv = clamp((target.cell.lv || 0) + 1, 0, SA.K.UP_MAX);
  }
  return legalVehicle(SA, out, spec) ? out : null;
}

// ---------- 评分与对战 ----------
function invertResult(result) {
  const swap = value => value === 'p' ? 'e' : value === 'e' ? 'p' : 'draw';
  return { ...result, winner: swap(result.winner), pDealt: result.eDealt, eDealt: result.pDealt,
    events: { p: result.events?.e || {}, e: result.events?.p || {} }, effectStats: { p: result.effectStats?.e || {}, e: result.effectStats?.p || {} } };
}

function performanceScore(result, side, configWeights) {
  const e = result.events?.[side] || {}, m = result.metrics || {}, total = Math.max(0.1, result.t);
  // 弹开仍算命中事件，但没有造成有效伤害；表现分用有效命中率，避免厚甲前的跳弹把枪法评分抬高。
  const fire = Math.max(1, e.fire || 0), effectiveHit = Math.max(0, (e.hit || 0) - (e.ricochet || 0)), hitRate = effectiveHit / fire;
  const dealt = side === 'p' ? result.pDealt : result.eDealt;
  let score = configWeights.base;
  score += clamp(hitRate, 0, 1) * configWeights.hitRate;
  score += (e.hit ? clamp((e.chargedHit || 0) / e.hit, 0, 1) : 0) * configWeights.chargedHit;
  score += clamp((m.nearTime || 0) / total, 0, 1) * configWeights.closeCombat;
  score += clamp((e.ram || 0) + (e.knock || 0), 0, 8) / 8 * configWeights.collision;
  score += clamp((e.terrainBlock || 0) + (e.highHit || 0), 0, 8) / 8 * configWeights.terrain;
  score += clamp(e.destroyed || 0, 0, 8) / 8 * configWeights.dismantle;
  if (result.winner === side && /驾驶舱|投降/.test(result.reason || '')) score += configWeights.clean;
  score += (1 - clamp(Math.abs(result.t - 45) / 45, 0, 1)) * configWeights.tempo;
  if (result.winner === side && /烧干/.test(result.reason || '')) score += configWeights.enemyHeatDeath;
  if (result.winner !== side && /烧干/.test(result.reason || '')) score += configWeights.ownHeatDeath;
  if (result.winner === 'draw') score += configWeights.draw;
  if (result.timeout) score += configWeights.timeout;
  const farInefficient = (m.farTime || 0) / total * (dealt < 0.25 * (side === 'p' ? result.eDealt + 1 : result.pDealt + 1) ? 1 : 0);
  score -= farInefficient * Math.abs(configWeights.distantInefficient);
  score -= (m.noEngageTime || 0) / total * Math.abs(configWeights.noEngage);
  return clamp(score, 0, 100);
}

// 确定性对局缓存按本次调用独立创建。
//
// 评分和选关证据会重复请求同一组双向对局；缓存只保存 duel() 的聚合结果，
// 不跨规则指纹复用，也不缓存 Battle.simulate 的完整状态，避免改变
// 随机种子语义或把大量事件对象留在内存里。车辆键必须包含材料和改装等级，
// 因为 SA.V.encode() 只表示布局。
function createDuelCache(SA, maxEntries = 50000) {
  const entries = new Map(), fingerprints = new WeakMap(), fingerprintIds = new Map();
  let nextVehicleId = 1;
  let hits = 0, misses = 0, evictions = 0;
  const vehicleKey = vehicle => {
    if (!vehicle || typeof vehicle !== 'object') return String(vehicle);
    let key = fingerprints.get(vehicle);
    if (!key) {
      const fingerprint = JSON.stringify(cellsOf(SA, vehicle));
      key = fingerprintIds.get(fingerprint);
      if (!key) { key = nextVehicleId++; fingerprintIds.set(fingerprint, key); }
      fingerprints.set(vehicle, key);
    }
    return key;
  };
  return {
    key(candidate, opponent, spec, seed, games) {
      return `${vehicleKey(candidate)}|${vehicleKey(opponent)}|${spec?.style || 'wander'}|${spec?.referenceStyle || 'wander'}|${spec?.terrain || 'flat'}|${spec?.bounds?.left ?? ''},${spec?.bounds?.right ?? ''}|${seed}|${games}`;
    },
    get(key) {
      if (!entries.has(key)) { misses++; return undefined; }
      hits++;
      const value = entries.get(key);
      // 维持简单的 LRU 顺序；结果本身只读，避免深拷贝战斗事件造成额外开销。
      entries.delete(key); entries.set(key, value);
      return value;
    },
    set(key, value) {
      if (entries.has(key)) entries.delete(key);
      entries.set(key, value);
      while (entries.size > Math.max(1, maxEntries)) { entries.delete(entries.keys().next().value); evictions++; }
    },
    summary() {
      const total = hits + misses;
      return { entries: entries.size, maxEntries, hits, misses, evictions, hitRate: hits / Math.max(1, total) };
    },
  };
}

function duelRows(SA, candidate, opponent, spec, seed, start, count) {
  // 每轮两局的顺序和随机种子与同步 duel 完全一致；分包只改变 worker 分工。
  const rows = [];
  for (let i = start; i < start + count; i++) {
    const seedA = seed + i * 2;
    const a = SA.Battle.simulate({ p: candidate, e: opponent, pAim: 0.8, eAim: 0.8, pStyle: spec.style || 'wander', eStyle: spec.referenceStyle || 'wander', terrain: spec.terrain, bounds: spec.bounds, seed: seedA });
    const b = invertResult(SA.Battle.simulate({ p: opponent, e: candidate, pAim: 0.8, eAim: 0.8, pStyle: spec.referenceStyle || 'wander', eStyle: spec.style || 'wander', terrain: spec.terrain, bounds: spec.bounds, seed: seedA + 1 }));
    rows.push({ result: a, seed: seedA }, { result: b, seed: seedA + 1 });
  }
  return rows;
}

function reduceDuelRows(rows, games) {
  if (rows.length !== games * 2) throw new Error('复测对局数量不符');
  let wins = 0, draws = 0, totalTime = 0, performance = 0, resultSample = null;
  for (const { result: r, seed } of rows) {
    if (r.winner === 'p') wins++; else if (r.winner === 'draw') draws++;
    totalTime += r.t; performance += performanceScore(r, 'p', config.performance);
    resultSample = resultSample || { ...r, seed };
  }
  const n = games * 2;
  return { wins, draws, n, winRate: (wins + draws * 0.5) / Math.max(1, n), time: totalTime / Math.max(1, n), performance: performance / Math.max(1, n), sample: resultSample };
}

function duel(SA, candidate, opponent, spec, seed, games, duelCache = null) {
  // games 是双向配对轮数；60 轮＝双方各 60 场，共 120 场，结果 n 记实际场数。
  // 关卡规格带入章节边界；通用对局的规格没有 bounds，仍按无限场地模拟。
  const cacheKey = duelCache?.key(candidate, opponent, spec, seed, games);
  if (cacheKey) {
    const cached = duelCache.get(cacheKey);
    if (cached) return cached;
  }
  const result = reduceDuelRows(duelRows(SA, candidate, opponent, spec, seed, 0, games), games);
  if (cacheKey) duelCache.set(cacheKey, result);
  return result;
}

// 缓存键保留层、坐标、模块、材料、改装等级与改造状态，避免同布局共用不同构筑的结果。
function cellsOf(SA, v) {
  const out = [];
  // 改造等级属于完整候选身份；必须同时进入记录和对局缓存键。
  SA.V.each(v, (cell, r, c, layer) => {
    const item = [layer === 'side' ? 1 : 0, r, c, cell.id, cell.mt || 1, cell.lv || 0];
    if (cell.refit) item.push({ refit: cell.refit });
    out.push(item);
  });
  return out;
}

// 只加装、升级新生或变异副本，向 90% 预算软目标探索；绝不删除模块或修改原种子、手工车和精英。
// 材料只能来自本关白名单，改装沿用游戏上限；每一步仍经过完整构筑检查，升不上去就保留当前合法车。
function approachBudget(SA, source, spec, rng = new RNG(1)) {
  let vehicle = SA.V.clone(source);
  const target = spec.budget * 0.9;
  let steps = 0;
  while (steps++ < 256 && SA.V.stats(vehicle, { deferHeat: true }).value < target) {
    const value = SA.V.stats(vehicle, { deferHeat: true }).value, choices = [];
    SA.V.each(vehicle, (cell, r, c, layer) => {
      const material = (spec.allowedMaterials || [spec.mat]).filter(mt => mt > (cell.mt || 1) && mt >= SA.minMt(cell.id) && mt <= SA.maxMt(cell.id)).sort((a, b) => a - b)[0];
      const upgrades = [];
      if (material != null) upgrades.push({ mt: material });
      if ((cell.lv || 0) < SA.K.UP_MAX) upgrades.push({ lv: (cell.lv || 0) + 1 });
      for (const change of upgrades) {
        const upgraded = { ...cell, ...change }, extra = SA.cellValue(upgraded) - SA.cellValue(cell);
        if (extra > 0 && value + extra <= spec.budget) choices.push({ r, c, layer, upgraded, extra });
      }
    });
    // 优先用不越过软目标的大步升级；只剩小缺口时允许在硬预算内跨过软目标。
    choices.sort((a, b) => Number(value + a.extra > target) - Number(value + b.extra > target) ||
      (value + a.extra > target ? a.extra - b.extra : b.extra - a.extra));
    let changed = false;
    // 先给小构筑加装模块，避免先升满小型底盘后重量或空间已无余量。
    const ids = spec.availableMods.filter(id => materialFor(SA, id, spec) != null && !SA.MODULES[id]?.retired &&
      value + cellValue(SA, id, materialFor(SA, id, spec)) <= spec.budget)
      .sort((a, b) => cellValue(SA, b, materialFor(SA, b, spec)) - cellValue(SA, a, materialFor(SA, a, spec)));
    for (const id of ids) {
      const candidate = SA.V.clone(vehicle), mt = materialFor(SA, id, spec);
      const placed = SA.V.layerOf(id) === 'side' ? placeSideWithHost(SA, candidate, spec, id) :
        isWeapon(SA.MODULES[id]) ? tryWeapon(SA, candidate, id, mt, rng) : tryPlace(SA, candidate, id, mt, rng, 40);
      if (!placed || !legalVehicle(SA, candidate, spec) || SA.V.stats(candidate, { deferHeat: true }).value <= value) continue;
      vehicle = candidate; changed = true; break;
    }
    if (!changed) {
      for (const choice of choices) {
        const candidate = SA.V.clone(vehicle), cell = choice.upgraded;
        cell.hp = Math.round(SA.mod(cell).hp * (1 + SA.upHp(cell.id) * (cell.lv || 0)));
        if (cell.max != null) cell.max = cell.hp;
        candidate[choice.layer][choice.r][choice.c] = cell;
        if (!legalVehicle(SA, candidate, spec)) continue;
        vehicle = candidate; changed = true; break;
      }
    }
    if (!changed) break;
  }
  return vehicle;
}

function healthRows(SA, a, b, spec, seed, games) {
  const rows = [];
  for (let i = 0; i < games; i++) {
    const first = SA.Battle.simulate({ p: a, e: b, pAim: 0.8, eAim: 0.8, pStyle: spec.style || 'wander', eStyle: spec.eStyle || 'wander', terrain: spec.terrain || 'flat', seed: seed + i * 2 });
    const second = invertResult(SA.Battle.simulate({ p: b, e: a, pAim: 0.8, eAim: 0.8, pStyle: spec.eStyle || 'wander', eStyle: spec.style || 'wander', terrain: spec.terrain || 'flat', seed: seed + i * 2 + 1 }));
    rows.push(first, second);
  }
  return rows;
}

function outcomeSummary(SA, rows) {
  const summary = { games: rows.length, draw: 0, heat: 0, timeout: 0, avgTime: 0, performances: [] };
  for (const row of rows) {
    if (row.winner === 'draw') summary.draw++;
    if (/烧干|锅炉/.test(row.reason || '')) summary.heat++;
    if (row.timeout || row.reason === '超时' || (row.t >= SA.K.BATTLE_TIME && row.winner === 'draw')) summary.timeout++;
    summary.avgTime += row.t || 0;
    summary.performances.push(performanceScore(row, 'p', config.performance));
  }
  summary.avgTime /= Math.max(1, rows.length);
  summary.drawRate = summary.draw / Math.max(1, rows.length);
  summary.heatRate = summary.heat / Math.max(1, rows.length);
  summary.timeoutRate = summary.timeout / Math.max(1, rows.length);
  summary.performance = { min: summary.performances.length ? Math.min(...summary.performances) : 0, max: summary.performances.length ? Math.max(...summary.performances) : 0, average: summary.performances.reduce((a, b) => a + b, 0) / Math.max(1, summary.performances.length) };
  return summary;
}

// P2 的系统健康测试：只产生报告，不自动修改任何战斗常数。正式参数搜索和数值调整仍需用户批准。
function healthCheck(games = 4) {
  const { SA } = loadGame();
  const anchors = [
    // 保留原有的三组固定对照车。
    SA.Camp.stage(0, 0).vehicle,
    SA.Camp.stage(1, 0).vehicle,
    SA.Camp.stage(1, 2).vehicle,
  ];
  const allRows = [];
  const pairs = [];
  for (let i = 0; i < anchors.length - 1; i++) {
    const rows = healthRows(SA, anchors[i], anchors[i + 1], { terrain: 'flat', style: 'wander' }, 9000 + i * 100, games);
    allRows.push(...rows);
    const summary = outcomeSummary(SA, rows);
    pairs.push({ a: anchors[i].name, b: anchors[i + 1].name, winRate: rows.filter(row => row.winner === 'p').length / Math.max(1, rows.length), drawRate: summary.drawRate, time: summary.avgTime, heatRate: summary.heatRate, timeoutRate: summary.timeoutRate, performance: summary.performance });
  }
  const normal = anchors[1], water = [];
  normal.lim = { cols: 8, rows: 6 };
  for (let count = 0; count <= 4; count++) {
    const v = SA.V.clone(normal);
    for (let i = 0; i < count; i++) tryPlace(SA, v, 'tank_s', 1, new RNG(700 + count * 10 + i));
    const row = duel(SA, v, anchors[2], { terrain: 'flat', style: 'wander' }, 12000 + count, Math.max(2, Math.floor(games / 2)));
    water.push({ tanks: count, winRate: row.winRate, time: row.time, rating: SA.V.stats(v).rating });
  }
  const turtle = SA.V.clone(normal); turtle.name = '龟缩水车';
  for (let i = 0; i < 4; i++) tryPlace(SA, turtle, 'tank_s', 1, new RNG(1400 + i));
  const kite = SA.V.clone(normal); kite.name = '风筝水车';
  for (let i = 0; i < 4; i++) tryPlace(SA, kite, 'tank_s', 1, new RNG(1500 + i));
  const drag = { turtle: duel(SA, turtle, anchors[2], { terrain: 'flat', style: 'turtle' }, 16000, games), kite: duel(SA, kite, anchors[2], { terrain: 'flat', style: 'kite' }, 17000, games) };
  // 在第一章第 3 关的隔离夹具中临时加入蒸汽喷射器。
  const lastSpec = stageSpec(SA, 1, 2), heatModule = 'steamjet', heatSpec = { ...lastSpec, availableMods: [...new Set([...lastSpec.availableMods, heatModule])] };
  let heatVehicle = null;
  for (let i = 0; i < 80 && !heatVehicle; i++) heatVehicle = randomVehicle(SA, heatSpec, new RNG(18001 + i * 31), heatModule) || minimalVehicle(SA, heatSpec, heatModule);
  const heatRows = heatVehicle ? healthRows(SA, heatVehicle, normal, { terrain: 'flat', style: 'rush' }, 18000, games) : [];
  const earlyHeatWins = heatRows.filter(row => row.winner === 'p' && row.t < 25 && /烧干|锅炉/.test(row.reason || '')).length;
  const parameterSearch = [];
  // P2 只在本地 VM 临时扰动热量、冷却、耗水和时长常数；每轮结束恢复原值，
  // 让报告能给出敏感度，但不会把任何推荐值写回游戏。
  const original = {
    IDLE_HEAT: SA.K.IDLE_HEAT, DISSIPATE: SA.K.DISSIPATE, WATER_PER_HEAT: SA.K.WATER_PER_HEAT,
    COOL_FULL: SA.K.COOL_FULL, BATTLE_TIME: SA.K.BATTLE_TIME, KNOCK_MAX: SA.K.KNOCK_MAX,
  };
  try {
    for (const key of Object.keys(original)) for (const factor of [0.9, 1, 1.1]) {
      SA.K[key] = ['BATTLE_TIME', 'KNOCK_MAX'].includes(key)
        ? Math.max(1, Math.round(original[key] * factor))
        : Math.max(0.01, original[key] * factor);
      const rows = healthRows(SA, anchors[1], anchors[2], { terrain: 'flat', style: 'wander' }, 19000 + parameterSearch.length * 20, Math.max(1, Math.min(2, games)));
      const summary = outcomeSummary(SA, rows);
      const distance = Math.abs(summary.avgTime - 45) + summary.heatRate * 50 + summary.timeoutRate * 50 + summary.drawRate * 30;
      parameterSearch.push({ key, factor, summary, distance });
    }
  } finally { Object.assign(SA.K, original); }
  const summary = outcomeSummary(SA, allRows);
  return { rules: ruleFingerprint(SA), games, outcomes: summary, pairs, water, drag: { turtle: { winRate: drag.turtle.winRate, time: drag.turtle.time }, kite: { winRate: drag.kite.winRate, time: drag.kite.time } }, heat: { available: !!heatVehicle, earlyHeatWins, games: heatRows.length }, parameterSearch, note: '本报告只定位热死、超时、平局、水箱边际、拖延收益和升温护栏；参数搜索只给出敏感度，不自动提交数值修改。' };
}

module.exports = {
  RNG, ruleFingerprint, stageSpec, previewStageSpec,
  randomVehicle, requiredVehicle, minimalVehicle, mutate, approachBudget,
  legalVehicle, constructionConditions, createDuelCache, healthCheck,
};
