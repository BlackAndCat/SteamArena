// 奇观场地的远中景与战斗层。远处建筑在本局入场时绘制，路面、破窗和运动件只读世界坐标。
window.SA = window.SA || {};
SA.TerrainHalls = (() => {
  const { pen, brass, steel, rust, plume } = SA.TerrainMachinery;
  const G = SA.K.CELL * 2, sin = Math.sin, cos = Math.cos, round = Math.round, tau = 2 * Math.PI;
  const iron = ['#101c22', '#172d30', '#24504a', '#407065', '#86a080', '#ecce8d'];
  const glass = ['#b8cfbc', '#c8dbbf', '#9db9ad', '#ecd8a0', '#e5b37d', '#84a6a2', '#be8b6e'];

  // 肋拱用短直线首尾相接。缀花和边沿分别用不同的半径，不能把正圆压扁整幅贴图。
  function arc(a, x, y, w, h, thick, col) {
    let l = x - w, t = y;
    for (let j = 1; j <= 52; j++) {
      const f = j * Math.PI / 52, u = x - w * cos(f), v = y - h * sin(f);
      a.rod(l, t, u, v, thick, col); l = u; t = v;
    }
  }
  // 树蕨从冠心抽叶。挥向两侧的外叶弯下去，心叶伸直，羽片并成几簇，缩远后仍有清楚的缺口。
  function fern(a, x, y, size, tint, seed) {
    for (let i = -3; i <= 3; i++) {
      const k = sin(seed + 17 * i), tilt = i / 3, z = Math.abs(tilt);
      const w = size * (tilt + k * .16), h = size * (.94 - .63 * z + .11 * k), bend = size * (.21 + .98 * z);
      const c = tint[(i + 3) % 3];
      let X = x, Y = y;
      for (let j = 1; j <= 10; j++) {
        const u = j / 10, l = x + w * u, v = y - u * (h + bend * (1 - u));
        a.rod(X, Y, l, v, j < 9 ? 4 : 2, c);
        if (j > 2) {
          // 叶根叠合，叶尖渐细，留出叶轴。下垂的羽片随整片蕨叶朝叶尖偏斜。
          const r = size * .131 * sin((j - 2) * Math.PI / 9);
          for (const d of [-1, 1]) {
            const dx = r * d * (1 - .74 * z) + l - X;
            const dy = r * d * tilt + (v - Y) * .54 + size * .053;
            a.rod(X, Y, X + dx, Y + dy, j < 8 ? 7 : 4, c);
          }
        }
        if (j < 8) a.rod(X, Y, l, v, 2, tint[3]);
        X = l; Y = v;
      }
    }
  }
  function crystal(s) {
    const { width, near: n, back: b, rnd, mix } = s, a = pen(n.g), far = pen(b.g);
    const mid = width / 2, rib = '#6d8b7e', shade = '#54736b', edge = '#9da985';
    // 横厅玫瑰窗在车道后方。尽量不用纯黑或纯白，给前面能被打碎的玻璃留出亮边。
    function rose(x, y, radius) {
      for (const [f, c] of [[1, shade], [.96, '#d7b575'], [.94, rib], [.89, '#a2beb2']])
        n.oval(x, y, radius * f, radius * f, c);
      for (let i = 0; i < 12; i++) {
        const f = i * tau / 12, dx = cos(f), dy = sin(f);
        for (let j = 0; j < 52; j++) {
          const d = radius * (0.18 + j * 0.0133), w = 0.123 * radius * sin(Math.PI * j / 52);
          a.rod(x + d * dx - w * dy, y + d * dy + w * dx, x + d * dx + w * dy, y + d * dy - w * dx,
            2, glass[[4, 3, 1, 5, 1, 3][i % 6]]);
        }
        const l = x + dx * radius * 0.8, t = y + dy * radius * 0.8;
        n.oval(l, t, radius / 16, radius / 16, rib);
        n.oval(l, t, radius / 23, radius / 23, i % 3 ? '#ecc893' : '#d09269');
        const u = f + Math.PI / 12;
        a.rod(x, y, x + cos(u) * radius * 0.91, y + sin(u) * radius * 0.91, 3, rib);
      }
      for (const [f, c] of [[0.3, shade], [0.26, '#af8959'], [0.21, '#ffe8ad']])
        n.oval(x, y, radius * f, radius * f, c);
    }
    function draw() {
      for (let y = 0; y < 570; y += 5) s.skyBand.box(0, y, 1, 5, mix('#aec8bd', '#ffedbf', Math.min(1, y / 337)));
      b.box(0, 0, width, 570, '#d8d9b5');
      for (let x = 0; x < width; x += 56) for (let y = 0; y < 510; y += 84) {
        b.box(x, y, 55, 83, ['#bfceb2','#c6d4b5','#b7cdb8','#ded4a9'][rnd(4)]);
        b.line(x + 1, y + 54, x + 32, y + 4, '#f6efd054');
      }
      for (let x = 0; x <= width; x += 224) {
        arc(far, x, 384, 112, 237, 10, '#769085'); arc(far, x, 384, 102, 226, 2, '#617e77');
        b.box(x + 106, 380, 12, 164, '#66827b');
      }
      const leaves = ['#9fb096', '#aab798', '#99ac94', '#a5b397'];
      for (let x = 1; x < width; x += 138) {
        const size = 88 + rnd(65);
        fern(far, x, 549, size, leaves, x);
        if (x < size * 1.2) fern(far, x + width, 549, size, leaves, x);
        if (x + size * 1.2 >= width) fern(far, x - width, 549, size, leaves, x);
      }
      for (let x = 0; x <= width; x += 448) {
        const peak = x === mid ? 392 : 314, foot = 417;
        for (const [r, col, w] of [[0, shade, 24], [0, rib, 16], [6, edge, 3], [-34, shade, 8], [-36, edge, 2]])
          arc(a, x, foot, 221 + r, peak + r, w, col);
        // 只在拱顶和榀架转折处留铜花，长弧本身保持连续。
        for (const i of [1, 3, 6, 9, 11]) {
          const f = i * Math.PI / 12, u = x - 204 * cos(f), v = foot - (peak - 17) * sin(f);
          n.oval(u, v, 12, 12, shade); n.oval(u, v, 7, 7, '#d4b880');
        }
        // 北端横厅独留一扇玫瑰窗。侧廊用三联长窗和压花铅条衬出深进的玻璃温室。
        if (x === mid) rose(x, foot - peak * 0.49, 126);
        else for (let j = -1; j <= 1; j++) {
          const u = x + 91 * j, v = 215 + Math.abs(j) * 48;
          n.box(u - 41, v, 82, foot - v, '#99b6a8');
          n.oval(u, v, 41, 56, '#abc3ae');
          arc(a, u, v, 41, 56, 7, rib);
          for (const d of [-41, 0, 41]) n.box(u + d - 2, v, 5, foot - v, rib);
          for (let y = v; y < foot - 42; y += 42) {
            for (const d of [-1, 1]) {
              a.rod(u, y, u + d * 40, y + 42, 2, '#709385');
              a.rod(u, y + 42, u + d * 40, y, 2, '#709385');
            }
            n.oval(u, y, 5, 7, '#d7b77f');
          }
          n.oval(u, v - 19, 14, 18, rib); n.oval(u, v - 19, 10, 14, '#dec38b');
        }
        // 窗台用一对短撑接回廊，内拱脚也落在栏杆背后的梁上。
        for (const d of [-1, 1]) {
          const u = x + d * 185;
          n.box(u - 4, foot - 3, 8, 26, rib);
          n.box(u - 7, foot - 4, 14, 5, shade);
          if (x !== mid) n.box(x + d * 91 - 3, foot, 6, 24, rib);
        }
        if (x !== mid) n.box(x - 135, foot - 3, 270, 6, rib);
        const l = x + 224;
        for (let y = 40; y < 685; y += 35) {
          a.rod(l - 14, y, l + 14, y + 35, 4, rib);
          a.rod(l + 14, y, l - 14, y + 35, 4, rib);
        }
        for (const d of [-17, 17]) {
          n.box(l + d - 7, 0, 14, 701, shade); n.box(l + d - 5, 0, 4, 701, edge);
        }
        for (const y of [113, 404, 554]) {
          n.taper(l - 39, l + 39, y, l - 21, l + 21, y + 31, rib);
          n.box(l - 42, y - 7, 85, 13, shade); n.box(l - 42, y - 6, 85, 2, '#dbb56d');
          for (let i = -30; i <= 30; i += 15) n.oval(l + i, y, 3, 3, '#ab915e');
        }
      }
      n.box(0, 0, width, 483, '#b6c4a942');
      n.box(0, 483, width, 337, '#466259');
      for (let x = 0; x < width; x += 56) {
        n.box(x, 444, 4, 40, shade); a.rod(x, 446, x + 56, 481, 2, rib);
        a.rod(x + 56, 446, x, 481, 2, rib);
      }
      n.box(0, 439, width, 6, rib); n.box(0, 480, width, 7, shade);
      // 桥面背后留一段通透的廊墙。树冠错开高低，让整株蕨叶从暖管后面探出来。
      for (let x = 0; x < width; x += 88 + rnd(116)) {
        const y = 628 + rnd(35), h = rnd(64), size = 100 + rnd(47);
        if (x % 448 > 233) continue;
        const u = x + 175;
        a.rod(u, y - h, u - 6, 744, 11, '#404e3f');
        a.rod(u - 3, y - h, u - 9, 739, 3, '#6a7957');
        fern(a, u, y - h, size, ['#537560', '#72885e', '#618565', '#93a261'], x);
      }
      for (const y of [634, 678]) {
        n.box(0, y, width, 31, '#30252a'); n.box(0, y + 2, width, 18, '#974f31');
        n.box(0, y + 5, width, 5, '#d99249');
        for (let x = 0; x <= width; x += 112) a.plate(x - 7, y - 6, 18, 42, brass);
      }
      // 低叶丛遮住暖管的下半段。跨接缝时共用同一株的叶形，左右两幅仍连续。
      n.box(0, 631, width, 189, '#263f377a');
      for (let x = 0; x < width; x += 127) {
        const size = 163 + rnd(85);
        if (x % 448 < 119) continue;
        const u = x - 107, y = 826 + round(18 * sin(x));
        const tint = ['#25483c', '#3a5941', '#213d37', '#426547'];
        fern(a, u, y, size, tint, x);
        if (u < size * 1.2) fern(a, u + width, y, size, tint, x);
        if (u + size * 1.2 >= width) fern(a, u - width, y, size, tint, x);
      }
      // 斜光跨过接缝仍从同一扇窗进入，在低处逐渐没入植被。照亮的叶片保留实色轮廓。
      for (let x = 70; x < width; x += 113 + rnd(184)) {
        const c = rnd(3) ? '#fff9bd1c' : '#ffc78f21';
        for (let u = x + 54 < width ? x : x - width; u < width + 497; u += width) {
          n.taper(u, u + 54, 0, u - 450, u - 330, 819, c);
          n.taper(u - 23, u - 16, 0, u - 496, u - 474, 819, c);
        }
      }
      for (let j = 0; j < 9; j++) n.box(0, 553 + j * 23, width, 267 - j * 23, '#1c3b3610');
    }
    function animate(g, t, left = 0, right = width) {
      const p = pen(g);
      for (let x = 113; x < width; x += 448) {
        if (x >= left - 44 && x <= right + 73) plume(p, x, 627, t * 0.32 + x, 99, 22, -29, '#99ad8b', 10);
      }
      for (let i = 0; i < 119; i++) {
        const x = 9 + i * 79 % (width - 20) + 8 * sin(i + t), y = 111 + (i * 233 + t * 9) % 494;
        if (x >= left - 2 && x <= right + 1) p.box(x, y, i % 2 + 1, 2, '#fff9d6ab');
      }
    }
    return { draw, animate, overcast: true };
  }

  // 顶窗按窗格存图。破片和承重裂纹仍随战斗步更新，地板重建不影响高处的窗格。
  const panes = new WeakMap(), galleries = new WeakMap();
  // 温室和配重桥共用整数原点的局部画布，固定构件只烘一次，转动和位移留到合成时。
  function hallSheet(x, y, w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const a = pen(c.getContext('2d'));
    a.g.translate(-x, -y);
    return { c, x, y, a };
  }
  function skylight(g, p) {
    let tile = panes.get(p);
    if (!tile) {
      tile = hallSheet(Math.floor(p.x) - 8, Math.floor(Math.min(p.y, p.y + p.dy)) - 32,
        Math.ceil(p.dx) + 16, Math.ceil(Math.abs(p.dy)) + 40);
      panes.set(p, tile);
    }
    const state = !p.hp ? 0 : p.hp < 26 ? 1 : 2;
    if (tile.state !== state) {
      tile.state = state;
      const { a, c, x, y } = tile, { box, rod, bolt } = a;
      a.g.clearRect(x, y, c.width, c.height);
      for (let i = 0; i < p.dx; i++) {
        const x = p.x + i, y = p.y + p.dy * i / p.dx, j = Math.floor(i / 19);
        if (!p.hp) {
          if (Math.min(i, p.dx - i) < 18 * Math.abs(sin(i * 0.56))) box(x, y - 9, 1, 12, '#d9fce4');
          continue;
        }
        box(x, y - 25, 1, 24, glass[(j + 2) % 7]);
        box(x, y - 9, 1, 9, i % 19 < 2 ? iron[0] : '#6ba897');
        box(x, y - 8, 1, 2, '#f5fadb'); box(x, y - 1, 1, 1, iron[0]);
        if (i % 19 < 2) box(x, y - 26, 1, 23, iron[2]);
      }
      if (p.hp) {
        rod(p.x, p.y - 26, p.x + p.dx, p.y + p.dy - 26, 5, iron[1]);
        if (state === 1) for (let j = 0; j < 5; j++) {
          const u = p.x + p.dx / 2, v = p.y + p.dy / 2 - 11;
          rod(u, v, u + 24 * cos(j * 5), v + 12 * sin(j * 5), 1, iron[1]);
        }
      }
      a.plate(p.x - 6, p.y - 31, 12, 35, iron); bolt(p.x, p.y - 6);
    }
    g.drawImage(tile.c, tile.x, tile.y);
  }

  // 立柱向下延伸到镜头外，退远时仍能看到与柱头相连的柱身。
  function column(box, u, y, h) {
    box(u - 7, y, 15, h, iron[0]);
    box(u - 5, y, 10, h, iron[2]);
    box(u - 4, y, 2, h, iron[3]);
    box(u + 2, y, 2, h, iron[1]);
  }
  // 横厅接料格栅落在两根铸铁立柱上，拱肋从格栅下缘转入柱头。支座固定在完整铁梁，板心可以独自落下。
  function glassBay(a, x, y, width) {
    const { box, beam, plate, bolt } = a, mid = x + width / 2, span = width / 2 + 11;
    arc(a, mid, y + 102, span, 32, 10, iron[0]);
    arc(a, mid, y + 102, span, 32, 6, iron[2]);
    arc(a, mid, y + 102, span - 2, 28, 2, iron[3]);
    box(x - 10, y + 61, width + 20, 7, iron[0]);
    box(x - 10, y + 61, width + 20, 1, iron[4]);
    for (let i = 3; i < width; i += 9) box(x + i, y + 63, 5, 2, iron[3]);
    for (const d of [-1, 1]) {
      const edge = mid + d * width / 2, u = edge + d * 11;
      column(box, u, y + 18, 92);
      beam(u, y + 61, edge + 23 * d, y + 27, 5, iron);
      plate(u - 11, y + 58, 22, 12, iron);
      plate(u - 10, y + 96, 20, 9, iron);
      bolt(u, y + 64);
    }
  }
  // 梁下格栅落在固定支座上，板面按本帧的实际地高逐列着色。
  function glassStrip(deck, ter, l, r) {
    const { a, heights, x: start } = deck;
    const { box, rod, bolt } = a, { at } = ter;
    for (const gap of ter.gaps) {
      if (gap.right < l - 26 || gap.left > r + 26) continue;
      glassBay(a, gap.left, round(at(gap.left - 3)), gap.right - gap.left);
    }
    for (let x = l; x < r; x++) {
      const mark = heights[x - start], y = mark >> 1, i = ((x - ter.x0) % 96 + 96) % 96;
      const gap = ter.gaps.find(b => x < b.right);
      if (gap && x >= gap.left) {
        // 最低位单记是否已断，破开首帧即使轮廓还没移动也要露出碎边。
        if (mark & 1) {
          const u = x - gap.left, k = u % 15, flip = Math.floor(u / 15) % 2;
          const tip = flip ? k : 14 - k;
          box(x, y, 1, 11, '#10232b');
          box(x, y, 1, 2, k < 11 ? '#ecfff4' : '#56888f');
          if (tip < 11) box(x, y + 2, 1, 10 - tip * 0.84, tip < 3 ? '#b2f1e6' : '#478e99');
          if (k < 4) box(x, y + 8, 1, k + 2, '#78b3b2');
          continue;
        }
        // 完好板的斜光止于板厚，不向背景和履带一侧延伸。
        box(x, y, 1, 20, '#447574'); box(x, y, 1, 3, '#f9ffda'); box(x, y + 18, 1, 2, '#162b35');
        box(x, y + 3, 1, 11, '#8fcdbd');
        if (i % 31 < 7) rod(x, y + 3, x - 7, y + 13, 1, '#d4f5d7aa');
        continue;
      }
      // 平铁条上铆钉之间的连续同高列合画，遇到玻璃、折点或下一条板缝便收笔。
      const end = Math.min(r, gap?.left ?? r, x + 24 - i % 24);
      let w = 1;
      if (i % 24 > 4) while (x + w < end && heights[x + w - start] === mark) w++;
      box(x, y, w, 31, iron[0]);
      box(x, y, w, 3, i % 24 ? '#e9c788' : iron[0]); box(x, y + 6, w, 19, iron[2]);
      box(x, y + 26, w, 2, iron[4]);
      if (i % 24 === 4) bolt(x, y + 15);
      x += w - 1;
    }
  }

  // 两段侧廊和横厅入口各用一对铸铁肋。沿原坡线取拱脚，低谷的短平台也有落柱。
  // 坡上只可能压低路面，柱头藏进钢条下缘，始终让出履带和弹道的实际接触面。
  function hallFrame(ter) {
    const { profile } = ter.def, { gaps } = ter;
    const left = ter.x0 + profile[1][0] * G, right = ter.x0 + profile[8][0] * G;
    const y0 = ter.at(ter.bounds.left), top = Math.floor(y0), feet = [];
    const frame = hallSheet(left - 96, top, right - left + 192, 7 * G);
    const { box, beam, plate, rod, bolt } = frame.a;
    // 折点序号、相邻玻璃跨、坡的朝向取自横厅图纸。破口会给实时折线插点，不能按破后的点序找原梁。
    for (const [i, j, d] of [[1, 0, 1], [4, 2, -1], [5, 3, 1], [8, 5, -1]]) {
      const x = ter.x0 + profile[i][0] * G, y = round(y0 + (profile[0][1] - profile[i][1]) * G);
      const gap = gaps[j], X = d > 0 ? gap.left - 11 : gap.right + 11, Y = round(ter.at(gap.left - 3));
      feet.push({ x, y });
      column(box, x, y + 18, 150);
      if (i === 1 || i === 8) beam(x, y + 87, x - 79 * d, y + 22, 9, iron);
      const run = X - x, fall = Y - y, slope = fall / ((profile[i + d][0] - profile[i][0]) * G);
      const curve = v => y + fall * v + 137 - 350 * v * (1 - v);
      for (const f of [.14, .3, .5, .7, .86]) {
        const u = x + run * f;
        beam(u, y + slope * (u - x) + 23, u, curve(f), f === .5 ? 10 : 6, iron);
      }
      for (const [w, dy, c] of [[15, 0, iron[0]], [9, 0, iron[2]], [2, -3, iron[3]], [2, 2, iron[1]]]) {
        for (let n = 1; n <= 24; n++) {
          const a = (n - 1) / 24, b = n / 24;
          rod(x + run * a, curve(a) + dy, x + run * b, curve(b) + dy, w, c);
        }
      }
      for (const f of [.14, .5, .86]) bolt(x + run * f, curve(f));
      for (const [u, v] of [[x, y], [X, Y]]) plate(u - 12, v + 127, 24, 14, iron);
      plate(x - 14, y + 28, 28, 11, iron);
      plate(x - 10, y + 41, 20, 9, iron);
    }
    const a = feet[1], b = feet[2];
    beam(a.x, a.y + 48, b.x, b.y + 48, 11, iron);
    for (const u of [a.x, b.x]) beam(u, a.y + 91, (a.x + b.x) / 2, a.y + 48, 7, iron);
    frame.feet = feet;
    return frame;
  }
  // 路面共用一张透明底图。重建后只修补高度或碎边变化的区域，两侧斜纹和铆钉也一并接回。
  function galleryFloor(a, ter, l, r, bottom) {
    const { left, right } = ter.bounds, step = 4 * G, margin = step + 8;
    let deck = galleries.get(ter);
    if (!deck) {
      const top = Math.floor(ter.peak) - G, low = Math.ceil(Math.max(...ter.points.map(p => p.y))) + 3 * G;
      deck = hallSheet(left - margin, top, right - left + margin * 2, low - top);
      deck.frame = hallFrame(ter);
      deck.heights = new Int16Array(deck.c.width);
      galleries.set(ter, deck);
    }
    const { c, x: start, y: top, heights } = deck, g = deck.a.g, end = start + c.width;
    const revision = ter.damage?.revision || 0;
    if (deck.rev !== revision) {
      const broken = ter.damage?.posts.filter(p => p.fall) || [];
      const spans = [];
      for (let x = start; x < end; x++) {
        const y = round(ter.at(Math.max(left, Math.min(right, x))));
        const k = y * 2 + (broken.some(p => x >= p.x - p.reach && x < p.x + p.reach) ? 1 : 0);
        if (heights[x - start] === k) continue;
        heights[x - start] = k;
        // 两廊可同时断板。相隔一格以上各自修补，避免连着绘制两者之间的完整长梁。
        const span = spans.at(-1);
        if (!span || x - span.r > G) spans.push({ l: x - 7, r: x + 3 });
        else span.r = x + 3;
      }
      for (const s of spans) {
        g.save(); g.beginPath(); g.rect(s.l, top, s.r - s.l, c.height); g.clip();
        g.clearRect(s.l, top, s.r - s.l, c.height);
        glassStrip(deck, ter, Math.max(start, s.l - 8), Math.min(end, s.r + 8));
        g.restore();
      }
      deck.ramp = null;
      deck.rev = revision;
    }
    for (const gap of ter.gaps) {
      if (gap.right < l - 24 || gap.left > r + 24) continue;
      const y = round(ter.at(gap.left - 3)) + 106;
      if (bottom > y) for (const x of [gap.left - 11, gap.right + 11]) column(a.box, x, y, bottom - y);
    }
    const frame = deck.frame;
    for (const p of frame.feet) if (p.x > l - 12 && p.x < r + 12 && bottom > p.y + 162)
      column(a.box, p.x, p.y + 162, bottom - p.y - 162);
    a.g.drawImage(frame.c, frame.x, frame.y);
    // 场外平梁搭接八列。首段受损后若仍延伸成坡，按实际地高单独缓存入镜的一截。
    const incline = l < left && ter.at(left - 1) !== ter.at(left);
    if (incline) {
      const x = Math.floor(l / step) * step, X = Math.min(left, Math.ceil(r / step) * step) + 8;
      if (deck.ramp?.x !== x || deck.ramp.c.width !== X - x) {
        const y = round(ter.at(x)), Y = round(ter.at(X));
        const ramp = hallSheet(x, Math.min(y, Y) - 2, X - x, Math.abs(y - Y) + 36);
        ramp.heights = Int32Array.from({ length: ramp.c.width }, (_, i) => round(ter.at(x + i)) * 2);
        glassStrip(ramp, ter, x, X);
        deck.ramp = ramp;
      }
      a.g.drawImage(deck.ramp.c, deck.ramp.x, deck.ramp.y);
    } else for (let x = start - step; x + step > l; x -= step)
      a.g.drawImage(c, 0, 0, margin, c.height, x, top, margin, c.height);
    for (let x = end - 8; x < r; x += step)
      a.g.drawImage(c, c.width - margin, 0, margin, c.height, x, top, margin, c.height);
    if (incline) a.g.drawImage(c, margin, 0, c.width - margin, c.height, left, top, c.width - margin, c.height);
    else a.g.drawImage(c, start, top);
  }

  // 屋顶落片与地板承重分别读各自的破坏状态。完整玻璃、碎片和梁座共用一条行驶线。
  function gallery(a, ter, cam, t, front) {
    const { box, rod, bolt } = a, { at, works } = ter, l = cam.x - 8, r = cam.x + cam.w + 8;
    if (front) {
      for (const p of works.falling) if (p.kind === 'glass' && !p.source) {
        const u = sin(t * 14 + p.x), x = p.x + 3 * u;
        for (let i = 0; i < 5; i++) {
          const y = p.y + 12 * sin(i * 6.7 + p.x);
          rod(x + i * 3 - 8, y, x + i * 3 - 10 + u * 4, y + 4 + i, i % 2 + 1, i % 2 ? '#d4fbe9' : '#619692');
          box(x + i * 3 - 9, y, 2, 2, '#fffddb');
        }
      }
      return;
    }
    for (const p of works.panes) if (p.x + p.dx >= l && p.x <= r) skylight(a.g, p);
    galleryFloor(a, ter, l, r, cam.y + cam.h + 80);
    // 缺口先从受压处折向两边。卸载后应力裂纹消退，炮伤留下的裂纹保留到该板断落。
    for (const p of ter.damage?.posts || []) {
      if (p.fall || p.x + p.reach < l || p.x - p.reach > r || p.hp === p.max && !p.strain && !p.cracks) continue;
      // 预裂按每扇窗的净宽分三次延长。末跨较短，固定步长会让后两次在梁座前重合。
      const wear = Math.max(1 - p.hp / p.max, p.strain * 2);
      const extent = Math.max(20 * wear, (p.reach - 16) * (p.cracks || 0) / 3);
      const x = p.x, y = at(x), w = Math.min(p.reach - 8, 8 + extent);
      rod(x - 3, y, x + 3, y + 6, 3, iron[0]);
      rod(x + 3, y + 6, x - 5, y + 10, 2, iron[0]);
      rod(x - 5, y + 10, x - 2, y + 18, 2, iron[0]);
      for (const d of [-1, 1]) {
        rod(x, y + 8, x + d * w, y + 11 + d * 6, 3, '#eaffea');
        rod(x, y + 8, x + d * w, y + 11 + d * 6, 1, iron[1]);
      }
    }
    // 端板压在梁上，压条只搭住玻璃边缘，不给下陷的板心补任何支点。
    for (const gap of ter.gaps) for (const d of [-1, 1]) {
      const x = d < 0 ? gap.left : gap.right, y = at(x + d * 3);
      if (x < l - 16 || x > r + 16) continue;
      const u = x + 3 * d;
      a.plate(u - 8, y, 16, 33, iron);
      box(u - 7, y, 14, 2, '#c3bc7f');
      box(u - 5, y + 6, 10, 21, iron[1]);
      for (const j of [9, 23]) bolt(u, y + j);
    }
  }
  // 桥塔、桥臂和油缸各自使用构件坐标。固定铆接处只画一次，转动时保留原像素与实桥轴距。
  const patina = ['#223138', '#314347', '#445957', '#758274', '#9c9b74', '#ead194'];
  const cap = -585, bay = 156, half = 10 * bay;
  let bridge;
  function bridgeParts(depth) {
    const tower = hallSheet(-256, -708, 512, 1440), a = tower.a;
    // 塔脚下的石券承住四根立柱。券内留出云谷，两座墩身在远景里接着向下延伸。
    a.box(-218, 508, 436, 189, patina[0]);
    for (let j = 0; j < 6; j++) for (let i = 0; i <= 7; i++) {
      const u = -218 + i * 65 - j % 2 * 32, l = Math.max(-218, u), w = Math.min(u + 63, 218) - l;
      if (w < 1) continue;
      a.box(l, 535 + 27 * j, w, 25, (i + j * 3) % 5 ? patina[2] : '#3a5151');
      a.box(l, 535 + 27 * j, w, 2, '#566961');
    }
    for (let u = -156; u <= 156; u++) {
      const inner = round(118 * Math.sqrt(Math.max(0, 1 - (u / 124) ** 2)));
      const outer = round(148 * Math.sqrt(Math.max(0, 1 - (u / 156) ** 2)));
      if (inner) a.g.clearRect(u, 697 - inner, 1, inner);
      a.box(u, 697 - outer, 1, outer - inner, patina[0]);
      if (outer > inner + 13) a.box(u, 700 - outer, 1, outer - inner - 13, patina[3]);
    }
    for (let i = 1; i < 20; i++) {
      const v = Math.PI * i / 20;
      a.rod(130 * cos(v), 697 - 124 * sin(v), 157 * cos(v), 697 - 149 * sin(v), 3, patina[1]);
    }
    a.plate(-15, 543, 30, 44, patina); a.bolt(0, 568);
    for (let i = 0; i < 10; i++) for (const d of [-1, 1]) {
      const u = d * (84 + i * 8), v = cap + 15 + i * 104;
      a.beam(u, v, -u - 8 * d, v + 104, 12, patina);
      a.beam(u, v, u + 8 * d, v + 104, 25, patina);
      if (d === 1) a.beam(-u, v, u, v, 11, patina);
    }
    for (const d of [-1, 1]) {
      const u = d * 84;
      a.beam(u, cap, u, 498, 21, steel);
      a.beam(u + 32 * d, cap + 25, 196 * d, 498, 22, patina);
      for (let i = 0; i < 8; i++) a.plate(u - 18, cap + 69 + i * 121, 37, 22, patina);
      a.plate(u - 23, cap - 28, 46, 91, rust);
      a.beam(u, cap - 31, 0, cap - 77, 11, patina);
      a.rod(u, cap - 61, u, cap - 27, 5, steel[0]); a.oval(u, cap - 61, 6, 7, brass[4]);
      for (const p of [84, 164, 196]) a.plate(p * d - 19, 474, 38, 41, steel);
      a.plate(d * 140 - 86, 491, 172, 15, brass);
      a.plate(d * 141 - 22, 293, 44, 46, patina);
    }
    a.beam(-117, cap + 49, 117, cap + 49, 21, rust);
    a.rod(0, cap - 111, 0, cap - 27, 8, steel[0]); a.oval(0, cap - 108, 10, 13, brass[3]);
    // 轴座固定在两根塔柱之间，斜撑把销心的载荷传到下方横梁。只有前面的齿圈和桥臂跟着桥面转。
    for (const d of [-1, 1]) {
      a.beam(0, 0, d * 84, 158, 24, steel);
      a.plate(d * 84 - 19, 143, 39, 31, patina);
    }
    a.beam(-104, 0, 104, 0, 48, steel);
    for (const d of [-1, 1]) a.plate(d * 91 - 19, -32, 39, 64, patina);
    a.beam(-176, 315, 176, 315, 28, steel);
    a.plate(-224, 504, 448, 27, patina);
    a.box(-230, 530, 460, 9, patina[0]); a.box(-230, 530, 460, 3, patina[3]);

    // 桥面局部标高为零。腹杆逐跨收细，臂端两侧各多留一个接头，画面外的延长段也用同一跨。
    const arm = hallSheet(-half - 12, 0, 2 * half + 24, 172), b = arm.a;
    const lower = u => Math.max(54, 148 - Math.abs(u) * .071);
    for (let u = -half; u < half; u += bay) {
      const h = lower(u), H = lower(u + bay);
      b.beam(u, 25, u + bay, H, 14, rust); b.beam(u, h, u + bay, 25, 12, rust);
      b.beam(u, 25, u, h, 17, steel); b.beam(u, h, u + bay, H, 17, rust);
      b.plate(u - 10, h - 9, 21, 20, brass); b.bolt(u, h, steel);
      b.box(u, 0, bay, 29, rust[0]); b.box(u, 8, bay, 16, rust[2]);
      b.box(u, 8, bay, 2, rust[3]); b.box(u, 24, bay, 2, steel[4]);
      b.box(u, 2, bay, 4, '#d7ab76'); b.box(u, 4, bay, 2, '#ac714b');
      for (let j = 14; j < bay; j += 32) {
        const n = round(7 * sin(u + j * 17));
        b.box(u + j, 11, 8 + n, 3, n > 1 ? '#86412d' : '#51282a');
        b.bolt(u + j, 18, rust);
      }
      b.plate(u - 10, 8, 21, 25, steel);
    }
    // 大轴齿圈收在桥面之下。两侧油缸接在第二跨下弦的同一颗销上。
    b.wheel(0, depth, 80, 0, steel, 35); b.wheel(0, depth, 70, 0, brass);
    for (let i = 0; i < 16; i++) b.bolt(cos(i * tau / 16) * 59, depth + sin(i * tau / 16) * 59, steel);
    for (const d of [-1, 1]) b.wheel(d * 2 * bay, lower(2 * bay), 16, 0, brass);
    const ram = hallSheet(-26, -28, 166, 56), c = ram.a;
    c.plate(0, -17, 125, 35, brass);
    c.box(13, -9, 98, 18, brass[2]); c.box(13, -9, 98, 3, brass[4]); c.box(13, 4, 98, 6, brass[1]);
    for (const u of [14, 99, 118]) c.plate(u, -21, 12, 43, steel);
    c.wheel(0, 0, 25, 0, steel);
    // 装配好的链块、滑轮与大轴内圈按各自角速度转动，不重画齿牙和辐条。
    const wheels = [[37, 19, brass], [52, 24, brass], [19, 0, steel], [38, 15, steel]].map(([r, teeth, p]) => {
      const z = r + 6, part = hallSheet(-z, -z, 2 * z, 2 * z);
      part.a.wheel(0, 0, r, 0, p, teeth);
      return part;
    });
    const weight = hallSheet(-28, 0, 56, 104);
    for (let j = 0; j < 6; j++) {
      weight.a.plate(-28, 17 * j, 56, 18, j === 0 || j === 5 ? brass : steel);
      weight.a.box(-16, 17 * j + 5, 33, 8, '#131d25');
    }
    return { tower, arm, ram, wheels, weight, pin: lower(2 * bay) };
  }
  // 固定塔身、反向升降的配重、伸缩油缸和整根旋臂共用实桥销心。炮弹和车辆仍只碰图纸桥面。
  function cantilever(a, ter, cam, t, front) {
    const { x, y, angle, depth } = ter.works.motion, { g, box, plate, wheel, oval } = a;
    const { tower, arm, ram, wheels, weight, pin } = bridge ||= bridgeParts(depth);
    const co = cos(angle), si = sin(angle), l = cam.x - x - 64, r = l + cam.w + 128;
    const top = cam.y - y - 64, bottom = top + cam.h + 128;
    function gear(i, u, v, spin) {
      const part = wheels[i];
      g.save(); g.translate(u, v); g.rotate(spin); g.drawImage(part.c, part.x, part.y); g.restore();
    }
    g.save(); g.translate(x, y);
    if (!front) {
      if (r >= tower.x && l <= -tower.x && bottom >= tower.y) {
        // 塔脚券下的双墩随视野向下续砌。退到两个场角以外，塔身仍然落在实处。
        if (bottom > 682) for (const d of [-1, 1]) {
          const u = d * 171 - 47;
          box(u, 680, 95, bottom - 680, patina[1]);
          box(u + 6, 680, 78, bottom - 680, patina[2]);
          box(u + 7, 680, 7, bottom - 680, patina[3]);
          for (let v = 696; v < bottom; v += 92) {
            box(u - 3, v, 101, 9, patina[0]); box(u - 3, v, 101, 3, patina[3]);
          }
        }
        g.drawImage(tower.c, tower.x, tower.y);
        if (top < cap + 446) for (const d of [-1, 1]) {
          const u = d * 84, z = cap + 236 - 255 * d * si;
          for (const q of [31, 60]) a.chain(d * q, cap + 34, z);
          g.drawImage(weight.c, d * 46 - 28, round(z));
          if (top < cap + 112) {
            gear(0, u, cap + 9, angle * d * 8);
            plume(a, u + 22 * d, cap + 103, t * .44 + d, 87, 28, 43, '#efe6ca', 7);
          }
        }
        if (top < cap + 90) {
          gear(1, 0, cap + 24, -angle * 5.2); gear(2, 0, cap + 24, angle);
        }
      }
      for (const d of [-1, 1]) {
        // 缸筒固定长度，只有镀钢推杆露出的行程改变。销心对准下弦节点，塔柱出画后仍可见杆头。
        const u = 122 * d, v = 315;
        const dx = 2 * bay * d * co - (pin - depth) * si - u, dy = 2 * bay * d * si + (pin - depth) * co - v;
        if (Math.min(u, u + dx) < r + 28 && Math.max(u, u + dx) > l - 28 && top < v + 28 && bottom > v + dy - 28) {
          g.save(); g.translate(u, v); g.rotate(Math.atan2(dy, dx));
          const len = Math.hypot(dx, dy);
          box(0, -9, len, 19, steel[0]); box(0, -7, len, 15, steel[2]);
          box(0, -6, len, 4, steel[4]); box(0, -4, len, 1, steel[5]);
          g.drawImage(ram.c, ram.x, ram.y); g.restore();
        }
        // 钢缆的起点不随桥身转。末端和锚座共用上弦下两像素的销心，底板始终平行于桥面。
        for (const span of [398, 785, 1190]) {
          const X = d * span * co + (depth - 2) * si, Y = d * span * si - (depth - 2) * co;
          if (Math.max(X, 98 * d) < l || Math.min(X, 98 * d) > r || Y + 16 < top || cap > bottom) continue;
          const i = X - d * 98, j = Y - cap - 6;
          g.save(); g.translate(d * 98, cap + 6); g.rotate(Math.atan2(j, i));
          const length = Math.hypot(i, j);
          box(0, -3, length, 7, '#39464b'); box(0, d > 0 ? -2 : 1, length, 2, '#828271');
          g.restore();
          g.save(); g.translate(X, Y); g.rotate(angle);
          plate(-13, -11, 26, 32, rust); wheel(0, 0, 9, 0, brass);
          g.restore();
        }
      }
    }
    // 投影到桥臂坐标。前层只盖踏边，前后两次从同一块贴片取样。远端跨搭接，避免缩放时透出天空。
    g.save(); g.rotate(angle); g.translate(0, -depth);
    const h = front ? 7 : arm.c.height;
    for (const d of [-1, 1]) {
      const pad = depth * Math.abs(si), end = ((d > 0 ? r : -l) + pad) / co;
      const start = Math.max(half, bay * Math.floor(((d > 0 ? l : -r) - pad) / co / bay));
      for (let u = start; u < end; u += bay) {
        const dest = (d > 0 ? u : -u - bay) - 8;
        g.drawImage(arm.c, half - arm.x - bay - 8, 0, bay + 16, h, dest, 0, bay + 16, h);
      }
    }
    if (front) g.drawImage(arm.c, 0, 0, arm.c.width, h, arm.x, 0, arm.c.width, h);
    else g.drawImage(arm.c, arm.x, 0);
    g.restore();
    if (!front && l < 52 && r > -52 && bottom > -52 && top < 52) {
      gear(3, 0, 0, -3 * angle); oval(0, 0, 22, 22, brass[3]); oval(0, 0, 14, 14, brass[1]);
      a.beam(-13 * co, -13 * si, 13 * co, 13 * si, 7, brass);
    }
    g.restore();
  }
  // 一对尖拱由两段相交的弧线砌成，内侧保留露出下层回廊的高窗。砖缝和垂苔随场景一次烘好。
  function pumphouse(s) {
    const { width, near: n, back: b, mix, rnd } = s, a = pen(n.g);
    const verdigris = ['#222c2f','#263e3e','#30514b','#3e6758','#9a9465','#c6ad75'];
    const copper = ['#38282a','#513531','#785239','#9c6841','#bb9256','#edc985'];
    const piers = [224, 672, 1120, 1568];
    function draw() {
      for (let y = 0; y < 570; y += 5) {
        const c = mix('#31262e', '#99846b', y / 570);
        s.skyBand.box(0, y, 1, 5, c); b.box(0, y, width, 5, c);
      }
      // 远窗跨过柱边，先画两格，再从内格复用同一段墙，保留前一扇窗伸过来的拱脚。
      for (const x of [0, 112]) {
        b.box(x, 146, 18, 438, '#503b39');
        for (const d of [0, 8]) arc(pen(b.g), x + 65, 176, 53 - d, 126 - d, 7, '#584039');
        for (let j = 0; j < 3; j++) {
          const X = x + 32 + j * 28, y = j === 1 ? 103 : 147;
          b.oval(X, y, 10, 32, '#dcb06e'); b.box(X - 10, y, 21, 225 - y, '#bf9866');
          b.box(X, y - 32, 3, 255 - y, '#69463a');
          for (let v = y; v < 225; v += 19) b.box(X - 10, v, 20, 2, '#644339');
        }
        for (let y = 284; y <= 508; y += 102) {
          b.box(x, y, 112, 11, '#473b38'); b.box(x, y, 112, 2, '#8b7255');
          b.line(x, y, x + 112, y + 102, '#51443f'); b.line(x, y + 102, x + 112, y, '#51443f');
        }
      }
      // 把跨过右边界的半个拱脚接回首格，再按整格翻倍铺开。
      b.g.drawImage(b.c, 112, 0, 112, 570, 0, 0, 112, 570);
      for (let w = 224; w < width; w *= 2)
        b.g.drawImage(b.c, 0, 0, w, 570, w, 0, w, 570);
      n.box(0, 508, width, 312, '#392e32');
      for (const x of piers) {
        // 只复用同规格的券顶。柱砖、灯光与垂苔仍逐根绘制。
        if (x !== piers[0]) {
          n.g.drawImage(n.c, 0, 0, 448, 287, x - 224, 0, 448, 287);
          continue;
        }
        // 尖券由左右两段圆弧相交。按砖圈半径逐行铺，拱顶与拱脚不会出现方笔叠成的锯齿。
        for (const d of [-1, 1]) {
          const center = x - d * 111;
          for (let y = 0; y <= 286; y++) {
            const v = 286 - y;
            let end = 224;
            for (const [r, c] of [[307,'#6a4037'], [303,'#4f3331'], [299,'#8b5543'],
                [284,'#5c3731'], [281,'#bf8e5b'], [278,'#462d2d']]) {
              const u = Math.max(0, round(Math.sqrt(Math.max(0, r * r - v * v))) - 111);
              if (end > u) n.box(d < 0 ? x - end : x + u, y, end - u, 1, c);
              end = u;
            }
          }
          for (let j = 1; j <= 12; j++) {
            const f = j * .089, u = d * cos(f), v = sin(f);
            a.rod(center + u * 284, 286 - v * 284, center + u * 299, 286 - v * 299, 2, '#593732');
          }
        }
        n.taper(x - 18, x + 18, 0, x - 11, x + 11, 37, '#563430');
        n.taper(x - 14, x + 14, 0, x - 8, x + 8, 33, '#ac7551');
      }
      // 柱身跨过画幅首尾。先砌四跨再封柱，转面时灯罩和完整的承台都在。
      const moss = () => [rnd(90) - 45, 282 + rnd(85), 2 + rnd(6), ['#344032','#4f5232','#646331'][rnd(3)]];
      const first = Array.from({ length: 22 }, moss);
      for (let l = 0; l <= width; l += 448) {
        n.box(l - 42, 272, 84, 341, '#583637');
        for (let y = 0; y < 550; y += 12) for (let i = -1; i <= 1; i++) {
          const w = 29, u = l + (i - 0.5) * w + (y % 24 ? 7 : -7);
          n.box(u, y, w - 2, 10, ['#814536','#704037','#633730','#703a30'][Math.floor(2 + 1.99 * sin(7 * i + y + l % width))]);
        }
        for (const h of [-1, 1]) a.beam(l + h * 38, 265, l + h * 38, 580, 13, verdigris);
        for (const y of [258, 279, 427, 518]) a.plate(l - 57, y, 115, 14, copper);
        for (let j = 0; j < 22; j++) {
          const [u, end, w, c] = l % width ? moss() : first[j];
          a.rod(l + u, 280, l + u - 6, end, w, c);
        }
        // 煤气壁灯的外罩和投在潮湿墙面的暖色光斑。
        for (const y of [175, 403]) {
          for (const r of [80, 62, 45, 32, 19]) n.oval(l, y, r, r, '#ffab3d11');
          a.plate(l - 11, y - 20, 22, 41, copper);
          n.box(l - 8, y - 16, 16, 30, '#f89e47'); n.box(l - 5, y - 12, 10, 24, '#ffdd85');
          n.box(l - 1, y - 16, 2, 30, '#975032'); n.oval(l, y - 21, 16, 5, '#372931');
        }
      }
      for (const x of piers) {
        // 活塞套筒、轴架和管道没有运动，只在载入时画一次。
        for (const d of [-1, 1]) strut(n.g, x, 224, x + d * 78, 533, 22, verdigris);
        for (let y = 289; y < 515; y += 43) a.beam(x - (y - 224) / 4, y, x + (y - 224) / 4, y, 9, copper);
        a.plate(x - 161, 347, 91, 171, verdigris);
        for (let j = 0; j < 6; j++) n.box(x - 150 + j * 14, 363, 6, 139, '#223735');
        for (const y of [345, 386, 492]) a.plate(x - 169, y, 107, 15, copper);
        for (const d of [0, 18]) a.beam(x - 146 + d, 523, x - 146 + d, 759, 16, copper);
        n.box(x - 207, 523, 414, 19, '#262630');
        // 轮缘与轴架预画在后廊，轮辐之间能透出高窗下的背光。
        const hub = x + 103;
        for (const d of [-1, 1]) strut(n.g, hub, 413, hub + 33 * d, 517, 12, verdigris);
        a.plate(hub - 48, 512, 96, 12, copper);
        for (let v = -87; v <= 87; v++) {
          let outer = round(Math.sqrt(87 * 87 - v * v));
          for (const [r, c] of [[84, '#30413d'], [81, '#968b65'], [75, '#476756'], [72, '#30413d']]) {
            const inner = Math.abs(v) > r ? -1 : round(Math.sqrt(r * r - v * v));
            if (inner < 0) { n.box(hub - outer, 413 + v, 2 * outer + 1, 1, c); break; }
            n.box(hub - outer, 413 + v, outer - inner, 1, c);
            n.box(hub + inner + 1, 413 + v, outer - inner, 1, c);
            outer = inner;
          }
        }
      }
      for (const y of [556, 593, 720]) {
        a.beam(0, y, width, y, 30, verdigris);
        for (let x = 0; x < width; x += 112) a.plate(x, y - 21, 13, 44, copper);
      }
    }
    // 泵梁几乎横平，长连杆接近竖直。把同一排或同一列连续的方笔合画，斜向端点仍按原坐标取整。
    function link(g, x, y, X, Y, w, c) {
      const dx = X - x, dy = Y - y, tall = Math.abs(dy) > Math.abs(dx);
      const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))), h = (w - 1) / 2;
      g.fillStyle = c;
      let l = round(x - h), t = round(y - h), r = l, b = t;
      for (let i = 1; i <= n; i++) {
        const u = round(x + dx * i / n - h), v = round(y + dy * i / n - h);
        if (tall ? u !== r : v !== b) {
          g.fillRect(Math.min(l, r), Math.min(t, b), Math.abs(r - l) + w, Math.abs(b - t) + w);
          l = u; t = v;
        }
        r = u; b = v;
      }
      g.fillRect(Math.min(l, r), Math.min(t, b), Math.abs(r - l) + w, Math.abs(b - t) + w);
    }
    function strut(g, x, y, X, Y, w, p) {
      const tall = Math.abs(Y - y) > Math.abs(X - x), u = tall ? 1 - w / 2 : 0, v = tall ? 0 : 1 - w / 2;
      link(g, x, y, X, Y, w, p[0]);
      link(g, x, y, X, Y, w - 3, p[2]);
      link(g, x + u, y + v, X + u, Y + v, 1, p[4]);
    }
    // 三只轴瓦、中心轮帽和贴水薄雾共用一张小画布。受力位置仍按这一帧的曲柄求出。
    const parts = document.createElement('canvas');
    parts.width = 171; parts.height = 100;
    const q = pen(parts.getContext('2d'));
    for (const [x, r] of [[11, 11], [40, 16], [84, 26]]) {
      q.oval(x, 26, r, r, copper[0]);
      q.oval(x, 25, r - 2, r - 2, copper[4]);
      q.oval(x, 26, r - 4, r - 4, copper[2]);
      q.oval(x, 26, round(r / 2), round(r / 2), verdigris[0]);
      q.bolt(x, 26, copper);
    }
    q.oval(136, 26, 19, 19, '#314641');
    q.oval(85, 76, 85, 23, '#fce4b90b');
    function animate(g, t, left = 0, right = width) {
      const p = pen(g);
      function bearing(x, y, cx, r) {
        const d = r * 2 + 1;
        g.drawImage(parts, cx - r, 26 - r, d, d, round(x) - r, round(y) - r, d, d);
      }
      for (const x of piers) {
        // 轮缘在轴心右边，汽雾向左飘。画面只剩边角时仍留足两侧各自的伸出量。
        if (x + 191 < left || x - 223 > right) continue;
        // 曲柄销沿飞轮转动，右端通过定长连杆牵引横梁。用两圆交点求梁端，左侧十字头只沿缸轴移动。
        const f = t * 1.95 + x * 0.0047, u = 103 + 42 * cos(f), v = 189 + 42 * sin(f);
        const arm = 115, rod = 191, r = Math.hypot(u, v);
        const theta = Math.atan2(v, u) - Math.acos((r * r + arm * arm - rod * rod) / (2 * r * arm));
        const dx = arm * cos(theta), dy = arm * sin(theta);
        // 六根轮辐随曲柄转动，端头嵌入轮缘。连杆和偏心销落在轮面前方。
        for (let j = 0; j < 6; j++) {
          const k = f + j * tau / 6, X = x + 103 + 75 * cos(k), Y = 413 + 75 * sin(k);
          link(g, x + 103, 413, X, Y, 11, '#3e5d50');
          link(g, x + 103, 411, X, Y - 2, 3, '#657b5f');
        }
        bearing(x + 103, 413, 136, 19);
        strut(g, x + dx, 224 + dy, x + u, 224 + v, 12, copper);
        strut(g, x + 103, 413, x + u, 224 + v, 19, verdigris);
        bearing(x + u, 224 + v, 11, 11);
        const head = 294 - dy;
        strut(g, x - dx, 224 - dy, x - 115, head, 11, copper);
        p.beam(x - 115, head, x - 115, 348, 15, steel);
        p.plate(x - 136, head - 8, 42, 16, copper);
        strut(g, x - dx, 224 - dy, x + dx, 224 + dy, 29, verdigris);
        strut(g, x - dx, 224 - dy, x + dx, 224 + dy, 6, copper);
        for (const d of [-1, 1]) bearing(x + d * dx, 224 + d * dy, 40, 16);
        bearing(x, 224, 84, 26);
        for (const d of [-1, 1]) p.bolt(x + d * dx * .31, 224 + d * dy * .31, copper);
        plume(p, x - 157, 343, t * 0.43 + x, 91, 24, -18, '#e8d7ad', 7);
      }
      p.box(0, 0, width, 820, '#887c6d38');
      for (let y = 226; y < 702; y += 14) {
        g.globalAlpha = 0.36 * sin((y - 226) * Math.PI / 484);
        p.box(0, y, width, 14, '#c7b89c');
      }
      g.globalAlpha = 1;
      for (let i = 0; i < 34; i++) {
        const x = 112 + i * 46 + 22 * sin(t * 0.23 + i);
        if (x >= left - 86 && x <= right + 86)
          g.drawImage(parts, 0, 53, 171, 47, round(x) - 85, round(508 + 49 * sin(i * 74 + t * 0.29)), 171, 47);
      }
    }
    return { draw, animate, overcast: true };
  }

  // 同形的篦子和砖券各制一块。每扇门从拱心到柱脚整块落笔，避免远镜出现水平细缝。
  let drainGrate, drainArch;
  function drainOpening(grate) {
    const c = document.createElement('canvas');
    c.width = 275; c.height = grate ? 145 : 286;
    const a = pen(c.getContext('2d')), x = 137, y = grate ? 72 : 151;
    if (grate) {
      for (const [w, col] of [[129,'#311e20'],[124,'#8a5138'],[112,'#422829'],[106,'#161f24']])
        a.oval(x, y, w, w * .53, col);
      for (let j = -6; j <= 6; j++) {
        const h = round(Math.sqrt(1 - (j / 7) ** 2) * 58);
        a.beam(x + j * 15, y - h, x + j * 15, y + h, 7, iron);
      }
      for (const d of [-1, 1]) a.beam(x - 107, y + d * 17, x + 107, y + d * 17, 9, iron);
      for (let j = 0; j < 20; j++) a.bolt(x + 117 * cos(j * tau / 20), y + 62 * sin(j * tau / 20), rust);
      return c;
    }
    // 内券落在铸铁立柱上，外圈楔砖沿拱背砌到起拱石。链灯挂在拱心下方。
    for (const [w, h, col] of [[133,138,'#351e23'],[130,135,'#bb7650'],[126,131,'#8a4835'],
        [109,115,'#402327'],[104,110,'#151b21'],[91,99,'#283132'],[81,90,'#151b21']]) {
      a.oval(x, y, w, h, col);
      a.box(x - w, y, 2 * w + 1, 135, col);
    }
    for (let j = 0; j <= 18; j++) {
      const f = j * Math.PI / 18;
      a.rod(x + 108 * cos(f), y - 114 * sin(f), x + 130 * cos(f), y - 135 * sin(f), 3, '#4b2928');
    }
    for (const d of [-1, 1]) {
      const u = x + d * 87;
      a.beam(u, y - 4, u, y + 95, 17, iron);
      a.plate(u - 16, y - 11, 32, 16, iron);
      a.plate(x + d * 118 - 17, y - 3, 34, 15, rust);
      for (let j = 1; j <= 4; j++) a.box(x + d * 118 - 13, y + 12 + 22 * j, 27, 2, '#43282b');
      a.plate(u - 14, y + 90, 28, 13, iron);
      a.box(u - 19, y + 103, 38, 28, '#332a2a');
      a.box(u - 19, y + 103, 38, 3, '#725343');
    }
    a.plate(x - 12, y - 145, 24, 44, brass);
    a.chain(x, y - 105, y - 27); a.plate(x - 12, y - 26, 24, 31, brass);
    a.box(x - 7, y - 21, 14, 21, '#e89346'); a.box(x - 4, y - 16, 8, 14, '#ffcf73');
    for (const w of [29, 47, 63]) a.oval(x, y - 11, w, w, '#ffb84411');
    // 灯下的柱脚落在石墩上，石墩和墙砖共用一排基石，向下逐级沉入暗处。
    a.box(0, y + 123, c.width, 12, '#261f24');
    a.box(0, y + 123, c.width, 3, '#5c4035');
    for (let j = 0; j < 5; j++) {
      a.g.globalAlpha = .14 + j * .15;
      a.box(x - 133, y + 43 + j * 18, 267, 18, '#211d21');
    }
    return c;
  }
  // 铜嘴正对渠心。按横向流速逐列算下坠，先碰到砖沿或水面便停，水下的出水口不画第二条亮弧。
  function discharge(a, ter, p, x, y, d, t) {
    const level = round(p.y), phase = 22 * t + x;
    let edge;
    for (let i = 0; i < 110; i++) {
      const u = x + d * i, v = y + round(.016 * i * i);
      const end = Math.min(level, round(ter.at(u))), h = Math.min(end - v, 10 + (i >> 3));
      if (h <= 0) break;
      const k = sin(i * .24 - phase);
      a.box(u, v, 1, h, '#397671e6');
      a.box(u, v, 1, Math.max(1, h - 3), k < -.4 ? '#80afa0' : '#95c5a6');
      a.box(u, v, 1, Math.min(h, k > .15 ? 4 : 2), k > .15 ? '#fff0bd' : '#c7d8b3');
      if (k < -.6 && h > 6) a.box(u, v + 5, 1, Math.min(3, h - 5), '#dce6b2');
      if (v + h === end) edge = u;
    }
    if (edge == null) return;
    // 浪头只在弧线接触的位置冒起，贴着两边各自的湿坡收笔。
    for (let i = 0; i < 7; i++) {
      const k = (t * 2.3 + i / 7) % 1, u = edge + round(d * (i % 3 ? 19 : -12) * k);
      const end = Math.min(level, round(ter.at(u)), round(ter.at(u + 2)));
      a.box(u, end - 3 - 4 * k * (1 - k) * (5 + i), 3, 3, '#f3e5b3');
    }
  }
  // 阀座的两脚分别贴住斜坡。门轮在前，铜嘴探向渠心，预警时在原位重画转动的轮阀。
  function fixedValve(a, ter, { x, y, d }) {
    const { box, beam, plate } = a, mouth = x + d * 29;
    SA.TerrainArt.groundRuns(ter, x - 13, x + 14, (i, j, bed) => {
      box(i, y - 20, j - i, bed - y + 20, iron[0]);
      box(i, y - 19, j - i, bed - y + 18, iron[2]);
      box(i, bed - 6, j - i, 5, iron[1]);
      box(i, bed - 6, j - i, 1, iron[4]);
    });
    beam(x, y - 55, x, y - 12, 19, iron);
    beam(x, y - 56, mouth, y - 56, 13, iron);
    plate(x - 13, y - 68, 26, 13, brass);
    plate(mouth - (d > 0 ? 7 : 0), y - 65, 8, 19, brass);
    box(mouth, y - 61, 1, 12, iron[0]);
    a.wheel(x, y - 33, 18, 0, rust);
  }
  // 双渠是刚性地面。按本局坡脚制一张砖墙，转阀和泄水仍读实时水情。
  // 九块 48 像素压顶恰好砌八块 54 像素砖。两端同高，用左侧一段平墙接出场外。
  const drains = new WeakMap(), repeat = 432, pad = 8;
  function brickwork(ter) {
    const c = document.createElement('canvas'), origin = round(ter.x0);
    const left = origin - 3 * G, right = left + Math.ceil((ter.len + 5 * G) / repeat) * repeat;
    const valves = [14.7, 21.55, 35.2, 41.23].map((u, i) => {
      const x = round(ter.x0 + u * G);
      return { x, y: round(ter.at(x)), d: i % 2 ? -1 : 1 };
    });
    const heights = ter.points.map(v => round(v.y));
    const top = Math.min(...heights, ...valves.map(v => v.y - 68)) - pad;
    const bottom = Math.max(...heights) + 246, l = left - repeat - pad, r = right + pad;
    c.width = r - l; c.height = bottom - top;
    const a = pen(c.getContext('2d')), { g, box } = a, X = u => ter.x0 + u * G;
    g.translate(-l, -top);
    // 湿砖大面连色，亮边只在零落的干砖上出现。越往下越暗，最底部接进不见光的基脚。
    const tones = ['#774735', '#693b30', '#5e362e', '#53302a', '#462b28', '#382527', '#2b2125', '#211d21'];
    box(l, top, r - l, bottom - top, '#432b29');
    for (let y = top; y < bottom; y += 22) {
      const start = left - repeat - ((y - top) % 44 ? 27 : 0);
      const shade = Math.max(0, Math.floor((y - bottom + 178) / 22));
      if (shade) box(l, y, r - l, 22, tones[Math.min(7, 3 + shade)]);
      for (let x = start - 54; x < r; x += 54) {
        const k = .71 * sin(.173 * x + 1.34 * y) + .56 * cos(.053 * x - .077 * y);
        box(x, y, 53, 21, tones[Math.min(7, shade + (k < -.75 ? 2 : k > .82 ? 0 : 1))]);
        if (k > .79 && !shade) box(x + 2, y, 28, 2, '#875641');
      }
    }
    // 水沿压顶的板缝渗下。短苔聚在砖沿，深色湿迹由宽及窄，避开两头平墙的拼缝。
    for (let x = origin; x < ter.x0 + ter.len; x += 48) {
      const k = sin(x * 13.31);
      if (k < -.13) continue;
      for (let j = -2; j <= 2; j++) {
        const u = x + j * 5, y = round(ter.at(u)) + 17;
        const h = (22 + 34 * k) * (1.03 - .25 * Math.abs(j) + .42 * sin(j * 1.84 + x));
        box(u, y, 5, h, '#2a272780');
        if (h > 16) box(u, y, 4, 7 + .29 * h, j % 2 ? '#4a432f' : '#56512e');
      }
    }
    for (const u of [18.31, 38.26]) {
      const x = round(X(u));
      g.drawImage(drainGrate ||= drainOpening(true), x - 137, round(ter.at(x)) + 31);
    }
    for (const u of [1, 7, 28.1, 50, 56]) {
      const x = round(X(u));
      g.drawImage(drainArch ||= drainOpening(false), x - 137, round(ter.at(x)) + 25);
    }
    box(l, bottom - 28, r - l, 28, '#211d21');
    // 沿接地线逐列切掉上方的砖，再落压顶。转折处没有抗锯齿薄边，平台同高列合画。
    SA.TerrainArt.groundRuns(ter, l, r, (x, end, y) => {
      g.clearRect(x, top, end - x, y - top);
      while (x < end) {
        const u = ((x - origin) % 48 + 48) % 48, w = Math.min(end - x, (u < 2 ? 2 : 48) - u);
        box(x, y, w, 22, '#241f25');
        box(x, y, w, 3, u < 2 ? '#926344' : '#f2ca82');
        box(x, y + 4, w, 11, u < 2 ? '#3b2526' : '#8c5842');
        box(x, y + 16, w, 3, '#483e37');
        x += w;
      }
    });
    for (let x = l + pad + 5; x < r; x += 48) a.bolt(x, ter.at(x) + 9);
    for (const v of valves) fixedValve(a, ter, v);
    const wall = { c, top, bottom, left, right, valves };
    drains.set(ter, wall);
    return wall;
  }
  function drawBrickwork(g, { c, top, bottom, left, right }, l, r, base) {
    if (base < top) return;
    // 两端的平墙先接，再用主图压住八列出血。暗底在整幅镜头下一次铺开，缩小时没有接缝。
    if (base > bottom) {
      g.fillStyle = '#211d21';
      g.fillRect(l, bottom - pad, r - l, base - bottom + pad);
    }
    for (let x = left + Math.floor((l - left) / repeat) * repeat; x < r; x += repeat) {
      if (x >= left && x < right) continue;
      g.drawImage(c, 0, 0, repeat + 2 * pad, c.height, x - pad, top, repeat + 2 * pad, c.height);
    }
    const w = right - left + 2 * pad;
    if (l < right && r > left) g.drawImage(c, repeat, 0, w, c.height, left - pad, top, w, c.height);
  }
  function aqueduct(a, ter, cam, t, front) {
    if (front) return;
    const l = Math.floor(cam.x - 64), r = Math.ceil(cam.x + cam.w + 64);
    const p = ter.works.water.pools[0], wall = drains.get(ter) || brickwork(ter);
    drawBrickwork(a.g, wall, l, r, Math.ceil(cam.y + cam.h + 64));
    if (!p.warn && !p.rising) return;
    for (const { x, y, d } of wall.valves) {
      if (x < l - 160 || x > r + 160) continue;
      if (p.warn) a.wheel(x, y - 33, 18, 3 * t, rust);
      if (p.warn || y - 69 < p.y) plume(a, x, y - 69, t, p.warn ? 126 : 50, p.warn ? 23 : 14, 14);
      if (p.rising) discharge(a, ter, p, x + d * 30, y - 60, d, t);
    }
  }
  // 水鹤破座后，水头从两侧铺向轨床。最后十九列逐渐交给格栅外的落水弧，两段共用交点高度。
  const drainLip = 19;
  function railFront(a, ter, pool, y, front) {
    const f = ter.works.stations.items.find(q => q.spill?.pool === pool)?.spill;
    if (!f || f.full) return;
    const g = a.g;
    for (const d of [-1, 1]) {
      const x = d < 0 ? pool.x0 : pool.x1, other = d < 0 ? pool.x1 : pool.x0;
      const h = round(ter.at(x)) - y, gap = d < 0 ? x - f.l : f.r - x;
      const remain = Math.min(1, gap / drainLip), drop = h * remain * remain;
      const w = Math.min(45, h * 1.35, (pool.x1 - pool.x0) / 2) * remain;
      if (w <= 0) continue;
      // 两层按同一条曲线裁到真实池界。泡沫只在车后画，避免用不透明的白边盖住履带。
      g.beginPath(); g.moveTo(x - d * w, y - 1);
      const n = Math.ceil(w);
      for (let j = 0; j <= n; j++) {
        const k = j / n, u = x - d * w * (1 - k), v = y + drop * k * k * (3 - 2 * k);
        g.lineTo(u, v - 1);
        if (!front && j % 2 === 0) {
          const m = sin(x * 0.11 + j * 1.8);
          a.box(u - 2, v - 2 - 2 * m, 5, 6, m < 0.1 ? '#abb38c' : '#e7dfb5');
        }
      }
      g.lineTo(x, ter.shotBottom); g.lineTo(other, ter.shotBottom); g.lineTo(other, y - 1);
      g.closePath(); g.clip();
    }
  }

  // 水鹤两端各有一只桥侧集水斗。格栅只露在钢轨以下，桥面凹陷时按每根短槽所在的梁高收口。
  function railway(a, ter, cam, t, front, animate) {
    if (front || !ter.def.spill) return;
    const { box, plate, beam } = a, { l, r } = ter.def.spill;
    const spill = ter.works.stations?.items.find(s => s.kind === 'crane')?.spill;
    const phase = animate ? t : 0;
    for (const d of [-1, 1]) {
      const x = ter.x0 + (d < 0 ? l : r) * G;
      if (x < cam.x - 48 || x > cam.x + cam.w + 48) continue;
      const y = round(ter.at(x)), u = x + 8 * d;
      // 格栅横梁位于整段槽底之下。单边桥墩塌落后，最低点可能在格栅中段。
      let base = y + 18;
      for (let i = -24; i < 24; i += 3) base = Math.max(base, round(ter.at(x + i)) + 18);
      // 铆箍压住斜壁和下水弯头，背后的十字撑从管身两侧露出。
      beam(x, base + 11, u, base + 26, 17, iron);
      plate(u - 11, base + 23, 22, 10, steel);
      box(u - 7, base + 31, 14, 3, steel[0]);
      for (let i = 0; i < 14; i++) {
        const w = 21 - i;
        box(x - w, base + i, 2 * w, 1, steel[0]);
        box(x - w + 2, base + i, 2 * w - 5, 1, iron[2]);
        box(x - w + 3, base + i, 5, 1, iron[3]);
      }
      for (let i = -24; i < 24; i += 3) {
        const h = round(ter.at(x + i)) + 3;
        box(x + i, h, 3, base - h, steel[0]);
        if (i % 6) box(x + i, h + 1, 2, base - h - 1, steel[3]);
      }
      plate(x - 26, base - 5, 52, 10, steel);
      if (!spill) continue;

      // 只在本侧积水抵达槽口后出水。水流从水面向外翻入格栅，车道水位和车辆前的浪由水层统一绘制。
      const { pool } = spill, edge = d < 0 ? pool.x0 : pool.x1, head = y - round(pool.y);
      const wet = 1 - d * (x - edge) / drainLip;
      if (wet <= 0 || head <= 0) continue;
      const width = Math.ceil(Math.min(15, Math.sqrt(head) * 2.7) * wet);
      for (let j = 0; j < width; j++) {
        const k = 1 - wet + wet * j / width, v = edge + (j + 0.5) * d - 0.5;
        const depth = round(ter.at(v)) - round(pool.y), h = round(depth * k * k);
        if (depth < 1) continue;
        box(v, pool.y + h, 1, depth - h + 5, k < 0.52 ? '#676e56' : '#8d9073cf');
        box(v, pool.y + h, 1, 2 + sin(9 * phase + j * 0.4), '#d6cea3');
      }
      // 斗内先蓄一拍。管口水股先连成束，落速加快后拉散，末端沿梁腹落入雾中。
      const at = d < 0 ? spill.leftAt : spill.rightAt;
      if (at == null || t < at + 0.13) continue;
      // 关动效仍按两端的实际水程开口，只保留一帧成束的落水，避免长时间闪动。
      const age = animate ? (t - at - 0.13) * 1.38 : 1;
      const throat = Math.min(11, 2.1 * Math.sqrt(head));
      for (let j = 0; j < 48; j++) {
        const k = (j / 48 + age) % 1;
        if (k > age || k > 0.44 && j % 3 === 0) continue;
        const v = u + d * k * 13 + sin(2.39 * j) * (3 + 13 * k * k);
        const w = Math.max(2, throat * (1 - k * 2.4));
        const h = 4 + 14 * k, Y = base + 33 + 28 * k + 189 * k * k;
        box(v - w / 2, Y, w, h, k > 0.72 ? '#adbfab5e' : j % 5 ? '#85968298' : '#e4e1b8cf');
      }
    }
  }

  // 泵站的两岸与中台共用铸铁护沿。只包三段平顶，夹座铆进砖券，金属踏边到坡肩为止。
  function landings(a, ter, cam) {
    const { box, bolt } = a, l = cam.x - 64, r = cam.x + cam.w + 64;
    for (const i of [0, 4, 8]) {
      const x = round(ter.points[i].x), end = round(ter.points[i + 1].x), y = round(ter.points[i].y);
      if (x > r || end < l) continue;
      const w = end - x, n = round(w / 72);
      box(x, y, w, 25, iron[0]); box(x, y, w, 5, '#f6d598');
      box(x, y + 4, w, 2, '#b98856'); box(x, y + 7, w, 14, iron[2]);
      box(x, y + 7, w, 2, iron[4]); box(x, y + 20, w, 2, iron[3]);
      for (let j = 0; j < n; j++) {
        const u = x + round(j * w / n), v = x + round((j + 1) * w / n);
        if (u > r || v < l) continue;
        if (j) box(u, y, 2, 22, iron[1]);
        box(u + 10, y + 11, v - u - 18, 6, iron[1]);
        box(u + 10, y + 17, v - u - 18, 1, iron[3]);
        bolt(u + 6, y + 13, iron); bolt(v - 5, y + 13, iron);
      }
      for (const u of [x, end - 24]) {
        box(u + 3, y + 24, 18, 14, iron[0]); box(u + 6, y + 25, 12, 11, iron[2]);
        box(u, y + 3, 24, 25, brass[0]); box(u + 2, y + 4, 20, 21, brass[2]);
        box(u + 2, y + 4, 20, 3, brass[4]); box(u + 4, y + 23, 16, 2, brass[3]);
        bolt(u + 7, y + 14); bolt(u + 17, y + 14); bolt(u + 12, y + 31, iron);
      }
    }
  }

  const halls = { crystal, pumphouse }, decks = { railway, crystal: gallery, balance: cantilever, pumphouse: aqueduct };
  function make(id, s) { return halls[id]?.(s) || SA.TerrainIndustrial?.make(id, s) || SA.TerrainTransit?.make(id, s); }
  function paint(a, ter, cam, t, front, animate = true) {
    if (decks[ter.id]) decks[ter.id](a, ter, cam, t, front, animate);
    else if (SA.TerrainTransit?.decks[ter.id]) SA.TerrainTransit.decks[ter.id](a, ter, cam, t, front);
    else SA.TerrainIndustrial?.paint(a, ter, cam, t, front);
    if (!front && ter.id === 'pumphouse') landings(a, ter, cam);
  }
  return { make, paint, railFront };
})();
