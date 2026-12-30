/**
 * 零 GPU 地面采样。默认供静态自测直接调用，也可用
 * node tools/evolve-gpu-settle-trace.js <输出绝对路径> 生成独立硬件对照所需的输入。
 * 只在独立 VM 中旁观当前战斗，表面高度沿用原查询，每场结果须与未插桩版本相同。
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadGame } = require('./game-runtime');
const evolve = require('./evolve');

// 双方取自正式战役，章和关均从 0 开始。固定种子与顺序，覆盖履带、四足、刚性撞击件和非平地。
const scenes = [
  { terrain: 'flat', seed: 20261003, player: { chapter: 0, stage: 1 }, enemy: { chapter: 0, stage: 2 } },
  { terrain: 'hills', seed: 20261004, player: { chapter: 2, stage: 2 }, enemy: { chapter: 3, stage: 1 } },
  { terrain: 'mud', seed: 20261006, player: { chapter: 1, stage: 4 }, enemy: { chapter: 1, stage: 6 } },
  { terrain: 'mine', seed: 20261005, player: { chapter: 3, stage: 2 }, enemy: { chapter: 3, stage: 0 } },
];

/** 在各自的 VM 读取相同关卡的实际装车与战术，不跨对局复用战车对象。 */
function simulate(SA, { terrain, seed, player, enemy }) {
  const p = SA.Camp.stage(player.chapter, player.stage);
  const e = SA.Camp.stage(enemy.chapter, enemy.stage);
  assert.ok(p?.vehicle && !p.unfinished && e?.vehicle && !e.unfinished, '采样关卡缺少可用战车');
  return SA.Battle.simulate({ p: p.vehicle, e: e.vehicle, pStyle: p.style, eStyle: e.style,
    pAim: 0.8, eAim: 0.8, terrain, seed });
}

/** 仅给对照 VM 装入采样点，基线 VM 按原规则运行。 */
function captureTrace() {
  const baseline = loadGame();
  const traced = loadGame();
  const records = [];
  const source = fs.readFileSync(path.join(__dirname, '../js/battle.js'), 'utf8');
  const follow = '    const follow = (SA.MODULES[s.chassisId] && SA.MODULES[s.chassisId].susp || { follow: 1 }).follow;';
  const rigid = '    for (const x of rigid) hi = Math.min(hi, rel(x, surfaceAt(s, x)) + T.SETTLE_RIGID_CLEARANCE);';
  const finish = '    for (const p of pts) if (p.key) (s.gnd[p.key] = s.gnd[p.key] || [0, 0])[p.i] = clamp((p.r - py) * cs, -p.up, p.down);';
  for (const marker of [follow, rigid, finish])
    assert.equal(source.split(marker).length, 2, '地面采样位置已变化，需核对现行战斗流程');
  const observed = source.replace(follow, follow + `
    const __row = { dt, xc, kw0: s.kw, yo0: s.yo, follow, pts: pts.map(p => ({ ...p })), rigid: [],
      constants: { tiltMax: T.SETTLE_TILT_MAX, tiltResponse: T.SETTLE_TILT_RESPONSE,
        heightResponse: T.SETTLE_HEIGHT_RESPONSE, rigidClearance: T.SETTLE_RIGID_CLEARANCE, ground: GROUND } };`)
    .replace(rigid, `    for (const x of rigid) {
      const y = surfaceAt(s, x);
      __row.rigid.push({ x, y });
      hi = Math.min(hi, rel(x, y) + T.SETTLE_RIGID_CLEARANCE);
    }`)
    .replace(finish, finish + `
    window.__recordSettle(__row, { kw: s.kw, yo: s.yo, pivX: s.pivX, gnd: s.gnd });`);
  vm.runInContext(observed, traced.context, { filename: 'js/battle.js#settle-trace' });

  for (const scene of scenes) {
    traced.context.__recordSettle = (row, expected) => {
      records.push(structuredClone({ ...row, source: { scene: scene.terrain }, expected }));
    };
    const original = simulate(baseline.SA, scene);
    const sampled = simulate(traced.SA, scene);
    assert.equal(JSON.stringify(sampled), JSON.stringify(original), '地面采样改变了实战结果');
  }
  assert.ok(records.some(row => row.rigid.length) && records.some(row => row.expected.kw !== 0),
    '实战采样缺少刚性点或非零倾角');
  return { kind: 'settle-real-input-trace', ruleFingerprint: evolve.ruleFingerprint(baseline.SA),
    bench: { rounds: 3 }, records };
}

if (require.main === module) {
  const output = process.argv[2];
  assert.ok(output && path.isAbsolute(output), '请传入输出 JSON 的绝对路径');
  const trace = captureTrace();
  fs.writeFileSync(output, JSON.stringify(trace));
  console.log(JSON.stringify({ output, records: trace.records.length, rule: trace.ruleFingerprint }));
}
module.exports = { captureTrace };
