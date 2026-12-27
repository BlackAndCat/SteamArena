// 前伸撞击件的接地、退坡与失撑回放。运行 node tools/terrain-brace-check.js。
// 单节履带按商业车的真实布置装配。两侧互换实车，使用正式物理步长，不读写玩家存档。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { SA, api, debug, start, part, rig } = lab();
const dt = 1 / 60, mid = 640;
const cars = {
  spike: [[8, 6, 'boiler_s', 2], [8, 7, 'helmet'], [8, 8, 'plate'], [9, 7, 'scatter_gun']],
  cannon: [[7, 7, 'helmet'], [7, 8, 'plate'], [8, 6, 'boiler_s'], [8, 7, 'tank_s'], [9, 7, 'cannon_s']],
  bucket: [[7, 6, 'helmet'], [7, 7, 'plate'], [7, 8, 'mg_s'], [8, 6, 'boiler_s', 2],
    [8, 7, 'tank_s'], [8, 8, 'cannon_s'], [9, 7, 'plate']],
};

// 初始坐标量到平放车架的中点，后续里程按车身原点统计，换支点不能抵作位移。
function park(kind, dir, field, from) {
  const cells = [...cars[kind], [10, 6, 'track'], [10, 8, kind === 'bucket' ? 'bucket' : 'spike']];
  const v = SA.V.fromCells('', cells.map(([r, c, id, mt = 1]) => [0, r, c, id, mt]));
  assert(SA.V.stats(v).canDeploy);
  const b = start(field, dir > 0 ? v : rig(false), dir < 0 ? v : rig(false), 2542378851);
  const s = dir > 0 ? b.p : b.e, o = dir > 0 ? b.e : b.p;
  debug.place(o.side, mid + dir * 455);
  debug.place(s.side, mid + dir * from);
  b.replayDriver = a => { a.dir = 0; a.hold = true; };
  const x = s.x;
  debug.step(5);
  assert.equal(b.speed, 1);
  for (let i = 0; i < 90; i++) {
    debug.step(dt);
    assert(Math.abs(s.x - x) < 1e-6 && Math.abs(s.tipV) < 0.002, '停稳后仍有点头或横移');
    verify(b, s, dir);
  }
  assert(s.support.coverage > 0, '铲刃先碰上坡时吊起了全部负重轮');
  return { b, s, o, x };
}

// 反投影检查承重轮位置；负重轮以外的材料和刃口不能产生额外抓地。
function verify(b, s, dir) {
  const h = s.support, brace = h?.brace;
  assert(h && !s.dead && !s.events.tipped && !b.contact, '无伤行车失去支撑或与对手发生了接触');
  let load = brace?.load || 0;
  for (const p of h.points) if (p.load) {
    load += p.load;
    assert(!p.air && Math.abs(p.y - b.ter.at(p.x)) < 1e-6, '悬空轮承重');
    if (!s.tipAxis) continue;
    const a = api.tiltOf(s), dx = p.x - s.pivX, dy = p.y - api.pivY(s);
    const u = dx * Math.cos(a) + dy * Math.sin(a), v = dy * Math.cos(a) - dx * Math.sin(a);
    assert(Math.abs(u - dir * (p.local - s.tipAxis.x)) < 1e-5 && v >= -4.00001 && v <= 8.00001, '轮组超过悬挂行程');
    if (p.index >= 0) assert(Math.abs(s.gnd[p.key][p.index] - v) < 1e-5, '绘制悬挂与实际承重点不符');
  }
  assert(h.coverage >= 0 && h.coverage <= 1 - (brace?.load || 0) + 1e-6, '撞击件承担的载荷产生了牵引');
  if (!h.air) assert(Math.abs(load - 1) < 1e-6, '刃口与履带的载荷总和不为一');
  if (!s.frame.soles.length) return;
  // 独立检查每条刃口边与道路折点的交会，不能只用两个端点的高度判断整条边。
  const pivot = s.tipAxis?.x ?? (s.minCol + s.frontCol + 1) * SA.K.CELL / 2;
  let last, gap = Infinity;
  for (const p of s.frame.soles) {
    const [x, y] = api.toWorld(s, s.pivX + dir * (p.x - pivot), api.pivY(s) - p.height);
    gap = Math.min(gap, b.ter.at(x) - y);
    if (!p.first) for (const t of b.ter.points) if ((t.x - x) * (t.x - last.x) < 0)
      gap = Math.min(gap, t.y - last.y - (y - last.y) * (t.x - last.x) / (x - last.x));
    last = { x, y };
  }
  assert(gap > -1e-5 && (!brace || gap < 0.002), '刃口穿地或隔空承重');
}

// 复现冰岸、坡脚、硬土墩和维修道的边界。分别从静止前进与倒车，不能用冲入惯性脱困。
function escape(dir) {
  const cases = [['spike', 'canal', -132], ['spike', 'short', -295], ['spike', 'foundry', -490],
    ['cannon', 'short', -118], ['cannon', 'short', 0], ['cannon', 'marsh', -152],
    ['bucket', 'short', -86], ['bucket', 'short', 97], ['bucket', 'foundry', -490]];
  for (const [kind, field, from] of cases) for (const step of [dir, -dir]) {
    const { b, s, x } = park(kind, dir, field, from);
    if (kind === 'spike' && field === 'short') assert(s.tipAxis?.brace && s.tip > 0.2);
    b.replayDriver = a => { a.hold = true; a.dir = a === s ? step : 0; };
    const target = field === 'foundry' && step !== dir ? 65 : 112;
    for (let i = 0; i < 960 && step * (s.x - x) < target; i++) {
      debug.step(dt);
      verify(b, s, dir);
    }
    assert(step * (s.x - x) >= target, [kind, field, from, dir, step].join(' '));
    assert(!s.taken && !s.dealt && !s.events.fire);
  }
  return 2 * cases.length;
}

// 只在隔离回放里，在已前倾的两只负重轮中间升起两像素宽的尖峰。
// 即便所有模块的外角都越过峰顶，腹板也只能上收一个行程，折点必须留在真实轮廓中。
function tooth(dir) {
  const { s, b } = park('spike', dir, 'canal', -132);
  const def = b.ter.def, g = 2 * SA.K.CELL;
  const x = s.pivX - dir * 18, y = api.pivY(s) - Math.tan(api.tiltOf(s)) * dir * 18 - 8;
  const point = (px, py) => [(px - b.ter.x0) / g, (648 - py) / g];
  const profile = [...def.profile, point(x - 1, b.ter.at(x - 1)), point(x, y), point(x + 1, b.ter.at(x + 1))];
  Object.assign(b.ter, SA.Terrain.create({ ...def, profile: profile.sort((a, b) => a[0] - b[0]) }, mid, 648));
  debug.step(dt);
  const a = api.tiltOf(s), d = (y - api.pivY(s)) * Math.cos(a) - (x - s.pivX) * Math.sin(a);
  assert(Math.abs(d + SA.MODULES.track.susp.up) < 1e-5 && !s.tipAxis.brace);
  assert(s.support.points.some(p => !p.key && Math.abs(p.x - x) < 1e-5));
  verify(b, s, dir);
}

// 同一撞角被毁，缓坡能重新踏实，陡坡则按原有倾覆规则倒下。不能把旧的刃口留成永久支点。
function damage(dir) {
  for (const field of ['short', 'canal']) {
    const { s } = park('spike', dir, field, field === 'short' ? -295 : -132);
    assert(s.tipAxis?.brace);
    const ram = part(s.side, 'spike');
    debug.damage(s.side, ram.r, ram.c, 'body', 10000);
    assert(!s.tipAxis?.brace && !s.frame.soles.length);
    debug.step(4);
    if (field === 'short') assert(s.dead && s.events.tipped && s.tipAxis.sign === -1);
    else assert(!s.dead && !s.tip && !s.support.brace && !s.runningGear.rigid.length);
  }
}

// 两侧实车用同一固定瞄点的高度。车头朝下时水平后坐必须先抵消前倾。
function recoil(dir) {
  const { b, s, o } = park('cannon', dir, 'canal', -132);
  assert(s.tipAxis?.brace);
  b.replaySeat = s;
  b.replayDriver = a => {
    a.hold = a !== s;
    if (a === s) { s.sel = 'cannon_s'; s.fireHeld = true; b.aim = [o.pivX, 620]; }
  };
  for (let i = 0; i < 300 && !s.events.fire; i++) debug.step(dt);
  assert(s.events.fire && !o.events.fire && s.tipV < 0 && !s.recoilLift, '后坐冲量加剧了前倾');
}

let runs = 0;
for (const dir of [1, -1]) {
  runs += escape(dir);
  tooth(dir);
  damage(dir);
  recoil(dir);
}
console.log('前撑与退坡', runs, '趟，双侧战损与实弹后坐通过');
