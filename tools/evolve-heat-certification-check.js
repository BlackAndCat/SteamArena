/** 不启动 GPU，使用真实车辆和精确 CPU 预测检查认证读回、逐项回退及缓存来源。 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { createGpuHeatRuntime, resolveCertifiedHeat } = require('./evolve-gpu-heat');

async function main() {
  const { SA } = loadGame();
  const vehicle = SA.V.fromAscii(SA.STARTER.name, SA.STARTER.rows, SA.STARTER.sides || [], 1, [], SA.STARTER.subs);
  assert(SA.V.place(vehicle, 'tank_s', 9, 9, 1).ok);
  let input;
  const exact = SA.V.stats(vehicle, { captureThermalInput: value => { input = value; } }).overheat;
  const exactSteps = Number.isFinite(exact) ? Math.round(exact * 2) : 0;
  const wrong = exactSteps === 599 ? 598 : 599;
  const proof = { precision: 'certified', approximate: false, count: 1, certified: 1, uncertain: 0, reasonCodes: [0] };

  // 每个反例都带一个错误的数值，必须实际重算，不能将错误读回换个来源标签。
  function check(response, source = 'cpu') {
    SA.V.clearThermalPredictions();
    let calls = 0;
    const predictions = resolveCertifiedHeat([input], response, row => {
      assert.equal(row, input);
      calls++;
      const time = SA.V.stats(vehicle).overheat;
      return Number.isFinite(time) ? Math.round(time * 2) : 0;
    });
    assert.equal(calls, source === 'cpu' ? 1 : 0);
    assert.deepEqual(predictions, [{ input, steps: exactSteps, source }]);
    SA.V.installThermalPredictions(predictions);
    const cached = SA.V.thermalPrediction(input);
    assert.equal(cached.source, source);
    assert.equal(cached.steps, exactSteps);
    assert.equal(SA.V.stats(vehicle).overheat, exact);
  }
  check({ steps: [wrong] });
  const invalidProofs = [
    { precision: 'f32', approximate: true, certified: 0 },
    { precision: 'f32' },
    { approximate: true },
    { certified: 0 },
    { count: 2 },
    { uncertain: 1 },
    { reasonCodes: [-1] },
    { reasonCodes: [] },
  ];
  for (const override of invalidProofs) {
    check({ steps: [wrong], telemetry: { ...proof, ...override } });
  }
  for (const steps of [[], [wrong, wrong], [601], [-2], [0.5], [NaN]]) {
    check({ steps, telemetry: proof });
  }
  check({ steps: [exactSteps], telemetry: proof }, 'gpu');

  // -1 只使该行失效，0（循环结束未过热）和 600（最后一步过热）均可认证。
  const batch = {
    steps: [0, -1, 600],
    telemetry: { ...proof, count: 3, certified: 2, uncertain: 1, reasonCodes: [0, -3, 0] },
  };
  const inputs = ['stable', 'uncertain', 'lastStep'];
  const mixed = resolveCertifiedHeat(inputs, batch, row => {
    assert.equal(row, 'uncertain');
    return exactSteps;
  });
  assert.deepEqual(mixed, [
    { input: 'stable', steps: 0, source: 'gpu' },
    { input: 'uncertain', steps: exactSteps, source: 'cpu' },
    { input: 'lastStep', steps: 600, source: 'gpu' },
  ]);

  // 中间一项的诊断码与 -1 矛盾时，首尾两项的证明也不再可信。
  const malformed = { ...batch, telemetry: { ...batch.telemetry, reasonCodes: [0, 0, 0] } };
  const rejected = resolveCertifiedHeat(inputs, malformed, () => exactSteps);
  assert.deepEqual(rejected, inputs.map(input => ({ input, steps: exactSteps, source: 'cpu' })));

  // 由真实运行时拒绝旧规则，不替换模块或复刻既有调度器。
  const runtime = await createGpuHeatRuntime({ expectedRuleVersion: 'wrong' });
  try {
    assert.equal(runtime.available, false);
    const result = await runtime.predict([input]);
    assert.deepEqual(result.steps, [-1]);
    check(result);
  } finally { await runtime.close(); }
  console.log('热量认证检查通过，错误证明与不确定项按原规则重算，已认证项和精确缓存来源一致。');
}

main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
