// 在仓库根执行 node tools/audio-orchestra/rotation.js。只用头表和虚拟时钟驱动主线，不读取任何波形。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const music = require('./music.json'), heads = require('./headers.json');
// 在标题池最前插入一个待审副本。若游玩入口错误放行，将在第一轮取到错误的首曲或分片。
const pendingTrack = { ...music.tracks.find(t => t.bus === 'music'), auditionOnly: true, id: 'probe.pending',
  parts: [{ file: 'tools/audio-orchestra/music/probe-pending.ogg', duration: 1 }] };
const staged = { ...music, tracks: [pendingTrack, ...music.tracks],
  pools: { ...music.pools, title: [pendingTrack.id, ...music.pools.title] } };
// 把本轮待听键原样送入游玩加载器，再把其中一件置于已选循环的首位，同时覆盖整键与混合变体。
const review = Object.entries(require('./sfx.json').sounds)
  .filter(([, spec]) => spec.variants.some(p => p.file.startsWith('tools/audio-orchestra/sfx/review-')));
const pendingEffects = review.flatMap(([, spec]) => spec.variants);
assert.equal(review.length, 70);
assert.equal(pendingEffects.length, 89);
assert(pendingEffects.every(p => p.auditionOnly === true && p.gainDb === 0));
const sfx = { version: 1, sounds: { ...Object.fromEntries(review), bed: { bus: 'ambience',
  variants: [pendingEffects[0], { file: 'audio/bed.wav', duration: 1, gainDb: 0 }] } } };
const { SA: game } = require('../game-runtime').loadGame();
const { stages } = require('../fixed-balance');
const origin = 'http://localhost/game/';
const parts = new Map(music.tracks.flatMap(t => t.parts.map((p, index) => [p.file,
  { id: t.id, index, duration: heads[p.file].seconds }])));
const plays = [], active = new Set(), warnings = [], pending = new Set();
const settle = () => new Promise(resolve => setImmediate(resolve));
const idle = () => {};
const gain = () => ({
  gain: { value: 1, ramps: [], cancelScheduledValues: idle, cancelAndHoldAtTime: idle, setValueAtTime: idle,
    linearRampToValueAtTime(value, at) { this.ramps.push([value, at]); } },
  connect(to) { return to; }, disconnect: idle,
});
const ctx = {
  state: 'running', currentTime: .1, createGain: gain,
  createBufferSource() {
    return { ...gain(), connect(edge) { return this.edge = edge; },
      stop(at = ctx.currentTime) { this.end = Math.min(this.end, at); }, start(at, offset, duration) {
      assert(offset >= 0 && duration > 0 && duration < 30 && offset + duration <= this.buffer.duration + 1e-6);
      this.end = at + duration;
      pending.add(this);
      plays.push({ at, offset, duration, buffer: this.buffer, src: this });
    } };
  },
  decodeAudioData(part) { assert(part?.duration < 30); return part; },
};
const desk = {
  input: gain, volume: () => gain().gain, count: () => active.size, setSpace: idle, stopBus: idle, reset: idle,
  reserve(bus, id, priority, at, stop, cost) {
    assert.equal(bus, 'music');
    assert(active.size < 2);
    assert.equal(cost, 2, '每曲只保留正在播放与预排的两个片位');
    active.add(id);
    return () => active.delete(id);
  },
};
const events = {}, on = (key, fn) => { events[key] = fn; };
// 两份清单和第一首的首片各断流一次，不能让整局缺声。短音超时另由队列用例核对。
const failed = new Set();
const world = {
  SA: { RELEASE: true }, location: new URL(origin), URL, AbortController, AbortSignal,
  addEventListener: on,
  document: { hidden: false, currentScript: { src: origin + 'js/audio-lab.js' }, addEventListener: on },
  console: { warn: (...args) => warnings.push(args.map(String).join(' ')) },
  async fetch(url, options) {
    assert(url.href.startsWith(origin));
    const file = decodeURIComponent(url.href.slice(origin.length));
    if (failed.size < 3 && !failed.has(file)) {
      failed.add(file);
      throw Error('首次请求断流 ' + file);
    }
    assert(options.signal instanceof AbortSignal, file);
    return { ok: true, json: () => file.endsWith('/music.json') ? staged : sfx,
      arrayBuffer: () => parts.get(file) };
  },
};
world.window = world;
vm.createContext(world);
function load(name) {
  vm.runInContext(fs.readFileSync('js/' + name + '.js', 'utf8'), world, { filename: name });
}
load('audio-mix');
world.SA.AudioMix.prepare = async () => {};
world.SA.AudioMix.create = () => desk;
load('audio-lab');
const sliders = { mute: false, master: 1, ui: .6, music: 1, sfx: .7 };
const lab = world.SA.AudioLab({ settings: patch => Object.assign(sliders, patch), stopEffects: idle }, () => ctx, idle);
const available = new Set(), routes = new Set();
let previous, calls = 0;

// 浏览器在声源结束后才派发 ended。换场取消过的节点也要清掉，不能借测试宿主替播放器续片。
async function advance(time) {
  while (pending.size) {
    const node = [...pending].sort((a, b) => a.end - b.end)[0];
    if (node.end > time) break;
    ctx.currentTime = Math.max(ctx.currentTime, node.end);
    pending.delete(node);
    node.onended?.();
    await settle();
    assert.deepEqual(warnings, []);
    assert(pending.size <= 2);
  }
  ctx.currentTime = time;
}

// 先从战役、突围等实际参数寻址，再按场景键覆盖兜底。全程共用一份历史，跨场不能重播。
async function check(key, opts, terrain) {
  const pool = music.pools[key].filter(id => !music.tracks.find(t => t.id === id).auditionOnly), heard = new Set();
  for (let i = 0; i <= pool.length; i++) {
    const handle = opts && world.SA.AudioLab.battle({ opts, ter: { id: terrain } }, 'qual', 'Iron Clash', 0);
    if (handle) handle.resume();
    else world.SA.AudioLab.menu(key);
    await settle();
    assert.deepEqual(warnings, []);
    assert.equal(plays.length, 2, key);
    const first = plays[0], id = first.buffer.id, track = music.tracks.find(t => t.id === id);
    assert(pool.includes(id), key + '/' + id);
    assert.notEqual(id, previous, key);
    if (!i) assert.equal(id, pool.find(k => k !== previous), key);
    const start = music.overrides[key]?.[id] ?? music.startSeconds[id] ?? 0;
    // 先核对原来的 24 秒窗，再走到第二次回环之后。普通片缝严格相接，只有回环交叠。
    const loop = track.loop;
    const span = loop.end - start + loop.end - loop.start - loop.fade;
    await advance(first.at + 24);
    assert(plays.some(p => p.at <= first.at + 24 && p.src.end > first.at + 24), key + ' 在 24 秒断音');
    await advance(first.at + span + .1);
    const steps = plays.splice(0);
    let at = first.at, position = start, wraps = 0;
    for (const p of steps) {
      if (Math.abs(position - loop.end) < 1e-6) {
        at -= loop.fade;
        position = loop.start;
        wraps++;
      }
      const actual = track.parts.slice(0, p.buffer.index).reduce((s, v) => s + v.duration, 0) + p.offset;
      assert(Math.abs(actual - position) < 1e-6 && Math.abs(p.at - at) < 1e-6, id + ' 片缝或起点');
      at += p.duration;
      position += p.duration;
      assert.equal(p.buffer.id, id);
      assert(position <= loop.end + 1e-6, id + ' 越界');
    }
    assert.equal(wraps, 2, key);
    if (handle) handle.dispose();
    else world.SA.AudioLab.menu('battle');
    await advance(ctx.currentTime + 2);
    assert.equal(plays.length, 0, '撤场后旧曲仍在续排');
    assert.equal(pending.size, 0);
    assert.equal(active.size, 0);
    heard.add(id);
    available.add(id);
    previous = id;
    calls++;
  }
  assert.deepEqual(heard, new Set(pool), key);
  routes.add(key);
}

// 第二幕首战从第 41 秒切入。验证普通接缝、回环相位、显隐与手动暂停的优先级。
async function lifecycle() {
  // 另走一遍旧版 Web Audio 的参数自动化，验证序战压低配乐和退场不要求新接口。
  ctx.createGain = () => {
    const node = gain();
    delete node.gain.cancelAndHoldAtTime;
    return node;
  };
  const battle = () => world.SA.AudioLab.battle({ opts: { stageKey: '2,0' }, ter: { id: 'flat' } }, 'flat');
  const near = (a, b) => assert(Math.abs(a - b) < 1e-6, [a, b].join(' / '));
  const track = music.tracks.find(t => t.id === 'Clockwork Tea');
  const { start, end, fade } = track.loop;
  let handle;
  for (const id of music.pools['stage.2,0']) {
    handle = battle(); handle.resume();
    await settle();
    if (plays[0].buffer.id === track.id) break;
    handle.dispose(); await advance(ctx.currentTime + 1); plays.length = 0;
  }
  assert.equal(plays[0].buffer.id, track.id);
  near(plays[0].offset + track.parts[0].duration, 41);
  const remaining = 1 / 48000;
  await advance(plays[0].src.end - remaining);
  handle.pause();
  plays.length = 0;
  lab.settings({ mute: true }); lab.settings({ mute: false });
  events.blur(); events.focus();
  await advance(ctx.currentTime + 2);
  assert.equal(plays.length, 0, '失焦或解除静音不能越过显式暂停');
  handle.resume(); await settle();
  near(plays[0].duration, remaining);
  near(plays[0].src.end, plays[1].at);
  const position = track.parts[0].duration + track.parts[1].duration - remaining;
  await advance(plays[0].at + end - position - fade / 2);
  events.blur();
  world.document.hidden = true; events.visibilitychange(); events.focus();
  plays.length = 0;
  await advance(ctx.currentTime + 60);
  assert.equal(plays.length, 0);
  world.document.hidden = false; events.visibilitychange();
  await settle();
  assert.equal(plays.length, 2);
  near(plays[0].duration, fade / 2);
  near(plays[1].at, plays[0].at);
  near(plays[1].offset, start + fade / 2);
  for (const p of plays) near(p.src.edge.gain.ramps[0][0], Math.SQRT1_2);
  lab.settings({ music: .5 });
  assert.equal(plays.length, 2);
  handle.setLevel(.035, .08);
  handle.fadeOut(.4); await advance(ctx.currentTime + 1);
  ctx.createGain = gain;
  assert.equal(pending.size + active.size, 0);
  plays.length = 0;

  // 网络桩故意无视 abort，切场后才返回。已经退掉的歌曲不能再起声或抢占名额。
  const fetch = world.fetch;
  let finish, signal;
  world.fetch = (url, options) => new Promise(resolve => {
    signal = options.signal;
    finish = () => resolve(fetch(url, options));
  });
  handle = battle(); handle.resume(); await settle();
  handle.fadeOut(); assert(signal.aborted);
  world.fetch = fetch;
  const decode = ctx.decodeAudioData;
  let decodes = 0;
  ctx.decodeAudioData = part => { decodes++; return decode(part); };
  finish(); await settle();
  ctx.decodeAudioData = decode;
  assert.equal(decodes, 0, '已经取消的分片不再解码');
  assert.equal(plays.length + pending.size + active.size, 0);
  assert.deepEqual(warnings, []);
}

// 持续声每帧续报。资源暂缺时限制失败请求，恢复后同一键仍然能够解码。
async function interruptedLoop() {
  const fetch = world.fetch, start = ctx.currentTime;
  let requests = 0;
  world.fetch = async (url, options) => {
    assert.equal(url.href, origin + 'audio/bed.wav');
    assert(options.signal instanceof AbortSignal);
    requests++;
    return { ok: ctx.currentTime >= start + 8, arrayBuffer: () => ({ duration: 1 }) };
  };
  for (let i = 0; i < 180; i++) {
    ctx.currentTime = start + i / 60;
    lab.loop('bed', 'near');
    await settle();
  }
  assert.equal(requests, 2);
  assert.equal(warnings.length, requests);
  assert(warnings.every(line => line.includes('audio/bed.wav')));
  assert(!lab.ready('bed'));
  ctx.currentTime = start + 8;
  await lab.load(['bed']);
  assert(lab.ready('bed') && requests === 3);
  world.fetch = fetch;
}

async function run() {
  await lab.setup;
  const keys = review.map(([key]) => key);
  assert.equal((await lab.load(keys)).length, 0);
  for (const key of keys) {
    assert(!lab.ready(key), key);
    assert.equal(lab.play(key), null, key);
  }
  for (const k of ['title', 'garage', 'arena']) await check(k);
  assert.equal(failed.size, 3);
  await check('opening', { openingDuel: true, mode: 'campaign' }, 'flat');
  for (const { stageKey, st } of stages(game))
    await check('stage.' + stageKey, { stageKey, boss: st.boss, mode: 'campaign' }, st.terrain || 'flat');
  for (const line of game.SIDE_LINES) for (const ep of line.episodes)
    await check(ep.id, { sideId: ep.id, mode: 'side' }, ep.terrain);
  for (const board of ['gauntlet', 'pressure']) for (const { field } of game.Gauntlet.fields)
    await check(board + ':' + field, { gauntlet: {}, board }, field);
  for (const k of Object.keys(music.pools).filter(k => /^(qualifier|commercial|honor):/.test(k)))
    await check(k, { mode: 'campaign', stageKey: k }, 'flat');
  for (const [round, op] of game.OPPONENTS.entries())
    await check('tournament:' + round, { mode: 'tournament', round }, op.terrain || 'flat');
  for (let i = 0; i < game.CAMPAIGN.length; i++) await check('act.' + i, { stageKey: i + ',99' }, 'flat');
  await check('street', { mode: 'street' }, 'flat');
  await check('boss', { mode: 'campaign', boss: true }, 'flat');
  for (const k of Object.keys(music.pools)) if (!routes.has(k)) await check(k);
  assert.deepEqual(available, new Set(music.tracks.filter(t => t.bus === 'music' && !t.auditionOnly).map(t => t.id)));
  await lifecycle();
  await interruptedLoop();
  console.log(JSON.stringify({ routes: routes.size, calls, tracks: available.size, excluded: pendingEffects.length }));
}
run().catch(e => { console.error(e); process.exitCode = 1; });
