// 高火力压力测试。用相同构筑、种子和正式关卡倍率对比两场冠军战，记录缴械和破盾顺序。
'use strict';
const assert = require('node:assert/strict');
const { SA } = require('./game-runtime').loadGame();
const queen = SA.Camp.stage(5, 5);
function sample(ci, si) {
  const e = SA.Camp.stage(ci, si);
  let wins = 0, elapsed = 0, beforeShield = 0;
  for (let i = 0; i < 15; i++) {
    let broken = false;
    const r = SA.Battle.simulate({
      p: queen.vehicle, pAim: 0.88, pStyle: 'veteran', pStatMultipliers: { damage: 4, hp: 4 },
      e: e.vehicle, eAim: e.aim, eStyle: e.style, eTactic: e.challenge.tactic, eBoss: e.boss,
      eStatMultipliers: e.statMultipliers, stageKey: ci + ',' + si, terrain: e.terrain, seed: 76000 + i,
      onEvent(type) { if (type === 'boss_shield_break') broken = true; },
    });
    if (r.winner === 'p') {
      wins++;
      elapsed += r.t;
      if (!broken) beforeShield++;
    }
  }
  assert(wins > 0, '压力测试车辆应能击败首领');
  console.log(e.name, { wins, beforeShield, seconds: +(elapsed / wins).toFixed(1) });
  return { wins, beforeShield, seconds: elapsed / wins };
}
const previous = sample(4, 5);
const final = sample(5, 5);
assert(final.seconds >= previous.seconds, '决赛过早结束');
assert(final.beforeShield < final.wins / 2, '多数对局在护盾解除前就已结束');
