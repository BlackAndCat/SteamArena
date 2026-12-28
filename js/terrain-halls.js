// 奇观场地的远中景与战斗层。远处建筑在本局入场时绘制，路面、破窗和运动件只读世界坐标。
window.SA = window.SA || {};
SA.TerrainHalls = (() => {
  const { pen, brass, steel, rust, plume } = SA.TerrainMachinery;
  const G = SA.K.CELL * 2, sin = Math.sin, cos = Math.cos, round = Math.round, tau = 2 * Math.PI;
  const iron = ['#101c22', '#172d30', '#24504a', '#407065', '#86a080', '#ecce8d'];
  const glass = ['#b8cfbc', '#c8dbbf', '#9db9ad', '#ecd8a0', '#e5b37d', '#84a6a2', '#be8b6e'];

  // 肋拱用短直线首尾相接。缀花和边沿分别用不同的半径，不能把正圆压扁整幅贴图。
  function arc(a, x, y, w, h, thick, col) {
    let l = x - w, t = y;
    for (let j = 1; j <= 52; j++) {
      const f = j * Math.PI / 52, u = x - w * cos(f), v = y - h * sin(f);
      a.rod(l, t, u, v, thick, col); l = u; t = v;
    }
  }
  // 温室树蕨。卷曲的总叶柄和两侧小叶分开生长，枝端逐渐变细，近处才保留叶脉。
  function fern(a, x, y, size, tint, phase) {
    for (let i = -4; i <= 4; i++) {
      const h = size * (1.26 - Math.abs(i) * 0.11 + sin(phase + i) * 0.09);
      const dx = size * (i + 0.4 * sin(phase + i * 7)) / 4;
      let X = x, Y = y;
      for (let j = 1; j <= 19; j++) {
        const u = j / 19, l = x + dx * u, t = y - h * u * (1.81 - u * (0.92 + Math.abs(i) * 0.16));
        const r = size * 0.13 * sin(Math.PI * u), c = tint[(i + 4) % 3];
        a.rod(X, Y, l, t, j < 7 ? 3 : 2, c);
        if (j > 3) for (const d of [-1, 1]) a.rod(l, t, l + d * r + (l - X), t + r * 0.81 + (t - Y), 3, c);
        X = l; Y = t;
      }
    }
  }
  function crystal(s) {
    const { width, near: n, back: b, rnd, mix } = s, a = pen(n.g), far = pen(b.g);
    const mid = width / 2, rib = '#42625b', shade = '#2c4748', edge = '#859579';
    // 横厅玫瑰窗在车道后方。尽量不用纯黑或纯白，给前面能被打碎的玻璃留出亮边。
    function rose(x, y, radius) {
      for (const [f, c] of [[1, shade], [.96, '#d7b575'], [.94, rib], [.89, '#a2beb2']])
        n.oval(x, y, radius * f, radius * f, c);
      for (let i = 0; i < 24; i++) {
        const f = i * tau / 24, dx = cos(f), dy = sin(f);
        for (let j = 0; j < 52; j++) {
          const d = radius * (0.18 + j * 0.0133), w = 0.076 * radius * sin(Math.PI * j / 52);
          a.rod(x + d * dx - w * dy, y + d * dy + w * dx, x + d * dx + w * dy, y + d * dy - w * dx,
            2, glass[[4, 3, 1, 5, 1, 3][i % 6]]);
        }
        const l = x + dx * radius * 0.8, t = y + dy * radius * 0.8;
        n.oval(l, t, radius / 16, radius / 16, rib);
        n.oval(l, t, radius / 23, radius / 23, i % 3 ? '#ecc893' : '#d09269');
        const u = f + Math.PI / 24;
        a.rod(x, y, x + cos(u) * radius * 0.91, y + sin(u) * radius * 0.91, i % 3 ? 2 : 5, rib);
      }
      for (const [f, c] of [[0.3, shade], [0.26, '#af8959'], [0.21, '#ffe8ad']])
        n.oval(x, y, radius * f, radius * f, c);
    }
    function draw() {
      for (let y = 0; y < 570; y += 5) s.skyBand.box(0, y, 1, 5, mix('#aec8bd', '#ffedbf', Math.min(1, y / 337)));
      b.box(0, 0, width, 570, '#d8d9b5');
      for (let x = 0; x < width; x += 28) for (let y = 0; y < 510; y += 42) {
        b.box(x, y, 27, 41, glass[rnd(4)]); b.box(x + 1, y + 1, 2, 39, '#f7e7ba');
        b.line(x + 1, y + 27, x + 16, y + 2, '#f6efd08e');
      }
      for (let x = 0; x < width; x += 224) {
        arc(far, x, 384, 112, 237, 10, '#769085'); arc(far, x, 384, 102, 226, 2, '#617e77');
        b.box(x + 106, 380, 12, 164, '#66827b');
      }
      for (let x = 1; x < width; x += 82) fern(far, x, 554, 83 + rnd(117), ['#7c946d', '#99aa77', '#92a482'], x);
      for (let x = 0; x <= width; x += 448) {
        const peak = x === mid ? 392 : 314, foot = 417;
        for (const [r, col, w] of [[0, shade, 24], [0, rib, 16], [6, edge, 3], [-34, shade, 8], [-36, edge, 2]])
          arc(a, x, foot, 221 + r, peak + r, w, col);
        for (let i = 0; i < 35; i++) {
          const f = (i + 0.5) * Math.PI / 35, u = x - 204 * cos(f), v = foot - (peak - 17) * sin(f);
          n.oval(u, v, 14, 14, shade); n.oval(u, v, 10, 10, '#a3b69a');
          n.oval(u, v, 5, 5, i % 3 ? rib : '#af7748');
        }
        // 北端横厅独留一扇玫瑰窗。侧廊用三联长窗和压花铅条衬出深进的玻璃温室。
        if (x === mid) rose(x, foot - peak * 0.49, 126);
        else for (let j = -1; j <= 1; j++) {
          const u = x + 91 * j, v = 215 + Math.abs(j) * 48;
          n.box(u - 41, v, 82, foot - v, '#99b6a8');
          n.oval(u, v, 41, 56, '#abc3ae');
          arc(a, u, v, 41, 56, 7, rib);
          for (const d of [-41, 0, 41]) n.box(u + d - 2, v, 5, foot - v, rib);
          for (let y = v; y < foot - 42; y += 42) {
            for (const d of [-1, 1]) {
              a.rod(u, y, u + d * 40, y + 42, 2, '#709385');
              a.rod(u, y + 42, u + d * 40, y, 2, '#709385');
            }
            n.oval(u, y, 5, 7, '#d7b77f');
          }
          n.oval(u, v - 19, 14, 18, rib); n.oval(u, v - 19, 10, 14, '#dec38b');
        }
        const l = x + 224;
        for (let y = 40; y < 685; y += 35) {
          a.rod(l - 14, y, l + 14, y + 35, 4, rib);
          a.rod(l + 14, y, l - 14, y + 35, 4, rib);
        }
        for (const d of [-17, 17]) {
          n.box(l + d - 7, 0, 14, 701, shade); n.box(l + d - 5, 0, 4, 701, edge);
        }
        for (const y of [113, 404, 554]) {
          n.taper(l - 39, l + 39, y, l - 21, l + 21, y + 31, rib);
          n.box(l - 42, y - 7, 85, 13, shade); n.box(l - 42, y - 6, 85, 2, '#dbb56d');
          for (let i = -30; i <= 30; i += 15) n.oval(l + i, y, 3, 3, '#ab915e');
        }
      }
      n.box(0, 0, width, 483, '#b6c4a942');
      n.box(0, 483, width, 337, '#2d4742');
      for (let x = 0; x < width; x += 56) {
        n.box(x, 444, 4, 90, shade); a.rod(x, 446, x + 56, 481, 2, rib);
        a.rod(x + 56, 446, x, 481, 2, rib);
      }
      n.box(0, 439, width, 6, rib); n.box(0, 480, width, 7, shade);
      for (let x = 0; x < width; x += 50 + rnd(101)) {
        const y = 608 + rnd(61), h = rnd(148);
        a.rod(x, y - h, x - h / 9, y + 51, 9, '#3b4738');
        fern(a, x, y - h, 67 + rnd(111), ['#4d6952', '#778751', '#395e4c'], x);
      }
      for (const y of [634, 678]) {
        n.box(0, y, width, 31, '#30252a'); n.box(0, y + 2, width, 18, '#974f31');
        n.box(0, y + 5, width, 5, '#d99249');
        for (let x = 0; x < width; x += 112) a.plate(x - 7, y - 6, 18, 42, brass);
      }
      for (let x = 0; x < width; x += 127) fern(a, x, 779, 132 + rnd(92), ['#28443b', '#314a38', '#203636'], x);
      for (let x = 70; x < width + 360; x += 113 + rnd(184)) {
        const c = rnd(3) ? '#fff9bd24' : '#ffc78f28';
        n.taper(x, x + 54, 0, x - 402, x - 289, 733, c);
        n.taper(x - 23, x - 16, 0, x - 445, x - 425, 733, c);
      }
    }
    function animate(g, t) {
      const p = pen(g);
      for (let x = 91; x < width; x += 448) plume(p, x, 627, t * 0.32 + x, 142, 27, -25, '#ddd9ab', 8);
      for (let i = 0; i < 119; i++) {
        const x = (i * 79 + 8 * sin(i + t)) % width, y = 111 + (i * 233 + t * 9) % 494;
        p.box(x, y, i % 2 + 1, 2, '#fff9d6ab');
      }
    }
    return { draw, animate, overcast: true };
  }

  // 玻璃与梁都用实际承重点定位。板下的管线比行驶面低一层，透过完整玻璃仍能看到管箍和荆棘。
  function gallery(a, ter, cam, t, front) {
    const { box, rod, beam, bolt } = a, { at, works } = ter, l = cam.x - 8, r = cam.x + cam.w + 8;
    if (front) {
      for (const p of works.falling) if (p.kind === 'glass') {
        const u = sin(t * 14 + p.x), x = p.x + 3 * u;
        for (let i = 0; i < 5; i++) {
          const y = p.y + 12 * sin(i * 6.7 + p.x);
          rod(x + i * 3 - 8, y, x + i * 3 - 10 + u * 4, y + 4 + i, i % 2 + 1, i % 2 ? '#d4fbe9' : '#619692');
          box(x + i * 3 - 9, y, 2, 2, '#fffddb');
        }
      }
      return;
    }
    for (const p of works.panes) {
      if (p.x + p.dx < l || p.x > r) continue;
      for (let i = 0; i < p.dx; i++) {
        const x = p.x + i, y = p.y + p.dy * i / p.dx, j = Math.floor(i / 19);
        if (!p.hp) {
          if (Math.min(i, p.dx - i) < 18 * Math.abs(sin(i * 0.56))) box(x, y - 9, 1, 12, '#d9fce4');
          continue;
        }
        box(x, y - 25, 1, 24, glass[(j + 2) % 7]);
        box(x, y - 9, 1, 9, i % 19 < 2 ? iron[0] : '#6ba897');
        box(x, y - 8, 1, 2, '#f5fadb'); box(x, y - 1, 1, 1, iron[0]);
        if (i % 19 < 2) box(x, y - 26, 1, 23, iron[2]);
      }
      if (p.hp) {
        rod(p.x, p.y - 26, p.x + p.dx, p.y + p.dy - 26, 5, iron[1]);
        if (p.hp < 26) for (let j = 0; j < 5; j++) {
          const u = p.x + p.dx / 2, v = p.y + p.dy / 2 - 11;
          rod(u, v, u + 24 * cos(j * 5), v + 12 * sin(j * 5), 1, iron[1]);
        }
      }
      a.plate(p.x - 6, p.y - 31, 12, 35, iron); bolt(p.x, p.y - 6);
    }
    for (let x = ter.x0 + Math.floor((l - ter.x0) / 144) * 144; x < r + 144; x += 144) {
      const y = at(x), end = at(x + 144);
      rod(x, y + 111, x + 144, end + 111, 19, '#241c1b');
      beam(x, y + 105, x + 144, end + 105, 16, brass);
      rod(x, y + 102, x + 144, end + 102, 2, '#ebae60');
      beam(x, y + 126, x + 144, end + 126, 10, steel);
      a.plate(x - 7, y + 91, 14, 45, iron);
      for (const d of [-12, 9]) a.plate(x + d, y + 94, 5, 22, brass);
      bolt(x, y + 100); bolt(x, y + 126, steel);
      if ((x - ter.x0) % 432 === 0) {
        beam(x, y + 96, x, y + 67, 10, brass);
        a.wheel(x, y + 65, 13, x, brass);
        plume(a, x - 4, y + 61, t * 0.54 + x * 0.01, 58, 14, -18, '#e3d9b4', 7);
      }
      for (let i = 0; i < 28; i++) {
        const u = x + i * 5, v = y + (end - y) * i / 29 + 99;
        rod(u, v, u + sin(u) * 9, v - 5 - 18 * Math.abs(cos(u)), 2, i % 2 ? '#353b2b' : '#636335');
      }
    }
    // 只绘制当前视野的承重点。不会把重车压出的缺口覆盖回原高。
    for (let x = Math.floor(l); x <= r; x++) {
      const y = at(x), u = (x - ter.x0) / G, i = (x - ter.x0 + 96 * 40) % 96;
      const pane = ter.def.beds.find(b => u >= b.l && u < b.r);
      if (pane) {
        // 压碎或炸凹的玻璃仍有实际坑底。碎片伏在新表面，浅坑也能看清履带的着力点。
        if (y > at(ter.x0 + pane.l * G - 1) + 6) {
          box(x, y, 1, 9, '#233332'); box(x, y, 1, 2, '#b6d7c3');
          if (i % 7 < 3) box(x, y - i % 7, 1, 5, i % 2 ? '#719e91' : '#d5ebd2');
          continue;
        }
        box(x, y - 23, 1, 31, '#a6ecdb83'); box(x, y - 24, 1, 2, '#214c4b');
        box(x, y, 1, 8, '#447574'); box(x, y, 1, 2, '#f9ffda'); box(x, y + 6, 1, 2, '#162b35');
        if (i % 31 < 7) rod(x, y - 21, x - 13, y - 1, 1, '#f8ffd46e');
        continue;
      }
      box(x, y - 24, 1, 55, iron[0]); box(x, y - 22, 1, 20, i % 9 ? iron[3] : iron[1]);
      box(x, y, 1, 3, i % 24 ? '#e9c788' : iron[0]); box(x, y + 6, 1, 19, iron[2]);
      box(x, y + 26, 1, 2, iron[4]);
      if (i % 24 === 4) bolt(x, y + 15);
    }
    for (const p of ter.def.beds) for (const edge of [p.l, p.r]) {
      const x = ter.x0 + edge * G, d = edge === p.l ? -1 : 1;
      if (x < l - 31 || x > r + 31) continue;
      const y = at(x + d * 3);
      beam(x + 11 * d, y + 19, x + 11 * d, y + 100, 15, iron);
      beam(x + 11 * d, y + 78, x + 29 * d, y + 28, 6, iron);
      a.plate(x - 7, y - 23, 14, 58, iron);
    }
  }
  // 两根固定铆柱落进谷底，塔帽滑轮与配重箱共用钢索。桥身围绕下部轴承转，塔本身保持竖直。
  function cantilever(a, ter, cam, t, front) {
    const { x, y, angle, depth } = ter.works.motion, { box, beam, plate, rod, wheel, bolt, oval } = a;
    const co = cos(angle), si = sin(angle), l = cam.x - 64, r = cam.x + cam.w + 64;
    const X = (u, v = 0) => x + u * co - (v - depth) * si;
    const Y = (u, v = 0) => y + u * si + (v - depth) * co;
    const bar = (u, v, U, V, w, p) => beam(X(u, v), Y(u, v), X(U, V), Y(U, V), w, p);
    const cap = y - 585;
    if (front) {
      // 近边只压住铆钉下缘。标高恰好沿实车采样线，桥面抬起时也不盖住整条履带。
      for (let u = Math.floor((l - x) / co / 156) * 156; X(u) < r; u += 156) {
        bar(u, 5, u + 156, 5, 9, rust);
        for (let j = 9; j < 156; j += 28) bolt(X(u + j, 5), Y(u + j, 5), steel);
      }
      return;
    }
    const patina = ['#223138', '#314347', '#445957', '#758274', '#9c9b74', '#ead194'];
    if (r > x - 256 && l < x + 256) {
      for (let i = 0; i < 10; i++) for (const d of [-1, 1]) {
        const u = x + d * (84 + i * 8), v = cap + 15 + i * 104;
        beam(u, v, x * 2 - u - 8 * d, v + 104, 12, patina);
        beam(u, v, u + 8 * d, v + 104, 25, patina);
        if (d === 1) beam(2 * x - u, v, u, v, 11, patina);
      }
      for (const d of [-1, 1]) {
        const u = x + d * 84;
        beam(u, cap, u, y + 586, 21, steel);
        beam(u + 32 * d, cap + 25, u + 116 * d, y + 556, 22, patina);
        for (let i = 0; i < 8; i++) plate(u - 18, cap + 69 + i * 121, 37, 22, patina);
        // 回程链条和配重箱反向运动。黑铁块之间用薄铜片分隔，可从远处看出质量和行程。
        const z = cap + 236 - 255 * d * si;
        for (const q of [31, 60]) a.chain(x + d * q, cap + 34, z);
        for (let j = 0; j < 6; j++) {
          plate(x + d * 46 - 28, z + 17 * j, 56, 18, j === 0 || j === 5 ? brass : steel);
          box(x + d * 46 - 16, z + 17 * j + 5, 33, 8, '#131d25');
        }
        plate(u - 23, cap - 28, 46, 91, rust);
        wheel(u, cap + 9, 37, angle * d * 8, brass, 19);
        beam(u, cap - 31, x, cap - 77, 11, patina);
        rod(u, cap - 61, u, cap - 27, 5, steel[0]); oval(u, cap - 61, 6, 7, brass[4]);
        plume(a, u + 22 * d, cap + 103, t * .44 + d, 87, 28, 43, '#efe6ca', 7);
      }
      beam(x - 117, cap + 49, x + 117, cap + 49, 21, rust);
      wheel(x, cap + 24, 52, -angle * 5.2, brass, 24); wheel(x, cap + 24, 19, angle, steel);
      rod(x, cap - 111, x, cap - 27, 8, steel[0]); oval(x, cap - 108, 10, 13, brass[3]);
      // 两侧蒸汽油缸下端铰接在塔脚，上端终止在桥臂下缘。活塞杆随俯仰伸缩。
      for (const d of [-1, 1]) {
        const u = x + 122 * d, v = y + 315, U = X(322 * d, 115), V = Y(322 * d, 115);
        beam(u, v, U, V, 19, steel);
        beam(u, v, (u + U) / 2, (v + V) / 2, 38, brass);
        wheel(u, v, 26, 0, steel);
      }
    }
    for (const d of [-1, 1]) {
      // 每束钢缆直接拉住各自的节点。顶端固定在滑轮，锚头和桥臂同转。
      for (const u of [398, 785, 1190]) {
        const U = X(d * u, -16), V = Y(d * u, -16);
        if (Math.max(U, x) < l || Math.min(U, x) > r) continue;
        for (const j of [0, 12]) {
          rod(x + d * 98, cap + 2 + j, U, V - j, 6, '#293039');
          rod(x + d * 98, cap + j, U, V - j - 2, 2, '#828271');
        }
        plate(U - 13, V - 22, 26, 39, rust); wheel(U, V - 12, 10, angle, brass);
      }
    }
    // 对角斜撑由轴向外逐步收窄。上弦铺铆接板，反复使用分色小块表现剥漆、补焊和雨痕。
    const lower = u => Math.max(54, 148 - Math.abs(u) * .071);
    for (let u = Math.floor((l - x - 162) / co / 156) * 156; X(u) < r + 126; u += 156) {
      const h = lower(u), H = lower(u + 156);
      bar(u, 25, u + 156, H, 14, rust); bar(u, h, u + 156, 25, 12, rust);
      bar(u, 25, u, h, 17, steel); bar(u, h, u + 156, H, 17, rust);
      bar(u, -27, u + 156, -27, 7, rust);
      for (let j = 0; j < 156; j += 26) {
        bar(u + j, -27, u + j, -3, 5, steel);
        bar(u + j, -13, u + j + 26, -13, 24, j === 0 ? steel : rust);
      }
      bar(u, 13, u + 156, 13, 27, rust); bar(u, 27, u + 156, 27, 7, steel);
      for (let j = 8; j < 156; j += 16) {
        const n = round(7 * sin(u + j * 17));
        rod(X(u + j, 13), Y(u + j, 13), X(u + j + 6 + n, 13), Y(u + j + 6 + n, 13), 4, n > 1 ? '#86412d' : '#51282a');
        bolt(X(u + j, 20), Y(u + j, 20), rust);
      }
      plate(X(u, h) - 10, Y(u, h) - 9, 20, 20, brass);
    }
    if (x > l - 93 && x < r + 93) {
      wheel(x, y, 86, angle, steel, 35); wheel(x, y, 72, angle, brass);
      for (let i = 0; i < 16; i++) {
        const f = angle + i / 16 * tau;
        bolt(x + cos(f) * 61, y + sin(f) * 61, steel);
      }
      wheel(x, y, 38, angle * -3, steel, 15); oval(x, y, 22, 22, brass[3]); oval(x, y, 14, 14, brass[1]);
      beam(x - 13 * co, y - 13 * si, x + 13 * co, y + 13 * si, 7, brass);
    }
  }
  // 一对尖拱由两段相交的弧线砌成，内侧保留露出下层回廊的高窗。砖缝和垂苔随场景一次烘好。
  function pumphouse(s) {
    const { width, near: n, back: b, mix, rnd } = s, a = pen(n.g);
    const verdigris = ['#222c2f','#263e3e','#30514b','#3e6758','#9a9465','#c6ad75'];
    const copper = ['#38282a','#513531','#785239','#9c6841','#bb9256','#edc985'];
    const piers = [224, 672, 1120, 1568];
    function draw() {
      for (let y = 0; y < 570; y += 5) {
        const c = mix('#31262e', '#99846b', y / 570);
        s.skyBand.box(0, y, 1, 5, c); b.box(0, y, width, 5, c);
      }
      for (let x = 0; x < width; x += 112) {
        b.box(x, 146, 18, 438, '#503b39');
        for (const d of [0, 8]) arc(pen(b.g), x + 65, 176, 53 - d, 126 - d, 7, '#584039');
        for (let j = 0; j < 3; j++) {
          const X = x + 32 + j * 28, y = j === 1 ? 103 : 147;
          b.oval(X, y, 10, 32, '#dcb06e'); b.box(X - 10, y, 21, 225 - y, '#bf9866');
          b.box(X, y - 32, 3, 255 - y, '#69463a');
          for (let v = y; v < 225; v += 19) b.box(X - 10, v, 20, 2, '#644339');
        }
        for (let y = 284; y <= 508; y += 102) {
          b.box(x, y, 112, 11, '#473b38'); b.box(x, y, 112, 2, '#8b7255');
          b.line(x, y, x + 112, y + 102, '#51443f'); b.line(x, y + 102, x + 112, y, '#51443f');
        }
      }
      n.box(0, 508, width, 312, '#392e32');
      for (const x of piers) {
        for (const d of [-1, 1]) {
          let U = x, V = 16;
          for (let i = 1; i <= 45; i++) {
            const f = i / 45, u = x + d * 181 * f * (2 - f), v = 16 + f * (87 + f * 183);
            const l = d < 0 ? x - 224 : u;
            n.box(l, V - 10, 225 - Math.abs(u - x), v - V + 12, '#6a4037');
            a.rod(U, V, u, v, 30, '#482e2e');
            a.rod(U, V, u, v, 22, i % 6 === 1 ? '#a57754' : '#8b5543');
            a.rod(U - 11 * d, V + 7, u - 11 * d, v + 7, 4, '#bc8a5b');
            if (i % 2) a.rod(u - 15 * d, v + 7, u + 9 * d, v - 6, 2, '#553634');
            U = u; V = v;
          }
        }
        const l = x - 224;
        n.box(l - 42, 272, 84, 341, '#583637');
        for (let y = 0; y < 550; y += 12) for (let i = -1; i <= 1; i++) {
          const w = 29, u = l + (i - 0.5) * w + (y % 24 ? 7 : -7);
          n.box(u, y, w - 2, 10, ['#814536','#704037','#633730','#703a30'][rnd(4)]);
        }
        for (const h of [-1, 1]) a.beam(l + h * 38, 265, l + h * 38, 580, 13, verdigris);
        for (const y of [258, 279, 427, 518]) a.plate(l - 57, y, 115, 14, copper);
        for (let j = 0; j < 22; j++) {
          const u = l - 45 + rnd(90), end = 282 + rnd(85);
          a.rod(u, 280, u - 6, end, 2 + rnd(6), ['#344032','#4f5232','#646331'][rnd(3)]);
        }
        // 煤气壁灯的外罩和投在潮湿墙面的暖色光斑。
        for (const y of [175, 403]) {
          for (const r of [80, 62, 45, 32, 19]) n.oval(l, y, r, r, '#ffab3d11');
          a.plate(l - 11, y - 20, 22, 41, copper);
          n.box(l - 8, y - 16, 16, 30, '#f89e47'); n.box(l - 5, y - 12, 10, 24, '#ffdd85');
          n.box(l - 1, y - 16, 2, 30, '#975032'); n.oval(l, y - 21, 16, 5, '#372931');
        }
        // 活塞套筒、轴架和管道没有运动，只在载入时画一次。
        for (const d of [-1, 1]) a.beam(x, 224, x + d * 78, 533, 22, verdigris);
        for (let y = 289; y < 515; y += 43) a.beam(x - (y - 224) / 4, y, x + (y - 224) / 4, y, 9, copper);
        a.plate(x - 161, 347, 91, 171, verdigris);
        for (let j = 0; j < 6; j++) n.box(x - 150 + j * 14, 363, 6, 139, '#223735');
        for (const y of [345, 386, 492]) a.plate(x - 169, y, 107, 15, copper);
        for (const d of [0, 18]) a.beam(x - 146 + d, 523, x - 146 + d, 759, 16, copper);
        n.box(x - 207, 523, 414, 19, '#262630');
      }
      for (const y of [556, 593, 720]) {
        a.beam(0, y, width, y, 30, verdigris);
        for (let x = 0; x < width; x += 109) a.plate(x, y - 21, 13, 44, copper);
      }
    }
    function animate(g, t) {
      const p = pen(g);
      for (const x of piers) {
        // 曲柄销沿飞轮转动，右端通过定长连杆牵引横梁。用两圆交点求梁端，左侧十字头只沿缸轴移动。
        const f = t * 1.95 + x * 0.0047, u = 103 + 42 * cos(f), v = 189 + 42 * sin(f);
        const arm = 115, rod = 191, r = Math.hypot(u, v);
        const theta = Math.atan2(v, u) - Math.acos((r * r + arm * arm - rod * rod) / (2 * r * arm));
        const dx = arm * cos(theta), dy = arm * sin(theta);
        p.wheel(x + 103, 413, 87, f, verdigris);
        p.beam(x + dx, 224 + dy, x + u, 224 + v, 12, copper);
        p.beam(x + 103, 413, x + u, 224 + v, 19, verdigris);
        p.wheel(x + u, 224 + v, 11, f, copper);
        const head = 294 - dy;
        p.beam(x - dx, 224 - dy, x - 115, head, 11, copper);
        p.beam(x - 115, head, x - 115, 348, 15, steel);
        p.plate(x - 136, head - 8, 42, 16, copper);
        p.beam(x - dx, 224 - dy, x + dx, 224 + dy, 29, verdigris);
        p.beam(x - dx, 224 - dy, x + dx, 224 + dy, 6, copper);
        for (const d of [-1, 0, 1]) p.wheel(x + d * dx, 224 + d * dy, d ? 14 : 28, theta, copper);
        plume(p, x - 157, 343, t * 0.43 + x, 91, 29, -32, '#e8d7ad', 7);
      }
      p.box(0, 0, width, 820, '#887c6d38');
      for (let y = 226; y < 702; y += 14) {
        g.globalAlpha = 0.26 * sin((y - 226) * Math.PI / 484);
        p.box(0, y, width, 14, '#b9b39f');
      }
      g.globalAlpha = 1;
      for (let i = 0; i < 34; i++) {
        const x = (i * 121.73 + 28 * sin(t * 0.23 + i)) % width;
        p.oval(x, 531 + 49 * sin(i * 74 + t * 0.29), 85, 23, '#fce4b90b');
      }
    }
    return { draw, animate, overcast: true };
  }

  // 车道断面取本局实际标高。水在本层之后画，排水口因而会浸入洪流，爆破后的坑沿也不会悬空。
  function aqueduct(a, ter, cam, t, front) {
    if (front) return;
    const { g, box, rod, plate, wheel, beam } = a, l = Math.floor(cam.x - 8), r = Math.ceil(cam.x + cam.w + 8);
    const X = u => ter.x0 + u * G, p = ter.works.water.pools[0], bottom = cam.y + cam.h + 45;
    g.save(); g.beginPath(); g.moveTo(l, ter.at(l));
    for (const v of ter.points) if (v.x > l && v.x < r) g.lineTo(v.x, v.y);
    g.lineTo(r, ter.at(r)); g.lineTo(r, bottom); g.lineTo(l, bottom); g.closePath(); g.clip();
    box(l, cam.y, r - l, cam.h + 45, '#342329');
    for (let x = Math.floor((l - 32) / 64) * 64; x <= r + 32; x += 64) {
      for (let y = Math.floor((ter.at(x) - 40) / 14) * 14; y < bottom; y += 14) {
        for (let i = 0; i < 2; i++) {
          const u = x + i * 32 - (y % 28 ? 16 : 0), k = sin(21 * u + 8 * y);
          box(u, y, 31, 13, k < -0.6 ? '#642e2a' : k > 0.7 ? '#894734' : '#753b2f');
          box(u, y, 30, 2, '#9e5840'); box(u, y + 11, 31, 2, '#452329');
          if (k > 0.79) box(u + 1, y + 2, 12, 4, '#694632');
        }
      }
    }
    // 渠底的生铁篦子挂着湿苔。斜坡的渗水自压顶缝向下，保留干湿边界，不向上盖住车轮。
    for (let x = Math.floor(l / 29) * 29; x < r; x += 29) {
      const y = ter.at(x), k = sin(x * 13.31);
      if (k > 0.42) for (let j = 0; j < 9; j++) {
        const h = (k - 0.42) * (91 + 69 * sin(j * 1.84 + x));
        box(x + j * 3, y, 4, 26 + h, '#1d252582');
        box(x + j * 3, y, 3, 23 + h * 0.31, j % 2 ? '#45422f' : '#4e502e');
      }
    }
    for (const u of [18.31, 38.26]) {
      const x = X(u), y = ter.at(x) + 103;
      if (x < l - 129 || x > r + 129) continue;
      for (const [w, c] of [[129,'#311e20'],[124,'#8a5138'],[112,'#422829'],[106,'#161f24']])
        a.oval(x, y, w, w * 0.53, c);
      for (let j = -6; j <= 6; j++) {
        const h = Math.sqrt(1 - (j / 7) ** 2) * 58;
        beam(x + j * 15, y - h, x + j * 15, y + h, 7, iron);
      }
      for (const d of [-1, 1]) beam(x - 107, y + d * 17, x + 107, y + d * 17, 9, iron);
      for (let j = 0; j < 20; j++) a.bolt(x + 117 * cos(j * tau / 20), y + 62 * sin(j * tau / 20), rust);
    }
    for (const u of [1, 7, 28.1, 50, 56]) {
      const x = X(u), y = ter.at(x) + 176;
      if (x < l - 143 || x > r + 143) continue;
      a.oval(x, y, 109, 115, '#1b2327'); box(x - 109, y, 218, 520, '#1b2327');
      for (let j = 0; j < 4; j++) arc(a, x, y + 18 * j, 88 - 8 * j, 96 - 9 * j, 4, '#293438');
      a.chain(x, y - 111, y - 27); plate(x - 12, y - 26, 24, 31, brass);
      box(x - 7, y - 21, 14, 21, '#e89346'); box(x - 4, y - 16, 8, 14, '#ffcf73');
      for (const w of [29, 47, 63]) a.oval(x, y - 11, w, w, '#ffb84411');
      for (const d of [-1, 1]) {
        box(x + d * 115 - 12, y, 25, 520, '#653c32');
        beam(x + d * 64, y + 265, x + d * 64, y - 58, 24, iron);
        plate(x + d * 64 - 19, y - 22, 38, 14, brass);
      }
      for (const [w, h, q, c] of [[118,124,24,'#542b29'],[118,124,19,'#9c5940'],[106,113,7,'#371f25'],[130,136,4,'#c18150']])
        arc(a, x, y, w, h, q, c);
      for (let j = 0; j < 18; j++) {
        const f = j * Math.PI / 17;
        rod(x + 110 * cos(f), y - 116 * sin(f), x + 129 * cos(f), y - 135 * sin(f), 3, '#4b2928');
      }
      plate(x - 12, y - 145, 24, 44, brass);
    }
    g.restore();
    for (let x = l; x < r; x++) {
      const y = ter.at(x), u = round(x - ter.x0 + 4800) % 48;
      box(x, y - 15, 1, 37, '#241f25'); box(x, y - 13, 1, 12, u % 8 ? '#544239' : '#31262a');
      box(x, y, 1, 3, u < 2 ? '#926344' : '#f2ca82'); box(x, y + 4, 1, 11, u < 2 ? '#3b2526' : '#8c5842');
      box(x, y + 16, 1, 3, '#483e37');
      if (u === 5) a.bolt(x, y + 9);
    }
    for (const u of [14.7, 21.55, 35.2, 41.23]) {
      const x = X(u), y = ter.at(x);
      if (x < l - 83 || x > r + 83) continue;
      beam(x, y - 60, x, y, 21, iron); plate(x - 19, y - 65, 38, 14, brass);
      wheel(x, y - 33, 18, p.warn ? 3 * t : 0, rust);
      if (p.warn || p.rising) plume(a, x, y - 66, t, p.warn ? 126 : 50, p.warn ? 23 : 14, 14);
      if (p.rising) {
        // 泄水落点截在实时渠面，到达坡脚前就被水淹住时缩短水柱。
        const d = u < 18 || (u > 28 && u < 38) ? 1 : -1;
        for (let i = 0; i < 54; i++) {
          const v = (i / 54 + t * 1.71) % 1, U = x + d * (8 + v * 119), V = y - 57 + 219 * v * v;
          if (V < Math.min(p.y, ter.at(U))) box(U, V, 8, 5 + 11 * v, i % 5 ? '#9ba682b0' : '#e4dab1d0');
        }
      }
    }
  }
  const halls = { crystal, pumphouse }, decks = { crystal: gallery, balance: cantilever, pumphouse: aqueduct };
  function make(id, s) { return halls[id]?.(s) || SA.TerrainIndustrial?.make(id, s) || SA.TerrainTransit?.make(id, s); }
  function paint(a, ter, cam, t, front) {
    if (decks[ter.id]) decks[ter.id](a, ter, cam, t, front);
    else if (SA.TerrainTransit?.decks[ter.id]) SA.TerrainTransit.decks[ter.id](a, ter, cam, t, front);
    else SA.TerrainIndustrial?.paint(a, ter, cam, t, front);
  }
  return { make, paint };
})();
