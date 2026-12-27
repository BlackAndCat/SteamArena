// 标题先加载像素皮肤和基础画笔。车间、战场控件由 ui-px.js 在原对象上补齐。
// 皮肤与标题共用调色板、纸张和纹理算法，避免重复生成按钮图片。
window.SA = window.SA || {};

SA.PX = (() => {
  const P = SA.PAL, S = 2;   // 一个美术像素 = 2 CSS 像素
  const RAMP = {
    iron: { o: P.dark[0], d: P.iron[0], b: P.iron[1], l: P.iron[2], h: P.iron[3], hh: P.iron[4] },
    brass: { o: P.brass[0], d: P.brass[1], b: P.brass[2], l: P.brass[3] },
    paper: { o: P.paper[0], d: P.paper[1], a: P.paper[2], b: P.paper[3], l: P.paper[4], s: P.paper[2] },
    kraft: { o: P.kraft[0], d: P.kraft[1], b: P.kraft[3], l: P.kraft[4], s: P.kraft[2] },
    wood: { o: '#1e120a', d: P.leather[0], b: P.leather[1], l: P.leather[2] },
    fire: { o: P.fire[0], d: '#8c2a14', b: P.fire[1], l: P.fire[2] },
    flat: { o: P.dark[0], d: P.dark[1], b: P.dark[2], l: P.dark[3] },
    board: { o: P.dark[0], b: P.board[1], l: P.board[2], d: P.board[0] },
    blue: { o: P.blueprint[0], b: P.blueprint[1], g: P.blueprint[2], G: P.blueprint[3], ink: P.blueprint[4] },
  };
  const INK = P.ink, RED = P.fire[1], CHALK = '#e8e3d2';
  const NOTE = { o: '#6a5520', d: '#c9b25c', a: '#e2cc72', b: '#f4e49a', l: '#fff6c4', s: '#e9d886' };   // 便签的黄
  const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const bay = (x, y) => (BAY[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
  const hash = (x, y, s = 1) => { let v = (x * 374761393 + y * 668265263 + s * 982451653) | 0; v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };

  function C(w, h, readback = false) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    // 皮肤绘完马上编码为 CSS 图片，避免每个小控件各等一次显存回读。
    const g = c.getContext('2d', readback ? { willReadFrequently: true } : undefined);
    const k = { c, g, w, h, p(x, y, col) { if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); } }, r(x, y, ww, hh, col) { g.fillStyle = col; g.fillRect(x, y, ww, hh); }, clr(x, y) { g.clearRect(x, y, 1, 1); } };
    return k;
  }
  // 四阶方块：描边 + 左上亮 + 右下暗；inset = 凹进去（亮暗对调）
  function box(k, x, y, w, h, R, inset) {
    k.r(x, y, w, h, R.o); k.r(x + 1, y + 1, w - 2, h - 2, R.b);
    k.r(x + 1, y + 1, w - 2, 1, inset ? R.d : R.l); k.r(x + 1, y + 1, 1, h - 2, inset ? R.d : R.l);
    k.r(x + 1, y + h - 2, w - 2, 1, inset ? R.l : R.d); k.r(x + w - 2, y + 1, 1, h - 2, inset ? R.l : R.d);
  }
  function box0(k, w, h, R) { k.r(0, 0, w, 1, R.o); k.r(0, h - 1, w, 1, R.o); k.r(0, 0, 1, h, R.o); k.r(w - 1, 0, 1, h, R.o); k.r(1, 1, w - 2, 1, R.l); k.r(1, 1, 1, h - 2, R.l); k.r(1, h - 2, w - 2, 1, R.d); k.r(w - 2, 1, 1, h - 2, R.d); }
  const rivet = (k, x, y, R = RAMP.iron) => { k.r(x, y, 2, 2, R.h); k.p(x, y, R.hh || R.l); k.p(x + 2, y + 1, R.o); k.p(x + 1, y + 2, R.o); k.p(x + 2, y + 2, R.d); };
  const brassRivet = (k, x, y) => { k.r(x, y, 2, 2, P.brass[2]); k.p(x, y, P.brass[3]); k.p(x + 2, y + 1, P.brass[0]); k.p(x + 1, y + 2, P.brass[0]); k.p(x + 2, y + 2, P.brass[0]); };
  function line(k, x0, y0, x1, y1, col, gap = 0) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy, i = 0;
    for (;;) { if (!gap || hash(x0, y0, 7) > gap) k.p(x0, y0, col); i++; if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }

  // ---------- 木纹：一根根长纹线（不要零散杂点），偶尔一个节疤；vertical = 竖纹（柱子）----------
  function woodGrain(k, x0, y0, w, h, R, seed, mask, vertical) {
    const put = vertical ? (x, y, c) => k.p(y, x, c) : (x, y, c) => k.p(x, y, c);
    const inb = (x, y) => x >= x0 && y >= y0 && x < x0 + w && y < y0 + h && (!mask || mask(x, y));
    // 完整木板一次铺底。异形招牌传入的只有逐像素画笔，须照常应用裁切和镜像。
    if (!mask && !vertical && k.r) k.r(x0, y0, w, h, R.b);
    else for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (inb(x, y)) put(x, y, R.b);
    const n = Math.max(2, Math.round(h / 3.2));
    for (let i = 0; i < n; i++) {
      let y = y0 + 1 + Math.floor(hash(i, 1, seed) * Math.max(1, h - 2));
      const col = hash(i, 2, seed) < 0.72 ? R.d : R.l, step = 14 + Math.floor(hash(i, 5, seed) * 18);
      const x = x0 + Math.floor(hash(i, 3, seed) * w * 0.6) - Math.floor(w * 0.2), len = Math.floor(w * (0.45 + hash(i, 4, seed) * 0.7));
      for (let t = 0; t < len; t++) {
        if (t && t % step === 0) y += hash(i * 31 + t, 6, seed) < 0.5 ? -1 : 1;
        y = Math.max(y0 + 1, Math.min(y0 + h - 2, y));
        if (inb(x + t, y)) put(x + t, y, col);
      }
    }
    const knots = Math.floor(w * h / 1100);
    for (let i = 0; i < knots; i++) {
      const cx = x0 + 5 + Math.floor(hash(i, 7, seed) * Math.max(1, w - 10)), cy = y0 + 2 + Math.floor(hash(i, 8, seed) * Math.max(1, h - 4));
      for (const [dx, dy] of [[-2, 0], [-1, -1], [0, -1], [1, -1], [2, 0], [1, 1], [0, 1], [-1, 1]]) if (inb(cx + dx, cy + dy)) put(cx + dx, cy + dy, R.d);
      if (inb(cx, cy)) put(cx, cy, R.o);
    }
  }

  // 贴在木牌上的纸条：毛边、左边一片浆糊印、右上角翘起
  function paperLabel(w, h, seed = 3) {
    const k = C(w, h), R = RAMP.paper;
    paperFill(k, 0, 0, w, h, R, seed); deckle(k, w, h, R, seed);
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < Math.min(9, w - 2); x++) if (bay(x, y) < 0.28) k.p(x, y, R.a);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4 - i; j++) k.clr(w - 1 - j, i);
    for (let i = 0; i < 4; i++) { k.p(w - 4 + i, i, R.o); if (i) k.p(w - 5 + i, i, R.l); }
    return k.c;
  }

  // ---------- 九宫格皮肤：{ url, c }，CSS 用 border-image: url c fill / (c*2)px repeat ----------
  const SKIN = {};
  function paperFill(k, x0, y0, w, h, R, seed, edge = 0) {
    // 纸面只有少量杂色和边缘需要单独落笔。
    k.r(x0, y0, w, h, R.b);
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const hs = hash(x, y, seed);
      let col = R.b;
      if (hs < 0.03) col = R.s; else if (hs > 0.992) col = R.l;
      if (edge) { const e = Math.min(x - x0, y - y0, x0 + w - 1 - x, y0 + h - 1 - y); if (e < edge && bay(x, y) > e / edge) col = R.a || R.s; }
      if (col !== R.b) k.p(x, y, col);
    }
    // 纸纤维：稀疏的 2～3 像素短横
    for (let i = 0; i < w * h / 220; i++) { const x = x0 + Math.floor(hash(i, 3, seed) * (w - 3)), y = y0 + Math.floor(hash(i, 5, seed) * h); k.r(x, y, 2 + (i % 2), 1, hash(i, 9, seed) > 0.5 ? R.l : R.s); }
  }
  // 纸边（2026-09-30 用户：边上一圈零散的黑点像是后面还有内容）：一整圈连续的描边 + 里面一道受光 / 背光边 + band 宽的一圈旧纸色，
  // 全是平涂、不抖动，一眼看出「纸到这里为止」；四个角各切掉一个像素
  function deckle(k, w, h, R, seed, band = 1) {
    const o = R.o, l = R.l || R.b, a = R.a || R.s || R.b;
    for (let i = 1; i <= band; i++) { k.r(i, i, w - i * 2, 1, i === 1 ? l : a); k.r(i, i, 1, h - i * 2, i === 1 ? l : a); k.r(i, h - 1 - i, w - i * 2, 1, a); k.r(w - 1 - i, i, 1, h - i * 2, a); }
    k.r(0, 0, w, 1, o); k.r(0, h - 1, w, 1, o); k.r(0, 0, 1, h, o); k.r(w - 1, 0, 1, h, o);
    for (const [x, y, dx, dy] of [[0, 0, 1, 1], [w - 1, 0, -1, 1], [0, h - 1, 1, -1], [w - 1, h - 1, -1, -1]]) { k.clr(x, y); k.p(x + dx, y + dy, o); }
  }
  // 标题先画按钮和公告，后续原地补齐其余皮肤。已有图片与文字管理器包装的工厂保持原引用。
  const titleSkins = new Set(['brass', 'brassDn', 'ironBtn', 'ironBtnDn', 'note']);
  function build(root, titleOnly = false) {
    function skin(name, c, m, paint) {
      if (titleOnly && !titleSkins.has(name)) return;
      if (!SKIN[name]) {
        const k = C(c * 2 + m, c * 2 + m, true);
        paint(k, k.w, k.h);
        SKIN[name] = { url: k.c.toDataURL(), c };
      }
      root.style.setProperty(`--sk-${name}`, `url(${SKIN[name].url})`);
    }
    // 铁板：平的，只在四角打铆钉；不要满屏纹理
    skin('iron', 6, 20, (k, w, h) => { box(k, 0, 0, w, h, RAMP.iron); for (const [x, y] of [[2, 2], [w - 5, 2], [2, h - 5], [w - 5, h - 5]]) rivet(k, x, y); });
    skin('ironIn', 4, 16, (k, w, h) => { box(k, 0, 0, w, h, { o: P.dark[0], b: P.dark[1], l: P.iron[1], d: P.dark[0] }, true); });
    skin('brass', 4, 16, (k, w, h) => { box(k, 0, 0, w, h, RAMP.brass); k.r(2, 2, w - 5, 1, P.brass[3]); });
    skin('brassDn', 4, 16, (k, w, h) => { box(k, 0, 0, w, h, RAMP.brass, true); });
    skin('ironBtn', 4, 16, (k, w, h) => { box(k, 0, 0, w, h, RAMP.iron); for (const [x, y] of [[1, 1], [w - 4, 1], [1, h - 4], [w - 4, h - 4]]) brassRivet(k, x, y); });
    skin('ironBtnDn', 4, 16, (k, w, h) => { box(k, 0, 0, w, h, RAMP.iron, true); for (const [x, y] of [[1, 1], [w - 4, 1], [1, h - 4], [w - 4, h - 4]]) brassRivet(k, x, y); });
    skin('fire', 4, 16, (k, w, h) => { box(k, 0, 0, w, h, RAMP.fire); for (const [x, y] of [[1, 1], [w - 4, 1], [1, h - 4], [w - 4, h - 4]]) brassRivet(k, x, y); });
    skin('flat', 4, 16, (k, w, h) => { box(k, 0, 0, w, h, RAMP.flat); });
    skin('paper', 6, 40, (k, w, h) => { paperFill(k, 0, 0, w, h, RAMP.paper, 11); deckle(k, w, h, RAMP.paper, 11, 2); });
    skin('paperOld', 6, 40, (k, w, h) => { const R = { ...RAMP.paper, b: '#d4bf92', a: '#bba172', s: '#c2aa7a', l: '#e6d6ae' }; paperFill(k, 0, 0, w, h, R, 13); deckle(k, w, h, R, 13, 3); });
    skin('kraft', 4, 24, (k, w, h) => { paperFill(k, 0, 0, w, h, RAMP.kraft, 17); deckle(k, w, h, { ...RAMP.kraft, a: RAMP.kraft.d }, 17, 1); });
    skin('green', 4, 24, (k, w, h) => { const R = { o: '#2e3a26', b: '#cfdcb8', a: '#b8c89c', l: '#e2ecd0', s: '#bccb9f' }; paperFill(k, 0, 0, w, h, R, 19); deckle(k, w, h, R, 19, 2); });
    // 便签：黄纸、平涂边，右下角折起一个小角
    skin('note', 5, 30, (k, w, h) => { const R = NOTE; paperFill(k, 0, 0, w, h, R, 37); deckle(k, w, h, R, 37, 1);
      const cx = w - 5, cy = h - 5;   // 右下角 5×5：斜着切掉一角，折过来的那片画深一点
      for (let y = cy; y < h; y++) for (let x = cx; x < w; x++) { const u = x - cx, v = y - cy; if (u + v > 4) k.clr(x, y); else if (u + v === 4 || u === 0 || v === 0) k.p(x, y, R.o); else k.p(x, y, R.d); } });
    skin('wood', 5, 18, (k, w, h) => { woodGrain(k, 0, 0, w, h, RAMP.wood, 23); box0(k, w, h, RAMP.wood); });
    skin('board', 8, 32, (k, w, h) => {
      woodGrain(k, 0, 0, w, h, RAMP.wood, 29, (x, y) => x < 5 || y < 5 || x >= w - 5 || y >= h - 5); box0(k, w, h, RAMP.wood);
      for (let y = 5; y < h - 5; y++) for (let x = 5; x < w - 5; x++) k.p(x, y, hash(x >> 2, y >> 2, 29) < 0.18 && bay(x, y) < 0.35 ? RAMP.board.l : RAMP.board.b);
      k.r(5, 5, w - 10, 1, RAMP.board.d); k.r(5, 5, 1, h - 10, RAMP.board.d); k.r(4, 4, w - 8, 1, RAMP.wood.o); k.r(4, 4, 1, h - 8, RAMP.wood.o); k.r(4, h - 5, w - 8, 1, RAMP.wood.l); k.r(w - 5, 4, 1, h - 8, RAMP.wood.l);
    });
    skin('stamp', 3, 12, (k, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = Math.min(x, y, w - 1 - x, h - 1 - y); if (e < 2 && hash(x, y, 31) > 0.12) k.p(x, y, RED); } });
  }

  function initTitle() { build(document.documentElement, true); }

  // SA.h 在 js/ui.js 里；样机页不加载 ui.js，用这里的同款
  const hh = (tag, props, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v);
    }
    for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; el.append(kid instanceof Node ? kid : document.createTextNode(String(kid))); }
    return el;
  };
  const h = (...a) => (SA.h || hh)(...a);

  return { S, RAMP, INK, RED, CHALK, P, C, box, box0, rivet, brassRivet, line, paperLabel, NOTE,
    woodGrain, initTitle, initSkins: build, SKIN, hash, bay, ui: { h } };
})();
