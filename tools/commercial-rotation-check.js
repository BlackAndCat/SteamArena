/* 商业赛回归：正式抽签和结算入口运行于独立 VM，仅用内存保存测试进度。 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { advance } = require('./qualifier-fixture');
const json = value => JSON.stringify(value);

// 重新创建 VM 模拟刷新，始终不访问真实浏览器存档或改动配置文件。
function host(memory = new Map()) {
  const game = loadGame();
  let seed = 20261221;
  game.context.Math = Object.create(Math);
  game.context.Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  game.context.localStorage = {
    getItem: key => memory.get(key) || null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: key => memory.delete(key),
  };
  game.SA.S.load();
  game.SA.go = () => {};
  return { ...game, memory };
}

// 只替换战斗画面启动边界；出场、签位消耗与领奖全部由正式入口执行。
function start(SA, tier) {
  let opts;
  const original = SA.Battle.start;
  try {
    SA.Battle.start = value => { opts = value; return true; };
    SA.S.arenaEntries('commercial')[tier].start();
  } finally { SA.Battle.start = original; }
  assert(opts, `第 ${tier + 1} 档未成功出场`);
  return opts;
}

function settle(SA, opts, win = false, draw = false, extra = {}) {
  return SA.S.settleBattle({ mode: opts.mode, opts, replay: opts.replay, win, draw,
    prize: opts.prize, enemyName: opts.enemyName, playerVehicle: SA.V.clone(SA.S.d.vehicle), ...extra });
}

// 商赛只允许奖金、参战次数、交手记录和签位变化；主线、库存、伤势与所有其他存档字段保持不变。
function protectedState(d) {
  const copy = JSON.parse(json(d));
  for (const key of ['money', 'battles', 'commercial', 'commercialTicket', 'encounters']) delete copy[key];
  return json(copy);
}

function run() {
  let game = host(), { SA } = game;
  assert.equal(SA.S.arenaEntries('commercial').length, 0, '前三场前商业赛应锁定');
  advance(SA, 3);
  const rules = SA.RULES.league.commercial;
  const originalRules = json(rules), originalStages = json(SA.STAGE_CARS);
  const sourceStages = () => json(rules.flatMap(rule => rule.stages.map(number => {
    for (const [ci, chapter] of SA.CAMPAIGN.entries()) {
      const si = chapter.stages.findIndex(stage => stage.challenge.number === number);
      if (si >= 0) return SA.Camp.stage(ci, si);
    }
    assert.fail(`找不到商业赛原关卡 ${number}`);
  })));
  const originalSourceStages = sourceStages();
  assert.equal(SA.S.d.commercial, undefined, '旧存档夹具不应预置商业赛签位');
  assert.equal(SA.S.arenaEntries('commercial').length, 3);
  SA.S.d.commercial.forEach((draw, tier) => {
    assert.equal(rules[tier].stages.length + rules[tier].cars.length, 8, '每档应有八辆车');
    assert(draw.slot >= rules[tier].stages.length, '首次必须展示新车');
  });
  const first = json(SA.S.d.commercial);
  assert(SA.S.arenaEntries('commercial').every(e => !e.met), '初次签出的新车应显示剪影');
  assert(!SA.S.arenaEntries('camp')[0].met, '冠军预告不应泄露未交手的车');
  SA.S.arenaEntries('commercial');
  assert.equal(json(SA.S.d.commercial), first, '重新打开列表不能刷新签位');
  SA.S.save();
  game = host(game.memory); SA = game.SA;
  assert.equal(json(SA.S.d.commercial), first, '刷新丢失旧档首次签位');

  // 开战被拒绝不消耗签位，旧列表闭包在刷新后和签位消耗后均不能再次发车。
  const staleBeforeLoad = SA.S.arenaEntries('commercial')[0];
  SA.S.load();
  let calls = 0;
  const battleStart = SA.Battle.start;
  SA.Battle.start = () => { calls++; return false; };
  staleBeforeLoad.start();
  assert.equal(calls, 0, '读档前旧入口仍能开赛');
  SA.S.arenaEntries('commercial')[0].start();
  SA.Battle.start = battleStart;
  assert.equal(calls, 1);
  assert.equal(json(SA.S.d.commercial), first, '拒绝开战仍消耗签位');
  assert(!SA.S.arenaEntries('commercial')[0].met, '拒绝开战仍显影');
  assert.equal(SA.S.d.commercialTicket, undefined);

  // 已消耗的签位与尚未结算的票据一起落盘；刷新不能退回旧对手或重复发奖。
  const pending = start(SA, 2), pendingDraws = json(SA.S.d.commercial);
  game = host(game.memory); SA = game.SA;
  assert.equal(json(SA.S.d.commercial), pendingDraws, '开战后刷新退回旧签位');
  const pendingMoney = SA.S.d.money;
  settle(SA, pending, true);
  assert.equal(SA.S.d.money, pendingMoney + pending.prize, '刷新后有效票据未能结算');
  const settled = json(SA.S.d);
  settle(SA, pending, true);
  assert.equal(json(SA.S.d), settled, '刷新前战报重复发奖');

  // 固定种子连续跨过多轮，检查每轮抽尽八辆、最近四辆不重复和其他档签位不变。
  let matches = 0;
  for (let tier = 0; tier < 3; tier++) {
    const history = tier === 2 ? [pending.slot] : [];
    for (let i = 0; i < 32; i++) {
      const d = SA.S.d, state = protectedState(d), before = json(d.commercial);
      const draws = d.commercial.map(json), offer = SA.S.arenaEntries('commercial')[tier];
      const slot = d.commercial[tier].slot;
      assert.equal(offer.met, history.includes(slot) || (tier === 0 && slot < 3), '已交手车辆、教程旧车与新车显影有误');
      assert(!history.slice(-4).includes(slot), `档 ${tier} 最近四辆重复：${history},${slot}`);
      history.push(slot);
      const opts = start(SA, tier);
      assert.equal(opts.prize, rules[tier].prizes[slot]);
      assert.notEqual(json(d.commercial), before, '成功开战未轮换');
      draws.forEach((old, other) => { if (other !== tier) assert.equal(json(d.commercial[other]), old, '其他档被轮换'); });
      let staleCalls = 0;
      SA.Battle.start = () => { staleCalls++; };
      offer.start();
      SA.Battle.start = battleStart;
      assert.equal(staleCalls, 0, '已消费签位的旧入口仍能再次发车');
      const money = d.money, battles = d.battles, win = i % 3 === 0, draw = i % 3 === 2;
      // 伪造金额即使附在有效票据上，也只能领取规则金额。
      settle(SA, { ...opts, prize: 99999999 }, win, draw, { prize: 99999999 });
      assert.equal(d.money, money + (win && !draw ? rules[tier].prizes[slot] : 0));
      assert.equal(d.battles, battles + 1);
      assert.equal(protectedState(d), state, '商赛改变了进度、库存或车况');
      const paid = json(d);
      settle(SA, opts, true);
      assert.equal(json(d), paid, '重复或陈旧战报二次结算');
      matches++;
    }
    for (let offset = 0; offset + 8 <= history.length; offset += 8)
      assert.equal(new Set(history.slice(offset, offset + 8)).size, 8, `档 ${tier} 第 ${offset / 8 + 1} 轮未抽尽八辆`);
  }

  // 无有效票据、签位/档次/开战序号不符的战报必须完全无效。
  const opts = start(SA, 0), d = SA.S.d;
  for (const forged of [
    { ...opts, slot: (opts.slot + 1) % 8 }, { ...opts, stageKey: 'commercial:1' },
    { ...opts, contract: opts.contract + 1 }, { ...opts, replay: false }, { ...opts, commercial: false },
  ]) {
    const before = json(d);
    settle(SA, forged, true);
    assert.equal(json(d), before, `伪造票据改变存档：${json(forged)}`);
  }
  settle(SA, opts);
  const noTicket = json(d);
  settle(SA, { ...opts, contract: d.battles }, true);
  assert.equal(json(d), noTicket, '无有效票据仍能领奖');

  // 用混材实车的最高材料配对，与已解锁材料、库存和赛季分离；每档每辆覆盖材料 1–7。
  let vehicles = 0;
  d.camp.mat = 7; d.season = 99;
  for (let mt = 1; mt <= 7; mt++) {
    let firstCell = true;
    SA.V.each(d.vehicle, cell => {
      cell.mt = firstCell ? mt : 1; firstCell = false;
      cell.id = SA.materialId(cell.id, cell.mt); cell.hp = SA.V.maxHp(cell);
    });
    for (let tier = 0; tier < 3; tier++) {
      const seen = new Set();
      for (let i = 0; i < 16; i++) {
        const slot = d.commercial[tier].slot, opts = start(SA, tier), v = opts.enemyVehicle;
        const cells = [], chassis = [];
        SA.V.each(v, cell => { cells.push(cell); if (SA.MODULES[cell.id].layer === 'chassis') chassis.push(cell); });
        const label = `档 ${tier + 1} 车 ${slot} 材料 ${mt}`;
        const stats = SA.V.stats(v);
        assert(stats.canDeploy, `${label} 不可部署：${json(stats.problems)} / ${json(stats.issues)}`);
        assert(cells.every(cell => cell.mt >= mt && cell.mt <= Math.min(7, mt + (tier ? 1 : 0))), `${label} 材料配对错误`);
        assert(cells.every(cell => cell.id === SA.materialId(cell.id, cell.mt)), `${label} 材料型号不符`);
        assert.equal(new Set(chassis.map(cell => cell.mt)).size, 1, `${label} 底盘混材`);
        if (mt < 7) {
          const boosted = cells.filter(cell => cell.mt === mt + 1).length;
          if (tier === 0) assert.equal(boosted, 0, label);
          if (tier === 1) assert(boosted > 0 && boosted < cells.length, `${label} 中档应只有部分部件高一档：${boosted}/${cells.length}`);
          if (tier === 2) assert(boosted > cells.length / 2, `${label} 高档应多数部件高一档`);
        }
        assert(cells.every(cell => cell.hp === SA.V.maxHp(cell)), `${label} 不是满耐久`);
        settle(SA, opts);
        seen.add(slot); vehicles++;
      }
      assert.equal(seen.size, 8, `档 ${tier} 材料 ${mt} 未覆盖八辆车`);
    }
  }
  assert.equal(json(rules), originalRules, '商业赛配置被篡改');
  assert.equal(json(SA.STAGE_CARS), originalStages, '用户关卡原始车被篡改');
  assert.equal(sourceStages(), originalSourceStages, '主线原关卡被商赛改装污染');
  return { matches, vehicles, tiers: 3, carsPerTier: 8, materials: '1–7' };
}

if (require.main === module) console.log('商业赛回归通过：' + json(run()));
module.exports = { run };
