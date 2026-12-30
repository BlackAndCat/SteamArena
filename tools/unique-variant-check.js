/*
 * 唯一缴获与腿部变体回归。运行：node tools/unique-variant-check.js。
 * 走正式 battle 结束回调和 settleBattle，避免手造结算漏掉首次奖励逻辑。
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
const { loadGame } = require(path.join(ROOT, 'tools/evolve'));

/** 建立无画面战斗，保留生产规则的开始、结束和结算链。 */
function runtime() {
  const { SA, context } = loadGame();
  let api, result;
  SA.BattleView = { create(value) {
    api = value;
    return {
      start: opts => api.startState(opts), gameSpeed: () => 1, teardown() {}, emit() {},
      presentResult(data) { result = data; },
    };
  } };
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/battle.js'), 'utf8'), context);
  SA.go = () => {};
  function play(entry, outcome, rewardKey = null) {
    result = null;
    entry.start();
    const B = SA.Battle.debug.B;
    if (rewardKey) SA.V.each(B.e.v, cell => {
      if (cell.unique === rewardKey) cell.hp = 0;
    });
    if (outcome === 'draw') { B.draw = '回归夹具平手'; B.ending = SA.K.BATTLE.ENDING_TIME; }
    else api.kill(outcome === 'win' ? B.e : B.p, '回归夹具判负');
    for (let i = 0; i < 600 && !B.done; i++) {
      api.step(1 / 60);
      if (B.victoryFlag) api.skipResult(); // 无画面环境也要确认胜旗，才能进入正式结算。
    }
    assert(result, '战斗没有生成正式结算结果');
    return { result, settlement: SA.S.settleBattle(result) };
  }
  return { SA, context, play };
}

/** 将 VM 中的对象转为本进程对象，避免跨 realm 的原型影响深比较。 */
const plain = value => JSON.parse(JSON.stringify(value));
const stock = SA => SA.S.d.stockCells || [];
const copies = (SA, key) => stock(SA).filter(cell => cell.unique === key);

/** 统一检查 18 种数据、奖励车配置及纯外观的数值约束。 */
function checkCatalog(SA) {
  assert.strictEqual(SA.LEG_VARIANTS.length, 18, '腿部变体必须有 18 种');
  assert.strictEqual(new Set(SA.LEG_VARIANTS.map(x => x.key)).size, 18, '腿部变体 key 重复');
  assert.strictEqual(SA.LEG_VARIANTS.filter(x => x.id === 'quad').length, 9, '四足变体应有 9 种');
  assert.strictEqual(SA.LEG_VARIANTS.filter(x => x.id === 'biped').length, 9, '双足变体应有 9 种');
  for (const variant of SA.LEG_VARIANTS) {
    assert(variant.look && variant.name && variant.mt && variant.chapter, `${variant.key} 缺少外观或来源`);
    const side = SA.SIDE_ENCOUNTERS.find(x => x.reward?.key === variant.key);
    assert(side, `${variant.key} 没有专属遭遇战`);
    assert.strictEqual(side.reward.id, variant.id, `${variant.key} 奖励模块不一致`);
    assert.strictEqual(side.reward.look, variant.look, `${variant.key} 奖励外观不一致`);
    assert(side.reward.unique && side.reward.guaranteed, `${variant.key} 未设置保底唯一奖励`);
    const base = SA.newCell(variant.id, variant.mt);
    const decorated = { ...base, look: variant.look, unique: variant.key };
    assert.strictEqual(SA.V.maxHp(decorated), SA.V.maxHp(base), `${variant.key} 改变了耐久`);
    assert.strictEqual(SA.cellValue(decorated), SA.cellValue(base), `${variant.key} 改变了价值`);
  }
  for (const id of ['dock_patrol', 'factory_escort']) {
    const side = SA.SIDE_ENCOUNTERS.find(x => x.id === id);
    assert(side, `旧支线 ${id} 丢失`);
    assert.strictEqual(side.reward.key, `side:${id}`, `旧支线 ${id} 缺少独立奖励 key`);
  }
}

/** 普通模块不能因历史唯一账本或旧支线奖励而被锁在商店外。 */
function checkOrdinaryModules(SA) {
  SA.S.reset();
  SA.S.d.camp.feat.push('shop');
  // 本章作者白名单是正式售卖入口；旧 C.mods 不能再单独让未来模块上架。
  const chapter = SA.CAMPAIGN[0], previous = chapter.shopExtras;
  const variant = SA.LEG_VARIANTS[0];
  chapter.shopExtras = ['periscope', 'armor_heavy', variant.key, 'boss_ram'];
  SA.S.d.money = 100000;
  for (const id of ['periscope', 'armor_heavy']) {
    SA.S.d.uniqueClaims[id] = { mt: 2, source: 'legacy' };
    assert(!SA.uniqueRule(id), `${id} 被整类标成唯一件`);
    assert.strictEqual(SA.S.buyable(id), true, `${id} 无法从商店购买`);
    assert.strictEqual(SA.S.buy(id), true, `${id} 购买失败`);
  }
  assert.strictEqual(SA.S.buyable(variant.key), false, '唯一腿部变体进入商店');
  assert.strictEqual(SA.S.buy(variant.key), false, '唯一腿部变体可直接购买');
  assert.strictEqual(SA.S.buyable('boss_ram'), false, '唯一模块进入商店');
  assert.strictEqual(SA.S.buy('boss_ram'), false, '唯一模块可直接购买');
  if (previous === undefined) delete chapter.shopExtras; else chapter.shopExtras = previous;
}

/** 取消支线后仍保留旧档的资金、奖励实例和完成记录，但不按旧记录补发。 */
function checkLegacyPreserved(SA, context) {
  SA.S.reset();
  SA.S.d.camp.sideWins.dock_patrol = { at: 1 };
  SA.S.d.camp.sideWins.factory_escort = { at: 1 };
  SA.S.d.orders = ['farmer'];
  SA.S.d.ordersDone = ['post'];
  SA.S.d.money = 777;
  SA.S.d.stockCells = [{ ...SA.newCell('periscope', 2), unique: 'side:dock_patrol' }];
  const before = plain(SA.S.d);
  let saved = JSON.stringify(SA.S.d);
  context.localStorage.getItem = () => saved;
  context.localStorage.setItem = (key, value) => { saved = value; };
  SA.S.load(); SA.Camp.backfill(); SA.S.save();
  assert.deepStrictEqual(plain(SA.S.d.camp.sideWins), before.camp.sideWins);
  assert.deepStrictEqual(plain(SA.S.d.orders), before.orders);
  assert.deepStrictEqual(plain(SA.S.d.ordersDone), before.ordersDone);
  assert.strictEqual(SA.S.d.money, before.money);
  assert.strictEqual(copies(SA, 'side:dock_patrol').length, 1);
  assert.strictEqual(copies(SA, 'side:factory_escort').length, 0, '旧完成记录不应补发已取消的奖励');
}

/** 蓝图没有指定唯一实物时必须拒绝组装，不能用普通同类库存顶替。 */
function checkBlueprintBlock(SA) {
  SA.S.reset();
  const base = SA.LEG_VARIANTS.find(x => x.id === 'quad');
  const target = SA.V.fromCells('唯一件蓝图测试', [[0, 10, 4, 'quad', base.mt, 0,
    { unique: base.key, look: base.look }]]);
  const bp = SA.V.layout(target);
  const before = plain(SA.S.d);
  const p = SA.S.Blueprints.plan(bp);
  assert(p.blocked.length, '未持有的唯一件没有阻止蓝图组装');
  assert.strictEqual(SA.S.Blueprints.applyPlan(p), false, '被阻止的蓝图仍可应用');
  assert.deepStrictEqual(plain(SA.S.d), before, '被阻止的蓝图修改了存档');
}

/** 旧档唯一件纠正材料时必须同步聚合库存，避免原材料留下可重复领取的普通件。 */
function checkStockMaterialMigration(SA, context) {
  SA.S.reset();
  SA.S.d.inv = { quad: 1 };
  SA.S.d.stockCells = [{ ...SA.newCell('quad', 1), unique: 'quad:centaur', look: 'centaur' }];
  let saved = JSON.stringify(SA.S.d);
  context.localStorage.getItem = () => saved;
  context.localStorage.setItem = (key, value) => { saved = value; };
  SA.S.load(); SA.S.save(); SA.S.load();
  assert.strictEqual(SA.S.d.inv.quad, undefined, '材料纠正后旧库存键仍有残留');
  assert.strictEqual(SA.S.d.inv['quad@5'], 1, '材料纠正后新库存数量错误');
  const cell = SA.S.takeStock('quad', 5, 'quad:centaur');
  assert(cell && cell.mt === 5, '纠正材料后的唯一件无法取出');
  assert.strictEqual(SA.S.invCount('quad'), 0, '唯一件取出后还有残留或非法数量');
  assert.strictEqual(SA.S.d.stockCells.length, 0, '唯一件取出后实例仍在库存');

  // 野兔的旧奖品与普通熟铁机枪可能共用一个库存键。升档只移动带奖品身份的这一件。
  const key = 'trophy:4:2', gun = { ...SA.newCell('mg_s', 2), unique: key };
  SA.S.d.inv = { 'mg_s@2': 2 };
  SA.S.d.stockCells = [gun];
  SA.S.save(); SA.S.load(); SA.S.save(); SA.S.load();
  assert.deepStrictEqual(plain(SA.S.d.inv), { 'mg_s@2': 1, 'mg_s@4': 1 });
  assert(SA.S.sellStock('mg_s', 4, key) > 0);
  SA.S.save(); SA.S.load(); SA.Camp.backfill();
  assert.strictEqual(copies(SA, key).length, 0, '卖过的野兔机枪被重新补发');
  assert(!SA.S.claimUnique(key, 4), '卖掉后丢失了唯一领取记录');

  // 已装在车上的旧件只换材料，受损比例沿用存档，不能靠读档修好。
  SA.S.reset();
  const hp = Math.floor(gun.hp / 2);
  SA.V.each(SA.S.d.vehicle, cell => { if (cell.id === gun.id) Object.assign(cell, gun, { hp }); });
  SA.S.save(); SA.S.load(); SA.S.save(); SA.S.load();
  let mounted;
  SA.V.each(SA.S.d.vehicle, cell => { if (cell.unique === key) mounted = cell; });
  assert(mounted && mounted.mt === 4 && mounted.hp === Math.round(SA.mod('mg_s', 4).hp * hp / gun.hp));
}

/** 高跷巡机把两门同材小炮装在不同高度。车上的快炮、战后实物和旧蓝图共用同一个身份。 */
function checkPatrolGun(SA, play) {
  const key = 'trophy:garden.1', entry = () => SA.S.arenaEntries('side').find(e => e.key === 'garden.1');
  const v = entry().v, stats = SA.V.stats(v), guns = [];
  SA.V.each(v, (cell, r, c) => { if (cell.id === 'cannon_s') guns.push({ cell, r, c }); });
  assert(stats.canDeploy && !stats.blocked.length && stats.power === 1, '高跷巡机不能正常出战');
  assert.strictEqual(guns.length, 2, '拆掉一门炮后必须还能还击');
  const [{ cell: high, r: top, c }, { cell: low, r: front }] = guns;
  assert(top < front && high.unique === key && !low.unique && high.mt === low.mt);
  const normal = SA.mod(low), special = SA.mod(high);
  assert(special.reload < normal.reload && special.elev[0] < normal.elev[0]);
  assert(special.heat / special.reload > normal.heat / normal.reload, '速射不能同时降低持续产热');
  assert.strictEqual(special.dmg, normal.dmg);
  assert.strictEqual(normal.reload, SA.MODULES.cannon_s.reload, '普通小炮被专属件污染');
  assert.notStrictEqual(special.name, normal.name);
  const copy = SA.V.decode(SA.V.encode(v));
  assert.strictEqual(SA.mod(copy.body[top][c]).reload, special.reload);
  // 首胜时故意打坏巡机轻炮，保底实物仍应可用。重打不能从幸存件再领一门。
  const { settlement } = play(entry(), 'win', key);
  assert.strictEqual(settlement.received.filter(x => x.key === key).length, 1);
  const [gift] = copies(SA, key);
  assert(gift && gift.mt === 2);
  // 唯一件也能升至已解锁的材料，不能因为专属身份被判为满级。
  const upgrade = SA.S.matUpInfo(gift);
  assert(upgrade.ok && upgrade.to === 3 && !upgrade.max);
  assert.strictEqual(SA.mod(gift).reload, special.reload);
  const replay = play(entry(), 'win');
  assert(!replay.settlement.pre.length && copies(SA, key).length === 1);
}

/** 同材质变体按 key 取件，安装拆回与分享蓝图继续保留身份。 */
function checkIdentityLifecycle(SA, play) {
  SA.S.reset();
  const variants = SA.LEG_VARIANTS.filter(x => x.id === 'quad' && x.mt === 3);
  assert(variants.length >= 2, '需要两种同材质四足变体');
  assert(!SA.Camp.claimReward({ ...variants[0], unique: true }), '未通关时提前领取四足外观');
  // 步行履带归「棉花包」首胜。直冲冠军赛会跳过这轮可选赛，按实际邀请逐场结算。
  for (const number of [1, 2, 3, 6, 10, 11, 12, 13, 14]) {
    // 三场教程结束后，第六场仍是锁定预览。先领完三张海选票对应的实物，再核对四足首胜。
    if (number === 6) require('./qualifier-fixture').qualify(SA);
    const entry = SA.S.arenaEntries(SA.Camp.category(number)).find(e => e.number === number && e.next);
    assert(entry, `未开放第 ${number} 场`);
    assert.strictEqual(copies(SA, 'quad:pedrail').length, 0, '首胜棉花包前已领到步行履带');
    if (number === 14) {
      assert.strictEqual(entry.gift.key, 'quad:pedrail', '棉花包首胜预告没有突出步行履带');
      assert.deepStrictEqual(Array.from(entry.gifts, x => x.key || x.id), ['quad:pedrail', 'water_cannon']);
    }
    play(entry, 'win');
    if (number === 10) {
      // 先核对并取出码头齐射的三节普通四足，后面单独检查只剩唯一件时的出售保护。
      assert.strictEqual(SA.S.stockOptions('quad', 3).length, 3, '码头齐射未发齐三节钢四足');
      for (let i = 0; i < 3; i++) assert(!SA.S.takeStock('quad', 3).unique, '普通四足误带唯一身份');
    }
  }
  assert.strictEqual(copies(SA, 'quad:pedrail').length, 1, '首胜棉花包没有发放步行履带');
  checkPatrolGun(SA, play);
  assert.strictEqual(SA.S.stockOptions('quad', 1).length, 0, '已经拿到钢四足后又发了一节黄铜四足');
  assert(!SA.Camp.claimReward({ ...variants[0], unique: true }), '未完成对应支线就能领取掷弹兵');
  for (const id of ['martha.1', 'martha.2', 'martha.3']) {
    const entry = SA.S.arenaEntries(SA.Camp.sideCategory(id)).find(e => e.key === id);
    assert(entry && !entry.lock, `${id} 前置完成后未开放`);
    play(entry, 'win');
  }
  for (const x of variants.slice(0, 2)) {
    assert.strictEqual(copies(SA, x.key).length, 1, `${x.key} 正式首胜没有入库`);
    assert(!SA.Camp.claimReward({ ...x, unique: true }), `${x.key} 可以重复领取`);
  }
  const replay = SA.S.arenaEntries(SA.Camp.sideCategory('martha.3')).find(e => e.key === 'martha.3');
  play(replay, 'win');
  assert.strictEqual(copies(SA, 'quad:gren').length, 1, '重打支线重复发放唯一件');
  const [a, b] = variants;
  assert.strictEqual(SA.S.stockOptions('quad', 3).length, 2, '同材质变体库存没有并存');
  assert.strictEqual(SA.S.sellStock('quad', 3), 0, '未指定身份的合并行误卖了唯一件');
  SA.S.addInv('quad', 1, 3);
  assert(SA.S.sellStock('quad', 3) > 0, '合并行无法出售普通件');
  assert.strictEqual(SA.S.stockOptions('quad', 3).length, 2, '出售普通件影响了唯一库存');
  const selected = SA.S.takeStock('quad', 3, b.key);
  assert.strictEqual(selected.unique, b.key, '按 key 取出了另一种变体');
  assert.strictEqual(SA.S.stockOptions('quad', 3)[0].unique, a.key, '精确取件影响另一件');
  SA.S.addInv('quad', 1, 3, selected);
  const vehicle = SA.V.create('库存身份测试');
  SA.S.installStock(vehicle, 'quad', 10, 4, 3, 'body', null, [], b.key);
  assert.strictEqual(vehicle.body[10][4].unique, b.key, '安装后唯一身份丢失');
  assert.strictEqual(vehicle.body[10][4].look, b.look, '安装后外观丢失');
  const code = SA.V.encode(vehicle), decoded = SA.V.decode(code);
  assert(decoded, '带变体的分享码无法解码');
  assert.strictEqual(decoded.body[10][4].unique, b.key, '分享码丢失唯一身份');
  assert.strictEqual(decoded.body[10][4].look, b.look, '分享码丢失外观');
  const bp = SA.V.layout(decoded);
  assert.strictEqual(SA.V.fromLayout('蓝图往返', bp).body[10][4].unique, b.key, '蓝图丢失唯一身份');
  SA.S.d.vehicle = vehicle;
  const removed = SA.S.removeVehicleCell('body', 10, 4);
  assert(removed.ok, '拆下变体失败');
  assert.strictEqual(SA.S.stockOptions('quad', 3).filter(x => x.unique === b.key).length, 1, '拆下后未按身份入库');
  const p = SA.S.Blueprints.plan(bp);
  assert.strictEqual(p.blocked.length, 0, '已持有唯一件的蓝图被误挡');
  assert.notStrictEqual(SA.S.Blueprints.applyPlan(p), false, '已持有唯一件的蓝图无法应用');
  assert.strictEqual(SA.S.d.vehicle.body[10][4].unique, b.key, '蓝图应用后身份丢失');
  assert.strictEqual(SA.S.d.vehicle.body[10][4].look, b.look, '蓝图应用后外观丢失');
  const epic = SA.S.d.vehicle.body[10][4];
  const mt = epic.mt;
  const changed = SA.S.upgradeMaterial(epic, { to: mt + 1, mat: SA.MATS[mt + 1] || SA.MATS[mt] });
  assert.strictEqual(changed, false, '唯一件绕过了尚未解锁的材料门槛');
  assert.strictEqual(epic.mt, mt, '拒绝升级后材料仍被改变');
  assert(SA.S.sellStock('quad', 3, a.key) > 0, '明确指定身份后无法出售唯一件');
  assert(!SA.S.stockOptions('quad', 3).some(x => x.unique === a.key), '指定出售后唯一实例仍在库存');
}

function run() {
  const { SA, context, play } = runtime();
  SA.S.reset();
  checkCatalog(SA);
  checkOrdinaryModules(SA);
  checkLegacyPreserved(SA, context);
  checkStockMaterialMigration(SA, context);
  checkBlueprintBlock(SA);
  checkIdentityLifecycle(SA, play);
  return { variants: SA.LEG_VARIANTS.length, ordinaryBuyable: true, legacyPreserved: true, stockMaterialMigration: true, blueprintBlock: true, identityLifecycle: true };
}

module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
