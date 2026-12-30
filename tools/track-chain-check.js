/* 履带连续性回归：隔空的两段不能通过摆放或出战检查，车身桥接也不能替代履带连接。 */
'use strict';
const assert = require('assert');
const { loadGame } = require('./game-runtime');

function run() {
  const { SA } = loadGame(), row = SA.V.chassisRow('track');
  const vehicle = SA.V.fromCells('履带连接夹具', [
    [0, row, 4, 'track', 1, 0], [0, row - 2, 4, 'boiler', 1, 0],
    [0, row - 3, 4, 'helmet', 1, 0], [0, row - 2, 6, 'water', 1, 0],
  ]);
  assert(SA.V.canPut(vehicle, 'track', row, 6).fit, '相邻履带应允许首尾相接');
  assert(!SA.V.canPut(vehicle, 'track', row, 8).fit, '隔空履带被错误标记为合规');
  vehicle.body[row][8] = SA.newCell('track', 1);
  assert(SA.V.issues(vehicle).some(issue => issue.reason.includes('首尾相连')), '出战检查漏掉隔空履带');
  assert(!SA.V.stats(vehicle).canDeploy, '隔空履带仍能出战');
  // 上层跨过空缺且两段都连接到主体，也必须报告底盘本身断开。
  vehicle.body[row - 2][8] = SA.newCell('armor', 1);
  assert(SA.V.issues(vehicle).some(issue => issue.reason.includes('首尾相连')), '主体桥接绕过了履带连接规则');
  // 保留本地草图的所有锚点。手工编码外来布局，独立验证导入端也会整张拒绝。
  const draft = SA.V.layout(vehicle);
  SA.S.reset();
  SA.S.d.vehicle = vehicle;
  const library = SA.S.Blueprints;
  assert.strictEqual(library.save(vehicle.name), vehicle.name);
  const saved = library.mine();
  assert.deepStrictEqual(SA.V.layout(SA.V.fromLayout(vehicle.name, saved[0])), draft);
  assert.strictEqual(library.share(saved[0]), null);
  assert.strictEqual(SA.V.encode(vehicle), null, '断链草图不能直接分享');
  const external = 'SA3:' + Buffer.from(JSON.stringify({ name: vehicle.name, ...draft })).toString('base64');
  assert.strictEqual(SA.V.decode(external), null, '导入断链车辆时不能删除部分履带');
  assert.strictEqual(library.importCode(external), null);
  assert.deepStrictEqual(library.mine(), saved, '拒绝外来断链车辆不得改写本地图库');
  assert.deepStrictEqual(SA.V.layout(vehicle), draft);
  vehicle.body[row][6] = SA.newCell('track', 1);
  assert(!SA.V.issues(vehicle).some(issue => issue.reason.includes('首尾相连')), '填补履带空缺后仍报断开');
  assert(SA.V.stats(vehicle).canDeploy, '连续履带车应可出战');
  const decoded = library.importCode(SA.V.encode(vehicle));
  assert.deepStrictEqual(SA.V.layout(decoded), SA.V.layout(vehicle), '补齐履带后分享应完整保留各件');
  SA.V.remove(vehicle, 'body', row, 6);
  assert(!SA.V.stats(vehicle).canDeploy, '拆除中段后未重新拦截');
  return { placementRejectsGap: true, deploymentRejectsGap: true, bodyBridgeRejected: true, importedGapRejected: true, continuousAccepted: true, removalRechecked: true };
}
if (require.main === module) console.log(JSON.stringify(run(), null, 2));
module.exports = { run };
