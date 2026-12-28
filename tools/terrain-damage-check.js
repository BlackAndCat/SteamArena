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

// 两端车辆退出桥面，先把两根邻墩打到相同残血。中墩落地后不允许按左右遍历顺序先压垮一边。
function bridgeImpulse() {
  const b = field('bridge'), [a, left, center, right, z] = b.ter.damage.posts;
  debug.place('p', 100); debug.place('e', 1180);
  tick(5);
  for (const p of [left, right, center, center]) shoot(b, p.x - 20, 'cannon_giant', p.y + 34, 1200, 0);
  assert(left.hp && left.hp === right.hp && !center.hp);
  for (let frame = 0; frame < 72; frame++) {
    tick(1);
    assert(!left.load && !right.load && !center.load);
    assert.equal(left.hp, right.hp);
    assert.equal(left.fall, right.fall, '桥墩连锁下落受遍历方向影响');
    assert.equal(a.hp, z.hp);
    if (center.fall < 1) assert(left.hp && a.hp === a.max);
    if (left.fall < 1) assert.equal(a.hp, a.max);
  }
  assert(left.fall === 1 && a.hp > 0 && a.hp < a.max);
  for (const p of [left, center, right]) {
    assert.equal(api.surfaceAt(1, p.x), b.ter.ground[p.x]);
    assert.equal(debug.sweep(p.x, 500, p.x, 670).y, b.ter.ground[p.x]);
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

// 机关独占标高的场地不挂挖坑层。断桥仅允许砖券失稳，其他硬地允许浅损，不能挖成深井。
function permissions() {
  for (const id of ['tower', 'clock', 'pumphouse', 'balance', 'engine', 'express', 'channel']) {
    const b = field(id);
    assert(!b.ter.damage, id);
    assert.equal(D.material(b.ter, mid), 'bedrock', id);
    for (const gun of ['flamer', 'mortar', 'cannon_giant']) shoot(b, mid, gun);
    assert(!b.ter.damage && !b.ter.works.scars.length, id);
  }
  const bridge = field('cutwater');
  for (let i = 0; i < 4; i++) shoot(bridge, mid, 'cannon_giant');
  assert.equal(bridge.ter.damage.revision, 0);
  for (const id of ['hoist', 'railway', 'mooring', 'escarpment', 'karst', 'hadrian', 'dover']) {
    const b = field(id), t = b.ter, x = t.x0 + 6 * SA.K.CELL * 2;
    // 长城第一个城垛脚下是石基，外坡仍须能在松土里掘深。
    const stone = id === 'hadrian' ? t.x0 + 19.4 * SA.K.CELL * 2 : x;
    for (let i = 0; i < 8; i++) D.impact(t, 'cannon_giant', stone);
    assert.equal(column(b, stone).limit, 14, id);
    if (stone === x) assert.equal(t.at(x) - column(b, x).origin, 14, id);
    else assert.equal(column(b, x).limit, 32);
  }
  // 同一沟谷图纸的宽度、坡脚试验不能把暖砂岩意外换成渗水土层。
  for (const id of ['quarry', 'ridge', 'short', 'wide', 'original', 'notch', 'deep']) {
    const b = field(id), t = b.ter, x = t.x0 + 6 * SA.K.CELL;
    assert.equal(D.material(t, x), 'sandstone', id);
    for (let i = 0; i < 4; i++) shoot(b, x, 'cannon_heavy');
    assert.equal(column(b, x).layer, 'rock');
    assert.equal(column(b, x).depth, 32);
    assert.equal(t.damage.posts.length, id === 'quarry' || id === 'ridge' ? 2 : 0);
  }
}

// 厚冰两岸的浅坑允许两种底盘原地起步。贴边轰击可波及薄冰，但冰洞不能跨过图纸边线。
function iceBanks() {
  const G = 2 * SA.K.CELL;
  for (const u of [20, 33]) {
    const b = field('floe'), t = b.ter, x = t.x0 + u * G;
    shoot(b, x, 'siege_cannon');
    assert(t.damage.danger.length && t.damage.danger.every(z => z.left >= t.x0 + 20 * G && z.right <= t.x0 + 33 * G));
    assert(t.at(x) - column(b, x).origin <= 8);
  }
  for (const u of [18.1, 34.9]) for (const dir of [-1, 1]) for (const quad of [false, true]) {
    const b = start('floe', vehicle({ SA, rig }, quad, true), rig(false)), s = b.p, t = b.ter, x = t.x0 + u * G;
    for (let i = 0; i < 10; i++) shoot(b, x, 'siege_cannon');
    assert.equal(column(b, x).depth, 8);
    assert(!t.damage.danger.length);
    debug.place('e', x + 515); debug.place('p', x);
    b.replayDriver = a => { a.dir = a === s ? dir : 0; };
    for (let n = 0; n < 480 && dir * (s.pivX - x) < 130 && !s.dead; n++) tick(1);
    assert(dir * (s.pivX - x) >= 130 && !s.dead && !s.tip && !s.immersion, [u, dir, quad]);
  }
}

// 玻璃与朽木按实际分力逐块开裂。双组腿踏梁，履带横压邻板。重开后没有上一局的断板。
function panels() {
  const G = SA.K.CELL * 2;
  for (const [id, station, count] of [['crystal', 17.5, 6], ['pithead', 21.5, 2], ['pithead', 32.5, 2]]) {
    for (const heavy of [false, true]) for (const quad of [false, true]) {
      const b = start(id, vehicle({ SA, rig }, quad, heavy), rig(false));
      const t = b.ter, posts = t.damage.posts;
      assert.equal(posts.length, count);
      assert(posts.every(p => p.hp === p.max));
      debug.place('p', t.x0 + station * G);
      tick(140);
      assert.equal(posts.filter(p => p.fall === 1).length, heavy && !quad ? 1 : 0, [id, station, quad, heavy]);
      assert(!b.p.dead && !b.p.immersion);
    }
    const b = field(id), t = b.ter, glass = id === 'crystal';
    const i = station === 32.5 ? 1 : 0, p = t.damage.posts[i], y = t.at(p.x);
    const ray = () => debug.sweep(p.x, y - 40, p.x, y + 40).y;
    const seats = [p.x - p.reach, p.x + p.reach], before = seats.map(t.at);
    if (glass) {
      for (const x of [seats[0] - 1, seats[1], seats[1] + 1]) shoot(b, x, 'cannon_giant');
      assert.equal(t.damage.revision, 0, '铁梁命中穿透了邻板');
    }
    shoot(b, p.x, 'mg_s');
    assert.equal(p.hp, p.max);
    shoot(b, p.x, 'cannon_s');
    assert(p.hp > 0 && p.hp < p.max && ray() === y);
    shoot(b, p.x, 'cannon_heavy');
    tick(20);
    assert.equal(p.fall, 1);
    assert(t.at(p.x) > y + 10 && ray() === t.at(p.x));
    assert.equal(D.material(t, p.x), 'bedrock');
    assert.deepEqual(seats.map(t.at), before);
    assert(t.damage.posts.every(q => q === p || q.hp === q.max));
    assert(!t.damage.vents.length && t.damage.danger.every(z => z.kind === p.kind));
    const revision = t.damage.revision;
    for (let j = 0; j < 50; j++) D.impact(t, 'cannon_giant', p.x);
    assert.equal(t.damage.revision, revision);
  }
  // 从右廊最短的一块开始逐块击碎，梁座始终保持原高。刃口分担的三成重量只压它撑住的那块。
  const hall = field('crystal'), glass = hall.ter.damage.posts;
  tick(6);
  const support = hall.p.support;
  hall.p.support = { points: [{ x: glass[0].x - 64, load: 0.7 }], brace: { x: glass[0].x, load: 0.3 } };
  D.step(hall, dt, api);
  hall.p.support = support;
  assert.equal(glass[0].load, hall.p.mass * 0.3);
  assert(glass.slice(1).every(p => !p.load));
  for (const p of [...glass].reverse()) {
    const l = p.x - p.reach, r = p.x + p.reach, seats = [l, r].map(hall.ter.at);
    shoot(hall, p.x, 'cannon_giant');
    tick(12);
    assert.equal(p.fall, 1);
    assert.deepEqual([l, r].map(hall.ter.at), seats);
    assert(glass.every(q => q.x >= p.x || q.hp === q.max));
  }
  // 同样的火焰能烧断朽木，不能烧穿玻璃。静置在破口不产生行程磨损。
  for (const id of ['crystal', 'pithead']) {
    const b = field(id), p = b.ter.damage.posts[0];
    for (let i = 0; i < 20; i++) shoot(b, p.x, 'flamer');
    tick(12);
    assert.equal(p.hp, id === 'pithead' ? 0 : p.max);
    if (p.hp) shoot(b, p.x, 'cannon_giant');
    tick(15);
    debug.place('p', p.x); tick(50);
    const hp = b.p.v.body[10].map(c => c?.hp);
    tick(120);
    assert.deepEqual(b.p.v.body[10].map(c => c?.hp), hp);
  }
  const b = field('pithead'), t = b.ter, x = t.x0 + 26.5 * G;
  shoot(b, x, 'mortar');
  assert(!t.damage.danger.length);
  shoot(b, x, 'cannon_heavy');
  assert(t.damage.danger.some(z => z.kind === 'slag' && z.left <= x && z.right >= x));
  debug.place('p', x);
  const cell = b.p.v.body[10][12], hp = cell.hp;
  tick(45);
  assert(cell.hp < hp && b.p.heat > b.e.heat);
}

// 实车压过碎片按行程磨损，停住或倒车不磨。矿井两侧允许等货台一个升降周期，不能困在断面。
function escapePanels() {
  for (const [id, u, side] of [['crystal', 16.25, 'p'], ['crystal', 38.25, 'e'], ['pithead', 21.5, 'p'], ['pithead', 32.5, 'e']]) {
    for (const dir of [-1, 1]) for (const quad of [false, true]) {
      const v = vehicle({ SA, rig }, quad, true);
      const left = side === 'p', b = left ? start(id, v, rig(false)) : start(id, rig(false), v);
      const s = b[side], t = b.ter, x = t.x0 + u * SA.K.CELL * 2;
      const hp = () => s.v.body[10].reduce((a, c) => a + (c?.hp || 0), 0);
      debug.place(left ? 'e' : 'p', left ? 1690 : -170); debug.place(side, x - dir * 140);
      shoot(b, x, 'cannon_giant'); tick(30);
      const before = hp();
      b.replayDriver = a => { a.dir = a === s ? dir : 0; };
      for (let n = 0; n < 960 && dir * (s.pivX - x) < 132 && !s.dead; n++) tick(1);
      assert(dir * (s.pivX - x) >= 132 && !s.dead && !s.tip, [id, u, dir, quad]);
      assert.equal(hp() < before, dir === (left ? 1 : -1) && !(quad && id === 'crystal'), [id, u, dir, quad]);
    }
  }
}

// 货台先升起再挨炮。导轨跟原台缘对齐，爆心不跨高差掏空岸脚，降下后再打远处也不能把旧坑抹平。
function liftCrater() {
  for (const i of [0, 1]) for (const dir of [1, -1]) {
    const heavy = vehicle({ SA, rig }, true, true), side = i ? 'e' : 'p';
    const b = i ? start('pithead', rig(false), heavy) : start('pithead', heavy, rig(false));
    const t = b.ter, c = t.works.motion.cells[i];
    const edge = dir > 0 ? c.x0 : c.x1, bank = edge - dir * 1.92, x = edge + dir * 32;
    tick(Math.ceil((c.delay + 1.6) / dt));
    assert.equal(c.lift, 146);
    shoot(b, edge, 'cannon_giant');
    assert(!t.damage.grid, '首次命中导轨挖动了邻地');
    shoot(b, x, 'cannon_giant');
    const p = column(b, x), depth = p.depth;
    assert(depth > 0 && depth <= 14 && Math.abs(p.origin - c.rest) < 1e-6);
    assert.equal(column(b, edge).limit, 0);
    assert.equal(column(b, bank).limit, 0);
    assert(!t.damage.grid.some(q => dir * (q.x - edge) < 0 && q.depth), '高台炮坑穿过了下方固定岸');
    const check = () => {
      assert(Math.abs(t.at(edge) - c.y) < 1e-6 && Math.abs(t.at(bank) - c.rest) < 1e-6);
      const y = c.y + depth;
      assert(Math.abs(t.at(x) - y) < 1e-6 && Math.abs(debug.sweep(x, y - 6, x, y + 6).y - y) < 1e-6);
    };
    check();
    // 从岸边反打，陡坡可能自然回填，平台不能受到隔空爆破。
    const shore = edge - dir * 32, y = t.at(shore);
    assert(Math.abs(debug.sweep(shore, y - 6, shore, y + 6).y - y) < 1e-6);
    shoot(b, shore, 'cannon_giant');
    check();
    tick(220);
    assert(!c.lift);
    check();
    const profile = t.damage.grid.filter(q => Math.abs(q.x - edge) < 120).map(q => q.depth);
    shoot(b, t.x0 + 27 * SA.K.CELL * 2, 'cannon_giant');
    assert(t.damage.danger.some(z => z.kind === 'slag'));
    assert.deepEqual(t.damage.grid.filter(q => Math.abs(q.x - edge) < 120).map(q => q.depth), profile);
    tick(548);
    assert.equal(c.lift, 146);
    check();
    tick(220);
    assert(!c.lift);
    check();
    // 双节四足从台上跨过曾同时挨炮的接缝，车尾也要离开导轨。
    const s = b[side];
    debug.place(side, edge + dir * 108); tick(8);
    b.replayDriver = a => { a.dir = a === s ? -dir : 0; };
    for (let frame = 0; frame < 390 && dir * (edge - s.pivX) < 169 && !s.dead; frame++) tick(1);
    assert(dir * (edge - s.pivX) >= 169 && !s.dead && !s.tip, [i, dir]);
  }
}

// 补给与炮座按同一基准落位。即使旁边炸出斜坑，拉杆、护板与主体仍保持整套高度差。
function stationFootings() {
  for (const id of ['salient', 'retort', 'hadrian']) {
    const b = field(id), t = b.ter;
    for (const a of t.works.stations.items) {
      const y = a.y, offsets = a.parts.map(p => p.y1 - y);
      for (let i = 0; i < 3; i++) D.impact(t, 'cannon_heavy', a.x - 17);
      tick(2);
      if (a.kind === 'telegraph' || a.kind === 'oven') assert(a.y > y);
      assert.equal(a.y, t.at(a.x));
      a.parts.forEach((p, i) => assert(Math.abs(p.y1 - a.y - offsets[i]) < 1e-6, a.kind));
    }
  }
}

campaign();
liftCrater();
stationFootings();
permissions();
iceBanks();
panels();
escapePanels();
ground();
barrage();
layers();
ice();
routes();
challenges();
collapse();
bridgeImpulse();
river();
relief();
climb();
industrial();
coast();
console.log('地层、支撑与脱困通过，正向和反向的履带、四足脱困帧数', escape());
