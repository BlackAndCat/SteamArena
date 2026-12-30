'use strict';

// 通过正式出战选项和结算入口检查完整奖励链；战斗胜负由本检查注入，实际对局另由固定构筑测试覆盖。
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');

function run() {
  const { SA, context } = loadGame();
  const memory = new Map([['steam_arena_save_v2', '{"camp":{"done":true},"vehicle":{},"money":777}'],
    ['steam_arena_blueprints_v1', '保留玩家蓝图库']]);
  context.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };
  const legacy = memory.get('steam_arena_save_v2'), library = memory.get('steam_arena_blueprints_v1');
  SA.S.load();
  const stages = SA.CAMPAIGN.flatMap((chapter, ci) => chapter.stages.map((_, si) => SA.Camp.stage(ci, si)));
  const sides = SA.SIDE_LINES.flatMap(line => line.episodes);
  assert.equal(stages.length, 34);
  assert.equal(sides.length, 13);
  // 冲锋车的接敌手段只靠撞角和喷火，避免为凑出场次数再次混入瞄准挂件。
  const centaur = SA.V.stats(SA.Side.vehicle(sides.find(ep => ep.id === 'martha.4'))).byId;
  assert.equal(centaur.quad, 1);
  assert.deepEqual(Object.keys(centaur).filter(id => SA.isWeapon(id) || SA.isRam(id)).sort(), ['flamer', 'spike']);
  for (const id of ['periscope', 'rangefinder', 'gyroscope']) assert(!centaur[id], '半人马冲锋车不需要 ' + id);

  // 用正式差分机打第一轮，核对三个实际炮口的发射时刻，单看阶段切换无法发现同组齐射。
  const engine = stages.find(st => st.challenge.tactic === 'engine');
  const shots = [];
  // 新女王的副炮会在首轮内拆掉炮座；轮射专项用无武器陪练车，保持三座炮可供逐拍核对。
  const target = SA.V.clone(stages.at(-1).vehicle);
  SA.V.each(target, (cell, r, c, layer) => { if (SA.isWeapon(cell.id)) SA.V.remove(target, layer, r, c); });
  SA.Battle.simulate({ p: target, e: engine.vehicle, pStyle: 'turtle', pAim: 0.5,
    eStyle: engine.style, eAim: engine.aim, eBoss: engine.boss, eTactic: engine.challenge.tactic, terrain: engine.terrain, seed: 21,
    onEvent(type, data, t) {
      if (type === 'fire' && !data.p && t < 6.4) shots.push({ t, id: data.id, x: data.x });
    } });
  assert.deepEqual(shots.map(s => s.id), ['side_cannon', 'side_cannon', 'side_cannon']);
  assert.deepEqual(shots.map(s => Math.floor(s.t / 1.6)), [1, 2, 3], '差分机应先展开一拍，再逐拍发射');
  assert(shots[0].x > shots[1].x && shots[1].x > shots[2].x, '差分机应从车尾到车头轮射');

  // 车辆可出战仍可能有多格零件相互覆盖。按原始坐标逐层检查所有占用格，避免装车时丢件。
  for (const car of [...stages, ...sides]) {
    assert(!SA.V.hasParkedParts(car.vehicle || SA.Side.vehicle(car)), car.name + ' 仍使用封存部件');
    assert(!car.rewardItems.some(SA.isParkedPart), car.name + ' 仍发放封存部件');
    assert(!car.unlock?.mods?.some(SA.isParkedPart), car.name + ' 仍解锁封存部件');
    const occupied = new Map();
    for (const [layer, r, c, id] of car.cells) {
      const { w, h } = SA.fp(id);
      assert(r >= 0 && c >= 0 && r + h <= SA.K.ROWS && c + w <= SA.K.COLS, car.name + ' 有零件越界：' + id);
      for (let i = r; i < r + h; i++) for (let j = c; j < c + w; j++) {
        const key = [layer, i, j].join(',');
        assert(!occupied.has(key), car.name + ' 同层零件重叠：' + key + ' ' + occupied.get(key) + ' / ' + id);
        occupied.set(key, id);
      }
    }
  }
  assert.equal(SA.Camp.frontier(), null);
  assert.equal(SA.Camp.has('garage'), false);
  assert.equal(SA.Side.anyOpen(), false);
  const crown = [1, 2, 3, 6, 10, 16, 22, 28, 34], promotions = [6, 10, 16, 22, 28, 34];
  const mainFields = new Map([[10, 'parade'], [16, 'floe'], [22, 'channel'], [28, 'express']]);
  const byNumber = new Map(stages.map(st => [st.challenge.number, st]));
  assert.deepEqual(Object.fromEntries(['camp', 'elite', 'commercial', 'extra'].map(kind =>
    [kind, stages.filter(st => SA.Camp.category(st.challenge.number) === kind).length])),
    { camp: 9, elite: 20, commercial: 0, extra: 5 });
  const campaignSides = sides.filter(ep => SA.Camp.sideCategory(ep.id) === 'side');
  assert.equal(campaignSides.filter(ep => ep.id.startsWith('garden.')).length, 4);
  assert.equal(campaignSides.filter(ep => ep.id.startsWith('deep.')).length, 1);
  assert.equal(sides.filter(ep => SA.Camp.sideCategory(ep.id) === 'extra').length, 8);
  // 直射炮从熟铁起售，同材质对比应衔接到重炮；维修只收制造成本。
  const prices = { mg_s: 75, mg_heavy: 180, mg: 260, mg2: 420, cannon_s: 135, mortar_s: 175,
    cannon_m: 240, side_cannon: 330, mortar: 450, cannon: 780, cannon_heavy: 1500 };
  for (const [id, price] of Object.entries(prices)) assert.equal(SA.buyPrice(id), price, '武器实购价：' + id);
  assert.deepEqual([2, 3, 4].map(mt => SA.cellValue({ id: 'cannon', mt })), [780, 960, 1230]);
  const wreck = SA.newCell('cannon', 4); wreck.hp = 0;
  assert.equal(SA.S.repairCost(wreck), Math.ceil(720 * SA.repairRate('cannon')));

  const acquired = new Set(), visited = new Set(), optional = new Set(), sideWon = new Set();
  SA.V.each(SA.S.d.vehicle, cell => acquired.add(cell.id));
  const stock = () => JSON.stringify([SA.S.d.inv, SA.S.d.stockCells, SA.S.d.uniqueClaims]);
  const counts = () => Object.fromEntries(Object.keys(SA.MODULES).map(id => [id, SA.S.invCount(id)]));
  const location = () => JSON.stringify([SA.S.d.camp.ch, SA.S.d.camp.st, SA.Camp.done(), SA.Camp.crownWins()]);
  const stageKey = st => st.ci + ',' + st.si;
  let opts;
  SA.Battle.start = o => { opts = o; };
  const result = (win, extra = {}) => ({ mode: opts.mode, opts, win, replay: !!opts.replay,
    enemyName: opts.enemyName, prize: opts.prize, playerVehicle: SA.V.clone(SA.S.d.vehicle), survivors: [], ...extra });
  // 战报关闭、重绘和读档都不能再处理同一次出战。比较整份存档，才能同时发现战损、利息和战绩重记。
  function rejectDuplicate(res) {
    const before = JSON.stringify(SA.S.d);
    const retry = SA.S.settleBattle(res);
    assert(JSON.stringify(SA.S.d) === before, res.mode + ' 重复结算改动了存档');
    assert.equal(retry.lines.length + retry.pre.length, 0, '过期结算仍可领取奖励');
  }
  // 未开放、非法编号和越关结算不能写入新档。
  const initial = JSON.stringify(SA.S.d);
  for (const key of [undefined, 'x', '3,0', '0,1']) {
    SA.S.settleBattle({ mode: 'campaign', win: true, opts: { stageKey: key }, playerVehicle: SA.V.clone(SA.S.d.vehicle) });
    assert.equal(JSON.stringify(SA.S.d), initial);
  }
  for (const ep of sides) {
    SA.S.settleBattle({ mode: 'side', win: true, opts: { sideId: ep.id }, playerVehicle: SA.V.clone(SA.S.d.vehicle) });
    assert.equal(JSON.stringify(SA.S.d), initial);
    assert(SA.V.stats(SA.Side.vehicle(ep)).canDeploy, '额外挑战车不合法：' + ep.id);
  }

  // 普通奖励可按不同场次重复给；同一唯一身份只给一个实例，包含晋级套件与原可选节点的交叉。
  function verifyGifts(items, before, claims) {
    const increments = {};
    for (const gift of items) {
      assert(gift.mt <= SA.Camp.maxMat(), '提前发放未解锁材料：' + gift.id);
      acquired.add(gift.id);
      const rule = SA.uniqueByKey(gift.key || gift.id);
      if (rule && claims.has(rule.key)) continue;
      increments[gift.id] = (increments[gift.id] || 0) + gift.count;
      if (rule) {
        assert(SA.S.hasUnique(rule.key), '缺少唯一件账本：' + rule.key);
        const cells = SA.S.d.stockCells.filter(cell => SA.uniqueRule(cell)?.key === rule.key);
        assert.equal(cells.length, 1, '唯一实例缺失或重复：' + rule.key);
        assert.equal(cells[0].id, rule.id);
        assert.equal(cells[0].mt, rule.mt);
        if (rule.look) assert.equal(cells[0].look, rule.look);
      }
    }
    for (const [id, count] of Object.entries(increments)) assert.equal(SA.S.invCount(id), before[id] + count, '赠品增量：' + id);
  }

  // 首胜、失败、平局、重复回调、重打和读档均走正式入口。
  function clearEntry(entry, stage, side) {
    const beforeLocation = location(), before = counts(), claims = new Set(Object.keys(SA.S.d.uniqueClaims));
    entry.start();
    if (stage) assert.equal(opts.stageKey, entry.key);
    else {
      assert.equal(opts.mode, 'side');
      assert(SA.Side.canStart(opts));
      assert(!SA.Side.canStart({ ...opts, ambush: true }));
    }
    const untouched = stock();
    for (const draw of [false, true]) {
      const loss = result(false, { draw });
      SA.S.settleBattle(loss);
      rejectDuplicate(loss);
      assert.equal(stock(), untouched, '失败或平局发出物品');
      assert.equal(location(), beforeLocation, '失败或平局推进冠军');
      entry.start();
    }
    const win = result(true);
    SA.S.settleBattle(win);
    verifyGifts(stage ? stage.rewardItems : side.rewardItems, before, claims);
    const rewarded = stock(), paid = SA.S.d.money;
    SA.S.settleBattle(win);
    assert.equal(stock(), rewarded, '重复回调多发物品');
    assert.equal(SA.S.d.money, paid, '重复回调多发钱');
    if (stage) {
      assert(SA.Camp.beaten(stage.ci, stage.si), '首胜未记入已胜');
      visited.add(stage.challenge.number);
    } else {
      assert(SA.Side.won(side.id)); sideWon.add(side.id);
    }
    const kind = stage ? (stage.challenge.number <= 3 && SA.Camp.crownWins() >= 3 ? 'commercial' : SA.Camp.category(stage.challenge.number)) :
      (SA.S.arenaEntries('side').some(e => e.key === entry.key) ? 'side' : 'extra');
    const replay = SA.S.arenaEntries(kind).find(e => kind === 'commercial' ? e.rank === 1 : e.key === entry.key);
    assert(replay && replay.replay, '首胜后未成为重打：' + entry.key);
    replay.start();
    const replayMoney = SA.S.d.money, replayLocation = location(), replayWin = result(true);
    const settledReplay = SA.S.settleBattle(replayWin);
    if (!opts.commercial || !settledReplay.received?.length) assert.equal(stock(), rewarded, '重打多发物品');
    assert.equal(location(), replayLocation, '重打推进冠军');
    assert.equal(SA.S.d.money - replayMoney, opts.commercial ? replay.prize + (settledReplay.bonus || 0) : 0, '重打奖金：' + entry.key);
    const onceMoney = SA.S.d.money;
    SA.S.settleBattle(replayWin);
    assert.equal(SA.S.d.money, onceMoney, '同一重打结算多发钱');
    const afterReplay = stock();
    SA.S.save(); SA.S.load(); SA.Camp.backfill();
    assert.equal(stock(), afterReplay, '读档多发物品');
    return beforeLocation;
  }

  function clearOptional() {
    // 新对手可能在另一组。每次首胜后重新查开放列表，不能提前缓存整批对手。
    const groups = ['elite', 'extra', 'side'];
    for (;;) {
      const open = groups.flatMap(kind => SA.S.arenaEntries(kind).filter(e => !e.replay && !e.lock));
      if (!open.length) break;
      assert(open.filter(e => e.number).length <= 1, '同一次晋级不应揭晓整组可选对手');
      const entry = open[0], kind = entry.mode;
      if (entry.honorExtra) {
        const beforeLocation = location();
        entry.start();
        assert(opts && opts.honorExtra, '新增荣誉赛开战参数异常：' + entry.key);
        const first = result(true);
        SA.S.settleBattle(first);
        assert.equal(SA.S.d.camp.honorWon?.[entry.key], true, '新增荣誉赛未记首胜：' + entry.key);
        rejectDuplicate(first);
        assert.equal(location(), beforeLocation, '新增荣誉赛推进冠军：' + entry.key);
        continue;
      }
      const stage = stages.find(st => stageKey(st) === String(entry.key));
      const side = stage ? null : SA.Side.find(entry.key)?.ep;
      assert(stage || side, '未知可选场：' + entry.key);
      if (stage) {
        assert.equal(SA.Camp.category(stage.challenge.number), kind);
        if (!SA.Camp.done()) assert(stage.challenge.number < SA.Camp.current().challenge.number, '可选赛提前开放');
        optional.add(stage.challenge.number);
      }
      const beforeLocation = clearEntry(entry, stage, side);
      assert.equal(location(), beforeLocation, '可选赛推进冠军：' + entry.key);
    }
  }

  // 商业赛从独立合同付钱。胜负、平局和重复战报都不能改变原车首胜、物品或解锁。
  function clearCommercial() {
    for (const { rank } of SA.S.arenaEntries('commercial').filter(e => e.commercialTier != null)) {
      for (const outcome of ['loss', 'draw', 'win']) {
        const offers = SA.S.arenaEntries('commercial').filter(e => e.commercialTier != null);
        const entry = offers[rank - 1];
        if (entry.lock) {
          assert(offers.every(offer => offer.lock), '商业暂停必须同时拦下所有档');
          return;
        }
        assert(entry.replay && !entry.gifts.length && !entry.gift);
        const before = JSON.stringify([SA.S.d.camp, SA.S.d.inv, SA.S.d.stockCells, SA.S.d.uniqueClaims, SA.S.d.wins]);
        const cash = SA.S.d.money, battles = SA.S.d.battles;
        entry.start();
        assert(opts.commercial && opts.replay);
        const report = result(outcome === 'win', { draw: outcome === 'draw' });
        const settled = SA.S.settleBattle(report);
        if (!settled.received?.length) {
          assert.equal(JSON.stringify([SA.S.d.camp, SA.S.d.inv, SA.S.d.stockCells, SA.S.d.uniqueClaims, SA.S.d.wins]), before);
        } else {
          assert.equal(JSON.stringify([SA.S.d.camp, SA.S.d.uniqueClaims, SA.S.d.wins]), JSON.stringify([JSON.parse(before)[0], JSON.parse(before)[3], JSON.parse(before)[4]]));
        }
        assert.equal(SA.S.d.money, cash + (outcome === 'win' ? entry.prize : 0) + (settled.bonus || 0));
        assert.equal(SA.S.d.battles, battles + 1);
        assert.equal(settled.pre.length, 0);
        rejectDuplicate(report);
      }
    }
  }
  function clearQualifiers() {
    const before = location();
    for (let round = 0; round < SA.RULES.league.qualifiers.length; round++) {
      const entry = SA.S.arenaEntries('qualifier')[0], rule = SA.RULES.league.qualifiers[round];
      assert.equal(entry.rank, round + 1);
      const untouched = stock(), cash = SA.S.d.money;
      for (const draw of [false, true]) {
        entry.start();
        const report = result(false, { draw });
        SA.S.settleBattle(report); rejectDuplicate(report);
        assert.equal(stock(), untouched);
        assert.equal(SA.S.d.money, cash);
        assert.equal(SA.S.d.camp.qualifiers.wins, round);
      }
      entry.start();
      const count = SA.S.invCount(rule.gift), report = result(true);
      const settled = SA.S.settleBattle(report);
      assert.equal(SA.S.d.money, cash + rule.prize + (settled.bonus || 0));
      assert.equal(SA.S.invCount(rule.gift), count + 1);
      assert.equal(settled.received.length, 1);
      acquired.add(rule.gift);
      assert.equal(SA.S.d.camp.qualifiers.wins, round + 1);
      assert.equal(location(), before, '海选不能推进冠军游标');
      rejectDuplicate(report);
      const paid = stock(); SA.S.load(); SA.Camp.backfill();
      assert.equal(stock(), paid, '海选奖励读档重复发放');
    }
    assert(SA.Camp.qualified());
    assert.equal(new Set(SA.S.d.camp.qualifiers.draws).size, 3);
    assert.equal(SA.S.arenaEntries('qualifier').filter(entry => entry.replay).length, 3);
  }

  // 晋级后黑板只签出一场突围。正式首胜结算应付一次奖金、解除门禁，并保持原关号和库存。
  function clearMainGauntlet(field) {
    const pending = SA.S.arenaEntries('camp').filter(e => e.next);
    assert.equal(pending.length, 1);
    const entry = pending[0], before = location(), items = stock(), money = SA.S.d.money, wins = SA.S.d.wins;
    assert(entry.gauntlet && !entry.replay && entry.key === 'gauntlet:' + field);
    assert.equal(SA.Camp.mainGauntlet().field, field);
    assert(entry.start());
    assert.equal(opts.stageKey, entry.key);
    const win = result(true);
    SA.S.settleBattle(win);
    rejectDuplicate(win);
    assert.equal(SA.S.d.wins, wins + 1);
    assert.equal(SA.S.d.money, money + entry.prize);
    assert.equal(stock(), items);
    assert.equal(location(), before);
    assert.equal(SA.Camp.mainGauntlet(), null);
    const replay = SA.S.arenaEntries('camp').find(e => e.key === entry.key);
    assert(replay.replay && !replay.next && replay.prize === 0);
  }

  for (const [index, number] of crown.entries()) {
    if (number === 6) { clearQualifiers(); clearOptional(); }
    const st = byNumber.get(number), entry = SA.S.arenaEntries('camp').find(e => e.next);
    assert(entry && !entry.replay && entry.name && entry.blurb);
    assert.equal(entry.key, stageKey(st));
    assert.equal(SA.Camp.current().challenge.number, number);
    assert.equal(SA.Camp.crownWins(), index);
    assert.equal(SA.S.arenaEntries('tour').length, 0, '夺冠之前不应提前揭晓赛季对手');
    const expected = crown.slice(number > 3 ? 3 : 0, index + 1).flatMap(n => {
      const key = stageKey(byNumber.get(n));
      return n < number && mainFields.has(n) ? [key, 'gauntlet:' + mainFields.get(n)] : [key];
    });
    assert.deepEqual([...SA.S.arenaEntries('camp')].map(e => e.key), expected);
    const prev = Math.min(SA.MAT_MAX, 1 + promotions.filter(n => n < number).length), next = Math.min(SA.MAT_MAX, prev + Number(promotions.includes(number)));
    assert.equal(SA.Camp.maxMat(), prev);
    if (number <= 16) assert(!SA.S.buyable('cannon_heavy'), '公爵战前提前卖重炮');
    if (next > prev) {
      const sample = SA.newCell('plate', prev), ingots = SA.S.d.ingots;
      SA.S.d.ingots = { wootz: 2, aether: 2 };
      assert(!SA.S.matUpInfo(sample).ok && !SA.S.upgradeMaterial(sample, { to: next }));
      assert(!SA.Camp.claimSalvage({ id: 'track', mt: next }));
      assert.deepEqual([...SA.Camp.salvageOptions([{ id: 'track', mt: next }])], []);
      SA.S.d.ingots = ingots;
      entry.start();
      SA.V.each(opts.enemyVehicle, cell => assert.equal(cell.mt, next, '晋级车材料：' + number));
    }
    clearEntry(entry, st);
    if (mainFields.has(number)) clearMainGauntlet(mainFields.get(number));
    assert.equal(SA.Camp.crownWins(), index + 1);
    assert.equal(SA.Camp.maxMat(), next);
    assert.equal(SA.Camp.done(), number === 34);
    if (next > prev) assert(SA.S.matUpInfo(SA.newCell('plate', prev)).ok, '晋级后仍不能升材');
    if (number === 3) {
      assert(SA.Camp.has('shop') && !SA.Camp.has('street'), '三场教程后先开店和商业赛');
      for (const id of ['bucket', 'tank_s']) assert(SA.Camp.owns(id, 1), '教程后缺配件：' + id);
      for (const id of ['tank_tall', 'cannon_m', 'cockpit_pair']) assert(!SA.Camp.owns(id, 1), '教程提前赠送了 ' + id);
      assert.deepEqual(Array.from(SA.S.arenaEntries('commercial'), e => e.rank), [1, 2, 3]);
      assert.equal(SA.S.arenaEntries('camp')[0].number, 6);
      assert(SA.S.arenaEntries('camp')[0].lock);
      opts = null; SA.S.arenaEntries('camp')[0].start();
      assert.equal(opts, null, '海选前冠军预览不能开赛');
      clearCommercial();
      assert.equal(SA.S.arenaEntries('elite').length, 0);
    }
    if (number === 16) {
      assert(SA.S.buyable('cannon_heavy'));
      const cash = SA.S.d.money, count = SA.S.invCount('cannon_heavy', 4);
      assert(SA.S.buy('cannon_heavy'));
      assert.equal(SA.S.d.money, cash - prices.cannon_heavy);
      assert.equal(SA.S.invCount('cannon_heavy', 4), count + 1);
      SA.S.save();
    }
    if (number > 3) clearCommercial();
    clearOptional();
  }
  assert.equal(visited.size, 34);
  assert.equal(optional.size, 25);
  assert.equal(sideWon.size, 13);
  const honorExtraCount = (SA.RULES.league?.honorExtras || []).length;
  assert.equal(SA.S.d.wins, 34 + 13 + 3 + honorExtraCount + mainFields.size, '原关卡、支线、海选、荣誉赛与主线突围的胜场应分别记入');
  assert(sides.every(ep => SA.Side.won(ep.id)), '额外挑战未全部完成');
  const active = Object.keys(SA.MODULES).filter(id => !SA.RETIRED[id] && !SA.isParkedPart(id));
  assert.equal(active.length, 56);
  assert.deepEqual([...acquired].sort(), active.sort(), '全通关后仍缺模块种类');
  // 打完原 34 台车可以领齐基础模块，不依赖另 13 场的专属型号。
  const mainModules = new Set(stages.flatMap(st => st.rewardItems.map(item => item.id)));
  SA.V.each(SA.S.starterVehicle(), cell => mainModules.add(cell.id));
  assert.deepEqual([...mainModules].sort(), active.sort());
  assert.equal(Object.keys(SA.S.d.uniqueClaims).length, 26);
  assert.equal(SA.S.d.stockCells.filter(cell => SA.uniqueRule(cell)).length, 26);
  assert(SA.Camp.done() && !SA.Camp.pending() && SA.Camp.has('season'));
  assert(SA.S.arenaEntries('camp').every(e => e.replay));
  // 六轮按强度排开，三套阵容循环。材料和奖金封顶后仍应按实际赛季换车。
  const firstPrizes = [360, 500, 760, 900, 1300, 1600];
  assert.equal(SA.OPPONENTS.length, firstPrizes.length);
  const lineups = [], names = new Set(), layouts = new Set();
  for (const [season, mt, hpMul] of [[1, 4, 1], [2, 5, 1], [3, 6, 1], [4, 6, 1], [5, 6, 1.1], [6, 6, 1.2], [7, 6, 1.2], [60, 6, 1.2]]) {
    SA.S.d.season = season;
    const lineup = [], grounds = new Set();
    let previous = 0;
    for (let i = 0; i < firstPrizes.length; i++) {
      SA.S.d.round = i;
      const op = SA.S.opponent(), entry = SA.S.arenaEntries('tour')[i];
      const stats = SA.V.stats(entry.v);
      assert(stats.canDeploy && stats.weapons && !stats.blocked.length && !SA.V.hasParkedParts(entry.v), op.name + ' 在第 ' + season + ' 季无法正常开火');
      assert.equal(op.mt, mt);
      assert.equal(op.hpMul, hpMul);
      assert.equal(entry.prize, Math.round(firstPrizes[i] * (1 + 0.3 * Math.min(5, season - 1))));
      assert(entry.rating > previous, op.name + ' 的强度低于上轮');
      previous = entry.rating;
      assert(SA.TERRAINS[entry.terrain] && entry.blurb);
      assert.equal(entry.pilot, SA.OPPONENTS[i].pilot);
      assert.equal(entry.met, season > 3, '新座驾不能沿用车手上季的交手记录');
      assert.equal(SA.S.tourFoe().name, entry.name);
      assert.equal(SA.S.arenaEntries('tour')[i].name, entry.name);
      grounds.add(entry.terrain);
      lineup.push([entry.name, entry.terrain, op.tactic]);
      if (season <= 3) {
        names.add(entry.name);
        layouts.add(JSON.stringify([op.rows, op.sides]));
        for (const old of lineups) assert.notEqual(entry.terrain, old[i][1], '同一签位应当换场地');
      }
      entry.start();
      assert.equal(SA.S.arenaEntries('tour')[i].met, true);
      assert.equal(opts.enemyName, entry.name);
      assert.equal(opts.terrain, entry.terrain);
      assert.equal(opts.tactic, op.tactic);
      assert.deepEqual(opts.enemyVehicle, entry.raw);
      assert.equal(opts.hpMul, hpMul);
      assert.equal(opts.style, op.style);
      assert.equal(SA.V.stats(SA.V.battleCopy(opts.enemyVehicle, opts.hpMul, true)).rating, entry.rating);
      // 第二季首车在土坡后要有机会打出第二轮高抛。按出膛事件计数，允许个别开局被抢先拆炮。
      if (season === 2 && i === 0) {
        const rival = SA.S.opponent(5).vehicle;
        let returned = 0;
        for (const seed of [1, 2, 3]) {
          let lobbed = 0;
          SA.Battle.simulate({ p: rival, e: op.vehicle, pStyle: 'kite', pAim: 0.8,
            eStyle: op.style, eAim: op.aim, eTactic: op.tactic, terrain: op.terrain, seed,
            onEvent(type, data, t) {
              if (type === 'fire' && !data.p && data.id === 'mortar' && t < 8) lobbed++;
            } });
          if (lobbed >= 2) returned++;
        }
        assert(returned >= 2, '铜水壶在多数对局中来不及还击第二轮');
      }
      // 舞者换车保留双节四足。末两轮的装车和名号要与战役对手区分开。
      if (i === 3) {
        assert.equal(opts.style, 'rush', '舞者应主动用撞角逼近');
        assert.equal(stats.byId.quad, 2);
        assert.equal(stats.byId.mg2, 2);
        assert.equal(stats.byId.spike, 1);
      }
      if (i === 4) assert.equal(stats.byId.rocket_rack, 1);
      if (i === 5) assert.notEqual(op.name, stages.at(-1).name);
    }
    assert.equal(grounds.size, firstPrizes.length);
    if (season <= 3) lineups.push(lineup);
    else assert.deepEqual(lineup, lineups[(season - 1) % 3]);
  }
  assert.equal(names.size, 18);
  assert.equal(layouts.size, 18);
  SA.S.d.season = 1;
  SA.S.d.round = 0;
  // 每轮只能挑战当轮对手，先前打开的列表不能重复启动比赛。换季重新从第一位揭晓。
  const firstTour = SA.S.arenaEntries('tour')[0];
  // 留有贷款或下注的老存档也只能结算一份。第一次失败输掉赌注，重试平局退还赌注并发出场费。
  const wallet = SA.S.d.money, played = SA.S.d.battles, lost = SA.S.d.losses;
  SA.S.d.debt = 100;
  for (const draw of [false, true]) {
    SA.S.placeBet(40, 2);
    firstTour.start();
    const attempt = result(false, { draw });
    SA.S.settleBattle(attempt);
    assert.equal(SA.S.d.round, 0);
    assert.equal(SA.S.d.bet, null);
    assert.equal(SA.S.d.losses, lost + 1);
    assert.equal(SA.S.d.battles, played + (draw ? 2 : 1));
    // 首轮奖金 £360 的一成按 £5 取整，另退本轮下注的本金。
    assert.equal(SA.S.d.money, wallet - 40 + (draw ? 35 : 0));
    assert.equal(SA.S.d.debt, draw ? 121 : 110);
    rejectDuplicate(attempt);
  }
  SA.S.d.debt = 0;
  const champion = SA.S.d.champion, aether = SA.S.d.ingots.aether || 0;
  let openingWin;
  for (let i = 0; i < SA.OPPONENTS.length; i++) {
    const rows = SA.S.arenaEntries('tour');
    assert.equal(rows.length, i + 1);
    assert.deepEqual(Array.from(rows.filter(e => !e.lock), e => e.key), [i]);
    rows[i].start();
    assert.equal(opts.mode, 'tournament');
    const victory = result(true), startMoney = SA.S.d.money;
    if (i === 0) openingWin = victory;
    SA.S.settleBattle(victory);
    const final = i === SA.OPPONENTS.length - 1;
    assert.equal(SA.S.d.money, startMoney + rows[i].prize, '锦标赛奖金与赛前报价不同');
    assert.equal(SA.S.d.round, final ? 0 : i + 1);
    assert.equal(SA.S.d.season, final ? 2 : 1);
    assert.equal(SA.S.d.champion, champion + Number(final));
    assert.equal(SA.S.d.ingots.aether || 0, aether + Number(final));
    rejectDuplicate(victory);
    if (final) {
      SA.S.load();
      assert.equal(SA.S.d.season, 2);
      assert.equal(SA.S.d.round, 0);
      assert.equal(SA.S.d.champion, champion + 1);
      assert.equal(SA.S.d.ingots.aether, aether + 1);
      rejectDuplicate(victory);
      rejectDuplicate(openingWin);
    }
    opts = null;
    rows[i].start();
    assert.equal(opts, null, '上一轮仍能开赛');
  }
  assert.equal(SA.S.arenaEntries('tour').length, 1);
  firstTour.start();
  assert.equal(opts, null, '上一赛季的首轮仍能开赛');
  // 保留同一个场次号，单独验证赛季与对手的约束，避免前两项被流水号校验掩盖。
  SA.S.arenaEntries('tour')[0].start();
  for (const invalid of [{ season: 1 }, { round: 1 }, { contract: undefined }])
    rejectDuplicate(result(true, { opts: { ...opts, ...invalid } }));
  const street = SA.S.arenaEntries('street')[0];
  street.start();
  const outing = result(true);
  SA.S.settleBattle(outing);
  rejectDuplicate(outing);
  assert(SA.S.sellStock('tank_s', 1) > 0);
  assert(SA.S.buy('tank_s'), '已通关赠品不能补购');
  const completed = JSON.parse(JSON.stringify(SA.S.d));
  // 同种同材质可以有多个唯一型号，换装时仍要取回所选实例。
  const v = SA.V.fromCells('同材质换装', []);
  SA.S.addInv('quad', 1, 4);
  for (const key of ['quad:knight', 'quad:mantis', null]) {
    const cur = SA.V.at(v, 'body', 10, 6);
    SA.S.installStock(v, 'quad', 10, 6, 4, 'body', cur, [], key);
    const part = v.body[10][6];
    assert(part && part.id === 'quad');
    assert.equal(SA.uniqueRule(part)?.key || null, key);
    assert.equal(part.look, SA.uniqueByKey(key)?.look);
  }
  assert.equal(SA.S.stockOptions('quad', 4).filter(cell => SA.uniqueRule(cell)).length, 2);
  SA.S.restartGame();
  assert.equal(memory.get('steam_arena_save_v2'), legacy);
  assert.equal(memory.get('steam_arena_blueprints_v1'), library);
  assert.equal(SA.Camp.current().stageRef, '0:0');
  assert.equal(Object.keys(SA.S.d.inv).length, 0);
  const freshSave = JSON.parse(JSON.stringify(SA.S.d));

  // 原九场赛制已通过寡妇的存档曾经看到第 4、5、7、8、9 场。保留这些对手和已售
  // 配件的购买权。下一批仍按新节奏开放，移到后面的旧赠品不能再预告或发第二次。
  const prior = JSON.parse(JSON.stringify(freshSave));
  const dock = byNumber.get(10);
  Object.assign(prior.camp, { ch: dock.ci, st: dock.si, mat: 2, rivals: { 4: 1 }, armoryGranted: true });
  delete prior.camp.openThrough;
  prior.opening.phase = 'complete';
  prior.money = 391;
  memory.set('steam_arena_save_v3', JSON.stringify(prior));
  SA.S.load(); SA.Camp.backfill();
  const priorStock = stock();
  for (const n of [4, 5, 7, 8, 9]) {
    const row = SA.S.arenaEntries(SA.Camp.category(n)).find(e => e.number === n);
    assert(row && row.replay === (n === 4), '旧赛程或可选胜场丢失：' + n);
  }
  for (const id of ['scatter_gun', 'slope_armor']) {
    assert.equal(SA.S.invCount(id), 0, '旧档补发已售配件：' + id);
    assert(SA.S.buyable(id), '旧档已售配件不能重购：' + id);
  }
  const former = SA.S.arenaEntries('elite').find(e => e.number === 9);
  assert(!former.gifts.some(item => item.id === 'scatter_gun'), '旧档再次预告散射炮');
  SA.S.load(); SA.Camp.backfill();
  assert.equal(stock(), priorStock);
  assert.equal(SA.S.d.money, 391);
  SA.S.arenaEntries('elite').find(e => e.number === 9).start();
  SA.S.settleBattle(result(true));
  assert.equal(SA.S.d.camp.rivals[9], 1);
  assert.equal(SA.S.invCount('scatter_gun'), 0, '旧档再次领取已售散射炮');
  SA.Camp.win();
  assert(SA.S.arenaEntries('elite').some(e => e.number === 11 && e.next));
  assert(!SA.S.arenaEntries('elite').some(e => e.number === 12), '旧档迁移后提前看到未来整组比赛');

  // 线性旧档保留已胜可选赛及资产。迁移只能跳过尚未打的可选节点，不能把它们标成获胜。
  for (const nextNumber of byNumber.keys()) {
    const old = JSON.parse(JSON.stringify(freshSave)), nextStage = byNumber.get(nextNumber);
    Object.assign(old.camp, { ch: nextStage.ci, st: nextStage.si, done: false, mat: 1,
      feat: ['garage', 'shop', 'season'], roster: 3 });
    delete old.camp.rivals;
    delete old.camp.openThrough;
    delete old.camp.armoryGranted;
    old.money = 321; old.ingots = { wootz: 2, aether: 1 };
    // 模拟已出售的原固定赠品。库存为空也不能让迁移重复补发。
    old.inv = {}; old.stockCells = []; old.uniqueClaims = {};
    memory.set('steam_arena_save_v3', JSON.stringify(old));
    SA.S.load(); SA.Camp.backfill();
    assert.equal(SA.Camp.current().challenge.number, crown.find(n => n >= nextNumber));
    assert.equal(SA.Camp.crownWins(), crown.filter(n => n < nextNumber).length);
    assert.equal(SA.Camp.maxMat(), Math.min(SA.MAT_MAX, 1 + promotions.filter(n => n < nextNumber).length));
    for (const st of stages.filter(s => !crown.includes(s.challenge.number)))
      assert.equal(SA.Camp.beaten(st.ci, st.si), st.challenge.number < nextNumber, '旧档可选胜场映射');
    assert.equal(SA.S.d.money, 321, '旧档迁移改变金币');
    assert.equal(SA.S.d.ingots.wootz, 2, '旧档迁移重发锭');
    assert.equal(SA.S.d.ingots.aether, 1, '旧档迁移重发结晶');
    assert.equal(SA.S.invCount('cannon_m'), 0, '迁移不能补发已取消赠送或已经售出的中炮');
    // 线性赛制在棉花包送过普通四足。只向已过码头、尚未领过该底盘的档补发晋级套件。
    assert.equal(SA.S.invCount('quad'), nextNumber > 10 && nextNumber <= 14 ? 3 : 0, '旧档普通四足补发时点：' + nextNumber);
    // 同时缺少两份领取记录时，只按原进度补旧赛制中已经击败的车，不提前补开放但没打的比赛。
    for (const [n, id] of [[6, 'scatter_gun'], [10, 'mine_layer'], [14, 'water_cannon'], [18, 'flywheel'], [22, 'siege_cannon']])
      assert.equal(SA.S.invCount(id), Number(n < nextNumber), '旧档新装备补发时点：' + id);
    const migrated = stock();
    SA.S.save(); SA.S.load(); SA.Camp.backfill(); SA.Camp.backfill();
    assert.equal(stock(), migrated, '旧档迁移补给不幂等');
    assert(SA.Camp.has('season'), '迁移删除旧档既得权限');
  }

  // 早期十五关版本会曾以 done 标记结尾，扩充后仍应续打公爵；已售水罐不能再次发放。
  const oldFifteen = JSON.parse(JSON.stringify(freshSave));
  Object.assign(oldFifteen.camp, { ch: 2, st: 5, done: true, mat: 3, feat: ['garage', 'shop', 'season'] });
  delete oldFifteen.camp.roster; delete oldFifteen.camp.rivals;
  memory.set('steam_arena_save_v3', JSON.stringify(oldFifteen));
  SA.S.load(); SA.Camp.backfill();
  assert.equal(SA.Camp.current().challenge.number, 16);
  assert.equal(SA.Camp.done(), false);
  assert.equal(SA.S.invCount('tank_s'), 0, '十五关迁移重发已售水罐');
  const oldMigrated = stock();
  SA.S.save(); SA.S.load(); SA.Camp.backfill();
  assert.equal(stock(), oldMigrated, '十五关迁移不幂等');

  // 旧线性全通档没有 rivals 表，迁移仍需保留所有原赛胜场，且不能重发套件。
  const oldComplete = JSON.parse(JSON.stringify(completed));
  delete oldComplete.camp.rivals;
  memory.set('steam_arena_save_v3', JSON.stringify(oldComplete));
  SA.S.load();
  const completeStock = stock();
  SA.Camp.backfill();
  assert.equal(stock(), completeStock, '旧全通档重发套件');
  assert.equal(SA.Camp.crownWins(), 9);
  assert(stages.every(st => SA.Camp.beaten(st.ci, st.si)), '旧全通档丢失原胜场');

  // 完整通关档刷新后仍停在结尾，旧版本存档与蓝图库原样保留。
  memory.set('steam_arena_save_v3', JSON.stringify(completed));
  SA.S.load(); SA.Camp.backfill();
  assert(SA.Camp.done());
  assert.equal(SA.Camp.crownWins(), 9);
  assert.equal(memory.get('steam_arena_save_v2'), legacy);
  assert.equal(memory.get('steam_arena_blueprints_v1'), library);
  return { main: 34, crown: 9, qualifiers: 3, optional: optional.size, side: sideWon.size, modules: active.length,
    unique: 26, migration: true, rewardOnce: true, commercialReplay: true };
}

module.exports = { run };
if (require.main === module) console.log(run());
