// 长地图固定尽头回归：只接管油门，不替换地形、支承、配重桥或限位规则，也不读取玩家存档。
// 运行 node tools/terrain-boundary-check.js。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const env = lab(), { SA, start, debug, rig } = env, dt = 1 / 60;
const fields = [...Object.keys(SA.TerrainFields), 'spur', 'basin'];
const results = [], failures = [];
assert.equal(Object.keys(SA.TerrainFields).length, 23, '长地图目录数量改变，请核对覆盖清单');

// 场界按未倾覆车身实际占用列计算；不能用模块中心接口，双格模块的中心并非单格中心。
function hull(s) {
  const C = SA.K.CELL, pad = SA.SPR.PADX;
  return s.side === 'p' ? [s.x + pad + s.minCol * C, s.x + pad + (s.frontCol + 1) * C]
    : [s.x + SA.K.COLS * C + pad - (s.frontCol + 1) * C, s.x + SA.K.COLS * C + pad - s.minCol * C];
}
function support(b, s, label) {
  assert(!s.dead && !s.tippedSpan, label + '：车辆阵亡或倾覆');
  assert(Number.isFinite(s.pivX + s.yo + s.kw + b.ter.at(s.pivX)), label + '：车体或路面高度无效');
  const points = s.support?.points.filter(p => p.load > 1e-6) || [];
  assert(s.support?.stable && points.length, label + '：没有稳定的真实承重');
  for (const p of points) {
    assert(Number.isFinite(p.x + p.y + b.ter.at(p.x)), label + '：承重点高度无效');
    assert(!p.air && !p.swing && Math.abs(p.y - b.ter.at(p.x)) < 0.02,
      label + '：悬空或穿地承重 ' + JSON.stringify({ x: p.x, y: p.y, ground: b.ter.at(p.x) }));
  }
}

// 各图均从平坦退路起步，只测尽头，不让矿井货台、巨塔石阶等全场通行干扰定位。
// 左端用玩家、右端用敌车保留两种真实朝向；履带和四足各跑一次。
for (const id of fields) for (const dir of [-1, 1]) for (const quad of [false, true]) {
  const label = [id, dir < 0 ? '左端' : '右端', quad ? '四足' : '履带'].join(' / ');
  try {
    const b = start(id, rig(quad), rig(quad)), s = dir < 0 ? b.p : b.e, other = s === b.p ? b.e : b.p;
    debug.step(dt);
    assert(b.ter.def.relief, label + '：未声明固定长图');
    assert(b.bounds.right - b.bounds.left > b.cam.w * 1.5, label + '：初生纵深不足视野的1.5倍');
    const bounds = { ...b.bounds }, side = b.cam.side || 0, edge = dir < 0 ? bounds.left : bounds.right;
    debug.place(s.side, edge - dir * 220);
    debug.place(other.side, dir < 0 ? bounds.right - 220 : bounds.left + 220);
    b.p.isAI = false;
    b.keys.left = dir < 0;
    let input = dir;
    b.replayDriver = a => { a.dir = a === s ? input : 0; };
    let reached = false, reachFrame = 0;
    for (; reachFrame < 720; reachFrame++) {
      debug.step(dt);
      assert(!s.dead && !b.done, label + '：抵达前结束');
      const gap = dir < 0 ? hull(s)[0] - edge : edge - hull(s)[1];
      assert(gap >= -0.02, label + '：车体越过止挡 ' + gap);
      if (gap <= 0.5) { reached = true; break; }
    }
    assert(reached, label + '：12秒内未抵达止挡 ' + JSON.stringify({ x: s.pivX, edge, vx: s.vx }));
    // 连续外推超过旧场0.48秒的换面等待及1.05秒动画，不用瞬间截图代替持续验证。
    const x = s.pivX;
    let drift = 0;
    for (let i = 0; i < 150; i++) {
      debug.step(dt);
      drift = Math.max(drift, Math.abs(s.pivX - x));
      assert.deepEqual({ ...b.bounds }, bounds, label + '：场界改变');
      assert(!b.cam.turn && !b.cam.hold && (b.cam.side || 0) === side && !s.events.corner,
        label + '：持续倒车触发换面');
      const [left, right] = hull(s);
      assert(left >= bounds.left - 0.02 && right <= bounds.right + 0.02, label + '：持续外推穿过固定止挡');
      support(b, s, label);
    }
    // 飞艇泊场的真实阵风可以把轻车吹回场内，不能为了“完全不动”而关闭风力或修改物理。
    // 从此刻位置重新量主动返回距离，避免把外推期间被风吹入误算为返回成功。
    const returnX = s.pivX;
    input = -dir; b.keys.left = false; b.keys.right = s === b.p;
    for (let i = 0; i < 150 && dir * (s.pivX - returnX) > -48; i++) debug.step(dt);
    assert(dir * (s.pivX - returnX) <= -48, label + '：2.5秒内未重新驶回场内');
    support(b, s, label);
    results.push({ id, end: dir, gear: quad ? 'quad' : 'track', reachFrame, drift: +drift.toFixed(4) });
  } catch (error) { failures.push({ label, error: error.message }); }
}

// 旧短场仍应保留转角：使用玩家真实倒车输入，观察场界展开和镜头换面。
try {
  const b = start('short', rig(true), rig(false));
  b.p.isAI = false; b.keys.left = true;
  b.replayDriver = s => { s.dir = s === b.p ? -1 : 0; };
  const left = b.bounds.left;
  let turned = false;
  for (let i = 0; i < 1200 && !b.done; i++) {
    debug.step(dt);
    if (b.cam.turn) { turned = true; break; }
  }
  assert(turned && b.p.events.corner === 1 && b.bounds.left < left, '旧短场倒车不再触发转角');
  debug.step(1.2);
  assert(!b.cam.turn && b.cam.side === 1, '旧短场转角动画未完成');
} catch (error) { failures.push({ label: 'short / 旧短场转角', error: error.message }); }

console.log(JSON.stringify({ maps: fields.length, cases: results.length, failures, results }, null, 2));
assert.equal(failures.length, 0, '固定尽头回归失败，详见上方地图、方向、底盘和状态');
