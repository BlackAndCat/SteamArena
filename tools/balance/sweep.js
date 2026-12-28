// 一键复测。node tools/balance/sweep.js <新目录> [每种构筑的种子数，默认 2] [上次目录]
// 成长路线复用前 1～4 个固定起档种子。增加样本数时只扩充固定对局，最多并行跑四条路线。
// 固定赛独立开局，即便真实路线卡住也能覆盖后面的关卡。进度和参考车结果分开保存。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads');
const { createHash } = require('node:crypto');
const { read, write, json, provenance } = require('./run');
const { stages, reference } = require('../fixed-balance');
const { laboratory } = require('./duel');
const { report, progression } = require('./sweep-metrics');
const { seeds } = require('./design');
const { advance } = require('../qualifier-fixture');

// 合成进度仅用于展开出战签位，不计入通关率、首胜或经济账本。所有存档均在独立运行时的内存中。
function fixtures() {
  const { SA } = laboratory(20261227), { S, V, Battle, Camp } = SA;
  const all = stages(SA), targets = [], cars = new Map();
  function players(n) {
    if (!cars.has(n)) cars.set(n, [0, 1].map(i => reference(SA, n, i)));
    return cars.get(n);
  }
  function add(id, mode, n, t) {
    assert(t.enemyVehicle && t.enemyName, id + ' 缺少对手');
    const stats = SA.StageCars.statMultipliers(t.statMultipliers);
    // 双 AI 入口不读取 hpMul，赛季耐久要与关卡耐久先合并一次。首领放在敌方，传正式关号。
    stats.hp *= t.hpMul || 1;
    const opts = { e: t.enemyVehicle, eStyle: t.style, eAim: t.aim, eBoss: !!t.boss, eTactic: t.tactic,
      eStatMultipliers: stats, mode: t.mode, stageKey: t.stageKey, honorExtra: t.honorExtra, honorId: t.honorId,
      terrain: t.terrain, bounds: t.bounds, course: t.course, openingAim: t.openingAim };
    const pair = players(n);
    // 同名动态签也可能换车。只配对车型、参考车和场地相同的签位，独立数值改动仍可比较。
    const signature = createHash('sha256').update(JSON.stringify([mode, t.enemyName, t.terrain, t.course, t.bounds,
      t.style, t.tactic, t.aim, t.openingAim, pair.map(p => p.arenaStyle),
      ...[t.enemyVehicle, ...pair].map(v => [v.hullId, SA.StageCars.cellsOf(v)])])).digest('hex');
    targets.push({ id, mode, name: t.enemyName, opts, pair, signature });
  }
  for (const { number, ci, si, st, chapter } of all) {
    add('#' + number, Camp.category(number), number, { ...st, mode: 'campaign', stageKey: ci + ',' + si,
      enemyVehicle: st.vehicle, enemyName: st.name, tactic: st.challenge?.tactic, bounds: st.bounds || chapter.bounds });
  }
  for (const line of SA.Side.lines()) for (const ep of line.episodes) {
    const after = all.find(x => x.ci + ',' + x.si === ep.open.after);
    add(ep.id, 'side', after.number + 1, SA.Side.battleOpts(SA.Side.find(ep.id)));
  }
  // 只截取内存运行时生成的战斗参数，取完所有签位后即丢弃这个运行时。
  let ticket;
  Battle.start = value => { ticket = value; };
  function take(entry) {
    assert(entry && !entry.lock, '签位未开放 ' + entry?.key);
    ticket = null;
    entry.start();
    assert(ticket, '缺少出战参数 ' + entry.key);
    return ticket;
  }
  advance(SA, 3);
  S.d.vehicle = V.clone(players(4)[0]);
  for (const [i, rule] of SA.RULES.league.qualifiers.entries()) {
    S.arenaEntries('qualifier');
    for (const draw of rule.pool) {
      S.d.camp.qualifiers.draws[i] = draw;
      add('q' + (i + 1) + '-' + draw, 'qualifier', 4, take(S.arenaEntries('qualifier')[0]));
    }
    S.settleBattle({ mode: ticket.mode, opts: ticket, win: true });
  }
  advance(SA, SA.RULES.league.camp.length);
  Object.assign(S.d.camp, { done: true, openThrough: all.length });
  for (const e of S.arenaEntries('elite').filter(e => e.honorExtra))
    add(e.key, 'honor', e.afterNumber + 1, take(e));
  // 三套对手轮转至第六季耐久封顶，再列两季以覆盖余下两套封顶对手。
  for (let season = 1; season <= 8; season++) {
    S.d.season = season;
    for (let i = 0; i < SA.OPPONENTS.length; i++) {
      S.d.round = i;
      add('tour-' + season + '-' + (i + 1), 'tour', all.length, take(S.arenaEntries('tour')[i]));
    }
  }
  // 浮动模式使用固定抽签种子和参考车，抽出的样本只代表这一签。
  S.d.vehicle = V.clone(players(all.length)[0]);
  for (const e of S.arenaEntries('commercial')) add(e.key, 'commercial', all.length, take(e));
  add('friendly', 'friendly', all.length, take(S.arenaEntries('friendly')[0]));
  // 三档各按对应的第一辆参考车报价，第二辆车复用同一张签做对照。
  for (const [i, n] of [7, 10, 14].entries()) {
    S.d.vehicle = V.clone(players(n)[0]);
    assert(players(n).every(v => V.stats(v).rating <= SA.Street.cap(i)));
    add('street-' + i, 'street', n, take(S.arenaEntries('street')[i]));
  }
  assert.equal(new Set(targets.map(t => t.id)).size, targets.length, '出战编号重复');
  assert.equal(targets.filter(t => t.mode === 'honor').length, SA.RULES.league.honorExtras.length);
  return targets;
}

// 同一编号的两辆参考车共用种子，便于对照。保留每局原始原因，观察上限未决单列。
function simulate({ targets, list }) {
  const { SA } = laboratory(), rows = [];
  for (const { id, mode, name, opts, pair, signature } of targets) {
    for (const [variant, p] of pair.entries()) for (const seed of list) {
      const r = SA.Battle.simulate({ ...opts, p, pStyle: p.arenaStyle, pAim: 0.8, seed });
      const winner = r.state ? r.winner : 'open';
      const why = winner === 'open' ? 'observation' : r.timeout ? 'timeout' : r.reason;
      rows.push({ id, mode, name, variant, seed, signature, boss: opts.eBoss, winner, seconds: r.t,
        timeout: !!r.timeout, why, damage: [r.pDealt, r.eDealt], events: r.events });
    }
  }
  return rows;
}

function worker(data) {
  return new Promise((resolve, reject) => {
    const w = new Worker(__filename, { workerData: data });
    let result;
    w.once('message', value => { result = value; });
    w.once('error', reject);
    w.once('exit', code => code || !result ? reject(Error('快测进程异常退出 ' + code)) : resolve(result));
  });
}

async function run(dir, samples = 2, prior) {
  assert(dir && Number.isInteger(samples) && samples > 0, '请指定新目录和每种构筑的正整数样本数');
  const before = prior ? read(prior, 'sweep') : null;
  const previous = prior ? JSON.parse(fs.readFileSync(path.join(prior, 'report.json'), 'utf8')) : null;
  if (prior) assert.equal(previous.fingerprint, before.meta.fingerprint, '旧报告与原始对局版本不符');
  const source = () => provenance(['tools/qualifier-fixture.js', 'tools/balance/sweep-metrics.js',
    'tools/balance/sweep.js', 'tools/balance/campaign-route.js']);
  const start = Date.now(), meta = source(), targets = fixtures(), list = seeds(0, samples);
  fs.mkdirSync(dir, { recursive: true });
  for (const name of ['report.json', 'sweep.json.gz', 'campaign.json.gz'])
    assert(!fs.existsSync(path.join(dir, name)), '目标批次已有数据，请使用新目录');
  // 真实路线与固定对局并行。每个进程独占一份游戏状态，写盘前恢复签位顺序。
  const routeSeeds = Array.from({ length: Math.min(samples, 4) }, (_, i) => 20261227 + i);
  const count = Math.min(6, Math.max(1, os.availableParallelism() - routeSeeds.length));
  const jobs = Array.from({ length: count }, (_, i) => worker({ list, targets: targets.filter((_, j) => j % count === i) }));
  const [routes, ...parts] = await Promise.all([Promise.all(routeSeeds.map(seed => worker({ seed }))), ...jobs]);
  assert.equal(source().fingerprint, meta.fingerprint, '跑批期间源码变化，请重新采集');
  const order = new Map(targets.map((t, i) => [t.id, i]));
  const rows = parts.flat().sort((a, b) => order.get(a.id) - order.get(b.id));
  assert.equal(rows.length, targets.length * 2 * samples);
  const stats = report(rows, before?.rows);
  const progress = progression(routes, previous?.progress.runs);
  const elapsed = (Date.now() - start) / 1000;
  write(dir, 'sweep', { meta, list, targets, rows });
  write(dir, 'campaign', { meta, routes });
  json(dir, 'report', { revision: meta.revision, fingerprint: meta.fingerprint, previous: before?.meta.fingerprint,
    elapsed, samples, progress, ...stats });
  console.log('配置', targets.length, '固定对局', rows.length, '用时', elapsed, '秒', '成长路线通过',
    progress.completed + '/' + routes.length, '报告', path.join(dir, 'report.json'));
  for (const r of progress.runs) console.log('种子', r.seed, r.attempts, '场', r.crowns, '冠', '阻塞', r.blocked, r.error || '');
  for (const s of progress.stages.filter(s => s.attempts > s.reached || s.passed < s.reached || s.extraAttempts))
    console.log(s.id, '首胜', s.firstWins + '/' + (s.reached - s.firstOpen), '总尝试', s.attempts, '未决', s.open, '其中裁决胜', s.adjudicatedWins,
      '同起档种子尝试次数变化', s.extraAttempts);
  for (const s of stats.stages.filter(s => s.boss && s.mode === 'camp' || s.open || s.deltaWin || s.deltaSeconds))
    console.log(s.id, s.name, '胜负平未决', s.wins, s.losses, s.draws, s.open, '中位秒数', s.p50?.toFixed(1),
      '配对局数', s.comparable, '胜率变化', s.deltaWin, '均时变化', s.deltaSeconds?.toFixed(1) ?? null);
  return { progress, ...stats };
}

if (!isMainThread) {
  parentPort.postMessage(workerData.seed != null ? require('./campaign-route').campaign(workerData.seed) : simulate(workerData));
} else if (require.main === module) {
  const [dir, n, prior] = process.argv.slice(2);
  run(dir, n === undefined ? 2 : Number(n), prior).catch(error => { console.error(error); process.exitCode = 1; });
}
module.exports = { fixtures, simulate, run };
