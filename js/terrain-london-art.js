// 伦敦两图的视差带只承载建筑轮廓。落脚面、扣木与钟摆使用本局世界坐标和实际碰撞尺寸。
window.SA = window.SA || {};
SA.TerrainLondonArt = (() => {
  const { pen, brass, steel } = SA.TerrainMachinery;
  const { sin, cos, round, PI } = Math, tau = 2 * PI;

  // 踏面只留侧影，从真实高度向下整列填实。三道大券退到墙身暗部，券顶远离脚下，
  // 左右平接段和转角不用另起一排券。整幅墙沿用全场坐标，分块接缝处不会重排。
  function ashlar(lx, x, top, H, put, gy) {
    const u = x % 832 - 416, edge = Math.abs(u);
    const arch = edge < 326 && gy(x - 416) !== gy(x + 416)
      ? round(gy(x - u) + 149 + 296 * (1 - Math.sqrt(1 - ((edge + 124) / 450) ** 2))) : H;
    for (let y = top; y < H; y++) {
      const inset = Math.min(y - arch, 326 - edge);
      put(lx, y, inset < 0 ? '#37404a' : inset < 25 ? '#323b46' : inset < 59 ? '#2a333f' : '#28303b');
    }
  }

  // 钟桥只在真实承重点压一条磨亮的轨面。横梁下用宽跨三角桁架，桥下传动从空隙透出。
  function deck(lx, x, top, H, put) {
    const u = Math.abs(x % 256 - 128), y = round(28 + u * 0.69);
    function bar(a, b, color) {
      for (let d = a; d <= b; d++) put(lx, top + d, color);
    }
    bar(0, 3, '#d5bd8c'); bar(4, 28, '#202631'); bar(6, 20, '#404852');
    if (u < 15) bar(5, 25, '#55565a');
    bar(y - 3, y + 12, '#1b202a'); bar(y, y + 7, '#41454a');
    bar(114, 129, '#202631'); bar(115, 120, '#495059');
    if (u > 110) bar(110, 131, '#393f49');
    if (u > 105) bar(132, H - top - 1, u > 119 ? '#2e353f' : '#222934');
  }

  // 河岸受晨雾遮蔽，远处只画屋脊的大轮廓。用两层视差和窄色阶交代距离，
  // 不在战斗画布上做模糊，避免连带软化车辆、阶沿或炮弹。
  function tower(scene) {
    const { width, back: b, near: n, skyBand, rnd, mix, plumes } = scene;
    const slate = '#6f7f88', wall = '#8b9492', shade = '#7d8a8c', glass = '#748286', trim = '#a2a49a';

    // 窗洞用一整片背光色，保留拱尖和朝阳一侧的窗棂。
    function windowBay(x, y, r, h) {
      n.taper(x, x, y, x - r, x + r, y + 2 * r, glass);
      n.box(x - r, y + 2 * r, 2 * r + 1, h - 2 * r, glass);
      n.box(x - r + 2, y + 2 * r, r - 3, h - 2 * r, '#aaa897');
      n.box(x - 1, y + r, 3, h - r, shade);
    }
    function turret(x, y, w, h) {
      n.box(x - w, y, 2 * w, 820 - y, shade);
      n.box(x - w, y, w * 1.24, 820 - y, wall);
      n.taper(x, x, y - h, x - w - 5, x + w + 5, y, slate);
      n.taper(x, x, y - h, x - w - 5, x + 3, y, '#889599');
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
      for (let y = 0; y < 570; y += 6) skyBand.box(0, y, 1, 6, mix('#84989f', '#d2c6af', Math.min(y / 326, 1)));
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
        n.taper(x - 7, x + 7, y, x - 16, x + 16, 566, '#a2a79e');
        n.box(x - 10, y, 20, 8, '#989f99'); plumes.push([x, y]);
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
      for (let j = 0; j < 46; j++) n.box(0, 176 + j * 14, width, 14, '#d2d0bc' + (8 + j * 3).toString(16).padStart(2, '0'));
    }
    return { draw, overcast: true };
  }

  // 传动轮与钟盘分开运动。保留齿距和啮合方向，只用背光轮廓、轮辐与轴心三个大面。
  function gear(sheet, teeth) {
    const r = teeth * 5, w = r + 10, a = sheet(2 * w, 2 * w);
    const iron = '#484852', edge = '#605b5c', side = '#515058';
    a.g.translate(w, w);
    for (let i = 0; i < teeth; i++) {
      a.g.save(); a.g.rotate(i * tau / teeth);
      a.box(-7, -r - 5, 14, 15, iron);
      a.g.restore();
    }
    a.oval(0, 0, r - 5, r - 5, iron);
    a.oval(0, 0, r - 12, r - 12, edge);
    a.oval(0, 0, r - 17, r - 17, side);
    a.g.globalCompositeOperation = 'destination-out';
    a.oval(0, 0, r - 29, r - 29, iron);
    a.g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 6; i++) {
      a.g.save(); a.g.rotate(i * tau / 6);
      a.taper(-16, 16, 0, -12, 12, r - 24, iron);
      a.taper(-11, 11, 0, -9, 9, r - 23, side);
      a.g.restore();
    }
    for (const [size, color] of [[43, iron], [34, edge], [27, side], [16, iron]]) a.oval(0, 0, size, size, color);
    return a.c;
  }

  // 单扇彩窗保留十二道铅条、时标与长短针。窗外的散射光比铜摆暗，铸铁架之间留出一整片交战区域。
  function dial(scene) {
    const { width, near: n, back: b, mix } = scene, g = b.g;
    const ink = '#656067', metal = '#81736c', rim = '#948374', glass = '#b19b7e';
    b.box(0, 0, width, 570, '#605a61');
    for (let x = 0; x < width; x += 112) b.box(x + 8, 0, 85, 570, '#665f64');
    g.save(); g.translate(width / 2 - 62, 186);
    for (const [r, c] of [[441, '#57545d'], [411, metal], [398, ink], [376, rim], [360, glass],
      [305, metal], [295, '#a58f78'], [275, '#b7a083']]) b.oval(0, 0, r, r, c);
    for (let i = 0; i < 12; i++) {
      g.save(); g.rotate(i * tau / 12);
      b.box(-7, -359, 14, 50, ink);
      for (let j = 1; j < 5; j++) {
        g.save(); g.rotate(j * tau / 60); b.box(-2, -359, 4, 14, rim); g.restore();
      }
      b.box(-3, -294, 6, 285, rim);
      b.taper(0, 0, -274, -29, 29, -214, rim);
      b.taper(-29, 29, -214, 0, 0, -154, rim);
      const c = i % 2 ? '#989584' : '#ad8970';
      b.taper(0, 0, -261, -22, 22, -214, c);
      b.taper(-22, 22, -214, 0, 0, -168, c);
      g.restore();
    }
    for (const [angle, len] of [[-0.94, 196], [1.1, 298]]) {
      g.save(); g.rotate(angle);
      b.taper(0, 0, -len, -16, 16, -len + 47, ink);
      b.box(-7, -len + 39, 15, len + 13, ink);
      b.oval(0, 51, 14, 14, ink); g.restore();
    }
    b.oval(0, 0, 33, 33, ink); b.oval(0, 0, 21, 21, metal);
    g.restore();
    // 近侧机架用冷灰面。桥面高度附近降低反差，桥下才逐步落入暗井。
    for (let y = 330; y < 820; y += 5) {
      n.box(0, y, width, 5, y < 490 ? '#746965' + round((y - 330) * 1.59).toString(16).padStart(2, '0')
        : mix('#746965', '#343743', Math.min(1, (y - 490) / 228)));
    }
    for (const x of [128, 420, 1372, 1664]) {
      n.box(x - 39, 0, 78, 820, '#514f59');
      n.box(x - 32, 0, 14, 820, '#655e62');
      for (let y = 60; y < 640; y += 228) n.box(x - 45, y, 90, 20, '#4d4d57');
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
      g.save(); g.globalAlpha = 0.48;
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
      g.save(); g.globalAlpha = 0.35;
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
