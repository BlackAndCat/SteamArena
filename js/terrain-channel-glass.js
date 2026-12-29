// 海底隧道近侧观察玻璃。水珠附在视窗上，不随远处的舷窗、车体或命中震动一起平移。
window.SA = window.SA || {};
SA.TerrainGlass = (() => {
  const { sin, cos, PI } = Math;
  let pane, ripples, wave, drop;

  // 下缘聚光、上缘背光。小水珠和长时间挂住的水痕共用同一颗凸透镜。
  function bead() {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    g.setTransform(16, 0, 0, 16, 16, 16);
    const lens = g.createLinearGradient(0, -1, 0, 1);
    lens.addColorStop(0, '#001827ae');
    lens.addColorStop(0.46, '#00263831');
    lens.addColorStop(0.73, '#70d8ea40');
    lens.addColorStop(1, '#d1fffed0');
    g.fillStyle = lens;
    g.beginPath();
    g.ellipse(0, 0, 1, 1, 0, 0, 2 * PI);
    g.fill();
    g.fillStyle = '#e0ffffdc';
    g.beginPath();
    g.ellipse(-0.37, -0.57, 0.32, 0.15, -0.61, 0, 2 * PI);
    g.fill();
    return c;
  }

  // 斜掠弧面的窗光穿过画幅。中部保留透明交战带，厚玻璃的青色只在边缘加深。
  function glass(width, height) {
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    const g = c.getContext('2d');
    g.scale(width / 1280, height / 720);
    g.save();
    g.translate(640, 360);
    g.scale(640, 360);
    const film = g.createRadialGradient(0, 0.05, 0.46, 0, 0, 1.38);
    film.addColorStop(0, '#83ebe900');
    film.addColorStop(0.56, '#3fa9bf1a');
    film.addColorStop(0.78, '#11647c45');
    film.addColorStop(1, '#021a3099');
    g.fillStyle = film;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
    const glint = g.createLinearGradient(0, 0, 1150, 560);
    for (const [p, a] of [[0, 0], [0.18, 0.04], [0.181, 0.13], [0.23, 0.01], [0.24, 0.01],
      [0.241, 0.09], [0.25, 0], [0.52, 0], [0.64, 0.041], [0.641, 0], [0.79, 0],
      [0.88, 0.092], [0.881, 0.01], [0.9, 0.01], [0.904, 0.07], [0.93, 0]]) {
      glint.addColorStop(p, 'rgba(180,248,255,' + a + ')');
    }
    g.fillStyle = glint;
    g.fillRect(0, 0, 1280, 720);

    // 凝水沿冷边成簇。用固定序列烘焙一次，既不取用战斗随机数，回放也不会闪动。
    let seed = 376;
    const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
    // 水珠共用一张透镜纹理，静态凝水和沿边下滑的水滴都按各自的长短缩放。
    drop ||= bead();
    for (let i = 0; i < 180; i++) {
      const x = rand() * 1280, y = rand() * 720;
      const edge = Math.max(Math.abs(x - 640) / 640, Math.abs(y - 360) / 360);
      if (edge < 0.58) continue;
      g.globalAlpha = (edge - 0.58) * 2.2;
      const r = 1.7 + 6.7 * rand() ** 5;
      const h = r * (1 + 0.51 * rand());
      g.drawImage(drop, x - r, y - h, 2 * r, 2 * h);
      for (let j = 1; j <= 4; j++) {
        const d = 2 * r / (j + 1);
        g.drawImage(drop, x + 35 * rand() - 18, y + 53 * rand() - 27, d, d);
      }
    }
    // 弧面水光只投影一次。转屏时只需按新宽度放大窄条，逐帧只做整数平移。
    wave ||= reflections();
    ripples = document.createElement('canvas');
    ripples.width = Math.ceil(width * 1.125); ripples.height = Math.ceil(height * 0.28);
    ripples.getContext('2d').drawImage(wave, 0, 0, ripples.width, ripples.height);
    return c;
  }

  // 把入射光沿两组交错波面的法线偏移。相邻光线聚到一起的地方才发亮，
  // 远离上弧逐渐衰减。仅在首次入场时投影到半分辨率窄条，不读取主画布。
  function reflections() {
    const c = document.createElement('canvas');
    const width = 720, height = 86;
    c.width = width; c.height = height;
    const g = c.getContext('2d'), image = g.createImageData(width, height);
    const data = image.data, light = new Float32Array(width * height);
    for (let y = -16; y < height + 16; y++) {
      const v = y * 0.14, dx = 9 * sin(v * 0.57), dy = 4 * sin(v * 1.31);
      for (let x = -24; x < width + 24; x++) {
        const a = sin((x + dx) * 0.061 + v * 0.6 + 0.36 * sin(x * 0.019 + v * 1.23));
        const b = sin(x * 0.091 - v + 0.19 * dy + 0.63 * sin(0.029 * x - 0.56 * v));
        const u = x + 11 * a + 8 * b + dx, w = y + 5 * a - 6 * b + dy;
        if (u < 0 || u >= width - 1 || w < 0 || w >= height - 1) continue;
        const i = (w | 0) * width + (u | 0), f = u - (u | 0), h = w - (w | 0);
        light[i] += (1 - f) * (1 - h); light[i + 1] += f * (1 - h);
        light[i + width] += (1 - f) * h; light[i + width + 1] += f * h;
      }
    }
    for (let i = 0; i < light.length; i++) {
      const p = 4 * i, fade = 1 - i / light.length;
      data[p] = 141; data[p + 1] = 247; data[p + 2] = 249;
      data[p + 3] = Math.min(145, 20 * light[i]) * fade * fade;
    }
    g.putImageData(image, 0, 0);
    return c;
  }

  // 时间只读战斗秒数。暂停保持当前滴形，减动保留静态玻璃，重新入场无需重建纹理。
  function paint(g, time, animate) {
    const t = animate ? time : 0;
    const { width, height } = g.canvas;
    if (!width || !height) return;
    g.save();
    // 保留最近一个尺寸的缓存。高分屏上限为 1080p，缩放只作用于前玻璃。
    const w = Math.min(1920, width), h = Math.min(1080, height);
    if (!pane || pane.width !== w || pane.height !== h) pane = glass(w, h);
    g.setTransform(width / w, 0, 0, height / h, 0, 0);
    g.imageSmoothingEnabled = true;
    g.globalAlpha = 1;
    g.drawImage(pane, 0, 0);
    g.globalAlpha = 0.78 + 0.18 * sin(t * 0.85);
    g.drawImage(ripples, Math.round(w * (-0.063 + 0.05 * sin(t * 0.23))), Math.round(h * (-0.013 + 0.013 * cos(t * 0.58))));
    g.globalAlpha = 0.52;
    g.drawImage(ripples, Math.round(w * (-0.063 - 0.056 * sin(t * 0.31))), Math.round(h * (-0.057 + 0.026 * sin(t * 0.83))));
    g.setTransform(width / 1280, 0, 0, height / 720, 0, 0);
    // 玻璃侧缘积水饱和后滑落，留下逐渐收窄的水路，末端离开下缘才回到顶部。
    for (let i = 0; i < 7; i++) {
      const k = (i * 0.382 + t / (10 + i)) % 1;
      const y = -18 + 864 * k * k, side = 31 + 169 * (i * 0.57 % 1);
      const x = i % 2 ? 1280 - side : side, r = 4.9 + 2.5 * cos(i * 2), ry = r * (1.13 + 0.8 * k);
      g.globalAlpha = 0.81 - side / 600;
      g.fillStyle = '#9bedea43';
      g.beginPath();
      g.moveTo(x - 2, y - 116);
      g.bezierCurveTo(x + 3, y - 84, x - 6, y - 34, x + r * 0.69, y);
      g.bezierCurveTo(x - 10, y - 34, x + 2, y - 84, x - 2, y - 116);
      g.fill();
      g.drawImage(drop, x - r, y - ry, r * 2, ry * 2);
    }
    g.restore();
  }

  return { paint };
})();
