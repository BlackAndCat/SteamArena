// 裂解厂、高地和海岸。实际驾驶、装填与触雷用游戏固定步长，弹道独立核对风场两端。
// 运行 node tools/terrain-climate-check.js。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');
const env = lab(), { SA, start, rig, debug } = env;
const battle = id => start(id, rig(false), rig(true));
const dt = 1 / 60;

// 在同一维修道上只移动计距原点，末段用真实实弹结算，排除射角、路障和弹道差异。
// 破管沿用重炮弹种资格，坑深按衰减计算。没有实际开坑的复击不能再开新口。
function strikeMain(id, distance) {
  const b = battle('artery'), { ter } = b, x = 640, y = ter.at(x), weapon = SA.MODULES[id];
  const shot = { x, y: y - 10, vx: 0, vy: 900, g: 0, from: b.p, to: b.e, big: true,
    originX: x - distance, originY: y - 3, weapon, weaponCell: { id }, dmg: weapon.dmg };
  b.shots.push(shot);
  debug.step(dt);
  assert(shot.done && shot.contact.result === 'ground' && ter.at(x) > y);
  const zones = ter.works.climate.zones;
  assert.equal(zones.length, Number(weapon.dmg >= 60), [id, distance, shot.dmg, ter.at(x) - y].join(' / '));
  return { ter, zones, depth: ter.at(x) - y };
}
const near = strikeMain('cannon_giant', 50), far = strikeMain('cannon_giant', 1127.5);
assert(far.depth < near.depth && Math.abs(far.depth / near.depth - .935) < 1e-7);
strikeMain('cannon_heavy', 1600);
strikeMain('cannon', 50);
SA.TerrainDamage.impact(far.ter, 'cannon_giant', 675);
assert.equal(far.zones.length, 1);
SA.TerrainDamage.impact(far.ter, 'cannon_giant', 604);
assert.equal(far.zones.length, 2);
const spent = battle('artery').ter;
for (let i = 0; i < 20; i++) SA.TerrainDamage.impact(spent, 'cannon_heavy', 640, .82);
// 先把已有破口移出观测，末发没有新坑时不能靠距离去重掩盖错误的开口请求。
spent.works.climate.zones.length = 0;
SA.TerrainDamage.impact(spent, 'cannon_giant', 640);
assert.equal(spent.works.climate.zones.length, 0);

// 高架总管只听地基确认的重炮弹坑。小炮、机枪及同一位置的重复落弹不能额外开一条缝。
for (const quad of [false, true]) {
  const b = start('artery', rig(quad), rig(false)), { ter } = b, c = ter.works.climate;
  const hit = (w, x) => SA.TerrainDamage.impact(ter, w, x);
  const hp = () => { let sum = 0; SA.V.each(b.p.v, m => { sum += m.hp || 0; }); return sum; };
  debug.place('p', 640); debug.place('e', 1090);
  const health = hp();
  hit('mg_s', 640); hit('cannon_s', 640); debug.step(dt); assert.equal(c.jets.length, 0);
  hit('cannon_heavy', 640); debug.step(dt); const old = c.jets[0].bottom;
  hit('cannon_heavy', 641); debug.step(2);
  assert.ok(c.jets.length === 1 && c.jets[0].bottom > old && !ter.damage.vents.length);
  assert.equal(c.jets[0].bottom, ter.at(640));
  assert.ok(hp() < health - 12 && hp() > health - 20 && b.p.smokeBlind > 0.6);
  debug.place('p', 190); hit('siege_cannon', 853); debug.step(11);
  assert.ok(c.jets.length === 2 && b.p.smokeBlind && b.e.smokeBlind);
  for (const dir of [-1, 1]) {
    let shot = { x: 640 - 72 * dir, y: 376, vx: 720 * dir, vy: 0, g: 120, weapon: SA.MODULES.cannon_heavy };
    const end = c.forecast(shot)(0.2);
    for (let i = 0; i < 12; i++) shot = c.flight(shot, dt);
    assert.ok(shot.vy < -40 && Math.abs(shot.y - end.y) < 0.1 && Math.abs(shot.vy - end.vy) < 0.01);
  }
  assert.ok(!battle('artery').ter.works.climate.zones.length);
}

// 同一布置的轻车、相同舱位和一秒装填。高进气管离开雾带，不应和履带舱底吃满同样的惩罚。
for (const quad of [false, true]) {
  const progress = [];
  for (const clear of [true, false]) {
    const b = start('retort', rig(quad), rig(false)), s = b.p, w = s.weapons[0];
    const z = b.ter.works.climate.zones.find(p => p.kind === 'fume');
    debug.place('p', z.x); debug.place('e', 1650);
    if (clear) z.clear = 5;
    s.timers[w.key] = 4;
    debug.step(1);
    progress.push(4 - s.timers[w.key]);
  }
  assert.ok(quad ? progress[1] > progress[0] * 0.9 : progress[1] < progress[0] * 0.65, progress);
}
// 压力表先排汽再起柱。进流、出流都发生在步内，长步预测与细步实弹应落在同一像素。
{
  const b = battle('retort'), w = b.ter.works, c = w.climate, vent = c.zones.find(p => p.kind === 'vent');
  debug.step(2.15);
  assert.ok(vent.warn && !c.active);
  debug.step(0.9);
  assert.ok(!vent.warn && c.jets.length === 1 && vent.power === 1);
  function fly(id, dir) {
    const p = { x: vent.x - 57 * dir, y: vent.y - 88, vx: dir * 630, vy: 0, g: 108, weapon: SA.MODULES[id] };
    const forecast = c.forecast(p), end = forecast(0.2);
    let shot = p;
    for (let i = 0; i < 12; i++) shot = c.flight(shot, dt);
    assert.ok(Math.abs(shot.y - end.y) < 0.08 && Math.abs(shot.vy - end.vy) < 0.01);
    assert.equal(forecast(0).y, p.y);
    return p.y - end.y;
  }
  for (const dir of [-1, 1]) assert.ok(fly('mg_s', dir) > 1.5 * fly('cannon_heavy', dir));
  const tar = c.zones.find(p => p.kind === 'tar');
  debug.place('p', tar.x);
  debug.step(dt);
  assert.ok(b.p.oil && !tar.fire);
  const health = () => { let hp = 0; SA.V.each(b.p.v, cell => { hp += cell.hp; }); return hp; };
  const before = health();
  w.impact(b.e, 'cannon_s', { x: tar.x, y: tar.y, result: 'ground' });
  debug.step(1);
  assert.ok(tar.fire > 6.9 && health() < before);
  debug.step(4);
  assert.equal(w.gates[0].down, 1);
  debug.step(3.3);
  assert.equal(tar.fire, 0);
  assert.equal(w.gates[0].down, 0);
}
// 岸防雷仅爆一次，涨潮后旧雷位也不复活。炮击落白垩，粉尘在落地时出现并自行散去。
{
  const b = battle('dover'), w = b.ter.works, c = w.climate, z = c.zones[0];
  debug.step(dt);
  assert.equal(w.water.depth(640), 0);
  c.ignite(z.x, z.y, 6, b.e); c.ignite(z.x, z.y, 8, b.p);
  assert.ok(!b.ter.solids.includes(z.piece) && c.clouds.length === 1);
  w.impact(b.e, 'cannon_heavy', { x: 640, y: b.ter.at(640), result: 'ground' });
  assert.equal(w.falling[0].kind, 'chalk');
  debug.step(2.2);
  assert.ok(b.ter.solids.some(p => p.kind === 'chalk') && c.clouds.some(p => p.kind === 'chalk'));
  debug.step(4);
  assert.ok(w.water.depth(640) > 31 && !c.clouds.length && z.spent);
  debug.step(6);
  assert.equal(w.water.depth(640), 0);
}
// 退潮时同一处湿沙比较轻、重车。静压后再倒车，离开沙脊应能恢复牵引。
for (const quad of [false, true]) for (const heavy of [false, true]) {
  const b = start('dover', vehicle(env, quad, heavy), rig(false));
  const s = b.p, water = b.ter.works.water;
  debug.place('p', 640);
  debug.step(1.9);
  assert.ok(!s.wet && (heavy ? water.travel(s, 1) < 0.73 : water.travel(s, 1) === 1));
  b.replayDriver = a => { if (a === s) a.dir = -1; };
  for (let i = 0; i < 1200 && s.pivX > 82; i++) debug.step(dt);
  assert.ok(s.pivX <= 82 && !s.dead && s.sandSink < 0.08, [quad, heavy, s.pivX, s.sandSink]);
}
// 用触雷时曾断掉前履带的整车重走海滩。两次打击都要发生，车仍能驶上对岸。
for (const dir of [1, -1]) {
  const v = vehicle(env, false, true), spare = rig(false);
  const b = start('dover', dir > 0 ? v : spare, dir > 0 ? spare : v, 48);
  const s = dir > 0 ? b.p : b.e;
  debug.place(s.side, 640 - dir * 912);
  b.replayDriver = a => { if (a === s) s.dir = dir; };
  for (let i = 0; i < 2100 && dir * (s.pivX - 640) < 773; i++) debug.step(dt);
  assert.ok(!s.dead && dir * (s.pivX - 640) >= 773 && b.ter.works.climate.zones.every(p => p.spent));
}
// 机枪削皮，攻城炮开洞。相邻垛口继续挡弹，不能隔空摧毁整段城墙。
{
  const b = battle('hadrian'), p = b.ter.solids[0], hit = { x: p.x0, y: p.y0, result: { cover: p } };
  b.ter.works.impact(b.p, 'mg_s', hit);
  assert.ok(p.hp < p.max && p.hp > p.max * 0.98);
  const next = b.ter.solids[1];
  for (let i = 0; i < 8 && p.hp; i++) b.ter.works.impact(b.p, 'cannon_heavy', hit);
  assert.ok(!b.ter.solids.includes(p) && b.ter.solids.includes(next) && next.hp === next.max);
}
console.log('毒雾进气、装填、压力偏弹、油火、闭闸、双向触雷、潮水、落石与城垛通过。');
