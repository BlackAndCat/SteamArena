// 在空存档按顺序打完全程。战斗结果直接来自规则模拟，首胜之外不领随机缴获或押注。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { reference } = require('./fixed-balance');

function run(seed = 20261214, mainOnly = false, buyHeavy = false) {
  const { SA, context } = loadGame();
  // 海选抽签与战斗种子分别固定，便于在相同赛程下复查经费与难度。
  let drawSeed = seed >>> 0;
  context.Math = Object.create(Math);
  context.Math.random = () => ((drawSeed = (Math.imul(drawSeed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const { S, V, Battle, Camp } = SA;
  S.load();
  // 序战车在退场时拆散，正式首战从四件库存和零金币开始，不能沿用演示车的启动资金。
  assert(S.finishOpeningDuel());
  const d = S.d;
  assert.equal(d.money, 0);
  const promotions = [];
  const qualifiers = [];
  let opts, heavyPurchase, lastFight, attempts = 0, sides = 0, repairs = 0, refills = 0, refits = 0, borrowed = 0, probes = 0;
  const sold = new Set();
  // 拦下画面入口，保留正式列表选中的对手、场地、倍率、重打标志和奖励。
  Battle.start = o => { opts = o; };
  function pay(cost, needed = {}) {
    // 银行关闭期间只出售本次装车不用、且以后能正常补购的旧库存，按正式卖价筹款。
    if (cost > d.money && !Camp.has('bank')) for (const key of Object.keys(d.inv)) {
      const { id, mt } = SA.parseKey(key);
      if (needed[id] || !S.buyable(id) || SA.isUnique(id) || SA.isCockpit(id)) continue;
      while (cost > d.money && d.inv[key] > 0) {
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
    const target = reference(SA, number, variant, mainOnly);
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
      if (target.body[8][7]?.id === 'cannon' || target.body[8][7]?.id === 'cannon_m')
        target.body[8][7] = SA.newCell('cannon_s', target.body[8][7].mt || 2);
      target.side[8][7] = SA.newCell('autoloader', 2);
    }
    // 直冲冠军时保留直射炮，攒够全款再换重炮，不能假定去过赠送重炮的运煤列车。
    if (mainOnly && !variant && number >= 21 && !heavyPurchase) {
      const gun = target.body[8][10];
      target.body[8][10] = SA.newCell('cannon', gun.mt);
    }
    // 直冲重炮路线沿用码头赛赢来的三组钢四足，节省五条新履带的补购与升材费用。
    if (mainOnly && heavyPurchase && !variant && number >= 22) {
      target.body[10].fill(null);
      for (const c of [3, 7, 11]) target.body[10][c] = SA.newCell('quad', 4);
    }
    // 单人驾驶舱集中装填一门主炮，不带无法同时操控的副武器。
    if (mainOnly && number >= 15 && number < 22 && variant) {
      target.body[6][8] = null;
      target.body[6][10] = null;
      target.side[6][6] = SA.newCell('autoloader', 3);
      target.arenaStyle = 'kite';
    }
    // 公爵首胜已经领取四人联合驾驶舱，铁甲圣堂前主动换上，才带回多组武器。
    if (mainOnly && number >= 22 && number < 24) {
      target.body[8][7] = SA.newCell('tank_tall', 4);
      target.body[6][3] = SA.newCell('cockpit', 4);
    }
    if (mainOnly && number === 10) {
      const low = V.fromCells('单人低矮炮车', [
        [0,10,3,'track',2,0], [0,10,5,'track',2,0], [0,10,7,'track',2,0], [0,10,9,'track',2,0],
        [0,8,3,'tank_tall',2,0], [0,9,4,'helmet',2,0], [0,8,4,'plate',2,0],
        [0,8,5,'boiler',2,0], [0,8,7,'tank_tall',2,0], [0,8,8,'tank_tall',2,0], [0,8,9,'cannon_s',2,0], [1,8,9,'autoloader',2,0],
      ]);
      target.body = low.body; target.side = low.side;
      target.arenaStyle = variant ? 'rush' : 'kite';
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
    // 直冲时四足已经够载重，先保住驾驶舱和迎弹面，再升火力。全收集路线仍先补底盘。
    const priority = ({ cell }) => {
      if (mainOnly && number >= 16 && number < 28) {
        if (SA.isCockpit(cell.id) || cell.id === 'armor_heavy') return 3;
        return SA.isWeapon(cell.id) ? 2 : Number(cell.id === 'boiler');
      }
      if (mainOnly && heavyPurchase && !variant && number >= 28 && (SA.isCockpit(cell.id) || cell.id === 'cannon_heavy')) return 3;
      return SA.MODULES[cell.id].layer === 'chassis' ? 2 : Number(SA.isWeapon(cell.id));
    };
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
    const observed = new Set();
    for (let i = 0; i < 15; i++) {
      // 全收集对照三败后换一次。直冲和购炮路线每三败可再换装，照常付费，共试十五次。
      if (i === 3 || ((heavyPurchase || mainOnly) && i > 3 && i % 3 === 0)) {
        build = assemble(number, 1 - build.variant);
        refits++;
      }
      // 每次重试都是独立出战。不能沿用上一局的参数，否则会按重复战报拦截结算。
      opts = null;
      entry.start();
      assert(opts && !opts.replay && opts.contract === d.battles, entry.name + ' 未取得本局出战信息');
      const match = { p: V.clone(d.vehicle), e: opts.enemyVehicle, supplies: S.supplies(),
        pStyle: build.style, pAim: 0.8, eStyle: opts.style, eAim: opts.aim, eBoss: opts.boss, eTactic: opts.tactic,
        eStatMultipliers: opts.statMultipliers, terrain: opts.terrain, bounds: opts.bounds,
        stageKey: opts.stageKey, mode: opts.mode,
        seed: seed + number * 1000 + i, returnVehicle: true, raceReport: opts.qualifier != null || opts.commercial === true };
      const result = Battle.simulate(match);
      assert.notEqual(result.winner, 'open', entry.name + ' 观察上限未决，未结算，种子 ' + match.seed);
      lastFight = { winner: result.winner, seconds: result.t, playerRating: V.stats(d.vehicle).rating,
        enemyRating: V.stats(opts.enemyVehicle).rating, cash: d.money, dealt: result.pDealt, received: result.eDealt };
      attempts++;
      for (const [key, count] of Object.entries(result.events.e)) if (count) observed.add(key);
      const win = result.winner === 'p', draw = result.winner === 'draw';
      const before = d.debt;
      S.settleBattle({ mode: opts.mode, opts, enemyName: entry.name, prize: opts.prize, win, draw,
        playerVehicle: result.playerVehicle, consumption: result.consumption, survivors: [], time: result.t, ram: result.ram, dealtParts: result.dealtParts });
      const hurt = [];
      V.each(d.vehicle, cell => { if (cell.hp < V.maxHp(cell)) hurt.push(cell); });
      const fee = win && opts.victoryRepairFree ? 0 : hurt.reduce((sum, cell) => sum + S.repairCost(cell), 0);
      if (!win || opts.mode === 'side') {
        if (opts.qualifier == null) assert.equal(fee, 0, entry.name + ' 重试产生维修费');
        assert.equal(d.debt, before, entry.name + ' 重试产生利息');
      }
      const refill = S.supplies()?.cost || 0;
      pay(fee + refill); repairs += fee; refills += refill; S.repairCells(hurt, true);
      const repay = Math.min(d.debt, d.money);
      if (repay) S.repay(repay);
      if (!win) continue;
      // 只认实际发生的动作。双足必须落地，鱼叉必须连绳，阶段车必须在变招后有冲刺。
      const required = {
        charge: ['windup', 'rushIn', 'stepBack'], hook: ['reelIn'], winch: ['drawHook', 'reelIn', 'regroup'], siege: ['bombard'],
        salvo: ['volley', 'regroup'], broadside: ['regroup', 'volley'], engine: ['volley', 'regroup'], pursuit: ['jetClose'],
        bastion: ['windup', 'fire', 'reload'], guard: ['brace'], duelist: V.stats(opts.enemyVehicle).byId.leg_spring ? ['jump', 'land'] : ['footwork'],
        cathedral: ['bombard', 'secondPhase', 'rushIn'], queen: ['windup', 'reload', 'secondPhase', 'rushIn'],
      };
      // 重炮可能直接击毁驾驶舱，阶段车没机会变招。另用同一套出战车取样验证，不结算、不改变通关统计。
      // 女王最后一份样本采用较低瞄准精度，让真实弹道先打到护甲，核对累计承伤后的二阶段。
      const actions = required[opts.tactic] || [];
      for (let j = 1; j <= 4 && actions.some(action => !observed.has(action)); j++) {
        const replay = Battle.simulate({ ...match, seed: match.seed + 100 * j,
          ...(opts.tactic === 'queen' && j === 4 ? { pAim: 0.35 } : {}) });
        probes++;
        for (const [key, count] of Object.entries(replay.events.e)) if (count) observed.add(key);
      }
      for (const action of actions) assert(observed.has(action), entry.name + ' 未触发 ' + action);
      return build;
    }
    assert.fail(entry.name + ' 连续尝试未能通过 ' + JSON.stringify(lastFight));
  }

  for (let number = 1; number <= 34; number++) {
    // 三场教程之后独立打完海选，不借用冠军首胜或可选挑战来替代晋级资格。
    if (number === 4) {
      assert.equal(Camp.crownWins(), 3);
      for (let round = 0; round < SA.RULES.league.qualifiers.length; round++) {
        const entry = S.arenaEntries('qualifier')[0], before = attempts, wins = d.wins;
        assert(entry && entry.rank === round + 1);
        const build = assemble(4, 0);
        fight(entry, 4, build);
        assert.equal(d.camp.qualifiers.wins, round + 1, '真实海选胜利未推进');
        assert.equal(d.wins, wins + 1);
        assert.equal(Camp.crownWins(), 3, '海选不能代领冠军首胜');
        qualifiers.push({ round: round + 1, opponent: entry.name, rating: entry.rating, prize: entry.prize,
          attempts: attempts - before, seconds: lastFight.seconds });
      }
      assert(Camp.qualified());
      assert.equal(S.arenaEntries('qualifier').filter(entry => entry.replay).length, 3);
      assert.equal(new Set(d.camp.qualifiers.draws).size, 3, '海选不应重复抽同一对手');
    }
    const mode = Camp.category(number);
    if (mainOnly && mode !== 'camp') continue;
    const entry = S.arenaEntries(mode).find(x => x.next && x.number === number);
    assert.equal(entry.number, number);
    const before = attempts, tier = Camp.maxMat();
    const useHeavy = heavyPurchase && (number <= 20 || mainOnly);
    let build = fight(entry, number, assemble(number, number < 4 || useHeavy || (mainOnly && number === 10) ? 0 : 1));
    // 记录每次晋级后可用于下一次改装的实际现金，已扣除本次换车、升材、修复和还款。
    assert(Number.isFinite(d.money) && d.money >= 0, '现金异常：' + number);
    if (Camp.maxMat() > tier) promotions.push({ number, prize: entry.prize, cash: d.money, attempts: attempts - before });
    assert.equal(Camp.done(), number === 34);
    // --buy-heavy 按现金实付，不为购买借款或变卖。继续打到通关，检查提前买炮后还能否负担改车和维修。
    if (buyHeavy && !heavyPurchase && (number < 20 || (mainOnly && number < 34)) && S.buyable('cannon_heavy') && d.money >= SA.buyPrice('cannon_heavy')) {
      const before = d.money;
      assert(S.buy('cannon_heavy'));
      heavyPurchase = { number, before, paid: before - d.money, after: d.money };
    }
    // 单跑主线，用来确认经济不依赖可选挑战的奖励或缴获。
    if (mainOnly) continue;
    // 整条路线按原车战力顺序验收。支线可以提前挑，但本次到达作者指定的推荐对手后再上场。
    const recommended = e => {
      const [ci, si] = SA.Side.find(e.key).ep.open.after.split(',').map(Number);
      return SA.CAMPAIGN[ci].stages[si].challenge.number <= number;
    };
    for (let extra; (extra = SA.Side.entries().find(x => x.next && recommended(x)));) {
      build = fight(extra, number, build);
      sides++;
    }
  }
  assert.equal(sides, mainOnly ? 0 : 13);
  if (!mainOnly) assert.equal(Object.keys(d.uniqueClaims).length, 25);
  assert.equal(d.wins, (mainOnly ? 9 : 34 + sides) + qualifiers.length);
  if (buyHeavy) assert(heavyPurchase, '第 20 场首胜赠送前始终买不起重炮');
  if (!mainOnly) for (const id of Object.keys(SA.MODULES)) if (!SA.RETIRED[id] && !SA.isParkedPart(id)) assert(Camp.owns(id, 1) || sold.has(id), '实战通关未获得过 ' + id);
  return { seed, qualifiers, promotions, heavyPurchase, attempts, probes, wins: d.wins, sides, refits, repairs, refills, sold: [...sold], money: d.money, borrowed, debt: d.debt };
}
module.exports = { run };
if (require.main === module) {
  const args = process.argv.slice(2), seed = args.find(x => !x.startsWith('--'));
  console.log(run(seed === undefined ? undefined : Number(seed), args.includes('--main-only'), args.includes('--buy-heavy')));
}
