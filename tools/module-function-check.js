/* 功能性回归：正式规则、固定种子、两种证据分开记录。
 * node tools/module-function-check.js --out 功能基线.json
 * 对战层只读通知；结构层通过公开 debug.damage 注入已毁状态，绝不冒充真实开火。
 * 不改配置、关卡车、规则和用户存档。离线模拟不替代一倍速实机及试听。
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { loadGame } = require('./game-runtime');
const SEEDS = [20261215, 20261216];

/** 固定手工夹具；装甲对照只增减两块甲，其他位置、材料和武器不变。 */
function vehicle(SA, kind) {
  const v = SA.V.create('功能回归'), add = (r, c, id, layer = 'body') => { v[layer][r][c] = SA.newCell(id, 3); };
  for (const c of [2, 4, 6, 8, 10]) add(10, c, 'track');
  add(8, 2, 'boiler'); add(8, 4, 'water'); add(8, 6, 'water'); add(8, 8, 'boiler'); add(7, 2, 'helmet');
  if (kind === 'cannon' || kind === 'giant') { const id = kind === 'giant' ? 'cannon_giant' : 'cannon'; add(10 - SA.fp(id).h, 10, id); }
  else {
    add(10, 12, 'bucket');
    if (kind === 'armored') { add(8, 10, 'armor_heavy'); add(6, 10, 'armor_heavy'); }
  }
  return v;
}

/** 常规底座与细柱上层预先连通；floating 单列旧车原有悬空的保留边界。 */
function structuralVehicle(SA, kind) {
  const v = SA.V.create('结构注入回归'), add = (r, c, id, layer = 'body') => { v[layer][r][c] = SA.newCell(id, 3); };
  add(10, 6, 'track'); add(10, 8, 'track'); add(8, 6, 'boiler'); add(8, 8, 'water');
  if (kind === 'bridge' || kind === 'double') {
    add(6, 6, 'armor'); if (kind === 'double') add(6, 7, 'armor');
    add(5, 6, 'helmet'); add(5, 7, 'mg_s');
  }
  else {
    add(7, 6, 'helmet');
    if (kind === 'side') { add(8, 10, 'armor_heavy'); add(8, 10, 'side_cannon', 'side'); add(10, 10, 'track'); }
    else add(7, 7, 'mg_s');
  }
  // 专门保留旧车原本就悬空的小件；它不属于这次受毁造成的支承丧失。
  if (kind === 'floating') add(2, 2, 'mg_s');
  return v;
}

/** 复制正式开战的原车辆、材质、场地、AI 与整车倍率，不为测试调弱。 */
function stage(SA, number) {
  const all = [];
  for (let ci = 0; ci < SA.CAMPAIGN.length; ci++) for (let si = 0; si < SA.CAMPAIGN[ci].stages.length; si++) all.push(SA.Camp.stage(ci, si));
  const s = all[number - 1];
  return { v: s.vehicle, style: s.style, aim: s.aim, tactic: s.challenge.tactic, boss: s.boss, stats: s.statMultipliers, terrain: s.terrain, bounds: s.chapter.bounds };
}

/** 只读战斗通知；功能状态来自结构通知，不从开火间隔、装填或闲置推断。 */
function collector() {
  const out = { systems: { p: { initial: null, final: null, lost: {} }, e: { initial: null, final: null, lost: {} } }, hits: [], breaks: [], transitions: [], fire: 0, ram: 0, maxCollisionSpeed: 0, ricochet: 0 };
  const broken = new Set(), passed = new Set();
  function onEvent(type, data, t) {
    const side = data.p ? 'p' : 'e';
    if (type === 'systems') {
      const s = out.systems[side], flags = { armed: data.armed, drive: data.drive, supply: data.supply };
      assert(Object.values(flags).every(x => typeof x === 'boolean'), 'systems 非布尔字段');
      if (!s.initial) { assert.equal(t, 0); s.initial = flags; }
      for (const key of Object.keys(flags)) if (s.final && s.final[key] && !flags[key] && s.lost[key] === undefined) s.lost[key] = t;
      if (s.final && JSON.stringify(s.final) !== JSON.stringify(flags)) out.transitions.push({ side, t, before: s.final, after: flags });
      s.final = flags;
    } else if (type === 'hit') {
      assert(Number.isFinite(data.damage) && data.damage >= 0);
      if (data.damage > 0) out.hits.push({ t, ...data });
    } else if (type === 'impact' && data.car && data.through && data.strike > 0) {
      // 只有正式弹道已判定穿出，下一次接触才可延后。同一发的实扣先于本次 impact 派发。
      const last = out.hits.findLast(h => h.strike === data.strike);
      assert(last && last.broken && data.broken && !data.splash && !passed.has(last), '贯穿缺少唯一的实物破坏');
      assert(last.source === 'projectile' || last.source === 'through', '爆风不能续穿');
      assert(!['stop', 'bounce'].includes(last.armor), '已被阻停的弹丸不能续穿');
      assert.deepEqual([last.t, last.sourceId, last.attackerP, last.id, last.damage],
        [t, data.w, data.p, data.id, data.damage], '穿出通知与实扣不符');
      passed.add(last);
    } else if (type === 'break') {
      const key = `${side}:${data.layer}:${data.r}:${data.c}`;
      assert(!broken.has(key), `重复损毁：${key}`); broken.add(key); out.breaks.push({ t, ...data });
    } else if (type === 'fire') out.fire++;
    else if (type === 'ram') { out.ram++; out.maxCollisionSpeed = Math.max(out.maxCollisionSpeed, data.speed || 0); }
    else if (type === 'ricochet') out.ricochet++;
  }
  return { out, onEvent, passed };
}

/** 一发以机制的 strike 编号分组，同帧的其他弹丸不能混入；近战和无编号爆炸不归发。 */
function shotGroups(hits, passed) {
  const groups = new Map();
  for (const hit of hits) {
    if (!(hit.strike > 0)) continue;
    assert(Number.isInteger(hit.strike), '单发编号非法');
    if (!groups.has(hit.strike)) groups.set(hit.strike, { strike: hit.strike, t: hit.t, sourceId: hit.sourceId, attackerP: hit.attackerP, damage: 0, hits: [] });
    const group = groups.get(hit.strike);
    assert.equal(group.sourceId, hit.sourceId, '一发出现不同武器来源');
    assert.equal(group.attackerP, hit.attackerP, '一发出现不同射手');
    const last = group.hits.at(-1);
    if (hit.source === 'through') {
      assert(last && passed.has(last), '续穿命中缺少前次穿出通知');
      assert(hit.t >= last.t, '续穿时间倒退');
    } else {
      // 直击、在该接触点引发的爆风及各个受波及零件必须在同一帧扣血。
      assert.equal(last?.t ?? group.t, hit.t, '瞬时单发跨帧');
      if (last) assert(hit.source === 'splash' && !passed.has(last), '重复直击或穿出时提前爆炸');
    }
    group.damage += hit.damage; group.hits.push(hit);
  }
  return [...groups.values()].map(group => ({ ...group,
    damagedParts: new Set(group.hits.map(h => `${h.p}:${h.layer}:${h.r}:${h.c}`)).size,
    directDestroyed: new Set(group.hits.filter(h => h.broken).map(h => `${h.p}:${h.layer}:${h.r}:${h.c}`)).size }));
}

/** 真对战每局同时跑无回调对照，完整结算必须相同；战败或未触发不伪装成通过。 */
function duel(SA, name, p, e, seed, pureCollision = false) {
  const opts = { p: p.v, e: e.v, seed, dt: 1 / 30, pStyle: p.style || 'rush', eStyle: e.style || 'rush',
    pAim: p.aim, eAim: e.aim, pTactic: p.tactic, eTactic: e.tactic, pBoss: p.boss, eBoss: e.boss,
    pStatMultipliers: p.stats, eStatMultipliers: e.stats, terrain: e.terrain || 'flat', bounds: e.bounds };
  const { out, onEvent, passed } = collector(), result = SA.Battle.simulate({ ...opts, onEvent }), control = SA.Battle.simulate(opts);
  assert.equal(JSON.stringify(result), JSON.stringify(control), `${name} 观察改变了结算`);
  assert(out.systems.p.initial && out.systems.e.initial, '缺少开局功能通知');
  assert([result.t, result.pDealt, result.eDealt].every(Number.isFinite));
  if (pureCollision) assert.equal(out.fire, 0, '纯碰撞夹具意外开火');
  return { name, seed, scenarioKind: name.includes('-vs-') ? '固定强弱对照，非战役推进' : name.startsWith('same-') ? '固定同级互打' : '固定机制夹具',
    winner: result.winner, seconds: result.t, dealt: result.pDealt, taken: result.eDealt, reason: result.reason, ...out, strikes: shotGroups(out.hits, passed) };
}

/** 注入层快照只读真实战斗对象。去除已毁件的副本再交正式 issues 检查，用于识别失支承。
 * 该副本只作诊断，不交回战斗，也不重新实现连通规则。
 */
function snapshot(SA) {
  const s = SA.Battle.debug.B.p, live = SA.V.clone(s.v), cells = [];
  SA.V.each(live, (cell, r, c, layer) => { cells.push({ id: cell.id, r, c, layer, hp: cell.hp }); if (cell.hp <= 0) live[layer][r][c] = null; });
  return { supply: s.supply, speed: s.speed, weapons: s.weapons.map(w => w.cell.id), cells, liveIssues: SA.V.issues(live) };
}

/** 在种子模拟的初始通知后，仅注入一次公开 debug.damage；另一遍复现相同注入。
 * 这验证“指定模块已经受毁→真实刷新”，不是武器命中证明，也不修改任何对手条件。
 */
function inject(SA, name, kind, targetId, seed) {
  const v = structuralVehicle(SA, kind), initial = SA.V.stats(v, { deferHeat: true });
  if (kind === 'floating') {
    assert(initial.issues.length > 0, '原有悬空边界夹具意外变成全连通');
    assert(!SA.V.supportedCells(v, SA.V.occ(v, 'body')).has(v.body[2][2]), '边界小件开局已有支承，不能证明旧悬空保留');
  }
  else assert(initial.canDeploy && initial.issues.length === 0, `${name} 开局夹具不连通`);
  const opts = { p: v, e: SA.S.starterVehicle(), seed, dt: 1 / 30, pStyle: 'sniper', eStyle: 'wander', terrain: 'flat' };
  function once(record) {
    const c = collector(); let injected = false, before, after;
    const result = SA.Battle.simulate({ ...opts, onEvent(type, data, t) {
      if (record && t === 0) c.onEvent(type, data, t);
      if (type !== 'systems' || data.p || t !== 0 || injected) return;
      injected = true; before = snapshot(SA);
      const target = before.cells.find(cell => cell.id === targetId);
      assert(target, `找不到注入模块：${targetId}`);
      SA.Battle.debug.damage('p', target.r, target.c, target.layer, target.hp + 1);
      after = snapshot(SA);
    } });
    assert(injected, '未到达确定性的注入时点');
    return { result, before, after, initialEvents: c.out };
  }
  const first = once(true), second = once(false);
  assert.equal(JSON.stringify(first.result), JSON.stringify(second.result), `${name} 相同受损注入不确定`);
  return { name, seed, evidence: kind === 'floating' ? '旧车原有悬空的专项边界注入，不代表合法出战车或开火效果' : '公开接口受损注入，不是开火效果', targetId, before: first.before, after: first.after,
    systems: first.initialEvents.systems, breaks: first.initialEvents.breaks, transitions: first.initialEvents.transitions };
}

/** 顶层薄罐会被击穿。另用同格原装甲片固定爆点，只在相邻下层件的正上方增减遮挡。 */
function roofTrial(SA, covered, roofCover, target) {
  const tracks = [[10, 4, 'track'], [10, 6, 'track'], [10, 8, 'track']];
  const base = [...tracks, [8, 4, 'boiler'], [8, 6, 'water']];
  const enemy = [...base, [10, 10, 'track'], [8, 8, 'tank_s'], [9, 8, 'plate'], [8, 9, 'tank_tall'],
    [8, 10, 'water'], [7, 5, 'helmet'], [7, 9, target], [7, 10, 'tank_s'], [7, 11, 'mg_s']];
  if (covered) enemy.push([7, 8, 'plate']);
  const build = (cells, mt) => SA.V.fromCells('', cells.map(cell => [0, ...cell, mt]));
  const vehicle = build([...base, [8, 8, 'boiler_s'], [7, 4, 'helmet'], [7, 8, 'mortar_s']], 5);
  const enemyVehicle = build(enemy, 1);
  for (const v of [vehicle, enemyVehicle]) {
    const s = SA.V.stats(v, { deferHeat: true });
    assert(s.canDeploy && !s.blocked.length, '顶棚样本装配或射界异常');
  }
  const trial = { vehicle, selected: 'mortar_s', seed: 6, roofCover };
  const b = SA.Battle.startState({ mode: 'friendly', enemyVehicle, terrain: 'flat', style: 'kite', trial });
  const hits = [], passes = [];
  let impact;
  b.onEvent = (type, d, t) => {
    if (type === 'hit' && d.attackerP) hits.push(d);
    if (type === 'impact' && d.p) {
      const point = { t, x: d.x, y: d.y };
      if (d.through) passes.push(point);
      else if (d.splash) impact = point;
    }
  };
  // 首次触车约在开战 4.47 秒。保留原种子、瞄点、270 步上限及各组一致的发射条件。
  const [x, y] = SA.Battle.debug.cellCenter('e', 7, 13);
  b.keys.fire = true;
  for (let i = 0; i < 270 && !impact; i++) {
    b.aimScreen = [(x - 36 - b.cam.x) * b.cam.z, (y - b.cam.y) * b.cam.z];
    SA.Battle.debug.step(1 / 60);
  }
  const loss = (r, c, source) => hits.find(h => h.r === r && h.c === c && h.source === source)?.damage;
  return { impact, passes, through: loss(8, 12, 'through'), direct: loss(7, 13, 'projectile'), beside: loss(7, 14, 'splash'), below: loss(8, 12, 'splash') };
}

/** 用同一组记录分别破坏时间、来源和穿出条件，保证普通单发不会借贯穿绕过同帧校验。 */
function checkStrikeTiming() {
  const hit = { p: false, attackerP: true, strike: 1, sourceId: 'cannon', source: 'projectile', id: 'boiler', damage: 12, broken: true };
  const exit = { p: true, strike: 1, w: 'cannon', car: true, through: true, id: hit.id, damage: hit.damage, broken: true };
  const through = { ...hit, source: 'through', id: 'water', broken: false };
  const blast = { ...through, source: 'splash' };
  function replay(events) {
    const { out, onEvent, passed } = collector();
    for (const [t, data] of events) onEvent(data.car ? 'impact' : 'hit', data, t);
    return shotGroups(out.hits, passed);
  }
  const pass = [[1, hit], [1, exit]];
  const [shot] = replay([...pass, [2, through], [2, blast]]);
  assert.equal(shot.hits.length, 3);
  assert.equal(shot.damage, hit.damage + through.damage + blast.damage);
  assert.throws(() => replay([[1, hit], [2, blast]]), /瞬时单发跨帧/);
  assert.throws(() => replay([...pass, [2, through], [3, blast]]), /瞬时单发跨帧/);
  assert.throws(() => replay([[1, hit], [2, through]]), /缺少前次穿出/);
  assert.throws(() => replay([...pass, [0, through]]), /时间倒退/);
  assert.throws(() => replay([[1, { ...hit, broken: false }], [1, exit]]), /实物破坏/);
  assert.throws(() => replay([[1, hit], [1, { ...exit, w: 'mg' }]]), /通知与实扣不符/);
  assert.throws(() => replay([...pass, [1, blast]]), /提前爆炸/);
}

/** 两个固定种子覆盖同级、强弱差距与专门机制；未出现的机制作为缺口单独输出。 */
function run() {
  checkStrikeTiming();
  const { SA } = loadGame(); SA.S.load(); SA.go = () => {};
  const trials = target => ({ original: roofTrial(SA, true, false, target), open: roofTrial(SA, false, true, target),
    covered: roofTrial(SA, true, true, target) });
  const roof = trials('plate'), thin = trials('tank_s');
  // 原薄罐夹具仍要跑三遍。无挡板时穿入下层罐，有挡板时在板上引爆，不能把首个接触当成爆点。
  assert(Object.values(roof).every(r => !r.passes.length));
  assert(Object.values(thin).every(r => r.direct > 0 && r.direct === thin.open.direct));
  assert.deepEqual(thin.open.passes[0], roof.open.impact);
  assert.deepEqual(thin.open.passes[0], thin.original.passes[0]);
  assert.deepEqual(thin.covered.passes, thin.original.passes);
  assert(thin.open.through > 0 && thin.open.passes[1].t > thin.open.passes[0].t);
  assert(thin.original.impact.t > thin.open.passes[0].t);
  assert.deepEqual(thin.covered.impact, thin.original.impact);
  assert(thin.original.beside > 0 && thin.original.beside === thin.covered.beside);
  assert(thin.covered.below > 0 && Math.abs(thin.covered.below * 2 - thin.original.below) < 1e-8);
  const starter = { v: SA.S.starterVehicle(), style: 'wander' }, early = stage(SA, 4), dense = stage(SA, 15), heavy = stage(SA, 34);
  const cannon = { v: vehicle(SA, 'cannon'), style: 'sniper' }, giant = { v: vehicle(SA, 'giant'), style: 'sniper' };
  const plain = { v: vehicle(SA, 'plain') }, armored = { v: vehicle(SA, 'armored') };
  // 主动比正常对局多发纯表现事件。若改变任意一发的命中、耐久或时间，说明画面仍取用了规则随机源。
  const fixed = { p: heavy.v, e: dense.v, seed: SEEDS[0], terrain: 'flat' };
  const control = SA.Battle.simulate(fixed);
  let extra = 0;
  const noisy = SA.Battle.simulate({ ...fixed, onEvent(type) {
    if (type !== 'fire') return;
    SA.Battle.emit('boom', { x: 100, y: 200, n: ++extra % 7 + 1 });
  } });
  assert(extra > 1, '未触发多次表现事件');
  assert(JSON.stringify(control) === JSON.stringify(noisy), '额外粒子改变了战斗结果');
  const cases = [['armor-off', cannon, plain], ['armor-on', cannon, armored], ['high-impact-armor', giant, armored],
    ['side-detach', giant, dense], ['heavy-vs-early', heavy, starter], ['early-vs-heavy', starter, heavy],
    ['same-early', early, early], ['same-dense', dense, dense], ['driving-collision', plain, plain, true]];
  const fixtures = cases.map(([name, p, e]) => {
    for (const [side, v] of [['p', p.v], ['e', e.v]]) assert(SA.V.stats(v, { deferHeat: true }).canDeploy, `${name}/${side} 不能出战`);
    return { name, p: SA.StageCars.cellsOf(p.v), e: SA.StageCars.cellsOf(e.v) };
  });
  const battles = SEEDS.flatMap(seed => cases.map(([name, p, e, collision]) => duel(SA, name, p, e, seed, collision)));
  const injected = SEEDS.flatMap(seed => [['supply', 'normal', 'boiler'], ['weapon', 'normal', 'mg_s'], ['drive', 'normal', 'track'], ['side', 'side', 'armor_heavy'],
    ['bridge', 'bridge', 'armor'], ['double-support', 'double', 'armor'], ['preexisting-floating', 'floating', 'track']].map(([name, kind, id]) => inject(SA, name, kind, id, seed)));
  const shots = battles.flatMap(battle => battle.strikes.map(shot => ({ battle: battle.name, seed: battle.seed, winner: battle.winner, ...shot })));
  const chains = shots.map(shot => ({ ...shot, chain: shot.hits.filter(hit => ['projectile', 'through'].includes(hit.source)) }));
  const stopped = chains.filter(shot => shot.chain.some(hit => ['stop', 'bounce'].includes(hit.armor)));
  const intact = chains.filter(shot => shot.chain[0]?.source === 'projectile' && !shot.chain[0].broken);
  const sameFrame = battles.flatMap(battle => {
    const groups = new Map();
    for (const shot of battle.strikes) {
      if (!shot.attackerP) continue;
      if (!groups.has(shot.t)) groups.set(shot.t, []); groups.get(shot.t).push(shot);
    }
    return [...groups].filter(([, group]) => group.length > 1).map(([t, group]) => ({ battle: battle.name, seed: battle.seed, t,
      strikes: group.map(shot => ({ strike: shot.strike, sourceId: shot.sourceId, damage: shot.damage, directDestroyed: shot.directDestroyed })) }));
  });
  // 重击至少同发直接毁两件，或同发命中引起关键失能且该方最终取胜；不拿强车取胜冒充逆转。
  const decisive = battles.flatMap(battle => battle.strikes.filter(shot => ['cannon_giant', 'cannon_heavy'].includes(shot.sourceId) && (
    shot.directDestroyed >= 2 || shot.directDestroyed > 0 && battle.winner === (shot.attackerP ? 'p' : 'e') &&
    Object.values(battle.systems[shot.attackerP ? 'e' : 'p'].lost).includes(shot.t))).map(shot => ({ battle: battle.name, seed: battle.seed, winner: battle.winner, ...shot })));
  const checks = {
    roofSameImpact: !!roof.open.impact && JSON.stringify(roof.open.impact) === JSON.stringify(roof.covered.impact)
      && roof.open.direct > 0 && roof.open.direct === roof.covered.direct && roof.open.beside > 0 && roof.open.beside === roof.covered.beside,
    roofReducesSplash: roof.covered.below > 0 && Math.abs(roof.covered.below * 2 - roof.open.below) < 1e-8,
    roofOriginalUnchanged: JSON.stringify(roof.original) === JSON.stringify(roof.open),
    armorActuallyHit: battles.some(b => b.name === 'armor-on' && b.hits.some(h => !h.p && h.id === 'armor_heavy')),
    drivingCollision: battles.some(b => b.name === 'driving-collision' && b.ram > 0 && b.maxCollisionSpeed > 0 && b.dealt > 0 && b.fire === 0),
    naturalSideDrop: battles.some(b => b.breaks.some(part => part.detached && part.layer === 'side')),
    naturalDriveLoss: battles.some(b => Object.values(b.systems).some(s => s.lost.drive !== undefined)),
    naturalWeaponLoss: battles.some(b => Object.values(b.systems).some(s => s.lost.armed !== undefined)),
    naturalSupplyLoss: battles.some(b => Object.values(b.systems).some(s => s.lost.supply !== undefined)),
    injectedSupplyLoss: injected.filter(r => r.name === 'supply').every(r => r.before.supply > 0 && r.after.supply === 0 && !r.systems.p.final.supply),
    injectedWeaponLoss: injected.filter(r => r.name === 'weapon').every(r => r.before.weapons.length > 0 && r.after.weapons.length === 0 && !r.systems.p.final.armed),
    injectedDriveLoss: injected.filter(r => r.name === 'drive').every(r => r.before.speed > 0 && r.after.speed === 0 && !r.systems.p.final.drive),
    injectedSideDrop: injected.filter(r => r.name === 'side').every(r => r.after.cells.some(c => c.id === 'side_cannon' && c.hp === 0)
      && r.breaks.some(c => c.id === 'side_cannon' && c.layer === 'side' && c.detached)),
    disconnectedAfterBridgeHandled: injected.filter(r => r.name === 'bridge').every(r => r.after.liveIssues.length === 0 && r.after.cells.filter(c => c.r === 5).every(c => c.hp === 0)
      && r.breaks.filter(c => c.r === 5 && c.layer === 'body' && c.detached).length === 2),
    secondSupportPreserved: injected.filter(r => r.name === 'double-support').every(r => r.after.liveIssues.length === 0 && r.before.cells.filter(c => c.r === 5).every(c => r.after.cells.find(a => a.r === c.r && a.c === c.c && a.layer === c.layer)?.hp === c.hp)),
    preexistingFloatingPreserved: injected.filter(r => r.name === 'preexisting-floating').every(r => r.before.cells.filter(c => c.r === 2).length === 1 && r.before.cells.filter(c => c.r === 2).every(c => r.after.cells.find(a => a.r === c.r && a.c === c.c)?.hp === c.hp)),
    realFollowThrough: chains.some(shot => shot.chain[0]?.source === 'projectile' && shot.chain.some(hit => hit.source === 'through')),
    armorStopsFollowThrough: stopped.length > 0 && stopped.every(shot => shot.chain.findIndex(hit => ['stop', 'bounce'].includes(hit.armor)) === shot.chain.length - 1),
    intactTargetStopsFollowThrough: intact.length > 0 && intact.every(shot => !shot.chain.some(hit => hit.source === 'through')),
    meaningfulHeavyStrike: decisive.length > 0,
    distinctStrikesWithinOneFrame: sameFrame.length > 0 && sameFrame.every(frame => new Set(frame.strikes.map(shot => shot.strike)).size === frame.strikes.length),
  };
  return { schema: 2, seeds: SEEDS, rules: SA.RULES_VERSION, build: SA.BUILD_SYS,
    evidence: { battles: '固定构筑/种子的真实规则模拟，逐局无回调完整结算一致；固定强弱对局不是实际战役推进或真人逆转证据', injected: '公开 debug.damage 的明确受毁注入；不计入武器与碰撞覆盖', bridge: '单/双支点均预先合法连通；原本悬空单列为旧车边界，不能混入正常出战验收', strikes: '同发以正 strike 编号为准；无编号的爆炸/脱落不强归因，示例不声称真人体验或胜负翻转' },
    examples: { heavyStrike: decisive[0] || null, sameFrame: sameFrame[0] || null,
      followThrough: chains.find(shot => shot.chain.some(hit => hit.source === 'through')) || null, armorStop: stopped[0] || null },
    fixtures, battles, injected, roof, thin, checks, gaps: Object.entries(checks).filter(([, value]) => !value).map(([key]) => key) };
}
if (require.main === module) {
  const args = process.argv.slice(2); assert(args.length === 0 || args.length === 2 && args[0] === '--out', '用法：node module-function-check.js [--out 结果.json]');
  const result = run(); if (args[1]) fs.writeFileSync(args[1], JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ battles: result.battles.length, injected: result.injected.length, checks: result.checks, gaps: result.gaps }));
  if (result.gaps.length) process.exitCode = 1;
}
module.exports = { vehicle, structuralVehicle, collector, shotGroups, duel, snapshot, inject, run };
