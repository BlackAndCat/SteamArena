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
  function paint(g, ter, cam, t, front) {
    const a = pen(g), w = ter.works, left = cam.x - 220, right = cam.x + cam.w + 220;
    g.save();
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
        const r = p.size / 2, x = p.x + (p.delay > 0 ? sin(t * 87) * 3 : 0);
        for (let i = -r; i <= r; i++) {
          const d = Math.abs(i) / r, k = (1 - d * d) * r * 0.7;
          a.box(x - k - r * 0.29, p.y + i, 2 * k + r * 0.53, 1, steel[0]);
          a.box(x - k - r * 0.24, p.y + i, k * 1.55 + r * 0.38, 1, steel[i < -r * 0.62 ? 4 : 2]);
          a.box(x - k, p.y + i, k * 0.67, 1, steel[3]);
        }
        a.oval(p.x, ter.at(p.x) - 2, r, 3, '#13161d99');
      }
    }
    for (const z of w.zones) if (z.x1 >= left && z.x0 <= right) {
      if (z.kind === 'wire' && front) wire(a, z, t, ter);
    }
    g.restore();
  }
  return { paint, pen, plume, brass, rust, steel };
})();
