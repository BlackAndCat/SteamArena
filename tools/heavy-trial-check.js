/* 第二场重炮回归。用试驾原车、原种子和真实输入，既不注入伤害，也不把失去支撑的脱落算进贯穿。 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { SA, context } = loadGame(), debug = SA.Battle.debug;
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
assert.deepEqual(now, firstShot('v5'));
assert.deepEqual(now, firstShot('v6'));
assert.deepEqual(now, firstShot('v7'));
assert.deepEqual(now, firstShot('v8'));
// motion 保持旧规则配当前视听，v3 单独保留上次验收的逐层破甲和混音。
for (const version of ['v2', 'v3', 'rules', 'prev', 'base']) assert.equal(start(version).trial.heavyPunch, false);
assert.equal(start('v3').trial.heavyImpact, true);
assert.equal(start('motion').trial.heavyPunch, true);
assert.equal(start().trial.heavyPunch, true);
assert.equal(start('v4').trial.heavyPunch, true);
assert.equal(start('v4').trial.heavyFlow, false);
assert.equal(start('motion').trial.heavyFlow, true);
assert.equal(start().trial.heavyFlow, true);
assert.equal(start('v5').trial.heavyFlow, true);
// v6 至 v8 与默认组的时钟相同，方便只比较声画。两场都不改战斗内的装填数值。
for (const round of [1, 2]) {
  for (const version of [undefined, 'v8', 'v7', 'v6', 'v5', 'motion', 'base', 'rules']) {
    SA.CampUI.feelTrial(round, version);
    assert.equal(debug.B.trial.pace, !version || ['v6', 'v7', 'v8'].includes(version) ? 0.9 : 1);
    assert.equal(debug.B.trial.fieldAudio, !version || ['motion', 'v6', 'v7', 'v8'].includes(version));
    assert.equal(debug.B.trial.yardAudio, !version || ['motion', 'v7', 'v8'].includes(version));
    assert.equal(debug.B.trial.standAudio, !version || ['motion', 'v8'].includes(version));
    assert.equal(debug.B.trial.steelImpact, !version || version === 'motion');
  }
}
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
for (const version of ['v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8']) {
  assert.deepEqual(endOfVolley(version), volley, '重炮顿帧改变了开火或判胜时点');
}
console.log('重炮试驾通过', { 同发实扣: now.hits, 上一版: prev.hits, 转向: heavy, 三炮: volley.rounds });

// 只替换实际扬声器，运行正式的预载与声效分派。每个档位都应当有独立的开火和撞甲声。
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
for (const file of ['audio.js', 'battle-audio.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), context, { filename: file });
}
const loaded = new Set(), heard = [], tails = [];
SA.Audio.load = (names = []) => { for (const name of names) loaded.add(name); };
SA.Audio.ready = name => loaded.has(name);
SA.Audio.play = (name, o) => {
  heard.push([name, o.space]);
  if (o.tailOf) tails.push(o.tailOf);
  return { name, level: o.vol };
};
for (const [id, grade] of [['mg_s', 'mg'], ['cannon_s', 'light'], ['cannon_m', 'medium'], ['cannon_heavy', 'heavy']]) {
  loaded.clear();
  SA.CampUI.feelTrial(grade === 'heavy' ? 2 : 1);
  const audio = SA.BattleAudio.make({ getB: () => debug.B });
  const hit = { p: true, w: id, car: true, damage: 10 };
  audio.event('fire', { p: true, id });
  audio.event('impact', hit);
  audio.event('ricochet', {});
  audio.event('impact', { ...hit, armor: 'bounce' });
  const fire = grade === 'heavy' ? 'trial.blast' : 'trial.field.fire.' + grade;
  assert(heard.every(([, space]) => space > 0) && loaded.has('trial.stand.space') && loaded.has('trial.yard.tread'));
  assert.deepEqual(tails.splice(0), grade === 'mg' ? [] : [{ name: fire, level: 1 }]);
  assert(loaded.has('trial.stand.crowd') && loaded.has('trial.stand.cheer') && !loaded.has('trial.yard.space'));
  assert.deepEqual(heard.splice(0).map(([name]) => name), [fire, 'trial.steel.hit.' + grade, 'trial.steel.glance'], '车体实击、跳弹须各响一次');
  assert(!loaded.has('trial.stand.hit.' + grade) && !loaded.has('trial.field.hit.' + grade) && !loaded.has('trial.yard.hit.' + grade), '新旧撞击不应同时加载');
  assert(!loaded.has('trial.press') && loaded.has('trial.field.drive') === (grade === 'heavy'));
  for (const name of loaded) {
    for (let i = 0; i < SA.Audio.BANK[name].n; i++) assert(fs.existsSync(path.join(__dirname, '..', 'audio', SA.Audio.file(name, i))), name);
  }
  // 双方交错开火时只收本车那次发射的尾声。擦过、打空和下一次无对应发射的碰撞不重复压低。
  if (grade === 'medium') {
    audio.event('fire', { p: true, id });
    audio.event('fire', { p: false, id });
    audio.event('impact', hit);
    audio.event('impact', hit);
    assert.deepEqual(tails.splice(0), [{ name: fire, level: 1 }]);
    audio.event('fire', { p: true, id });
    audio.event('impact', { ...hit, car: false });
    audio.event('impact', hit);
    assert.equal(tails.length, 0);
    heard.length = 0;
  }
  // 同一发遇到解码失败时仍有反馈，不能意外叠上旧的高音敲击声。
  loaded.delete('trial.steel.hit.' + grade);
  audio.event('impact', { ...hit, armor: 'stop' });
  assert.deepEqual(heard.splice(0).map(([name]) => name), [grade === 'heavy' ? 'trial.burst' : 'hit.thud']);
  loaded.clear();
  SA.CampUI.feelTrial(grade === 'heavy' ? 2 : 1, 'v8');
  const stands = SA.BattleAudio.make({ getB: () => debug.B });
  stands.event('fire', { p: true, id });
  stands.event('impact', hit);
  stands.event('break', { detached: false });
  assert(loaded.has('trial.stand.space') && ![...loaded].some(n => n.startsWith('trial.steel.')));
  assert.deepEqual(heard.splice(0).map(([name]) => name), [fire, 'trial.stand.hit.' + grade, 'trial.yard.tear', 'trial.stand.cheer']);
  assert.deepEqual(tails.splice(0), grade === 'mg' ? [] : [{ name: fire, level: 1 }]);
  loaded.clear();
  SA.CampUI.feelTrial(grade === 'heavy' ? 2 : 1, 'v7');
  const previous = SA.BattleAudio.make({ getB: () => debug.B });
  previous.event('fire', { p: true, id });
  previous.event('impact', hit);
  assert(loaded.has('trial.yard.space') && ![...loaded].some(name => name.startsWith('trial.stand.')));
  assert.deepEqual(heard.splice(0).map(([name]) => name), [fire, 'trial.yard.hit.' + grade]);
  assert.equal(tails.length, 0);
  loaded.clear();
  SA.CampUI.feelTrial(grade === 'heavy' ? 2 : 1, 'v6');
  const old = SA.BattleAudio.make({ getB: () => debug.B });
  old.event('fire', { p: true, id });
  old.event('impact', hit);
  assert.deepEqual(heard.splice(0), [[fire, false], ['trial.field.hit.' + grade, false]]);
  assert(![...loaded].some(name => /^trial\.(yard|stand|steel)\./.test(name)));
}
loaded.clear();
start('v5');
assert(loaded.has('trial.press') && ![...loaded].some(name => /^trial\.(field|yard|stand|steel)\./.test(name)));
// 用同一辆车切换地速。模拟无输入的滑行、反转、掉链子和留场，确认独立的两路履带安静收尾。
context.setInterval = () => 1;
context.clearInterval = () => {};
const loops = new Map();
SA.Audio.loop = (name, key, options) => loops.set(key, { name, ...options });
SA.Audio.stop = key => loops.delete(key);
SA.CampUI.feelTrial(1);
const battle = debug.B, drive = SA.BattleAudio.make({ getB: () => battle });
function roll(speed) {
  battle.p.vx = speed;
  drive.tick(1 / 60);
  return loops.get('bt-trk-p');
}
assert.equal(roll(0), undefined);
assert.equal(loops.get('bt-crowd').vol, 1);
// 两车接触与模块损坏分开。空撞只给车架声，脱落只给散件声，实断才有连续拉扯。
drive.event('ram', { ma: 4, mb: 3, speed: 18, force: 0, soft: true });
drive.event('ram', { ma: 7, mb: 5, speed: 120, force: 0.8 });
assert.deepEqual(heard.splice(0).map(([name]) => name), ['trial.steel.bump', 'trial.steel.ram']);
drive.event('break', { detached: true });
assert.deepEqual(heard.map(([name]) => name), ['trial.field.debris']);
assert(!heard.some(([name]) => name === 'trial.stand.cheer'));
// 一发破坏多件再终结，观众只响应一次。看台的底声始终存在，并从短暂的退让中平滑恢复。
drive.event('break', { p: false });
drive.event('pierce', { broken: true });
drive.event('break', { p: false });
drive.event('pierce', { broken: true });
drive.event('break', { p: false });
assert.equal(heard.filter(([name]) => name === 'trial.steel.tear').length, 1);
assert.equal(heard.filter(([name]) => name === 'trial.steel.split').length, 2);
assert.equal(SA.Audio.BANK['trial.steel.tear'].bus, 'sfx');
// 两发相邻的炮弹各响一次，同发的后件不重启长声。车体断件则按同一结算时刻合并。
for (const strike of [7, 7, 8, 8]) drive.event('break', { p: false, strike });
assert.equal(heard.filter(([name]) => name === 'trial.steel.tear').length, 3);
drive.event('crush', { force: 1 });
drive.event('final', { disarmed: true });
assert.equal(heard.filter(([name]) => name === 'trial.stand.cheer').length, 1);
roll(0);
const dip = loops.get('bt-crowd').vol;
assert(dip > 0.5 && dip < 1);
for (let i = 0; i < 90; i++) roll(0);
assert(loops.get('bt-crowd').vol > 0.99);
const slow = roll(20), fast = roll(90);
assert.equal(slow.name, 'trial.yard.tread');
assert(fast.rate > slow.rate && fast.vol > slow.vol && fast.lp > slow.lp);
assert.deepEqual(roll(-90), fast);
battle.e.vx = 90;
roll(0);
assert(loops.get('bt-trk-e').vol < fast.vol && !loops.has('bt-trk-p'));
battle.p.thrown = true;
assert.equal(roll(51), undefined);
battle.p.thrown = false;
battle.p.speed = 0;
assert.equal(roll(51), undefined);
battle.watching = true;
roll(0);
assert(!loops.has('bt-trk-e') && !loops.has('bt-trk-roll'));
drive.stop();
assert(!loops.size);
console.log('试驾音效通过，四档开火与撞甲、轻碰、重撞、撕裂、看台反应、场地余响、掉链子、滑行、停车和旧版隔离均正确。');
