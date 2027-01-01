// 在仓库根运行 node tools/audio-orchestra/capture.js。只输出取证数据，不连接声卡或读写玩家档。
// 与普通对局共用唯一的七轨派发。相同输入再跑一遍，逐步核对战斗事实和每次声音请求。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { loadGame } = require(path.resolve('tools/game-runtime'));
// 仅采集已获准的短件。当前宿主替换输出端，实际入口的武器、命中、拆件和声像计算均保留。
const impact = process.argv[2] === '--impact';
const { pools } = require('./music.json');
const { sounds } = require('./sfx.json');
const read = name => fs.readFileSync('js/' + name + '.js', 'utf8');
const idle = () => {};
const round = x => Math.round(x * 10000) / 10000;

// 直接调用正式 view.emit / tick 和画笔中的碎件步进。记录首个落地/入水位置，不按死亡帧猜测落点。
function run(terrain, main, wing, seed, probe) {
  let view, api, b, sound, frame = 0, tickParts;
  const facts = [], calls = [], feel = {}, active = new Map();
  const { context, SA } = loadGame({ battleView(a) {
    api = a;
    return view = { gameSpeed: () => 1, emit: idle, draw: idle, hudTick: idle };
  } });
  SA.S.reset();
  SA.nav = SA.go = SA.UI.topbar = idle;
  SA.dev.unlockAll();
  SA.RELEASE = false;
  context.location.search = '';
  context.URLSearchParams = URLSearchParams;
  context.performance = { now: () => frame * 1000 / 60 };
  context.setInterval = () => 1;
  context.clearInterval = idle;
  // 规则使用 startSeeded 自己的闭包；这里只给看台和表现侧选音固定起点。
  let audioSeed = seed;
  context.Math = Object.assign(Object.create(Math), { random: () => (audioSeed = Math.imul(1664525, audioSeed) + 1013904223 >>> 0) / 4294967296 });
  for (const name of ['mob-art', 'gauntlet-view', 'battle-mobs', 'battle', 'audio-mix', 'audio-actions', 'war-audio', 'audio', 'battle-audio'])
    vm.runInContext(read(name), context, { filename: name });
  if (probe?.start) b = probe.start(SA);
  else {
    const library = SA.S.Blueprints, presets = library.presets(), ticket = SA.Gauntlet.plan(terrain, 0);
    b = SA.Battle.debug.startSeeded({
      mode: 'campaign', terrain, gauntlet: ticket, allies: [{ vehicle: library.wingman(presets[main - 1]) }],
      wingman: presets[wing - 1], enemyVehicle: ticket.vehicles.at(-1).vehicle,
    }, seed);
    b.keys.right = true;
    b.fireMode = 'all';
  }
  const audio = SA.Audio;
  // 只记录真正发给声音引擎的请求。保留逐发尾音引用、同时发射、环境循环起止及动态参数。
  function push(key, o = {}, extra = {}) {
    const { sample, tailOf, ...params } = o;
    calls.push({ f: frame, key, ...params, tailOf: tailOf?.index, ...extra });
    // 蜘蛛可在起势阶段被击毁，回放必须在实杀的同一步取消本次预警。
    const index = calls.length - 1;
    return { index, stop: () => push('@cancel', { voice: index }) };
  }
  function loop(name, id, o) {
    const old = active.get(id);
    const now = JSON.stringify(o);
    if (!old || old !== now) {
      push(name, o, { loop: id });
      active.set(id, now);
    }
  }
  let track;
  Object.assign(audio, {
    ctx: () => ({ currentTime: frame / 60 }),
    battle(state) { return audio.terrainMusic(state.ter.id); },
    ready: name => !!sounds[name]?.variants.some(v => !v.auditionOnly),
    play: push, loop, stop: id => { if (active.delete(id)) push('@stop', { loop: id }); },
    duck: depth => push('@duck', { depth }), prime: idle, load: idle,
    terrainMusic(id) { track = pools[b.opts.gauntlet ? 'gauntlet:' + id : id][0]; return { resume: idle, pause: idle }; },
    campaignMusic(id) { track = id; return { resume: idle, pause: idle }; },
  });
  for (const key of ['subBoom', 'alarmBell', 'railDraft', 'steamWhistle'])
    audio[key] = (...args) => push('@' + key, { args });
  SA.AudioLab = audio;
  sound = SA.BattleAudio.make({ getB: () => b, scene: 'qual', clockRemaining: api.clockRemaining });
  assert(sound.actions, '未接入正式动作观察器');
  probe?.attach({ SA, b, calls, sound, groundAt: api.groundAt, frame: () => frame });
  const source = read('battle-view').match(/  function stepParts\(dt\) \{[\s\S]*?\n  \}/)[0];
  Object.assign(context, { B: b, BA: sound, groundAt: api.groundAt,
    compact: (parts, keep) => { b.parts = parts.filter(keep); } });
  tickParts = vm.runInContext('(' + source + ')', context);
  view.emit = (type, data) => {
    const { action, kind, x, w, id, p, armor, mobHit, big, damage } = data;
    if (['fire', 'impact', 'mob', 'break', 'ricochet', 'hit'].includes(type))
      facts.push({ f: frame, type, action, kind, x, w, id, p, armor, mobHit, big, damage });
    probe?.observe(type, data);
    sound.observe?.(type, data);
    if (type === 'mob') {
      const add = (tag, x, y, vx, vy, life, col) => {
        if (tag === 'shard' && col?.piece) b.parts.push({ type: tag, x, y, vx, vy, life, col, kind, id });
      };
      SA.GauntletView.event(data, sound.actions?.pieces(data, add) || add, b, feel, idle);
    }
    sound.event(type, data);
    probe?.after();
  };
  view.tick = dt => {
    sound.tick(dt);
    const airborne = b.parts.filter(a => a.col.wreck && !a.landed && !a.down);
    tickParts(dt);
    probe?.tick();
    for (const a of airborne) if (a.down || a.vy < 0 && a.y === api.groundAt(a.x) - 1) {
      const water = b.ter.works?.water?.surfaceAt(a.x);
      const action = water != null && a.y >= water ? 'water' : 'land';
      facts.push({ f: frame, type: 'wreck', action, id: a.id, kind: a.kind, x: a.x });
      a.landed = true;
    }
  };
  const cars = b.allies.map(s => s.chassisId);
  for (frame = 1; frame <= 900; frame++) {
    probe?.drive(frame);
    api.step(1 / 60, probe?.trace);
    assert(!b.done && !b.ending);
  }
  assert.equal(track, pools[b.opts.gauntlet ? 'gauntlet:' + terrain : terrain][0]);
  assert(pools[terrain].includes(track));
  for (const e of calls) assert(e.key.startsWith('@') || audio.ready(e.key), e.key);
  // 截止在第 900 步，离场的循环回收不写进样本。
  sound.actions.dispose();
  return { cars, track, calls, facts, end: b.allies.map(s => [s.pivX, s.taken]) };
}

const events = [];
if (impact) events.push(...require('./impact-capture')(run));
else for (const [space, terrain] of [['open', 'dover'], ['hall', 'parade'], ['tunnel', 'pithead']]) {
  const main = 8, wing = 1, seed = 20261230;
  const record = run(terrain, main, wing, seed);
  assert.equal(JSON.stringify(run(terrain, main, wing, seed)), JSON.stringify(record), terrain);
  const { facts, calls, cars, track, end } = record;
  for (const key of [/^quad\.(load|step)$/, /^trial\.track\./, /^blast\./, /^mob\.(mob-land|mob-water|pot-land|spider-debris)$/,
    /^mob\..+-(hit|break)$/, /^ordnance\.heavy$/, /^war\.drive\.track$/, /^terrain\.amb\./])
    assert(calls.some(call => key.test(call.key)), terrain + ' ' + key);
  events.push({ space, terrain, main, wing, seed, ...record });
  console.error(terrain, { cars, track, end }, Object.fromEntries(['mob', 'fire', 'impact', 'wreck'].map(k =>
    [k, facts.filter(a => a.type === k).length])), [...new Set(calls.map(a => a.key))]);
}
process.stdout.write(JSON.stringify(events, (k, v) => typeof v === 'number' ? round(v) : v) + '\n');
