'use strict';

/**
 * 离线战斗统计。每个指标先选定有效分母，再依次对关卡、关卡内的
 * 路线与策略组合、组合内样本等权；次数字段始终保留实际样本数。
 * 所有时间均为有效模拟秒，只有 idle 输入使用 60 Hz 的 tick。
 */
const natural = row => ['p', 'e', 'draw'].includes(row.winner);
const seconds = row => finite(row.seconds) && row.seconds >= 0;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const valueKnown = value => finite(value) && value >= 0;
const groupKey = row => JSON.stringify([row.route, row.policy]);

/** 将有效样本展开为等权叶节点，不修改传入数组和行对象。 */
function weighted(rows) {
  const stages = new Map();
  for (const row of rows) {
    const stage = String(row.stage);
    if (!stages.has(stage)) stages.set(stage, new Map());
    const groups = stages.get(stage), key = groupKey(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const result = [];
  for (const groups of stages.values()) {
    for (const group of groups.values()) {
      const weight = 1 / stages.size / groups.size / group.length;
      for (const row of group) result.push({ row, weight });
    }
  }
  return result;
}

/** 空分母返回 null；不把缺测当成零，也不向输出传递 NaN。 */
function average(rows, get) {
  const selected = rows.filter(row => finite(get(row)));
  if (!selected.length) return null;
  return weighted(selected).reduce((sum, item) => sum + get(item.row) * item.weight, 0);
}

function rate(rows, test) {
  const value = average(rows, row => test(row) ? 1 : 0);
  return value === null ? null : Math.max(0, Math.min(1, value));
}

/** 加权经验分布的逆分布函数；不平均各组的百分位。 */
function quantile(items, get, q) {
  if (!items.length) return null;
  const ordered = items.map(item => ({ value: get(item.row), weight: item.weight }))
    .sort((a, b) => a.value - b.value);
  let total = 0;
  for (const item of ordered) {
    total += item.weight;
    if (total + 1e-12 >= q) return item.value;
  }
  return ordered[ordered.length - 1].value;
}

/** 单个时间字段的样本数、等权均值和分布。 */
function distribution(rows, get) {
  const selected = rows.filter(row => valueKnown(get(row)));
  const items = weighted(selected);
  return {
    n: selected.length,
    mean: average(selected, get),
    p10: quantile(items, get, 0.1),
    p50: quantile(items, get, 0.5),
    p90: quantile(items, get, 0.9),
    p95: quantile(items, get, 0.95),
    max: selected.length ? Math.max(...selected.map(get)) : null
  };
}

/** 合并交叠区间，避免失能与无效等待重复计秒。 */
function unionSeconds(intervals) {
  const ordered = intervals.slice().sort((a, b) => a[0] - b[0]);
  let total = 0, start = null, end = null;
  for (const interval of ordered) {
    if (start === null) [start, end] = interval;
    else if (interval[0] <= end) end = Math.max(end, interval[1]);
    else { total += end - start; [start, end] = interval; }
  }
  return total + (start === null ? 0 : end - start);
}

/** 仅纳入裁剪后连续至少五秒的无效等待；原始战斗时长完全保留。 */
function waits(row) {
  if (!seconds(row)) return null;
  const intervals = [], reasons = new Map();
  for (const entry of row.idle || []) {
    if (!Array.isArray(entry) || !valueKnown(entry[0]) || !valueKnown(entry[1])) continue;
    const start = Math.min(row.seconds, entry[0] / 60);
    const end = Math.min(row.seconds, entry[1] / 60);
    if (end - start < 5) continue;
    intervals.push([start, end]);
    const reason = String(entry[2] == null ? 'unknown' : entry[2]);
    if (!reasons.has(reason)) reasons.set(reason, []);
    reasons.get(reason).push([start, end]);
  }
  const disabled = natural(row) && valueKnown(row.disabled)
    ? [[Math.max(0, row.seconds - row.disabled), row.seconds]] : [];
  return { idle: unionSeconds(intervals), combined: unionSeconds(intervals.concat(disabled)), reasons };
}

/** 根据首次造成伤害时点统计先手与遭先手后的有效反击，不能推断后续射击轮次。 */
function combat(rows, side) {
  const other = side === 'p' ? 'e' : 'p';
  const get = (row, field, who = side) => row.stats && row.stats[who] ? row.stats[who][field] : null;
  const result = {};
  for (const field of ['arc', 'ready', 'shot', 'damage', 'contact', 'critical', 'lastAction', 'lastThreat']) {
    result[field] = distribution(rows, row => get(row, field));
  }
  result.open = average(rows, row => {
    const value = get(row, 'open');
    return finite(value) && value >= 0 && value <= 1 ? value : null;
  });
  const tipped = rows.filter(row => typeof get(row, 'tipped') === 'boolean');
  result.tipped = rate(tipped, row => get(row, 'tipped'));
  result.tippedN = tipped.filter(row => get(row, 'tipped')).length;
  const damaged = rows.filter(row => valueKnown(get(row, 'damage')) || valueKnown(get(row, 'damage', other)));
  result.firstDamage = rate(damaged, row => valueKnown(get(row, 'damage')) &&
    (!valueKnown(get(row, 'damage', other)) || get(row, 'damage') < get(row, 'damage', other)));
  const opportunities = rows.filter(row => valueKnown(get(row, 'damage', other)) &&
    (!valueKnown(get(row, 'damage')) || get(row, 'damage', other) < get(row, 'damage')));
  result.counterattack = {
    opportunities: opportunities.length,
    n: opportunities.filter(row => valueKnown(get(row, 'damage'))).length,
    rate: rate(opportunities, row => valueKnown(get(row, 'damage'))),
    delay: distribution(opportunities, row => valueKnown(get(row, 'damage'))
      ? get(row, 'damage') - get(row, 'damage', other) : null)
  };
  return result;
}

/** 汇总自然结局、异常结局、等待、失能与双方可观测战斗行为。 */
function summary(rows) {
  const ended = rows.filter(natural), timed = ended.filter(seconds);
  const duration = distribution(timed, row => row.seconds);
  const result = { n: rows.length, ended: ended.length, ...duration };
  result.n = rows.length;
  result.timed = timed.length;
  result.short = rate(timed, row => row.seconds <= 10);
  result.shortAll = rate(rows, row => natural(row) && seconds(row) && row.seconds <= 10);
  result.win = rate(ended, row => row.winner === 'p');
  result.loss = rate(ended, row => row.winner === 'e');
  result.draw = rate(ended, row => row.winner === 'draw');
  for (const [field, winner] of [['win', 'p'], ['loss', 'e'], ['draw', 'draw']]) {
    result[field + 'All'] = rate(rows, row => row.winner === winner);
  }
  result.over60 = rate(timed, row => row.seconds > 60);
  result.over120 = rate(timed, row => row.seconds > 120);
  result.timeout = rate(rows, row => row.timeout === true);
  result.unresolved = rate(rows, row => !natural(row));
  result.outcome = {};
  for (const winner of ['p', 'e', 'draw']) {
    const own = ended.filter(row => row.winner === winner);
    result.outcome[winner] = {
      ...distribution(own, row => row.seconds),
      n: own.length,
      timed: own.filter(seconds).length,
      short: rate(timed, row => row.winner === winner && row.seconds <= 10),
      shortAll: rate(rows, row => row.winner === winner && seconds(row) && row.seconds <= 10)
    };
  }
  result.abnormal = {};
  for (const winner of ['open', 'retreat', 'restart', 'disconnect']) {
    const own = rows.filter(row => row.winner === winner);
    result.abnormal[winner] = {
      ...distribution(own, row => row.seconds), n: own.length, timed: own.filter(seconds).length,
      rate: rate(rows, row => row.winner === winner)
    };
  }
  result.disabled = {
    ...distribution(ended, row => row.disabled),
    unknown: ended.filter(row => !valueKnown(row.disabled)).length,
    unknownRate: rate(ended, row => !valueKnown(row.disabled))
  };
  result.effectiveSeconds = {
    natural: duration.mean,
    includingRetreat: average(rows.filter(row => natural(row) || row.winner === 'retreat'), row => seconds(row) ? row.seconds : null),
    allObserved: average(rows, row => seconds(row) ? row.seconds : null)
  };
  const observed = rows.filter(seconds), cache = new Map(observed.map(row => [row, waits(row)]));
  const reasonNames = new Set();
  for (const value of cache.values()) for (const reason of value.reasons.keys()) reasonNames.add(reason);
  result.wait = {
    idleMean: average(observed, row => cache.get(row).idle),
    combinedMean: average(observed, row => cache.get(row).combined),
    idleTotal: observed.reduce((sum, row) => sum + cache.get(row).idle, 0),
    combinedTotal: observed.reduce((sum, row) => sum + cache.get(row).combined, 0),
    byReason: Object.fromEntries([...reasonNames].sort().map(reason => [reason,
      average(observed, row => unionSeconds(cache.get(row).reasons.get(reason) || []))]))
  };
  result.combat = { p: combat(rows, 'p'), e: combat(rows, 'e') };
  return result;
}

/** 每张子表独立重建等权层级，某关加跑不会改变其他关的权重。 */
function tables(rows) {
  const result = { all: summary(rows) };
  for (const [name, get] of [
    ['stage', row => String(row.stage)], ['route', row => String(row.route)],
    ['policy', row => String(row.policy)], ['group', row => `${row.stage}/${row.route}/${row.policy}`]
  ]) {
    const groups = new Map();
    for (const row of rows) {
      const key = get(row);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    result[name] = Object.fromEntries([...groups].map(([key, group]) => [key, summary(group)]));
  }
  return result;
}

/** 预聚合每个种子在每个组的充分统计量，重采样时不再扫描原始对局。 */
function prepared(rows, seedIndex) {
  const stages = new Map();
  for (const row of rows) {
    const stage = String(row.stage), key = groupKey(row);
    if (!stages.has(stage)) stages.set(stage, new Map());
    const groups = stages.get(stage);
    if (!groups.has(key)) groups.set(key, new Map());
    const seeds = groups.get(key), index = seedIndex.get(JSON.stringify(row.seed));
    if (!seeds.has(index)) seeds.set(index, [0, 0, 0, 0, 0, 0]);
    const item = seeds.get(index);
    item[5]++;
    if (natural(row)) {
      item[0]++;
      item[1] += row.winner === 'p' ? 1 : 0;
      if (seconds(row)) { item[2]++; item[3] += row.seconds; item[4] += row.seconds <= 10 ? 1 : 0; }
    }
  }
  return [...stages.values()].map(groups => [...groups.values()].map(seeds => [...seeds]));
}

// 规则完赛和全部开局并列，退出或未决不能从首战胜率的分母消失。
const metrics = ['mean', 'win', 'short', 'winAll', 'shortAll'];
function evaluate(stages, multiplicities) {
  const total = metrics.map(() => 0), stageCounts = total.slice();
  for (const groups of stages) {
    const stageTotal = metrics.map(() => 0), groupCounts = stageTotal.slice();
    for (const seeds of groups) {
      const sums = [0, 0, 0, 0, 0, 0];
      for (const [index, values] of seeds) {
        const mult = multiplicities[index];
        for (let k = 0; k < sums.length; k++) sums[k] += mult * values[k];
      }
      const denominators = [sums[2], sums[0], sums[2], sums[5], sums[5]];
      const numerators = [sums[3], sums[1], sums[4], sums[1], sums[4]];
      for (let k = 0; k < metrics.length; k++) if (denominators[k]) {
        stageTotal[k] += numerators[k] / denominators[k]; groupCounts[k]++;
      }
    }
    for (let k = 0; k < metrics.length; k++) if (groupCounts[k]) {
      total[k] += stageTotal[k] / groupCounts[k]; stageCounts[k]++;
    }
  }
  return total.map((value, k) => stageCounts[k] ? value / stageCounts[k] : null);
}

/**
 * 严格配对的 b-a 差值及种子簇百分位自助区间。每次抽中的种子应用于
 * 全部关卡、路线、策略和两版；局部固定伪随机源不调用 Math.random。
 * 缺配或重复配对键拒绝计算，避免悄悄把失配样本删掉后报喜。
 */
function paired(a, b, iterations = 10000) {
  if (!Number.isInteger(iterations) || iterations < 1) throw new RangeError('重采样次数必须是正整数');
  const key = row => JSON.stringify([String(row.stage), row.route, row.policy, row.seed]);
  const index = rows => {
    const map = new Map();
    for (const row of rows) {
      if (map.has(key(row))) throw new Error('存在重复配对键');
      map.set(key(row), row);
    }
    return map;
  };
  const left = index(a), right = index(b);
  if (left.size !== right.size || [...left.keys()].some(id => !right.has(id))) throw new Error('两版关卡、路线、策略、种子未完全匹配');
  const seeds = [...new Set(a.map(row => JSON.stringify(row.seed)))].sort();
  const seedIndex = new Map(seeds.map((seed, i) => [seed, i]));
  const aa = prepared(a, seedIndex), bb = prepared(b, seedIndex);
  const counts = new Uint32Array(seeds.length).fill(1);
  const originalA = evaluate(aa, counts), originalB = evaluate(bb, counts);
  const samples = metrics.map(() => []);
  let randomState = 0x4051b3c;
  const randomIndex = () => {
    randomState ^= randomState << 13; randomState ^= randomState >>> 17; randomState ^= randomState << 5;
    return Math.floor((randomState >>> 0) / 4294967296 * seeds.length);
  };
  if (seeds.length) for (let run = 0; run < iterations; run++) {
    counts.fill(0);
    for (let i = 0; i < seeds.length; i++) counts[randomIndex()]++;
    const av = evaluate(aa, counts), bv = evaluate(bb, counts);
    for (let k = 0; k < metrics.length; k++) if (av[k] !== null && bv[k] !== null) samples[k].push(bv[k] - av[k]);
  }
  return Object.fromEntries(metrics.map((name, k) => {
    const values = samples[k].sort((x, y) => x - y);
    const percentile = q => values.length ? values[Math.max(0, Math.ceil(values.length * q) - 1)] : null;
    return [name, {
      delta: originalA[k] === null || originalB[k] === null ? null : originalB[k] - originalA[k],
      lo: percentile(0.025), hi: percentile(0.975)
    }];
  }));
}

exports.summary = summary;
exports.tables = tables;
exports.paired = paired;
