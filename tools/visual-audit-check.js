/* 本轮授权的视觉回归：唯一双足的精灵选择与缓存、重复打开车间的帧循环。 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./game-runtime');

/** 补足无画面 Canvas 的像素缓冲；绘制选择和缓存仍全部执行生产代码。 */
function runtime() {
  const game = loadGame(), doc = game.context.document, create = doc.createElement;
  doc.createElement = tag => {
    const el = create(tag);
    if (tag === 'canvas') {
      const get = el.getContext;
      el.getContext = () => { const g = get(); g.createImageData = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }); return g; };
    }
    return el;
  };
  return game;
}
/** 在正式绘制器入口记录腿型，验证数据传递与不同外观之间的缓存隔离。 */
function bipeds() {
  const { SA, context } = runtime(), observed = [];
  const original = SA.LEGLAB.bipedArt;
  SA.LEGLAB.bipedArt = (pen, x, y, opts, part) => { observed.push(opts.legs); return original(pen, x, y, opts, part); };
  const g = context.document.createElement('canvas').getContext('2d');
  const main = ['mk2', 'heron', 'gren', 'knight', 'clock', 'dragon'];
  for (let mt = 1; mt <= 6; mt++) {
    SA.SPR.drawModule(g, 'biped', 0, 0, { mt });
    assert.strictEqual(observed.at(-1), main[mt - 1]);
  }
  for (const variant of SA.LEG_VARIANTS.filter(x => x.id === 'biped')) {
    const cell = { ...SA.newCell('biped', variant.mt), look: variant.look, unique: variant.key };
    const v = SA.V.create('唯一双足绘制'); v.body[SA.V.chassisRow('biped')][6] = cell;
    SA.SPR.renderVehicle(v, { t: 0 });
    assert.strictEqual(observed.at(-1), variant.look, `${variant.key} 没有选择专属腿型`);
    const count = observed.length;
    SA.SPR.renderVehicle(v, { t: 0 });
    assert.strictEqual(observed.length, count, '相同外观未复用精灵缓存');
  }
  SA.SPR.setMatPass(null);
  SA.SPR.drawModule(g, 'biped', 0, 0, { mt: 2, look: 'unknown' });
  assert.strictEqual(observed.at(-1), 'heron', '未知外观没有回到材料六档');
  return { main: 6, unique: 9, cache: true };
}

/** 用真实车间入口与可计数的 rAF 队列，检查重开、运行和离开时的循环数。 */
function editor() {
  const { SA, context } = runtime(), frames = new Map(); let id = 0;
  context.requestAnimationFrame = fn => { frames.set(++id, fn); return id; };
  context.cancelAnimationFrame = key => frames.delete(key);
  context.ResizeObserver = class { observe() {} disconnect() {} };
  SA.go = page => { SA.current = page; };
  SA.S.reset();
  // 车间的性能单 / 调速杆 / 换层旋钮用像素界面件（界面重建 v3），和 editor.js 一起加载
  for (const file of ['ui-skins.js', 'ui-px.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/editor.js'), 'utf8'), context);
  const tick = () => { const pending = [...frames]; frames.clear(); for (const [, fn] of pending) fn(); };
  for (let i = 0; i < 5; i++) SA.Editor.open();
  assert.strictEqual(frames.size, 1, '初始化回调已叠加');
  tick();
  for (let i = 0; i < 5; i++) { SA.Editor.open(); tick(); assert.strictEqual(frames.size, 1, '车间绘制循环叠加'); }
  SA.current = 'arena'; tick();
  assert.strictEqual(frames.size, 0, '离开车间后仍继续绘制');
  return { repeatedOpens: 10, activeChains: 1, leaveStops: true };
}

/** 仅给车间交互测试装上事件分发和画布矩阵记录，保留游戏的真实入口与规则。 */
function workshopRuntime() {
  const { SA, context } = runtime(), doc = context.document, create = doc.createElement;
  const frames = new Map(), elements = [], timers = []; let frameId = 0;
  const listen = target => {
    const handlers = new Map();
    target.addEventListener = (type, fn) => {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(fn);
    };
    target.dispatch = (type, props = {}) => {
      const e = { type, button: 0, pointerId: 1, clientX: 0, clientY: 0, deltaY: 0,
        ...props, currentTarget: target, target: props.target || target, defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; } };
      for (const fn of handlers.get(type) || []) fn(e);
      return e;
    };
  };
  listen(doc);
  doc.documentElement.style.setProperty = () => {};
  const query = doc.querySelector;
  doc.querySelector = selector => selector === '#modal' ? { hidden: true } : selector === '#assembly-screen > #screen' ? null : query(selector);
  doc.createElement = tag => {
    const el = create(tag); elements.push(el); listen(el);
    el.setAttribute = (key, value) => { el[key] = value; };
    // 车间测试会调用生产代码的 CSS 变量接口，补齐最小 DOM 宿主能力。
    el.style.setProperty = () => {};
    el.setPointerCapture = () => {};
    el.releasePointerCapture = () => {};
    if (tag === 'canvas') {
      const get = el.getContext;
      el.getContext = () => {
        if (el._pen) return el._pen;
        const pen = get(), stack = []; let matrix = [1, 0, 0, 1, 0, 0];
        const multiply = b => {
          const [a, bb, c, d, e, f] = matrix;
          matrix = [a * b[0] + c * b[1], bb * b[0] + d * b[1], a * b[2] + c * b[3],
            bb * b[2] + d * b[3], a * b[4] + c * b[5] + e, bb * b[4] + d * b[5] + f];
        };
        pen.save = () => stack.push(matrix.slice());
        pen.restore = () => { matrix = stack.pop() || [1, 0, 0, 1, 0, 0]; };
        pen.translate = (x, y) => multiply([1, 0, 0, 1, x, y]);
        pen.scale = (x, y) => multiply([x, 0, 0, y, 0, 0]);
        pen.transform = (...values) => multiply(values);
        pen.setTransform = (...values) => { matrix = values.length === 1 ?
          [values[0].a, values[0].b, values[0].c, values[0].d, values[0].e, values[0].f] : values.slice(); };
        pen.resetTransform = () => { matrix = [1, 0, 0, 1, 0, 0]; };
        el._draws = [];
        pen.drawImage = image => el._draws.push({ image, matrix: matrix.slice() });
        return (el._pen = pen);
      };
    }
    return el;
  };
  context.requestAnimationFrame = fn => { frames.set(++frameId, fn); return frameId; };
  context.cancelAnimationFrame = key => frames.delete(key);
  context.setTimeout = fn => { timers.push(fn); return timers.length; };
  context.ResizeObserver = class { observe() {} disconnect() {} };
  SA.go = page => { SA.current = page; };
  SA.S.reset();
  SA.S.addInv('armor', 1, 1); // 新档不预置装甲；本测试单独准备一件库存用于放置交互。
  for (const file of ['ui-skins.js', 'ui-px.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/editor.js'), 'utf8'), context);
  SA.Editor.open();
  const cv = elements.find(el => el.tagName === 'CANVAS' && el.dispatch && el._draws && el.width > 100);
  assert(cv, '没有找到车间画布');
  cv.getBoundingClientRect = () => ({ left: 0, top: 0, right: cv.width, bottom: cv.height, width: cv.width, height: cv.height });
  const tick = () => {
    cv._draws.length = 0;
    const pending = [...frames]; frames.clear();
    for (const [, fn] of pending) fn();
    const backdrop = cv._draws.find(x => x.image && x.image.width >= cv.width && x.image.height === cv.height);   // 蓝图纸比画布左右宽（平移不露底）
    assert(backdrop, '车间没有绘制蓝图背景');
    return backdrop.matrix;
  };
  const flushTimers = () => { const pending = timers.splice(0); for (const fn of pending) fn(); };
  return { SA, doc, cv, elements, tick, flushTimers, frames, context };
}

/** 使用正式拉杆的监听器和动画队列，确认只有握杆的指针松手才会执行命令。 */
function arenaLever() {
  const { SA, elements, frames, context } = workshopRuntime();
  let starts = 0;
  const make = both => {
    const begin = elements.length;
    const box = SA.PX.ui.throttle({ left: both ? { go: () => assert.fail('误触左端') } : null, right: { go: () => starts++ } });
    const lv = elements.slice(begin).find(el => el.style.cssText?.includes('cursor:grab'));
    lv.isConnected = true;
    lv.getBoundingClientRect = () => ({ width: 100 }); lv.offsetWidth = 100;
    // 每个用例只推进拉杆的动画，车间循环在独立用例验证。
    frames.clear();
    const finish = () => { for (const fn of [...frames.values()]) fn(context.performance.now() + 300); frames.clear(); };
    return { box, lv, finish };
  };
  const { box, lv, finish } = make(false);
  for (const type of ['pointercancel', 'lostpointercapture']) {
    lv.dispatch('pointerdown'); lv.dispatch('pointermove', { clientX: 60 });
    lv.dispatch(type); lv.dispatch('pointerup', { clientX: 60 }); finish();
    assert.strictEqual(starts, 0, type + ' 不应在端点触发出战');
  }
  lv.dispatch('pointerdown'); lv.dispatch('pointermove', { clientX: 60, pointerId: 2 });
  lv.dispatch('pointerup', { clientX: 60, pointerId: 2 }); lv.dispatch('pointercancel'); finish();
  assert.strictEqual(starts, 0, '另一个手指接管拉杆');
  lv.dispatch('pointerdown'); lv.dispatch('pointerup'); finish();
  assert.strictEqual(starts, 1, '单向拉杆轻点应出战一次');
  box.pull('r'); lv.dispatch('pointerdown'); lv.dispatch('pointerup'); finish();
  assert.strictEqual(starts, 2, '抢按取消了已确认的自动扳动');
  const two = make(true);
  two.lv.dispatch('pointerdown'); two.lv.dispatch('pointerup'); two.finish();
  assert.strictEqual(starts, 2, '双向拉杆轻点不应代选方向');
  // 教学遮罩期间，轻点和快捷键都不能跳过亲手拉到底的步骤。
  const lesson = make(false);
  lesson.box.dataset.guidePull = 'right';
  lesson.lv.dispatch('pointerdown'); lesson.lv.dispatch('pointerup'); lesson.finish();
  lesson.box.pull('r'); lesson.finish();
  assert.strictEqual(starts, 2, '首次拉杆教学允许自动出战');
  lesson.lv.dispatch('pointerdown'); lesson.lv.dispatch('pointermove', { clientX: 60 });
  lesson.lv.dispatch('pointerup', { clientX: 60 }); lesson.finish();
  assert.strictEqual(starts, 3, '首次拉杆教学未在右端放行');
  return true;
}

/** 键盘安装走真实库存行与车间按键，取消和按住回车都不能扣件或自动补购。 */
function workshopKeys() {
  const { SA, doc, cv, elements } = workshopRuntime();
  const money = SA.S.d.money;
  const row = () => elements.filter(el => el['data-page-key'] === 'inventory:plate').at(-1);
  let restored = false;
  // 重建清单后按身份找回新按钮，不能把焦点交给已经移除的旧行。
  elements.find(el => el.className === 'panel-list').querySelector = selector => {
    assert.strictEqual(selector, '[data-page-key="inventory:plate"]');
    const current = row();
    current.focus = () => { restored = true; };
    return current;
  };
  const press = (key, repeat = false) => doc.dispatch('keydown', { key, repeat, target: cv });
  SA.S.addInv('plate', 2, 1); SA.Editor.refresh();
  let focused = false;
  cv.focus = () => { focused = true; };
  row().dispatch('click', { detail: 0 });
  assert(focused, '键盘选件没有进入蓝图');
  press('ArrowRight'); press('Escape');
  assert(restored, '取消后未将焦点还给库存行');
  assert.strictEqual(SA.S.invCount('plate'), 2, '取消时消耗库存');
  row().dispatch('click', { detail: 0 });
  press('ArrowRight'); press('Enter', true);
  assert.strictEqual(SA.S.invCount('plate'), 2, '按住回车导致误装');
  // 工单高度变化时静止鼠标也可能离开画布，不能因此丢掉键盘焦点对应的落位。
  cv.dispatch('pointerleave', {});
  press('Enter'); press('Enter', true);
  assert.strictEqual(SA.S.invCount('plate'), 1, '首次落件没有准确扣除一件');
  press('ArrowLeft'); press('Enter'); press('Enter');
  assert.strictEqual(SA.S.invCount('plate'), 0, '连放后库存不符');
  assert.strictEqual(SA.S.d.money, money, '库存用完后自动购买');
  assert(SA.V.stats(SA.S.d.vehicle).canDeploy, '推荐位装完甲片后不能出战');
  return true;
}

/** 铲斗经过多件和受损件都不能中断绘制。移回车头后继续预览并只落一件。 */
function workshopHover() {
  const { SA, cv, doc, elements, tick } = workshopRuntime();
  const { S, K, SPR } = SA, v = S.starterVehicle();
  S.d.vehicle = v;
  v.body[8][7].hp--;
  S.addInv('bucket', 1, 1);
  SA.Editor.refresh();
  const m = tick(), tip = elements.find(el => el.className === 'ed-tip');
  const hover = (r, c) => {
    const pt = { clientX: m[0] * (SPR.PADX + (c + 1) * K.CELL) + m[4], clientY: m[3] * (r + 1) * K.CELL + m[5] };
    cv.dispatch('pointermove', pt);
    tick();
    return pt;
  };
  const assets = () => JSON.stringify([v, S.d.inv, S.d.money]);
  const before = assets();
  elements.findLast(el => el['data-page-key'] === 'inventory:bucket').dispatch('click');
  hover(8, 7);
  assert.strictEqual(tip.textContent, SA.Config.text('editor_3c28233de0ef'));
  hover(8, 6);
  assert.strictEqual(tip.textContent, SA.Config.text('editor_3d2872b94543', SA.MODULES.boiler_s.name));
  const valid = hover(10, 9);
  assert.strictEqual(assets(), before, '移动虚影不应改车或扣库存');
  cv.dispatch('pointerdown', valid); doc.dispatch('pointerup', valid);
  tick();
  assert.strictEqual(v.body[10][9]?.id, 'bucket');
  assert.strictEqual(S.invCount('bucket'), 0);
  return true;
}

/** 前排甲片可以继续安装。被遮挡的直射炮保留在车上，出战时单独失能。 */
function workshopBlocked() {
  const { SA, elements, cv, doc, tick } = workshopRuntime();
  const d = SA.S.d, v = d.vehicle;
  const button = () => elements.findLast(el => el['data-page-key'] === 'blocked-guns');
  for (const r of [3, 5]) {
    v.body[r][6] = SA.newCell('cannon_s', 1);
    v.body[r][8] = SA.newCell('plate', 1);
  }
  SA.Editor.refresh();
  assert(!button(), '前三场不应叠加额外装配提示');
  require('./qualifier-fixture').advance(SA, 3);
  SA.Editor.refresh();
  assert(!button(), '解锁完整车间后又出现了挡炮告警');
  assert.strictEqual(SA.V.blockedList(v).length, 2);
  assert(v.body[3][8] && v.body[5][8] && v.body[5][6], '车间刷新不应拆除前甲或火炮');

  // 把首胜小炮装在锅炉后面。预览要显示遮挡，装好后不能说还要连接车体。
  d.vehicle = SA.S.starterVehicle();
  SA.Editor.refresh();
  const tip = elements.find(el => el.className === 'ed-tip');
  elements.findLast(el => el['data-page-key'] === 'inventory:cannon_s').dispatch('click', { detail: 0 });
  const press = key => doc.dispatch('keydown', { key, target: cv });
  press('ArrowRight'); press('ArrowRight'); tick();
  assert.strictEqual(tip.textContent, SA.Config.text('vehicle_armory_direct_front'));
  press('Enter'); tick();
  assert(SA.V.stats(d.vehicle).canDeploy && SA.V.blockedList(d.vehicle).length === 1);
  assert.strictEqual(tip.textContent, SA.Config.text('editor_68df3a1d02bf', SA.MODULES.cannon_s.name, ''),
    '将炮口遮挡误报成出战前必须修复的连接故障');
  return true;
}

/** 用赛季中刚好满载的四足车触发实际升级入口。拦在付款步骤，预览不得消耗现金、材料或改动车况。 */
function workshopLoad() {
  const { SA, cv, doc, tick, elements, flushTimers } = workshopRuntime();
  require('./qualifier-fixture').advance(SA, 9);
  const d = SA.S.d;
  d.vehicle = SA.V.fromCells('满载四足', [
    [0,6,3,'cockpit',7,3], [0,6,5,'tank_tall',5], [0,6,6,'mortar',4,3], [0,6,8,'mortar',4,3], [0,6,10,'mg2',7,3],
    [0,8,1,'condenser',5], [0,8,2,'armor',4], [0,8,3,'water',5], [0,8,5,'boiler',5], [0,8,7,'tank_tall',5],
    [0,8,8,'boiler',5], [0,8,10,'armor_heavy',6,3], [0,10,3,'quad',4], [0,10,7,'quad',4], [0,10,11,'quad',4],
    [1,6,10,'autoloader',4], [1,8,2,'periscope',4], [1,8,10,'side_cannon',5,2],
  ]);
  // 这份满载构筑模拟旧档的过渡兼容车体，沿用旧底盘承载算法而非当前正式车体限重。
  d.vehicle.hullId = 'royal_sovereign';
  d.vehicle.unframed = true;
  SA.Editor.refresh();
  const v = d.vehicle, stats = () => SA.V.stats(v), snapshot = () => JSON.stringify([v, d.ingots, d.money]);
  assert(stats().canDeploy && stats().loadKg === stats().load);
  const m = tick(), press = (r, c, pointerType = 'mouse') => {
    const pt = { pointerType, clientX: m[0] * (SA.SPR.PADX + (c + 0.5) * SA.K.CELL) + m[4], clientY: m[3] * (r + 0.5) * SA.K.CELL + m[5] };
    cv.dispatch('pointerdown', pt); doc.dispatch('pointerup', pt); flushTimers();
  };
  let pay;
  SA.UI.pay = request => { pay = request; };
  const preview = (activate, excess) => {
    const before = snapshot();
    pay = null;
    activate();
    assert(pay && pay.confirm !== false, '超载升级未交给玩家确认');
    assert(pay.lines.some(el => el?.children?.some(t => t.textContent === SA.Config.text('editor_up_overload', SA.loadMass(excess)))), '未提前显示超重 ' + SA.loadMass(excess));
    assert.equal(snapshot(), before, '预览阶段变更了存档');
  };
  const mode = () => elements.findLast(e => e.title === SA.Config.text('editor_up_btn_title'));
  mode().dispatch('click');
  preview(() => press(8, 3), 64);
  mode().dispatch('click');
  press(8, 3);
  const armorHint = id => SA.Config.text('editor_d4928db19a49', Math.round(SA.upHp(id) * 100), SA.tons(SA.K.UP_KG));
  preview(() => elements.findLast(e => e.title === armorHint('water')).dispatch('click'), 120);

  // 水箱降至 T2、锅炉升材后，水箱再升为 T3 会超载 11.2 kg；吨位显示仍按一位小数取整。
  v.body[8][3] = SA.newCell('water', 2);
  mode().dispatch('click');
  pay = null;
  press(8, 3);
  assert(pay && pay.confirm === false, '载重充足的普通升材不应额外询问');
  const cost = pay.amount;
  pay = null;
  press(8, 3, 'touch');
  assert(pay?.confirm && pay.amount === cost, '触屏没有悬停报价，付款前必须能查看同一价格');
  SA.S.upgradeCell(v.body[8][5], 1);
  assert(stats().canDeploy);
  preview(() => press(8, 3), 11.2);
  preview(() => mode().dispatch('click', { shiftKey: true }), 11.2);
  pay.onPaid();
  const over = stats();
  assert(!over.canDeploy && over.problems[0].includes('11.2 公斤'), '实装提示与付款前的预测不一致');
  pay = null;
  press(10, 3);
  assert(pay && !pay.lines.some(el => el?.className === 'warn bad'), '提高底盘承重后仍误报超重');
  // 半决赛破城炮车。三块甲片重量相等，第 10 列托着外侧甲片，不能单独拆。
  mode().dispatch('click');
  const sample = SA.V.fromCells('裙板差额', [
    [0,4,6,'cockpit',4], [0,6,6,'boiler_s'], [0,6,7,'tank_tall'], [0,6,8,'tank_s'],
    [0,6,9,'plate'], [0,6,10,'plate',3], [0,7,8,'cannon_s'], [0,8,5,'boiler'],
    [0,8,7,'boiler_s'], [0,8,8,'plate'], [0,8,9,'siege_cannon',4], [0,9,8,'helmet'],
    [0,10,7,'track'], [0,10,9,'track'], [0,10,11,'bucket'],
  ]);
  Object.assign(v, sample);
  SA.Editor.refresh();
  assert.equal(stats().loadKg, 6885);
  // 选中武器只保留材质升级。已有强化不得因读档或拒绝新强化而消失。
  const start = elements.length;
  press(8, 9, 'touch');
  assert(!elements.slice(start).some(e => e.title === armorHint('siege_cannon') || e.dataset?.pageKey === 'test-fire'));
  const veteran = { ...v.body[8][9], lv: 1 }, old = JSON.stringify(veteran);
  assert.strictEqual(SA.S.upgradeCell(veteran, 2), false);
  assert.strictEqual(JSON.stringify(veteran), old);
  press(10, 7, 'touch');
  const up = () => elements.findLast(e => e.title === armorHint('track')).dispatch('click');
  preview(up, 5);
  const options = () => elements.filter(e => e.className === 'trim-part').map(e => e.children[0].textContent);
  const offered = options().slice(-2);
  for (const [r, c] of [[6, 10], [8, 8]]) {
    assert(offered.some(text => text.includes(SA.Config.text('editor_817a33140466', 12 - r, c + 1)) && text.includes('0.15 吨')));
    const copy = SA.V.clone(v);
    copy.body[10][7].lv = 1;
    assert(SA.V.remove(copy, 'body', r, c).ok && SA.V.stats(copy).canDeploy);
  }
  const total = options().length;
  v.body[6][10].hp -= 1;
  preview(up, 5);
  assert.equal(options().length, total + 1, '不能直接卸下的受损甲片仍被列入减重选择');
  assert(cv.dispatch('touchend').defaultPrevented, '竖屏选件后的点击会落到新出现的操作键上');
  return true;
}

/** 通过画布已绘制的矩阵定位实际模块，验证拖拽分流、锚点和规则状态。 */
function workshopPanZoom() {
  const { SA, doc, cv, elements, tick, flushTimers } = workshopRuntime();
  const sounds = [];
  SA.WarAudio = { ui: key => sounds.push(key) };
  const { CELL: C, ROWS } = SA.K, PADX = SA.SPR.PADX, v = SA.S.d.vehicle;
  const snapshot = () => JSON.stringify({ body: v.body, side: v.side, inv: SA.S.d.inv });
  const near = (a, b, label) => assert(Math.abs(a - b) < 0.001, `${label}：${a} ≠ ${b}`);
  const screen = (m, x, y) => ({ clientX: m[0] * x + m[2] * y + m[4], clientY: m[1] * x + m[3] * y + m[5] });
  const cell = (m, r, c) => screen(m, PADX + (c + 0.5) * C, (r + 0.5) * C);
  const pointer = (type, xy, target = cv) => target.dispatch(type, xy);
  const drag = (from, to) => { pointer('pointerdown', from); pointer('pointermove', to); pointer('pointerup', to, doc); flushTimers(); };
  const click = xy => { pointer('pointerdown', xy); pointer('pointerup', xy, doc); flushTimers(); };
  const before = snapshot(); let m = tick();
  const blank = cell(m, 4, 4);
  assert.strictEqual(SA.V.at(v, 'body', 4, 4), null, '测试起点不是空白格');

  // 空白画布纯纵向拖动没有纵向平移，也不会移动或拆卸车上模块。
  drag(blank, { clientX: blank.clientX, clientY: blank.clientY + 45 });
  let next = tick();
  near(next[4], m[4], '纵拖后横向位置'); near(next[5], m[5], '纵拖后纵向位置');
  assert.strictEqual(snapshot(), before, '纯纵向背景拖动修改了车辆或库存');
  m = next;
  drag(blank, { clientX: blank.clientX + 24, clientY: blank.clientY });
  next = tick();
  assert(next[4] > m[4] + 15, '水平拖动没有横向平移');
  near(next[5], m[5], '水平拖动后的纵向位置');
  assert.strictEqual(snapshot(), before, '水平背景拖动修改了车辆或库存');
  m = next;
  drag(blank, { clientX: blank.clientX + 36, clientY: blank.clientY + 18 });
  next = tick();
  assert(next[4] > m[4] + 20, '斜向拖动没有横向平移');
  near(next[5], m[5], '斜拖后纵向位置'); near(next[3], m[3], '斜拖后纵向缩放');
  assert.strictEqual(snapshot(), before, '背景平移修改了车辆或库存');
  m = next;
  const anchor = cell(m, 4, 5), logicalAnchor = PADX + 5.5 * C;
  const wheel = deltaY => {
    const e = cv.dispatch('wheel', { ...anchor, deltaY });
    assert(e.defaultPrevented, '车间滚轮没有阻止页面默认滚动');
    return tick();
  };
  next = wheel(-120);
  assert(next[0] > m[0], '向上滚轮没有放大蓝图');
  assert(Math.abs(next[0] * logicalAnchor + next[4] - anchor.clientX) <= 1, '缩放后鼠标横向锚点');   // 平移取整到像素，允许 1 像素误差
  near(next[5] + next[3] * ROWS * C, m[5] + m[3] * ROWS * C, '缩放后底线');
  m = next;
  next = wheel(120);
  assert(next[0] < m[0], '向下滚轮没有缩小蓝图');
  for (let i = 0; i < 30; i++) cv.dispatch('wheel', { ...anchor, deltaY: -120, preventDefault() { this.defaultPrevented = true; } });
  m = tick(); near(m[0], 3, '放大上限');   // 只用整数倍 1 / 2 / 3
  for (let i = 0; i < 60; i++) cv.dispatch('wheel', { ...anchor, deltaY: 120, preventDefault() { this.defaultPrevented = true; } });
  m = tick(); near(m[0], 1, '缩小下限');
  assert.strictEqual(snapshot(), before, '滚轮缩放修改了车辆或库存');

  // 回到适于点选的倍率，点击位置由绘制矩阵生成，不借助编辑器内部状态。
  // 缩小到底就是 1 倍（原来连续缩放时这里要滚回约 1 倍）；平移仍在，点选走的是变换后的矩阵
  m = tick();
  const src = { layer: 'body', r: 8, c: 8 }, part = v.body[src.r][src.c];
  assert(part, '起始载具缺少用于交互回归的模块');
  const source = cell(m, src.r, src.c);
  pointer('pointerdown', source);
  const duringPress = cv.dispatch('wheel', { ...source, deltaY: -120 });
  assert(duringPress.defaultPrevented, '模块按下期间滚轮没有阻止默认滚动');
  next = tick(); near(next[0], m[0], '模块按下期间的倍率');
  pointer('pointerup', source, doc); flushTimers();
  const selected = elements.filter(el => el.className === 'dock-ctx').at(-1);
  assert(selected && selected.children.length, '变换后点击模块未显示选中操作');
  const candidate = (() => {
    for (let r = 3; r < ROWS - 2; r++) for (let c = 3; c < SA.K.COLS - 2; c++) {
      if (SA.V.at(v, 'body', r, c)) continue;
      const clone = SA.V.clone(v);
      if (SA.V.move(clone, 'body', src.r, src.c, r, c).ok) return { r, c };
    }
    throw new Error('没有可用于测试的模块移动目标');
  })();
  click(cell(m, candidate.r, candidate.c));
  assert.strictEqual(v.body[src.r][src.c], null, '变换后空格点击未移走选中模块');
  assert.strictEqual(v.body[candidate.r][candidate.c], part, '模块未移到变换后的目标格');

  // 真正的模块拖拽仍可从车间拖到画布外，库存收到原件。
  const invBefore = SA.S.d.inv[SA.invKey(part.id, part.mt)] || 0;
  drag(cell(m, candidate.r, candidate.c), { clientX: cv.width + 30, clientY: cv.height / 2 });
  assert.deepStrictEqual(sounds.slice(-2), ['pick', 'remove']);
  assert.strictEqual(v.body[candidate.r][candidate.c], null, '模块拖出画布没有拆下');
  assert.strictEqual(SA.S.d.inv[SA.invKey(part.id, part.mt)], invBefore + 1, '拖出模块没有回库存');

  // 库存按钮的真实选择事件和画布放置事件，继续检查缩放后的逆映射。
  const row = elements.filter(el => typeof el['data-page-key'] === 'string' && el['data-page-key'] === 'inventory:armor').at(-1);
  assert(row, '没有找到装甲库存按钮');
  row.dispatch('click');
  const stockBefore = SA.S.d.inv.armor;
  const armorSize = SA.fp('armor');
  const spot = (() => {
    for (let r = 0; r <= ROWS - armorSize.h; r++) for (let c = 0; c <= SA.K.COLS - armorSize.w; c++) {
      const p = screen(m, PADX + (c + armorSize.w / 2) * C, (r + armorSize.h / 2) * C);
      if (p.clientX > 0 && p.clientX < cv.width && p.clientY > 0 && p.clientY < cv.height && SA.V.placeCheck(v, 'armor', r, c).ok) return { r, c };
    }
    throw new Error('没有可用于库存放置的装甲格');
  })();
  const armorPoint = screen(m, PADX + (spot.c + armorSize.w / 2) * C, (spot.r + armorSize.h / 2) * C);
  click(armorPoint);
  assert(v.body[spot.r][spot.c] && v.body[spot.r][spot.c].id === 'armor', `变换后库存模块没有放到目标格：${JSON.stringify({ spot, armorPoint, size: [cv.width, cv.height], inv: SA.S.d.inv.armor })}`);
  assert.strictEqual(SA.S.d.inv.armor || 0, stockBefore - 1, '放置没有扣除库存');

  // 右键先取消库存选择，再对实际模块右键拆卸。
  const cancel = doc.dispatch('contextmenu', { ...armorPoint, target: cv });
  assert(cancel.defaultPrevented, '右键未取消当前库存选择');
  const removed = doc.dispatch('contextmenu', { ...armorPoint, target: cv });
  assert.equal(sounds.at(-1), 'remove');
  assert(removed.defaultPrevented, '右键拆卸未阻止菜单');
  assert.strictEqual(v.body[spot.r][spot.c], null, '变换后右键没有拆下模块');
  return { pan: true, zoom: true, anchor: true, move: true, inventory: true, dragOut: true, contextMenu: true };
}

/** 走真实车间指针事件，检查 Shift 模式锁定、整车原子横移及取消时不保存。 */
function workshopWholeShift() {
  const { SA, doc, cv, tick, flushTimers } = workshopRuntime();
  const v = SA.S.d.vehicle, C = SA.K.CELL, PADX = SA.SPR.PADX;
  v.lim = { ...SA.S.d.camp.grid }; // 按真实新档的可编辑范围检查居中与边界。
  const startRegion = SA.V.region(v), columns = [];
  SA.V.each(v, (part, r, c) => columns.push(c, c + SA.fp(part.id).w - 1));
  assert.strictEqual((Math.min(...columns) + Math.max(...columns)) / 2, (startRegion.c0 + startRegion.c1) / 2, '初始车没有位于新档可编辑区域中央');
  v.side[8][7] = SA.newCell('radiator'); // 初始车本无侧挂；接上一件以覆盖真实指针拖动中的两层同移。
  const matrix = tick();
  const cell = (r, c) => ({ clientX: matrix[0] * (PADX + (c + 0.5) * C) + matrix[4],
    clientY: matrix[3] * (r + 0.5) * C + matrix[5] });
  const press = (r, c) => cv.dispatch('pointerdown', { ...cell(r, c), shiftKey: true });
  const move = (r, c) => cv.dispatch('pointermove', { ...cell(r, c), shiftKey: false });
  const up = (r, c) => { doc.dispatch('pointerup', { ...cell(r, c), shiftKey: false }); flushTimers(); };
  const snapshot = () => JSON.stringify({ body: v.body, side: v.side, inv: SA.S.d.inv });
  const beforeInv = JSON.stringify(SA.S.d.inv), before = [];
  SA.V.each(v, (part, r, c, layer) => before.push({ part, r, c, layer }));
  const start = before.find(x => x.layer === 'body' && x.part.id === 'boiler_s');
  assert(start, '初始车缺少 Shift 抓取模块');
  const dc = [1, -1].find(x => SA.V.translate(SA.V.clone(v), x).ok);
  assert(dc, '初始车没有可测试的合法整车横移');
  const layered = SA.V.clone(v), side = SA.newCell('radiator');
  layered.side[start.r][start.c] = side;
  assert(SA.V.translate(layered, dc).ok, '带侧挂模块的整车不能横移');
  assert.strictEqual(layered.side[start.r][start.c + dc], side, '侧挂模块没有跟随主体同移');
  const blocked = SA.V.clone(v), blockedBefore = JSON.stringify(blocked);
  assert(!SA.V.translate(blocked, 8).ok, '整车越过改装范围仍被允许');
  assert.strictEqual(JSON.stringify(blocked), blockedBefore, '整车越界失败后留下了部分修改');
  let saves = 0;
  SA.S.save = () => { saves++; return true; };

  press(start.r, start.c); move(start.r, start.c + dc); tick(); up(start.r, start.c + dc);
  for (const x of before) assert.strictEqual(v[x.layer][x.r][x.c + dc], x.part, '整车模块没有保持相同横移量');
  assert.strictEqual(saves, 1, '合法整车拖动没有恰好保存一次');
  assert.strictEqual(JSON.stringify(SA.S.d.inv), beforeInv, '整车拖动改动了库存');

  const shifted = snapshot(), anchor = start.c + dc;
  const edgeX = matrix[0] * (PADX + (anchor + 0.9) * C) + matrix[4], edgeY = cell(start.r, anchor).clientY;
  cv.dispatch('pointerdown', { clientX: edgeX, clientY: edgeY, shiftKey: true });
  cv.dispatch('pointermove', { clientX: edgeX + matrix[0] * C * 0.3, clientY: edgeY, shiftKey: false });
  doc.dispatch('pointerup', { clientX: edgeX + matrix[0] * C * 0.3, clientY: edgeY, shiftKey: false });
  flushTimers();
  assert.strictEqual(snapshot(), shifted, '贴近子格边缘轻拖导致整车跳格');
  assert.strictEqual(saves, 1, '未满半格的轻拖仍保存了存档');

  const region = SA.V.region(v);
  const rightmost = Math.max(...before.map(x => x.c + dc + SA.fp(x.part.id).w - 1));
  assert(rightmost + (15 - anchor) > region.c1, '越界测试目标未越过改装范围');
  press(start.r, anchor); move(start.r, 15); tick(); up(start.r, 15);
  assert.strictEqual(snapshot(), shifted, '越过改装范围仍修改了整车');
  assert.strictEqual(saves, 1, '越界拖动仍保存了存档');

  press(start.r, anchor);
  cv.dispatch('pointermove', { clientX: -20, clientY: cell(start.r, anchor).clientY, shiftKey: false });
  doc.dispatch('pointerup', { clientX: -20, clientY: cell(start.r, anchor).clientY, shiftKey: false });
  flushTimers();
  assert.strictEqual(snapshot(), shifted, '画布外松手拆下了整车模块');
  assert.strictEqual(saves, 1, '画布外取消仍保存了存档');

  press(start.r, anchor); move(start.r, anchor - dc); tick();
  doc.dispatch('keydown', { key: 'Escape' }); up(start.r, anchor - dc);
  assert.strictEqual(snapshot(), shifted, 'Esc 取消后仍移动了整车');
  assert.strictEqual(saves, 1, 'Esc 取消仍保存了存档');
  // 从两格宽履带的右半格抓取，鼠标仅移动一格时整车也应只移一格。
  const track = before.find(x => x.part.id === 'track'), grabC = track.c + dc + SA.fp('track').w - 1;
  press(track.r, grabC); move(track.r, grabC - dc); tick(); up(track.r, grabC - dc);
  for (const x of before) assert.strictEqual(v[x.layer][x.r][x.c], x.part, '从宽模块右半格抓取时发生位移偏差');
  assert.strictEqual(saves, 2, '第二次合法位移没有恰好保存一次');

  const restored = snapshot();
  press(start.r, start.c); move(start.r, start.c + dc);
  cv.dispatch('pointercancel'); up(start.r, start.c + dc);
  assert.strictEqual(snapshot(), restored, 'pointercancel 后仍移动了整车');
  assert.strictEqual(saves, 2, 'pointercancel 后仍保存了存档');
  return { shiftedModules: before.length, saves, boundaryCancel: true, outsideCancel: true, escapeCancel: true, pointerCancel: true, wideModuleGrip: true };
}
// 所有在用模块的合法材料都能打开说明卡。储水和冷却独立存在，不能格式化没有提供的功率值。
function moduleTips() {
  const { SA } = runtime();
  let count = 0;
  for (const id of Object.keys(SA.MODULES)) {
    if (SA.MODULES[id].retired) continue;
    for (let mt = SA.minMt(id); mt <= SA.maxMt(id); mt++) {
      const text = SA.UI.statLine(id, mt);
      assert(text && !/NaN|Infinity|undefined|\{\{\d/.test(text), id + ' 属性说明异常：' + text);
      const m = SA.mod(id, mt);
      if (m.water) assert(text.includes(SA.Phys.fmtWater(m.water)), id + ' 缺少储水量');
      if (m.cool) assert(text.includes(SA.Phys.fmtHeatRate(m.cool)), id + ' 缺少冷却速率');
      if (m.supply) assert(text.includes(SA.Phys.fmtPower(m.supply)), id + ' 缺少锅炉供能');
      if (m.heatToEnemy) assert(text.includes(SA.Config.text('enemy_heat_rate', SA.Phys.fmtHeatRate(m.heatToEnemy))));
      if (m.dmgPerSec) assert(text.includes(SA.Config.text('damage_rate', m.dmgPerSec)));
      assert(!/\b(?:kW|kJ|kg)\b/.test(text + ' ' + m.desc), id + ' 属性说明仍混入旧单位');
      count++;
    }
  }
  return count;
}
/** 聚焦箭头只保持一条刷新链，切页后彻底清理。 */
function guideFrames() {
  const { SA, context } = runtime(), frames = new Map(), doc = context.document, create = doc.createElement;
  doc.createElement = tag => { const el = create(tag); el.style.setProperty = () => {}; return el; };
  const anchor = doc.createElement('div');
  anchor.getClientRects = () => [anchor.getBoundingClientRect()];
  anchor.scrollIntoView = () => {};
  anchor.matches = () => false;
  anchor.dataset = {};
  // 横屏首炮教学还没有出战键。高亮只跟随目录的实际滚动范围。
  let rowTop = 185;
  const scroll = { getBoundingClientRect: () => ({ top: 66, bottom: 220 }) };
  anchor.closest = selector => selector === '.ed-landscape-scroll' ? scroll : null;
  anchor.getBoundingClientRect = () => ({ left: 360, right: 554, width: 194, top: rowTop, bottom: rowTop + 50, height: 50 });
  doc.querySelector = sel => sel === '#modal' ? { hidden: true } : sel === '.vn' ? null : anchor;
  let next = 0, check;
  context.requestAnimationFrame = fn => { frames.set(++next, fn); return next; };
  context.cancelAnimationFrame = id => frames.delete(id);
  context.setTimeout = fn => fn();
  context.setInterval = fn => { check = fn; return 1; };
  context.clearInterval = () => { check = null; };
  context.AbortController = class { constructor() { this.signal = {}; } abort() {} };
  context.innerWidth = 1280; context.innerHeight = 720;
  SA.current = 'garage';
  SA.Story = { seen: () => false, mark() {} };
  SA.StoryData = { get: () => [SA.Config.text('editor_c9f16bb1e9d3')] };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/tutorial.js'), 'utf8'), context);
  SA.Guide.focusStep('garage.pick_cannon', anchor, '');
  assert.strictEqual(frames.size, 1, '首次聚焦重复申请动画帧');
  const spot = doc.body.children.find(el => el.className === 'guide-spot dim');
  assert(!spot.hidden && spot.style.cssText.includes('height:43px'), '库存高亮越过滚动区下边缘');
  const [tick] = frames.values();
  rowTop = 225;
  frames.clear(); tick();
  assert(spot.hidden, '已完全卷出目录的零件仍在高亮');
  SA.current = 'arena'; check();
  assert.strictEqual(frames.size, 0, '离开车间后仍在刷新聚焦');
  assert.strictEqual(check, null, '离开车间后仍在轮询提示');
  return true;
}
/** 旧轻提示入口已移除，首胜实物标记继续用于读档和奖励流程。 */
function guideLifecycle() {
  const { SA, context } = runtime(), doc = context.document, boxes = [], read = new Set();
  const append = doc.body.append.bind(doc.body);
  doc.body.append = el => { boxes.push(el); append(el); };
  SA.Story = { seen: id => read.has(id), mark: id => read.add(id) };
  const tutorial = fs.readFileSync(path.join(__dirname, '../js/tutorial.js'), 'utf8');
  const style = fs.readFileSync(path.join(__dirname, '../css/style.css'), 'utf8');
  vm.runInContext(tutorial, context);
  for (const key of ['garage', 'garageEvent', 'shop', 'salvage', 'battleTick', 'battleEvent', 'afterBattle', 'onModalClose']) {
    assert.strictEqual(SA.Guide[key], undefined, '旧轻提示接口仍存在：' + key);
  }
  assert(!/showHint|guide-hint/.test(tutorial), '旧轻提示生成逻辑仍存在');
  assert(!/\.guide-hint/.test(style), '旧轻提示样式仍存在');
  SA.Guide.afterResult({ firstReport: true, received: [{ id: 'cannon_s' }] });
  SA.Guide.afterResult({ firstReport: true, received: [{ id: 'tank_s' }] });
  assert(read.has('guide:result.first_cannon') && read.has('guide:result.first_tank'), '首胜实物标记丢失');
  read.clear();
  SA.Guide.afterResult({ replay: true, firstReport: true, received: [{ id: 'cannon_s' }] });
  SA.Guide.afterResult({ received: [{ id: 'tank_s' }] });
  assert.strictEqual(read.size, 0, '重打或普通战报误写首胜标记');
  assert.strictEqual(boxes.length, 0, '战后实物登记创建了旧轻提示');
  SA.Guide.clear();
  return { oldHintsRemoved: true, firstRewardRemembered: true };
}
function desktopLessons() {
  const { SA, context, elements, doc } = workshopRuntime();
  // 现有无画面宿主默认走触屏，这里补上桌面性能单替换子节点的 DOM 操作。
  const create = doc.createElement;
  doc.createElement = tag => {
    const el = create(tag);
    el.replaceChildren = (...children) => { el.children.length = 0; el.append(...children); };
    el.querySelector = () => null;
    return el;
  };
  const focused = [], learned = new Set();
  SA.Guide = { seen: id => learned.has(id), stepText: id => id === 'garage.shop' ? '开店提示' : '', clear() {}, focusStep: id => focused.push(id) };
  SA.Story = { mark: key => learned.add(key.replace(/^guide:/, '')) };
  SA.S.d.opening = { phase: 'complete' };
  SA.S.d.camp.feat.push('shop');
  context.matchMedia = media => ({ matches: media === '(pointer: fine)', addEventListener() {}, removeEventListener() {} });
  return { SA, context, elements, doc, learned, focused };
}

/** 首炮教学只循环能开火的空位。自由装配仍允许主动把炮放到锅炉后方。 */
function firstCannon() {
  const { SA, elements, doc, learned, focused } = desktopLessons();
  const { S, V } = SA, d = S.d;
  function mount(step) {
    d.vehicle = S.starterVehicle();
    learned.clear();
    S.addInv('cannon_s', 1, 1);
    SA.Editor.open();
    elements.findLast(el => el['data-page-key'] === 'inventory:cannon_s').dispatch('click', { detail: 0 });
    const target = elements.findLast(el => el.tagName === 'CANVAS' && el.width > 100 && el.tabIndex === -1);
    const press = key => doc.dispatch('keydown', { key, target });
    if (SA.Camp.crownWins() === 1) assert.strictEqual(focused.at(-1), 'garage.mount_cannon');
    for (let i = 0; i < Math.abs(step); i++) press(step < 0 ? 'ArrowLeft' : 'ArrowRight');
    press('Enter');
    assert.strictEqual(S.invCount('cannon_s'), 0, `第 ${step} 步不能装炮`);
  }
  SA.Camp.crownWins = () => 1;
  // 8,9 紧贴首车机枪的枪口，只在结束教学后的自由改装中开放。
  const positions = [[7, 7], [7, 8], [9, 9]];
  for (const step of [0, 1, 2, 3, -1, 4]) {
    mount(step);
    const [r, c] = positions[(step + positions.length) % positions.length];
    assert.strictEqual(d.vehicle.body[r][c]?.id, 'cannon_s', `首炮未落在可开火的位置 ${r},${c}`);
    assert.strictEqual(V.blockedList(d.vehicle).length, 0);
  }
  SA.Camp.crownWins = () => 3;
  mount(2);
  assert.strictEqual(V.blockedList(d.vehicle).length, 1, '自由改装丢了黄色射界冲突位');
  return positions.length;
}

/** 用实际装车和已读状态验证第三胜水冷课的续接，以及甲片首装后的自由改车。 */
function qualifierLessons() {
  const { SA, context, elements, learned, focused } = desktopLessons();
  const { reference } = require('./fixed-balance');
  // 留下旧章节坐标，验证新版接口而非坐标和总胜场决定教学阶段。
  SA.S.d.camp.ch = 0; SA.S.d.camp.st = 2;
  SA.Camp.crownWins = () => 3;
  SA.S.d.vehicle = reference(SA, 2, 0);
  SA.S.addInv('plate', 2, 1); SA.S.addInv('tank_s', 1, 1); SA.S.addInv('bucket', 1, 1);
  assert(!SA.Editor.needsWorkshopLesson(), '只领到小水罐就锁住了车间');
  SA.Editor.open();
  assert.equal(focused.length, 0, '第三胜应先让玩家自行选件');
  assert(!elements.some(el => el.className === 'panel-row shop-invite'), '刚领到奖励不应抢先提示商店');
  assert(!elements.some(el => Object.hasOwn(el, 'data-guide-free-refit')), '旧备战建议仍在显示');
  // 自由拼装允许先把实物搁在空地上。没接到底盘时不能抢走正在调整位置的指针。
  SA.S.d.vehicle.body[4][5] = SA.newCell('tank_s', 1);
  assert(SA.V.issues(SA.S.d.vehicle).some(issue => issue.r === 4 && issue.c === 5));
  assert(!SA.Editor.needsWorkshopLesson(), '悬空的水罐不应开始讲解');
  SA.Editor.open();
  assert.equal(focused.length, 0);
  SA.S.d.vehicle = reference(SA, 4, 0);
  assert(SA.Editor.needsWorkshopLesson(), '已装水罐的旧档应续接未读内容');
  SA.Editor.open();
  assert.equal(focused.at(-1), 'garage.tank_water', '装好水罐后先停在水罐上');
  learned.add('garage.tank_water');
  SA.Editor.open();
  assert.equal(focused.at(-1), 'garage.heat', '确认水罐说明后读档应继续温控');
  learned.add('garage.heat');
  const heatCount = focused.length;
  SA.Editor.open();
  assert.equal(focused.length, heatCount, '热量讲解后不应启动铲斗或近战教学');
  assert(!SA.Editor.needsWorkshopLesson());
  SA.Camp.crownWins = () => 2;
  SA.S.d.vehicle = reference(SA, 2, 0);
  assert(SA.Editor.needsWorkshopLesson());
  SA.Editor.open();
  assert.equal(focused.at(-1), 'garage.defense');
  learned.add('garage.mount_plate');
  assert.equal(SA.Editor.needsWorkshopLesson(), false, '第一块装好后不再强制第二片');
  context.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  SA.Camp.crownWins = () => 3;
  const before = focused.length;
  SA.Editor.open();
  assert.equal(focused.length, before);
  // 开店不夺取操作权、不收费。选中待购件再关闭时，清单和开关必须一起退出商店状态。
  const toggle = () => elements.findLast(el => el.type === 'checkbox');
  const switched = () => elements.findLast(el => el.className?.startsWith('switch '));
  const money = SA.S.d.money;
  assert(elements.some(el => el.className === 'panel-row shop-invite') && !learned.has('garage.shop'));
  toggle().checked = true; toggle().dispatch('change');
  assert(learned.has('garage.shop') && switched().className.includes(' on'));
  const sale = elements.findLast(el => el.className?.includes('mrow') && el.className.includes('unowned'));
  assert(sale, '开店后未列出可购买件');
  sale.dispatch('click');
  const selected = elements.findLast(el => el['data-page-key'] === sale['data-page-key']);
  assert(selected.className.includes(' sel'), '未进入待购买件的选择状态');
  const count = elements.length;
  toggle().checked = false; toggle().dispatch('change');
  assert(!switched().className.includes(' on'), '已关店但开关仍亮起');
  assert(!elements.slice(count).some(el => el['data-page-key'] === sale['data-page-key']), '关店后未购件仍留在库存中');
  assert.equal(SA.S.d.money, money, '浏览和取消选件不应付钱');
  return { armorFreeAfterFirst: true, coolingResumes: true, touchFree: true, crownProgress: true, shop: true };
}
/** 按实际透明度裁边，再用同一张可变底图核对车图快照和失效边界。 */
function posterArt() {
  const { SA, context } = workshopRuntime();
  const data = new Uint8ClampedArray(5 * 4 * 4);
  const sheet = { width: 5, height: 4, getContext: () => ({ getImageData: () => ({ data }) }) };
  data[3] = 8;
  assert.strictEqual(SA.PX.trim(sheet), sheet, '空画布应返回原件');
  data[(5 + 3) * 4 + 3] = 9;
  data[(15 + 1) * 4 + 3] = 255;
  const crop = SA.PX.trim(sheet);
  assert.deepStrictEqual([crop.width, crop.height], [3, 3]);
  let draws = 0, paint = 0, pilot = 'first';
  SA.SPR.renderVehicle = () => { draws++; return sheet; };
  SA.UI.sponsorPaintLevel = () => paint;
  SA.Coal = { pilotOf: () => ({ id: pilot }) };
  // 仅在测试沙盒开放内部画图函数，网页的竞技场接口不变。
  const code = fs.readFileSync(path.join(__dirname, '../js/arena.js'), 'utf8');
  vm.runInContext(code.replace('return { open, render, unmount, select', 'return { carArt, open, render, unmount, select'), context);
  const { carArt } = SA.Arena, player = SA.S.d.vehicle;
  const offer = { body: [[{ id: 'track', hp: 50, mt: 1 }]] };
  const full = carArt(offer, true);
  assert.strictEqual(carArt({ body: [[{ id: 'track', hp: 50 }]] }, true), full);
  assert.notStrictEqual(carArt(offer, false), full, '剪影不能覆盖原图');
  assert.strictEqual(carArt(offer, true), full);
  assert.strictEqual(draws, 1);
  const small = carArt(offer, true, 'offer-1');
  assert.strictEqual(small, full, '名单和海报复用同一张原色车图');
  assert.notStrictEqual(carArt(offer, false, 'offer-1'), full, '名单的剪影也必须另行着色');
  assert.strictEqual(carArt(offer, true, 'offer-1'), small);
  assert.strictEqual(carArt(offer, true), full);
  assert.strictEqual(draws, 1);
  pilot = 'second';
  const other = carArt(offer, true);
  assert.notStrictEqual(other, full, '换车手后应重画');
  offer.body[0][0].mt = 2;
  const upgraded = carArt(offer, true);
  assert.notStrictEqual(upgraded, other, '更换材料后应重画');
  offer.body[0][0].hp = 12;
  assert.notStrictEqual(carArt(offer, true), upgraded, '同一对象发生战损时应重画');
  const clean = carArt(player, true);
  paint = 3;
  assert.notStrictEqual(carArt(player, true), clean, '赞助涂装变化时应重画');
  offer.body[0][0].hp = 0;
  assert.notStrictEqual(carArt(offer, true), carArt(offer, true), '残骸滤镜必须按当前底图绘制');
  const rocket = { body: [[{ id: 'rocket_rack', hp: 30 }]] };
  assert.notStrictEqual(carArt(rocket, true), carArt(rocket, true), '齐射姿态不能沿用静态车图');
  offer.body[0][0].hp = 12;
  carArt(offer, true);
  SA.Arena.unmount();
  data.fill(0);
  assert.strictEqual(carArt(offer, true), sheet);
  data[3] = 9;
  assert.notStrictEqual(carArt(offer, true), sheet, '透明画布池原件不应被缓存');
  return { trimmed: true, draws };
}

function run() { return { posterArt: posterArt(), moduleTips: moduleTips(), guideFrames: guideFrames(), guideLifecycle: guideLifecycle(), firstCannon: firstCannon(), qualifierLessons: qualifierLessons(), bipeds: bipeds(), editor: editor(), arenaLever: arenaLever(), workshopKeys: workshopKeys(), workshopHover: workshopHover(), workshopBlocked: workshopBlocked(), workshopLoad: workshopLoad(), workshopPanZoom: workshopPanZoom(), workshopWholeShift: workshopWholeShift() }; }
module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
