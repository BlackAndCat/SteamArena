// 用虚拟网络和解码时钟验证短音效调度，不读取录音，也不创建真实扬声器。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const test = require('node:test');
const source = fs.readFileSync(path.join(__dirname, '../js/audio.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function host(native = false, starting = false) {
  const timers = new Set(), network = [], decoding = [], played = [];
  let now = 0;
  const node = () => ({ connect(to) { return to; }, disconnect() {}, gain: { setTargetAtTime() {} }, frequency: {}, Q: {} });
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

test('循环声缺失时限频，恢复后重新起音', missing);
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
