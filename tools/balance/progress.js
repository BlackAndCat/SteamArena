// 冠军赛真实经济路线。每次开战走正式签位、固定 1 倍步进，保留卡点之前的全部尝试与入场快照。
// node tools/balance/progress.js [种子] [每关最多尝试次数]
'use strict';
const assert = require('node:assert/strict');
const { garage } = require('./campaign-route');
const { journey, wallet } = require('./journey');
const { copy } = require('./duel');

/**
 * 自动跑完冠军路线。onStep 在每次结算后同步调用，调用方可逐步落盘。
 * checkpoints 的 save 可直接交给 laboratory().load，再用 ticket 重放，不依赖浏览器存档。
 * attempts 只限制重试次数；经费、解锁、实际伤害和胜负始终使用正式规则。
 */
function progress({ seed = 20261227, attempts = 12, onStep = () => {} } = {}) {
  assert(Number.isInteger(attempts) && attempts > 0, '每关尝试次数须为正整数');
  const j = journey({ drawSeed: seed, fightSeed: seed }), { lab } = j, { SA } = lab, { S } = SA;
  const checkpoints = [], steps = [];
  let blocked = null, error = null, currentStage = 1;

  // 与批量路线共用车库和决赛改装。这里另保留逐次回调，崩溃或中途退出也能从上一个签位继续复查。
  const { train, equip, refitFinal, prepareGauntlet } = garage(j);

  function play(stage, label, number, mandatory = true) {
    currentStage = number;
    let won = false;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const id = label + '-' + (attempt + 1), { saved, ticket } = j.checkpoint(id, stage);
      const cp = { id, stage: number, mode: saved.mode, name: saved.name, save: saved.snapshot,
        ticket: copy(ticket), car: saved.car, wallet: saved.before };
      checkpoints.push(cp);
      const fightSeed = (seed + S.d.battles * 1009 + number * 65537) >>> 0;
      // 女王首败后的换车与批量路线是同一轮新构筑，首局同样从瞄准打法起算。
      const tactic = number === 34 && attempt ? attempt - 1 : attempt;
      const policy = number === 16 ? 'standoff' : ['aim', 'direct', 'distance', 'standoff'][tactic % 4];
      const { record, report, initial } = lab.fight(ticket, fightSeed, policy, { lesson: number === 1 && !attempt, limit: 3600 });
      cp.initial = initial;
      const step = { id, stage: number, mode: saved.mode, name: saved.name, attempt: attempt + 1,
        seed: fightSeed, policy, winner: record.winner, seconds: record.seconds, why: record.why,
        timeout: record.timeout, before: saved.before, car: saved.car, record };
      steps.push(step);
      if (!report) {
        step.after = wallet(SA);
        onStep(step, cp);
        throw new Error('观察上限内未结束');
      }
      try { step.settlement = j.settle(report, id, record); }
      finally { step.after = wallet(SA); onStep(step, cp); }
      assert.equal(S.d.battles, ticket.contract + 1, '战报未按签位结算');
      if (record.winner === 'p') { won = true; break; }
      if (number === 34 && !attempt && attempts > 1) refitFinal();
    }
    if (!won && mandatory) throw new Error('达到重试上限');
  }

  try {
    for (const stage of [1, 2, 3]) {
      currentStage = stage; equip(stage); play(stage, 'camp-' + stage, stage);
    }
    currentStage = 4; train(4); equip(4);
    for (let round = 1; round <= SA.RULES.league.qualifiers.length; round++) play('qualifier', 'qualifier-' + round, 4);
    for (let stage = 6; stage <= 34; stage++) {
      const mode = SA.Camp.category(stage);
      if (mode === 'extra') continue;
      currentStage = stage; train(stage); equip(stage); play(stage, mode + '-' + stage, stage, mode === 'camp');
      const field = prepareGauntlet();
      if (field) play(field, field, stage);
    }
  } catch (cause) {
    blocked = currentStage;
    error = cause.message;
  }
  return { seed, checkpoints, steps, blocked, error, ledger: j.ledger, final: lab.save(), wallet: wallet(SA) };
}

module.exports = { progress };
if (require.main === module) {
  const [seed, attempts] = process.argv.slice(2);
  const result = progress({ ...(seed ? { seed: Number(seed) } : {}), ...(attempts ? { attempts: Number(attempts) } : {}),
    onStep(step) { console.log(JSON.stringify({ stage: step.stage, name: step.name, attempt: step.attempt,
      winner: step.winner, seconds: step.seconds, why: step.why, money: step.after.money, points: step.after.points })); } });
  console.log(JSON.stringify({ blocked: result.blocked, error: result.error, attempts: result.steps.length,
    crowns: result.wallet.crowns, money: result.wallet.money }));
  if (result.blocked !== null) process.exitCode = 1;
}
