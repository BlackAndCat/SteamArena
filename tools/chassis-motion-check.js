// 接地专项。沿用试驾真车和战斗固定步长，种子、地形和输入均固定。
// 运行 node tools/chassis-motion-check.js。陪车只在顶撞段参与碰撞。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');
const env = lab(), { SA, debug, rig, start } = env, dt = 1 / 60;
const cliff = { id: 'drop', name: '', profile: [[0, 0], [20, 0], [20.01, -8], [80, -8]],
  frontGap: 1728, relief: true, frameHull: true };
const tower = SA.V.fromCells('', [[10, 'track'], [8, 'boiler'], [7, 'helmet'], [5, 'water'],
  [3, 'water'], [2, 'cannon_s']].map(([r, id]) => [0, r, 6, id, 3]));

function solo(field, car, x, dir) {
  const b = start(field, car, rig(false), 48);
  debug.place('e', b.bounds.right - 180);
  debug.place('p', x);
  b.replayDriver = a => { a.dir = a === b.p ? dir : 0; if (a === b.e) a.frontCol = -1; };
  return b;
}

for (const quad of [false, true]) for (const heavy of [false, true]) {
  const car = vehicle(env, quad, heavy);
  assert(SA.V.stats(car).canDeploy);
  const b = solo(cliff, car, -520, 1), s = b.p;
  let peak = 0, speed = 0, pressed = 0, lastAir = false;
  b.onEvent = (type, d) => { if (type === 'contact' && d.p && d.kind === 'land') speed = Math.max(speed, d.speed); };
  for (let i = 0; i < 900; i++) {
    const vy = s.vy, y = s.yo;
    debug.step(dt);
    assert(!s.dead && !s.events.tipped && !b.done);
    if (lastAir && s.support.air && vy > 0) {
      assert(s.vy >= vy && s.yo >= y, '悬空时不应被远处坡面抬起或清空落速 ' + [quad, heavy, i, vy, s.vy, y, s.yo]);
    }
    lastAir = s.support.air;
    peak = Math.max(peak, s.vy);
    // 有俯仰时最先着地的是低侧轮足，不能用车架中心代替它的压缩量。
    if (speed) for (const p of s.support.points) if (!p.air)
      pressed = Math.max(pressed, s.support.base + s.kw * (p.x - s.support.center) - p.y);
  }
  console.log('跌落', { quad, heavy, peak, speed, pressed, y: s.yo });
  assert(peak > 400 && speed >= peak && pressed > 0 && s.vy === 0 && Math.abs(s.yo - 384) < 0.01 && s.support.stable);

  // 先停在跨缝处，等待预定升程，再继续驶过。空台恢复全行程，不借助传送过坎。
  const pit = solo('pithead', car, 0, 1), c = pit.ter.works.motion.cells[0];
  debug.place('p', c.x0);
  let high = 0;
  pit.replayDriver = a => { a.dir = a === pit.p && pit.t > c.delay + 1 ? 1 : 0; if (a === pit.e) a.frontCol = -1; };
  for (let i = 0; i < 26 * 60; i++) {
    const prev = c.lift;
    debug.step(dt);
    assert(!pit.p.dead && !pit.p.events.tipped && c.lift - prev <= 144 * dt + 1e-6);
    if (pit.t < c.delay + 1) assert(c.lift < 12);
    high = Math.max(c.lift, high);
  }
  console.log('过台', { quad, heavy, high, x: pit.p.pivX, end: c.x1 });
  assert(pit.p.pivX > c.x1 && high === 146);

  // 动力刚够维持上装时，即使持续给上坡油门也会向后溜，不能靠换向刹车每步锁回零速。
  const weak = solo('dover', car, -80, -1);
  weak.p.supply = weak.p.equip + 1;
  debug.step(2);
  assert(weak.p.driveAvailableKw === 1 && weak.p.pivX > -55 && weak.p.vx > 15 && !weak.p.dead);

  // 左右两个实坡分别松手和切断动力，沿低处溜动，平路仍能刹住。
  for (const [x, dir] of [[-80, 1], [1370, -1]]) for (const off of [false, true]) {
    const hill = solo('dover', car, x, 0), p = hill.p;
    if (off && heavy) p.supply = 0; // 重车驾驶舱在锅炉上，断汽保留承重件。
    else if (off) SA.V.each(p.v, (cell, r, c, layer) => {
      if (cell.id.startsWith('boiler')) debug.damage('p', r, c, layer, 10000);
    });
    const at = p.pivX;
    debug.step(3);
    console.log('实坡', { quad, heavy, x, off, dx: p.pivX - at, grade: p.kw });
    assert(!p.dead && !p.events.tipped);
    // 右侧坡度 0.4，有动力时仍低于驻车摩擦上限。
    if (off || dir > 0) assert((p.pivX - at) * dir > 5);
    else assert(Math.abs(p.pivX - at) < 1);
    if (off) assert.equal(p.driveAvailableKw, 0);
  }
}

// 从低侧顶到已升起的右台沿。等待放行后沿原方向继续走，静止抵住导轨不能连发撞击。
{
  const b = solo('pithead', rig(false), 445, 0), events = [], cell = b.ter.works.motion.cells[0];
  debug.step(cell.delay + 1.7);
  assert.equal(cell.lift, 146);
  const s = b.p, half = env.api.frontEdge(s) - s.pivX;
  debug.place('p', cell.x1 + half + 6);
  s.vx = -105;
  b.onEvent = (type, e) => { if (type === 'contact' && e.kind === 'ledge') events.push(e); };
  b.replayDriver = a => { a.dir = a === s ? -1 : 0; };
  debug.step(0.5);
  assert(events.length === 1 && events[0].speed > 90 && s.pivX > cell.x1);
  debug.step(4);
  assert(s.pivX < cell.x1 && !s.dead && !s.tip);
}

// 相同初速撞击不同材料，刚接触时已有信号，无需先撞碎。
for (const kind of ['brick', 'trunk', 'iron', 'basalt']) {
  const field = { id: 'block', name: '', profile: [[0, 0], [48, 0]], frontGap: 1728, relief: true,
    solids: [{ x: 24, w: 1, h: 2, kind, tier: 3 }] };
  const b = solo(field, rig(false), 300, 1), s = b.p, events = [];
  b.onEvent = (type, e) => { if (type === 'contact' && e.kind === kind) events.push(e); };
  debug.place('p',s.pivX + b.ter.solids[0].x0 - env.api.frontEdge(s) - 1);
  s.vx = 75;
  debug.step(.5);
  assert(events.length === 1 && events[0].speed > 70 && b.ter.solids[0].hp > 0, kind);
}

// 同一重车顶推，宽车滑移卸力，窄塔在坡面越过真实临界角后倾覆。
assert(SA.V.stats(tower).canDeploy);
for (const narrow of [false, true]) {
  const b = start('spur', narrow ? tower : vehicle(env, false, true), vehicle(env, false, true), 48);
  debug.place('p', 640); debug.place('e', narrow ? 930 : 1010);
  const at = b.p.pivX;
  b.replayDriver = a => { a.dir = a === b.e ? -1 : 0; };
  let closing = 0;
  b.onEvent = (type, d) => { if (type === 'ram' && !d.topple) closing = Math.max(closing, d.speed); };
  debug.step(15);
  console.log('顶推', { narrow, closing, dx: b.p.pivX - at, tip: b.p.tip, dead: b.p.dead });
  assert(closing > 20);
  if (narrow) assert(b.p.dead && b.p.events.tipped && b.p.tip === Math.PI / 2);
  else assert(!b.p.dead && !b.p.tip && b.p.pivX < at - 10);
}
