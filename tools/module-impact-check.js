/* 正式事件逐模块矩阵：只读 onEvent，不包装战斗函数，不读取 debug 状态。
 * 运行：node tools/module-impact-check.js --out 结果.json
 * 固定车辆、种子与原对手条件。离线模拟不能替代固定一倍速实机和试听。
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { loadGame } = require('./game-runtime');
/** 根据规则字段枚举攻击件；数值 kick 是炮后坐，只有对象 kick 才是腿部攻击。 */
function attackModules(SA) {
  return Object.entries(SA.MODULES).filter(([, m]) => m.dmg > 0 || m.dmgPerSec > 0 || m.ram > 0 || m.punch > 0 || m.kick?.ram > 0).map(([id]) => id);
}

/** 手工固定两种试验底座；每车仅带待测攻击件，不能用别的炮冒充其效果。 */
function attacker(SA, id) {
  const v = SA.V.create('模块机制检查'), m = SA.MODULES[id], mt = Math.max(3, SA.minMt(id));
  const add = (r, c, part, layer = 'body') => { v[layer][r][c] = SA.newCell(part, mt); };
  if (id === 'biped' || m.knight) {
    add(8, 6, 'biped'); add(6, 6, 'boiler_s'); add(6, 7, 'tank_tall'); add(5, 6, 'mech_helm');
    if (m.knight) add(6, 6, id, 'side');
  } else {
    for (const c of [2, 4, 6, 8, 10]) add(10, c, 'track');
    add(8, 2, 'boiler'); add(8, 4, 'boiler'); add(8, 6, 'water'); add(7, 2, 'helmet');
    const f = SA.fp(id);
    if (m.layer === 'side') { add(8, 8, 'armor_heavy'); add(8, 8, id, 'side'); }
    else if (m.layer === 'ram') add(10, 12, id);
    else add(10 - f.h, 8, id);
  }
  const s = SA.V.stats(v, { deferHeat: true });
  return { v, valid: s.canDeploy, problems: s.problems, issues: s.issues, cells: SA.StageCars.cellsOf(v) };
}

/** 四种固定靶车直接读取正式车辆与原场地、战术、整车倍率；不调弱对手。 */
function targets(SA) {
  const all = [];
  for (let ci = 0; ci < SA.CAMPAIGN.length; ci++) for (let si = 0; si < SA.CAMPAIGN[ci].stages.length; si++) all.push({ ci, si, st: SA.Camp.stage(ci, si) });
  return [{ key: 'light', label: '轻型原型车', v: SA.S.starterVehicle(), terrain: 'flat', style: 'wander' },
    ...[[4, 'armored', '带甲常规车'], [15, 'dense', '密集车'], [34, 'heavy', '高阶重型车']].map(([number, key, label]) => {
      const { ci, si, st } = all[number - 1];
      return { key, label, stage: `${ci},${si}`, v: st.vehicle, terrain: st.terrain || 'flat', bounds: st.chapter.bounds, aim: st.aim, style: st.style, tactic: st.challenge.tactic, boss: st.boss, statMultipliers: st.statMultipliers };
    })];
}

/** 仅汇总正式通知；同 t 可能包含多发弹丸、碰撞和爆炸，绝不称为“同一发”。
 * 自身效果只认可 sourceId 与 attackerP；整车伤害不能代替待测件的独立归因。
 * 功能失去只读 systems 的结构能力，装填、停火、暂时闲置不会被脚本判成失能。
 */
function traceBattle(SA, opts, id) {
  const times = { firstAttack: null, firstOwnHit: null, firstDamage: null, firstBroken: null, firstDetached: null, firstSignificantDamage: null };
  const systems = { p: { initial: null, lost: {}, final: null }, e: { initial: null, lost: {}, final: null } };
  const moments = new Map(), strikes = new Map(), brokenKeys = new Set();
  const enemyCopy = SA.V.battleCopy(opts.e, SA.StageCars.statMultipliers(opts.eStatMultipliers).hp, true);
  const significantHp = SA.V.stats(enemyCopy, { deferHeat: true }).maxHp * 0.1;
  let ownDamage = 0, ownHits = 0, dealt = 0, directDestroyed = 0, detached = 0;
  const empty = () => ({ damage: 0, ownDamage: 0, damaged: new Set(), direct: new Set(), detached: new Set(), strikes: new Set() });
  const keyOf = data => `${data.layer}:${data.r}:${data.c}:${data.id}`;
  const result = SA.Battle.simulate({ ...opts, onEvent(type, data, t) {
    if (!['systems', 'fire', 'hit', 'break'].includes(type)) return;
    assert(Number.isFinite(t), '通知时间不是有限数值');
    const side = data.p ? 'p' : 'e';
    if (type === 'systems') {
      const s = systems[side], flags = { armed: data.armed, drive: data.drive, supply: data.supply };
      assert(Object.values(flags).every(flag => typeof flag === 'boolean'), 'systems 功能字段须为布尔值');
      if (!s.initial) { assert.equal(t, 0, '缺少开局 systems 通知'); s.initial = flags; }
      for (const key of ['armed', 'drive', 'supply']) if (s.initial[key] && !flags[key] && s.lost[key] === undefined) s.lost[key] = t;
      s.final = flags; return;
    }
    if (type === 'fire') {
      if (data.p && data.id === id && times.firstAttack === null) times.firstAttack = t;
      return;
    }
    if (type === 'hit') {
      assert(Number.isFinite(data.damage) && data.damage >= 0, '通知实扣非法');
      if (!data.damage) return;
    }
    if (!moments.has(t)) moments.set(t, { t, p: empty(), e: empty() });
    const moment = moments.get(t)[side], key = keyOf(data);
    if (type === 'hit') {
      moment.damage += data.damage; moment.damaged.add(key);
      if (data.strike > 0) {
        assert(Number.isInteger(data.strike), '单发编号须为正整数'); moment.strikes.add(data.strike);
        if (!data.p && data.attackerP === true && data.sourceId === id) {
          if (!strikes.has(data.strike)) strikes.set(data.strike, { strike: data.strike, t, last: t, sourceId: id, damage: 0, damaged: new Set(), destroyed: new Set(), detached: new Set(), sources: new Set() });
          const shot = strikes.get(data.strike);
          assert(t >= shot.last, '同发命中时间倒流');
          if (t > shot.last) assert(['through', 'splash'].includes(data.source), '跨步命中须为贯穿或终点爆风');
          shot.last = t;
          shot.damage += data.damage; shot.damaged.add(key); shot.sources.add(data.source);
          if (data.broken) shot.destroyed.add(key);
        }
      }
      if (!data.p && data.attackerP === true) {
        dealt += data.damage;
        if (times.firstDamage === null) times.firstDamage = t;
        if (dealt >= significantHp && times.firstSignificantDamage === null) times.firstSignificantDamage = t;
        if (data.sourceId === id) {
          ownHits++; ownDamage += data.damage; moment.ownDamage += data.damage;
          if (times.firstOwnHit === null) times.firstOwnHit = t;
          // 近战没有发射弹丸；首次带真实来源的实扣同时证明已经实施攻击。
          if (times.firstAttack === null) times.firstAttack = t;
        }
      }
    } else {
      const brokenKey = `${side}:${key}`;
      assert(!brokenKeys.has(brokenKey), `重复损毁通知：${brokenKey}`); brokenKeys.add(brokenKey);
      (data.detached ? moment.detached : moment.direct).add(key);
      if (!data.p) {
        if (data.detached) {
          detached++;
          if (times.firstDetached === null) times.firstDetached = t;
          const shot = strikes.get(data.strike);
          if (shot) { assert.equal(shot.last, t); shot.detached.add(key); }
        } else {
          directDestroyed++;
          if (times.firstBroken === null) times.firstBroken = t;
        }
      }
    }
  } });
  assert(systems.p.initial && systems.e.initial, '缺少正式 systems 通知；此脚本不兼容旧版');
  const control = SA.Battle.simulate(opts);
  assert.equal(JSON.stringify(result), JSON.stringify(control), `${id} 事件观察改变完整结算`);
  assert([result.t, result.pDealt, result.eDealt].every(Number.isFinite), `${id} 战斗统计不是有限数值`);
  // 重复 break 会污染脱落数，直接拒绝；同一部件多次 hit 则按坐标去重计受损件数。
  const rows = [...moments.values()].map(moment => {
    const row = { t: moment.t };
    for (const side of ['p', 'e']) {
      const s = moment[side];
      row[side] = { damage: s.damage, ownDamage: s.ownDamage, damagedParts: s.damaged.size, directDestroyed: s.direct.size, detached: s.detached.size, distinctStrikes: s.strikes.size,
        damaged: [...s.damaged], destroyed: [...s.direct], dropped: [...s.detached] };
    }
    return row;
  });
  // 只保留两种峰值与最后损伤时刻，避免为逐帧日志引入大量长期维护负担。
  const peakAffected = rows.reduce((best, row) => !best || row.e.damagedParts > best.e.damagedParts || (row.e.damagedParts === best.e.damagedParts && row.e.damage > best.e.damage) ? row : best, null);
  const peakDamage = rows.reduce((best, row) => !best || row.e.damage > best.e.damage ? row : best, null);
  // strike 只合并机制明确标记的同发主命中、穿透与溅射；无编号的爆炸/近战不强归因。
  // 直毁仅采用对应 hit.broken，脱落只收同编号的独立通知，未命中而失去支撑的格子不能算实扣。
  const shots = [...strikes.values()].map(shot => ({ ...shot, damagedParts: shot.damaged.size, directDestroyed: shot.destroyed.size,
    damaged: [...shot.damaged], destroyed: [...shot.destroyed], detached: [...shot.detached], sources: [...shot.sources] }));
  const peakSingleStrike = shots.reduce((best, shot) => !best || shot.directDestroyed > best.directDestroyed || (shot.directDestroyed === best.directDestroyed && shot.damage > best.damage) ? shot : best, null);
  if (peakSingleStrike) assert(peakSingleStrike.directDestroyed <= peakSingleStrike.damagedParts);
  for (const shot of shots) {
    const receipts = [...moments.values()].filter(row => row.e.strikes.has(shot.strike));
    assert(shot.destroyed.every(k => receipts.some(row => row.e.direct.has(k))), '单发直毁与真实直毁通知不符');
    assert(shot.detached.every(k => receipts.some(row => row.e.detached.has(k) && !row.e.direct.has(k))), '脱落被重复归为直毁');
  }
  const multi = rows.find(row => row.e.distinctStrikes > 1);
  return { result, observation: { ...times, ownDamage, ownHits, directDestroyed, detached, systems, peakAffected, peakDamage, peakSingleStrike,
    distinctProjectileStrikes: shots.length, multiStrikeMoments: rows.filter(row => row.e.distinctStrikes > 1).length,
    multiStrikeSample: multi ? { ...multi, ownShots: shots.filter(shot => moments.get(multi.t).e.strikes.has(shot.strike)) } : null,
    ending: { winner: result.winner, t: result.t, reason: result.reason, lastImpact: rows.at(-1) || null } } };
}

/** 当前攻击集合与四个固定靶逐项验证；新增攻击字段会自动出现在待测列表中。 */
function run({ seed = 20261215, ids = null } = {}) {
  assert(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, '种子须为 0～4294967295 的整数');
  const { SA } = loadGame(); SA.S.load(); SA.go = () => {};
  const modules = attackModules(SA), selected = ids || modules, rows = [], fixtures = [], enemies = targets(SA);
  for (const id of selected) {
    assert(modules.includes(id), `不是攻击模块：${id}`);
    const fixture = attacker(SA, id); fixtures.push({ id, ...fixture, v: undefined });
    assert(fixture.valid, `${id} 试验车不能正式出战：${JSON.stringify(fixture.problems)}`);
    for (const enemy of enemies) {
      const opts = { p: fixture.v, e: enemy.v, seed, dt: 1 / 30,
        pStyle: SA.MODULES[id].ram || SA.MODULES[id].punch || id === 'biped' || ['flamer', 'steamjet'].includes(id) ? 'rush' : 'sniper',
        eAim: enemy.aim, eStyle: enemy.style, eTactic: enemy.tactic, eBoss: enemy.boss, terrain: enemy.terrain, bounds: enemy.bounds, eStatMultipliers: enemy.statMultipliers };
      const { result: r, observation } = traceBattle(SA, opts, id);
      rows.push({ id, target: enemy.key, seed, style: opts.pStyle, covered: observation.ownDamage > 0,
        winner: r.winner, seconds: r.t, damage: r.pDealt, received: r.eDealt, effects: r.effectStats?.p?.[id] || {}, observation });
    }
  }
  // 正式第15场同级互打的固定样本会同帧命中两发小臼炮，专门防止统计退回“按帧当单发”。
  let sameFrameControl = null;
  if (!ids) {
    const dense = enemies.find(enemy => enemy.key === 'dense');
    // 该阳性对照的种子独立于模块矩阵，防止指定另一组抽样种子后不再命中同一帧。
    const controlSeed = 20261216;
    const opts = { p: dense.v, e: dense.v, seed: controlSeed, dt: 1 / 30, pStyle: dense.style, eStyle: dense.style, pAim: dense.aim, eAim: dense.aim,
      pTactic: dense.tactic, eTactic: dense.tactic, pBoss: dense.boss, eBoss: dense.boss,
      pStatMultipliers: dense.statMultipliers, eStatMultipliers: dense.statMultipliers, terrain: dense.terrain, bounds: dense.bounds };
    const { observation } = traceBattle(SA, opts, 'mortar_s');
    assert(observation.multiStrikeMoments > 0, '固定同级样本未覆盖同帧多发，不能证明单发统计隔离');
    sameFrameControl = { scenarioKind: '固定同级统计夹具，非战役进程或真人逆转', seed: controlSeed, observation };
  }
  return { schema: 4, seed, rules: SA.RULES_VERSION, build: SA.BUILD_SYS,
    evidence: '固定构筑与固定种子的规则对战，逐局完整结算与无回调一致；不是实际战役推进或真人逆转证据，不能代替一倍速实机和试听',
    definitions: { significantDamage: '攻击方累计实扣达到目标初始总耐久的10%，仅作工程阈值', moments: '按同一游戏内 t 聚合，可能包含多发与多种来源，不代表同一发', momentDamage: '同刻受击方所有实扣，含自身反震；ownDamage 仅为待测件独立归因的伤害', destruction: '直接损毁与宿主脱落依正式 break 通知区分，爆炸波及仍属于直接损毁', ending: '结算前最后损伤通知可能包含残余弹丸，不直接等同决定性一击' },
    singleStrikeDefinition: '仅正 strike 的主命中/穿透/溅射按编号聚合；同 t 的不同编号不合并。无编号爆炸和近战、无编号的脱落不计入单发峰值',
    modules, fixtures, targets: enemies.map(e => ({ ...e, cells: SA.StageCars.cellsOf(e.v), v: undefined })), rows, sameFrameControl,
    coverage: selected.map(id => ({ id, covered: rows.some(row => row.id === id && row.covered), targets: rows.filter(row => row.id === id && row.covered).map(row => row.target) })) };
}

if (require.main === module) {
  const args = process.argv.slice(2), options = {}; let out;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') out = args[++i];
    else if (args[i] === '--seed') options.seed = Number(args[++i]);
    else if (args[i] === '--ids') options.ids = args[++i].split(',');
    else throw new Error(`未知参数：${args[i]}`);
  }
  const result = run(options), uncovered = result.coverage.filter(row => !row.covered).map(row => row.id);
  if (out) fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ modules: result.modules.length, games: result.rows.length, covered: result.coverage.length - uncovered.length, uncovered, out }));
  if (uncovered.length) process.exitCode = 1;
}
module.exports = { attackModules, attacker, targets, traceBattle, run };
