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
  const fill = (g, points, color) => {
    g.fillStyle = color;
    g.beginPath();
    for (const [x, y] of points) g.lineTo(round(x), round(y));
    g.closePath(); g.fill();
  };
  const soil = ['#1e1819', '#382424', '#59382a', '#895336', '#c28a53'];
  const stone = ['#17171f', '#302c33', '#57505a', '#8c8582', '#d0c4af'];
  const chalk = ['#262331', '#4c4751', '#988e88', '#d3c6b0', '#fff4db'];
  const frost = ['#102031', '#1e394d', '#3e7088', '#8fbed0', '#e4ffff'];
  const brick = ['#281923', '#47242a', '#784037', '#ab5a44', '#e69a6a'];
  const wood = ['#211919', '#392321', '#784029', '#a75f31', '#dc9c56'];
  const iron = ['#11151d', '#282632', '#424450', '#666d72', '#b7ae99'];
  function colors(t, p) {
    if (p.skin === 'ice' || p.skin === 'snow') return frost;
    if (p.rubble === 'pier' || p.rubble === 'arch' || p.rubble === 'abutment') return brick;
    if (p.rubble === 'girder') return iron;
    if (p.rubble === 'timber') return wood;
    if (p.bed === 'marble' || p.bed === 'chalk' || t.id === 'quarry' || p.rubble === 'chalk') return chalk;
    return p.skin === 'stone' || p.layer === 'rock' || p.layer === 'slag' ? stone : soil;
  }

  // 分段赛道的可见路宽为二十四像素，广场为三十二像素。破口从两端沿坑壁内收，
  // 保留后排完好的铺面，避免在很浅的崩口两侧出现垂直截断的整排石板。
  function bank(g, t, p, x, y, depth, edge) {
    const c = colors(t, p), n = grain(x >> 2, 25), ash = p.char && depth < 4;
    const exposed = p.exposed && p.layer === 'deep';
    const width = p.bed === 'marble' ? 31 : 23;
    const cut = p.rubble ? 1 : Math.min(1, (edge + 2 + 5 * n) / 27, ash ? 1 : Math.sqrt(depth / 6));
    const back = y - round(width * cut) + round(Math.min(4, edge * 0.2) * (n - 0.4));
    const shade = ash ? soil : c;
    rect(g, x, back, 2, y - back + 1, shade[1]);
    for (let j = 1; j < y - back; j += 3) {
      const v = grain((x + j) >> 3, (y - j) >> 2);
      const k = ash ? (v < 0.4 ? 0 : 1) : j > 14 ? (v > 0.85 ? 2 : 1) : v > 0.66 ? 1 : 0;
      rect(g, x, y - j, 2, 3, shade[k]);
    }
    rect(g, x, back, 2, 2, shade[n > 0.84 && !ash ? 3 : 2]);
    if (exposed) {
      rect(g, x, back + 3, 2, 13, '#112a40');
      rect(g, x, back + 4, 2, 2, n > 0.7 ? '#759cb1' : '#32637b');
    }
    if (edge < 21 || p.rubble || n > 0.75) {
      const w = 3 + Math.floor(6 * n), h = 2 + Math.floor(4 * grain(x, 42));
      rect(g, x, back - 1, w, h + 2, shade[0]);
      rect(g, x, back - 1, w - 1, h, shade[n > 0.42 ? 2 : 1]);
      rect(g, x, back - 1, w - 2, 1, shade[ash ? 2 : n > 0.67 ? 4 : 3]);
    }
    return cut < 1 ? back : null;
  }

  // 各段上缘服从实时轮廓。碎砖和层理向坑底倾斜，亮面只出现在断口，不在坑心铺满白点。
  function face(g, t, p, x, y, old, depth) {
    const c = colors(t, p), n = grain(x >> 1, y >> 2), rock = depth >= p.limit - 0.4;
    const side = p.rubble || t.points ? 0 : Math.max(0, y - old);
    const rim = p.rubble ? 3 : Math.min(5, 1 + side * 0.2);
    if (side > 0) {
      rect(g, x, old - 1, 2, side + 2, c[1]);
      for (let dy = 2; dy < side; dy += 3) {
        const u = grain((x + dy) >> 3, (y - dy) >> 2);
        rect(g, x, y - dy, 2, 3, c[dy < side * 0.6 ? (u > 0.72 ? 1 : 0) : u > 0.85 ? 2 : 1]);
      }
    }
    // 地表下沿压住原地块的接缝。暗色花岗岩和铸铁地基只保留细小反光。
    const bottom = Math.max(10, old - y + 6);
    rect(g, x, y, 2, bottom, c[1]);
    for (let j = 3; j < bottom; j += 3) {
      const v = grain((x + j) >> 3, (j + y) >> 2);
      rect(g, x, y + j, 2, 3, c[v < 0.25 ? 0 : v < 0.86 ? 1 : 2]);
    }
    rect(g, x, y - rim, 2, rim + 3, rock ? '#1a1d25' : c[0]);
    rect(g, x, y - 1, 2, 1, rock ? (n > 0.8 ? '#78747a' : '#3c4049') : c[n > 0.8 ? 3 : 1]);
    if (p.rubble || n > 0.66 && !rock) {
      const w = 2 + Math.floor(6 * n), h = 2 + Math.floor(3 * grain(x, 9));
      rect(g, x - 1, y - h, w + 1, h + 2, c[0]);
      rect(g, x, y - h, w - 1, h, c[n > 0.72 ? 2 : 1]);
      rect(g, x, y - h, w - 2, 1, c[n > 0.84 ? 4 : 3]);
    }
    if (p.char && depth < 4) {
      const h = 2 + Math.floor(8 * n);
      rect(g, x, y - h, 2, h + 5, n > 0.45 ? '#2b2221' : '#171820');
      if (n > 0.76) rect(g, x, y - h, 2, 1, '#c35228');
    }
    if (p.exposed && p.layer === 'slag') {
      const a = grain((x + y) >> 3, 29);
      rect(g, x, y - 4, 2, 11, '#46151a');
      rect(g, x, y - 3, 2, 7, a > 0.6 ? '#812117' : '#aa3019');
      rect(g, x, y - 2, 2, 1 + n * 3, n > 0.76 ? '#ffe181' : '#f36b1c');
      if (n > 0.6) rect(g, x, y + 2, 2, 2, '#38171c');
    }
  }

  // 剥开的铜管贴着断面走，铆箍间距固定于世界坐标。断管在喷发结束后仍保留焦口。
  function pipe(g, p, x, y, vents) {
    const gas = p.layer === 'gas', u = (x % 34 + 34) % 34;
    const c = gas ? ['#28181e', '#592825', '#994529', '#da7938', '#ffce75']
      : ['#15212a', '#234247', '#3b6660', '#74a397', '#bcdbbd'];
    const broken = vents.some(v => Math.abs(x - v.x) < 6);
    if (broken) {
      rect(g, x, y - 7, 2, 10, '#110f16');
      if (u % 3) rect(g, x, y - 5, 2, 1, gas ? '#ff7926' : '#abbac0');
      return;
    }
    const band = u < 6, top = y - (band ? 10 : 8);
    rect(g, x, top - 1, 2, band ? 14 : 11, c[0]);
    rect(g, x, top, 2, band ? 11 : 8, band ? '#96522f' : c[1]);
    rect(g, x, top + 1, 2, 5, band ? '#cb8746' : c[2]);
    rect(g, x, top + 1, 2, 2, band ? '#ffe291' : c[4]);
    rect(g, x, top + 4, 2, 1, band ? '#f5b15b' : c[3]);
    if (u === 2) rect(g, x, top + 7, 2, 2, '#44241c');
  }

  // 水面取相连低洼区的水平标高。斜坡上的上沿先出水，水纹不会顺坡爬上路面。
  function pool(g, row, ice, pools) {
    const l = row[0].x, r = row.at(-1).x + 2;
    const y = Math.max(...row.map(a => a.y)) - (ice ? 11 : 6);
    let x0 = Infinity, x1 = -Infinity;
    for (const a of row) {
      const h = a.y - y;
      if (h < 0) continue;
      x0 = Math.min(x0, a.x); x1 = Math.max(x1, a.x + 2);
      rect(g, a.x, y, 2, h + 5, ice ? '#0b1b30' : '#26312e');
      rect(g, a.x, y + 1, 2, h * 0.55 + 1, ice ? '#14405d' : '#425550');
      const u = grain(a.x >> 3, y);
      rect(g, a.x, y, 2, 1, ice ? (u > 0.6 ? '#b8eeff' : '#5594af') : (u > 0.6 ? '#a2ad82' : '#718478'));
      if (ice && (a.x < l + 8 || a.x > r - 10)) {
        rect(g, a.x, y - 2, 2, h, '#638fa5');
        rect(g, a.x, y - 3, 2, 2, '#d3f6f5');
      }
    }
    if (x1 > x0) pools.push({ l: x0, r: x1, y, ice });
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
      const back = ter.points ? bank(g, ter, p, x, y, depth, Math.min(x - l, r - x)) : null;
      face(g, ter, p, x, y, old, depth);
      if (p.exposed && (p.layer === 'gas' || p.layer === 'steam')) pipe(g, p, x, y, vents);
      // 河道水线由场景按实时河床统一绘制。已经没入河水的地面不再盖第二层地下水。
      rows.push({ x, y, p, back, flooded: ter.works?.water.depth(x, y) > 0 });
    }
    // 废墟中的斜梁、木楔和零星砖块随坡摆放。不生成独立刚体，也不遮住实际车轮。
    for (let j = 3; j + 4 < rows.length; j += 7) {
      const a = rows[j], b = rows[j + 4], k = a.p.rubble;
      if (!k || !b.p.rubble) continue;
      const palette = k === 'timber' ? wood : k === 'girder' || k === 'pier' ? iron : colors(ter, a.p);
      const rise = grain(a.x, 4) * 8;
      g.save(); g.translate(a.x, a.y - 1);
      g.rotate(Math.atan2(b.y - a.y - rise, 12));
      const w = 9 + Math.floor(grain(a.x, 7) * 12);
      rect(g, -2, -1, w + 1, 7, palette[0]);
      rect(g, 0, 0, w - 2, 4, palette[2]);
      rect(g, 0, 0, w - 2, 1, palette[4]);
      if (k === 'girder' || k === 'pier') rect(g, w - 6, 2, 2, 2, '#c49253');
      g.restore();
    }
    for (let j = 0; j < rows.length; j++) {
      const a = rows[j], kind = a.p.layer;
      if (a.flooded || !a.p.exposed || (kind !== 'water' && kind !== 'deep')) continue;
      const start = j;
      while (rows[j + 1]?.p.exposed && !rows[j + 1].flooded && rows[j + 1].p.layer === kind && rows[j + 1].x - rows[j].x <= 2) j++;
      pool(g, rows.slice(start, j + 1), kind === 'deep', pools);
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
  function supports(g, ter) {
    for (const p of ter.damage.posts) {
      if (p.fall >= 1 || p.members) continue;
      if (p.kind === 'timber') for (const x of p.toes) {
        const y = ter.ground[round(x)];
        for (const side of [-1, 1]) {
          g.save(); g.translate(x, y + 14); g.rotate(side * 0.74);
          rect(g, -3, -13, 7, 32, wood[0]); rect(g, -2, -12, 4, 30, wood[2]);
          rect(g, -2, -12, 1, 30, wood[4]); g.restore();
        }
        rect(g, x - 17, y + 1, 34, 6, wood[0]); rect(g, x - 16, y + 2, 32, 3, wood[3]);
        for (const dx of [-13, 10]) rect(g, x + dx, y + 3, 2, 2, '#d3b57c');
      }
      if (p.hp === p.max && !p.strain) continue;
      if (p.kind === 'ice') {
        // 超载时裂缝从着力处向两侧扩展，不给厚冰或未承重的薄冰加额外标记。
        const len = Math.min(p.reach, p.strain * 150);
        for (const dir of [-1, 1]) for (let j = 0; j < len; j += 2) {
          const x = p.x + dir * j, y = ter.at(x) - 6 - 5 * Math.sin(j / 5) - grain(x, 71) * 3;
          rect(g, x, y, 2, 3, frost[0]); rect(g, x, y - 1, 2, 1, frost[4]);
        }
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
        const run = a.r - a.l;
        for (let j = 0; j < run / 15; j++) {
          const x = a.l + (j * 23 + t * 8) % run;
          rect(g, x, a.y + 1 + j % 4, Math.min(8, a.r - x), 1, a.ice ? '#93cbe1' : '#9daca0');
        }
      }
    }
  }

  // 井口、残压高度和熄灭时刻来自同一管段。关闭特效时保留静态轮廓，能直接识别仍在喷发的危险。
  function jets(g, ter, t, front) {
    for (const v of ter.damage.vents) {
      if (!v.life) continue;
      const x = v.x, bottom = (ter.at ? ter.at(x) : ter.ground[round(x)]) - 4;
      const gas = v.kind === 'gas', h = v.height, phase = Math.floor(t * 16);
      g.save();
      g.globalAlpha = front ? 0.33 : 0.94;
      const palette = gas ? ['#852510', '#da3813', '#fb7d1e', '#ffca41', '#fff5b0']
        : ['#67787c', '#96a5a4', '#bdd0c9', '#deeee2', '#f8fff9'];
      for (let i = 0; i < 4; i++) {
        const k = (4 - i) / 4;
        const points = [[x - 5 * k, bottom + 1]];
        for (const sign of [-1, 1]) {
          for (let j = 0; j < 12; j++) {
            const u = (sign < 0 ? j : 11 - j) / 11;
            const n = grain(phase + sign * 4 + i, j + round(x));
            const w = gas ? (5 + Math.sin(u * 3) * 12) * (1 - u * 0.65) : 5 + u * u * 11;
            const px = x + sign * k * w * (0.6 + n * 0.75) + u * (gas ? Math.sin(phase / 2 + j) * 5 : 6);
            points.push([px, bottom - h * u * (0.68 + 0.32 * k) * (0.87 + n * 0.13)]);
          }
        }
        fill(g, points, palette[i + 1]);
      }
      // 管口收束，蒸汽越向上越膨松。煤气火舌由外焰向上分叉，根部保留炽亮的内焰。
      if (!front) for (let i = 0; i < 13; i++) {
        const u = (grain(i, round(x) + 7) + t * (gas ? 1.45 : 1.9)) % 1;
        const side = i % 2 ? -1 : 1, k = grain(i, 37);
        const cx = x + side * (gas ? 6 + 7 * k : 3 + u * u * 23 * k) + u * (gas ? 0 : 6);
        const cy = bottom - u * h;
        if (gas) {
          g.globalAlpha = (1 - u) * 0.86;
          fill(g, [[cx - 6, cy + 3], [cx + side * 8, cy - 15], [cx + side * 3, cy - 14],
            [cx - side * 4, cy - 33], [cx + 6, cy + 3]], palette[1 + i % 3]);
        } else {
          const w = 3 + u * (10 + 12 * k);
          g.globalAlpha = 0.65 * (1 - u ** 4);
          for (let j = -3; j <= 3; j++) {
            const dx = w * Math.sqrt(1 - j * j / 12);
            rect(g, cx - dx, cy + j * w / 4, dx * 2, w / 4 + 1, palette[j < -1 ? 4 : j < 1 ? 3 : 2]);
          }
        }
      }
      if (!front) for (let i = 0; i < 18; i++) {
        const u = (grain(i, round(x)) + t * (gas ? 1.6 : 2.2)) % 1, r = gas ? 2 : 4 + u * 7;
        const dx = (grain(i, 43) - 0.5) * (15 + 48 * u);
        g.globalAlpha = (1 - u) * (gas ? 1 : 0.62);
        rect(g, x + dx, bottom - h * u, r, r + 2, palette[2 + i % 3]);
      }
      g.restore();
    }
  }

  return { begin, paint, jets, supports, waterline };
})();
