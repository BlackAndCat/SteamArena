// 抢修回归只造临时车，实际伤害、命中、失驱、装填、回舱均走正式规则步。
'use strict';
const assert = require('node:assert/strict');
const { SA } = require('./game-runtime').loadGame();
const { Battle } = SA, debug = Battle.debug;
SA.go = () => {};
SA.S.reset();
const step = n => { for (let i = 0; i < n; i++) debug.step(1 / 60); };

// 覆盖头盔、双座与四座。乘员和动力由真实部件给出，敌车只在夹具内延后首发。
function fixture(n = 1, count = 1, terrain = 'parade', loader = false, extraSeat = false) {
  const cells = [[0, 8, 6, 'boiler'], [0, n === 1 ? 7 : 6, 6, n === 4 ? 'cockpit' : n === 2 ? 'cockpit_pair' : 'helmet']];
  for (let i = 0; i < count; i++) cells.push([0, 10, 6 + i * 2, 'track']);
  if (n < 4) cells.push([0, 7, 7, 'mg_s']);
  if (extraSeat) cells.push([0, 9, 8, 'helmet']);
  if (loader) cells.push([1, 7, 7, 'autoloader']);
  cells.push([1, 8, 6, 'mg']);
  const vehicle = SA.V.fromCells(SA.RULES.initial.vehicleName, cells.map(p => [...p, 6]));
  const b = debug.startSeeded({ mode: 'friendly', sandboxVehicle: vehicle,
    enemyVehicle: SA.Camp.stage(0, 0).vehicle, terrain, openingAim: 40 }, 124);
  b.headless = true;
  return b;
}

const snap = (c = 14) => debug.damage('p', 10, c, 'body', 9999);
// 210 步接好、240 步返舱。零耐久不抹账，重算后实车能从同一处起步，也能被再次打断。
for (const n of [1, 2, 4]) for (const field of ['flat', 'parade']) {
  const b = fixture(n, 1, field), p = b.p, track = p.v.body[10][14];
  const load = p.load, x = p.pivX;
  assert(!Battle.requestRepair());
  snap();
  assert(p.thrown && !p.speed && track.hp === 0 && p.occ[10][14].cell === track);
  const damage = p.taken;
  assert(Battle.requestRepair());
  assert.equal(p.drivers, n);
  step(29);
  assert.equal(p.repair.phase, 'out');
  assert.equal(p.drivers, n - 1);
  assert.equal(p.crewSize, p.drivers + 1);
  assert.equal(p.copilots, Math.max(0, n - 2));
  assert(!debug.requestTurn());
  step(1);
  assert.equal(p.repair.phase, 'work');
  step(179);
  assert(p.thrown && !p.speed);
  step(1);
  assert.equal(p.repair.phase, 'back');
  assert(!p.thrown && p.speed > 0 && p.load === load && !debug.requestTurn());
  if (field === 'parade') assert(p.chCount === 1 && p.runningGear.wheels.length && p.support.coverage > 0);
  b.keys.right = true;
  step(29);
  assert.equal(p.dir, 0);
  assert(!Battle.requestRepair());
  step(1);
  assert(!p.repair && p.drivers === n && p.taken === damage && !track.hp);
  step(60);
  assert(p.pivX > x + 1);
  debug.damage('p', 10, 14, 'body', 1);
  assert(p.thrown && !p.speed && p.taken === damage && !track.hp);
}

// 同步中弹不得先接链。未离车撤令、作业撤令、被推开和原地重派均不叠加岗位。
for (const cause of ['hit', 'cancel', 'move']) {
  const b = fixture(2), p = b.p;
  snap();
  assert(Battle.requestRepair() && Battle.requestRepair());
  step(1);
  assert(!p.repair && p.drivers === 2);
  assert(Battle.requestRepair());
  step(209);
  if (cause === 'hit') {
    const [x, y] = debug.cellCenter('p', 8, 14);
    b.shots.push({ x, y, vx: -1, vy: 0, g: 0, delay: 0, from: b.e, to: p,
      weapon: SA.MODULES.mg_s, weaponCell: { id: 'mg_s' }, dmg: 1 });
  } else if (cause === 'cancel') assert(Battle.requestRepair());
  else p.vx = 50;
  step(1);
  assert.equal(p.repair.phase, 'back');
  assert(p.thrown && p.drivers === 1);
  step(29);
  assert(p.thrown && !p.repair && p.drivers === 2);
  assert(Battle.requestRepair());
  step(1);
  assert(p.thrown && p.repair.elapsed < .02);
}

// 每次出勤只接当前实物。第二处断口仍能阻断整车，全部接好才恢复。
{
  const p = fixture(2, 2).p;
  snap(12); snap(14);
  assert(Battle.requestRepair());
  step(240);
  assert(p.thrown && !p.speed && p.chCount === 1 && p.drivers === 2);
  assert(Battle.requestRepair());
  step(240);
  assert(!p.thrown && p.speed && p.chCount === 2 && p.drivers === 2);
}

// 接销只恢复支点。水炮暂熄所有锅炉时，仍不能凭抢修获得牵引。
{
  const b = fixture(), p = b.p;
  p.v.body[8][14].quench = 10;
  snap();
  assert(Battle.requestRepair());
  step(240);
  const x = p.pivX;
  b.keys.right = true;
  step(45);
  assert(!p.repair && !p.thrown && p.chCount === 1 && p.cold.length && !p.supply);
  assert(Math.abs(p.pivX - x) < 1);
}

// 接销不会使轮架变成能穿过的残影。低速接触恢复两行，地雷再击断时不追加耐久伤害。
{
  const b = fixture(1, 1, 'flat'), p = b.p;
  snap();
  assert(Battle.requestRepair());
  step(240);
  const [x] = debug.cellCenter('p', 10, 14);
  const c = b.e.v.body[10].findLastIndex(cell => cell?.id === 'track');
  const [enemyX] = debug.cellCenter('e', 10, c);
  b.trial = {};
  b.e.vx = 0;
  debug.place('e', b.e.pivX + x + SA.K.CELL*2 - enemyX);
  step(1);
  assert(!p.thrown && b.contactRows.includes(10) && b.contactRows.includes(11));
}
{
  const b = fixture(1, 1, 'flat'), p = b.p;
  snap();
  assert(Battle.requestRepair());
  step(240);
  const [x, y] = debug.cellCenter('p', 10, 14);
  const before = p.taken;
  b.mines.push({ x, y: y + SA.K.CELL, vy: 0, from: b.e, life: 5, damage: 50, routeLayer: b.e.routeLayer });
  step(1);
  assert(p.thrown && b.mines.length === 0 && p.taken === before);
}

// 空舱暂停人工扳机与装填。装弹机独立推进，装满不能自己触发，归舱后旧按键也不能补射。
{
  const b = fixture(1, 1, 'parade', true), p = b.p;
  snap();
  const auto = p.weapons.find(w => w.autoloaded), manual = p.weapons.find(w => !w.autoloaded);
  p.timers[auto.key] = p.timers[manual.key] = 1;
  b.keys.space = b.keys.fire = b.keys.tap = true;
  b.aimScreen = [850, 420];
  b.fireMode = 'all';
  assert(Battle.requestRepair());
  step(120);
  assert(!p.drivers && !p.coGroups.length && !b.autoAim && !p.loadingCrew && !p.events.fire);
  assert(p.timers[auto.key] <= 0 && p.timers[manual.key] === 1);
  b.fireMode = null;
  step(121);
  assert(!p.events.fire && p.drivers === 1 && p.timers[manual.key] < 1);
  debug.damage('p', auto.r, auto.c, 'side', 9999);
  assert(!p.weapons.some(w => w.autoloaded));
}

// 受击毁掉派员工位后只按剩余舱位归队，不重生原舱。等待停车期间不预扣车员。
{
  const b = fixture(1, 2, 'flat', false, true), p = b.p;
  snap();
  p.vx = 50;
  assert(Battle.requestRepair());
  step(1);
  assert.equal(p.repair.phase, 'wait');
  assert.equal(p.drivers, 2);
  p.vx = 0;
  step(35);
  const cab = p.repair.cab;
  debug.damage('p', cab.r, cab.c, cab.layer, 9999);
  step(1);
  assert(p.repair.phase === 'back' && p.repair.cab.cell !== cab.cell && p.repair.cab.cell.hp > 0);
  step(30);
  assert(!p.dead && !p.repair && p.thrown && p.cockpits === 1 && p.drivers === 1 && !cab.cell.hp);
}

// 试驾大弹扫掉旧架后没有返修目标。活着的另一节不能把已脱落的轮架补回。
{
  const b = fixture(2, 2, 'flat'), p = b.p;
  snap();
  assert(Battle.requestRepair());
  step(31);
  b.trial = { arenaShow: true };
  const [x, y] = debug.cellCenter('p', 10, 14);
  b.shots.push({ x, y, vx: -1, vy: 0, g: 0, delay: 0, from: b.e, to: p,
    weapon: SA.MODULES.cannon_heavy, weaponCell: { id: 'cannon_heavy' }, dmg: 200, big: true });
  step(31);
  assert(!p.dead && !p.repair && !p.occ[10][14] && p.thrown && !Battle.requestRepair());
}

// 反装哨戒可以独立接敌，停火仍挡住机械防卫。
{
  SA.nav = SA.UI.topbar = () => {};
  SA.dev.unlockAll();
  const lib = SA.S.Blueprints;
  const b = debug.startSeeded({ mode: 'friendly', terrain: 'flat', sandboxVehicle: lib.wingman(lib.presets()[4]),
    enemyVehicle: lib.wingman(lib.presets()[1]), mobs: [] }, 48);
  b.replayDriver = () => {};
  debug.place('p', 700); debug.place('e', 2100);
  const p = b.p;
  snap();
  const gun = p.weapons.find(w => w.cell.facing === -1);
  p.sel = SA.V.groupKey(gun.cell);
  b.bridge.spawnMob({ kind: 'soldier', x: b.bridge.bounds(p).left - 500, spawnSide: 'left' });
  assert(Battle.requestRepair());
  b.fireMode = 'hold';
  step(30);
  assert(!p.drivers && !p.events.fire);
  b.fireMode = 'all';
  step(30);
  assert(gun.guardMode === 'mechanical' && p.events.fire > 0 && !p.drivers && !b.autoAim);
}
console.log('单节接链、抢修中断、连续断口、原舱损毁、清架和岗位守恒通过');
