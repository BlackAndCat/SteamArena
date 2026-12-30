/* 已发射来弹的规避对照。独立于 ai-style-check 的固定位置回归，不放宽或替代原断言。
 * 运行 node tools/evade-replay-check.js，可加 --validation 切到未参与选型的另一批种子。
 * 每条真实弹道重复摆放 15 次，各落点并非独立弹样。本检查不代表完整交火胜率。
 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');

function run(validation = false) {
  const seeds = validation ? [20261216, 111, 741, 8130, 1043, 5019, 33, 96, 26664, 204, 72, 100] : [71329, 19, 47, 101, 223, 419, 997, 2027];
  const { SA } = loadGame();
  SA.S.load(); SA.go = () => {};
  const debug = SA.Battle.debug, tick = () => debug.step(1 / 60);
  // 截取在役履带与四足的真实来弹。双足和弹簧已封存，正式战役的规避车靠横移躲弹。
  const cars = SA.CAMPAIGN.flatMap((ch, ci) => ch.stages.map((_, si) => SA.Camp.stage(ci, si).vehicle)).filter(v => SA.V.stats(v).canDeploy);
  const tracked = id => cars.find(v => SA.V.countIds(v).track && SA.V.countIds(v)[id]);
  const targets = [tracked('cannon_m'), cars.find(v => SA.V.countIds(v).quad)];
  assert(targets.every(Boolean), '缺少可出战的履带或四足车');
  function state(style, p, e, seed) {
    SA.S.d.vehicle = SA.V.clone(p);
    const b = debug.startSeeded({ enemyVehicle: SA.V.clone(e), enemyName: e.name, style, terrain: 'flat' }, seed);
    b.headless = true;
    return b;
  }
  // 双方静止，仅采集已出膛的两发，不手填速度、散布和伤害。对手暂缓还击。
  function launch(p, e, id, seed) {
    const b = state('wander', p, e, seed);
    b.p.isAI = true; b.p.style = 'wander'; b.p.moveT = 100; b.p.goalX = b.p.x;
    b.e.x += 220; b.e.moveT = 100; b.e.goalX = b.e.x;
    for (const w of b.e.weapons) b.e.timers[w.key] = 100000;
    const shots = new Map();
    for (let i = 0; i < 1800 && !b.done && shots.size < 2; i++) {
      tick();
      for (const sh of b.shots) if (sh.from === b.p && sh.weaponCell.id === id && sh.delay <= 0 && !sh.done && !shots.has(sh)) {
        shots.set(sh, { shot: { ...sh }, px: b.p.x, ex: b.e.x });
        if (shots.size === 2) break;
      }
    }
    assert.equal(shots.size, 2, '未取得两发真实来弹 ' + id);
    return [...shots.values()];
  }
  // 在完全相同的两份车况与同一个位置上比较普通驾驶和规避。禁止回放中混入后续射击。
  function replay(style, p, e, sample, shift, motion, seed) {
    const b = state(style, p, e, seed);
    b.p.x = sample.px;
    b.e.homeX = b.e.x = sample.ex + shift;
    b.e.vx = motion * b.e.speed * 0.5;
    b.e.moveT = 100; b.e.goalX = b.e.x + motion * 500;
    for (const s of [b.p, b.e]) for (const w of s.weapons) s.timers[w.key] = 100000;
    // 连续碰撞也会查询 targets。丢弃采样局的车体引用，让战斗按回放局双方重新选定命中对象。
    b.shots.push({ ...sample.shot, from: b.p, to: b.e, targets: null, trail: [] });
    let damage = 0, cockpit = 0, weapon = 0, reacted = false;
    b.onEvent = (type, data) => {
      if (type !== 'hit' || data.p) return;
      damage += data.damage;
      if (SA.isCockpit(data.id)) cockpit += data.damage;
      if (SA.MODULES[data.id].dmg) weapon += data.damage;
    };
    for (let i = 0; i < 120 && !b.done; i++) { tick(); reacted ||= b.e.evadeUntil > b.t; }
    assert.equal(b.p.events.fire + b.e.events.fire, 0);
    assert(Math.abs(damage - b.e.taken) < 1e-6, '实扣与事件不一致');
    return { damage, cockpit, weapon, hits: b.p.events.hit, reacted: Number(reacted) };
  }
  const sum = () => ({ damage: 0, cockpit: 0, weapon: 0, hits: 0, reacted: 0 });
  const stats = { samples: 0, pairs: 0, improved: 0, worsened: 0, plain: sum(), evade: sum() };
  for (const seed of seeds) for (const target of targets) for (const id of ['cannon_m', 'mg_s']) {
    const player = tracked(id), samples = launch(player, target, id, seed);
    stats.samples += samples.length;
    for (const [i, shot] of samples.entries()) for (const shift of [-80, 0, 80, 160, 240]) for (const motion of [0, -1, 1]) {
      const test = style => replay(style, player, target, shot, shift, motion, seed + i * 100003);
      const plain = test('wander'), evade = test('evade');
      if (i === 0 && !shift && !motion) assert.deepEqual(test('evade'), evade, '同种子重放不一致');
      for (const k of Object.keys(plain)) { stats.plain[k] += plain[k]; stats.evade[k] += evade[k]; }
      stats.pairs++;
      if (plain.damage - evade.damage > 0.01) stats.improved++;
      if (evade.damage - plain.damage > 0.01) stats.worsened++;
    }
  }
  assert(stats.evade.reacted && !stats.plain.reacted && stats.plain.hits, '缺少实际命中或规避动作');
  assert(stats.evade.damage < stats.plain.damage, '成组真实来弹未获得净减伤');
  return stats;
}

if (require.main === module) console.log(JSON.stringify(run(process.argv.includes('--validation')), null, 2));
module.exports = { run };
