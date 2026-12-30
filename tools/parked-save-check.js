/* 双足封存回归：独立内存存档，不读写玩家浏览器数据。 */
'use strict';
const assert = require('assert');
const fs = require('node:fs');
const vm = require('node:vm');
const { loadGame } = require('./game-runtime');
const KEY = 'steam_arena_save_v4', BP_KEY = 'steam_arena_blueprints_v2';
const copy = value => JSON.parse(JSON.stringify(value));

// 使用真实存档、实例和蓝图规则，验证停用零件不会污染正式存档、奖励与邀约。
function run() {
  const { SA, context } = loadGame(), memory = new Map();
  let failWrite = false;
  context.localStorage = {
    getItem: key => memory.get(key) || null,
    setItem: (key, value) => { if (failWrite) throw new Error('模拟存储空间不足'); memory.set(key, value); },
    removeItem: key => memory.delete(key),
  };
  SA.S.reset();
  const normal = copy(SA.S.d);
  SA.S.load();
  assert.deepStrictEqual(copy(SA.S.d.vehicle), normal.vehicle);
  const original = memory.get(KEY);
  const parked = SA.V.fromAscii('隔离夹具', ['.K.', '.G.', '.B.'], [], 1);
  assert(SA.V.hasParkedParts(parked));
  const bp = { name: parked.name, ...SA.V.layout(parked) };
  memory.set(BP_KEY, JSON.stringify([bp]));
  for (const injected of [
    { vehicle: parked },
    { inv: { biped: 2 } },
    { inv: { 'boiler@2': 1 }, stockCells: [{ ...SA.newCell('boiler', 2), refit: 1 }] },
    { camp: { ...normal.camp, mods: [...normal.camp.mods, 'mech_helm'] } },
  ]) {
    const raw = JSON.stringify({ ...normal, ...injected });
    memory.set(KEY, raw);
    assert.throws(() => SA.S.load());
    assert.equal(SA.S.save(), false);
    assert.equal(memory.get(KEY), raw);
    SA.S.load({ preview: true });
    assert(!SA.V.hasParkedParts(SA.S.d.vehicle));
    assert.equal(memory.get(KEY), raw);
  }
  memory.set(KEY, original);
  SA.S.load();
  failWrite = true;
  assert.equal(SA.S.save(), false);
  failWrite = false;
  assert.equal(memory.get(KEY), original);
  assert.equal(memory.get(BP_KEY), JSON.stringify([bp]));
  const before = copy(SA.S.d);
  const plan = SA.S.Blueprints.plan(bp);
  assert(plan.blocked.length, '封存件蓝图不应允许正式应用');
  assert.equal(SA.S.Blueprints.applyPlan(plan), false);
  assert.deepStrictEqual(copy(SA.S.d), before);
  assert.equal(SA.S.Blueprints.mine().length, 1);
  SA.S.d.camp.feat.push('shop');
  assert.equal(SA.S.buyable('biped'), false);
  assert.equal(SA.S.buy('biped'), false);
  assert.equal(SA.S.refitCell(SA.newCell('boiler'), 1), false);
  // 通关和全部解锁都不能越过封存。非法邀约只换该车，不影响其余已签对手。
  const parts = Object.keys(SA.MODULES).filter(SA.isParkedPart);
  assert.equal(parts.length, 10);
  SA.S.d.camp.done = true;
  SA.Camp.applyUnlock({ mods: parts });
  for (const id of parts) {
    assert(!SA.Camp.hasMod(id) && !SA.Camp.shopMods().has(id));
    assert.equal(SA.Camp.giveItems([{ id, mt: 4, count: 1 }], [], id).length, 0);
    assert.equal(SA.Camp.salvageOptions([{ id, mt: 4 }]).length, 0);
    assert.equal(SA.Camp.claimSalvage({ id, mt: 4 }), false);
  }
  assert(!SA.Camp.claimReward(SA.uniqueByKey('biped:blade')));
  vm.runInContext(fs.readFileSync(require.resolve('../js/street.js'), 'utf8'), context);
  const offers = SA.Street.offers(true), keep = offers.slice();
  offers[1].layout = bp;
  const active = SA.Street.offers();
  assert.equal(active[0], keep[0]);
  assert.notEqual(active[1], keep[1]);
  assert.equal(active[2], keep[2]);
  assert(active.every(o => !SA.V.hasParkedParts(SA.Street.vehicleOf(o))));
  // 同一名号可在不同赛程出场。逐个从实际入口构造，检查新模板和锦标赛换装车。
  for (const [i] of SA.OPPONENTS.entries()) assert(!SA.V.hasParkedParts(SA.S.opponent(i).vehicle));
  // 自存和分享码导入走玩家实际使用的两条路径，不依赖预置车辆。
  SA.S.Blueprints.save('封存后自存');
  const shared = SA.S.Blueprints.importCode(SA.V.encode(SA.S.d.vehicle));
  const saved = SA.S.Blueprints.mine().find(row => row.name === '封存后自存');
  for (const v of [SA.S.opponent(3).vehicle, SA.V.fromLayout(saved.name, saved), shared]) {
    const stats = SA.V.stats(v);
    assert(stats.canDeploy && !stats.blocked.length && !SA.V.hasParkedParts(v), v.name);
  }
  // 敌车专用的最低编制豁免不随分享码转移。黄铜公爵只有五节履带，不能借分享绕过八节要求。
  const duke = SA.S.opponent(2).vehicle;
  const imported = SA.S.Blueprints.importCode(SA.V.encode(duke));
  assert.deepEqual(SA.V.layout(imported).cells, SA.V.layout(duke).cells);
  assert(!SA.V.hasParkedParts(imported));
  assert(!SA.V.stats(imported).canDeploy && SA.V.stats(imported).hullMinIssues.length);
  // 设计工具用独立设计槽制作工程车，正式档仍保持未进入设计模式前的字节。
  const savedBeforeDesign = memory.get(KEY);
  SA.Camp.dev.designMode();
  SA.S.d.vehicle = parked;
  assert(SA.S.save());
  assert.equal(memory.get(KEY), savedBeforeDesign);
  assert(SA.V.hasParkedParts(JSON.parse(memory.get(SA.Platform.keys.design)).vehicle));
  console.log('双足正式槽拒绝、奖励与邀约封口、设计槽隔离通过。');
}

if (require.main === module) run();
module.exports = { run };
