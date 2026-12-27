// 精灵缓存回归。只比较实际贴出的画布，不依赖浏览器计时，也不向游戏暴露缓存内部状态。
'use strict';
const assert = require('node:assert/strict');
const { SA, context } = require('./game-runtime').loadGame();

function image(id, options) {
  let result;
  SA.SPR.drawModule({ drawImage: cv => { result = cv; } }, id, 0, 0, options);
  assert(result);
  return result;
}

// 用原来逐像素的奇偶判定校验扫描线。包含凹角、自交、顶点落在像素中心、越界和前后图形重叠。
const shapes = [
  [[-3, 2], [4.5, .5], [11.5, .5], [7, 6.5], [13, 14], [.5, 9.5]],
  [[-1, 1], [12, 12], [0, 12], [13, 1]],
  [[2, 1], [5, 5], [5, 5], [8, 9]],
];
const pen = SA.LEGLAB.Pen(16, 12);
for (const scale of [1, 1.25, 2]) {
  const undo = pen.at(1, 0, 0).around(scale, 3, 2);
  for (const pts of shapes) pen.poly(pts);
  pen.paint(Array(4).fill('#123456'), { outline: false });
  undo();
  pen.flushSprite({ putImageData({ data }) {
    for (let j = 0; j < 12; j++) for (let i = 0; i < 16; i++) {
      const x = (i + .5) / scale - (3 / scale - 3), y = (j + .5) / scale - (2 / scale - 2);
      const inside = shapes.some(pts => {
        let hit = false;
        for (let k = 0, l = pts.length - 1; k < pts.length; l = k++) {
          const [ax, ay] = pts[k], [bx, by] = pts[l];
          if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit;
        }
        return hit;
      });
      assert.equal(data[(j * 16 + i) * 4 + 3], inside ? 255 : 0);
    }
  } });
}

// 未叠画的腿式精灵不再回读画布。机壳起伏、加装护板和样机自定义材质仍走原有合成顺序。
const make = context.document.createElement;
let reads = 0;
context.document.createElement = tag => {
  const el = make(tag);
  if (tag === 'canvas') {
    const ctx = el.getContext('2d'), get = ctx.getImageData;
    ctx.getImageData = (...args) => { reads++; return get(...args); };
    el.getContext = () => ctx;
  }
  return el;
};
for (const id of ['quad', 'biped']) {
  reads = 0;
  image(id, { part: 'near' });
  image(id, { part: 'far', bd: 1 });
  assert.equal(reads, 0);
  image(id, { part: 'near', bd: 1 });
  assert(reads > 0);
  reads = 0;
  image(id, { part: 'near', up: 1 });
  assert(reads > 0);
  let calls = 0;
  SA.SPR.setMatPass(() => calls++);
  image(id, { part: 'near' });
  assert.equal(calls, 1);
  SA.SPR.setMatPass(null);
}
context.document.createElement = make;

// 连续扫动炮口、改变后坐和材料，同时每帧画同一件甲片。超过容量后只淘汰冷姿态。
SA.SPR.setMatPass(() => {});
const plate = image('plate');
const cold = image('cannon', { a: -30 });
for (let mt = 1; mt <= 6; mt++) {
  for (let a = -30; a <= 50; a += 2) for (let k = 0; k < 4; k++) {
    image('cannon', { mt, a, recoil: k / 8 });
    assert.equal(image('plate'), plate, '缓存到达上限时重复绘制了每帧都在用的甲片');
  }
}
assert.notEqual(image('cannon', { a: -30 }), cold, '旧姿态应当让出缓存');
SA.SPR.setMatPass(null);
assert.notEqual(image('plate'), plate, '换材质处理器仍需清空原有精灵');

// 同一层只受自己这一侧的接地点影响。整车预览则必须保留前后两层的所有接地点。
for (const [id, field, near, far] of [['quad', 'g4', [4, -2, 0, 0], [0, 0, -4, 2]], ['biped', 'g2', [4, 0], [0, -4]]]) {
  const pose = (part, ground) => image(id, { mt: 4, moving: true, gait: 1, bd: 2, part, [field]: ground });
  for (const part of ['near', 'legs', 'far', 'shell', null]) {
    const rest = pose(part);
    assert.equal(pose(part, near.map(() => .1)), rest);
    assert.equal(pose(part, near) === rest, part === 'far' || part === 'shell');
    assert.equal(pose(part, far) === rest, part === 'near' || part === 'legs' || part === 'shell');
  }
}
// 逐脚锁位会不断产生新姿态。分层时只让本排失效，且不能挤出普通精灵池中的甲片。
const locked = (part, near, far) => image('quad', { mt: 2, part, g4: [0, 0, 0, 0],
  feet: [[near, 0], [0, 0], [far, 0], [0, 0]] });
assert.equal(locked('near', 2, 3), locked('near', 2, 4));
assert.equal(locked('far', 2, 3), locked('far', 3, 3));
assert.equal(locked('shell', 2, 3), locked('shell', 3, 4));
assert.notEqual(locked('near', 2, 3), locked('near', 3, 3));
assert.notEqual(locked('far', 2, 3), locked('far', 2, 4));
const armor = image('plate'), standing = locked(null, 0, 0), lifted = locked(null, 0, 4);
for (let x = -12; x <= 12; x++) for (let y = 6; y < 11; y++) {
  locked(null, x, y);
  assert.equal(locked(null, 0, 0), standing);
}
assert.notEqual(locked(null, 0, 4), lifted);
assert.equal(image('plate'), armor);
SA.SPR.setMatPass(null);
assert.notEqual(locked(null, 0, 0), standing);

// 连成一排的中间节只有二档使用整条链带的序号。接缝、外观、掉链仍需独立命中。
const track = { mt: 3, ri: 1, rn: 6, connL: true, connR: true, phase: 7 };
const mid = image('track', track);
assert.equal(image('track', { ...track, ri: 4 }), mid);
assert.notEqual(image('track', { ...track, connR: false }), mid);
assert.notEqual(image('track', { ...track, thrown: true }), mid);
assert.notEqual(image('track', { ...track, look: 'roller' }), mid);
assert.notEqual(image('track', { ...track, mt: 2 }), image('track', { ...track, mt: 2, ri: 4 }));
assert.equal(image('track', { ...track, connL: false, gnd: [2, 0] }), image('track', { ...track, connL: false }));
console.log('精灵热项复用、旧姿态淘汰、材质切换与分层悬挂通过');
