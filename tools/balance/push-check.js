// 复现荣誉赛铁铲公牛连续顶推双中炮威灵顿型。实装取自正常进度的首次开放签位。
// node tools/balance/push-check.js
'use strict';
const assert = require('node:assert/strict');
const { laboratory } = require('./duel');
const lab = laboratory(), { SA, api } = lab, { Battle, S, V } = SA;
assert(S.skipTutorial()); // 按正式海选进度开启煤水消耗，避免用教学期的免费满仓模拟。
const spec = SA.RULES.league.honorExtras.find(x => x.id === 'rig:bull');
const rig = SA.RULES.friendly.rigs.find(x => x.id === 'bull');
const ticket = { mode: 'campaign', contract: S.d.battles, honorExtra: true, stageKey: 'honor:' + spec.id,
  enemyVehicle: V.showpiece({ ...rig, mt: spec.mt }), aim: spec.aim, style: rig.style,
  terrain: 'flat', bounds: SA.CAMPAIGN[1].bounds };
const parts = [[6, 8, 'tank_tall', 1], [6, 9, 'plate', 4], [6, 10, 'cannon', 4], [7, 9, 'plate', 4],
  [8, 4, 'boiler', 1], [8, 6, 'boiler', 1], [8, 8, 'tank_tall', 2], [8, 9, 'plate', 4],
  [8, 10, 'cannon', 4], [9, 9, 'helmet', 4], ...[4, 6, 8, 10].map(c => [10, c, 'track', 3])];
S.d.vehicle = V.fromCells(S.d.vehicle.name, parts.map(cell => [0, ...cell, 0]));
S.d.vehicle.hullId = 'wellington';
delete S.d.vehicle.hullLegacy; // 使用现行承重，不能套用旧蓝图免检的速度。
S.d.upgrades.driver = { dr_core: 5, precision: 3, rapid: 4, armor: 3, steam: 2 };
assert(V.stats(S.d.vehicle).canDeploy);

// 旧实现第 252 帧在接触中把角速度写坏。验证持续推力确实作用在车上，落地后仍有正常飞行和命中。
const step = api.step;
let tick = 0, peak = 0, pressing = 0, landed = 0;
api.step = dt => {
  const b = Battle.debug.B, { p, e } = b;
  const before = p.impactLift || 0;
  step(dt);
  tick++;
  for (const s of [p, e]) assert([s.tip, s.tipV, s.impactLift ?? 0, api.tiltOf(s)].every(Number.isFinite), '姿态异常 ' + tick);
  for (const sh of b.shots) assert([sh.x, sh.y, sh.vx, sh.vy].every(Number.isFinite), '弹道异常 ' + tick);
  peak = Math.max(peak, b.shots.length);
  if (b.contact && p.tip > 0.18 && p.scoopLift > 0 && p.impactLift > before && p.impactLift - before < 0.01) pressing++;
  if (pressing && !p.tip) landed ||= tick;
};
const { record } = lab.fight(ticket, 113953722, 'direct');
assert(pressing >= 2 && landed > 0, '应发生持续顶推并自行落回地面');
assert(peak > 0 && peak <= 2 && !record.timeout, '双炮射弹不得积压到裁决');
const fired = record.log.filter(x => x[1] === 'fire');
assert(fired.every(x => Number.isFinite(x[6])) && fired.some(x => x[0] > landed));
assert(record.log.some(x => x[1] === 'hit' && x[0] > landed && x[2] === 'e' && x[9] === 'cannon'));

// 更轻的原型车仍会被同一辆铲车掀翻，不能靠冻结姿态或移除推力修复。
api.step = step;
S.d.vehicle = S.starterVehicle();
const light = lab.fight(ticket, 1, 'direct').record;
assert(light.stats.p.tipped && light.why === 'topple' && light.winner === 'e');
console.log('铁铲公牛持续顶推、姿态复原、双炮再命中与轻车倾覆通过', pressing, landed, record.seconds, light.seconds);
