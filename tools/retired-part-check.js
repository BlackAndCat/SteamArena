/* 正式库存、奖励和装车入口一律拒绝退役件，双足原稿仍可由设计工具读取。 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');

function run() {
  // 在内存中模拟通关和最高材料，避免被首胜门槛提前拦住而漏测真实的退役判定。
  const { SA } = loadGame();
  SA.S.reset();
  const d = SA.S.d;
  d.camp.done = true;
  d.camp.mat = SA.MAT_MAX;
  const invalid = ['copilot', 'not_a_module', 'constructor', null];
  const blocked = [...invalid, 'biped', 'mech_helm'];
  const ledger = () => JSON.stringify([d.camp.mods, d.inv, d.stockCells, d.uniqueClaims]);
  const before = ledger(), lines = [], received = [];
  SA.Camp.applyUnlock({ mods: blocked });
  assert.equal(ledger(), before, '非法模块写入解锁清单');
  assert.equal(SA.Camp.unlockLines({ mods: blocked }).length, 0);
  for (const id of blocked) {
    const item = { id, count: 1, mt: 1 };
    assert(!SA.Camp.hasMod(id) && !SA.Camp.shopMods().has(id));
    assert.equal(SA.Camp.giveItems([item], lines, id).length, 0);
    assert.equal(SA.Camp.eligibleSalvage([item]).length, 0);
    assert.equal(SA.Camp.salvageOptions([item]).length, 0);
    assert.equal(SA.Camp.claimSalvage(item, received), false);
    assert.equal(SA.Camp.claimReward(item), false);
    assert.equal(SA.S.addInv(id, 1, 1), false);
    assert.equal(ledger(), before);
  }
  // 普通件不能借用另一型号的专属账本，也不能先记账后因封存入库失败。
  const wrong = { id: 'track', key: 'biped:blade', count: 1, mt: 3 };
  assert.equal(SA.Camp.giveItems([wrong], lines).length, 0);
  assert.equal(SA.Camp.claimSalvage({ id: 'track', unique: { id: 'copilot', mt: 1 } }, received), false);
  assert.equal(SA.Camp.claimReward(null), false);
  assert.equal(ledger(), before);
  assert.equal(lines.length + received.length, 0);

  // 同批的合法奖励正常入库并出现在结算清单，四足专属件仍按原键只发一次。
  SA.Camp.applyUnlock({ mods: ['copilot', 'plate'] });
  assert(SA.Camp.hasMod('plate'));
  const gifts = [{ id: 'copilot', count: 1 }, { id: 'plate', count: 2, mt: 1 }];
  assert.deepEqual(Array.from(SA.Camp.giveItems(gifts, lines, 'plate'), item => item.id), ['plate']);
  assert.equal(lines.length, 1);
  assert.equal(d.inv.plate, 2);
  const quad = { id: 'quad', key: 'quad:skirtfort', count: 1, mt: 2 };
  assert.equal(SA.Camp.giveItems([quad], lines).length, 1);
  assert.equal(SA.Camp.giveItems([quad], lines).length, 0);
  assert(SA.S.hasUnique(quad.key));
  assert(SA.S.save());

  // 官方清单只跳过非法条目。可编辑原稿允许双足，正式槽仍单独限制封存件。
  const ids = ['plate', 'biped', ...invalid];
  const rows = ids.map((id, i) => [6, 2 * i, id]);
  for (const vehicle of [
    SA.V.fromPreset('', rows),
    SA.V.fromCells('', rows.map(entry => [0, ...entry, 1, 0])),
    SA.V.fromAscii('', [], [], 1, [], rows),
  ]) {
    const parts = [];
    SA.V.each(vehicle, cell => parts.push(cell.id));
    assert.deepEqual(parts.sort(), ['biped', 'plate']);
    assert(SA.V.validLayout(SA.V.layout(vehicle)));
  }
  const v = SA.V.create('');
  for (const id of invalid) {
    assert(!SA.V.canPlace(v, id, 6, 6).ok && !SA.V.canPut(v, id, 6, 6).ok);
    assert(!SA.V.placeCheck(v, id, 6, 6).ok);
    SA.V.mount(v, { id }, 6, 6);
    assert.equal(v.body[6][6], null);
    assert.equal(SA.V.statsWith(v, id), null);
    assert(!SA.V.validLayout({ cells: [{ part: id, row: 6, col: 6 }] }));
  }
  SA.Camp.dev.designMode();
  assert(SA.Camp.hasMod('biped') && d.inv.biped > 0);
  assert(!SA.Camp.hasMod('copilot') && !d.inv.copilot);
  // 无界面宿主只还原存档，无需刷新顶部栏。
  SA.UI.topbar = () => {};
  SA.Camp.dev.exitDesign();
  assert(SA.S.save());
}

if (require.main === module) {
  run();
  console.log('退役零件、奖励账本和双足原稿隔离检查通过。');
}
module.exports = { run };
