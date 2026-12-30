/* 赛事经济回归只运行内存存档，覆盖表现奖金、防重复领取、锁存、海选回顾与实际装配。 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');

function host() {
  const game = loadGame(), { SA } = game;
  SA.S.load(); SA.S.skipTutorial();
  SA.Battle.start = opts => { game.opts = opts; return true; };
  return game;
}
function settle(game, extra = {}) {
  const opts = game.opts;
  return game.SA.S.settleBattle({ mode: 'campaign', opts, replay: opts.replay, win: false,
    time: 90, playerVehicle: game.SA.V.clone(game.SA.S.d.vehicle), ...extra });
}
// 防护按舱前的真实装甲占格判定，不能只看耐久或车评。
function guarded(SA, vehicle) {
  const cabins = [], armor = [];
  SA.V.each(vehicle, (cell, r, c) => {
    const part = { r, c, ...SA.fp(cell.id) };
    if (SA.MODULES[cell.id].cockpit) cabins.push(part);
    if (['plate', 'armor', 'armor_heavy', 'buffer_armor'].includes(cell.id)) armor.push(part);
  });
  return cabins.every(cabin => armor.some(part => part.c >= cabin.c + cabin.w &&
    part.r < cabin.r + cabin.h && part.r + part.h > cabin.r));
}
// 只查近期交手的旧签时不应装配整池奇观和传奇车。当前三档都选普通商业车，无须用到这两种车谱。
function checkRecentSlots(SA) {
  const { S, V } = SA;
  const { fromAscii, showpiece } = V, saved = S.d.commercial;
  try {
    S.d.commercial = SA.RULES.league.commercial.map(rule => ({
      slot: rule.stages.length, recent: [rule.stages.length + rule.cars.length], pool: [],
      offset: 0.2, fraction: 0.5, goalRoll: 0.1,
    }));
    V.fromAscii = V.showpiece = () => assert.fail('查询旧签不应构造整车');
    assert.equal(S.arenaEntries('commercial').length, 3);
  } finally {
    V.fromAscii = fromAscii; V.showpiece = showpiece;
    S.d.commercial = saved;
  }
}
function run() {
  const game = host(), { SA } = game, { S, V } = SA;
  S.arenaEntries('commercial');
  checkRecentSlots(SA);
  // 跳过教程后的原型机只有枪炮。抽到高难签也不应要求它用普通履带一次撞毁三件。
  for (let i = 0; i < 16; i++) {
    S.d.commercial[0].goalRoll = i / 16;
    const { goals } = S.arenaEntries('commercial')[0];
    assert.equal(new Set(goals.map(g => g.goal)).size, 3);
    assert(!goals.some(g => g.goal.startsWith('ram') || g.goal === 'topple'));
  }
  let vehicles = 0;
  for (let tier = 0; tier < 3; tier++) for (let slot = 0; slot < 12; slot++) {
    S.d.commercial[tier] = { slot, pool: [], recent: [], offset: 0.2, fraction: 0.5, goalRoll: 0.1 };
    const offer = S.arenaEntries('commercial')[tier], stats = V.stats(offer.v);
    assert.equal(offer.rating, stats.rating, '商业赛报价与出战评分不一致');
    assert(stats.canDeploy && !stats.blocked.length && !V.issues(offer.v).length, `商业 ${tier}/${slot} 装配`);
    if (tier || stats.rating >= 110) assert(guarded(SA, offer.v), `商业 ${tier}/${slot} 裸舱`);
    vehicles++;
  }
  // 材料跟随不能把合法车变成超载车，全部七档材料和每个海选候选均用正式列表重建。
  const originalVehicle = V.clone(S.d.vehicle);
  S.d.vehicle = V.showpiece(SA.RULES.friendly.rigs.find(r => r.id === 'bull'));
  let offered = 0;
  for (let slot = 0; slot < 12; slot++) {
    for (const draw of S.d.commercial) draw.slot = slot;
    for (const entry of S.arenaEntries('commercial')) {
      assert.equal(new Set(entry.goals.map(g => g.goal)).size, 3);
      assert(!entry.goals.some(g => g.goal === 'ramTrack'));
      const topple = entry.goals.some(g => g.goal === 'topple');
      assert.equal(topple, SA.Battle.canScoopOver(S.d.vehicle, entry.v));
      if (topple) offered++;
    }
  }
  assert(offered > 0 && offered < vehicles, '铲车应仅在部分对局获得掀翻目标');
  S.d.vehicle = V.clone(originalVehicle);
  let materialVehicles = 0, qualifierCandidates = 0;
  S.d.commercial[1] = { slot: 1, pool: [], recent: [], offset: 0.5, fraction: 0.5, goalRoll: 0.1, target: 100 };
  const twin = S.arenaEntries('commercial')[1], twinStats = V.stats(twin.v);
  assert(twinStats.supply >= twinStats.demand && SA.Battle.stableVolley(twin.v, twinStats), '双管哨兵需要连续提升锅炉材质');
  for (let mt = 1; mt < SA.MATS.length; mt++) {
    V.each(S.d.vehicle, cell => { cell.mt = mt; cell.id = SA.materialId(cell.id, mt); cell.hp = V.maxHp(cell); });
    for (let tier = 0; tier < 3; tier++) for (let slot = 0; slot < 12; slot++) {
      S.d.commercial[tier] = { slot, pool: [], recent: [], offset: 0.2, fraction: 0.5, goalRoll: 0.1 };
      const entry = S.arenaEntries('commercial')[tier], stats = V.stats(entry.v);
      assert.equal(entry.rating, stats.rating, '换材料后商业赛评分不一致');
      assert(stats.canDeploy && !stats.blocked.length, `材料${mt} 商业${tier}/${slot}`);
      assert(stats.supply >= stats.demand && SA.Battle.stableVolley(entry.v, stats), `材料${mt} 商业${tier}/${slot} 供能与齐射稳定度`);
      if (tier || mt > 1 || stats.rating >= 110) assert(guarded(SA, entry.v));
      materialVehicles++;
    }
    for (const [round, rule] of SA.RULES.league.qualifiers.entries()) for (const draw of rule.pool) {
      S.d.camp.qualifiers = { wins: round, draws: Array(round).fill(null).concat(draw) };
      const entry = S.arenaEntries('qualifier').find(e => e.next), stats = V.stats(entry.v);
      assert(stats.canDeploy && !stats.blocked.length && guarded(SA, entry.v), `材料${mt} 海选${round}/${draw}`);
      qualifierCandidates++;
    }
  }
  S.d.vehicle = originalVehicle;
  S.d.camp.qualifiers = { wins: 0, draws: [] };
  // 票据覆盖全部目标的正反例；败局兑现后原签重试不能再领挑战奖金。
  const goals = {
    topple: { win: true, toppled: true },
    damage: { dealt: 25 },
    gun: { win: false, dealtParts: [{ id: 'mg_s', destroyed: true }] },
    intactGun: { win: true, dealtParts: [] },
    breakParts: { dealtParts: [{ id: 'plate', destroyed: true }] },
    quick: { win: true, time: 5 },
    blitz: { win: true, time: 1 },
    noLoss: { win: true, losses: [] },
    keepCool: { win: true, noOverheat: true },
    cockpitIntact: { win: true, flawless: true },
    forceSurrender: { win: true, surrendered: true },
    cleanSweep: { win: true, time: 1, losses: [] },
    ramDamage: { ram: { damage: 1000 } },
    ramPeak: { ram: { peak: 1000 } },
    ramParts: { ram: { broken: 5 } },
    ramForced: { ram: { forced: true } },
  };
  for (const [goal, result] of Object.entries(goals)) {
    S.d.commercialRecord = undefined;
    S.d.money = 0;
    S.arenaEntries('commercial')[0].start();
    S.d.commercialTicket.goals = [{ goal, goalValue: goal === 'quick' ? 25 : 1, bonus: 35 }];
    const before = S.d.money, out = settle(game, result);
    assert.equal(out.bonus, 35, goal);
    assert.equal(S.d.money, before + out.basePrize + 35);
    settle(game, result);
    assert.equal(S.d.money, before + out.basePrize + 35, goal + ' 重复结算');
    if (out.retryCommercial) {
      out.retryCommercial();
      assert.equal(settle(game, result).bonus, 0, goal + ' 重试重复领奖');
    }
    S.d.commercialRecord = undefined;
    S.arenaEntries('commercial')[0].start();
    S.d.commercialTicket.goals = [{ goal, goalValue: 1, bonus: 35 }];
    assert.equal(settle(game, { ...result, retreated: true }).bonus, 0, goal + ' 撤退领奖');
  }
  S.d.commercialRecord = undefined;
  S.arenaEntries('commercial')[0].start();
  S.d.commercialTicket.goals = [{ goal: 'ramDamage', goalValue: 25, bonus: 20 },
    { goal: 'quick', goalValue: 50, bonus: 20 }, { goal: 'noLoss', bonus: 35 }];
  const lost = settle(game, { ram: { damage: 25 } });
  assert.equal(lost.bonus, 20);
  lost.retryCommercial();
  const retry = settle(game, { win: true, taken: 0, time: 45, ram: { damage: 25 } });
  assert.equal(retry.bonus, 55);
  assert.equal(retry.earned.length, 2);
  // 高现金锁存后降资产不会解除；新海选首胜解除且提供缓冲。
  S.d.commercialRecord = { wins: 10, streak: 3, since: 3, progress: 3 };
  S.d.money = 5000;
  S.arenaEntries('commercial')[0].start();
  assert(!settle(game).retryCommercial, '触发拒接的败局不能靠重试绕过门槛');
  assert(S.arenaEntries('commercial').every(e => e.lock));
  S.d.money = 0;
  assert(S.arenaEntries('commercial').every(e => e.lock));
  // 固定一张独立车型签、两张关卡签，覆盖跨语言读档和赛后清空签号。
  S.d.camp.qualifiers.draws = ['qualifier_car_2', 4, 7];
  const rounds = [];
  for (let round = 0; round < 3; round++) {
    const entry = S.arenaEntries('qualifier').find(e => e.next);
    assert(entry && guarded(SA, entry.v));
    assert(V.stats(entry.v).canDeploy && !V.stats(entry.v).blocked.length);
    rounds.push({ name: entry.name, vehicle: JSON.stringify(entry.v) });
    entry.start();
    const ticket = S.d.qualifierTicket;
    assert.equal(ticket.goals.length, 1);
    ticket.goals = [{ goal: 'ramDamage', goalValue: 10, bonus: 30 }];
    const loss = settle(game, { ram: { damage: 20 } });
    assert.equal(loss.bonus, 30);
    assert.equal(S.arenaEntries('qualifier').find(e => e.next).bonus, 0);
    S.arenaEntries('qualifier').find(e => e.next).start();
    const win = settle(game, { win: true, ram: { damage: 20 } });
    assert.equal(win.bonus, 0);
    assert.equal(win.received.length, 1);
    assert(S.arenaEntries('commercial').every(e => !e.lock));
  }
  const q = S.d.camp.qualifiers;
  q.draws = [];
  for (const { stage } of q.history) {
    stage.name = '旧语言的赛名';
    stage.vehicle.name = '旧语言的车名';
  }
  const saved = JSON.stringify(q.history);
  V.each(S.d.vehicle, cell => { cell.mt = 2; cell.id = SA.materialId(cell.id, cell.mt); cell.hp = V.maxHp(cell); });
  const history = S.arenaEntries('qualifier');
  assert.equal(history.length, 3);
  for (const [round, entry] of history.entries()) {
    assert(entry.replay);
    assert.equal(entry.name, rounds[round].name);
    assert.equal(JSON.stringify(entry.v), rounds[round].vehicle);
    const state = JSON.stringify(S.d.inv), wins = S.d.wins;
    entry.start();
    assert.equal(game.opts.enemyName, entry.name);
    assert.equal(JSON.stringify(game.opts.enemyVehicle), rounds[round].vehicle);
    assert.notEqual(game.opts.enemyVehicle, entry.v);
    assert.equal(game.opts.aim, q.history[round].stage.aim);
    assert.equal(settle(game, { win: true }).basePrize, 10);
    entry.start();
    assert.equal(settle(game).basePrize, 0);
    assert.equal(JSON.stringify(S.d.inv), state);
    assert.equal(S.d.wins, wins);
    assert.equal(S.d.camp.qualifiers.wins, 3);
  }
  assert.equal(JSON.stringify(q.history), saved, '本地化回顾名称不应改写已胜快照');
  q.history[0].draw = 'qualifier_car_removed';
  q.history[1].draw = 999;
  for (const entry of S.arenaEntries('qualifier').slice(0, 2)) {
    assert.equal(entry.name, '旧语言的赛名');
    assert.equal(entry.v.name, '旧语言的车名');
  }
  S.d.camp.done = true;
  S.d.money = 99999;
  assert(S.arenaEntries('commercial').every(e => !e.lock), '通关后必须可商业参赛');
  return { vehicles, materialVehicles, qualifierCandidates, goals: Object.keys(goals).length, qualifierRounds: 3 };
}
if (require.main === module) console.log('赛事经济回归通过：' + JSON.stringify(run()));
module.exports = { run };
