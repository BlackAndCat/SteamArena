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
  const makers = { parade, cutwater, salient };
  function make(id, s) { return makers[id]?.(s); }
  return { make };
})();
