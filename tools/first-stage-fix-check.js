/* 首关奖励与实战开火回归：真实存档规则在独立 VM 中运行，不写用户存档。 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./evolve');
const source = name => fs.readFileSync(path.join(__dirname, '../js', name), 'utf8');

function run() {
  const { SA, context } = loadGame(), memory = new Map();
  context.localStorage = { getItem: key => memory.get(key) || null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
  SA.S.reset();
  assert.deepStrictEqual(Object.keys(SA.S.d.inv), [], '新档仍预置了装甲或机炮');
  const first = SA.Camp.stage(0, 0);
  assert.strictEqual(first.rewardItems?.[0]?.id, 'tank_s');
  assert.strictEqual(first.rewardItems[0].mt, 1);
  assert.strictEqual(first.unlock.note, undefined, '仍在提示新档未获得的机枪和装甲');
  const result = SA.Camp.win();
  assert(result.lines.some(line => /小水罐/.test(line)));
  assert.strictEqual(SA.S.d.inv.tank_s, 1, '首胜未实发一只小水罐');
  SA.S.save(); SA.S.load(); SA.Camp.backfill(); SA.Camp.backfill();
  assert.strictEqual(SA.S.d.inv.tank_s, 1, '刷新后重复发首关奖励');

  // 重打是友谊赛结算，不会调用 Camp.win() 发固定奖励。
  const beforeReplay = SA.S.d.inv.tank_s;
  SA.S.settleBattle({ mode: 'campaign', replay: true, win: true, opts: { stageKey: '0,0' }, enemyName: first.name });
  assert.strictEqual(SA.S.d.inv.tank_s, beforeReplay);

  const starterIds = SA.V.countIds(SA.S.starterVehicle());
  for (const id of ['helmet', 'track', 'boiler_s', 'mg_s']) assert(starterIds[id] > 0, `初始车缺少 ${id}`);
  // 真实画面层进入第一关，确认普通开战动画结束后能直接射击。
  const frames = [], canvases = [], keys = {}, makeElement = context.document.createElement;
  context.document.createElement = tag => {
    const el = makeElement(tag);
    el.clientWidth = 1296; el.offsetHeight = 140;
    el.listeners = {};
    el.addEventListener = (type, fn) => { el.listeners[type] = fn; };
    if (tag === 'canvas') canvases.push(el);
    return el;
  };
  context.requestAnimationFrame = fn => { frames.push(fn); };
  context.addEventListener = (type, fn) => { (keys[type] ||= []).push(fn); };
  // 本检查只验证战斗逻辑；场景与特效绘制都用空实现保留真实画面层调用路径。
  SA.Scenes = { pick: () => ({}), back() {}, fxBack() {}, floor() {}, barriers() {}, front() {}, fxFront() {} };
  SA.PX = { init() {}, ui: { btn: () => context.document.createElement('button') } };
  SA.Story = { emblem: () => ({ cv: context.document.createElement('canvas'), muzzles: [] }), tutorial: () => null };
  SA.go = page => { SA.current = page; };
  vm.runInContext(source('battle-view.js'), context, { filename: 'js/battle-view.js' });
  vm.runInContext(source('battle.js'), context, { filename: 'js/battle.js' });
  SA.S.reset();
  SA.S.arenaEntries('camp').find(e => e.next).start();
  const battle = SA.Battle.debug.B;
  battle.hudT = 100;
  assert.strictEqual(battle.opts.stageKey, '0,0');
  assert.notStrictEqual(battle.intro?.mode, 'tutor');
  const canvas = canvases.find(c => c.listeners.pointermove);
  assert(canvas.width > 0 && canvas.height > 0, '首关画布未完成实际尺寸适配');
  let now = 0;
  const nextFrame = () => { const frame = frames.shift(); assert(frame, '战斗动画帧中断'); frame(now += 50); };
  for (let i = 0; i < 110 && battle.intro; i++) nextFrame();
  assert.strictEqual(battle.intro, null, '开战动画未结束');
  const timeBefore = battle.t;
  nextFrame();
  assert(battle.t > timeBefore && !battle.done, '开场后战斗未推进');
  // 从真实画布鼠标事件瞄准，再用已绑定的 Space 键输入开火。
  let enemyCell;
  SA.V.each(battle.e.v, (cell, r, c) => { if (!enemyCell && cell.hp > 0) enemyCell = { r, c }; });
  assert(enemyCell, '第一关敌车没有可瞄准部件');
  const [ex, ey] = SA.Battle.debug.cellCenter('e', enemyCell.r, enemyCell.c);
  canvas.listeners.pointermove({ clientX: (ex - battle.cam.x) * battle.cam.z / 1280 * 1000, clientY: (ey - battle.cam.y) * battle.cam.z / 720 * 600 });
  for (const onKey of keys.keydown || []) onKey({ type: 'keydown', code: 'Space', preventDefault() {} });
  const shotsBefore = battle.p.events.fire;
  for (let i = 0; i < 160 && battle.p.events.fire === shotsBefore && !battle.done; i++) nextFrame();
  assert(battle.p.events.fire > shotsBefore, '第一关恢复后按开火键没有发射弹丸');
  // 车间「?」打开操作一览（SA.UI.controls，2026-10-10 UI 精简替换了原来三条帮助）：车间 6 行、战斗 7 行，文字以正式 UI 配置为准。
  const editor = source('editor.js'), uiJs = source('ui.js');
  assert(/class: 'ed-help'[^\n]*SA\.UI\.controls\(\)/.test(editor), '车间「?」没有打开操作一览');
  assert(/rows\('controls_g', 6\)/.test(uiJs) && /rows\('controls_b', 7\)/.test(uiJs), '操作一览行数不对');
  const ui = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/ui.json'), 'utf8')).messages;
  const helpLines = [...Array.from({ length: 6 }, (_, i) => `controls_g${i + 1}`), ...Array.from({ length: 7 }, (_, i) => `controls_b${i + 1}`)].map(key => {
    assert(typeof ui[`${key}_k`] === 'string' && typeof ui[`${key}_v`] === 'string', `操作一览缺少 ${key}`);
    return `${ui[`${key}_k`]} ${ui[`${key}_v`]}`;
  }).join('\n');
  assert(/左键/.test(helpLines) && /右键/.test(helpLines) && /按住左键稳住准星/.test(helpLines));
  return { firstReward: beforeReplay, firstStageFired: true, helpItems: 13 };
}

if (require.main === module) console.log(JSON.stringify(run()));
module.exports = { run };
