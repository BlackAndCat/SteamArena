/* 车间反馈回归：独立内存存档，覆盖必需件出售、自由装水罐及性能提示输入。 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./game-runtime');

/** 重用既有无画面交互宿主，仅在本检查内导出宿主，不改生产接口或已有测试文件。 */
function workshopRuntime(fresh = false) {
  const file = path.join(__dirname, 'visual-audit-check.js');
  const source = fs.readFileSync(file, 'utf8').replace('module.exports = { run };', 'module.exports = { workshopRuntime };');
  const isolated = { exports: {} };
  vm.runInThisContext('(function(require, module, __dirname) {\n' + source + '\n})', { filename: file })(require, isolated, __dirname);
  const host = isolated.exports.workshopRuntime();
  // 公共宿主已用 reset 保存了普通整车。测试跳过教程时，先清掉本次 VM 的合成档，按首次启动读档。
  if (fresh) host.context.localStorage.removeItem('steam_arena_save_v4');
  return host;
}

/** 同时核对返回值、现金和库存，拒绝出售不能只在界面上隐藏按钮。 */
function selling() {
  const { SA } = loadGame();
  const fresh = () => {
    SA.S.reset();
    const d = SA.S.d;
    d.vehicle = SA.V.create('出售检查'); d.inv = {}; d.stockCells = []; d.money = 0;
    return d;
  };
  const denied = (id, mt = 1, unique) => {
    const before = JSON.stringify({ inv: SA.S.d.inv, stock: SA.S.d.stockCells, money: SA.S.d.money });
    assert.strictEqual(SA.S.sellStockInfo(id, mt, unique).ok, false, id + ' 错误放开出售');
    assert.strictEqual(SA.S.sellStock(id, mt, unique), 0);
    assert.strictEqual(JSON.stringify({ inv: SA.S.d.inv, stock: SA.S.d.stockCells, money: SA.S.d.money }), before, '拒售仍修改资产');
  };
  let d = fresh();
  SA.S.addInv('boiler_s', 1, 1); denied('boiler_s');
  SA.S.addInv('cockpit_pair', 1, 1); denied('cockpit_pair');
  // 不同型号、材质和车上实物都按功能合并，不要求同 ID 才能充当替代件。
  d.vehicle.body[0][0] = SA.newCell('boiler', 2);
  assert(SA.S.sellStock('boiler_s', 1) > 0);
  SA.S.addInv('cockpit', 1, 2);
  assert(SA.S.sellStock('cockpit_pair', 1) > 0);
  denied('cockpit', 2);
  // 未报废的受损件可以修理；报废和封存的骑士改造件不能冒充替代锅炉。
  d = fresh(); SA.S.addInv('boiler_s', 1, 1);
  const broken = SA.newCell('boiler', 1); broken.hp = 0;
  SA.S.addInv('boiler', 1, 1, broken); denied('boiler_s');
  const parked = SA.newCell('boiler', 2); parked.refit = 1;
  SA.S.addInv('boiler', 1, 2, parked); denied('boiler_s');
  d.vehicle.body[0][0] = SA.newCell('boiler', 1); d.vehicle.body[0][0].hp = 1;
  assert(SA.S.sellStock('boiler_s', 1) > 0);
  // 无实例记录的旧库存仍视为完整实物；缺债务字段的旧档只能在银行开放后借款。
  d = fresh(); d.inv[SA.invKey('boiler_s', 1)] = 2;
  assert(SA.S.sellStock('boiler_s', 1) > 0); denied('boiler_s');
  delete d.debt;
  assert.strictEqual(SA.S.loanRoom(), 0); assert.strictEqual(SA.S.borrow(1), false);
  d.camp.feat.push('bank'); assert.strictEqual(SA.S.loanRoom(), SA.S.LOAN_CAP);
  assert(SA.S.borrow(1)); assert.strictEqual(d.debt, 1);
  // 没开商店的旧档，即使现金充足也没有当前可购替代底盘。
  d = fresh(); SA.S.addInv('track', 1, 1); d.money = 100000; denied('track');
  d.money = 0; d.camp.feat.push('shop'); denied('track');
  const price = SA.buyPrice('track'), sale = SA.S.sellStockInfo('track', 1).value;
  d.money = price - sale - 1; denied('track');
  d.money++; assert(SA.S.sellStock('track', 1) > 0, '包含售款刚好够买回时仍拒售');
  d = fresh(); d.camp.feat.push('shop', 'bank'); SA.S.addInv('track', 1, 1);
  const step = SA.RULES.economy.loanStep;
  d.money = Math.max(0, price - sale - (step - 1)); d.debt = SA.S.LOAN_CAP - (step - 1);
  denied('track');
  d.debt = SA.S.LOAN_CAP - step;
  assert(SA.S.sellStock('track', 1) > 0, '有效贷款能覆盖替代底盘时仍拒售');
  d = fresh(); SA.S.addInv('track', 1, 1);
  d.vehicle.body[0][0] = SA.newCell('biped', 1); denied('track');
  d.vehicle.body[0][0] = SA.newCell('quad', 2);
  assert(SA.S.sellStock('track', 1) > 0, '车上不同底盘未计入');
  // 专属底盘身份精确售出，不能误取同材质普通底盘。
  const variant = SA.LEG_VARIANTS.find(x => x.id === 'quad');
  const unique = { ...SA.newCell('quad', variant.mt), unique: variant.key, look: variant.look };
  SA.S.addInv('quad', 1, variant.mt, unique);
  assert(SA.S.sellStock('quad', variant.mt, variant.key) > 0);
  return true;
}

/** 第三胜枚举合法空位，再走正式指针入口逐一安装，水罐课后续到热量即结束，旧档不再等待铲斗。 */
function cooling() {
  const { SA, doc, elements, context, frames, flushTimers } = workshopRuntime();
  const { reference } = require('./fixed-balance');
  const learned = new Set(), focused = [], callbacks = new Map();
  SA.Guide = { seen: id => learned.has(id), stepText: () => '', clear() {}, focusStep: (id, target, fallback, next) => { focused.push(id); callbacks.set(id, next); } };
  SA.Story = { mark: key => learned.add(key.replace(/^guide:/, '')) };
  context.matchMedia = media => ({ matches: media === '(pointer: fine)', addEventListener() {}, removeEventListener() {} });
  const originalCreate = doc.createElement;
  doc.createElement = tag => {
    const el = originalCreate(tag);
    el.replaceChildren = (...children) => { el.children.length = 0; el.append(...children); };
    el.querySelector = () => null;
    return el;
  };
  SA.Camp.crownWins = () => 3;
  const vehicle = reference(SA, 2, 0), legal = [];
  for (let r = 0; r < SA.K.ROWS; r++) for (let c = 0; c < SA.K.COLS; c++)
    if (SA.V.canPlace(vehicle, 'tank_s', r, c, SA.newCell('tank_s', 1)).ok) legal.push({ r, c });
  assert(legal.length > 1, '没有可验证的多个合法水罐位置');
  const landed = new Set();
  // 选过水罐也能临时改装铲斗。两种选择都用实际的蓝图指针落件。
  for (const { r, c, id = 'tank_s' } of [{ r: 9, c: 9, id: 'bucket' }, ...legal]) {
    const d = SA.S.d; d.vehicle = SA.V.clone(vehicle); d.opening = { phase: 'complete' };
    d.inv = {}; d.stockCells = []; SA.S.addInv('tank_s', 1, 1); SA.S.addInv('bucket', 1, 1);
    learned.clear(); focused.length = 0; SA.Editor.open();
    assert(!focused.length, '领到水罐时不应限制先选铲斗或甲片');
    const canvas = elements.filter(el => el.tagName === 'CANVAS' && el.dispatch && el._draws && el.width > 100).at(-1);
    const row = elements.filter(el => el['data-page-key'] === 'inventory:tank_s').at(-1);
    assert(row, '水罐库存未显示'); row.dispatch('click', { detail: 1 });
    assert(!focused.length, '尚未落件就锁住了选择或取消操作');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: canvas.width, bottom: canvas.height, width: canvas.width, height: canvas.height });
    const pending = [...frames]; frames.clear(); for (const [, frame] of pending) frame();
    const matrix = canvas._draws.find(draw => draw.image?.width >= canvas.width && draw.image.height === canvas.height).matrix;
    if (id === 'bucket') elements.findLast(el => el['data-page-key'] === 'inventory:bucket').dispatch('click', { detail: 1 });
    const f = SA.fp(id);
    const xy = { clientX: matrix[0] * (SA.SPR.PADX + (c + f.w / 2) * SA.K.CELL) + matrix[4],
      clientY: matrix[3] * (r + f.h / 2) * SA.K.CELL + matrix[5] };
    canvas.dispatch('pointerdown', xy); doc.dispatch('pointerup', xy); flushTimers();
    if (id === 'bucket') {
      assert.strictEqual(d.vehicle.body[r][c]?.id, 'bucket', '改选铲斗后仍强制装水罐');
      assert.strictEqual(SA.S.invCount('tank_s'), 1);
      assert(SA.V.stats(d.vehicle).canDeploy && !focused.length, '先装铲斗后未保持自由改装');
      continue;
    }
    assert.strictEqual(SA.S.invCount('tank_s'), 0, '合法位置不能安装水罐：' + r + ',' + c);
    SA.V.each(d.vehicle, (cell, r, c) => { if (cell.id === 'tank_s') landed.add(r + ',' + c); });
    assert.strictEqual(focused.at(-1), 'garage.tank_water');
    learned.add('garage.tank_water'); SA.Editor.open(); assert.strictEqual(focused.at(-1), 'garage.heat');
    // 同一车间确认热量就应结束，不必刷新，也不要求安装三胜赠送的铲斗。
    callbacks.get('garage.heat')();
    assert.strictEqual(SA.S.invCount('bucket'), 1, '教学结束改变铲斗实物');
    learned.add('garage.heat');
    const before = focused.length;
    SA.Editor.open();
    assert.strictEqual(focused.length, before, '已读热量的旧档仍被奖励教学拦住');
    assert(!focused.some(id => /bucket|melee/.test(id)), '仍触发铲斗或近战教学');
    // 旧档已看热量但水罐后来拆回库存，也必须保持自由车间。
    d.vehicle = SA.V.clone(vehicle); SA.S.addInv('tank_s', 1, 1);
    SA.Editor.open();
    assert.strictEqual(focused.length, before, '旧档拆下水罐后重新锁进教学');
  }
  assert.strictEqual(landed.size, legal.length, '自由安装仍吸附到参考位置');
  return { legal: legal.length, installedPositions: landed.size };
}

/** 走真实商店行和蓝图指针。只把付款停在确认前，模拟玩家在贷款窗口停留和取消。 */
function preview(desktop = false, overloaded = false) {
  const { SA, doc, elements, frames, flushTimers, context } = workshopRuntime(true);
  const create = doc.createElement;
  doc.createElement = tag => {
    const el = create(tag);
    el.querySelector = () => null;
    el.replaceChildren = (...children) => { el.children.length = 0; el.append(...children); };
    return el;
  };
  context.Node = { [Symbol.hasInstance]: value => !!value?.tagName };
  SA.Guide = { seen: () => true, clear() {}, stepText: () => '' };
  context.matchMedia = media => ({ matches: desktop && media === '(pointer: fine)', addEventListener() {}, removeEventListener() {} });
  SA.S.load();
  assert(SA.S.skipTutorial());
  const d = SA.S.d, v = d.vehicle, old = v.body[8][7];
  v.body[6][7] = SA.newCell('tank_tall', 1);
  assert(SA.V.stats(v).canDeploy);
  if (overloaded) {
    // 保留蓝图落点，仅用真实重装甲把原车置于超重状态。
    for (let r = 0; r < 4; r++) for (let c = 0; c < SA.K.COLS - 1; c += 2) v.body[r][c] = SA.newCell('armor', 6);
    assert(SA.V.stats(v).overloadKg > 0);
  }
  let payment;
  SA.UI.pay = data => { payment = data; };
  SA.Editor.open();
  const latest = key => elements.findLast(el => el['data-page-key'] === key);
  const toggle = elements.findLast(el => el.type === 'checkbox');
  toggle.checked = true; toggle.dispatch('change');
  // 车间会同时创建缩略图和主蓝图，必须选最大主画布，不能依赖创建顺序。
  const cv = elements.findLast(el => el.tagName === 'CANVAS' && el.className === 'px' && el._draws && el.height >= SA.K.ROWS * SA.K.CELL);
  cv.getBoundingClientRect = () => ({ left: 0, top: 0, right: cv.width, bottom: cv.height, width: cv.width, height: cv.height });
  const pending = [...frames]; frames.clear(); for (const [, fn] of pending) fn();
  const m = cv._draws.find(o => o.image?.width >= cv.width && o.image.height === cv.height).matrix;
  const place = (r, c) => {
    const xy = { clientX: m[0] * (SA.SPR.PADX + (c + 0.5) * SA.K.CELL) + m[4], clientY: m[3] * (r + 1) * SA.K.CELL + m[5] };
    cv.dispatch('pointerdown', xy); doc.dispatch('pointerup', xy); flushTimers();
  };
  const assets = () => JSON.stringify([v, d.inv, d.stockCells, d.money, d.debt]);
  const before = assets(), price = SA.buyPrice('boiler_s'), cash = d.money;
  latest('inventory:boiler_s').dispatch('click');
  place(8, 7);
  assert.strictEqual(assets(), before, '同款试装误拆真实锅炉');
  place(8, 6);
  assert(latest('fit:boiler_s') && !payment && assets() === before, '落件不能自动扣款或改写真实资产');
  const quote = elements.findLast(el => el.className === 'ed-trial-quote');
  assert(quote.children.length === 2 && quote.children.filter(el => el.tagName === 'BUTTON').length === 1, '落点报价包含价格与买下之外的选项');
  // 试装件和已有实物都能继续搬移，回到原位后不产生额外库存。
  const firstTop = quote.style.top;
  place(8, 6); place(6, 6);
  assert.notStrictEqual(elements.findLast(el => el.className === 'ed-trial-quote').style.top, firstTop, '试装件没有移动到新落点');
  place(6, 6); place(8, 6);
  place(6, 7); place(4, 7);
  assert(!v.body[6][7] && v.body[4][7]?.id === 'tank_tall', '试装期间已有实物无法移动');
  place(4, 7); place(6, 7);
  assert.strictEqual(assets(), before, '调整试装件或实物时复制、丢失了资产');
  // 已落下的试装件可拆、可撤销，任何一步都不能变出库存。
  place(8, 6); doc.dispatch('keydown', { key: 'Delete' });
  assert.strictEqual(SA.S.invCount('boiler_s'), 0);
  latest('editor:undo').dispatch('click');
  assert(latest('fit:boiler_s') && SA.S.invCount('boiler_s') === 0);
  // Esc 只结束当前选件，切分类也保留已经摆好的试装件。
  doc.dispatch('keydown', { key: 'Escape' });
  const tabs = elements.filter(el => el.className?.startsWith('ed-tab '));
  tabs.at(-1).dispatch('click');
  elements.findLast(el => el.title === SA.Config.text('editor_8cf2d1e66c01')).dispatch('click');
  latest('inventory:boiler_s').dispatch('click');
  place(6, 7);
  assert(latest('editor:buy-all') && assets() === before, '多件试装丢失或污染真实库存');
  let prompt, destination;
  SA.UI.dialog = (title, body, actions, cancel) => { prompt = { title, body, actions, cancel }; };
  SA.nav = page => { destination = page; };
  const deploy = () => elements.findLast(el => el.className === 'ed-lever').children[0].dispatch('click');
  deploy();
  assert.equal(prompt.cancel, SA.Config.text('editor_trial_back'));
  assert.equal(prompt.actions[0].label, SA.Config.text('editor_trial_buy', SA.UI.money(price * 2)));
  assert(!payment && !destination && assets() === before, '打开确认框不能立即付款或离场');
  // 返回车间后继续编辑，余额不足时转入原交易校验。
  d.money = 1;
  deploy();
  assert.equal(prompt.actions[0].label, SA.Config.text('editor_trial_finance', SA.UI.money(price * 2)));
  prompt.actions[0].onClick();
  assert(payment?.amount === price * 2 && !destination);
  d.money = cash;
  deploy();
  prompt.actions[1].onClick();
  assert(destination === 'arena' && assets() === before, '放弃试装不能把临时零件写进实车');
  destination = null;
  latest('editor:buy-all').dispatch('click');
  assert(payment?.amount === price * 2 && payment.beforePay() && assets() === before);
  // 拒绝借款不调用回调，刷新后整批试装及购买入口仍在。
  SA.Editor.refresh();
  assert(latest('editor:buy-all') && payment.beforePay() && assets() === before);
  const tank = v.body[6][7]; v.body[6][7] = SA.newCell('tank_tall', 2);
  assert.strictEqual(payment.beforePay(), false, '真实资产变化后旧交易仍有效');
  v.body[6][7] = tank;
  assert(payment.beforePay());
  deploy();
  prompt.actions[0].onClick();
  assert(payment.beforePay() && !destination);
  SA.S.payAmount(price * 2); payment.onPaid();
  assert.equal(destination, 'arena');
  assert(v.body[8][7].id === old.id && v.body[8][6].id === 'boiler_s' && v.body[6][7].id === 'boiler_s');
  assert.strictEqual(d.money, cash - price * 2);
  assert.strictEqual(SA.S.invCount('boiler_s'), 0);
  assert.strictEqual(SA.S.invCount('tank_tall'), 1);
  assert(!payment.beforePay(), '付款回调仍可重复购买同一清单');
  assert(!JSON.stringify(d).includes('workshopTrial'), '试装标记进入真实存档');
  if (overloaded) assert(SA.V.stats(v).overloadKg > 0 && !SA.V.stats(v).canDeploy, '购买误清除了超重限制');
  assert(latest('editor:undo').hidden, '付款后仍能撤销购买款');
  // 重开只恢复真实车辆，退出前的未付款试装不能被保存为实物。
  latest('inventory:boiler_s').dispatch('click'); place(6, 6);
  const paid = assets();
  SA.Editor.open();
  assert.strictEqual(assets(), paid);
  assert(!v.body[6][6], '未购买件在重开后成为实物');
  const draft = JSON.parse(JSON.stringify(d));
  const count = SA.S.invCount('boiler_s');
  draft.vehicle.body[6][6] = { ...SA.newCell('boiler_s', 1), workshopTrial: true };
  SA.S.withWorkshopDraft(draft, () => {
    assert(SA.S.removeVehicleCell('body', 6, 6).ok);
    assert.strictEqual(SA.S.invCount('boiler_s'), count, '拆卸试装件复制库存');
  });
  assert.throws(() => SA.S.withWorkshopDraft(draft, () => { throw Error('检查恢复'); }));
  assert.strictEqual(SA.S.d, d, '试装异常后没有恢复真实存档');
  return { price, count: 2, remaining: d.money, cancelKeepsTrials: true, draftRestored: true };
}

/** 复现寡妇战后拆掉两门小炮试装新炮。退回每一步都应保留实物、顺序和库存，不靠蓝图。 */
function undoLayout() {
  const { SA } = loadGame(), { S, V } = SA;
  S.load(); assert(S.skipTutorial());
  const d = S.d;
  d.vehicle = V.fromCells('试装', [
    [0, 5, 8, 'cannon_s', 1], [0, 6, 7, 'tank_tall', 1], [0, 6, 8, 'tank_s', 1], [0, 7, 8, 'cannon_s', 1],
    [0, 8, 7, 'boiler_s', 1], [0, 8, 8, 'plate', 1], [0, 8, 9, 'armor', 2], [0, 9, 8, 'helmet', 1], [0, 10, 7, 'track', 1],
  ]);
  d.inv = {}; d.stockCells = [];
  S.addInv('cannon', 1, 2); S.addInv('boiler', 1, 1);
  const v = d.vehicle, history = S.workshopHistory();
  v.body[5][8].mountOrder = 2; v.body[7][8].mountOrder = 1;
  const current = () => JSON.stringify([v, d.inv, d.stockCells, d.money]);
  const before = current();
  for (const r of [5, 7]) assert(history.edit(() => S.removeVehicleCell('body', r, 8)).ok);
  history.edit(() => S.installStock(v, 'cannon', 4, 7, 2, 'body', null, []));
  assert.strictEqual(V.stats(v).topSpeed, 0);
  assert.strictEqual(V.stats(v).power, 0.05);
  const stalled = current();
  history.edit(() => S.installStock(v, 'boiler', 8, 6, 1, 'body', { r: 8, c: 7, cell: v.body[8][7] }, []));
  assert(V.stats(v).canDeploy && V.stats(v).power === 1);
  history.edit(() => V.translate(v, 0));
  assert(history.undo() && current() === stalled, '无效操作多占一步或换锅炉未完整恢复');
  for (let i = 0; i < 3; i++) assert(history.undo());
  assert.strictEqual(current(), before);
  assert(!history.undo());
  // 报废件拆解会返款。撤销须收回同一笔钱，不能复制残值，也不能跨交易倒回钱包。
  v.body[5][8].hp = 0;
  const cash = d.money;
  history.edit(() => S.removeVehicleCell('body', 5, 8));
  assert(d.money > cash && history.undo());
  assert.strictEqual(d.money, cash);
  assert.strictEqual(v.body[5][8].hp, 0);
  history.edit(() => S.removeVehicleCell('body', 5, 8));
  S.payAmount(1);
  const paid = current();
  assert(!history.available() && !history.undo() && current() === paid, '付款后仍可回退旧的余额和库存');
  assert(history.edit(() => V.translate(v, 1)).ok && history.undo());
  assert.strictEqual(current(), paid);
  assert(!history.undo());
  // 主体与侧挂一起移动，撤销时保留专属件身份以及受损后的耐久。
  v.side[8][8] = SA.newCell('boss_lens', 4);
  v.side[8][8].hp -= 2;
  const mounted = current();
  assert(history.edit(() => V.translate(v, 1)).ok);
  assert(v.side[8][9]?.id === 'boss_lens');
  assert(history.undo() && current() === mounted);
  return true;
}

/** 码头首胜后连续更换底盘。换下的履带不能把玩家要接装的第二组四足挤走。 */
function chassisRows() {
  const { SA, doc, elements, frames, flushTimers } = workshopRuntime(true);
  SA.Guide = { seen: () => true, clear() {}, stepText: () => '' };
  SA.S.load(); assert(SA.S.skipTutorial());
  SA.S.addInv('track', 1, 3); SA.S.addInv('quad', 3, 3);
  SA.Editor.open();
  const v = SA.S.d.vehicle;
  const cv = elements.findLast(el => el.tagName === 'CANVAS' && el.className === 'px' && el._draws && el.height >= SA.K.ROWS * SA.K.CELL);
  cv.getBoundingClientRect = () => ({ left: 0, top: 0, right: cv.width, bottom: cv.height, width: cv.width, height: cv.height });
  const pending = [...frames]; frames.clear(); for (const [, fn] of pending) fn();
  const m = cv._draws.find(o => o.image?.width >= cv.width && o.image.height === cv.height).matrix;
  const tab = name => {
    const label = SA.Config.text('editor_cat_' + name);
    const button = elements.findLast(el => el.className?.startsWith('ed-tab ') && el.title?.startsWith(label + ' · '));
    const index = elements.length;
    button.dispatch('click');
    return elements.slice(index).filter(el => el['data-page-key']?.startsWith('inventory:'));
  };
  const drag = (row, center) => {
    const xy = { clientX: m[0] * (SA.SPR.PADX + center * SA.K.CELL) + m[4], clientY: m[3] * 11 * SA.K.CELL + m[5] };
    row.dispatch('pointerdown'); row.dispatch('pointermove', xy); doc.dispatch('pointerup', xy); flushTimers();
  };
  drag(tab('mobility')[0], 8);
  assert.strictEqual(v.body[10][7].mt, 3);
  drag(tab('mobility')[1], 8);
  assert.strictEqual(v.body[10][6].id, 'quad');
  tab('firepower');
  const back = tab('mobility');
  assert.strictEqual(back[1]['data-page-key'], 'inventory:quad@3', '退库的履带挤走了四足');
  assert(!back.some(el => el.className.split(' ').includes('sel')), '切到火力后还在放置隐藏的四足');
  drag(back[1], 12);
  assert.strictEqual(SA.V.countIds(v).quad, 2);
  assert.strictEqual(SA.S.invCount('quad', 3), 1);
  assert(SA.V.stats(v).canDeploy, '第二组四足没有与原底盘相连');
  elements.findLast(el => el['data-page-key'] === 'editor:undo').dispatch('click');
  assert.strictEqual(SA.V.countIds(v).quad, 1);
  assert.strictEqual(SA.S.invCount('quad', 3), 2);
  // 从库存重复拖到同一格只结束拖动，不能拆掉唯一的支撑件或多记一步。
  const assets = () => JSON.stringify([v, SA.S.d.inv, SA.S.d.stockCells, SA.S.d.money]);
  const before = assets();
  drag(tab('mobility')[1], 8);
  assert(assets() === before, '同款重复拖入拆掉了车上的四足');
  elements.findLast(el => el['data-page-key'] === 'editor:undo').dispatch('click');
  assert.strictEqual(v.body[10][7].mt, 3, '无效拖动多消耗了一次撤销');
  assert.strictEqual(SA.S.invCount('quad', 3), 3);
  // 用退回的黄铜履带接长，再把四足正对两段履带。居中和偏放应走同一套整组换装规则。
  const rowFor = key => tab('mobility').find(el => el['data-page-key'] === 'inventory:' + key);
  drag(rowFor('track'), 6);
  assert.strictEqual(SA.V.countIds(v).track, 2);
  const tracks = assets(), cash = SA.S.d.money;
  drag(rowFor('quad@3'), 7);
  assert.strictEqual(v.body[10][5]?.id, 'quad', '正对两段履带时无法换成四足');
  assert.strictEqual(SA.V.countIds(v).track || 0, 0);
  assert.strictEqual(SA.S.stockOptions('track', 1).length, 1);
  assert.strictEqual(SA.S.stockOptions('track', 3).length, 1);
  assert.strictEqual(SA.S.stockOptions('quad', 3).length, 2);
  assert.strictEqual(SA.S.d.money, cash);
  drag(rowFor('quad@3'), 11);
  assert.strictEqual(SA.V.countIds(v).quad, 2);
  const pair = assets();
  drag(rowFor('quad@3'), 9);
  assert.strictEqual(assets(), pair, '同型底盘跨两件时误拆原件');
  for (let i = 0; i < 2; i++) elements.findLast(el => el['data-page-key'] === 'editor:undo').dispatch('click');
  assert.strictEqual(assets(), tracks, '撤销整组换装没有恢复两种材料的履带');
  drag(rowFor('quad@3'), 9);
  assert.strictEqual(v.body[10][7]?.id, 'quad');
  assert.strictEqual(SA.S.stockOptions('track', 1).length, 1);
  assert.strictEqual(SA.S.stockOptions('track', 3).length, 1);
  elements.findLast(el => el['data-page-key'] === 'editor:undo').dispatch('click');
  assert.strictEqual(assets(), tracks, '偏放换装后撤销没有恢复原车');
  v.body[10][7].hp--;
  const hurt = assets();
  drag(rowFor('quad@3'), 7);
  assert.strictEqual(assets(), hurt, '整组换装绕过了受损件维修');
  v.body[10][7].hp++;
  v.body[10][9] = SA.newCell('plate', 1);
  const armored = assets();
  drag(rowFor('quad@3'), 8);
  assert.strictEqual(assets(), armored, '底盘连带覆盖了端部甲片');
  return true;
}

/** 同一张蓝图再次换装时，前后的甲片、同型火炮和旧改装均应留在原格。 */
function blueprintPositions() {
  const { SA } = loadGame();
  const { S, V } = SA;
  S.load(); assert(S.skipTutorial());
  const d = S.d;
  d.vehicle = V.fromCells('原位换装', [
    [0, 6, 6, 'plate', 1], [0, 6, 7, 'plate', 3], [0, 6, 8, 'plate', 2],
    [0, 7, 6, 'cannon_s', 1], [0, 7, 8, 'cannon_s', 2, 1],
  ]);
  const v = d.vehicle, cash = d.money;
  v.body[6][7].hp -= 3;
  const matches = V.layout(v);
  assert(S.Blueprints.applyPlan(S.Blueprints.plan(matches)));
  for (const { row, col } of matches.cells) assert.strictEqual(d.vehicle.body[row][col], v.body[row][col], '同图换装移动了原有实物');
  // 减少一块甲片时仍按旧规则选材料最好的两块。先保留原位，不能让第一格提前取走第二格的件。
  matches.cells = matches.cells.filter(({ row, col }) => row !== 6 || col !== 8);
  const plan = S.Blueprints.plan(matches);
  assert.equal(plan.cost, 0);
  assert(S.Blueprints.applyPlan(plan));
  assert.strictEqual(d.vehicle.body[6][7], v.body[6][7]);
  assert.strictEqual(d.vehicle.body[6][6], v.body[6][8]);
  assert.equal(d.money, cash);
  return true;
}

/** 热量换算与隐藏细节使用真实 UI，逐一模拟悬浮、焦点、键盘和触摸。 */
function performance() {
  const { SA, doc, context } = workshopRuntime();
  // 旧宿主只记录独立节点；此处需要真实父子关系来检查提示面板。
  context.Node = { [Symbol.hasInstance]: value => !!value?.tagName };
  const s = SA.V.stats(SA.S.d.vehicle);
  const meterText = node => node.children[0].children[2].textContent;
  const engine = { ...s, heatMax: 10144, overheat: 20 };
  const heat = SA.UI.heatMeter(engine, 125);
  assert.strictEqual(meterText(heat), '2 / 203 点');
  assert.strictEqual(meterText(SA.UI.heatMeter(engine, 10143)), '202 / 203 点');
  assert.strictEqual(meterText(SA.UI.heatMeter(engine, 10144)), '203 / 203 点');
  const popup = heat.children.at(-1);
  assert.strictEqual(popup.hidden, true, '热预测默认常驻');
  heat.dispatch('pointerenter', { pointerType: 'mouse' }); assert.strictEqual(popup.hidden, false);
  heat.dispatch('pointerleave', { pointerType: 'mouse' }); assert.strictEqual(popup.hidden, true);
  doc.activeElement = heat; heat.dispatch('focus'); assert.strictEqual(popup.hidden, false);
  heat.dispatch('keydown', { key: 'Escape' }); assert.strictEqual(popup.hidden, true);
  heat.dispatch('blur'); doc.activeElement = null;
  heat.dispatch('click', { pointerType: 'touch' }); assert.strictEqual(popup.hidden, false);
  heat.dispatch('click', { pointerType: 'touch' }); assert.strictEqual(popup.hidden, true);
  // 整张性能单使用可见文本保留单位，非像素性能表也应逐条提供条内读数。
  const demand = { ...s, demand: 30.1, supply: 30 };
  const stats = SA.UI.pxStats(demand, SA.S.d.vehicle, null, true);
  const power = stats.children.find(el => el.dataset?.stat === 'power');
  assert.equal(power.children[2].textContent, '40.9/40.8 匹', '动力轻微超额被取整隐藏');
  assert.equal(SA.Phys.fmtPower(120), '163.2 匹');
  // 平时以吨显示主条，查看详情时才列出四位小数的满水载重和余量。
  const full = { ...s, load: 7000, loadKg: 6883.3, water: 83.3, overloadKg: 0 };
  assert.equal(SA.UI.loadReading(full), '6.88/7 吨');
  const meter = SA.UI.loadTip(doc.createElement('div'), full);
  meter.dispatch('click', { pointerType: 'touch' });
  const values = meter.children.at(-1).children.map(line => line.children[0].textContent);
  assert(values.some(v => v.includes('6.88 吨 / 7 吨')) && values.some(v => v.includes('83.3 公斤')));
  assert(values.some(v => v.includes('116.7 公斤')));
  const over = SA.UI.loadTip(doc.createElement('div'), { ...full, loadKg: 7003.3, overloadKg: 3.3 });
  over.dispatch('focus');
  assert(over.children.at(-1).children[1].children[0].textContent.includes('3.3 公斤'));
  const bars = SA.UI.statBars(demand, SA.S.d.vehicle);
  const rows = bars.children.filter(el => el.className === 'bar-row');
  assert.equal(rows[0].children[1].children[0].children[0].textContent, '40.9/40.8 匹');
  assert(rows.length >= 7 && rows.every(row => row.children[1].children[0].className === 'bar-value'), '性能条未全部提供条内数值');
  const reload = SA.UI.reloadTip(doc.createElement('div'), { ...s, power: 0.5 }, SA.S.d.vehicle);
  reload.dispatch('focus');
  const details = reload.children.at(-1);
  assert.strictEqual(details.hidden, false);
  assert(details.children.some(el => el.children.some(child => String(child.textContent).includes('50'))), '提示未包含动力装填速率');
  assert(details.children.length > 1, '提示未列出受影响的武器');
  return true;
}

function run() { return { selling: selling(), cooling: cooling(), preview: preview(), desktopPreview: preview(true), overweightPreview: preview(false, true), undoLayout: undoLayout(), chassisRows: chassisRows(), blueprintPositions: blueprintPositions(), performance: performance() }; }
module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
