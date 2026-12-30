// 车间猫专项：用无浏览器的最小画布替身核对避让、命中层隔离、减少动效与离场清理。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../js/workshop-cats.js'), 'utf8');

function fixture(reduced = false, seed = 7, transform = (x, y) => [x, y]) {
  let time = 0, blocked = false, sounds = 0, paints = [], shakes = 0, cancels = 0, removed = false;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const listeners = new Map(), win = new Map(), layers = [];
  let clip = null;
  const ink = { clearRect() {}, fillRect() {}, save() {}, restore() { clip = null; }, beginPath() {}, rect() {},
    clip(rule) { assert.equal(rule, 'evenodd'); clip = rule; } };
  const canvas = { width: 0, height: 0, style: {}, getContext: () => ink, setAttribute() {}, remove: () => { removed = true; } };
  // 三个透明命中框和抓取遮罩各自保存样式与监听器，不能借用绘制画布。
  const overlay = () => {
    const events = new Map();
    const el = { style: {}, setAttribute() {}, addEventListener: (type, fn) => events.set(type, fn),
      dispatch: (type, event) => events.get(type)({ ...event, type, target: el }), remove() { el.removed = true; } };
    layers.push(el);
    return el;
  };
  const node = (left, top) => ({ isConnected: true, getClientRects: () => [1],
    getBoundingClientRect: () => ({ left, right: left + 80, top, bottom: top + 30, width: 80, height: 30 }),
    animate: () => { shakes++; return { cancel: () => { cancels++; } }; } });
  const name = node(60, 80), meter = node(60, 180), deploy = node(820, 500), shop = node(1000, 90), panel = node(920, 70);
  const rows = [180, 370, 560].map(y => node(940, y));
  panel.querySelectorAll = s => s === '.mrow, .hull-nav-item' ? rows : [];
  panel.getBoundingClientRect = () => ({ left: 920, right: 1190, top: 70, bottom: 700, width: 270, height: 630 });
  const blueprint = { width: 400, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }) };
  const selectors = { '.plate-name': name, '.px-stats [data-stat]': meter, '.ed-lever button': deploy, '.ed-cat .switch': shop, '.ed-panel': panel, '.ed-stage canvas': blueprint };
  const taps = [];
  Object.assign(shop, { dataset: { sound: 'sell' }, matches: () => false, closest: () => null, contains: el => el === shop,
    click: () => assert.fail('猫爪不能触发交易'), dispatchEvent: () => assert.fail('猫爪不能派发输入事件') });
  const root = { append() {}, querySelector: s => selectors[s] || null, querySelectorAll(s) {
    if (s === 'button,.switch') return [shop];
    if (s.includes('.mrow')) return rows;
    const el = root.querySelector(s);
    return el ? [el] : [];
  },
    addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: type => listeners.delete(type) };
  const context = { window: { addEventListener: (type, fn) => win.set(type, fn), removeEventListener: type => win.delete(type) },
    document: { createElement: tag => tag === 'canvas' ? canvas : overlay(), hidden: false, elementFromPoint: () => shop },
    matchMedia: () => ({ matches: reduced }), performance: { now: () => time * 1000 },
    innerWidth: 1200, innerHeight: 800, Math: Object.assign(Object.create(Math), { random }),
    SA: { WarAudio: { ui: sound => taps.push(sound) }, Animals: { paw() {}, cats: ['calico', 'soot'], paint: (g, id, x, y, r, t) => paints.push({ id, x, y, r, t, clip }) }, Audio: { meow: () => { sounds++; } } } };
  // 只在测试沙盒暴露三只猫的实际位置。经过清单停步会临时隐去，必须验证确实在避让文字。
  vm.runInNewContext(source.replace('return { blueprint, frame, displace, dispose,', 'return { cats, blueprint, frame, displace, dispose,'), context);
  const cats = context.SA.WorkshopCats.create(root, ['pipe', 'plan', 'gear'], () => blocked);
  return { cats, root, shop, panel, rows, blueprint, listeners, context, taps, win, layers,
    tick(t, safe = () => true) { time = t; paints = []; cats.blueprint(400, 300, safe, transform); cats.frame(t, [500, 300]); return paints; },
    block(value) { blocked = value; }, state: () => ({ sounds, shakes, cancels, removed }) };
}

// 装拆会重建按钮与仪表。相同位置换了节点，不能触发猫迁往其他区域。
const visited = new Set();
for (const reduced of [false, true]) for (let seed = 1; seed <= 24; seed++) {
  const sample = fixture(reduced, seed, (x, y) => [x + 280, y + 120]);
  const lookup = sample.root.querySelector;
  sample.root.querySelector = selector => {
    const element = lookup(selector);
    return element && { ...element };
  };
  // 探头猫以清单行和面板边缘为停留点。普通动效下只有露出宽度随呼吸变化。
  const position = cats => cats.map(({ id, x, y, clip }) => {
    if (clip) assert(x >= 897 && x <= 906, '探头猫离开清单边缘');
    return [id, clip && !reduced ? 920 : x, y, clip];
  });
  const first = position(sample.tick(0));
  assert.equal(first.length, 3);
  const areas = first.map(([, x, , clip]) => clip ? 'right' : x < 300 ? 'left' : x < 700 ? 'paper' : x < 900 ? 'bottom' : 'right');
  for (const area of areas) visited.add(area);
  assert.ok(new Set(areas).size >= 2, '三只猫挤在同一区域');
  for (let step = 1; step <= 5; step++) {
    assert.deepEqual(position(sample.tick(step * 0.6)), first, '重绘面板改变了猫的停留点');
  }
  // 距上次采样还不到半秒，也必须在新视口内落脚。
  sample.context.innerWidth = 412; sample.context.innerHeight = 530;
  const small = sample.tick(3.01);
  // 横向半宽 78、脚下留白 24、头顶 129 都随移动端缩到三成，命中框必须完整留在视口内。
  assert.ok(small.length && small.every(cat => cat.r === 12 && cat.x >= 78 * .3 && cat.x <= 412 - 78 * .3 &&
    cat.y >= 129 * .3 && cat.y <= 530 - 24 * .3),
    '缩窄后猫仍沿着旧屏幕坐标移动');
  sample.context.innerWidth = 1200; sample.context.innerHeight = 800;
  const restored = sample.tick(3.02);
  assert.equal(restored.length, 3, '恢复桌面后缺少猫');
  // 桌面停留点间距按原生 165 像素的七成计算，探头猫的停留点距边缘为命中半宽的 36%。
  const anchor = cat => cat.clip ? 920 - 78 * .7 * .36 : cat.x;
  for (const cat of restored) assert.ok(restored.every(other => cat === other || Math.hypot(anchor(cat) - anchor(other), cat.y - other.y) >= 165 * .7),
    '重排时仍按旧坐标分配位置，两只猫挤在一起');
  sample.cats.dispose();
}
assert.equal(visited.size, 4, '初始停留点没有覆盖属性、纸面、清单、出战四个区域');
const reading = fixture(true, 1), queryReading = reading.root.querySelectorAll;
reading.root.querySelectorAll = s => s.includes('.mrow') ? [reading.panel] : queryReading(s);
const readers = reading.tick(0);
assert(readers.some(cat => cat.clip), '未实际覆盖清单边缘的反向裁剪');
assert(readers.every(cat => cat.clip ? cat.x < 920 : cat.x < 866), '猫停在了清单的文字区');
reading.cats.dispose();

// 模块清单和出战键处于不同区域，窄屏时两个停留点也可能紧挨在一起。
const packed = fixture(), lookupPacked = packed.root.querySelector;
packed.root.querySelector = selector => ['.plate-name', '.ed-lever button', '.ed-cat .switch'].includes(selector) ? lookupPacked(selector) : null;
assert.equal(packed.tick(0, () => false).length, 3);
packed.root.querySelector = lookupPacked;
packed.shop.getBoundingClientRect = () => ({ left: 834, right: 914, top: 435, bottom: 465 });
packed.context.innerWidth = 1140;
const reflowed = packed.tick(0.01, () => false);
assert.equal(reflowed.length, 3);
assert.ok(reflowed.every(cat => reflowed.every(other => cat === other || Math.hypot(cat.x - other.x, cat.y - other.y) >= 165 * .7)),
  '面板重排后重叠的猫没有让开');
packed.cats.dispose();

// 四个区域共用三只猫。纸面被占后猫转往面板，数量和屏幕大小保持一致。
const f = fixture();
assert.ok(f.tick(0).length >= 2);
assert.equal(f.tick(0.05, () => false).length, 3);
f.block(true);
assert.equal(f.tick(0.1).length, 0);
f.block(false);
const drawings = f.tick(0.15);
const visitor = drawings.at(-1), hitEl = f.layers.filter(el => el.className === 'workshop-cat-hit').at(-1);
assert.equal(hitEl.style.display, 'block');
let prevented = false;
const down = { type: 'pointerdown', button: 0, pointerId: 5, clientX: visitor.x, clientY: visitor.y - 10,
  target: hitEl, preventDefault: () => { prevented = true; }, stopPropagation: () => { prevented = true; } };
f.listeners.get('pointerdown')(down);
assert.equal(f.state().sounds, 0, '根节点捕获阶段重复抓取');
hitEl.dispatch('pointerdown', down);
assert.equal(f.state().sounds, 1);
assert.equal(prevented, true, '点猫时穿透到底层按钮');
assert(f.cats.isActive());
f.win.get('pointerup')(down);
assert(!f.cats.isActive());

// 单一停留点隔离命中测试，确认旧尺寸的透明外沿不再响应点击或阻挡落件。
function singleCat() {
  const sample = fixture(true), lookup = sample.root.querySelector;
  sample.root.querySelector = selector => selector === '.plate-name' ? lookup(selector) : null;
  const painted = sample.tick(0, () => false);
  assert.equal(painted.length, 1);
  return { sample, cat: painted[0] };
}
for (const [x, y, expected] of [[54, -10, 1], [55, -10, 0], [0, -90, 1], [0, -91, 0], [0, 16, 1], [0, 17, 0]]) {
  const { sample, cat } = singleCat();
  let intercepted = false;
  sample.listeners.get('pointerdown')({ type: 'pointerdown', button: 0, preventDefault: () => { intercepted = true; },
    clientX: cat.x + x, clientY: cat.y + y, target: { closest: () => null } });
  assert.equal(sample.state().sounds, expected, '点击范围未随猫缩小');
  assert.equal(intercepted, !!expected, '点猫时应拦截，透明外沿应透传给原控件');
  sample.cats.dispose();
}
for (const [x, y, expected] of [[39, -20, true], [40, -20, false], [0, -69, true], [0, -70, false]]) {
  const { sample, cat } = singleCat();
  assert.equal(sample.cats.displace({ x: cat.x + x, y: cat.y + y, width: 0.2, height: 0.2 }), expected,
    '落件身体范围未随猫缩小');
  sample.cats.dispose();
}

// 长时间不碰右侧可触发摇钮；关闭车间必须取消动画、删除节点和所有局部监听。
const regions = new Set(), hits = f.layers.filter(el => el.className === 'workshop-cat-hit');
for (let i = 4; i <= 2200; i++) {
  const next = f.tick(i * 0.05);
  assert.deepEqual(Array.from(f.cats.cats, cat => cat.id), ['pipe', 'plan', 'gear'], '访客改变了车间共用的三只猫');
  assert.deepEqual(next.map(cat => cat.id), Array.from(f.cats.cats).filter(cat => cat.visible).map(cat => cat.id),
    '绘制的猫与实际可见猫不一致');
  for (const [index, cat] of f.cats.cats.entries()) if (!cat.visible) {
    assert.equal(hits[index].style.display, 'none', '避让文字时仍然拦截点击');
    assert(!cat.walking && f.rows.some(row => {
      const r = row.getBoundingClientRect();
      return cat.x + 40 > r.left && cat.x - 40 < r.right && cat.y + 14 > r.top && cat.y - 80 < r.bottom;
    }), '没有在清单文字上停步却丢失了猫');
  }
  assert.ok(next.every(cat => cat.r === 27), '面板和纸面猫大小不同');
  for (const cat of next) {
    regions.add(cat.x < 400 ? 'leftOrPaper' : cat.x > 900 ? 'right' : 'bottom');
  }
}
assert.equal(regions.size, 3, '猫没有跨不同面板活动');
assert.ok(f.state().shakes > 0);
assert.equal(f.taps.length, f.state().shakes);
assert(f.taps.every(sound => sound === 'sell'));
f.cats.dispose();
assert.equal(f.listeners.size, 0);
assert.equal(f.win.size, 0);
assert.equal(f.layers.length, 4);
assert(f.layers.every(el => el.removed), '离场后仍有透明命中层或拎猫遮罩');
assert.equal(f.state().removed, true);
assert.ok(f.state().cancels > 0);

// 每次重新进入按不同种子采样静止落点，不把路过的高度算成清单停留点。
const panelHeights = new Set();
for (let i = 1; i <= 24; i++) {
  const sample = fixture(true, i);
  for (const cat of sample.tick(0)) {
    assert.ok(cat.y >= 97, '猫的头顶超出视口');
    if (cat.clip) panelHeights.add(cat.y);
  }
  sample.cats.dispose();
}
assert.deepEqual([...panelHeights].sort((a, b) => a - b), [201.6, 391.6, 581.6], '清单猫未按三条可见模块行停留');

// 减少动效时姿态与坐标保持静止，不启动摇钮动画。
const quiet = fixture(true, 1), initial = quiet.tick(0);
assert(initial.some(cat => cat.clip), '减少动效必须覆盖探头姿态');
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
    // 触屏拖动时编辑器将预览上移 28 个 CSS 像素，手指应落在目标中心下方。
    const target = { pointerType, clientX: matrix[0] * (SA.SPR.PADX + (destination.c + f.w / 2) * C) + matrix[4],
      clientY: matrix[3] * (destination.r + f.h / 2) * C + matrix[5] + (pointerType === 'touch' ? 28 : 0) };
    const drag = () => { cv.dispatch('pointerdown', xy); cv.dispatch('pointermove', target); doc.dispatch('pointerup', target); flushTimers(); };
    blocked = true;
    const placed = snapshot(); drag();
    assert.equal(calls, 3); assert.equal(snapshot(), placed, '挡路时已装模块仍被移走');
    blocked = false; drag();
    assert.equal(calls, 4); assert.equal(v.body[destination.r][destination.c].id, 'armor', '猫跑开后已装模块无法移动');
  }
}
editorDrops();
console.log('车间猫专项通过：三只共享、屏幕同尺寸、跨区活动、落件驱赶、教学隐藏、点猫拦截与空处透传、空闲摇钮、减少动效、离场清理。');
