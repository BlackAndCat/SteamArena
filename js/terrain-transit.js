// 交通巨构。远景按整幅周期拼接，车顶和轨旁设施读本帧的物理位置，不能跟背景带一起漂移。
window.SA = window.SA || {};
SA.TerrainTransit = (() => {
  const { pen, brass, steel, rust, plume } = SA.TerrainMachinery;
  const { sin, cos, round, PI } = Math, G = SA.K.CELL * 2;
  const green = ['#0e171f', '#1a252a', '#263c3d', '#3e5652', '#758276', '#b1b89b'];
  const wine = ['#211921', '#39222a', '#592c31', '#814439', '#b16b49', '#d7a361'];

  // 预烘小块煤烟。边缘受三种尺度的涡流扰动，背光面压暗，远离烟囱后逐渐松散。
  const smoke = [];
  function soot(i) {
    if (smoke[i]) return smoke[i];
    const c = document.createElement('canvas');
    c.width = 104; c.height = 64;
    const g = c.getContext('2d'), pixels = g.createImageData(104, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 104; x++) {
      const v = y + i * 9, u = x + i * 37 + 4 * cos(v / 10);
      const f = sin(u / 7 + v / 9) * cos(v / 5) + 0.56 * sin(v * 0.53 + cos(u / 4)) * sin(u * 0.35)
        + 0.23 * sin(v * 1.67 - u) * cos(v * 0.77 + u * 0.28);
      const edge = Math.hypot((x - 52) / 49, (y - 32) / 30);
      const density = Math.max(0, Math.min(1, 1.41 - 1.67 * edge + 0.36 * f)) * Math.min(1, (1 - edge) * 8);
      if (density <= 0) continue;
      const k = 4 * (y * 104 + x), light = 29 + 17 * (1 - density) + 0.31 * y + 7 * f;
      pixels.data.set([light + 3, light, light + 9, round(239 * density)], k);
    }
    g.putImageData(pixels, 0, 0);
    return smoke[i] = c;
  }

  // 远山后是薄雾，近处大桥只有一段覆盖画幅，让桥塔、峡谷和旷野轮流入镜。
  function express(s) {
    const { width, back: b, near: n, mix, rnd } = s, p = pen(n.g);
    function draw() {
      for (let y = 0; y < 570; y += 3) {
        const c = mix('#676678', '#f3cb8c', Math.min(1, y / 388));
        b.box(0, y, width, 3, c); s.skyBand.box(0, y, 1, 3, c);
      }
      b.oval(1057, 236, 84, 84, '#edc780'); b.oval(1057, 236, 69, 69, '#ffdfa1');
      for (let i = 0; i < 63; i++) b.box(rnd(width), 94 + rnd(211), 38 + rnd(195), 1 + rnd(4), '#efd6b052');
      for (let x = 0; x < width; x += 2) {
        const u = x * 2 * PI / width, v = 283 + 87 * sin(2 * u) + 19 * cos(9 * u);
        b.box(x, v + 31 * sin(5 * u) + rnd(4), 2, 470, '#9d7980');
        const y = 348 + 91 * cos(3 * u + 2) + 19 * sin(6 * u) + 9 * cos(17 * u);
        b.box(x, y + rnd(3), 2, 410, '#796470'); b.box(x, y + 39 + 9 * sin(23 * u), 2, 410, '#695965');
        const h = 426 + 58 * cos(3 * u) + 31 * sin(2 * u) - rnd(11);
        n.box(x, h, 2, 520, '#4e4955'); n.box(x, h + 32 + rnd(14), 2, 511, '#3e404b');
      }
      // 谷地砖拱和小聚落保持低对比，桥孔向远山透光。
      for (let x = 45; x < width; x += 98) {
        for (let i = -49; i < 49; i++) {
          const h = 63 - Math.sqrt(Math.max(0, 42 * 42 - i * i));
          b.box(x + i, 328, 1, Math.abs(i) < 42 ? h : 250, '#61515b');
        }
        b.box(x - 49, 322, 98, 7, '#534c57'); b.box(x - 49, 322, 98, 2, '#bc8f77');
      }
      for (let x = 40; x < width - 65; x += 22 + rnd(61)) {
        const y = 395 + 58 * cos(6 * PI * x / width) + rnd(25);
        n.box(x, y, 32, 111, '#4b4450'); n.box(x + 8, y - 12, 7, 13, '#514652');
        for (let j = 0; j < 12; j++) n.box(x - 2 + j, y - j, 36 - j * 2, 1, '#513c49');
        for (let j = 0; j < 3; j++) n.box(x + j * 9 + 4, y + 8, 4, 7, '#ca895c');
      }
      for (let i = 0; i < 6; i++) {
        const x = 102 + i * 151, y = 165 + 29 * (i - 2.5) ** 2;
        p.rod(x, y, x, 736, 19, '#393846'); p.rod(x - 7, y, x - 7, 736, 3, '#756068');
        if (i < 5) {
          const right = 165 + 29 * (i - 1.5) ** 2;
          p.rod(x, y + 12, x + 151, right + 12, 29, '#353540');
          p.rod(x, y + 2, x + 151, right + 2, 3, '#956c5b');
          p.rod(x, i < 3 ? 535 : y + 19, x + 151, i < 3 ? right : 535, 12, '#41404a');
          for (let j = 1; j < 5; j++) {
            const u = x + 30 * j, v = y + (right - y) * j / 5;
            p.rod(u, v + 14, u, 535, 3, '#48434b');
          }
        }
        n.box(x - 19, y - 7, 38, 43, '#45414b'); n.box(x - 15, y + 3, 29, 5, '#886759');
      }
      for (const [x, d] of [[102, -1], [857, 1]]) {
        p.rod(x, 358, x + d * 78, 530, 34, '#3d3842');
        n.box(x - 22, 338, 44, 195, '#423b45'); n.box(x - 28, 336, 56, 17, '#554350');
      }
      n.box(0, 535, width, 22, '#343440'); n.box(0, 535, width, 4, '#936955');
      n.box(0, 0, width, 820, '#9871842e');
    }
    return { draw, overcast: true, scroll: [43, 336] };
  }

  // 手提信号灯挂在车厢边缘。汽笛预告后同一列车的红玻璃依次亮灭，过门才熄灯。
  function lantern(a, x, y, lit) {
    a.box(x - 13, y - 22, 26, 46, steel[0]); a.plate(x - 17, y - 27, 34, 10, brass);
    a.oval(x, y, 15, 15, brass[1]); a.oval(x, y, 12, 12, lit ? '#e63016' : '#622229');
    if (lit) {
      for (let j = 1; j <= 3; j++) a.oval(x, y, j * 19, j * 17, '#ff4a2021');
      a.oval(x - 2, y - 3, 7, 6, '#ffdea2');
    }
  }
  // 车底转向架和连杆。两节机车的曲柄要跟车轮同相，不以摄像机的速度或当前帧率作基准。
  function bogie(a, x, y, t) {
    const angle = t * 923 / 45;
    a.plate(x - 106, y - 66, 212, 26, green);
    for (const u of [x - 55, x + 55]) {
      a.wheel(u, y, 47, angle, wine); a.oval(u, y, 15, 15, steel[2]);
    }
    const cx = x + 26 * cos(angle), cy = y + 26 * sin(angle);
    a.beam(cx - 60, cy, cx + 60, cy, 11, steel);
    for (const u of [cx - 55, cx + 55]) a.bolt(u, cy);
  }
  // 七段车身由钩位分开，低斗的煤面、端斜板和上方车轮共同读取连续的实际轮廓。
  function rollingStock(a, ter, cam, t, front) {
    const { box, rod, beam, oval, plate, bolt } = a, m = ter.works.motion, { deck: y, joints } = m;
    const l = Math.floor(cam.x - 85), r = Math.ceil(cam.x + cam.w + 85), bottom = cam.y + cam.h;
    const flash = m.warn && t % 0.54 < 0.33;
    if (!front) {
      if (m.beam) {
        // 远侧桁架在车外，车厢从立柱前掠过，只有伸到轨心的横梁进入射界。
        const p = m.beam, x = (p.x0 + p.x1) / 2;
        beam(x, cam.y - 60, x, bottom + 60, 39, green);
        for (let v = y + 224; v > cam.y - 127; v -= 114) plate(x - 26, v, 52, 13, steel);
        box(x - 24, p.y1, 48, y - p.y1, '#40354288');
        for (const d of [-1, 1]) beam(x, p.y0 - 105, x + d * 35, p.y0, 12, steel);
      }
      if (bottom > y + 257) {
        box(l, y + 270, r - l, 470, '#23202a');
        for (let x = l - 112 - (l + t * 923) % 112; x < r; x += 112)
          box(x, y + 270, 77, 34, '#644438');
        box(l, y + 263, r - l, 13, steel[2]); box(l, y + 263, r - l, 3, steel[4]);
      }
      for (let i = 0; i <= joints.length; i++) {
        const x0 = i ? joints[i - 1].x + 28 : ter.x0 - 420, x1 = i === joints.length ? ter.x0 + ter.len + 420 : joints[i].x - 28;
        if (x1 < l || x0 > r) continue;
        const coal = i === 2 || i === 4, boiler = i === 3, palette = coal ? wine : boiler ? steel : green;
        const w = x1 - x0;
        if (bottom > y + 155) {
          if (w < 424) bogie(a, (x0 + x1) / 2, y + 217, t);
          else for (const x of [x0 + 109, x1 - 109]) bogie(a, x, y + 217, t);
        }
        plate(x0, y + 87, w, 83, palette); plate(x0 - 8, y + 148, w + 16, 23, steel);
        for (let x = x0 + 9; x < x1 - 36; x += 59) {
          box(x, y + 100, 33, 37, palette[1]); box(x + 3, y + 103, 27, 28, palette[2]);
          if (!coal) for (let j = 0; j < 3; j++) box(x + 8, y + 108 + j * 7, 17, 3, brass[j === 0 ? 3 : 2]);
        }
        if (boiler) {
          for (let j = 0; j < 121; j++) box(x0, y + j, w, 1, green[1 + round(2 * sin(j * PI / 121))]);
          for (let x = x0 + 11; x < x1; x += 85) beam(x, y + 6, x, y + 119, 16, steel);
          for (const v of [58, 81]) beam(x0, y + v, x1, y + v, 13, brass);
          for (const z of ter.works.climate.zones) {
            const u = z.x;
            plate(z.x0, y, z.x1 - z.x0, 40, rust);
            for (let j = -2; j <= 2; j++) {
              box(u + j * 12 - 4, y + 3, 8, 28, '#43191a');
              box(u + j * 12 - 3, y + 1, 6, 24, '#fa6427'); box(u + j * 12 - 3, y, 6, 8, '#ffe093');
            }
            plume(a, u, y, t + u, 62, 17, -64, '#fff2c4');
          }
        } else if (coal) {
          for (let x = x0; x < x1; x++) {
            const h = ter.at(x), k = sin(x * 0.31) + cos(x * 0.153) + sin(x * 2.77);
            box(x, h, 1, y + 96 - h, '#161924');
            box(x, h, 1, 10 + 3 * k, '#343646'); box(x, h, 1, 3 + k, '#93817b');
            if (x % 13 === 0) oval(x, h + 18 + k * 3, 8 + k, 5, '#242739');
          }
          for (let x = x0 + 26; x < x1; x += 83) beam(x, y + 93, x + 9, y + 143, 11, steel);
          for (const [x, d] of [[x0, 1], [x1, -1]]) {
            for (let j = 0; j < 95; j++) box(x + d * j, y + 19 + 0.73 * j, 1, 75 - 0.73 * j, wine[1]);
            beam(x, y + 16, x + d * 99, y + 90, 14, wine);
            for (let j = 0; j < 5; j++) bolt(x + d * (j * 20 + 9), y + 23 + j * 15, steel);
          }
        } else {
          plate(x0, y + 4, w, 94, palette);
          for (let x = x0 + 17; x < x1 - 44; x += 71) {
            plate(x, y + 29, 52, 49, steel); oval(x + 26, y + 53, 15, 15, brass[3]);
            oval(x + 26, y + 53, 11, 11, green[0]); box(x + 18, y + 50, 16, 4, '#ffb54e');
          }
        }
        if (!coal) { box(x0, y, w, 4, '#f5d393'); box(x0, y + 6, w, 8, brass[2]); }
        for (const x of [x0, x1]) plate(x - 6, y + 3, 13, 154, steel);
      }
      for (const c of joints) {
        if (c.x < l || c.x > r) continue;
        const x = c.x, h = c.point.y;
        beam(x - 39, y + 115, x + 39, y + 115, 22, steel);
        for (const d of [-1, 1]) {
          beam(x + d * 34, y + 7, x, h + 7, 15, brass);
          for (let j = 0; j < 5; j++) {
            const u = x + d * j * 8, v = h + 75 - j * j * 2 + (y - h) * j / 4;
            oval(u, v, 7, 5, steel[4]); oval(u, v, 4, 3, steel[0]);
          }
        }
        bolt(x, h + 7);
        rod(x + 48, y - 86, x + 48, ter.at(x + 48) + 5, 7, green[0]); lantern(a, x + 48, y - 88, flash);
      }
      if (m.beam) {
        const p = m.beam, x = (p.x0 + p.x1) / 2;
        // 梁底精确落在限高线。
        plate(p.x0, p.y0, 86, 117, wine);
        for (const d of [-1, 1]) beam(x + d * 32, p.y0 + 10, x - d * 32, p.y1 - 13, 12, steel);
        plate(p.x0, p.y1 - 17, 86, 17, brass); lantern(a, x, p.y0 - 23, true);
      }
    }
    // 前方烟囱随车，尾迹沿列车向左消散。火星不从车炮或端板凭空冒出。
    const stack = ter.x0 + ter.len - 147;
    if (!front && stack < r) {
      for (const d of [-1, 1]) {
        beam(stack + d * 74, y - 4, stack + d * 74, y - 82, 12, brass);
        beam(stack + d * 74, y - 82, stack + d * 36, y - 117, 12, brass);
        plate(stack + d * 74 - 13, y - 68, 26, 16, wine);
      }
      plate(stack - 43, y - 228, 86, 230, green);
      for (let i = -2; i <= 2; i++) box(stack + i * 14, y - 211, 7, 180, green[i + 2]);
      for (const j of [0, 1, 2]) plate(stack - 58, y - 225 + j * 94, 116, 24, brass);
      plate(stack - 74, y - 261, 148, 50, steel);
    }
    if (!front) for (let i = 0; i < 74; i++) {
      const u = (i / 74 + t * 0.29) % 1, x = stack - 3380 * u;
      if (x < l - 202 || x > r + 202) continue;
      const v = y - 265 - 144 * Math.sqrt(u) + 23 * cos(27 * i) + 34 * u * sin(i + t);
      const h = 131 + 216 * u + 24 * sin(i * 7);
      a.g.globalAlpha = 0.87 * (1 - u);
      a.g.drawImage(soot(i % 7), round(x - h * 0.88), round(v - h / 2), round(h * 1.76), round(h));
    }
    a.g.globalAlpha = 1;
    for (let i = front ? 1 : 0; i < 134; i += 2) {
      const u = (i / 134 + t * 0.34) % 1, x = stack - 3210 * u;
      if (x < l || x > r) continue;
      box(x, y - 255 + 48 * cos(i * 4.65) + 142 * u, 4 + i % 8, 2, '#ffab54b0');
    }
  }
  // 远离拱环的剖面沉入暗处。拱壁与铜框按世界坐标烘焙，转动镜头不能让破口滑出舷窗。
  const linings = new WeakMap();
  const iron = ['#0b141e', '#13232f', '#1d3441', '#32505a', '#527278', '#80a49c'];
  function channel(s) {
    function draw() {
      s.back.box(0, 0, s.width, 920, iron[0]); s.skyBand.box(0, 0, 1, 920, iron[0]);
    }
    return { draw, overcast: true };
  }
  function lining(ter) {
    const c = document.createElement('canvas'), x0 = ter.x0 - 480;
    c.width = ter.len + 960; c.height = 1090;
    const g = c.getContext('2d'), a = pen(g), { box, plate, rod, beam, bolt, oval } = a;
    g.translate(-x0, 120);
    const roof = x => -ter.vault.at(x);
    box(x0, -120, c.width, c.height, iron[0]);
    // 外套筒的纵向加强筋和泄压管。铜框之间显出拱环向内收窄的侧面。
    for (let x = x0; x < x0 + c.width; x += 116) {
      const u = x + 116, y = roof(x), v = roof(u);
      for (let i = 0; i < 6; i++) {
        const h = y - i * 62, k = v - i * 62;
        beam(x, h - 29, u, k - 29, 61, iron);
        if (i > 1) box(x, Math.min(h, k) - 58, 116, 62, '#0914218c');
        bolt(x + 6, h - 12, iron); bolt(x + 6, h - 48, iron);
      }
      beam(x, y - 392, x, y, 15, iron);
      for (const k of [105, 142, 167]) {
        const w = k === 105 ? 43 : 19;
        beam(x, y - k, u, v - k, w, k === 142 ? brass : steel);
        plate(x - 7, y - k - w / 2 - 4, 14, w + 8, iron);
      }
    }
    const shadow = g.createLinearGradient(0, -40, 0, 250);
    shadow.addColorStop(0, '#050d18ed'); shadow.addColorStop(1, '#050d1800');
    box(x0, -120, c.width, 370, shadow);
    for (let x = x0; x < x0 + c.width; x++) {
      const y = roof(x), f = ter.at(x), d = (x - x0) % 48;
      box(x, y, 1, f - y, d === 0 ? '#1e3c48' : '#284858');
      box(x, y, 1, 31, '#10203091');
      box(x, f - 47, 1, 49, '#142734');
      for (const [h, n, p] of [[y - 37, 37, iron], [y - 50, 11, brass], [f, 27, steel], [f + 27, 76, iron],
        [f + 53, 13, brass], [f + 104, 12, steel]]) {
        box(x, h, 1, n, p[0]); box(x, h + 2, 1, n - 6, p[d < 2 ? 1 : 2]);
        box(x, h + 2, 1, 2, p[4]);
      }
      box(x, f, 1, 2, d < 2 ? brass[2] : '#e9bc72');
      if (!(d % 24)) for (const q of [y - 22, f + 13, f + 89]) bolt(x, q, steel);
    }
    const windows = ter.works.flood.sites.filter(p => !p.piece);
    for (const [windowIndex, p] of windows.entries()) {
      const { x, y } = p;
      for (const d of [-1, 1]) {
        const u = x + d * 113, f = ter.at(u), h = roof(u);
        beam(u, h - 72, u, f + 103, 21, iron);
        for (const [b, dir] of [[h, 1], [f, -1]]) {
          for (let j = 0; j < 7; j++) {
            const at = j * PI / 14, to = (j + 1) * PI / 14;
            const v = x + d * (36 + 77 * sin(at)), w = x + d * (36 + 77 * sin(to));
            const l = b + dir * (1 - cos(at)) * 81, r = b + dir * (1 - cos(to)) * 81;
            beam(v, l, w, r, 14, iron);
            if (j % 2) bolt(v, l, steel);
          }
          plate(u - 16, b - 12, 32, 24, iron);
        }
      }
      // 舷窗外圈用压板和交错螺母把玻璃锁在钢衬里。内壁上沿比下沿更暗。
      for (const [r, color] of [[109, iron[0]], [106, iron[4]], [103, iron[1]], [99, brass[4]],
        [96, brass[1]], [93, brass[3]], [86, brass[5]], [84, brass[0]], [81, iron[1]]]) oval(x, y, r, r, color);
      for (let i = 0; i < 32; i++) bolt(x + 91 * cos(PI * i / 16), y + 91 * sin(PI * i / 16), brass);
      g.save(); g.beginPath(); g.arc(x, y, 79, 0, 2 * PI); g.clip();
      const sea = g.createLinearGradient(0, y - 80, 0, y + 80);
      sea.addColorStop(0, '#89dcd8'); sea.addColorStop(0.39, '#308ba3'); sea.addColorStop(1, '#0b314b');
      box(x - 81, y - 81, 162, 162, sea);
      for (let i = -4; i < 6; i++) {
        const b = x + i * 23 + 13 * sin(x * 0.05 + i);
        rod(b, y - 84, b - 64, y + 69, 3 + round(8 * (1 + sin(x + i))), '#c7f6dc12');
      }
      // 倾斜的断桅和船腹只占窗底，鲸群经过时仍能分出两层距离。
      if (windowIndex === 1 || windowIndex === 5) {
        const ink = '#153954';
        rod(x - 29, y + 68, x - 43, y + 12, 3, ink);
        rod(x - 57, y + 33, x - 20, y + 27, 3, ink);
        rod(x - 43, y + 13, x + 12, y + 54, 1, ink);
        rod(x - 79, y + 72, x + 27, y + 51, 17, ink);
        for (let i = -3; i < 4; i++) box(x + i * 8, y + 53 - i * 1.6, 3, 2, '#35617b');
      } else for (let i = 0; i < 23; i++) {
        const b = x - 72 + i * 7, h = 12 * sin(i * 0.37 + x) + 7 * sin(x + i);
        box(b, y + 58 + h, 7, 51, '#112d456e');
        if (i % 4 === 1) rod(b, y + h + 73, b + 6 * cos(i), y + h + 33, 2, '#104054b2');
      }
      g.restore();
    }
    const image = { c, x0 };
    linings.set(ter, image);
    return image;
  }

  // 腹部与胸鳍先于尾柄入窗，尾鳍随推进摆动。整条鲸在各个窗后连续游过。
  function seascape(a, p, time) {
    const { g, box, oval, rod } = a, { x, y } = p;
    g.save(); g.beginPath(); g.arc(x, y, 79, 0, PI * 2); g.clip();
    const k = (x + 3250 - time * 53 % 1540) % 1540 - 770, u = x - k, v = y - 15 + sin(u / 169 + time) * 11;
    if (Math.abs(k) < 242) {
      const ink = '#102d43ce', sway = 12 * sin(time * 2.45);
      for (let i = -106; i <= 79; i++) {
        const r = (i + 106) / 185, h = 27 * Math.pow(r, 0.78) * Math.pow(1 - r, 0.33) * 1.95;
        const bend = v + sway * (1 - r) ** 3;
        box(u + i, bend - h, 1, 2 * h + 3, ink);
        if (i < -80) box(u + i, bend - (i + 80) * 0.67, 1, 7, ink);
        if (i > -46 && i < -25) box(u + i, bend - h - (i + 46) * 0.39, 1, 10, ink);
      }
      rod(u + 24, v + 12, u - 11, v + 40 + sway * 0.25, 9, ink);
      rod(u - 103, v + sway, u - 134, v + sway - 13, 6, ink);
      rod(u - 103, v + sway, u - 126, v + sway + 15, 6, ink);
      box(u + 52, v + 3, 2, 2, '#569398');
    }
    for (let i = 0; i < 24; i++) {
      const h = (i * 47 + time * (16 + i % 9)) % 162;
      const b = x - 62 + (i * 17) % 117 + 5 * sin(i + h / 17), c = y + 81 - h;
      oval(b, c, i % 4, i % 4, '#9aeded35'); box(b - 1, c - 1, 1, 1, '#d5ffffcc');
    }
    if (p.broken != null) for (let i = 0; i < 13; i++) {
      const v = i * 2.4, b = x + 34 * cos(v), c = y + 38 * sin(v);
      rod(x, y, b, c, 2, '#d7f7ff'); rod(b, c, x + 81 * cos(v + 0.23), y + 81 * sin(v + 0.23), 1, '#bef2ff');
    }
    g.restore();
  }

  function tunnel(a, ter, cam, t, front) {
    const { g, box, plate, rod, oval } = a, { flood, gates } = ter.works;
    if (!front) {
      const image = linings.get(ter) || lining(ter);
      g.drawImage(image.c, image.x0, -120);
      for (const p of flood.sites) {
        const { x, y } = p;
        if (x < cam.x - 120 || x > cam.x + cam.w + 120) continue;
        if (!p.piece) seascape(a, p, t);
        else {
          plate(x - 31, y - 61, 62, 25, steel); plate(x - 16, y - 40, 32, 34, brass);
          if (p.broken == null) {
            plate(x - 19, y - 11, 38, 23, rust); plate(x - 8, y - 15, 16, 29, brass);
          }
        }
        if (p.broken != null) {
          oval(x, y, 13, 10, iron[0]);
          if (t - p.broken > 1.75) for (let i = 0; i < 38; i++) {
            const k = (i / 38 + t * 1.45) % 1, v = Math.sqrt(k), h = ter.at(x + 51 * p.dir) - y;
            const b = x + (51 * v + sin(i * 13) * (5 + 12 * k)) * p.dir;
            rod(b, y + h * k, b + p.dir, y + h * Math.min(1, k + 0.08), 2, '#7cdaefac');
          }
        }
      }
      for (const door of gates) {
        const { x, floor, warn, down, shutter } = door, top = floor - door.travel;
        for (const d of [-1, 1]) {
          plate(x + 38 * d - 10, top - 37, 20, door.travel + 57, iron);
          a.wheel(x + d * 43, top - 64, 26, d * down * 6, brass, 14);
        }
        if (down > 0) {
          const { x0, x1, y0, y1 } = shutter;
          plate(x0, y0, x1 - x0, y1 - y0, steel);
          for (let v = y1 - 13; v > y0 + 4; v -= 19) plate(x0, v, x1 - x0, 11, iron);
        }
        plate(x - 67, top - 46, 134, 25, iron);
        lantern(a, x, top - 63, warn && t % 0.34 < 0.19);
        const clapper = warn ? 7 * sin(t * 23) : 0;
        oval(x, top - 113, 15, 18, brass[3]); plate(x - 20, top - 108, 40, 9, brass);
        oval(x + clapper, top - 97, 5, 5, brass[4]);
      }
    }
    // 主水束在车后，近侧只留高速水丝与冲击飞沫，避免把被冲走的上装画没。
    for (const jet of flood.jets) {
      const { x, y, dx, dy, power } = jet;
      g.globalAlpha = power;
      if (!front) for (let i = 0; i < 22; i++) {
        const k = i / 22, v = (i + 1) / 22, h = 8 + round(15 * k + 4 * sin(i - t * 39));
        rod(x + dx * k, y + dy * k, x + dx * v, y + dy * v, h, '#61b7de84');
      }
      for (let i = 0; i < 52; i++) {
        const k = (i / 52 + t * 2.4) % 1, h = cos(i * 11.741) * (9 + k * 16);
        const end = Math.min(1, k + 0.062);
        rod(x + dx * k, y + dy * k + h, x + dx * end, y + dy * end + h + 4 * sin(i), 2, front ? '#e1ffff94' : '#adf2ffcb');
        const r = (i / 52 + t * 3) % 1;
        box(x + dx + 58 * r * sin(i * 7), y + dy - 145 * r * (1 - r) + 21 * r * cos(i), 3, 4, '#d2fcffce');
      }
      g.globalAlpha = 1;
    }
  }
  const scenes = { express, channel }, decks = { express: rollingStock, channel: tunnel };
  return { make: (id, s) => scenes[id]?.(s), decks };
})();
