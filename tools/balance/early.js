// 从已签下的海选和第六场存档分叉。只用准备室已有库存、合法购买与实有点数，每局重新载入同一签。
// node tools/balance/early.js <已完成 collect 的目录> [holdout|controls]
'use strict';
const assert = require('node:assert/strict');
const { journey } = require('./journey');
const { read, write, json, replay, assertFrozen } = require('./run');
const { seeds, design } = require('./design');
const { summary, paired } = require('./stats');
const { copy } = require('./duel');

// 四点组的技能分支等支出。升材与换车体为独立处理，核心×升材四组另核对叠加。
function alternatives(source) {
  const cases = {
    stock: {}, material: { mt: 2 }, core: { skills: { dr_core: 4 } }, both: { mt: 2, skills: { dr_core: 4 } },
    aim: { skills: { dr_core: 1, precision: 3 } }, rapid: { skills: { dr_core: 1, precision: 1, rapid: 2 } },
    steam: { skills: { dr_core: 1, steam: 3 } }, vent: { skills: { dr_core: 1, steam: 1, emergency_vent: 1 } },
    flatbed: { hull: 'flatbed' },
  };
  if (source.stage === 6) {
    cases.steel = { mt: 3 };
    cases.surge = { skills: { dr_core: 1, siege: 2, surge_fire: 3 } };
    cases.cool = { skills: { dr_core: 2, steam: 1, emergency_vent: 3 } };
    cases.rapid5 = { skills: { dr_core: 1, precision: 3, rapid: 5 } };
  }
  // 在四、五号拿到赠炮后才有此组。小炮和中炮同车体、同装甲，保持两节履带满足威灵顿的硬限制。
  if (source.id === 'invested-6') return {
    light: { gun: 'cannon_s' }, medium: { gun: 'cannon_m' },
    lightSteam: { gun: 'cannon_s', skills: { dr_core: 1, steam: 3 } },
    mediumSteam: { gun: 'cannon_m', skills: { dr_core: 1, steam: 3 } },
  };
  return cases;
}

function equip(j, choice) {
  const { SA } = j.lab, { S, V } = SA;
  if (choice.hull) j.assemble(S.d.vehicle, choice.hull);
  if (choice.gun) {
    const cells = [[7, 7, 'plate'], [7, 8, 'tank_s'], [8, 7, 'boiler_s'], [8, 8, 'plate'],
      [8, 9, choice.gun], [9, 8, 'helmet'], [10, 6, 'track'], [10, 8, 'track']];
    j.assemble(V.fromCells(S.d.vehicle.name, cells.map(([r, c, id]) => [0, r, c, id, SA.buyMt(id), 0])), 'wellington');
  }
  if (choice.mt) j.upgrade(c => SA.isGun(c.id), choice.mt);
  if (choice.skills) j.train(choice.skills);
}

// 同一场内按实际开火帧统计轮次。同帧的双炮只计一轮，爆发由第四发触发时不倒算该发。
function triggers(row) {
  const fires = new Set(), surge = new Set(), vent = new Set();
  let bursts = 0, vents = 0, auto = 0;
  for (const entry of row.log) {
    const [tick, event, side] = entry;
    if (event === 'surge_burst') bursts++;
    if (event === 'vent_burst') { vents++; if (entry[3]) auto++; }
    if (event !== 'fire' || side !== 'p') continue;
    if (fires.has(tick)) continue;
    fires.add(tick);
    if (entry[7]) surge.add(tick);
    if (entry[8]) vent.add(tick);
  }
  return { volleys: fires.size, vents, auto, bursts, ventRounds: vent.size, surgeRounds: surge.size };
}

function experiment(dir, holdout = false) {
  const { fingerprint } = assertFrozen(dir), saves = read(dir, 'saves');
  const list = holdout ? seeds(72, 32) : seeds(0, 8);
  const label = holdout ? 'workshop-holdout' : 'workshop';
  const j = journey(), { lab } = j, rows = [], results = {};
  for (const key of ['qualifier-3', 'minimal-6', 'invested-6']) {
    const source = saves[key];
    let control;
    for (const [variant, choice] of Object.entries(alternatives(source))) {
      // 新种子只复验核心与升材四组，以及同底盘、换炮和供汽的四组。
      if (holdout && !choice.gun && !['stock', 'core', 'material', 'both'].includes(variant)) continue;
      const name = key + '-' + variant, start = j.ledger.length;
      lab.load(source.snapshot);
      equip(j, choice);
      const { saved } = j.checkpoint(name, source.stage);
      assert.deepEqual(saved.ticket, source.ticket, '对手、签位或规则变化 ' + name);
      const group = [];
      for (const policy of design.policies) for (const seed of list) {
        lab.load(saved.snapshot);
        const { record, initial } = lab.fight(saved.ticket, seed, policy);
        saved.initial ??= initial;
        assert.deepEqual(initial, saved.initial);
        assert.deepEqual(initial[1], source.initial[1], '换装改变了对方实装');
        const id = [name, policy, seed].join('-');
        const data = { id, save: name, stage: source.stage, mode: source.mode, route: variant,
          terrain: saved.ticket.terrain, fingerprint, ...record, skills: triggers(record) };
        if (seed === list[0] || record.seconds > 120 || record.winner === 'open') replay(lab, saved, copy(data));
        rows.push(data);
        group.push(data);
      }
      const table = summary(group);
      control ??= group;
      const totals = Object.fromEntries(Object.keys(group[0].skills).map(field => [field, group.reduce((sum, r) => sum + r.skills[field], 0)]));
      const count = test => group.filter(test).length;
      results[name] = { money: source.before.money - saved.before.money, points: source.before.points - saved.before.points,
        supply: saved.car.supply, demand: saved.car.demand, power: saved.car.power, spending: j.ledger.slice(start),
        totals, ventGames: count(r => r.skills.vents), burstGames: count(r => r.skills.bursts), table,
        versus: control === group ? null : { save: control[0].save,
          change: paired(control, group.map(r => ({ ...r, route: control[0].route })), design.resamples) },
        policies: Object.fromEntries(design.policies.map(p => [p, summary(group.filter(r => r.policy === p))])) };
      console.log(name, table.outcome.p.n, table.mean.toFixed(2), count(r => r.timeout), count(r => r.seconds > 60), JSON.stringify(totals));
    }
  }
  assertFrozen(dir);
  write(dir, label, { rows, saves: j.saves });
  json(dir, label + '-results', results);
}
// 用同一签位和同一批新种子检验控距、失炮后重新蓄力。只把末次实伤到结束的秒数当作回放线索。
function controls(dir) {
  const { fingerprint } = assertFrozen(dir), saves = read(dir, 'saves');
  const { lab } = journey(), rows = [], results = {};
  for (const [key, policy] of [['qualifier-3', 'distance'], ['minimal-6', 'ram-again']]) {
    const source = saves[key], list = seeds(104, 32), groups = [];
    for (const p of ['direct', policy]) {
      const group = [];
      for (const seed of list) {
        lab.load(source.snapshot);
        const { record, initial } = lab.fight(source.ticket, seed, p);
        assert.deepEqual(initial, source.initial);
        const tail = record.seconds - Math.max(record.stats.p.lastDamage || 0, record.stats.e.lastDamage || 0);
        const data = { id: [key, p, seed].join('-'), save: key, stage: source.stage, mode: source.mode, route: key,
          fingerprint, terrain: source.ticket.terrain, ...record, tail };
        if (seed === list[0] || record.seconds > 120 || record.winner === 'open') replay(lab, source, copy(data));
        group.push(data);
      }
      rows.push(...group);
      groups.push(group);
    }
    const [a, b] = groups;
    const details = group => ({ table: summary(group), noDamageTail: group.reduce((n, row) => n + row.tail, 0) / group.length,
      long: group.filter(r => r.seconds > 60).map(r => [r.id, r.why, r.tail]) });
    const difference = paired(a, b.map(r => ({ ...r, policy: 'direct' })), design.resamples);
    results[key] = { direct: details(a), [policy]: details(b), difference };
    console.log(key, policy, JSON.stringify(difference));
  }
  assertFrozen(dir);
  write(dir, 'controls', { rows });
  json(dir, 'controls-results', results);
}
if (require.main === module) {
  if (process.argv[3] === 'controls') controls(process.argv[2]);
  else experiment(process.argv[2], process.argv[3] === 'holdout');
}
