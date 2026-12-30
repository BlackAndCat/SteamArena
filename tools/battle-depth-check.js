// 在独立画笔中验证前后景、动态水线、机械节拍和缓存回收。没有图形设备时也能运行。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { loadGame } = require('./game-runtime');
const { context, SA } = loadGame();
context.Math = Object.create(Math);
context.Math.random = () => assert.fail('纵深表现借用了其他画笔的随机流');
vm.runInContext(fs.readFileSync(require.resolve('../js/battle-depth.js'), 'utf8'), context);

// 只观察实际提交给画布的命令。测试不用、也不要求暴露绘制层的私有数组。
function record(layer, band) {
  const scales = [];
  const marks = [];
  let nesting = 0;
  layer.draw({
    globalAlpha: 1,
    save() { nesting++; },
    restore() { nesting--; },
    translate(x, y) { assert(Number.isFinite(x + y)); },
    rotate(angle) { assert(Number.isFinite(angle)); },
    scale(x, y) {
      assert.equal(x, y);
      scales.push(x);
    },
    fillRect(x, y, width, height) {
      assert([x, y, width, height].every(Number.isFinite));
      marks.push({ color: this.fillStyle, x, y, width, height });
    },
  }, band);
  assert.equal(nesting, 0);
  return { scales, marks };
}

let quality = 0;
let waterLevel = null;
const sounds = [];
const newLayer = () => SA.BattleDepth.create({
  groundAt: () => 420,
  waterAt: (x, y) => waterLevel === null ? 0 : Math.max(0, y - waterLevel),
  perfTier: () => quality,
  sound: (phase, x) => sounds.push({ phase, x }),
});
const frame = { nose: 192, rear: 48 };
const player = { pivX: 136, facing: 1, turn: null, chassisId: 'track', frame };
const step = (layer, frames) => {
  for (let index = 0; index < frames; index++) layer.step(1 / 60, player, true);
};
const first = newLayer();
const second = newLayer();
for (let index = 0; index < 100; index++) first.burst(136, 320, 4);
step(first, 15);
const near = record(first, 'near');
const far = record(first, 'far');
assert.equal(near.scales.length, 16);
assert.equal(far.scales.length, 16);
assert(near.scales.every(value => value > 1));
assert(far.scales.every(value => value < 1));
assert.deepEqual(record(first, 'near'), near, '重绘推进了碎片时间');
assert.equal(record(second, 'near').marks.length, 0, '其他战局看到残留碎片');
step(first, 152);
assert.equal(record(first, 'near').marks.length + record(first, 'far').marks.length, 0);

quality = 1;
first.burst(136, 300, 4);
first.burst(136, 300, 4);
assert.equal(record(first, 'near').scales.length, 7);
first.step(1 / 60, player, false);
assert.equal(record(first, 'near').marks.length, 0);
quality = 0;

// 碎片发出后才抬高水位，命中位置必须跟随此刻的潮线。干地只扬土。
function contact(level) {
  const layer = newLayer();
  waterLevel = null;
  layer.burst(136, 380, 3);
  step(layer, 8);
  waterLevel = level;
  for (let index = 0; index < 150; index++) {
    step(layer, 1);
    const landing = record(layer, 'far').marks.find(mark => ['#b2e5e9', '#ab8864'].includes(mark.color));
    if (landing) return landing;
  }
  assert.fail('钢片没有接触地面或水面');
}
assert.equal(contact(391).y, 391);
assert.equal(contact(null).y, 418);

// 同一步的暂停与重复绘制不能叠音。完成时才锁止，中途失驱取消不补播。
for (const chassis of ['quad', 'track']) {
  player.chassisId = chassis;
  player.turn = { progress: 0, fromFacing: 1, targetFacing: -1 };
  for (let index = 0; index < 60; index++) {
    player.turn.progress = index / 60;
    if (index === 30) player.facing = -1;
    step(second, 1);
    second.step(0, player, true);
  }
  player.turn.progress = 1;
  player.turn = null;
  step(second, 52);
  assert.deepEqual(sounds.splice(0).map(item => item.phase), ['engage', 'pivot', 'lock']);
  assert.equal(record(second, 'near').marks.length, 0);
  player.facing = 1;
}
player.turn = { progress: 0.12, fromFacing: 1, targetFacing: -1 };
step(second, 1);
player.turn = null;
step(second, 1);
assert.deepEqual(sounds, [{ phase: 'engage', x: 136 }]);

// 装配不变只建一次壳面。战损产生新车架后，不允许沿用完好车辆的远侧板。
SA.go = () => {};
SA.S.reset();
const vehicle = { v: SA.S.d.vehicle, frame };
const images = [];
const pen = { drawImage(image) { images.push(image); } };
const sprite = context.document.createElement('canvas');
sprite.width = 440;
sprite.height = 288;
first.drawHull(pen, vehicle, sprite, 200, 288);
first.drawHull(pen, vehicle, sprite, 184, 288);
vehicle.frame = { ...frame, nose: 154 };
first.drawHull(pen, vehicle, sprite, 184, 288);
assert.equal(images[0], images[1]);
assert.notEqual(images[0], images[2]);
console.log('前后景钢片、真实落点、两档上限、锁止音、画笔隔离和战损车壳缓存通过。');
