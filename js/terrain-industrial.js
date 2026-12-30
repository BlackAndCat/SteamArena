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
        const color = mix('#221f2a', '#624b3e', y / 570);
        s.skyBand.box(0, y, 1, 4, color); b.box(0, y, width, 4, color);
      }
      const nickel = ['#20222c','#25323a','#394951','#576363','#909682'];
      const gold = ['#28232a','#4b302f','#775039','#ae7341','#dba45e'];
      // 后排只有暗立轴和横贯机房的传动轴，给前排铜轮之间留出纵向空隙。
      for (let x = 0; x < width; x += 112) {
        b.box(x, 0, 24, 570, '#352931'); b.box(x + 5, 0, 6, 570, '#493337');
        for (const y of [109, 336, 485]) {
          b.box(x, y, 112, 15, '#382930'); b.box(x, y, 112, 3, '#6c4938');
          b.box(x + 6, y - 9, 32, 32, '#4d3932'); b.box(x + 8, y - 8, 6, 30, '#77523b');
        }
      }
      // 近层下移时仍盖住后墙的下沿，低机位从升降柱之间看到的是轴座下的机坑。
      n.box(0, 495, width, 325, '#58453b');
      n.box(0, 495, width, 12, '#392d32');
      n.box(0, 495, width, 3, '#735740');
      for (let x = 224; x < width; x += 448) {
        const high = x % 896 === 224;
        if (high) {
          a.wheel(x, 233, 174, x, ['#352830','#584035','#423035','#503739','#675042','#806147'], 44);
        }
        for (const d of [-1, 1]) {
          const u = x + d * 187;
          a.beam(u, 0, u, 820, 49, iron);
          for (const k of [-14, 8]) a.box(u + k, 0, 6, 820, '#21232a');
          for (const h of [45, 454, 641]) {
            a.plate(u - 34, h, 68, 27, worn); a.plate(u - 30, h + 27, 60, 12, iron);
          }
          // 活动铜块沿立柱内的导杆运行，杆端嵌进顶梁下的两只轴瓦。
          a.beam(u, 81, u, 455, 13, worn);
          for (const y of [87, 440]) a.plate(u - 17, y, 34, 15, iron);
          rods.push({ x: u, phase: x + d * 1.56 });
        }
        for (let i = -1; i <= 1; i++) {
          const u = x + i * 104, count = i ? 6 : 8, alloy = i ? nickel : gold;
          const r = i ? 29 : 51, step = i ? 43 : 49, h = (i ? 145 : 77) + (high ? 0 : 53);
          const bottom = h + count * step;
          a.beam(u, 0, u, 820, i ? 18 : 27, iron);
          if (i) {
            // 短轴的拨爪从齿根接回细杆，细杆两头嵌在上下轴座内。
            const l = u - i * 40;
            a.beam(l, h - 9, l, bottom + 8, 6, worn);
            for (const y of [h - 9, bottom + 8]) a.beam(u, y, l, y, 9, iron);
          }
          for (const v of [h - 17, bottom]) {
            a.plate(u - r - 4, v, 2 * r + 8, 16, iron);
            a.box(u - 14, v + (v < h ? -8 : 16), 28, 8, worn[3]);
          }
          // 位轮叠在同一根轴上。短轴六层，中轴八层，组间让出一截钢套。
          a.plate(u - r + 9, h + count / 2 * step - 8, 2 * r - 18, 14, iron);
          for (let j = 0; j < count; j++) {
            const v = h + j * step + (j < count / 2 ? 1 : 10), H = step - 15;
            // 上下薄缘分开轮唇与轴颈，左侧的铜光不跟随转角移动。
            if (i) a.beam(u - i * 40, v + H - 3, u - i * 25, v + H - 3, 5, worn);
            a.oval(u, v + H, r, 5, alloy[0]); a.box(u - r, v, 2 * r + 1, H, alloy[0]);
            for (const [w, c] of [[.94,2],[.71,3],[.43,4],[.21,3],[-.29,2],[-.72,1]]) {
              const start = round(-w * r);
              a.box(u + start, v, r - start, H - 5, alloy[c]);
            }
            a.oval(u, v, r + 1, 5, alloy[2]);
            a.oval(u - 3, v, r - 7, 3, alloy[3]);
            a.box(u - r + 3, v + 2, r + 4, 2, alloy[4]);
            a.oval(u, v + H - 4, r + 2, 4, alloy[2]);
            for (let k = -r + 1; k < r - 2; k += 10) {
              const depth = v + H - 8 + round(4 * Math.sqrt(1 - k * k / (r * r)));
              a.box(u + k, depth, 6, 6, alloy[1]); a.box(u + k, depth, 6, 2, worn[3]);
            }
            drums.push({ x: u, y: v + 6, r: r - 4, h: H - 15, phase: rnd(700) / 100, dir: (j + i) % 2 ? 1 : -1 });
          }
        }
        for (const y of [24, 563, 748]) {
          a.beam(x - 224, y, x + 224, y, 24, iron);
          for (const d of [-1, 1]) a.beam(x + d * 185, y, x + d * 93, y + 72, 12, worn);
        }
      }
      n.box(0, 0, width, 820, '#42384138');
    }
    function animate(g, t, left = 0, right = width) {
      const p = pen(g);
      // 仍按原有相位送进下一齿，相邻位轮反转。只露出正面经过光带的凹槽。
      for (const r of drums) {
        if (r.x + r.r + 5 < left || r.x - r.r - 5 > right) continue;
        const f = t * 0.67 + r.phase, turn = (Math.floor(f) + Math.min(1, (f % 1) * 3)) * 0.48;
        for (let i = 0; i < 9; i++) {
          const k = i * 2 * PI / 9 + turn * r.dir, w = cos(k);
          if (w < 0.1) continue;
          const x = r.x + sin(k) * r.r - w * 4;
          p.box(x, r.y, w * 7, r.h, '#3d252a91'); p.box(x, r.y + r.h, w * 7, 2, '#ebbc777d');
        }
      }
      for (const r of rods) {
        if (r.x + 23 < left || r.x - 23 > right) continue;
        const k = r.phase + t * 2.13, x = r.x, y = 287 + sin(k) * 106;
        p.plate(x - 21, y - 23, 42, 50, worn); p.wheel(x, y, 15, k, worn, 12);
      }
      // 车身随整列闸板升起时，后方铜轮仍沉在暖灰的反光里。
      for (let y = 0; y < 820; y += 12) {
        g.globalAlpha = 0.08 + Math.min(0.54, Math.max(0, y - 93) / 622);
        p.box(0, y, width, 12, '#a18b76');
      }
      g.globalAlpha = 1;
    }
    return { draw, animate, overcast: true };
  }

  // 每根柱单独抬升。齿条和双活塞随顶盖进出，轮轴固定在床身上，只随行程旋转。
  // 十五个四格宽工位共用一套原尺寸画片。齿条多留一段供固定齿轮咬合，低位藏进座内。
  let ramArt;
  function ramWorks() {
    const foot = machineSheet(192, 326, a => {
      const { box, plate, rod, beam, bolt } = a;
      // 床座两侧的立柱一直通到横梁下，再由内斜撑托住两只油缸。
      box(0, 0, 192, 326, iron[0]);
      for (let y = 63; y < 300; y += 33) {
        box(13, y, 166, 28, '#22242a'); box(14, y, 164, 2, '#383437');
      }
      for (const d of [-1, 1]) {
        const x = 96 + d * 78;
        beam(x, 263, 96 + d * 27, 156, 17, iron);
        box(x - 12, 42, 24, 262, iron[0]); box(x - 9, 46, 18, 244, iron[2]);
        box(x - 8, 46, 4, 243, iron[3]); box(x + 3, 46, 5, 246, iron[1]);
        for (let y = 75; y < 282; y += 43) bolt(x, y, iron);
        plate(x - 16, 152, 32, 19, iron); plate(x - 15, 256, 30, 37, iron);
      }
      for (const y of [28, 172, 285]) plate(1, y, 190, 20, iron);
      for (let j = 0; j < 6; j++) {
        rod(69, 201 + j * 10, 123, 201 + j * 10, 6, '#10131c');
        box(69, 204 + j * 10, 55, 1, iron[2]);
      }
      ['#10161d21', '#10161d59', '#10161d86', '#10161dcf', iron[0]].forEach((c, i) => box(0, 186 + i * 28, 192, 28, c));
    });
    const bank = machineSheet(192, 166, ({ box, plate, beam }) => {
      box(0, 0, 192, 5, '#b8a473'); box(0, 0, 192, 2, '#ffe2a5');
      plate(0, 6, 192, 27, iron);
      for (const d of [-1, 1]) beam(96 + d * 8, 49, 96 + d * 74, 116, 18, iron);
      plate(76, 42, 40, 24, iron);
    });
    const cap = machineSheet(190, 38, ({ box, plate, bolt }) => {
      plate(0, 6, 190, 27, iron); box(1, 6, 188, 5, iron[0]);
      box(1, 0, 188, 6, '#b8a473'); box(2, 0, 186, 2, '#ffe2a5');
      for (let u = 10; u < 186; u += 13) box(u, 2, 3, 4, '#675744');
      for (const x of [32, 158]) {
        plate(x - 16, 5, 33, 27, worn); box(x - 9, 7, 19, 5, '#24191e');
        box(x - 9, 12, 19, 2, worn[4]); bolt(x, 24, brass);
      }
      box(65, 16, 60, 8, iron[0]); box(67, 17, 56, 2, iron[3]);
    });
    const ram = long => machineSheet(190, 374, ({ box, beam, bolt, plate }) => {
      box(0, 0, 190, 374, '#101721');
      // 柱芯以铸铁纵筋连着横担，检修孔向下隐入固定床座。
      if (long) {
        box(76, 51, 47, 310, iron[1]); box(78, 51, 3, 310, iron[3]);
        box(117, 51, 3, 310, iron[2]); box(88, 51, 22, 310, '#323238');
        for (let y = 65; y < 349; y += 42) {
          box(92, y, 14, 28, iron[0]); box(92, y + 28, 14, 1, '#594c41');
          box(95, y - 3, 8, 34, iron[0]); bolt(99, y + 35, iron);
        }
      }
      for (const d of [-1, 1]) {
        const x = 95 + d * 77, u = 95 + d * (long ? 46 : 31);
        box(x - 11, 0, 22, 374, iron[2]); box(x - 10, 0, 3, 374, iron[4]);
        box(x + 3, 0, 6, 374, iron[1]);
        for (let v = 49; v < 374; v += 29) bolt(x, v, iron);
        beam(x, 73, u, 32, 13, iron);
        box(u - 11, 28, 22, 346, worn[1]); box(u - 9, 28, 16, 346, worn[3]);
        box(u - 7, 28, 5, 346, worn[4]); box(u - 6, 28, 2, 346, '#d9ba80');
        plate(u - 15, 30, 30, 17, iron);
      }
      if (long) for (let y = 50; y < 368; y += 15) {
        box(57, y, 10, 8, worn[2]); box(57, y, 10, 2, worn[4]);
      }
      beam(56, 52, 134, 52, 12, iron);
    });
    const housing = long => machineSheet(190, 166, ({ box, oval, beam, plate }) => {
      for (const d of [-1, 1]) {
        const u = 95 + d * (long ? 46 : 31);
        plate(95 + d * 77 - 15, 46, 31, 33, iron);
        box(95 + d * 77 - 12, 57, 24, 8, worn[2]);
        if (long && d === -1) {
          for (const y of [37, 142]) plate(u - 20, y, 41, 19, iron);
        } else {
          beam(u, 78, u, 154, 38, iron);
          for (const y of [74, 135]) plate(u - 22, y, 45, 20, iron);
          box(u - 17, 94, 34, 5, worn[3]); box(u + 6, 99, 10, 36, iron[1]);
        }
      }
      if (long) {
        oval(104, 98, 44, 46, iron[0]); oval(104, 98, 41, 42, '#372729');
      }
    });
    return { foot, bank, cap, long: ram(true), short: ram(false), gear: housing(true), twin: housing(false),
      pinion: machineWheel(38, worn, 16) };
  }

  function rams(a, ter, cam, t, front) {
    if (front) return;
    const { g, box } = a, { cells, edges } = ter.works.motion;
    const art = ramArt ||= ramWorks(), base = round(cells[0].y), start = cells[0].l.x, end = cells.at(-1).r.x;
    const l = Math.floor(cam.x - 64), r = Math.ceil(cam.x + cam.w + 64);
    // 两端的车道跟随场界向外展开，始终是固定铸铁座。先铺一层实底，缩绘不会透出后厅。
    box(l, base, r - l, Math.max(1, cam.y + cam.h + 64 - base), iron[0]);
    for (let x = start + Math.floor((l - start) / 192) * 192; x < r; x += 192) {
      g.drawImage(art.foot, x, base);
      if (x <= start || x + 192 >= end) g.drawImage(art.bank, x, base);
    }
    // 倒角只有两个世界像素，缩绘后可能只占一列。按画布列心取同一条接触线，
    // 两侧各多托一列柱身，避免两条半透明竖边叠完仍然看得见后厅。
    // 无画面检查的画布没有变换矩阵，按原尺寸走相同的倒角取样。
    const m = g.getTransform?.() || { a: 1, d: 1, e: 0, f: 0 };
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = iron[0];
    for (const e of edges) {
      if (e.x < l || e.x > r || e.left.y === e.right.y) continue;
      const lo = Math.floor((e.x - 1) * m.a + m.e), hi = Math.ceil((e.x + 1) * m.a + m.e);
      for (let i = lo - 1; i <= hi; i++) {
        const y = round(ter.at((i + 0.5 - m.e) / m.a) * m.d + m.f);
        g.fillRect(i, y, 1, round(base * m.d + m.f) - y + 3);
      }
    }
    g.restore();
    for (const c of cells) {
      if (!c.h || c.r.x < l || c.l.x > r) continue;
      const x = c.x, y = round(c.y), rise = base - y, long = c.h > 2 * G;
      const depth = rise + (long ? 157 : 89);
      g.drawImage(long ? art.long : art.short, 0, 0, 190, depth, x - 95, y, 190, depth);
      g.drawImage(long ? art.gear : art.twin, x - 95, base);
      // 左齿条上行时小齿轮顺时针转动，回程原路倒转。每走十五像素恰好转过一齿。
      if (long) art.pinion(g, x + 9, base + 98, (rise / 15 + 0.5) * PI / 8);
      g.drawImage(art.cap, x - 95, y);
      for (const d of [-1, 1]) {
        const u = x + d * 63;
        if (c.warn || c.phase) {
          const shake = c.warn ? round(2 * sin(t * 89 + x)) : 0;
          box(u - 8, y + 7 + shake, 17, 4, c.warn ? brass[5] : worn[3]);
          plume(a, u, y + 5, t + (x + 1000) / 97, c.warn ? 140 : 65, 17, -d * 22, '#fff8e3', c.warn ? 19 : 11);
        } else if (sin(t + x + d) > 0.67) plume(a, u, y, t, 34, 9, 10, '#b9b7a9', 6);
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
    const p = ['#627078', '#6b6f75', '#8b7974', '#a38c7e', '#b79b85'];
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
        for (let j = 0; j < 4; j++) b.box(x + 5 + j * 14, y + 11, 8, 11, j % 3 ? '#b7aa8d' : '#68737b');
        // 远烟沿风向拉开，整道只染一次，避免透叠成与前景破口等亮的烟球。
        const drift = 62 + rnd(76), lift = 46 + rnd(61), soot = rnd(3);
        if (soot) for (let j = 0; j < lift; j += 3) {
          const u = j / lift, v = x + 17 + drift * u * u;
          const w = (6 + u * 24 + 4 * sin(u * 14 + x)) * Math.min(1, 5 * (1 - u));
          const c = soot === 1 ? '#606f7a3c' : '#ebe7d835';
          b.box(v - w, y - h - 10 - j, w * 2, 3, c);
          if (v + w >= width) b.box(v - w - width, y - h - 10 - j, w * 2, 3, c);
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
      // 谷底先铺到画带下缘，再砌桥墩。远厂在拱内渐隐，仰拍或转面时桥下也不会透出清屏色。
      for (let y = 348; y < 492; y += 4) {
        n.g.globalAlpha = (y - 348) / 144;
        n.box(0, y, width, 4, '#a7b3b5');
      }
      n.g.globalAlpha = 1;
      n.box(0, 492, width, 328, '#a7b3b5');
      for (let x = 112; x < width; x += 224) {
        arch(a, x, 358, 112, 377, p);
        a.box(x - 112, 321, 224, 29, p[1]);
        a.box(x - 112, 321, 224, 6, p[3]);
        for (let j = -98; j < 112; j += 28) a.rod(x + j, 299, x + j, 321, 3, p[0]);
        a.rod(x - 112, 299, x + 112, 299, 3, p[0]);
      }
      // 两跨共用一个台帽，画带两端各留半个。
      for (let x = 0; x <= width; x += 224) {
        a.box(x - 27, 482, 54, 12, p[3]); a.box(x - 27, 482, 54, 4, p[4]);
      }
      // 排汽塔落在墩顶，只露出背光的百叶，不与近侧铜管上的阀轮重复。
      for (let x = 224; x < width; x += 672) {
        a.box(x - 12, 195, 24, 59, p[1]); a.box(x + 6, 195, 6, 59, p[2]);
        a.box(x - 21, 185, 42, 12, p[0]); a.box(x - 21, 185, 42, 3, p[4]);
        a.box(x - 30, 251, 60, 107, p[1]); a.box(x - 24, 251, 48, 107, p[2]);
        a.box(x - 34, 245, 68, 9, p[0]); a.box(x - 34, 245, 68, 3, p[4]);
        for (let j = 0; j < 5; j++) a.box(x - 16, 266 + 9 * j, 32, 5, p[0]);
        a.box(x - 34, 351, 68, 10, p[1]);
      }
      // 让远桥的下端退入同一片谷雾，保持实车和高压白汽的深浅跨度。
      for (let y = 316; y < 820; y += 6) {
        n.g.globalAlpha = Math.min(0.59, (y - 316) / 386);
        n.box(0, y, width, 6, '#adbdc4');
      }
      n.g.globalAlpha = 1;
    }
    function animate(g, t) {
      const a = pen(g);
      // 砖桥上的低压排气细而横飘，和战斗层竖直的高压白汽分开。
      for (let x = 224; x < width; x += 672) for (let j = 0; j < 62; j += 2) {
        const u = j / 62, w = (7 + 15 * u + 4 * sin(13 * u - 3 * t + x)) * Math.min(1, 5 * (1 - u));
        a.box(x + 83 * u * u - w, 183 - j, w * 2, 2, '#eee5ce55');
      }
      // 谷雾贴着拱脚分层掠过。每层的末端平息在画带内，转面时不在拼缝处加深。
      for (let i = 0; i < 8; i++) {
        const x = 217 + (i * 659) % (width - 434) + 56 * sin(t * 0.14 + i * 4);
        const y = 409 + i * 24 + 3 * sin(t * 0.31 + i);
        a.box(x - 149, y, 249, 4, '#f0f4ee0e');
        a.box(x - 77, y + 4, 218, 3, '#f0f4ee09');
      }
    }
    return { draw, animate, overcast: true };
  }
  // 只存放不变的结构，贴图用原有世界坐标落笔，保留小数端点四舍五入的次序。
  function imprint(x, y, width, height, draw) {
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    const g = c.getContext('2d');
    g.translate(-x, -y); draw(pen(g));
    return c;
  }
  // 桥券自带两侧半墩。近镜看不到墩脚，转面拉远时只把底部笔直的砖柱向下延伸。
  let spanInk, hoopInk, valveInk;
  // 平接处的斜撑可共用。场内各位置只记住最新的一对高度，地表移动时就地换图。
  const struts = new Map();
  function pipeStrut(g, ter, x, v, y) {
    const key = Math.max(ter.x0 - 80, Math.min(x, ter.x0 + ter.len));
    const top = Math.floor(v);
    let p = struts.get(key);
    if (!p || p.v !== v || p.y !== y) {
      const tile = imprint(x - 6, top, 92, y + 25 - top, a => {
        a.beam(x, v + 8, x, y + 18, 11, iron);
        a.beam(x, v + 12, x + 80, y + 21, 7, iron);
      });
      struts.set(key, p = { y, v, tile });
    }
    g.drawImage(p.tile, x - 6, top);
  }
  function pipeHoop(valve) {
    return imprint(-52, -6, 104, 120, ({ plate, rod, bolt, wheel }) => {
      plate(-15, -6, 30, 120, iron);
      for (const d of [-1, 1]) {
        rod(d * 16, 0, d * 16, 107, 6, worn[3]);
        for (let v = 4; v < 108; v += 15) bolt(d * 15, v, worn);
      }
      if (valve) {
        plate(-52, 24, 104, 59, iron);
        wheel(0, 52, 38, 0.31, rust);
      }
    });
  }
  // 冷凝水珠沿红铜管背向下淌。大管和砖座不随弹坑凹陷，顶部栈道和被掀开的铁皮才读现时剖面。
  function pipeline(a, ter, cam, t, front) {
    if (front) return;
    const { box, g } = a;
    const l = Math.floor(cam.x - 32), r = Math.ceil(cam.x + cam.w + 32);
    const y = Math.round(ter.works.climate.mainY) + 41;
    const bottom = Math.ceil(cam.y + cam.h) + 32;
    if (bottom > y + 97) {
      spanInk ||= imprint(-168, -8, 336, 232, p => arch(p, 0, 0, 160, 96, rust));
      for (let x = Math.floor((l - 160) / 320) * 320; x < r + 160; x += 320) {
        g.drawImage(spanInk, x - 168, y + 97);
        if (bottom > y + 329) g.drawImage(spanInk, 0, 216, 336, 16, x - 168, y + 313, 336, bottom - y - 313);
      }
    }
    for (let x = Math.floor(l / 80) * 80; x < r; x += 80) {
      const v = ter.at(x);
      if (v < y - 22) pipeStrut(g, ter, x, v, y);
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
      const c = x % 576 === 0 ? (valveInk ||= pipeHoop(true)) : (hoopInk ||= pipeHoop(false));
      g.drawImage(c, x - 52, y - 6);
      // 小轮辐条恰落在半像素上，继续在世界坐标取整。
      if (x % 576 === 0) a.wheel(x, y + 52, 12, 0, brass);
    }
    for (let x = l; x < r;) {
      // 连续等高的像素可以合画。坑壁边的铆钉仍按原先的逐列覆盖顺序，留出最后两列。
      const u = x, v = round(ter.at(x));
      do { x++; } while (x < r && round(ter.at(x)) === v);
      const w = x - u;
      box(u, v, w, 21, iron[0]); box(u, v, w, 3, '#fee3a9');
      box(u, v + 4, w, 11, iron[3]); box(u, v + 18, w, 2, worn[4]);
      for (let j = Math.ceil(u / 8) * 8; j < x; j += 8) {
        box(j, v + 4, 1, 11, iron[1]);
        if (j % 16 === 0) {
          box(j, v + 9, 1, 3, iron[5]);
          if (j + 3 > x) box(x, v + 9, j + 3 - x, 3, iron[5]);
        }
      }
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
    // 四层云海共用近景画带，远天薄云跟随后景。跨过画带边缘的半朵云也画在另一端。
    function cloud(band, x, y, w, h, c) {
      band.oval(x, y, w, h, c);
      if (x < w) band.oval(x + width, y, w, h, c);
      if (x + w >= width) band.oval(x - width, y, w, h, c);
    }
    function draw() {
      for (let y = 0; y < 570; y += 4) {
        const color = mix('#466682', '#f5e1be', Math.min(1, y / 540));
        s.skyBand.box(0, y, 1, 4, color); b.box(0, y, width, 4, color);
      }
      // 细云在远处，底下的山巅露出云海。一排较暗的塔尖把云层压到桥下。
      for (let i = 0; i < 92; i++) cloud(b, rnd(width), 50 + rnd(361), 55 + rnd(164), 2 + rnd(10), '#f7f2da1e');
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
        cloud(n, x, y, 113, h, ['#e8e6d6','#c4d2d4','#a4b6bf','#8196a5'][j]);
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
  // 砖塔与铁箍都固定在同一座系留台上。左右共用一张侧影，桥面后的券门留空，可见云海。
  function berthTower() {
    const c = document.createElement('canvas'); c.width = 202; c.height = 1190;
    const g = c.getContext('2d'), { box, oval, rod, plate, beam } = pen(g);
    g.translate(101, 526);
    const strap = ['#46515b', '#556169', '#697279', '#82878a', '#aaa398', '#b6aa98'];
    const clay = ['#835b53', '#976757', '#a9745f', '#b8876a'];
    box(-77, -367, 154, 1031, clay[1]);
    for (let j = 0; j < 45; j++) {
      const Y = -350 + j * 23;
      box(-77, Y, 154, 2, clay[0]);
      for (let k = -1; k < 2; k++) {
        const X = k * 44 - (j % 2 ? 0 : 22);
        box(X, Y, 2, 23, clay[0]);
        if (sin(j * 4 + k) > 0.6) box(X + 2, Y + 2, Math.min(42, 75 - X), 21, clay[2]);
      }
    }
    // 塔窗藏在上层横箍之间，只给少数窄格留暖光。亮铜和金色大面留给可击破的气囊。
    for (const j of [-1, 0, 1]) {
      const u = j * 43;
      oval(u, -267, 15, 23, strap[0]); box(u - 15, -267, 31, 64, strap[0]);
      for (let v = 0; v < 4; v++) box(u - 9, -271 + v * 16, 18, 13, v === 1 || !j && v === 0 ? '#d6b581' : '#948378');
      rod(u, -277, u, -207, 3, strap[0]);
      box(u - 17, -206, 35, 5, clay[3]);
    }
    // 拱券逐列收拢，最下沿接在横箍上。桥面与天空由原来的两层从门洞中穿过。
    for (let i = -61; i <= 61; i++) {
      const h = round(Math.sqrt(3721 - i * i));
      box(i, -84 - h, 1, 18, Math.floor(Math.asin(i / 61) * 7) % 2 ? clay[3] : clay[2]);
      box(i, -74 - h, 1, 16, strap[0]);
      g.clearRect(i, -64 - h, 1, 147 + h);
    }
    box(-8, -151, 16, 25, '#c49c79');
    for (const j of [-1, 1]) beam(j * 74, -364, j * 74, 663, 24, strap);
    for (const v of [-369,-343,-177,83,234]) plate(-96, v, 192, 22, strap);
    for (const j of [-1, 1]) beam(j * 74, -373, 0, -452, 13, strap);
    beam(0, -518, 0, -357, 13, strap);
    return c;
  }
  let berthWall;
  // 高处的悬索连接两座系留塔。气囊吊带只用于布景，铁锚则从可击断的真实链头垂下。
  const wireY = x => -64 - 106 * ((x - 640) / 773) ** 2;
  // 斜拉索与窄吊带随贴图一起缩小会断成虚线。沿原斜线自下而上采样，每个连续的竖段只画一次。
  function stay(a, x, y, X, Y, w, c) {
    const n = Math.ceil(y - Y), off = (w - 1) / 2;
    for (let i = 0; i <= n;) {
      const left = round(x + (X - x) * i / n - off), base = round(y + (Y - y) * i / n - off);
      while (i < n && round(x + (X - x) * (i + 1) / n - off) === left) i++;
      const top = round(y + (Y - y) * i / n - off);
      a.box(left, top, w, base - top + w, c);
      i++;
    }
  }
  function mooringWire(a, ter) {
    for (let x = -133; x < 1413; x += 3)
      a.box(x, wireY(x) - 3, 3, 6, '#41484e');
    for (const x of [-133, 1413]) {
      const y = ter.at(x) - 363;
      for (const d of [-1, 1]) stay(a, x + d * 51, y, x + d * 6, -170, 8, '#535d62');
      a.rod(x, y, x, -170, 11, '#46515b');
      for (const v of [-178, -113, -56]) a.box(x - 16, v, 32, 9, '#50585c');
    }
  }
  // 场内每一跨只保留最近一次的两端标高，坡肩或弹坑改变后仅重描该跨。两端延伸的平桥各共用一格。
  const spans = new Map(), bagInk = new WeakMap();
  function crossbrace(g, ter, x, y, v) {
    const key = Math.max(ter.x0 - 108, Math.min(x, ter.x0 + ter.len));
    const top = Math.floor(Math.min(y, v)) + 5;
    let p = spans.get(key);
    if (!p || p.y !== y || p.v !== v) {
      const tile = imprint(x - 10, top, 126, Math.ceil(Math.max(y, v)) + 108 - top, ({ beam, plate }) => {
        beam(x, y + 13, x, y + 98, 11, iron);
        beam(x, y + 98, x + 108, v + 98, 14, iron);
        beam(x, y + 16, x + 108, v + 97, 9, iron);
        beam(x, y + 96, x + 108, v + 17, 8, iron);
        plate(x - 9, y + 88, 18, 18, worn);
      });
      spans.set(key, p = { y, v, tile });
    }
    g.drawImage(p.tile, x - 10, top);
  }
  // 吊点含小数，按物件复用囊体。连爆引信走完、囊体真正破裂时再换碎布与余火。
  function gasbag(g, q) {
    const { x, y } = q, left = round(x) - 71, top = round(y) - 48;
    let c = bagInk.get(q);
    if (!c) {
      c = imprint(left, top, 142, 106, ({ oval, rod, bolt, plate, wheel }) => {
        oval(x, y, 68, 46, iron[0]); oval(x, y, 65, 43, '#7a4230'); oval(x, y - 6, 64, 36, '#bd7747');
        oval(x, y - 17, 55, 21, '#dda969'); oval(x, y - 23, 44, 10, '#f3cf8c');
        for (let j = -3; j <= 3; j++) {
          const h = 43 - 2 * j * j, u = x + j * 17;
          rod(u, y - h, u, y + h, 5, j % 2 ? '#714331' : '#412c2a');
          rod(u - 1, y - h, u - 1, y + h, 1, '#d09a57'); bolt(u, y + 7, worn);
        }
        rod(x - 63, y + 7, x + 63, y + 7, 5, '#51312b');
        plate(x - 16, y + 37, 32, 12, worn); wheel(x, y + 46, 9, 0.3, rust);
      });
      bagInk.set(q, c);
    }
    g.drawImage(c, left, top);
  }
  function skybridge(a, ter, cam, t, front) {
    if (front) return;
    const { box, rod, oval, beam, bolt } = a, l = Math.floor(cam.x - 108), r = Math.ceil(cam.x + cam.w + 108);
    const w = ter.works, f = w.climate.wind / ter.def.wind.force;
    if (cam.y < 128 && l < 1490 && r > -210) mooringWire(a, ter);
    for (const d of [-1, 1]) {
      const x = 640 + d * 773, y = ter.at(x);
      if (x < l - 300 || x > r + 300) continue;
      berthWall ||= berthTower();
      const X = x - 101, Y = round(y) - 526;
      a.g.drawImage(berthWall, X, Y);
      // 续十六排砖，多搭十六像素，拉远时接缝处的砖仍然相接。
      for (let v = Y + 1174; v < cam.y + cam.h + 32; v += 368)
        a.g.drawImage(berthWall, 0, 806, 202, 384, X, v, 202, 384);
      a.wheel(x, y - 435, 26, t * 0.17, worn, 17);
      pennant(a, x, y - 516, t, f);
    }
    // 铆板上缘逐像素服从损毁后的剖面。下部斜腹杆透出云层，不用实心地块填满桥孔。
    for (let x = Math.floor(l / 108) * 108; x < r; x += 108) {
      const y = ter.at(x), v = ter.at(x + 108);
      crossbrace(a.g, ter, x, y, v);
      if (x % 432 === 0) {
        beam(x, y + 66, x, y + 249, 8, iron);
        pennant(a, x, y + 126, t * 0.85, f);
      }
    }
    for (let x = l; x <= r;) {
      const u = x, y = round(ter.at(x));
      do { x++; } while (x <= r && round(ter.at(x)) === y);
      const width = x - u;
      box(u, y, width, 23, iron[0]); box(u, y, width, 4, '#efcc7e'); box(u, y + 5, width, 13, iron[3]);
      for (let j = Math.ceil(u / 23) * 23; j < x; j += 23) bolt(j - 2, y + 10, iron);
    }
    for (const q of w.rigging.items) {
      const { x, y } = q;
      if (x < l || x > r) continue;
      if (q.kind === 'anchor') {
        const v = wireY(x);
        rod(x, v, x, q.cable.y0, 7, iron[3]); box(x - 8, v - 7, 16, 16, worn[2]);
        if (q.landed) continue;
        if (q.vy == null) a.chain(x, q.cable.y0, q.cable.y1 + 6);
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
      for (const d of [-1, 1]) {
        const X = x + d * 72;
        stay(a, x + d * 45, y - 27, X, wireY(X), 3, iron[1]);
      }
      gasbag(a.g, q);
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
  // 轮辐八等分，齿数也取八的倍数。只在首次转到某一相位时画齿轮，多个卷筒共用同一组整数像素画片。
  function machineWheel(radius, palette, teeth) {
    const frames = [], edge = Math.ceil(radius + PI * radius / teeth + 2);
    return (g, x, y, angle) => {
      const k = round(angle * 64 / PI) & 15;
      frames[k] ||= machineSheet(2 * edge, 2 * edge, a => a.wheel(edge, edge, radius, k * PI / 64, palette, teeth));
      g.drawImage(frames[k], round(x) - edge, round(y) - edge);
    };
  }

  // 远处的井笼和炉膛都在视差层。轨道延续到黑暗处，炉火只透过铸铁栅格，不投到近处的车身上。
  function pithead(s) {
    const { back: b, near: n, width, rnd, mix } = s, p = pen(n.g);
    const shafts = [192, width - 192], mouths = [];
    function draw() {
      for (let y = 0; y < 570; y += 3) {
        const c = mix('#202533', '#905342', Math.min(1, y / 620));
        b.box(0, y, width, 3, c); s.skyBand.box(0, y, 1, 3, c);
      }
      // 大块岩顶留出宽阔黑腔，细碎钟乳只集中在两端。远处巷道用低反差横梁给出纵深。
      for (let x = 0; x < width; x += 7) {
        const y = 54 + 29 * sin(x * 0.009) + 19 * cos(x * 0.021) + rnd(9);
        b.box(x, 0, 7, y, '#252634');
        if ((x < 210 || x > width - 210) && rnd(9) === 0) b.box(x, y, 3, rnd(61), '#272735');
      }
      for (const y of [227, 367, 486]) {
        b.box(0, y, width, 9, '#37313d'); b.box(0, y, width, 2, '#4d4147');
        b.box(0, y + 9, width, 32, '#2d2a366b');
      }
      for (let x = 91; x < width; x += 330 + rnd(172)) {
        const h = 188 + rnd(112);
        b.box(x, h, 52, 570, '#3e3240'); b.box(x + 8, 0, 18, h, '#39313e');
        for (let v = h; v < 570; v += 112) {
          b.box(x - 9, v, 70, 7, '#312d38');
          for (let j = 0; j < 3; j++) b.box(x + 5 + 15 * j, v + 15, 7, 15, rnd(5) ? '#69433d' : '#9b6146');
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
        {
          const u = x, v = y - 14;
          // 每座炉只留一道宽大炉门。炉内栅条和暖光退到实车后面，不重复排满细小拱口。
          for (let i = 0; i < 11; i++) {
            const w = i * PI / 11, z = (i + 0.9) * PI / 11;
            const h = i === 5 ? 119 : 111;
            p.rod(u + 77 * cos(w), v - h * sin(w), u + 77 * cos(z), v - h * sin(z), 14, i % 3 ? '#583638' : '#704437');
          }
          for (const [w, h, col] of [[75, 106, '#281e29'], [66, 95, '#733127'], [59, 87, '#aa4127'], [51, 78, '#d76630']]) {
            n.oval(u, v, w, h, col); n.box(u - w, v, w * 2 + 1, 220, col);
          }
          for (let k = -1; k <= 1; k++) {
            const z = u + k * 32;
            n.box(z, v - 83, 8, 217, '#532b2a'); n.box(z - 2, v - 77, 2, 192, '#e07835');
          }
          for (let k = -1; k <= 1; k++) n.box(u - 71, v + 43 * k + 4, 143, 5, '#4d2b2c');
          mouths.push([u, v]);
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
          const u = x + d * 124, z = Math.max(24, Math.min(width - 24, u + d * 164));
          p.beam(z, 0, z, 820, 25, iron);
          p.beam(u, 0, u, 820, 48, worn); p.rod(u + 5, 0, u + 5, 820, 6, '#392831');
          for (let y = -41; y < 820; y += 338) {
            p.beam(u, y, z, y + 307, 23, worn);
            p.beam(u, y + 307, z, y + 307, 20, worn);
            p.plate(z - 19, y + 292, 38, 31, iron);
            p.plate(u - 31, y + 8, 62, 41, iron);
          }
        }
        p.beam(x - 164, 117, x + 164, 117, 42, worn);
        p.beam(x - 164, 210, x + 164, 210, 17, iron);
      }
      // 井架向深处褪成灰紫色，让近处吊索、矿斗和顶升台的黑铁边连成完整轮廓。
      n.box(0, 0, width, 820, '#362e426e');
    }
    const wheel = machineWheel(74, worn, 32), pinion = machineWheel(27, iron, 16);
    const cage = machineSheet(162, 144, a => {
      for (const d of [-1, 1]) {
        const u = 81 + d * 68;
        a.rod(u, 10, u, 128, 13, iron[1]); a.beam(u, 10, 81 - d * 68, 128, 9, worn);
        for (let i = 1; i <= 4; i++) a.rod(81 + d * 13 * i, 11, 81 + d * 13 * i, 127, 3, iron[2]);
      }
      a.plate(2, 3, 158, 17, iron); a.plate(2, 122, 158, 19, iron);
    });
    const glow = machineSheet(94, 154, a => a.oval(47, 77, 45, 76, '#ff893b'));
    function animate(g, t) {
      const a = pen(g);
      for (const [x, y] of mouths) {
        g.globalAlpha = 0.09 + 0.046 * sin(x + 7 * t) + 0.019 * cos(19 * t);
        g.drawImage(glow, x - 47, y - 54);
      }
      g.globalAlpha = 0.4;
      for (const x of shafts) {
        const v = round(421 + 217 * cos(t * 0.61 + x)), spin = v / 69;
        for (const d of [-1, 1]) a.rod(x + d * 68, 116, x + d * 68, v, 5, iron[0]);
        g.drawImage(cage, x - 81, v - 10);
        wheel(g, x, 118, spin); pinion(g, x + 92, 146, -spin * 2.8);
      }
      g.globalAlpha = 1;
    }
    return { draw, animate, overcast: true };
  }
  // 同一座矿井只造一套固定铁架与吊斗。轨道在断索后仍留在井架上，斗身与缆绳由当帧实体定位。
  const mines = new WeakMap(), drum = machineWheel(29, worn, 16);
  function machineSheet(w, h, paint) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const a = pen(c.getContext('2d'));
    paint(a);
    return c;
  }

  // 深处的承重桁架从两台卷扬跨过炉口。降低背梁明度，让前方可击断的黑索和吊斗轮廓更清楚。
  function gantry(a, span) {
    const { beam, plate, box, rod } = a;
    const p = ['#231f29', '#302731', '#41313a', '#514047', '#725146', '#986946'];
    // 长梁分为四个大跨，给矿斗和下方缓坡留出完整剪影。
    for (let i = 0; i < 4; i++) {
      const x = i * span / 4, r = x + span / 4;
      beam(x, -191, r, -104, 15, p);
      beam(r, -104, r, -191, 14, p);
      beam(x, -99, x, 45, 10, p);
      beam(x, 46, (x + r) / 2, 94, 11, p);
      beam((x + r) / 2, 94, r, 46, 11, p);
      for (let u = x + 28; u < r; u += 36) rod(u, 13, u, 40, 3, p[0]);
    }
    for (const v of [-191, -104, 45, 96]) {
      beam(-14, v, span + 14, v, v < 0 ? 27 : 15, p);
      for (let i = 0; i <= 4; i++) plate(i * span / 4 - 12, v - 12, 24, 24, p);
    }
    box(0, 12, span, 4, p[0]); box(0, 13, span, 1, p[4]);
    box(0, -164, span, 13, iron[0]); box(0, -162, span, 4, iron[3]);
    for (const d of [-1, 1]) {
      const x = d > 0 ? 0 : span;
      beam(x + d * 92, 211, x + d * 269, 50, 24, p);
      beam(x + d * 92, 152, x + d * 176, 96, 14, p);
      plate(x + d * 176 - 17, 83, 34, 25, p);
    }
  }

  // 井口卷筒、双侧制动轨和井底液压缸共用同一竖轴。后排斜撑比真正的台面和活塞更暗。
  function headstock(a) {
    const { beam, box, rod, plate } = a;
    for (const d of [-1, 1]) {
      const u = d * 99;
      beam(u, -735, u, 622, 27, iron);
      rod(u + 5, -717, u + 5, 619, 5, '#171922');
      beam(u, -707, 0, -615, 20, iron);
      beam(u, -561, 0, -637, 16, iron);
      beam(u, -381, d * 26, -460, 13, iron);
      for (let v = -676; v <= 588; v += 163) plate(u - 18, v, 36, 28, iron);
      for (let v = 119; v < 590; v += 159) {
        beam(u, v, -u, v + 156, 18, worn);
        beam(u, v, u, v + 151, 11, worn);
        plate(u - 19, v - 9, 38, 37, iron);
      }
    }
    for (const v of [-722, -637, -487, -456, 135, 298, 462, 618])
      beam(-135, v, 135, v, 23, iron);
    plate(-56, -496, 112, 55, iron);
    for (let x = -39; x < 41; x += 9) box(x, -486, 6, 35, worn[2]);
    plate(-36, 117, 72, 508, worn);
    box(-19, 131, 12, 481, '#895437'); box(16, 131, 11, 481, '#422632');
    for (let v = 105; v < 608; v += 125) plate(-45, v, 90, 32, iron);
  }

  // 斗口宽 96、底箍宽 74，分别贴住两段挡弹体。铆带与煤堆随矿斗一起运动，落地后交给破坏层。
  function skipBody(a, origin) {
    const { box, beam, oval, plate } = a;
    for (let j = -3; j <= 3; j++) {
      const v = 14 + 7 * cos(j * 8 + origin);
      oval(j * 12, -21, 12, v, '#13141a');
      box(j * 12 - 7, -20 - v, 10, 3, '#484045');
      box(j * 12, -17 - v, 7, 4, '#292935');
    }
    for (let j = 0; j < 64; j++) {
      const v = 45 - j * 0.17;
      box(-v, j - 25, v * 2, 1, j > 53 ? iron[1] : '#462530');
      box(-v + 4, j - 25, v * 1.53, 1, j < 18 ? '#673328' : '#8b462c');
      if (j > 22) box(-v + 7, j - 25, 8, 1, '#ad633d');
    }
    for (const d of [-1, 1]) {
      beam(0, -41, d * 41, -19, 6, iron);
      beam(d * 34, -23, d * 25, 35, 10, iron);
      a.bolt(d * 34, -12, brass);
    }
    box(-2, -13, 5, 40, '#542831');
    plate(-48, -25, 96, 12, brass); plate(-37, 27, 74, 11, iron);
  }

  // 两台同宽货台共用井架和铁裙。只缓存承重面的两侧，端头各留一列给活动缝。
  function mineWorks(ter) {
    const [left, right] = ter.works.motion.cells, span = right.x - left.x;
    const rail = machineSheet(span + 64, 434, a => { a.g.translate(32, 211); gantry(a, span); });
    const tower = machineSheet(300, 1384, a => { a.g.translate(150, 752); headstock(a); });
    const buckets = ter.works.rigging.items.map(q => machineSheet(102, 90, a => {
      a.g.translate(51, 48); skipBody(a, q.origin);
    }));
    const skirt = machineSheet(left.x1 - left.x0, 55, a => {
      a.plate(0, 0, a.g.canvas.width, 55, iron);
      a.box(5, 10, a.g.canvas.width - 10, 33, '#20262e');
      for (let j = -2; j <= 2; j++) a.box(a.g.canvas.width / 2 + j * 44, 10, 5, 33, '#161b23');
    });
    const X = u => ter.x0 + G * u, slag = ter.def.beds.find(b => b.kind === 'slag');
    const { left: start, right: end } = ter.bounds, tiles = [], beds = [];
    const top = Math.floor(Math.min(ter.at(start), ter.at(end))) - G;
    const base = Math.ceil(left.rest + G * 8), margin = G * 4;
    // 共用一张底图，按四格分块更新。相邻块只在整数世界坐标拼一次，镜头缩放时不再各自透出半列背景。
    const sheet = document.createElement('canvas');
    sheet.width = end - start + 2 * margin; sheet.height = base - top;
    const ground = pen(sheet.getContext('2d'));
    ground.g.translate(margin - start, -top);
    function strip(l, r, clinker) {
      beds.push([l, r]);
      for (let x = l; x < r; x += G * 4) {
        const w = Math.min(G * 4, r - x);
        tiles.push({ x, w, clinker, heights: new Int16Array(w) });
      }
    }
    const [a, b] = ter.damage.posts.filter(p => p.kind === 'rotten');
    strip(start - margin, left.x0 - 1); strip(left.x1 + 2, a.x - a.reach);
    strip(X(slag.l), X(slag.r), true);
    strip(b.x + b.reach, right.x0 - 1); strip(right.x1 + 2, end + margin);
    const px = a.x - 2 * G, py = Math.floor(left.rest - G);
    const props = machineSheet(b.x - a.x + 4 * G, 724, p => {
      p.g.translate(-px, -py);
      for (const q of [a, b]) {
        // 固定横梁只读两端未挖动的桥座。即使回放从断桥后开始，也不随塌板一起下陷。
        const y = q.top, l = q.x - q.reach, r = q.x + q.reach;
        const slope = (ter.at(r) - ter.at(l)) / (r - l);
        for (const d of [-1, 1]) {
          const x = q.x + d * 55, h = y + d * 55 * slope + 55;
          p.beam(x, h, x, y + 615, 26, worn);
          for (let v = 125; v < 603; v += 154) {
            p.beam(x, y + v, q.x - d * 55, y + v + 141, 14, worn);
            p.plate(x - 15, y + v - 11, 30, 28, iron);
          }
          p.plate(x - 16, h - 13, 32, 32, iron);
        }
        p.beam(l, ter.at(l) + 50, r, ter.at(r) + 50, 18, worn);
      }
    });
    return { rail, tower, skirt, buckets, props, px, py, tiles, ground, beds, top, base, margin };
  }

  // 货台卷筒、牵引链与液压杆均读实际行程。活塞在套筒内收放，履带下方的台面保留真实弹坑。
  function cage(a, c, art, at, t) {
    const { x, x0, x1, y, rest, lift } = c;
    a.g.drawImage(art.tower, x - 150, round(rest) - 752);
    for (let i = 2; i >= 0; i--)
      a.g.drawImage(art.skirt, x0, round(y + 24 + i * lift / 3));
    a.beam(x, y + 69, x, rest + 113, 40, steel);
    a.plate(x - 44, rest + 105, 88, 32, iron);
    for (const d of [-1, 1]) {
      const u = x + d * 99;
      a.rod(u, rest - 459, u, y + 21, 6, iron[0]);
      a.rod(u - 1, rest - 459, u - 1, y + 19, 2, worn[4]);
      drum(a.g, u, rest - 459, d * lift / 27);
      a.beam(u, y + 42, x, y + 86, 13, iron);
      a.plate(u - 13, y - 3, 26, 51, worn);
      if (c.warn) plume(a, u, y, t, 82, 21, -d * 24, '#ffedbe', 8);
    }
    a.plate(x0, y + 24, x1 - x0, 24, iron); a.plate(x - 32, y + 64, 64, 24, worn);
    // 台缘的两条竖向导缝禁止开坑，台内则随真实弹坑逐列取高。平段合并画，避免逐列换色。
    for (const edge of [x0 - 1, x1 + 1]) {
      const v = at(edge);
      a.box(edge, v, 1, rest - v + 67, iron[3]);
    }
    for (let u = x0; u <= x1;) {
      const v = round(at(u));
      let end = u + 1;
      while (end <= x1 && round(at(end)) === v) end++;
      a.box(u, v, end - u, 27, iron[1]); a.box(u, v, end - u, 4, '#f0c777'); a.box(u, v + 6, end - u, 8, iron[3]);
      u = end;
    }
    for (let u = Math.ceil(x0 / 24) * 24; u <= x1; u += 24) a.bolt(u, at(u) + 13);
  }

  // 采石断面的层理沿世界坐标延续。冷渣有完整的暗硬壳，只在壳下露出余烬，破口亮边由热芯层独立绘制。
  function mineRock(a, x, y, slag, bottom) {
    const h = 18 + 5 * sin(x * 0.067) + 3 * sin(x * 0.31) + 2 * cos(1.35 * x);
    const seam = 84 + 0.34 * (x % 91) + 11 * sin(x / 29) + 7 * cos(x / 8);
    a.box(x, y, 1, bottom - y, '#15151e');
    a.box(x, y, 1, seam + 123 + 27 * cos(x / 33), '#211e29');
    a.box(x, y, 1, seam + 63 + 11 * sin(x / 9), '#2b2430');
    a.box(x, y, 1, seam + 18, '#1b1923');
    if (slag) {
      const ember = Math.max(0, 3 + 5 * cos(x / 31) + 4 * sin(x / 14));
      const crack = (x + Math.floor(5 * sin(x / 23))) % 37;
      a.box(x, y, 1, seam, '#241b25'); a.box(x, y, 1, h + 21, '#301d25');
      // 冷缝里的暗红渣粒也随岩层缓存，始终埋在壳底。只有真正揭开的热芯才会往上抛火星。
      a.box(x, y + h + 8, 1, ember, '#45262a');
      a.box(x, y + h + 8, 1, ember * 0.34, '#59302c');
      if (ember > 5 && x % 17 === 4) a.box(x, y + h + 10, 1, 2, '#804333');
      a.box(x, y, 1, h + 6, '#171620');
      a.box(x, y, 1, h - 1, crack < 3 ? '#201921' : '#38313b');
      a.box(x, y, 1, 6 + 2 * sin(x / 7), '#584852');
      a.box(x, y, 1, 3, crack < 2 ? '#885746' : '#b5917d');
    } else {
      a.box(x, y, 1, 68 + h, '#2e2730'); a.box(x, y, 1, h + 3, '#54403b');
      a.box(x, y, 1, 4, '#be916d');
    }
  }

  // 破坏会从两侧重算限坡。只在版本变化时比较可见块的实高，复用未变的画布，避免木桥下陷时重画整座矿井。
  function mineFloor(a, ter, art, l, r, bottom) {
    const { top, base, margin, ground, beds } = art, rev = ter.damage.revision;
    const { left, right } = ter.bounds, start = left - margin, end = right + margin;
    for (const b of art.tiles) {
      // 镜头完全移出场界时，仍要更新用于延展的两端岩层。
      if (b.rev === rev || b.x >= Math.max(r, left) || b.x + b.w <= Math.min(l, right)) continue;
      let changed = b.rev == null;
      for (let i = 0; i < b.w; i++) {
        // 炮坑最外列的斜率只能作用在场内，镜头拉远时沿两端地脚标高续画水平岩层。
        const y = round(ter.at(Math.max(left, Math.min(right, b.x + i))));
        if (b.heights[i] !== y) { b.heights[i] = y; changed = true; }
      }
      if (changed) {
        ground.g.clearRect(b.x, top, b.w, base - top);
        for (let i = 0; i < b.w; i++) mineRock(ground, b.x + i, b.heights[i], b.clinker, base);
      }
      b.rev = rev;
    }
    // 抛射和转角会把镜头带到井架外。只续接两端的平岩层，栈桥和货台下方仍是透空的井道。
    const c = ground.g.canvas;
    if (bottom > base) for (const [x0, x1] of beds) {
      const u = x0 === start ? Math.min(l, start) : x0, v = x1 === end ? Math.max(r, end) : x1;
      a.box(u, base - 2, v - u, bottom - base + 2, '#15151e');
    }
    // 远景缩小时相邻贴图的亚像素边缘会透底。在等高的场外岩层搭接六列，场内轮廓保持原样。
    const step = margin - 6;
    for (let x = start + 6; x > l; x -= step)
      a.g.drawImage(c, 0, 0, margin, c.height, x - margin, top, margin, c.height);
    for (let x = end - 6; x < r; x += step)
      a.g.drawImage(c, c.width - margin, 0, margin, c.height, x, top, margin, c.height);
    a.g.drawImage(c, start, top);
  }

  // 木栈桥的应变和余血变化不一定重建地面。逐板读取真支点，受压裂缝、断茬和下陷在同一步出现。
  function trestle(a, p, at) {
    // 木梁预裂沿木纹扩大，真正断落后只画下陷和断茬。
    const { box } = a;
    const n = Math.max(1 - p.hp / p.max, p.strain * 2, (p.cracks || 0) / 3);
    for (let x = p.x - p.reach; x < p.x + p.reach; x++) {
      const y = at(x), v = Math.abs(x - p.x);
      const k = Math.floor(x / 23), j = x % 23, h = 32 + 7 * sin(k * 3.75);
      if (p.fall) {
        const edge = p.reach - v;
        const split = (j * 3 + k * 7) % 13, torn = k % 2 ? j : 22 - j;
        const length = edge < 18 ? 31 - edge * 0.52 + split * 0.5 : 4 + k * 7 % 11 + torn * 0.32;
        box(x, y, 1, length + 4, '#191520');
        box(x, y, 1, length, j < 20 ? '#673321' : '#3e2523');
        box(x, y, 1, 2 + split * 0.38, j < 19 ? '#ecb474' : '#aba07e');
        if (j === 6 || j === 13) box(x, y + 4, 2, length * 0.6, '#291a1e');
      } else {
        box(x, y, 1, h + 11, '#261a1d'); box(x, y, 1, h, j ? worn[k % 3 ? 2 : 3] : worn[0]);
        box(x, y, 1, 4, '#c99761'); box(x, y + 9 + 2 * sin(x / 8), 1, 3, '#332126');
        if (j === 11) a.bolt(x, y + 12, iron);
        if (n && v <= 9 + 43 * n) box(x, y + 0.45 * v + 2 * sin(v * 0.35), 1, 4, '#1d131b');
      }
    }
  }

  // 天车随轨心往返，下层导轮落在整条真索上。断索当帧只剩固定梁和自由落下的斗身。
  function haulage(a, q, image) {
    const { x, y, rail } = q;
    if (q.vy == null) {
      const u = x + (rail - x) * (y - 45 - 96) / 360;
      a.plate(rail - 23, -173, 46, 26, worn);
      a.rod(rail, -151, rail, y - 405, 14, iron[1]);
      a.rod(rail, y - 405, x, y - 45, 8, iron[0]);
      a.rod(rail - 2, y - 405, x - 2, y - 45, 2, steel[4]);
      a.plate(u - 24, 86, 48, 23, iron);
      for (const d of [-1, 1]) a.wheel(u + d * 14, 95, 10, (u - q.origin) / 10, worn);
      a.plate(u - 6, 101, 12, 18, worn);
      a.wheel(x, y - 42, 12, 0.5, brass);
    }
    a.g.drawImage(image, round(x) - 51, round(y) - 48);
  }

  function shaft(a, ter, cam, t, front) {
    const { box } = a, l = Math.floor(cam.x - 64), r = Math.ceil(cam.x + cam.w + 64);
    const at = ter.at;
    if (!front) {
      if (!mines.has(ter)) mines.set(ter, mineWorks(ter));
      const art = mines.get(ter), { cells } = ter.works.motion, { items } = ter.works.rigging;
      a.g.drawImage(art.rail, cells[0].x - 32, -211);
      for (const c of cells) if (c.x0 < r && c.x1 > l) cage(a, c, art, at, t);
      a.g.drawImage(art.props, art.px, art.py);
      mineFloor(a, ter, art, l, r, Math.ceil(cam.y + cam.h + 3));
      for (const p of ter.damage.posts) if (p.kind === 'rotten' && p.x + p.reach > l && p.x - p.reach < r)
        trestle(a, p, at);
      items.forEach((q, i) => {
        if (!q.landed && q.x > l && q.x < r) haulage(a, q, art.buckets[i]);
      });
    }
    // 井口前后只飘煤尘。沿用原来的两组粒子序号，保留沉降速度、相位与密度。
    for (let i = front ? 3 : 2; i < 136; i += 4) {
      const x = (i * 371 % 2600) - 660 + sin(t + i) * 26;
      if (x < l || x > r) continue;
      box(x, (i * 31 + t * 23) % 760, 2, 2, '#130e16ad');
    }
  }
  const scenes = { engine, artery, mooring, pithead }, decks = { engine: rams, artery: pipeline, mooring: skybridge, pithead: shaft };
  function make(id, s) { return scenes[id]?.(s); }
  function paint(a, ter, cam, t, front) { decks[ter.id]?.(a, ter, cam, t, front); }
  return { make, paint };
})();
