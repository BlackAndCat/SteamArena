// 从现役七轨直接取实战请求。带定位探针与不带探针的两次运行必须逐步一致。
// 用 node tools/audio-orchestra/capture.js --impact 重采。控制器只操作驾驶、瞄准和扳机。
'use strict';
const assert = require('node:assert/strict');
const { vehicle } = require(require('node:path').resolve('tools/terrain-support-check'));
const shots = { soldier: 'armor-shot', strafe: 'armor-shot', sentry: 'armor-round', mortar: 'armor-lob', drop: 'armor-lob' };
const plate = new Set(['plate', 'armor', 'armor_heavy', 'slope_armor', 'buffer_armor']);
const at = (b, x) => Math.max(0, Math.min(1, (x - b.cam.x) / Math.max(1, b.cam.w)));
const trials = [
  ['floe', 'floe'], ['channel', 'channel'], ['crystal', 'crystal'], ['crates', 'crates'],
  ['retort', 'retort'], ['medium', 'floe'], ['rail', 'parade'], ['cauldron', 'flat'], ['armor', 'flat'],
  ['sentry', 'flat'], ['skirmish', 'flat'], ['heavy', 'floe'],
];

// 木箱和砖墙沿用试驾车，冰上重车复用承重回归的合法装车。所有车都经正式出战校验。
function setup(SA, id, terrain, seed) {
  const debug = SA.Battle.debug, lib = SA.S.Blueprints, presets = lib.presets();
  const rig = quad => SA.CampUI.terrainTrial('quarry', quad).trial.vehicle;
  const car = n => lib.wingman(presets[n - 1]), mobs = terrain === 'flat';
  const p = mobs ? car(id === 'cauldron' ? 4 : id === 'skirmish' ? 5 : 2) : id === 'heavy' ? vehicle({ SA, rig }, false, true) : id === 'medium' ? SA.Camp.stage(1, 3).vehicle : rig(id === 'crystal');
  const e = mobs ? car(2) : id === 'floe' ? vehicle({ SA, rig }, false, true) : rig(['channel', 'medium'].includes(id));
  const options = { mode: 'friendly', terrain, sandboxVehicle: p, enemyVehicle: e };
  if (mobs) options.mobs = [];
  if (id === 'floe' || id === 'heavy') Object.assign(options, { enemies: [{ vehicle: e }, { vehicle: rig(true) }], enemyCount: 2 });
  for (const v of [p, e, ...(options.enemies || []).map(s => s.vehicle)]) {
    const spec = SA.V.stats(v);
    assert(spec.canDeploy, id + ' ' + spec.problems.join());
  }
  const b = debug.startSeeded(options, seed);
  const [x, y] = { floe: [250, 960], heavy: [250, 960], channel: [-300, 1900], medium: [250, 1900],
    crystal: [628, 820], crates: [390, 1090], retort: [-172.36, 52.64] }[id] || [700, 2100];
  debug.place('p', x); debug.place('e', y);
  b.replayDriver = () => {};
  if (id === 'floe' || id === 'heavy') {
    debug.place('e', 1900, 1);
    b.replayDriver = s => { if (s === b.e) s.dir = s.pivX > 720 && (id !== 'heavy' || b.t >= 3.5) ? -1 : 0; };
  }
  if (mobs) {
    b.fireMode = 'auto';
    const bounds = b.bridge.bounds(b.p);
    const rear = (kind, offset) => b.bridge.spawnMob({ kind, x: bounds.left - offset, spawnSide: 'left' });
    if (id === 'skirmish') rear('sentry', 400);
    else {
      if (id === 'sentry') b.fireMode = 'manual';
      else b.bridge.spawnMob({ kind: 'cauldron', x: bounds.right + 430 });
      if (id !== 'cauldron') rear('soldier', 75);
      if (id === 'sentry') rear('sentry', 75);
    }
  } else if (id === 'crates') {
    b.p.isAI = true;
    b.replayDriver = s => { if (s === b.p) s.dir = 1; };
  } else if (id === 'crystal' || id === 'retort') {
    b.p.isAI = true;
    const glass = id === 'crystal';
    let target;
    SA.V.each(b.e.v, (cell, r, c, layer) => {
      if (cell.id === (glass ? 'boiler' : 'track')) target = { r, c, layer, xy: debug.cellCenter('e', r, c, layer) };
    });
    assert(target);
    b.replayDriver = s => {
      if (s !== b.p) return;
      s.sel = glass ? 'mortar' : 'cannon_s';
      s.target = target;
      s.fireHeld = b.t > 1.7 && s.events.fire < (glass ? 2 : 5);
    };
  } else {
    b.p.sel = id === 'channel' ? 'mortar' : id === 'medium' ? 'cannon_m' : id === 'heavy' ? 'cannon_heavy' : 'cannon_s';
  }
  return b;
}


// ordnance 在迭代当前一发时同步扣甲并发出 hit。只包装本次 VM 中的数组，嵌套迭代退出时恢复。
// 另跑完全没有包装的一遍，严格核对每步事件、原派发和逐格终态。不能按同帧或最近坐标猜来弹。
function current(list) {
  let active;
  Object.defineProperty(list, Symbol.iterator, { configurable: true, value: function* () {
    for (const item of Array.prototype[Symbol.iterator].call(this)) {
      const before = active;
      active = item;
      try { yield item; } finally { active = before; }
    }
  } });
  return () => active;
}

function observe(id, terrain, seed, collect) {
  let jet, b, api, groundAt, calls, frame, event, incoming, shell, previous, rolled = false;
  const facts = [], history = [], targets = new Map(), prior = new WeakMap(), projectiles = new Map();
  // 只给真实发生的事件登记派发区间。零请求同样是证据，录制器不再改写声音。
  function mark(info) {
    const row = { f: frame(), ...info, pan: at(b, info.x), begin: calls.length, end: calls.length };
    facts.push(row);
    return row;
  }
  function around(info, action) {
    const row = mark(info);
    const value = action();
    row.end = calls.length;
    return value;
  }
  function shotNumber(p) {
    if (p && !projectiles.has(p)) projectiles.set(p, projectiles.size + 1);
    return p && projectiles.get(p);
  }
  return {
    facts, history,
    start: id === 'rail' ? null : SA => setup(SA, id, terrain, seed),
    attach(env) {
      ({ b, groundAt, calls, frame } = env);
      const { SA, sound } = env;
      api = SA;
      this.space = b.ter.tunnel ? 'tunnel' : SA.AudioMix.spaceFor(terrain);
      if (!collect) return;
      if (b.mobShots) incoming = current(b.mobShots);
      shell = current(b.shots);
      if (id === 'sentry') {
        // 蒸汽兵的视线通过后，正式代码依次同步扣血、加热和发射通知。用这一次调用封闭归因区间。
        const blocked = b.bridge.blocked;
        b.bridge.blocked = (...args) => {
          const stop = blocked(...args);
          assert(!jet);
          if (!stop) jet = { f: frame(), x: args[0] };
          return stop;
        };
      }
      // 只在 detonate 确实发出主爆心时记录距我车中心的横向距离。未引爆的中炮只有着点。
      const contact = SA.AudioContact;
      SA.AudioContact = (battle, kind, obj, blocked) => {
        const dispatch = () => contact(battle, kind, obj, blocked);
        if (kind !== 'blast') return dispatch();
        return around({ type: kind, x: obj.x, strike: obj.strike, w: obj.weaponCell?.id,
          distance: Math.abs(obj.x - b.p.pivX) }, dispatch);
      };
      // 原画笔只在真实落地或入水时调用 land。内部只认同一组第一片，后续空请求不重复取音。
      const land = sound.actions.land;
      sound.actions.land = (piece, water) => around({ type: 'land', kind: piece.kind, id: piece.id,
        x: piece.x, water }, () => land(piece, water));
    },
    drive(f) {
      if (!['floe', 'channel', 'medium', 'heavy'].includes(id)) return;
      const [x, y] = id === 'channel' ? [640, 629.76] : [id === 'medium' ? 640 : 645, 648];
      b.aimScreen = [(x - b.cam.x) * b.cam.z, (y - b.cam.y) * b.cam.z];
      b.keys.fire = f > 54 && b.p.events.fire < (id === 'channel' ? 3 : 1);
    },
    trace: !collect || id !== 'channel' ? undefined : sh => {
      const last = prior.get(sh), surface = b.ter.works.water.surfaceAt(sh.x);
      if (last && surface != null && last.y < surface && sh.y >= surface)
        mark({ type: 'entry', x: sh.x, before: last.y, surface, y: sh.y, strike: sh.strike, w: sh.weaponCell.id });
      prior.set(sh, { y: sh.y });
    },
    tick() {
      if (id === 'cauldron' && frame() === 370)
        b.bridge.spawnMob({ kind: 'soldier', x: b.bridge.bounds(b.p).right + 360 });
      if (id === 'sentry' && frame() === 642)
        b.bridge.spawnMob({ kind: 'steam_imp', x: b.bridge.bounds(b.p).left - 75, spawnSide: 'left' });
      if (id === 'skirmish' && frame() === 288)
        b.bridge.spawnMob({ kind: 'soldier', x: b.bridge.bounds(b.p).left - 400, spawnSide: 'left' });
      if (collect && !rolled && terrain === 'flat') {
        const pot = b.mobs.find(m => m.kind === 'cauldron' && !m.dead);
        if (pot && !pot.airborne && pot.vx && pot.y === groundAt(pot.x) && previous != null && previous !== pot.x) {
          mark({ type: 'roll', x: pot.x, y: pot.y, id: pot.id, vx: pot.vx });
          rolled = true;
        }
        previous = pot?.x;
      }
    },
    observe(type, data) {
      const { action, kind, cause, deflect, critical, weapon, source, p, unit, id: part, strike, x, y, w,
        layer, r, c, damage, style, big, skin, mass, mobHit, blocker, terrain: surface } = data;
      const info = { type, action, kind, cause, deflect, critical, weapon, source, p, unit, id: part,
        x, y, w, strike, layer, r, c, damage, style, big, skin, mass, mobHit, blocker, surface };
      history.push([frame(), info]);
      if (!collect) return;
      if (type === 'hit' && source === 'mob' && p && damage > 0 && plate.has(part)) {
        if (jet) {
          assert(!jet.hit);
          jet.hit = info;
        }
        const shot = incoming?.();
        if (shot && shots[shot.kind] && !targets.has(shot)) {
          targets.set(shot, mark({ ...info, incoming: shot.kind, projectile: shotNumber(shot) }));
        }
      }
      if (id === 'sentry' && type === 'mob' && action === 'fire' && style === 'steamjet') {
        assert(jet && jet.f === frame() && jet.x === x);
        if (jet.hit) mark({ ...jet.hit, incoming: style, shooter: part });
        jet = null;
      }
      if (type === 'mob' && action === 'impact') event = mark({ ...info, projectile: shotNumber(incoming?.()) });
      else if (type === 'mob' && ['hit', 'death'].includes(action))
        event = mark({ ...info, strike: shell()?.strike });
      else if (['terrain', 'terrainDamage', 'fire'].includes(type) || type === 'impact' && (mobHit || surface))
        event = mark(info);
    },
    after() { if (event) event.end = calls.length; event = null; },
    finish() {
      assert(!jet);
      const cars = [...b.allies, ...b.enemies].map(s => {
        const hp = [];
        api.V.each(s.v, (cell, r, c, layer) => hp.push([layer, r, c, cell.id, cell.hp]));
        return [s.pivX, s.taken, s.events, hp];
      });
      return JSON.stringify([history, b.t, b.mobStats, cars]);
    },
  };
}


// 固定关键事件与反例。时间仅用于校验，绝不反向驱动音效。
function checkScene(id, fresh, facts) {
  const expected = {
    floe: { 'ice.shard': [185], 'ice.crack': [347], 'ice.collapse': [355], 'splash.sink': [385] },
    heavy: { 'ordnance.heavy': [270], 'ice.shard': [290], 'splash.sink': [440] },
    medium: { 'ordnance.medium': [172], 'ice.shard': [198], 'blast.stop': [], 'blast.near': [], 'blast.middle': [], 'blast.far': [] },
    channel: { 'splash.column': [336], 'splash.entry': [523, 699], 'blast.far': [336, 525, 703] },
    crystal: { 'cover.glass': [160], 'blast.near': [160, 462] },
    rail: { 'cover.rail': [540, 819], 'ordnance.heavy': [811], 'blast.exit': [753] },
    crates: { 'cover.crate': [129, 190] }, retort: { 'cover.masonry': [504] },
    cauldron: { 'mob.pot-breach': [319], 'mob.pot-land': [339], 'mob.tin-break': [564],
      'blast.middle': [564], 'mob.mob-land': [587], 'mob.armor-shot': [] },
    armor: { 'mob.pot-deflect': [167, 426, 556, 686, 811], 'mob.armor-shot': [51, 190, 329, 468, 606, 744, 882] },
    sentry: { 'mob.armor-shot': [51, 190, 329, 468, 607, 745, 882], 'mob.armor-round': [51, 221, 389, 557, 725, 893],
      'mob.armor-heat': Array.from({ length: 15 }, (_, i) => 684 + i * 15) },
    skirmish: { 'mob.frame-hit': [23, 39], 'mob.frame-break': [55], 'mob.tin-break': [337], 'mob.mob-land': [75, 359] },
  };
  for (const [key, times] of Object.entries(expected[id]))
    assert.deepEqual(fresh.filter(e => e.key === key).map(e => e.f), times, id + ' ' + key);
  if (id === 'cauldron' || id === 'armor') {
    assert.deepEqual(fresh.filter(e => e.key === 'mob.pot-roll').map(e => e.f), [2]);
    assert(!fresh.some(e => ['mob.pot-rim', 'pot.rim', 'shell.mob', 'boom', 'hit.ricochet'].includes(e.key)));
  }
  if (id === 'cauldron') assert.deepEqual(fresh.filter(e => e.f === 319 && !e.loop).map(e => e.key), ['mob.pot-breach']);
  // 在四位回放序列化之前核对两次 HP 差值，保留引擎按剩余耐久相减的原始浮点数。
  if (id === 'sentry') assert.deepEqual(facts.filter(r => r.f === 51 && r.type === 'hit')
    .map(r => [r.unit, r.layer, r.r, r.c, r.incoming, r.damage]),
    [['p0', 'body', 10, 8, 'soldier', 2.1000000000000227], ['p0', 'body', 10, 8, 'sentry', 5.199999999999989]]);
}


module.exports = function capture(run) {
  return trials.map(([id, terrain]) => {
    const seed = terrain === 'flat' ? 1 : id === 'rail' ? 20261230 : 48;
    const base = observe(id, terrain, seed, false), probe = observe(id, terrain, seed, true);
    const direct = run(terrain, 8, 1, seed, base), next = run(terrain, 8, 1, seed, probe);
    const report = base.finish();
    assert(report === probe.finish(), id + ' 事件、战报或逐格状态变化');
    assert(JSON.stringify(direct) === JSON.stringify(next), id + ' 正式七轨派发或战果变化');
    const { track, cars, calls, end } = direct, { space, facts } = probe;
    assert(calls.every((r, i) => !i || r.f >= calls[i - 1].f));
    checkScene(id, calls, facts);
    console.error(id, '900 步', '事件', probe.history.length, '对照字节', Buffer.byteLength(report), '声音请求', calls.length);
    return { id, space, terrain, seed, cars, track, end, facts, calls };
  });
};
