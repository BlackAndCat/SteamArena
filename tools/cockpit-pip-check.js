/* 驾驶舱禁售、双人舱装配后直接出战的专项回归检查。 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./game-runtime');

/** 模拟商店已开、所有模块列入作者白名单且材料已解锁，验证驾驶舱仍不能购买。 */
function cockpitPurchaseCheck() {
  const { SA } = loadGame();
  SA.S.reset();
  const cockpitIds = Object.keys(SA.MODULES).filter(id => SA.isCockpit(id));
  assert.deepStrictEqual(cockpitIds.slice().sort(), ['cockpit', 'cockpit_pair', 'helmet', 'mech_helm']);   // mech_helm：机甲头盔（2026-10-05，用户授权 Opus 新增）
  SA.Camp.has = () => true;
  SA.Camp.shopMods = () => new Set(Object.keys(SA.MODULES));
  SA.S.d.money = 100000;
  for (let mt = 1; mt <= SA.MAT_MAX; mt++) {
    SA.Camp.maxMat = () => mt;
    for (const id of cockpitIds) {
      const before = JSON.stringify({ money: SA.S.d.money, inv: SA.S.d.inv, stockCells: SA.S.d.stockCells });
      assert.strictEqual(SA.S.buyable(id), false, `${id} 在材料 ${mt} 下仍可售`);
      assert.strictEqual(SA.S.buy(id), false, `${id} 在材料 ${mt} 下购买成功`);
      assert.strictEqual(JSON.stringify({ money: SA.S.d.money, inv: SA.S.d.inv, stockCells: SA.S.d.stockCells }), before,
        `${id} 购买失败后改变了金钱或库存`);
    }
  }
  assert.strictEqual(SA.S.buyable('armor'), true, '普通装甲被误禁售');
  const armorBefore = SA.S.invCount('armor'), moneyBefore = SA.S.d.money;
  assert.strictEqual(SA.S.buy('armor'), true, '普通装甲不能购买');
  assert.strictEqual(SA.S.invCount('armor'), armorBefore + 1);
  assert.strictEqual(SA.S.d.money, moneyBefore - SA.buyPrice('armor'));

  // 蓝图缺件时也必须沿用商店可售规则；已有库存则仍可完成组装。
  const target = SA.V.clone(SA.S.d.vehicle);
  target.body[7][9] = SA.newCell('cockpit_pair');
  const blueprint = SA.V.layout(target);
  const shortPlan = SA.S.Blueprints.plan(blueprint);
  assert(shortPlan.blocked.length, '蓝图缺少双人舱却未阻止自动补买');
  const beforeApply = JSON.stringify({ money: SA.S.d.money, inv: SA.S.d.inv, vehicle: SA.S.d.vehicle });
  assert.strictEqual(SA.S.Blueprints.applyPlan(shortPlan), false, '被拒绝的蓝图仍完成组装');
  assert.strictEqual(JSON.stringify({ money: SA.S.d.money, inv: SA.S.d.inv, vehicle: SA.S.d.vehicle }), beforeApply);
  SA.S.addInv('cockpit_pair', 1, 1);
  const stockedPlan = SA.S.Blueprints.plan(blueprint);
  assert.strictEqual(stockedPlan.blocked.length, 0, '库存中的双人舱被误禁用');
  assert.strictEqual(SA.S.Blueprints.applyPlan(stockedPlan), true, '库存中的双人舱无法通过蓝图组装');
  assert.strictEqual(SA.V.countIds(SA.S.d.vehicle).cockpit_pair, 1);
  assert.strictEqual(SA.S.invCount('cockpit_pair'), 0);
  const directly = loadGame().SA;
  directly.S.reset();
  directly.S.addInv('cockpit_pair', 1, 1);
  directly.S.d.vehicle.body[9][8] = null;
  directly.S.installStock(directly.S.d.vehicle, 'cockpit_pair', 7, 9, 1, 'body', null, [], null);
  assert.strictEqual(directly.V.countIds(directly.S.d.vehicle).cockpit_pair, 1, '库存双人舱不能直接安装');
  assert.strictEqual(directly.S.invCount('cockpit_pair'), 0, '直接安装没有消耗库存');
  return { cockpitIds, materials: SA.MAT_MAX, ordinaryPurchase: true, stockedBlueprint: true, stockedInstall: true };
}

/** 在规则 VM 中加载真实剧情和导航入口，只替换画面渲染以记录路由与对话完成回调。 */
function storyHarness(storage = new Map()) {
  const { SA, context } = loadGame();
  context.localStorage = {
    getItem: key => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  };
  context.queueMicrotask = queueMicrotask;
  context.document.body.dataset = {};
  context.document.querySelector = () => ({ hidden: true, addEventListener() {} });
  context.console = { ...console, info() {} };
  const loads = {}, calls = { home: 0, arena: 0, talks: [], begin: 0 };
  context.addEventListener = (name, callback) => { loads[name] = callback; };
  SA.S.load();
  SA.Camp.has = () => true;
  SA.Text = { init() {} };
  SA.PX = { init() {}, ui: { tipHide() {} } };
  SA.UI.topbar = () => {};
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/title.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/story.js'), 'utf8'), context);
  SA.Home = { open() { calls.home++; SA.go('home'); } };
  SA.Arena = { open() { calls.arena++; SA.go('arena'); } };
  SA.Editor = { open() { SA.go('garage'); } };
  SA.Story.talk = (rows, options) => { calls.talks.push({ rows, options }); };
  SA.Story.title = callback => { calls.start = callback; };
  SA.Story.begin = () => { calls.begin++; };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8'), context);
  return { SA, storage, calls, loads };
}

/** 装配双人舱、进出院子及读档均不触发对白或强制改道。 */
function pipStoryCheck() {
  const storage = new Map(), { SA, calls } = storyHarness(storage);
  SA.S.addInv('cockpit_pair', 1, 1);
  SA.nav('arena');
  assert.strictEqual(calls.arena, 1);
  SA.S.d.vehicle.body[7][9] = SA.newCell('cockpit_pair');
  SA.S.save();
  SA.nav('arena');
  assert.strictEqual(calls.arena, 2, '装双人舱后不能直接出战');
  assert.strictEqual(calls.home, 0, '装双人舱后被强制送回院子');
  SA.nav('home');
  assert.strictEqual(SA.current, 'garage', '旧院子入口应返回车间');
  assert.strictEqual(calls.home, 0);
  assert.strictEqual(calls.talks.length, 0, '装配或返回院子触发对白');
  const reloaded = storyHarness(storage);
  assert.strictEqual(reloaded.SA.Story.pipInVehicle(), true);
  reloaded.SA.nav('arena');
  assert.strictEqual(reloaded.calls.arena, 1);
  assert.strictEqual(reloaded.calls.talks.length, 0, '读档后触发对白');
  return { directEntry: true, noDialogue: true, reload: true };
}

/** 院子闲谈按在场人物过滤整组，不让皮普缺席时出现单句或接话。 */
function yardChatCheck() {
  const { SA, context } = loadGame();
  SA.S.reset();
  const groups = [
    { id: 'pip', name: '皮普独白', weight: 1, cooldownSec: 0, weather: 'any', lines: [{ who: 'tim', text: '我在院子里', action: 'talk' }] },
    { id: 'mixed', name: '两人对答', weight: 1, cooldownSec: 0, weather: 'any', lines: [{ who: 'tom', text: '皮普？', action: 'talk' }, { who: 'tim', text: '在！', action: 'talk' }] },
    { id: 'tom', name: '汤姆独白', weight: 1, cooldownSec: 0, weather: 'any', lines: [{ who: 'tom', text: '继续工作', action: 'talk' }] },
  ];
  SA.Text = { get(key, fallback) {
    if (key === 'home:chat:pool:global') return JSON.stringify(groups);
    if (key === 'home:chat:settings') return JSON.stringify({ intervalSec: 1, bubbleSec: 1, replySec: 0.1 });
    return fallback;
  } };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/yard-chat.js'), 'utf8'), context);
  const player = SA.YardChat.createPlayer('global', ['rel', 'tom']);
  for (let now = 1; now <= 5; now++) assert.strictEqual(player.step(now, 'sun').line?.text, '继续工作');
  const absent = SA.YardChat.createPlayer('global', ['rel']);
  assert.strictEqual(absent.step(10, 'sun').line, null, '无人可说时仍冒出离场人物的气泡');
  return { absentGroupsFiltered: true, remainingSpeakerKept: true };
}

function run() { return { purchase: cockpitPurchaseCheck(), story: pipStoryCheck(), yardChat: yardChatCheck() }; }

if (require.main === module) console.log(JSON.stringify(run(), null, 2));
module.exports = { run };
