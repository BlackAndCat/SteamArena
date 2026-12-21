/* 正式胜利的驾驶员退场使用被击毁座舱的位置；不增加留场时长，不参与战斗随机数或存档奖励。 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { SA } = loadGame();
SA.S.load();
SA.go = () => {};
const before = JSON.stringify(SA.S.d);
const stage = SA.Camp.stage(0, 0), debug = SA.Battle.debug;
const opts = mode => ({ mode, stageKey: '0,0', enemyVehicle: stage.vehicle, enemyName: stage.name, terrain: 'flat' });

// 击毁驾驶舱后，依然能从残存的零件记录找出驾驶员离车点。首次定局才生成快照。
for (const mode of ['campaign', 'side']) {
  SA.Battle.startState(opts(mode));
  const b = debug.B;
  SA.V.each(b.e.v, (cell, r, c, layer) => {
    if (SA.isCockpit(cell.id)) debug.damage('e', r, c, layer, cell.hp + 10000);
  });
  assert(b.e.dead && !b.p.dead);
  debug.step(1 / 60);
  assert(b.opponentExit && b.opponentExit.cabins.length > 0, mode + ' 缺少驾驶员离车点');
  assert(b.opponentExit.cabins.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
  assert.equal(b.opponentExit.accepted, false);
  assert.equal(b.ending, 5.5, '退场不能增加原留场时间');
  const snapshot = b.opponentExit;
  debug.step(0.5);
  assert.equal(b.opponentExit, snapshot);
}

// 接受投降使用同一胜利留场，快照携带白旗状态。玩家仍可在原定时间之前主动跳过。
SA.Battle.startState(opts('campaign'));
const surrendered = debug.B;
surrendered.surrender = 'asked';
surrendered.surrenderElapsed = 1;
assert(SA.Battle.acceptSurrender());
debug.step(1 / 60);
assert(surrendered.opponentExit.accepted);
assert.equal(surrendered.ending, 5.5);
assert(SA.Battle.skipResult());
assert(surrendered.done);
assert.equal(SA.Battle.skipResult(), false);

// 友谊赛、试驾和无画面规则模拟没有正式退场快照，也不能借新入口写入奖励。
SA.Battle.startState(opts('friendly'));
assert.equal(SA.Battle.skipResult(), false);
const sample = SA.Battle.simulate({ p: stage.vehicle, e: stage.vehicle, seed: 1864, pAim: 0.8, eAim: 0.8, terrain: 'flat' });
assert(Number.isFinite(sample.t));
assert.equal(debug.B.opponentExit, undefined);
const repeated = SA.Battle.simulate({ p: stage.vehicle, e: stage.vehicle, seed: 1864, pAim: 0.8, eAim: 0.8, terrain: 'flat' });
assert.deepEqual(sample, repeated, '退场不能改变同种子规则模拟的结果');
assert.equal(JSON.stringify(SA.S.d), before);
console.log('正式战役和支线座舱离车点、接受投降白旗、5.5 秒留场、主动跳过及模拟隔离通过。');
