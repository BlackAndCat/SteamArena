// 从序战退场一路实打到指定签位。记下每笔结算、花费和技能点，不直接改钱、物品、通关标志或关卡车。
'use strict';
const assert = require('node:assert/strict');
const { reference } = require('../fixed-balance');
const { laboratory, copy } = require('./duel');

const routes = ['minimal', 'normal', 'invested'];

// 首轮三车使用相同车体。入门车只补必要的履带和锅炉，常规车增配冷却、强化赠炮，
// 高投入车另打两场荣誉赛和两场商业赛，利用双管哨兵首胜的中炮补齐双炮。
function layout(SA, route) {
  const cells = route === 'minimal'
    ? [[10, 6, 'track'], [10, 8, 'track'], [8, 5, 'boiler'], [9, 7, 'helmet'], [8, 7, 'plate'],
      [7, 7, 'plate'], [7, 6, 'tank_s'], [8, 8, 'cannon']]
    : [[10, 5, 'track'], [10, 7, 'track'], [10, 9, 'track'], [8, 5, 'boiler'], [8, 7, 'tank_tall'],
      [9, 8, 'helmet'], [8, 8, 'plate'], [7, 8, 'plate'], [7, 7, 'tank_s'],
      ...(route === 'normal' ? [[8, 9, 'cannon']] : [[8, 9, 'cannon_m'], [9, 9, 'cannon_m']])];
  return SA.V.fromCells(SA.S.d.vehicle.name, cells.map(([r, c, id]) => [0, r, c, id, SA.buyMt(id), 0]));
}

// 车间硬校验和战斗开局分别留档。没有给旧蓝图的豁免，不把纸面可购当成已经持有。
function vehicle(SA) {
  const { S, V } = SA, v = S.d.vehicle, s = V.stats(v);
  assert(S.hullUnlocked(v.hullId) && !v.hullLegacy && !v.isEnemy, '未绑定实际解锁的车体');
  // 出战检查包含已经购买的车体扩格；展车归类不能替代玩家实际拥有的权限。
  assert.deepEqual(copy(v.hullExpanded || []), copy(S.hullExpandedList(v.hullId)), '扩格与购买记录不符');
  assert(s.canDeploy && !V.blockedList(v).length, '不能正常开火或出战 ' + s.problems.join('、'));
  assert(s.crewedGroups && s.supply > 0 && s.power > 0, '没有驾驶人手或动力');
  const { rating, value, loadKg, load, supply, demand, power, cool, water, heatGen, heatMax, drivers,
    gunGroups, crewedGroups, groupRates, topSpeed, comHeight, buildBonuses } = s;
  return copy({ hull: v.hullId, cells: SA.StageCars.cellsOf(v), rating, value, loadKg, load, supply, demand,
    power, cool, water, heatGen, heatMax, drivers, gunGroups, crewedGroups, groupRates, topSpeed, comHeight, buildBonuses });
}

function wallet(SA) {
  const { S, Camp } = SA, d = S.d;
  return copy({ money: d.money, debt: d.debt, inv: d.inv, ingots: d.ingots, battles: d.battles, wins: d.wins,
    points: d.upgradePoints, tree: d.upgrades, crowns: Camp.crownWins(), license: S.licenseLevel(), hulls: d.hulls.unlocked, mat: Camp.maxMat(),
    shop: Object.keys(SA.MODULES).filter(id => S.buyable(id)), supplies: S.supplies() });
}

function journey({ lucky = false, drawSeed = 20261227, fightSeed = 901000 } = {}) {
  const lab = laboratory(drawSeed), { SA } = lab, { S, V, Camp } = SA;
  const ledger = [], saves = {}, attempts = [];
  function post(action, detail) {
    assert(Number.isFinite(S.d.money) && S.d.money >= 0 && !S.d.debt, '经费异常');
    ledger.push({ action, ...copy(detail), after: wallet(SA) });
  }
  function pay(cost) {
    assert(Number.isFinite(cost) && cost >= 0 && cost <= S.d.money, '余额不足 ' + S.d.money + ' / ' + cost);
    S.payAmount(cost);
  }

  // 装备和材质必须走正式库存扣除、蓝图报价与实物升材。升完以后再判定车体、重量、散热和射界。
  function assemble(target, hull) {
    assert(S.hullUnlocked(hull));
    if (S.d.vehicle.hullId !== hull) assert(S.switchHull(hull, 'empty'));
    const plan = S.Blueprints.plan(V.layout(target), { keepHull: true });
    assert(!plan.blocked.length, plan.blocked.join('、'));
    for (const id of Object.keys(plan.buy)) assert(S.buyable(id), '未开放 ' + id);
    pay(plan.cost);
    assert(S.Blueprints.applyPlan(plan));
    post('assemble', { purchases: plan.buy, cost: plan.cost, refund: plan.scrap + plan.upgradeRefund, vehicle: vehicle(SA) });
  }
  function upgrade(select, mt) {
    const changes = [];
    V.each(S.d.vehicle, (cell, r, c, layer) => {
      if (!select(cell)) return;
      while ((cell.mt || 1) < mt) {
        const u = S.matUpInfo(cell);
        assert(u.ok, '不能升材 ' + cell.id);
        pay(u.cost);
        assert(S.upgradeMaterial(cell, u));
        assert(S.save());
        changes.push([layer, r, c, cell.id, u.to, u.cost]);
      }
    });
    post('material', { changes, vehicle: vehicle(SA) });
  }
  function train(levels, branch = 'driver') {
    for (const [id, level] of Object.entries(levels)) {
      while (S.upgradeLevel(branch, id) < level) assert(S.buyUpgrade(branch, id), '技能点或前置不足 ' + id);
    }
    post('train', { branch, levels });
  }
  function fit(route) {
    assemble(layout(SA, route), 'wellington');
    if (route === 'minimal') return;
    train(route === 'normal' ? { dr_core: 1 } : { dr_core: 5, precision: 3, steam: 2 });
    upgrade(cell => SA.isGun(cell.id), 3);
  }

  function entryFor(stage) {
    // 支线既有单独列出的，也有并入额外挑战的。读档重建签位后，用线路键定位同一个对手。
    if (typeof stage === 'string' && stage.startsWith('gauntlet:'))
      return S.arenaEntries('camp').find(e => e.next && e.gauntlet && e.key === stage);
    if (typeof stage === 'string' && stage.startsWith('side:')) {
      const key = stage.slice(5);
      return S.arenaEntries(Camp.sideCategory(key)).find(e => e.key === key && e.next && !e.lock);
    }
    const mode = Number.isInteger(stage) ? Camp.category(stage) : stage;
    return S.arenaEntries(mode).find(e => !e.lock && (Number.isInteger(stage) ? e.number === stage && e.next
      : stage === 'commercial' ? e.rank === 1 : !e.replay));
  }
  function checkpoint(id, stage) {
    const before = wallet(SA), car = vehicle(SA), snapshot = lab.save();
    lab.load(snapshot);
    assert.deepEqual(wallet(SA), before, '读档改变库存、经济或成长');
    assert.deepEqual(vehicle(SA), car, '读档改变实装');
    const entry = entryFor(stage);
    // 只带本路线实战自动保存的蓝图。流冰河不用重车压板，找不到轻车就独自出发。
    const wing = entry?.gauntlet ? S.Blueprints.candidates().find(bp => {
      const v = S.Blueprints.wingman(bp);
      return v && (entry.terrain !== 'floe' || V.stats(v).loadKg < 5500);
    }) : undefined;
    const ticket = lab.enter(entry, wing);
    // 将出战签位和开战状态一并保存，回放不再抽签。实际推进时仍在原签上结算。
    const saved = { id, stage, mode: entry.mode, name: entry.name, car, before, snapshot: lab.save(), ticket: copy(ticket) };
    saves[id] = saved;
    return { ticket, saved };
  }

  // 单局真实结算与维修共用入口，让批量路线能够在每次尝试后立即保存进度。
  function settle(report, id, record) {
    const before = wallet(SA), ticket = report.opts;
    const outcome = S.settleBattle(report, { claimVictoryRepair: true });
    if (ticket) assert.equal(S.d.battles, ticket.contract + 1, '战报未按签位入账');
    const offered = outcome.pre?.find(x => x.kind === 'salvage')?.survivors || [];
    const picked = lucky && offered.length ? offered[0] : null;
    if (picked) assert(Camp.claimSalvage(picked));
    post('settle', { id, seed: record.seed, winner: record.winner, why: record.why, seconds: record.seconds,
      award: S.d.money - before.money, points: S.d.upgradePoints - before.points,
      received: outcome.received || [], offered, picked, repairFree: !!outcome.repairFree });
    S.checkLicenseProgress();
    for (const level of S.pendingLicenses()) {
      const money0 = S.d.money;
      const { lic } = S.claimLicense(level);
      post('license', { level, award: S.d.money - money0, gift: lic.giftHull, ingots: lic.ingots });
    }
    const hurt = [];
    V.each(S.d.vehicle, cell => { if (cell.hp < V.maxHp(cell)) hurt.push(cell); });
    const repair = hurt.reduce((sum, cell) => sum + S.repairCost(cell), 0);
    const refill = S.supplies()?.cost || 0;
    pay(repair + refill);
    S.repairCells(hurt, true);
    post('service', { id, repair, refill });
    return { award: S.d.money + repair + refill - before.money, repair, refill, received: outcome.received || [] };
  }

  // 批测可以预先指定每次尝试的种子和打法，战报与成长账本共用同一组实际输入。
  function play(stage, id, maxAttempts = 20, choose) {
    for (let i = 0; i < maxAttempts; i++) {
      const key = i ? id + '-retry' + i : id;
      const { ticket, saved } = checkpoint(key, stage);
      const { seed, policy, limit } = choose ? choose(i) : { seed: fightSeed + S.d.battles, policy: i % 3 === 2 ? 'direct' : 'aim' };
      const { record, report, initial } = lab.fight(ticket, seed, policy, { lesson: stage === 1 && i === 0, limit });
      saved.initial = initial;
      attempts.push({ id: key, ...record });
      // 观察结束时保留快照和输入，不结算、不消耗签位，也不凭空生成一场失败。
      if (!report) throw Error('观察上限未决 ' + id);
      assert.equal(!!report.replay, !!ticket.replay, '重赛标记不符');
      const ledgerAt = ledger.length;
      settle(report, key, record);
      Object.assign(ledger[ledgerAt], { stage, name: saved.name, mode: saved.mode });
      assert.equal(S.d.battles, ticket.contract + 1, '战报未按签位入账');
      if (report.win) return;
    }
    throw Error('未能通过 ' + id);
  }
  // 前三场和海选分别统计。荣誉赛的四、五号不影响冠军赛准入，只有高投入路线会额外打。
  function tutorials() {
    post('start', { drawSeed, fightSeed, lucky });
    for (let n = 1; n <= 3; n++) {
      assemble(reference(SA, n, 1), 'rocket');
      assert.equal(ledger.at(-1).cost, 0);
      play(n, 'intro-' + n);
    }
    assemble(reference(SA, 4, 0), 'rocket');
    assert.equal(ledger.at(-1).cost, 0);
    for (let n = 1; n <= SA.RULES.league.qualifiers.length; n++) play('qualifier', 'qualifier-' + n);
    assert(Camp.qualified() && S.licenseLevel() === 2);
  }
  function routeToNine(route) {
    if (route === 'invested') {
      play(4, route + '-4');
      play(5, route + '-5');
    }
    play(6, route + '-6');
    fit(route);
    if (route === 'invested') {
      play('commercial', route + '-commercial1');
      play('commercial', route + '-commercial2');
    }
    for (const n of [7, 8, 9]) {
      assert.equal(Camp.category(n), 'elite');
      play(n, route + '-' + n);
      assert.equal(saves[route + '-' + n].ticket.boss, false, '关卡已变为特殊场，请重新选普通组');
    }
  }
  return { lab, ledger, saves, attempts, post, pay, assemble, upgrade, train, fit, checkpoint, settle, play, tutorials, routeToNine };
}
module.exports = { journey, routes, vehicle, wallet, layout };
