// 分段地形 AI 对局回放。由两侧原有驾驶员选择炮组与移动方向，模拟按 60 Hz 固定步长推进。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const mid = 640, dt = 1 / 60;

// 两套车共用锅炉、舱、储水与前排枪位，额外的小迫击炮只用于换组对照。
function carriage(SA, quad, gun = 'mg_s', upper = null) {
  const parts = quad ? [[10, 6, 'quad']] : [[10, 6, 'track'], [10, 8, 'track']];
  parts.push([8, 6, 'boiler'], [7, 6, 'helmet'], [9, 8, 'tank_s'], [9, 9, gun]);
  if (upper) parts.push([7, 7, upper]);
  const v = SA.V.fromCells('', parts.map(p => [0, ...p, 2]));
  assert(SA.V.stats(v).canDeploy, SA.V.stats(v).problems.join('、'));
  return v;
}

// 压力样件比正式矮墙更高，能完全盖住低机枪瞄准的驾驶舱，仍可被迫击炮越过。
function barrier(SA, h = 3.25) {
  const field = SA.Terrain.create('wall', mid, 648).def;
  field.solids[0].h = h;
  field.solids[0].kind = 'trunk';
  return field;
}

// 不看驾驶员是否想扣扳机，也不把装填、空放或散热当作交战进展。
// 从实际枪位朝每个存活部件中心试射，任一方向有路即排除隔墙僵持。
// 同一截面上下分块沿用组键。按物体分别计时，换瞄点不能重置同一物体的等待。
function sight({ SA, api }, s, o, blocks) {
  if (!api.canDrive(s) || !s.weapons.some(w => !w.blocked)) return false;
  if (Math.abs(api.frontEdge(o) - api.frontEdge(s)) < 1 && api.canMelee(s)) return false;
  let open = false;
  SA.V.each(o.v, (cell, r, c, layer) => {
    if (open || !api.alive(cell) || cell.id === 'open_frame') return;
    const pt = api.modCenter(o, layer, r, c);
    for (const w of s.weapons) {
      if (w.blocked) continue;
      const a = api.aimAngle(s, w, ...pt);
      if (a.behind || !a.reach || a.over) continue;
      const ray = api.predict(s, o, w, a.a, 0, false);
      if (ray.hit) { open = true; return; }
      if (ray.blocker && (pt[0] - ray.end[0]) * (api.isP(s) ? 1 : -1) >= 0) blocks.add(ray.blocker);
    }
  });
  return !open;
}

// 每个模拟步看车头间距。先用间距筛掉正在接近的时段，每 0.2 秒抽查射线，
// 有疑点的种子按逐帧模式回放。容许 1 像素悬挂与浮点抖动，不容许累计缩短。
function watchCover(env, dense = false) {
  let next = 0;
  const seen = new Map(), stalls = [];
  function sample(b) {
    const gap = env.api.frontEdge(b.e) - env.api.frontEdge(b.p);
    // 只有真正比此前最近距离更近才算推进。门前来回巡逻不能靠半程前进反复清零。
    for (const [key, state] of seen) if (gap < state.gap - 1) seen.set(key, { key, start: b.t, gap });
    if (!dense && b.t + 1e-8 < next) return;
    next = b.t + 0.2;
    const blocks = new Set();
    if (!sight(env, b.p, b.e, blocks) || !sight(env, b.e, b.p, blocks)) blocks.clear();
    for (const key of seen.keys()) if (!blocks.has(key)) seen.delete(key);
    for (const key of blocks) {
      if (!seen.has(key)) seen.set(key, { key, start: b.t, gap });
      const blocked = seen.get(key);
      if (b.t - blocked.start >= 5 - 1e-8) {
        if (!blocked.end) stalls.push(blocked);
        blocked.end = b.t;
      }
    }
  }
  return { sample, stalls };
}

// 移除脚本对双方的接管。用单车静止和两车对开的对照，分开检查左右两种通过方向。
function duel(env, style, quad, seed, opts = {}) {
  const { SA, start, debug } = env, watch = watchCover(env, opts.dense);
  const field = opts.field || barrier(SA), p = opts.p || carriage(SA, quad), e = opts.e || p;
  const b = start(field, p, e, seed);
  b.replayDriver = null;
  b.p.aim = b.e.aim;
  assert.equal(b.speed, 1);
  b.p.style = b.e.style = style;
  if (opts.idle) b.p.isAI = false;
  debug.place('p', opts.left ?? 416);
  debug.place('e', opts.right ?? 864);
  for (const car of [b.p, b.e]) car.homeX = car.x;
  const log = [], shots = [], hits = [], changes = [];
  b.onEvent = (type, e, t) => {
    if (type === 'fire') shots.push([t, e.p, e.id]);
    if (type === 'impact') hits.push([t, e.p, e.terrain || e.id, e.damage]);
  };
  for (let i = 0; i < (opts.seconds || 10) * 60 && !b.done; i++) {
    debug.step(dt);
    watch.sample(b);
    if (i % 12 === 0) log.push([b.t, b.p.pivX, b.e.pivX, b.p.dir, b.e.dir, b.p.sel, b.e.sel]);
    if (i && b.e.sel !== changes.at(-1)?.[1]) changes.push([b.t, b.e.sel]);
  }
  return { b, log, shots, hits, changes, stalls: watch.stalls };
}

// 空等夹具在第 5 秒才应报警。撤墙、可抛射、失去动力都应解除同一警报。
function detector(env) {
  const { SA, start, debug } = env, a = carriage(SA, false);
  for (const kind of ['stop', 'loop', 'open', 'lob', 'broken', 'closing']) {
    const field = barrier(SA);
    if (kind === 'open') field.solids = [];
    const b = start(field, a, kind === 'lob' ? carriage(SA, false, 'mg_s', 'mortar_s') : a);
    debug.place('p', 416); debug.place('e', 864);
    if (kind === 'broken') {
      const target = env.part('e', 'boiler');
      debug.damage('e', target.r, target.c, target.layer, 9999);
      assert(!env.api.canDrive(b.e));
    }
    const watch = watchCover(env, kind === 'stop');
    // 保持有动力却没有驾驶输入的原地对照。爬行样本每次只移动不足 1 像素。
    for (let i = 0; i <= 360 && !b.done; i++) {
      if (kind === 'closing') debug.place('p', 416 + i * 0.08);
      if (kind === 'loop') debug.place('p', 416 + 2 * Math.sin(i * Math.PI / 30));
      watch.sample(b);
      if (i < 300) assert.equal(watch.stalls.length, 0);
      debug.step(dt);
    }
    assert.equal(watch.stalls.length, kind === 'stop' || kind === 'loop' ? 1 : 0, kind);
    if (kind === 'stop') assert.equal(watch.stalls[0].key, b.ter.solids[0].key);
  }
}

// 覆盖所有注册性格，避免只验证主动追击的车。右侧单车也要能在对方不动时主动过墙。
function drivers(env) {
  const { SA } = env, first = [];
  for (const quad of [false, true]) {
    for (const style of SA.Battle.aiStyles) {
      const r = duel(env, style.id, quad, 48);
      assert.deepEqual(r.stalls, [], style.id);
      const hit = r.hits.find(x => x[3] > 0);
      assert(hit && hit[0] < 5, style.id + ' 未能破局');
      first.push(hit[0]);
      if (style.id === 'sniper') assert(!r.hits.some(x => x[2] === 'trunk'));
      if (style.id === 'turtle') {
        // 允许过墙后的惯性，随后不应重新退回原驻点再冲墙。
        assert(r.log.filter(x => x[0] >= 3).every(x => x[1] >= mid - 24));
      }
    }
    for (const style of ['sniper', 'turtle', 'kite']) {
      const r = duel(env, style, quad, 48, { idle: true, dense: style === 'sniper' });
      assert.deepEqual(r.stalls, []);
      assert(r.hits.some(x => x[3] > 0 && x[0] < 5));
      assert(!r.hits.some(x => x[2] === 'trunk'));
      assert(r.log.filter(x => x[0] >= 3).every(x => x[2] <= mid + 24));
    }
    const lob = duel(env, 'sniper', quad, 48, { idle: true, seconds: 5, e: carriage(SA, quad, 'mg_s', 'mortar_s') });
    assert.equal(lob.shots[0][2], 'mortar_s');
    assert(lob.hits.some(x => x[3] > 0));
    assert(lob.changes.length <= 2 && lob.log.every(x => x[2] > 830), '高抛已有射角却来回切换或越墙');
  }
  return { count: first.length, first: [Math.min(...first), Math.max(...first)].map(t => +t.toFixed(3)) };
}

// 脚本只固定初始瞄点、装填进度与开局车位。站稳后由真正的驾驶员重新评估目标和击发时间。
function selection({ SA, start, debug, part }) {
  const a = carriage(SA, false);
  for (const kind of ['helmet', 'pair', 'reload']) {
    const pair = kind === 'pair';
    const gun = pair ? carriage(SA, false, 'mg_s', 'mg_s') : a;
    const b = start(barrier(SA, pair ? 1.9 : kind === 'reload' ? 3.25 : 1.5), a, gun);
    debug.place('p', 416); debug.place('e', 864);
    b.replayDriver = null; b.p.isAI = false;
    const s = b.e, aim = part('p', pair ? 'boiler' : 'track');
    s.style = 'sniper'; s.target = aim; s.sel = 'mg_s'; s.retarget = 5;
    const low = s.weapons.findIndex(w => w.r === 9);
    assert.equal(debug.trace('e', low, ...aim.xy).blocked, 'cover');
    if (pair) {
      const high = s.weapons.findIndex(w => w.r === 7);
      assert(debug.trace('e', high, ...aim.xy).hit);
      s.timers[s.weapons[high].key] = 0.7;
    }
    if (kind === 'reload') s.timers[s.weapons[0].key] = 2;
    debug.step(pair ? 4 : 1);
    assert.equal(s.pivX, 864);
    if (kind === 'reload') {
      assert.equal(s.events.fire, 0);
      assert(s.coverMove?.dir == null);
      debug.step(2);
      assert(s.pivX < 860);
    } else {
      assert(s.events.fire > 0);
      if (pair) {
        assert.equal(s.timers[s.weapons[low].key], 0);
        assert(s.events.fire > 10);
      } else assert.equal(b.p.v[s.target.layer][s.target.r][s.target.c].id, 'helmet');
    }
  }
}

// 自动扳机只能改本组瞄点，全自动才允许改组。手动扣扳机仍会真实撞墙并产热。
function triggers({ SA, start, debug, part }) {
  const a = carriage(SA, false, 'mg_s', 'mortar_s'), results = {};
  for (const mode of ['manual', 'auto', 'all']) {
    const b = start(barrier(SA), a, carriage(SA, false));
    debug.place('p', 416); debug.place('e', 864);
    b.replayDriver = null; b.p.isAI = false; b.e.style = 'sniper';
    b.opts.openingAim = 60;
    b.p.sel = 'mg_s'; b.fireMode = mode; b.keys.fire = mode === 'manual';
    const target = part('e', 'boiler'), shots = [], hits = [];
    b.p.gunner = { target, err: { x: 0, y: 0 }, retarget: 10 };
    b.aim = target.xy;
    b.onEvent = (type, e) => {
      if (type === 'fire') shots.push(e.id);
      if (type === 'impact') hits.push(e.terrain);
    };
    debug.step(3);
    assert.equal(b.p.pivX, 416);
    assert(!b.p.coverMove);
    results[mode] = { shots, hits, heat: b.p.heat, group: b.p.sel };
  }
  assert(results.manual.hits.includes('trunk') && results.manual.heat > results.auto.heat);
  assert.deepEqual(results.auto.shots, []);
  assert.equal(results.auto.group, 'mg_s');
  assert.deepEqual(results.all.shots, ['mortar_s']);
}

// 两车紧贴树根时，单靠不足两像素每秒的顶推会让炮耳长时间停在树干里。
// 驾驶员要先腾出助跑距离，再用真实碰撞把射位推出去。
function jam(env) {
  for (const h of [1.5, 2, 3.25]) {
    const r = duel(env, 'sniper', false, 359, {
      field: barrier(env.SA, h), left: 589, right: 691, idle: true, dense: true, seconds: 8,
    });
    assert.deepEqual(r.stalls, []);
    assert(r.log.some(q => q[2] > 740));
    assert(r.hits.some(q => q[3] > 0 && q[0] < 6));
  }
}

// 两次右转后在最后一段平路重放贴边残局。先装好两辆可出战的履带车，再逐件打掉
// 前炮、挡板和锅炉。高位炮压到底仍会掠过只剩低舱与履带的目标，正常倒车也已无路。
function lastCorner({ SA, api, start, debug }) {
  const car = cells => SA.V.fromCells('', cells.map(p => [0, ...p, 1]));
  const p = car([[7, 6, 'tank_s'], [7, 7, 'plate'], [8, 5, 'boiler'], [8, 7, 'plate'],
    [8, 8, 'cannon'], [9, 7, 'helmet'], [10, 6, 'track'], [10, 8, 'track']]);
  const e = car([[6, 6, 'cockpit_pair'], [6, 7, 'plate'], [7, 7, 'tank_s'], [7, 8, 'cannon_m'],
    [8, 6, 'boiler'], [8, 9, 'mg_s'], [9, 9, 'mg_s'], [10, 6, 'track'], [10, 8, 'track']]);
  for (const v of [p, e]) assert(SA.V.stats(v).canDeploy);
  for (const kind of ['fire', 'turn', 'flat', 'power', 'low', 'pair', 'store', 'hot', 'blocked']) {
    const b = start(kind === 'flat' ? 'flat' : 'foundry', p, e, 48), s = b.e, o = b.p;
    assert.equal(b.speed, 1);
    b.replayDriver = null; o.isAI = false; o.autoAim = false;
    s.style = 'burst'; s.events.corner = kind === 'turn' ? 1 : 2;
    b.bounds = { left: 2560, right: 3840 };
    // 使用开战后实际安装坐标。双炮对照保留仍在装填的低位机枪，不能为高炮抢走方向。
    for (const side of [o, s]) {
      const hits = [];
      SA.V.each(side.v, (cell, r, c, layer) => {
        if (side === o) {
          if (['tank_s', 'plate', 'cannon'].includes(cell.id) || kind !== 'power' && cell.id === 'boiler') hits.push([r, c, layer]);
        } else if (cell.id === 'cannon_m' && kind === 'low' ||
            cell.id === 'mg_s' && (r === 8 || kind !== 'low' && kind !== 'pair')) hits.push([r, c, layer]);
      });
      for (const pos of hits) debug.damage(side.side, ...pos, 99999);
    }
    debug.place('e', 3792); debug.place('p', 3684);
    debug.place('p', o.pivX + api.frontEdge(s) - api.frontEdge(o));
    assert.equal(api.frontEdge(s), api.frontEdge(o));
    const gun = s.weapons[0], line = () => !!api.predict(s, o, gun, gun.m.elev[0], 0, false).hit;
    assert.equal(line(), kind === 'power' || kind === 'low', kind);
    if (kind !== 'fire') for (const w of s.weapons) s.timers[w.key] = 60;
    // 只改变需要隔离的状态，保持同样的盲区。还可释放蓄汽、驾驶员停火散热或
    // 已经启动顶推但唯一炮被封堵时，都应把方向留给原来的驾驶逻辑。
    if (kind === 'store') o.store = o.storeMax = 500;
    if (kind === 'hot') {
      s.heat = s.heatMax * 0.99;
      debug.step(0.25);
      assert(s.hold && !s.cornerPush && s.dir !== -1);
      continue;
    }
    if (kind === 'blocked') {
      debug.step(1);
      assert(s.cornerPush && s.dir === -1);
      gun.blocked = true;
      debug.step(dt);
      assert.notEqual(s.dir, -1);
      continue;
    }
    const x = o.x, rear = s.x;
    let pushed = 0, clear = 0;
    for (let i = 0; i < (kind === 'fire' ? 35 : 4) * 60 && !b.done && !b.ending; i++) {
      debug.step(dt);
      pushed = Math.max(pushed, x - o.x);
      if (!clear && line()) clear = b.t;
      if (kind === 'fire' && !clear) assert.equal(s.events.fire, 0);
    }
    if (kind === 'fire') {
      assert(pushed > 48 && pushed < 73 && Math.abs(s.x - rear) < 1);
      assert(clear > 0 && clear < 25 && s.events.fire > 0 && s.dealt > 0);
    } else {
      assert(pushed < 1, kind);
      if (kind === 'store') assert(api.availablePower(o) > 0);
      if (kind === 'turn') assert(clear > 0 && s.events.corner === 2);
    }
  }
}

// 在让路方向已锁住时放出同一发瞄准锅炉的实弹。墙面与射程应比车体先截弹，
// 撤墙后则必须结束绕行，按驾驶员原来的反应时间躲开来弹。
function evasion({ SA, api, start, debug, part }) {
  for (const kind of ['block', 'clear', 'range']) {
    const v = carriage(SA, false), b = start(barrier(SA), v, v);
    debug.place('p', 416); debug.place('e', 864);
    b.replayDriver = null; b.p.isAI = false;
    const s = b.e;
    s.style = 'evade'; s.target = part('p', 'boiler'); s.sel = 'mg_s'; s.retarget = 10;
    debug.step(0.35);
    assert(s.coverMove.lock > b.t && s.coverMove.dir === -1);
    if (kind !== 'block') b.ter.solids = [];
    const w = b.p.weapons[0], a = api.aimAngle(b.p, w, ...part('e', 'boiler').xy);
    const sh = api.launch(b.p, w, a.a, 0);
    if (kind === 'range') sh.range = 125;
    b.shots.push({ ...sh, from: b.p, to: s, targets: [s], weapon: w.m, weaponCell: w.cell, dmg: w.m.dmg, delay: 0 });
    debug.step(dt);
    assert.equal(s.evadeReact > 0, kind === 'clear');
    if (kind === 'clear') assert(!s.coverMove);
    debug.step(0.5);
    assert.equal(s.evadeUntil > b.t, kind === 'clear');
    if (kind !== 'clear') assert.equal(s.taken, 0);
  }
}

// 带预告的炮组也要能通过。锁定点在预告后不追踪对手，旧锁不会在墙边无限期停留。
function commitments({ SA, debug }) {
  for (const [tactic, id] of [['bastion', 'cannon_heavy'], ['winch', 'harpoon']]) {
    const cells = [[10, 6, 'track'], [10, 8, 'track'], [8, 6, 'boiler'], [7, 6, 'helmet'],
      [7, 7, 'tank_s'], [6, 6, 'plate'], [10 - SA.fp(id).h, 8, id]];
    const car = SA.V.fromCells('', cells.map(p => [0, ...p, 2]));
    assert(SA.V.stats(car).canDeploy);
    const b = debug.startSeeded({ mode: 'friendly', terrain: barrier(SA), sandboxVehicle: carriage(SA, false),
      enemyVehicle: car, tactic, style: 'sniper' }, 48);
    debug.place('p', 300); debug.place('e', 864);
    const s = b.e;
    let locked;
    for (let i = 0; i < 480 && !s.events.fire; i++) {
      debug.step(dt);
      const lock = s.hookAim || s.heavyAim;
      if (lock) {
        locked ??= [...lock.point];
        assert.deepEqual([...lock.point], locked);
        assert(s.pivX < 665);
      }
    }
    assert(locked && s.events.fire && !s.hookAim && !s.heavyAim, tactic);
  }
}

if (require.main === module) {
  const env = lab();
  detector(env);
  jam(env);
  lastCorner(env);
  evasion(env);
  selection(env);
  triggers(env);
  commitments(env);
  console.log('隔墙推进、稳车、换点与炮组锁定检查通过', drivers(env));
}
module.exports = { carriage, barrier, watchCover, duel };
