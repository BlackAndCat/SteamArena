// 突围发条机械的像素画库。每个单位使用一张整体姿态图，实战击毁后再绘制碎件。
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
  // 所有机械朝左。主装甲、轮心和脚掌留在命中区，钥匙、炮沿与桨叶可以伸出。
  // 世界中的体型与落地锚点仍由战斗层决定。画笔只缓存少量姿态，不根据体型再生成贴图。
  const ember = P.fire, water = P.water, ink = P.dark;
  const COAT = ['#3a1712', '#5e241a', '#7e3424', '#9c4a34'];
  const walk = [0, 2, 0, -2];
  function sprite(q, muzzle) {
    return { c: q.c, ax: q.c.width / 2, ay: q.c.height, muzzle };
  }

  // 两端有铁套的连杆。锅身斜肋与炮架用厚杆，足节、活塞用细杆。
  function rod(q, x, y, u, v, ramp = IR, w = 3) {
    q.line(x, y, u, v, ink[0], w);
    q.line(x, y, u, v, ramp[2], w - 2);
    if (w >= 4) q.line(x, y - 1, u, v - 1, ramp[3]);
  }

  // 眼窗是嵌在矩形机头上的两道铣槽。铜质耳轴把机头固定在背架上。
  function head(q, x, y) {
    q.box(x, y, 11, 9, IR);
    q.R(x + 1, y + 1, 7, 1, IR[4]); q.R(x, y + 3, 8, 4, ink[0]);
    for (const u of [x + 1, x + 5]) q.R(u, y + 4, 2, 2, BR[3]);
    q.R(x + 1, y + 7, 6, 1, IR[3]); q.box(x + 8, y + 3, 4, 5, BR);
  }

  // 葫芦形上弦钥匙绕横轴翻转。侧面对着镜头时收窄双孔，转到正面时能看穿。
  function key(q, x, y, f) {
    q.R(x - 5, y - 1, 6, 3, BR[0]); q.R(x - 5, y, 6, 1, BR[3]);
    const r = f % 2 ? 1 : 3;
    for (const d of [-1, 1]) {
      const v = y + r * d;
      q.disc(x, v, 3, BR[0]); q.disc(x, v, 2.4, BR[2]);
      q.R(x - 1, v - 2, 2, 1, BR[3]);
      if (r > 1) q.R(x - 1, v - 1, 2, 2, ink[1]);
    }
    q.R(x - 1, y - 1, 2, 2, BR[3]);
  }

  // 铜轮抬亮辐条，普通钢轮仅高光边缘和轮毂。外缘始终贴地。
  function wheel(q, x, y, r, f, copper = false) {
    const c = copper ? BR : IR;
    q.disc(x, y, r, ink[0]); q.disc(x, y, r - 1, (a, b) => c[a + b < -0.25 ? 3 : 1]);
    q.disc(x, y, r - 2, ink[1]);
    for (let i = 0; i < 6; i++) {
      const u = (i + f / 4) * Math.PI / 3;
      q.line(x, y, x + Math.round(Math.cos(u) * (r - 2)), y + Math.round(Math.sin(u) * (r - 2)), c[2]);
    }
    q.box(x - 2, y - 2, 4, 4, BR); q.px(x - 1, y - 1, BR[3]);
  }

  // 步枪兵的高筒帽与红釉胸甲保留队列剪影。抬膝时足底离地，真实击发才压枪回座。
  function soldier(f) {
    const q = pen(26, 33), step = walk[f % 4], y = Math.abs(step) / 2;
    for (const d of [-1, 1]) {
      const toe = 13 + d * (3 + step), foot = 30 - (d * step > 0 ? 2 : 0);
      rod(q, 13 + 2 * d, 22, toe, foot, IR, 4);
      q.box(toe - 3, foot, 6, 3, ink); q.R(toe - 2, foot, 4, 1, IR[3]);
    }
    key(q, 23, 18 + y, f);
    q.box(7, 14 + y, 13, 11, COAT); q.R(8, 21 + y, 11, 2, ink[1]); q.R(12, 21 + y, 3, 2, BR[2]);
    head(q, 7, 7 + y); q.box(7, y, 12, 8, IR);
    q.R(5, 7 + y, 14, 2, ink[0]); q.R(7, 6 + y, 11, 1, BR[2]); q.box(11, 2 + y, 4, 5, BR);
    const x = f === 4 ? 2 : f === 5 ? 1 : 0, tip = 15 + y;
    rod(q, x + 2, tip, x + 13, 20 + y, IR, 4); q.box(x, tip - 3, 4, 6, BR);
    q.box(13, 16 + y, 6, 6, RU); q.R(9 + x, 17 + y, 4, 3, IR[3]);
    return sprite(q, [x - 13, tip - 33]);
  }

  // 自走滚雷用红铜鼓和转动的箍带区分行进方向。固定中心轴保留机芯读形。
  function rollBarrel(f) {
    const q = pen(30, 30), angle = f * Math.PI / 4;
    q.disc(15, 15, 15, ink[0]);
    q.disc(15, 15, 14, (u, v) => u + v < -0.6 ? RU[3] : u + v > 0.55 ? RU[1] : RU[2]);
    for (const d of [-1, 1]) {
      const x = 15 + d * 6 * Math.cos(angle), y = 15 + d * 6 * Math.sin(angle);
      const u = Math.round(12 * Math.sin(angle)), v = Math.round(12 * Math.cos(angle));
      rod(q, x - u, y + v, x + u, y - v, IR, 4);
      q.R(x - 1, y - 1, 2, 2, BR[3]);
    }
    q.disc(15, 15, 6, ink[0]); q.disc(15, 15, 5, BR[1]); q.box(11, 11, 8, 8, IR);
    q.R(12, 14, 6, 3, ember[0]); q.R(13, 14, 4, 2, ember[2 + f % 2]);
    return sprite(q);
  }

  // 步哨用长直筒，迫击车用带斜切铜口的粗短炮。开火时炮架保持不动，炮筒沿自身轴线回退。
  function cannon(f, lob) {
    const h = lob ? 36 : 32, q = pen(44, h), kick = f === 4 ? 3 : f === 5 ? 1 : 0;
    rod(q, 18, h - 13, 39, h - 4, IR, 5); q.box(36, h - 6, 8, 6, RU);
    q.box(11, h - 18, 23, 8, IR); q.box(25, h - 19, 10, 11, RU);
    key(q, 39, h - 17, f); head(q, 24, h - 26);
    let muzzle;
    if (lob) {
      const x = 9 + kick, y = 6 + kick;
      rod(q, 21, 21, x, y, IR, 14);
      q.line(16, 20, x - 3, y + 1, IR[4], 2);
      rod(q, x - 6, y + 4, x + 6, y - 3, BR, 6);
      q.line(x - 4, y + 2, x + 4, y - 3, ink[0], 2);
      muzzle = [x - 22, y - h];
    } else {
      q.box(14, 3, 9, 18, IR); q.R(16, 4, 5, 2, IR[4]);
      q.box(1 + kick, 11, 24, 7, IR); q.R(4 + kick, 12, 18, 1, IR[4]);
      q.box(kick, 10, 5, 9, BR); q.R(kick, 12, 2, 5, ink[0]); q.box(21 + kick, 10, 5, 9, BR);
      muzzle = [kick - 22, 14 - h];
    }
    wheel(q, 18, h - 10, 10, f);
    return sprite(q, muzzle);
  }

  // 掘进车的开口钳与铁履带同拍，前置机头和后方钥匙共用一副底盘。
  function crawler(f) {
    const q = pen(38, 25), gap = [2, 4, 3, 1][f];
    q.box(4, 16, 33, 9, ink);
    for (const x of [9, 16, 23, 30]) {
      q.disc(x, 20, 3, IR[2]); q.R(x - 1, 18, 2, 1, IR[4]); q.px(x, 20, ink[0]);
    }
    for (let x = 6 + f; x < 36; x += 4) {
      q.R(x, 16, 2, 1, IR[3]); q.R(x, 24, 2, 1, IR[2]);
    }
    key(q, 35, 10, f);
    q.box(21, 2, 8, 13, RU); q.box(20, 0, 10, 4, IR);
    q.box(8, 9, 23, 8, RU); q.R(11, 11, 15, 2, BR[2]);
    head(q, 9, 2 + f % 2);
    for (const d of [-1, 1]) {
      const y = 13 + d * gap;
      rod(q, 10, 13, 2, y, IR, 4); q.R(0, y - (d > 0 ? 3 : 0), 3, 4, RU[3]);
    }
    q.box(7, 11, 6, 5, BR);
    return sprite(q);
  }

  // 喷汽兵背红铜罐，面罩和喷头分开，喷汽仍由战斗事件在原位置触发。
  function steamImp(f) {
    const q = pen(28, 34), k = walk[f], dy = f % 2;
    for (const i of [-1, 1]) {
      const x = 14 + (3 + k) * i;
      rod(q, 14 + i, 22, x, 31, IR, 4); q.box(x - 3, 31, 6, 3, ink);
    }
    q.box(17, 6 + dy, 10, 19, RU); q.box(19, 1 + dy, 6, 7, IR); q.box(17, dy, 10, 4, BR);
    for (const y of [9, 20]) q.R(18, y + dy, 8, 2, BR[2]);
    q.box(9, 13 + dy, 11, 13, IR); q.R(11, 21 + dy, 7, 2, ink[0]);
    head(q, 6, 5 + dy); q.box(5, 3 + dy, 13, 4, BR);
    rod(q, 14, 16 + dy, 6, 13 + dy, BR, 5); q.box(0, 12 + dy, 10, 12, BR);
    q.R(1, 14 + dy, 7, 7, ember[0]); q.R(2, 15 + dy, 5, 5, ember[2]); q.R(2, 15 + dy, 2, 5, ember[3]);
    q.R(1, 21 + dy, 8, 2, IR[1]); wheel(q, 15, 19 + dy, 4, f, true);
    return sprite(q);
  }

  // 水车用发条泵头牵引。泵杆的行程、水位与两侧轮辐使用同一有限相位。
  function supplyCart(f) {
    const q = pen(50, 37), piston = 6 + walk[f];
    q.box(1, 21, 48, 7, BR); q.box(2, 13, 16, 10, RU);
    head(q, 2, piston); rod(q, 12, 18, 15, piston + 6, IR, 4);
    q.box(13, 6, 6, 17, IR); q.box(12, piston - 2, 8, 5, BR);
    q.box(27, 0, 14, 7, BR); q.box(19, 4, 30, 19, IR); q.box(20, 5, 28, 16, water);
    q.R(22, 7, 24, 6, water[0]); q.R(25, 12 + f % 2, 13, 1, water[3]);
    for (const x of [23, 41]) q.box(x, 4, 4, 19, BR);
    for (const x of [11, 39]) wheel(q, x, 29, 8, f);
    rod(q, 11 + walk[f], 29, 39 + walk[f], 29, BR);
    return sprite(q);
  }

  // 八足机雷的引信装在铁笼里。开合的折足错开两拍，真正开始倒计时才由合成层点亮。
  function spider(f) {
    const q = pen(34, 24);
    for (let i = 0; i < 4; i++) for (const d of [-1, 1]) {
      const j = (i + f + (d > 0 ? 2 : 0)) % 4, x = 17 + d * (14 - i * 3), h = 6 + i;
      const y = j === 1 ? 19 : 22, toe = x + walk[j];
      rod(q, 17 + d * 3, 13, x, h, IR); rod(q, x, h, toe, y, i % 2 ? IR : RU);
      q.R(x - 1, h - 1, 2, 2, BR[2]); q.R(toe - 1, y, 2, 2, ink[0]);
    }
    q.box(8, 5, 17, 12, RU); q.box(11, 2, 12, 13, IR);
    q.box(4, 10, 9, 7, IR); q.R(4, 12, 6, 3, ink[0]); q.R(5, 12, 3, 2, BR[3]);
    q.R(13, 4, 8, 9, ember[0]); q.R(15, 1, 4, 3, BR[2]);
    for (const x of [14, 17, 20]) q.R(x, 6, 1, 6, ember[1 + f % 2]);
    return sprite(q);
  }

  // 倒梯形锅口和三轮残架由破坏画笔直接裁取。锅唇各六像素，开口五十，液面深七。
  function cauldron(f) {
    const q = pen(62, 58);
    q.box(5, 40, 52, 11, ink);
    for (const x of [13, 31, 49]) wheel(q, x, 50, 8, f, x === 31);
    for (let y = 10; y <= 45; y++) {
      const cut = Math.round(3 + Math.min(12, (y - 10) * 1.4));
      q.R(cut, y, 62 - cut * 2, 1, P.black); q.R(cut + 2, y, 58 - cut * 2, 1, IR[1]);
      q.R(cut + 3, y, 32 - cut, 1, IR[2]); q.R(cut + 5, y, 5, 1, IR[3]); q.R(cut + 6, y, 2, 1, IR[4]);
    }
    for (const d of [-1, 1]) for (const offset of [0, 9]) {
      rod(q, 31 + (26 - offset) * d, 11, 31 + (19 - offset) * d, 43, offset ? BR : RU, 6);
    }
    q.box(6, 38, 50, 6, IR);
    q.box(21, 17, 20, 21, BR); q.R(23, 19, 16, 17, P.black);
    for (let i = 0; i < 4; i++) q.R(25 + 4 * i, 23, 2, 11, ember[(f + i) % 2 + 1]);
    q.R(24, 21, 14, 2, IR[2]);
    q.box(0, 6, 62, 6, BR); q.R(6, 2, 50, 7, P.black); q.R(6, 2, 50, 1, BR[3]);
    q.R(6, 7, 50, 2, ember[1]); q.R(6, 9, 50, 1, BR[3]);
    for (const u of [0, 56]) q.box(u, 0, 6, 10, BR);
    for (let i = 0; i < 10; i++) {
      const h = (i + f) % 3 + 1, x = 7 + i * 5;
      q.R(x, 8 - h, 4, h + 1, ember[2]); q.R(x, 8 - h, 2, 1, ember[3]);
    }
    return sprite(q);
  }

  // 红铜气囊以三圈黄铜箍束紧。投弹时下方两扇舱门分开，击落后只留下撕开的蒙皮和停转的桨。
  function drone(f) {
    const q = pen(54, 32), wreck = f === 6;
    // 气囊和吊舱留在原有的 43×25 命中区内。仅把顶阀、尾桨和门沿伸到轮廓外。
    q.box(19, 0, 7, 6, IR); q.R(18, 0, 9, 2, BR[2]);
    for (let y = 3; y <= 18; y++) {
      const r = Math.round(21 * Math.sqrt(1 - ((y - 10.5) / 7.7) ** 2));
      const cut = wreck && y < 9 ? Math.floor((10 - y) * 1.7) : 0;
      q.R(22 - r, y, 2 * r + 1 - cut, 1, ink[0]);
      if (y > 3 && y < 18) q.R(23 - r, y, 2 * r - 1 - cut, 1, y > 12 || wreck ? RU[1] : RU[2]);
      if (y > 4 && y < 9) q.R(24 - r, y, r, 1, RU[3]);
    }
    for (const x of [9, 20, 31]) {
      const v = x === 20 ? 4 : 6;
      q.box(x, v, 4, 22 - 2 * v, BR);
    }
    q.R(3, 12, 39, 3, COAT[0]); q.R(4, 12, 37, 1, RU[3]);
    q.box(37, 4, 7, 12, RU); q.box(41, 9, 11, 5, IR);
    const span = wreck ? 1 : [9, 5, 2, 6][f % 4];
    q.box(50, 11 - span, 4, 2 * span + 1, BR);
    for (const x of [11, 33]) rod(q, x, 15, 22, 24);
    q.box(9, 19, 27, 9, RU); head(q, 12, 15);
    q.R(10, 24, 25, 2, BR[2]); q.R(18, 27, 8, 4, IR[0]);
    const open = f === 4 ? 4 : f === 5 ? 2 : 0;
    for (const d of [-1, 1]) q.box(18 + d * (4 + open), 26, 8, 6, BR);
    return { c: q.c, ax: 22.5, ay: 28 };
  }

  // 断绳和完整姿态共用同一只发条兵箱。坠落帧没有伞面，受击蒙版也只能取到箱体。
  function pod(f) {
    const falling = f === 4, q = pen(48, 68), cx = 24 + walk[f % 4];
    if (!falling) {
      for (const dx of [-21, -9, 9, 21]) q.line(cx + dx, 19, 24 + Math.sign(dx) * 10, 48, IR[0]);
      for (let i = -21; i <= 21; i++) {
        const y = Math.floor(20 - 20 * Math.sqrt(1 - i * i / 441)), k = Math.abs(i);
        const low = 20 - Math.round(Math.sin((k % 11) * Math.PI / 11) * 4);
        const col = k <= 5 || k > 15 ? RU : P.steam;
        q.R(cx + i, y, 1, low - y + 2, ink[0]);
        q.R(cx + i, y + 1, 1, low - y, col[i < -3 ? 2 : 1]);
        if (k < 16) q.px(cx + i, y + 1, col === RU ? RU[3] : P.white);
      }
    }
    q.box(12, 46, 24, 21, RU); q.box(11, 45, 26, 5, BR);
    head(q, 16, 50); q.R(16, 60, 16, 2, BR[2]);
    for (const x of [13, 31]) q.box(x, 49, 4, 17, IR);
    q.box(12, 64, 24, 4, IR);
    return sprite(q);
  }

  // 机械犬逆折的后膝和前爪相向收伸。放下地雷后背架留空，回撤时不再背第二枚雷。
  function hound(f) {
    const q = pen(40, 24), k = walk[f % 4];
    for (const [x, d] of [[12, -1], [28, 1]]) for (const j of [-1, 1]) {
      const knee = x - d * 4 + j * k, toe = x + d * 3 - j * k;
      rod(q, x, 11, knee, 17); rod(q, knee, 17, toe, 22, IR, 4);
      q.R(knee - 1, 16, 3, 2, BR[2]); q.R(toe - 3, 22, 6, 2, ink[0]);
    }
    rod(q, 29, 11, 37, 5 + k, BR); q.box(35, 3 + k, 5, 4, BR);
    q.box(10, 7, 23, 9, IR); q.box(17, 6, 14, 5, RU);
    if (f < 4) {
      q.box(18, 2, 11, 6, ink); q.R(20, 0, 7, 3, ember[1]); q.R(21, 0, 3, 1, ember[3]);
    }
    rod(q, 7, 7, 12, 1, IR); head(q, 3, 5);
    q.box(0, 11, 10, 5, RU); q.R(1, 14, 6, 1, IR[4]); wheel(q, 15, 12, 4, f, true);
    return sprite(q);
  }

  // 前四帧为行进。枪炮的第五、第六帧为击发及复位，空中单位另存失效帧。
  const MOBS = { crawler: { draw: crawler, frames: 4 }, barrel: { draw: rollBarrel, frames: 8 },
    soldier: { draw: soldier, frames: 6 }, sentry: { draw: f => cannon(f, false), frames: 6 },
    mortar_cart: { draw: f => cannon(f, true), frames: 6 }, steam_imp: { draw: steamImp, frames: 4 },
    supply_cart: { draw: supplyCart, frames: 4 }, flank_spider: { draw: spider, frames: 4 },
    cauldron: { draw: cauldron, frames: 4 }, gyro_drone: { draw: drone, frames: 7 },
    paratroop_pod: { draw: pod, frames: 5 }, sapper_hound: { draw: hound, frames: 8 } };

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
