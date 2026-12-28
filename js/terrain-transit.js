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
  const scenes = { express }, decks = { express: rollingStock };
  return { make: (id, s) => scenes[id]?.(s), decks };
})();
