/* 车间的虚线必须和实战断架一致。用不会殉爆的支点单独校验承力关系。 */
'use strict';
const assert = require('node:assert/strict');
const { SA } = require('./game-runtime').loadGame();
const { S, V, Battle } = SA;
S.load();
SA.go = () => {};
const vehicle = V.fromCells('支点', [
  [0, 10, 7, 'track'], [0, 10, 9, 'bucket'], [0, 9, 8, 'helmet'], [0, 8, 7, 'boiler_s'],
  [0, 8, 8, 'plate'], [0, 7, 8, 'plate'], [0, 6, 8, 'cannon_s'], [1, 7, 8, 'boss_lens'],
]);
assert.equal(V.issues(vehicle).length, 0);

// 玩家与敌人开局都会水平平移。还原蓝图坐标，以层、行、列区分同格的侧挂和装甲。
function check(v, r, c, expected) {
  const before = JSON.stringify(v);
  const shown = Array.from(V.supportLosses(v, r, c), a => [a.layer, a.r, a.c].join('/'));
  assert.equal(JSON.stringify(v), before, '悬停不能改变车况');
  assert.deepEqual(shown.sort(), expected.sort());
  S.d.vehicle = v;
  const b = Battle.debug.startSeeded({ mode: 'campaign', enemyVehicle: vehicle, bounds: { left: 0, right: 1280 } }, 42);
  Battle.debug.damage('p', r, c + b.pShift, 'body', 10000);
  const lost = [];
  V.each(b.p.v, (cell, row, col, layer) => {
    const x = col - b.pShift;
    if (cell.hp <= 0 && !(layer === 'body' && row === r && x === c)) lost.push([layer, row, x].join('/'));
  });
  assert.deepEqual(lost.sort(), shown);
}

// 断带留残架，车身不塌。铲斗仍须有一条活履带才能留在车上。
check(vehicle, 10, 7, ['body/10/9']);
check(vehicle, 8, 8, ['body/6/8', 'body/7/8', 'side/7/8']);
check(vehicle, 7, 8, ['body/6/8', 'side/7/8']);
check(vehicle, 6, 8, []);

// 多加一条通往锅炉的承力路径，先打断任意一条都不掉件。
const bridge = V.clone(vehicle);
bridge.body[7][7] = { ...bridge.body[7][8] };
check(bridge, 8, 8, []);
check(bridge, 7, 7, []);
// 受过伤的支点仍承力。旧战中已经损毁的支点及其悬空件不应再算作本次损失。
bridge.body[7][7].hp = 0;
bridge.body[8][8].hp = 1;
check(bridge, 8, 8, ['body/6/8', 'body/7/8', 'side/7/8']);
assert.equal(V.supportLosses(bridge, 7, 7).length, 0);
bridge.body[7][8].hp = 0;
check(bridge, 8, 8, []);
console.log('支点预览通过：实战断架、同格侧挂、断带残架、双支点及旧伤。');
