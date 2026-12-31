/* 序战走真实组车、驾驶、开火、弹道及伤害路径，只替换浏览器入口和存档环境。 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { SA } = loadGame(), debug = SA.Battle.debug;
SA.S.load();
SA.go = () => {};
SA.Battle.start = SA.Battle.startState;
const before = JSON.stringify(SA.S.d);
const queen = JSON.stringify(SA.Camp.stage(5, 5).vehicle);

// 指向真实模块中心；每次推进后重新换算屏幕位置，避免镜头移动改变测试输入的落点。
function aimPart(b, id = 'cannon_giant') {
  let point;
  SA.V.each(b.e.v, (cell, r, c, layer) => {
    if (cell.id === id && cell.hp > 0) point = debug.cellCenter('e', r, c, layer);
  });
  assert(point, `缺少瞄准模块 ${id}`);
  b.aimScreen = [(point[0] - b.cam.x) * b.cam.z, (point[1] - b.cam.y) * b.cam.z];
}

// 每一步由真实输入触发，等待有上限仅用于让测试失败，不代替游戏中的教学条件。
function until(b, condition, seconds = 20, aiming = false) {
  for (let i = 0; i < seconds * 60 && !condition(); i++) {
    if (aiming) aimPart(b);
    debug.step(1 / 60);
  }
  assert(condition(), `序战状态未推进：${b.opening?.lesson || '处决'}，${b.t.toFixed(2)} 秒`);
}

function completeLesson(b) {
  b.keys.right = true;
  until(b, () => b.opening.lesson !== 'move', 3);
  b.keys.right = false;
  b.keys.fire = true;
  until(b, () => b.opening.lesson === 'fire' && b.p.focus >= 1, 8, true);
  b.keys.fire = false;
  until(b, () => b.opening.lesson === 'reload', 2, true);
  until(b, () => b.opening.lesson === 'aim', 20);
  assert(!b.opening.spreadLesson && b.opening.spreadSeen && !b.opening.push);
  b.keys.fire = true;
  until(b, () => b.p.focus >= 1, 8, true);
  b.keys.fire = false;
  until(b, () => b.opening.push, 2, true);
}

// 挂机超过正式战斗时限也必须等待操作，教学中的女王不前进、不提前开炮。
SA.CampUI.openingDuel();
const lesson = debug.B, enemyX = lesson.e.x, initialWater = lesson.p.water;
debug.step(SA.K.BATTLE_TIME + 5);
assert.equal(lesson.opening.lesson, 'move');
assert.equal(lesson.opening.push, undefined);
assert.equal(lesson.e.x, enemyX);
assert.equal(lesson.p.water, initialWater);
assert(!lesson.done && !lesson.p.dead && !lesson.e.dead && !lesson.timeout);
lesson.keys.fire = true;
debug.step(2);
assert.equal(lesson.p.events.fire, 0, '移动前不能越过教学直接开火');
lesson.keys.fire = false;
lesson.keys.right = true;
until(lesson, () => lesson.opening.lesson === 'aim', 3);
lesson.keys.right = false;
debug.step(1);
assert.equal(lesson.opening.lesson, 'aim');
assert.equal(lesson.e.x, enemyX);
// 鼠标仅移到目标上时不越过按住步骤，收圈完成也不会自动击发。
aimPart(lesson); debug.step(0.5);
assert.equal(lesson.opening.lesson, 'aim');
lesson.keys.fire = true;
until(lesson, () => lesson.opening.lesson === 'fire' && lesson.p.focus >= 1, 8, true);
debug.step(1);
assert.equal(lesson.p.events.fire, 0, 'PC 序战必须等待主动松手');
assert(lesson.opening.spreadLesson && lesson.opening.spreadSeen, '首次瞄准就应说明散布');
assert.equal(lesson.e.x, enemyX);
assert.equal(SA.Battle.vent(), false, '序战没有紧急泄压操作');
assert.equal(SA.Battle.retreat(), false, '序战没有撤退操作');
lesson.keys.fire = false;
until(lesson, () => lesson.opening.lesson === 'reload', 2, true);
assert.equal(lesson.opening.heavyShots, 1);
assert(lesson.p.timers[lesson.opening.loader] > 0);
debug.step(0.5);
assert.equal(lesson.opening.lesson, 'reload');
assert.equal(lesson.e.x, enemyX);
assert(!lesson.opening.push);
until(lesson, () => lesson.opening.lesson === 'aim', 20);
assert(!lesson.opening.spreadLesson && lesson.opening.spreadSeen && !lesson.opening.push, '第二次瞄准不重复散布说明');
const secondWaitX = lesson.e.x;
debug.step(20);
assert.equal(lesson.e.x, secondWaitX, '第二炮前女王必须继续等待');
assert.equal(lesson.opening.heavyShots, 1);
lesson.keys.fire = true;
until(lesson, () => lesson.opening.lesson === 'fire' && lesson.p.focus >= 1, 8, true);
debug.step(1);
assert(!lesson.opening.push, '第二炮按住蓄稳时还不能放行女王');
lesson.keys.fire = false;
until(lesson, () => lesson.opening.push, 2, true);
assert.equal(lesson.opening.heavyShots, 2);
assert(!lesson.opening.spreadLesson);
assert.equal(lesson.opening.lesson, null);
until(lesson, () => !!lesson.opening.pinned, 45);
assert(!lesson.opening.fired && !lesson.e.events.fire);
debug.step(4.8);
assert(!lesson.opening.fired, '女王抵墙后应完整装填再开火');
until(lesson, () => !!lesson.opening.fired, 3);
assert(lesson.opening.fired - lesson.opening.pinned >= 5);
assert(lesson.opening.fired - lesson.opening.pinned < 5.05, '闭锁后应按时点火');

// 触屏仍按原有按住蓄稳自动发射，首发装填结束就进入女王推进，不套用 PC 松手课。
SA.CampUI.openingDuel();
const touchLesson = debug.B;
touchLesson.releaseOnly = false;
touchLesson.keys.right = true;
until(touchLesson, () => touchLesson.opening.lesson === 'aim', 3);
touchLesson.keys.right = false;
touchLesson.keys.fire = true;
until(touchLesson, () => touchLesson.opening.lesson === 'reload', 8, true);
until(touchLesson, () => touchLesson.opening.push, 20);
assert.equal(touchLesson.opening.heavyShots, 1);

// 序幕中的装甲和巨炮会反馈实际受击，但保留最后耐久，长时间练习不会破坏固定处决。
SA.CampUI.openingDuel();
const protectedQueen = debug.B, protectedHits = [];
protectedQueen.onEvent = (kind, data) => { if (kind === 'hit') protectedHits.push(data); };
for (const id of ['plate', 'cannon_giant']) {
  let found = false;
  SA.V.each(protectedQueen.e.v, (cell, r, c, layer) => {
    if (cell.id !== id) return;
    found = true;
    debug.damage('e', r, c, layer, cell.hp + 10000);
    assert.equal(cell.hp, 1);
  });
  assert(found, `女王缺少 ${id}`);
}
assert(protectedHits.length >= 2 && protectedHits.every(hit => !hit.broken && hit.damage > 0));
assert(protectedQueen.e.weapons.some(w => w.cell.id === 'cannon_giant'));
assert(!protectedQueen.e.dead);

// 完成教学后，放手、抢攻、顶住前推、提前退墙和瞄准履带都能收尾。
for (const action of ['idle', 'advance', 'reverse', 'heavy', 'tracks']) {
  SA.CampUI.openingDuel();
  const b = debug.B, hits = [], shots = [];
  SA.V.each(b.p.v, cell => assert.equal(cell.mt, cell.id === 'cannon_heavy' ? 5 : 2));
  assert.equal(b.p.sel, 'cannon_heavy');
  assert.equal(b.opts.scene, 'qual');
  completeLesson(b);
  b.keys.right = action === 'advance';
  b.keys.left = action === 'reverse';
  b.keys.fire = action !== 'idle';
  assert(!b.p.weapons.some(w => w.cell.id === 'mortar_s'), '序战旧副炮位已替换为铁皮');
  b.aimScreen = [886, action === 'tracks' ? 665 : 500];
  b.onEvent = (kind, d, at) => {
    if (kind === 'fire' && !d.p) {
      assert(b.opening.pinned < at);
      assert(Math.abs(b.p.x + SA.SPR.PADX + b.p.minCol * SA.K.CELL - b.bounds.left) < 0.1);
      shots.push(d.id);
    }
    if (kind === 'hit' && !d.attackerP) hits.push({ ...d, at });
  };
  // 后续抢攻沿用松手击发，持续按住不会变成自动开炮。
  for (let i = 0; i < 60 * 60 && !b.done; i++) {
    if (action === 'heavy') b.keys.fire = i % 240 < 180;
    debug.step(1 / 60);
  }
  assert(b.done && b.p.dead && !b.e.dead && !b.surrender, action);
  assert.deepEqual(shots, ['cannon_giant']);
  assert.equal(hits[0].source, 'projectile');
  assert.equal(hits[0].id, 'plate');
  // 顶甲先吃穿芯，再被同发唯一的爆风拆除，教学处决时刻和后续退场不变。
  const face = hits[0];
  assert(face.at > b.opening.fired + 1 && !face.broken);
  const blast = hits.filter(h => h.strike === face.strike && h.layer === face.layer && h.r === face.r &&
    h.c === face.c && h.source === 'splash');
  assert.equal(blast.length, 1);
  assert(blast[0].at === face.at && blast[0].broken && face.damage + blast[0].damage === 64);
  assert(hits.some(h => h.source === 'splash' && h.id === 'helmet' && h.broken));
  assert.equal(b.p.frontCol, -1, '不应留下仍能作战的车体');
  assert(b.opening.fired - b.opening.pinned >= 5);
  assert(b.t - b.opening.impact >= 16.4 - 1e-6, '退场演出不能在举旗前跳入车间');
  if (action === 'heavy') assert(b.opening.heavyShots >= 2 && b.p.events.hit > 0);
  assert.equal(JSON.stringify(SA.S.d), before);
}
assert.equal(JSON.stringify(SA.Camp.stage(5, 5).vehicle), queen);

// 首场机枪教学等待真实首发。教学旗标由 PC 画面入口设置，取消后恢复正常 AI。
const firstStage = SA.Camp.stage(0, 0);
const machineGun = SA.Battle.startState({ mode: 'friendly', enemyVehicle: firstStage.vehicle, terrain: 'flat',
  trial: { vehicle: SA.S.starterVehicle(), selected: 'mg_s', seed: 1864 } });
machineGun.gunLesson = true;
const waitingX = machineGun.e.x;
debug.step(8);
assert.equal(machineGun.t, 0, '首次机枪教学等待不计入战斗时间');
assert.equal(machineGun.e.events.fire, 0);
assert.equal(machineGun.e.x, waitingX);
aimPart(machineGun, 'helmet');
machineGun.keys.fire = true;
until(machineGun, () => !machineGun.gunLesson, 4, false);
assert(machineGun.p.events.fire > 0, '机枪必须按住后亲手打出首发');
machineGun.keys.fire = false;
until(machineGun, () => machineGun.e.events.fire > 0 || machineGun.e.x !== waitingX, 5);

// 首场机枪的持续射击与座舱说明按真实发数推进，提示结束前对手继续等候。
const sustained = SA.Battle.startState({ mode: 'friendly', enemyVehicle: SA.Camp.stage(5, 5).vehicle, terrain: 'flat',
  trial: { vehicle: SA.S.starterVehicle(), selected: 'mg_s', seed: 1864 } });
sustained.gunLesson = true;
sustained.pcLesson = { kind: 'mg', stage: 'hold', age: 0 };
aimPart(sustained, 'cannon_giant');
sustained.keys.fire = true;
until(sustained, () => sustained.pcLesson?.stage === 'sustain', 4);
assert.equal(sustained.e.events.fire, 0);
debug.step(4.7);
assert.equal(sustained.pcLesson?.stage, 'sustain', '机枪连射说明应保留约五秒');
until(sustained, () => sustained.pcLesson?.stage === 'cockpit', 1);
assert(sustained.t >= 5 && sustained.e.events.fire === 0, '首发后战报应计时，对手仍等待座舱说明结束');
until(sustained, () => !sustained.pcLesson, 4);
assert(!sustained.gunLesson && sustained.p.events.fire >= 3);

// 第二场小炮继续使用正常蓄稳自动发射，不再创建遮罩或冻结对手的专门操作课。
const cannonVehicle = SA.S.starterVehicle();
cannonVehicle.body[7][7] = SA.newCell('cannon_s');
const cannonLesson = SA.Battle.startState({ mode: 'friendly', enemyVehicle: SA.Camp.stage(5, 5).vehicle, terrain: 'flat',
  trial: { vehicle: cannonVehicle, selected: 'cannon_s', seed: 1864 } });
cannonLesson.p.sel = 'cannon_s';
for (const w of cannonLesson.e.weapons) cannonLesson.e.timers[w.key] = 99;
cannonLesson.keys.fire = true;
until(cannonLesson, () => cannonLesson.p.events.fire > 0, 8, true);
assert(cannonLesson.keys.fire && !cannonLesson.pcLesson && !cannonLesson.gunLesson);

// 正式战役仍使用正常 AI 和战损。极低耐久但能反击的对手不能一秒举旗。
const foe = SA.Camp.stage(0, 0);
const b = SA.Battle.startState({ mode: 'campaign', enemyVehicle: foe.vehicle, terrain: 'flat' });
assert(!b.opening && !b.trial);
SA.V.each(b.e.v, cell => { cell.hp = 1; });
debug.step(3);
assert(!b.surrender && b.e.weapons.length);
debug.step(1.1);
assert.equal(b.surrender, 'asked');

// 正式女王挑战的相同装甲与巨炮仍可击毁，序幕保护不能渗入战役。
const finalStage = SA.Camp.stage(5, 5);
const formalQueen = SA.Battle.startState({ mode: 'campaign', enemyVehicle: finalStage.vehicle, terrain: 'flat', statMultipliers: finalStage.statMultipliers });
for (const id of ['plate', 'cannon_giant']) {
  let found = false;
  SA.V.each(formalQueen.e.v, (cell, r, c, layer) => {
    if (cell.id !== id || cell.hp <= 0) return;
    found = true;
    debug.damage('e', r, c, layer, cell.hp + 10000);
    assert.equal(cell.hp, 0);
  });
  assert(found, `正式女王缺少 ${id}`);
}
assert(!formalQueen.e.weapons.some(w => w.cell.id === 'cannon_giant'));
assert.equal(JSON.stringify(SA.Camp.stage(5, 5).vehicle), queen);
// 普通正式胜利自动演白旗，未连点时播完退场，演出期间不累计伤害或战斗用时。
const victory = SA.Battle.startState({ mode: 'campaign', enemyVehicle: SA.Camp.stage(0, 0).vehicle, terrain: 'flat' });
SA.V.each(victory.e.v, (cell, r, c, layer) => {
  if (SA.isCockpit(cell.id) && cell.hp > 0) debug.damage('e', r, c, layer, cell.hp + 10000);
});
debug.step(1 / 60);
assert(victory.victoryFlag && victory.ending >= 5.4 && !victory.done);
assert(!victory.shots.length && !victory.aim && !victory.p.fireHeld, '胜利演出保留了在途炮弹或开火动作');
assert(!SA.Battle.retreat() && !SA.Battle.vent(), '留场期间仍能撤退或泄压');
const score = victory.p.dealt, decisionAt = victory.resultTime;
debug.step(3);
assert(!victory.done && SA.Battle.surrenderState().flagProgress === 1);
assert.equal(victory.p.dealt, score);
assert.equal(victory.resultTime, decisionAt);
assert(!victory.done, '未快进时应保留胜利留场');
debug.step(3);
assert(victory.done, '白旗结束后未自动退场');
assert(!SA.Battle.skipResult(), '已结束的战斗不应再次快进结算');
console.log('序战实操门槛、挂机等待、装填、五种操作、顶甲直击、退场时长和正式战役隔离通过。');
