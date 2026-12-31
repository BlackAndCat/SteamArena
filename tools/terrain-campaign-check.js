// 正赛的场地由新签位传入。默认从新档出发，实打到第九场，再按原签重放。
// node tools/terrain-campaign-check.js
// 加 --diagnose 会保留未决并复跑后续地形，任何原窗未决仍以失败退出。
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
function playWindow(lab, ticket, row, options) {
  const { SA, api } = lab, { Battle } = SA;
  const b = lab.startReplay(ticket, row.seed, options);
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
  // 旧批次缺少图纸。只补已核实的关卡字段，再用正式重签逐项核对原值和实验副本。
  const recorded = { ...saved.ticket, course: stage.course };
  ticket.course = stage.course;
  const q = playWindow(lab, ticket, row, { recorded, legacyCourse: !modern });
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

// 取第六场前后的已存实车，逐档从目录出战。每次读回同一存档，避免开过一张签后更换了下一张。
function commercial(lab, before, after) {
  const { SA, api } = lab, { S, Battle } = SA;
  for (const saved of [before, after]) for (const tier of [0, 1, 2]) {
    lab.load(saved.snapshot);
    const entry = S.arenaEntries('commercial')[tier], ticket = lab.enter(entry);
    assert.equal(ticket.stageKey, 'commercial:' + tier);
    assert.equal(ticket.terrain, 'flat');
    const modern = saved === after && tier === 1;
    assert.equal(ticket.course, modern ? 'foundry' : undefined);
    assert.equal(ticket.prize, entry.prize);
    assert.equal(S.d.commercialTicket.slot, ticket.slot);
    if (!modern) continue;

    // 用同一张出战单去掉新字段，重现旧版本。场地不得改变开局资源、实车姿态与原场名。
    const snap = lab.save(), legacy = copy(ticket);
    delete legacy.course;
    const original = lab.fight(legacy, 81737, 'aim');
    assert.equal(api.getState().ter.id, 'flat');
    lab.load(snap);
    const current = lab.fight(ticket, 81737, 'aim');
    assert.deepEqual(current.initial, original.initial);
    const b = api.getState();
    assert.equal(b.ter.id, 'foundry');
    assert.equal(b.ter.def.name, SA.TERRAINS.flat.name);
    assert.deepEqual(current.initial.map(side => side.front), [440, 840]);
    lab.load(snap);
    const same = playWindow(lab, ticket, original.record);
    assert.equal(same.field, 'foundry');
    assert(same.cursor <= original.record.controls.length);

    // 撤退由战斗自身生成战报。重试只续一次合同，保留敌车、场地、奖金，不重复支付已结算项目。
    const step = api.step;
    for (const start of [legacy, ticket]) {
      lab.load(snap);
      let order = start;
      for (let n = 0; n < 2; n++) {
        api.step = dt => { step(dt); api.step = step; assert(Battle.retreat()); };
        const { report } = lab.fight(order, 81737, 'aim');
        assert(report.retreated && !report.win);
        assert.equal(api.getState().ter.id, start.course || start.terrain);
        const result = S.settleBattle(report), paid = wallet(SA);
        assert.equal(S.d.battles, order.contract + 1);
        assert.equal(result.basePrize, 0);
        S.settleBattle(report);
        assert.deepEqual(wallet(SA), paid);
        if (n) assert(!result.retryCommercial);
        else {
          order = lab.enter({ mode: 'commercial', start: result.retryCommercial });
          assert.deepEqual(copy(order), { ...copy(start), contract: start.contract + 1 });
        }
      }
    }
    // 一侧挂在最外沿的部件也会把车尾推出平台。分别测试两侧及平移后的十格、十一格占宽。
    for (const offset of [0, 3]) for (const width of [10, 11]) {
      const v = SA.V.fromCells('', [[0, 10, offset, 'track', 1], [1, 8, offset + width - 1, 'plate', 1]]);
      for (const pair of [[v, S.d.vehicle], [S.d.vehicle, v]]) {
        assert.equal(!!SA.Terrain.raceProfile('foundry', 'flat', ticket.bounds, ...pair), width === 10);
      }
    }
  }
}

// 沿用原有取证、消费、成长和库存流程。海选、前六场和本路线的低档商业赛不借用对手的图纸。
function campaign(diagnose = false) {
  const j = journey(), { lab, saves } = j;
  const { fight } = lab, unresolved = [];
  // 只供定位首个未决之后的独立故障。用原档原签重开，核对全部既有操作和事件后，
  // 才让实际战报推进路线。原观察窗的失败单独保留，既不补判胜负，也不算通过。
  if (diagnose) lab.fight = (ticket, seed, policy, options) => {
    const trial = fight(ticket, seed, policy, options);
    if (trial.report) return trial;
    const { record } = trial, saved = Object.values(saves).at(-1);
    assert.equal(record.limit, 240);
    assert.equal(record.tick, 14400);
    assert.deepEqual(copy(ticket), saved.ticket);
    unresolved.push([saved.id, seed, policy, record.tick]);
    console.error('原观察窗未决', unresolved.at(-1));
    lab.load(saved.snapshot);
    const observed = fight(ticket, seed, policy, { ...options, recorded: saved.ticket, limit: 600 });
    assert.deepEqual(observed.initial, trial.initial);
    for (const key of ['controls', 'log']) {
      assert.deepEqual(observed.record[key].slice(0, record[key].length), record[key], '观察前缀不一致 ' + key);
    }
    assert(observed.report && observed.record.tick > record.tick && !observed.record.timeout);
    console.log('同签独立观察', seed, record.controls.length, record.log.length, observed.record.seconds, observed.record.winner);
    return observed;
  };
  j.tutorials();
  const fork = lab.save();
  for (const route of routes) {
    lab.load(fork);
    j.routeToNine(route);
  }
  lab.fight = fight;
  let pairs = 0;
  for (const saved of Object.values(saves)) {
    const field = expected[saved.stage];
    assert.equal(saved.ticket.course, field, saved.id);
    if (!field) continue;
    const ticket = copy(saved.ticket);
    delete ticket.course;
    const seed = 901000 + ticket.contract;
    lab.load(saved.snapshot);
    const old = lab.fight(saved.ticket, seed, 'aim', { recorded: saved.ticket, legacyCourse: true });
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
  commercial(lab, saves['normal-6'], saves['normal-7']);
  console.log('正式入场', j.attempts.length, '三路线新旧场同输入', pairs, '对，三档商业签及新旧签重试通过');
  assert(!unresolved.length, '原观察窗仍未决 ' + JSON.stringify(unresolved));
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
  if (process.argv[2] === '--diagnose') campaign(true);
  else if (process.argv[2]) batch(process.argv[2], process.argv[3]);
  else campaign();
}
