// 高阶车的满宽底盘必须能从工作台正常摆出。保留原来的上装边界、编制、库存和付费扩格条件。
// node tools/balance/hull-width-check.js
'use strict';
const assert = require('node:assert/strict');
const { SA } = require('../game-runtime').loadGame();
const { S, V } = SA;
SA.go = () => {};

// 用同一辆旧档车连续试配。每轮只称重一次，换车况后必须重新量取，且不改动原车。
function checkInference() {
  const v = V.fromCells('校验', [
    [0, 10, 6, 'track', 1], [0, 10, 8, 'track', 1], [0, 8, 6, 'cockpit', 1], [0, 8, 8, 'mg', 1],
  ]);
  const weightOf = SA.weightOf;
  function verify(expected, parts) {
    const before = JSON.stringify(v);
    let calls = 0;
    try {
      SA.weightOf = cell => { calls++; return weightOf(cell); };
      assert.equal(V.inferHullId(v), expected);
      assert.equal(calls, parts, '试配多个车体时重复称重');
    } finally {
      SA.weightOf = weightOf;
    }
    assert.equal(JSON.stringify(v), before, '车体推断修改了原车');
  }
  verify('rocket', 4);
  // 加长到八列会依次淘汰入门框架。后续框架仍用整车的四节底盘计算旧档承重。
  v.body[10][4] = SA.newCell('track', 1);
  v.body[10][10] = SA.newCell('track', 1);
  assert(!V.checkHullStrict(v, 'rocket').ok);
  verify('wellington', 6);
  v.body[10][4] = v.body[10][10] = null;
  v.hullLegacy = false;
  v.body[10][6].hp = 0;
  verify('rocket', 4);
  v.body[0][0] = SA.newCell('rocket_rack', 1);
  verify('royal_free_frame', 5);
  v.body[0][0] = null;
  verify('rocket', 4);
}
checkInference();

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
// 预设只取一件底盘。高阶车须能沿现有首件继续铺满，不能先拆掉预设的甲、铲斗或底盘重装。
function extendPreset(hull, chassis) {
  const v = V.create('校验', hull), width = SA.fp(chassis).w;
  const need = V.hullMinimums(S.hullInfo(hull)).minChassisCols, left = (SA.K.COLS - need) / 2;
  const { missing } = V.applyHullPreset(v, hull, { take: id =>
    SA.MODULES[id].layer !== 'chassis' || id === chassis ? SA.newCell(id, SA.buyMt(id)) : null });
  assert.equal(missing.length, 0, '预设件不能因底盘预留而丢失 ' + hull + '/' + chassis);
  const c0 = SA.StageCars.cellsOf(v).find(x => x[3] === chassis)[2];
  assert.equal((c0 - left) % width, 0, '预设首件未与满铺位置对齐 ' + hull + '/' + chassis);
  const add = c => {
    const result = V.place(v, chassis, 10, c, SA.buyMt(chassis));
    assert(result.ok, [hull, chassis, c, result.reason].join(' '));
  };
  for (let c = c0 - width; c >= left; c -= width) add(c);
  for (let c = c0 + width; c < left + need; c += width) add(c);
  assert.equal(SA.StageCars.cellsOf(v).filter(x => x[3] === chassis).length * width, need);
  if (hull === 'lionheart') {
    // 铲斗只能挂在底盘的正前方。不能借挂位额外增加底盘、装甲、撞锤或免费的上装格。
    assert.equal(v.body[10][14]?.id, 'bucket');
    assert(!V.stats(v).canDeploy, '铲斗不得替代第二台锅炉和不足的装甲');
    for (const [r, c, id] of [[6, 8, 'boiler'], [7, 6, 'plate'], [7, 7, 'plate']]) {
      assert(V.place(v, id, r, c, SA.buyMt(id)).ok);
    }
    assert(V.stats(v).canDeploy && V.checkHullStrict(v).ok && !V.blockedList(v).length);
    assert(!V.boxInHull(v, 9, 14, 2, 2, 'bucket'));
    for (const id of ['track', 'armor_heavy', 'piston']) assert(!V.boxInHull(v, 10, 14, 2, 2, id));
    assert(!V.hullExpandCandidates(v).some(([r]) => r >= 10));
  } else if (need === 12) assert(!V.boxInHull(v, 10, 14, 2, 2, 'bucket'));
}
for (const h of ['royal_sovereign', 'agincourt', 'hadrian', 'lionheart', 'faraday', 'nelson', 'victoria', 'great_eastern', 'brunel']) {
  for (const c of ['track', 'quad']) extendPreset(h, c);
}
assert(!V.inHull(V.create('校验', 'royal_sovereign'), 10, 0), '普通车体底盘边界被放宽');
console.log('满宽履带与四足装配、预设续接、狮心王铲斗、换车恢复与越界限制检查通过');
