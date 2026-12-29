// 大理石、涉水、冰桥和战壕的实车回归。运行 node tools/terrain-water-check.js。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');
const env = lab(), { SA, start, rig, debug, g } = env;

// 车辆从同一处水深起步，比较相同驱动力行程中的浸水损失。四足必须能直接抬腿穿越两处障碍。
for (const heavy of [false, true]) {
  const distance = [];
  for (const quad of [false, true]) {
    const b = start('ford', vehicle(env, quad, heavy), rig(false)), s = b.p;
    const x = b.ter.x0 + 18.9 * g;
    debug.place('p', x);
    b.replayDriver = a => { if (a === s) s.dir = 1; };
    debug.step(1.5);
    assert.ok(s.wet > 20 && s.pivX > x && !s.dead);
    distance.push(s.pivX - x);
    for (const kind of ['hedgehog', 'scrap', 'wire']) for (const dir of [1, -1]) {
      const v = vehicle(env, quad, heavy), spare = rig(false);
      const b = start('salient', dir > 0 ? v : spare, dir > 0 ? spare : v);
      const side = dir > 0 ? 'p' : 'e', s = b[side];
      const z = b.ter.works.zones.find(z => z.kind === kind);
      debug.place(side, z.x);
      b.replayDriver = a => { if (a === s) s.dir = dir; };
      debug.step(0.25);
      assert.equal(!!s.snag, !quad);
      assert.equal(z.piece.hp === z.piece.max, quad);
      b.replayDriver = a => { if (a === s) s.dir = -dir; };
      // 重履带陷在弹坑正中，退出需爬过湿坡。检查整段倒车，防止靠瞬移、磨断障碍或阵亡误通过。
      const free = () => !s.snag && (dir > 0 ? s.pivX < z.x0 : s.pivX > z.x1);
      for (let i = 0; i < 9 * 60 && !free(); i++) {
        const before = s.pivX;
        debug.step(1 / 60);
        assert.ok(Math.abs(s.pivX - before) < 5);
      }
      assert.ok(free() && z.piece.hp > 0 && !s.dead, [kind, quad, heavy, dir, s.pivX]);
    }
    // 两岸都能停，继续向缺口开才会沉没。实际水底在水线以下，镜头须保留炮口上方净空。
    for (const dir of [1, -1]) {
      const v = vehicle(env, quad, heavy), spare = rig(false);
      const b = start('cutwater', dir > 0 ? v : spare, dir > 0 ? spare : v);
      const s = dir > 0 ? b.p : b.e;
      debug.place('p', 390); debug.place('e', 890);
      b.replayDriver = a => { a.dir = 0; };
      debug.step(0.8);
      assert.ok(!s.dead && !s.wet && b.cam.y < b.ter.at(s.pivX) - 165);
      b.replayDriver = a => { if (a === s) a.dir = dir; };
      debug.step(6);
      assert.ok(s.submerged && s.dead && s.wet > g * 1.6, [quad, heavy, dir, s.reason, s.pivX]);
    }
  }
  assert.ok(distance[1] > distance[0] * 1.45, distance);
}
// 双渠共用潮线。原地等到洪峰会沉，听到泄压后从两槽向近岸驶出应能保住轻、重底盘。
for (const quad of [false, true]) for (const heavy of [false, true]) for (const u of [18, 38.2]) {
  for (const flee of [false, true]) {
    const b = start('pumphouse', vehicle(env, quad, heavy), rig(false)), w = b.ter.works.water;
    const x = b.ter.x0 + u * g, p = w.pools[0], events = [];
    debug.place('p', x);
    b.onEvent = (type, e) => { if (type === 'terrain' && e.kind === 'water') events.push(e.action); };
    b.replayDriver = s => { s.dir = 0; if (flee && s === b.p) w.steer(s); };
    debug.step(5);
    assert.ok(!p.warn && !b.p.dead && (u === 18 ? !b.p.wet : b.p.wet > 0));
    debug.step(2);
    assert.ok(p.warn && !p.rising && !b.p.dead);
    debug.step(9);
    assert.deepEqual(events, ['whistle', 'fall']);
    assert.equal(!!b.p.submerged, !flee, [u, quad, heavy, flee, b.p.pivX]);
    if (flee) {
      assert.ok(!b.p.dead && Math.abs(b.p.pivX - x) > 52 && w.depth(x) > 1.65 * g);
      assert.equal(w.depth(b.ter.x0 + 28 * g), 0);
      debug.step(8);
      assert.ok(!p.flood && !p.rising && w.depth(x) < 0.3 * g);
    }
  }
}
// 鸣笛后立刻手动撤离。两槽各向外岸和中台跑一遍，重履带可能要等到退潮才能完全离水。
// 只在到达平顶后结束试验，保留实车在斜坡上的涉水阻力和整段洪峰。
for (const [u, index] of [[18, 0], [18, 4], [38.2, 4], [38.2, 8]]) {
  for (const quad of [false, true]) for (const heavy of [false, true]) for (const side of ['p', 'e']) {
    const v = vehicle(env, quad, heavy), spare = rig(false);
    const b = start('pumphouse', side === 'p' ? v : spare, side === 'e' ? v : spare);
    const s = b[side], x = b.ter.x0 + u * g, w = b.ter.works.water, pool = w.pools[0];
    const l = b.ter.points[index], r = b.ter.points[index + 1], dir = Math.sign(l.x - x);
    assert.equal(l.y, r.y);
    debug.place(side === 'p' ? 'e' : 'p', side === 'p' ? b.bounds.right - 84 : b.bounds.left + 84);
    debug.place(side, x);
    debug.step(6 + 1 / 60);
    assert(pool.warn && l.y < pool.flood);
    b.replayDriver = a => { if (a === s) a.dir = dir; };
    const clear = () => s.pivX > l.x && s.pivX < r.x && !s.wet && s.support?.stable;
    while (b.t < 30 && !s.dead && !b.done && !clear()) debug.step(1 / 60);
    assert(clear() && !s.dead && !s.tip, ['双渠撤离', u, index, quad, heavy, side, s.pivX]);
  }
}
// 广场全程没有暗坡。前车撞灯后重新开局，应恢复完整赛道，不得复用上一局的灯柱和弹痕。
{
  const b = start('parade', rig(false), rig(false)), lamp = b.ter.solids[0];
  debug.place('p', lamp.x0 - 117);
  b.replayDriver = s => { if (s === b.p) s.dir = 1; };
  debug.step(2.8);
  assert.ok(!b.ter.solids.includes(lamp) && b.p.pivX > lamp.x0);
  assert.ok(start('parade', rig(false), rig(false)).ter.solids[0].hp > 0);
  const ice = SA.Terrain.create('floe', 640, 648);
  assert.equal(ice.materialAt(640), 'ice');
  assert.equal(ice.materialAt(ice.x0), 'snow');
}
console.log('涉水阻力、断桥沉没、双渠两侧涨退潮及撤离、拒马与废钢退车、广场复原及冰岸通过。');
