/* 加压舱现行 1×2 占格回归，覆盖完整清单、蓝图、分享、自由摆放和实物库存。 */
'use strict';

const assert = require('assert');
const { loadGame } = require('./game-runtime');
function run() {
  const { SA } = loadGame();
  assert.deepStrictEqual([SA.fp('pressure_chamber').w, SA.fp('pressure_chamber').h], [1, 2]);

  // 锅炉上方两格均由同一加压舱占用，各入口不得改动合法坐标。
  const cells = [[0, 10, 6, 'track', 1, 0], [0, 8, 6, 'boiler', 1, 0], [0, 6, 6, 'pressure_chamber', 3, 2]];
  const full = SA.V.fromCells('工作台', cells);
  assert.strictEqual(full.body[6][6].mt, 3);
  assert.strictEqual(full.body[6][6].lv, 2);
  const ascii = SA.V.fromAscii('正式关卡', ['........', '........', '........', '........', '...O....', '...T....'], [], 1, [], [[6, 6, 'pressure_chamber']]);
  const layout = SA.V.layout(full);
  for (const v of [full, ascii, SA.V.fromLayout('蓝图', layout), SA.V.decode(SA.V.encode(full))]) {
    const occupied = SA.V.occ(v);
    assert.strictEqual(SA.V.countIds(v).pressure_chamber, 1);
    assert.strictEqual(v.body[6][6].id, 'pressure_chamber');
    assert.strictEqual(occupied[7][6].cell, v.body[6][6]);
    assert.strictEqual(v.body[8][6].id, 'boiler');
    assert.strictEqual(SA.V.issues(v).length, 0);
  }
  // 向下挪一格将挤占锅炉，拒绝整张图，不能悄悄挪件。
  const overlap = { ...layout, cells: layout.cells.map(x => x.part === 'pressure_chamber' ? { ...x, row: 7 } : x) };
  assert(!SA.V.validLayout(overlap));
  assert.strictEqual(SA.V.fromLayout('重叠蓝图', overlap), null);
  const floating = SA.V.fromCells('未完成的构筑', [[0, 6, 6, 'pressure_chamber', 1, 0]]);
  assert.strictEqual(floating.body[6][6].id, 'pressure_chamber');
  const invalid = SA.V.create('自由摆放');
  invalid.body[10][6] = SA.newCell('track'); invalid.body[8][6] = SA.newCell('boiler'); invalid.body[9][8] = SA.newCell('pressure_chamber');
  const draft = SA.V.decode(SA.V.encode(invalid));
  assert.strictEqual(draft.body[9][8].id, 'pressure_chamber');
  assert(SA.V.issues(draft).some(i => i.layer === 'body' && i.r === 9 && i.c === 8));

  // 完整库存实例保留受损耐久和强化。重新读档和安装都不能重建为满血基础件。
  SA.S.reset();
  SA.S.addInv('pressure_chamber', 1, 3, { ...full.body[6][6], hp: 12 });
  assert(SA.S.save());
  SA.S.load();
  assert.strictEqual(SA.S.invCount('pressure_chamber'), 1);
  const item = SA.S.stockOptions('pressure_chamber', 3)[0];
  assert.strictEqual(item.hp, 12);
  assert.strictEqual(item.lv, 2);
  const install = SA.V.create('重新安装');
  SA.S.installStock(install, 'pressure_chamber', 6, 6, 3, 'body', null, []);
  assert.strictEqual(install.body[6][6].hp, 12);
  assert.strictEqual(install.body[6][6].lv, 2);
  assert.strictEqual(SA.S.invCount('pressure_chamber'), 0);
  return { size: '1×2', share: true, blueprint: true, stages: true, stockOnce: true };
}
module.exports = { run };
if (require.main === module) console.log(JSON.stringify(run(), null, 2));
