// 用正式战斗循环验证扳机、驾驶员分组和全车停火，不向浏览器写存档。
'use strict';
const assert = require('node:assert/strict');
const { SA } = require('./game-runtime').loadGame();
SA.S.load();
SA.go = () => {};
const queen = SA.Camp.stage(5, 5).vehicle;
function duel(vehicle) {
  return SA.Battle.debug.startSeeded({ mode: 'friendly', sandboxVehicle: vehicle, enemyVehicle: queen, openingAim: 30 }, 131);
}

// 战役首关仍由玩家亲自扣扳机，序章教学不能被默认模式跳过。
SA.S.d.vehicle = SA.S.starterVehicle();
const opening = SA.Battle.debug.startSeeded({ mode: 'campaign', stageKey: '0,0', enemyVehicle: SA.Camp.stage(0, 0).vehicle }, 117);
opening.aimScreen = [890, 460];
opening.keys.fire = true;
SA.Battle.debug.step(0.5);
assert(opening.p.events.fire > 0, '战役第一关无法手动开火');

// 新局默认手动。没有鼠标坐标也能自动瞄准，取消后不可把松手当成补射。
const first = duel(SA.Camp.stage(0, 0).vehicle);
SA.Battle.debug.step(0.5);
assert.equal(first.p.events.fire, 0);
first.fireMode = 'auto';
SA.Battle.debug.step(4);
assert(first.p.events.fire > 0, '自动开火应在无人按扳机时射击');
const shots = first.p.events.fire;
first.fireMode = null;
SA.Battle.debug.step(2);
assert.equal(first.p.events.fire, shots);

// 蓄压途中停火不能继续击发。解除停火后延续原进度，不必重新扣扳机。
const siege = SA.V.create('蓄压测试');
for (const c of [4, 6, 8, 10]) assert(SA.V.place(siege, 'track', 10, c).ok);
assert(SA.V.place(siege, 'boiler', 8, 4).ok);
assert(SA.V.place(siege, 'helmet', 7, 4).ok);
assert(SA.V.place(siege, 'siege_cannon', 8, 9).ok);
const charging = duel(siege);
charging.aimScreen = [850, 450];
charging.keys.tap = true;
SA.Battle.debug.step(0.2);
const barrel = charging.p.weapons[0].cell;
const elapsed = barrel.prime.elapsed;
charging.fireMode = 'hold';
SA.Battle.debug.step(1);
assert.equal(barrel.prime.elapsed, elapsed);
assert.equal(charging.p.events.fire, 0);
charging.fireMode = null;
SA.Battle.debug.step(1);
assert.equal(charging.p.events.fire, 1);

// 副驾驶和新按下的手动扳机都遵守停火，装填照常进行。
const multi = duel(queen);
multi.fireMode = 'hold';
multi.keys.fire = multi.keys.tap = true;
multi.aimScreen = [850, 450];
const gun = multi.p.weapons[0];
multi.p.timers[gun.key] = 0.3;
SA.Battle.debug.step(3);
assert.equal(multi.p.events.fire, 0);
assert.equal(multi.p.timers[gun.key], 0);
multi.keys.fire = false;
multi.fireMode = 'all';
multi.p.drivers = 1;
SA.Battle.debug.step(10);
assert(new Set(multi.p.weapons.filter(w => multi.p.reloadTotals[w.key]).map(w => w.cell.id)).size > 1,
  '单驾驶员全自动应在装填期间切换可用组');
console.log('自动开火、全自动轮换、全车停火与恢复通过');
