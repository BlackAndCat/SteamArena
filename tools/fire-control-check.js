// 用正式战斗循环验证扳机、驾驶员分组和全车停火，不向浏览器写存档。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadGame } = require('./game-runtime');
const { SA } = loadGame();
SA.S.load();
SA.go = () => {};
const queen = SA.Camp.stage(5, 5).vehicle;
function duel(vehicle) {
  return SA.Battle.debug.startSeeded({ mode: 'friendly', sandboxVehicle: vehicle, enemyVehicle: queen, openingAim: 30 }, 131);
}

// 战役首关仍由玩家亲自扣扳机，序章教学不能被默认模式跳过。
SA.S.d.vehicle = SA.S.starterVehicle();
const opening = SA.Battle.debug.startSeeded({ mode: 'campaign', stageKey: '0,0', enemyVehicle: SA.Camp.stage(0, 0).vehicle }, 117);
opening.aimScreen = [890, 460];
opening.keys.fire = true;
SA.Battle.debug.step(0.5);
assert(opening.p.events.fire > 0, '战役第一关无法手动开火');

// 新局默认手动。没有鼠标坐标也能自动瞄准，取消后不可把松手当成补射。
const first = duel(SA.Camp.stage(0, 0).vehicle);
SA.Battle.debug.step(0.5);
assert.equal(first.p.events.fire, 0);
first.fireMode = 'auto';
SA.Battle.debug.step(4);
assert(first.p.events.fire > 0, '自动开火应在无人按扳机时射击');
const shots = first.p.events.fire;
first.fireMode = null;
SA.Battle.debug.step(2);
assert.equal(first.p.events.fire, shots);

// 蓄压途中停火不能继续击发。解除停火后延续原进度，不必重新扣扳机。
const siege = SA.V.create('蓄压测试');
for (const c of [4, 6, 8, 10]) assert(SA.V.place(siege, 'track', 10, c).ok);
assert(SA.V.place(siege, 'boiler', 8, 4).ok);
assert(SA.V.place(siege, 'helmet', 7, 4).ok);
assert(SA.V.place(siege, 'siege_cannon', 8, 9).ok);
const charging = duel(siege);
charging.aimScreen = [850, 450];
charging.keys.tap = true;
SA.Battle.debug.step(0.2);
const barrel = charging.p.weapons[0].cell;
const elapsed = barrel.prime.elapsed;
charging.fireMode = 'hold';
SA.Battle.debug.step(1);
assert.equal(barrel.prime.elapsed, elapsed);
assert.equal(charging.p.events.fire, 0);
charging.fireMode = null;
SA.Battle.debug.step(1);
assert.equal(charging.p.events.fire, 1);

// 副驾驶和新按下的手动扳机都遵守停火，装填照常进行。
const multi = duel(queen);
multi.fireMode = 'hold';
multi.keys.fire = multi.keys.tap = true;
multi.aimScreen = [850, 450];
const gun = multi.p.weapons[0];
multi.p.timers[gun.key] = 0.3;
SA.Battle.debug.step(3);
assert.equal(multi.p.events.fire, 0);
assert.equal(multi.p.timers[gun.key], 0);
multi.keys.fire = false;
multi.fireMode = 'all';
multi.p.drivers = 1;
SA.Battle.debug.step(10);
assert(new Set(multi.p.weapons.filter(w => multi.p.reloadTotals[w.key]).map(w => w.cell.id)).size > 1,
  '单驾驶员全自动应在装填期间切换可用组');

// 用隔离的最小 DOM 加载正式画面脚本，检验简化教学和实战按键与可见按钮保持一致。
function checkViewControls() {
  const game = loadGame(), viewSA = game.SA, context = game.context, doc = context.document;
  const create = doc.createElement, listeners = new Map(), nodeType = function Node() {};
  context.Node = nodeType;
  const screen = Object.setPrototypeOf(create('div'), nodeType.prototype);
  Object.defineProperty(screen, 'innerHTML', { set() { screen.children = []; }, get() { return ''; } });
  doc.body = Object.setPrototypeOf(doc.body, nodeType.prototype);
  doc.documentElement = Object.setPrototypeOf(doc.documentElement, nodeType.prototype);
  doc.documentElement.style.setProperty = () => {};
  doc.querySelector = selector => selector === '#screen' ? screen
    : selector === '#modal' ? { hidden: true } : Object.setPrototypeOf(create('div'), nodeType.prototype);
  doc.createElement = tag => {
    const element = Object.setPrototypeOf(create(tag), nodeType.prototype);
    element.style.setProperty = () => {};
    return element;
  };
  context.addEventListener = (type, listener) => {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(listener);
  };
  context.removeEventListener = (type, listener) => listeners.get(type)?.delete(listener);
  context.matchMedia = query => ({ matches: query === '(pointer: fine)' });
  context.window.matchMedia = context.matchMedia;
  context.window.innerWidth = 1200;
  context.window.innerHeight = 800;
  context.requestAnimationFrame = () => 0;
  context.cancelAnimationFrame = () => {};
  context.ResizeObserver = class { observe() {} disconnect() {} };
  context.SA.BattleView = {};
  for (const file of ['ui-skins.js', 'ui-px.js', 'scenes.js', 'stage-scenes.js', 'turn-view.js', 'battle-depth.js', 'battle-view.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file), 'utf8'), context, { filename: file });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/battle.js'), 'utf8'), context, { filename: 'battle.js' });
  viewSA.S.reset();
  viewSA.go = page => { viewSA.current = page; };
  const findControls = root => {
    if (root?.className?.split(/\s+/).includes('dash-fire-modes')) return root;
    for (const child of root?.children || []) { const found = findControls(child); if (found) return found; }
    return null;
  };
  const press = code => {
    const event = { type: 'keydown', code, repeat: false, altKey: false, ctrlKey: false, metaKey: false,
      shiftKey: false, target: {}, preventDefault() {}, stopPropagation() {} };
    for (const listener of [...(listeners.get('keydown') || [])]) listener(event);
  };
  viewSA.S.d.vehicle = viewSA.S.starterVehicle();
  viewSA.Battle.start({ mode: 'campaign', stageKey: '0,0', storyKey: '0,0', enemyVehicle: viewSA.Camp.stage(0, 0).vehicle });
  const lesson = viewSA.Battle.debug.B;
  lesson.intro = null; // 以教学场景已驶入、正等待玩家按住机枪的状态检查快捷键。
  assert(lesson.gunLesson, '首关没有进入按住机枪教学');
  assert.equal(findControls(screen), null, '简化教学中出现了自动火控按钮');
  press('KeyF'); press('KeyG'); press('KeyX');
  assert.equal(lesson.fireMode, undefined, '首关隐藏火控按钮时仍能用 F/G/X 切换模式');

  viewSA.Battle.start({ mode: 'friendly', sandboxVehicle: viewSA.S.d.vehicle, enemyVehicle: viewSA.Camp.stage(0, 0).vehicle });
  const practice = viewSA.Battle.debug.B;
  practice.intro = null;
  const controls = findControls(screen);
  assert(controls && controls.children.length === 3, '实战没有显示三种火控按钮');
  for (const [code, expected] of [['KeyF', 'auto'], ['KeyG', 'all'], ['KeyX', 'hold']]) {
    press(code);
    assert.equal(practice.fireMode, expected, `${code} 没有启用 ${expected}`);
  }
  return { lessonControlsHidden: true, lessonHotkeysBlocked: true, battleControlsVisible: true, battleHotkeysWork: true };
}
console.log(JSON.stringify({ fireControl: '自动开火、全自动轮换、全车停火与恢复通过', view: checkViewControls() }));
