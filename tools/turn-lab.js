// 转身样机。只在本页构造局部三维坐标和像素深度表，正式车和正式画笔均只读。
(() => {
  'use strict';
  const canvas = document.querySelector('canvas');
  const screen = canvas.getContext('2d', { alpha: false });
  const { round, floor, ceil, abs, sin, cos, PI, min, max } = Math;
  const clamp = n => min(1, max(0, n));
  const P = SA.PAL;
  const sideCars = SA.SIDE_LINES.flatMap(line => line.episodes);
  const unit = SA.K.CELL;
  const horizon = 0.22;
  let W, H, road, picture, pixels, depth, narrow;

  // 读取支线的现行装配。局部原点落在底盘足迹中心，向前是 x 正向，向下是 y 正向。
  function model(id) {
    const data = sideCars.find(row => row.id === id);
    const vehicle = SA.V.fromCells(data.vehicleName, data.cells);
    const parts = [];
    SA.V.each(vehicle, (cell, r, c, layer) => {
      const size = SA.fp(cell.id);
      parts.push({ cell, id: cell.id, x: c * unit, y: (r - SA.K.ROWS) * unit,
        width: size.w * unit, height: size.h * unit, side: layer === 'side' });
    });
    const base = parts.filter(part => SA.MODULES[part.id].layer === 'chassis');
    const tail = min(...base.map(part => part.x));
    const length = max(...base.map(part => part.x + part.width)) - tail;
    for (const part of parts) part.x -= tail + length / 2;
    return { parts, base, length };
  }
  const vehicles = [model('garden.4'), model('deep.1')];

  // 像素面使用小画布作材质。每一面各自投影，侧面仅取正式模块精灵，不合成整车贴图。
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
  const textures = new Map();
  function face(key, width, height, paint) {
    if (!textures.has(key)) {
      const g = canvasOf(width, height).getContext('2d');
      g.imageSmoothingEnabled = false;
      paint(g, pen(g));
      const data = g.getImageData(0, 0, width, height);
      textures.set(key, { width, height, colors: new Uint32Array(data.data.buffer) });
    }
    return textures.get(key);
  }

  // 侧壁带统一焊边。锅炉使用原画笔的四档火焰，履带按各自的有符号行程独立取帧。
  function sprite(part, t, phase = 0, section = '') {
    const { id, cell, width, height } = part;
    const wheel = id === 'track';
    const frame = wheel ? SA.Dyn.frame(phase, 24) : id.startsWith('boiler') ? floor(t * 8) % 4 : 0;
    const key = [id, cell.mt, frame, section].join('/');
    return face(key, width, height, (g, { rect, line }) => {
      if (!wheel && id !== 'quad' && !part.side) {
        rect(0, 0, width, height, P.dark[0]);
        rect(1, 1, width - 2, height - 2, P.iron[1]);
        rect(1, 1, width - 2, 1, P.iron[3]);
      }
      const options = { mt: cell.mt, heat: 0.75, water: 0.8, t, phase, top: true, moving: true };
      if (wheel) Object.assign(options, { connL: section !== 'rear', connR: section !== 'front' });
      if (id === 'quad') options.part = 'shell';
      SA.SPR.drawModule(g, id, 0, 0, options);
      if (id.startsWith('cockpit')) SA.SPR.cockpitCrew(g, id, 0, 0, options, null, { pilot: SA.Coal.crew(id), t });
      if (wheel) {
        // 履带链上方的托架只占原版钢板区，驱动轮和负重轮仍由游戏相位控制。
        const shade = ['#19181e', '#373231', '#655845', '#998561', '#e7d195'];
        for (let x = 0; x < width; x += 24) {
          rect(x, 4, 24, 14, shade[0]);
          rect(x + 1, 5, 22, 12, shade[2]);
          rect(x + 2, 6, 20, 10, shade[1]);
          line(x + 2, 6, x + 11, 15, shade[3], 2);
          line(x + 11, 15, x + 21, 6, shade[3], 2);
          for (const i of [1, 20]) rect(x + i, 5, 2, 2, shade[4]);
        }
        rect(0, 2, width, 2, shade[3]);
        rect(0, 17, width, 1, shade[0]);
      }
    });
  }

  // 正面独立制图。压板、铆钉与通风百叶围绕真实舱位布置，炮塔正面预留炮耳座。
  function endPlate(id, width, height, phase = 0, walker = false) {
    const step = id === 'track' ? SA.Dyn.frame(phase, 6) : 0;
    return face('end/' + [id, width, height, step, walker].join('/'), width, height, (g, { rect, disc, line }) => {
      const { dark, brass, glass, water } = P;
      const iron = walker ? ['#232d2d', '#384344', '#69706a', '#b1b5a5', '#e7dec0']
        : ['#262124', '#423b37', '#70614e', '#b9a983', '#efe1b0'];
      const w = width, h = height, mid = w / 2;
      if (id === 'track') {
        rect(0, 0, w, h, dark[0]);
        for (let y = step - 6; y < h; y += 6) {
          rect(1, y, w - 2, 5, dark[2]);
          rect(2, y, w - 4, 1, iron[3]);
          rect(4, y + 1, w - 8, 2, iron[1]);
          rect(2, y + 2, 2, 2, iron[2]);
          rect(w - 4, y + 2, 2, 2, iron[2]);
        }
        return;
      }
      const band = (x, y, a, b, colors) => {
        rect(x, y, a, b, dark[0]);
        rect(x + 1, y + 1, a - 2, b - 2, colors[1]);
        rect(x + 1, y + 1, a - 3, b - 3, colors[2]);
        rect(x + 1, y + 1, a - 3, 1, colors[3]);
        rect(x + 1, y + 1, 1, b - 3, colors[3]);
      };
      band(0, 0, w, h, iron);
      if (id.startsWith('cockpit')) {
        band(3, 4, w - 6, h - 8, brass);
        for (const x of [6, mid + 1]) {
          const a = mid - 7;
          band(x, 7, a, h - 19, glass);
          rect(x + 2, 9, a - 4, h - 23, glass[0]);
          rect(x + 3, 10, a - 6, 5, glass[1]);
          line(x + 4, 14, x + 8, 10, glass[2]);
        }
        rect(6, h - 10, w - 12, 3, iron[0]);
      } else if (id === 'cannon_m') {
        band(3, 2, w - 6, h - 4, iron);
        for (const x of [7, w - 14]) {
          for (let y = 5; y < h - 4; y += 4) {
            rect(x, y, 7, 3, dark[0]);
            rect(x, y, 7, 1, iron[4]);
          }
        }
        disc(mid, 13, 11, dark[0]);
        disc(mid, 13, 10, brass[1]);
        disc(mid, 13, 9, brass[3]);
        disc(mid, 13, 8, iron[1]);
      } else if (id === 'armor_heavy' || id === 'plate') {
        const heavy = id === 'armor_heavy';
        const enamel = walker ? ['#112526', '#1d3938', '#37534c', '#80907b'] : iron;
        band(2, 2, w - 4, h - 4, enamel);
        for (const x of [6, w - 11]) band(x, 0, 5, h, brass);
        if (heavy) {
          // 两车前装甲都覆盖舱体，正视时保留厚装甲，中央散热百叶嵌进带铆钉的拱罩。
          disc(mid, 18, 15, dark[0]);
          disc(mid, 18, 14, brass[1]);
          disc(mid, 18, 13, brass[3]);
          rect(mid - 15, 18, 31, 22, dark[0]);
          rect(mid - 14, 18, 29, 21, brass[2]);
          disc(mid, 18, 12, dark[1]);
          rect(mid - 12, 18, 25, 19, dark[1]);
          for (let y = 9; y < h - 12; y += 4) {
            const extent = y < 17 ? 6 + (y - 9) / 2 : 11;
            rect(mid - extent, y, 2 * extent + 1, 2, iron[2]);
            rect(mid - extent, y, 2 * extent + 1, 1, iron[3]);
          }
          for (const x of [mid - 8, mid + 7]) rect(x, 14, 1, 23, dark[0]);
          for (const x of [3, w - 6]) for (let y = 8; y < h - 4; y += 7) rect(x, y, 2, 2, iron[4]);
          for (const x of [5, w - 14]) band(x, 34, 9, 9, iron);
          rect(13, h - 5, w - 26, 2, dark[0]);
        } else {
          for (const x of [14, w - 25]) {
            band(x, 5, 11, 13, iron);
            for (let y = 8; y < 17; y += 3) rect(x + 2, y, 7, 2, dark[1]);
          }
        }
      } else {
        const colors = id.includes('tank') ? water : iron;
        band(3, 3, w - 6, h - 6, colors);
        for (let i = 7; i < w - 6; i += 6) {
          rect(i, 6, 3, h - 12, dark[1]);
          rect(i, 6, 1, h - 12, colors[3]);
        }
        for (const y of [4, h - 7]) band(2, y, w - 4, 4, brass);
      }
      for (const x of [2, w - 5]) for (const y of [2, h - 5]) {
        rect(x, y, 3, 3, dark[0]);
        rect(x, y, 2, 2, brass[2]);
        rect(x, y, 1, 1, brass[3]);
      }
    });
  }

  // 屋顶接缝随车身转动。履带顶面的链板相位还会向各自的行驶反方向移动。
  function roof(width, thickness, phase) {
    const tread = phase != null;
    const step = tread ? SA.Dyn.frame(phase, 6) : 0;
    return face('top/' + [width, thickness, tread, step].join('/'), width, thickness, (g, { rect }) => {
      rect(0, 0, width, thickness, P.dark[0]);
      rect(1, 1, width - 2, thickness - 2, tread ? '#504e48' : '#aa9c7f');
      for (let x = step; x < width; x += tread ? 6 : 24) {
        rect(x, 1, 1, thickness - 2, P.iron[0]);
        rect(x + 1, 1, 1, thickness - 2, tread ? '#97866b' : '#d2c3a0');
      }
      if (!tread) {
        for (const z of [3, thickness - 6]) {
          rect(1, z, width - 2, 3, P.brass[0]);
          rect(1, z, width - 2, 1, P.brass[3]);
        }
        for (let x = 5; x < width - 8; x += 24) {
          rect(x, 13, 13, thickness - 26, '#594f43');
          for (let z = 15; z < thickness - 13; z += 5) {
            rect(x + 1, z, 11, 3, '#302d2d');
            rect(x + 1, z, 11, 1, '#dbcca3');
          }
        }
      }
    });
  }

  // 深度越大，表面越靠近相机。每列只采样一次水平纹理坐标，近处的面逐像素挡住后方的机械。
  const color = hex => (0xff000000 | parseInt(hex.slice(5), 16) << 16 |
    parseInt(hex.slice(3, 5), 16) << 8 | parseInt(hex.slice(1, 3), 16)) >>> 0;
  const steel = P.iron.map(color), brass = P.brass.map(color), dark = P.dark.map(color);
  const glass = P.glass.map(color);
  const bronze = ['#282123', '#514436', '#968165', '#dbc99e', '#f8e6b8'].map(color);
  function renderCar(car, center, floorY, yaw, time) {
    const c = cos(yaw), s = sin(yaw);
    const px = (x, z) => center + x * c - z * s;
    const dz = (x, z) => x * s + z * c;
    const py = (x, y, z) => floorY + y + horizon * dz(x, z);
    const near = c < 0 ? -1 : 1;
    const isQuad = car.base[0].id === 'quad';
    let left = W, right = 0, top = H, bottom = 0;
    function put(x, y, d, value) {
      if (!(value >>> 24)) return;
      const index = y * W + x;
      if (d < depth[index]) return;
      left = min(left, x);
      right = max(right, x);
      top = min(top, y);
      bottom = max(bottom, y);
      if (x < 0 || x >= W || y < 0 || y >= H) return;
      pixels[index] = value;
      depth[index] = d;
    }

    // 将局部空间的竖直面逐列写入深度表，水平轴既可以是纵向，也可以是车宽方向。
    function wall(tex, x, y, z, u, v, height, crop = tex.width) {
      const a = px(x, z), b = px(u, v), d0 = dz(x, z), d1 = dz(u, v);
      // 远侧轮组遮光，朝右的表面背离左上方的入射光。
      const dim = z === v && z * near < 0 ? 0.53 : z === v ? 1 - s * 0.14 : 0.89 - c * 0.15;
      for (let column = ceil(min(a, b)); column < ceil(max(a, b)); column++) {
        const f = (column - a) / (b - a);
        const sample = min(crop - 1, floor(f * crop));
        const depthAt = d0 + (d1 - d0) * f;
        const row = round(floorY + y + horizon * depthAt);
        for (let i = 0; i < height; i++) {
          const value = tex.colors[i * tex.width + sample];
          if (!(value >>> 24)) continue;
          const lit = attenuate(value, dim);
          put(column, row + i, depthAt, lit);
        }
      }
    }

    // 俯视面逆投影回零件局部坐标，不用整车图片变形，也不会在正面变成一条线。
    function topFace(tex, x, y, z) {
      const u = x + tex.width, v = z + tex.height;
      const corners = [[x, z], [x, v], [u, z], [u, v]];
      const xs = corners.map(([a, b]) => px(a, b));
      const ys = corners.map(([a, b]) => py(a, y, b));
      const x0 = floor(min(...xs)), x1 = ceil(max(...xs)), y1 = ceil(max(...ys));
      for (let row = floor(min(...ys)); row <= y1; row++) {
        const d = (row - floorY - y) / horizon;
        for (let column = x0; column <= x1; column++) {
          const local = column - center;
          const i = floor(local * c + d * s - x), j = floor(-local * s + d * c - z);
          if (i >= 0 && i < tex.width && j >= 0 && j < tex.height) put(column, row, d, tex.colors[j * tex.width + i]);
        }
      }
    }

    // 活塞、炮管和箍环由有厚度的金属杆组成。投影轴缩短时端面仍有直径，深度按圆截面计算。
    function rod(a, b, radius, metal = steel) {
      const ax = px(a[0], a[2]), ay = py(...a), az = dz(a[0], a[2]);
      const dx = px(b[0], b[2]) - ax, dy = py(...b) - ay, dd = dz(b[0], b[2]) - az;
      const length2 = dx * dx + dy * dy;
      const x1 = ceil(max(ax, ax + dx) + radius), y1 = ceil(max(ay, ay + dy) + radius);
      for (let y = floor(min(ay, ay + dy) - radius); y <= y1; y++) {
        for (let x = floor(min(ax, ax + dx) - radius); x <= x1; x++) {
          const f = length2 ? clamp(((x - ax) * dx + (y - ay) * dy) / length2) : 0;
          const rx = x - ax - f * dx, ry = y - ay - f * dy;
          const q = radius * radius - rx * rx - ry * ry;
          if (q < 0) continue;
          const highlight = (0.45 * rx + ry) / radius;
          const index = q < 1.4 * radius ? 0 : highlight < -0.35 ? metal.length - 1 : highlight < 0.25 ? 2 : 1;
          put(x, y, az + dd * f + Math.sqrt(q), metal[index]);
        }
      }
    }
    function hub(point, radius, material = brass) {
      rod(point, point, radius, material);
    }
    function gun(x, y) {
      const tube = (a, b, r, material) => rod([x + a, y, 0], [x + b, y, 0], r, material);
      tube(33, 56, 5, steel);
      tube(35, 39, 7, brass);
      tube(44, 45, 5.5, dark);
      tube(47, 48, 6, brass);
      tube(54, 60, 7, steel);
      tube(54, 54, 7.5, bronze);
      // 炮口的圆形内膛正对镜头时完全展开，侧看时只露一条暗线。
      const tip = round(px(x + 65, 0)), centerY = round(py(x + 65, y, 0));
      for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
        const r = i * i / (s * s + 0.001) + j * j;
        if (r <= 36) put(tip + i, centerY + j, dz(x + 65, 0) + 3, r < 15 ? dark[0] : r < 25 ? steel[2] : steel[0]);
      }
    }

    // 两条履带的纵向位移分别等于旋转角乘以到旋转中心的有符号半径。每节承托的轮组独立运动。
    const travel = yaw * 34;
    // 脚掌和链节投下局部接触影，落地后最深，抬脚时随间距减淡。只作用于还没填入金属的地面。
    function contact(x, z, size, lift) {
      const a = round(px(x, z)), b = round(py(x, 0, z));
      for (let dy = -2; dy <= 2; dy++) {
        const half = size - 2 * abs(dy);
        for (let dx = -half; dx <= half; dx++) {
          const index = (b + dy) * W + a + dx;
          if (depth[index] !== -Infinity) continue;
          const value = pixels[index];
          const strength = min(0.9, 0.45 + lift / 16 + abs(dy) * 0.1);
          pixels[index] = attenuate(value, strength);
        }
      }
    }
    function tracks() {
      const front = car.length / 2;
      for (const sign of [-1, 1]) {
        const phase = -sign * travel;
        const z = sign * 34;
        for (let x = -front + 8; x <= front - 8; x += 8) contact(x, z, 6, 0);
        car.base.forEach((part, index) => {
          const section = index === 0 ? 'rear' : index === car.base.length - 1 ? 'front' : 'middle';
          const edge = z + near * 10;
          wall(sprite(part, time, phase, section), part.x, -48, edge, part.x + part.width, edge, 48);
        });
        topFace(roof(car.length, 20, phase), -front, -33, z - 10);
        wall(endPlate('track', 20, 31, -phase), front, -32, z - 10, front, z + 10, 31);
      }
      // 前梁和悬挂藏在履带内侧，正面能看到左右两条链中间的传动轴。
      topFace(roof(46, 48), frontOfBody, -42, -24);
      wall(endPlate('cross', 48, 19), front - 2, -42, -24, front - 2, 24, 19);
      rod([frontOfBody - 5, -19, -34], [frontOfBody - 5, -19, 34], 4);
      for (const z of [-20, 20]) hub([frontOfBody - 5, -19, z], 6);
    }

    let lift = 0;
    function walker() {
      const part = car.base[0];
      // 半圈恰好走三个完整周期。承重半周期内 foot.x 随弧长等速减小，
      // 因而局部反转角恰好抵消车身的偏航，已落地的脚在世界坐标中不滑动。
      const stride = PI * 46 / 12, distance = yaw * 46;
      // 在侧面和正面停靠前先收脚，停住时四脚同时着地。
      const poses = SA.Dyn.quadStep(distance, min(1, s * 5, abs(c) * 5), stride);
      const feet = [poses.nearRear, poses.nearFront, poses.farRear, poses.farFront];
      const shell = sprite(part, time);
      wall(shell, -48, -48, near * 27, 48, near * 27, 48);
      topFace(roof(96, 54), -48, -47, -27);
      wall(endPlate('shell', 54, 18, 0, true), 47, -47, -27, 47, 27, 18);
      for (const [i, foot] of feet.entries()) {
        const dir = i % 2 ? 1 : -1, side = i < 2 ? 1 : -1;
        // 前后脚有不同横向行程，转身时两侧朝相反方向蹬地，脚掌抬起才反向回收。
        const root = [dir * 26, -38, side * 28];
        const turn = foot.x / 46;
        const end = [dir * 46 * cos(turn) - side * 39 * sin(turn), -5 - foot.lift,
          side * 39 * cos(turn) + dir * 46 * sin(turn)];
        contact(end[0], end[2], 10, foot.lift);
        const point = (f, offset = 0) => root.map((value, k) => value + f * (end[k] - value) + (k === 2 ? offset : 0));
        lift = max(lift, foot.lift);
        for (const offset of [-3, 3]) rod(point(0.42, offset), point(1, offset), 2.5);
        rod(point(0.74), point(0.84), 4, bronze);
        rod(root, point(0.57), 6, bronze);
        for (const f of [0.12, 0.43, 0.56]) hub(point(f), 7, f === 0.56 ? steel : brass);
        hub(root, 8, steel);
        hub(point(0, side * 6), 4);
        rod([end[0] - 6, end[1] + 1, end[2]], [end[0] + 6, end[1] + 1, end[2]], 4, dark);
        rod([end[0], end[1] + 2, end[2] - 5], [end[0], end[1] + 2, end[2] + 5], 3);
      }
    }

    const frontOfBody = max(...car.parts.filter(row => !car.base.includes(row)).map(part => part.x + part.width));
    if (car.base[0].id === 'track') tracks();
    else walker();
    for (const part of car.parts) {
      if (car.base.includes(part)) continue;
      const { x, y, width, height, id } = part;
      const cannon = id === 'cannon_m';
      const length = cannon ? 34 : width;
      const radius = part.side ? 34 : id === 'cockpit' ? 25 : id === 'plate' ? 28 : 27;
      const z = part.side ? 34 : radius * near;
      wall(sprite(part, time), x, y, z, x + length, z, height, length);
      if (part.side) {
        wall(endPlate(id, 8, height), x + length, y, 26, x + length, 34, height);
      } else {
        wall(endPlate(id, radius * 2, height, 0, isQuad), x + length, y, -radius, x + length, radius, height);
        topFace(roof(length, radius * 2), x, y, -radius);
      }
      if (cannon) gun(x, y + 13);
      if (id === 'armor_heavy') {
        // 防护罩外的一对玻璃检查灯有独立灯座，正面能看到两盏，斜向时由装甲遮住远灯。
        for (const side of [-1, 1]) {
          const zLamp = side * 22;
          hub([x + width, y + 25, zLamp], 6, bronze);
          hub([x + width + 3, y + 25, zLamp], 4.5, brass);
          hub([x + width + 5, y + 25, zLamp], 3.5, glass);
        }
      }
    }
    // 后部泄压总管从锅炉外侧向上引出，管帽和阀圈随车体一起投影。
    const pipe = isQuad ? -46 : -72;
    for (const sign of [-1, 1]) {
      const z = sign * 22, chimneyX = round(px(pipe, z)), chimneyY = round(py(pipe, -160, z));
      const chimneyZ = dz(pipe, z);
      // 竖直管帽的口沿、内壁与束环。端口不当作球头，管身按圆截面的深度逐列遮挡。
      for (let i = 0; i <= 78; i++) {
        const ring = i < 5 || (i + 6) % 24 < 4;
        const r = ring ? 6 : 4;
        const metal = ring ? bronze : steel;
        for (let dx = -r; dx <= r; dx++) {
          const offset = Math.sqrt(r * r - dx * dx);
          const shade = abs(dx) === r ? 0 : dx < -1 ? 3 : dx <= 1 ? 2 : 1;
          const value = i === 0 ? dark[0] : i === 1 || i === 5 ? brass[2] : metal[shade];
          put(chimneyX + dx, chimneyY + i + round(offset * horizon), chimneyZ + offset, value);
        }
      }
      // 每根管各自排出几缕渐散的蒸汽。抖动只由本页时钟和管位决定。
      for (let i = 0; i < 6; i++) {
        const age = (time * 0.8 + i / 6 + sign * 0.07 + 1) % 1;
        const ax = round(chimneyX - 15 * age + 3 * sin(11 * age + sign));
        const ay = round(chimneyY - 2 - 29 * age);
        const r = round(2 + age * 6);
        for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
          if (a * a + b * b > r * r || ((a * 3 + b * 7 + i) & 7) < age * 8) continue;
          const at = (ay + b) * W + ax + a;
          if (depth[at] > chimneyZ || at < 0 || at >= pixels.length) continue;
          pixels[at] = 0xff000000 | ((pixels[at] & 0xfefefe) >>> 1) + 0x68696b;
        }
      }
    }
    return { nose: 65 * c, span: right - left, ...(isQuad ? { lift } : { left: travel, right: -travel }),
      inside: left > 0 && right < W && top > 0 && bottom < H };
  }

  // 远景、带拱窗的厂房和铸铁试车道只在视口变更时绘制。固定纹理种子使不同朝向能逐像素比较。
  function yard() {
    const scene = canvasOf(W, H);
    const g = scene.getContext('2d');
    const { rect, line, disc } = pen(g);
    let seed = 3725;
    const rand = n => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return floor(seed / 4294967296 * n);
    };
    const skyline = round(H * (narrow ? 0.25 : 0.49));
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
    depth = new Float32Array(W * H);
    return new Uint32Array(scene.data.buffer);
  }
  let background = resize();

  function draw(seconds) {
    depth.fill(-Infinity);
    pixels.set(background);
    // 六秒完成一趟，首尾短暂停靠。反程倒转左右链板，脚步和履带不依赖绘制帧率。
    const elapsed = 6 - abs(seconds % 12 - 6);
    const quarter = value => PI * (1 - cos(PI * clamp((value - 0.4) / 2.35))) / 4;
    const angle = elapsed <= 3 ? quarter(elapsed) : PI - quarter(6 - elapsed);
    const spots = narrow ? [[0.5, 0.46], [0.5, 0.86]] : [[0.28, 0.78], [0.745, 0.78]];
    const samples = vehicles.map((car, index) => {
      const yaw = index ? PI - angle : angle;
      const [u, v] = spots[index];
      const cx = round(W * u), cy = round(H * v);
      shadow(cx, cy, yaw, car.length);
      return renderCar(car, cx, cy, yaw, seconds);
    });
    screen.putImageData(picture, 0, 0);
    return samples;
  }

  // 固定时间入口只供本页截图脚本。正常打开自动播放，窗口变化时重新取景。
  window.TurnLab = { draw };
  const still = new URLSearchParams(location.search).has('still');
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
