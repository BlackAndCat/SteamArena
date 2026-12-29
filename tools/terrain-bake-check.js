// 白塔投影与基础地形的建场检查。运行 node tools/terrain-bake-check.js。
// 截取静态画笔提交的原始像素和投影坐标，不启动浏览器，不依赖显卡或本机字体。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { SA, context } = require('./game-runtime').loadGame();
const create = context.document.createElement;
let band, writes = 0, columns = 0;
const wall = new Set();

// 只观测离屏画布。塔身必须从窄图中取列，且取列不能越过上一次拷贝的原墙范围。
context.document.createElement = tag => {
  const c = create(tag);
  if (tag !== 'canvas') return c;
  const g = c.getContext('2d');
  c.getContext = () => g;
  g.putImageData = (image, x, y) => {
    // 模拟负偏移写入时画布上下边界的裁剪，保留源图供其余画笔检查。
    const top = Math.max(0, -y), stride = image.width * 4;
    c.submittedBytes = image.data.byteLength;
    c.image = top || image.height > c.height
      ? { width: image.width, data: image.data.subarray(top * stride, (top + c.height) * stride) }
      : image;
    band = { image, x, y }; writes++;
  };
  g.drawImage = (src, ...args) => {
    if (g.globalCompositeOperation === 'copy') {
      assert.equal(args.length, 2);
      c.start = -args[0]; c.sourceWidth = src.width;
    }
    if (args.length !== 8 || args[2] !== 1) return;
    const col = args[0];
    assert(src.width <= 32 && col >= 0 && col < src.width);
    assert(src.start + col >= 0 && src.start + col < src.sourceWidth);
    // 角塔会覆盖部分主墙。单看总绘制次数无法发现背面接缝处缺了一段墙。
    if (c.width === 1792 && src.sourceWidth === 1280) {
      const x = args[4];
      assert(Number.isInteger(x) && x >= 0 && x < c.width && args[6] === 1);
      wall.add(x);
    }
    columns++;
  };
  return c;
};

// 泥滴伸出左右边界时不得绕到另一行。窄带上方应完整保留雪沿，下方应包含泥底。
function sample(theme, mud) {
  const ground = new Float32Array(129).fill(80);
  writes = 0;
  SA.TerrainArt.layer(ground, mud, 128, 100, 80, theme);
  assert.equal(writes, 1);
  const { image, x, y } = band;
  assert.equal(x, 0);
  assert.equal(image.width, 128);
  assert(y > 0 && y + image.height < 100);
  return (x, row) => image.data[((row - y) * image.width + x) * 4 + 3] || 0;
}
const snow = sample('snow', [[0, 128]]);
assert(Array.from({ length: 80 }, (_, i) => snow(i + 24, 75)).some(Boolean));
const mud = sample('', [[0, 58]]);
assert.equal(mud(29, 89), 255);
for (let y = 0; y < 100; y++) assert.equal(mud(127, y), 0);
const right = sample('', [[70, 128]]);
for (let y = 0; y < 100; y++) assert.equal(right(0, y), 0);

// 用正式建场的六份逐列地高做首次烘图，不另造坡线或复刻画笔。平地本来透明，
// 凸起地层须从接地线连续填到基线；一像素外轮廓及相邻陡列的侧边不算碰撞面错位。
SA.S.reset(); SA.go = () => {};
const fields = ['hills', 'yard', 'mine', 'highland', 'tunnel', 'dual_highland'];
let groundColumns = 0, raisedColumns = 0;
for (const id of fields) {
  const { ter } = SA.Battle.debug.startSeeded(SA.CampUI.terrainTrial(id, false), 48);
  assert(!ter.points && ter.id === id);
  const ground = ter.damage?.original || ter.ground, floor = ground[0], width = ter.len;
  const before = Array.from(ground), top = x => Math.round(ground[Math.max(0, Math.min(width, x))]);
  writes = 0;
  const canvas = SA.TerrainArt.layer(ground, ter.mud || [], width, 720, floor, id);
  assert.equal(writes, 1, id + ' 首次烘图应只提交一个像素带');
  assert.equal(canvas.width, width);
  assert.deepEqual(Array.from(ground), before, id + ' 烘图改写了碰撞地高');
  const { image, x: offset, y: y0 } = band;
  assert.equal(offset, 0); assert.equal(image.width, width);
  const alpha = (x, y) => y < y0 || y >= y0 + image.height ? 0
    : image.data[((y - y0) * width + x) * 4 + 3];
  for (let x = 0; x < width; x++) {
    const t = top(x), label = id + ' 第 ' + x + ' 列';
    // 泥面最多鼓起两行，另有一行轮廓；泥滴落点最远十八列，加自身宽度可到第十九列。
    // 泥底最多深入九行。这些是原画法的装饰范围，不提高或挖低实际承重线。
    const muddy = (ter.mud || []).some(([a, b]) => x >= Math.floor(a) - 19 && x <= Math.ceil(b) + 19);
    const lower = muddy ? floor + 9 : floor - 1;
    const upper = Math.min(t - (muddy ? 3 : 1), top(x - 1), top(x + 1));
    let first = Infinity;
    for (let y = y0; y < y0 + image.height; y++) if (alpha(x, y)) {
      first = Math.min(first, y);
      assert(y >= upper && y <= lower, label + ' 像素越出地表轮廓允许范围：' + y);
    }
    if (t < floor) {
      raisedColumns++;
      assert(first <= t - 1, label + ' 缺少接地线外轮廓');
      for (let y = t; y < floor; y++) assert.equal(alpha(x, y), 255, label + ' 地层漏列：' + y);
    } else if (!muddy && top(x - 1) >= floor && top(x + 1) >= floor) {
      assert.equal(first, Infinity, label + ' 平地出现额外凸起');
    }
    if ((ter.mud || []).some(([a, b]) => x >= Math.floor(a) && x < b))
      assert.equal(alpha(x, t), 255, label + ' 泥面未覆盖真实地高');
    groundColumns++;
  }
}

// 正式建场仍应覆盖整面墙和三座塔的投影，改变镜头不重复生成窗列。
for (const file of ['terrain-machinery', 'terrain-london-art', 'terrain-scenes'])
  vm.runInContext(fs.readFileSync(require.resolve('../js/' + file + '.js'), 'utf8'), context);
SA.S.reset(); SA.go = () => {};
const b = SA.Battle.debug.startSeeded(SA.CampUI.terrainTrial('tower', true), 48);
const scene = SA.TerrainScenes.make(b.ter);
assert.equal(wall.size, 1792, '转到背面时主墙应覆盖整条环景');
assert(columns > 2500);
const built = columns, g = context.document.createElement('canvas').getContext('2d');
g.canvas.width = 1280;
for (let face = 0; face < 4; face++) scene.paint(g, b.cam, face, face * 2);
assert.equal(columns, built);

// 炮弹在机关更新后击脱木扣，下一步才开始平移。松脱与下滚都应贴一次原端面，不能留下托架。
{
  const { ter } = b, { stairs } = ter.works, [lock] = ter.solids;
  const ctx = context.document.createElement('canvas').getContext('2d'), a = SA.TerrainMachinery.pen(ctx);
  let grain, cx = 0, cy = 0;
  const stamps = [];
  ctx.translate = (x, y) => { cx = x; cy = y; };
  ctx.drawImage = (src, x, y) => {
    grain ||= src;
    assert.equal(src, grain);
    stamps.push([cx + x, cy + y, src.width, src.height]);
  };
  SA.TerrainLondonArt.log(a, 11, true);
  assert.deepEqual(stamps, [[-11, -11, 22, 22]]);
  // 行进时只允许在地表投影，端面局部坐标中不能再绘制底座。
  ctx.fillRect = (x, y) => assert(y > 400);
  const draw = () => {
    stamps.length = 0;
    SA.TerrainLondonArt.rolling(a, ter, b.t);
    return stamps;
  };
  assert.deepEqual(draw(), []);
  const touch = SA.Battle.debug.sweep(lock.x0 - 10, lock.y0 + 8, lock.x1, lock.y0 + 8, 2);
  ter.works.impact(b.p, 'cannon_heavy', touch);
  assert(!ter.solids.includes(lock) && !stairs.rolling.length);
  assert.deepEqual(draw(), [[70, 465, 22, 22]]);
  assert.deepEqual(draw(), [[70, 465, 22, 22]]);
  SA.Battle.debug.step(1 / 60);
  assert.equal(stairs.rolling.length, 1);
  assert.deepEqual(draw(), [[71, 465, 22, 22]]);
}

// 摆盘的底色恰好覆盖规则圆，透明角不能被填成方块。换面与摆动只贴成图。
const clock = SA.Battle.debug.startSeeded(SA.CampUI.terrainTrial('clock', false), 48);
const r = clock.ter.works.clock.radius, center = r + 1;
writes = 0;
const bridge = SA.TerrainScenes.make(clock.ter);
assert.equal(writes, 1, '铜盘底色应整张提交一次');
const { image, x, y } = band;
assert.equal(x, 0); assert.equal(y, 0);
assert.equal(image.width, 2 * center); assert.equal(image.height, 2 * center);
for (let j = 0; j < image.height; j++) for (let i = 0; i < image.width; i++) {
  const inside = (i - center) ** 2 + (j - center) ** 2 <= r * r;
  assert.equal(image.data[(j * image.width + i) * 4 + 3], inside ? 255 : 0);
}
for (let face = 0; face < 4; face++) {
  SA.Battle.debug.step(0.5);
  bridge.paint(g, clock.cam, face, clock.t);
  bridge.structure(g, clock.t);
}
assert.equal(writes, 1);
// 裁后图块按世界行复位，逐行与未裁的正式画笔比较。透明上下行也核对，避免把越界读取误当作透明。
let fullBytes = 0, retainedBytes = 0, stagingBytes = 0;
function worldPixel(tile, x, y) {
  const c = tile.c, row = y - tile.y;
  return row < 0 || row >= c.height ? 0 : new Uint32Array(c.image.data.buffer, c.image.data.byteOffset)[row * c.width + x];
}
function checkRestored(tile, full, depth, wrap = false) {
  const c = tile.c, pixels = new Uint32Array(c.image.data.buffer, c.image.data.byteOffset), original = new Uint32Array(full.image.data.buffer);
  assert.equal(tile.c, c, '同一车道贴片不得重复物化');
  assert(Number.isInteger(tile.y) && tile.y >= 0 && tile.y + c.height <= depth);
  fullBytes += c.width * depth * 4; retainedBytes += c.width * c.height * 4;
  stagingBytes += c.submittedBytes;
  for (let y = 0; y < depth; y++) {
    const row = y - tile.y, actual = row < 0 || row >= c.height ? new Uint32Array(c.width)
      : pixels.subarray(row * c.width, (row + 1) * c.width);
    const expected = wrap ? Uint32Array.from({ length: c.width }, (_, x) =>
      original[y * full.width + (tile.x + x + full.width) % full.width])
      : original.subarray(y * full.width + tile.x, y * full.width + tile.x + c.width);
    assert.deepEqual(actual, expected, '车道贴片复位后改变世界像素，第 ' + y + ' 行');
  }
}
// 路线和样机没有同时启用三项车道条件，继续交付原来的完整高度与零纵向偏移。
for (const options of [{ lazy: true, lane: true }, { lazy: true, bleed: true }]) {
  const tile = SA.TerrainArt.profileTiles(new Float32Array(16).fill(32), 15, 64, options)[0];
  assert.equal(tile.c.height, 64);
  assert.equal(tile.y, 0);
}

// 远景退到约 0.15 倍时，八列过绘仍能覆盖一个完整缓存像素。平接段按 256 列循环，不能拉长纹理。
const banks = { floe: 'snow', ford: 'grass', hadrian: 'grass', dover: 'stone' };
for (const id of ['tower', 'clock', 'railway', 'karst', 'logging', 'escarpment', ...Object.keys(banks)]) {
  const { ter } = SA.Battle.debug.startSeeded(SA.CampUI.terrainTrial(id, true), 48);
  const relief = ter.def.relief && id, depth = relief ? Math.ceil(ter.shotBottom + 240) : 752;
  const options = { lazy: true, lane: true, relief, bleed: true, ice: ter.def.beds?.find(b => b.kind === 'ice'),
    materialAt: x => ter.materialAt(ter.x0 + x), vaultAt: ter.vault && (x => -ter.vault.at(ter.x0 + x)) };
  const ground = Float32Array.from({ length: ter.len + 1 }, (_, x) => ter.at(ter.x0 + x));
  const before = writes, main = SA.TerrainArt.profileTiles(ground, ter.len, depth, options);
  assert.equal(writes, before, '车道元数据不得提前生成画布');
  const full = SA.TerrainArt.profileTiles(ground, ter.len, depth, { ...options, lazy: false }, ter.len + 1)[0].c;
  assert.equal(full.height, depth, '非惰性调用保持完整高度');
  for (const tile of main) checkRestored(tile, full, depth);
  const pad = 8;
  for (const end of [0, ter.len]) {
    const top = ter.at(ter.x0 + end);
    // 平接块的横坐标会循环，材质和洞顶只取对应岸端，不能再次扫入河心。
    const apron = { ...options, apron: true, bankX: end, materialAt: () => options.materialAt(end),
      vaultAt: ter.vault && (() => options.vaultAt(end)) };
    if (banks[id]) assert.equal(apron.materialAt(), banks[id], id + ' 岸端底材');
    const tile = SA.TerrainArt.profileTiles(new Float32Array(256).fill(top), 255, depth, apron)[0];
    assert.equal(tile.width, 256);
    assert.equal(tile.x, -pad);
    const canvas = tile.c, { width } = canvas.image;
    assert.equal(canvas.width, 256 + 2 * pad);
    assert.equal(width, canvas.width);
    const fullApron = SA.TerrainArt.profileTiles(new Float32Array(256).fill(top), 255, depth,
      { ...apron, lazy: false })[0].c;
    checkRestored(tile, fullApron, depth, true);
    // 主图最后一块可能仅一列。前块会补全末尾，仍用它验证全部八列，尤其不能填住桥腹。
    const side = end === 0 ? main[0] : main.at(-1).width < pad ? main.at(-2) : main.at(-1);
    const edge = side.c;
    assert.equal(edge.width, Math.min(ter.len + 1 - side.x, side.width + pad));
    if (banks[id]) {
      // 比较真实相邻列，既查岸端，也查重复块。允许零散砾石和草根，整条垂直切痕不得超过半格。
      const left = pad, right = pad + 255;
      for (const [other, x] of [[side, end ? edge.width - 1 : 0], [tile, end ? right : left]]) {
        let run = 0;
        for (let d = 0; d < 170; d++) {
          const y = Math.round(top) + d;
          run = worldPixel(tile, end ? left : right, y) === worldPixel(other, x, y) ? 0 : run + 1;
          assert(run <= SA.K.CELL / 2, id + ' 岸端 ' + end + ' 在深度 ' + d + ' 出现连续竖缝');
        }
      }
    }
    for (let y = 0; y < depth; y++) for (let i = 0; i < pad * 2; i++) {
      assert.equal(worldPixel(tile, i, y), worldPixel(tile, i + 256, y));
      if (i < pad) {
        const source = worldPixel(side, (end ? edge.width - pad : 0) + i, y);
        const overlap = worldPixel(tile, i + (end ? 0 : 256 + pad), y);
        if (!source) assert.equal(overlap, 0, id + ' 场外贴片填住主图镂空');
        if ((id === 'clock' || id === 'tower') && (end ? i >= pad - 2 : i < 2)) assert.equal(overlap, source);
      }
      if (y === Math.round(top)) assert.equal(worldPixel(tile, i, y) >>> 24, 255);
    }
  }
}
assert(retainedBytes < fullBytes, '主战斗车道缓存应减少常驻像素');
assert(stagingBytes < fullBytes, '首次生成不能继续申请整幅天空的像素');
console.log('车道累计像素字节：完整 ' + fullBytes + '，首次临时缓冲 ' + stagingBytes + '，常驻 ' + retainedBytes + '。');

// 把最高地面放在第一块右边补画的八列之内。窄缓冲应保留冒出地面的芦苇及透明边。
{
  const ground = new Float32Array(100).fill(173);
  ground.fill(61, 40, 48);
  const options = { lazy: true, lane: true, bleed: true, materialAt: () => 'marsh' };
  const full = SA.TerrainArt.profileTiles(ground, 99, 200, { ...options, lazy: false })[0].c;
  const tile = SA.TerrainArt.profileTiles(ground, 99, 200, options, 40)[0];
  checkRestored(tile, full, 200);
  assert(tile.y < 61 - 8);
}
// 用外置桥面画笔交替落两种已知颜色，验证连续同色、换色、镂空和通道顺序，不锁定美术色板。
{
  const { deck } = SA.TerrainLondonArt;
  try {
    SA.TerrainLondonArt.deck = (lx, x, top, H, put) => {
      put(lx, top, '#15378c'); put(lx, top + 1, '#15378c');
      put(lx, top + 3, '#f16100'); put(lx, top + 4, '#15378c');
    };
    const tile = SA.TerrainArt.profileTiles([32], 0, 48, { lazy: true, lane: true, bleed: true, relief: 'clock' })[0];
    const data = tile.c.image.data, i = (32 - tile.y) * 4;
    const blue = [21, 55, 140, 255];
    assert.deepEqual(Array.from(data.subarray(i, i + 20)), [...blue, ...blue, 0, 0, 0, 0, 241, 97, 0, 255, ...blue]);
  } finally { SA.TerrainLondonArt.deck = deck; }
}
console.log('白塔投影、摆盘圆缘、缓存复用、泥地裁边和雪脊通过。基础六图 ' + groundColumns + ' 列含 ' + raisedColumns + ' 列凸起地层通过。');
