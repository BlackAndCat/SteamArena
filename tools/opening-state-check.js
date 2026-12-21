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
assert.equal(SA.S.finishOpeningDuel(), false);
assert.equal(SA.Camp.stage(0, 0).rewardMoney, false);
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
// 真实零金币开局的第三胜才发出线补贴。重试不能提款，首胜到手可直接买齐第一轮改装。
for (let i = 0; i < 2; i++) {
  SA.S.arenaEntries('camp').find(x => x.next).start();
  SA.S.settleBattle(result({ win: false, draw: true }));
}
assert.equal(SA.S.d.money, firstPrize + secondPrize);
SA.S.arenaEntries('camp').find(x => x.next).start();
const qualified = result({ win: true });
SA.S.settleBattle(qualified);
assert.equal(SA.S.d.money, 450);
SA.S.settleBattle(qualified);
assert.equal(SA.S.d.money, 450);
for (const id of ['track', 'cannon_m', 'tank_tall']) assert(SA.S.buy(id), '出线改装买不到 ' + id);
assert.equal(SA.S.d.money, 22);
assert.equal(SA.S.invCount('bucket'), 1);
assert.equal(SA.S.invCount('cannon_s'), 1);
// 海选改装只余 22 镑时仍可直冲。首胜后若选购重甲，库存和余款应与原来的实物奖励一致。
assert(!SA.S.buyable('armor_heavy'));
SA.S.arenaEntries('camp').find(x => x.next).start();
const widow = result({ win: true });
SA.S.settleBattle(widow);
assert.equal(SA.S.invCount('armor_heavy'), 0);
assert(SA.S.buy('armor_heavy'));
SA.S.settleBattle(widow);
SA.S.save(); SA.S.load(); SA.Camp.backfill();
assert.equal(SA.S.d.money, 22 + 770);
assert.equal(SA.S.invCount('armor_heavy'), 1);
assert.equal(SA.S.restartGame(), true);
assert.equal(SA.S.d.opening.phase, 'duel');
console.log(JSON.stringify({ openingState: true, assembly: true, firstPrize, secondPrize, replaySafe: true, legacySafe: true }));
