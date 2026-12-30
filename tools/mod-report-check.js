// 面向作者的命令行回归。每次重新挂载目录，比较原整局模拟和带报告的正式逐步预演。
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const examples = path.resolve(__dirname, '../modding/examples');
const tool = path.join(__dirname, 'mod-play.js');

// 保留原始字节，避免输出中的换行、编码或额外诊断被字符串转换掩盖。
function invoke(...args) {
  const result = spawnSync(process.execPath, [tool, ...args]);
  if (result.error) throw result.error;
  return result;
}

// 除了末尾追加的 report，成功输出的字段、顺序和换行必须原样保留。
function compare(pack, stage, blueprint) {
  const args = [path.join(examples, pack), stage, blueprint];
  const old = invoke(...args);
  const detailed = invoke(...args, '--report');
  for (const row of [old, detailed]) {
    assert.equal(row.status, 0, row.stderr.toString());
    assert.equal(row.stderr.length, 0);
  }
  const { report, ...base } = JSON.parse(detailed.stdout);
  assert.deepEqual(Object.keys(base), ['ok', 'mod', 'stageId', 'playerId', 'seed', 'winner', 'seconds', 'shots', 'spawned']);
  assert.deepEqual(old.stdout, Buffer.from(JSON.stringify(base) + '\n'));
  assert.deepEqual(detailed.stdout, Buffer.from(JSON.stringify({ ...base, report }) + '\n'));
  assert.equal(base.ok, true);
  assert.equal(base.mod, pack);
  assert.equal(base.stageId, stage);
  assert.equal(base.playerId, blueprint);
  assert.equal(base.seed, 48);
  assert(report.peakShots > 0 && Number.isInteger(report.reactive) && report.reactive >= 0);
  for (const side of ['player', 'enemy']) {
    const launches = Object.values(report.weapons[side]).reduce((sum, gun) => sum + gun.launched, 0);
    assert(launches <= base.shots[side]);
    assert(Number.isInteger(report.hits[side]) && report.hits[side] >= 0);
  }
  return { ...base, ...report };
}

// 同一把机枪模板，玩家装的是原型，对手装的是派生件。两边不能按模板名混算。
const duel = compare('brassworks', 'duel', 'scout');
assert.equal(duel.gauntlet, null);
assert.equal(duel.weapons.player.mg_s.launched, duel.shots.player);
assert.equal(duel.weapons.enemy.brass_mg.launched, duel.shots.enemy);
assert(duel.hits.player > 0 && duel.hits.enemy > 0);
assert.equal(duel.reactive, 0);

// 分裂弹计实际出膛，不增加扳机账。提前战败时，不能把未抵达的阶段或压轴入场记成零秒。
const shell = compare('ironworks', 'duel', 'anvil');
assert(shell.weapons.player.comet.fragments > 0 && shell.weapons.player.comet.impacts > 0);
const early = compare('brassworks', 'advance', 'scout').gauntlet;
assert.equal(early.phases[2], null);
assert.equal(early.actStarts[2], null);
assert.equal(early.bossAt, null);

// 正反两局交换子母炮所在阵营。每发分裂为七颗子弹，整车的三次反应甲充能均应耗尽。
function checkRiveter(battle, owner, rival) {
  assert.equal(battle.gauntlet, null);
  assert.equal(battle.reactive, 3);
  assert.deepEqual(Object.keys(battle.weapons[owner]), ['riveter']);
  assert.deepEqual(Object.keys(battle.weapons[rival]), ['repeater']);
  const { riveter } = battle.weapons[owner];
  const { repeater } = battle.weapons[rival];
  assert.equal(riveter.launched, battle.shots[owner]);
  assert(riveter.fragments > 0 && riveter.fragments <= riveter.launched * 7);
  assert.equal(riveter.fragments % 7, 0);
  assert(riveter.impacts > riveter.launched);
  assert.equal(repeater.launched, battle.shots[rival]);
  assert.equal(repeater.fragments, 0);
  assert(repeater.impacts > 0);
}
checkRiveter(compare('rivetstorm', 'duel', 'bastion'), 'player', 'enemy');
checkRiveter(compare('rivetstorm', 'forge', 'breaker'), 'enemy', 'player');

// 地形弹着也算有效弹着。战报只能核对发射和弹着，不能据此换算地形或温度变化。
const rift = compare('aurora', 'rift', 'drift');
assert.equal(rift.gauntlet, null);
assert.equal(rift.reactive, 0);
assert(rift.weapons.player.flux.launched > 0 && rift.weapons.player.flux.impacts > rift.hits.player);
assert(rift.weapons.enemy.kiln.launched > 0 && rift.weapons.enemy.kiln.impacts > rift.hits.enemy);

// 兵潮由进度切换，幕次另有时钟。按兵种结算时把步末无法辨认的生成数保留为差额。
const full = compare('swarm', 'flight', 'wasp');
const { phases, actStarts, bossAt, seenByKind, unseen, killsByKind } = full.gauntlet;
assert.equal(phases.length, 3);
assert.equal(actStarts.length, 3);
assert.equal(actStarts[0], 0);
for (const times of [actStarts, phases.map(row => row?.start)]) {
  assert(times.every(t => Number.isFinite(t) && t < full.seconds));
  assert(times[0] < times[1] && times[1] < times[2]);
}
assert(phases[0].start > 0 && phases[1].start < actStarts[1]);
assert(Number.isFinite(bossAt) && bossAt >= actStarts[2] && bossAt < full.seconds);
assert(phases.every(row => row.peakMobs > 0 && row.peakShots > 0));
assert.equal(Math.max(...phases.map(row => row.peakShots)), full.peakShots);
assert(phases.some(row => row.peakMobShots > 0));
assert(seenByKind.gyro_drone && seenByKind.paratroop_pod && seenByKind.crawler);
assert(unseen >= 0 && Object.values(seenByKind).reduce((sum, n) => sum + n, unseen) === full.spawned);
assert(killsByKind.gyro_drone > 0 && full.weapons.player.sting.fragments > 0);
assert.equal(full.weapons.player.sting.fragments % 3, 0);
assert(full.weapons.player.spinner.launched > 0 && full.weapons.player.spur.launched > 0);
assert(full.weapons.enemy.crown.launched > 0 && full.weapons.enemy.jaw.launched > 0);

// 失败只在标准错误输出原诊断，新增开关不吞掉未知关卡、未知图纸或参数错误。
const directory = path.join(examples, 'brassworks');
for (const args of [
  [directory, 'missing', 'scout'], [directory, 'duel', 'missing'],
  [path.join(examples, 'missing'), 'duel', 'scout'], [directory, 'duel'],
]) {
  const old = invoke(...args);
  const detailed = invoke('--report', ...args);
  assert.equal(old.status, args.length === 3 ? 1 : 2);
  assert.equal(detailed.status, old.status);
  assert.equal(old.stdout.length, 0);
  assert.equal(detailed.stdout.length, 0);
  assert(old.stderr.length > 0);
  assert.deepEqual(detailed.stderr, old.stderr);
}
assert.equal(invoke('--report', directory, 'duel', 'scout', '--report').status, 2);
console.log('离线演练战报、兵潮与幕次、压轴入场、实际出膛和诊断兼容检查通过。');
