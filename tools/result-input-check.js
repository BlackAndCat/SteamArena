/* 白旗与留场操作回归。运行正式视图函数，隔离时钟、画布和输入，不写用户存档。 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../js/battle-view.js'), 'utf8');
const section = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
let now = 0, accepts = 0, skips = 0, refusals = 0;
const nodes = [];
const h = (tag, props, ...children) => {
  const node = { tag, props, children, remove() {} };
  nodes.push(node); return node;
};
const context = vm.createContext({
  W: 1280, H: 720, touchUI: false, h,
  performance: { now: () => now },
  SA: { current: 'battle', Config: { text: key => key } },
  B: { opts: { mode: 'campaign', stageKey: '0,0' }, keys: {}, surrender: 'asked', p: { groups: [], weapons: [] } },
  hud: { dash: { append() {} }, stage: { append() {} } }, feel: {},
  api: { skipSurrenderAnimation() {}, acceptSurrender() { accepts++; return true; },
    refuseSurrender() { refusals++; return true; }, skipResult() { skips++; return true; } },
  PXI: () => ({ btn: () => h('button', {}) }), isRoute: () => false,
  document: { querySelector: () => ({ hidden: true }) },
  clearWeaponLesson() {}, renderKeys() {}, endIntro() {}, ambushSkip() {},
});
context.window = context;
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/input.js'), 'utf8'), context);
vm.runInContext(section('  function acceptBattleResult()', '  function hitCross(') +
  section('  function trigger(', '  // Esc 暂停'), context);
const key = (code, extra = {}) => context.onKey({ code, type: 'keydown', target: {}, preventDefault() {}, stopPropagation() {}, ...extra });
for (const code of ['KeyA', 'KeyD', 'KeyQ', 'KeyR', 'Escape', 'Digit1']) key(code);
assert.equal(accepts, 0, '无关按键接受了投降');
key('Space', { repeat: true });
key('Enter', { ctrlKey: true });
key('Space', { shiftKey: true });
assert.equal(accepts, 0, '长按或组合键接受了投降');
key('Enter'); key('Space');
assert.equal(accepts, 2, '回车或空格没有接受投降');
context.trigger('pointer', true);
assert.equal(accepts, 2, '鼠标扳机误接投降');
assert.equal(refusals, 1, '鼠标重新开火不能拒绝投降');
context.updateSurrenderAction();
assert.deepEqual(nodes.filter(node => node.tag === 'kbd').map(node => node.props['data-key']), ['Enter', 'Space']);
assert(!JSON.stringify(nodes).includes('battle_accept_any'), '仍展示任意键说明');
// 拒绝白旗后继续炮战，不能再让空格抢走扳机。计时器复原，原按钮与回车仍可接受。
context.B.surrender = 'refused';
context.updateSurrenderAction();
assert(context.hud.accept && !context.hud.acceptHint);
context.trigger('pointer', false);
key('Space');
assert.equal(accepts, 2, '拒绝后按空格不应误收白旗');
assert(context.B.keys.fire, '空格没有恢复射击');
key('Enter');
assert.equal(accepts, 3);
context.B.ending = 5.5;
const click = () => context.skipResultClick({ button: 0, preventDefault() {} });
assert(click()); assert.equal(skips, 0, '第一次收尾点击误跳退场');
now = 600; click(); assert.equal(skips, 0, '间隔过长的点击误跳退场');
now = 780; click(); assert.equal(skips, 1, '快速连续点击不能快进退场');
context.B.ending = null; click(); assert.equal(skips, 1, '交战中点击调用结算');

// 复用现有跳下与奔跑轨迹，分别读取前三场的实际车手。座舱已毁时走白旗残骸锚点。
const pilots = [], positions = [], expressions = [], cries = [];
// 从正式关卡车查造型，不能把车号和车体名不同的老汤姆画成随机路人。
const game = require('./game-runtime').loadGame();
game.SA.S.load();
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/coal.js'), 'utf8'), game.context);
for (const [i, id] of ['timmy', 'timmy', 'tom'].entries()) {
  const stage = game.SA.Camp.stage(0, i);
  assert.equal(game.SA.Coal.pilotOf(stage.vehicle).id, id, '教程车手和作者指定不符');
}
Object.assign(context, {
  g: { save() {}, restore() {}, fillRect() {}, translate(x, y) { positions.push([x, y]); }, rotate() {}, scale() {},
    measureText: () => ({ width: 75 }), fillText: text => cries.push(text), drawImage(frame) { expressions.push(frame.expr); } },
  clamp: (n, a, b) => Math.max(a, Math.min(b, n)), groundAt: () => 720,
  modCenter: () => [700, 570],
});
context.SA.V = { each: (v, fn) => { if (v.seat) fn({ id: 'cockpit', hp: 1 }, 0, 0, 'body'); } };
context.SA.isCockpit = id => id === 'cockpit';
context.SA.Coal = { pilotOf: v => v.pilot, draw: (pilot, pose) => { pilots.push(pilot); return pose; } };
// 正式退场按车组挑选台词，测试池只放一条通用项，避免随机抽取干扰显示时长断言。
context.SA.Config.get = name => name === 'ui' ? { messages: { battle_escape_c21: 'battle_escape_c21' } } : null;
vm.runInContext(section('  const ESCAPE_CAT_BY_KEY =', '  function drawWhiteFlag('), context);
for (let i = 0; i < 3; i++) {
  context.B.opts.stageKey = '0,' + i;
  context.B.e = { v: { pilot: 'pilot-' + i, seat: i > 0 } };
  context.B.cam = { x: 0, z: 1 };
  context.feel = {};
  const sur = { side: 'e', anchor: { x: 650, y: 590 } };
  assert(context.opponentLeaving(sur), '前两场车手仍未离车');
  now = 0; context.drawOpponentExit(sur);
  now = 1200; context.drawOpponentExit(sur);
  assert.deepEqual(expressions.slice(-2), ['panic', 'sad'], '跳下时应睁大眼睛，落地奔跑时已变成悲伤');
  assert.equal(pilots.length, (i + 1) * 3, '重复生成离车人物或姿态');
  assert.notDeepEqual(positions.at(-1), positions.at(-2), '离车人物没有移动');
  assert(pilots.slice(-3).every(pilot => pilot === 'pilot-' + i), '车手身份错误');
}
context.B.opts.stageKey = '0,3';
context.feel = {};
assert(!context.opponentLeaving({ side: 'e' }), '单人举旗仍只在前三场离车');
assert(!context.opponentLeaving({ side: 'p' }));
assert.equal(cries.length, 0, '普通举旗不应惊呼');
context.feel = {};
context.hud.heatUnit = 1;
context.B.cam.y = 0;
const enemy = context.B.e;
enemy.dead = true; enemy.cockpits = 0;
assert(!context.opponentLeaving(null), '驾驶舱失去支撑脱落不算爆舱');
enemy.exitSeat = [810, 480]; enemy.cockpits = 1;
assert(!context.opponentLeaving(null), '另一座驾驶舱尚存');
enemy.cockpits = 0; enemy.v.seat = false;
assert(context.opponentLeaving(null));
now = 0; context.drawOpponentExit(null);
assert.deepEqual(positions.at(-2), [810, 480], '应从最后被打爆的座舱跳出');
now = 800; context.drawOpponentExit(null);
assert.equal(context.feel.opponentExit.run.pose, 'duck');
now = 1850; context.drawOpponentExit(null);
assert.deepEqual(cries, ['battle_escape_c21', 'battle_escape_c21'], '同一次惊呼保持到奔跑，随后收起');

// 序战快进复用正式的输入分流，检查字幕空档、长按重复、略过的声音与末句放行。
let ended = 0;
context.endIntro = () => { ended++; context.B.intro = null; };
context.reelStep = intro => { intro.t = intro.clock; };
vm.runInContext(section('  function advanceIntro()', '  function endIntro()'), context);
const intro = context.B.intro = { mode: 'cine', t: 0, shook: {}, reel: {
  captions: [[2, 4, '甲'], [6, 8, '乙'], [9, 11, '丙']], cues: [[1, 'entry'], [2, 'host-left'], [5, 'queen'], [6, 'host-right']],
} };
context.advanceIntro();
assert.equal(intro.t, 2);
assert(intro.shook.entry && !intro.shook['host-left']);
key('Space', { repeat: true });
assert.equal(intro.t, 2);
key('Enter');
assert.equal(intro.t, 6);
assert(intro.shook.queen && !intro.shook['host-right']);
intro.t = 8.5;
context.advanceIntro();
assert.equal(intro.t, 9);
assert.equal(ended, 0);
context.advanceIntro();
assert.equal(ended, 1);
context.B.intro = { mode: 'cine' };
context.advanceIntro();
assert.equal(ended, 2, '普通比赛仍应保留一键略过入场');
// 普通入场的短点仅跳片，持续握住扳机才接管。按下和松开走与画布相同的分流。
context.B.keys = {};
context.B.surrender = null;
const pressIn = (intro = { mode: 'cine' }) => {
  context.B.intro = intro;
  if (!context.skipEntryPointer({ button: 0 })) context.trigger('pointer', true);
};
pressIn();
context.entryHoldStep(0.08);
context.trigger('pointer', false);
context.entryHoldStep(0.4);
assert(!context.B.keys.fire && !context.B.keys.tap, '跳过入场的轻点误射');
pressIn();
context.entryHoldStep(0.1);
assert(!context.B.keys.fire);
context.entryHoldStep(0.2);
assert(context.B.keys.fire && context.B.keys.pointer, '普通入场已结束，仍按住的扳机失效');
context.trigger('pointer', false);
assert(context.B.keys.tap && !context.B.keys.fire, '主动松开应照常结算');
context.clearInput();
for (const action of ['cancel', 'blur', 'lesson', 'film']) {
  context.hud.switchLesson = action === 'lesson';
  pressIn(action === 'film' ? { ...intro, t: 12 } : undefined);
  if (action === 'cancel') context.trigger('pointer', false, true);
  if (action === 'blur') context.clearInput({ type: 'blur' });
  context.hud.switchLesson = false;
  context.entryHoldStep(0.5);
  assert(!context.B.keys.fire && !context.B.keys.tap, action + ' 后不能补开炮');
}
console.log(JSON.stringify({ confirmKeys: true, keycaps: true, freshDoubleClick: true, firstThreePilots: true, missingCockpit: true }));
