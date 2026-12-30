/* 双足封存回归：独立内存存档，不读写玩家浏览器数据。 */
'use strict';
const assert = require('assert');
const fs = require('node:fs');
const vm = require('node:vm');
const { loadGame } = require('./game-runtime');
const KEY = 'steam_arena_save_v3', BP_KEY = 'steam_arena_blueprints_v1';
const copy = value => JSON.parse(JSON.stringify(value));

// 使用真实存档、实例和蓝图规则，覆盖迁移前后的资产守恒与刷新幂等。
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
  assert(!SA.S.d.bipedArchive, '普通档创建了无用封存');
  assert.deepStrictEqual(copy(SA.S.d.vehicle), normal.vehicle);
  const d = SA.S.d;
  Object.assign(d, { money: 1234, debt: 83, rep: 9, wins: 7 });
  Object.assign(d.camp, { ch: 1, st: 2 });
  d.camp.mods.push('biped', 'mech_helm');
  d.uniqueClaims.keep = { mt: 5, source: 'legacy' };
  d.vehicle = SA.V.fromAscii('封存测试', ['.K.', '.G.', '.B.'], [], 1);
  // 保留受损、有等级的通用实例，禁止按卖件或维修规则返款。
  const general = SA.newCell('mg', 2);
  Object.assign(general, { lv: 2, hp: 13 });
  d.vehicle.body[0][0] = general;
  d.vehicle.migrationStock = [SA.newCell('pressure_chamber', 2)];
  const refit = SA.newCell('boiler', 2);
  Object.assign(refit, { refit: 2, lv: 1, hp: 17 });
  SA.S.addInv('boiler', 1, 2);
  SA.S.addInv('boiler', 1, 2, refit);
  SA.S.addInv('biped', 2, 1);
  const leg = SA.newCell('biped', 3);
  Object.assign(leg, { lv: 2, hp: 11, unique: 'biped:blade' });
  SA.S.addInv('biped', 1, 3, leg);
  SA.S.save();
  const old = copy(SA.S.d), originalSave = memory.get(KEY);
  const bp = { name: old.vehicle.name, ...SA.V.layout(old.vehicle) };
  memory.set(BP_KEY, JSON.stringify([bp]));
  // 存储失败时，持久化旧档不被部分覆盖；下一次能保存时重新完整迁移。
  failWrite = true;
  SA.S.load();
  assert.equal(memory.get(KEY), originalSave);
  failWrite = false;
  SA.S.load();
  const migrated = copy(SA.S.d), archive = migrated.bipedArchive;
  assert.deepStrictEqual(archive.vehicle, old.vehicle, '原车封存不完整');
  assert.deepStrictEqual(archive.stockCells, old.stockCells.filter(SA.isParkedPart));
  assert(archive.stockCells.some(cell => cell.unique === 'biped:blade' && cell.lv === 2 && cell.hp === 11));
  assert.deepStrictEqual(archive.mods, ['biped', 'mech_helm']);
  assert.equal(archive.inv['boiler@2'], 1);
  assert.equal(archive.inv.biped, 2);
  assert.equal(migrated.inv['boiler@2'], 1, '误封存同款普通库存');
  assert(!migrated.stockCells.some(SA.isParkedPart));
  assert.equal(migrated.inv['pressure_chamber@2'], 1, '迁移退库项遗漏或重复返还');
  assert(!SA.V.hasParkedParts(migrated.vehicle));
  assert(SA.V.stats(migrated.vehicle).canDeploy, '补偿车不能出战');
  assert(migrated.stockCells.some(cell => JSON.stringify(cell) === JSON.stringify(general)), '通用件等级或耐久丢失');
  for (const field of ['money', 'debt', 'rep', 'wins']) assert.equal(migrated[field], old[field]);
  assert.equal(migrated.camp.ch, old.camp.ch);
  assert.equal(migrated.camp.st, old.camp.st);
  assert.deepStrictEqual(migrated.uniqueClaims.keep, old.uniqueClaims.keep);
  assert.equal(memory.get(BP_KEY), JSON.stringify([bp]), '迁移改写蓝图库');
  SA.S.load(); SA.S.load();
  assert.deepStrictEqual(copy(SA.S.d), migrated, '刷新重复克隆或发放');
  // 即使已有足量旧库存，蓝图也必须被阻止；导出仍保持可用。
  SA.S.addInv('biped', 9, 1);
  const before = copy(SA.S.d), plan = SA.S.Blueprints.plan(bp);
  assert(plan.blocked.length, '旧蓝图在库存足够时仍可应用');
  assert.equal(SA.S.Blueprints.applyPlan(plan), false);
  assert.deepStrictEqual(copy(SA.S.d), before, '被阻止蓝图改变资产');
  assert(SA.V.decode(SA.S.Blueprints.share(bp)), '旧蓝图不能导出');
  assert.equal(SA.S.Blueprints.mine().length, 1);
  const stockBlueprint = { ...SA.V.layout(SA.S.starterVehicle()), ms: [copy(refit)] };
  assert(SA.S.Blueprints.plan(stockBlueprint).blocked.length, '迁移退库项中的专属改造可绕过封口');
  SA.S.d.camp.feat.push('shop');
  assert.equal(SA.S.buyable('biped'), false);
  assert.equal(SA.S.buy('biped'), false);
  assert.equal(SA.S.refitCell(SA.newCell('boiler'), 1), false);
  // 仅有专属库存的正常履带车不换车、不发整车；专属实例仍完整封存。
  memory.set(KEY, JSON.stringify({ ...normal, inv: { biped: 1 }, stockCells: [] }));
  SA.S.load();
  assert.deepStrictEqual(copy(SA.S.d.vehicle), normal.vehicle);
  assert.equal(SA.S.d.bipedArchive.vehicle, null);
  assert(!SA.S.d.inv.biped);
  // 通关和全部解锁都不能越过封存。旧邀约按档换车，不能顺手刷新其他两个对手。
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
  const saved = SA.S.Blueprints.mine()[1];
  for (const v of [SA.S.opponent(3).vehicle, SA.V.fromLayout(saved.name, saved), shared]) {
    const stats = SA.V.stats(v);
    assert(stats.canDeploy && !stats.blocked.length && !SA.V.hasParkedParts(v), v.name);
  }
  // 敌车专用的最低编制豁免不随分享码转移。黄铜公爵只有五节履带，不能借分享绕过八节要求。
  const duke = SA.S.opponent(2).vehicle;
  const imported = SA.S.Blueprints.importCode(SA.V.encode(duke));
  assert.deepEqual(SA.V.layout(imported).b, SA.V.layout(duke).b);
  assert.deepEqual(SA.V.layout(imported).s, SA.V.layout(duke).s);
  assert(!SA.V.hasParkedParts(imported));
  assert(!SA.V.stats(imported).canDeploy && SA.V.stats(imported).hullMinIssues.length);
  // 隔离设计模式继续允许工程数据，正式读取不得在设计会话里迁移。
  const isDesignMode = SA.Camp.isDesignMode;
  SA.Camp.isDesignMode = () => true;
  memory.set(KEY, JSON.stringify(old));
  SA.S.load();
  assert(!SA.S.d.bipedArchive);
  assert(SA.V.hasParkedParts(SA.S.d.vehicle));
  assert(!SA.S.Blueprints.plan(bp).blocked.length, '设计模式旧蓝图被正式封口阻止');
  SA.Camp.isDesignMode = isDesignMode;
  console.log('双足封存回归通过：资产保留、迁移幂等、旧蓝图封口和设计兼容。');
}

if (require.main === module) run();
module.exports = { run };
