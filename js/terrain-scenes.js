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

  // 只给已交接的布景收窄明暗。远处轮廓融入天色，中景保留当地冷暖，实车、可打物和接地面随后单画。
  // 在建场时按原图透明度调色。窗洞和树隙仍然透光，转角复用同一张图，逐帧不做滤镜或缩放。
  const distance = {
    hoist: ['#b9967e', '#c2a285', 0.31],
    foundry: ['#a07f68', '#866d63', 0.20], logging: ['#a9ac91', '#89947c', 0.28],
    canal: ['#b4c7cb', '#97afb7', 0.24], floe: ['#b4c7cb', '#97afb7', 0.24],
    quarry: ['#c1a68a', '#af9072', 0.19], cutwater: ['#b3a895', '#8e9793', 0.33],
    parade: ['#b5aba0', '#858284', 0.42], salient: ['#a4947c', '#908474', 0.36],
  };
  // 突围的远景和中景各取当地天空与雾色。只有两条视差带参加调色，
  // 可击穿的顶窗、车道、机关、炮口及桥板仍按世界坐标保留原材质和明度。
  const courseDistance = {
    parade: ['#d5c4a9', '#a6a19b', 0.34],
    floe: ['#c9dde0', '#a5bfc9', 0.18],
    tower: ['#abbfc8', '#9eacaf', 0.23],
    clock: ['#6b5a56', '#695858', 0.25],
    crystal: ['#cad5c1', '#9daf9f', 0.22],
    channel: ['#1f465a', '#27566b', 0.14],
    express: ['#c6a198', '#936d68', 0.17],
    pumphouse: ['#94715b', '#8c705d', 0.16],
    pithead: ['#64515a', '#554350', 0.20],
    karst: ['#527c86', '#476773', 0.15],
    retort: ['#865b50', '#765050', 0.19],
    dover: ['#cadae0', '#acc0c4', 0.16],
  };
  function make(ter, original = false, study) {
    const key = ter.def.id;
    const kind = key === 'ford' ? 'marsh' : key === 'floe' ? 'canal'
      : key === 'wall' || key === 'lane-stone' ? 'foundry'
      : key === 'lane-ice' || key === 'lane-snow' ? 'canal'
      : key === 'lane-grass' || key === 'lane-mud' ? 'logging' : key === 'lane-marsh' ? 'marsh' : key;
    const forest = kind === 'logging', works = kind === 'foundry' || kind === 'hoist', winter = kind === 'canal', fen = kind === 'marsh';
    const cave = kind === 'karst', railway = kind === 'railway';
    // 两条材质道分别借用林场和水泵房。只改试车道的天光和后岸，母场、接地与涉水滩沿用原色。
    const mudLane = key === 'lane-mud', marshLane = key === 'lane-marsh';
    // 固定各场雾色和逆光方向。树形、窗户与碎石取自局部序列，绝不调用战斗随机源。
    const sky = kind === 'spur' ? mix(iron[2], P.glass[1], 0.42) : kind === 'basin' ? mix(iron[3], P.rust[3], 0.48)
      : railway ? mix(P.glass[1], iron[2], 0.47) : works ? mix(iron[2], P.rust[2], 0.2) : winter ? mix(P.glass[1], steel[3], 0.63)
      : forest ? mix(steel[2], P.water[1], 0.23) : fen ? mix(iron[2], P.water[1], 0.38) : mix(iron[3], P.glass[1], 0.23);
    const air = kind === 'spur' ? mix(P.glass[2], P.steam[2], 0.65) : kind === 'basin' ? mix(wood[4], paper[4], 0.58)
      : kind === 'escarpment' ? mix(paper[3], P.steam[2], 0.43)
      : railway ? mix(paper[3], P.glass[2], 0.53) : works ? mix(wood[3], P.rust[3], 0.47) : winter ? mix(P.glass[2], P.steam[2], 0.66)
      : mudLane ? mix(wood[4], paper[3], 0.42) : marshLane ? mix(P.glass[2], P.steam[2], 0.47)
      : forest ? mix(paper[3], steel[4], 0.31) : fen ? mix(wood[4], steel[4], 0.43) : wood[4];
    const deep = kind === 'spur' ? mix(iron[2], P.glass[0], 0.58)
      : railway ? mix(iron[1], P.water[0], 0.5) : works ? mix(iron[1], P.rust[1], 0.25) : winter ? mix(P.glass[0], iron[2], 0.54)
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

    // 峰脊与采坑的下部都在雾里。远带在 570 行结束，近带最大下移 69 像素，提前压成不透明底色。
    function dryMist(top, color) {
      for (let y = top; y < 492; y += 4) {
        near.g.globalAlpha = (y - top) / (492 - top);
        near.box(0, y, width, 4, color);
      }
      near.g.globalAlpha = 1;
      bank(492, color, mid, true);
    }

    // 单峰背后是高山观测站。穹顶、观测缝和镜筒共用一根斜轴，台基埋进松林，给前方长坡留出净空。
    function observatory() {
      hills(271, 39, mix(far, air, 0.45), 2.3);
      const flank = mix(far, air, 0.45), snow = mix(far, air, 0.82), ice = mix(far, P.glass[2], 0.31);
      for (const [x, y, r] of [[258, 154, 231], [393, 204, 180], [737, 172, 269], [1431, 136, 276], [1553, 197, 220]]) {
        // 背山的折脊与雪线相互独立，白雪沿背风凹槽向下延伸，不跟着赛道画第二条直坡。
        for (let i = -r; i <= r; i++) {
          const k = i + x, t = Math.abs(i) / r;
          const spur = 17 * Math.sin(k / 28) + 7 * Math.cos(k / 9) + 4 * Math.sin(k / 4);
          const a = round(y + (394 - y) * t + Math.min(1, t * 9) * spur + rnd(4));
          const split = i < 0 ? Math.min(394, y - 2.7 * i + 18 * Math.sin(k / 15)) : a;
          const cap = y + 59 + 17 * Math.sin(k / 13) + 12 * Math.cos(k / 6) + rnd(6);
          if (a >= 394) continue;
          back.box(k, a, 1, 394 - a, far);
          if (split > a) back.box(k, a, 1, split - a, flank);
          if (cap > a) back.box(k, a, 1, cap - a, i < 0 ? snow : ice);
        }
      }
      hills(326, 42, mix(mid, air, 0.19), 0.3);
      // 观测站退到松林背后。按整数像素画完整建筑，一次缩印进雾层，避免斜镜筒逐帧漏点。
      const site = sheet(572, 482);
      site.g.translate(-770, 0);
      const copper = mix(P.water[0], air, 0.43), edge = mix(P.rust[3], air, 0.6);
      site.taper(816, 1287, 302, 781, 1322, 330, shade);
      site.box(794, 329, 514, 137, mid);
      for (let x = 804; x < 1305; x += 16) {
        site.oval(x, 344, 4, 5, shade);
        site.box(x - 4, 344, 9, 21, shade);
        site.box(x - 3, 346, 3, 15, trim);
      }
      for (const [x, y, r] of [[854, 286, 46], [1272, 277, 55], [1098, 239, 109]]) {
        site.box(x - r, y, 2 * r + 1, 453 - y, mid);
        site.box(x + r * 0.44, y, r * 0.56, 453 - y, shade);
        for (let i = -3; i <= 3; i++) {
          const a = x + i * r * 0.26, w = r * 0.054;
          site.oval(a, y + r * 0.35, w, w * 1.3, dark);
          site.box(a - w, y + r * 0.35, 2 * w + 1, r * 0.27, dark);
          site.box(a - w, y + r * 0.35, 2, r * 0.27, trim);
        }
        // 各弧肋在天顶汇合，穹顶下沿由整圈走廊承托。小穹顶保持关闭。
        for (let j = 0; j <= r; j++) {
          const a = Math.sqrt(r * r - j * j), v = y - j;
          site.box(x - a, v, 2 * a + 1, 1, copper);
          site.box(x + a * 0.41, v, a * 0.59, 1, shade);
          for (const f of [-0.88, -0.51, -0.03, 0.42, 0.84]) site.box(x + a * f, v, 2, 1, f < 0 ? trim : mid);
        }
        site.box(x - r - 5, y - 4, 2 * r + 11, 12, shade);
        site.box(x - r - 6, y - 4, 2 * r + 13, 2, edge);
        site.box(x - r - 2, y + 15, 2 * r + 5, 4, shade);
        site.box(x - r, y + r * 0.69, 2 * r + 1, 3, shade);
        for (let u = x - r; u < x + r; u += 10) site.box(u, y + 4, 4, 7, copper);
        if (r < 60) continue;
        site.taper(x - 19, x - 4, y - r, x - r, x - r + 58, y - 8, dark);
        site.oval(x - 55, y - 33, 26, 25, shade);
        // 反查每个像素在筒身上的轴向距离和横截面位置。相邻斜线逐根叠画会漏出针孔。
        for (let i = -10; i <= 224; i++) for (let j = -31; j <= 31; j++) {
          const v = round(i * 0.59) + j, u = (i + 0.59 * v) / (1 + 0.59 ** 2), d = v - 0.59 * i;
          const rim = u > 185 || u % 49 < 5, h = u > 185 ? 23 : (rim ? 16 : 11) + Math.floor(u / 66);
          if (u < 0 || u > 208 || Math.abs(d) > h) continue;
          site.box(x - 49 - i, y - 34 - v, 1, 1, u > 203 || d < -h * 0.48 ? dark
            : d > h * 0.67 ? (rim ? edge : trim) : rim ? shade : mid);
        }
        site.line(x - 101, y - 89, x - 179, y - 135, shade);
        site.line(x - 101, y - 88, x - 179, y - 134, shade);
        for (const i of [112, 163]) site.box(x - i, y - 29 - i * 0.59, 3, 14, shade);
      }
      site.g.globalCompositeOperation = 'source-atop';
      site.box(770, 0, 572, 482, air + '42');
      near.g.save();
      near.g.imageSmoothingEnabled = false;
      near.g.drawImage(site.c, 983, 138, 388, 327);
      near.g.restore();
      for (let x = 10; x < width - 10; x += 6 + rnd(16)) {
        const h = 12 + rnd(44) + 44 * (1 + Math.sin(3 * tau * x / width));
        pine(near, x, 452 + rnd(21), h + rnd(32), shade, mid);
      }
      dryMist(276, mix(air, mid, 0.42));
    }

    // 宽盆地的阶梯采坑。回程空斗沿上弦走，重斗从低处折回机房，承索共用桅顶滑轮。
    function excavation() {
      hills(256, 43, mix(far, air, 0.47), 2.2);
      // 远岸沿全景带接回同一层开挖平台。两边采掘进度不同，平台断头露出斜裂和少量碎岩。
      for (const [y, west, east, fog] of [[213, 392, 1402, 0.59], [264, 541, 1299, 0.49],
        [329, 610, 1203, 0.33], [377, 728, 1037, 0.26]]) {
        const stone = mix(mid, air, fog), crack = mix(stone, deep, 0.09), rim = mix(stone, air, 0.33);
        for (const [edge, dir] of [[west, -1], [east, 1]]) {
          const base = dir < 0 ? 0 : width - 1, lip = edge + dir * (18 + rnd(42));
          back.taper(Math.min(base, lip), Math.max(base, lip), y,
            Math.min(base, edge) - 127, Math.max(base, edge) + 127, y + 142, stone);
          back.box(Math.min(base, lip), y, Math.abs(base - lip) + 1, 3, rim);
          for (let x = lip; (base - x) * dir > 49; x += dir * (30 + rnd(67))) {
            const k = y + 5 + rnd(28);
            back.line(x, y + 4, x - 10, k + 11, crack);
            back.box(x - 9, k, 6 + rnd(29), 2, crack);
            back.box(x - 22, k + 11, 13 + rnd(32), 2, crack);
          }
          for (let i = 0; i < 7; i++) {
            const x = lip - dir * (4 + i * 9), v = y + 8 + i * 7 + rnd(6);
            back.taper(x - 6, x + 8, v, x - 24, x + 31, v + 26, stone);
            back.box(x - 6, v, 15, 2, rim);
          }
        }
      }
      const frame = mix(mid, deep, 0.23), plate = mix(P.rust[2], air, 0.46);
      for (const x of [539, 598]) {
        near.taper(x - 8, x + 8, 208, x - 12, x + 12, 307, frame);
        near.box(x - 11, 203, 23, 7, frame);
        near.box(x - 9, 218, 19, 4, plate);
      }
      near.taper(513, 775, 266, 486, 802, 292, frame);
      near.box(498, 291, 312, 73, mid);
      for (let x = 508; x < 800; x += 17) near.box(x, 301, 11, 22, trim);
      near.box(461, 359, 437, 21, frame);
      near.box(466, 363, 426, 3, plate);
      for (let x = 506; x < 870; x += 59) {
        near.oval(x, 388, 24, 24, frame);
        near.oval(x, 388, 14, 14, mid);
        near.oval(x, 388, 7, 7, frame);
      }
      near.box(498, 405, 376, 8, frame); near.box(498, 378, 376, 4, frame);
      for (const x of [518, 644, 932, 1166, 1283]) near.line(811, 112, x, x < 700 ? 269 : 225 + (x - 815) * 14.5 / 39, frame);
      for (const x of [710, 866]) near.taper(805, 817, 112, x - 10, x + 10, 366, frame);
      for (let j = 0; j < 6; j++) {
        const a = 811 - 15 * j, b = 811 + 8 * j, y = 120 + 40 * j;
        near.line(a, y, b + 8, y + 40, frame);
        near.line(b, y, a - 15, y + 40, frame);
        near.box(a, y, b - a + 4, 4, frame);
      }
      // 桁架两缘都连到同一对链轮，空隙可以看到背后的土层。
      for (let j = 0; j <= 12; j++) {
        const x = 815 + 39 * j, y = 222 + 14.5 * j;
        if (j < 12) {
          near.line(x, y, x + 39, y + 67, frame); near.line(x, y + 52, x + 39, y + 14, frame);
          for (let k = 0; k < 6; k++) for (const dy of [0, 52]) near.line(x, y + k + dy, x + 39, y + 14.5 + k + dy, frame);
        }
        near.taper(x - 7, x + 13, y - 14, x - 11, x + 4, y, mid);
        near.taper(x - 12, x + 14, y + 58, x - 8, x + 6, y + 77, plate);
      }
      for (const [x, y, r] of [[811, 112, 14], [813, 248, 37], [1283, 422, 31]]) {
        near.oval(x, y, r, r, frame); near.oval(x, y, r - 5, r - 5, trim);
        for (let j = 0; j < 10; j++) near.line(x, y, x + Math.cos(j * tau / 10) * r, y + Math.sin(j * tau / 10) * r, frame);
        near.oval(x, y, r / 3, r / 3, frame);
      }
      near.taper(366, 897, 412, 177, 1059, 496, mid);
      // 低轮切进松土，回程斗仍悬空。坡脚的散料截住两岸交叠出的尖角。
      for (let x = 810; x < 1520; x += 18) {
        const y = 454 - 16 * Math.cos((x - 1325) / 54) + rnd(9);
        near.taper(x, x + 19, y, x - 58, x + 83, 508, mid);
      }
      dryMist(296, mix(air, mid, 0.47));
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
      if (mudLane) {
        // 林场地面留下翻起的湿泥和断续积水，窄亮边只落在远处浅洼里，不画到车道上。
        const clay = mix(wood[1], shade, 0.46), rut = mix(wood[0], deep, 0.51);
        bank(464, clay, rut, true);
        for (let i = 0; i < 43; i++) {
          const x = 72 + rnd(width - 144), y = 481 + rnd(109), w = 14 + rnd(54);
          near.oval(x, y, w, 2 + rnd(4), mix(clay, rut, 0.64));
          near.oval(x, y - 1, w * 0.85, 2, mix(clay, trim, 0.59));
          near.box(x - w * 0.6, y - 2, w * 0.7, 1, mix(clay, air, 0.48));
        }
      } else bank(464, mix(leaf, air, 0.31), mix(leaf, deep, 0.59), true);
      // 吊杆下只剩两层待装的短垛，锯房边从右端取过料。上层的每根木头仍搁在下层两根之间。
      for (const [x, rows] of [[170, [5, 4, 2]], [540, [7, 3]], [1264, [6, 5, 4, 2, 1]], [1543, [4, 3]]]) {
        for (let row = 0; row < rows.length; row++) for (let k = 0; k < rows[row]; k++) {
          const X = x + row * 12 + k * 24, y = 467 - row * 19;
          const length = 28 + (x + 7 * row + 3 * k) % 17;
          near.box(X, y - 10, length, 21, shade); near.box(X, y - 10, length, 2, mid);
          near.oval(X, y, 12, 11, dark); near.oval(X - 1, y - 1, 10, 9, mix(wood[2], air, 0.26));
          near.oval(X, y, 6, 6, mid); near.oval(X, y, 5, 5, trim); near.oval(X, y, 1, 1, shade);
        }
      }
      // 横吊一根带皮原木，吊索接到原有滑车，锯切面朝向空出来的右半垛。
      near.line(628, 391, 596, 413, shade); near.line(631, 391, 660, 413, shade);
      near.box(580, 408, 100, 15, dark); near.box(581, 409, 99, 9, mid);
      near.box(581, 410, 92, 2, trim); near.box(612, 416, 34, 1, shade);
      for (const x of [595, 659]) near.box(x, 407, 4, 17, shade);
      near.oval(680, 415, 6, 8, shade); near.oval(680, 415, 4, 6, trim);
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


    // 涉水滩的渡船和两座引桥在后岸。船影落在船底，便于与近处两洼能没过履带的真水分开。
    function crossing() {
      const haze = mix(air, P.glass[2], 0.31), water = mix(haze, P.water[1], 0.29);
      const hull = mix(deep, air, 0.33), deck = mix(hull, air, 0.32), brass = mix(wood[3], air, 0.37);
      hills(272, 23, mix(far, air, 0.49), 0.3);
      hills(318, 16, far, 2.5);
      // 柳林在远处沿对岸成团，树冠向水边低垂，中央给船的索具和烟囱留天光。
      for (const x of [84, 224, 328, 587, 1140, 1290, 1486, 1610]) {
        const color = mix(far, mid, 0.3 + rnd(36) / 100);
        for (let i = 0; i < 11; i++) {
          const X = x + rnd(173) - 86, y = 318 - rnd(42) + Math.abs(X - x) * 0.33;
          back.line(X - 6, 349, X, y, color);
          back.oval(X, y, 13 + rnd(19), 9 + rnd(13), color);
          for (let j = -16; j <= 16; j += 5) back.oval(X + j, y + 7, 3, 5 + rnd(16), color);
        }
      }
      bank(337, water, mix(water, P.water[0], 0.48), false);
      // 近带随镜头升降，堤脚和水面始终画在一起。水道向两侧展开，不再把草丛叠在车轮后。
      for (const side of [-1, 1]) {
        const end = side < 0 ? 527 : 1260, edge = side < 0 ? 0 : width;
        const abutment = end + side * 245;
        // 转到背面能看见两座栈桥的来路。堤身跨越视差带接缝，端面斜砌至桩脚。
        near.taper(Math.min(edge, abutment), Math.max(edge, abutment), 310,
          Math.min(edge, abutment - side * 32), Math.max(edge, abutment - side * 32), 350, trim);
        near.box(Math.min(edge, abutment), 307, Math.abs(edge - abutment), 5, deck);
        for (let j = 0; j < 4; j++) {
          const X = abutment + side * (20 + 29 * j);
          near.box(X - 5, 296, 10, 13, deck); near.box(X - 7, 295, 14, 3, hull);
        }
        if (side > 0) shed(abutment + 117, 311, 128, 54);
        else {
          near.box(57, 287, 117, 21, deck);
          for (let j = 0; j < 3; j++) near.taper(78 + j * 33, 85 + j * 33, 263, 58 + j * 33, 107 + j * 33, 289, deck);
        }
        for (let j = 0; j <= 5; j++) {
          const x = end + side * j * 44;
          near.box(x - 3, 307, 6, 53, deck);
          near.box(x - 3, 311, 1, 45, far);
          if (j) near.line(x, 354, x - 44 * side, 320, deck);
        }
        near.box(end + Math.min(0, side * 277) - 6, 314, 289, 7, hull);
        near.box(end + Math.min(0, side * 277) - 6, 313, 289, 2, far);
        near.line(end + 220 * side, 353, abutment, 320, deck);
        const x = end + side * 26;
        near.box(x - 4, 250, 8, 69, hull);
        near.oval(x, 248, 7, 7, hull); near.oval(x, 248, 4, 4, far);
        near.line(x, 244, x + side * 63, 312, hull);
        const ramp = end - 73 * side;
        for (let j = 0; j < 2; j++) near.line(x + j, 247, ramp + j, 332, hull);
        for (let j = 0; j < 6; j++) near.line(end, 314 + j, ramp, 331 + j, j ? hull : far);
        near.oval(end, 317, 5, 5, deck); near.oval(ramp, 334, 4, 4, hull);
        // 只在栈桥下露两段碎石浅嘴，破开横向水纹。水边的草留在退远的堤脚。
        for (let i = 0; i < 42; i++) {
          const X = end + side * (109 + rnd(263)), Y = 361 + rnd(21), r = 9 + rnd(23);
          near.oval(X, Y, r, 2 + rnd(4), rnd(2) ? trim : far);
          near.box(X - r, Y + 7 + rnd(9), r, 2, trim);
          for (let k = -4; k < 5; k++) near.line(X + k, Y, X + 3 * k, Y - 6 - rnd(13), trim);
        }
      }
      // 双头明轮渡，前后甲板能落跳板。护轮罩盖住上半片轮叶，烟囱藏在罩后。
      const x = 857, y = 342;
      near.taper(x - 213, x + 213, y, x - 183, x + 183, y + 21, hull);
      near.box(x - 212, y, 424, 3, brass);
      near.box(x - 193, y + 16, 386, 2, deck);
      for (const d of [-1, 1]) {
        const mast = x + d * 137;
        near.box(mast - 2, 241, 4, 102, hull); near.box(mast - 11, 254, 22, 3, hull);
        near.line(mast, 246, x + d * 212, 341, hull); near.line(mast, 245, x + d * 32, 326, deck);
        for (let j = 82; j <= 206; j += 14) near.box(x + d * j, 329, 2, 13, hull);
        near.box(x + (d < 0 ? -202 : 82), 329, 120, 2, hull);
        near.box(x + (d < 0 ? -111 : 46), 303, 65, 39, deck);
        near.box(x + (d < 0 ? -114 : 43), 300, 71, 5, hull);
        for (let j = 58; j < 108; j += 12) near.box(x + d * j - 4, 310, 7, 15, far);
        for (let j = 60; j < 189; j += 22) near.oval(x + d * j, 351, 3, 3, trim);
      }
      // 前侧领航室有外挑檐和向下的斜梯，后侧高烟囱由两根缆索扶住。
      near.box(x - 94, 267, 51, 33, deck);
      near.box(x - 101, 264, 65, 5, hull); near.box(x - 99, 263, 61, 2, far);
      for (let j = -90; j < -50; j += 11) near.box(x + j, 272, 9, 16, hull);
      near.box(x - 110, 293, 82, 5, hull); near.line(x - 110, 293, x - 126, 339, hull);
      for (let i = 0; i < 6; i++) near.box(x - 112 - i * 3, 296 + i * 8, 9, 2, deck);
      near.line(x + 31, 218, x - 20, 304, deck); near.line(x + 31, 218, x + 96, 302, deck);
      near.taper(x + 21, x + 40, 196, x + 18, x + 43, 313, hull);
      near.box(x + 20, 211, 22, 38, brass); near.box(x + 17, 193, 28, 7, hull);
      near.box(x + 26, 200, 3, 101, trim); plumes.push([x + 31, 192]);
      for (const [r, col] of [[59, hull], [54, deck], [50, brass], [46, hull], [42, deck]]) {
        for (let i = 0; i <= r; i++) {
          const dx = round(Math.sqrt(r * r - i * i));
          near.box(x - dx, y - i, 2 * dx + 1, 1, col);
        }
      }
      for (let j = 1; j < 12; j++) near.line(x, y, x + 45 * Math.cos(j * tau / 24), y - 45 * Math.sin(j * tau / 24), hull);
      near.oval(x, y, 14, 14, hull); near.oval(x, y, 9, 9, brass);
      near.oval(x, 364, 192, 3, mix(hull, water, 0.37));
      for (let i = 0; i < 310; i++) {
        const Y = 364 + rnd(71), X = x - 194 + rnd(363);
        near.box(X, Y, 9 + rnd(35), 1 + rnd(3), mix(rnd(4) ? hull : brass, water, (Y - 337) / 100));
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
      // 沼泥道的水面接住低云，芦洲前后都留出横向碎光，远离水车的转角也能辨出水岸。
      if (marshLane) for (let i = 0; i < 148; i++) {
        const y = 384 + rnd(185), x = rnd(width - 64);
        near.box(x, y, 8 + rnd(54), 1 + rnd(2), mix(trim, P.water[1], (y - 380) / 310));
      }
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


    // 地下河在背后接连穿过溶蚀拱厅。洞口和泉眼同属后壁，避免镜头升降时水柱脱开源头。
    function grotto() {
      const { sin, sqrt, abs } = Math;
      const rock = mix(iron[1], P.water[0], 0.64), mist = mix(P.water[3], paper[3], 0.15);
      const shade = mix(rock, mist, 0.21), face = mix(rock, mist, 0.32), shelf = mix(rock, mist, 0.41);
      const wash = mix(rock, mist, 0.57), foam = mix(rock, mist, 0.74), haze = mix(rock, mist, 0.66);
      for (let y = 0; y < 570; y += 6)
        skyBand.box(0, y, 1, 6, mix(rock, mist, 0.78 - abs(y - 385) / 602));

      // 拱肩保留厚石墩。岩皮分几层沿水蚀槽下垂，低处留出连续的蓝绿雾光。
      for (const [l, r, crown, lip] of [[0, 336, 199, 53], [336, 746, 121, 87], [746, 1338, 130, 36], [1338, width, 157, 95]]) {
        for (let x = l; x < r; x++) {
          const u = (x - l) / (r - l), a = (u - 0.5) * 2.36 + 0.03 * sin(x / 11);
          const arc = sqrt(Math.max(0, 1 - a * a));
          const y = 475 - (475 - crown) * arc + arc * (26 * sin(u * 8) + 8 * sin(u * 22) + 4 * sin(x * 0.23));
          const ribs = (1 + sin(x * 0.18) * 0.54 + sin(x * 0.57) * 0.35) * (1 + sin(x * 0.047));
          const edge = y + arc * (lip * (1 - u) + 16 * ribs);
          back.box(x, 0, 1, edge + arc * 33, wash);
          back.box(x, 0, 1, edge, shelf);
          back.box(x, 0, 1, y - arc * 9 * ribs, face);
          back.box(x, 0, 1, y - arc * (47 + 16 * ribs), shade);
        }
      }
      // 长期滴水在石脚堆出偏向一侧的流石。内层褶皱随岩体一起向下展开，端部收在浅水里。
      function flowstone(p, x, top, w, drift, foot, body, edge) {
        for (let y = top; y <= foot; y++) {
          const t = (y - top) / (foot - top), f = 0.03 + 0.53 * sqrt(t) + 0.44 * t * t * t;
          const step = Math.floor((y + x) / 17);
          const axis = x + drift * t + 5 * sin(0.061 * y + x) + 2 * sin(y * 0.23);
          const l = axis - f * (w + 12 * sin(step) + 3 * sin(y * 0.33)), r = axis + f * (w * 0.74 + 13 * sin(step * 1.71));
          p.box(l, y, r - l, 1, body);
          p.box(l, y, (r - l) * (0.22 + 0.11 * sin(t * 9 + x)), 1, edge);
          if (sin(step) > -0.7) p.box(axis + f * w * 0.22, y, 1 + 5 * f, 1, edge);
          if ((y + x) % 17 === 0 && sin(step) > 0.1) p.box(l + 3, y, 0.32 * (r - l), 1, edge);
        }
      }
      // 洞厅深处的石滩从水雾中露出，起伏周期在全景带两端闭合。
      for (let x = 0; x < width; x++) {
        const a = x * tau / width, h = 4 + 5 * (1 + sin(a * 20)) + 12 * (1 + sin(a * 6)) * (1 + sin(a * 3));
        back.box(x, 423 - h, 1, h, haze);
      }
      back.box(0, 422, width, 148, shelf);
      for (const [x, h, w, drift] of [[267, 245, 97, -11], [721, 220, 87, 46], [832, 361, 46, -19], [1386, 217, 151, 34], [1614, 340, 58, -15]])
        flowstone(back, x, h, w, drift, 426, face, shelf);

      // 裂隙出水，左侧泉瀑被中段石台劈成两股，右侧沿岩面一气落下。每股只有局部高光。
      function cascade(x, y, w, foot) {
        for (let j = 0; j < w; j++) {
          const u = j / w, v = y + round(3 * sin(u * 9) + sin(j * 1.7));
          const col = sin(u * 14) + 0.45 * sin(j * 0.8), a = x + j - w / 2;
          if (col < -0.89 && rnd(5)) continue;
          back.box(a, v, 1, foot - v, col < -0.48 ? shelf : col < 0.6 ? wash : foam);
          if (rnd(4)) back.box(a, v + 6 + rnd(foot - v - 32), 1, 8 + rnd(20), rnd(2) ? foam : wash);
        }
        for (let j = 0; j < 28; j++) back.oval(x + rnd(w + 32) - w / 2 - 16, foot - rnd(11), 5 + rnd(16), 3 + rnd(7), wash);
        back.oval(x, foot, w * 0.86, 3, foam);
      }
      for (const [x, y, w, foot, bank] of [[538, 208, 94, 317, -1], [1262, 252, 52, 425, 1]]) {
        flowstone(back, x + 126 * bank, 32, 158, -53 * bank, 423, face, shelf);
        flowstone(back, x + 33 * bank, y - 117, w + 63, -39 * bank, 423, shade, face);
        flowstone(back, x - 0.54 * w * bank, y - 16, 53, 17 * bank, 423, face, shelf);
        // 出水口藏入石檐的内角，外缘靠天然裂隙收窄。
        for (let j = -w * 0.57; j < w * 0.57; j++) {
          const v = y - 4 + sin(j / 7) * 4 + 2 * sin(j / 2);
          back.box(x + j, v - 8, 1, 26 + 4 * sin(j), shade);
          back.box(x + j, v + 3, 1, 4, shelf);
        }
        cascade(x, y, w, foot);
      }
      flowstone(back, 521, 305, 108, 16, 427, shade, face);
      back.oval(541, 319, 69, 7, face); back.oval(541, 317, 65, 3, foam);
      cascade(500, 319, 49, 425); cascade(570, 321, 36, 425);
      for (const [x, k] of [[547, 129], [1262, 73]]) {
        for (let j = 0; j < 22; j++) back.box(x - k + rnd(k * 2), 429 + rnd(28), 10 + rnd(38), 1 + rnd(2), wash);
      }
      for (let i = 0; i < 273; i++) back.box(rnd(width - 68), 425 + rnd(145), 8 + rnd(60), 1 + rnd(2), rnd(3) ? face : wash);

      // 检修道两端伸入同一层的石台。竖桩、横梁和斜撑都接到实处，灯阀周围保留透光的洞厅。
      near.box(0, 492, width, 328, face);
      for (const [x, y, spans] of [[108, 398, 6], [1184, 352, 8]]) {
        const end = x + 46 * spans;
        for (let u = x; u <= end; u += 46) {
          near.box(u, y - 13, 3, 505 - y, shade); near.box(u - 3, y + 3, 9, 7, shade);
          if (u === end) break;
          for (let j = 0; j < 3; j++) {
            near.line(u + 1 + j, y + 32, u + 22 + j, y + 5, shade);
            near.line(u + 44 + j, y + 32, u + 22 + j, y + 5, shade);
          }
          near.box(u - 2, y + 28, 7, 6, shade); near.box(u - 1, y + 8, 1, 482 - y, face);
        }
        near.box(x, y - 12, end - x, 2, shade); near.box(x - 6, y, end - x + 13, 6, shade);
        near.box(x - 6, y, end - x + 13, 1, shelf);
        flowstone(near, x - 13, y - 24, 93, 22, 498, shade, face);
        flowstone(near, end + 47, y - 78, 122, -56, 498, shade, face);
        flowstone(near, end - 16, y - 13, 74, 14, 498, face, shelf);
      }
      for (let i = 0; i < 167; i++) near.box(rnd(width - 72), 497 + rnd(88), 11 + rnd(61), 1 + rnd(2), rnd(3) ? shade : shelf);
    }

    // 峭壁两侧的运矿索道只在远处跨谷。岩台、轮架、吊斗同属一张视差带，不与实车所在的岩肩相连。
    function gorge() {
      const mist = mix(air, P.steam[2], 0.39), slate = mix(iron[2], P.glass[0], 0.31);
      const lee = mix(slate, mist, 0.31), dawn = mix(P.rust[3], mist, 0.58);
      hills(288, 43, mix(slate, mist, 0.78), 1.1);
      // 断面先放整块崖身，竖向的节理在中途汇入斜坡。高处留窄岩帽，远处的石柱在雾里连成大片。
      function spur(p, x, y, w, foot, color, saddle = false) {
        const edge = mix(color, dawn, 0.54), face = mix(color, mist, 0.17), seam = mix(color, slate, 0.32);
        const knee = round(y + (foot - y) * 0.59);
        const crest = 0.18 + rnd(48) / 100, lean = rnd(35) - 28;
        p.taper(x + 9, x + w - 9, y + 69, x - 28, x + w + 20, knee, color);
        p.taper(x - 28, x + w + 20, knee, x - w * 0.74, x + w * 1.41, foot, color);
        for (let u = 0; u < w;) {
          const a = x + u, span = Math.min(w - u, 6 + rnd(26)), b = a + span;
          const t = (u + span * 0.5) / w, fall = Math.abs(t - crest);
          const top = y + (saddle && t > 0.23 && t < 0.78 ? rnd(7) :
            rnd(19) + round(fall * w * 0.36) - (t < crest ? 7 : 0));
          const root = knee - rnd(27), dx = round(lean + 51 * (t - 0.5));
          const side = rnd(4) ? color : seam, chip = Math.min(span - 1, rnd(6));
          p.taper(a, b, top, a + dx - 8, b + dx + 5, root, side);
          p.taper(a + dx - 8, b + dx + 5, root, a + dx - 27, b + dx - 4, root + 15 + rnd(65), side);
          p.taper(a, a + span * 0.62, top, a + dx - 8, a + dx - 2, root, face);
          p.taper(a + chip, b - 1, top - chip, a - 1, b + 2, top + 2, side);
          p.line(a, top - chip, b - 1, top - 1, edge);
          if (!saddle && p === near && rnd(3)) pine(p, a + span / 3, top + 4, 10 + rnd(21), seam, color);
          for (let j = top + 4; j < root - 10; j += 9 + rnd(25)) {
            const l = a + (dx - 8) * (j - top) / (root - top);
            p.line(l, j + 3, l + 3 + rnd(span), j - 1, rnd(3) ? seam : edge);
            if (rnd(3) === 1) p.taper(l, l + 3 + rnd(8), j + 3, l - 6, l - 5, j + 19 + rnd(31), seam);
          }
          u += span;
        }
      }
      for (const [x, y, w] of [[118, 167, 152], [252, 192, 115], [598, 251, 178], [804, 199, 173],
        [951, 112, 177], [1104, 193, 169], [1352, 162, 256], [1608, 198, 109]])
        spur(back, x, y, w, 525, mix(slate, mist, 0.58));
      hills(448, 33, mix(slate, mist, 0.47), 2.6);
      // 雾层从谷底抬起，淡去山脚；下方实色托住远带的末行，镜头上下追弹时不露截面。
      const floor = mix(slate, mist, 0.63);
      for (let y = 288; y < 500; y += 4) {
        near.g.globalAlpha = (y - 288) / 212;
        near.box(0, y, width, 4, floor);
      }
      near.g.globalAlpha = 1;
      near.box(0, 500, width, 320, floor);
      for (const [x, y, w, saddle] of [[109, 275, 126], [229, 211, 141], [356, 195, 120, true], [459, 276, 108],
        [1032, 387, 184], [1167, 324, 172], [1352, 329, 129, true], [1465, 290, 122], [1562, 188, 149]])
        spur(near, x, y, w, 706, lee, saddle);
      const metal = mix(slate, lee, 0.24), brace = mix(lee, metal, 0.51);
      // 索轮塔的四角沿岩帽落脚。双缆共用垂度，吊架按缆线的同一位置垂下。
      for (const [x, y, h] of [[417, 115, 94], [1410, 271, 72]]) {
        for (const d of [-1, 1]) {
          near.taper(x + d * 8 - 2, x + d * 8 + 2, y, x + d * 24 - 3, x + d * 24 + 3, y + h, metal);
          for (let j = 0; j < 3; j++) near.line(x + d * (8 + j * 5), y + j * h / 3,
            x - d * (13 + j * 5), y + (j + 1) * h / 3, brace);
        }
        // 砌石台收进岩帽，狭窄的检修台绕过轮轴，不能在斜壁和支脚之间留天光。
        near.taper(x - 32, x + 32, y + h - 6, x - 37, x + 37, y + h + 6, brace);
        near.box(x - 35, y + h - 7, 70, 4, metal); near.box(x - 21, y + 8, 42, 5, metal);
        near.box(x - 21, y - 3, 2, 12, metal); near.box(x - 21, y - 3, 11, 2, metal);
        for (let j = 1; j <= 2; j++) near.box(x - 12 - j * 5, y + j * h / 3, 24 + j * 10, 3, brace);
        near.oval(x, y, 13, 13, metal); near.oval(x, y, 9, 9, lee);
        near.oval(x, y, 4, 4, metal);
      }
      const cable = u => 104 + 156 * u + 218 * u * (1 - u);
      for (let i = 0; i < 993; i += 3) {
        const h = cable(i / 993);
        near.box(417 + i, h, 3, 3, brace); near.box(417 + i, h + 6, 3, 2, lee);
      }
      for (const u of [0.1, 0.33, 0.59, 0.77, 0.91]) {
        const x = round(417 + u * 993), y = round(cable(u));
        near.box(x - 5, y - 2, 11, 4, metal); near.box(x - 1, y, 3, 14, metal);
        for (const d of [-1, 1]) near.line(x, y + 12, x + d * 9, y + 20, metal);
        near.taper(x - 13, x + 13, y + 19, x - 8, x + 8, y + 32, metal);
        near.box(x - 8, y + 21, 13, 7, brace);
      }
      // 山腰的薄云遮掉崖脚，避开卷扬轮和吊斗。靠画布边缘的雾丝在另一端接回。
      for (let y = 362; y < 727; y += 5) {
        near.g.globalAlpha = Math.min(0.88, (y - 362) / 320);
        near.box(0, y, width, 5, floor);
      }
      near.g.globalAlpha = 0.88;
      near.box(0, 727, width, 93, floor);
      near.g.globalAlpha = 0.14;
      for (let j = 0; j < 92; j++) {
        const x = rnd(width), y = 414 + rnd(275), w = 34 + rnd(165), h = 2 + rnd(11);
        near.oval(x, y, w, h, mist);
        if (x < w || x + w >= width) near.oval(x + (x < w ? width : -width), y, w, h, mist);
      }
      near.g.globalAlpha = 1;
    }

    // 对面山腰的石拱桥标出谷宽和铁路的去向，桥下空隙能看到河面。近处钢桁梁在地形层独立绘制。
    function valley() {
      hills(263, 54, mix(far, air, 0.39), 0.5);
      for (const [x, y, w] of [[67, 218, 260], [376, 312, 196], [1128, 277, 298], [1476, 175, 245]])
        bluff(back, x, y, w, 270, far);
      hills(362, 57, mid, 1.2);
      for (let x = 0; x < width; x += 7 + rnd(12)) {
        const y = 400 + Math.sin(x * tau * 2 / width) * 41;
        pine(back, x, y, 16 + rnd(53), mid, trim);
      }
      bank(506, trim, mix(deep, mid, 0.3), false);
      const pier = mix(mid, deep, 0.25);
      for (let x = 0; x < width; x += 128) {
        near.box(x, 321, 16, 208, pier); near.box(x, 344, 3, 166, trim);
        for (let j = 0; j < 112; j++) {
          const h = 15 + 78 * (1 - Math.sqrt(1 - ((j - 56) / 56) ** 2));
          near.box(x + 16 + j, 328, 1, h, pier);
          near.box(x + 16 + j, 327 + h, 1, 8, shade);
        }
        near.box(x - 3, 409, 22, 6, shade);
      }
      near.box(0, 318, width, 12, shade); near.box(0, 317, width, 2, trim);
      // 背光的列车有连续的轮组、锅炉、烟箱与分节车厢，尺度明显小于正面载具。
      for (let x = 623; x < 940; x += 63) {
        near.box(x, 291, 58, 20, shade); near.box(x - 2, 287, 62, 5, pier);
        for (let a = 0; a < 5; a++) near.box(x + 4 + 11 * a, 294, 6, 9, trim);
        for (const dx of [9, 19, 43, 51]) near.oval(x + dx, 313, 4, 4, shade);
      }
      near.box(939, 279, 30, 33, shade); near.box(935, 276, 37, 5, pier);
      near.box(952, 284, 10, 10, trim); near.box(966, 289, 48, 21, shade);
      near.box(998, 274, 9, 17, shade); near.box(996, 272, 13, 5, shade); plumes.push([1002, 270]);
      for (const x of [951, 972, 991, 1006]) near.oval(x, 310, 7, 7, shade);
      for (let x = 0; x < width; x += 6) {
        const y = 317 + 295 * Math.sin(Math.PI * x / width) ** 2;
        near.box(x, y, 6, 820 - y, dark);
        if (x % 18 === 0) pine(near, x, y + 24, 42 + rnd(114), dark, shade);
      }
    }

    // 卷扬塔固定在世界中的配重正后方。两层斜撑穿过轮毂，在实体横梁处收绳，远近移动都不会漂开。
    function winch() {
      const cap = ter.works.gates[0].pieces.at(-1), x = round((cap.x0 + cap.x1) / 2), y = round(cap.y0);
      const a = sheet(1120, 1120), X = 560, Y = 294;
      const edge = mix(dark, air, 0.28), rim = mix(wood[4], air, 0.38), soot = mix(deep, mid, 0.26);
      for (const dir of [-1, 1]) {
        const foot = X + dir * 442;
        a.taper(X - 73, X + 73, Y, foot - 93, foot + 93, 1119, soot);
        a.taper(X - 62, X - 36, Y, foot - 79, foot - 51, 1119, edge);
        for (let j = 0; j < 8; j++) {
          const h = 340 + j * 98, cx = X + dir * (h - Y) * 0.535;
          a.box(cx - 86, h, 172, 15, dark); a.box(cx - 86, h, 172, 3, trim);
          for (let u = -72; u < 78; u += 23) a.box(cx + u, h + 6, 4, 4, edge);
        }
        for (const rope of [58, 72]) {
          a.box(X + dir * rope, Y, 5, 508 - Y, soot); a.box(X + dir * rope, Y, 1, 508 - Y, trim);
          for (let j = 419; j < 503; j += 17) a.box(X + dir * rope - 2, j, 9, 6, dark);
        }
      }
      for (let j = 0; j < 48; j++) {
        const u = j * tau / 48;
        a.box(X + 181 * Math.cos(u) - 11, Y + 181 * Math.sin(u) - 11, 22, 22, soot);
      }
      for (const [r, col] of [[181, soot], [173, edge], [166, dark], [151, trim], [147, soot], [134, mid]]) a.oval(X, Y, r, r, col);
      for (let j = 0; j < 16; j++) {
        const u = j * tau / 16, dx = Math.cos(u), dy = Math.sin(u);
        for (let v = -10; v <= 10; v++)
          a.line(X - v * dy, Y + v * dx, X + 145 * dx - v * dy, Y + 145 * dy + v * dx, v < -6 ? trim : soot);
        a.oval(X + 159 * dx, Y + 159 * dy, 5, 5, rim);
      }
      for (const [r, col] of [[64, soot], [57, edge], [44, dark], [32, rim], [26, soot], [15, mid]]) a.oval(X, Y, r, r, col);
      a.box(287, 486, 546, 19, dark); a.box(285, 482, 550, 4, edge);
      for (let i = 298; i < 837; i += 29) a.box(i, 463, 3, 20, dark);
      a.box(287, 463, 546, 3, dark);
      return ctx => ctx.drawImage(a.c, x - X, y - 505);
    }

    if (cave) grotto();
    else atmosphere();
    // 新场复用天空、云雾和两条视差带。只有真实悬臂、桥架等随战斗坐标投影。
    const gauntlet = ter.def.gauntlet === true;
    const scene = { width, back, near, skyBand, rnd, plumes, hills, mix, sheet, gauntlet };
    const place = SA.TerrainLondonArt?.make(ter, scene, sheet) || SA.TerrainPlaces?.make(key, scene);
    if (place) place.draw();
    else if (kind === 'spur') observatory();
    else if (kind === 'basin') excavation();
    else if (kind === 'escarpment') gorge();
    else if (railway) valley();
    else if (forest) logging();
    else if (works) foundry();
    else if (winter) canal();
    else if (key === 'ford') crossing();
    else if (fen) marsh();
    else if (!cave) quarry();
    const structure = kind === 'hoist' ? winch() : place?.structure;
    const tone = !original && (gauntlet ? courseDistance[key] : distance[key]);
    if (tone) for (const band of [back, near]) {
      const { g, c } = band;
      g.save();
      g.globalCompositeOperation = 'source-atop';
      g.globalAlpha = band === near ? tone[2] : tone[2] + 0.09;
      g.fillStyle = band === near ? tone[1] : tone[0];
      g.fillRect(0, 0, c.width, c.height);
      g.restore();
    }

    // 雾汽只在烟囱口活动，预画少量透明纹理。时间由战斗视图提供，暂停和减少动态效果时不再推进。
    const steam = [];
    if (plumes.length) for (let j = 0; j < 9; j++) {
      const a = sheet(59, 33);
      a.oval(29, 16, 8 + 2 * j, 6 + j, mix(air, P.steam[1], 0.47));
      steam.push(a.c);
    }
    function machinery(ctx, frame, left, right) {
      for (const r of rotors) {
        const im = r.frames[frame % r.frames.length], c = (im.width - 1) / 2;
        if (r.x + c < left || r.x - c > right) continue;
        ctx.drawImage(im, r.x - c, r.y - c);
      }
      // 烟片宽 59，最远顺风移动 71。相邻面只露一角时，仍保留从界外飘进来的烟尾。
      for (const [px, py] of plumes) {
        if (px + 101 < left || px - 29 > right) continue;
        for (let i = 0; i < 7; i++) {
          const u = ((frame + i * 7 + px) % 49) / 49;
          ctx.globalAlpha = 0.52 * (1 - u);
          ctx.drawImage(steam[Math.floor(u * 9)], px + round(71 * u * u) - 29, py - 16 - round(72 * u));
        }
      }
      ctx.globalAlpha = 1;
    }

    // 样机只接收两条独立景带与动作画笔。近处桥架、落物和真实钟摆仍然跟随原战斗坐标。
    if (study) study.prepare(back.c, near.c, skyBand.c);
    function animate(ctx, time, left, right) {
      machinery(ctx, Math.floor(time * 10), left, right);
      if (place?.animate) {
        if (tone) ctx.globalAlpha = 1 - tone[2];
        place.animate(ctx, time, left, right);
        ctx.globalAlpha = 1;
      }
    }

    // 全景带按场心投影，四个面在同一张图上各移四分之一幅。取模后再补一幅，负坐标亦无漏底。
    // 车架升降和高抛只轻微影响河岸高度，真正的路沿、脚底和投影由同一台战斗相机控制。
    function paint(ctx, cam, face, time) {
      const center = cam.x + cam.w / 2 - 640, bands = study?.active && study.bands();
      const dy = round(Math.max(-58, Math.min(69, ((648 - cam.y) * cam.z - 648) * 0.32)));
      // 拼接点取整到设备像素。只取整逻辑横坐标时，两幅图各覆盖半个像素，叠起来仍会透出底色。
      const pixels = ctx.canvas.width, period = round(width * pixels / 1280), scale = period / width;
      ctx.imageSmoothingEnabled = false;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(bands ? bands.sky : skyBand.c, 0, 0, pixels, round(570 * scale));
      for (const strip of [back, near]) {
        const close = strip === near, y = close ? dy : 0;
        const travel = place?.scroll ? time * place.scroll[+close] : 0;
        const start = round(pixels / 2 - period / 2 - (center * (close ? 0.42 : 0.12) + travel) * scale - face * period / 4);
        for (let x = (start % period + period) % period - period; x < pixels; x += period) {
          if (x + period <= 0) continue;
          ctx.setTransform(scale, 0, 0, scale, x, round(y * scale));
          if (!close && !face && !cave && !place?.overcast) ctx.drawImage(sun.c, (works ? 1134 : forest ? 864 : winter ? 1038 : kind === 'basin' ? 1274 : 552) - 112, winter ? 45 : 84);
          ctx.drawImage(bands ? (close ? bands.near : bands.back) : strip.c, 0, 0);
          if (close) {
            // 用本块已经取整的实际原点反推可见列，两端各多留两列，避免缩绘时擦过镜头边界。
            const left = -x / scale - 2, right = (pixels - x) / scale + 2;
            if (bands) study.motion(ctx, time, left, right, animate);
            else animate(ctx, time, left, right);
          }
        }
      }
    }
    return { paint, structure, fx: { shadow: winter ? 0.39 : 0.49, vig: works ? 0.32 : 0.23 } };
  }
  return { make };
})();
