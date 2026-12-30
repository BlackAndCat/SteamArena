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

  // 断口只露出被切开的材料。采石沟留暖砂岩，白崖和广场露浅石，砖券仍是红芯。
  const grit = ['#292429', '#493936', '#785644', '#ab8057', '#ddbb80'];
  const peat = ['#181a1e', '#2c2524', '#463629', '#936940', '#c99d62'];
  const sand = ['#352c29', '#564337', '#896949', '#b1966d', '#e6cd94'];
  function fractureColor(t, p) {
    if (t.def.id === 'quarry') return grit;
    if (t.id === 'railway' || t.id === 'hoist') return iron;
    if (p.bed === 'sand') return sand;
    if (t.id === 'cutwater' || t.id === 'retort') return brick;
    if (p.skin === 'mud' || p.skin === 'marsh') return peat;
    return colors(p);
  }

  // 多佛塌肩仍是一整层浅色白垩。节理剥开的短岩片半埋在坡里，岩片之间露出平整的承重沿。
  function chalkFall(g, x, y, u) {
    const n = Math.floor(u / 86), offset = u - n * 86, k = grain(n, 57);
    const w = 12 + round(18 * grain(n, 31)), d = offset - round(6 + 27 * k);
    const chip = grain(u >> 3, 13);
    const rise = Math.max(0, Math.min(round(4 + 5 * k), Math.floor(d * 0.65), Math.floor(w - d)));
    rect(g, x, y, 2, 8 + round(6 * chip), '#969e94');
    rect(g, x, y, 2, 5 + round(5 * k + 2 * chip), '#c2c2af');
    rect(g, x, y, 2, 2, chip < 0.18 ? '#a1a596' : '#eee7cf');
    if (rise) {
      rect(g, x, y - rise, 2, rise + 3, '#737c76');
      rect(g, x, y - rise, 2, rise + 1, d > w * 0.72 ? '#a5aa9e' : '#d8d4be');
      rect(g, x, y - rise, 2, 1, '#fff4d9');
    } else if (offset > 63 && offset < 75 && k > 0.43) {
      rect(g, x, y - 2, 2, 4, offset > 70 ? '#808a83' : '#d4d2bd');
    }
  }

  // 侧视只有一条接地线。土团短、石片长，裂隙与残片固定在地层里，复击后不会整体换位。
  function face(g, t, p, x, y, w, old, depth) {
    const c = fractureColor(t, p), u = x - (t.x0 || 0);
    const loose = c === soil || c === peat || c === sand;
    const span = loose ? 16 : 32, n = Math.floor(u / span);
    const k = grain(n, 61), joint = u - n * span - Math.floor(k * span * 0.64);
    const chip = grain(u >> 3, 11);
    const h = Math.max(old - y + 2, round(5 + 3 * k + 3 * chip));
    if (p.limit && depth >= p.limit - 0.4) {
      // 基岩到顶后只留短短的冷灰断纹。喷发和热渣另按战斗时钟绘制。
      rect(g, x, y, w, h - 1, '#262632');
      rect(g, x, y, w, 2, joint < 3 ? '#4c4a55' : '#76737b');
      return;
    }
    if (p.char && p.skin === 'grass' && depth < 0.6 && !p.rubble) {
      rect(g, x, y, w, h + 2, '#422c22');
      rect(g, x, y, w, round(2 + 4 * chip), k > 0.78 ? '#91502c' : '#1e191b');
      return;
    }

    // 湿泥扁而暗。翻土露出断续的红褐色土块，只有坑肩留草根。雪遇热只融化，不留草灰。
    rect(g, x, y, w, h, c[1]);
    if (loose) {
      const turf = p.skin === 'grass' && depth < 5 && !p.char;
      const clod = grain(u >> 3, 4);
      rect(g, x, y, w, round(3 + 4 * clod), c[2]);
      if (turf) {
        rect(g, x, y, w, 3, '#87903f');
        if (joint >= 0 && joint < 2) rect(g, x, y + 3, w, 4, '#bc8b49');
      } else if (c === peat) {
        rect(g, x, y, w, 3, k < 0.38 ? '#917252' : '#302524');
      } else {
        rect(g, x, y, w, clod < 0.25 ? 4 : 2, clod < 0.25 ? c[0] : k > 0.46 ? c[4] : c[3]);
      }
      return;
    }

    // 砂岩横向崩落，石板斜劈。地基击穿后板缝加深，喷汽和燃气从破口冒出。
    const broken = p.exposed && (p.layer === 'gas' || p.layer === 'steam');
    rect(g, x, y, w, round(3 + 4 * chip), c[2]);
    if (c === grit) {
      rect(g, x, y, w, chip > 0.52 ? 4 : 2, chip > 0.52 ? '#492e28' : '#c3834a');
      if (k > 0.67 && chip < 0.72) rect(g, x, y + 4, w, 2, '#e7ad66');
    } else if (c === frost) {
      rect(g, x, y, w, depth > 6 ? 2 : 4, chip < 0.42 ? c[3] : c[4]);
      return;
    } else if (joint >= 0 && joint < (broken ? 7 : 4)) {
      rect(g, x, y, w, joint < 2 ? h : 4, c[0]);
    } else {
      const rim = broken && chip < 0.64 ? c[0] : chip > 0.52 ? c[4] : c[3];
      rect(g, x, y, w, chip > 0.76 ? 4 : 2, rim);
    }
    // 斜缝向左右错开，止于下一层。雪和浮土没有这种硬质断纹。
    if (joint >= 0 && joint < 2 && (broken || k > 0.55)) {
      const dx = chip < 0.48 ? -2 : 2;
      rect(g, x + dx, y + 6, 2, 5, c[0]);
      rect(g, x + 2 * dx, y + 10, 2, broken ? 6 : 2, c[0]);
    }
  }

  // 限定在相连的渗水列内。水面持平，遇到露出水面的土脊或过浅的岸边就截断水纹。
  function pool(g, row, pools) {
    const y = Math.max(row[0].y, row.at(-1).y, Math.max(...row.map(a => a.y)) - 8);
    let wave;
    for (const a of row) {
      // 水平面不能高过任意一岸，水色向泥里浸入两行，露出的土脊保持本色。
      const h = a.y - y;
      if (h >= 0) {
        rect(g, a.x, y, a.w, h + 2, '#31666b');
        rect(g, a.x, y, a.w, h ? 2 : 1, '#9bd0c1');
      }
      // 流光最深可到水下第四行，整段都要留够五行水。
      if (h < 5) { wave = null; continue; }
      if (!wave) wave = { l: a.x, y };
      wave.r = a.x + a.w;
      if (a.x - wave.l < 6 && wave.r - wave.l >= 6) pools.push(wave);
    }
  }

  // 从原地面裁到真实坑底。除积水和塌落的实体，破口上方全留给远景。
  function piece(ter, grid, first, last) {
    const mask = new Path2D();
    const pts = grid.slice(first, last + 1), l = Math.floor(pts[0].x), r = Math.ceil(pts.at(-1).x);
    const rows = [], pools = [];
    const beam = ter.id === 'railway' || ter.id === 'hoist';
    const high = Math.floor(Math.min(...pts.map(p => Math.min(p.origin, p.base)))) - 44;
    let low = Math.ceil(Math.max(...pts.map(p => Math.max(p.origin, p.base + p.depth)))) + (beam ? 176 : 26);
    // 刚贯穿的浅洞也要容下完整水色。水线比原冰面低五行，向下再画三十六行。
    for (const p of pts) if (p.exposed && p.layer === 'deep') low = Math.max(low, round(p.origin) + 5 + 36);
    const c = document.createElement('canvas');
    c.width = r - l + 12; c.height = low - high;
    const g = c.getContext('2d');
    g.translate(6 - l, -high);
    const brush = SA.TerrainMachinery.pen(g);
    let i = 1;
    if (beam) SA.TerrainArt.brokenDeck(g, ter, l, r, high, low);
    const height = x => round(ter.at ? ter.at(x) : ter.ground[x]);
    const wet = p => p.skin === 'ice' || p.exposed && p.layer === 'water';
    const thinIce = x => ter.damage.posts.some(q => q.kind === 'ice' && x >= q.x0 && x < q.x1);
    for (let x = l, w; x < r; x += w) {
      while (i < pts.length - 1 && pts[i].x < x) i++;
      const a = pts[i - 1], b = pts[i], f = Math.max(0, (x - a.x) / (b.x - a.x));
      const p = x < (a.x + b.x) / 2 ? a : b;
      const old = round(a.origin + f * (b.origin - a.origin));
      const y = height(x);
      // 平缓处仍用两像素一笔。水边必须按本列定高、分清左右，泥水不能跨上相邻的高地。
      // 沼泽岸脚有间隔仅 1.2 像素的折点，下一列可能已经跨过 b 的右边界。
      const next = p === a ? b : pts[i + 1];
      const cut = next && x + 1 >= (p.x + next.x) / 2 && (wet(p) || wet(next));
      // 拆开一对后从下一个双列起点恢复合笔，不偏移后方干地的纹理。
      // 冰带最右半列可能已经取到岸材。逐列判断是否还露着原冰，岸土不能多盖住一列受力面。
      const bank = a.layer === 'deep' && b.layer !== 'deep';
      w = (x - l) % 2 || cut || bank || x + 1 >= r || wet(p) && height(x + 1) !== y ? 1 : 2;
      const depth = a.depth * (1 - f) + b.depth * f;
      if (!p.char && !p.rubble && depth < 0.3 && y === old) continue;
      if (p.skin === 'snow' && ter.id === 'floe' && !p.exposed) {
        // ???????????????????????????????????
        const h = Math.max(0, 10 - round(depth));
        rect(g, x, y, w, Math.max(h + 3, old + 16 - y), '#5799b0');
        rect(g, x, y, w, h + 1, h > 4 ? '#c5dce1' : '#99d4d9');
        rect(g, x, y, w, h > 6 ? 4 : 2, h > 4 ? '#fffbea' : '#e9fff7');
      } else if (p.rubble === 'chalk' && depth < 0.3) {
        chalkFall(g, x, y, x - ter.x0);
      } else if (p.skin === 'ice') {
        if (!p.exposed || p.layer !== 'deep') {
          // 短冰茬只画在实际承重的薄冰上，厚冰岸保留原色。
          const thin = p.layer === 'deep' && thinIce(x);
          if (w === 2 && p.layer === 'deep' && thin !== thinIce(x + 1)) w = 1;
          SA.TerrainFinish.iceEdge(brush, x, y, old, depth, thin, w);
        }
      } else {
        face(g, ter, p, x, y, w, old, depth);
      }
      // 河道水线由场景按实时河床统一绘制。已经没入河水的地面不再盖第二层地下水。
      // 铁路水鹤破裂后水面会向两岸扩散。折梁和枕木仍留在原位，后画的水层自然遮住浸水部分。
      rows.push({ x, y, w, p, flooded: !ter.def.spill && ter.works?.water.depth(x, y) > 0 });
    }
    // 大件先就地搁在废墟上，小件遮根。只画缓存内有同类落料的区段，避免跨过河口或完好桥脚。
    // 破口仍按原来的双列取样放置落料，水边拆成两笔不能抹掉梁端或改变石块的落点。
    const debris = pts.some(p => p.rubble) ? rows.filter(a => (a.x - l) % 2 === 0) : [];
    for (let j = 0; j < debris.length;) {
      const a = debris[j], kind = a.p.rubble;
      if (!kind || kind === 'chalk' || a.flooded) { j++; continue; }
      const seed = Math.floor(grain(a.x, 4) * 53);
      const bar = kind === 'timber' || kind === 'girder';
      const count = bar ? 14 + seed % 10 : 5 + seed % 8;
      const b = debris[j + count];
      if (b?.p.rubble !== kind || b.flooded || b.x - a.x !== count * 2) { j++; continue; }
      if (bar) {
        // 长材一端埋入坍塌面，另一端朝上折断。卷扬架留锈色，铁路保留压断的枕木和轨扣。
        const c = kind === 'timber' ? wood : ter.id === 'hoist' ? SA.TerrainMachinery.rust : iron;
        const dir = seed % 3 ? 1 : -1, foot = dir > 0 ? a : b, tip = dir > 0 ? b : a;
        const x = tip.x - 4 * dir, y = tip.y - 3 - seed % 10;
        if (ter.id === 'railway') {
          const middle = debris[j + (count >> 1)];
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
      } else if (ter.def.id === 'quarry') {
        // 从同一层暖砂岩崩下的石片。沿坡留出几段裸土，细片埋进坡脚，不能排成白色路缘。
        const k = grain(a.x, 37), w = round((b.x - a.x) * (0.54 + 0.43 * k));
        const h = 4 + round(6 * k), y = debris[j + (count >> 1)].y;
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
      while (rows[j + 1]?.p.exposed && !rows[j + 1].flooded && rows[j + 1].p.layer === kind && rows[j + 1].x === rows[j].x + rows[j].w) j++;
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
        // 裁口和填色共用同一列宽与整数高度，跨过未损的地脊时不连线。
        for (const a of rows) mask.rect(a.x, high, a.w, a.y - high);
      }
    }
    return { c, x: l - 6, y: high, pools, mask, first, last,
      shape: pts.map(p => ({ base: p.base, depth: p.depth, char: p.char, rubble: p.rubble })) };
  }

  // 将旧地表和车辙一起裁到当前接地线。图块、洞顶和建筑仍走原有缓存，俯仰与命中不查询画布。
  function begin(g, ter) {
    const d = ter.damage;
    // 通透的甲板逐帧按实际高度铺面。通用坑贴图会填实板下的空隙，在升降时还会留在原位。
    if (!d?.revision || ter.def.openDeck) return;
    let last = cache.get(ter);
    if (!last || last.revision !== d.revision) {
      const mask = new Path2D(), pieces = [], grid = d.grid;
      mask.rect(-100000, -100000, 200000, 200000);
      const active = p => p && (p.depth || p.char || p.rubble);
      for (let i = 0; i < grid.length; i++) if (active(grid[i])) {
        const start = Math.max(0, i - 1);
        while (active(grid[i + 1])) i++;
        // 一段桥落下时沿用其余破口的纹理和裁切线。只保留当前战局正在使用的一份贴图。
        const end = Math.min(grid.length - 1, i + 1);
        let patch = last?.pieces.find(a => a.first === start && a.last === end);
        if (!patch || !patch.shape.every((p, j) => {
          const q = grid[start + j];
          return p.base === q.base && p.depth === q.depth && p.char === q.char && p.rubble === q.rubble;
        })) patch = piece(ter, grid, start, end);
        mask.addPath(patch.mask);
        pieces.push(patch);
      }
      last = { revision: d.revision, mask, pieces };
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

  // 冷壳从轮下向两侧开裂，折点钉在岩面上。先裂开表皮，再露出灰白断边，最后向下分叉。
  // 顶面只在个别裂口处断开，亮热芯仍由揭穿后的热渣画笔绘制。
  function slagCracks(g, ter, p, cars, l, r) {
    if (p.x1 <= l || p.x0 >= r) return;
    const wear = Math.min(1, Math.max(1 - p.hp / p.max, p.strain / 0.46));
    const center = SA.TerrainFinish.loadCenter(ter, cars, p.x0, p.x1) ?? p.x;
    const start = Math.max(l, center - (center - p.x0) * wear);
    const end = Math.min(r, center + (p.x1 - center) * wear);
    const split = wear >= 0.2 / 0.46, open = wear >= 0.34 / 0.46;
    for (let x = Math.ceil(start); x < end; x++) {
      if (SA.TerrainDamage.sample(ter.damage, x)?.exposed) continue;
      // 同一段内按两端深浅插值。支缝沿反方向切进表皮，避免缩小后只剩一条平行灰线。
      const k = Math.floor(x / 15), u = x - k * 15, y = round(ter.at(x));
      const a = 1 + round(9 * grain(k, 31)), b = 1 + round(9 * grain(k + 1, 31));
      const depth = Math.max(1, round(a + (b - a) * u / 15 + grain(x >> 2, 7) - 0.5));
      const wide = open && Math.abs(x - center) < p.reach * 0.6;
      if (split) rect(g, x, y + depth - 1, 1, wide ? 6 : 4, wide ? '#ccc4b8' : '#938b8a');
      rect(g, x, y + depth, 1, wide ? 4 : 2, '#120f19');
      if (split && k % 3 === 0 && u < 10) {
        const tip = round(a + (open ? 15 - a : -a) * u / 9);
        rect(g, x, y + tip, 1, open ? 3 : 2, '#17131f');
      }
      if (wide && depth <= 3) rect(g, x, y, 1, depth + 1, '#17131f');
    }
  }

  // 残存承重处的裂纹由耐久直接决定。木架落在渣丘切面内，桥墩落在下层地面。
  function supports(g, ter, cars, cam, shx = 0) {
    const left = cam.x - shx, right = left + cam.w;
    // 甲板凹下时，擦掉局部亮沿，留下铁茬。只读新标高，不把甲板下的支杆和空气填成岩土。
    if (ter.def.openDeck && ter.damage.grid) for (const p of ter.damage.grid) {
      if (p.x < left - 9) continue;
      if (p.x > right + 4) break;
      if (p.layer !== 'rock' || p.depth < 3) continue;
      const x = round(p.x), chip = grain(x, 19);
      if (chip < 0.29) continue;
      for (let j = -2; j <= 6 * chip; j += 2) {
        const y = round(ter.at(x + j));
        rect(g, x + j, y, 2, j === 0 ? 7 : 4, j < 2 ? iron[1] : iron[3]);
        if (j === 0 && chip > 0.63) rect(g, x + j, y + 4, 2, 3, iron[4]);
      }
    }
    // 取景跟随后坐，和破口贴片一样留八列。木架两脚可能分居镜头两侧，逐脚算上横梁的末列。
    const l = left - 8, r = right + 8;
    for (const p of ter.damage.posts) {
      if (p.fall >= 1 || p.members || p.kind === 'glass' || p.kind === 'rotten') continue;
      if (p.kind === 'timber' && p.hp) for (const x of p.toes) {
        if (x + 22 < l || x - 22 > r) continue;
        const y = ter.ground[round(x)], a = SA.TerrainMachinery.pen(g);
        for (const side of [-1, 1]) {
          a.beam(x + side * 17, y + 30, x + side * 13, y + 4, 9, wood);
          a.beam(x + side * 14, y + 21, x, y + 4, 5, wood);
        }
        a.beam(x - 21, y + 3, x + 21, y + 3, 8, wood);
        for (const dx of [-13, 13]) a.bolt(x + dx, y + 3);
      }
      if (p.hp === p.max && !p.strain && !p.cracks) continue;
      if (p.kind === 'ice') {
        // 一块冰只要有一端入镜，就保留整块的轮足与刃口合力，避免裂心跟着镜头移动。
        if (p.x1 >= l && p.x0 <= r) SA.TerrainFinish.cracks(g, ter, p, cars);
        continue;
      }
      if (p.kind === 'slag') {
        slagCracks(g, ter, p, cars, l, r);
        continue;
      }
      for (const x of p.toes || [p.x]) {
        if (x + 8 < l || x - 3 > r) continue;
        const y = p.kind === 'pier' ? p.y + 12 : ter.at ? ter.at(x) : ter.ground[round(x)];
        // 木纤维、铁材折痕和石材崩边沿用各自的实物色。冷渣尚未露底时只显灰裂，不能提前发热发光。
        const worn = Math.max(1 - p.hp / p.max, Math.min(1, p.strain / 0.46));
        const timber = p.kind === 'timber', metal = p.kind === 'girder';
        const dark = timber ? '#29201b' : metal ? '#19232c' : p.kind === 'slag' ? '#221e25' : '#21171b';
        const light = timber ? '#a58b60' : metal ? '#8d9b99' : p.kind === 'slag' ? '#8b8c91' : '#cca079';
        for (let i = 0; i < 4 + 15 * worn; i++) {
          const dx = (i % 6 < 3 ? i % 6 : 6 - i % 6) * 2 - 3;
          rect(g, x + dx, y + i * 2, timber ? 2 : 4, timber ? 3 : 2, dark);
          rect(g, x + dx + (timber ? 2 : 4), y + i * 2, 1, 2, light);
        }
      }
    }
  }

  function paint(g, ter, sheet, cam, t, shx = 0) {
    if (!sheet) return;
    g.restore();
    // 世界层已经平移。反向移动取景范围，和底图一样为缩绘两侧各留八列，不再挪动破口本身。
    const left = cam.x - shx - 8, right = cam.x + cam.w - shx + 8;
    for (const patch of sheet.pieces) {
      if (patch.x > right || patch.x + patch.c.width < left) continue;
      g.drawImage(patch.c, patch.x, patch.y);
      for (const a of patch.pools) {
        if (a.ice) {
          SA.TerrainFinish.driftIce(SA.TerrainMachinery.pen(g), a, t);
          continue;
        }
        const run = a.r - a.l;
        for (let j = 0; j < run / 39; j++) {
          const x = a.l + Math.floor((j * 33 + t * 7) % run);
          rect(g, x, a.y + 1 + j % 4, Math.min(8, a.r - x), 1, '#649993');
        }
      }
    }
  }

  // 没有挖开地面的近爆只熏黑表皮。逐列避开新坑和涨潮淹没的沙床，顶沿仍标出实车落点。
  function burn(g, ter, sc, at, l, r) {
    const seed = round(sc.seed * 17);
    for (let x = l; x <= r; x++) {
      const k = 1 - Math.abs(x - sc.x) / sc.r, c = grain(x >> 2, seed);
      if (k < 0.48 * c) continue;
      const y = at(x);
      if (ter.works?.water.depth(x, y) > 0) continue;
      const p = ter.damage?.grid && SA.TerrainDamage.sample(ter.damage, x);
      if (p?.depth || p?.rubble) continue;
      const material = ter.materialAt?.(x) || ter.id;
      const cold = material === 'ice' || material === 'snow';
      const h = 1 + round(k * (1 + 4 * c));
      rect(g, x, y + 1, 1, h, cold ? '#7199a9' : c < 0.42 ? '#614438' : '#382e2b');
      if (!cold && k > 0.56 && c > 0.54) rect(g, x, y + 1, 1, 2, '#261f20');
      if (!cold && sc.smoke > 0.2 && k > 0.5 && grain(x >> 1, seed + 7) > 0.88)
        rect(g, x, y + 1, 1, 1, sc.smoke > 0.9 ? '#f1a04d' : '#ae592e');
    }
  }

  // 余烬熄灭后只复用这一小块干地。遇到新破口按修订号重绘，潮带与活动台面始终读本帧高度。
  const soot = new WeakMap();
  function scorch(g, ter, sc, at) {
    const col = ter.damage && SA.TerrainDamage.sample(ter.damage, sc.x);
    if (col?.depth || col?.rubble) return;
    const l = Math.ceil(sc.x - sc.r), r = Math.floor(sc.x + sc.r);
    if (sc.smoke > 0.2 || ter.def?.openDeck || ter.works?.water.pools.some(p => p.x0 <= r && p.x1 >= l)) {
      g.save();
      burn(g, ter, sc, at, l, r);
      g.restore();
      return;
    }
    let patch = soot.get(sc);
    const revision = ter.damage?.revision;
    if (!patch || patch.revision !== revision) {
      let top = Infinity, bottom = -Infinity;
      for (let x = l; x <= r; x++) {
        const y = round(at(x));
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      const c = document.createElement('canvas');
      c.width = r - l + 1; c.height = bottom - top + 7;
      const brush = c.getContext('2d');
      brush.translate(-l, -top);
      burn(brush, ter, sc, at, l, r);
      patch = { c, top, revision };
      soot.set(sc, patch);
    }
    g.drawImage(patch.c, l, patch.top);
  }

  return { begin, paint, jets: SA.TerrainFinish.jets, supports, waterline, scorch };
})();
