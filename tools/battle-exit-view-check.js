/* 正式退场与齿轮门回归：独立 VM 与假时钟，不启动浏览器、不写用户存档。 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./game-runtime');
const source = name => fs.readFileSync(path.join(__dirname, '../js', name), 'utf8');

// 用真实规则副本锁定胜利，确认默认留场停表、自动完成且只结算一次。
const { SA, context } = loadGame();
let resultCount = 0, viewTicks = 0, result;
SA.BattleView = { create: () => ({
  tick() { viewTicks++; }, emit() {}, teardown() {}, draw() {}, hudTick() {}, gameSpeed: () => 1,
  presentResult(data) { resultCount++; result = data; },
}) };
vm.runInContext(source('battle.js'), context);
SA.S.reset();
SA.go = () => {};
const stage = SA.Camp.stage(0, 0), debug = SA.Battle.debug;
const battle = debug.startSeeded({ mode: 'campaign', enemyVehicle: stage.vehicle, terrain: stage.terrain }, 841);
battle.e.dead = true;
debug.step(1 / 60);
const stopped = battle.resultTime;
assert(battle.ending > 5, '胜利留场没有完整开始');
debug.step(4);
assert(!battle.done && !resultCount, '战报抢在完整留场前出现');
assert(viewTicks > 150, '留场没有持续更新画面反应');
debug.step(2);
assert(battle.done && resultCount === 1, '留场后没有自动且仅一次生成结果');
assert.strictEqual(result.time, stopped, '战报把退场算入实战用时');
debug.step(2);
assert.strictEqual(resultCount, 1);
const skipped = debug.startSeeded({ mode: 'campaign', enemyVehicle: stage.vehicle, terrain: stage.terrain }, 842);
assert.strictEqual(SA.Battle.skipResult(), false, '交战中不能跳过判定');
skipped.e.dead = true;
debug.step(1 / 60);
const skippedTime = skipped.resultTime;
assert(SA.Battle.skipResult(), '定局后不能主动快进');
assert(skipped.done && resultCount === 2);
assert.strictEqual(result.time, skippedTime, '快进改变战报用时');
assert.strictEqual(SA.Battle.skipResult(), false, '快进重复生成战报');

// 真实视图工厂只调用退场接口。画布与事件宿主为最小替身，逐帧推进真实门动画。
const listeners = new Map(), frames = [], canvases = [], timers = [];
const drawing = new Proxy({}, { get: (obj, key) => obj[key] || (() => {}) });
const windowStub = {
  innerWidth: 1280, innerHeight: 720,
  addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
  removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
};
const documentStub = {
  createElement() {
    const canvas = { style: {}, setAttribute() {}, getContext: () => drawing, remove() { this.removed = true; } };
    canvases.push(canvas); return canvas;
  },
  body: { append() {} },
};
let reports = 0;
const viewSA = { K: SA.K, SPR: { PADX: 0 }, PAL: SA.PAL, Config: SA.Config, MODULES: SA.MODULES, UI: { afterBattle() { reports++; } }, RELEASE: true };
windowStub.SA = viewSA;
const viewContext = vm.createContext({ window: windowStub, SA: viewSA, document: documentStub, requestAnimationFrame: fn => frames.push(fn), setTimeout: fn => timers.push(fn) });
vm.runInContext(source('battle-view.js'), viewContext);
const view = viewSA.BattleView.create({ constants: SA.Battle.constants });
const beforeDoor = canvases.length;
view.presentResult({ win: true });
view.presentResult({ win: true });
assert.strictEqual(canvases.length - beforeDoor, 1, '重复调用生成了重复门与结算');
const advance = ms => { const frame = frames.shift(); assert(frame, '门动画意外中断'); frame(ms); };
const input = (type, fields = {}) => {
  const e = { type, ...fields, prevented: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() {} };
  for (const fn of listeners.get(type) || []) fn(e);
  return e.prevented;
};
advance(0); advance(1300);
assert.strictEqual(reports, 0, '门未合拢就创建战报');
assert(input('keydown', { code: 'Space' }), '合门时键盘输入穿透');
assert(input('pointerdown', { pointerId: 4 }), '合门时指针输入穿透');
advance(1351);
assert.strictEqual(reports, 1, '完全闭合时没有创建战报');
advance(1675); advance(3200);
assert(canvases[beforeDoor].removed, '开门后遮罩没有移除');
assert(input('keydown', { code: 'Space', repeat: true }), '门打开后长按按键穿透到战报');
assert(input('keyup', { code: 'Space' }), '旧按键松开穿透');
assert(input('pointerup', { pointerId: 4 }), '旧指针抬起穿透');
assert(input('click'), '旧指针抬起后合成的点击穿透');
for (const timer of timers) timer();
assert(!input('keydown', { code: 'Enter' }), '松手后新操作仍被拦截');
assert.strictEqual(reports, 1, '战报生成重复');
assert([...listeners.values()].every(set => set.size === 0), '动画结束后残留全局事件监听');
// 连续新点击可越过两段门动画，但同一按压与合成点击不能穿透到战报。
view.presentResult({ win: true });
advance(4000);
assert(input('pointerdown', { pointerId: 8, button: 0 }));
advance(4016);
assert.strictEqual(reports, 2, '点击快进合门没有生成一次战报');
assert(input('pointerup', { pointerId: 8, button: 0 }));
assert(input('click'));
assert(input('pointerdown', { pointerId: 8, button: 0 }));
advance(4032);
assert(canvases.at(-1).removed, '第二次新点击没有快进开门');
assert(input('pointerup', { pointerId: 8, button: 0 }));
assert(input('click'), '快进开门的点击穿透战报');
for (const timer of timers) timer();
assert.strictEqual(reports, 2);
assert([...listeners.values()].every(set => set.size === 0));
// 切窗可能吃掉抬键或指针释放。动画期间还要拦住新输入，结束后不可再扣住相同的键或指针。
for (const late of [false, true]) {
  view.presentResult({ win: false });
  advance(5000);
  assert(input('keydown', { code: 'KeyZ' }));
  assert(input('pointerdown', { pointerId: 12, button: 2 }));
  if (!late) {
    input('blur');
    assert(input('keydown', { code: 'KeyX' }), '失焦没有结束动画，门内输入仍要被拦住');
    assert(input('keyup', { code: 'KeyX' }));
  }
  advance(8200);
  if (late) input('blur');
  assert(canvases.at(-1).removed);
  assert([...listeners.values()].every(set => set.size === 0), '失焦漏掉释放后仍残留全局捕获监听');
  assert(!input('keydown', { code: 'KeyZ' }), '切回后第一次新按键不得丢失');
  assert(!input('pointerdown', { pointerId: 12, button: 0 }), '切回后第一次点击不得丢失');
}
assert.strictEqual(reports, 4);
console.log(JSON.stringify({ victoryHold: true, stoppedTime: result.time, singleResult: resultCount, doorReports: reports, inputReleased: true }));
