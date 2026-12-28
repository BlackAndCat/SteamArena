// 伦敦两图的视差带只承载建筑轮廓。落脚面、扣木与钟摆使用本局世界坐标和实际碰撞尺寸。
window.SA = window.SA || {};
SA.TerrainLondonArt = (() => {
  const { pen, brass, steel } = SA.TerrainMachinery;
  const { sin, cos, round, PI } = Math, tau = 2 * PI;

  // 场外用 256 列的平段反复拼接。场内把同一节距均分为整跨，首尾与平段连续；
  // 只换算石缝、铆板和梁的位置，阶沿与拱心仍按原图纸取样。
  function bay(x, len) {
    const spans = round((len + 1) / 256);
    return (x * spans % (len + 1)) * 256 / (len + 1);
  }

  // 横砌石块只分大面，灰缝在墙身上断续露出。行列取全场坐标，分块重叠处也能咬合。
  const blocks = ['#39414a', '#41464d', '#3d444d', '#393f48', '#41474e', '#3c424b', '#3b424c'];
  function ashlar(lx, x, top, H, put, gy, len) {
    const u = x % 832 - 416, edge = Math.abs(u), course = round(bay(x, len));
    // 一座尖拱由两段椭圆合成。拱脚以下按直柱算，曲面与竖面共用同一套石线脚。
    // 两端平接段高度不变，只续墙面，不能从缓存块的起点再生一扇拱。
    const foot = round(gy(x - u)) + 414;
    const radius = gy(x - 416) !== gy(x + 416) ? 450 ** 2 - (edge + 124) ** 2 : -1;
    for (let y = top; y < H; y++) {
      const rise = Math.max(0, foot - y) * 450 / 296;
      const inset = (radius - rise * rise) / 900;
      let c;
      if (inset < 0) {
        const row = Math.floor(y / 52), a = (course + row * 61) % 256, col = Math.floor(a / 128);
        c = blocks[(col * 3 + row * 2) % blocks.length];
        // 路沿不描边，横缝和竖缝都在踏面下方收住，留出完整的阶梯侧影。
        if (y - top > 32 && ((y % 52 < 2 && col) || (a % 128 < 2 && row % 3))) c = '#333b45';
      } else {
        // 深券只在拱顶嵌入三块楔石，拱脚由横向挑出的柱头承接。腹内留暗。
        c = inset < 5 ? '#605f5b' : inset < 23 ? '#494c50' : inset < 29 ? '#262e39'
          : inset < 41 ? '#353d47' : inset < 56 ? '#252c37' : '#202733';
        if (edge < 94 && inset < 23) {
          const joint = edge + inset * 0.32;
          c = joint < 32 ? '#70695e' : joint < 36 || joint > 93 ? '#343945' : '#565655';
        }
        if (edge > 271 && y >= foot - 16 && y < foot + 17)
          c = y < foot - 10 ? '#656058' : y < foot + 8 ? '#484b4f' : '#2c323c';
      }
      put(lx, y, c);
    }
  }

  // 钟桥只在真实承重点压一条磨亮的轨面。横梁下用宽跨三角桁架，桥下传动从空隙透出。
  function deck(lx, x, top, H, put, len) {
    const u = round(Math.abs(bay(x, len) - 128)), y = round(28 + u * 0.69);
    function bar(a, b, color) {
      for (let d = a; d <= b; d++) put(lx, top + d, color);
    }
    bar(0, 3, '#d5bd8c'); bar(4, 28, '#202631'); bar(6, 20, '#404852');
    bar(y - 3, y + 12, '#1b202a'); bar(y, y + 7, '#535155');
    bar(y, y + 2, '#82715e');
    bar(114, 129, '#202631'); bar(115, 120, '#495059');
    if (u > 105) bar(130, H - top - 1, u > 119 ? '#3c4048' : '#222934');
    // 只在上下弦受力处压一块切角铆板，梁跨中间保持透空。
    const upper = u < 24, v = upper ? u : 128 - u;
    if (v < 24) {
      const t = upper ? 5 : 95, cut = Math.max(0, v - 13);
      bar(t + cut, t + 37 - cut, '#232932');
      bar(t + cut + 3, t + 31 - cut, '#575458');
      bar(t + cut + 3, t + cut + 5, '#86745f');
      if (Math.abs(v - 10) <= 3) {
        bar(t + 14, t + 22, '#292c36'); bar(t + 14, t + 18, '#b4976b');
      }
    }
  }

  // 河岸受晨雾遮蔽，远处只画屋脊的大轮廓。用两层视差和窄色阶交代距离，
  // 不在战斗画布上做模糊，避免连带软化车辆、阶沿或炮弹。
  function tower(scene) {
    const { width, back: b, near: n, skyBand, rnd, mix, plumes } = scene;
    const slate = '#596d77', wall = '#89918e', shade = '#6d7d81', glass = '#536871', trim = '#b1ab98';

    // 窗洞用一整片背光色，保留拱尖和朝阳一侧的窗棂。
    function windowBay(x, y, r, h) {
      n.taper(x, x, y, x - r, x + r, y + 2 * r, glass);
      n.box(x - r, y + 2 * r, 2 * r + 1, h - 2 * r, glass);
      n.box(x - r + 2, y + 2 * r, r - 3, h - 2 * r, '#c0ac85');
      n.box(x + 2, y + 2 * r, r - 4, h - 2 * r, '#828c89');
      n.box(x - 1, y + r, 3, h - r, shade);
      if (r > 15) {
        for (const d of [-1, 1]) n.oval(x + d * 8, y + 31, 5, 5, '#c3ad81');
        n.oval(x, y + 19, 5, 5, '#b7a484');
        n.box(x - r, y + h - 7, 2 * r, 7, shade);
      }
    }
    function turret(x, y, w, h) {
      n.box(x - w, y, 2 * w, 820 - y, shade);
      n.box(x - w, y, w * 1.24, 820 - y, wall);
      n.taper(x, x, y - h, x - w - 5, x + w + 5, y, slate);
      n.taper(x, x, y - h, x - w - 5, x + 3, y, '#839192');
      n.box(x - w, y, 4, 820 - y, trim);
      n.box(x + w - 5, y, 4, 820 - y, slate);
      for (const k of [0.48, 0.8]) {
        const r = (w + 5) * k;
        n.box(x - r, y - h * (1 - k), 2 * r, 3, '#65777b');
      }
      n.box(x - 1, y - h - 13, 3, 15, slate);
      n.oval(x, y - h - 6, 3, 3, '#ac9d81');
      for (let v = y; v < 654; v += 154) {
        n.box(x - w - 4, v, 2 * w + 8, 8, slate);
        n.box(x - w - 4, v, 2 * w + 8, 2, trim);
        for (const d of [-1, 1]) windowBay(x + d * w * 0.4, v + 27, w * 0.21, 83);
      }
    }
    function draw() {
      // 天光和水面都留在同一组灰蓝与淡麦色之间，逆光只落在雾里。
      b.g.clearRect(0, 0, width, 570);
      for (let y = 0; y < 570; y += 6) skyBand.box(0, y, 1, 6, mix('#758f9c', '#e4cba4', Math.min(y / 352, 1)));
      for (let i = 0; i < 18; i++) {
        const x = 124 + rnd(width - 248), y = 65 + rnd(195);
        b.oval(x, y, 50 + rnd(74), 3 + rnd(7), '#f8e6c52d');
        b.oval(x + 27, y - 9, 27 + rnd(35), 7 + rnd(6), '#f8e6c51b');
      }
      for (let i = 0; i < 92; i++) {
        const x = rnd(width), h = 21 + rnd(88), w = 20 + rnd(45), y = 407 - h;
        const c = i < 60 ? '#b9b8ab' : '#a7afaa';
        b.box(x, y, w, h, c);
        b.taper(x + 10, x + w - 10, y - 14, x - 1, x + w, y, c);
        if (i > 60 && i % 3 === 0)
          for (let j = 4; j < w - 5; j += 10) b.box(x + j, y + 7, 5, 9, '#d2bf9d');
        if (i % 7 === 1) {
          b.taper(x, x + 9, y - 67, x - 5, x + 13, y, c);
          b.box(x - 3, y - 67, 15, 5, c);
        }
      }
      b.box(0, 407, width, 163, '#b6b9ae');
      for (let x = 0; x < width; x += 224) {
        b.box(x - 10, 398, 20, 62, '#9ba6a4');
        for (let j = 0; j < 224; j++)
          b.box(x + j, 393, 1, 12 + 38 * (1 - Math.sqrt(1 - ((j - 112) / 112) ** 2)), '#9ba6a4');
      }
      for (let i = 0; i < 95; i++) b.box(rnd(width), 431 + rnd(133), 24 + rnd(157), 3, '#ebe0c533');
      for (let y = 496; y < 820; y += 6)
        n.box(0, y, width, 6, mix('#b6b9ae', '#7e9096', Math.min(1, (y - 496) / 250)));

      // 工厂留在拱腹后，烟道落入屋脊，烟羽跟着烟口移动。
      for (const [x, y] of [[1008, 326], [1065, 266], [1302, 311]]) {
        n.taper(x - 7, x + 7, y, x - 16, x + 16, 566, '#8d8e86');
        n.taper(x - 7, x - 3, y, x - 16, x - 9, 566, '#afa58e');
        n.box(x - 10, y, 20, 8, '#737e7d'); plumes.push([x, y]);
      }
      for (const [x, w] of [[943, 185], [1244, 135]]) {
        n.box(x, 551, w, 269, shade);
        n.taper(x + 20, x + w - 26, 530, x - 4, x + w + 4, 552, slate);
      }
      // 飞扶壁向下接到两端石塔，取消贴着阶道的栏杆与第二条斜线。
      for (const [x, y, dir] of [[625, 112, 1], [628, 112, -1], [1402, 213, -1]]) {
        for (let j = 0; j < 271; j++) {
          const v = y + 111 + j * 0.68, arch = v + 22 + 130 * (1 - Math.sqrt(1 - (j / 271) ** 2));
          n.box(x + j * dir, v, 1, arch - v, wall);
          n.box(x + j * dir, v - 5, 1, 6, shade);
          n.box(x + j * dir, arch - 6, 1, 13, shade);
        }
        if (x === 1402) {
          turret(1133, 350, 29, 122);
          turret(1402, 294, 49, 166);
        } else turret(x + 273 * dir, y + 245, 24, 108);
      }
      // 高侧开局留出双塔尖上方的天光，塔基仍延至视差带底端。
      n.box(497, 188, 246, 632, wall);
      for (const y of [188, 424, 660]) {
        n.box(497, y, 246, 12, shade);
        n.box(497, y, 246, 3, trim);
        for (const x of [566, 622, 678]) {
          windowBay(x, y + 32, 21, 169);
          n.box(x - 21, y + 116, 43, 4, shade);
        }
      }
      for (let x = 501; x < 743; x += 32) n.box(x, 174, 18, 14, wall);
      for (const x of [500, 744]) turret(x, 178, 34, 86);
      // 越接近水线，雾层越厚。宽色带只烘入中景，不盖住近处的可交互物。
      for (let j = 0; j < 46; j++) n.box(0, 176 + j * 14, width, 14, '#d2d0bc' + (8 + round(j * 2.5)).toString(16).padStart(2, '0'));
    }
    return { draw, overcast: true };
  }

  // 传动轮与钟盘分开运动。旧铜色只沿轮缘和辐条一侧露出，不逐齿描亮。
  function gear(sheet, teeth) {
    const r = teeth * 5, w = r + 10, a = sheet(2 * w, 2 * w);
    const iron = '#35323b', edge = '#a5845d', side = '#65524a';
    a.g.translate(w, w);
    for (let i = 0; i < teeth; i++) {
      a.g.save(); a.g.rotate(i * tau / teeth);
      a.box(-7, -r - 5, 14, 15, iron);
      a.g.restore();
    }
    a.oval(0, 0, r - 5, r - 5, iron);
    a.oval(0, 0, r - 9, r - 9, edge);
    a.oval(0, 0, r - 14, r - 14, side);
    a.oval(0, 0, r - 24, r - 24, iron);
    a.g.globalCompositeOperation = 'destination-out';
    a.oval(0, 0, r - 29, r - 29, iron);
    a.g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 6; i++) {
      a.g.save(); a.g.rotate(i * tau / 6);
      a.taper(-16, 16, 0, -12, 12, r - 24, iron);
      a.taper(-11, 11, 0, -9, 9, r - 23, side);
      a.box(-9, 0, 4, r - 24, edge);
      a.oval(0, r - 17, 6, 6, iron); a.oval(0, r - 19, 3, 3, edge);
      a.g.restore();
    }
    for (const [size, color] of [[43, iron], [34, edge], [27, side], [16, iron]]) a.oval(0, 0, size, size, color);
    return a.c;
  }

  // 单扇彩窗保留十二道铅条、时标与长短针。窗外的散射光比铜摆暗，铸铁架之间留出一整片交战区域。
  function dial(scene) {
    const { width, near: n, back: b, mix } = scene, g = b.g;
    const ink = '#514c58', metal = '#705952', rim = '#927459', glass = '#dec18c';
    b.box(0, 0, width, 570, '#504952');
    for (let x = 0; x < width; x += 112) b.box(x + 8, 0, 85, 570, '#5b5055');
    g.save(); g.translate(width / 2 - 62, 186);
    for (const [r, c] of [[441, '#49434d'], [411, metal], [398, ink], [376, rim], [360, glass],
      [305, metal], [296, '#b4926a'], [282, rim], [276, '#d2b27f'], [163, '#dfc18d']]) b.oval(0, 0, r, r, c);
    for (let i = 0; i < 12; i++) {
      g.save(); g.rotate(i * tau / 12);
      b.box(-7, -359, 14, 50, ink);
      for (let j = 1; j < 5; j++) {
        g.save(); g.rotate(j * tau / 60); b.box(-2, -359, 4, 14, rim); g.restore();
      }
      // 相邻两瓣只共用一根铅条。菱窗两半分别取背光和透光色，内环接到指针轴座。
      b.box(-3, -294, 6, 285, rim);
      b.line(-66, -265, 0, -58, '#b29168'); b.line(66, -265, 0, -58, '#b29168');
      b.taper(0, 0, -274, -29, 29, -214, rim);
      b.taper(-29, 29, -214, 0, 0, -154, rim);
      const c = i % 2 ? '#839787' : '#b77b56';
      b.taper(0, 0, -261, -22, 22, -214, c);
      b.taper(-22, 22, -214, 0, 0, -168, c);
      const light = i % 2 ? '#abba95' : '#d59862';
      b.taper(0, 0, -261, -22, 0, -214, light);
      b.taper(-22, 0, -214, 0, 0, -168, light);
      g.restore();
    }
    for (const [angle, len] of [[-0.94, 196], [1.1, 298]]) {
      g.save(); g.rotate(angle);
      b.taper(0, 0, -len, -16, 16, -len + 47, ink);
      b.box(-7, -len + 39, 15, len + 13, ink);
      b.oval(0, 51, 14, 14, ink); g.restore();
    }
    for (const [r, c] of [[42, ink], [36, '#bf925d'], [30, metal], [20, ink], [11, rim]])
      b.oval(0, 0, r, r, c);
    g.restore();
    // 近侧机架用冷灰面。桥面高度附近降低反差，桥下才逐步落入暗井。
    for (let y = 330; y < 820; y += 5) {
      n.box(0, y, width, 5, y < 490 ? '#746965' + round((y - 330) * 1.59).toString(16).padStart(2, '0')
        : mix('#746965', '#343743', Math.min(1, (y - 490) / 228)));
    }
    for (const x of [128, 420, 1372, 1664]) {
      n.box(x - 39, 0, 78, 820, '#423f49');
      n.box(x - 32, 0, 14, 820, '#655e62');
      n.box(x - 19, 0, 4, 820, '#877367');
      for (let y = 60; y < 640; y += 228) {
        n.box(x - 45, y, 90, 20, '#383843');
        n.box(x - 45, y, 90, 4, '#816d5b');
      }
    }
    for (const [x, w] of [[483, 62], [565, 14], [840, 93], [948, 27]])
      n.taper(x, x + w, 0, x + 238, x + 238 + w, 595, '#f6d39b10');
  }

  // 实心雕花摆盘。金属亮暗按盘面法线和向左上方的窗光计算，拱叶由一瓣镜像装配成环。
  function bob(sheet, r) {
    const tile = sheet(2 * r + 2, 2 * r + 2), g = tile.g, a = pen(g), c = r + 1;
    const colors = ['#2d2024', '#503026', '#6d4026', '#854c28', '#a2622b', '#b97734', '#cc9242',
      '#e3ac53', '#f3c56e', '#ffe096', '#fff1c2'];
    g.translate(c, c);
    for (let j = -r; j <= r; j++) {
      const span = Math.floor(Math.sqrt(r * r - j * j));
      for (let i = -span; i <= span; i++) {
        const d = Math.hypot(i, j), depth = r - d, light = -(0.66 * i + 0.75 * j) / (d || 1);
        const bevel = depth < 4 ? 0 : depth < 10 ? 6 + 4 * light : depth < 17 ? 4 - 3 * light :
          depth < 21 ? 2 : depth < 41 ? 5 + 2 * light : depth < 47 ? 6 - 3 * light :
          depth < 52 ? 1 : depth < 59 ? 6 + 3 * light : depth < 122 ? 3 + light : 5 + 3 * light;
        const grain = 0.23 * sin(2.46 * d) + 0.24 * sin(i * 4.85 + j * 3.3);
        tile.box(i, j, 1, 1, colors[Math.min(10, round(bevel + grain))]);
      }
    }
    for (let i = 0; i < 12; i++) {
      g.save(); g.rotate(i * tau / 12);
      tile.box(-1, -r + 20, 2, 23, colors[2]);
      tile.oval(0, -r + 30, 6, 6, colors[1]); tile.oval(0, -r + 29, 4, 4, colors[7]);
      tile.box(-2, -r + 32, 4, 1, colors[4]); tile.box(-2, -r + 32 - 6, 3, 1, colors[10]);
      if (!(i % 2)) {
        // 双卷叶沿铸造凹槽压出阴影，外圈留一线高光。
        for (const d of [-1, 1]) {
          for (let j = 0; j < 124; j++) {
            const angle = j * 0.053, rad = 25 - j * 0.171;
            const x = d * (16 + rad * sin(angle)), y = -122 + rad * cos(angle);
            tile.oval(x, y + 3, 4, 4, colors[1]); tile.oval(x, y, 3, 3, colors[6]);
            tile.box(x - 1, y - 2, 2, 2, colors[8]);
          }
        }
        tile.taper(0, 0, -154, -8, 8, -129, colors[9]);
        tile.taper(-8, 8, -129, 0, 0, -88, colors[5]); tile.box(-1, -145, 2, 56, colors[2]);
      }
      g.restore();
    }
    for (const [size, k] of [[95, 1], [91, 8], [88, 4], [84, 2], [76, 6], [74, 1], [62, 0], [55, 7], [50, 3]])
      tile.oval(0, 0, size, size, colors[k]);
    for (let i = 0; i < 6; i++) a.bolt(68 * cos(tau * i / 6), 68 * sin(tau * i / 6));
    for (let j = 48; j > 0; j--) {
      const u = 1 - j / 48;
      tile.oval(-u * 17, -u * 18, j, j, colors[round(3 + 7 * Math.sqrt(u))]);
    }
    return tile.c;
  }

  // 远轮与桥下传动各烘一次。锤杆绕真实支点转动，摆盘表面与规则圆同半径，前景不再另画第二个摆锤。
  function clock(ter, scene, sheet) {
    const work = ter.works.clock, disc = bob(sheet, work.radius), top = ter.at(ter.bounds.left);
    const large = gear(sheet, 48), small = gear(sheet, 28);
    // 两轴相距 380。沿斜向连心线把大轮齿顶对准小轮齿槽，初始角与后续反转共用齿数比。
    const phase = Math.atan2(-228, 304) * (1 + 48 / 28) + PI / 28;
    function wheel(g, tile, x, y, a) {
      g.save(); g.translate(round(x), round(y)); g.rotate(a);
      g.drawImage(tile, -tile.width / 2, -tile.height / 2); g.restore();
    }
    function animate(g, t) {
      const a = t * 0.062;
      g.save(); g.globalAlpha = 0.64;
      for (const x of [274, 1322]) {
        wheel(g, large, x, 478, a); wheel(g, small, x + 304, 250, -a * 48 / 28 + phase);
      }
      // 铜尘只在窗光里缓慢下沉，避开桥面与弹道附近的高亮短线。
      for (let i = 0; i < 23; i++) {
        const u = (i * 0.381966 + t * 0.039) % 1;
        g.fillStyle = '#ffe3a987';
        g.fillRect(round(487 + i * 227 % 465 + 165 * u + sin(i + t) * 8), round(u * 408), 2, 2);
      }
      g.restore();
    }
    function structure(g, t) {
      const { ox, oy, current, length, half } = work, a = t * -0.09;
      // 轮齿始终藏在桥腹里，避免向上穿过桥沿，让人误判为脚下障碍。
      g.save(); g.globalAlpha = 0.48;
      for (let x = ox - 1140; x <= ox + 1140; x += 760) {
        wheel(g, large, x, top + 326, a);
        wheel(g, small, x + 380, top + 326, -a * 48 / 28 + PI / 28);
      }
      g.restore();
      g.save(); g.translate(ox, oy); g.rotate(-current.angle);
      const p = pen(g);
      p.box(-half, 0, 2 * half, length, brass[0]);
      for (const [x, w, k] of [[-10, 19, 3], [-9, 3, 5], [-3, 5, 1], [6, 2, 4]])
        p.box(x, 0, w, length, brass[k]);
      for (let y = length - work.radius - 20; y > 0; y -= 102) {
        p.plate(-half, y, 2 * half, 17, brass);
        p.bolt(0, y + 9, steel);
      }
      g.drawImage(disc, -disc.width / 2, length - disc.height / 2);
      g.restore();
    }
    return { draw: () => dial(scene), animate, structure, overcast: true };
  }

  // 木扣未断时把原木托高五像素。松脱后用相同的端面和木纹转动，便于追踪下一个落点。
  function log(a, r, locked) {
    for (const [size, color] of [[r, '#271a1d'], [r - 2, '#b87942'], [r - 4, '#633a27'], [r - 5, '#d89a56'], [3, '#693f2c']])
      a.oval(0, 0, size, size, color);
    a.rod(2, 2, 7, 6, 2, '#382527');
    if (locked) {
      a.plate(-r, r - 1, 2 * r, 6, steel);
      for (const d of [-1, 1]) a.rod(d * (r - 2), 3, d * (r - 4), r + 2, 4, steel[1]);
    }
  }

  // 三类滚落物用同一批位置和自转角，轮廓落在各自碰撞半径内。弹壳背面的余焰不参与判定。
  function rolling(a, ter, t) {
    for (const p of ter.works.stairs.rolling) {
      const { x, y, r, angle, kind } = p;
      a.oval(x, ter.at(x), r, 2, '#15182188');
      if (kind === 'shell') for (let i = 0; i < 5; i++)
        a.oval(x - i * 3, y - i * 2 + sin(24 * t + i) * 2, 5 - i, 5 - i, i < 2 ? '#ffba42' : '#df5925a0');
      a.g.save(); a.g.translate(round(x), round(y)); a.g.rotate(angle);
      if (kind === 'trunk') log(a, r, false);
      else if (kind === 'shell') {
        a.box(-4, -4, 8, 9, brass[0]); a.box(-3, -4, 5, 7, brass[4]); a.box(-4, 1, 8, 2, '#fff2aa');
      } else {
        a.plate(-6, -5, 12, 10); a.bolt(1, -1, brass);
      }
      a.g.restore();
    }
  }
  function make(ter, scene, sheet) {
    if (ter.works?.stairs) return tower(scene);
    if (ter.works?.clock) return clock(ter, scene, sheet);
  }
  return { make, ashlar, deck, rolling, log };
})();
