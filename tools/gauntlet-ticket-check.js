// 正式签位、战报与跨档回归。只用内存存储和本项目的战斗视图接口，不打开或覆写任何玩家存档。
// node tools/gauntlet-ticket-check.js
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');

// 普通关号和冠军轮次不改。主赛程每次只能有一张待打签，上一张的首胜由荣誉页领取时也应解除门禁。
{
  const { SA: game } = loadGame();
  const { S, Camp, Battle } = game;
  S.load(); assert(S.skipTutorial());
  require('./qualifier-fixture').qualify(game);
  const next = () => S.arenaEntries('camp').filter(e => e.next);
  const four = [[10, 'parade'], [16, 'floe'], [22, 'channel'], [28, 'express']];
  for (const n of [6, 10, 16, 22, 28]) {
    assert.deepEqual(Array.from(next(), e => e.number), [n]);
    const row = next()[0];
    assert(!row.gauntlet && row.number === n);
    Camp.win();
    assert(S.save()); S.load({ backfill: true });
    if (n === 6) { assert(!S.arenaEntries('camp').some(e => e.gauntlet)); continue; }
    const field = four.find(pair => pair[0] === n)[1];
    assert.deepEqual(Array.from(next(), e => e.terrain), [field], '主线未穿插 ' + field);
    assert(next()[0].gauntlet && !next()[0].replay);
    const before = Camp.crownWins(), after = Camp.current();
    assert(!Camp.available(after.ci, after.si), '能跳过本轮突围直达下位冠军');
    const sign = entry => {
      let ticket;
      const start = Battle.start;
      Battle.start = o => { ticket = o; };
      try { assert(entry.start()); } finally { Battle.start = start; }
      assert(ticket && S.gauntletTicket(ticket));
      return ticket;
    };
    const failed = sign(next()[0]);
    S.settleBattle({ opts: failed, mode: 'campaign', replay: false, win: false, retreated: true });
    S.load({ backfill: true });
    assert.equal(next()[0].terrain, field);
    const opts = sign(n === 16 ? S.gauntletEntries('elite').find(e => e.terrain === field) : next()[0]);
    const money = S.d.money;
    const report = { opts, mode: 'campaign', replay: false, win: true };
    S.settleBattle(report); S.settleBattle(report);
    S.load({ backfill: true });
    assert.equal(S.d.money, money + opts.prize);
    assert.equal(Camp.crownWins(), before);
    assert.deepEqual(Array.from(next(), e => e.number), [after.challenge.number]);
    for (const group of ['elite', 'camp']) {
      const again = S.gauntletEntries(group).find(e => e.terrain === field);
      assert(again.replay && !again.prize && !again.next);
    }
  }
}

let api, opts, report;
const { SA, context } = loadGame({ battleView(hooks) {
  api = hooks;
  return { gameSpeed: () => 1, start(ticket) { opts = ticket; }, emit() {}, teardown() {},
    presentResult(result) { report = result; } };
} });
const { S, V, Battle } = SA;
const memory = new Map();
context.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };
SA.nav = SA.go = SA.UI.topbar = () => {};
const key = 'steam_arena_save_v3';
const entries = group => S.gauntletEntries(group);
const snapshot = () => JSON.stringify(S.d);
const inventory = () => JSON.stringify([S.d.inv, S.d.stockCells, S.d.ingots, S.d.uniqueClaims]);
function bill() {
  let total = 0;
  V.each(S.d.vehicle, c => { total += S.repairCost(c); });
  return total;
}

// 出赛先调用黑板同一支 start，固定种子只接管入场后的战斗随机流。非模拟战报仍走 finish。
function begin(entry, helper = null) {
  opts = report = null;
  assert(entry.start(helper) && opts && Object.isFrozen(opts));
  assert.equal(Battle.start({ ...opts }), false, '复制票据绕过正式准入');
  // 已签出的车队必须和黑板缩略图、玩家蓝图库分家。不能在读秒期间换车或修改星级。
  assert.notEqual(entry.v, opts.enemyVehicle);
  assert.equal(opts.enemyVehicle, opts.gauntlet.vehicles.at(-1).vehicle);
  assert.throws(() => { opts.gauntlet.stars = 0; }, TypeError);
  assert.throws(() => { opts.gauntlet.vehicles.pop(); }, TypeError);
  assert.throws(() => { opts.enemyVehicle.body[0][0] = null; }, TypeError);
  if (helper) {
    assert.notEqual(opts.wingman.layout, helper.layout);
    assert.throws(() => { opts.wingman.layout.b.length = 0; }, TypeError);
  }
  const b = Battle.debug.startSeeded(opts, 48);
  assert.equal(b.speed, 1);
  assert.equal(b.allies.length, helper ? 2 : 1);
  assert.equal(b.enemies.length, 0);
  assert(b.e.reserve && b.gauntlet.pending);
  return b;
}
function finish(b, input) {
  for (let i = 0; i < 8000 && !b.done; i++) {
    input?.(b);
    api.step(1 / 60);
    if (b.ending) Battle.skipResult();
  }
  assert(b.done && report?.opts === opts);
  return report;
}
function unchanged(f) {
  const before = snapshot();
  f();
  assert.equal(snapshot(), before, '过期、重复或伪造回调改动资产');
}

S.load();
assert(S.finishOpeningDuel());
for (const group of ['camp', 'elite', 'commercial', 'free']) assert.equal(entries(group).length, 0);
SA.dev.unlockAll();
const presets = S.Blueprints.presets();
assert.equal(presets.length, 8);
assert(S.Blueprints.applyPlan(S.Blueprints.plan(presets[7].layout)));
S.Blueprints.save();
assert(S.save());
// 无突围字段的 v3 旧档正常重载。已通关不代表仍处于开发者模式。
const original = JSON.parse(memory.get(key));
assert(!original.pressureDraw && !original.camp.gauntletWon);
S.load();
assert.equal(S.Blueprints.presets().length, 0);
assert.equal(entries('elite').length, 12);
assert.deepEqual(Array.from(entries('camp'), e => e.after), [10, 16, 22, 28]);
assert.equal(S.arenaEntries('commercial').length, 3);
assert.equal(entries('commercial').length, 1);
assert.equal(entries('elite')[0].start(presets[4]), false);
const helper = S.Blueprints.candidates().find(e => e.source === 'mine');
assert(helper && S.Blueprints.wingman(helper));
const inv0 = inventory(), crown = SA.Camp.crownWins(), at = S.d.battles, cash = S.d.money;
const old = entries('elite')[0];
const b = begin(entries('camp')[0], helper);
assert(Battle.setWingMode('guard'));
b.fireMode = 'all';
const won = finish(b, state => { state.keys.right = state.t < 15; });
assert(won.win && !won.draw && b.enemies.length === 2 && !b.gauntlet.expired && b.p.events.fire > 0);
assert(won.enemyGuns.length && won.dealtParts.length, '突围胜利后缺少实车复盘数据');
for (const item of [...won.dealtParts, ...won.enemyGuns])
  assert.equal(won.enemyVehicles[item.unit].vehicle[item.layer][item.r][item.c].id, item.id);
unchanged(() => S.settleBattle({ ...won, opts: { ...opts, prize: 9999999 } }));
unchanged(() => S.settleBattle({ ...won, replay: true }));
const first = S.settleBattle(won);
assert(first.repairFree && first.basePrize === old.prize && first.basePrize > 0);
assert.equal(S.d.money, cash + old.prize);
assert.equal(S.d.battles, at + 1);
assert.equal(inventory(), inv0);
assert.equal(bill(), 0);
assert.equal(SA.Camp.crownWins(), crown);
assert.equal(S.Blueprints.recent().length, 1);
assert(Math.abs(S.d.supplies.water - Math.min(1, won.consumption.water / won.consumption.tank)) < 1e-8);
unchanged(() => S.settleBattle(won));
assert.equal(old.start(), false);
S.load();
assert(entries('camp')[0].replay && entries('elite')[0].replay);
const replay = entries('elite')[0];
assert.equal(replay.prize, 0);
const oldMoney = S.d.money;
const rerun = begin(replay, helper);
api.kill(rerun.wingman, '僚机阵亡');
api.step(1 / 60);
assert(!rerun.done && !rerun.ending && !Battle.setWingMode('rush'));
assert(Battle.retreat());
const loss = finish(rerun);
assert(loss.retreated && !loss.win && !loss.draw);
S.settleBattle(loss);
assert.equal(S.d.money, oldMoney);
assert.equal(S.d.battles, at + 1);
assert.equal(bill(), 0);
assert.equal(inventory(), inv0);
unchanged(() => S.settleBattle(loss));

// 按三档正式报价做全损压力试验。先留一笔旧伤，再用实战同结构的全损副本触及每个上限。
// 此段只验对账边界，和前面的自然实战分开，不能把构造的胜负记进胜率。
const caps = [];
for (const stars of [1, 2, 3]) {
  memory.set(key, JSON.stringify({ ...original, pressureDraw: { field: 'parade', stars } }));
  S.load();
  const stale = entries('commercial')[0];
  assert.equal(stale.stars, stars);
  const stamp = JSON.stringify(S.d.pressureDraw);
  S.save(); S.load();
  assert.equal(stale.start(), false);
  assert.equal(JSON.stringify(S.d.pressureDraw), stamp);
  const signed = entries('commercial')[0];
  const before = S.d.money;
  let oldCell;
  V.each(S.d.vehicle, cell => { if (!oldCell && SA.isGun(cell.id)) { oldCell = cell; cell.hp *= 0.5; } });
  const hp = oldCell.hp, prior = bill(), store = inventory();
  assert(prior > 0);
  const fight = begin(signed, helper);
  assert.equal(opts.gauntlet.vehicles.length, stars);
  const vehicle = V.clone(S.d.vehicle);
  V.each(vehicle, cell => { cell.hp = 0; });
  assert(Battle.retreat());
  const retired = { ...finish(fight), playerVehicle: vehicle };
  S.settleBattle(retired);
  assert.equal(S.d.money, before);
  assert.equal(inventory(), store);
  assert.equal(JSON.stringify(S.d.pressureDraw), stamp);
  assert(oldCell.hp <= hp);
  V.each(S.d.vehicle, cell => { assert(Number.isFinite(cell.hp) && cell.hp >= 1); });
  const due = bill() - prior;
  assert.equal(due, signed.feeCap);
  caps.push(due);
  unchanged(() => S.settleBattle(retired));
  S.load();
  assert.equal(bill(), prior + due);
  const retry = entries('commercial')[0];
  assert.equal(retry.key, signed.key);
  assert.equal(retry.prize, signed.prize);
  assert.equal(retry.stars, stars);
  begin(retry);
  const victory = { mode: 'campaign', replay: true, opts, win: true };
  const draw = S.d.pressureDraw;
  S.d.pressureDraw = { ...draw, field: 'tower' };
  unchanged(() => S.settleBattle(victory));
  S.d.pressureDraw = draw;
  const receipt = S.settleBattle(victory);
  assert.equal(receipt.basePrize, signed.prize);
  assert.equal(receipt.basePrize + receipt.bonus, S.d.money - before, '压力战报合计必须等于实际到账');
  assert.equal(S.d.money, before + signed.prize);
  assert(!S.d.pressureDraw);
  unchanged(() => S.settleBattle(victory));
}

// 切换存档后，之前战报没有资格再修改当前存档，也没有权限恢复开发者样车。
begin(entries('elite')[0]);
const orphan = { opts, mode: 'campaign', win: true, replay: opts.replay };
const page = memory.get(key);
memory.set(key, JSON.stringify({ ...JSON.parse(page), battles: S.d.battles + 1 }));
unchanged(() => S.settleBattle(orphan));
assert(!S.gauntletTicket(opts));
assert.equal(JSON.parse(memory.get(key)).battles, S.d.battles + 1);
memory.set(key, page);
S.reset();
unchanged(() => S.settleBattle(orphan));
assert.equal(entries('camp').length, 0);
assert.equal(S.Blueprints.presets().length, 0);
assert.equal(S.Blueprints.recent().length, 1);
assert.equal(S.Blueprints.wingman(helper), null);
console.log(JSON.stringify({ time: won.time, shots: b.p.events.fire, prize: first.basePrize, caps }));
