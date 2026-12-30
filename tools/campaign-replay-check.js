/*
 * 战役重打回归：从真实关卡入口启动，经过战斗结束回调，再走存档结算。
 * 只替换画面接口；重打标记、战斗结果和进度更新都使用生产代码，避免手造结果掩盖接口漏字段。
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./evolve');

/** 捕获正式战斗结果；胜负由现有战斗接口触发，不直接调用战役通关作为结算。 */
function runtime() {
  const { SA, context } = loadGame();
  // 用隔离内存存档验证海选抽签跨重载保留。
  const memory = new Map();
  context.localStorage = { getItem: k => memory.get(k) || null, setItem: (k, v) => memory.set(k, v) };
  let api, result;
  SA.BattleView = { create(value) {
    api = value;
    return {
      start: opts => api.startState(opts), gameSpeed: () => 1, teardown() {}, emit() {},
      presentResult(data) { result = data; },
    };
  } };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/battle.js'), 'utf8'), context);
  SA.go = () => {};
  function play(entry, outcome) {
    result = null;
    entry.start();
    const B = SA.Battle.debug.B;
    // 每局都留下真实战斗副本损伤，确保重打结算没有把战损写回存档。
    SA.V.each(B.p.v, cell => { cell.hp = Math.max(1, cell.hp - 1); });
    if (outcome === 'draw') { B.draw = '回归夹具平手'; B.ending = SA.K.BATTLE.ENDING_TIME; }
    else api.kill(outcome === 'win' ? B.e : B.p, '回归夹具判负');
    for (let i = 0; i < 600 && !B.done; i++) {
      api.step(1 / 60);
      if (B.awaitingResult) api.skipResult();
    }
    assert(result, '战斗结束未生成正式结算结果');
    return { result, settlement: SA.S.settleBattle(result) };
  }
  return { SA, play };
}

/** 常规重打只允许更新新闻和实耗煤水；其余资产和统计不变。 */
function snapshot(SA) {
  const saved = JSON.parse(JSON.stringify(SA.S.d));
  delete saved.news;
  delete saved.supplies;
  // 商业赛轮换记录单独检查，不属于首胜进度或资产。
  delete saved.commercial;
  return saved;
}

// 直接判负的胜局很短，没有击破敌方零件，也没有己方掉件。按开赛时的目标单独核算现金奖励。
function goalBonus(entry, result) {
  if (!result.win || result.draw) return 0;
  const achieved = ['intactGun', 'quick', 'unhurt', 'blitz', 'noLoss', 'cleanSweep'];
  if (result.noOverheat) achieved.push('keepCool');
  if (result.flawless) achieved.push('cockpitIntact');
  return entry.goals.reduce((sum, g) =>
    sum + (!g.claimed && g.rewardKind !== 'part' && achieved.includes(g.goal) ? g.bonus : 0), 0);
}

function run() {
  const { SA, play } = runtime();
  const total = 9; // 三场教程和六次晋级，原关卡坐标保留作稳定身份。
  let replayCases = 0;
  for (const scenario of [
    { name: '刚通过第一关', completed: 1 },
    { name: '已进入后续章节', completed: 7 },
    { name: '全部通关', completed: total },
  ]) {
    SA.S.reset();
    require('./qualifier-fixture').advance(SA, scenario.completed);
    // 未还贷款和已下注也不能被重打计息、兑现或清空。
    SA.S.d.debt = 100;
    SA.S.d.bet = { amount: 10, odds: 2 };
    const before = snapshot(SA);
    for (const outcome of ['win', 'loss', 'draw']) for (let repeat = 0; repeat < 3; repeat++) {
      const entry = SA.S.arenaEntries('camp')[0];
      assert(entry.replay && !entry.lock, `${scenario.name} 没有生成可重打入口`);
      const { result, settlement } = play(entry, outcome);
      const after = snapshot(SA), label = `${scenario.name}重打 ${outcome} 第 ${repeat + 1} 次`;
      assert.deepStrictEqual(after.camp, before.camp, `${label} 改变了进度或解锁`);
      assert.deepStrictEqual(after, before, `${label} 改变了经济、库存、战损或统计`);
      assert.strictEqual(result.replay, true, `${label} 的战斗结果丢失重打标记`);
      assert.strictEqual(settlement.pre.length, 0, `${label} 发放了缴获或解锁`);
      const stock = JSON.stringify(SA.S.supplies());
      SA.S.settleBattle({ ...result });
      assert.equal(JSON.stringify(SA.S.supplies()), stock, `${label} 重复结算扣了两次煤水`);
      replayCases++;
    }
  }

  // 未完成关卡仍按正常战役结算：失败 / 平手不推进，首次胜利逐关解锁并能跨章。
  for (const outcome of ['loss', 'draw']) {
    SA.S.reset();
    const before = snapshot(SA).camp;
    play(SA.S.arenaEntries('camp')[0], outcome);
    assert.deepStrictEqual(snapshot(SA).camp, before, `首次挑战 ${outcome} 推进了战役`);
  }
  SA.S.reset();
  for (let i = 0; i < SA.CAMPAIGN[0].stages.length; i++) {
    const entry = SA.S.arenaEntries('camp').find(row => row.next);
    const before = snapshot(SA);
    const { result, settlement } = play(entry, 'win');
    assert.strictEqual(result.replay, false, '首次挑战被标为重打');
    assert.strictEqual(SA.S.d.money, before.money + entry.prize, '首次通关没有发放正常奖金');
    assert.strictEqual(SA.S.d.wins, before.wins + 1, '首次通关没有记录胜利');
    assert(settlement.pre.some(item => item.kind === 'unlock'), '首次通关没有发放解锁');
    assert(SA.S.arenaEntries(i === 2 ? 'commercial' : 'camp')[i].replay, '刚通关的关卡没有变成可重打');
  }
  assert.strictEqual(SA.S.d.camp.ch, 1, '序章通关后没有进入下一章');
  assert.strictEqual(SA.S.d.camp.st, 2, '教程通关后没有定位到煤灰寡妇预览');
  assert.equal(SA.Camp.current().challenge.number, 6);
  assert.equal(SA.Camp.crownWins(), 3);
  assert(SA.Camp.has('shop') && !SA.Camp.has('street') && SA.Camp.hasMod('mg_s'), '第三胜没有分开商店和街头赛');
  const commercial = () => SA.S.arenaEntries('commercial')[2];
  assert.deepStrictEqual(Array.from(SA.S.arenaEntries('commercial'), e => e.rank), [1, 2, 3]);
  assert.equal(SA.S.arenaEntries('elite').length, 0, '教程后不应同时列出全部比赛');
  const gated = snapshot(SA);
  const preview = SA.S.arenaEntries('camp')[0];
  assert(preview.lock && !preview.next && preview.number === 6);
  preview.start();
  assert.strictEqual(SA.Battle.start({ mode: 'campaign', stageKey: preview.key }), false);
  for (const stageKey of ['1,1', preview.key]) SA.S.settleBattle({ mode: 'campaign', win: true, opts: { stageKey } });
  assert.deepStrictEqual(snapshot(SA), gated, '未开放的冠军或精英赛可以越关结算');
  play(commercial(), 'loss');
  play(commercial(), 'win');
  assert.equal(SA.S.arenaEntries('elite').length, 0, '商业赛不应推进可选赛');
  assert(!SA.Camp.has('street'));
  // 抽过的对手跨读档、战败和重试不变，三场各赢一次才可以推开冠军赛的门。
  const drawn = new Set();
  for (let i = 0; i < 3; i++) {
    const entry = SA.S.arenaEntries('qualifier')[0];
    assert(entry.next && entry.gifts.length === 1 && !drawn.has(entry.name));
    drawn.add(entry.name);
    let firstGuns = 0;
    SA.V.each(entry.v, cell => {
      const upper = i === 0 ? (SA.isGun(cell.id) ? 2 : 1) : (SA.MODULES[cell.id].layer === 'chassis' ? 1 : 2);
      assert((cell.mt || 1) >= 1 && (cell.mt || 1) <= upper, '海选材质越级');
      if (i === 0 && cell.mt === 2) firstGuns++;
    });
    if (!i) assert.equal(firstGuns, 1, '首签应只有一门升材武器');
    const before = snapshot(SA);
    play(entry, 'loss');
    SA.S.load(); SA.Camp.backfill();
    const same = SA.S.arenaEntries('qualifier')[0];
    assert.equal(same.name, entry.name);
    assert(same.met, '海选败后重新读档仍把打过的对手画成剪影');
    assert.equal(SA.S.d.money, before.money);
    assert.deepStrictEqual(snapshot(SA).inv, before.inv);
    assert(!SA.Camp.qualified());
    const { result, settlement } = play(same, 'win');
    assert.equal(SA.S.d.money, before.money + entry.prize + (settlement.bonus || 0));
    assert.equal(settlement.received[0].id, entry.gift.id);
    const paid = snapshot(SA);
    SA.S.settleBattle(result);
    assert.deepStrictEqual(snapshot(SA), paid);
    assert.equal(SA.Camp.qualified(), i === 2);
  }
  assert.equal(SA.S.arenaEntries('qualifier').filter(entry => entry.replay).length, 3);
  assert(SA.S.arenaEntries('camp')[0].next);
  play(SA.S.arenaEntries('elite').find(e => e.number === 4), 'win');
  assert(SA.Camp.has('street') && SA.S.arenaEntries('elite').some(e => e.number === 5));
  play(SA.S.arenaEntries('camp').find(row => row.next), 'win');
  assert(SA.Camp.has('shop') && SA.Camp.has('bank'), '首场晋级后商店与银行贷款应可用');
  // 旧档已取得首轮晋级，自动保留资格，不会收到额外的海选礼物。
  delete SA.S.d.camp.qualifiers;
  SA.S.save(); SA.S.load(); SA.Camp.backfill();
  assert(SA.Camp.qualified() && SA.S.arenaEntries('qualifier').length === 0);
  // 同一固定车变成可选挑战后，首胜和重打仍必须保留原结算意义。
  const category = SA.Camp.category(5);
  let optional = SA.S.arenaEntries(category).find(e => e.number === 5);
  assert(optional && !optional.replay && !optional.lock);
  const crownBefore = SA.Camp.crownWins();
  SA.S.d.bet = { amount: 10, odds: 2 };
  const optionalMoney = SA.S.d.money;
  const optionalWin = play(optional, 'win'), optionalBonus = goalBonus(optional, optionalWin.result);
  assert.equal(optionalWin.settlement.bonus, optionalBonus, '荣誉赛额外奖金与开赛目标不符');
  assert.equal(SA.S.d.bet?.amount, 10, '可选赛不能消耗冠军赛的注单');
  assert.equal(SA.S.d.money, optionalMoney + optional.prize + optionalBonus, '可选赛不得结算其他场次的押注');
  assert.equal(SA.Camp.crownWins(), crownBefore, '可选首胜推进冠军线');
  const saved = snapshot(SA);
  for (const outcome of ['win', 'loss', 'draw']) for (let repeat = 0; repeat < 3; repeat++) {
    optional = SA.S.arenaEntries(category).find(e => e.number === 5);
    assert(optional.replay && !optional.lock);
    const { result, settlement } = play(optional, outcome);
    assert.equal(result.replay, true);
    assert.deepStrictEqual(snapshot(SA), saved, '可选重打改变资产、战损或进度');
    assert.equal(settlement.pre.length, 0, '可选重打发放首胜奖励');
    replayCases++;
  }
  // 商业复赛按报价挣钱，每局只付一次，仍不能重发首胜赠品或推进冠军线。
  assert(commercial().replay);
  for (const outcome of ['win', 'loss', 'draw']) {
    const entry = commercial(), before = snapshot(SA);
    assert(entry.replay && entry.prize > 0);
    const { result, settlement } = play(entry, outcome);
    const expected = JSON.parse(JSON.stringify(before));
    // 本场只揭晓签上的这一辆，不能顺带揭晓下一签或其他档。
    const rule = SA.RULES.league.commercial[entry.rank - 1], slot = result.opts.slot;
    const id = rule.stages[slot] || rule.cars[slot - rule.stages.length].name;
    expected.encounters[id] = true;
    expected.battles++;
    const bonus = goalBonus(entry, result);
    if (outcome === 'win' && settlement.received?.length) {
      for (const item of settlement.received) {
        const k = SA.invKey(item.id, item.mt || 1);
        expected.inv[k] = (expected.inv[k] || 0) + (item.count || 1);
      }
    }
    expected.commercialRecord.since++;
    expected.commercialRecord.results = [...(expected.commercialRecord.results || []), outcome === 'win'].slice(-10);
    // 出战副本有临时耐久倍率，战后按比例折回，不能借此修复出战前已有的旧伤。
    SA.V.each(expected.vehicle, (cell, r, c, layer) => {
      const part = result.playerVehicle[layer][r][c], max = SA.V.maxHp(cell);
      const hp = part.max === max ? part.hp : part.hp / part.max * max;
      cell.hp = Math.min(cell.hp, Math.max(1, hp));
    });
    // 本轮先胜后负再平。连败只跟踪本档签位，平局完整保留上一场的记录。
    const targetKey = result.opts.stageKey;
    if (outcome === 'win') {
      expected.commercialRecord.wins++; expected.commercialRecord.streak++;
      expected.betRecord = { winStreak: before.betRecord.winStreak + 1, targetKey, lossByTarget: {} };
    } else {
      expected.commercialRecord.streak = 0;
      if (outcome === 'loss') expected.betRecord = { winStreak: 0, targetKey, lossByTarget: { [targetKey]: 1 } };
    }
    assert.strictEqual(settlement.bonus, bonus, '商业挑战奖金与开赛目标不符');
    if (outcome === 'win') expected.money += entry.prize + bonus;
    assert.deepStrictEqual(snapshot(SA), expected, '商业赛应按实际战损、胜负、报价和出战次数结算');
    assert.equal(settlement.pre.length, 0);
    const paid = snapshot(SA);
    SA.S.settleBattle(result);
    assert.deepStrictEqual(snapshot(SA), paid, '同一商业战报重复付款');
    replayCases++;
  }
  return { replayCases, firstWins: SA.CAMPAIGN[0].stages.length, lossAndDraw: 2 };
}

module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
