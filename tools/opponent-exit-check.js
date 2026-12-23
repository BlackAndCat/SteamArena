/* 普通胜败白旗留场，车手由画面层表现。自动完成和主动快进均只结算一次，规则模拟保持隔离。 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { SA } = loadGame();
SA.S.load();
SA.go = () => {};
const before = JSON.stringify(SA.S.d);
const stage = SA.Camp.stage(0, 0), debug = SA.Battle.debug;
const opts = mode => ({ mode, stageKey: '0,0', enemyVehicle: stage.vehicle, enemyName: stage.name, terrain: 'flat' });
const defeat = side => {
  SA.V.each(debug.B[side].v, (cell, r, c, layer) => {
    if (SA.isCockpit(cell.id)) debug.damage(side, r, c, layer, cell.hp + 10000);
  });
  debug.step(1 / 60);
};

// 所有普通赛事击毁座舱后都留在白旗实景，长按残留被清空，等待时间不算入战报。
for (const mode of ['campaign', 'side', 'street', 'tournament']) {
  SA.Battle.startState(opts(mode));
  const b = debug.B;
  b.keys.left = b.keys.fire = b.keys.pointer = true;
  defeat('e');
  assert(b.e.dead && !b.p.dead);
  assert.equal(b.opponentExit, undefined, '画面离车人物不能写入战斗规则');
  assert(b.victoryFlag && Number.isFinite(b.victoryFlag.anchor.x) && Number.isFinite(b.victoryFlag.anchor.y));
  assert.equal(b.ending, 5.5);
  assert(Object.values(b.keys).every(value => value === false), '定局清除所有旧按键');
  const resultTime = b.resultTime;
  for (let i = 0; i < 120; i++) debug.step(1 / 60);
  assert.equal(b.done, false, '白旗留场提前结束');
  assert.equal(b.resultTime, resultTime, '白旗等待不能增加战报用时');
  assert.equal(SA.Battle.surrenderState().phase, 'victory');
  assert.equal(SA.Battle.retreat(), false, '定局后不允许撤退');
  assert(SA.Battle.skipResult());
  assert(b.done);
  assert.equal(SA.Battle.skipResult(), false, '重复输入不能二次结算');
}

// 普通败局先从己方残骸升旗，三秒后结算，也可主动跳过。
SA.Battle.startState(opts('campaign'));
defeat('p');
const lost = debug.B, lostAt = lost.resultTime;
assert(lost.defeatFlag && !lost.done);
assert.equal(lost.ending, 3);
assert.equal(SA.Battle.surrenderState().phase, 'defeat');
assert.equal(SA.Battle.surrenderState().side, 'p');
debug.step(0.4);
assert.equal(lost.resultTime, lostAt);
assert.equal(lost.done, false);
for (let i = 0; i < 180 && !lost.done; i++) debug.step(1 / 60);
assert(lost.done);

// 接受主动投降时已经演过升旗，立即结算，不让玩家再接受一遍。
SA.Battle.startState(opts('campaign'));
const surrendered = debug.B;
surrendered.surrender = 'asked';
surrendered.surrenderElapsed = 1;
assert(SA.Battle.acceptSurrender());
assert(surrendered.done);
assert.equal(SA.Battle.acceptSurrender(), false, '已结算的投降不可再处理');
assert.equal(surrendered.opponentExit, undefined);

// 玩家已经开火拒绝后仍可收下原投降，同一对局只允许结算一次。
SA.Battle.startState(opts('campaign'));
const refused = debug.B;
refused.surrender = 'asked'; refused.frozen = true;
assert(SA.Battle.refuseSurrender() && !refused.frozen && !refused.done);
assert(SA.Battle.acceptSurrender() && refused.done && refused.e.dead);
assert(!SA.Battle.acceptSurrender());

// 友谊赛、试驾和无画面模拟不等待确认，不借白旗写入奖励或消耗规则随机数。
SA.Battle.startState(opts('friendly'));
assert.equal(SA.Battle.skipResult(), false);
defeat('e');
for (let i = 0; i < 360 && !debug.B.done; i++) debug.step(1 / 60);
assert(debug.B.done);
const sample = SA.Battle.simulate({ p: stage.vehicle, e: stage.vehicle, seed: 1864, pAim: 0.8, eAim: 0.8, terrain: 'flat' });
assert(Number.isFinite(sample.t));
assert.equal(debug.B.opponentExit, undefined);
assert.equal(debug.B.opts.mode, 'friendly', '模拟结束后恢复原来的友谊赛状态');
const repeated = SA.Battle.simulate({ p: stage.vehicle, e: stage.vehicle, seed: 1864, pAim: 0.8, eAim: 0.8, terrain: 'flat' });
assert.deepEqual(sample, repeated, '白旗不能改变同种子规则模拟的结果');
assert.equal(JSON.stringify(SA.S.d), before);
console.log('白旗留场快进、败局己方白旗、投降一次结算、离车表现与规则模拟隔离通过。');
