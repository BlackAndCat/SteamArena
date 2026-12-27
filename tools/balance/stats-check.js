'use strict';

/** 零依赖统计回归：只使用合成开发数据，不启动游戏或消耗战斗随机数。 */
const assert = require('node:assert/strict');
const { summary, tables, paired } = require('./stats');
let checks = 0;
function test(name, fn) {
  fn(); checks++;
  console.log('通过：' + name);
}
function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);
}
function row(seed, seconds, winner = 'p', extra = {}) {
  return {
    id: String(seed), stage: 7, route: 'minimal', policy: 'direct', seed,
    seconds, winner, timeout: false, why: null, disabled: null, idle: [],
    stats: { p: {}, e: {} }, ...extra
  };
}
/** 递归检查输出里不存在非有限数，不能用 JSON 序列化偷偷掩盖 NaN。 */
function noNonFinite(value) {
  if (typeof value === 'number') assert.ok(Number.isFinite(value));
  else if (value && typeof value === 'object') Object.values(value).forEach(noNonFinite);
}

test('空样本与缺测返回空值', () => {
  const result = summary([]);
  assert.equal(result.n, 0);
  assert.equal(result.mean, null);
  assert.equal(result.win, null);
  assert.equal(result.disabled.p90, null);
  assert.equal(summary([row(1, null)]).mean, null);
  assert.equal(summary([row(1, null)]).combat.p.arc.mean, null);
  noNonFinite(result);
  noNonFinite(paired([], [], 10));
});

test('关卡、路线策略组等权及原始分布百分位', () => {
  const rows = Array.from({ length: 9 }, (_, i) => row(i, 10));
  rows.push(row(10, 20, 'e', { route: 'upgrade' }));
  rows.push(row(11, 80, 'draw', { stage: 8 }));
  const result = summary(rows);
  close(result.mean, 47.5);
  close(result.win, 0.25);
  close(result.loss, 0.25);
  close(result.draw, 0.5);
  assert.equal(result.p10, 10);
  assert.equal(result.p50, 20);
  assert.equal(result.p90, 80);
  close(result.short, 0.25);
  close(result.over60, 0.5);
  assert.equal(result.n, 11);
  const repeated = rows.concat(rows.slice(0, 9));
  close(summary(repeated).mean, result.mean);
  close(summary(repeated).p50, result.p50);
});

test('自然结局、规则超时、异常结局与速决双分母', () => {
  const rows = [row(1, 10), row(2, 8, 'e'), row(3, 10, 'draw'),
    row(4, 150, 'e', { timeout: true }), row(5, 3, 'retreat'),
    row(6, 2, 'restart'), row(7, 240, 'open'), row(8, 1, 'disconnect')];
  const result = summary(rows);
  assert.equal(result.ended, 4);
  close(result.mean, 44.5);
  close(result.short, 0.75);
  close(result.shortAll, 3 / 8);
  close(result.win, 1 / 4);
  close(result.winAll, 1 / 8);
  close(result.timeout, 1 / 8);
  close(result.unresolved, 1 / 2);
  close(result.outcome.p.short, 1 / 4);
  close(result.outcome.p.shortAll, 1 / 8);
  close(result.outcome.e.mean, 79);
  close(result.effectiveSeconds.includingRetreat, 181 / 5);
  assert.equal(result.abnormal.retreat.n, 1);
  assert.equal(result.outcome.draw.n, 1);
  noNonFinite(result);
});

test('条件分母仍独立保持关卡等权', () => {
  const rows = [row(1, 10), row(2, 5, 'retreat'), row(3, 90, 'e', { stage: 8 })];
  close(summary(rows).mean, 50);
  close(summary(rows).win, 0.5);
  close(summary(rows).shortAll, 0.25);
});

test('失能未知、五秒等待过滤、重叠区间与失能去重', () => {
  const rows = [row(1, 20, 'e', { disabled: 8,
    idle: [[0, 600, '遮挡'], [300, 900, '接敌'], [900, 1140, '过短']] })];
  const result = summary(rows);
  assert.equal(result.disabled.n, 1);
  assert.equal(result.disabled.unknown, 0);
  assert.equal(result.disabled.p90, 8);
  assert.equal(result.wait.idleMean, 15);
  assert.equal(result.wait.combinedMean, 20);
  assert.equal(result.wait.byReason['遮挡'], 10);
  assert.equal(result.wait.byReason['接敌'], 10);
  assert.equal(result.wait.byReason['过短'], undefined);
  const unknown = summary([row(1, 20), row(2, 30, 'e', { disabled: 0 })]);
  assert.equal(unknown.disabled.unknown, 1);
  close(unknown.disabled.unknownRate, 0.5);
  assert.equal(unknown.disabled.mean, 0);
});

test('首击、零秒事件、反击机会、射界占比与倾覆', () => {
  const rows = [row(1, 20, 'e', { stats: {
    p: { arc: 0, shot: 1, damage: 5, open: 0.5, tipped: true, critical: 10 },
    e: { arc: 2, shot: 2, damage: 3, open: 1, tipped: false }
  } }), row(2, 20, 'e', { stats: {
    p: { arc: null, shot: null, damage: null, open: 0, tipped: false },
    e: { damage: 2, tipped: false }
  } })];
  const result = summary(rows).combat;
  assert.equal(result.p.arc.mean, 0);
  close(result.p.open, 0.25);
  close(result.p.tipped, 0.5);
  assert.equal(result.p.tippedN, 1);
  assert.equal(result.p.firstDamage, 0);
  assert.equal(result.e.firstDamage, 1);
  assert.equal(result.p.counterattack.opportunities, 2);
  assert.equal(result.p.counterattack.n, 1);
  close(result.p.counterattack.rate, 0.5);
  assert.equal(result.p.counterattack.delay.mean, 2);
  assert.equal(result.e.counterattack.rate, null);
});

test('分表和输入保持不变', () => {
  const rows = [row(1, 10), row(2, 30, 'e', { stage: 8, policy: 'aim' })];
  const before = JSON.stringify(rows), result = tables(rows);
  assert.equal(result.all.n, 2);
  assert.equal(result.stage['7'].mean, 10);
  assert.equal(result.route.minimal.mean, 20);
  assert.equal(result.policy.aim.mean, 30);
  assert.equal(result.group['7/minimal/direct'].mean, 10);
  assert.equal(JSON.stringify(rows), before);
});

test('配对严格拒绝缺配、重复键及非法次数', () => {
  assert.throws(() => paired([row(1, 10)], [row(2, 10)], 10), /未完全匹配/);
  assert.throws(() => paired([row(1, 10), row(1, 11)], [], 10), /重复/);
  assert.throws(() => paired([], [], 0), /正整数/);
});

test('配对胜率和速决率分别保留规则完赛与全部开局分母', () => {
  const a = [row(1, 8), row(2, 22, 'e')];
  const b = [row(1, 8), row(2, 240, 'open')];
  const result = paired(a, b, 200);
  close(result.win.delta, 0.5);
  close(result.winAll.delta, 0);
  close(result.short.delta, 0.5);
  close(result.shortAll.delta, 0);
  close(result.winAll.lo, 0);
  close(result.winAll.hi, 0);
  const open = paired(a, b.map(r => ({ ...r, winner: 'open' })), 50);
  assert.equal(open.win.delta, null);
  close(open.winAll.delta, -0.5);
});

test('配对 b-a、固定种子复现且不触碰全局随机数', () => {
  const a = [row(1, 10), row(2, 20, 'e'), row(3, 30, 'draw')];
  const b = a.map(item => ({ ...item, seconds: item.seconds + 2 }));
  const saved = Math.random;
  Math.random = () => { throw new Error('不得消耗战斗随机数'); };
  try {
    const result = paired(a, b, 1000);
    close(result.mean.delta, 2);
    close(result.mean.lo, 2);
    close(result.mean.hi, 2);
    close(result.win.delta, 0);
    close(result.short.delta, -1 / 3);
    assert.deepEqual(result, paired(a, b, 1000));
    noNonFinite(result);
  } finally { Math.random = saved; }
});

test('同种子跨关卡整簇抽样，保留相关性并与主汇总等权一致', () => {
  const a = [row(1, 10), row(2, 20), row(1, 50, 'e', { stage: 8 }),
    row(2, 60, 'e', { stage: 8 }), row(3, 20, 'e', { stage: 8, route: 'upgrade' })];
  const b = a.map(item => ({ ...item, seconds: item.seconds + (item.stage === 7 ? 10 : -10) }));
  const result = paired(a, b, 1000);
  close(result.mean.delta, summary(b).mean - summary(a).mean);
  const balancedA = a.slice(0, 4), balancedB = b.slice(0, 4);
  const clustered = paired(balancedA, balancedB, 1000);
  close(clustered.mean.lo, 0);
  close(clustered.mean.hi, 0);
});

console.log(`统计检查全部通过（${checks} 项）`);
