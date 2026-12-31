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
function centerHit(p) {
  const x = (p.x0 + p.x1) / 2, y = (p.y0 + p.y1) / 2;
  return d.sweep(x - 2, y - 4, x + 2, y + 4);
}
function strike(w, s, p, gun = 'cannon_s', hot = false) {
  const hit = centerHit(p);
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
      // 让目标躲开第一炮，保留整车等到二次装填。闩杆回位前不能抢炮，回位后对手可反向拉火。
      if (escape) {
        const ready = q.ready;
        d.step(ready - b.t - 0.1);
        assert(q.valve.dead && !b.shots.length && q.owner === s);
        assert(!centerHit(q.valve));
        d.step(0.2);
        assert(!q.valve.dead);
        strike(w, target, q.valve);
        d.step(0.6);
        assert(q.owner === target && q.valve.dead && q.gun.fired > ready);
        assert.equal(b.shots.length, 1);
        assert(b.shots[0].station && b.shots[0].from === target && b.shots[0].vx * sh.vx < 0);
      }
    }
    for (const count of [0, 4, 12]) {
      const { b, q, w } = setup('salient', left ? 601 : -312, left ? 1580 : 652);
      const target = b[other], hp = health(target), shells = [];
      let bells = 0;
      b.onEvent = (type, e) => {
        if (type === 'terrain' && e.kind === 'bell') bells++;
        if (type === 'impact' && e.w === 'mortar') shells.push(e.x);
      };
      d.step(2.4);
      assert(bells >= 2 && q.progress > 0.7 && !shells.length);
      // 分别在最后一次鸣铃前、已发四弹尚未落地时毁塔，或放完十二发。途中弹丸不随塔消失。
      if (count === 4) {
        d.step(1.85);
        assert(q.salvo === 4 && !shells.length && b.shots.length === 4);
        assert(b.shots.every(sh => sh.station && sh.from === b[side]));
      }
      if (count !== 12) {
        strike(w, target, q.body, 'cannon_heavy'); strike(w, target, q.body, 'cannon_heavy');
        assert(q.dead && !q.claim);
      }
      d.step(5);
      assert.equal(shells.length, count);
      assert(shells.every(x => left ? x > 640 : x < 640));
      if (count) assert(q.owner === b[side] && q.salvo === count && health(target) < hp);
      else assert.equal(health(target), hp);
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

// 从煤斗原位出发，驶过车钩、煤槽和外侧直坡。对照车在斗外等同样时长，从同一点静起，途中不移车。
function coalClimb() {
  for (const dir of [1, -1]) for (const quad of [false, true]) for (const heavy of [false, true]) {
    function frames(boost) {
      const left = dir > 0, car = vehicle(env, quad, heavy), side = left ? 'p' : 'e';
      const b = start('express', left ? car : rig(), left ? rig() : car), s = b[side];
      const q = b.ter.works.stations.items[0], x = q.x;
      d.place(left ? 'e' : 'p', x + dir * 1176);
      d.place(side, boost ? x : x - dir * 171); d.step(1.5);
      if (!boost) d.place(side, x);
      assert.equal(q.owner === s, boost);
      assert(Math.abs(s.pivX - x) < 1 && !s.vx);
      b.replayDriver = a => { if (a === s) a.dir = dir; };
      let bottom = false;
      for (let n = 1; n <= 1200 && !s.dead && !s.tip; n++) {
        d.step(1 / 60);
        if (b.ter.at(s.pivX) > q.y + 60) bottom = true;
        if ((s.pivX - x) * dir >= 720) {
          assert(bottom && b.ter.at(s.pivX) <= q.y + 1 && !s.dead && !s.tip);
          return n;
        }
      }
      assert.fail([side, quad, heavy, boost, s.pivX].join(' '));
    }
    assert(frames(true) < frames(false), [dir, quad, heavy]);
  }
}
coalClimb();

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
    // 在远岸尚干时，近岸应已碰到槽口。水面继续外扩不能让先到一侧的出水时钟重新开始。
    d.step(0.95);
    const f = q.spill, near = f.rightAt;
    assert(f.pool.x1 === f.r && near > q.broken && near <= b.t);
    assert(f.pool.x0 > f.l && f.leftAt == null);
    d.step(0.65);
    assert(f.full && f.leftAt > near && f.leftAt <= b.t && f.rightAt === near);
    assert(s.wet > 20 && !s.dead && !s.submerged);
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

// 灯光从两边都能争夺。烟幕、热雾和毒烟按原计时存在，仅受照的一面失去遮蔽优势。
function lamp() {
  for (const side of ['p', 'e']) {
    const { b, w, p, e, q } = setup('karst', 480, 1330);
    const s = b[side], o = s === p ? e : p;
    const spread = (a, b) => env.api.spreadDeg(a, b, a.weapons.find(w => w.cell.id === 'cannon_s'), 0);
    d.step(0.05); strike(w, s, q.valve);
    d.step(0.24);
    assert(!o.litBy && !q.light);
    const dark = spread(o, s), clear = spread(s, o);
    d.step(0.45);
    assert(o.litBy === s && q.light.target === o && SA.V.alive(q.light.cell));
    assert(spread(o, s) > dark + 5);
    // 驾驶舱前有实体，不能照穿去选仅余一点耐久的驾驶舱。残损装甲与薄件同时在外时仍考虑装甲。
    const other = s === p ? 'e' : 'p';
    function wound(id, hp) {
      const { r, c } = part(other, id), m = o.v.body[r][c];
      d.damage(other, r, c, 'body', m.hp - hp);
      assert.equal(m.hp, hp);
      return m;
    }
    const { x, y } = q.light;
    function face(X, Y) {
      // 只越过灯室本身，近处遮挡物也要参与首触。
      const n = Math.max(Math.abs(X - x) / 30, Math.abs(Y - y) / 25);
      return d.sweep(x + (X - x) / n, y + (Y - y) / n, X, Y, 0, other);
    }
    const blocker = face(...part(other, 'helmet').xy).result;
    assert(['mg_s', 'cannon_s'].includes(o.occ[blocker.r][blocker.c].cell.id));
    wound('helmet', 1); wound('track', 38); d.step(0.05);
    assert.equal(q.light.cell.id, 'mg_s');
    const track = wound('track', 12); d.step(0.05);
    assert(q.light.cell === track);
    const mortar = wound('mortar', 17); d.step(0.05);
    assert(q.light.cell === mortar);
    const h = face(...part(other, 'mortar').xy);
    assert(Math.hypot(h.x - q.light.X, h.y - q.light.Y) < 0.01);
    s.smokeBlind = 0.8; s.mistBlind = 0.6; o.screen = 1;
    assert(Math.abs(spread(s, o) - clear) < 0.01 && s.smokeBlind === 0.8 && o.screen === 1);
    if (s === e) {
      d.place('p', 0); d.step(0.1);
      assert(q.light && !q.light.box && !p.litBy && spread(e, p) > clear + 7);
      d.place('p', 480); d.step(0.1);
      assert(p.litBy === e);
      for (let i = 0; i < 2 && !q.dead; i++) strike(w, p, q.lens, 'cannon_heavy');
      assert(q.dead && !p.litBy && !q.light);
    } else {
      d.step(6.1);
      assert(!q.light && !o.litBy && q.valve.dead);
    }
  }
}
lamp();

// 两个方向分别实射逆风曲射弹。只有在同一侧的车和炮弹受力，横风不能沿用到下局。
function bellows() {
  for (const quad of [false, true]) for (const dir of [1, -1]) {
    const b = start('retort', rig(quad), rig(quad)), w = b.ter.works, c = w.climate;
    const q = w.stations.items.find(p => p.kind === 'bellows');
    d.place('p', 894); d.place('e', 1360); d.step(0.05);
    const s = dir > 0 ? b.e : b.p, o = dir > 0 ? b.p : b.e, x = s.pivX;
    strike(w, o, q.valve); d.step(0.22);
    assert(!q.jet && !s.windPush);
    d.step(0.2);
    assert(q.jet.ax * dir > 0 && !o.windPush && !c.wind);
    const gun = s.weapons.find(p => p.cell.id === 'mortar');
    const sh = { x: q.x + dir * 247, y: 333, vx: -dir * 360, vy: -20, g: 460, weapon: gun.m,
      weaponCell: gun.cell, from: s, to: o, targets: [o], delay: 0, dmg: gun.m.dmg, big: true };
    const end = c.forecast(sh)(0.4);
    b.shots.push(sh); d.step(0.4);
    assert(b.shots.includes(sh) && sh.vx * dir > 140 && Math.abs(sh.x - end.x) < 0.01);
    d.step(1.82);
    assert(quad ? (s.pivX - x) * dir > 190 : Math.abs(s.pivX - x) < 8);
    d.step(2.1);
    assert(!q.jet && !s.windPush && !c.jets.some(j => j.ax));
  }
  // 近侧吹散低雾、明火和汽团，远侧背风处保留。落闸能护住另一槽，抬闸又吹灭油火。
  const { b, w, st, p, e } = setup('retort', 1050, 1510), c = w.climate;
  const q = st.items.find(a => a.kind === 'bellows'), tar = c.zones.find(z => z.kind === 'tar');
  d.step(7.5);
  assert(p.fumes > 0.5 && w.gates[0].down === 1);
  const m = { x: 1040, y: 554, rx: 64, ry: 48, kind: 'flame', from: e, life: 7, density: 0.4, heatRate: 0, vx: 0 };
  const back = { ...m, x: 1320 };
  b.mists.push(m, { ...m, kind: 'steam' }, back);
  c.cloud(970, 508, 'smoke'); c.cloud(1420, 531, 'smoke');
  c.ignite(tar.x, tar.y, 3, e);
  const v = part('p', 'boiler');
  st.contact({ hot: true, from: e, to: p }, v, p.v[v.layer][v.r][v.c]);
  assert(st.fires.length === 1);
  strike(w, e, q.valve); d.step(0.5);
  assert(!p.fumes && !st.fires.length && b.mists.length === 1 && b.mists[0] === back && c.clouds.length === 1);
  assert(q.jet.x0 > w.gates[0].x && tar.fire > 0);
  d.step(2.9);
  assert(!tar.fire && q.jet.x0 < tar.x && c.zones.some(z => z.kind === 'vent' && z.power > 0));
  for (let i = 0; i < 3 && !q.dead; i++) strike(w, p, q.body, 'cannon_heavy');
  d.step(0.05);
  assert(q.dead && !q.jet && !c.jets.some(j => j.ax));
  d.step(1);
  assert(p.fumes > 0.5);
}
bellows();

// 已经取走的三桶不会再被点爆。实弹自带装药副本，到期只影响下一发，不反写车库或其他火炮。
function powder() {
  for (const side of ['p', 'e']) {
    const left = side === 'p', other = left ? 'e' : 'p';
    const { b, w, st, q } = setup('escarpment', left ? 430 : 204, left ? 898 : 519);
    const s = b[side], o = b[other], gun = s.weapons.find(v => v.cell.id === 'cannon_s');
    const pen = gun.m.penetration, stock = SA.MODULES.cannon_s.dmg;
    d.step(0.62);
    assert(q.claim === s && !s.powderUntil);
    d.place(other, q.x + (left ? 87 : -90)); d.step(0.2);
    assert(!q.progress && !q.claim);
    d.place(other, left ? 898 : 204); d.step(1.2);
    assert(q.owner === s && s.powderUntil > b.t + 8 && q.parts.every(p => !b.ter.solids.includes(p)));
    st.hit(q.barrels[0], o, 100);
    assert(!q.chain && !o.powderUntil);
    for (const m of [SA.MODULES.mg_s, SA.MODULES.mortar, SA.MODULES.cannon_giant, SA.MODULES.harpoon,
      SA.MODULES.rocket_rack, { ...gun.m, pellets: 7 }]) {
      const sh = { weapon: m, dmg: m.dmg };
      st.load(s, m, sh);
      assert(!sh.powder && sh.weapon === m && sh.dmg === m.dmg);
    }
    // 去掉岩脊对这轮武器检查的干扰，换到上坡长平台，保留当前战局和真实开火流程。
    d.place('p', -1034); d.place('e', -751);
    const target = part(other, 'boiler'), before = [], until = s.powderUntil;
    SA.V.each(o.v, c => before.push([c, c.hp]));
    d.trace(side, s.weapons.indexOf(gun), ...target.xy);
    assert(s.powderUntil === until && !b.shots.length);
    b.replayDriver = car => {
      if (car !== s) return;
      s.target = target; s.sel = 'cannon_s'; s.fireHeld = b.t > 2.1 && !s.events.fire;
    };
    let shot;
    for (let i = 0; i < 155; i++) {
      d.step(1 / 60);
      shot ??= b.shots.find(h => h.from === s);
    }
    assert(shot?.powder && shot.to === o && shot.weapon !== gun.m && shot.weapon.penetration === pen + 5);
    assert(shot.dmg > gun.m.dmg && shot.weapon.splash.r === 76 && before.filter(([c, hp]) => hp > c.hp).length > 1);
    assert(!gun.m.splash && gun.m.penetration === pen && SA.MODULES.cannon_s.dmg === stock);
    d.step(7);
    const fresh = { weapon: gun.m, dmg: gun.m.dmg };
    st.load(s, gun.m, fresh);
    assert(!fresh.powder && fresh.weapon === gun.m && shot.weapon.splash && !b.done);
  }
  // 机枪误击任意一桶都从该桶起爆。正在取货也会中断，三次实伤由引爆方负责，误伤自己不给对手记功。
  for (const open of [false, true]) for (const i of [0, 1, 2]) {
    const { b, w, st, q, p, e } = setup('escarpment', 416, 678);
    // 第一轮保留石脊，第二轮从同一车位打掉岩柱。上桶能越过岩尖，低处的两桶只能穿过缺口。
    if (open) for (const a of b.ter.solids.filter(r => r.key === 'cover-rock-37.95')) {
      for (let n = 0; n < 8 && a.hp > 0; n++) w.impact(p, 'siege_cannon', { x: a.x0, y: a.y0, result: { cover: a } });
      assert(a.hp <= 0);
    }
    d.step(0.46);
    const left = health(p), right = health(e), owner = i === 1 ? e : p;
    assert(q.claim === p);
    const first = q.barrels[i];
    strike(w, owner, first, 'mg_s');
    st.hit(q.body, e, 90);
    assert(q.chain[0] === first && !q.claim && q.attacker === owner);
    for (let j = 0; j < 3; j++) {
      d.step(j ? 0.16 : 0.08);
      assert.equal(q.chain.length, 2 - j);
    }
    assert(!p.powderUntil && !e.powderUntil && health(p) < left - 100 && p.vx < -40);
    const loss = right - health(e);
    // 坡上松闸后还要两步才能吃完上桶的侧推。同刻比较，开缺口仍须被推走，背岩必须停稳。
    d.step(2 / 60);
    assert(open ? loss > 60 && e.vx > 10 : loss > 0 && loss < 35 && Math.abs(e.vx) < 1);
    assert(owner.dealt > 0 && (owner === p ? e : p).dealt === 0);
    d.step(0.6);
    assert(!q.chain.length && b.t > 1.3);
  }
}
powder();

// 从两侧远离地标的真实车位开火。让炮口自行俯仰，弹道经过坡面、石脊和炮口前的全部实体。
function range() {
  for (const [id, dx] of [['karst', 245], ['retort', 200], ['escarpment', 190]]) for (const side of ['p', 'e']) {
    const { b, st } = setup(id), q = st.items.at(-1), u = q.valve || q.barrels[2];
    const x = (u.x0 + u.x1) / 2, y = (u.y0 + u.y1) / 2;
    d.place('p', x - (side === 'p' ? dx : 485)); d.place('e', x + (side === 'e' ? dx : 485));
    d.step(0.1);
    const s = b[side], other = side === 'p' ? 'e' : 'p';
    let first;
    b.onEvent = (type, h) => { if (type === 'impact' && !first) first = h; };
    b.replayDriver = car => {
      if (car !== s) return;
      const t = part(other, 'boiler');
      s.target = t; s.err.x = x - t.xy[0]; s.err.y = y - t.xy[1];
      s.sel = 'cannon_s'; s.fireHeld = b.t > 1.5 && !s.events.fire;
    };
    d.step(3.8);
    assert.equal(first?.blocker, u.key, id + ' ' + side);
    assert(q.valve ? q.owner === s : q.attacker === s && q.dead);
  }
}
range();

// 试驾车在甲片上装正式测距棱镜，手动蓄满后逐次击发。两侧瞄同一处实物，不跳过转炮、散布和遮挡。
function precision() {
  const targets = [['retort', 230], ['hadrian', 280], ['hoist', 310], ['railway', 300], ['artery', 350]];
  for (const [id, dist] of targets) for (const side of ['p', 'e']) {
    const v = rig(false), left = side === 'p', other = left ? 'e' : 'p';
    assert(SA.V.place(v, 'plate', 8, 5).ok && SA.V.place(v, 'boss_lens', 8, 5).ok && SA.V.stats(v).canDeploy);
    const b = start(id, left ? v : rig(), left ? rig() : v), s = b[side], q = b.ter.works.stations.items[0];
    const u = q.valve || q.cable || q.body, x = (u.x0 + u.x1) / 2;
    // 吊索从上方落弹切断，盾面升起前打铜阀，水鹤底座露出上沿可从油罐上方连续点射。
    const y = q.kind === 'crane' ? u.y0 + 13 : (u.y0 + u.y1) / 2;
    const gun = q.cable ? 'mortar' : 'cannon_s', count = q.kind === 'crane' ? 3 : 1;
    d.place(side, x + (left ? -dist : dist));
    d.place(other, q.cable ? x : x + (left ? 485 : -485));
    d.step(0.1);
    const hits = [], hp = health(b[other]);
    b.onEvent = (type, h) => { if (type === 'impact' && h.w === gun) hits.push(h.blocker); };
    b.replaySeat = s;
    b.replayDriver = car => {
      if (car !== s) return;
      b.aim = [x, y]; s.sel = gun; s.fireHeld = b.t > 1.5 && s.events.fire < count;
    };
    d.step(1.3);
    const ray = d.trace(side, s.weapons.findIndex(g => g.cell.id === gun), x, y);
    assert(!ray.aim.over && ray.blocker === u.key, [id, side, ray.blocker]);
    for (let i = 0; i < 600 && hits.length < count; i++) d.step(1 / 60);
    assert.equal(s.events.fire, count);
    assert.deepEqual(hits, Array(count).fill(u.key), id + ' ' + side);
    d.step(1.3);
    if (q.valve) assert(q.owner === s && q.valve.dead);
    if (q.kind === 'oven') assert.equal(s.hotRounds, 3);
    if (q.kind === 'battery') assert(q.gun.fired);
    if (q.kind === 'shield') assert.equal(q.lift, 171);
    if (q.kind === 'derrick') assert(q.dead && q.fall.struck && health(b[other]) < hp);
    if (q.kind === 'crane') assert(q.dead && q.spill.pool.x0 < x && q.spill.pool.x1 > x);
  }
}
precision();
console.log('争夺地标实测通过');
