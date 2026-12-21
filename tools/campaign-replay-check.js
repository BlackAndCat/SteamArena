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

/** 重打只允许更新新闻；所有进度、经济、库存、战损与统计均须保持原样。 */
function snapshot(SA) {
  const saved = JSON.parse(JSON.stringify(SA.S.d));
  delete saved.news;
  return saved;
}

function run() {
  const { SA, play } = runtime();
  const total = 9; // 三场海选和六次晋级，原关卡坐标保留作稳定身份。
  let replayCases = 0;
  for (const scenario of [
    { name: '刚通过第一关', completed: 1 },
    { name: '已进入后续章节', completed: 7 },
    { name: '全部通关', completed: total },
  ]) {
    SA.S.reset();
    for (let i = 0; i < scenario.completed; i++) SA.Camp.win();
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
    assert(SA.S.arenaEntries('camp')[i].replay, '刚通关的关卡没有变成可重打');
  }
  assert.strictEqual(SA.S.d.camp.ch, 1, '序章通关后没有进入下一章');
  assert.strictEqual(SA.S.d.camp.st, 2, '海选通关后没有直达煤灰寡妇');
  assert.equal(SA.Camp.current().challenge.number, 6);
  assert.equal(SA.Camp.crownWins(), 3);
  assert(SA.Camp.has('shop') && !SA.Camp.has('street') && SA.Camp.hasMod('mg_s'), '第三胜没有分开商店和街头赛');
  const commercial = () => SA.S.arenaEntries('commercial').find(e => e.number === 4);
  assert(commercial() && !commercial().replay);
  assert.equal(SA.S.arenaEntries('elite').length, 0, '商业首胜前提前看到了精英赛');
  const gated = snapshot(SA);
  SA.S.settleBattle({ mode: 'campaign', win: true, opts: { stageKey: '1,1' } });
  assert.deepStrictEqual(snapshot(SA), gated, '未开放的精英赛可以越关结算');
  play(commercial(), 'loss');
  assert.equal(SA.S.arenaEntries('elite').length, 0, '落败不应该推进可选赛');
  play(commercial(), 'win');
  assert(SA.Camp.has('street') && SA.S.arenaEntries('elite').some(e => e.number === 5));
  play(SA.S.arenaEntries('camp').find(row => row.next), 'win');
  assert(SA.Camp.has('shop') && !SA.Camp.has('bank'), '首场晋级后商店丢失或提前开了银行');
  // 同一固定车变成可选挑战后，首胜和重打仍必须保留原结算意义。
  const category = SA.Camp.category(5);
  let optional = SA.S.arenaEntries(category).find(e => e.number === 5);
  assert(optional && !optional.replay && !optional.lock);
  const crownBefore = SA.Camp.crownWins();
  SA.S.d.bet = { amount: 10, odds: 2 };
  const optionalMoney = SA.S.d.money;
  play(optional, 'win');
  assert.equal(SA.S.d.bet?.amount, 10, '可选赛不能消耗冠军赛的注单');
  assert.equal(SA.S.d.money, optionalMoney + optional.prize, '可选赛不得结算其他场次的押注');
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
    expected.battles++;
    if (outcome === 'win') expected.money += entry.prize;
    assert.deepStrictEqual(snapshot(SA), expected, '商业复赛只应结算本局报价和出战次数');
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
