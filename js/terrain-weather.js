// 贴近战车的烟尘、浪花和工业危险物。粒子由世界位置与本局时间确定，绘制不推进危险区。
window.SA = window.SA || {};
SA.TerrainWeather = (() => {
  const { plume, steel, rust, brass } = SA.TerrainMachinery;
  const { sin, cos, round } = Math;
  // 火焰用三重不齐的舌尖，火根落在实际油面。烟团放在车后，车前仅穿插几道火苗。
  function fire(a, ter, z, t, front) {
    const h = Math.min(1, z.fire * 1.8);
    if (!front) for (let x = z.x0 + 14; x < z.x1; x += 44)
      plume(a, x, ter.at(x) - 18, t * 0.49, h * 235, 46, 73, '#2b2429', 17);
    for (let x = z.x0 + 2; x < z.x1; x += 3) {
      const f = sin(x * 0.26 - t * 9) + sin(x * 0.45 + t * 6);
      const y = ter.at(x), v = h * (front ? 0.37 : 1) * (42 + 16 * f + 6 * sin(t * 21 + x * 2));
      a.box(x, y - v, 3, v + 1, '#d14525c5');
      a.box(x, y - v * 0.72, 3, v * 0.72 + 1, '#fc842c');
      a.box(x, y - v * 0.34, 3, v * 0.34, '#ffdc69');
      if (f > 1) a.box(x + f * 6, y - v - 17, 2, 5, '#ffee91');
    }
  }
  // 飞艇落油铺成贴桥的火带。风把车后细烟吹斜，车前仅露一线火根，保留车轮和踏面的接点。
  function spill(a, ter, z, t, front, animate) {
    // 关闭动效只冻结烟形与火舌，起火、熄灭和火带宽度仍取当前战斗状态。
    const h = Math.min(1, z.fire * 1.8), wind = animate ? ter.works.climate.wind / ter.def.wind.force : 0;
    if (!animate) t = 0;
    if (!front) for (let x = z.x0 + 32; x < z.x1; x += 83) {
      const y = ter.at(x), height = h * (132 + 36 * sin(x));
      for (let j = 12; j < height; j += 3) {
        const k = j / height, phase = 13 * k - t * 5 + x;
        const w = (5 + k * 12) * (0.65 + 0.48 * sin(phase) + 0.27 * cos(phase * 2));
        const u = x + wind * k * j * 0.71 + k * (8 * sin(phase) + 4 * sin(x));
        if (w > 1) a.box(u - w, y - j, 2 * w, 3, k > 0.58 ? '#483e453d' : '#382e386a');
      }
    }
    for (let x = round(z.x0); x < z.x1; x += 2) {
      const y = ter.at(x), phase = x * 0.19 - wind * 1.3;
      const v = h * (front ? 0.17 : 1) * (25 + 13 * sin(phase + t * 5) + 8 * sin(phase * 2.27 - t * 9));
      a.box(x, y - v, 2, v + 1, '#c23c21');
      a.box(x, y - v * 0.72, 2, v * 0.72 + 1, '#f8842a');
      if (v > 3) a.box(x, y - v * 0.32, 2, v * 0.32, '#ffe37c');
    }
  }
  function hazard(a, ter, z, t, front, animate) {
    const { x, y, x0, x1 } = z, { box, oval, rod, g } = a;
    if (z.kind === 'spill' && z.fire > 0) spill(a, ter, z, t, front, animate);
    if (z.kind === 'mine' && !front) {
      oval(x, y - 2, 15, 13, steel[0]); oval(x - 2, y - 4, 11, 10, steel[2]);
      for (const d of [-1, 0, 1]) {
        const Y = y - (d ? 16 : 21);
        rod(x + d * 7, y - 9, x + d * 13, Y + 1, 4, rust[1]);
        box(x + d * 13 - 2, Y, 5, 3, brass[4]);
      }
      box(x - 15, y - 8, 30, 3, rust[3]); a.bolt(x - 1, y - 6, brass);
      box(x + 12, y - 43, 2, 39, steel[1]); box(x + 10, y - 46, 6, 7, rust[3]);
      box(x + 10, y - 46, 6, 2, brass[4]);
      for (let i = -3; i <= 3; i++) oval(x + i * 5, y + 2 + sin(i) * 2, 5, 3, i % 2 ? '#ad875a' : '#84684d');
    }
    if (z.kind === 'tar') {
      if (!front) for (let u = round(x0); u <= x1; u++) {
        const v = ter.at(u), h = (1 - ((u - x) / (x1 - x)) ** 2) * (19 + 2 * sin(t + u / 8));
        box(u, v - h, 1, h + 2, '#17171e');
        if (sin(u * 0.24 + t * 0.5) > 0.13) box(u, v - h * 0.73, 1, 2, '#827063');
        if (cos(u * 0.14 - t) > 0.41) box(u, v - h * 0.36, 1, 1, '#555765');
      }
      if (z.fire > 0) fire(a, ter, z, t, front);
    }
    if (z.kind === 'fume' && !(z.clear > t)) {
      for (let i = 0; i < 34; i++) {
        const k = (i * 0.413 + t * 0.086) % 1;
        const u = x0 + (x1 - x0) * k, fade = Math.min(1, 7 * k, 7 * (1 - k));
        const r = 22 + sin(t + i) * 8, v = Math.min(ter.at(u), y - 17 - 35 * (0.5 + sin(t * 0.8 + i) * 0.5));
        g.globalAlpha = (front ? 0.17 : 0.41) * fade;
        oval(u, v, r * 1.65, r, i % 3 ? '#ad9837' : '#645c26');
        oval(u - 7, v - r + 2, r, 5, '#dfc861');
      }
      g.globalAlpha = 1;
    }
    if (z.kind === 'vent') {
      if (z.rupture) {
        // 总管破口按真实口宽和压力只喷一股，浓汽在车后。两侧裂边贴着受损的桥板。
        const tick = animate ? Math.floor(t * 20) / 20 : 0;
        if (!front) {
          if (z.power) SA.TerrainFinish.steam(a, x, y, z.height * z.power, tick + sin(x) + 1, (x1 - x0) * 0.41);
          for (const u of [x0, x1]) {
            const v = ter.at(u);
            box(u - 4, v - 3, 9, 6, steel[0]);
            box(u - 3, v - 3, 6, 2, rust[4]);
          }
        } else if (z.power) {
          for (let i = 0; i < 4; i++) {
            const k = (tick * 1.9 + i * 0.37) % 1;
            box(x + 13 * sin(i * 4 + x) - 1, y - k * 57 * z.power, 2, 4, '#fffbe8c0');
          }
        }
        return;
      }
      if (!front) {
        for (let u = round(x0); u < x1; u++) {
          const v = ter.at(u);
          box(u, v - 10, 1, 22, steel[0]); box(u, v - 10, 1, 2, brass[4]);
          if (u % 7 < 4) box(u, v - 7, 1, 14, rust[3]);
        }
        for (const u of [x0, x, x1]) {
          const v = ter.at(u);
          a.plate(u - 6, v - 18, 12, 13, rust); a.plate(u - 9, v - 21, 18, 7, brass);
          if (z.warn) plume(a, u, v - 21, t * 2.1, 53, 11, (u - x) * 0.61);
        }
      }
      if (z.power) {
        for (let j = -1; j <= 1; j++) {
          const u = x + j * (x1 - x0) * 0.37, v = ter.at(u) - 14;
          g.globalAlpha = front ? 0.37 : 0.91;
          plume(a, u, v, t * 2.9, (z.height || 254) * z.power, 35, j * 19, '#f9f4ea', 19);
          for (let i = 0; i < 14; i++) {
            const k = (i / 14 + t * 3.6) % 1, w = 5 + k * 14;
            const shift = k * (j * 5 + sin(i + t * 9) * 12);
            g.globalAlpha = (front ? 0.23 : 0.82) * (1 - k);
            oval(u + shift, v - 167 * k * z.power, w, 13 * z.power, '#fffbf2');
          }
        }
        g.globalAlpha = 1;
      }
    }
  }
  function paint(a, ter, cam, t, front, animate = true) {
    const { climate, water } = ter.works;
    for (const z of climate.zones) if (!z.spent && z.x1 > cam.x - 134 && z.x0 < cam.x + cam.w + 104)
      hazard(a, ter, z, t, front, animate);
    if (front) for (const p of climate.clouds) {
      const k = Math.max(0, (t - p.at) / p.life);
      a.g.globalAlpha = (1 - Math.min(1, k)) * 0.58;
      for (let i = 0; i < 23; i++) {
        const u = p.x + (20 + k * 95) * sin(i * 5), v = p.y - (20 + k * 102) * Math.abs(cos(i));
        a.oval(u, v, 8 + k * 38, 8 + k * 27, p.kind === 'chalk' ? '#f5eed7' : '#282632');
      }
      a.g.globalAlpha = 1;
    }
    const shore = ter.id === 'dover', rain = ter.id === 'hadrian', ash = ter.id === 'retort';
    if (!shore && !rain && !ash) return;
    if (front) for (const { span: [l, r], level, speed } of water.sand) {
      for (let x = round(l) - 9; x < r + 9; x += 2) {
        const crest = Math.max(0, 1 - Math.abs(x - (speed > 0 ? r : l)) / 21);
        const h = (9 + 3 * sin(0.41 * x) + 13 * crest) * level;
        const y = ter.at(x);
        if (water.depth(x) > h) continue;
        a.box(x, y - h, 2, h + 2, '#94724f');
        a.box(x, y - h - 1, 2, 3, '#ccb083');
      }
    }
    if (shore && front) for (const p of water.pools) {
      for (let x = p.x0; x < p.x1; x += 6) {
        const v = water.depth(x);
        if (v < 2) continue;
        const k = sin(x * 0.046 + t * 4) + 0.56 * sin(x * 0.123 - t * 2);
        if (v < 11 || k > 0.18) a.box(x, p.y - 2 - k, 7, 3 + k * 1.6, '#fffce1d9');
        if (v < 7) a.box(x + k * 7, p.y - 7 * Math.abs(k), 2, 3, '#f4f6dd');
      }
    }
    const n = rain ? 236 : 64, speed = front ? 1.3 : 0.61, w = cam.w + 45, h = cam.h + 47;
    for (let i = 0; i < n; i++) {
      const dx = i * 248.72 + (t * (rain ? 255 : 53) - cam.x) * speed;
      const dy = i * i * 37.13 + (t * (rain ? 437 : ash ? -81 : 21) - cam.y) * speed;
      const x = cam.x + (dx % w + w) % w - 20, y = cam.y + (dy % h + h) % h - 26;
      if (rain) a.rod(x, y, x + 6 * speed, y + 11 * speed, 1, front ? '#d6d7ba56' : '#d6e6db40');
      else a.box(x, y, speed * 2, speed * 2, shore ? '#fffbe0a8' : i % 4 ? '#272630aa' : '#ffac51bc');
    }
  }
  return { paint, fire };
})();
