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
const workshopPut = SA.V.canPut(viper, 'plate', 9, 11);
assert(workshopPut.ok && !workshopPut.fit && workshopPut.fire?.kind === 'direct', '车间可放置直射炮前方模块，但必须返回黄色警示');
const conflictingSide = SA.V.canPut(viper, 'side_cannon', 9, 11);
assert(conflictingSide.ok && !conflictingSide.fit && !conflictingSide.fireConflict, '直射炮警示不能放宽侧挂件自身的结构限制');
const blockedVehicle = SA.V.clone(viper);
blockedVehicle.body[9][11] = SA.newCell('plate', 3);
// 友谊赛奇观车不受玩家车体最低编制限制，结构、承重和射界仍按正式规则检查。
const blockedStats = SA.V.stats(blockedVehicle, { ignoreHullMin: true });
assert(blockedStats.canDeploy, '只有直射炮被遮挡时车辆仍可出战');
assert.equal(blockedStats.blocked.length, 1, '被遮挡的直射炮应记录为一门失能武器');
assert.equal(blockedStats.problems.length, 0, '直射炮遮挡不应再作为结构错误');
SA.go = () => {};
SA.Battle.startState({ mode: 'friendly', sandboxVehicle: blockedVehicle, enemyVehicle: viper, enemyName: '遮挡回归' });
assert.equal(SA.Battle.debug.B.p.weapons.filter(w => w.blocked).length, 1, '战斗初始化应把被遮挡的直射炮标为无法开火');

// 双炮只露一门，留一名驾驶员验证备用机枪确实由玩家接管。
const reserve = SA.V.clone(blockedVehicle);
reserve.body[9][7] = SA.newCell('plate', 3);
assert(SA.V.place(reserve, 'mg_s', 7, 3).ok && SA.V.stats(reserve, { ignoreHullMin: true }).canDeploy);
const debug = SA.Battle.debug;
const duel = debug.startSeeded({ mode: 'friendly', sandboxVehicle: reserve, enemyVehicle: viper, terrain: 'flat' }, 122413);
duel.headless = true;
const p = duel.p;
assert.equal(p.drivers, 1);
assert.equal(p.sel, 'cannon_m', '同组仍有射界时应保留主炮');
const clear = p.weapons.find(w => w.cell.id === 'cannon_m' && !w.blocked);
debug.damage('p', clear.r, clear.c, clear.layer, 10000);
assert.deepEqual([...p.groups], ['cannon_m', 'mg_s'], '被挡的炮组仍应保留原编号');
assert.equal(p.sel, 'mg_s', '最后一门可射主炮被毁后仍选中了被挡住的炮');
duel.aimScreen = [825, 555];
debug.step(1 / 60);
assert.equal(p.events.fire, 0, '切组不应自行扣下扳机');
duel.keys.fire = true;
debug.step(0.2);
assert(p.effects.mg_s?.fire > 0, '扣下扳机后备用机枪没有开火');
debug.damage('p', 9, 11 + duel.pShift, 'body', 10000);
assert(p.weapons.some(w => w.cell.id === 'cannon_m' && !w.blocked), '甲片被毁后主炮没有恢复射界');
assert.equal(p.sel, 'mg_s', '主炮恢复射界时抢走了玩家正在用的机枪');

const legacy = SA.V.clone(viper);
legacy.body[9][11] = SA.newCell('plate', 3);
assert(SA.V.issues(legacy).some(issue => issue.r === 9 && issue.c === 11), '旧蓝图的非法前方模块应被标红');

const mortarRig = SA.V.showpiece(SA.RULES.friendly.rigs.find(spec => spec.id === 'barge'));
assert(SA.V.canPlace(mortarRig, 'plate', 3, 11).ok, '高抛炮自己的前方可以继续搭模块');
assert(!SA.V.canPut(mortarRig, 'plate', 3, 11).fireWarning, '高抛炮同排前方不应误报顶板遮挡');
// 原奇观车的炮已紧贴车体上沿。扩高一排后才有合法空间放入实际遮挡炮口的顶板。
mortarRig.hullId = 'great_eastern';
assert(SA.V.canPut(mortarRig, 'plate', 2, 10).fireWarning, '高抛炮正上方应返回黄色射界警示');
assert.equal(SA.V.stats(mortarRig).blocked.length, 0, '高抛炮前方遮挡不应标为失能直射炮');

const memory = new Map();
context.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
SA.go = () => {};
SA.S.load();
assert(SA.S.skipTutorial());
SA.Camp.backfill();
// 先生成正式邀约，避免街头车首次拼装消耗下面专门用于抽签和选材的两个随机值。
SA.Street.offers(false);
const before = JSON.stringify(SA.S.d);
const first = SA.S.arenaEntries('friendly');
assert(first.length === 1 && !first[0].v && !first[0].rating, '友谊赛不应提前公布对手');
let varied = false;
const rigs = SA.RULES.friendly.rigs;
// 展示车仍在随机池开头，抽签分母还包含支线、街头名单和锦标赛对手。
const poolSize = rigs.length + SA.SIDE_LINES.reduce((n, line) => n + line.episodes.length, 0)
  + SA.Street.offers(false, { preview: true }).length + SA.OPPONENTS.length;
for (const [i, spec] of rigs.entries()) {
  let opts;
  SA.Battle.start = o => { opts = o; };
  const rolls = [(i + 0.5) / poolSize, 0.7];
  context.Math = Object.create(Math);
  context.Math.random = () => rolls.shift() ?? 0.6;
  first[0].start();
  assert.equal(opts.friendlyId, spec.id);
  const base = SA.V.showpiece(spec);
  assert(SA.V.stats(opts.enemyVehicle, { ignoreHullMin: true }).canDeploy);
  SA.V.each(opts.enemyVehicle, (cell, r, c, layer) => {
    if ((cell.mt || 1) !== (base[layer][r][c]?.mt || 1)) varied = true;
  });
}
assert(varied, '友谊赛奇观车应包含材料随机化');
assert.equal(JSON.stringify(SA.S.d), before, '生成材料变体不能写回存档');
for (const id of ['mg_s', 'mg', 'mg2', 'mg_heavy']) {
  const v = SA.V.clone(viper), f = SA.fp(id);
  v.body[8][10] = null;
  v.body[10 - f.h][8] = SA.newCell(id, 3);
  const col = 8 + f.w;
  assert.equal(SA.V.fireFrontClearance(v, 'plate', 9, col)?.kind, 'direct');
  v.body[9][col] = SA.newCell('plate', 3);
  const b = debug.startSeeded({ mode: 'friendly', sandboxVehicle: v, enemyVehicle: viper, terrain: 'flat' }, 122414);
  const gun = () => b.p.weapons.find(w => w.cell.id === id);
  assert(gun().blocked, id);
  assert(!SA.V.groupHeat(SA.V.stats(v)).some(g => g.id === id));
  debug.damage('p', 9, col + b.pShift, 'body', 10000);
  assert(!gun().blocked, id);
  const restored = SA.V.groupHeat(SA.V.stats(b.p.v)).find(g => g.id === id);
  assert(restored && restored.time > 0, id + ' 恢复射界后缺少分组预测');
}
console.log(JSON.stringify({ directFront: true, machineGuns: 4, rigs: rigs.length, varied }));
