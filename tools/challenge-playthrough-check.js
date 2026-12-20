// 在空存档按顺序打完全程。战斗结果直接来自规则模拟，首胜之外不领随机缴获或押注。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { reference } = require('./fixed-balance');

function run(seed = 20261214, mainOnly = false, buyHeavy = false) {
  const { SA } = loadGame();
  const { S, V, Battle, Camp } = SA;
  S.load();
  // 序战车在退场时拆散，正式首战从四件库存和零金币开始，不能沿用演示车的启动资金。
  assert(S.finishOpeningDuel());
  const d = S.d;
  assert.equal(d.money, 0);
  const promotions = [];
  let opts, heavyPurchase, attempts = 0, sides = 0, repairs = 0, refits = 0, borrowed = 0;
  const sold = new Set();
  // 拦下画面入口，保留正式列表选中的对手、场地、倍率、重打标志和奖励。
  Battle.start = o => { opts = o; };
  function pay(cost, needed = {}) {
    // 银行关闭期间只出售本次装车不用、且以后能正常补购的旧库存，按正式卖价筹款。
    if (cost > d.money && !Camp.has('bank')) for (const key of Object.keys(d.inv)) {
      const { id, mt } = SA.parseKey(key);
      if (needed[id] || !S.buyable(id) || SA.isUnique(id) || SA.isCockpit(id)) continue;
      while (cost > d.money && S.invCount(id, mt) > 0) {
        assert(S.sellStock(id, mt) > 0, `出售旧库存失败 ${key}`);
        sold.add(id);
      }
      if (cost <= d.money) break;
    }
    if (cost > d.money && Camp.has('bank')) {
      const gap = cost - d.money;
      if (S.borrow(gap)) borrowed += gap;
    }
    assert(d.money >= cost, `第 ${d.wins + 1} 场经费不足，余 ${d.money}，需 ${cost}，已欠 ${d.debt}`);
    S.payAmount(cost);
  }

  // 用真实库存组装；可购件按店价补足，每次升材均支付费用并扣除对应稀有锭。
  function assemble(number, variant) {
    const target = reference(SA, number, variant);
    // 提前购买的重炮从下一场起换上履带车的直射炮位。仍经蓝图核对库存、占格和承重。
    if (heavyPurchase && number > heavyPurchase.number && number <= 20 && !variant) {
      assert.equal(target.body[8][10].id, 'cannon');
      target.body[8][10] = SA.newCell('cannon_heavy', 4);
    }
    // 同期双直射车在持久战中会先耗尽冷却。拿到装填机后试一次以顶甲换水、主炮加装填机的改装。
    // 只改连续挑战里的装车计划，固定平衡对照的原车不变。库存、宿主、材料与花费仍交给正常流程核对。
    if (!variant && number >= 8 && number <= 10) {
      target.body[7][5] = null;
      target.body[6][5] = SA.newCell('tank_tall', 2);
      target.side[8][7] = SA.newCell('autoloader', 2);
    }
    const plan = S.Blueprints.plan(V.layout(target));
    assert(!plan.blocked.length, plan.blocked.join('、'));
    for (const id in plan.buy) assert(S.buyable(id), `#${number} 未开放 ${id}`);
    pay(plan.cost, plan.need);
    assert(S.Blueprints.applyPlan(plan));
    const upgrades = [];
    V.each(d.vehicle, (cell, r, c, layer) => {
      const desired = target[layer][r][c].mt || 1;
      if ((cell.mt || 1) < desired) upgrades.push({ cell, desired });
    });
    // 先保证四足承重，再用余额升级火力和防护。
    const priority = ({ cell }) => SA.MODULES[cell.id].layer === 'chassis' ? 2 : Number(SA.isWeapon(cell.id));
    upgrades.sort((a, b) => priority(b) - priority(a));
    for (const { cell, desired } of upgrades) while ((cell.mt || 1) < desired) {
      const next = S.matUpInfo(cell);
      if (!next.ok || next.cost > d.money - 100) break;
      pay(next.cost);
      assert(S.upgradeMaterial(cell, next));
    }
    const stats = V.stats(d.vehicle);
    assert(stats.canDeploy, '#' + number + ' 实装车不能出战 ' + stats.problems.join('、'));
    return { variant, style: target.arenaStyle };
  }

  function fight(entry, number, build) {
    entry.start();
    assert(opts && !opts.replay);
    const observed = new Set();
    for (let i = 0; i < 15; i++) {
      // 常规对照只在三败后换一次。购炮路线允许每三败在重炮和四足车之间再换装，仍付改装费且总共只试十五次。
      if (i === 3 || (heavyPurchase && i > 3 && i % 3 === 0)) {
        build = assemble(number, 1 - build.variant);
        refits++;
      }
      const result = Battle.simulate({ p: d.vehicle, e: opts.enemyVehicle,
        pStyle: build.style, pAim: 0.8, eStyle: opts.style, eAim: opts.aim, eBoss: opts.boss, eTactic: opts.tactic,
        eStatMultipliers: opts.statMultipliers, terrain: opts.terrain, bounds: opts.bounds,
        seed: seed + number * 1000 + i, returnVehicle: true });
      attempts++;
      for (const [key, count] of Object.entries(result.events.e)) if (count) observed.add(key);
      const win = result.winner === 'p', draw = result.winner === 'draw';
      const before = d.debt;
      S.settleBattle({ mode: opts.mode, opts, enemyName: entry.name, prize: opts.prize, win, draw,
        playerVehicle: result.playerVehicle, survivors: [] });
      const hurt = [];
      V.each(d.vehicle, cell => { if (cell.hp < V.maxHp(cell)) hurt.push(cell); });
      const fee = win && opts.victoryRepairFree ? 0 : hurt.reduce((sum, cell) => sum + S.repairCost(cell), 0);
      if (!win || opts.mode === 'side') {
        assert.equal(fee, 0, entry.name + ' 重试产生维修费');
        assert.equal(d.debt, before, entry.name + ' 重试产生利息');
      }
      pay(fee); repairs += fee; S.repairCells(hurt);
      const repay = Math.min(d.debt, d.money);
      if (repay) S.repay(repay);
      if (!win) continue;
      // 只认实际发生的动作。双足必须落地，鱼叉必须连绳，阶段车必须在变招后有冲刺。
      const required = {
        charge: ['windup', 'rushIn', 'stepBack'], hook: ['reelIn'], siege: ['bombard'],
        salvo: ['volley', 'regroup'], engine: ['volley', 'regroup'], pursuit: ['jetClose'],
        guard: ['brace'], duelist: V.stats(opts.enemyVehicle).byId.leg_spring ? ['jump', 'land'] : ['footwork'],
        cathedral: ['bombard', 'secondPhase', 'rushIn'], queen: ['windup', 'reload', 'secondPhase', 'rushIn'],
      };
      for (const action of required[opts.tactic] || []) assert(observed.has(action), entry.name + ' 未触发 ' + action);
      return build;
    }
    assert.fail(entry.name + ' 连续尝试未能通过');
  }

  for (let number = 1; number <= 34; number++) {
    const entry = S.arenaEntries('camp').find(x => x.next);
    assert.equal(entry.number, number);
    const before = attempts, tier = Camp.maxMat();
    const useHeavy = heavyPurchase && number <= 20;
    let build = fight(entry, number, assemble(number, number < 4 || useHeavy ? 0 : 1));
    // 记录每次晋级后可用于下一次改装的实际现金，已扣除本次换车、升材、修复和还款。
    assert(Number.isFinite(d.money) && d.money >= 0, '现金异常：' + number);
    if (Camp.maxMat() > tier) promotions.push({ number, prize: entry.prize, cash: d.money, attempts: attempts - before });
    assert.equal(Camp.done(), number === 34);
    // --buy-heavy 按现金实付，不为购买借款或变卖。继续打到通关，检查提前买炮后还能否负担改车和维修。
    if (buyHeavy && !heavyPurchase && number < 20 && S.buyable('cannon_heavy') && d.money >= SA.buyPrice('cannon_heavy')) {
      const before = d.money;
      assert(S.buy('cannon_heavy'));
      heavyPurchase = { number, before, paid: before - d.money, after: d.money };
    }
    // 单跑主线，用来确认经济不依赖可选挑战的奖励或缴获。
    if (mainOnly) continue;
    // 同一进度新开的额外场依次打完，保证全程不靠后续解锁回头碾压。
    for (let extra; (extra = S.arenaEntries('side').find(x => x.next));) {
      build = fight(extra, number, build);
      sides++;
    }
  }
  assert.equal(sides, mainOnly ? 0 : 13);
  if (!mainOnly) assert.equal(Object.keys(d.uniqueClaims).length, 25);
  assert.equal(d.wins, 34 + sides);
  if (buyHeavy) assert(heavyPurchase, '第 20 场首胜赠送前始终买不起重炮');
  for (const id of Object.keys(SA.MODULES)) if (!SA.RETIRED[id] && !SA.isParkedPart(id)) assert(Camp.owns(id, 1) || sold.has(id), '实战通关未获得过 ' + id);
  return { seed, promotions, heavyPurchase, attempts, wins: d.wins, sides, refits, repairs, sold: [...sold], money: d.money, borrowed, debt: d.debt };
}
module.exports = { run };
if (require.main === module) {
  const args = process.argv.slice(2), seed = args.find(x => !x.startsWith('--'));
  console.log(run(seed === undefined ? undefined : Number(seed), args.includes('--main-only'), args.includes('--buy-heavy')));
}
