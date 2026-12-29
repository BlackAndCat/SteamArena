// 干土试驾对照。运行 node tools/terrain-contour-check.js，浏览器用 ?feel=1&terrain=spur 或 basin。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');
const env = lab(), { SA, api, debug, part, rig, sample, start, g } = env;
const mid = 640, round = x => Math.round(x * 100) / 100;

// 单峰低车对峰顶、两车隔盆和同在盆底。直射近景同时保留最高炮塔和两车之间的最低处。
function framing(field, left, right) {
  const b = start(field, rig(false), rig(true));
  debug.place('p', left); debug.place('e', right);
  b.p.sel = 'mg_s';
  debug.step(2);
  const { ter, cam } = b;
  const road = [ter.at(left), ter.at(right), ...ter.points.filter(p => p.x > left && p.x < right).map(p => p.y)];
  const margin = (cam.y + cam.h - Math.max(...road)) * cam.z;
  assert(margin > 55, [field, left, right, '低处可见余量', margin]);
  // 两辆试驾车的迫击炮都是最高的两格方块。斜坡上量旋转后的最高角，不能只验模块中心。
  for (const s of [b.p, b.e]) {
    const a = api.tiltOf(s), y = part(s.side, 'mortar').xy[1];
    const top = y - g / 2 * (Math.abs(Math.sin(a)) + Math.abs(Math.cos(a)));
    const head = (top - cam.y) * cam.z;
    assert(head > 90, [field, left, right, s.side, '车顶净空', head]);
  }
}

// 同一车架从坡脚静起，半坡松手、停稳、登顶、再倒回。倒车上坡时把陪练换到另一端，避免相撞。
function climb(field, low, high, quad, heavy, reverse) {
  const dir = Math.sign(high - low), left = (dir > 0) !== reverse, v = vehicle(env, quad, heavy);
  const b = start(field, left ? v : rig(false), left ? rig(false) : v);
  const s = left ? b.p : b.e, foe = left ? b.e : b.p;
  debug.place(foe.side, left ? b.bounds.right - 108 : b.bounds.left + 108);
  debug.place(s.side, low - dir * g);
  let pedal;
  b.replayDriver = a => { a.dir = a === s ? pedal : 0; };
  function drive(input, done) {
    pedal = input;
    for (let i = 0; i < 1500 && !b.done; i++) {
      debug.step(1 / 60);
      assert(s.support && !s.support.air && !s.dead && !s.tippedSpan, [field, low, high, s.pivX]);
      if (done(i)) return;
    }
    assert.fail([field, low, high, quad, heavy, reverse, '未完成', input, s.pivX]);
  }
  const parked = i => i >= 59 && Math.abs(s.vx) < 0.01;
  drive(dir, () => (s.pivX - low) * dir >= Math.abs(high - low) * 0.55);
  drive(0, parked);
  assert((high - s.pivX) * dir > 0, '半坡停不住');
  drive(dir, () => (s.pivX - high) * dir > 8);
  drive(0, parked);
  assert((s.pivX - high) * dir >= 0, '未能在坡顶停稳');
  drive(-dir, () => (s.pivX - low) * dir < -24);
}

// 干土下沿用普通土层的积水规则。重炮连续命中后，正驶和倒驶都要有真实承重点经过坑底。
function crater(field, dir, quad, heavy, reverse) {
  const x = field === 'spur' ? 784 : mid, left = (dir > 0) !== reverse, v = vehicle(env, quad, heavy);
  const b = start(field, left ? v : rig(false), left ? rig(false) : v), t = b.ter;
  const s = left ? b.p : b.e, foe = left ? b.e : b.p, level = t.at(x);
  for (let i = 0; i < 2; i++) SA.TerrainDamage.impact(t, 'cannon_heavy', x);
  assert.equal(t.at(x) - level, 32);
  assert.equal(t.materialAt(x), 'marsh');
  // 保持左右车次序，倒车时让陪练停在退路的另一面。
  debug.place(foe.side, x + (left ? 540 : -540));
  debug.place(s.side, x - dir * 202);
  b.replayDriver = a => { a.dir = a === s ? dir : 0; };
  let wet = false;
  for (let i = 0; i < 1320 && !b.done; i++) {
    debug.step(1 / 60);
    assert(s.support && !s.support.air && !s.dead && !s.tippedSpan);
    wet ||= s.support.points.some(p => p.load && p.material === 'marsh');
    if ((s.pivX - x) * dir > 186) return assert(wet, '未承压过坑');
  }
  assert.fail([field, dir, quad, heavy, reverse, '未能驶出破口', s.pivX]);
}

// 同一敌车从出生处瞄准锅炉与车顶。新盆地横移到两侧仍能掩住低处，采石沟已露出车身。
function shelter(field, dir, quad) {
  const b = start(field, rig(dir > 0 && quad), rig(dir < 0 && quad));
  const s = dir > 0 ? b.p : b.e, o = s === b.p ? b.e : b.p;
  const i = o.weapons.findIndex(w => w.cell.id === 'mg_s');
  // 此段只比较坡体遮挡。复制同炮位的机枪并延长测试射程，避免把远端失效误作山坡遮住车顶。
  // 下方 advance 仍用正式机枪的射程、伤害和真实油门验证接近后的实弹命中。
  const gun = o.weapons[i], probe = { ...gun, m: { ...gun.m, range: 4000 } };
  const line = id => {
    const xy = part(s.side, id).xy, aim = api.aimAngle(o, probe, ...xy);
    return api.predict(o, s, probe, aim.a);
  };
  for (const dx of [-4, 0, 4]) {
    debug.place(s.side, mid + dir * dx * g);
    if (field === 'basin' || !dx) assert.equal(line('boiler').blocked, 'hill');
    else if (dx < 0) assert(line('boiler').hit);
    const hit = line('mortar').hit;
    assert.equal(hit && s.v[hit.layer][hit.r][hit.c].id, 'mortar', '车顶不能跟着锅炉一起隐去');
    const xy = part(s.side, 'mortar').xy, natural = debug.trace(o.side, i, ...xy);
    const mouth = api.muzzle(o, gun, natural.aim.a);
    if (Math.hypot(xy[0] - mouth[0], xy[1] - mouth[1]) > gun.m.range) {
      assert.equal(natural.contact?.key, 'range', '已露出的远端车顶仍应受正式机枪射程限制');
      assert(!natural.hit);
    }
  }
}

// 真实油门接近。同一瞄点第一次出现可命中的弹道就松手，用实弹记录制动后首次伤害。
function advance(field, dir, quad, bottom, geometry = false) {
  let result;
  sample(field, dir, rig(quad), rig(false), 48, (b, s, o) => {
    if (bottom) debug.place(s.side, mid);
    const from = s.pivX, aim = part(o.side, 'boiler').xy, index = s.weapons.findIndex(w => w.cell.id === 'mg_s');
    // 原坡形对照需要在同一出生位置比较遮挡何时打开，只延长这辆临时战斗车的机枪射程。
    // 正式射程另跑一次，避免把轻弹消散造成的额外接近距离混入峰顶与盆地的几何差异。
    if (geometry) s.weapons[index].m = { ...s.weapons[index].m, range: 4000 };
    let open, when;
    b.replaySeat = s;
    b.replayDriver = a => {
      if (a !== s) return;
      if (open == null) {
        const ray = debug.trace(s.side, index, ...aim);
        if (ray.aim.reach && ray.hit) { open = s.pivX; when = b.t; }
      }
      b.aim = aim;
      s.dir = open == null ? dir : 0;
      s.sel = 'mg_s';
      s.fireHeld = open != null && Math.abs(s.vx) < 0.01 && b.t > when + 0.7;
    };
    return () => {
      assert(!s.dead && !s.tippedSpan && b.t < 18, [field, dir, quad, '未能反击']);
      if (!s.dealt) return false;
      assert(s.events.fire && !b.contact);
      result = { distance: round((open - from) * dir), stop: round(s.pivX), hit: round(b.t) };
      return true;
    };
  });
  assert(result);
  return result;
}

for (const field of ['spur', 'basin']) {
  const trial = SA.CampUI.terrainTrial(field, false);
  const b = debug.startSeeded(trial, 48), { ter } = b;
  assert(SA.Terrain.has(field) && !Object.hasOwn(SA.TerrainFields, field));
  assert.equal(b.speed, 1);
  assert.equal(ter.frontGap, 36 * g);
  assert.equal(ter.len, 48 * g);
  for (const s of [b.p, b.e]) for (const p of s.support.points) assert.equal(ter.at(p.x), 648);
  for (const [i, p] of ter.points.entries()) {
    assert.equal(ter.materialAt(p.x), 'dirt');
    if (!p.slope) continue;
    const end = ter.points[i + 1];
    assert.equal(ter.points[i - 1].slope, 0);
    assert.equal(end.slope, 0);
    assert([48, 72, 96, 120].some(span => Number.isInteger((end.x - p.x) / span)));
    const [low, high] = p.y > end.y ? [p.x, end.x] : [end.x, p.x];
    for (const quad of [false, true]) for (const heavy of [false, true]) for (const back of [false, true])
      climb(field, low, high, quad, heavy, back);
  }
  for (const dir of [1, -1]) for (const quad of [false, true])
    for (const heavy of [false, true]) for (const back of [false, true]) crater(field, dir, quad, heavy, back);
}

for (const quad of [false, true]) for (const dir of [1, -1]) {
  for (const id of ['basin', 'quarry']) shelter(id, dir, quad);
  const peak = advance('spur', dir, quad, false, true);
  const valley = advance('basin', dir, quad, true, true);
  const old = advance('quarry', dir, quad, true, true);
  assert(peak.distance > 10 * g);
  assert(dir > 0 ? peak.stop < 712 : peak.stop >= 712 && peak.stop <= 856);
  assert(valley.distance > old.distance + 2 * g);
  for (const [field, bottom] of [['spur', false], ['basin', true], ['quarry', true]])
    advance(field, dir, quad, bottom);
  console.log(quad ? '四足' : '履带', dir, '单峰', peak, '盆底', valley, '旧沟', old);
}
framing('spur', -100, 780);
framing('spur', 800, 1300);
framing('spur', 976, 1240);
framing('basin', 66, 1215);
framing('basin', 485, 795);
framing('basin', 112, 352);
framing('basin', 928, 1168);
