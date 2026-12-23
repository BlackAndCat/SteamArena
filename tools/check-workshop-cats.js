// 车间猫专项：用无浏览器的最小画布替身核对避让、事件透传、减少动效与离场清理。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../js/workshop-cats.js'), 'utf8');

function fixture(reduced = false, seed = 7) {
  let time = 0, blocked = false, sounds = 0, paints = [], shakes = 0, cancels = 0, removed = false;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const listeners = new Map(), ink = { clearRect() {}, fillRect() {} };
  const canvas = { width: 0, height: 0, style: {}, getContext: () => ink, setAttribute() {}, remove: () => { removed = true; } };
  const node = (left, top) => ({ isConnected: true, getClientRects: () => [1],
    getBoundingClientRect: () => ({ left, right: left + 80, top, bottom: top + 30 }),
    animate: () => { shakes++; return { cancel: () => { cancels++; } }; } });
  const name = node(60, 80), meter = node(60, 180), deploy = node(650, 500), shop = node(1000, 90), panel = node(920, 70);
  panel.getBoundingClientRect = () => ({ left: 920, right: 1190, top: 70, bottom: 700 });
  const blueprint = { width: 400, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }) };
  const selectors = { '.plate-name': name, '.px-stats [data-stat]': meter, '.ed-lever button': deploy, '.ed-cat .switch': shop, '.ed-panel': panel, '.ed-stage canvas': blueprint };
  const root = { append() {}, querySelector: s => selectors[s] || null,
    addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: type => listeners.delete(type) };
  const context = { window: {}, document: { createElement: () => canvas, hidden: false },
    matchMedia: () => ({ matches: reduced }), performance: { now: () => time * 1000 },
    innerWidth: 1200, innerHeight: 800, Math: Object.assign(Object.create(Math), { random }),
    SA: { Animals: { cats: ['calico', 'soot'], paint: (g, id, x, y, r, t) => paints.push({ id, x, y, r, t }) }, Audio: { meow: () => { sounds++; } } } };
  vm.runInNewContext(source, context);
  const cats = context.SA.WorkshopCats.create(root, ['pipe', 'plan', 'gear'], () => blocked);
  return { cats, root, shop, blueprint, listeners, context,
    tick(t, safe = () => true) { time = t; paints = []; cats.blueprint(400, 300, safe, (x, y) => [x, y]); cats.frame(t, [500, 300]); return paints; },
    block(value) { blocked = value; }, state: () => ({ sounds, shakes, cancels, removed }) };
}

// 四个区域共用三只猫。纸面被占后猫转往面板，数量和屏幕大小保持一致。
const f = fixture();
assert.ok(f.tick(0).length >= 2);
assert.equal(f.tick(0.05, () => false).length, 3);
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

// 单一停留点隔离命中测试，确认旧尺寸的透明外沿不再响应点击或阻挡落件。
function singleCat() {
  const sample = fixture(true), lookup = sample.root.querySelector;
  sample.root.querySelector = selector => selector === '.plate-name' ? lookup(selector) : null;
  const painted = sample.tick(0, () => false);
  assert.equal(painted.length, 1);
  return { sample, cat: painted[0] };
}
const probe = singleCat();
for (const [x, y, expected] of [[54, -10, 1], [55, -10, 1], [0, -90, 2], [0, -91, 2], [0, 16, 3], [0, 17, 3]]) {
  probe.sample.listeners.get('pointerdown')({ type: 'pointerdown', button: 0,
    clientX: probe.cat.x + x, clientY: probe.cat.y + y, target: { closest: () => null } });
  assert.equal(probe.sample.state().sounds, expected, '点击范围未随猫缩小');
}
probe.sample.cats.dispose();
for (const [x, y, expected] of [[39, -20, true], [40, -20, false], [0, -69, true], [0, -70, false]]) {
  const { sample, cat } = singleCat();
  assert.equal(sample.cats.displace({ x: cat.x + x, y: cat.y + y, width: 0.2, height: 0.2 }), expected,
    '落件身体范围未随猫缩小');
  sample.cats.dispose();
}

// 长时间不碰右侧可触发摇钮；关闭车间必须取消动画、删除节点和所有局部监听。
const regions = new Set();
for (let i = 4; i <= 2200; i++) {
  const next = f.tick(i * 0.05);
  assert.equal(next.length, 3, '额外访客使猫超过三只');
  assert.ok(next.every(cat => cat.r === 27), '面板和纸面猫大小不同');
  for (const cat of next) {
    regions.add(cat.x < 400 ? 'leftOrPaper' : cat.x > 900 ? 'right' : 'bottom');
  }
}
assert.equal(regions.size, 3, '猫没有跨不同面板活动');
assert.ok(f.state().shakes > 0);
f.cats.dispose();
assert.equal(f.listeners.size, 0);
assert.equal(f.state().removed, true);
assert.ok(f.state().cancels > 0);

// 每次重新进入按不同种子采样静止落点，不把路过的高度算成清单停留点。
const panelHeights = new Set();
for (let i = 1; i <= 24; i++) {
  const sample = fixture(true, i);
  for (const cat of sample.tick(0)) {
    assert.ok(cat.y >= 97, '猫的头顶超出视口');
    if (cat.x > 970 && cat.x < 1130) panelHeights.add(cat.y);
  }
  sample.cats.dispose();
}
assert.equal(panelHeights.size, 3, '清单猫应能停在面板的上、中、下三处');

// 减少动效时姿态与坐标保持静止，不启动摇钮动画。
const quiet = fixture(true), initial = quiet.tick(0);
for (let i = 1; i < 900; i++) {
  const next = quiet.tick(i * 0.05);
  assert.deepEqual(next, initial);
}
assert.equal(quiet.state().shakes, 0);
quiet.cats.dispose();
// 真实命中纸面猫后，第一次落件失败只触发跑开，再落同处不被重复阻挡。
const fleeing = fixture();
let hit = false;
for (let i = 0; i < 2400 && !hit; i++) {
  const next = fleeing.tick(i * 0.05);
  for (const cat of next) {
    const rect = { x: cat.x - 8, y: cat.y - 20, width: 16, height: 20 };
    if (!fleeing.cats.displace(rect)) continue;
    hit = true;
    assert.equal(fleeing.cats.displace(rect), false, '同一只逃跑猫重复挡住落件');
    for (let j = 1; j <= 32; j++) fleeing.tick((i + j) * 0.05);
    assert.equal(fleeing.cats.displace(rect), false, '猫跑开后仍挡住原处');
    break;
  }
}
assert.equal(hit, true, '未覆盖到纸面猫的落件驱赶');
fleeing.cats.dispose();

// 正式编辑器用同一指针通路覆盖鼠标和触摸。挡路时不扣库存、不搬件，第二次可正常落下。
function editorDrops() {
  const file = path.join(__dirname, 'visual-audit-check.js');
  const code = fs.readFileSync(file, 'utf8').replace('module.exports = { run };', 'module.exports = { workshopRuntime };');
  const exposed = { exports: {} };
  vm.runInThisContext('(function(require, module, __dirname) {\n' + code + '\n})', { filename: file })(require, exposed, __dirname);
  for (const pointerType of ['mouse', 'touch']) {
    const { SA, doc, elements, context, frames, flushTimers } = exposed.exports.workshopRuntime();
    SA.Animals = { workshopCats: ['pipe', 'plan', 'gear', 'box'] };
    let blocked = true, calls = 0;
    SA.WorkshopCats = { create: () => ({ blueprint() {}, frame() {}, dispose() {},
      displace: rect => { assert(rect.width > 0 && rect.height > 0); calls++; return blocked; } }) };
    SA.Camp.crownWins = () => 4;
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/editor.js'), 'utf8'), context);
    SA.Editor.open();
    const cv = elements.filter(el => el.tagName === 'CANVAS' && el.dispatch && el._draws && el.width > 100).at(-1);
    cv.getBoundingClientRect = () => ({ left: 0, top: 0, right: cv.width, bottom: cv.height, width: cv.width, height: cv.height });
    const pending = [...frames]; frames.clear(); for (const [, frame] of pending) frame();
    const matrix = cv._draws.find(draw => draw.image?.width >= cv.width && draw.image.height === cv.height).matrix;
    const v = SA.S.d.vehicle, C = SA.K.CELL, f = SA.fp('armor');
    const position = (() => {
      for (let r = 0; r <= SA.K.ROWS - f.h; r++) for (let c = 0; c <= SA.K.COLS - f.w; c++)
        if (SA.V.canPlace(v, 'armor', r, c, SA.newCell('armor', 1)).ok) return { r, c };
    })();
    assert(position, '没有合法安装位置');
    const xy = { pointerType, clientX: matrix[0] * (SA.SPR.PADX + (position.c + f.w / 2) * C) + matrix[4],
      clientY: matrix[3] * (position.r + f.h / 2) * C + matrix[5] };
    const row = elements.filter(el => el['data-page-key'] === 'inventory:armor').at(-1);
    row.dispatch('click');
    const snapshot = () => JSON.stringify({ v, inv: SA.S.d.inv, stock: SA.S.d.stockCells, money: SA.S.d.money });
    const before = snapshot();
    const click = () => { cv.dispatch('pointerdown', xy); doc.dispatch('pointerup', xy); flushTimers(); };
    click(); assert.equal(calls, 1); assert.equal(snapshot(), before, '挡路时改变车辆或库存');
    blocked = false; click();
    assert.equal(calls, 2); assert.equal(SA.S.invCount('armor'), 0, '猫跑开后模块未安装');
    assert.equal(v.body[position.r][position.c].id, 'armor');
    const destination = (() => {
      for (let r = 0; r <= SA.K.ROWS - f.h; r++) for (let c = 0; c <= SA.K.COLS - f.w; c++) {
        if (r === position.r && c === position.c) continue;
        if (SA.V.move(SA.V.clone(v), 'body', position.r, position.c, r, c).ok) return { r, c };
      }
    })();
    assert(destination, '没有合法移动位置');
    const target = { pointerType, clientX: matrix[0] * (SA.SPR.PADX + (destination.c + f.w / 2) * C) + matrix[4],
      clientY: matrix[3] * (destination.r + f.h / 2) * C + matrix[5] };
    const drag = () => { cv.dispatch('pointerdown', xy); cv.dispatch('pointermove', target); doc.dispatch('pointerup', target); flushTimers(); };
    blocked = true;
    const placed = snapshot(); drag();
    assert.equal(calls, 3); assert.equal(snapshot(), placed, '挡路时已装模块仍被移走');
    blocked = false; drag();
    assert.equal(calls, 4); assert.equal(v.body[destination.r][destination.c].id, 'armor', '猫跑开后已装模块无法移动');
  }
}
editorDrops();
console.log('车间猫专项通过：三只共享、屏幕同尺寸、跨区活动、落件驱赶、教学隐藏、点击透传、空闲摇钮、减少动效、离场清理。');
