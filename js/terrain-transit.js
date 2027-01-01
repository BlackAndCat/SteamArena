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
      // 远桥从车背掠过时仍在晚霞里，前方限高梁保留更深的钢色。
      n.box(0, 0, width, 820, '#b58b8859');
    }
    return { draw, overcast: true, scroll: [43, 336] };
  }

  // 手提信号灯挂在车厢边缘。汽笛预告后同一列车的红玻璃依次亮灭，过门才熄灯。
  const lights = [];
  function lantern(a, x, y, lit) {
    const i = lit ? 1 : 0;
    if (!lights[i]) {
      const c = lights[i] = document.createElement('canvas');
      c.width = 115; c.height = 103;
      lampGlass(pen(c.getContext('2d')), 57, 51, lit);
    }
    a.g.drawImage(lights[i], round(x) - 57, round(y) - 51);
  }
  function lampGlass(a, x, y, lit) {
    a.box(x - 13, y - 22, 26, 46, steel[0]); a.plate(x - 17, y - 27, 34, 10, brass);
    a.oval(x, y, 15, 15, brass[1]); a.oval(x, y, 12, 12, lit ? '#e63016' : '#622229');
    if (lit) {
      for (let j = 1; j <= 3; j++) a.oval(x, y, j * 19, j * 17, '#ff4a2021');
      a.oval(x - 2, y - 3, 7, 6, '#ffdea2');
    }
  }
  // 八辐车轮每转 45 度重复一次。只烘这一段的 64 帧，轮缘误差小于三分之一像素。
  const wheels = [];
  function wheelFrame(angle) {
    const i = round(angle * 256 / PI) & 63;
    if (!wheels[i]) {
      const c = wheels[i] = document.createElement('canvas');
      c.width = c.height = 95;
      const p = pen(c.getContext('2d'));
      p.wheel(47, 47, 47, i * PI / 256, wine);
      p.oval(47, 47, 15, 15, steel[2]);
    }
    return wheels[i];
  }

  // 车底转向架和连杆。两节机车的曲柄要跟车轮同相，不以摄像机的速度或当前帧率作基准。
  function bogie(a, x, y, t) {
    const angle = t * 923 / 45;
    a.plate(x - 106, y - 66, 212, 26, green);
    const wheel = wheelFrame(angle);
    for (const u of [x - 55, x + 55]) a.g.drawImage(wheel, round(u) - 47, round(y) - 47);
    const cx = x + 26 * cos(angle), cy = y + 26 * sin(angle);
    a.beam(cx - 60, cy, cx + 60, cy, 11, steel);
    for (const u of [cx - 55, cx + 55]) a.bolt(u, cy);
  }
  // 煤斗的两端枕在活动车钩旁。端板内各留六列随支点颠簸，斗心的块煤与耐磨斜板只烘一次。
  function bunkerEnds(a, ter, x0, x1) {
    for (let i = 0; i < 6; i++) for (const x of [x0 + i, x1 - 1 - i]) {
      const h = ter.at(x);
      a.box(x, h, 1, 18, wine[1]); a.box(x, h, 1, 3, '#ab7758');
    }
  }
  function coalFace({ box }, ter, x0, x1, y) {
    const left = x0 + 6, right = x1 - 6, top = round(y);
    // 先铺深色衬底。斜板上的旧铜色卷边只到松煤边界，落脚面不额外垫高。
    for (let x = left; x < right; x++) {
      const h = round(ter.at(x)), coal = ter.materialAt(x) === 'coal';
      box(x, h, 1, top + 96 - h, '#171822');
      if (!coal) {
        box(x, h, 1, 11, '#382b31'); box(x, h, 1, 6, '#734438'); box(x, h, 1, 2, '#d89c67');
      }
    }
    // 各层断口错开，保留暗缝。块煤顶点按各列胎面下移两像素，避免碎块突出走面。
    let seed = left | 0;
    const pick = n => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 15) % n;
    const dark = ['#23232f', '#292c3d', '#3b3c50', '#2b3042'];
    for (const row of [19, 9, 1]) {
      for (let x = left; x < right;) {
        const w = 6 + pick(16), h = 5 + pick(8), turn = 1 + pick(w - 2), tilt = pick(5);
        const cap = round(ter.at(x + w / 2)) + row + pick(6), shade = dark[pick(dark.length)];
        const glint = row === 1 && pick(3) === 0 ? '#99909d' : '#60677a';
        if (ter.materialAt(x + w / 2) !== 'coal') { x += w; continue; }
        for (let j = 0; j < w && x + j < right; j++) {
          const bevel = j < turn ? (turn - j) * (0.12 + tilt * 0.12) : (j - turn) * (0.65 - tilt * 0.11);
          const v = Math.max(cap + round(bevel), round(ter.at(x + j)) + 2);
          const depth = cap + h + Math.min(j, w - j, 3) - v;
          if (depth < 2) continue;
          box(x + j, v, 1, depth, shade);
          if (j <= turn && row < 19 && j + 6 >= turn) box(x + j, v, 1, 1, glint);
        }
        x += w + pick(3);
      }
    }
    // 被轮足碾过的细煤亮边沿整段坡连续，深处只见错落断口。
    for (let x = left; x < right; x++) if (ter.materialAt(x) === 'coal') {
      const h = round(ter.at(x));
      box(x, h, 1, 2, '#888493'); box(x, h + 2, 1, 1 + pick(2), '#47485b');
    }
  }

  // 车钩、煤斗端沿、排汽与轮组仍在当帧绘制。每场只保存七块固定车厢，场地释放时一起回收。
  const carriages = new WeakMap();
  function carriage(ter, i, x0, x1, y, coal, boiler) {
    if (!carriages.has(ter)) carriages.set(ter, []);
    const frames = carriages.get(ter);
    if (frames[i]) return frames[i];
    const c = frames[i] = document.createElement('canvas');
    const w = x1 - x0, palette = coal ? wine : boiler ? steel : green;
    c.width = Math.ceil(w) + 20; c.height = 172;
    const p = pen(c.getContext('2d')), { box, beam, oval, plate, bolt } = p;
    p.g.translate(10 - round(x0), -round(y));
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
      }
    } else if (coal) {
      coalFace(p, ter, x0, x1, y);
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
    return c;
  }

  // 链环只烘形状，中心仍按车钩的连续高度逐环定位。
  let link;
  function chainLink() {
    if (!link) {
      link = document.createElement('canvas');
      link.width = 15; link.height = 11;
      const p = pen(link.getContext('2d'));
      p.oval(7, 5, 7, 5, steel[4]); p.oval(7, 5, 4, 3, steel[0]);
    }
    return link;
  }

  // 七段车身由钩位分开，低斗的煤面、端斜板和上方车轮共同读取连续的实际轮廓。
  function rollingStock(a, ter, cam, t, front) {
    const { box, rod, beam, plate, bolt } = a, m = ter.works.motion, { deck: y, joints } = m;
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
        const x0 = i ? joints[i - 1].x + 28 : ter.bounds.left - 240, x1 = i === joints.length ? ter.bounds.right + 240 : joints[i].x - 28;
        if (x1 < l || x0 > r) continue;
        const coal = i === 2 || i === 4, boiler = i === 3;
        const w = x1 - x0;
        if (bottom > y + 155) {
          if (w < 424) bogie(a, (x0 + x1) / 2, y + 217, t);
          else for (const x of [x0 + 109, x1 - 109]) bogie(a, x, y + 217, t);
        }
        if (coal) bunkerEnds(a, ter, x0, x1);
        a.g.drawImage(carriage(ter, i, x0, x1, y, coal, boiler), round(x0) - 10, round(y));
        if (boiler) for (const { x } of ter.works.climate.zones) plume(a, x, y, t + x, 62, 17, -64, '#fff2c4');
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
            a.g.drawImage(chainLink(), round(u) - 7, round(v) - 5);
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
  // 海水只铺一次。承压舷窗在管壁上真正开孔，镜头运动时，窗外和管外共用同一片水和同一条鲸。
  const linings = new WeakMap();
  const iron = ['#09131e', '#12202c', '#1d3340', '#314d58', '#557780', '#8fafa9'];
  const bronze = ['#171b23', '#413032', '#694734', '#956242', '#d09c5e', '#ffdb92'];
  function channel(s) {
    const { back: b, near: n, width, rnd, mix } = s;
    function draw() {
      // 水面波纹把日光分成疏密不同的光束。刻意留出整片没有高亮的深水供车辆背衬。
      n.g.clearRect(0, 0, width, n.c.height);
      for (let y = 0; y < b.c.height; y += 2) {
        const color = y < 300 ? mix('#428e94', '#155071', y / 300) : mix('#155071', '#0c2a46', (y - 300) / 270);
        b.box(0, y, width, 2, color); s.skyBand.box(0, y, 1, 2, color);
      }
      for (let i = 0; i < 45; i++) {
        const x = rnd(width), w = 5 + rnd(95), h = 220 + rnd(305);
        const columns = [x];
        if (x < h * 0.58) columns.push(x + width);
        if (x + w > width) columns.push(x - width);
        for (const u of columns) {
          const light = b.g.createLinearGradient(0, 0, 0, h);
          light.addColorStop(0, i % 3 ? '#9eeddf17' : '#a8f4dc29'); light.addColorStop(1, '#96ebdf00');
          b.taper(u, u + w, 0, u - h * 0.58, u + w - h * 0.41, h, light);
        }
      }
      for (let i = 0; i < 580; i++) {
        const x = rnd(width), y = rnd(138), w = 5 + rnd(78);
        b.box(x, y, w, 1 + rnd(3), y < 42 ? '#bcfbe21a' : '#b2f3d90d');
      }
      const bottom = n.g.createLinearGradient(0, 447, 0, 501);
      bottom.addColorStop(0, '#0c2a4600'); bottom.addColorStop(1, '#0c2a46');
      n.box(0, 447, width, 380, bottom);
      // 海沟两岸的岩壁远低于车道。两端用相同的相位收束，转过场地接缝也没有直立断面。
      for (const layer of [0, 1]) {
        const step = layer ? 4 : 8;
        for (let x = 0; x < width; x += step) {
          const k = x * PI * 2 / width, base = 500 + layer * 112;
          const y = base + (65 + 24 * layer) * sin(3 * k + layer) + 22 * sin(9 * k) + 8 * sin(42 * k) + rnd(9);
          n.box(x, y, step, 840 - y, layer ? '#081e31' : '#10364d');
          n.box(x, y, step, 3 + rnd(14), layer ? '#102c40' : '#17415a');
          if (rnd(5)) continue;
          const h = 15 + rnd(64);
          for (let j = 0; j < h; j += 3) {
            const t = x + sin(j / 15 + x) * 6 - j * 0.17;
            n.box(t, y - j, 3, 5, '#0c2d3e');
            if (j % 12 === 3) n.oval(t + (j % 24 < 12 ? -4 : 4), y - j - 2, 4, 6, '#103344');
          }
        }
      }
      // 倾覆的轮船压进海床，断桅和斜拉索的尺度比一辆车大得多。
      const { rod, box } = pen(n.g), ink = '#0e3047';
      for (const [x, y] of [[436, 456], [1430, 493]]) {
        rod(x - 156, y - 23, x + 119, y + 41, 36, ink);
        rod(x - 76, y - 37, x + 62, y - 5, 24, ink);
        for (let j = 0; j < 15; j++) box(x - 128 + j * 15, y - 25 + j * 3.5, 5, 4, '#1c475a');
        rod(x + 24, y - 14, x + 37, y - 69, 22, ink);
        rod(x - 98, y - 29, x - 67, y - 153, 5, ink);
        rod(x - 111, y - 111, x - 38, y - 94, 4, ink);
        rod(x - 67, y - 149, x - 163, y - 43, 2, ink);
        rod(x - 67, y - 149, x + 6, y - 32, 1, ink);
      }
      for (let i = 0; i < 1200; i++) n.box(rnd(width), rnd(560), 1 + rnd(2), 1, '#b8f4dc36');
    }
    function animate(ctx, t) {
      // 鲸在视差带上只运动一次。相邻画幅由外层补齐，跨缝时仅绘制落在当前画幅中的部分。
      const x = (763 + t * 33) % width, y = 417 + 30 * sin(t * 0.28);
      ctx.save(); ctx.beginPath(); ctx.rect(0, -70, width, 890); ctx.clip();
      for (const u of [x - width, x, x + width]) if (u > -165 && u < width + 245) whale(ctx, round(u), round(y), t);
      // 上层远鲸衬出管径。它们的投影慢于窗后主鲸，避免两层同相滑动。
      const far = (915 + t * 21) % width;
      ctx.globalAlpha = 0.73;
      for (const u of [far - width, far, far + width]) if (u > -174 && u < width + 280) {
        ctx.save(); ctx.translate(round(u), round(209 + 16 * sin(t * 0.41))); ctx.scale(1.13, 1.13);
        whale(ctx, 0, 0, t * 0.71); ctx.restore();
      }
      ctx.globalAlpha = 1;
      // 两群鱼从鲸身下方逆向掠过。只落在水层，近处的窗框和钢梁会真实遮住鱼群。
      for (let i = 0; i < 39; i++) {
        const j = i % 18, u = round(((i < 18 ? 318 : 1385) + j * 12 - 48 * t + 46 * sin(i * 19)) % width);
        const v = round((i < 18 ? 195 : 240) + 13 * sin(t * 1.7 + i) + 24 * sin(i * 4.1));
        const x = u < 0 ? u + width : u, w = 5 + i % 7;
        ctx.fillStyle = '#082f46a8'; ctx.fillRect(x, v, w, 3); ctx.fillRect(x + w, v - 1, 2, 5);
        ctx.fillStyle = '#a2e6d47a'; ctx.fillRect(x + 1, v, w - 2, 1);
      }
      for (let i = 0; i < 62; i++) {
        const v = (i * 91 + t * (17 + i % 11)) % 652;
        const u = round((i * 257 % width) + 4 * sin(i + v / 17));
        ctx.fillStyle = '#b3ece567'; ctx.fillRect(u, round(580 - v), 1 + i % 3, 2);
      }
      ctx.restore();
    }
    return { draw, animate, overcast: true };
  }

  // 胸鳍从下颌后方伸出，尾柄先弯、尾鳍随后拍水。整条鲸保持远景的冷色和低反差。
  function whale(g, x, y, t) {
    const ink = '#0c314b', sway = 21 * sin(t * 1.8);
    g.save(); g.translate(x, y);
    g.fillStyle = ink; g.beginPath();
    g.moveTo(-166, sway - 6);
    g.bezierCurveTo(-130, sway, -108, -17, -86, -24);
    g.lineTo(-103, -42); g.quadraticCurveTo(-83, -43, -60, -29);
    g.bezierCurveTo(4, -51, 71, -49, 120, -39);
    g.quadraticCurveTo(148, -33, 141, 3);
    g.bezierCurveTo(136, 40, 58, 52, 8, 40);
    g.quadraticCurveTo(-74, 20, -166, sway + 6);
    g.quadraticCurveTo(-208, sway + 34, -233, sway + 19);
    g.quadraticCurveTo(-209, sway + 13, -194, sway - 3);
    g.quadraticCurveTo(-207, sway - 27, -229, sway - 35);
    g.quadraticCurveTo(-196, sway - 39, -166, sway - 6); g.fill();
    g.fillStyle = '#17445c'; g.beginPath(); g.moveTo(140, 5);
    g.quadraticCurveTo(96, 31, 6, 25); g.quadraticCurveTo(85, 60, 128, 21); g.fill();
    g.fillStyle = '#09283f'; g.beginPath(); g.moveTo(27, 16);
    g.quadraticCurveTo(0, 32, -61, 69 + sway / 3);
    g.quadraticCurveTo(8, 61, 43, 21); g.fill();
    g.fillStyle = '#5b8b96'; g.fillRect(77, 10, 3, 2);
    g.restore();
  }

  // 采光廊的大拱窗通向更远一层海水。玻璃在静态钢壳上挖空，鲸、沉船和光束仍走海水视差。
  // 只有下层带铜法兰的圆窗承受近爆。上层弧券、连廊和护栏全在可命中的阀座后面。
  function gallery(a, x, right, top, sill) {
    const { g, box, beam, plate, bolt } = a, w = right - x, h = sill - top;
    const glass = g.createLinearGradient(0, top, 0, sill);
    glass.addColorStop(0, '#06182bbf'); glass.addColorStop(0.14, '#1d9aa51f');
    glass.addColorStop(0.78, '#1083a016'); glass.addColorStop(1, '#05243bba');
    const radius = Math.min(102, w / 4);
    for (let j = 0; j < h; j++) {
      const v = Math.max(0, radius - j, radius - (h - j) * 2);
      const bevel = round(radius - Math.sqrt(radius * radius - v * v));
      const l = round(x + bevel), r = round(right - bevel), y = top + j;
      box(l - 17, y, r - l + 34, 1, iron[0]);
      box(l - 13, y, r - l + 26, 1, j < h / 2 ? iron[3] : iron[4]);
      box(l - 8, y, r - l + 16, 1, bronze[2]);
      box(l - 5, y, r - l + 10, 1, iron[0]);
      g.clearRect(l, y, r - l, 1);
      box(l, y, r - l, 1, glass);
      // 玻璃反射只在受光侧出现，接近边框时收窄，给水下动物留出完整剪影。
      const u = round(x + 0.44 * w - j * 0.45);
      if (u > l && u + 40 < r) {
        box(u, y, 29, 1, '#e5fff518'); box(u + 34, y, 5, 1, '#f1ffff20');
      }
    }
    for (const sign of [-1, 1]) {
      const u = sign < 0 ? x : right;
      for (let j = 0; j < 9; j++) {
        const phi = j * PI / 16;
        bolt(u - sign * radius + sign * (radius + 12) * cos(phi), top + radius - (radius + 12) * sin(phi), iron);
      }
    }
    // 检修廊边缘有双层护栏与短横枕。铜管和铆接底梁一路连到井口。
    for (let u = x + 18; u < right; u += 36) {
      box(u, sill - 27, 4, 38, iron[0]); box(u, sill - 27, 1, 38, iron[4]);
    }
    beam(x, sill - 26, right, sill - 26, 5, iron);
    box(x, sill - 12, w, 3, iron[1]);
    plate(x - 12, sill + 2, w + 24, 13, iron);
    beam(x - 12, sill + 19, right + 12, sill + 19, 7, bronze);
  }

  // 水平外壳包住高低两道车道。装卸段一直延伸到止挡外，避免车辆倒到尽头时悬在水中。
  function lining(ter, open = false) {
    const { flood, gates } = ter.works, roof = x => -ter.vault.at(x), belly = () => flood.bottom;
    const x0 = ter.bounds.left - 204, x1 = ter.bounds.right + 204;
    const y0 = Math.floor(flood.top - 18), c = document.createElement('canvas');
    c.width = x1 - x0; c.height = Math.ceil(flood.bottom + 24 - y0);
    const g = c.getContext('2d'), a = pen(g), { box, plate, beam, bolt } = a;
    g.translate(-x0, -y0);
    // 气密闸的门架承受两侧水压，下方由压在海床里的沉箱托住。沉箱的明暗低于舱内的检修梁。
    for (const door of gates) {
      const x = door.x, y = belly(x);
      box(x - 49, y - 19, 98, 120, '#0a2033');
      for (const d of [-1, 1]) {
        box(x + 38 * d - 7, y - 4, 14, 101, '#132d40');
        beam(x + 39 * d, y + 78, x + 106 * d, belly(x + 106 * d) - 10, 24, iron);
        for (let j = 0; j < 3; j++) bolt(x + 39 * d, y + j * 43, iron);
      }
      plate(x - 65, y + 10, 130, 21, iron); plate(x - 58, y + 68, 116, 15, iron);
      const haze = g.createLinearGradient(0, y, 0, y + 81);
      haze.addColorStop(0, '#06233bc9'); haze.addColorStop(1, '#081e31');
      box(x - 50, y, 100, 108, haze);
    }
    // 钢壳向水面受光，靠近车道的内衬压暗。内坡下方露出支承肋，外底梁全程保持水平。
    for (let x = x0; x < x1;) {
      // 平段和同一行的台面一次画完，斜段仍逐列取整到真实支撑点。
      const y = round(roof(x)), f = round(ter.at(x)), b = belly(x);
      let end = x + 1;
      while (end < x1 && round(roof(end)) === y && round(ter.at(end)) === f) end++;
      const w = end - x;
      box(x, y - 94, w, b - y + 94, iron[0]);
      box(x, y - 91, w, 2, '#7bada9'); box(x, y - 89, w, 11, '#3d6973');
      box(x, y - 78, w, 18, '#284958'); box(x, y - 60, w, 52, iron[2]);
      box(x, y + 1, w, f - y - 1, '#1a3040'); box(x, y + 24, w, f - y - 46, '#233d4c');
      box(x, f + 3, w, b - f - 18, iron[2]); box(x, b - 38, w, 31, iron[1]);
      for (const [v, h, p] of [[y - 76, 29, iron], [y - 43, 12, bronze], [y - 22, 22, iron],
        [f, 20, steel], [f + 25, 12, bronze], [b - 28, 19, iron]]) {
        box(x, v, w, h, p[0]); box(x, v + 2, w, h - 6, p[2]); box(x, v + 2, w, 2, p[4]);
        box(x, v + 4, w, 2, p[3]);
      }
      x = end;
    }
    for (let x = x0; x < x1; x += 72) {
      const y = roof(x), f = ter.at(x), b = belly(x);
      box(x, y - 88, 2, b - y + 81, '#060f1c56');
      for (const v of [y - 61, y - 12, f + 12, b - 18]) bolt(x + 5, v, iron);
    }
    const windows = flood.sites.filter(p => !p.piece);
    // 三座采光拱跨过中央车道。扩宽中拱露出远鲸，两道门架压在中拱外的实墙上。
    const middle = (x0 + x1) / 2, top = roof(middle);
    for (const [l, r] of [[-920, -445], [-347, 347], [445, 920]])
      gallery(a, middle + l, middle + r, top + 44, top + 306);
    // 退路上的小拱窗、下层承重斜撑与装卸井共用同一顶线。
    for (const d of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const x = middle + d * (1500 + i * 429);
        gallery(a, x - 181, x + 181, top + 44, top + 306);
      }
      for (let x = middle + d * 1250; d * (x - middle) < (x1 - x0) / 2 - 132; x += 218 * d) {
        const y = ter.at(x), u = x + 218 * d;
        beam(x, top + 350, u, y - 15, 22, iron);
        beam(x, y - 15, u, top + 350, 22, iron);
        plate((x + u) / 2 - 21, (top + 335 + y) / 2 - 21, 42, 42, steel);
      }
    }
    // 固定钢梁与车道之间露出的腹板呈交叉受力结构。路面的小折点不再传到外壁。
    for (let x = x0; x < x1; x += 153) {
      const u = x + 76, v = x + 153;
      beam(x, ter.at(x) + 40, u, flood.bottom - 37, 13, iron);
      beam(u, flood.bottom - 37, v, ter.at(v) + 40, 13, iron);
      plate(u - 13, flood.bottom - 48, 26, 13, steel);
    }
    // 厚法兰跨过整根管道。每个接头只有一座共用肋骨，在双闸的位置给齿条让路。
    const joints = [windows[0].x - 141, windows.at(-1).x + 141];
    for (let i = 1; i < windows.length; i++) joints.push((windows[i - 1].x + windows[i].x) / 2);
    for (let u = joints[0] - 218; u > x0; u -= 218) joints.push(u);
    for (let u = joints[1] + 218; u < x1; u += 218) joints.push(u);
    for (const x of joints) {
      const y = roof(x), f = ter.at(x), b = belly(x);
      const span = Math.abs(x - middle);
      const pier = span > 347 && span < 445 || span > 930 && span < 1300;
      // 中间的大拱保留透空，只在窗下接短肋。两侧主墩才贯穿拱顶。
      const head = pier ? y - 87 : y + 332;
      beam(x, head, x, b - 9, 31, iron);
      for (const d of [-1, 1]) {
        // 每根托角贴着顶弧与底板转四分之一圈，承压拱和邻窗铜框之间留出检修缝。
        for (const sign of [-1, 1]) {
          if (sign === 1 && !pier) continue;
          const edge = sign === 1 ? roof : ter.at;
          let u = x, v = edge(x) + sign * 63;
          for (let i = 1; i <= 6; i++) {
            const t = PI * i / 12, h = x + d * 57 * (1 - cos(t)), k = edge(h) + sign * (6 + 57 * (1 - sin(t)));
            beam(u, v, h, k, 12, iron); u = h; v = k;
          }
        }
        box(x + d * 10, head - 10, 3, b - head + 19, iron[d > 0 ? 0 : 3]);
      }
      plate(x - 22, y - 107, 44, 23, iron); plate(x - 21, b - 11, 42, 21, iron);
      plate(x - 20, y - 49, 40, 29, steel); plate(x - 19, f + 21, 38, 23, steel);
      const stem = Math.max(y + 11, head);
      box(x - 8, stem, 16, f - stem - 14, iron[1]);
      for (let v = stem + 7; v < f - 12; v += 31) bolt(x, v, iron);
    }
    if (open) {
      // 宽拱共用原顶板、闸架与可破坏舷窗。撤去中间不透光的装饰墙，用铜箍把承压窗固定在立肋上。
      g.clearRect(x0, top, x1 - x0, c.height);
      for (const { x, y, radius } of windows) {
        const bottom = ter.at(x);
        beam(x, top, x, bottom, 12, iron);
        for (const d of [-1, 1]) {
          plate(x - 14, y + d * (radius + 24) - 6, 28, 12, bronze);
          beam(x, y + radius, x + d * 62, bottom, 10, steel);
        }
      }
      // 隔墙移开后要接回悬挂点。闸架和阀座沿用原高度，立柱下端伸入已有的桁架。
      for (const door of gates) {
        const h = door.floor - door.travel;
        beam(door.x, top, door.x, h - 127, 16, iron);
        plate(door.x - 17, h - 144, 34, 14, bronze);
      }
    } else {
      loadingWell(a, ter, windows[0], -1); loadingWell(a, ter, windows.at(-1), 1);
    }
    for (const p of windows) porthole(a, p);
    // 密封箍吊在下层供水支管末端，破裂后留下空管。两侧检修灯只照亮管身，不模拟闸门警灯。
    for (const p of flood.sites) if (p.piece) {
      const x = p.x, y = top + 332;
      if (open) beam(x, top, x, y, 11, steel);
      beam(x, y, x, p.y - 51, 25, iron);
      for (let v = y; v < p.y - 70; v += 61) plate(x - 17, v, 34, 14, bronze);
      for (const d of [-1, 1]) beam(x + d * 63, y, x + d * 11, y + 58, 11, iron);
    }
    if (!open) for (const dx of [-736, -384, 0, 384, 736]) {
      const x = middle + dx, y = top + 337;
      plate(x - 39, y - 5, 78, 20, iron);
      box(x - 27, y + 1, 54, 7, '#dca961'); box(x - 25, y + 2, 50, 4, '#fff4bb');
      const glow = g.createRadialGradient(x, y + 2, 6, x, y + 2, 73);
      glow.addColorStop(0, '#ffdd8f52'); glow.addColorStop(1, '#ffdd8f00');
      box(x - 78, y + 8, 156, 70, glow);
    }
    // 门楣的导轨和铃架是静止件。闸帘、传动轮、撞铃和警灯在实机帧中读取门的位置。
    for (const door of gates) {
      const { x, floor, travel } = door, top = floor - travel;
      for (const d of [-1, 1]) {
        const u = x + 38 * d;
        plate(u - 10, top - 47, 20, travel + 62, iron);
        box(u - 4, top - 29, 8, travel + 25, iron[0]);
        // 导槽深处的齿面压到暗铁色，缩到手机画幅时给装填环留出反差。外沿和活动闸板保留原亮度。
        for (let v = top - 23; v < floor - 9; v += 12) box(u - 4, v, 8, 4, iron[1]);
        beam(x, top - 127, x + d * 54, top - 58, 14, steel);
        plate(u - 15, floor - 5, 30, 22, steel);
      }
      plate(x - 66, top - 47, 132, 24, iron);
      plate(x - 20, top - 137, 40, 11, steel);
    }
    // 两道闸打开时，轮下铜沿从头到尾连成一线。墙肋和门轨在后，只有可碰撞的钢墩和闸帘盖过它。
    for (let x = x0; x < x1;) {
      const f = round(ter.at(x));
      let end = x + 1;
      while (end < x1 && round(ter.at(end)) === f) end++;
      box(x, f, end - x, 6, '#202b38'); box(x, f, end - x, 2, '#f3ca83');
      box(x, f + 2, end - x, 2, '#8d7558');
      x = end;
    }
    // 尽头的承压隔板、锁轮和紧固箍封住管壁全高，向海侧逐级收口。挡车面和外壳共享同一边线。
    for (const dir of [-1, 1]) {
      const edge = dir < 0 ? ter.bounds.left : ter.bounds.right, floor = ter.at(edge);
      g.save(); g.translate(edge, 0); g.scale(dir, 1);
      const y = flood.top, h = flood.bottom - y;
      box(0, y, 204, h, iron[0]);
      for (const [x, w, inset] of [[0, 31, -8], [31, 82, 7], [113, 27, -5], [140, 36, 23], [176, 28, 49]]) {
        plate(x, y + inset, w, h - 2 * inset, iron);
        box(x + 5, y + inset + 10, 5, h - 2 * inset - 20, iron[3]);
      }
      for (let v = y + 49; v < flood.bottom; v += 86) {
        plate(1, v - 12, 141, 24, iron); plate(12, v - 9, 19, 18, bronze);
        for (const x of [5, 125, 151]) bolt(x, v, steel);
      }
      for (const v of [y + 221, floor - 119]) {
        a.oval(75, v, 57, 57, iron[0]); a.wheel(75, v, 47, PI / 8, bronze, 18);
        a.oval(75, v, 13, 13, brass[1]); bolt(75, v, brass);
      }
      g.restore();
    }
    const image = { c, x0, y0, open };
    linings.set(ter, image);
    return image;
  }

  // 井顶的双卷扬共用一根横轴，边索沿玻璃外侧下到后壁货梯。轿门退入暗部，避免看成可撞的闸。
  function loadingWell(a, ter, p, dir) {
    const { g, box, beam, plate, bolt, rod, wheel } = a, { x } = p;
    const floor = ter.at(x), top = -ter.vault.at(x), lintel = top + 92, arc = floor - 91;
    // 井口上方保留短横梁，延伸段的采光窗由外壳统一开出。
    beam(x + dir * 114, lintel, x + dir * 155, lintel, 16, iron);
    // 从后壁内凹的拱券里露出两扇闭合的铆接门，亮度低于车道上的真钢墩。
    g.save(); g.globalAlpha = 0.7;
    for (const [r, c] of [[85, iron[0]], [81, iron[3]], [78, iron[2]], [67, iron[0]]]) {
      a.oval(x, arc, r, r, c); box(x - r, arc, 2 * r + 1, floor - arc, c);
    }
    for (const d of [-1, 1]) {
      const u = x + d * 117, v = x + d * 33;
      for (let i = 0; i < 5; i++) {
        const k = x + d * (9 + 12 * i), h = arc - Math.sqrt(61 ** 2 - (k - x) ** 2);
        box(k - 5, h, 11, floor - h, iron[1]); box(k - 5, h, 2, floor - h, '#1b3546');
      }
      beam(x + d * 60, arc - 8, x + d * 4, floor - 9, 7, iron);
      beam(x + d * 2, arc, x + d * 62, arc, 6, iron);
      // 滑道足座对准侧梁；牵引索和回程索分别从轮缘引出。
      beam(u, lintel, u, floor, 12, iron);
      rod(u - d * 5, lintel + 24, u - d * 5, floor - 119, 3, iron[0]);
      rod(u + d * 4, lintel + 24, u + d * 4, floor - 119, 2, iron[3]);
      plate(u - 11, floor - 124, 22, 94, iron); plate(u - 12, floor - 38, 24, 32, iron);
      for (let j = 0; j < 5; j++) box(u - 8, floor - 106 + j * 13, 16, 4, iron[1]);
      plate(v - 29, arc + 21, 58, 10, iron);
      for (let i = 1; i < 6; i++) bolt(x + d * 74 * sin(i * PI / 12), arc - 74 * cos(i * PI / 12), iron);
    }
    g.restore();
    // 滑轮和轴承座固定在实顶下方，最外的回索不穿过铜圈。
    beam(x - 114, lintel + 8, x + 114, lintel + 8, 25, iron);
    for (const d of [-1, 1]) {
      const u = x + d * 86;
      beam(x + d * 46, top, u, lintel + 8, 19, iron);
      beam(x + d * 85, top, u, lintel + 8, 10, iron);
      wheel(u, lintel + 24, 29, d * 0.15, steel, 15);
      beam(x + d * 87, lintel + 24, x + d * 34, lintel + 24, 8, iron);
      bolt(u, lintel + 24, bronze);
    }
    plate(x - 41, lintel + 4, 82, 38, iron);
    for (let j = -3; j <= 3; j++) box(x + j * 9 - 2, lintel + 12, 5, 22, steel[3]);
  }

  // 外缘铸铁、台阶铜圈、黑色胶垫、厚玻璃分别吃光。透光孔和爆破距离由同一个半径给出。
  function porthole(a, p) {
    const { g, oval, bolt, box } = a, { x, y, radius: r } = p;
    const metal = g.createLinearGradient(x - r * 0.64, y - r, x + r * 0.39, y + r);
    for (const [v, c] of [[0, '#e5b16f'], [0.21, '#a77447'], [0.57, '#674437'], [0.78, '#885336'], [1, '#c38b50']])
      metal.addColorStop(v, c);
    for (const [d, color] of [[21, iron[0]], [18, iron[3]], [15, bronze[0]], [13, metal],
      [5, bronze[1]], [4, '#c1884f'], [2, iron[0]]]) oval(x, y, r + d, r + d, color);
    const n = r > 80 ? 20 : 16;
    for (let i = 0; i < n; i++) {
      const t = i * 2 * PI / n;
      bolt(x + (r + 9) * cos(t), y + (r + 9) * sin(t), bronze);
    }
    g.save(); g.globalCompositeOperation = 'destination-out'; oval(x, y, r, r, '#000');
    g.globalCompositeOperation = 'source-over';
    const depth = g.createRadialGradient(x + r * 0.06, y - r * 0.12, r * 0.44, x, y, r);
    depth.addColorStop(0, '#30aebe26'); depth.addColorStop(0.78, '#1b798e35');
    depth.addColorStop(0.94, '#081f36aa'); depth.addColorStop(1, '#081224ea');
    oval(x, y, r, r, depth);
    g.beginPath(); g.arc(x, y, r - 5, 0, 2 * PI); g.clip();
    for (let j = -r; j < r; j++) {
      const u = x - 0.42 * j - 0.04 * r - 0.0013 * j * j;
      box(u, y + j, r * 0.24, 1, '#b5f6e818'); box(u + r * 0.29, y + j, 5, 1, '#d8fbff1c');
      if (j > 0 && j < r * 0.85) {
        const w = Math.sqrt((r - 5) ** 2 - j * j);
        box(x + w - 4, y + j, 3, 1, '#8ce6e37c');
      }
    }
    g.restore();
  }

  // 受压玻璃从缺口向外错裂，只有少数裂隙贯到衬圈。位置跟窗心绑定，鲸影穿过时裂纹不漂移。
  const brokenPanes = new WeakMap();
  function fractures({ g }, p) {
    // 同一窗径决定透光孔、外裂纹终点和贴片大小。旧图纸未分窗径时沿用原来的玻璃孔。
    const { x, y, radius = 79 } = p, pad = Math.ceil(radius) + 2, l = round(x) - pad, top = round(y) - pad;
    const last = brokenPanes.get(p);
    if (last) return g.drawImage(last, l, top);
    // 只缓存裂纹的透明小片。窗内水光与鲸仍从背后通过，临近窗也不复用同一组裂纹。
    const pane = document.createElement('canvas');
    pane.width = pane.height = pad * 2;
    const brush = pane.getContext('2d'), { rod } = pen(brush), skew = x * 0.17;
    brush.translate(-l, -top);
    for (let i = 0; i < 6; i++) {
      const v = i * PI / 3 + skew + 0.27 * sin(i * 19 + x);
      const r = radius * (0.27 + 0.11 * sin(v * 4)), end = i % 3 ? radius - 2 : r + radius * 0.16;
      const u = x + r * cos(v), w = y + r * sin(v), k = v + 0.28 * cos(v * 7 + x);
      const b = x + end * cos(k), c = y + end * sin(k);
      rod(x, y, u, w, 2, '#285568');
      rod(x, y - 1, u, w - 1, 1, '#bce6e1');
      rod(u, w, b, c, 1, i % 2 ? '#9dc8cc' : '#709fae');
      if (i % 2) rod(u, w, u + 18 * cos(v + 0.9), w + 18 * sin(v + 0.9), 1, '#91bec1');
    }
    brokenPanes.set(p, pane);
    g.drawImage(pane, l, top);
  }

  // 泄压后只剩受重力拉弯的窄漏流。逐段取舱底或当前水面，回压时交还给真正推车的主水束。
  function trickle(a, ter, p, t) {
    const { x, y, dir } = p, { box, rod } = a, pool = ter.works.water.pools[0];
    const length = p.piece ? 43 : 32;
    let u = x, v = y;
    for (let i = 1; i <= 56; i++) {
      const k = i / 56, b = round(x + dir * k * (length + 1.4 * sin(t * 10 - k * 12)));
      // 窄流在斜板上横跨两列，以较高的一列收口。用落笔列取样，避免下游坡高反推到上游。
      const floor = Math.min(ter.at(b - 1), ter.at(b)), stop = b >= pool.x0 && b <= pool.x1 ? Math.min(floor, pool.y) : floor;
      const c = Math.min(stop - 1, y + k * (19 + 300 * k));
      if (v >= c) break;
      const light = sin(k * 38 - t * 19);
      if (i < 18) {
        rod(u, v, b, c, 4, '#539daf');
        if (light > -0.15) rod(u - dir, v, b - dir, c, 1, '#a7e2da');
      } else if (light > -0.83) {
        // 拉长的水珠下端留亮点，水尾收细。逐段落在整数列上，曲线在近景也不会跳成几截直杆。
        const h = round(c) - round(v);
        box(b - 1, v, light < -0.45 ? 1 : 2, h, '#539daf');
        if (light > -0.15) box(b - (dir > 0 ? 1 : 0), v, 1, h, '#a7e2da');
        if (light > 0.8 && h > 3) box(b - 1, c - 2, 2, 2, '#c6f4ed');
      }
      if (c >= stop - 1) {
        if (floor > pool.y && stop === pool.y) {
          box(b - 8, c - 1, 17, 2, '#9bddd8');
          const spread = 6 + 16 * ((t * 1.7) % 1);
          for (const d of [-1, 1]) box(b + d * spread - 3, c - 1, 6, 1, '#c0f7e4');
        }
        for (let j = 0; j < 4; j++) {
          const h = (j * 0.29 + t * 2) % 1;
          box(b + (j % 2 ? 1 : -1) * h * (6 + 2 * j), c - 2 - 24 * h * (1 - h), 2, 2, '#a7dcd7');
        }
        break;
      }
      u = b; v = c;
    }
  }

  // 主束沿规则扫掠到的首个接触点展开。车前只留几缕断光和回溅，水压减弱时束宽与水色一起收敛。
  function waterJet(a, jet, t, front) {
    const { x, y, dx, dy, power } = jet, { g, box } = a;
    const span = Math.abs(dx), dir = Math.sign(dx), phase = t * 14 + x;
    g.save(); g.globalAlpha *= power;
    if (!front) for (let i = 0; i < span; i += 3) {
      const k = i / span, w = Math.min(3, Math.ceil(span - i));
      const wave = sin(phase - i / 9), fan = k > 0.87 ? (k - 0.87) * 7 : 0;
      const h = round((4 + 7 * k + 1.4 * wave + 3 * fan * sin(i * 0.84 + phase)) * (0.48 + 0.52 * power));
      const b = x + dir * i - (dir < 0 ? w : 0), c = y + dy * k;
      box(b, c - h, w, 2 * h, '#408dabdf');
      box(b, c - h + 1, w, h + wave * k * 3, '#74c5d0');
      if (sin(phase - i / 13) > -0.56) box(b, c - h, w, 2, '#b4edeb');
    }
    if (front) {
      const n = Math.ceil(span / 21);
      for (let i = 0; i < n; i++) {
        const k = (i / n + t * 1.86) % 1;
        const h = cos(i * 11.74) * (3 + k * 11);
        for (let u = k * span; u < Math.min(span, k * span + 9 + i % 4 * 3); u += 3) {
          const w = Math.min(3, Math.ceil(span - u));
          box(x + dir * u - (dir < 0 ? w : 0), y + dy * u / span + h, w, 2, '#d0fff8b5');
        }
      }
      // 扫掠止于接触前缘，散开的泡沫松开方形截头，不把整条水柱继续画到车身里面。
      for (let i = 0; i < 7; i++) {
        const u = sin(t * 19 + i * 17 + x), r = 2 + i % 3;
        box(x + dx + dir * (u * 9 - 2) - r, y + dy + i * 3 - 11, r * 2, 4, '#a5e4e2cb');
      }
      for (let i = 0; i < 21; i++) {
        const k = (i * 0.37 + t * (2.5 + i % 3 * 0.4)) % 1;
        const b = x + dx + dir * k * (32 * sin(i * 31) - 9);
        const c = y + dy + k * (14 - (37 + i % 6 * 19) * (1 - k));
        box(b, c, i % 3 ? 3 : 2, 2 + i % 3, i % 4 ? '#b5eee8' : '#f2fff7');
      }
    }
    g.restore();
  }

  // 近侧检修管在视口上缘掠过，锚链与车道分层。两边留空看得到朝高处飞的弹道。
  function tieRods(a, cam, top) {
    const { box, beam, plate, chain } = a, shift = (cam.x + cam.w / 2 - 640) * 0.09;
    for (let i = Math.floor((cam.x + shift - 270) / 912); 130 + i * 912 < cam.x + cam.w + shift + 140; i++) {
      const x = 130 + i * 912 - shift, y = top + 11;
      beam(x - 113, y, x - 27, y + 61, 24, iron); beam(x + 119, y, x + 27, y + 61, 24, iron);
      plate(x - 46, y + 24, 92, 46, steel); plate(x - 20, y + 41, 40, 44, iron);
      for (const d of [-1, 1]) {
        chain(x + d * 13, y + 69, y + 127);
        box(x + d * 13 - 2, y + 125, 4, 9, iron[0]);
      }
      plate(x - 25, y + 126, 50, 17, iron);
      box(x - 17, y + 139, 34, 4, '#e2b277');
    }
  }

  // 隔离试装只在进场时绘一次内衬。退出后释放缓存，避免再次试驾借用这张开孔图。
  function openGallery(ter) {
    lining(ter, true);
    return () => linings.delete(ter);
  }

  function tunnel(a, ter, cam, t, front) {
    const { g, box, plate, oval } = a, { flood, gates } = ter.works;
    if (front) tieRods(a, cam, flood.top);
    if (!front) {
      const image = linings.get(ter) || lining(ter);
      // 沉箱在镜头下方延长，避免为不可见的深海再缓存数百行空像素。
      const base = image.y0 + image.c.height - 20;
      if (!image.open && cam.y + cam.h > base) for (const gate of gates)
        box(gate.x - 50, base, 100, cam.y + cam.h + 2 - base, '#081e31');
      g.drawImage(image.c, image.x0, image.y0);
      for (const p of flood.sites) {
        const { x, y } = p;
        if (x < cam.x - p.radius - 32 || x > cam.x + cam.w + p.radius + 32) continue;
        if (p.piece) {
          plate(x - 30, y - 58, 60, 22, steel); plate(x - 15, y - 40, 30, 36, brass);
          plate(x - 21, y - 35, 42, 11, bronze);
          if (p.broken == null) {
            plate(x - 19, y - 19, 38, 31, rust);
            a.wheel(x, y - 4, 13, 0, brass);
            box(x - 2, y - 6, 4, 4, '#ffdc94');
          }
        } else if (p.broken != null) fractures(a, p);
        if (p.broken != null) {
          if (p.piece) {
            box(x - 10, y - 11, 20, 14, iron[0]);
            box(x - 10, y - 11, 3, 13, brass[4]); box(x + 8, y - 11, 3, 9, brass[2]);
          } else {
            oval(x, y, 12, 10, '#a0d6d6');
            oval(x + 1, y - 1, 11, 9, '#112f41');
            box(x - 8, y - 10, 8, 7, '#112f41'); box(x + 3, y + 5, 5, 6, '#78b5c1');
          }
          if (!flood.jets.some(j => j.x === x && j.y === y)) trickle(a, ter, p, t);
        }
      }
      for (const door of gates) {
        const { x, floor, warn, down, shutter } = door, top = floor - door.travel;
        if (x < cam.x - 76 || x > cam.x + cam.w + 76) continue;
        for (const d of [-1, 1]) a.wheel(x + d * 43, top - 64, 26, d * down * 6, brass, 14);
        if (down > 0) {
          const { x0, x1, y0, y1 } = shutter;
          plate(x0, y0, x1 - x0, y1 - y0, steel);
          for (let v = y1 - 13; v > y0 + 4; v -= 19) plate(x0, v, x1 - x0, 11, iron);
        }
        lantern(a, x, top - 63, warn && t % 0.34 < 0.19);
        const clapper = warn ? 7 * sin(t * 23) : 0;
        oval(x, top - 113, 15, 18, brass[3]); plate(x - 20, top - 108, 40, 9, brass);
        oval(x + clapper, top - 97, 5, 5, brass[4]);
      }
    }
    for (const jet of flood.jets) {
      if (Math.max(jet.x, jet.x + jet.dx) < cam.x - 48 || Math.min(jet.x, jet.x + jet.dx) > cam.x + cam.w + 48) continue;
      waterJet(a, jet, t, front);
    }
  }
  const scenes = { express, channel }, decks = { express: rollingStock, channel: tunnel };
  return { make: (id, s) => scenes[id]?.(s), decks, openGallery };
})();
