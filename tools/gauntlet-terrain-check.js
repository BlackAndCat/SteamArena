// 突围专用图纸、承重点、潮汐与轰击的规则回放。运行 node tools/gauntlet-terrain-check.js。
// 使用真实固定步和内存档。地形隔离试车只接管油门，签位回放另外检验波次和静场。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');
const env = lab();
const { SA, debug, api, start, rig, g } = env;
const dt = 1 / 60;
const near = (a, b) => assert(Math.abs(a - b) < 1e-6, a + ' 与 ' + b + ' 不符');
const round = n => +n.toFixed(3);
SA.nav = SA.UI.topbar = () => {};
SA.dev.unlockAll();
const presets = SA.S.Blueprints.presets();
const car = n => SA.S.Blueprints.wingman(presets[n - 1]);
function field(id) {
  return debug.startSeeded({
    mode: 'campaign', terrain: id, allies: [{ vehicle: car(5) }], enemyVehicle: car(2),
    gauntlet: SA.Gauntlet.plan(id),
  }, 48);
}

// 同图交替开签和普通试车。检查倒角没有移动炉台、导轨、车钩、玻璃横梁或白崖受力点。
const grade = {};
const feet = { lamp: 56, coal: 96, oven: 46, oil: 35, bellows: 71 };
function corner(ter) {
  let angle = 0;
  for (let i = 1; i < ter.points.length; i++) {
    const p = ter.points[i], prev = ter.points[i - 1];
    assert(p.x > prev.x);
    near(ter.at(p.x), p.y);
    angle = Math.max(angle, Math.abs(Math.atan(p.slope) - Math.atan(prev.slope)));
  }
  return round(angle * 180 / Math.PI);
}
for (const { field: id, crises } of SA.Gauntlet.fields) {
  const original = SA.TerrainFields[id]();
  const { ter } = field(id);
  const w = ter.works;
  assert(ter.def.gauntlet);
  assert.equal(!!w.water.surge, crises.includes('flood'));
  for (const q of w.stations?.items || []) {
    near(ter.at(q.x - feet[q.kind]), q.y);
    near(ter.at(q.x + feet[q.kind]), q.y);
  }
  for (const q of ter.gaps) if (q.beam) near(ter.at(q.left), ter.at(q.right));
  for (const q of w.motion?.joints || []) near(q.point.x, q.x);
  if (id === 'pithead') for (const q of w.motion.cells) {
    for (const x of [q.x0, q.x1]) assert(ter.points.some(p => p.x === x));
  }
  if (id === 'dover') {
    assert.equal(ter.solids.filter(p => p.kind === 'log' && p.loose && p.y1 - p.y0 < 16).length, 3);
    assert(!ter.solids.some(p => p.kind === 'trunk'));
    const banks = ter.damage.posts.filter(p => p.kind === 'chalk');
    assert.equal(banks.length, 2);
    for (const [i, [rim, toe]] of [[10, 16], [46, 41]].entries()) {
      near(banks[i].x, ter.x0 + rim * g);
      near(banks[i].toes[0], ter.x0 + toe * g);
      assert(banks[i].drop > 0);
    }
  }
  const plain = start(id, rig(false), rig(true)).ter;
  assert.deepEqual(plain.def, original);
  assert(!plain.works.water.surge && !plain.works.batteries.length);
  const before = corner(plain), after = corner(ter);
  grade[id] = [before, after];
  if (original.stairs || !before) assert.deepEqual(ter.def.profile, original.profile);
  else assert(after < before, id + ' 仍有硬折坡');
}

// 各图取一段有高差的坡，真实履带、机械足各跑轻重双向。路边实物和机关照常生效。
const roads = [
  ['dover', 8, 17], ['pumphouse', 9, 17.6], ['channel', 10, 16.5], ['floe', 8, 17.2],
  ['pithead', 6, 12], ['crystal', 9.5, 15.3], ['karst', 21.5, 25.4], ['retort', 30, 34.2],
];
let crossings = 0, pitch = 0, jump = 0;
for (const [id, from, to] of roads) {
  for (const quad of [false, true]) for (const heavy of [false, true]) for (const dir of [1, -1]) {
    const v = vehicle(env, quad, heavy);
    const b = start(SA.Gauntlet.terrain(id), dir > 0 ? v : rig(), dir > 0 ? rig() : v);
    const s = dir > 0 ? b.p : b.e;
    const goal = b.ter.x0 + (dir > 0 ? to : from) * g;
    debug.place(dir > 0 ? 'e' : 'p', dir > 0 ? b.bounds.right - 110 : b.bounds.left + 110);
    debug.place(s.side, b.ter.x0 + (dir > 0 ? from : to) * g);
    b.replayDriver = a => {
      a.dir = a === s ? dir : 0;
      a.fireHeld = false;
    };
    for (let i = 0; i < 14 * 60 && (s.pivX - goal) * dir < 0; i++) {
      const old = s.kw, y = s.yo;
      debug.step(dt);
      assert(!s.dead && !s.tippedSpan, id);
      for (const foot of s.support.points) if (foot.load > 0) near(foot.y, b.ter.at(foot.x));
      pitch = Math.max(pitch, Math.abs(Math.atan(s.kw) - Math.atan(old)) * 180 / Math.PI);
      jump = Math.max(jump, Math.abs(s.yo - y));
    }
    assert((s.pivX - goal) * dir >= 0, [id, quad, heavy, dir].join('/'));
    crossings++;
  }
}
assert(pitch < 3 && jump < 4);

// 每四像素比对合并水位，包含自然潮和破窗回压。沿坡水面必须连续，退潮后高地保持可落脚。
const waterSteps = {};
for (const id of ['channel', 'pumphouse', 'dover']) {
  const b = field(id), t = b.ter;
  const { water, flood } = t.works;
  assert.equal(water.pools.length, 1);
  if (flood) {
    const site = flood.sites.find(p => !p.piece);
    flood.burst(site.x, site.y, SA.MODULES.cannon_heavy);
  }
  let max = 0, crest = 0;
  for (let time = 0; time <= 125; time += 0.5) {
    b.t = time;
    SA.Gauntlet.advance(b);
    flood?.step(time, []);
    water.step(b, [], dt);
    let previous = null;
    for (let x = b.bounds.left; x < b.bounds.right; x += 4) {
      const y = water.surfaceAt(x);
      const depth = water.depth(x);
      near(depth, y == null ? 0 : t.at(x) - y);
      crest = Math.max(crest, depth);
      if (previous != null && y != null) max = Math.max(max, Math.abs(y - previous));
      previous = y;
    }
    assert.equal(water.surfaceAt(t.x0 + t.len), null);
  }
  assert(max < 4, id + ' 出现断层 ' + max);
  assert(crest >= (id === 'dover' ? 60 : 1.65 * g));
  const bank = water.depth(b.bounds.left + 175);
  near(bank, 66);
  waterSteps[id] = round(max);
}

// 首轮使用正式调度，核对四处发源点。静场里已发射的炮弹落地，尚未击发的预警须撤回。
const shots = {};
for (const [id, source] of [['tower', 'battery'], ['dover', 'battery'], ['crystal', 'pane'], ['karst', 'vault']]) {
  const b = field(id), w = b.ter.works;
  const fired = [];
  b.onEvent = (kind, p) => {
    if (kind === 'gauntlet' && p.action === 'battery') fired.push(p);
  };
  b.t = 11;
  api.step(dt);
  const p = w.falling.find(q => q.source);
  assert.equal(p.source, source);
  assert(p.fireAt > p.at + 0.6 && p.impactAt > p.fireAt);
  near(p.targetY, b.ter.at(p.targetX));
  if (source === 'battery') {
    assert(w.batteries.some(a => a.x === p.sourceX && a.y === p.sourceY && (p.targetX - a.x) * a.dir > 0));
  } else if (source === 'pane') {
    const a = p.pane;
    assert(a.hp && w.panes.includes(a));
    near(p.sourceY, a.y + a.dy * (p.sourceX - a.x) / a.dx);
  } else near(p.sourceY, -b.ter.vault.at(p.sourceX));
  // 只拨机关时钟，不跳过发射帧。比较静场前后实弹位置和已经实际发出的事件。
  const advance = () => {
    b.t += dt;
    w.step(b, dt);
  };
  while (b.t < p.fireAt + 0.15) advance();
  assert(p.y !== p.sourceY);
  const count = source === 'battery' ? 1 : 0;
  assert.equal(fired.length, count);
  if (count) b.bridge.place(b.p, p.targetX);
  const taken = b.p.taken;
  w.barrage(b.p.pivX);
  b.gauntlet.quiet = true;
  while (b.t < p.impactAt + 0.3) advance();
  assert.equal(fired.length, count);
  assert(!w.falling.some(q => q.source));
  if (count) {
    near(fired[0].x, p.sourceX);
    near(fired[0].y, p.sourceY);
    near(p.x, p.targetX);
    near(p.y, p.targetY);
    assert(b.p.taken > taken, id + ' 落点处车辆没有承受爆风');
  }
  shots[id] = source;
}

// 由重炮诱发的危险也必须有源头。普通白崖沿用原版坠石，突围不能在露天凭空生石。
for (const id of ['dover', 'karst']) for (const gauntlet of [false, true]) {
  const b = gauntlet ? field(id) : start(id, rig(false), rig(false));
  const t = b.ter;
  const x = t.x0 + 4 * g;
  const y = t.vault ? -t.vault.at(x) : t.at(x);
  const result = t.vault ? { cover: { kind: 'vault' } } : {};
  t.works.impact(null, 'cannon_heavy', { x, y, result });
  const p = t.works.falling.at(-1);
  assert(p);
  if (gauntlet) {
    assert.equal(p.source, id === 'dover' ? 'battery' : 'vault');
    near(p.targetX, x);
  } else {
    assert(!p.source);
    assert.equal(p.kind, id === 'dover' ? 'chalk' : 'basalt');
  }
}

// 每一个移动热区都由实际管口接力。静场停止扩张，恢复后的第一步没有补走五秒。
for (const id of ['retort', 'express', 'dover']) {
  const b = field(id), state = b.gauntlet;
  b.t = 55;
  SA.Gauntlet.advance(b);
  const front = state.front;
  if (state.smoke) {
    const s = state.smoke;
    near(s.front, front);
    assert(s.ports.length > 1 && s.ports.some(p => p.x === s.sourceX && p.y === s.sourceY && p.x < front));
  } else assert(state.water.surge);
  state.quiet = true;
  b.t += 5;
  SA.Gauntlet.advance(b);
  near(state.front, front);
  state.act = 2;
  state.quiet = false;
  SA.Gauntlet.advance(b);
  near(state.front, front);
}
console.log(JSON.stringify({ grade, crossings, pitch: round(pitch), jump: round(jump), waterSteps, shots }));