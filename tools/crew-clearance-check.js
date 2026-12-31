/* 驾驶员逐门装填、前排装甲与炮顶共存的真实规则回归。 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');
const { loadGame } = require('./game-runtime');
function run() {
// 战斗脚本加载时捕获随机函数；测试可固定并列进度的抽签结果。
const nativeRandom = Math.random;
let forcedRandom = 0.99;
let game;
try {
  Math.random = () => forcedRandom == null ? nativeRandom() : forcedRandom;
  game = loadGame();
} finally { Math.random = nativeRandom; }
const { SA, context } = game;
if (process.argv.includes('--baseline')) {
  try {
    Math.random = () => forcedRandom == null ? nativeRandom() : forcedRandom;
    for (const file of ['vehicle', 'battle']) vm.runInContext(execFileSync('git', ['show', `HEAD:js/${file}.js`], { encoding: 'utf8' }), context);
  } finally { Math.random = nativeRandom; }
}
// 仅在测试 VM 中开放两个画面层局部函数，验证沙漏与组装填条读到的同一状态。
const viewSource = fs.readFileSync(path.join(__dirname, '../js/battle-view.js'), 'utf8');
const testViewSource = viewSource.replace(/function createBattleView\(api\)\s*\{/, '$&\n  Object.assign(api, { reloadFrac, groupReload });');
assert.notStrictEqual(testViewSource, viewSource, '装填提示测试入口失效');
vm.runInContext(testViewSource, context);
const view = { constants: SA.Battle.constants };
SA.BattleView.create(view);

/** 用相同的供能底座构造不同驾驶员和武器数量，避免装填比较混入动力差异。 */
function vehicle(drivers, weapons) {
  const v = SA.V.create('驾驶员检查');
  for (let c = 0; c <= 12; c += 2) v.body[10][c] = SA.newCell('track', 6);
  v.body[8][0] = SA.newCell('boiler', 6);
  if (drivers === 4) v.body[8][2] = SA.newCell('cockpit', 6);
  else if (drivers === 2) v.body[7][2] = SA.newCell('cockpit_pair', 6);
  else v.body[7][2] = SA.newCell('helmet', 6);
  const spots = [[7, 4], [5, 6], [7, 8], [5, 10], [7, 12]];
  weapons.forEach((id, i) => { const [r, c] = spots[i]; v.body[r][c] = SA.newCell(id, 6); });
  return v;
}

/** 固定空炮计时器后推进真实战斗一帧，以实际供能折算每门炮的装填进度。 */
function rates(drivers, weapons, selected = null) {
  const v = vehicle(drivers, weapons);
  SA.go = () => {};
  SA.S.reset(); SA.S.d.vehicle = v;
  SA.Battle.startState({ mode: 'friendly', enemyVehicle: vehicle(1, []), terrain: 'flat', boss: true });
  const B = SA.Battle.debug.B;
  B.headless = true;
  assert(B.p.weapons.every(w => B.p.timers[w.key] === 0), '开场武器未满装');
  if (selected) B.p.sel = selected;
  B.p.weapons.forEach(w => { B.p.timers[w.key] = B.p.reloadTotals[w.key] = 10; });
  SA.Battle.debug.step(1 / 60);
  return { side: B.p, rates: B.p.weapons.map(w => ({ id: w.cell.id, rate: (10 - B.p.timers[w.key]) * 60 / B.p.power })) };
}
const near = (actual, expected) => assert(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);

near(rates(1, ['mortar_s']).rates[0].rate, 1);
const five = rates(1, Array(5).fill('mortar_s'));
five.rates.forEach((w, i) => near(w.rate, i === 0 ? 1 : 0));
rates(2, ['mortar_s', 'mortar_s', 'mortar_s']).rates.forEach((w, i) => near(w.rate, i < 2 ? 1 : 0));
rates(4, Array(5).fill('mortar_s')).rates.forEach((w, i) => near(w.rate, i < 4 ? 1 : 0));
near(rates(2, ['mortar_s']).rates[0].rate, 1.5);
near(rates(4, ['mortar_s']).rates[0].rate, 1.5);
rates(4, ['mortar_s', 'mortar_s']).rates.forEach(w => near(w.rate, 1.5));
const dual = rates(2, ['mortar_s', 'mg']);
near(dual.rates.find(w => w.id === 'mortar_s').rate, 1);
near(dual.rates.find(w => w.id === 'mg').rate, 1);
assert(dual.side.coGroups.includes('mg'));
const grouped = rates(2, ['mortar_s', 'mg', 'mg']);
near(grouped.rates.find(w => w.id === 'mortar_s').rate, 1);
grouped.rates.filter(w => w.id === 'mg').forEach((w, i) => near(w.rate, i === 0 ? 1 : 0));
const switched = rates(2, ['mortar_s', 'mg', 'mg'], 'mg');
near(switched.rates.find(w => w.id === 'mortar_s').rate, 1);
switched.rates.filter(w => w.id === 'mg').forEach((w, i) => near(w.rate, i === 0 ? 1 : 0));

// 只有一个副驾驶时，指定第三组、手控接管、让回和取消均不改原炮序。
{
  const s = rates(2, ['mortar_s', 'mg', 'cannon_s']).side;
  const [manual, usual, last] = s.groups;
  const before = JSON.stringify(s.v.weaponOrder);
  assert(!SA.Battle.assignGroup(manual) && !SA.Battle.assignGroup('missing'));
  assert(SA.Battle.assignGroup(last));
  SA.Battle.debug.step(1 / 60);
  assert.deepStrictEqual([...s.crewGroups], [last]);
  s.sel = last;
  SA.Battle.debug.step(1 / 60);
  assert.deepStrictEqual([...s.crewGroups], [manual]);
  s.sel = manual;
  SA.Battle.debug.step(1 / 60);
  assert.deepStrictEqual([...s.crewGroups], [last]);
  assert(SA.Battle.assignGroup(last));
  assert.deepStrictEqual([...s.crewGroups], [usual]);
  assert.strictEqual(JSON.stringify(s.v.weaponOrder), before);
  const solo = rates(1, ['mortar_s', 'mg']).side;
  assert(!SA.Battle.assignGroup('mg') && !solo.crewGroups.length);
}

// 跨武器及随机周期按已完成百分比挑选，不能只比较剩余秒数或出厂装填时间。
const prioritised = rates(1, ['mortar_s', 'mg', 'mortar_s']).side;
const [slow, quick, varied] = prioritised.weapons;
prioritised.timers[slow.key] = 4; prioritised.reloadTotals[slow.key] = 10;   // 60%
prioritised.timers[quick.key] = 1; prioritised.reloadTotals[quick.key] = 2; // 50%
prioritised.timers[varied.key] = 3; prioritised.reloadTotals[varied.key] = 20; // 85%，周期含随机倍率
assert(SA.Battle.reloadProgress(prioritised, varied) > SA.Battle.reloadProgress(prioritised, slow));
SA.Battle.debug.step(1 / 60);
assert(prioritised.timers[varied.key] < 3, '最高真实完成百分比未优先装填');
near(prioritised.timers[slow.key], 4);
near(prioritised.timers[quick.key], 1);
// 完成的武器不占驾驶员；并列时抽签，第二名驾驶员不会重复分配同一门。
prioritised.timers[varied.key] = 0;
SA.Battle.debug.step(1 / 60);
assert(prioritised.timers[slow.key] < 4 && prioritised.timers[quick.key] === 1);
const tied = rates(2, ['mortar_s', 'mortar_s', 'mortar_s']).side;
tied.weapons.forEach(w => { tied.timers[w.key] = tied.reloadTotals[w.key] = 10; });
forcedRandom = 0;
SA.Battle.debug.step(1 / 60);
near(tied.timers[tied.weapons[0].key], 10);
assert(tied.timers[tied.weapons[1].key] < 10 && tied.timers[tied.weapons[2].key] < 10, '并列抽签未选后排两门或重复占用');
forcedRandom = 0.99;
const hudSide = rates(1, ['mortar_s', 'mortar_s']).side;
hudSide.timers[hudSide.weapons[0].key] = 0;
hudSide.timers[hudSide.weapons[1].key] = 7;
near(view.groupReload(hudSide, 'mortar_s'), 1);
assert.strictEqual(view.reloadFrac(hudSide), null, '组内有满装炮时仍显示沙漏');
hudSide.weapons[0].blocked = true;
// 满装但被挡的炮仍保有存弹，不能掩盖同组里唯一可射炮的装填进度。
near(view.groupReload(hudSide, 'mortar_s'), 0.3);
near(view.reloadFrac(hudSide), 0.3);
near(hudSide.timers[hudSide.weapons[0].key], 0);
hudSide.timers[hudSide.weapons[0].key] = 5;
near(view.reloadFrac(hudSide), 0.3);
near(view.groupReload(hudSide, 'mortar_s'), 0.3);
hudSide.weapons[0].blocked = false;
near(view.reloadFrac(hudSide), 0.5);
near(view.groupReload(hudSide, 'mortar_s'), 0.5);

// 同组五门炮开场满装，手操首轮同时开火；之后只有占到驾驶员的空炮推进。
const volleyVehicle = vehicle(1, []);
for (let c = 4; c <= 12; c += 2) volleyVehicle.side[7][c] = SA.newCell('mg', 6);
SA.S.reset(); SA.S.d.vehicle = volleyVehicle;
SA.Battle.startState({ mode: 'friendly', enemyVehicle: vehicle(1, []), terrain: 'flat', boss: true });
const volley = SA.Battle.debug.B;
volley.headless = true;
volley.aim = [500, 200];
// 逐帧输入会重算 release，通过真人点按入口触发单次齐射。
volley.keys.tap = true;
SA.Battle.debug.step(1 / 60);
assert.strictEqual(volley.p.events.fire, 5, '首轮五门炮没有同时开火');
assert(volley.p.weapons.every(w => volley.p.reloadTotals[w.key] === volley.p.timers[w.key] && volley.p.timers[w.key] > 0), '齐射后未记录真实周期');
volley.keys.fire = false;
const beforeReload = volley.p.weapons.map(w => volley.p.timers[w.key]);
SA.Battle.debug.step(1 / 60);
volley.p.weapons.forEach((w, i) => assert(i === 0 ? volley.p.timers[w.key] < beforeReload[i] : volley.p.timers[w.key] === beforeReload[i]));
volley.p.timers[volley.p.weapons[0].key] = 0;
volley.keys.tap = true;
volley.aim = [500, 200];
SA.Battle.debug.step(1 / 60);
assert.strictEqual(volley.p.events.fire, 6, '先装好的单炮未独立开火');
assert.strictEqual(volley.p.reloadTotals[volley.p.weapons[0].key], volley.p.timers[volley.p.weapons[0].key], '重发炮未记录新周期');
assert.strictEqual(SA.V.crewPlan(volley.p.weapons, 0, volley.p.sel).loaders, 0);

// 轻型武器装上装弹机后不占用驾驶员，另一门同样能由唯一驾驶员继续装填。
const assisted = vehicle(1, ['mg_heavy', 'mg_heavy']);
assisted.side[7][4] = SA.newCell('autoloader', 6);
SA.S.reset(); SA.S.d.vehicle = assisted;
SA.Battle.startState({ mode: 'friendly', enemyVehicle: vehicle(1, []), terrain: 'flat', boss: true });
const assistState = SA.Battle.debug.B;
assistState.headless = true;
assert.strictEqual(assistState.p.weapons.filter(w => w.m.reload < SA.mod('mg_heavy', 6).reload).length, 1);
assert.strictEqual(assistState.p.weapons.filter(w => w.m.reload === SA.mod('mg_heavy', 6).reload).length, 1);
assistState.p.weapons.forEach(w => { assistState.p.timers[w.key] = 10; });
SA.Battle.debug.step(1 / 60);
near((10 - assistState.p.timers[assistState.p.weapons[0].key]) * 60 / assistState.p.power, 1);
near((10 - assistState.p.timers[assistState.p.weapons[1].key]) * 60 / assistState.p.power, 1);
const originalCrewPlan = SA.V.crewPlan;
try {
  SA.V.crewPlan = (...args) => ({ ...originalCrewPlan(...args), loaders: 0 });
  assistState.p.weapons.forEach(w => { assistState.p.timers[w.key] = 10; });
  SA.Battle.debug.step(1 / 60);
  assistState.p.weapons.forEach(w => near((10 - assistState.p.timers[w.key]) * 60 / assistState.p.power, w.autoloaded ? 1 : 0));
} finally { SA.V.crewPlan = originalCrewPlan; }

// 驾驶舱或武器在战斗中被毁后，下一帧必须重算人数与实体炮数。
const damaged = vehicle(2, ['mortar_s', 'mg', 'mg']);
damaged.body[5][2] = SA.newCell('cockpit_pair', 6);
SA.S.reset(); SA.S.d.vehicle = damaged;
SA.Battle.startState({ mode: 'friendly', enemyVehicle: vehicle(1, []), terrain: 'flat', boss: true });
let state = SA.Battle.debug.B;
state.headless = true;
function tickRates() {
  state.p.weapons.forEach(w => { state.p.timers[w.key] = 10; });
  SA.Battle.debug.step(1 / 60);
  return state.p.weapons.map(w => ({ id: w.cell.id, rate: (10 - state.p.timers[w.key]) * 60 / state.p.power }));
}
tickRates().map(w => w.rate).sort((a, b) => a - b).forEach((rate, i) => near(rate, i === 2 ? 1.5 : 1));
let lostCockpit;
SA.V.each(state.p.v, (cell, r, c, layer) => { if (layer === 'body' && cell.id === 'cockpit_pair' && r === 5) lostCockpit = { r, c }; });
assert(lostCockpit);
SA.Battle.debug.damage('p', lostCockpit.r, lostCockpit.c, 'body', 10000);
tickRates().forEach((w, i) => near(w.rate, i < 2 ? 1 : 0));
const lostWeapon = state.p.weapons.find(w => w.cell.id === 'mg');
SA.Battle.debug.damage('p', lostWeapon.r, lostWeapon.c, lostWeapon.layer, 10000);
near(tickRates()[0].rate, 1);
assert(!state.p.weapons.some(w => w.key === lostWeapon.key), '已毁武器仍占驾驶员装填名额');

const mixed = vehicle(2, ['mortar_s', 'mg']);
const auto = SA.Battle.simulate({ p: mixed, e: mixed, terrain: 'flat', seed: 7 });
assert(auto.effectStats.p.mortar_s.fire > 0 && auto.effectStats.p.mg.fire > 0, '异种武器没有同时开火');

// 纸面持续火力与产热按同一装填倍率计算；供能差异先除去 s.power 比较。
const one = SA.V.stats(vehicle(1, ['mortar_s']));
const two = SA.V.stats(vehicle(1, ['mortar_s', 'mortar_s']));
const four = SA.V.stats(vehicle(4, ['mortar_s']));
near(two.salvoDps / two.power, one.salvoDps / one.power);
near(two.heatDps / two.power, one.heatDps / one.power);
near(four.salvoDps / four.power, 1.5 * one.salvoDps / one.power);
near(four.heatDps / four.power, 1.5 * one.heatDps / one.power);
for (const s of [one, two, four]) near(s.heatGen - s.boilerHeat, s.heatDps);
const mixStats = SA.V.stats(mixed);
// 车间预报按能开火的型号分组。同型多门共用手操组，驾驶员决定能同时接管的组数。
const groupCounts = v => {
  const s = SA.V.stats(v);
  return [s.drivers, s.crewedGroups, s.gunGroups];
};
assert.deepStrictEqual(groupCounts(vehicle(1, ['mortar_s', 'mg'])), [1, 1, 2]);
assert.deepStrictEqual(groupCounts(mixed), [2, 1, 2]);
assert.deepStrictEqual(groupCounts(vehicle(4, ['mortar_s', 'mortar_s'])), [4, 1, 1]);
const sideGun = vehicle(2, ['mortar_s', 'armor_heavy', 'piston']);
const sideCannon = SA.newCell('side_cannon', 3);
assert(SA.V.canPut(sideGun, 'side_cannon', 5, 6, sideCannon).fit, '侧炮没有合法的装甲挂点');
sideGun.side[5][6] = sideCannon;
assert.deepStrictEqual(groupCounts(sideGun), [2, 1, 2], '侧炮应独立成组，撞锤不分配驾驶员');
sideGun.side[5][6].hp = 0;
assert.deepStrictEqual(groupCounts(sideGun), [2, 1, 1], '损毁的侧炮仍占用炮组');
const mortar = SA.mod('mortar_s', 6), mg = SA.mod('mg', 6);
near(mixStats.salvoDps / mixStats.power, mortar.dmg / mortar.reload + mg.dmg / mg.reload);
near(mixStats.heatDps / mixStats.power, mortar.heat / mortar.reload + mg.heat / mg.reload);
near(mixStats.heatGen - mixStats.boilerHeat, mixStats.heatDps);

// 挡板和武器按任意顺序安装、搬动都只检查占格与承托，不再要求清空整列或整行。
const top = vehicle(1, ['mortar_s']);
assert(SA.V.canPut(top, 'armor', 5, 4).ok && SA.V.canPlace(top, 'armor', 5, 4).ok);
top.body[5][8] = SA.newCell('armor', 6);
assert(SA.V.move(top, 'body', 5, 8, 5, 4).ok);
assert(top.body[5][4]?.id === 'armor' && !top.body[5][8]);
const bottom = vehicle(1, []);
bottom.body[5][4] = SA.newCell('armor', 6);
bottom.body[8][4] = SA.newCell('boiler', 6);
assert(SA.V.canPut(bottom, 'mortar_s', 7, 4).ok && !SA.V.canPlace(bottom, 'mortar_s', 7, 4).ok, '顶板遮挡高抛时应保留可摆放标记并阻止出战');
bottom.body[7][4] = SA.newCell('mortar_s', 6);
assert(!SA.V.canPut(bottom, 'plate', 7, 4).ok, '仍应拒绝与炮身重叠');
assert.deepStrictEqual(groupCounts(bottom), [1, 0, 0]);
const crossing = vehicle(1, ['mg']);
crossing.body[8][7] = SA.newCell('armor', 6);
crossing.body[6][9] = SA.newCell('armor_heavy', 6);
for (const sample of [bottom, crossing]) {
  const blocked = sample === crossing || sample === bottom;
  assert.strictEqual(SA.V.blockedList(sample).length, blocked ? 1 : 0);
  SA.S.reset(); SA.S.d.vehicle = sample;
  const duel = SA.Battle.debug.startSeeded({ mode: 'friendly', enemyVehicle: vehicle(1, ['mg']), terrain: 'flat', boss: true }, 913);
  duel.headless = true;
  duel.e.timers[duel.e.weapons[0].key] = 20; // 留下可交战的对手，隔离敌弹伤害。
  duel.aimScreen = [720, 570]; duel.keys.fire = true;
  SA.Battle.debug.step(4);
  if (blocked) assert.equal(duel.p.events.fire, 0, '被前方装甲挡住的机枪仍能射击');
  else assert(duel.p.events.fire > 0, '上方有装甲时高抛炮没有发射');
  assert.strictEqual(duel.p.taken, 0, '自车挡板受到己方弹丸伤害');
}

// 真人不扣扳机时，低温自动组照常射击。热量进入警戒区只停副驾驶，手操、换组和装填仍然可用。
const hotPair = vehicle(2, ['mortar_s', 'mg']);
SA.S.reset(); SA.S.d.vehicle = hotPair;
// 机枪有硬射程。缩短两车初始间距，确保副驾驶的后排瞄点也在射程内，避免把超距停火误作高温停火。
const coBattle = SA.Battle.debug.startSeeded({ mode: 'friendly', enemyVehicle: vehicle(1, ['mg']), terrain: 'flat', boss: true, frontGap: 180 }, 61037);
coBattle.headless = true;
const driver = coBattle.p, autoGun = driver.weapons.find(w => w.cell.id === 'mg');
driver.sel = 'mortar_s';
driver.water = 0;
driver.heat = driver.heatMax * 0.92;
driver.timers[autoGun.key] = driver.reloadTotals[autoGun.key] = 0.1;
SA.Battle.debug.step(0.65);
assert(driver.heat > driver.heatMax * SA.K.BATTLE.HEAT_ALERT, '温控夹具提前降温');
assert.strictEqual(driver.events.fire, 0, '真人松手时副驾驶仍在高温区开火');
assert.strictEqual(driver.timers[autoGun.key], 0, '高温暂停误停了副驾驶装填');
driver.sel = 'mg'; coBattle.aim = [660, 340]; coBattle.keys.tap = true;
SA.Battle.debug.step(1 / 60);
assert.strictEqual(driver.effects.mg.fire, 1, '副驾驶停火时手动换组未能开火');
assert.strictEqual(driver.effects.mortar_s?.fire || 0, 0, '切换后新接管的炮组没有停火');
driver.heat = driver.heatMax * 0.78; driver.sel = 'mortar_s';
SA.Battle.vent();
assert(driver.vented && driver.heat < driver.heatMax * SA.K.BATTLE.HEAT_ALERT, '手动泄压没有解除高温警报');
SA.Battle.debug.step(1);
assert(driver.effects.mg.fire > 1, '降温后没有恢复自动射击');

// 蓄压炮按原扳机归属暂停。切换武器组不能把副驾驶刚开始的蓄压变成玩家主动冒险开火。
SA.S.d.vehicle = vehicle(2, ['mortar_s', 'siege_cannon']);
const charged = SA.Battle.debug.startSeeded({ mode: 'friendly', enemyVehicle: vehicle(1, ['mg']), terrain: 'flat', boss: true }, 61038);
charged.headless = true;
const siege = charged.p.weapons.find(w => w.cell.id === 'siege_cannon');
charged.p.sel = 'mortar_s';
for (let i = 0; i < 60 && !siege.cell.prime; i++) SA.Battle.debug.step(1 / 60);
assert(siege.cell.prime && !siege.cell.prime.manual, '副驾驶未开始自动蓄压');
const elapsed = siege.cell.prime.elapsed;
charged.p.sel = 'siege_cannon'; charged.p.heat = charged.p.heatMax * 0.95;
SA.Battle.debug.step(0.3);
assert.strictEqual(siege.cell.prime.elapsed, elapsed, '换组重置或推进了高温下的自动蓄压');
charged.p.heat = charged.p.heatMax * 0.4;
SA.Battle.debug.step(1);
assert(charged.p.effects.siege_cannon.fire > 0, '安全降温后蓄压炮没有完成原有击发');

// 玩家亲手发起的蓄压即便中途换组，也不能由副驾驶替玩家取消冒险。
charged.p.sel = 'siege_cannon'; charged.p.heat = charged.p.heatMax * 0.85;
charged.p.timers[siege.key] = 0;
charged.aim = [660, 340]; charged.keys.tap = true;
SA.Battle.debug.step(1 / 60);
assert(siege.cell.prime?.manual, '高温时无法手操蓄压');
charged.p.sel = 'mortar_s';
const fired = charged.p.effects.siege_cannon.fire;
SA.Battle.debug.step(1);
assert(charged.p.effects.siege_cannon.fire > fired, '玩家发起的蓄压被副驾驶中止');

// 当前值、出厂值及纸面统计使用同一组热量和储水数据。
for (const [id, mod] of Object.entries(SA.MODULES)) {
  const defaults = SA.MODULE_DEFAULTS[id];
  if (mod.dmg && mod.heat) near(mod.heat, defaults.heat);
  if (mod.dmg && mod.heatPerSec) near(mod.heatPerSec, defaults.heatPerSec);
  if (mod.water) near(mod.water, defaults.water);
}
return { crew: true, automaticFire: true, clearance: true, heatWater: true };
}

module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
