// 真实经济通关路线。每次购买、训练、升材和赛后整备均调用正式接口，保留全部失败和入场快照。
'use strict';
const assert = require('node:assert/strict');
const { reference } = require('../fixed-balance');
const { journey, vehicle } = require('./journey');

/** 连续挑战和成长抽样都从同一份手工蓝图报价。只改变真实库存和点数，不改固定对打基准车。 */
function garage(j) {
  const { SA } = j.lab, { S, V, Camp } = SA;

  // 固定训练顺序。不能购买时保留现有点数，后段预留15点供以太材料资格。
  function train(n) {
    const target = n < 10 ? { dr_core: 4, steam: 3 } : { dr_core: 5, steam: 5, precision: 5,
      rapid: 5, armor: 5, mat_wootz: 3, emergency_vent: 3, siege: 2, surge_fire: 3, hull_fort: 3 };
    const bought = {};
    for (const [id, level] of Object.entries(target))
      while (S.upgradeLevel('driver', id) < level && (n < 28 || S.d.upgradePoints > 15) && S.buyUpgrade('driver', id))
        bought[id] = S.upgradeLevel('driver', id);
    if (Object.keys(bought).length) j.post('train', { stage: n, branch: 'driver', levels: bought });
  }

  // 手工路线蓝图只提供摆放与目标材质，实物全部由报价、库存和合法升材得到。
  function equip(n, heavy = false) {
    let cells, target;
    if (n <= 6) target = reference(SA, n <= 3 ? n : 4, n <= 3 ? 1 : 0, true);
    else if (n < 10) cells = [[10,5,'track'],[10,7,'track'],[10,9,'track'],[8,5,'boiler'],[8,7,'tank_tall'],
      [9,8,'helmet'],[8,8,'plate'],[7,8,'plate'],[7,7,'tank_s'],[8,9,'cannon']];
    else if (n === 10) cells = [[10,3,'track'],[10,5,'track'],[10,7,'track'],[10,9,'track'],
      [8,3,'tank_tall'],[9,4,'helmet'],[8,4,'plate'],[7,4,'plate'],[8,5,'boiler'],[8,7,'tank_tall'],[8,8,'tank_tall'],[8,9,'cannon_s']];
    else if (n < 23) cells = [[10,4,'track'],[10,6,'track'],[10,8,'track'],[10,10,'track'],
      [8,4,'boiler'],[8,6,'boiler'],[8,8,'tank_tall'],[9,9,'helmet'],[8,9,'plate'],[7,9,'plate'],
      [6,9,'plate'],[6,8,'tank_tall'],[8,10,'cannon'],[6,10,'cannon']];
    else cells = [[10,2,'track'],[10,4,'track'],[10,6,'track'],[10,8,'track'],[10,10,'track'],[10,12,'track'],
      [8,2,'boiler'],[6,2,'boiler'],[8,4,'tank_tall'],[6,4,'condenser'],[8,5,'water'],[8,7,'water'],
      [6,5,'boiler'],[6,7,'water'],[8,9,'cockpit'],[8,11,'armor'],[6,11,'armor'],[4,11,'armor'],
      [4,10,'boss_core'],[8,12,'cannon'],[6,12,'cannon'],[4,12,'cannon']];
    if (cells) target = V.fromCells(S.d.vehicle.name, cells.map(([r,c,id]) => [0,r,c,id,SA.minMt(id),0]));
    // 公爵之后才开放重炮。提前实购路线用上层炮位试装，直冲未拿到的测距仪不列入采购。
    if (heavy && n > 16 && n <= 22) {
      // 纳尔逊型才允许重炮，按其最低编制补满八段履带和第四块装甲。
      for (const c of [0, 2, 12, 14]) target.body[10][c] = SA.newCell('track', 1);
      target.body[6][7] = SA.newCell('plate', 1);
      target.body[6][10] = SA.newCell('cannon_heavy', 4);
    }
    if (n >= 23 && S.buyable('rangefinder')) target.side[4][11] = SA.newCell('rangefinder', SA.minMt('rangefinder'));
    const desired = [];
    V.each(target, (cell, r, c, layer) => desired.push({ r, c, layer, mt: n === 10 ? 2 : n <= 6 ? cell.mt :
      SA.isWeapon(cell.id) || SA.isCockpit(cell.id) ? Math.min(n >= 23 ? 5 : n > 10 ? 4 : SA.minMt(cell.id), Camp.maxMat()) :
      ['armor','plate'].includes(cell.id) && n > 10 ? Math.min(4,Camp.maxMat()) : cell.id === 'track' && n >= 23 ? 3 : SA.minMt(cell.id) }));
    // 车体选型按目标材质验算承重和供能，真正的采购与升级仍由后续正式接口支付。
    for (const p of desired) {
      const cell = target[p.layer][p.r][p.c];
      cell.mt = p.mt; cell.hp = V.maxHp(cell, target);
    }
    const hull = S.d.hulls.unlocked.find(id => {
      const v = V.clone(target); V.assignHull(v,id);
      return V.checkHullStrict(v).ok && V.stats(v).canDeploy;
    });
    assert(hull, '当前解锁车体装不下路线构筑 ' + n);
    V.assignHull(target, hull);
    if (S.d.vehicle.hullId !== hull) assert(S.switchHull(hull, 'empty'));
    const plan = S.Blueprints.plan(V.layout(target), { keepHull: true });
    assert(!plan.blocked.length, plan.blocked.join('、'));
    for (const id of Object.keys(plan.buy)) assert(S.buyable(id), '本阶段不能购买 ' + id);
    j.pay(plan.cost); assert(S.Blueprints.applyPlan(plan));
    j.post('assemble', { stage:n, cost:plan.cost, purchases:plan.buy });
    desired.sort((a,b) => {
      const rank = x => { const c = S.d.vehicle[x.layer][x.r][x.c]; return SA.isCockpit(c.id) ? 3 : SA.isWeapon(c.id) ? 2 : 1; };
      return rank(b)-rank(a);
    });
    for (const p of desired) {
      const cell = S.d.vehicle[p.layer][p.r][p.c];
      while ((cell.mt || 1) < p.mt) {
        const u = S.matUpInfo(cell);
        if (!u.ok || u.cost > S.d.money - 100) break;
        j.pay(u.cost); assert(S.upgradeMaterial(cell,u));
      }
    }
    j.post('material', { stage:n, vehicle:vehicle(SA) });
  }

  // 决赛首败后按同一预算改装，六门中炮沿用原车承重、供能与三块前甲。
  function refitFinal() {
    const v = V.clone(S.d.vehicle);
    for (let r = 4; r < 10; r++) v.body[r][12] = SA.newCell('cannon_m', SA.minMt('cannon_m'));
    j.assemble(v, v.hullId);
    j.train({ mat_aether: 5 });
    j.upgrade(c => SA.isGun(c.id) || SA.isCockpit(c.id) || c.id === 'boss_core', 6);
  }
  // 主赛程车体仍按实际采购与库存换装。广场用下一章双炮，流冰河改回轻车并强化履带。
  function prepareGauntlet() {
    const row = Camp.mainGauntlet();
    if (!row) return null;
    if (row.field === 'parade') equip(11);
    if (row.field === 'floe') {
      equip(7);
      j.upgrade(cell => cell.id === 'track', 3);
    }
    return 'gauntlet:' + row.field;
  }
  return { train, equip, refitFinal, prepareGauntlet };
}

/** 固定种子驱动一条路线。预期的重试耗尽记为卡点，断言和编程错误继续抛出。 */
function campaign(seed = 20261227) {
  assert(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, '路线种子须为非负32位整数');
  const j = journey({ drawSeed: seed, fightSeed: seed }), { lab } = j, { SA } = lab, { S, Camp } = SA;
  const { train, equip, refitFinal, prepareGauntlet } = garage(j);
  let blocked = null, error = null;
  function play(stage, id, mandatory = true, limit = 12) {
    // 穿插签与挂靠它的主赛共用场号，和单步进度器保持同一套种子。
    const number = Number.isInteger(stage) ? stage : stage === 'qualifier' ? 4 : Camp.mainGauntlet().mainAfter;
    const choose = attempt => ({ seed: (seed + S.d.battles * 1009 + number * 65537) >>> 0,
      policy: number === 16 ? 'standoff' : ['aim', 'direct', 'distance', 'standoff'][attempt % 4], limit: 3600 });
    try { j.play(stage, id, limit, choose); return true; }
    catch (cause) {
      if (cause.message !== '未能通过 ' + id) throw cause;
      if (mandatory) { blocked = id; error = cause.message; }
      return false;
    }
  }
  // 同一条路线按正式顺序获取资格。荣誉赛可选，未能通过时继续尝试下一张已开放的签。
  let current;
  try {
    for (const n of [1, 2, 3]) {
      current = 'camp-' + n;
      equip(n);
      if (!play(n, current)) return finish();
    }
    current = 'qualifier-1';
    train(4);
    equip(4);
    for (let i = 1; i <= SA.RULES.league.qualifiers.length; i++) {
      current = 'qualifier-' + i;
      if (!play('qualifier', current)) return finish();
    }
    for (let n = 6; n <= 34; n++) {
      const mode = Camp.category(n);
      if (mode === 'extra') continue;
      current = mode + '-' + n;
      train(n);
      equip(n);
      if (n !== 34) {
        if (!play(n, current, mode === 'camp') && mode === 'camp') return finish();
        const field = prepareGauntlet();
        if (field) {
          current = field;
          if (!play(field, field)) return finish();
        }
        continue;
      }
      if (play(n, 'camp-34-normal', false, 1)) break;
      current = 'camp-34-invested';
      refitFinal();
      if (!play(n, current)) return finish();
    }
    assert.equal(Camp.crownWins(), SA.RULES.league.camp.length, '终点缺少冠军签位');
  } catch (cause) {
    // 将预算和升级资格不足记在对应进度上。读档、票据和车辆等校验错误仍应终止测试。
    if (!/^余额不足 |^技能点或前置不足 |^不能升材 |^观察上限未决 /.test(cause.message)) throw cause;
    blocked = current;
    error = cause.message;
  }
  function finish() {
    const steps = j.attempts.map(({ id, seed, winner, seconds, timeout, why, policy }) => {
      const { stage, mode, name } = j.saves[id];
      return { id, stage, mode, name, seed, winner, seconds, timeout, why, policy };
    });
    return { seed, blocked, error, crowns: Camp.crownWins(), steps, ledger: j.ledger, saves: j.saves, attempts: j.attempts };
  }
  return finish();
}
module.exports = { campaign, garage };
