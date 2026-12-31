// 地面破坏回归。实弹从指定位置进入正式积分，预瞄和车身拟合仍走游戏自己的接口。
// 运行 node tools/terrain-damage-check.js。全程独立新局，不读取真人存档。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');
const { SA, debug, rig, start, api, part } = lab();
const D = SA.TerrainDamage;
const dt = 1 / 60, mid = 640;
const field = (id, quad = false) => start(id, rig(quad), rig(!quad));
const tick = n => { for (let i = 0; i < n; i++) debug.step(dt); };
const groundY = (t, x) => t.at ? t.at(x) : t.ground[Math.round(x)];
const column = (b, x) => D.sample(b.ter.damage, x);

// 故意压低弹道，保证一帧可接触地面，便于区分不同武器和重复轰击的结果。
function shell(b, x, id, y = groundY(b.ter, x) - 6, vx = 0, vy = 960) {
  const weapon = SA.MODULES[id];
  b.shots.push({ x, y, vx, vy, g: 0, from: b.p, to: b.e, targets: [b.e],
    weaponCell: { id }, weapon, dmg: weapon.dmg, big: weapon.dmg >= 60, originX: x, originY: y });
}
function shoot(...args) {
  shell(...args);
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

// 浅坑也须留出完整的落脚面。分别在单坑旁起步、从坑外驶入和穿过相交的两坑，不更改脚掌判据。
function shallowFooting() {
  const cases = [
    ['lane-dirt', 'cannon_s', [0], -18],
    ['lane-stone', 'mortar', [0], -116],
    ['pithead', 'mortar', [0], -18],
    ['floe', 'cannon_s', [0], -46],
    ['pithead', 'cannon_s', [-29, 34], -98],
  ];
  for (const [id, weapon, offsets, from] of cases) for (const dir of [1, -1]) {
    const v = vehicle({ SA, rig }, true, true), side = dir > 0 ? 'p' : 'e';
    const b = dir > 0 ? start(id, v, rig(false)) : start(id, rig(false), v);
    const t = b.ter, s = b[side];
    // 货台故意偏离中心列，流冰则压首块中央，左右使用镜像落点。
    let x = mid;
    if (id === 'pithead') {
      const rail = t.works.motion.cells[dir > 0 ? 0 : 1];
      x = (rail.x0 + rail.x1) / 2 + dir * 2;
    } else if (id === 'floe') x = t.damage.posts.at(dir > 0 ? 0 : -1).x;
    const y = t.at(x);
    debug.place('p', t.x0 + 230); debug.place('e', t.x0 + t.len - 230);
    for (const offset of offsets) shoot(b, x + dir * offset, weapon);
    assert(t.at(x) > y && t.at(x) - y < 9, [id, dir, weapon]);
    debug.place(side, x + dir * from);
    let drive = 0;
    b.replayDriver = a => { a.dir = a === s ? drive : 0; };
    for (let i = 0; i < 360 && dir * (s.pivX - x) < 88; i++) {
      if (i === 18) drive = dir;
      tick(1);
      assert(!s.dead && !s.tip && s.support.stable, [id, dir, weapon, i]);
      const feet = s.support.points.filter(p => p.load);
      assert(feet.length && feet.every(p => !p.air && !p.swing && !p.wait && Math.abs(p.y - t.at(p.x)) < 1e-6));
    }
    assert(dir * (s.pivX - x) >= 88, [id, dir, weapon]);
  }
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

// 草场的列距带小数。爆心在左右两侧恰好相隔一个喷火半径时不烧中心，向内一点再烧到。
function burnEdge() {
  for (const dir of [-1, 1]) {
    const { ter } = field('lane-grass'), d = ter.damage;
    const edge = mid + dir * 37, inside = edge - dir * 1e-7;
    D.impact(ter, 'flamer', edge);
    assert.equal(D.sample(d, mid).char, false);
    D.impact(ter, 'flamer', inside);
    assert.equal(D.sample(d, mid).char, true);
    for (const p of d.grid) {
      assert.equal(p.char, Math.abs(p.x - edge) < 37 || Math.abs(p.x - inside) < 37);
      assert.equal(p.depth, 0);
    }
    // 同处复烧既不重建，也不应再逐列扫过远处地面。只统计触及的不同列，不依赖机器计时。
    const seen = new Set(), revision = d.revision;
    for (const p of d.grid) {
      const x = p.x;
      Object.defineProperty(p, 'x', { get() { seen.add(x); return x; } });
    }
    D.impact(ter, 'flamer', inside);
    assert.equal(d.revision, revision);
    assert(seen.size < d.grid.length / 2, '原地复烧扫描了远处地面');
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
    // 喷流以模块外框相交为准，擦到右端仍需退离，不能套用冰洞右端的刹停规则。
    const edge = { dir: -1, vx: 0, floorContacts: [{ x: vents[0].x + 10, load: 1 }] };
    D.steer(b.ter, edge, () => true);
    assert.equal(edge.dir, 1);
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
  const rim = { dir: -1, vx: 0, floorContacts: [{ x: b.ter.damage.danger[0].right, load: 1 }] };
  D.steer(b.ter, rim, () => true);
  assert.equal(rim.dir, 0, '炉渣右端未受热，朝坑内行驶时只需停车');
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

// 桥下轮廓保持逐像素精度。最高点可随沉降向下移，缺口左侧的坡度也受右邻列影响。
function checkBridgeBed(t) {
  const bed = t.damage.bed;
  assert.equal(bed.peak, Math.min(...t.ground));
  assert.equal(bed.points.length, t.ground.length);
  for (const p of bed.points) {
    const slope = p.x < t.len ? t.ground[p.x + 1] - t.ground[p.x] : 0;
    assert.equal(p.y, t.ground[p.x]);
    assert.equal(p.slope, slope);
    assert.equal(p.norm, Math.hypot(1, slope));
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

  // 首发挖到桥下，紧跟的机枪弹在同一步内就要命中新坑，不能延用步初的坡面或法线。
  const volley = field('bridge'), t = volley.ter, y = t.ground[x];
  shell(volley, x, 'cannon_giant', y - 10, 0, 1800);
  shell(volley, x, 'mg_s', y - 10, 0, 1800);
  const [first, second] = volley.shots;
  tick(1);
  assert.equal(first.contact.y, y);
  assert(second.contact.y > y);
  const ray = debug.sweep(x, y - 10, x, y + 40, 1);
  assert.equal(second.contact.x, ray.x);
  assert.equal(second.contact.y, ray.y);
  checkBridgeBed(t);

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
  // 同一落点既有桩又有可塌土台。先拆土时地脚依旧挡弹，先断墩时碎砖须随土台继续下沉。
  // 两层都倒后，梁端、砖顶与旧地形的碰撞面要一致，后来在碎砖上炸坑也不能再留下悬梁。
  for (const id of ['mine', 'hills', 'dual_highland', 'tunnel']) for (const [bankFirst, wait] of [[true, 40], [false, 40], [true, 14]]) {
    const b = begin('bridge', id), t = b.ter, d = t.damage;
    const bank = d.posts.find(p => p.toes), pier = d.posts[id === 'dual_highland' ? 1 : 2];
    const x = pier.x, ground = t.ground[x], top = pier.y, toe = bank.toes[0];
    debug.place('p', 110); debug.place('e', 1170);
    // 等到第一层落定，或在第十四步追击，让两层同时下落。
    for (const [bankShot, steps] of [[bankFirst, wait], [!bankFirst, 40]]) {
      for (let i = 0; i < 2; i++) {
        if (bankShot) shoot(b, toe, 'cannon_giant', bank.roof ? bank.top - 6 : undefined);
        else shoot(b, x - 18, 'cannon_giant', pier.y + 21, 1440, 0);
      }
      let last = t.ground[x];
      for (let n = 0; n < steps; n++) {
        if (wait === 14 && !bankShot && n === 6) {
          assert(bank.fall < 1 && pier.fall > 0);
          const depth = column(b, x).depth;
          shoot(b, x, 'mortar');
          assert(column(b, x).depth > depth);
          last = t.ground[x];
        }
        tick(1);
        assert(Math.abs(t.ground[x] - last) < 4, id + ' 叠层垮塌时地基跳变');
        last = t.ground[x];
        assert.equal(pier.floor, last);
        if (n === 0 || n === 15 || n === steps - 1) checkBridgeBed(t);
        if (pier.hp) {
          assert.equal(pier.y, top);
          assert.equal(debug.sweep(x - 10, last - 4, x + 10, last - 4).result.cover.post, pier);
        } else if (pier.fall === 1) assert.equal(api.surfaceAt(1, x), last);
      }
      assert.equal((bankShot ? bank : pier).fall === 1, steps === 40);
    }
    // 实弹炸出的坑深可能因先后顺序不同，扣掉挖深再对照台地落程和二十六像素高的碎砖。
    const sink = bank.roof ? 0 : (bank.floor - ground) * 0.72;
    assert(Math.abs(t.ground[x] - column(b, x).depth - (ground + sink - 26)) < 1e-4);
    const before = t.ground[x];
    shoot(b, x, 'cannon_giant');
    assert(t.ground[x] > before && t.ground[x] === api.surfaceAt(1, x));
    assert.equal(debug.sweep(x, before - 6, x, t.ground[x] + 6).y, t.ground[x]);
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

// 低位机枪从同一停车点瞄准敌方车头。分别拆掉内、外坡脚，只准本岸落下并打开射界。
function chalkSight() {
  for (const id of ['ridge', 'quarry']) for (const side of ['p', 'e']) for (const inner of [false, true]) {
    const b = field(id), t = b.ter, left = side === 'p', other = left ? 'e' : 'p';
    const s = b[side], gun = s.weapons.findIndex(w => w.cell.id === 'mg_s');
    const [p, far] = left ? t.damage.posts : t.damage.posts.slice().reverse(), bed = t.at(mid);
    const foot = left ? t.points[inner ? 4 : 1] : t.points.at(inner ? -5 : -2);
    const toe = foot.x + (inner ? -42 : 42) * (left ? 1 : -1);
    assert(p.toes.includes(toe));
    const aim = (x = 545) => {
      debug.place(side, left ? -257 : 1537);
      debug.place(other, left ? x : 1280 - x);
      return part(other, 'mg_s');
    };
    assert.equal(debug.trace(side, gun, ...aim().xy).blocked, 'hill');
    // 拆坡时先把车移出爆心，实射前放回原位，排除战损对命中的干扰。
    debug.place('p', -476); debug.place('e', 1756);
    shoot(b, toe, 'cannon_giant'); shoot(b, toe, 'cannon_giant');
    tick(50);
    assert(p.fall === 1 && far.hp === far.max && t.at(far.x) === far.top && t.at(mid) === bed);
    // 原停车点拆坡后不再挡弹，但对岸仍在机枪射程外。让靶车靠近再验证六发实射。
    const distant = debug.trace(side, gun, ...aim().xy);
    assert(!distant.blocked && !distant.hit && distant.contact?.key === 'range');
    const a = aim(330), ray = debug.trace(side, gun, ...a.xy), ready = b.t + 0.9;
    assert(ray.hit?.r === a.r && ray.hit.c === a.c);
    const dealt = s.dealt;
    b.replayDriver = v => {
      if (v !== s) return;
      s.target = a; s.sel = 'mg_s';
      s.fireHeld = b.t > ready && s.events.fire < 6;
    };
    tick(240);
    assert(s.events.fire === 6 && s.dealt > dealt);
  }
}

// 先炸低支撑中心，再拆坡脚。断裂碎屑从当时的地面飞出，桥墩和洞拱断在上层，落地统一取回填面。
function debrisHeight() {
  for (const name of ['quarry', 'mine', 'dover', 'bridge', 'tunnel']) {
    const b = field(name), t = b.ter, p = t.damage.posts[name === 'bridge' ? 2 : 0];
    const high = name === 'bridge' || name === 'tunnel', events = [];
    if (!high) {
      shoot(b, p.x, 'cannon_giant');
      assert(groundY(t, p.x) > p.top + 8);
    }
    b.onEvent = (type, e) => {
      if (type !== 'terrainDamage' || e.x !== p.x || e.kind !== p.kind || e.action === 'chip') return;
      events.push(e.action);
      const y = high && e.action === 'fracture' ? p.top : groundY(t, p.x);
      assert.equal(e.y, y, name + ' 的碎屑没有对齐断面');
    };
    for (let i = 0; i < 2; i++) {
      if (name === 'bridge') shoot(b, p.x - 20, 'cannon_giant', p.y + 34, 1200, 0);
      else shoot(b, p.toes[0], 'cannon_giant', p.roof ? p.top - 6 : undefined);
    }
    tick(48);
    assert.deepEqual(events, ['fracture', 'collapse'], name);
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
    // 砖墙和树干随本岸下沉。每步同时检查底座、尺寸和从上方射来的第一落点。
    const z = t.solids[side], x = (z.x0 + z.x1) / 2, base = z.y1, height = z.y1 - z.y0;
    shoot(b, post.x, 'cannon_giant'); shoot(b, post.x, 'cannon_giant');
    for (let i = 0; i < 80; i++) {
      tick(1);
      assert.equal(z.y1, t.at(x));
      assert(Math.abs(z.y1 - z.y0 - height) < 1e-6);
      assert.equal(debug.sweep(x, z.y0 - 12, x, z.y1).result.cover, z);
    }
    assert(z.y1 > base + 30);
    assert.equal(post.fall, 1);
    assert(b.p.yo > y + 60 && t.works.water.depth(post.x) > 30);
    assert.equal(t.at(mid), bottom);
    assert.equal(t.at(far.x), other);
    assert.equal(far.hp, far.max);
  }
}

// 同一辆五节履带重车分别停在两岸。向断面多进十六像素才超过八吨弯载，
// 有预伤的砖券则在原停车点也会断。两侧都断后，给重车留出从缓段倒回梁根的路线。
function abutments() {
  const tank = () => SA.V.fromAscii('', ['........', '........', '....M...', '..OKH...', '..WOHAC.', '..TTTTT.'], [[3, 4], [4, 4]]);
  for (const [distance, damaged] of [[80, false], [64, false], [80, true]]) {
    // 预损组去掉旧图的梁根折点，验证梁根落在直段中间时，垮塌也不能拉低岸边。
    const spec = SA.TerrainFields.cutwater();
    if (damaged) spec.profile = spec.profile.filter(([u]) => u !== 16.4);
    const b = start(spec, tank(), tank()), t = b.ter, [left, right] = t.damage.posts;
    const bed = t.at(mid), bank = t.at(left.anchor), events = [];
    for (const z of t.solids.slice()) shoot(b, (z.x0 + z.x1) / 2, 'cannon_giant', z.y0 - 6);
    for (const p of [left, right]) {
      if (damaged) shoot(b, p.x, 'cannon_giant');
      assert(p.hp > 0 && (p.hp < p.max) === damaged && p.tons === 8);
    }
    b.onEvent = (type, e) => { if (type === 'terrainDamage' && e.kind === 'abutment') events.push(e); };
    debug.place('p', left.x - distance);
    debug.place('e', right.x + distance);
    tick(18);
    const collapse = damaged || distance === 64;
    for (const p of [left, right]) {
      assert(p.hp && p.load > 0 && (p.load > p.tons) === (distance === 64));
      assert.equal(p.strain > 0, collapse);
    }
    tick(118);
    assert.equal(t.at(mid), bed);
    assert.equal(t.at(left.anchor), bank);
    for (const p of [left, right]) {
      assert.equal(p.fall, collapse ? 1 : 0);
      assert.deepEqual(events.filter(e => e.x === p.x).map(e => e.action), collapse ? ['fracture', 'collapse'] : []);
    }
    if (!damaged) continue;
    b.replayDriver = s => { s.dir = s === b.p ? -1 : 1; };
    tick(560);
    assert(!b.p.dead && !b.e.dead && !b.p.tip && !b.e.tip);
    assert(b.p.pivX < left.anchor - 48 && b.e.pivX > right.anchor + 48);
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

// 城垛、铁墩和岩肩紧挨上坡。由停止的重车在断面中心起步，检查回填后能否沿原来的陡坡脱困。
function climb() {
  for (const [id, i, dir] of [['hadrian', 1, 1], ['hadrian', 3, -1], ['railway', 1, 1],
    ['escarpment', 1, 1], ['escarpment', 1, -1]]) {
    for (const quad of [false, true]) {
      const v = vehicle({ SA, rig }, quad, true), other = rig(false);
      const b = start(id, dir > 0 ? v : other, dir > 0 ? other : v, 48);
      const s = dir > 0 ? b.p : b.e, post = b.ter.damage.posts[i];
      // 单测支座沉降，使用无爆风的攻城炮，避免先引爆紧挨岩肩的药车。
      for (const c of post.members) {
        for (let j = 0; j < 4 && c.hp > 0; j++) shoot(b, (c.x0 + c.x1) / 2, 'siege_cannon', c.y0 - 6);
      }
      // 第二簇岩柱旁的药车随地面沉降，桶顶相对底盘的高度和射线的第一落点都要保持。
      if (id === 'escarpment' && dir === 1 && !quad) {
        const a = b.ter.works.stations.items[0], top = a.barrels.at(-1), base = a.y, h = base - top.y0;
        for (let n = 0; n < 68; n++) {
          tick(1);
          assert.equal(a.body.y1, b.ter.at(a.x));
          assert(Math.abs(a.y - top.y0 - h) < 1e-6);
          assert.equal(debug.sweep(a.x, top.y0 - 10, a.x, a.y).result.cover, top);
        }
        assert(a.y > base + 10);
      } else tick(68);
      assert(post.fall === 1 && post.y === b.ter.at(post.x));
      debug.place(s.side, post.x);
      assert.equal(s.vx, 0);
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
  // 闸边中弹时，脚下标高在炮弹结算中改变。横梁和铁帘须立即跟随，不能到下步才合缝。
  for (const id of ['retort', 'hoist']) for (const phase of [1.61, 2.02, 3.93]) for (const dir of [-1, 1]) {
    const b = field(id), t = b.ter, a = t.works.gates[0], foot = a.pieces[0];
    tick(Math.floor((a.delay + phase) / dt) - 1);
    const floor = a.floor;
    shoot(b, (dir > 0 ? foot.x1 : foot.x0) + dir * 13, 'cannon_giant');
    assert(a.down > 0 && a.floor > floor && a.floor === t.at(a.x));
    for (const p of a.pieces) assert.equal(p.y1, p.rest + (a.floor - foot.rest) * a.down);
    assert.equal(a.shutter.y1, a.pieces.at(-1).y0);
    if (a.down === 1) assert.equal(debug.sweep(a.x, a.floor - 1, a.x, a.floor - 90).t, 0);
  }
}

// 直坡直接接潮滩平台。对照剖面上的两个坡脚，不能直接把支座自报的位置当作命中依据。
function cliffFeet() {
  const spec = SA.TerrainFields.dover();
  spec.profile = [[0, 4.44], [10, 4.44], [16, 1.47], [19, 1.47], [24, 0.16],
    [35, 0.16], [39, 1.41], [41, 1.41], [46, 3.41], [56, 3.41]];
  const b = field(spec), t = b.ter, [west, east] = t.damage.posts;
  for (const [p, toe, dir] of [[west, t.points[2].x, -1], [east, t.points.at(-3).x, 1]]) {
    assert.equal(p.toes[0], toe);
    shoot(b, toe + dir * 46, 'cannon_giant');
    assert.equal(p.hp, p.max);
    // 斜面接触取弹丸外缘，留出半径，确保实际落点进入坡脚的四十五像素范围。
    shoot(b, toe + dir * 40, 'cannon_giant');
    assert(p.hp > 0 && p.hp < p.max);
    D.impact(t, 'cannon_giant', toe);
  }
  // 西崖前坡长于平台后的回填范围。最后一列仍须跟着崖顶沉降，坡脚本身留在原标高。
  tick(36);
  for (const [p, dir] of [[west, -1], [east, 1]]) {
    const toe = p.toes[0], reach = Math.abs(toe - p.x), grid = t.damage.grid;
    const i = grid.findIndex(q => q.x === toe), q = grid[i + dir];
    assert.equal(p.fall, 1);
    assert.equal(grid[i].base, grid[i].origin);
    assert.equal(q.base, q.origin + p.drop * (1 - Math.abs(q.x - p.x) / reach));
  }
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

// 两块薄冰共用一条缝。轮或脚恰好压线时，全车实载应只分一次，不能因块宽不是整数而丢失或多计。
function iceSeams() {
  for (const [id, seam] of [['floe', 452.8], ['canal', 596.8]]) for (const quad of [false, true]) {
    const b = start(id, vehicle({ SA, rig }, quad, false), rig(false));
    debug.place('p', seam + (quad ? 28 : 11));
    tick(1);
    const points = b.p.support.points, posts = b.ter.damage.posts;
    assert(points.some(q => q.load && Math.abs(q.x - seam) < 1e-6));
    const first = points.reduce((n, q) => n + (q.x < seam ? q.load * b.p.mass : 0), 0);
    assert(Math.abs(posts[0].load - first) < 1e-6, [id, quad, first, posts[0].load]);
    const carried = posts.reduce((n, p) => n + p.load, 0);
    assert(Math.abs(carried - b.p.mass) < 1e-6, [id, quad, carried, b.p.mass]);
  }
  // 冰洞两端由相邻列中线给出。即使两列相减有浮点尾差，压左线也应进水，压右线应退水。
  for (const [id, x] of [['lane-ice', 457], ['canal', 569], ['floe', 414]]) {
    const b = field(id), t = b.ter;
    D.impact(t, 'cannon_heavy', x);
    const [hole] = t.damage.danger;
    assert(hole?.kind === 'deep');
    for (const u of [hole.left - 0.01, hole.left, hole.right - 0.01, hole.right, hole.right + 0.01]) {
      b.p.support = { points: [{ x: u, load: 1 }] };
      D.step(b, dt, api);
      const wet = u >= hole.left && u < hole.right;
      assert.equal(!!b.p.immersion, wet, [id, u]);
      // 有远射手段时，在冰上朝洞口行驶只刹停，压进水里的轮足才需要反向脱离。
      const dir = u < x ? 1 : -1;
      b.p.dir = dir;
      D.steer(t, b.p, () => true);
      assert.equal(b.p.dir, wet ? -dir : 0, [id, u]);
    }
  }
}

// 两岸使用同样的底盘和入水方向。打击时先把两车放在岸外，避免弹片或碰撞干扰冰面的承重。
function shotAtBank(dir, quad, distance, id) {
  const v = vehicle({ SA, rig }, quad, !quad), left = dir > 0, side = left ? 'p' : 'e';
  const b = start('floe', left ? v : rig(false), left ? rig(false) : v), t = b.ter;
  const edge = t.x0 + (left ? 20 : 33) * 2 * SA.K.CELL;
  debug.place('p', -420); debug.place('e', 1680);
  b.p.isAI = true;
  b.replayDriver = a => { a.dir = 0; };
  shoot(b, edge + dir * distance, id);
  return { b, s: b[side], side, t, edge };
}

// 同一发炮在两岸都只削薄首块冰。重车压断后，洞沿要与岸线保持相同距离，岸边浅痕不得额外下沉。
function iceBreaks() {
  for (const dir of [1, -1]) {
    const { b, s, side, t, edge } = shotAtBank(dir, false, 55, 'cannon_s');
    const p = t.damage.posts.at(dir > 0 ? 0 : -1), y = t.at(edge);
    assert(y > column(b, edge).origin);
    assert.equal(t.damage.danger.length, 0);
    debug.place(side, p.x);
    let wet = false;
    for (let i = 0; i < 140; i++) {
      tick(1);
      if (s.immersion) wet = true;
    }
    assert.equal(p.fall, 1);
    assert.equal(t.at(edge), y);
    assert.equal(t.damage.danger.length, 1);
    const hole = t.damage.danger[0];
    assert.equal(dir * ((dir > 0 ? hole.left : hole.right) - edge), 24);
    assert(wet && !s.immersion && !s.dead && !s.tip);
  }
}

// 从厚冰连续驶入已经炸开的洞沿，收油后倒回。分别核实履带和四足确实入水、退水、驶回厚冰。
function iceRetreat() {
  for (const dir of [1, -1]) for (const quad of [false, true]) {
    const { b, s, side, t, edge } = shotAtBank(dir, quad, quad ? 10 : 40, 'mortar');
    const pos = () => dir * (s.pivX - edge);
    assert(t.damage.danger.length);
    debug.place(side, edge - dir * 188);
    let drive = dir, wet = false, stop = 0;
    b.replayDriver = a => { a.dir = a === s ? drive : 0; };
    for (let i = 1; i <= 1000 && !s.dead; i++) {
      tick(1);
      if (s.immersion) wet = true;
      if (!stop && pos() >= 62.4) { stop = i; drive = 0; }
      if (stop && i - stop === 8) drive = -dir;
      if (stop && pos() < -125) break;
    }
    assert(stop && wet && pos() < -125 && !s.immersion && !s.dead && !s.tip, [side, quad]);
  }
}

// 重履带调换两件等宽上装，令梁两边各承受约 2.6 吨。单板未超载，两侧弯载应在同一步压断两板。
function sharedBeam() {
  const v = vehicle({ SA, rig }, false, true), row = v.body[7];
  [row[6], row[8]] = [row[8], row[6]];
  assert(SA.V.stats(v).canDeploy);
  for (const reverse of [false, true]) {
    const b = start('crystal', v, rig(false)), posts = b.ter.damage.posts, [l, r] = posts;
    if (reverse) posts.reverse();
    debug.place('p', (l.x + r.x) / 2);
    for (let n = 0; n < 150 && l.hp && r.hp; n++) tick(1);
    assert([l, r].every(p => p.load > 0 && p.load < p.tons && !p.hp), '邻板先后次序改变了同帧弯载');
    assert.equal(l.fall, r.fall);
    tick(10);
    assert([l, r].every(p => !p.load && p.fall === 1));
  }
}

// 玻璃与朽木按实际分力逐块开裂。双组腿踏梁，履带横压邻板。重开后没有上一局的断板。
function panels() {
  const G = SA.K.CELL * 2;
  for (const [id, station, count] of [['crystal', 17.5, 6], ['pithead', 21.5, 2], ['pithead', 32.5, 2]]) {
    for (const heavy of [false, true]) for (const quad of [false, true]) {
      const b = start(id, vehicle({ SA, rig }, quad, heavy), rig(false));
      const t = b.ter, posts = t.damage.posts.filter(p => p.kind === (id === 'crystal' ? 'glass' : 'rotten'));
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
      // 此项只查碎片的正反行程磨损。等待货台时隔离冷壳自重压穿，承载、露渣与烫伤另由 coldSlag 专测。
      if (id === 'pithead') for (const post of t.damage.posts) if (post.kind === 'slag') post.tons = Infinity;
      const hp = () => s.v.body[10].reduce((a, c) => a + (c?.hp || 0), 0);
      debug.place(left ? 'e' : 'p', left ? 1690 : -170); debug.place(side, x - dir * 140);
      shoot(b, x, 'cannon_giant'); tick(30);
      const before = hp();
      b.replayDriver = a => {
        a.dir = a === s ? dir : 0;
        // 此项原本允许等货台。强制行驶指令也须经过正式升降预警，否则会主动冲入正在升起的台底。
        if (id === 'pithead' && a === s) t.works.motion.steer(a);
      };
      for (let n = 0; n < 960 && dir * (s.pivX - x) < 132 && !s.dead; n++) tick(1);
      assert(dir * (s.pivX - x) >= 132 && !s.dead && !s.tip, [id, u, dir, quad]);
      assert.equal(hp() < before, dir === (left ? 1 : -1) && !(quad && id === 'crystal'), [id, u, dir, quad]);
    }
  }
}

// 破口不是风箱能吹散的烟雾。用正式阀杆开风，再把同一辆车放到两个不同的地下喷口上。
function pressureJets() {
  for (const [x, kind, damage] of [[1496, 'steam', 8], [1640, 'gas', 14]]) {
    const b = field('retort'), t = b.ter, w = t.works;
    debug.place('p', 860); debug.place('e', 1900);
    tick(10);
    const bellows = w.stations.items.find(a => a.kind === 'bellows'), valve = bellows.valve;
    const u = (valve.x0 + valve.x1) / 2, y = (valve.y0 + valve.y1) / 2;
    w.impact(b.p, 'cannon_s', debug.sweep(u - 2, y - 4, u + 2, y + 4));
    tick(20);
    shoot(b, x, 'cannon_giant'); shoot(b, x, 'mortar');
    const vent = t.damage.vents[0], life = vent.life, s = b.e;
    assert(vent.kind === kind && bellows.jet.x0 < vent.x && bellows.jet.x1 > vent.x);
    debug.place('e', vent.x);
    const hp = () => s.v.body[10].reduce((a, c) => a + (c?.hp || 0), 0);
    const before = hp(), heat = s.heat;
    b.mists.push({ x: vent.x, y: t.at(vent.x) - 78, rx: 36, ry: 34, kind: 'steam', from: b.p, life: 4, density: 0.4, heatRate: 0, vx: 0 });
    tick(16);
    assert(!b.mists.length && s.heat > heat && before - hp() === damage);
    assert(Math.abs(vent.life - life + 16 * dt) < 1e-6);
  }
  // 车尾压住蒸汽、车头压住燃气。互换两次实弹的先后，同一步只投影一遍模块、烫伤一次车头。
  for (const xs of [[1540, 1636], [1636, 1540]]) {
    const b = field('retort'), s = b.p;
    debug.place('p', -524); debug.place('e', 1845);
    for (const x of xs) { shoot(b, x, 'cannon_giant'); shoot(b, x, 'mortar'); }
    const vents = b.ter.damage.vents;
    assert.equal(vents.length, 2);
    assert.equal(vents[0].kind, xs[0] === 1540 ? 'steam' : 'gas');
    debug.place('p', 1588);
    const heat = s.heat, hits = [];
    let live = 0, boxes = 0;
    SA.V.each(s.v, cell => { if (SA.V.alive(cell)) live++; });
    const probe = { ...api,
      modBox(car, ...args) { if (car === s) boxes++; return api.modBox(car, ...args); },
      damage(car, from, hit, amount) { if (car === s) hits.push([hit.layer, hit.r, hit.c, amount]); },
    };
    D.step(b, dt, probe);
    assert.deepEqual(hits, [['body', 10, 14, 7]]);
    assert(Math.abs(s.heat - heat - 235 * dt) < 1e-6);
    assert.equal(s.nextScald, b.t + 0.25);
    assert.equal(boxes, live);
    // 退出燃气范围后只剩蒸汽加热。原烫伤间隔尚未结束，不得沿用上一帧的车头位置。
    tick(1); debug.place('p', 1496);
    const next = s.heat;
    D.step(b, dt, probe);
    assert(Math.abs(s.heat - next - 165 * dt) < 1e-6);
    assert.equal(hits.length, 1);
    assert.equal(boxes, 2 * live);
  }
  // 出弹当帧就能读到正在升起的闸下缘。闸口全封、半开、再打开时都不改原始喷高或泄压时钟。
  for (const [x, delay, height] of [[664, 6.1, 146], [730, 6.1, 108], [665, 9.2, 146]]) {
    const b = field('retort'), t = b.ter;
    tick(Math.floor(delay / dt));
    shoot(b, x, 'cannon_giant'); shoot(b, x, 'mortar');
    const v = t.damage.vents[0];
    let blocked = false, open = false;
    for (let frame = 0; frame < 290 && v.life > 0; frame++) {
      const y = t.at(v.x), hit = debug.sweep(v.x, y - 1, v.x, y - height);
      assert.equal(D.jetTop(t, v, y), hit?.y ?? y - height);
      assert.equal(v.height, height);
      if (hit) blocked = true;
      else open = true;
      tick(1);
    }
    assert(open && blocked && !v.life);
  }
  // 中梁落下封住蒸汽口。侧梁较短，燃气仍能从下方烫到底盘。只看烫伤时钟，排除闸板夹伤。
  for (const [x, scald] of [[664, false], [730, true]]) {
    const b = field('retort');
    tick(366);
    shoot(b, x, 'cannon_giant'); shoot(b, x, 'mortar');
    tick(90);
    const v = b.ter.damage.vents[0];
    debug.place('p', v.x);
    tick(1);
    assert(v.life > 0 && b.p.pinned);
    assert.equal(b.p.nextScald > b.t, scald);
  }
  // 工具回看旧场时，遮挡仍属于原来的闸板。另开普通地面不能让旧破口恢复全高。
  const old = field('retort'), t = old.ter;
  tick(366);
  shoot(old, 664, 'cannon_giant'); shoot(old, 664, 'mortar');
  tick(90);
  const v = t.damage.vents[0], y = t.at(v.x), roof = debug.sweep(v.x, y - 1, v.x, y - v.height);
  assert(roof && v.life > 0);
  field('flat');
  assert.equal(D.jetTop(t, v, y), roof.y);
}

// 远处先挖一坑不能挪动眼前的材质分界。板内、钢轨、岩块和场端按实物挡弹，邻近地面仍可受击。
function freshSurface() {
  for (const id of ['pithead', 'crystal', 'floe', 'dover', 'parade', 'canal', 'generated:mixed', 'snow']) {
    const b = field(id), t = b.ter, left = t.bounds?.left ?? 0, right = t.bounds?.right ?? t.len;
    const start = left + 165, points = [];
    for (let x = left; x <= right; x++) if (Math.abs(x - start) > 120) points.push([x, D.material(t, x)]);
    D.impact(t, 'mortar', start);
    assert(t.damage.grid);
    for (const [x, skin] of points) assert.equal(D.material(t, x), skin, [id, x]);
    for (const rock of t.rocks) assert.equal(D.material(t, rock.x0), 'bedrock');
  }
  // 贴着台缘从内侧挖，两边的固定列和朽板端座都留在原位。
  const b = field('pithead'), t = b.ter;
  shoot(b, t.x0 + 8 * SA.K.CELL * 2, 'mortar');
  for (const c of t.works.motion.cells) for (const [edge, dir] of [[c.x0, 1], [c.x1, -1]]) {
    assert.equal(D.material(t, edge + dir * 2), 'bedrock');
    const x = edge + dir * 4;
    assert.equal(D.material(t, x), 'stone');
    shoot(b, x, 'cannon_giant');
    assert(t.at(edge + dir * 16) > c.rest && t.at(edge) === c.rest);
  }
  for (const p of t.damage.posts.filter(p => p.kind === 'rotten')) {
    assert.equal(D.material(t, p.x - p.reach - 1), 'stone');
    assert.equal(D.material(t, p.x - p.reach), 'rotten');
    assert.equal(D.material(t, p.x + p.reach), 'stone');
    assert.equal(p.hp, p.max);
  }
  // 坡上复击时，挖坑事件和弹着碎屑都应从这一炮落下前的轮廓起算。
  const x = t.x0 + 26.35 * SA.K.CELL * 2;
  let hit, digs = 0;
  b.onEvent = (type, e) => {
    if (type === 'impact') hit = e;
    if (type === 'terrainDamage' && e.action === 'dig') {
      assert.equal(e.x, hit.x);
      assert(Math.abs(e.y - hit.y) < 1e-6);
      digs++;
    }
  };
  shoot(b, x, 'mortar');
  shoot(b, x, 'cannon_giant');
  assert.equal(digs, 2);
}

// 转角只展开退路。贴着初始岸端反复开坑，不能让第一段斜率一路延伸到下一面，也不能隔界开坑。
function outerBanks() {
  for (const id of ['floe', 'ford', 'hadrian', 'dover']) for (const dir of [1, -1]) {
    const b = field(id), t = b.ter, d = t.damage, { left, right } = t.bounds;
    const edge = dir > 0 ? left : right, floor = t.at(edge), x = edge + dir * 15;
    const skin = id === 'dover' ? 'marble' : id === 'floe' ? 'snow' : 'grass';
    // 地面接续岸材，射向退路的重炮不能先建一张空网格。
    let debris;
    b.onEvent = (type, e) => { if (type === 'impact') debris = e.debris; };
    shoot(b, edge - dir, 'cannon_giant');
    assert.equal(debris, skin);
    assert(!d.grid);
    for (let i = 0; i < 3; i++) D.impact(t, 'cannon_giant', x);
    assert(t.at(x) > floor && d.grid[0].x === left && d.grid.at(-1).x === right);
    assert.equal(column(b, x).skin, id === 'dover' ? 'stone' : skin);
    if (id === 'dover') assert.equal(column(b, x).bed, 'chalk');
    D.impact(t, 'siege_cannon', dir > 0 ? t.x0 : t.x0 + t.len - 1);
    const revision = d.revision;
    for (const distance of [0, 1, 96, 1280, 2560]) {
      const p = edge - dir * distance;
      assert.equal(t.at(p), floor);
      assert.equal(debug.sweep(p, floor - 12, p, floor + 12).y, floor);
      assert.equal(D.impact(t, 'siege_cannon', p), skin);
    }
    assert.equal(d.revision, revision);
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
    // 弹着点可以位于两列之间。跟踪该点的真实凹陷，同时单独核对最近承重列的限深与原高。
    const p = column(b, x), depth = t.at(x) - c.y;
    assert(depth > 0 && depth <= 14 && p.depth > 0 && p.depth <= 14 && Math.abs(p.origin - c.rest) < 1e-6);
    assert(Math.abs(t.at(p.x) - c.y - p.depth) < 1e-6);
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

// 先震碎中央窗启动双闸，再在落闸和抬闸途中震碎外窗。急流须以当帧的横梁和铁帘为界。
// 此处不装可挖地层。后一次破窗也不能重新起算关闸时间。
function tunnelFlood() {
  for (const delay of [178, 300]) {
    const b = field('channel'), t = b.ter, w = t.works, flood = w.flood;
    debug.place('p', -490); debug.place('e', 1750);
    const center = flood.sites[6], windows = [3, 4, 8, 9].map(i => flood.sites[i]);
    shoot(b, center.x, 'mortar_s');
    assert(flood.sites.every(p => p.broken == null));
    shoot(b, center.x, 'mortar');
    const first = center.broken, next = w.gates[0].delay;
    assert(first != null && flood.sites.filter(p => p.broken != null).length === 1);
    // 四处爆点同帧接地，顺带重击旧破口。不得续喷、复制水柱或重置双闸。
    tick(delay - 1);
    for (const p of [...windows, center]) shell(b, p.x, 'cannon_giant');
    tick(1);
    assert.equal(center.broken, first);
    let open = false, beam = false, curtain = false;
    for (let frame = 0; frame < 116; frame++) {
      tick(1);
      assert.equal(flood.jets.length, windows.length);
      for (const p of windows) {
        const jet = flood.jets.find(j => j.x === p.x);
        const hit = debug.sweep(p.x, p.y, p.x + 565 * p.dir, p.y + 174, 12);
        const k = hit?.t ?? 1;
        assert(Math.abs(jet.dx - 565 * p.dir * k) < 1e-6 && Math.abs(jet.dy - 174 * k) < 1e-6);
        if (!hit) open = true;
        else if (hit.result.cover.role === 'gate') beam = true;
        else if (hit.result.cover.role === 'shutter') curtain = true;
      }
    }
    assert(open && beam && curtain && w.gates.every(a => a.delay === next));
    assert(!t.damage && !w.scars.length);
  }
  // 让车等到横梁刚接住水束的那一帧。此前若使用上一帧的开口，会隔闸冲动车身。
  for (const right of [false, true]) for (const quad of [false, true]) {
    const b = field('channel', quad), w = b.ter.works, { sites } = w.flood;
    const gate = w.gates[+right], p = sites[right ? 8 : 4], side = right ? 'e' : 'p';
    debug.place('p', -490); debug.place('e', 1750);
    shoot(b, sites[6].x, 'mortar');
    tick(225);
    shoot(b, p.x, 'cannon_giant');
    debug.place(side, gate.x + 165 * p.dir);
    tick(1);
    const hit = debug.sweep(p.x, p.y, p.x + 565 * p.dir, p.y + 174, 12, side);
    assert(w.flood.jets.some(j => j.x === p.x));
    assert.equal(hit.result.cover, gate.pieces[0]);
    assert(!b[side].pinned && !b[side].dead && b[side].jetSpeed === 0);
  }
}

// 急流每步只推第一辆实体车。先结算水束再处理掉件和沉没，下一步才穿过新缺口。
function tunnelScreen() {
  const open = (w, i) => {
    const p = w.flood.sites[i];
    w.flood.burst(p.x, p.y, SA.MODULES.cannon_heavy);
    return p;
  };
  const ray = (p, side) => debug.sweep(p.x, p.y, p.x + 565 * p.dir, p.y + (p.piece ? 365 : 174), 12, side);
  for (const quad of [false, true]) {
    for (const right of [false, true]) {
      const b = field('channel', quad !== right), w = b.ter.works, p = open(w, right ? 7 : 5);
      const a = right ? 'e' : 'p', z = right ? 'p' : 'e', front = b[a], rear = b[z];
      debug.place(a, p.x + p.dir * 85); debug.place(z, p.x + p.dir * 230);
      const hit = ray(p, a), behind = ray(p, z), gun = part(a, 'mortar'), weapon = SA.MODULES.mg_s;
      assert(hit.target === front && behind.target === rear && hit.t < behind.t);
      assert(hit.result.r === gun.r && hit.result.c === gun.c);
      // 让实弹在急流第一步打碎唯一挡水的高件。交换车序后仍要取沿射线的最近接触。
      const cell = front.v[gun.layer][gun.r][gun.c], [x, y] = gun.xy;
      cell.hp = 0.1;
      b.shots.push({ x, y: y - 29, vx: 0, vy: 960, g: 0, from: rear, to: front, targets: [front],
        weaponCell: { id: 'mg_s' }, weapon, dmg: weapon.dmg, originX: x, originY: y - 29 });
      tick(1);
      assert(!SA.V.alive(cell) && !front.dead && front.jetSpeed * p.dir > 0 && rear.jetSpeed === 0);
      assert.equal(w.flood.jets.length, 1);
      assert(Math.abs(w.flood.jets[0].dx - 565 * p.dir * hit.t) < 1e-6);
      const next = ray(p, z);
      tick(1);
      assert(front.jetSpeed === 0 && rear.jetSpeed * p.dir > 0);
      assert(Math.abs(w.flood.jets[0].dx - 565 * p.dir * next.t) < 1e-6);
    }
    // 两边密封箍同时破裂，迎面水束都到达同车时冲量相抵。
    {
      const b = field('channel', quad), w = b.ter.works;
      debug.place('p', mid); debug.place('e', 1480);
      const seals = [open(w, 0), open(w, 1)];
      assert(seals.every(p => ray(p, 'p').target === b.p));
      tick(1);
      assert.equal(w.flood.jets.length, 2);
      assert.equal(b.p.jetSpeed, 0);
    }
    // 固定两车承重点，先从远端灌水，再开中窗。前车在洼底沉没，坡上的后车下一步才被推。
    {
      const b = field('channel', quad), w = b.ter.works;
      debug.place('p', 765); debug.place('e', 910);
      open(w, 2);
      function step() { b.t += dt; w.step(b, dt); }
      while (b.t < 3.88) step();
      open(w, 6);
      while (!b.p.dead && b.t < 5.6) step();
      assert(b.p.submerged && b.p.jetSpeed > 0 && b.e.jetSpeed === 0 && !b.e.dead);
      step();
      assert(b.p.jetSpeed === 0 && b.e.jetSpeed > 0);
    }
  }
}

// 固定车姿，只推进正式破窗和闸门时钟。先排除平放车宽、极小擦边和闭门侧靠，再查实际受损的模块。
function tunnelPinch() {
  // 放车时相、对齐基准、伸进梁侧的像素数。负数代表平放车宽还没有到闸边。
  const cases = [['伸出', 0, '车头', -1], ['掉件', 0, '小炮', 1.25], ['擦边', 0, '迫击炮', 1e-10],
    ['错层', 1.68, '迫击炮', 0.3], ['侧靠', 2, '车头', 0.25]];
  for (const side of ['p', 'e']) for (const [mode, phase, ref, overlap] of cases) {
    const dir = side === 'p' ? 1 : -1, b = field('channel'), s = b[side], w = b.ter.works;
    const gate = w.gates[+(dir < 0)], beam = gate.pieces[0], edge = dir > 0 ? beam.x0 : beam.x1;
    const site = w.flood.sites[6];
    w.flood.burst(site.x, site.y, SA.MODULES.mortar);
    function step() { b.t += dt; w.step(b, dt); }
    function advance(to) { while (b.t < gate.delay + to) step(); }
    advance(phase);
    debug.place(side, gate.x - dir * 90);
    s.kw = 0.12 * dir;
    const top = part(side, 'mortar'), gun = part(side, 'cannon_s');
    const cell = a => s.v[a.layer][a.r][a.c];
    const box = a => api.modBox(s, a.r, a.c, cell(a).id);
    const reach = a => box(a)[dir > 0 ? 'x1' : 'x0'];
    // 迫击炮只搭住十亿分之一像素以内时，梁下真正受力的是位置更低的小炮。
    const align = ref === '车头' ? api.frontEdge(s) : reach(ref === '小炮' ? gun : top);
    const dx = edge - align + dir * overlap;
    s.x += dx; s.pivX += dx;
    assert((reach(gun) - edge) * dir > 1);
    if (mode === '伸出') assert((api.frontEdge(s) - edge) * dir < 0);
    if (mode === '擦边') assert((reach(top) - edge) * dir > 0 && (reach(top) - edge) * dir < 1e-7);
    // 高件在梁底通过后才抵上梁侧，下方小炮仍会被继续下落的梁压住。
    if (mode === '错层') assert(box(top).y0 < beam.y1 && beam.y1 < box(gun).y0);
    const hp = cell(gun).hp, high = cell(top).hp;
    advance(2.15);
    assert.equal(s.pinned, mode !== '侧靠', side + mode);
    assert.equal(cell(top).hp, high, side + mode);
    assert.equal(cell(gun).hp < hp, s.pinned);
    if (s.pinned) {
      assert.equal(w.move(s, s.x - dir * 8, dt), s.x);
      const before = cell(gun).hp;
      for (let i = 0; i < 6; i++) step();
      assert(Math.abs(before - cell(gun).hp - 1.6) < 1e-7);
    }
    // 夹碎小炮后，只有也被梁底扫到的机枪才能接替受力。仅炮口伸入时应当立即脱困。
    if (mode === '伸出' || mode === '掉件') {
      const mg = part(side, 'mg_s'), low = cell(mg).hp;
      assert.equal((reach(mg) - edge) * dir > 0, mode === '伸出');
      cell(gun).hp = 0.2;
      step(); step();
      assert(!SA.V.alive(cell(gun)) && !s.dead);
      assert.equal(s.pinned, mode === '伸出');
      assert.equal(cell(mg).hp < low, s.pinned);
    }
    advance(5.6);
    assert(!s.pinned && !s.dead && gate.down === 0);
    assert.equal(cell(top).hp, high);
    assert((w.move(s, s.x - dir * 8, dt) - s.x) * dir < 0);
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

// 冷壳只按实际分到的轮足重量失稳，完整轻车和双四足可停留。跨档事件必须先于主断裂，
// 同一轮持续受压不重复鸣响，重开一局不会继承上轮裂纹或声音限流。
function coldSlag() {
  for (const side of ['p', 'e']) for (const quad of [false, true]) for (const heavy of [false, true]) {
    const v = vehicle({ SA, rig }, quad, heavy), left = side === 'p';
    const b = start('pithead', left ? v : rig(false), left ? rig(false) : v), t = b.ter, s = b[side];
    const p = t.damage.posts.find(p => p.kind === 'slag'), events = [];
    assert(p && p.hp === p.max && !p.strain && !p.fall);
    const old = t.at(p.x), wood = t.damage.posts.filter(p => p.kind === 'rotten');
    // 陪练留在受测车的外侧，保留正式碰撞所要求的左右车序，避免布位后被挤离冷渣床。
    debug.place(left ? 'e' : 'p', left ? t.x0 + t.len - 48 : t.x0 + 48);
    debug.place(side, p.x);
    b.replayDriver = a => { a.dir = 0; a.fireHeld = false; };
    b.onEvent = (type, data) => {
      if (type !== 'terrainDamage' || data.kind !== 'slag') return;
      events.push({ ...data, time: b.t });
      if (data.action === 'strain') {
        assert(p.hp > 0 && !p.fall && data.load > data.limit);
        assert(data.strain > 0 && data.strain <= 1 && data.stage >= 1 && data.stage <= 3);
        assert.equal(t.at(p.x), old, '预警不能提前拉低冷壳');
        assert(!t.damage.danger.length, '未断冷壳不能露热渣');
      }
    };
    tick(180);
    if (heavy && !quad) {
      assert(s.mass > p.tons && !p.hp && p.fall === 1);
      assert.deepEqual(events.map(e => e.action), ['strain', 'strain', 'strain', 'fracture', 'collapse']);
      assert.deepEqual(events.filter(e => e.action === 'strain').map(e => e.stage), [1, 2, 3]);
      for (let i = 1; i < events.length; i++) assert(events[i].time > events[i - 1].time);
      assert(events[3].time > 0.8 && events[3].time < 1.4, '重车应持续压壳后才断裂');
      assert(t.at(p.x) > old + 10 && t.damage.danger.some(z => z.kind === 'slag' && z.left <= p.x && z.right > p.x));
    } else {
      assert(s.mass < p.tons && p.hp === p.max && !p.strain && !p.fall);
      assert.equal(t.at(p.x), old);
      assert(!events.length && !t.damage.danger.length);
    }
    assert(wood.every(p => p.hp === p.max && !p.fall), '冷壳不得连带压坏两侧朽木');
    assert(!s.dead && !s.tip, '压壳不应直接判死或凭空翻覆');
  }
}

// 单独隔离承重通知的卸载与重载。八吨真实分力压住同一块完整薄冰，通知不改耐久或断裂门槛。
// 此处固定支点以排除行驶换脚，用正式结构步推进，不直接写入 strain 或 warnStage。
function strainSignals() {
  const b = field('lane-ice'), t = b.ter, p = t.damage.posts[4], events = [];
  b.p.mass = 8;
  b.e.support = { points: [] };
  const press = () => { b.p.support = { points: [{ x: p.x, load: 1 }] }; };
  const advance = n => {
    for (let i = 0; i < n; i++) { b.t += dt; D.step(b, dt, api); }
  };
  b.onEvent = (type, e) => { if (type === 'terrainDamage' && e.kind === 'ice' && e.x === p.x) events.push(e); };
  press(); advance(18);
  assert.deepEqual(events.map(e => e.stage), [1]);
  assert(p.hp === p.max && p.strain > 0 && p.strain < 0.2);
  b.p.support = { points: [] }; advance(24);
  assert.equal(p.strain, 0);
  assert.deepEqual(events.map(e => e.stage), [1], '卸载不应继续制造预警');
  press(); advance(42);
  assert.deepEqual(events.map(e => e.stage), [1, 1, 2, 3]);
  assert(p.hp === p.max && !p.fall, '三级预警必须先于实际断裂');
  advance(18);
  assert.equal(events.filter(e => e.action === 'fracture').length, 1);
  assert(!p.hp && p.fall === 1);
}

// 同一帧的连射仍逐发扣结构耐久，但受击声与碎屑通知限流，最后一发的主断裂必须保留。
function chipSignals() {
  const b = field('pithead'), t = b.ter, p = t.damage.posts.find(p => p.kind === 'rotten'), events = [];
  b.onEvent = (type, e) => { if (type === 'terrainDamage' && e.x === p.x && e.kind === p.kind) events.push(e); };
  for (let i = 0; i < 3; i++) D.impact(t, 'cannon_s', p.x);
  assert.equal(p.hp, 0);
  assert.deepEqual(events.map(e => e.action), ['chip', 'fracture']);
  assert.equal(events[0].damage, SA.MODULES.cannon_s.dmg);
  assert.equal(events[0].integrity, (p.max - SA.MODULES.cannon_s.dmg) / p.max);
  assert.equal(events[1].integrity, 0);
}

// 从展览室的原始车位开出，保留对手和地面载荷。停车不破，持续前进才能依次看到三级预警、断裂和塌陷。
function loadTrials() {
  const trial = SA.CampUI.terrainTrial;
  for (const [id, kind] of [['floe', 'ice'], ['pithead', 'slag']]) {
    assert.deepEqual(trial(id, true, true), trial(id, true), '四足试驾不应被换成重车');
    const opts = trial(id, false, true), stats = SA.V.stats(opts.trial.vehicle);
    assert(stats.canDeploy && stats.weight === 6720);
    const b = debug.startSeeded(opts, opts.trial.seed), events = [];
    b.onEvent = (type, e) => {
      if (type === 'terrainDamage' && e.kind === kind && e.action !== 'chip') events.push(e);
    };
    tick(120);
    assert(!events.length && !b.p.isAI, id + ' 重车不应在出生点压裂地面');
    b.keys.right = true;
    for (let i = 0; i < 360 && events.at(-1)?.action !== 'collapse'; i++) tick(1);
    assert.deepEqual(events.map(e => e.action === 'strain' ? e.stage : e.action), [1, 2, 3, 'fracture', 'collapse'], id);
    assert(events.every(e => e.x === events[0].x) && !b.p.dead && !b.p.tip, id + ' 预警与塌陷必须在同一块地面');
  }
  assert.deepEqual(trial('channel', false, true), trial('channel', false), '其他试驾不更换履带车');
}

// 两侧新掩体必须真实拦截射线。各自用一发重炮击碎，射口应立刻重新开放，另一侧仍完整。
function roadsideCover() {
  for (const [id, kind, left, right] of [
    ['channel', 'iron', -5.5, 57.5], ['parade', 'rail', 14.7, 36.3],
    ['floe', 'trunk', 15.4, 37.6], ['pithead', 'iron', 12.74, 41.26], ['artery', 'iron', 19.4, 35.8],
  ]) for (const u of [left, right]) {
    const b = field(id), t = b.ter, x = t.x0 + u * 2 * SA.K.CELL;
    const p = t.solids.find(q => q.x0 < x && x < q.x1);
    assert(p && p.kind === kind && p.hp > 0, id + ' 缺少路边掩体');
    const ray = () => debug.sweep(x, p.y0 - 5, x, p.y1 - 6);
    assert.equal(ray().result.cover, p);
    shoot(b, x, 'cannon_giant', p.y0 - 4);
    assert.equal(p.hp, 0);
    assert(!ray(), id + ' 碎片仍挡弹');
    assert(t.solids.some(q => q !== p && q.kind === kind && q.hp === q.max &&
      Math.abs((q.x0 + q.x1) / 2 - (t.x0 + (u === left ? right : left) * 2 * SA.K.CELL)) < 0.01));
  }
}

campaign();
roadsideCover();
coldSlag();
loadTrials();
strainSignals();
chipSignals();
freshSurface();
outerBanks();
liftCrater();
stationFootings();
permissions();
iceBanks();
iceSeams();
iceBreaks();
iceRetreat();
sharedBeam();
panels();
escapePanels();
ground();
shallowFooting();
barrage();
burnEdge();
layers();
pressureJets();
tunnelFlood();
tunnelScreen();
tunnelPinch();
ice();
routes();
challenges();
collapse();
chalkSight();
debrisHeight();
bridgeImpulse();
river();
abutments();
relief();
climb();
industrial();
cliffFeet();
coast();
console.log('地层、支撑与脱困通过，正向和反向的履带、四足脱困帧数', escape());
