// 地形试驾实弹回放。使用独立 VM 与游戏的固定步长，不读取浏览器存档。
// 运行 node tools/terrain-check.js。浏览器 /?feel=1&terrain=quarry 进履带对局，2 换四足。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');

function lab() {
  // 借用正式视图能看到的规则函数，诊断动力和车头距离时不另写一套公式。
  let api;
  const { SA } = loadGame({ battleView(hooks) { api = hooks; } });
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
  // 两车都由双 AI 入口建立，出生侧不带入玩家专精和车体战斗加成。初始化完毕、第一帧开始前
  // 接管驾驶与扳机，观察到指定动作就结束取样，不把此时的胜负或计时当作正式战报。
  function sample(field, dir, v, foe, seed, prepare) {
    let observe;
    SA.Battle.simulate({
      terrain: field, seed, dt: 1 / 60, p: dir > 0 ? v : foe, e: dir > 0 ? foe : v,
      onEvent(type) {
        if (type !== 'systems' || observe) return;
        const b = debug.B;
        assert(!b.p.useUpgrades && !b.e.useUpgrades && b.speed === 1);
        observe = prepare(b, dir > 0 ? b.p : b.e, dir > 0 ? b.e : b.p);
      },
      onStep(b) { if (observe()) b.done = true; },
    });
  }
  return { SA, api, debug, g, rig, start, part, sample };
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
      debug.place(side, x(-257 + shift));
      debug.place(other, x(545));
      const aim = part(other, 'cockpit'), gun = b[side].weapons.findIndex(w => w.cell.id === weapon);
      // 旧瞄点的迫击炮会擦到车顶机枪。保留这条边界，再把四次试射都对准舱内偏下六像素处。
      if (weapon === 'mortar') {
        const graze = debug.trace(side, gun, ...aim.xy).hit;
        assert.equal(graze && b[other].v[graze.layer][graze.r][graze.c].id, 'mg_s');
      }
      aim.xy[1] += 6;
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
        s.err.y = 6;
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

// 重排同一套上装，把小炮挪到锅炉上方，正面留出可被回击的锅炉边缘。
// 车架从原位开半车身，核对双方同一瞄点的判定变化，再让其中一方用实装机枪开火。
function exposure({ SA, debug, part, start, g }) {
  const make = parts => SA.V.fromCells('', [[10, 6, 'track'], [10, 8, 'track'], ...parts].map(p => [0, ...p, 2]));
  const high = make([[8, 7, 'boiler'], [9, 6, 'helmet'], [9, 9, 'mg_s'], [7, 8, 'cannon_s'], [6, 6, 'mortar']]);
  const low = make([[8, 6, 'boiler_s'], [8, 7, 'cockpit'], [9, 9, 'mg_s']]);
  assert(SA.V.stats(high).canDeploy && SA.V.stats(low).canDeploy);
  const results = [];
  for (const dir of [1, -1]) for (const reply of [false, true]) {
    const b = start('quarry', dir > 0 ? high : low, dir > 0 ? low : high);
    const side = dir > 0 ? 'p' : 'e', other = dir > 0 ? 'e' : 'p', car = b[side], from = 640 - dir * 898;
    debug.place(side, from);
    // 留出机枪弹半径的坡顶净空，双方共用同一个固定停车点。
    debug.place(other, 640 - dir * 104);
    const line = (who, to, id, offset) => {
      const i = b[who].weapons.findIndex(w => w.cell.id === 'mg_s'), target = part(to, id);
      const [x, y] = target.xy, hit = debug.trace(who, i, x, y + offset);
      return { ...hit, target, aim: [x, y + offset] };
    };
    const attack = () => line(side, other, 'cockpit', 0);
    const defend = () => line(other, side, 'boiler', -16);
    assert.equal(attack().blocked, 'hill');
    assert.equal(defend().blocked, 'hill');
    b.replayDriver = s => { if (s === car) s.dir = (s.pivX - from) * dir < 28 ? dir : 0; };
    debug.step(2);
    assert(!car.vx && Math.abs((car.pivX - from) * dir - g) < 1);
    for (const ray of [attack(), defend()]) {
      assert.equal(ray.hit?.r, ray.target.r);
      assert.equal(ray.hit?.c, ray.target.c);
    }
    const shooter = b[reply ? other : side], aim = (reply ? defend : attack)().aim;
    const hits = [];
    b.replaySeat = shooter;
    b.replayDriver = s => {
      s.dir = 0;
      if (s !== shooter) return;
      b.aim = aim;
      s.sel = 'mg_s';
      s.fireHeld = b.t > 3.5 && s.events.fire < 24;
    };
    b.onEvent = (type, e) => { if (type === 'impact' && e.car && e.damage > 0) hits.push(e.id); };
    debug.step(12);
    const id = reply ? 'boiler' : 'cockpit';
    assert(hits.includes(id), id + ' 未受伤 ' + hits.join(','));
    results.push([side, id, hits.filter(t => t === id).length]);
  }
  return results;
}

if (require.main === module) console.log(JSON.stringify({ ridge: ridge(lab()), exposure: exposure(lab()) }));
module.exports = { lab, ridge };
