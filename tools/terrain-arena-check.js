// 五种成场的真实车位、接地与同种子换边。运行 node tools/terrain-arena-check.js。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { carriage, watchCover } = require('./terrain-ai-check');
const { vehicle, median } = require('./terrain-support-check');
const { seeds } = require('./balance/design');
const fields = ['short', 'logging', 'foundry', 'canal', 'marsh'];
const mid = 640, dt = 1 / 60, round = x => Math.round(x * 1000) / 1000;

// 两侧初始车头与场边之间都要有完整平面。维修道只占平台外侧，最长炮管能从两面退出。
function dimensions({ SA, api, start, rig, g }) {
  const barrel = Math.max(...Object.values(SA.MODULES).map(m => m.blen || 0));
  for (const field of fields) {
    const b = start(field, rig(false), rig(true));
    const t = b.ter, long = field === 'short', half = long ? 18 * g : 200;
    assert.equal(api.frontEdge(b.p), mid - half);
    assert.equal(api.frontEdge(b.e), mid + half);
    assert.equal(b.bounds.left, long ? -608 : 0);
    assert.equal(b.bounds.right, long ? 1888 : 1280);
    for (const x of [b.bounds.left, b.bounds.right, mid - half, mid + half]) {
      assert.equal(t.at(x), 648);
      assert.equal(t.segment(x + Math.sign(x - mid) * 0.01).slope, 0);
    }
    for (const wall of t.solids) {
      assert.equal(t.at(wall.x0), wall.y1);
      assert.equal(t.at(wall.x1), wall.y1);
      if (field === 'foundry') for (const x of [wall.x0 - SA.K.COLS * g / 2 - barrel, wall.x1 + SA.K.COLS * g / 2 + barrel])
        assert.equal(t.at(x), wall.y1);
    }
    if (field === 'marsh') {
      assert.equal(t.gaps.length, 2);
      for (const gap of t.gaps) assert.equal(round(gap.right - gap.left), round(g * 0.4));
      assert.equal(t.gaps[1].left - t.gaps[0].right, g);
      assert.equal(t.materialAt(mid), 'dirt');
    }
  }
}

// 道路和交火都只以实际承重点为准。战损可以失去支撑，但不存在既悬空又承重的脚。
function contacts(s, t) {
  assert([s.pivX, s.vx, s.kw, s.yo].every(Number.isFinite), '车架出现无效姿态');
  if (!s.support) return;
  for (const p of s.support.points) {
    if (p.swing) assert(p.y <= t.at(p.x) + 1e-6, '摆腿穿入地面');
    if (!p.load) continue;
    assert(!p.air && !p.swing && Math.abs(p.y - t.at(p.x)) < 1e-6, '架空或穿地的接点参与承重');
    if (!p.spec) continue;
    const offsets = s.gnd[p.key], [x, lift] = offsets.feet[p.index];
    assert(lift === 0 && Math.abs(x) <= 24 && offsets[p.index] <= p.spec.extension(p.index, x) + 0.01);
  }
}

// 每次重新给定车架位置再从静止起步。前方留出足够空路，不让陪练车或场边代替地形制动。
// 浅沟、两条水道、维修道、冰面和树后短泥带分别要能由低功重比实车开出。
function runRoad(env, field, quad, heavy, dir, i) {
  const { start, debug, rig, SA } = env, v = vehicle(env, quad, heavy), spare = rig(false);
  assert(SA.V.stats(v).canDeploy);
  const b = start(field, dir > 0 ? v : spare, dir > 0 ? spare : v, 41 + i);
  const s = dir > 0 ? b.p : b.e, o = dir > 0 ? b.e : b.p;
  debug.place(o.side, dir > 0 ? b.bounds.right - 80 : b.bounds.left + 80);
  const center = field === 'foundry' ? mid - dir * 496 : mid;
  const staticX = field === 'marsh' ? mid + (i % 2 ? -1 : 1) * 33.6 : field === 'logging' ? 678 : center;
  const x = i < 4 ? staticX : field === 'foundry' ? center + dir * (i * 4) : mid - dir * (229 + i * 4);
  const finish = center + dir * (field === 'foundry' ? 160 : 240);
  debug.place(s.side, x);
  let top = 0, island = 0, wet = 0, unstable = 0, jump = 0, prev = s.yo;
  const crossed = new Set();
  b.replayDriver = a => { if (a === s) a.dir = dir; };
  for (let n = 0; n < 1200 && !b.done; n++) {
    debug.step(dt);
    const h = s.support;
    assert(h && !s.dead && !s.tippedSpan, '完整车失驱或翻覆 ' + [field, quad, heavy, dir, i, s.pivX]);
    contacts(s, b.ter);
    let total = 0;
    for (const p of h.points) if (p.load) {
      total += p.load;
      if (p.material === 'marsh') wet++;
      if (Math.abs(p.x - mid) <= 24 - (p.spec?.r || 0) && p.material === 'dirt') island++;
    }
    assert(Math.abs(total - 1) < 1e-6);
    if (!h.stable) unstable++;
    for (const gap of b.ter.gaps) if (h.stable && h.lo <= gap.left && h.hi >= gap.right) crossed.add(gap);
    jump = Math.max(jump, Math.abs(s.yo - prev)); prev = s.yo;
    top = Math.max(top, s.vx * dir);
    if (dir * (s.pivX - finish) >= 0) return { n, top, island, wet, unstable, jump, crossed: crossed.size };
  }
  assert.fail('静起或驶出失败 ' + [field, quad, heavy, dir, i, s.pivX, s.vx]);
}

// 两种底盘各有轻车、重车，双方各十次。换种子时一并改变驶入相位，避免重复同一个步态。
function roads(env) {
  let count = 0, jump = 0, island = 0;
  for (const field of fields) for (const quad of [false, true]) for (const heavy of [false, true]) {
    for (const dir of [1, -1]) for (let i = 0; i < 10; i++) {
      const r = runRoad(env, field, quad, heavy, dir, i);
      count++;
      jump = Math.max(jump, r.jump);
      assert(r.jump < env.SA.MODULES[quad ? 'quad' : 'track'].susp.up, '正常行驶时单步跳过全部上收行程');
      assert(!r.unstable, '完好车支撑范围丢失 ' + [field, quad, heavy, dir, i]);
      if (field === 'marsh' && i >= 4) {
        assert(r.island > 0 && r.crossed === 2, '未实际借力中央硬土');
        if (quad) {
          assert.equal(r.wet, 0, '完整脚掌应能在两岸和中间土墩连续落脚');
          island++;
        } else assert(r.wet > 0, '履带应有接点压到水下软底');
      }
    }
  }
  return { count, jump: round(jump), island };
}

// 先让四足在冰、泥和坡口来回急换向，再让静止四足承受一次正常动力的履带顶推。
// 两种载荷与两侧都走完整的控制循环，腿即使因冲击只剩一排支撑，也不能在空中传力。
function reversals(env) {
  const { debug, start } = env;
  let turns = 0, pushed = 0;
  for (const field of fields) for (const heavy of [false, true]) for (const dir of [1, -1]) for (const press of [false, true]) {
    const v = vehicle(env, true, heavy), other = vehicle(env, false, true);
    const b = start(field, dir > 0 ? v : other, dir > 0 ? other : v);
    const s = dir > 0 ? b.p : b.e, o = dir > 0 ? b.e : b.p;
    const from = mid - dir * (press ? 36 : 205);
    debug.place(s.side, from);
    debug.place(o.side, press ? mid + dir * 216 : dir > 0 ? b.bounds.right - 80 : b.bounds.left + 80);
    const startX = s.x;
    let back = false, met = false, hit = false, returned = false;
    b.replayDriver = a => { a.dir = a === s ? press ? 0 : back ? -dir : dir : press ? -dir : 0; };
    // 重载车经过泥带需要更长的回程，沿用上方静起试验的二十秒上限，实际返回就结束。
    for (let i = 0; i < (press ? 620 : 1200) && !b.done && !s.dead && !s.tip; i++) {
      const x = dir * (s.pivX - mid);
      if (!press && back && x < -170 && dir * s.vx < 0) { returned = true; turns++; break; }
      if (!press && x > 30) back = true;
      debug.step(dt);
      contacts(s, b.ter);
      if (!s.dead && !s.tip) assert(!s.support?.air, '四足失去所有支撑 ' + [field, heavy, dir, i]);
      // 先在本帧接收碰撞冲量，下一帧车身才平移。倾覆会改变支点，位移只按车架坐标计算。
      if (press && b.contact) met = true;
      if (met && dir * (startX - s.x) > 1) hit = true;
    }
    if (press) { assert(hit, '履带未顶动实车 ' + field); pushed++; }
    else assert(returned, '四足未完成急反向并驶回起点一侧 ' + [field, heavy, dir, s.pivX]);
  }
  return { turns, pushed };
}

// 同车体、同上装和同宽的两种底盘，追赶一台一直倒车的轻四足，另从同一起点顶推静止的同款车。
// 每一趟都实际开过长直道或双坡。陪练退到远端平路就停止，不能靠场边挡车算作追上。
function pursuit(env, field, dir, quad, i, chase) {
  const { rig, api, g, debug } = env;
  let row;
  env.sample(field, dir, rig(quad), rig(true), 41 + i, (b, s, o) => {
    assert.equal(s.v.hullId, o.v.hullId);
    debug.place(s.side, mid - dir * (20.5 * g + i * 4));
    const gap = 3 * g - i * 2;
    const nose = api.frontEdge(s) + dir * gap;
    debug.place(o.side, chase ? o.pivX + nose - api.frontEdge(o) : mid);
    let contact, impact, mark, frames = 0;
    b.replayDriver = a => { a.dir = a === s || chase ? dir : 0; };
    b.onEvent = (type, data) => { if (type === 'ram') impact ??= data.speed; };
    return () => {
      for (const a of [s, o]) {
        assert(!a.dead && !a.events.tipped && !a.events.fire, '追击测试出现退场、倾覆或开火');
        if (b.ter.points && !a.tip) assert(a.support && !a.support.air, '完好车顶推时失去全部支撑 ' + [field, dir, quad, i, b.t]);
      }
      if (!contact && b.contact) { contact = b.t; mark = o.x; }
      // 同向下坡时追车可能只快四五像素每秒。实车相接才写入撞速，低速没有表现通知。
      if (b.ramContact && impact == null && s.ramImpactSpeed > 0) {
        assert(s.ramImpactSpeed <= 6 && s.ramImpactSpeed === o.ramImpactSpeed, '应有撞击通知或双方一致的低速接触');
        impact = s.ramImpactSpeed;
      }
      // 撞击引起的短时抬头沿用实战规则。首个接触帧只记车架位置，再量整整两秒的位移。
      const finish = chase ? impact != null || dir * (o.pivX - mid) > 21.5 * g : contact && ++frames > 120;
      if (!finish) { assert(b.t < 30, '车辆未驶离或接触'); return false; }
      if (contact) assert(impact > 0, '接近时没有实际碰撞');
      row = { contact, impact, push: chase ? null : dir * (o.x - mark) };
      return true;
    };
  });
  assert(row);
  return row;
}

// 同种子换边并改变助跑距离，排除某一换脚时相的偶然优势。干土新旧两条平路也要得到相同的推进结果。
function longRoad(env) {
  const result = [], flat = [];
  for (const dir of [1, -1]) for (const field of ['flat', 'lane-dirt', 'short']) {
    const times = [], tracks = [], quads = [];
    for (let i = 0; i < 10; i++) {
      const run = (quad, chase) => pursuit(env, field, dir, quad, i, chase);
      const catchUp = run(false, true), follow = run(true, true);
      assert(catchUp.contact && !follow.contact, '履带应能在场边前追上，等速四足应保持距离');
      const track = run(false, false), quad = run(true, false);
      assert(track.contact < quad.contact && track.impact > quad.impact && track.push > quad.push && quad.push > 0);
      // 同一侧、同一助跑距离的原场与干土必须逐个相符，不能让两种步相的偏差被中位数抵消。
      const trip = [catchUp.contact, catchUp.impact, track.contact, quad.contact, track.impact, quad.impact, track.push, quad.push];
      if (field === 'flat') flat[i] = trip;
      if (field === 'lane-dirt') assert(trip.every((x, j) => Math.abs(x - flat[i][j]) < 1e-6),
        '平直干土改变了追击或推撞 ' + [dir, i, trip, flat[i]]);
      times.push(catchUp.contact); tracks.push(track.push); quads.push(quad.push);
    }
    result.push([field, dir, median(times), median(tracks), median(quads)]);
  }
  return result;
}

// 同一组种子同时交换真实车辆、炮位、驾驶性格和出生侧。用战斗自带的双 AI 入口，
// 左车不能因为充当玩家位置而额外取得存档专精。默认双方使用同一上装；传入 --mixed 可复跑机枪对小炮的异装对照。
function pair(env, field, aQuad, bQuad, i, reverse, mixed = false) {
  const { SA } = env, seed = seeds(92 + i, 1)[0];
  const roles = [['sniper', 'kite'], ['turtle', 'assassin'], ['rush', 'counter'],
    ['wander', 'disruptor'], ['evade', 'burst'], ['veteran', 'turtle']][i % 6];
  const gun = i % 3 === 0 ? 'mg_s' : 'cannon_s', upper = i % 3 === 2 ? 'mortar_s' : null;
  const a = mixed ? carriage(SA, aQuad) : carriage(SA, aQuad, gun, upper);
  const b = mixed ? carriage(SA, bQuad, 'cannon_s', i % 2 ? 'mortar_s' : null) : carriage(SA, bQuad, gun, upper);
  // 每个模拟步都重新试射。恰逢五秒后恢复交火的短窗口也不能被稀疏抽样漏掉。
  const watch = watchCover(env, true);
  let first = null, end = null, minGap = Infinity, clashes = 0;
  const result = SA.Battle.simulate({
    terrain: field, dt, seed, p: reverse ? b : a, e: reverse ? a : b,
    pStyle: roles[+reverse], eStyle: roles[1 - reverse], pAim: 0.88, eAim: 0.88,
    onStep(state) {
      // 第一发就摧毁驾驶舱时，本帧既是首次实伤也是终局，先记实伤再停下接地观察。
      if (first == null && state.p.dealt + state.e.dealt > 0) first = state.t;
      if (state.done || state.ending || state.p.dead || state.e.dead) return;
      contacts(state.p, state.ter); contacts(state.e, state.ter);
      watch.sample(state);
      minGap = Math.min(minGap, env.api.frontEdge(state.e) - env.api.frontEdge(state.p));
      end = state.t;
    },
    onEvent(type) { if (type === 'ram') clashes++; },
  });
  const stalls = watch.stalls;
  return { field, aQuad, bQuad, i, reverse, seed, winner: result.winner, time: round(result.t), reason: result.reason,
    first: first == null ? null : round(first), end: round(end), minGap: round(minGap), clashes, stalls };
}

function matrix(env, field, n = 30, mixed = false) {
  const all = [];
  for (const a of [false, true]) for (const b of [false, true]) {
    const rows = [];
    for (let i = 0; i < n; i++) for (const reverse of [false, true]) rows.push(pair(env, field, a, b, i, reverse, mixed));
    const times = rows.map(r => r.time);
    const left = rows.filter(r => r.winner === 'p').length;
    const wins = [false, true].map(side => rows.filter(r => r.reverse === side && r.winner === (side ? 'e' : 'p')).length);
    const first = rows.filter(r => r.first != null).map(r => r.first);
    const late = rows.filter(r => r.time >= 60 || r.stalls.length);
    console.log(field, +a, +b, '对数', n, '左胜', left, mixed ? '机枪车换边前后胜' : '同装备 A 车换边前后胜', wins, '实伤局', first.length, '首伤中位', median(first),
      '均值', round(times.reduce((x, y) => x + y, 0) / times.length), '中位', median(times),
      '十秒内', times.filter(t => t <= 10).length, '最长', Math.max(...times), '僵持', rows.filter(r => r.stalls.length).length);
    for (const r of late) console.log(JSON.stringify(r));
    all.push(...rows);
  }
  return all;
}

if (require.main === module) {
  const env = lab();
  dimensions(env);
  console.log('场边和接地', roads(env), reversals(env));
  console.log('长路追上用时、履带与四足顶推两秒的位移', longRoad(env));
  const mixed = process.argv.includes('--mixed');
  const rows = fields.flatMap(field => matrix(env, field, 30, mixed));
  assert.equal(rows.length, fields.length * 4 * 30 * 2);
  assert(rows.every(r => r.first != null), '存在全程没有造成实伤的对局');
  assert(!rows.some(r => r.stalls.length), '出现需要复核的五秒隔墙僵持');
}
module.exports = { fields, pair, matrix, roads };
