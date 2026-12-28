// 地形美术：土坡（矿渣堆）、泥地、货箱、碎木的像素画法。战斗（battle.js）和 tools/terrain-lab.html 共用
// 规则同 docs/art-direction.md §9：只有 1px 一种像素、左上 45° 打光、外轮廓 1px 取材质最暗阶（不用纯黑）、
// 不做抗锯齿、不做运行时旋转；细节密度每 4×4 最多 1 个；场景只用中低明度（背景色 bg + 木色 leather），不抢载具
window.SA = window.SA || {};

SA.TerrainArt = (() => {
  const P = SA.PAL, B = P.bg, L = P.leather;
  // 确定性的伪随机：同一个坐标每次画出来都一样
  // 4×4 有序抖动（Bayer）：两种颜色之间按比例渐变，不出现色带和接缝
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const bayer = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  // 静态层：土坡 + 泥地，按世界坐标画（W × H，只画一次）。ground[x] = 这一列的地面高度，GROUND = 平地高度
  function layer(ground, mud, W, H, GROUND, theme = '') {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const px = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    const top = (x) => Math.round(ground[Math.max(0, Math.min(W, x))]);

    // ---- 土坡：矿渣堆 ----
    // 表层：1px 描边（最暗阶）→ 1px 受光边 → 亮层 → 抖动过渡 → 深层；顺着坡面每隔 7px 一道抖动的地层线
    // 朝左上的坡（往右升高）和坡顶受光，朝右下的坡背光暗一阶；受光判断用平滑地面 ±3 列的坡度，避免缓坡上一列亮一列暗
    const gy = (x) => ground[Math.max(0, Math.min(W, x))];
    for (let x = 0; x < W; x++) {
      const t = top(x);
      if (t >= GROUND) continue;
      const sl = gy(x + 3) - gy(x - 3);   // < 0：往右升高（朝左上，受光）；> 0：往右降低（背光）
      const LIT = [B[6], B[5], B[4], B[3], B[2]], SHADE = [B[5], B[4], B[3], B[2], B[1]];
      for (let y = t; y < GROUND; y++) {
        // 受光 → 背光按坡度渐变（坡顶附近用有序抖动过渡），不留一条竖着的接缝
        const k = Math.max(0, Math.min(1, (sl + 0.3) / 1.2));
        const ramp = bayer(x, y) < k ? SHADE : LIT;
        const d = y - t;
        let col = d === 0 ? ramp[0] : d === 1 ? ramp[1] : d < 5 ? ramp[2] : d < 9 ? ((x + y) & 1 ? ramp[2] : ramp[3]) : ramp[3];
        if (d > 6 && (d - 2) % 7 === 0 && (x & 1)) col = ramp[4];   // 地层线：跟着坡面起伏的一道虚线
        if (GROUND - y <= 2) col = B[2];          // 和平地接缝处压暗，像是埋进地里
        px(x, y, col);
      }
      // 外轮廓：头顶 1px；陡的台阶把侧面露出来的那几格也描上
      px(x, t - 1, B[1]);
      for (const n of [x - 1, x + 1]) { const tn = top(n); if (tn > t + 1) px(n, t, B[1], 1, Math.min(tn, GROUND) - t - 1); }
    }
    // 渣堆里嵌的石子和煤块：按 4×4 网格撒，一格最多一个
    for (let gx = 0; gx < W; gx += 4)
      for (let gy = 0; gy < GROUND; gy += 4) {
        const t = top(gx + 1);
        if (gy - t < 4 || gy + 3 >= GROUND - 2) continue;
        const r = hash(gx >> 2, gy >> 2);
        const ox = Math.floor(hash(gx, gy + 3) * 2), oy = Math.floor(hash(gx + 5, gy) * 2);   // 在自己的 4×4 格里错开一点，别排成点阵
        const qx = gx + ox, qy = gy + oy;
        if (r < 0.07) { px(qx, qy, B[5], 2, 1); px(qx, qy + 1, B[4], 2, 1); px(qx + 2, qy + 1, B[1]); px(qx + 1, qy + 2, B[1], 2, 1); }   // 石子：亮面在左上，影子在右下
        else if (r < 0.1) { px(qx, qy, P.dark[1], 2, 2); px(qx, qy, P.dark[3]); }                                  // 煤块
      }

    if (theme === 'snow') {
      // ---- 雪地：厚积霜雪 + 冰蓝雪脊 + 晶亮高光（履带易打滑，四足稳健）----
      for (const [a, b] of mud) {
        for (let x = Math.floor(a); x < b; x++) {
          const e = Math.min(x - a, b - 1 - x);
          const drift = e < 6 ? 1 : e < 16 ? 2 : 3 + ((hash(x >> 3, 2) > 0.65) ? 1 : 0);
          const s = top(x) - drift;
          const depth = Math.min(8, 3 + Math.floor(e / 4));
          px(x, s - 1, '#587187');               // 冰蓝冷影外轮廓
          px(x, s, '#f2f7fb');                   // 受光雪顶
          for (let y = s + 1; y < top(x) + depth; y++) {
            const d = y - s;
            const col = d < 2 ? '#e4eef6' : d < 4 ? '#c5d7e6' : bayer(x, y) < (d - 4) / 5 ? '#7c94a8' : '#a3bacd';
            px(x, y, col);
          }
          if (hash(x, 11) < 0.04 && e > 4) px(x, s, '#ffffff');
          if (hash(x >> 2, 7) < 0.35 && e > 6) px(x, s + 2, '#9eb7cb');
        }
      }
      return c;
    }
    // ---- 泥地：一滩湿泥，微微鼓出地面 ----
    // 泥唇（受光亮边）→ 湿亮的表面带反光条纹 → 深色泥身往地下渗；两头 1px 台阶收窄，外轮廓用最暗阶
    for (const [a, b] of mud) {
      for (let x = Math.floor(a); x < b; x++) {
        const e = Math.min(x - a, b - 1 - x);
        const bump = e < 5 ? 0 : e < 14 ? 1 : 2;               // 鼓出地面的高度：两头贴平，中间最多 2px
        const s = top(x) - bump;
        const depth = Math.min(9, 3 + Math.floor(e / 3));     // 往地下渗的深度
        px(x, s - 1, B[0]);                                   // 外轮廓
        px(x, s, L[2]);                                       // 泥唇：受光的一道亮边
        for (let y = s + 1; y < top(x) + depth; y++) {
          const d = y - s;
          px(x, y, d < 3 ? L[1] : bayer(x, y) < (d - 3) / 6 ? B[1] : L[0]);   // 表面湿亮，越往下越暗
        }
        px(x, top(x) + depth, B[0]);                          // 底边描边
        const r = hash(x >> 3, 5);
        if (r < 0.5 && (x & 7) < 4 && e > 5) px(x, s + 1, P.steam[0]);          // 反光条纹：一段段的
        if (hash(x, 9) < 0.03 && e > 4) px(x, s + 1, P.steam[2]);               // 高光点
      }
      // 两头往外溅出来的几点泥
      for (const [ex, dir] of [[a, -1], [b, 1]])
        for (let i = 0; i < 4; i++) {
          const sx = Math.round(ex + dir * (3 + i * 4 + hash(i, ex) * 3)), sy = top(sx) - 1 - (i & 1);
          px(sx, sy, L[1], 2, 1); px(sx, sy + 1, B[0], 2, 1);
        }
    }
    return c;
  }

  // 货箱：木板 + 浅色边框 + 斜撑 + 铁包角，受损越重裂得越厉害。f = 剩余耐久比例，dx = 挨打 / 被推时的抖动
  function crate(g, x, y, w, h, f, dx = 0) {
    x = Math.round(x + dx); y = Math.round(y);
    const R = (a, b, ww, hh, col) => { g.fillStyle = col; g.fillRect(x + a, y + b, ww, hh); };
    R(0, 0, w, h, L[0]);                                   // 外轮廓（木头的最暗阶）
    R(1, 1, w - 2, h - 2, L[1]);                           // 木板
    for (let yy = 12; yy < h - 3; yy += 12) { R(4, yy, w - 8, 1, L[0]); R(4, yy + 1, w - 8, 1, '#7f5231'); }   // 板缝 + 下一块板的受光边
    R(1, 1, w - 2, 3, L[2]); R(1, 1, 3, h - 2, L[2]);      // 边框：左、上受光
    R(1, h - 4, w - 2, 3, '#55331f'); R(w - 4, 1, 3, h - 2, '#55331f');   // 边框：右、下背光
    R(4, 4, w - 8, 1, L[0]); R(4, 4, 1, h - 8, L[0]);      // 边框内侧的阴影线
    // 斜撑：2px 粗的像素台阶，下面垫 1px 影子
    const n = w - 9;
    for (let i = 0; i <= n; i++) {
      const bx = 4 + i, by = h - 6 - Math.round(i * (h - 11) / n);
      R(bx, by, 1, 2, L[2]); R(bx, by + 2, 1, 1, L[0]);
    }
    // 铁包角：左上高光、右下暗
    for (const [cx, cy] of [[0, 0], [w - 6, 0], [0, h - 6], [w - 6, h - 6]]) {
      R(cx, cy, 6, 6, P.iron[1]); R(cx + 1, cy + 1, 4, 4, P.iron[2]); R(cx + 1, cy + 1, 1, 1, P.iron[4]); R(cx + 4, cy + 4, 1, 1, P.iron[0]);
    }
    // 受损：裂纹（1px 最暗阶），重伤再敲掉一块露出里面
    if (f < 0.66) for (let i = 0; i < 6; i++) R(Math.round(w * 0.35) + i, Math.round(h * 0.2) + (i >> 1) + i, 1, 1, L[0]);
    if (f < 0.33) { R(Math.round(w * 0.55), Math.round(h * 0.45), 9, 7, B[1]); R(Math.round(w * 0.55), Math.round(h * 0.45), 9, 1, L[0]); for (let i = 0; i < 5; i++) R(Math.round(w * 0.2) + i, Math.round(h * 0.7) - i, 1, 1, L[0]); }
  }

  // 碎木：几块木板横七竖八躺在地上（带 1px 轮廓和受光顶边），几颗钉子
  function rubble(g, x0, x1, gy) {
    const pieces = [[0, 0, 16], [12, -3, 12], [24, 0, 18], [x1 - x0 - 16, -1, 14]];
    for (const [ox, oy, len] of pieces) {
      const x = Math.round(x0 + ox), y = Math.round(gy - 4 + oy);
      g.fillStyle = L[0]; g.fillRect(x - 1, y - 1, len + 2, 5);
      g.fillStyle = L[1]; g.fillRect(x, y, len, 3);
      g.fillStyle = L[2]; g.fillRect(x, y, len, 1);
      g.fillStyle = P.iron[3]; g.fillRect(x + 2, y + 1, 1, 1);
    }
  }

  // ---------- 起伏地形（出征，docs/expedition-plan.md §13，取材英格兰黑乡）----------
  // 整块地面都画出来（不再借场景的平地地面纹理）：最上面一条压实的煤渣路（跟着坡走，朝左上的坡受光），下面一层红泥表土（黑乡的埃特鲁里亚泥灰），
  // 再往下是**水平**的岩层（砂岩 / 页岩 / 煤层 / 耐火黏土）——岩层不跟着地形弯，所以坡面、路堑把地层的剖面露出来，那条黑色的就是黑乡出名的「厚煤层」。
  // ground：Float32Array(len + 1)，每列地面高度（世界 y）。o.fill：路堤 [{ x0, x1, natural(x) }]（路下面是煤渣填方，填方下面才是原地面）；
  // o.cut：路堑 [{ x0, x1, depth }]（路两侧砖砌挡土墙，墙顶就是原来的地面）；o.bridge：驼背桥 [{ x0, x1, water }]（桥身砖拱，拱洞里是运河水，water = 水面 y）
  // 返回按 tw 宽切好的块 [{ x, c }]，世界坐标 0～H
  const CIN = ['#1a1817', '#262321', '#332e2b', '#433c37', '#574e47'];   // 煤渣路
  const MARL = ['#2b1a15', '#3b231c', '#4b2d23', '#5c392c'];             // 红泥表土
  // 岩层：彼此只差一两阶（低噪点，不抢车），只有煤层是一条清楚的黑带；越往下越暗，深处几乎是黑的
  const STRATA = [   // [厚度, 主色, 暗边]，自上而下循环；带一点倾角
    [50, '#2f2a24', '#28241f'], [36, '#2a2725', '#242120'], [16, '#151418', '#0f0e12'], [46, '#2d2725', '#272220'],
  ];
  const DEEP = '#141211';
  const PERIOD = STRATA.reduce((a, b) => a + b[0], 0);
  const BRK = ['#2a1712', '#3f2219', '#55301f', '#6a3e2a'], CAP = ['#3a3833', '#55524b', '#6e6a61'];
  const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const RGB = new Map();
  const rgb = (c) => { if (!RGB.has(c)) RGB.set(c, hex(c)); return RGB.get(c); };
  // 表土和下面的水平岩层（nat = 原地面的 y）：表土 18px，再往下按世界 y 取岩层，越深越暗
  function soil(x, y, nat) {
    if (y - nat < 18) return y - nat === 0 ? MARL[3] : y - nat === 17 && bayer(x, y) < 0.5 ? MARL[0] : (hash(x, y) < 0.015 ? MARL[3] : MARL[2]);
    // 水平岩层：按世界 y（带一点倾角）取层；层顶一行暗边；煤层里零星反光
    const k = ((y + x * 0.035) % PERIOD + PERIOD) % PERIOD;
    let acc = 0, band = STRATA[0], edge = false;
    for (const b of STRATA) { if (k < acc + b[0]) { band = b; edge = k - acc < 1; break; } acc += b[0]; }
    let col = edge ? band[2] : band[1];
    if (band === STRATA[2] && !edge && hash(x >> 1, y) < 0.02) col = '#2e2f38';
    const deep = (y - nat - 18) / 150;   // 表土下面 0～150px 慢慢沉进暗处
    if (deep > 0.25 && bayer(x, y) < Math.min(1, (deep - 0.25) * 1.4)) col = DEEP;
    return col;
  }
  // 碎砖坡的坡体：4×3 的碎砖块、石块、黑缝，错开排
  function rubbleCol(x, y) {
    const by = Math.floor(y / 3), bx = (x + (by % 2) * 2) >> 2, v = hash(bx, by);
    if (y % 3 === 0 && hash(bx, by + 7) < 0.6) return '#1c1714';
    return v < 0.16 ? BRK[3] : v < 0.42 ? BRK[2] : v < 0.6 ? CAP[1] : v < 0.78 ? BRK[1] : v < 0.9 ? CAP[0] : '#241e1b';
  }
  const IRN = ['#14161b', '#262a33', '#3a404c', '#59606e'];
  function spanColumn(lx, x, top, sp, put) {
    const u = x - sp.x0, L = sp.x1 - sp.x0, floor = Math.round(sp.natural(x)), pier = u < 12 || L - u < 12;
    for (let y = Math.max(0, top); y < top + 900; y++) {
      const d = y - top;
      let col = null;
      if (y >= floor) col = y === floor ? CIN[3] : soil(x, y, floor + 1);          // 沟底
      if (pier && d >= 7 && y < floor + 4) col = (d % 4 === 3) ? BRK[0] : ((x + ((d >> 2) % 2) * 3) % 6 === 0 ? BRK[1] : BRK[2]);   // 砖桥墩
      if (d === 0) col = CAP[2];
      else if (d < 3) col = IRN[2];
      else if (d < 7) col = d === 4 && x % 6 === 0 ? IRN[3] : IRN[1];           // 桥面大梁 + 铆钉
      else if (d < 27 && !pier) {                                                   // 桁架：上下弦 + 斜腹杆 + 竖杆
        const k = d - 7, m = ((u % 24) + 24) % 24;
        if (k >= 18 || m < 2 || Math.abs(k - m * 0.75) < 1.1 || Math.abs(k - (24 - m) * 0.75) < 1.1) col = k >= 18 ? IRN[1] : IRN[2];
      }
      if (col) put(lx, y, col);
      if (y >= floor + 200) break;
    }
  }
  // 相邻取样点共用一片明暗。坐标越过图块边缘时仍查同一对节点，不逐帧掷点。
  function drift(x, span, seed) {
    const a = Math.floor(x / span), t = x / span - a;
    return hash(a, seed) * (1 - t) + hash(a + 1, seed) * t;
  }

  // 草路、干土和湿泥共用一条近沿。草束只从后沿长出，压暗的旧车辙在坡折处断开，
  // 让车辆刚辗出的印子始终更深。远侧边界容许泥点和草皮穿插，脚掌下的四行严格按实测材质。
  function earthLane(lx, x, top, sl, put, material, at, bend) {
    const grass = material === 'grass', light = sl < -0.4, shade = sl > 0.4;
    const patch = drift(x, 19, 51), tuft = hash(x >> 1, 237);
    const edge = at && (at(x - 10) !== material || at(x + 10) !== material);
    if (grass) {
      const h = Math.floor(Math.max(0, patch - 0.29) * (5 + 9 * tuft) * hash(x, 15));
      for (let i = 1; i <= h; i++)
        put(lx, top - 23 - i, i === h && h > 2 ? '#949851' : i < 3 ? '#465534' : '#687938');
    }
    for (let d = -23; d <= 0; d++) {
      const grain = hash(x >> 1, d), fleck = hash(x >> 2, d >> 1);
      const u = edge && d < -3 ? x + Math.round((hash(d >> 1, 96) - 0.5) * d * 0.82) : x;
      const kind = u === x ? material : at(u);
      const far = d < -10, wear = drift(x, far ? 31 : 21, far ? 74 : 62);
      const groove = d + (far ? 14 : 6) + Math.round((patch - 0.5) * 3);
      const imprint = !bend && wear + fleck * 0.21 > 0.69 && Math.abs(groove) < 2;
      const back = d < -17 - Math.floor(patch * 3) + (fleck > 0.78 ? 1 : 0);
      let col;
      if (kind === 'grass') {
        const moss = patch * 0.5 + fleck * 0.3 + grain * 0.2 + (light ? 0.09 : shade ? -0.07 : 0);
        col = back ? '#465633' : moss < 0.33 ? '#556434' : moss < 0.61 ? '#727c3e' : '#848c46';
        if (imprint) col = groove === 1 ? '#838046' : '#655d36';
        else if (grain > 0.958 && !back) col = '#989949';
        if (!d) col = shade ? '#9b974f' : patch > 0.45 || light ? '#b6ac60' : '#a6a057';
      } else if (kind === 'mud') {
        // 积水只留在低洼处，天光压成几段短且平的灰青色反光，避开接地轮缘。
        const wet = drift(x, 15, far ? 13 : 41) + grain * 0.09;
        col = back ? '#473b2f' : fleck < 0.26 ? '#65472f' : '#785439';
        if (Math.abs(groove) <= 1 + Math.floor(wet * 2) && wet > 0.32) {
          col = wet > 0.68 && groove === 0 ? '#a49b7b' : wet > 0.58 && groove < 1 ? '#6f7163' : '#49382d';
        } else if (grain > 0.924 && !back) col = '#8c6946';
        if (!d) col = patch > 0.56 ? '#a17b52' : '#916b46';
      } else {
        col = back ? '#574937' : fleck < 0.34 ? '#795e40' : light ? '#91744c' : '#856949';
        if (imprint) col = groove === 1 ? '#977854' : '#705436';
        else if (grain > 0.978 && !back) col = '#a68b5e';
        if (!d) col = shade ? '#a98858' : '#c29d65';
      }
      put(lx, top + d, col);
    }
  }

  // 分段场的近岸从接地线下方开始。草皮悬出一截，泥岸顺凹处下垂，
  // 浅土、土团和深处暗面的边界各自起伏，不让每层都跟着路面再描一道坡。
  function earthBank(lx, x, top, H, put, material, at) {
    const grass = material === 'grass', mud = material === 'mud';
    const clod = drift(x, 9, 27), bank = drift(x, 38, 93), chip = hash(x >> 2, 91);
    const nearMud = grass && (at(x - 14) === 'mud' || at(x + 14) === 'mud');
    const lip = Math.round(grass ? 2 + (nearMud ? 2 : 5) * bank + 5 * clod + 2 * chip
      : mud ? 4 + 11 * clod * clod + 4 * chip : 3 + 3 * clod + 2 * chip);
    const shelf = Math.floor(10 + 17 * bank + 6 * clod + 2 * chip);
    const deep = Math.floor(24 + 42 * drift(x, 74, 13) + 9 * drift(x, 21, 115));
    for (let d = 1; d < H - top; d++) {
      const y = top + d;
      let col = '#1b1919';
      if (d <= lip) {
        if (grass) {
          const fringe = d + Math.floor(hash(x, 81) * 3);
          col = fringe < lip * 0.48 ? '#707937' : fringe < lip ? '#4e5c30' : '#35432a';
          if (d <= 2 && chip > 0.38) col = '#8e9047';
        } else if (mud) {
          col = d === lip ? '#302420' : d < lip * 0.43 ? '#68492f' : '#4d3627';
          if (d < lip - 2 && hash(x >> 1, 96) > 0.87) col = '#75543b';
        } else col = d < 3 ? '#77583b' : '#57412e';
      } else if (d <= lip + 2) col = '#2b241e';
      else if (d < deep) {
        // 切面以整块的明暗读厚度。几块斜埋的土团只露出朝左上的小断面。
        const u = x + (d >> 1), q = hash(Math.floor(u / 21), Math.floor(y / 9));
        col = d < shelf ? (q > 0.71 ? '#513c2c' : '#443327') : q > 0.76 ? '#342b24' : '#2d2722';
        if (d >= deep - 8 && d >= shelf) col = '#24201e';
        if (d < shelf && (y + (x >> 3)) % 7 < 2 && hash(x >> 2, y >> 3) > 0.87)
          col = '#695038';
      }
      put(lx, y, col);
    }
  }

  // d=0 是车真正触地的近缘，负值向远侧展开。铺装沿赛道横坐标生成，不改变地形判定。
  function surfaceLane(lx, x, top, sl, put, material, at, bend) {
    if (material === 'dirt' || material === 'grass' || material === 'mud') {
      earthLane(lx, x, top, sl, put, material, at, bend);
      return;
    }
    const tuft = hash(x, 237), patch = hash(x >> 3, 51);
    if (material === 'marsh') {
      const n = Math.floor((0.3 + patch) * tuft * 16);
      for (let i = 0; i < n; i++)
        put(lx, top - 23 - i, i > n - 3 && tuft > 0.71 ? '#ad9250' : '#515d35');
    }
    for (let d = -23; d <= 0; d++) {
      const r = d + 23, grain = hash(x, d), band = hash(x >> 3, d);
      let col;
      if (material === 'stone') {
        const row = Math.floor(r / 8), u = x + row * 13, v = r % 8, k = u % 27;
        const shade = hash(Math.floor(u / 27), row);
        col = shade < 0.23 ? '#686666' : shade < 0.66 ? '#757370' : '#817c74';
        if (!v || !k) col = '#403e40';
        else if (v === 1 || k === 1) col = grain > 0.12 ? '#b5af9d' : '#86847e';
        else if (v === 7 || k === 26) col = '#555456';
        else if (grain < 0.045) col = '#625f5d';
        if (!d && k) col = '#cac2a7';
      } else if (material === 'snow') {
        const rim = Math.floor(3 * patch + 2 * tuft);
        col = r <= rim || d >= -rim ? '#edf0e2' : '#bcced2';
        if (d === -14 || d === -5) col = '#8299ad';
        else if (d === -13 || d === -4) col = '#a2b8c7';
        else if (grain < 0.11) col = '#dae4df';
        else if (band > 0.85) col = '#cedce0';
        if (!d) col = '#fff9e2';
        if (!r && tuft > 0.42) put(lx, top - 24, '#f6f5e7');
      } else if (material === 'ice') {
        // 浮冰表面由几块宽窄不同的反光面组成。裂隙在各片内折转，稀疏的白边留给迎光面。
        const n = Math.floor(x / 137), center = n * 137 + 41 + Math.floor(hash(n, 48) * 52);
        const u = x - center, dir = hash(n, 19) < 0.5 ? -1 : 1;
        const joint = u * dir - (r < 7 ? r : r < 13 ? 7 - (r - 7) * 2 : r - 18);
        const plane = drift(x + 2 * r, 51, 9);
        col = r < 4 ? '#416b80' : r < 9 ? '#548496' : plane > 0.68 ? '#86b7be' : plane > 0.39 ? '#709fac' : '#608fa2';
        if (r > 4 && r < 20 && u * dir > 11 && u * dir + 3 * r < 55) col = '#93c1c4';
        if (r > 2 && (joint === 0 || r > 12 && r < 18 && u * dir + 3 * r === 31)) col = '#3f7185';
        else if (joint === 1 && r > 3) col = '#c2e4dd';
        if ((r === 6 || r === 16) && drift(x, 22, r) > 0.57) col = '#b9dcd8';
        if (!d || !r) col = '#d8eee3';
      } else {
        const wave = hash(x >> 3, d >> 1);
        col = wave > 0.4 ? '#354d43' : '#283f39';
        if (band > 0.82 && r > 4) col = band > 0.95 ? '#9caa7e' : '#627960';
        if (r < 4 && patch > 0.33) col = tuft > 0.7 ? '#78733b' : '#484c2e';
        if (!d) col = '#718b6f';
      }
      put(lx, top + d, col);
    }
    if (material === 'stone' || material === 'ice' || material === 'snow') {
      const face = material === 'stone' ? '#48494d' : material === 'ice' ? '#35576c' : '#8395a9';
      for (let d = 1; d < 6; d++) put(lx, top + d, x % 27 || material !== 'stone' ? face : '#302e32');
    }
  }

  // 采石坡顶台下露出横向砂岩。地表的双辙连续穿过平台，断裂与透光面都在实际接地线以下，
  // 避免把岩缝误读成另一段石板或可以挡住炮口的台阶。碎块逐行退入旧的土层。
  function quarryFace(lx, x, top, sl, put, base) {
    const rise = base - top;
    if (rise <= 19) return;
    const depth = Math.min(64, (rise - 19) * 0.94);
    for (let d = 1; d <= depth; d++) {
      const y = top + d, k = y + Math.floor(x / 45), row = Math.floor(k / 13);
      const grain = hash(x >> 2, y >> 1), joint = (x + 17 * row + Math.floor(y / 4)) % 39;
      const band = k % 13, block = hash(Math.floor((x + 17 * row + Math.floor(y / 4)) / 39), row);
      if (d > 6 && bayer(x, y) > (depth - d) / 9) continue;
      const lit = bayer(x, y) >= (sl + 0.8) / 2;
      let index = block > 0.55 ? 4 : 3;
      if (band === 0 || (joint === 0 && block < 0.76)) index = 1;
      else if (band === 1 || (joint === 1 && block < 0.76)) index = 5;
      else if (band > 10 || grain < 0.1) index--;
      if (d < 4) index = d === 1 ? 6 : 4;
      put(lx, y, B[Math.max(0, index - (lit && d < 28 ? 0 : 1))]);
    }
  }

  // 大落差岩壁按世界标高分层，近处是斜切的断面和崩开的薄片。顶岩倒过来从同一条碰撞线起画，
  // 石笋、悬牙的长度完全由图纸决定，边缘只在岩石内部换色。
  const sandstone = ['#1b171c', '#262026', '#36292c', '#463236', '#5c3d38', '#764d40', '#956044', '#b8794e', '#d09860', '#f1c786'];
  const limestone = ['#10141c', '#161d29', '#1d2836', '#243644', '#324957', '#41616a', '#507e80', '#68a097', '#91bca5', '#c9d6b0'];
  function cliffColumn(lx, x, top, H, put, colors, roof) {
    const wet = colors === limestone, step = roof ? -1 : 1;
    const large = drift(x, 197, 92), shelf = drift(x, 49, 890), chip = drift(x, 9, 356);
    const bevel = 4 + 6 * chip + 9 * shelf, depth = 136 + 138 * large + 58 * shelf;
    // 不同长度的褶皱斜穿地表，裂隙在硬层中止或错开。溶蚀面沿水流留下细长的冷光。
    const tilt = x * (wet ? -0.105 : 0.21) + 64 * large - 14 * shelf + 3 * chip;
    const drip = wet && chip > 0.58 ? 26 + (chip - 0.58) * 261 : 0;
    const count = roof ? top + 1 : H - top;
    for (let i = 0; i < count; i++) {
      const y = top + step * i;
      if (i > depth + 85) { put(lx, y, colors[0]); continue; }
      const z = y + tilt + 3 * drift(x + (y >> 2), 13, 131);
      const fold = z - 151 * Math.floor(z / 151);
      const lamina = fold < 17 ? fold : fold < 23 ? fold - 17 : fold < 68 ? fold - 23
        : fold < 96 ? fold - 68 : fold < 106 ? fold - 96 : fold - 106;
      const u = x + y * (wet ? 0.16 : -0.56) + 7 * drift(y, 47, 54) + 11 * large + 2 * chip;
      const face = drift(u, 47, 211), cut = drift(u + z * 0.16, 17, 719);
      const grain = hash(x >> 2, y >> 1);
      let tone = 3 + Math.floor(2.8 * face) - (fold > 68 && fold < 106 ? 1 : 0);
      if (face > 0.66 && cut > 0.46) tone++;
      if (cut < 0.21 && face < 0.58 || fold < 6) tone--;
      if (lamina < 1.8 && (!wet || cut < 0.57)) tone -= 2;
      else if (lamina < 4 && cut > 0.35 || lamina < 8 && face > 0.59) tone++;
      if (cut < 0.066 + 0.025 * grain && lamina > 4) tone -= 2;
      if (i < bevel) tone += i < 3 ? 2 : 1;
      if (i < drip && grain > 0.32) tone++;
      if (i > depth * 0.25) tone--;
      if (i > depth * 0.47) tone--;
      if (i > depth * 0.72) tone--;
      if (i > depth) tone -= 2;
      if (i > depth + 36) tone -= 2;
      if (i < 90 && grain > 0.95) tone++;
      if (!i) tone = roof ? 8 : 9;
      put(lx, y, colors[Math.max(0, Math.min(9, tone))]);
    }
  }

  // 断崖顶面露出扁平的风化石板，湿洞内只在碎裂的背沿留少量矿物反光。
  function rockRoad(lx, x, top, sl, H, put, cave) {
    const colors = cave ? limestone : sandstone;
    cliffColumn(lx, x, top, H, put, colors, false);
    const fringe = Math.floor(4 * drift(x, 8, 105) + 6 * drift(x, 36, 84));
    for (let d = 1; d <= 15 + fringe; d++) {
      const chip = hash((x + (d >> 1)) >> 3, d >> 2);
      let tone = 6 + (chip > 0.6 ? 1 : 0) - (sl > 1.8 ? 1 : 0);
      if (d < 3 || d === 15 + fringe) tone = 3;
      else if (d >= 14) tone = d < 16 ? 5 : chip < 0.4 ? 4 : 6;
      else if (d < 6 || d === 12 && chip > 0.61) tone++;
      if (d > 4 && chip < 0.1) tone -= 2;
      put(lx, top - d, colors[tone]);
    }
  }

  // 铁道的枕木和两条钢轨咬在同一段纵梁上，桥腹透空。仓顶则用铆接肋板包住设备层。
  // 主支座每四跨落地一次，不随镜头重新排布，倾斜段同样保留竖直吊杆和斜撑。
  function deckColumn(lx, x, top, H, put, rail, girder) {
    const u = x % 96, joint = Math.min(u, 96 - u), pier = Math.abs((x + 96) % 384 - 192);
    const iron = ['#14161e', '#1c222c', '#303843', '#47505b', '#666864', '#988973', '#c9aa77', '#f2d396'];
    const rust = ['#20191b', '#302024', '#50302b', '#754132', '#995735', '#b67640', '#d49f60', '#f2cb8a'];
    const p = rail ? iron : rust;
    const bar = (a, b, c) => { for (let d = a; d <= b; d++) put(lx, top + d, c); };
    if (rail) {
      // 轨背、枕木和轨扣分开受光，近轨的磨亮边压准履带触点。缺口处随实际高程断下去。
      bar(-22, 3, iron[1]);
      const sleeper = x % 19;
      if (sleeper < 13) {
        bar(-25, 1, rust[sleeper < 2 ? 6 : sleeper < 10 ? 4 : 2]);
        if (sleeper === 6 || sleeper === 7) bar(-11, -7, rust[3]);
      }
      for (const y of [-20, -4]) {
        bar(y - 1, y + 5, iron[0]); bar(y, y + 2, iron[4]); bar(y, y, '#ded7b7');
        if (sleeper > 3 && sleeper < 9) bar(y + 3, y + 4, iron[5]);
      }
    } else {
      const seam = x % 43;
      bar(-22, 0, iron[seam < 2 ? 1 : seam < 4 ? 5 : 3]);
      for (const y of [-22, -5]) {
        bar(y, y + 1, iron[5]);
        if (seam === 7 || seam === 36) bar(y + 3, y + 4, iron[1]);
      }
      bar(-1, 0, p[7]);
    }
    // 轨面有断口，纵梁仍跨过缺口承重。按跨端标高拉直腹杆，避免斜撑随着枕木凹折。
    if (rail) {
      bar(1, 20, iron[1]);
      top = girder;
    }
    bar(1, 22, p[1]); bar(4, 16, p[3]); bar(4, 5, p[5]); bar(18, 19, p[4]);
    if (joint < 9) bar(2, 21, p[joint > 6 ? 2 : 4]);
    if (x % 12 < 2) { bar(8, 10, p[1]); bar(8, 8, p[6]); }
    if (!rail) {
      // 深处的百叶和铜管衬在梁架后，管线在交叉钢板的空隙间露出。
      bar(23, H - top - 1, '#1b171c');
      for (let y = 34; y < 168; y += 33) {
        bar(y, y + 23, rust[1]);
        if (joint > 15) { bar(y + 2, y + 4, rust[3]); bar(y + 6, y + 7, rust[2]); }
      }
      for (const y of [52, 73, 158]) {
        bar(y, y + 12, iron[0]); bar(y + 1, y + 8, rust[3]); bar(y + 2, y + 3, rust[5]);
        if (u > 61 && u < 68) bar(y - 2, y + 13, iron[u === 62 ? 4 : 2]);
      }
    }
    // 远腹杆先画，近侧腹杆跨过它。每道纵梁之间露出河谷或下层管道。
    for (const k of [96 - u, u]) {
      bar(k + 13, k + 25, p[0]); bar(k + 15, k + 22, p[2]); bar(k + 15, k + 16, p[4]);
    }
    if (joint < 8) {
      bar(20, 133, p[joint === 7 ? 0 : joint < 4 ? 3 : 2]);
      if (u === 90 || u === 91) bar(22, 126, p[5]);
    }
    bar(114, 128, p[0]); bar(115, 122, p[3]); bar(115, 116, p[5]);
    if (joint < 14) {
      bar(104 + Math.floor(joint * 0.72), 127, p[2]);
      if (joint === 6 || joint === 7) for (const y of [112, 121]) bar(y, y + 1, p[5]);
    }
    for (let d = 129; top + d < H; d++) {
      const span = 17 + Math.min(32, Math.floor((d - 129) * 0.095));
      if (pier > span + 8 && d > 151) break;
      if (d < 151 && pier < 46 || pier < span + 5 && d % 91 < 9)
        put(lx, top + d, p[d === 130 || d % 91 === 1 ? 4 : 1]);
      else if (pier < span) put(lx, top + d, p[pier > span - 5 ? 1 : pier < 5 ? 3 : 2]);
    }
  }

  // 石台近面和断桥河堤共用错缝砌法。石板拼花只落在路面，砖缝垂直于重力，不能顺坡弯成波纹。
  function masonry(lx, x, top, H, put, marble) {
    const shades = marble ? ['#292931','#474451','#756867','#a79a89','#c9beaa','#ebdec5','#fff5d6']
      : ['#181c25','#30292c','#543834','#774838','#9a6246','#be8c60','#e5c897'];
    for (let d = 1; top + d < H; d++) {
      // 广场的承台由大块阴面石材下接，细拼花只在路面。压低石缝反差，留出车轮下方的亮唇。
      if (marble && d >= 26) {
        const row = Math.floor(d / 23), u = (x + (row % 2) * 39) % 78;
        const seam = d % 23 === 0 || !u;
        const k = d > 149 ? 0 : d > 83 ? 1 : 2;
        put(lx, top + d, !k ? shades[0] : seam ? shades[k - 1] : shades[k]);
        continue;
      }
      const y = top + d, row = Math.floor(y / 15), u = (x + (row % 2) * 19) % 38, v = y % 15;
      const tone = hash(Math.floor((x + (row % 2) * 19) / 38), row) < 0.34 ? 1 : 0;
      let k = d < 8 ? 4 : d < 14 ? 2 : d < 23 ? 3 : 1;
      if (d >= 26) {
        k = !v || !u ? 0 : d > 165 ? 1 : (v === 1 || u === 1 ? 4 : 3) - tone - (d > 78 ? 1 : 0);
        if (d > 225) k = 0;
      }
      if (d === 1 || d === 15) k = 5;
      if (d === 7 || d === 21 || d === 23 || d === 25) k = 1;
      if (!u && d < 7) k = 3;
      put(lx, y, shades[k]);
    }
    if (!marble) return;
    // 斜切浅灰纹路跨过大块石板，雨后的光只挂在朝阳一侧，背光拼缝和青铜镶线留出清晰的脚底线。
    for (let d = -31; d <= 0; d++) {
      const v = d + 31, u = (x + (v > 14 ? 33 : 0)) % 76;
      const vein = (x + d * 2 + Math.floor(4 * Math.sin(x / 6 + v / 8))) % 67;
      let k = hash(Math.floor(x / 76), Math.floor(v / 16)) < 0.33 ? 4 : 5;
      if (!v || v === 30 || v === 14 || !u) k = 3;
      else if (v === 1 || !d || u === 1 || v === 15 || vein === 2) k = 6;
      else if (!vein || (vein < 6 && hash(x >> 2, v) < 0.14)) k = 4;
      if (v > 18 && v < 27) {
        const gem = Math.abs(x % 32 - 16) + Math.abs(v - 22) * 3;
        if (gem < 11 || v === 19 || v === 25) k = gem < 7 ? 3 : 2;
      }
      put(lx, top + d, shades[k]);
    }
  }
  // 断桥两侧各留一段砖券。用支座与断唇确定椭圆半径，按极角给楔石分缝。
  // 拱腹内是退到暗处的封砌与水痕，实际通行面和可落水的边界仍然只有图纸给出的那一条。
  function quayColumn(lx, x, top, H, put, quay) {
    const world = x + quay.origin, level = quay.water;
    for (const p of quay.posts) {
      if (p.kind !== 'abutment') continue;
      const dir = Math.sign(p.lip - p.anchor), run = Math.abs(p.lip - p.anchor);
      const dx = (p.lip - world) * dir, pier = dx - run + 42;
      if (dx < 0 || dx > run + 12) continue;
      const r = run - 42, u = dx / r, spring = level + 14, rise = level - p.top + 31;
      const arch = Math.round(spring - rise * Math.sqrt(Math.max(0, 1 - u * u)));
      const band = Math.min(53, 21 + Math.floor(10 * u ** 4));
      const cap = ['#30232a','#593832','#84533b','#a77651','#c89766','#f1ca8e'];
      const first = top + 6, last = Math.min(H, level + 136);
      for (let y = first; y < last; y++) {
        const inner = y - arch, d = y - level;
        let c;
        if (pier >= -12 && pier < 21) {
          // 压顶石下方是迎水的分水墩。脚边的砖色逐渐转冷，最深处并入原河床。
          const edge = pier < -8 || pier > 16, k = (y + 1200) % 16;
          const seam = !k || (pier === (Math.floor(y / 16) % 2 ? 1 : 10));
          c = d > 75 ? '#172230' : d > 4 ? (seam ? '#172834' : edge ? '#22323d' : '#2e4046')
            : d > -13 + hash(x >> 2, 51) * 8 ? (edge ? '#363432' : '#544e3b')
            : seam ? cap[0] : k === 1 ? cap[4] : cap[edge ? 1 : 2];
          if (y < first + 8 || Math.abs(d + 31) < 5 || Math.abs(d - 4) < 3) c = cap[y === first || d === -35 ? 5 : edge ? 1 : 3];
          if (d >= 0 && d < 3) c = '#5a7169';
        } else if (pier < -12 && inner >= -band && inner < 0) {
          const arc = Math.atan2(dx, (spring - y) * r / rise);
          const unit = arc * 13, joint = unit - Math.floor(unit);
          const edge = inner + band;
          c = cap[joint < 0.065 || inner > -3 || edge < 2 ? 0 : joint < 0.13 || edge < 4 ? 5 :
            inner < -6 && edge > 5 ? (Math.floor(unit) % 3 ? 3 : 4) : 2];
        } else if (pier < -12 && inner >= 0) {
          const seam = (x + (Math.floor(y / 11) % 2) * 12) % 26;
          c = inner < 8 ? '#151a24' : inner < 14 ? '#30262a' :
            y % 11 === 0 || !seam ? '#1c212a' : '#312c30';
          if (d >= 0) c = '#172834';
        }
        // 断面露出参差的砌块和湿透的砖心。碎口向结构内部展开，不扩大实际阻挡面。
        const course = Math.floor(y / 11), edge = 47 + Math.floor(hash(course, dir) * 13) - dx;
        if (edge > 0 && d < 100) {
          const dark = edge < 2 || y % 11 === 0 || dx < 31 && y % 11 > 6;
          c = d < -8 ? cap[dark ? 0 : y % 11 < 3 ? 4 : dx < 36 ? 1 : 2] :
            d < 1 ? (dark ? '#393232' : '#555241') : d < 48 ? (dark ? '#182936' : '#2c414a') : '#192b38';
        }
        if (c) put(lx, y, c);
      }
      break;
    }
  }

  // 真实冰床定义薄冰范围。远离冰床的厚冰向岸边压实，水下透光带沿同一光向渐弱。
  // 纹理以场地横坐标取样，滚过缓存图块边界时冰唇、裂隙和水下光斑都能接续。
  function iceBank(lx, x, top, H, put, at, bed) {
    const snow = at(x) === 'snow';
    const bank = Math.max(0, ...[-1, 1].map(dir => {
      for (let n = 0; n < 68; n += 4) if (at(x + n * dir) === 'snow') return 1 - n / 68;
      return 0;
    }));
    const thick = bed ? Math.min(1, Math.max(0, bed.l * 2 * SA.K.CELL - x, x - bed.r * 2 * SA.K.CELL) / 44) : bank;
    // 旧运河保留原土层的水下缓坡。参差的冻土边随深度伸向河心，岸脚不再垂直截断。
    const foot = !bed && bank ? Math.round(13 + 122 * (1 - bank) + 9 * drift(x, 17, 47)) : Infinity;
    const k = Math.round(11 + 6 * drift(x, 37, 84) + 3 * hash(x >> 3, 7));
    const lip = k + Math.round(12 * bank + 16 * thick), soft = Math.round(6 * drift(x, 65, 95));
    const tip = Math.round(5 + 5 * bank + 3 * drift(x, 27, 40));
    for (let d = 1; d < H - top; d++) {
      let c;
      if (d > foot) break;
      if (d > foot - 8) c = d > foot - 4 ? '#25252b' : '#183344';
      else if (d <= lip) {
        const u = x + Math.floor(d * 0.48), n = Math.floor(u / 81);
        const cut = u % 81 - Math.floor(hash(n, 29) * 53);
        let shade = d <= tip ? 4 : d < lip * 0.68 ? 2 : 1;
        if (cut > 0 && cut < 8 + d * 0.2 || d <= tip && hash(x >> 4, 55) > 0.65) shade++;
        if (cut === 0 || d === lip) shade = 0;
        c = d <= 2 ? '#d1ece4' : iceFaces[shade];
        if (d < k * bank) c = d < 3 ? '#fbf8e1' : '#a8c6d5';
      } else if (d < 144) {
        const v = d - soft, u = x - Math.floor(d * 0.44), light = drift(u, 31, 20);
        let index = v < 30 ? 4 : v < 56 ? 3 : v < 89 ? 2 : v < 126 ? 1 : 0;
        if (light > 0.72 + d * 0.002) index++;
        if (light > 0.87 && d < 65) index++;
        c = iceRiver[index];
        if (d < lip + 4) c = '#132e43';
      } else c = iceRiver[0];
      put(lx, top + d, c);
    }
    // 小气泡在冰唇下聚成断续的组，净水里保留足够的空白。
    const cell = Math.floor(x / 103), center = cell * 103 + Math.floor(18 + 65 * hash(cell, 37));
    for (let j = 0; j < 4; j++) {
      const dx = x - center - Math.round(9 * Math.sin(j * 5 + cell));
      const d = 27 + Math.floor(hash(cell, 54) * 21) + 7 * j;
      if (d > lip && d < foot - 8 && Math.abs(dx) < (j ? 1 : 2)) put(lx, top + d, j ? '#6596a6' : '#85b2b8');
    }
    if (snow || !bank) return;
    // 雪舌伸向冰面，边缘按风纹退开，不挪动抓地力变化的分界。
    for (let d = -23; d <= 0; d++) {
      const t = bank * (0.7 + 0.28 * Math.cos(0.34 * d + x * 0.06)) + hash(x >> 1, d >> 1) * 0.23;
      if (t > 0.55) put(lx, top + d, t > 0.73 || !d ? '#e1e8dd' : '#b0cad3');
    }
  }

  const iceFaces = ['#2c556b','#3f7285','#548da0','#70acb6','#97c7c6','#c1e1d8'];
  const iceRiver = ['#101c2b','#112436','#132b40','#16344b','#194059','#1d4a62','#285971'];

  // 潮线两侧是白垩切面，中央一段转为混有燧石和贝壳的湿沙。沉积带横向贯通，裂缝向海面倾斜。
  function beach(lx, x, top, H, put, sand) {
    const lip = Math.floor(9 + 17 * drift(x, 41, 63) + hash(x, 77) * 3);
    const ledge = drift(x, 65, 12), level = Math.floor(11 * ledge);
    for (let d = -27; d < H - top; d++) {
      const y = top + d, driftX = x + Math.floor(d / 4 + 2 * Math.sin(d * 0.19 + ledge));
      const seam = (y + level + 1554) % 37, grain = hash(x >> 1, y >> 1);
      let c;
      if (d <= 0) {
        c = sand ? grain < 0.07 ? '#907656' : grain < 0.48 ? '#b49870' : '#bda37b'
          : grain < 0.15 ? '#989785' : grain < 0.77 ? '#cdc8ae' : '#e0dbc1';
        if (d === -27 || d === 0) c = d ? '#645d52' : '#f8e2ad';
        else if (grain > 0.95) c = grain > 0.983 ? '#f3e7d0' : '#4b5556';
        else if (sand && (d + level) % 9 === 0 && hash(x >> 4, y >> 1) > 0.24) c = '#e1c999';
      // 沙层沿着崖脚堆积成楔，石缝里夹着碎砾。深处也留一条不规则的侵蚀面。
      } else if (d < lip || (x > 20 * 48 - 0.45 * d + 13 * Math.sin(d * 0.11) + 6 * grain &&
          x < 37 * 48 + 0.37 * d - 12 * Math.sin(d * 0.09) - 9 * grain)) {
        c = d < 4 ? '#7a5b41' : d < lip ? (grain > 0.8 ? '#b89c6e' : '#907754')
          : d < 58 ? '#564639' : d < 99 ? '#383432' : '#21232a';
        if (grain > 0.924 && d < 66) c = d < lip ? '#5f5749' : '#70634b';
        if (d === 1) c = '#e0c78f';
      } else {
        const rift = (driftX + 3 * Math.floor(ledge * 13)) % 67;
        c = d < 51 ? '#d1cebb' : d < 95 ? '#aeb4a8' : d < 148 ? '#788889' : d < 242 ? '#4d5b62' : '#2a323c';
        if (d < 162) {
          if (seam < 3 && grain < 0.85) c = '#737e78';
          else if (rift < 4 || (seam < 7 && grain < 0.3)) c = '#85908b';
          else if (rift < 11 && d < 86) c = '#f0e9ce';
          if (d < lip + 3) c = '#565d55';
        }
      }
      put(lx, y, c);
    }
  }
  // 集液槽上是有孔的铸铁格栅；路缘下方每隔一段露出一圈合缝的回油管箍。
  function grating(lx, x, top, put) {
    const joint = x % 87, lip = joint < 8 || joint > 82;
    for (let d = -28; d < 29; d++) {
      let c = '#272932';
      if (d <= 0) {
        if (lip || d % 11 === 0 || (x + d) % 9 < 4) c = '#5c5050';
        if (d === 0 || d === -26 || joint === 7 || joint === 83) c = '#ca8e5c';
        if (lip && (d === -6 || d === -19) && joint % 5 < 2) c = '#d8b073';
      } else if (d >= 5 && d < 22) {
        c = d < 7 ? '#976040' : d < 10 ? '#bc7c4d' : d < 15 ? '#784030' : '#482929';
        if (lip) c = joint === 3 ? '#b0a48a' : joint === 5 || joint === 2 ? '#685e58' : '#413d40';
      } else if (d === 25) c = '#786459';
      put(lx, top + d, c);
    }
  }

  // 局部垮塌只重画断跨。沿用原桥的铆钉、横梁节距和支柱坐标，梁腹随两端实际落差倾斜。
  function brokenDeck(g, ter, l, r, high, low) {
    const w = r - l, img = g.createImageData(w, low - high), D = img.data;
    const put = (x, y, color) => {
      if (y < high || y >= low) return;
      const i = ((y - high) * w + x) * 4, c = rgb(color);
      D[i] = c[0]; D[i + 1] = c[1]; D[i + 2] = c[2]; D[i + 3] = 255;
    };
    for (let x = l; x < r; x++) {
      const u = Math.round(x - ter.x0), top = Math.round(ter.at(x));
      const left = x - u % 96, k = u % 96 / 96, h = ter.at(left) * (1 - k) + ter.at(left + 96) * k;
      deckColumn(x - l, u, top, Math.min(low, top + 174), put, ter.id === 'railway', Math.round(Math.max(top - 7, h)));
    }
    g.putImageData(img, 6, 0);
  }

  function profileTiles(ground, len, H, o = {}, tw = 1280) {
    const gy = (x) => ground[Math.max(0, Math.min(len, x))];
    const within = (list, x) => (list || []).find(r => x >= r.x0 && x <= r.x1);
    const tiles = [];
    // 每块沿用完整像素算法；惰性模式只把生成时机推迟到该块首次进入镜头。
    const render = (tx, w) => {
      const c = document.createElement('canvas'); c.width = w; c.height = H;
      const g = c.getContext('2d'), img = g.createImageData(w, H), D = img.data;
      const put = (x, y, col) => { if (y < 0 || y >= H) return; const i = (y * w + x) * 4, v = rgb(col); D[i] = v[0]; D[i + 1] = v[1]; D[i + 2] = v[2]; D[i + 3] = 255; };
      for (let lx = 0; lx < w; lx++) {
        const x = tx + lx, top = Math.round(gy(x)), sl = gy(x + 3) - gy(x - 3);
        const fill = within(o.fill, x), bridge = within(o.bridge, x), rub = within(o.rubble, x), span = within(o.span, x);
        // 架空桁架桥：桥面 + 铁桁架，桥下镂空（透出后面的田野），沟底照常画土层；两头砖桥墩
        if (span) { spanColumn(lx, x, top, span, put); continue; }
        // 试驾和战役分段场共用同一套车道。出征的煤渣填方、桥梁与地层继续走原有画法。
        if (o.lane) {
          const material = o.materialAt?.(x) || 'dirt';
          if (o.relief) {
            if (o.vaultAt) cliffColumn(lx, x, Math.round(o.vaultAt(x)), H, put, limestone, true);
            if (o.relief === 'tower') SA.TerrainLondonArt.ashlar(lx, x, top, H, put, gy);
            else if (o.relief === 'clock') SA.TerrainLondonArt.deck(lx, x, top, H, put);
            else if (o.relief === 'railway' || o.relief === 'hoist') {
              const l = x - x % 96, h = gy(l) + (gy(l + 96) - gy(l)) * (x - l) / 96;
              deckColumn(lx, x, top, H, put, o.relief === 'railway', Math.round(Math.max(top - 7, h)));
            }
            else if (o.relief === 'parade' || o.relief === 'cutwater') {
              masonry(lx, x, top, H, put, o.relief === 'parade');
              if (o.quay) quayColumn(lx, x, top, H, put, o.quay);
              if (o.relief === 'cutwater') surfaceLane(lx, x, top, sl, put, 'stone', o.materialAt, false);
            } else if (o.relief === 'dover') {
              beach(lx, x, top, H, put, material === 'dirt');
            } else if (o.relief === 'retort') {
              masonry(lx, x, top, H, put, false);
              grating(lx, x, top, put);
            } else if (o.relief === 'ford' || o.relief === 'salient' || o.relief === 'floe' || o.relief === 'hadrian') {
              if (o.relief !== 'floe') earthBank(lx, x, top, H, put, material, o.materialAt);
              surfaceLane(lx, x, top, sl, put, material, o.materialAt, Math.abs(sl) > 3);
              if (o.relief === 'floe') iceBank(lx, x, top, H, put, o.materialAt, o.ice);
            } else {
              rockRoad(lx, x, top, sl, H, put, !!o.vaultAt);
              if (material === 'marsh') surfaceLane(lx, x, top, sl, put, material, o.materialAt, false);
            }
            continue;
          }
          const bend = Math.abs(gy(x - 10) + gy(x + 10) - 2 * gy(x)) > 0.6;
          earthBank(lx, x, top, H, put, material, o.materialAt);
          surfaceLane(lx, x, top, sl, put, material, o.materialAt, bend);
          if (material === 'ice') iceBank(lx, x, top, H, put, o.materialAt);
          if (o.quarry) quarryFace(lx, x, top, sl, put, gy(0));
          continue;
        }
        const nat = fill ? Math.max(top + 7, Math.round(fill.natural(x))) : rub ? Math.max(top + 7, Math.round(rub.natural(x))) : top + 7;
        for (let y = Math.max(0, top); y < H; y++) {
          const d = y - top;
          let col;
          if (d === 0) col = sl < -1.2 ? CIN[4] : sl > 1.2 ? CIN[3] : CIN[4];
          else if (d < 6) col = (d === 3 || d === 5) && (x % 9) < 5 ? CIN[1] : CIN[2];
          else if (d === 6) col = CIN[1];
          else if (bridge && y <= bridge.water + 22) { col = null; }   // 桥身和运河另画
          else if (y < nat) col = rub ? rubbleCol(x, y) : hash(x >> 1, y >> 1) < 0.04 ? CIN[3] : (y === nat - 1 ? CIN[0] : CIN[1]);   // 碎砖坡 / 路堤的煤渣填方
          else col = soil(x, y, nat);
          if (col) put(lx, y, col);
        }
        // 驼背桥：桥身砖拱，拱洞里是暗处和运河水
        if (bridge) {
          const mid = (bridge.x0 + bridge.x1) / 2, half = (bridge.x1 - bridge.x0) / 2, span = half * 0.62, archTop = bridge.water - 30;
          for (let y = top + 7; y < H; y++) {
            const u = (x - mid) / span, archY = archTop + (1 - Math.sqrt(Math.max(0, 1 - u * u))) * 30, inArch = Math.abs(u) < 1 && y > archY;
            let col;
            if (y > bridge.water + 22) break;   // 运河底以下交给上面的岩层
            if (y >= bridge.water) col = y === bridge.water ? '#2a5a62' : y < bridge.water + 4 && (x + y) % 6 === 0 ? '#1e4048' : y > bridge.water + 18 ? MARL[0] : '#13282e';
            else if (inArch) col = y - archY < 2 ? '#0a0d10' : '#121417';
            else if (Math.abs(u) < 1.12 && Math.abs(y - archY) < 2.5 && y < bridge.water) col = CAP[1];   // 拱圈石
            else col = (y - top) % 5 === 0 ? BRK[0] : ((x + ((y - top) / 5 | 0) * 4) % 9 === 0 ? BRK[0] : BRK[2]);
            put(lx, y, col);
          }
          // 桥栏：路后面一道矮砖墙 + 压顶石
          for (let y = top - 9; y < top; y++) put(lx, y, y === top - 9 ? CAP[2] : y === top - 8 ? CAP[1] : (y - top) % 4 === 0 ? BRK[0] : BRK[1]);
        }
        // 路堑：路两侧的砖砌挡土墙（画在路后面，墙顶 = 原来的地面），每 80px 一根扶壁
        const cut = within(o.cut, x);
        if (cut) {
          const ramp = Math.min(1, (x - cut.x0) / 60, (cut.x1 - x) / 60), h = Math.round(cut.depth * Math.max(0, ramp));
          const pier = (x - cut.x0) % 80 < 9;
          for (let y = top - h; y < top; y++) {
            const r = y - (top - h);
            put(lx, y, r < 2 ? CAP[r ? 1 : 2] : pier ? (r % 5 === 0 ? BRK[1] : BRK[3]) : ((top - y) % 5 === 0 ? BRK[0] : ((x + ((top - y) / 5 | 0) * 4) % 10 === 0 ? BRK[0] : BRK[2])));
          }
        }
      }
      g.putImageData(img, 0, 0);
      return c;
    };
    for (let tx = 0; tx <= len; tx += tw) {
      const w = Math.min(tw, len - tx + 1);
      if (o.lazy) {
        let c;
        // 画面缩到一半以下时，给相邻画布留两列完全相同的过绘区，避免分数像素透出一条背景。
        const paintWidth = o.bleed ? Math.min(len - tx + 1, w + 2) : w;
        // 捕获未加边缘偏移的 tx；调用方调整 tile.x 时不会改变像素的世界坐标。
        tiles.push({ x: tx, width: w, get c() { return c || (c = render(tx, paintWidth)); } });
      } else tiles.push({ x: tx, c: render(tx, w) });
    }
    return tiles;
  }


  // ---------- 阶段 4 维多利亚工业像素地形（高架、斜坡、山体隧道、巨石、飘动战旗、雪地、单桥界桩）----------
  // 立体高架 / 单桥：受光钢轨顶面 + 铆钉大梁 + 镂空 X 铁桁架 + 红砖桥墩（下层平地通透可见）
  function viaduct(g, upper, groundAt, GROUND, spansNow) {
    // 可破坏桥从开局就按实际支点排布，断墩前后共用一套节点，邻跨不会突然换形。
    if (spansNow) return SA.TerrainFinish.truss(g, upper, spansNow, groundAt);
    const x0 = Math.round(upper.x0), x1 = Math.round(upper.x1), w = x1 - x0;
    if (w <= 0) return;
    const top = Math.round(groundAt((x0 + x1) / 2) - upper.h);
    const R = (x, yy, ww, hh, col) => { g.fillStyle = col; g.fillRect(x, yy, ww, hh); };
    // 1. 砖砌桥墩（两端 + 每 ~180px 一根，落到地面以下 2px）
    const spans = Math.max(1, Math.round(w / 180));
    for (let i = 0; i <= spans; i++) {
      const y = top;
      const px = Math.round(x0 + (w - 14) * (i / spans));
      const floor = Math.round(groundAt(px + 7));
      const ph = Math.max(0, floor - (y + 10));
      if (ph <= 0) continue;
      R(px - 1, y + 10, 16, ph + 2, BRK[0]);
      R(px, y + 10, 14, ph + 1, BRK[2]);
      R(px, y + 10, 3, ph, BRK[3]);
      R(px + 11, y + 10, 3, ph, BRK[1]);
      for (let yy = y + 14; yy < floor; yy += 6) {
        R(px, yy, 14, 1, BRK[0]);
        R(px + ((yy / 6) % 2 ? 4 : 9), yy - 5, 1, 5, BRK[1]);
      }
      // 墩顶压顶石
      R(px - 2, y + 9, 18, 3, CAP[0]);
      R(px - 1, y + 9, 16, 1, CAP[2]);
    }
    // 2. 桥下通透 X 型铁桁架（仅高 18px，不挡下层走车视线）
    const y = top;
    const trussH = Math.min(20, Math.max(10, GROUND - y - 12));
    const step = 24;
    R(x0, y + 9 + trussH, w, 3, IRN[0]);
    R(x0, y + 10 + trussH, w, 1, IRN[2]);
    g.strokeStyle = IRN[1]; g.lineWidth = 2;
    g.beginPath();
    for (let sx = x0; sx < x1; sx += step) {
      const ex = Math.min(x1, sx + step);
      g.moveTo(sx + 1, y + 10); g.lineTo(sx + 1, y + 10 + trussH);
      g.moveTo(sx + 1, y + 10); g.lineTo(ex - 1, y + 10 + trussH);
      g.moveTo(ex - 1, y + 10); g.lineTo(sx + 1, y + 10 + trussH);
    }
    g.stroke();
    g.strokeStyle = IRN[3]; g.lineWidth = 1;
    g.beginPath();
    for (let sx = x0; sx < x1; sx += step) {
      const ex = Math.min(x1, sx + step);
      g.moveTo(sx, y + 10); g.lineTo(ex - 2, y + 9 + trussH);
    }
    g.stroke();
    // 3. 桥面大梁 + 受光钢板 + 枕木与黄铜铆钉
    R(x0 - 2, y - 4, w + 4, 14, IRN[0]);
    R(x0 - 1, y - 3, w + 2, 2, CAP[2]);      // 顶面受光钢轨
    R(x0 - 1, y - 1, w + 2, 3, L[2]);        // 枕木桥面
    R(x0 - 1, y + 2, w + 2, 7, IRN[2]);      // 主工字钢腹板
    R(x0 - 1, y + 7, w + 2, 2, IRN[1]);
    for (let rx = x0 + 6; rx < x1 - 4; rx += 12) {
      R(rx, y - 1, 2, 3, L[0]);              // 枕木缝
      R(rx, y + 4, 2, 2, P.brass[2]);        // 黄铜铆钉
      R(rx, y + 4, 1, 1, P.brass[3]);
    }
  }

  // 分叉爬坡斜坡：钢梁斜桥 + 防滑肋条 + 轻钢支架 + 入口黄铜微箭头提示（零文字）
  function ramp(g, r, groundAt, GROUND, t = 0) {
    const x0 = Math.round(r.x0), x1 = Math.round(r.x1), w = Math.max(1, x1 - x0);
    const y0 = Math.round(groundAt(x0)), y1 = Math.round(y0 - r.h);
    const upRight = r.h >= 0;
    // 下方轻钢三角支架（通透不压抑）
    g.save();
    g.strokeStyle = IRN[0]; g.lineWidth = 3;
    g.beginPath();
    for (let k = 1; k <= 3; k++) {
      const f = k / 4, sx = Math.round(x0 + w * f), sy = Math.round(y0 + (y1 - y0) * f);
      const gy = Math.round(groundAt(sx));
      g.moveTo(sx, sy + 4); g.lineTo(sx, gy);
    }
    g.stroke();
    g.strokeStyle = IRN[2]; g.lineWidth = 1.5;
    g.beginPath();
    for (let k = 1; k <= 3; k++) {
      const f = k / 4, sx = Math.round(x0 + w * f), sy = Math.round(y0 + (y1 - y0) * f);
      const gy = Math.round(groundAt(sx));
      g.moveTo(sx - 1, sy + 4); g.lineTo(sx - 1, gy);
    }
    g.stroke();
    // 斜坡主体钢梁（厚 9px）
    g.fillStyle = IRN[0];
    g.beginPath();
    g.moveTo(x0, y0 - 2); g.lineTo(x1, y1 - 2); g.lineTo(x1, y1 + 8); g.lineTo(x0, y0 + 8); g.closePath(); g.fill();
    g.fillStyle = IRN[2];
    g.beginPath();
    g.moveTo(x0, y0 - 1); g.lineTo(x1, y1 - 1); g.lineTo(x1, y1 + 6); g.lineTo(x0, y0 + 6); g.closePath(); g.fill();
    // 坡面防滑钢肋（受光）
    g.strokeStyle = CAP[2]; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x0, y0 - 1); g.lineTo(x1, y1 - 1); g.stroke();
    for (let i = 1; i < 8; i++) {
      const f = i / 8, sx = Math.round(x0 + w * f), sy = Math.round(y0 + (y1 - y0) * f);
      g.fillStyle = P.brass[2]; g.fillRect(sx - 1, sy - 2, 3, 2);
    }
    // 岔口脉动小黄铜上箭头（提示按上键爬坡，不写废话）
    const entryX = upRight ? x0 + 14 : x1 - 14;
    const entryY = Math.round(groundAt(entryX) - 22 - Math.sin(t * 4) * 3);
    g.globalAlpha = 0.72 + Math.sin(t * 4) * 0.22;
    g.fillStyle = P.dark[0];
    g.beginPath(); g.moveTo(entryX, entryY - 7); g.lineTo(entryX - 7, entryY + 2); g.lineTo(entryX + 7, entryY + 2); g.closePath(); g.fill();
    g.fillStyle = P.brass[3];
    g.beginPath(); g.moveTo(entryX, entryY - 5); g.lineTo(entryX - 5, entryY + 1); g.lineTo(entryX + 5, entryY + 1); g.closePath(); g.fill();
    g.restore();
  }

  // 山体隧道顶盖：维多利亚红砖石拱券 + 夯土山体顶盖 + 两侧暗影洞柱 + 工字钢铆钉护顶
  function tunnelRoof(g, roof, GROUND) {
    const x0 = Math.round(roof.x0), x1 = Math.round(roof.x1), w = Math.max(20, x1 - x0);
    const y = Math.round(roof.y);
    const R = (x, yy, ww, hh, col) => { g.fillStyle = col; g.fillRect(x, yy, ww, hh); };
    // 1. 隧道后景两侧石砌拱柱（轻暗底，不遮挡洞内战车，反而把洞内立体感拉满）
    const pillarW = 18;
    const ph = Math.max(0, GROUND - (y + 22));
    for (const px of [x0, x1 - pillarW]) {
      R(px, y + 22, pillarW, ph, 'rgba(26,22,20,0.72)');
      R(px, y + 22, 3, ph, CAP[1]);
      R(px + pillarW - 3, y + 22, 3, ph, CAP[0]);
      for (let yy = y + 28; yy < GROUND; yy += 12) R(px + 2, yy, pillarW - 4, 1, 'rgba(12,10,9,0.65)');
    }
    // 2. 山体隆起土石顶帽（穹顶轮廓，说明上面是厚山体，彻底挡高抛）
    g.save();
    g.fillStyle = B[1];
    g.beginPath();
    g.moveTo(x0 - 8, y + 4);
    g.quadraticCurveTo(x0 + w * 0.25, y - 34, x0 + w * 0.5, y - 40);
    g.quadraticCurveTo(x0 + w * 0.75, y - 34, x1 + 8, y + 4);
    g.closePath();
    g.fill();
    g.fillStyle = B[3];
    g.beginPath();
    g.moveTo(x0 - 4, y + 3);
    g.quadraticCurveTo(x0 + w * 0.25, y - 30, x0 + w * 0.5, y - 35);
    g.quadraticCurveTo(x0 + w * 0.75, y - 30, x1 + 4, y + 3);
    g.closePath();
    g.fill();
    // 左侧受光坡脊高光
    g.strokeStyle = B[5]; g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x0 - 3, y + 1);
    g.quadraticCurveTo(x0 + w * 0.25, y - 30, x0 + w * 0.5, y - 35);
    g.stroke();
    g.restore();
    // 3. 厚重红砖石拱顶梁 + 工字钢铆钉护底
    R(x0 - 6, y, w + 12, 16, BRK[0]);
    R(x0 - 4, y + 2, w + 8, 12, BRK[2]);
    R(x0 - 4, y + 2, w + 8, 2, BRK[3]);
    for (let bx = x0; bx < x1; bx += 14) {
      R(bx, y + 2, 1, 6, BRK[0]);
      R(bx + 7, y + 8, 1, 6, BRK[0]);
    }
    R(x0 - 4, y + 8, w + 8, 1, BRK[0]);
    // 底部加固钢梁（防落石/防穿顶）
    R(x0 - 4, y + 15, w + 8, 9, IRN[0]);
    R(x0 - 3, y + 16, w + 6, 6, IRN[2]);
    R(x0 - 3, y + 16, w + 6, 1, IRN[3]);
    for (let rx = x0 + 4; rx < x1 - 4; rx += 16) {
      R(rx, y + 18, 2, 2, P.brass[2]);
      R(rx, y + 18, 1, 1, P.brass[3]);
    }
  }

  // 硬质挡弹巨石：多切面斜角花岗岩（左上受光、右下暗面、裂纹与接地阴影）
  function rock(g, rk) {
    const x0 = Math.round(rk.x0), y0 = Math.round(rk.y0), w = Math.max(12, Math.round(rk.x1 - rk.x0)), h = Math.max(12, Math.round(rk.y1 - rk.y0));
    const cx = x0 + w * 0.5;
    g.save();
    // 接地暗影
    g.fillStyle = 'rgba(10,12,16,0.42)';
    g.fillRect(x0 - 4, y0 + h - 3, w + 8, 5);
    // 外轮廓多边形
    const pts = [
      [x0 + 2, y0 + h], [x0, y0 + h * 0.42], [x0 + w * 0.18, y0 + h * 0.08],
      [cx + w * 0.1, y0], [x0 + w * 0.88, y0 + h * 0.18], [x0 + w, y0 + h * 0.58], [x0 + w - 2, y0 + h]
    ];
    g.fillStyle = '#25282e';
    g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.fill();
    // 岩石中灰主体
    g.fillStyle = '#4e545e';
    g.beginPath();
    pts.forEach(([px, py], i) => {
      const ix = px + (px < cx ? 2 : -2), iy = py + (py < y0 + h * 0.5 ? 2 : -1);
      i ? g.lineTo(ix, iy) : g.moveTo(ix, iy);
    });
    g.closePath(); g.fill();
    // 左上受光切面
    g.fillStyle = '#79818d';
    g.beginPath();
    g.moveTo(x0 + 3, y0 + h * 0.44); g.lineTo(x0 + w * 0.2, y0 + h * 0.11);
    g.lineTo(cx + w * 0.08, y0 + 2); g.lineTo(cx - w * 0.05, y0 + h * 0.42);
    g.closePath(); g.fill();
    // 右下背光暗切面
    g.fillStyle = '#363b44';
    g.beginPath();
    g.moveTo(cx + w * 0.06, y0 + h * 0.36); g.lineTo(x0 + w * 0.85, y0 + h * 0.21);
    g.lineTo(x0 + w - 2, y0 + h * 0.58); g.lineTo(x0 + w - 4, y0 + h - 2); g.lineTo(cx - w * 0.08, y0 + h - 2);
    g.closePath(); g.fill();
    // 顶部受光棱线与天然石缝
    g.strokeStyle = '#9aa3b0'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x0 + w * 0.2, y0 + h * 0.11); g.lineTo(cx + w * 0.08, y0 + 2); g.stroke();
    g.strokeStyle = '#25282e'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(cx - w * 0.12, y0 + h * 0.35); g.lineTo(cx + w * 0.06, y0 + h * 0.56); g.lineTo(cx - w * 0.04, y0 + h * 0.78); g.stroke();
    g.restore();
  }

  // 夺旗赛飘动战旗：石座 + 黄铜矛头木铁旗杆 + 随风波浪燕尾战旗 + 占领进度微环
  function flag(g, fl, groundAt, t = 0, progress = 0) {
    const x = Math.round(fl.x), gy = Math.round(groundAt(x)), h = 92, topY = gy - h;
    const isP = fl.side === 'p';
    const mainCol = isP ? '#2f8a92' : '#b53a30';
    const hiCol = isP ? '#58c0c8' : '#e06458';
    const shCol = isP ? '#1d5b61' : '#78221b';
    const dir = isP ? 1 : -1;
    // 底座石台
    g.fillStyle = CAP[0]; g.fillRect(x - 9, gy - 6, 18, 7);
    g.fillStyle = CAP[2]; g.fillRect(x - 8, gy - 6, 16, 2);
    // 旗杆 + 顶部黄铜矛头
    g.fillStyle = P.dark[0]; g.fillRect(x - 2, topY, 5, h - 5);
    g.fillStyle = L[2]; g.fillRect(x - 1, topY + 2, 2, h - 7);
    g.fillStyle = P.brass[1]; g.fillRect(x - 2, topY - 6, 5, 7);
    g.fillStyle = P.brass[3]; g.fillRect(x - 1, topY - 8, 3, 4);
    // 随风分段波浪飘动燕尾战旗
    const flagW = 36, flagH = 22;
    for (let i = 0; i < flagW; i += 2) {
      const f = i / flagW;
      const wave = Math.round(Math.sin(t * 5.2 - f * 4.5 + (isP ? 0 : 2)) * (1.2 + f * 3.2));
      const cut = f > 0.72 ? Math.round((f - 0.72) / 0.28 * 6) : 0; // 燕尾缺口
      const px = x + (dir > 0 ? 3 + i : -3 - i - 2);
      const py = topY + 3 + wave;
      const col = Math.sin(t * 5.2 - f * 4.5) > 0.35 ? hiCol : Math.sin(t * 5.2 - f * 4.5) < -0.35 ? shCol : mainCol;
      g.fillStyle = P.dark[0]; g.fillRect(px, py - 1, 2, flagH + 2);
      g.fillStyle = col;
      if (cut > 0) {
        const half = Math.max(1, Math.floor((flagH - cut * 2) / 2));
        g.fillRect(px, py, 2, half);
        g.fillRect(px, py + flagH - half, 2, half);
      } else {
        g.fillRect(px, py, 2, flagH);
      }
      // 金色边饰与中徽
      g.fillStyle = P.brass[3];
      g.fillRect(px, py, 2, 2);
      g.fillRect(px, py + flagH - 2, 2, 2);
      if (i >= 10 && i <= 18) g.fillRect(px, py + Math.floor(flagH / 2) - 2, 2, 4);
    }
    // 占领进度微环（仅 progress > 0 时出现）
    if (progress > 0.01) {
      g.save();
      g.strokeStyle = 'rgba(12,16,22,0.75)'; g.lineWidth = 4;
      g.beginPath(); g.arc(x, topY - 16, 8, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#ffdf78'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(x, topY - 16, 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, progress)); g.stroke();
      g.restore();
    }
  }

  // 单桥阵线守卫防线界桩（低调清晰，无大字横幅）
  function bridgeLine(g, x, y, t = 0) {
    const px = Math.round(x), py = Math.round(y);
    g.save();
    g.strokeStyle = `rgba(246,196,92,${0.45 + Math.sin(t * 3.5) * 0.2})`;
    g.lineWidth = 2;
    g.setLineDash([5, 5]);
    g.beginPath(); g.moveTo(px, py - 56); g.lineTo(px, py); g.stroke();
    g.setLineDash([]);
    g.fillStyle = IRN[0]; g.fillRect(px - 3, py - 24, 6, 24);
    g.fillStyle = P.brass[2]; g.fillRect(px - 2, py - 23, 4, 18);
    g.fillStyle = P.fire[3]; g.fillRect(px - 2, py - 27, 4, 4);
    g.restore();
  }

  // 挡弹物只在实心截面里落笔。砖墙与树干共用一像素边界，窗口和树冠之间没有额外的可疑轮廓。
  // 只缓存静态像素，车身掠过时的透明度、受击碎屑都在本帧的世界层处理。
  const solidTiles = new WeakMap();
  function solidTile(piece, ter) {
    const c = document.createElement('canvas');
    const w = c.width = Math.max(1, Math.round(piece.x1) - Math.round(piece.x0));
    const h = c.height = Math.max(1, Math.round(piece.y1) - Math.round(piece.y0));
    const g = c.getContext('2d'), tree = piece.kind === 'trunk';
    if (tree && ter.works?.stairs) {
      g.translate(w / 2, w / 2);
      SA.TerrainLondonArt.log(SA.TerrainMachinery.pen(g), w / 2, true);
      solidTiles.set(piece, c);
      return c;
    }
    const rect = (x, y, a, b, col) => { g.fillStyle = col; g.fillRect(x, y, a, b); };
    // 广场的灯柱、石栏和战壕麻袋依照同一实心轮廓生成。玻璃灯罩只在柱顶亮一小片，绝不另画射界。
    if (piece.kind === 'lamp' || piece.kind === 'rail' || piece.kind === 'bags') {
      if (piece.kind === 'lamp') {
        rect(1, 0, w - 2, h, '#1b2529'); rect(2, 4, 1, h - 6, '#83968a');
        rect(0, 5, w, 17, '#302d2b'); rect(1, 6, w - 2, 12, '#df9b4e');
        rect(2, 6, 2, 10, '#fff3b5');
        for (const y of [3, 20, 24, h - 23, h - 6]) {
          rect(0, y, w, 4, '#25262b'); rect(1, y, w - 3, 1, '#c79755');
        }
        rect(0, h - 18, w, 12, '#223238'); rect(1, h - 18, 2, 12, '#566864');
      } else if (piece.kind === 'rail') {
        rect(0, 0, w, h, '#544f4c'); rect(1, 1, w - 2, h - 3, '#978878');
        for (let u = 2; u < w; u += 11) {
          rect(u, 4, 7, h - 8, '#ded0aa'); rect(u + 4, 5, 2, h - 11, '#ab9a84');
          rect(u + 1, 6, 1, h - 11, '#fbebcb');
        }
        for (const y of [1, h - 6]) {
          rect(1, y, w - 2, 4, '#bfa991'); rect(1, y, w - 2, 1, '#fff3d0');
        }
      } else {
        for (let y = h - 10, j = 0; y > -10; y -= 9, j++) {
          for (let u = -(j % 2) * 11; u < w; u += 23) {
            const v = Math.max(0, y + (hash(u, j) < 0.4 ? 1 : 0));
            rect(u + 1, v, 21, 11, '#382c26'); rect(u, v + 2, 23, 7, '#382c26');
            rect(u + 1, v + 2, 21, 6, '#8e6d49'); rect(u + 3, v + 1, 16, 5, '#b79461');
            rect(u + 4, v + 1, 12, 1, '#e5bb73'); rect(u + 19, v + 3, 1, 5, '#5c4835');
            rect(u + 3, v + 4, 5, 1, '#917045'); rect(u + 8, v + 7, 10, 1, '#655039');
          }
        }
      }
      solidTiles.set(piece, c);
      return c;
    }
    if (piece.kind === 'roman' || piece.kind === 'chalk') {
      const old = piece.kind === 'roman', seed = Math.floor(piece.x0);
      rect(0, 0, w, h, old ? '#2b2b25' : '#4d5454');
      for (let y = 1; y < h - 1; y++) {
        const row = (h - y) % 11, chip = Math.floor(4 * drift(y, 8, seed));
        const k = hash(seed, Math.floor((h - y) / 11));
        if (!row && old) continue;
        rect(1, y, w - 2, 1, old ? k < 0.6 ? '#777365' : '#605d51' : '#adb3a8');
        rect(1, y, chip + 2, 1, old ? '#968b70' : '#edead0');
        rect(w - chip - 2, y, chip + 1, 1, old ? '#464941' : '#717f7c');
        if (old && row === 10) rect(1, y, w - chip - 2, 1, '#b1aa8e');
        if (y < 4 + chip) rect(1, y, w - 2, 1, old ? y < 3 ? '#9b9d58' : '#556032' : '#fff5d5');
        if (!old) rect(11 + chip + (y >> 2), y, 2, 1, '#868e88');
      }
      solidTiles.set(piece, c);
      return c;
    }
    if (piece.kind === 'iron' || piece.kind === 'basalt') {
      // 遮挡边界和火控截面等大。岩柱从根部向上劈裂，墩座与悬吊配重共用铸铁外壳和铜质包边。
      if (piece.kind === 'basalt') {
        rect(0, 0, w, h, '#24242d');
        for (let y = 1; y < h - 1; y++) {
          const n = Math.floor(piece.x0);
          const edge = Math.floor(w * (0.09 + 0.29 * drift(y, 14, n)));
          const joint = Math.floor(w * (0.32 + 0.4 * drift(y, 17, n + 6)));
          rect(1, y, w - 2, 1, '#3c3a41');
          rect(2, y, joint - 1, 1, y % 23 < 2 ? '#4f4b4b' : '#646066');
          rect(1, y, edge, 1, '#827873');
          if (y < h * 0.55) rect(1, y, Math.min(2, edge), 1, '#baaa90');
          if (y > 9 && y < h - 7) rect(joint, y, y > h * 0.69 ? 4 : 2, 1, '#29252d');
          if (y < 5) rect(1, y, w - 2, 1, y === 1 ? '#e4cc99' : '#9e9177');
          if (y > h - 8) rect(1, y, w - 2, 1, '#343137');
        }
      } else {
        rect(0, 0, w, h, '#171921'); rect(2, 2, w - 4, h - 4, '#49434a');
        for (let x = 3; x < w - 4; x += 16) {
          rect(x, 5, 3, h - 10, '#302a2e'); rect(x + 3, 6, 3, h - 12, '#706059');
          rect(x + 6, 6, 5, h - 12, '#99512e'); rect(x + 6, 6, 1, h - 13, '#c78041');
        }
        for (const y of [1, h - 10]) {
          rect(1, y, w - 2, 9, '#171921'); rect(2, y, w - 4, 7, '#755134');
          rect(2, y, w - 4, 2, '#d5974e');
          for (let x = 5; x < w - 5; x += 12) {
            rect(x, y + 3, 3, 4, '#302125'); rect(x, y + 3, 2, 2, '#e7b66b');
          }
        }
        rect(1, 1, 1, h - 2, '#d3a468'); rect(w - 4, 3, 3, h - 6, '#29232a');
      }
      solidTiles.set(piece, c);
      return c;
    }
    if (tree) {
      // 左侧削皮处露出金褐色木质，右侧树皮压暗。断枝的年轮、钉痕与根部苔色不改变挡弹边界。
      rect(0, 0, w, h, '#513529');
      for (let x = 1; x < w - 1; x += 4) {
        const lit = x < w * 0.55;
        for (let y = 4; y < h; ) {
          const n = hash(x + piece.x0, y), len = 9 + Math.floor(n * 21);
          const u = x + (n > 0.56 ? 1 : 0);
          rect(u, y, 3, len, lit ? '#865436' : '#65402d');
          rect(u, y, 1, len - 2, lit ? '#af7744' : '#805332');
          rect(u + 2, y + 4, 1, len - 5, n < 0.5 ? '#613d2b' : '#492e23');
          y += len;
        }
      }
      rect(1, 1, w - 2, 4, '#a8713f');
      rect(4, 2, w - 8, 2, '#d29956');
      for (let y = 18; y + 14 < h; y += 43) {
        const x = Math.floor(w * (0.25 + hash(y, h) * 0.45));
        rect(x - 2, y, 5, 10, '#40291f'); rect(x - 3, y + 2, 7, 6, '#40291f');
        rect(x - 2, y + 2, 5, 5, '#c3874e'); rect(x - 1, y + 3, 3, 3, '#72432c');
      }
      for (let x = 2; x < w; x += 3) {
        const dy = Math.floor(3 + 10 * hash(x, 56));
        rect(x, h - dy, 2, dy, '#45462c'); rect(x, h - dy, 2, 2, '#7f783f');
      }
    } else {
      // 错缝耐火砖。顶沿磨亮、裂口和暗角固定在砖面，底脚用铁箍和两颗铆钉压在平台上。
      rect(0, 0, w, h, '#50382f');
      for (let y = 5, row = 0; y < h - 5; y += 7, row++) {
        for (let x = 1 - (row % 2) * 6; x < w; x += 12) {
          const k = hash(x + piece.x0, y);
          rect(x, y, 11, 6, k > 0.59 ? '#a85437' : k > 0.24 ? '#92472f' : '#803f31');
          rect(x, y, 10, 1, '#cc8052'); rect(x, y + 1, 1, 4, '#b56743');
          rect(x + 1, y + 5, 10, 1, '#733829');
          if (k > 0.72) rect(x + 3, y + 2, 2, 1, '#d08651');
          if (k < 0.26) rect(x + 7, y + 4, 3, 1, '#62382a');
        }
      }
      rect(w - 5, 5, 4, h - 6, '#512d2b77');
      rect(1, 1, w - 2, 3, '#be7749'); rect(3, 2, w - 9, 1, '#eaac69');
      rect(w - 7, 1, 1, 3, '#663d31');
      rect(1, h - 7, w - 2, 6, '#463b39'); rect(1, h - 6, w - 2, 1, '#86756a');
      for (const x of [4, w - 7]) {
        rect(x, h - 5, 3, 3, '#312524'); rect(x, h - 5, 2, 2, '#a88855'); rect(x, h - 5, 1, 1, '#e5be78');
      }
    }
    const outline = tree ? '#30251e' : '#382728';
    rect(0, 0, 1, h, outline); rect(w - 1, 0, 1, h, outline);
    rect(0, 0, w, 1, outline); rect(0, h - 1, w, 1, outline);
    if (w > 3) rect(1, 1, 1, h - 2, tree ? '#c38d4e' : '#df925a');
    rect(1, 1, w - 2, 1, tree ? '#e0b56b' : '#f5c784');
    solidTiles.set(piece, c);
    return c;
  }

  // 底图完整地画在车后方。车前仅把真正重叠的部分薄薄补一遍，原有炮口、座舱与脚掌始终可见。
  function solid(g, ter, piece, cars) {
    // 铁丝空隙与机关的活动件在各自的世界层绘制，不能再铺一块实心砖墙。
    if (piece.role && piece.role !== 'gate') return;
    const tile = solidTiles.get(piece) || solidTile(piece, ter);
    const x = Math.round(piece.x0), y = Math.round(piece.y0), w = tile.width, h = tile.height;
    if (!cars) {
      if (Math.abs(piece.y1 - ter.at((piece.x0 + piece.x1) / 2)) < 0.1) {
        g.fillStyle = '#221c1a77'; g.fillRect(x - 4, y + h, w + 13, 3);
        g.fillStyle = '#211b1bdd'; g.fillRect(x - 1, y + h - 1, w + 4, 2);
      }
      g.drawImage(tile, x, y);
      if (piece.hp < piece.max * 0.78) {
        const depth = Math.floor(h * (1 - piece.hp / piece.max));
        for (let i = 0; i < depth; i++) {
          const u = Math.floor(w / 2 + Math.sin(i * 0.27) * Math.min(w / 4, 4) - i % 3);
          g.fillStyle = '#211c22'; g.fillRect(x + u, y + i, 2, 1);
          if (i % 5 < 3) { g.fillStyle = '#d8aa75'; g.fillRect(x + u - 1, y + i, 1, 1); }
        }
      }
      return;
    }
    let overlap = false;
    for (const box of cars) {
      if (box.x1 < x || box.x0 > x + w || box.y1 < y || box.y0 > y + h) continue;
      if (!overlap) { g.save(); g.beginPath(); overlap = true; }
      g.rect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
    }
    if (!overlap) return;
    g.clip();
    g.globalAlpha = 0.17; g.drawImage(tile, x, y);
    g.globalAlpha = 0.78;
    g.drawImage(tile, 0, 0, w, 2, x, y, w, 2);
    g.drawImage(tile, 0, 2, 2, h - 2, x, y + 2, 2, h - 2);
    g.drawImage(tile, w - 1, 2, 1, h - 2, x + w - 1, y + 2, 1, h - 2);
    g.restore();
  }

  // 只读战斗给出的真实支点。每局独立留下一小段车辙，碎屑按世界位置和痕迹年龄绘制，
  // 不回写路况，不占用战斗或武器的随机序列，暂停时也不重复生成。
  function roadTraces() {
    const last = new WeakMap(), marks = [], bows = [];
    const colors = { dirt: '#b69464', grass: '#a3a346', mud: '#603e29', stone: '#beb29b',
      snow: '#ecf6ed', ice: '#d9fdff', marsh: '#97b7a1' };
    function stamp(car, p, t) {
      const foot = !!p.spec, key = foot ? p : car, x = Math.round(p.x), y = Math.round(p.y);
      const prev = last.get(key), kind = p.material;
      if (prev && prev.kind === kind && Math.abs(x - prev.x) < (foot ? 3 : 6)) return;
      last.set(key, { x, kind });
      if (Math.abs(car.vx) < 2 && !foot) return;
      const skid = Math.abs(car.roadSlip) > 3, brake = car.roadBrake && Math.abs(car.vx) > 25;
      const start = !brake && car.dir && Math.abs(car.vx) < 55;
      if (kind === 'stone' && !brake || kind === 'ice' && !skid || kind === 'dirt' && !start && !brake) return;
      const life = kind === 'marsh' ? 0.72 : kind === 'snow' ? 3.6 : kind === 'dirt' || kind === 'stone' ? 0.32 : 1.65;
      const dir = Math.sign(car.vx) || 1;
      marks.push({ x, y, dir, kind, foot, t, life, far: p.index >= 2, burst: skid || brake || foot || start });
      if (marks.length > 192) marks.shift();
    }
    function step(cars, t) {
      while (marks.length && marks[0].t + marks[0].life < t) marks.shift();
      bows.length = 0;
      for (const car of cars) {
        if (!car.support || car.dead) continue;
        let rear, nose;
        for (const p of car.support.points) {
          if (p.spec) {
            if (!p.load) last.delete(p);
            else stamp(car, p, t);
          } else if (p.load) {
            if (!rear || (p.x - rear.x) * car.vx < 0) rear = p;
            if (!nose || (p.x - nose.x) * car.vx > 0) nose = p;
          }
        }
        if (rear) stamp(car, rear, t);
        if (nose?.material === 'snow' && Math.abs(car.vx) > 8)
          bows.push({ x: nose.x, y: nose.y, dir: Math.sign(car.vx), size: Math.min(1, Math.abs(car.vx) / 100) });
      }
    }

    function draw(g, t) {
      g.save();
      // 迎雪侧从当前承重的第一只轮子推开一卷雪。倒车时跟着换侧，脚掌仍只留下单独的脚印。
      for (const { x, y, dir, size } of bows) {
        for (let i = 0; i < 22; i++) {
          const k = i / 22, rise = Math.round((12 + 3 * Math.sin(t * 24 + i)) * size * (1 - k * k));
          const u = Math.round(x + dir * i * size), v = Math.round(y) - rise;
          g.fillStyle = '#a2bece'; g.fillRect(u, v, 2, rise + 1);
          g.fillStyle = '#fffdf0'; g.fillRect(u, v, 2, 3);
          const fly = (t * 3.7 + 0.137 * i) % 1;
          g.fillRect(Math.round(u + dir * fly * 14 * size), v - Math.round(46 * fly * (1 - fly) * size), 2, 2);
        }
      }
      for (const mark of marks) {
        const { x, y, dir, kind, foot, life } = mark, age = t - mark.t;
        if (age > life) continue;
        const fade = Math.min(1, 2 * (1 - age / life)), xx = x - (foot ? 5 : 3);
        g.globalAlpha = fade;
        if (kind === 'marsh') {
          // 两笔弧形水圈，从脚心向外扩张，上下略错开以保持浅水面的透视。
          const r = Math.round(3 + age * 33);
          g.fillStyle = '#9eb39a';
          for (const sign of [-1, 1]) for (let k = 0; k < 4; k++) {
            const w = Math.round(r * Math.sqrt(1 - (k / 4) ** 2));
            g.fillRect(x + sign * w - 2, y - 6 + k, 4, 1);
            g.fillRect(x + sign * w - 2, y - 6 - k, 4, 1);
          }
        } else if (kind !== 'dirt' && kind !== 'stone') {
          // 履带压出双槽，近、远排脚印分别留在自己这一侧。冰上仅在打滑时留下细痕。
          const w = foot ? 10 : 7;
          for (const far of [true, false]) {
            if (foot && far !== mark.far) continue;
            const h = y - (far ? 14 : 4);
            g.fillStyle = kind === 'snow' ? '#829caf' : kind === 'grass' ? '#544428'
              : kind === 'ice' ? '#e4fcff' : '#342620';
            g.fillRect(xx, h, w, kind === 'ice' ? 1 : 3);
            g.fillStyle = kind === 'snow' ? '#eaf2ed' : kind === 'grass' ? '#989344'
              : kind === 'ice' ? '#9dd3df' : '#a37649';
            g.fillRect(xx, h - 1, w, 1);
            if (foot) g.fillRect(xx - 1, h, 2, 2);
            else g.fillRect(xx + 2, h, 1, 2);
          }
        }
        if (age >= 0.26 || !mark.burst) continue;
        g.fillStyle = colors[kind];
        g.globalAlpha = (1 - age / 0.26) * (kind === 'dirt' ? 0.45 : 0.94);
        for (let i = 0; i < 3; i++) {
          const u = hash(x, i), dx = Math.round(age * dir * (28 + 70 * u));
          const dy = Math.round(age * (58 + 44 * hash(i, x)) - 285 * age * age);
          if (dy < 0) continue;
          const size = kind === 'dirt' ? 2 + Math.floor(age * 12) : 1 + Math.round(u);
          g.fillRect(x - dx, y - 2 - dy, kind === 'grass' ? 3 : size, size);
        }
      }
      g.restore();
    }

    // 泥边只贴在仍有载荷的轮缘或脚掌下端，离开泥地即消退，不能把车体其他部分涂黑。
    function rims(g, cars) {
      g.save();
      for (const car of cars) for (const p of car.support?.points || []) {
        if (!p.load || p.material !== 'mud') continue;
        const x = Math.round(p.x), y = Math.round(p.y), h = 2 + Math.floor(hash(x >> 2, 57) * 3);
        g.fillStyle = '#4d301f'; g.fillRect(x - 3, y - h, 6, h);
        g.fillStyle = '#9a714b'; g.fillRect(x - 2, y - h, 3, 1);
      }
      g.restore();
    }
    return { step, draw, rims };
  }

  return { layer, crate, rubble, profileTiles, brokenDeck, roadTraces, solid, viaduct, ramp, tunnelRoof, rock, flag, bridgeLine };
})();
