/* 第二场重炮回归。用试驾原车、原种子和真实输入，既不注入伤害，也不把失去支撑的脱落算进贯穿。 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { SA } = loadGame(), debug = SA.Battle.debug;
SA.S.load();
SA.go = () => {};
// 只跳过浏览器画面，组车、瞄准、装填、开火和命中均走同一个战斗入口。
SA.Battle.start = SA.Battle.startState;
function start(version) {
  SA.CampUI.feelTrial(2, version);
  return debug.B;
}

/** 按住等稳定后开火。按发射编号核对直接命中、后续实扣与实际破坏，排除殉爆与脱落。 */
function firstShot(version) {
  const b = start(version), hits = [], broken = [], fire = [];
  b.onEvent = (kind, d, t) => {
    if (kind === 'fire' && d.p) fire.push(t);
    if (kind === 'hit' && d.attackerP && d.sourceId === 'cannon_heavy') hits.push(d);
    if (kind === 'break' && !d.p && !d.detached) broken.push(d);
  };
  b.aimScreen = [988, 499];
  for (let i = 1; i <= 300; i++) { b.keys.fire = i >= 18; debug.step(1 / 60); }
  assert.equal(fire.length, 1);
  assert(hits.length && hits[0].strike && hits[0].source === 'projectile');
  assert(hits.every(h => h.strike === hits[0].strike && h.damage > 0));
  assert(hits.slice(1).every(h => h.source === 'through'));
  assert.equal(new Set(hits.map(h => [h.layer, h.r, h.c].join())).size, hits.length);
  assert.deepEqual(hits.filter(h => h.broken).map(h => [h.r, h.c]),
    broken.filter(d => d.strike === hits[0].strike).map(d => [d.r, d.c]));
  assert(!b.e.dead && !b.ending, '第一发就越过了后续装填');
  return { fire, hits: hits.map(h => [h.id, h.damage, h.broken]) };
}
const now = firstShot(), prev = firstShot('prev');
assert.equal(now.hits.length, 3);
assert(now.hits.filter(h => h[2]).length >= 2);
assert.deepEqual(now.hits[0], prev.hits[0], '首件被额外增伤');
assert.deepEqual(now, firstShot('rules'));
assert.deepEqual(now, firstShot('v2'));
assert.deepEqual(now, firstShot('v3'));
assert.deepEqual(now, firstShot('v4'));
// motion 保持旧规则配当前视听，v3 单独保留上次验收的逐层破甲和混音。
for (const version of ['v2', 'v3', 'rules', 'prev', 'base']) assert.equal(start(version).trial.heavyPunch, false);
assert.equal(start('v3').trial.heavyImpact, true);
assert.equal(start('motion').trial.heavyPunch, true);
assert.equal(start().trial.heavyPunch, true);
assert.equal(start('v4').trial.heavyPunch, true);
assert.equal(start('v4').trial.heavyFlow, false);
assert.equal(start('motion').trial.heavyFlow, true);
assert.equal(start().trial.heavyFlow, true);
assert.deepEqual(prev, firstShot('motion'));
assert.equal(prev.hits.filter(h => h[2]).length, 1);

/** 大幅摆动后反向，旧速度先衰减；到达射界不能继续越界或上下抖动。 */
function turn(version) {
  const b = start(version), p = b.p, w = p.weapons.find(w => w.cell.id === 'cannon_heavy');
  const angle = () => p.elev[w.key];
  b.aimScreen = [880, 0];
  debug.step(0.1); const early = angle();
  debug.step(0.5); const before = angle();
  b.aimScreen = [580, 720];
  debug.step(0.1); const reversed = angle();
  debug.step(2); const stopped = angle();
  assert.equal(stopped, w.m.elev[0]);
  debug.step(0.2); assert.equal(stopped, angle());
  return { early, before, reversed };
}
const heavy = turn(), old = turn('prev');
assert(heavy.early > 0 && heavy.early < old.early / 2 && heavy.before < old.before);
assert(heavy.reversed > heavy.before && old.reversed < old.before);
assert.deepEqual(heavy, turn('rules'));
assert.deepEqual(old, turn('motion'));
// 三发连续对战。最后一发到达时敌车还有在途弹，留场和自动离场都不能让它改写战果。
function endOfVolley(version) {
  const b = start(version), rounds = [];
  b.onEvent = (kind, d, t) => { if (kind === 'fire' && d.p) rounds.push(t); };
  debug.step(1 / 60);
  for (let i = 1; i <= 960 && !b.ending; i++) {
    b.aimScreen = i < 345 ? [988, 499] : [1000, 538];
    b.keys.fire = i >= 18;
    debug.step(1 / 60);
  }
  assert.equal(rounds.length, 3);
  assert(b.e.dead && !b.p.dead && b.watching && !b.shots.length);
  const state = () => [b.t, b.p.dealt, b.e.dealt, b.p.taken, b.e.taken];
  const final = state();
  debug.step(0.8);
  assert.deepEqual(state(), final, '胜负后仍有在途伤害');
  return { rounds, final };
}
const volley = endOfVolley();
assert.deepEqual(endOfVolley('rules'), volley);
for (const version of ['v2', 'v3', 'v4']) {
  assert.deepEqual(endOfVolley(version), volley, '重炮顿帧改变了开火或判胜时点');
}
console.log('重炮试驾通过', { 同发实扣: now.hits, 上一版: prev.hits, 转向: heavy, 三炮: volley.rounds });