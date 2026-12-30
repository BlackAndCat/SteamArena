/* 战斗修复专项：真实选炮、喷射射程与自由驾驶缆绳受力；--baseline 在 VM 中重放 Git 基线。 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');
const { loadGame } = require('./evolve');
const evolve = require('./evolve');

/** 仅测试 VM 开放驾驶/受力入口，不增加正式游戏调试接口。 */
function runtime() {
  const { SA, context } = loadGame();
  let api;
  SA.BattleView = { create(value) { api = value; return null; } };
  let source = process.argv.includes('--baseline') ? execFileSync('git', ['show', 'HEAD:js/battle.js'], { encoding: 'utf8' }) : fs.readFileSync(path.join(__dirname, '../js/battle.js'), 'utf8');
  source = source.replace('  // 弹开概率：', '  window.__forces = { drive, overloadTether, ai };\n  // 弹开概率：');
  const originalRandom = Math.random;
  try { Math.random = () => 0.5; vm.runInContext(source, context); }
  finally { Math.random = originalRandom; }
  SA.go = () => {}; SA.S.reset();
  return { SA, api, forces: context.__forces };
}

/** 相同底座保证动力与长战温度不掩盖武器选择，顶部遮挡由正式布局规则判定。 */
function car(SA, weapons = ['mg_s']) {
  const v = SA.V.create('战斗修复检查');
  for (let c = 0; c <= 12; c += 2) v.body[10][c] = SA.newCell('track', 6);
  v.body[8][0] = SA.newCell('boiler', 6);
  v.body[7][2] = SA.newCell('helmet', 6);
  // 空罐只剩低压射程，110 像素已在其范围外。给蒸汽喷射夹具装上真实水箱。
  if (weapons.includes('steamjet')) v.body[8][10] = SA.newCell('water', 3);
  const spots = [[7, 4], [6, 8], [7, 12]];
  weapons.forEach((id, i) => { const [r, c] = id === 'steamjet' || id === 'flamer' ? [7, 12] : spots[i]; v.body[r][c] = SA.newCell(id, id === 'steamjet' ? 3 : 6); });
  return v;
}
function scene(rt, v) {
  const { SA } = rt;
  SA.S.d.vehicle = v;
  const enemyVehicle = car(SA); enemyVehicle.body[7][12] = enemyVehicle.body[7][4]; enemyVehicle.body[7][4] = null;
  const B = SA.Battle.startState({ mode: 'friendly', enemyVehicle, terrain: 'flat', boss: true });
  B.headless = true; B.p.isAI = true; B.p.style = 'sniper';
  B.e.aiProfile = { heatHoldHigh: -1, heatHoldLow: -2 }; B.e.speed = 0;
  return B;
}

/** 顶板遮挡时停炮，顶板被击毁后恢复备选。AI 可按距离和射角自行选炮。 */
function selection(rt) {
  const { SA, api } = rt, v = car(SA, ['mortar_s', 'mg_s']);
  v.body[5][4] = SA.newCell('armor', 6);
  const B = scene(rt, v);
  SA.V.each(B.e.v, cell => { cell.hp *= 1e6; }); B.e.startHp *= 1e6;
  assert(B.p.weapons.some(w => w.cell.id === 'mortar_s' && w.blocked), '高抛炮没有识别正上方顶板');
  SA.Battle.debug.damage('p', 5, 4 + B.pShift, 'body', 100000);
  assert(B.p.weapons.some(w => w.cell.id === 'mortar_s' && !w.blocked), '顶板被毁后高抛炮没有恢复射界');
  for (let i = 0; i < 600 && !B.p.dead && !B.e.dead; i++) api.step(1 / 60);
  const shots = B.p.effects.mortar_s?.fire || 0;
  assert(shots > 1, '顶板被毁后高抛炮未持续射击');
  // 另起同底座的机枪对照，防止高抛炮独自开火掩盖机枪选组或连射故障。
  const gun = scene(rt, car(SA));
  for (let i = 0; i < 300 && !gun.ending; i++) api.step(1 / 60);
  assert(gun.p.sel === 'mg_s' && gun.p.effects.mg_s?.fire > 1, '机枪未被选中或没有连续射击');
  return { selected: B.p.sel, shots, machineGun: gun.p.effects.mg_s.fire, seconds: B.t };
}

/** 真实炮口距离远时不喷射，混合武装用余炮；只有喷射器时迫近并在近处恢复开火。 */
function jets(rt) {
  const { SA, api } = rt;
  const result = [];
  for (const id of ['steamjet', 'flamer']) {
    let B = scene(rt, car(SA, [id, 'mg_s']));
    B.p.style = 'wander'; B.p.sel = id; B.p.lastSel = id; B.p.retarget = 10;
    const enemy = B.e.weapons[0], jet = B.p.weapons.find(w => w.cell.id === id);
    const pt = api.modCenter(B.e, 'body', enemy.r, enemy.c), a = api.aimAngle(B.p, jet, ...pt), mouth = api.muzzle(B.p, jet, a.a);
    assert(Math.hypot(pt[0] - mouth[0], pt[1] - mouth[1]) > jet.m.range, '远距喷射夹具未超过真实射程');
    api.step(1);
    assert.strictEqual(B.p.effects[id]?.fire || 0, 0, '远处喷射浪费弹药');
    assert.strictEqual(B.p.sel, 'mg_s', '远处没有切换可用余炮');
    B = scene(rt, car(SA, [id])); B.p.style = 'kite';
    api.step(1 / 60);
    assert.strictEqual(B.p.dir, 1, '仅有喷射器却没有迫近');
    assert.strictEqual(B.p.events.fire, 0, '仅有喷射器在远距空喷');
    const target = B.e.weapons[0], gun = B.p.weapons[0];
    const gp = api.muzzle(B.p, gun, 0), ep = api.modCenter(B.e, 'body', target.r, target.c);
    const shift = gp[0] + 110 - ep[0]; B.e.x += shift; B.e.pivX += shift;
    B.p.target = { layer: 'body', r: target.r, c: target.c }; B.p.retarget = 0;
    B.p.speed = 0; B.p.style = 'sniper';
    for (let i = 0; i < 90 && !B.p.events.fire; i++) api.step(1 / 60);
    assert(B.p.events.fire > 0, '喷射器进入真实近距后没有恢复开火');
    result.push({ id, nearShots: B.p.events.fire });
  }
  return result;
}

/** 喷射车过热后应退开火线，不应把整个散热过程都花在倒车，远离双方武器的有效距离。 */
function pursuit(rt) {
  const { SA, api } = rt;
  const stage = evolve.stageFor(SA, 2, 0);
  SA.S.d.vehicle = SA.S.starterVehicle();
  const B = SA.Battle.debug.startSeeded({ mode: 'campaign', stageKey: '2,0', enemyVehicle: stage.vehicle,
    aim: stage.aim, style: stage.style, terrain: stage.terrain, boss: stage.boss, tactic: stage.challenge.tactic,
    statMultipliers: stage.statMultipliers }, 332091);
  B.headless = true;
  for (let i = 0; i < 15 * 60 && !B.e.events.jetClose; i++) api.step(1 / 60);
  assert(B.e.events.jetClose && !B.ending, '烟囱未能先进入喷射距离');
  // 先故意使用较低的复火线，确保本次长停火足以观察完整的后退和制动。
  B.e.aiProfile = { heatHoldLow: 45 };
  B.e.heat = B.e.heatMax * 0.76;
  api.step(1 / 60);
  assert(B.e.hold && B.e.dir > 0, '过热时未主动脱离近战');
  const start = B.e.x;
  SA.Battle.debug.step(6);
  // 出生点距车头 400 像素，双倍喷射射程已达 430。按实际车头间距及制动余量检查停车，不把出生点当作边界。
  const range = B.e.weapons.find(w => w.cell.id === 'steamjet').m.range;
  const gap = api.frontEdge(B.e) - api.frontEdge(B.p);
  assert(B.e.hold && !B.e.dir && B.e.x > start && !B.e.vx && gap >= 2 * range && gap < 2 * range + 2 * SA.K.CELL,
    '烟囱未在退出喷射距离后及时刹停');
  const distance = B.e.x - start;
  // 撤销专用温控，自然降到正常喷射车下一轮可以出击的温度。
  B.e.aiProfile = null;
  B.e.heatResumeAt = 0;
  api.step(1 / 60);
  assert(!B.e.hold && B.e.dir < 0, '有水且已充分降温，喷射车仍在长时间等待');
  const fired = B.e.events.fire;
  SA.Battle.debug.step(5);
  assert(B.e.events.fire > fired, '回冲时没有恢复开火');
  return { distance, shots: B.e.events.fire - fired };
}

/** 约束两端位置模拟绳索拉住；自由驾驶仍走正式动力和加速度，不能把静止当作无拉力。 */
function tension(rt) {
  const { SA, api, forces } = rt;
  const samples = [];
  for (const mode of ['shared', 'closing', 'faster', 'opposed']) {
    const B = scene(rt, car(SA, ['harpoon'])), s = B.p, o = B.e;
    o.x -= 180; o.pivX -= 180;
    const gun = s.weapons[0], victim = o.weapons[0];
    s.isAI = false;
    s.tether = { layer: 'body', r: victim.r, c: victim.c, cell: gun.cell, target: o, time: 100, breakThreshold: 100 };
    gun.cell.mt = 1;
    o.mass = s.mass;
    for (const q of [s, o]) {
      q.speed = 60; q.speedMul = 1; q.accelK = q.brakeK = 1; q.power = 1; q.driveKw = 10; q.driveAvailableKw = 500; q.statMultipliers.speed = 1;
      q.spool = 0; q.water = 0; q.heat = 0; q.appliedTetherVx = 0;
    }
    s.dir = mode === 'opposed' ? -1 : 1; o.dir = 1;
    if (mode === 'faster') o.speed = 90;
    const positions = [s.x, o.x];
    for (let i = 0; i < 120; i++) {
      s.x = positions[0]; o.x = positions[1];
      s.vx = mode === 'opposed' ? 0 : mode === 'closing' ? 50 : 30; o.vx = mode === 'opposed' ? 0 : mode === 'faster' ? 50 : 30;
      s.appliedTetherVx = o.appliedTetherVx = 0;
      // 历史收绳分量也不能把同向同速的共同平移误判为自由分離。
      if (mode === 'shared') { s.tetherPullVx = s.appliedTetherVx = 20; o.tetherPullVx = o.appliedTetherVx = -20; }
      s.spoolDir = s.dir; o.spoolDir = o.dir;
      forces.drive(s, 1 / 60); forces.drive(o, 1 / 60);
      // 相背驾驶受缆约束：实际速度为零，仍保留主动向两侧驾驶产生的自由分离趋势。
      if (mode === 'opposed') s.vx = o.vx = 0;
      forces.overloadTether(s, o, 1 / 60);
    }
    const hazard = s.tether.overload || 0;
    if (mode === 'shared' || mode === 'closing') assert.strictEqual(hazard, 0, `${mode} 无真实牵拉却累计断绳危险`);
    else assert(hazard > 0, `${mode} 真实受拉未累计危险`);
    samples.push({ mode, hazard });
  }
  return samples;
}

/** 正式烟囱车长战复现热恢复渐近死锁；只增耐久以免伤亡中断热状态观察。 */
function heat(rt) {
  const { SA, api, forces } = rt, stage = evolve.stageFor(SA, 2, 0);
  const oldTime = SA.K.BATTLE_TIME;
  SA.K.BATTLE_TIME = 181;
  try {
    SA.S.d.vehicle = car(SA, []);
    const B = SA.Battle.startState({ mode: 'friendly', enemyVehicle: stage.vehicle, terrain: 'flat', boss: true, style: 'wander' });
    B.headless = true;
    for (const q of [B.p, B.e]) { SA.V.each(q.v, cell => { cell.hp *= 1e8; }); q.startHp *= 1e8; }
    let firstHold = null, fireAtHold = 0, recovered = false, maxResumeLow = 0;
    for (let i = 0; i < 180 * 60 && !B.done; i++) {
      api.step(1 / 60);
      if (B.e.hold && firstHold == null) { firstHold = B.t; fireAtHold = B.e.events.fire; }
      if (firstHold != null && B.e.events.fire > fireAtHold) recovered = true;
      if (B.e.heatResumeLow != null) { maxResumeLow = Math.max(maxResumeLow, B.e.heatResumeLow); assert(B.e.heatResumeLow < SA.K.BATTLE.AI_HEAT_HIGH, '有效恢复线没有低于停火线'); }
    }
    assert(firstHold != null, '烟囱夹具没有进入热保持');
    assert(recovered, `烟囱进入保持后直到 ${B.t.toFixed(1)} 秒仍未恢复射击，热比=${B.e.heat / B.e.heatMax}`);
    const resumeLow = B.e.heatResumeLow, water = B.e.water, shots = B.shots.length;
    // 足够强的散热可以到达旧恢复线；变化水量与热输入后必须重算，试算不得消耗真实水。
    B.e.hold = true; B.e.heat = B.e.heatMax * 0.6; B.e.heatResumeAt = 0;
    B.e.thermalIdleInput = { ...B.e.thermalIdleInput, heatKw: 0, shaftKw: 0, dryCool: 1000 };
    forces.ai(B.e, B.p, 1 / 60);
    assert.strictEqual(B.e.heatResumeLow, SA.K.BATTLE.AI_HEAT_LOW, '原恢复线可达时被无故改动');
    assert.strictEqual(B.e.water, water, '恢复门限试算扣了真实水');
    assert.strictEqual(B.shots.length, shots, '恢复门限试算产生炮弹');
    B.e.water = 0; B.e.thermalIdleInput = { ...B.e.thermalIdleInput, heatKw: 155, dryCool: 0 }; B.e.heatResumeAt = 0;
    forces.ai(B.e, B.p, 1 / 60);
    assert(B.e.hold && B.e.heatResumeLow === SA.K.BATTLE.AI_HEAT_LOW, '停炉时错误套用了缺水复火线');
    // 轴功率为零时热循环不会计入锅炉余热。恢复供汽后再验证停火仍升温的情况。
    B.e.thermalIdleInput.shaftKw = 100; B.e.heatResumeAt = 0;
    const high = SA.K.BATTLE.AI_HEAT_HIGH * B.e.heatMax;
    assert(SA.Phys.thermalStep(high, 0, 1 / 60, B.e.thermalIdleInput).heat > high, '缺水夹具没有持续升温');
    forces.ai(B.e, B.p, 1 / 60);
    assert(B.e.hold && B.e.heatResumeLow === SA.K.BATTLE.AI_HEAT_LOW, '缺水后平衡高于停火线却强行恢复射击');
    return { firstHold, fireAtHold, totalFire: B.e.events.fire, seconds: B.t, resumeLow, maxResumeLow, recovered };
  } finally { SA.K.BATTLE_TIME = oldTime; }
}
/** 码头齐射失去机枪和小锅炉后还剩可用火炮。水尽但仍可降温时，不能把半场耗在等恢复线上。 */
function drySalvo(rt) {
  const { SA, api } = rt, stage = evolve.stageFor(SA, 1, 6);
  SA.S.d.vehicle = SA.S.starterVehicle();
  const B = SA.Battle.debug.startSeeded({ mode: 'campaign', stageKey: '1,6', enemyVehicle: stage.vehicle,
    aim: stage.aim, style: stage.style, terrain: stage.terrain, boss: stage.boss, tactic: stage.challenge.tactic,
    statMultipliers: stage.statMultipliers }, 183946);
  B.headless = true;
  SA.V.each(B.e.v, (cell, r, c, layer) => {
    if (cell.id === 'mg2' || cell.id === 'boiler_s') SA.Battle.debug.damage('e', r, c, layer, 100000);
  });
  const high = SA.K.BATTLE.AI_HEAT_HIGH;
  B.e.water = 0;
  B.e.heat = B.e.heatMax * (high + 0.001);
  api.step(1 / 60);
  assert(B.e.hold && B.e.weapons.some(w => !w.blocked), '缺水夹具未以可用火炮进入停火状态');
  for (let i = 0; i < 12 * 60 && !B.e.events.fire; i++) api.step(1 / 60);
  assert(B.e.events.fire, '码头齐射缺水后仍能降温，却连续十二秒没有复火');
  assert(B.e.heatResumeLow < high && B.e.water === 0, '缺水复火绕过了停火线或补了冷却水');
  const firstFire = B.t, resumeLow = B.e.heatResumeLow;
  // 此车自然散热的平衡点约为 51%。单独设置可达的 60% 复火线，缺水时也应按它执行。
  B.e.aiProfile = { heatHoldHigh: 75, heatHoldLow: 60 };
  B.e.heat = B.e.heatMax * 0.76; B.e.heatResumeAt = 0;
  api.step(1 / 60);
  assert(B.e.hold && B.e.heatResumeLow === 0.6, '缺水恢复策略覆盖了专用温控');
  return { firstFire, resumeLow };
}

/** 鱼叉车只剩低位喷口时，碰上长底盘仍须拉开距离再次冲击，不能在边界一直顶住。 */
function hookBreak(rt) {
  const { SA, api } = rt, stage = evolve.stageFor(SA, 2, 5);
  const v = SA.V.create('长底盘四足');
  for (const [r, c, id] of [[8, 3, 'boiler'], [8, 5, 'plate'], [8, 6, 'water'], [9, 5, 'helmet'],
    [10, 3, 'quad'], [10, 7, 'quad'], [10, 11, 'quad']]) v.body[r][c] = SA.newCell(id, 3);
  SA.S.d.vehicle = v;
  const enemyVehicle = SA.V.clone(stage.vehicle);
  // 鱼叉和两门高位喷火器已拆，余下的喷口压不到凸出的底盘，撞锤也够不到上层。
  SA.V.each(enemyVehicle, (cell, r, c, layer) => {
    if (cell.id === 'harpoon' || cell.id === 'flamer' && r < 7) enemyVehicle[layer][r][c] = null;
  });
  const B = SA.Battle.debug.startSeeded({ mode: 'campaign', stageKey: '2,5', enemyVehicle, terrain: stage.terrain,
    bounds: stage.chapter.bounds, style: stage.style, tactic: stage.challenge.tactic, boss: true,
    aim: stage.aim, statMultipliers: stage.statMultipliers }, 153248);
  B.headless = true;
  // 贴身错位时不能越过俯角开火。撤步中若后排进入射界，逐发核对开火时的真实瞄点与炮口距离。
  B.onEvent = (type, data) => {
    if (type !== 'fire' || data.p) return;
    const jet = B.e.weapons[0], target = B.e.target;
    const [x, y] = api.modCenter(B.p, target.layer, target.r, target.c);
    const pt = [x + B.e.err.x, y + B.e.err.y];
    const aim = api.aimAngle(B.e, jet, ...pt), mouth = api.muzzle(B.e, jet, aim.a);
    assert(!B.contact && aim.reach && !aim.over && !aim.behind
      && Math.hypot(pt[0] - mouth[0], pt[1] - mouth[1]) < jet.m.range, '错位接敌时喷口越过了真实射界');
  };
  for (let i = 0; i < 10 * 60 && !B.contact; i++) api.step(1 / 60);
  assert(B.contact && B.contactRowsE.every(r => r >= 10) && B.e.pistons.length, '未复现仅底盘接触的错位撞锤');
  assert.strictEqual(B.e.events.fire, 0, '错位接敌时喷口越过了真实射界');
  const first = B.e.dealt;
  let separated = false;
  for (let i = 0; i < 12 * 60 && !B.ending; i++) {
    api.step(1 / 60);
    if (!B.contact && B.e.dir > 0) separated = true;
    if (separated && B.contact && B.e.dealt > first) break;
  }
  assert(separated && B.contact && B.e.dealt > first, '失去鱼叉后顶住底盘，没有撤步再撞');
  // 回冲后若连最后的喷口也被拆，反击型驾驶员依然要继续接近，不能停在远处等失炮的玩家开火。
  const second = B.e.dealt, jet = B.e.weapons[0];
  SA.Battle.debug.damage('e', jet.r, jet.c, jet.layer, 100000);
  assert(!B.e.groups.length && B.e.pistons.length, '没有形成仅剩撞锤的局面');
  SA.Battle.debug.step(7);
  assert(B.e.tactic === 'charge' && !B.e.hookAim, '只剩撞锤时仍沿用鱼叉瞄准或收绳节拍');
  assert(B.e.dealt > second, '只剩撞锤时没有再次接敌');
  return { first, second, melee: B.e.dealt };
}

function run() {
  const rt = runtime(), only = process.argv.find(x => x.startsWith('--case='))?.slice(7);
  const tests = { selection, jets, pursuit, hookBreak, tension, heat, drySalvo }, out = {};
  for (const [name, test] of Object.entries(tests)) if (!only || only === name) out[name] = test(rt);
  return out;
}
module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
