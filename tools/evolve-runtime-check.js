/* 无画面运行环境差分：同一份规则在原 VM 和优化 VM 中必须给出完全相同的车辆与逐局结果。 */
'use strict';
const assert = require('assert');
const vm = require('vm');
const evolve = require('./evolve');

/** 用四台锦标赛车覆盖全部章节和地形，比较伤害、事件和模块效果在内的完整战斗摘要。 */
function run(full = false) {
  const old = evolve.loadGame({ contextify: true }), current = evolve.loadGame();
  const oldSA = old.SA, SA = current.SA;
  assert.notStrictEqual(SA, oldSA, '不同运行环境不能共享游戏状态');
  assert(vm.runInContext('window === globalThis && SA === window.SA', current.context), '浏览器全局别名不一致');
  assert.strictEqual(evolve.ruleFingerprint(SA), evolve.ruleFingerprint(oldSA), '运行环境不能修改规则指纹');
  const rows = [];
  oldSA.S.load(); SA.S.load();
  const cars = [0, 1, 2, 3];
  let vehicleChecks = 0;
  for (let chapter = 0; chapter < SA.CAMPAIGN.length; chapter++) {
    for (let stage = 0; stage < SA.CAMPAIGN[chapter].stages.length; stage++) {
      if (SA.CAMPAIGN[chapter].stages[stage].unfinished) continue;   // 跳过去先做后面的关时留下的占位空关
      const a = evolve.stageFor(oldSA, chapter, stage), b = evolve.stageFor(SA, chapter, stage);
      assert.strictEqual(JSON.stringify(oldSA.V.stats(a.vehicle)), JSON.stringify(SA.V.stats(b.vehicle)), '车辆统计发生变化');
      vehicleChecks++;
      const players = full ? cars : [cars[(chapter + stage) % cars.length]];
      for (const index of players) {
        const player = SA.S.opponent(index);
        rows.push({ oldPlayer: oldSA.S.opponent(index).vehicle, player: player.vehicle, oldEnemy: a.vehicle, enemy: b.vehicle,
          options: { seed: 20260929 + rows.length * 101, terrain: b.terrain || 'flat', pStyle: player.style || 'wander', eStyle: b.style || 'wander', eBoss: !!b.boss } });
      }
    }
  }
  const before = performance.now();
  const expected = rows.map(row => oldSA.Battle.simulate({ ...row.options, p: row.oldPlayer, e: row.oldEnemy }));
  const oldMs = performance.now() - before, after = performance.now();
  rows.forEach((row, i) => assert.strictEqual(JSON.stringify(SA.Battle.simulate({ ...row.options, p: row.player, e: row.enemy })), JSON.stringify(expected[i]), `第 ${i + 1} 局完整摘要变化`));
  const currentMs = performance.now() - after;
  // 同时检查随机生成和变异没有因运行环境变化而改变 RNG 消耗顺序。
  // 关卡布局 4 只到第一章第 3 关，用这一关的模块池（最大的一个）
  const oldSpec = evolve.stageSpec(oldSA, 1, 2), spec = evolve.stageSpec(SA, 1, 2);
  const oldRng = new evolve.RNG(91), rng = new evolve.RNG(91);
  const oldVehicle = evolve.randomVehicle(oldSA, oldSpec, oldRng), vehicle = evolve.randomVehicle(SA, spec, rng);
  assert.strictEqual(JSON.stringify(oldVehicle), JSON.stringify(vehicle), '随机车辆发生变化');
  for (let i = 0; i < 12; i++) assert.strictEqual(JSON.stringify(evolve.mutate(oldSA, oldVehicle, oldSpec, oldRng)), JSON.stringify(evolve.mutate(SA, vehicle, spec, rng)), '变异结果发生变化');
  return { nativeGlobals: !!vm.constants?.DONT_CONTEXTIFY, games: rows.length, vehicleChecks, mutations: 12, identical: true, oldMs, currentMs };
}
if (require.main === module) console.log(JSON.stringify(run(process.argv.includes('--full')), null, 2));
module.exports = { run };
