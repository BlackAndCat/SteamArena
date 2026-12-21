// 直接执行正式竞技场背景函数，记录画布变换后的实际屏幕坐标。
// 本检查只替代像素纹理，不复制背景的视差公式，不写玩家存档。
'use strict';
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(require('path').join(__dirname, '../js/scenes.js'), 'utf8');
const start = src.indexOf('    S.back =', src.indexOf('function buildQual'));
const end = src.indexOf('    S.front =', start);
function frame(z, camx, oy, t, rural = false) {
  const log = [], stack = [], g = {
    zoom: z, save() { stack.push(this.zoom); }, restore() { this.zoom = stack.pop(); },
    scale(x) { this.zoom *= x; }, translate() {}, fillRect() {},
    createLinearGradient() { return { addColorStop() {} }; },
    drawImage(img, x, y) { log.push({ id: img, x: x * this.zoom, y: y * this.zoom, scale: this.zoom }); },
  };
  const S = { skyZoom: z, airship: 'airship', balloon: 'balloon', far: 'city', farY: 350,
    mid2: 'tents', mid2Y: 400, stands: Array(4).fill('stands'), standsY: 480, clock: [0, 350], ferris: [0, 400], pennants: [], mill: [0, 350], oak: 'oak' };
  const ctx = { S, SA: {}, folk: [], MW: 2496, HZ: 408, F0: 552, TW: 1248, birds() {}, TAU: Math.PI * 2,
    C: { wood: [], red: [], cream: [] }, paintSky() {}, blob() {}, clouds() {}, R() {}, spots() {},
    strip(g, tex, y, rot, width, oy) { g.drawImage(tex, 500 - rot, y - oy); },
    drum(g, tex, y, rot, width, oy) { g.drawImage(tex, 500 - rot, y - oy); } };
  const helperStart = src.indexOf('  function depthLayer('), helperEnd = src.indexOf('  // 纹理坐标 u', helperStart);
  const localStart = rural ? src.indexOf('    S.back =', src.indexOf('function buildRural')) : start;
  const localEnd = src.indexOf('    S.front =', localStart);
  vm.runInNewContext(src.slice(helperStart, helperEnd) + src.slice(localStart, localEnd), ctx);
  S.back(g, 1280 / z, 720 / z, oy, camx, t);
  assert.equal(stack.length, 0, '背景画完未恢复变换');
  return log;
}
const get = (rows, id) => rows.find(x => x.id === id);
const still = frame(1, 0, 0, 0), pan = frame(1, 400, 300, 0), zoom = frame(2, 0, 0, 0), later = frame(1, 0, 0, 10);
const motion = ['city', 'tents', 'stands'].map(id => {
 const a = get(still, id), b = get(pan, id), c = get(zoom, id);
 return { id, dx: Math.abs(a.x - b.x), dy: Math.abs(a.y - b.y), scale: c.scale };
});
assert(motion[0].dx < motion[1].dx && motion[1].dx < motion[2].dx && motion[2].dx < 100);
assert(motion.every(x => x.dy === 300), '布景与地面纵移应保持接缝');
assert(motion[0].scale < motion[1].scale && motion[1].scale < motion[2].scale && motion[2].scale < 1.3);
for (const id of ['airship', 'balloon']) {
 const a = get(still, id), b = get(later, id), c = get(zoom, id);
 assert(Math.abs(a.x - b.x) <= 4, `${id} 自身漂移过快`);
 assert(Math.abs(a.y - b.y) <= 1, `${id} 上下浮动过快`);
 assert.equal(c.scale, 1, `${id} 随追炮镜头放大`);
}
console.log('竞技场远近层、追炮纵移/缩放与十秒天空漂移通过', motion);

const ruralStill = frame(1, 0, 0, 0, true), ruralPan = frame(1, 400, 300, 0, true), ruralZoom = frame(2, 0, 0, 0, true);
for (const id of ['city', 'tents']) {
 const a = get(ruralStill, id), b = get(ruralPan, id), c = get(ruralZoom, id);
 assert(Math.abs(a.x - b.x) < 30); assert.equal(Math.abs(a.y - b.y), 300); assert(c.scale < 1.1);
}
console.log('乡野远山与谷仓使用相同的远近投影通过');

// 地面接缝必须在任意镜头位置连续，极近和极广镜头都不能把布景推到地底。
for (const z of [0.4, 1, 2.4]) for (const oy of [-300, 0, 424]) {
 const rows = frame(z, 0, oy, 0);
 for (const [id, y0] of [['city', 350], ['tents', 400], ['stands', 480]]) {
  const row = get(rows, id), bottom = row.y + (552-y0)*row.scale;
  assert(Math.abs(bottom - (552-oy)*z) < 1e-8, id+' 与地面接缝错位');
 }
}
console.log('极近、广角及追炮高度下的地面接缝连续通过');
