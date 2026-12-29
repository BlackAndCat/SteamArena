// 交通巨构按真实车顶、接地和射线验收。运行 node tools/terrain-transit-check.js。
'use strict';
const assert = require('node:assert/strict');
const env = require('./terrain-check').lab(), { SA, start, rig, debug } = env;
const { vehicle } = require('./terrain-support-check');
const { carriage } = require('./terrain-ai-check');
const dt = 1 / 60;
function hp(s) {
  let value = 0;
  SA.V.each(s.v, c => { value += c.hp || 0; });
  return value;
}

// 试驾迫击炮高出梁底十二像素，矮重车还留十二像素余量。改底盘、换边都不能改变这条界线。
for (const quad of [false, true]) for (const low of [false, true]) for (const side of [0, 1]) {
  const b = start('express', vehicle(env, quad, low), vehicle(env, quad, low));
  const m = b.ter.works.motion, roof = side ? b.e : b.p, shelter = side ? b.p : b.e;
  const warnings = [];
  b.onEvent = (type, data) => {
    if (type === 'terrain' && data.action === 'whistle') warnings.push(b.t);
  };
  debug.place('p', side ? m.bunkers[0] : -272); debug.place('e', side ? 1552 : m.bunkers[1]);
  // 加长的列车从更远的车尾接到龙门，鸣笛仍应早于远端首次碰撞至少五秒。
  debug.step(4.3);
  assert.ok(!m.warn && !m.beam);
  const a = hp(roof), d = hp(shelter);
  debug.step(1);
  assert.ok(m.warn && !m.beam && warnings.length === 1);
  debug.step(7.2);
  const h = m.beam, x = h.x0, y = h.y1;
  for (let i = 0; i < 25; i++) {
    assert.equal(debug.sweep(x - 12, y - 2, x + 118, y - 2).result.cover, h);
    assert.ok(!debug.sweep(x - 12, y + 2, x + 118, y + 2));
  }
  debug.step(2.7);
  assert.ok(!m.warn && !m.beam && !b.ter.solids.includes(h));
  assert.ok(!debug.sweep(x - 12, y - 2, x + 118, y - 2));
  assert.equal(a - hp(roof), low ? 0 : 90);
  assert.equal(hp(shelter), d);
  debug.step(11);
  assert.ok(m.warn && warnings.length === 2 && Math.abs(warnings[1] - warnings[0] - 15.8) < dt);
}
// 不给车平移或瞬移。只接管油门，验证两边都来得及从平车越过车钩进入煤斗。
for (const quad of [false, true]) {
  const b = start('express', rig(quad), rig(quad)), m = b.ter.works.motion;
  const before = hp(b.p) + hp(b.e);
  debug.place('p', -260); debug.place('e', 1545);
  b.replayDriver = s => { s.dir = 0; m.steer(s); };
  debug.step(14.7);
  assert.ok(Math.abs(b.p.pivX - m.bunkers[0]) < 50 && Math.abs(b.e.pivX - m.bunkers[1]) < 50);
  assert.equal(hp(b.p) + hp(b.e), before);
}
// 同一节钩，履带咬链比机械腿过得慢。煤斗只改变承重点，停车在锅炉盖旁不会吃到隔空热伤。
const crossing = [];
for (const quad of [false, true]) {
  const b = start('express', rig(quad), rig(quad)), m = b.ter.works.motion, c = m.joints[1];
  debug.place('p', c.x - 155); debug.place('e', 1980);
  b.replayDriver = s => { s.dir = s === b.p ? 1 : 0; };
  let snag = false, mix = false, time = 0, top = Infinity, bottom = -Infinity;
  for (let i = 0; i < 345; i++) {
    debug.step(dt);
    const s = b.p, pts = s.support.points;
    if (s.coupler) snag = true;
    if (s.pivX >= c.x + 110 && !time) time = b.t;
    if (pts.some(p => p.material === 'coal' && p.pull === 0.64) && pts.some(p => p.material === 'stone')) mix = true;
    top = Math.min(top, c.point.y); bottom = Math.max(bottom, c.point.y);
    assert.ok(Math.abs(c.point.y - b.ter.at(c.x)) < 0.001);
  }
  assert.ok(mix && time && !b.p.dead && bottom - top > 32 && snag !== quad);
  crossing.push(time);
}
assert.ok(crossing[0] > crossing[1] + 0.32);
// 用两辆等温的静止车比较，排除刚越过车钩时额外的锅炉消耗。
for (const quad of [false, true]) for (const right of [false, true]) {
  const b = start('express', rig(quad), rig(quad));
  const z = b.ter.works.climate.zones[+right], hot = right ? b.e : b.p, cold = right ? b.p : b.e;
  debug.place('p', right ? 640 : z.x); debug.place('e', right ? z.x : 640);
  b.replayDriver = s => { s.dir = 0; };
  const old = hp(hot), spare = hp(cold);
  debug.step(2);
  assert.ok(old - hp(hot) > 12 && hp(cold) === spare && hot.heat > cold.heat);
}
// 低顶对照图仍会把预判和实射截在同一块顶板。正式通管另验火箭齐射和两端封顶。
for (const side of ['p', 'e']) {
  const low = SA.TerrainFields.channel();
  low.vault = [[0, 5.47], [52, 5.47]];
  const b = start(low, rig(false), rig(false)), w = b.ter.works;
  debug.place('p', 450); debug.place('e', 830);
  const other = side === 'p' ? 'e' : 'p', target = env.part(other, 'boiler');
  const gun = b[side].weapons.findIndex(a => a.cell.id === 'mortar');
  for (let i = 0; i < 15; i++) assert.equal(debug.trace(side, gun, ...target.xy).blocked, 'cover');
  assert.ok(w.flood.sites.every(p => p.broken == null));
  let hit;
  b.onEvent = (type, data) => { if (type === 'impact') hit = data; };
  b.replayDriver = s => {
    if (s.side !== side) return;
    s.target = target; s.err.y = 6; s.sel = 'mortar'; s.fireHeld = b.t > 0.9 && !s.events.fire;
  };
  debug.step(4);
  assert.equal(hit?.terrain, 'vault');
  assert.ok(Math.abs(hit.y + b.ter.vault.at(hit.x)) < 0.01);
}
// 提高净空后两侧均可从主槽打出整组火箭。正常视野由整段上下钢壳限定，两车远离时允许拉远。
for (const side of ['p', 'e']) {
  const v = carriage(SA, false, 'cannon_s', 'rocket_rack'), b = start('channel', v, v);
  const { top, bottom } = b.ter.works.flood;
  assert.equal(b.bounds.right - b.bounds.left, 92 * env.g);
  for (const x of [b.bounds.left, b.ter.x0, 640, b.ter.x0 + b.ter.len, b.bounds.right]) {
    const hit = debug.sweep(x, top + 280, x, top - 40, 3);
    assert.equal(hit.key, 'vault');
    assert.equal(hit.y, top + 94);
  }
  debug.place('p', 440); debug.place('e', 840);
  const target = env.part(side === 'p' ? 'e' : 'p', 'boiler');
  const gun = b[side].weapons.findIndex(a => a.cell.id === 'rocket_rack');
  assert.ok(debug.trace(side, gun, ...target.xy).hit);
  let hits = 0;
  b.onEvent = (kind, data) => {
    if (kind !== 'impact' || data.w !== 'rocket_rack') return;
    assert.notEqual(data.terrain, 'vault');
    hits++;
  };
  b.replayDriver = a => {
    if (a.side !== side) return;
    a.target = target; a.err.y = 6; a.sel = 'rocket_rack'; a.fireHeld = b.t > 0.9 && !a.events.fire;
  };
  debug.step(0.8);
  assert(Math.abs((bottom - top) / b.cam.h - 0.9) < 0.02);
  assert(Math.abs(b.cam.y + b.cam.h / 2 - (top + bottom) / 2) < 1);
  debug.step(7.2);
  assert.equal(b[side].events.fire, 4);
  assert.equal(hits, 4);
}
// 两端装卸井和中央主槽都能让小迫击炮近距离落弹。两侧各验贴身和相隔一辆车。
for (const side of ['p', 'e']) for (const gap of [96, 192]) for (const end of [-1, 0, 1]) {
  const v = carriage(SA, false, 'cannon_s', 'mortar_s'), b = start('channel', v, v, 48);
  const x = end < 0 ? -550 : end > 0 ? 1830 - gap : 640 - gap / 2;
  debug.place('p', x); debug.place('e', x + gap);
  const s = b[side], other = side === 'p' ? b.e : b.p, before = hp(other);
  const target = env.part(other.side, 'boiler');
  const gun = s.weapons.findIndex(a => a.cell.id === 'mortar_s');
  const ray = debug.trace(side, gun, ...target.xy);
  let hit;
  b.onEvent = (kind, data) => {
    if (kind === 'impact' && data.p === (side === 'p') && data.w === 'mortar_s') hit = data;
  };
  b.replayDriver = a => {
    if (a !== s) return;
    s.target = target; s.err.y = 6; s.sel = 'mortar_s'; s.fireHeld = b.t > 0.9 && !s.events.fire;
  };
  debug.step(4);
  assert.ok(ray.hit && hit?.car && hit.damage > 0 && s.dealt > 0 && hp(other) < before, [side, gap, end]);
}
function openSeal(w, i) {
  const p = w.flood.sites[i], hit = debug.sweep(p.x, p.y + 51, p.x, p.y - 15);
  assert.equal(hit.result.cover, p.piece);
  w.impact(debug.B.p, 'cannon_s', hit);
  assert.ok(p.broken == null && debug.B.ter.solids.includes(p.piece));
  w.impact(debug.B.p, 'cannon_heavy', hit);
  assert.ok(p.broken != null && !debug.B.ter.solids.includes(p.piece));
  assert.ok(w.flood.sites.every(s => s.piece || s.broken == null));
}
{
  const b = start('channel', rig(false), rig(false)), w = b.ter.works;
  const { x, y } = w.flood.sites[6];
  assert.ok(!debug.sweep(x - 110, y, x + 110, y, 4));
  w.flood.burst(x, y, SA.MODULES.cannon_m);
  assert.ok(w.flood.sites.every(p => p.broken == null));
  w.flood.burst(x, y + 96, SA.MODULES.mortar);
  debug.step(0.4);
  assert.equal(w.flood.jets.length, 1);
  assert.ok(w.water.depth(525) < 1);
  const delay = w.gates[0].delay;
  w.flood.burst(x, y, SA.MODULES.mortar);
  assert.equal(w.gates[0].delay, delay);
}
// 每扇承压窗的外圈都能装进真实拱壁。实心重炮在玻璃外 34 像素处刚好能震碎它，不能波及隔窗。
// 地面爆点有时显式传空掩体，不能把它和没有实体的九扇窗判成同一个目标。
for (let i = 0; i < 9; i++) {
  const b = start('channel', rig(), rig()), ter = b.ter, flood = ter.works.flood;
  const windows = flood.sites.filter(p => !p.piece), p = windows[i];
  assert.equal(windows.length, 9);
  for (let n = 0; n < 360; n++) {
    const a = Math.PI * n / 180, r = p.radius + 21;
    const x = p.x + r * Math.cos(a), y = p.y + r * Math.sin(a);
    assert.ok(y > -ter.vault.at(x) && y < ter.at(x));
  }
  const y = p.y + p.radius + 34;
  flood.burst(p.x, y + 0.1, SA.MODULES.cannon_heavy, null);
  assert.ok(flood.sites.every(s => s.broken == null));
  flood.burst(p.x, y - 0.1, SA.MODULES.cannon_heavy, null);
  assert.ok(flood.sites.every(s => (s.broken != null) === (s === p)));
}
// 两个钢墩的底面都在闸外平肩。低射双向实测，车顶高射能越过，两炮打穿之后低射复通。
for (const side of [0, 1]) {
  const b = start('channel', rig(), rig()), ter = b.ter, w = ter.works;
  const p = ter.solids.filter(s => s.tier)[side], x = (p.x0 + p.x1) / 2, dir = side ? -1 : 1;
  assert.equal(ter.at(p.x0), p.y1); assert.equal(ter.at(p.x1), p.y1);
  assert.ok((w.gates[side].x - x) * dir > 48);
  const shot = y => debug.sweep(x - 28 * dir, y, x + 28 * dir, y, 3);
  assert.equal(shot(p.y0 - 9), null);
  for (let i = 0; i < 2; i++) {
    const hit = shot(p.y1 - 31);
    assert.equal(hit.result.cover, p);
    w.impact(side ? b.e : b.p, 'cannon_heavy', hit);
  }
  assert.equal(shot(p.y1 - 31), null);
  assert.ok(w.flood.sites.every(s => s.broken == null));
}
// 以两辆不同吨位的车挨同一股水柱。固定时间取样，不能用最终停在哪一处坡脚推断质量差。
for (const quad of [false, true]) for (const side of [0, 1]) {
  const pushed = [];
  for (const heavy of [false, true]) {
    const v = vehicle(env, quad, heavy), b = start('channel', v, v), w = b.ter.works;
    const p = w.flood.sites[side], startX = p.x + p.dir * 257, car = side ? b.e : b.p;
    debug.place('p', side ? -130 : startX); debug.place('e', side ? startX : 1410);
    openSeal(w, side);
    debug.step(0.55);
    pushed.push(p.dir * (car.pivX - startX));
  }
  assert.ok(pushed[0] > pushed[1] * 1.65 && pushed[1] > 50);
  for (const flee of [false, true]) {
    const b = start('channel', rig(quad), rig(quad)), w = b.ter.works, car = side ? b.e : b.p;
    debug.place('p', side ? -120 : 525); debug.place('e', side ? 752 : 1390);
    openSeal(w, side);
    b.replayDriver = s => { s.dir = 0; if (flee && s === car) w.steer(s); };
    debug.step(6);
    assert.equal(!!car.submerged, !flee);
    assert.equal(car.dead, !flee);
  }
}
// 闭闸前可能要停在坡中等候。先验干坡静置，排除靠起步动力撑住车头的假通过。
for (const x of [40, 431, 849, 1240]) {
  const b = start('channel', rig(true), rig(true)), right = x > 640, s = right ? b.p : b.e;
  debug.place(right ? 'e' : 'p', right ? 1640 : -360);
  debug.place(s.side, x);
  debug.step(6);
  assert.ok(!s.dead && !s.tippedSpan && s.support.stable && Math.abs(s.pivX - x) < 1, [x, s.pivX]);
}
// 在槽底等到涨水再出发，或等中央窗破后第 244 帧在湿坡上起步。两组都要涉水、赶上闭闸周期并撞开钢墩。
// 槽底用远窗引水，避免水柱直接把试车送出洼地。坡上组等水柱消失后再放车，排除冲击造成的假翻覆。
for (const side of [0, 1]) for (const reverse of [false, true]) {
  for (const [quad, heavy, onSlope] of [[true, false, false], [true, false, true], [false, false, true],
    [true, true, true], [false, true, true]]) {
    const left = !!side !== reverse, v = vehicle(env, quad, heavy), dir = side ? 1 : -1;
    const b = start('channel', left ? v : rig(), left ? rig() : v), w = b.ter.works;
    const s = left ? b.p : b.e, gate = w.gates[side], stop = b.ter.solids.filter(p => p.tier)[side];
    const from = onSlope ? 431 : 520, x = side ? 1280 - from : from, p = w.flood.sites[onSlope ? 6 : 2];
    w.flood.burst(p.x, p.y, SA.MODULES.cannon_heavy);
    if (onSlope) debug.step(244 * dt);
    debug.place(left ? 'e' : 'p', left ? b.bounds.right - 112 : b.bounds.left + 112);
    debug.place(s.side, x);
    if (!onSlope) debug.step(108 * dt);
    let wet = 0, waiting = 0, waited = false, closed = false;
    b.replayDriver = a => { a.dir = a === s ? dir : 0; };
    for (let i = 0; i < 18 * 60 && !b.done && (s.pivX - gate.x) * dir < 160; i++) {
      debug.step(dt);
      if (s.wet > 1 && s.vx * dir > 1) wet++;
      // 只统计进闸一侧连续静候的时间，越闸后撞上钢墩不能算等闸。
      const remaining = (gate.x - s.pivX) * dir;
      if (gate.down === 1) closed = true;
      if (gate.down === 1 && remaining > 0 && remaining < 110 && Math.abs(s.vx) < 1) waiting++;
      else waiting = 0;
      if (waiting >= 20) waited = true;
      assert.ok(!s.dead && !s.tippedSpan && !s.pinned, [x, s.side, quad, heavy, b.t, s.pivX]);
    }
    if (!onSlope) assert.ok(waited, [x, s.side, reverse]);
    assert.ok(closed && wet > 10 && stop.hp <= 0 && (s.pivX - gate.x) * dir >= 160);
  }
}
// 气密闸只落到车顶高度。低车头先进入，迫击炮抵梁才停；反向退出不能再被这根梁挡住。
for (const quad of [false, true]) for (const side of ['p', 'e']) {
  const b = start('channel', rig(quad), rig(quad)), w = b.ter.works;
  const dir = side === 'p' ? 1 : -1, s = b[side], gate = w.gates[side === 'p' ? 0 : 1];
  const beam = gate.pieces[0];
  const move = d => dir * (w.move(s, s.x + dir * d, dt) - s.x);
  gate.delay = 0;
  debug.step(100 * dt);
  for (const distance of [82, 62]) {
    debug.place(side, gate.x - dir * distance);
    const m = env.part(side, 'mortar'), box = env.api.modBox(s, m.r, m.c, 'mortar');
    const gap = dir > 0 ? beam.x0 - box.x1 : box.x0 - beam.x1;
    assert.ok(box.y0 < beam.y1 && gap > 12);
    assert.ok(Math.abs(move(12) - 12) < 1e-6);
    // 梁在半程时，车头已经低于梁底的车仍可能因贴坡把后排高炮送进梁侧。
    // 平放时恰好抵梁，车身有倾角时比实物接触点早一像素停下。
    const clearance = Math.abs(s.kw) > 1e-7 ? 1 : 0;
    assert.ok(Math.abs(move(gap + 2) - (gap - clearance)) < 1e-6);
    assert.ok(Math.abs(move(-12) + 12) < 1e-6);
  }
  // 重新接地后迫击炮已压进近侧梁沿数像素，不能再靠下一步油门挤过去。
  debug.place(side, gate.x - dir * 28);
  const m = env.part(side, 'mortar'), box = env.api.modBox(s, m.r, m.c, 'mortar');
  const overlap = dir > 0 ? box.x1 - beam.x0 : beam.x1 - box.x0;
  assert.ok(box.y0 < beam.y1 && overlap > 0 && overlap < 6);
  assert.ok(Math.abs(move(2)) < 1e-6 && Math.abs(move(-12) + 12) < 1e-6);
  debug.place(side, gate.x - dir * 110);
  debug.step(0.4);
  assert.equal(gate.down, 1);
  // 车头下坡时小炮比平放车宽更早到达铁帘。留一像素让停下后的悬挂继续贴坡。
  debug.place(side, gate.x - dir * 110);
  const gun = env.part(side, 'cannon_s'), nose = env.api.modBox(s, gun.r, gun.c, 'cannon_s');
  const gap = dir > 0 ? beam.x0 - nose.x1 : nose.x0 - beam.x1;
  assert.ok(gap > 1 && gap < 24 && nose.y0 < beam.y1);
  assert.ok(Math.abs(move(24) - (gap - 1)) < 1e-6);
  // 近侧炮身已压进闭闸时，平放车身虽还有余地，继续给油也不能挤入或被弹回。
  debug.place(side, gate.x - dir * 82);
  const front = env.api.frontEdge(s);
  const room = dir > 0 ? beam.x0 - front : front - beam.x1;
  assert.ok(room > 0 && room < 12 && Math.abs(move(12)) < 1e-6);
  assert.ok(Math.abs(move(-12) + 12) < 1e-6);
  // 从闸外连续给油，逐帧查贴地后的实物前沿。静态求距正确也可能在车身继续俯仰时挤入。
  debug.place(side, gate.x - dir * 110);
  b.replayDriver = car => { car.dir = car === s ? dir : 0; };
  let closest = Infinity;
  for (let i = 0; i < 80; i++) {
    debug.step(dt);
    assert.ok(gate.down === 1 && !s.pinned);
    SA.V.each(s.v, (cell, r, c) => {
      if (!SA.V.alive(cell)) return;
      const q = env.api.modBox(s, r, c, cell.id);
      if (q.y0 < beam.y1) closest = Math.min(closest, dir > 0 ? beam.x0 - q.x1 : q.x0 - beam.x1);
    });
  }
  assert.ok(closest >= -1e-7 && closest < 2);
}
// 开闸、夹车、遮挡、排水复通和第二轮预警。两道闸只响一组铃，不能每帧重复发声。
{
  const b = start('channel', rig(false), rig(false)), w = b.ter.works, gate = w.gates[0];
  const x = gate.x, y = gate.floor - 107, bells = [];
  debug.place('p', x); debug.place('e', 1560);
  const cross = () => debug.sweep(x - 90, y, x + 90, y);
  b.onEvent = (type, data) => { if (type === 'terrain' && data.kind === 'bell') bells.push(b.t); };
  debug.step(8);
  assert.ok(!bells.length && !cross() && !w.water.depth(525));
  openSeal(w, 1);
  const before = hp(b.p);
  debug.step(2.3);
  assert.ok(w.gates.every(a => a.warn && !a.down) && !cross());
  debug.step(2.2);
  assert.ok(b.p.pinned && hp(b.p) < before && w.gates.every(a => a.down === 1));
  assert.equal(cross().result.cover, gate.shutter);
  assert.equal(w.move(b.p, b.p.x + 12, dt), b.p.x);
  debug.step(5);
  assert.ok(!b.p.pinned && !cross() && !w.water.depth(525));
  debug.step(6);
  assert.equal(bells.length, 2);
  assert.ok(Math.abs(bells[1] - bells[0] - gate.period) < dt);
}
console.log('海底隧道固定长管、九成取景、双向火箭、低顶对照与装卸井实射、舷窗、双侧爆管、质量差、沉没、撤离、干坡静置、湿坡等闸和双向撞墩、夹车、排水与铜铃周期通过');
console.log('装甲列车车顶、限高、穿弹、预警、双侧抢避、松煤、热盖与车钩通过', crossing);
