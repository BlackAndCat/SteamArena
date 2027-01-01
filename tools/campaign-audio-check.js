/* 开发版主线的音频分派与生命周期。替换扬声器，保留真实组车和战斗状态。 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { loadGame } = require('./game-runtime');
// 记录输入事件，交易和修理合并为一次反馈。旧书签和普通启动必须注册同一套映射。
for (const search of ['', '?lang=en', '?warAudio=0', '?warAudio=1', '?feel=1-v12', '?feel=queen', '?queenShot=giant', '?warAudio=1&queenShot=roll', '?warAudio=1&queenShot=giant']) {
  const listeners = {}, loaded = [], heard = [], pending = [];
  const host = { SA: { Audio: {
    load: names => loaded.push(...names),
    ready: name => loaded.includes(name), play: name => heard.push(name),
  } }, location: { search },
  document: { addEventListener: (key, listener) => { listeners[key] = listener; } },
  setTimeout: fn => pending.push(fn) };
  host.window = host;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/war-audio.js'), 'utf8'), host);
  const war = host.SA.WarAudio;
  war.bindUI();
  assert.equal(war.fire.cannon_giant, 'war.weapon.roll', search);
  assert(war.enabled);
  assert.equal(loaded.filter(name => war.bank[name].bus === 'ui').length, 21);
  assert.deepEqual(loaded.filter(name => name.startsWith('war.amb.')), ['war.amb.garage', 'war.amb.yard']);
  const room = new Map();
  host.SA.Audio.stop = key => room.delete(key);
  host.SA.Audio.loop = (name, key) => room.set(key, name);
  for (const [page, name] of [['garage', 'war.amb.garage'], ['arena', 'war.amb.yard'], ['battle', undefined]]) {
    host.SA.current = page;
    war.room();
    assert.equal(room.get('menu-amb'), name);
  }
  const press = selector => listeners.click({ isTrusted: true, target: {
    closest: () => ({ matches: test => selector && test.includes(selector) }),
  } });
  press(':disabled');
  assert(!pending.length);
  press('.ed-tab'); pending.shift()();
  press(''); war.ui('pay'); war.ui('repair'); war.ui('close', 1);
  assert.equal(pending.length, 1);
  pending.shift()();
  press(''); war.ui('install'); pending.shift()();
  assert.deepEqual(heard, ['war.ui.switch', 'war.ui.repair', 'war.ui.install']);
  heard.length = 0;
  press(''); war.ui('lever', 3);
  assert.deepEqual(heard, ['war.ui.lever'], '出战事件不能被场景绘制推迟');
  pending.shift()();
  for (const key of ['garage', 'remove', 'medal']) { war.ui(key, 3); pending.shift()(); }
  assert.deepEqual(heard, ['war.ui.lever', 'war.ui.board', 'war.ui.open', 'war.ui.remove', 'war.ui.close',
    'war.ui.medal', 'war.ui.medal', 'war.ui.medal']);
}
const { SA, context } = loadGame();
SA.S.load(); SA.go = () => {};
// 实际装车含重炮，预载条件与主线备战一致。
SA.S.d.vehicle = SA.V.fromCells('音频回归车', [
  [0, 8, 4, 'water', 5], [0, 8, 6, 'boiler', 5], [0, 8, 8, 'boiler_s', 5], [0, 8, 9, 'cannon_heavy', 5],
  [0, 7, 6, 'helmet', 5], [0, 7, 7, 'plate', 5],
  ...[4, 6, 8, 10].map(c => [0, 10, c, 'track', 5]),
]);
context.setInterval = () => 1; context.clearInterval = () => {};
for (const name of ['war-audio.js', 'audio.js', 'battle-audio.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', name), 'utf8'), context, { filename: name });
assert(SA.WarAudio.enabled, '普通入口必须默认启用混音');
for (const [name, spec] of Object.entries(SA.WarAudio.bank))
  assert.equal(SA.Audio.BANK[name], spec, name + ' 未注册到普通入口');
// 先单独检查原声对照，后半部分恢复普通入口；不能由测试手动补注册音频表。
SA.WarAudio.enabled = false;
// 用最小音频宿主检查真实合成控制器。静音必须取消尚未开口的广播和未来耳鸣，不能等物理帧清理。
{
  const sources = [], gains = [], filters = [];
  const parameter = () => ({ value: 1, events: [],
    // 保留上一渲染量子的 value，复现浏览器同帧连续设置零点和淡入时的旧值读取。
    setValueAtTime(value, at) { this.events.push([value, at]); },
    linearRampToValueAtTime(value, at) { this.events.push([value, at]); },
    exponentialRampToValueAtTime(value, at) { this.events.push([value, at]); },
    setTargetAtTime(value, at, seconds) { this.events.push([value, at, seconds]); },
    cancelScheduledValues() { this.events.length = 0; } });
  const node = () => ({ connect(target) { return target; }, disconnect() {} });
  context.AudioContext = class {
    constructor() { this.currentTime = 0; this.state = 'running'; this.sampleRate = 24000; this.destination = node(); }
    createGain() { const gain = { ...node(), gain: parameter() }; gains.push(gain); return gain; }
    createBiquadFilter() {
      const filter = { ...node(), frequency: parameter(), Q: parameter(), gain: parameter() };
      filters.push(filter); return filter;
    }
    createDynamicsCompressor() { return Object.assign(node(), Object.fromEntries(['threshold', 'knee', 'ratio', 'attack', 'release'].map(key => [key, parameter()]))); }
    createOscillator() {
      const source = { ...node(), frequency: parameter(), start(at, offset = 0) { assert(Number.isFinite(offset)); this.begin = at; }, stop(at) { this.end = at; } };
      sources.push(source); return source;
    }
    createBuffer(channels, length) { return { duration: length / this.sampleRate, getChannelData: () => new Float32Array(length) }; }
    createBufferSource() { return this.createOscillator(); }
  };
  const sequence = SA.Audio.cinematic();
  sequence.effects(0, 0); sequence.effects(1, 3.2, 0.45);
  assert(gains.some(gain => gain.gain.events.some(([value, at]) => value === 0 && at === 0.45)), '黑场等待期间必须保持零音量，不能读回旧值一');
  sequence.host(); sequence.load(); sequence.ring();
  assert(gains.some(gain => gain.gain.events.some(([value]) => value > 0.19 && value < 0.23)), '主持人主声应高于旧版广播的声量');
  // 开火起音放行，随后低通逐渐重开。不能再用几乎静音的增益来代替听觉受震。
  const ear = filters.find(f => f.frequency.events.some(([value, at]) => value === 310 && at === 0.27));
  assert(ear && ear.type === 'lowpass');
  assert(ear.frequency.events.some(([value, at]) => value === 1350 && at > 6));
  assert(sources.length >= 30);
  assert(sources.some(source => source.begin > 3.5), '第二句广播应在第一句后排入音频时钟');
  const beforeQuiet = sources.length;
  sequence.load(4.85);
  assert.equal(sources.length, beforeQuiet, '恢复到最后停顿时不能从头重启装填轰鸣');
  SA.Audio.settings({ mute: true });
  assert.equal(ear.frequency.events.at(-1)[0], 12000, '静音应移除低通，别把闷声留给下一场');
  assert(sources.every(source => source.end <= 0.1), '静音应取消所有已响和未来声部');
  const count = sources.length;
  sequence.host(); sequence.load(); sequence.ring();
  assert.equal(sources.length, count, '静音期间不能重建合成声');
  SA.Audio.settings({ mute: false }); sequence.ring();
  assert.equal(sources.length, count + 2);
  SA.Audio.ctx().currentTime = 5;
  sequence.stop(); sequence.ring(true);
  assert.equal(sources.length, count + 4);
  assert(sources.slice(-2).every(s => s.end < 5.35), '五秒处恢复只接回空气声与共鸣的尾音');
  assert(ear.frequency.events[0][0] > 850 && ear.frequency.events[0][0] < 890, '恢复听觉要接在暂停时的频率');
  assert(ear.frequency.events.at(-1)[1] < 7, '恢复不会把听觉曲线从炮口重新播放');
  sequence.dispose();
  assert(sources.every(source => source.end <= 5.1), '离场应取消耳鸣，不把它留给下一场');
  assert(gains.some(gain => gain.gain.events.at(-1)?.[0] === 1), '离场应恢复场景总线');
  // 定版已录入耳压，控制器只收窄环境声。暂停两秒后接回剩余曲线，不加第二份合成声。
  const close = SA.Audio.cinematic('queen'), beforeClose = sources.length;
  close.ring(false, true);
  assert.deepEqual(ear.frequency.events[1], [12000, 5.9]);
  assert(ear.frequency.events[2][0] < 2000);
  assert.deepEqual(ear.frequency.events.at(-1), [12000, 13.9]);
  SA.Audio.ctx().currentTime = 7; close.stop();
  SA.Audio.ctx().currentTime = 9; close.ring(true, true);
  assert.deepEqual(ear.frequency.events.at(-1), [12000, 15.9]);
  assert.equal(sources.length, beforeClose);
  close.dispose();
  // 旧参数不再切换混音。对所有旧入口核对同一条缺轨曲线和唯一的耳内共鸣。
  SA.Audio.ctx().currentTime = 5;
  for (const mix of ['A', 'B', 'C', 'soft', 'previous']) {
    const control = SA.Audio.cinematic(mix), start = sources.length, first = filters.length;
    control.ring();
    assert.deepEqual(ear.frequency.events[1], [12000, 5.205]);
    const ringing = sources.slice(start).filter(s => !s.buffer);
    assert.equal(ringing.length, 1);
    assert(filters.slice(first).some(f => f.type === 'bandpass' && f.frequency.events[0][0] === 1130));
    assert(ringing[0].frequency.events[0][0] < 1600);
    control.stopGroup('ring', 0.32);
    assert.deepEqual(ear.frequency.events, [[2300, 5], [12000, 5.29]], '命中后只保留通往全频的短斜坡');
    control.dispose();
  }
}
// 首次点击立即请求媒体播放。元数据未到时也要保留这次原生手势，不能等整首下载。
{
  const clips = [], fetchAudio = context.fetch;
  let fetched = false;
  context.fetch = () => { fetched = true; return new Promise(() => {}); };
  context.Audio = class {
    constructor() { this.paused = true; this.duration = 80; clips.push(this); }
    play() { this.plays = (this.plays || 0) + 1; this.paused = false; }
    pause() { this.paused = true; }
    load() {}
    removeAttribute() { this.src = ''; }
  };
  SA.Audio.preloadOpeningMusic();
  const prefetched = clips.at(-1);
  const song = SA.Audio.campaignMusic('Grand Exhibition', 0.8), clip = clips.at(-1);
  assert.equal(clip, prefetched, '开始游戏复用标题阶段预取的媒体元素');
  assert(clip.src.endsWith('tools/audio-orchestra/music/legacy-05-01.ogg'));
  const oldLevel = .34 * 10 ** (8 / 20);
  song.resume();
  assert.equal(clip.plays, 1, '元数据到达前先发起播放，保留开始按钮手势');
  assert(!fetched, '媒体首段不应被整曲 blob 下载阻塞');
  assert.equal(clip.volume, oldLevel, '原生媒体配乐也应给战斗音效让出空间');
  clip.onloadedmetadata();
  assert.equal(clip.currentTime, 0.8, '保留既定的前导静音跳过');
  SA.Audio.settings({ mute: true }); assert.equal(clip.volume, 0);
  SA.Audio.settings({ mute: false, master: 0.5 }); assert.equal(clip.volume, oldLevel / 2);
  SA.Audio.settings({ master: 1 });
  const { requestAnimationFrame, setTimeout, clearTimeout, performance } = context;
  let now = 0, frame, release;
  context.performance = { now: () => now };
  context.requestAnimationFrame = fn => { frame = fn; return 1; };
  context.setTimeout = fn => { release = fn; return 1; };
  context.clearTimeout = () => {};
  song.fadeOut(0.4);
  now = 200; frame();
  assert(Math.abs(clip.volume - oldLevel / 2) < 1e-6);
  assert(!clip.paused, '原生媒体应先淡出再回收');
  now = 400; frame();
  assert.equal(clip.volume, 0);
  release(); assert(clip.paused && !clip.src);
  // 车间只在最后一个分片播完时触发洗牌。未授权档案不能由旧接口播放。
  let next = 0;
  const workshop = SA.Audio.campaignMusic('Clockwork Workshop', 0, () => next++);
  const short = clips.at(-1);
  workshop.resume();
  for (let i = 1; i <= 4; i++) {
    assert(short.src.endsWith('music/legacy-04-0' + i + '.ogg'));
    short.onended();
    assert.equal(next, i === 4 ? 1 : 0);
  }
  workshop.dispose();
  assert.equal(SA.Audio.campaignMusic('mechanical-waltz.wav'), null);
  Object.assign(context, { requestAnimationFrame, setTimeout, clearTimeout, performance });
  // 用与正式配乐相同的连接读取音效总线。重复应用设置不能累积增益，滑杆最高一段也要有效。
  SA.Audio.ctx().createMediaElementSource = () => ({ connect() {}, disconnect() {} });
  const mix = SA.Audio.trialMix(clip);
  const second = SA.Audio.trialMix(new context.Audio());
  assert.notEqual(mix.music, second.music, '旧曲淡出与新曲淡入必须使用独立增益');
  second.dispose();
  assert(Math.abs(mix.sfx.value - 0.574) < 1e-6);
  for (const sfx of [0, 0.5, 0.5, 1, 0.7]) {
    assert.equal(SA.Audio.settings({ sfx }).sfx, sfx);
    assert(Math.abs(mix.sfx.value - sfx * 0.82) < 1e-6);
  }
  mix.dispose();
  delete SA.Audio.ctx().createMediaElementSource;
  context.fetch = fetchAudio; delete context.Audio;
}
const loaded = new Set(), heard = [], heardOptions = [], loops = new Map(), music = [];
const cinemaCalls = [], primed = [];
SA.Audio.prime = (...names) => primed.push(names);
SA.Audio.cinematic = () => {
  const calls = []; cinemaCalls.push(calls);
  return Object.fromEntries(['effects', 'host', 'load', 'ring', 'stopGroup', 'stop', 'dispose'].map(name =>
    [name, (...args) => calls.push([name, ...args])]));
};
SA.Audio.load = (names = []) => { for (const name of names) loaded.add(name); };
SA.Audio.ready = name => loaded.has(name);
SA.Audio.play = (name, options) => {
  heard.push(name); heardOptions.push({ name, options });
  return { name, options, buffer: { duration: name === 'cue.muster' ? 1.89 : 1.59 } };
};
SA.Audio.loop = (name, key) => loops.set(key, name);
SA.Audio.stop = key => loops.delete(key);
SA.Audio.stopEffects = () => loops.clear(); SA.Audio.duck = () => {};
SA.Audio.campaignMusic = (name, start) => {
  const state = { name, start, playing: false, disposed: false };
  music.push(state);
  return { resume() { state.playing = true; }, pause() { state.playing = false; },
    setLevel(value, seconds, delay) { state.level = [value, seconds, delay]; },
    finish(seconds) { state.ending = seconds; },
    dispose() { state.playing = false; state.disposed = true; } };
};
// 场地曲池共用控制器替身，另记地图身份，避免把旧战役选曲误判为新曲。
SA.Audio.terrainMusic = id => {
  const control = SA.Audio.campaignMusic(id);
  music.at(-1).terrain = id;
  return control;
};
function start(scene, mode = 'campaign', release = false, boss = false, deploy = false) {
  loaded.clear(); heard.length = 0; loops.clear(); SA.RELEASE = release;
  if (deploy) {
    loaded.add(boss ? 'cue.muster' : 'cue.call');
    SA.BattleAudio.deploy(boss);
  }
  const stage = SA.Camp.stage(0, 0);
  const b = SA.Battle.startState({ mode, boss, stageKey: '0,0', storyKey: '0,0', enemyVehicle: stage.vehicle, enemyName: stage.name });
  return { b, audio: SA.BattleAudio.make({ getB: () => b, scene, clockRemaining: () => b.left ?? 30 }) };
}
// 普通败局只接一次表现事件，重复同步白旗不能重复播放，规则状态保持不变。
{
  const { b, audio } = start('rural');
  const before = JSON.stringify([b.t, b.p.dead, b.e.dead]);
  audio.event('defeat', {}); audio.event('defeat', {});
  assert.deepEqual(heard, ['cue.defeat']);
  assert.equal(heardOptions.at(-1).options.delay, 0.34);
  assert.equal(JSON.stringify([b.t, b.p.dead, b.e.dead]), before);
  audio.dispose();
}
function state(b) {
  return JSON.stringify([b.t, b.speed, b.p.v, b.e.v, b.p.events, b.e.events, b.p.heat, b.p.water]);
}
// 每场只加载自己的成片。旧锻造场仍走原先的多层反应，纺织厂与后巷只共用环境底声。
const reactions = () => heard.filter(name => /^trial\.(crowd|venue)\./.test(name));
// 短曲不可借用整曲的循环播放，也不能因跳过徽章、暂停或保留胜利画面而重复起音。
const cues = () => heard.filter(name => name.startsWith('cue.'));
const scores = Object.keys(SA.Audio.BANK).filter(n => n.startsWith('cue.'));
assert.equal(scores.length, 12);
function checkClip(name, variant, bits, min, max, rate = 48000) {
  const p = path.join(__dirname, '..', 'audio', name.endsWith('.wav') ? name : SA.Audio.file(name, variant));
  const fd = fs.openSync(p, 'r'), header = Buffer.alloc(44);
  try { assert.equal(fs.readSync(fd, header), 44); } finally { fs.closeSync(fd); }
  assert.equal(header.toString('ascii', 0, 4), 'RIFF', p);
  assert.equal(header.toString('ascii', 8, 12), 'WAVE');
  assert.equal(header.toString('ascii', 36, 40), 'data');
  const stride = 2 * bits / 8;
  assert.deepEqual([20, 22, 32, 34].map(i => header.readUInt16LE(i)), [1, 2, stride, bits], p);
  assert.equal(header.readUInt32LE(24), rate);
  const seconds = header.readUInt32LE(40) / (stride * rate);
  assert(seconds >= min && seconds <= max, p);
  assert.equal(fs.statSync(p).size, 44 + header.readUInt32LE(40));
  if (name === 'cue.victory') assert.equal(require('node:crypto').createHash('sha256')
    .update(fs.readFileSync(p)).digest('hex'), '8125a1a8a5a25838d4f3ff81e4272449f250de98c65314fe657f4b3361391dab');
}
for (const name of scores) checkClip(name, 0, 24, 1, 5);
checkClip('music/mechanical-waltz.wav', 0, 16, 18, 18, 32000);
checkClip('cannon.eject', 0, 16, 1.46, 1.46, 32000);
for (const name of ['jet.fire', 'jet.fire.hit', 'jet.steam', 'jet.steam.hit'])
  checkClip(name, 0, 16, 2.4, 2.6, 32000);
// 本机验收要求每个变体都在正式入口所指的位置；无参考库的环境仍能跑下方的事件测试。
if (process.argv.includes('--installed')) {
  const files = new Set(), groups = Object.entries(SA.WarAudio.bank);
  for (const [name, spec] of groups) for (let i = 0; i < spec.n; i++) {
    checkClip(name, i, 16, 0.01, 9);
    files.add(SA.Audio.file(name, i));
  }
  assert.equal(groups.length, 109);
  assert.equal(files.size, 139);
  console.log(`普通入口检查通过：${groups.length} 组、${files.size} 条音效，${scores.length} 首短曲`);
}
for (const boss of [false, true]) {
  const { b, audio } = start('qual', 'campaign', false, boss, true);
  const entry = boss ? 'cue.muster' : 'cue.call', win = boss ? 'cue.crown' : 'cue.victory';
  assert.deepEqual([...loaded].filter(n => n.startsWith('cue.')), [entry, win, 'cue.ledger', 'cue.defeat', 'cue.draw']);
  const song = music.at(-1), before = state(b);
  assert.deepEqual(cues(), [entry], '拉杆到位时立即吹响号令');
  assert(!song.playing);
  audio.tick(1 / 60);
  assert(!song.playing);
  SA.Audio.ctx().currentTime += 2;
  for (let i = 0; i < 60; i++) audio.tick(1 / 60);
  assert(song.playing && song.level[0] === 1 && song.level[1] === 1.6, '号令播完再淡入战斗配乐');
  assert.equal(state(b), before);
  b.e.dead = true; b.ending = 5.5;
  if (boss) b.surrender = 'accepted';
  for (let i = 0; i < 30; i++) audio.tick(1 / 60);
  assert.deepEqual(cues(), [entry], '最后一击先于胜利乐句');
  assert(song.ending === 1.1);
  for (let i = 0; i < 210; i++) audio.tick(1 / 60);
  audio.stop(); audio.tick(1 / 60); audio.dispose();
  assert.deepEqual(cues(), [entry, win]);
  SA.BattleAudio.report(b.opts);
  assert.deepEqual(cues(), [entry, win, 'cue.ledger']);
}
{
  const { audio } = start('rural', 'campaign', false, false, true), song = music.at(-1);
  audio.stop(); audio.tick(1 / 60);
  assert(song.playing && !song.level, '暂停打断号令后能开始配乐');
  audio.dispose();
}
for (const result of ['draw', 'loss', 'skip']) {
  const { b, audio } = start('rural');
  b.ending = 5.5; b.draw = result === 'draw';
  b.p.dead = result === 'loss'; b.e.dead = result === 'skip';
  for (let i = 0; i < (result === 'skip' ? 6 : 100); i++) audio.tick(1 / 60);
  audio.dispose();
  assert.deepEqual(cues(), [], '平局、失利和提前离场都不能补响凯旋');
  if (result === 'draw') {
    SA.BattleAudio.report(b.opts, 'draw');
    assert.deepEqual(cues(), ['cue.draw']);
  }
}
// 霰弹只播一声炮响和一次机件回落。避免把七颗弹丸混成一串尖锐的机枪声。
{
  const { audio } = start('qual');
  loaded.add('trial.field.fire.medium'); loaded.add('mechanism.lock');
  audio.event('fire', { p: true, id: 'scatter_gun', x: 140 });
  assert.deepEqual(heard, ['trial.field.fire.medium', 'mechanism.lock']);
  assert(heardOptions.at(-2).options.pitch < 1 && heardOptions.at(-1).options.delay > 0);
  audio.dispose();
}
// 未赶上拉杆的号令不能插进已经开始的配乐。
for (const mode of ['campaign', 'side']) {
  const { audio } = start('rural', mode);
  loaded.add('cue.call');
  for (let i = 0; i < 300; i++) audio.tick(1 / 60);
  assert.deepEqual(cues(), []);
  audio.dispose();
}
for (const [scene, track] of [['forge', 'Backyard Rumble'], ['alley', 'Brass Alley'], ['suburb', 'Loom & Steam'], ['qual', 'Iron Clash']]) {
  const { b, audio } = start(scene), before = state(b), song = music.at(-1);
  const bank = 'trial.venue.' + scene + '.';
  assert.deepEqual([...loaded].filter(n => n.startsWith('trial.venue.')).sort(),
    scene === 'forge' ? [] : [bank + 'react', bank + 'win']);
  assert.equal(b.trial, null); assert.equal(b.speed, 1);
  assert.equal(song?.name, track, '主线按场地选择已入库曲目');
  assert(!loaded.has('trial.queen.blast') && !loaded.has('trial.queen.wreck'), '普通重炮不应预载女王序战分轨');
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
  if (scene === 'forge') assert(reactions().length, '有效破坏触发现场反应');
  else assert.deepEqual(reactions(), [bank + 'react'], '一次破坏不能叠上旧版叫好');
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
  if (scene === 'forge') assert(reactions().length, '判胜后短收尾仍有喝彩');
  else assert.deepEqual(reactions(), [bank + 'win']);
  audio.dispose(); assert(song.disposed && !song.playing && !loops.size);
  assert.equal(b.trial, null); assert.equal(b.speed, 1);
  for (const name of loaded) for (let i = 0; i < SA.Audio.BANK[name].n; i++)
    assert(fs.existsSync(path.join(__dirname, '..', 'audio', SA.Audio.file(name, i))), name);
}
// 擦弹的惊呼还在排队时，破件应接管这一轮反应。连破只响一次，不得反复打断领喊。
{
  const { audio } = start('alley');
  audio.observe('nearMiss', { clearance: 0 });
  audio.tick(0.01);
  for (let i = 0; i < 2; i++) {
    audio.observe('hit', { damage: 42, broken: true, id: 'armor' });
    for (let n = 0; n < 30; n++) audio.tick(1 / 60);
  }
  assert.deepEqual(reactions(), ['trial.venue.alley.react']);
  audio.dispose();
}
// 乡野只有四人和独立动物轨。连续破件不能反复引发狗叫，判胜后再接猫叫、牛声。
{
  const { b, audio } = start('rural'), before = state(b);
  const bank = 'trial.venue.rural.';
  assert.deepEqual([...loaded].filter(n => /^trial\.(crowd|venue)\./.test(n)).sort(),
    ['dog', 'pasture', 'react', 'win'].map(k => bank + k));
  for (const name of loaded) assert(fs.existsSync(path.join(__dirname, '..', 'audio', SA.Audio.file(name, 0))), name);
  audio.event('fire', { p: true, id: 'cannon_heavy', shell: true, x: b.p.pivX });
  assert(heard.includes('trial.blast'));
  const hit = () => audio.observe('hit', { p: false, id: 'mg_s', damage: 150, broken: true });
  const frames = n => { for (let i = 0; i < n; i++) audio.tick(1 / 60); };
  hit(); hit(); frames(14);
  assert.deepEqual(reactions(), []);
  frames(2); hit(); frames(55);
  assert.deepEqual(reactions(), [bank + 'react']);
  frames(30);
  assert.deepEqual(reactions(), [bank + 'react', bank + 'dog']);
  assert(!loops.has('bt-crowd'));
  assert.equal(state(b), before);
  frames(600); hit(); frames(100);
  assert.deepEqual(reactions(), [bank + 'react', bank + 'dog', bank + 'react']);
  heard.length = 0; b.e.dead = true; b.ending = 5.5;
  frames(120);
  assert.deepEqual(reactions(), [bank + 'win']);
  frames(180);
  assert.deepEqual(reactions(), [bank + 'win', bank + 'pasture']);
  audio.dispose();
}
// 如果紧接着定局或离场，取消尚未出声的破件反应与动物。平局不唱胜利声。
for (const draw of [true, false]) {
  const { b, audio } = start('rural');
  audio.observe('hit', { damage: 180, broken: true, id: 'armor' });
  audio.tick(0.04);
  b.draw = draw; b.e.dead = true; b.ending = 5.5;
  for (let i = 0; i < 100; i++) audio.tick(1 / 60);
  assert.deepEqual(reactions(), draw ? [] : ['trial.venue.rural.win']);
  audio.stop(); heard.length = 0;
  for (let i = 0; i < 120; i++) audio.tick(1 / 60);
  assert.deepEqual(reactions(), [], '暂停清场后不能补播动物或欢呼');
  audio.dispose();
}

// 真实浏览器有音频上下文。即使音效预取永不结束，点击标题也应只启动一次序战。
{
  const load = SA.Audio.load, start = SA.Battle.start;
  const calls = [];
  SA.Audio.load = () => new Promise(() => {});
  SA.Battle.start = opts => calls.push(opts);
  try {
    assert(SA.Audio.ctx());
    SA.CampUI.openingDuel();
    assert.equal(calls.length, 1, '音效预取不能挡住序战');
    assert(calls[0].openingDuel);
  } finally {
    SA.Audio.load = load;
    SA.Battle.start = start;
  }
}

// 缺少车毁分轨时整套回退。即使车毁随后解码，也沿用开火时选定的近场炮声和撞击。
{
  SA.Battle.start = SA.Battle.startState;
  SA.CampUI.openingDuel();
  const b = SA.Battle.debug.B;
  loaded.clear();
  const audio = SA.BattleAudio.make({ getB: () => b, scene: b.opts.scene });
  assert(![...loaded].some(name => name.startsWith('trial.venue.')), '序战只加载分镜使用的看台');
  assert.deepEqual(primed.at(-1), ['trial.blast', 'trial.track.low', 'trial.track.link', 'trial.track.idle', 'trial.track.high'],
    '序战先取首炮，再按场上实际履带材质取点火和链节');
  const play = SA.Audio.play;
  let report;
  SA.Audio.play = (name, options) => {
    if (name === 'trial.blast') report = options;
    return play(name, options);
  };
  loaded.delete('trial.queen.wreck');
  audio.event('fire', { p: false, id: 'cannon_giant', shell: true, x: b.e.pivX });
  loaded.add('trial.queen.wreck');
  assert(report.vol > 1 && !report.lp);
  assert.equal(music.at(-1).name, 'Grand Exhibition');
  const calls = cinemaCalls.at(-1), before = state(b);
  audio.cue('entry');
  assert(!loops.has('bt-cinema-tread'), '入场不能用与车速无关的单调履带循环');
  assert(calls.some(call => call[0] === 'effects' && call[1] === 0));
  assert.deepEqual(music.at(-1).level, [0.72, 1.8, 0.12], '首车配乐应在入场初段清楚渐起');
  const intro = b.intro;
  audio.stop(); b.intro = { t: 2 }; audio.entryTick(1 / 60, { p: 0, e: 0 });
  assert.equal(music.at(-1).level[0], 0.72);
  assert(Math.abs(music.at(-1).level[1] - 0.01) < 0.001, '暂停恢复应补完剩余渐强，不能卡在中途音量');
  b.intro = intro;
  heard.length = 0;
  loaded.delete('trial.track.low');
  for (let i = 0; i < 20; i++) audio.entryTick(1 / 60, { p: 60, e: 0 });
  assert(!loops.has('bt-trk-p') && !heard.includes('trial.track.low'), '延迟解码时不能提前消耗冷启动');
  loaded.add('trial.track.low');
  for (let i = 0; i < 60; i++) audio.entryTick(1 / 60, { p: 60, e: 0 });
  assert(heard.includes('trial.track.low') && heard.includes('trial.track.link'));
  assert.equal(loops.get('bt-trk-p'), 'trial.track.idle');
  heard.length = 0;
  for (let i = 0; i < 60; i++) audio.entryTick(1 / 60, { p: 0, e: 0 });
  assert.equal(heard.length, 0, '停稳后不再发出点火拍和行进链节');
  assert.equal(loops.get('bt-trk-p'), 'trial.track.idle');
  for (let i = 0; i < 60; i++) audio.entryTick(1 / 60, { p: 0, e: 48 });
  assert(heard.includes('trial.track.high') && heard.includes('trial.track.link'));
  assert.equal(loops.get('bt-trk-e'), 'trial.track.idle');
  assert.equal(state(b), before, '分镜地速只能用于发声，不能写回物理车辆');
  audio.cue('queen');
  for (const name of ['trial.crowd.qual.rise', 'trial.crowd.qual.cheer', 'trial.crowd.qual.wave']) assert(heard.includes(name));
  audio.cue('host'); assert(calls.some(call => call[0] === 'host'));
  audio.cue('ready'); assert(!loops.has('bt-cinema-tread') && !loops.has('bt-cinema-crowd'));
  heard.length = 0; audio.tick(1 / 60);
  assert(!heard.includes('trial.track.low') && !heard.includes('trial.track.high'), '玩家接管不能重播冷启动');
  assert(loops.has('bt-trk-p') && loops.has('bt-trk-e'));
  audio.cue('load');
  assert(calls.some(call => call[0] === 'load'));
  assert(heard.includes('trial.feed') && heard.includes('trial.lock'));
  for (const [name, delay] of [['mechanism.feed', 0.78], ['mechanism.lock', 1.53], ['chain', 1.83],
    ['trial.feed', 2.52], ['trial.seat', 3.03], ['trial.press', 3.68], ['trial.lock', 4.21], ['steam.hiss', 4.52]]) {
    const shot = heardOptions.findLast(shot => shot.name === name);
    assert.equal(shot.options.delay, delay); assert.equal(shot.options.stopIn, 4.8);
  }
  assert(heardOptions.findLast(s => s.name === 'mechanism.feed').options.x < 0.5);
  assert(heardOptions.findLast(s => s.name === 'trial.feed').options.x > 0.5);
  const beforeSeek = heardOptions.length;
  audio.cue('load', 4);
  assert.deepEqual(heardOptions.slice(beforeSeek).map(s => s.name), ['trial.lock', 'steam.hiss'], '试听从闭锁前开始，不能补播先前的吊装');
  audio.cue('blast'); assert(calls.some(call => call[0] === 'ring'));
  const [, fieldLevel, fadeTime, holdTime] = calls.findLast(call => call[0] === 'effects');
  assert.equal(holdTime, 0.2, '现场声音不能过早吞掉炮口');
  assert.equal(fadeTime, 0.06, '近声过后迅速转入听觉受震');
  assert(fieldLevel > 0.2 && fieldLevel < 0.6, '耳鸣时仍应听见压低的现场和炮声尾音');
  assert(heardOptions.some(s => s.name === 'cannon.fire' && s.options.space && s.options.delay > 0.1));
  assert(heardOptions.some(s => s.name === 'trial.crowd.qual.wave' && s.options.lp && s.options.delay > 0.4));
  audio.cue('impact'); assert(calls.some(call => call[0] === 'stopGroup' && call[1] === 'ring'));
  assert(calls.some(call => call[0] === 'effects' && call[1] === 0.47 && call[2] === 0), '控制多层撞击的同时起音');
  assert(heardOptions.findLast(s => s.name === 'trial.burst').options.vol < 0.8);
  assert(heardOptions.findLast(s => s.name === 'impact.fall').options.vol < 0.6);
  audio.cue('exit'); assert.deepEqual(music.at(-1).level, [0, 1.2, 0]);
  assert.equal(state(b), before, '分镜声音不能推进教学、装填或战斗时钟');
  // 视图通过 stop/tick 暂停与继续。只接回弹道阶段的持续声，不能补一发炮口或旧机械采样。
  b.opening.fired = 17; delete b.opening.impact;
  audio.stop(); heard.length = 0;
  const rings = calls.filter(call => call[0] === 'ring').length;
  audio.tick(1 / 60);
  assert.equal(calls.filter(call => call[0] === 'ring').length, rings + 1);
  assert.equal(calls.findLast(call => call[0] === 'ring')[1], true);
  assert(!heard.includes('trial.blast') && !heard.includes('cannon.fire'));
  b.opening.fired = false; b.opening.pinned = 15;
  audio.stop(); heard.length = 0;
  const loading = calls.filter(call => call[0] === 'load').length;
  audio.tick(1 / 60);
  assert.equal(calls.filter(call => call[0] === 'load').length, loading + 1);
  assert(!heard.some(name => ['trial.open', 'trial.feed', 'trial.seat', 'trial.lock'].includes(name)));
  SA.Audio.play = play;
  audio.stop(); assert(calls.some(call => call[0] === 'stop'));
  audio.dispose();
  assert(calls.some(call => call[0] === 'dispose') && !loops.size);
  const disposedCount = calls.length, heardCount = heard.length;
  audio.cue('entry'); audio.cue('host'); audio.cue('load');
  assert.equal(calls.length, disposedCount); assert.equal(heard.length, heardCount);
  assert.equal(loops.size, 0, '已销毁视图的迟到提示不能重新发声');
}

// 正式序战不传试听档。炮口、听觉和车毁分别跟随真实击发、暂停与终结帧。
{
  loaded.clear(); heard.length = 0; heardOptions.length = 0;
  SA.CampUI.openingDuel();
  const b = SA.Battle.debug.B, ctx = SA.Audio.ctx();
  const audio = SA.BattleAudio.make({ getB: () => b, scene: b.opts.scene });
  const blast = 'trial.queen.blast', wreck = 'trial.queen.wreck', calls = cinemaCalls.at(-1);
  for (const name of [blast, wreck]) {
    assert(loaded.has(name) && fs.existsSync(path.join(__dirname, '..', 'audio', SA.Audio.file(name, 0))));
    assert.equal(SA.Audio.BANK[name].bus, 'cinema');
  }
  ctx.currentTime = 10; b.opening.fired = 1;
  audio.event('fire', { p: false, id: 'cannon_giant', shell: true, x: b.e.pivX });
  audio.cue('blast');
  assert.deepEqual(heard.filter(n => !n.startsWith('trial.crowd.')), [blast]);
  assert.deepEqual(calls.find(c => c[0] === 'ring'), ['ring', false, true]);
  ctx.currentTime = 12; audio.stop();
  ctx.currentTime = 15; audio.tick(1 / 60);
  assert.equal(heardOptions.findLast(s => s.name === blast).options.offset, 2);
  assert.deepEqual(calls.findLast(c => c[0] === 'ring'), ['ring', true, true]);
  assert(!heard.includes(wreck));
  heard.length = 0; ctx.currentTime = 20; b.opening.impact = 2;
  audio.event('impact', { p: false, w: 'cannon_giant', car: true, damage: 300, x: b.p.pivX });
  audio.event('break', { p: true, id: 'armor', detached: false, x: b.p.pivX });
  audio.event('final', { p: true, x: b.p.pivX });
  audio.cue('impact');
  assert.deepEqual(heard.filter(n => !n.startsWith('trial.crowd.')), [wreck]);
  ctx.currentTime = 21; audio.stop();
  ctx.currentTime = 25; audio.tick(1 / 60);
  assert.equal(heardOptions.findLast(s => s.name === blast).options.offset, 8);
  assert.equal(heardOptions.findLast(s => s.name === wreck).options.offset, 1);
  ctx.currentTime = 30; audio.stop(); heard.length = 0; audio.tick(1 / 60);
  assert(!heard.includes(blast) && !heard.includes(wreck), '播完的两条录音不能重新触发');
  audio.dispose();
}

// 入场被立即跳过时没有车轮声；低速只发动力拍，不凭空累积行进链节。
{
  SA.CampUI.openingDuel(); const b = SA.Battle.debug.B;
  const audio = SA.BattleAudio.make({ getB: () => b, scene: b.opts.scene });
  heard.length = 0; audio.cue('entry');
  for (let i = 0; i < 30; i++) audio.entryTick(1 / 60, { p: 0.5, e: 0 });
  assert(heard.includes('trial.track.low') && !heard.includes('trial.track.link'));
  audio.stop(); audio.cue('ready'); heard.length = 0;
  audio.entryTick(1, { p: 100, e: 100 });
  assert.equal(heard.length, 0); assert(!loops.has('bt-trk-p') && !loops.has('bt-trk-e'));
  audio.dispose();
}

// 正式版战役同样启用正式配乐与场地音效；其他玩法保留原通路，不串入战役配乐。
{
  const count = music.length, { b, audio } = start('qual', 'campaign', true);
  assert.equal(music.length, count + 1, '正式版战役应播放背景配乐');
  assert(b.trial == null); audio.stop(); audio.dispose();
}
for (const [mode, release] of [['friendly', false], ['tournament', false]]) {
  const count = music.length, { b, audio } = start('qual', mode, release);
  audio.event('fire', { p: true, id: 'mg_s' });
  assert.equal(music.length, count); assert(heard.includes('gun.shot'));
  assert(b.trial == null); audio.stop(); audio.dispose();
}
// 由真实地形注册和曲池交叉核对。23 张扩展图取 Lyria 4 曲池，16 张基础图仍按原场景派发。
{
  const { pools, tracks } = require('./audio-orchestra/music.json');
  const approved = Object.keys(SA.TerrainFields);
  const ordinary = ['quarry', ...Object.keys(SA.TERRAINS)];
  const held = ordinary.filter(id => !SA.TerrainFields[id]);
  assert.equal(approved.length, 23); assert.equal(held.length, 16);
  assert.equal(new Set([...approved, ...held]).size, 39);
  const ids = new Set(tracks.filter(t => t.bus === 'music').map(t => t.id));
  for (const id of ordinary) assert(pools[id]?.length >= 3 && pools[id].every(k => ids.has(k)), id);
  function terrainRound(id, mode, extra = {}) {
    loaded.clear(); heard.length = 0; loops.clear(); SA.RELEASE = false;
    const stage = SA.Camp.stage(0, 0), count = music.length;
    const opts = { mode, terrain: id, stageKey: '0,0', storyKey: '0,0', enemyVehicle: stage.vehicle, enemyName: stage.name, ...extra };
    const b = SA.Battle.startState(opts);
    const audio = SA.BattleAudio.make({ getB: () => b, scene: 'rural', clockRemaining: () => 30 });
    return { b, audio, count, song: music.length > count ? music.at(-1) : null };
  }
  // 每张批准图都经正式建场，覆盖战役、无号令友谊赛和带试驾参数的入口。
  for (const id of approved) for (const mode of ['campaign', 'friendly', 'trial']) {
    const trial = mode === 'trial' ? SA.CampUI.terrainTrial(id, false) : {};
    const { b, audio, count, song } = terrainRound(id, mode === 'trial' ? 'friendly' : mode, trial);
    assert.equal(b.ter.id, id); assert(b.ter.def.relief);
    assert.equal(music.length, count + 1, id + ' 只能持有一份配乐');
    assert.equal(song?.terrain, id, id + ' 应按实际地图选曲');
    assert(song.playing);
    audio.stop(); assert(!song.playing);
    audio.tick(1 / 60); assert(song.playing, id + ' 暂停后应接回配乐');
    b.e.dead = true; b.ending = 2;
    audio.tick(1 / 60);
    assert(song.ending > 0, id + ' 无号令判胜也应收掉配乐');
    audio.dispose(); assert(song.disposed && !song.playing);
  }
  for (const id of held) for (const mode of ['campaign', 'friendly']) {
    const { audio, count, song } = terrainRound(id, mode);
    assert.equal(music.length, count + (mode === 'campaign' ? 1 : 0), id + ' 保留原选曲入口');
    assert(!song?.terrain, id + ' 尚未批准实装');
    if (song) assert.equal(song.name, 'Backyard Rumble');
    audio.dispose();
  }
  // 特殊模式可保留同名标签却已换成旧地形对象，不能只凭名称播放；历史试驾也不叠新曲。
  for (const extra of [{ specialMode: 'flag' }, { specialMode: 'bridge' }, { trial: { version: 'v12', seed: 48 } }]) {
    const { b, audio, count } = terrainRound('tower', 'friendly', extra);
    if (extra.specialMode) { assert.equal(b.ter.id, 'tower'); assert(!b.ter.def.relief); }
    assert.equal(music.length, count);
    audio.dispose();
  }
  // 序幕仍使用电影专曲，即使真实建场指定了已批准的地形。
  SA.CampUI.openingDuel();
  const openingOpts = SA.Battle.debug.B.opts;
  const { audio, song } = terrainRound('tower', 'friendly', { ...openingOpts, terrain: 'tower' });
  assert.equal(song?.name, 'Grand Exhibition'); assert(!song.terrain);
  audio.dispose();
}
// 两种喷流都用真实命中续期。打空、脱靶、暂停和离场不能留下另一层，也不能叠旧撞甲声。
for (const enabled of [false, true]) for (const [id, name] of [['flamer', 'jet.fire'], ['steamjet', 'jet.steam']]) {
  SA.WarAudio.enabled = enabled;
  const { b, audio } = start('rural');
  const car = SA.V.fromCells('试射', [[0, 8, 4, id, id === 'flamer' ? 4 : 3], [0, 8, 6, 'cannon_s', 1]]);
  SA.BattleAudio.prepareWar(car);
  for (const key of ['cannon.eject', name, name + '.hit']) assert(loaded.has(key), key + ' 应按装车预载');
  const jets = () => [...loops.values()].filter(n => n.startsWith('jet.')).sort();
  const fire = p => audio.event('fire', { id, p, x: p ? 100 : 500 });
  const hit = { w: id, id: 'armor', car: true, p: true, damage: 0, x: 500, armor: 'bounce' };
  audio.event('fire', { id: 'cannon_s', p: true, x: 100 });
  fire(true); fire(false); fire(true);
  audio.event('impact', { ...hit, car: false });
  assert.deepEqual(jets(), [name, name]);
  audio.event('ricochet', hit); audio.event('impact', hit);
  assert.deepEqual(jets(), [name, name, name + '.hit']);
  assert.deepEqual(heard, ['cannon.eject']);
  for (let i = 0; i < 3; i++) { b.t += 0.1; fire(true); audio.tick(0.1); }
  assert.deepEqual(jets(), [name], '敌方停火、我方脱靶时只剩我方喷口');
  b.t += 0.3; audio.tick(0.1);
  assert.deepEqual(jets(), []);
  assert(!heard.includes('war.signal.extinguish'));
  fire(true); audio.event('impact', hit); audio.stop(); audio.tick(0.01);
  assert.deepEqual(jets(), []);
  fire(true); b.p.dead = true; audio.tick(0.01);
  assert.deepEqual(jets(), []);
  audio.dispose();
}
// 本机混音不入库。替身只记录分派名，未安装素材的机器也能覆盖全部模块和回退路径。
{
  const { fire, hit, broken, ram, bank } = SA.WarAudio;
  const ids = Object.keys(SA.MODULES);
  assert.equal(broken.quad, 'war.break.leg');
  assert.equal(Object.values(bank).filter(s => s.bus === 'ui').length, 21);
  assert.equal(Object.keys(bank).filter(n => n.startsWith('war.signal.')).length, 7);
  assert.deepEqual(Object.keys(hit).sort(), ids.sort(), '每种模块都要有受击分组');
  assert.deepEqual(Object.keys(broken).sort(), ids.sort(), '每种模块都要有摧毁分组');
  assert.deepEqual(Object.keys(fire).sort(), ids.filter(id => SA.MODULES[id].cat === 'firepower').sort());
  assert.equal(fire.mg, 'war.weapon.autocannon');
  assert.equal(fire.mg2, 'war.weapon.machine-gun');
  assert.equal(fire.mortar, fire.mortar_s);
  assert.notEqual(fire.mortar, fire.cannon);
  assert.notEqual(fire.cannon_s, fire.cannon_m);
  assert.equal(hit.tank_s, 'war.hit.glass');
  assert.equal(hit.tank_tall, hit.water_l);
  assert.equal(broken.tank_s, broken.water_l);
  assert.equal(hit.boiler, hit.pressure_tank);
  assert.equal(new Set([hit.boiler, hit.water, hit.armor, hit.track]).size, 4);
  SA.WarAudio.enabled = true;
  const { b, audio } = start('rural');
  assert(loaded.has(fire.cannon_heavy) && loaded.has(hit.boiler) && loaded.has(hit.water));
  loaded.add('mechanism.lock'); // 测试车只装重炮，下面逐件模拟其他武器。
  for (const [name, spec] of Object.entries(bank)) {
    assert.equal(SA.Audio.file(name, 0), spec.path + '-0.wav');
    assert(spec.pitch >= 0 && spec.pitch < 0.1);
    loaded.add(name);
  }
  for (const [id, name] of Object.entries(fire)) {
    heard.length = 0;
    if (id === 'mine_layer') {
      b.mines = [{ x: 100 }];
      audio.tick(1 / 60); audio.tick(1 / 60);
      assert.equal(heard.filter(n => n === name).length, 1);
    } else {
      audio.event('fire', { id, p: true, x: 100 });
      assert.deepEqual(heard, id === 'scatter_gun' ? [name, 'mechanism.lock'] : [name], id);
    }
  }
  for (const id of ids) {
    heard.length = 0;
    audio.event('hit', { id, source: 'projectile', sourceId: 'cannon_s', damage: 10, x: 200 });
    audio.event('impact', { id, car: true, w: 'cannon_s', p: true, x: 200 });
    assert.deepEqual(heard, [hit[id]], id);
  }
  heard.length = 0;
  const bounce = { id: 'armor', armor: 'bounce', car: true, w: 'mg_s', p: true, x: 200 };
  audio.event('ricochet', bounce); audio.event('impact', bounce);
  assert.deepEqual(heard, ['war.flight.glance']);
  heard.length = 0;
  audio.event('break', { id: 'tank_s', x: 140 });
  audio.event('break', { id: 'tank_tall', x: 155 });
  audio.event('break', { id: 'boiler', x: 177 });
  audio.event('break', { id: 'armor', detached: true, x: 187 });
  assert.deepEqual(heard, ['war.break.water', 'war.break.pressure', 'war.wreck.debris']);
  audio.event('particles', { boom: { x: 177, n: 30 } });
  assert.equal(heard.at(-1), 'war.wreck.blast', '实际发生殉爆才叠加爆炸');
  for (const [id, name] of Object.entries(ram)) {
    const count = heard.length;
    audio.event('ram', { kinds: [id], x: 180, speed: 60, punch: id === 'piston' });
    assert.deepEqual(heard.slice(count), [name]);
  }
  heard.length = 0;
  audio.event('ram', { speed: 40, x: 230 });
  audio.event('ram', { topple: true, speed: 70, x: 240 });
  audio.event('nearMiss', { x: 250, clearance: 5 });
  audio.event('impact', { w: 'cannon_s', big: true, x: 250 });
  audio.event('impact', { w: 'cannon_heavy', big: true, x: 270 });
  audio.event('hit', { id: 'armor', source: 'through', x: 285 });
  audio.event('land', { w: 80, h: 80, x: 280 });
  assert.deepEqual(heard, ['war.ram.body', 'war.wreck.topple', 'war.flight.pass', 'war.flight.dirt',
    'war.flight.crater', 'war.flight.pierce', 'war.wreck.fall']);
  const events = [], observe = SA.WarAudio.observeMotion(name => events.push(name));
  const heavy = { big: true, weapon: { arc: 'low' }, weaponCell: { id: 'cannon_heavy' }, x: 5, originX: 0 };
  const shell = { ...heavy, weapon: { arc: 'high' }, weaponCell: { id: 'mortar' }, vy: -1 };
  const p = { chassisId: 'quad', heat: 0, heatMax: 100, water: 10, waterCooled: 0, driveAvailableKw: 15 };
  const field = { p, shots: [heavy, shell] };
  observe(field);
  assert.deepEqual(events, []);
  heavy.x = 180; shell.vy = 130;
  Object.assign(p, { airDuration: 1, heat: 66, waterCooled: 2 });
  observe(field); observe(field);
  Object.assign(p, { airDuration: 0, driveAvailableKw: 0, dir: 1 });
  observe(field);
  assert.deepEqual(events, ['flight.heavy', 'flight.drop', 'power.boil', 'power.cool', 'power.stall']);
  p.waterMax = 10;
  observe(field);
  events.length = 0;
  Object.assign(p, { water: 0, braced: true, wheelBoost: 6 });
  observe(field); observe(field);
  assert.deepEqual(events, ['signal.brace', 'signal.wheel', 'signal.dry']);
  p.water = 8; observe(field); p.water = p.waterMax = 0; observe(field);
  assert.equal(events.length, 3, '水箱破裂不能补一声耗尽');
  loaded.delete(fire.cannon_heavy); loaded.delete(hit.water);
  heard.length = 0;
  audio.event('fire', { id: 'cannon_heavy', p: true, x: 100 });
  audio.event('impact', { id: 'water', car: true, w: 'cannon_heavy', p: true, x: 200 });
  assert.deepEqual(heard, ['trial.blast', 'trial.steel.shell']);
  audio.dispose();
  for (const mode of ['tournament', 'street', 'friendly']) {
    const { b, audio: first } = start('qual', mode);
    first.dispose();
    if (mode === 'friendly') b.opts.friendlyId = 'test';
    loaded.clear();
    const sound = SA.BattleAudio.make({ getB: () => b, scene: 'qual' });
    sound.tick(1 / 60);
    assert.equal(loops.get('bt-crowd'), 'war.amb.qual', mode);
    assert(loaded.has('war.voice.qual.react') && loaded.has('war.voice.qual.win'));
    sound.dispose();
    assert(!loops.size);
  }
  {
    const { b, audio } = start('suburb', 'side');
    audio.tick(1/60);
    assert.equal(loops.get('bt-crowd'), 'war.amb.suburb');
    assert(![...loaded].some(n => n.startsWith('war.voice.')));
    Object.assign(b.p, { sel: 'cannon_s', fireHeld: true, focus: 1 });
    audio.event('fire', { id: 'cannon_s', p: true, x: 100 });
    b.p.focus = 0.3; audio.tick(.01);
    assert(heard.includes('war.signal.focus'), '满蓄自动击发后，帧末已经失去满蓄状态');
    b.p.focus = 1; audio.tick(.01);
    audio.event('surrender-start', {});
    for (const left of [6, 5, 5, 4, 3, 3, 2, 1, 0]) { b.left = left; audio.tick(.01); }
    b.timeout = {}; audio.event('result-start', {});
    audio.event('fire', { id: 'flamer', p: true, x: 100 });
    b.t += .12; audio.tick(.12);
    audio.event('fire', { id: 'flamer', p: true, x: 100 });
    b.t += .12; audio.tick(.12);
    assert(!heard.includes('war.signal.extinguish'));
    b.t += .15; audio.tick(.15); audio.tick(.01);
    assert.deepEqual(heard.filter(n => n.startsWith('war.signal.')),
      ['war.signal.focus', 'war.signal.flag', ...Array(6).fill('war.signal.bell'), 'war.signal.extinguish']);
    audio.dispose();
  }
  for (const scene of ['rural', 'alley', 'suburb', 'qual']) {
    const { b, audio } = start(scene);
    const bed = 'war.amb.' + scene, voice = 'war.voice.' + scene;
    assert.deepEqual([...loaded].filter(n => n.startsWith('war.amb.')), [bed]);
    assert.deepEqual([...loaded].filter(n => n.startsWith('war.voice.')), [voice + '.react', voice + '.win']);
    loaded.delete(bed);
    audio.tick(1 / 60);
    assert.notEqual(loops.get('bt-crowd'), bed);
    loaded.add(bed);
    audio.observe('hit', { p: false, id: 'mg_s', damage: 120, broken: true });
    for (let i = 0; i < 30; i++) audio.tick(1 / 60);
    assert.equal(loops.get('bt-crowd'), bed);
    assert.deepEqual(heard.filter(n => n.endsWith('.react')), [voice + '.react']);
    audio.stop();
    assert(!loops.size);
    b.e.dead = true; b.ending = SA.K.BATTLE.ENDING_TIME;
    for (let i = 0; i < 30; i++) audio.tick(1 / 60);
    assert.deepEqual(heard.filter(n => n.endsWith('.win')), [voice + '.win']);
    audio.dispose();
    assert(!loops.size);
  }
  SA.CampUI.openingDuel();
  const opening = SA.Battle.debug.B;
  loaded.clear(); heard.length = 0;
  const queen = SA.BattleAudio.make({ getB: () => opening, scene: opening.opts.scene });
  queen.event('fire', { id: 'cannon_giant', p: false, x: 300 });
  queen.cue('blast');
  assert(heard.includes('war.weapon.roll') && !heard.includes('trial.queen.blast') && !heard.includes('war.weapon.giant'));
  assert(!heard.includes('trial.queen.wreck'));
  assert.deepEqual(cinemaCalls.at(-1).find(call => call[0] === 'ring'), ['ring', false, true]);
  queen.event('break', { id: 'tank_s', x: 200 });
  assert(!heard.includes('war.break.water'), '电影车毁分轨已包含破坏，不重复堆叠');
  SA.Audio.ctx().currentTime += 4;
  queen.stop();
  SA.Audio.ctx().currentTime += 1;
  queen.tick(1 / 60);
  const resumed = heardOptions.filter(o => o.name === 'war.weapon.roll').at(-1);
  assert.equal(resumed.options.offset, 4, '耳鸣中途暂停应续接到同一位置');
  assert(Math.abs(resumed.options.vol * bank[resumed.name].vol - SA.Audio.BANK['trial.queen.blast'].vol) < 1e-10);
  queen.cue('impact');
  assert.equal(heard.filter(n => n === 'trial.queen.wreck').length, 1);
  queen.dispose();
  const fallback = SA.BattleAudio.make({ getB: () => opening, scene: opening.opts.scene });
  loaded.delete('trial.queen.wreck');
  heard.length = 0;
  fallback.event('fire', { id: 'cannon_giant', p: false, x: 300 });
  assert.deepEqual(heard, ['trial.blast']);
  fallback.cue('blast');
  assert.deepEqual(cinemaCalls.at(-1).find(call => call[0] === 'ring'), ['ring', false, false]);
  fallback.dispose();
  // 正式七轨只有在两条电影音效同时可用时使用带耳压的巨炮。
  // 保留同场同一发，分别移去炮口、车毁与两条，核对缺件时不叠加两种耳鸣。
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/audio-actions.js'), 'utf8'), context);
  SA.AudioLab = { battle: () => null };
  const blast = 'trial.queen.blast', wreck = 'trial.queen.wreck';
  for (const missing of [[wreck], [blast], [blast, wreck], []]) {
    loaded.clear(); heard.length = 0;
    const stage = SA.BattleAudio.make({ getB: () => opening, scene: opening.opts.scene });
    for (const name of missing) assert(loaded.delete(name));
    stage.event('fire', { id: 'cannon_giant', p: false, x: 300 });
    assert.deepEqual(heard, [missing.length ? 'trial.blast' : blast], '序战缺轨 ' + missing);
    stage.cue('blast');
    assert.deepEqual(cinemaCalls.at(-1).find(call => call[0] === 'ring'), ['ring', false, !missing.length]);
    // 迟到的文件只能供后续场次使用。
    for (const name of missing) loaded.add(name);
    stage.cue('impact');
    assert.equal(heard.filter(name => name === wreck).length, missing.length ? 0 : 1);
    stage.dispose();
  }
  delete SA.AudioLab;
  console.log(`${ids.length} 件模块受击、${Object.keys(fire).length} 件火力模块和序战巨炮分派通过`);
}
console.log('开发版战役音频分派、观众、柴油机与配乐生命周期通过');
