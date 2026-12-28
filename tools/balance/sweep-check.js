// 快测自身的回归检查。验证赛制覆盖、真实首领档位、赛季加成和跨版本的配对分母。
'use strict';
const assert = require('node:assert/strict');
const { fixtures } = require('./sweep');
const { report, progression } = require('./sweep-metrics');
const { laboratory } = require('./duel');

const targets = fixtures(), { SA } = laboratory();
const byId = id => targets.find(x => x.id === id);
const counts = {};
for (const t of targets) counts[t.mode] = (counts[t.mode] || 0) + 1;
assert.deepEqual(counts, { camp: 9, elite: 20, extra: 5, side: 13, qualifier: 13, honor: 12,
  tour: 48, street: 3, commercial: 3, friendly: 1 });
assert.equal(byId('commercial:2').opts.openingAim, 2.1);

// 模拟器从实车开局读取，不能把票据上尚未合并的倍率当最终结果。
for (const id of ['#31', '#34', 'tour-6-6']) {
  const { opts, pair } = byId(id);
  let start;
  SA.Battle.simulate({ ...opts, p: pair[0], seed: 61227, onStep({ e }) {
    if (!start) start = { hp: e.startHp, damage: e.statMultipliers.damage, profile: e.bossProfile.hp };
  } });
  if (id === '#34') {
    assert.equal(start.profile, 4.5);
    assert(Math.abs(start.damage - 1.769) < 1e-9);
    assert.equal(start.hp, 47999);
  } else if (id === '#31') assert.equal(start.profile, 2.95);
  else {
    assert.equal(opts.eStatMultipliers.hp, 1.2);
    SA.S.d.season = 6;
    const op = SA.S.opponent(5);
    const e = SA.Battle.debug.startSeeded({ mode: 'tournament', enemyVehicle: op.vehicle, boss: true,
      hpMul: op.hpMul, terrain: op.terrain, tactic: op.tactic }, 61227).e;
    assert.equal(start.hp, e.startHp, '赛季耐久须与正式战相同');
  }
}

// 更换对手即退出配对，未决只计入总场次。配对的分母仅包括两边均完赛的局。
const base = { id: '#7', name: 'A', mode: 'elite', signature: 'a', variant: 0, seed: 1,
  seconds: 12, winner: 'p', why: 'end', timeout: false, boss: false };
const rows = [base, { ...base, seed: 2, winner: 'open' }, { ...base, seed: 3, signature: 'b' }];
const old = rows.map(r => ({ ...r, signature: 'a', winner: 'e' }));
const [s] = report(rows, old).stages;
assert.deepEqual([s.matched, s.comparable, s.deltaWin, s.open, s.win, s.winAll], [2, 1, 1, 1, 1, 2 / 3]);
assert.throws(() => report([base, base]), /重复对局/);
const noResult = report([rows[1]], old).stages[0];
assert.equal(noResult.win, null);
assert.equal(noResult.deltaWin, null);

// 卡住的起档不进入后续首战分母。相同起档才参与重试次数比较。
const step = { id: 'camp-6', stage: 6, winner: 'p', why: 'timeout' };
const saves = { 'camp-6': { before: { money: 100, points: 1 }, car: { rating: 80 } } };
const p = progression([{ seed: 1, saves, steps: [step] }, { seed: 2, blocked: 'qualifier-1', steps: [] }],
  [{ seed: 1, stages: [{ id: '#6', first: 'e', attempts: 3 }] }, { seed: 2, stages: [] }]);
assert.equal(p.completed, 1);
assert.equal(p.newBlocks.length, 1);
assert.equal(p.stages[0].firstWinRate, 1);
assert.equal(p.stages[0].notReached, 1);
assert.equal(p.stages[0].extraAttempts, -2);
assert.equal(p.stages[0].adjudicatedWins, 1);
const blocked = progression([{ seed: 3, blocked: 'camp-6', saves, steps: [{ ...step, winner: 'open', why: 'observation' }] }]);
assert.equal(blocked.stages[0].firstWinRate, null);
assert.equal(blocked.stages[0].open, 1);
console.log('快测通过', targets.length, '个签位，已核对开局倍率、跨版本配对、未决与进度。');
