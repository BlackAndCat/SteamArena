/* 序战走真实组车、驾驶、开火、弹道及伤害路径，只替换浏览器入口和存档环境。 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { SA } = loadGame(), debug = SA.Battle.debug;
SA.S.load();
SA.go = () => {};
SA.Battle.start = SA.Battle.startState;
const before = JSON.stringify(SA.S.d);
const queen = JSON.stringify(SA.Camp.stage(5, 5).vehicle);

// 主动抢攻、顶着女王前推、提前退到墙边、瞄准履带、切换副炮以及不操作都要能收尾。
for (const action of ['idle', 'advance', 'reverse', 'heavy', 'tracks', 'mortar']) {
  SA.CampUI.openingDuel();
  const b = debug.B, hits = [], shots = [];
  SA.V.each(b.p.v, cell => assert.equal(cell.mt, cell.id === 'cannon_heavy' ? 5 : 2));
  assert.equal(b.p.sel, 'cannon_heavy');
  assert.equal(b.opts.scene, 'qual');
  b.keys.right = action === 'advance';
  b.keys.left = action === 'reverse';
  b.keys.fire = action !== 'idle';
  if (action === 'mortar') b.p.sel = 'mortar_s';
  b.aimScreen = [886, action === 'tracks' ? 665 : 500];
  b.onEvent = (kind, d, at) => {
    if (kind === 'fire' && !d.p) {
      assert(b.opening.pinned < at);
      assert(Math.abs(b.p.x + SA.SPR.PADX + b.p.minCol * SA.K.CELL - b.bounds.left) < 0.1);
      shots.push(d.id);
    }
    if (kind === 'hit' && !d.attackerP) hits.push({ ...d, at });
  };
  debug.step(45);
  assert(b.done && b.p.dead && !b.e.dead && !b.surrender, action);
  assert.deepEqual(shots, ['cannon_giant']);
  assert.equal(hits[0].source, 'projectile');
  assert.equal(hits[0].id, 'plate');
  assert(hits[0].at > b.opening.fired + 1 && hits[0].broken);
  assert(hits.some(h => h.source === 'splash' && h.id === 'helmet' && h.broken));
  assert.equal(b.p.frontCol, -1, '不应留下仍能作战的车体');
  if (action === 'heavy') assert(b.opening.heavyShots >= 2 && b.p.events.hit > 0);
  assert.equal(JSON.stringify(SA.S.d), before);
}
assert.equal(JSON.stringify(SA.Camp.stage(5, 5).vehicle), queen);

// 正式战役仍使用正常 AI 和战损。极低耐久但能反击的对手不能一秒举旗。
const foe = SA.Camp.stage(0, 0);
const b = SA.Battle.startState({ mode: 'campaign', enemyVehicle: foe.vehicle, terrain: 'flat' });
assert(!b.opening && !b.trial);
SA.V.each(b.e.v, cell => { cell.hp = 1; });
debug.step(3);
assert(!b.surrender && b.e.weapons.length);
debug.step(1.1);
assert.equal(b.surrender, 'asked');
console.log('序战六种操作、推挤到边、顶甲直击、解体、正式战役隔离和投降时机通过。');
