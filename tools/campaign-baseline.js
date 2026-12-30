// 复用数值页的固定车、瞄准精度和换边方法。保留完整输入键与全部战报，不能过滤新字段。
// 在同一 Node 版本下，修改前执行 --write <仓外文件>，修改后执行 --compare <同一文件>。
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const fixed = require('./fixed-balance');
const { loadGame } = require('./game-runtime');

function collect() {
  const { SA } = loadGame();
  const rows = [];
  for (const stage of fixed.stages(SA)) {
    for (const variant of [0, 1]) {
      const vehicle = fixed.reference(SA, stage.number, variant);
      for (let round = 0; round < 2; round++) {
        const row = fixed.campaignTrial(SA, { stage, vehicle, variant, aim: 0.8, round });
        const { winner, t } = row.result;
        assert(['p', 'e', 'draw'].includes(winner) && t > 0, '战斗未正常结束，关号 ' + stage.number);
        rows.push(row);
      }
    }
  }
  assert.equal(rows.length, 136, '应为 34 关，每关两种构筑分别换边');
  return rows;
}

// 在序列化前拒绝 NaN 和无穷大，防止它们被 JSON 隐式改为 null 而掩盖数值故障。
function finite(key, value) {
  if (typeof value === 'number') assert(Number.isFinite(value), '非有限数值 ' + key);
  return value;
}

// 单局对照保留嵌套字段的差异定位。读回 JSON 后再比较，避免错误地比较跨上下文原型。
function compare(expected, actual) {
  assert.equal(actual.length, expected.length, '对局数量不一致');
  for (const [index, row] of actual.entries()) {
    try {
      assert.deepEqual(row, expected[index]);
    } catch (error) {
      const { number, variant, mirror, seed } = row;
      console.error({ number, variant, mirror, seed });
      throw error;
    }
  }
}

const [action, file, ...rest] = process.argv.slice(2);
if (action && (!['--write', '--compare'].includes(action) || !file || rest.length)) {
  throw new Error('用法：node tools/campaign-baseline.js [--write 文件 | --compare 文件]');
}
const expected = action === '--compare' ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
const rows = collect();
const reports = JSON.stringify(rows, finite);
if (action === '--write') fs.writeFileSync(file, reports, { flag: 'wx' });
if (action === '--compare') compare(expected, JSON.parse(reports));
console.log(JSON.stringify({
  games: rows.length,
  wins: rows.filter(row => row.result.winner === (row.mirror ? 'e' : 'p')).length,
  seconds: rows.reduce((sum, row) => sum + row.result.t, 0),
  compared: action === '--compare',
}));
