/*
 * 随机无画面压力测试。
 *
 * 本脚本只调用游戏已有的 Node VM 入口、车辆校验和 Battle.simulate，不复制一套
 * 近似战斗规则。每局都使用固定种子，报告中的种子可以直接复现异常。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { loadGame } = require('./game-runtime');
const evolve = require('./evolve');
const { stageSources, moduleFixture } = require('./evolve-coverage');

function assertFinite(value, label) {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`${label} 出现 NaN/Infinity`);
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) assertFinite(child, `${label}.${key}`);
  }
}

function collectModules(SA, vehicle, target) {
  SA.V.each(vehicle, cell => target.add(cell.id));
}

function randomizeUpgrades(SA, vehicle, rng) {
  // 改装等级不改变摆放规则，但会改变耐久和价值；压力测试把 0～UP_MAX 都实际带入过局。
  SA.V.each(vehicle, cell => {
    if (rng.next() >= 0.35) return;
    const previousLv = cell.lv || 0, previousHp = cell.hp;
    cell.lv = rng.int(Number(SA.K.UP_MAX || 3) + 1);
    cell.hp = SA.V.maxHp(cell);
    // 升级增加重量；若这一格让原本合法的车超重，回滚这一格，避免把生成器
    // 的随机改装误报成游戏规则缺陷。
    if (!SA.V.stats(vehicle).canDeploy) { cell.lv = previousLv; cell.hp = previousHp; }
  });
}

function chassisFixtures(SA) {
  // 双足专项使用离线合法车，隔离关卡必带奖励的影响，并确保实战确实覆盖双足。
  const biped = SA.V.fromAscii('真双足夹具', [
    '........', '........', '........', '..KOL...', '...B....', '........',
  ]);
  const bipedStats = SA.V.stats(biped);
  if (!bipedStats.canDeploy || bipedStats.byId.biped !== 1 || !bipedStats.byId.cannon_s || bipedStats.issues.length)
    throw new Error(`真双足夹具非法：${JSON.stringify({ issues: bipedStats.issues, problems: bipedStats.problems })}`);

  // 两件四足使用 Q.Q：每件 4×2 子格，首尾相连且没有空子格；其余模块放在上方。
  const quad = SA.V.fromAscii('四足蜈蚣夹具', [
    '........', '........', '..C.....', '..K.....', '..OW....', 'Q.Q.....',
  ]);
  const stats = SA.V.stats(quad);
  if (!stats.canDeploy || stats.byId.quad !== 2 || stats.issues.length) throw new Error(`四足相连夹具非法：${JSON.stringify(stats.issues)}`);
  return { biped, quad };
}

function writeReport(report) {
  // tools/out 由仓库 .gitignore 管理；在受限沙箱里不可写时回退到 tools 根目录，
  // 这样压力测试仍能完成，正式环境会优先得到 tools/out/stress-*.json。
  const outDir = path.join(__dirname, 'out');
  const name = `stress-${report.seed}-${report.requested}.json`;
  let file = path.join(outDir, name);
  try {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(report, null, 2), 'utf8');
  } catch (error) {
    file = path.join(__dirname, 'stress-report.json');
    fs.writeFileSync(file, JSON.stringify({ ...report, outputError: error.code || String(error) }, null, 2), 'utf8');
  }
  return file;
}

function main() {
  const requested = Math.max(1, Number(process.argv[2] || 10000));
  const seed = Number(process.argv[3] || 20260927);
  const { SA } = loadGame();
  const rng = new evolve.RNG(seed);
  const styles = SA.Battle.aiStyles.map(item => item.id);
  const terrains = SA.TERRAIN_ORDER.slice();
  const stages = stageSources(SA), configured = stages.filter(row => row.spec);
  const randomEligibleStages = stages.filter(row => row.randomSpec).length;
  const report = {
    version: 3, seed, requested, completed: 0, errors: [], overheatStops: [],
    counts: { timeout: 0, overLimit: 0, stuck: 0, bounds: 0, durability: 0, nonFinite: 0, outOfArena: 0, shareMismatch: 0, illegal: 0, generationMisses: 0 },
    coverage: { campaignStages: stages.length, configuredStages: configured.length, unconfiguredStages: stages.length - configured.length,
      randomEligibleStages, authoredOnlyStages: stages.length - randomEligibleStages,
      budgetShortfalls: configured.map(row => row.shortfall).filter(Boolean),
      incompatibleSpecs: configured.map(row => row.incompatible).filter(Boolean),
      authoredGames: 0, randomGames: 0, modules: [], missingModules: [], terrains: [], styles: [], materials: [], upgrades: [], chassis: [], fixtures: {} },
    maxBattleSeconds: 0,
  };
  const actualModules = new Set(), actualTerrains = new Set(), actualStyles = new Set(), actualMaterials = new Set(), actualUpgrades = new Set(), actualChassis = new Set();

  // 先用专门夹具验证真双足和四足多件相连都能进入无画面对打。
  try {
    const fixtures = chassisFixtures(SA);
    for (const [name, vehicle] of Object.entries(fixtures)) {
      const opponent = fixtures[name === 'biped' ? 'quad' : 'biped'];
      const result = SA.Battle.simulate({ p: vehicle, e: opponent, terrain: 'flat', pStyle: 'wander', eStyle: 'rush', seed: seed + 70000 + name.length });
      assertFinite(result, `夹具 ${name}`);
      report.coverage.fixtures[name] = { winner: result.winner, seconds: result.t, issues: SA.V.stats(vehicle).issues };
      collectModules(SA, vehicle, actualModules);
    }
  } catch (error) {
    report.errors.push({ seed: seed + 70000, category: 'chassis', message: error.message });
  }

  // 关卡实车已有的模块和预算池内的模块都要具备可出战的实物证据。
  const tiered = new Set(stages.flatMap(row => [...Object.keys(row.stats.byId), ...(row.spec?.availableMods || [])]));
  const deployableIds = Object.keys(SA.MODULES).filter(id => !SA.MODULES[id].retired && tiered.has(id));
  report.coverage.untiered = Object.keys(SA.MODULES).filter(id => !SA.MODULES[id].retired && !tiered.has(id)).sort();
  for (const id of deployableIds) {
    const forced = moduleFixture(SA, stages, id);
    if (!forced) report.coverage.missingModules.push(id);
    else {
      collectModules(SA, forced.vehicle, actualModules);
      SA.V.each(forced.vehicle, cell => actualMaterials.add(cell.mt || 1));
      actualChassis.add(Object.keys(SA.V.countIds(forced.vehicle)).find(x => SA.MODULES[x]?.layer === 'chassis') || '');
    }
  }

  for (let i = 0; i < requested; i++) {
    const gameSeed = seed + i;
    try {
      const source = rng.pick(stages), spec = source.randomSpec;
      // 单次随机生成允许返回 null；有限重抽后仍无车才算该规格不可用。
      const make = () => {
        for (let attempt = 0; attempt < 128; attempt++) {
          const vehicle = evolve.randomVehicle(SA, spec, rng);
          if (vehicle) {
            // 随机施加改装等级之前核对生成器返回的原始车，不能放宽预算或略过必带奖励。
            if (!evolve.legalVehicle(SA, vehicle, spec)) {
              report.counts.illegal++;
              throw new Error(`随机车不符合关卡构筑要求：${spec.chapter}:${spec.stage}`);
            }
            return vehicle;
          }
          report.counts.generationMisses++;
        }
        throw new Error(`随机合法车连续 128 次生成失败：${spec.chapter}:${spec.stage}`);
      };
      // 无预算、必需件已超支或缺失必需宿主时抽取正式车。其他生成失败仍须报错。
      const a = spec ? make() : SA.V.clone(source.vehicle);
      const b = spec ? make() : SA.V.clone(rng.pick(stages).vehicle);
      if (spec) { randomizeUpgrades(SA, a, rng); randomizeUpgrades(SA, b, rng); }
      const sa = SA.V.stats(a), sb = SA.V.stats(b);
      if (!sa.canDeploy || !sb.canDeploy || sa.issues.length || sb.issues.length) {
        report.counts.illegal++;
        throw new Error(`随机车未通过出战检查：${JSON.stringify({ a: sa.issues, b: sb.issues })}`);
      }
      collectModules(SA, a, actualModules); collectModules(SA, b, actualModules);
      for (const vehicle of [a, b]) SA.V.each(vehicle, cell => { actualMaterials.add(cell.mt || 1); actualUpgrades.add(cell.lv || 0); });
      for (const vehicle of [a, b]) {
        const chassis = Object.keys(SA.V.countIds(vehicle)).find(id => SA.MODULES[id]?.layer === 'chassis');
        if (chassis) actualChassis.add(chassis);
      }
      // 按目录轮转主侧性格，足够局数时保证每种性格至少实战一次；另一侧仍随机交叉。
      const terrain = rng.pick(terrains), pStyle = styles[i % styles.length], eStyle = rng.pick(styles);
      actualTerrains.add(terrain); actualStyles.add(pStyle); actualStyles.add(eStyle);
      const result = SA.Battle.simulate({ p: a, e: b, terrain, pStyle, eStyle, seed: gameSeed });
      try { assertFinite(result, '战斗结果'); } catch (error) { report.counts.nonFinite++; throw error; }
      report.maxBattleSeconds = Math.max(report.maxBattleSeconds, result.t || 0);
      // result.timeout 是正常的 60/40 超时判定；只有超过战斗时限加结束动画缓冲才算卡死。
      if (result.timeout) report.counts.timeout++;
      if (result.t > Number(SA.K.BATTLE_TIME) + 10) report.counts.overLimit++;
      if (!result.winner || result.t <= 0) report.counts.stuck++;
      if (!Number.isFinite(result.pDealt) || !Number.isFinite(result.eDealt) || result.pDealt < 0 || result.eDealt < 0) report.counts.durability++;
      for (const side of ['p', 'e']) {
        const state = result.state?.[side];
        if (!state || !Number.isFinite(state.x) || !Number.isFinite(state.hp) || state.hp < -1e-6 || state.hp > 1 + 1e-6) {
          report.counts.outOfArena++;
        }
        const event = result.events?.[side];
        if (!Number.isFinite(event?.minWater) || !Number.isFinite(event?.maxHeat) ||
            event.minWater < -1e-6 || event.maxHeat < -1e-6) {
          report.counts.bounds++;
          throw new Error(side + ' 水热记录缺失或越界');
        }
        // 炮击灌热可以一次越过红线。必须在首次触线的固定步停机，不能把越线后的存活当作正常裁决。
        const initialLimit = (side === 'p' ? sa : sb).heatMax;
        if (event.failureType === 'overheat') {
          const defeated = (side === 'p' ? result.allies : result.enemies)[0];
          if (!defeated.dead || !Number.isFinite(event.firstHeatMaxAt) ||
              event.firstHeatMaxAt !== event.failureAt || event.failureAt > result.t) {
            report.counts.bounds++;
            throw new Error(side + ' 过热停机的触发时刻异常');
          }
          report.overheatStops.push({ seed: gameSeed, side, at: event.failureAt, peak: event.maxHeat, initialLimit });
        } else if (event.maxHeat > initialLimit + 1) {
          report.counts.bounds++;
          throw new Error(side + ' 热量超过整车上限却未判停机');
        }
      }
      const code = SA.V.encode(a), decoded = SA.V.decode(code);
      if (!decoded || SA.V.encode(decoded) !== code) { report.counts.shareMismatch++; throw new Error('分享码往返不一致'); }
      if (!SA.V.validLayout(SA.V.layout(decoded))) throw new Error('解码后蓝图占格校验失败');
      if (spec) report.coverage.randomGames++; else report.coverage.authoredGames++;
      report.completed++;
    } catch (error) {
      report.errors.push({ seed: gameSeed, message: error.message });
      if (report.errors.length >= 100 || /连续 128 次生成失败/.test(error.message)) break;
    }
  }

  report.coverage.modules = [...actualModules].sort();
  report.coverage.missingModules = [...new Set(report.coverage.missingModules)].sort();
  report.coverage.terrains = [...actualTerrains].sort();
  report.coverage.styles = [...actualStyles].sort();
  report.coverage.materials = [...actualMaterials].sort((a, b) => a - b);
  report.coverage.upgrades = [...actualUpgrades].sort((a, b) => a - b);
  report.coverage.chassis = [...actualChassis].filter(Boolean).sort();
  const file = writeReport(report);
  console.log(JSON.stringify({ file, requested, completed: report.completed, errors: report.errors.length, counts: report.counts, coverage: report.coverage, maxBattleSeconds: report.maxBattleSeconds }, null, 2));
  // 候选重抽与限时裁决有单独统计。任何实战异常、覆盖缺口或缺局都须让自动验收失败。
  const violations = Object.entries(report.counts).some(([name, count]) =>
    name !== 'timeout' && name !== 'generationMisses' && count !== 0);
  if (violations || report.completed !== requested || report.errors.length || report.coverage.missingModules.length) {
    process.exitCode = 1;
  }
}

main();
