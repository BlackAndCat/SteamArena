// 小型机械的像素画库。将原出征的四套画笔、碎件和调色板独立出来，突围无需加载已退役的路线场景。
// 所有图片按种类与有限帧号复用。锚点在落地点，朝向和地面法线由战斗表现层提供。
window.SA = window.SA || {};
SA.MobArt = (() => {
  const P = SA.PAL;
  const IR = P.iron, BR = P.brass, RU = P.rust;
  const WOOD = ['#22130c', '#3b2418', '#55331f', '#6b4128', '#7f5231', '#9a6a3f', '#b88a5a'];
  const SACK = ['#2e2216', '#4f3b26', '#735838', '#977850', '#b49768'];
  // ---------- 像素笔：1px 一格，左上光 ----------
  function wrap(c) {
    const g = c.getContext('2d');
    const q = {
      c, g,
      R(x, y, w, h, col) { if (w <= 0 || h <= 0) return; g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); },
      px(x, y, col) { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), 1, 1); },
      // ramp = [描边, 暗面, 固有色, 亮面]
      box(x, y, w, h, ramp) { q.R(x, y, w, h, ramp[0]); q.R(x + 1, y + 1, w - 2, h - 2, ramp[2]); q.R(x + 1, y + h - 2, w - 2, 1, ramp[1]); q.R(x + w - 2, y + 1, 1, h - 2, ramp[1]); q.R(x + 1, y + 1, w - 2, 1, ramp[3]); q.R(x + 1, y + 1, 1, h - 2, ramp[3]); },
      disc(cx, cy, r, col) { for (let yy = Math.floor(cy - r); yy <= Math.ceil(cy + r); yy++) for (let xx = Math.floor(cx - r); xx <= Math.ceil(cx + r); xx++) { const dx = xx + 0.5 - cx, dy = yy + 0.5 - cy; if (dx * dx + dy * dy <= r * r) { const ink = typeof col === 'function' ? col(dx / r, dy / r) : col; if (ink) q.px(xx, yy, ink); } } },
      line(x0, y0, x1, y1, col, w = 1) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1, o = Math.floor(w / 2); for (let i = 0; i <= n; i++) q.R(Math.round(x0 + (x1 - x0) * i / n) - o, Math.round(y0 + (y1 - y0) * i / n) - o, w, w, col); },
      img(src, x, y) { g.drawImage(src, Math.round(x), Math.round(y)); },
    };
    return q;
  }
  const pen = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return wrap(c); };
  const art = new Map();
  const cached = (k, make) => { if (!art.has(k)) art.set(k, make()); return art.get(k); };
  // ---------- 小机械（49eb83a:docs/expedition-plan.md §12）：拾荒爬车 · 滚桶炸弹 · 发条步兵 · 步哨炮车 ----------
  // 都朝左画（迎着往右开的玩家），原画按像素绘制，世界倍率交给战场画笔；mob(kind, frame) 返回 { c, ax, ay }（落地点 = 底边中点），按帧缓存
  const TIN = ['#2a2d33', '#454a52', '#6a707a', '#9aa1aa', '#c8ced4'];   // 镀锡铁皮（发条兵的脸、肚子）
  const COAT = ['#3a1712', '#5e241a', '#7e3424', '#9c4a34'];            // 褪色的红军装
  function crawler(f) {
    const q = pen(32, 22), ph = f % 2;
    // 履带：一圈铁带 + 三个负重轮，链节按帧错开
    q.R(3, 14, 26, 7, IR[0]); q.R(4, 15, 24, 5, IR[1]); q.R(4, 15, 24, 1, IR[2]);
    for (let x = 4 + ph * 2; x < 28; x += 4) { q.px(x, 14, IR[2]); q.px(x, 20, IR[2]); }
    for (const wx of [8, 16, 24]) { q.disc(wx, 17.5, 2.2, IR[2]); q.px(wx - 1, 16, IR[3]); q.px(wx, 18, IR[0]); }
    // 车身：锈铁小箱 + 铆钉；背后一截小烟囱
    q.box(8, 6, 17, 9, [RU[0], RU[1], RU[2], RU[3]]); for (const rx of [10, 15, 20]) q.px(rx, 8, IR[4]);
    q.R(23, 1, 3, 6, IR[0]); q.R(24, 2, 1, 5, IR[2]); q.R(22, 0, 5, 2, IR[1]);
    // 背上的破烂筐：铁丝格 + 冒出来的齿轮和一截管子
    q.R(9, 2, 12, 4, IR[0]); for (let x = 10; x < 21; x += 2) q.px(x, 3, IR[2]); q.R(10, 4, 10, 1, IR[1]);
    q.disc(13, 1.5, 2, (a, b) => (Math.hypot(a, b) > 0.6 ? BR[1] : BR[0])); q.px(12, 0, BR[3]); q.R(16, 0, 4, 2, IR[3]); q.px(16, 0, IR[4]);
    // 抓钳：从车头伸出的臂 + 一开一合的两片钳口
    q.R(3, 9, 6, 2, IR[1]); q.px(4, 9, IR[3]);
    const open = ph ? 2 : 1;
    q.R(0, 9 - open, 4, 1, IR[2]); q.px(0, 10 - open, IR[2]); q.R(0, 11 + open, 4, 1, IR[2]); q.px(0, 10 + open, IR[2]); q.R(3, 8 - open, 1, 2 + open * 2 + 2, IR[0]);
    return { c: q.c, ax: 16, ay: 22 };
  }
  function rollBarrel(f) {
    const q = pen(26, 26), a = f / 8 * Math.PI * 2, cx = 12.5, cy = 13.5, r = 10;
    q.disc(cx, cy, r, (u, v) => { const d = Math.hypot(u, v); return d > 0.88 ? RU[0] : u + v < -0.5 ? RU[3] : u + v > 0.6 ? RU[1] : RU[2]; });
    // 两道铁箍跟着转：画成过圆心的两条弦
    for (const off of [-0.5, 0.5]) { const ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux; for (let t = -r + 1; t <= r - 1; t += 0.5) { const x = cx + ux * t + nx * off * r * 0.8, y = cy + uy * t + ny * off * r * 0.8; if (Math.hypot(x - cx, y - cy) < r - 0.8) q.px(x, y, IR[1]); } }
    for (let k = 0; k < 4; k++) { const b = a + k * Math.PI / 2; q.px(cx + Math.cos(b) * (r - 3), cy + Math.sin(b) * (r - 3), IR[4]); }
    // 引信：从桶口伸出来，跟着桶转；头上一点火星（按帧闪）
    const fx = cx + Math.cos(a - 0.6) * (r + 1), fy = cy + Math.sin(a - 0.6) * (r + 1);
    q.line(cx + Math.cos(a - 0.6) * (r - 2), cy + Math.sin(a - 0.6) * (r - 2), fx, fy, SACK[3]);
    q.px(fx, fy, f % 2 ? P.fire[3] : P.fire[2]); if (f % 2) { q.px(fx + 1, fy - 1, P.fire[2]); q.px(fx - 1, fy - 1, P.fire[3]); }
    return { c: q.c, ax: 12, ay: 24 };
  }
  function soldier(f) {
    const q = pen(16, 28), step = [0, 1, 0, -1][f % 4];
    // 腿：灰裤子，走路一前一后
    q.R(5 + step, 20, 2, 7, IR[1]); q.R(8 - step, 20, 2, 7, IR[2]); q.R(4 + step, 26, 3, 2, IR[0]); q.R(8 - step, 26, 3, 2, IR[0]);
    // 身子：红军装 + 两条白交叉带 + 铜扣
    q.box(4, 11, 8, 10, COAT); q.line(5, 12, 10, 19, P.steam[2]); q.line(10, 12, 5, 19, P.steam[1]); q.px(7, 16, BR[3]);
    // 头：镀锡圆脸 + 两点眼睛 + 八字胡；高筒军帽（帽徽黄铜）
    q.disc(8, 8, 3.2, (u, v) => (u + v < -0.4 ? TIN[4] : TIN[3])); q.px(6, 8, TIN[0]); q.px(9, 8, TIN[0]); q.R(6, 10, 4, 1, TIN[1]);
    q.R(5, 0, 7, 6, P.dark[1]); q.R(5, 0, 7, 1, P.dark[3]); q.R(4, 5, 9, 1, P.dark[0]); q.px(8, 2, BR[3]); q.px(8, 3, BR[2]);
    // 小火枪：斜扛，枪口朝左前
    q.line(1, 9, 9, 17, WOOD[3]); q.line(0, 8, 3, 11, IR[2]); q.px(0, 8, IR[3]);
    // 背后的发条钥匙：转动（4 帧：横 / 斜 / 竖 / 斜）
    const kx = 13, ky = 14; q.R(12, 14, 2, 1, BR[1]);
    const ks = [[[0, -2], [0, 2]], [[-1, -2], [1, 2]], [[-2, 0], [2, 0]], [[-1, 2], [1, -2]]][f % 4];
    for (const [dx, dy] of ks) { q.R(kx + 1 + Math.max(0, dx), ky + Math.min(0, dy), 2, 2, BR[2]); q.px(kx + 1 + Math.max(0, dx), ky + Math.min(0, dy), BR[3]); }
    return { c: q.c, ax: 8, ay: 28 };
  }
  function sentry(f) {
    const q = pen(38, 28), rec = f % 3 === 1 ? 2 : 0;
    // 车架后拖着地 + 远侧轮
    q.line(20, 21, 36, 26, WOOD[1], 3); q.line(20, 20, 36, 25, WOOD[4]);
    q.disc(22, 20, 6, IR[0]);
    // 挡弹板（在炮管后面）：铆接铁板
    q.box(12, 3, 10, 15, [IR[0], IR[1], IR[2], IR[3]]); for (const ry of [5, 15]) { q.px(14, ry, IR[4]); q.px(19, ry, IR[4]); }
    // 炮管从挡弹板中间穿出来、朝左，开火那一帧往后缩；炮口一圈黄铜
    q.R(1 + rec, 8, 20, 5, IR[0]); q.R(2 + rec, 9, 18, 3, IR[2]); q.R(2 + rec, 9, 18, 1, IR[4]); q.R(2 + rec, 11, 18, 1, IR[1]);
    q.R(0 + rec, 7, 3, 7, BR[1]); q.R(0 + rec, 7, 3, 1, BR[3]); q.R(17, 7, 3, 7, BR[0]);
    if (f % 3 === 1) { q.R(0, 9, 1, 3, P.fire[3]); }
    // 近侧大轮（在炮管下面）：辐条 + 铁箍
    q.disc(15, 20, 7, (u, v) => { const d = Math.hypot(u, v), ang = Math.atan2(v, u); return d > 0.8 ? (u + v < 0 ? IR[3] : IR[1]) : d < 0.22 ? BR[2] : Math.abs(Math.sin(ang * 3)) * d < 0.2 ? WOOD[4] : null; });
    return { c: q.c, ax: 19, ay: 28 };
  }
  // 八种突围机械都以格点作画。机械臂、轮辐、翅片和步足按四个相位联动，禁止按时间无限生成缓存键。
  const ember = P.fire, water = P.water, ink = P.dark;
  const walk = [0, 2, 0, -2];
  function wheel(q, x, y, r, f) {
    q.disc(x, y, r, ink[0]); q.disc(x, y, r - 1, IR[2]); q.disc(x, y, r - 2, ink[1]);
    for (let i = 0; i < 4; i++) {
      const a = (f + i * 4) * Math.PI / 8;
      q.line(x, y, x + Math.round(Math.cos(a) * (r - 2)), y + Math.round(Math.sin(a) * (r - 2)), IR[3]);
    }
    q.disc(x, y, 1.6, BR[2]); q.px(x - 1, y - 1, BR[3]);
  }

  // 迫击车用高仰角短筒与尾驻锄区分步哨炮，开火时筒身沿炮架回退。
  function mortarCart(f) {
    const q = pen(36, 31), k = f === 1 ? 2 : 0;
    q.line(19, 20, 33, 29, IR[0], 4); q.line(19, 19, 33, 28, IR[3]);
    q.box(28, 27, 8, 4, RU); q.box(7, 16, 22, 7, IR);
    q.line(15, 18, 8 + k, 5 + k, ink[0], 11); q.line(15, 18, 8 + k, 5 + k, IR[2], 9);
    q.line(12, 17, 6 + k, 5 + k, IR[4], 2);
    q.line(2 + k, 8 + k, 13 + k, 2 + k, BR[0], 5);
    q.line(2 + k, 7 + k, 13 + k, 1 + k, BR[2], 3);
    q.line(2 + k, 6 + k, 13 + k, k, BR[3]);
    q.box(21, 12, 7, 7, RU); q.R(23, 10, 3, 3, ember[2]);
    wheel(q, 20, 23, 8, f);
    return { c: q.c, ax: 18, ay: 31 };
  }

  // 小锅炉背在身后，红热的提灯喷口在左手。抬足时灯罩随活塞上下错开一像素。
  function steamImp(f) {
    const q = pen(20, 29), k = walk[f], dy = Math.abs(k) / 2;
    for (const i of [-1, 1]) {
      const x = 11 + (3 + k) * i;
      q.line(11 + i, 19, x, 27, IR[0], 3); q.R(x - 2, 27, 4, 2, ink[0]);
    }
    q.box(13, 6 + dy, 7, 15, RU); q.box(14, dy, 4, 7, IR);
    q.box(7, 11 + dy, 9, 11, BR); q.R(6, 15 + dy, 8, 3, IR[1]);
    q.box(5, 4 + dy, 10, 8, IR); q.R(4, 6 + dy, 8, 3, ink[0]); q.R(5, 7 + dy, 5, 1, ember[3]);
    q.line(8, 13, 3, 9 + dy, BR[0], 3); q.box(0, 9 + dy, 7, 10, BR);
    q.R(1, 11 + dy, 5, 5, ember[1]); q.R(2, 12 + dy, 3, 4, ember[3]); q.R(0, 17 + dy, 7, 1, IR[0]);
    return { c: q.c, ax: 10, ay: 29 };
  }

  // 补给车的铆接水胆、玻璃水位计和煤斗分开。水面两帧交替，破裂的雾沿用同一套冷色。
  function supplyCart(f) {
    const q = pen(42, 32);
    q.box(1, 19, 40, 6, BR); q.box(2, 9, 14, 12, WOOD);
    for (const [x, y] of [[6, 8], [11, 7], [8, 5], [13, 9]]) {
      q.disc(x, y, 3.4, ink[0]); q.R(x - 1, y - 2, 2, 1, IR[2]);
    }
    q.R(3, 12, 12, 1, BR[1]); q.R(3, 17, 12, 1, BR[1]);
    q.box(23, 0, 10, 6, BR); q.box(16, 4, 23, 17, IR);
    q.box(17, 5, 21, 14, water);
    q.R(19, 7, 17, 5, water[0]); q.R(25, 11 + f % 2, 6, 1, water[3]);
    for (const x of [20, 33]) q.box(x, 4, 3, 17, BR);
    for (const x of [9, 32]) wheel(q, x, 25, 7, f);
    return { c: q.c, ax: 21, ay: 32 };
  }

  // 八根折足分前后两行，悬在足间的红芯与地雷的引信共用警戒色。
  function spider(f) {
    const q = pen(28, 20);
    for (let i = 0; i < 4; i++) for (const d of [-1, 1]) {
      const j = (i + f + (d > 0 ? 2 : 0)) % 4, x = 14 + d * (12 - i * 2), h = 6 + i;
      const y = j === 1 ? 16 : 19;
      q.line(14 + d * 3, 11, x, h, IR[0], 3); q.line(x, h, x + walk[j], y, ink[0], 2);
      q.line(x, h, x + walk[j], y - 1, i % 2 ? IR[3] : RU[2]); q.px(x, h, BR[3]);
    }
    q.disc(15, 8, 7, ink[0]); q.disc(15, 8, 6, RU[2]); q.disc(15, 9, 5, IR[0]);
    q.box(5, 8, 8, 5, IR); q.R(5, 9, 4, 2, ember[2]); q.R(14, 4, 3, 7, ember[1]); q.R(13, 6, 5, 3, ember[2 + f % 2]);
    return { c: q.c, ax: 14, ay: 20 };
  }

  // 锅体实宽 62、锅唇各 6、内腔 50。敞口内的投影和沸腾液面与判定的七像素下沉深度相合。
  function cauldron(f) {
    const q = pen(62, 58);
    q.box(6, 41, 50, 9, IR);
    for (const x of [13, 31, 49]) wheel(q, x, 50, 8, f);
    for (let y = 6; y <= 44; y++) {
      const h = Math.max(0, y - 22), cut = Math.round(1 + h * h / 41);
      q.R(cut, y, 62 - 2 * cut, 1, ink[0]);
      q.R(cut + 2, y, 58 - 2 * cut, 1, IR[1]); q.R(cut + 3, y, 34 - cut, 1, IR[2]);
      q.R(cut + 6, y, 5, 1, IR[3]); q.R(cut + 6, y, 1, 1, IR[4]);
    }
    q.box(2, 15, 58, 5, IR); q.box(6, 30, 50, 5, IR);
    for (const y of [16, 31]) for (let x = y === 16 ? 6 : 10; x < 61 - (y === 16 ? 3 : 8); x += 9) q.R(x, y, 2, 2, BR[2]);
    q.box(0, 5, 62, 7, BR); q.R(5, 3, 52, 5, ink[0]); q.R(6, 7, 50, 2, ember[1]);
    q.R(6, 2, 50, 1, BR[3]); q.R(6, 9, 50, 1, BR[3]);
    for (const x of [0, 56]) q.box(x, 0, 6, 9, BR);
    for (let i = 0; i < 9; i++) {
      const x = 7 + i * 5, h = (i * 3 + f) % 4;
      q.R(x, 8 - h, 4, h + 1, ember[2]); q.R(x, 8 - h, 2, 1, ember[3]);
    }
    q.disc(31, 24, 7, ink[0]); q.disc(31, 24, 6, BR[1]); q.disc(31, 24, 4, ink[1]);
    for (const x of [29, 31, 33]) q.R(x, 22, 1, 5, ember[2]);
    return { c: q.c, ax: 31, ay: 58 };
  }

  // 扑翼机两侧的蒙皮沿翼骨开合，投弹舱始终挂在机腹。击落后画收拢的破翼。
  function drone(f) {
    const q = pen(44, 26), y = [0, 6, 16, 8][f];
    for (const d of [-1, 1]) {
      for (let i = 0; i < 15; i++) {
        const x = 22 + (6 + i) * d, top = 10 + Math.round((y - 10) * i / 14), h = 1 + Math.floor((16 - i) * 0.4);
        q.R(x, top, 1, h + 1, BR[0]); q.R(x, top + 1, 1, h - 1, i % 5 ? SACK[4] : WOOD[4]);
      }
      q.line(22 + 5 * d, 10, 22 + 21 * d, y, BR[0]);
    }
    q.box(12, 8, 20, 9, BR); q.box(9, 10, 8, 7, IR);
    q.R(10, 12, 5, 2, ember[2]); q.px(11, 12, ember[3]); q.box(21, 4, 6, 6, IR);
    q.R(19, 15, 7, 5, IR[0]); q.disc(22, 21, 4.6, ink[0]); q.disc(22, 21, 3.4, IR[2]);
    q.R(21, 19, 2, 2, IR[4]); q.R(28, 10, 2, 5, IR[1]); q.px(24, 6, BR[3]);
    return { c: q.c, ax: 22, ay: 26 };
  }

  // 吊舱的红白降落伞由分瓣弧线、四根缆绳与带铰链的兵箱构成，箱体在风中轻摆。
  function pod(f) {
    const q = pen(42, 60), cx = 21 + walk[f];
    for (const dx of [-19, -8, 8, 19]) q.line(cx + dx, 17, 21 + Math.sign(dx) * 8, 43, IR[0]);
    for (let i = -19; i <= 19; i++) {
      const y = Math.floor(18 - 17 * Math.sqrt(1 - i * i / 361)), k = Math.abs(i);
      const low = 18 - Math.round(Math.sin((k % 10) * Math.PI / 10) * 3);
      const col = k <= 5 || k > 14 ? COAT : SACK;
      q.R(cx + i, y, 1, low - y + 2, ink[0]);
      q.R(cx + i, y + 1, 1, low - y, col[i < -3 ? 3 : 2]);
      if (k < 16) q.px(cx + i, y + 1, col === COAT ? RU[3] : SACK[4]);
    }
    q.box(11, 42, 20, 17, RU); q.box(10, 40, 22, 4, BR);
    q.R(13, 46, 16, 6, IR[0]); q.R(15, 48, 4, 1, ember[3]); q.R(23, 48, 4, 1, ember[3]);
    for (const x of [12, 27]) q.R(x, 43, 2, 16, IR[1]);
    q.R(11, 57, 20, 3, IR[0]); q.R(12, 57, 18, 1, IR[4]);
    return { c: q.c, ax: 21, ay: 60 };
  }

  // 机械犬的膝关节逆折，负载的红顶圆雷与落地实体采用相同轮廓。
  function hound(f) {
    const q = pen(34, 20), k = walk[f];
    for (const [x, d] of [[10, -1], [23, 1]]) for (const j of [-1, 1]) {
      const knee = x - d * 3 + j * k, toe = x + d * 2 - j * k;
      q.line(x, 10, knee, 15, ink[0], 3); q.line(knee, 15, toe, 18, IR[1], 2);
      q.px(knee, 14, BR[2]); q.R(toe - 2, 18, 4, 2, ink[0]);
    }
    q.line(26, 9, 32, 3 + k, IR[1], 2); q.R(31, 2 + k, 3, 2, BR[2]);
    q.box(8, 6, 20, 7, IR); q.box(15, 3, 9, 5, ink); q.R(17, 1, 4, 3, ember[1]); q.R(18, 1, 2, 1, ember[3]);
    q.line(5, 6, 9, 1, IR[0], 3); q.box(2, 4, 10, 8, RU); q.R(0, 9, 6, 4, IR[1]);
    q.R(3, 6, 5, 2, ink[0]); q.R(4, 6, 2, 1, ember[3]); q.px(9, 8, BR[3]);
    return { c: q.c, ax: 17, ay: 20 };
  }

  const MOBS = { crawler: { draw: crawler, frames: 2 }, barrel: { draw: rollBarrel, frames: 8 },
    soldier: { draw: soldier, frames: 4 }, sentry: { draw: sentry, frames: 3 },
    mortar_cart: { draw: mortarCart, frames: 4 }, steam_imp: { draw: steamImp, frames: 4 },
    supply_cart: { draw: supplyCart, frames: 4 }, flank_spider: { draw: spider, frames: 4 },
    cauldron: { draw: cauldron, frames: 4 }, gyro_drone: { draw: drone, frames: 4 },
    paratroop_pod: { draw: pod, frames: 4 }, sapper_hound: { draw: hound, frames: 4 } };

  // 每种只存有限个基准帧。体型与镜头都只在合成时缩放，重复取帧不分配键或画布。
  function mob(kind, frame = 0) {
    const m = MOBS[kind];
    if (!m) return null;
    const i = Math.abs(Math.trunc(frame)) % m.frames;
    return (m.images ??= [])[i] ??= m.draw(i);
  }
  // 散架的碎件（翻滚：按 90° 转四个朝向，像素画不旋转）；scrap = 飞上车的金属片
  const PIECES = {
    gear: (q) => q.disc(3.5, 3.5, 3.4, (u, v) => { const d = Math.hypot(u, v), a = Math.atan2(v, u); return d < 0.3 ? null : d > 0.75 && Math.cos(a * 6) < 0 ? null : u + v < 0 ? BR[3] : BR[1]; }),
    plate: (q) => { q.R(0, 1, 6, 4, IR[0]); q.R(1, 1, 5, 3, IR[2]); q.px(1, 1, IR[4]); q.px(4, 2, IR[4]); },
    spring: (q) => { for (let y = 0; y < 7; y++) q.px(y % 2 ? 3 : 1, y, IR[3]); q.px(2, 0, IR[2]); },
    key: (q) => { q.R(0, 2, 5, 2, BR[2]); q.R(4, 0, 2, 6, BR[1]); q.px(0, 2, BR[3]); },
    wheel: (q) => q.disc(3.5, 3.5, 3.5, (u, v) => { const d = Math.hypot(u, v); return d > 0.7 ? IR[1] : d < 0.25 ? BR[2] : Math.abs(u) < 0.2 || Math.abs(v) < 0.2 ? WOOD[4] : null; }),
    coat: (q) => { q.R(0, 0, 5, 4, COAT[2]); q.R(0, 0, 5, 1, COAT[3]); q.px(2, 2, P.steam[2]); },
    stave: (q) => { q.R(0, 0, 7, 2, RU[2]); q.R(0, 0, 7, 1, RU[3]); q.px(3, 1, IR[1]); },
    // 破坏时留下与外形一致的零件。旋转方向只有四档，复用下面的帧缓存。
    tube: q => { q.box(2, 0, 5, 8, IR); q.R(1, 1, 7, 2, BR[2]); },
    lamp: q => { q.box(1, 0, 6, 8, BR); q.R(2, 2, 4, 4, ember[2]); },
    tank: q => { q.box(0, 1, 8, 6, water); q.R(3, 1, 2, 6, BR[2]); },
    claw: q => { q.line(1, 6, 2, 1, IR[1], 2); q.line(2, 1, 7, 4, RU[2], 2); q.px(2, 1, BR[3]); },
    lip: q => { q.box(0, 1, 8, 5, IR); q.R(0, 1, 8, 2, BR[2]); q.R(0, 5, 4, 1, ember[2]); },
    wing: q => { q.line(0, 7, 7, 0, BR[1], 2); q.line(1, 7, 7, 2, SACK[4], 2); },
    canvas: q => { q.R(0, 2, 7, 4, COAT[3]); q.R(2, 1, 3, 5, SACK[4]); q.R(1, 6, 6, 1, IR[0]); },
    jaw: q => { q.box(1, 1, 7, 4, RU); q.R(0, 5, 5, 2, IR[2]); q.px(2, 2, ember[2]); },
    scrap: (q) => { q.R(0, 0, 3, 3, IR[2]); q.px(0, 0, IR[4]); q.px(2, 2, IR[1]); },
  };
  function piece(type, rot = 0) {
    return cached(`piece:${type}:${rot & 3}`, () => {
      const q = pen(8, 8); (PIECES[type] || PIECES.plate)(q);
      if (!(rot & 3)) return { c: q.c, ax: 4, ay: 4 };
      const o = pen(8, 8); o.g.translate(4, 4); o.g.rotate((rot & 3) * Math.PI / 2); o.g.drawImage(q.c, -4, -4);
      return { c: o.c, ax: 4, ay: 4 };
    });
  }
  // 每种机械散架时掉哪些碎件
  const DEBRIS = { crawler: ['gear', 'plate', 'wheel', 'spring', 'plate'], barrel: ['stave', 'stave', 'plate', 'stave'], soldier: ['coat', 'key', 'spring', 'gear'], sentry: ['wheel', 'plate', 'plate', 'gear', 'spring'],
    mortar_cart: ['tube', 'plate', 'wheel', 'gear'], steam_imp: ['lamp', 'tube', 'spring', 'gear'],
    supply_cart: ['tank', 'stave', 'tank', 'wheel'], flank_spider: ['claw', 'spring', 'claw', 'gear'],
    cauldron: ['lip', 'plate', 'wheel', 'plate', 'lip', 'gear'], gyro_drone: ['wing', 'tube', 'wing', 'gear'],
    paratroop_pod: ['canvas', 'stave', 'canvas', 'spring'], sapper_hound: ['jaw', 'spring', 'claw', 'gear'] };

  return { pen, wrap, WOOD, SACK, MOBS, mob, piece, DEBRIS };
})();
