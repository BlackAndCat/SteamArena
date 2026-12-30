/* 战斗数值回归：经正式逐帧入口验证耐久、实伤、辅助件和持续伤害。 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./game-runtime');

/** 装入正式规则层，并截获战斗画面公开的规则入口。 */
function runtime() {
  const { SA, context } = loadGame();
  const memory = new Map();
  context.localStorage = { getItem: k => memory.get(k) || null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };
  let api, result;
  SA.BattleView = { create(value) {
    api = value;
    return { gameSpeed: () => 1, tick() {}, emit() {}, teardown() {}, presentResult(value) { result = value; } };
  } };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/battle.js'), 'utf8'), context);
  SA.go = () => {};
  SA.S.reset();
  return { SA, api: () => api, result: () => result };
}

/** 建造静止的有效车辆，测试格之间互不重叠。 */
function car(SA, { biped = false, weapon = 'cannon', mat = 6 } = {}) {
  const v = SA.V.create('数值检查车');
  if (biped) v.body[SA.V.chassisRow('biped')][6] = SA.newCell('biped', mat);
  else for (let c = 2; c <= 12; c += 2) v.body[10][c] = SA.newCell('track', mat);
  v.body[8][4] = SA.newCell('boiler', mat);
  v.body[8][8] = SA.newCell('water', mat);
  v.body[7][4] = SA.newCell('helmet', mat);
  if (weapon) v.body[6][4] = SA.newCell(weapon, mat);
  assert(SA.V.stats(v).canDeploy, `数值检查车不能出战：${JSON.stringify(SA.V.issues(v))}`);
  return v;
}

/** 关闭车辆移动和对方开火，用正式 startState 建立受击状态。 */
function start(rt, player, enemy, mode = 'campaign') {
  const { SA } = rt;
  SA.S.d.vehicle = player;
  // 这组检查要核对准确扣血。借用第一关的结算凭据，不给无关的测试车套教学首领倍率。
  const B = SA.Battle.startState({ mode, stageKey: '0,0', enemyVehicle: enemy, terrain: 'flat' });
  B.p.speed = B.e.speed = 0;
  B.e.aiProfile = { heatHoldHigh: -1, heatHoldLow: -2 };
  return B;
}

/** 查找开战后因左右对齐而移动的模块锚点。 */
function locate(SA, side, id, index = 0) {
  const found = [];
  SA.V.each(side.v, (cell, r, c, layer) => { if (cell.id === id && layer === 'body') found.push([r, c]); });
  assert(found[index], `找不到 ${id} #${index}`);
  return found[index];
}

/** 汇总含已毁模块在内的非负剩余耐久。 */
function health(SA, vehicle) {
  let sum = 0;
  SA.V.each(vehicle, cell => { sum += Math.max(0, cell.hp); });
  return sum;
}

/** 在模块内部放入静止且穿甲确定的炮弹，下一帧由正式碰撞和伤害链结算。 */
function hit(rt, B, from, to, r, c, damage, { y = 0, splash = null, layer = 'body' } = {}) {
  const [x, cy] = rt.api().modCenter(to, layer, r, c);
  const cell = to.v[layer][r][c], before = cell.hp, dealt = from.dealt, taken = to.taken;
  B.shots.push({ x, y: cy + y, vx: 0, vy: 0, g: 0, delay: 0, from, to, side: layer === 'side',
    weapon: splash ? { splash } : {}, weaponCell: { id: 'cannon' }, dmg: damage, big: false });
  rt.api().step(1 / 60);
  return { before, after: cell.hp, dealt: from.dealt - dealt, taken: to.taken - taken };
}

/** 双足残血及髋腿分区不得因初始化、刷新、战后结算而回升。 */
function biped(rt) {
  const { SA } = rt, player = car(SA, { biped: true, weapon: null });
  const row = SA.V.chassisRow('biped'), cell = player.body[row][6];
  cell.hp = 10;
  const B = start(rt, player, car(SA, { weapon: null }), 'campaign');
  const [br, bc] = locate(SA, B.p, 'biped');
  const first = hit(rt, B, B.e, B.p, br, bc, 1, { y: 25 });
  // 车体装配在入场时将这件残血双足从 10 加至 11。分区应平分战斗耐久，离场时再按比例折回。
  assert.strictEqual(first.before, 11);
  assert.strictEqual(first.after, first.before - 1, '双足受击实扣不符');
  assert.strictEqual(first.dealt, 1);
  const leg = B.p.bipedLegHp, hip = B.p.bipedHipHp;
  hit(rt, B, B.e, B.p, br, bc, leg + 50, { y: 25 });
  assert(B.p.bipedLegHp >= 0 && B.p.bipedHipHp === hip, '腿区超伤不能扣到髋区');
  const before = B.p.v.body[br][bc].hp;
  hit(rt, B, B.e, B.p, br, bc, 1, { y: -25 });
  assert(B.p.v.body[br][bc].hp < before, '腿区毁后髋区仍应受伤');
  assert(B.p.bipedLegHp === 0 && B.p.bipedHipHp >= 0);
  const second = B.p.v.body[br][bc].hp;
  hit(rt, B, B.e, B.p, br, bc, 1, { y: -25 });
  assert.strictEqual(B.p.v.body[br][bc].hp, second - 1, '重复刷新不得复活双足');
  B.e.dead = true; B.e.reason = '检查结束'; B.ending = 0.001;
  rt.api().step(1 / 60);
  const result = rt.result();
  assert(result && result.playerVehicle.body[row][6].hp <= before, '正式战斗结算丢失残血');
  SA.S.settleBattle(result);
  assert(SA.S.d.vehicle.body[row][6].hp <= before, '存档结算把双足耐久回满');
  const persisted = SA.S.d.vehicle.body[row][6].hp;
  const hipVehicle = car(SA, { biped: true, weapon: null });
  hipVehicle.body[row][6].hp = 10;
  const H = start(rt, hipVehicle, car(SA, { weapon: null }));
  const [hr, hc] = locate(SA, H.p, 'biped');
  hit(rt, H, H.e, H.p, hr, hc, 50, { y: -25 });
  assert.strictEqual(H.p.bipedHipHp, 0, '髋区超伤没有封顶');
  assert.strictEqual(H.p.bipedLegHp, first.before / 2, '髋区超伤跨区扣到腿');
  assert.strictEqual(H.p.v.body[hr][hc].hp, first.before / 2);
  return { initial: first.before, first: first.after, persisted, hipOverkill: H.p.v.body[hr][hc].hp };
}

/** 用真实命中校验伤害账本、溅射、爆炸及超时判胜。 */
function accounting(rt) {
  const { SA } = rt, player = car(SA, { weapon: null }), enemy = car(SA, { weapon: null });
  const B = start(rt, player, enemy);
  const [wr, wc] = locate(SA, B.e, 'water');
  B.e.v.body[wr][wc].hp = 1; // 正式入战会把敌车补满，夹具在入战后设残血。
  const one = hit(rt, B, B.p, B.e, wr, wc, 257);
  assert.strictEqual(one.before, 1, '数值夹具的目标耐久应为 1');
  assert.strictEqual(one.dealt, 1, '257 伤害击中 1 HP 只能记 1');
  assert.strictEqual(one.taken, 1);
  const [boilerR, boilerC] = locate(SA, B.e, 'boiler');
  const splashCell = B.e.v.body[boilerR][boilerC];
  const beforeSplash = health(SA, B.e.v), dealtBeforeSplash = B.p.dealt;
  const [cockpitR, cockpitC] = locate(SA, B.e, 'helmet');
  const splash = hit(rt, B, B.p, B.e, cockpitR, cockpitC, 10, { splash: { r: 120, k: 1 } });
  assert(Math.abs(splash.dealt - (beforeSplash - health(SA, B.e.v))) < 1e-7, '溅射计分必须等于实际耐久损失');
  assert(Math.abs(B.p.dealt - dealtBeforeSplash - splash.dealt) < 1e-7);
  splashCell.hp = 1;
  // 驾驶舱只靠锅炉支撑。爆炸会先波及驾驶舱，再使其脱落；脱落余量不属于攻击实伤。
  const beforeBoom = health(SA, B.e.v), seat = B.e.v.body[cockpitR][cockpitC], seatHp = seat.hp;
  const hits = [], drops = [];
  B.onEvent = (type, d) => {
    if (type === 'hit' && !d.p) hits.push(d);
    if (type === 'break' && !d.p && d.detached) drops.push(d.id);
  };
  const explosion = hit(rt, B, B.p, B.e, boilerR, boilerC, 257);
  const seatDamage = hits.filter(d => d.id === 'helmet').reduce((sum, d) => sum + d.damage, 0);
  assert.deepStrictEqual(drops, ['helmet']);
  assert(seatDamage > 0 && seatDamage < seatHp && seat.hp === 0, '驾驶舱应在波及后失去支撑');
  assert(Math.abs(explosion.dealt - hits.reduce((sum, d) => sum + d.damage, 0)) < 1e-7, '爆炸实扣重复或漏记');
  assert(Math.abs(explosion.dealt + seatHp - seatDamage - (beforeBoom - health(SA, B.e.v))) < 1e-7, '脱落余量混入爆炸得分');
  assert.strictEqual(explosion.dealt, explosion.taken);
  // 报告按受击模块归并同一格的多次实扣。用未平移的敌车蓝图定位，余量脱落不得当成炮击。
  B.p.dead = true; B.p.reason = '检查结束'; B.ending = 0.001;
  rt.api().step(1 / 60);
  const report = rt.result(), parts = report.dealtParts;
  assert(parts?.length && Math.abs(parts.reduce((sum, p) => sum + p.damage, 0) - report.dealt) < 1e-7);
  assert(parts.every((p, i) => !i || parts[i - 1].damage >= p.damage), '敌件应按实际扣血降序排列');
  const at = (r, c) => parts.find(p => p.r === r && p.c === c && p.layer === 'body');
  assert.equal(at(8, 8).damage, 1, '残血超伤或第二次命中误入账');
  assert(at(7, 4).detached && at(7, 4).damage > seatDamage && at(7, 4).damage < at(7, 4).max);
  assert(!at(8, 4).detached && at(8, 4).hp === 0 && at(8, 4).damage > 1);
  assert(!at(7, 4).destroyed && at(8, 4).destroyed, '受伤后脱落不能领取亲手击破的额外奖励');
  assert.strictEqual(report.opts.enemyVehicle.body[7][4].hp, SA.V.maxHp(enemy.body[7][4]), '战报改动了赛前蓝图');
  return { overkill: one.dealt, splash: splash.dealt, explosion: explosion.dealt };
}

/** 瞄准同格装弹机仍命中正面炮身。旧侧射标记不能绕过正面，反震等无攻击者的损伤只改变剩余值。 */
function reportLayers(rt) {
  // 单格轻炮与装弹机完全重合，正面、侧挂瞄准和反震都在同一格验证。
  const { SA } = rt, enemy = car(SA, { weapon: 'cannon_s' });
  enemy.side[6][4] = SA.newCell('autoloader', 6);
  assert.equal(SA.V.sideHost(enemy, 'autoloader', 6, 4)?.cell, enemy.body[6][4]);
  assert(SA.V.stats(enemy).canDeploy);
  SA.S.d.vehicle = car(SA);
  for (const mode of ['tournament', 'side']) {
    const B = SA.Battle.startState({ mode, replay: true, enemyVehicle: enemy, terrain: 'flat', hpMul: 1.3 });
    const [r, c] = locate(SA, B.e, 'cannon_s');
    const gun = hit(rt, B, B.p, B.e, r, c, 12);
    const aid = hit(rt, B, B.p, B.e, r, c, 7, { layer: 'side' });
    SA.Battle.debug.damage('e', r, c, 'body', 3);
    B.draw = '检查结束'; B.ending = 0.001; rt.api().step(1 / 60);
    const res = rt.result(), parts = res.dealtParts;
    assert(res.draw && res.replay && parts.length === 1 && parts[0].r === 6 && parts[0].c === 4);
    assert(gun.before > SA.V.maxHp(enemy.body[6][4]) && aid.before > SA.V.maxHp(enemy.side[6][4]));
    assert(parts[0].layer === 'body' && parts[0].damage === 19 && parts[0].max === gun.before && parts[0].hp === gun.after - 10);
    assert.equal(aid.before, aid.after, '瞄侧挂不能穿入另一条弹道');
    assert.deepStrictEqual([...res.enemyGuns], [parts[0]], '同格的装弹机不能混入敌方枪炮页');
  }
  return { layers: 1, damage: rt.result().dealt };
}

/** 受损、完好与随支撑脱落的枪炮要能同时复盘，零实伤记录不能抬高伤害与奖励。 */
function enemyGunReport(rt) {
  const { SA } = rt, enemy = car(SA, { weapon: null });
  enemy.body[6][4] = SA.newCell('mg_s', 6);
  enemy.body[7][8] = SA.newCell('plate', 6);
  enemy.body[6][8] = SA.newCell('mg_s', 1);
  enemy.body[8][10] = SA.newCell('armor_heavy', 6);
  enemy.side[8][10] = SA.newCell('side_cannon', 6);
  assert(SA.V.stats(enemy).canDeploy);
  const b = start(rt, car(SA), enemy);
  const side = b.e.v.side[8][10 + b.eShift];
  // 侧挂可以被破片等间接损坏。用无归属伤害构造残炮，再从正面击掉另一个真实支点。
  SA.Battle.debug.damage('e', 8, 10 + b.eShift, 'side', side.hp - 11);
  hit(rt, b, b.p, b.e, 7, 8 + b.eShift, 10000);
  b.draw = '检查结束'; b.ending = 0.001; rt.api().step(1 / 60);
  const res = rt.result(), [wounded, full, lost] = res.enemyGuns;
  assert.equal(res.enemyGuns.length, 3);
  assert(wounded.hp === 11 && wounded.layer === 'side' && wounded.r === 8 && wounded.c === 10);
  assert(full.hp === full.max && full.damage === 0 && full.r === 6 && full.c === 4);
  assert(lost.detached && lost.hp === 0 && !lost.destroyed && lost.damage === 0);
  assert(lost.support.r === 7 && lost.support.c === 8);
  assert.equal(res.dealtParts.length, 1);
  assert.equal(res.dealtParts.reduce((n, p) => n + p.damage, 0), res.dealt);
  return { left: wounded.hp, intact: full.hp, detached: lost.detached };
}

/** 双方满耐久相同且都存活时，一点实伤不能凭超额炮弹逆转百点实伤。 */
function timeout(rt) {
  const { SA } = rt, player = car(SA), enemy = car(SA);
  // 对照比分时两车必须同耐久，排除只给真人车计算的车体被动。
  SA.V.buildBonuses = () => ({});
  // 提示要跟随实际优势换边。进入平手区时两边都不亮，也不能因读取而改动实伤。
  const probe = start(rt, car(SA), car(SA), 'friendly'), limits = SA.K.BATTLE;
  assert.equal(rt.api().clockBreakdown().p.damage, 0.5);
  const edge = 1000 * limits.SCORE_TIE_EPSILON / limits.SCORE_DAMAGE_WEIGHT;
  const split = diff => { probe.p.dealt = (1000 + diff) / 2; probe.e.dealt = 1000 - probe.p.dealt; };
  split(edge * 0.99);
  assert.equal(rt.api().clockLead(), 'tie');
  const tied = rt.api().clockScores();
  assert(tied.p > tied.e && rt.api().clockLead(tied) === 'tie', '分数略高但还在平手区时不能亮领先牌');
  split(edge * 1.01);
  assert.equal(rt.api().clockLead(), 'p');
  split(-edge * 1.01);
  assert.equal(rt.api().clockLead(), 'e');
  assert.equal(probe.p.dealt, (1000 - edge * 1.01) / 2);
  probe.p.dealt = 2052; probe.e.dealt = 825;
  assert.equal(rt.api().clockLead(), 'p', '双方车况相同时实伤高的一方应领先');
  player.body[8][8].hp = 100;
  const B = start(rt, player, enemy, 'friendly');
  assert.strictEqual(B.p.startHp, B.e.startHp, '超时夹具双方最大耐久不等');
  const [pr, pc] = locate(SA, B.p, 'water'), [er, ec] = locate(SA, B.e, 'water');
  B.e.v.body[er][ec].hp = 1;
  hit(rt, B, B.p, B.e, er, ec, 257);
  hit(rt, B, B.e, B.p, pr, pc, 100);
  assert(!B.p.dead && !B.e.dead, '超时夹具在计分前结束');
  assert.strictEqual(B.p.dealt, 1);
  assert.strictEqual(B.e.dealt, 100);
  // 输出按双方总实伤分配，车况按本车的最大耐久计算。头一发超额弹只有一点实伤，不能按面板伤害计分。
  const breakdown = rt.api().clockBreakdown();
  for (const [side, other] of [['p', 'e'], ['e', 'p']]) {
    const { damage, remaining } = breakdown[side];
    assert.equal(damage, B[side].dealt / (B[side].dealt + B[other].dealt));
    assert.equal(remaining, health(SA, B[side].v) / B[side].startHp);
    assert.equal(rt.api().clockScores()[side], damage * limits.SCORE_DAMAGE_WEIGHT + remaining * limits.SCORE_HP_WEIGHT);
  }
  B.t = SA.K.BATTLE_TIME - 1 / 120;
  rt.api().step(1 / 60);
  assert(B.timeout && B.timeout.e > B.timeout.p && B.p.dead, '超额伤害逆转超时裁定');
  assert.equal(rt.api().clockLead(), 'e', '停表后应当沿用实际裁决');
  assert(!B.defeatFlag && !rt.api().surrenderState(), '裁决落败不应举起投降旗');
  // 反向验证靠分数胜出。停表读数和战报必须一致，展示期间不产生新的战损。
  const win = start(rt, car(SA), car(SA), 'friendly');
  win.p.dealt = edge * 3;
  const shown = rt.api().clockScores();
  win.t = SA.K.BATTLE_TIME - 1 / 120;
  rt.api().step(1 / 60);
  assert(win.timeout && !win.victoryFlag && !rt.api().surrenderState(), '裁决获胜不应被演成敌人举旗');
  assert.deepStrictEqual(shown, win.timeout);
  rt.api().step(0.4);
  assert.deepStrictEqual(rt.api().clockScores(), shown, '停表后双方裁决分数仍在变化');
  return { playerDealt: B.p.dealt, enemyDealt: B.e.dealt, score: B.timeout };
}

/** 单件与双件辅助模块均按纸面倍率生效，损坏后立即失效。 */
function auxiliaries(rt) {
  const { SA } = rt, rows = [];
  // 炮身为 2×2；其余小件由竖向铁装甲承托，两件时各占宿主一个子格。
  const assistedCar = (aid, count, mat) => {
    const v = car(SA, { mat, weapon: aid === 'autoloader' ? 'mg_heavy' : 'cannon' });
    v.body[7][4] = null; v.body[8][3] = SA.newCell('helmet', mat);
    const c = aid === 'autoloader' ? 4 : 3;
    if (c === 3) v.body[6][3] = SA.newCell('armor', mat);
    const r = 6;
    for (let i = 0; i < count; i++) v.side[r + i][c] = SA.newCell(aid, mat);
    assert(SA.V.stats(v).canDeploy, `${aid} 夹具不能出战：${JSON.stringify(SA.V.issues(v))}`);
    return v;
  };
  for (const aid of ['autoloader', 'rangefinder']) for (const count of [1, 2]) {
    const player = assistedCar(aid, count, 4);
    const B = start(rt, player, car(SA));
    const gun = B.p.weapons.find(w => w.cell.id === (aid === 'autoloader' ? 'mg_heavy' : 'cannon'));
    const key = aid === 'autoloader' ? 'reload' : 'spread';
    const expected = SA.mod(gun.cell)[key] * 0.85 ** count;
    assert(Math.abs(gun.m[key] - expected) < 1e-9, `${aid} ${count} 件重复计算`);
    if (aid === 'autoloader') assert.strictEqual(SA.V.weaponReloadMul(player, 6, 4), 0.85 ** count);
    else assert.strictEqual(SA.V.stats(player).aux[key], 0.85 ** count);
    const paper = SA.V.stats(player), salvo = gun.m.dmg / gun.m.reload * paper.power;
    assert.strictEqual(paper.blocked.length, 0, '辅助倍率夹具遮挡了炮口');
    assert(Math.abs(paper.salvoDps - salvo) < 1e-9, '纸面装填输出与战斗倍率不一致');
    assert(Math.abs(paper.dps - salvo * Math.max(0.4, 0.95 - gun.m.spread * 0.03 + paper.acc)) < 1e-9, '纸面散布输出与战斗倍率不一致');
    const mounted = [];
    SA.V.each(B.p.v, (cell, r, c, layer) => { if (cell.id === aid && layer === 'side') mounted.push([r, c, cell]); });
    const [ar, ac, aidCell] = mounted[0];
    SA.Battle.debug.damage('p', ar, ac, 'side', aidCell.hp);
    const after = B.p.weapons.find(w => w.cell.id === (aid === 'autoloader' ? 'mg_heavy' : 'cannon')).m[key];
    assert(Math.abs(after - SA.mod(gun.cell)[key] * (count === 2 ? 0.85 : 1)) < 1e-9, `${aid} 毁后未失效`);
    rows.push([aid, count]);
  }
  const gyro = assistedCar('gyroscope', 1, 6);
  assert(Math.abs(SA.V.stats(gyro).sway - SA.mod('track', 6).sway * SA.mod('gyroscope', 6).swayMul) < 1e-9, '纸面晃动倍率重复应用');
  return rows;
}

/** T4/T6 喷火器用实际发射炮弹验证持续伤害按材料放大。 */
function flamer(rt) {
  const { SA } = rt, rows = [];
  for (const mt of [4, 6]) {
    const B = start(rt, car(SA, { weapon: 'flamer', mat: mt }), car(SA, { weapon: null }));
    const w = B.p.weapons.find(item => item.cell.id === 'flamer');
    B.e.x -= 260; B.e.pivX -= 260;
    B.p.timers[w.key] = 0;
    B.p.elev[w.key] = w.m.rest;
    B.p.focus = 1; B.keys.fire = true;
    const [targetR, targetC] = locate(SA, B.e, 'helmet');
    B.aim = rt.api().modCenter(B.e, 'body', targetR, targetC);
    for (let i = 0; i < 120 && !B.p.events.fire; i++) { B.p.focus = 1; rt.api().step(1 / 60); }
    const shot = B.shots.find(item => item.from === B.p && item.weaponCell.id === 'flamer');
    assert(shot, `T${mt} 喷火器未发射`);
    const expected = 4 * SA.MATS[mt].mul * w.m.reload;
    assert(Math.abs(shot.dmg - expected) < 1e-9, `T${mt} 持续伤害未按材料放大`);
    rows.push({ mt, shot: shot.dmg });
  }
  return rows;
}

/** 64 强的实弹必须越过货箱。用相同首发验证在来弹出膛后才按方向键也能驶离落区。 */
function widow(rt) {
  const { SA } = rt, stage = SA.Camp.stage(1, 2);
  assert.equal(stage.challenge.number, 6);
  assert.equal(stage.challenge.tactic, 'widow');
  const v = SA.V.create('海选轻车');
  for (const [r, c, id] of [[5, 8, 'mg_s'], [6, 7, 'tank_tall'], [6, 8, 'tank_s'], [7, 8, 'cannon_s'],
    [8, 7, 'boiler_s'], [8, 8, 'plate'], [9, 8, 'helmet'], [10, 7, 'track']]) v.body[r][c] = SA.newCell(id, 1);
  assert(SA.V.stats(v).canDeploy);
  SA.S.d.vehicle = v;
  function attempt(drive) {
    const b = SA.Battle.debug.startSeeded({ mode: 'campaign', stageKey: '1,2', enemyVehicle: stage.vehicle,
      terrain: stage.terrain, style: stage.style, aim: stage.aim, boss: true, tactic: stage.challenge.tactic,
      statMultipliers: stage.statMultipliers }, 77321);
    const step = t => { while (b.t < t && !b.done) rt.api().step(1 / 60); };
    const start = b.e.x;
    step(2.1);
    assert(!b.e.events.fire, '炮管还没抬稳就开火');
    step(2.85);
    const shot = b.shots.find(sh => sh.from === b.e);
    assert(shot?.weapon.indirect && b.ter.crates.length === 2);
    const launch = [shot.x, shot.y, shot.vx, shot.vy];
    b.keys.right = drive;
    // 高抛增程后不再假定 3.6 秒已越箱。在实弹越过箱沿的第一帧检查高度，并保持两种驾驶输入同一时长。
    while (!b.done && b.t < 4.5 && shot.x >= b.ter.crates[0].x0) rt.api().step(1 / 60);
    assert(shot.x < b.ter.crates[0].x0 && shot.y < b.ter.crates[0].y0, '必须从箱顶越过');
    step(4.5); b.keys.right = false;
    while (!b.done && !shot.done && b.t < 9) rt.api().step(1 / 60);
    assert(shot.done, '第一发未能在第二轮前落地');
    const hits = b.e.events.highHit;
    assert.equal(b.e.events.fire, 1);
    step(9);
    const near = b.e.x;
    assert(near < start - SA.K.CELL * 2 && b.e.attackPhase === 'bombard');
    step(15);
    assert(b.e.events.fire === 2 && b.e.x > near + SA.K.CELL * 2, '下一轮装填时应重新拉开');
    return { launch, hits };
  }
  const stay = attempt(false), dodge = attempt(true);
  assert.deepStrictEqual(stay.launch, dodge.launch);
  assert.equal(stay.hits, 1);
  assert.equal(dodge.hits, 0);
  return { stay: stay.hits, dodge: dodge.hits };
}

/** 32 强先锁点再开火，主炮与副驾驶都不能边瞄边追。第二轮必须重新测距。 */
function broadside(rt) {
  const { SA } = rt, stage = SA.Camp.stage(1, 6);
  assert.equal(stage.challenge.number, 10);
  assert.equal(stage.challenge.tactic, 'broadside');
  SA.S.d.vehicle = car(SA);
  const B = SA.Battle.debug.startSeeded({ mode: 'campaign', stageKey: '1,6', enemyVehicle: stage.vehicle,
    terrain: stage.terrain, style: stage.style, aim: stage.aim, boss: true, tactic: stage.challenge.tactic,
    statMultipliers: stage.statMultipliers }, 208594);
  const step = t => { while (B.t < t && !B.done) rt.api().step(1 / 60); };
  step(1.6);
  assert(!B.e.volleyAim && !B.e.events.fire, '进场就偷开了第一轮');
  step(1.8);
  const lock = JSON.stringify(B.e.volleyAim), x = B.p.x;
  assert(B.e.volleyAim?.co && B.e.volleyAim?.main && B.e.volleyAim.fireAt >= 2.8);
  B.keys.right = true;
  step(2.79);
  assert(!B.e.events.fire, '副驾驶在齐射前抢跑');
  step(4.6);
  B.keys.right = false;
  assert(B.p.x > x + 24 && B.e.events.fire > 0, '必须实际开走且对方确实开火');
  assert.equal(JSON.stringify(B.e.volleyAim), lock, '锁定后仍在追踪玩家');
  step(5);
  assert(!B.e.volleyAim && B.e.attackPhase === 'regroup');
  const count = B.e.events.fire;
  step(6.9);
  assert.equal(B.e.events.fire, count, '齐射间隙应能反击');
  assert(B.e.volleyAim?.fireAt > 7.5 && JSON.stringify(B.e.volleyAim) !== lock);
  return { shots: count, distance: B.p.x - x };
}

/** 八强战只在测距时受扰。用实际炮身承伤验证延迟、倒计时与拆炮，不能靠连射一直封住炮口。 */
function bastion(rt) {
  const { SA } = rt, stage = SA.Camp.stage(3, 5);
  assert.equal(stage.challenge.number, 22);
  assert.equal(stage.challenge.tactic, 'bastion');
  SA.S.d.vehicle = car(SA);
  const opts = { mode: 'campaign', stageKey: '3,5', enemyVehicle: stage.vehicle, terrain: stage.terrain,
    style: stage.style, aim: stage.aim, boss: true, tactic: stage.challenge.tactic, statMultipliers: stage.statMultipliers };
  const B = SA.Battle.debug.startSeeded(opts, 424298), { p, e } = B;
  const step = t => { while (B.t < t && !B.done) rt.api().step(1 / 60); };
  const [r, c] = locate(SA, e, 'cannon_heavy');
  const strike = amount => hit(rt, B, p, e, r, c, amount);
  step(1.4);
  assert(!e.heavyAim && !e.events.fire, '八强重炮入场抢射');
  step(1.7);
  const lock = e.heavyAim, point = [...lock.point], due = lock.fireAt, x = p.x;
  assert(due >= 2.9 && due < 3.2);
  B.keys.right = true;
  strike(12); step(1.9);
  assert.equal(lock.fireAt, due, '轻微擦伤不应打断测距');
  strike(14); step(2.1);
  const held = lock.fireAt;
  assert(lock.struck && held > due + 0.8 && held < due + 1.2);
  strike(80); step(due + 0.5);
  B.keys.right = false;
  assert.equal(lock.fireAt, held);
  assert(p.x > x + 24, '测距后实际行驶距离 ' + (p.x - x));
  assert(!e.events.fire && e.heavyAim === lock, '开火时间被改写或锁点对象被替换');
  assert.deepEqual([...lock.point], point, '移动后不能重新追瞄');
  step(held + 0.1);
  assert.equal(e.events.fire, 1);
  assert.equal(e.events.stagger, 1);
  assert(!e.heavyAim && e.attackPhase === 'reload');
  step(held + 1.5);
  assert.equal(e.events.fire, 1, '没有等到重炮装填就补了一发');
  step(held + 3.45);
  assert(e.heavyAim && e.heavyAim !== lock && !e.heavyAim.struck, '下一轮应重新测距');
  strike(9999); step(held + 3.6);
  assert(!e.heavyAim && e.events.fire === 1, '炮身被拆后还有警告或炮弹');
  // 重开后不能沿用上一局的计时。瞄准末段遇到过热，应先停火，恢复后再完整测距。
  const fresh = SA.Battle.debug.startSeeded(opts, 424298);
  assert(!fresh.e.heavyAim && !fresh.e.events.stagger);
  const advance = t => { while (fresh.t < t && !fresh.done) rt.api().step(1 / 60); };
  advance(2.9);
  assert(fresh.e.heavyAim && !fresh.e.events.fire);
  fresh.e.heat = fresh.e.heatMax * 0.98;
  advance(3.04);
  assert(fresh.e.hold && !fresh.e.heavyAim && !fresh.e.events.fire);
  fresh.e.heat = 0;
  advance(4.5);
  assert(!fresh.e.hold && fresh.e.heavyAim && !fresh.e.events.fire);
  advance(4.8);
  assert.equal(fresh.e.events.fire, 1, '冷却恢复后没有重新击发');
  // 复现圣堂被压在墙边，面前只剩低矮的履带与驾驶舱。车头分开后仍须重新测距，不能补发瞬发炮。
  const vehicle = SA.S.d.vehicle;
  const wreck = SA.V.create('残车');
  // 五段底盘托住低矮残车。单段履带在第一轮顶推中就会侧翻，无法验证退开后再次测距。
  for (const c of [3, 5, 7, 9, 11]) wreck.body[10][c] = SA.newCell('track', 3);
  wreck.body[9][8] = SA.newCell('helmet', 1);
  SA.S.d.vehicle = wreck;
  const { cellX, frontEdge, constants: { C } } = rt.api();
  function startCorner() {
    const b = SA.Battle.debug.startSeeded({ ...opts, terrain: 'flat' }, 927855);
    b.bounds = { left: 0, right: cellX(b.e, b.e.minCol) + C };
    b.p.x += frontEdge(b.e) - frontEdge(b.p);
    return b;
  }
  const corner = startCorner();
  const initial = corner.p.x;
  let advanced = false, reversed = false, lockAt = 0, hitByShell = false;
  corner.onEvent = (kind, data) => { if (kind === 'hit' && data.p && data.sourceId === 'cannon_heavy') hitByShell = true; };
  for (let i = 0; i < 60 * 25 && !corner.done && !corner.ending; i++) {
    rt.api().step(1 / 60);
    const boss = corner.e;
    if (corner.p.x < initial - C) advanced = true;
    if (advanced && frontEdge(boss) - frontEdge(corner.p) > C) reversed = true;
    if (boss.heavyAim && !lockAt) lockAt = corner.t;
    if (boss.events.fire) {
      assert(lockAt && corner.t - lockAt >= 1.5, '顶开后跳过了重炮测距');
      if (hitByShell) break;
    }
  }
  assert(advanced && reversed && hitByShell, '圣堂被卡在墙边，未推开残车、倒车并重新交战');
  // 推进时过热，恢复后不能再借同一发装填继续顶车。仍需留出整段测距时间。
  const stalled = startCorner();
  for (let i = 0; i < 120 && !stalled.e.pressUntil; i++) rt.api().step(1 / 60);
  assert(stalled.e.pressUntil > stalled.t && !stalled.e.heavyAim);
  stalled.e.heat = stalled.e.heatMax * 0.98;
  rt.api().step(1 / 60);
  assert(stalled.e.hold && !stalled.e.pressUntil, '过热没有中断推车');
  stalled.e.heat = 0;
  while (stalled.t < 2 && !stalled.done) rt.api().step(1 / 60);
  assert(!stalled.e.pressUntil && stalled.e.heavyAim && !stalled.e.events.fire, '冷却后重复推车或跳过测距');
  SA.S.d.vehicle = vehicle;
  // 作者改用另一辆不带重炮的车时，保留原有齐射战术。
  const alt = SA.Battle.debug.startSeeded({ ...opts, enemyVehicle: car(SA) }, 424298);
  assert.equal(alt.e.tactic, 'salvo');
  // 第二季公爵保留撞角。重炮瞄准中被击毁时，不能把测距的蓄力误作冲撞已蓄满。
  const prev = SA.S.d.season;
  SA.S.d.season = 2;
  const foe = SA.S.opponent(2);
  SA.S.d.season = prev;
  const duel = SA.Battle.debug.startSeeded({ mode: 'tournament', enemyVehicle: foe.vehicle,
    terrain: foe.terrain, style: foe.style, aim: foe.aim, tactic: foe.tactic }, 424298);
  const tick = t => { while (duel.t < t && !duel.done) rt.api().step(1 / 60); };
  tick(1.8);
  assert(duel.e.heavyAim && duel.e.attackPhase === 'windup');
  const [row, col] = locate(SA, duel.e, 'cannon_heavy');
  hit(rt, duel, duel.p, duel.e, row, col, 9999);
  tick(2.3);
  assert(!duel.e.heavyAim && !duel.e.weapons.length && duel.e.rams && !duel.e.dir);
  tick(2.6);
  assert(duel.e.events.rushIn && !duel.e.events.fire, '失炮后应先蓄力再追撞');
  tick(9);
  assert(duel.e.events.ram, '独立重炮被拆后仍能靠撞角接敌');
  return { due, held, shots: e.events.fire };
}

/** 差分机按车尾、中段、车头的固定炮位接力。拆炮或拆炮架后，幸存炮不能代射空位的那一拍。 */
function engine(rt) {
  const { SA } = rt, stage = SA.Camp.stage(4, 5);
  assert.equal(stage.challenge.tactic, 'engine');
  // 留下足以承受三轮射击的车身，卸下副驾驶的火炮，避免陪练自行拆掉别的炮位。
  const target = SA.V.clone(SA.Camp.stage(5, 5).vehicle);
  SA.V.each(target, (cell, r, c, layer) => { if (SA.isWeapon(cell.id)) SA.V.remove(target, layer, r, c); });
  SA.S.d.vehicle = target;
  const b = SA.Battle.debug.startSeeded({ mode: 'campaign', stageKey: '4,5', enemyVehicle: stage.vehicle,
    terrain: stage.terrain, style: stage.style, aim: stage.aim, boss: true, tactic: stage.challenge.tactic,
    statMultipliers: stage.statMultipliers }, 21);
  const shots = [], [rear, middle] = b.e.weapons;
  b.onEvent = (type, data, t) => {
    if (type === 'fire' && !data.p) shots.push(Math.floor(t / 1.6));
  };
  const advance = until => { while (b.t < until && !b.done && !b.ending) rt.api().step(1 / 60); };
  advance(1.6);
  assert.deepEqual(shots, [], '入场留一拍展开');
  advance(3.3);
  assert.deepEqual(shots, [1, 2], '车尾和中段两门炮应当依次击发');
  hit(rt, b, b.p, b.e, middle.r, middle.c, 9999, { layer: 'side' });
  assert.equal(b.e.weapons.length, 2);
  advance(6.5);
  assert.deepEqual(shots, [1, 2, 3], '已开火的中炮被拆后，车头炮不能提前抢射');
  advance(11.1);
  assert.deepEqual(shots, [1, 2, 3], '一轮结束后要让出完整的三拍反击时间');
  advance(14.6);
  assert.deepEqual(shots, [1, 2, 3, 7, 9], '拆掉中炮后其余炮位不应补射');
  hit(rt, b, b.p, b.e, rear.r, rear.c, 9999);
  assert.equal(b.e.weapons.length, 1, '后炮应随其装甲底座脱落');
  advance(24.3);
  assert.deepEqual(shots, [1, 2, 3, 7, 9, 15], '只剩车头炮应等到第三拍');
  return shots;
}

/** 同一帧内，大锅炉爆炸引爆小锅炉，另一次命中又拆掉独立炮架。三处掉件应各自追溯到最后的支点。 */
function lossChains(rt) {
  const { SA } = rt, player = car(SA, { weapon: null });
  player.body[8][6] = SA.newCell('boiler_s', 1);
  player.body[7][6] = SA.newCell('plate', 6);
  player.body[7][8] = SA.newCell('plate', 6);
  player.body[6][8] = SA.newCell('mg_s', 1);
  assert(SA.V.stats(player).canDeploy);
  const b = start(rt, player, car(SA)), { damage } = SA.Battle.debug;
  b.p.v.body[8][6 + b.pShift].hp = 1;
  damage('p', 8, 4 + b.pShift, 'body', 10000);
  damage('p', 7, 8 + b.pShift, 'body', 10000);
  const losses = b.losses;
  const at = (r, c) => losses.find(e => e.r === r && e.c === c);
  assert.equal(new Set(losses.map(e => e.t)).size, 1);
  assert.equal(losses.length, 6);
  assert.strictEqual(at(8, 6).sourceId, 'boiler');
  assert(!at(8, 6).detached && at(8, 6).parent == null, '爆炸实伤击毁不能记作脱落');
  for (const [r, c] of [[7, 4], [7, 6], [6, 8]]) {
    const loss = at(r, c);
    assert(loss.detached && !loss.sourceId);
    assert.strictEqual(losses[loss.parent], at(r + 1, c), '不能凭时间或遍历顺序归组');
  }
  return { total: losses.length, chains: losses.filter(e => e.parent != null).length };
}

/** 热满、零水和失罐是不同事件。用受控热输入触发正式判负与结算，不从本地化死因倒推。 */
function heatReport(rt) {
  const { SA } = rt, { step } = rt.api(), dt = 1 / 60;
  function shutdown(b) {
    b.p.heat = b.p.heatMax * 1.1;
    step(dt);
    assert(b.p.dead && b.defeatFlag);
    assert(SA.Battle.skipResult());
    const res = rt.result();
    assert.equal(res.heatStop.at, b.p.failureAt);
    assert.equal(res.heatStop.at, res.time);
    return res.heatStop;
  }
  // 水箱被毁前已泄压。记录的是实际操作时间，第二次无效输入不能改写它。
  const first = start(rt, car(SA), car(SA));
  step(dt);
  const ventAt = first.t;
  first.p.heat = 12;
  assert(SA.Battle.vent());
  step(dt);
  assert(!SA.Battle.vent());
  const emptyAt = first.t;
  SA.Battle.debug.damage('p', 8, 8 + first.pShift, 'body', 10000);
  assert.equal(first.p.water, 0);
  step(dt);
  const log = shutdown(first);
  assert.equal(log.ventAt, ventAt);
  assert.equal(log.ventHeat, 12, '泄压不能多算当时不存在的热量');
  assert.equal(log.waterCooled, 0, '被击毁的冷水箱没有散热');
  assert.equal(log.emptyAt, emptyAt);
  assert.equal(log.emptyAt, rt.result().losses[0].t);
  assert(log.emptyAt < log.at && log.water === 0);

  // 没带水箱与满水过热分别检验，不能把有水的停摆显示成缺水。
  const dry = car(SA);
  dry.body[8][8] = null;
  const noTank = shutdown(start(rt, dry, car(SA)));
  assert.equal(noTank.emptyAt, 0);
  assert.equal(noTank.ventAt, null);
  const wet = shutdown(start(rt, car(SA), car(SA)));
  assert(wet.water > 0 && wet.emptyAt == null && wet.waterCooled > 0);

  // 水少但因撤退判负，不附上热满记录。
  const retreat = start(rt, dry, car(SA));
  step(dt);
  assert(SA.Battle.retreat());
  step(dt);
  if (!retreat.done) SA.Battle.skipResult();
  assert(retreat.done && !rt.result().heatStop);
  return { ventAt, emptyAt, shutdownAt: log.at };
}

/** 汇总各项真实战斗断言，供命令行独立检查。 */
function run(section) {
  const cases = { biped, accounting, reportLayers, enemyGunReport, timeout, auxiliaries, flamer, widow, broadside, bastion, engine, lossChains, heatReport };
  if (section) return cases[section](runtime());
  return Object.fromEntries(Object.entries(cases).map(([name, check]) => [name, check(runtime())]));
}
module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
