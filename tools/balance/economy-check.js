// 用内存旧档和正式签位核对首胜、领证与材料限购。实战打法另由 journey、progress 复跑。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('../game-runtime');
const { qualify, advance } = require('../qualifier-fixture');
const { SA, context } = loadGame(), { S, V, Camp } = SA;
const memory = new Map();
context.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
const owned = () => [S.d.ingots.wootz || 0, S.d.ingots.aether || 0];
const quotas = () => Array.from(S.materialShopList(), item => item.quota);
S.load();
assert.equal(S.claimLicense(5), null, '新档不能凭编号提前领取终局证书');
assert(S.skipTutorial());
qualify(SA);
S.checkLicenseProgress();
for (const lv of [1, 2]) assert(S.claimLicense(lv));
assert.deepEqual(owned(), [1, 0]);
assert.deepEqual(quotas(), [4, 0]);

// 仅替换战斗的胜负输入，每张票都由当前黑板签发。重复战报、败局、重赛均不得发锭。
let opts;
SA.Battle.start = ticket => { opts = ticket; return true; };
function settle(number, win, replay) {
  const entry = S.arenaEntries('camp').find(e => e.number === number);
  assert(entry && !entry.lock);
  opts = null;
  entry.start();
  assert(opts && !!opts.replay === replay && opts.contract === S.d.battles);
  const report = { mode: opts.mode, opts, win, replay, playerVehicle: V.clone(S.d.vehicle), prize: opts.prize, time: 25 };
  S.settleBattle(report);
  const once = owned();
  S.settleBattle(report);
  assert.deepEqual(owned(), once);
}
for (const [number, first, quota] of [[6, 2, [6, 0]], [10, 3, [8, 1]]]) {
  settle(number, false, false);
  assert.deepEqual(owned(), [first - 1, 0]);
  settle(number, true, false);
  assert.deepEqual(owned(), [first, 0]);
  assert.deepEqual(quotas(), quota);
  S.load();
  settle(number, true, true);
  assert.deepEqual(owned(), [first, 0]);
}
assert(S.claimLicense(3));
assert.equal(S.claimLicense(3), null);
assert.deepEqual(owned(), [5, 1]);
assert.deepEqual(quotas(), [14, 4]);

// 模拟旧版已过两关而少两锭的档案。历史实物可能已经消耗，读档和重打均不能凭余额追发。
S.d.ingots.wootz -= 2;
S.save();
S.load();
settle(6, true, true);
settle(10, true, true);
assert.deepEqual(owned(), [3, 1]);
advance(SA, 8);
S.checkLicenseProgress();
assert(S.claimLicense(4));

// 单独构造全荣誉、工坊满级的边界，查实际购买扣款、最后一件及通关领证前后的门槛。
for (const n of SA.RULES.league.elite) S.d.camp.rivals[n] = 1;
S.d.camp.honorWon = Object.fromEntries(SA.RULES.league.honorExtras.map(x => ['honor:' + x.id, true]));
S.d.upgrades.workshop = Object.fromEntries(SA.RULES.upgradeTree.workshopNodes.map(n => [n.id, n.maxLv]));
assert.deepEqual(quotas(), [44, 22]);
S.d.money = 30000;
for (const item of S.materialShopList()) {
  const start = S.d.money;
  for (let i = 0; i < item.quota; i++) assert(S.buyMaterial(item.id));
  assert.equal(S.buyMaterial(item.id), false);
  assert.equal(S.d.money, start - item.quota * item.price);
}
advance(SA, 9);
S.checkLicenseProgress();
assert(Camp.done() && S.materialShopList().every(x => !x.unlimited && !x.remaining));
assert(S.claimLicense(5));
S.load();
assert(S.materialShopList().every(x => x.unlimited && S.buyMaterial(x.id)));
assert.equal(SA.RULES.upgradeTree.workshopNodes.length + SA.RULES.upgradeTree.driverNodes.length, 26);
console.log('首胜锭、重复战报、重赛、旧档、五级资格、44／22 限购与通关无限购买通过');
