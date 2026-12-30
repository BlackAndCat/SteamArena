// 贴近战车的烟尘、浪花和工业危险物。粒子由世界位置与本局时间确定，绘制不推进危险区。
window.SA = window.SA || {};
SA.TerrainWeather = (() => {
  const { steel, rust, brass } = SA.TerrainMachinery;
  const { sin, cos, round } = Math;
  // 焦油池的浓烟直升，飞艇落油则随风飘走。车前只留短火根，保留车轮和踏面的接点。
  function fire(a, ter, z, t, front, animate = true) {
    // 关闭动效只冻结烟形与火舌，起火、熄灭和火带宽度仍取当前战斗状态。
    const tar = z.kind === 'tar', h = Math.min(1, z.fire * 1.8);
    const wind = animate && !tar ? ter.works.climate.wind / ter.def.wind.force : 0;
    if (!animate) t = 0;
    if (!front) for (let x = z.x0 + 32; x < z.x1; x += 83) {
      const y = ter.at(x), height = h * ((tar ? 181 : 132) + 36 * sin(x));
      for (let j = 12; j < height; j += 3) {
        const k = j / height, phase = 13 * k - t * 5 + x;
        const w = (5 + k * 12) * (0.65 + 0.48 * sin(phase) + 0.27 * cos(phase * 2));
        const u = x + wind * k * j * 0.71 + k * (8 * sin(phase) + 4 * sin(x));
        if (w > 1) a.box(u - w, y - j, 2 * w, 3, k > 0.58 ? '#483e453d' : '#382e386a');
      }
    }
    for (let x = round(z.x0); x < z.x1; x += 2) {
      const y = ter.at(x), phase = x * 0.19 - wind * 1.3;
      const v = h * (front ? 0.17 : 1) * (tar ? 1.67 : 1) * (25 + 13 * sin(phase + t * 5) + 8 * sin(phase * 2.27 - t * 9));
      a.box(x, y - v, 2, v + 1, '#c23c21');
      a.box(x, y - v * 0.72, 2, v * 0.72 + 1, '#f8842a');
      if (v > 3) a.box(x, y - v * 0.32, 2, v * 0.32, '#ffe37c');
    }
  }
  // 总管破裂后的汽芯始终直冲上方。裂口沿现时桥板落笔，不在破口下增加管线。
  function rupture(a, ter, z, tick, front) {
    const { box, g } = a, { x } = z, h = round(z.height * z.power);
    const t = tick * 1.25 + 1 + sin(x), l = round(z.x0), r = round(z.x1);
    if (front) {
      // 车辆前方只掠过短促的凝水点，保留车脚与路面的接点。
      if (h) for (let i = 0; i < 5; i++) {
        const k = (t * 1.53 + i * 0.39) % 1;
        const u = round(x + (i % 2 ? -1 : 1) * (6 + k * (4 + i * 2)));
        box(u, ter.at(u) - 6 - k * 54, 2, 2 + 4 * (1 - k), '#fffbe8ad');
      }
      return;
    }
    // 只裂开上层铁皮，留下下方承重的暗边。汽芯根部逐列贴合斜面，复击后也不悬空。
    let start = round(z.y);
    for (let u = l; u < r; u++) {
      const v = round(ter.at(u)), d = Math.min(u - l, r - 1 - u);
      const j = Math.floor((u - l) / 4), depth = 3 + Math.min(8, d) + round(2 * sin(j * 2.2));
      box(u, v, 1, depth, '#171a22');
      box(u, v + depth, 1, 2, d > 7 ? '#686d70' : '#94624b');
      if (d < 6) box(u, v - 1, 1, 4 + d % 3, '#b98054');
      else if (h) box(u, v, 1, 2 + j % 3, '#b2d2cd');
      start = Math.min(start, v - 4);
    }
    if (!h) return;
    for (let u = l + 4; u < r - 4; u++) {
      const d = Math.abs(u - x);
      box(u, start, 1, round(ter.at(u)) - start + 1, d < 5 ? '#fffef2' : d < 12 ? '#dbefea' : '#90b6c4');
    }
    // 压力芯在下半段最亮，越向上白边越碎。按真实喷高收住末端，避免画出横向推力。
    const top = round(z.y) - h, height = start - top;
    for (let j = 0; j < height; j += 3) {
      const u = j / height, k = u * u, p = j * 0.075 - t * 19;
      const v = Math.max(top, start - j - 3), dy = start - j - v;
      const w = 0.39 * (r - l) + 12 * k + u * (4 + 3 * cos(p));
      const L = round(x - w - u * (9 * sin(p * 0.61) + 4 * sin(p * 2.5)));
      const R = round(x + w + u * (8 * cos(p * 0.79) + 5 * sin(p * 2.1)));
      g.globalAlpha = Math.min(1, (1 - u) * 1.62);
      box(L, v, R - L, dy, '#8eb5c5');
      box(L + 3 + 4 * u * cos(p), v, R - L - 8 - 5 * u * sin(p * 1.6), dy, '#d1e8e9');
      const core = 6 - 31 * k + 6 * u * sin(p * 0.95);
      if (core > 0) {
        const m = x + u * 7 * sin(p * 0.68);
        box(m - core - 1, v, core * 2, dy, '#fffef2');
      }
    }
    // 两侧的卷汽一前一后上移，轮廓逐渐张开，离开主束时淡去。
    for (let i = 0; i < 7; i++) {
      const k = (t * 0.78 + i * 0.362) % 1, d = i % 2 ? -1 : 1;
      const X = x + d * (10 + k * (19 + 9 * sin(i * 7))), Y = start - round((0.21 + 0.79 * k) * height);
      const w = round((14 + 33 * k) * Math.min(1, k * 5, (1 - k) * 7));
      g.globalAlpha = Math.min(0.47, 2.3 * k, 1.08 * (1 - k));
      for (let v = Math.max(-w, top - Y); v < w; v += 3) {
        const u = v / w, span = w * Math.sqrt(1 - u * u) * (0.53 + 0.15 * cos(8 * u + i));
        const left = X - span - d * (span + v) * 0.23;
        box(left, Y + v, 2 * span, 3, '#edf5ef');
      }
    }
    g.globalAlpha = 1;
  }
  function hazard(a, ter, z, t, front, animate) {
    const { x, y, x0, x1 } = z, { box, oval, rod, g } = a;
    const tick = animate ? Math.floor(t * 20) / 20 : 0;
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
        const v = ter.at(u), h = (1 - ((u - x) / (x1 - x)) ** 2) * (5 + sin(tick + u / 8));
        box(u, v - h, 1, h + 5, '#17171e');
        if (sin(u * 0.24 + tick * 0.5) > 0.13) box(u, v - h, 1, 1, '#b18d63');
        if (cos(u * 0.14 - tick) > 0.41) box(u, v + 1, 1, 1, '#555765');
      }
    }
    if ((z.kind === 'spill' || z.kind === 'tar') && z.fire > 0) fire(a, ter, z, t, front, animate);
    if (z.kind === 'fume' && !front && ter.def.gauntlet) {
      // 槽底破管接住黄雾。风箱清空毒雾时留下裂开的管道，放散的气流随毒雾同时消失。
      for (const u of [x0 + 44, x1 - 48]) {
        const floor = ter.at(u);
        const dir = u < x ? 1 : -1;
        a.beam(u - 22 * dir, floor - 3, u, floor - 3, 12, rust);
        a.beam(u, floor - 3, u, floor - 17, 10, rust);
        a.plate(u - 8, floor - 21, 16, 6, brass);
        box(u - 5, floor - 21, 10, 3, steel[0]);
        if (!(z.clear > t)) SA.TerrainMachinery.plume(a, u, floor - 21, tick, 54, 15, 18 * dir, '#dfc95e', 8);
      }
    }
    if (z.kind === 'fume' && !(z.clear > t)) {
      // 重雾沉在低处，上缘沿进气危险高度起伏。车前的薄雾只扫过履带，不挡住驾驶室。
      for (let u = round(x0); u < x1; u += 3) {
        const edge = Math.min(1, (u - x0 + 1) / 26, (x1 - u) / 24);
        const phase = u * 0.049 - tick * 0.81, curl = sin(phase) + 0.54 * sin(phase * 2.4 + tick);
        const v = ter.at(u), top = round(y - (front ? 18 + 6 * curl : 60 + 9 * curl));
        if (v <= top) continue;
        g.globalAlpha = edge;
        box(u, top, 3, v - top, front ? '#d7bb492c' : '#94822a84');
        if (front) continue;
        const mist = sin(phase * 1.76 - tick);
        box(u, top - 10 + 4 * mist, 3, 11 - 4 * mist, '#cdbb5549');
        if (mist > 0.24) box(u, top - 18, 3, 4 * mist, '#f4d67572');
        if (curl < 0.4) box(u, top + 11 - 3 * mist, 3, 3 - 3 * curl, '#d3bb552f');
      }
      g.globalAlpha = 1;
    }
    if (z.kind === 'vent') {
      if (z.rupture) {
        rupture(a, ter, z, tick, front);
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
          // 开阀前先从三处铜帽漏汽，喷发时侧孔的短流在主柱底部汇合。
          if (!z.warn && !z.power) continue;
          const h = z.warn ? 35 + 8 * sin(tick * 11 + u) : (z.height || 254) * z.power - 21 + y - v;
          if (!z.warn && u === x) {
            if (h > 0) SA.TerrainFinish.steam(a, u, v - 21, h, tick + 1 + sin(u), (x1 - x0) * 0.46);
            continue;
          }
          const height = Math.min(h, 71);
          for (let j = 0; j < height; j += 2) {
            const k = j / height, phase = 12 * k - 8 * tick + u;
            const cx = u + k * (4 * sin(phase) + (z.warn ? 4 : (x - u) * k * 0.71));
            const w = (z.warn ? 2 : 4) + k * (5 + 4 * sin(phase * 1.47));
            g.globalAlpha = (z.warn ? 0.63 : 0.84) * (1 - k * k);
            box(cx - w, v - 23 - j, 2 * w, 2, '#d5e9e4');
            box(cx - w, v - 23 - j, w, 2, '#fff8df');
          }
          g.globalAlpha = 1;
        }
      } else if (z.power) {
        for (let i = 0; i < 6; i++) {
          const u = x0 + (x1 - x0) * (i + 0.5) / 6, k = (tick * 1.84 + i * 0.37) % 1;
          box(u, ter.at(u) - 21 - k * 54 * z.power, 2, 5, '#fff5dfad');
        }
      }
    }
  }
  function paint(a, ter, cam, t, front, animate = true) {
    const { climate, water } = ter.works;
    for (const z of climate.zones) if (!z.spent && z.x1 > cam.x - 134 && z.x0 < cam.x + cam.w + 104)
      hazard(a, ter, z, t, front, animate);
    if (front) for (const p of climate.clouds) {
      const k = Math.max(0, (t - p.at) / p.life);
      if (p.kind === 'chalk') {
        // 白垩撞地碎成一阵低粉尘，跟着真实尘心平移、衰减。短屑先落，细粉从石块两侧散开。
        const r = 22 + 61 * k;
        for (let j = -round(r); j <= r; j += 3) {
          const d = Math.abs(j) / r, edge = 1 - d * d;
          const fold = sin(j * 0.16 + k * 7) + 0.47 * cos(j * 0.41 - k * 5);
          const h = (24 + k * 65) * edge * (0.8 + 0.28 * fold), v = p.y - 41 * k - h;
          a.g.globalAlpha = Math.max(0, 1 - k) * (0.22 + 0.54 * edge);
          a.box(p.x + j, v, 3, h + 3, '#f3eccd');
          if (fold > 0.2) a.box(p.x + j, v - 5, 3, 3, '#fff8e4');
        }
        a.g.globalAlpha = 1;
        continue;
      }
      a.g.globalAlpha = (1 - Math.min(1, k)) * 0.58;
      for (let i = 0; i < 23; i++) {
        const u = p.x + (20 + k * 95) * sin(i * 5), v = p.y - (20 + k * 102) * Math.abs(cos(i));
        a.oval(u, v, 8 + k * 38, 8 + k * 27, '#282632');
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
    // 潮位和沙脊始终随本局升降，停用动效只停止浪尖闪动与飘落物。
    if (!animate) t = 0;
    if (shore && front && water.surge) {
      // 白浪从合并水面取高，细泡在浅滩收窄。两股水交叠处不能再沿旧海平面画第二条线。
      const end = cam.x + cam.w + 8;
      for (let x = Math.floor(cam.x / 4) * 4 - 4; x < end; x += 4) {
        const y = water.surfaceAt(x);
        if (y == null || water.surfaceAt(x + 3) == null) continue;
        const depth = ter.at(x) - y;
        const k = sin(x * 0.046 + t * 4) + 0.56 * sin(x * 0.123 - t * 2);
        if (depth > 2 && (k > 0.18 || depth < 11)) a.box(x, y - 1 - k, 4, 2 + k, '#fffce1d9');
        if (depth > 2 && depth < 7) a.box(x, y - 6 * Math.abs(k), 2, 2, '#f4f6dd');
      }
    } else if (shore && front) for (const p of water.pools) {
      for (let x = p.x0; x < p.x1; x += 6) {
        const v = water.depth(x);
        if (v < 2) continue;
        const k = sin(x * 0.046 + t * 4) + 0.56 * sin(x * 0.123 - t * 2);
        if (v < 11 || k > 0.18) a.box(x, p.y - 2 - k, 7, 3 + k * 1.6, '#fffce1d9');
        if (v < 7) a.box(x + k * 7, p.y - 7 * Math.abs(k), 2, 3, '#f4f6dd');
      }
    }
    if (!animate) return;
    const n = rain ? (front ? 49 : 122) : 64, speed = front ? 1.3 : 0.61, w = cam.w + 45, h = cam.h + 47;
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
