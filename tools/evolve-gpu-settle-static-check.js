/* 不启动浏览器/GPU，检查真实 trace 到测试页各批次的打包与原始期望值映射。 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const page = fs.readFileSync(path.join(__dirname, 'evolve-gpu-settle-page.html'), 'utf8');
const script = page.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(script, '测试页脚本缺失');
// 在页面公开入口处返回实际函数。避免依赖私有函数的声明顺序，也不启动页面的网络和硬件测试。
const entry = 'window.runBenchmark = runBenchmark;';
assert.equal(script.split(entry).length, 2, '地面测试页入口已变化');
const helpers = {};
new Function('window', script.replace(entry,
  'Object.assign(window, { validateTrace, cpuSettle, pack, unpack, constructedBoundary, sampleRows, originalExpected }); return;'))(helpers);
const tracePath = process.argv[2];
if (tracePath) assert.ok(path.isAbsolute(tracePath), '请传入真实 trace 绝对路径');
const trace = tracePath ? JSON.parse(fs.readFileSync(tracePath, 'utf8')) : require('./evolve-gpu-settle-trace').captureTrace();
helpers.validateTrace(trace);
for (const count of [1, 28, 4096, trace.records.length, 4096, 4096]) {
  const rows = helpers.sampleRows(trace.records, count);
  const packed = helpers.pack(rows);
  const expected = rows.map(helpers.originalExpected);
  const points = rows.reduce((sum, row) => sum + row.pts.length, 0);
  assert.equal(packed.cases.length, count * 16);
  assert.equal(packed.points.length, points * 4);
  assert.equal(expected.length, count);
  for (let i = 0; i < count; i++) for (let j = 0; j < rows[i].pts.length; j++)
    if (rows[i].pts[j].key) assert.ok(Number.isFinite(expected[i].pointGnd[j]), `第 ${i} 项期望值缺失`);
  const result = helpers.unpack(rows, { values: new Float32Array(count * 4), ground: new Float32Array(points) });
  assert.equal(result.length, count);
  assert.equal(result.reduce((sum, row) => sum + row.pointGnd.length, 0), points);
}
const boundary = helpers.constructedBoundary();
assert.deepEqual(helpers.cpuSettle(boundary).gnd, boundary.expected.gnd);
assert.equal(helpers.pack([boundary]).points.length, boundary.pts.length * 4);
const started = performance.now();
let originalMismatchCount = 0, centeredMatrixMismatchCount = 0;
const firstMismatches = [];
// 直接比较车身姿态和各接地点的悬挂值。字段路径只用于报告，不参与寻址。
function check(expected, actual, variant, index) {
  function compare(field, before, after) {
    if (before === after) return;
    if (variant === 'original') originalMismatchCount++;
    else centeredMatrixMismatchCount++;
    if (firstMismatches.length < 8)
      firstMismatches.push({ index, variant, field, expected: before, actual: after });
  }
  for (const field of ['kw', 'yo', 'pivX']) compare(field, expected[field], actual[field]);
  for (const [key, heights] of Object.entries(expected.gnd)) {
    for (const [i, height] of heights.entries()) {
      compare(`gnd.${key}[${i}]`, height, actual.gnd[key]?.[i]);
    }
  }
}
for (let i = 0; i < trace.records.length; i++) {
  const row = trace.records[i], original = helpers.cpuSettle(row);
  check(row.expected, original, 'original', i);
  check(row.expected, helpers.cpuSettle(row, true), 'centeredMatrix', i);
}
const report = { kind: 'settle-node-number-static-check', trace: tracePath || 'Battle.simulate',
  records: trace.records.length, originalMismatchCount, centeredMatrixMismatchCount,
  firstMismatches, elapsedMs: performance.now() - started };
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
assert.equal(originalMismatchCount, 0);
assert.equal(centeredMatrixMismatchCount, 0);
