// 在空存档按顺序打完全程。战斗结果直接来自规则模拟，首胜之外不领随机缴获或押注。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { reference } = require('./fixed-balance');

function run() {
  const { SA } = loadGame();
  const { S, V, Battle, Camp } = SA;
  S.load();
  const d = S.d;
  let opts, attempts = 0, sides = 0, repairs = 0;
  // 拦下画面入口，保留正式列表选中的对手、场地、倍率、重打标志和奖励。
  Battle.start = o => { opts = o; };
  function pay(cost) {
    if (cost > d.money && Camp.has('bank')) S.borrow(cost - d.money);
    assert(d.money >= cost, `第 ${d.wins + 1} 场经费不足，余 ${d.money}，需 ${cost}，已欠 ${d.debt}`);
    S.payAmount(cost);
  }

  // 用真实库存组装；可购件按店价补足，每次升材均支付费用并扣除对应稀有锭。
  function assemble(number, variant) {
    const target = reference(SA, number, variant);
    const plan = S.Blueprints.plan(V.layout(target));
    assert(!plan.blocked.length, plan.blocked.join('、'));
    for (const id in plan.buy) assert(S.buyable(id), `#${number} 未开放 ${id}`);
    pay(plan.cost);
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
    return target.arenaStyle;
  }

  function fight(entry, number, style) {
    entry.start();
    assert(opts && !opts.replay);
    const observed = new Set();
    for (let i = 0; i < 15; i++) {
      const result = Battle.simulate({ p: d.vehicle, e: opts.enemyVehicle,
        pStyle: style, pAim: 0.8, eStyle: opts.style, eAim: opts.aim, eBoss: opts.boss, eTactic: opts.tactic,
        eStatMultipliers: opts.statMultipliers, terrain: opts.terrain, bounds: opts.bounds,
        seed: 20261214 + number * 1000 + i, returnVehicle: true });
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
      return;
    }
    assert.fail(entry.name + ' 连续尝试未能通过');
  }

  for (let number = 1; number <= 34; number++) {
    const entry = S.arenaEntries('camp').find(x => x.next);
    assert.equal(entry.number, number);
    const style = assemble(number, number < 4 ? 0 : 1);
    fight(entry, number, style);
    assert.equal(Camp.done(), number === 34);
    // 同一进度新开的额外场依次打完，保证全程不靠后续解锁回头碾压。
    for (let extra; (extra = S.arenaEntries('side').find(x => x.next));) {
      fight(extra, number, style);
      sides++;
    }
  }
  assert.equal(sides, 13);
  assert.equal(Object.keys(d.uniqueClaims).length, 23);
  assert.equal(d.wins, 47);
  for (const id of Object.keys(SA.MODULES)) if (!SA.RETIRED[id]) assert(Camp.owns(id, 1), '实战通关缺失 ' + id);
  return { attempts, wins: d.wins, sides, repairs, money: d.money, debt: d.debt };
}
module.exports = { run };
if (require.main === module) console.log(run());
