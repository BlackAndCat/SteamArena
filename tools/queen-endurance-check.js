// 高火力压力测试。用相同构筑、种子和正式关卡倍率对比两场冠军战，记录缴械和破盾顺序。
'use strict';
const assert = require('node:assert/strict');
const { SA } = require('./game-runtime').loadGame();
const queen = SA.Camp.stage(5, 5);

// 用正式出战副本逐件核对，防止车体仍被减半，或外露炮组重复获得旧补偿。
SA.S.load();
SA.go = () => {};
const enemy = SA.Battle.debug.startSeeded({
  mode: 'campaign', stageKey: '5,5', enemyVehicle: queen.vehicle, boss: queen.boss,
  statMultipliers: queen.statMultipliers, tactic: queen.challenge.tactic, terrain: queen.terrain,
}, 76000).e;
assert.equal(enemy.statMultipliers.hp, 1);
assert.equal(enemy.bossProfile.hp, 4.5);
assert(Math.abs(enemy.statMultipliers.damage - 1.769) < 1e-9);
const expected = [], actual = [];
SA.V.each(SA.V.battleCopy(queen.vehicle, 1, true), cell => expected.push([cell.id, Math.round(cell.max * 4.5)]));
SA.V.each(enemy.v, cell => actual.push([cell.id, cell.hp]));
assert.deepEqual(actual, expected);
assert.equal(actual.filter(([id]) => SA.isGun(id)).length, 5);

function sample(ci, si) {
  const e = SA.Camp.stage(ci, si);
  let wins = 0, elapsed = 0, disarmed = 0, breached = 0;
  for (let i = 0; i < 15; i++) {
    let end;
    const r = SA.Battle.simulate({
      p: queen.vehicle, pAim: 0.88, pStyle: 'veteran', pStatMultipliers: { damage: 4, hp: 4 },
      e: e.vehicle, eAim: e.aim, eStyle: e.style, eTactic: e.challenge.tactic, eBoss: e.boss,
      eStatMultipliers: e.statMultipliers, mode: 'campaign', stageKey: ci + ',' + si, terrain: e.terrain, seed: 76000 + i,
      onStep(b) { end = b; },
    });
    assert(end.championship && !r.timeout && r.winner !== 'open', '冠军压力测试必须自然结束');
    if (r.winner === 'p') {
      wins++;
      elapsed += r.t;
      // 缴械投降允许发生在破盾前，驾驶舱被直接打穿则必须先破盾。
      if (end.surrender === 'accepted') {
        assert(!end.e.weapons.length || end.e.supply <= 0, '投降时仍有武器和供能');
        disarmed++;
      } else {
        assert(end.e.bossShieldBroken, '未破盾就被直接击毁');
        breached++;
      }
    }
  }
  assert(disarmed + breached > 0, '压力测试车辆应能击败首领');
  console.log(e.name, { wins, disarmed, breached, seconds: +(elapsed / wins).toFixed(1) });
  return { seconds: elapsed / wins };
}
const previous = sample(4, 5);
const final = sample(5, 5);
assert(final.seconds >= previous.seconds, '决赛过早结束');
