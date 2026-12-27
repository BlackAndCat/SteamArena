/* 新开局状态回归，全部使用隔离内存存档，不接触玩家存档。 */
'use strict';
const assert = require('assert');
const { loadGame } = require('./game-runtime');
const { SA, context } = loadGame(), memory = new Map();
context.localStorage = { getItem: key => memory.get(key) || null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };

// 旧档即使没有战绩也沿用其车辆和资产，只有存档缺失及玩家明确重开才进入序战。
SA.S.reset();
SA.S.d.money = 17; SA.S.save(); SA.S.load();
assert.equal(SA.S.d.money, 17);
assert.equal(SA.S.d.opening, undefined);
assert.equal(SA.S.skipTutorial(), false, '没有序战标记的旧档不能被改写');
assert.equal(SA.S.finishOpeningDuel(), false);
assert.equal(SA.Camp.stage(0, 0).rewardMoney, false);

// 有些浏览器允许写入却暂时拒绝读取。临时序战、跳过与补发都不能覆盖未读取的正式进度。
const key = 'steam_arena_save_v3', saved = memory.get(key), getItem = context.localStorage.getItem;
const denyRead = () => { throw Error('拒绝读取'); };
context.localStorage.getItem = denyRead;
SA.S.load(); SA.Camp.backfill();
assert.equal(SA.S.d.opening.phase, 'duel');
assert.equal(SA.S.save(), false);
assert.equal(SA.S.skipTutorial(), false);
assert.equal(memory.get(key), saved);
context.localStorage.getItem = getItem;
assert.equal(SA.S.save(), false);
assert.equal(memory.get(key), saved);
SA.S.load();
assert.equal(SA.S.d.money, 17);
assert.equal(SA.S.save(), true);

// 确认空槽后首次写入仍可能失败。重试时另一标签页已经保存的进度也要保护。
memory.clear();
context.localStorage.getItem = denyRead;
SA.S.load();
context.localStorage.getItem = getItem;
const storeItem = context.localStorage.setItem;
context.localStorage.setItem = () => { throw Error('存储已满'); };
assert.equal(SA.S.save(), false);
context.localStorage.setItem = storeItem;
memory.set(key, saved);
assert.equal(SA.S.save(), false);
assert.equal(memory.get(key), saved);

// 若权限恢复后确认本来没有进度，仍可正常保存这一局。
memory.clear();
context.localStorage.getItem = denyRead;
SA.S.load();
context.localStorage.getItem = getItem;
assert.equal(SA.S.save(), true);
assert.equal(JSON.parse(memory.get(key)).opening.phase, 'duel');
memory.clear(); SA.S.load();
assert.equal(SA.S.d.opening.phase, 'duel');
SA.S.save(); SA.S.load();
assert.equal(SA.S.d.opening.phase, 'duel');
assert.equal(SA.S.finishOpeningDuel(), true);
assert.equal(SA.S.d.opening.phase, 'build');
assert.equal(SA.S.d.money, 0);
assert.equal(SA.Camp.has('garage'), true);
assert.deepEqual(Object.keys(SA.V.countIds(SA.S.d.vehicle)), []);
assert.deepEqual(Object.fromEntries(Object.entries(SA.S.d.inv)), { boiler_s: 1, mg_s: 1, helmet: 1, track: 1 });
const inventory = JSON.stringify(SA.S.d.inv);
assert.equal(SA.S.finishOpeningDuel(), false);
SA.S.save(); SA.S.load(); SA.Camp.backfill();
assert.equal(JSON.stringify(SA.S.d.inv), inventory);
assert.equal(SA.S.d.money, 0);

// 通过车间同一安装接口免费拼装，刷新保持部分装配，未装机枪时不能提前出战。
const reference = SA.S.starterVehicle(), parts = [];
SA.V.each(reference, (cell, r, c, layer) => parts.push({ cell, r, c, layer }));
const order = ['track', 'boiler_s', 'helmet', 'mg_s'];
parts.sort((a, b) => order.indexOf(a.cell.id) - order.indexOf(b.cell.id));
let opts;
SA.Battle.start = value => { opts = value; };
for (const { cell, r, c, layer } of parts) {
  if (cell.id === 'mg_s') {
    assert.equal(SA.S.openingReady(), false);
    SA.S.arenaEntries('camp').find(x => x.next).start();
    assert.equal(opts, undefined);
    assert.equal(SA.S.d.opening.phase, 'build');
  }
  SA.S.installStock(SA.S.d.vehicle, cell.id, r, c, cell.mt || 1, layer, null, [], null);
  SA.S.save(); SA.S.load();
}
assert.equal(SA.S.openingReady(), true);
assert.equal(SA.S.d.money, 0);
assert.deepEqual(Object.keys(SA.S.d.inv), []);
SA.S.arenaEntries('camp').find(x => x.next).start();
assert.equal(SA.S.d.opening.phase, 'complete');
assert.equal(opts.rewardMoney, true);

// 原作者奖金仅随首胜发放，失败、平局、重复结算和重打均不可重复领钱或小炮。
function result(extra = {}) {
  return { mode: 'campaign', opts, enemyName: opts.enemyName, prize: opts.prize, playerVehicle: SA.V.clone(SA.S.d.vehicle), survivors: [], ...extra };
}
// 败、平、胜是三次独立出战。每次重试从赛程入口取得新的场次号，只有重复回调才复用旧结果。
SA.S.settleBattle(result({ win: false }));
SA.S.arenaEntries('camp').find(x => x.next).start();
SA.S.settleBattle(result({ win: false, draw: true }));
assert.equal(SA.S.d.money, 0);
SA.S.arenaEntries('camp').find(x => x.next).start();
const first = result({ win: true }), firstPrize = opts.prize;
assert(firstPrize > 0);
SA.S.settleBattle(first);
assert.equal(SA.S.d.money, firstPrize);
assert.equal(SA.S.invCount('cannon_s'), 1);
SA.S.settleBattle(first);
assert.equal(SA.S.d.money, firstPrize);
SA.S.arenaEntries('camp').find(x => x.key === '0,0').start();
SA.S.settleBattle(result({ win: true, replay: true }));
assert.equal(SA.S.d.money, firstPrize);
SA.S.arenaEntries('camp').find(x => x.next).start();
const secondPrize = opts.prize;
assert(secondPrize > 0);
SA.S.settleBattle(result({ win: true }));
assert.equal(SA.S.d.money, firstPrize + secondPrize);
SA.S.save(); SA.S.load(); SA.Camp.backfill();
assert.equal(SA.S.d.money, firstPrize + secondPrize);
assert.equal(SA.S.invCount('cannon_s'), 1);
assert.equal(SA.S.d.opening.phase, 'complete');
// 教程赛只发三笔首胜奖金，重试不能提款。
for (let i = 0; i < 2; i++) {
  SA.S.arenaEntries('camp').find(x => x.next).start();
  SA.S.settleBattle(result({ win: false, draw: true }));
}
assert.equal(SA.S.d.money, firstPrize + secondPrize);
SA.S.arenaEntries('camp').find(x => x.next).start();
const qualified = result({ win: true });
SA.S.settleBattle(qualified);
assert.equal(SA.S.d.money, 200);
SA.S.settleBattle(qualified);
assert.equal(SA.S.d.money, 200);
assert.equal(SA.S.invCount('bucket'), 1);
assert.equal(SA.S.invCount('cannon_s'), 1);
// 正常通关和快进必须带来完全相同的装车加库存总数、商店权限和海选资格。
function assets() {
  const { vehicle, inv, money, camp } = SA.S.d, parts = { ...inv };
  SA.V.each(vehicle, cell => { parts[cell.id] = (parts[cell.id] || 0) + 1; });
  return { parts, money, feat: [...camp.feat], mods: [...camp.mods], ch: camp.ch, st: camp.st, mat: camp.mat };
}
const earned = assets();
assert.deepStrictEqual(earned.parts, { mg_s: 1, boiler_s: 1, track: 1, helmet: 1, cannon_s: 1, tank_s: 1, plate: 2, bucket: 1 });
assert(!SA.S.buyable('open_frame'), '教程结束后不应提前开放镂空框架');
// 海选结束前不能挑战寡妇或购买重甲。三场海选只发各自首胜奖，不代领冠军赛奖。
assert(!SA.S.buyable('armor_heavy'));
for (let round = 0; round < 3; round++) {
  assert(SA.S.arenaEntries('camp')[0].lock);
  SA.S.arenaEntries('qualifier')[0].start();
  assert.equal(opts.stageKey, 'qualifier:' + round);
  SA.S.settleBattle(result({ win: true }));
}
assert.equal(SA.S.d.money, 200 + SA.RULES.league.qualifiers.reduce((sum, rule) => sum + rule.prize, 0));
for (const id of ['track', 'tank_tall']) assert(SA.S.buy(id), '出线改装买不到 ' + id);
const balance = SA.S.d.money;
SA.S.arenaEntries('camp').find(x => x.next).start();
const widow = result({ win: true });
SA.S.settleBattle(widow);
assert.equal(SA.S.invCount('armor_heavy'), 0);
assert(SA.S.buy('armor_heavy'));
SA.S.settleBattle(widow);
SA.S.save(); SA.S.load(); SA.Camp.backfill();
assert.equal(SA.S.d.money, balance + widow.prize - SA.buyPrice('armor_heavy'));
assert.equal(SA.S.invCount('armor_heavy'), 1);
assert.equal(SA.S.skipTutorial(), false, '正式比赛后不能重新领取教程奖励');

// 从新档、组装中和打过一场、两场时分别跳过。读档后不能重复领取，也不能伪造比赛记录。
for (const step of [-1, 0, 1, 2]) {
  assert(SA.S.restartGame());
  if (step >= 0) {
    SA.S.finishOpeningDuel();
    for (const { cell, r, c, layer } of parts.slice(0, step ? 4 : 2))
      SA.S.installStock(SA.S.d.vehicle, cell.id, r, c, 1, layer, null, [], null);
    SA.S.d.vehicle.name = '快进回归';
  }
  for (let i = 0; i < step; i++) {
    SA.S.arenaEntries('camp').find(x => x.next).start();
    SA.S.settleBattle(result({ win: true }));
  }
  assert(SA.S.skipTutorial());
  SA.S.load(); SA.Camp.backfill();
  assert.deepStrictEqual(assets(), earned);
  if (step >= 0) assert.equal(SA.S.d.vehicle.name, '快进回归');
  assert.equal(SA.S.d.wins, Math.max(0, step));
  assert.equal(SA.S.d.battles, Math.max(0, step));
  assert(SA.S.d.opening.skipped && SA.S.openingReady());
  assert.deepStrictEqual({ ...SA.S.d.inv }, { mg_s: 1, plate: 1, bucket: 1 });
  assert.equal(SA.UI.raceGoal().mode, 'qualifier');
  assert.equal(SA.S.arenaEntries('qualifier')[0].key, 'qualifier:0');
  assert.equal(SA.S.arenaEntries('commercial').length, 3);
  assert(SA.S.arenaEntries('camp')[0].lock);
  assert.equal(SA.S.skipTutorial(), false);
  assert.deepStrictEqual(assets(), earned);
}
// 写入失败保留原存档和内存里的原车，下一次仍可正常开始。
assert(SA.S.restartGame());
const original = SA.S.d, setItem = context.localStorage.setItem;
context.localStorage.setItem = () => { throw Error('存储已满'); };
assert.equal(SA.S.skipTutorial(), false);
assert.strictEqual(SA.S.d, original);
context.localStorage.setItem = setItem;
assert.equal(SA.S.restartGame(), true);
assert.equal(SA.S.d.opening.phase, 'duel');
assert(SA.S.canSkipTutorial() && !SA.S.d.opening.skipped);
console.log(JSON.stringify({ openingState: true, assembly: true, firstPrize, secondPrize, replaySafe: true, legacySafe: true }));
