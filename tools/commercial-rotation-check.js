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

// 中级商业赛和第一轮海选共用 4、5 号车。固定抽到第一项，验证有替代时避开海选对手，
// 最后一签则必须发出，不能为了避重提前重置整轮。开赛后用独立存档验证刷新和错票结算。
function checkTicket() {
  const { SA, context, memory } = host();
  advance(SA, 3);
  SA.S.arenaEntries('commercial');
  SA.S.d.camp.qualifiers = { wins: 0, draws: [4] };
  const [live, other] = [4, 5].map(id => SA.RULES.league.commercial[1].stages.indexOf(id));
  assert(live >= 0 && other >= 0);
  Object.assign(SA.S.d.commercial[1], { pool: [live, other], recent: [] });
  context.Math.random = () => 0;
  SA.S.save();
  const unstarted = host(new Map(memory)).SA;
  const opts = start(SA, 1), pending = SA.S.d.commercialTicket;
  assert.equal(SA.S.d.commercial[1].slot, opts.slot, '开战提前换签');
  const restored = host(memory).SA, d = restored.S.d;
  assert.equal(json(d.commercialTicket), json(pending), '刷新丢失待结算的票据');

  // 每次只改一项，错票不能消耗真票、改变余额、战绩或下一签。
  function reject(game, changes, extra) {
    const before = json(game.S.d);
    settle(game, { ...opts, ...changes }, true, false, extra);
    assert.equal(json(game.S.d), before, '无效战报被结算 ' + json({ changes, extra }));
  }
  reject(unstarted, {});
  for (const changes of [{ stageKey: 'commercial:0' }, { stageKey: 'commercial' },
    { slot: other }, { commercial: false }, { replay: false }, { contract: opts.contract + 1 },
    { contract: undefined }]) reject(restored, changes);
  reject(restored, {}, { replay: false });

  // 结算金额来自正式开赛的票据；刷新后同一份战报只能兑现一次。
  const cash = d.money, battles = d.battles;
  const result = settle(restored, opts, true, false, { prize: 99999 });
  assert.equal(result.basePrize, pending.prize);
  assert.equal(d.money, cash + pending.prize + result.bonus);
  assert.equal(d.battles, battles + 1);
  assert.equal(d.commercialTicket, undefined);
  reject(host(new Map(memory)).SA, {});
  assert.equal(d.commercial[1].slot, other, '有其他候选时抽中当前海选对手');
  settle(restored, start(restored, 1), true);
  assert.equal(d.commercial[1].slot, live, '仅剩海选对手时漏掉末签');
  assert.equal(d.commercial[1].pool.length, 0);
}

function checkService() {
  const { SA, memory } = host(), { S, V } = SA;
  assert.equal(S.supplies(), null);
  S.skipTutorial();
  const first = start(SA, 0), broken = V.clone(S.d.vehicle);
  V.each(broken, cell => { cell.hp = 0; });
  const consumption = { fuel: 1120, bunker: 1120, water: 27, tank: 27 };
  S.d.commercialTicket.goals = [{ goal: 'damage', goalValue: 25, bonus: 20 }];
  const out = settle(SA, first, false, false, { playerVehicle: broken, dealt: 25, consumption });
  assert(!out.repairFree && out.bonus === 20);
  assert.equal(S.supplies().cost, 2);
  assert(V.stats(S.d.vehicle).canDeploy);
  V.each(S.d.vehicle, cell => assert(cell.hp === 1 && S.repairCost(cell) > 0));
  S.d.money = 0; S.save();
  const game = host(memory).SA;
  assert.equal(game.S.supplies().cost, 2);
  assert(game.S.arenaEntries('commercial')[0].change);
  const opts = start(game, 0);
  assert.equal(json(opts.enemyVehicle), json(first.enemyVehicle));
  const b = game.Battle.debug.startSeeded(opts, 1234);
  assert(b.p.supply > 0 && b.p.water === b.p.waterMax / 4);
  b.headless = b.gunLesson = true;
  b.keys.right = true;
  game.Battle.debug.step(1.5);
  assert(b.p.vx > 0, '空仓、破产时仍应能开动');
  assert.equal(game.S.d.money, 0);
  settle(game, opts);
  const offer = game.S.arenaEntries('commercial')[0];
  assert.equal(offer.name, first.enemyName);
  assert(game.S.d.commercial[0].claimed.includes('damage'));
  offer.change();
  assert.notEqual(game.S.d.commercial[0].slot, opts.slot);
  assert.equal(game.S.d.money, 0);
  assert(!game.S.arenaEntries('commercial')[0].change);
  game.S.repairCells([], true);
  assert.equal(game.S.supplies().cost, 0);
  game.V.each(game.S.d.vehicle, cell => assert.equal(cell.hp, 1));
  const targets = [];
  for (const won of [false, true]) {
    S.d.commercialRecord.results = Array(10).fill(won);
    delete S.d.commercial;
    S.arenaEntries('commercial');
    targets.push(S.d.commercial[0].target);
  }
  assert(targets[0] > 0 && targets[1] > targets[0]);
}

// 同样在远处连续开火 16 秒，分别用教学车、中型车和多炉重车测量运行热功和耗水。
function checkFuel() {
  const { SA } = host(), { S, V, Battle } = SA;
  S.skipTutorial();
  // 连射烧掉超过一仓的煤仍需付费。固定三车的整镑账单，另核对实际煤水用量对应的未取整费用。
  for (const [id, expected] of [[null, 1], ['fist', 20], ['fort', 37]]) {
    if (id) S.d.vehicle = V.showpiece(SA.RULES.friendly.rigs.find(r => r.id === id));
    const opts = start(SA, 0);
    const b = Battle.debug.startSeeded({ ...opts, frontGap: 9000, bounds: null }, 12);
    b.headless = true; b.keys.fire = true; b.aimScreen = [1000, 500];
    Battle.debug.step(16);
    const s = b.p;
    assert(s.events.fire && s.waterUsed > 0 && s.fuelUsed > 0);
    settle(SA, opts, false, false, { consumption: { fuel: s.fuelUsed, bunker: s.bunker, water: s.waterUsed, tank: s.tank } });
    const { cost } = S.supplies();
    const charge = s.fuelUsed / s.bunker * (s.bunker / 1120) ** 1.45 + s.waterUsed / 28;
    assert(Math.abs(S.d.supplies.charge - charge) < 1e-8, `${s.name} 补给未按实耗计费`);
    assert.equal(cost, expected, `${s.name} 补给 £${cost}`);
    S.repairCells([], true);
  }
}

// 胜后才消费一签；败局和刷新保留原车。连续多轮清空奖金模拟车间支出，避免触发暂停。
function run() {
  require('./race-economy-check').run();
  checkTicket();
  checkService();
  checkFuel();
  const game = host(), { SA } = game;
  assert.equal(SA.S.arenaEntries('commercial').length, 0);
  advance(SA, 3);
  const rules = json(SA.RULES.league), source = json(SA.STAGE_CARS);
  const first = SA.S.arenaEntries('commercial');
  assert.equal(first.length, 3);
  const snapshot = json(SA.S.d.commercial);
  SA.S.arenaEntries('commercial');
  assert.equal(json(SA.S.d.commercial), snapshot);
  SA.S.save();
  assert.equal(json(host(game.memory).SA.S.d.commercial), snapshot, '读档改变签位');
  SA.Battle.start = () => false;
  first[0].start();
  assert.equal(json(SA.S.d.commercial), snapshot, '被拒开战消耗签位');
  assert.equal(SA.S.d.commercialTicket, undefined);
  let matches = 0;
  for (let tier = 0; tier < 3; tier++) {
    const seen = new Set(), recent = [];
    for (let i = 0; i < 48; i++) {
      const offer = SA.S.arenaEntries('commercial')[tier], old = SA.S.d.commercial[tier];
      assert(!recent.includes(old.slot), '四场内重复对手');
      recent.unshift(old.slot); recent.splice(4);
      if (i < 12) seen.add(old.slot);
      const otherTiers = () => json(SA.S.d.commercial.filter((_, index) => index !== tier));
      const untouched = otherTiers();
      SA.S.d.money = 0;
      const opts = start(SA, tier);
      assert.equal(otherTiers(), untouched, '开赛改动了其他档的签位或候选池');
      const result = settle(SA, opts);
      assert.equal(result.bonus, 0);
      assert.equal(SA.S.d.money, 0);
      assert.equal(SA.S.d.commercial[tier].slot, opts.slot);
      assert.equal(json(SA.S.arenaEntries('commercial')[tier].v), json(opts.enemyVehicle));
      const after = json(SA.S.d);
      settle(SA, opts, true);
      assert.equal(json(SA.S.d), after, '旧票重复结算');
      settle(SA, start(SA, tier), true);
      assert.notEqual(SA.S.d.commercial[tier].slot, opts.slot);
      assert.equal(otherTiers(), untouched);
      const originalStart = SA.Battle.start;
      SA.Battle.start = () => assert.fail('旧入口再次发车');
      offer.start(); SA.Battle.start = originalStart;
      matches++;
    }
    assert.equal(seen.size, 12, '首轮没有覆盖全部车型');
  }
  assert.equal(json(SA.RULES.league), rules, '污染赛事配置');
  assert.equal(json(SA.STAGE_CARS), source, '污染用户关卡车');
  return { matches, tiers: 3, carsPerTier: 12 };
}
if (require.main === module) console.log('商业赛轮换回归通过：' + json(run()));
module.exports = { run };
