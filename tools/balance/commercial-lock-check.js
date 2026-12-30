// 复现普通进度下高级商业签随领证偷偷升材、旧按钮沿用原报酬却换了车型。
// node tools/balance/commercial-lock-check.js
'use strict';
const assert = require('node:assert/strict');
const { journey, vehicle } = require('./journey');
const { copy } = require('./duel');
const { loadGame } = require('../game-runtime');
const j = journey(), { lab } = j, { SA } = lab, { S, V } = SA;
j.tutorials();
j.routeToNine('normal');

// 开签随机流与战斗种子分离。只选择初次抽签的随机源，不能替换已有签位或伪造证件。
const snapshot = lab.save(), seed = 3690869842;
assert(!S.d.commercial);
lab.load({ ...snapshot, draw: seed });
function offer() {
  const high = S.arenaEntries('commercial')[2], draw = S.d.commercial[2];
  return copy({ slot: draw.slot, target: draw.target, name: high.name, rating: high.rating, hull: high.v.hullId,
    source: draw.build?.smallSource, cells: SA.StageCars.cellsOf(high.v) });
}
const first = offer();
assert.equal(S.licenseLevel(), 2);
assert(first.cells.every(c => c[4] === 3 && c[5] >= 2), '未抽到钢制精炼车');
assert.equal(typeof first.source, 'string', '精炼车未缓存稳定来源');
// 采用实际能通过当前第十场的直射操作，避免把玩家在观察窗内未决误判为签位错误。
j.play(10, 'promotion', 1, () => ({ seed: 901015, policy: 'direct' }));
assert.equal(S.licenseLevel(), 3);
assert.deepEqual(offer(), first, '领证与升材权限改变了在售的精炼车');
lab.load(lab.save());
assert.deepEqual(offer(), first, '读档改变精炼车身份或实装');
const original = lab.save();
const smallCars = SA.RULES.league.commercial[0].cars, smallCarsOriginal = smallCars.slice();
let opts;
try {
  smallCars.reverse();
  assert.deepEqual(offer(), first, '调整小车池顺序改变了在售精炼车');
  opts = lab.enter(S.arenaEntries('commercial')[2]);
  assert.equal(opts.style, smallCarsOriginal.find(car => car.name === first.source).style || 'balanced');
} finally {
  smallCars.splice(0, smallCars.length, ...smallCarsOriginal);
}
assert.deepEqual(copy(SA.StageCars.cellsOf(opts.enemyVehicle)), first.cells);
assert.equal(opts.enemyName, first.name);
const firstSpec = smallCars.find(car => car.name === first.source);
assert(firstSpec);
assert.equal(opts.style, firstSpec.style || 'balanced');
assert.equal(opts.aim, S.d.commercial[2].build.aim);
lab.load(original);

// 从同一进度购买、配齐三级车。旧结算条件不能用于另一个对手，重新进入时仍按既有车体规则换签。
const old = S.arenaEntries('commercial')[2];
const oldTicket = lab.enter(old);
const failed = S.settleBattle({ mode: 'campaign', opts: oldTicket, replay: oldTicket.replay, win: false, time: 90,
  playerVehicle: V.clone(S.d.vehicle) });
assert.equal(typeof failed.retryCommercial, 'function');
const staleEntry = S.arenaEntries('commercial')[2];
const cells = [...[2, 4, 6, 8, 10, 12].map(c => [10, c, 'track']), [8, 4, 'boiler'], [8, 6, 'boiler'],
  [8, 8, 'tank_tall'], [9, 9, 'helmet'], [8, 9, 'plate'], [7, 9, 'plate'], [6, 9, 'plate'],
  [8, 10, 'cannon'], [6, 10, 'cannon'], [4, 10, 'cannon']];
const target = V.fromCells(S.d.vehicle.name, cells.map(([r, c, id]) => [0, r, c, id, SA.buyMt(id), 0]));
j.assemble(target, 'royal_sovereign');
vehicle(SA);
const before = lab.save();
assert.throws(() => lab.enter(staleEntry), /正式开战被拒/);
assert.deepEqual(lab.save(), before);
failed.retryCommercial();
assert.deepEqual(lab.save(), before, '换高阶车体后旧重试入口仍能签发低阶精炼车');
const next = offer();
assert.notEqual(first.slot, next.slot);
const ticket = lab.enter(S.arenaEntries('commercial')[2]);
assert.deepEqual(copy(SA.StageCars.cellsOf(ticket.enemyVehicle)), next.cells);
assert.equal(ticket.enemyName, next.name);
console.log('高级商业赛原签、晋级、读档与换车重抽一致', first.slot, first.rating, next.slot, next.rating);

// 走真实新档、正式商业抽签和官方输局结算接口抵达奇观签，不直接写入签位或解锁值。
function checkRigIdentity() {
  const game = loadGame(), { SA, context } = game, { S, V } = SA;
  let randomState = 123;
  const memory = new Map();
  context.localStorage = { getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
  context.Math = Object.create(Math);
  context.Math.random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 4294967296;
  };
  S.load();
  S.skipTutorial();
  SA.Battle.start = opts => { game.opts = opts; return true; };
  let found = null;
  for (let attempt = 0; attempt < 24; attempt++) {
    const entry = S.arenaEntries('commercial')[0], slot = S.d.commercial[0].slot;
    if (slot === 18) { found = entry; break; }
    entry.start();
    assert(game.opts && game.opts.enemyVehicle.isEnemy);
    S.settleBattle({ mode: 'campaign', opts: game.opts, replay: game.opts.replay, win: false, time: 90,
      playerVehicle: V.clone(S.d.vehicle) });
    S.arenaEntries('commercial')[0].change();
  }
  assert(found, '自然轮换未出现初级奇观签');
  const firstTicket = (found.start(), game.opts);
  const original = { name: found.name, rating: found.rating, cells: copy(SA.StageCars.cellsOf(found.v)),
    style: firstTicket.style, aim: firstTicket.aim, hullLegacy: found.v.hullLegacy, isEnemy: found.v.isEnemy };
  assert.equal(original.name, '贴地蛇');
  assert.equal(original.isEnemy, true);
  assert.equal(original.hullLegacy, false);
  assert.equal(original.style, 'kite');
  assert.equal(S.d.battles, 10);
  S.save();
  S.load();
  const restored = S.arenaEntries('commercial')[0];
  assert.equal(S.d.commercial[0].slot, 18);
  assert.equal(restored.name, original.name);
  assert.equal(restored.rating, original.rating);
  assert.deepEqual(copy(SA.StageCars.cellsOf(restored.v)), original.cells);
  assert.equal(restored.v.isEnemy, true);
  assert.equal(restored.v.hullLegacy, false);
  const ticket = (restored.start(), game.opts);
  assert.equal(ticket.enemyName, original.name);
  assert.equal(ticket.enemyVehicle.isEnemy, true);
  assert.equal(ticket.style, original.style);
  assert.equal(ticket.aim, original.aim);
  assert.deepEqual(copy(SA.StageCars.cellsOf(ticket.enemyVehicle)), original.cells);
  return { slot: 18, attempts: S.d.battles, name: restored.name, rating: restored.rating, modules: original.cells.length };
}
console.log('奇观首签与读档对手身份一致', JSON.stringify(checkRigIdentity()));
