// 干土接地与抢停回放。真实油门、制动、关节、火控和伤害均由战斗循环推进。
// 运行 node tools/terrain-support-check.js。浏览器用 ?feel=2&terrain=short 重走半格断口。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const mid = 640, dt = 1 / 60;
const rounded = x => Math.round(x * 1000) / 1000;
const median = xs => {
  const a = xs.slice().sort((a, b) => a - b);
  if (!a.length) return null;
  return rounded((a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2);
};

// 轻车沿用原试驾。重车用一档动力拖动水箱、重炮和两节四足或四节履带，保留较低的功重比。
function vehicle({ SA, rig }, quad, heavy) {
  if (!heavy) return rig(quad);
  const base = quad ? [[10, 4, 'quad'], [10, 8, 'quad']] : [4, 6, 8, 10].map(c => [10, c, 'track']);
  const parts = [...base, [8, 4, 'water'], [8, 6, 'boiler'], [8, 8, 'boiler_s'], [8, 9, 'cannon_heavy'],
    [7, 6, 'helmet'], [7, 7, 'plate'], [7, 8, 'plate']];
  return SA.V.fromCells('', parts.map(p => [0, ...p, 1]));
}

// 横坐标始终以车架中心为基准。右起组使用敌方实车，交换朝向和车位，不能仅镜像输入。
function drive(env, field, car, dir, seed, from, reverse = false) {
  const { start, debug, rig } = env, spare = rig(false);
  const b = start(field, dir > 0 ? car : spare, dir > 0 ? spare : car, seed);
  const side = dir > 0 ? 'p' : 'e', s = b[side], gap = b.ter.gaps[0];
  debug.place(side, mid + dir * from);
  let turned = !reverse, bridge = 0, down = 0, unstable = 0, last = s.yo, jump = 0, wobble = 0;
  const locks = new Map();
  b.replayDriver = a => { if (a === s) a.dir = turned ? dir : -dir; };
  for (let frame = 1; frame <= 900; frame++) {
    if (!turned && dir * (s.pivX - mid) <= 0) turned = true;
    debug.step(dt);
    const h = s.support;
    assert(h && !s.dead, '完好底盘不应失去全部支撑');
    let loads = 0, moment = 0, inside = false;
    for (const p of h.points) {
      if (!p.load) { locks.delete(p); continue; }
      assert(!p.swing && !p.air && Math.abs(b.ter.at(p.x) - p.y) < 1e-6, '悬空或穿土的脚轮参与承重');
      if (p.spec) {
        if (locks.has(p)) assert.equal(p.x, locks.get(p), '承重脚滑移');
        locks.set(p, p.x);
        const offsets = s.gnd[p.key], [x, lift] = offsets.feet[p.index];
        assert(Math.abs(x) <= 24.01 && lift === 0 && offsets[p.index] <= p.spec.extension(p.index, x) + 0.01);
      }
      const margin = p.spec?.r || 0;
      if (gap && p.x + margin > gap.left + 1e-6 && p.x - margin < gap.right - 1e-6) inside = true;
      loads += p.load; moment += p.load * (p.x - h.com);
    }
    assert(Math.abs(loads - 1) < 1e-6 && h.coverage >= 0 && h.coverage <= 1, '载荷或接地比例不守恒');
    if (h.stable) assert(Math.abs(moment) < 1e-5, '承重力矩失衡');
    jump = Math.max(jump, Math.abs(last - s.yo)); last = s.yo;
    if (inside) down++;
    if (gap && !h.stable && Math.abs(s.pivX - mid) < (gap.right - gap.left) / 2 + 60) unstable++;
    if (gap && h.lo <= gap.left && h.hi >= gap.right && h.stable && !inside) bridge++;
    if (Math.abs(s.pivX - mid) < 48) wobble = Math.max(wobble, Math.abs(s.kw));
    if (turned && dir * (s.pivX - mid) >= 168) return { frame, bridge, down, unstable, jump, wobble };
  }
  assert.fail(JSON.stringify({ field, dir, seed, from, reverse, x: s.pivX, speed: s.vx }));
}

function escape(env) {
  const rows = [];
  for (const quad of [false, true]) for (const heavy of [false, true]) {
    const v = vehicle(env, quad, heavy), stats = env.SA.V.stats(v);
    assert(stats.canDeploy, stats.problems.join('、'));
    for (const field of ['ridge', 'short', 'quarry', 'wide', 'deep']) for (const dir of [1, -1]) {
      const tests = [];
      for (let i = 0; i < 10; i++) {
        // 原地静起四次，其余交换冲入距离和反向前的助跑距离，走不同的换脚相位。
        const from = i % 3 === 0 ? 0 : i % 3 === 1 ? -210 - 4 * i : 40 + i;
        const r = drive(env, field, v, dir, 41 + i, from, from > 0);
        if (field === 'short' && quad && !heavy && from < 0) {
          assert(r.bridge > 8 && !r.down && !r.unstable, '轻四足跨岸时有承重脚踏进了沟');
          assert(r.wobble < 0.035, '跨岸时车头仍明显下沉');
        }
        tests.push(r);
      }
      rows.push([field, quad ? '四足' : '履带', stats.weight, dir, tests.length,
        Math.max(...tests.map(r => r.frame)), rounded(Math.max(...tests.map(r => r.jump)))]);
    }
  }
  return rows;
}

// 每次从实际试驾图纸取一份，左右两岸整体平移，只加宽沟底。尖底断口保留四分之一格的旧扫描，
// 现用短沟在半格与四分之三格之间逐像素复查，分清稳定跨岸和偶尔够到。
function wider({ SA, g }, id, width) {
  const field = SA.Terrain.create(id, mid, 648).def;
  const gap = field.gaps[0], [left, right] = gap;
  const shift = (width / g - (right - left)) / 2;
  // 尖底图纸的两处坡底同坐标，按折点顺序分别随左岸和右岸移动。
  const i = field.profile.findIndex(p => p[0] === left);
  assert.equal(field.profile[i + 3][0], right);
  for (let j = 0; j < 4; j++) field.profile[i + j][0] += j < 2 ? -shift : shift;
  gap[0] -= shift;
  gap[1] += shift;
  return field;
}

function spanLimit(env, id) {
  const { rig, g } = env, v = rig(true), samples = [];
  for (let w = g / 2; w <= 2.5 * g; w += id === 'short' && w < 0.75 * g ? 1 : g / 4) {
    const field = wider(env, id, w);
    if (id === 'notch') assert.deepEqual(field.profile, env.SA.Terrain.quarry(w / g, 1 / 6, 0.25, 1.8, 6).profile);
    const both = [1, -1].map(dir => {
      let success = 0;
      for (let i = 0; i < 10; i++) {
        const r = drive(env, field, v, dir, 41 + i, -180 - 5 * i);
        if (r.bridge && !r.down && !r.unstable) success++;
      }
      return success;
    });
    samples.push([w, ...both]);
  }
  assert.deepEqual(samples[0], [g / 2, 10, 10]);
  assert.deepEqual(samples.at(-1), [2.5 * g, 0, 0]);
  return samples;
}

// 同一局不重建脚态。每驶过一次断口就松手停稳，留出时间让摆腿归位，再向反方向驶回。
function crossings({ debug, start, rig }, dir, field = 'short') {
  const v = rig(true), spare = rig(false), side = dir > 0 ? 'p' : 'e';
  const b = start(field, dir > 0 ? v : spare, dir > 0 ? spare : v), s = b[side];
  const gap = b.ter.gaps[0], locks = new Map();
  debug.place(side, mid - dir * 135);
  let go = dir, turns = 0, brakes = 0, bridge = false;
  b.replayDriver = a => { if (a === s) a.dir = brakes ? 0 : go; };
  for (let frame = 0; frame < 5400 && !b.done && turns < 10; frame++) {
    debug.step(dt);
    const h = s.support;
    assert(h?.points.some(p => p.load), '四脚都没有支撑');
    if (Math.abs(s.pivX - mid) < 72) assert(h.stable, '跨岸换脚时重心越界');
    if (h.lo < gap.left && h.hi > gap.right && h.stable) bridge = true;
    for (const p of h.points) {
      if (!p.load) { locks.delete(p); continue; }
      if (locks.has(p)) assert.equal(locks.get(p), p.x, '往返时承重脚滑移');
      locks.set(p, p.x);
      assert(p.x + p.spec.r <= gap.left + 1e-5 || p.x - p.spec.r >= gap.right - 1e-5, '脚掌压到缺口');
    }
    if (!brakes && (s.pivX - mid) * go >= 80) brakes = 1;
    if (brakes && !s.vx && ++brakes > 10) {
      assert(bridge, '整趟没有同时站在两岸');
      go *= -1; brakes = 0; turns++; bridge = false;
    }
  }
  assert.equal(turns, 10);
  return turns;
}

// 人造碎齿只用于验证完全失足。每段六像素，短于脚掌，支撑器不得凭空给出牵引或固定高度。
function unsupported({ SA, debug, start, rig }) {
  const spec = SA.Terrain.quarry(0, 0);
  const teeth = Array.from({ length: 81 }, (_, i) => [19 + i / 8, i % 2 / 32]);
  spec.profile = [[0, 0], [18, 0], ...teeth, [30, 0], [48, 0]];
  const b = start(spec, rig(true), rig(false)), s = b.p;
  debug.place('p', mid);
  assert(s.support.air && !s.support.coverage && s.support.points.every(p => !p.load && p.wait));
  s.yo = 0;
  debug.step(dt);
  assert(s.yo > 0 && s.yo < 1, '全脚悬空后没有从静止下落');
  debug.step(1);
  assert(Math.abs(s.yo - (21 - 1.5)) < 0.01 && !s.support.coverage, '腹板未在最高齿处托底');
  debug.place('p', mid - 480);
  debug.step(0.5);
  assert(s.support.stable && s.support.coverage === 1 && Math.abs(s.yo) < 0.01);
}

// 在真实伤害刷新前后比对承重脚。两节底盘失去前节和后节的倾覆方向必须相反。
function damage(env) {
  const { debug, start, rig, SA } = env;
  const base = s => {
    const mods = [];
    SA.V.each(s.v, (c, r, k) => { if (c.id === s.chassisId) mods.push([r, k]); });
    return mods;
  };
  for (const dir of [1, -1]) {
    const v = vehicle(env, true, true), side = dir > 0 ? 'p' : 'e';
    const b = start('short', dir > 0 ? v : rig(false), dir > 0 ? rig(false) : v), s = b[side];
    debug.place(side, mid - dir * 400);
    b.replayDriver = z => { if (z === s) z.dir = dir; };
    debug.step(0.95);
    const [rear, front] = base(s);
    const locks = s.support.points.filter(p => p.load && p.key === front.join(',')).map(p => [p, p.x]);
    assert(locks.length);
    debug.damage(side, ...rear, 'body', 10000);
    debug.step(dt);
    assert.equal(s.runningGear.feet.length, 4);
    for (const [p, x] of locks) assert(s.support.points.includes(p) && p.load && p.x === x, '幸存脚被重置');
  }
  for (const quad of [false, true]) for (const sign of [1, -1]) {
    const b = start('quarry', vehicle(env, quad, true), rig(false));
    debug.place('p', sign > 0 ? 900 : 428);
    const mods = base(b.p);
    if (sign < 0) mods.reverse();
    for (const pos of mods.slice(0, mods.length / 2)) debug.damage('p', ...pos, 'body', 10000);
    debug.step(dt);
    const h = b.p.support;
    assert(!h.stable && h.coverage < 1 && h.offset * sign < 0);
    debug.step(3);
    assert(b.p.dead && b.p.events.tipped && b.p.tipAxis.sign === sign, '失去半边支撑后未绕承重边倾覆');
  }
}

// 按绘制使用的真实两段骨长独立验算髋到踝的距离。马腿扣掉旋转的末节，龙腿扣掉后伸的跗骨。
// 近排髋高十像素，远排整体上移三像素，两排到各自脚底的垂直距离都是三十八像素。
function checkJoints(key, p, x, y, lift) {
  const bones = { gren: [17, 19, 4.6], pedrail: [16, 21, 5.6], knight: [14, 18, 5],
    anchor: [15, 16, 8.5], gothic: [19, 22, 4.4], dragon: [16, 13, 12.5], centaur: [15, 13, 4.8] }[key];
  if (!bones) return;
  const [a, b, ankle] = bones;
  let dx = p.spec.x[p.index] + x - [22, 74, 24, 76][p.index], dy = 38 + y - ankle;
  if (key === 'dragon') dx -= 6;
  if (key === 'centaur') {
    const fold = Math.min(1, lift / 5), angle = p.index % 2 ? -0.04 + fold * 0.95 : 0.12 + fold * 0.55;
    dx += 11 * Math.sin(angle) - 1.2 - 1.5 * fold;
    dy += 1.4 * fold - 11 * Math.cos(angle);
  }
  const d = Math.hypot(dx, dy);
  assert(d <= a + b + 0.01 && d >= Math.abs(a - b), key + ' 关节越界 ' + d);
}

// 把精灵使用的脚位投回世界坐标。空中脚不能负重，触地时也不能临时换到另一个点。
function checkStance(b, s, key, dir, goals, expected = 1) {
  let total = s.support.brace?.load || 0;
  // 车架绕整车占格中点旋转，前伸的铲斗也占两格。每格宽二十四像素。
  const co = 1 / Math.hypot(1, s.kw), center = (s.minCol + s.frontCol + 1) * 12;
  for (const p of s.support.points) {
    const pose = s.gnd[p.key], [x, lift] = pose.feet[p.index], y = pose[p.index] - lift;
    checkJoints(key, p, x, y, lift);
    const arm = dir * (p.local + x - center);
    const px = s.pivX + (arm - s.kw * y) * co, py = 648 + s.yo + (y + s.kw * arm) * co;
    assert(py <= b.ter.at(px) + 0.1, key + ' 脚底穿地');
    if (p.load) {
      assert(!p.swing && !p.wait && !p.air && Math.abs(p.y - b.ter.at(p.x)) < 1e-6);
      assert(lift === 0 && y <= p.spec.extension(p.index, x) + 0.01);
      assert(Math.hypot(px - p.x, py - p.y) < 0.02, key + ' 脚位偏离承重点');
      total += p.load;
    }
    if (p.swing) goals.set(p, p.to);
    else {
      if (!p.wait && goals.has(p)) assert(Math.abs(p.x - goals.get(p)) < 1e-5, key + ' 着地时更换落点');
      goals.delete(p);
    }
  }
  assert(Math.abs(total - expected) < 1e-6, key + ' 承重不守恒');
}

// 从原有试驾车换装真实的四足外观。腿节、脚掌和关节都是对应实车的参数。
function quadLook(env, { key, mt }, heavy = false) {
  const { SA } = env;
  const items = [];
  SA.V.each(vehicle(env, true, heavy), (c, r, k) => items.push([0, r, k, c.id, mt]));
  const v = SA.V.fromCells('', items);
  SA.V.each(v, c => { if (c.id === 'quad') c.look = key; });
  assert(SA.V.stats(v).canDeploy, key);
  return v;
}

// 使用原先能复现失稳的刹车点。松手停稳再起和急反向都要保留上一帧脚位，
// 包括未能落地的脚。每一帧检查完整关节行程、实际落点和载荷。
function brakeRuns(env, field, cases) {
  const { SA, start, debug, rig } = env;
  let count = 0, shortened = 0;
  for (const [key, at, reverse, from = -310, heavy = false] of cases) for (const dir of [1, -1]) {
    const v = quadLook(env, SA.LEGLAB.Q6.SET.find(item => item.key === key), heavy), spare = rig(false);
    const b = start(field, dir > 0 ? v : spare, dir > 0 ? spare : v);
    const s = dir > 0 ? b.p : b.e, other = dir > 0 ? b.e : b.p, x = () => dir * (s.pivX - mid);
    debug.place(other.side, mid + dir * 546);
    debug.place(s.side, mid + dir * from);
    assert.equal(s.runningGear.feet.length, heavy ? 8 : 4, '实装底盘节数不符');
    const goals = new Map();
    let braking = false, still = 0, done = false;
    b.replayDriver = a => {
      if (a === s) a.dir = !braking || still >= 60 ? dir : reverse ? -dir : 0;
    };
    for (let i = 0; i < 1200 && !b.done; i++) {
      if (x() >= at) braking = true;
      const last = s.runningGear.step, u = last?.u, prev = x(), support = s.support;
      const loaded = support.points.filter(p => p.joint && p.load), co = 1 / Math.hypot(1, s.kw), y = s.yo;
      debug.step(dt);
      assert(!b.contact && !s.taken && !s.dead && !s.tip && s.support && !s.support.air, [key, dir, at, i].join('/'));
      if (heavy) assert(Math.abs(s.yo - y) < SA.MODULES.quad.susp.up, '双节四足换脚时跳过全部上收行程 ' + [field, key, dir, i, s.yo - y]);
      checkStance(b, s, key, dir, goals);
      // 用抬脚前的实际负重腿复算干土行程，不能用曾悬空或本步已抬起的脚触发收步。
      const step = s.runningGear.step;
      if (step && step !== last && step.braced && field !== 'marsh') {
        const center = (s.frame.rear + s.frame.nose) / 2;
        assert(loaded.some(p => {
          const hip = s.pivX + dir * (p.local - center) * co;
          const remaining = p.spec.limit * 0.65 * co + step.dir * (p.x - hip);
          return p.pair !== step.pair && remaining <= 3 * Math.abs(x() - prev) + 1e-6;
        }), key + ' 无实际承重腿接近行程上限');
      }
      // 低抓地或承重关节已接近行程上限时，刹车才允许按最短步落脚。落地帧也不能跳过步相。
      if (last && (!step || last === step) && !last.lower) {
        assert(last.u - u <= 1 / 3 + 1e-8);
        if (last.u - u > Math.abs(x() - prev) / last.length + 1e-8) {
          assert(s.roadBrake && last.shortStep && (support.road.grip < support.coverage || last.braced));
          shortened++;
        }
      }
      if (braking && !reverse && still < 60) {
        still = s.vx ? 0 : still + 1;
        if (still === 60) assert(s.support.stable);
      }
      if (reverse ? braking && x() <= -310 : still >= 60 && x() >= 304) { done = true; break; }
    }
    assert(done, '刹车后未能驶离 ' + [key, dir, at]);
    count++;
  }
  if (field === 'marsh' || field === 'short') assert(shortened > 0, field + ' 未覆盖制动收步');
  return count;
}

// 双节四足在深沟刹停再起或折返时，可能一只脚也够不到地面。实车仍有水平余速，
// 但不能靠这段滑行继续迈步，也不能套用坡道阻力。左右交换同一底盘，不带玩家成长。
function freeFeet(env) {
  const { SA, debug, rig, sample } = env;
  const v = quadLook(env, SA.LEGLAB.Q6.SET.find(item => item.key === 'knight'), true);
  for (const [from, at, reverse] of [[-426.5, -122.375, true], [-383.75, -127.25, false]]) {
    for (const dir of [1, -1]) {
      const goals = new Map();
      let braking = false, restart = false, still = 0, air = 0, speed = 0, lowered = false, done = false;
      sample('deep', dir, v, rig(false), 777, (b, s, o) => {
        debug.place(o.side, mid + dir * 546);
        debug.place(s.side, mid + dir * from);
        assert.equal(s.runningGear.feet.length, 8);
        const x = () => dir * (s.pivX - mid);
        b.replayDriver = a => {
          a.hold = true;
          if (a !== s) return;
          if (x() >= at) braking = true;
          if (!braking || restart) s.dir = dir;
          else if (reverse) {
            s.dir = -dir;
            restart = x() <= at - 29;
          } else {
            s.dir = 0;
            still = s.vx ? 0 : still + 1;
            restart = still >= 60;
          }
        };
        return () => {
          const h = s.support;
          assert(!b.contact && !s.taken && !s.events.fire && !o.events.fire && !s.tip && h);
          checkStance(b, s, 'knight', dir, goals, h.air ? 0 : 1);
          if (air) {
            assert.equal(s.vx, speed, '失去接地时仍按坡面改变了水平速度');
            const step = s.runningGear.step;
            assert(!step || step.lower, '空中余速仍在推进步态');
            if (step?.lower) lowered = true;
          }
          if (h.air) {
            assert(!h.coverage && !h.road.grip && h.points.every(p => p.air && !p.load));
            assert(++air <= 8, '摆脚落回身下后仍未恢复接地');
            speed = s.vx;
          } else air = 0;
          if (!restart || x() < 304) return false;
          assert(lowered && h.stable, '未覆盖失足收脚或未稳定驶出');
          done = true;
          return true;
        };
      });
      assert(done);
    }
  }
}

// 狮心王原配的前铲伸出三节四足。两侧都在同一位置松手，停稳一秒再驶出；
// 另开一局在刃口承重时打断铲斗，不能把已脱落的零件留作支点或受击格。
function bucketRuns({ SA, api, debug, rig, sample }) {
  const { V, K } = SA, v = V.create('', 'lionheart'), C = K.CELL;
  const preset = V.applyHullPreset(v, 'lionheart', {
    take: id => SA.MODULES[id].layer !== 'chassis' || id === 'quad' ? SA.newCell(id, SA.buyMt(id)) : null,
  });
  assert.equal(preset.missing.length, 0);
  for (const [r, c, id] of [[10, 6, 'quad'], [10, 2, 'quad'], [6, 8, 'boiler'], [7, 6, 'plate'], [7, 7, 'plate']])
    assert(V.place(v, id, r, c, SA.buyMt(id)).ok);
  assert(V.checkHullStrict(v).ok && V.stats(v).canDeploy && !V.blockedList(v).length);
  for (const dir of [1, -1]) for (const destroy of [false, true]) {
    const goals = new Map();
    let done = false, braking = false, still = 0, touched = false, broken;
    sample('quarry', dir, v, rig(false), 777, (b, s, o) => {
      debug.place(o.side, mid + dir * 885);
      debug.place(s.side, mid - dir * 420);
      assert.equal(s.runningGear.feet.length, 12);
      const x = () => dir * (s.pivX - mid);
      b.replayDriver = a => {
        a.hold = true;
        if (a !== s) return;
        if (x() >= -121) braking = true;
        if (braking && still < 60) still = s.vx ? 0 : still + 1;
        s.dir = !braking || still >= 60 ? dir : 0;
      };
      b.onEvent = (type, data) => { if (type === 'break' && data.id === 'bucket') broken = data; };
      return () => {
        assert(!b.contact && !s.events.fire && !o.events.fire);
        const h = s.support, hinge = s.frame.bucket;
        if (broken) {
          assert(!hinge && !h?.brace && !debug.targetAt(s.side, broken.x, broken.y), '铲斗损毁后仍在承重或挡弹');
          done = true;
          return true;
        }
        assert(!s.dead && !s.tip && !s.taken && h && !h.air && hinge && hinge.angle >= 0 && hinge.angle <= 0.12);
        checkStance(b, s, '原装', dir, goals);
        const pivot = (s.minCol + s.frontCol + 1) * C / 2;
        const co = Math.cos(hinge.angle), si = Math.sin(hinge.angle);
        // 单独按画面上的安装面和转角投影，连同刃口跨过的地形折点一起检查。
        const world = (u, v) => api.toWorld(s, s.pivX + dir * (14 * C + u - pivot), api.pivY(s) - C + v);
        const blade = (u, v) => world(u * co + v * si, v * co - u * si);
        let gap = Infinity, last;
        for (const p of hinge.soles) {
          const [px, py] = blade(p.x - hinge.x, C - p.height);
          gap = Math.min(gap, b.ter.at(px) - py);
          if (last) for (const t of b.ter.points) if ((t.x - px) * (t.x - last.x) < 0)
            gap = Math.min(gap, t.y - py - (last.y - py) * (t.x - px) / (last.x - px));
          last = { x: px, y: py };
        }
        assert(gap > -1e-5 && (!h.brace || gap < 0.002), '弯折刃口穿地或隔空承重');
        if (h.brace) assert(h.road.grip <= 1 - h.brace.load + 1e-6, '铲斗分担的车重产生了牵引');
        if (!touched && h.brace && hinge.angle > 0.085) {
          touched = true;
          // 抬起后铲尖超出原格，右上角的旧位置已经腾空。点查、弹丸和水束必须一致。
          const tip = blade(40, -23), old = world(47, -20);
          assert.equal(debug.targetAt(s.side, ...tip)?.hitC, 15);
          assert(!debug.targetAt(s.side, ...old));
          for (const water of [false, true]) {
            const hit = debug.sweep(...blade(40, -32), ...tip, 0, s.side, water);
            assert(hit?.result.hitR === 10 && hit.result.hitC === 15 && Math.abs(hit.t - 8 / 9) < 1e-6);
            assert(!debug.sweep(...old, ...old, 0, s.side, water));
          }
          if (destroy) {
            const [cx, cy] = blade(C, 0), angle = api.tiltOf(s) - dir * hinge.angle;
            debug.damage(s.side, 10, 14, 'body', 10000);
            assert(broken && Math.abs(broken.angle - angle) < 1e-6 && Math.hypot(broken.x - cx, broken.y - cy) < 1e-6);
          }
        }
        if (x() < 304) return false;
        assert(touched && still === 60 && h.stable && !hinge.angle && !h.brace, '停车再起后前铲未卸载回正');
        done = true;
        return true;
      };
    });
    assert(done);
  }
}

// 半格深沟只用于压力试驾。两辆车都不继承玩家成长，左右换边按同一车架位置制动。
// 坡折换脚不再要求强制翻死。核实停车或倒车、重新踏实、恢复直立与通过远岸。
  // 高窄车越过临界角后的倒地结算另由 chassis-motion-check 覆盖。
function rearSlope(env) {
  const { SA, rig, debug, sample } = env;
  for (const [key, from, at] of [['knight', -524, -51], ['dragon', -563, -61], ['pedrail', -257, -87]]) {
    const v = quadLook(env, SA.LEGLAB.Q6.SET.find(item => item.key === key));
    for (const dir of [1, -1]) {
      let peak = 0, last = 0, done = false;
      sample('deep', dir, v, rig(false), 777, (b, s, o) => {
        debug.place(o.side, mid + dir * 546);
        debug.place(s.side, mid + dir * from);
        const x = () => dir * (s.pivX - mid);
        let braking = false, restart = false, still = 0;
        b.replayDriver = a => {
          a.hold = true;
          if (a !== s) return;
          if (x() >= at) braking = true;
          if (!braking || restart) s.dir = dir;
          else if (key === 'dragon') {
            // 倒退时底盘后角会再次接近沟岸，不能把已经倒下的车猛拉回半立。
            s.dir = -dir;
            restart = x() <= at - 29;
          } else {
            s.dir = 0;
            still = Math.abs(s.vx) < 0.1 ? still + 1 : 0;
            restart = still >= 60;
          }
        };
        return () => {
          assert(!b.contact && !s.events.fire && !o.events.fire);
          assert(last - s.tip < 0.1, key + ' 碰到坡面后倾角突退 ' + [dir, last, s.tip]);
          peak = Math.max(peak, s.tip);
          last = s.tip;
          for (const p of s.support.points) if (p.load) assert(!p.air && !p.wait && !p.swing);
          assert(!s.dead && !s.events.tipped && peak < Math.PI / 2, key);
          if (x() < 304 && b.t < 18) return false;
          if (key === 'knight') assert(peak > 0.08, key + ' 未覆盖后倾回落');
          assert(!s.tip && restart && x() >= 304 && s.support.stable, key + ' 未恢复支撑驶离 ' + x());
          done = true;
          return true;
        };
      });
      assert(done);
    }
  }
}

// 倒车回坡时用真实换脚帧复现碰撞分离后的二次接地。车架和重心只平移百分之一像素，
// 没有经过新的模拟时间，足点仍锁在原处，不能在这一帧把下一步的下沉量也走完。
function zeroTimeContact(env, from) {
  const { SA, start, rig, debug } = env;
  const v = quadLook(env, SA.LEGLAB.Q6.SET.find(item => item.key === 'anchor'));
  // 复现用旧的三十六像素岸坡。放缓后的普通沟在该位置已经没有这次单侧大幅下落。
  const originalBank = SA.Terrain.quarry(2.5, 0.25, 0.75, 1.8, 6.25);
  const b = start(originalBank, rig(false), v), s = b.e;
  debug.place('p', mid - 546);
  debug.place('e', mid + from);
  let back = false;
  b.replayDriver = a => { if (a === s) a.dir = back ? 1 : -1; };
  for (let i = 0; i < 900; i++) {
    if (s.pivX <= mid + 25) back = true;
    const prev = s.yo;
    debug.step(dt);
    assert(!s.dead && !s.tip && !b.contact);
    const h = s.support;
    if (!back || h.stable || s.yo - prev <= SA.MODULES.quad.susp.up / 2) continue;
    const y = s.yo, dx = 0.01, center = s.pivX + dx, origin = center + (s.frame.rear + s.frame.nose) / 2;
    const planted = h.points.filter(p => p.load).map(p => [p, p.x]);
    const phase = () => [s.runningGear.lastX, s.runningGear.step?.dir, s.runningGear.step?.u,
      ...h.points.map(p => [p.x, p.y, p.swing, p.to])];
    const before = phase();
    assert(planted.length);
    SA.Terrain.settle(s, b.ter, origin, -1, center, () => h.com + dx, 648, 0);
    assert.equal(s.yo, y, '碰撞分离重复推进了下沉');
    assert.deepEqual(phase(), before, '碰撞分离单独推进了步态');
    for (const [p, x] of planted) assert(p.load && p.x === x);
    checkStance(b, s, 'anchor', -1, new Map());
    return true;
  }
  return false;
}

// 逐款跑过两个坡口及断沟，把给精灵的局部姿态投回世界，验证脚底净空和承重点。
function variants({ debug, start, rig, SA }) {
  const looks = SA.LEGLAB.Q6.SET;
  for (const { key, mt } of looks) for (const dir of [1, -1]) {
    const v = quadLook({ SA, rig }, { key, mt });
    const side = dir > 0 ? 'p' : 'e', foe = dir > 0 ? 'e' : 'p';
    const b = start('short', dir > 0 ? v : rig(false), dir > 0 ? rig(false) : v), s = b[side];
    debug.place(side, mid - dir * 1000);
    debug.place(foe, mid + dir * 1180);
    const goals = new Map();
    b.replayDriver = z => { if (z === s) z.dir = dir; };
    for (let i = 0; i < 2400 && dir * (s.pivX - mid) < 1000; i++) {
      debug.step(dt);
      checkStance(b, s, key, dir, goals);
    }
    assert(dir * (s.pivX - mid) >= 1000, key + ' 没有走出两侧外坡');
  }
  return looks.length;
}

// 保持原换面映射，连续十次倒车。世界中的弹与脚都不能被重新摆放或重复结算。
function corners(env) {
  const { debug, rig, start } = env, b = start('short', rig(true), rig(false));
  b.p.isAI = false;
  b.keys.left = true;
  let hits = 0;
  b.onEvent = type => { if (type === 'impact') hits++; };
  for (let i = 0; i < 10; i++) {
    const edge = b.bounds.left;
    for (let n = 0; n < 1200 && !b.cam.hold && !b.done; n++) debug.step(dt);
    assert(b.cam.hold && !b.cam.turn, '未到换面等待区 ' + i + ' / ' + b.t);
    debug.step(0.2);
    const x = b.p.pivX, enemyX = b.e.pivX, stance = b.p.support.points.map(p => p.x);
    const gun = b.p.weapons[0];
    const sh = { x, y: 520, vx: 120, vy: 110, g: 0, from: b.p, to: b.e, weapon: gun.m,
      weaponCell: gun.cell, big: true, dmg: 1 };
    b.shots.push(sh);
    for (let n = 0; n < 20 && !b.cam.turn; n++) debug.step(dt);
    assert(b.cam.turn && b.bounds.left <= edge - 640);
    assert(Math.abs(b.p.pivX - x) < 0.1 && b.e.pivX === enemyX, '换面挪动车架');
    assert.equal(b.ter.at(edge - 1), b.ter.at(edge + 1));
    assert.equal(b.ter.segment(edge - 1).slope, b.ter.segment(edge + 1).slope);
    assert(Math.abs(b.p.kw) < 1e-6 && Math.abs(b.p.yo) < 1e-6);
    assert.deepEqual(b.p.support.points.map(p => p.x), stance, '换面挪动锁足');
    const shellX = sh.x;
    debug.step(0.5);
    assert(b.shots.includes(sh) && Math.abs(sh.x - shellX - 60) < 1e-5);
    debug.step(0.65);
    assert.equal(b.cam.side, (i + 1) % 4);
    assert(!b.cam.turn && !b.shots.includes(sh));
    assert.equal(hits, i + 1);
    assert(b.cam.x <= b.p.pivX && b.cam.x + b.cam.w >= enemyX);
  }
  return b.p.events.corner;
}

// 一节履带与一节四足的质量只差五十公斤。上装与重心横向排列相同，侧挂用实装测距棱镜
// 在收圈后消除随机偏弹，另留普通瞄具对照。首发后立即继续前进半格，避免失手机会被无限等待放大。
function opening(env, field, dir, quad, seed, stop, lens, gun = 'cannon_s', neutral = false) {
  const { debug, g, part, start, SA } = env;
  const cells = [quad ? [10, 5, 'quad'] : [10, 6, 'track'], [8, 6, 'boiler_s'], [8, 7, 'helmet'],
    [9, 7, gun], [6, 6, 'water'], [5, 6, 'plate'], [5, 7, 'plate']].map(p => [0, ...p, 2]);
  if (lens) cells.push([1, 5, 6, 'boss_lens', 4]);
  const v = SA.V.fromCells('', cells);
  const foe = SA.V.fromCells('', [[10, 6, 'track'], [10, 8, 'track'], [8, 6, 'boiler'], [8, 8, 'cockpit'],
    [7, 9, 'mg_s']].map(p => [0, ...p, 2]));
  assert(SA.V.stats(v).canDeploy && SA.V.stats(foe).canDeploy);
  let release, first, hit, rested, pitch = 0, mass, reload;
  function prepare(b) {
    const side = dir > 0 ? 'p' : 'e', opponent = dir > 0 ? 'e' : 'p', s = b[side];
    debug.place(side, mid - dir * g);
    debug.place(opponent, mid + dir * 12 * g);
    const aim = part(opponent, 'cockpit').xy, distance = () => dir * (s.pivX - mid);
    mass = s.mass;
    reload = s.weapons.find(w => w.cell.id === gun).m.reload;
    b.replaySeat = s;
    b.replayDriver = z => {
      if (z !== s) return;
      // 抢停位置只由本次四足首次实踏远岸的那一帧确定。另三车都在同一车架坐标松手。
      if (release == null && (stop == null ? s.support.stable && s.support.points.some(p => p.load &&
        dir * (p.x - mid) >= g / 4 + p.spec.r - 1e-6) : distance() >= stop - 1e-6)) release = distance();
      b.aim = aim;
      z.sel = gun;
      z.dir = release == null || (first && distance() < g / 2) ? dir : 0;
      z.fireHeld = release != null;
    };
    b.onEvent = (type, data, t) => {
      if (type === 'fire' && !first) { first = t; pitch = s.kw; }
      if (type === 'impact' && data.car && data.damage > 0 && !hit) hit = t;
    };
    return () => {
      if (release != null && !first && !s.vx && rested == null) rested = distance();
      return hit || b.done || b.t >= 12 - 1e-6;
    };
  }
  // 保留试驾的真人出战身份。另做完全相同的换炮取样，左右出生均不读取玩家成长。
  if (neutral) env.sample(field, dir, v, foe, seed, prepare);
  else {
    const b = start(field, dir > 0 ? v : foe, dir > 0 ? foe : v, seed), done = prepare(b);
    do { debug.step(dt); } while (!done());
  }
  assert(release != null && first, '抢停后未发射');
  return { release, first, hit, rested, pitch, mass, reload };
}

function firstImpact(env, dir, late, lens, gun = 'cannon_s', neutral = false) {
  const delta = [], advantage = [], flat = [], quadTimes = [], trackTimes = [];
  let earlier = 0, reload;
  for (let seed = 41; seed <= 50; seed++) {
    const run = (field, quad, stop) => opening(env, field, dir, quad, seed, stop, lens, gun, neutral);
    const early = run('short', true, null);
    const q = late ? run('short', true, early.release + 18) : early;
    const t = run('short', false, q.release);
    const fq = run('flat', true, q.release), ft = run('flat', false, q.release);
    assert(Math.abs(q.mass - t.mass) < 0.051 && Math.abs(q.release - t.release) < 2);
    reload ??= q.reload;
    for (const car of [q, t, fq, ft]) assert.equal(car.reload, reload);
    if (!late && lens && gun === 'cannon_s') {
      assert(Math.abs(q.rested) < env.g / 4 && Math.abs(q.pitch) < 0.005);
      assert(Math.abs(t.pitch) > 0.05, '短履带未进入沟岸');
    }
    if (!q.hit || !t.hit || !fq.hit || !ft.hit) continue;
    const d = t.hit - q.hit, diff = d - (ft.hit - fq.hit);
    if (d > 0.5 && diff > 0) earlier++;
    quadTimes.push(q.hit); trackTimes.push(t.hit);
    delta.push(d); flat.push(ft.hit - fq.hit); advantage.push(diff);
  }
  assert.equal(delta.length, 10, '抢停、晚松手和无棱镜对照均须十组四车命中');
  if (lens && gun === 'cannon_s') assert(late ? earlier < 8 : earlier >= 8, '主动抢停与晚松手没有形成可复现差别');
  return { dir, late, lens, gun, neutral, reload, paired: delta.length, earlier, quad: median(quadTimes), track: median(trackTimes),
    delta: median(delta), flat: median(flat), net: median(advantage) };
}

// 用同一架四足连续驶过，驾驶席始终瞄着对面不动的驾驶舱。只测实际炮管偏离瞄线的累计时长。
function alignment(env, field, dir) {
  const { SA, debug, start, rig, part } = env;
  const v = rig(true), foe = SA.V.fromCells('', [[10, 6, 'track'], [10, 8, 'track'], [8, 6, 'boiler'],
    [8, 8, 'cockpit'], [7, 9, 'mg_s']].map(p => [0, ...p, 2]));
  const b = start(field, dir > 0 ? v : foe, dir > 0 ? foe : v);
  const side = dir > 0 ? 'p' : 'e', opponent = dir > 0 ? 'e' : 'p', s = b[side];
  debug.place(side, mid - 220 * dir);
  debug.place(opponent, mid + 264 * dir);
  const aim = part(opponent, 'cockpit').xy, i = s.weapons.findIndex(w => w.cell.id === 'cannon_s');
  b.replaySeat = s;
  b.replayDriver = a => { if (a === s) { a.dir = dir; b.aim = aim; a.sel = 'cannon_s'; } };
  let lost = 0, error = 0;
  for (let frame = 0; frame < 600 && dir * (s.pivX - mid) < 72; frame++) {
    debug.step(dt);
    if (Math.abs(s.pivX - mid) > 72) continue;
    const { aim: goal } = debug.trace(side, i, ...aim);
    const delta = Math.abs(goal.a - s.elev[s.weapons[i].key]);
    if (delta > 0.5) lost++;
    error = Math.max(error, delta);
  }
  return { seconds: rounded(lost * dt), degrees: rounded(error) };
}

if (require.main === module) {
  const env = lab(), journeys = escape(env), widths = spanLimit(env, 'notch'), turns = corners(env);
  const shortWidths = spanLimit(env, 'short');
  const limit = shortWidths.findLast(([, l, r]) => l === 10 && r === 10)[0];
  const widest = [1, -1].map(dir => crossings(env, dir, wider(env, 'short', limit)));
  const impacts = [], swaps = [], aim = [], repeat = [1, -1].map(dir => crossings(env, dir));
  damage(env);
  unsupported(env);
  // 更换一像素助跑长度覆盖下坡加速后的相邻步相。两次都没有出现真实下沉仍须报错。
  assert(zeroTimeContact(env, 729) || zeroTimeContact(env, 728), '未覆盖下降中的零时长接地');
  freeFeet(env);
  bucketRuns(env);
  rearSlope(env);
  const looks = variants(env);
  // 从不同步相进沟，覆盖定长后腿落在重心前方、刹停前过早抬脚以及干土上收不完的短步。
  // 每组都从两边开真实车，确认停稳六十帧后仍能起步，急反向则必须回到起点一侧。
  const dry = brakeRuns(env, 'short', [
    ['gren', -51, false, -512], ['knight', -2, false, -496], ['dragon', -53, false, -400], ['gren', -117, true, -319],
  ]) + brakeRuns(env, 'wide', [
    ['dragon', -47, false, -502], ['dragon', -46, false, -315], ['knight', -46, false, -260], ['dragon', -97, false, -689],
  ]) + brakeRuns(env, 'quarry', [
    ['knight', 21, false, -250], ['dragon', -47, false, -502], ['dragon', -48, false, -421],
    ['dragon', -3, false, -657], ['knight', 20, true, -534],
  ]) + brakeRuns(env, 'ridge', [['knight', 21, false, -250]]);
  // 双节底盘用八只实脚跨过坡脚及沟沿，前后两节都沿用各自的关节、锁点和步序。
  const tandem = brakeRuns(env, 'short', [['knight', -2, false, -496, true], ['dragon', -53, true, -400, true]])
    + brakeRuns(env, 'wide', [['anchor', -47, false, -502, true], ['gren', -97, true, -345, true]])
    + brakeRuns(env, 'quarry', [['dragon', -46, true, -282, true], ['dragon', -14, true, -277, true]]);
  // 湿地短腿要能在水道里踏实，长腿仍可走两岸和土墩。
  const wet = brakeRuns(env, 'marsh', [
    ['knight', -143], ['knight', -78], ['dragon', -189], ['anchor', -64, true],
    ['gren', -67], ['gren', -59, true], ['dragon', 43, true], ['dragon', -3, true, -437],
  ]);
  // 原八像素尖底断口能复现等待落脚和急反向时的过伸，深沟能复现越岸时收膝过紧。
  const reach = brakeRuns(env, 'notch', [
    ['dragon', -77, false, -406], ['dragon', -33, true, -341],
  ]) + brakeRuns(env, 'deep', [['dragon', -30, false, -434]]);
  for (const dir of [1, -1]) {
    const short = alignment(env, 'short', dir), normal = alignment(env, 'quarry', dir);
    assert(short.seconds < normal.seconds && short.degrees < normal.degrees);
    aim.push({ dir, short, normal });
    for (const [late, lens] of [[false, true], [true, true], [false, false]]) impacts.push(firstImpact(env, dir, late, lens));
    for (const gun of ['cannon_s', 'mg_s', 'cannon_m']) for (const late of [false, true]) {
      const r = firstImpact(env, dir, late, true, gun, true);
      const opposite = swaps.find(x => x.gun === gun && x.late === late);
      if (opposite) assert.equal(opposite.reload, r.reload, '换边改变了同炮的装填时间');
      swaps.push(r);
    }
  }
  console.log(JSON.stringify({ trips: journeys.reduce((n, r) => n + r[4], 0), widths, shortWidths, limit, widest,
    turns, repeat, looks, dry, tandem, wet, reach, aim, impacts, swaps }));
}
module.exports = { vehicle, drive, median, opening, alignment, checkStance };
