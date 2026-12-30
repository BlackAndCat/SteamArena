// 使用频率回归：独立读取实车锚点，核对报告，不固定任何单品的设计出场率。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { context, SA } = require('./game-runtime').loadGame();
SA.S.load();
vm.runInContext(fs.readFileSync(path.join(__dirname, 'loadout-usage.js'), 'utf8'), context, { filename: 'loadout-usage.js' });
const report = SA.LoadoutUsage.report(SA.Camp.stage);

// 直接遍历底盘和侧挂的锚点，不复用报告的逐件统计实现；多格占位不算新件。
const cells = vehicle => ['body', 'side'].flatMap(layer => vehicle[layer].flat().filter(Boolean));
const eligible = SA.MODULE_ORDER.filter(id => !SA.MODULES[id].retired && !SA.isParkedPart(id));
const expected = new Map(eligible.map(id => [id, { main: 0, side: 0, tour: 0, pieces: 0, where: [] }]));
const vehicles = [];
SA.CAMPAIGN.forEach((chapter, ci) => chapter.stages.forEach((base, si) => {
  if (base.unfinished) return;
  const stage = SA.Camp.stage(ci, si);
  if (stage?.vehicle) vehicles.push({ group: 'main', label: `主线 ${stage.challenge?.number || stage.stageRef} · ${stage.name}`, vehicle: stage.vehicle, ci, si });
}));
for (const line of SA.SIDE_LINES) line.episodes.forEach((ep, i) => {
  if (!ep.unfinished && ep.cells?.length) vehicles.push({ group: 'side', label: `${line.name} ${i + 1} · ${ep.name}`, vehicle: SA.Side.vehicle(ep) });
});
SA.OPPONENTS.forEach((opponent, i) => vehicles.push({ group: 'tour', label: `锦标赛 ${i + 1} · ${opponent.name}`, vehicle: SA.S.opponent(i).vehicle }));

// 让专属腿排在最后，验证统一规则看材料和型号，不能碰巧依靠第一节。普通导入仍允许玩家混装。
const sampleLegs = [[0, 10, 2, 'quad', 2, 0], [0, 10, 6, 'quad', 3, 0],
  [0, 10, 10, 'quad', 3, 0, { look: 'pedrail', unique: 'quad:pedrail' }]];
const original = JSON.stringify(sampleLegs);
const opponent = SA.StageCars.vehicle({ cells: sampleLegs });
assert.equal(JSON.stringify(sampleLegs), original, '生成对手不得回写原始清单');
assert.equal(cells(opponent).length, 3);
for (const leg of cells(opponent)) {
  assert.equal(leg.mt, 3);
  assert.equal(leg.unique, 'quad:pedrail');
  assert.equal(leg.look, 'pedrail');
  assert.equal(leg.hp, SA.V.maxHp(leg), '换材后应以新材料的满耐久出场');
}
assert.equal(JSON.stringify(SA.StageCars.cellsOf(SA.V.fromCells('玩家车', sampleLegs))), original);

// 每台车先按型号数件，再按型号累加一次场次；材质完全不参与型号键。
let repeated = false;
for (const { group, label, vehicle } of vehicles) {
  const stats = SA.V.stats(vehicle);
  assert.ok(stats.canDeploy, label + ' 无法部署，' + stats.problems.join('、'));
  assert.equal(stats.blocked.length, 0, label + ' 有炮口被遮挡');
  // 同一辆对手车的整排底盘必须同型同材。四足专属腿共用 quad 编号，还要核对外观和唯一件身份。
  const chassis = cells(vehicle).filter(cell => SA.MODULES[cell.id].layer === 'chassis');
  const models = new Set(chassis.map(c => [c.id, c.mt || 1, c.look, c.unique].join('/')));
  assert.equal(models.size, 1, label + ' 混用底盘：' + [...models].join('、'));
  const quantities = new Map();
  for (const cell of cells(vehicle)) if (expected.has(cell.id)) quantities.set(cell.id, (quantities.get(cell.id) || 0) + 1);
  for (const [id, quantity] of quantities) {
    const row = expected.get(id);
    row[group]++;
    row.pieces += quantity;
    row.where.push(label);
    repeated ||= quantity > 1;
  }
}
assert.ok(repeated, '实车样本应包含同车同型多件，覆盖场次去重');
assert.equal(eligible.length, 56, '当前正式目录应为 56 项');
assert.equal(report.rows.length, eligible.length, '保留完整目录，不能只列已出场型号');
assert.equal(new Set(report.rows.map(row => row.id)).size, eligible.length, '型号不能重复或按材质拆行');
assert.equal(report.rows.filter(row => row.weapon).length, 24, '武器应包含撞击类、布雷器和水炮');
assert.equal(report.total, 53, '当前固定对手应为 53 场，序战不重复计入');
for (const [group, count] of Object.entries({ main: 34, side: 13, tour: 6 })) {
  assert.equal(vehicles.filter(item => item.group === group).length, count, `${group} 实车场数`);
  assert.equal(report[group], count, `${group} 报告场数`);
}
for (const row of report.rows) {
  const want = expected.get(row.id);
  assert.ok(want, `${row.id} 不得属于封存、退役或目录外型号`);
  assert.equal(row.name, SA.MODULES[row.id].name, `${row.id} 名称`);
  assert.equal(row.weapon, !!(SA.isWeapon(row.id) || SA.isRam(row.id) || row.id === 'mine_layer'), `${row.id} 武器分类`);
  assert.equal(row.exclusive, !!SA.MODULES[row.id].unique, `${row.id} 专属标记`);
  for (const key of ['main', 'side', 'tour', 'pieces']) assert.equal(row[key], want[key], `${row.id} ${key}`);
  const count = want.main + want.side + want.tour;
  assert.equal(row.count, count, `${row.id} 场次去重`);
  assert.equal(row.rate, Math.round(count / vehicles.length * 1000) / 10, `${row.id} 场次占比`);
  assert.equal(row.where.length, count, `${row.id} 展开数量`);
  assert.deepEqual(Array.from(row.where), want.where, `${row.id} 展开来源与实车一致`);
}

// 只替换回调返回值，不改正式数据：同一实车交替改材质后，型号场数和件数应完全不变。
const sample = vehicles.find(item => item.group === 'main' && cells(item.vehicle).some((cell, i, all) => all.findIndex(other => other.id === cell.id) !== i));
assert.ok(sample, '需有可验证不同材质的主线实车');
const mixed = JSON.parse(JSON.stringify(sample.vehicle));
const materialCounters = new Map();
cells(mixed).forEach(cell => {
  const n = materialCounters.get(cell.id) || 0;
  cell.mt = n % 2 + 1;
  materialCounters.set(cell.id, n + 1);
});
const materialReport = SA.LoadoutUsage.report((ci, si) => {
  const stage = SA.Camp.stage(ci, si);
  return ci === sample.ci && si === sample.si ? { ...stage, vehicle: mixed } : stage;
});
assert.deepEqual(JSON.parse(JSON.stringify(materialReport)), JSON.parse(JSON.stringify(report)), '材质变化不得拆分型号或改变报告');

// 动态选择只在主线出现的型号，用空白车替换其来源，验证零行仍在；不绑定女王或其他单品设计。
const target = report.rows.find(row => row.main > 0 && row.side === 0 && row.tour === 0);
assert.ok(target, '需有仅主线出场的零行验证样本');
const blank = SA.V.fromCells('空白检查车', []);
const zeroReport = SA.LoadoutUsage.report((ci, si) => {
  const stage = SA.Camp.stage(ci, si);
  return stage?.vehicle && cells(stage.vehicle).some(cell => cell.id === target.id) ? { ...stage, vehicle: blank } : stage;
});
const zero = zeroReport.rows.find(row => row.id === target.id);
assert.ok(zero, '未出场型号仍应保留');
for (const key of ['main', 'side', 'tour', 'count', 'pieces', 'rate']) assert.equal(zero[key], 0, `零出场 ${key}`);
assert.equal(zero.where.length, 0, '零出场无车辆来源');
assert.equal(zeroReport.total, report.total, '空白车仍占固定对手场次');
console.log('使用统计回归通过：56 项、24 种武器、53 场，实车场次、件数、来源与零行一致。');
