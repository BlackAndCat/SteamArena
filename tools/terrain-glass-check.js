// 海底近玻璃的离线回归。记录合成顺序、帧状态与缓存，不把模拟画布的像素当成实机画面。
// 运行 node tools/terrain-glass-check.js。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { SA, context } = require('./game-runtime').loadGame();
const create = context.document.createElement;
const layers = [];
let caustic;

// 离屏画布只补两类渐变和光照缓冲。禁止为玻璃读取战斗帧，否则手机上会强制等待绘制完成。
context.document.createElement = tag => {
  assert.equal(tag, 'canvas');
  const c = create(tag), g = c.getContext('2d');
  g.createRadialGradient = g.createLinearGradient;
  g.createImageData = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  g.putImageData = image => { caustic = image.data; };
  c.getContext = () => g;
  layers.push(c);
  return c;
};
vm.runInContext(fs.readFileSync(require.resolve('../js/terrain-channel-glass.js'), 'utf8'), context);
const g = create('canvas').getContext('2d'), stack = [];
g.globalAlpha = 0.3;
g.imageSmoothingEnabled = false;
g.getImageData = () => assert.fail('不应读取战场像素');
let matrix = [2, 0, 0, 2, 35, 12], trace;
const state = () => [matrix, g.globalAlpha, g.imageSmoothingEnabled, g.fillStyle];
g.save = () => stack.push(state());
g.restore = () => { [matrix, g.globalAlpha, g.imageSmoothingEnabled, g.fillStyle] = stack.pop(); };
g.setTransform = (...m) => { matrix = m; };
g.drawImage = (source, ...pos) => trace.push([layers.indexOf(source), ...pos, ...state()]);

function frame(w, h, time, animate = true) {
  g.canvas.width = w; g.canvas.height = h;
  const before = state();
  trace = [];
  SA.TerrainGlass.paint(g, time, animate);
  assert.deepEqual(state(), before);
  assert.equal(stack.length, 0);
  return trace;
}

assert.equal(frame(0, 0, 0).length, 0);
assert.equal(layers.length, 0);
for (const [w, h] of [[393, 221], [1280, 720], [1920, 1080], [3840, 2160]]) {
  const previous = layers.length, still = frame(w, h, 0), count = layers.length;
  if (w > 1920) assert.equal(count, previous, '超出上限后应复用已有纹理');
  assert(still.length > 1 && still.every(([i]) => i >= 0));
  const pane = layers[still[0][0]];
  assert.equal(pane.width, Math.min(w, 1920));
  assert.equal(pane.height, Math.min(h, 1080));
  const moving = frame(w, h, 3.5);
  assert.notDeepEqual(moving, still);
  assert.deepEqual(frame(w, h, 3.5), moving);
  assert.deepEqual(frame(w, h, 7, false), still);
  assert.equal(layers.length, count, '同一视口逐帧重建了玻璃');
}
// 高分屏只缩放已有纹理。上弧折光必须既有亮部也有透明区域。
assert(caustic.some((v, i) => i % 4 === 3 && v > 0));
assert(caustic.some((v, i) => i % 4 === 3 && v === 0));
console.log('海底玻璃空视口、四档尺寸、暂停、减动、缓存复用与画笔状态通过。');
