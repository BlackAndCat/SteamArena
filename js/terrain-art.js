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
    // 这层只有实色像素。按原顺序写进地表附近的窄带，免去每个石粒、泥点各调一次画笔。
    // 最厚积雪和顶边共占上方五行，向下留出九行泥层和底边，长路线也不申请整幅像素缓冲。
    let peak = GROUND, bottom = GROUND;
    for (let x = 0; x < W; x++) {
      if (ground[x] < peak) peak = ground[x];
      if (ground[x] > bottom) bottom = ground[x];
    }
    const y0 = Math.max(0, Math.round(peak) - 5), y1 = Math.min(H, Math.round(bottom) + 10);
    const strip = g.createImageData(W, y1 - y0), data = strip.data;
    function px(x, y, col, w = 1, h = 1) {
      const v = rgb(col);
      for (let row = y; row < y + h; row++) for (let u = x; u < x + w; u++) {
        // 坡脚轮廓和泥滴可以伸出画幅。越界列不得绕回相邻行。
        if (u < 0 || u >= W || row < y0 || row >= y1) continue;
        const i = ((row - y0) * W + u) * 4;
        data[i] = v[0]; data[i + 1] = v[1]; data[i + 2] = v[2]; data[i + 3] = 255;
      }
    }
    const top = (x) => Math.round(ground[Math.max(0, Math.min(W, x))]);

    // ---- 土坡：矿渣堆 ----
    // 表层：1px 描边（最暗阶）→ 1px 受光边 → 亮层 → 抖动过渡 → 深层；顺着坡面每隔 7px 一道抖动的地层线
    // 朝左上的坡（往右升高）和坡顶受光，朝右下的坡背光暗一阶；受光判断用平滑地面 ±3 列的坡度，避免缓坡上一列亮一列暗
    const gy = (x) => ground[Math.max(0, Math.min(W, x))];
    // 土坡、矿坑低处与跑道同色。仅在朝光坡和平台内侧提亮两行，保留原有暗轮廓和背坡。
    const brightRim = theme === 'hills' || theme === 'mine';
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
        if (brightRim && sl <= 0 && d < 2) col = d ? B[6] : '#998367';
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
      g.putImageData(strip, 0, y0);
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
    g.putImageData(strip, 0, y0);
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

  // ---------- 起伏地形（出征，49eb83a:docs/expedition-plan.md §13，取材英格兰黑乡）----------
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
  // 按宿主的字节顺序缓存不透明色，贴片逐点写入时不用拆成四个通道。镂空处仍保留全零。
  const opaque = new Map();
  function ink32(col) {
    let value = opaque.get(col);
    if (value === undefined) {
      value = new Uint32Array(Uint8ClampedArray.of(...rgb(col), 255).buffer)[0];
      opaque.set(col, value);
    }
    return value;
  }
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

  // 侧面只认车轮实际接地的一条线。草束三两成簇，泥洼只在缓坡积一小截水光。
  // 所有支撑色块向下生长，挖掉后可以直接透出背景。
  function earthLane(lx, x, top, sl, put, material) {
    const crest = drift(x, 17, 51), grass = material === 'grass', mud = material === 'mud';
    if (grass && crest > 0.58) {
      const n = Math.floor(x / 9), j = x - n * 9;
      const blade = Math.floor((crest - 0.52) * (j < 4 ? j * 5 : 16 - j * 2) * (0.6 + hash(n, 7)));
      for (let d = 1; d <= blade; d++) put(lx, top - d, d > 3 ? '#a3ad56' : '#788639');
    }
    const wet = mud && Math.abs(sl) < 0.9 && crest > 0.64;
    const rim = grass ? '#c2bf64' : wet ? '#abd0bf' : mud ? '#b68758' : '#d5ad70';
    const face = grass ? '#788639' : wet ? '#568285' : mud ? '#764d33' : '#936844';
    for (let d = 0; d < 4; d++) put(lx, top + d, d < 2 ? rim : face);
  }

  // 上层保留材质识别色，下面只用两块厚薄不同的土层。草根垂下，干土断成块，湿泥较平。
  function earthBank(lx, x, top, H, put, material, wave = drift) {
    const grass = material === 'grass', mud = material === 'mud', snow = material === 'snow';
    const lip = Math.round(grass ? 6 + 7 * wave(x, 8, 27) + 3 * hash(x >> 2, 7)
      : snow ? 8 + 7 * wave(x, 24, 65) : 5 + 5 * wave(x, 18, 27));
    const seam = Math.round(15 + 15 * wave(x, 45, 93) + 4 * hash(x >> 4, 16));
    const base = Math.round(35 + 34 * wave(x, 91, 13) + 7 * wave(x, 18, 25));
    const edge = grass ? '#526433' : mud ? '#583b2b' : snow ? '#a3bdcb' : '#705039';
    for (let d = 1; d < H - top; d++) {
      const col = d < lip ? edge : d < lip + 2 ? '#282326' : d < seam ? (mud ? '#4c352c' : '#513a2b')
        : d < base ? '#332826' : '#211e21';
      put(lx, top + d, col);
    }
  }

  // 干土长坡的剖面。薄土壳贴着实测坡面，下面的沉积层向低处增厚，峰顶则露出较深的风化带。
  // 土砾按原始横坐标分组。每列独立求交，跨贴片只画同一颗砾石，挖坑仍由破坏层整列裁掉。
  function dryBank(lx, x, top, sl, H, put, peak, rise, len) {
    // 主图和平接块都只在末两格向起点前的同一段地层收拢。中段取样不变，跨内部贴片不回绕。
    const t = Math.max(0, 1 - (len - x) / 96);
    const stratum = (span, seed) => {
      const a = drift(x, span, seed);
      return t ? a + (drift(x - len - 1, span, seed) - a) * t : a;
    };
    const chip = stratum(8, 96), fold = stratum(29, 37), bowl = stratum(119, 73);
    const lip = Math.round(6 + 6 * chip + 3 * fold);
    const clay = Math.round(18 + 13 * fold + 6 * bowl + 3 * chip - 0.035 * rise);
    const silt = Math.round(clay + 9 + 24 * stratum(62, 51) + 5 * chip);
    const bed = Math.round(68 + 48 * bowl + 16 * fold + rise * 0.18);
    const lens = Math.round(56 + 33 * stratum(83, 705) + 4 * chip + 0.27 * rise);
    const thick = Math.round(27 * stratum(59, 244) - 13);
    const lit = sl < 0.45, shade = peak ? '#30272a' : '#392825', seam = peak ? '#483430' : '#523629';
    for (let d = 4; d < H - top; d++) {
      let col = '#1b171c';
      if (d < lip) col = lit ? '#92633e' : '#745038';
      else if (d < lip + 2) col = '#38272a';
      else if (d < clay) col = lit ? '#68442f' : '#56392d';
      else if (d < silt) col = d < clay + 3 && fold > 0.57 ? '#714932' : seam;
      else if (d < bed) col = d >= lens && d < lens + thick ? (d < lens + 2 ? seam : '#292125') : shade;
      else if (d < bed + 21 + 14 * chip) col = '#241e22';
      put(lx, top + d, col);
    }
    for (let row = 0; row < 4; row++) {
      const w = 22 + 15 * row, u = x + row * 11, key = Math.floor(u / w);
      const r = hash(key, 718 + row);
      if (r < 0.49) continue;
      const a = 2 + Math.floor(w * 0.16 * r), dx = u - key * w - Math.floor(w * (0.25 + hash(key, row) * 0.5));
      if (Math.abs(dx) > a || x - dx - a < 0 || x - dx + a > len) continue;
      const y = top + 14 + row * 17 + Math.round(hash(key, row + 17) * 23 - dx * 0.17);
      const h = Math.round((1 - Math.abs(dx / a) ** 1.6) * (1.5 + row));
      for (let j = -h; j <= h; j++) put(lx, y + j, j === -h && dx < 0 ? (row ? '#644734' : '#a3744e')
        : j === h ? '#231d20' : row ? '#44312c' : '#50312a');
    }
    earthLane(lx, x, top, sl, put, 'dirt');
  }

  // 材质靠侧边形状区分。冰的透光切面、雪冠、石块的拼缝都从真实着地点开始。
  function surfaceLane(lx, x, top, sl, put, material) {
    if (material === 'dirt' || material === 'grass' || material === 'mud') {
      earthLane(lx, x, top, sl, put, material);
      return;
    }
    if (material === 'marsh') {
      const h = Math.floor(Math.max(0, drift(x, 25, 15) - 0.49) * hash(x >> 1, 237) * 26);
      for (let d = 1; d <= h; d++) put(lx, top - d, d > 7 ? '#aa9556' : '#606535');
      for (let d = 0; d < 7; d++) put(lx, top + d, d < 2 ? '#879d80' : '#334944');
    } else if (material === 'stone') {
      const u = x % 49, seam = u < 2;
      for (let d = 0; d < 10; d++) put(lx, top + d, d < 2 ? '#dac9a9' : seam || d > 7 ? '#353239'
        : hash(Math.floor(x / 49), 27) > 0.5 ? '#81776b' : '#756d67');
    } else if (material === 'snow') {
      const h = Math.round(3 + 3 * drift(x, 12, 51));
      for (let d = 0; d < h; d++) put(lx, top + d, d < 2 ? '#fffbea' : '#e2eaeb');
    } else if (material === 'ice') put(lx, top, '#e9fff7');
  }

  // 采石沟的斜层沿世界标高伸展。层内只保留几处短错缝，避免岩墙看起来像铺好的砖。
  function quarryFace(lx, x, top, put, base) {
    const depth = Math.min(79, base - top - 10);
    for (let d = 4; d < depth; d++) {
      const y = top + d, u = y + Math.floor(x / 10), row = Math.floor(u / 22);
      const k = u - row * 22, joint = (x + row * 57 + 2 * k) % 104;
      const c = d < 8 ? '#895638' : d >= depth - 6 ? '#3d2c29' : k < 2 || (joint < 3 && k < 15) ? '#492e28'
        : k < 6 && d < 38 ? '#aa7148' : d < 37 ? '#774832' : '#59382d';
      put(lx, y, c);
    }
  }

  // 断崖取砂岩沉积层的长短错断，洞壁取石灰岩的溶槽和短水痕。顶岩从同一条碰撞线反向生长，
  // 石笋、悬牙的长度完全由图纸决定，最亮的一线只留给实际边缘。
  const sandstone = ['#1b171c', '#262026', '#36292c', '#463236', '#5c3d38', '#764d40', '#956044', '#b8794e', '#d09860', '#f1c786'];
  const limestone = ['#10141c', '#161d29', '#1d2836', '#243644', '#324957', '#41616a', '#507e80', '#68a097', '#91bca5', '#c9d6b0'];
  function cliffColumn(lx, x, top, H, put, colors, roof) {
    const wet = colors === limestone, step = roof ? -1 : 1;
    const large = drift(x, 197, 92), shelf = drift(x, 59, 890), chip = drift(x, 11, 356);
    const depth = 143 + 86 * large + 36 * shelf;
    const tilt = x * (wet ? -0.083 : 0.17) + 42 * large - 13 * shelf + 3 * chip;
    const seep = wet ? Math.max(0, (shelf - 0.45) * 151 + 14 * chip) : 0;
    const count = roof ? top + 1 : H - top;
    for (let i = 0; i < count; i++) {
      const y = top + step * i;
      if (i > depth) { put(lx, y, colors[0]); continue; }
      // 按世界标高分层，陡坡仍能切开层面。每层的短裂缝只延伸到下一层，避免整屏竖条。
      const z = y + tilt, bed = Math.floor(z / 149), band = z - 149 * bed;
      const split = 38 + shelf * 31, upper = band < split;
      const seam = upper ? band : band - split;
      const cut = x + bed * 87 + (upper ? 29 : 0), block = Math.floor(cut / 151);
      const splitAt = hash(block, bed * 2 + (upper ? 1 : 0));
      const joint = cut - 151 * block - 47 - splitAt * 58 + chip * 4
        + Math.min(44, seam) * (wet ? splitAt - 0.4 : -0.64) + Math.max(0, seam - 21) * 0.38;
      let tone = i < depth * 0.24 ? 4 : i < depth * 0.56 ? 3 : i < depth * 0.83 ? 2 : 1;
      if (upper && !wet) tone--;
      if (seam < 2 + 2 * chip && (!wet || shelf < 0.33)) tone--;
      else if (seam < 7 + 5 * large && !wet && shelf > 0.33) tone++;
      if (joint >= 0 && joint < 5 - seam * 0.1 && seam < 11 + splitAt * 35 && (!wet || shelf < 0.36)) tone--;
      if (wet && i < seep * (0.4 + chip)) {
        tone++;
        if (chip > 0.72 && i < seep * 0.81) tone++;
      }
      if (i < 6 + 11 * chip) tone = i < 3 ? 7 : 5;
      if (!i) tone = roof ? 8 : 9;
      put(lx, y, colors[Math.max(0, tone)]);
    }
  }

  // 风化层沿实测山脊向下收，破口上方与洞内保留透空。
  function rockRoad(lx, x, top, sl, H, put, cave) {
    const colors = cave ? limestone : sandstone;
    cliffColumn(lx, x, top, H, put, colors, false);
    const fringe = Math.floor(6 + 4 * drift(x, 12, 105) + 5 * drift(x, 38, 84));
    for (let d = 1; d < fringe; d++) {
      const shade = sl > 1.8 || hash(x >> 4, 8) < 0.35;
      put(lx, top + d, colors[d === 1 ? 9 : d < 4 ? 7 : shade ? 4 : 5]);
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
    // 纵梁压在触地沿之下。枕木朝侧面露出短木头，检修板是一整条生锈的窄边。
    if (rail) {
      const sleeper = x % 23, y = Math.max(top + 9, girder);
      bar(0, y - top, iron[1]);
      bar(0, 1, '#ded7b7');
      bar(2, 3, iron[4]);
      if (sleeper < 15) bar(4, 8, rust[sleeper < 2 ? 5 : 3]);
      top = y;
    } else bar(0, 0, p[7]);
    bar(1, 22, p[1]); bar(4, 16, p[3]); bar(4, 5, p[5]); bar(18, 19, p[4]);
    if (joint < 9) bar(2, 21, p[joint > 6 ? 2 : 4]);
    if (x % 12 < 2) { bar(8, 10, p[1]); bar(8, 8, p[6]); }
    if (!rail) {
      // 卷扬台下不铺管道，封板退暗，留下清楚的支架剪影。
      bar(23, H - top - 1, '#1b171c');
      if (joint > 15) bar(24, 112, '#281f22');
    }
    // 远腹杆先画，近侧腹杆压在上方。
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
    if (marble) {
      // 两道大理石踏步用上下错缝的大块料石。石英脉跨过整块板，铜边和深凹槽将白地面从车后分开。
      const tones = ['#302f3b', '#504b54', '#857d79', '#b2aaa0', '#d2cec5', '#ebeae3', '#fffcf0'];
      for (let d = 0; top + d < H; d++) {
        const row = Math.floor((d - 8) / 39), v = (d + 31) % 39, tile = x + 64 * (row & 1);
        const slab = Math.floor(tile / 128), u = tile - slab * 128;
        const seam = u < 2 || v < 2, edge = u < 4 || v < 4;
        // 邻石的脉线不连续，阶面深处只保留砌缝。向左延伸到负坐标时也采用相同的分块。
        const vein = d < 86 && Math.abs(u - 20 - 74 * hash(slab, row) +
          (v - 19) * (slab % 3 ? 1.3 : -0.85) + 5 * Math.sin(d * 0.24 + slab)) < 1.3;
        const k = d < 8 ? (d < 3 ? 6 : d < 6 ? 5 : 3)
          : d < 86 ? (seam ? 3 : edge ? 6 : vein ? (row ? 3 : 4) : row ? 4 : 5)
          : d < 91 ? 5 : d < 98 ? 2 : d < 107 ? 4 : d < 116 ? 3 : d < 162 ? (seam ? 1 : 2) : d < 190 ? 1 : 0;
        const fillet = d === 92 || d === 93;
        put(lx, top + d, fillet ? '#c69a55' : tones[k]);
      }
      return;
    }
    const shades = ['#181c25','#30292c','#543834','#774838','#9a6246','#be8c60','#e5c897'];
    for (let d = 1; top + d < H; d++) {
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

  // 河心的透冰只容得下受力裂纹。两侧岸冰在冰床边界立即加厚，雪下冰芯则楔进岸石。
  // x 已是图纸内坐标。床端受保护的采样点和负重后的实际洞宽仍由破坏层绘制。
  function riverBank(lx, x, top, H, put, at, bed, wave, bankX) {
    const unit = 2 * SA.K.CELL, left = bed.l * unit, right = bed.r * unit;
    // 平接块从所在一岸接续，块内零点并非图纸左端。雪层波形和深层岩缝均跨过块边。
    const bank = bankX ?? x, joint = bankX == null ? x : bankX + Math.round(x * 141 / 128);
    const thin = bank >= left && bank < right, out = Math.max(left - bank, bank - right);
    const snow = at(x) === 'snow', roll = wave(x, 73, 39), chip = wave(x, 14, 14);
    const shelf = Math.max(0, Math.min(1, (212 - out) / 115));
    const lip = thin ? 11 + Math.round(2 * chip) :
      Math.round(18 + 9 * roll + 4 * chip + 17 * shelf - Math.max(0, 11 - out * 0.82));
    let cap = snow ? 8 + Math.round(7 * chip) : 0;
    if (snow) for (let n = 2; n < 36; n += 3) {
      if (at(x - n) !== 'snow' || at(x + n) !== 'snow') { cap = Math.min(cap, 3 + Math.floor(n / 3)); break; }
    }
    // 白浊的夹层沿岸冰底缘错开，短亮边留在厚冰内。河心不画装饰裂纹。
    const block = Math.floor(out / 87), tint = hash(block, bank < left ? 41 : 39);
    const edge = out - block * 87 - Math.floor(24 + 40 * tint);
    const mist = Math.round(7 + 7 * roll + 4 * chip);
    const foot = 145 - out + Math.round(21 * roll - 13 * chip);
    const stratum = Math.round(24 * wave(x, 109, 81) + 4 * chip + top * 0.27);
    const deep = Math.round(58 + 24 * wave(x, 160, 78) + 6 * roll);
    const bend = bank < left ? 71 : 97, shelfEnd = 40 + 12 * chip;
    const tide = Math.round(78 + 17 * roll + 16 * chip);
    // 每列只在冰层和迎水石面求纹理；深处只剩同一条斜向石脚，首次生成图块时不必逐点求折角。
    const waterBase = deep + 54 + 21 * roll, slope = (bend + shelfEnd) * 0.42;
    const base = Math.max(waterBase, lip + 112, bend + shelfEnd);
    for (let d = 1; d < H - top; d++) {
      let c;
      if (d >= base) c = 0.86 * d + 21 - slope < foot ? '#10253a' : '#1a202d';
      else if (d <= cap) c = d <= 4 ? '#fffbea' : '#c5dce1';
      else if (d <= lip) {
        const v = edge + Math.floor(d * (0.48 + 0.47 * tint));
        const fleck = v >= 0 && v < 2 + (d < 19 ? 2 : 0) && d < 13 + 18 * tint;
        c = d <= 2 ? '#e9fff7' : d < 5 ? '#99d4d9'
          : d > lip - 3 ? '#306178' : thin ? '#5799b0'
          : out < 139 && fleck ? '#99d4d9' : d < mist ? '#83c4cf'
          : d < lip - 5 - 6 * chip ? '#5799b0' : '#407b95';
      } else {
        // 岸石沿层面断成几块，临水处留一小段冲蚀台。湿色沿石脚转冷，最深处并入暗水。
        const step = d - bend;
        const toe = 0.44 * d + (step < 0 ? 0 : step < 11 ? step * 2 : 21) +
          (step > shelfEnd ? (step - shelfEnd) * 0.42 : 0) - foot;
        if (toe < 0) {
          c = d < lip + 4 ? '#102a42' : d < deep ? '#164058' : d < waterBase ? '#123149' : '#10253a';
        } else if (d - lip > 111) c = '#1a202d';
        else {
          const depth = d - lip, u = (d + stratum) % 57;
          const split = (joint + 2 * u + Math.floor((d + stratum) / 57) * 39) % 141;
          const shade = u < 3 || split < 3 && u < 31;
          c = depth < 4 ? '#1a2935' : toe < 26 + 0.27 * d && depth < tide ?
            (shade || depth > 36 ? '#192a38' : '#293e49')
            : depth > 58 ? (shade ? '#222732' : '#282f3a')
            : shade ? '#242834' : depth < 14 + 15 * roll && u > 8 ? '#484d50' : '#393d44';
        }
      }
      put(lx, top + d, c);
    }
    if (!thin) return;
    // 少量冰下气泡压成短扁团，与露出水面后向上浮的圆泡区分。
    const cell = Math.floor(x / 179), u = x - cell * 179 - Math.floor(24 + 110 * hash(cell, 37));
    const y = top + lip + 5 + Math.floor(7 * hash(cell, 17));
    if ((u >= 0 && u < 8) || (u >= 14 && u < 17)) put(lx, y, '#48819a');
    if (u >= 9 && u < 12) put(lx, y + 4, '#326982');
  }

  // 旧运河和训练冰道沿用冻土斜坡，岸边积少量气泡。
  function iceBank(lx, x, top, H, put, at, bed, wave = drift, bankX) {
    if (bed) return riverBank(lx, x, top, H, put, at, bed, wave, bankX);
    let bank = 0;
    for (let n = 0; n < 68; n += 4) {
      if (at(x - n) === 'snow' || at(x + n) === 'snow') { bank = 1 - n / 68; break; }
    }
    const foot = bank ? Math.round(13 + 122 * (1 - bank) + 9 * wave(x, 17, 47)) : Infinity;
    const lip = Math.round(11 + 5 * wave(x, 28, 84) + 27 * bank);
    const seam = Math.floor(x / 148), skew = hash(seam, 19);
    const dx = x - seam * 148 - Math.round(40 + 70 * hash(seam, 29));
    const vein = 7 + Math.round((lip - 7) * (0.23 + 0.74 * hash(seam, 62)));
    const cloud = 5 + Math.round(4 * wave(x, 39, 21) + 2 * wave(x, 13, 16));
    const deep = 62 + Math.round(18 * wave(x, 113, 27));
    for (let d = 1; d < H - top && d <= foot; d++) {
      let c;
      if (d > foot - 6) c = '#25313b';
      else if (d <= lip) {
        const v = dx + Math.floor((d - 5) * (skew < 0.24 ? -0.7 : 0.44 + skew * 0.55));
        const seamLight = d < vein && v >= 0 && v < (d < vein * 0.65 ? 4 : 2);
        c = d <= 2 ? '#e9fff7' : d < 5 || seamLight ? '#99d4d9'
          : d >= lip - 2 ? '#306178' : d < cloud ? '#70b3c5' : '#5799b0';
      } else c = d < lip + 4 ? '#102a42' : d < deep ? '#164058' : d < deep + 56 ? '#123149' : '#10253a';
      put(lx, top + d, c);
    }
    const cell = Math.floor(x / 163), center = cell * 163 + Math.floor(24 + 95 * hash(cell, 37));
    for (let j = 0; j < 3; j++) {
      const dx = x - center - Math.round(9 * Math.sin(j * 5 + cell));
      const d = 29 + Math.floor(hash(cell, 54) * 21) + 7 * j;
      if (d > lip + 4 && d < foot - 6 && Math.abs(dx) < (j ? 1 : 2)) put(lx, top + d, '#538ca3');
    }
  }

  // 潮线两侧是白垩切面，中央一段转为混有燧石和贝壳的湿沙。沉积带横向贯通，裂缝向海面倾斜。
  const leftShore = [], rightShore = [];
  function beach(lx, x, top, H, put, sand, wave = drift, bankX) {
    // 平接段宽 256 列，排满两个裂隙周期并接回本岸相位。沙楔仍按原图位置取样。
    const jointX = bankX == null ? x : bankX + Math.round(x * 133 / 128);
    const lip = Math.floor(9 + 17 * wave(x, 41, 63) + hash(x >> 2, 77) * 3);
    const ledge = wave(x, 65, 12), level = Math.floor(11 * ledge);
    // 沙楔两沿只随接地线下的深度变化，各深度算一次。碎砾偏移仍逐像素取原世界坐标。
    for (let d = leftShore.length; d < H - top; d++) {
      leftShore[d] = 20 * 48 - 0.45 * d + 13 * Math.sin(d * 0.11);
      rightShore[d] = 37 * 48 + 0.37 * d - 12 * Math.sin(d * 0.09);
    }
    for (let d = 0; d < H - top; d++) {
      const y = top + d, grain = hash(x >> 2, y >> 1);
      let c;
      if (d < 4) {
        c = sand ? d < 2 ? '#f6db9d' : '#b69660' : d < 2 ? '#fff7dc' : '#c9cab5';
      // 沙层沿着崖脚堆积成楔，石缝里夹着碎砾。深处也留一条不规则的侵蚀面。
      } else if (d < lip || (x > leftShore[d] + 6 * grain && x < rightShore[d] - 9 * grain)) {
        c = d < lip ? (grain > 0.8 ? '#b89c6e' : '#907754')
          : d < 58 ? '#564639' : d < 99 ? '#383432' : '#21232a';
        if (grain > 0.924 && d < 66) c = d < lip ? '#5f5749' : '#70634b';
      } else {
        c = d < 51 ? '#d1cebb' : d < 95 ? '#aeb4a8' : d < 148 ? '#788889' : d < 242 ? '#4d5b62' : '#2a323c';
        // 深层石壁没有裂隙，湿沙也不需要计算节理。
        if (d < 162) {
          const driftX = jointX + Math.floor(d / 4 + 2 * Math.sin(d * 0.19 + ledge));
          const seam = (y + level + 1554) % 57;
          // 白垩崖只有局部张裂，较硬的燧石沿层面断续露出，不把整片崖壁切成石砖。
          const cell = Math.floor(driftX / 133), shift = hash(cell, 98);
          const rift = driftX - cell * 133 - Math.floor(27 + shift * 76);
          if (seam < 3 && ledge < 0.72 && grain < 0.84) c = '#737e78';
          else if (rift >= 0 && rift < 5 - d / 23 && d < 40 + 78 * shift) c = '#85908b';
          else if (rift >= 0 && rift < 12 - d / 8 && d < 71) c = '#f0e9ce';
          if (d < lip + 3) c = '#565d55';
        }
      }
      put(lx, y, c);
    }
  }
  // 踏面只露一条磨亮的棱，格栅的孔从侧面透暗，底下是一整根铆接梁。
  function grating(lx, x, top, H, put) {
    const joint = x % 87;
    for (let d = 0; d < 26; d++) {
      let c = d < 2 ? '#dba76b' : d < 5 ? '#745448' : d < 13 && x % 12 > 4 ? '#151923'
        : d < 15 ? '#474046' : d < 21 ? '#593c35' : '#252029';
      if (joint < 8 && d > 2 && d < 23) c = joint < 2 ? '#26202a'
        : joint < 5 && (d === 6 || d === 17) ? '#b68658' : '#584b43';
      put(lx, top + d, c);
    }
    // 炉座用大块暗耐火砖，缝隙向下隐入烟灰。桥墩仍用原来的小红砖。
    for (let d = 26; top + d < H; d++) {
      const y = top + d, row = Math.floor(y / 26), u = x + (row & 1) * 34;
      const seam = y % 26 === 0 || u % 68 === 0;
      const c = d > 184 ? '#211e25' : d > 96 ? (seam ? '#2a2329' : '#36292d')
        : seam ? '#36292d' : hash(Math.floor(u / 68), row) < 0.31 ? '#50332f' : '#604038';
      put(lx, y, c);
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
    const tiles = [], compact = !!(o.lazy && o.lane && o.bleed);
    // 场外循环块从同一岸端向两侧取样。两端接回岸边的层高，中部混合两次起伏，
    // 既不把冰床和沙滩搬到岸外，也不把倾斜的节理镜像成连续的菱形。
    const wave = o.bankX == null ? drift : (x, span, seed) => {
      const t = x / (len + 1), u = o.bankX + x;
      return drift(u, span, seed) * (1 - t) + drift(u - len - 1, span, seed) * t;
    };
    // 每块沿用完整像素算法；惰性模式只把生成时机推迟到该块首次进入镜头。
    const render = (tx, w, tile) => {
      const c = document.createElement('canvas'); c.width = w;
      if (!compact) c.height = H;
      // 过绘列和循环块两侧也可能出现最高点。无顶岩时，地面以上只有草束和芦苇，
      // 最高 13 行，再留 8 行透明边。顶岩则一直画到世界第零行。
      const column = lx => o.apron ? (tx + lx + len + 1) % (len + 1) : tx + lx;
      let origin = 0;
      if (compact && !o.vaultAt) {
        let highest = H;
        for (let lx = 0; lx < w; lx++) highest = Math.min(highest, gy(column(lx)));
        origin = Math.max(0, Math.round(highest) - 13 - 8);
      }
      const g = c.getContext('2d'), img = g.createImageData(w, H - origin);
      const pixels = new Uint32Array(img.data.buffer, img.data.byteOffset, w * (H - origin));
      let first = H, last = -1, ink, value;
      // 只记录实际写入的行；拱顶、护栏等高于地面的像素同样保留，不从接地线猜裁框。
      const put = (x, y, col) => {
        if (y < 0 || y >= H) return;
        // 同列连续的岩层与深水通常同色，只在换色时查表。
        if (col !== ink) { ink = col; value = ink32(col); }
        pixels[(y - origin) * w + x] = value;
        if (compact) {
          if (y < first) first = y;
          if (y > last) last = y;
        }
      };
      for (let lx = 0; lx < w; lx++) {
        // 场外平接段重复铺设。两侧过绘列回绕到同一跨的另一端，不能改变石缝和铆板的节距。
        const x = column(lx);
        const top = Math.round(gy(x)), sl = gy(x + 3) - gy(x - 3);
        const fill = within(o.fill, x), bridge = within(o.bridge, x), rub = within(o.rubble, x), span = within(o.span, x);
        // 架空桁架桥：桥面 + 铁桁架，桥下镂空（透出后面的田野），沟底照常画土层；两头砖桥墩
        if (span) { spanColumn(lx, x, top, span, put); continue; }
        // 试驾和战役分段场共用同一套车道。出征的煤渣填方、桥梁与地层继续走原有画法。
        if (o.lane) {
          const material = o.materialAt?.(x) || 'dirt';
          if (o.relief) {
            if (o.vaultAt) cliffColumn(lx, x, Math.round(o.vaultAt(x)), H, put, limestone, true);
            if (o.relief === 'tower') SA.TerrainLondonArt.ashlar(lx, x, top, H, put, gy, len);
            else if (o.relief === 'clock') SA.TerrainLondonArt.deck(lx, x, top, H, put, len);
            else if (o.relief === 'railway' || o.relief === 'hoist') {
              const l = x - x % 96, h = gy(l) + (gy(l + 96) - gy(l)) * (x - l) / 96;
              deckColumn(lx, x, top, H, put, o.relief === 'railway', Math.round(Math.max(top - 7, h)));
            }
            else if (o.relief === 'parade' || o.relief === 'cutwater') {
              masonry(lx, x, top, H, put, o.relief === 'parade');
              if (o.quay) quayColumn(lx, x, top, H, put, o.quay);
              if (o.relief === 'cutwater') surfaceLane(lx, x, top, sl, put, 'stone');
            } else if (o.relief === 'dover') {
              beach(lx, x, top, H, put, material === 'dirt', wave, o.bankX);
            } else if (o.relief === 'retort') {
              grating(lx, x, top, H, put);
            } else if (o.relief === 'spur' || o.relief === 'basin') {
              dryBank(lx, x, top, sl, H, put, o.relief === 'spur', gy(0) - top, len);
            } else if (o.relief === 'ford' || o.relief === 'salient' || o.relief === 'floe' || o.relief === 'hadrian') {
              if (o.relief !== 'floe') earthBank(lx, x, top, H, put, material, material === 'grass' ? wave : drift);
              surfaceLane(lx, x, top, sl, put, material);
              if (o.relief === 'floe') iceBank(lx, x, top, H, put, o.materialAt, o.ice, wave, o.bankX);
            } else {
              rockRoad(lx, x, top, sl, H, put, !!o.vaultAt);
              if (material === 'marsh') surfaceLane(lx, x, top, sl, put, material);
            }
            continue;
          }
          earthBank(lx, x, top, H, put, material);
          surfaceLane(lx, x, top, sl, put, material);
          if (material === 'ice') iceBank(lx, x, top, H, put, o.materialAt);
          if (o.quarry) quarryFace(lx, x, top, put, gy(0));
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
      if (compact) {
        // 上下各留八行透明出血，缩绘时仍在原来的透明像素内采样；世界底界不随缓存变短。
        const top = last < 0 ? 0 : Math.max(0, first - 8);
        const bottom = last < 0 ? 1 : Math.min(H, last + 9);
        c.height = bottom - top; tile.y = top;
        // 让画布边界直接裁去透明部分，不再为同一批像素分配第二份缓冲。
        g.putImageData(img, 0, origin - top);
      } else g.putImageData(img, 0, 0);
      return c;
    };
    for (let tx = 0; tx <= len; tx += tw) {
      const w = Math.min(tw, len - tx + 1);
      if (o.lazy) {
        let c;
        // 连续转角时世界缓存可缩到约 0.15 倍。多绘八列让接缝仍有一整像素，逻辑间距不变。
        const bleed = 8, paintWidth = o.bleed ? Math.min(len - tx + 1, w + bleed) : w;
        // 场外只有一块循环贴片，左右两端都要跨过原图边界。
        const pad = o.apron ? bleed : 0;
        const tile = { x: tx - pad, width: w, y: 0,
          get c() { return c || (c = render(tx - pad, paintWidth + 2 * pad, tile)); } };
        tiles.push(tile);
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

  // 横木一端留锯口与年轮，另一端保存长短不齐的劈茬。只在贴片首次生成时逐行刻树皮。
  function logTile(rect, piece, w) {
    const seed = Math.round(piece.x0), flip = piece.sawRight, h = piece.faces.length, radius = Math.ceil(h * 0.29);
    for (let y = 0; y < h; y++) {
      const t = y / (h - 1), strand = hash(seed, Math.floor(y / 2));
      const l = Math.round(piece.faces[y].x0) - seed, r = w + seed - Math.round(piece.faces[y].x1);
      const edge = flip ? r : l, bite = flip ? l : r;
      const run = (x, n, col) => rect(flip ? w - x - n : x, y, n, 1, col);
      run(edge, w - edge - bite, '#32231e');
      if (!y || y === h - 1) continue;
      run(edge + 1, w - edge - bite - 2, t > 0.73 ? '#533323' : strand > 0.56 ? '#8e5532' : '#703f28');
      const end = radius * 2 - edge;
      run(edge + 1, end - edge - 1, t < 0.55 ? '#e1ad66' : '#bb7c43');
      run(end, 1, '#432a20');
      if (y % 3 === 1) run(end + 1, Math.floor((w - end - bite - 3) * strand), t < 0.45 ? '#cb8b4a' : '#3c291f');
      if (t > 0.2 && t < 0.8) {
        const ring = Math.round(radius * 0.58 * Math.sqrt(1 - ((t - 0.5) / 0.3) ** 2));
        for (const x of [radius - ring, radius + ring]) run(x, 1, '#95552e');
      }
      if (strand > 0.48) run(w - bite - 4, 3, '#e1ad66');
    }
  }

  // 断块保留足够宽的受击面。岩层按节理分出亮面和背光面，废砖的灰缝在断边处错开。
  function chunkTile(rect, piece, ter, w, h, cracks) {
    const seed = Math.round(piece.x0), brick = piece.kind === 'brick';
    const c = brick ? ['#382527', '#693831', '#a25137', '#ba6947', '#ecac70']
      : ter.id === 'spur' ? ['#3b2826', '#6c4036', '#975839', '#b7784b', '#e5b574']
      : ter.id === 'karst' ? ['#222331', '#383c4b', '#505864', '#758386', '#b0bfae']
      : ['#272429', '#443d41', '#625b55', '#877d6c', '#c0b192'];
    // 高砖墙的缺口按砖行退台；散砖只留两三层，不让沿路的砖堆排成一根根立柱。
    if (brick) {
      for (const [row, f] of piece.faces.entries()) {
        const y = f.top, step = piece.loose ? 5 : 7;
        const l = Math.round(f.x0) - seed, r = Math.round(f.x1) - seed;
        rect(l, y, r - l, step, c[0]);
        for (let u = l - (row % 2) * 6; u < r; u += 13) {
          const x = Math.max(l + 1, u), end = Math.min(r - 1, u + 12);
          if (end <= x) continue;
          const tone = hash(u + seed, row);
          rect(x, y + 1, end - x, step - 1, c[tone < 0.3 ? 1 : 2]);
          rect(x, y + 1, end - x, 1, c[tone > 0.87 || !row ? 4 : 3]);
          if (tone > 0.5) rect(x, y + 2, 1, step - 3, c[3]);
        }
      }
      return;
    }
    // 石顶偏心，肩部按两道不同方向的节理削低；底部的暗色三角面把轮廓压入同一块地基。
    const crown = 0.21 + hash(seed, 18) * 0.56, split = 0.33 + 0.26 * hash(seed, 4);
    const lean = hash(seed, 27) > 0.5 ? 1 : -1;
    for (const f of piece.faces) for (let x = Math.round(f.x0) - seed; x < Math.round(f.x1) - seed; x++) {
      const u = x / (w - 1), d = Math.abs(u - crown) / (u < crown ? crown : 1 - crown);
      const top = f.top, chip = hash(seed, Math.floor(x / 4)) * 0.05;
      rect(x, top, 1, h - top, c[0]);
      if (!x || x === w - 1) continue;
      const lit = Math.round(h * (0.12 + d * 0.05 + chip));
      for (let y = top + 1; y < h - 1; y++) {
        const t = y / h, edge = split + lean * (0.22 * t + 0.025 * Math.sin(y * 0.38));
        const seam = Math.abs(u - edge), base = t + 0.23 * d + 0.04 * Math.sin(8 * u);
        let tone = u < edge ? 3 : u > edge + 0.21 ? 1 : 2;
        if (base > 0.98) tone = Math.max(1, tone - 1);
        if (y < top + lit) tone = u < edge + 0.17 ? 4 : 3;
        if (seam < 1.1 / w && t > 0.15 && t < 0.82) tone = 1;
        if (piece.strikeOnly) {
          // 主节理在受击后张开，再沿岩肩和下半段分叉。只在岩体内部着色，不把裂痕画到天空里。
          const gap = t - 0.42 - lean * (u - 0.2) * 0.31;
          const fissure = u - 0.46 + 0.36 * gap - 0.055 * Math.sin(0.33 * y) - 0.025 * Math.sin(0.76 * y);
          const seam = Math.abs(gap) * h < 1 + 0.34 * cracks && d < 0.87;
          const branch = cracks && gap > -0.19 * cracks && gap < 0.14 * cracks && Math.abs(fissure) * w < 0.55 + cracks * 0.35;
          const fork = cracks >= 2 && gap > 0.04 && gap < 0.13 * cracks && Math.abs(fissure - 1.24 * (gap - 0.05)) * w < 1;
          if (seam || branch || fork) tone = 0;
          else if (cracks && gap < 0 && Math.abs(gap) * h < 2 + 0.34 * cracks) tone = 4;
        }
        rect(x, y, 1, 1, c[tone]);
      }
    }
  }

  // 炸散或压碎的残片不再进入碰撞列表。弹坑、沉降或积水变化后，逐片回到当前地面。
  function remnants(g, ter, left, right) {
    if (!ter.works?.remnants?.length) return;
    for (const p of ter.works.remnants) {
      if (p.x0 > right + 12 || p.x1 < left - 12) continue;
      const seed = Math.round(p.x0), wood = p.kind === 'trunk' || p.kind === 'log';
      const count = Math.min(13, Math.ceil((p.x1 - p.x0) / 5) + 2);
      for (let i = 0; i < count; i++) {
        const x = Math.round(p.x0 - 7 + hash(seed, i) * (p.x1 - p.x0 + 14));
        const y = Math.round(ter.at(x)), h = 2 + Math.floor(hash(i, seed) * (wood ? 2 : 5)), w = wood ? h * 4 : h + 2;
        g.fillStyle = '#2b211f'; g.fillRect(x, y - h + 1, w, h);
        g.fillStyle = wood ? '#a66b3e' : p.kind === 'brick' ? '#9d5940' : '#726962';
        g.fillRect(x + 1, y - h, w - 2, h - 1);
        g.fillStyle = wood ? '#e5ac65' : '#bba37c'; g.fillRect(x + 1, y - h, Math.ceil(w / 3), 1);
      }
    }
  }

  // 挡弹物只在实心截面里落笔。砖墙与树干共用一像素边界，窗口和树冠之间没有额外的可疑轮廓。
  // 只缓存静态像素，车身掠过时的透明度、受击碎屑都在本帧的世界层处理。
  const solidTiles = new WeakMap();
  function solidTile(piece, ter, cracks) {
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
    if (piece.faces) {
      if (piece.kind === 'log') logTile(rect, piece, w);
      else chunkTile(rect, piece, ter, w, h, cracks);
      c.cracks = cracks;
      solidTiles.set(piece, c);
      return c;
    }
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
    // 只把落地后新建的危岩接回下落时的画法。图纸上成组的玄武岩柱仍按原有全高遮挡。
    if (piece.kind === 'chalk' || piece.kind === 'basalt' && piece.key?.startsWith('work-')) {
      SA.TerrainMachinery.boulder(SA.TerrainMachinery.pen(g), piece.kind, 0, 0, w, h);
      solidTiles.set(piece, c);
      return c;
    }
    if (piece.kind === 'roman') {
      const seed = Math.floor(piece.x0);
      rect(0, 0, w, h, '#2b2b25');
      for (let y = 1; y < h - 1; y++) {
        const row = (h - y) % 11, chip = Math.floor(4 * drift(y, 8, seed));
        const k = hash(seed, Math.floor((h - y) / 11));
        if (!row) continue;
        rect(1, y, w - 2, 1, k < 0.6 ? '#777365' : '#605d51');
        rect(1, y, chip + 2, 1, '#968b70');
        rect(w - chip - 2, y, chip + 1, 1, '#464941');
        if (row === 10) rect(1, y, w - chip - 2, 1, '#b1aa8e');
        if (y < 4 + chip) rect(1, y, w - 2, 1, y < 3 ? '#9b9d58' : '#556032');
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

  // 掩体和落石的投影都取本帧世界坐标。相邻同高列只画一次，跨沟时只留下两侧实地的影子。
  function groundRuns(ter, left, right, paint) {
    let start = left, y = null;
    for (let x = left; x <= right; x++) {
      const gap = ter.gaps.length && ter.gaps.some(d => x > d.left && x < d.right);
      const next = x === right || gap ? null : Math.round(ter.at(x));
      if (next === y) continue;
      if (y !== null) paint(start, x, y);
      start = x; y = next;
    }
  }

  // 底图完整地画在车后方。车前仅把真正重叠的部分薄薄补一遍，原有炮口、座舱与脚掌始终可见。
  function solid(g, ter, piece, cars) {
    // 铁丝空隙与机关的活动件在各自的世界层绘制，不能再铺一块实心砖墙。
    if (piece.role && piece.role !== 'gate') return;
    // 硬岩只在第一次受击、低于六成、低于三成时重绘一次，其他障碍沿用静态缓存。
    const cracks = !piece.strikeOnly || piece.hp === piece.max ? 0 : piece.hp < piece.max * 0.3 ? 3 : piece.hp < piece.max * 0.6 ? 2 : 1;
    const cached = solidTiles.get(piece);
    const tile = !cached || piece.strikeOnly && cached.cracks !== cracks ? solidTile(piece, ter, cracks) : cached;
    const x = Math.round(piece.x0), y = Math.round(piece.y0), w = tile.width, h = tile.height;
    if (!cars) {
      if (Math.abs(piece.y1 - ter.at((piece.x0 + piece.x1) / 2)) < 0.1) {
        groundRuns(ter, x - 4, x + w + 9, (l, r, top) => {
          // 斜坡上的断块用暗面接至实际坡脚，防止下坡一端露出悬空细缝。
          if (piece.tier && top > y + h && l < x + w && r > x) {
            const a = Math.max(l, x), b = Math.min(r, x + w);
            g.fillStyle = piece.kind === 'log' ? '#483223' : '#383033';
            g.fillRect(a, y + h - 1, b - a, top - y - h + 1);
          }
          g.fillStyle = '#221c1a77'; g.fillRect(l, top, r - l, 3);
          const a = Math.max(l, x - 1), b = Math.min(r, x + w + 3);
          if (a < b) { g.fillStyle = '#211b1bdd'; g.fillRect(a, top - 1, b - a, 2); }
        });
      }
      g.drawImage(tile, x, y);
      if (!piece.strikeOnly && piece.hp < piece.max * 0.78) {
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
  function roadTraces(ter) {
    const last = new WeakMap(), marks = [], bows = [];
    const colors = { dirt: '#b69464', grass: '#a3a346', mud: '#603e29', stone: '#beb29b',
      snow: '#ecf6ed', ice: '#d9fdff', marsh: '#b2cbb0', coal: '#353647' };
    const pressed = { snow: '#88a6ba', grass: '#504527', ice: '#4a8fa6', mud: '#392721', coal: '#141621' };
    function stamp(car, p, t) {
      const foot = !!p.spec, key = foot ? p : car, x = Math.round(p.x), y = Math.round(p.y);
      const prev = last.get(key), kind = p.material;
      if (prev && prev.kind === kind && Math.abs(x - prev.x) < (foot ? 3 : 6)) return;
      // 真水道由入水事件画浪花。空转、未踩实和仍在水下的支点都不盖一层地印。
      if ((!foot && Math.abs(car.vx) < 2) || ter.works?.water.depth(p.x, p.y) > 0) return;
      const skid = Math.abs(car.roadSlip) > 3, brake = car.roadBrake && Math.abs(car.vx) > 25;
      const start = !brake && car.dir && Math.abs(car.vx) < 55;
      if (kind === 'stone' && !brake || kind === 'ice' && !skid || kind === 'dirt' && !start && !brake) return;
      const life = kind === 'marsh' ? 0.72 : kind === 'snow' ? 3.6 : kind === 'dirt' || kind === 'stone' ? 0.32 : 1.65;
      last.set(key, { x, kind });
      // 打滑方向由接地点与路面的相对位移给出。起步向后抛，锁住履带制动时向前推。
      const dir = skid ? Math.sign(car.roadSlip) : (brake ? 1 : -1) * Math.sign(car.vx);
      marks.push({ x, y, dir, kind, foot, t, life, burst: skid || brake || start || (foot && Math.abs(car.vx) > 2) });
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
        if (rear) stamp(car, car.roadBrake && Math.abs(car.vx) > 25 ? nose : rear, t);
        if (nose?.material === 'snow' && Math.abs(car.vx) > 8)
          bows.push({ x: nose.x, y: nose.y, dir: Math.sign(car.vx), size: Math.min(1, Math.abs(car.vx) / 100) });
      }
    }

    function draw(g, t) {
      g.save();
      // 迎雪侧从当前承重的第一只轮子推开一卷雪。倒车时跟着换侧，脚掌仍只留下单独的脚印。
      for (const { x, y, dir, size } of bows) {
        const span = Math.round(18 * size);
        let edge = 0;
        for (let i = 0; i < span; i++) {
          const u = Math.round(x) + dir * i, v = Math.round(ter.at(u));
          if (ter.materialAt(u) !== 'snow' || Math.abs(v - y) > 5) break;
          const rise = Math.ceil(size * (i < span * 0.42 ? 9 : i < span * 0.72 ? 6 : 3));
          g.fillStyle = '#94b0c4'; g.fillRect(u, v - rise, 1, rise);
          g.fillStyle = '#f8fff6'; g.fillRect(u, v - rise, 1, Math.min(2, rise));
          edge++;
        }
        for (let i = 0; i < 3 && edge >= 5; i++) {
          const fly = (t * 3.7 + 0.37 * i) % 1;
          const u = Math.round(x + dir * edge * (0.35 + fly)), v = Math.round(y - size * (9 + 34 * fly * (1 - fly)));
          g.fillStyle = i === 0 ? '#c8e4ea' : '#f8fff6';
          g.fillRect(u, v + i * 2, i === 0 ? 4 : 2, 2);
        }
      }
      for (const mark of marks) {
        const { x, y, dir, kind, foot, life } = mark, age = t - mark.t;
        if (age > life) continue;
        // 炮击后旧地表已经不存在。煤斗随车厢颠动，压痕要留在当下的煤面上。
        if (ter.damage?.revision && (ter.materialAt(x) !== kind || Math.abs(ter.at(x) - y) > 1)) continue;
        g.globalAlpha = Math.min(1, 2 * (1 - age / life));
        if (kind === 'marsh') {
          // 湿地的两道短波沿受压处散开，到干岸即止。
          const r = Math.round(3 + age * 33);
          g.fillStyle = colors.marsh;
          for (const sign of [-1, 1]) {
            const u = x + sign * r;
            if (ter.materialAt(u) === kind && Math.abs(ter.at(u) - y) < 2) g.fillRect(u - 3, y, 6, age < 0.3 ? 2 : 1);
          }
        } else if (kind !== 'dirt' && kind !== 'stone') {
          // 逐列贴坡，保留最上方的接地亮沿。脚掌压出宽头，履带只留短齿，冰上只擦一线。
          const half = foot ? 4 : 3, soft = kind === 'snow' || kind === 'mud';
          g.fillStyle = pressed[kind];
          for (let u = x - half; u <= x + half; u++) {
            if (ter.materialAt(u) !== kind) continue;
            const top = Math.round(ter.at(u));
            if (kind !== 'coal' && Math.abs(top - y) > half) continue;
            // 松软的深色压痕有连贯的底，无须再排一条等距亮缝。
            const core = Math.abs(u - x) < (foot ? 3 : 2);
            const h = kind === 'ice' ? 1 : core ? (foot ? 3 : 2) : 1;
            g.fillRect(u, top + (kind === 'ice' ? 3 : soft ? 2 : 1), 1, h);
          }
        }
        if (age >= 0.26 || !mark.burst) continue;
        g.fillStyle = colors[kind];
        g.globalAlpha = (1 - age / 0.26) * (kind === 'dirt' ? 0.45 : 0.94);
        for (let i = 0; i < 3; i++) {
          const u = hash(x, i), dx = Math.round(age * dir * (28 + 70 * u));
          const dy = Math.round(age * (58 + 44 * hash(i, x)) - 285 * age * age);
          if (dy < 0) continue;
          const size = kind === 'dirt' ? 2 + Math.floor(age * 12) : kind === 'coal' ? 2 + Math.round(u) : 1 + Math.round(u);
          g.fillRect(x + dx, y - 2 - dy, kind === 'grass' ? 3 : size, size);
        }
      }
      g.restore();
    }

    // 泥边只贴在仍有载荷的轮缘或脚掌下端，离开泥地即消退，不能把车体其他部分涂黑。
    function rims(g, cars) {
      g.save();
      for (const car of cars) for (const p of car.support?.points || []) {
        if (!p.load || p.material !== 'mud') continue;
        const x = Math.round(p.x), y = Math.round(p.y), wet = hash(x >> 4, 57);
        if ((!p.spec && wet < 0.46) || ter.works?.water.depth(p.x, p.y) > 0) continue;
        const h = 1 + Math.round(wet * 3);
        g.fillStyle = '#503120'; g.fillRect(x - 3, y - h, p.spec ? 7 : 5, h);
        g.fillStyle = '#aa774b'; g.fillRect(x - 2, y - h, 2, 1);
      }
      g.restore();
    }
    return { step, draw, rims };
  }

  return { layer, crate, rubble, profileTiles, brokenDeck, roadTraces, solid, remnants, groundRuns, viaduct, ramp, tunnelRoof, rock, flag, bridgeLine };
})();
