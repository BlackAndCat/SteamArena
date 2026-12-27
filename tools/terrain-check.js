// 地形试驾实弹回放。使用独立 VM 与游戏的固定步长，不读取浏览器存档。
// 运行 node tools/terrain-check.js。浏览器 /?feel=1&terrain=quarry 进履带对局，2 换四足。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');

function lab() {
  const { SA } = loadGame();
  SA.S.reset();
  SA.go = () => {};
  const debug = SA.Battle.debug, g = SA.K.CELL * 2;
  const rig = quad => SA.CampUI.terrainTrial('quarry', quad).trial.vehicle;
  // 不启动真人界面。脚本只接管驾驶与扳机，炮口转速、散布、热量与弹丸都走游戏的模拟步。
  function start(terrain, p, e, seed = 48) {
    const b = debug.startSeeded({ mode: 'friendly', terrain, sandboxVehicle: p, enemyVehicle: e }, seed);
    b.p.isAI = true;
    b.replayDriver = () => {};
    return b;
  }
  function part(side, id) {
    let a;
    SA.V.each(debug.B[side].v, (cell, r, c, layer) => {
      if (cell.id === id) a = { r, c, layer, xy: debug.cellCenter(side, r, c, layer) };
    });
    assert(a, id);
    return a;
  }
  return { SA, debug, g, rig, start, part };
}

// 第一轮固定机枪、炮和高抛火炮的位置。车架前移半个车身，目标驾驶舱仍处在原世界位置。
function ridge({ SA, debug, g, rig, start, part }) {
  const shooter = rig(false);
  const target = SA.V.fromCells('', [[8, 6, 'boiler'], [8, 8, 'cockpit'], [7, 9, 'mg_s'],
    [10, 6, 'track'], [10, 8, 'track']].map(p => [0, ...p, 2]));
  for (const v of [shooter, target, rig(true)]) assert(SA.V.stats(v).canDeploy, SA.V.stats(v).problems.join('、'));
  // 宽场对照沿用原平地采样。两组试驾从同一点出发，保留同样的倒车转角余地。
  const field = id => {
    const b = debug.startSeeded(SA.CampUI.terrainTrial(id, false), 48);
    assert.equal(b.trial.pace, 1);
    debug.place('p', b.p.pivX);
    return [b.p.pivX, b.e.pivX, b.bounds.left, b.bounds.right, b.cam.x, b.cam.z];
  };
  assert.deepEqual(field('flat'), field('quarry'));
  const original = start('original', shooter, target);
  assert.equal(original.ter.len, 48 * g);
  const profile = original.ter.points.map(p => [(p.x - original.ter.x0) / g, (648 - p.y) / g]);
  assert.equal(JSON.stringify(profile), JSON.stringify([[0,0],[6,0],[12,1.5],[16,1.5],[22,0],[22.75,0],
    [23.5,-0.25],[24.5,-0.25],[25.25,0],[26,0],[32,1.5],[36,1.5],[42,0],[48,0]]));
  const records = [];
  for (const side of ['p', 'e']) {
    const left = side === 'p', other = left ? 'e' : 'p';
    const x = px => left ? px : 1280 - px;
    for (const [weapon, shift] of [['mg_s', 0], ['mg_s', g], ['cannon_s', 0], ['mortar', 0]]) {
      const b = start('quarry', left ? shooter : target, left ? target : shooter);
      assert.equal(b.speed, 1);
      assert.equal(b.ter.at(b.p.pivX), 648);
      assert.equal(b.ter.at(b.e.pivX), 648);
      debug.place(side, x(-260 + shift));
      debug.place(other, x(545));
      const aim = part(other, 'cockpit'), gun = b[side].weapons.findIndex(w => w.cell.id === weapon);
      const predicted = debug.trace(side, gun, ...aim.xy);
      const low = weapon === 'mg_s' && !shift;
      if (low) assert.equal(predicted.blocked, 'hill');
      else {
        assert.equal(predicted.hit?.r, aim.r, weapon + ' 未瞄中驾驶舱所在行');
        assert.equal(predicted.hit?.c, aim.c);
      }
      // 机枪朝固定点连打六发，高位和高抛各打一发。实弹保留散布，独立检查真实命中。
      b.replayDriver = s => {
        if (s.side !== side) return;
        s.target = aim;
        s.sel = weapon;
        s.fireHeld = b.t > 0.9 && s.events.fire < (weapon === 'mg_s' ? 6 : 1);
      };
      const hits = [];
      b.onEvent = (type, d) => { if (type === 'impact') hits.push(d); };
      debug.step(4);
      assert(b[side].events.fire > 0 && hits.length, '未发射或没有弹着');
      if (low) {
        assert(hits.every(h => !h.car));
        assert(hits.some(h => Math.abs(h.y - b.ter.at(h.x)) < 0.1 && h.y < 600));
      } else if (shift) assert(hits.some(h => h.id === 'cockpit' && h.damage > 0));
      else assert(hits.some(h => h.car && h.damage > 0));
      records.push([side, weapon, shift, b[side].events.terrainBlock, b[side].events.hit]);
    }
  }
  return records;
}

if (require.main === module) console.log(JSON.stringify({ ridge: ridge(lab()) }));
module.exports = { lab, ridge };
