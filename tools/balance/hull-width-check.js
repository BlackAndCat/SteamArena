// 高阶车的满宽底盘必须能从工作台正常摆出。保留原来的上装边界、编制、库存和付费扩格条件。
// node tools/balance/hull-width-check.js
'use strict';
const assert = require('node:assert/strict');
const { SA } = require('../game-runtime').loadGame();
const { S, V } = SA;
SA.go = () => {};

function check(hull, chassis) {
  S.reset();
  // 此处只做几何诊断。真实车体取得和零件收支由成长路线另验。
  S.unlockHull(hull);
  assert(S.switchHull(hull, 'empty'));
  const v = S.d.vehicle, width = SA.fp(chassis).w;
  function install(id, r, c) {
    const result = V.place(v, id, r, c, id === 'quad' ? 3 : SA.buyMt(id));
    assert(result.ok, [hull, id, r, c, result.reason].join(' '));
  }
  for (let c = 0; c < SA.K.COLS; c += width) {
    if (c + width === SA.K.COLS) {
      // 半成品也不能在底盘外沿抢装两格宽的甲或铲斗。
      for (const id of ['armor_heavy', 'bucket', 'spike', 'piston']) {
        assert(!V.canPlace(v, id, 10, 14).ok, '非底盘件侵占外沿 ' + id);
      }
    }
    assert(V.canPut(v, chassis, 10, c, SA.newCell(chassis, 1)).fit, hull + ' 底盘预览被拒 ' + c);
    install(chassis, 10, c);
  }
  for (const c of [0, 15]) {
    assert(V.inHull(v, 10, c, chassis) && V.inHull(v, 11, c, chassis));
    assert(!V.inHull(v, 9, c) && !V.canPut(v, 'plate', 9, c, SA.newCell('plate', 1)).ok, '上装无偿越界');
  }
  assert(V.inHull(v, 9, 1) && V.inHull(v, 9, 14));
  assert(V.hullExpandCandidates(v).every(([r]) => r < 10));
  for (const [r, c, id] of [[8, 2, 'boiler'], [8, 4, 'boiler'], [8, 6, 'water'], [9, 8, 'helmet'],
    [8, 8, 'plate'], [8, 9, 'armor'], [6, 9, 'armor'], [4, 9, 'armor'],
    [8, 10, 'cannon'], [6, 10, 'cannon'], [4, 10, 'cannon']]) install(id, r, c);
  const before = SA.StageCars.cellsOf(v);
  // 和普通底盘同材质的独特件必须留在库存。即使不变更评级，误装也会改变全车速度和耐久。
  if (chassis === 'quad') {
    const spare = SA.newCell('quad', 3);
    spare.look = 'pedrail'; spare.unique = 'quad:pedrail';
    S.addInv(spare.id, 1, spare.mt, spare);
  }
  function verify() {
    const current = S.d.vehicle, stats = V.stats(current), strict = V.checkHullStrict(current);
    assert(!current.hullLegacy && strict.ok, strict.issues.join('、'));
    assert.equal(strict.chassisSpan, 16);
    assert(stats.canDeploy && !V.blockedList(current).length, stats.problems.join('、'));
    assert.deepEqual(SA.StageCars.cellsOf(current), before, '换车丢失底盘或上装');
    if (chassis === 'quad') {
      assert.equal(S.d.stockCells.filter(x => SA.uniqueRule(x)?.key === 'quad:pedrail').length, 1);
      assert.equal(V.buildBonuses(current).chassisHp || 0, 0);
    }
  }
  verify();
  assert(S.switchHull('rocket', 'empty') && S.switchHull(hull, 'saved'));
  verify();
  const invalid = V.clone(S.d.vehicle);
  invalid.body[9][0] = SA.newCell('plate', 1);
  assert(!V.checkHullStrict(invalid).ok, '严格验车没有拦住未购买的上装格');
  const incomplete = V.clone(S.d.vehicle);
  incomplete.body[10][0] = null;
  assert(!V.stats(incomplete).canDeploy, '未铺满底盘也能出战');
}
for (const h of ['nelson', 'victoria']) for (const c of ['track', 'quad']) check(h, c);
assert(!V.inHull(V.create('校验', 'royal_sovereign'), 10, 0), '普通车体底盘边界被放宽');
console.log('满宽履带与四足装配、换车恢复、上装与缺底盘限制检查通过');
