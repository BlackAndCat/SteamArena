// 用虚拟网络和解码时钟验证短音效与分段配乐调度，不读取录音，也不创建真实扬声器。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const test = require('node:test');
const source = fs.readFileSync(path.join(__dirname, '../js/audio.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function host(native = false, starting = false, beforeAudio) {
  const timers = new Set(), network = [], decoding = [], played = [];
  let now = 0;
  // 静音也会复位战场的增益与低通包络。
  const param = () => ({ setTargetAtTime() {}, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect(to) { return to; }, disconnect() {}, gain: param(), frequency: param(), Q: {} });
  const test = {
    SA: { RELEASE: true }, performance: { now: () => now }, addEventListener() {}, removeEventListener() {},
    setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout: fn => timers.delete(fn),
    AbortController,
    fetch(url, { signal }) {
      return new Promise(resolve => network.push({ url, signal, done: (ok = true) => resolve({ ok, status: ok ? 200 : 404, arrayBuffer: () => url }) }));
    },
  };
  if (native) test.Audio = class {
    set src(url) { this.url = url; network.push({ url, done: (ok = true) => ok ? this.onloadeddata?.() : this.onerror?.() }); }
    removeAttribute() {}
    load() {}
  };
  else test.AudioContext = class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 48000; }
    createGain() { return node(); }
    createBiquadFilter() { return node(); }
    createDynamicsCompressor() { return { ...node(), threshold: {}, knee: {}, ratio: {}, attack: {}, release: {} }; }
    createBufferSource() { return { ...node(), playbackRate: {}, start() { played.push(this.buffer.url); } }; }
    decodeAudioData(url, success, failure) {
      decoding.push({ url, done: (ok = true) => ok ? success({ url, duration: 1 }) : failure() });
    }
  };
  let finish;
  if (starting) test.SA.gameReady = new Promise(resolve => { finish = resolve; });
  test.window = test;
  beforeAudio?.(test);
  vm.runInNewContext(source, test);
  return { finish, audio: test.SA.Audio, network, decoding, timers, played, advance(ms) { now += ms; } };
}

async function missing() {
  const { audio, network, decoding, played, advance } = host();
  let requests = 0;
  for (let frame = 0; frame < 120; frame++) {
    audio.loop('trial.track.idle', 'engine');
    await tick();
    for (const job of network.splice(0)) { requests++; job.done(false); }
    await tick();
    advance(1000 / 60);
  }
  assert.equal(requests, 1, '失败的循环声不得每帧重试');
  advance(5000);
  audio.loop('trial.track.idle', 'engine');
  await tick();
  assert.equal(network.length, 1);
  network.shift().done();
  await tick();
  decoding.shift().done();
  await tick();
  audio.loop('trial.track.idle', 'engine');
  assert.equal(played.length, 1, '冷却后恢复的录音应能正常起音');
}

async function burst(native) {
  const { audio, network, decoding, timers, finish } = host(native, true);
  const names = ['crush.wood', 'hit.plate', 'trial.track.link', 'trial.track.idle', 'boom', 'boom.big', 'crush.rock'];
  const expected = names.flatMap(name => Array.from({ length: audio.BANK[name].n }, (_, i) => audio.base + audio.file(name, i)));
  let complete = false;
  const all = audio.load(names).then(result => { complete = true; return result; });
  const copy = audio.load(names);
  await tick();
  assert.deepEqual(network.map(item => item.url), [expected[0]]);
  const requested = [network[0].url];
  // 下一帧正好要放排在队尾的声音，必须越过未点播的变体，不应重复下载。
  const urgent = audio.load(['crush.rock']);
  network.shift().done();
  await tick();
  if (!native) {
    assert.equal(network.length, 0, '解码时应保留原下载名额');
    assert(!audio.ready(names[0]));
    decoding.shift().done();
    await tick();
  }
  assert(audio.ready(names[0]));
  assert.equal(network.at(-1).url, audio.base + audio.file('crush.rock', 0));
  assert(!complete);
  // 不再插入新请求，唯一在途录音仍未响应，车间就绪后也应自动恢复三个后台名额。
  finish(true);
  await tick();
  assert.equal(network.length, 3);
  // 排在尾部的动作可以直接使用第四个名额。
  audio.prime('trial.track.idle');
  await tick();
  assert.equal(network.length, 4);
  assert.equal(network.at(-1).url, audio.base + audio.file('trial.track.idle', 0));
  while (network.length || decoding.length) {
    assert(network.length + decoding.length <= 4);
    for (const job of network.splice(0)) { requested.push(job.url); job.done(); }
    await tick();
    for (const job of decoding.splice(0)) job.done();
    await tick();
  }
  assert(complete);
  const result = await all;
  assert.deepEqual(Array.from(result, item => item.url), expected);
  assert.deepEqual(await copy, result);
  assert.equal((await urgent).length, audio.BANK['crush.rock'].n);
  assert.deepEqual(requested.sort(), expected.slice().sort());
  assert.equal(timers.size, 0);
  await audio.load(names);
  assert.equal(network.length, 0);
}

async function stalled(native) {
  const { audio, timers, network, decoding, advance } = host(native);
  const task = audio.load(['trial.track.idle']);
  await tick();
  assert.equal(timers.size, 1);
  for (const timeout of [...timers]) { timers.delete(timeout); timeout(); }
  assert.equal((await task)[0], null);
  if (!native) assert(network[0].signal.aborted);
  advance(5000);
  const next = audio.load(['trial.track.idle']);
  await tick();
  assert.equal(network.length, 2);
  network[1].done();
  await tick();
  if (!native) decoding.shift().done();
  const chosen = (await next)[0];
  assert(chosen);
  network[0].done();
  await tick();
  assert.equal(decoding.length, 0, '过期的网络响应不能再占用解码资源');
  assert.equal((await audio.load(['trial.track.idle']))[0], chosen, '超时的旧响应不能覆盖后来成功的音效');
}

// 首次点击时故意还没有音效模块。页面模拟只运行入口，不访问任何真实存档或媒体。
test('标题手势立即解锁，后到的音效库复用上下文并撤下临时监听', async () => {
  const handlers = new Map();
  let first, created = 0, resumed = 0;
  const { audio, finish } = host(false, true, page => {
    Object.assign(page.SA, { Text: { init() {} }, PX: { init() {} }, S: { load() {} },
      Camp: {}, Story: { title() {} } });
    Object.assign(page, {
      URL, queueMicrotask, location: new URL('https://example.test/'),
      document: { readyState: 'complete', addEventListener() {}, querySelector: () => ({ addEventListener() {} }) },
      addEventListener(type, fn) { if (!handlers.has(type)) handlers.set(type, new Set()); handlers.get(type).add(fn); },
      removeEventListener(type, fn) { handlers.get(type).delete(fn); },
      AudioContext: class extends page.AudioContext {
        constructor() { super(); this.state = 'suspended'; created++; }
        resume() { this.state = 'running'; resumed++; }
      },
    });
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/main.js'), 'utf8'), page);
    assert.equal(created, 0);
    for (const type of ['pointerdown', 'touchstart', 'keydown']) {
      assert.equal(handlers.get(type).size, 1);
      for (const listener of handlers.get(type)) listener();
      assert.equal(resumed, 1);
    }
    first = page.SA.earlyAudioContext;
  });
  assert(first);
  finish(true);
  await tick();
  assert.equal(audio.ctx(), first);
  assert.equal(created, 1);
  for (const group of handlers.values()) assert.equal(group.size, 1);
  first.state = 'suspended';
  for (const listener of handlers.get('keydown')) listener();
  assert.equal(resumed, 2);
});
test('内嵌浏览器拒绝创建上下文时只尝试一次，转用原生媒体', async () => {
  let requests = 0;
  const { audio, network } = host(true, false, page => {
    page.AudioContext = class { constructor() { requests++; throw new Error('受限'); } };
  });
  audio.unlock();
  const first = audio.load(['trial.track.idle']);
  await tick();
  assert.equal(network.length, 1);
  network.shift().done();
  assert((await first)[0]);
  assert.equal(requests, 1);
  assert.equal(audio.ctx(), null);
});
test('原生媒体拒绝异步播放后，下次手势重试，离场后不再播放', async () => {
  const handlers = new Map();
  let plays = 0;
  const { audio } = host(true, false, page => {
    page.document = { addEventListener() {}, removeEventListener() {} };
    page.addEventListener = (kind, fn) => handlers.set(kind, fn);
    page.removeEventListener = (kind, fn) => { if (handlers.get(kind) === fn) handlers.delete(kind); };
    page.Audio = class {
      constructor() { this.paused = true; }
      play() {
        if (++plays === 1) return Promise.reject({ name: 'NotAllowedError' });
        this.paused = false;
      }
      pause() { this.paused = true; }
      removeAttribute() {}
      load() {}
    };
  });
  const media = audio.campaignMusic('Clockwork Workshop');
  media.resume();
  await tick();
  media.resume();
  assert.equal(plays, 1);
  handlers.get('pointerdown')();
  await tick();
  assert.equal(plays, 2);
  media.dispose();
  assert(!handlers.has('pointerdown'));
});
test('循环声缺失时限频，恢复后重新起音', missing);

// 用不等长的四段代替录音。手动推进声卡时钟，让暂停恰好落在接缝之后、结束通知之前。
test('场地曲池提前接段、整曲循环，暂停与切窗按实际播放位置恢复', async () => {
  const nodes = [], events = new Map();
  let focused = true;
  const { audio, network, timers } = host(false, false, page => {
    page.addEventListener = (key, fn) => events.set(key, fn);
    page.removeEventListener = key => events.delete(key);
    page.document = { hasFocus: () => focused, addEventListener: page.addEventListener, removeEventListener: page.removeEventListener };
    page.AudioContext = class extends page.AudioContext {
      async decodeAudioData(url) { return { url, duration: 17 + Number(url.at(-5)) }; }
      createBufferSource() {
        return { ...super.createBufferSource(), start(at, offset) { Object.assign(this, { at, offset }); nodes.push(this); },
          stop() { this.stopped = true; } };
      }
    };
  });
  const song = audio.terrainMusic('tower'), c = audio.ctx();
  assert(!network.length);
  song.resume();
  for (let i = 1; i <= 4; i++) {
    assert.equal(network.length, 1);
    assert.equal(network[0].url, 'tools/audio-orchestra/music/lyria4-02-0' + i + '.ogg');
    network.shift().done(); await tick();
    if (i > 1) {
      const prev = nodes[i - 2];
      c.currentTime = prev.at + prev.buffer.duration;
      assert.equal(nodes[i - 1].at, c.currentTime);
      prev.onended();
    }
  }
  assert.equal(nodes.length, 5);
  assert.equal(nodes[4].buffer, nodes[0].buffer);
  assert.equal(nodes[4].at, nodes[3].at + nodes[3].buffer.duration);
  c.currentTime = nodes[4].at + 2.5;
  focused = false; events.get('blur')();
  assert(nodes[3].stopped && nodes[4].stopped && !nodes[4].onended);
  focused = true; events.get('focus')();
  assert.equal(nodes[5].offset, 2.5);
  assert.equal(nodes[6].at, nodes[5].at + nodes[5].buffer.duration - 2.5);
  c.currentTime = nodes[5].at + 1;
  song.pause(); events.get('focus')(); assert.equal(nodes.length, 7);
  song.resume(); assert.equal(nodes[7].offset, 3.5);
  c.currentTime += 1;
  song.finish(1); song.fadeOut(1); assert.equal(timers.size, 1);
  for (const release of timers) release();
  assert(!events.has('blur') && nodes[8].stopped && !network.length);
  // 刚入场就退出时，迟到的网络响应不得重新起音或继续下载。
  const next = audio.terrainMusic('ford');
  next.resume(); next.fadeOut();
  assert(network[0].signal.aborted);
  network.shift().done(); await tick();
  assert(!network.length && nodes.length === 9);
  // 下一段预取一度失败，当前段仍可播到结束，真实走到接缝才重取。
  const retry = audio.terrainMusic('dover');
  retry.resume(); network.shift().done(); await tick();
  network.shift().done(false); await tick();
  assert(!nodes[9].stopped && !network.length);
  c.currentTime = nodes[9].at + nodes[9].buffer.duration;
  nodes[9].onended();
  assert(network[0].url.endsWith('/lyria4-05-02.ogg'));
  network.shift().done(); await tick();
  assert(nodes[10].buffer.url.endsWith('/lyria4-05-02.ogg'));
  retry.dispose();
});

// 只读已核验的短片元数据，手推声卡时钟。原始长曲、真实解码与扬声器均不参与。
test('序战复用首片，分镜按全曲秒数定位，车间末片失焦后只交接一次', async () => {
  const heads = require('./audio-orchestra/headers.json');
  const nodes = [], events = new Map();
  let focused = true;
  const { audio, network } = host(false, false, page => {
    page.Audio = class {};
    page.addEventListener = (key, fn) => events.set(key, fn);
    page.removeEventListener = key => events.delete(key);
    page.document = { hasFocus: () => focused, addEventListener: page.addEventListener, removeEventListener: page.removeEventListener };
    page.AudioContext = class extends page.AudioContext {
      async decodeAudioData(url) { return { url, duration: heads[url].seconds }; }
      createBufferSource() {
        return { ...super.createBufferSource(), start(at, offset) { Object.assign(this, { at, offset }); nodes.push(this); }, stop() {} };
      }
    };
  });
  async function deliver() { assert.equal(network.length, 1); network.shift().done(); await tick(); }
  audio.preloadOpeningMusic();
  await deliver();
  const opening = audio.campaignMusic('Grand Exhibition');
  opening.resume(); await tick();
  assert(nodes[0].buffer.url.endsWith('/legacy-05-01.ogg'));
  assert(network[0].url.endsWith('/legacy-05-02.ogg'));
  opening.setLevel(.72, 1.8, .12);
  opening.dispose(); await deliver();
  assert.equal(nodes.length, 1);
  const tea = audio.campaignMusic('Clockwork Tea', 41);
  tea.resume();
  let offset = 41;
  while (offset >= heads[network[0].url].seconds) {
    offset -= heads[network[0].url].seconds;
    await deliver();
  }
  const start = network[0].url;
  await deliver(); await deliver();
  assert.equal(nodes[1].buffer.url, start);
  assert(Math.abs(nodes[1].offset - offset) < 1e-6);
  assert.equal(nodes[2].at, nodes[1].at + nodes[1].buffer.duration - offset);
  tea.dispose();
  let next = 0;
  const song = audio.campaignMusic('Blueprint Daydream', 0, () => next++);
  song.resume();
  const ctx = audio.ctx();
  await deliver();
  for (let i = 1; i <= 9; i++) {
    if (i < 9) await deliver();
    const node = nodes[i + 2];
    assert(node.buffer.url.endsWith('/legacy-10-0' + i + '.ogg'));
    ctx.currentTime = node.at + node.buffer.duration;
    if (i < 9) node.onended();
    else { focused = false; events.get('blur')(); }
    assert.equal(next, 0);
  }
  assert(!network.length);
  focused = true; events.get('focus')();
  song.resume();
  assert.equal(next, 1);
  assert.equal(nodes.length, 12);
  assert(!network.length);
});

// 战役会指定 0.8、3.7 或 41 秒的演奏起点。只用已验头的片长跨越两次曲尾，
// 对照首轮的分片和片内位置，含已预排但还没收到结束通知时的暂停。
test('战役分片回环保留原定起点，回环处暂停续播不回到片头', async () => {
  const heads = require('./audio-orchestra/headers.json');
  for (const [name, start] of [['Salvo at Docks', .8], ['Brass Alley', 3.7], ['Clockwork Tea', 41]]) {
    const nodes = [];
    const { audio, network } = host(false, false, page => {
      page.document = { hasFocus: () => true, addEventListener() {}, removeEventListener() {} };
      page.AudioContext = class extends page.AudioContext {
        async decodeAudioData(url) { return { url, duration: heads[url].seconds }; }
        createBufferSource() {
          return { ...super.createBufferSource(), start(at, offset) { Object.assign(this, { at, offset }); nodes.push(this); }, stop() {} };
        }
      };
    });
    const song = audio.campaignMusic(name, start), ctx = audio.ctx();
    song.resume();
    let loops = 0;
    for (let i = 0; i < 15 && loops < 2; i++) {
      while (network.length) { network.shift().done(); await tick(); }
      const now = nodes[i], next = nodes[i + 1];
      ctx.currentTime = now.at + now.buffer.duration - now.offset;
      assert.equal(next.at, ctx.currentTime);
      if (next.buffer.url <= now.buffer.url) {
        assert.equal(next.buffer.url, nodes[0].buffer.url, name);
        assert.equal(next.offset, nodes[0].offset, name);
        if (++loops === 2) {
          ctx.currentTime += .125;
          song.pause(); song.resume();
          assert.equal(nodes[i + 2].buffer, next.buffer);
          assert(Math.abs(nodes[i + 2].offset - next.offset - .125) < 1e-6);
          break;
        }
      }
      now.onended();
    }
    assert.equal(loops, 2);
    song.dispose();
  }
});

test('原生媒体在分片回环后重新定位到战役起点', async () => {
  const heads = require('./audio-orchestra/headers.json');
  let clip;
  const { audio } = host(true, false, page => {
    page.document = { hasFocus: () => true, addEventListener() {}, removeEventListener() {} };
    page.Audio = class {
      constructor() { clip = this; this.paused = true; }
      set src(url) { this.url = url; this.duration = heads[url].seconds; this.currentTime = 0; this.paused = true; }
      play() { this.paused = false; }
      pause() { this.paused = true; }
      removeAttribute() {}
      load() {}
    };
  });
  const song = audio.campaignMusic('Clockwork Tea', 41);
  song.resume(); await tick();
  const offset = 41 - clip.duration;
  clip.onloadedmetadata(); clip.onloadedmetadata(); await tick();
  for (let i = 0; i <= 8; i++) {
    assert(clip.url.endsWith('/legacy-03-0' + (i % 4 + 2) + '.ogg'), clip.url);
    assert.equal(clip.currentTime, i % 4 ? 0 : offset);
    assert(!clip.paused);
    clip.onended(); clip.onloadedmetadata?.(); await tick();
  }
  song.dispose();
});

test('仅支持原生媒体时场地曲池按段循环，失焦和静音仍生效', async () => {
  const events = new Map();
  let clip, focused = true;
  const { audio } = host(true, false, page => {
    page.addEventListener = (key, fn) => events.set(key, fn);
    page.removeEventListener = key => events.delete(key);
    page.document = { hasFocus: () => focused, addEventListener() {}, removeEventListener() {} };
    page.Audio = class {
      constructor() { clip = this; this.paused = true; }
      play() { this.paused = false; }
      pause() { this.paused = true; }
      removeAttribute() {}
      load() {}
    };
  });
  const song = audio.terrainMusic('ford');
  song.resume(); await tick();
  for (const i of [1, 2, 3, 4, 1]) {
    assert(!clip.paused && clip.src.endsWith('/lyria4-09-0' + i + '.ogg'));
    clip.paused = true; clip.onended(); await tick();
  }
  audio.settings({ mute: true }); assert.equal(clip.volume, 0);
  focused = false; events.get('blur')(); assert(clip.paused);
  focused = true; events.get('focus')(); assert(!clip.paused);
  song.dispose(); assert(clip.paused && !events.has('focus'));
});
// 验证真实播放引擎，而非只核对战斗侧传来的声音名称。短音频使用虚拟解码结果。
test('喷流只点火一次，正常收尾沿用原速，静音不补收阀', async () => {
  const sources = [];
  const { audio, network, decoding } = host(false, false, page => {
    page.AudioContext = class extends page.AudioContext {
      createBufferSource() {
        const src = super.createBufferSource();
        src.start = (at, offset) => { src.offset = offset; sources.push(src); };
        src.stop = () => { src.stopped = true; };
        return src;
      }
    };
  });
  const name = 'jet.steam.hit', ready = audio.load([name]);
  await tick(); network.shift().done(); await tick(); decoding.shift().done(); await ready;
  for (let i = 0; i < 30; i++) audio.loop(name, 'hit', { vol: 0.75 });
  assert.equal(sources.length, 1);
  const [jet] = sources;
  assert(jet.loop && jet.offset === 0 && jet.loopStart > 0.3 && jet.loopEnd < 1.9 && jet.loopEnd - jet.loopStart > 1);
  audio.stop('hit', true);
  assert(jet.stopped && sources.length === 2);
  assert.equal(sources[1].offset, audio.BANK[name].tail);
  assert.equal(sources[1].playbackRate.value, 1);
  audio.loop(name, 'hit'); audio.settings({ mute: true }); audio.stop('hit', true);
  assert(sources.length === 3 && sources.every(src => src.stopped));
});
// 以音频时钟上的起止区间计数，能发现「旧声仍在淡出，名额已被重用」的重叠。
// 一条持续环境声、普通一次声与高优先级声同时争抢，长曲另占一条通路。
test('密集战斗共享声部，抢占不在旧声收尾前响起，结束后归还名额', async () => {
  const sources = [];
  const { audio, network, decoding } = host(false, false, page => {
    page.AudioContext = class extends page.AudioContext {
      createBufferSource() {
        const src = super.createBufferSource();
        src.start = at => { src.startAt = at; src.endAt = Infinity; sources.push(src); };
        src.stop = at => { src.endAt = at; };
        return src;
      }
    };
  });
  const name = 'trial.track.idle', loaded = audio.load([name]);
  await tick(); network.shift().done(); await tick(); decoding.shift().done(); await loaded;
  audio.BANK[name].limit = 64;
  audio.loop(name, 'field');
  for (let i = 0; i < 24; i++) {
    audio.ctx().currentTime += 0.04;
    audio.play(name, { priority: i < 20 ? 0 : 3 });
  }
  assert(sources.some(s => s.endAt < Infinity), '重要声没有替换次要声');
  for (const { startAt } of sources) {
    const active = sources.filter(s => s.startAt <= startAt && startAt < s.endAt);
    assert(active.length + 1 <= 18, '含音乐在内实际并发 ' + (active.length + 1));
  }
  audio.stop('field');
  for (const src of sources) src.onended();
  audio.ctx().currentTime += 1;
  assert(audio.play(name, { priority: 0 }));
});
// 音源 stop 调用会替换旧的截止时间。重复暂停既不能延长短泛音，也不能让排到未来的第二声继续响。
test('暂停收回战场合成声和延时气浪，保留界面揭晓音并归还名额', () => {
  const notes = [];
  const { audio } = host(false, false, page => {
    page.AudioContext = class extends page.AudioContext {
      createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
      createBufferSource() {
        const src = super.createBufferSource();
        src.start = at => { src.at = at; src.end = Infinity; notes.push(src); };
        src.stop = at => { src.end = at; };
        return src;
      }
      createOscillator() { return this.createBufferSource(); }
    };
  });
  audio.alarmBell(); audio.railDraft(true); audio.subBoom(1, 0.4);
  assert.equal(notes.length, 13);
  const ends = notes.map(s => s.end);
  audio.rewardChime();
  assert.equal(notes.length, 17);
  const ui = notes.slice(13).map(s => s.end);
  audio.ctx().currentTime = 0.11;
  audio.stopEffects();
  const stopped = notes.slice(0, 13).map(s => s.end);
  assert(stopped.every((t, i) => t <= Math.min(0.18, ends[i]) + 1e-8), '战场余响、风声或延时合成声未截断');
  audio.ctx().currentTime = 0.12;
  audio.stopEffects();
  assert.deepEqual(notes.slice(0, 13).map(s => s.end), stopped);
  assert.deepEqual(notes.slice(13).map(s => s.end), ui);
  for (const src of notes) src.onended();
  audio.ctx().currentTime = 0.2;
  audio.steamWhistle(); audio.subBoom(1);
  assert.equal(notes.length, 22, '上场名额或延时重击抑制串进下一场');
  audio.stopEffects();
  assert(notes.slice(17).every(s => s.end <= 0.271));
});
test('原生媒体喷射复用同一条录音，脱靶后立即释放', async () => {
  let plays = 0, stops = 0;
  const { audio, network, advance } = host(true, false, page => {
    page.Audio = class extends page.Audio {
      play() { plays++; }
      pause() { stops++; }
    };
  });
  const ready = audio.load(['jet.fire']);
  await tick(); network.shift().done(); await ready;
  for (let i = 0; i < 10; i++) { audio.loop('jet.fire', 'jet'); advance(100); }
  audio.stop('jet', true);
  assert.deepEqual([plays, stops], [1, 1]);
  audio.loop('jet.fire', 'jet'); audio.stopEffects();
  assert.deepEqual([plays, stops], [2, 2]);
});
test('旧解码超时后即使返回，也不能覆盖重试结果或额外释放名额', async () => {
  const { audio, timers, network, decoding, advance } = host();
  const names = ['trial.track.idle'];
  const first = audio.load(names);
  await tick();
  network.shift().done();
  await tick();
  const stale = decoding.shift();
  for (const timeout of [...timers]) timeout();
  assert.equal((await first)[0], null);
  assert.equal(timers.size, 0);
  advance(5000);
  const retry = audio.load(names);
  await tick();
  network.shift().done();
  await tick();
  decoding.shift().done();
  const chosen = (await retry)[0];
  assert(chosen);
  audio.load(['crush.wood', 'hit.plate', 'boom', 'boom.big']);
  await tick();
  assert.equal(network.length, 3);
  stale.done();
  await tick();
  assert.equal(network.length, 3);
  assert.equal((await audio.load(names))[0], chosen);
});
for (const native of [false, true]) {
  const name = native ? '原生音频' : 'Web Audio ';
  test(name + '保持请求顺序、优先级、并发上限和变体复用', () => burst(native));
  test(name + '超时后允许重试，旧响应不覆盖新结果', () => stalled(native));
}
