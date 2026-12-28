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
  // 沿实际沟底裁出水面。倒影在车后，近处透明水色只覆盖没入水下的部分，中央露出水面的砾脊自然分开两滩。
  function waterline(a, ter, water, t, left, right, front) {
    const { g, box, rod, oval } = a;
    const brackish = ter.id === 'ford' || ter.id === 'salient' || ter.id === 'pumphouse', cave = ter.id === 'karst';
    for (const p of water.pools) {
      const l = Math.max(p.x0, left), r = Math.min(p.x1, right), y = round(p.y);
      if (l >= r) continue;
      g.save(); g.beginPath(); g.moveTo(l, ter.at(l));
      for (const point of ter.points) if (point.x > l && point.x < r) g.lineTo(point.x, point.y);
      g.lineTo(r, ter.at(r)); g.lineTo(r, y - 1); g.lineTo(l, y - 1); g.closePath(); g.clip();
      // 同一条路径伸到水面以上时，额外的矩形防止把山脊也染成水色。
      const h = Math.max(1, ter.shotBottom - y);
      g.beginPath(); g.rect(l, y - 1, r - l, h); g.clip();
      if (!front) {
        const color = brackish ? ['#7b8771','#535e50','#353f38','#262d2b']
          : cave ? ['#44787b','#254758','#20313d','#161d2a'] : ['#557b82','#315361','#213541','#131d29'];
        box(l, y, r - l, h, color[3]);
        for (const [d, i] of [[95,2],[45,1],[15,0]]) box(l, y, r - l, d, color[i]);
        for (let x = Math.floor(l / 9) * 9; x < r; x += 9) {
          const k = sin(x * 7.743), rise = 14 + 12 * sin(x / 29 + t * 0.46);
          for (let j = 0; j < 3; j++) box(x + sin(t + j + k) * 4, y + 3 + j * 7, 9, rise * (0.5 + j * 0.38),
            k < -0.23 ? '#15252e32' : '#dfd5a41c');
        }
      } else {
        box(l, y, r - l, h, brackish ? '#504d3691' : '#204c6099');
        box(l, y + 49, r - l, h, '#111d2c66');
        box(l, y, r - l, 2, brackish ? '#bbb385' : '#92bbbb');
        for (let x = Math.floor(l / 21) * 21; x < r; x += 21) {
          const k = 0.5 + 0.5 * sin(x * 51.13 + t * 1.67);
          box(x, y - 1 + k, 3 + k * 17, 1, '#ffedc1');
          box(x + 7 * sin(t + x), y + 3 + 11 * k, 3 + 11 * k, 1, '#ffeab980');
          box(x - k * 6, y + 17 + k * 24, 14 * k, 2, '#0d162540');
        }
        if (ter.id === 'cutwater') for (let i = 0; i < 3; i++) {
          const x = (p.x0 + p.x1) / 2 + 60 * sin(i * 4.5 + t * 0.19);
          oval(x, y + 4 + i * 5, 13 + i * 3, 2, '#312d3788');
          rod(x - 19, y + 4 + i * 5, x + 10, y + 4 + i * 5, 1, '#bb975999');
          if (i === 1) { box(x - 17, y, 30, 5, '#533d2d'); box(x - 17, y, 27, 1, '#ae8857'); }
        }
      }
      g.restore();
    }
    if (front) for (const w of water.wakes) {
      const k = (t - w.at) / 1.25, y = w.y;
      if (k < 0 || k >= 1) continue;
      g.globalAlpha = 1 - k;
      for (let i = 1; i <= 9; i++) {
        const u = (k * 2.6 + i * 0.03), x = w.x + w.size * (sin(i * 3.8) * 9 + w.dir * u * 34);
        if (u < 1) box(x, y - 4 * u * (1 - u) * w.size * (11 + i), 3, 2 + 3 * u, brackish ? '#ead8a8' : '#acdcdb');
        if (w.sunk) {
          const d = (i * 0.37 + k * 1.8) % 1, v = y + 82 * (1 - d), X = w.x + 32 * sin(i + k * 4);
          if (v > ter.at(X)) continue;
          oval(X, v, 3, 3, '#9ecbd1'); oval(X, v + 1, 2, 2, '#305163');
        }
      }
      for (let i = 0; i < 3; i++) box(w.x - 12 * k + i * 4, y + 1 + 3 * i, k * (35 - 7 * i), 1, '#fcf1c2');
      g.globalAlpha = 1;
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
    if (id === 'karst' && !front) {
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
  function paint(g, ter, cam, t, front) {
    const a = pen(g), w = ter.works, left = cam.x - 220, right = cam.x + cam.w + 220;
    g.save();
    verge(a, ter, cam, t, front);
    SA.TerrainHalls.paint(a, ter, cam, t, front);
    if (front && w.stairs) SA.TerrainLondonArt.rolling(a, ter, t);
    if (w.water.pools.length) waterline(a, ter, w.water, t, left, right, front);
    SA.TerrainWeather.paint(a, ter, cam, t, front);
    if (!front) {
      for (const d of w.scars) {
        if (d.x < left || d.x > right) continue;
        for (let i = -d.r; i <= d.r; i++) {
          const x = round(d.x + i), h = 1 + 5 * (1 - (i / d.r) ** 2);
          a.box(x, ter.at(x) - 1 - h, 1, h + 2, '#201a20bb');
        }
      }
      for (const entry of w.gates) gate(a, entry, t, ter);
      for (const p of w.falling) {
        if (p.kind === 'glass') continue; // 温室按碎片实际位置画出反光面。
        const r = p.size / 2, x = p.x + (p.delay > 0 ? sin(t * 87) * 3 : 0);
        const tint = p.kind === 'chalk' ? ['#495057', '#717d88', '#acb9ae', '#d2d3bb', '#fff6e1'] : steel;
        for (let i = -r; i <= r; i++) {
          const d = Math.abs(i) / r, k = (1 - d * d) * r * 0.7;
          a.box(x - k - r * 0.29, p.y + i, 2 * k + r * 0.53, 1, tint[0]);
          a.box(x - k - r * 0.24, p.y + i, k * 1.55 + r * 0.38, 1, tint[i < -r * 0.62 ? 4 : 2]);
          a.box(x - k, p.y + i, k * 0.67, 1, tint[3]);
        }
        a.oval(p.x, ter.at(p.x) - 2, r, 3, '#13161d99');
      }
    }
    for (const z of w.zones) if (z.x1 >= left && z.x0 <= right) {
      if (z.kind === 'wire' && front) wire(a, z, t, ter);
      if ((z.kind === 'scrap' || z.kind === 'hedgehog') && !front) scrap(a, z, ter);
    }
    g.restore();
  }
  return { paint, pen, plume, brass, rust, steel };
})();
