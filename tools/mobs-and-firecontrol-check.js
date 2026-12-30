/* 炮向与炮组底座回归：隔离内存中核对旧字段缺省、新字段往返和蓝图换装清理。 */
'use strict';
const assert = require('assert');
const { loadGame } = require('./game-runtime');

// 固定一座无坡的靶场。只停住陪测车驾驶员，扳机、后坐、散布、供能和命中均走正式战斗步。
function exercise(SA, api) {
  const catalog = SA.S.Blueprints, debug = SA.Battle.debug;
  const presets = catalog.presets(), car = i => catalog.wingman(presets[i - 1]);
  assert.strictEqual(presets.length, 8);
  for (const preset of presets) assert(SA.V.stats(catalog.wingman(preset)).canDeploy, preset.name);
  // 车间允许把顶枪反装到锅炉后面。它暂时不能开火，分享、导入后仍要保留原件、朝向和炮组。
  {
    const v = car(5), top = v.body[6][5];
    Object.assign(top, { facing: -1, group: 1, autoDefend: false });
    SA.V.setWeaponOrder(v, SA.V.weaponGroups(v).map(g => g.id));
    const layout = SA.V.layout(v), copy = SA.V.decode(catalog.share({ name: v.name, ...layout }));
    assert.strictEqual(JSON.stringify(SA.V.layout(copy)), JSON.stringify(layout), '分享时丢失了被遮挡的顶枪或同号前后组');
    assert(SA.V.directFireBlocked(copy, top.id, 6, 5, copy.body[6][5]));
  }
  function start(n, seed = 48, terrain = 'flat') {
    const b = debug.startSeeded({ mode: 'friendly', terrain, sandboxVehicle: typeof n === 'number' ? car(n) : n,
      enemyVehicle: car(2), mobs: [] }, seed);
    b.replayDriver = () => {};
    debug.place('p', 700); debug.place('e', 2100);
    return b;
  }
  function tick(b, count) { for (let n = 0; n < count && !b.done; n++) api.step(1 / 60); }

  // 同阵营可以各自朝向。车身反向后，正装炮打左、反装炮打右，哨戒仍按炮在车上的安装位置分工。
  {
    const primary = car(5);
    const ally = car(2);
    const enemy = car(2);
    const roster = {
      allies: [{ vehicle: primary, facing: -1 }, { vehicle: ally, facing: 1 }],
      enemies: [{ vehicle: enemy, facing: 1 }],
    };
    const state = debug.startSeeded({ mode: 'friendly', terrain: 'flat', mobs: [], ...roster }, 48);
    assert.equal(state.p.facing, -1);
    assert.equal(state.allies[1].facing, 1);
    assert.equal(state.e.facing, 1);
    assert(api.isP(state.p) && api.isP(state.allies[1]) && !api.isP(state.e));
    debug.place('p', 700);
    debug.place('e', 2100);
    for (const mount of [-1, 1]) {
      const weapon = state.p.weapons.find(item => !item.blocked && SA.V.facingOf(item.cell) === mount);
      const shot = api.launch(state.p, weapon, 0, 0);
      const direction = state.p.facing * mount;
      assert.equal(Math.sign(shot.vx), direction);
      assert(!api.aimAngle(state.p, weapon, shot.x + 370 * direction, shot.y).behind);
      assert(api.aimAngle(state.p, weapon, shot.x - 370 * direction, shot.y).behind);
    }
    const rearGun = state.p.weapons.find(item => item.cell.facing === -1);
    const right = state.bridge.bounds(state.p).right;
    const soldier = state.bridge.spawnMob({ kind: 'soldier', x: right + 360, spawnSide: 'right' });
    assert(soldier);
    assert.equal(state.mobSystem.aim(state.p, rearGun, 'mechanical')?.mob, soldier);
    const replay = debug.playback({ p: primary, e: enemy, seed: 48, terrain: 'flat', ...roster });
    assert.equal(replay.state.p.facing, -1);
    assert.equal(replay.state.allies[1].facing, 1);
    assert.equal(replay.state.e.facing, 1);
    replay.dispose();
    assert.throws(() => debug.playback({
      p: primary, e: enemy, seed: 48, allies: [{ vehicle: primary, facing: 0 }],
    }), /facing/);
  }

  // 全车只有一门反装炮。先放尾部装甲验证遮挡，再卸下装甲实射，检查炮弹和车体沿相反方向运动。
  for (const sign of [-1, 1]) {
    const v = car(2);
    if (sign < 0) {
      const gun = v.body[8][8];
      v.body[8][8] = null; v.body[8][1] = gun; gun.facing = -1;
      v.body[8][0] = SA.newCell('armor');
      assert(SA.V.directFireBlocked(v, gun.id, 8, 1, gun));
      v.body[8][0] = null;
      assert(!SA.V.directFireBlocked(v, gun.id, 8, 1, gun));
    }
    const b = start(v), cam = b.cam;
    b.aimScreen = [(700 + sign * 370 - cam.x) * cam.z, (570 - cam.y) * cam.z];
    b.keys.tap = true; tick(b, 1);
    assert(b.shots[0].vx * sign > 0 && b.p.vx * sign < 0 && b.p.events.fire === 1);
  }

  // 同一辆车上的前后双联机枪共享型号。按组接管期间不许尾炮自己扣扳机，交还后才允许哨戒。
  {
    const b = start(5), p = b.p, w = p.weapons.find(w => w.cell.facing === -1), key = SA.V.groupKey(w.cell);
    const x = b.bridge.bounds(p).left - 500;
    p.sel = key;
    b.bridge.spawnMob({ kind: 'soldier', x, spawnSide: 'left' });
    tick(b, 18);
    assert.strictEqual(w.guardMode, 'manual');
    assert.strictEqual(p.events.fire, 0);
    p.sel = 'group1'; b.fireMode = 'hold'; tick(b, 10);
    assert.strictEqual(p.events.fire, 0);
    b.fireMode = 'manual'; p.heat = p.heatMax * 0.96; tick(b, 10);
    assert.strictEqual(p.events.fire, 0);
    p.heat = 0; tick(b, 24);
    assert(w.guardMode === 'mechanical' && p.events.fire > 0);
    p.sel = key; debug.damage('p', w.r, w.c, w.layer, 10000);
    tick(b, 1);
    assert(!p.weapons.some(g => g.key === w.key) && p.sel !== key);
  }
  {
    const b = start(5), p = b.p;
    b.bridge.spawnMob({ kind: 'soldier', x: b.bridge.bounds(p).left - 495, spawnSide: 'left' });
    const boilers = [];
    SA.V.each(p.v, (c, r, col, layer) => { if (SA.MODULES[c.id].supply) boilers.push([r, col, layer]); });
    for (const args of boilers) debug.damage('p', ...args, 10000);
    tick(b, 45);
    assert(!p.supply && p.events.fire === 0);
  }

  // 取坡面真实法线。垂直跨越锅口才触发三倍伤害，厚唇、侧壁、上行弹和过宽弹丸均不能钻入锅中。
  {
    const b = start(4, 12, 'tower'), m = b.bridge.spawnMob({ kind: 'cauldron', x: 260 });
    assert(m && Math.abs(m.angle) > 0.02);
    const trace = (u, v, U, V, r = 2) => {
      // 沿同一底图位置取样，厚唇、腔深和过宽弹丸随本只锅的真实倍率一起变化。
      u *= m.zoom; v *= m.zoom; U *= m.zoom; V *= m.zoom; r *= m.zoom;
      const c = Math.cos(m.angle), s = Math.sin(m.angle);
      return b.mobSystem.trace(m.x + u * c - v * s, m.y + u * s + v * c,
        m.x + U * c - V * s, m.y + U * s + V * c, r)?.result;
    };
    assert(trace(0, -95, 0, -12).rim);
    assert(!trace(27, -95, 27, -12).rim);
    assert(!trace(-60, -62, 60, -54, 1).rim, '掠过锅口后只应撞到对侧锅唇');
    assert(!trace(-96, -22, 0, -22).rim);
    assert(!trace(0, -18, 0, -90).rim);
    assert(!trace(0, -95, 0, -12, 26).rim);
    const soldier = b.bridge.spawnMob({ kind: 'soldier', x: m.x + 45 });
    assert.strictEqual(b.mobSystem.strike(m, 31, 'rim'), 93);
    assert(m.dead && soldier.dead && b.mobStats.rim === 1);
  }

  // 蓝雾每辆车只补一次。碎件不复活，水、温度、微修各有独立量纲。时间推进后不应残留雾或地雷。
  {
    const b = start(5), p = b.p, box = b.bridge.bounds(p);
    const cart = b.bridge.spawnMob({ kind: 'supply_cart', x: box.right + 32 });
    const cells = []; SA.V.each(p.v, c => cells.push(c));
    cells[0].hp = 0; cells[1].hp -= 17;
    const hp = cells[1].hp;
    p.heat = 68 * p.heatCapacity; p.water = 0.1 * p.waterMax;
    b.mobSystem.strike(cart, 100, 'crush', { from: p });
    b.mobSystem.step(1 / 60); b.mobSystem.step(1 / 60);
    assert.strictEqual(b.mobStats.supplies, 1);
    assert.strictEqual(cells[0].hp, 0); assert.strictEqual(cells[1].hp, hp + 9);
    assert(Math.abs(p.heat / p.heatCapacity - 43) < 1e-7 && Math.abs(p.water / p.waterMax - 0.4) < 1e-7);
    b.bridge.spawnMob({ kind: 'sapper_hound', x: box.right + 166 });
    tick(b, 72);
    assert.strictEqual(b.mobMines.length, 1);
    b.bridge.place(p, b.mobMines[0].x); tick(b, 48);
    assert(b.mobStats.damage > 0 && !b.mobMines.length);
    tick(b, 300); assert(!b.mobMists.length);
  }

  // 逐个物种经过真实固定步。吊舱落地释放一至两兵，半空击毁则只能留下坠落物。
  for (const kind of Object.keys(SA.BattleMobs.types)) {
    const b = start(2), m = b.bridge.spawnMob({ kind, x: 1090 });
    assert(m, kind);
    tick(b, 120);
    assert([m.x, m.y, m.hp, m.angle, m.vx, m.vy].every(Number.isFinite), kind);
    if (kind === 'paratroop_pod') {
      tick(b, 480);
      assert(b.mobStats.spawned >= 2 && b.mobStats.spawned <= 3);
    }
  }
  {
    const b = start(2), pod = b.bridge.spawnMob({ kind: 'paratroop_pod', x: 1090 });
    b.mobSystem.strike(pod, 60, 'bullet');
    tick(b, 95);
    assert.strictEqual(b.mobStats.spawned, 1); assert(!b.mobs.length);
    b.mobSystem.attach(b.e, [{ kind: 'soldier', at: 0.3, every: 0.5 }, { kind: 'crawler', hpBelow: 0.8 }]);
    tick(b, 30); assert.strictEqual(b.mobStats.escort, 1);
    b.e.surrendered = true; tick(b, 60); assert.strictEqual(b.mobStats.escort, 1);
    b.e.surrendered = false; b.e.dead = true;
    b.mobSystem.step(1 / 60); assert.strictEqual(b.mobStats.escort, 1);
  }

  // 同一批种子用三组实弹靶。遇到失误照实累计，不能只选一颗命中种子证明有效。
  const matrix = {};
  function duel(scene, n) {
    const row = matrix[scene + n] = { kills: 0, damage: 0, air: 0, rim: 0, shots: 0, spread: 0, seconds: 0 };
    for (let seed = 1; seed <= 16; seed++) {
      const b = start(n, seed), box = b.bridge.bounds(b.p);
      b.onEvent = (type, d) => {
        if (type !== 'fire' || !d.p) return;
        row.shots++; row.spread += d.spread;
        if (scene === 'rear') assert.strictEqual(d.mode, n === 6 ? 'copilot' : 'mechanical');
      };
      if (scene === 'rear') {
        b.bridge.spawnMob({ kind: 'flank_spider', spawnSide: 'left', x: box.left - 505 });
        b.bridge.spawnMob({ kind: 'sapper_hound', spawnSide: 'left', x: box.left - 565 });
      } else if (scene === 'sky') {
        b.bridge.spawnMob({ kind: 'gyro_drone', x: box.right + 190 });
        b.bridge.spawnMob({ kind: 'paratroop_pod', x: box.right + 280 });
      } else {
        b.fireMode = 'auto';
        b.bridge.spawnMob({ kind: 'cauldron', x: box.right + 430 });
      }
      for (let i = 0; i < (scene === 'pot' ? 780 : 560) && !b.done; i++) {
        api.step(1 / 60);
        if (b.mobStats.kills && !b.mobs.some(m => !m.falling)) break;
      }
      for (const key of ['kills', 'damage', 'air', 'rim']) row[key] += b.mobStats[key];
      row.seconds += b.t;
    }
    row.spread = +(row.spread / (row.shots || 1)).toFixed(3);
    row.damage = +row.damage.toFixed(2); row.seconds = +row.seconds.toFixed(2);
    return row;
  }
  const bare = duel('rear', 2), back = duel('rear', 5), pair = duel('rear', 6);
  assert(back.damage < bare.damage / 2 && back.kills >= 22, JSON.stringify(matrix));
  assert(pair.spread < back.spread && pair.kills >= back.kills && pair.seconds < back.seconds, JSON.stringify(matrix));
  assert(duel('sky', 2).air === 0 && duel('sky', 5).air >= 28, JSON.stringify(matrix));
  assert(duel('pot', 4).rim >= 2 * duel('pot', 1).rim && matrix.pot4.rim >= 9, JSON.stringify(matrix));

  // 只读视觉旁观者不能改变随机序列、命中、胜负、材料和最终逐件耐久。
  const replay = (field, observe) => {
    const gauntlet = SA.Gauntlet.plan(field);
    return SA.Battle.simulate({ p: car(5), e: gauntlet.vehicles.at(-1).vehicle, wingman: presets[3],
      gauntlet, terrain: field, seed: 48, onEvent: observe, returnVehicle: true });
  };
  for (const field of ['parade', 'channel']) {
    const original = replay(field);
    let notices = 0;
    assert.deepStrictEqual(replay(field, (type, d) => {
      if (type === 'mob' && d.action === 'spawn') notices++;
    }), original);
    assert.strictEqual(notices, original.mobStats.spawned);
  }
  return matrix;
}


/** 用独立游戏 VM 和内存存储覆盖炮向字段链，不触碰玩家浏览器存档。 */
function run() {
  let api;
  const { SA, context } = loadGame({ battleView(hooks) { api = hooks; } }), memory = new Map();
  context.localStorage = {
    getItem: key => memory.get(key) || null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: key => memory.delete(key),
  };
  SA.S.reset();

  const v = SA.S.starterVehicle();
  v.body[8][8] = null;
  v.body[8][6] = { ...SA.newCell('mg_s'), facing: -1, group: 2, autoDefend: false };
  const saved = SA.V.battleCopy(v), layout = SA.V.layout(v);
  const controlAt = car => car.body[8][6];
  assert.deepEqual(SA.V.fireControl(controlAt(saved)), { facing: -1, group: 2, autoDefend: false });
  assert.deepEqual(layout.cells.find(x => x.part === 'mg_s'),
    { row: 8, col: 6, part: 'mg_s', facing: -1, group: 2, autoDefend: false });
  assert.deepEqual(SA.V.fireControl(controlAt(SA.V.fromLayout('布局', layout))), { facing: -1, group: 2, autoDefend: false });
  assert.deepEqual(SA.V.fireControl(controlAt(SA.V.decode(SA.V.encode(v)))), { facing: -1, group: 2, autoDefend: false });
  assert.deepEqual(SA.V.fireControl(controlAt(SA.V.fromCells('完整清单', [[0, 8, 6, 'mg_s', 1, 0, { f: -1, group: 2, autoDefend: false }]]))),
    { facing: -1, group: 2, autoDefend: false });

  // 独立构造新码，侧炮按型号自行选层。缺字段时默认朝前，显式关闭的后炮防卫须原样保留。
  const sa3 = cells => 'SA3:' + Buffer.from(JSON.stringify({ name: '侧炮', cells })).toString('base64');
  const front = { row: 8, col: 8, part: 'side_cannon' };
  const rear = { ...front, col: 6, facing: -1, group: 3, autoDefend: false };
  const pair = SA.V.decode(sa3([front, rear]));
  assert(pair && SA.V.facingOf(pair.side[8][8]) === 1);
  assert.deepEqual(SA.V.fireControl(pair.side[8][6]), { facing: -1, group: 3, autoDefend: false });
  assert.deepEqual(SA.V.fireControl(SA.V.decode(SA.V.encode(pair)).side[8][6]),
    { facing: -1, group: 3, autoDefend: false });
  assert.strictEqual(SA.V.decode(sa3([{ ...rear, part: 'boiler_s' }])), null, '非武器模块不能携带炮控字段');

  // 默认朝前的武器不带额外字段，朝前和朝后同型号必须占用不同组键。
  const plain = SA.S.starterVehicle(), plainData = JSON.parse(Buffer.from(SA.V.encode(plain).slice(4), 'base64').toString());
  const plainVariant = plainData.cells.find(x => x.part === 'mg_s');
  assert(!('facing' in plainVariant || 'group' in plainVariant || 'autoDefend' in plainVariant));
  const sameType = [
    { cell: { id: 'mg_s' }, blocked: false },
    { cell: { id: 'mg_s', facing: -1 }, blocked: false },
    { cell: { id: 'cannon_s', group: 2 }, blocked: false },
  ];
  assert.deepStrictEqual(sameType.map(w => SA.V.groupKey(w.cell)), ['mg_s', 'mg_s_rear', 'group2']);
  const crew = SA.V.crewPlan(sameType, 1, null);
  assert(crew.groups.includes('mg_s_rear') && !crew.automatic.includes('mg_s_rear') && crew.guardWeapons.length === 1 && crew.guardWeapons[0] === sameType[1]);
  assert(crew.groups.includes('group2'));

  // 实物复用时炮控指令来自目标蓝图。省略字段会清掉旧后炮标记。
  const live = SA.S.d.vehicle;
  const mg = (() => { let found; SA.V.each(live, (cell, r, c, layer) => { if (cell.id === 'mg_s') found = { cell, r, c, layer }; }); return found; })();
  mg.cell.facing = -1; mg.cell.group = 3; mg.cell.autoDefend = false;
  const target = SA.V.layout(live);
  const item = target.cells.find(x => x.part === 'mg_s');
  delete item.facing; delete item.group; delete item.autoDefend;
  const plan = SA.S.Blueprints.plan(target);
  assert(!plan.blocked.length && SA.S.Blueprints.applyPlan(plan), '清除旧炮控字段的蓝图未能应用');
  let applied;
  SA.V.each(SA.S.d.vehicle, cell => { if (cell.id === 'mg_s') applied = cell; });
  assert(applied && SA.V.facingOf(applied) === 1 && applied.group == null && applied.autoDefend == null);

  // 自动车库保留最近五台不同构筑，改名不占新位置。旧玩家可用自己的近期构筑，不可通过跨档或改来源套用开发车。
  const catalog = SA.S.Blueprints;
  SA.nav = SA.go = SA.UI.topbar = () => {};
  for (let i = 0; i < 6; i++) {
    const car = SA.S.starterVehicle();
    car.name = '车' + i;
    SA.V.each(car, c => { if (SA.isGun(c.id)) { c.group = 1 + i % 3; c.autoDefend = i < 3; } });
    assert(catalog.remember(car));
    if (i === 5) { car.name = '改名'; assert(catalog.remember(car)); }
  }
  SA.S.reset();
  assert.strictEqual(catalog.recent().map(bp => bp.name).join(), '改名,车4,车3,车2,车1');
  assert(!catalog.presets().length);
  const original = JSON.stringify(SA.S.d);
  assert(catalog.wingman(catalog.candidates()[0]));
  assert.strictEqual(JSON.stringify(SA.S.d), original);
  SA.dev.unlockAll();
  const dev = catalog.presets()[7];
  assert(!catalog.remember(catalog.wingman(dev)));
  SA.S.reset();
  assert(!catalog.wingman(dev) && !catalog.wingman({ ...dev, source: 'mine' }));
  assert(!catalog.wingman({ layout: { cells: [{ row: 7, col: 7, part: 'mg_s', group: 6 }] }, name: '' }));
  SA.dev.unlockAll();
  const matrix = exercise(SA, api);
  return { matrix, sa3: true, layout: true, fromCells: true, copy: true, groupKeys: crew.groups, blueprintCleared: true };
}
module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
