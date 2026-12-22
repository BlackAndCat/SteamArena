/* 第二场切炮教学输入回归：运行真实局部视图函数，不启动浏览器、不写存档。 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '../js/battle-view.js'), 'utf8');
const section = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
const inputFunctions = section('  function clearWeaponLesson()', '  // ---------- 流程 ----------') +
  section('  function trigger(', '  // Esc 暂停');
const context = vm.createContext({
  assert, W: 1280, H: 720, touchUI: false, BA: null,
  M: { cannon_s: { name: '小型火炮' } },
  SA: { current: 'battle', Config: { text: (...args) => args }, Story: { mark: () => context.marked++ } },
  marked: 0, tutGlow() {}, acceptBattleResult: () => false,
  document: { querySelector: () => ({ hidden: true }) },
  h: () => ({ remove() {} }), renderKeys() {},
  B: { opts: { mode: 'campaign', stageKey: '0,1' }, keys: {},
    p: { groups: ['mg_s', 'mortar_s', 'cannon_s'], sel: 'mg_s',
      weapons: [{ cell: { id: 'cannon_s' } }] } },
  hud: { bars: { cannon_s: { closest: () => ({ classList: { add() {}, remove() {} } }) } }, stage: { append() {} } },
});
vm.runInContext(inputFunctions, context);
const key = (code, type = 'keydown', extra = {}) => context.onKey({
  code, type, target: {}, preventDefault() {}, stopPropagation() {}, ...extra,
});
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
context.selectWeapon('cannon_s');
assert(!context.hud.switchLesson, '触屏点击目标炮没有解除教学');
context.B.opts.stageKey = '0,2';
context.beginWeaponLesson();
assert(!context.hud.switchLesson, '教学影响其他关卡');
console.log(JSON.stringify({ dynamicGroup: true, freshR: true, heldFireBlocked: true, touchTarget: true, otherStage: true }));
