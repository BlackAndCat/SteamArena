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
  const param = () => ({ setTargetAtTime() {}, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = () => ({ connect(to) { return to; }, disconnect() {}, gain: param(), frequency: param(), Q: {} });
  const test = {
    SA: { RELEASE: true }, performance: { now: () => now }, addEventListener() {},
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
      Camp: { backfill() {} }, Story: { title() {} } });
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
  const media = audio.campaignMusic('test');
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
test('地形曲提前接段、整曲循环，暂停与切窗按实际播放位置恢复', async () => {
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
    assert.equal(network[0].url, audio.base + 'music/terrain/tower-' + i + '.ogg');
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
  assert(network[0].url.endsWith('/dover-2.ogg'));
  network.shift().done(); await tick();
  assert(nodes[10].buffer.url.endsWith('/dover-2.ogg'));
  retry.dispose();
});

test('仅支持原生媒体时地形曲按段循环，失焦和静音仍生效', async () => {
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
    assert(!clip.paused && clip.src.endsWith('/ford-' + i + '.ogg'));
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
