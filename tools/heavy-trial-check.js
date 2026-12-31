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
  assert.equal(!!b.pierced, hits.filter(h => h.broken).length >= 2, '同发实碎两件才记贯穿');
  assert(!b.e.dead && !b.ending, '第一发就越过了后续装填');
  return { fire, hits: hits.map(h => [h.id, h.damage, h.broken]) };
}
const now = firstShot(), prev = firstShot('prev');
// 消耗首件实际耐久后，剩余预算不够再击穿薄甲。
assert.equal(now.hits.length, 2);
assert.deepEqual(now.hits[0], ['armor', 80, true]);
assert.equal(now.hits[1][0], 'plate');
assert(Math.abs(now.hits[1][1] - 31.952) < 1e-8 && !now.hits[1][2]);
assert.deepEqual(now.hits[0], prev.hits[0], '首件被额外增伤');
assert.deepEqual(now, firstShot('rules'));
assert.deepEqual(now, firstShot('v2'));
assert.deepEqual(now, firstShot('v3'));
assert.deepEqual(now, firstShot('v4'));
assert.deepEqual(now, firstShot('v5'));
assert.deepEqual(now, firstShot('v6'));
assert.deepEqual(now, firstShot('v7'));
assert.deepEqual(now, firstShot('v8'));
assert.deepEqual(now, firstShot('v9'));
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
// v6 至 v9 与默认组的时钟相同。只有默认双场启用新看台、白旗及车身破坏规则。
for (const round of [1, 2]) {
  for (const version of [undefined, 'v9', 'v8', 'v7', 'v6', 'v5', 'motion', 'base', 'rules']) {
    SA.CampUI.feelTrial(round, version);
    assert.equal(debug.B.trial.pace, !version || ['v6', 'v7', 'v8', 'v9'].includes(version) ? 0.9 : 1);
    assert.equal(debug.B.trial.fieldAudio, !version || ['motion', 'v6', 'v7', 'v8', 'v9'].includes(version));
    assert.equal(debug.B.trial.yardAudio, !version || ['motion', 'v7', 'v8', 'v9'].includes(version));
    assert.equal(debug.B.trial.standAudio, !version || ['motion', 'v8', 'v9'].includes(version));
    assert.equal(debug.B.trial.steelImpact, !version || version === 'motion' || version === 'v9');
    assert.equal(debug.B.trial.arenaShow, !version);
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
  const b = start(version), rounds = [], cheers = [];
  b.onEvent = (kind, d, t) => {
    if (kind === 'fire' && d.p) rounds.push(t);
    if (kind === 'ovation') cheers.push([d.broken, d.damage, d.tips]);
  };
  debug.step(1 / 60);
  let inbound = false;
  for (let i = 1; i <= 960 && !b.ending; i++) {
    // 先扫上层甲片，再击中水罐和锅炉。旧的第二个瞄点已能直接击毁驾驶舱。
    b.aimScreen = i < 345 ? [988, 480] : [1000, i < 620 ? 525 : 520];
    b.keys.fire = i >= 36;
    inbound = b.shots.some(sh => sh.from === b.e && !sh.done && !sh.delay);
    debug.step(1 / 60);
  }
  assert.equal(rounds.length, 3);
  assert(inbound, '终结前一帧没有敌方在途弹');
  assert(b.e.dead && !b.p.dead && b.watching && !b.shots.length);
  // 同时核对终结弹的击破数、实扣与彩头，避免仅对上总额却混入前两发的战果。
  assert.deepEqual(cheers, !version || ['v10', 'v11', 'v12', 'v13', 'v14', 'v15'].includes(version) ? [[5, 290, 138]] : []);
  const state = () => [b.t, b.p.dealt, b.e.dealt, b.p.taken, b.e.taken];
  const final = state();
  debug.step(0.8);
  assert.deepEqual(state(), final, '胜负后仍有在途伤害');
  return { rounds, final };
}
const volley = endOfVolley();
assert.deepEqual(endOfVolley('rules'), volley);
for (const version of ['v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10', 'v11', 'v12', 'v13', 'v14', 'v15']) {
  assert.deepEqual(endOfVolley(version), volley, '重炮顿帧改变了开火或判胜时点');
}
console.log('重炮试驾通过', { 同发实扣: now.hits, 上一版: prev.hits, 转向: heavy, 三炮: volley.rounds });

// 用固定步长驱动试驾的真实布局、准星和弹道。擦过车顶只报一次，真正落在后件上与高空越过都不报。
function arenaShot(y, version) {
  const b = start(version), events = [];
  b.onEvent = (type, data) => { if (type !== 'systems') events.push({ type, ...data }); };
  b.aimScreen = [988, y];
  debug.step(0.3); b.keys.fire = true; debug.step(4.7); b.keys.fire = false;
  return { b, events };
}
const skim = arenaShot(448).events.filter(e => e.type === 'nearMiss' && e.p);
assert.equal(skim.length, 1);
assert(skim[0].clearance > 0 && skim[0].clearance < SA.K.CELL);
for (const y of [380, 456]) assert(!arenaShot(y).events.some(e => e.type === 'nearMiss' && e.p));
assert(!arenaShot(448, 'v9').events.some(e => e.type === 'nearMiss'));

// 原图在中炮挂有旧装填机。现行挂载表不允许该组合，组车时只留下钢甲上的测距仪，不能污染原图。
const design = () => Array.from(SA.STAGE_CARS.records['1:3'].cells.filter(a => a[0] === 1), a => a[3]);
assert.deepEqual(design(), ['rangefinder', 'autoloader']);
for (const version of [undefined, 'v9']) {
  const { e } = start(version);
  let mounts = 0, bodyHp = 0, sideHp = 0;
  SA.V.each(e.v, (m, r, c, layer) => {
    if (layer !== 'side') { bodyHp += SA.V.maxHp(m); return; }
    const chosen = debug.targetAt('e', ...debug.cellCenter('e', r, c, layer));
    assert.equal(chosen.layer, 'body');
    assert.equal(e.occ[r][c].cell, e.v.body[chosen.r][chosen.c]);
    assert.equal(m.id, 'rangefinder');
    assert.deepEqual([r, c, chosen.r, chosen.c], [8, 14, 7, 14]);
    mounts++; sideHp += SA.V.maxHp(m);
  });
  assert.equal(mounts, 1);
  assert(!e.v.side[9][14] && !e.occS[9][14]);
  assert.deepEqual(design(), ['rangefinder', 'autoloader']);
  assert.equal(e.startHp, bodyHp + (version ? sideHp : 0));
}
const { b: pierced, events: chain } = arenaShot(480);
const flat = chain.filter(e => e.type === 'flatten' && !e.p);
assert.equal(flat.length, 1);
assert(flat.every(e => !pierced.e.occ[e.r][e.c] && pierced.e.v.body[e.r][e.c].hp === 0));
// 薄甲受到贯穿损伤但未破，不重复计算首件耐久，也不应触发多件击破。
assert(Math.abs(pierced.p.dealt - (80 + 31.952)) < 1e-8);
assert.equal(pierced.p.events.destroyed, 1);
assert(!chain.some(e => e.type === 'salvo'));
// 母甲击碎后测距仪同步失效，不单独产生伤害、脱落和破坏事件。
assert.equal(pierced.e.v.side[8][14].hp, 0);
assert(!pierced.e.occS[8][14] && !chain.some(e => e.layer === 'side'));
// 继续瞄向锅炉与下方支点，已破甲片的残架脱落不能再计破坏。
pierced.keys.fire = true; debug.step(0.75); pierced.aimScreen = [1000, 530]; debug.step(9);
const falling = chain.filter(e => e.type === 'flatten' && e.loose);
assert.deepEqual(falling.map(e => e.id), ['plate']);
assert(!pierced.e.occ[falling[0].r][falling[0].c] && pierced.e.dead);
assert.equal(chain.filter(e => e.type === 'break' && !e.p && e.id === 'tank_s').length, 1);
assert.equal(chain.filter(e => e.type === 'break' && !e.p && e.r === falling[0].r && e.c === falling[0].c).length, 1);
assert.deepEqual(chain.filter(e => e.type === 'salvo').map(e => [e.broken, e.damage]), [[4, 299]]);
assert.equal(pierced.tips, 130);

const { b: offer, events: flag } = arenaShot(547);
const gun = flag.find(e => e.type === 'hit' && e.id === 'cannon_m' && e.attackerP);
assert(gun.broken && !offer.e.occS[gun.r][gun.c] && !offer.e.v.side[gun.r][gun.c]);
assert(!flag.some(e => e.layer === 'side'));
debug.step(0.6);
assert.equal(offer.surrender, 'asked');
const offeredAt = offer.t, shots = offer.e.events.fire;
offer.keys.left = true; debug.step(1.5);
assert(offer.t > offeredAt && offer.p.vx < 0 && !offer.frozen && !offer.e.fireHeld);
assert.equal(offer.e.events.fire, shots);
assert(SA.Battle.acceptSurrender() && !SA.Battle.acceptSurrender());
assert.equal(offer.ending, 5.5);
assert.equal(offer.tips, 59); // 迫降弹实扣 122.112。
assert.deepEqual(flag.filter(e => e.type === 'ovation').map(e => e.strike), [gun.strike]);
debug.step(4.9);
assert(!offer.done && offer.ending < 0.1);
debug.step(0.1);
assert(offer.done);

// 敌方机枪按战役耐久加强后，先用两次冲撞和点射削弱它们。只改第三次倒车距离，
// 同一门机枪余血不足两点，短冲仅打坏，长冲才压掉残架。判压毁看冲击，不能只看实扣。
function ramFinish(restart) {
  SA.CampUI.feelTrial(1);
  const ram = debug.B, crushed = [], blows = [];
  ram.onEvent = (type, d) => {
    if (type === 'flatten') crushed.push(d);
    if (type === 'hit' && d.broken && d.source === 'melee' && !d.p) blows.push(d);
  };
  for (let i = 0; i < 1300 && !ram.surrender && !ram.ending; i++) {
    // 先扫下排，再跟着上排机枪瞄。两次对照只改变第三次起步时刻，最后统一刹车避免把敌车顶翻。
    if (ram.t < 6.36) ram.aimScreen = [987, 566];
    else {
      const [x, y] = debug.cellCenter('e', 8, 15);
      ram.aimScreen = [(x - ram.cam.x) * ram.cam.z, (y - ram.cam.y) * ram.cam.z - 12];
    }
    ram.keys.right = (ram.t >= 0.03 && ram.t < 5.65) || (ram.t >= 7.25 && ram.t < 10.45)
      || (ram.t >= restart && ram.t < 16.52);
    ram.keys.left = ram.t >= 5.65 && !ram.keys.right;
    ram.keys.fire = ram.t >= 0.3 && ram.t < 9.15;
    debug.step(1 / 60);
  }
  return { ram, crushed, blows };
}
const tap = ramFinish(11.1), weak = tap.blows[0];
assert.equal(tap.blows.length, 1);
assert(weak.id === 'mg_s' && weak.damage < 2 && tap.ram.e.occ[weak.r][weak.c].cell.hp === 0);
assert.equal(tap.crushed.length, 0);
const hit = ramFinish(12.6);
assert.equal(hit.blows.length, 2);
assert(hit.blows.some(d => d.r === weak.r && d.c === weak.c && d.damage === weak.damage));
assert.equal(hit.crushed.length, 2);
assert(hit.crushed.every(d => d.ram && !d.p && !hit.ram.e.occ[d.r][d.c]));
assert(SA.Battle.acceptSurrender() && !hit.ram.tips);

// 机枪慢慢拆掉两门武器也可以赢，但不会因为累计伤害高就冒领重炮终结奖。
SA.CampUI.feelTrial(1);
const mg = debug.B, bounces = [];
// 从实际对射收集跳弹。音效分派需要原弹武器、射手和来源，才能与溅射区分。
mg.onEvent = (type, d) => { if (type === 'ricochet') bounces.push(d); };
mg.aimScreen = [988, 550]; debug.step(0.3); mg.keys.fire = true;
for (let i = 0; i < 2100 && !mg.surrender; i++) debug.step(1 / 60);
assert(mg.p.events.fire > 40 && mg.surrender === 'asked' && !mg.e.weapons.length);
assert(bounces.some(d => d.w === 'mg_s' && typeof d.p === 'boolean' && d.source === 'projectile'));
assert(SA.Battle.acceptSurrender() && !mg.tips);

// 只替换实际扬声器，运行正式的预载与声效分派。v10 对照每档保留独立的开火和撞甲声。
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
for (const file of ['audio.js', 'battle-audio.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), context, { filename: file });
}
const loaded = new Set(), heard = [], tails = [];
SA.Audio.load = (names = []) => { for (const name of names) loaded.add(name); };
SA.Audio.ready = name => loaded.has(name);
// 留场胜利音直接播放，不传空间参数。
SA.Audio.play = (name, o = {}) => {
  heard.push([name, o.space]);
  if (o.tailOf) tails.push(o.tailOf);
  return { name, level: o.vol };
};
for (const [id, grade] of [['mg_s', 'mg'], ['cannon_s', 'light'], ['cannon_m', 'medium'], ['cannon_heavy', 'heavy']]) {
  loaded.clear();
  SA.CampUI.feelTrial(grade === 'heavy' ? 2 : 1, 'v10');
  const audio = SA.BattleAudio.make({ getB: () => debug.B });
  const hit = { p: true, w: id, car: true, damage: 10 };
  audio.event('fire', { p: true, id });
  audio.event('impact', hit);
  audio.event('ricochet', {});
  audio.event('impact', { ...hit, armor: 'bounce' });
  const fire = grade === 'heavy' ? 'trial.blast' : 'trial.field.fire.' + grade;
  assert(heard.every(([, space]) => space > 0) && loaded.has('trial.stand.space') && loaded.has('trial.yard.tread'));
  assert.deepEqual(tails.splice(0), grade === 'mg' ? [] : [{ name: fire, level: 1 }]);
  assert(loaded.has('trial.stand.crowd') && !loaded.has('trial.stand.cheer') && !loaded.has('trial.yard.space'));
  assert(loaded.has('trial.crowd.gasp') && loaded.has('trial.crowd.miss'));
  assert(![...loaded].some(name => /^trial\.crowd\.(alley|qual)\./.test(name)));
  for (const cue of ['win', 'salute', 'roar']) assert.equal(loaded.has('trial.crowd.' + cue), grade === 'heavy');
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
  SA.CampUI.feelTrial(grade === 'heavy' ? 2 : 1, 'v9');
  assert(loaded.has('trial.stand.cheer') && loaded.has('trial.steel.hit.' + grade));
  assert(![...loaded].some(n => n.startsWith('trial.crowd.')));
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
assert(loaded.has('trial.press') && ![...loaded].some(name => /^trial\.(field|yard|stand|steel|crowd)\./.test(name)));
// 用同一辆车切换地速。模拟无输入的滑行、反转、掉链子和留场，确认独立的两路履带安静收尾。
context.setInterval = () => 1;
context.clearInterval = () => {};
const loops = new Map();
SA.Audio.loop = (name, key, options) => loops.set(key, { name, ...options });
SA.Audio.stop = key => loops.delete(key);
SA.CampUI.feelTrial(1, 'v9');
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

// 实扣、真破件和同发多层命中分级响应。一次激动还未消退时只允许更强的事件抢先。
const show = start('v10'), audience = SA.BattleAudio.make({ getB: () => show });
const heardCrowd = () => heard.splice(0).map(([name]) => name).filter(name => name.startsWith('trial.crowd.'));
heard.length = 0;
audience.event('hit', { p: false, attackerP: true, sourceId: 'mg_s', damage: 1 });
audience.event('break', { p: false, id: 'armor', detached: true });
audience.tick(0.32);
assert.deepEqual(heardCrowd(), []);
for (const [type, data, name] of [['break', { id: 'armor', p: false }, 'gasp'], ['nearMiss', skim[0], 'miss'],
  ['salvo', { broken: 3 }, 'roar'], ['ovation', { tips: 81 }, 'win']]) {
  audience.event(type, data);
  audience.event(type, data);
  audience.tick(0.32);
  assert.deepEqual(heardCrowd(), ['trial.crowd.' + name]);
}
audience.event('break', { p: false, id: 'cannon_m' });
audience.tick(0.3);
assert.deepEqual(heardCrowd(), []);
audience.stop();

// v11 复用留场与计分，改为从胜负状态独立取声。
// 两处场地分别加载，首场无需远看台声部，第二场不取街头口哨。双方都可触发喝彩。
function standsAt(round, version) {
  loaded.clear();
  SA.CampUI.feelTrial(round, version);
  const b = debug.B, scene = round === 1 ? 'alley' : 'qual';
  assert.equal(b.opts.scene, scene);
  assert(loaded.has('trial.crowd.' + scene + '.cheer'));
  assert(!loaded.has('trial.crowd.win') && !loaded.has('trial.stand.cheer'));
  assert.equal(loaded.has('trial.stand.crowd'), round === 2);
  assert.equal(loaded.has('trial.crowd.alley.whistle'), round === 1);
  assert.equal(loaded.has('trial.crowd.roar'), round === 2);
  for (const name of loaded) {
    assert(!name.startsWith(round === 1 ? 'trial.crowd.qual.' : 'trial.crowd.alley.'));
    for (let i = 0; i < SA.Audio.BANK[name].n; i++) assert(fs.existsSync(path.join(__dirname, '..', 'audio', SA.Audio.file(name, i))), name);
  }
  const audio = SA.BattleAudio.make({ getB: () => b });
  heard.length = 0;
  return { b, audio };
}

// v13 只保留旧履带，观众和战斗时钟不变。新组预载的每个变体也由 standsAt 核实文件。
for (const round of [1, 2]) {
  const old = standsAt(round, 'v13');
  assert(old.b.trial.risingCrowd && old.b.trial.pace === 0.9 && loaded.has('trial.yard.tread'));
  assert(![...loaded].some(name => name.startsWith('trial.track.')));
  const { b, audio } = standsAt(round, 'v14'), p = b.p;
  assert(b.trial.steamTracks && !loaded.has('trial.yard.tread') && !loaded.has('trial.track.knock'));
  for (const cue of ['chuff', 'roll', 'link']) assert(loaded.has('trial.track.' + cue));
  // 原地起步的两口蒸汽跟随锅炉倒计时复位，不会每帧响，也不会提前滚动。
  const ticks = n => { for (let i = 0; i < n; i++) audio.tick(1 / 60); };
  const sounds = () => heard.splice(0).map(([name]) => name);
  Object.assign(p, { dir: 1, spooling: true, driveAvailableKw: 60 });
  for (const t of [0.2, 0.19, 0.1, 0.2, 0.18]) { p.chuffT = t; ticks(1); }
  assert.deepEqual(sounds(), ['trial.track.chuff', 'trial.track.chuff']);
  assert(!loops.has('bt-trk-p') && !loops.has('bt-eng-run'));
  p.spooling = false;
  p.vx = 30; ticks(60);
  const slow = loops.get('bt-trk-p'), first = sounds();
  p.vx = 90; ticks(60);
  const fast = loops.get('bt-trk-p'), next = sounds();
  assert.equal(slow.name, 'trial.track.roll');
  assert(fast.rate / slow.rate < 1.15 && fast.vol > slow.vol);
  assert.equal(first.filter(n => n === 'trial.track.link').length, 2);
  assert.equal(next.filter(n => n === 'trial.track.link').length, 6);
  assert(next.filter(n => n === 'trial.track.chuff').length > first.filter(n => n === 'trial.track.chuff').length);
  // 同等路程滑行和倒车的链板数相同，只有主动倒车有做功声。断带或留场，两边都须静下来。
  p.dir = 0; ticks(20);
  assert.deepEqual(sounds(), ['trial.track.link', 'trial.track.link']);
  p.dir = -1; p.vx = -90; ticks(20);
  const reverse = sounds();
  assert(reverse.includes('trial.track.chuff') && reverse.filter(n => n === 'trial.track.link').length === 2);
  p.thrown = true; ticks(30);
  assert(!loops.has('bt-trk-p') && !sounds().length);
  b.e.vx = 90; ticks(1);
  assert(loops.get('bt-trk-e').vol < fast.vol);
  b.watching = true; ticks(30);
  assert(!loops.has('bt-trk-e') && !sounds().length);
  audio.stop();
  assert(!loops.size);
}

// v15 两场柴油机在发力时逐拍作响。整段起步、加速和滑行不启动怠速、滚压或排气循环。
for (const round of [1, 2]) {
  const { b, audio } = standsAt(round, 'v15'), p = b.p;
  assert(b.trial.dieselTracks && !b.trial.steamTracks && b.trial.risingCrowd);
  assert.deepEqual([...loaded].filter(n => n.startsWith('trial.track.')).sort(), ['trial.track.knock', 'trial.track.link']);
  assert(!loaded.has('trial.yard.tread'));
  function listen(frames) {
    for (let i = 0; i < frames; i++) {
      audio.tick(1 / 60);
      assert.deepEqual([...loops.keys()].filter(k => /^bt-(eng|trk)/.test(k)), []);
    }
    return heard.splice(0).map(([name]) => name);
  }
  const knocks = names => names.filter(n => n === 'trial.track.knock').length;
  assert.deepEqual(listen(30), []);
  Object.assign(p, { dir: 1, spooling: true, driveAvailableKw: 60 });
  assert.deepEqual(listen(24), ['trial.track.knock', 'trial.track.knock']);
  p.spooling = false;
  p.vx = 20; const slow = listen(60);
  p.vx = 120; const fast = listen(60);
  assert(knocks(slow) >= 3 && knocks(fast) > knocks(slow));
  assert(![...slow, ...fast].includes('trial.track.chuff'));
  p.dir = 0;
  assert.deepEqual(listen(15), ['trial.track.link', 'trial.track.link']);
  p.dir = -1; p.vx = -90;
  assert(knocks(listen(30)) >= 2);
  p.thrown = true;
  assert.deepEqual(listen(30), []);
  b.watching = true; p.thrown = false;
  assert.deepEqual(listen(30), []);
  audio.stop();
}

// 同一台车在短停、倒车和暂停后都沿用热机。静置时间从停稳开始算，滑行不消耗四秒。
for (const round of [1, 2]) {
  const { b, audio } = standsAt(round), p = b.p;
  const tone = round === 1 ? 'trial.track.knock' : 'trial.track.high';
  assert(b.trial.dieselIdle && b.trial.dieselTracks && !loaded.has('trial.track.roll'));
  const idle = () => loops.get('bt-trk-p');
  function run(frames) {
    for (let i = 0; i < frames; i++) audio.tick(b.trial.pace / 60);
    return heard.splice(0).map(([name]) => name).filter(n => n !== 'trial.track.link');
  }
  assert.deepEqual(run(60), []);
  assert(!idle());
  Object.assign(p, { dir: 1, spooling: true, driveAvailableKw: 60 });
  assert.deepEqual(run(24), [tone, tone]);
  assert.equal(idle().name, 'trial.track.idle');
  Object.assign(p, { spooling: false, vx: 90 });
  assert(run(100).includes(tone));
  assert.deepEqual(run(180), [], '持续行驶不重复冷启动');
  const moving = idle().vol;
  p.dir = 0;
  run(120);
  p.vx = 0;
  run(165);
  assert(idle().vol < moving);
  p.dir = -1; p.vx = -40;
  assert.deepEqual(run(60), [], '短停倒车不再点火');
  audio.stop();
  assert(!idle());
  assert.deepEqual(run(60), [], '恢复战斗后不重新点火');
  assert(idle());
  p.dir = p.vx = 0;
  run(245);
  assert(!idle());
  // 低档车沿用相同的启动规则，音色由车上履带决定。
  SA.V.each(p.v, cell => { if (cell.id === 'track') cell.mt = 1; });
  p.dir = 1; p.spooling = true;
  assert.deepEqual(run(1), ['trial.track.low']);
  p.thrown = true;
  assert.deepEqual(run(30), []);
  assert(!idle());
  audio.stop();
}

// 原车固定种子从开火跑到留场，直接用战斗事件总线喂给与画面相同的观众入口。
// 不注入胜负：机枪耗掉武器后接受白旗、重炮一击逼降、静止挨打判负都应当有收场。
for (const [round, y, cue] of [[1, 543, 'alley.cheer'], [2, 547, 'qual.wave'], [1, 0, 'alley.cheer']]) {
  const { b, audio } = standsAt(round);
  b.onEvent = audio.observe;
  b.aimScreen = [988, y];
  debug.step(0.3);
  b.keys.fire = !!y;
  for (let i = 0; i < 6100 && !b.watching; i++) {
    debug.step(1 / 60);
    if (b.surrender === 'asked') SA.Battle.acceptSurrender();
    if (!b.watching) audio.tick(1 / 60);
  }
  assert(b.watching && (y ? b.e.dead && !b.p.dead : b.p.dead && b.timeout));
  assert.equal(b.tips, round === 2 ? offer.tips : 0);
  heard.length = 0;
  audio.tick(0.25);
  assert.deepEqual(heardCrowd(), ['trial.crowd.' + cue]);
  audio.stop();
  audio.tick(0.9);
  assert.deepEqual(heardCrowd(), [], '离场不得补播排队中的响应');
  audio.stop();
}

// 单测让表现随机数可控。双方的跳弹不能串在一起；命中打穿会打断起哄，反复受阻才有人笑。
const soundMath = vm.runInContext('Math', context), random = soundMath.random;
soundMath.random = () => 0;
for (const round of [1, 2]) {
  const { b, audio } = standsAt(round);
  const block = (p, armor = 'stop') => audio.observe('impact', { w: 'mg_s', p, armor, car: true, damage: 1 });
  block(true); block(true); block(false); block(false);
  audio.tick(0.32);
  assert.deepEqual(heardCrowd(), []);
  block(false, 'through'); block(false); block(false, 'bounce');
  audio.tick(0.32);
  assert.deepEqual(heardCrowd(), []);
  block(false); block(false);
  audio.tick(0.32); audio.tick(0.54);
  assert.deepEqual(heardCrowd(), round === 1 ? ['trial.crowd.alley.laugh', 'trial.crowd.alley.whistle'] : ['trial.crowd.qual.boo']);
  audio.observe('nearMiss', { p: false, clearance: 3 });
  audio.tick(0.18);
  assert.deepEqual(heardCrowd(), [round === 1 ? 'trial.crowd.alley.miss' : 'trial.crowd.miss']);
  for (const id of ['armor', 'plate', 'track']) audio.observe('hit', { p: true, id, damage: 59, broken: true });
  audio.tick(0.33);
  assert.deepEqual(heardCrowd(), [round === 1 ? 'trial.crowd.alley.cheer' : 'trial.crowd.roar']);
  b.p.dead = b.watching = true;
  audio.tick(0.32); audio.tick(0.65);
  const finish = heardCrowd();
  assert.equal(finish[0], round === 1 ? 'trial.crowd.alley.cheer' : 'trial.crowd.qual.cheer');
  assert.equal(finish.filter(n => n.endsWith('.chant')).length, 1);
  assert(!finish.some(n => n.endsWith('.whistle')));
  audio.stop();
}
// 生产帧序先播画面再判胜负。双方致命伤都要跨过这一帧，直接进终局长欢呼，不能先出短声或丢失最后一击。
for (const loser of ['p', 'e']) {
  const { b, audio } = standsAt(2);
  audio.observe('hit', { p: loser === 'p', id: 'cockpit_pair', damage: 150, broken: true });
  b[loser].dead = true;
  audio.tick(1 / 60);
  assert.deepEqual(heardCrowd(), []);
  b.watching = true;
  b.ending = 5.5;
  audio.tick(0.3);
  assert.deepEqual(heardCrowd(), ['trial.crowd.qual.wave']);
  audio.stop();
}
// 致命撞击也要跨过判定帧。先惊呼，再接终局长欢呼，不夹进普通撞击的短喝彩。
{
  const { b, audio } = standsAt(2);
  audio.observe('hit', { id: 'cockpit_pair', damage: 95, broken: true, source: 'melee' });
  audio.event('ram', { force: 0.78, ma: 6, mb: 4, speed: 117 });
  b.e.dead = true;
  audio.tick(1 / 60);
  assert.deepEqual(heardCrowd(), []);
  b.watching = true;
  b.ending = 5.5;
  audio.tick(0.18); audio.tick(0.36);
  assert.deepEqual(heardCrowd(), ['trial.crowd.qual.intake', 'trial.crowd.qual.wave']);
  audio.stop();
}
// v12 保留各档出膛声，装甲接触仅取枪弹或炮弹。普通命中、挡住和跳弹都只播一次；溅射不补炮。
for (const round of [1, 2]) {
  const { audio } = standsAt(round);
  const bank = 'trial.crowd.' + (round === 1 ? 'alley.' : 'qual.');
  assert(loaded.has(bank + 'intake') && loaded.has('trial.steel.bullet') && loaded.has('trial.steel.shell'));
  assert(![...loaded].some(name => /^trial\.steel\.(hit\.|glance)/.test(name)));
  for (const w of ['mg_s', 'cannon_s', 'cannon_m', 'cannon_heavy']) {
    const cue = w === 'mg_s' ? 'trial.steel.bullet' : 'trial.steel.shell';
    for (const armor of ['through', 'stop', 'bounce']) {
      const d = { car: true, p: round === 1, w, armor };
      if (armor === 'bounce') audio.event('ricochet', { ...d, source: 'projectile' });
      audio.event('impact', d);
      assert.deepEqual(heard.splice(0).map(([name]) => name), [cue]);
    }
    audio.event('ricochet', { w, source: 'splash' });
    assert.equal(heard.length, 0);
  }
  // 和实际画面一样，原始通知先到，随后才收到换算了车重、相对速度的接触力度。
  function crash(force, soft = false) {
    const d = { ma: 6, mb: 3, speed: 94, soft };
    audio.observe('ram', d);
    audio.event('ram', { ...d, force });
  }
  crash(0, true); crash(0.21); audio.tick(0.34);
  assert.deepEqual(heardCrowd(), []);
  crash(0.42); audio.tick(0.19);
  assert.deepEqual(heardCrowd(), [bank + 'intake']);
  audio.tick(2.5); // 与下一次独立重撞间隔超过观众对上一次碰撞的记忆。
  assert.deepEqual(heardCrowd(), [], '未破件的中等碰撞只需惊呼');
  crash(0.36); crash(0.6); crash(0.44);
  audio.tick(0.18);
  assert.deepEqual(heardCrowd(), [bank + 'intake']);
  audio.tick(0.36);
  assert.deepEqual(heardCrowd(), [bank + 'cheer'], '重撞即使没有实扣也应有人喝彩');
  audio.stop();
  audio.tick(1);
  assert.deepEqual(heardCrowd(), [], '清场后不能接着起哄');
  // 同等力度撞断一件后，看台会从局部声升级为整片欢呼。
  audio.tick(3.2);
  audio.observe('hit', { id: 'armor', damage: 10, broken: true, source: 'melee' });
  crash(0.6);
  audio.tick(0.18); audio.tick(0.36);
  assert.deepEqual(heardCrowd(), [bank + 'intake', round === 1 ? bank + 'cheer' : 'trial.crowd.roar']);
  audio.stop();

  loaded.clear();
  SA.CampUI.feelTrial(round, 'v11');
  assert(loaded.has(bank + 'cheer') && !loaded.has(bank + 'intake'));
  assert(loaded.has('trial.steel.hit.mg') && loaded.has('trial.steel.glance'));
  assert(!loaded.has('trial.steel.bullet') && !loaded.has('trial.steel.shell'));
  const old = SA.BattleAudio.make({ getB: () => debug.B });
  old.event('ram', { force: 0.87, ma: 6, mb: 5, speed: 123 });
  old.tick(0.34);
  assert.deepEqual(heardCrowd(), []);
  old.stop();
}
// v13 把连续破坏和同一击的分层结算分开。听过最高点后，小幅回升和持续同伤都不能刷新欢呼。
for (const round of [1, 2]) {
  const bank = 'trial.crowd.' + (round === 1 ? 'alley.' : 'qual.');
  const { audio } = standsAt(round);
  assert(loaded.has(bank + 'rise'));
  function hit(damage, wait = 0.65) {
    audio.observe('hit', { damage });
    audio.tick(wait);
    return heardCrowd().filter(n => n === bank + 'rise').length;
  }
  assert.deepEqual([100, 40, 90, 104, 150, 240, 360].map(d => hit(d)), [0, 0, 0, 0, 1, 1, 0]);
  // 上一波的跟声结束后，连续重复高伤也不能按旧冷却周期再起一轮普通欢呼。
  for (let i = 0; i < 15; i++) {
    audio.observe('hit', { damage: 360 });
    audio.tick(0.65);
  }
  audio.tick(4);
  assert.deepEqual(heardCrowd(), []);
  // 单次贯穿实际扣了三笔，随后才有一发超过封顶值的更强打击。
  for (let i = 0; i < 3; i++) audio.observe('hit', { damage: 90, broken: true, strike: 1 });
  audio.tick(0.24);
  assert.deepEqual(heardCrowd(), [round === 1 ? bank + 'cheer' : 'trial.crowd.roar']);
  assert.equal(hit(460), 1);
  audio.stop();

  // 即使下一炮来得极快，第一次反应也要听得见。两次升级分开起声，弱击不延长队列。
  const fast = standsAt(round).audio;
  for (const damage of [100, 160, 240, 340]) {
    fast.observe('hit', { damage });
    fast.tick(0.02);
  }
  fast.tick(0.17);
  assert.deepEqual(heardCrowd(), [bank + 'cheer']);
  fast.tick(0.4);
  assert.deepEqual(heardCrowd(), [bank + 'rise']);
  fast.tick(0.47);
  assert.deepEqual(heardCrowd(), [bank + 'rise']);
  fast.stop();
  fast.tick(1);
  assert.deepEqual(heardCrowd(), []);
  fast.stop();

  // 撞后近射要有对应一方的出膛与实扣。提前飞出的弹、擦过、远射、机枪和另一车的落点都不算。
  function follow({ version, p = true, before = false, far = false, other = false, gun = false, bounce = false, gap = 0.9 } = {}) {
    const { audio: a } = standsAt(round, version);
    assert.equal(loaded.has(bank + 'rise'), !version);
    const id = gun ? 'mg_s' : 'cannon_m';
    const fire = () => a.observe('fire', { p, id, x: 100, y: 40, shell: !gun });
    if (before) fire();
    a.event('ram', { force: 0.77, ma: 7, mb: 4, speed: 120 });
    a.tick(gap);
    heardCrowd();
    if (!before) fire();
    a.observe('hit', { damage: 30, source: 'projectile', sourceId: id });
    a.observe('impact', { car: true, p: other ? !p : p, w: id, x: far ? 304 : 113, y: 38, damage: 30, armor: bounce ? 'bounce' : null });
    a.tick(0.3);
    const cues = heardCrowd();
    a.stop();
    return cues.includes(bank + 'rise');
  }
  assert(follow() && follow({ p: false }));
  for (const opts of [{ version: 'v12' }, { before: true, gap: 0.14 }, { other: true }, { far: true }, { gun: true }, { bounce: true }, { gap: 2.4 }])
    assert(!follow(opts));
}
// 后巷刚刚有人领喊过时，下一波改由另一侧鼓掌。结算前若有更强的致命一击，仍留出整片终局声。
{
  soundMath.random = () => 0.45;
  const { audio } = standsAt(1);
  audio.event('ram', { force: 0.6, ma: 6, mb: 4, speed: 98 });
  audio.tick(1.35);
  assert(heardCrowd().includes('trial.crowd.alley.call'));
  audio.observe('hit', { damage: 185 });
  audio.tick(0.24); audio.tick(0.54);
  assert.deepEqual(heardCrowd(), ['trial.crowd.alley.rise', 'trial.crowd.alley.clap']);
  audio.stop();
}
{
  const { b, audio } = standsAt(2);
  audio.observe('hit', { damage: 110 });
  audio.tick(0.72);
  heardCrowd();
  audio.observe('hit', { id: 'cockpit_pair', damage: 167, broken: true });
  b.e.dead = true;
  audio.tick(1 / 60);
  b.watching = true;
  b.ending = 5.5;
  audio.tick(0.28); audio.tick(0.46);
  assert.deepEqual(heardCrowd(), ['trial.crowd.qual.rise', 'trial.crowd.qual.wave']);
  audio.stop();
}
soundMath.random = random;
console.log('试驾音效通过，四档开火、两类撞甲与跳弹、递进欢呼与撞后近射、撕裂、场地余响、履带和旧版隔离均正确。');
