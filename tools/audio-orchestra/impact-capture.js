// 新卡均从现役七轨取 A。B 只改工具侧的派发副本，生成前在隔离 VM 重走一遍原输入。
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
  // 只给真实发生的事件登记派发区间。零请求也是有效证据，穿水等新动作才允许据此补声。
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


// 只保存一份原始派发序列及按原序号定位的差异，防止 A/B 的控制器、配乐或场地分叉。
// 每组替换限定在对应事件同步发出的请求内；缺动作、串事件或尾音索引变化都应中止重采。
function changes(id, facts, calls) {
  assert(!calls.some(e => e.tailOf != null), '新增带尾音的请求须先核实其序号');
  const edits = [];
  const gun = { 'war.weapon.heavy': 'ordnance.heavy', 'war.weapon.medium': 'ordnance.medium',
    'war.weapon.mortar': 'ordnance.mortar' };
  const cover = { crate: 'cover.crate', rail: 'cover.rail', glass: 'cover.glass', brick: 'cover.masonry' };
  const pot = id === 'cauldron' || id === 'armor';
  const skirmish = pot || id === 'skirmish';
  const breach = pot && facts.find(r => r.kind === 'cauldron' && r.action === 'death' && r.critical && r.cause === 'rim');
  const armor = new Map(facts.filter(r => r.type === 'hit' && r.projectile).map(r => [r.projectile, r]));
  const range = r => calls.slice(r.begin, r.end);
  function swap(r, old, key) {
    const match = range(r).findIndex(e => e.key === old);
    assert(match >= 0, id + ' 缺 ' + old);
    const n = r.begin + match;
    edits.push([n, 1, { ...calls[n], key }]);
  }
  function cue(r, key, vol = 1, priority = 2) {
    return { f: r.f, key, x: r.pan, vol, priority, source: r.projectile ?? r.strike ?? r.id };
  }
  for (const r of facts) {
    const { type, action, kind } = r;
    if (type === 'fire') {
      for (const e of range(r)) if (gun[e.key]) swap(r, e.key, gun[e.key]);
    } else if (type === 'blast') {
      // 仅阻停爆心按距我车横向距离分档。末目标穿出和拦截保留各自的语义。
      if (breach && r.strike === breach.strike) {
        assert.deepEqual(range(r).map(e => e.key), ['blast.stop']);
        edits.push([r.begin, 1]);
      } else if (range(r).some(e => e.key === 'blast.stop'))
        swap(r, 'blast.stop', r.distance < 250 ? 'blast.near' : r.distance < 650 ? 'blast.middle' : 'blast.far');
    } else if (type === 'terrainDamage') {
      if (action === 'dig' && r.skin === 'ice') edits.push([r.begin, 0, cue(r, 'ice.shard')]);
      if (kind === 'ice' && ['fracture', 'collapse'].includes(action))
        swap(r, 'terrain.ice.fracture', action === 'fracture' ? 'ice.crack' : 'ice.collapse');
      if (action === 'sink') swap(r, 'terrain.water.fracture', 'splash.sink');
    } else if (type === 'terrain' && action === 'break' && cover[kind]) {
      // 该图另有散砖，只认实弹击毁的固定墙，不用首步散落碎屑代表整墙。
      if (kind === 'brick' && !facts.some(i => i.f === r.f && i.type === 'impact' && i.surface === 'brick' && i.blocker === 'cover-4')) continue;
      const original = { crate: 'crush.wood', glass: 'terrain.glass.fracture',
        rail: 'terrain.metal.fracture', brick: 'terrain.stone.fracture' };
      swap(r, original[kind], cover[kind]);
    } else if (type === 'terrain' && kind === 'water' && action === 'fall') {
      swap(r, 'terrain.water.fracture', 'splash.column');
    } else if (type === 'entry') {
      assert(r.before < r.surface && r.y >= r.surface);
      edits.push([r.begin, 0, cue(r, 'splash.entry')]);
    } else if (type === 'roll') {
      edits.push([r.begin, 0, cue(r, 'mob.pot-roll', .88, 1)]);
    } else if (type === 'hit' && r.incoming === 'steamjet') {
      edits.push([r.begin, 0, cue(r, 'mob.armor-heat', .72)]);
    } else if (type === 'mob' && action === 'impact' && armor.has(r.projectile) && (id === 'armor' || id === 'sentry')) {
      const hit = armor.get(r.projectile);
      assert(hit.f === r.f && hit.incoming === kind && range(r).every(e => e.key === 'hit.metal.light'));
      edits.push([r.begin, r.end - r.begin, cue(hit, 'mob.' + shots[kind])]);
    } else if (pot && type === 'mob' && action === 'hit' && kind === 'cauldron' && r.deflect) {
      swap(r, 'hit.ricochet', 'mob.pot-deflect');
    } else if (r === breach) {
      assert.deepEqual(range(r).map(e => e.key), ['pot.rim', 'boom', 'crush.machine', 'crush.plate']);
      edits.push([r.begin, r.end - r.begin, cue(r, 'mob.pot-breach', 1, 3)]);
    } else if (skirmish && type === 'mob' && ['soldier', 'sentry'].includes(kind) && r.cause === 'bullet') {
      if (action === 'death') swap(r, 'crush.machine', kind === 'soldier' ? 'mob.tin-break' : 'mob.frame-break');
      if (action === 'hit') swap(r, kind === 'soldier' ? 'hit.thud' : 'hit.metal.light', kind === 'soldier' ? 'mob.tin-hit' : 'mob.frame-hit');
    } else if (pot && type === 'impact' && r.mobHit && range(r).length) {
      // 同一颗弹已取兵壳或锅壁，不再从 impact 追加通用甲面层。
      assert(facts.some(t => t.type === 'mob' && t.strike === r.strike && t.f === r.f && (t.deflect || t.action === 'death')));
      assert.deepEqual(range(r).map(e => e.key), ['shell.mob']);
      edits.push([r.begin, 1]);
    } else if (skirmish && type === 'land' && r.end > r.begin && !r.water) {
      if (kind === 'cauldron') swap(r, 'pot.land', 'mob.pot-land');
      if (kind === 'soldier' || kind === 'sentry') swap(r, 'mob.land', 'mob.mob-land');
    }
  }
  return edits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}


// 固定关键事件与反例。时间仅用于校验，绝不反向驱动音效。
function checkScene(id, fresh, facts) {
  const expected = {
    floe: { 'ice.shard': [185], 'ice.crack': [347], 'ice.collapse': [355], 'splash.sink': [385] },
    heavy: { 'ordnance.heavy': [270], 'ice.shard': [290], 'splash.sink': [440] },
    medium: { 'ordnance.medium': [172], 'ice.shard': [198], 'blast.stop': [] },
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
    assert.equal(fresh.filter(e => e.key === 'mob.pot-roll').length, 1);
    assert(!fresh.some(e => ['pot.rim', 'shell.mob', 'boom', 'hit.ricochet'].includes(e.key)));
  }
  if (id === 'cauldron') assert.deepEqual(fresh.filter(e => e.f === 319 && !e.loop).map(e => e.key), ['mob.pot-breach']);
  // 在四位回放序列化之前核对两次 HP 差值，保留引擎按剩余耐久相减的原始浮点数。
  if (id === 'sentry') assert.deepEqual(facts.filter(r => r.f === 51 && r.type === 'hit')
    .map(r => [r.unit, r.layer, r.r, r.c, r.incoming, r.damage]),
    [['p0', 'body', 10, 8, 'soldier', 2.1000000000000227], ['p0', 'body', 10, 8, 'sentry', 5.199999999999989]]);
}


module.exports = function capture(run, sounds) {
  return trials.map(([id, terrain]) => {
    const seed = terrain === 'flat' ? 1 : id === 'rail' ? 20261230 : 48;
    const base = observe(id, terrain, seed, false), probe = observe(id, terrain, seed, true);
    const old = run(terrain, 8, 1, seed, '.', base), next = run(terrain, 8, 1, seed, '.', probe);
    const report = base.finish();
    assert(report === probe.finish(), id + ' 事件、战报或逐格状态变化');
    assert(JSON.stringify(old) === JSON.stringify(next), id + ' 原始七轨派发或战果变化');
    const { track, cars, calls, end } = old, { space, facts } = probe;
    const edits = changes(id, facts, calls), fresh = [...calls];
    for (const edit of [...edits].reverse()) fresh.splice(...edit);
    assert(fresh.every((r, i) => !i || r.f >= fresh[i - 1].f));
    for (const e of calls) assert(e.key.startsWith('@') || sounds[e.key]?.variants.some(p => !p.auditionOnly), e.key);
    for (const [, , e] of edits) if (e)
      assert(sounds[e.key]?.variants.every(p => p.auditionOnly && p.gainDb === 0), id + ' ' + e.key);
    checkScene(id, fresh, facts);
    console.error(id, '900 步', '事件', probe.history.length, '对照字节', Buffer.byteLength(report), 'A/B', calls.length, fresh.length);
    return { id, space, terrain, seed, cars, track, end, facts, old: calls, edits };
  });
};
