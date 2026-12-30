// 新场的远景天际线、近景主建筑和有生命的物件分开绘制。二维画布只存当前一座场所，两岸共用。
window.SA = window.SA || {};
SA.TerrainPlaces = (() => {
  const sin = Math.sin, cos = Math.cos, round = Math.round;
  const { pen, plume } = SA.TerrainMachinery;
  // 视差带以中央为轴。主建筑只放在中央一处，两端用低矮建筑自然接续。
  function sky(s, high, low) {
    for (let i = 0; i < 570; i += 6) s.skyBand.box(0, i, 1, 6, s.mix(high, low, Math.min(1, i / 347)));
  }
  function banner(a, x, y, t, width, h, wind, base = '#a04d42') {
    for (let i = 0; i < h; i++) {
      const u = i / h, f = sin(t * 3 - 7 * u + x), X = x + u * (wind + 5 * f), Y = y + i;
      const w = width - 4 * u;
      a.box(X, Y, w, 1, base);
      a.box(X + 5 + 2 * u * f, Y, w * 0.17, 1, '#481e2a54');
      a.box(X + 2, Y, 1, 1, '#ddac65'); a.box(X + w - 3, Y, 1, 1, '#ddac65');
      if (i > h - 7 && i < h - 4) a.box(X, Y, w, 1, '#ebc683');
    }
  }
  // 铜绿卧狮。鬃毛、前爪与卷尾按朝向镜像，石座的受光面始终在左边。
  function lion(a, x, y, d) {
    const dark = '#394844', green = '#536d62', edge = '#8e9a76';
    const oval = (u, v, w, h, c) => a.oval(x + u * d, y + v, w, h, c);
    oval(0, -18, 53, 17, dark); oval(-24, -24, 25, 17, green);
    oval(-25, -28, 17, 10, edge); oval(-19, -20, 20, 10, green);
    for (let i = 0; i < 34; i++) oval(-41 - 18 * cos(i * 0.13), -9 - 9 * sin(i * 0.13), 2, 2, dark);
    oval(11, -20, 32, 16, green); oval(20, -22, 16, 20, green);
    for (let k = 0; k < 2; k++) {
      oval(38 + k * 7, -6 + k * 3, 21, 6, dark);
      oval(43 + k * 7, -9 + k * 3, 14, 3, edge);
    }
    oval(28, -41, 22, 25, dark);
    for (let i = 0; i < 13; i++) oval(29 + 16 * cos(i * 0.49), -42 + 18 * sin(i * 0.49), 7, 9, i < 6 ? dark : green);
    oval(30, -63, 4, 6, green); oval(39, -48, 12, 14, green); oval(41, -55, 9, 4, edge);
    oval(48, -45, 10, 6, green); oval(54, -48, 5, 3, dark); oval(44, -52, 3, 1, dark);
    a.rod(x + 38 * d, y - 38, x + 53 * d, y - 39, 2, dark);
    for (let i = -3; i <= 3; i++) a.rod(x + (23 + i * 3) * d, y - 48,
      x + (20 + i * 4) * d, y - 34 + i, 2, '#6f8060');
  }
  function parade(s) {
    const { width, back: b, near: n, rnd } = s, mid = width / 2;
    const pale = '#f2ede0', shadow = '#6f7478', body = '#d1ccc1', rim = '#fffdf0';
    function draw() {
      sky(s, '#7196a7', '#f7e6c5');
      // 远处穹顶和尖塔通过拱廊的空处露出。柱身不用纯白，以免和炮烟抢亮度。
      for (let i = 0; i < width; i += 52) {
        const y = 266 + rnd(52);
        b.box(i, y, 54, 174, '#aca497'); b.box(i, y, 54, 6, '#c5b59d');
        for (let j = i + 7; j < i + 48; j += 15) b.box(j, y + 13, 7, 25, '#978f84');
      }
      for (const x of [173, mid, width - 173]) {
        const y = x === mid ? 170 : 226;
        b.oval(x, y + 44, 86, 102, '#828d81'); b.oval(x - 19, y + 43, 59, 101, '#a2a994');
        for (let j = -4; j <= 4; j++) for (let i = 0; i < 79; i++)
          b.box(x + j * 20 * Math.sqrt(1 - (i / 80) ** 2), y + 20 - i, 3, 1, '#6f857b');
        b.box(x - 16, y - 78, 32, 32, '#87968c'); b.box(x - 20, y - 78, 40, 4, '#657a72');
        b.taper(x, x, y - 114, x - 20, x + 20, y - 78, '#76877b');
        b.oval(x, y - 116, 4, 4, '#dbb56b'); b.box(x - 92, y + 14, 184, 145, '#c6b99e');
        for (let u = -81; u < 88; u += 18) b.box(x + u, y + 28, 8, 45, '#998f7f');
      }
      b.box(0, 369, width, 210, body);
      n.box(0, 443, width, 380, shadow);
      for (let i = 0; i < 9; i++) {
        n.box(0, 438 + i * 10, width, 6, i > 4 ? '#a59680' : body);
        n.box(0, 438 + i * 10, width, 2, pale);
      }
      for (let j = 0; j < 14; j++) {
        const x = 64 + j * 128;
        n.box(x - 64, 198, 128, 236, shadow); n.oval(x, 268, 48, 55, '#8f8678');
        n.box(x - 48, 268, 97, 166, '#8f8678'); n.oval(x, 278, 43, 52, '#afa58e');
        n.box(x - 43, 278, 87, 156, '#afa58e');
        for (const u of [-28, -7, 14]) n.box(x + u, 296, 12, 116, '#8d887c');
        n.box(x - 64, 302, 128, 5, '#a49981');
        for (const u of [-48, 48]) {
          const X = x + u;
          n.box(X - 13, 211, 28, 218, '#706d67'); n.box(X - 14, 211, 22, 218, body);
          for (let i = -13; i < 8; i += 4) n.box(X + i, 222, 2, 191, i < 0 ? pale : '#9e9383');
          for (const [dy, w] of [[207,22],[216,18],[413,17],[422,22],[431,24]]) {
            n.box(X - w, dy, w * 2, 8, body); n.box(X - w, dy, w * 2, 2, rim);
            n.box(X - w, dy + 6, w * 2, 2, shadow);
          }
        }
      }
      n.box(0, 169, width, 41, body);
      for (let u = 4; u < width; u += 12) n.box(u, 178, 7, 11, shadow);
      for (const y of [168,174,190,198,206]) { n.box(0, y, width, 2, pale); n.box(0, y + 2, width, 2, shadow); }
      for (const x of [mid - 380, mid + 380]) {
        n.taper(x, x, 81, x - 214, x + 214, 168, shadow);
        n.taper(x, x, 92, x - 183, x + 183, 164, body);
        for (let i = -3; i <= 3; i++) n.oval(x + i * 24, 144, 12, 25 - Math.abs(i) * 4, '#9c917a');
        for (const d of [-1, 1]) n.line(x, 81, x + d * 214, 168, rim);
      }
      const a = pen(n.g);
      for (const side of [-1,1]) {
        const x = mid + 252 * side;
        n.box(x - 63, 448, 126, 43, '#807b79'); n.box(x - 60, 449, 114, 34, '#e3ded2');
        n.box(x - 68, 441, 136, 9, rim); n.box(x - 70, 482, 140, 9, '#ede7db');
        lion(a, x, 440, -side);
      }
      // 三层水盘的背唇先铺入全景带，水帘和盘沿留待逐帧覆盖。
      for (const [y, w] of [[476,151],[413,83],[351,44]]) {
        n.taper(mid - w, mid + w, y, mid - w * 0.53, mid + w * 0.53, y + 21, '#887f6c');
        n.oval(mid, y, w, w * 0.09, '#d9caab'); n.oval(mid, y, w - 5, w * 0.075, '#699792');
        n.taper(mid - 10, mid + 10, y - 58, mid - 28, mid + 28, y, '#77857a');
        n.box(mid - 7, y - 56, 4, 50, '#afb8a3');
      }
      for (const x of [182, 636, 1156, 1610]) {
        a.rod(x, 153, x, 327, 4, '#726a52'); a.oval(x, 151, 4, 6, '#c79d58');
        a.rod(x - 23, 232, x + 23, 232, 4, '#9b7d50');
      }
      // 薄雾中的逆光束宽窄错开，不盖住战斗层。
      for (const [x, w] of [[270,34],[331,135],[985,66],[1100,21],[1550,170]]) {
        n.taper(x, x + w, 0, x - 305, x + w - 220, 537, '#fff5cc20');
      }
    }
    function animate(g, t, left, right) {
      const a = pen(g);
      // 旗布从横杆左侧 18 像素开始，尾端顺风最多再伸 22 像素，同时收窄 4 像素。
      for (const x of [182,636,1156,1610]) {
        if (x + 38 < left || x - 19 > right) continue;
        banner(a, x - 18, 233, t, 37, 117, 17);
      }
      for (const [y, w] of [[476,151],[413,83],[351,44]]) {
        // 水弧从盘心向外展开，落水涟漪再占左右各六列。换面时保留刚伸进画幅的弧尾。
        if (mid + w < left || mid - w > right) continue;
        for (let i = 0; i < 10; i++) {
          const d = (i % 2 ? 1 : -1), r = (0.46 + (i >> 1) * 0.1) * w;
          const end = mid + d * r;
          if (Math.max(end, mid) + 7 < left || Math.min(end, mid) - 7 > right) continue;
          g.fillStyle = '#ebf2df9e';
          for (let j = 0; j < 24; j++) {
            const u = (j / 24 + t * 0.74 + i * 0.71) % 1;
            g.fillRect(round(mid + d * r * u), round(y - (1 - u) * (53 + u * 136)), 2, 3);
          }
          a.oval(end, y + 2 * sin(i + t * 5), 6, 1, '#ebf2df');
        }
      }
    }
    return { draw, animate };
  }

  // 军港中央留出航道。弯臂吊和船台压在后岸，船壳沿龙骨收起，炮线与正在断裂的砖券前不悬货箱。
  function cutwater(s) {
    const { width, near: n, back: b, plumes, rnd } = s, a = pen(n.g);
    const dark = '#313940', face = '#50575a', edge = '#928b79', quay = '#686867';
    // 弯臂由一列变截面的铆接铁箱组成。两侧蒙皮随同一条中线转弯，主索越过头轮再垂落。
    function crane() {
      const x = 326, y = 301;
      n.taper(x - 70, x + 70, y - 57, x - 97, x + 97, y + 46, face);
      n.box(x - 76, y - 64, 152, 13, dark); n.box(x - 76, y - 65, 152, 3, edge);
      for (let j = -2; j <= 2; j++) {
        n.oval(x + 28 * j, y - 21, 9, 9, dark); n.box(x + 28 * j - 9, y - 21, 19, 59, dark);
      }
      // 内外弧逐行铺实，再沿角度分段铆接。先画完整蒙皮，斜板接头就不会擦伤相邻铁箱。
      const cx = x + 310, cy = y - 60;
      for (const [r, h, col] of [[361, 188, dark], [353, 182, face]]) {
        for (let v = 0; v <= h; v++) {
          const outer = round(r * Math.sqrt(1 - (v / h) ** 2));
          const inner = round((620 - r) * Math.sqrt(Math.max(0, 1 - (v / (344 - h)) ** 2)));
          n.box(cx - outer, cy - v, outer - inner + 1, 1, col);
        }
      }
      for (let j = 0; j <= 90; j++) {
        const u = j * Math.PI / 180, dx = cos(u), dy = sin(u);
        if (j % 12 === 0) a.rod(cx - 360 * dx, cy - 186 * dy, cx - 260 * dx, cy - 157 * dy, 5, dark);
        if (j % 2 === 0) {
          n.box(cx - 357 * dx, cy - 185 * dy, 3, 2, edge);
          n.box(cx - 262 * dx, cy - 158 * dy, 3, 2, edge);
        }
      }
      for (const [X, Y, r] of [[x - 17, 203, 26], [x + 310, 69, 23], [x + 320, 151, 11]]) {
        n.oval(X, Y, r, r, dark); n.oval(X, Y, r - 5, r - 5, edge); n.oval(X, Y, r - 9, r - 9, face);
        n.oval(X, Y, 4, 4, dark);
      }
      a.rod(x + 333, 69, x + 330, 152, 2, dark); a.rod(x + 303, 87, x + 310, 152, 2, dark);
      a.rod(x + 320, 158, x + 320, 170, 5, dark);
      for (let j = 0; j <= 24; j++) n.box(x + 318 + 11 * sin(j * 0.18), 178 - 9 * cos(j * 0.18), 5, 5, dark);
    }
    // 右岸船台从半铺板的船首逐跨过渡到透空的肋骨。船首后退到外围，给近处四足的脚和炮口留出亮水。
    function slipway() {
      const x = 1530, top = j => 164 + round(j * 2.7 - j * j * 0.66);
      // 龙骨托在斜木墩上。肋骨一直伸到舷缘，未封的空隙里露出右侧库房。
      for (let j = -6; j <= 6; j++) {
        const X = x + j * 33, y = 304 - 0.81 * j * j, h = top(j);
        a.rod(X, y - 14, X - 19, 331, 8, face); a.rod(X, y - 16, X + 21, 331, 6, quay);
        a.rod(X, y, X + j * 6, h, 7, face);
        a.rod(X + 3, y, X + j * 6 + 3, h, 2, edge);
        if (j < 6) {
          a.rod(X + j * 6, h, X + j * 6 + 39, top(j + 1), 6, face);
          a.rod(X + j * 6, h + 23, X + j * 6 + 39, top(j + 1) + 23, 3, quay);
        }
      }
      // 船壳在艏柱处向上翻起，铁板逐带露出底下的红丹底漆。
      for (let j = -247; j <= 219; j++) {
        const u = j / 247, y = round(309 - 133 * u ** 8);
        const t = Math.max(0, Math.min(1, (j + 170) / 200)), lip = round(140 + 23 * u + 103 * t);
        n.box(x + j, lip, 1, y - lip, j < -203 ? '#696c69' : face); n.box(x + j, lip, 1, 4, edge);
        if (lip + 24 < y - 31) n.box(x + j, lip + 18, 1, 4, '#656968');
        if (j % 49 === 0) n.box(x + j, lip + 4, 2, y - lip - 36, '#6c6b64');
        n.box(x + j, y - 28, 1, 28, '#804d38'); n.box(x + j, y - 32, 1, 5, dark);
        if (j % 16 === 0) n.box(x + j, lip + 7, 2, 2, edge);
      }
      // 锚链从导链孔穿出，斜收进艏侧的承座，链眼和锚爪下保留投影。
      for (let j = -169; j < -81; j += 25) {
        const h = 163 + (j + 169) * 0.53;
        n.oval(x + j, h, 7, 7, edge); n.oval(x + j, h, 5, 5, dark);
      }
      n.oval(x - 214, 160, 13, 11, edge); n.oval(x - 214, 160, 10, 8, dark);
      for (let j = 0; j < 5; j++) {
        const X = x - 214 + j * 3, Y = 161 + 5 * j;
        n.oval(X, Y, j % 2 ? 3 : 5, 5, dark); n.oval(X, Y, 1, 2, edge);
      }
      for (const [dx, dy, col] of [[4, 3, '#3e4548'], [0, 0, '#343d45']]) {
        const X = x - 202 + dx, Y = 181 + dy;
        a.rod(X, Y, X + 35, Y + 41, 8, col); a.rod(X + 8, Y + 49, X + 35, Y + 41, 8, col);
        a.rod(X + 35, Y + 41, X + 45, Y + 16, 8, col);
        n.taper(X + 39, X + 41, Y + 10, X + 36, X + 52, Y + 21, col);
        n.taper(X + 1, X + 17, Y + 42, X + 8, X + 13, Y + 55, col);
      }
      a.rod(x - 204, 181, x - 171, 221, 2, edge);
    }
    function draw() {
      sky(s, '#5b7888', '#d1c3a5');
      s.hills(295, 26, '#a69a85', 1.3);
      // 码头后面是成组的仓库和高低错落的干船坞，屋脊之间透出远山。
      for (let x = 0; x < width; ) {
        const y = 233 + rnd(31), w = 59 + rnd(92), wall = rnd(2) ? '#918678' : '#9e9280';
        b.box(x, y, w, 178, wall);
        if (w > 97) {
          for (let j = 0; j < 3; j++) {
            const X = x + j * w / 3;
            b.taper(X, X + 4, y - 21, X, X + w / 3, y, '#867b70');
          }
        } else {
          b.taper(x + 13, x + w - 26, y - 19, x - 2, x + w + 2, y, '#81796f');
          b.box(x + 18, y - 37 - rnd(23), 9, 42, '#81796f');
        }
        for (let j = 9; j < w - 12; j += 22) {
          b.oval(x + j + 6, y + 17, 6, 6, '#b0a187'); b.box(x + j, y + 17, 13, 26, '#b0a187');
        }
        x += w + rnd(16);
      }
      // 水岸上下跟镜头移动，窗脚下渐隐。屋脊始终高过视差带上移后的最高水面。
      for (let y = 269; y < 412; y += 4) {
        b.g.globalAlpha = Math.min(0.82, (y - 269) / 94);
        b.box(0, y, width, 4, '#a69a85');
      }
      b.g.globalAlpha = 1;
      // 航道只作浅色反光，不用横穿缺口的整条暗带冒充沉没水位。
      for (let y = 325; y < 820; y += 5) n.box(0, y, width, 5, s.mix('#91a09c', '#435d66', Math.min(1, (y - 325) / 323)));
      for (let i = 0; i < 820; i++) n.box(rnd(width), 327 + rnd(266), rnd(37) + 4, 1 + rnd(2), i % 2 ? '#dbd6a831' : '#30445324');
      crane(); slipway();
      for (const [l, r] of [[0, 498], [1188, width]]) {
        n.box(l, 330, r - l, 24, quay); n.box(l, 329, r - l, 4, face);
        for (let x = l + 8; x < r; x += 32) n.box(x, 326, 8, 32, face);
        for (let i = 0; i < 153; i++) n.box(l + rnd(r - l - 22), 354 + rnd(33), 9 + rnd(18), 2, '#4d5c594a');
      }
      // 留一艘低矮的拖船驶在堤外。锅炉和缆桩的暗色只在船体之上，露出两岸车脚后的亮水。
      const x = 791, y = 341;
      n.taper(x - 99, x + 119, y - 23, x - 83, x + 93, y, face);
      n.box(x - 99, y - 23, 218, 3, edge);
      n.box(x - 57, y - 49, 98, 26, quay); n.box(x + 1, y - 66, 39, 23, face);
      n.box(x - 4, y - 68, 49, 4, face);
      for (let j = 5; j <= 31; j += 9) n.box(x + j, y - 61, 6, 10, '#b3a58a');
      n.box(x - 38, y - 90, 16, 44, face); n.box(x - 38, y - 82, 16, 11, '#985b3c');
      n.box(x - 41, y - 93, 22, 5, face); plumes.push([x - 30, y - 94]);
      a.rod(x + 62, y - 25, x + 62, y - 106, 3, face);
      n.line(x + 62, y - 100, x + 106, y - 22, face); n.line(x + 62, y - 97, x - 13, y - 46, quay);
      for (let i = 0; i < 70; i++) n.box(x - 93 + rnd(166), y + rnd(18), 5 + rnd(32), 2, '#41495153');
    }
    return { draw };
  }

  // 烟团沿用机械画笔的风偏、相位和消散曲线。每种烟只预画一片最大椭圆，缩放时仍按整数落点贴图。
  function smokeBrush(s, spread, color) {
    const w = spread + 2, h = round(w * 0.73), stamp = s.sheet(w * 2 + 1, h * 2 + 1);
    // 浮灰外缘留出软边，在缓存里叠完，不让连续的圆环压住钟铃。
    for (const [u, v, a, b, alpha] of [[0, 0, 1, 0.8, 0.22], [-0.23, 0.09, 0.62, 0.78, 0.28],
      [0.18, -0.14, 0.69, 0.86, 0.27], [0, 0.16, 0.55, 0.52, 0.39]]) {
      stamp.g.globalAlpha = alpha;
      stamp.oval(w + u * w, h + v * h, a * w, b * h, color);
    }
    return g => ({
      g, oval(x, y, rx, ry) {
        const a = round(rx), b = round(ry);
        g.drawImage(stamp.c, round(x) - a, round(y) - b, 2 * a + 1, 2 * b + 1);
      },
    });
  }

  // 战壕后方只留一处炸开的长堂，拱窗透出天光。真正能缠车的铁丝、拒马和沙袋由近处实体绘制。
  function salient(s) {
    const { width, near: n, back: b, rnd } = s, a = pen(n.g);
    const black = '#393638', wall = '#534c49', ash = '#74675b', ridge = '#695b4d';
    function ridgeY(x) {
      const u = x * Math.PI * 2 / width;
      return round(375 - 22 * sin(u * 3) - 11 * cos(u * 8) - 4 * sin(u * 14));
    }
    const fires = [176, 533, 1514].map(x => [x, ridgeY(x) - 2]);
    const smoke = smokeBrush(s, 68, '#29272d'), ember = smokeBrush(s, 23, '#a45c38');
    // 倒塌的屋架露出侧廊。窗洞用留白砌出，后方烟柱和晚霞可从缺口穿过。
    function abbey() {
      const left = 1070, y = 278;
      for (let j = 0; j < 5; j++) {
        const x = left + j * 54, top = [251, 249, 215, 196, 222][j];
        n.box(x, top, 13, 412 - top, wall); n.box(x, top, 4, 404 - top, ash);
        n.box(x - 5, y + 19, 23, 6, black);
        if (j === 4) continue;
        for (let k = 0; k < 41; k++) {
          const h = top + Math.floor(k / 7) * (j === 1 ? -5 : 2) - rnd(3);
          const edge = y - 12 + 0.086 * (k - 20) ** 2;
          n.box(x + k + 13, h, 1, edge - h, wall);
          n.box(x + k + 13, edge - 6, 1, 6, black);
        }
        n.box(x + 32, y + 4, 3, 97, ash);
        a.rod(x + 34, y + 12, x + 14, y - 1, 3, ash);
        a.rod(x + 34, y + 12, x + 53, y - 1, 3, ash);
        n.box(x, 358, 59, 55, wall);
      }
      const x = left + 221;
      for (let j = 0; j < 89; j += 5) {
        const top = 118 + rnd(18) + Math.floor(j / 13) * 9;
        n.box(x + j, top, 5, 410 - top, wall); n.box(x + j, top, 5, 8, ash);
      }
      for (const u of [x + 19, x + 44, x + 69]) {
        n.taper(u, u, 196, u - 8, u + 8, 217, black); n.box(u - 8, 217, 17, 44, black);
        n.box(u - 3, 218, 2, 37, ash);
      }
      for (const u of [x - 4, x + 84]) {
        n.box(u, 164, 11, 235, black); n.box(u, 164, 3, 198, ash);
        n.taper(u - 3, u + 14, 283, u - 12, u + 23, 399, wall);
      }
      for (const v of [180, 268]) {
        n.box(x - 8, v, 106, 7, black); n.box(x - 8, v, 106, 2, ash);
      }
      a.rod(1087, 263, 1141, 206, 7, black); a.rod(1114, 223, 1176, 230, 5, black);
      a.rod(1137, 212, 1151, 247, 4, wall);
      for (let j = 0; j < 52; j++) n.box(x + rnd(83), 278 + rnd(71), 2 + rnd(14), 2 + rnd(4), rnd(3) ? '#49433f' : ash);
    }
    function draw() {
      sky(s, '#494953', '#c5a072');
      s.hills(289, 32, '#9a8169', 2.4);
      // 隔河的窑厂只冒两股长烟，厂房没入远坡，避免烟囱悬在空中。
      for (const x of [184, 276, 387, 1317, 1453, 1534]) {
        const y = 174 + rnd(108);
        b.taper(x - 8, x + 8, y, x - 14, x + 14, 394, ash);
        b.box(x - 10, y, 21, 6, ash); b.box(x - 51, 284, 108, 116, ash);
        if (x === 276 || x === 1317)
          for (let j = 0; j < 29; j++) b.oval(x + j * 6 + rnd(9), y - j * 3 - rnd(15), j * 1.6 + 13, 9 + j, '#4b45442b');
      }
      s.hills(349, 42, '#897365', 1);
      abbey();
      // 缺口朝向各不相同，残墙脚都压入土垄。接近地面处收拢冷暖反差，留给车轮与触地铁丝。
      for (let i = 0; i < 28; i++) {
        const x = 128 + 17 * i, h = 326 - Math.max(0, 102 - 0.6 * Math.abs(x - 398)) + rnd(51);
        n.box(x, h, 17, 438 - h, wall); n.box(x, h, 17, 5, ash);
        if (i % 2) n.box(x + 1, h + 18, 9, 34, black);
      }
      for (let i = 0; i < 17; i++) {
        const x = (i < 8 ? 74 : 1247) + rnd(426), y = 394 + rnd(40), h = 62 + rnd(119), d = rnd(45) - 22;
        a.rod(x, y, x + d, y - h, 7, black);
        a.rod(x + d * 0.51, y - h * 0.51, x + 31, y - h * 0.74, 3, black);
        a.rod(x + d * 0.73, y - h * 0.73, x - 23, y - h * 0.95, 3, black);
      }
      for (let x = 0; x < width; x += 2) {
        const u = x * Math.PI * 2 / width, y = ridgeY(x) + rnd(3);
        n.box(x, y, 2, 820 - y, ridge);
        n.box(x, y + 46 + sin(u * 5) * 11, 2, 436, '#554b45');
        n.box(x, 488 - 17 * sin(u * 4) - 8 * cos(u * 9), 2, 392, '#62554a');
      }
      // 遮掉旧壕口的一部分护板。断木顺着堑壕下降，车后不铺一整排假铁丝。
      for (const [x, dir, size] of [[95, 1, 11], [624, -1, 8], [1045, 1, 6], [1556, -1, 12]]) {
        for (let i = 0; i < size; i++) {
          const u = x + i * 14 * dir, y = ridgeY(u) + 13 + i * 4, h = 43 - i * 2;
          n.box(u, y + rnd(4), 13, h, '#51443a'); n.box(u + 1, y + 3, 4, h - 6, '#746250');
          n.box(u - 1, y + 12, 16, 4, '#4d4037');
        }
      }
      for (const [x, y] of fires) {
        n.oval(x, y + 14, 42, 13, ridge);
        a.rod(x - 32, y + 16, x + 29, y, 6, black);
        a.rod(x - 18, y - 3, x + 31, y + 15, 7, wall);
      }
      for (let i = 0; i < 186; i++) n.box(rnd(width - 38), 451 + rnd(166), 7 + rnd(31), 1 + rnd(2), rnd(3) ? '#504942' : '#665b51');
    }
    function animate(g, t, left, right) {
      const dark = smoke(g), light = ember(g);
      for (const [x, y] of fires) {
        // 黑烟最大半径 70，横摆约 52，顺风再飘 137。忽略整柱都在视野外的火堆。
        if (x + 259 < left || x - 122 > right) continue;
        plume(dark, x, y, t * 0.22 + x * 0.05, 247, 68, 137, null, 16);
        plume(light, x, y, t + x * 0.05, 65, 23, 30);
        g.fillStyle = '#c98044';
        for (let j = -6; j <= 6; j++) {
          const h = round(3 + (1 - Math.abs(j) / 7) * (10 + 7 * sin(t * 11 + j * 3.7 + x)));
          g.fillRect(x + j * 2, y + 8 - h, 2, h);
        }
      }
    }
    return { draw, animate };
  }
  // 北境的背光云团。低云边沿留一道银光，断墙只与坡面轮廓对齐，不和近处可轰碎的垛口重叠。
  function overcast(s, dark, mid, air) {
    sky(s, dark, air);
    const { rnd, back: b, width } = s;
    b.g.clearRect(0, 0, width, 570);
    for (let i = 0; i < 93; i++) {
      const x = rnd(width), y = rnd(159), w = 49 + rnd(257), h = 12 + rnd(48);
      const c = s.mix(dark, mid, Math.min(1, y / 162 + rnd(18) * 0.01));
      // 同一片云底用几层低反差碎边合出，防止细亮描线在低分辨率下变成成串圆环。
      for (let u = -w; u < w; u += 3) {
        const lift = Math.sqrt(1 - u * u / (w * w));
        const fringe = lift * (h + 5 * sin(u * 0.071 + x) + 3 * sin(u * 0.17 + y));
        b.box(x + u, y - h * lift, 3, h * lift + fringe, c);
      }
    }
  }
  function hadrian(s) {
    const { near: n, width, rnd } = s, a = pen(n.g);
    const fort = ['#2f3838','#414945','#52594e','#707364','#949281','#bdac85'];
    const ridge = x => 331 + 55 * cos(x * 0.00701) - 42 * sin(x * 0.01052) + 12 * sin(x * 0.03156);
    function tower(x, high) {
      const y = ridge(x), h = high ? 163 : 112;
      for (let j = -41; j <= 41; j++) {
        const cut = high ? 0 : Math.max(0, (j + 12) * 0.66 + 4 * sin(j * 0.48));
        n.box(x + j, y - h + cut, 1, h + 6 - cut, fort[0]);
      }
      for (let i = 0; i < h + 4; i += 8) {
        const w = 39 + i * 0.09, Y = y - h + i;
        for (let j = -w; j < w - 6; j += 14) {
          const top = Math.max(0, (j + 12) * 0.66) + 4 * sin(j * 0.48);
          if (!high && i < top) continue;
          n.box(x + j, Y, 13, 7, fort[(j < 13 ? 2 : 1) + rnd(2)]);
          n.box(x + j, Y, 11, 1, '#c6b68741');
        }
      }
      for (let j = -28; j <= 26; j += 25) n.box(x + j, y - h + 41, 5, 23, '#20292d');
      if (!high) return;
      // 加建的煤气哨所搭在老塔石基上，水箱由侧架撑起，接一条垂下的细蒸汽管。
      a.rod(x - 42, y - h, x + 42, y - h, 9, fort[0]);
      n.box(x - 32, y - h - 41, 64, 40, fort[1]);
      n.taper(x - 18, x + 15, y - h - 55, x - 41, x + 41, y - h - 35, '#43332c');
      for (let j = -24; j < 28; j += 14) n.box(x + j, y - h - 30, 8, 13, j < 0 ? '#b57846' : '#25282a');
      n.box(x + 11, y - h - 80, 7, 39, fort[0]); s.plumes.push([x + 14, y - h - 80]);
      a.rod(x + 38, y - h + 82, x + 67, y - h + 36, 5, fort[0]);
      a.rod(x + 39, y - h + 36, x + 69, y - h + 36, 5, fort[0]);
      a.plate(x + 40, y - h + 1, 26, 35, fort);
      a.rod(x + 55, y - h + 36, x + 55, y + 7, 3, '#926243');
    }
    function draw() {
      overcast(s, '#3c4952', '#78817c', '#cdc7a8');
      s.hills(248, 36, '#91988a', 2); s.hills(295, 43, '#738378', 1);
      for (let x = 0; x < width; x++) {
        const y = ridge(x), drop = Math.min(61, Math.max(0, 86 - Math.abs(x - 763) * 0.74, 77 - Math.abs(x - 1133)));
        const lip = round(y - 71 + drop + Math.floor(3 * sin((x >> 4) * 17)) + rnd(4));
        n.box(x, y - 4, 1, 820 - y, '#444a3d');
        for (let v = lip; v < y + 3; v++) {
          const row = v >> 3, u = x + (row % 2) * 9;
          const k = (row * 621 + (u >> 4) * 237) % 11;
          const col = v < lip + 5 ? '#84854f' : v % 8 === 0 || u % 16 < 1 ? fort[1] : fort[k < 5 ? 2 : k < 10 ? 3 : 4];
          n.box(x, v, 1, 1, col);
        }
        n.box(x, y - rnd(8), 1, 19 + rnd(4), '#59603f');
      }
      for (const x of [139, 469, 1007, 1421]) tower(x, x === 469 || x === 1421);
      for (let i = 0; i < 2700; i++) {
        const x = rnd(width), y = ridge(x) + rnd(219);
        n.box(x, y, rnd(6) + 1, rnd(4) + 1, i % 2 ? '#a39a6144' : '#162d2b44');
      }
    }
    return { draw, overcast: true };
  }

  // 白垩岬从草顶断落到潮蚀平台，中央留出海峡。远炮台嵌在崖壁里，和沙滩上的真机关分开。
  function dover(s) {
    const { near: n, width, rnd } = s, a = pen(n.g);
    // 各折点给出距画幅边缘的距离、崖顶和迎光面。两端海拔与颜色相同，转面经过接缝时仍是一座山。
    function cape(dir, points) {
      const chalk = ['#d5d5c1', '#b9bfb2', '#e6e0c9', '#96aaaa', '#c7cec2'];
      const sea = i => 368 - 0.049 * i + 3 * sin(i * 0.042) + 1.6 * sin(i * 0.019);
      for (let j = 0; j < points.length - 1; j++) {
        const [start, high, k] = points[j], [end, low] = points[j + 1];
        const color = chalk[k], shadow = s.mix(color, '#647e83', 0.28), light = s.mix(color, '#f0eed6', 0.47);
        for (let i = start; i < end; i++) {
          const x = dir > 0 ? i : width - 1 - i, p = (i - start) / (end - start);
          const y = round(high + p * (low - high) + 4 * sin(i / 24) + 2 * sin(i / 10));
          const foot = round(sea(i) + rnd(3)), h = foot - y;
          n.box(x, y, 1, h, color);
          // 雨沟顺白垩裂隙成片收窄，燧石带只偶尔露出，不给整壁加等距横线。
          const rift = sin(x / 13) + 0.57 * sin(x / 6) + 0.28 * sin(x / 4);
          const flint = 0.055 * i + 3 * sin(x / 37);
          if (rift > 0.83) {
            const tip = Math.min(0.7 * h, 12 + rnd(3) + (x % 71) + (rift > 1.24 ? 28 : 0));
            n.box(x, y + 5, 1, tip, shadow);
          } else if (rift < -1.14) {
            const ledge = round(0.4 * h) + x % 26;
            n.box(x, foot - ledge, 1, ledge, light);
          }
          for (const z of [166, 245, 287]) {
            const v = round(z - flint + 4 * sin(x / 63 + z));
            if (v > y + 24 && v < foot - 16 && sin(x / 47 + z) + 0.35 * sin(x / 7) > 0.29)
              n.box(x, v, 1, 1 + rnd(2), shadow);
          }
          const turf = 5 + round(2 * sin(i / 18)) + rnd(2);
          n.box(x, y - rnd(3), 1, turf + 2, '#647554'); n.box(x, y + turf, 1, 4, '#98a074');
          // 岬脚的碎石坡有长短，退入海中的最后一段只留一条浅潮痕。
          const talus = round((0.41 + sin(x / 28) + 0.55 * sin(x / 12)) * 11) + rnd(3);
          if (talus > 2) n.box(x, foot - talus, 1, talus, shadow);
          n.box(x, foot - 4 - rnd(3), 1, 7, '#859692');
          if (rnd(13) === 0) n.box(x - 6, foot + 2, rnd(25) + 7, 2, '#c2d1c4');
        }
      }
    }
    // 两个凿进岸壁的炮室。厚混凝土门楣和底座压住炮身，暗洞避开实车高度。
    function battery(x, y, dir) {
      n.taper(x - 31, x + 31, y - 20, x - 45, x + 45, y + 15, '#9b9e90');
      n.box(x - 33, y - 18, 67, 3, '#c9c7ad');
      n.box(x - 27, y - 10, 55, 21, '#637272'); n.box(x - 24, y - 7, 49, 16, '#526265');
      n.box(x - 34, y + 12, 69, 5, '#808879');
      for (let i = 0; i < 9; i++) n.box(x - 26 + rnd(49), y + 17, 3 + rnd(5), 6 + rnd(37), '#67757329');
      a.rod(x, y + 2, x + 64 * dir, y - 9, 8, '#465455');
      a.rod(x, y - 1, x + 64 * dir, y - 12, 2, '#7d8782');
      n.box(x + dir * 64 - 4, y - 14, 9, 11, '#4a595a');
    }
    function draw() {
      overcast(s, '#688797', '#99afb1', '#e9dfc3');
      // 从岬角后连续铺到海峡，岸脚只画到本列潮痕。水色不随两侧崖壁的裁切线竖直断开。
      n.box(0, 316, width, 3, '#bec8b9');
      for (let y = 319; y < 403; y += 7) n.box(0, y, width, 7, s.mix('#8ba8a6', '#496e79', (y - 319) / 84));
      n.box(0, 403, width, 417, '#496e79');
      for (let i = 0; i < 137; i++) {
        const x = rnd(width), y = 322 + rnd(225), w = 14 + rnd(53);
        n.box(x, y, w, 2, i % 3 ? '#bed3c629' : '#34596243');
        if (i % 4 === 0) n.box(x + 7, y - 2, w / 2, 2, '#9bb7b164');
      }
      // 侧向眺望，远处岬尖隔着海雾退成一块剪影，留出两岸之间的光。
      for (let i = 0; i < 115; i++) {
        const y = 244 + round(6 * sin(i / 15) + 0.35 * i) + (i < 72 ? 0 : 21);
        n.box(686 + i, y, 1, 320 - y, i < 71 ? '#b3bfba' : '#bfc9be');
        const v = 254 + round(5 * sin(i / 16) + 0.38 * i) + (i < 53 ? 0 : 15);
        n.box(1168 - i, v, 1, 320 - v, '#bcc6bd');
      }
      cape(1, [[0,77,0],[126,54,1],[171,69,2],[352,78,0],[411,93,3],[420,134,2],
        [553,154,1],[575,151,0],[612,148,3],[629,217,4],[660,235,1],[698,228,3],[708,302]]);
      cape(-1, [[0,77,0],[109,107,1],[128,111,3],[147,83,2],[272,64,0],[450,106,1],
        [473,119,3],[483,178,4],[520,181,1],[588,156,3],[600,262,4],[639,281,3],[653,319]]);
      // 突围的炮位由实弹起点决定，不能在滚动背景上再烘一对无效炮口。
      if (!s.gauntlet) {
        battery(493, 203, 1);
        battery(width - 341, 151, -1);
      }
    }
    function animate(g, t) {
      const a = pen(g);
      for (let i = 0; i < 10; i++) {
        const x = 936 + 287 * sin(t * 0.17 + i * 5.2) + i * 13, y = 123 + sin(t * 0.43 + i) * 51 + i * 9;
        const w = i % 3 + 4, dy = 5 * sin(t * 3.2 + i * 8);
        for (const d of [-1, 1]) a.rod(x, y, x + d * w, y - dy, 2, i % 2 ? '#f4eed9' : '#455764');
      }
      for (let i = 0; i < 23; i++) {
        const x = (i * 229 + t * 30) % width, y = 418 + i * i % 83;
        a.box(x, y, 10 + 9 * sin(i + t * 2), 2, '#91aca7');
      }
    }
    return { draw, animate, overcast: true };
  }

  // 两处冷凝罐被撕开，垮掉的通廊只在桥墩和罐体上留下残跨。前方实机的铁闸仍独立运转。
  function retort(s) {
    const { back: b, near: n, width, rnd } = s, a = pen(n.g);
    const coal = '#24232b', dark = '#353039', ash = '#514449', hot = '#b96742';
    const tips = [], doors = [];
    // 扯断的钢筒露出烧黑的背板。一侧铆接环随罐身歪斜，另一侧有半截输气管悬在缺口外。
    function shell(x, y, w, lean) {
      const end = x + (392 - y) * lean;
      // 西筒仅裂去半边圆顶，东筒则只剩斜卧的下半截。前后两片弧口共用同一条倾斜轴线。
      const tall = lean < 0;
      for (let j = -w; j < w; j++) {
        const u = j / w, arc = Math.sqrt(1 - u * u), tear = Math.max(0, 1 - Math.abs(u - 0.32) * 1.8);
        const top = round(y - j * lean - arc * (tall ? 43 : 14) + (tall ? tear * 30 : 4 * sin(j * 0.18)) + rnd(4));
        const lip = round(y - j * lean + arc * (tall ? 10 : 18) + (tall ? tear * 67 : 4 * sin(j * 0.4)) + rnd(5));
        const tint = s.mix(coal, '#96664b', Math.max(0, 0.56 * cos(2.3 * u + 0.76) + rnd(9) * 0.01));
        // 逐行对齐断面，避免逐条斜线四舍五入后，透出天空的亮色针孔。
        for (let v = top; v < 393; v++)
          n.box(x + j + round((392 - v) * lean), v, 1, 1, v < lip ? coal : v < lip + 3 ? '#956b54' : tint);
      }
      for (let h = y + (tall ? 97 : 38); h < 390; h += 59) {
        const u = x + (392 - h) * lean;
        for (const [k, d, c] of [[0, 8, coal], [-3, 2, '#805649']])
          a.rod(u - w - 4, h + w * lean + k, u + w + 4, h - w * lean + k, d, c);
        for (let k = -w; k < w; k += 14) n.box(u + k, h - k * lean, 2, 2, ash);
      }
      if (!tall) return;
      const d = Math.sign(lean), bx = end + (w - 13) * d;
      a.rod(bx - 65 * lean, y + 69, bx + 20 * lean, y - 18, 9, dark);
      a.rod(bx + 20 * lean, y - 18, bx + d * 42, y - 31, 9, dark);
      a.rod(bx + d * 39, y - 37, bx + d * 45, y - 26, 4, ash);
    }
    function column(x, y, w) {
      n.oval(x, y, w, w * 0.77, coal);
      for (let j = -w; j < w; j++) {
        const lit = Math.cos(1.9 * j / w + 0.68);
        n.box(x + j, y - Math.sqrt(w * w - j * j) * 0.69, 1, 603,
          s.mix(coal, '#805b4a', Math.max(0, 0.55 * lit + rnd(8) * 0.01)));
      }
      n.box(x - 7, y - w - 56, 14, 76, dark);
      n.box(x - 6, y - w - 56, 3, 66, hot);
      const top = y - w - 56;
      n.box(x - 9, top, 18, 6, ash);
      if (x === 227 || x === 715 || x === 1576) tips.push([x, top]);
      for (let h = y; h < 450; h += 57) {
        n.box(x - w - 6, h, w * 2 + 12, 9, coal); n.box(x - w - 4, h, w * 2 + 9, 2, '#956b54');
        for (let j = -w; j < w; j += 11) n.box(x + j, h + 3, 2, 2, ash);
        n.box(x - w - 14, h + 17, w * 2 + 28, 4, dark);
        for (let j = -w - 13; j <= w + 16; j += 18) n.box(x + j, h + 17, 2, 40, dark);
      }
      n.box(x - w - 8, y + 11, 6, 400, coal); n.box(x - w - 6, y + 11, 2, 400, hot);
      n.box(x - w - 7, y + 11, w + 5, 7, dark);
    }
    // 沿折断的桥面排桁架。断端先折向下，再垂出两截松弛的电缆，所有线都在远景缓存中画一次。
    function gallery(l, r, y, drop) {
      const edge = drop > 0 ? r : l, d = Math.sign(drop), nBay = Math.round((r - l) / 32);
      const deck = x => y + Math.max(0, 1 - Math.abs(x - edge) / 88) * Math.abs(drop);
      for (let i = 0; i < nBay; i++) {
        const x = l + (r - l) * i / nBay, u = x + (r - l) / nBay, h = deck(x), k = deck(u);
        a.rod(x, h, u, k, 10, coal); a.rod(x, h - 4, u, k - 4, 2, ash);
        a.rod(x, h + 23, u, k + 23, 5, coal);
        a.rod(x, h + 4, (x + u) / 2, (h + k) / 2 + 23, 3, coal);
        if (Math.abs(u - edge) > 25) a.rod((x + u) / 2, (h + k) / 2 + 23, u, k + 4, 3, coal);
        const bend = Math.abs(x - edge) < 67 ? d * (6 + rnd(12)) : 0;
        a.rod(x, h, x + bend, h - 23, 2, dark);
        if (!bend) a.rod(x, h - 23, u, k - 23, 2, dark);
      }
      const h = deck(edge);
      a.rod(edge, h, edge + d * 24, h + 17, 4, coal);
      for (let i = 0; i < 70; i++)
        n.box(edge - d * (i * 0.95 + 9 * sin(i * 0.09)), h + 3 + 0.63 * i + 23 * sin(i * 0.045), 2, 2, coal);
    }
    function draw() {
      overcast(s, '#272b37', '#554044', '#df8651');
      for (let x = 5; x < width; x += 22 + rnd(68)) {
        const h = 86 + rnd(197);
        b.taper(x, x + 9, h, x - 9, x + 21, 440, '#594047');
        b.box(x - 3, h, 15, 5, '#382c31');
        b.box(x, 287 + rnd(65), 93, 210, '#49383f');
      }
      for (let i = 0; i < 93; i++) b.box(rnd(width), 332 + rnd(144), 6, 3, '#b37854');
      for (const part of [[26,204,43], [227,172,56], [393,251,38], [715,198,49],
        [1089,192,41], [1393,258,36], [1576,143,57], [1710,214,46]]) column(...part);
      shell(587, 157, 67, -0.23); shell(1236, 270, 57, 0.64);
      for (const part of [[0,447,267,51], [583,789,267,-20], [982,1190,267,84], [1366,width,267,-31],
        [0,318,357,15], [461,756,357,40], [913,1158,357,-32], [1311,width,357,-18]]) gallery(...part);
      n.box(0, 392, width, 428, coal);
      for (let x = 0; x < width; x += 112) {
        if ([336, 448, 784, 896, 1120, 1232].includes(x)) {
          // 拱顶落回炉膛，半截桥墩压住砖堆。破口错开实景中央的闸梁。
          const top = 331 + rnd(52);
          a.rod(x, 405, x + 15, top, 13, coal);
          a.rod(x + 3, top + 9, x + 95, 404, 8, dark);
          for (let i = 0; i < 43; i++) {
            const u = rnd(109), v = 407 - rnd(23) - Math.max(0, 41 - Math.abs(u - 31)) * 0.66;
            n.box(x + u, v, 7 + rnd(21), 5 + rnd(7), [dark, coal, ash][i % 3]);
          }
          continue;
        }
        const top = x === 560 || x === 1344 ? 357 : 290;
        n.box(x - 7, top, 15, 419 - top, coal); n.box(x - 7, top, 3, 411 - top, ash);
        const u = x + 56;
        n.oval(u, 415, 47, 53, coal); n.oval(u, 415, 42, 48, ash);
        n.oval(u, 418, 33, 40, '#572e2b'); n.box(u - 33, 418, 67, 61, '#572e2b');
        // 废厂只剩少数炉膛未冷，开口亮度避开同高度的车身与铁闸。
        if (x % 224 === 0) {
          n.oval(u, 419, 28, 34, '#965439'); n.box(u - 28, 418, 57, 31, '#965439');
          doors.push(u);
        } else {
          n.oval(u, 419, 28, 34, dark); n.box(u - 28, 418, 57, 31, dark);
          n.box(u - 27, 414, 55, 4, coal);
        }
      }
      for (let j = 0; j < 175; j++) n.box(rnd(width), 465 + rnd(157), 24 + rnd(48), 3, '#b555382b');
    }
    function animate(g, t) {
      const a = pen(g);
      for (const [x, y] of tips) {
        plume(a, x, y, t * 0.34, 139, 39, 88, '#292731', 10);
        const h = 11 + 7 * sin(x + t * 13);
        a.oval(x, y - h / 2, 5, h, '#ed733b'); a.oval(x, y - 3, 2, 7, '#ffcc6e');
      }
      for (const x of doors) {
        a.oval(x, 421, 26, 19 + sin(x + t * 6.4) * 5, '#d97b45');
        a.oval(x, 431, 25, 12 + sin(x + t * 11) * 4, '#efb25e');
        for (let u = -21; u <= 21; u += 14) a.box(x + u, 385, 5, 65, coal);
        a.box(x - 32, 413, 65, 4, coal);
      }
      // 暖灰煤烟压住炉栅的明暗反差，脚下实体机关仍在这层之后绘制。
      for (let y = 120; y < 820; y += 12) {
        g.globalAlpha = Math.min(0.55, (y - 120) / 570);
        a.box(0, y, width, 12, '#83665d');
      }
      g.globalAlpha = 1;
    }
    return { draw, animate, overcast: true };
  }
  // 配重桥后方是逐层没入水汽的峡谷。谷口的老线高架比近处桁架小一整级，给钢缆留出天光。
  function balance(s) {
    const { width, back: b, near: n, rnd, mix } = s, a = pen(n.g);
    function draw() {
      overcast(s, '#45576a', '#8ca9b0', '#f6e4bc');
      const mid = width / 2;
      for (let i = 0; i < 4; i++) b.oval(mid + 289, 209, 89 - i * 19, 89 - i * 19, i === 3 ? '#fff0bf' : '#ffe5af24');
      for (let k = 0; k < 3; k++) {
        let chips = 0;
        const tint = ['#9daea9', '#849797', '#5e7579'][k];
        for (let u = 0; u < width; u += 3) {
          const x = u - mid, rise = Math.abs(sin(x * 0.0018)) ** 1.6;
          chips = chips * .91 + (rnd(7) - 3);
          const y = 305 + k * 92 - rise * (107 + 35 * k) + 22 * sin(0.011 * x + k * 4)
            + 10 * sin(0.028 * x - k * 5) + chips - rnd(6);
          b.box(u, y, 3, 571 - y, tint);
          if (k && rnd(7) === 2) b.box(u, y, 3, 12 + rnd(47), '#d8d6bd35');
        }
        for (let y = 266 + k * 96; y < 571; y += 4) b.box(0, y, width, 4, mix(tint, '#dfd8bd', Math.min(.81, (y - 266 - k * 96) / 141)) + '78');
      }
      // 铁路穿过两侧悬崖的小镇。明暗面交错的砖墩消失在云底，烟囱和窗灯保持远景尺度。
      n.box(0, 516, width, 307, '#a7b3ae');
      const dark = '#556a70', edge = '#82918c';
      for (let x = mid % 184 - 184; x < width; x += 184) {
        for (let i = 0; i < 184; i++) {
          const h = 107 - Math.sqrt(Math.max(0, 1 - ((i - 92) / 76) ** 2)) * 85;
          n.box(x + i, 386, 1, h, dark); n.box(x + i, 379 + h, 1, 4, edge);
        }
        n.box(x - 16, 459, 32, 168, dark); n.box(x - 12, 453, 8, 174, edge);
        n.box(x - 22, 470, 45, 6, '#657f80'); n.box(x - 20, 478, 39, 2, edge);
        n.box(x, 382, 184, 4, '#425965'); n.box(x, 375, 184, 2, dark);
        for (let k = 0; k < 184; k += 8) n.box(x + k, 376, 2, 8, dark);
      }
      for (const d of [-1, 1]) {
        for (let j = 0; 432 + j * 34 < mid - 8; j++) {
          const x = mid + d * (432 + j * 34), y = 292 + 225 * Math.exp(-j / 6) + rnd(37) + 19 * sin(j * 0.77);
          n.box(x - 22, y, 48, 698 - y, '#475e66');
          n.taper(x - 21, x + 24, y, x - 13, x + 7, y - rnd(24), '#354e58');
          n.box(x - 18, y + 4, 5, 197, '#587077');
          for (let i = 0; i < 5; i++) n.box(x - 15 + i * 7, y + 7, 3, 6, rnd(5) ? '#263f50' : '#e8c583');
          if (j % 4 === 2) {
            const h = 49 + rnd(95);
            n.box(x, y - h, 14, h, '#4b6066'); n.box(x + 3, y - h, 4, h, '#758282');
            n.box(x - 3, y - h, 20, 7, '#344c55'); s.plumes.push([x + 6, y - h]);
          }
        }
      }
      for (let y = 351; y < 820; y += 5) n.box(0, y, width, 5, mix('#dae3c7', '#89a5a3', Math.min(1, (y - 351) / 409))
        + Math.min(255, 16 + Math.floor((y - 351) * .84)).toString(16));
      for (let i = 0; i < 340; i++) a.oval(rnd(width), 513 + rnd(218), 34 + rnd(161), rnd(22), '#dee3cf13');
    }
    function animate(g, t) {
      const p = pen(g);
      for (let i = 0; i < 31; i++) {
        const x = (i * 379 + t * (12 + i % 11)) % (width + 408) - 204, y = 487 + 97 * sin(i * 23.21);
        p.oval(x, y, 103 + i * 3, 4 + i % 12, '#f3eacc21');
      }
    }
    return { draw, animate, overcast: true };
  }
  // 冻河沿山谷延伸。远处雪岭合围一段灰蓝航道，破冰船搁在浮冰边，冰排和近处的承重面分开。
  function floe(s) {
    const { width, back: b, near: n, rnd } = s;
    // 每一列在两条折线间填实色。山脊和背光面共用起伏，在背面跨过画带接缝。
    function range() {
      s.hills(242, 26, '#b6cbd3', 1.4);
      s.hills(273, 27, '#9ebac6', 2.2);
      function ridge(col, points) {
        for (let j = 1; j < points.length; j++) {
          const [a, y, foot = 328] = points[j - 1], [z, Y, end = 328] = points[j];
          for (let i = a; i < z; i += 2) {
            const x = (i + width) % width, u = (i - a) / (z - a);
            const rock = 3 * sin(i * .08) + 1.4 * cos(i * .26) + sin(i * .93);
            const top = round(y + (Y - y) * u + rock);
            b.box(x, top, 2, round(foot + (end - foot) * u + rock) - top, col);
          }
        }
      }
      // 低谷横切背面。左岸山顶是凿开的陡面，右岸冰斗向河面扇开，给船桅留天。
      ridge('#cfdedc', [[-174,315],[-50,205],[8,195],[84,163],[114,180],[174,189],[286,312]]);
      ridge('#9bb5c1', [[-118,309],[34,218],[84,163],[114,180],[174,189],[286,312]]);
      ridge('#86a7b7', [[-166,316],[-30,240],[14,226],[58,205],[66,232],[104,211],[200,243],[300,316]]);
      ridge('#e0ebe3', [[102,316],[242,223],[308,202],[376,136],[402,135],[444,91],[478,111],[538,175],[586,208],[620,183],[752,309]]);
      ridge('#a9c3cf', [[254,309],[384,214],[428,146],[444,91],[478,111],[538,175],[586,208],[620,183],[752,309]]);
      ridge('#86a5b5', [[132,315],[278,231],[354,165],[366,223],[440,311]]);
      ridge('#7c9aab', [[188,312],[342,225],[386,165],[404,170],[436,111],[450,158],[486,193],[494,226],[526,211],[614,309]]);
      ridge('#d4e4e1', [[218,299,299],[306,238,266],[358,191,201],[386,157,157]]);
      ridge('#b4cbd3', [[320,300,300],[384,225,241],[404,170,207],[436,111,111]]);
      ridge('#a3bfcb', [[446,124,124],[458,154,198],[498,191,243],[540,220,291],[592,310,310]]);
      ridge('#93adbb', [[288,287,287],[364,217,254],[406,196,218],[424,152,152]]);
      ridge('#adc7d0', [[340,290,290],[382,247,266],[406,242,244],[416,214,214]]);
      ridge('#809faf', [[466,140,140],[480,161,198],[508,198,213],[540,250,250]]);
      ridge('#d4e4e1', [[510,299,299],[556,235,286],[586,208,249],[620,183,183]]);
      ridge('#d9e7e2', [[1044,312],[1168,249],[1224,190],[1278,173],[1310,142],[1376,130],[1420,165],[1456,151],[1570,248],[1692,310]]);
      ridge('#9dbac6', [[1178,312],[1306,218],[1376,130],[1420,165],[1456,151],[1570,248],[1692,310]]);
      ridge('#7f9eaf', [[1056,314],[1172,269],[1228,221],[1262,210],[1298,166],[1332,169],[1350,149],[1382,202],[1404,216],[1446,174],[1504,252],[1586,310]]);
      ridge('#c3d8d8', [[1142,293,293],[1216,260,284],[1282,222,246],[1332,169,169]]);
      ridge('#9bb8c5', [[1254,305,305],[1340,232,264],[1386,191,233],[1446,174,174]]);
      ridge('#89a8b6', [[1372,265,265],[1446,197,249],[1468,224,276],[1560,301,301]]);
      for (let y = 195; y < 326; y += 5) b.box(0, y, width, 5, '#c4d6d8' + (16 + Math.floor((y - 195) * 1.57)).toString(16));
      s.hills(297, 11, '#99b5bf', 4.3);
      s.hills(317, 8, '#7898a5', 2.8);
    }
    // 高艏和弯曲的吃水线让船头可以爬到冰上。桅索落在同一条甲板线上，烟汽从后倾的烟囱口起。
    function breaker(x0) {
      const hull = '#334852', steel = '#597480', cabin = '#9db1b1', ice = '#d6e1d7';
      const deck = i => round(311 - 22 * Math.exp(-i / 68) - 6 * (i / 356) ** 6);
      n.g.save(); n.g.translate(x0, 0);
      for (const [x, h, left, right] of [[67,188,10,118],[316,222,265,351]]) {
        n.line(left, deck(left), x, h + 6, steel); n.line(x, h + 8, right, deck(right), steel);
        n.taper(x, x + 1, h, x - 2, x + 3, 311, hull);
        n.box(x - 16, h + 24, 34, 2, hull); n.box(x - 7, h + 36, 16, 6, steel);
        n.line(x, h + 10, x - 12, h + 24, steel); n.line(x, h + 10, x + 12, h + 24, steel);
      }
      for (const x of [181,247]) {
        n.taper(x - 9, x + 12, 226, x - 17, x + 4, 282, hull);
        n.taper(x - 8, x + 6, 226, x - 16, x - 2, 282, '#af855d');
        n.box(x - 11, 224, 27, 8, hull); n.box(x - 13, 246, 22, 5, hull);
        s.plumes.push([x0 + x + 2, 222]);
      }
      n.box(88, 279, 196, 33, cabin); n.box(81, 275, 211, 5, steel);
      n.box(101, 251, 50, 24, cabin); n.box(96, 247, 61, 5, hull);
      n.box(96, 245, 61, 2, ice); n.box(103, 255, 45, 8, hull);
      for (let x = 111; x < 147; x += 9) n.box(x, 255, 2, 8, cabin);
      for (let x = 99; x < 273; x += 15) n.box(x, 286, 6, 9, steel);
      for (const x of [185,253]) {
        for (const d of [-1,1]) {
          n.box(x + d * 24, 269, 2, 36, steel);
          n.line(x + d * 24, 269, x + d * 15, 287, hull);
        }
        n.taper(x - 21, x + 20, 286, x - 14, x + 12, 296, hull);
        n.box(x - 22, 284, 44, 2, ice);
      }
      for (let i = 0; i <= 356; i++) {
        const y = deck(i), bottom = Math.min(351, round(290 + i * .71 + .0037 * i * i), round(312 + (356 - i) * 1.74));
        n.box(i, y, 1, bottom - y, hull);
        if (bottom > 337) n.box(i, 337, 1, bottom - 337, '#824c3c');
        if (bottom > 346) n.box(i, 346, 1, bottom - 346, '#664440');
        if (i > 57 && i % 31 === 0 && i < 322) n.box(i, y + 9, 5, 3, cabin);
        n.box(i, y, 1, 2, ice);
      }
      n.oval(32, 308, 5, 4, steel); n.oval(32, 308, 2, 2, hull);
      n.line(30, 310, 49, 324, steel); n.line(53, 315, 44, 326, steel);
      // 艏下冰水深，船身的暗影被碎冰和反光切开。
      n.box(42, 351, 299, 3, '#405f6f');
      n.box(47, 354, 87, 2, '#557789'); n.box(148, 355, 167, 2, '#557789');
      n.box(35, 349, 37, 3, ice); n.box(285, 350, 78, 2, '#b9d2d3');
      n.g.restore();
    }
    // 水平冰排的雪面很薄，挤起的碎板只在断头露出深蓝色。水线截住下半片，留出板间暗水。
    function plate(x, y, w, rise, thick) {
      const length = Math.abs(w), side = Math.sign(w), cut = length - Math.min(17, thick);
      for (let i = 0; i < length; i++) {
        const v = Math.min(i / cut, 1), u = x + side * i;
        const top = y - round(thick * .29 + rise * v + sin(i * .065 + x) * 1.3 - Math.max(0, i - cut) * .52);
        const base = Math.min(y, top + thick + round(1.7 * cos(i * .2 + x)));
        if (base < y) n.box(u, base, 1, y - base, '#4c7283');
        n.box(u, top, 1, base - top + 1, i >= cut ? '#55869c' : '#82b0c1');
        n.box(u, top, 1, Math.min(base - top + 1, i >= cut ? 1 : 3 + round(3 * v)), '#dceae3');
      }
    }
    function draw() {
      range();
      n.box(0, 329, width, 491, '#7293a2');
      for (let i = 0; i < 100; i++) {
        const x = rnd(width - 132), y = 330 + rnd(57);
        n.box(x, y, 25 + rnd(104), 1 + rnd(3), i % 4 ? '#adc8ce' : '#5d8391');
      }
      breaker(675);
      // 挤冰脊由几片相背的冰板咬合，靠船头的碎块最密，航道中间留暗水。
      for (const slab of [[32,348,228,15,16],[288,348,-101,34,27],[355,350,-133,14,14],
        [129,355,113,11,9],[204,358,184,5,10],[490,344,147,8,9],[580,352,-114,5,8],
        [694,348,-62,19,16],[626,352,89,28,20],[750,355,-63,9,9],[655,356,52,5,8],
        [1198,344,-148,5,8],[1282,348,229,24,21],[1570,352,-88,45,33],[1424,350,62,9,22],
        [1514,356,196,8,9],[1610,359,-211,8,10],[1376,361,-127,4,10],[1703,339,74,4,7]]) plate(...slab);
      for (let i = 0; i < 31; i++) {
        const x = 595 + rnd(522), y = 352 + rnd(12);
        n.box(x, y, 4 + rnd(36), 1 + rnd(3), i % 3 ? '#c2d6d6' : '#567888');
      }
      // 近岸整冰向船身伸出几道岬角。浅裂在车辆后方收低对比，避开真正的受力白沿。
      n.box(0, 408, width, 412, '#94b2bc');
      for (let i = 0; i < 8; i++) {
        // 末片连斜角一起收在画带内，跨缝的第一片在另一端补齐。
        const x = i * 224 - 66, y = 364 + rnd(23), w = 61 + rnd(111);
        for (const a of i ? [x] : [x, width + x]) {
          n.taper(a, a + w, y, a - 121, a + w + 118, 408, '#94b2bc');
          n.box(a, y, w, 3, '#c1d3d4');
        }
      }
      for (let i = 0; i < 31; i++) {
        const x = rnd(width - 211), y = 395 + rnd(118), w = 58 + rnd(93);
        n.taper(x + 45, x + w, y, x, x + w + 51, y + 4 + rnd(6), i % 3 ? '#a5c0c9' : '#86a9b6');
        n.box(x + 44, y, w - 33, 1, '#bdd1d5');
      }
    }
    // 船被大块岸冰卡住，只有舷边小冰碴顺暗水慢漂。减动与暂停沿用场景时钟。
    const chips = [0, 42, 91, 131, 234, 291, 380, 512];
    function animate(g, t) {
      const a = pen(g);
      for (let i = 0; i < chips.length; i++) {
        const u = (t * 9 + chips[i]) % 536, x = 600 + u;
        const w = Math.min(10 + i % 3 * 7, u, 536 - u);
        const y = 356 + i * 7 % 5 + round(sin(t * 1.9 + i));
        a.box(x, y, w, 3, '#6090a2'); a.box(x, y, w, 2, '#dbe9e3');
      }
    }
    return { draw, animate };
  }
  const makers = { parade, cutwater, floe, salient, retort, hadrian, dover, balance };
  function make(id, s) { return makers[id]?.(s) || SA.TerrainHalls?.make(id, s); }
  return { make };
})();
