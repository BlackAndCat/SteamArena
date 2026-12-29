// 喷柱、桥墩、冰洞、坑水与炉渣的离线像素回归。运行 node tools/terrain-damage-art-check.js，不需要浏览器或真人存档。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { SA, start, rig, debug } = require('./terrain-check').lab();
const { vehicle } = require('./terrain-support-check');

// 记录画笔使用的实色矩形。贴片复放时把每一笔还原到世界坐标，越出画布就会丢像素。
let sheets = 0, redraws = 0;
const document = { createElement() {
  sheets++;
  return {
    boxes: [], getContext() { return this; },
    // 引桥的原桥面逐像素回填。这里检查落在桥面上的梁木，底图仍交由正式画笔生成。
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData() {},
    clearRect() { this.boxes.length = 0; redraws++; },
    translate(x, y) { this.dx = x; this.dy = y; },
    fillRect(x, y, w, h) {
      if (!w || !h) return;
      x += this.dx || 0; y += this.dy || 0;
      assert(x >= 0 && y >= 0 && x + w <= this.width && y + h <= this.height);
      this.boxes.push([x, y, w, h, this.fillStyle]);
    },
  };
} };
// 记录普通破口每列切到的高度。架空引桥按下弦折线裁底，不参与冰洞高度对照。
class Path2D {
  cuts = new Map();
  moveTo() {}
  lineTo() {}
  closePath() {}
  rect(x, y, w, h) {
    if (w <= 2) for (let u = x; u < x + w; u++) this.cuts.set(u, y + h);
  }
  addPath(path) { for (const [u, y] of path.cuts) this.cuts.set(u, y); }
}
for (const name of ['terrain-machinery', 'terrain-finish', 'terrain-damage-art']) {
  const file = path.join(__dirname, '../js', name + '.js');
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { SA, window: { SA }, document, Path2D }, { filename: file });
}

// 同一束喷流在整数镜头和小数震屏下应提交相同的世界坐标、色块和裁剪区。
// 另取闸心一列按奇偶规则实际裁剪，检查停住动效时闸板能否继续压低汽柱。
function paint(time, offset = 800, front = false, scale = 1) {
  const ops = [], mask = [], x = Math.round(vents[2].x);
  let copies = 0, top = Infinity;
  const g = {
    canvas: { width: 2000 }, getTransform: () => ({ a: scale, d: scale, e: offset, f: 0 }),
    save() {}, restore() { mask.length = 0; }, beginPath() {}, clip(rule) { assert.equal(rule, 'evenodd'); },
    rect(l, y, w, h) { ops.push([l, y, w, h]); if (l <= x && x < l + w) mask.push([y, y + h]); },
    fillRect(l, y, w, h, color = this.fillStyle) {
      if (!w || !h) return;
      ops.push([l, y, w, h, color, this.globalAlpha]);
      if (l <= x && x < l + w) for (let j = y; j < y + h; j++) {
        if (!mask.length || mask.filter(([a, b]) => a <= j && j < b).length % 2) top = Math.min(top, j);
      }
    },
    drawImage(tile, l, y) {
      assert.equal(this.globalAlpha, 1);
      assert.equal(this.imageSmoothingEnabled, false);
      copies++;
      for (const [u, v, w, h, c] of tile.boxes) this.fillRect(l + u, y + v, w, h, c);
    },
  };
  SA.TerrainFinish.jets(g, ter, time, front);
  return { ops, top, copies };
}

// 远处与闸下的蒸汽共用帧，燃气独立。推进正式机关，动画保持同一时刻。
const ter = start('retort', rig(false), rig(true)).ter, vents = ter.damage.vents;
const step = n => { for (let i = 0; i < n; i++) debug.step(1 / 60); };
debug.place('p', -505); debug.place('e', 1840); step(365);
for (const x of [-536, -392, 664]) {
  SA.TerrainDamage.impact(ter, 'cannon_giant', x);
  SA.TerrainDamage.impact(ter, 'mortar', x);
}
assert.equal(vents.length, 3);
const open = paint(0);
assert.equal(open.copies, 3);
assert.equal(redraws, 2);
const shake = paint(0, 800.5);
assert.equal(shake.copies, 0);
assert.deepEqual(open.ops, shake.ops);
assert.equal(paint(0, 800, false, 0.8).copies, 0);
assert.equal(paint(0, 800, true).copies, 0);
assert.equal(paint(0, -900).ops.length, 0);
step(60);
const low = paint(0);
assert(low.top > open.top && low.top < ter.at(vents[2].x));
assert.equal(low.top, Math.ceil(SA.TerrainDamage.jetTop(ter, vents[2], ter.at(vents[2].x))));
assert.deepEqual(low.ops, paint(0, 800.5).ops);
step(6);
assert.equal(paint(0).top, Infinity);
assert.equal(redraws, 2);
assert.deepEqual(paint(0.05).ops, paint(0.05, 800.5).ops);
assert.equal(redraws, 4);
for (let i = 2; i < 120; i++) assert.deepEqual(paint(i / 20).ops, paint(i / 20, 800.5).ops);

// 压力退去时逐笔叠色，不能把整张不透明贴片统一淡出。
for (const v of vents) v.life = 0.1;
const tail = paint(0.1);
assert.equal(tail.copies, 0);
assert(tail.ops.some(op => op.length === 6 && op[5] === 0.48 + 0.1 * 2.6));
assert.equal(sheets, 2);

// 只截取下弦以下的桥墩。沉降露石、回填埋砖时，可见的老砖缝与铁靴不能跟着地面移动。
const bridge = start('bridge', rig(false), rig(true)).ter;
const post = bridge.damage.posts[2], foot = post.floor;
function masonryPixels(floor) {
  post.floor = floor;
  const rows = [], top = Math.round(post.top) + 36, left = post.x - 11;
  const g = { fillRect(x, y, w, h) {
    const lo = Math.max(0, x - left), hi = Math.min(22, x + w - left);
    if (lo >= hi) return;
    for (let i = Math.max(y, top); i < y + h; i++) {
      (rows[i - top] ??= Array(22).fill(null)).fill(this.fillStyle, lo, hi);
    }
  } };
  SA.TerrainFinish.truss(g, bridge.upper[0], bridge.damage.spans, () => floor);
  return rows;
}
const intact = masonryPixels(foot);
assert.equal(intact.length, bridge.upper[0].h - 36 + 2);
assert(intact.at(-1).every(Boolean), '铁靴两端缺口');
for (let dy = -26; dy <= 55; dy++) {
  const rows = masonryPixels(foot + dy), n = Math.min(rows.length, intact.length);
  assert.equal(rows.length, intact.length + dy);
  assert.deepEqual(rows.slice(0, n), intact.slice(0, n));
  for (const row of rows) assert(row.slice(3, 19).every(Boolean), '桥脚露空');
  if (dy > 10) assert(new Set(rows.slice(n).map(row => row[11])).size >= 3, '露出部分缺少条石分层');
}

// 用小数后坐下逐笔画出的整桥作基准。先只改变下弦接地，再击断墩身，断裂当步和下落全程不用旧桥贴片。
{
  const t = start('bridge', rig(false), rig(true)).ter, [u] = t.upper;
  const { spans, posts } = t.damage, p = posts[2];
  let heap = 0;
  function draw(offset = 0, scale = 1) {
    const rows = [];
    let copies = 0;
    const g = {
      canvas: { width: 1280 }, globalAlpha: 1, getTransform: () => ({ a: scale, d: scale, e: offset, f: 0 }),
      fillRect(x, y, w, h, c = this.fillStyle) { if (w && h) rows.push([x, y, w, h, c]); },
      drawImage(tile, x, y) {
        copies++;
        for (const [l, v, w, h, c] of tile.boxes) this.fillRect(l + x, v + y, w, h, c);
      },
    };
    SA.TerrainFinish.truss(g, u, spans, x => t.ground[x] - (x === u.x0 ? heap : 0));
    return { rows, copies };
  }
  function stable() {
    const direct = draw(0.5), first = draw(), next = draw();
    assert(direct.rows.length && !direct.copies);
    assert.deepEqual(first, direct);
    assert.equal(next.copies, 1);
    assert.deepEqual(next.rows, direct.rows);
    assert.deepEqual(draw(0, 0.706), direct);
    assert.deepEqual(draw(-1600), { rows: [], copies: 0 });
    return next.rows;
  }
  const intact = stable();
  heap = 60;
  assert.notDeepEqual(stable(), intact, '下弦没有避开新堆起的碎砖');
  for (let i = 0; i < 2; i++) SA.TerrainDamage.strike(t, 'cannon_giant', { kind: 'pier', post: p }, p.x);
  assert.equal(p.hp, 0);
  for (let i = 0; i < 34; i++) {
    assert(p.fall < 1);
    assert.deepEqual(draw(), draw(0.5));
    step(1);
  }
  assert.equal(p.fall, 1);
  stable();
}

// 轮恰压冰缝时，裂心只取这一块上的载荷。先在相邻位置落车，保留接缝横坐标的末位精度。
function crackTest() {
  const b = start('lane-ice', vehicle({ SA, rig }, false, true), rig(false));
  b.p.isAI = true;
  b.replayDriver = a => { a.dir = 0; };
  debug.place('p', -80); debug.place('e', 1190);
  return b;
}
const seam = crackTest(), ice = seam.ter.damage.posts[1], x = ice.x1 - 77;
debug.place('p', x - 1); step(1);
debug.place('p', x); step(44);
const wheels = seam.p.support.points.filter(q => q.load);
assert(ice.strain > 0 && wheels.some(q => q.x === ice.x1));
const moment = wheels.reduce((n, q) => n + (q.x >= ice.x0 && q.x < ice.x1 ? q.load * seam.p.mass * q.x : 0), 0);
function firstCrack(t, p, cars) {
  let first;
  SA.TerrainFinish.cracks({ fillRect(x, y, w) { first ??= x + (w - 1) / 2; } }, t, p, cars);
  return first;
}
assert.equal(firstCrack(seam.ter, ice, [seam.p]), Math.round(moment / ice.load));
assert.equal(firstCrack(seam.ter, ice, []), ice.x);

// 单独核对画笔分力。轮组已让出四分之一给车头刃口，裂心应在两者之间。
const support = { points: [{ x: 100, load: 0.75 }], brace: { x: 180, load: 0.25 } };
assert.equal(firstCrack(seam.ter, ice, [{ mass: 6, support }]), 120);

// 冰材铺满两侧回车台时，承重点可以贴着网格两端。首列可画，右端点本身不属于冰块。
{
  const def = { ...seam.ter.def, materials: [[-2, 50, 'ice']] };
  const t = { ...seam.ter, ...SA.Terrain.create(def, 640, 648) };
  SA.TerrainDamage.attach(t, () => {});
  const p = t.damage.posts[0], cars = [{ mass: 9, floorContacts: [{ x: p.x0, load: 1 }] }];
  assert.equal(firstCrack(t, p, cars), undefined);
  p.strain = 0.46;
  assert.equal(firstCrack(t, p, cars), p.x0);
  const last = t.damage.posts.at(-1);
  last.strain = 0.46;
  cars[0].floorContacts[0].x = last.x1 - 0.1;
  assert.equal(firstCrack(t, last, cars), Math.ceil(last.x1) - 1);
  SA.TerrainDamage.impact(t, 'cannon_s', 640);
  assert.equal(t.damage.grid.at(-1).x, last.x1);
  assert.equal(firstCrack(t, last, cars), Math.ceil(last.x1) - 1);
  assert.equal(t.damage.grid[0].x, p.x0);
  cars[0].floorContacts[0].x = p.x0;
  assert.equal(firstCrack(t, p, cars), p.x0);
}

// 远处开炮不能让冰岸上的裂纹移位。本地受击后，岸土或厚冰已经覆盖的列不能再画薄冰裂纹。
for (const id of ['lane-ice', 'canal', 'floe']) {
  const t = start(id, rig(false), rig(true)).ter, p = t.damage.posts.at(-1);
  const x = Math.ceil(p.x1) - 1, cars = [{ mass: 9, floorContacts: [{ x, load: 1 }] }];
  p.strain = 0.46;
  assert.equal(firstCrack(t, p, cars), x);
  SA.TerrainDamage.impact(t, 'cannon_s', 640);
  assert.equal(firstCrack(t, p, cars), x);
  SA.TerrainDamage.impact(t, 'cannon_s', x - 45);
  const edge = firstCrack(t, p, cars);
  assert(edge < x && SA.TerrainDamage.sample(t.damage, edge).layer === 'deep');
}

// 削薄处承担的应力更大。两端同重时，裂心向受损的一端偏移，仍须落在真实的分力点上。
{
  const t = crackTest().ter, p = t.damage.posts[4];
  SA.TerrainDamage.impact(t, 'cannon_s', 640);
  const wheel = { x: 580, load: 0.5 }, brace = { x: 640, load: 0.5 };
  const stress = q => {
    const ice = SA.TerrainDamage.sample(t.damage, q.x);
    return q.load * (1 + ice.depth / ice.reveal);
  };
  p.strain = 0.35;
  const center = (wheel.x * stress(wheel) + brace.x * stress(brace)) / (stress(wheel) + stress(brace));
  assert(center > 615);
  assert.equal(firstCrack(t, p, [{ mass: 6, support: { points: [wheel], brace } }]), Math.round(center));
}

// 浅坑最薄处只剩一行可落笔。运河岸侧的原冰底比中段高一像素，折线不能插进水里。
for (const [id, x] of [['lane-ice', 640], ['floe', 510.4], ['canal', 511], ['canal', 765]]) {
  const t = start(id, rig(false), rig(true)).ter;
  const p = t.damage.posts.find(q => x >= q.x0 && x < q.x1);
  const bed = new Map();
  for (let u = Math.ceil(p.x0); u < p.x1; u++) bed.set(u, Math.round(t.at(u)) + 11);
  SA.TerrainDamage.impact(t, 'cannon_s', x);
  p.strain = 0.46;
  const car = { mass: 9, floorContacts: [{ x, load: 1 }] };
  const columns = new Set();
  SA.TerrainFinish.cracks({ fillRect(u, y, w, h) {
    for (let i = u; i < u + w; i++) {
      assert(bed.has(i), '裂缝越过承重接缝');
      assert(y >= Math.round(t.at(i)) + 2 && y + h <= bed.get(i), [id, i, y, h]);
      columns.add(i);
    }
  } }, t, p, [car]);
  assert(columns.size > 35 && columns.has(Math.round(x)), '削薄后仍要能从侧面看清裂心');
}

// 履带同时压住两段断冰，合力落在洞里或贴着水线。两边都应出现压力裂纹，水里不能冒出白缝。
for (const x of [590, 632]) {
  const b = crackTest(), t = b.ter, p = t.damage.posts[4];
  SA.TerrainDamage.impact(t, 'mortar', 615);
  const [hole] = t.damage.danger;
  assert(hole.left > p.x0 && hole.right < p.x1);
  debug.place('p', x);
  step(36);
  assert(p.hp && p.strain > 0);
  let left = false, right = false;
  SA.TerrainFinish.cracks({ fillRect(u, y, w, h) {
    for (let i = u; i < u + w; i++) {
      assert(!SA.TerrainDamage.sample(t.damage, i).exposed, '裂纹进入揭水列');
      assert(y >= Math.round(t.at(i)) + 2, '裂纹浮出冰面');
    }
    assert(y + h <= Math.round(p.top) + 11, '裂缝穿出冰底');
    if (u + w - 1 < hole.left) left = true;
    else if (u >= hole.right) right = true;
    else assert.fail('裂纹穿进冰水');
  } }, t, p, [b.p]);
  assert(left && right, '两段受压的冰沿应分别开裂');
  assert.equal(firstCrack(t, p, []), undefined, '卸载的断冰不能凭空起裂');
}

// 未揭穿的冷壳不能冒出热芯。矿丘按像素取高，矿井的折线断口仍要画到右端前最后一列。
function slagTest(id, x) {
  const t = start(id, rig(false), rig(true)).ter, d = t.damage, D = SA.TerrainDamage;
  const y = u => Math.round(t.at ? t.at(u) : t.ground[u]);
  function draw(time = 0, offset = 0, front = false, alpha = 1) {
    const ops = [];
    const g = {
      canvas: { width: 1280 }, globalAlpha: alpha,
      getTransform: () => ({ a: 1, d: 1, e: offset, f: 0 }),
      fillRect(l, v, w, h) { ops.push([l, v, w, h, this.fillStyle]); },
      drawImage(tile, l, v) {
        assert.equal(offset, 0); assert.equal(alpha, 1);
        for (const [u, j, w, h, c] of tile.boxes) ops.push([l + u, v + j, w, h, c]);
      },
    };
    SA.TerrainFinish.jets(g, t, time, front);
    return ops;
  }
  function check(ops) {
    const edge = new Map();
    for (const [l, v, w, h, c] of ops) for (let u = l; u < l + w; u++) {
      const q = D.sample(d, u);
      assert(q.exposed && q.layer === 'slag', '热芯或炉星越出破口');
      if (c === '#ffbc46' || c === '#cf5927') continue;
      assert(v >= y(u), '炉渣浮出地面');
      if (v === y(u)) edge.set(u, c);
    }
    assert(edge.size);
    for (const zone of d.danger) if (zone.kind === 'slag') {
      for (let u = Math.ceil(zone.left); u < zone.right; u++)
        assert(['#fff095', '#ffb02b'].includes(edge.get(u)), '接地线缺少热边');
    }
  }
  D.impact(t, 'mortar', x);
  assert.equal(draw().length, 0);
  D.impact(t, 'cannon_giant', x);
  const before = sheets, first = draw();
  check(first);
  assert.equal(sheets, before);
  assert.equal(draw(0, -1000).length, 0);
  assert.equal(draw(0, 0, true).length, 0);
  assert.deepEqual(draw(), first);
  assert.equal(sheets, before + 1);
  const n = redraws;
  assert.deepEqual(draw(0.04), first);
  assert.equal(redraws, n);
  assert.deepEqual(draw(0.05), draw(0.05, 0.5));
  assert.deepEqual(draw(0.05), draw(0.05, 0, false, 0.5));
  assert.equal(redraws, n + 1);

  // 同一动画时刻追击扩坑、再打断坡脚，旧热边不能留在空中。
  D.impact(t, 'cannon_giant', x + 48);
  const wider = draw(0.05);
  check(wider);
  assert.notDeepEqual(wider, first);
  assert.deepEqual(draw(0.05), wider);
  if (id === 'mine') {
    const toe = d.posts[0].toes[0], old = y(x);
    for (let i = 0; i < 2; i++) D.impact(t, 'cannon_giant', toe);
    for (let i = 0; i < 36; i++) { step(1); check(draw(0.05)); }
    assert(y(x) > old);
  }
}
slagTest('mine', 640);
slagTest('pithead', 592);

const art = SA.TerrainDamageArt, brush = { save() {}, clip() {} };

// 先用整场画笔取基准，再将同一支脚的末列震入窄镜头。冰裂纹的重心可以在画外，入镜的分叉仍须相同。
for (const id of ['mine', 'lane-ice', 'bridge', 'quarry', 'pithead']) {
  const t = start(id, rig(false), rig(true)).ter, posts = t.damage.posts;
  const p = posts.find(q => q.kind === 'slag') || posts[posts.length >> 1];
  if (p.kind === 'ice' || p.kind === 'slag') p.strain = 0.46;
  else p.hp = 1;
  const cars = [{ mass: 7, floorContacts: [{ x: p.x - 22, load: 1 }] }];
  function marks(x, w, shx = 0) {
    const rows = [];
    art.supports({ fillRect(u, y, width, h) { rows.push([u, y, width, h, this.fillStyle]); } }, t, cars, { x, w }, shx);
    return rows;
  }
  const all = marks(-2000, 5000);
  assert(all.length && !marks(2100, 384).length, id + ' 屏外支点不应继续绘制');
  for (const dir of [-1, 1]) {
    const edge = dir > 0 ? Math.max(...all.map(a => a[0] + a[2])) : Math.min(...all.map(a => a[0]));
    const left = edge - (dir > 0 ? 1 : 47), shx = dir * 13;
    const visible = rows => rows.filter(([x, , w]) => x + w > left && x < left + 48);
    assert(visible(all).length);
    assert.deepEqual(visible(marks(left + shx, 48, shx)), visible(all), id + ' 震屏后支点缺列');
  }
}

// 后坐将破口从屏外推入画面。左右边缘的断面和铁茬应与按平移后的视域直接绘制一致。
{
  const t = start('lane-dirt', rig(false), rig(true)).ter;
  SA.TerrainDamage.impact(t, 'cannon_giant', 640);
  SA.TerrainDamage.impact(t, 'mortar', 640);
  const sheet = art.begin(brush, t), [patch] = sheet.pieces;
  const deck = start('artery', rig(false), rig(true)).ter;
  SA.TerrainDamage.impact(deck, 'cannon_giant', 640);
  function chips(x, shx, w = 384) {
    const marks = [];
    art.supports({ fillRect(u, y, width, h) { marks.push([u, y, width, h]); } }, deck, [], { x, w }, shx);
    return marks;
  }
  for (const dir of [-1, 1]) {
    let count = 0;
    const shx = dir * 13, x = dir > 0 ? patch.x + patch.c.width + 0.25 : patch.x - 384.25;
    const g = { restore() {}, fillRect() {}, drawImage(c) { assert.equal(c, patch.c); count++; } };
    art.paint(g, t, sheet, { x, w: 384 }, 0, shx);
    assert.equal(count, 1, '震入屏内的破口不能漏画');
    art.paint(g, t, sheet, { x: x + shx * 2, w: 384 }, 0, shx);
    assert.equal(count, 1, '远离镜头的破口不应重画');
    // 坡形改变后，固定横坐标可能根本不含铁茬。先取整场实绘边缘，再让后坐恰好推入首末十三列。
    // 直接视域仍应完全在画外，确保这里真正覆盖“由震屏进入镜头”的情况。
    const complete = chips(-2000, 0, 5000);
    assert(complete.length);
    const side = dir > 0 ? Math.max(...complete.map(a => a[0] + a[2])) + 0.25
      : Math.min(...complete.map(a => a[0])) - 384.25;
    assert.equal(chips(side, 0).filter(([x, , w]) => x + w > side && x < side + 384).length, 0);
    const visible = chips(side - shx, 0);
    assert(visible.length);
    assert.deepEqual(chips(side, shx), visible, '震屏后铁茬缺列');
  }
}

// 迫击炮只打穿十几像素，画布仍要从原冰面算足水线以下的高度。
for (const id of ['lane-ice', 'canal', 'floe']) {
  const t = start(id, rig(false), rig(true)).ter;
  SA.TerrainDamage.impact(t, 'mortar', 640);
  const [piece] = art.begin(brush, t).pieces;
  const [pool] = piece.pools;
  assert(pool.ice && piece.y + piece.c.height >= pool.y + 36, '浅冰洞水色在画布下沿截断');
}

// 冰带右端还剩一列完整冰面，上一笔岸土不能把它一并盖住。
{
  const t = start('lane-ice', rig(false), rig(true)).ter;
  SA.TerrainDamage.impact(t, 'flamer', 1394);
  const { cuts } = art.begin(brush, t).mask;
  assert(cuts.has(1406) && !cuts.has(1407));
}

// 左右两端都在实载危险区的列界收笔。扩坑时裁口与沉车水线也要同时更新。
for (const [id, x] of [['lane-ice', 457], ['canal', 569], ['floe', 414]]) {
  const t = start(id, rig(false), rig(true)).ter;
  for (const dx of [0, 42]) {
    SA.TerrainDamage.impact(t, 'cannon_heavy', x + dx);
    const sheet = art.begin(brush, t), [hole] = t.damage.danger;
    const pools = sheet.pieces.flatMap(p => p.pools).filter(p => p.ice);
    assert.equal(pools.length, 1);
    const [pool] = pools;
    assert.equal(pool.l, Math.ceil(hole.left), id);
    assert.equal(pool.r, Math.ceil(hole.right), id);
    assert.equal(art.waterline(t, x), pool.y);
    for (let u = pool.l - 3; u < pool.r + 3; u++)
      assert.equal(sheet.mask.cuts.get(u), Math.round(t.at(u)), [id, u]);
    assert.equal(art.begin(brush, t), sheet, '冰面未变化时应复用破口贴片');
  }
}

// 水下气泡连同高光应留在水里。回波低三行，断桥浅滩还要按当地砖面收笔。
// 空中飞沫、碎砖和冰片可以越岸，不套用水下边界。
function checkRipples(t, event, feel = {}, at = 0) {
  const f = SA.TerrainFinish;
  assert(f.splash(feel, t, event, at));
  const list = feel.ripples.slice(), { left, right, y, quay } = list.at(-1);
  let bubbles = 0, waves = 0, first = false, last = false;
  const g = { fillRect(x, v, w, h) {
    const bubble = this.fillStyle === '#497e91' || this.fillStyle === '#a1c6c6';
    const wave = ['#497785', '#508da3', '#c4e9df'].includes(this.fillStyle);
    if (!bubble && !wave) return;
    assert(x >= left && x + w - 1 < right, '气泡或波峰越岸');
    if (bubble) {
      bubbles++;
      assert(v >= y && v + h <= y + 36, '气泡越过水色范围');
    } else {
      waves++;
      if (x === Math.ceil(left)) first = true;
      if (x + w === Math.ceil(right)) last = true;
    }
    if (quay) for (let u = x; u < x + w; u++)
      assert(v + h <= Math.round(t.at(u)) + (wave ? 1 : 0), '水下笔触盖住桥台');
  } };
  for (let i = 0; i <= 85; i++) f.ripples(g, list, at + i / 60);
  assert(bubbles && waves && !list.length);
  if (!quay) assert(first && last, '波峰应能抵达洞口最后一列');
}
for (const id of ['lane-ice', 'canal', 'floe']) {
  const t = start(id, rig(false), rig(true)).ter;
  SA.TerrainDamage.impact(t, 'mortar', 615);
  const [z] = t.damage.danger, dig = { action: 'dig', skin: 'ice' };
  assert(!SA.TerrainFinish.splash({}, t, { ...dig, x: z.right }, 0), '冰洞右端已不在水里');
  assert(!SA.TerrainFinish.splash({}, t, { ...dig, x: z.left - 0.01 }, 0));
  checkRipples(t, { ...dig, x: z.left });
  checkRipples(t, { ...dig, x: z.right - 0.01 });
  checkRipples(t, { action: 'sink', x: z.right + 8 });
  checkRipples(t, { action: 'collapse', kind: 'ice', x: 615 });
}
for (const side of [0, 1]) {
  // 第二侧入水时第一侧的余波仍在。先按单侧水面核对一次，再让两次落水同屏。
  const t = start('cutwater', rig(false), rig(true)).ter, feel = {};
  for (const index of [side, 1 - side]) {
    let event;
    t.damage.emit = (type, d) => { if (d.action === 'collapse') event = d; };
    for (let i = 0; i < 2; i++) SA.TerrainDamage.impact(t, 'cannon_giant', t.damage.posts[index].x);
    step(36);
    assert.equal(event.kind, 'abutment');
    checkRipples(t, event, feel, index === side ? 0 : 36 / 60);
  }
  assert.equal(feel.ripples.length, 2);
}

// 重叠弹坑在左右两岸保留泥色。积水只浸入坑底两行，流光全段都要容下五行水。
for (const id of ['flat', 'lane-dirt']) {
  const t = start(id, rig(false), rig(true)).ter;
  SA.TerrainDamage.impact(t, 'mortar', 380);
  SA.TerrainDamage.impact(t, 'cannon_giant', 397);
  const [piece] = art.begin(brush, t).pieces;
  const floor = u => Math.round(t.at ? t.at(u) : t.ground[u]);
  const wet = piece.c.boxes.filter(a => a[4] === '#31666b');
  assert(wet.length && piece.pools.length);
  for (const [x, y, w, h] of wet) for (let u = x + piece.x; u < x + piece.x + w; u++) {
    assert.equal(y + piece.y + h, floor(u) + 2, [id, u]);
    assert(SA.TerrainDamage.sample(t.damage, u).exposed);
  }
  for (const p of piece.pools) for (let u = p.l; u < p.r; u++) assert(floor(u) - p.y >= 5, [id, u]);
}

// 沼泽与草岸在 682 和 683.2 各有一个折点。前一列渗水，后一列已越过中线，仍须露出草岸。
{
  const t = start('marsh', rig(false), rig(true)).ter;
  for (const x of [741, 818, 895]) SA.TerrainDamage.impact(t, 'cannon_giant', x);
  const { pieces } = art.begin(brush, t);
  const wet = u => pieces.some(p => p.c.boxes.some(([x, y, w, h, color]) =>
    color === '#31666b' && p.x + x <= u && u < p.x + x + w));
  assert(wet(682) && !wet(683));
}

// 先垮右桥，再打破水鹤。涨水只淹没落料，换一张贴片不能连岸上的枕木也重新排列。
{
  const b = start('railway', rig(false), rig(true)), t = b.ter, w = t.works;
  const [crane] = w.stations.items, post = t.damage.posts[1];
  function strike(body) {
    const x = (body.x0 + body.x1) / 2, y = (body.y0 + body.y1) / 2;
    const hit = debug.sweep(x - 2, y - 4, x + 2, y + 4);
    assert.equal(hit.result.cover, body);
    w.impact(b.p, 'cannon_giant', hit);
  }
  for (const body of post.members) for (let j = 0; j < 4 && body.hp > 0; j++) strike(body);
  step(61);
  assert.equal(post.fall, 1);
  strike(crane.body);
  const dry = art.begin(brush, t);
  step(105);
  assert(crane.spill.full);
  assert.equal(art.begin(brush, t), dry, '水位变化不应重画桥面');
  const rebuilt = art.begin(brush, { ...t });
  const beams = s => s.pieces.flatMap(p => p.c.boxes.filter(a => a[4] === '#784029').map(([x, y]) => [p.x + x, p.y + y]));
  assert(beams(dry).length);
  assert.deepEqual(beams(rebuilt), beams(dry), '重画断桥后枕木换位');
}
// 矿井的起裂点跟随承重履带，首档不在远处凭空起裂。完整冷壳逐档露出灰色断面，不提前露热渣。
{
  const t = start('pithead', rig(false), rig(true)).ter, p = t.damage.posts.find(q => q.kind === 'slag');
  const x = p.x0 + 46, cars = [{ mass: 6.72, floorContacts: [{ x, load: 1 }] }];
  const before = t.points.map(q => [q.x, q.y]), stages = [];
  for (const strain of [0.07, 0.2, 0.34]) {
    p.strain = strain;
    const rows = [], g = { fillRect(u, y, w, h) { rows.push([u, y, w, h, this.fillStyle]); } };
    art.supports(g, t, cars, { x: p.x0, w: p.x1 - p.x0 });
    assert(rows.some(a => a[0] === x));
    for (const [u, y, w, h, color] of rows) {
      assert(u >= p.x0 && u + w <= p.x1 && y >= Math.round(t.at(u)) && y + h <= Math.round(t.at(u)) + 18);
      assert(['#120f19', '#17131f', '#938b8a', '#ccc4b8'].includes(color));
    }
    stages.push(rows);
  }
  assert(stages[0].every(a => a[0] < p.x && a[4] === '#120f19'));
  assert(stages[1].some(a => a[4] === '#938b8a') && !stages[1].some(a => a[4] === '#ccc4b8'));
  assert(stages[2].some(a => a[4] === '#ccc4b8') && stages[2].some(a => a[3] === 4 && a[4] === '#120f19'));
  assert(stages[2].some(a => a[1] > Math.round(t.at(a[0])) + 12), '三级应能看见向下的分叉');
  assert(stages[0].length < stages[1].length && stages[1].length < stages[2].length);
  assert.deepEqual(t.points.map(q => [q.x, q.y]), before);
}

// 三档失稳在同一块完好薄冰中逐步增加长缝、压白和开口，绘制本身不改变接地几何。
{
  const t = start('floe', rig(false), rig(true)).ter, p = t.damage.posts[2];
  const cars = [{ mass: 8, floorContacts: [{ x: p.x, load: 1 }] }], before = t.points.map(q => [q.x, q.y]);
  const stages = [];
  for (const strain of [0.08, 0.22, 0.4]) {
    p.strain = strain;
    const rows = [], g = { fillRect(x, y, w, h) { rows.push([x, y, w, h, this.fillStyle]); } };
    SA.TerrainFinish.cracks(g, t, p, cars);
    assert(rows.length);
    for (const [x, y, w, h] of rows) {
      assert(x >= Math.ceil(p.x0) && x + w <= Math.ceil(p.x1));
      assert(y >= Math.round(t.at(x)) + 2 && y + h <= Math.round(t.at(x)) + 11);
    }
    stages.push(rows);
  }
  const width = rows => Math.max(...rows.map(a => a[0] + a[2])) - Math.min(...rows.map(a => a[0]));
  assert(width(stages[0]) < width(stages[1]) && width(stages[1]) < width(stages[2]));
  assert(!stages[0].some(a => a[4] === '#82c2ce' || a[4] === '#c8eee6'));
  assert(stages[1].some(a => a[4] === '#82c2ce'));
  assert(stages[2].some(a => a[4] === '#c8eee6') && stages[2].some(a => a[3] === 3 && a[4] === '#102b43'));
  assert.deepEqual(t.points.map(q => [q.x, q.y]), before);
}
console.log('喷柱像素、闸心遮挡、泄压、墩脚接地、分段冰裂、冰洞裁口、坑水、断桥漫水与炉渣热边检查通过');
