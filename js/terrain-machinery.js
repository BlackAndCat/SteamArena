// 战斗层机械与地表反馈。绘制只读本局实体、时钟和可见区，动画不参与战斗模拟。
window.SA = window.SA || {};
SA.TerrainMachinery = (() => {
  const round = Math.round, tau = Math.PI * 2, sin = Math.sin, cos = Math.cos;
  const steel = ['#111720', '#202733', '#33404a', '#55616a', '#889087', '#c0b593'];
  const brass = ['#312126', '#60382c', '#935730', '#b47c3f', '#dca957', '#ffe1a0'];
  const rust = ['#20191e', '#42252a', '#67322d', '#975034', '#c57a49', '#ffcb76'];
  // 铆接、滑轮和钢缆按整数像素逐行画。使用同一支画笔绘制固定支架、运动件与落地残骸。
  function pen(g) {
    function box(x, y, w, h, c) {
      g.fillStyle = c; g.fillRect(round(x), round(y), round(w), round(h));
    }
    function oval(x, y, w, h, c) {
      h = Math.max(1, round(h));
      for (let i = -h; i <= h; i++) {
        const u = round(w * Math.sqrt(1 - i * i / (h * h)));
        box(x - u, y + i, u * 2 + 1, 1, c);
      }
    }
    function rod(x, y, X, Y, w, c) {
      const a = X - x, b = Y - y, n = Math.max(1, Math.ceil(Math.max(Math.abs(a), Math.abs(b))));
      if (a === 0) return box(x - w / 2, Math.min(y, Y), w, Math.abs(b) + 1, c);
      if (b === 0) return box(Math.min(x, X), y - w / 2, Math.abs(a) + 1, w, c);
      g.fillStyle = c;
      for (let i = 0; i <= n; i++) g.fillRect(round(x + a * i / n - (w - 1) / 2), round(y + b * i / n - (w - 1) / 2), w, w);
    }
    function beam(x, y, X, Y, w, p = steel) {
      rod(x, y, X, Y, w, p[0]); rod(x, y, X, Y, Math.max(1, w - 3), p[2]);
      const dx = Math.abs(Y - y) > Math.abs(X - x) ? 1 - w / 2 : 0;
      const dy = dx ? 0 : 1 - w / 2;
      rod(x + dx, y + dy, X + dx, Y + dy, 1, p[4]);
    }
    function bolt(x, y, p = brass) {
      box(x - 2, y - 2, 5, 6, p[0]); box(x - 1, y - 1, 3, 3, p[3]); box(x - 1, y - 1, 2, 1, p[5]);
    }
    function plate(x, y, w, h, p = steel) {
      box(x, y, w, h, p[0]); box(x + 1, y + 1, w - 3, h - 4, p[2]);
      box(x + 1, y + 1, w - 3, 2, p[4]); box(x + 1, y + 2, 2, h - 5, p[3]);
      if (w >= 16 && h >= 9) for (let u = 5; u < w - 3; u += 18) {
        bolt(x + u, y + 5, p);
        if (h > 23) bolt(x + u, y + h - 7, p);
      }
    }
    function wheel(x, y, r, a, p = brass, teeth = 0) {
      if (teeth) for (let i = 0; i < teeth; i++) {
        const u = a + i * tau / teeth, v = r * Math.PI / teeth;
        box(x + r * cos(u) - v / 2, y + r * sin(u) - v / 2, v, v, p[1]);
      }
      for (const [m, c] of [[1, 0], [0.94, 4], [0.85, 2], [0.7, 0]]) oval(x, y, r * m, r * m, p[c]);
      for (let i = 0; i < 8; i++) {
        const u = a + i * tau / 8;
        rod(x, y, x + r * cos(u) * 0.81, y + r * sin(u) * 0.81, Math.ceil(r / 7), p[3]);
      }
      oval(x, y, r * 0.31, r * 0.31, p[1]); bolt(x, y, p);
    }
    function chain(x, y, end) {
      if (end <= y) return;
      rod(x, y, x, end, 5, steel[0]);
      for (let v = y; v < end - 7; v += 12) {
        box(x - 4, v, 8, 9, steel[0]); box(x - 3, v + 1, 6, 6, steel[3]);
        box(x - 1, v + 2, 2, 5, steel[0]); box(x - 3, v + 1, 5, 1, steel[5]);
        box(x - 1, v + 6, 2, 6, steel[4]);
      }
    }
    return { g, box, oval, rod, beam, bolt, plate, wheel, chain };
  }

  // 相同的十个烟团随喷口时钟周而复始。近车的蒸汽保留透明度，履带和射击点仍可辨认。
  function plume(a, x, y, t, height, spread, wind = 0, col = '#f4edd9', count = 11) {
    const alpha = a.g.globalAlpha;
    for (let i = 0; i < count; i++) {
      const u = (i / count + t * 0.83) % 1, h = u * height, w = 2 + u * spread;
      const dx = sin(i * 13.6 + t * 2.1) * w * 0.74 + u * wind;
      a.g.globalAlpha = alpha * (1 - u) * 0.48;
      a.oval(x + dx, y - h, w, w * 0.73, col);
    }
    a.g.globalAlpha = alpha;
  }
  // 静止闸门的数千次描点只做一次。闸板行程、预警白汽及地脚标高变化时立即重画。
  // 每个机关至多保留一张贴图，整数世界坐标下烘焙，镜头缩放不进入键。
  const gateImages = new WeakMap();
  function drawGate(g, a, entry, t, ter) {
    if (entry.warn || entry.down > 0 && entry.down < 1) return gate(a, entry, t, ter);
    const cap = entry.pieces.at(-1), curtain = entry.shutter, revision = ter.damage?.revision;
    let img = gateImages.get(entry);
    if (!img || img.down !== entry.down || img.y !== cap.y0 || img.edge !== curtain.y0 || img.revision !== revision) {
      const half = (cap.x1 - cap.x0) / 2, x = Math.floor(entry.x - half - 68);
      const y = Math.floor(Math.min(cap.rest - cap.height - 164, curtain.y0 - 4));
      const bottom = Math.max(cap.y1, ter.at(entry.x - half - 23), ter.at(entry.x + half + 23),
        ter.at(entry.x - half - 47), ter.at(entry.x + half + 47));
      const cv = document.createElement('canvas');
      cv.width = Math.ceil(2 * half + 138); cv.height = Math.ceil(bottom - y + 12);
      const ctx = cv.getContext('2d');
      ctx.translate(-x, -y);
      gate(pen(ctx), entry, t, ter);
      img = { cv, x, top: y, down: entry.down, y: cap.y0, edge: curtain.y0, revision };
      gateImages.set(entry, img);
    }
    g.drawImage(img.cv, img.x, img.top);
  }
  function gate(a, gate, t, ter) {
    const { x, pieces, warn, travel } = gate;
    const cap = pieces.at(-1), top = cap.rest - cap.height, width = (cap.x1 - cap.x0) / 2;
    const curtain = gate.shutter;
    // 卷扬场有整座机房。独立建在路面的闸门由两脚承托，后方钢架不额外占用射界。
    if (ter.id !== 'hoist') {
      for (const d of [-1, 1]) {
        const u = x + d * (width + 23), y = ter.at(u);
        a.beam(u, y, u, top - 139, 31);
        a.beam(u, top - 38, x + d * 41, top - 124, 9, rust);
        a.plate(u - 27, y - 33, 54, 37);
        a.plate(u - 23, top - 72, 46, 57, rust);
        for (let v = top - 5; v < y - 45; v += 58) a.plate(u - 19, v, 38, 12);
        a.wheel(u, top - 55, 29, d * gate.down * 3.3, brass, 16);
      }
      a.plate(x - width - 55, top - 148, 2 * width + 110, 33);
      a.beam(x - width - 43, top - 152, x + width + 43, top - 152, 9, brass);
    }
    for (let v = cap.y0; v > curtain.y0; v -= 29) {
      const h = Math.min(29, v - curtain.y0);
      if (h > 5) a.plate(curtain.x0, v - h, curtain.x1 - curtain.x0, h);
      if (h > 14) a.box(curtain.x0 + 6, v - h + 10, curtain.x1 - curtain.x0 - 12, 2, brass[2]);
    }
    for (const side of [-1, 1]) {
      const X = x + side * (width - 24);
      // 路肩卸压管与上机房共用阀时。近景镜头裁去机房时，车手仍能看到两侧同步排汽。
      const v = X + side * 71, y = ter.at(v);
      a.beam(v, y + 2, v, y - 26, 12);
      a.plate(v - 12, y - 9, 24, 9, rust);
      a.beam(v, y - 24, v + side * 10, y - 29, 9, brass);
      a.wheel(v, y - 16, 7, gate.down * 2, rust);
      if (warn) plume(a, v + side * 10, y - 32, t, 99, 22, side * 42, '#fff8e5', 19);
      a.beam(X, top - 118, X, cap.y0, 13);
      a.plate(X - 11, top - 99, 22, 83, brass);
      a.chain(X - 17 * side, top - 57, cap.y0 + 3);
      a.wheel(X - 17 * side, top - 55, 18, side * gate.down * travel / 18);
      a.plate(X - 20, cap.y0 - 8, 33, 10, rust);
      if (warn) {
        a.oval(X, top - 28, 5, 5, sin(t * 22) < 0 ? '#ba4c2d' : '#ffd281');
        plume(a, X, top - 19, t, 63, 19, side * 55);
      }
    }
  }
  function wire(a, z, t, ter) {
    const { x0, x1 } = z;
    for (const x of [x0 + 4, x1 - 6]) a.beam(x, ter.at(x), x + 3, ter.at(x) - 21, 5, rust);
    for (let i = 0; i < 2; i++) {
      let Y;
      for (let x = round(x0); x < x1; x++) {
        const y = ter.at(x) - 10 + 7 * sin((x - x0) * 0.32 + Math.PI * i);
        a.box(x, y, 1, 2, steel[0]);
        if (x % 3) a.box(x, y, 1, 1, steel[5]);
        if (x % 9 === i * 5) a.rod(x - 2, y + 3, x + 2, y - 3, 1, steel[1]);
        if (Y && Y < y) a.box(x, y - 1, 1, 2, steel[4]);
        Y = y;
      }
    }
  }
  // 合流处只沿实际水面铺一层水色。图纸的自然池仍在规则里升降，不能再单独叠画一遍。
  // 每段等高的水面和河床合并成一笔，整条坡只裁一次。干地不进路径，渠间高台不会染色。
  const floodInk = {
    channel: ['#28546a', '#397486', '#508995', '#16667748', '#91d7d6', '#d2f9e9'],
    pumphouse: ['#273c3b', '#405c52', '#60755d', '#38696055', '#bbc292', '#ffe9b1'],
    dover: ['#213541', '#315361', '#557b82', '#204c6099', '#92bbbb', '#fffce1'],
  };
  function floodLine(a, ter, water, t, left, right, front) {
    const { g, box } = a;
    const ink = floodInk[ter.id];
    const end = Math.ceil(right);
    let start = Math.floor(left), y = null, bed = 0;
    // 裁切也供下游的轮迹与气泡使用。水下反光和水上飞沫分别在裁切内外绘制。
    for (let x = start; x <= end; x++) {
      const level = x === end ? null : water.surfaceAt(x);
      const top = level == null ? null : round(level);
      const floor = top == null ? 0 : round(ter.at(x));
      if (top === y && floor === bed) continue;
      if (y != null && bed > y) {
        const w = x - start, h = bed - y;
        g.rect(start, y, w, h);
        if (front) {
          box(start, y, w, h, ink[3]);
          box(start, y, w, Math.min(2, h), ink[4]);
        } else {
          box(start, y, w, h, ink[0]);
          box(start, y, w, Math.min(50, h), ink[1]);
          box(start, y, w, Math.min(12, h), ink[2]);
        }
      }
      start = x;
      y = top;
      bed = floor;
    }
    g.clip();
    // 反射带锁在灯窗和地面上。折光随水位和时间变化，不随镜头移动而换相。
    if (!front && ter.id === 'channel') {
      for (const site of ter.works.flood.sites) {
        if (site.piece || site.x < left - 100 || site.x > right + 100) continue;
        const level = water.surfaceAt(site.x);
        if (level == null) continue;
        for (let i = 0; i < 9; i++) {
          const w = site.radius * (0.95 - i * 0.08);
          const drift = 9 * sin(2.6 * t + 2.3 * i + site.x);
          box(site.x + drift - w / 2, level + 3 + 6 * i, w, 5, '#71b9c136');
        }
      }
    }
    const step = front ? 23 : 41;
    for (let x = Math.floor(left / step) * step; x < right; x += step) {
      const level = water.surfaceAt(x);
      if (level == null) continue;
      const k = sin(t * 1.7 + x * 0.63);
      if (front) {
        box(x + k * 4, level, 10 + k * 9, 1, ink[5]);
        box(x - 8 + k * 7, level + 4 + k * 2, 8 + 6 * k, 1, ink[5] + '82');
      } else {
        for (let i = 0; i < 5; i++) {
          const u = sin(t * 1.4 + x + i * 2.49);
          const w = (33 + k * 13 + u * 17) * (1 - i / 7);
          const v = level + 2 + i * (5 + i) + u * 2;
          box(x + u * 9 - w / 2, v, w, 4 + i, ink[5] + '25');
          box(x + w / 2, v + 4, w * 0.81, 5 + i, '#1428322e');
        }
      }
    }
  }

  // 沿实际沟底裁出水面。倒影在车后，近处透明水色只覆盖没入水下的部分，中央露出水面的砾脊自然分开两滩。
  function waterline(a, ter, water, t, left, right, front) {
    const { g, box, oval } = a;
    const brackish = ter.id === 'ford' || ter.id === 'salient' || ter.id === 'railway' || ter.id === 'pumphouse', cave = ter.id === 'karst';
    const pools = water.surge ? [{ x0: left, x1: right, y: 0 }] : water.pools;
    for (const p of pools) {
      const l = Math.max(p.x0, left), r = Math.min(p.x1, right), y = round(p.y);
      if (l >= r) continue;
      // 拱下的倒影由港口自己画。车轮激起的水纹仍只落在本帧实际没入水中的桥口。
      const harbor = ter.id === 'cutwater' && ter.damage && SA.TerrainFinish;
      if (harbor) {
        SA.TerrainFinish.harbor(a, ter, p, t, front);
        if (!front || !water.wakes.length) continue;
      }
      const h = Math.max(1, ter.shotBottom - y);
      g.save();
      g.beginPath();
      if (!water.surge && ter.id === 'pumphouse') {
        // 两渠之间是干的高台。水色和余波按砖沿同一列的标高止笔，免得斜线的半透明边盖住压顶。
        const end = Math.ceil(r);
        let bed = y - 1;
        for (let x = Math.floor(l); x <= end; x++) {
          const v = x === end ? y : round(ter.at(x)), edge = v > y ? v : y - 1;
          if (edge === bed) continue;
          if (bed > y) g.lineTo(x, bed);
          else g.moveTo(x, y - 1);
          g.lineTo(x, edge);
          if (edge < y) g.closePath();
          bed = edge;
        }
      } else if (!water.surge) {
        g.moveTo(l, ter.at(l));
        for (const point of ter.points) if (point.x > l && point.x < r) g.lineTo(point.x, point.y);
        g.lineTo(r, ter.at(r)); g.lineTo(r, y - 1); g.lineTo(l, y - 1); g.closePath(); g.clip();
        // 同一条路径伸到水面以上时，额外的矩形防止把山脊也染成水色。
        g.beginPath(); g.rect(l, y - 1, r - l, h);
      }
      if (!water.surge) g.clip();
      if (ter.id === 'railway') SA.TerrainHalls.railFront(a, ter, p, y, front);
      if (water.surge) {
        floodLine(a, ter, water, t, l, r, front);
      } else if (ter.id === 'channel') {
        // 舷窗外的海在远处。舱内积水只在实际洼地形成一条亮沿，车轮和没入水中的闸脚仍可辨认。
        if (!front) {
          box(l, y, r - l, h, '#2b596c');
          box(l, y, r - l, 48, '#326e80');
          box(l, y, r - l, 13, '#508995');
          // 窗光只投在后层，越深越短。各处反光随同一水面起伏，不横穿车体。
          for (const site of ter.works.flood.sites) {
            const radius = site.radius ?? 79;
            if (site.piece || site.x < l - radius || site.x > r + radius) continue;
            for (let i = 0; i < 13; i++) {
              const a = sin(t * 2.6 + i * 2.3 + site.x), b = cos(t * 1.2 + i * 1.3);
              const w = radius * (1.06 - 0.06 * i + 0.2 * b);
              box(site.x + 9 * a - w / 2, y + 3 + 6 * i, w, 6, i < 5 ? '#71b9c12b' : '#508b981f');
              box(site.x - 38 + 37 * b, y + 4 + 6 * i, 17 + a * 13, 2, '#7ecbd021');
            }
          }
        } else {
          box(l, y, r - l, h, '#16667738');
          box(l, y + 54, r - l, h, '#071e3014');
          box(l, y, r - l, 2, '#84ccce');
          for (let x = Math.floor(l / 47) * 47; x < r; x += 47) {
            const k = sin(t * 1.9 + x * 1.17);
            box(x + k * 6, y - 1, 23 + k * 13, 2, '#d2f9e9');
            box(x + 12 - k * 8, y + 5 + 2 * k, 13 + k * 7, 1, '#8dd2d692');
          }
        }
      } else if (ter.id === 'pumphouse') {
        // 两道砖渠共用实水位。高窗倒影留在车后，越深越碎，前层只留一条明亮的水边。
        if (!front) {
          box(l, y, r - l, h, '#233337');
          for (const [d, c] of [[97,'#2d4140'],[68,'#35504b'],[46,'#405c52'],[25,'#4b685b'],[9,'#60755d']])
            box(l, y, r - l, d, c);
          for (let x = Math.floor(l / 97) * 97 - 97; x < r + 61; x += 97) {
            const k = sin(x * 3.12), mid = x + k * 19, phase = t * 1.42 + x;
            for (let j = 0; j < 6; j++) {
              const v = sin(phase + j * 2.49), w = (51 + k * 13 + v * 21) * (1 - j / 8);
              const top = y + 2 + j * (6 + j) + round(2 * v);
              box(mid + 6 * v - w / 2, top, w, 3 + j, j < 3 ? '#e6c4742b' : '#e2b77316');
              box(mid + w / 2 + v * 11, top + 4, w * .83, 5 + j, '#14283221');
            }
          }
        } else {
          box(l, y, r - l, h, '#38696055');
          box(l, y, r - l, 2, '#bbc292');
          for (let x = Math.floor(l / 54) * 54 - 54; x < r + 14; x += 54) {
            const k = sin(x * 19.3 + 1.78 * t), v = cos(x * 3.31 - 1.32 * t);
            box(x + 8 * v, y - 1, 21 + 15 * k, 2, '#ffe9b1');
            box(x + 16 - 10 * k, y + 5 + v * 2, 9 + v * 7, 1, '#ffe4a666');
            box(x + 6 + 8 * v, y + 13 + k * 4, 11 + v * 10, 2, '#b0bf9140');
          }
        }
      } else if (!front) {
        const color = brackish ? ['#7b8771','#535e50','#353f38','#262d2b']
          : cave ? ['#44787b','#254758','#20313d','#161d2a'] : ['#557b82','#315361','#213541','#131d29'];
        box(l, y, r - l, h, color[3]);
        for (const [d, i] of [[95,2],[45,1],[15,0]]) box(l, y, r - l, d, color[i]);
        for (let x = Math.floor(l / 9) * 9; x < r; x += 9) {
          const k = sin(x * 7.743), rise = 14 + 12 * sin(x / 29 + t * 0.46);
          for (let j = 0; j < 3; j++) box(x + sin(t + j + k) * 4, y + 3 + j * 7, 9, rise * (0.5 + j * 0.38),
            k < -0.23 ? '#15252e32' : '#dfd5a41c');
        }
      } else if (!harbor) {
        box(l, y, r - l, h, brackish ? '#504d3691' : '#204c6099');
        box(l, y + 49, r - l, h, '#111d2c66');
        box(l, y, r - l, 2, brackish ? '#bbb385' : '#92bbbb');
        for (let x = Math.floor(l / 21) * 21; x < r; x += 21) {
          const k = 0.5 + 0.5 * sin(x * 51.13 + t * 1.67);
          box(x, y - 1 + k, 3 + k * 17, 1, '#ffedc1');
          box(x + 7 * sin(t + x), y + 3 + 11 * k, 3 + 11 * k, 1, '#ffeab980');
          box(x - k * 6, y + 17 + k * 24, 14 * k, 2, '#0d162540');
        }
      }
      // 退波只记入水的横坐标。水面随潮汐升降，波纹和气泡沿用河床裁切，不能停在旧潮线上。
      if (front) for (const w of water.wakes) {
        const k = (t - w.at) / 1.25;
        if (k < 0 || k >= 1 || w.x < p.x0 || w.x > p.x1) continue;
        const surface = water.surge ? water.surfaceAt(w.x) : y;
        if (surface == null) continue;
        g.globalAlpha = 1 - k;
        const spread = k * (w.sunk ? 53 : 29), width = 3 + 12 * k;
        box(w.x - w.dir * spread - width / 2, surface + 1, width, 1, '#fcf1c2');
        box(w.x + w.dir * spread * 0.64 - width * 0.36, surface + 4, width * 0.72, 1, '#fcf1c2');
        if (w.sunk) for (let i = 1; i <= 7; i++) {
          const d = (i * 0.37 + k * 1.8) % 1, v = surface + 4 + 78 * (1 - d), x = w.x + 32 * sin(i + k * 4);
          const radius = i % 3 === 0 ? 2 : 3;
          oval(x, v, radius, radius, '#9ecbd1'); oval(x, v + 1, radius - 1, radius - 1, '#305163');
        }
      }
      g.restore();
      // 已离水的飞珠继续从起浪时的高度飞出。潮头追上或落到岸上时结束，不受水下遮罩限制。
      if (front) for (const w of water.wakes) {
        const k = (t - w.at) / 1.25;
        if (k < 0 || k >= 0.39 || w.x < p.x0 || w.x > p.x1) continue;
        for (let i = 1; i <= (w.sunk ? 9 : 5); i++) {
          const u = k * 2.6 + i * 0.035;
          if (u >= 1) break;
          const x = w.x + w.dir * w.size * (sin(i * 3.8) * 9 + u * 32);
          const v = round(w.y - 4 * u * (1 - u) * w.size * (10 + i));
          const surface = water.surge ? water.surfaceAt(x) ?? Infinity : y;
          const h = Math.min(2 + 3 * u, surface - v, round(ter.at(x)) - v);
          if (h > 0) box(x, v, i % 3 ? 2 : 4, h, brackish ? '#ead8a8' : '#acdcdb');
        }
      }
    }
  }

  // 拒马三根工字轨共用一块铆钉腹板，废料坑则露出参差的卷边和锯齿。
  function scrap(a, z, ter) {
    const { x0, x1, x } = z, y = ter.at(x);
    if (z.kind === 'hedgehog') {
      for (const d of [-1, 1]) a.beam(x + 21 * d, y - 41, x - 19 * d, ter.at(x - 19 * d), 9, rust);
      a.beam(x + 24, y - 15, x - 22, y - 23, 8);
      a.plate(x - 9, y - 30, 18, 17, rust); a.bolt(x + 3, y - 20);
    } else {
      for (let i = x0 + 5; i < x1 - 3; i += 6) {
        const d = sin(i * 0.88), h = ter.at(i);
        a.beam(i, h, i + 6 * d, h - 15 - 8 * d, 5, d > 0 ? steel : rust);
        a.rod(i + d * 6, h - 13 - 8 * d, i + d * 6 - 2, h - 18 - 8 * d, 1, steel[5]);
      }
      a.wheel(x, y - 8, 10, 1, rust, 8);
    }
  }
  // 碎料和枯草都只挡住接地点几像素。远近两层颗粒沿镜头边界循环，不读随机流，也不参与弹道。
  function verge(a, ter, cam, t, front) {
    const id = ter.id, { box, rod } = a, at = ter.at;
    const snow = id === 'floe', cold = id === 'cutwater', war = id === 'salient', marsh = id === 'ford';
    if (front && (marsh || war || cold)) {
      const origin = Math.floor(cam.x / 107) * 107;
      for (let base = origin; base < cam.x + cam.w + 75; base += 107) {
        const x = base + 24 * sin(base * 1.4);
        if (ter.works.water.depth(x) > 6 || Math.abs(ter.segment(x).slope) > 0.6) continue;
        if (marsh) {
          for (let j = 0; j < 12; j++) {
            const X = x + 3 * j, y = at(X), h = 8 + 15 * (0.5 + 0.5 * sin(X * 32)), d = 6 * sin(t * 1.8 + X * 0.03);
            rod(X, y + 6, X + d, y - h, 1, j % 2 ? '#51482b' : '#393c26');
            rod(X, y + 3, X + d - j, y - h * 0.64, 1, '#656032');
            if (j % 4 === 0) rod(X + d, y - h, X + d + 1, y - h - 6, 2, '#c2a452');
          }
        } else if (war) {
          for (let j = 0; j < 6; j++) {
            const X = x + j * 5 + 8 * sin(j * 3.3), y = at(X) + 2 + j % 3;
            rod(X, y, X + 7, y - j % 4, 3, '#31241b'); rod(X, y - 1, X + 6, y - j % 4 - 1, 1, '#bb8842');
            box(X + 6, y - j % 4 - 2, 2, 2, '#e7bd6a');
          }
        } else if (cold && base % 3 === 0) {
          const y = at(x); a.plate(x - 10, y, 20, 9); a.chain(x, y + 7, y + 53);
        }
      }
    }
    if (war && !front) for (const gap of ter.gaps) {
      for (const [x, d] of [[gap.left, -1], [gap.right, 1]]) {
        const y = at(x);
        for (let i = 0; i < 3; i++) {
          const u = x + d * i * 9;
          a.beam(u, y + 27, u - d * 2, y - 6 - 3 * sin(u), 8, rust);
          box(u - 2, y + 3, 3, 3, steel[1]); box(u - 1, y + 3, 1, 1, steel[5]);
        }
        rod(x - d * 2, y - 6, x + d * 22, y - 8, 4, '#77523a');
      }
    }
    if ((id === 'karst' || id === 'channel') && !front) {
      for (let x = Math.floor(cam.x / 103) * 103; x < cam.x + cam.w; x += 103) {
        const roof = -ter.vault.at(x), end = at(x) - ter.works.water.depth(x), u = (t * 0.54 + 1 + sin(x)) % 1;
        const y = roof + u * u * (end - roof);
        if (u < 0.95) box(x, y, 1, 2 + u * 6, '#b6ddd798');
        else box(x - 5, end - 2, 10, 1, '#d6ebddab');
      }
    }
    if (!snow && !war && !cold) return;
    const n = front ? 39 : 96, scale = front ? 1.42 : 0.72;
    const w = cam.w + 40, h = cam.h + 44, drift = snow ? 39 : cold ? 80 : 28;
    for (let i = 0; i < n; i++) {
      const X = i * 147.23 + t * drift * scale + 12 * sin(t * 1.7 + i) - cam.x * scale;
      const Y = i * i * 29.86 + t * (snow ? 61 : cold ? -4 : 28) * scale - cam.y * scale;
      const x = cam.x + (X % w + w) % w - 21, y = cam.y + (Y % h + h) % h - 22;
      if (cold) box(x, y, 11 + 9 * sin(i), 1, '#eff7ed4e');
      else box(x, y, scale * 1.7, scale * 1.4, snow ? '#ffffede0' : i % 2 ? '#18151ea0' : '#d3b39b77');
    }
  }
  // 危岩摇动、下落、落成掩体共用一张断面。崩角只削去边角，底边仍压在真实支点上。
  // 冷青岩沿斜节理裂开，白垩的暖白外壳下留一道夹层和几枚深色燧石。
  const chalk = ['#474e4e', '#747f7d', '#afb4a7', '#dcdac3', '#fff2cd'];
  const basalt = ['#101f2c', '#263746', '#425565', '#687e83', '#a5b6a0'];
  function boulder({ box }, kind, x, y, w, h) {
    const pale = kind === 'chalk', c = pale ? chalk : basalt;
    for (let j = 0; j < h; j++) {
      const u = j / h;
      // 下沿两处崩角留下窄腹，正压石心的承重点。左右斜面不再露出一整段水平底座。
      const notch = pale ? Math.max(0, 2 - Math.abs(j - 23)) : Math.max(0, Math.min(4, j - 7, 17 - j));
      const l = notch + round(w * Math.max(0, 0.32 - u * 1.1, (u - 0.65) * 0.44, (u - 0.84) * 2.3));
      const r = w - round(w * Math.max(0, 0.44 - u * 2.3, 0.14 - u * 0.24, (u - 0.72) * 0.92, (u - 0.9) * 4.4));
      const seam = round(w * (0.56 - u * 0.23)) + (u < 0.34 ? 0 : u < 0.5 ? 4 : 2);
      box(x + l, y + j, r - l, 1, c[0]);
      if (!j || j === h - 1) continue;
      const edge = l + 1, end = r - 1;
      box(x + edge, y + j, end - edge, 1, c[1]);
      if (j >= h - 2) continue;
      const shoulder = Math.min(end, round(w * (u < 0.48 ? 0.82 - u * 0.38 : 0.79 - u * 0.12)));
      box(x + edge, y + j, shoulder - edge, 1, c[2]);
      box(x + edge, y + j, seam - edge, 1, c[3]);
      if (j < 4 || l > 0 && u < 0.26) box(x + edge, y + j, j < 4 ? shoulder - edge : 3, 1, c[4]);
      if (u > 0.08 && u < 0.71) box(x + seam, y + j, u < 0.5 ? 2 : 1, 1, c[1]);
    }
    if (pale) {
      box(x + 4, y + 23, 7, 2, c[1]); box(x + 10, y + 22, 4, 2, c[2]);
      box(x + 17, y + 21, 3, 2, c[1]); box(x + 28, y + 18, 4, 2, c[0]);
    } else {
      box(x + 5, y + 15, 9, 2, c[1]); box(x + 13, y + 13, 6, 2, c[1]);
      box(x + 5, y + 17, 6, 2, c[4]);
    }
  }
  // 固定边的挡面紧贴车辆限位。长图可能有负世界坐标、深谷和转动的配重桥，
  // 所以左右各取自己的实际高度与斜率，在甲板和外壳画完以后再画，不沿用短场的木栅。
  function buffers(a, ter, cam) {
    const { g, box, plate, beam, bolt } = a;
    const pale = ter.id === 'floe' || ter.id === 'dover' || ter.id === 'parade';
    for (const d of [-1, 1]) {
      const edge = d < 0 ? ter.bounds.left : ter.bounds.right;
      if (edge < cam.x - 132 || edge > cam.x + cam.w + 132) continue;
      g.save(); g.translate(edge, ter.at(edge)); g.rotate(Math.atan(ter.segment(edge).slope)); g.scale(d, 1);
      beam(18, -88, 100, -10, 24, steel);
      plate(2, -12, 118, 18, steel); plate(9, -123, 33, 120, steel);
      for (const y of [-102, -60, -29]) {
        plate(0, y, 48, 18, rust); bolt(18, y + 8, brass);
      }
      for (let i = 0; i < 4; i++) a.rod(54 + i * 14, -10, 48 + i * 14, -4, 4, '#e4b05c');
      plate(4, -132, 43, 15, steel); box(15, -147, 20, 15, steel[0]);
      box(18, -144, 14, 11, '#d84d2a'); box(20, -142, 5, 7, '#ffdf8e');
      if (pale) {
        box(6, -132, 41, 4, '#f3eee0'); box(41, -12, 77, 3, '#d5dce0');
      }
      g.restore();
    }
  }

  // 近处沿河、广场和矿井各用不同的遮挡。锚定在世界坐标，随镜头略快地移动；
  // 中心射界留空，冰脊和石栏不跨过车轮，井链从上方伸进来，绝不画成另一副货台。
  function foreground(a, ter, cam, t) {
    const { box, beam, oval, chain, plate, wheel } = a;
    const ice = ter.id === 'floe', plaza = ter.id === 'parade', mine = ter.id === 'pithead';
    if (!ice && !plaza && !mine) return;
    const shift = 0.17 * (cam.x + cam.w / 2 - 640), step = mine ? 917 : plaza ? 692 : 516;
    const first = Math.ceil((cam.x + shift - 460) / step);
    for (let i = first; 240 + i * step - shift < cam.x + cam.w + 220; i++) {
      const x = round(240 + i * step - shift);
      if (mine) {
        // 近景吊架从顶梁探出，铰轮与链坠都接在实处。下缘始终退在两座可升降的货台上方。
        const y = round(cam.y + Math.min(0.08 * cam.h, 76) + 17 * sin(i * 7.4));
        for (const side of [-1, 1]) {
          beam(x + side * 162, cam.y - 27, x + side * 16, y, 27);
          beam(x + side * 61, cam.y - 27, x + side * 55, y - 19, 16);
        }
        plate(x - 95, y - 20, 190, 23);
        const end = round(y + 96 + 9 * sin(i + 0.57 * t));
        for (const dx of [-31, 31]) chain(x + dx, y + 5, end);
        wheel(x, y + 12, 41, 0.15 * sin(t * 0.57 + i), steel);
        plate(x - 13, y - 18, 26, 41); a.bolt(x, y + 12);
        plate(x - 43, end - 6, 86, 21); plate(x - 28, end + 10, 56, 17, rust);
      } else if (plaza) {
        // 深色常绿篱置于带铜线的整石花槽内。栏柱接至底座，露出上方白石踏步及可打断的矮栏。
        const y = round(ter.at(x)) + 138;
        box(x - 134, y + 6, 268, 48, '#1c302e');
        for (let j = 0; j < 15; j++) {
          const u = x - 126 + 18 * j, v = round(y + 4 + 10 * sin(j * 1.32 + i) + 6 * sin(j * 2.08));
          oval(u, v + 11, 21, 24, '#21372f');
          oval(u - 4, v, 16, 12, j % 3 ? '#344d39' : '#46583f');
          box(u - 9, v - 9, 9, 3, '#65704c');
          if ((i + j) % 3 === 0) {
            oval(u, v + 6, 8, 6, '#743334'); oval(u - 2, v + 3, 5, 4, '#ac4b41');
            box(u - 3, v, 4, 3, '#e7a063');
          }
        }
        box(x - 129, y + 43, 258, 108, '#756e6d'); box(x - 122, y + 49, 242, 76, '#b7b0a2');
        box(x - 143, y + 32, 286, 18, '#827974'); box(x - 143, y + 32, 286, 7, '#e8e2d1');
        box(x - 135, y + 40, 270, 3, '#bf9657');
        for (let j = -2; j <= 2; j++) {
          const u = x + 47 * j;
          box(u - 18, y + 61, 36, 48, '#837e78'); box(u - 15, y + 64, 33, 45, '#9b968b');
          box(u - 17, y + 109, 36, 3, '#d4cdbd');
        }
        box(x - 139, y + 126, 278, 15, '#a79f91'); box(x - 139, y + 126, 278, 4, '#ded7c8');
        box(x - 132, y + 141, 264, 94, '#504c53');
      } else if (Math.abs(240 + i * step - 640) > 475) {
        // 远岸的冰盖有完整雪边。近处只露出几块互相错开的断面，暗部接入画幅底部，不覆盖薄冰。
        const base = round(Math.max(ter.at(x) + 95, cam.y + cam.h * 0.89));
        for (let j = 0; j < 3; j++) {
          const u = x + j * 97 - 98, y = base + round(22 * sin(i * 4 + j * 2)) + j * 14;
          const tilt = sin(i + j * 3.1) * 0.24;
          for (let k = -84; k < 84; k += 3) {
            const cut = Math.max(0, Math.abs(k) - 53), v = y + round(k * tilt + cut * 0.83);
            const lip = round(13 + (84 - Math.abs(k)) * 0.12);
            box(u + k, v, 4, lip, '#90b7c0'); box(u + k, v, 4, 4, '#c0d9dc');
            box(u + k, v + lip, 4, 129, k < 39 - j * 18 ? '#33576b' : '#243e55');
            box(u + k, v + lip + 23 + round((k + 84) * 0.13), 4, 115, '#182f43');
          }
        }
      }
    }
  }

  function paint(g, ter, cam, t, front, animate = true) {
    const a = pen(g), w = ter.works, left = cam.x - 220, right = cam.x + cam.w + 220;
    g.save();
    verge(a, ter, cam, t, front);
    SA.TerrainHalls.paint(a, ter, cam, t, front, animate);
    if (!front && ter.def.relief && !ter.def.clockRunout) buffers(a, ter, cam);
    if (front) foreground(a, ter, cam, animate ? t : 0);
    // 高架总管的白汽从检修道内侧冲出，不能盖住仍可命中的铜阀和升起的盾面。
    const shield = !front && ter.id === 'artery' && w.stations;
    if (w.stations && !shield) SA.TerrainStationArt.paint(a, w.stations, t, front, animate);
    if (front && w.stairs) SA.TerrainLondonArt.rolling(a, ter, t);
    if (w.water.pools.length) waterline(a, ter, w.water, animate ? t : 0, left, right, front);
    SA.TerrainWeather.paint(a, ter, cam, t, front, animate);
    if (!front) {
      if (shield) SA.TerrainStationArt.paint(a, shield, t, false, animate);
      for (const d of w.scars) {
        if (d.x < left || d.x > right) continue;
        for (let i = -d.r; i <= d.r; i++) {
          const x = round(d.x + i), h = 1 + 5 * (1 - (i / d.r) ** 2);
          a.box(x, ter.at(x) - 1 - h, 1, h + 2, '#201a20bb');
        }
      }
      for (const entry of w.gates) if (!entry.sealed) drawGate(g, a, entry, t, ter);
      for (const p of w.falling) {
        if (p.source || p.kind === 'glass') continue; // 突围落物和普通温室碎片各由专用画笔负责。
        const r = p.size / 2, x = p.x + (animate && p.delay > 0 ? sin(t * 87) * 3 : 0);
        const bottom = p.y + r, y = round(bottom - p.size * 0.83);
        // 顶部松动只是岩块自身的抖动。下方投影沿实际落点收在坡面内，滚出柱顶时才随石心横移。
        const l = round(p.x - r), end = l + p.size;
        SA.TerrainArt.groundRuns(ter, l, end, (u, v, top) => {
          a.box(u, top, v - u, 2, '#13161d99');
          const edge = Math.max(u, l + 6), stop = Math.min(v, end - 6);
          if (edge < stop) a.box(edge, top + 2, stop - edge, 2, '#13161d62');
        });
        boulder(a, p.kind, round(x - r), y, p.size, round(bottom) - y);
      }
    }
    for (const z of w.zones) if (z.x1 >= left && z.x0 <= right) {
      if (z.kind === 'wire' && front) wire(a, z, t, ter);
      if ((z.kind === 'scrap' || z.kind === 'hedgehog') && !front) scrap(a, z, ter);
    }
    g.restore();
  }
  return { paint, pen, plume, boulder, brass, rust, steel };
})();
