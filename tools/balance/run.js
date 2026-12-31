// 使用示例（输出留在本机，目录按批次隔离）：
// node tools/balance/run.js collect tools/out/balance
// node tools/balance/run.js screen tools/out/balance
// node tools/balance/run.js holdout tools/out/balance 1.01
// node tools/balance/run.js extend tools/out/balance 1.01
// node tools/balance/run.js replay tools/out/balance screen-base normal-7-direct-4182910386
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { laboratory, copy, POLICY } = require('./duel');
const { journey, routes, vehicle, wallet } = require('./journey');
const { tables, paired } = require('./stats');
const { design, seeds } = require('./design');
const root = path.resolve(__dirname, '../..');
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const filename = (dir, name) => path.join(dir, name + '.json.gz');
function write(dir, name, obj) {
  const data = JSON.stringify(obj, (k, v) => {
    if (typeof v === 'number') assert(Number.isFinite(v), '非有限值 ' + k);
    return v;
  });
  fs.writeFileSync(filename(dir, name), zlib.gzipSync(data));
}
function read(dir, name) { return JSON.parse(zlib.gunzipSync(fs.readFileSync(filename(dir, name)))); }
function json(dir, name, value) { fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(value, null, 2) + '\n'); }

// 用实际加载的配置与脚本内容校验版本，避免只记提交号却混入其他会话的本地改动。
function provenance(extraFiles = []) {
  const sources = {};
  const files = fs.readdirSync(path.join(root, 'config')).filter(x => x.endsWith('.json')).map(x => 'config/' + x);
  const runtime = fs.readFileSync(path.join(root, 'tools/game-runtime.js'), 'utf8');
  for (const m of runtime.matchAll(/'(js\/[^']+\.js|tools\/campaign-map\.js)'/g)) files.push(m[1]);
  files.push('js/build-vis.js', 'tools/game-runtime.js', 'tools/config-node.js', 'tools/fixed-balance.js',
    'tools/balance/duel.js', 'tools/balance/journey.js', 'tools/balance/design.js',
    'tools/balance/run.js', 'tools/balance/stats.js', 'tools/balance/early.js', ...extraFiles);
  const marks = { SA: {} };
  marks.window = marks;
  for (const file of files.sort()) {
    const src = fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
    sources[file] = digest(src);
    if (file.startsWith('js/build-')) vm.runInNewContext(src, marks);
  }
  const revision = fs.existsSync(path.join(root, '.git'))
    ? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
    : fs.readFileSync(path.join(root, 'revision.txt'), 'utf8').trim();
  return { revision, node: process.version, sources, build: marks.SA, fingerprint: digest(JSON.stringify(sources)), policy: POLICY };
}
function assertFrozen(dir) {
  const manifest = read(dir, 'manifest');
  assert.deepEqual(provenance().sources, manifest.sources, '实验源文件已变化，请使用冻结副本或新批次');
  return manifest;
}

// 同一种子与输入分别重放一次完整事件和无监听战斗，排除观察导致的随机数漂移。
function replay(lab, saved, row, ticket = saved.ticket) {
  lab.load(saved.snapshot);
  assert.deepEqual(wallet(lab.SA), saved.before);
  assert.deepEqual(vehicle(lab.SA), saved.car);
  const options = { inputs: row.controls, lesson: row.lesson, refuse: row.refuse, limit: row.limit, recorded: saved.ticket };
  const full = lab.fight(ticket, row.seed, row.policy, options);
  assert.deepEqual(full.initial, saved.initial);
  for (const field of Object.keys(full.record)) assert.deepEqual(copy(full.record[field]), row[field], '重放不一致 ' + field);
  const quiet = lab.fight(ticket, row.seed, row.policy, { ...options, quiet: true });
  for (const field of ['tick', 'winner', 'why', 'damage', 'timeout']) assert.deepEqual(quiet.record[field], row[field], '监听改变结局 ' + field);
  return full.record;
}
function collect(dir, lucky = false) {
  const source = provenance();
  assert(!fs.existsSync(filename(dir, 'manifest')), '已存在已冻结的出战记录，请为本次采集新建目录');
  const j = journey({ lucky });
  j.tutorials();
  const fork = j.lab.save();
  for (const route of routes) {
    j.lab.load(fork);
    j.post('fork', { route });
    j.routeToNine(route);
  }
  const { saves, attempts, ledger } = j;
  const lab = laboratory();
  for (const row of attempts) {
    const save = saves[row.id];
    replay(lab, save, copy(row));
  }
  assert.deepEqual(source.sources, provenance().sources);
  // 同一份源码也能从不同的缴获路线进入一关。批次编号必须同时绑定当时的签位与真实存档。
  const fingerprint = digest(JSON.stringify([source.fingerprint, lucky, saves]));
  write(dir, 'manifest', { ...source, code: source.fingerprint, fingerprint, design, lucky, firstAttemptPlayers: null });
  write(dir, 'saves', saves);
  write(dir, 'journey', attempts.map(row => {
    const s = saves[row.id];
    return { ...row, save: row.id, stage: s.stage, mode: s.mode, terrain: s.ticket.terrain, course: s.ticket.course, fingerprint };
  }));
  json(dir, 'ledger', ledger);
  json(dir, 'first', attempts.map(({ id, seed, policy, winner, seconds, why }) => {
    const { stage, mode, name, before, car } = saves[id];
    return { id, stage, mode, name, seed, policy, winner, seconds, why, money: before.money, points: before.points, rating: car.rating };
  }));
  console.log('已复核入场、存读档、战报与无监听重放', attempts.length, source.revision, fingerprint);
}

// 候选只改正式票据副本的一项倍率，并校验玩家、地形和非目标关所有开局数据完全一致。
function variant(saved, hp) {
  const t = copy(saved.ticket);
  if (saved.stage === design.stage && hp !== design.original) {
    assert.equal(t.statMultipliers.hp, design.original);
    t.statMultipliers.hp = hp;
  }
  return t;
}
function matches(lab, saved, route, hp, list, fingerprint) {
  lab.load(saved.snapshot);
  assert.deepEqual(vehicle(lab.SA), saved.car);
  const ticket = variant(saved, hp), rows = [];
  let expected;
  for (const policy of design.policies) for (const seed of list) {
    const { record, initial } = lab.fight(ticket, seed, policy, { lesson: saved.stage === 1, recorded: saved.ticket });
    if (!expected) {
      expected = initial;
      assert.deepEqual(initial[0], saved.initial[0]);
      if (saved.stage !== design.stage || hp === design.original) assert.deepEqual(initial[1], saved.initial[1]);
      else {
        const { SA } = lab;
        const cells = saved.initial[1].cells.map(([layer, r, c, id, mt]) => {
          const max = Math.max(1, Math.round(SA.V.maxHp(SA.newCell(id, mt)) * hp));
          return [layer, r, c, id, mt, max, max];
        });
        assert.deepEqual(initial[1].cells.map(x => x.slice(0, 7)), cells, '候选耐久未按正式规则仅应用一次');
      }
    }
    assert.deepEqual(initial, expected);
    const id = [saved.id, policy, seed].join('-');
    const row = { id, save: saved.id, stage: saved.stage, mode: saved.mode, route, hp, terrain: ticket.terrain, course: ticket.course,
      fingerprint, ...record };
    if (seed === list[0] || record.seconds > 120 || record.winner === 'open') replay(lab, { ...saved, initial }, copy(row), ticket);
    rows.push(row);
  }
  return { rows, initial: expected };
}

function batch(dir, name, hp, list, ids, fingerprint) {
  const lab = laboratory(), saves = read(dir, 'saves'), initial = {}, rows = [];
  for (const id of ids) {
    const data = matches(lab, saves[id], id.split('-')[0], hp, list, fingerprint);
    rows.push(...data.rows);
    initial[id] = data.initial;
    console.log(name, id, rows.length);
  }
  assertFrozen(dir);
  write(dir, name, { rows, initial, fingerprint });
  return rows;
}
function overview(dir, name, rows) {
  const table = tables(rows);
  write(dir, name + '-tables', table);
  const compact = ({ n, ended, mean, p10, p50, p90, p95, max, short, shortAll, win, winAll, over60, timeout, unresolved, outcome }) =>
    ({ n, ended, mean, p10, p50, p90, p95, max, short, shortAll, win, winAll, over60, timeout, unresolved,
      counts: ['p', 'e', 'draw'].map(k => outcome[k].n) });
  const small = { all: compact(table.all) };
  for (const field of ['stage', 'route', 'group']) small[field] = Object.fromEntries(Object.entries(table[field]).map(([key, x]) => [key, compact(x)]));
  json(dir, name + '-overview', small);
  return table;
}

function compare(dir, name, a, b) {
  const before = overview(dir, name + '-base', a), after = overview(dir, name + '-test', b);
  const target = row => row.stage === design.stage;
  const stage = paired(a.filter(target), b.filter(target), design.resamples);
  const result = { all: paired(a, b, design.resamples), stage, guards: {} };
  const guards = result.guards, old = before.stage[design.stage], next = after.stage[design.stage];
  guards.primary = stage.short.delta <= -design.shortReduction;
  guards.tempo = next.short <= design.maxShort && next.p50 >= design.minMedian && next.p50 <= design.maxMedian;
  guards.loss = next.lossAll - old.lossAll <= design.maxLossIncrease;
  guards.timeout = next.timeout - old.timeout <= design.maxTimeoutIncrease;
  guards.open = next.unresolved - old.unresolved <= design.maxNewOpen;
  guards.groups = Object.keys(after.group).filter(key => {
    const x = before.group[key], y = after.group[key];
    return (x.short <= design.maxGroupShort && y.short > design.maxGroupShort) ||
      (x.over60 <= 0.05 && y.over60 > 0.05) || y.timeout > x.timeout || y.unresolved > x.unresolved;
  });
  // 两个 VM 创建的数组原型不同。逐局比较持久化的全部字段，只有实验标签可不同。
  const canonical = ({ hp, ...row }) => digest(JSON.stringify(row));
  const controls = new Map(a.filter(r => !target(r)).map(r => [r.id, canonical(r)]));
  for (const row of b) if (!target(row)) assert.equal(canonical(row), controls.get(row.id), '非目标关变化 ' + row.id);
  json(dir, name + '-paired', result);
  console.log(name, JSON.stringify(result));
  return result;
}

function main([action, folder, arg, id]) {
  const dir = path.resolve(folder);
  fs.mkdirSync(dir, { recursive: true });
  if (action === 'collect') return collect(dir, arg === 'lucky');
  const manifest = assertFrozen(dir);
  if (action === 'replay') {
    const pack = read(dir, arg);
    const row = (pack.rows || pack).find(r => r.id === id);
    assert(row, '没有此回放编号');
    if (row.fingerprint) assert.equal(row.fingerprint, manifest.fingerprint, '回放不属于本次采集');
    const s = (pack.saves || read(dir, 'saves'))[row.save || row.id];
    const r = replay(laboratory(), { ...s, initial: pack.initial?.[s.id] || s.initial }, row, variant(s, row.hp ?? design.original));
    console.log('回放一致', id, r.seconds, r.winner, r.why, r.stats);
    return;
  }
  const ids = design.stages.flatMap(n => routes.map(route => route + '-' + n));
  if (action === 'early') {
    const early = ['intro-1', 'intro-2', 'intro-3', 'qualifier-1', 'qualifier-2', 'qualifier-3', 'invested-4', 'invested-5', 'minimal-6', 'invested-6'];
    const rows = batch(dir, 'early', design.original, seeds(0, 8), early, manifest.fingerprint);
    // 海选的各轮必须分表。六场原编号不参与后续段均值。
    for (const save of early) overview(dir, save, rows.filter(r => r.save === save));
    return;
  }
  assert(['screen', 'holdout', 'extend'].includes(action));
  const test = action === 'screen' ? design.candidates : [Number(arg)];
  assert(test.every(hp => design.candidates.includes(hp)), '未登记的候选');
  // 初筛运行完才可锁定一档。留样和扩样不得换候选或混入其他版本的对局。
  if (action !== 'screen') {
    const lock = read(dir, 'selected');
    assert.equal(lock.fingerprint, manifest.fingerprint);
    assert.equal(test[0], lock.hp, '须复验初筛锁定的候选');
  }
  const list = action === 'screen' ? seeds(0, 8) : seeds(action === 'holdout' ? 8 : 40, 32);
  const run = (name, hp) => batch(dir, action + '-' + name, hp, list, ids, manifest.fingerprint);
  function previous(key, hp) {
    const pack = read(dir, 'holdout-' + key), expected = seeds(8, 32);
    assert.equal(pack.fingerprint, manifest.fingerprint, '留样与扩样源码不一致');
    assert.equal(pack.rows.length, ids.length * design.policies.length * expected.length);
    for (const row of pack.rows) {
      assert(row.fingerprint === manifest.fingerprint && expected.includes(row.seed) && row.hp === hp &&
        ids.includes(row.save) && design.policies.includes(row.policy), '混入无关留样 ' + row.id);
    }
    return pack.rows;
  }
  let a = run('base', design.original), selected = null;
  for (const hp of test) {
    let b = run(String(hp), hp);
    if (action === 'extend') {
      a = previous('base', design.original).concat(a);
      b = previous(hp, hp).concat(b);
    }
    const { guards } = compare(dir, action + '-' + hp, a, b);
    if (action === 'screen' && Object.values(guards).every(v => Array.isArray(v) ? !v.length : v)) selected ??= hp;
  }
  if (action === 'screen') write(dir, 'selected', { hp: selected, fingerprint: manifest.fingerprint });
}
if (require.main === module) main(process.argv.slice(2));
module.exports = { collect, replay, matches, read, write, json, overview, compare, provenance, assertFrozen, batch, variant };
