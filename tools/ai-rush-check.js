/* 冲锋 AI 回归：用正式战斗逐帧更新检查接敌和贴身再冲撞。 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./game-runtime');

/** 固定冲锋判定的随机结果，同时保留战斗的真实逐帧物理。 */
function runtime() {
  const original = Math.random;
  Math.random = () => 0.99;
  try {
    const { SA, context } = loadGame();
    let api;
    SA.BattleView = { create(value) { api = value; return null; } };
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/battle.js'), 'utf8'), context);
    SA.go = () => {};
    SA.S.reset();
    return { SA, api };
  } finally { Math.random = original; }
}

/** 用真实铲斗及可选机枪区分纯近战与混合武装。 */
function car(SA, ranged = false) {
  const v = SA.V.create('冲锋检查车');
  for (let c = 2; c <= 12; c += 2) v.body[10][c] = SA.newCell('track', 6);
  v.body[8][4] = SA.newCell('boiler', 6);
  v.body[7][4] = SA.newCell('helmet', 6);
  v.body[8][8] = SA.newCell('water', 6);
  v.body[8][12] = SA.newCell('armor', 6);
  v.body[8][14] = SA.newCell('bucket', 6);
  if (ranged) v.body[6][8] = SA.newCell('mg_s', 6);
  return v;
}

function scene(rt, side, ranged = false) {
  const { SA } = rt;
  SA.S.d.vehicle = car(SA, ranged && side === 'p');
  const B = SA.Battle.startState({ mode: 'friendly', enemyVehicle: car(SA, ranged && side === 'e'), terrain: 'flat', boss: true, style: 'rush' });
  B.headless = true;
  B.p.isAI = side === 'p';
  B.p.style = side === 'p' ? 'rush' : null;
  B.e.style = side === 'e' ? 'rush' : null;
  // 非检查一侧静止，避免相向冲锋替待测车辆完成接触。
  if (side === 'e') B.p.speed = 0;
  else B.e.speed = 0;
  return B;
}

/** 周期到期且真实接触尚未发生时，应继续向对手开动。 */
function approach(rt, side) {
  const B = scene(rt, side), s = B[side], fwd = side === 'p' ? 1 : -1;
  s.charge = true; s.moveT = 0;
  assert.strictEqual(B.contact, false);
  rt.api.step(1 / 60);
  assert.strictEqual(s.charge, true, `${side} 接触前提前退出冲锋`);
  assert.strictEqual(s.dir, fwd, `${side} 接触前没有前压`);
  return { dir: s.dir, charge: s.charge };
}

/** 双车队只有前车贴敌。普通短撤步和专属冲锋都从同一帧的实际接触开始。 */
function pairedScene(rt, side, gap = 0, mixed = false) {
  const { SA, api } = rt, fwd = side === 'p' ? 1 : -1;
  const line = n => Array.from({ length: n }, (_, i) => ({ vehicle: car(SA, mixed && i > 0) }));
  const b = SA.Battle.startState({ mode: 'friendly', terrain: 'flat',
    allies: line(side === 'p' ? 2 : 1), enemies: line(side === 'e' ? 2 : 1) });
  b.headless = true;
  const [front, rear] = side === 'p' ? b.allies : b.enemies;
  (side === 'p' ? b.e : b.p).speed = 0;
  const delta = api.modBox(b.p, 8, 14, 'bucket').x1 - api.modBox(b.e, 8, 14, 'bucket').x0 + gap;
  for (const s of b.enemies) { s.x += delta; s.pivX += delta; }
  for (const s of [front, rear]) { s.isAI = true; s.style = 'rush'; s.charge = true; s.moveT = 1; }
  api.step(1 / 60);
  const touching = b.contactPairs.filter(pair => pair.contact);
  assert(touching.length === 1 && (touching[0].ally === front || touching[0].enemy === front));
  assert(!front.vx && !rear.vx);
  return { b, front, rear, fwd };
}

/** 前车能蓄完汽离开，远处的后车不借用这段时间倒退。 */
function pairedRetreat(rt, side, gap = 0, mixed = false) {
  const { SA, api } = rt, { front, rear, fwd } = pairedScene(rt, side, gap, mixed);
  front.moveT = rear.moveT = 0;
  api.step(1 / 60);
  assert(rear.charge && rear.dir === fwd, side + ' 远车未接敌就跟前车一起退挡');
  assert(rear.moveT > SA.K.BATTLE.AI_CONTACT_MOVE_TIME, side + ' 远车误用贴靠时钟');
  assert(!front.charge && front.moveT > SA.K.BATTLE.AI_CONTACT_MOVE_TIME, side + ' 前车未等到蓄汽结束');
  for (let i = 0; i < 30; i++) api.step(1 / 60);
  assert(front.vx * fwd < 0 && rear.vx * fwd >= 0, side + ' 只有贴敌的重车应当完成起退');
}

/** 专属冲锋在远处可能一步内撤步再蓄势，同时核对动作计数和方向，不能只看终态。 */
function pairedCharge(rt, side, mixed) {
  const { b, front, rear, fwd } = pairedScene(rt, side, 0, mixed);
  for (const s of [front, rear]) {
    s.tactic = 'charge'; s.attackPhase = 'rushIn'; s.rushAt = 0; s.rushEnd = b.t + 5;
  }
  rt.api.step(1 / 60);
  assert(front.events.stepBack === 1 && front.dir === -fwd, side + ' 前车实撞后没有撤步');
  assert(!rear.events.stepBack && rear.attackPhase === 'rushIn' && rear.dir === fwd, side + ' 后车未接触却中止专属冲锋');
  // 快进到错误的 0.4 秒短窗之后。专属战术覆盖了方向，须同时检查普通换挡是否偷跑。
  assert(rear.moveT > rt.SA.K.BATTLE.AI_CONTACT_MOVE_TIME, side + ' 未接敌的专属冲锋误用贴靠时钟');
  for (let i = 0; i < 25; i++) rt.api.step(1 / 60);
  assert(!b.contactPairs.some(pair => pair.contact && (pair.ally === rear || pair.enemy === rear)));
  assert(rear.charge && !rear.events.stepBack && rear.attackPhase === 'rushIn' && rear.dir === fwd, side + ' 后车提前换挡');
  rear.rushEnd = b.t;
  rt.api.step(1 / 60);
  assert(rear.events.stepBack === 1, side + ' 受阻超时未结束专属冲锋');
}

/** 增援先入场再驾驶，接触表要等本步物理解算才刷新。新车不能借用上一步单挑的贴靠。 */
function delayedRush(rt, edge) {
  const { SA, api } = rt;
  SA.S.d.vehicle = car(SA);
  const b = SA.Battle.startState({ mode: 'friendly', terrain: 'flat', enemyVehicle: car(SA), mobs: [] });
  b.headless = true;
  const left = edge === 'left';
  b.bridge.place(b.p, left ? 780 : 200);
  const delta = api.modBox(b.p, 8, 14, 'bucket').x1 - api.modBox(b.e, 8, 14, 'bucket').x0;
  b.bridge.place(b.e, b.e.pivX + delta);
  b.p.speed = b.e.speed = 0;
  api.step(1 / 60);
  assert(b.contact && !b.contactPairs, edge + ' 未建立原单挑接触');
  const rear = b.bridge.spawnEnemy({ vehicle: car(SA), x: left ? 260 : 1040, spawnSide: edge, style: 'rush', boss: left });
  api.step(1 / 60);
  assert(!b.contactPairs.some(pair => pair.contact && pair.enemy === rear));
  assert(rear.charge && rear.moveT > SA.K.BATTLE.AI_CONTACT_MOVE_TIME, edge + ' 增援首步误用原车接触');
}

/** 一对一的接敌间隙与编队使用同一接触判据。只靠近而尚未发生冲撞时也能蓄完汽。 */
function nearRetreat(rt, side) {
  const b = scene(rt, side), s = b[side], fwd = side === 'p' ? 1 : -1;
  const delta = rt.api.modBox(b.p, 8, 14, 'bucket').x1 - rt.api.modBox(b.e, 8, 14, 'bucket').x0 + 0.5;
  b.e.x += delta; b.e.pivX += delta;
  s.charge = true; s.moveT = 1;
  rt.api.step(1 / 60);
  assert(b.contact && !b.ramContact && !s.vx);
  s.moveT = 0;
  rt.api.step(1 / 60);
  assert(!s.charge && s.moveT > rt.SA.K.BATTLE.AI_CONTACT_MOVE_TIME, side + ' 半像素接敌时重车没有留蓄汽时间');
  for (let i = 0; i < 30; i++) rt.api.step(1 / 60);
  assert(s.vx * fwd < 0, side + ' 接敌后没有实际撤步');
}

/** 专属冲锋已有独立的蓄势和脱离时钟。普通撤步若额外加时，即使方向被覆盖，也会改掉下一次随机抽样。 */
function scriptedRetreat(rt) {
  const b = scene(rt, 'e'), s = b.e;
  const shift = rt.api.modBox(b.p, 8, 14, 'bucket').x1 - rt.api.modBox(s, 8, 14, 'bucket').x0;
  s.x += shift; s.pivX += shift;
  s.tactic = 'charge'; s.charge = true; s.moveT = 1;
  rt.api.step(1 / 60);
  assert(b.ramContact && !s.vx && s.attackPhase === 'windup');
  s.moveT = 0;
  rt.api.step(1 / 60);
  assert.strictEqual(s.moveT, rt.SA.K.BATTLE.AI_CONTACT_MOVE_TIME, '专属蓄势又叠加了普通冲锋的蓄汽等待');
}

/** 真正接触后只短暂撤步，再回头撞向静止目标。 */
function repeat(rt, side) {
  const B = scene(rt, side), s = B[side], target = B[side === 'p' ? 'e' : 'p'];
  const p = rt.api.modBox(B.p, 8, 14, 'bucket'), e = rt.api.modBox(B.e, 8, 14, 'bucket');
  const shift = p.x1 - e.x0;
  B.e.x += shift; B.e.pivX += shift;
  s.charge = true; s.moveT = 1;
  s.vx = side === 'p' ? 60 : -60; // 首撞必须有真实来速，静止贴身不再产生伤害。
  rt.api.step(1 / 60);
  assert(B.contact, `${side} 夹具没有发生真实接触`);
  const firstHits = s.events.ram, firstDamage = target.taken;
  assert(firstHits > 0 && firstDamage > 0, `${side} 首次接触没有撞击伤害`);
  s.moveT = 0;
  rt.api.step(1 / 60);
  const fwd = side === 'p' ? 1 : -1;
  assert.strictEqual(s.charge, false, `${side} 接触后没有进入短撤步`);
  assert.strictEqual(s.dir, -fwd, `${side} 短撤步方向错误`);
  assert(s.moveT <= rt.SA.K.BATTLE.AI_CONTACT_MOVE_TIME, `${side} 撤步时长超过接触短窗`);
  let resumed = false;
  for (let i = 0; i < 30; i++) {
    rt.api.step(1 / 60);
    if (s.charge && s.dir === fwd) { resumed = true; break; }
  }
  assert(resumed, `${side} 短撤步后没有再次前压`);
  for (let i = 0; i < 480 && !B.done && s.events.ram < firstHits + 1; i++) rt.api.step(1 / 60);
  assert(s.events.ram > firstHits && target.taken > firstDamage, `${side} 再次前压没有造成第二次真实撞击伤害：${JSON.stringify({ t: B.t, ram: s.events.ram, vx: s.vx, targetVx: target.vx, charge: s.charge, x: s.x, targetX: target.x, contact: B.contact, ramContact: B.ramContact, cooldown: B.ramCd, done: B.done, dead: s.dead, reason: s.reason, targetDead: target.dead, targetReason: target.reason, rams: s.rams })}`);
  return { firstHits, totalHits: s.events.ram, damage: target.taken };
}

/** 混合武装撞上目标后先游走开火，再结束火力段重新撞击。 */
function mixed(rt, side) {
  const B = scene(rt, side, true), s = B[side], target = B[side === 'p' ? 'e' : 'p'];
  const p = rt.api.modBox(B.p, 8, 14, 'bucket'), e = rt.api.modBox(B.e, 8, 14, 'bucket');
  const shift = p.x1 - e.x0;
  B.e.x += shift; B.e.pivX += shift;
  s.charge = true; s.moveT = 1;
  s.vx = side === 'p' ? 60 : -60; // 混合武装同样以真实冲撞开始火力段。
  rt.api.step(1 / 60);
  assert(B.contact && s.events.ram > 0 && target.taken > 0, `${side} 混合武装没有首轮真实撞击`);
  const firstHits = s.events.ram, firstFire = s.events.fire;
  s.moveT = 0;
  rt.api.step(1 / 60);
  assert.strictEqual(s.charge, false, `${side} 混合武装接触后没有进入火力段`);
  assert(s.moveT > rt.SA.K.BATTLE.AI_CONTACT_MOVE_TIME, `${side} 混合武装的游走火力段被缩成短撤步`);
  let firedDuringFire = false, recharged = false, secondImpactDamage = 0;
  for (let i = 0; i < 2400 && !B.done && s.events.ram < firstHits + 1; i++) {
    const hits = s.events.ram, beforeDamage = target.taken;
    rt.api.step(1 / 60);
    firedDuringFire ||= !s.charge && s.events.fire > firstFire;
    recharged ||= s.charge;
    if (s.events.ram > hits) secondImpactDamage = target.taken - beforeDamage;
  }
  assert(firedDuringFire, `${side} 混合武装游走期间没有实际开火`);
  assert(recharged && s.events.ram > firstHits && secondImpactDamage > 0, `${side} 混合武装火力段结束后没有再次造成撞击伤害：${JSON.stringify({ t: B.t, done: B.done, charge: s.charge, moveT: s.moveT, dir: s.dir, ram: s.events.ram, fire: s.events.fire, x: s.x, targetX: target.x, contact: B.contact, targetDead: target.dead, secondImpactDamage })}`);
  return { firstHits, totalHits: s.events.ram, shots: s.events.fire - firstFire, secondImpactDamage };
}

/** 最后一门远程武器真实损毁后，剩余近战件切换为短撤步循环。 */
function losesGun(rt, side) {
  const B = scene(rt, side, true), s = B[side];
  assert(s.weapons.some(w => w.cell.id === 'mg_s'), `${side} 混合武装夹具缺少机枪`);
  s.charge = false; s.moveT = 3;
  rt.SA.Battle.debug.damage(side, 6, 8, 'body', 100000);
  assert.strictEqual(s.weapons.length, 0, `${side} 机枪损毁后仍被当作远程武器`);
  rt.api.step(1 / 60);
  assert.strictEqual(s.dir, side === 'p' ? -1 : 1, `${side} 失去机枪后未转为近战短撤步`);
  assert(s.moveT <= rt.SA.K.BATTLE.AI_CONTACT_MOVE_TIME, `${side} 失去机枪后沿用过长火力段`);
  return { dir: s.dir, moveT: s.moveT };
}

/** 游走仍按目标位置移动；失去近战的冲锋车改为主动进入近距炮战。 */
function otherStyles(rt) {
  const B = scene(rt, 'e');
  B.e.style = 'wander'; B.e.moveT = 1; B.e.charge = false; B.e.goalX = B.e.x;
  rt.api.step(1 / 60);
  assert.strictEqual(B.e.dir, 0, 'wander 未保持原有目标位置行为');
  const rush = scene(rt, 'e');
  rush.e.style = 'rush'; rush.e.rams = 0; rush.e.moveT = 1; rush.e.charge = false; rush.e.goalX = rush.e.x;
  rt.api.step(1 / 60);
  assert.strictEqual(rush.e.dir, -1, '失去近战后没有接近至近距炮战');
  assert.strictEqual(rush.e.charge, false, '失去近战后仍触发近战冲锋');
  return true;
}

/** 向四足决斗车实际发射高抛弹，检查反应结束后，普通走位不会覆盖已决定的横移。 */
function duelistDodge({ SA }) {
  const st = SA.Camp.stage(5, 2), debug = SA.Battle.debug;
  SA.S.d.vehicle = SA.Camp.stage(1, 2).vehicle;
  const B = debug.startSeeded({ mode: 'friendly', enemyVehicle: st.vehicle, terrain: st.terrain, boss: st.boss,
    style: st.style, tactic: st.challenge.tactic, aim: st.aim, statMultipliers: st.statMultipliers }, 42);
  B.headless = true;
  B.keys.fire = true;
  let target, frames = 0;
  SA.V.each(B.e.v, (cell, r, c, layer) => { if (SA.isCockpit(cell.id)) target = [r, c, layer]; });
  for (let i = 0; i < 360 && !B.ending && !B.done; i++) {
    const [x, y] = debug.cellCenter('e', ...target);
    B.aimScreen = [(x - B.cam.x) * B.cam.z, (y - B.cam.y) * B.cam.z];
    debug.step(1 / 60);
    if (B.t < B.e.evadeUntil && B.e.evadeDir) {
      assert.strictEqual(B.e.dir, B.e.evadeDir, '四足车已选定的规避方向被普通走位覆盖');
      frames++;
    }
  }
  assert(B.p.events.fire && frames > 10, '高抛弹未触发持续横移');
  return frames;
}

/** 花园第二场穿过泥地时，站住不动应吃到第一撞，及时退让能多出一轮开火时间。 */
function prunerRush({ SA, api }) {
  const impact = (reverseSeconds, limit = 10) => {
    SA.S.d.vehicle = SA.Side.vehicle(SA.Side.find('garden.1').ep);
    const opts = SA.Side.battleOpts(SA.Side.find('garden.2'));
    const b = SA.Battle.debug.startSeeded(opts, 904132);
    b.headless = true;
    // 两枚撞角同时在车上，只有履带前的首胜实物带板簧。
    const rams = [];
    SA.V.each(b.e.v, cell => {
      if (cell.id === 'spike') rams.push([cell.unique, SA.mod(cell).knock]);
    });
    assert.deepStrictEqual(rams, [[undefined, 1], ['trophy:garden.2', 1.8]]);
    for (let i = 0; i < limit * 60 && !b.e.events.ram; i++) {
      b.keys.left = i < reverseSeconds * 60;
      api.step(1 / 60);
      if (!reverseSeconds && !b.contact) assert(!b.e.events.stepBack, '修枝机第一轮冲锋还没碰到目标就收车');
    }
    assert(b.e.events.ram && b.e.events.windup && b.e.events.rushIn, '修枝机没有完成蓄势、冲锋和碰撞');
    return { t: b.t, corners: b.p.events.corner || 0 };
  };
  // 方形赛场长按倒车会转边。先在同一条直道比较退让，再单独验证转边后还能追上。
  const stopped = impact(0).t, back = impact(3), retreat = back.t;
  assert.equal(back.corners, 0);
  assert(stopped > 4 && stopped < 6 && retreat > stopped + 1.8, '修枝机没有给出有效的退让窗口');
  // 持续倒车时轻四足在直道上比追车快。分别检查一弯后的原 18 秒追击窗口、
  // 按满 18 秒转过两弯后松键的实际追上时间，避免把松键帧当作追击截止帧。
  const turn = impact(9, 18), sustained = impact(18, 24);
  assert(turn.corners > 0 && turn.t > retreat, '持续倒车未能转边拉开距离');
  assert(sustained.corners >= 2 && sustained.t > turn.t, '连续两弯未拉开车距或停止后失去追击');
  return { stopped, retreat, turn, sustained };
}

/** 双方都没了炮和撞角但还有动力，留一次车身冲撞的时间，再按实际比分决出胜负。 */
function noAttackDraw(rt) {
  const disarm = () => {
    // 玩家有车体耐久加成，首领另有强化。用普通镜像车补齐相同倍率，拉开出生点以隔离碰撞扣血。
    const v = car(rt.SA);
    const B = rt.SA.Battle.startState({ mode: 'friendly', sandboxVehicle: v, enemyVehicle: v, terrain: 'flat',
      hpMul: 1 + rt.SA.V.buildBonuses(v).allHp, frontGap: 1200 });
    B.headless = true;
    assert.equal(B.p.startHp, B.e.startHp);
    for (const side of ['p', 'e']) rt.SA.Battle.debug.damage(side, 8, 14, 'body', 100000);
    return B;
  };
  const B = disarm();
  for (let i = 0; i < 180; i++) rt.api.step(1 / 60);
  assert(!B.done && !B.ending && !B.timeout, '仍能驾驶时未留出最后冲撞的时间');
  assert(Math.abs(rt.api.clockRemaining() - 5) < 1e-6, '失去武器三秒后，计时鼓应只剩五秒冲撞时间');
  for (let i = 0; i < 320 && !B.timeout; i++) rt.api.step(1 / 60);
  assert(B.draw && B.timeout.p === B.timeout.e && B.t >= 8 && B.t < 8.1, '双方无伤且车况对等时应在最后冲撞窗口结束后判平');
  assert.equal(rt.api.clockRemaining(), 0, '提前裁决后钟面应停在零');
  const late = disarm();
  late.t = rt.SA.K.BATTLE_TIME - 2;
  rt.api.step(1 / 60);
  assert.equal(Math.ceil(rt.api.clockRemaining()), 2, '最后一撞不能延长原来的比赛时间');
  for (let i = 0; i < 121 && !late.timeout; i++) rt.api.step(1 / 60);
  assert(late.timeout && rt.api.clockRemaining() === 0);
  return { t: B.t, hold: 8 };
}

/** 同款合法车入场后再打掉锅炉。保留实际重量、传动和蓄压，不直接覆盖车速或武器状态。 */
function tailScene(rt, kind) {
  const { SA } = rt;
  const cells = [[10, 4, 'track'], [10, 6, 'track'], [10, 8, 'track'], [8, 4, 'boiler_s'],
    [9, 5, 'helmet'], [8, 5, 'plate'], [8, 6, 'pressure_tank'], [8, 7, 'armor'], [8, 8, 'tank_tall']];
  if (kind === 'mg_s') cells.push([8, 9, kind]);
  else cells.push([8, 9, 'armor'], [10, 10, kind]);
  if (kind === 'piston') cells.push([6, 6, 'armor_heavy'], [6, 4, 'boiler_s']);
  const v = SA.V.fromCells('尾局检查车', cells.map(([r, c, id]) => [0, r, c, id, 1, 0]));
  // 同车同耐久，不引入玩家装甲强化或敌方首领倍率，保证失去同一件后分数仍完全一致。
  v.hullId = 'flatbed';
  assert(SA.V.stats(v).canDeploy, '尾局检查车不能正常参赛');
  SA.S.d.vehicle = v;
  const B = SA.Battle.debug.startSeeded({ mode: 'friendly', terrain: 'flat', enemyVehicle: v, style: 'rush' }, 90021);
  assert.equal(B.p.startHp, B.e.startHp);
  B.headless = true;
  for (const side of ['p', 'e']) {
    if (kind !== 'piston') B[side].store = 500;
    // 开战会对齐车头，按对齐后的真实格子命中锅炉。
    SA.V.each(B[side].v, (cell, r, c, layer) => {
      if (cell.id === 'boiler_s' && r === (kind === 'piston' ? 6 : 8)) SA.Battle.debug.damage(side, r, c, layer, 100000);
    });
  }
  return B;
}

/** 两边都只剩撞锤。远处缺能瘫痪要快判平，贴着对手仍能出锤时不能抢判。 */
function stalledRams(rt) {
  const B = tailScene(rt, 'piston');
  rt.api.step(1 / 60);
  for (const s of [B.p, B.e]) assert(s.supply > s.equip && !s.speedMul && s.rams, '未复现动力过载停驶');
  assert.equal(rt.api.clockRemaining(), rt.SA.K.BATTLE.DRAW_HOLD_TIME - B.drawT, '双方停驶应按短等待计时');
  rt.SA.Battle.debug.step(2);
  assert(B.draw && B.timeout.p === B.timeout.e && B.t < 2.1, '双方都开不动的撞锤车没有及时裁决');
  const near = tailScene(rt, 'piston');
  const { r, c } = near.p.pistons[0];
  const shift = rt.api.modBox(near.p, r, c, 'piston').x1 - rt.api.modBox(near.e, r, c, 'piston').x0;
  near.e.x += shift; near.e.pivX += shift;
  // 让撞锤回程跨过快判时间，再确认实际打出了第一锤。
  near.p.punchT[`${r},${c}`] = near.e.punchT[`${r},${c}`] = 2;
  rt.SA.Battle.debug.step(2.2);
  assert(!near.draw && near.p.dealt + near.e.dealt > 0, '贴身撞锤尚能出击却提前判平');
  return { drawTime: B.t, damage: near.p.dealt + near.e.dealt };
}

/** 锅炉全毁后，已有蓄汽仍可供炮或驱动。耗尽后才开始计算双方彻底失能的时间。 */
function reserve(rt) {
  for (const kind of ['bucket', 'mg_s']) {
    const B = tailScene(rt, kind);
    B.keys.right = true;
    rt.SA.Battle.debug.step(2);
    for (const s of [B.p, B.e]) assert(!s.supply && s.store > 0 && s.store < 500, '未使用蓄压罐释放的动力');
    assert(!B.draw && !B.ending, '双方还有蓄汽就判平');
    if (kind === 'mg_s') assert(B.e.events.fire > 0, '蓄汽未能驱动火炮');
    else assert(B.p.vx > 0 && B.e.vx < 0, '蓄汽未能驱动冲锋');
    B.p.store = B.e.store = 0;
    rt.SA.Battle.debug.step(4);
    assert(B.timeout && B.t < 6.1, '蓄汽耗尽后没有及时裁决');
    if (kind === 'bucket') assert(B.draw && B.timeout.p === B.timeout.e);
    else assert(B.p.dead && B.timeout.e > B.timeout.p, '机枪造成的实伤应当计入提前裁决');
  }
  return true;
}

/** 两车失炮时，最后一发还在空中的高抛弹必须先落地和结算伤害，再开始计平手时间。 */
function lastShot(rt) {
  const { SA, api } = rt;
  const cells = [[10, 3, 'track'], [10, 5, 'track'], [10, 7, 'track'], [10, 9, 'track'], [8, 3, 'boiler'],
    [8, 5, 'plate'], [9, 5, 'helmet'], [8, 6, 'tank_tall'], [8, 7, 'mortar'], [8, 9, 'armor_heavy']];
  const v = SA.V.fromCells('末发检查车', cells.map(([r, c, id]) => [0, r, c, id, 1, 0]));
  assert(SA.V.stats(v).canDeploy, '末发检查车不能正常参赛');
  SA.S.d.vehicle = v;
  const B = SA.Battle.debug.startSeeded({ mode: 'friendly', terrain: 'flat', enemyVehicle: v, boss: true, style: 'sniper' }, 5589);
  B.headless = true;
  for (let i = 0; i < 300 && !B.shots.length; i++) api.step(1 / 60);
  assert.strictEqual(B.shots.length, 1, '未发出高抛弹');
  for (const side of ['p', 'e']) {
    const { r, c } = B[side].weapons[0];
    SA.Battle.debug.damage(side, r, c, 'body', 100000);
  }
  SA.Battle.debug.step(SA.K.BATTLE.DRAW_HOLD_TIME + 0.1);
  assert(B.shots.length && !B.draw && !B.drawT, '高抛弹还在飞行就开始判平');
  assert.equal(api.clockRemaining(), SA.K.BATTLE_TIME - B.t, '在途炮弹尚未落地就开始提前倒数');
  SA.Battle.debug.step(12);
  assert(B.e.dealt > 0 && B.timeout.e > B.timeout.p && B.p.dead, '在途末发应先计实伤再按比分判胜');
  return B.e.dealt;
}

/** 水炮暂熄锅炉的时间比快判窗口长。存活的机枪要等到复燃后继续开火。 */
function relight(rt) {
  const B = scene(rt, 'e', true);
  // 让机枪与驾驶舱的实际距离落在硬射程内，隔离复燃前后的供汽变化。
  B.e.x -= 260; B.e.pivX -= 260;
  for (const side of ['p', 'e']) {
    B[side].v.body[8][4].quench = rt.SA.mod('water_cannon', 4).quenchTime;
    rt.SA.Battle.debug.damage(side, 8, 14, 'body', 100000);
  }
  rt.SA.Battle.debug.step(rt.SA.K.BATTLE.DRAW_HOLD_TIME + 0.1);
  assert(!B.e.supply && B.e.cold.length && !B.draw && !B.ending, '锅炉只是暂熄却提前结束');
  rt.SA.Battle.debug.step(3);
  assert(B.e.supply && !B.e.cold.length && B.e.events.fire, '复燃后未能继续射击');
  return B.e.events.fire;
}

function run() {
  const rt = runtime();
  for (const side of ['p', 'e']) {
    pairedRetreat(rt, side);
    pairedRetreat(rt, side, 0.5);
    pairedRetreat(rt, side, 0, true);
    pairedCharge(rt, side, false);
    pairedCharge(rt, side, true);
    nearRetreat(rt, side);
  }
  for (const edge of ['left', 'right']) delayedRush(rt, edge);
  scriptedRetreat(rt);
  return { left: { approach: approach(rt, 'p'), repeat: repeat(rt, 'p'), mixed: mixed(rt, 'p'), losesGun: losesGun(rt, 'p') }, right: { approach: approach(rt, 'e'), repeat: repeat(rt, 'e'), mixed: mixed(rt, 'e'), losesGun: losesGun(rt, 'e') }, otherStyles: otherStyles(rt), noAttackDraw: noAttackDraw(rt), stalledRams: stalledRams(rt), reserve: reserve(rt), lastShot: lastShot(rt), relight: relight(rt), duelistDodge: duelistDodge(rt), prunerRush: prunerRush(rt) };
}

module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
