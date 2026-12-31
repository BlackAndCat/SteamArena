// 败后换场和荣誉赛签位的状态机回归。只替换视图和内存存储，沿用正式列表、开战校验与结算。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { qualify, advance } = require('./qualifier-fixture');

function table() {
  let issued;
  const { SA, context } = loadGame({ battleView: () => ({ start(opts) { issued = opts; } }) });
  const { S, Camp, Battle } = SA;
  SA.go = SA.nav = SA.UI.topbar = () => {};
  S.load();
  assert(S.skipTutorial());
  function sign(row) {
    issued = null;
    row.start();
    assert(issued && issued.stageKey === row.key, '未签出 ' + row.key);
    return issued;
  }
  const snapshot = () => JSON.stringify(S.d);
  function unchanged(fn) {
    const before = snapshot();
    fn();
    assert.equal(snapshot(), before, '旧签、非法签或重复战报改动存档');
  }
  // 用合法失败战报驱动原状态机。胜负单测不计入玩法统计。
  const settle = (opts, extra = {}) => S.settleBattle({ mode: 'campaign', opts, win: false, replay: opts.replay,
    enemyName: opts.enemyName, playerVehicle: SA.V.clone(S.d.vehicle), prize: opts.prize, ...extra });
  return { SA, S, Camp, Battle, context, sign, settle, unchanged };
}

function honorRewards() {
  const { SA, S, Camp, sign, settle, unchanged } = table();
  qualify(SA);
  Camp.win();
  const ordinary = S.arenaEntries('elite').find(e => e.number === 7).key;
  // 两张签都抽到破坏三件、打坏一炮、保全驾驶舱。先输两场，再首胜和重赛补领第三档。
  for (const key of [ordinary, 'honor:tour:0:v1']) {
    S.d.honorGoalRolls[key] = 0.01;
    const row = () => S.arenaEntries('elite').find(e => e.key === key);
    const cached = row();
    assert.deepEqual(Array.from(cached.goals, g => g.goal), ['breakParts', 'gun', 'cockpitIntact']);
    const parts = { dealtParts: ['mg_s', 'boiler', 'track'].map(id => ({ id, destroyed: true })) };
    const start = S.d.money, ticket = sign(cached);
    const first = settle(ticket, parts);
    assert.equal(first.bonus, 60);
    assert.equal(S.d.money, start + first.bonus);
    unchanged(() => settle(ticket, parts));
    const twice = settle(sign(cached), parts);
    assert.equal(twice.bonus, 0, key + ' 的旧列表重复发奖');
    assert.equal(S.d.money, start + first.bonus);
    S.load();
    const fresh = row();
    assert.equal(fresh.goals.filter(g => g.claimed).length, 2);
    const won = settle(sign(fresh), { win: true, flawless: false });
    assert(!won.bonus && row().replay);
    const replay = row(), remaining = replay.goals.find(g => !g.claimed);
    assert.equal(remaining.goal, 'cockpitIntact');
    const before = S.d.money, clean = { win: true, flawless: true };
    assert.equal(settle(sign(replay), clean).bonus, remaining.bonus);
    assert.equal(settle(sign(replay), clean).bonus, 0);
    S.load();
    assert.equal(S.d.money, before + remaining.bonus);
    assert.equal(row().goals.filter(g => g.claimed).length, 3);
  }
  console.log('普通及扩展荣誉赛败局、缓存、重赛补发和读档通过');
}

// 同场重签和读档都可能保留原来的键及出战序号，旧视图的迟到战报仍须失效。
function honorReissue() {
  const { SA, S, Camp, Battle, sign, settle, unchanged } = table();
  qualify(SA);
  Camp.win();
  for (const extra of [false, true]) {
    const row = () => S.arenaEntries('elite').find(e => extra ? e.honorExtra : e.number === 7);
    const old = sign(row());
    S.load();
    unchanged(() => settle(old, { win: true }));
    const previous = sign(row()), current = sign(row());
    for (const invalid of [old, previous, { ...current }, { ...current, honor: false }]) {
      assert.equal(Battle.start(invalid), false);
      unchanged(() => settle(invalid, { win: true }));
    }
    unchanged(() => settle(current, { win: true, prize: current.prize + 1 }));
    unchanged(() => settle(current, { draw: true, prize: 0 }));
    const count = S.d.battles;
    settle(current);
    assert.equal(S.d.battles, count + 1);
    unchanged(() => settle(current, { win: true }));
  }
  console.log('普通及扩展荣誉赛重载、同场重签、复制与迟到战报通过');
}

// 独立采集工具读回纯数据后，必须重新签入同一对手才能逐步回放，不能放开正式签位限制。
function honorReplay() {
  const { laboratory, copy } = require('./balance/duel');
  const { replay } = require('./balance/run');
  const route = require('./balance/journey').journey();
  route.tutorials();
  const { ticket, saved } = route.checkpoint('honor', 4);
  const { initial, record } = route.lab.fight(ticket, 61037, 'direct');
  saved.initial = initial;
  const again = replay(laboratory(), saved, copy(record));
  assert.equal(again.tick, record.tick);
  assert.throws(() => replay(laboratory(), saved, copy(record), { ...saved.ticket, prize: 0 }), /票面/);
  console.log('荣誉快照只按正式重签回放，逐步核对通过', record.tick);
}

function honorEntries() {
  const { SA, S, Battle, Camp, sign, settle, unchanged } = table();
  const extra = SA.RULES.league.honorExtras[0], key = 'honor:' + extra.id;
  const forged = { mode: 'campaign', stageKey: key, honorId: extra.id, honor: true, honorExtra: true,
    contract: S.d.battles, replay: false };
  const list = () => S.arenaEntries('elite');
  assert.equal(list().length, 0);
  unchanged(() => {
    assert.equal(Battle.start(forged), false, '扩展荣誉赛越过海选');
    settle(forged);
  });
  qualify(SA);
  assert.deepEqual(Array.from(list(), e => e.number), [4]);
  Camp.win();
  const entry = list().find(e => e.key === key);
  assert(entry && !entry.lock && !entry.replay);
  const ticket = sign(entry);
  assert.equal(Battle.start({ ...ticket, honorId: 'rig:bull' }), false);
  unchanged(() => settle({ ...ticket, stageKey: 'honor:rig:bull', honorId: 'rig:bull' }));
  settle(ticket);
  S.load();
  advance(SA, SA.RULES.league.camp.length);
  assert(Camp.done() && !Object.keys(S.d.camp.rivals).length);
  assert(S.save());
  S.load();
  const rows = list();
  assert.equal(rows.filter(e => e.honorExtra).length, SA.RULES.league.honorExtras.length);
  assert.equal(rows.filter(e => !e.honorExtra).length, SA.RULES.league.elite.length);
  assert.equal(new Set(rows.map(e => e.key)).size, rows.length);
  for (const e of rows) {
    assert(!e.lock);
    sign(e);
  }
  console.log('荣誉赛未出线、晋级、通关空对手记录和全部签位通过', rows.length);
}

// 压力赛先验证只有一张图时不虚构新场，再验证主线门禁、跨图首胜与商业签彼此独立。
function pressureRoutes() {
  const { SA, S, Camp, sign, settle, unchanged } = table();
  advance(SA, 4);
  const elite = n => S.arenaEntries('elite').find(e => e.number === n);
  const options = (group = 'commercial') => S.gauntletEntries(group);
  const fields = () => Array.from(options(), e => e.terrain);
  assert.deepEqual(fields(), []);
  Camp.win(Camp.stage(...elite(7).key.split(',').map(Number)));
  assert.deepEqual(fields(), ['parade']);
  settle(sign(options()[0]));
  S.load();
  assert.deepEqual(fields(), ['parade']);
  Camp.win();
  assert.equal(Camp.mainGauntlet().field, 'parade');
  const main = options('camp').find(e => e.next);
  settle(sign(main));
  S.load();
  assert.equal(Camp.mainGauntlet().field, 'parade');
  const other = options('elite').find(e => e.terrain === 'floe');
  const bonus = S.d.money;
  settle(sign(other), { win: true });
  assert.equal(S.d.money, bonus + other.prize);
  assert.equal(Camp.mainGauntlet().field, 'parade');
  const last = sign(options('elite').find(e => e.terrain === 'parade'));
  settle(last, { win: true });
  assert.equal(Camp.mainGauntlet(), null);
  unchanged(() => settle(last, { win: true }));
  S.load();
  assert.equal(S.arenaEntries('camp').find(e => e.next).number, 16);
  assert(options('elite').every(e => e.replay && !e.prize));
  console.log('单图、主线败局、荣誉换场与同图首胜解锁通过');
}

function pressureLosses() {
  const { SA, S, Camp, sign, settle, unchanged, context, Battle } = table();
  const options = () => S.gauntletEntries('commercial');
  const key = 'steam_arena_save_v4';
  advance(SA, 5);
  const d = S.d;
  d.pressureDraw = { field: 'parade', stars: 1 };
  assert(S.save());
  const start = d.money;
  for (const extra of [{ draw: true }, { retreated: true }, { win: true, retreated: true }]) {
    const opts = sign(options()[0]);
    settle(opts, extra);
    S.load();
    assert.deepEqual(Array.from(options(), e => e.terrain), ['parade']);
    assert.equal(S.d.money, start);
  }
  // 每个真实败局只提供同星已开放签。预览、重载、迟到签和复制战报都不能改变收益。
  const loss = sign(options()[0]);
  settle(loss);
  unchanged(() => settle(loss, { win: true }));
  const offered = options();
  assert.deepEqual(Array.from(offered, e => e.terrain).sort(), ['floe', 'parade']);
  assert(offered.every(e => e.stars === 1 && !e.lock));
  S.load();
  assert.equal(offered[1].start(), false);
  assert.equal(S.d.money, start);
  const retry = options().find(e => e.terrain === 'parade');
  settle(sign(retry));
  const list = options(), across = list.find(e => e.terrain === 'floe');
  const old = list.find(e => e.terrain === 'parade');
  assert(across && old);
  assert.equal(S.d.money, start);
  const write = context.localStorage.setItem;
  context.localStorage.setItem = () => { throw Error('模拟本次写入失败'); };
  try { unchanged(() => assert.equal(across.start(), false)); }
  finally { context.localStorage.setItem = write; }
  const originalStart = Battle.start;
  Battle.start = () => false;
  try { unchanged(() => assert.equal(across.start(), false)); }
  finally { Battle.start = originalStart; }
  const chosen = sign(across);
  assert.equal(chosen.gauntlet.stars, 1);
  assert.equal(chosen.terrain, 'floe');
  assert.equal(chosen.prize, across.prize);
  assert.equal(JSON.parse(context.localStorage.getItem(key)).pressureDraw.field, 'floe');
  assert.equal(old.start(), false);
  assert.equal(Battle.start({ ...chosen }), false);
  unchanged(() => settle({ ...chosen }, { win: true }));
  // 已签入后中途刷新须留在新场。退出不返还换场资格，下一次真实败局才重新开放。
  S.load();
  unchanged(() => settle(chosen, { win: true }));
  assert.deepEqual(Array.from(options(), e => e.terrain), ['floe']);
  settle(sign(options()[0]), { retreated: true });
  S.load();
  assert.deepEqual(Array.from(options(), e => e.terrain), ['floe']);
  settle(sign(options()[0]));
  const win = sign(options().find(e => e.terrain === 'parade'));
  assert.equal(S.d.money, start);
  const out = settle(win, { win: true });
  assert.equal(out.basePrize, win.prize);
  assert.equal(S.d.money, start + win.prize);
  unchanged(() => settle(win, { win: true }));
  S.load();
  assert(!S.d.pressureDraw);
  assert.equal(S.d.money, start + win.prize);
  assert.equal(options().length, 1);
  assert.equal(Camp.crownWins(), 5);
  console.log('双图压力败局、平退、连败、重载、写入失败、失效票和胜场一次入账通过');
}

// 逐张签入各星级已开放的十二张图。失败后的选场不重抽星级、不改派出的车数或定价。
function pressureBoards() {
  const { SA, S, context, sign, settle, unchanged } = table();
  advance(SA, 5);
  const options = () => S.gauntletEntries('commercial');
  S.d.pressureDraw = { field: 'parade', stars: 1 };
  settle(sign(options()[0]));
  const closed = options();
  S.d.commercialRecord.locked = true;
  assert(options().every(e => e.lock));
  unchanged(() => assert.equal(closed.at(-1).start(), false));
  advance(SA, SA.RULES.league.camp.length);
  const rule = SA.RULES.league.gauntlet;
  const key = 'steam_arena_save_v4';
  for (const [index, tier] of rule.pressure.entries()) {
    const stars = index + 1;
    S.d.pressureDraw = { field: 'parade', stars };
    assert(S.save());
    settle(sign(options()[0]));
    for (const row of rule.fields) {
      S.load();
      const rows = options();
      assert.equal(rows.length, rule.fields.length);
      assert.equal(new Set(rows.map(r => r.key)).size, rows.length);
      const choice = rows.find(e => e.terrain === row.field);
      assert.equal(choice.stars, stars);
      assert.equal(choice.feeCap, tier.repair);
      const ticket = sign(choice);
      assert.equal(ticket.gauntlet.vehicles.length, stars);
      assert.equal(ticket.prize, Math.round(row.prize * tier.prize));
      assert.equal(ticket.terrain, row.field);
      const cash = S.d.money;
      settle(ticket);
      assert.equal(S.d.money, cash);
      unchanged(() => settle(ticket, { win: true }));
    }
  }
  const tab = options()[1], snapshot = context.localStorage.getItem(key);
  const updated = JSON.stringify({ ...JSON.parse(snapshot), money: S.d.money + 1 });
  context.localStorage.setItem(key, updated);
  unchanged(() => assert.equal(tab.start(), false));
  assert.equal(context.localStorage.getItem(key), updated);
  console.log('商业停赛、三档十二图签位和跨页面拒签通过');
}

pressureRoutes();
pressureLosses();
pressureBoards();
honorEntries();
honorReissue();
honorRewards();
honorReplay();
