// 八格双节四足。试驾和本夹具共用装配、岩面与坡度，双向都由真实朝向和锁足驱动。
'use strict';
const assert = require('node:assert/strict');
const { SA, api, start, debug, rig } = require('./terrain-check').lab();
const dt = 1 / 60, round = n => +n.toFixed(3);

// 镜像路面，角色仍从各自正常的出发边入场。按车架 x 验位移，不能把倾倒时切换支点算作行驶。
function setup(kind, dir, light = false) {
  const opts = SA.CampUI.chassisTrial(kind), field = opts.terrain;
  for (const pair of field.profile) pair[1] *= dir;
  const v = light ? rig(true) : opts.trial.vehicle, spare = rig(false);
  assert(SA.V.stats(v).canDeploy);
  const b = start(field, dir > 0 ? v : spare, dir > 0 ? spare : v, 48);
  const side = dir > 0 ? 'p' : 'e', s = b[side];
  assert(s.weapons.some(w => !w.blocked));
  return { b, side, s };
}

// 保持油门、停车和主动倒出。全程只应产生一次迎面撞击，关节换位不能从岩石另一侧钻出。
function stop(dir, action, light = false, from = 210) {
  const { b, side, s } = setup(action === 'clear' ? 'clear' : 'rock', dir, light);
  if (from !== 210) debug.place(side, dir > 0 ? from : 1280 - from);
  const origin = s.x, stone = b.ter.solids[0];
  let count = 0, at = 0, hit, peak = 0, tip = 0, offset = 0;
  if (!light) assert.equal(s.mass, 10.9);
  b.onEvent = (type, e) => {
    if (type !== 'contact' || e.kind !== 'basalt') return;
    if (!count) at = b.t;
    count++;
  };
  b.replayDriver = car => {
    if (car !== s) return;
    car.dir = !at || b.t < at + 0.5 ? dir : action === 'out' ? -dir : action === 'rest' ? 0 : dir;
  };
  for (let i = 0; i < 720 && !s.dead && !b.done; i++) {
    debug.step(dt);
    if (at) hit ??= s.x;
    peak = Math.max(peak, dir * (s.x - (hit ?? s.x)));
    tip = Math.max(tip, s.tip);
    if (at) offset = Math.max(offset, dir * s.support.offset);
    if (!stone && dir * (s.x - origin) > 500 || action === 'out' && dir * (hit - s.x) > 90) break;
  }
  if (from === 210) console.log({ dir, action, light, at: round(at), count, offset: round(offset), peak: round(peak),
    travel: round(dir * (s.x - origin)), tip: round(tip), tipped: !!s.events.tipped });
  assert(!s.dead && !s.events.tipped && !s.thrown && !tip, [dir, action, from, at, tip].join('/'));
  if (!stone) return assert(dir * (s.x - origin) > 500);
  assert.equal(count, 1);
  assert(stone.hp > 0 && peak < 1);
  if (action === 'out') assert(dir * (hit - s.x) > 90 && !s.rockBrace);
}

// 损毁实物底盘，按幸存的脚组计数。没有接链的履带与全部失去的四足不得继续获得牵引力。
function section(dir, tail) {
  const { b, side, s } = setup('section', dir);
  const row = s.v.body[10], ends = [row.findIndex(c => c?.id === 'quad'), row.findLastIndex(c => c?.id === 'quad')];
  if (tail) ends.reverse();
  debug.damage(side, 10, ends[1], 'body', 10000);
  assert(!s.thrown && api.canDrive(s) && !api.brokenTrack(s));
  const x = s.x;
  b.replayDriver = car => { if (car === s) car.dir = dir; };
  for (let i = 0; i < 180; i++) {
    debug.step(dt);
    assert(!s.dead && s.runningGear.feet.length === 4);
    assert(s.runningGear.feet.every(p => p.key === '10,' + ends[0]));
  }
  console.log({ dir, tail, travel: round(dir * (s.x - x)), speed: round(dir * s.vx) });
  assert(dir * (s.x - x) > 60 && dir * s.vx > 0);
  debug.damage(side, 10, ends[0], 'body', 10000);
  assert(!api.canDrive(s) && !s.speed);
}

// 在半步中连毁首、尾两节。首节外框收短一整节，脚的锁点、步相和车架世界位移仍须连续。
function underway(dir) {
  const field = SA.CampUI.chassisTrial('section').terrain;
  const cells = [[10, 0, 'quad'], [10, 4, 'quad'], [10, 8, 'quad'],
    [8, 4, 'boiler'], [8, 6, 'cockpit'], [7, 5, 'mg_s']];
  const v = SA.V.fromCells('', cells.map(p => [0, ...p, 1]));
  assert(SA.V.stats(v).canDeploy);
  const b = start(field, dir > 0 ? v : rig(false), dir > 0 ? rig(false) : v);
  const side = dir > 0 ? 'p' : 'e', s = b[side], row = s.v.body[10];
  const parts = row.flatMap((c, i) => c?.id === 'quad' ? [i] : []);
  b.replayDriver = car => { if (car === s) car.dir = dir; };
  debug.step(0.5);
  for (const i of [2, 0]) {
    const col = parts[i], x = s.x, phase = s.runningGear.step?.u;
    const locks = s.runningGear.feet.filter(p => p.key !== '10,' + col && !p.air).map(p => [p, p.x]);
    assert(locks.length);
    debug.damage(side, 10, col, 'body', 10000);
    assert.equal(s.x, x);
    assert.equal(s.support.points.length, s.chCount * 4);
    assert.equal(s.runningGear.step?.u, phase);
    for (const [p, px] of locks) assert(s.support.points.includes(p) && p.x === px);
    debug.step(dt);
    assert(!s.runningGear.step || s.runningGear.step.dir === dir);
    debug.step(1);
    assert(api.canDrive(s) && !s.thrown && dir * (s.x - x) > 30);
  }
  // 只毁锅炉时四脚仍在，失驱源于动力耗尽。不能因是四足就跳过动力检查。
  const c = s.v.body[8].findIndex(cell => cell?.id === 'boiler');
  debug.damage(side, 8, c, 'body', 10000);
  assert(!api.canDrive(s) && !s.supply && s.runningGear.feet.length === 4);
}

// 履带不沿用四足的容错。保留一个轮架也仍须接链。
function chain() {
  const cells = [[10, 4, 'track'], [10, 6, 'track'], [8, 4, 'boiler'], [8, 6, 'cockpit'], [7, 5, 'mg_s']];
  const v = SA.V.fromCells('', cells.map(p => [0, ...p, 1]));
  const b = start('short', v, rig(false)), s = b.p;
  assert(api.canDrive(s));
  debug.damage('p', 10, s.v.body[10].findLastIndex(p => p?.id === 'track'), 'body', 10000);
  assert(s.chCount === 1 && s.thrown && !api.canDrive(s) && api.brokenTrack(s));
}

chain();
for (const dir of [1, -1]) {
  // 更换起点以覆盖不同的撞击步相。调换出发侧时同时镜像坡度和车位。
  for (let from = 160; from <= 265; from += 5) {
    for (const action of ['hold', 'out']) stop(dir, action, false, from);
  }
  for (const action of ['clear', 'rest']) stop(dir, action);
  stop(dir, 'hold', true);
  for (const tail of [false, true]) section(dir, tail);
  underway(dir);
}
console.log('双向 22 个起点，持续顶石及倒出 88 组，移石、停车、轻车、逐节战损与失驱通过');
