// 同速直道、真实坡面和失驱滑移。只把入坡速度设为相同值，之后完全由正式驾驶与锁足推进。
'use strict';
const assert = require('node:assert/strict');
const env = require('./terrain-check').lab();
const { vehicle } = require('./terrain-support-check');
const { SA, debug, start, rig, api } = env, dt = 1 / 60;
const round = x => +x.toFixed(3);

// 从左右两侧分别驾驶，路面高差也要镜像。使用车架位移消除悬挂和支点切换的影响。
function track(kind, quad, heavy, d, command) {
  const t = SA.CampUI.chassisTrial(kind, quad).terrain, v = vehicle(env, quad, heavy);
  for (const p of t.profile) p[1] *= d;
  let result;
  // 用双方都不带玩家专精的同种子入口，避免把阵营升级误算为坡度效果。
  env.sample(t, d, v, rig(false), 48, (b, s, other) => {
    debug.place(other.side, 640 + d * 1260);
    debug.place(s.side, 640 - d * 410);
    const x = s.x;
    b.replayDriver = car => { if (car === s) car.dir = d * command; };
    s.vx = d * 60;
    let i = 0, peak = 0, first, stopped, distance;
    return () => {
      i++;
      assert(!s.dead && !s.tip && !s.support.air && Number.isFinite(s.vx));
      const speed = d * s.vx;
      if (i === 12) first = speed;
      peak = Math.max(peak, speed);
      if (speed <= 0 && !stopped) {
        assert.equal(Math.abs(speed), 0, '换向必须先停到零');
        stopped = i;
        distance = d * (s.x - x);
      }
      if (stopped && i >= stopped + 60) {
        if (!command) assert(!s.vx && d * (s.x - x) === distance, '缓坡驻车漂移');
        else assert(speed < 0, '反向制动后没有反向起步');
      } else if (i < 240) return false;
      if (command === 1) assert(!stopped);
      else assert(stopped && distance > 0);
      result = [first, peak, stopped, distance].map(x => x == null ? null : round(x));
      return true;
    };
  });
  assert(result);
  return result;
}

for (const quad of [false, true]) for (const heavy of [false, true]) for (const command of [1, 0, -1]) {
  let previous;
  for (const d of [1, -1]) {
    const rows = ['up', 'level', 'down'].map(k => track(k, quad, heavy, d, command));
    const [up, flat, down] = rows;
    if (command === 1) assert(down[0] > flat[0] && down[1] > flat[1], '顺坡起速与巡航均应更快');
    else {
      for (const k of [2, 3]) assert(up[k] < flat[k] && flat[k] < down[k], '制动时长与距离必须随坡向变化');
      // 斜面分量先沿坡投影，再投回水平轴。十二步时仍在减速，检查加速度的量纲与符号。
      const brake = (60 - flat[0]) / (12 * dt), cap = Math.min(brake, SA.Phys.GRAVITY / SA.Phys.PX_M);
      const dv = cap * 0.1 / (1 + 0.1 ** 2) * (12 * dt);
      assert(Math.abs(down[0] - flat[0] - dv) < 0.002 && Math.abs(flat[0] - up[0] - dv) < 0.002);
    }
    if (previous) assert.deepEqual(rows, previous, '镜像驾驶不一致');
    previous = rows;
  }
  console.log(JSON.stringify({ quad, heavy, command, rows: previous }));
}

// 先让车辆自行冲下整段坡，再在平地松手。车架完全越过坡脚以后必须恢复原巡航。
function exitSlope(quad, heavy) {
  const v = vehicle(env, quad, heavy);
  const b = start(SA.CampUI.chassisTrial('down', quad).terrain, v, rig(false)), s = b.p;
  debug.place('p', 200);
  debug.place('e', 1800);
  b.replayDriver = car => { if (car === s) car.dir = 1; };
  let crest = 0, edge = 0, level = 0;
  for (let i = 1; i <= 1000; i++) {
    debug.step(dt);
    assert(!s.dead && !s.tip && !b.contact);
    if (s.pivX < 1050) crest = Math.max(crest, s.vx);
    else if (!edge && s.pivX >= 1216) edge = s.vx;
    if (s.pivX >= 1440) { level = s.vx; break; }
  }
  assert(crest >= edge && edge >= level - 0.01 && level > 0 && crest > level);
  assert(Math.abs(level - s.speed * s.speedMul * s.statMultipliers.speed) < 0.01);
  console.log({ quad, heavy, peak: round(crest), exit: round(edge), level: round(level) });
}

// 固定旧场按逐像素轮廓取坡。比较两侧首步的实际减速，不能只在折线场地生效。
function original(quad, d) {
  const field = { id: 'hills', hills: [{ x: 640, w: 400, h: 12 }] };
  const b = start(field, rig(quad), rig(false)), s = b.p;
  debug.place('p', 640 + d * 140);
  s.vx = 60;
  debug.step(dt);
  assert(s.vx > 0 && !s.support);
  return s.vx;
}

// 断汽超过驻车极限时仍须溜坡。固定地锚不接受坡向位移。
function coast(quad) {
  const terrain = SA.CampUI.chassisTrial('down', quad).terrain;
  for (const p of terrain.profile) p[1] *= 4;
  const b = start(terrain, rig(quad), rig(false)), s = b.p;
  debug.place('p', 350);
  const c = s.v.body[8].findIndex(p => p?.id === 'boiler');
  debug.damage('p', 8, c, 'body', 10000);
  assert(!api.canDrive(s));
  const x = s.x;
  s.anchorUntil = 0.5;
  debug.step(0.4);
  assert(s.x === x && !s.vx);
  debug.step(1);
  assert(!api.canDrive(s) && s.x > x && s.vx > 0 && !s.tip);
}

// 泵站硬地的滚阻与干土不同，实测松手第一步，不能只按制动铭牌估算停车距离。
function floodStop(quad, heavy) {
  const b = start('pumphouse', vehicle(env, quad, heavy), rig(false)), s = b.p;
  debug.place('p', b.ter.x0 + 18 * env.g);
  b.replayDriver = a => { a.dir = 0; };
  debug.step(0.5);
  s.vx = 40;
  debug.step(dt);
  assert(s.coastDecel > 0 && Math.abs(s.coastDecel - (40 - s.vx) / dt) < 1e-8, '涨水刹停预判与实际制动不符');
}

for (const quad of [false, true]) {
  for (const heavy of [false, true]) {
    exitSlope(quad, heavy);
    floodStop(quad, heavy);
  }
  assert(original(quad, 1) > original(quad, -1));
  coast(quad);
}
