// 验证真实 drawFan 路径会覆盖高抛火炮的内部弹道；不启动游戏或改写关卡数据。
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'config/modules.json'), 'utf8'));
const mortar = config.MODULES.mortar;
const T = config.K.BATTLE;
const source = fs.readFileSync(path.join(root, 'js/battle-view.js'), 'utf8');

// 直接执行生产 drawFan；只替换画布与弹道输入，记录它交给 fill(nonzero) 的子路径。
const start = source.indexOf('  function drawFan(');
const end = source.indexOf('\n  // 当前武器组的弹道预览', start);
const pointStart = source.indexOf('  function fanPoint(');
const pointEnd = source.indexOf('\n  function drawFan(', pointStart);
if (start < 0 || end < 0) throw new Error('找不到 drawFan');
const viewCode = (pointStart >= 0 ? source.slice(pointStart, pointEnd) : '') + source.slice(start, end);

function winding(poly, x, y) {
  let n = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const cross = (b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1]);
    if (a[1] <= y) { if (b[1] > y && cross > 0) n++; }
    else if (b[1] <= y && cross < 0) n--;
  }
  return n;
}

function check(center, sampleAngle, time, dir = 1, lob = false) {
  const polys = [];
  let current = [];
  const g = {
    createLinearGradient: () => ({ addColorStop() {} }),
    save() {}, restore() {}, beginPath() { polys.length = 0; },
    moveTo(x, y) { current = [[x, y]]; },
    lineTo(x, y) { current.push([x, y]); },
    closePath() { if (current.length >= 3) polys.push(current); current = []; },
    fill(rule) { if (rule !== 'nonzero') throw new Error(`填充规则改变：${rule}`); },
  };
  const dt = T.PREVIEW_STEP;
  const at = (angle, t) => {
    const a = angle * Math.PI / 180;
    return [dir * mortar.v * Math.cos(a) * t, -mortar.v * Math.sin(a) * t + config.K.GRAVITY * mortar.g * t * t / 2];
  };
  const fanTrace = (_ctx, jit) => {
    const angle = Math.max(mortar.elev[0], Math.min(mortar.elev[1], center + jit));
    const pts = [[0, 0, 0]];
    let prev = pts[0];
    for (let i = 1; i <= T.PREVIEW_STEPS; i++) {
      const p = at(angle, i * dt);
      if (p[1] >= 400) {
        const f = (400 - prev[1]) / (p[1] - prev[1]);
        const hit = [prev[0] + (p[0] - prev[0]) * f, 400];
        pts.push([hit[0], hit[1], (i - 1 + f) * dt]);
        return { jit, pts, end: hit, key: 'g' };
      }
      if (i % 3 === 0) pts.push([p[0], p[1], i * dt]);
      prev = p;
    }
    throw new Error('弹道未在采样时限内落地');
  };
  const context = { g, _fanRaysBuf: [], fanPool: {}, B: { e: null, ter: null }, C: config.K.CELL, T, FAN_STEP: T.PREVIEW_STEP, FAN_TAIL: 60, FAN_BUDGET: 220,
    fanTrace, fanPlane: () => ({ x: 0, y: 0, dx: 1, dy: 0 }) };
  vm.createContext(context);
  vm.runInContext(viewCode + '\nthis.drawFanForCheck = drawFan;', context);
  context.drawFanForCheck({}, { key: 'mortar', m: { indirect: lob } }, center, mortar.spread, 'white');

  // 在内部弹道上及两侧各取一点；真实散布的轨迹周围必须被预览覆盖。
  const p = at(sampleAngle, time);
  const vx = dir * mortar.v * Math.cos(sampleAngle * Math.PI / 180);
  const vy = -mortar.v * Math.sin(sampleAngle * Math.PI / 180) + config.K.GRAVITY * mortar.g * time;
  const len = Math.hypot(vx, vy);
  const normal = [-vy / len, vx / len];
  const counts = [-0.75, 0, 0.75].map(d => polys.reduce((n, poly) => n + winding(poly, p[0] + normal[0] * d, p[1] + normal[1] * d), 0));
  if (counts.some(n => n === 0)) throw new Error(`${center}° 中的 ${sampleAngle}° 弹道漏填：绕数 ${counts.join(', ')}`);
  console.log(`${dir > 0 ? '向右' : '向左'} ${center}° / ${sampleAngle}°：绕数 ${counts.join(', ')}，子路径 ${polys.length}`);
}

check(79, 79, 0.8);
check(55, 51, 0.9);
check(79, 79, 0.8, -1);
// 完整高抛不依赖准星平面，向上、向下段与镜像内侧均须有实际面积。
check(79, 79, 0.8, 1, true);
check(55, 51, 1.2, 1, true);
check(79, 79, 0.8, -1, true);

// 越界恰落在每三步采样点，或刚进入新弦即撞击时，时间戳不能重复。
// 无碰撞预览只在硬射程上收口。移入伪造的地表和目标后，整条中心线必须逐点相同。
const traceCode = source.slice(source.indexOf('  const FAN_STEP ='), pointStart);
const { api } = require('./terrain-check').lab();
const state = { T, H: 720, B: {}, api: { rangeContact: api.rangeContact,
  shotGeometry: () => ({ x: 0, y: 0, originX: 0, originY: 0, vx: 900, vy: 0, g: 0, range: 225 }) } };
vm.createContext(state);
vm.runInContext(traceCode + '\nthis.trace = fanTrace;', state);
for (const center of [true, false]) {
  const run = () => JSON.stringify(state.trace({ center }, 0).pts);
  state.B = {};
  const first = run(), pts = JSON.parse(first);
  state.B = { e: { x: 80 }, ter: { heights: [0], solids: [{ x: 30 }] } };
  if (run() !== first || pts.at(-1)[0] !== 225 || !pts.every((p, i) => !i || p[2] > pts[i - 1][2]))
    throw Error('硬射程或连续时间戳不正确');
}

// 规则预判仍按真实车体的姿态求交。
function checkProjection() {
  const assert = require('node:assert/strict');
  const { api, start, rig, debug } = require('./terrain-check').lab();
  const b = start('quarry', rig(false), rig(true));
  for (const side of ['p', 'e']) {
    const o = b[side], dir = side === 'p' ? 1 : -1;
    for (const tilt of [0, .23, -.12]) {
      debug.place(side, (side === 'p' ? 155 : 1125) + tilt * 140);
      o.kw = tilt;
      const targets = [o], axes = targets.map(api.hullAxes);
      let hits = 0;
      for (const proj of ['shell', 'bullet']) for (let y = 400; y < 648; y += 2) {
        const shot = { weapon: { proj } }, x = o.pivX + dir * 230, end = o.pivX - dir * 230;
        const plain = api.flightContact(shot, x, y, end, y, targets);
        const cached = api.flightContact(shot, x, y, end, y, targets, axes);
        assert.deepEqual(cached, plain);
        if (cached?.target === o) hits++;
      }
      assert(hits > 0, '未实际扫到目标车辆');
    }
  }
}
checkProjection();
console.log('散布复用姿态与实弹求交一致');

// 墙前提前截停与旁侧落地的弹道不能被连成远端直线楔面。
// 用生产拼接算法处理不连续终止时刻，每片只能来自相邻的同时在空弹道。
function checkLobStops() {
  const polys = [];
  let current;
  const g = {
    globalAlpha: 1, save() {}, restore() {}, beginPath() {},
    moveTo(x, y) { current = [[x, y]]; }, lineTo(x, y) { current.push([x, y]); },
    closePath() { polys.push(current); }, fill(rule) { if (rule !== 'nonzero') throw Error('高抛绕向改变'); },
  };
  const trace = (_ctx, jit) => {
    const stop = jit < 0 ? 0.3 : 1.6, pts = [[0, jit, 0]];
    for (let t = 0.025; t < stop - 1e-8; t += 0.025) pts.push([1000 * t, jit * (1 + t), t]);
    pts.push([1000 * stop, jit * (1 + stop), stop]);
    return { jit, pts, end: pts[pts.length - 1], key: jit < 0 ? 'wall' : 'ground' };
  };
  const c = { _fanRaysBuf: [], fanPool: {}, B: { ter: null, e: null }, g, FAN_STEP: T.PREVIEW_STEP, FAN_BUDGET: 220, fanTrace: trace,
    fanPlane() { throw Error('高抛仍访问准星裁面'); } };
  vm.createContext(c); vm.runInContext(viewCode + '\nthis.run = drawFan;', c);
  c.run({}, { m: { indirect: true } }, 55, 12, 'white');
  let max = 0;
  for (const poly of polys) for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    max = Math.max(max, Math.hypot(a[0] - b[0], a[1] - b[1]));
  }
  if (!(max < 40)) throw Error('高抛提前截停仍产生长边：' + max);
  if (!polys.some(poly => poly.some(p => p[0] > 1500))) throw Error('未遮挡远端轨迹被墙前截停');
  console.log('高抛不同终止时刻不连远端楔面，最长网格边', max.toFixed(3));
}
checkLobStops();

// 同一高抛轨迹不随取景和场内实体缩短。
state.api.shotGeometry = () => ({ x: 0, y: 0, vx: 1000, vy: -600, g: 780 });
let result;
for (const cam of [{ x: 0, w: 100 }, { x: 700, w: 1500 }]) {
  state.B.cam = cam;
  const line = state.trace({ lob: true }, 0);
  if (!line.pts.every((p, i) => !i || p[2] > line.pts[i - 1][2])) throw Error('完整高抛出现重复时间戳');
  const signature = JSON.stringify(line);
  if (result && signature !== result) throw Error('高抛预览受相机位置影响');
  result = signature;
}
console.log('高抛落点与相机取景无关，完整时间戳递增');
