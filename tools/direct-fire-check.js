/* 直射炮安装射界与友谊赛临时材料变体回归。 */
'use strict';
const assert = require('node:assert/strict');
const { SA, context } = require('./game-runtime').loadGame();

const viper = SA.V.showpiece(SA.RULES.friendly.rigs.find(spec => spec.id === 'viper'));
assert(!SA.V.canPlace(viper, 'plate', 9, 11).ok, '直射炮炮管前方不应允许放置模块');
assert(SA.V.canPlace(viper, 'plate', 7, 11).ok, '炮管上方的模块应允许放置');
assert(!SA.V.canPlace(viper, 'cannon_s', 9, 11).ok, '另一门直射炮也不能塞进前方射界');
const moved = SA.V.move(SA.V.clone(viper), 'body', 9, 8, 9, 11);
assert(!moved.ok, '拖拽换位不能绕过直射炮前方限制');
const legacy = SA.V.clone(viper);
legacy.body[9][11] = SA.newCell('plate', 3);
assert(SA.V.issues(legacy).some(issue => issue.r === 9 && issue.c === 11), '旧蓝图的非法前方模块应被标红');

const mortarRig = SA.V.showpiece(SA.RULES.friendly.rigs.find(spec => spec.id === 'barge'));
assert(SA.V.canPlace(mortarRig, 'plate', 3, 11).ok, '高抛炮自己的前方可以继续搭模块');
assert(SA.V.canPut(mortarRig, 'plate', 3, 11).fireWarning, '高抛炮前方应返回黄色射界警示');

const memory = new Map();
context.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
SA.go = () => {};
SA.S.load();
assert(SA.S.skipTutorial());
SA.Camp.backfill();
const before = JSON.stringify(SA.S.d);
const first = SA.S.arenaEntries('friendly');
const second = SA.S.arenaEntries('friendly');
assert(first.length === SA.RULES.friendly.rigs.length && first.length > 0, '友谊赛应列出全部奇观车');
assert.equal(JSON.stringify(SA.S.d), before, '生成材料变体不能写回存档');
assert(first.every((entry, index) => entry.rating === SA.V.stats(entry.v).rating
  && SA.V.encode(entry.v) === SA.V.encode(second[index].v)), '列表与开战使用的临时车辆必须稳定一致');
let varied = false;
for (const entry of first) {
  const base = SA.V.showpiece(SA.RULES.friendly.rigs.find(spec => spec.id === entry.key));
  SA.V.each(entry.v, (cell, r, c, layer) => {
    if ((cell.mt || 1) !== (base[layer][r][c]?.mt || 1)) varied = true;
  });
}
assert(varied, '友谊赛奇观车应包含材料随机化');
console.log(JSON.stringify({ directFront: true, upperStack: true, mortarFront: true, rigs: first.length, varied, stable: true }));
