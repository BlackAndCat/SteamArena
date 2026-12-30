// 从正式赛程选取下一场荣誉赛或冠军赛，验证女王之前的实际库存，不靠商店、缴获或商业赛抽签。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { qualify, clearGauntlet } = require('./qualifier-fixture');
const { SA } = loadGame();
SA.S.load();
const C = SA.S.d.camp;
const active = Object.keys(SA.MODULES).filter(id => !SA.RETIRED[id] && !SA.isParkedPart(id));
const owned = id => SA.Camp.owns(id, 1);
const route = [], gauntlets = [];
for (;;) {
  const next = SA.S.arenaEntries('elite').find(x => x.number && !x.replay) ||
    SA.S.arenaEntries('camp').find(x => !x.replay);
  // 穿插场与普通关卡共用黑板，只有当轮待战签可以放行下一场冠军赛。
  if (next?.gauntlet) {
    assert(next.next && !gauntlets.includes(next.terrain), '突围赛程未推进');
    assert.equal(next.terrain, SA.Camp.mainGauntlet().field);
    clearGauntlet(SA);
    gauntlets.push(next.terrain);
    continue;
  }
  assert(next && !route.includes(next.number), '赛程未推进');
  if (next.number === 34) break;
  const stage = SA.Camp.stage(...next.key.split(',').map(Number));
  SA.Camp.win(stage);
  route.push(next.number);
  if (next.number === 3) qualify(SA);
  if (next.number === 6) assert(owned('spike'), '首次晋级必须先拿到撞角');
}
assert.deepEqual(gauntlets, Array.from(SA.RULES.league.gauntlet.fields.filter(row => row.mainAfter), row => row.field));
assert.deepEqual(active.filter(id => !owned(id)), ['cannon_giant']);
assert(!SA.Camp.hasMod('cannon_giant'));
assert(!SA.Camp.shopMods().has('cannon_giant'));
for (const id of active) {
  if (id === 'cannon_giant' || SA.MODULES[id].unique) continue;
  assert(SA.Camp.hasMod(id), id + ' 实物已到手但解锁仍被拦截');
}
// 模拟跳过可选场次的旧档，删去本次新增的全部补给。刷新或售出后都不能重复领。
const supplements = ['spike', 'mg_heavy', 'smoke_stack', 'boiler_l'];
delete C.leagueKitGranted;
C.rivals = {};
for (const id of supplements) {
  C.mods = C.mods.filter(x => x !== id);
  while (SA.Camp.stockMaterial(id)) SA.S.takeStock(id, SA.Camp.stockMaterial(id));
}
SA.Camp.backfill();
for (const id of supplements) {
  assert(owned(id) && SA.Camp.hasMod(id) && SA.Camp.shopMods().has(id), id + ' 旧档未补齐');
  SA.S.takeStock(id, SA.Camp.stockMaterial(id));
}
SA.Camp.backfill();
assert(!supplements.some(owned), '已领补给不能再次发放');
SA.Camp.win();
assert(owned('cannon_giant'), '女王首胜应发巨炮');
console.log('女王前已领 ' + (active.length - 1) + ' 种，女王首胜后共 ' + active.length + ' 种。旧档补发检查通过。');
