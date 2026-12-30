/*
 * 封存双足的后台验收总入口：数据、战斗、生成器专项，以及六关旧履带构筑回归。
 * 默认对照关闭双足机制的独立规则环境，传旧快照目录可跨版本对照，--historical 则逐项比较旧战报。
 * 用法：node tools/biped-check.js [旧快照目录或 --historical]
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./game-runtime');

/** 提取原有稳定结算字段，排除不影响战斗的新统计接口。 */
function outcome(result) {
  return JSON.parse(JSON.stringify({ winner: result.winner, t: result.t, reason: result.reason,
    pDealt: result.pDealt, eDealt: result.eDealt, events: result.events, effectStats: result.effectStats }));
}

/** 只在对照环境摘掉双足挂件加成和逐帧姿态处理，保留两边相同的现行火炮、地形和结算规则。 */
function trackedControl() {
  const { SA, context } = loadGame();
  for (const [file, pattern, replacement] of [
    ['vehicle', /  function bipedParts\(v\) \{[\s\S]*?\n  \}/, '  function bipedParts() { return { kind: null, speedBoost: 1 }; }'],
    ['battle', '    updateBiped(s, dt);', ''],
  ]) {
    const filename = path.join(__dirname, '../js', file + '.js');
    const source = fs.readFileSync(filename, 'utf8'), control = source.replace(pattern, replacement);
    assert.notStrictEqual(control, source, file + ' 的双足隔离入口失效');
    vm.runInContext(control, context, { filename });
  }
  for (const id of Object.keys(SA.MODULES)) if (SA.isParkedPart(id)) delete SA.MODULES[id];
  assert(!SA.MODULES.biped && !SA.MODULES.leg_spring && !SA.MODULES.knight_gun);
  return SA;
}

/** 旧六关只含履带，启用封存双足机制前后同种子结算必须保持原样。 */
function campaignRegression(source) {
  const fixture = require('./biped-baseline-fixtures.json');
  const old = source === '--historical' ? null : source
    ? require(path.resolve(source, 'tools/game-runtime.js')).loadGame().SA : trackedControl();
  const current = loadGame().SA;
  // 此专项只隔离双足机制对旧履带战果的影响，不评估全局速度调参。
  // 在本函数独立 VM 中锁旧基础速度并同步已生成的材料缓存；正式 track=96 由 route-check 验证。
  for (const game of [current, old].filter(Boolean)) {
    game.MODULES.track.speed = 48;
    for (let mt = 1; mt <= game.MAT_MAX; mt++) game.mod('track', mt).speed = 48;
  }
  const cases = [];
  for (const chapter of [0, 1]) for (const stage of [0, 1, 2]) {
    const record = fixture.vehicles.find(row => row.chapter === chapter && row.stage === stage);
    assert(record?.cells, `旧关卡构筑夹具缺失：${chapter}:${stage}`);
    for (const seed of [20261005, 20261006]) for (const swapped of [false, true]) {
      const duel = SA => {
        const entry = { ...record, vehicle: SA.V.fromCells('固定旧关卡车', record.cells) };
        const starter = SA.V.fromCells('固定旧开局车', fixture.starterCells);
        return SA.Battle.simulate({ p: swapped ? entry.vehicle : starter, e: swapped ? starter : entry.vehicle,
          pStyle: swapped ? entry.style : 'rush', eStyle: swapped ? 'rush' : entry.style,
          pAim: 0.8, eAim: 0.8, seed, terrain: entry.terrain || 'flat', bounds: entry.bounds,
          pStatMultipliers: swapped ? entry.statMultipliers : undefined,
          eStatMultipliers: swapped ? undefined : entry.statMultipliers });
      };
      const stored = fixture.cases.find(row => row.chapter === chapter && row.stage === stage && row.seed === seed && row.swapped === swapped);
      assert(stored, '固定旧结算夹具缺失');
      const expected = old ? outcome(duel(old)) : stored.expected, actual = outcome(duel(current));
      assert.deepStrictEqual(actual, expected, `履带回归变化：章节${chapter}关${stage}种子${seed}换边${swapped}`);
      cases.push({ chapter, stage, seed, swapped, winner: actual.winner, seconds: actual.t });
    }
  }
  return { games: cases.length, cases };
}

/** 专项脚本各自拥有规则断言，本入口只负责组合与旧关卡结果对照。 */
function run(source) {
  const data = require('./biped-data-check').run();
  const refit = require('./knight-refit-check').run();
  const battle = require('./biped-battle-check').run();
  const generation = require('./biped-generation-check').run();
  const regression = campaignRegression(source);
  return { data, refit, battle, generation, regression };
}
if (require.main === module) console.log(JSON.stringify(run(process.argv[2]), null, 2));
module.exports = { run, campaignRegression, outcome };
