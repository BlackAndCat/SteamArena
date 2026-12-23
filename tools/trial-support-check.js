/* 试驾底盘支撑回归。用第二场原车定点注入损伤，炮击、清架和脱落均走正式逐帧结算。 */
'use strict';
const assert = require('node:assert/strict');
const { SA } = require('./game-runtime').loadGame();
const debug = SA.Battle.debug;
SA.S.load();
SA.go = () => {};
// 本组只验承力路径。关卡的八成耐久会让头盔舱先被锅炉炸毁（36 < 40），
// 因此只在支撑样本里用部件额定耐久，保留原车、殉爆、断带和清架规则。
SA.Battle.start = opts => SA.Battle.startState({ ...opts, statMultipliers: { ...opts.statMultipliers, hp: 1 } });

// 头盔舱坐在后履带上，还能经相邻锅炉连到前履带。锅炉殉爆后只剩下方支点。
for (const mode of ['侧向支撑', '直接打空', '再次清架']) {
  SA.CampUI.feelTrial(2);
  const { p, e, shots } = debug.B, drops = [];
  const cab = e.v.body[9][11], track = e.v.body[10][11];
  debug.B.onEvent = (type, d) => {
    if (type === 'break' && !d.p && d.detached) drops.push(d.id);
  };
  if (mode !== '侧向支撑') debug.damage('e', 8, 12, 'body', 999);
  if (mode === '再次清架') {
    debug.damage('e', 10, 11, 'body', 999);
    assert.equal(track.hp, 0);
    assert.equal(e.occ[10][11].cell, track, '断带后仍有可见的底盘残架');
  }
  assert(cab.hp > 0 && e.occ[9][11].cell === cab && !e.dead);

  // 短距离命中只考察这一段履带。旧残架不吃伤害，需由飞行中的大弹清掉。
  const [x, y] = debug.cellCenter('e', 10, 11), hp = track.hp, taken = e.taken;
  shots.push({ x, y, vx: 1, vy: 0, g: 0, delay: 0, from: p, to: e, side: false,
    weapon: SA.MODULES.cannon_heavy, weaponCell: { id: 'cannon_heavy' }, dmg: 200, big: !hp });
  debug.step(1 / 60);
  assert(!e.occ[10][11] && !e.occ[11][12] && e.occ[10][13], mode);
  const stays = mode === '侧向支撑';
  assert.deepEqual(drops, stays ? [] : ['helmet'], mode);
  assert.equal(!!e.occ[9][11], stays, mode);
  assert.equal(cab.hp > 0, stays, mode);
  assert.equal(e.dead, !stays, mode);
  assert.equal(p.dealt, hp, '脱落不能计入攻击伤害');
  assert.equal(e.taken - taken, hp);
  assert.equal(p.events.destroyed, hp ? 1 : 0);
}
console.log('试驾底盘支撑通过（侧挂、直接打空、断带留架后再次清架）');
