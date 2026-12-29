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

  // 贴近白塔的外墙仰看。用同一面墙向塔角两侧投影，远端的窗列和垛口逐渐缩短。
  // 透视、砌石和空气色都在建场时烘入中景，镜头移动时只贴原有的视差带。
  function tower(scene, sheet) {
    const { width, back: b, near: n, skyBand, rnd, mix } = scene;
    const light = '#e0cba3', stone = '#b9b59f', grey = '#879393', shade = '#657681', deep = '#505f6d';

    // 大片石灰岩只在局部断开灰缝。砌块大小不一，墙面明暗仍服从整座建筑。
    function masonry(a, top) {
      for (let y = top; y < a.c.height; y += 30) {
        for (let x = -rnd(65); x < a.c.width;) {
          const w = 42 + rnd(75);
          if (rnd(4)) a.box(x, y, w - 1, 29, ['#fff3ce14', '#625d5410', '#6469670a'][rnd(3)]);
          if (!rnd(6)) a.box(x, y, w, 2, '#766f641c');
          x += w;
        }
      }
    }

    // 诺曼式圆拱深窗。厚外券包住一对窄窗，窗台下留一片完整的投影。
    function windows(a, x, y, sill = light) {
      function arch(cx, cy, r, base, color) {
        a.oval(cx, cy, r, r, color);
        a.box(cx - r, cy, 2 * r + 1, base - cy, color);
      }
      const base = y + 136;
      arch(x, y, 86, base, light); arch(x - 3, y + 2, 82, base, '#a49f8d');
      arch(x, y, 68, base, shade); arch(x - 5, y, 60, base, '#798585');
      for (const d of [-30, 30]) {
        arch(x + d, y + 14, 27, base, '#b6af96');
        arch(x + d, y + 15, 22, base, deep);
        arch(x + d - 4, y + 21, 15, base - 5, '#697980');
        if (rnd(3)) a.box(x + d - 15, y + 21, 7, 99, '#cfae78');
        a.box(x + d - 21, y + 56, 43, 6, deep);
      }
      a.oval(x, y - 25, 13, 13, '#a29f92'); a.oval(x, y - 25, 9, 9, deep);
      for (const d of [-75, 75]) {
        a.box(x + d - 13, y - 4, 27, 12, light);
        a.box(x + d - 13, y + 8, 27, 6, grey);
      }
      a.box(x - 91, base, 183, 11, sill); a.box(x - 91, base + 11, 183, 12, grey);
    }
    // 透视投影会多次取相邻的单列。先截一段窄图，避免每列都让画布后端复制整张塔墙。
    // 转向时也按原列号选段。用覆盖模式保留窗外的透明区域，不让前一段的垛口留在天空中。
    function project(a) {
      const w = 32, h = a.c.height, band = sheet(w, h);
      let start = -w;
      band.g.globalCompositeOperation = 'copy';
      return (x, col, y, height) => {
        if (col < start || col >= start + w) {
          start = col - col % w;
          band.g.drawImage(a.c, -start, 0);
        }
        n.g.drawImage(band.c, col - start, 0, 1, h, x, y, 1, height);
      };
    }

    function keep() {
      const a = sheet(1280, 880);
      a.box(0, 72, 1280, 808, stone);
      for (let x = 0; x < 1280; x += 104) {
        a.box(x, 16, 67, 57, stone); a.box(x, 16, 13, 57, grey);
        a.box(x - 2, 12, 71, 8, light); a.box(x + 32, 34, 7, 31, shade);
        a.box(x + 24, 43, 23, 5, shade);
      }
      masonry(a, 72);
      for (const y of [101, 457]) {
        a.box(0, y, 1280, 31, '#8e958e'); a.box(0, y, 1280, 8, light);
        a.box(0, y + 18, 1280, 7, '#737f82');
        for (let x = 158; x < 1280; x += 296) windows(a, x, y + 141);
      }
      // 扶壁背光侧压在窗间，向下加宽。石灰岩的浅面留在右手一侧。
      for (let x = 10; x < 1280; x += 296) {
        a.taper(x - 33, x, 135, x - 110, x, 880, '#68767c60');
        a.box(x - 25, 128, 50, 752, '#a29f91'); a.box(x - 10, 128, 37, 752, '#d0c2a1');
        for (let y = 152; y < 880; y += 76) a.box(x - 11, y, 39, 30, '#dfcdac');
      }
      // 保持近处塔角与圆塔对齐。背光墙从远角绕过图带末端接回左侧，转到背面也有连续的墙身。
      n.g.imageSmoothingEnabled = false;
      const drawColumn = project(a), corner = 572, lit = 1120, rear = corner + lit;
      for (let x = 0; x < width; x++) {
        const d = x - corner - (x >= rear ? width : 0), u = Math.abs(d) / (d < 0 ? width - lit : lit);
        // 第十二个垛口的压石到 1212，扶壁到 1221。取齿间空隙合拢，避免将半枚箭眼拼到远角。
        const k = 1 - u * 0.34, col = Math.floor(1228 * u * 0.66 / k);
        drawColumn(x, col, round(38 + 206 * u), round(880 * k));
      }
      n.g.globalCompositeOperation = 'source-atop';
      n.box(0, 0, corner, 820, '#435f7470');
      n.box(rear, 0, width - rear, 820, '#435f7470');
      n.g.globalCompositeOperation = 'source-over';
    }

    // 白塔的铅皮葱顶、石垛和深挑檐。最近的圆塔伸出画幅，远角方塔保留完整顶饰作为尺度参照。
    function turret(x, y, size, roundWall) {
      const a = sheet(452, 1140), cx = 226;
      a.box(cx - 4, 7, 8, 102, shade); a.oval(cx, 21, 10, 10, '#d6b270');
      a.box(cx - 45, 41, 91, 5, shade); a.taper(cx + 14, cx + 31, 30, cx + 28, cx + 48, 56, '#ba9666');
      for (let j = 0; j <= 164; j++) {
        const t = j / 164, r = round(12 + 181 * t * t * (3 - 2 * t) + 9 * Math.sin(2 * PI * t));
        a.box(cx - r, 73 + j, 2 * r, 1, deep);
        a.box(cx - r * 0.54, 73 + j, 1.42 * r, 1, shade);
        a.box(cx + r * 0.18, 73 + j, 0.5 * r, 1, grey);
        for (const f of [-0.78, -0.26, 0.18, 0.69]) a.box(cx + f * r, 73 + j, 4, 1, '#95a09a');
      }
      a.box(22, 237, 408, 903, stone);
      for (let j = 0; j < 6; j++) {
        const u = j * 76;
        a.box(u, 194, 58, 54, stone); a.box(u, 194, 12, 50, grey);
        a.box(u, 194, 58, 7, light);
      }
      a.box(0, 241, 452, 48, '#c2b99e'); a.box(0, 282, 452, 22, shade);
      a.box(0, 277, 452, 6, light);
      for (let i = 14; i < 450; i += 47) {
        a.taper(i, i + 28, 292, i + 4, i + 23, 321, '#9d9c8e');
        a.box(i + 12, 292, 15, 23, stone);
      }
      for (const v of [457, 819]) {
        // 圆塔窗台在起步平台后面。上沿用墙面石色，避免亮弧从履带下伸成另一条路。
        windows(a, cx, v, roundWall ? stone : light);
        for (const u of [76, 376]) {
          a.box(u - 9, v - 32, 21, 106, grey); a.box(u - 8, v - 30, 13, 102, deep);
          a.box(u - 26, v + 4, 50, 11, deep);
        }
        a.box(22, v + 197, 408, 22, grey); a.box(22, v + 193, 408, 9, light);
      }
      // 用柱面压缩边缘的石列，檐口朝上弯。方塔则在转角处分出两个大明暗面。
      a.g.globalCompositeOperation = 'source-atop';
      masonry(a, 325);
      a.box(0, 0, roundWall ? 121 : 142, 1140, '#425b748a');
      if (roundWall) {
        a.box(0, 0, 64, 1140, '#3d586c50'); a.box(121, 0, 49, 1140, '#435d752e');
        a.box(322, 0, 70, 1140, '#ffe2a929');
      }
      const r = round(226 * size), drawColumn = project(a);
      for (let i = -r; i < r; i++) {
        const u = i / r, arc = roundWall ? 1 - u * u : 1 - Math.abs(u + 0.36);
        const col = cx + Math.floor(225 * (roundWall ? Math.asin(u) * 2 / PI : u));
        drawColumn(x + i, col, y - round(arc * r * 0.16), round(size * 1140));
      }
    }
    function draw() {
      b.g.clearRect(0, 0, width, 570);
      for (let y = 0; y < 570; y += 6) skyBand.box(0, y, 1, 6, mix('#7c98aa', '#ffe0aa', Math.min(1, y / 260)));
      for (let i = 0; i < 20; i++) b.oval(145 + rnd(width - 290), 36 + rnd(184), 35 + rnd(105), 4 + rnd(9), '#fff0d031');
      for (let y = 364; y < 570; y += 8) b.box(0, y, width, 8, mix('#dfcca8', '#9ba6a2', Math.min(1, (y - 364) / 185)));
      n.box(0, 452, width, 368, '#9ba6a2');
      keep();
      turret(180, 78, 0.67, false);
      turret(1488, 54, 0.7, false);
      turret(564, -172, 1.03, true);
      // 墙根接住河雾，车顶附近收窄明暗范围。雾在后景内结束，不扫到踏面、木扣和车身。
      for (let y = 0; y < 820; y += 8) {
        n.g.globalAlpha = 0.075 + 0.57 * Math.min(1, Math.max(0, (y - 174) / 472));
        n.box(0, y, width, 8, '#bac2bc');
      }
      n.g.globalAlpha = 1;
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
    // 铜盘底色有近十五万个实色点，先将十一阶铜色拆成通道，再把整张底图一次交给画布。
    // 像素写入不随画笔平移，手动加上盘心偏移。圆外保留透明，卷叶和铆钉仍按原次序压上去。
    const base = g.createImageData(tile.c.width, tile.c.height);
    const pixels = new Uint32Array(base.data.buffer, base.data.byteOffset, base.width * base.height);
    const palette = colors.map(hex => {
      const n = parseInt(hex.slice(1), 16);
      return new Uint32Array(Uint8ClampedArray.of(n >> 16, n >> 8 & 255, n & 255, 255).buffer)[0];
    });
    for (let j = -r; j <= r; j++) {
      const span = Math.floor(Math.sqrt(r * r - j * j));
      for (let i = -span; i <= span; i++) {
        const d = Math.hypot(i, j), depth = r - d, light = -(0.66 * i + 0.75 * j) / (d || 1);
        const bevel = depth < 4 ? 0 : depth < 10 ? 6 + 4 * light : depth < 17 ? 4 - 3 * light :
          depth < 21 ? 2 : depth < 41 ? 5 + 2 * light : depth < 47 ? 6 - 3 * light :
          depth < 52 ? 1 : depth < 59 ? 6 + 3 * light : depth < 122 ? 3 + light : 5 + 3 * light;
        const grain = 0.23 * sin(2.46 * d) + 0.24 * sin(i * 4.85 + j * 3.3);
        pixels[(j + c) * base.width + i + c] = palette[Math.min(10, round(bevel + grain))];
      }
    }
    g.putImageData(base, 0, 0);
    g.translate(c, c);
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
      g.fillStyle = '#ffe3a987';
      for (let i = 0; i < 23; i++) {
        const u = (i * 0.381966 + t * 0.039) % 1;
        g.fillRect(round(487 + i * 227 % 465 + 165 * u + sin(i + t) * 8), round(u * 408), 2, 2);
      }
      g.restore();
    }
    function structure(g, t, cam, shx = 0, shy = 0) {
      const { ox, oy, current, length, half } = work, a = t * -0.09;
      // 镜头取整与世界缓冲各有少量外沿。把本帧震动反投回去，场外和转角远景也沿用同一组界限。
      // 独立画笔预览没有相机，仍画完整剖面。
      const left = cam ? cam.x - shx - 8 : -Infinity, right = cam ? cam.x + cam.w - shx + 8 : Infinity;
      const ceiling = cam ? cam.y - shy - 8 : -Infinity, bottom = cam ? cam.y + cam.h - shy + 8 : Infinity;
      // 轮齿始终藏在桥腹里，避免向上穿过桥沿，让人误判为脚下障碍。
      const y = top + 326, big = large.width / 2, little = small.width / 2;
      if (bottom >= y - big && ceiling <= y + big) {
        g.save(); g.globalAlpha = 0.48;
        for (let x = ox - 1140; x <= ox + 1140; x += 760) {
          if (x + big >= left && x - big <= right) wheel(g, large, x, y, a);
          if (bottom >= y - little && ceiling <= y + little && x + 380 + little >= left && x + 380 - little <= right)
            wheel(g, small, x + 380, y, -a * 48 / 28 + PI / 28);
        }
        g.restore();
      }
      // 摆盘出画时杆身仍可能横过屏幕，必须把悬点和盘心一并纳入包围框。
      const r = disc.width / 2;
      if (current.y + r < ceiling || Math.min(ox - half, current.x - r) > right ||
          Math.max(ox + half, current.x + r) < left) return;
      g.save(); g.translate(ox, oy); g.rotate(-current.angle);
      const p = pen(g);
      p.box(-half, 0, 2 * half, length, brass[0]);
      for (const [x, w, k] of [[-10, 19, 3], [-9, 3, 5], [-3, 5, 1], [6, 2, 4]])
        p.box(x, 0, w, length, brass[k]);
      for (let y = length - work.radius - 20; y > 0; y -= 102) {
        // 铆板宽 26、高 17，旋转后四角和螺帽都在距板心 16 像素内。往悬点走只会更高。
        const cx = ox + (y + 9) * current.sin, cy = oy + (y + 9) * current.cos;
        if (cy + 16 < ceiling) break;
        if (cx + 16 < left || cx - 16 > right || cy - 16 > bottom) continue;
        p.plate(-half, y, 2 * half, 17, brass);
        p.bolt(0, y + 9, steel);
      }
      if (current.x + r >= left && current.x - r <= right && current.y - r <= bottom)
        g.drawImage(disc, -r, length - r);
      g.restore();
    }
    return { draw: () => dial(scene), animate, structure, overcast: true };
  }

  // 木扣和滚木共用同一张端面。以像素中心取偶数直径的木纹，固定的右沿不被裁掉，转动时也不偏心。
  let endGrain;
  function log(a, r, locked) {
    if (!endGrain || endGrain.width !== 2 * r) {
      endGrain = document.createElement('canvas');
      endGrain.width = endGrain.height = 2 * r;
      const p = pen(endGrain.getContext('2d'));
      for (const [size, color] of [[r, '#271a1d'], [r - 2, '#d69451'], [r - 4, '#673721'], [r - 5, '#ebb367'], [3, '#864326']])
        for (let y = -size; y < size; y++) {
          const half = round(Math.sqrt(size * size - (y + 0.5) ** 2));
          p.box(r - half, r + y, 2 * half, 1, color);
        }
      // 端面的一道径向裂缝随木料转过，远镜头也能从明暗变化辨认滚动方向。
      p.rod(r + 1, r + 1, r + 7, r + 5, 3, '#382527');
      p.rod(r - 6, r - 5, r - 3, r - 7, 2, '#ffdc92');
    }
    a.g.drawImage(endGrain, -r, -r);
    if (locked) {
      a.plate(-r, r - 1, 2 * r, 6, steel);
      for (const x of [-r, r - 4]) {
        a.box(x, 1, 4, r + 1, steel[0]);
        a.box(x + 1, 2, 2, r - 4, steel[4]);
      }
    }
  }

  // 三类滚落物用同一批位置和自转角，轮廓落在各自碰撞半径内。弹壳背面的余焰不参与判定。
  function rolling(a, ter, t) {
    const stairs = ter.works.stairs;
    // 实弹在机关步之后打断木扣时，底座已移除。只在松脱位置补画木料，下一步由滚动实体接手。
    for (const p of stairs.locks) if (p.hp <= 0) {
      const r = (p.x1 - p.x0) / 2;
      a.g.save(); a.g.translate(p.x0 + r, p.y0 + r);
      log(a, r, false);
      a.g.restore();
    }
    for (const p of stairs.rolling) {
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
    if (ter.works?.stairs) return tower(scene, sheet);
    if (ter.works?.clock) return clock(ter, scene, sheet);
  }
  return { make, ashlar, deck, rolling, log };
})();
