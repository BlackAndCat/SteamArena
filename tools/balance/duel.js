// 战斗平衡回放。使用游戏自己的出战校验、1 倍速步进、弹道和战报，隔离浏览器存档及音画。
// 只通过视图接口接收正式战报，不能用双方均为 AI 的 scoreDuel 替代玩家车的专精与车体判定。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('../game-runtime');

const FPS = 60, POLICY = 1;
const copy = value => JSON.parse(JSON.stringify(value));
const round = n => Math.round(n * 1000) / 1000;
const sides = ['p', 'e'];

// 抽签、库存等存档操作使用独立随机流。粒子与飘字不应借走下一签的随机数。
function laboratory(seed = 20261227) {
  let api, opts, report, draw = seed >>> 0, inBattle = false;
  const { SA, context } = loadGame({ battleView(hooks) {
    api = hooks;
    return { gameSpeed: () => 1, emit() {}, teardown() {},
      start(value) { opts = value; }, presentResult(value) { report = value; } };
  } });
  const memory = new Map();
  context.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };
  context.Math = Object.create(Math);
  context.Math.random = () => inBattle ? 0.5 : (draw = (Math.imul(draw, 1664525) + 1013904223) >>> 0) / 4294967296;
  SA.go = () => {};
  const { S, Battle, V } = SA;
  S.load();
  assert(S.finishOpeningDuel());
  assert.equal(S.d.money, 0);
  // 快照只含实验自身的存档。恢复时调用正式读档校验，重建闭包和车辆引用。
  function save() {
    S.save();
    return { draw, memory: [...memory] };
  }
  function load(snapshot) {
    memory.clear();
    for (const [key, value] of snapshot.memory) memory.set(key, value);
    draw = snapshot.draw;
    S.load();
  }
  function enter(entry, wingman) {
    assert(entry && !entry.lock && (!entry.replay || entry.mode === 'commercial'), '只从当前开放的正式签位出发');
    opts = null;
    entry.start(wingman);
    assert(opts && (!opts.replay || opts.commercial) && opts.contract === S.d.battles, '正式开战被拒 ' + entry.name);
    return opts;
  }

  // 突围有空场、三幕和多辆目标，不能拿单挑的固定敌车做输入。只操作油门、全自动与泄压，
  // 薄冰段通过前不停车，火力、伴生车、追赶危机与胜负全部由正式步进决定。
  function convoy(b, seed, policy) {
    const g = b.gauntlet, p = b.p;
    const initial = { x: p.pivX, kg: p.mass * 1000, wing: b.wingman?.name || null };
    const ice = (b.ter.damage?.posts || []).filter(post => post.kind === 'ice');
    const exit = Math.max(-Infinity, ...ice.map(post => post.x + post.reach));
    b.fireMode = 'all';
    for (let tick = 0; tick < 8000 && !b.done; tick++) {
      if (!b.ending && tick % 12 === 0) {
        const front = b.enemies.find(v => !v.dead && v.pivX >= p.pivX);
        const min = g.start + (g.end - g.start) * (g.act === 0 ? .36 : g.quiet ? .79 : .67);
        const chase = front ? front.pivX - p.pivX > (policy === 'direct' ? 460 : 610) : p.pivX < min;
        const danger = b.mobs.some(m => !m.dead && m.kind === 'steam_imp' && Math.abs(m.x - p.pivX) < 270);
        b.keys.right = b.bridge.bounds(p).left < exit + 65 || chase || danger ||
          (g.row.crises.length > 0 && p.pivX - g.front < 420 && g.front < g.end - 170);
        if (p.heat > p.heatMax * .84 && p.ventCharges) Battle.vent();
      }
      api.step(1 / FPS);
      if (b.ending && !b.done) Battle.skipResult();
    }
    assert(b.done && report && Number.isFinite(report.time), '主线突围未产生有效战报');
    const record = { seed, policy, seconds: round(report.time), winner: report.draw ? 'draw' : report.win ? 'p' : 'e',
      why: report.reason, timeout: !!g.expired, shots: p.events.fire, enemies: b.enemies.length, enemyEvents: {} };
    return { record, initial, report };
  }

  // 固定步回放先按当前存档取得真实签位。旧地形仅用于无结算的同输入对照，
  // 核对完包含分段图纸的完整票面后，才从模拟副本移除该字段。
  function startReplay(ticket, seed, { recorded, legacyCourse = false } = {}) {
    assert.equal(ticket.contract, S.d.battles, '签位过期');
    if (legacyCourse) assert(recorded?.honor && recorded.course, '旧地形对照需要当前荣誉赛的完整签位');
    // 读档回放同样须过正式票据检查。进入替代视图后再用固定种子创建战局。
    let signed = ticket;
    if (recorded?.honor) {
      // 读档不会恢复荣誉赛的现场票。从当前进度重签并逐项对照，实验倍率仅留在无结算的模拟副本。
      signed = enter(S.arenaEntries('elite').find(e => e.key === recorded.stageKey));
      assert.deepEqual(copy(signed), recorded, '重签与采集票面不一致');
      const comparison = copy(ticket);
      if (recorded.statMultipliers?.hp != null) comparison.statMultipliers.hp = recorded.statMultipliers.hp;
      assert.deepEqual(comparison, recorded, '回放改变了耐久实验以外的票面');
    }
    assert.notEqual(Battle.start(signed), false, '签位或准入已失效');
    if (legacyCourse) {
      ticket = copy(ticket);
      delete ticket.course;
    }
    const b = Battle.debug.startSeeded(ticket, seed);
    assert.equal(b.speed, 1);
    return b;
  }

  // 与画面相同的首战机枪教学开关。接受白旗和跳过留场只在规则允许时调用。
  function fight(ticket, seed, policy, { inputs, quiet = false, lesson = false, limit = 240, refuse = false, recorded, legacyCourse } = {}) {
    inBattle = true;
    report = null;
    try {
      const b = startReplay(ticket, seed, { recorded, legacyCourse });
      if (ticket.gauntlet) return convoy(b, seed, policy);
      if (lesson) {
        assert.equal(b.p.groups.length, 1);
        assert(b.p.weapons.some(w => !w.blocked && w.cell.id === 'mg_s'));
        b.gunLesson = true;
        b.pcLesson = { kind: 'mg', stage: 'hold', age: 0 };
      }
      const initial = sides.map(k => launchState(SA, api, b[k]));
      const log = [], controls = [], intervals = [], systems = {}, lastHits = {};
      const stateOf = s => [s.weapons.some(w => !w.blocked) || api.canMelee(s) || api.canLayMines(s),
        api.canDrive(s), s.supply > 0];
      for (const k of sides) systems[k] = stateOf(b[k]);
      const side = () => ({ arc: null, shot: null, contact: null, damage: null, critical: null, lastAction: null,
        lastThreat: null, lastDamage: null, ready: null, rounds: 0, volleys: 0, open: 0, losses: 0, tipped: false });
      const stats = { p: side(), e: side() };
      let tick = 0, cursor = 0, changed = 0, mark = null, lastHit = null, inertAt = null;
      const lastFire = { p: -1, e: -1 };
      const seconds = () => tick / FPS;
      // 只记录战斗事实。命中的 p 指受击方，开火的 p 指攻击方，不能把自爆当成对手反击。
      if (!quiet) b.onEvent = (type, data) => {
        // 专精爆发与泄压事件没有 p 字段，规则只会由玩家触发。
        const key = data.p || type === 'vent_burst' || type === 'surge_burst' ? 'p' : 'e', self = stats[key];
        if (type === 'systems') {
          const next = [data.armed, data.drive, data.supply];
          if (systems[key].some((x, i) => x !== next[i])) log.push([tick, type, key, ...next]);
          systems[key] = next;
          return;
        }
        const now = seconds();
        if (type === 'fire') {
          self.shot ??= now;
          self.lastAction = now;
          self.lastThreat = now;
          self.ready ??= now;
          self.rounds++;
          if (lastFire[key] !== tick) self.volleys++;
          lastFire[key] = tick;
          log.push([tick, type, key, data.id, round(data.x), round(data.y), round(data.angle),
            b[key].surgeUntil > b.t, b[key].ventSurgeUntil > b.t]);
        } else if (type === 'hit') {
          const attacker = data.attackerP == null ? null : data.attackerP ? 'p' : 'e';
          if (attacker && attacker !== key && data.damage > 0) {
            stats[attacker].damage ??= now;
            stats[attacker].lastDamage = stats[attacker].lastAction = now;
          }
          lastHit = [tick, key, data.id, data.source, data.sourceId, attacker];
          lastHits[key] = lastHit;
          log.push([tick, type, key, data.layer, data.r, data.c, data.id, data.damage, data.source, data.sourceId,
            attacker, data.strike, b[key].v[data.layer][data.r][data.c].hp, data.armor]);
        } else if (type === 'break') {
          self.losses++;
          if (SA.isCockpit(data.id) || SA.isWeapon(data.id) || SA.MODULES[data.id].layer === 'chassis' || /^boiler/.test(data.id)) self.critical ??= now;
          log.push([tick, type, key, data.layer, data.r, data.c, data.id, !!data.detached, data.strike]);
        } else if (type === 'impact') {
          if (data.car) self.contact ??= now;
          log.push([tick, type, key, data.w, data.car ? 'car' : data.terrain || (data.crate ? 'crate' : 'ground')]);
        } else if (type === 'ram') {
          if (!data.soft && !data.topple) for (const k of sides) stats[k].contact ??= now;
          log.push([tick, type, key, round(data.speed), data.kinds, !!data.topple]);
        } else if (type === 'vent_burst' || type === 'surge_burst') {
          log.push([tick, type, key, !!data.auto, data.remaining, round(b.p.heat)]);
        } else {
          log.push([tick, type, key, data.id, data.r, data.c, data.damage]);
        }
        if (['hit', 'break', 'vent_burst', 'surge_burst'].includes(type) || data.car || (type === 'ram' && !data.soft)) change();
      };
      function change() {
        if (tick - changed >= 5 * FPS) intervals.push([changed, tick, sides.every(k => api.helpless(b[k])) ? 'stranded' : 'no-progress']);
        changed = tick;
      }
      while (!b.done && !b.ending && tick < limit * FPS) {
        // 驾驶员只在 0.2 秒的操作节拍取当前画面。回放已有输入时不再运行瞄准策略。
        if (tick % 12 === 0) {
          const cmd = inputs ? inputs[cursor++] : drive(SA, api, b, policy, tick, controls.at(-1));
          assert(cmd && cmd[0] === tick, '操作序列与战斗时钟不符');
          controls.push(cmd);
          const [, move, group, fire, x, y, vent] = cmd;
          b.keys.left = move < 0;
          b.keys.right = move > 0;
          b.p.sel = group;
          b.keys.fire = fire;
          // 指针坐标在两次操作之间保持不动。镜头移动时，下一帧由正式输入路径重新换算世界坐标。
          b.aimScreen = x == null ? null : [(x - b.cam.x) * b.cam.z, (y - b.cam.y) * b.cam.z];
          if (vent) Battle.vent();
        }
        if (!quiet && tick % 6 === 0) {
          const row = [Math.round((api.frontEdge(b.e) - api.frontEdge(b.p)) / 2)];
          for (const k of sides) {
            const s = b[k], other = k === 'p' ? b.e : b.p;
            const line = k === 'e' && (b.gunLesson || b.t < (ticket.openingAim || 0)) ? 0 : firingLine(SA, api, s, other);
            if (line) { stats[k].arc ??= seconds(); stats[k].open++; }
            if (line === 2) stats[k].ready ??= seconds();
            if (line === 2 || b.shots.some(x => x.from === s)) stats[k].lastThreat = seconds();
            // 装填、散热、蓄汽、接近、脱离和射界变化都能改变下一步选择。
            row.push(line, Math.floor(s.heat / 10), Math.floor(s.store || 0),
              Math.round(s.focus * 10), s.weapons.map(w => Math.ceil((s.timers[w.key] || 0) * 10)).join('/'));
            assert([s.x, s.vx, s.heat, s.water, tick ? s.power : api.availablePower(s), s.supply].every(Number.isFinite), '战斗物理值异常');
          }
          if (mark == null || row.some((x, i) => x !== mark[i])) change();
          mark = row;
          // 仅确认双方均无可恢复供能、惯性、飞行物或接触手段的静止终局。
          // 单方失炮后还能等到对面过热，不能据此提前宣布失能。
          const inert = !b.shots.length && !b.mines.length && !b.mists.length && !b.contact &&
            sides.every(k => {
              const s = b[k];
              return api.helpless(s) && !s.cold.length && !s.tether && api.availablePower(s) <= 0 &&
                !s.vx && !s.airTime && !s.tipV && !s.store && !s.pistons.length;
            });
          inertAt = inert ? inertAt ?? tick : null;
          if (tick % FPS === 0) log.push([tick, 'state', ...sides.map(k => {
            const s = b[k];
            let boilers = 0;
            V.each(s.v, cell => { if (cell.hp > 0 && /^boiler/.test(cell.id)) boilers++; });
            return [round(s.x), round(s.vx), boilers, round(s.supply), tick ? round(s.power) : null, round(s.heat), round(s.water),
              s.dir, s.sel, s.loadingCrew, round(s.pivX), round(api.groundAt(s.pivX)), round(s.heatMax)];
          })]);
        }
        tick++;
        api.step(1 / FPS);
        if (b.surrender === 'asked') {
          log.push([tick, 'surrender', !refuse]);
          assert(refuse ? Battle.refuseSurrender() : Battle.acceptSurrender());
        }
      }
      change();
      if (b.ending && !b.done) assert(Battle.skipResult());
      if (inputs) assert.equal(cursor, inputs.length, '提前锁定，输入尚未重放完');
      const winner = !report ? 'open' : report.draw ? 'draw' : report.win ? 'p' : 'e';
      const loser = winner === 'p' ? 'e' : winner === 'e' ? 'p' : null;
      for (const k of sides) {
        stats[k].tipped = !!b[k].events.tipped;
        stats[k].open = Math.min(1, stats[k].open * 6 / tick);
        stats[k].resources = [b[k].firstWaterEmptyAt ?? null, b[k].firstHeatMaxAt ?? null, b[k].ventCount];
      }
      const why = !report ? 'observation' : report.timeout ? 'timeout' : report.surrendered ? 'surrender'
        : loser ? b[loser].failureType || b[loser].reason : b.draw;
      const disabled = loser && report.timeout && inertAt != null ? (tick - inertAt) / FPS : null;
      const terminalHit = loser && lastHits[loser]?.[0] === tick ? lastHits[loser] : null;
      const record = { seed, policy, version: POLICY, lesson, refuse, limit, tick, seconds: seconds(), gameTime: b.t, winner, why,
        timeout: !!report?.timeout, scores: b.timeout ? copy(b.timeout) : null, stats, systems, lastHit, damage: [b.p.dealt, b.e.dealt],
        idle: intervals, disabled, terminalHit, enemyEvents: copy(b.e.events), controls, log };
      return { record, initial, report };
    } finally { inBattle = false; }
  }
  return { SA, save, load, enter, startReplay, fight, api };
}

// 取双方战斗副本。位置、供能、资源、倍率和逐件耐久必须在同一快照的每个种子下完全相同。
function launchState(SA, api, s) {
  const cells = [];
  SA.V.each(s.v, (cell, r, c, layer) => cells.push([layer, r, c, cell.id, cell.mt, cell.hp, cell.max, cell.chassisVariant]));
  return copy({ hull: s.v.hullId, cells, x: s.x, pivot: s.pivX, ground: api.groundAt(s.pivX), front: api.frontEdge(s),
    skills: s.useUpgrades, water: s.water, heat: s.heat, bunker: s.bunker, vents: s.ventCharges,
    supply: s.supply, demand: s.demand, load: s.mass, drivers: s.drivers, bonuses: s.buildBonuses, multipliers: s.statMultipliers,
    guns: s.weapons.map(w => [w.key, w.cell.id, w.m.dmg, w.m.reload, w.blocked, w.autoloaded, w.m.spread, w.m.dmgPerSec, w.m.penetration]) });
}

// 仅使用当前模块中心和静态、无散布的射界，忽略将来的移动和随机结果。近战按可接触时刻计。
function targets(SA, api, s) {
  const out = [];
  SA.V.each(s.v, (cell, r, c, layer) => {
    if (cell.hp <= 0) return;
    const [x, y] = api.modCenter(s, layer, r, c);
    const priority = SA.isCockpit(cell.id) ? 0 : /^boiler/.test(cell.id) ? 1 : SA.isGun(cell.id) ? 2 : 3;
    out.push({ x, y, priority, id: cell.id });
  });
  return out;
}
function reach(api, s, w, target) {
  const a = api.aimAngle(s, w, target.x, target.y);
  return a.reach && !a.behind && !a.over && (!w.m.range || Math.hypot(target.x - api.muzzle(s, w)[0], target.y - api.muzzle(s, w)[1]) <= w.m.range);
}
// 1 代表现在存在可用射角，2 还要求本炮可由驾驶员控制、已装填并已转到可击中敌车的方向。
// 只作下界观察。慢炮的预告、任意时刻的临时切组不作反事实推演，实际开火事件另行补证。
function firingLine(SA, api, s, other) {
  if (s.dead || other.dead) return 0;
  if (Math.abs(api.frontEdge(s) - api.frontEdge(other)) <= 1 && api.canMelee(s)) return 2;
  if (api.availablePower(s) <= 0 || api.offWheels(s)) return 0;
  const points = targets(SA, api, other);
  let line = 0;
  for (const w of s.weapons) {
    if (w.blocked) continue;
    if (!points.some(pt => reach(api, s, w, pt) && api.predict(s, other, w, api.aimAngle(s, w, pt.x, pt.y).a).hit)) continue;
    line = 1;
    const group = SA.V.groupKey(w.cell);
    if (group !== s.sel && !s.coGroups?.includes(group)) continue;
    if (s.hold || s.timers[w.key] > 0 || w.m.chargeTime || s.heavyAim || s.hookAim || s.royalAim) continue;
    if (api.predict(s, other, w, api.barrel(s, w)).hit) return 2;
  }
  return line;
}

// 直接进攻瞄准车身中心附近的实体。精瞄优先驾驶舱和锅炉，失去射角时拉开或靠近。
// 两者都遵循现有武器分组、装填与副驾驶限制，无法修改敌人、锁定弹道或读取随机流。
function drive(SA, api, b, policy, tick, last) {
  const { p, e } = b, disarm = policy === 'disarm', careful = policy === 'aim' || disarm;
  const gap = api.frontEdge(e) - api.frontEdge(p);
  const points = targets(SA, api, e);
  const x = points.reduce((n, q) => n + q.x, 0) / points.length;
  const y = points.reduce((n, q) => n + q.y, 0) / points.length;
  const distance = q => Math.hypot(q.x - x, q.y - y);
  // 打高架小炮时先拆武器，再找驾驶舱。只根据现有模块选点，不提前读命中结果。
  const rank = q => disarm && q.priority === 2 ? -1 : q.priority;
  points.sort((a, c) => (careful && rank(a) - rank(c)) || distance(a) - distance(c));
  const guns = p.weapons.filter(w => !w.blocked);
  const gun = guns.find(w => w.cell.id === 'cannon_s') || guns.find(w => SA.V.groupKey(w.cell) === p.sel) || guns[0];
  const accessible = gun && points.find(q => reach(api, p, gun, q));
  // 侧面重炮在巨炮下方，压低准星先打横排炮座。射界不足时保持瞄准，扳机仍受实车限制。
  const pt = (policy === 'battery' && points.find(q => q.id === 'cannon_heavy'))
    || (careful && accessible) || points[0];
  let dir = gap > 140 ? 1 : 0;
  if (careful && gun) dir = gap < 260 ? -1 : gap > 400 || !accessible ? 1 : 0;
  if (!gun) dir = 1;
  // 两个诊断策略各自只改直接进攻的一处输入。散热对照只拉开距离，失炮对照只改持续顶推。
  if (policy === 'battery' && gun) dir = gap < 250 ? -1 : gap > 295 ? 1 : 0;
  if (policy === 'distance' && gun) dir = gap < 260 ? -1 : gap > 400 ? 1 : 0;
  if (policy === 'ram-again' && !gun && api.canDrive(p)) dir = gap < 12 || (last?.[1] < 0 && gap < 200) ? -1 : 1;
  // 远射车对抗鱼叉喷火阵，优先在敌方近战射程以外打车身。只动油门，仍要自己扛住场边的追击。
  if (policy === 'standoff' && gun) {
    const far = Math.min(700, (gun.m.range || Infinity) * 0.8);
    dir = gap < far - 80 ? -1 : gap > far ? 1 : 0;
  }
  const hot = p.heat > p.heatMax * 0.82;
  const fire = !!(pt && gun && (!careful || accessible) && !hot);
  return [tick, dir, gun ? SA.V.groupKey(gun.cell) : null, fire, pt?.x ?? null, pt?.y ?? null, !!(hot && p.ventCharges > 0)];
}
module.exports = { laboratory, copy, FPS, POLICY };
