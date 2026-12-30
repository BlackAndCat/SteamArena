// 外部作者的离线演练入口。只读指定目录，用正式战斗规则和独立内存宿主跑完整对局。
'use strict';

const { readSource } = require('./mod-validate');
const { loadGame } = require('./game-runtime');

function run(directory, stageId, playerId) {
  const source = readSource(directory);
  const { SA } = loadGame();
  const session = SA.ModRuntime.mount([source]);
  if (!session.ok) return { ok: false, diagnostics: session.diagnostics };

  const [pack] = session.packs;
  const result = session.simulate({ packId: pack.id, stageId, playerId });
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
  };
}

if (process.argv.length !== 5) {
  console.error('用法：node tools/mod-play.js <MOD 目录> <关卡标识> <玩家图纸标识>');
  process.exitCode = 2;
} else {
  try {
    const report = run(...process.argv.slice(2));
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
