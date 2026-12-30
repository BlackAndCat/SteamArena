// 仅使用内存存储。覆盖试车期间的迟到写入、损坏档与玩家主动恢复，不接触浏览器原档。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const KEY = 'steam_arena_save_v3', BACKUP = KEY + '_legacy_backup';
const { SA, context } = loadGame(), { S } = SA;
const data = new Map(), writes = [];
let rejectBackup = false, refuseRead = false;
context.localStorage = {
  getItem(key) {
    if (refuseRead) throw Error('拒绝访问');
    return data.get(key) ?? null;
  },
  setItem(key, value) {
    writes.push(key);
    if (rejectBackup && key.startsWith(BACKUP)) throw Error('备份空间不足');
    data.set(key, String(value));
  },
  removeItem(key) { writes.push(key); data.delete(key); },
};

// 封存、借款、重开和蓝图写入各有独立入口。只比较载入前后两次字节会漏掉中途写回。
const valid = S.reset();
valid.camp.feat.push('bank');
valid.inv.biped = 1;
const old = JSON.stringify(valid);
data.set(KEY, old);
writes.length = 0;
S.load({ preview: true });
assert(S.d.bipedArchive);
assert(S.borrow(1));
S.save();
assert.equal(S.restartGame(), false);
assert.equal(S.Blueprints.remember(S.d.vehicle), false);
S.Blueprints.save('试车');
assert.deepEqual(writes, []);
assert.equal(data.get(KEY), old);

// JSON 截断、空串、缺失车体与迁移内部异常都必须保留原件，后续自动保存也不得解锁。
const errors = [], report = context.console.error;
context.console = { ...context.console, error: (...args) => errors.push(args) };
for (const raw of ['{', '', 'null', '{}', '{"camp":{},"vehicle":{}}',
  ...[[], [[]], [[null]], valid.vehicle.body.slice(1)].map(body => JSON.stringify({ ...valid, vehicle: { body } })),
  JSON.stringify({ ...valid, hulls: { unlocked: 7 } })]) {
  data.set(KEY, raw);
  writes.length = 0;
  S.load({ preview: true });
  assert(S.d.vehicle);
  S.save();
  assert.equal(S.backupAndReset(), false);
  assert.deepEqual(writes, []);
  assert.throws(() => S.load());
  assert.equal(S.save(), false);
  assert.equal(S.restartGame(), false);
  assert.equal(data.get(KEY), raw);
  rejectBackup = true;
  assert.equal(S.backupAndReset(), false);
  assert.equal(data.get(KEY), raw);
  rejectBackup = false;
}
context.console.error = report;

// 正式启动先封存旧双足，再钳制进度和补发。最后一步读到损坏的旧货架时，前两次保存也必须撤销。
const badCamp = { ...valid.camp, ch: 3, st: 999, leagueKitGranted: false, legacyParts: 7 };
const interrupted = JSON.stringify({ ...valid, camp: badCamp });
data.set(KEY, interrupted);
writes.length = 0;
assert.throws(() => S.load({ backfill: true }), /legacyParts/);
assert.equal(S.save(), false);
assert.equal(data.get(KEY), interrupted);
assert.deepEqual(writes, []);

// 恢复页不能删除刚在另一个标签页修好的主档，也不能覆盖以前留下的不同备份。
data.set(KEY, old);
assert.equal(S.backupAndReset(), false);
assert.equal(data.get(KEY), old);
data.set(KEY, '{');
assert.throws(() => S.load());
data.set(BACKUP, '更早的一份备份');
context.Date = class extends Date { static now() { return 881; } };
data.set(BACKUP + '_881', '同毫秒留下的备份');
assert(S.backupAndReset());
context.Date = Date;
assert.equal(data.get(BACKUP), '更早的一份备份');
assert.equal(data.get(BACKUP + '_881'), '同毫秒留下的备份');
assert([...data].some(([key, raw]) => key.startsWith(BACKUP) && raw === '{'));
assert(!data.has(KEY));

// 原稿有效时所有补发合并成一次写入。旧大格、序战组装时的全空子格仍然合法。
data.set(KEY, JSON.stringify({ ...valid, camp: { ...badCamp, legacyParts: [] } }));
writes.length = 0;
S.load({ backfill: true });
assert.deepEqual(writes, [KEY]);
assert(JSON.parse(data.get(KEY)).bipedArchive);
assert(JSON.parse(data.get(KEY)).camp.leagueKitGranted);
for (const vehicle of [SA.V.create(), { body: Array.from({ length: 6 }, () => Array(8).fill(null)) }]) {
  data.set(KEY, JSON.stringify({ ...valid, inv: {}, vehicle }));
  assert.equal(S.load().vehicle.body.length, SA.K.ROWS);
}

// 权限临时丢失与确无存档是两件事。成功重新载入才可正常封存并继续写入。
data.set(KEY, old);
refuseRead = true;
S.load();
refuseRead = false;
assert.equal(S.save(), false);
assert.equal(data.get(KEY), old);
S.load();
assert(JSON.parse(data.get(KEY)).bipedArchive);
assert(S.borrow(2));
assert.equal(JSON.parse(data.get(KEY)).debt, 2);
// 正式黑板中的自由赛不能让内存中的借款和车辆改动被下一次正式保存带回。
const normal = S.d, before = JSON.stringify(normal);
writes.length = 0;
S.enterFree();
assert(S.borrow(3));
S.d.vehicle.name = '隔离回归';
S.enterFree();
assert.equal(S.d.debt, 5);
assert.equal(S.leaveFree(), true);
assert.equal(S.d, normal);
assert.deepEqual(writes, []);
assert(S.save());
assert.equal(data.get(KEY), before);
// 两个正式标签页先后落盘，旧页不得用过期进度盖掉另一个页面已保存的战果或重置。
const newer = JSON.stringify({ ...normal, battles: normal.battles + 1 });
data.set(KEY, newer);
assert.equal(S.save(), false);
assert.equal(S.restartGame(), false);
assert.equal(S.backupAndReset(), false);
assert.equal(data.get(KEY), newer);
S.load();
assert(S.save());
data.delete(KEY);
assert.equal(S.save(), false);
assert(!data.has(KEY));
S.load({ preview: true });
assert.equal(S.leaveFree(), false);
assert(S.previewOnly);
// 拼装台先以预览身份读档，再开启设计模式。设计暂存可用，退出时仍无正式写权。
data.set(KEY, old);
S.load({ preview: true });
SA.Camp.dev.designMode();
S.d.vehicle.name = '设计车';
assert(S.save());
assert.equal(JSON.parse(data.get('steam_arena_design_v1')).vehicle.name, '设计车');
SA.UI.topbar = () => {}; // 无画面宿主不加载顶栏纹理。
SA.Camp.dev.exitDesign();
assert.equal(data.get(KEY), old);
console.log('试车零写入、坏档保护、跨页恢复、正式封存与同页自由赛进退通过');
