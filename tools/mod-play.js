// 外部作者的离线演练入口。只读指定目录，用正式战斗规则和独立内存宿主跑完整对局。
'use strict';

const { readSource } = require('./mod-validate');
const { loadGame } = require('./game-runtime');

// 只推进正式预演，不装画笔、回调或主存档。报告只复制数值和公开标识，不能把实车对象带出会话。
function measure(player, variants) {
  if (!player) return null;
  const battle = player.state;
  const route = battle.gauntlet;
  const gauntlet = route ? {
    phases: Array(3).fill(null), actStarts: Array(3).fill(null), bossAt: null,
    seenByKind: {}, unseen: 0, killsByKind: {},
  } : null;
  const weapons = { player: Object.create(null), enemy: Object.create(null) };
  const seen = new WeakSet();
  let peakShots = 0, reactive = 0, counted = 0;

  // 幕次在建场时已确定。兵潮由调度器在固定步内换档，压轴车可能因无处落位而晚于换幕。
  if (route) gauntlet.actStarts[route.act] = battle.t;
  try {
    while (!player.done) {
      player.step();
      if (player.failed) return null;
      // 车辆弹丸队列含延迟发射与分裂弹。杂兵投弹另列，两者皆按步末存量取峰值。
      peakShots = Math.max(peakShots, battle.shots.length);
      if (route) {
        gauntlet.actStarts[route.act] ??= battle.t;
        if (gauntlet.bossAt === null && battle.enemies.some(car => car.boss)) gauntlet.bossAt = battle.t;
        if (route.phase != null) {
          const phase = gauntlet.phases[route.phase] ??= { start: battle.t, peakMobs: 0, peakShots: 0, peakMobShots: 0 };
          phase.peakMobs = Math.max(phase.peakMobs, battle.mobs.length);
          phase.peakShots = Math.max(phase.peakShots, battle.shots.length);
          phase.peakMobShots = Math.max(phase.peakMobShots, battle.mobShots.length);
        }
        // 同一实体只在首次观测时计数。步内生成又移除的个体只记差额，不倒推兵种。
        for (const mob of battle.mobs) {
          if (seen.has(mob)) continue;
          seen.add(mob);
          counted++;
          gauntlet.seenByKind[mob.kind] = (gauntlet.seenByKind[mob.kind] || 0) + 1;
        }
      }
      // 按实物的派生件 ID 区分同模板炮。只数已离膛的母弹和子弹，有效弹着含地形，护甲响应不带弹丸。
      for (const { type, shot } of battle.presentation) {
        if (type === 'reactive') reactive++;
        if (type !== 'launch' && type !== 'impact') continue;
        const side = shot.from.side === 'p' ? weapons.player : weapons.enemy;
        const id = variants.idOf(shot.weaponCell) ?? shot.weaponCell.id;
        const row = side[id] ??= { launched: 0, fragments: 0, impacts: 0 };
        if (type === 'impact') row.impacts++;
        else if (shot.fragment) row.fragments++;
        else row.launched++;
      }
    }
    const result = player.result;
    if (route) {
      gauntlet.unseen = result.mobStats.spawned - counted;
      gauntlet.killsByKind = { ...result.mobStats.byKind };
    }
    // 命中沿用结算账，包含杂兵命中、贯穿等，不从弹着事件猜测伤害。
    const hits = { player: result.events.p.hit, enemy: result.events.e.hit };
    return { result, report: { hits, weapons, reactive, peakShots, gauntlet } };
  } finally {
    player.dispose();
  }
}

function run(directory, stageId, playerId, detailed) {
  const source = readSource(directory);
  const { SA } = loadGame();
  const session = SA.ModRuntime.mount([source]);
  if (!session.ok) return { ok: false, diagnostics: session.diagnostics };

  const [pack] = session.packs;
  const request = { packId: pack.id, stageId, playerId };
  const trace = detailed ? measure(session.preview(request), SA.PartVariants) : null;
  const result = detailed ? trace?.result : session.simulate(request);
  if (!result) {
    if (!session.ok) return { ok: false, diagnostics: session.diagnostics };
    const stageExists = pack.stages.some(row => row.id === stageId);
    const path = stageExists ? '$.blueprints' : '$.stages';
    const expected = stageExists ? '本包玩家图纸标识' : '本包关卡标识';
    const reason = '未找到 ' + (stageExists ? playerId : stageId);
    return { ok: false, diagnostics: [{ mod: pack.id, file: 'mod.json', path, expected, reason }] };
  }
  return {
    ok: true,
    mod: pack.id,
    stageId,
    playerId,
    seed: 48,
    winner: result.winner,
    seconds: result.t,
    shots: { player: result.events.p.fire, enemy: result.events.e.fire },
    spawned: result.mobStats?.spawned || 0,
    ...(trace && { report: trace.report }),
  };
}

const args = process.argv.slice(2);
const flag = args.indexOf('--report');
if (flag !== -1) args.splice(flag, 1);
if (args.length !== 3 || args.includes('--report')) {
  console.error('用法：node tools/mod-play.js <MOD 目录> <关卡标识> <玩家图纸标识>');
  process.exitCode = 2;
} else {
  try {
    const report = run(...args, flag !== -1);
    if (report.ok) console.log(JSON.stringify(report));
    else {
      console.error(JSON.stringify(report.diagnostics, null, 2));
      process.exitCode = 1;
    }
  } catch (error) {
    if (!error.diagnostic) throw error;
    console.error(JSON.stringify([error.diagnostic], null, 2));
    process.exitCode = 1;
  }
}
