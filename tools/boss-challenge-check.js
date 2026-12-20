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
  SA.Battle.simulate({ p: stages.at(-1).vehicle, e: engine.vehicle, pStyle: 'turtle', pAim: 0.5,
    eStyle: engine.style, eAim: engine.aim, eBoss: engine.boss, eTactic: engine.challenge.tactic, terrain: engine.terrain, seed: 21,
    onEvent(type, data, t) {
      if (type === 'fire' && !data.p && t < 6.4) shots.push({ t, id: data.id, x: data.x });
    } });
  assert.deepEqual(shots.map(s => s.id), ['side_cannon', 'side_cannon', 'side_cannon']);
  assert.deepEqual(shots.map(s => Math.floor(s.t / 1.6)), [0, 1, 2], '差分机应逐拍发射，第四拍换位');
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
  const names = new Set(), primary = new Set(), acquired = new Set();
  const promotions = [6, 10, 16, 22, 28, 34];
  // 比较实际店价。直射炮从熟铁起售，升至镀镍仍应比同材质重炮便宜。
  const prices = { mg_s: 75, mg_heavy: 180, mg: 260, mg2: 420, cannon_s: 135, mortar_s: 175,
    cannon_m: 240, side_cannon: 330, mortar: 450, cannon: 780, cannon_heavy: 1500 };
  for (const [id, price] of Object.entries(prices)) assert.equal(SA.buyPrice(id), price, '武器实购价：' + id);
  assert.deepEqual([2, 3, 4].map(mt => SA.cellValue({ id: 'cannon', mt })), [780, 960, 1230]);
  const wreck = SA.newCell('cannon', 4);
  wreck.hp = 0;
  assert.equal(SA.S.repairCost(wreck), Math.ceil(720 * SA.repairRate('cannon')), '维修不得重复收取武器溢价');
  SA.V.each(SA.S.d.vehicle, cell => acquired.add(cell.id));
  const stock = () => JSON.stringify([SA.S.d.inv, SA.S.d.stockCells, SA.S.d.uniqueClaims]);
  const counts = () => Object.fromEntries(Object.keys(SA.MODULES).map(id => [id, SA.S.invCount(id)]));
  let opts;
  SA.Battle.start = o => { opts = o; };
  const result = (win, extra = {}) => ({ mode: opts.mode, opts, win, replay: !!opts.replay,
    enemyName: opts.enemyName, prize: opts.prize, playerVehicle: SA.V.clone(SA.S.d.vehicle), survivors: [], ...extra });
  // 无编号、非法编号、越关以及尚未开放的额外挑战均不能改写新档。
  const initial = JSON.stringify(SA.S.d);
  for (const stageKey of [undefined, 'x', '3,0', '0,1']) {
    SA.S.settleBattle({ mode: 'campaign', win: true, opts: { stageKey }, playerVehicle: SA.V.clone(SA.S.d.vehicle) });
    assert.equal(JSON.stringify(SA.S.d), initial);
  }
  for (const ep of sides) {
    SA.S.settleBattle({ mode: 'side', win: true, opts: { sideId: ep.id }, playerVehicle: SA.V.clone(SA.S.d.vehicle) });
    assert.equal(JSON.stringify(SA.S.d), initial);
    assert(SA.V.stats(SA.Side.vehicle(ep)).canDeploy, '额外挑战车不合法：' + ep.id);
  }

  // 对普通奖励核对准确增量，对唯一奖励核对身份、材料、外观、聚合计数及领取账本。
  function verifyGifts(items, before) {
    const increments = {};
    for (const gift of items) {
      assert(gift.mt <= SA.Camp.maxMat(), '首胜提前发放未解锁材料：' + gift.id);
      acquired.add(gift.id);
      increments[gift.id] = (increments[gift.id] || 0) + gift.count;
      const rule = SA.uniqueByKey(gift.key || gift.id);
      if (rule) {
        assert(SA.S.hasUnique(rule.key), '缺少唯一件账本：' + rule.key);
        const cells = SA.S.d.stockCells.filter(cell => SA.uniqueRule(cell)?.key === rule.key);
        assert.equal(cells.length, 1, '唯一件实例缺失或重复：' + rule.key);
        assert.equal(cells[0].id, rule.id);
        assert.equal(cells[0].mt, rule.mt);
        assert(cells[0].mt <= SA.Camp.maxMat(), '唯一件绕过材料解锁：' + rule.key);
        if (rule.look) assert.equal(cells[0].look, rule.look);
      }
    }
    for (const [id, count] of Object.entries(increments)) assert.equal(SA.S.invCount(id), before[id] + count, '赠品数量不符：' + id);
  }

  // 开放一关就结算一关额外挑战，覆盖同组前置依赖，并检查它始终不推进主线。
  function clearOpenSides() {
    let entry;
    while ((entry = SA.S.arenaEntries('side').find(e => !e.replay))) {
      const ep = SA.Side.find(entry.key).ep, location = JSON.stringify(SA.S.d.camp);
      entry.start();
      assert.equal(opts.mode, 'side');
      assert(SA.Side.canStart(opts));
      assert(!SA.Side.canStart({ ...opts, ambush: true }));
      const before = counts(), untouched = stock();
      for (const draw of [false, true]) {
        SA.S.settleBattle(result(false, { draw }));
        assert.equal(stock(), untouched, '额外挑战失败或平局发出奖励');
        assert.equal(JSON.stringify(SA.S.d.camp), location);
      }
      const win = result(true);
      SA.S.settleBattle(win);
      assert(SA.Side.won(entry.key));
      assert.equal(SA.S.d.camp.ch + ',' + SA.S.d.camp.st, JSON.parse(location).ch + ',' + JSON.parse(location).st);
      verifyGifts(ep.rewardItems, before);
      const rewarded = stock();
      SA.S.settleBattle(win);
      assert.equal(stock(), rewarded, '额外挑战重复回调发出奖励');
      const replay = SA.S.arenaEntries('side').find(e => e.key === entry.key);
      assert(replay.replay);
      replay.start();
      SA.S.settleBattle(result(true));
      SA.S.load(); SA.Camp.backfill();
      assert.equal(stock(), rewarded, '额外挑战重打或读档发出奖励');
    }
  }

  for (const [i, st] of stages.entries()) {
    const entry = SA.S.arenaEntries('camp').find(e => e.next);
    // 按实际出战校验，不用配置自己的 promotion 反推预期。普通精英不进阶，提前获得锭也不能越级。
    const prev = 1 + promotions.filter(n => n <= i).length;
    const next = prev + Number(promotions.includes(i + 1));
    assert.equal(SA.Camp.maxMat(), prev);
    assert(Number.isFinite(entry.prize) && entry.prize > 0);
    if (entry.number <= 16) assert(!SA.S.buyable('cannon_heavy'), '公爵战前提前开放重炮');
    if (next > prev) {
      assert.equal(entry.prize, [330, 920, 1450, 1640, 2120, 3250][next - 2], '晋级战实发奖金');
      const sample = SA.newCell('plate', prev);
      const material = SA.MATS[next], ingots = SA.S.d.ingots;
      SA.S.d.ingots = { wootz: 2, aether: 2 };
      assert(!SA.S.matUpInfo(sample).ok && !SA.S.upgradeMaterial(sample, { to: next }));
      assert(!SA.Camp.claimSalvage({ id: 'track', mt: next }));
      assert.deepEqual([...SA.Camp.salvageOptions([{ id: 'track', mt: next }])], []);
      SA.S.d.ingots = ingots;
      assert.equal(material.mul > SA.MATS[prev].mul, true);
    }
    assert(entry && !entry.replay && entry.blurb && entry.name);
    assert.equal(entry.number, i + 1);
    assert.equal(SA.Camp.current().stageRef, st.stageRef);
    assert(SA.V.stats(st.vehicle).canDeploy, '主线车不合法：' + entry.number);
    assert.equal(SA.Side.ambushAt(entry.key), null, '主线被强制遭遇拦截');
    names.add(entry.name);
    const gift = st.challenge.gift, identity = gift.key || gift.id;
    assert(!primary.has(identity), '主奖励身份重复：' + identity);
    primary.add(identity);
    if (!gift.key) assert(!acquired.has(gift.id), '主奖励此前已经发放：' + gift.id);
    else assert(!SA.S.hasUnique(gift.key), '主奖励唯一身份已经领取：' + gift.key);
    // 后续保留的模块不能通过购买、蓝图补购或缴获绕过首胜。
    for (const future of stages.slice(i).map(s => s.challenge.gift).filter(g => !g.key || g.key === g.id)) {
      assert.equal(SA.Camp.owns(future.id, 1), false);
      assert.equal(SA.S.buyable(future.id), false);
      assert.equal(SA.Camp.salvageOptions([{ id: future.id, mt: 5 }]).length, 0);
      assert.equal(SA.Camp.claimSalvage({ id: future.id, mt: 1 }), false);
    }
    // 不能借普通件已解锁的机会，提前拿走主线或额外挑战保留的型号。
    const futureItems = [...stages.slice(i), ...sides.filter(ep => !SA.Side.won(ep.id))].flatMap(x => x.rewardItems);
    for (const item of futureItems.filter(x => x.key && x.key !== x.id)) {
      const cell = { id: item.id, mt: item.mt, unique: item.key };
      assert(!SA.S.hasUnique(item.key), '还未通关就拥有了专属型号：' + item.key);
      assert.equal(SA.Camp.salvageOptions([cell]).length, 0);
      assert.equal(SA.Camp.claimSalvage(cell), false);
      assert.equal(SA.Camp.claimReward(SA.uniqueByKey(item.key)), false);
    }
    if (!gift.key) {
      const bp = SA.V.layout(SA.S.d.vehicle);
      bp.ms = [SA.newCell(gift.id)];
      const plan = SA.S.Blueprints.plan(bp);
      assert(plan.blocked.length, gift.id + ' 可用蓝图提前补购');
      assert.equal(SA.S.Blueprints.applyPlan(plan), false);
    }
    entry.start();
    assert.equal(opts.stageKey, entry.key);
    if (next > prev) SA.V.each(opts.enemyVehicle, cell => assert.equal(cell.mt, next, '晋级车材料：' + entry.number));
    assert.equal(opts.enemyName, entry.name);
    const before = counts(), untouched = stock();
    for (const draw of [false, true]) {
      SA.S.settleBattle(result(false, { draw }));
      assert.equal(stock(), untouched, '主线失败或平局发出奖励');
      assert.equal(SA.Camp.current().stageRef, st.stageRef);
      assert.equal(SA.Camp.maxMat(), prev, '失败或平局提前解锁');
    }
    // 所有首胜均不给幸存件，证明固定赠品完整发放不依赖战场缴获。
    const win = result(true);
    SA.S.settleBattle(win);
    assert.equal(SA.Camp.maxMat(), next, '材料进度：' + entry.number);
    if (next > prev) assert(SA.S.matUpInfo(SA.newCell('plate', prev)).ok, '晋级后仍不能升材');
    if (i + 1 === 16) {
      // 可在公爵战后攒钱提前购入，也可等运煤列车的首胜保底，二者不冲突。
      assert(SA.S.buyable('cannon_heavy'));
      const cash = SA.S.d.money;
      assert(SA.S.buy('cannon_heavy'));
      assert.equal(SA.S.d.money, cash - prices.cannon_heavy);
      assert.equal(SA.S.invCount('cannon_heavy', 4), 1);
      SA.S.save();
    }
    if (i + 1 === 20) assert.equal(SA.S.invCount('cannon_heavy', 4), 2, '已提前购买仍须发放首胜重炮');
    verifyGifts(st.rewardItems, before);
    assert(SA.Camp.has('garage'));
    assert.equal(SA.Camp.done(), i === stages.length - 1, '主线提前或未按期通关');
    const rewarded = stock();
    SA.S.settleBattle(win);
    SA.S.load(); SA.Camp.backfill();
    assert.equal(SA.Camp.maxMat(), next, '读档后的晋级档位不一致');
    assert.equal(stock(), rewarded, '主线重复回调或读档多发');
    const replay = SA.S.arenaEntries('camp').find(e => e.key === entry.key);
    assert(replay.replay);
    replay.start();
    SA.S.settleBattle(result(true));
    assert.equal(stock(), rewarded, '主线重打多发');
    clearOpenSides();
  }
  assert.equal(names.size, 34);
  assert.equal(primary.size, 34);
  assert(sides.every(ep => SA.Side.won(ep.id)), '额外挑战未全部开放完成');
  const active = Object.keys(SA.MODULES).filter(id => !SA.RETIRED[id] && !SA.isParkedPart(id));
  assert.equal(active.length, 45);
  assert.deepEqual([...acquired].sort(), active.sort(), '全通关后仍缺模块种类');
  // 主线单独通关也能领齐全部基础模块，额外挑战只补专属型号。
  const mainModules = new Set(stages.flatMap(st => st.rewardItems.map(item => item.id)));
  SA.V.each(SA.S.starterVehicle(), cell => mainModules.add(cell.id));
  assert.deepEqual([...mainModules].sort(), active.sort());
  assert.equal(Object.keys(SA.S.d.uniqueClaims).length, 25);
  assert.equal(SA.S.d.stockCells.filter(cell => SA.uniqueRule(cell)).length, 25);
  assert(SA.Camp.done() && !SA.Camp.pending() && SA.Camp.has('season'));
  assert(SA.S.arenaEntries('camp').every(e => e.replay));
  assert(SA.S.arenaEntries('tour').some(e => e.next || !e.lock));
  assert(SA.S.sellStock('tank_s', 1) > 0);
  assert(SA.S.buy('tank_s'), '已通关赠品出售后不能重新购买');
  const completed = JSON.parse(JSON.stringify(SA.S.d));
  // 同种同材质可以同时有普通件和多个唯一件。先装后到的型号，再换回第一件，不能因合并计数取错。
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
  assert.equal(SA.S.stockOptions('quad', 4).filter(x => SA.uniqueRule(x)).length, 2);
  SA.S.restartGame();
  assert.equal(memory.get('steam_arena_save_v2'), legacy);
  assert.equal(memory.get('steam_arena_blueprints_v1'), library);
  assert.equal(SA.Camp.current().stageRef, '0:0');
  assert.equal(Object.keys(SA.S.d.inv).length, 0);

  // 重建十五关版本的旧档：保留原首胜件，模拟原件已出售，新增赠品只能补发一次。
  for (const st of stages.slice(0, 15)) SA.S.addInv(st.si === 0 && st.ci === 0 ? 'tank_s' : st.challenge.gift.id, st.rewardItems[0].count, st.rewardItems[0].mt);
  assert(SA.S.sellStock('tank_s', 1) > 0, '未重建旧版的首胜水罐');
  Object.assign(SA.S.d.camp, { ch: 2, st: 5, done: true, mat: 3, feat: ['garage', 'shop', 'season'] });
  delete SA.S.d.camp.roster;
  SA.S.save(); SA.S.load();
  const beforeUpgrade = counts();
  SA.Camp.backfill();
  assert.equal(SA.Camp.current().challenge.number, 16);
  assert.equal(SA.Camp.done(), false);
  assert(SA.Camp.has('season'), '迁移删掉旧档既得权限');
  assert.equal(SA.S.invCount('tank_s'), 0, '迁移重发已出售的原奖励');
  const oldExtras = stages.slice(0, 15).flatMap(st => st.challenge.extras || [])
    .map(x => x.id === 'tank_s' ? { ...x, id: 'cannon_s' } : x);
  verifyGifts(oldExtras, beforeUpgrade);
  const upgraded = stock();
  SA.S.load(); SA.Camp.backfill(); SA.Camp.backfill();
  assert.equal(stock(), upgraded, '新增奖励补发不幂等');
  assert.equal(memory.get('steam_arena_save_v2'), legacy);
  assert.equal(memory.get('steam_arena_blueprints_v1'), library);
  // 完整通关档刷新后仍停在结尾，不回退到扩展前关号。
  memory.set('steam_arena_save_v3', JSON.stringify(completed));
  SA.S.load(); SA.Camp.backfill();
  assert(SA.Camp.done());
  return { main: 34, side: 13, modules: active.length, unique: 25, migration: true, rewardOnce: true };
}

module.exports = { run };
if (require.main === module) console.log(run());
