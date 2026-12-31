// 地形声场检查。只分析明确短于三十秒的自制缓冲，不读取录音、不连接扬声器。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { createHash } = require('node:crypto');
const { loadGame } = require('./game-runtime');
const root = path.resolve(__dirname, '..');
const code = name => fs.readFileSync(path.join(root, 'js', name), 'utf8');

// 保留真实音效引擎的缓存、总线、循环去重、静音和释放，只用记录节点代替声卡。
function engine(native = false) {
  const buffers = [], sources = [], gains = [], network = [];
  let randomCalls = 0;
  const param = () => ({ value: 1, setTargetAtTime(v) { this.value = v; }, setValueAtTime(v) { this.value = v; },
    linearRampToValueAtTime(v) { this.value = v; }, cancelScheduledValues() {} });
  const node = () => ({ connect(to) { return to; }, disconnect() { this.disconnected = true; } });
  const host = { SA: {}, performance: { now: () => 0 }, setTimeout, clearTimeout, addEventListener() {},
    document: { currentScript: { src: 'http://local/js/audio.js' } }, URL, AbortController,
    fetch: url => { network.push(url); return Promise.resolve({ ok: false }); },
    localStorage: { getItem: () => null, setItem() {} },
    Math: Object.assign(Object.create(Math), { random() { randomCalls++; return 0.42; } }),
  };
  if (!native) host.AudioContext = class {
    constructor() { this.state = 'running'; this.currentTime = 1; this.sampleRate = 48000; this.destination = node(); }
    createGain() { const g = { ...node(), gain: param() }; gains.push(g); return g; }
    createBiquadFilter() { return { ...node(), frequency: param(), Q: param() }; }
    createDynamicsCompressor() { return { ...node(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }; }
    createBuffer(channels, length, sampleRate) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      const b = { numberOfChannels: channels, length, sampleRate, duration: length / sampleRate, getChannelData: i => data[i] };
      buffers.push(b); return b;
    }
    createBufferSource() {
      const s = { ...node(), playbackRate: param(), start(at, offset) { this.started = [at, offset]; },
        stop() { this.stopped = true; this.onended?.(); } };
      sources.push(s); return s;
    }
  };
  host.window = host;
  vm.runInNewContext(code('audio.js'), host);
  return { host, audio: host.SA.Audio, buffers, sources, gains, network, randomCalls: () => randomCalls };
}

async function checkEngine() {
  const e = engine(), names = Object.keys(e.audio.BANK).filter(n => n.startsWith('terrain.'));
  assert.equal(names.length, 29);
  for (const name of names) {
    // 描述先于生成与分析，逐条缓冲均独立短于三十秒。
    const spec = e.audio.BANK[name].synth;
    assert(spec.seconds > 0 && spec.seconds < 30);
    await e.audio.load([name]);
    assert(e.audio.ready(name), name);
    const b = e.buffers.at(-1);
    assert.equal(b.sampleRate, 24000);
    assert.equal(b.numberOfChannels, spec.ambient ? 2 : 1);
    assert.equal(b.duration, spec.seconds);
    for (let ch = 0; ch < b.numberOfChannels; ch++) {
      const data = b.getChannelData(ch);
      let peak = 0, sum = 0;
      for (const sample of data) { assert(Number.isFinite(sample)); peak = Math.max(peak, Math.abs(sample)); sum += sample * sample; }
      const rms = Math.sqrt(sum / data.length);
      assert(peak < 0.95 && rms > 0.0001, `${name} 幅度异常 ${peak}/${rms}`);
      if (spec.ambient) assert(Math.abs(data[0] - data.at(-1)) < Math.max(0.04, rms * 4), name + ' 环点突变');
      else assert.equal(Math.abs(data[0]), 0, name + ' 起音必须有包络');
    }
  }
  assert.equal(e.randomCalls(), 0, '生成音效不得使用全局随机源');
  assert.equal(e.network.length, 0, '自制地形声音不能触发网络请求');
  const count = e.buffers.length;
  await e.audio.load(names);
  assert.equal(e.buffers.length, count, '重复进入必须复用短缓冲');
  const first = e.buffers[0], second = engine();
  await second.audio.load([names[0]]);
  const hash = b => createHash('sha256').update(new Uint8Array(b.getChannelData(0).buffer)).digest('hex');
  assert.equal(hash(first), hash(second.buffers[0]), '独立启动的同一地形声应可复现');

  e.audio.loop(names[0], 'terrain'); e.audio.loop(names[0], 'terrain', { vol: 0.7 });
  assert.equal(e.sources.length, 1, '连续更新只能持有一个环境声部');
  e.audio.settings({ mute: true });
  assert(e.sources[0].stopped && e.sources[0].disconnected, '静音必须停止且释放节点');
  e.audio.loop(names[0], 'terrain'); assert.equal(e.sources.length, 1);
  e.audio.settings({ mute: false }); e.audio.loop(names[0], 'terrain');
  assert.equal(e.sources.length, 2, '恢复后只建立一个新声部');
  e.audio.stop('terrain'); assert(e.sources[1].stopped);
  e.audio.play('terrain.ice.fracture');
  assert.equal(e.sources.length, 3);
  e.audio.stopEffects(); assert(e.sources[2].stopped, '离场必须撤回已有材料断裂尾声');
  // 重车在一秒内连续触发三档，前两声的衰减尾音尚未结束。逐一检查真正启动的声源。
  for (const material of ['ice', 'stone']) {
    const name = 'terrain.' + material + '.strain', first = e.sources.length;
    for (let stage = 1; stage <= 3; stage++) {
      e.audio.ctx().currentTime += 0.33;
      e.audio.play(name, { vol: 0.4 + stage * 0.19 });
      assert(e.sources[first + stage - 1]?.started, name + ' 第 ' + stage + ' 档预警未起音');
    }
    e.audio.ctx().currentTime += 0.1;
    assert.equal(e.audio.play(name), null, '额外的同材质声不能无限叠加');
    e.audio.stopEffects();
    assert(e.sources.slice(first).every(s => s.stopped), '离场应立即收住未结束的预警');
  }
  const n = engine(true); await n.audio.load(names);
  assert.equal(n.network.length, 0, '无 Web Audio 时不能请求不存在的合成 WAV');
  console.log('29 组短缓冲的格式、数值、环点、缓存、独立噪声、单声部和静音释放通过');
}

function checkRouting() {
  const { context, SA } = loadGame();
  SA.S.load(); SA.go = () => {};
  context.setInterval = () => 1; context.clearInterval = () => {};
  for (const name of ['audio.js', 'battle-audio.js']) vm.runInContext(code(name), context);
  const bank = SA.Audio.BANK, loaded = new Set(), heard = [], loops = new Map(), music = [];
  let now = 0;
  context.performance = { now: () => now };
  SA.Audio.prime = (...names) => names.forEach(n => loaded.add(n));
  SA.Audio.load = (names = []) => names.forEach(n => loaded.add(n));
  SA.Audio.ready = n => loaded.has(n);
  SA.Audio.play = (n, options) => heard.push({ n, options });
  const loopOptions = new Map();
  SA.Audio.loop = (n, key, options) => { loops.set(key, n); loopOptions.set(key, options); };
  SA.Audio.stop = key => loops.delete(key);
  SA.Audio.stopEffects = () => loops.clear(); SA.Audio.duck = () => {};
  SA.Audio.campaignMusic = n => {
    const track = { n }; music.push(track);
    return { resume() { track.playing = true; }, pause() { track.playing = false; }, setLevel() {},
      finish() {}, fadeOut() { track.disposed = true; }, dispose() { track.disposed = true; } };
  };
  SA.Audio.terrainMusic = n => SA.Audio.campaignMusic('terrain:' + n);
  const { pools } = require('./audio-orchestra/music.json');
  const catalog = ['quarry', ...Object.keys(SA.TERRAINS)].map(id => ({ id, scored: !!SA.TerrainFields[id] }));
  assert.equal(catalog.filter(row => row.scored).length, 23);
  assert.equal(catalog.filter(row => !row.scored).length, 16);
  for (const { id } of catalog) assert(pools[id]?.length >= 3, id);
  const stage = SA.Camp.stage(0, 0);
  function start(id, extra = {}) {
    loaded.clear(); heard.length = 0; loops.clear(); music.length = 0;
    const b = SA.Battle.startState({ mode: 'friendly', terrain: id, enemyVehicle: stage.vehicle, ...extra });
    const a = SA.BattleAudio.make({ getB: () => b, scene: 'rural' });
    return { b, a };
  }
  // 实际声音出口同名限流。不同材料不互相压掉，换局后第一声不能沿用上一局冷却。
  for (let round = 0; round < 2; round++) {
    const { b, a } = start('pithead'), x = b.p.pivX;
    for (const [kind, name] of [['land', 'impact.fall'], ['wire', 'mechanism.lock'], ['gate', 'hit.metal.heavy'],
      ['wreck', 'crush.machine'], ['brick', 'ram.thud'], ['crate', 'hit.thud']]) {
      const before = heard.length;
      for (let i = 0; i < 10; i++) a.event('contact', { kind, x, speed: 100, mass: 3 });
      assert.equal(heard.length, before + 1);
      assert.equal(heard.at(-1).n, name);
      assert(bank[name]);
    }
    for (const [kind, name] of [['sentry', 'hit.metal.light'], ['cauldron', 'hit.ricochet']]) {
      const before = heard.length;
      for (let i = 0; i < 10; i++) {
        a.event('mob', { action: 'hit', cause: 'bullet', x, kind, deflect: kind === 'cauldron' });
        a.event('impact', { x, mobHit: true });
      }
      assert.equal(heard.length, before + 1);
      assert.equal(heard.at(-1).n, name);
      assert(bank[name]);
    }
    a.dispose();
  }
  for (const row of catalog.filter(t => t.scored)) {
    const { b, a } = start(row.id, SA.CampUI.terrainTrial(row.id, false));
    assert.equal(music.length, 1); assert.equal(music[0].n, 'terrain:' + row.id);
    const before = JSON.stringify([b.t, b.p.v, b.e.v, b.ter.damage]);
    for (let i = 0; i < 3; i++) a.tick(1 / 60);
    assert(bank[loops.get('bt-terrain-air')], row.id + ' 缺少主题环境');
    assert.equal(loops.get('bt-crowd'), undefined, row.id + ' 不能叠通用人群底声');
    for (const kind of ['ice', 'glass', 'girder', 'rotten', 'pier']) {
      for (const action of ['chip', 'strain', 'fracture']) {
        now += 500;
        a.event('terrainDamage', { action, kind, x: b.p.pivX, stage: 2, damage: 15 });
        assert(heard.at(-1).n.startsWith('terrain.'), kind + '/' + action);
      }
    }
    assert.equal(JSON.stringify([b.t, b.p.v, b.e.v, b.ter.damage]), before, '声音不能修改模拟状态');
    a.stop(); assert.equal(loops.size, 0);
    a.tick(1 / 60); assert(loops.has('bt-terrain-air'));
    a.dispose(); assert.equal(loops.size, 0); assert(music[0].disposed);
  }
  for (const id of ['tower', 'channel', 'floe']) {
    const { a } = start(id, { trial: { version: 'v12', seed: 48 } });
    a.tick(1 / 60); assert(!loops.has('bt-terrain-air')); assert.equal(music.length, 0); a.dispose();
  }
  for (const row of catalog.filter(t => !t.scored)) {
    const { a } = start(row.id); assert.equal(music.length, 0, row.id + ' 未通过专曲不能接入'); a.dispose();
  }
  // 两张原始长地貌复用已有风声，但山脊更开阔、盆地更收敛；均不增加正式配乐。
  const winds = [];
  for (const id of ['spur', 'basin']) for (const trial of [false, true]) {
    const { b, a } = start(id, trial ? SA.CampUI.terrainTrial(id, false) : {});
    assert.equal(b.ter.id, id); a.tick(1 / 60);
    assert.equal(loops.get('bt-terrain-air'), 'terrain.amb.wind', id + ' 未接入风声');
    assert.equal(loops.get('bt-crowd'), undefined); assert.equal(music.length, 0);
    if (!trial) winds.push(loopOptions.get('bt-terrain-air'));
    a.stop(); assert.equal(loops.size, 0); a.tick(1 / 60); assert(loops.has('bt-terrain-air'));
    a.dispose(); assert.equal(loops.size, 0);
  }
  assert(winds[0].vol > winds[1].vol && winds[0].rate > winds[1].rate, '山脊与盆地应保留两种强度风声');
  // 五个旧场只对地形试驾开放。正式战役、普通友谊赛、旧录制和旧版试驾均保留原路由。
  const oldAir = { logging: 'timber', quarry: 'wind', foundry: 'foundry', canal: 'water', marsh: 'water' };
  for (const [id, profile] of Object.entries(oldAir)) {
    const trial = SA.CampUI.terrainTrial(id, false);
    for (const [mode, extra, enabled] of [
      ['试驾', trial, true], ['普通友谊赛', {}, false], ['战役', { mode: 'campaign' }, false],
      ['旧回放', { ...trial, replay: true }, false],
      ['旧版试驾', { ...trial, trial: { ...trial.trial, version: 'v12' } }, false],
      ['战役携带试驾标记', { ...trial, mode: 'campaign' }, false],
      ['开场', { ...trial, openingDuel: true }, false],
    ]) {
      const { b, a } = start(id, extra); assert.equal(b.ter.id, id); a.tick(1 / 60);
      assert.equal(loops.get('bt-terrain-air'), enabled ? 'terrain.amb.' + profile : undefined, id + '/' + mode);
      assert(music.every(t => !t.n.startsWith('terrain:')), id + '/' + mode + ' 不得接入待定专曲');
      const expectedMusic = extra.openingDuel ? ['Grand Exhibition'] : extra.mode === 'campaign' ? ['Backyard Rumble'] : [];
      assert.deepEqual(music.map(t => t.n), expectedMusic, id + '/' + mode + ' 必须保留原有选曲');
      // 林场的倒木和老桩在普通对局也能打断。旧声音分支应沿用木料碎响，不能回落到机械解体声。
      if (id === 'logging' && ['试驾', '普通友谊赛', '战役'].includes(mode)) {
        for (const kind of ['log', 'trunk']) {
          now += 500; heard.length = 0;
          a.event('terrain', { action: 'break', kind, x: b.p.pivX });
          assert.equal(heard.at(-1)?.n, enabled ? 'terrain.wood.fracture' : 'crush.wood', mode + '/' + kind);
        }
      }
      if (enabled) {
        assert.equal(loops.get('bt-crowd'), undefined); assert.equal(music.length, 0);
        a.stop(); assert.equal(loops.size, 0); a.tick(1 / 60); assert(loops.has('bt-terrain-air'));
      }
      a.dispose(); assert.equal(loops.size, 0);
    }
  }
  console.log('23 张实际地图的配乐与声场、材料事件、暂停重试离场、规则只读及旧比较隔离通过');
  console.log('山脊和盆地4组风声、5张旧图35组试驾及原声隔离、原配乐分派与离场释放通过');
}

checkEngine().then(checkRouting).catch(error => { console.error(error); process.exitCode = 1; });
