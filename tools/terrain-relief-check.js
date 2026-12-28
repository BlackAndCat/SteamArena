// 独立 VM 使用实车重放，不读写玩家档。运行 node tools/terrain-relief-check.js。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');

const env = lab();
const { SA, start, debug, g, rig, part } = env;
const near = (a, b, tolerance = 0.01) => assert.ok(Math.abs(a - b) <= tolerance, a + ' 与 ' + b + ' 不符');

// 图纸的折点必须严格递增。镜像顶岩、地面、场界和弹丸清理线彼此独立，不能按屏幕大小裁断。
for (const [id, field] of Object.entries(SA.TerrainFields)) {
  const a = field(), b = start(id, rig(true), rig(false)), { ter } = b;
  assert.ok(ter.works && ter.id === id && ter.def.name && ter.def.name !== id, id);
  assert.ok(b.bounds.left < ter.x0 && b.bounds.right > ter.x0 + ter.len);
  assert.equal(b.speed, 1); assert.equal(ter.frontGap, a.frontGap);
  for (const points of [a.profile, a.vault || []]) for (let i = 1; i < points.length; i++)
    assert.ok(points[i][0] > points[i - 1][0], id + ' 重叠折点');
  for (const p of ter.points) {
    near(ter.at(p.x), p.y); assert.ok(ter.shotBottom > p.y);
    if (ter.vault) assert.ok(-ter.vault.at(p.x) < p.y);
  }
  for (const p of ter.solids) assert.ok(p.x1 > p.x0 && p.y1 > p.y0);
  debug.step(0.25);
  for (const s of [b.p, b.e]) assert.ok(Number.isFinite(s.yo + s.kw + s.pivX) && !s.dead, id);
}

// 三段陡坡分别从低位静起、回车，再向上爬。两端的轻重车都不能被镜头或原地面高度卡住。
for (const quad of [false, true]) for (const heavy of [false, true]) {
  for (const u of [19.2, 34.1, 52.35]) {
    const b = start('escarpment', rig(false), vehicle(env, quad, heavy)), s = b.e;
    assert.ok(b.ter.at(b.e.pivX) - b.ter.at(b.p.pivX) > 860);
    const x = b.ter.x0 + g * u;
    debug.place('e', x);
    b.replayDriver = side => { if (side === s) s.dir = 1; };
    debug.step(0.8);
    assert.ok(s.pivX > x, [u, quad, heavy, s.pivX - x]);
    b.replayDriver = side => { if (side === s) s.dir = -1; };
    debug.step(3.9);
    assert.ok(s.pivX < x - 18 && !s.dead, [u, quad, heavy, s.pivX - x]);
  }
}

// 真实预瞄不震落顶岩。随后以相同瞄点开火，弹着必须在顶线上，危岩落地后单独挡弹。
{
  const b = start('karst', rig(true), rig(false));
  debug.place('p', 401); debug.place('e', 990);
  const { ter } = b, n = ter.solids.length, goal = part('e', 'boiler');
  const w = b.p.weapons.findIndex(a => a.cell.id === 'mortar');
  for (let i = 0; i < 15; i++) debug.trace('p', w, ...goal.xy);
  assert.equal(ter.works.falling.length, 0);
  const hits = [];
  b.onEvent = (type, e) => { if (type === 'impact' && e.p) hits.push(e); };
  b.replayDriver = s => {
    if (s !== b.p) return;
    s.sel = 'mortar'; s.target = goal; s.fireHeld = b.t > 1.7 && !s.events.fire;
  };
  debug.step(6);
  assert.equal(hits[0]?.terrain, 'vault');
  near(hits[0].y, -ter.vault.at(hits[0].x), 0.1);
  assert.equal(ter.works.falling.length, 0);
  assert.equal(ter.solids.length, n + 1);
  const rock = ter.solids.at(-1);
  assert.equal(rock.tier, 2);
  assert.equal(debug.sweep(rock.x0 - 6, rock.y0 + 5, rock.x1, rock.y0 + 5, 0).result.cover, rock);
}

// 阀门、横梁、铁帘和夹车用同一时钟。实弹能穿开启的闸口，落闸时中段也要截住。
{
  const b = start('hoist', rig(true), rig(false)), a = b.ter.works.gates[0];
  const ray = () => debug.sweep(a.x - 135, a.floor - 120, a.x + 135, a.floor - 120, 2);
  debug.place('p', a.x);
  debug.step(4);
  assert.ok(a.warn && a.down === 0 && !ray());
  debug.step(1.5);
  assert.ok(a.down === 1 && b.p.pinned && ray()?.result.cover === a.shutter);
  debug.step(3.6);
  assert.ok(a.down === 0 && !b.p.pinned && !ray());
}

// 前轮入网会缠紧，倒车反绞脱困。相同的接地点换成机械足时不应挂网。
for (const quad of [false, true]) {
  const b = start('railway', rig(quad), rig(false)), z = b.ter.works.zones.find(a => a.kind === 'wire');
  debug.place('p', z.x0 - 46);
  b.replayDriver = s => { if (s === b.p) s.dir = 1; };
  debug.step(0.35);
  assert.equal(!!b.p.snag, !quad);
  const x = b.p.pivX;
  b.replayDriver = s => { if (s === b.p) s.dir = -1; };
  debug.step(1.5);
  assert.ok(b.p.pivX < x && !b.p.snag && !b.p.dead);
}
console.log('长场端点、重车退坡、洞顶实弹与落石、升降闸和倒车脱网通过。');
