// 新赛道的实心边界。几何夹具验证切线、门窗、遮蔽和同一步先后顺序，实车对局独立验证扣弹及伤害。
// 运行 node tools/terrain-cover-check.js。浏览器用 ?feel=1&terrain=wall 检查平台两侧。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const mid = 640, floor = 648, dt = 1 / 60;
const near = (a, b, eps = 1e-5) => assert(Math.abs(a - b) < eps, a + ' ≠ ' + b);

function boundaries({ SA, start, rig, debug, g }) {
  const b = start('wall', rig(false), rig(false));
  const wall = b.ter.solids[0], top = floor - g * 1.5;
  near(wall.x1 - wall.x0, g / 2);
  near(wall.y0, top);
  const cast = (x, y, u, v, r = 0) => debug.sweep(x, y, u, v, r);
  for (const dir of [1, -1]) {
    const face = mid - dir * g / 4, x = mid - dir * 160, u = mid + dir * 160;
    const hit = cast(x, 612, u, 612);
    assert.equal(hit.result.cover, wall);
    near(hit.x, face); near(hit.t, 148 / 320);
    assert(cast(mid, 612, x, 612).inside);
    assert(!cast(face, 612, x, 612), '贴边向外没有离开');
    assert(!cast(face, 612, x, 612, 3), '炮口向外离开仍被自己的接触面挡住');
    assert.equal(cast(face, 612, u, 612).t, 0);
    assert.equal(cast(face, 612, face, 610).t, 0);
    assert(!cast(x, top - 3.01, u, top - 3.01, 3));
    const graze = cast(x, top - 3, u, top - 3, 3);
    near(graze.x, face); near(graze.y, top);
    const corner = cast(x, top - 2, u, top - 2, 3);
    near(corner.t, (148 - Math.sqrt(5)) / 320);
    assert.equal(cast(x, floor - 10, face, floor).result, 'ground', '地面和墙根等距');
    assert.equal(cast(x, floor - 10, x, floor + 20).result, 'ground');
    assert(!cast(x, floor, x, floor - 15), '贴地离开');
    const y = 610;
    debug.place(dir > 0 ? 'e' : 'p', face + dir * g);
    const side = dir > 0 ? 'e' : 'p';
    assert(debug.sweep(x, y, u, y, 0, side)?.result.cover, '墙与车同距时须先撞墙');
    debug.place(side, face + dir * (g - 2));
    const exposed = debug.sweep(x, y, u, y, 0, side);
    assert(exposed.result.layer, '伸出墙面的车头没有受击');
    near(exposed.x, face - dir * 2);
  }
  // 孔洞只是截面之间的空隙。故意使用一个子步就能跨过的窄条，验证整段而非终点采样。
  const spec = SA.Terrain.create('wall', mid, floor).def;
  spec.solids = [{ x: 24, w: 0.05, h: 0.5 }, { x: 24, w: 0.05, base: 1.5, h: 0.5 }];
  start(spec, rig(false), rig(false));
  for (const dir of [1, -1]) {
    const a = mid - 6 * dir, z = mid + 6 * dir;
    assert(cast(a, floor - 12, z, floor - 12, 1).result.cover);
    assert(!cast(a, floor - 48, z, floor - 48, 3), '空窗被填死');
    assert(cast(a, floor - 90, z, floor - 90, 1).result.cover);
  }
  const q = start('quarry', rig(false), rig(false));
  for (const dir of [1, -1]) {
    const crest = mid - dir * 10 * g;
    const hit = cast(crest - dir * 350, 574, crest + dir * 350, 574, 2);
    assert.equal(hit.result, 'ground');
    near(hit.y, q.ter.at(hit.x));
    const cx = crest - dir * 350 + dir * hit.t * 700;
    near(Math.hypot(cx - hit.x, 574 - hit.y), 2);
  }
}


// 每辆靶车有独立动力。发射车在同一挂点装测距棱镜，慢炮正常收圈，快枪保留首发散布。
function arsenal({ SA, debug, part, start }, id, dir, field = 'wall', left = 540, right = 740, offset = 15) {
  const toVehicle = cells => SA.V.fromCells('', cells.map(p => [0, ...p, p[2] === 'flamer' ? 4 : 2]));
  const chassis = [[10, 6, 'track'], [10, 8, 'track']];
  const target = toVehicle([...chassis, [8, 8, 'boiler'], [8, 6, 'cockpit'], [7, 7, 'mg_s']]);
  const cells = [...chassis, [8, 6, 'boiler'], [7, 6, 'helmet'], [7, 7, 'tank_s'], [6, 6, 'plate']];
  if (id === 'side_cannon') cells.push([8, 8, 'armor_heavy']);
  else cells.push([10 - SA.fp(id).h, 8, id]);
  const v = toVehicle(cells);
  if (id === 'side_cannon') v.side[8][8] = SA.newCell(id, 2);
  v.side[6][6] = SA.newCell('boss_lens', 4);
  for (const car of [v, target]) assert(SA.V.stats(car).canDeploy, id + SA.V.stats(car).problems.join('、'));
  const b = start(field, dir > 0 ? v : target, dir > 0 ? target : v);
  const side = dir > 0 ? 'p' : 'e', other = dir > 0 ? 'e' : 'p', s = b[side], o = b[other];
  const pos = x => mid + (x - mid) * dir;
  debug.place(side, pos(left));
  debug.place(other, pos(right));
  const boiler = part(other, 'boiler'), aim = [boiler.xy[0], boiler.xy[1] + offset];
  const w = s.weapons[0], hits = [], fire = [], damage = [];
  assert.equal(w.cell.id, id);
  assert(!w.blocked && s.prism);
  b.onEvent = (type, e, t) => {
    if (type === 'impact') hits.push({ ...e, t });
    if (type === 'fire') fire.push({ ...e, t });
    if (type === 'hit') damage.push({ ...e, t });
  };
  b.replaySeat = s;
  b.replayDriver = car => {
    if (s !== car) return;
    b.aim = aim;
    s.sel = id;
    s.fireHeld = false;
  };
  debug.step(1.5);
  const trace = () => debug.trace(side, 0, ...aim);
  function shoot(count = 1, duration = 6) {
    const prev = b.replayDriver;
    b.replayDriver = car => { prev(car); if (s === car) s.fireHeld = s.events.fire < count; };
    for (let i = 0; i < duration * 60 && !b.done; i++) {
      debug.step(dt);
      if (s.events.fire >= count && !b.shots.length) break;
    }
    b.replayDriver = prev;
    assert(s.events.fire >= count, id + ' 未按预期发射');
  }
  return { b, s, o, side, other, w, pos, aim, boiler, fire, hits, damage, shoot, trace };
}

// 发射时从耳轴开始走完整段炮管。侧挂炮管长 48 像素，是履带和四足可用的最长一根。
function gunports(env) {
  const { debug, SA } = env;
  const max = Math.max(...Object.entries(SA.MODULES).filter(([id, m]) => m.blen && !SA.isBipedOnly({ id })).map(([, m]) => m.blen));
  assert.equal(SA.MODULES.side_cannon.blen, max);
  const pairs = [];
  for (const dir of [1, -1]) {
    for (const left of [540, 575, 596, 610, 622, 634, 669]) {
      const a = arsenal(env, 'side_cannon', dir, 'wall', left, 820);
      const { s, pos, w, fire, hits } = a, pr = a.trace(), heat = s.heat;
      const [mx] = debug.muzzle(a.side);
      if (left === 575) assert(Math.abs(mx - mid) < 12);
      if (left === 596) assert((mx - mid) * dir > 12);
      a.shoot();
      assert.equal(fire.length, 1);
      assert.equal(hits.length, 1);
      assert(s.timers[w.key] > 0 && s.heat > heat);
      assert.equal(!!fire[0].obstructed, left >= 575 && left <= 622);
      const hit = hits[0];
      near(hit.x, pr.end[0]); near(hit.y, pr.end[1]);
      if (left < 634) {
        assert(!hit.car && !pr.hit && !s.events.hit);
        assert.equal(hit.terrain, 'brick');
        assert.equal(hit.blocker, pr.blocker);
        assert.equal(hit.inside, left === 622);
        near(hit.x, left === 622 ? mid : pos(628));
        assert.equal(s.events.terrainBlock, 1);
      } else assert(hit.car && hit.damage > 0 && pr.hit && !s.events.terrainBlock);
      pairs.push([dir, left, hit.id || hit.terrain]);
    }
    // 两车同在墙前、同在墙后或分处两侧。真实射线抬高后，炮弹与迫击炮都能越过墙顶。
    for (const [id, left, right, dy] of [['cannon_s', 360, 550, 15], ['cannon_s', 730, 920, 15],
      ['cannon_m', 500, 780, -15], ['mortar_s', 540, 740, 15]]) {
      const a = arsenal(env, id, dir, 'wall', left, right, dy), pr = a.trace();
      a.shoot();
      assert(pr.hit && a.hits[0]?.damage > 0);
      near(pr.end[0], a.hits[0].x); near(pr.end[1], a.hits[0].y);
    }
  }
  return pairs.length;
}

// 窗口的高度由两块实心砖的间距给出，射穿的每一发仍要逐格检查目标。
function opening(SA, top = 583) {
  const field = SA.Terrain.create('wall', mid, floor).def;
  field.solids = [{ x: 24, w: 0.25, h: 54 / 48, group: 1 },
    { x: 24, w: 0.25, base: (floor - top) / 48, h: 1.6, group: 1 }];
  return field;
}

function streams(env) {
  const { SA, debug } = env, split = [];
  for (const dir of [1, -1]) {
    for (const [id, count] of [['mg_s', 10], ['steamjet', 5], ['flamer', 5], ['water_cannon', 1],
      ['harpoon', 1], ['scatter_gun', 7]]) {
      const a = arsenal(env, id, dir, 'wall', 540, 710), before = JSON.stringify(a.b.ter.solids);
      const { s, o, b, hits, boiler, w } = a;
      assert.equal(a.trace().blocked, 'cover');
      a.shoot(count);
      assert.equal(s.events.fire, count);
      assert.equal(hits.length, count);
      assert(hits.every(e => e.terrain === 'brick' && e.face === -dir));
      assert.equal(s.events.terrainBlock, count);
      assert.equal(o.taken, 0);
      assert(!s.tether && !o.v.body[boiler.r][boiler.c].quench);
      assert.equal(before, JSON.stringify(b.ter.solids));
      if (w.m.quenchTime) {
        near(b.streams[0].tx, a.pos(628));
        near(b.streams[0].ty, hits[0].y);
      }
      if (w.m.heatToEnemy) {
        assert(b.mists.length > 0);
        for (let i = 0; i < 90; i++) {
          debug.step(dt);
          assert(b.mists.every(m => (m.x - mid) * dir < -12));
          assert.equal(o.mistHeat + o.mistAmbientKw + o.mistBlind, 0);
        }
      }
      const open = arsenal(env, id, dir, opening(SA), 540, 710);
      assert(open.trace().hit);
      open.shoot(count);
      debug.step(0.2);
      if (id === 'water_cannon') {
        assert(open.o.v.body[open.boiler.r][open.boiler.c].quench > 0);
        assert.equal(open.o.taken, 0);
      } else assert(open.o.taken > 0);
      if (w.m.heatToEnemy) assert(open.o.mistHeat > 0);
      if (id === 'scatter_gun') {
        const blocked = open.hits.filter(h => h.terrain).length;
        assert.equal(open.hits.length, count);
        assert(blocked > 0 && blocked < count);
        split.push(blocked);
      }
    }
    // 排炮同一轮扣扳机，仍按原间隔逐发出膛，四发均需独立落地。
    const rack = arsenal(env, 'rocket_rack', dir);
    // 增程延长高抛飞行，仍等齐完整转炮、四发间隔和最大航时后核对逐发命中。
    const duration = Math.max(6, (90 - rack.w.m.elev[0]) / rack.w.m.slew + rack.w.m.windup +
      2 * rack.w.m.v / (SA.K.GRAVITY * rack.w.m.g) + 3 * rack.w.m.salvoGap + 0.5);
    rack.shoot(4, duration);
    assert.equal(rack.fire.length, 1);
    assert.equal(rack.hits.length, 4);
    assert(rack.hits.every((hit, i) => hit.car && (!i || hit.t > rack.hits[i - 1].t)));
  }
  assert.equal(split[0], split[1]);
  return split;
}

// 只在边界夹具中放入一发已在空中的炮弹。其余出膛、热量与散布由上面的真实操作对照。
function flying(SA, b, s, o, id, dir, x, y, targets = [o]) {
  const weaponCell = SA.newCell(id, 5), weapon = SA.mod(weaponCell);
  b.shots.push({ from: s, to: o, targets, weapon, weaponCell, big: true, dmg: weapon.dmg,
    x, y, originX: x, originY: y, vx: dir * weapon.v, vy: 0, g: SA.K.GRAVITY * weapon.g });
}

// 同车一组抬高弹心，避免穿出后先擦到履带。另测原来的低射线。
// 前车首件完全破碎时，实心部分可以位于车内，也可以位于两辆车之间。两者均沿同一条贯穿线截断。
function breach({ SA, debug, rig }, dir, wall, rear, low = false) {
  const cells = rear
    ? [[10, 6, 'track'], [8, 6, 'boiler_s'], [8, 7, 'helmet'], [9, 7, 'mg_s'], [7, 7, 'plate']]
    : [[10, 6, 'track'], [10, 8, 'track'], [8, 6, 'boiler'], [9, 8, 'helmet'], [8, 8, 'mg_s'],
      [9, 9, 'plate'], [8, 9, 'plate']];
  const front = SA.V.fromCells('', cells.map(p => [0, ...p, 1]));
  assert(SA.V.stats(front).canDeploy);
  const terrain = SA.Terrain.create('wall', mid, floor).def;
  if (rear) terrain.solids[0].h = 3;
  if (!wall) terrain.solids = [];
  const v = [rig(false)], squad = rear ? [front, front] : [front];
  const b = debug.startSeeded({ mode: 'friendly', terrain, allies: dir > 0 ? v : squad, enemies: dir > 0 ? squad : v }, 48);
  b.p.isAI = true;
  b.replayDriver = () => {};
  const side = dir > 0 ? 'p' : 'e', other = dir > 0 ? 'e' : 'p', pos = x => mid + (x - mid) * dir;
  debug.place(side, pos(350));
  debug.place(other, pos(rear ? 558 : 664));
  if (rear) debug.place(other, pos(722), 1);
  const hits = [], damage = [];
  b.onEvent = (key, h) => {
    if (key === 'impact') hits.push(h);
    if (key === 'hit') damage.push(h);
  };
  const targets = dir > 0 ? b.enemies : b.allies;
  flying(SA, b, b[side], b[other], 'cannon_heavy', dir, pos(464), rear ? 539 : low ? 588 : 578, targets);
  debug.step(0.5);
  return { hits, damage, back: targets[1]?.taken };
}
// 入射面和背面等距布置同一辆靶车。炮管内起爆与已在内部的弹丸都不能向任一侧泄出爆风。
function explosions(env) {
  const { SA, debug } = env;
  for (const dir of [1, -1]) {
    for (const right of [566, 714]) for (const x of [619, 640]) {
      const a = arsenal(env, 'mg_s', dir, 'wall', 400, right);
      flying(SA, a.b, a.s, a.o, 'cannon_giant', dir, a.pos(x), 587);
      debug.step(0.25);
      assert.equal(a.hits[0].terrain, 'brick');
      assert.equal(a.hits[0].inside, x === 640);
      assert.equal(a.o.taken > 0, x === 619 && right === 566);
      assert(a.damage.every(e => e.source === 'splash'));
    }
    const inside = arsenal(env, 'mortar_s', dir, 'wall', 628, 740);
    const heat = inside.s.heat;
    inside.shoot();
    assert(inside.fire[0].obstructed && inside.hits[0].inside);
    near(inside.hits[0].x, mid);
    assert(inside.s.timers[inside.w.key] > 0 && inside.s.heat > heat && !inside.o.taken);
    const low = breach(env, dir, true, false, true);
    assert.equal(low.hits[1].id, 'track', '穿出后不能跳过紧邻的履带');
    for (const rear of [false, true]) {
      const stopped = breach(env, dir, true, rear), through = breach(env, dir, false, rear);
      assert.equal(stopped.hits[0].armor, 'through');
      assert.equal(stopped.hits[1].terrain, 'brick');
      assert.equal(stopped.damage.length, 1);
      assert.equal(stopped.damage[0].damage, through.damage[0].damage);
      assert(through.damage.some(h => h.source === 'through' && h.damage > 0));
      if (rear) {
        assert(!stopped.back && through.back > 0);
        assert((through.hits[1].x - mid) * dir > 12, '贯穿弹火花应落在后车');
      }
    }
  }
}

// 同种子驶过、倒回，再在墙心撞上另一辆车。墙体不进入动力、车体碰撞或近战的受击列表。
function passage({ SA, rig, start, debug }, dir, wall, melee) {
  const terrain = SA.Terrain.create('wall', mid, floor).def;
  if (!wall) terrain.solids = [];
  const ram = SA.V.fromCells('', [[10, 6, 'track'], [10, 8, 'bucket'], [8, 6, 'boiler'],
    [7, 6, 'helmet']].map(p => [0, ...p, 2]));
  assert(SA.V.stats(ram).canDeploy, SA.V.stats(ram).problems.join('、'));
  const car = melee ? ram : rig(false), b = start(terrain, car, car);
  const side = dir > 0 ? 'p' : 'e', other = dir > 0 ? 'e' : 'p';
  const s = b[side], o = b[other], states = [], hits = [];
  debug.place(side, mid - dir * 275);
  debug.place(other, mid + dir * (melee ? 275 : 795));
  b.onEvent = (type, e) => { if (type === 'ram') hits.push([e.x, e.y]); };
  b.replayDriver = car => { car.dir = car === s ? (melee || b.t < 5 ? dir : -dir) : melee ? -dir : 0; };
  for (let i = 0; i < (melee ? 300 : 630) && !b.done; i++) {
    debug.step(dt);
    states.push([(s.pivX - mid) * dir, s.vx, s.taken, o.taken, s.heat, o.heat]);
  }
  return { states, hits };
}
// 用真实鱼叉先牵住前车，再把它放到墙后。穿过宽窗的绳保留，穿过实心部分的绳必须先断再结算。
function contact(env) {
  const { SA, debug } = env;
  for (const dir of [1, -1]) {
    for (const window of [false, true]) {
      const a = arsenal(env, 'harpoon', dir, window ? opening(SA, 568) : 'wall', 340, 520);
      a.shoot();
      assert(SA.Battle.tetherState(a.side));
      debug.place(a.other, a.pos(724));
      assert.equal(!!SA.Battle.tetherState(a.side), window);
      debug.step(dt);
      assert.equal(!!a.s.tether, window);
      assert.equal(Math.abs(a.s.tetherPullVx) > 0, window);
      assert.equal(Math.abs(a.o.tetherPullVx) > 0, window);
    }
    for (const melee of [false, true]) {
      const a = passage(env, dir, true, melee);
      assert.deepEqual(a, passage(env, dir, false, melee));
      if (melee) {
        assert(a.hits.some(([x, y]) => Math.abs(x - mid) <= 12 && y > floor - 72));
        assert(a.states.at(-1)[3] > 0);
      } else {
        assert(!a.hits.length && !a.states.at(-1)[2]);
        assert(a.states.some(t => t[0] > 120) && a.states.at(-1)[0] < -120);
      }
    }
  }
}


// 同一轮火箭排炮从墙前驶到墙后。首发打在近侧，接着两发出膛点已入墙，末发完全离墙后命中。
function movingSalvo(env, dir) {
  const spec = env.SA.Terrain.create('wall', mid, floor).def;
  spec.solids[0].h = 3;
  // 增程后相同近靶的仰角更大，靶车后移以保留首发撞近侧、末发命中的几何条件。
  const a = arsenal(env, 'rocket_rack', dir, spec, 375, 1180);
  const prev = a.b.replayDriver;
  a.b.replayDriver = car => { prev(car); if (car === a.s) car.dir = dir; };
  a.shoot(4, 8);
  assert.equal(a.fire.length, 1);
  assert.equal(a.hits.length, 4);
  assert.equal(a.hits[0].face, -dir);
  assert(a.hits[1].inside && a.hits[2].inside && a.hits[3].car);
  assert.equal(a.s.events.terrainBlock, 3);
  assert(a.hits.every((hit, i) => !i || hit.t > a.hits[i - 1].t));
}

// 射程约束弹心，表面仍在弹心前方一个半径。用水平弦把终点放在接触前、恰好接触、接触后三处。
function rangeEnds(env, dir) {
  const { SA, debug } = env;
  for (const wall of [false, true]) for (const delta of [-0.1, 0, 0.1]) {
    const spec = SA.Terrain.create('wall', mid, floor).def;
    if (!wall) spec.solids = [];
    const a = arsenal(env, 'scatter_gun', dir, spec, 188, 780);
    const face = wall ? 628 : 732, weapon = a.w.m;
    const x = a.pos(face - 1 - weapon.range + delta);
    const sh = { from: a.s, to: a.o, weapon, weaponCell: a.w.cell, dmg: weapon.dmg,
      x, y: 588, originX: x, originY: 588, vx: dir * weapon.v, vy: 0, g: 0, range: weapon.range };
    a.b.shots.push(sh);
    debug.step(0.5);
    assert(sh.done);
    if (delta < 0) {
      assert.equal(sh.contact.key, 'range');
      near(Math.abs(sh.x - x), weapon.range);
      assert(!a.hits.length);
    } else {
      assert.equal(a.hits.length, 1);
      assert.equal(!!a.hits[0].terrain, wall);
      near(a.hits[0].x, a.pos(face));
    }
  }
  const a = arsenal(env, 'steamjet', dir, 'wall', 485, 710);
  assert.equal(a.trace().blocked, 'cover');
  a.s.water = 0;
  const pr = a.trace(), r = a.w.m.range * a.w.m.emptyFactor;
  assert.equal(pr.contact.key, 'range');
  const [x, y] = debug.muzzle(a.side);
  near(Math.hypot(pr.end[0] - x, pr.end[1] - y), r, 0.001);
  a.shoot();
  assert(!a.hits.length && !a.o.taken);
  const mist = a.b.mists[0];
  near(Math.hypot(mist.x - a.fire[0].x, mist.y - a.fire[0].y), r, 0.001);
}

// 坡面入射点沿真实法线求得。顺坡朝外的爆风可击中车辆，贴面指向坡内则在起点截停。
function slopeBlast(env, dir) {
  const { SA, debug } = env;
  const a = arsenal(env, 'mg_s', dir, 'quarry', -410, -80);
  const x = a.pos(-15), y = a.b.ter.at(x) - 15;
  // 命中时取旧坡面验证原有切线规则，命中后另验同一位置已经下陷。
  const original = a.b.onEvent;
  a.b.onEvent = (type, h, t) => {
    original(type, h, t);
    if (type !== 'impact' || h.terrain !== 'ground') return;
    near(h.y, a.b.ter.at(h.x));
    assert(!debug.sweep(h.x, h.y, h.x - dir * 35, h.y - 8));
    assert.equal(debug.sweep(h.x, h.y, h.x + dir * 35, h.y - 8).t, 0);
  };
  flying(SA, a.b, a.s, a.o, 'cannon_giant', dir, x, y);
  Object.assign(a.b.shots[0], { vx: 0, vy: 300 });
  debug.step(0.15);
  const h = a.hits[0];
  assert.equal(h.terrain, 'ground');
  assert(a.b.ter.at(h.x) > h.y);
  assert(a.damage.some(e => e.source === 'splash' && e.damage > 0));
}

function run() {
  const env = lab();
  boundaries(env);
  const barrels = gunports(env), scatterBlocked = streams(env);
  explosions(env);
  contact(env);
  for (const dir of [1, -1]) {
    movingSalvo(env, dir);
    rangeEnds(env, dir);
    slopeBlast(env, dir);
  }
  return { barrels, scatterBlocked, explosions: true, contact: true, movingSalvo: true, range: true };
}
if (require.main === module) console.log(JSON.stringify(run()));
