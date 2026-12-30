// 冠军赛没有时间或比分胜负。用正式关卡编号覆盖首战、复赛和借用同一辆车的其他赛制。
'use strict';
const assert = require('node:assert/strict');
const { laboratory } = require('./balance/duel');
const { stages, reference, duel } = require('./fixed-balance');
const { SA, api } = laboratory();
const { Battle, K, S } = SA;
S.d.vehicle = S.starterVehicle();
const all = stages(SA);
const ticket = ({ ci, si, st }) => ({ mode: 'campaign', stageKey: ci + ',' + si, enemyVehicle: st.vehicle,
  enemyName: st.name, boss: st.boss, tactic: st.challenge.tactic, statMultipliers: st.statMultipliers, terrain: st.terrain });
const final = ticket(all.at(-1));
function start(opts) {
  const b = Battle.debug.startSeeded(opts, 61227);
  b.p.hold = b.e.hold = true;
  b.t = K.BATTLE_TIME - 1 / 120;
  b.p.dealt = 50;
  return b;
}
function crossLimit(opts, noClock) {
  const b = start(opts);
  api.step(1 / 60);
  if (noClock) {
    assert(!b.timeout && !b.ending && !b.done && !b.e.dead, '冠军赛被计时判胜 ' + opts.stageKey);
    assert.equal(api.clockRemaining(), Infinity);
  } else assert(b.timeout && b.ending, '其他赛事丢失裁决 ' + opts.stageKey);
  return b;
}
for (const stage of all) {
  const crown = SA.RULES.league.camp.includes(stage.number);
  for (const replay of [false, true]) crossLimit({ ...ticket(stage), replay }, crown);
}
for (const opts of [{ mode: 'friendly' }, { mode: 'tournament' }, { mode: 'street' }, { mode: 'side' },
  { stageKey: 'commercial:0', commercial: true }, { stageKey: 'qualifier:0', qualifier: 4 },
  { stageKey: 'honor:1', honorExtra: true }]) crossLimit({ ...final, ...opts }, false);

// 跨过 90 秒后仍能正常举旗、拒绝、接旗或由玩家认输。双方失去武器也不能靠伤害分偷赢。
const b = crossLimit(final, true);
b.e.weapons = [];
b.e.gear = [];
b.e.rams = 0;
b.e.pistons = [];
for (let i = 0; i < 360 && !b.surrender; i++) api.step(1 / 60);
assert.equal(b.surrender, 'asked');
assert(Battle.refuseSurrender());
assert(Battle.acceptSurrender());
assert(b.done && b.e.dead && !b.timeout);
const both = crossLimit(ticket(all[2]), true);
for (const side of [both.p, both.e]) {
  side.weapons = [];
  side.gear = [];
  side.pistons = [];
  side.rams = 0;
}
both.e.speed = 0; // 玩家可以选择冲撞，这次保持原位，避免把真实的碰撞判负当成举旗。
for (let i = 0; i < 180; i++) api.step(1 / 60);
assert(!both.timeout && !both.surrender, '还能驾驶时必须保留车身冲撞机会');
for (let i = 0; i < 420 && !both.frozen && !both.done; i++) api.step(1 / 60);
assert(!both.timeout && both.surrender === 'asked', '双方失能应等待接旗，不能恢复比分裁决');
assert(Battle.refuseSurrender());
api.step(1 / 60);
assert(!both.ending && !both.done && !both.timeout, '拒绝接旗可以继续战斗');
// 双方彻底停摆时，仍需等玩家接旗，分数落后也不会自动败北。
const stalled = crossLimit(ticket(all[2]), true);
for (const side of [stalled.p, stalled.e]) {
  side.weapons = side.gear = side.pistons = [];
  side.rams = side.speed = 0;
}
stalled.e.dealt = 1000;
for (let i = 0; i < 180 && !stalled.surrender; i++) api.step(1 / 60);
assert.equal(stalled.surrender, 'asked');
assert(stalled.frozen && !stalled.done && !stalled.timeout);
assert(Battle.acceptSurrender());
assert(stalled.done && stalled.e.dead && !stalled.timeout);
const quit = crossLimit(final, true);
assert(Battle.retreat());
api.step(1 / 60);
assert(quit.defeatFlag && !quit.timeout);

// 成对换边时冠军的身份和加成必须跟随对手，不能只给出现在右侧的女王号强化。
for (const mirror of [false, true]) {
  const side = mirror ? 'p' : 'e';
  let initial;
  Battle.simulate({ mode: final.mode, stageKey: final.stageKey, mirror, seed: 72,
    p: mirror ? final.enemyVehicle : S.starterVehicle(), e: mirror ? S.starterVehicle() : final.enemyVehicle,
    [side + 'Boss']: true, [side + 'Tactic']: final.tactic, [side + 'StatMultipliers']: final.statMultipliers,
    onStep(b) {
      assert(b.championship && !b.timeout);
      initial ??= [b[side].startHp, b[side].statMultipliers.damage];
    } });
  assert.equal(initial[0], 47999);
  assert(Math.abs(initial[1] - 1.769) < 1e-9);
}

// 公爵贴墙对失炮、超载的残车不能一直倒车耗水。这两局过去均跑满 3600 秒，换边亦须靠真实交战决出胜负。
const duke = all.find(x => x.number === 16);
for (const seed of [20277232, 20277235]) {
  const { rows } = duel(SA, reference(SA, 16, 0), duke.st.vehicle,
    { samples: 1, seed, stage: duke.st, stageKey: duke.stageKey, bounds: duke.st.bounds || duke.chapter.bounds });
  for (const r of rows) assert(r.t < 180 && r.reason !== '超时' && ['player', 'enemy'].includes(r.winner),
    '公爵未能完成实战 ' + JSON.stringify(r));
}

// 模拟观察到上限也不能报平局或生成胜负。让两台有炮的车停火，验证对局能越过 100 秒。
const car = S.starterVehicle();
const observed = Battle.simulate({ p: car, e: car, stageKey: final.stageKey, mode: 'campaign', seed: 72,
  onStep(state) {
    for (const side of [state.p, state.e]) {
      side.speed = 0;
      for (const w of side.weapons) side.timers[w.key] = 1000;
      side.heat = 0; // 排除原地蒸汽积热导致的正常过热败北。
    }
  } });
assert(!observed.timeout && observed.t >= 3600, '离线观察上限不应截断正常长局');
assert.equal(observed.winner, 'open');
console.log('冠军赛 9 场及复赛无裁决，非冠军计时、举旗、撤退与模拟观察上限通过');
