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

// 赛程照常换签。仅在败局或平局的结算页，可以用原车、原彩头再试一次。
function checkRematch() {
  const { SA } = host(), { S } = SA;
  S.skipTutorial();
  for (const tier of [0, 1, 2]) {
    const first = start(SA, tier), d = S.d, ticket = d.commercialTicket;
    const state = protectedState(d), draws = json(d.commercial), cash = d.money;
    const { retryCommercial } = settle(SA, first, false, tier === 1);
    assert.equal(typeof retryCommercial, 'function', '商业赛失利后无法验证新打法');
    assert.equal(settle(SA, first).retryCommercial, undefined, '重复结算发了第二次重试');
    const before = json(d);
    SA.Battle.start = () => false;
    retryCommercial();
    assert.equal(json(d), before, '拒绝重试仍占用赛票或消耗了下一签');
    let replay, calls = 0;
    SA.Battle.start = opts => { calls++; replay = opts; return true; };
    retryCommercial(); retryCommercial();
    assert.equal(calls, 1, '重复点击重开了两次战斗');
    assert.equal(json(replay), json({ ...first, contract: first.contract + 1 }), '重试更换了对手、材料或战斗参数');
    assert.equal(S.commercialTicket(first), null, '重试仍接收旧票');
    assert.equal(json(S.commercialTicket(replay).targets), json(ticket.targets), '更换了彩头目标');
    const result = settle(SA, replay, tier !== 1);
    assert(!result.retryCommercial, '第二次失利或胜利后还可继续重试');
    assert.equal(d.money - cash, tier === 1 ? 0 : first.prize + result.bonus);
    settle(SA, first, true); settle(SA, replay, true); retryCommercial();
    assert.equal(calls, 1);
    assert.equal(d.money - cash, tier === 1 ? 0 : first.prize + result.bonus, '旧票重复发奖');
    assert.equal(d.battles, first.contract + 2);
    assert.equal(json(d.commercial), draws, '消耗或重抽了下一张签');
    assert.equal(protectedState(d), state, '重试改变了车况、物品或进度');
  }
  // 刷新后只剩正常轮换。旧结算页的回调不能在新存档中发车。
  const stale = settle(SA, start(SA, 1)).retryCommercial;
  S.load();
  SA.Battle.start = () => assert.fail('读档后旧战报仍能重试');
  stale();
}

// 先在中档商业赛遇到两台旧车。海选应给同强度的新面孔，不能为避重而越级。
// 已经公开的签则要跨模式、跨读档保留；两种签号都用实战入口验票。
function checkQualifierDraws() {
  const game = host(), { SA, memory } = game, { S, V } = SA;
  S.skipTutorial();
  S.arenaEntries('commercial');
  S.d.commercial[1] = { slot: 1, recent: [], pool: [0], offset: 0, fraction: 0 };
  settle(SA, start(SA, 1));
  settle(SA, start(SA, 1));
  const offer = S.arenaEntries('qualifier')[0];
  const id = S.d.camp.qualifiers.draws[0];
  assert.equal(id, 'qualifier_car_2', '刚打完的商业赛对手挤掉了新车');
  assert(!offer.met && offer.rating <= 118, '首场新车提前显影或越级');
  let opts;
  SA.Battle.start = match => { opts = match; return true; };
  offer.start();
  assert.equal(opts.qualifier, id);
  settle(SA, opts);
  const restarted = host(memory).SA;
  const saved = restarted.S.arenaEntries('qualifier')[0];
  assert(saved.met && saved.name === offer.name, '海选败场丢失专属车签或交手记录');
  assert.equal(json(V.layout(saved.v)), json(V.layout(offer.v)));
  const before = json(S.d);
  settle(SA, { ...opts, qualifier: 4, contract: S.d.battles }, true);
  assert.equal(json(S.d), before, '外观不同的签不能替代真实对手领奖');
  S.arenaEntries('qualifier')[0].start();
  settle(SA, opts, true);
  assert.equal(S.d.camp.qualifiers.wins, 1);

  // 旧版已抽出的数字签，即使刚交过手也不擅自更换。
  S.d.camp.qualifiers = { wins: 0, draws: [5] };
  S.save();
  const oldGame = host(memory), legacy = oldGame.SA;
  const shown = legacy.S.arenaEntries('qualifier')[0];
  assert(shown.met);
  assert.equal(legacy.S.d.camp.qualifiers.draws[0], 5);
  legacy.Battle.start = match => { opts = match; return true; };
  shown.start();
  assert.equal(opts.qualifier, 5);
  assert.equal(opts.tactic, 'salvo');

  // 海选签已定时，新开商赛票优先发另一辆。只剩最后一张时仍须抽完本轮，不能吞票。
  oldGame.context.Math.random = () => 0;
  legacy.S.d.commercial[1] = { slot: 4, recent: [], pool: [1, 6], offset: 0, fraction: 0 };
  settle(legacy, start(legacy, 1));
  assert.equal(legacy.S.d.commercial[1].slot, 6, '海选对手紧接着又开在商赛新票上');
  settle(legacy, start(legacy, 1));
  assert.equal(legacy.S.d.commercial[1].slot, 1, '商赛剩余的最后一张签不能被吞掉');
  assert.equal(legacy.S.d.camp.qualifiers.draws[0], 5);

  // 专属车按子格原样装入，不能漏掉重叠、装错层或被遮挡的部件。
  for (const [key, spec] of Object.entries(SA.RULES.league.qualifierCars)) {
    S.d.camp.qualifiers = { wins: 0, draws: [key] };
    const entry = S.arenaEntries('qualifier')[0];
    const stats = V.stats(entry.v);
    assert(stats.canDeploy && !stats.blocked.length && !V.issues(entry.v).length, key);
    assert.equal(V.layout(entry.v).b.length, spec.b.length);
    assert(spec.b.every(([, , part]) => V.layerOf(part) === 'body' && !SA.isParkedPart(part)));
    assert(SA.RULES.league.qualifiers.some(round => round.pool.includes(key)));
    entry.start();
    assert.equal(opts.tactic, spec.tactic);
  }
}

// 同一张票最多发一笔彩头。赛后账本对着开场坐标判，未击毁、不同层、输平及旧票都不给。
function checkBonuses() {
  const { SA } = host(), { S } = SA;
  S.skipTutorial();
  S.arenaEntries('commercial');
  for (const [tier, rule] of SA.RULES.league.commercial.entries()) {
    assert.equal(rule.goals.length, rule.prizes.length);
    for (const [slot, goal] of rule.goals.entries()) {
      assert(['gun', 'tank', 'intact'].includes(goal));
      for (const test of ['met', 'miss', 'layer', 'legacy', 'loss', 'draw']) {
        S.d.commercial[tier] = { slot, pool: [], recent: [], offset: .5, fraction: .5 };
        const offer = S.arenaEntries('commercial')[tier], opts = start(SA, tier);
        const ticket = S.d.commercialTicket, money = S.d.money, state = protectedState(S.d);
        assert.equal(offer.goal, goal, '商业签缺少公示目标 ' + offer.name);
        assert.equal(ticket.goal, goal);
        assert.equal(offer.bonus, rule.bonus);
        const dealtParts = [];
        SA.V.each(opts.enemyVehicle, (cell, r, c, layer) => {
          if (goal === 'gun' ? !SA.isGun(cell.id) : !['tank_s', 'tank_tall', 'water', 'water_l'].includes(cell.id)) return;
          dealtParts.push({ layer: test === 'layer' ? 'side' : layer, r, c, hp: 0, damage: 3,
            destroyed: test !== 'miss', detached: test === 'miss' });
        });
        if (goal !== 'intact') assert(dealtParts.length, '必须能在实车上找到目标');
        if (test === 'legacy') { delete ticket.goal; delete ticket.targets; }
        const report = { losses: test === 'miss' || test === 'layer' ? [{ detached: true }] : [], dealtParts };
        const win = test !== 'loss' && test !== 'draw';
        const result = settle(SA, { ...opts, bonus: 999999, goal: 'intact' }, win, test === 'draw', report);
        const bonus = test === 'met' ? rule.bonus : 0;
        assert.equal(result.bonus, bonus, [tier, slot, goal, test].join('/'));
        assert.equal(S.d.money - money, win ? offer.prize + bonus : 0);
        assert.equal(result.lines.length, win ? bonus ? 2 : 1 : 0);
        assert.equal(protectedState(S.d), state);
        const paid = S.d.money;
        settle(SA, opts, true, false, report);
        assert.equal(S.d.money, paid);
      }
    }
  }
}

function run() {
  checkBonuses();
  checkRematch();
  checkQualifierDraws();
  let game = host(), { SA } = game;
  assert.equal(SA.S.arenaEntries('commercial').length, 0, '前三场前商业赛应锁定');
  advance(SA, 3);
  const rules = SA.RULES.league.commercial, carsPerTier = 12;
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
    const rule = rules[tier];
    assert.equal(rule.stages.length + rule.cars.length, carsPerTier, '商业赛轮换池不完整');
    assert.equal(rule.prizes.length, carsPerTier, '有签位没有对应奖金');
    assert(rule.prizes.every(n => Number.isInteger(n) && n > 0), '每一张在售赛票都要有明确奖金');
    assert(rule.cars.every(car => car.b.every(([, , id]) => !SA.isParkedPart(id))), '商业赛不能装封存部件');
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

  // 固定种子连续跨过多轮，检查每轮抽尽全部车型、最近四辆不重复和其他档签位不变。
  let matches = 0;
  for (let tier = 0; tier < 3; tier++) {
    const history = tier === 2 ? [pending.slot] : [];
    for (let i = 0; i < carsPerTier * 4; i++) {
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
    for (let offset = 0; offset + carsPerTier <= history.length; offset += carsPerTier)
      assert.equal(new Set(history.slice(offset, offset + carsPerTier)).size, carsPerTier, `档 ${tier} 第 ${offset / carsPerTier + 1} 轮未抽尽车辆`);
  }

  // 无有效票据、签位/档次/开战序号不符的战报必须完全无效。
  const opts = start(SA, 0), d = SA.S.d;
  for (const forged of [
    { ...opts, slot: (opts.slot + 1) % carsPerTier }, { ...opts, stageKey: 'commercial:1' },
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

  // 旧版每档只有八辆。沿用当前签及剩余池，抽完后才补入新车，不能借更新重抽。
  d.commercial[0] = { slot: 7, recent: [6, 5, 4, 3], pool: [2], offset: 0.5, fraction: 0.2 };
  const old = start(SA, 0);
  assert.equal(old.slot, 7);
  assert.equal(old.prize, 25);
  settle(SA, old, true);
  assert.equal(d.commercial[0].slot, 2);
  settle(SA, start(SA, 0));
  assert.equal(d.commercial[0].pool.length, carsPerTier - 1);

  // 刚换上一门高级炮，整车仍是黄铜，初级商赛和海选不能整车越级。换掉多数后才跟进。
  const pieces = [];
  SA.V.each(d.vehicle, cell => pieces.push(cell));
  pieces[0].mt = 3;
  const qualifiers = SA.S.arenaEntries('qualifier');
  for (const entry of [SA.S.arenaEntries('commercial')[0], ...qualifiers])
    SA.V.each(entry.v, cell => assert.equal(cell.mt, 1, '一件高阶零件抬升了整台对手的材料'));

  // 材料配对只看实车，不看库存、已解锁材料和赛季。每档每辆覆盖材料 1–7。
  let vehicles = 0;
  d.camp.mat = 7; d.season = 99;
  for (let mt = 1; mt <= 7; mt++) {
    let firstCell = true;
    SA.V.each(d.vehicle, cell => {
      cell.mt = firstCell ? 1 : mt; firstCell = false;
      cell.id = SA.materialId(cell.id, cell.mt); cell.hp = SA.V.maxHp(cell);
    });
    for (let tier = 0; tier < 3; tier++) {
      const seen = new Set();
      for (let i = 0; i < carsPerTier * 2; i++) {
        const slot = d.commercial[tier].slot, opts = start(SA, tier), v = opts.enemyVehicle;
        const cells = [], chassis = [];
        SA.V.each(v, cell => { cells.push(cell); if (SA.MODULES[cell.id].layer === 'chassis') chassis.push(cell); });
        const label = `档 ${tier + 1} 车 ${slot} 材料 ${mt}`;
        const stats = SA.V.stats(v);
        assert(stats.canDeploy, `${label} 不可部署：${json(stats.problems)} / ${json(stats.issues)}`);
        const layout = rules[tier].layouts?.[rules[tier].stages[slot]];
        if (layout) {
          assert.equal(cells.length, layout.length, label + ' 轻装版漏件');
          assert(!stats.blocked.length && !SA.V.issues(v).length, label + ' 轻装版有遮挡或装配问题');
        }
        assert(!cells.some(SA.isParkedPart), `${label} 引入封存部件`);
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
      assert.equal(seen.size, carsPerTier, `档 ${tier} 材料 ${mt} 未覆盖全部车型`);
    }
  }
  // 扳手、礼炮与高档重炮的实战首发窗口。用原型车对准同一位置按住开火，每 0.2 秒检查一次，
  // 确认玩家能先打出一发、对手随即正常反击；单独拖慢主炮会漏掉副驾驶。
  const duel = host().SA;
  duel.S.skipTutorial();
  duel.S.arenaEntries('commercial');
  for (const [tier, slot] of [[1, 3], [1, 10], [2, 1], [2, 8], [2, 10]]) {
    duel.S.d.commercial[tier] = { slot, recent: [], pool: [], offset: 0.1, fraction: 0.5 };
    const fight = start(duel, tier);
    const debug = duel.Battle.debug, b = debug.startSeeded(fight, 100003);
    if (tier === 1 && slot === 10) {
      // 礼炮前罐挨打会减少储水，后罐应能让它继续作战。用战场坐标找罐，避免依赖部署平移量。
      const water = b.e.water;
      duel.V.each(b.e.v, (cell, r, c, layer) => {
        if (cell.id === 'tank_s') debug.damage('e', r, c, layer, cell.hp);
      });
      assert(b.e.water > 0 && b.e.water < water, '礼炮丢掉前罐后没有独立的备用水源');
      assert.equal(duel.S.d.commercialTicket.goal, 'gun', '礼炮的彩头仍应针对武器');
      assert.equal(fight.prize, 75, '礼炮的初期报价不应改变');
    }
    for (let i = 0; i < 30 && !b.done; i++) {
      b.aimScreen = [900, 450];
      b.keys.fire = i >= 2;
      debug.step(0.2);
      if (i < 10) assert.equal(b.e.events.fire, 0, '对手未展开就开火');
    }
    assert(b.p.events.fire > 0, '原型车未能完成首发');
    assert(b.e.events.fire > 0, '对手未在首次瞄准后开火');
  }

  // 晋级抬高三档报价，重打不叠加收益。旧存档开赛时没有记录晋级数，沿用原价。
  const later = host().SA;
  advance(later, 3);
  for (let rank = 0; rank <= 6; rank++) {
    advance(later, rank + 3);
    const offers = later.S.arenaEntries('commercial');
    for (const [tier, offer] of offers.entries()) {
      const match = start(later, tier), base = rules[tier].prizes[match.slot];
      const expected = Math.round(base * (1 + 0.3 * rank) / 5) * 5;
      assert.equal(offer.prize, expected, '商赛报价没有跟随冠军赛晋级');
      assert.equal(match.prize, expected, '开战报价与票面不一致');
      const balance = later.S.d.money;
      settle(later, { ...match, prize: 1, promotions: 999 }, true);
      assert.equal(later.S.d.money, balance + expected, '实发金额应取开赛时的档位和晋级进度');
    }
  }
  const legacy = start(later, 1), money = later.S.d.money;
  delete later.S.d.commercialTicket.promotions;
  settle(later, legacy, true);
  assert.equal(later.S.d.money, money + rules[1].prizes[legacy.slot], '跨版本旧票按原价结算');

  assert.equal(json(rules), originalRules, '商业赛配置被篡改');
  assert.equal(json(SA.STAGE_CARS), originalStages, '用户关卡原始车被篡改');
  assert.equal(sourceStages(), originalSourceStages, '主线原关卡被商赛改装污染');
  return { matches, vehicles, tiers: 3, carsPerTier, materials: '1–7' };
}

if (require.main === module) console.log('商业赛回归通过：' + json(run()));
module.exports = { run };
