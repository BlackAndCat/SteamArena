// 固定长场全程行驶。真实出生点到对岸止挡，断桥水道只到本岸安全线，另验强行入水。
// 运行 node tools/terrain-crossing-check.js。每种底盘从两侧各开一趟，逐帧检查实际承重点。
'use strict';
const assert = require('node:assert/strict');
const env = require('./terrain-check').lab();
const { vehicle } = require('./terrain-support-check');
const { SA, start, debug, api, g, rig } = env;
// 身长以外沿为准，场长用两处固定止挡的世界距离。独立列出预期，防止两端同时少铺退路。
const lengths = {
  express: 82, channel: 92, escarpment: 104, hoist: 78, railway: 76, karst: 68,
  parade: 75, ford: 76, cutwater: 73, floe: 77, salient: 80, retort: 81, hadrian: 92,
  dover: 80, tower: 76, crystal: 78, clock: 76, balance: 76, pumphouse: 81.2, engine: 84,
  artery: 79, mooring: 78, pithead: 78, spur: 72, basin: 72,
};
assert.deepEqual(Object.keys(lengths).sort(), [...Object.keys(SA.TerrainFields), 'spur', 'basin'].sort());

// 岩核不接受普通车靠油门磨掉。将驾驶员准星从陪测车移向最近的活岩，仍走转炮、射界、
// 装填、后坐、实弹和碎裂。停车过近时先倒车，直到正面直射能打到岩肩。
function breach(s, o, anchor, rocks, dir, heavy) {
  s.fireHeld = false;
  const rock = rocks.filter(p => p.hp > 0 && dir * ((p.x1 + p.x0) / 2 - s.pivX) > 0)
    .sort((a, b) => dir * (a.x0 - b.x0))[0];
  if (!rock) return;
  const gap = dir * ((dir === 1 ? rock.x0 : rock.x1) - api.frontEdge(s));
  if (gap > 370) return;
  const [x, y] = debug.cellCenter(o.side, anchor.r, anchor.c, anchor.layer);
  s.sel = heavy ? 'cannon_heavy' : 'cannon_s';
  s.err.x = (rock.x0 + rock.x1) / 2 - x;
  s.err.y = rock.y0 + 19 - y;
  s.target = anchor;
  s.fireHeld = true;
  if (gap < 140) s.dir = gap < 95 ? -dir : 0;
}

function cross(id, quad, heavy, dir) {
  const v = vehicle(env, quad, heavy), spare = rig(false);
  assert(SA.V.stats(v).canDeploy);
  const b = start(id, dir > 0 ? v : spare, dir > 0 ? spare : v, 48);
  const s = dir > 0 ? b.p : b.e, o = dir > 0 ? b.e : b.p, t = b.ter;
  const bounds = { ...b.bounds }, edge = dir > 0 ? bounds.right : bounds.left, from = s.pivX;
  const label = [id, s.side, quad ? '四足' : '履带', heavy ? '重' : '轻'].join('/');
  assert(Math.abs(bounds.right - bounds.left - lengths[id] * g) < 1e-6, label);
  // 陪测车退到出发端，退出车头对撞。不能把右侧测试车标为左入，否则会翻转炮口和止挡读数。
  // 测试车不移位、不换向。每趟核对车头朝向，关闭商业赛计时，覆盖履带的完整爬坡过程。
  debug.place(o.side, dir > 0 ? bounds.left + 160 : bounds.right - 160);
  assert(dir * (api.frontEdge(s) - s.pivX) > 0, label + ' 出发朝向错误');
  b.championship = true;
  const anchor = env.part(o.side, 'boiler');
  let enterWater = false, loads = 0, parked = 0;
  b.replayDriver = a => {
    a.dir = a === s ? dir : 0;
    // 场景擦碰会在下一步重建陪测车轮廓，逐帧让它退出对撞，不动测试车的外沿。
    if (a !== s) { a.frontCol = -1; return; }
    // 重四足在首轮升柱后起步，桥头下坡和断桥入水前收油。火车允许自行穿行并承受龙门剐蹭。
    if (quad && heavy && id === 'engine' && b.t < 5) { s.dir = 0; return; }
    if (quad && heavy && Math.abs(s.vx) > 50 && (id === 'balance' && dir * (edge - s.pivX) < 820 ||
        id === 'cutwater' && !enterWater && dir * (640 - s.pivX) < 420)) s.dir = 0;
    if (id === 'pumphouse' || id === 'cutwater' && !enterWater) t.works.water.steer(s);
    if (id !== 'express') t.works.motion?.steer?.(s);
    if (id === 'escarpment') breach(s, o, anchor, t.works.rocks, dir, heavy);
  };
  for (let frame = 0; frame < 180 * 60 && !b.done && !s.dead; frame++) {
    debug.step(1 / 60);
    assert(Number.isFinite(s.pivX + s.vx + s.kw + s.yo) && !s.events.corner && !b.cam.turn, label);
    assert(b.bounds.left === bounds.left && b.bounds.right === bounds.right && !b.contact, label);
    for (const p of s.support?.points || []) if (p.load > 1e-6) {
      assert(!p.air && !p.swing && Math.abs(p.y - t.at(p.x)) < 1e-6, label + ' 悬空或穿地承重');
      loads++;
    }
    if (id === 'cutwater') {
      // 永久深潭用于隔岸交火。先稳停两秒，再主动越过安全线；沉没和倾覆必须区分。
      if (!enterWater) {
        parked = Math.abs(api.frontEdge(s) - 640) < 165 && Math.abs(s.vx) < .1 ? parked + 1 : 0;
        if (parked >= 120) enterWater = true;
      }
    } else if (dir * (edge - api.frontEdge(s)) <= .5) break;
  }
  assert(loads && !o.dead && !s.events.tipped, label + ' 出现非预期战损');
  if (id === 'cutwater') assert(enterWater && s.dead && s.submerged, label + ' 断桥未正常沉没 ' + [parked, s.pivX, s.wet, s.dead]);
  else {
    assert(!s.dead && Math.abs(edge - api.frontEdge(s)) <= .5, label + ' 未抵达止挡 ' + s.pivX);
    if (id === 'escarpment') assert(s.events.fire > 0 && !t.works.rocks.some(p => p.hp > 0), label);
  }
  return { id, dir, quad, heavy, from, end: s.pivX, time: +b.t.toFixed(3), loads, fire: s.events.fire };
}

const results = [];
for (const id of Object.keys(lengths)) for (const quad of [false, true]) for (const heavy of [false, true])
  for (const dir of [1, -1]) results.push(cross(id, quad, heavy, dir));
console.log(JSON.stringify({ runs: results.length, contacts: results.reduce((n, r) => n + r.loads, 0), results }));
