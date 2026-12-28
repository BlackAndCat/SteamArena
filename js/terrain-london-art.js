// 伦敦两处地标的初绘。全景带随相机视差移动，铁栏、梁桥和摆锤始终锁定本局世界坐标。
window.SA = window.SA || {};
SA.TerrainLondonArt = (() => {
  const { pen, brass, steel } = SA.TerrainMachinery;
  const { sin, cos, round, PI } = Math, tau = 2 * PI;
  const stone = ['#171b23', '#232832', '#32363e', '#47484b', '#5d5a56', '#756e62', '#998974', '#c2ad8a', '#ecd4a6'];

  // 横砌石券按全图坐标算拱心，绝不从缓存块的左边重新排砖。最高一条踏面磨亮边压在真实落点上。
  function ashlar(lx, x, top, H, put, gy, hash) {
    const u = (x + 192) % 240 - 120, offset = Math.abs(u), cap = round(gy(x - u)) + 80;
    const slope = gy(x + 1) - gy(x - 1) > 0.8;
    const vault = cap + round(112 * (1 - Math.sqrt(Math.max(0, 1 - ((offset + 44) / 128) ** 2))));
    for (let y = top - 16; y < H; y++) {
      const d = y - top, row = Math.floor(y / 26), v = y % 26, a = x + (row % 2) * 34;
      const joint = a % 68, tone = hash(Math.floor(a / 68), row);
      let k = 3 + (tone > 0.69 ? 1 : tone < 0.19 ? -1 : 0);
      if (v < 2 || joint < 2) k = 1;
      else if (v === 2 || joint === 2) k++;
      else if (v > 22 || joint > 64) k--;
      if (d > 200) k--;
      // 尖拱内退两道券脚，深处只留极窄的采光窗和竖肋。
      if (d > 29 && offset < 101 && y >= vault - 16) {
        const j = Math.min(y - vault, 84 - offset);
        if (j < 0) k = j === -16 || j === -3 ? 6 : j < -10 ? 3 : 4;
        else if (j < 9) k = j === 7 ? 4 : 1;
        else if (j < 16) k = j < 13 ? 3 : 2;
        else k = offset > 58 || (y > cap + 78 && (offset === 26 || offset === 27)) ? 1 : 0;
      }
      // 近侧厚石鼻、斜凿边及下层悬挑腰线。踏面后沿略向上投影，不能遮住车轮前缘。
      if (d <= 27) {
        if (d < 0) k = d === -16 ? 7 : d === -15 || d === -3 ? 3 : 5;
        else k = d < 2 ? 8 : d < 5 ? 6 : d < 11 ? 4 : d < 16 ? 2 : d === 17 ? 6 : d < 22 ? 4 : 1;
        if (slope) k -= 2;
        if (d > 1 && (x + 12) % 30 < 2) k--;
        if (hash(x, y) < 0.09) k--;
      }
      put(lx, y, stone[Math.max(0, k)]);
    }
  }

  // 泰晤士河两岸。远处的吊臂、烟囱与河桥落在水雾里，尖塔和飞扶壁单独放在近景带。
  function tower(ter, scene, sheet) {
    const { width, back: b, near: n, skyBand, rnd, mix, plumes } = scene;
    const slate = '#48545b', edge = '#a7a28f', wall = '#787b75', shade = '#555f61', glass = '#364850';
    const a = pen(n.g);
    function turret(x, y, w, h) {
      n.box(x - w, y, 2 * w, 810 - y, shade);
      n.box(x - w + 3, y, w * 1.22, 810 - y, wall);
      n.taper(x, x, y - h, x - w - 6, x + w + 6, y, slate);
      n.taper(x, x, y - h + 3, x - w - 4, x - 0.26 * w, y, '#68777a');
      n.line(x, y - h - 18, x, y - h + 5, glass);
      n.oval(x, y - h - 5, 3, 3, '#b59861');
      for (let j = 0; j < 3; j++) {
        const v = y - h * (0.12 + 0.21 * j), r = (y - v) / h;
        n.box(x - (w + 5) * (1 - r), v, 2 * (w + 5) * (1 - r), 2, shade);
      }
      for (let i = 0; i < 5; i++) {
        const base = y + i * 128;
        for (const d of [-1, 1]) {
          const cx = x + d * w * 0.36, r = w * 0.22;
          n.taper(cx, cx, base + 18, cx - r, cx + r, base + 43, glass);
          n.box(cx - r, base + 43, 2 * r + 1, 66, glass);
          n.box(cx - r + 2, base + 45, 2 * r - 4, 61, d > 0 ? '#596464' : '#b8a27a');
          n.box(cx - 1, base + 31, 2, 78, shade);
          n.box(cx - r, base + 63, 2 * r, 3, shade);
        }
        n.box(x - w - 4, base, 2 * w + 8, 9, slate);
        n.box(x - w - 5, base - 2, 2 * w + 10, 3, edge);
        n.box(x - w + 1, base + 6, 4, 120, '#908e80');
        n.box(x + w - 5, base + 6, 3, 120, '#454e55');
      }
    }
    function draw() {
      for (let i = 0; i < 570; i += 4) skyBand.box(0, i, 1, 4, mix('#687f88', '#e6d2ae', Math.min(i / 330, 1)));
      for (let i = 0; i < 156; i++) {
        const x = rnd(width), h = 18 + rnd(93), w = 8 + rnd(37), y = 424 - h;
        const c = i < 88 ? '#a9aaa0' : '#919a96';
        b.box(x, y, w, h, c);
        b.taper(x + 9, x + w - 5, y - 12, x - 1, x + w, y, c);
        if (i % 5 === 1) {
          b.taper(x, x + 8, y - h, x - 4, x + 11, y, c);
          b.box(x - 3, y - h, 14, 5, c);
          for (let j = 0; j < 9; j++) b.oval(x + j * 10, y - h - j * 5, 8 + j * 2, 6 + j, '#727c7c22');
        }
      }
      b.box(0, 418, width, 152, '#adb3a4');
      for (let i = 0; i < 560; i++) b.box(rnd(width), 422 + rnd(143), 5 + rnd(76), 1 + rnd(2), i % 4 ? '#c7c6af' : '#87979a');
      for (let x = 0; x < width; x += 112) {
        b.box(x - 9, 407, 18, 49, '#717e7c');
        b.box(x, 405, 112, 6, '#747f7b');
        for (let j = 0; j < 112; j++) b.box(x + j, 409, 1, 4 + 32 * (1 - Math.sqrt(1 - ((j - 56) / 56) ** 2)), '#838e86');
      }
      // 雾在水线以下逐层加厚。尖塔之间留出能看穿的拱腹，拱脚落在外侧石墩上。
      for (let i = 0; i < 95; i++) b.box(rnd(width), 374 + rnd(107), 40 + rnd(296), 1 + rnd(9), '#f7e5c033');
      for (let j = 0; j < 820; j += 6) if (j >= 498) n.box(0, j, width, 6, mix('#abb3a5', '#485861', Math.min(1, (j - 498) / 234)));
      // 开场镜头会越过阶道看见河岸。烟道直通下方厂房，屋脊和砖座压住筒底，整排落在飞扶壁后方。
      for (const [x, y] of [[1012, 324], [1071, 263], [1304, 324]]) {
        n.taper(x - 8, x + 7, y, x - 18, x + 16, 566, '#6d6963');
        n.taper(x - 7, x - 4, y, x - 16, x - 10, 566, '#898174');
        for (let j = y + 22; j < 525; j += 47) n.box(x - 9 - (j - y) / 28, j, 18 + (j - y) / 14, 3, '#565c5b');
        n.box(x - 11, y, 22, 8, shade); plumes.push([x, y]);
      }
      for (const [x, w] of [[947, 183], [1244, 135]]) {
        n.box(x, 554, w, 266, '#646964');
        n.taper(x + 20, x + w - 26, 530, x - 4, x + w + 4, 558, shade);
        n.box(x - 4, 558, w + 8, 5, slate);
        for (let j = x + 8; j < x + w - 14; j += 21) {
          n.box(j, 575, 13, 31, slate); n.box(j + 2, 577, 9, 25, '#a19478');
          n.box(j + 5, 578, 2, 26, shade); n.box(j, 587, 12, 2, shade);
        }
      }
      turret(431, 247, 32, 146);
      for (const [x, y, dir] of [[625, 116, 1], [628, 116, -1], [1402, 213, -1]]) {
        for (let j = 0; j < 271; j++) {
          const v = y + 111 + j * 0.68;
          const arch = v + 18 + 130 * (1 - Math.sqrt(1 - (j / 271) ** 2));
          n.box(x + j * dir, v, 1, arch - v, wall);
          n.box(x + j * dir, v - 9, 1, 10, slate); n.box(x + j * dir, v - 10, 1, 2, edge);
          n.box(x + j * dir, arch - 4, 1, 13, shade);
          if (j % 27 < 2) n.box(x + j * dir, v, 1, arch - v - 4, '#666d6b');
        }
        if (x === 1402) {
          // 右侧石券两端都砌入塔身，远景平移到边缘时也不能露出悬空的断头。
          turret(1133, 349, 26, 130);
          turret(1402, 299, 47, 174);
        } else turret(x + 273 * dir, y + 245, 22, 109);
      }
      // 主塔正墙。高窗用成对尖券和三叶石花，薄铜落水管贴着扶壁的背光侧下行。
      n.box(497, 111, 246, 709, wall);
      for (let i = 0; i < 37; i++) {
        n.box(497, 110 + i * 19, 246, 1, '#636968');
        for (let j = i % 2 * 21; j < 246; j += 42) n.box(497 + j, 110 + i * 19, 1, 19, '#636968');
      }
      for (const y of [126, 362, 598]) {
        for (const x of [568, 624, 680]) {
          for (let j = -24; j <= 24; j++) {
            const h = 54 * (1 - Math.sqrt(1 - ((Math.abs(j) + 18) / 42) ** 2));
            n.box(x + j, y + h, 1, 198 - h, Math.abs(j) > 20 ? edge : glass);
          }
          for (const d of [-1, 1]) {
            n.box(x + d * 9 - 6, y + 71, 12, 120, d < 0 ? '#857965' : '#59696a');
            n.taper(x + d * 9, x + d * 9, y + 54, x + d * 9 - 6, x + d * 9 + 5, y + 71, '#c5aa76');
            for (const v of [102, 144, 182]) n.box(x - 18, y + v, 36, 4, slate);
          }
          for (const d of [0, 1, 2]) n.oval(x + 8 * sin(tau * d / 3), y + 40 - 8 * cos(tau * d / 3), 5, 6, '#bba477');
        }
        n.box(497, y + 205, 246, 11, shade); n.box(497, y + 205, 246, 3, edge);
      }
      for (const x of [503, 744]) {
        turret(x, 65, 31, 145);
        a.rod(x + 27, 72, x + 27, 790, 6, '#484948');
        for (let v = 81; v < 800; v += 46) n.box(x + 22, v, 10, 4, '#967e5f');
      }
      for (let i = 0; i < 24; i++) n.box(0, 276 + i * 13, width, 13, '#e8dcb3' + (8 + i * 2).toString(16).padStart(2, '0'));
    }

    // 每八级一段铸铁栏，底脚逐个扣在同一块踏石上。纹样只烘一次，不在行驶中逐像素重画。
    const { pitch, rise } = ter.def.stairs, span = pitch * 8;
    const rail = sheet(span, 100 + rise * 8), p = pen(rail.g);
    for (let i = 0; i < 8; i++) {
      const x = i * pitch + 10, y = 90 + i * rise, wide = i % 4 === 0;
      p.rod(x, y, x, y - 72, wide ? 7 : 3, '#252e34');
      if (wide) {
        p.rod(x - 2, y, x - 2, y - 72, 1, '#ad9d79');
        p.box(x - 7, y - 14, 14, 12, '#3a3a38'); p.box(x - 7, y - 15, 14, 2, '#be9e68');
        p.oval(x, y - 75, 5, 6, '#433a35'); p.oval(x - 1, y - 77, 3, 3, '#c79b56');
      }
      for (const d of [-1, 1]) for (let j = 0; j < 40; j++) {
        const a = j * 0.145, r = 10 - j * 0.19, u = d * (9 + r * cos(a));
        rail.box(x + u, y - 40 + u * rise / pitch + 1.52 * r * sin(a), 2, 2, '#343d40');
      }
    }
    for (const y of [18, 61]) {
      p.rod(0, y, span, y + 8 * rise, 4, '#252d32');
      p.rod(0, y - 2, span, y - 2 + 8 * rise, 1, '#b09b75');
    }
    // 栏杆固定在后侧墙体。路面中弹后不能把整段八级石栏拉进一个弹坑。
    const top = ter.at(ter.bounds.left);
    function structure(g) {
      for (let i = 0; i * span < ter.len - 96; i++)
        g.drawImage(rail.c, ter.x0 + 48 + i * span, top + i * 8 * rise - 90);
    }
    return { draw, structure };
  }

  // 黄铜件先生成像素底图。轮齿沿分度圆等距排列，配对轮按齿数反向转动。
  function gear(sheet, teeth) {
    const r = teeth * 5, w = r + 10, a = sheet(2 * w, 2 * w), p = pen(a.g);
    const metal = ['#231e23', '#412e26', '#614632', '#886038', '#b2844b', '#d5ae6b'];
    a.g.translate(w, w);
    for (let i = 0; i < teeth; i++) {
      a.g.save(); a.g.rotate(i * tau / teeth);
      a.box(-8, -r - 6, 16, 16, metal[0]); a.box(-7, -r - 5, 13, 16, metal[3]);
      a.box(-6, -r - 5, 11, 2, metal[5]); a.box(3, -r - 3, 3, 10, metal[2]); a.g.restore();
    }
    for (const [size, k] of [[r - 5, 0], [r - 8, 5], [r - 10, 3], [r - 19, 2], [r - 23, 4], [r - 26, 0]])
      a.oval(0, 0, size, size, metal[k]);
    a.g.globalCompositeOperation = 'destination-out';
    a.oval(0, 0, r - 30, r - 30, metal[0]);
    a.g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 8; i++) {
      a.g.save(); a.g.rotate(i * PI / 4);
      a.taper(-11, 11, 0, -17, 17, r - 19, metal[0]);
      a.taper(-8, 8, 0, -14, 14, r - 23, metal[3]);
      a.box(-8, 0, 3, r - 24, metal[4]); a.box(-4, 0, 9, r - 27, metal[2]); p.bolt(0, r - 16, metal);
      a.g.restore();
    }
    for (const [size, k] of [[40, 0], [37, 4], [33, 2], [26, 3], [22, 0], [16, 2], [11, 1]])
      a.oval(0, 0, size, size, metal[k]);
    return a.c;
  }

  // 车道后方的彩窗钟面。铅条、刻度、辐条和两根指针全部用几何形状，空隙透入斜阳。
  function dial(scene) {
    const { width, near: n, back: b, rnd, mix } = scene, g = b.g, a = pen(g);
    const ink = '#27232a', metal = '#584338', rim = '#a47c50';
    b.box(0, 0, width, 570, '#342a2a');
    for (let x = 0; x < width; x += 64) {
      b.box(x + 3, 0, 57, 570, '#44352f');
      for (let y = 0; y < 570; y += 42) b.box(x + 4, y, 55, 3, ink);
    }
    for (const cx of [width / 2 - 87, width / 2 - 87 - 780, width / 2 - 87 + 780]) {
      g.save(); g.translate(cx, 204);
      for (const [r, c] of [[388, ink], [375, rim], [368, metal], [357, ink], [344, '#c99c65'], [337, '#826a51'],
        [328, '#e2be7e'], [301, ink], [295, '#f4d898'], [242, metal], [231, '#c5a76e'], [219, '#ffde92']])
        b.oval(0, 0, r, r, c);
      for (let i = 0; i < 60; i++) {
        g.save(); g.rotate(i * tau / 60);
        const main = i % 5 === 0;
        b.box(-2, -336, 5, 36, ink);
        b.box(main ? -8 : -3, -294, main ? 16 : 6, main ? 53 : 22, metal);
        if (main) {
          b.box(-4, -289, 7, 44, ink);
          b.box(-4, -241, 9, 199, '#745139');
          b.box(-2, -241, 3, 196, '#ab7a47');
          b.taper(0, 0, -217, -26, 26, -166, '#8e714c');
          b.taper(-26, 26, -166, 0, 0, -125, '#8e714c');
          const c = i % 10 ? '#9ba981' : '#d58c53';
          b.taper(0, 0, -204, -19, 19, -166, c);
          b.taper(-19, 19, -166, 0, 0, -135, c);
          b.box(-1, -211, 3, 79, metal);
          b.oval(0, -348, 8, 8, ink); b.oval(-1, -350, 4, 4, rim);
        } else b.box(-1, -218, 2, 174, '#76452646');
        g.restore();
      }
      for (const [angle, len] of [[-0.83, 159], [1.11, 251]]) {
        g.save(); g.rotate(angle); b.taper(0, 0, -len, -16, 16, -len + 42, ink);
        b.box(-6, -len + 35, 13, len + 6, ink); b.box(-5, -len + 32, 3, len + 3, metal);
        b.oval(0, 51, 18, 18, ink); b.oval(0, 51, 10, 10, '#efc887'); g.restore();
      }
      a.wheel(0, 0, 41, 0, brass);
      g.restore();
    }
    // 两边的承轴架长期处在背光中。向下过渡至轴井，让桥下的空隙始终有深色衬底。
    for (let y = 388; y < 820; y += 5) {
      n.box(0, y, width, 5, y < 505 ? '#382525' + round((y - 388) * 2.16).toString(16).padStart(2, '0')
        : mix('#382525', '#17171f', Math.min(1, (y - 505) / 181)));
    }
    const p = pen(n.g);
    for (const x of [84, 418, 1198, 1532]) {
      p.beam(x - 166, 388, x, 200, 33, steel);
      p.beam(x + 166, 388, x, 200, 33, steel);
      // 两根斜撑压在同一根水平承梁上，梁端的铆接座对准斜撑中心。
      p.beam(x - 182, 388, x + 182, 388, 28, steel);
      for (const d of [-1, 1]) p.plate(x + d * 166 - 15, 370, 30, 34, steel);
      n.box(x - 29, 0, 58, 820, ink); n.box(x - 24, 0, 13, 820, metal);
      for (let y = 8; y < 620; y += 87) {
        n.box(x - 34, y, 68, 15, ink); n.box(x - 31, y + 1, 62, 2, '#937651');
        for (const d of [-1, 1]) p.bolt(x + d * 24, y + 7, brass);
      }
      p.chain(x + 57, -7, 624);
    }
    for (let i = 0; i < 28; i++) {
      const x = 302 + rnd(955), w = 4 + rnd(66);
      n.taper(x, x + w, 0, x + 216, x + 216 + w * 1.4, 616, i % 3 ? '#ffe8a30e' : '#ffd68b1e');
    }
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
    for (let i = 0; i < 24; i++) {
      g.save(); g.rotate(i * tau / 24);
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
    for (let i = 0; i < 12; i++) a.bolt(68 * cos(tau * i / 12), 68 * sin(tau * i / 12));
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
      for (const x of [326, 1330]) {
        wheel(g, large, x, 478, a); wheel(g, small, x + 304, 250, -a * 48 / 28 + phase);
      }
      for (let i = 0; i < 94; i++) {
        const u = (i * 0.381966 + t * 0.066) % 1;
        g.fillStyle = i % 3 ? '#ffe5a17e' : '#ffc660aa';
        g.fillRect(round(35 + i * 227 % 1654 + 67 * u + sin(i + t) * 8), round(u * 575), 2, i % 3 ? 1 : 3);
      }
    }
    function structure(g, t) {
      const { ox, oy, current, length, half } = work, a = t * -0.09;
      for (let x = ox - 1140; x <= ox + 1140; x += 760) {
        wheel(g, large, x, top + 236, a);
        wheel(g, small, x + 380, top + 236, -a * 48 / 28 + PI / 28);
      }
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
    if (ter.works?.stairs) return tower(ter, scene, sheet);
    if (ter.works?.clock) return clock(ter, scene, sheet);
  }
  return { make, ashlar, rolling, log };
})();
