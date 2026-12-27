// 精灵缓存回归。只比较实际贴出的画布，不依赖浏览器计时，也不向游戏暴露缓存内部状态。
'use strict';
const assert = require('node:assert/strict');
const { SA } = require('./game-runtime').loadGame();

function image(id, options) {
  let result;
  SA.SPR.drawModule({ drawImage: cv => { result = cv; } }, id, 0, 0, options);
  assert(result);
  return result;
}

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
