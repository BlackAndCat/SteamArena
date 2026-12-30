// 真实规则步的潮水与构筑对照。仅用内存档，运行 node tools/gauntlet-horde-check.js。
// 不计绘制、混音或 GPU 耗时。浏览器压力测试须另用主循环采样，不能由本脚本推断。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { loadGame } = require('./game-runtime');
const { SA, context } = loadGame();
SA.S.reset();
SA.go = SA.nav = SA.UI.topbar = () => {};
SA.dev.unlockAll();
const presets = SA.S.Blueprints.presets(), car = n => SA.S.Blueprints.wingman(presets[n - 1]);

// 只指定相遇位置和车速。伤害、减速、铲斗、承重点及活件来自实际装配。
function range(main = 3) {
  const b = SA.Battle.debug.startSeeded({ mode: 'friendly', terrain: 'flat', sandboxVehicle: car(main),
    enemyVehicle: car(2), mobs: [] }, 48);
  SA.Battle.debug.place('p', 700);
  SA.Battle.debug.place('e', 2100);
  return b;
}
for (const [main, speed, crushed] of [[3, 0, false], [3, 9, false], [3, -85, false],
  [1, 26, false], [3, 26, true], [1, 88, true]]) {
  const b = range(main), m = b.bridge.spawnMob({ kind: 'soldier', x: 1050, delay: 0 });
  m.x = b.bridge.bounds(b.p).right + m.w / 2 + 1;
  b.p.vx = speed;
  b.mobSystem.step(1 / 60);
  assert.equal(b.mobStats.crush, +crushed);
  assert(crushed ? m.dead : !m.dead && b.mobStats.damage > 0);
}
{
  const b = range(), cart = b.bridge.spawnMob({ kind: 'supply_cart', x: 1200 });
  // 独立水车应越过矮坎；换成同宽闸板则仍要等待。
  const y = b.bridge.groundAt(1150);
  b.ter.solids = [{ x0: 1120, x1: 1140, y0: y - 25, y1: y },
    { x0: 1040, x1: 1060, y0: y - 36, y1: y, role: 'station' },
    { x0: 930, x1: 950, y0: y - 25, y1: y, role: 'gate' }];
  let climbed = false, crossed = false;
  for (let i = 0; i < 420; i++) {
    b.mobSystem.step(1 / 60);
    climbed ||= cart.y === y - 25;
    crossed ||= cart.y === y - 36;
  }
  assert(climbed && crossed && cart.x < 1040 && cart.x - cart.w / 2 >= 950);
}

// 同种兵的属性与实体同步变化，每一种画笔只允许有限张相位图。
vm.runInContext(fs.readFileSync(require.resolve('../js/mob-art.js'), 'utf8'), context);
for (const [kind, [w, h, , , , , , base]] of Object.entries(SA.BattleMobs.types)) {
  const b = range(), units = [], frames = new Set();
  for (let i = 0; i < 160; i++) {
    const m = b.bridge.spawnMob({ kind, x: 1350 });
    assert(m && m.sizeScale >= 0.76 && m.sizeScale <= 1.35);
    assert(m.w === w * m.zoom && m.h === h * m.zoom && m.zoom === base * m.sizeScale);
    frames.add(SA.MobArt.mob(kind, i).c);
    units.push(m);
    b.mobs.length = 0;
  }
  assert.equal(frames.size, SA.MobArt.MOBS[kind].frames);
  units.sort((a, b) => a.sizeScale - b.sizeScale);
  const small = units[0], large = units.at(-1);
  assert(small.sizeScale < 0.86 && large.sizeScale >= 1.22);
  assert(small.mass < large.mass && small.hp < large.hp && small.speed > large.speed);
}

// 静场只停止增援和开火。已经下落的吊舱应接地并且只释放一次，子兵不能再调用屏边入口。
{
  const b = range(), pod = b.bridge.spawnMob({ kind: 'paratroop_pod', x: 1300 });
  b.gauntlet = { quiet: true, clearAt: 0 };
  pod.y = b.bridge.groundAt(pod.x);
  b.mobSystem.step(1 / 60);
  assert(!b.mobs.includes(pod) && b.mobs.length >= 1 && b.mobs.length <= 2);
  assert(b.mobs.every(m => m.source === 'pod' && !m.airborne));
  const count = b.mobStats.spawned;
  for (let i = 0; i < 120; i++) { b.t += 1 / 60; b.mobSystem.step(1 / 60); }
  assert.equal(b.mobStats.spawned, count);
  assert.equal(b.mobShots.length, 0);
}

// 吊舱落在宽底座中心时就地开舱，载荷的脚面也须落在底座上。
{
  const b = range(), pod = b.bridge.spawnMob({ kind: 'paratroop_pod', x: 1300 });
  const y = b.bridge.groundAt(pod.x);
  b.ter.solids = [{ role: 'station', x0: 1130, x1: 1470, y0: y - 36, y1: y }];
  for (let i = 0; i < 720 && !pod.dead; i++) { b.t += 1 / 60; b.mobSystem.step(1 / 60); }
  assert(pod.dead && b.mobs.length && b.mobs.every(m => m.source === 'pod' && m.y === y - 36));
}

// 两侧都无法落车时，补给调度不能吞掉同簇余下的普通增援。只替换选点结果，保留正式波次时钟。
{
  const b = SA.Battle.debug.startSeeded({ mode: 'campaign', terrain: 'parade', allies: [{ vehicle: car(3) }],
    enemyVehicle: car(2), gauntlet: SA.Gauntlet.plan('parade') }, 48);
  const g = b.gauntlet, calls = [];
  g.nextSupply = 0;
  g.pack = { left: 2, flank: false, troop: 'soldier' };
  const api = { ...b.bridge, spawnMob(spec) {
    calls.push([spec.kind, spec.spawnSide]);
    return spec.kind === 'soldier';
  } };
  for (let i = 0; i < 2; i++) {
    b.t = g.nextPack;
    SA.Gauntlet.step(b, 1 / 60, api);
  }
  assert.deepEqual(calls, [['supply_cart', 'right'], ['supply_cart', 'left'], ['soldier', 'right']]);
}

// 全程从真实开场推进，不保活、不清兵。以三段实测同屏数和各武器战果对照，不拿胜率代替体验。
const rows = [];
function run(field, main, stars = 0) {
  const gauntlet = SA.Gauntlet.plan(field, stars), phases = [0, 0, 0], frames = [0, 0, 0];
  const opts = { p: car(main), e: gauntlet.vehicles.at(-1).vehicle, wingman: main === 2 ? null : presets[4], gauntlet,
    terrain: field, seed: 20261230, returnVehicle: true };
  const weapons = {};
  let entries = 0, peak = 0, mainCrush = 0;
  const r = SA.Battle.simulate({ ...opts, onEvent(type, d) {
    if (type !== 'mob') return;
    if (d.action === 'death' && d.shooter === SA.Battle.debug.B.p.unitId) {
      if (d.weapon) weapons[d.weapon] = (weapons[d.weapon] || 0) + 1;
      if (d.cause === 'crush') mainCrush++;
    }
    if (d.action !== 'spawn' || d.source === 'pod') return;
    const b = SA.Battle.debug.B, c = b.cam, m = b.mobs.at(-1);
    const radius = Math.hypot(m.w / 2, m.h);
    assert(m.id === d.id && m.edge);
    assert(m.x + radius < c.x || m.x - radius > c.x + c.w || m.airborne && m.y < c.y, field + ' 画内生成');
    assert(m.x - m.w / 2 >= b.bounds.left && m.x + m.w / 2 <= b.bounds.right);
    assert(b.mobs.length <= b.gauntlet.budget);
    entries++;
  }, onStep(b) {
    const c = b.cam, g = b.gauntlet;
    if (g.quiet || b.ending || g.phase == null) return;
    let visible = 0;
    for (const m of b.mobs) {
      assert(Number.isFinite(m.x + m.y + m.vx + m.vy + m.hp + m.angle));
      if (m.x >= c.x && m.x <= c.x + c.w && m.y >= c.y && m.y - m.h <= c.y + c.h) visible++;
    }
    assert(b.mobs.length <= 80 && b.mobShots.length < 80 && b.mobMines.length < 80 && b.mobMists.length < 80);
    peak = Math.max(peak, visible);
    phases[g.phase] += visible;
    frames[g.phase]++;
  } });
  assert(entries && r.completed && r.winner !== 'open');
  assert.deepEqual(SA.Battle.simulate(opts), r, field + ' 旁观回调改变了结局');
  const { kills, crush, air, rear, rim, supplies } = r.mobStats;
  rows.push({ field, stars, main, winner: r.winner, seconds: +r.t.toFixed(2), entries, peak, frames, mainCrush, weapons,
    mean: phases.map((n, i) => frames[i] ? +(n / frames[i]).toFixed(2) : null), kills, crush, air, rear, rim, supplies });
}
// 铲斗、机枪、喷火、高抛护背各带同一僚机，另加直射单车，分开记录主车与整队战果。
for (const { field } of SA.Gauntlet.fields) for (const main of [3, 1, 7, 8, 2]) run(field, main);
for (const stars of [1, 2, 3]) run('dover', 8, stars);
console.log(JSON.stringify(rows));
assert(rows.some(r => r.main === 3 && r.mainCrush > 0));
assert(rows.some(r => r.main === 1 && r.weapons.mg2 > 0));
assert(rows.some(r => r.main === 7 && (r.weapons.flamer || r.weapons.steamjet)));
assert(rows.some(r => r.main === 8 && r.weapons.mortar > 0 && r.air > 0));
for (const key of ['crush', 'air', 'rear', 'rim', 'supplies']) assert(rows.some(r => r[key] > 0), key);
// 早沉或提前分胜负不记成零密度。每图都须有自然推进到终盘的样本，按该图各段实际停留帧数加权验密度。
for (const { field } of SA.Gauntlet.fields) {
  const group = rows.filter(r => !r.stars && r.field === field);
  assert(group.some(r => r.frames[2] >= 300 && r.peak >= 12), field);
  const density = [0, 1, 2].map(i => group.reduce((n, r) => n + r.frames[i] * (r.mean[i] || 0), 0) /
    group.reduce((n, r) => n + r.frames[i], 0));
  assert(density[0] < density[1] && density[1] < density[2], field);
}
