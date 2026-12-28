// 工业巨构。背板只烘焙一次，运转中的传动件读战斗时钟，战斗层外形完全取自场内实体。
window.SA = window.SA || {};
SA.TerrainIndustrial = (() => {
  const { pen, brass, steel, rust, plume } = SA.TerrainMachinery;
  const { sin, cos, round, PI } = Math, G = SA.K.CELL * 2;
  const worn = ['#292328', '#433032', '#6d4936', '#986740', '#b99158', '#e8c68b'];
  const iron = ['#10161d', '#1c242c', '#303b43', '#45545a', '#777d77', '#cbc4a8'];

  // 差分机的同轴位轮分层交错，转动时凸齿从狭缝依次掠过。不在滚筒上印字或加读数。
  function engine(s) {
    const { back: b, near: n, width, mix, rnd } = s, a = pen(n.g);
    const rods = [], drums = [];
    function draw() {
      for (let y = 0; y < 570; y += 4) {
        const color = mix('#231e2a', '#856044', y / 570);
        s.skyBand.box(0, y, 1, 4, color); b.box(0, y, width, 4, color);
      }
      // 后排细轴透过铜窗，随镜头有另一层视差。
      for (let x = 0; x < width; x += 56) {
        b.box(x, 0, 13, 570, '#38292b'); b.box(x + 5, 0, 3, 570, '#604132');
        for (let y = 49; y < 570; y += 68) {
          b.box(x + 11, y, 41, 38, '#58372e'); b.box(x + 16, y, 25, 38, '#976441');
          b.box(x + 22, y, 7, 38, '#bf8755'); b.box(x + 11, y + 18, 41, 5, '#503130');
        }
      }
      for (let x = 224; x < width; x += 448) {
        a.wheel(x, 307, 212, x, worn, 62);
        for (const d of [-1, 1]) {
          const u = x + d * 187;
          a.beam(u, 0, u, 820, 61, iron);
          for (let j = 0; j < 3; j++) a.box(u - 22 + j * 16, 0, 7, 820, '#21232a');
          for (const h of [63, 212, 440, 643]) {
            a.plate(u - 39, h, 78, 31, worn); a.plate(u - 34, h + 31, 68, 13, iron);
          }
          rods.push({ x: u, phase: x + d * 1.56 });
        }
        for (let i = -1; i <= 1; i++) {
          const u = x + i * 97, h = i ? 135 : 72, count = i ? 6 : 8;
          a.beam(u, 0, u, 820, 21, worn);
          for (let j = 0; j < count; j++) {
            const v = h + j * 60;
            a.oval(u, v + 45, 44, 7, '#312228');
            a.box(u - 44, v, 88, 45, worn[0]);
            for (let k = -42; k < 42; k += 2) {
              const f = Math.sqrt(1 - k * k / 1800), y = v + round(f * 5);
              const index = Math.max(1, round(2.6 + 1.7 * cos((k + 12) / 17)));
              a.box(u + k, y, 2, 40, worn[index]);
              a.box(u + k, y + 1, 2, 3, worn[index + 1]);
              a.box(u + k, y + 35, 2, 3, worn[index - 1]);
            }
            for (let k = -39; k <= 39; k += 12) a.box(u + k, v + 42, 7, 7, worn[2]);
            drums.push({ x: u, y: v + 11, phase: rnd(700) / 100, dir: (j + i) % 2 ? 1 : -1 });
          }
          for (const v of [h - 17, h + count * 60 - 8]) a.plate(u - 47, v, 94, 16, iron);
        }
        for (const y of [29, 563, 755]) {
          a.beam(x - 224, y, x + 224, y, 24, iron);
          for (const d of [-1, 1]) a.beam(x + d * 185, y, x + d * 66, y + 88, 15, worn);
        }
      }
      n.box(0, 0, width, 820, '#57474b70');
    }
    function animate(g, t) {
      const p = pen(g);
      // 凸轮先蓄力，越过死点才送进下一齿。相邻滚轮反向，连杆共用同一根偏心轴。
      for (const r of drums) {
        const f = t * 0.67 + r.phase, turn = (Math.floor(f) + Math.min(1, (f % 1) * 3)) * 0.48;
        for (let i = 0; i < 9; i++) {
          const k = i * 2 * PI / 9 + turn * r.dir, w = cos(k);
          if (w < 0.1) continue;
          const x = r.x + sin(k) * 41, y = r.y + w * 4;
          p.box(x - w * 4, y, w * 9, 19, '#42272b94'); p.box(x - w * 4, y + 19, w * 9, 2, '#cd9f6091');
        }
      }
      for (const r of rods) {
        const k = r.phase + t * 2.13, x = r.x, y = 287 + sin(k) * 106;
        p.beam(x, y - 161, x, y + 204, 14, worn);
        p.plate(x - 23, y - 23, 46, 52, worn); p.wheel(x, y, 17, k, worn, 12);
      }
      // 铜轮在高处显形，行车高度的暗车和升降柱由一片暖灰背光衬出。
      for (let y = 0; y < 820; y += 12) {
        g.globalAlpha = 0.09 + Math.min(0.55, Math.max(0, y - 115) / 587);
        p.box(0, y, width, 12, '#80706a');
      }
      g.globalAlpha = 1;
    }
    return { draw, animate, overcast: true };
  }

  // 每根柱单独抬升。顶面不随警告抖动，振动的齿条、松动的销轴和喷口在实际缝隙内侧。
  function rams(a, ter, cam, t, front) {
    if (front) return;
    const { box, rod, plate, bolt, wheel } = a, { cells } = ter.works.motion;
    for (const c of cells) {
      if (c.r.x < cam.x - 60 || c.l.x > cam.x + cam.w + 60) continue;
      const x = c.x, y = round(c.y), l = c.l.x, w = c.r.x - l, h = cam.y + cam.h - y + 80;
      const shake = c.warn ? round(2 * sin(t * 89 + x)) : 0;
      box(l, y, w, h, '#121821'); box(l + 6, y + 7, w - 12, h, '#393836');
      // 旧石砌柱芯上嵌一副铸铁闸板。石块接缝错列，向下被油渍和井道阴影吞没。
      for (let j = 0; j < h / 37; j++) {
        const v = y + 39 + 37 * j;
        for (let k = 0; k < 3; k++) {
          const u = x - 87 + 58 * k + (j % 2 ? 3 : 0), q = sin(x + j * 7 + k * 81);
          box(u, v, 57, 35, q > 0.6 ? '#514c42' : q < -0.4 ? '#373837' : '#47443e');
          box(u, v, 57, 2, '#6c6251'); box(u + 3, v + 32, 54, 3, '#26272a');
        }
        box(x - 86, v, 172, 36, '#121724' + (j > 5 ? '9d' : '4b'));
      }
      for (const d of [-1, 1]) {
        const u = x + d * 70;
        rod(u, y + 5, u, y + h, 28, iron[0]); rod(u, y + 5, u, y + h, 19, iron[2]);
        rod(u - 5, y + 5, u - 5, y + h, 3, iron[4]);
        for (let v = y + 54; v < y + h; v += 29) {
          bolt(u, v, iron); box(u + d * 16 - 4, v + shake, 9, 14, worn[2]);
        }
      }
      plate(x - 46, y + 44, 92, 108, iron);
      if (c.h > 2 * G) {
        // 长行程柱露出较大的减速齿轮，短柱上的双缸连杆则直接推动顶盖。
        wheel(x, y + 97 + shake, 39, c.y / 33, worn, 18);
      } else {
        for (const d of [-1, 1]) {
          const u = x + d * 23;
          a.beam(u, y + 58, u, y + 138, 12, worn);
          plate(u - 12, y + 79 + shake, 25, 55, iron);
          box(u - 9, y + 98 + shake, 19, 8, worn[3]);
        }
        a.beam(x - 28, y + 64 + shake, x + 28, y + 64 + shake, 11, worn);
      }
      for (let j = 0; j < 5; j++) box(x - 28, y + 170 + j * 9, 56, 5, iron[0]);
      plate(l, y + 8, w, 26, iron); box(l, y + 5, w, 6, iron[0]);
      box(l + 2, y, w - 4, 6, '#bea976'); box(l + 3, y, w - 6, 2, '#ffe2a5');
      for (let u = l + 12; u < l + w - 6; u += 13) box(u, y + 2, 3, 4, '#675744');
      for (const d of [-1, 1]) {
        const u = x + d * 82;
        plate(u - 12, y + 4 + shake, 24, 24, brass); box(u - 7, y + 6, 14, 5, '#261c21');
        const vent = u + d * 8;
        if (c.warn || c.phase) plume(a, vent, y + 5, t + (x + 1000) / 97, c.warn ? 140 : 65, 19, d * 21, '#fff8e3', c.warn ? 19 : 11);
        else if (sin(t + x + d) > 0.67) plume(a, vent, y, t, 34, 9, 10, '#b9b7a9', 6);
      }
    }
  }
  // 红砖高架渠。跨中的拱券由逐层缩进的砖带砌出，桥孔留空，能从两道拱下看到山谷与厂区。
  function arch(a, x, y, r, depth, p) {
    const { box, rod } = a;
    for (let j = -r; j < r; j += 2) {
      const h = r - Math.sqrt(r * r - j * j);
      box(x + j, y, 2, h + 28, p[2]);
    }
    for (const d of [-1, 1]) {
      const u = x + d * (r - 12);
      box(u - 12, y + r, 24, depth, p[1]); box(u - 5, y + r + 20, 12, depth, p[2]);
      box(u - 15, y + r + 8, 30, 19, p[3]); box(u - 18, y + r + 12, 36, 6, p[4]);
    }
    for (let j = 0; j < 72; j++) {
      const f = (j + 0.5) * PI / 72, u = cos(f), v = sin(f);
      const X = x + (r - 5) * u, Y = y + r + 19 - (r - 5) * v;
      rod(X + u, Y - v, X - 22 * u, Y + 22 * v, Math.ceil(r * 0.046) + 1, p[j % 4 ? 3 : 2]);
      rod(X - 22 * u, Y + 22 * v, X - 29 * u, Y + 29 * v, Math.ceil(r * 0.046) + 1, p[0]);
    }
    box(x - 9, y + 13, 19, 43, p[4]); box(x - 7, y + 15, 13, 36, p[3]);
    box(x - r, y - 8, 2 * r, 19, p[1]); box(x - r, y - 7, 2 * r, 5, p[4]);
  }
  function artery(s) {
    const { back: b, near: n, width, mix, rnd } = s;
    const p = ['#41474d', '#59494b', '#78514a', '#965f4d', '#b18364'];
    function draw() {
      for (let y = 0; y < 570; y += 5) {
        const c = mix('#738d9a', '#e8ddbe', Math.min(1, y / 378));
        s.skyBand.box(0, y, 1, 5, c); b.box(0, y, width, 5, c);
      }
      for (let j = 0; j < 3; j++) for (let x = 0; x < width; x += 3) {
        const u = 2 * PI * x / width, h = 236 + 50 * j + 62 * sin(2 * u + j) + 26 * sin(7 * u - j) + rnd(7);
        b.box(x, h, 3, 570 - h, ['#acb6b6','#94a4aa','#81929a'][j]);
      }
      for (let x = 8; x < width - 55; x += 32 + rnd(48)) {
        const y = 371 + rnd(74), h = 45 + rnd(176), c = x % 3 ? '#737b7e' : '#767572';
        b.box(x, y, 66, 570 - y, c); b.box(x + 9, y - h, 16, h, c);
        b.box(x + 6, y - h - 7, 22, 8, c); b.box(x + 10, y - h + 16, 14, 5, '#bab9aa');
        for (let j = 0; j < 9; j++) b.box(x + 5 + j * 7, y + 11, 4, 13, j % 4 ? '#c6a773' : '#545a62');
        // 远烟沿风向拉开，整道只染一次，避免透叠成与前景破口等亮的烟球。
        const drift = 62 + rnd(76), lift = 46 + rnd(61), soot = rnd(3);
        if (soot) for (let j = 0; j < lift; j += 3) {
          const u = j / lift, v = x + 17 + drift * u * u;
          const w = (6 + u * 24 + 4 * sin(u * 14 + x)) * Math.min(1, 5 * (1 - u));
          b.box(v - w, y - h - 10 - j, w * 2, 3, soot === 1 ? '#606f7a3c' : '#ebe7d835');
        }
      }
      const a = pen(n.g);
      // 两座远岸吊架的桁梁横跨烟囱群。垂下的空钩只在远景，和车道上的阀闸错开。
      for (const [x, y, d] of [[492, 157, -1], [1380, 205, 1]]) {
        const far = pen(b.g), tint = ['#667781','#75848a','#768289','#808987','#969d96'];
        for (const j of [-1, 1]) far.beam(x + j * 38, 517, x + j * 8, y, 11, tint);
        far.beam(x - d * 48, y, x + d * 165, y, 12, tint);
        far.beam(x, y - 55, x, y + 12, 9, tint);
        far.rod(x - d * 42, y, x, y - 55, 3, tint[1]); far.rod(x + d * 158, y, x, y - 55, 3, tint[1]);
        far.rod(x + d * 149, y, x + d * 149, y + 66, 2, tint[0]);
        far.oval(x + d * 149, y + 69, 4, 7, tint[0]);
        for (let k = 0; k < 6; k++) far.rod(x - 11 - 4 * k, y + k * 44, x + 14 + 4 * k, y + 44 + k * 44, 5, tint[1]);
      }
      for (let x = 112; x < width; x += 224) {
        arch(a, x, 358, 112, 377, p);
        a.beam(x - 112, 333, x + 112, 333, 23, p);
        for (let j = -103; j <= 95; j += 18) a.rod(x + j, 295, x + j, 320, 3, p[0]);
        a.rod(x - 112, 295, x + 112, 295, 3, p[0]);
        if ((x - 112) % 672 === 0) {
          a.plate(x - 30, 251, 60, 110, p);
          a.rod(x, 197, x, 251, 24, p[1]); a.plate(x - 21, 185, 42, 13, p);
          a.wheel(x, 290, 21, 0.5, p);
        }
      }
      for (let y = 203; y < 820; y += 9) n.box(0, y, width, 9, y < 325 ? '#abc2cb29' : y < 505 ? '#aec2cc61' : '#aec2cca6');
    }
    function animate(g, t) {
      const a = pen(g);
      // 砖桥上的低压排气细而横飘，和战斗层竖直的高压白汽分开。
      for (let x = 112; x < width; x += 672) for (let j = 0; j < 62; j += 2) {
        const u = j / 62, w = (7 + 15 * u + 4 * sin(13 * u - 3 * t + x)) * Math.min(1, 5 * (1 - u));
        a.box(x + 83 * u * u - w, 183 - j, w * 2, 2, '#eee5ce55');
      }
      for (let i = 0; i < 28; i++) {
        const x = ((i * 173 + t * 10) % (width + 352)) - 176;
        a.oval(x, 284 + (i * 71) % 336 + sin(t * 0.52 + i) * 14, 160, 25, '#f0f4ee0e');
      }
    }
    return { draw, animate, overcast: true };
  }
  // 冷凝水珠沿红铜管背向下淌。大管和砖座不随弹坑凹陷，顶部栈道和被掀开的铁皮才读现时剖面。
  function pipeline(a, ter, cam, t, front) {
    if (front) return;
    const { box, rod, bolt, plate, wheel } = a;
    const l = Math.floor(cam.x - 32), r = Math.ceil(cam.x + cam.w + 32);
    const y = Math.round(ter.works.climate.mainY) + 41;
    for (let x = Math.floor((l - 160) / 320) * 320; x < r + 160; x += 320) arch(a, x, y + 105, 160, 620, rust);
    for (let x = Math.floor(l / 80) * 80; x < r; x += 80) {
      const v = ter.at(x);
      if (v < y - 22) {
        a.beam(x, v + 8, x, y + 18, 11, iron);
        a.beam(x, v + 12, x + 80, y + 21, 7, iron);
      }
    }
    box(l, y, r - l, 108, '#201b23');
    for (const [v, h, color] of [[3, 98, '#52282b'], [6, 79, '#70342b'], [10, 60, '#994a32'],
      [12, 38, '#b5623b'], [19, 12, '#d18c59'], [20, 3, '#f5cb86'], [90, 3, '#7e4141']])
      box(l, y + v, r - l, h, color);
    for (let x = Math.floor(l / 14) * 14; x < r; x += 14) {
      const h = sin(x * 3.16);
      box(x, y + 7, 3 + h * 2, 12 + 21 * (h + 1), '#40252a3a');
      box(x, y + 60, 7, 3, '#6a352e');
      if (h > 0.51) box(x + 5, y + (t * 19 + x + 2000) % 85, 2, 4, '#fee1b49e');
    }
    for (let x = Math.floor((l - 50) / 192) * 192; x < r + 50; x += 192) {
      plate(x - 15, y - 6, 30, 120, iron);
      for (const d of [-1, 1]) {
        rod(x + d * 16, y, x + d * 16, y + 107, 6, worn[3]);
        for (let v = 4; v < 108; v += 15) bolt(x + d * 15, y + v, worn);
      }
      if (x % 576 === 0) {
        plate(x - 52, y + 24, 104, 59, iron);
        wheel(x, y + 52, 38, 0.31, rust); wheel(x, y + 52, 12, 0, brass);
      }
    }
    for (let x = l; x < r; x++) {
      const v = round(ter.at(x));
      box(x, v, 1, 21, iron[0]); box(x, v, 1, 3, '#fee3a9');
      box(x, v + 4, 1, 11, x % 8 ? iron[3] : iron[1]); box(x, v + 18, 1, 2, worn[4]);
      if (x % 16 === 0) box(x, v + 9, 3, 3, iron[5]);
    }
  }
  // 硬式飞艇侧影。沿龙骨计算每一站的肋圈截面，同一张蒙皮、吊舱与尾舵贴图供不同距离的船复用。
  function airship() {
    const c = document.createElement('canvas'); c.width = 820; c.height = 312;
    const a = pen(c.getContext('2d')), { box, rod, oval } = a;
    const linen = ['#514949','#77665b','#99836b','#b7a383','#d5c39f','#e7d9b6','#ffe9b3'];
    const radius = x => 115 * Math.sqrt(Math.max(0, 1 - ((x - 386) / 374) ** 2)) * (0.73 + x / 1310);
    for (const d of [-1, 1]) {
      for (let x = 49; x <= 190; x++) {
        const h = Math.min(128, 34 + (x - 49) * 3, 180 - (x - 64) * 0.92);
        box(x, 139, 1, d * h, x < 80 ? '#894937' : linen[3]);
        if (x % 12 === 0) box(x, 139, 1, d * h, linen[1]);
      }
      rod(86, 139 + d * 127, 204, 139 + d * 58, 5, linen[1]);
    }
    for (let x = 13; x < 760; x++) {
      const r = radius(x), y = 139 - r;
      box(x, y - 2, 1, r * 2 + 4, linen[0]);
      let v = y;
      for (const [j, m] of [[3,-0.86],[5,-0.64],[4,-0.37],[3,0.12],[2,0.46],[1,0.78],[0,1]]) {
        const end = 139 + r * m;
        box(x, v, 1, end - v + 1, linen[j]); box(x, end - 1, 1, 2, linen[Math.max(0, j - 1)]); v = end;
      }
      if (x > 642 && x < 674 || x > 114 && x < 129) box(x, y, 1, 2 * r, '#91442f91');
    }
    for (let j = 1; j < 27; j++) {
      const x = 386 - 374 * cos(j * PI / 27), h = radius(x);
      for (let y = -h; y < h; y++) {
        const dx = (x - 386) * 0.023 * (1 - y * y / (h * h));
        box(x + dx, 139 + y, 2, 1, '#4439417d'); box(x + dx + 2, 139 + y, 1, 1, '#f3d09a60');
      }
    }
    for (let x = 182; x < 665; x += 38) {
      rod(x, 139 + radius(x), x + (x < 410 ? 57 : -54), 271, 2, iron[1]);
      rod(x, 139 + radius(x), x + (x < 410 ? 96 : -93), 263, 1, iron[3]);
    }
    a.beam(200, 265, 652, 265, 10, worn); a.plate(302, 264, 244, 20, iron);
    a.plate(473, 275, 61, 23, worn); a.plate(225, 261, 50, 14, iron);
    for (let i = 0; i < 20; i++) box(309 + i * 12, 268, 8, 8, i % 4 ? '#f5cc80' : '#533d38');
    for (const x of [202, 593]) {
      oval(x, 252, 42, 13, iron[1]); oval(x, 249, 29, 7, worn[3]);
      rod(x - 39, 222, x - 45, 288, 5, iron[1]); a.bolt(x - 42, 252);
    }
    rod(718, 139, 794, 139, 5, iron[1]); oval(756, 139, 11, 19, worn[2]);
    return c;
  }
  function mooring(s) {
    const { back: b, near: n, width, rnd, mix } = s, ship = airship();
    function draw() {
      for (let y = 0; y < 570; y += 4) {
        const color = mix('#466682', '#f5e1be', Math.min(1, y / 540));
        s.skyBand.box(0, y, 1, 4, color); b.box(0, y, width, 4, color);
      }
      // 细云在远处，底下的山巅露出云海。一排较暗的塔尖把云层压到桥下。
      for (let i = 0; i < 92; i++) b.oval(rnd(width), 50 + rnd(361), 55 + rnd(164), 2 + rnd(10), '#f7f2da1e');
      for (let x = 0; x < width; x += 2) {
        const u = x / width * 2 * PI, h = 484 - 83 * Math.abs(sin(3 * u + 0.4)) + 29 * sin(9 * u) + 8 * sin(24 * u) + rnd(5);
        b.box(x, h, 2, 570 - h, '#86959a');
      }
      for (let x = 81; x < width; x += 294) {
        const y = 353 + rnd(129);
        b.box(x - 24, y, 48, 202, '#697b85'); b.box(x - 3, y - 65, 7, 68, '#566976');
        b.box(x - 31, y, 62, 9, '#687880'); b.box(x - 15, y - 32, 30, 32, '#76868b');
        for (let k = -1; k <= 1; k++) b.box(x - 2 + k * 11, y - 22, 4, 11, '#e2c17e');
      }
      for (let j = 0; j < 4; j++) for (let x = 0; x < width + 80; x += 37 + rnd(43)) {
        const y = 495 + j * 65 + rnd(75), h = 25 + rnd(54);
        n.oval(x, y, 113, h, ['#e8e6d6','#c4d2d4','#a4b6bf','#8196a5'][j]);
      }
      n.box(0, 738, width, 82, '#8196a5');
    }
    function animate(g, t) {
      for (const [x, y, k, alpha] of [[91,175,0.45,0.39],[1231,271,0.37,0.34],[446,26,0.95,0.61]]) {
        g.globalAlpha = alpha;
        g.drawImage(ship, round(x + 22 * sin(t * 0.074 + x)), round(y + 13 * sin(t * 0.32 + x)), round(820 * k), round(312 * k));
      }
      g.globalAlpha = 1;
    }
    return { draw, animate, overcast: true };
  }
  // 每幅旗的展长、垂度和飘向由本帧实风控制。无风时软布自然下垂，不能提前预告尚未反转的风。
  function pennant(a, x, y, t, f) {
    for (let i = 0; i < 181; i++) {
      const u = i / 180, k = Math.abs(f), d = Math.sign(f);
      const X = x + d * i * Math.sqrt(k) + u * 10 * sin(t * 4 + x) + 13 * sin(PI * u) * (1 - k);
      const Y = y + i * (1 - Math.sqrt(k)) * 0.72 + u * 12 * sin(i * 0.072 - t * 10 + x);
      const h = Math.max(0, 39 - 5 * u - (u > 0.76 ? 12 * (1 + sin(i * 0.76)) : 0));
      a.box(X, Y, 3, h, sin(i * 0.078 - t * 10) > 0 ? '#8e3430' : '#6d2b32');
      a.box(X, Y + 3, 2, 2, '#d09b55'); a.box(X, Y + h - 4, 2, 2, '#c6924e');
    }
  }
  function anchor(a, x, y) {
    a.oval(x, y - 37, 10, 11, iron[0]); a.oval(x, y - 37, 5, 5, iron[4]);
    a.beam(x, y - 31, x, y + 31, 15, iron); a.beam(x - 24, y - 13, x + 24, y - 13, 10, worn);
    for (const d of [-1, 1]) {
      a.beam(x, y + 32, x + d * 28, y + 21, 13, iron);
      a.beam(x + d * 28, y + 21, x + d * 32, y + 11, 10, iron);
      a.rod(x + d * 21, y + 14, x + d * 33, y + 7, 5, iron[0]);
      a.rod(x + d * 31, y + 9, x + d * 25, y + 18, 5, iron[3]);
    }
    a.bolt(x, y - 13); a.bolt(x, y + 30);
  }
  function skybridge(a, ter, cam, t, front) {
    if (front) return;
    const { box, rod, oval, beam, bolt, plate } = a, l = Math.floor(cam.x - 108), r = Math.ceil(cam.x + cam.w + 108);
    const w = ter.works, f = w.climate.wind / ter.def.wind.force;
    for (const d of [-1, 1]) {
      const x = 640 + d * 773, y = ter.at(x);
      if (x < l - 300 || x > r + 300) continue;
      box(x - 77, y - 368, 154, 1060, '#492b2a');
      for (let j = 0; j < 67; j++) for (let k = 0; k < 6; k++) {
        const X = x - 77 + k * 25 + (j % 2 ? 10 : 0), Y = y - 350 + j * 15;
        box(X, Y, 24, 14, sin(k * 5 + j * 2) > 0.48 ? '#864539' : '#753933');
        box(X, Y, 23, 2, '#985440');
      }
      for (const j of [-1, 0, 1]) {
        const u = x + j * 43;
        oval(u, y - 263, 15, 25, iron[1]); box(u - 15, y - 263, 31, 68, iron[1]);
        for (let v = 0; v < 5; v++) box(u - 9, y - 266 + v * 14, 18, 10, '#ca8a55');
        rod(u, y - 278, u, y - 193, 4, iron[1]);
      }
      for (const j of [-1, 1]) beam(x + j * 74, y - 364, x + j * 74, y + 580, 26, iron);
      for (const v of [-369,-343,-177,-83,83,234]) plate(x - 96, y + v, 192, 22, v === -343 ? worn : iron);
      for (const j of [-1, 1]) beam(x + j * 74, y - 373, x, y - 452, 13, worn);
      beam(x, y - 518, x, y - 357, 13, iron); a.wheel(x, y - 435, 26, t * 0.17, worn, 17);
      pennant(a, x, y - 516, t, f);
    }
    // 铆板上缘逐像素服从损毁后的剖面。下部斜腹杆透出云层，不用实心地块填满桥孔。
    for (let x = Math.floor(l / 108) * 108; x < r; x += 108) {
      const y = ter.at(x), v = ter.at(x + 108);
      beam(x, y + 13, x, y + 98, 11, iron);
      beam(x, y + 98, x + 108, v + 98, 14, iron);
      beam(x, y + 16, x + 108, v + 97, 9, iron);
      beam(x, y + 96, x + 108, v + 17, 8, iron);
      plate(x - 9, y + 88, 18, 18, worn);
      if (x % 432 === 0) {
        beam(x, y + 66, x, y + 249, 8, iron);
        pennant(a, x, y + 126, t * 0.85, f);
      }
    }
    for (let x = l; x <= r; x++) {
      const y = ter.at(x);
      box(x, y, 1, 23, iron[0]); box(x, y, 1, 4, '#efcc7e'); box(x, y + 5, 1, 13, iron[3]);
      if (x % 23 === 0) bolt(x - 2, y + 10, iron);
    }
    for (const q of w.rigging.items) {
      const { x, y } = q;
      if (x < l || x > r) continue;
      if (q.kind === 'anchor') {
        if (q.landed) continue;
        if (q.vy == null) a.chain(x, y - 479, y - 36);
        anchor(a, x, y); continue;
      }
      if (q.burst != null) {
        const u = t - q.burst;
        if (u < 0 || u > 0.81) continue;
        // 燃着的碎布先被冲开，轻薄的布条起落较慢。火雨与下方火带共用风向和落点范围。
        for (let i = 0; i < 39; i++) {
          const j = sin(i * 13.71 + x), h = 1.4 + 3 * (1 + j);
          const X = x + (28 + 58 * u) * sin(i * 5.37) + u * f * 51;
          const Y = y + (ter.at(X) - y) * (u / (0.74 + j * 0.12)) ** 2 + sin(i * 9) * 61;
          if (Y > ter.at(X)) continue;
          rod(X, Y, X - 5 * f + j * 3, Y - u * h * 5, h, '#ba4326a9');
          oval(X, Y, h, h * 1.34, '#df4d22ed'); oval(X, Y + 1, h * 0.63, h * 0.9, '#ffce62');
        }
        continue;
      }
      for (const d of [-1, 1]) rod(x + d * 45, y - 27, x + d * 89, y - 548, 3, iron[1]);
      oval(x, y, 68, 46, iron[0]); oval(x, y, 65, 43, '#7a4230'); oval(x, y - 6, 64, 36, '#bd7747');
      oval(x, y - 17, 55, 21, '#dda969'); oval(x, y - 23, 44, 10, '#f3cf8c');
      for (let j = -3; j <= 3; j++) {
        const h = 43 - 2 * j * j, u = x + j * 17;
        rod(u, y - h, u, y + h, 5, j % 2 ? '#714331' : '#412c2a');
        rod(u - 1, y - h, u - 1, y + h, 1, '#d09a57'); bolt(u, y + 7, worn);
      }
      rod(x - 63, y + 7, x + 63, y + 7, 5, '#51312b');
      plate(x - 16, y + 37, 32, 12, worn); a.wheel(x, y + 46, 9, 0.3, rust);
    }
    // 煤灰的位移对风速积分，换向时不会瞬间跳到视野另一端。
    const { offset, period } = ter.def.wind, k = (t + offset) * 2 * PI / period;
    const drift = 81 * (cos(3 * k) / 3 - 3 * cos(k));
    for (let i = 0; i < 156; i++) {
      const x = ((i * 133.71 + drift + 4160) % 3584) - 1120;
      if (x < l || x > r) continue;
      const y = ((i * 187.13 + t * 14) % 908) - 50;
      rod(x, y, x + f * (7 + i % 11), y + 1, i % 3 ? 2 : 1, i % 6 ? '#181c258c' : '#f8a345');
    }
  }
  // 竖井下方的炉火从出铁口透出来。远处只留大明暗，近处的木井架和绞车遮住一部分炉身。
  function pithead(s) {
    const { back: b, near: n, width, rnd, mix } = s, p = pen(n.g);
    const shafts = [189, 1090], mouths = [];
    function draw() {
      for (let y = 0; y < 570; y += 3) {
        const c = mix('#202533', '#905342', Math.min(1, y / 620));
        b.box(0, y, width, 3, c); s.skyBand.box(0, y, 1, 3, c);
      }
      for (let x = 0; x < width; x += 7) {
        const y = 78 + 40 * sin(x * 0.022) + 33 * cos(x * 0.061) + rnd(29);
        b.box(x, 0, 7, y, '#252634');
        if (rnd(6) === 0) b.box(x, y, 3, rnd(92), '#272735');
      }
      for (let x = 71; x < width; x += 174 + rnd(143)) {
        const h = 98 + rnd(212);
        b.box(x, h, 64, 570, '#423240'); b.box(x + 8, 0, 27, h, '#3e323e');
        for (let v = h; v < 570; v += 68) {
          b.box(x - 12, v, 88, 9, '#342d37');
          for (let j = 0; j < 5; j++) b.box(x + 5 + 11 * j, v + 11, 6, 14, rnd(5) ? '#874538' : '#cb7446');
        }
      }
      for (const x of [610, 1492]) {
        const y = x === 610 ? 369 : 419;
        for (let j = 7; j; j--) n.oval(x, y, j * 56, j * 52, '#d4683210');
        n.box(x - 57, 0, 114, 207, '#3c3035');
        for (let v = 0; v < 187; v += 33) n.box(x - 64, v, 128, 10, '#272735');
        for (let u = -177; u < 177; u += 3) {
          const v = y - 223 + Math.max(0, Math.abs(u) - 61) * 1.19;
          n.box(x + u, v, 3, 618, mix('#302935', '#713d36', 0.42 + 0.38 * sin(u / 79)));
        }
        for (let j = -1; j < 2; j++) {
          const u = x + j * 104;
          n.oval(u, y, 40, 62, '#262433'); n.box(u - 40, y, 80, 222, '#262433');
          n.oval(u, y, 31, 50, '#9c4131'); n.box(u - 31, y, 62, 160, '#9c4131');
          n.oval(u, y + 9, 26, 46, '#cd6036'); n.box(u - 26, y + 9, 52, 140, '#cd6036');
          mouths.push([u, y]);
          for (let k = -1; k <= 1; k++) n.box(u + k * 15, y - 42, 5, 160, '#552f32');
        }
        for (const d of [-1, 1]) {
          const u = x + d * 180;
          p.rod(u, 6, u, 820, 24, '#312936'); p.rod(u - 6, 6, u - 6, 820, 6, '#5d3d38');
          p.rod(u, y - 98, x + d * 65, y - 218, 18, '#342c37');
        }
        for (const v of [y - 89, y + 63, y + 212]) {
          n.box(x - 216, v, 432, 20, '#2d2933'); n.box(x - 216, v, 432, 4, '#8b5944');
          n.box(x - 212, v - 33, 424, 5, '#342e36');
          for (let i = -5; i <= 5; i++) n.box(x + i * 40, v - 33, 5, 35, '#342e36');
        }
      }
      for (const x of shafts) {
        for (const d of [-1, 1]) {
          const u = x + d * 124;
          p.beam(u, 0, u, 820, 48, worn); p.rod(u + 5, 0, u + 5, 820, 4, '#392831');
          for (let y = -41; y < 820; y += 237) {
            p.beam(u, y, u + d * 164, y + 210, 27, worn);
            p.beam(u, y + 210, u + d * 195, y + 210, 24, worn);
            p.plate(u + d * 164 - 19, y + 195, 38, 31, iron);
            p.plate(u - 31, y + 8, 62, 41, iron);
          }
        }
        p.beam(x - 164, 117, x + 164, 117, 42, worn);
        p.beam(x - 164, 210, x + 164, 210, 17, iron);
      }
      // 井架向深处褪成灰紫色，让近处吊索、矿斗和顶升台的黑铁边连成完整轮廓。
      n.box(0, 0, width, 820, '#5344508e');
    }
    function animate(g, t) {
      const a = pen(g);
      for (const [x, y] of mouths) {
        g.globalAlpha = 0.15 + 0.067 * sin(x + 7 * t) + 0.021 * cos(19 * t);
        a.oval(x, y + 23, 45, 76, '#ff893b');
      }
      g.globalAlpha = 0.24;
      for (const x of shafts) {
        const v = 421 + 217 * cos(t * 0.61 + x), spin = v / 69;
        for (const d of [-1, 1]) {
          const u = x + d * 68;
          a.rod(u, 116, u, v, 5, iron[0]); a.rod(u, v, u, v + 118, 13, iron[1]);
          a.beam(u, v, x - d * 68, v + 118, 9, worn);
        }
        a.plate(x - 79, v - 7, 158, 17, iron); a.plate(x - 79, v + 112, 158, 19, iron);
        a.wheel(x, 118, 74, spin, worn, 32); a.wheel(x + 92, 146, 27, -spin * 2.8, iron, 12);
      }
      g.globalAlpha = 1;
    }
    return { draw, animate, overcast: true };
  }
  // 货台卷筒、牵引链与液压杆均读实际行程。升起后在原台面下仍能看见井道。
  function cage(a, c, t) {
    const { x, x0, x1, y, rest, lift } = c;
    // 三片嵌套的铆铁裙随货台伸出，实心挡弹面到井口为止。下方才露出活塞与空井。
    for (let i = 2; i >= 0; i--) {
      const v = y + 24 + i * lift / 3;
      a.plate(x0, v, x1 - x0, 55, iron);
      a.box(x0 + 5, v + 10, x1 - x0 - 10, 33, '#20262e');
      for (let j = -2; j <= 2; j++) a.box(x + j * 44, v + 10, 5, 33, '#161b23');
    }
    for (const d of [-1, 1]) {
      const u = x + d * 99;
      a.beam(u, rest - 533, u, rest + 429, 19, iron);
      a.rod(u, rest - 517, u, y + 21, 6, iron[0]);
      a.rod(u - 1, rest - 517, u - 1, y + 19, 2, worn[4]);
      a.wheel(u, rest - 459, 29, d * lift / 27, worn, 15);
      a.beam(u, y + 42, x, y + 86, 13, iron);
      a.plate(u - 13, y - 3, 26, 51, worn);
      if (c.warn) plume(a, u, y, t, 82, 21, -d * 24, '#ffedbe', 8);
    }
    a.beam(x0 - 20, rest - 462, x1 + 20, rest - 462, 15, iron);
    a.beam(x, y + 69, x, rest + 193, 40, steel);
    a.plate(x - 35, rest + 121, 70, 264, worn); a.plate(x - 44, rest + 105, 88, 34, iron);
    a.plate(x0, y + 24, x1 - x0, 24, iron); a.plate(x - 32, y + 64, 64, 24, worn);
  }
  function shaft(a, ter, cam, t, front) {
    const { box, oval, rod, beam, plate } = a, l = Math.floor(cam.x - 64), r = Math.ceil(cam.x + cam.w + 64);
    const at = ter.at, X = u => ter.x0 + u * G;
    if (!front) {
      for (const c of ter.works.motion.cells) if (c.x0 < r && c.x1 > l) cage(a, c, t);
      for (let x = X(20); x < X(34); x += G * 1.5) {
        const y = at(x);
        beam(x, y + 18, x, y + 482, 25, worn);
        beam(x, y + 178, x + G * 1.5, at(x + G * 1.5) + 31, 17, worn);
        plate(x - 17, y + 35, 34, 31, iron);
      }
      for (let x = l; x <= r; x++) {
        const y = at(x), u = (x - ter.x0) / G;
        const bed = ter.def.beds.find(b => u >= b.l && u < b.r);
        if (ter.works.motion.cells.some(c => x >= c.x0 && x < c.x1)) {
          box(x, y, 1, 27, iron[1]); box(x, y, 1, 4, '#f0c777'); box(x, y + 6, 1, 8, iron[3]);
          if (x % 24 === 0) a.bolt(x, y + 13);
        } else if (bed?.kind === 'rotten') {
          const p = ter.damage?.posts.find(q => x >= q.x - q.reach && x < q.x + q.reach);
          const k = Math.floor(x / 23), h = 32 + 7 * sin(k * 3.75);
          if (p?.fall) {
            // 断板留两头残桩。中间仅余格栅上的劈裂木条，沿实际下陷曲线露出浅色断茬。
            const j = x % 23, edge = p.reach - Math.abs(x - p.x);
            const split = (j * 3 + k * 7) % 13, torn = k % 2 ? j : 22 - j;
            const length = edge < 18 ? 31 - edge * 0.52 + split * 0.5 : 4 + k * 7 % 11 + torn * 0.32;
            box(x, y, 1, length + 4, '#191520');
            box(x, y, 1, length, j < 20 ? '#673321' : '#3e2523');
            box(x, y, 1, 2 + split * 0.38, j < 19 ? '#ecb474' : '#aba07e');
            if (j === 6 || j === 13) box(x, y + 4, 2, length * 0.6, '#291a1e');
          } else {
            box(x, y, 1, h + 11, '#261a1d'); box(x, y, 1, h, x % 23 ? worn[k % 3 ? 2 : 3] : worn[0]);
            box(x, y, 1, 4, '#c99761'); box(x, y + 9 + 2 * sin(x / 8), 1, 3, '#332126');
            if (x % 23 === 11) a.bolt(x, y + 12, iron);
            if (p && (p.hp < p.max || p.strain)) {
              const v = Math.abs(x - p.x), n = Math.max(1 - p.hp / p.max, p.strain * 2);
              if (v <= 9 + 43 * n) box(x, y + 0.45 * v + 2 * sin(v * 0.35), 1, 4, '#1d131b');
            }
          }
        } else {
          const h = 17 + 6 * sin(x * 0.067) + 6 * sin(x * 0.31) + 3 * cos(1.35 * x);
          // 深层断口沿层理交错。炉渣表面只在薄处透火，厚壳能遮住下面的红光。
          const seam = 84 + 0.34 * (x % 91) + 11 * sin(x / 29) + 7 * cos(x / 8);
          box(x, y, 1, 560, '#15151e');
          box(x, y, 1, seam + 123 + 27 * cos(x / 33), '#211e29');
          box(x, y, 1, seam + 63 + 11 * sin(x / 9), '#2b2430');
          box(x, y, 1, seam + 18, '#1b1923');
          if (bed) {
            const ember = Math.max(0, 7 + 9 * cos(x / 31) + 6 * sin(x / 14));
            box(x, y, 1, seam, '#261d26'); box(x, y, 1, h + 8, '#39303a');
            box(x, y + h + 4, 1, ember * 1.8, '#842f24'); box(x, y + h + 4, 1, ember, '#c84d29');
            box(x, y + h + 4, 1, ember * 0.26, '#f58d49'); box(x, y, 1, 3, '#af8670');
          } else {
            box(x, y, 1, 68 + h, '#2e2730'); box(x, y, 1, h + 3, '#54403b');
            box(x, y, 1, 4, '#be916d');
          }
        }
      }
      for (let x = X(23) + 6; x < X(31); x += 13) {
        const y = at(x), u = sin(x * 12.3);
        const h = 22 + 9 * u;
        oval(x, y + 48 + u * 12, 11 + 6 * u, h, '#211b25');
        if (u > 0.35) rod(x, y + 1, x + 5, y + 20, 2, '#de5c30');
      }
      for (const q of ter.works.rigging.items) {
        const { x, y, rail } = q;
        if (x < l || x > r || q.landed) continue;
        if (q.vy == null) {
          beam(q.origin - 114, q.rest - 442, q.origin + 114, q.rest - 442, 28, iron);
          a.plate(rail - 23, q.rest - 451, 46, 26, worn);
          rod(rail, q.rest - 429, rail, y - 404, 14, iron[1]);
          rod(rail, y - 406, x, y - 43, 8, iron[0]); rod(rail - 2, y - 406, x - 2, y - 43, 2, steel[4]);
          a.wheel(x, y - 42, 12, 0.5, brass);
        }
        for (let j = -3; j <= 3; j++) oval(x + j * 12, y - 21, 12, 14 + 7 * cos(j * 8 + q.origin), '#12131b');
        for (let j = 0; j < 64; j++) {
          const v = 45 - j * 0.17;
          box(x - v, y - 25 + j, v * 2, 1, j > 53 ? iron[1] : '#6e3828');
        }
        for (const d of [-1, 1]) {
          beam(x, y - 41, x + d * 41, y - 19, 6, iron);
          beam(x + d * 34, y - 23, x + d * 25, y + 35, 10, iron);
          a.bolt(x + d * 34, y - 12, brass);
        }
        plate(x - 48, y - 25, 96, 12, brass); plate(x - 37, y + 27, 74, 11, iron);
      }
    }
    // 上升的炉星只在炉坑附近密集，冷煤尘在外圈慢慢沉降。
    for (let i = front ? 1 : 0; i < 136; i += 2) {
      const hot = i % 4 < 2, x = hot ? X(23) + i * 2.83 + 28 * sin(i + t) : (i * 371 % 2600) - 660 + sin(t + i) * 26;
      if (x < l || x > r) continue;
      const y = hot ? at(x) + 23 - (i * 27 + 55 * t) % 380 : (i * 31 + t * 23) % 760;
      box(x, y, 2, hot ? 3 : 2, hot ? '#ff9c4bb3' : '#130e16ad');
    }
  }
  const scenes = { engine, artery, mooring, pithead }, decks = { engine: rams, artery: pipeline, mooring: skybridge, pithead: shaft };
  function make(id, s) { return scenes[id]?.(s); }
  function paint(a, ter, cam, t, front) { decks[ter.id]?.(a, ter, cam, t, front); }
  return { make, paint };
})();
