// 仅使用内存存储。覆盖试车期间的迟到写入、损坏档与玩家主动恢复，不接触浏览器原档。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const KEY = 'steam_arena_save_v4', BACKUP = KEY + '_recovery';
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

// 预览、借款、重开和蓝图写入各有独立入口。只比较载入前后两次字节会漏掉中途写回。
const valid = S.reset();
// 换回车体时只按原布局取件。期间维修、改装与受损均属于库存实物，旧方案无权覆盖。
{
  const { SA: other } = loadGame();
  const garage = other.S;
  garage.reset();
  garage.d.hulls.unlocked.push('flatbed');
  Object.assign(garage.d.vehicle.body[8][8], { group: 2, facing: -1, lv: 3 });
  assert(garage.switchHull('flatbed', 'empty'));
  const gun = garage.d.stockCells.find(item => item.id === 'mg_s');
  Object.assign(gun, { hp: 5, lv: 1, group: 1, facing: 1 });
  assert(garage.save());
  garage.load();
  assert(garage.switchHull('rocket', 'saved'));
  const fitted = garage.d.vehicle.body[8][8];
  assert.equal(fitted.hp, 5);
  assert.equal(fitted.lv, 1);
  assert.equal(fitted.group, 2);
  assert.equal(fitted.facing, -1);
  const saved = garage.d.hullBlueprints.rocket;
  assert(saved.cells.every(cell => !('hp' in cell) && !('lv' in cell)));
  assert(garage.save());
}
valid.camp.feat.push('bank');
const old = JSON.stringify(valid);
data.set(KEY, old);
writes.length = 0;
S.load({ preview: true });
assert.equal(S.d.formatVersion, 4);
assert(S.borrow(1));
S.save();
assert.equal(S.restartGame(), false);
assert.equal(S.Blueprints.remember(S.d.vehicle), false);
S.Blueprints.save('试车');
assert.deepEqual(writes, []);
assert.equal(data.get(KEY), old);

// JSON 截断、空串、缺失车体与版本错误都必须保留原件，后续自动保存也不得解锁。
const errors = [], report = context.console.error;
context.console = { ...context.console, error: (...args) => errors.push(args) };
for (const raw of ['{', '', 'null', '{}', '{"camp":{},"vehicle":{}}',
  ...[[], [[]], [[null]], valid.vehicle.body.slice(1)].map(body => JSON.stringify({ ...valid, vehicle: { body } })),
  JSON.stringify({ ...valid, hulls: { unlocked: 7 } }),
  JSON.stringify({ ...valid, hullExpansions: { rocket: [[-1, 3]] } }),
  JSON.stringify({ ...valid, hullExpansions: { missing: [] } }),
  JSON.stringify({ ...valid, hullExpansions: { rocket: [[4, 2], [4, 2]] } }),
  JSON.stringify({ ...valid, hullBlueprints: { rocket: valid.vehicle } }),
  ...[{}, [{ id: 'copilot', count: 1 }], [{ id: 'track', count: 0 }], [{ id: 'track', count: 1.5 }],
    [{ id: 'track', count: Number.MAX_SAFE_INTEGER }], [{ id: 'plate', count: 384 }, { id: 'mg_s', count: 1 }],
  ].flatMap(missing => [
    JSON.stringify({ ...valid, vehicle: { ...valid.vehicle, hullGhosts: missing } }),
    JSON.stringify({ ...valid, hullBlueprints: { rocket: { cells: [], missing } } }),
  ]),
  ...[{ max: 987654321 }, { chassisVariant: 'quad:bad' }, { chassisVariant: 1 }].map(attributes => {
    const invalid = JSON.parse(old);
    Object.assign(invalid.vehicle.body[8][8], attributes);
    return JSON.stringify(invalid);
  }),
  JSON.stringify({ ...valid, vehicle: { ...valid.vehicle, side: [] } }),
  JSON.stringify({ ...valid, inv: { unknown: 1 } }),
  JSON.stringify({ ...valid, inv: { 'steamjet@6': 1 } }),
  JSON.stringify({ ...valid, upgrades: { workshop: { unknown: true }, driver: {} } }),
  ...[1, 2, 3, 5].map(formatVersion => JSON.stringify({ ...valid, formatVersion }))]) {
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

// 赛程损坏时也不自动夹回、补钱或覆盖原始字节。
const badCamp = { ...valid.camp, ch: 3, st: 999 };
const interrupted = JSON.stringify({ ...valid, camp: badCamp });
data.set(KEY, interrupted);
writes.length = 0;
assert.throws(() => S.load(), /camp\.st/);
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

// 合法档读取零写入。序战组装允许全空的两层网格，禁止只传大格或缺失侧挂。
data.set(KEY, old);
writes.length = 0;
S.load();
assert.deepEqual(writes, []);
data.set(KEY, JSON.stringify({ ...valid, vehicle: SA.V.create() }));
assert.equal(S.load().vehicle.body.length, SA.K.ROWS);
assert.deepEqual(writes, []);
S.d.vehicle.body[0][0] = { id: 'missing', hp: 1 };
assert.equal(S.save(), false);
assert.deepEqual(writes, []);

// 权限临时丢失时，恢复访问也不能覆盖尚未读到的正式存档。
data.set(KEY, old);
refuseRead = true;
S.load();
refuseRead = false;
assert.equal(S.save(), false);
assert.equal(data.get(KEY), old);
S.load();
assert.equal(data.get(KEY), old);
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
assert.equal(JSON.parse(data.get('steam_arena_design_v2')).vehicle.name, '设计车');
SA.UI.topbar = () => {}; // 无画面宿主不加载顶栏纹理。
SA.Camp.dev.exitDesign();
assert.equal(data.get(KEY), old);

// 拼装台把当前整车交给试驾页。坏记录只影响试驾候选，不能悄悄删零件或写入正式槽。
const trial = SA.CampUI.workbenchTrial;
const trialKey = SA.Platform.keys.trial;
writes.length = 0;
for (const { st, number } of require('./fixed-balance').stages(SA)) {
  trial.store(st.vehicle, { name: st.name, terrain: st.terrain, style: st.style, from: String(number) });
  const stored = trial.load();
  assert.equal(stored.name, st.name);
  assert.equal(JSON.stringify(stored.cells), JSON.stringify(SA.StageCars.cellsOf(st.vehicle)));
}
assert.equal(writes.length, 34);
assert(writes.every(key => key === trialKey));
const trialRecord = data.get(trialKey);
for (const change of [
  record => { delete record.cells; },
  record => { record.cells[0] = null; },
  record => { record.cells[0][1] = -1; },
  record => { record.cells[0][2] = SA.K.COLS; },
  record => { record.cells[0][3] = 'missing'; },
  record => { record.cells[0][4] = '1'; },
  record => { record.cells[0][5] = -1; },
  record => { record.cells.push(record.cells[0]); },
  record => { record.terrain = 'missing'; },
  record => { record.style = 'missing'; },
]) {
  const record = JSON.parse(trialRecord);
  change(record);
  data.set(trialKey, JSON.stringify(record));
  assert.equal(trial.load(), null, String(change));
}
for (const raw of ['[', '{}', '[{"code":"SA2."}]', 'null']) {
  data.set(trialKey, raw);
  assert.equal(trial.load(), null);
}
refuseRead = true;
assert.equal(trial.load(), null);
refuseRead = false;
assert.equal(writes.length, 34);
assert.equal(data.get(KEY), old);
console.log('试车零写入、坏档保护、跨页恢复、版本拒绝与同页自由赛进退通过');
