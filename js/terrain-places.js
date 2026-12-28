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
    const pale = '#eadab5', shadow = '#77736c', body = '#bbae96', rim = '#fcf0d0';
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
        n.box(x - 63, 448, 126, 43, '#71695f'); n.box(x - 60, 449, 114, 34, '#ae9d85');
        n.box(x - 68, 441, 136, 9, pale); n.box(x - 70, 482, 140, 9, '#d1bc98');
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
    function animate(g, t) {
      const a = pen(g);
      for (const x of [182,636,1156,1610]) banner(a, x - 18, 233, t, 37, 117, 17);
      for (const [y, w] of [[476,151],[413,83],[351,44]]) {
        for (let i = 0; i < 10; i++) {
          const d = (i % 2 ? 1 : -1), r = (0.46 + (i >> 1) * 0.1) * w;
          for (let j = 0; j < 24; j++) {
            const u = (j / 24 + t * 0.74 + i * 0.71) % 1;
            a.box(mid + d * r * u, y - (1 - u) * (53 + u * 136), 2, 3, '#ebf2df9e');
          }
          a.oval(mid + d * r, y + 2 * sin(i + t * 5), 6, 1, '#ebf2df');
        }
      }
    }
    return { draw, animate };
  }

  // 飘烟的军港和河对岸的吊车都在远处，断桥口的蒸汽拖船低于直射线。
  function cutwater(s) {
    const { width, near: n, back: b, plumes, rnd } = s;
    function draw() {
      sky(s, '#5b7888', '#d1c3a5');
      s.hills(313, 28, '#887f74', 1.3);
      for (let x = 0; x < width; x += 54) {
        const y = 291 + rnd(42);
        b.box(x, y, 58, 135, '#776d62'); b.taper(x + 13, x + 43, y - 25, x, x + 56, y, '#6b6562');
        b.box(x + 18, y - 48, 10, 26, '#6b6562');
        for (let j = 7; j < 49; j += 12) b.box(x + j, y + 7, 7, 19, '#ae9673');
      }
      n.box(0, 352, width, 468, '#364e55'); n.box(0, 353, width, 132, '#617877');
      for (let i = 0; i < 750; i++) n.box(rnd(width), 356 + rnd(245), rnd(37) + 4, 1 + rnd(3), i % 2 ? '#c2c3a62b' : '#14172033');
      const a = pen(n.g), dark = '#2c343d', face = '#54514d', edge = '#938670';
      for (const [x, dir] of [[315,1],[1260,-1],[1480,1]]) {
        for (let u = -84; u <= 84; u += 42) {
          a.rod(x + u, 378, x + u, 420, 9, dark);
          if (u < 84) a.rod(x + u, 417, x + u + 42, 383, 4, face);
          n.box(x + u - 13, 420, 34, 2, '#a1aa91');
        }
        n.box(x - 96, 373, 193, 12, dark); n.box(x - 96, 372, 193, 2, edge);
        n.box(x - 43, 322, 89, 61, dark); n.box(x - 36, 326, 76, 44, face);
        for (const d of [-1,1]) {
          a.rod(x + 29 * d, 320, x + 9 * d, 169, 12, dark);
          a.rod(x + 29 * d - 3, 320, x + 9 * d - 3, 169, 2, edge);
          a.rod(x + 7 * d, 173, x + dir * 163, 114 + 6 * d, 5, dark);
          a.rod(x - dir * 44, 249, x + dir * 163, 114 + 5 * d, 4, face);
        }
        for (let i = 0; i < 5; i++) {
          const d = i % 2 ? -1 : 1;
          a.rod(x + d * (10 + i * 3), 174 + i * 30, x - d * (13 + i * 3), 204 + i * 30, 5, dark);
        }
        a.rod(x - 38 * dir, 185, x + 11 * dir, 120, 3, dark); a.rod(x + 11 * dir, 120, x + 163 * dir, 110, 2, dark);
        a.rod(x + 163 * dir, 113, x + 163 * dir, 254, 2, dark);
        n.box(x + 163 * dir - 18, 255, 37, 32, '#695546'); n.box(x - 46, 164, 86, 31, dark);
        n.box(x - 39, 169, 70, 9, '#b69870');
      }
      for (const [x, y] of [[360,415],[835,391],[1473,451]]) {
        n.taper(x - 163, x + 175, y - 39, x - 131, x + 134, y, dark);
        n.taper(x - 148, x + 146, y - 12, x - 131, x + 134, y, '#874a36');
        for (let j = -120; j < 129; j += 16) n.oval(x + j, y - 27, 3, 3, edge);
        n.box(x - 88, y - 77, 151, 41, face); n.box(x - 45, y - 101, 69, 30, '#8c7966');
        for (let j = -38; j < 20; j += 16) n.box(x + j, y - 94, 8, 11, '#493d39');
        n.box(x + 32, y - 145, 24, 72, dark); n.box(x + 32, y - 131, 24, 14, '#955339');
        n.box(x + 28, y - 149, 32, 7, face); plumes.push([x + 44, y - 149]);
        for (const u of [-111,91]) {
          n.box(x + u, y - 186, 5, 150, face);
          n.line(x + u, y - 176, x, y - 82, dark); n.line(x + u, y - 184, x + u * 1.37, y - 40, dark);
        }
        n.box(x - 147, y, 301, 3, '#b5b69b');
      }
    }
    return { draw };
  }

  // 工事被掀开的阴面和烟柱错开，远处尖拱保留缺齿，遮蔽只来自实战层的沙袋和铁丝。
  function salient(s) {
    const { width, near: n, back: b, rnd } = s, black = '#363437', ash = '#665e54';
    function draw() {
      sky(s, '#504e51', '#b8a17f');
      s.hills(311, 36, '#82766b', 2.4);
      const a = pen(n.g);
      for (let i = 0; i < 23; i++) {
        const x = rnd(width), y = 238 + rnd(112);
        b.box(x, y, 19, 204, ash); b.box(x - 3, y, 25, 6, ash);
        for (let j = 0; j < 20; j++) b.oval(x + j * 6 + rnd(9), y - j * 3 - rnd(26), j * 1.7 + 13, 9 + j, '#4b45442b');
      }
      n.box(0, 392, width, 428, '#4a423b');
      for (let j = 0; j < 180; j++) {
        const x = rnd(width), y = 418 + rnd(105);
        n.oval(x, y, 78 + rnd(52), 15 + rnd(57), j < 90 ? '#615649' : '#403c37');
      }
      for (const x of [248,915,1478]) {
        n.box(x - 35, 188, 68, 226, '#554b44'); n.box(x - 35, 188, 13, 216, ash);
        for (let j = -35; j < 29; j += 8) n.box(x + j, 165 + rnd(25), 9, 33, ash);
        n.box(x - 40, 223, 80, 6, black);
        for (let j = -18; j <= 18; j += 17) {
          n.taper(x + j, x + j, 246, x + j - 6, x + j + 6, 258, black);
          n.box(x + j - 6, 258, 13, 35, black);
        }
        for (let i = 0; i < 7; i++) {
          const y = 285 + rnd(60), u = x + 36 + i * 17;
          n.box(u, y, 17, 414 - y, '#514942'); n.box(u + 3, y + 19, 8, 28, '#302c2e');
        }
      }
      for (let i = 0; i < 38; i++) {
        const x = rnd(width), y = 381 + rnd(126), h = 46 + rnd(119);
        a.rod(x, y, x - 10, y - h, 7, black);
        a.rod(x - 7, y - h * 0.52, x + 17, y - h * 0.77, 3, black);
        a.rod(x - 8, y - h * 0.75, x - 29, y - h * 0.94, 3, black);
        for (let j = 1; j <= 7; j++) n.box(x + rnd(24), y + rnd(23), 19, 2, '#726252');
      }
      for (let x = 0; x < width; x += 52) {
        const y = 469 + 21 * sin(x * 0.013);
        a.rod(x, y + 14, x + 11, y - 42, 5, '#27262a');
        for (let i = 0; i < 52; i++)
          n.box(x + i, 446 + 21 * sin((x + i) * 0.013) + sin(i * 0.36) * 7, 1, 2, '#29272a');
      }
    }
    function animate(g,t) {
      const a = pen(g);
      for (const x of [119,789,1263]) {
        plume(a, x, 388, t * 0.22, 247, 68, 137, '#29272d', 16);
        plume(a, x, 384, t, 65, 23, 30, '#b96b40', 11);
        for (let j = -9; j <= 9; j++) {
          const h = 7 + (1 - Math.abs(j) / 10) * (13 + 11 * sin(t * 11 + j * 3.7));
          a.box(x + j * 2, 402 - h, 2, h, '#bf6439');
          a.box(x + j * 2, 401 - h * 0.66, 2, h * 0.65, '#f5a74c');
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

  // 海岬切成不等宽的燧石断面。炮眼凿在亮面内，突出炮管下的煤灰流痕与潮沟垂直落下。
  function dover(s) {
    const { near: n, back: b, width, rnd } = s, a = pen(n.g);
    const blue = '#577782', dark = '#464f52';
    function draw() {
      overcast(s, '#688797', '#99afb1', '#e9dfc3');
      b.box(0, 321, width, 249, '#7b9a9a'); b.box(0, 321, width, 2, '#b4bbb0');
      for (let i = 0; i < 610; i++) b.box(rnd(width), 325 + rnd(174), rnd(39), 2, i % 3 ? '#cbdbca57' : '#52757f77');
      // 两侧岬角相向伸入海峡，正中让出开阔天光。崖头草皮向背阴面斜搭。
      for (const [u, dir, end] of [[0, 1, 724], [width - 1, -1, 642]]) {
        let height = 87, step = 0, col = '', shade = '';
        for (let i = 0; i <= end; i++) {
          const x = u + dir * i;
          if (i >= step) {
            const k = i / end, shadow = rnd(5) === 1;
            step = i + (shadow ? 16 : 52) + rnd(69);
            height = round(36 + k * k * 146 + 33 * sin(0.016 * i) + (dir < 0 ? -3 : 11) + rnd(15));
            col = shadow ? '#919f9f' : ['#c8c6ac','#ded9c3','#e7e0c9','#ced3c0'][rnd(4)];
            shade = s.mix(col, blue, 0.27);
          }
          const y = height + round(5 * sin(x * 0.083) + 9 * sin(x * 0.029)) + rnd(3);
          const rift = 11 + 7 * sin(x * 0.113) + 11 * sin(x * 0.035);
          for (let v = y; v < 399; v += 2) {
            const k = v - y, groove = Math.sin((i + 0.05 * v) * 0.39) + 0.53 * sin(x * 0.1 + v * 0.09);
            const wall = v > 351 ? '#809493' : groove > 1.06 || (step - i) < k * 0.027 || k < rift ? shade : col;
            const c = k < 9 ? '#546240' : k < 14 ? '#8a985e' : (v + (x >> 4) + round(7 * sin(x * 0.03))) % 48 < 2 ? '#94948880' : wall;
            n.box(x, v, 1, 2, c);
          }
          const foot = 354 + 6 * sin(i * 0.011) + 2 * sin(x * 0.081) + rnd(2);
          n.box(x, foot, 1, 460, '#607f84');
          if (rnd(19) < 3) n.box(x, foot - 1, 3 + rnd(19), 1 + rnd(3), '#bed0c0');
          if (i < end - 14 && rnd(73) < 2) {
            n.oval(x - 11 * dir, foot + 7, 4 + rnd(11), 2 + rnd(4), '#85958d');
            n.box(x - dir * 11 - 9, foot + 10, 18, 2, '#cbd9c4');
          }
        }
        const battery = dir > 0 ? [[252, 156], [436, 214], [561, 201]] : [[381, 177], [533, 263]];
        for (const [i, y] of battery) {
          const x = u + dir * i;
          n.oval(x, y, 34, 27, '#888b7c'); n.box(x - 34, y, 69, 21, '#888b7c');
          n.oval(x, y, 27, 23, dark); n.box(x - 27, y, 55, 20, dark);
          n.box(x - 26, y + 18, 54, 6, '#a5977d');
          a.rod(x, y + 1, x + 62 * dir, y - 13, 9, '#3c4648');
          a.rod(x, y - 2, x + 62 * dir, y - 16, 2, '#777978');
          n.box(x + 61 * dir - 3, y - 20, 7, 13, '#343c41');
          for (let j = 0; j < 14; j++) n.box(x - 25 + rnd(45), y + 24, 3, 6 + rnd(65), '#4f524724');
        }
      }
      for (let x = 0; x < width; x += 2) {
        const y = 389 + 2 * sin(x * 0.02) + sin(x * 0.17) + rnd(2);
        n.box(x, y, 2, 430, '#456872');
        if (x > 726 && x < 1148 && rnd(12) === 0) n.box(x, y - 1, rnd(17), 2, '#a4bbaf');
      }
      for (let i = 0; i < 590; i++) n.box(rnd(width), 389 + rnd(152), 2 + rnd(28), 2, i % 3 ? '#749599' : '#a6b8ac');
    }
    function animate(g, t) {
      const a = pen(g);
      for (let i = 0; i < 10; i++) {
        const x = 936 + 287 * sin(t * 0.17 + i * 5.2) + i * 13, y = 123 + sin(t * 0.43 + i) * 51 + i * 9;
        const w = i % 3 + 4, dy = 5 * sin(t * 3.2 + i * 8);
        for (const d of [-1, 1]) a.rod(x, y, x + d * w, y - dy, 2, i % 2 ? '#f4eed9' : '#455764');
      }
      for (let i = 0; i < 60; i++) {
        const x = (i * 229 + t * 30) % width, y = 418 + i * i % 83;
        a.box(x, y, 8 + 11 * sin(i + t * 2), 1, '#d9e9da');
      }
    }
    return { draw, animate, overcast: true };
  }

  // 干馏炉两边是不同高度的冷凝罐，通廊压在弧形炉门上。热光从炉膛投到钢筒下沿。
  function retort(s) {
    const { back: b, near: n, width, rnd } = s, a = pen(n.g);
    const coal = '#24232b', dark = '#353039', ash = '#514449', hot = '#b96742';
    const tips = [], doors = [];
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
      n.box(x - 9, top, 18, 6, ash); tips.push([x, top]);
      for (let h = y; h < 450; h += 57) {
        n.box(x - w - 6, h, w * 2 + 12, 9, coal); n.box(x - w - 4, h, w * 2 + 9, 2, '#956b54');
        for (let j = -w; j < w; j += 11) n.box(x + j, h + 3, 2, 2, ash);
        n.box(x - w - 14, h + 17, w * 2 + 28, 4, dark);
        for (let j = -w - 13; j <= w + 16; j += 18) n.box(x + j, h + 17, 2, 40, dark);
      }
      n.box(x - w - 8, y + 11, 6, 400, coal); n.box(x - w - 6, y + 11, 2, 400, hot);
      n.box(x - w - 7, y + 11, w + 5, 7, dark);
    }
    function draw() {
      overcast(s, '#272b37', '#554044', '#df8651');
      for (let x = 5; x < width; x += 22 + rnd(68)) {
        const h = 86 + rnd(197);
        b.taper(x, x + 9, h, x - 9, x + 21, 440, '#594047');
        b.box(x - 3, h, 15, 5, '#382c31');
        b.box(x, 287 + rnd(65), 93, 210, '#49383f');
      }
      for (let i = 0; i < 350; i++) b.box(rnd(width), 332 + rnd(144), 4, 2, '#e5965b');
      for (const part of [[26,204,43], [227,172,56], [393,251,38], [587,139,67],
        [715,198,49], [1089,192,41], [1250,161,54], [1393,258,36], [1576,143,57], [1710,214,46]]) column(...part);
      for (const y of [267, 357]) {
        n.box(0, y, width, 12, coal); n.box(0, y, width, 2, ash);
        n.box(0, y - 19, width, 2, dark);
        for (let x = 0; x < width; x += 32) {
          n.box(x, y - 19, 2, 19, coal);
          a.rod(x, y + 10, x + 16, y + 29, 3, coal);
          a.rod(x + 16, y + 29, x + 32, y + 10, 3, coal);
        }
        n.box(0, y + 27, width, 7, coal); n.box(0, y + 29, width, 1, '#7a4e43');
      }
      n.box(0, 392, width, 428, coal);
      for (let x = 0; x < width; x += 112) {
        n.box(x - 7, 294, 15, 125, coal); n.box(x - 7, 294, 3, 117, ash);
        const u = x + 56;
        n.oval(u, 415, 47, 53, coal); n.oval(u, 415, 42, 48, ash);
        n.oval(u, 418, 33, 40, '#572e2b'); n.box(u - 33, 418, 67, 61, '#572e2b');
        n.oval(u, 419, 28, 34, hot); n.box(u - 28, 418, 57, 31, hot);
        doors.push(u);
      }
      for (let j = 0; j < 1100; j++) n.box(rnd(width), 465 + rnd(157), 13 + rnd(23), 2, j % 2 ? '#b555383a' : '#16192377');
    }
    function animate(g, t) {
      const a = pen(g);
      for (const [x, y] of tips) {
        plume(a, x, y, t * 0.34, 139, 39, 88, '#292731', 10);
        const h = 11 + 7 * sin(x + t * 13);
        a.oval(x, y - h / 2, 5, h, '#ed733b'); a.oval(x, y - 3, 2, 7, '#ffcc6e');
      }
      for (const x of doors) {
        a.oval(x, 421, 26, 19 + sin(x + t * 6.4) * 5, '#ec8b48');
        a.oval(x, 431, 25, 12 + sin(x + t * 11) * 4, '#ffcc71');
        for (let u = -24; u <= 24; u += 8) a.box(x + u, 385, 4, 65, coal);
        a.box(x - 32, 413, 65, 4, coal);
      }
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
  const makers = { parade, cutwater, salient, retort, hadrian, dover, balance };
  function make(id, s) { return makers[id]?.(s) || SA.TerrainHalls?.make(id, s); }
  return { make };
})();
