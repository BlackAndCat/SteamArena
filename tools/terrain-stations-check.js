// 争夺地标的独立回归。复用战斗车辆、碰撞、装填和正式固定步，不依赖浏览器存档。
'use strict';
const assert = require('node:assert/strict');
const env = require('./terrain-check').lab(), { start, debug: d, rig, part, SA } = env;
const { vehicle } = require('./terrain-support-check');
function setup(field, p, e, quad) {
  const b = start(field, rig(quad), rig());
  if (p != null) d.place('p', p);
  if (e != null) d.place('e', e);
  const w = b.ter.works, st = w.stations;
  return { b, w, st, q: st.items[0], p: b.p, e: b.e };
}
// 按真实截面的第一触点投射。预瞄和正式结算分开，能检出碰撞体丢失、错误截弹和冷却未收杆。
function strike(w, s, p, gun = 'cannon_s', hot = false) {
  const x = (p.x0 + p.x1) / 2, y = (p.y0 + p.y1) / 2;
  const hit = d.sweep(x - 2, y - 4, x + 2, y + 4);
  assert.equal(hit?.result.cover?.key, p.key);
  w.impact(s, gun, hit, hot);
}
function health(s) {
  let sum = 0;
  SA.V.each(s.v, c => { if (SA.V.alive(c)) sum += c.hp; });
  return sum;
}

// 入站、驶离、敌我争抢和补给后冷却。停在炉外不累计，离开后不能带走进度。
function furnace() {
  const { w, q, p, e, st } = setup('retort', 318, 1477);
  d.step(0.63);
  assert(q.claim === p && q.progress > 0.4 && q.progress < 0.6);
  d.place('p', 120); d.step(0.1);
  assert.equal(q.progress, 0);
  d.place('p', q.x - 95); d.place('e', q.x + 95); d.step(1.4);
  assert(!q.claim && !p.hotRounds && !e.hotRounds);
  d.place('e', 1477); d.step(1.3);
  assert(q.owner === p && p.hotRounds === 3 && q.valve.dead);
  const n = p.weapons.findIndex(g => g.cell.id === 'cannon_s');
  d.trace('p', n, ...part('e', 'boiler').xy);
  for (const id of ['mg_s', 'mortar', 'cannon_giant']) {
    const sh = {};
    st.load(p, SA.MODULES[id], sh);
    assert(!sh.hot);
  }
  assert.equal(p.hotRounds, 3);
  for (let i = 0; i < 4; i++) {
    const sh = {};
    st.load(p, SA.MODULES.cannon_s, sh);
    assert.equal(!!sh.hot, i < 3);
  }
  d.place('p', 120); d.step(13.1);
  assert(!q.valve.dead);
  strike(w, e, q.valve);
  assert(q.owner === e && e.hotRounds === 3 && !p.hotRounds);

  // 同一射击位置换边。实际出膛才扣发数，命中后只在受损模块上挂火。
  for (const side of ['p', 'e']) {
    const { b, w, q, st } = setup('retort', 542, 765), s = b[side];
    const other = side === 'p' ? 'e' : 'p', target = part(other, 'boiler');
    strike(w, s, q.valve);
    b.replayDriver = car => {
      if (car !== s) return;
      s.target = target; s.sel = 'cannon_s'; s.fireHeld = b.t > 0.95 && !s.events.fire;
    };
    d.step(2);
    assert(s.events.fire === 1 && s.hotRounds === 2 && st.fires.length === 1);
    const f = st.fires[0];
    assert(f.s === b[other] && f.from === s && f.left > 0 && f.cell.hp < f.cell.max);
    d.step(1.6);
    assert.equal(st.fires.length, 0);
  }
  // 木板先烧、油罐后爆；击穿另一端炉墙时，溅火同时威胁两车。
  {
    const { w, st, q, p, e } = setup('retort', 290, 478), oil = st.items[1];
    d.step(0.05);
    strike(w, p, oil.parts[1], 'cannon_s', true);
    d.step(0.42);
    assert(!oil.dead && oil.parts[1].burn > 0);
    d.step(0.48);
    assert(oil.dead);
    const left = health(p), right = health(e);
    strike(w, p, q.body, 'cannon_heavy'); strike(w, p, q.body, 'cannon_heavy');
    assert(q.dead && health(p) < left && health(e) < right && st.fires.length === 2);
  }
  const fresh = setup('retort');
  assert(!fresh.p.hotRounds && !fresh.q.dead && !fresh.st.fires.length);
}

furnace();

// 火力地标双向归属、预警、绕开和实际损伤。仅触动炮闩不计车载炮消耗。
function artillery() {
  for (const side of ['p', 'e']) {
    const left = side === 'p', other = left ? 'e' : 'p';
    for (const escape of [false, true]) {
      const { b, q, w } = setup('hadrian', -312, 1580);
      const s = b[side], target = b[other], hp = health(target);
      d.step(0.1);
      strike(w, s, q.valve);
      assert(q.owner === s && q.valve.dead);
      d.step(0.3);
      assert(!b.shots.length);
      if (escape) d.place(other, left ? 1190 : 159);
      d.step(0.3);
      const sh = b.shots.find(u => u.station);
      assert(sh && sh.from === s && sh.weaponCell.id === 'cannon_giant' && sh.vx * (left ? 1 : -1) > 0);
      d.step(2.3);
      assert(escape ? health(target) === hp : health(target) < hp - 90);
      assert(!s.events.fire && q.ready > b.t + 20);
    }
    for (const interrupt of [true, false]) {
      const { b, q, w } = setup('salient', left ? 601 : -312, left ? 1580 : 652);
      const target = b[other], hp = health(target), shells = [];
      let bells = 0;
      b.onEvent = (type, e) => {
        if (type === 'terrain' && e.kind === 'bell') bells++;
        if (type === 'impact' && e.w === 'mortar') shells.push(e.x);
      };
      d.step(2.4);
      assert(bells >= 2 && q.progress > 0.7 && !shells.length);
      if (interrupt) {
        strike(w, target, q.body, 'cannon_heavy'); strike(w, target, q.body, 'cannon_heavy');
        assert(q.dead && !q.claim);
      }
      d.step(5);
      if (interrupt) assert(!shells.length && health(target) === hp);
      else {
        assert(q.owner === b[side] && shells.length === 12 && health(target) < hp);
        assert(shells.every(x => left ? x > 640 : x < 640));
      }
    }
  }
  // 煤斗同时观察装填耗时、可用行驶功率和速度上限，到期恢复原倍率，不动本车技能。
  const { p, q } = setup('express', 640, 1480), gun = p.weapons.find(w => w.cell.id === 'cannon_s');
  d.step(1.1);
  const speed = p.speedMul, power = p.driveAvailableKw;
  p.timers[gun.key] = 6;
  d.step(0.1);
  const base = 6 - p.timers[gun.key];
  d.step(0.3);
  const before = p.timers[gun.key];
  d.step(0.1);
  assert(q.exhaust && p.speedMul > speed * 1.3 && p.driveAvailableKw > power * 1.6);
  assert(before - p.timers[gun.key] > base * 1.55);
  d.place('p', 482); d.step(7.1);
  assert.equal(p.speedMul, speed);
  assert.equal(p.driveAvailableKw, power);
}
artillery();

// 从停靠区外真实驶入，包含重履带从废钢坑退回电报塔和四足从滑坡收车的情况。
function approach() {
  for (const field of ['salient', 'express', 'retort']) for (const quad of [false, true]) for (const dir of [1, -1]) {
    const b = start(field, vehicle(env, quad, true), rig(false)), s = b.p, st = b.ter.works.stations;
    const a = st.items[0];
    d.place('p', a.x - dir * 165); d.place('e', 1580);
    b.replayDriver = car => {
      if (car === s) { s.dir = dir; st.steer(s); }
    };
    for (let i = 0; i < 100 && !a.owner; i++) d.step(0.1);
    assert(!s.dead && a.owner === s, [field, quad, dir, s.pivX, a.progress]);
  }
}
approach();

// 维修只补缺损量；满车不白白消耗储备，断索后的落物按命中的上装结算一次。
function repair() {
  for (const quad of [false, true]) {
    const { q, p, b } = setup('hoist', 1180, 1650, quad);
    d.step(2);
    assert(!q.owner && !q.progress);
    const intact = health(p), damaged = [];
    SA.V.each(p.v, c => { if (c.id === 'boiler' || c.id === 'mortar') { c.hp -= 31; damaged.push(c); } });
    d.step(1);
    assert(q.weld && q.progress > 0 && health(p) === intact - 62);
    d.step(1);
    assert(q.owner === p && health(p) === intact && damaged.every(c => c.hp === c.max));
    assert(!q.weld && q.ready > b.t);
    for (const escape of [true, false]) {
      const { b, q, w, p, e } = setup('hoist', escape ? 1274.52 : 1179.52, 1650, quad);
      SA.V.each(p.v, c => { if (c.id === 'boiler') c.hp -= 74; });
      const hp = health(p);
      d.step(0.6);
      assert(q.claim === p);
      strike(w, e, q.cable);
      assert(q.dead && !q.claim && !q.weld);
      b.replayDriver = s => { if (s === p && escape) s.dir = 1; };
      d.step(0.22);
      assert(!q.fall.landed && health(p) === hp && q.fall.y > q.body.y1);
      d.step(1.4);
      assert(q.fall.landed && !q.owner && !!q.fall.struck !== escape);
      assert(escape ? health(p) === hp : health(p) < hp - 60);
    }
  }
}
repair();

// 油罐着火后进站补水。底座破裂时另开一局，核对冲坑、漫水方向、真实涉水和局间复原。
function crane() {
  const travel = [];
  for (const quad of [false, true]) {
    const b = start('railway', vehicle(env, quad, true), rig()), w = b.ter.works;
    const st = w.stations, [q, oil] = st.items, s = b.p, vents = s.ventCharges;
    d.place('p', q.x + 20); d.place('e', 1560);
    s.water = 0; s.heat = s.heatMax * 0.44;
    d.step(0.1);
    strike(w, b.e, oil.body, 'cannon_heavy');
    d.step(0.22);
    assert(oil.dead && st.fires.some(f => f.s === s));
    d.step(1.28);
    assert(q.owner === s && !st.fires.length && s.water > s.waterMax * 0.97 && s.heat < s.heatMax * 0.03);
    assert.equal(s.ventCharges, vents);
    const x = (q.body.x0 + q.body.x1) / 2, road = b.ter.at(x);
    strike(w, b.e, q.body, 'cannon_heavy');
    assert(q.dead && w.water.pools.length === 1 && b.ter.at(x) > road);
    d.step(0.1);
    assert(q.spill.pool.x0 < x && q.spill.pool.x1 > x && q.spill.pool.x1 < s.pivX);
    d.step(1.6);
    assert(q.spill.full && s.wet > 20 && !s.dead && !s.submerged);
    travel.push(w.water.travel(s, 100));
  }
  assert(travel[1] > travel[0] + 22);
  assert.equal(setup('railway').w.water.pools.length, 0);
}
crane();

// 同车同时装两门炮，自动装弹机不应跟着船员加速。灭火仅加快可接触的火焰，不消白汽。
function tea() {
  const v = rig(false);
  v.side[8][9] = SA.newCell('autoloader', 1);
  const b = start('ford', v, rig()), s = b.p, st = b.ter.works.stations;
  const [manual, auto] = ['mortar', 'cannon_s'].map(id => s.weapons.find(w => w.cell.id === id));
  assert(!manual.autoloaded && auto.autoloaded);
  const x = st.items[0].x + 17;
  d.place('p', x); d.place('e', 1680);
  const hp = health(s);
  SA.V.each(s.v, c => { if (c.id === 'boiler') c.hp -= 45; });
  d.step(0.1);
  s.timers[manual.key] = s.timers[auto.key] = 28;
  function rates() {
    const a = s.timers[manual.key], b = s.timers[auto.key];
    d.step(0.3);
    return [(a - s.timers[manual.key]) / 0.3, (b - s.timers[auto.key]) / 0.3];
  }
  const low = rates();
  d.step(0.6);
  assert(st.items[0].owner === s && s.crewOffset > 0);
  const flame = { kind: 'flame', x: x + 46, y: b.ter.at(x + 46) - 48, rx: 96, ry: 70, from: b.e,
    life: 4, density: 0.3, heatRate: 180, vx: 0 };
  const steam = { ...flame, kind: 'steam' };
  b.mists = [flame, steam];
  const high = rates();
  assert(high[0] > low[0] * 1.65 && Math.abs(high[1] - low[1]) < 0.001);
  d.step(1);
  assert(flame.life <= 0 && steam.life > 2.5 && health(s) > hp - 45 && s.patch);
  d.step(8);
  const fixed = health(s), offset = s.crewOffset, end = rates();
  assert.equal(s.crewOffset, offset);
  assert(Math.abs(end[0] - low[0]) < 0.001 && health(s) === fixed && fixed < hp);
}
tea();

// 锁住底座，不冻结上空横风，也不写入随稳固器每帧重置的 braced。断链或泄压后立即可动。
function capstan() {
  for (const quad of [false, true]) {
    const { b, w, p, e, q } = setup('mooring', 601, 1180, quad);
    const g = p.weapons.find(w => w.cell.id === 'cannon_s');
    const spread = () => env.api.spreadDeg(p, e, g, 0);
    d.step(0.16);
    const base = spread(), x = p.pivX, target = part('e', 'boiler');
    d.step(0.59);
    assert(q.owner === p && !p.braced && p.anchorUntil > 5 && spread() < base * 0.3);
    b.replayDriver = s => {
      if (s !== p) return;
      s.target = target; s.sel = 'cannon_s'; s.fireHeld = !s.events.fire; s.dir = -1;
    };
    d.step(3.2);
    assert(p.events.fire === 1 && !p.vx && p.pivX === x && w.climate.wind > 560);
    if (quad) {
      assert(p.windPush > 200);
      strike(w, e, q.body, 'cannon_heavy');
      assert(q.dead && p.anchorUntil <= b.t);
      d.step(0.46);
      assert(p.pivX > x + 5);
    } else {
      d.step(2.8);
      assert(p.anchorUntil < b.t && !q.dead && p.pivX < x - 4 && spread() >= base * 0.99);
    }
  }
}
capstan();

// 双侧踏板都需要实际接触。盾顶升到射线才截弹，收起后车弹均能穿过，也能提前击毁。
function shield() {
  for (const quad of [false, true]) for (const dir of [1, -1]) {
    const { b, w, q, p } = setup('artery', 80, 1580, quad);
    const x = q.x, y = q.y - 105;
    d.place('p', x - dir * 161);
    const sweep = () => d.sweep(x - dir * 64, y, x + dir * 64, y)?.result.cover;
    d.step(0.33);
    assert(q.owner === p && q.lift > 0 && !sweep() && q.valve.dead);
    d.step(0.52);
    assert(q.lift === 171 && sweep() === q.body);
    const goal = p.x + dir * 264;
    assert(Math.abs(w.move(p, goal, 1 / 60) - p.x) < 130);
    d.step(4);
    assert(!q.lift && q.body.dead && !sweep() && !q.dead);
    assert.equal(w.move(p, goal, 1 / 60), goal);
    assert(!b.done);
  }
  const { w, p, e, q } = setup('artery', 54, 1470);
  d.place('p', q.x); d.step(0.05);
  strike(w, e, q.valve);
  d.step(0.57);
  assert(!q.lift && q.owner === e);
  d.place('p', q.x - 210); d.step(0.55);
  assert(q.lift === 171);
  for (let i = 0; i < 8 && !q.dead; i++) strike(w, p, q.body, 'cannon_heavy');
  assert(q.dead && q.body.dead);
}
shield();
console.log('争夺地标实测通过');
