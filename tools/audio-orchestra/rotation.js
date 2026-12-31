// 在仓库根执行 node tools/audio-orchestra/rotation.js。用头表代替波形，让真实候选引擎跑完整轮换。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const music = require('./music.json'), heads = require('./headers.json');
const { SA: game } = require('../game-runtime').loadGame();
const { stages } = require('../fixed-balance');
const origin = 'http://localhost/game/';
const parts = new Map(music.tracks.flatMap(t => t.parts.map((p, index) => [p.file,
  { id: t.id, index, duration: heads[p.file].seconds }])));
const plays = [], active = new Set(), warnings = [];
const idle = () => {};
const gain = () => ({
  gain: { value: 1, cancelScheduledValues: idle, cancelAndHoldAtTime: idle, setValueAtTime: idle, linearRampToValueAtTime: idle },
  connect(to) { return to; }, disconnect: idle,
});
const ctx = {
  state: 'running', currentTime: .1, createGain: gain,
  createBufferSource() {
    return { ...gain(), stop: idle, start(at, offset, duration) {
      assert(offset >= 0 && duration > 0 && duration < 30 && offset + duration <= this.buffer.duration + 1e-6);
      plays.push({ at, offset, duration, buffer: this.buffer, src: this });
    } };
  },
  decodeAudioData(part) { assert(part?.duration < 30); return part; },
};
const desk = {
  input: gain, volume: () => gain().gain, count: () => active.size, setSpace: idle,
  reserve(bus, id) {
    assert.equal(bus, 'music');
    assert(active.size < 2);
    active.add(id);
    return () => active.delete(id);
  },
};
const world = {
  SA: {}, location: new URL(origin + '?audioLab=1'), URL,
  document: { currentScript: { src: origin + 'js/audio-lab.js' }, addEventListener: idle },
  console: { warn: (...args) => warnings.push(args.map(String).join(' ')) },
  async fetch(url) {
    assert(url.href.startsWith(origin));
    const file = decodeURIComponent(url.href.slice(origin.length));
    return { ok: true, json: () => file.endsWith('/music.json') ? music : { version: 1, sounds: {} },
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
const lab = world.SA.AudioLab({ settings: () => ({ mute: false, master: 1, ui: .6, music: 1, sfx: .7 }) }, () => ctx, idle);
const available = new Set(), routes = new Set();
let previous, calls = 0;

// 先从战役、突围等实际参数寻址，再按场景键覆盖兜底。全程共用一份历史，跨场不能重播。
async function check(key, opts, terrain) {
  const pool = music.pools[key], heard = new Set();
  for (let i = 0; i <= pool.length; i++) {
    const handle = opts && world.SA.AudioLab.battle({ opts, ter: { id: terrain } }, 'qual', 'Iron Clash', 0);
    if (handle) handle.resume();
    else world.SA.AudioLab.menu(key);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(warnings, []);
    const steps = plays.splice(0);
    assert(steps.length, key);
    const first = steps[0], id = first.buffer.id, track = music.tracks.find(t => t.id === id);
    assert(pool.includes(id), key + '/' + id);
    assert.notEqual(id, previous, key);
    if (!i) assert.equal(id, pool.find(k => k !== previous), key);
    const start = music.overrides[key]?.[id] ?? music.startSeconds[id] ?? 0;
    // 末片可能比交叉淡变还短。按出段、回段各自的原曲坐标和时钟逐片核验，
    // 不能把两条重叠的声音按起音时间混排，否则会误判淡变内部的正常片缝。
    const loop = track.loop;
    const span = Math.min(24, loop.end - start + loop.end - loop.start - loop.fade);
    let at = first.at, position = start;
    for (const p of steps) {
      if (Math.abs(position - loop.end) < 1e-6) {
        at -= loop.fade;
        position = loop.start + Math.max(0, first.at - at);
        at = Math.max(first.at, at);
      }
      const actual = track.parts.slice(0, p.buffer.index).reduce((s, v) => s + v.duration, 0) + p.offset;
      assert(Math.abs(actual - position) < 1e-6 && Math.abs(p.at - at) < 1e-6, id + ' 片缝或起点');
      at += p.duration;
      position += p.duration;
      assert(position <= loop.end + 1e-6 && at <= first.at + span + 1e-6, id + ' 越界');
    }
    assert(span > 0 && Math.abs(at - first.at - span) < 1e-6, key + ' 短窗');
    for (const p of steps) { assert.equal(p.buffer.id, id); p.src.onended?.(); }
    handle?.dispose();
    assert.equal(active.size, 0);
    heard.add(id);
    available.add(id);
    previous = id;
    calls++;
  }
  assert.deepEqual(heard, new Set(pool), key);
  routes.add(key);
}

async function run() {
  await lab.setup;
  for (const k of ['title', 'garage', 'arena']) await check(k);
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
  assert.deepEqual(available, new Set(music.tracks.filter(t => t.bus === 'music').map(t => t.id)));
  console.log(JSON.stringify({ routes: routes.size, calls, tracks: available.size }));
}
run().catch(e => { console.error(e); process.exitCode = 1; });
