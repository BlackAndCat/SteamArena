// 转身实验室复用同一试车道。保留原有双车取景，新旧画笔并排比较时读独立固定步记录。
(() => {
  'use strict';
  const canvas = document.querySelector('canvas');
  const screen = canvas.getContext('2d', { alpha: false });
  const { round, floor, ceil, abs, sin, cos, PI, min, max } = Math;
  const clamp = n => min(1, max(0, n));
  const sideCars = SA.SIDE_LINES.flatMap(line => line.episodes);
  const unit = SA.K.CELL;
  const horizon = 0.22;
  let W, H, road, picture, pixels, narrow;

  // 以当前支线装配的底盘中心作为实验室支点，包含正式画布两侧留给炮管的空白。
  function model(id) {
    const data = sideCars.find(row => row.id === id);
    const v = SA.V.fromCells(data.vehicleName, data.cells);
    let tail = Infinity, nose = -Infinity;
    SA.V.each(v, (cell, r, c) => {
      if (SA.mod(cell).layer !== 'chassis') return;
      tail = min(tail, c);
      nose = max(nose, c + SA.fp(cell).w);
    });
    return { v, pivotX: SA.SPR.PADX + (tail + nose) * unit / 2, length: (nose - tail) * unit,
      heat: 0.75, heatMax: 1, water: 0.8, waterMax: 1 };
  }
  const vehicles = [model('garden.4'), model('deep.1')];

  const canvasOf = (width, height) => {
    const image = document.createElement('canvas');
    image.width = width;
    image.height = height;
    return image;
  };
  function pen(g) {
    function rect(x, y, w, h, color) {
      g.fillStyle = color;
      g.fillRect(round(x), round(y), round(w), round(h));
    }
    function line(x, y, u, v, color, width = 1) {
      const n = max(1, ceil(max(abs(u - x), abs(v - y))));
      for (let i = 0; i <= n; i++) rect(x + (u - x) * i / n, y + (v - y) * i / n, width, width, color);
    }
    function disc(x, y, r, color, ry = r) {
      for (let i = -floor(ry); i <= ry; i++) {
        const w = round(r * Math.sqrt(max(0, 1 - (i / ry) ** 2)));
        rect(x - w, y + i, 2 * w + 1, 1, color);
      }
    }
    return { rect, line, disc };
  }
  // 远景、带拱窗的厂房和铸铁试车道只在视口变更时绘制。固定纹理种子使不同朝向能逐像素比较。
  function yard(single = false) {
    const scene = canvasOf(W, H);
    const g = scene.getContext('2d');
    const { rect, line, disc } = pen(g);
    let seed = 3725;
    const rand = n => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return floor(seed / 4294967296 * n);
    };
    const skyline = round(H * (single ? 0.57 : narrow ? 0.25 : 0.49));
    road = skyline + 20;
    const stops = ['#403b46', '#655456', '#80615a', '#9e745d', '#bb8a62', '#cf9e69', '#deb275'];
    for (let y = 0; y < road; y++) {
      for (let x = 0; x < W; x += 2) {
        const k = ((y + rand(5)) / skyline) * 7;
        rect(x, y, 2, 1, stops[min(6, floor(k))]);
      }
    }
    const sun = round(W * 0.43);
    disc(sun, round(skyline * 0.56), 28, '#e4b574');
    disc(sun, round(skyline * 0.56), 24, '#f2d39a');
    for (let i = 0; i < 55; i++) {
      const x = rand(W), y = rand(skyline);
      rect(x, y, 12 + rand(43), 1 + rand(3), 'rgba(202,158,119,.25)');
    }
    for (let layer = 0; layer < 3; layer++) {
      const brick = ['#986e5c', '#745457', '#4a4149'][layer];
      const base = skyline + 4 + layer * 5;
      for (let x = -10; x < W;) {
        const w = 10 + rand(34), h = 10 + rand(20) + (2 - layer) * 7;
        rect(x, base - h, w, h, brick);
        if (rand(3)) {
          for (let i = 0; i < w; i++) rect(x + i, base - h - round((w / 2 - abs(w / 2 - i)) * 0.45), 1, h, brick);
        } else {
          const y = base - h - 18 - rand(35);
          rect(x + 3, y, 6, base - y, brick);
          rect(x + 2, y, 8, 3, brick);
          for (let j = 0; j < 8; j++) disc(x + 5 - j * 4, y - 4 - j * 2, 3 + j, 'rgba(102,83,84,.32)', 3 + j / 2);
        }
        for (let i = 3; i < w - 2; i += 6) {
          for (let j = base - h + 5; j < base - 4; j += 7) rect(x + i, j, 3, 4, rand(5) ? '#57464a' : '#cb965f');
        }
        x += w;
      }
    }
    // 钢桁架、内外弧、起吊链与细窗格。边柱留在轮廓之外，背景避免使用车上的功能色。
    const span = narrow ? W : W / 2;
    for (let k = 0; k < (narrow ? 1 : 2); k++) {
      const start = round(k * span);
      for (let i = 0; i < span; i++) {
        const t = 2 * i / span - 1;
        const y = round(23 + 62 * (1 - Math.sqrt(1 - t * t)));
        rect(start + i, 0, 1, y, '#25242d');
        rect(start + i, y - 7, 1, 4, '#51434a');
        rect(start + i, y, 1, 3, '#775949');
        if (!(i % 16)) rect(start + i, y - 8, 2, 3, '#85684e');
      }
      for (let i = 1; i < 7; i++) rect(start + round(i * span / 7), 23, 2, skyline - 18, 'rgba(51,44,50,.34)');
      for (let y = 54; y < skyline; y += 36) rect(start, y, span, 2, 'rgba(51,44,50,.28)');
    }
    for (let x = 0; x <= W + 1; x += span) {
      rect(x - 10, 0, 20, road, '#221f28');
      rect(x - 6, 0, 12, road, '#493c42');
      rect(x - 4, 0, 2, road, '#69524a');
      for (let y = 15; y < road; y += 36) {
        rect(x - 12, y, 24, 6, '#1a1922');
        rect(x - 12, y, 24, 1, '#796055');
        rect(x - 9, y + 2, 2, 2, '#86644d');
      }
    }
    for (let x = 0; x < W; x += 28) {
      line(x, 4, x + 13, 16, '#5d4b46', 2);
      line(x + 13, 16, x + 27, 4, '#5d4b46', 2);
    }
    rect(0, 15, W, 4, '#161722');
    rect(0, 19, W, 1, '#87624a');
    for (let x = 0; x < W; x += 19) rect(x, road - 31, 2, 22, '#27232d');
    for (const y of [road - 30, road - 21]) {
      rect(0, y, W, 3, '#302832');
      rect(0, y, W, 1, '#89614b');
    }
    rect(0, road - 11, W, 11, '#191922');
    rect(0, road - 9, W, 2, '#645049');

    // 地面近处的钢板更宽，光带以远处的窗为起点。铆钉成排重复，阴影另按实时车身投射。
    rect(0, road, W, H - road, '#453a3b');
    for (let y = road; y < H;) {
      const d = (y - road) / (H - road);
      const step = round(7 + 24 * d);
      const w = round(36 + 90 * d);
      for (let x = -rand(w); x < W; x += w) {
        const lit = rand(3);
        rect(x, y, w, step, ['#514548', '#4c4245', '#56494a'][lit]);
        rect(x, y, w, 1, '#292934');
        rect(x, y + 1, w, 1, '#6f5b51');
        rect(x, y, 1, step, '#352e34');
        for (const xx of [x + 3, x + w - 4]) {
          rect(xx, y + 3, 2, 2, '#29262c');
          rect(xx, y + 3, 1, 1, '#897164');
        }
      }
      y += step;
    }
    for (let i = 0; i < W * 3; i++) {
      const y = road + rand(H - road);
      const x = rand(W);
      rect(x, y, 1 + rand(12), 1, abs(x - sun) < rand(90) ? 'rgba(221,163,96,.26)' : 'rgba(32,31,39,.2)');
    }
    const rails = (y, h) => {
      rect(0, y, W, h, '#211f2b');
      rect(0, y, W, 1, '#9b775d');
      rect(0, y + 3, W, 2, '#131620');
      for (let x = 5; x < W; x += 15) rect(x, y + 5, 4, 1, '#65514a');
    };
    rails(road + 4, 7);
    rails(H - 25, 12);
    for (const x of [0, W - 12]) {
      rect(x, road, 12, H - road, '#25232c');
      rect(x + 3, road, 2, H - road, '#55443e');
    }
    return g.getImageData(0, 0, W, H);
  }

  function attenuate(value, strength) {
    return 0xff000000 | min(255, floor(((value >>> 16) & 255) * strength)) << 16 |
      min(255, floor(((value >>> 8) & 255) * strength)) << 8 | min(255, floor((value & 255) * strength));
  }

  // 支撑面投影到车道，外圈漫影与内圈接触影分开。两条履带转动时阴影跟着轴距改变。
  function shadow(cx, y, yaw, length) {
    const c = cos(yaw), s = sin(yaw);
    const reach = length / 2 + 10;
    for (let j = -30; j <= 34; j++) for (let i = -124; i <= 126; i++) {
      const x = i - 5, z = (j - 1) / horizon;
      const u = (x * c + z * s) / reach, v = (-x * s + z * c) / 49;
      const radius = u ** 4 + v ** 4;
      if (radius > 1.55) continue;
      const index = (y + j) * W + cx + i;
      const shade = radius > 1.15 ? 0.8 : radius > 0.76 ? 0.55 : 0.32;
      pixels[index] = attenuate(pixels[index], shade);
    }
  }

  function resize() {
    const aspect = innerWidth / innerHeight;
    narrow = aspect < 1.15;
    W = canvas.width = narrow ? max(262, round(470 * aspect)) : max(506, round(300 * aspect));
    H = canvas.height = round(W / aspect);
    const scene = yard();
    picture = screen.createImageData(W, H);
    pixels = new Uint32Array(picture.data.buffer);
    return new Uint32Array(scene.data.buffer);
  }
  // 保留静态截图与旧双车入口。三栏走同一份单跨厂房底图，不在旧入口加载战斗。
  const params = new URLSearchParams(location.search);
  if (!params.has('still') && !params.has('classic')) {
    canvas.hidden = true;
    W = 528; H = 360; narrow = true;
    const scene = canvasOf(W, H);
    scene.getContext('2d').putImageData(yard(true), 0, 0);
    window.TurnLab = { ready: import('./turn-compare.js').then(module => module.compare(scene, params)) };
    return;
  }
  let background = resize();

  function draw(seconds) {
    pixels.set(background);
    // 六秒完成一趟，首尾短暂停靠。反程倒转左右链板，脚步和履带不依赖绘制帧率。
    const elapsed = 6 - abs(seconds % 12 - 6);
    const quarter = value => PI * (1 - cos(PI * clamp((value - 0.4) / 2.35))) / 4;
    const angle = elapsed <= 3 ? quarter(elapsed) : PI - quarter(6 - elapsed);
    const spots = narrow ? [[0.5, 0.46], [0.5, 0.86]] : [[0.28, 0.78], [0.745, 0.78]];
    vehicles.forEach((car, index) => {
      const [u, v] = spots[index];
      shadow(round(W * u), round(H * v), index ? PI - angle : angle, car.length);
    });
    screen.putImageData(picture, 0, 0);
    return vehicles.map((car, index) => {
      const [u, v] = spots[index];
      const cx = round(W * u), cy = round(H * v);
      const canvas = SA.SPR.renderVehicle(car.v, { key: 'turn' + index, t: seconds, heat: car.heat, water: car.water });
      screen.save();
      screen.translate(cx, cy);
      const frame = SA.TurnView.draw(screen, car, { pivotX: car.pivotX, time: seconds,
        progress: angle / PI, fromFacing: index ? -1 : 1, canvas });
      screen.restore();
      const { x, y, w, h, inside, nose, lift, travel } = frame;
      return { nose, span: w, lift, left: travel, right: -travel,
        inside: inside && cx + x > 0 && cy + y > 0 && cx + x + w < W && cy + y + h < H };
    });
  }

  // 固定时间入口只供本页截图脚本。正常打开自动播放，窗口变化时重新取景。
  window.TurnLab = { draw };
  const still = params.has('still');
  addEventListener('resize', () => {
    background = resize();
    if (still) draw(0);
  });
  let start;
  function animate(now) {
    start ??= now;
    draw((now - start) / 1000);
    requestAnimationFrame(animate);
  }
  if (still) draw(0);
  else requestAnimationFrame(animate);
})();
