// 分段战场的远景。每一局只生成当前场所的两幅全景带，路沿、脚点和挡弹物仍由地形层投影。
// 所有色阶从项目调色板取色。远处向天光混色降反差，近处的高亮留给载具与炮火。
window.SA = window.SA || {};
SA.TerrainScenes = (() => {
  const P = SA.PAL, iron = P.iron, steel = P.mat.steel.iron, wood = P.kraft, paper = P.paper;
  const width = 1792, tau = Math.PI * 2, round = Math.round;

  // 明暗面与薄雾共用同一种混色，输出仍是实色像素，图层滚动时不会重叠增亮。
  function mix(a, b, u) {
    let c = '#';
    for (let i = 1; i < 7; i += 2) {
      const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16);
      c += round(x + (y - x) * u).toString(16).padStart(2, '0');
    }
    return c;
  }

  // 斜线、椭圆和斜屋面全部按整数行扫描，不使用平滑路径、缩放笔刷或运行时旋转。
  function sheet(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    function box(x, y, a, b, col) {
      g.fillStyle = col;
      g.fillRect(round(x), round(y), round(a), round(b));
    }
    function line(x, y, X, Y, col) {
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(X - x), Math.abs(Y - y))));
      g.fillStyle = col;
      for (let i = 0; i <= steps; i++) g.fillRect(round(x + (X - x) * i / steps), round(y + (Y - y) * i / steps), 1, 1);
    }
    function oval(x, y, a, b, col) {
      b = Math.max(1, round(b));
      for (let j = -b; j <= b; j++) {
        const dx = round(Math.sqrt(1 - j * j / (b * b)) * a);
        box(x - dx, y + j, 2 * dx + 1, 1, col);
      }
    }
    // 上、下边各自独立，可以画内收的烟囱、车斗、锥顶与拱桥的石墩。
    function taper(x0, x1, y, x2, x3, Y, col) {
      const n = Math.max(1, round(Y - y));
      for (let j = 0; j <= n; j++) {
        const a = round(x0 + (x2 - x0) * j / n), b = round(x1 + (x3 - x1) * j / n);
        box(a, y + j, b - a + 1, 1, col);
      }
    }
    return { c, g, box, line, oval, taper };
  }

  // 轮辐只预画一瓣的周期，帧首尾由旋转对称自然衔接。扇翼、支架和后面的层岩分开缓存。
  function wheel(radius, sails, dark, light) {
    const count = sails ? 8 : 12, frames = [];
    for (let frame = 0; frame < 20; frame++) {
      const r = radius + 2, p = sheet(2 * r + 1, 2 * r + 1);
      for (let i = 0; i < count; i++) {
        const a = (i + frame / 20) * tau / count, b = a + tau / count;
        const x = (d, angle = a) => r + d * Math.cos(angle);
        const y = (d, angle = a) => r + d * Math.sin(angle);
        p.line(r, r, x(radius), y(radius), dark);
        for (const d of [radius * 0.55, radius - 3, radius]) {
          p.line(x(d), y(d), x(d, b), y(d, b), dark);
          if (!sails) p.line(x(d), y(d) - 1, x(d, b), y(d, b) - 1, light);
        }
        if (sails) {
          // 风泵的薄金属叶片只占轮缘外半圈，叶根留出透亮的天空。
          for (let j = 0; j <= 18; j++) {
            const angle = a + j * 0.018;
            p.line(x(radius * 0.51, angle), y(radius * 0.51, angle), x(radius - 4, angle), y(radius - 4, angle),
              j < 2 || j > 16 ? dark : light);
          }
        }
      }
      p.oval(r, r, 6, 6, dark); p.oval(r - 1, r - 1, 3, 3, light);
      frames.push(p.c);
    }
    return frames;
  }

  function make(ter) {
    const key = ter.def.id;
    const kind = key === 'wall' || key === 'lane-stone' ? 'foundry'
      : key === 'lane-ice' || key === 'lane-snow' ? 'canal'
      : key === 'lane-grass' || key === 'lane-mud' ? 'logging' : key === 'lane-marsh' ? 'marsh' : key;
    const forest = kind === 'logging', works = kind === 'foundry', winter = kind === 'canal', fen = kind === 'marsh';
    // 固定各场雾色和逆光方向。树形、窗户与碎石取自局部序列，绝不调用战斗随机源。
    const sky = works ? mix(iron[2], P.rust[2], 0.2) : winter ? mix(P.glass[1], steel[3], 0.63)
      : forest ? mix(steel[2], P.water[1], 0.23) : fen ? mix(iron[2], P.water[1], 0.38) : mix(iron[3], P.glass[1], 0.23);
    const air = works ? mix(wood[3], P.rust[3], 0.47) : winter ? mix(P.glass[2], P.steam[2], 0.66)
      : forest ? mix(paper[3], steel[4], 0.31) : fen ? mix(wood[4], steel[4], 0.43) : wood[4];
    const deep = works ? mix(iron[1], P.rust[1], 0.25) : winter ? mix(P.glass[0], iron[2], 0.54)
      : forest || fen ? mix(P.board[2], P.water[0], 0.32) : mix(P.bg[3], P.rust[1], 0.32);
    const lit = mix(paper[3], air, 0.26), far = mix(deep, air, 0.64), mid = mix(deep, air, 0.43);
    const dark = mix(deep, air, 0.2), trim = mix(deep, air, 0.56), shade = mix(deep, air, 0.32);
    let seed = works ? 941 : forest ? 217 : winter ? 442 : fen ? 917 : 731;
    const rnd = n => Math.floor(n * ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296));
    const back = sheet(width, 570), near = sheet(width, 820), rotors = [], plumes = [];
    const skyBand = sheet(1, 570), sun = sheet(225, 225);

    // 天空在追弹时只作小幅视差。下沿以同一色阶接山体，避免近景抽动时露出画布底色。
    function atmosphere() {
      // 天光只铺一次，日轮只在向阳的一面出现；弯道同时看到两面时不复制第二个太阳。
      for (let y = 0; y < 570; y += 10) skyBand.box(0, y, 1, 10, mix(sky, air, Math.min(1, y / 336)));
      const light = mix(lit, P.steam[2], 0.48);
      sun.g.globalAlpha = 0.08;
      for (let i = 4; i > 0; i--) sun.oval(112, 112, 35 + 19 * i, 35 + 19 * i, light);
      sun.g.globalAlpha = 1;
      sun.oval(112, 112, 32, 32, light);
      // 细长、背光的云层留出大块空域，低层只有少量水平风痕。
      for (let i = 0; i < (works ? 12 : fen ? 16 : winter ? 18 : 20); i++) {
        const X = 140 + rnd(width - 280), Y = 63 + rnd(213), w = 15 + rnd(78);
        const haze = mix(sky, air, Y / 336), top = mix(haze, lit, 0.45), base = mix(haze, air, 0.3);
        const count = 3 + rnd(5);
        for (let j = 0; j < count; j++) {
          const u = X - w + 2 * j * w / (count - 1), h = 3 + rnd(Math.max(4, w * 0.15));
          back.oval(u, Y - h, w * 0.45, h, top);
          back.oval(u + 3, Y - h + 4, w * 0.5, h, base);
        }
        back.box(X - 1.5 * w, Y + 3, 3 * w, 2, haze);
      }
    }

    // 远坡的起伏以整幅图为周期。近处棱线保留几处断崖与独立色块，拒绝拉伸地面最后一行。
    function hills(base, rough, col, phase) {
      for (let x = 0; x < width; x += 2) {
        const a = x * tau / width;
        const y = base + rough * (Math.sin(3 * a + phase) + 0.4 * Math.cos(7 * a) + 0.2 * Math.sin(16 * a - phase));
        back.box(x, y + rnd(3), 2, 570 - y, col);
      }
    }

    // 落在赛道后面的地貌，只向下铺底；路面的亮边和阴影始终留给真实高程。
    function bank(y, a, b, gravel) {
      near.box(0, y, width, 820 - y, a);
      for (let j = y; j < 740; j += 6) {
        const u = (j - y) / (740 - y);
        near.box(0, j, width, 6, mix(a, b, u));
      }
      near.box(0, 740, width, 80, b);
      for (let i = 0; i < 1950; i++) {
        const x = rnd(width), Y = y + rnd(214), k = mix(a, b, Math.min(1, (Y - y) / 250));
        const col = mix(k, rnd(2) ? deep : trim, 0.26);
        near.box(x, Y, 1 + rnd(gravel ? 6 : 43), 1 + rnd(2), col);
      }
    }

    // 暴露的层岩由高低不一的断块叠成。每块保留受光崖头、背光裂隙和薄层剥蚀。
    function bluff(p, x, y, w, h, color) {
      const edge = mix(color, air, 0.32), crack = mix(color, deep, 0.18);
      p.taper(x, x + w, y + 24, x - 26, x + w + 47, y + h, color);
      for (let dx = 0; dx < w; ) {
        const span = Math.min(w - dx, 12 + rnd(36)), top = y + rnd(3) * 5 + (dx < 18 || dx > w - 20 ? 13 : 0);
        const face = rnd(3) ? color : crack;
        const base = top + 51 + rnd(24);
        p.taper(x + dx, x + dx + span, top, x + dx - 4, x + dx + span + 6, base, face);
        p.taper(x + dx - 4, x + dx + span + 6, base, x + dx - 10, x + dx + span + 14, base + 39, color);
        p.box(x + dx - 1, top, span + 2, 2, edge);
        p.box(x + dx, top + 5, span, 2, crack);
        p.box(x + dx, top + 10, 2, 10 + rnd(23), edge);
        p.box(x + dx + span - 1, top + 6, 3, 18 + rnd(32), crack);
        dx += span;
      }
      for (let i = 0; i < w / 3; i++) p.box(x + rnd(w - 24), y + 24 + rnd(h - 25), 4 + rnd(22), 1 + rnd(3), rnd(3) ? crack : edge);
    }

    // 瘦长的铆接铁架衬托断轨。风轮尾舵与钢索悬在远方，和赛道上的实心截面拉开明度。
    function mill(x, y, h, r) {
      const Y = y - h;
      for (const dir of [-1, 1]) {
        for (let i = 0; i < 3; i++) near.line(x + i + dir * 5, Y + 8, x + i + dir * h / 6, y, shade);
        for (let j = 0; j < h - 20; j += 26) {
          const a = Math.max(6, j / 6);
          near.line(x - a * dir, Y + j + 8, x + (a + 4) * dir, Y + j + 34, mid);
          near.box(x - a, Y + j + 10, 2 * a + 1, 2, shade);
        }
      }
      near.line(x + 5, Y, x + 1.69 * r, Y + 1, shade);
      near.line(x + 6, Y + 4, x + 1.39 * r, Y + 1, shade);
      near.taper(x + r * 1.15, x + r * 1.63, Y - 10, x + r * 1.27, x + r * 1.69, Y + 12, trim);
      near.box(x - 20, Y + 39, 40, 4, shade);
      near.box(x - 7, Y, 14, 32, mid);
      rotors.push({ x, y: Y, frames: wheel(r, true, shade, mix(wood[4], air, 0.38)) });
    }

    // 轨道下留出整跨缺口。深处风蚀岩台、悬空的枕木、矿斗和裸露沙砾各走自己的景深。
    function quarry() {
      hills(304, 29, mix(far, air, 0.42), 0.4);
      for (const [x, y, w] of [[34, 242, 239], [313, 305, 132], [722, 232, 191], [936, 274, 68], [1252, 256, 251], [1580, 308, 136]])
        bluff(back, x, y, w, 210, far);
      hills(384, 27, mix(mid, air, 0.18), 2.1);
      for (const [x, y, w] of [[70, 356, 336], [930, 386, 247], [1342, 301, 328]]) bluff(back, x, y, w, 159, mid);
      for (const [a, b] of [[0, 693], [854, width]]) {
        for (let x = a + 14; x < b - 37; x += 71) {
          for (let j = 0; j < 2; j++) {
            near.line(x + j, 392, x + 64 + j, 487, shade);
            near.line(x + 63 + j, 392, x + j, 487, shade);
          }
          near.box(x, 386, 5, 116, shade); near.box(x + 1, 386, 1, 113, trim);
          near.box(x + 59, 388, 5, 106, shade);
          near.box(x - 5, 432, 75, 3, shade);
        }
        near.box(a, 382, b - a, 11, shade); near.box(a, 381, b - a, 2, trim);
        for (let i = a; i < b - 15; i += 13) near.box(i, 377, 7, 4, mid);
        near.box(a, 375, b - a, 2, shade);
      }
      for (let j = 0; j < 3; j++) near.line(692, 382 + j, 754, 414 + j, shade);
      near.line(850, 377, 791, 402, shade);
      for (const x of [394, 459, 524, 1201, 1266]) {
        near.taper(x, x + 57, 351, x + 10, x + 47, 368, shade);
        near.box(x, 351, 58, 2, trim); near.box(x + 18, 352, 3, 13, mid); near.box(x + 36, 352, 3, 13, mid);
        for (const dx of [13, 44]) near.oval(x + dx, 371, 5, 5, shade);
      }
      mill(1115, 460, 233, 67); mill(200, 459, 136, 39);
      bank(460, mid, dark, true);
      for (let i = 0; i < 29; i++) {
        const x = rnd(width), y = 449 + rnd(34), w = 10 + rnd(45);
        const h = 5 + rnd(16);
        near.taper(x, x + w, y, x - 4 - rnd(10), x + w + 14, y + h, shade);
        near.taper(x, x + w * 0.4, y, x - 6, x + w * 0.2, y + h, mid);
        near.box(x, y, w, 2, trim);
        near.box(x - 7, y + h, w + 25, 2, shade);
      }
    }

    // 松枝每一层都留出不对称的断口。林线越远，树干越窄、枝叶越接近雾色。
    function pine(p, x, y, h, col, tip) {
      const branch = Math.max(2, round(h / 43));
      p.box(x - branch / 2, y - h + 4, branch, h, col);
      for (let j = 1; j < 9; j++) {
        const base = round(y - h + j * h * 0.11);
        const w = round(h * (0.02 + j * 0.018)), k = h * 0.18;
        const left = x - w + rnd(4), right = x + w - rnd(4);
        p.taper(x - 1, x, Math.max(y - h, base - k), left, right, base, col);
        p.line(x - 1, Math.max(y - h, base - k), left, base, tip);
        for (let n = left; n < right; n += 4 + rnd(7)) p.box(n, base, 3 + rnd(3), rnd(1 + branch * 2), col);
      }
    }

    // 锯木棚和湿地水泵房共用木板斜屋顶。透光的横窗只在背板上，低反差木桩止于远岸。
    function shed(x, y, w, h) {
      const top = y - h;
      near.box(x, top, w, h, shade);
      for (let j = x + 3; j < x + w; j += 9) near.box(j, top + 3, 2, h - 3, mid);
      near.taper(x + w * 0.26, x + w * 0.78, top - 27, x - 10, x + w + 8, top, dark);
      near.taper(x + w * 0.26, x + w * 0.26, top - 26, x - 6, x + w * 0.49, top, mid);
      near.line(x - 10, top, x + w * 0.26, top - 28, trim);
      near.box(x - 6, top, w + 14, 4, dark);
      near.box(x + 18, y - h * 0.7, w * 0.24, h * 0.7, dark);
      for (let j = x + w / 2; j < x + w - 17; j += 19) {
        near.box(j, top + 15, 16, 23, dark);
        for (let k = 0; k < 2; k++) {
          near.box(j + 2 + k * 7, top + 17, 5, 8, trim); near.box(j + 2 + k * 7, top + 27, 5, 8, mid);
        }
      }
      near.box(x, y - 6, w, 6, dark);
    }

    function logging() {
      const leaf = mix(P.mat.wootz.paint[3], wood[2], 0.28);
      hills(236, 36, mix(far, air, 0.55), 0.8);
      for (let i = 0; i < 3; i++) {
        const col = mix(leaf, air, 0.66 - i * 0.14);
        for (let x = 12; x < width; x += 9 + rnd(21)) {
          const h = 44 + rnd(80) + 34 * (1 + Math.sin(x * tau * 3 / width + i));
          pine(back, x, 350 + 58 * i, h, col, mix(col, air, 0.14));
        }
        back.box(0, 344 + 58 * i, width, 133, col);
      }
      for (const x of [70, 143, 257, 343, 402, 481, 521, 1155, 1223, 1361, 1414, 1547, 1652, 1736]) {
        const h = 182 + rnd(174);
        pine(near, x, 469, h, mix(leaf, deep, 0.22), mix(leaf, air, 0.3));
      }
      // 溪谷中间保留天空反光，木场在一侧，避免在车道中央再竖一排仿佛能挡炮的暗柱。
      near.g.globalAlpha = 0.11;
      for (const [x, w] of [[668, 108], [826, 30], [902, 71]]) near.taper(x, x + w, 0, x - 223, x + w - 95, 478, lit);
      near.g.globalAlpha = 1;
      near.box(1178, 284, 14, 109, shade); near.box(1175, 279, 20, 6, mid);
      plumes.push([1185, 277]);
      shed(1010, 466, 229, 79);
      // 小型木料吊杆和滑车。钢索收束在车道后方的原木垛，光源始终来自左上。
      near.box(740, 311, 9, 159, shade); near.box(741, 311, 2, 159, trim);
      for (let j = 0; j < 6; j++) near.line(740, 364 + j, 623, 315 + j, shade);
      near.line(744, 312, 625, 313, mid); near.line(744, 313, 808, 460, mid);
      near.line(628, 315, 628, 387, shade); near.line(631, 315, 631, 387, shade);
      near.oval(629, 387, 5, 6, dark);
      bank(464, mix(leaf, air, 0.31), mix(leaf, deep, 0.59), true);
      for (const x of [170, 540, 1264, 1543]) for (let row = 0; row < 4; row++) {
        for (let k = 0; k < 6 - row; k++) {
          const X = x + row * 12 + k * 24, y = 467 - row * 19;
          near.box(X, y - 10, 34, 21, shade); near.box(X, y - 10, 34, 2, mid);
          near.oval(X, y, 12, 11, dark); near.oval(X - 1, y - 1, 10, 9, mix(wood[2], air, 0.26));
          near.oval(X, y, 6, 6, mid); near.oval(X, y, 5, 5, trim); near.oval(X, y, 1, 1, shade);
        }
      }
      for (let x = 0; x < width; x += 3 + rnd(11)) {
        const y = 485 + rnd(52);
        near.line(x, y, x - 4, y - 4 - rnd(9), rnd(2) ? leaf : shade);
      }
    }


    // 锅炉厂远处的窑顶与排烟塔在雾中合为一层，近处只在平台后留下罩棚、鼓风管与冷却鼓。
    function foundry() {
      const soot = mix(shade, P.rust[1], 0.2), ember = mix(wood[3], P.rust[3], 0.3);
      hills(285, 22, mix(far, air, 0.4), 0.7);
      for (let x = 0; x < width; x += 38 + rnd(59)) {
        const y = 261 + rnd(86), w = 74 + rnd(67);
        back.box(x, y, w, 237, far);
        back.oval(x + w / 2, y, w / 2, 18, far);
        back.box(x + w * 0.4, y - 32 - rnd(91), 12 + rnd(10), 153, far);
        for (let j = 0; j < 7; j++) back.box(x + 8 + j * 15, y + 16, 8, 15, mix(far, air, 0.26));
      }
      hills(350, 15, mid, 2);
      // 连通两翼的高架输煤道有双层腹杆，管线绕过塔身，烟囱与下方实体砖墙一直保持景深差。
      for (let x = 0; x < width; x += 52) {
        near.line(x, 283, x + 52, 315, mid); near.line(x, 315, x + 52, 283, mid);
        near.box(x, 281, 3, 36, mid);
        if (!(x % 208)) near.box(x, 316, 7, 119, mid);
      }
      for (const y of [279, 312]) {
        near.box(0, y, width, 6, mid); near.box(0, y - 1, width, 1, trim);
      }
      for (const [x, top, r] of [[184, 179, 13], [510, 112, 22], [615, 182, 14], [1218, 146, 18], [1555, 209, 16]]) {
        near.taper(x - r, x + r, top, x - r - 12, x + r + 12, 411, soot);
        near.taper(x - r, x - 3, top, x - r - 12, x - 5, 411, mid);
        near.taper(x + r - 6, x + r, top, x + r + 3, x + r + 12, 411, dark);
        for (let y = top + 13; y < 380; y += 46) {
          const w = r + 2 + 12 * (y - top) / (411 - top);
          near.box(x - w, y, 2 * w, 4, dark);
          near.box(x - w, y, w, 1, trim);
        }
        near.box(x - r - 4, top - 1, 2 * r + 8, 9, shade);
        near.box(x - r - 4, top - 2, 2 * r + 8, 2, trim);
        plumes.push([x, top - 4]);
      }
      // 背光天窗每跨向左抬起。只点亮少量玻璃，车架经过时仍比建筑更亮、更清楚。
      for (let x = -48; x < width; x += 104) {
        const y = x > 746 && x < 1020 ? 377 : 349;
        near.box(x, y, 104, 475 - y, soot);
        near.taper(x, x + 2, y - 36, x, x + 104, y, shade);
        near.line(x, y - 37, x + 104, y - 1, trim);
        near.box(x, y - 35, 7, 35, mid);
        near.box(x, y, 105, 6, dark); near.box(x + 7, y + 6, 7, 118, dark);
        for (let i = 0; i < 4; i++) {
          const X = x + 23 + i * 18;
          near.oval(X + 7, y + 24, 7, 7, dark); near.box(X, y + 24, 15, 37, dark);
          for (let j = 0; j < 3; j++) {
            const color = rnd(6) ? mix(mid, ember, 0.23) : mix(mid, ember, 0.73);
            near.box(X + 2, y + 23 + 12 * j, 5, 10, color); near.box(X + 8, y + 23 + 12 * j, 5, 10, color);
          }
        }
      }
      for (const [x, y] of [[294, 390], [1108, 405], [1487, 378]]) {
        near.box(x - 102, y + 9, 146, 21, dark); near.box(x - 102, y + 11, 130, 4, mid);
        for (const dx of [-91, -43]) near.box(x + dx, y + 5, 6, 29, shade);
        near.box(x, y - 32, 128, 81, shade);
        near.oval(x + 64, y - 31, 64, 13, mid);
        near.box(x + 3, y - 31, 35, 70, mid);
        for (const j of [-32, 16, 43]) {
          near.box(x - 3, y + j, 134, 6, dark); near.box(x, y + j, 85, 1, trim);
        }
        near.oval(x + 79, y - 7, 17, 17, dark); near.oval(x + 79, y - 7, 13, 13, mid);
        near.oval(x + 80, y - 6, 10, 10, shade);
      }
      bank(450, shade, mix(deep, iron[1], 0.38), true);
      for (const y of [456, 497]) {
        near.box(0, y, width, 6, dark); near.box(0, y, width, 1, mid);
        for (let j = 7; j < width; j += 38) near.box(j, y - 1, 5, 8, shade);
      }
    }


    // 沿岸屋顶薄雪对着晨光，钟塔的剪影从一排斜屋面里露出来。桥拱下保留远岸和水雾。
    function canal() {
      const snow = mix(air, P.steam[2], 0.26), ice = mix(air, mid, 0.37);
      hills(260, 32, mix(far, air, 0.59), 0.2);
      for (let x = -26; x < width; ) {
        const w = 34 + rnd(54), y = 227 + rnd(76), roof = y - 20 - rnd(23);
        const c = rnd(3) ? far : mix(far, air, 0.28);
        back.box(x, y, w, 390 - y, c);
        const chimney = x + w * (rnd(2) ? 0.23 : 0.77), chimneyTop = roof - 3 - rnd(23);
        back.box(chimney, chimneyTop, 8, y - chimneyTop, c);
        back.box(chimney - 2, chimneyTop - 2, 12, 4, mid);
        back.taper(x + w * 0.32, x + w * 0.76, roof, x - 3, x + w + 3, y, mix(c, deep, 0.12));
        back.taper(x + w * 0.32, x + w * 0.76, roof, x - 2, x + w + 2, y - 4, ice);
        back.taper(x + w * 0.32, x + w * 0.32, roof, x - 2, x + w * 0.48, y - 4, trim);
        back.line(x + w * 0.32, roof, x - 2, y - 4, snow);
        back.box(x + w - 6, y, 6, 390 - y, mix(c, deep, 0.12));
        for (let j = 7; j < w - 9; j += 15) for (const Y of [y + 8, y + 31]) back.box(x + j, Y, 7, 14, mid);
        x += w + 2 + rnd(7);
      }
      const bell = 629;
      back.box(bell - 32, 158, 64, 211, mid);
      back.box(bell - 33, 158, 12, 208, trim); back.box(bell + 23, 158, 10, 208, shade);
      back.taper(bell - 5, bell + 6, 111, bell - 39, bell + 39, 160, mid);
      back.taper(bell - 5, bell + 2, 111, bell - 39, bell - 8, 159, ice);
      back.box(bell - 1, 81, 3, 32, mid); back.oval(bell, 110, 6, 5, trim);
      for (const y of [159, 218, 226, 283]) back.box(bell - 38, y, 76, 4, shade);
      back.oval(bell - 3, 189, 20, 20, shade);
      back.oval(bell - 3, 189, 17, 17, mix(air, paper[3], 0.3));
      back.line(bell - 3, 189, bell - 3, 177, shade); back.line(bell - 3, 189, bell + 7, 195, shade);
      for (const dx of [-20, -5, 10]) back.box(bell + dx, 240, 9, 27, shade);
      back.box(0, 364, width, 4, snow);
      back.box(0, 368, width, 202, ice);
      // 桥面与拱腹逐列扫描，桥洞露出河水。近岸泊船和后侧蒸汽只随近景带滑动。
      for (let x = 0; x < width; x += 224) {
        for (let j = 0; j < 224; j++) {
          const h = 98 - 74 * Math.sqrt(Math.max(0, 1 - ((j - 112) / 96) ** 2));
          near.box(x + j, 307, 1, h, mid);
          near.box(x + j, 307 + h, 1, 6, shade);
          near.box(x + j, 302 + h, 1, 2, trim);
        }
        near.box(x - 14, 302, 28, 114, shade); near.box(x - 12, 305, 8, 105, mid);
        near.box(x - 20, 296, 40, 8, mid); near.box(x - 20, 295, 40, 3, snow);
        for (let i = x + 18; i < x + 215; i += 16) near.box(i, 290, 2, 14, shade);
      }
      near.box(0, 303, width, 8, shade); near.box(0, 301, width, 3, snow);
      near.box(0, 289, width, 3, mid);
      bank(405, trim, mid, false);
      for (let i = 0; i < 100; i++) {
        const x = rnd(width), y = 411 + rnd(102);
        near.box(x, y, 8 + rnd(55), 2, ice);
      }
      const tug = 1104;
      near.box(tug + 131, 339, 22, 78, shade); near.box(tug + 133, 341, 5, 61, mid);
      near.box(tug + 127, 337, 30, 7, dark); near.box(tug + 131, 355, 22, 8, trim);
      plumes.push([tug + 142, 335]);
      near.box(tug + 40, 370, 81, 43, mid); near.box(tug + 34, 367, 94, 5, shade);
      near.box(tug + 36, 365, 87, 2, snow);
      for (let i = 0; i < 4; i++) near.box(tug + 47 + 18 * i, 379, 13, 11, dark);
      near.box(tug + 6, 396, 176, 22, shade);
      near.box(tug + 10, 348, 3, 61, shade);
      near.line(tug + 10, 348, tug + 42, 367, shade); near.line(tug + 10, 348, tug - 23, 405, mid);
      near.taper(tug - 32, tug + 210, 408, tug - 1, tug + 197, 436, dark);
      near.box(tug - 32, 407, 242, 3, trim);
      for (let i = 0; i < 6; i++) near.oval(tug + i * 21, 420, 4, 4, mid);
      for (let i = 0; i < 24; i++) {
        const y = 438 + rnd(27), x = tug + rnd(184) - 9;
        near.box(x, y, 8 + rnd(24), 1 + rnd(3), mix(shade, trim, (y - 428) / 40));
      }
      for (const x of [134, 372, 777, 1356, 1570]) {
        const y = 450 + rnd(24);
        near.taper(x, x + 159, y, x + 22, x + 110, y + 8, trim);
        near.taper(x + 37, x + 124, y - 4, x, x + 159, y, ice);
      }
    }


    // 湖沼的岸线尽量低，水泵房在西侧浅滩上。远芦苇画成横向岛群，前方留给真实水道和落脚涟漪。
    function marsh() {
      const reed = mix(P.mat.wootz.paint[3], wood[2], 0.41);
      hills(306, 17, mix(far, air, 0.29), 3.4);
      hills(342, 19, far, 1.1);
      for (let j = 0; j < 2; j++) {
        const col = j ? shade : mid, y = 343 + j * 42;
        for (let x = 0; x < width; x += 28 + rnd(66)) {
          const h = 24 + rnd(44);
          back.box(x, y - h, 5, h + 18, col);
          for (let k = -2; k <= 2; k++) {
            const top = y - h + rnd(26), X = x + k * 13;
            back.line(x, y - h / 2, X, top, col);
            back.oval(X, top, 14 + rnd(12), 8 + rnd(11), col);
          }
        }
        back.box(0, y, width, 130, col);
      }
      bank(376, mix(P.water[1], trim, 0.65), mix(deep, mid, 0.36), false);
      for (let j = 0; j < 84; j++) {
        const y = 377 + rnd(134);
        near.box(548 + rnd(y - 292) - (y - 292) / 2, y, 4 + rnd(38), 1 + rnd(2), far);
      }
      // 桩架、水车、回水槽。水车的下缘略低于岸边，轮毂、撑杆跟随同一个锚点。
      for (let x = 380; x < 864; x += 36) {
        near.box(x, 366, 7, 61, shade); near.box(x + 1, 368, 1, 49, mid);
        near.line(x + 3, 378, x + 37, 405, dark);
      }
      near.box(379, 372, 492, 7, dark); near.box(379, 371, 492, 2, trim);
      near.box(470, 223, 17, 108, shade); near.box(466, 221, 25, 7, dark); plumes.push([478, 220]);
      shed(429, 374, 213, 85);
      near.box(621, 291, 100, 10, shade); near.box(621, 290, 99, 2, trim);
      for (let i = 0; i < 5; i++) near.line(691 + i, 336, 665 + i, 403, dark);
      rotors.push({ x: 691, y: 339, frames: wheel(58, false, dark, mid) });
      for (let i = 0; i < 26; i++) {
        const x = rnd(width), y = 425 + rnd(90), w = 54 + rnd(130);
        near.oval(x, y, w / 2, 5, dark); near.box(x - w / 2, y + 7, w * 0.6, 1, trim);
        for (let k = x - w / 2; k < x + w / 2; k += 3 + rnd(5)) {
          const h = 6 + rnd(30), tip = k + rnd(10) - 4, col = rnd(3) ? reed : shade;
          near.line(k, y, tip, y - h, col);
          near.line(k, y, k - 4, y - h * 0.6, col);
          if (h > 27) near.box(tip - 1, y - h - 2, 3, 8, dark);
        }
      }
    }


    atmosphere();
    if (forest) logging();
    else if (works) foundry();
    else if (winter) canal();
    else if (fen) marsh();
    else quarry();

    // 雾汽只在烟囱口活动，预画少量透明纹理。时间由战斗视图提供，暂停和减少动态效果时不再推进。
    const steam = [];
    if (plumes.length) for (let j = 0; j < 9; j++) {
      const a = sheet(59, 33);
      a.oval(29, 16, 8 + 2 * j, 6 + j, mix(air, P.steam[1], 0.47));
      steam.push(a.c);
    }
    function machinery(ctx, frame) {
      for (const r of rotors) {
        const im = r.frames[frame % r.frames.length], c = (im.width - 1) / 2;
        ctx.drawImage(im, r.x - c, r.y - c);
      }
      for (const [px, py] of plumes) for (let i = 0; i < 7; i++) {
        const u = ((frame + i * 7 + px) % 49) / 49;
        ctx.globalAlpha = 0.52 * (1 - u);
        ctx.drawImage(steam[Math.floor(u * 9)], px + round(71 * u * u) - 29, py - 16 - round(72 * u));
      }
      ctx.globalAlpha = 1;
    }

    // 全景带按场心投影，四个面在同一张图上各移四分之一幅。取模后再补一幅，负坐标亦无漏底。
    // 车架升降和高抛只轻微影响河岸高度，真正的路沿、脚底和投影由同一台战斗相机控制。
    function paint(ctx, cam, face, time) {
      const center = cam.x + cam.w / 2 - 640, frame = Math.floor(time * 10);
      const dy = round(Math.max(-58, Math.min(69, ((648 - cam.y) * cam.z - 648) * 0.32)));
      // 拼接点取整到设备像素。只取整逻辑横坐标时，两幅图各覆盖半个像素，叠起来仍会透出底色。
      const pixels = ctx.canvas.width, period = round(width * pixels / 1280), scale = period / width;
      ctx.imageSmoothingEnabled = false;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(skyBand.c, 0, 0, pixels, round(570 * scale));
      for (const strip of [back, near]) {
        const close = strip === near, y = close ? dy : 0;
        const start = round(pixels / 2 - period / 2 - center * (close ? 0.42 : 0.12) * scale - face * period / 4);
        for (let x = (start % period + period) % period - period; x < pixels; x += period) {
          if (x + period <= 0) continue;
          ctx.setTransform(scale, 0, 0, scale, x, round(y * scale));
          if (!close && !face) ctx.drawImage(sun.c, (works ? 1134 : forest ? 864 : winter ? 1038 : 552) - 112, winter ? 45 : 84);
          ctx.drawImage(strip.c, 0, 0);
          if (close) machinery(ctx, frame);
        }
      }
    }
    return { paint, fx: { shadow: winter ? 0.39 : 0.49, vig: works ? 0.32 : 0.23 } };
  }
  return { make };
})();
