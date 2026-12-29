// 独立 VM 使用实车重放，不读写玩家档。运行 node tools/terrain-relief-check.js。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');
const { carriage } = require('./terrain-ai-check');
const { pair } = require('./terrain-arena-check');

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

// 先把陪练放在自己的场界，再把试车静置到坡脚外。开局不能被另一辆车挤到终点。
// 只给油门，不干预支撑、打滑或机关。重履带在泥水里容易原地空转，逐帧验收到达和倾覆。
function crossGrade(id, from, to, quad, heavy, reverse = false) {
  const dir = Math.sign(to - from), left = (dir > 0) !== reverse, car = vehicle(env, quad, heavy);
  const b = start(id, left ? car : rig(), left ? rig() : car);
  const s = left ? b.p : b.e, other = left ? b.e : b.p, goal = b.ter.x0 + to * g;
  debug.place(other.side, left ? b.bounds.right - 110 : b.bounds.left + 110);
  debug.place(s.side, b.ter.x0 + from * g);
  near(s.pivX, b.ter.x0 + from * g);
  b.replayDriver = a => {
    a.dir = a === s ? dir : 0;
    // 矿井缓坡紧邻升降货台，试车沿用正式机关避让，不能把无护栏顶升当成静态坡面。
    if (a === s && id === 'pithead') b.ter.works.motion.steer(s);
  };
  for (let i = 0; i < 55 * 60 && !b.done; i++) {
    debug.step(1 / 60);
    if (s.dead || s.tippedSpan) break;
    if ((s.pivX - goal) * dir >= 0) return;
  }
  assert.fail([id, from, to, quad ? '四足' : '履带', heavy ? '重' : '轻', reverse ? '倒车' : '前进',
    (s.pivX - b.ter.x0) / g, s.dead ? '阵亡' : s.tippedSpan ? '翻车' : '超时'].join(' '));
}

// 实物的底脚都要落在同一平面，不能只把机关中心贴平。加水鹤的长臂向左伸出。
const feet = { lamp: 56, derrick: 119, coal: 96, battery: 58, telegraph: 48, oil: 35, oven: 46,
  shield: 155, tea: 41, capstan: 46, bellows: 71, powder: 40, crane: 100 };
for (const [id, field] of Object.entries(SA.TerrainFields)) {
  if (!field().stations) continue;
  const { ter } = start(id, rig(), rig());
  for (const q of ter.works.stations.items) {
    near(ter.at(q.x - feet[q.kind]), q.y);
    near(ter.at(q.x + (q.kind === 'crane' ? 38 : feet[q.kind])), q.y);
  }
}

// 只验静态行驶面。断轨、窄沟等机关由各自图纸明示边界，不能拿它们放宽普通坡的约束。
// 长坡可以跨几个标准段，但中间不能添折点。出生两端的履带和四足必须落在同一块平地上。
const spans = [48, 72, 96, 120];
if (SA.slopeRun) for (const [i, span] of spans.entries()) near(SA.slopeRun((i + 3) * g), span);
const graded = ['escarpment', 'hoist', 'railway', 'karst', 'ford', 'cutwater', 'floe', 'salient',
  'retort', 'hadrian', 'dover', 'crystal', 'pumphouse', 'artery', 'mooring', 'pithead', 'express', 'channel'];
for (const id of graded) {
  const { profile, gaps = [], train } = SA.TerrainFields[id]();
  const special = id === 'cutwater' ? [[20.5, 29]] : train ? train.joints.map(x => [x - 0.7, x + 0.7]) : gaps;
  for (let i = 1; i < profile.length; i++) {
    const [x, h] = profile[i - 1], [end, top] = profile[i];
    if (h === top || special.some(([l, r]) => x >= l && end <= r)) continue;
    assert.ok(spans.some(span => Number.isInteger((end - x) * g / span)), [id, x, end]);
    assert.equal(profile[i - 2]?.[1], h, id + ' 坡前没有平地 ' + x);
    assert.equal(profile[i + 1]?.[1], top, id + ' 坡后没有平地 ' + end);
    for (const quad of [false, true]) for (const heavy of [false, true]) {
      crossGrade(id, x - 0.925, end + 0.1, quad, heavy);
      crossGrade(id, end + 0.925, x - 0.1, quad, heavy);
    }
  }
  for (const quad of [false, true]) {
    const b = start(id, rig(quad), rig(quad));
    for (const s of [b.p, b.e]) for (const p of s.support.points) {
      near(b.ter.at(p.x), b.ter.at(s.pivX));
    }
  }
}

// 裂解厂两边的轻四足都可能停了几秒才向槽底翻。复现原地放车和从油罐一侧倒入制动，
// 制动时允许收脚，停稳后逐帧验六秒，再倒回风箱下。中途不开火，避免把后坐力当成坡面失支。
for (const [x, drive] of [[1029.5, 0], [1050, 0], [1065, 0], [908.5, 82], [966, 50], [1270, 0], [1298.25, 0], [1447, 0]]) {
  const b = start('retort', rig(true), rig(true)), q = b.ter.works.stations.items.find(p => p.kind === 'bellows');
  const left = x < q.x, s = left ? b.e : b.p, inward = left ? 1 : -1;
  debug.place('p', left ? 318 : x); debug.place('e', left ? x : 1840);
  near(s.pivX, x);
  let dir = inward;
  b.replayDriver = a => { a.dir = a === s ? dir : 0; a.fireHeld = false; };
  for (let i = 0; i < drive; i++) debug.step(1 / 60);
  dir = 0;
  for (let i = 0; drive && i < 120 && (Math.abs(s.vx) >= 0.01 || !s.support.stable); i++) {
    debug.step(1 / 60);
    assert.ok(!s.dead && !s.tip, [x, drive, i, s.pivX]);
  }
  const parked = s.pivX;
  assert.ok(s.support.stable && (q.x - parked) * inward > 24 && Math.abs(s.vx) < 0.01, [x, drive, parked, s.vx]);
  for (let i = 0; i < 360; i++) {
    debug.step(1 / 60);
    assert.ok(!s.dead && !s.tip && s.support.stable, [x, drive, i, s.pivX]);
    near(s.pivX, parked);
  }
  dir = inward;
  for (let i = 0; i < 300 && (q.x - s.pivX) * dir > 0 && !s.dead && !s.tip; i++) debug.step(1 / 60);
  assert.ok(!s.dead && !s.tip && (s.pivX - q.x) * dir >= 0, [x, drive, s.pivX]);
}

// 倒行另从两个槽底静起，分别撤回外岸和中脊。右槽贴坡一侧曾出现给油一分钟仍原地不动。
for (const [from, to] of [[18.75, 9.9], [18.75, 24.1], [31, 26.4], [31, 37.6], [31.8, 37.6], [31.8, 26.4]]) {
  crossGrade('ford', from, to, false, true, true);
}

// 左台已落、右台回落时，从外侧引坡停车八帧再起步。旧左坡曾使轻车翻覆，两端都验到台心。
for (const right of [false, true]) for (const car of [vehicle(env, false, false), carriage(SA, false), carriage(SA, false, 'cannon_s')]) {
  const b = start('pithead', right ? rig() : car, right ? car : rig(), 3577864526);
  const c = b.ter.works.motion.cells[+right], s = right ? b.e : b.p, dir = right ? -1 : 1;
  b.replayDriver = a => { a.dir = 0; };
  debug.step(9.88);
  debug.place(s.side, (right ? c.x1 : c.x0) - 80 * dir);
  for (let i = 0; i < 8; i++) debug.step(1 / 60);
  b.replayDriver = a => { a.dir = a === s ? dir : 0; };
  for (let i = 0; i < 500 && (s.pivX - c.x) * dir < 0 && !s.tippedSpan && !s.dead; i++) debug.step(1 / 60);
  assert.ok((s.pivX - c.x) * dir >= 0 && !s.tippedSpan && !s.dead, [s.side, s.mass, s.pivX]);
}

// 四段陡坡分别从低位静起、回车，再向上爬。两端的轻重车都不能被镜头或原地面高度卡住。
for (const quad of [false, true]) for (const heavy of [false, true]) {
  for (const u of [19.2, 34.1, 52.35, 62]) {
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
// 机枪履带冲入网中时，水鹤底座曾连续五秒截断两车火线。换边重放旧布局和只挪网时各自暴露的种子。
for (const i of [2, 20]) for (const reverse of [false, true]) {
  const r = pair(env, 'railway', false, false, i, reverse, true);
  assert.ok(r.first != null && !r.stalls.length, JSON.stringify(r));
}
console.log('长场端点、机关接地、轻重车双向通坡、重车退坡、轻车候台再起步、洞顶实弹与落石、升降闸、倒车脱网与断轨交火通过。');
