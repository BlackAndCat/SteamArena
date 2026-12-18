/* 开发版主线的音频分派与生命周期。替换扬声器，保留真实组车和战斗状态。 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { loadGame } = require('./game-runtime');
const { SA, context } = loadGame();
SA.S.load(); SA.go = () => {};
// 实际装车含重炮，预载条件与主线备战一致。
SA.S.d.vehicle = SA.V.fromCells('音频回归车', [
  [0, 8, 4, 'water', 5], [0, 8, 6, 'boiler', 5], [0, 8, 8, 'boiler_s', 5], [0, 8, 9, 'cannon_heavy', 5],
  [0, 7, 6, 'helmet', 5], [0, 7, 7, 'plate', 5],
  ...[4, 6, 8, 10].map(c => [0, 10, c, 'track', 5]),
]);
context.setInterval = () => 1; context.clearInterval = () => {};
for (const name of ['audio.js', 'battle-audio.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', name), 'utf8'), context, { filename: name });
const loaded = new Set(), heard = [], loops = new Map(), music = [];
SA.Audio.load = (names = []) => { for (const name of names) loaded.add(name); };
SA.Audio.ready = name => loaded.has(name);
SA.Audio.play = (name, options) => { heard.push(name); return { name, options }; };
SA.Audio.loop = (name, key) => loops.set(key, name);
SA.Audio.stop = key => loops.delete(key);
SA.Audio.stopEffects = () => loops.clear(); SA.Audio.duck = () => {};
SA.Audio.campaignMusic = (name, start) => {
  const state = { name, start, playing: false, disposed: false };
  music.push(state);
  return { resume() { state.playing = true; }, pause() { state.playing = false; },
    finish(seconds) { state.ending = seconds; },
    dispose() { state.playing = false; state.disposed = true; } };
};
function start(scene, mode = 'campaign', release = false) {
  loaded.clear(); heard.length = 0; loops.clear(); SA.RELEASE = release;
  const stage = SA.Camp.stage(0, 0);
  const b = SA.Battle.startState({ mode, stageKey: '0,0', storyKey: '0,0', enemyVehicle: stage.vehicle, enemyName: stage.name });
  return { b, audio: SA.BattleAudio.make({ getB: () => b, scene }) };
}
function state(b) {
  return JSON.stringify([b.t, b.speed, b.p.v, b.e.v, b.p.events, b.e.events, b.p.heat, b.p.water]);
}
for (const [scene, track] of [['forge', 'Backyard Rumble'], ['alley', 'Brass Alley'], ['qual', 'Iron Clash']]) {
  const { b, audio } = start(scene), before = state(b), song = music.at(-1);
  assert.equal(b.trial, null); assert.equal(b.speed, 1);
  assert.equal(song?.name, track, '主线按场地选择已入库曲目');
  for (const [id, cue] of [['mg_s', 'trial.field.fire.mg'], ['cannon_s', 'trial.field.fire.light'], ['cannon_m', 'trial.field.fire.medium'], ['cannon_heavy', 'trial.blast']]) {
    audio.event('fire', { p: true, id, shell: id !== 'mg_s', x: b.p.pivX });
    audio.event('impact', { p: true, w: id, car: true, damage: 24, x: b.e.pivX });
    assert(heard.includes(cue), id + ' 使用新版出膛声');
  }
  assert(heard.includes('trial.steel.bullet') && heard.includes('trial.steel.shell'));
  audio.event('break', { p: false, id: 'armor', detached: false, x: b.e.pivX });
  assert(heard.includes('trial.steel.tear'));
  assert.equal(state(b), before, '声音通知不得改写战斗状态');
  assert.equal(typeof audio.observe, 'function');
  audio.observe('hit', { p: false, id: 'mg_s', damage: 120, broken: true });
  for (let i = 0; i < 90; i++) audio.tick(1 / 60);
  assert(heard.some(name => name.startsWith('trial.crowd.')), '有效破坏触发现场反应');
  assert.equal(loops.get('bt-crowd'), scene === 'qual' ? 'trial.stand.crowd' : 'trial.crowd.alley.bed');
  Object.assign(b.p, { dir: 1, spooling: true, driveAvailableKw: 60 });
  heard.length = 0; audio.tick(1 / 60);
  assert(heard.some(name => /^trial\.track\.(low|knock|high)$/.test(name)));
  assert.equal(loops.get('bt-trk-p'), 'trial.track.idle');
  assert(song.playing); audio.stop(); assert(!song.playing && !loops.size);
  audio.tick(1 / 60); assert(song.playing, '继续战斗后恢复同一首配乐');
  heard.length = 0; b.e.dead = true; b.ending = SA.K.BATTLE.ENDING_TIME;
  for (let i = 0; i < 30; i++) audio.tick(1 / 60);
  assert.equal(song.ending, b.ending);
  assert(heard.some(name => name.startsWith('trial.crowd.')), '判胜后短收尾仍有喝彩');
  audio.dispose(); assert(song.disposed && !song.playing && !loops.size);
  assert.equal(b.trial, null); assert.equal(b.speed, 1);
  for (const name of loaded) for (let i = 0; i < SA.Audio.BANK[name].n; i++)
    assert(fs.existsSync(path.join(__dirname, '..', 'audio', SA.Audio.file(name, i))), name);
}
// 小型乡野场只留单声回应；主炮和车体碰撞仍与普通战役一样按事件发声。
{
  const { b, audio } = start('rural'), before = state(b);
  audio.event('fire', { p: true, id: 'cannon_heavy', shell: true, x: b.p.pivX });
  assert(heard.includes('trial.blast'));
  audio.observe('hit', { p: false, id: 'mg_s', damage: 150, broken: true });
  for (let i = 0; i < 100; i++) audio.tick(1 / 60);
  assert(!loops.has('bt-crowd'));
  assert(heard.some(n => /^trial\.crowd\.alley\.(call|gasp|clap)$/.test(n)));
  assert(!heard.some(n => /roar|chant|whistle|rise/.test(n)));
  assert.equal(state(b), before);
  audio.dispose();
}

// 女王的终结炮沿用大型场馆音乐，炮口在近场，不套用普通远处敌炮的低通。
{
  SA.Battle.start = SA.Battle.startState;
  SA.CampUI.openingDuel();
  const b = SA.Battle.debug.B;
  const audio = SA.BattleAudio.make({ getB: () => b, scene: b.opts.scene });
  const play = SA.Audio.play;
  let report;
  SA.Audio.play = (name, options) => {
    if (name === 'trial.blast') report = options;
    return play(name, options);
  };
  audio.event('fire', { p: false, id: 'cannon_giant', shell: true, x: b.e.pivX });
  assert(report.vol > 1 && !report.lp);
  assert.equal(music.at(-1).name, 'Grand Exhibition');
  SA.Audio.play = play;
  audio.dispose();
}

// 发行与其他玩法保留原通路，开发战役的配乐不会串入下一种模式。
for (const [mode, release] of [['campaign', true], ['friendly', false], ['tournament', false]]) {
  const count = music.length, { b, audio } = start('qual', mode, release);
  audio.event('fire', { p: true, id: 'mg_s' });
  assert.equal(music.length, count); assert(heard.includes('gun.shot'));
  assert(b.trial == null); audio.stop(); audio.dispose();
}
console.log('开发版战役音频分派、观众、柴油机与配乐生命周期通过');
