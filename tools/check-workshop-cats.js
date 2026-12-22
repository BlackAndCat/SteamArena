// 车间猫专项：用无浏览器的最小画布替身核对避让、事件透传、减少动效与离场清理。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../js/workshop-cats.js'), 'utf8');

function fixture(reduced = false) {
  let time = 0, blocked = false, sounds = 0, paints = [], shakes = 0, cancels = 0, removed = false;
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const listeners = new Map(), ink = { clearRect() {}, fillRect() {} };
  const canvas = { width: 0, height: 0, style: {}, getContext: () => ink, setAttribute() {}, remove: () => { removed = true; } };
  const node = (left, top) => ({ isConnected: true, getClientRects: () => [1],
    getBoundingClientRect: () => ({ left, right: left + 80, top, bottom: top + 30 }),
    animate: () => { shakes++; return { cancel: () => { cancels++; } }; } });
  const name = node(60, 80), meter = node(60, 180), deploy = node(650, 500), shop = node(1000, 90);
  const blueprint = { width: 400, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }) };
  const selectors = { '.plate-name': name, '.px-stats [data-stat]': meter, '.ed-lever button': deploy, '.ed-cat .switch': shop, '.ed-stage canvas': blueprint };
  const root = { append() {}, querySelector: s => selectors[s] || null,
    addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: type => listeners.delete(type) };
  const context = { window: {}, document: { createElement: () => canvas, hidden: false },
    matchMedia: () => ({ matches: reduced }), performance: { now: () => time * 1000 },
    innerWidth: 1200, innerHeight: 800, Math: Object.assign(Object.create(Math), { random }),
    SA: { Animals: { cats: ['calico', 'soot'], paint: (g, id, x, y, r, t) => paints.push({ x, y, t }) }, Audio: { meow: () => { sounds++; } } } };
  vm.runInNewContext(source, context);
  const cats = context.SA.WorkshopCats.create(root, ['pipe', 'plan', 'gear'], () => blocked);
  return { cats, root, shop, blueprint, listeners, context,
    tick(t, safe = () => true) { time = t; paints = []; cats.blueprint(ink, t, 400, 300, safe, (x, y) => [x, y]); cats.frame(t, [500, 300]); return paints; },
    block(value) { blocked = value; }, state: () => ({ sounds, shakes, cancels, removed }) };
}

// 空白处可生成像素猫；占用检测拒绝后，蓝图猫不得绘制。
const f = fixture();
assert.ok(f.tick(0).length >= 2);
assert.equal(f.tick(0.05, () => false).length, 1);
f.block(true);
assert.equal(f.tick(0.1).length, 0);
f.block(false);
const drawings = f.tick(0.15);
const visitor = drawings.at(-1);
let prevented = false;
f.listeners.get('pointerdown')({ type: 'pointerdown', button: 0, clientX: visitor.x, clientY: visitor.y - 10,
  target: { closest: () => null }, preventDefault: () => { prevented = true; }, stopPropagation: () => { prevented = true; } });
assert.equal(f.state().sounds, 1);
assert.equal(prevented, false);

// 长时间不碰右侧可触发摇钮；关闭车间必须取消动画、删除节点和所有局部监听。
for (let i = 4; i <= 1100; i++) f.tick(i * 0.05);
assert.ok(f.state().shakes > 0);
f.cats.dispose();
assert.equal(f.listeners.size, 0);
assert.equal(f.state().removed, true);
assert.ok(f.state().cancels > 0);

// 减少动效时姿态与坐标保持静止，不启动摇钮动画。
const quiet = fixture(true), initial = quiet.tick(0);
for (let i = 1; i < 900; i++) {
  const next = quiet.tick(i * 0.05);
  assert.deepEqual(next, initial);
}
assert.equal(quiet.state().shakes, 0);
quiet.cats.dispose();
console.log('车间猫专项通过：空位避让、教学隐藏、点击透传、空闲摇钮、减少动效、离场清理。');
