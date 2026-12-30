// 开发自由赛回归。运行 node tools/free-arena-check.js，不使用浏览器中的真实存档。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { loadGame } = require('./game-runtime');

// 只替换画面，开战、撤退、返回和存档仍走游戏接口。
let reports = 0;
const { SA, context } = loadGame({ battleView: api => ({
  gameSpeed: () => 1, start: opts => api.startState(opts), emit() {}, teardown() {},
  presentTrial() { reports++; },
}) });
SA.go = name => { SA.current = name; };
const source = fs.readFileSync(require.resolve('./free-arena'), 'utf8');
const register = () => vm.runInContext(source, context, { filename: 'tools/free-arena.js' });
// save 会捕获浏览器拒绝写入的异常，在调用外核对实际写入次数。
const writes = [];
context.localStorage.setItem = key => writes.push(key);
SA.S.load({ preview: true });

// 即使直接加载工具，正式环境或没有本地预览标记时也不能注册。
for (const [local, release] of [[false, true], [true, true], [false, false]]) {
  SA.LOCAL_PREVIEW = local;
  SA.RELEASE = release;
  register();
  assert.equal(SA.FreeArena, undefined);
  assert.equal(SA.S.arenaEntries('free').length, 0);
  assert.equal(SA.Battle.start({ mode: 'friendly', freeArena: true }), false);
}
SA.LOCAL_PREVIEW = true;
register();
const entries = SA.S.arenaEntries('free');
assert.equal(entries.length, 11);
SA.S.d.upgrades.driver = { dr_core: 5, emergency_vent: 5 };
const original = JSON.stringify(SA.S.d);
for (const entry of entries) {
  entry.start();
  const b = SA.Battle.debug.B;
  assert.equal(b.opts.freeKey, entry.key);
  assert.equal(b.p.useUpgrades, false);
  assert.equal(b.p.ventCharges, 1);
  assert.equal(b.ter.id, entry.terrain);
  assert.notEqual(b.opts.sandboxVehicle, SA.S.d.vehicle);
  SA.UI.refresh();
  assert.ok(SA.Battle.retreat());
  assert.ok(b.done, entry.key);
}
assert.equal(reports, entries.length);
assert.equal(JSON.stringify(SA.S.d), original);
SA.current = 'arena';
SA.Arena = { isFree: () => true };
SA.UI.refresh();

// 每张独立图纸都能从自车配置进入，不泄露开发代号，不再用旧短场边界截掉长坡或谷底。
context.URLSearchParams = URLSearchParams;
const courses = ['logging', 'marsh', 'quarry', 'foundry', 'canal'];
const allowed = new Set([...SA.TERRAIN_FREE_ORDER, ...courses]);
assert.equal(allowed.size, 39);
for (const id of allowed) {
  context.location = { search: '?terrain=' + id };
  register();
  const [custom] = SA.S.arenaEntries('free');
  assert.equal(custom.terrain, id);
  const long = Object.hasOwn(SA.TerrainFields, id);
  assert.equal(custom.profile, long || courses.includes(id));
  custom.start();
  const b = SA.Battle.debug.B;
  assert.equal(b.ter.id, id);
  if (long) {
    assert.equal(b.ter.def.name, SA.TerrainFields[id]().name);
    assert.notEqual(b.ter.def.name, id);
    assert.ok(b.bounds.left < 0 && b.bounds.right > 1280);
  }
  assert.notEqual(b.opts.sandboxVehicle, SA.S.d.vehicle);
  assert.ok(SA.Battle.retreat());
}
assert.equal(JSON.stringify(SA.S.d), original);
for (const id of ['__proto__', 'ridge', 'unknown']) {
  context.location = { search: '?terrain=' + id };
  register();
  assert.notEqual(SA.S.arenaEntries('free')[0].terrain, id);
}

// 旧黑板的回调不能带着上一个档的车出战。
SA.S.load({ preview: true });
for (const entry of entries) assert.equal(entry.start(), false);
assert.deepEqual(writes, []);
console.log('自由赛环境隔离、配置台、十个预设、撤退和换档检查通过。');
