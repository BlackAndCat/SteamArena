// 突围固定步定量复验。默认每车每图十六颗相同种子，也可传入图号字符串和种子数分片运行。
// 例 node tools/gauntlet-sim-check.js parade,floe 16。仅输出逐局实测与分位数，不读写浏览器和正式进度。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');

const round = n => +n.toFixed(3);
const quantile = (rows, p) => {
  const a = rows.slice().sort((x, y) => x - y), at = (a.length - 1) * p, base = Math.floor(at);
  return round(a[base] + (a[Math.ceil(at)] - a[base]) * (at - base));
};

// 超时、失能、沉没均计入时长和失败的分母。静场只统计真实走完两次事件的场次。
function summary(rows) {
  const time = rows.map(r => r.t), quiet = rows.filter(r => r.quiet != null).map(r => r.quiet);
  const n = rows.length, count = fn => rows.filter(fn).length, wins = count(r => r.winner === 'p');
  const sum = key => rows.reduce((v, r) => v + r[key], 0);
  const losses = rows.filter(r => r.winner === 'e');
  const ratio = kind => round(losses.filter(r => r.failure === kind).length / Math.max(1, losses.length));
  return { n, wins, rate: round(wins / n), p10: quantile(time, 0.1), median: quantile(time, 0.5), p90: quantile(time, 0.9),
    short: count(r => r.t < 60), long: count(r => r.t > 120), expired: count(r => r.expired), open: count(r => r.winner === 'open'),
    heatLoss: ratio('overheat'), dryLoss: ratio('dry'), sink: count(r => r.failure === 'ice'),
    rear: sum('rear'), air: sum('air'), wing: sum('wing'), rim: sum('rim'), kills: sum('kills'), supplies: sum('supplies'),
    quiet: quiet.length, quietSpan: quiet.length ? [Math.min(...quiet), Math.max(...quiet)] : [],
    triple: count(r => r.peak === 3), left: count(r => r.left) };
}

function run(fields, count = 16) {
  const { SA } = loadGame();
  SA.S.reset(); SA.nav = SA.go = SA.UI.topbar = () => {}; SA.dev.unlockAll();
  const presets = SA.S.Blueprints.presets(), plans = SA.Gauntlet.fields, rows = [];
  assert(Number.isInteger(count) && count > 0 && presets.length === 8);
  // 相同底盘的单人、带僚机对照与独立火力流派分开列，旗舰超载落水也要保留。
  const builds = [[2], [5], [4, 5], [5, 4], [8, 5]];
  function play(plan, main, wing, seed, pressure) {
    const field = plan.field, p = SA.S.Blueprints.wingman(presets[main - 1]);
    const gauntlet = SA.Gauntlet.plan(field, pressure);
    let quietAt, quiet, left = false, peak = 0, frames = 0, arriving = 0;
    const what = [field, main, wing || 0, seed, pressure].join('/');
    const result = SA.Battle.simulate({ seed, terrain: field, p, e: gauntlet.vehicles.at(-1).vehicle, gauntlet,
      wingman: wing && presets[wing - 1],
      onEvent(kind, d) {
        const b = SA.Battle.debug.B;
        if (kind === 'gauntlet') {
          if (d.action === 'quiet') quietAt = b.t;
          if (d.action === 'whistle') quiet = round(b.t - quietAt);
          if (d.action === 'arrive') {
            const unit = b.enemies.find(s => s.unitId === d.unit), box = b.bridge.bounds(unit);
            assert(unit && !unit.dead && box.left >= b.bounds.left - 1 && box.right <= b.bounds.right + 1, what);
            for (const other of [...b.allies, ...b.enemies]) {
              if (other === unit || other.dead) continue;
              const q = b.bridge.bounds(other);
              assert(box.left >= q.right || box.right <= q.left, what + ' 车辆入场重叠');
            }
            assert(b.ter.works.water.depth(unit.pivX) <= 36, what + ' 深水入场');
            peak = Math.max(peak, b.enemies.filter(s => !s.dead).length);
            left ||= d.rear; arriving++;
          }
        }
        if (kind === 'mob' && d.action === 'spawn' && d.escortOwner != null) {
          const owner = b.enemies.find(s => s.unitId === d.escortOwner);
          assert(owner && !owner.dead && !owner.surrendered, what + ' 母车离场后刷兵');
        }
        if (b.gauntlet?.quiet) assert(kind !== 'fire' && !(kind === 'mob' && d.action === 'fire'), what + ' 静场仍在开火');
      },
      onStep(b) {
        frames++;
        // 升降台跨层或车体回正可以只侵入一步。每步检查活锅与两辆我车，不跳过采样间隙。
        for (const m of b.mobs) {
          if (m.dead || m.airborne || m.kind !== 'cauldron') continue;
          for (const s of b.allies) if (!s.dead) {
            const h = b.bridge.bounds(s);
            if (m.y < h.top || m.y - m.h >= h.bottom) continue;
            const space = Math.max(h.left - m.x, m.x - h.right) - m.w / 2;
            if (!(space >= -1e-6)) assert.fail([what, frames, s.unitId, m.id, space].join(' '));
          }
        }
        if (frames % 6 !== 1) return;
        for (const s of [...b.allies, ...b.enemies]) assert([s.pivX, s.vx, s.heat, s.water].every(Number.isFinite), what);
        for (const m of b.mobs) assert([m.x, m.y, m.hp, m.vx, m.vy].every(Number.isFinite), what);
        assert(Number.isFinite(b.cam.z) && b.cam.z > 0 && b.mobs.length <= 80, what);
      },
    });
    assert(result.completed && result.winner !== 'open' && frames > 0, what + ' 未决');
    if (quiet != null) assert(quiet >= 4 && quiet <= 6, what + ' 静场长度 ' + quiet);
    if (result.winner === 'p') assert(quiet && arriving === gauntlet.vehicles.length && !result.expired, what + ' 空场提前判胜');
    const { kills, rear, air, wing: helper, rim, supplies, spawned } = result.mobStats;
    return { field, main, wingman: wing || 0, seed, pressure, winner: result.winner, t: round(result.t),
      failure: result.events.p.failureType || null, reason: result.reason, expired: result.expired, stage: result.act,
      progress: round(result.progress), quiet, arriving, peak, left, spawned, kills, rear, air, wing: helper, rim, supplies };
  }
  const ids = fields ? fields.split(',') : [...plans.map(p => p.field), 'pressure'];
  const stats = {};
  for (const id of ids) {
    const pressure = id === 'pressure', sample = [];
    for (let i = 0; i < count; i++) {
      const seed = 20261230 + i;
      if (pressure) {
        for (const n of [1, 2, 3]) sample.push(play(plans[(i * 5 + n - 1) % plans.length], 5, 4, seed, n));
      } else for (const [main, wing] of builds) sample.push(play(SA.Gauntlet.byField(id), main, wing, seed, 0));
    }
    rows.push(...sample);
    const label = r => pressure ? String(r.pressure) : r.main + '+' + r.wingman;
    stats[id] = { all: summary(sample), groups: Object.fromEntries(Array.from(new Set(sample.map(label)), k =>
      [k, summary(sample.filter(r => label(r) === k))])) };
    if (pressure && count >= 16) assert(sample.some(r => r.peak === 3 && r.left), '缺少三车同时在场与左右夹击');
  }
  return { stats, rows };
}

if (require.main === module) console.log(JSON.stringify(run(process.argv[2], Number(process.argv[3] || 16))));
module.exports = { run, summary };
