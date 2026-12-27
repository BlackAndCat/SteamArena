// 正赛的场地由新签位传入。默认从新档出发，实打到第九场，再按原签重放。
// node tools/terrain-campaign-check.js
// node tools/terrain-campaign-check.js <旧场数值批次目录> holdout
// 带目录时只读冻结的票据、当前值和已锁定候选。相同操作只对比共同时间段，整场统计另跑。
'use strict';
const assert = require('node:assert/strict');
const { journey, routes, wallet, vehicle } = require('./balance/journey');
const { laboratory, copy } = require('./balance/duel');
const { read, variant } = require('./balance/run');
const { design } = require('./balance/design');
const expected = { 7: 'logging', 8: 'marsh', 9: 'canal' };

// 旧局每十二帧留下方向、炮组、扳机、世界瞄点和泄压键。双方用同一操作前缀，
// 只看到旧局最后一帧；新局仍在打就保留未决，不能补操作、外推胜负或按超时计。
function playWindow(lab, ticket, row) {
  const { SA, api } = lab, { Battle } = SA;
  assert.notEqual(Battle.start(ticket), false);
  const b = Battle.debug.startSeeded(ticket, row.seed);
  assert.equal(b.speed, 1);
  let tick = 0, cursor = 0, first = null, shots = 0, wood = 0;
  b.onEvent = (type, data) => {
    if (type === 'fire' && data.p) shots++;
    if (type === 'impact' && data.p && data.terrain === 'trunk') wood++;
    if (type === 'hit' && !data.p && data.attackerP && data.damage > 0) first ??= tick;
  };
  while (!b.done && !b.ending && tick < row.tick) {
    if (tick % 12 === 0) {
      const [at, move, group, fire, x, y, vent] = row.controls[cursor++];
      assert.equal(at, tick);
      b.keys.left = move < 0;
      b.keys.right = move > 0;
      b.p.sel = group;
      b.keys.fire = fire;
      b.aimScreen = x == null ? null : [(x - b.cam.x) * b.cam.z, (y - b.cam.y) * b.cam.z];
      if (vent) Battle.vent();
    }
    tick++;
    api.step(1 / 60);
    if (b.surrender === 'asked') assert(row.refuse ? Battle.refuseSurrender() : Battle.acceptSurrender());
  }
  const winner = !b.ending && !b.done ? 'open' : b.draw ? 'draw' : b.p.dead ? 'e' : 'p';
  return { tick, cursor, winner, damage: [b.p.dealt, b.e.dealt], first, shots, wood, field: b.ter.id };
}

// 新旧场在相同输入下允许结束帧不同。先由旧票据逐项重现原局，避免把脚本或数值漂移当成地形效果。
function compare(lab, saved, row, hp, modern) {
  lab.load(saved.snapshot);
  const { SA } = lab, ticket = variant(saved, hp);
  assert.deepEqual(wallet(SA), saved.before);
  assert.deepEqual(vehicle(SA), saved.car);
  assert(!ticket.course, '旧场对照已经带有分段图纸');
  const stage = SA.Camp.stage(...ticket.stageKey.split(',').map(Number));
  assert.equal(stage.challenge.number, saved.stage);
  assert.equal(stage.terrain, ticket.terrain);
  assert.equal(stage.course, expected[saved.stage]);
  if (modern) ticket.course = stage.course;
  const q = playWindow(lab, ticket, row);
  assert.equal(q.field, modern ? stage.course : ticket.terrain);
  assert.equal(lab.api.getState().ter.def.name, SA.TERRAINS[ticket.terrain].name);
  if (!modern && hp === (row.hp ?? design.original)) {
    for (const k of ['tick', 'winner', 'damage']) assert.deepEqual(q[k], row[k], saved.id + ' ' + k);
    assert.equal(q.cursor, row.controls.length);
    assert.equal(q.shots, row.stats.p.rounds);
    assert.equal(q.first == null ? null : q.first / 60, row.stats.p.damage);
  }
  return q;
}

// 沿用原有取证、消费、成长和库存流程。海选、前六场、商业赛都不会随所遇车型借用新图纸。
function campaign() {
  const j = journey(), { lab, saves } = j;
  j.tutorials();
  const fork = lab.save();
  for (const route of routes) {
    lab.load(fork);
    j.routeToNine(route);
  }
  let pairs = 0;
  for (const saved of Object.values(saves)) {
    const field = expected[saved.stage];
    assert.equal(saved.ticket.course, field, saved.id);
    if (!field) continue;
    const ticket = copy(saved.ticket);
    delete ticket.course;
    const seed = 901000 + ticket.contract;
    lab.load(saved.snapshot);
    const old = lab.fight(ticket, seed, 'aim');
    assert.deepEqual(old.initial, saved.initial, '场地改变了出生点、供能、专精或装备');
    const source = { ...saved, ticket };
    compare(lab, source, old.record, design.original, false);
    compare(lab, source, old.record, design.original, true);
    pairs++;
  }
  assert(pairs >= routes.length * Object.keys(expected).length);
  const { SA } = lab, t = saves['normal-7'].ticket, player = SA.S.d.vehicle;
  for (const change of [{ course: 'short' }, { bounds: { left: 100, right: 1180 } }, { frontGap: 500 }]) {
    const b = SA.Battle.debug.startSeeded({ ...t, ...change }, 70);
    assert.equal(b.ter.id, t.terrain, '场边或出生不合时应回退原场');
  }
  // 只验证双足被排除，不给它新增试驾入口或运动规则。
  const legs = SA.V.fromCells('', [[0, SA.V.chassisRow('biped'), 6, 'biped', 1]]);
  assert(SA.V.bipedOf(legs));
  for (const cars of [[legs, player], [player, legs]]) assert.equal(SA.Terrain.raceProfile(t.course, t.terrain, t.bounds, ...cars), null);
  console.log('正式入场', j.attempts.length, '三路线新旧场同输入', pairs, '对');
}

// 保留每个分组的未决数，不把对照结束前没打完的样本计入胜负分母。
function batch(dir, part) {
  assert(['screen', 'holdout', 'extend'].includes(part));
  const saves = read(dir, 'saves'), base = read(dir, part + '-base'), lock = read(dir, 'selected');
  assert.equal(lock.fingerprint, read(dir, 'manifest').fingerprint);
  assert.equal(base.fingerprint, lock.fingerprint);
  assert(design.candidates.includes(lock.hp));
  const candidate = read(dir, part + '-' + lock.hp);
  assert.equal(candidate.fingerprint, lock.fingerprint);
  const alternate = new Map(candidate.rows.map(row => [row.id, row]));
  const lab = laboratory(), groups = {};
  for (const row of base.rows) {
    assert.equal(row.fingerprint, lock.fingerprint);
    assert.equal(row.hp, design.original);
    // 四组都用原值局的输入。另用候选自己的操作复现旧场，并在相同时间段对照新场。
    const runs = [[row, design.original]];
    if (row.stage === design.stage) {
      const other = alternate.get(row.id);
      assert(other && other.hp === lock.hp && other.fingerprint === lock.fingerprint);
      for (const key of ['seed', 'save', 'stage', 'policy']) assert.equal(other[key], row[key]);
      runs.push([row, lock.hp], [other, lock.hp]);
    }
    for (const [input, hp] of runs) for (const modern of [false, true]) {
      const q = compare(lab, saves[row.save], input, hp, modern);
      const key = [row.stage, q.field, row.stage === design.stage ? hp : '原值', input === row ? '原操作' : '候选操作'].join('/');
      const group = groups[key] ??= { n: 0, p: 0, e: 0, draw: 0, open: 0, wood: 0 };
      group.n++;
      group[q.winner]++;
      group.wood += q.wood;
    }
  }
  console.log('同输入至旧局结束帧', part, groups);
}

if (require.main === module) {
  if (process.argv[2]) batch(process.argv[2], process.argv[3]);
  else campaign();
}
