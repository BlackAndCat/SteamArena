'use strict';
const assert = require('node:assert/strict');

/** 汇总固定输入的离线对局。未决局保留在总样本中，不参与正常结局的胜率与时长。 */
function report(rows, previousRows = null) {
  const ended = row => row.winner !== 'open';
  const key = row => JSON.stringify([row.id, row.variant, row.seed, row.signature]);
  function index(input) {
    assert(Array.isArray(input), '对局必须为数组');
    const result = new Map();
    for (const row of input) {
      assert(typeof row.id === 'string' && row.id.length, '缺少关卡编号');
      assert([0, 1].includes(row.variant), '构筑编号须为 0 或 1');
      assert(Number.isInteger(row.seed) && row.seed >= 0, '种子须为非负整数');
      assert(['p', 'e', 'draw', 'open'].includes(row.winner), '结局无效');
      assert(Number.isFinite(row.seconds) && row.seconds > 0, '时长须为正数');
      assert(typeof row.timeout === 'boolean' && typeof row.boss === 'boolean', '标志须为布尔值');
      assert(['mode', 'name', 'why'].every(k => typeof row[k] === 'string'), '缺少赛制、名称或原因');
      assert(!result.has(key(row)), '重复对局 ' + key(row));
      result.set(key(row), row);
    }
    return result;
  }
  index(rows);
  const previous = previousRows === null ? null : index(previousRows);
  const average = values => values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
  const rate = (input, test) => average(input.map(row => Number(test(row))));
  function duration(input) {
    const values = input.map(row => row.seconds).sort((a, b) => a - b);
    const percentile = q => values.length ? values[Math.ceil(values.length * q) - 1] : null;
    return { mean: average(values), p10: percentile(0.1), p50: percentile(0.5), p90: percentile(0.9),
      p95: percentile(0.95), max: values.at(-1) ?? null };
  }
  function summarize(input, variant) {
    const first = input[0], natural = input.filter(ended);
    const stats = { id: first.id, mode: first.mode, name: first.name, boss: first.boss, variant,
      n: input.length, wins: 0, losses: 0, draws: 0, open: input.length - natural.length,
      win: rate(natural, row => row.winner === 'p'), ...duration(natural),
      winAll: rate(input, row => row.winner === 'p'), unresolved: rate(input, row => !ended(row)),
      shortAll: rate(input, row => ended(row) && row.seconds <= 10),
      short: rate(natural, row => row.seconds <= 10), over60: rate(natural, row => row.seconds > 60),
      over120: rate(natural, row => row.seconds > 120),
      timeout: rate(input, row => row.timeout), outcome: {}, reasons: {} };
    for (const [field, winner] of [['wins', 'p'], ['losses', 'e'], ['draws', 'draw']]) {
      const own = natural.filter(row => row.winner === winner);
      stats[field] = own.length;
      stats.outcome[winner] = { n: own.length, ...duration(own) };
    }
    for (const row of input) stats.reasons[row.why] = (stats.reasons[row.why] || 0) + 1;
    // 两版都已有正常结局时才计算差值，避免未决样本被默认为失败或零秒。
    const pairs = previous ? input.flatMap(row => previous.has(key(row)) ? [[row, previous.get(key(row))]] : []) : [];
    const comparable = pairs.filter(([a, b]) => ended(a) && ended(b));
    stats.matched = previous ? pairs.length : null;
    stats.comparable = previous ? comparable.length : null;
    stats.deltaWin = average(comparable.map(([a, b]) => Number(a.winner === 'p') - Number(b.winner === 'p')));
    stats.deltaSeconds = average(comparable.map(([a, b]) => a.seconds - b.seconds));
    return stats;
  }
  function group(byVariant) {
    const groups = new Map();
    for (const row of rows) {
      const id = JSON.stringify(byVariant ? [row.id, row.variant] : [row.id]);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(row);
    }
    return [...groups.values()].map(input => summarize(input, byVariant ? input[0].variant : null));
  }
  const stages = group(false);
  // 各赛制内按签位单列异常，避免高频赛制淹没主线。小样本只提示复查，不自动改动倍率。
  const ids = check => stages.filter(check).map(s => s.id);
  const flags = { winless: ids(s => !s.wins && s.losses), quick: ids(s => s.shortAll >= 0.5),
    timed: ids(s => s.timeout >= 0.5), open: ids(s => s.open), unpaired: ids(s => previous && s.matched < s.n) };
  return { stages, groups: group(true), flags };
}

// 一条成长路线每关只有一次首战。合并重试时保留普通车和改装车各自的胜因。
function progressOf(route) {
  const stages = new Map();
  for (const step of route.steps) {
    const id = step.stage === 'qualifier' ? step.id.split('-retry')[0] : '#' + step.stage;
    const save = route.saves[step.id];
    if (!stages.has(id)) stages.set(id, { id, name: step.name, first: step.winner, attempts: 0, open: 0,
      passed: false, cash: save.before.money, points: save.before.points, equipment: [] });
    const stage = stages.get(id);
    stage.attempts++;
    if (step.winner === 'open') stage.open++;
    if (step.winner === 'p') { stage.passed = true; stage.reason = step.why; }
    if (!stage.equipment.includes(save.car.rating)) stage.equipment.push(save.car.rating);
  }
  return { seed: route.seed, crowns: route.crowns, blocked: route.blocked, error: route.error,
    attempts: route.steps.length, stages: [...stages.values()], steps: route.steps };
}

// 进度比较按同一起档种子配对。中途卡住时后面的关卡只计未到达，不记为首战失败。
function progression(routes, previous = []) {
  const runs = routes.map(progressOf), prior = new Map(previous.map(r => [r.seed, r]));
  const stages = new Map();
  for (const run of runs) for (const s of run.stages) {
    if (!stages.has(s.id)) stages.set(s.id, { id: s.id, reached: 0, firstWins: 0, passed: 0, attempts: 0,
      adjudicatedWins: 0, open: 0, firstOpen: 0, matched: 0, extraAttempts: 0, lostFirstWins: 0 });
    const row = stages.get(s.id);
    row.reached++;
    row.firstWins += Number(s.first === 'p');
    row.firstOpen += Number(s.first === 'open');
    row.open += s.open;
    row.passed += Number(s.passed);
    row.attempts += s.attempts;
    row.adjudicatedWins += Number(s.reason === 'timeout');
    const old = prior.get(run.seed)?.stages.find(x => x.id === s.id);
    if (old) {
      row.matched++;
      row.extraAttempts += s.attempts - old.attempts;
      if (old.first !== 'open' && s.first !== 'open') row.lostFirstWins += Number(old.first === 'p') - Number(s.first === 'p');
    }
  }
  for (const s of stages.values()) {
    s.firstWinRate = s.reached > s.firstOpen ? s.firstWins / (s.reached - s.firstOpen) : null;
    s.notReached = runs.length - s.reached;
    if (!s.matched) s.extraAttempts = s.lostFirstWins = null;
  }
  return { runs, stages: [...stages.values()], completed: runs.filter(r => !r.blocked).length,
    newBlocks: runs.filter(r => r.blocked && prior.has(r.seed) && prior.get(r.seed).blocked !== r.blocked)
      .map(r => ({ seed: r.seed, blocked: r.blocked })) };
}
module.exports = { report, progression };
