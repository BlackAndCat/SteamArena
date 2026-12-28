// 弹坑、剥开的地层和断梁。只读取战斗轮廓，所有纹理在世界坐标取样，不使用战斗随机数。
// 每个连续破口只缓存自身范围；地形没有变化时只贴图，水光、热流和排气另外按战斗时钟绘制。
window.SA = window.SA || {};
SA.TerrainDamageArt = (() => {
  const cache = new WeakMap(), round = Math.round;
  const grain = (x, y) => {
    const n = Math.imul(x, 15485863) ^ Math.imul(y, 32452843);
    return (Math.imul(n ^ n >>> 15, 2246822519) >>> 24) / 256;
  };
  const rect = (g, x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(round(x), round(y), round(w), round(h));
  };
  const soil = ['#1e1819', '#382424', '#59382a', '#895336', '#c28a53'];
  const stone = ['#17171f', '#302c33', '#57505a', '#8c8582', '#d0c4af'];
  const chalk = ['#262331', '#4c4751', '#988e88', '#d3c6b0', '#fff4db'];
  const frost = ['#102031', '#1e394d', '#3e7088', '#8fbed0', '#e4ffff'];
  const brick = SA.TerrainFinish.masonry;
  const wood = ['#211919', '#392321', '#784029', '#a75f31', '#dc9c56'];
  const iron = ['#11151d', '#282632', '#424450', '#666d72', '#b7ae99'];
  function colors(p) {
    if (p.skin === 'ice' || p.skin === 'snow') return frost;
    if (p.rubble === 'pier' || p.rubble === 'arch' || p.rubble === 'abutment') return brick;
    if (p.rubble === 'girder') return iron;
    if (p.rubble === 'timber') return wood;
    if (p.bed === 'marble' || p.bed === 'chalk' || p.rubble === 'chalk') return chalk;
    return p.skin === 'stone' || p.layer === 'rock' || p.layer === 'slag' ? stone : soil;
  }

  // 断面的五阶颜色依次给凹处、背光、岩芯、迎光面和新鲜断棱使用。
  // 采石沟保留台下的暖砂岩，多佛才是白垩。桥上的灰石盖板下露出红砖。
  const clay = ['#251e20', '#412e26', '#62422e', '#94633d', '#c39659'];
  const peat = ['#211d20', '#372c27', '#503c31', '#6b4e38', '#8d6b4a'];
  const grit = ['#292429', '#493936', '#785644', '#ab8057', '#ddbb80'];
  const lime = ['#25323a', '#48565a', '#7c8983', '#b8bba9', '#f2ebd0'];
  const slab = ['#292631', '#494453', '#81767a', '#baad9d', '#f5ead1'];
  const sand = ['#352c29', '#564337', '#896949', '#b1966d', '#e6cd94'];
  function fractureColor(t, p) {
    if (t.id === 'quarry') return grit;
    if (p.bed === 'chalk' || p.rubble === 'chalk') return lime;
    if (p.bed === 'marble') return slab;
    if (p.bed === 'sand') return sand;
    if (t.id === 'cutwater' || t.id === 'retort') return brick;
    if (p.rubble || p.skin === 'snow' || p.skin === 'stone' || p.layer === 'slag') return colors(p);
    return p.skin === 'mud' || p.skin === 'marsh' ? peat : p.layer === 'rock' ? grit : clay;
  }

  // 让相邻断块共用一条裂隙，但每条裂隙在自己的格内有偏移，避免连坑露出等距的齿。
  function facet(u, span, seed) {
    const start = i => (i + 0.72 * grain(i, seed + 1)) * span;
    let i = Math.floor(u / span);
    if (u < start(i)) i--;
    const a = start(i), f = (u - a) / (start(i + 1) - a), n = grain(i, seed);
    const ridge = Math.min(1, f / (0.23 + n * 0.18), (1 - f) / (0.51 - n * 0.22));
    return { n, f, ridge };
  }

  // 砂岩顺着矿层横断，白垩里有灰色燧石带，砖券则露出错开的卧缝。
  // 层面取世界标高，不会跟着上方凹凸的小碎口折成一排锯齿。
  function strata(g, c, x, u, top, base) {
    const mason = c === brick, chalky = c === lime;
    const pitch = mason ? 9 : chalky ? 13 : 11;
    // 长岩脉经过断层时一侧下错，缺口处留出本色的岩芯。
    const fault = c === grit ? facet(u, 98, 318).f : 0;
    const offset = mason ? 0 : round(u * (chalky ? 0.09 : 0.17) + 1.4 * Math.sin(u * 0.065)
      + 2.6 * facet(u, 38, 701).ridge) - (fault > 0.5 ? 4 : 0);
    for (let y = top; y < base;) {
      const level = Math.floor((y + offset) / pitch);
      const end = Math.min(base, (level + 1) * pitch - offset);
      const slip = mason ? level * 11 : level * 19 + Math.floor(y / 2);
      const stone = facet(u + slip, mason ? 22 : 39, 345 + level);
      const joint = mason && stone.f < 0.09;
      const shade = joint ? 1 : stone.n > 0.57 || (chalky && stone.f < 0.6) ? 3 : 2;
      rect(g, x, y, 2, end - y, c[shade]);
      if (y !== top && !joint && Math.abs(fault - 0.5) > 0.032 && (mason || stone.n > 0.18 || stone.f < 0.41)) {
        rect(g, x, y, 2, 1, c[1]);
        if (end - y > 2 && !mason && stone.f < 0.66)
          rect(g, x, y + 1, 2, 1, c[stone.f < 0.24 ? 4 : 3]);
      }
      y = end;
    }
  }

  // 背壁从原路面向下延伸。浅弹痕只撕开近侧几行，深坑保留远侧的半截地皮。
  // 整段地基失稳时才裁掉原山体，断面跟随实际落地位置。
  function bank(g, t, p, x, y, depth, edge) {
    const c = fractureColor(t, p), u = x - t.x0;
    const soft = c === clay || c === peat || c === sand;
    const turf = p.skin === 'grass' && !p.rubble, marble = c === slab;
    const block = facet(u, soft ? 17 : marble ? 48 : 32, 57), chip = facet(u - 5, 9, 82);
    const width = marble ? 31 : t.id === 'dover' ? 27 : 23;
    const scorch = p.char ? Math.max(0, 1 - depth / 5) * (0.21 + 0.32 * block.ridge) : 0;
    const cut = p.rubble ? 1 : Math.min(1, edge / 27, Math.sqrt(depth / 22) + scorch);
    // 板块一侧沉入坑壁，另一侧只剩白色短角。深浅变化时沿用同一块石板的断缝。
    const sunk = marble && block.n > 0.6;
    const lift = marble
      ? (sunk ? block.f * 4 - 6 : 5 - block.f * 6) + (chip.n - 0.65) * 3 + chip.ridge
      : (block.n * 6 - 3) * block.ridge + chip.ridge * 2;
    const h = p.rubble ? round(width + lift) : Math.max(1, round(depth + cut * (width - 5 + lift)));
    const back = y - h;
    // 火焰只扫过草梢时让焦痕贴地铺开，留下零星枯茎，不把完好的土画成深坑。
    if (!p.rubble && p.char && depth < 0.6) {
      rect(g, x, back, 2, h, chip.n > 0.55 ? '#7a5e35' : '#57452e');
      const burned = round(h * (0.42 + 0.33 * chip.ridge + 0.16 * block.f));
      rect(g, x, y - burned, 2, burned, block.n < 0.4 ? '#3d3025' : '#2b2423');
      if (chip.f < 0.18 && h > 4) rect(g, x, back + 2, 1, 3, '#a57636');
      if (h >= 7 && chip.f < 0.45) rect(g, x, y - 3, 2, 1, chip.n > 0.6 ? '#b45027' : '#553625');
      return back;
    }

    // 留出向坑心收暗的区域。坡脚偏黑，向上逐渐显出湿土、碎岩或翘起的板底。
    const plane = facet(u - 12, 43, 67), bed = facet(u + 14, 23, 99);
    const cap = Math.min(h, round(1 + cut * (2 + block.ridge * (2 + 6 * block.n))));
    const shade = round(Math.min(depth * 0.6, h * 0.46) * (0.36 + plane.ridge * 0.46 + chip.n * 0.18));
    const core = p.rubble ? y : Math.max(back + cap, y - shade);
    const foot = core - round((core - back - cap) * (c === grit ? 0.09 : 0.13 + bed.n * 0.35));
    rect(g, x, back, 2, h + 1, c[1]);
    if (c === grit || c === lime || c === brick) {
      strata(g, c, x, u, back + cap, foot);
    } else if (soft) {
      // 泥层里是被拔起的草根和缓慢剥落的湿土团。根须只从断草下伸出。
      const band = round((foot - back - cap) * (0.54 + 0.37 * plane.n + 0.24 * bed.ridge));
      rect(g, x, back + cap, 2, band, c[2]);
      const crack = back + cap + round(2 + 4 * bed.ridge);
      if (crack < foot && bed.n < 0.42) rect(g, x, crack, 2, 2, c[1]);
      if (turf && chip.f < 0.22 && chip.n < 0.8 && band > 4) {
        rect(g, x, back + cap - 2, 1, 4, '#b18b52');
        rect(g, x - 1, back + cap + 2, 1, round(2 + 5 * chip.n), '#89613a');
      }
    } else {
      // 大块板材斜着坐进坑壁。冷灰芯与暖白断面之间错开倒角，外缘的短裂缝留在原石上。
      const lean = block.n < 0.5 ? block.f : 1 - block.f;
      const step = round((foot - back - cap) * (0.47 + 0.23 * lean + 0.24 * bed.ridge));
      rect(g, x, back + cap, 2, step, c[block.f < 0.09 ? 1 : 2]);
      if (step > 3 && block.f > 0.11 && block.n > 0.37 && (!marble || block.f < (sunk ? 0.85 : 0.42)))
        rect(g, x, back + cap, 2, round(step * (0.12 + 0.28 * lean + 0.26 * chip.n)), c[3]);
      if (marble && step > 4 && chip.n < 0.28 && chip.f < 0.36) rect(g, x, back + cap, 2, 3, c[2]);
      if (marble && cut > 0.36 && block.n > 0.32 && block.f < 0.045) {
        rect(g, x, back - 3, 1, 5, '#81756e');
        rect(g, x - 2, back - 5, 3, 2, '#968875');
        rect(g, x - 4, back - 6, 2, 1, '#968875');
      }
    }
    if (core < y) rect(g, x, core, 2, y - core + 1, c[0]);
    if (foot + 3 < core && bed.n > 0.42 && bed.f < 0.68) {
      const ledge = foot + round(bed.ridge * 2);
      rect(g, x, ledge, 2, 2, c[2]);
      if (bed.f < 0.28) rect(g, x, ledge, 2, 1, c[3]);
    }

    // 断缘只在受光的半面留下亮棱，砖券最上面保留石质压顶。
    const facing = c === brick && !p.rubble ? stone : c;
    const sun = block.f < (marble && !sunk ? 0.27 : 0.28 + block.n * 0.37);
    const top = Math.min(cap, 1 + round(chip.ridge + cut * (sun ? 2 : 0)));
    rect(g, x, back, 2, cap, facing[sun ? 3 : 2]);
    if (turf && (block.n > 0.24 || depth < 4)) {
      const burnt = p.char && block.n < 0.55;
      rect(g, x, back, 2, top, burnt ? '#856231' : sun ? '#a1a14d' : '#707c3e');
      rect(g, x, back + top, 2, Math.min(3, cap - top + 1), burnt ? '#4d3a27' : '#43512c');
      if (!burnt && chip.f < 0.25 && cap > 3) rect(g, x - 1, back - 2, 2, 3, '#8f923d');
    } else if (soft) {
      if (sun && chip.n < 0.7 && c !== peat) rect(g, x, back, 2, 1, c[4]);
      if (cap > 3 && block.n > 0.45) rect(g, x, back + cap - 2, 2, 2, c[1]);
    } else {
      const light = marble ? '#fff9e5' : facing[4];
      if (sun || (!marble && block.f < 0.81))
        rect(g, x, back, 2, top, sun && chip.n > 0.18 ? light : facing[3]);
      if (cap > 4 && block.f < 0.1) rect(g, x, back + 1, 2, cap - 1, facing[1]);
    }
    return p.rubble ? null : back;
  }

  // 接地线在 y，近侧断口只在局部翘起。旧场没有铺面背壁，需补齐旧高度到坑底的裸露层。
  function face(g, t, p, x, y, old, depth) {
    const c = fractureColor(t, p), u = x - (t.x0 || 0);
    const ledge = facet(u + 13, 29, 95), chip = facet(u - 5, 12, 48);
    const loose = c === clay || c === peat || c === sand;
    const rock = p.limit > 0 && depth >= p.limit - 0.4;
    if (!t.points && y > old && !p.rubble) {
      const h = y - old, tier = round(h * (0.23 + ledge.ridge * 0.49));
      rect(g, x, old - 1, 2, h + 2, c[1]);
      rect(g, x, old - 1, 2, tier + 1, c[ledge.n > 0.76 ? 3 : 2]);
      rect(g, x, old - 1, 2, 2, c[chip.n > 0.58 ? 4 : 3]);
      if (h > 9) rect(g, x, y - 2 - round(chip.ridge * 3), 2, 6, c[0]);
    }
    // 上翘的废墟要补至原图，普通弹坑下缘依照土团大小收薄，避免整圈等宽描线。
    const bite = p.rubble ? 1 : Math.min(1, depth / 6);
    const h = Math.max(old - y + 3, round(2 + bite * (2 + 5 * ledge.ridge + 3 * chip.n)));
    const heel = round(h * (0.2 + 0.49 * chip.ridge));
    rect(g, x, y, 2, h, c[ledge.n > 0.69 ? 2 : 1]);
    rect(g, x, y, 2, heel, c[loose && chip.n < 0.25 ? 1 : 2]);
    if (rock) {
      rect(g, x, y - 2, 2, h, '#262632');
      rect(g, x, y - 2, 2, 2, chip.f < 0.25 ? '#8a8885' : '#494955');
    } else if (!p.rubble && p.char && depth < 0.6) {
      rect(g, x, y - 1, 2, 3, chip.n > 0.24 ? '#4a3629' : '#201d20');
    } else if (!p.rubble && chip.n > 0.33 && ledge.n < 0.86) {
      const lip = round(bite * (loose ? chip.ridge * 3 : (ledge.ridge + chip.ridge * 0.4) * 3));
      rect(g, x, y - lip, 2, lip + 2, c[chip.f < 0.52 ? 3 : 2]);
      if (chip.f < 0.61 && c !== peat && (!loose || ledge.n > 0.57)) rect(g, x, y - lip, 2, 1, c[4]);
    }
  }

  // 积水只在真实的渗水区出现。高出同一水位的脊把池面隔开，倒影和流光必须分别在两岸收住。
  function pool(g, row, pools) {
    const y = Math.max(...row.map(a => a.y)) - 8;
    for (let i = 0; i < row.length; i++) {
      if (row[i].y < y) continue;
      const start = i;
      while (i + 1 < row.length && row[i + 1].y >= y) i++;
      const l = row[start].x, r = row[i].x + 2;
      let wave;
      for (let j = start; j <= i; j++) {
        const a = row[j], x = a.x, h = a.y - y;
        const shore = Math.min(x - l, r - x - 2);
        const gleam = grain(x >> 3, y), mud = grain(x >> 2, 43);
        const d = Math.min(h + 2, 2 + round(shore * 0.5));
        rect(g, x, y, 2, d + 2, '#2c3733');
        rect(g, x, y, 2, d, shore < 3 ? '#64513a' : gleam > 0.62 ? '#527170' : '#415b5b');
        if (shore < 3 && mud > 0.38) rect(g, x, y - 1, 2, 1, '#95805a');
        if (shore > 2) {
          rect(g, x, y, 2, 1, gleam > 0.49 ? '#ccc59e' : '#889989');
          if (d > 5 && mud > 0.47) rect(g, x, y + d - 3, 2, 2, '#364d4b');
        }
        // 动画最深一行在水下四像素。遇到不足五像素的浅滩就截断这一段流光。
        if (d >= 5) {
          if (!wave) wave = { l: x, r: x, y };
          wave.r = x + 2;
        }
        if (wave && (d < 5 || j === i)) {
          if (wave.r - wave.l >= 6) pools.push(wave);
          wave = null;
        }
      }
    }
  }

  // 只有塌方要从旧底图上挖掉一整块山体。普通弹坑用背壁覆盖旧路面，避免露出远景的天空。
  function piece(ter, grid, first, last) {
    const mask = new Path2D();
    const pts = grid.slice(first, last + 1), l = Math.floor(pts[0].x), r = Math.ceil(pts.at(-1).x);
    const rows = [], pools = [], vents = ter.damage.vents;
    const beam = ter.id === 'railway' || ter.id === 'hoist';
    const high = Math.floor(Math.min(...pts.map(p => Math.min(p.origin, p.base)))) - 44;
    const low = Math.ceil(Math.max(...pts.map(p => Math.max(p.origin, p.base + p.depth)))) + (beam ? 176 : 26);
    const c = document.createElement('canvas');
    c.width = r - l + 12; c.height = low - high;
    const g = c.getContext('2d');
    g.translate(6 - l, -high);
    const brush = SA.TerrainMachinery.pen(g);
    let i = 1;
    if (beam) SA.TerrainArt.brokenDeck(g, ter, l, r, high, low);
    for (let x = l; x < r; x += 2) {
      while (i < pts.length - 1 && pts[i].x < x) i++;
      const a = pts[i - 1], b = pts[i], f = Math.max(0, (x - a.x) / (b.x - a.x));
      const p = f < 0.5 ? a : b;
      const old = round(a.origin + f * (b.origin - a.origin));
      const y = round(ter.at ? ter.at(x) : ter.ground[x]);
      const depth = a.depth * (1 - f) + b.depth * f;
      if (!p.char && !p.rubble && depth < 0.3 && y === old) continue;
      let back = null;
      if (p.skin === 'ice') {
        if (!p.exposed || p.layer !== 'deep') SA.TerrainFinish.iceEdge(brush, x, y, old, depth);
      } else {
        if (ter.points) back = bank(g, ter, p, x, y, depth, Math.min(x - l, r - x));
        face(g, ter, p, x, y, old, depth);
        if (p.exposed && (p.layer === 'gas' || p.layer === 'steam')) SA.TerrainFinish.pipe(brush, p, x, y, old, vents);
      }
      // 河道水线由场景按实时河床统一绘制。已经没入河水的地面不再盖第二层地下水。
      rows.push({ x, y, p, back, flooded: ter.works?.water.depth(x, y) > 0 });
    }
    // 大件先就地搁在废墟上，小件遮根。只画缓存内有同类落料的区段，避免跨过河口或完好桥脚。
    for (let j = 0; j < rows.length;) {
      const a = rows[j], kind = a.p.rubble;
      if (!kind || a.flooded) { j++; continue; }
      const seed = Math.floor(grain(a.x, 4) * 53);
      const bar = kind === 'timber' || kind === 'girder';
      const count = bar ? 14 + seed % 10 : 5 + seed % 8;
      const b = rows[j + count];
      if (b?.p.rubble !== kind || b.flooded || b.x - a.x !== count * 2) { j++; continue; }
      if (bar) {
        // 长材一端埋入坍塌面，另一端朝上折断。卷扬架留锈色，铁路保留压断的枕木和轨扣。
        const c = kind === 'timber' ? wood : ter.id === 'hoist' ? SA.TerrainMachinery.rust : iron;
        const dir = seed % 3 ? 1 : -1, foot = dir > 0 ? a : b, tip = dir > 0 ? b : a;
        const x = tip.x - 4 * dir, y = tip.y - 3 - seed % 10;
        if (ter.id === 'railway') {
          const middle = rows[j + (count >> 1)];
          brush.beam(middle.x - dir * 5, middle.y - 18, middle.x + dir * 3, middle.y, 8, wood);
          brush.rod(foot.x, foot.y - 10, middle.x + 5, middle.y - 15, 3, iron[3]);
        }
        brush.beam(foot.x, foot.y + 2, x, y, 8, c);
        if (kind === 'girder') {
          brush.beam(x - 3 * dir, y - 5, x + 2 * dir, y + 5, 5, c);
          brush.bolt(x, y);
        } else {
          brush.rod(foot.x + 4 * dir, foot.y + 2, x - 3 * dir, y, 1, wood[1]);
          brush.rod(x - 4 * dir, y, x + 4 * dir, y - 5, 2, wood[4]);
        }
      } else if (ter.id === 'quarry') {
        // 从同一层暖砂岩崩下的石片。沿坡留出几段裸土，细片埋进坡脚，不能排成白色路缘。
        const k = grain(a.x, 37), w = round((b.x - a.x) * (0.54 + 0.43 * k));
        const h = 4 + round(6 * k), y = rows[j + (count >> 1)].y;
        if (k > 0.25) SA.TerrainFinish.block(brush, a.x, y - h + seed % 6, w, h, grit, seed);
        if (k > 0.68) SA.TerrainFinish.block(brush, b.x - 6, b.y - 3, 9, 4, grit, seed + 2);
      } else {
        const c = colors(a.p), stoneCap = c === brick && seed % 4 === 1;
        const w = (b.x - a.x) - 2, h = 6 + seed % 5;
        const y = Math.min(a.y, b.y);
        // 断墩与塌拱保留散落的券石和错缝砖，避免把整片山体涂成红色的土坡。
        if (c === brick && !ter.points) for (let v = y + 6; v < a.p.origin - 4; v += 9) {
          const dx = Math.round(grain(a.x, v) * 9);
          SA.TerrainFinish.block(brush, a.x - dx, v - dx % 4, w + 2, 6 + dx % 4, dx === 4 ? stone : brick, seed + dx);
        }
        SA.TerrainFinish.block(brush, a.x, y - h + 3, w, h, stoneCap ? stone : c, seed);
        if (seed % 3) SA.TerrainFinish.block(brush, b.x - 9, b.y - 3, 9, 5, c, seed + 1);
      }
      j += count + seed % 4;
    }
    for (let j = 0; j < rows.length; j++) {
      const a = rows[j], kind = a.p.layer;
      if (a.flooded || !a.p.exposed || (kind !== 'water' && kind !== 'deep')) continue;
      const start = j;
      while (rows[j + 1]?.p.exposed && !rows[j + 1].flooded && rows[j + 1].p.layer === kind && rows[j + 1].x - rows[j].x <= 2) j++;
      const row = rows.slice(start, j + 1);
      if (kind === 'deep') SA.TerrainFinish.iceHole(brush, row, pools, ter.damage);
      else pool(g, row, pools);
    }
    if (rows.length) {
      if (beam) {
        mask.moveTo(l, high);
        for (let x = l; x < r; x += 3) mask.lineTo(x, ter.at(x) + 167);
        mask.lineTo(r, ter.at(r) + 167);
        mask.lineTo(r, high); mask.closePath();
      } else {
        mask.moveTo(rows[0].x, rows[0].back ?? high);
        for (const a of rows) mask.lineTo(a.x, a.y);
        mask.lineTo(rows.at(-1).x + 2, rows.at(-1).y);
        mask.lineTo(rows.at(-1).x + 2, rows.at(-1).back ?? high);
        for (let j = rows.length - 1; j >= 0; j--) mask.lineTo(rows[j].x, rows[j].back ?? high);
        mask.closePath();
      }
    }
    return { c, x: l - 6, y: high, pools, mask, first, last,
      shape: pts.map(p => ({ base: p.base, depth: p.depth, char: p.char, rubble: p.rubble })) };
  }

  // 将旧地表和车辙一起裁到当前接地线。图块、洞顶和建筑仍走原有缓存，俯仰与命中不查询画布。
  function begin(g, ter) {
    const d = ter.damage;
    if (!d?.revision) return;
    let last = cache.get(ter);
    if (!last || last.revision !== d.revision || last.vents !== d.vents.length) {
      const mask = new Path2D(), pieces = [], grid = d.grid;
      mask.rect(-100000, -100000, 200000, 200000);
      const active = p => p && (p.depth || p.char || p.rubble);
      for (let i = 0; i < grid.length; i++) if (active(grid[i])) {
        const start = Math.max(0, i - 1);
        while (active(grid[i + 1])) i++;
        // 一段桥落下时沿用其余破口的纹理和裁切线。只保留当前战局正在使用的一份贴图。
        const end = Math.min(grid.length - 1, i + 1);
        let patch = last?.vents === d.vents.length && last.pieces.find(a => a.first === start && a.last === end);
        if (!patch || !patch.shape.every((p, j) => {
          const q = grid[start + j];
          return p.base === q.base && p.depth === q.depth && p.char === q.char && p.rubble === q.rubble;
        })) patch = piece(ter, grid, start, end);
        mask.addPath(patch.mask);
        pieces.push(patch);
      }
      last = { revision: d.revision, vents: d.vents.length, mask, pieces };
      cache.set(ter, last);
    }
    g.save(); g.clip(last.mask, 'evenodd');
    return last;
  }

  // 车心可能仍悬在冰沿上。以最近一片真实冰水的水平线裁车，斜坑也不会露出水下履带。
  function waterline(ter, x) {
    let gap = Infinity, y = ter.at(x) - 11;
    for (const patch of cache.get(ter)?.pieces || []) for (const a of patch.pools) if (a.ice) {
      const dist = Math.max(a.l - x, x - a.r, 0);
      if (dist < gap) { gap = dist; y = a.y; }
    }
    return y;
  }

  // 残存承重处的裂纹由耐久直接决定。木架落在渣丘切面内，桥墩落在下层地面。
  function supports(g, ter, cars) {
    for (const p of ter.damage.posts) {
      if (p.fall >= 1 || p.members) continue;
      if (p.kind === 'timber' && p.hp) for (const x of p.toes) {
        const y = ter.ground[round(x)], a = SA.TerrainMachinery.pen(g);
        for (const side of [-1, 1]) {
          a.beam(x + side * 17, y + 30, x + side * 13, y + 4, 9, wood);
          a.beam(x + side * 14, y + 21, x, y + 4, 5, wood);
        }
        a.beam(x - 21, y + 3, x + 21, y + 3, 8, wood);
        for (const dx of [-13, 13]) a.bolt(x + dx, y + 3);
      }
      if (p.hp === p.max && !p.strain) continue;
      if (p.kind === 'ice') {
        SA.TerrainFinish.cracks(g, ter, p, cars);
        continue;
      }
      for (const x of p.toes || [p.x]) {
        const y = p.kind === 'pier' ? p.y + 12 : ter.at ? ter.at(x) : ter.ground[round(x)];
        for (let i = 0; i < 4 + 15 * (1 - p.hp / p.max); i++) {
          const dx = (i % 6 < 3 ? i % 6 : 6 - i % 6) * 2 - 3;
          rect(g, x + dx, y + i * 2, 4, 2, '#21171b');
          rect(g, x + dx + 4, y + i * 2, 1, 2, '#cca079');
        }
      }
    }
  }

  function paint(g, ter, sheet, cam, t) {
    if (!sheet) return;
    g.restore();
    for (const patch of sheet.pieces) {
      if (patch.x > cam.x + cam.w || patch.x + patch.c.width < cam.x) continue;
      g.drawImage(patch.c, patch.x, patch.y);
      for (const a of patch.pools) {
        if (a.ice) {
          SA.TerrainFinish.driftIce(SA.TerrainMachinery.pen(g), a, t);
          continue;
        }
        const run = a.r - a.l;
        for (let j = 0; j < run / 15; j++) {
          const x = a.l + (j * 23 + t * 8) % run;
          rect(g, x, a.y + 1 + j % 4, Math.min(8, a.r - x), 1, '#9daca0');
        }
      }
    }
  }

  return { begin, paint, jets: SA.TerrainFinish.jets, supports, waterline };
})();
