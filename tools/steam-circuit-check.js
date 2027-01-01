// 原版突围的蒸汽回路回归。用真实蓝图、固定步和原有伤害入口，预瞄只读，实弹才结算。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { SA } = loadGame();
SA.S.reset();
SA.nav = SA.go = SA.UI.topbar = () => {};
SA.dev.unlockAll();
const { Battle, Gauntlet, V } = SA;
const debug = Battle.debug;
const catalog = SA.S.Blueprints;
const plans = catalog.presets();
const tick = () => debug.step(1 / 60);
const near = (a, b) => assert(Math.abs(a - b) < 1e-7, `${a} 与 ${b} 不符`);

// 正装模块按车间行列落位。炮头可替换，测试不依赖关卡车或用户蓝图。
const part = (id, row, col, settings) => ({ part: id, row, col, ...settings });
function assemble(...body) {
  const layout = { hullId: 'royal_free_frame', cells: [
    ...body, part('track', 10, 4), part('track', 10, 6), part('track', 10, 8),
  ] };
  assert(V.validLayout(layout));
  const vehicle = V.fromLayout('', layout);
  const stats = V.stats(vehicle);
  assert(stats.canDeploy && !stats.issues.length && !stats.blocked.length, JSON.stringify(stats.problems.concat(stats.issues)));
  return vehicle;
}
function forward(id = 'steamjet') {
  return assemble(part('boiler', 6, 3), part('cockpit_pair', 6, 5), part('water', 8, 3),
    part('boiler', 8, 5), part('pressure_tank', 8, 7), part(id, 8, 8),
    ...(id === 'steamjet' ? [part('flamer', 9, 8)] : []), part('bucket', 10, 10));
}
function rear(id = 'rocket_rack') {
  return assemble(part('water', 6, 3), part('boiler', 6, 5), part(id, 8, 3 - SA.fp({ id }).w, { facing: -1, group: 2 }),
    part('pressure_tank', 8, 3), part('boiler_s', 8, 4), part('boiler', 8, 5), part('cockpit_pair', 8, 7),
    part('cannon', 8, 8, { group: 1 }), part('armor_heavy', 10, 2), part('bucket', 10, 10));
}
function stacked() {
  return assemble(part('rocket_rack', 6, 8), part('water', 8, 3), part('boiler', 8, 5),
    part('tank_s', 8, 8), part('boiler_s', 8, 9), part('helmet', 9, 7), part('tank_s', 9, 8),
    part('armor_heavy', 10, 2));
}

// 只停掉与靶车无关的兵潮。首个固定步按实车重新计算供汽、姿态和射界。
function start(vehicle, ticket = Gauntlet.plan('parade')) {
  const b = debug.startSeeded({
    mode: 'campaign', terrain: ticket?.field || 'flat', gauntlet: ticket,
    allies: [{ vehicle }], enemyVehicle: catalog.wingman(plans[1]),
  }, 20261230);
  if (b.gauntlet) b.gauntlet.nextPack = Infinity;
  b.fireMode = 'hold';
  tick();
  const events = [];
  b.onEvent = (type, data) => events.push({ type, ...data });
  return { b, p: b.p, events, steam: action => events.filter(e => e.type === 'steam' && (!action || e.action === action)) };
}
const gun = (p, id) => p.weapons.find(w => w.cell.id === id);
const warm = (p, degrees) => { p.heat = (degrees - 20) * p.heatCapacity; };
// 高抛架要先抬到允许击发的角度。每步都用真实屏幕准星，不直接建弹或重写装填状态。
function fireOnce(b, w) {
  const { p, cam } = b;
  p.sel = V.groupKey(w.cell);
  const x = p.pivX + p.facing * V.facingOf(w.cell) * 340;
  const y = b.bridge ? b.bridge.groundAt(x) - 60 : debug.cellCenter('p', w.r, w.c)[1];
  b.aimScreen = [(x - cam.x) * cam.z, (y - cam.y) * cam.z];
  b.fireMode = 'manual';
  const count = p.events.fire;
  for (let frame = 0; frame < 150 && p.events.fire === count; frame++) {
    b.keys.tap = true;
    tick();
  }
  const shots = b.shots.filter(sh => sh.weaponCell === w.cell);
  assert.equal(shots.length, w.m.salvo || 1, w.cell.id);
  return shots;
}

// 与车间相同的锚点经入场平移后才是当前零件。击毁仍交给正式受击流程。
function destroy(p, id, row) {
  let hit;
  V.each(p.v, (cell, r, c, layer) => {
    if (cell.id === id && (row == null || row === r)) hit = { r, c, layer };
  });
  assert(hit, id);
  debug.damage('p', hit.r, hit.c, hit.layer, 10000);
}
const degrees = p => SA.Phys.temp(p.heat, p.heatCapacity);

// 临时图纸逐次读取，不保留车间实物引用。移罐到对角再撤销，换同格零件应立刻断路。
{
  const v = forward(), before = JSON.stringify(v);
  const original = SA.SteamCircuit.layout(v);
  assert.equal(original.paths.length, 2);
  assert(original.parts.some(p => p.kind === 'water'));
  assert(original.risks.length && original.risks.every(p => p.action === 'flash' && p.source.kind === 'furnace'));
  assert(original.paths.every(x => x.route === 'tank' && x.action === 'jet'));
  assert.equal(original.paths[0].tank, original.paths[1].tank);
  const { r, c } = original.paths[0].tank;
  const tank = v.body[r][c];
  v.body[r][c] = null;
  v.body[r - 2][c] = tank;
  assert.equal(SA.SteamCircuit.layout(v).paths.length, 0);
  v.body[r - 2][c] = null;
  v.body[r][c] = SA.newCell('tank_tall');
  assert.equal(SA.SteamCircuit.layout(v).paths.length, 0);
  v.body[r][c] = tank;
  original.paths[0].tank.r = 0;
  assert.equal(SA.SteamCircuit.layout(v).paths[0].tank.r, r);
  assert.equal(JSON.stringify(v), before);
  const reverse = rear();
  assert(SA.SteamCircuit.layout(reverse).paths.some(x => x.gun.id === 'rocket_rack' && x.action === 'thrust'));
  V.each(reverse, cell => { if (cell.id === 'rocket_rack') cell.facing = 1; });
  assert(!SA.SteamCircuit.layout(reverse).paths.some(x => x.action === 'thrust'));
}

// 检查每一次失效是否对应真实询价。视图只取快照，不允许把位置或失败原因写回武器。
{
  const { b, p, steam } = start(forward());
  const w = gun(p, 'steamjet');
  function inspect(expected) {
    let state, ready = false;
    b.circuit.visit(p, path => {
      if (path.gun.r === w.r && path.gun.c === w.c) {
        ready = true;
        state = path.route;
        path.gun.r = -1;
      }
    }, (gun, reason) => { if (gun.r === w.r && gun.c === w.c) state = reason; });
    assert(w.r >= 0 && !steam().length);
    assert.equal(state, expected);
    assert.equal(ready, !!b.circuit.feed(p, w));
    return ready;
  }
  p.store = p.storeMax / 2;
  assert(!inspect('tank'));
  p.store += 0.01;
  assert(inspect('tank'));
  w.blocked = true;
  inspect('gun');
  w.blocked = false;
  p.water = 0;
  inspect('water');
  p.water = p.waterMax;
  p.supply = 0;
  inspect('furnace');
}

// 只有正式签位启用。自定义签即便取同一张地图和同一辆敌车也不接入。
for (const { field } of Gauntlet.fields) assert(start(forward(), Gauntlet.plan(field)).b.circuit, field);
const field = Gauntlet.byField('parade');
const wave = { troop: field.troop, support: field.support, phases: SA.Config.get('rules').league.gauntlet.horde };
const custom = Gauntlet.customPlan(field.field, Gauntlet.plan(field.field).vehicles.at(-1), wave);
for (const ticket of [null, custom]) {
  const { b, p, steam } = start(forward(), ticket);
  assert.equal(SA.SteamCircuit.layout(p.v).paths.length, 2);
  assert(!b.circuit);
  p.store = p.storeMax;
  const w = gun(p, 'steamjet');
  near(fireOnce(b, w)[0].range, w.m.range);
  assert.equal(steam().length, 0);
}

// 隔离试驾沿用原签，主车、僚机与新生成的敌人各读本车库存。
{
  const vehicle = forward(), gauntlet = Gauntlet.plan('parade');
  const b = debug.startSeeded({
    mode: 'friendly', terrain: gauntlet.field, gauntlet, enemyVehicle: gauntlet.vehicles.at(-1).vehicle,
    allies: [{ vehicle }, { vehicle: forward(), wingman: true }], wingman: true, wingMode: 'guard',
    trial: { vehicle, seed: 20261230, selected: 'steamjet', pace: 1, terrainTest: true },
  }, 20261230);
  tick();
  const enemy = b.bridge.spawnEnemy({ vehicle: forward(), x: b.p.pivX + 1500, spawnSide: 'right' });
  for (const car of [b.p, b.wingman, enemy]) {
    car.store = car.storeMax;
    const w = gun(car, 'steamjet');
    assert.equal(b.circuit.feed(car, w).action, 'jet');
    car.store = 0;
    assert.equal(b.circuit.feed(car, w), null);
  }
}

// 四边实体、共用压力池、供汽与用水。没有罐时只接直邻活炉，斜角不能借火。
{
  const { b, p, steam } = start(forward());
  const w = gun(p, 'steamjet');
  const feed = () => b.circuit.feed(p, w);
  p.store = p.storeMax / 2;
  assert.equal(feed(), null);
  p.store += 0.01;
  const pipe = feed();
  assert.equal(pipe.route, 'tank');
  assert.equal(pipe.action, 'jet');
  assert.equal(pipe.tank.cell, p.occ[w.r][w.c - 1].cell);
  assert.equal(pipe.furnace.cell, p.occ[w.r][w.c - 2].cell);
  assert(pipe.cost > 0 && pipe.extraHeat > 0 && pipe.rangeScale > 1);
  p.water = w.m.waterCost - 0.01;
  assert.equal(feed(), null);
  p.water = w.m.waterCost;
  assert(feed());
  w.blocked = true;
  assert.equal(feed(), null);
  w.blocked = false;
  pipe.furnace.cell.quench = 0.5;
  b.bridge.refresh(p);
  assert.equal(b.circuit.feed(p, gun(p, 'steamjet')), null);
  assert.equal(steam().length, 0);
}
{
  const diagonal = assemble(part('boiler', 6, 3), part('cockpit_pair', 6, 5), part('water', 8, 3),
    part('boiler', 8, 5), part('tank_s', 8, 7), part('pressure_tank', 6, 7),
    part('steamjet', 8, 8), part('flamer', 9, 8), part('bucket', 10, 10));
  const { b, p } = start(diagonal);
  p.store = p.storeMax;
  warm(p, 95);
  assert.equal(b.circuit.feed(p, gun(p, 'steamjet')), null);
}
{
  // 同一罐挨着两座炉，上炉还直贴喷口。过半时优先扣罐，停一炉后必须能从另一炉取汽。
  const two = assemble(part('boiler', 6, 3), part('cockpit_pair', 6, 5), part('boiler', 6, 7),
    part('water', 8, 3), part('boiler', 8, 5), part('pressure_tank', 8, 7), part('steamjet', 8, 8),
    part('flamer', 9, 8), part('bucket', 10, 10));
  const { b, p } = start(two);
  const feed = () => b.circuit.feed(p, gun(p, 'steamjet'));
  warm(p, 90);
  p.store = p.storeMax / 2;
  assert.equal(feed().route, 'hot');
  p.store = p.storeMax;
  const preferred = feed();
  assert.equal(preferred.route, 'tank');
  preferred.furnace.cell.quench = 0.5;
  b.bridge.refresh(p);
  assert.equal(feed().route, 'tank');
  assert.notEqual(feed().furnace.cell, preferred.furnace.cell);
  p.supply = 0;
  assert.equal(feed(), null);
}
{
  const { b, p, steam } = start(forward());
  p.store = p.storeMax;
  p.water = 0;
  const w = gun(p, 'flamer');
  near(fireOnce(b, w)[0].range, w.m.range);
  assert.equal(steam().length, 0);
}
for (const id of ['mg2', 'harpoon', 'water_cannon']) {
  const { b, p } = start(forward(id));
  p.store = p.storeMax;
  warm(p, 95);
  assert.equal(b.circuit.feed(p, gun(p, id)), null, id);
}
{
  const direct = assemble(part('water', 8, 3), part('boiler', 8, 5), part('cockpit_pair', 6, 5), part('cannon', 8, 7));
  const { b, p, steam } = start(direct);
  const w = gun(p, 'cannon');
  warm(p, 79.9);
  assert.equal(b.circuit.feed(p, w), null);
  warm(p, 80);
  const hot = b.circuit.feed(p, w);
  assert.equal(hot.route, 'hot');
  assert.equal(hot.cost, 0);
  warm(p, 85);
  const [shot] = fireOnce(b, w);
  const [event] = steam('shell');
  assert.equal(event.route, 'hot');
  assert.equal(event.cost, 0);
  near(shot.dmg, w.m.dmg * event.damageScale);
  assert(shot.dmg > w.m.dmg);
}

// 弧射炮不能借直邻锅炉的余热增伤，接入过半的压力罐才有炮击加成。
{
  const direct = assemble(part('water', 8, 3), part('boiler', 8, 5), part('cockpit_pair', 6, 5), part('mortar', 8, 7));
  const { b, p, steam } = start(direct);
  const w = gun(p, 'mortar');
  warm(p, 95);
  assert.equal(b.circuit.feed(p, w), null);
  near(fireOnce(b, w)[0].dmg, w.m.dmg);
  assert.equal(steam().length, 0);
  const charged = shoot(forward('mortar'), 'mortar');
  assert(charged.event.action === 'shell' && charged.event.route === 'tank' && charged.event.damageScale > 1);
  near(charged.shots[0].dmg, w.m.dmg * charged.event.damageScale);
}

// 同一辆巨炮车开自动扳机，敌方实喷形成热雾。用较冷车的首次击发时点校准，不伪造雾量或装填。
{
  function aimGiant(initial) {
    const vehicle = assemble(part('tank_s', 9, 3), part('boiler', 8, 4), part('pressure_tank', 8, 6),
      part('helmet', 7, 5), part('boiler', 6, 3), part('cannon_giant', 6, 7));
    const scene = start(vehicle);
    const { b, p } = scene;
    const w = gun(p, 'cannon_giant');
    b.bridge.spawnEnemy({ vehicle: forward(), x: p.pivX + 280, spawnSide: 'right' });
    b.fireMode = 'auto';
    p.sel = V.groupKey(w.cell);
    p.store = p.storeMax;
    warm(p, initial);
    return { ...scene, w };
  }
  const control = aimGiant(77);
  let frames = 0;
  while (frames < 360 && !control.p.events.fire) {
    tick();
    frames++;
  }
  assert.equal(control.p.events.fire, 1);
  assert(control.steam('shell').some(e => e.p && e.route === 'tank'));
  assert(control.p.heat < control.p.heatMax);
  const { b, p, w, steam } = aimGiant(79);
  for (let i = 0; i < frames; i++) tick();
  assert.equal(p.events.fire, 0);
  // 此时仍低于自动警报线。忽略火雾或额外产热都能开炮，两者合在一起才越过自毁阈值。
  assert(b.autoAim && p.fireHeld && p.mistHeat > 0.9 && p.heat < p.heatMax * SA.K.BATTLE.HEAT_ALERT);
  const path = b.circuit.feed(p, w);
  const base = b.bridge.shotHeat(w);
  const inFog = base * (1 + p.mistHeat * SA.K.BATTLE.MIST_HEAT_BOOST);
  assert(p.heat + inFog < p.heatMax && p.heat + base + path.extraHeat < p.heatMax);
  assert(p.heat + inFog + path.extraHeat >= p.heatMax);
  near(p.store, p.storeMax);
  assert(!steam().some(e => e.p));
  // 手动接管同一炮口仍能冒险，扣除本次压力，下一固定步按原热循环判负。
  fireOnce(b, w);
  assert.equal(p.events.fire, 1);
  near(p.storeMax - p.store, path.cost);
  assert(p.heat >= p.heatMax);
  tick();
  assert.equal(p.failureType, 'overheat');
}

// 连续读路径和预瞄不可扣费。最后一口水先决定射程，出膛后才扣库存。
for (const id of ['steamjet', 'flamer']) {
  const { b, p, events, steam } = start(forward());
  const w = gun(p, id);
  p.store = p.storeMax;
  if (w.m.waterCost) p.water = w.m.waterCost;
  const before = { heat: p.heat, water: p.water, store: p.store };
  for (let i = 0; i < 3; i++) {
    const feed = b.circuit.feed(p, w);
    const paths = [];
    b.circuit.visit(p, path => paths.push(path));
    const route = paths.find(path => path.gun.y === debug.cellCenter('p', w.r, w.c)[1]);
    assert(route && route.action === 'jet' && route.route === 'tank');
    near(route.tank.x, debug.cellCenter('p', feed.tank.r, feed.tank.c)[0]);
    near(b.bridge.alertRange(p, w), w.m.range * feed.rangeScale);
    near(b.bridge.launch(p, w, 0, 0).range, w.m.range * feed.rangeScale);
    debug.trace('p', p.weapons.indexOf(w), p.pivX + 270, b.bridge.groundAt(p.pivX) - 40);
  }
  assert.deepEqual({ heat: p.heat, water: p.water, store: p.store }, before);
  assert.equal(steam().length, 0);
  const [shot] = fireOnce(b, w);
  assert.equal(steam().length, 1);
  const [event] = steam('jet');
  assert(event.p && event.unit === p.unitId && event.route === 'tank');
  assert(event.strength > 0 && event.strength <= 1 && event.extraHeat > 0 && event.cost > 0);
  near(shot.range, w.m.range * event.rangeScale);
  near(p.store, before.store - event.cost);
  near(p.water, before.water - (w.m.waterCost || 0));
  const muzzle = events.find(e => e.type === 'fire' && e.id === id);
  near(event.x, muzzle.x);
  near(event.y, muzzle.y);
  near(event.angle, muzzle.angle);
  // 出膛后再把敌车放进延伸段，避免副驾驶提前抢射。实弹在原射程以外仍能命中且出现衰减。
  const target = b.bridge.spawnEnemy({ vehicle: forward(), x: p.pivX + 360, spawnSide: 'right' });
  target.hold = true;
  b.fireMode = 'hold';
  for (let frame = 0; frame < 60 && !shot.done; frame++) tick();
  assert(shot.contact?.target === target);
  assert(shot.distance > w.m.range && shot.distance < shot.range && shot.power > 0 && shot.power < 1);
}

// 按整轮比较满罐和空罐，四枚延迟弹只占一笔热和汽。同一门炮的掉头、地锚和制退走真实控制。
function shoot(vehicle, id, { full = true, turn = false, anchored = false, cut = 0 } = {}) {
  const { b, p, steam } = start(vehicle);
  const w = gun(p, id);
  if (turn) {
    p.store = p.storeMax;
    assert(debug.requestTurn());
    tick();
    assert(p.turn && !b.circuit.feed(p, w));
    for (let i = 0; i < 150 && p.turn; i++) tick();
    assert(!p.turn && p.facing === -1);
  }
  p.store = full ? p.storeMax : 0;
  if (anchored) p.anchorUntil = b.t + 5;
  if (cut) p.buildBonuses.recoilCut = cut;
  const shots = fireOnce(b, w);
  const [event] = steam();
  assert.equal(steam().length, full && !anchored ? 1 : 0);
  if (event) {
    assert(event.cost > 0 && event.extraHeat > 0 && event.facing === p.facing);
    near(p.storeMax - p.store, event.cost);
  }
  return { vx: p.vx, heat: p.heat, shots, event };
}
{
  const id = 'rocket_rack';
  const base = shoot(forward(id), id, { full: false });
  const boosted = shoot(forward(id), id);
  const { event, shots } = boosted;
  assert(event.action === 'shell' && event.damageScale > 1);
  near(boosted.heat - base.heat, event.extraHeat);
  for (const [i, shot] of shots.entries()) near(shot.dmg, base.shots[i].dmg * event.damageScale);
}
for (const id of ['cannon_heavy', 'rocket_rack']) {
  const base = shoot(rear(id), id, { full: false });
  const charged = shoot(rear(id), id);
  const { event } = charged;
  assert(event.action === 'thrust' && event.boost > 0 && event.boost <= 56);
  near(charged.vx - base.vx, event.boost);
  near(charged.heat - base.heat, event.extraHeat);
  for (const [i, shot] of charged.shots.entries()) near(shot.dmg, base.shots[i].dmg);
  const reversed = shoot(rear(id), id, { turn: true });
  near(reversed.vx, -charged.vx);
  near(shoot(rear(id), id, { anchored: true }).vx, 0);
  assert(shoot(rear(id), id, { cut: 0.5 }).event.boost < event.boost);
}

{
  // 被抛起、离地或翻覆时没有驱动轮牵引。履带被真实打断后仍能开炮，原后坐保留，罐不收费。
  const { b, p, steam } = start(rear('cannon_heavy'));
  p.store = p.storeMax;
  const feed = () => b.circuit.feed(p, gun(p, 'cannon_heavy'));
  assert.equal(feed().action, 'thrust');
  p.airDuration = 0.5;
  assert.equal(feed(), null);
  p.airDuration = 0;
  p.support.air = true;
  assert.equal(feed(), null);
  p.support.air = false;
  p.tip = 0.6;
  assert.equal(feed(), null);
  p.tip = 0;
  destroy(p, 'track');
  assert(p.thrown && !feed());
  fireOnce(b, gun(p, 'cannon_heavy'));
  assert(p.vx > 0 && !steam().length);
  near(p.store, p.storeMax);
}
{
  // 两炮同组同帧。第一炮把共用库存压到半罐以下时第二炮只能普通击发，满罐时合计额外提速封顶。
  const reverse = { facing: -1, group: 2 };
  const twin = assemble(part('cannon_heavy', 6, 0, reverse), part('cannon_heavy', 8, 0, reverse),
    part('pressure_tank', 6, 3), part('pressure_tank', 8, 3), part('boiler', 6, 4), part('boiler', 8, 4),
    part('water', 6, 6), part('cockpit_pair', 8, 6), part('cannon', 8, 7, { group: 1 }),
    part('armor_heavy', 10, 2), part('boiler', 6, 8));
  function volley(ratio) {
    const { b, p, steam } = start(twin);
    p.store = p.storeMax * ratio;
    fireOnce(b, gun(p, 'cannon_heavy'));
    assert.equal(p.events.fire, 2);
    return { p, events: steam('thrust') };
  }
  const base = volley(0), partial = volley(0.55), full = volley(1);
  assert.equal(base.events.length, 0);
  assert.equal(partial.events.length, 1);
  assert(partial.p.store < partial.p.storeMax / 2);
  assert.equal(full.events.length, 2);
  const [first, second] = full.events;
  near(first.boost + second.boost, 56);
  near(full.p.vx - base.p.vx, 56);
  near(full.p.storeMax - full.p.store, first.cost + second.cost);
  near(full.p.heat - base.p.heat, first.extraHeat + second.extraHeat);
}

// 受击也按同一半罐阈值判定。压力罐本身不借用锅炉热爆，长边挨着同一座炉只炸一次。
for (const ratio of [0.5, 0.50001]) {
  const { p, events, steam } = start(forward());
  p.store = p.storeMax * ratio;
  warm(p, 95);
  destroy(p, 'pressure_tank');
  const hits = events.filter(e => e.type === 'hit' && e.source === 'blast' && e.id === 'boiler');
  assert.equal(hits.length, ratio > 0.5 ? 1 : 0);
  if (hits.length) near(hits[0].damage, SA.MODULES.pressure_tank.explode);
  assert.equal(steam('flash').length, 0);
}

// 同样跨过余热阈值，满水箱实破只减少容量，不降温、不停炉，也不触发额外反应。
for (const temperature of [79.9, 80]) {
  const { p, events, steam } = start(stacked());
  warm(p, temperature);
  const supply = p.supply;
  destroy(p, 'water');
  assert(events.some(e => e.type === 'break' && !e.detached && e.id === 'water'));
  assert.equal(steam().length, 0);
  assert.equal(p.cold.length, 0);
  near(p.supply, supply);
  near(degrees(p), temperature);
}

// 击毁时按幸存水容截断。仅损失库存，不计入普通热循环的耗水和冷却量。
for (const litres of [0, 54, 75]) {
  const { p, steam } = start(stacked());
  warm(p, 95);
  p.water = litres;
  const used = p.waterUsed, cooled = p.waterCooled;
  destroy(p, 'water');
  near(p.waterMax, 54);
  near(p.water, Math.min(litres, p.waterMax));
  assert.equal(p.waterUsed, used);
  assert.equal(p.waterCooled, cooled);
  assert.equal(steam().length, 0);
  assert.equal(p.cold.length, 0);
  near(degrees(p), 95);
}
{
  // 两只相邻小罐先后实破。第一只损失 15 升，第二只再损失 27 升，邻炉始终供汽。
  const { p, steam, events } = start(stacked());
  warm(p, 100);
  p.water = 170;
  const supply = p.supply;
  for (const [row, left] of [[8, 155], [9, 128]]) {
    destroy(p, 'tank_s', row);
    near(p.water, left);
    near(p.waterMax, left);
    near(degrees(p), 100);
    near(p.supply, supply);
    assert.equal(p.cold.length, 0);
    assert.equal(steam().length, 0);
  }
  assert.equal(events.filter(e => e.type === 'break' && !e.detached && e.id === 'tank_s').length, 2);
}
{
  // 用真实命中效果点燃共边炉。破箱不能顺手清除持续伤害，后续命中冷却效果仍能灭火。
  const { b, p, steam } = start(stacked());
  const tank = SA.SteamCircuit.layout(p.v).parts.find(x => x.id === 'water');
  const furnace = V.edgeContacts(p.occ, p.occ[tank.r][tank.c]).find(x => x.cell.id === 'boiler');
  const { r, c, cell } = furnace;
  b.reactions = SA.BattleEffects.create(b, {
    damage: (car, source, hit, amount) => b.bridge.damage(car, hit, amount), emit: b.bridge.emit,
  });
  const apply = effect => b.reactions.resolve({
    to: p, from: b.e, power: 1, weaponCell: b.e.weapons[0].cell, weapon: { effects: [effect] },
  }, { layer: 'body', r, c }, cell);
  warm(p, 95);
  apply({ kind: 'burn', damage: 3, duration: 0.5 });
  destroy(p, 'water');
  near(degrees(p), 95);
  assert.equal(p.cold.length, 0);
  assert.equal(steam().length, 0);
  const hp = cell.hp;
  tick();
  near(hp - cell.hp, 3 / 60);
  apply({ kind: 'cool', amount: 1 });
  tick();
  near(hp - cell.hp, 3 / 60);
}
{
  // 满箱与炉体只在对角相接，损失库存但不能凭空给全车降温。
  const corner = assemble(part('tank_tall', 6, 4), part('armor_heavy', 8, 3), part('boiler', 8, 5),
    part('water', 8, 7), part('helmet', 9, 9), part('cannon', 8, 10));
  const { p, steam } = start(corner);
  warm(p, 95);
  const before = p.water;
  destroy(p, 'tank_tall');
  near(before - p.water, SA.MODULES.tank_tall.water);
  near(degrees(p), 95);
  assert.equal(steam('spill').length, 0);
}
{
  // 同一块承重甲上的水箱与锅炉整体脱落。两件原先共边，也不应计作实弹击坏。
  const bridge = assemble(part('boiler_s', 6, 3), part('tank_tall', 6, 4), part('armor_heavy', 8, 3),
    part('boiler', 8, 5), part('water', 8, 7), part('helmet', 9, 9), part('cannon', 8, 10));
  const { p, events, steam } = start(bridge);
  warm(p, 95);
  destroy(p, 'armor_heavy');
  for (const id of ['tank_tall', 'boiler_s']) assert(events.some(e => e.type === 'break' && e.detached && e.id === id));
  assert.equal(steam().length, 0);
}

// 架下的小罐会被第一圈实伤击破，隔壁小炉仍活着，同时核对爆风和破罐后的水容。
for (const temperature of [89.9, 90, 105]) {
  const { p, events, steam } = start(stacked());
  warm(p, temperature);
  destroy(p, 'rocket_rack');
  const hits = events.filter(e => e.type === 'hit' && e.source === 'blast' && e.id === 'boiler_s');
  assert.equal(hits.length, 1);
  const base = SA.MODULES.rocket_rack.explode;
  assert.equal(steam('flash').length, temperature >= 90 ? 1 : 0);
  const [flash] = steam('flash');
  if (flash) assert(flash.base === base && flash.damage > base);
  near(hits[0].damage, flash?.damage ?? base);
  const tanks = events.filter(e => e.type === 'hit' && e.source === 'blast' && e.id === 'tank_s');
  assert.equal(tanks.length, 1);
  assert(tanks[0].broken);
  assert.equal(steam('spill').length, 0);
  near(p.water, p.waterMax);
  near(p.waterMax, SA.MODULES.water.water + SA.MODULES.tank_s.water);
  near(degrees(p), temperature);
  assert.equal(p.cold.length, 0);
  if (flash) {
    assert.notEqual(hits[0].target.uid, tanks[0].target.uid);
    assert.equal(tanks[0].reaction, flash.reaction);
    assert.equal(hits[0].reaction, flash.reaction);
  } else assert(!hits[0].reaction);
}
{
  const { b, p, events, steam } = start(stacked());
  const rack = gun(p, 'rocket_rack');
  fireOnce(b, rack);
  assert(p.timers[rack.key] > 0);
  warm(p, 100);
  destroy(p, 'rocket_rack');
  assert(!events.some(e => e.source === 'blast') && !steam().length);
}
{
  // 已熄的热炉仍走普通受击，不能再借整车余热放大殉爆。
  const { b, p, steam } = start(stacked());
  const furnace = V.edgeContacts(p.occ, gun(p, 'rocket_rack')).find(part => part.cell.id === 'boiler_s');
  furnace.cell.quench = 0.5;
  b.bridge.refresh(p);
  warm(p, 100);
  destroy(p, 'boiler_s');
  assert.equal(steam('flash').length, 0);
}
{
  // 小炉实爆引发多格破坏。排炮先受一次伤害，再因支架消失脱落，不能补算第二次爆炸。
  const { p, events, steam } = start(stacked());
  warm(p, 100);
  destroy(p, 'boiler_s');
  const [flash] = steam('flash');
  assert.equal(steam('flash').length, 1);
  assert.equal(flash.base, SA.MODULES.boiler_s.explode);
  assert(events.some(e => e.type === 'break' && e.detached && e.id === 'rocket_rack'));
  assert(!events.some(e => e.source === 'blast' && e.sourceId === 'rocket_rack'));
}
// 两个同型号炉在同一固定步递归引爆。右炉仅剩十点，不能把整次爆风记给它。
// 相同履带先受子反应，后受父反应。每一笔按实际源件和实扣追溯，炮弹编号仍独立。
{
  const twin = assemble(part('boiler_s', 8, 4), part('boiler_s', 8, 5), part('water', 8, 6),
    part('helmet', 9, 8), part('cannon', 8, 9), part('armor_heavy', 10, 2));
  const { p, b, events, steam } = start(twin);
  const c = p.v.body[8].findIndex(cell => cell?.id === 'boiler_s'), track = p.v.body[10][c];
  debug.damage('p', 8, c + 1, 'body', p.v.body[8][c + 1].hp - 10);
  warm(p, 105);
  events.length = 0;
  const before = track.hp, at = b.t;
  debug.damage('p', 8, c, 'body', 10000);
  const flashes = steam('flash'), hits = events.filter(e => e.type === 'hit' && e.source === 'blast');
  assert.equal(b.t, at);
  assert.equal(flashes.length, 2);
  const [root, child] = flashes.map(e => e.reaction);
  assert(root && child && root.unit === p.unitId && child.unit === root.unit);
  assert.equal(root.parent, null);
  assert.equal(child.parent, root.serial);
  assert(child.serial > root.serial && root.source.uid !== child.source.uid);
  assert.equal(root.source.c, c);
  assert.equal(child.source.c, c + 1);
  assert(Object.isFrozen(root) && Object.isFrozen(root.source));
  const right = hits.find(e => e.id === 'boiler_s');
  assert(right.broken && right.reaction === root && right.target.uid === child.source.uid);
  near(right.damage, 10);
  assert(hits.every(e => e.strike === 0 && e.reaction && e.damage > 0));
  const both = hits.filter(e => e.id === 'track');
  assert.equal(both.length, 2);
  assert(both[0].reaction === child && both[1].reaction === root);
  assert.equal(both[0].target.uid, both[1].target.uid);
  near(both[0].damage + both[1].damage, before - track.hp);
  assert(!events.some(e => e.detached && e.reaction));
}
console.log('突围蒸汽回路、整轮计费、过热殉爆、破罐水容和反向后坐检查通过。');
