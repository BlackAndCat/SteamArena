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
  const halls = { crystal }, decks = { crystal: gallery, balance: cantilever };
  function make(id, s) { return halls[id]?.(s); }
  function paint(a, ter, cam, t, front) { decks[ter.id]?.(a, ter, cam, t, front); }
  return { make, paint };
})();
