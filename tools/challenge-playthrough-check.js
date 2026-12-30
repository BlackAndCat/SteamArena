// 从序战退场实打到终局。所有签位、改装、训练、维修和结算均走正式流程，不押注也不领随机缴获。
// 默认打满图册。--main-only 只打冠军和海选。--buy-heavy 在商店开放后提前全款购炮并实际装车。
'use strict';
const assert = require('node:assert/strict');
const { journey } = require('./balance/journey');
const { garage } = require('./balance/campaign-route');
const { laboratory } = require('./balance/duel');

/** 连续挑战必须用玩家输入。双 AI 固定基准刻意隔离存档专精，不能代替玩家从新档一路取得的成长。 */
function run(seed = 20261214, mainOnly = false, buyHeavy = false) {
  const j = journey({ drawSeed: seed, fightSeed: seed }), { lab } = j, { SA } = lab, { S, V, Camp } = SA;
  const { train, equip, prepareGauntlet } = garage(j), league = SA.RULES.league;
  const gauntlets = [];
  let gauntletAttempts = 0;
  const promotions = [], qualifiers = [], sold = new Set(), completed = new Set();
  let heavyPurchase, usedHeavy = false, sides = 0;
  assert.equal(S.d.money, 0);

  // 不把本次重打当作第二次首胜。不同尝试只改变可见目标、距离和按键，耗材照常计入下一局。
  function fight(stage, id, n) {
    const old = S.d.wins, before = S.d.battles, tier = Camp.maxMat();
    const policies = typeof stage === 'string' && stage.startsWith('side:')
      ? ['disarm', 'direct', 'aim', 'distance', 'standoff'] : ['aim', 'direct', 'disarm', 'distance', 'standoff'];
    j.play(stage, id, 15, i => ({
      // 长战另用按场次和尝试次数分开的种子流，插入四战不应挪动其余单挑的对照种子。
      seed: (seed + (S.d.battles - gauntletAttempts) * 1009 + (Number.isInteger(stage) || String(stage).startsWith('gauntlet:') ? n : 4) * 65537) >>> 0,
      policy: n === 16 && stage === 16 ? 'standoff' : n === 28 && stage === 28 && i < 3 ? 'disarm'
        : stage === 34 ? (mainOnly ? (i ? 'distance' : 'battery') : 'direct') : policies[i % policies.length],
      limit: 3600,
    }));
    const { ticket, car } = j.saves[id];
    if (heavyPurchase && car.cells.some(c => c[3] === 'cannon_heavy')) usedHeavy = true;
    assert.equal(S.d.wins, old + 1, '首胜既不能漏发也不能重复结算 ' + id);
    assert.equal(S.d.battles, j.attempts.length);
    assert.equal(j.attempts.at(-1).winner, 'p');
    if (Number.isInteger(stage)) {
      assert(!completed.has(n));
      completed.add(n);
      assert.equal(Camp.done(), n === 34);
      if (Camp.maxMat() > tier) promotions.push({ number: n, prize: ticket.prize, cash: S.d.money, attempts: S.d.battles - before });
    }
  }

  // 两次换装只回收已开放、可重新购入的普通余件。保留唯一件、驾驶舱和正式出售限制。
  function recycle(select) {
    const before = S.d.money, items = [];
    for (const key of Object.keys(S.d.inv)) {
      const { id, mt } = SA.parseKey(key);
      if (!select(id) || !S.buyable(id) || SA.isUnique(id) || SA.isCockpit(id)) continue;
      while (S.d.inv[key] && S.sellStockInfo(id, mt).ok) {
        assert(S.sellStock(id, mt) > 0);
        items.push(key); sold.add(id);
      }
    }
    j.post('sell', { items, amount: S.d.money - before });
  }

  // 女王仍按正式耐久出场。直冲路线先补齐六门中炮需要的材料，再按车间实际提供的统一洗点重新训练。
  function queenLoadout() {
    if (mainOnly) V.each(S.d.vehicle, c => {
      if (c.id === 'cannon' && c.mt === 5) assert(S.downgradeMaterial(c));
    });
    const v = V.clone(S.d.vehicle);
    for (let r = 4; r < 10; r++) v.body[r][12] = SA.newCell('cannon_m', SA.minMt('cannon_m'));
    j.assemble(v, v.hullId);
    if (mainOnly) {
      recycle(() => true);
      assert(S.buyMaterial('aether'));
      j.post('shop', { item: 'aether', count: 1 });
      assert(S.resetAllUpgrades());
      j.train({ dr_core: 5, steam: 2, mat_aether: 5, precision: 2, rapid: 5 });
    } else j.train({ mat_aether: 5 });
    j.upgrade(c => SA.isGun(c.id) || SA.isCockpit(c.id) || (!mainOnly && c.id === 'boss_core'), 6);
    // 直冲尚有四块钢。三块前甲一并升材，首尝试瞄舷炮，失利后改用拉距瞄车身，不变更对手或签位。
    if (mainOnly) j.upgrade(c => c.id === 'armor', 5);
  }

  // 海选既不替代冠军，也不开放同一轮的第二个对手。取签、读档和开战由 journey 逐次核对。
  for (const n of [1, 2, 3]) { equip(n); fight(n, 'camp-' + n, n); }
  train(4); equip(4);
  for (let r = 1; r <= league.qualifiers.length; r++) {
    const id = 'qualifier-' + r, before = S.d.battles;
    fight('qualifier', id, 4);
    assert.equal(S.d.camp.qualifiers.wins, r);
    assert.equal(Camp.crownWins(), 3);
    qualifiers.push({ round: r, opponent: j.saves[id].name, attempts: S.d.battles - before, seconds: j.attempts.at(-1).seconds });
  }
  assert(Camp.qualified());
  assert.equal(S.arenaEntries('qualifier').filter(e => e.replay).length, 3);
  assert.equal(new Set(S.d.camp.qualifiers.draws).size, 3);

  // 每章先揭晓荣誉组，再揭晓商业附加组，最后才是下一位冠军。原始编号不是解锁顺序。
  for (const [i, crown] of league.camp.entries()) {
    if (crown <= 3) continue;
    const optional = mainOnly ? [] : [...league.elite, ...league.extra].filter(n => n > league.camp[i - 1] && n < crown);
    for (const n of [...optional, crown]) {
      if (mainOnly && heavyPurchase && n === 28) {
        // 直冲没有支线现金。重炮已在上一战使用，换车后回收闲置的重炮和旧底盘，给六段履带留出升材预算。
        j.train({ ws_core: 1, wholesale: 1, sell: 1 }, 'workshop');
        assert(S.switchHull('royal_sovereign', 'empty'));
        recycle(id => ['cannon_heavy', 'mg_heavy', 'smoke_stack', 'siege_cannon', 'mg2', 'quad'].includes(id));
      }
      train(n); equip(n, !!heavyPurchase);
      if (n === 34) {
        if (!mainOnly) {
          assert.equal(Object.keys(S.d.uniqueClaims).length, 25);
          const missing = Object.keys(SA.MODULES).filter(id => !SA.MODULES[id].retired && !SA.isParkedPart(id) && !Camp.owns(id, 1));
          assert.deepEqual(missing, ['cannon_giant']);
        }
        queenLoadout();
      }
      fight(n, Camp.category(n) + '-' + n, n);
      const field = prepareGauntlet();
      if (field) {
        const crowns = Camp.crownWins(), attempts = j.attempts.length;
        fight(field, field, n);
        const last = j.attempts.at(-1), row = j.saves[field];
        assert.equal(row.ticket.board, 'camp');
        assert(Camp.mainGauntlet() === null && S.d.camp.gauntletWon[row.ticket.terrain]);
        assert.equal(Camp.crownWins(), crowns);
        assert(last.shots && last.enemies >= 2 && !last.timeout);
        gauntletAttempts += j.attempts.length - attempts;
        gauntlets.push({ after: n, field: row.ticket.terrain, attempts: j.attempts.length - attempts, seconds: last.seconds, prize: row.ticket.prize });
        // 过河用轻履带。下一场支线仍按本章普通参赛车配装，换回双炮也要结算车间报价。
        if (row.ticket.terrain === 'floe') equip(n, !!heavyPurchase);
      }
      if (buyHeavy && !heavyPurchase && n < 20 && S.buyable('cannon_heavy') && S.d.money >= SA.buyPrice('cannon_heavy')) {
        const before = S.d.money;
        assert(S.buy('cannon_heavy'));
        heavyPurchase = { number: n, before, paid: before - S.d.money, after: S.d.money };
        j.post('shop', heavyPurchase);
      }
      if (mainOnly) continue;
      for (let extra; (extra = SA.Side.entries().find(e => {
        const [ci, si] = SA.Side.find(e.key).ep.open.after.split(',').map(Number);
        return e.next && completed.has(SA.CAMPAIGN[ci].stages[si].challenge.number);
      }));) {
        fight('side:' + extra.key, 'side-' + extra.key, n);
        sides++;
      }
    }
  }
  assert.equal(completed.size, mainOnly ? 9 : 34);
  assert.equal(sides, mainOnly ? 0 : 13);
  assert.equal(Camp.crownWins(), 9);
  assert.equal(S.licenseLevel(), 5);
  assert.deepEqual(gauntlets.map(g => g.after), [10, 16, 22, 28]);
  assert.equal(S.d.wins, completed.size + sides + qualifiers.length + gauntlets.length);
  if (buyHeavy) assert(heavyPurchase && usedHeavy, '重炮必须在赠送前真实购买并投入战斗');
  if (!mainOnly) {
    assert.equal(Object.keys(S.d.uniqueClaims).length, 26);
    for (const id of Object.keys(SA.MODULES)) if (!SA.MODULES[id].retired && !SA.isParkedPart(id))
      assert(Camp.owns(id, 1), '实战通关未获得 ' + id);
  }
  const bills = j.ledger.filter(x => x.action === 'service');
  assert.equal(bills.length, j.attempts.length);
  for (const row of bills) {
    const t = j.saves[row.id].ticket;
    if (t.mode === 'side' || (t.qualifier == null && j.attempts.find(x => x.id === row.id).winner !== 'p'))
      assert.equal(row.repair, 0, row.id + ' 重试或支线收取维修费');
  }
  const probes = verifyActions(j);
  return { seed, qualifiers, promotions, gauntlets, heavyPurchase, attempts: j.attempts.length, probes, wins: S.d.wins, sides,
    repairs: bills.reduce((a, x) => a + x.repair, 0), refills: bills.reduce((a, x) => a + x.refill, 0),
    sold: [...sold], money: S.d.money, debt: S.d.debt };
}

/** 实战中有的敌车会在变招前被击毁。只从其原始入场档补测，额外战报不入账。 */
function verifyActions(j) {
  const lab = laboratory(), { SA } = lab, { V } = SA;
  let probes = 0;
  for (const [id, save] of Object.entries(j.saves)) {
    if (id.includes('-retry')) continue;
    const opts = save.ticket;
    const required = {
      charge: ['windup', 'rushIn', 'stepBack'], hook: ['reelIn'], winch: ['drawHook', 'reelIn', 'regroup'], siege: ['bombard'],
      salvo: ['volley', 'regroup'], broadside: ['regroup', 'volley'], engine: ['volley', 'regroup'], pursuit: ['jetClose'],
      bastion: ['windup', 'fire', 'reload'], guard: ['brace'], duelist: V.stats(opts.enemyVehicle).byId.leg_spring ? ['jump', 'land'] : ['footwork'],
      cathedral: ['bombard', 'secondPhase', 'rushIn'], queen: ['windup', 'reload', 'secondPhase', 'rushIn'],
    };
    const actions = required[opts.tactic] || [];
    const trials = j.attempts.filter(x => x.id === id || x.id.startsWith(id + '-retry'));
    const missing = () => actions.filter(key => !trials.some(r => r.enemyEvents[key]));
    for (const policy of ['aim', 'direct', 'distance', 'standoff', 'disarm']) {
      if (!missing().length) break;
      lab.load(save.snapshot);
      const { record } = lab.fight(opts, trials[0].seed + 100 * (1 + probes), policy, { quiet: true, limit: 3600 });
      assert.notEqual(record.winner, 'open', id + ' 动作补测未决');
      trials.push(record); probes++;
    }
    assert.deepEqual(missing(), [], id + ' 未触发必要动作');
  }
  return probes;
}
module.exports = { run };
if (require.main === module) {
  const args = process.argv.slice(2), seed = args.find(x => !x.startsWith('--'));
  console.log(run(seed === undefined ? undefined : Number(seed), args.includes('--main-only'), args.includes('--buy-heavy')));
}
