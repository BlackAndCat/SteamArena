// 执行各场景正式背景函数和共享采样函数，记录经过画布变换的实际坐标。
// 仅替代纹理和人物素材；检验全场景视差、附属锚点、补地与前后顺序，不写存档。
'use strict';
const fs = require('fs'), vm = require('vm'), assert = require('assert'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../js/scenes.js'), 'utf8');
const stages = fs.readFileSync(path.join(__dirname, '../js/stage-scenes.js'), 'utf8');
// 正式抽座使用独立种子。重开同一轮也要换座、变人数，常规赛仍保留固定满场。
const seats = vm.runInNewContext(src.match(/const rng = .*;/)[0] + '\n' +
  src.slice(src.indexOf('    function standSeats('), src.indexOf('    function buildStands(')) + '\nstandSeats', { TW: 1248 });
assert(seats(null, 42).length > 620);
assert.deepStrictEqual(seats(null, 42), seats(null, 43));
for (const [round, lo, hi] of [[0, 12, 21], [1, 29, 42], [2, 54, 74]]) {
  let last = [];
  for (let seed = 21; seed < 50; seed++) {
    const rows = seats(round, seed, last.length);
    assert(rows.length >= lo && rows.length <= hi && rows.length !== last.length);
    assert.deepStrictEqual(rows, seats(round, seed, last.length));
    const key = ([x, row]) => row * 2000 + x;
    assert.equal(new Set(rows.map(key)).size, rows.length);
    assert.notDeepStrictEqual(rows.slice(0, 10).map(key), last.slice(0, 10).map(key));
    last = rows;
  }
}
const helpers = src.slice(src.indexOf('  function strip('), src.indexOf('  const R ='));
const texture = (id, width = 1248, height = 72) => ({ id, width, height });
function frame(name, z = 1, camx = 0, oy = 0, time = 0) {
  const log = [], stack = [], g = {
    zoom: z, tx: 0, ty: 0,
    save() { stack.push([this.zoom, this.tx, this.ty]); },
    restore() { [this.zoom, this.tx, this.ty] = stack.pop(); },
    scale(x) { this.zoom *= x; }, rotate() {},
    translate(x, y) {
      this.tx += x * this.zoom; this.ty += y * this.zoom;
      if (name === 'Rural') log.push({ id: 'hub', x: x * this.zoom, y: y * this.zoom, scale: this.zoom });
    },
    fillRect(x, y, w, h) {
      assert([x, y, w, h].every(Number.isFinite), name + ' 附属动效出现无效坐标');
      // 取轮毂中心与小旗第一列，检验动效本身相对静态底座、旗杆的位置。
      if (name === 'Qual' && ((w === 5 && h === 5) || (w === 1 && h === 4))) {
        const d = w === 5 ? 2 : 0;
        log.push({ id: d ? 'wheelHub' : 'pennant', x: this.tx + (x + d) * this.zoom, y: this.ty + (y + d) * this.zoom });
      }
    },
    beginPath() {}, rect() {}, clip() {},
    createLinearGradient() { return { addColorStop() {} }; },
    drawImage(img, ...args) {
      const [x, y, w, h] = args.length === 8 ? args.slice(4) : args;
      assert(Number.isFinite(x) && Number.isFinite(y), `${name} 出现无效绘制坐标`);
      log.push({ id: img.id, x: x * this.zoom, y: y * this.zoom, scale: this.zoom,
        bottom: (y + (h ?? img.height)) * this.zoom, sourceX: args.length === 8 ? args[0] : null,
        extended: args.length === 8 && args[3] === 1 });
    },
  };
  const S = { skyZoom: z, viewHeight: 720 / z,
    horizon: texture('horizon', 2496, 340), bank: texture('bank', 2496, 436), sail: texture('sail', 18, 92), stacks: [[77, 31]],
    far: texture('city', 1248, 202), farY: 350, mid2: texture('tents', 1248, 152), mid2Y: 400,
    mid: texture('mid'), midY: 480, stands: Array(4).fill(texture('stands', 2496, 222)), standsY: 330,
    airship: texture('airship', 120, 40), balloon: texture('balloon', 24, 34), clock: [300, 350],
    ferris: [360, 318], pennants: [[181, 302], [561, 320], [1041, 294]], mill: [850, 284], oak: texture('oak', 200, 190),
    farChim: [[220, 330]], chimney: [200, 390], hearth: [200, 490, 10, 20], houseX: 400,
    anvil: [350, 510], lamp: [600, 500], farSmoke: [300, 340], cottage: [400, 420, 430, 430],
    tree: [600, 490], tufts: [], poles: [500], wires: Array(6).fill(texture('wire', 320, 70)), viaduct: [10, 800, 400],
    sheet: [500, 500], chims: [[500, 440]], lamps: [], laundry: [], pawn: [], pubSign: [],
    watch: [], crowd: [], gang: [], sills: [{ x: 300, y: 420, w: 20, h: 30 }], flag: [550, 340], glass: [200, 400, 350, 30], WL: 430,
    villaChim: [[400, 420]], barge: texture('barge', 70, 40), launch: texture('launch', 40, 25),
    willowF: Array(6).fill(texture('willow', 160, 160)), willows: [[400, 520]], boatFlag: [700, 440],
    picnic: 500, jetty: [600, 490], wheel: Array(8).fill(texture('wheel', 24, 24)),
  };
  if (name === 'Qual') { S.mid2 = texture('tents', 1248, 312); S.mid2Y = 240; }
  const marker = id => (g, x, y) => g.drawImage(texture(id, 1, 1), x, y);
  const colors = new Proxy({}, { get: () => ['#111', '#222', '#333', '#444', '#555'] });
  const weather = { iron: ['#111', '#222', '#333'], smoke: '#555' };
  const ctx = { S, g, SA: { Animals: {}, HomeScene: { BASE: 276 }, Config: { text: () => '' } },
    CATS: ['cat'], DOGS: ['dog'], CLIMBERS: ['mouse'], headTop: () => 4, animal: (key, pool) => pool[0],
    animalPaint(g, who, x, y) { g.drawImage(texture('animal:' + who, 1, 1), x, y); },
    H: 720, GROUND: 648, HZ: 408, F0: 552, GE: 538, TW: 1248,
    MW: 2496, DY: 0, TAU: Math.PI * 2, C: colors, P: { fire: ['#111', '#222', '#333', '#444'] },
    L: { sun: ['#111', '#222', 0.5, 250, 20], smoke: [], grass: [], gnd: [] },
    paintSky(g, S, vw, vh, oy) { g.drawImage(texture('sky', 1, 1), 200, 200 - oy); },
    blob() {}, clouds() {}, birds() {}, R: (g, ...args) => g.fillRect(...args.slice(0, 4)), hash: () => 0.5,
    folk: name === 'Rural' ? [{ x: 720, idle: texture('viewer', 40, 40), cheer: texture('viewer', 40, 40) }] : () => texture('folk', 40, 40),
    homeCoal: () => texture('home'), tom: () => texture('tom'), uncle: () => texture('uncle'),
    sprite: () => texture('crowd'), t: weather, wk: 'sun', SH: '#111', IN: null,
    smoke: marker('smoke'), sails: marker('sails'), sheet: marker('sheet'),
  };
  const builders = name === 'Qual' ? src : stages;
  const build = builders.indexOf('function build' + name);
  assert(build >= 0, '缺少场景构造器 ' + name);
  const start = builders.indexOf('    S.back =', build);
  const end = builders.indexOf('    S.front =', start);
  const stands = name === 'Qual' ? src.slice(src.indexOf('    S.drawStands ='), src.indexOf('    S.floor =', src.indexOf('    S.drawStands ='))) : '';
  vm.runInNewContext(helpers + stands + builders.slice(start, end), ctx);
  S.back(g, 1280 / z, 720 / z, oy, camx, time);
  const animalStart = src.indexOf('  function animalBack('), animalEnd = src.indexOf('  // ---------- 每帧的采样', animalStart);
  vm.runInNewContext(src.slice(animalStart, animalEnd) + `\nanimalBack('${name.toLowerCase()}', S, g, 1280 / S.skyZoom, ${oy}, ${camx}, ${time});`, ctx);
  assert.equal(stack.length, 0, name + ' 未恢复画布变换');
  return log;
}
const get = (rows, id) => { const row = rows.find(x => x.id === id && !x.extended); assert(row, '缺少绘制：' + id); return row; };
const scenes = ['Qual', 'Rural', 'Forge', 'Wild', 'Waste', 'Alley', 'Suburb'];
for (const scene of scenes) {
  const still = frame(scene), pan = frame(scene, 1, 400, 300), zoom = frame(scene, 2);
  assert(Math.abs(get(still, 'sky').y - get(pan, 'sky').y - 2.4) < 1e-8, scene + ' 天空垂直跟随过强');
  assert.equal(get(zoom, 'sky').scale, 1, scene + ' 天空跟随镜头放大');
  const ids = scene === 'Qual' ? ['city', 'tents', 'stands'] : scene === 'Forge' ? ['city', 'mid'] : ['city', 'tents', 'mid'];
  const motion = ids.map(id => {
    const a = get(still, id), b = get(pan, id), c = get(zoom, id);
    // 圆筒在固定屏幕竖条内采样，横移反映在纹理采样列，不能误用竖条的屏幕 x。
    const shift = id === 'stands' ? Math.abs(a.sourceX - b.sourceX) : Math.abs(a.x - b.x);
    return { id, dx: Math.min(shift, 1248 - shift), dy: Math.abs(a.y - b.y), scale: c.scale };
  });
  for (let i = 0; i < motion.length; i++) {
    assert(motion[i].dy > 0 && motion[i].dy <= 301, scene + ' 垂直投影超出镜头移动');
    if (i) assert(motion[i].dx > motion[i - 1].dx && motion[i].dy >= motion[i - 1].dy - 1 && motion[i].scale > motion[i - 1].scale, scene + ' 景深顺序错误');
  }
  const support = scene === 'Rural' ? 'tents' : scene === 'Qual' ? 'stands' : 'mid';
  const dy = id => get(still, id).y - get(pan, id).y;
  const animal = { Qual: 'derby', Rural: 'cat', Forge: 'soot', Wild: 'fox', Waste: 'crow', Alley: 'cat', Suburb: 'beagle' }[scene];
  assert(Math.abs(dy('animal:' + animal) - dy(support)) <= 1, scene + ' 动物脱离所在建筑层');
  // 广角、近镜和高空追弹：每个静态层向下延展，必须覆盖视口可见土地的接缝。
  for (const z of [0.4, 1, 2.4]) for (const oy of [-300, 0, 424]) {
    const rows = frame(scene, z, 0, oy);
    for (const id of ids) {
      const first = get(rows, id), ground = (552 - oy) * z;
      if (first.bottom < Math.min(ground, 720)) {
        assert(rows.some(row => row.id === id && row.extended && row.bottom >= Math.min(ground, 720)), scene + ':' + id + ' 底部漏天');
      }
    }
  }
  console.log(scene, JSON.stringify(motion));
}

// 气球位于远城前、游乐场后，缩放与平移顺序一致，十秒内不会急速漂移。
const still = frame('Qual'), later = frame('Qual', 1, 0, 0, 10), zoom = frame('Qual', 2);
const order = ['horizon', 'airship', 'city', 'bank', 'balloon', 'tents', 'stands'];
for (let i = 1; i < order.length; i++) {
  assert(zoom.findIndex(row => row.id === order[i - 1]) < zoom.findIndex(row => row.id === order[i]), '实际遮挡顺序错误');
  assert(get(zoom, order[i - 1]).scale < get(zoom, order[i]).scale, '天空和建筑深度顺序错误');
}
for (const id of ['airship', 'balloon']) {
  assert(Math.abs(get(still, id).x - get(later, id).x) <= 4, id + ' 自身漂移过快');
  assert(Math.abs(get(still, id).y - get(later, id).y) <= 1, id + ' 上下浮动过快');
}

// 游乐场比看台远。横移四百、追弹上抬三百与原地推近两倍时，分别限制三种跟随量。
const park = get(still, 'tents'), pan = frame('Qual', 1, 400), high = frame('Qual', 1, 0, -300);
assert(park.x - get(pan, 'tents').x <= 20, '游乐场横向跟车过快');
assert(get(high, 'tents').y - park.y <= 150, '游乐场仰拍时仍然跟着地面整幅移动');
assert(park.y - get(frame('Qual', 1, 0, 300), 'tents').y <= 245, '游乐场俯拍时跟随过强');
assert(get(zoom, 'tents').scale <= 1.05, '游乐场随近镜放大过多');
const rail = frame('Qual', 1, 0, -500);
assert(get(rail, 'bank').y + 231 < get(rail, 'tents').y + 160, '高空追弹时游乐场遮住了近岸铁路');
for (const z of [0.4, 1, 1.65, 2.4]) for (const delta of [0, 0.001, 0.43, 1]) {
  const rows = frame('Qual', z, 640 - 640 / z + 370 + delta, 648 - 560 / z + delta, 0.7 + delta);
  const layer = get(rows, 'tents');
  for (const [id, u, v] of [['wheelHub', 360, 318], ['pennant', 181, 302]]) {
    const anchor = get(rows, id);
    const dx = (anchor.x - layer.x) / layer.scale - u;
    assert(Math.abs(dx - Math.round(dx / 1248) * 1248) < 1e-6, id + ' 横向脱离底座或旗杆');
    assert(Math.abs((anchor.y - layer.y) / layer.scale - (v - 240)) < 1e-6, id + ' 纵向脱离底座或旗杆');
  }
}

// 烟囱烟、风车与铁皮的移动和所属建筑层相同，避免只改静态层造成悬空。
for (const [scene, id, host] of [['Forge', 'smoke', 'city'], ['Wild', 'smoke', 'tents'], ['Waste', 'sails', 'tents'], ['Waste', 'sheet', 'mid'], ['Alley', 'smoke', 'city']]) {
  const a = frame(scene), b = frame(scene, 1, 0, 200);
  const dy = id => get(a, id).y - get(b, id).y;
  assert(Math.abs(dy(id) - dy(host)) <= 1, scene + ':' + id + ' 脱离所属层');
}

// 车辆保持同一屏幕高度时，地面层始终在车后上方；追弹微小移动只允许亚像素级连续变化。
for (const scene of scenes) {
  const host = scene === 'Qual' ? 'stands' : 'mid';
  for (const z of [0.4, 1, 2.4]) {
    const oy = 648 - 560 / z;
    const rows = frame(scene, z, 350, oy);
    assert(get(rows, host).y < 560, scene + ' 近镜后排下沉到车辆前面');
    if (scene === 'Rural') {
      const floor = (552 - oy) * z;
      for (const id of ['viewer', 'animal:lamb']) assert(get(rows, id).bottom <= floor, id + ' 被草坡盖住');
    }
    const next = frame(scene, z + 0.0001, 350.001, oy + 0.001);
    for (const id of ['city', host]) {
      assert(Math.abs(get(rows, id).y - get(next, id).y) < 1.1, scene + ':' + id + ' 追弹时背景跳动');
      assert(Math.abs(get(rows, id).scale - get(next, id).scale) < 0.001, scene + ':' + id + ' 追弹时缩放跳变');
    }
  }
}

// 固定镜头中心推近时，风车几乎不横移，叶片上沿不出画，轮毂不沉到中景草坡下。
for (const z of [1, 1.6, 2, 2.4]) {
  const rows = frame('Rural', z, 640 - 640 / z, 648 - 560 / z);
  const hub = get(rows, 'hub'), slope = get(rows, 'tents');
  assert(Math.abs(hub.x - 850) < 9, '原地推镜拖动了远丘风车');
  assert(hub.y > 92 * hub.scale && hub.y < slope.y + 35 * slope.scale, '近镜遮住风车');
  const bank = get(frame('Qual', z, 640 - 640 / z, -100), 'bank');
  assert(bank.y < 450 && bank.bottom >= 720, '高空追弹时缺少近岸街区');
}

// 乡野前排最多露十六个像素，序战前景只绘制彩纸，起伏路线保留自己的高度。
const frontStart = src.indexOf('  function front(id, g,'), frontEnd = src.indexOf('\n  // 样机页', frontStart);
let nearBottom, clip;
const frontContext = { get: () => ({ skyZoom: 2, front(g, vw, vh) { nearBottom = vh; } }) };
vm.runInNewContext(src.slice(frontStart, frontEnd) + '\nthis.paint = front;', frontContext);
const frontG = { save() {}, restore() {}, beginPath() {}, rect(...args) { clip = args; }, clip() {}, drawImage() {} };
frontContext.paint('rural', frontG, 640, 360, 300, 0, 0);
assert.equal(nearBottom, 360);
assert.equal(clip[3] * 2, 16);
const qualStart = src.indexOf('    S.front =', src.indexOf('function buildQual'));
const qualEnd = src.indexOf('    return S;', qualStart);
let confetti = 0;
const qualContext = { S: { skyZoom: 2 }, C: { red: [], cream: [], navy: [] },
  R(g, x, y, w, h) { assert(w === 1 || w === 3); assert.equal(h, 2); confetti++; } };
vm.runInNewContext(src.slice(qualStart, qualEnd), qualContext);
clip = null;
qualContext.S.front(frontG, 640, 360, 300, 0, 0);
assert.equal(confetti, 12);
assert.equal(clip, null);
assert.equal(frontG.filter, undefined);
frontContext.paint('waste', frontG, 1280, 800, 300, 0, 0, { groundAt() {} });
assert.equal(nearBottom, 800);
// 用正式场景构造器覆盖三条时序。中途点击必须接着同一组图层生成，不能从头再画，也不能暴露半成品。
function prepare(before) {
  const { SA, context } = require('./game-runtime').loadGame();
  const make = context.document.createElement;
  let canvases = 0;
  context.document.createElement = tag => {
    const el = make(tag);
    if (tag === 'canvas') {
      canvases++;
      const g = el.getContext('2d');
      g.createImageData = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
      el.getContext = () => g;
    }
    return el;
  };
  vm.runInContext(src, context);
  const scene = SA.Scenes;
  const advance = steps => {
    for (let i = 0; i < steps; i++) if (!scene.prepareOpening()) break;
  };
  advance(before);
  const arena = scene.get('qual');
  assert(arena.far && arena.bank && arena.floor && arena.sky);
  advance(20);
  assert.equal(scene.prepareOpening(), false);
  assert.equal(arena.stands.length, 4);
  assert(!arena.sparse);
  for (const key of ['horizon', 'far', 'bank', 'mid2']) assert(arena[key]._pano4);
  const count = canvases;
  // 其他场地可以迟到，但接入时不能覆盖已预热的赛场，也不能提前生成额外的画布。
  vm.runInContext(stages, context);
  assert.strictEqual(SA.Scenes, scene);
  assert.equal(scene.looks('waste').length, 3);
  assert.equal(scene.get('qual'), arena);
  scene.prepareSide('qual');
  assert.equal(canvases, count);
  return count;
}
const cold = prepare(0);
assert.equal(prepare(3), cold);
assert.equal(prepare(20), cold);

// 首车可以在任一层画完后立刻上场。逐次模拟空闲帧，校验抢先开战、离开后继续和无空闲接口三条路径。
function pasture(limit, interrupt = false) {
  const { SA, context } = require('./game-runtime').loadGame();
  SA.S.load({ preview: true });
  assert(SA.S.finishOpeningDuel());
  const before = JSON.stringify(SA.S.d), queue = [], sizes = [];
  const create = context.document.createElement;
  context.document.createElement = tag => {
    const el = create(tag);
    if (tag === 'canvas') sizes.push(el);
    return el;
  };
  vm.runInContext(src, context);
  vm.runInContext(stages, context);
  vm.runInContext("Math.random = () => { throw Error('预热不得消耗随机数'); }", context);
  const scene = SA.Scenes;
  SA.current = 'garage';
  scene.prepareRural();
  assert.equal(sizes.length, 0, '没有空闲接口时保留原同步入口');
  context.requestIdleCallback = fn => queue.push(fn);
  context.requestAnimationFrame = fn => queue.push(fn);
  scene.prepareRural();
  scene.prepareRural();
  const tick = () => {
    assert.equal(queue.length, 1, '重复进车间不能叠加预热队列');
    queue.shift()();
  };
  for (let i = 0; i < limit && queue.length; i++) tick();
  const count = sizes.length;
  SA.current = 'battle';
  for (let n = 0; n < 2 && queue.length; n++) tick();
  assert.equal(queue.length, 0, '离开后须停止调度');
  assert.equal(sizes.length, count, '晚到的空闲回调不得补画场景');
  if (interrupt) {
    SA.current = 'arena';
    scene.prepareRural();
    for (let n = 0; n < 64 && queue.length; n++) tick();
    assert.equal(queue.length, 0);
    SA.current = 'battle';
  }
  const S = scene.get('rural');
  assert.equal(S.id, 'rural');
  assert.equal(typeof S.back, 'function');
  assert.equal(typeof S.front, 'function');
  for (const key of ['sky', 'sail', 'oak', 'floor', 'near', 'far', 'mid2', 'mid']) assert(S[key]?.width, key);
  if (interrupt || limit >= 64) {
    for (const key of ['far', 'mid2', 'mid']) assert.equal(S[key]._pano4.width, 4992);
  }
  scene.prepareSide('rural');
  assert.strictEqual(scene.get('rural'), S);
  assert.equal(JSON.stringify(SA.S.d), before, '首车原档不得因预热变化');
  // 构造出的静态大图应各一份。提前提交的雾带和光斑不计入布景原画。
  return sizes.filter(c => c.width >= 1200).map(c => [c.width, c.height]).sort();
}
const pastureCold = pasture(0);
for (const n of [1, 4, 8, 12, 17, 64]) assert.deepStrictEqual(pasture(n), pastureCold);
assert.deepStrictEqual(pasture(3, true), pastureCold);
console.log('全场景景深、地面锚点、追弹连续性、前景与序战分步预热通过');
