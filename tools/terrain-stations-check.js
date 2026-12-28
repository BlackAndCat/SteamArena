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
console.log('争夺地标实测通过');
