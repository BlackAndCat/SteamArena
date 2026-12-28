// 地面破坏回归。实弹从指定位置进入正式积分，预瞄和车身拟合仍走游戏自己的接口。
// 运行 node tools/terrain-damage-check.js。全程独立新局，不读取真人存档。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');
const { SA, debug, rig, start, api } = lab();
const D = SA.TerrainDamage;
const dt = 1 / 60, mid = 640;
const field = (id, quad = false) => start(id, rig(quad), rig(!quad));
const tick = n => { for (let i = 0; i < n; i++) debug.step(dt); };
const groundY = (t, x) => t.at ? t.at(x) : t.ground[Math.round(x)];
const column = (b, x) => D.sample(b.ter.damage, x);

// 故意压低弹道，保证一帧可接触地面，便于区分不同武器和重复轰击的结果。
function shoot(b, x, id, y = groundY(b.ter, x) - 6, vx = 0, vy = 960) {
  const weapon = SA.MODULES[id];
  b.shots.push({ x, y, vx, vy, g: 0, from: b.p, to: b.e, targets: [b.e],
    weaponCell: { id }, weapon, dmg: weapon.dmg, big: weapon.dmg >= 60, originX: x, originY: y });
  tick(1);
}

// 保护序战和原赛程前六场。按关卡键重进仍不挖坑，第七场的同样炮弹可以改变路面。
function campaign() {
  const options = { mode: 'campaign', terrain: 'flat', sandboxVehicle: rig(false), enemyVehicle: rig(true) };
  assert(!debug.startSeeded({ ...options, openingDuel: true }, 48).ter.damage);
  let n = 0;
  for (const [i, ch] of SA.CAMPAIGN.entries()) for (const j of ch.stages.keys()) {
    const b = debug.startSeeded({ ...options, stageKey: i + ',' + j }, 48);
    const y = groundY(b.ter, mid);
    shoot(b, mid, 'cannon_giant');
    assert.equal(groundY(b.ter, mid) > y, ++n > 6);
    if (n === 7) return;
  }
  assert.fail('未找到第七场');
}

// 轻弹和试射均不改变轮廓。真实炮击须同时改变射线、轮压和车架，重开不得继承弹坑。
function ground() {
  const b = field('lane-dirt'), t = b.ter, y = t.at(mid);
  const ray = () => debug.sweep(mid, y - 30, mid, y + 80).y;
  for (let i = 0; i < 8; i++) shoot(b, mid, 'mg_s');
  assert.equal(t.at(mid), y);
  assert.equal(ray(), y);
  debug.trace('p', 1, mid, y);
  assert.equal(t.at(mid), y);
  shoot(b, mid, 'mortar');
  assert(t.at(mid) > y + 7, '实弹未挖坑');
  assert.equal(ray(), t.at(mid));
  assert(t.at(mid - 45) < t.at(mid) && t.at(mid + 45) < t.at(mid));
  debug.place('p', mid - 44);
  tick(36);
  assert(b.p.kw > 0.03 && b.p.yo > 1, '履带前轮没有随坑口下俯');
  assert.equal(field('lane-dirt').ter.at(mid), y);
}

// 连爆只按开战时的地基计深，不能往同一点无限增加折点。左右换向，比较全程实车的脱困时间。
function escape() {
  const times = [];
  for (const dir of [1, -1]) for (const quad of [false, true]) {
    const b = field('lane-dirt', quad), t = b.ter, y = t.at(mid);
    for (let i = 0; i < 2; i++) shoot(b, mid, 'cannon_heavy');
    const rev = t.damage.revision, size = t.points.length;
    for (let i = 0; i < 100; i++) shoot(b, mid, 'siege_cannon');
    assert.equal(t.damage.revision, rev);
    assert.equal(t.points.length, size);
    assert.equal(t.at(mid) - y, 32);
    assert.equal(D.material(t, mid), 'bedrock');
    assert.equal(t.materialAt(mid), 'marsh');
    assert(t.points.every(p => Math.abs(p.slope) <= 0.29001));
    debug.place('p', mid);
    b.replayDriver = s => { s.dir = s === b.p ? dir : 0; };
    let frames = 0;
    while (dir * (b.p.pivX - mid) < 130 && frames < 480) { tick(1); frames++; }
    assert(frames < 480 && !b.p.dead, '车辆困在坑底');
    times.push(frames);
    if (quad) assert(frames < times.at(-2), '四足在碎土坡上没有通行优势');
  }
  return times;
}

// 贴墙轰击达到限坡后不能反复刷新接地和贴图。相互重叠的深坑也要允许两种底盘开出去。
function barrage() {
  for (const id of ['foundry', 'logging', 'quarry', 'highland']) {
    const { ter } = field(id);
    for (let j = 0; j < 40; j++) D.impact(ter, 'cannon_giant', 620);
    const rev = ter.damage.revision;
    for (let j = 0; j < 100; j++) D.impact(ter, 'cannon_giant', 620);
    assert.equal(ter.damage.revision, rev, id);
  }
  for (const quad of [false, true]) {
    const b = field('lane-dirt', quad);
    debug.place('e', 1080);
    for (let j = 0; j < 30; j++) D.impact(b.ter, 'cannon_giant', 530 + j * 71 % 210);
    debug.place('p', mid);
    tick(30);
    b.replayDriver = s => { s.dir = s === b.p ? 1 : 0; };
    tick(420);
    assert(b.p.pivX > mid + 260 && !b.p.tip && !b.p.dead);
  }
}

// 火焰不挖石板。冰层依靠实载判定，蒸汽与燃气分段破裂且不会因为重复轰击重新充压。
function layers() {
  let b = field('logging');
  shoot(b, 400, 'flamer');
  assert(column(b, 400).char && !column(b, 400).depth);
  assert.equal(b.ter.materialAt(400), 'dirt');
  b = field('canal');
  shoot(b, 410, 'flamer');
  assert(column(b, 410).char && column(b, 410).depth > 0);
  for (let j = 0; j < 4; j++) shoot(b, mid, 'flamer');
  assert(column(b, mid).exposed);
  debug.place('p', mid);
  b.p.airDuration = 2; b.p.airHeight = 40;
  tick(40);
  assert(!b.p.dead && !b.p.immersion, '腾空时落水');
  b.p.airDuration = b.p.airHeight = 0;
  tick(8);
  assert(!b.p.dead, '擦过冰洞即判沉没');
  debug.place('p', 380);
  tick(40);
  assert(!b.p.dead && !b.p.immersion);
  shoot(b, mid, 'siege_cannon');
  debug.place('p', mid);
  tick(42);
  assert(b.p.dead && b.p.failureType === 'ice', '冰洞未导致沉没');
  assert.equal(b.p.reason, SA.Config.text('vehicle_b0272ae322c9'));
  for (const [x, kind] of [[350, 'steam'], [490, 'gas']]) {
    b = field('foundry');
    const vents = b.ter.damage.vents;
    shoot(b, x, 'flamer');
    assert(!column(b, x).depth);
    shoot(b, x, 'cannon_heavy');
    assert(column(b, x).exposed && !vents.length);
    shoot(b, x, 'mortar');
    assert.equal(vents[0].kind, kind);
    debug.place('p', x);
    const chassis = b.p.v.body[10].filter(Boolean), hp = () => chassis.reduce((n, a) => n + a.hp, 0);
    const cold = hp();
    tick(60);
    assert(hp() < cold && b.p.heat > b.e.heat, '喷柱未击中底盘');
    tick(240);
    const stopped = hp();
    shoot(b, x, 'mortar');
    tick(30);
    assert.equal(vents.length, 1);
    assert.equal(vents[0].life, 0);
    assert.equal(hp(), stopped);
  }
  b = field('mine');
  assert.equal(D.material(b.ter, mid), 'stone');
  shoot(b, mid, 'siege_cannon');
  assert.equal(D.material(b.ter, mid), 'slag');
  debug.place('p', mid);
  const cell = b.p.v.body[10][12], hp = cell.hp;
  tick(70);
  assert(cell.hp < hp && b.p.heat > b.e.heat, '炉渣未持续烧伤底盘');
}

// 轮足跨过小洞不沉。扩大冰洞后，承重车的实际模块坐标在水下，不能只下移绘图。
function ice() {
  for (const quad of [false, true]) {
    const b = field('canal', quad), s = b.p;
    for (let j = 0; j < 3; j++) shoot(b, mid, 'flamer');
    debug.place('p', mid);
    tick(20);
    assert(!s.dead && !s.immersion);
    const y = debug.cellCenter('p', 9, 14, 'body')[1];
    shoot(b, mid, 'siege_cannon');
    tick(16);
    assert(s.immersion > 0 && debug.cellCenter('p', 9, 14, 'body')[1] > y + 25);
    tick(30);
    assert(s.dead && s.failureType === 'ice' && s.immersion === 1);
  }
  const b = field('canal');
  shoot(b, mid, 'siege_cannon');
  for (const [x, dir] of [[400, 1], [496, 0], [550, -1], [710, 1], [777, 0], [830, -1]]) {
    debug.place('p', x);
    b.p.dir = x < mid ? 1 : -1;
    b.p.vx = b.p.dir * 40;
    D.steer(b.ter, b.p, () => true);
    assert.equal(b.p.dir, dir, '冰洞避让位置 ' + x);
  }
}

// 桥上和桥下分开布雷。普通弹和水柱都要认出桥孔、桥墩、桥板以及更早命中的车辆。
function routes() {
  const b = field('bridge'), x = 580;
  debug.place('e', x);
  tick(12);
  assert.equal(debug.sweep(x, 500, x, 670).result.cover.kind, 'deck');
  assert.equal(debug.sweep(x, 500, x, 670, 0, null, true).result.cover.kind, 'deck');
  assert.equal(debug.sweep(x, 600, x, 670).y, b.ter.ground[x]);
  assert.equal(debug.sweep(540, 604, 680, 604).result.cover.kind, 'pier');
  assert(!debug.sweep(540, 604, 595, 604));
  assert.equal(debug.sweep(x, 420, x, 670, 0, 'e').target, b.e);
  const post = b.ter.damage.posts[2];
  for (let j = 0; j < 4; j++) D.impact(b.ter, 'cannon_giant', post.x + 10);
  assert.equal(b.ter.ground[post.x], post.floor, '打在柱边的炮弹挖空了完整桥墩的地脚');
  for (const routeLayer of [0, 1]) {
    b.mines.push({ x, y: 0, vy: 0, from: b.p, life: 10, damage: 6, routeLayer });
    tick(80);
    assert.equal(b.mines.length, 1);
    assert.equal(b.mines[0].y, b.ter.ground[x] - 8);
    assert.equal(b.p.dealt > 0, !!routeLayer);
  }
  const random = field('generated:bridge'), crate = random.ter.crates[0];
  assert.equal(debug.sweep(520, 606, 624, 606).result.cover.kind, 'rock');
  assert.equal(debug.sweep(crate.x0 - 20, 606, crate.x1, 606).result.crate, 0);
  shoot(random, crate.x0 - 10, 'cannon_giant', 606, 1800, 0);
  assert(crate.dead && !debug.sweep(crate.x0 - 20, 606, crate.x1, 606));
  const yard = field('yard'), box = yard.ter.crates[0];
  for (let j = 0; j < 40; j++) D.impact(yard.ter, 'cannon_giant', box.x1 + 1);
  assert.equal(yard.ter.damage.vents.length, 0, '蒸汽穿过完整货箱');
  shoot(yard, box.x0 - 10, 'cannon_giant', box.y0 + 10, 1800, 0);
  assert(box.dead);
  D.impact(yard.ter, 'cannon_giant', mid);
  assert(column(yard, mid).depth > 0, '货箱拆除后仍有隐形地脚');
}

// 特殊模式可以沿用旧坡地或接收现有场地图纸。单桥下层不能被当成平地，夺旗复活要清掉沉没状态。
function challenges() {
  function begin(specialMode, terrain) {
    const b = debug.startSeeded({ mode: 'friendly', specialMode, terrain, sandboxVehicle: rig(false),
      enemyVehicle: rig(true), allyCount: 1, enemyCount: 1, respawnDelay: 0.18 }, 48);
    b.p.isAI = true; b.replayDriver = () => {};
    return b;
  }
  for (const terrain of ['mine', 'hills', 'dual_highland']) {
    const { ter } = begin('bridge', terrain), x = 570;
    const ray = () => debug.sweep(x, D.upper(ter, x) + 14, x, ter.ground[x] + 1);
    assert.equal(ray()?.y, ter.ground[x], terrain);
    D.impact(ter, 'cannon_heavy', 390);
    assert.equal(ray()?.y, ter.ground[x], terrain);
  }
  const tunnel = begin('bridge', 'tunnel'), arch = tunnel.ter.damage.posts.find(p => p.roof);
  shoot(tunnel, arch.toes[0], 'cannon_giant', arch.top - 6);
  assert(arch.hp < arch.max, '桥面抢先吞掉了本应命中洞顶的炮弹');
  const b = begin('flag', SA.TerrainFields.floe());
  D.impact(b.ter, 'siege_cannon', mid);
  debug.place('p', mid);
  tick(60);
  assert(b.p.respawnCount === 1 && !b.p.dead && !b.p.immersion && !b.p.submerged);
}

// 真实射入桥孔，预损相邻墩后打断中央墩。塌落中仍能命中倾斜的梁，地面堆起残骸。
function collapse() {
  let b = field('bridge'), d = b.ter.damage;
  const [end, next, center, far] = d.posts;
  debug.place('p', mid);
  const before = b.p.yo;
  const pier = (p, id) => shoot(b, p.x - 20, id, p.y + 34, 1200, 0);
  pier(center, 'mg_s');
  assert.equal(center.hp, center.max);
  pier(next, 'cannon_giant');
  assert(next.hp > 0);
  pier(center, 'cannon_heavy'); pier(center, 'cannon_heavy');
  assert(!center.hp && !center.fall);
  tick(19);
  assert(center.fall > 0 && center.fall < 1 && b.p.yo > before);
  assert(api.surfaceAt(1, mid) > api.surfaceAt(1, mid + 72));
  tick(70);
  assert.equal(center.fall, 1);
  assert.equal(next.fall, 1);
  assert(end.hp && far.hp && b.p.yo > before + 30 && b.ter.ground[mid] < 648);
  assert.equal(api.surfaceAt(1, mid), b.ter.ground[mid]);
  b = field('bridge');
  debug.place('p', mid);
  tick(65);
  assert(b.ter.damage.posts.every(p => !p.fall), '正常车重压断完好桥梁');
  b.p.dryKg = 12360;
  tick(108);
  assert.equal(b.ter.damage.posts[2].fall, 1, '超载未压断桥梁');
  for (const name of ['quarry', 'mine', 'highland', 'dual_highland', 'tunnel']) {
    b = field(name); d = b.ter.damage;
    const p = d.posts[0], x = p.toes[0];
    debug.place('p', p.x);
    const top = b.p.yo;
    for (let i = 0; i < 2; i++) shoot(b, x, 'cannon_giant', p.roof ? p.top - 6 : undefined);
    tick(68);
    assert.equal(p.fall, 1, name);
    if (p.roof) assert(!b.ter.roofs.length);
    else assert(b.p.yo > top + 20, name + ' 未带车下落');
    if (d.posts[1]) assert.equal(d.posts[1].hp, d.posts[1].max, '相离高地被连带拆除');
  }
}

// 大理石下仍是城市管网。薄冰靠实车分力，厚冰岸可以碎裂但不能像河中央一样烧穿。
function river() {
  let b = field('parade');
  assert.equal(D.material(b.ter, mid), 'marble');
  shoot(b, mid, 'cannon_heavy');
  assert(column(b, mid).exposed && !b.ter.damage.vents.length);
  shoot(b, mid, 'mortar');
  assert.equal(b.ter.damage.vents[0].kind, 'steam');
  b = field('floe');
  const bank = b.ter.x0 + 17.8 * SA.K.CELL * 2;
  for (let j = 0; j < 8; j++) shoot(b, bank, 'flamer');
  assert(column(b, bank).depth > 0 && !b.ter.damage.danger.length);
  for (const quad of [false, true]) for (const hit of [false, true]) {
    b = start('floe', vehicle({ SA, rig }, quad, true), rig(false));
    if (hit) shoot(b, mid, 'cannon_s');
    assert(!b.ter.damage.danger.length);
    debug.place('p', mid);
    tick(150);
    const collapse = hit && !quad;
    assert.equal(!!b.p.dead, collapse);
    assert.equal(!!b.p.submerged, collapse);
    assert.equal(b.ter.damage.posts.filter(p => p.fall).length, collapse ? 1 : 0);
  }
  b = field('ford');
  const x = b.ter.x0 + 18.5 * SA.K.CELL * 2, river = b.ter.works.water;
  const level = river.pools[0].y, depth = river.depth(x);
  shoot(b, x, 'cannon_giant');
  assert(river.depth(x) > depth + 10 && river.pools[0].y === level && river.pools.length === 1);
  b = field('salient');
  const trench = b.ter.x0 + 20 * SA.K.CELL * 2;
  for (let j = 0; j < 3; j++) shoot(b, trench, 'cannon_giant');
  assert.equal(b.ter.materialAt(trench), 'marsh');
  // 分别拆左右岸，河床与对岸标高不得变化。塌落一侧的实车随剩余砖券滑向水面。
  for (const side of [0, 1]) {
    b = field('cutwater');
    const t = b.ter, post = t.damage.posts[side], far = t.damage.posts[1 - side];
    const bottom = t.at(mid), other = t.at(far.x);
    debug.place('p', post.x + (side ? 72 : -72));
    tick(30);
    const y = b.p.yo;
    shoot(b, post.x, 'cannon_giant'); shoot(b, post.x, 'cannon_giant');
    tick(80);
    assert.equal(post.fall, 1);
    assert(b.p.yo > y + 60 && t.works.water.depth(post.x) > 30);
    assert.equal(t.at(mid), bottom);
    assert.equal(t.at(far.x), other);
    assert.equal(far.hp, far.max);
  }
}

// 机关支柱沿用原本的逐件耐久。最后一根支柱断裂只带动本段，卷扬门和远端桥头不受牵连。
function relief() {
  for (const id of ['escarpment', 'hoist', 'railway', 'hadrian']) {
    const b = field(id), t = b.ter, [post, other] = t.damage.posts;
    debug.place('p', post.x - 65);
    debug.place('e', post.x + 320);
    tick(12);
    const top = t.at(post.x), y = b.p.yo;
    for (const c of post.members) {
      for (let j = 0; j < 4 && c.hp > 0; j++) shoot(b, (c.x0 + c.x1) / 2, 'cannon_giant', c.y0 - 6);
      if (c !== post.members.at(-1)) assert.equal(post.fall, 0);
    }
    tick(80);
    assert.equal(post.fall, 1);
    assert(t.at(post.x) > top + 30 && b.p.yo > y + 20);
    if (other) assert.equal(other.hp, other.max);
    if (id === 'hoist') assert.equal(t.works.gates.length, 1);
  }
}

// 城垛、铁墩紧挨上坡。由停止的重车在断面中心起步，检查回填后能否沿原来的陡坡脱困。
function climb() {
  for (const [id, i, dir] of [['hadrian', 1, 1], ['hadrian', 3, -1], ['railway', 1, 1]]) {
    for (const quad of [false, true]) {
      const v = vehicle({ SA, rig }, quad, true), other = rig(false);
      const b = start(id, dir > 0 ? v : other, dir > 0 ? other : v, 48);
      const s = dir > 0 ? b.p : b.e, post = b.ter.damage.posts[i];
      for (const c of post.members) {
        for (let j = 0; j < 4 && c.hp > 0; j++) shoot(b, (c.x0 + c.x1) / 2, 'cannon_giant', c.y0 - 6);
      }
      tick(68);
      assert(post.fall === 1 && post.y === b.ter.at(post.x));
      debug.place(s.side, post.x);
      b.replayDriver = a => { a.dir = a === s ? dir : 0; };
      for (let n = 0; n < 720 && (s.pivX - post.x) * dir < 195 && !s.dead; n++) tick(1);
      assert((s.pivX - post.x) * dir >= 195 && !s.dead && !s.tip, [id, i, dir, quad]);
    }
  }
}

// 裂解厂的油火、雾槽和周期喷口仍由机关管理。炸穿空地才接通埋管，闸板必须能落到新坑底。
function industrial() {
  const b = field('retort'), t = b.ter, { climate, gates } = t.works;
  for (const z of climate.zones) {
    shoot(b, z.x, 'cannon_giant');
    shoot(b, z.x, 'cannon_giant');
    assert.equal(z.y, t.at(z.x));
    assert.equal(column(b, z.x).layer, 'rock');
  }
  assert(!t.damage.vents.length && climate.zones[0].fire > 0);
  const gate = gates[0];
  shoot(b, gate.x, 'cannon_giant');
  assert(column(b, gate.x).exposed && !t.damage.vents.length);
  shoot(b, gate.x, 'cannon_heavy');
  assert.equal(t.damage.vents[0].kind, 'steam');
  tick(450);
  assert.equal(gate.down, 1);
  assert.equal(gate.pieces[0].y1, t.at(gate.x));
}

// 白垩断面分别从坡脚沉降。潮汐只改变水深，雷体、烟云和引爆点则与炮击后的沙床一起移动。
function coast() {
  for (const side of [0, 1]) {
    const b = field('dover'), t = b.ter, post = t.damage.posts[side], far = t.damage.posts[1 - side];
    const s = side ? b.e : b.p, toe = post.toes[0], bottom = t.at(mid);
    assert.equal(D.material(t, toe), 'marble');
    debug.place(s.side, post.x);
    tick(36);
    const y = s.yo;
    shoot(b, toe, 'cannon_giant'); shoot(b, toe, 'cannon_giant');
    tick(64);
    assert.equal(post.fall, 1);
    assert(s.yo > y + 36 && !s.dead && t.at(post.x) === post.top + post.drop);
    assert.equal(t.at(far.x), far.top);
    assert.equal(t.at(mid), bottom);
  }
  const b = field('dover'), t = b.ter, { water, climate } = t.works;
  const z = climate.zones[0], y = z.y, x = z.x + 45;
  shoot(b, x, 'cannon_heavy');
  assert(!z.spent && z.y > y + 10 && z.y === z.piece.y1 && z.y === t.at(z.x));
  climate.ignite(z.x, z.y, 6, b.e);
  assert(z.spent && !t.solids.includes(z.piece) && climate.clouds[0].y === z.y);
  assert.equal(column(b, x).layer, 'sand');
  const low = water.depth(x), ground = t.at(x);
  tick(360);
  assert(water.depth(x) > low + 40 && t.at(x) === ground);
  tick(360);
  assert.equal(water.depth(x), low);
}

campaign();
ground();
barrage();
layers();
ice();
routes();
challenges();
collapse();
river();
relief();
climb();
industrial();
coast();
console.log('地层、支撑与脱困通过，正向和反向的履带、四足脱困帧数', escape());
