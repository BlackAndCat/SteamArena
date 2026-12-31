/* 第二场切炮教学输入回归：运行真实局部视图函数，不启动浏览器、不写存档。 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '../js/battle-view.js'), 'utf8');
// 任一边界消失时直接报告失效的测试入口，避免把剩余整个工厂当成局部函数执行。
function section(from, to) {
  const begin = source.indexOf(from);
  const end = source.indexOf(to, begin);
  assert(begin >= 0 && end > begin, '视图测试段不存在 ' + from + ' / ' + to);
  return source.slice(begin, end);
}
const inputFunctions = section('  function clearWeaponLesson()', '  // ---------- 流程 ----------') +
  section('  function toggleFireMode(', '  // Esc 暂停');
const context = vm.createContext({
  assert, W: 1280, H: 720, touchUI: false, BA: null,
  M: { cannon_s: { name: '小型火炮' } },
  SA: { current: 'battle', Config: { text: (...args) => args, get: () => ({ messages: { battle_key_mg_s: '车载机枪' } }) }, Story: { mark: () => context.marked++ } },
  marked: 0, tutGlow() {}, acceptBattleResult: () => false,
  document: { querySelector: () => ({ hidden: true }) },
  h: () => ({ remove() {} }), renderKeys() {},
  B: { opts: { mode: 'campaign', stageKey: '0,1' }, keys: {},
    p: { groups: ['mg_s', 'mortar_s', 'cannon_s'], sel: 'mg_s',
      weapons: [{ cell: { id: 'cannon_s' } }] } },
  hud: { weaponSlots: ['mg_s', 'mortar_s', 'cannon_s'],
    bars: { cannon_s: { closest: () => ({ classList: { add() {}, remove() {} } }) } }, stage: { append() {} } },
});
context.window = context;
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/input.js'), 'utf8'), context);
vm.runInContext(inputFunctions, context);
const key = (code, type = 'keydown', extra = {}) => context.onKey({
  code, type, target: {}, preventDefault() {}, stopPropagation() {}, ...extra,
});
// 修饰键、输入法及已消费的按键不能启动驾驶、投弹、泄压或跳过驶入。
// 松开时按物理来源卸载，修饰键本身的松键不能清掉另一只手的油门。
context.hud.vent = { click: () => assert.fail('组合键触发了泄压') };
context.hud.fireControls = { children: [] };
context.endIntro = () => assert.fail('组合键跳过了入场');
const blocked = [
  { ctrlKey: true }, { altKey: true }, { metaKey: true },
  { isComposing: true }, { keyCode: 229 }, { defaultPrevented: true },
  { target: { isContentEditable: true } },
  { target: { closest: selector => selector.includes('textarea') } },
];
for (const flags of blocked) {
  const options = { ...flags, preventDefault: () => assert.fail('游戏吞掉了原生快捷键') };
  context.B.intro = { mode: 'cine' };
  key('ArrowRight', 'keydown', options);
  context.B.intro = null;
  for (const code of ['KeyA', 'KeyD', 'ArrowDown', 'KeyW', 'Space', 'KeyQ', 'KeyE', 'KeyR', 'KeyG', 'Digit3']) {
    key(code, 'keydown', options);
    key(code, 'keyup', options);
  }
  assert(!Object.values(context.B.keys).some(Boolean));
  assert(!context.hud.switchRHeld && !context.B.fireMode);
  assert.equal(context.B.p.sel, 'mg_s');
}
key('KeyD');
key('ArrowRight', 'keydown', { ctrlKey: true });
key('ArrowRight', 'keyup', { ctrlKey: true });
assert(context.B.keys.right, '松开组合键不能抵消 D');
key('ArrowRight');
key('KeyD', 'keyup', { metaKey: true });
assert(context.B.keys.right, '同向键仍在按下');
key('ArrowRight', 'keyup', { altKey: true });
assert(!context.B.keys.right, '释放时修饰键不能卡住油门');
key('KeyA');
context.clearInput({ type: 'blur' });
key('ArrowLeft');
key('ArrowLeft', 'keyup');
assert(!context.B.keys.left, '失焦前的 A 不得在再次行驶后恢复');
key('KeyA', 'keydown', { shiftKey: true });
assert(context.B.keys.left, 'Shift 单独按住不应拦截驾驶');
context.driveInput('left', 'stick', true);
key('KeyA', 'keyup');
assert(context.B.keys.left, '真实摇杆仍在推，松开键盘不能停');
context.driveInput('left', 'stick', false);
assert(!context.B.keys.left, '摇杆和键盘都已释放');
context.trigger('pointer', true);
key('Space');
key('Space', 'keyup', { ctrlKey: true });
assert(context.B.keys.fire && !context.B.keys.tap, '指针仍按住时不能送出扳机松开');
context.trigger('pointer', false);
assert(!context.B.keys.fire && context.B.keys.tap, '最后一个来源释放才记点射');
context.clearInput({ type: 'blur' });
key('Space');
key('Space', 'keyup', { isComposing: true });
assert(!context.B.keys.fire && !context.B.keys.space);
context.clearInput({ type: 'blur' });
delete context.hud.vent;
delete context.endIntro;
// 快捷键与按钮共享模式切换。切换不会打断驾驶，也不应把旧扳机传到下一帧。
context.B.keys = { right: true, fire: true, tap: true };
key('KeyF');
assert.equal(context.B.fireMode, 'auto');
assert(context.B.keys.right && !context.B.keys.fire && !context.B.keys.tap);
key('KeyG');
assert.equal(context.B.fireMode, 'all');
key('KeyX');
assert.equal(context.B.fireMode, 'hold');
key('KeyX');
assert.equal(context.B.fireMode, null);
context.beginWeaponLesson();
assert.strictEqual(context.hud.switchIndex, 2, '目标必须按实际小型火炮组号定位');
for (const code of ['Digit3', 'Space', 'Enter', 'KeyQ', 'KeyA']) key(code);
assert(context.hud.switchLesson, '其他按键跳过教学');
assert.strictEqual(context.B.p.sel, 'mg_s');
context.selectWeapon('cannon_s');
assert(context.hud.switchLesson, '桌面误点跳过 R 教学');
key('KeyR', 'keydown', { repeat: true });
assert(context.hud.switchLesson, '长按重复事件跳过教学');
key('KeyR', 'keyup');
context.hud.switchRHeld = true;
key('KeyR');
assert(context.hud.switchLesson, '跨过教学起点的按住事件跳过教学');
key('KeyR', 'keyup');
context.trigger('pointer', true);
key('KeyR');
assert(!context.hud.switchLesson, '新按 R 没有完成教学');
assert.strictEqual(context.B.p.sel, 'cannon_s');
assert.strictEqual(context.marked, 1);
context.trigger('pointer', true);
assert(!context.B.keys.fire, '教学前按住的扳机穿透到新炮');
context.trigger('pointer', false);
context.trigger('pointer', true);
assert(context.B.keys.fire, '松开后重新按下不能开火');
context.clearInput({ type: 'blur' });
key('Space', 'keydown', { repeat: true });
assert(!context.B.keys.fire, '切窗后系统长按重复不能开炮');
key('Space');
assert(context.B.keys.fire, '切窗时遗失的松键不能吞掉教学后第一发');
key('Space', 'keyup');
context.clearInput({ type: 'blur' });
context.B.p.weapons.push({ cell: { id: 'mg_s' } }, { cell: { id: 'mortar_s' }, blocked: true });
key('KeyR');
assert.strictEqual(context.B.p.sel, 'mg_s', '切窗后新按 R 应继续轮换');
key('KeyR', 'keyup');
key('KeyR');
assert.strictEqual(context.B.p.sel, 'cannon_s', 'R 应跳过被挡住的武器');
key('KeyR', 'keyup');
key('Digit1');
assert.strictEqual(context.B.p.sel, 'mg_s', '教学结束后保留数字键直达选组');
context.touchUI = true;
context.beginWeaponLesson();
context.selectWeapon('mortar_s');
assert(context.hud.switchLesson, '触屏误点其他武器跳过教学');
context.trigger('pointer', true);
context.selectWeapon('cannon_s');
assert(!context.hud.switchLesson, '触屏点击目标炮没有解除教学');
context.trigger('pointer', true);
assert(!context.B.keys.fire, '切组时未松手的旧触点穿透了教学');
context.clearInput({ type: 'sa-shell-rotate' });
context.trigger('pointer', true);
assert(context.B.keys.fire, '转屏丢失旧触点后，新的触点必须立即接管');
context.trigger('pointer', false);
context.clearInput({ type: 'blur' });
context.B.opts.stageKey = '0,2';
context.beginWeaponLesson();
assert(!context.hud.switchLesson, '教学影响其他关卡');
// 第一组整组丢失后，第二、三组仍然响应原编号。失去同型最早装入的一门炮，
// 即使可用组按剩余安装时间重新排序，数字键和 R 的循环顺序也不应跳位。
const player = context.B.p;
player.groups = ['cannon_s', 'mortar_s'];
player.weapons = [{ cell: { id: 'cannon_s' } }, { cell: { id: 'mortar_s' } }];
player.sel = 'mortar_s';
key('Digit1');
assert.equal(player.sel, 'mortar_s', '已毁的 1 号键误切到存活组');
key('Digit3');
assert.equal(player.sel, 'cannon_s', '整组损毁后数字键 3 失效');
key('Numpad2');
assert.equal(player.sel, 'mortar_s', '小键盘没有保留开场编号');
player.groups.push('mg_s');
player.weapons.push({ cell: { id: 'mg_s' } });
key('KeyR');
assert.equal(player.sel, 'cannon_s', 'R 没有沿开场显示顺序轮换');
key('KeyR', 'keyup');
player.weapons[1].blocked = true;
key('Digit2');
assert.equal(player.sel, 'cannon_s', '数字键误选被完全遮挡的组');
// 首场的精简仪表与常规仪表共用失炮判断。触摸摇杆没有桌面键帽，不能改写摇杆的子节点。
const tags = new Set();
const probe = vm.createContext({
  B: { keys: {}, e: {}, p: { armed: true, cold: [], weapons: [], supply: 1, speed: 1 } },
  hud: { dash: {}, simple: true, move: {}, root: { classList: {
    toggle: (k, on) => { if (on) tags.add(k); else tags.delete(k); },
  } } },
  touchUI: true, isRoute: () => false, renderKeys() {},
  api: { availablePower: p => p.supply, canDrive: p => p.speed > 0, canMelee: p => p.melee,
    canLayMines: p => p.mine, helpless: p => !p.mine && !p.melee,
    clockScores: () => ({ p: .3, e: .6 }), clockLead: scores => scores.p < scores.e ? 'e' : 'p' },
});
vm.runInContext(section('  function updDash()', '  const keyOf ='), probe);
const drive = patch => { Object.assign(probe.B.p, patch); probe.updDash(); return probe.hud.lossLead; };
assert.equal(drive({}), 'e');
assert(tags.has('drive-only') && tags.has('stranded') && !probe.hud.immobile);
assert.equal(drive({ speed: 0 }), 'e');
assert(probe.hud.immobile && !tags.has('drive-only'));
assert.equal(drive({ speed: 1, mine: true }), '');
assert(tags.has('mine-only') && !tags.has('stranded'));
assert.equal(drive({ mine: false, melee: true }), '');
assert(tags.has('ram-only'));
assert.equal(drive({ melee: false, weapons: [{ blocked: false }], supply: 0, cold: [{}] }), '', '锅炉暂熄不能当成永久失炮');
assert.equal(drive({ supply: 1, cold: [], hold: true }), '', '暂时停火不改写仪表');
assert.equal(drive({ hold: false, weapons: [{ blocked: true }] }), 'e');
for (const key of ['opening', 'ending', 'trial', 'watching', 'surrender', 'championship']) {
  probe.B[key] = true;
  assert.equal(drive({}), '', key + ' 不该覆盖当前操作');
  delete probe.B[key];
}
probe.B.surrender = 'refused';
assert.equal(drive({}), 'e', '拒绝白旗后应能继续判断局面');
// 第二场在仪表首次更新之前就可能显示教学。首次渲染和炮组重建后，目标炮位都要保持黄色外框。
const rendered = [], classList = { toggle() {} };
// 炮位标记使用正式车辆模块的朝向和防卫规则，避免给测试宿主另造一套默认值。
context.SA.V = require('./game-runtime').loadGame().SA.V;
const keys = vm.createContext({
  h: (tag, attrs, ...children) => ({ tag, attrs, children, style: {}, classList }),
  B: { p: { groups: ['mg_s', 'cannon_s'], weapons: [{ cell: { id: 'mg_s' } }, { cell: { id: 'cannon_s' } }] } },
  hud: { weaponSlots: ['mg_s', 'cannon_s'], switchLesson: {}, switchIndex: 1, switchTo: 'cannon_s', keys: { classList, append: el => rendered.push(el) } },
  SA: context.SA, M: { mg_s: { name: '车载机枪全名' }, cannon_s: context.M.cannon_s }, T: {}, keyOf: i => i + 1, cantFire: () => false,
  touchUI: false, groupReload: () => 1, weaponGroup: w => w.group || w.cell.id,
  groupHas: (p, group, id) => p.weapons.some(w => (w.group || w.cell.id) === group && w.cell.id === id),
});
// 与正式开场一样保存每组代表炮。整组销毁后仍须显示开场名称、方向和槽位。
const rememberSlots = () => { keys.hud.slotGuns = new Map(keys.B.p.weapons.map(w => [keys.weaponGroup(w), w])); };
rememberSlots();
vm.runInContext(section('  const pointsLabel =', '  function showScores(') +
  section('  function renderKeys()', '  function clearWeaponLesson()'), keys);
for (const update of [{}, { lossLead: '', immobile: false }]) {
  Object.assign(keys.hud, update);
  rendered.length = 0;
  keys.renderKeys();
  assert(!rendered[0].attrs.class.includes('tut-glow'));
  assert(rendered[1].attrs.class.includes('tut-glow'));
  assert.equal(rendered[1].children[0].children[0], 'R');
}
// 检查实际按钮及键帽，触屏不能把损毁键当成空位隐藏。同一组少一门也要刷新数量。
keys.hud.switchLesson = null;
keys.B.p.weapons.push({ cell: { id: 'mg_s' } });
for (const touch of [false, true]) for (const n of [2, 1, 0]) {
  const p = keys.B.p;
  p.groups = n ? ['mg_s', 'cannon_s'] : ['cannon_s'];
  p.weapons = p.weapons.filter(w => w.cell.id !== 'mg_s').concat(Array.from({ length: n }, () => ({ cell: { id: 'mg_s' } })));
  keys.touchUI = touch;
  rendered.length = 0;
  keys.renderKeys();
  assert.equal(rendered.length, touch ? keys.hud.weaponSlots.length : 10);
  assert.equal(rendered[0].tag, 'button');
  assert.equal(rendered[0].children[1].children[0], '车载机枪');
  assert(rendered[0].attrs.title.includes('车载机枪全名'));
  assert.equal(rendered[1].children[1].children[0], '小型火炮');
  assert.equal(!!rendered[0].attrs.disabled, !n);
  assert.equal(!!rendered[0].children[2], n > 1);
  // 触屏保留实际炮位、数量和损毁状态，只收起键盘序号。桌面原编号不随损毁改变。
  if (touch) assert(!rendered[0].children[0] && !rendered[1].children[0]);
  else assert.equal(rendered[1].children[0].children[0], 2);
  if (!n) assert(rendered[0].attrs.class.includes('lost') && !rendered[0].attrs.class.includes('empty'));
}
// 自由车体按开战组数保留每个触屏入口，数字键区固定十位。末组也需要实际的装填读数。
const many = ['cannon', 'cannon_m', 'mortar', 'mortar_s', 'mg', 'mg2', 'cannon_s', 'rocket_rack', 'harpoon', 'flamer', 'mg_s', 'water_cannon'];
keys.hud.weaponSlots = keys.B.p.groups = many;
keys.B.p.weapons = many.map(id => ({ cell: { id } }));
rememberSlots();
for (const id of many) keys.M[id] ||= { name: id };
for (const touch of [false, true]) {
  keys.touchUI = touch;
  keys.hud.keySig = null;
  rendered.length = 0;
  keys.renderKeys();
  assert.equal(rendered.length, touch ? many.length : 10);
  if (touch) {
    assert.equal(rendered.at(-1).children[1].children[0], keys.M.water_cannon.name);
    assert.equal(keys.hud.bars.water_cannon[0].style.width, '100%');
    assert.equal(rendered.at(-1).attrs['aria-label'], keys.M.water_cannon.name + ' ×1');
    // 同一末组从被挡到损毁时，保留组号和原有状态说明，不能只剩名称。
    keys.B.p.weapons.at(-1).blocked = true;
    rendered.length = 0;
    keys.renderKeys();
    assert(rendered.at(-1).attrs['aria-label'].includes('battle_view_blocked'));
    keys.B.p.weapons.pop();
    rendered.length = 0;
    keys.renderKeys();
    assert.deepEqual(rendered.at(-1).attrs['aria-label'], ['battle_slot_lost', 12, keys.M.water_cannon.name]);
  }
}
// 正式比赛亮分期间才可从计时鼓查分。时间到锁定的读数和开场倒计时不拦截战场输入。
const clockAttrs = new Map();
const scoring = vm.createContext({
  SA: context.SA, B: {}, hud: { where: '泥地', place: {}, homeScore: {}, awayScore: {},
    clock: { classList, setAttribute: (k, v) => clockAttrs.set(k, v),
      hasAttribute: k => clockAttrs.has(k), removeAttribute: k => clockAttrs.delete(k) } },
});
vm.runInContext(section('  const pointsLabel =', '  function updDash()'), scoring);
scoring.showScores(null, '');
assert(scoring.hud.clock.disabled && !clockAttrs.size);
const points = { p: .256, e: .631 };
scoring.showScores(points, 'e');
assert(!scoring.hud.clock.disabled && clockAttrs.has('aria-label'));
assert.equal(scoring.hud.homeScore.textContent, '25.6');
assert.equal(scoring.hud.awayScore.textContent, '63.1');
scoring.B.timeout = points;
scoring.showScores(points, 'e');
assert(scoring.hud.clock.disabled);
// 同一格的侧挂、主体必须按实物识别。瞄准一掠而过不亮牌，显示战斗副本的实际耐久上限。
const tag = { hidden: true, classList: { toggle: (k, on) => { tag[k] = on; } }, style: { setProperty() {} } };
const cannon = { id: 'cannon_s', hp: 14.1, max: 53 }, mount = { id: 'loader', hp: 21, max: 21 };
const focus = vm.createContext({
  B: { p: {}, e: { v: { body: [[cannon]], side: [[mount]] } }, cam: { w: 1280, x: 0 } },
  hud: { partTag: tag, partName: {}, partHp: {} }, C: 24, cellX: () => 870, frontEdge: () => 760,
  M: { ...context.M, loader: { name: '装弹机' } }, SA: { uniqueRule: () => null, V: { maxHp: c => c.max } },
});
vm.runInContext(section('  function showPart(', '  function drawLobShadow('), focus);
const hover = (t, layer, flag) => {
  focus.B.t = t;
  focus.showPart(layer && { car: focus.B.e, layer, r: 0, c: 0 }, flag);
  return tag.hidden ? '' : focus.hud.partName.textContent + ' ' + focus.hud.partHp.textContent;
};
assert.equal(hover(1, 'body'), '');
assert.equal(hover(1.1, 'side'), '');
assert.equal(hover(1.36, 'side'), '装弹机 21/21');
// 悬停已显示真实名称与耐久。准星只画齿轮，不能把装弹机等侧挂件统称为侧炮。
const captions = [];
const sight = vm.createContext({
  reticleGroup: [],
  B: { p: { sel: 'mg2', focus: 0, weapons: [{ key: 'a', cell: { id: 'mg2' }, m: { reload: 0.2 } }],
    anim: { feedOf: () => 0, flashOf: () => 0 } } },
  weaponGroup: w => w.group || w.cell.id,
  SA: context.SA, P: {}, g: { fillText: text => captions.push(text) },
  cantFire: () => false, reloadFrac: () => null, gearReticle() {},
});
vm.runInContext(section('  function reticle(', '  // 黄铜齿轮准星'), sight);
sight.reticle(10, 20, { layer: 'side', r: 0, c: 0 });
assert.deepEqual(captions, [], '侧挂目标旁仍重复绘制类别文字');
assert.equal(hover(1.4, 'body'), '');
// 弹道中心先穿过另一件时，不报出部件顺序。后面的实扣测试仍验证真实命中。
focus.B.previewInfo = { hit: { layer: 'side', r: 0, c: 0 }, reach: true };
assert.equal(hover(1.7, 'body'), '小型火炮 14/53');
focus.B.p.sel = 'cannon_s';
focus.B.aim = [1, 1];
focus.targetAt = () => ({ layer: 'body', r: 0, c: 0 });
focus.SA.Config = context.SA.Config;
vm.runInContext(section('  function noteOf()', '  const pointsLabel ='), focus);
assert.equal(focus.noteOf()[1], '', '不在开火前预告先打中哪件');
// 不用附加概率或文字复述扇面和可见掩体。实际射程限制仍可由仪表读取。
for (const preview of [{ chance: 0 }, { cover: 'crate' }, { cover: 'hill' }]) {
  focus.B.previewInfo = { ...preview, reach: true };
  assert.equal(focus.noteOf()[1], '', '瞄准时不代玩家解释弹道');
}
focus.B.previewInfo = { reach: false };
assert.equal(focus.noteOf()[0], 'warn');
// 瞄准车体也只计算一条中心轨迹。散布交给扇区，固定七管不得因棱镜收稳而合并成精确落点。
const preview = vm.createContext({
  assert, fanPool: { used: 0 },
  B: { t: 1, aim: [100, 100], p: { sel: 'test' }, e: {} },
  weaponGroup: w => w.group || w.cell.id,
  SA: { SPR: { useCtx() {}, line() { preview.cross++; } } }, g: { fillRect() {} }, P: { water: [] },
  barrel: () => 0, aimAngle: () => ({ a: 0, reach: true }), spreadDeg: () => preview.spread,
  fanTrace(ctx) { assert(ctx.center); preview.predictions++; return { pts: [[0, 0]] }; },
  drawFan() { preview.fans++; },
});
vm.runInContext(section('  function drawPreview(', '  function cornerMark('), preview);
for (const [proj, spread, fan, fans, cross] of [['shell', 6, 0, 1, 0], ['shell', 0, 0, 0, 0], ['bullet', 0, 11, 1, 0], ['water', 3, 0, 0, 0], ['water', 0, 0, 0, 0]]) {
  Object.assign(preview, { spread, predictions: 0, fans: 0, cross: 0 });
  preview.B.p.weapons = [{ cell: { id: 'test' }, m: { proj, fan } }];
  preview.drawPreview({ layer: 'body', r: 0, c: 0 });
  assert.deepStrictEqual([preview.predictions, preview.fans, preview.cross], [1, fans, cross]);
}
focus.B.previewInfo = null;
cannon.hp = 0.1;
assert.equal(hover(1.8, 'body'), '小型火炮 1/53');
assert.equal(hover(1.9, null), '');
Object.assign(focus.hud, { brokenPart: mount, brokenCar: focus.B.e, brokenAt: 2 });
assert.equal(hover(2.4, null, { phase: 'raising', elapsed: 0.1 }), '装弹机 0/21');
assert(tag.broken);
// 升白旗时战斗停表，击毁牌仍按演出时间收回。拒降后也不再重现。
assert.equal(hover(2.4, null, { phase: 'raising', elapsed: 0.6 }), '');
assert.equal(hover(2.4, null), '');
Object.assign(focus.hud, { brokenPart: mount, brokenCar: focus.B.e, brokenAt: 2.5 });
assert.equal(hover(2.5, null, { phase: 'asked' }), '');
Object.assign(focus.hud, { brokenPart: mount, brokenCar: focus.B.e, brokenAt: 2 });
assert.equal(hover(3.1, null), '');
// 鼠标指向车后部，真实扣血在车头。命中叉只能在受击格上，不能跟着准星飘走。
// 镜像绘制以车体局部坐标为准，连击保留最近一串的起点；侧挂和主体分账。
const plates = [], strokes = [];
Object.assign(focus, { feel: { tail: 0 }, PADX: 12, alive: c => c.hp > 0,
  g: { save() {}, restore() {}, fillRect(...rect) { plates.push(rect); } } });
focus.SA.fp = () => ({ w: 1, h: 1 });
focus.isP = car => car === focus.B.p;
vm.runInContext(section('  function eventCar(', '  function battleFx(') +
  section('  function drawHitParts(', '  function drawVehicle('), focus);
focus.hitCross = (hit, x, y) => strokes.push([hit.hp, x, y]);
focus.B.aim = [1010, 480];
const hit = { layer: 'body', r: 0, c: 0, damage: 3, p: false, attackerP: true, broken: false };
for (const bad of [{ p: true }, { attackerP: false }, { armor: 'bounce' }, { damage: 0 }]) focus.markHit({ ...hit, ...bad });
assert(!focus.hud.hits);
cannon.hp = 40;
focus.markHit(hit);
assert(!focus.feel.mark, '准星位置不应伪造命中');
focus.drawHitParts(5, 7, focus.B.e);
assert.deepStrictEqual(strokes, [[40, 19, 5]]);
assert(plates[1][2] > plates[2][2]);
focus.B.t += 0.2;
cannon.hp -= 3; mount.hp -= 2;
focus.markHit(hit);
focus.markHit({ ...hit, layer: 'side', damage: 2 });
assert.equal(focus.hud.hits.get(cannon).loss, 6);
assert.equal(focus.hud.hits.get(mount).loss, 2);
assert.equal(focus.hud.hits.size, 2);
// 车体显示各自所受的伤害，准星读数仍然只跟随玩家所选的部件。
focus.hud.hovered = mount; focus.hud.hoverAt = 3;
assert.equal(hover(3.32, 'side'), '装弹机 19/21');
hover(3.35, 'body');
assert.equal(hover(3.6, 'body'), '小型火炮 37/53');
mount.hp = 0;
focus.drawHitParts(5, 7, focus.B.e);
assert(!focus.hud.hits.has(mount), '支撑脱落后不能再画余量');
focus.B.t += 0.8;
focus.drawHitParts(5, 7, focus.B.e);
assert.equal(focus.hud.hits.size, 0);
// 我方铲斗在承受反震时只在己方车身显示剩余耐久，不能在敌车或准星上画第二次。
const bucket = { id: 'bucket', hp: 182, max: 215 };
focus.SA.isRam = id => id === 'bucket';
focus.B.p.v = { body: [[bucket]] };
plates.length = strokes.length = 0;
focus.markHit({ ...hit, p: true, id: 'bucket', attackerP: null, source: 'recoil' });
focus.drawHitParts(5, 7, focus.B.e);
assert.equal(plates.length, 0);
focus.drawHitParts(5, 7, focus.B.p);
assert.equal(plates.length, 3);
assert.equal(strokes.length, 0);
focus.hud.hits.clear();
focus.hud.partTag = null;
focus.markHit(hit);
assert(focus.feel.mark, '原试驾和教学镜头保留准星节奏');
// 高温时泄压只提示尚能用的那一次。记录实际绘制坐标，防止转到屏幕边缘时遮挡瞄点或跑出画布。
let cueX, cueY, labels = [];
const heat = vm.createContext({
  B: { p: { heat: 96, heatMax: 100 }, e: {}, cam: { x: 0, z: 1 } },
  hud: { vent: { disabled: false }, ventHint: {}, heatUnit: 1 }, T: { HEAT_ALERT: .75 },
  H: 720, DPX: 1, touchUI: false, toScreen: (x, y) => [x, y], frontEdge: () => 800,
  clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
  g: { save() {}, restore() {}, fillRect() {}, fillText: str => labels.push(str),
    setTransform(a, b, c, d, x, y) { cueX = x; cueY = y; } },
});
vm.runInContext(section('  function drawHeatWarning(', '  function reloadFrac('), heat);
heat.drawHeatWarning(910, 390);
assert.deepStrictEqual(labels, ['Q']);
assert(cueX < 800 && cueX > 740 && cueY === 390, '热表挡住了车头的炮');
labels = [];
heat.B.p.vented = true;
heat.drawHeatWarning(2, 719);
assert(cueX > 35 && cueY < 708 && !labels.length, '边缘的温度计越界或泄压后仍催按 Q');
heat.B.p.vented = false;
heat.touchUI = true;
heat.hud.ventHint = null;
heat.hud.heatUnit = 3;
heat.drawHeatWarning(930, 5);
assert(cueX <= 750 && cueY >= 39 && !labels.length, '触屏提示与拇指重叠或出现键帽');
console.log(JSON.stringify({ dynamicGroup: true, freshR: true, heldFireBlocked: true, touchTarget: true, otherStage: true, inspectedPart: true, heatCue: true }));
