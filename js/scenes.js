// 战斗场景：畜牧乡野（前三场）、铁匠铺后院（历史样机）、后巷（第一章）、伦敦郊区（第二章）、野地（竞技场外遭遇战）、预选赛（其余竞技场比赛）。
// 每个场景从远到近绘制天空、远景、中远景、中景、地面与近景，全部使用相同的深度投影。
// 规则同 docs/art-style.md：硬像素、左上光、渐变用 4×4 Bayer 抖动；背景只用中低明度、低饱和，只有炉火、灯这类发光物可以亮。
// 纹理一次画好（按场景缓存），每帧只做平铺 / 圆筒采样，再叠一点程序化的小动效（烟、火星、风车、火车、人群、草）。
// 世界坐标：地平线 HZ = 408，中景底 GE = 538，地面纹理从 F0 = 552 开始，车在 GROUND = 648。画在 battle-view 的「视口像素」里（左上角 = 镜头角）。
window.SA = window.SA || {};

SA.Scenes = (() => {
  const P = SA.PAL, TAU = Math.PI * 2;
  const W = 1280, H = 720, GROUND = 648, HZ = 408, GE = 538, F0 = 552;
  const TW = 1248;   // 可平铺纹理的周期
  const SKY0 = -640;   // 天空纹理顶端的世界 y（镜头拉到最远时顶上还是天）
  const NAMES = { forge: SA.Config.text("scenes_7b027a6f1bfd"), alley: SA.Config.text("scenes_40ce848ef910"), suburb: SA.Config.text("scenes_5e2b07c4d91a"), wild: SA.Config.text("scenes_9d0944117539"), qual: SA.Config.text("scenes_4681f19cf96d"), waste: SA.Config.text("scenes_waste") };

  // 乡野复用现有野地显示名。
  NAMES.rural = NAMES.wild;
  // 正式前三场从乡野起步；序幕女王战保留大型竞技场。显式场景仍供试驾与工具覆盖。
  function pick(opts = {}) {
    if (opts.openingDuel) return 'qual';
    if (opts.scene && NAMES[opts.scene]) return opts.scene;
    if (opts.mode === 'side') return 'wild';
    if (opts.mode === 'campaign' && /^0,/.test(opts.storyKey || opts.stageKey || '')) return 'rural';
    if (opts.mode === 'campaign' && /^1,/.test(opts.storyKey || '')) return 'alley';   // 第一章 · 白教堂后巷
    if (opts.mode === 'campaign' && /^2,/.test(opts.storyKey || '')) return 'suburb';  // 第二章 · 伦敦郊区
    return 'qual';
  }

  // ---------- 像素缓冲 ----------
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const bayer = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const U32 = {};
  const u32 = (hex) => U32[hex] || (U32[hex] = (0xff000000 | (parseInt(hex.slice(5, 7), 16) << 16) | (parseInt(hex.slice(3, 5), 16) << 8) | parseInt(hex.slice(1, 3), 16)) >>> 0);
  // w × h 的画布；wrap = 横向循环（跨过右边界的东西从左边接着画），可平铺纹理都用它
  function Pix(w, h, wrap) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }), img = x.createImageData(w, h), d = new Uint32Array(img.data.buffer);
    const put = (px, py, col) => {
      if (col == null) return;
      px = Math.floor(px); py = Math.floor(py);
      if (py < 0 || py >= h) return;
      if (px < 0 || px >= w) { if (!wrap) return; px = ((px % w) + w) % w; }
      d[py * w + px] = typeof col === 'number' ? col : u32(col);
    };
    const has = (px, py) => { px = Math.floor(px); py = Math.floor(py); if (py < 0 || py >= h) return false; if (px < 0 || px >= w) { if (!wrap) return false; px = ((px % w) + w) % w; } return d[py * w + px] !== 0; };
    // 建筑和看台有大量同色矩形。只做一次调色与裁剪，跨接缝的部分折回行首。
    const rect = (x0, y0, ww, hh, col) => {
      if (col == null) return;
      let left = Math.round(x0), right = Math.round(x0 + ww);
      const top = Math.max(0, Math.round(y0)), bottom = Math.min(h, Math.round(y0 + hh));
      if (wrap) {
        const len = Math.min(w, right - left);
        if (left < 0 || left >= w) left = ((left % w) + w) % w;
        right = left + len;
      } else {
        left = Math.max(0, left); right = Math.min(w, right);
      }
      if (right <= left || top >= bottom) return;
      const pixel = typeof col === 'number' ? col : u32(col);
      for (let y = top * w; y < bottom * w; y += w) {
        if (right === left + 1) d[y + left] = pixel;
        else d.fill(pixel, y + left, y + Math.min(right, w));
        if (right > w) d.fill(pixel, y, y + right - w);
      }
    };
    const disc = (cx, cy, r, col, ry = r) => {
      for (let yy = Math.floor(cy - ry); yy <= cy + ry; yy++) for (let xx = Math.floor(cx - r); xx <= cx + r; xx++) {
        const dx = (xx + 0.5 - cx) / r, dy = (yy + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) put(xx, yy, typeof col === 'function' ? col(xx, yy, dx, dy) : col);
      }
    };
    const line = (x0, y0, x1, y1, col, th = 1) => {
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let i = 0; i <= n; i++) { const k = i / n; rect(Math.round(x0 + (x1 - x0) * k - (th - 1) / 2), Math.round(y0 + (y1 - y0) * k - (th - 1) / 2), th, th, col); }
    };
    // 竖向抖动渐变：stops = [[y, 色]...]，相邻两色之间按 Bayer 过渡
    const vgrad = (stops) => {
      for (let i = 0; i < stops.length - 1; i++) {
        const [ya, ca] = stops[i], [yb, cb] = stops[i + 1];
        const lo = u32(ca), hi = u32(cb);
        for (let yy = ya; yy < yb; yy++) {
          if (yy < 0 || yy >= h) continue;
          const row = Math.floor(yy) * w, mix = (yy - ya) / (yb - ya);
          // 天空与河面铺满整行，Bayer 每四列重复。纯色色带直接填满，不逐点裁剪。
          if (lo === hi) d.fill(lo, row, row + w);
          else for (let x = 0; x < 4; x++) {
            const color = bayer(x, yy) < mix ? hi : lo;
            for (let j = row + x; j < row + w; j += 4) d[j] = color;
          }
        }
      }
    };
    // 1px 外轮廓（只描在空白处），col = 描边色
    const outline = (col, x0 = 0, x1 = w) => {
      const o = u32(col), mark = [];
      for (let yy = 0; yy < h; yy++) for (let xx = x0; xx < x1; xx++) if (!d[yy * w + xx] && (has(xx - 1, yy) || has(xx + 1, yy) || has(xx, yy - 1) || has(xx, yy + 1))) mark.push(yy * w + xx);
      for (const i of mark) d[i] = o;
    };
    const done = () => { x.putImageData(img, 0, 0); return c; };
    return { c, w, h, put, has, rect, disc, line, vgrad, outline, done, pixels: d };
  }
  const mk = (w, h, readback = false) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', readback ? { willReadFrequently: true } : undefined)]; };
  const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // 起伏的山脊线：几组正弦叠加，保证在 TW 周期上首尾相接
  const ridge = (u, base, amps, seed) => amps.reduce((s, [a, k], i) => s + a * Math.sin((u / TW) * TAU * k + seed * (i + 1) * 1.7), base);

  // ---------- 圆球动物的场景布置 ----------
  // 每次开战只建立一次独立的视觉种子。动物不进入物理，也不消耗战斗随机数。
  // 静态场景纹理继续复用；动物选择单独清空，重打同一关也能遇见不同的小家伙。
  const CATS = SA.Animals?.cats || [];
  const CLIMBERS = [...CATS, 'mouse', 'squirrel'];
  const DOGS = SA.Animals?.dogs || [];
  let animalSerial = 0, animalRandom, audienceSeed = 1;
  const animalCast = new Map();
  function beginAnimals(seed) {
    const clock = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const n = seed == null ? (Math.floor(clock * 1000) ^ Math.imul(++animalSerial, 1103515245)) >>> 0 : seed >>> 0;
    animalRandom = rng(n % 2147483646 + 1);
    audienceSeed = n % 2147483646 + 1;
    animalCast.clear();
  }
  function animal(key, pool, chance = 1) {
    if (!animalRandom) beginAnimals();
    if (!animalCast.has(key)) animalCast.set(key, animalRandom() < chance ? pool[Math.floor(animalRandom() * pool.length)] : null);
    return animalCast.get(key);
  }
  function animalPaint(g, id, x, y, r, t, look) {
    if (!id || !SA.Animals) return;
    SA.Animals.paint(g, id, Math.round(x), Math.round(y), r, t, look);
  }
  // 扫描煤球头部中间的真实不透明像素，猫踩在帽沿或头顶，而不是凭固定身高悬空。
  const animalHeadTop = new WeakMap();
  function headTop(cv) {
    if (!animalHeadTop.has(cv)) {
      const w = cv.width, h = cv.height, a = cv.getContext('2d').getImageData(0, 0, w, h).data;
      let top = h;
      for (let y = 0; y < h && top === h; y++) for (let x = Math.floor(w / 2) - 2; x <= Math.floor(w / 2) + 2; x++) if (a[(y * w + x) * 4 + 3]) { top = y; break; }
      animalHeadTop.set(cv, top);
    }
    return animalHeadTop.get(cv);
  }
  // 锚点随支撑物使用相同视差和纵向镜头偏移。猫、鼠、松鼠可以爬高，狗始终在平地。
  function animalBack(id, S, g, vw, oy, camx, t) {
    if (!SA.Animals) return;
    // 大赛场的中景使用环形看台，地面动物跟随看台脚下的围板。
    const per = S.mid?.width || TW;
    const at = (key, pool, u, y, r = 6, chance = 1, par = 0.45) => {
      const who = animal(id + ':' + key, pool, chance);
      if (!who) return;
      const depth = id === 'rural' || id === 'qual' ? (par === 0.15 ? 0.07 : 0.22) : par;
      depthLayer(g, S, vw, oy, camx, depth, (lw, ly, lx) => {
        spots(u, lx, per, lw, 32, x => animalPaint(g, who, x, y - ly, r, t, x < lw / 2 ? 1 : -1));
      });
    };
    if (id === 'rural') {
      at('barn', CATS, 377, 437, 5, 0.85, 0.15);
      at('fence', CLIMBERS, animal('rural:post', [289, 357, 561, 901]), 504, 6, 0.65);
      at('dog', DOGS, animal('rural:path', [142, 676, 824, 985]), GE + 2, 7, 0.85);
      at('hen', ['hen'], animal('rural:grass', [244, 422, 589]), GE, 6);
      at('duck', ['duck', 'rabbit'], 1140, GE, 6, 0.8);
    } else if (id === 'alley') {
      const win = animal('alley:sill', S.sills);
      if (win) at('window', CATS, win.x + win.w / 2, win.y + win.h, 6, 0.8);
      const chim = animal('alley:pot', S.chims);
      if (chim) at('chimney', ['soot', 'tortie', 'mouse'], chim[0], chim[1] + 1, 5, 0.65);
      at('dog', DOGS, animal('alley:gap', [247, 713, 857, 1180]), GE + 1, 7, 0.7);
      at('pigeon', ['pigeon'], 531, GE, 6);
      at('mouse', ['mouse'], 1090, GE, 4, 0.65);
    } else if (id === 'suburb') {
      at('picnicDog', ['beagle', 'shiba'], S.picnic - 20, GE, 7, 0.85);
      at('hedgehog', ['hedgehog'], 698, GE, 5);
      at('boatRoof', CATS, 1568, 446, 5, 0.8);
      at('bench', ['squirrel', 'calico'], 1320, 525, 5, 0.7);
      at('rabbit', ['rabbit', 'duck'], 936, GE, 6, 0.75);
    } else if (id === 'wild') {
      at('fox', ['fox'], 560, GE, 7);
      at('rabbit', ['rabbit'], 122, GE, 5, 0.8);
      at('squirrel', ['squirrel'], 636, 430, 5, 0.8);
      at('stonewall', CLIMBERS, 947, GE - 29, 5, 0.65);
    } else if (id === 'waste') {
      at('crow', ['crow'], 338, GE, 6);
      at('scrapMouse', ['mouse'], 468, GE, 4, 0.85);
      at('wall', ['soot', 'tortie'], S.sheet[0] - 40, S.sheet[1] - 6, 5, 0.7);
      at('dog', ['sheepdog'], 1210, GE, 6, 0.25);
    } else if (id === 'forge') {
      at('barrel', ['soot', 'tortie', 'mouse'], 989, GE - SA.HomeScene.BASE + 252, 6, 0.8);
      at('puppy', ['puppy', 'beagle'], S.anvil[0] + 65, GE + 9, 7, 0.8);
      at('mouse', ['mouse'], S.houseX + 225, GE + 8, 4, 0.75);
    } else {
      // 大赛场人多物小，猫狗各只有极低几率。礼帽鸽球贴着看台最下方的围板走。
      at('derby', ['derby'], 524, F0 - 1, 6, 0.7);
      at('dog', DOGS, 860, F0 - 1, 6, 0.025);
    }
  }

  // ---------- 每帧的采样 ----------
  // 平铺层：tex 顶边在世界 y0，横向按 rot 偏移（rot = 镜头 x × 视差）
  function strip(g, tex, y0, rot, vw, oy, bottom) {
    const src = typeof panoStrip === 'function' ? panoStrip(tex) : tex;
    const per = src.width, u = ((rot % per) + per) % per, y = y0 - oy;
    for (let x = -u; x < vw; x += per) {
      g.drawImage(src, x, y);
      // 远层不再跟地面等量纵移，用纹理最底行延展土地，避免广角或低机位漏出天空。
      if (bottom > y + src.height) g.drawImage(src, 0, src.height - 1, per, 1, x, y + src.height, per, Math.ceil(bottom - y - src.height));
    }
  }
  // 天空只在竖向跟随 0.8%。所有场地在同一屏幕坐标中画日月与云，随后恢复世界镜头。
  function beginSky(g, S, vw, vh, oy) {
    const z = S.skyZoom, skyW = vw * z, skyY = oy * z * 0.008;
    g.save();
    g.scale(1 / z, 1 / z);
    paintSky(g, S, skyW, vh * z, skyY);
    return { skyW, skyY };
  }

  // 以镜头中心计算横向视差。原先用左边界乘变焦倍率，原地推镜也会带着城市横移。
  // 看台、田埂等落在赛道后沿 F0。远景独立于赛道升降，近镜地面抬高超过缓冲区后
  // 才带起远处的山脊，保留风车和建筑的轮廓。仰拍时前几层自然下移，露出河面和屋顶。
  function depthLayer(g, S, vw, oy, camx, depth, draw) {
    S.study?.cut(depth);
    const z = S.skyZoom || 1, lz = 1 + (z - 1) * depth, screenW = vw * z;
    const lw = screenW / lz;
    const lx = (camx + vw / 2 - screenW / 2) * depth + (screenW - lw) / 2 - (S.panoYaw || 0) * lw;
    const rise = F0 - (F0 - oy) * z;
    const lift = depth >= 0.07 ? rise : rise * depth + Math.max(0, rise - 52) * Math.min(0.74, depth * 30);
    const ly = (lift + F0 * (lz - 1)) / lz;
    const bottom = (S.viewHeight || H / z) * z / lz;
    g.save(); g.scale(lz / z, lz / z);
    draw(lw, ly, lx, bottom);
    g.restore();
  }
  // 纹理坐标 u 在平铺层上落在屏幕哪几列（可能有两三份）
  function spots(u, rot, per, vw, pad, fn) {
    const r = ((rot % per) + per) % per;
    for (let x = u - r - per; x < vw + pad; x += per) if (x > -pad) fn(x);
  }
  // 圆筒层（预选赛看台）：屏幕中间 1:1，越往两边越压缩，像绕着圆形场地转。tex 是两圈宽（采样跨接缝时不用拆）
  function drum(g, tex, y0, rot, vw, oy, bottom) {
    const K0 = 0.82, R = (vw / 2) / K0, per = tex.width / 2, th = tex.height, STEP = 4, y = y0 - oy;
    const tx = (sx) => rot + Math.asin(Math.max(-1, Math.min(1, (sx - vw / 2) / (vw / 2))) * K0) * R;
    let t0 = tx(0);
    for (let sx = 0; sx < vw; sx += STEP) {
      const t1 = tx(sx + STEP), u = ((t0 % per) + per) % per;
      // 采样带两端共用连续的纹理坐标，追弹推拉时不会整列跳到相邻的观众上。
      g.drawImage(tex, u, 0, t1 - t0, th, sx, y, STEP, th);
      if (bottom > y + th) g.drawImage(tex, u, th - 1, t1 - t0, 1, sx, y + th, STEP, Math.ceil(bottom - y - th));
      t0 = t1;
    }
  }
  const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  function blob(g, cx, cy, r, c) {
    g.fillStyle = c;
    for (let y = -Math.floor(r); y <= r; y++) { const w = Math.floor(Math.sqrt(Math.max(0, r * r - y * y))); g.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1); }
  }
  // 一缕烟：从 (x, y) 往上飘、被风吹向右，t 是时间；k = 粗细倍数
  function smoke(g, x, y, t, seed, cols, k = 1, rise = 70, wind = 26) {
    for (let i = 0; i < 5; i++) {
      const f = ((t * 0.16 + i / 5 + seed * 0.37) % 1), r = (2 + f * 8) * k;
      g.globalAlpha = 0.5 * (1 - f) * (f < 0.08 ? f / 0.08 : 1);
      blob(g, x + f * wind * k + Math.sin(f * 5 + seed) * 2, y - f * rise * k, r, f < 0.35 ? cols[1] : cols[0]);
    }
    g.globalAlpha = 1;
  }
  // 天空：竖向抖动渐变做成 64 宽的图案，铺满整个视口（天空不跟镜头平移）
  function skyTex(stops) {
    const p = Pix(64, HZ + 160 - SKY0), seam = 12, st = [];
    // 一条条平的色带，只在交界处留 12px 抖动过渡（大面积整片抖动会像纱窗）
    stops.forEach(([y, c], i) => { if (i) st.push([y - SKY0 - seam, stops[i - 1][1]]); st.push([y - SKY0, c]); });
    p.vgrad(st.filter(([y], i) => i === 0 || y > st[i - 1][0]));
    return p.done();
  }
  // 天空：64 宽的图案先铺成一张 2112 宽的整图（比镜头拉到最远时的视口还宽），每帧一次 drawImage，比图案填充快得多
  function paintSky(g, S, vw, vh, oy) {
    const top = SKY0 - oy;
    if (top > 0) R(g, 0, 0, vw, top, S.skyTop);
    if (!S.skyWide) { const [c, x] = mk(2112, S.sky.height); for (let i = 0; i < 2112; i += 64) x.drawImage(S.sky, i, 0); S.skyWide = c; }
    g.drawImage(S.skyWide, 0, top);
  }
  // 云：几团抖动的椭圆叠出来，下缘压暗、上缘受光
  function cloud(w, h, cols, seed) {
    const p = Pix(w, h), r = rng(seed), puffs = [];
    for (let i = 0; i < 7; i++) { const k = i / 6; puffs.push([w * (0.12 + 0.76 * k) + (r() - 0.5) * 10, h * 0.62 - Math.sin(k * Math.PI) * h * 0.25 * (0.6 + r() * 0.6), h * (0.22 + 0.2 * Math.sin(k * Math.PI)) + r() * 4]); }
    for (const [cx, cy, rr] of puffs) p.disc(cx, cy, rr * 1.5, (x, y, dx, dy) => (dy > 0.45 ? cols[0] : dy < -0.35 && dx < 0.3 ? cols[2] : bayer(x, y) < 0.5 - dy ? cols[1] : cols[0]), rr);
    for (let x = 0; x < w; x++) for (let y = Math.floor(h * 0.72); y < h; y++) if (p.has(x, y) && y > h * 0.8) p.put(x, y, bayer(x, y) < 0.5 ? 0 : cols[0]);
    return p.done();
  }
  // 云按固定天空周期飘动，周期不取视口宽度，缩放和横竖屏切换不会重排云的位置。
  function clouds(g, S, vw, oy, camx, t) {
    const yaw = S.panoYaw || 0, per = S.panoActive ? TW * 4 : TW * 2;
    for (const c of S.clouds) {
      spots(c.x + t * c.v * 0.2, camx * c.par * 0.15 - yaw * vw, per, vw, c.img.width, x => {
        g.drawImage(c.img, Math.round(x), Math.round(c.y - oy));
      });
    }
  }
  // 一群鸟（剪影的小 v，翅膀两帧），每 period 秒飞过一次
  function birds(g, vw, oy, t, y0, period, col, dir = 1) {
    const ph = (t * 0.3 % period) / period, x0 = dir > 0 ? -60 + ph * (vw + 160) : vw + 60 - ph * (vw + 160);
    if (ph > 0.9) return;
    g.fillStyle = col;
    for (let i = 0; i < 6; i++) {
      const bx = Math.round(x0 - dir * (i % 2 ? 1 : -0.4) * i * 9), by = Math.round(y0 - oy + Math.abs(i - 2.5) * 5 + Math.sin(t * 2 + i) * 2);
      const up = Math.floor(t * 6 + i) % 2;
      g.fillRect(bx, by, 1, 1); g.fillRect(bx - 2, by - 1 + up * 2, 2, 1); g.fillRect(bx + 1, by - 1 + up * 2, 2, 1);
    }
  }

  // =====================================================================
  // 伦敦赛场面朝泰晤士河。把标志建筑压在同一段河湾，保留从西到东的次序。
  // 三张底图只在首次进入时绘制。追弹镜头越过赛棚后，近岸屋脊和水道才完整露出。
  function* london(S) {
    const width = TW * 2, river = 316, r = rng(1897);
    const p = Pix(width, 566, true), ink = '#434453', roof = '#485565', copper = '#638486';
    const stone = '#b18a69', sun = '#dcaf79', shade = '#755d59', glass = '#565060', lamp = '#f2c27d';
    // 隔雾的北岸只分两层，尖塔、烟囱和缓坡打破连成一线的天际线。
    const skyline = Pix(width, 340, true);
    for (let row = 0; row < 2; row++) {
      const wall = row ? '#847383' : '#ac8581', cap = row ? '#766b7c' : '#a37f81';
      for (let x = 0; x < width;) {
        const w = 10 + Math.floor(r() * 21), y = 231 + row * 23 + Math.floor(r() * 23 + 12 * Math.sin(x * TAU * 4 / width));
        skyline.rect(x, y, w + 1, 340 - y, wall);
        skyline.rect(x, y - 3, w + 1, 4, cap);
        if (r() < 0.75) skyline.rect(x + 4, y - 15, 4, 14, wall);
        if (r() < 0.105) {
          skyline.rect(x + 1, y - 24, 9, 28, cap);
          for (let k = 0; k < 30; k++) skyline.rect(x + k / 6, y - 24 - k, 11 - k / 3, 1, cap);
        }
        x += w;
      }
    }
    S.horizon = skyline.done();
    yield;
    // 联排砖房。用连续檐线、侧墙、成组烟囱、阁楼窗和朝阳面区分街区。
    function houses(q, base, dark, size = 1) {
      const bricks = dark ? ['#624b4b', '#72544e', '#594955', '#776052'] : ['#976958', '#8b6460', '#ad805e', '#996958'];
      const slate = dark ? '#333748' : roof, edge = dark ? '#896857' : '#c59670';
      for (let x = 0; x < width;) {
        const w = Math.floor((20 + r() * 26) * size);
        const slope = dark ? Math.round(12 * Math.sin(x / 67 + base) + 7 * Math.cos(x / 27)) : 0;
        const y = base + slope - Math.floor((25 + r() * 25) * size);
        const h = Math.floor((6 + r() * 8) * size), end = dark ? base + 60 : base;
        q.rect(x, y, w, end - y, bricks[Math.floor(r() * bricks.length)]);
        q.rect(x + w - 7 * size, y, 7 * size, end - y, dark ? '#443944' : shade);
        for (let k = 0; k < h; k++) q.rect(x - 1 + k / 2, y - k, w + 2 - k, 1, slate);
        q.rect(x + h / 2 - 1, y - h, w - h + 2, 1, edge);
        for (let k = 0; k < 2; k++) {
          q.rect(x + 5 + k * 4, y - h - 8, 3, 12, slate);
          q.rect(x + 4 + k * 4, y - h - 8, 5, 2, dark ? ink : shade);
        }
        q.rect(x, y, w, 2, edge);
        for (let a = x + 3; a < x + w - 8 * size; a += Math.round(7 * size)) {
          if (h > 8 && a % 3 === 0) { q.rect(a, y - 6, 5, 5, edge); q.rect(a + 1, y - 5, 3, 4, ink); }
          for (let b = y + 5; b < end - 5; b += Math.round(10 * size)) {
            q.rect(a, b, 3 * size, 6 * size, r() < 0.14 ? (dark ? '#d99b61' : '#e1ae70') : dark ? '#393441' : glass);
            q.rect(a - 1, b + 6 * size, 3 * size + 2, 1, edge);
          }
        }
        x += w;
      }
    }
    houses(p, river, false);
    // 阴面石柱与亮边重复成哥特窗棂，坡顶按朝向各画一个受光面。
    function spire(x, y, w, h) {
      for (let i = 0; i < h; i++) {
        const a = Math.max(1, Math.round(w * (1 - i / h)));
        p.rect(x - a, y - i, a * 2 + 1, 1, ink);
        p.rect(x - a, y - i, a, 1, copper);
      }
      p.rect(x, y - h - 5, 1, 7, shade); p.put(x, y - h - 5, lamp);
    }
    function facade(x, y, w, h) {
      p.rect(x, y, w, h, stone);
      p.rect(x + w - 6, y, 6, h, shade);
      p.rect(x, y, w, 2, sun); p.rect(x, y + 2, w, 2, shade);
      for (let a = x + 2; a < x + w - 6; a += 6) {
        p.rect(a - 1, y + 4, 1, h - 4, sun);
        for (let b = y + 8; b < y + h - 5; b += 17) {
          p.rect(a + 1, b, 3, Math.min(y + h - b, 12), glass);
          p.rect(a + 2, b - 2, 1, 4, glass);
          p.rect(a + 1, b + 4, 3, 1, stone);
          if (r() < 0.28) p.rect(a + 1, b + 1, 2, 3, '#ecb778');
        }
      }
    }
    // 威斯敏斯特宫、维多利亚塔和伊丽莎白塔。钟面刻度、分针与屋顶的铜色亮边保留到单像素。
    facade(76, 259, 216, 57);
    for (let x = 80; x < 286; x += 12) { p.rect(x, 252, 3, 10, shade); spire(x + 1, 253, 2, 5); }
    facade(84, 212, 33, 104); facade(79, 207, 43, 8);
    for (const x of [82, 90, 110, 118]) spire(x, 208, 3, 10);
    p.rect(99, 175, 1, 34, shade); p.rect(100, 176, 17, 8, '#a75448'); p.rect(100, 179, 17, 2, sun);
    facade(183, 235, 19, 27); spire(192, 234, 10, 43);
    const bx = 281, by = 178;
    facade(bx - 15, by + 19, 32, river - by - 19);
    for (const y of [204, 245, 285]) { p.rect(bx - 17, y, 36, 4, shade); p.rect(bx - 17, y, 36, 1, sun); }
    facade(bx - 20, by - 20, 42, 42);
    p.disc(bx - 2, by, 17, ink); p.disc(bx - 2, by, 15, sun); p.disc(bx - 2, by, 13, '#ffe2a1');
    for (let i = 0; i < 12; i++) p.disc(bx - 2 + 11 * Math.sin(i * TAU / 12), by + 11 * Math.cos(i * TAU / 12), 1, shade);
    p.line(bx - 2, by, bx - 8, by - 5, ink, 2); p.line(bx - 2, by, bx + 7, by - 6, ink, 2);
    facade(bx - 15, by - 38, 32, 19); spire(bx, by - 38, 17, 47);
    for (const i of [-18, 18]) { p.rect(bx + i - 2, by - 33, 5, 13, stone); spire(bx + i, by - 33, 4, 19); }
    p.rect(bx - 9, by - 62, 19, 2, sun);
    // 圣保罗大教堂。圆顶的弧肋收向灯笼亭，双层鼓座与两旁的小钟塔压住屋顶。
    const cx = 685, cy = 225;
    facade(cx - 81, 273, 162, 43);
    for (const x of [cx - 65, cx + 66]) {
      facade(x - 9, 242, 19, 36); p.disc(x, 241, 10, roof, 7); spire(x, 236, 4, 10);
    }
    facade(cx - 43, cy, 86, 53);
    p.rect(cx - 45, cy + 29, 90, 5, shade); p.rect(cx - 45, cy + 28, 90, 2, sun);
    p.disc(cx, cy, 40, (x, y, a, b) => y >= cy ? null : a < -0.56 ? '#82a099' : a < -0.16 ? copper : a < 0.5 ? roof : ink, 46);
    for (let i = -3; i <= 3; i++) for (let j = 0; j < 46; j++) {
      const dx = Math.round(i * 10 * Math.sqrt(1 - (j / 46) ** 2));
      p.rect(cx + dx, cy - j, 1, 1, i <= 0 ? '#a6aea0' : '#647980');
    }
    p.rect(cx - 43, cy - 2, 86, 3, shade); p.rect(cx - 42, cy - 2, 83, 1, sun);
    facade(cx - 8, cy - 64, 17, 20); p.disc(cx, cy - 65, 9, roof, 6);
    p.rect(cx - 1, cy - 84, 2, 14, stone); p.rect(cx - 5, cy - 80, 10, 2, sun);
    yield;
    // 泰晤士河与沿岸石堤。河灯倒影、烟囱的暗影都按各自的横坐标散开。
    p.rect(0, river - 4, width, 6, '#554955'); p.rect(0, river - 4, width, 1, sun);
    p.vgrad([[318, '#85767a'], [341, '#62717c'], [386, '#4f6070'], [566, '#414653']]);
    for (let i = 0; i < 2700; i++) {
      const x = Math.floor(r() * width), y = 318 + Math.floor(r() * 83);
      // 远岸的水纹短密，近处的反光拉成长条。
      p.rect(x, y, 2 + r() * (5 + (y - 318) / 5), 1, x % 130 < 16 ? '#c39775' : r() < 0.45 ? '#887e7b' : '#556070');
    }
    // 塔桥斜跨河湾。左端接远岸，右端落在伸入河道的码头，桥面、悬索和塔基共用透视落差。
    const drop = x => Math.round((x - 1016) / 26);
    for (const [x, dir, span] of [[816, -1, 42], [1216, 1, 76]]) {
      const deck = 304 + drop(x), foot = deck + 26;
      for (let i = 0; i < span; i++) {
        const a = x + i * dir, top = Math.round(deck + (312 - deck) * i / span);
        const water = Math.round(foot + (318 - foot) * i / span);
        p.rect(a, top, 1, water - top, shade);
        p.rect(a, top, 1, 2, stone); p.put(a, top, sun);
        if (i % 13 < 2) p.rect(a, top + 3, 1, water - top - 3, ink);
        p.rect(a, water - 3, 1, 3, ink);
      }
      p.rect(x - 9, deck - 6, 18, 32, shade); p.rect(x - 9, deck - 6, 5, 32, stone);
      p.rect(x - 11, deck - 7, 22, 3, ink); p.rect(x - 11, deck - 7, 22, 1, sun);
      p.rect(x - 11, foot - 4, 22, 4, ink);
    }
    for (let x = 816; x <= 1216; x++) {
      const dy = drop(x), k = Math.max(0, Math.abs(x - 1016) - 60) / 140;
      const y = dy + Math.round(228 + (1 - (1 - k) ** 2) * 70);
      if (k > 0) {
        p.rect(x, y, 1, 5, roof); p.put(x, y, '#80aca8');
        if (x % 9 === 0) p.rect(x, y, 2, 307 + dy - y, roof);
      } else if (x % 8 === 0) p.line(x, 226 + dy, x + 8, 235 + drop(x + 8), ink);
      for (const h of [223, 235, 304]) {
        if (k > 0 && h < 304) continue;
        p.rect(x, h + dy, 1, 6, ink); p.rect(x, h + dy, 1, 2, '#7a9b97');
      }
    }
    for (const x of [956, 1076]) {
      const dy = drop(x);
      facade(x - 15, 215 + dy, 31, 67); spire(x, 215 + dy, 15, 27);
      for (const dx of [-15, 15]) {
        facade(x + dx - 5, 207 + dy, 11, 119); spire(x + dx, 207 + dy, 6, 19);
        p.rect(x + dx - 7, 271 + dy, 14, 4, sun);
      }
      // 两段石砌台阶压到水线，桥墩倒影随波纹逐渐变窄、断开。
      p.rect(x - 22, 320 + dy, 44, 8, shade); p.rect(x - 22, 320 + dy, 44, 2, stone);
      p.rect(x - 25, 326 + dy, 50, 4, ink); p.rect(x - 25, 326 + dy, 50, 1, stone);
      for (let j = 0; j < 7; j++) p.rect(x - 23 + j * 2 + hash(x, j) * 7, 330 + dy + j * 2, 42 - j * 5, 1, j < 3 ? '#4c4e5e' : '#626271');
      for (let j = 0; j < 10; j++) p.rect(x - 10 + j, 282 + dy, 20 - j * 2, 10 - j, shade);
    }
    // 圣保罗与议会之间留出完整的石堤和水面，近处窄船从桥墩前方驶过。
    for (const [x, y, w, mast] of [[136, 339, 31, 24], [574, 357, 55, 39], [819, 334, 39, 0], [1150, 346, 67, 19]]) {
      p.rect(x, y, w, 4, ink); p.rect(x + 5, y + 4, w - 9, 2, ink);
      p.rect(x + 6, y - 6, w / 2, 6, shade); p.rect(x + 7, y - 7, w / 2, 1, sun);
      p.rect(x + 11, y - 5, 6, 2, lamp);
      if (mast) {
        p.rect(x + w / 2, y - mast, 1, mast, ink);
        p.line(x + w / 2, y - mast + 3, x + w - 3, y - 1, ink);
        for (let k = 0; k < mast - 8; k++) p.rect(x + w / 2 - k * 0.52 - 1, y - mast + 2 + k, k * 0.52, 1, '#b49b87');
      }
    }
    S.far = p.done(); S.farY = 0;
    yield;
    // 近岸有自己的视差，密集屋脊向下接到赛场所在的街道，仰拍时不会拉伸成条纹。
    const bank = Pix(width, 436, true), steel = '#303442';
    houses(bank, 92, true, 0.94);
    // 岸边的吊杆与吊钩。深色钢架在水面上留下空隙，不遮住对岸地标。
    for (const [x, h] of [[196, 40], [249, 61], [899, 53], [1200, 40]]) {
      bank.rect(x, 74 - h, 5, h + 34, steel);
      bank.line(x - 42, 80 - h, x + 18, 89 - h, steel, 3);
      bank.line(x, 69 - h, x - 42, 79 - h, steel); bank.line(x, 69 - h, x + 18, 89 - h, steel);
      bank.line(x, 109 - h, x - 29, 83 - h, steel, 2);
      bank.rect(x - 41, 81 - h, 1, 19, steel); bank.rect(x - 42, 100 - h, 4, 3, steel);
    }
    houses(bank, 146, true, 1.18);
    // 玻璃拱顶的火车站和运煤厂。重复的街屋被树冠、烟囱与站棚切成不同尺度的街区。
    for (let i = -113; i <= 113; i++) {
      const h = Math.round(62 * Math.sqrt(1 - (i / 113) ** 2));
      bank.rect(510 + i, 144 - h, 1, h + 100, steel);
      bank.rect(510 + i, 148 - h, 1, Math.max(0, h - 5), i % 11 ? (i < -29 ? '#728184' : '#505968') : steel);
      bank.rect(510 + i, 144 - h, 1, 1, '#ba8a62');
    }
    for (const y of [104, 125, 140]) bank.rect(510 - (y - 48) * 1.2, y, (y - 48) * 2.4, 2, steel);
    S.stacks = [[77, 31], [126, 61], [807, 47], [842, 72], [1120, 21]];
    for (const [x, y] of S.stacks) {
      for (let i = 0; i < 175; i++) {
        const w = 5 + Math.floor(i / 42);
        bank.rect(x - w, y + i, 2 * w, 1, '#4e3f48');
        bank.rect(x - w, y + i, w - 1, 1, i % 15 < 2 ? '#805547' : '#986050');
      }
      bank.rect(x - 8, y, 16, 5, steel); bank.rect(x - 8, y, 16, 1, '#bb8252');
    }
    houses(bank, 216, true, 1.48);
    for (const center of [178, 313, 635, 970, 1175]) for (let i = 0; i < 18; i++) {
      const x = center + r() * 122 - 61, y = 186 + r() * 26 + Math.abs(x - center) / 3;
      bank.disc(x, y, 15 + r() * 14, (a, b, u, v) => u + v < -0.75 ? '#585955' : v < 0 ? '#404b4a' : '#32383e');
    }
    // 让高架铁路斜穿画面。桥洞透出后排灯光，靠近镜头的屋脊逐级变大。
    houses(bank, 291, true, 1.43);
    for (let x = 0; x < width; x++) {
      const u = (x % 96 - 48) / 40, y = 231 + Math.round(19 * Math.sin(x * TAU / width * 2));
      const h = Math.abs(u) < 1 ? Math.round(55 - 41 * Math.sqrt(1 - u * u)) : 105;
      bank.rect(x, y, 1, h, '#473a40'); bank.rect(x, y, 1, 7, steel);
      bank.put(x, y, '#b48358'); bank.put(x, y + 8, '#936052');
      bank.rect(x, y + h - 6, 1, 6, '#282933');
      bank.put(x, y - 6, steel); if (x % 8 === 0) bank.rect(x, y - 6, 1, 6, steel);
    }
    houses(bank, 404, true, 2.04);
    bank.rect(0, 410, width, 26, '#2d2931');
    S.bank = bank.done();
  }

  // 预选赛：傍晚的临时赛场。远处伦敦河岸，天上飘着飞艇和两只热气球；
  // 中远景是游乐场（条纹帐篷、转着的摩天轮、螺旋滑梯塔）；中景是一圈木看台（人群起伏、挥帽子，顶上彩旗飘）；
  // 近景是前排观众的后脑勺和围绳，偶尔有彩纸飘过
  // =====================================================================
  // 标题空闲时一次只画一层。若玩家已经开战，同步补齐同一个生成器，绝不重复画已完成的部分。
  let qualLayers;
  function buildQual(step = false) {
    qualLayers ||= makeQual();
    let result;
    do { result = qualLayers.next(); } while (!step && !result.done);
    if (result.done) qualLayers = null;
    return result.value;
  }
  function* makeQual() {
    const S = { id: 'qual' };
    const C = {
      sky: [[SKY0, '#344765'], [44, '#405676'], [87, '#526885'], [122, '#686f8a'], [156, '#87788b'],
        [180, '#a88288'], [204, '#c59080'], [230, '#dd9f79'], [260, '#edb780'], [HZ + 160, '#efc18c']],
      red: ['#3e2224', '#56302e', '#6e4038'], cream: ['#4e4a42', '#625c50', '#767062'], navy: ['#1e2632', '#2a3444', '#3a4658'], green: ['#23302a', '#2e3e34'],
      wood: ['#1e1814', '#2a221c', '#382e24', '#463a2c'], crowd: ['#1a1818', '#262222', '#302a28', '#3e3530', '#4a3f38'],
      gnd: ['#221e18', '#2e2820', '#3a3228', '#463d30', '#554a3a'], near: '#0d0d10', rim: ['#4a505a', '#22252c'],
    };
    S.skyTop = C.sky[0][1];
    S.sky = skyTex(C.sky);
    S.clouds = [0, 1, 2].map(i => ({ img: cloud(180 + i * 60, 34 + i * 6, ['#92788a', '#b48b8c', '#dca58b'], 51 + i), x: i * 528 + 52, y: 103 + i * 23, v: 4 + i * 1.5, par: 0.02 }));
    // 气球（条纹）和飞艇的小精灵
    S.balloon = (() => { const p = Pix(24, 34); p.disc(12, 11, 11, (x, y, a) => (Math.floor((a + 1) * 3) % 2 ? (a < -0.3 ? C.red[2] : C.red[1]) : (a < -0.3 ? C.cream[2] : C.cream[1])), 11); p.line(5, 19, 9, 27, '#1e1c1c'); p.line(19, 19, 15, 27, '#1e1c1c'); p.rect(8, 27, 8, 6, C.wood[2]); p.rect(8, 27, 8, 1, C.wood[3]); p.outline('#1c1a1e'); return p.done(); })();
    S.airship = (() => {
      const p = Pix(120, 40);
      p.disc(56, 14, 50, (x, y, a, b) => (b < -0.4 ? C.cream[2] : b > 0.5 ? C.cream[0] : C.cream[1]), 12);
      for (let x = 14; x < 100; x += 12) for (let y = 3; y < 26; y++) if (p.has(x, y)) p.put(x, y, C.cream[0]);
      p.rect(100, 6, 12, 3, C.cream[0]); p.rect(104, 2, 6, 22, C.cream[0]); p.rect(98, 12, 18, 3, C.cream[0]);   // 尾翼
      p.rect(40, 28, 26, 6, C.navy[2]); p.rect(40, 28, 26, 1, C.cream[1]); for (let x = 43; x < 64; x += 5) p.rect(x, 30, 3, 2, '#7a6a40');   // 吊舱
      p.line(44, 25, 42, 28, C.navy[1]); p.line(62, 25, 64, 28, C.navy[1]);
      p.outline('#1c1e24');
      return p.done();
    })();
    yield;
    yield* london(S);
    yield;
    // 中远景：游乐场
    {
      const y0 = 240, p = Pix(TW, F0 - y0, true), r = rng(29), Y = (wy) => wy - y0, GL = 400;   // GL = 游乐场地面（被看台顶棚挡住，只露出上半截）
      for (let x = 0; x < TW; x++) { const top = Y(GL) + Math.round(Math.sin(x / 40) * 2); for (let y = top; y < F0 - y0; y++) p.put(x, y, bayer(x, y) < 0.4 ? C.green[0] : C.green[1]); }
      for (let i = 0; i < 16; i++) { const tx = Math.floor(r() * TW), rr = 7 + r() * 6; p.disc(tx, Y(GL - 4), rr, (x, y, a, b) => (b < -0.3 && a < 0 ? C.green[1] : C.green[0]), rr * 0.8); }
      // 条纹大帐篷：圆锥顶 + 竖条纹墙 + 顶尖小旗杆
      const tent = (cx, w, hh, cols) => {
        const top = Y(GL) - hh;
        for (let x = cx - w; x <= cx + w; x++) {
          const k = Math.abs(x - cx) / w, roof = Math.round(top + k * hh * 0.45), band = Math.floor((x - cx + w) / 6) % 2;
          for (let y = roof; y < Y(GL); y++) p.put(x, y, y < top + hh * 0.45 ? (band ? cols[0][1] : cols[1][1]) : (band ? cols[0][0] : cols[1][0]));
          p.put(x, Math.round(top + hh * 0.45), C.wood[1]);
          if (Math.abs(x - cx) % 7 === 3) p.put(x, Math.round(top + hh * 0.45) + 1, C.wood[1]);
        }
        p.rect(cx, top - 10, 1, 10, C.wood[1]);
        return [cx + 1, y0 + top - 10];
      };
      S.pennants = [tent(180, 50, 88, [C.red, C.cream]), tent(560, 36, 70, [C.navy, C.cream]), tent(1040, 56, 96, [C.red, C.cream])];
      // 螺旋滑梯塔
      const hx = 860; for (let y = Y(300); y < Y(GL); y++) { const k = (y - Y(300)) / 100, w = 5 + k * 8; p.rect(hx - w, y, w * 2, 1, (Math.floor((y - Y(300) + k * 6) / 6) % 2) ? C.cream[1] : C.red[1]); } p.rect(hx - 6, Y(292), 12, 8, C.red[2]); p.rect(hx - 1, Y(280), 2, 12, C.wood[1]);   // 螺旋滑梯塔
      // 摩天轮底座（轮子动效另画）
      const fx = 360, fy = Y(318); p.line(fx - 30, Y(GL), fx, fy, C.wood[1], 2); p.line(fx + 30, Y(GL), fx, fy, C.wood[1], 2);
      S.ferris = [fx, y0 + fy];
      S.mid2 = p.done(); S.mid2Y = y0;
    }
    // 中景：四帧共用一份座次。海选只缓存当前场，换签或重开都重新抽座，不消耗战斗随机数。
    function standSeats(round, seed, previousCount) {
      // 看台退到场后，六排矮台阶保留人潮密度；圆煤球留出双眼与相邻身体之间的空隙。
      // 每排错开半个座位，固定身高差和挥手时机，避免四帧里整排一起跳动。
      const seats = [], seatRandom = rng(round == null ? 41 : seed);
      for (let row = 0; row < 6; row++) for (let x = 2 + row % 2 * 5; x < TW; x += 10) {
        if (round != null || seatRandom() < 0.9) seats.push([x + Math.floor(seatRandom() * 3), row, Math.floor(seatRandom() * 5),
          Math.floor(seatRandom() * 4), Math.floor(seatRandom() * 8), Math.floor(seatRandom() * 3), seatRandom()]);
      }
      if (round != null) {
        const min = [12, 29, 54][round], range = [10, 14, 21][round];
        let count = min + Math.floor(seatRandom() * range);
        if (count === previousCount) count = min + (count - min + 1) % range;
        for (let i = 0; i < count; i++) {
          const j = i + Math.floor(seatRandom() * (seats.length - i));
          [seats[i], seats[j]] = [seats[j], seats[i]];
        }
        seats.length = count;
      }
      return seats;
    }
    function buildStands(round) {
      const y0 = 330, h0 = F0 - y0, Y = (wy) => wy - y0, frames = [];
      const seats = standSeats(round, audienceSeed, S.sparse?.count);
      const flagX = []; for (let x = 60; x < TW; x += 156) flagX.push(x);
      // 同一组四帧只有观众与彩旗会动。保留一份座席底图，每帧在独立像素副本上绘制。
      const base = Pix(TW, h0, true);
      const standTop = Y(406), standBot = Y(494);
      // 顶棚 + 立柱 + 花边
      base.rect(0, Y(384), TW, 6, C.wood[2]); base.rect(0, Y(384), TW, 1, C.wood[3]);
      for (let x = 0; x < TW; x++) { const sc = Y(390) + (x % 12 < 6 ? (x % 6 < 3 ? 2 : 3) : (x % 6 < 3 ? 3 : 2)); base.rect(x, Y(390), 1, sc - Y(390) + 1, Math.floor(x / 12) % 2 ? C.red[1] : C.cream[1]); }
      // 台阶背板仅有两种木色，逐行铺底，再按四列周期补亮斑。
      const dark = u32(C.wood[0]), light = u32(C.wood[1]);
      for (let y = Y(394); y < standBot; y++) {
        const step = y >= standTop && (y - standTop) % 12 >= 9;
        base.pixels.fill(step ? light : dark, y * TW, (y + 1) * TW);
        if (!step && y >= standTop) for (let x = 0; x < 4; x++) if (bayer(x, y) < 0.25) {
          for (let i = x; i < TW; i += 4) base.pixels[y * TW + i] = light;
        }
      }
      for (let x = 20; x < TW; x += 104) { base.rect(x, Y(384), 4, standBot - Y(384), C.wood[2]); base.rect(x, Y(384), 1, standBot - Y(384), C.wood[3]); }
      // 台阶
      for (let row = 0; row < 6; row++) { const y = standTop + row * 12; base.rect(0, y + 10, TW, 2, C.wood[1]); base.rect(0, y + 10, TW, 1, C.wood[2]); }
      // 增加 44 世界像素的场后沙地，把看台与实战车道拉开；物理地面与边界保持原坐标。
      for (let y = standBot; y < h0; y++) for (let x = 0; x < TW; x++) {
        const k = (y - standBot) / (h0 - standBot);
        base.put(x, y, bayer(x, y) < k * 0.3 ? C.gnd[3] : C.gnd[2]);
        if (y > standBot + 7 && y % 7 === 3 && hash(x >> 2, y) < 0.2) base.put(x, y, C.gnd[1]);
      }
      for (let f = 0; f < 4; f++) {
        const p = Pix(TW, h0, true);
        p.pixels.set(base.pixels);
        // 煤球的头身是一颗扁圆球，只有短手短脚。帽子、呆毛和围巾只占少数，双眼在远景仍清楚。
        for (const [x, row, tone, ph, hat, height, energy] of seats) {
          const y = standTop + row * 12 + 9, act = (ph + f) % 4, bob = energy > 0.45 && act === 1 ? 1 : 0, cheer = energy > 0.86 && act < 2;
          const cx = x + 4, cy = y - 3 - height - bob;
          // 空座多时给单独的煤球留一道轮廓光，避免远看只剩两颗眼睛。
          const col = (round == null ? ['#18191e', '#20212a', '#282a32'] : ['#282a32', '#343441', '#393b44'])[tone % 3];
          p.disc(cx, cy, 4.1, C.crowd[0], 3.6); p.disc(cx, cy - 0.5, 3.5, col, 3.1);
          p.put(cx - 2, cy - 2, '#424650');
          if (round != null) p.rect(cx - 2, cy - 3, 3, 1, '#86725e');
          const eye = row < 2 || tone === 0 ? '#787b7d' : '#a8a79a', open = energy < 0.12 && act === 0 ? 1 : 2;
          p.rect(cx - 2, cy - 1, 1, open, eye); p.rect(cx + 1, cy - 1, 1, open, eye);
          p.put(cx - 2, cy + 3, C.crowd[0]); p.put(cx + 1, cy + 3, C.crowd[0]);
          if (hat === 1) { p.rect(cx - 3, cy - 4, 6, 1, C.crowd[0]); p.rect(cx - 2, cy - 6, 4, 2, C.navy[1]); }
          else if (hat === 2) { p.put(cx, cy - 4, C.crowd[0]); p.put(cx + 1, cy - 5, C.crowd[0]); }
          else if (hat === 3) p.rect(cx - 2, cy + 2, 4, 1, C.red[1]);
          if (cheer) { const up = act === 0; p.rect(cx + 4, cy - (up ? 5 : 3), 1, up ? 5 : 3, col); p.rect(cx + 3, cy - (up ? 6 : 4), 2, 2, col); if (hat === 4) { p.rect(cx + 5, cy - 8, 1, 7, C.wood[3]); p.rect(cx + 6, cy - 8, 3, 2, f % 2 ? C.red[2] : C.navy[2]); } }
        }
        // 前面的广告围板（抽象图案，不写字）
        p.rect(0, standBot - 12, TW, 12, C.wood[1]);
        for (let x = 0; x < TW; x += 64) { const k = (x / 64) % 4, col = [C.red, C.navy, C.cream, C.green][k]; p.rect(x + 2, standBot - 11, 60, 10, col[1] || col[0]); p.rect(x + 2, standBot - 11, 60, 1, (col[2] || col[1])); if (k === 0) p.disc(x + 32, standBot - 6, 4, C.cream[2]); else if (k === 1) for (let i = 0; i < 5; i++) p.rect(x + 10 + i * 10, standBot - 8, 6, 4, C.cream[1]); else if (k === 2) p.rect(x + 12, standBot - 7, 40, 2, C.red[1]); else p.disc(x + 32, standBot - 6, 3, C.cream[1]); }
        // 顶棚上的旗杆 + 飘动的三角旗（4 帧飘动）
        for (const fx of flagX) {
          p.rect(fx, Y(350), 2, Y(384) - Y(350), C.wood[3]);
          for (let k = 0; k < 16; k++) { const wave = Math.round(Math.sin(k * 0.55 - f * Math.PI / 2) * (k / 16) * 3), hh = Math.round(10 * (1 - k / 18)); p.rect(fx + 2 + k, Y(351) + wave + (10 - hh) / 2, 1, hh, (fx / 156) % 2 ? C.red[2] : C.navy[2]); }
        }
        // 彩旗串：旗杆之间下垂的三角小旗
        for (let i = 0; i < flagX.length; i++) {
          const a = flagX[i], b = i + 1 < flagX.length ? flagX[i + 1] : flagX[0] + TW;
          for (let x = a; x < b; x++) { const k = (x - a) / (b - a), y = Y(356) + Math.round(Math.sin(k * Math.PI) * 18); p.put(x, y, C.wood[0]); if ((x - a) % 10 === 5) { const sw = (f + Math.floor(x / 10)) % 2; const col = [C.red[2], C.cream[2], C.navy[2]][Math.floor(x / 10) % 3]; for (let k2 = 0; k2 < 5; k2++) p.rect(x - 2 + Math.floor(k2 / 2) + sw * 0, y + 1 + k2, 5 - k2, 1, col); } }
        }
        // 两圈宽，圆筒采样跨接缝用
        const [c2, x2] = mk(TW * 2, h0), frame = p.done();
        x2.drawImage(frame, 0, 0); x2.drawImage(frame, TW, 0);
        frames.push(c2);
      }
      return { frames, count: seats.length, seed: audienceSeed, round };
    }
    S.standsY = 330;
    S.fullStands = () => buildStands().frames;
    S.drawStands = (g, vw, oy, camx, t, opts) => {
      const sparse = opts?.qualifier != null;
      const round = Math.min(2, Number(/^qualifier:(\d+)$/.exec(opts?.stageKey)?.[1] || 0));
      if (sparse && (S.sparse?.seed !== audienceSeed || S.sparse.round !== round)) S.sparse = buildStands(round);
      const frames = sparse ? S.sparse.frames : (S.stands ||= S.fullStands());
      depthLayer(g, S, vw, oy, camx, 0.22, (lw, ly, lx, bottom) => {
        drum(g, frames[Math.floor(t * 3.5) % 4], S.standsY, lx, lw, ly, bottom);
      });
    };
    S.floor = floorTex(C.gnd, (p, x, y) => {
      const d = y + F0;
      if (d < GROUND) {
        const k = (d - F0) / (GROUND - F0), lane = (d - F0) % 24;
        if (lane === 0 && (x % 48) < 30) return '#5e5a4e';   // 白灰车道线
        if ((d - F0) % 6 === 3 && hash(x >> 2, d) < 0.6) return C.gnd[1];   // 耙过的沙道
        return bayer(x, y) < 0.3 + k * 0.4 ? C.gnd[3] : C.gnd[2];
      }
      return null;
    }, [['#1a1612', 0.04]], (p, r, Y) => {
      // 起跑区的白灰方格、撒落的彩票和稻草屑
      for (let x = 0; x < TW; x += 416) for (let yy = 0; yy < 5; yy++) for (let k = 0; k < 4; k++) if ((yy + k) % 2) p.rect(x + k * 4, Y(566) + yy * 4, 4, 4, '#4e483c');
      for (let i = 0; i < 70; i++) { const x = r() * TW, y = Y(556 + r() * 88); p.rect(x, y, 3, 2, r() < 0.5 ? '#625c50' : '#56302e'); }
      for (let i = 0; i < 120; i++) { const x = r() * TW, y = Y(556 + r() * 88); p.rect(x, y, 3, 1, '#554a3a'); }
    });
    S.near = nearTex(1400, 36, (p) => {
      // 围绳立柱（绳子另画成下垂弧线）
      for (let x = 60; x < 1400; x += 280) { p.rect(x, 15, 4, 21, C.near); p.disc(x + 2, 14, 3, C.near); }
    }, C.rim);
    // 围绳一跨和前排圆煤球都预先画好，取消长躯干和宽肩轮廓，减少遮住履带的面积。
    S.rope = (() => { const q = Pix(284, 14); for (let k = 0; k <= 280; k++) q.rect(2 + k, Math.round(Math.sin(k / 280 * Math.PI) * 10), 1, 2, '#2a1e18'); return q.done(); })();
    S.headImg = [0, 1, 2, 3, 4].map(hat => {
      const q = Pix(32, 36), x = 16, cy = 23;
      q.disc(x, cy, 10.5, C.near, 9.5); q.disc(x - 1, cy - 1, 8.5, '#171a22', 8);
      q.disc(x - 10, cy + 3, 2.7, C.near); q.disc(x + 10, cy + 3, 2.7, C.near);
      q.rect(x - 6, cy + 8, 4, 3, C.near); q.rect(x + 2, cy + 8, 4, 3, C.near);
      // 镜头位于观众身后，背光面只留头顶轮廓和帽带，不画朝向镜头的眼睛。
      if (hat === 1) { q.rect(x - 5, cy - 14, 10, 6, C.near); q.rect(x - 8, cy - 9, 16, 2, C.near); }
      else if (hat === 2) { q.line(x + 1, cy - 9, x - 1, cy - 13, C.near, 2); q.line(x - 1, cy - 13, x + 4, cy - 12, C.near); }
      else if (hat === 3) { q.rect(x - 6, cy + 5, 12, 2, C.navy[1]); q.rect(x + 4, cy + 7, 3, 4, C.navy[1]); }
      for (let xx = 0; xx < 32; xx++) for (let y = 0; y < 36; y++) if (q.has(xx, y)) { if (xx < x && hash(xx, y) < 0.9) q.put(xx, y, C.rim[0]); break; }   // 头顶左半边一道天光
      return q.done();
    });
    // 每簇有近有远、偶有遮叠，沿围绳留出不同宽度的空隙。局部种子不影响战斗。
    S.heads = [];
    const crowd = rng(91);
    for (let x = 24; x < S.near.width - 30;) {
      const count = 3 + Math.floor(crowd() * 9);
      for (let j = 0; j < count && x < S.near.width - 16; j++) {
        S.heads.push([x, 17 + crowd() * 13, Math.floor(crowd() * 5), crowd() * TAU]);
        x += 11 + crowd() * 12;
      }
      x += 9 + crowd() ** 2 * 84;
    }
    S.heads.sort((a, b) => b[1] - a[1]);
    // ---- 每帧 ----
    S.back = (g, vw, vh, oy, camx, t, opts) => {
      const { skyW, skyY } = beginSky(g, S, vw, vh, oy);
      const sx = Math.round(skyW * 0.36 - (S.panoYaw || 0) * skyW), sy = Math.round(189 - skyY);
      if (sx > -160 && sx < skyW + 160) {
        g.globalAlpha = 0.1; blob(g, sx, sy, 78, '#ffc887'); blob(g, sx, sy, 49, '#ffd596'); g.globalAlpha = 1; blob(g, sx, sy, 22, '#ffe0a3');
      }
      clouds(g, S, skyW, skyY, camx, t);
      g.restore();
      // 远岸、河面与近岸从远到近投影。气球只随微风漂移，始终在赛棚后方。
      depthLayer(g, S, vw, oy, camx, 0.012, (lw, ly, lx) => {
        strip(g, S.horizon, 0, lx, lw, ly);
      });
      depthLayer(g, S, vw, oy, camx, 0.018, (lw, ly, lx) => {
        spots(360 + t * 0.35, lx, TW * 2, lw, 150, x => g.drawImage(S.airship, x, 97 - ly + Math.sin(t * 0.08)));
      });
      depthLayer(g, S, vw, oy, camx, 0.025, (lw, ly, lx, bottom) => {
        strip(g, S.far, S.farY, lx, lw, ly, bottom);
      });
      depthLayer(g, S, vw, oy, camx, 0.034, (lw, ly, lx, bottom) => {
        strip(g, S.bank, 342, lx, lw, ly, bottom);
        for (const [u, y] of S.stacks) spots(u, lx, S.bank.width, lw, 72, x =>
          smoke(g, x, 342 + y - ly, t * 0.54, u, ['#887b7a', '#564e56'], 1.1, 44, 52));
      });
      depthLayer(g, S, vw, oy, camx, 0.039, (lw, ly, lx) => {
        for (let i = 0; i < 2; i++) spots(540 + i * 348 + t * (0.08 + i * 0.04), lx, TW * 2, lw, 40, x => {
          g.drawImage(S.balloon, x, 183 - i * 29 - ly + Math.sin(t * 0.045 + i * 2));
        });
      });
      depthLayer(g, S, vw, oy, camx, 0.044, (lw, ly, lx, bottom) => {
        // 游乐场在近岸与看台之间。把赛道后沿换到本层坐标，只跟随两者高差的四成，
        // 避免落入 0.07 起的整幅地面跟随，同时让仰拍时的街区和铁路能从棚顶后露出来。
        const trackY = (F0 - oy) * lw / vw;
        ly += (F0 - ly - trackY) * 0.4;
        strip(g, S.mid2, S.mid2Y, lx, lw, ly, bottom);
        // 在底座轴心处对齐局部像素，十个吊厢只绕轴公转。镜头的亚像素位移与底图共用。
        spots(S.ferris[0], lx, S.panoActive ? TW * 4 : TW, lw, 50, x => {
          const a = t * 0.25, RR = 44;
          g.save(); g.translate(x, S.ferris[1] - ly);
          g.fillStyle = C.wood[2];
          for (let k = 0; k < 140; k++) { const b = k / 140 * TAU; g.fillRect(Math.round(Math.cos(b) * RR), Math.round(Math.sin(b) * RR), 1, 1); }
          for (let k = 0; k < 10; k++) {
            const b = a + k * TAU / 10;
            for (let d = 2; d < RR; d += 2) g.fillRect(Math.round(Math.cos(b) * d), Math.round(Math.sin(b) * d), 1, 1);
            const cx = Math.round(Math.cos(b) * RR), cy = Math.round(Math.sin(b) * RR);
            R(g, cx - 3, cy + 1, 7, 5, k % 2 ? C.red[2] : C.cream[2]); R(g, cx - 3, cy + 1, 7, 1, C.wood[1]);
          }
          R(g, -2, -2, 5, 5, C.wood[3]);
          g.restore();
        });
        // 旗根始终接在帐篷顶的旗杆上，只有离杆的旗面随风起伏。
        for (const [u, y] of S.pennants) spots(u, lx, TW, lw, 12, x => {
          g.save(); g.translate(x, y - ly);
          for (let k = 0; k < 7; k++) R(g, k, Math.round(Math.sin(t * 6 - k * 0.7) * (k / 7) * 1.5), 1, Math.max(1, 4 - Math.floor(k / 2)), C.red[2]);
          g.restore();
        });
      });
      S.drawStands(g, vw, oy, camx, t, opts);
      // 圆筒两边压暗，显出场地是一圈
      // 只压两边各 20%（中间 60% 不画，省掉一整屏的半透明混合）
      const bot = F0 - oy, ew = Math.ceil(vw * 0.2);
      if (!S.edge || S.edge.w !== ew) { const gr = g.createLinearGradient(0, 0, ew, 0); gr.addColorStop(0, 'rgba(7,8,12,0.55)'); gr.addColorStop(1, 'rgba(7,8,12,0)'); S.edge = { w: ew, gr }; }
      g.fillStyle = S.edge.gr; g.fillRect(0, 0, ew, bot);
      g.save(); g.translate(vw, 0); g.scale(-1, 1); g.fillRect(0, 0, ew, bot); g.restore();
    };
    S.front = (g, vw, vh, oy, camx, t) => {
      // 已移除前排围绳与剪影遮挡，仅保留飘落彩纸氛围。
      const cols = [C.red[2], C.cream[2], C.navy[2], '#6e6a3a'];
      for (let i = 0; i < 12; i++) {
        const f = (t * 0.07 + i * 0.083) % 1, x = ((i * 157 + Math.sin(t * 0.9 + i) * 30 - camx * 1.2) % (vw + 40) + vw + 40) % (vw + 40) - 20, y = f * vh * 0.9;
        R(g, x, y, Math.abs(Math.sin(t * 5 + i)) > 0.5 ? 3 : 1, 2, cols[i % 4]);
      }
    };
    return S;
  }

  // ---------- 场地两头的路障（有边界的场次才画）----------
  // 车开不过去的地方摆一堆东西：后巷是木桶、板条箱、翻倒的手推车和沙袋，上面站着两个看热闹的；铁匠铺是废锅炉和车轮；伦敦郊区是关上的收费栅门 + 树篱 + 草捆，栅门上坐着孩子；
  // 预选赛是草垛 + 红白栏杆；野地是倒下的树干和石头。画在世界坐标里（像素画），左边的贴在 bounds.left 外侧，右边的镜像
  const barrierCache = {};
  function barricade(style) {
    if (barrierCache[style]) return barrierCache[style];
    const W0 = 210, H0 = 150, p = Pix(W0, H0), G = H0;
    const wood = ['#2a1d14', '#3c2a1c', '#4e3826', '#62482e'], iron = ['#1a1a1e', '#2c2e34', '#44464e'];
    const barrel = (x, w, h, y = G) => {
      for (let k = 0; k < w; k++) { const bulge = Math.round(Math.sin(k / (w - 1) * Math.PI) * 2); p.rect(x + k, y - h - bulge, 1, h + bulge * 2, k % 6 === 0 ? wood[0] : k < w * 0.3 ? wood[3] : k < w * 0.7 ? wood[2] : wood[1]); }
      for (const hy of [y - h + 5, y - 7]) p.rect(x - 1, hy, w + 2, 3, iron[1]);
    };
    const crate = (x, y, w, h) => { p.rect(x, y, w, h, wood[2]); for (let k = 0; k < h; k += 7) p.rect(x, y + k, w, 1, wood[0]); p.line(x + 2, y + h - 2, x + w - 3, y + 2, wood[1], 2); p.rect(x, y, w, 2, wood[3]); p.rect(x, y, 2, h, wood[1]); p.rect(x + w - 2, y, 2, h, wood[1]); };
    const wheel = (cx, cy, rr, col) => { p.disc(cx, cy, rr, (x, y, a, b) => { const q = Math.hypot(a, b), an = Math.atan2(b, a); return q > 0.8 || q < 0.2 || Math.abs(((an / (TAU / 10)) % 1 + 1) % 1 - 0.5) < 0.12 ? col : null; }); };
    const sack = (x, w, h, y = G) => p.disc(x + w / 2, y - h / 2, w / 2, (xx, yy, a, b) => (a < -0.3 && b < -0.2 ? '#7a6a4e' : b > 0.4 ? '#4a3e2c' : '#62563e'), h / 2);
    if (style === 'alley') {
      sack(150, 34, 20); sack(176, 34, 20); sack(162, 32, 18, G - 16);
      barrel(118, 26, 40); barrel(90, 26, 40); crate(96, G - 72, 44, 32); barrel(150, 24, 34, G - 32);
      p.line(20, G - 4, 92, G - 60, wood[2], 4); p.line(24, G - 2, 96, G - 56, wood[1], 2);   // 翻倒的手推车：车斗斜靠着
      p.rect(30, G - 44, 56, 30, wood[1]); for (let k = 0; k < 56; k += 8) p.rect(30 + k, G - 44, 1, 30, wood[0]);
      wheel(40, G - 54, 22, wood[0]);
      crate(176, G - 64, 30, 30);
    } else if (style === 'forge') {
      p.rect(60, G - 54, 120, 50, iron[1]); p.rect(60, G - 54, 120, 5, iron[2]); p.rect(60, G - 9, 120, 5, iron[0]);   // 废锅炉壳横躺着
      for (let k = 66; k < 178; k += 9) { p.put(k, G - 50, '#6a5a52'); p.put(k, G - 12, iron[2]); }
      p.disc(60, G - 29, 6, iron[2], 25); wheel(36, G - 30, 28, iron[2]); crate(150, G - 96, 40, 42); barrel(186, 22, 38);
    } else if (style === 'rural') {
      // 乡野场边只用未上漆的粗木栏，横梁一直连到画外，不摆收费门、石柱或马灯。
      for (const y of [G - 54, G - 25]) {
        p.rect(0, y, W0, 6, wood[2]); p.rect(0, y, W0, 1, wood[3]);
        for (let k = 0; k < W0; k += 17) p.rect(k, y + 3, 9, 1, wood[1]);
      }
      for (const px of [13, 109, 202]) {
        const top = G - 69 + Math.round(hash(px, 3) * 9);
        p.rect(px, top, 8, G - top, wood[1]); p.rect(px, top, 2, G - top, wood[3]);
        p.line(px + 1, top - 1, px + 6, top + 1, wood[2], 2);
        for (const y of [G - 52, G - 23]) p.put(px + 4, y, iron[0]);
      }
      p.line(22, G - 26, 109, G - 53, wood[1], 4);
      p.line(118, G - 52, 201, G - 27, wood[1], 4);
    } else if (style === 'suburb') {   // 伦敦郊区：一道修剪过的山楂树篱，前面是关上的收费栅门（五道横杠、白漆压暗），门轴在石门墩上（墩顶一盏马灯、墩上钉着收费牌），门外两个草捆、一只奶桶
      const hedge = ['#1c2719', '#253322', '#30402a', '#3e5034'], paint = ['#6a695e', '#828074', '#979487'], stone = ['#3c3c36', '#4e4d45', '#605e54', '#706d61'];
      p.rect(0, G - 80, 186, 80, hedge[1]);
      for (let x = 0; x < 180; x += 9) p.disc(x + 5, G - 80 - Math.floor(hash(x, 2) * 6), 11, (xx, yy, a, b) => (b < -0.35 && a < 0.3 ? hedge[3] : a > 0.5 ? hedge[1] : hedge[2]), 8);
      for (let i = 0; i < 26; i++) { const hx = hash(i, 3) * 190, hy = G - 70 + hash(i, 4) * 60; p.disc(hx, hy, 7, (xx, yy, a, b) => (b < -0.3 && a < 0.2 ? hedge[2] : b > 0.4 ? hedge[0] : null), 5); }   // 篱面上一团团的枝叶（上沿亮、下沿暗）
      p.rect(0, G - 3, 186, 3, hedge[0]);
      const gx0 = 32, gx1 = 166, gt = G - 58;
      p.rect(24, G - 66, 8, 66, wood[1]); p.rect(24, G - 66, 2, 66, wood[2]); p.rect(23, G - 68, 10, 3, wood[2]);   // 门闩那头的木柱
      for (let k = 0; k < 5; k++) { const y = gt + k * 13, th = k ? 3 : 4; p.rect(gx0, y, gx1 - gx0, th, paint[1]); p.rect(gx0, y, gx1 - gx0, 1, paint[2]); p.rect(gx0, y + th, gx1 - gx0, 1, paint[0]); }
      p.rect(gx0, gt, 6, 58, paint[1]); p.rect(gx0, gt, 2, 58, paint[2]); p.rect(gx1 - 6, gt, 6, 58, paint[1]); p.rect(gx1 - 6, gt, 2, 58, paint[2]);
      p.line(gx1 - 8, G - 6, gx0 + 7, gt + 6, paint[1], 3); p.line(gx1 - 9, G - 7, gx0 + 6, gt + 5, paint[2]);   // 斜撑：门轴下角撑到门闩上角
      for (const y of [gt + 6, G - 12]) { p.rect(gx1 - 18, y, 18, 2, iron[0]); p.put(gx1 - 17, y, iron[2]); }   // 门轴铁铰链
      p.rect(gx0 - 1, gt + 16, 6, 4, iron[1]);   // 门闩
      p.rect(166, G - 84, 22, 84, stone[1]); p.rect(166, G - 84, 2, 84, stone[2]); p.rect(186, G - 84, 2, 84, stone[0]);
      for (let y = G - 76; y < G; y += 9) p.rect(166, y, 22, 1, stone[0]);
      p.rect(163, G - 88, 28, 4, stone[2]); p.rect(163, G - 88, 28, 1, stone[3]);
      p.rect(171, G - 102, 12, 13, iron[1]); p.rect(173, G - 100, 8, 9, '#5a5848'); p.rect(173, G - 100, 3, 9, '#6a6650'); p.rect(170, G - 104, 14, 2, iron[2]); p.rect(176, G - 107, 2, 3, iron[1]);   // 马灯（白天没点）
      p.rect(169, G - 64, 16, 12, '#1e2220'); for (let k = 0; k < 3; k++) p.rect(171, G - 61 + k * 3, 6 + (k * 5) % 7, 1, '#8a887c');   // 收费牌（只是笔画，不写字）
      for (const [bx, by, bw] of [[0, G, 30], [4, G - 22, 24]]) { p.rect(bx, by - 22, bw, 22, '#7a6a40'); for (let k = 0; k < bw; k += 3) p.rect(bx + k, by - 22, 1, 22, k % 6 ? '#86764a' : '#62542e'); p.rect(bx, by - 22, bw, 1, '#96864f'); p.rect(bx, by - 15, bw, 1, '#3a2e1a'); p.rect(bx, by - 7, bw, 1, '#3a2e1a'); }
      p.rect(190, G - 24, 14, 24, '#5e605c'); p.rect(190, G - 24, 3, 24, '#72746e'); p.rect(192, G - 28, 10, 4, '#5e605c'); p.rect(194, G - 31, 6, 3, '#4a4c48'); p.rect(190, G - 14, 14, 2, '#4a4c48');
    } else if (style === 'waste') {   // 废土：一堆碎砖、斜插的弯工字梁、一只锈油桶、一段倒下的铁栏杆
      const brick = ['#3a2520', '#4a3027', '#5c3d30', '#6c4a3a'], rust = ['#35211a', '#4c2f20', '#653f28', '#7d5232'];
      p.line(84, G - 24, 150, G - 128, rust[1], 9); p.line(150, G - 128, 172, G - 140, rust[1], 9); p.line(82, G - 26, 148, G - 130, rust[2], 2);
      for (let k = 0; k < 8; k++) p.disc(92 + k * 8, G - 40 - k * 12.4, 1.5, rust[0]);
      for (let i = 0; i < 170; i++) {
        const hh = Math.round(40 * Math.pow(Math.sin(Math.PI * i / 170), 0.8) + hash(i >> 2, 3) * 6);
        for (let y = G - hh; y < G; y++) { const row = (G - y) >> 2, joint = (G - y) % 4 === 0 || (i + (row & 1) * 4) % 8 === 0; p.put(20 + i, y, y === G - hh ? brick[3] : joint ? brick[0] : hash(i >> 3, row) < 0.3 ? brick[2] : brick[1]); }
      }
      for (let k = 0; k < 24; k++) { const s = Math.round(Math.sin(k / 23 * Math.PI) * 2); p.rect(160 + k, G - 46 - s, 1, 40 + s * 2, k < 7 ? rust[3] : k < 16 ? rust[2] : rust[1]); }
      for (const hy of [G - 40, G - 26, G - 12]) p.rect(159, hy, 26, 2, rust[0]);
      for (let k = 0; k < 6; k++) { p.line(4 + k * 9, G - 2, 4 + k * 9 + 26, G - 6, '#2b2626', 2); p.put(4 + k * 9 + 27, G - 7, '#3d3633'); }
    } else if (style === 'wild') {
      p.disc(110, G - 22, 100, (x, y, a, b) => (b < -0.4 ? '#4a3a28' : '#33281c'), 20); for (let k = 20; k < 200; k += 16) p.rect(k, G - 34 + (k % 3), 4, 2, '#5a4632');   // 倒下的树干
      p.disc(190, G - 26, 22, (x, y, a) => (a < -0.3 ? '#5a5a52' : '#45453e'), 26); p.disc(40, G - 16, 18, '#45453e', 16);
    } else {   // 预选赛 / 其他竞技场：草垛 + 红白栏杆
      for (const [bx, by] of [[60, G], [120, G], [90, G - 36]]) { p.rect(bx, by - 36, 58, 36, '#8a7444'); for (let k = 0; k < 58; k += 3) p.rect(bx + k, by - 36, 1, 36, k % 6 ? '#9a8450' : '#6a5634'); p.rect(bx, by - 26, 58, 2, '#4a3a24'); p.rect(bx, by - 12, 58, 2, '#4a3a24'); }
      for (const px of [24, 196]) p.rect(px, G - 110, 6, 110, '#d8d0c0');
      for (let k = 0; k < 172; k++) p.rect(30 + k, G - 100, 1, 8, Math.floor(k / 14) % 2 ? '#c8c0b0' : '#8a2a22');
    }
    p.outline('#0c0a0a');
    const c = p.done(), m = can(W0, H0), mx = m.getContext('2d'); mx.translate(W0, 0); mx.scale(-1, 1); mx.drawImage(c, 0, 0);
    return (barrierCache[style] = { left: c, right: m, w: W0, h: H0 });
  }
  // g 已经平移到镜头（世界坐标）；groundAt(x) = 地面高度；t = 秒
  function barriers(id, g, bounds, groundAt, t) {
    if (!bounds) return;
    const b = barricade(id), gl = Math.round(groundAt(Math.max(0, bounds.left))), gr = Math.round(groundAt(bounds.right));   // 右端越界时回平地
    // 乡野木栏向两侧继续铺出最远镜头的可见范围，边缘不再突然截断。
    const sections = id === 'rural' ? 12 : 1;
    for (let i = 0; i < sections; i++) {
      g.drawImage(b.left, Math.round(bounds.left - b.w + 6 - i * (b.w - 2)), gl - b.h + 2);
      g.drawImage(b.right, Math.round(bounds.right - 6 + i * (b.w - 2)), gr - b.h + 2);
    }
    if (!SA.Coal) return;
    if (id === 'suburb') {
      // 伦敦郊区：两个孩子各坐在一头的栅门顶杠上，一个挥帽子，一个时不时站起来欢呼（顶杠在路障图里 y 92，图贴在 gl − 148）
      const S = get('suburb');
      S.onGate = S.onGate || [0, 1, 2, 3].map(i => SA.Coal.draw(SA.Coal.crew(`gate${i >> 1}`), { size: 'sprite', pose: i % 2 ? 'cheer' : (i < 2 ? 'wave' : 'idle'), expr: i % 2 ? 'happy' : 'normal', look: i < 2 ? 1 : -1 }));
      const beat = Math.floor(t * 1.2) % 2, hop = Math.sin(t * 0.8) > 0.6 ? Math.round(Math.abs(Math.sin(t * 6)) * 2) : 0;
      g.drawImage(S.onGate[beat], Math.round(bounds.left - 125), gl - 56 - 31);
      g.drawImage(S.onGate[hop ? 3 : 2], Math.round(bounds.right + 85), gr - 56 - 31 - hop);
      return;
    }
    if (id !== 'alley') return;
    // 两端最靠近跑道的板条箱都在路障图 x=176..205，右端镜像。只选一侧，避开挥手的观众。
    if (SA.Animals) {
      const left = animal('alley:side', [true, false]);
      animalPaint(g, animal('alley:crate', CLIMBERS, 0.8), left ? bounds.left - 13 : bounds.right + 13,
        (left ? gl : gr) - 62, 8, t, left ? 1 : -1);
    }
    // 后巷：路障上站着两个看热闹的，一个挥手一个跳
    const S = get('alley');
    S.onBar = S.onBar || [0, 1, 2, 3].map(i => SA.Coal.draw(SA.Coal.crew(`barricade${i >> 1}`), { size: 'sprite', pose: i % 2 ? 'cheer' : 'wave', expr: i % 2 ? 'happy' : 'normal', look: i < 2 ? 1 : -1 }));
    const hop = Math.round(Math.abs(Math.sin(t * 3)) * 3), beat = Math.floor(t * 1.5) % 2;
    g.drawImage(S.onBar[beat], Math.round(bounds.left - 92), gl - 72 - 33);
    g.drawImage(S.onBar[2 + ((beat + 1) % 2)], Math.round(bounds.right + 50), gr - 64 - 33 - hop);
  }

  // ---------- 共用：地面纹理、近景纹理 ----------
  // 地面：TW × (H - F0)，paint 返回地面以上（后方场地）的颜色；地面以下是泥土截面（地层线 + 埋着的石子），specks = 散点
  function floorTex(G, paint, specks, deco) {
    const p = Pix(TW, H - F0, true);
    for (let y = 0; y < H - F0; y++) for (let x = 0; x < TW; x++) {
      const d = y + F0;
      let col = paint(p, x, y);
      if (col == null) {
        const k = d - GROUND;
        col = k < 2 ? G[3] : k < 4 ? G[2] : ((k - 8) % 14 === 0 && hash(x >> 2, k) < 0.7) ? G[0] : bayer(x, y) < 0.25 ? G[0] : G[1];
      }
      p.put(x, y, col);
    }
    for (const [c, dens] of specks) for (let i = 0; i < TW * (H - F0) * dens / 24; i++) { const x = Math.floor(hash(i, 91) * TW), y = Math.floor(hash(i, 97) * (H - F0)); p.rect(x, y, 2, 1, c); }
    if (deco) deco(p, rng(TW + specks.length), (wy) => wy - F0);
    for (let x = 0; x < TW; x++) p.put(x, GROUND - F0, G[4]);   // 地面线上 1px 受光
    return p.done();
  }
  // 近景：w × h 的剪影条（贴在画面最下沿），顶边 1px 描上场景的轮廓光
  function nearTex(w, h, paint, rim) {
    const p = Pix(w, h, true), r = rng(w);
    paint(p, r);
    const [rimA, rimB] = [].concat(rim).map(u32), mark = [];
    // 每列最上面一个像素描轮廓光（被炉火 / 天光照亮），下面一个像素半亮（抖动）
    for (let x = 0; x < w; x++) for (let y = 1; y < h; y++) if (p.has(x, y) && !p.has(x, y - 1)) { mark.push([x, y]); break; }
    for (const [x, y] of mark) { if (hash(x, y) < 0.85) p.put(x, y, rimA); if (rimB && (x + y) % 2 && p.has(x, y + 1)) p.put(x, y + 1, rimB); }
    return p.done();
  }
  function nearLayer(g, tex, vw, vh, camx) {
    const per = tex.width, u = ((Math.round(camx * 1.4) % per) + per) % per, y = vh - tex.height;
    for (let x = -u; x < vw; x += per) g.drawImage(tex, x, y);
  }
  // 起伏路线用的近景：按 4px 一竖条贴，每条的底边 = 画面底边 + 这一列地面比参考点（默认画面正中）高出 / 低下去的量，
  // 平地时和 nearLayer 一模一样；上坡那一段近景跟着抬起来，不会悬在地下的岩层上
  function nearFollow(g, tex, vw, vh, camx, groundAt, refX) {
    const per = tex.width, th = tex.height, u = ((Math.round(camx * 1.4) % per) + per) % per, STEP = 4, g0 = groundAt(refX != null ? refX : camx + vw / 2);
    for (let sx = 0; sx < vw; sx += STEP) {
      const y = Math.round(vh - th + groundAt(camx + sx + STEP / 2) - g0), src = (u + sx) % per, w1 = Math.min(STEP, per - src);
      g.drawImage(tex, src, 0, w1, th, sx, y, w1, th);
      if (w1 < STEP) g.drawImage(tex, 0, 0, STEP - w1, th, sx + w1, y, STEP - w1, th);
    }
  }
  // 场景里的碳球小人（sprite 尺寸 40×40），按 [人, 姿势, 表情, 朝向] 缓存
  const coalCache = {};
  function coalSprite(name, pose, expr, look) {
    const k = `${name}|${pose}|${expr}|${look}`;
    if (coalCache[k]) return coalCache[k];
    const ch = SA.Coal && SA.Coal.byName[name];
    return (coalCache[k] = ch ? SA.Coal.draw(ch, { size: 'sprite', pose, expr, look }) : document.createElement('canvas'));
  }

  // =====================================================================
  // 氛围层（不要求像素风，重点是质感）：画在设备分辨率上，平滑、可以虚化。
  //  fxBack（车后面）：远景和中景之间的景深雾、成团的雾带、灯的光晕和光锥、地上的树影、车底的软接触影子
  //  fxFront（车前面、HUD 下面）：贴地薄雾、整体调色、泛光、超近景的虚化剪影（比车移动得快；挡到车或准星时自动变淡）、
  //           空气里的飘浮物（火星、花粉、雨丝、雾里的浮尘）、镁光灯、暗角、胶片颗粒
  // 参考：低视角横版游戏「前景遮挡 + 体积光 + 雾」的做法。设置里能关（localStorage steam_arena_scene_fx = off），关掉就是纯像素画面
  // =====================================================================
  const FXKEY = 'steam_arena_scene_fx';
  const LVKEY = 'steam_arena_scene_fx_level';
  let fxOn = (() => { try { return localStorage.getItem(FXKEY) !== 'off'; } catch (e) { return true; } })();
  let sessionQuality;

  // 每个预览拥有自己的慢帧计数和画质档位。起始档由设备决定，关闭氛围的显式偏好仍然优先。
  function createQuality() {
    const mobile = window.matchMedia && (matchMedia('(pointer: coarse)').matches || matchMedia('(max-width: 960px)').matches);
    return { level: mobile ? 1 : 2, ema: 0, last: 0, slow: 0, warm: 0 };
  }

  // 仅当正式画面首次需要氛围层时读取会话偏好。工坊预览不能把临时的负载波动带回主游戏。
  function gameQuality() {
    if (sessionQuality) return sessionQuality;
    sessionQuality = createQuality();
    try {
      const stored = sessionStorage.getItem(LVKEY);
      const level = Number(stored);
      if (stored !== null && Number.isInteger(level) && level >= 0 && level <= 2) {
        sessionQuality.level = Math.min(level, sessionQuality.level);
      }
    } catch { /* 禁用浏览器存储时按设备档位继续。 */ }
    return sessionQuality;
  }

  function setFx(on) {
    fxOn = !!on;
    gameQuality().level = 2;
    try { sessionStorage.removeItem(LVKEY); } catch { /* 当前页仍立即生效。 */ }
    try { localStorage.setItem(FXKEY, fxOn ? 'on' : 'off'); } catch { /* 偏好不跨页。 */ }
  }

  // 观察真实帧间隔。预热后持续低于 42 帧或平均低于 18 帧就降一档，长时间切后台不计。
  function watch(quality, time) {
    const dt = quality.last ? time - quality.last : 0;
    quality.last = time;
    if (!dt || dt > 1) {
      quality.slow = 0;
      return;
    }
    quality.warm += dt;
    quality.ema = quality.ema ? quality.ema * 0.90 + dt * 0.10 : dt;
    if (quality.warm < 0.45) return;
    quality.slow = quality.ema > 1 / 42 ? quality.slow + dt : Math.max(0, quality.slow - dt * 0.5);
    if (!quality.level || (quality.slow <= 0.8 && quality.ema <= 1 / 18)) return;
    quality.level--;
    quality.slow = 0;
    quality.warm = 0;
    quality.ema = 0;
    if (quality !== sessionQuality) return;
    const fxLevel = quality.level;
    try { sessionStorage.setItem(LVKEY, String(fxLevel)); } catch { /* 本轮继续使用当前档位。 */ }
    if (window.console) console.info(SA.Config.text("scenes_e1e81ed466fe", `${fxLevel}`));
  }
  const can = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
  const rgbaS = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  // 这些静态贴图只生成一次，随后反复作为图源。纹理只写入和绘制，不读取像素，
  // 保留 GPU 光栅路径，避免浏览器把它们降为面向 CPU 读回的上下文。
  const textureContext = c => c.getContext('2d');
  // 虚化：先画在 1/k 的小画布上，再分两步平滑放大 —— 便宜，也不依赖 ctx.filter（Safari 没有）
  function soften(w, h, k, paint) {
    const s = can(w / k, h / k), sx = textureContext(s); sx.scale(1 / k, 1 / k); paint(sx);
    const m = can(w / 2, h / 2), mx = textureContext(m); mx.imageSmoothingEnabled = true; mx.imageSmoothingQuality = 'high'; mx.drawImage(s, 0, 0, m.width, m.height);
    const c = can(w, h), cx = textureContext(c); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high'; cx.drawImage(m, 0, 0, w, h);
    return c;
  }
  // 轻量单步柔化：只生成 1/k 小图，绘制阶段再由 GPU 双线性拉伸，避免近景首帧创建完整尺寸中间画布。
  function fastSoften(w, h, k, paint) {
    const c = can(w / k, h / k), cx = textureContext(c);
    cx.scale(1 / k, 1 / k); paint(cx);
    return c;
  }
  // 光晕贴图：按颜色缓存的径向渐变（中心实、边缘柔和衰减）；黑色的同一张图就是软影子
  const glowCache = {};
  function glowTex(hex, size = 256) {
    const key = hex + size;
    if (glowCache[key]) return glowCache[key];
    const R0 = size / 2, c = can(size, size), x = textureContext(c), gr = x.createRadialGradient(R0, R0, 0, R0, R0, R0);
    [[0, 1], [0.12, 0.62], [0.35, 0.25], [0.65, 0.07], [1, 0]].forEach(([k, a]) => gr.addColorStop(k, rgbaS(hex, a)));
    x.fillStyle = gr; x.fillRect(0, 0, size, size);
    return (glowCache[key] = c);
  }
  // 光锥：顶上窄、往下张开，两边和底下都是软边
  const coneCache = {};
  function coneTex(hex) {
    if (coneCache[hex]) return coneCache[hex];
    return (coneCache[hex] = soften(256, 512, 8, (x) => {
      const gr = x.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, rgbaS(hex, 0.9)); gr.addColorStop(0.7, rgbaS(hex, 0.35)); gr.addColorStop(1, rgbaS(hex, 0));
      x.fillStyle = gr; x.beginPath(); x.moveTo(108, 0); x.lineTo(148, 0); x.lineTo(236, 500); x.lineTo(20, 500); x.closePath(); x.fill();
    }));
  }
  // 雾带贴图：一串软椭圆叠成的云团（横向首尾相接，可平铺）
  const fogCache = {};
  function fogTex(hex, seed) {
    const key = hex + seed;
    if (fogCache[key]) return fogCache[key];
    const r = rng(seed);
    return (fogCache[key] = soften(1024, 256, 8, (x) => {
      for (let i = 0; i < 46; i++) {
        const cx = r() * 1024, cy = 128 + (r() - 0.5) * 90, rx = 70 + r() * 150, ry = 22 + r() * 40;
        x.fillStyle = rgbaS(hex, 0.25 + r() * 0.4);
        for (const ox of [-1024, 0, 1024]) { x.beginPath(); x.ellipse(cx + ox, cy, rx, ry, 0, 0, TAU); x.fill(); }
      }
    }));
  }
  // ---------- 超近景剪影：离镜头极近，所以大、暗、虚 ----------
  // 每种画在「基准像素」里（1280 宽的画面），实际大小 × 镜头缩放；col = 剪影色（各场景压暗的主色）
  const NEAR = {
    bush: [560, 500, (x, col, r) => {
      x.strokeStyle = x.fillStyle = col; x.lineCap = 'round';
      const br = (px, py, len, a, w, d) => {
        const ex = px + Math.cos(a) * len, ey = py + Math.sin(a) * len;
        x.lineWidth = w; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo((px + ex) / 2 + (r() - 0.5) * 30, (py + ey) / 2, ex, ey); x.stroke();
        if (d <= 1) for (let i = 0; i < 4; i++) { x.beginPath(); x.ellipse(ex + (r() - 0.5) * 50, ey + (r() - 0.5) * 40, 18 + r() * 22, 12 + r() * 16, r() * 3, 0, TAU); x.fill(); }
        if (d > 0) for (let i = 0; i < 2 + (r() < 0.5 ? 1 : 0); i++) br(ex, ey, len * (0.62 + r() * 0.15), a + (r() - 0.5) * 1.3, w * 0.62, d - 1);
      };
      for (let i = 0; i < 4; i++) br(280 + (r() - 0.5) * 60, 500, 120 + r() * 50, -Math.PI / 2 + (r() - 0.5) * 0.9, 22, 4);
    }],
    grass: [380, 340, (x, col, r) => {
      x.fillStyle = col;
      for (let i = 0; i < 46; i++) {
        const bx = 20 + r() * 340, len = 120 + r() * 210, bend = (r() - 0.4) * 140, w = 5 + r() * 7;
        x.beginPath(); x.moveTo(bx - w, 340); x.quadraticCurveTo(bx + bend * 0.4, 340 - len * 0.6, bx + bend, 340 - len); x.quadraticCurveTo(bx + bend * 0.4 + w, 340 - len * 0.6, bx + w, 340); x.fill();
        if (r() < 0.12) { x.beginPath(); x.ellipse(bx + bend, 340 - len - 6, 9, 16, bend / 300, 0, TAU); x.fill(); }   // 穗子
      }
    }],
    scrap: [660, 300, (x, col) => {
      x.fillStyle = x.strokeStyle = col;
      x.beginPath(); x.ellipse(330, 330, 330, 120, 0, Math.PI, TAU); x.fill();                       // 废料堆
      x.save(); x.translate(200, 150); x.rotate(0.3); x.fillRect(-10, -150, 26, 260); x.restore();     // 斜插的管子
      x.lineWidth = 16; x.beginPath(); x.arc(470, 170, 70, 0, TAU); x.stroke();                       // 车轮
      for (let k = 0; k < 8; k++) { const a = k * TAU / 8; x.lineWidth = 7; x.beginPath(); x.moveTo(470, 170); x.lineTo(470 + Math.cos(a) * 70, 170 + Math.sin(a) * 70); x.stroke(); }
      x.beginPath(); for (let k = 0; k < 24; k++) { const a = k * TAU / 24, rr = k % 2 ? 46 : 60; x.lineTo(320 + Math.cos(a) * rr, 210 + Math.sin(a) * rr); } x.fill();   // 齿轮
    }],
    post: [760, 560, (x, col) => {
      x.fillStyle = x.strokeStyle = col;
      x.fillRect(340, 20, 54, 560); x.fillRect(330, 10, 74, 20);
      x.lineWidth = 4; for (const [y0, s] of [[150, 40], [260, 46]]) { x.beginPath(); x.moveTo(0, y0); x.quadraticCurveTo(190, y0 + s, 360, y0); x.quadraticCurveTo(560, y0 + s, 760, y0); x.stroke(); }
      for (let k = 30; k < 760; k += 60) x.fillRect(k, 158 + Math.sin(k / 120) * 10, 10, 6);   // 铁丝刺
    }],
    chain: [160, 470, (x, col) => {
      x.strokeStyle = x.fillStyle = col; x.lineWidth = 9;
      for (let y = 0; y < 380; y += 30) { x.beginPath(); x.ellipse(80, y + 15, (y / 30) % 2 ? 6 : 15, 18, 0, 0, TAU); x.stroke(); }
      x.lineWidth = 16; x.beginPath(); x.arc(80, 420, 34, -0.3, Math.PI * 1.1); x.stroke();          // 吊钩
    }],
    branch: [820, 400, (x, col, r) => {
      x.strokeStyle = x.fillStyle = col; x.lineCap = 'round';
      x.lineWidth = 34; x.beginPath(); x.moveTo(-20, 40); x.quadraticCurveTo(320, 60, 760, 150); x.stroke();
      for (let i = 0; i < 9; i++) {
        const t = 0.1 + i * 0.1, px = -20 + 780 * t, py = 40 + 110 * t * t, len = 80 + r() * 140, a = Math.PI / 2 + (r() - 0.5) * 1.4;
        x.lineWidth = 9; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len); x.stroke();
        for (let k = 0; k < 5; k++) { x.beginPath(); x.ellipse(px + Math.cos(a) * len * (0.5 + r() * 0.6) + (r() - 0.5) * 50, py + Math.sin(a) * len * (0.5 + r() * 0.6), 20 + r() * 18, 10 + r() * 10, r() * 3, 0, TAU); x.fill(); }
      }
    }],
    heads: [820, 220, (x, col, r) => {
      x.fillStyle = col;
      // 前排看客背向镜头，三小群有疏有密，不画眼睛或正脸。
      // 群内相互遮挡，身量、帽子和站位都用固定种子变化，避免等距排队。
      let index = 0;
      for (const center of [112, 372, 675]) {
        const count = 2 + Math.floor(r() * 3), spacing = 38 + r() * 12;
        for (let j = 0; j < count; j++, index++) {
          const cx = center + (j - (count - 1) / 2) * spacing + (r() - 0.5) * 14;
          const cy = 176 + r() * 25, rr = 27 + r() * 15;
          x.fillStyle = col;
          x.beginPath(); x.ellipse(cx, cy, rr, rr * (0.9 + r() * 0.12), (r() - 0.5) * 0.2, 0, TAU); x.fill();
          for (const side of [-1, 1]) { x.beginPath(); x.ellipse(cx + side * rr * 0.88, cy + 12, 7, 6, 0, 0, TAU); x.fill(); }
          if (index % 4 === 1) {
            x.fillRect(cx - rr * 0.5, cy - rr * 1.35, rr, rr * 0.55);
            x.fillRect(cx - rr * 0.8, cy - rr * 0.86, rr * 1.6, 6);
          } else if (index % 3 === 0) {
            x.beginPath(); x.ellipse(cx + 2, cy - rr * 0.8, rr * 0.7, rr * 0.27, -0.15, Math.PI, TAU); x.fill();
          }
        }
      }
    }],
    bunting: [1100, 230, (x, col, r) => {
      x.strokeStyle = x.fillStyle = col; x.lineWidth = 5;
      const y = (k) => 30 + Math.sin(k * Math.PI) * 110;
      x.beginPath(); for (let k = 0; k <= 1; k += 0.02) x.lineTo(k * 1100, y(k)); x.stroke();
      for (let k = 0.04; k < 1; k += 0.07) { const px = k * 1100, py = y(k); x.beginPath(); x.moveTo(px - 28, py); x.lineTo(px + 28, py); x.lineTo(px + (r() - 0.5) * 10, py + 70 + r() * 20); x.fill(); }
    }],
  };
  // 按屏幕上的实际大小（缩放取 0.05 一档）缓存一张，每帧只做 1:1 的贴图，不做缩放和变形（没显卡时缩放 / 斜切都很慢）
  NEAR.lamp = [200, 640, (x, col) => {   // 煤气路灯杆：底座、细杆、横担、灯箱
    x.fillStyle = col; x.fillRect(80, 120, 26, 520); x.fillRect(64, 600, 58, 40); x.fillRect(40, 150, 110, 12);
    x.beginPath(); x.moveTo(60, 40); x.lineTo(126, 40); x.lineTo(116, 120); x.lineTo(70, 120); x.fill(); x.fillRect(84, 14, 18, 28);
  }];
  NEAR.laundry = [1000, 260, (x, col, r) => {   // 头顶横拉的晾衣绳，挂着衬衫、床单、袜子
    x.strokeStyle = x.fillStyle = col; x.lineWidth = 5;
    const y = (k) => 20 + Math.sin(k * Math.PI) * 70;
    x.beginPath(); for (let k = 0; k <= 1; k += 0.02) x.lineTo(k * 1000, y(k)); x.stroke();
    for (let k = 0.06; k < 0.95; k += 0.11 + r() * 0.05) { const px = k * 1000, py = y(k), w = 50 + r() * 60, h = 70 + r() * 110; x.beginPath(); x.moveTo(px - w / 2, py); x.lineTo(px + w / 2, py); x.lineTo(px + w / 2 - 6, py + h); x.lineTo(px - w / 2 + 8, py + h * 0.92); x.fill(); }
  }];
  NEAR.willow = [900, 360, (x, col, r) => {   // 头顶垂下来的柳枝：一根粗枝横过画面上沿，挂下几十条柳丝
    x.strokeStyle = x.fillStyle = col; x.lineCap = 'round';
    x.lineWidth = 26; x.beginPath(); x.moveTo(-20, 8); x.quadraticCurveTo(420, 44, 920, 0); x.stroke();
    for (let i = 0; i < 56; i++) {
      const sx = r() * 900, sy = 22 + r() * 18, len = 110 + r() * 220, bend = (r() - 0.5) * 40;
      x.lineWidth = 3 + r() * 3; x.beginPath(); x.moveTo(sx, sy); x.quadraticCurveTo(sx + bend * 0.3, sy + len * 0.5, sx + bend, sy + len); x.stroke();
      for (let k = 0; k < 6; k++) { const f = 0.3 + k * 0.12, px = sx + bend * f * f, py = sy + len * f; x.beginPath(); x.ellipse(px + 4, py, 3, 9, 0.3, 0, TAU); x.fill(); }
    }
  }];
  NEAR.parsley = [420, 360, (x, col, r) => {   // 峨参：细高的茎，顶上一朵朵平顶的小花伞，底下几片叶子
    x.strokeStyle = x.fillStyle = col; x.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const bx = 30 + r() * 360, hh = 180 + r() * 150, lean = (r() - 0.5) * 60, tx = bx + lean, ty = 360 - hh;
      x.lineWidth = 6; x.beginPath(); x.moveTo(bx, 360); x.quadraticCurveTo(bx + lean * 0.3, 360 - hh * 0.6, tx, ty); x.stroke();
      x.lineWidth = 2.5; for (let k = 0; k < 9; k++) { const a = -Math.PI / 2 + (k - 4) * 0.28, ex = tx + Math.cos(a) * 34, ey = ty + Math.sin(a) * 18 - 8; x.beginPath(); x.moveTo(tx, ty); x.lineTo(ex, ey); x.stroke(); x.beginPath(); x.ellipse(ex, ey - 3, 8, 5, 0, 0, TAU); x.fill(); }
      for (let k = 0; k < 3; k++) { x.beginPath(); x.ellipse(bx + (r() - 0.5) * 50, 320 - r() * 60, 30, 12, r() - 0.5, 0, TAU); x.fill(); }
    }
  }];
  NEAR.girder = [560, 540, (x, col) => {   // 斜插在地上、折了一道弯的工字梁，腹板上一排铆钉孔
    x.strokeStyle = col; x.lineCap = 'butt';
    const segs = [[150, 560, 270, 190], [270, 190, 470, 40]];
    for (const [x0, y0, x1, y1] of segs) { x.lineWidth = 46; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); }
    x.lineWidth = 62; x.beginPath(); x.moveTo(455, 51); x.lineTo(470, 40); x.stroke();   // 梁头的翼缘
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#000';
    for (const [x0, y0, x1, y1] of segs) for (let k = 0.18; k < 0.95; k += 0.12) { x.beginPath(); x.arc(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, 7, 0, TAU); x.fill(); }
    x.globalCompositeOperation = 'source-over';
  }];
  // 单图缓存 + GPU 硬件实时缩放，彻底消除镜头推拉时按缩放档位无限创建大画布的显存泄漏
  function nearImg(S, i, s) {
    S.fxNear = S.fxNear || [];
    const o = S.fx.near[i], [w, h, paint] = NEAR[o.kind], m = S.fxNear[i] || (S.fxNear[i] = {});
    if (!m.src) m.src = fastSoften(w, h, o.blur || 7, (x) => paint(x, S.fx.nearCol, rng(31 + i * 17)));
    const out = m.out || (m.out = { img: m.src, w: 0, h: 0 });
    out.img = m.src; out.w = Math.round(w * s); out.h = Math.round(h * s);
    return out;
  }
  // 雾带：贴图横向平铺，按视差和时间平移；b = { y 世界中心, h 世界高, a, col, par, v, seed }
  function fogBand(g, c, b) {
    const tex = fogTex(b.col, b.seed || 3), Z = c.Z, dh = b.h * Z, dw = tex.width * (dh / tex.height) * 1.6;
    const y = (b.y - c.camy) * Z - dh / 2, off = ((c.camx * (b.par || 0.6) * Z + c.t * (b.v || 6) * Z) % dw + dw) % dw;
    g.globalAlpha = b.a;
    for (let x = -off; x < c.W; x += dw) g.drawImage(tex, x, y, dw + 1, dh);
    g.globalAlpha = 1;
  }
  // 灯：L = { x, y 视口像素, r 世界半径, col, a, flick, cone: [长, 半宽] }；mul = 强度倍数，grow = 半径倍数（泛光用）
  function drawLight(g, c, L, mul = 1, grow = 1) {
    const dx = (L.x + c.ox - c.camx) * c.Z, dy = (L.y + c.oy - c.camy) * c.Z;
    const fl = L.flick ? 0.82 + 0.18 * Math.sin(c.t * 13 + L.x) * Math.sin(c.t * 7.3 + L.y) : 1, r = L.r * c.Z * grow;
    g.globalAlpha = Math.min(1, L.a * fl * mul);
    g.drawImage(glowTex(L.col), dx - r, dy - r, r * 2, r * 2);
    if (L.cone && grow === 1) {
      const [len, wid] = L.cone, w = wid * 2 * c.Z, h = len * c.Z;
      g.globalAlpha = Math.min(1, L.a * fl * mul * 0.55);
      g.drawImage(coneTex(L.col), dx - w / 2, dy, w, h);
      g.fillStyle = rgbaS(L.col, 0.8);   // 光锥里飘的灰
      for (let i = 0; i < 10; i++) { const f = (c.t * 0.05 + hash(i, 5)) % 1, px = dx + (hash(i, 6) - 0.5) * w * (0.2 + f * 0.6) + Math.sin(c.t + i) * 4 * c.Z, py = dy + f * h * 0.9; g.globalAlpha = 0.5 * Math.sin(f * Math.PI); g.fillRect(px, py, 1.5 * c.Z, 1.5 * c.Z); }
    }
    g.globalAlpha = 1;
  }
  const vigCache = {};
  // 256x144 低分径向渐变经 GPU 硬件平滑铺满，与全屏尺寸视觉一致但显存占用直降 98%+
  function vignette(W2, H2, a) {
    const k = String(a);
    if (vigCache[k]) return vigCache[k];
    const vw = 256, vh = 144, c = can(vw, vh), x = textureContext(c);
    const gr = x.createRadialGradient(vw / 2, vh * 0.48, Math.min(vw, vh) * 0.35, vw / 2, vh * 0.48, Math.hypot(vw, vh) * 0.6);
    gr.addColorStop(0, 'rgba(4,4,8,0)'); gr.addColorStop(1, `rgba(4,4,8,${a})`);
    x.fillStyle = gr; x.fillRect(0, 0, vw, vh);
    return (vigCache[k] = c);
  }
  let grainC = null;
  function grain() {
    if (grainC) return grainC;
    grainC = can(192, 192); const x = grainC.getContext('2d'), img = x.createImageData(192, 192);
    for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    x.putImageData(img, 0, 0);
    return grainC;
  }
  const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

  // c = { W, H 设备画布, Z 设备像素 / 世界像素, camx, camy, ox, oy 视口左上角（世界）, vw, vh, t, opts, cars: [{ x0, x1, y0, y1, ground }], aim: [x, y] 世界 }
  function fxBack(id, g, c) {
    if (!fxOn) return;
    const quality = c.quality || gameQuality();
    watch(quality, c.t);
    if (!quality.level) return;
    const full = quality.level > 1;   // 精简档：只留超近景、小灯、光锥、车底影子和少量飘浮物，不画整屏的雾和大光晕
    const S = c.landscape || get(id), F = S.fx;
    if (!F) return;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    const Z = c.Z, Y = (wy) => (wy - c.camy) * Z;
    if (F.haze && full) {   // 景深雾：远景和中景之间、地平线一带最浓
      // 雾色只随高度变化，每种场景和天气缓存一列，推拉镜头时只改变铺开的高度。
      if (!S.hazeStrip) {
        const [col, a] = F.haze, strip = can(1, 512), x = textureContext(strip);
        const gr = x.createLinearGradient(0, 0, 0, strip.height);
        gr.addColorStop(0, rgbaS(col, 0)); gr.addColorStop(0.6, rgbaS(col, a)); gr.addColorStop(1, rgbaS(col, a * 0.3));
        x.fillStyle = gr; x.fillRect(0, 0, 1, strip.height);
        S.hazeStrip = strip;
      }
      const y0 = Y(HZ - 160), y1 = Y(F0 + 20);
      g.drawImage(S.hazeStrip, 0, y0, c.W, y1 - y0);
    }
    if (full) for (const b of F.banks || []) fogBand(g, c, b);
    if (F.dapple && full) {   // 地上的树影：几团软暗斑，跟着地面走，慢慢晃
      const sh = glowTex('#000000');
      for (let i = 0; i < 9; i++) {
        const per = 2600, u = hash(i, 41) * per, x = (((u - c.camx) % per + per) % per - 300) * Z + Math.sin(c.t * 0.6 + i) * 6 * Z, w = (180 + hash(i, 42) * 220) * Z, h = 26 * Z;
        g.globalAlpha = F.dapple; g.drawImage(sh, x - w / 2, Y(GROUND - 30 - hash(i, 43) * 50) - h / 2, w, h);
      }
      g.globalAlpha = 1;
    }
    S.fxLights = F.lights && !c.face ? F.lights(c) : [];
    g.globalCompositeOperation = 'lighter';
    for (const L of S.fxLights) if (full || L.r <= 120) drawLight(g, c, L);
    g.globalCompositeOperation = 'source-over';
    // 软影跟随车和路面的震动。只平移这层画笔，保留原地面取样、竖屏特写与触点使用的车框。
    if (c.shx || c.shy) g.translate(c.shx * Z, c.shy * Z);
    const sh = glowTex('#000000');
    for (const car of c.cars) {
      const x0 = (car.x0 - c.camx) * Z, x1 = (car.x1 - c.camx) * Z, w = (x1 - x0) * 1.25, h = 22 * Z;
      g.globalAlpha = F.shadow == null ? 0.45 : F.shadow; g.drawImage(sh, (x0 + x1) / 2 - w / 2, Y(car.ground) - h * 0.45, w, h);
    }
    g.globalAlpha = 1;
    g.restore();
  }
  function fxFront(id, g, c) {
    if (!fxOn) return;
    const quality = c.quality || gameQuality();
    if (!quality.level) return;
    const full = quality.level > 1;
    const S = c.landscape || get(id), F = S.fx;
    if (!F) return;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    const Z = c.Z, W2 = c.W, H2 = c.H, st = S.fxState || (S.fxState = { fade: {}, last: c.t, flash: [] }), dt = Math.max(0, Math.min(0.1, c.t - st.last)); st.last = c.t;
    if (F.mist && full) fogBand(g, c, F.mist);   // 贴地薄雾，从车轮前面飘过
    if (F.grade && full) { const [col, a, mode] = F.grade; g.globalCompositeOperation = mode; g.fillStyle = rgbaS(col, a); g.fillRect(0, 0, W2, H2); g.globalCompositeOperation = 'source-over'; }
    // 泛光：灯再叠一层更大更淡的光，溢到车身和前景上
    g.globalCompositeOperation = 'lighter';
    if (full) for (const L of S.fxLights || []) drawLight(g, c, L, F.bloom == null ? 0.3 : F.bloom, 1.8);
    // 镁光灯（预选赛看台）：偶尔「啪」地一闪
    if (F.flashes && full && c.opts?.qualifier == null) {
      if (Math.random() < dt * (c.photos ?? F.flashes)) st.flash.push({ x: Math.random() * W2, y: (408 + Math.random() * 68 - c.camy) * Z, life: 0.16 });
      for (const f of st.flash) { f.life -= dt; const r = 60 * Z * (0.6 + f.life * 3); g.globalAlpha = Math.max(0, f.life / 0.16); g.drawImage(glowTex('#f4f6ff'), f.x - r, f.y - r, r * 2, r * 2); }
      let fw = 0; for (let i = 0; i < st.flash.length; i++) if (st.flash[i].life > 0) st.flash[fw++] = st.flash[i]; st.flash.length = fw;
    }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    // 已全面移除全场景超近景遮挡剪影（草丛、藤蔓、树枝、柱子等），保证战车轮廓与弹道观察清晰无遮挡。
    // 飘浮物
    const M = F.motes;
    if (M) {
      for (let i = 0, n = (M.n || 24) >> (full ? 0 : 1); i < n; i++) {
        const big = i < (M.bokeh || 0), par = big ? 2.4 : 1.3, sz = (big ? 10 + hash(i, 7) * 18 : M.size || 2) * Z;
        if (M.kind === 'rain') {   // 镜头前的雨丝：长、斜、半透明；近的更粗更虚
          const span = H2 + 200, f = ((c.t * (900 + hash(i, 3) * 400) * Z + hash(i, 4) * span) % span) - 100, Q = W2 + 200;
          const x = ((hash(i, 5) * Q - c.camx * 1.8 * Z - f * 0.18) % Q + Q) % Q - 100;
          g.strokeStyle = rgbaS(M.col, big ? 0.1 : 0.22); g.lineWidth = (big ? 3 : 1.2) * Z; g.beginPath(); g.moveTo(x, f); g.lineTo(x - 10 * Z, f + (big ? 110 : 60) * Z); g.stroke();
          continue;
        }
        const up = M.kind === 'ember' ? -1 : M.kind === 'specks' ? 1 : 0, sp = (M.speed || 20) * (0.6 + hash(i, 8)), span = H2 + 100;
        const fy = up ? ((hash(i, 9) * span + up * c.t * sp * Z) % span + span) % span - 50 : hash(i, 9) * H2 + Math.sin(c.t * 0.4 + i) * 30 * Z;
        const Q = W2 + 200, x = ((hash(i, 10) * Q + c.t * (M.drift || 8) * Z - c.camx * par * Z) % Q + Q) % Q - 100 + Math.sin(c.t * 1.3 + i) * 12 * Z;
        const tw = 0.6 + 0.4 * Math.sin(c.t * 3 + i * 2.3);
        g.globalCompositeOperation = M.glow ? 'lighter' : 'source-over';
        g.globalAlpha = (big ? 0.16 : M.a || 0.7) * tw;
        if (M.glow || big) g.drawImage(glowTex(M.col, big ? 128 : 32), x - sz * 2, fy - sz * 2, sz * 4, sz * 4);
        else { g.fillStyle = M.col; g.fillRect(x, fy, sz, sz); }
      }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    }
    if (F.vig && full) { g.imageSmoothingEnabled = true; g.drawImage(vignette(W2, H2, F.vig), 0, 0, W2, H2); }
    if (F.grain && full) {   // 胶片颗粒：每帧换个偏移
      st.grainPat = st.grainPat || g.createPattern(grain(), 'repeat');
      g.globalCompositeOperation = 'overlay'; g.globalAlpha = F.grain;
      g.translate(Math.floor(Math.random() * 192), Math.floor(Math.random() * 192)); g.fillStyle = st.grainPat; g.fillRect(-192, -192, W2 + 192, H2 + 192);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    }
    g.restore();
  }

  // ---------- 各场景的氛围设置 ----------
  // lights(c) 返回这一帧的灯（视口像素坐标），位置和像素层的灯 / 窗 / 炉口对齐
  function fxConfig(id, S) {
    // 乡野保留清晰温暖的自然光，只有少量草籽与远雾，不叠加看台闪光或前排人头。
    if (id === 'rural') return {
      grade: ['#efd4a0', 0.09, 'soft-light'], haze: ['#c2c4aa', 0.14],
      banks: [{ y: 450, h: 65, a: 0.12, col: '#c4c8b1', par: 0.1, v: 2, seed: 71 }],
      motes: { kind: 'dust', col: '#e1d9b5', n: 10, bokeh: 2, drift: 7, size: 1 },
      vig: 0.28, grain: 0.025, shadow: 0.4, nearCol: '#172015',
      near: [{ kind: 'heads', u: 650, dy: 18, s: 0.3, blur: 6, a: 0.55 }],   // 只在画框下沿露出少量模糊后脑勺。
      lights: c => [{ x: c.vw * 0.17, y: 296 - c.oy, r: 250, col: '#ffe6b3', a: 0.2 }],
    };
    if (id === 'forge') {
      const HS = SA.HomeScene, wk = S.wk, t = HS.theme(wk), DY = GE - HS.BASE;
      const base = {
        sun: { grade: ['#ffb070', 0.14, 'soft-light'], haze: ['#e8d0a8', 0.22], motes: { kind: 'ember', col: '#ffb050', glow: 1, n: 16, bokeh: 3, speed: 26, size: 2 }, vig: 0.45, grain: 0.05, shadow: 0.42, door: 0.35 },
        rain: { grade: ['#40587a', 0.26, 'multiply'], haze: ['#7a8898', 0.4], banks: [{ y: GE - 30, h: 150, a: 0.35, col: '#9aa6b4', par: 0.5, v: 10, seed: 5 }], mist: { y: GROUND - 6, h: 70, a: 0.22, col: '#aab4c0', par: 1.3, v: 14, seed: 9 }, motes: { kind: 'rain', col: '#d0dcf0', n: 70, bokeh: 10 }, vig: 0.6, grain: 0.06, shadow: 0.3, door: 0.6 },
        night: { grade: ['#25305e', 0.42, 'multiply'], haze: ['#1c2444', 0.35], mist: { y: GROUND - 4, h: 60, a: 0.2, col: '#3a4468', par: 1.3, v: 6, seed: 11 }, motes: { kind: 'ember', col: '#ffa040', glow: 1, n: 22, bokeh: 4, speed: 30, size: 2 }, vig: 0.7, grain: 0.07, shadow: 0.5, door: 0.85, bloom: 0.45 },
        fog: { grade: ['#d0d4d8', 0.18, 'soft-light'], haze: ['#d4d6d8', 0.6], banks: [{ y: GE - 70, h: 200, a: 0.5, col: '#d6d8da', par: 0.4, v: 5, seed: 3 }, { y: GE + 20, h: 120, a: 0.45, col: '#e0e2e4', par: 0.8, v: -4, seed: 7 }], mist: { y: GROUND - 10, h: 110, a: 0.35, col: '#e4e6e8', par: 1.4, v: 8, seed: 13 }, motes: { kind: 'specks', col: '#f4f4f4', n: 40, bokeh: 6, speed: 18, size: 2.5, a: 0.6 }, vig: 0.4, grain: 0.06, shadow: 0.25, door: 0.5 },
      }[wk] || {};
      return { ...base, nearCol: wk === 'night' ? '#05060c' : wk === 'fog' ? '#3a3a3e' : '#0c0807', dapple: 0,
        near: [{ kind: 'scrap', u: 300, dy: 70 }, { kind: 'chain', u: 1250, top: 1, dy: 30, sway: 0.03 }, { kind: 'grass', u: 1900, dy: 30, sway: 0.05 }, { kind: 'bush', u: 2900, dy: 90, s: 0.9, sway: 0.03 }],
        lights: (c) => {
          const out = [], rot = c.camx * 0.45, MW = S.mid.width, oy2 = DY - c.oy;
          spots(S.houseX, rot, MW, c.vw, 500, (x) => {
            out.push({ x: x + 178, y: oy2 + 234, r: 110, col: '#ff8a30', a: base.door || 0.4, flick: 1 });   // 敞开的大门里的炉火
            if (t.lit) { out.push({ x: x + 402, y: oy2 + 166, r: 56, col: '#ffb050', a: 0.5 }); out.push({ x: x + 263, y: oy2 + 166, r: 34, col: '#ffd070', a: 0.65, flick: 1 }); }
            if (t.lamp) out.push({ x: x + 320, y: oy2 + 205, r: 26, col: '#ffe0a8', a: 0.55, cone: [70, 40] });   // 工作灯往下打一束光
          });
          if (S.lamp) spots(S.lamp[0], rot, MW, c.vw, 60, (x) => out.push({ x: x + 3, y: S.lamp[1] + 5 - c.oy, r: 40, col: '#ffc060', a: 0.55, flick: 1 }));
          if (t.orb) out.push({ x: t.orb[0] < 320 ? c.vw * 0.12 : c.vw * 0.86, y: t.orb[1] + DY - c.oy, r: wk === 'sun' ? 170 : 70, col: wk === 'sun' ? '#fff0c0' : '#c8d4f4', a: wk === 'sun' ? 0.4 : 0.3 });
          return out;
        } };
    }
    if (id === 'alley') return {   // 后巷：伦敦的黄烟雾、煤气灯、亮着的窗、往下飘的煤灰；超近景是看热闹的后脑勺、路灯杆、头顶的晾衣绳
      grade: ['#8a6a44', 0.2, 'soft-light'], haze: ['#5e5446', 0.38], banks: [{ y: GE - 70, h: 170, a: 0.3, col: '#6e6456', par: 0.5, v: 4, seed: 41 }],
      mist: { y: GROUND - 6, h: 60, a: 0.2, col: '#7a7064', par: 1.3, v: 7, seed: 43 }, dapple: 0,
      motes: { kind: 'specks', col: '#9a948a', n: 34, bokeh: 5, speed: 14, size: 2, a: 0.45 }, vig: 0.65, grain: 0.07, shadow: 0.5, nearCol: '#0a0808', bloom: 0.35,
      near: [{ kind: 'heads', u: 300, dy: 70 }, { kind: 'lamp', u: 1150, dy: 40, s: 0.9 }, { kind: 'laundry', u: 1800, top: 1, dy: 10, sway: 0.012, a: 0.9 }, { kind: 'heads', u: 2700, dy: 90, s: 0.85 }],
      lights: (c) => {
        const out = [], rot = c.camx * 0.45, MW = S.mid.width;
        for (const [u, y] of S.lamps) spots(u, rot, MW, c.vw, 80, (x) => out.push({ x, y: y + 3 - c.oy, r: 60, col: '#ffb050', a: 0.6, flick: 1 }));
        for (const w of S.wins) if (w.lit) spots(w.x, rot, MW, c.vw, 60, (x) => out.push({ x: x + w.w / 2, y: w.y + w.h / 2 - c.oy, r: w.shop ? 60 : 30, col: '#e8a04a', a: w.shop ? 0.45 : 0.3 }));
        return out;
      } };
    if (id === 'suburb') return {   // 伦敦郊区：夏日午后的暖光、远处城市的蓝灰空气透视、河面一层薄雾、树影、飘着的绒毛；超近景是头顶垂下的柳枝、草和峨参
      grade: ['#ffd8a0', 0.14, 'soft-light'], haze: ['#b0b6b0', 0.2], banks: [{ y: 494, h: 40, a: 0.12, col: '#c8d0cc', par: 0.15, v: 3, seed: 51 }],
      mist: { y: GROUND - 6, h: 46, a: 0.1, col: '#dcdcc8', par: 1.3, v: 5, seed: 53 }, dapple: 0.22,
      motes: { kind: 'dust', col: '#f0ecdc', n: 24, bokeh: 4, drift: 14, size: 2, a: 0.55 }, vig: 0.4, grain: 0.05, shadow: 0.42, nearCol: '#0a0d09',
      near: [{ kind: 'willow', u: 500, top: 1, dy: 10, sway: 0.015, a: 0.92 }, { kind: 'grass', u: 1300, dy: 30, sway: 0.06 }, { kind: 'parsley', u: 2100, dy: 30, sway: 0.05 }, { kind: 'bush', u: 2900, dy: 90, s: 0.9, sway: 0.03 }],
      lights: (c) => [{ x: c.vw * 0.16, y: 110 - c.oy, r: 260, col: '#fff0c8', a: 0.42 }],
    };
    if (id === 'waste') {   // 废土：按色调取雾、调色、飘浮物；超近景是枯草、斜插的工字梁、铁丝网桩、废料堆
      const X = S.L.fx;
      return { grade: X.grade, haze: X.haze, banks: [{ y: 468, h: 130, a: X.bank[1], col: X.bank[0], par: 0.2, v: 4, seed: 61 }],
        mist: { y: GROUND - 8, h: 64, a: X.mist[1], col: X.mist[0], par: 1.3, v: 9, seed: 63 }, dapple: 0,
        motes: X.motes, vig: X.vig, grain: 0.06, shadow: 0.42, nearCol: X.nearCol,
        near: [{ kind: 'grass', u: 200, dy: 30, sway: 0.06 }, { kind: 'girder', u: 1050, dy: 60, s: 0.9 }, { kind: 'post', u: 1800, dy: 40, s: 0.9 }, { kind: 'scrap', u: 2600, dy: 80 }, { kind: 'grass', u: 3300, dy: 40, s: 0.8, sway: 0.06 }],
        lights: (c) => [{ x: c.vw * S.L.sun[2], y: S.L.sun[3] - c.oy, r: 240, col: X.light[0], a: X.light[1] }] };
    }
    if (id === 'wild') return {
      grade: ['#ffc070', 0.16, 'soft-light'], haze: ['#c8b890', 0.34], banks: [{ y: 470, h: 120, a: 0.3, col: '#d0ccb4', par: 0.2, v: 3, seed: 21 }],
      mist: { y: GROUND - 8, h: 60, a: 0.14, col: '#d8d4c0', par: 1.3, v: 6, seed: 23 }, dapple: 0.2,
      motes: { kind: 'dust', col: '#ffe8b0', glow: 1, n: 30, bokeh: 4, drift: 10, size: 2 }, vig: 0.5, grain: 0.05, shadow: 0.4, nearCol: '#0a0d08',
      near: [{ kind: 'grass', u: 200, dy: 30, sway: 0.06 }, { kind: 'branch', u: 1000, top: 1, dy: 20, sway: 0.015 }, { kind: 'post', u: 1800, dy: 40, s: 0.9 }, { kind: 'bush', u: 2700, dy: 80, sway: 0.03 }, { kind: 'grass', u: 3300, dy: 40, s: 0.8, sway: 0.06 }],
      lights: (c) => {
        const out = [{ x: c.vw * 0.72, y: 318 - c.oy, r: 260, col: '#ffd890', a: 0.5 }];
        spots(S.cottage[2], c.camx * 0.15, TW, c.vw, 20, (x) => out.push({ x: x + 3, y: S.cottage[3] + 3 - c.oy, r: 16, col: '#ffb050', a: 0.55, flick: 1 }));
        return out;
      } };
    return {   // 预选赛：白天的薄尘、太阳泛光、看台上的镁光灯、前排观众和彩旗的超近景
      grade: ['#f5c898', 0.08, 'soft-light'], haze: ['#d4a795', 0.12], mist: { y: GROUND - 4, h: 50, a: 0.14, col: '#d8c8a8', par: 1.3, v: 10, seed: 31 }, dapple: 0,
      flashes: 1.6, motes: { kind: 'dust', col: '#fff4d8', glow: 1, n: 20, bokeh: 3, drift: 6, size: 2 }, vig: 0.45, grain: 0.05, shadow: 0.45, nearCol: '#0b0b10',
      // 看客和彩旗都退至画框边缘，前景只留薄薄一层，中央交火画面与巨炮弹道完整露出。
      near: [{ kind: 'heads', u: 400, dy: 18, s: 0.55, blur: 5 }, { kind: 'bunting', u: 1300, top: 1, dy: 38, s: 0.55, sway: 0.01, a: 0.65 }, { kind: 'heads', u: 2300, dy: 22, s: 0.5, blur: 5 }, { kind: 'post', u: 3100, dy: 100, s: 0.48 }],
      lights: (c) => [{ x: c.vw * 0.36, y: (189 - c.oy * S.skyZoom * 0.008) / S.skyZoom, r: 200 / S.skyZoom, col: '#ffcd85', a: 0.34 }],
    };
  }

  // 正面沿用各场地原画。其余方向共用天气、跑道和照明方向，各自有独立天际线与场边层。
  const views = {
    rural: ['chapel', 'viaduct', 'orchard'],
    alley: ['market', 'station', 'quay'],
    suburb: ['mill', 'gasworks', 'viaduct'],
    // 日轮和大本钟只在泰晤士河正面出现，右侧转入高架铁路，避免拼接时又出现一座钟塔。
    qual: ['palace', 'docks', 'viaduct'],
    forge: ['kiln', 'timber', 'station'],
    wild: ['ruins', 'lake', 'pines'],
    waste: ['pit', 'kiln', 'gasworks'],
  };
  // 远雾、背光面、墙、向光面、檐边、灯、地面、草木。
  const sideColors = {
    rural: ['#859884','#46544c','#787666','#9d9578','#bdb18b','#d2b273','#798952','#536b41'],
    alley: ['#2c2424','#17151a','#352529','#513837','#765348','#d99849','#302a26','#282326'],
    suburb: ['#58646b','#293339','#493738','#684a40','#847361','#b78a54','#4b5141','#364439'],
    qual: ['#956d71','#353140','#54424a','#775957','#9a7665','#c59459','#685348','#403740'],
    forge: ['#605856','#271f25','#493732','#765448','#97735a','#d88744','#493c31','#363531'],
    wild: ['#505450','#292e2c','#464537','#67604c','#857659','#a38558','#585437','#3f422e'],
    waste: ['#574b45','#282328','#433633','#654a3b','#866349','#b15e36','#463932','#312a29'],
  };
  function buildSide(id, face) {
    const kind = views[id][face - 1], rand = rng(1709 * face + kind.charCodeAt(1) * 411);
    const [mist, ink, dark, wall, rim, lamp, field, leaf] = sideColors[id];
    const open = id === 'rural' || id === 'wild', fair = id === 'qual';
    const h = fair ? 358 : 441, water = ['lake', 'quay', 'docks'].includes(kind);
    const stacks = [], far = Pix(TW, F0, true), p = Pix(TW, F0, true);
    // 山脊和远处屋顶缓慢移动，钟塔、起重架等单独压在前一层。
    for (let x = 0; x < TW; x++) {
      const top = ridge(x, h - 62, [[26, 1], [13, 3], [6, 7]], face);
      far.rect(x, top, 1, F0 - top, mist);
      for (let y = 0; y < 5; y++) if (bayer(x, y) > y / 5) far.put(x, top + y, 0);
    }
    for (let i = 0; i < 95; i++) {
      const x = rand() * TW, y = h - 42 - Math.floor(rand() * 58);
      if (open) far.disc(x, h - 37 + 17 * Math.sin(x * TAU / TW), 17, mist, 19 + rand() * 25);
      else {
        far.rect(x, y, 16 + rand() * 37, 125, mist);
        far.rect(x + 5, y - 10, 5, 10, mist);
        if (i % 11 === 0) far.rect(x + 8, y - 52, 7, 60, mist);
      }
    }
    const building = (x, y, w, height, roof = 0) => {
      const top = y - height;
      p.rect(x, top, w, height, dark);
      p.rect(x, top, w * 0.8, height, wall);
      for (let j = top + 2; j < y; j += 5) for (let k = x + (j % 2) * 6; k < x + w - 10; k += 12)
        if (rand() < 0.16) p.rect(k, j, 7, 1, dark);
      for (let j = top + 9; j < y - 12; j += 21) {
        p.rect(x, j + 12, w, 2, dark);
        for (let k = x + 7; k < x + w - 9; k += 14) {
          p.rect(k, j, 7, 11, ink);
          p.rect(k + 1, j + 1, 5, 6, rand() < (id === 'alley' ? 0.5 : 0.13) ? lamp : dark);
          p.rect(k + 3, j, 1, 9, ink); p.rect(k - 1, j + 11, 9, 1, rim);
        }
      }
      for (let j = 0; j < roof; j++) {
        const half = (1 - j / roof) * (w / 2 + 2);
        p.rect(x + w / 2 - half, top - j, half * 2, 1, ink);
        p.rect(x + w / 2 - half, top - j, half, 1, dark);
        p.put(x + w / 2 - half, top - j, rim);
      }
      p.rect(x - 3, top, w + 6, 5, ink); p.rect(x - 3, top, w + 6, 1, rim);
      p.rect(x, top + 5, 2, height - 5, rim);
    };
    const chimney = (x, y, height, w) => {
      for (let j = 0; j < height; j++) {
        const a = Math.floor(w * (1 - 0.45 * j / height));
        p.rect(x - a, y - j, a * 2, 1, dark);
        p.rect(x - a, y - j, a, 1, j % 18 < 2 ? rim : wall);
      }
      p.rect(x - w, y - height, 2 * w, 7, ink);
      p.rect(x - w, y - height, 2 * w, 2, rim);
      stacks.push([x, y - height]);
    };
    const tree = (x, y, r, pine = false) => {
      p.rect(x - 3, y - r * 2, 6, 2 * r, ink);
      if (pine) {
        for (let j = 0; j < r * 3; j++) {
          const a = (j % 19 + j * 0.55) / 2;
          p.rect(x - a, y - r * 3.5 + j, 2 * a, 1, ink);
          p.rect(x - a, y - r * 3.5 + j, a, 1, leaf);
        }
      } else for (let j = 0; j < 22; j++) {
        const a = rand() * TAU, u = x + Math.cos(a) * r * rand(), v = y - r * 2 + Math.sin(a) * r * 0.76;
        p.disc(u, v, r * 0.58, (i, k, dx, dy) => dy + dx * 0.6 < -0.6 && bayer(i, k) < 0.6 ? field : dy < 0.36 ? leaf : ink);
      }
    };
    const clock = (x, y, radius) => {
      p.disc(x, y, radius + 4, ink); p.disc(x, y, radius + 2, rim); p.disc(x, y, radius, lamp);
      for (let n = 0; n < 12; n++) p.disc(x + Math.sin(n * TAU / 12) * (radius - 2), y + Math.cos(n * TAU / 12) * (radius - 2), 1.2, ink);
      p.line(x, y, x - radius * 0.5, y - radius * 0.4, ink, 2); p.line(x, y, x + 4, y - radius * 0.7, ink, 2);
    };
    const frame = (x, y, w, height) => {
      for (let i = 0; i <= w; i += 24) {
        p.rect(x + i, y - height, 4, height, ink);
        p.rect(x + i, y - height, 1, height, rim);
        if (i === w) break;
        for (let j = 0; j < height; j += 34) {
          p.line(x + i, y - j, x + i + 24, y - j - 34, ink, 2);
          p.line(x + i, y - j - 34, x + i + 24, y - j, dark, 2);
          p.rect(x + i, y - j - 34, 24, 3, ink);
        }
      }
    };
    p.rect(0, h, TW, F0 - h, water ? mist : field);
    for (let j = 0; j < 1150; j++) p.rect(rand() * TW, h + rand() * (F0 - h), 2 + rand() * 13, 1, j % 3 ? (water ? rim : leaf) : dark);
    if (open) {
      for (let i = 0; i < 32; i++) tree(rand() * TW, h + rand() * 9, 9 + rand() * 13, kind === 'pines');
    } else {
      for (let i = 0; i < TW; i += 98) building(i, h, 92, 32 + Math.floor(58 * rand()), i % 3 ? 18 : 0);
    }
    if (kind === 'chapel') {
      const x = 386;
      building(x - 204, h, 430, 75, 48);
      for (const j of [-185, 150]) building(x + j, h, 59, 114, 38);
      building(x - 38, h, 76, 169, 80);
      p.rect(x - 1, h - 266, 3, 22, ink);
      p.rect(x - 7, h - 260, 15, 2, ink);
      clock(x, h - 133, 20);
      for (let i = 0; i < 5; i++) building(720 + i * 83, h + 19, 68, 34 + i % 2 * 12, 22);
    } else if (kind === 'palace' || kind === 'orchard') {
      // 玻璃展馆的三座拱顶；果园只有一座小温室。
      for (const x of fair ? [335, 851, 593] : [884]) {
        const r = x === 593 ? 171 : fair ? 119 : 95;
        p.disc(x, h - 44, r, (i, j, dx, dy) => Math.floor(26 * Math.asin(dx)) % 3 === 0 ? dark : dy < -0.6 ? rim : wall);
        p.rect(x - r, h, 2 * r, F0 - h, field);
        building(x - r, h, 2 * r, 56);
        p.rect(x - 18, h - 52 - r, 36, 13, dark);
        p.rect(x, h - 83 - r, 2, 35, ink); p.rect(x, h - 82 - r, 24, 11, wall);
      }
      if (!fair) for (let i = 0; i < 7; i++) {
        const x = 66 + i * 94;
        tree(x, h + 30, 34 + i % 3 * 6);
        for (let j = 0; j < 15; j++) p.disc(x - 24 + rand() * 48, h - 66 + rand() * 35, 2.5, '#a55e34');
      }
    } else if (kind === 'viaduct' || kind === 'station' || kind === 'ruins') {
      const top = h - (kind === 'station' ? 161 : 110);
      for (let x = 0; x < TW; x += 104) {
        if (kind === 'ruins' && x % 5 < 2) continue;
        for (let i = 0; i < 104; i++) {
          const a = Math.abs(i - 52), arch = a < 39 ? 67 - Math.sqrt(39 * 39 - a * a) : h - top + 8;
          p.rect(x + i, top, 1, arch, i < 6 ? rim : wall);
          p.rect(x + i, top + arch - 7, 1, 7, dark);
        }
        for (let j = 0; j < 155; j++) {
          const u = x + rand() * 102, y = top + rand() * 105;
          if (p.has(u, y) && y < top + 23) p.rect(u, y, 5, 1, dark);
        }
        p.rect(x, top - 6, 104, 7, dark); p.rect(x, top - 6, 104, 1, rim);
        if (kind !== 'ruins') for (let i = x; i < x + 104; i += 8) p.rect(i, top - 15, 2, 9, ink);
        p.rect(x, top - 15, 104, 2, ink);
      }
      if (kind === 'ruins') {
        building(282, h, 77, 163);
        for (let i = 0; i < 5; i++) p.rect(282 + i * 17, h - 175, 10, 12, wall);
      } else if (kind === 'station') clock(818, top + 38, 26);
    } else if (kind === 'mill' || kind === 'kiln') {
      for (let i = 0; i < 5; i++) chimney(92 + i * 233, h, 156 + (i * 57) % 146, 12);
      if (kind === 'mill') {
        building(105, h, 512, 133); building(570, h, 67, 173, 19);
        for (let i = 0; i < 7; i++) building(649 + i * 80, h, 76, 74, 35);
      } else for (let i = 0; i < 5; i++) {
        const x = 225 + i * 186;
        for (let j = 0; j < 144; j++) {
          const w = 58 - Math.max(0, j - 42) * 0.41;
          p.rect(x - w, h - j, w * 2, 1, j % 27 < 4 ? ink : dark);
          p.rect(x - w, h - j, w * 0.54, 1, j % 27 < 4 ? dark : wall);
        }
        p.disc(x, h - 22, 17, ink); p.rect(x - 17, h - 22, 34, 22, ink);
        p.rect(x - 14, h - 21, 28, 19, lamp);
      }
    } else if (kind === 'gasworks' || kind === 'pit') {
      for (const x of [156, 508, 859]) {
        const height = x === 508 ? 204 : 136;
        if (kind === 'gasworks') {
          p.rect(x, h - height + 41, 216, height - 41, dark);
          p.disc(x + 108, h - height + 41, 108, wall, 20);
          frame(x, h, 216, height);
        } else {
          p.line(x - 64, h, x + 30, h - height, ink, 9); frame(x, h, 72, height);
          p.disc(x + 36, h - height, 40, ink); p.disc(x + 36, h - height, 34, mist);
          for (let i = 0; i < 12; i++) p.line(x + 36, h - height, x + 36 + 36 * Math.sin(i * TAU / 12), h - height + 36 * Math.cos(i * TAU / 12), ink, 3);
          p.line(x + 36, h - height - 38, x + 219, h, ink, 3);
        }
      }
    } else if (kind === 'quay' || kind === 'docks' || kind === 'lake') {
      if (kind !== 'lake') for (const x of [146, 396, 931]) {
        const y = h - (x === 396 ? 223 : 170);
        p.line(x - 26, h, x, y, ink, 7); p.line(x + 26, h, x, y, dark, 8);
        p.line(x - 58, y + 70, x + 172, y + 4, ink, 9);
        p.line(x - 58, y + 70, x, y, ink, 2); p.line(x, y, x + 168, y, ink, 2);
        p.rect(x + 161, y + 8, 2, 70, ink); p.rect(x + 147, y + 77, 30, 26, dark);
        p.rect(x - 21, y + 68, 45, 27, wall); p.rect(x - 14, y + 71, 31, 10, ink);
      }
      for (const x of [290, 741, 1034]) {
        const y = h + 15, r = x === 741 ? 156 : 84;
        p.rect(x, y - r, 3, r, ink);
        for (let i = 0; i < r - 17; i++) p.rect(x + 4, y - r + i, i * 0.55, 1, i % 24 ? wall : rim);
        for (let j = 0; j < 13; j++) p.rect(x - 40 + j, y + j, 135 - j * 2, 1, ink);
      }
    } else if (kind === 'market') {
      for (let i = 0; i < 8; i++) {
        const x = i * 156;
        building(x, h, 153, 102 + i % 3 * 36, 21);
        for (let j = 0; j < 10; j++) {
          const color = j % 2 ? '#875244' : '#a48861';
          p.rect(x + j * 15, h - 68, 15, 22, color); p.disc(x + j * 15 + 7, h - 46, 7, color);
        }
        for (let j = 0; j < 156; j++) {
          const y = h - 187 + Math.sin(Math.PI * j / 156) * 31;
          p.put(x + j, y, ink);
          if (j % 19 === 9) p.disc(x + j, y + 5, 3, lamp, 5);
        }
      }
    } else if (kind === 'pines') {
      for (let i = 0; i < 75; i++) tree(rand() * TW, h + rand() * 44, 27 + rand() * 52, true);
    } else if (kind === 'timber') {
      for (let i = 0; i < 41; i++) {
        const x = i * 30;
        for (let j = 0; j < 7 - i % 6; j++) {
          p.disc(x, h - 14 - j * 28, 15, ink); p.disc(x, h - 14 - j * 28, 12, rim); p.disc(x, h - 14 - j * 28, 8, wall);
        }
      }
    }
    // 先画一道较近的树篱、煤气灯或货箱，进弯时比地标更快划过。
    if (fair) return { far: far.done(), view: p.done(), stacks, kind, h, water };
    const edge = Pix(TW, 180, true);
    if (id === 'alley') {
      for (let x = 60 + face * 29; x < TW; x += 312) {
        edge.rect(x - 2, 32, 5, 128, ink); edge.rect(x - 5, 129, 11, 35, ink);
        edge.rect(x - 11, 28, 23, 5, ink); edge.rect(x - 10, 5, 21, 24, ink);
        edge.rect(x - 7, 9, 15, 17, lamp); edge.rect(x, 9, 1, 17, dark);
        edge.rect(x - 14, 4, 29, 4, ink); edge.rect(x - 8, 1, 17, 4, dark);
        for (let i = 0; i < 312; i++) edge.put(x + i, 38 + 26 * Math.sin(i * Math.PI / 312), ink);
      }
    } else if (open || id === 'suburb') {
      for (let i = 0; i < 45; i++) {
        const x = rand() * TW, y = 132 - rand() * 22;
        edge.disc(x, y, 27, (u, v, dx, dy) => dx + dy < -0.58 ? leaf : ink, 10 + rand() * 16);
      }
    }
    if (!open) for (let k = 0; k < 3; k++) {
      const u = 63 + rand() * 250 + k * 380;
      for (let j = 0; j <= k; j++) {
        const x = u + j % 2 * 39, y = 100 - Math.floor(j / 2) * 37;
        edge.rect(x - 2, y - 2, 40, 40, ink); edge.rect(x, y, 36, 36, dark);
        edge.rect(x, y, 36, 3, wall); edge.rect(x, y, 3, 36, wall);
        edge.line(x + 3, y + 3, x + 33, y + 33, wall, 3); edge.line(x + 3, y + 33, x + 33, y + 3, wall, 3);
      }
    }
    for (let x = 0; x < TW; x++) {
      const y = Math.round(136 + Math.sin(x * TAU / TW * 4) * 3);
      edge.rect(x, y, 1, 180 - y, leaf);
      for (let j = y; j < 180; j++) if (hash(x >> 2, j + face) < (j - y) / 60) edge.put(x, j, ink);
    }
    for (let x = 0; x < TW; x += 78) {
      edge.rect(x, 106, 7, 57, ink); edge.rect(x, 106, 2, 54, wall);
      for (const y of [111, 132]) {
        edge.rect(x, y, 78, 6, dark); edge.rect(x, y, 78, 1, rim); edge.rect(x + 3, y + 2, 2, 2, ink);
      }
      if (open) for (let i = 0; i < 40; i++) {
        const u = x + rand() * 78;
        edge.line(u, 166, u - 4, 155 - rand() * 18, rand() > 0.6 ? field : leaf);
      }
    }
    return { far: far.done(), view: p.done(), edge: edge.done(), stacks, kind, h, water };
  }
  // ---------- 四面无缝连续全景（同一场景裁为四块，转角棱线 0 像素接续）----------
  // 每张背景纹理首次渲染时展开为 4×TW（4992px）环形长卷：
  // 第 0 块 [0, TW) 100% 保留原画正面；双宽精细层第 1 块 [TW, 2*TW) 自然延续原画后半段；
  // 其余象限用同一张原画的不同建筑/地貌段落正向重组（保留统一左上光），并在接缝带用 Bayer 抖动融合。
  const PANO_W = TW * 4;
  let panoMode = false;
  const PANO_PLAN_2 = [
    [920, 420], [180, 360], [1480, 440], [540, 380], [1920, 356], [1160, 260],
  ]; // 总和 2216px，拼接在 [2*TW, 4*TW - 280)
  const PANO_PLAN_1 = [
    [560, 380], [120, 360], [820, 340], [340, 400], [680, 360], [60, 380], [460, 360], [860, 344], [240, 380],
  ]; // 总和 3304px，拼接在 [TW + 220, 4*TW - 220)

  function blendSeam(dstCtx, dstX, src, srcX, h, half) {
    if (!dstCtx.getImageData) return;
    // 右半条已经贴了同一张源图。仅取左侧延伸的像素，仍用原来整条缝的宽度算过渡比例。
    const w = Math.min(half, dstX), x0 = dstX - w;
    const prev = dstCtx.getImageData(x0, 0, w, h);
    const dst = new Uint32Array(prev.data.buffer), ctx = src.getContext('2d');
    const sx = ((srcX - w) % src.width + src.width) % src.width;
    const blend = (from, x, n) => {
      const strip = new Uint32Array(ctx.getImageData(from, 0, n, h).data.buffer);
      for (let i = 0; i < n; i++) {
        const k = (x + i + 0.5) / (w + half);
        for (let row = 0; row < 4; row++) if (k > bayer(x0 + x + i, row)) {
          for (let y = row; y < h; y += 4) dst[y * w + x + i] = strip[y * n + i];
        }
      }
    };
    const first = Math.min(src.width - sx, w);
    blend(sx, 0, first);
    if (first < w) blend(0, first, w - first);
    dstCtx.putImageData(prev, x0, 0);
  }

  function panoTex(tex) {
    if (!tex || !tex.width || tex.width >= PANO_W) return tex;
    if (tex._pano4) return tex._pano4;
    const sw = tex.width, h = tex.height;
    // 拼接时每道抖动边需读取像素。在离屏缓冲完成拼接，避免每条缝都等待主画布回读。
    const [c, g] = mk(PANO_W, h, true);
    const map = [];
    const seams = [];
    const put = (dstX, srcX, len, needSeam) => {
      const sx = ((srcX % sw) + sw) % sw;
      if (sx + len <= sw) g.drawImage(tex, sx, 0, len, h, dstX, 0, len, h);
      else {
        const first = sw - sx;
        g.drawImage(tex, sx, 0, first, h, dstX, 0, first, h);
        g.drawImage(tex, 0, 0, len - first, h, dstX + first, 0, len - first, h);
      }
      map.push([dstX, sx, len]);
      if (needSeam) seams.push([dstX, sx]);
    };
    if (sw >= TW * 2) {
      // 正面 [0, TW) 与右侧面 [TW, 2*TW) 原样保留，天然零接缝。
      put(0, 0, TW * 2, false);
      let cursor = TW * 2;
      for (const [srcX, len] of PANO_PLAN_2) {
        put(cursor, srcX, len, true);
        cursor += len;
      }
      const tail = PANO_W - cursor;
      put(cursor, sw - tail, tail, true);
    } else {
      // 单宽纹理：正面 [0, TW) 原样保留；右侧头 220px 与左侧尾 220px 与正面两边缘原生无缝。
      put(0, 0, TW, false);
      put(TW, 0, 220, false);
      let cursor = TW + 220;
      for (const [srcX, len] of PANO_PLAN_1) {
        put(cursor, srcX % sw, Math.min(len, sw), true);
        cursor += len;
      }
      const tail = PANO_W - cursor;
      put(cursor, sw - tail, tail, true);
    }
    for (const [dstX, srcX] of seams) blendSeam(g, dstX, tex, srcX, h, 9);
    tex._pano4 = c;
    tex._panoMap = map;
    return c;
  }

  function panoStrip(tex) {
    return panoMode ? panoTex(tex) : tex;
  }

  function panoMapped(tex, u, width, fn) {
    const src = panoTex(tex);
    const map = tex._panoMap;
    if (!map) { fn(u, src.width); return; }
    const pad = Math.min(8, Math.floor(width / 2));
    for (const [dstX, srcX, len] of map) {
      if (u >= srcX + pad && u + width <= srcX + len - pad) {
        fn(dstX + (u - srcX), PANO_W);
      }
    }
  }

  const SIDE_LAYERS = ['horizon', 'far', 'bank', 'mid2', 'mid'];
  // 序战为固定满场。海选观众必须等开战后根据当轮种子另行生成。
  function prepareOpening() {
    if (!built.qual) {
      built.qual = buildQual(true);
      return true;
    }
    const S = built.qual;
    if (!S.stands) { S.stands = S.fullStands(); return true; }
    for (const key of SIDE_LAYERS) {
      const tex = S[key];
      if (tex?.width && tex.width < PANO_W && !tex._pano4) { panoTex(tex); return true; }
    }
    return false;
  }
  // 乡野首战直接由车间拉杆出发。只准备静态画稿，围观者、动物、颗粒和战斗时钟仍等开场。
  // 原件画完才进入 built，抢先开战时 get 会让同一画笔继续完成余下的层。
  function* warmRural() {
    while (!built.rural) {
      const scene = stages.rural(null, true);
      if (scene) built.rural = scene;
      yield;
    }
    const S = get('rural');
    for (const key of SIDE_LAYERS) {
      if (S[key]) { panoTex(S[key]); yield; }
    }
    if (!fxOn || createQuality().level < 2) return;
    const F = S.fx;
    for (const b of F.banks) yield fogTex(b.col, b.seed);
    yield glowTex('#000000');
    for (const light of F.lights({ vw: 32, oy: 0 })) yield glowTex(light.col);
    yield glowTex(F.motes.col, 128);
    yield vignette(32, 32, F.vig);
    yield nearImg(S, 0, 1).img;
  }
  let ruralRequested = false;
  function prepareRural() {
    if (ruralRequested || !stages || !window.requestIdleCallback) return;
    ruralRequested = true;
    const layers = warmRural(), g = can(32, 32).getContext('2d');
    function next() {
      if (SA.current !== 'garage' && SA.current !== 'arena') { ruralRequested = false; return; }
      const { value, done } = layers.next();
      // 使用贴图才会提交离屏绘制。让小画布逐帧接收静态光影，不同步回读像素。
      if (value) g.drawImage(value, 0, 0, 32, 32);
      if (!done) window.requestAnimationFrame(() => window.requestIdleCallback(next));
    }
    window.requestIdleCallback(next);
  }
  function prepareSide(id) {
    const S = get(id);
    for (const key of SIDE_LAYERS) {
      if (S[key] && S[key].width) panoTex(S[key]);
    }
  }

  // ---------- 四面均衡围观者 + 跟着战车跑的动态观众（纯视觉，不触碰战斗逻辑与随机数）----------
  const CROWD_SPEC = {
    alley:  { depth: 0.45, y: GE - 33, count: 76, follow: 0.34, shuffle: 0.28, avoid: (S) => S.bookies || [] },
    rural:  { depth: 0.22, y: GE - 32, count: 16, follow: 0.36, shuffle: 0.26 },
    suburb: { depth: 0.45, y: GE - 33, count: 18, follow: 0.34, shuffle: 0.28 },
    qual:   { depth: 0.22, y: GE - 31, count: 24, follow: 0.42, shuffle: 0.24 },
    wild:   { depth: 0.45, y: GE - 33, count: 10, follow: 0.30, shuffle: 0.25 },
    forge:  { depth: 0.45, y: GE - 33, count: 10, follow: 0.30, shuffle: 0.25 },
  };
  const dynSpriteCache = {};
  function dynSprite(ch, pose, expr, look, key) {
    const k = `${key}|${pose}|${expr}|${look}`;
    return dynSpriteCache[k] || (dynSpriteCache[k] = ch && SA.Coal ? SA.Coal.draw(ch, { size: 'sprite', pose, expr, look }) : document.createElement('canvas'));
  }
  const wrapDiff = (d, per) => {
    let x = ((d % per) + per) % per;
    if (x > per / 2) x -= per;
    return x;
  };
  const wrapPos = (u, per) => ((u % per) + per) % per;

  function initDynamicCrowd(id, S) {
    const spec = CROWD_SPEC[id];
    if (!spec || !SA.Coal) return null;
    const r = rng(4099 + id.charCodeAt(0) * 131 + id.charCodeAt(id.length - 1) * 53);
    const list = [];
    const total = spec.count;
    const step = PANO_W / total;
    const avoid = spec.avoid ? spec.avoid(S) : [];
    const ruralAnchor = id === 'rural' ? [180, 720, 770] : [];

    for (let i = 0; i < total; i++) {
      let home;
      if (i < ruralAnchor.length) {
        home = ruralAnchor[i];
      } else {
        // 4 个面均匀排布，带自然聚集感但每面人数一致。
        const faceIdx = i % 4, slotInFace = Math.floor(i / 4), perFace = Math.ceil(total / 4);
        const base = faceIdx * TW + ((slotInFace + 0.2 + r() * 0.65) / perFace) * TW;
        home = wrapPos(base, PANO_W);
      }
      if (id === 'alley' && avoid.some(tx => Math.abs(wrapDiff(home - tx, TW * 2)) < 68)) {
        home = wrapPos(home + 82, PANO_W);
      }
      if (id === 'forge' && home < TW && Math.abs(home - (S.anvil?.[0] || 350)) < 110) {
        home = wrapPos(home + 160, PANO_W);
      }
      const roll = r();
      const role = i < ruralAnchor.length
        ? (i === 1 ? 'follower' : 'shuffler')
        : roll < spec.follow ? 'follower' : roll < spec.follow + spec.shuffle ? 'shuffler' : 'watcher';
      // 速度、反应延迟、活动范围和站位偏好全部个体化，避免齐步移动。
      const fastBias = r() ** 1.35;
      const speed = role === 'follower' ? 24 + fastBias * 56 : role === 'shuffler' ? 12 + r() * 14 : 0;
      const leash = role === 'follower' ? 68 + (r() ** 1.2) * 250 : role === 'shuffler' ? 16 + r() * 30 : 0;
      const reactBase = role === 'follower' ? 0.25 + (r() ** 1.3) * 2.15 : 1.5 + r() * 3.4;
      const prefOffset = (r() - 0.5) * 380;
      list.push({
        id: `${id}-dc-${i}`,
        ruralIdx: i < ruralAnchor.length ? i : -1,
        ch: SA.Coal.crew(i < ruralAnchor.length ? 'rural' + i : `${id}-c${i}`),
        home,
        u: home,
        vx: 0,
        role,
        speed,
        leash,
        sense: 360 + r() * 340,
        fw: 0.62 + r() * 0.38,
        prefOffset,
        deadZone: 14 + r() * 18,
        reactBase,
        reactTimer: reactBase * (0.4 + r() * 0.9),
        pauseTimer: r() * 1.6,
        moving: false,
        walkPhase: r() * TAU,
        ph: r() * TAU,
        look: r() < 0.5 ? 1 : -1,
        lookTimer: 0.3 + r() * 1.1,
      });
    }
    return { list, lastT: -1, headOwner: id === 'alley' ? Math.floor(r() * list.length) : -1 };
  }

  function stepDynamicCrowd(pool, dt, targetU, battleU, hasTarget) {
    for (const m of pool.list) {
      if (hasTarget) {
        const dLook = wrapDiff(targetU - m.u, PANO_W);
        m.lookTimer -= dt;
        if (!m.moving && m.lookTimer <= 0 && Math.abs(dLook) > 14) {
          m.look = dLook > 0 ? 1 : -1;
          m.lookTimer = 0.35 + (m.ph % 0.7);
        }
      }
      if (m.role === 'watcher') continue;

      if (m.pauseTimer > 0) {
        m.pauseTimer -= dt;
        m.vx *= Math.max(0, 1 - dt * 10);
        if (Math.abs(m.vx) < 2) { m.vx = 0; m.moving = false; }
        m.u = wrapPos(m.u + m.vx * dt, PANO_W);
        continue;
      }

      let desired = m.home;
      let active = false;
      if (hasTarget) {
        const distHome = Math.abs(wrapDiff(targetU - m.home, PANO_W));
        if (distHome < m.sense) {
          active = true;
          const focus = wrapPos(targetU + wrapDiff(battleU - targetU, PANO_W) * (1 - m.fw), PANO_W);
          const wantedFromHome = wrapDiff(focus + m.prefOffset - m.home, PANO_W);
          const clamped = Math.max(-m.leash, Math.min(m.leash, wantedFromHome));
          desired = wrapPos(m.home + clamped, PANO_W);
        }
      }

      const err = wrapDiff(desired - m.u, PANO_W);
      const dist = Math.abs(err);
      const stopZone = active ? m.deadZone : 10;

      if (dist <= stopZone) {
        m.vx *= Math.max(0, 1 - dt * 9);
        if (Math.abs(m.vx) < 2) {
          m.vx = 0;
          if (m.moving) {
            m.moving = false;
            m.pauseTimer = (m.role === 'follower' ? 0.8 : 1.9) + ((m.ph * 1.7) % 2.1);
            m.reactTimer = m.reactBase * (0.55 + ((m.walkPhase * 0.31) % 0.85));
          }
        }
        m.u = wrapPos(m.u + m.vx * dt, PANO_W);
        continue;
      }

      if (!m.moving) {
        m.reactTimer -= dt;
        if (m.reactTimer > 0) continue;
        m.moving = true;
      }

      const maxSpd = active ? m.speed : m.speed * 0.48;
      const slowDown = Math.min(1, dist / 34);
      const wantVx = Math.sign(err) * maxSpd * Math.max(0.32, slowDown);
      const accel = (active ? 160 : 75) * dt;
      if (Math.abs(wantVx - m.vx) <= accel) m.vx = wantVx;
      else m.vx += Math.sign(wantVx - m.vx) * accel;

      m.u = wrapPos(m.u + m.vx * dt, PANO_W);
      m.walkPhase += Math.abs(m.vx) * dt * 0.25;
      if (Math.abs(m.vx) > 6) m.look = m.vx > 0 ? 1 : -1;

      // 跑动中偶尔停下来驻足欢呼看一眼，增加节奏变化。
      if (active && m.role === 'follower' && Math.sin(m.walkPhase * 0.13 + m.ph) > 0.992) {
        m.pauseTimer = 0.7 + (m.ph % 1.4);
      }
    }
  }

  function drawDynamicCrowd(id, S, g, vw, oy, camx, t, opts) {
    const spec = CROWD_SPEC[id];
    if (!spec || !SA.Coal) return;
    if (!S.dynCrowd) S.dynCrowd = initDynamicCrowd(id, S);
    const pool = S.dynCrowd;
    if (!pool) return;

    depthLayer(g, S, vw, oy, camx, spec.depth, (lw, ly, lx) => {
      const hasTarget = opts && Number.isFinite(opts.playerX);
      const dt = pool.lastT < 0 ? 0 : t - pool.lastT;
      if (dt > 0.0005) {
        pool.lastT = t;
        const stepDt = Math.min(0.05, dt);
        const targetU = hasTarget ? wrapPos(lx + (opts.playerX - camx) * (lw / vw), PANO_W) : 0;
        const battleU = hasTarget ? wrapPos(lx + ((opts.battleX ?? opts.playerX) - camx) * (lw / vw), PANO_W) : 0;
        stepDynamicCrowd(pool, stepDt, targetU, battleU, hasTarget);
      } else if (pool.lastT < 0 || dt < -0.5) {
        pool.lastT = t;
      }

      const sparseQual = id === 'qual' && S.qualifying;
      for (let i = 0; i < pool.list.length; i++) {
        if (sparseQual && i % 2 === 1) continue;
        const m = pool.list[i];
        spots(m.u, lx, PANO_W, lw, 32, (x) => {
          const running = Math.abs(m.vx) > 8;
          let cheer = Math.sin(t * 0.72 + m.ph * 3) > 0.66;
          let hop = 0;
          if (m.ruralIdx >= 0 && opts?.cheerAge != null) {
            const age = opts.cheerAge - 0.25 - m.ruralIdx * 0.23;
            const cheering = age >= 0 && age < 3.8 && age % 2 < 1.5;
            if (cheering) { cheer = true; hop = Math.max(0, Math.sin(age * Math.PI * 4)) * 5; }
          }
          if (running) {
            hop = Math.abs(Math.sin(m.walkPhase)) * (m.speed > 52 ? 3.2 : 1.9);
          } else if (!hop) {
            hop = Math.round(Math.max(0, Math.sin(t * 2.3 + m.ph)) * (cheer ? 2.2 : 1.2));
          }
          const pose = running ? (Math.sin(m.walkPhase) > 0.35 ? 'wave' : 'idle')
            : cheer ? 'cheer' : (m.ph > 4.2 ? 'point' : 'idle');
          const expr = cheer ? 'happy' : 'normal';
          const viewer = dynSprite(m.ch, pose, expr, m.look, m.id);
          const top = Math.round(spec.y - hop - ly);
          g.drawImage(viewer, Math.round(x - 20), top);
          if (id === 'alley' && SA.Animals && i === pool.headOwner) {
            animalPaint(g, animal('alley:head', ['mouse', 'siam', 'soot'], 0.65), x, top + headTop(viewer), 5, t, m.look);
          }
        });
      }
    });
  }
  // 序战只依赖本文件。后续场地使用闭包中的同一批画笔，已有纹理和正在绘制的看台继续有效。
  let stages, wasteLook = 'A';
  function installStages(create) {
    stages = create({
      P, TAU, GROUND, HZ, GE, F0, TW, SKY0, bayer, hash, Pix, mk, rng, ridge, CLIMBERS,
      animal, animalPaint, headTop, skyTex, floorTex, nearTex, coalSprite, beginSky, R, blob, cloud,
      clouds, birds, depthLayer, strip, spots, smoke, panoMapped,
    });
  }
  const built = {};
  function get(id) {
    const key = id === 'forge' && SA.HomeScene ? `forge:${SA.HomeScene.weather()}` : id === 'waste' ? `waste:${wasteLook}` : id;   // 铁匠铺后院跟着院子的天气，每种天气各建一次；废土按色调
    if (!built[key]) built[key] = id === 'qual' || !NAMES[id] ? buildQual() : stages[id](wasteLook);
    if (!built[key].fx) built[key].fx = fxConfig(id, built[key]);
    return built[key];
  }
  // 画背景（天空 → 中景）：画在世界画布的视口像素里；t = 秒（场景自己的时钟，不跟战斗暂停）
  function back(id, g, vw, vh, oy, camx, t, opts, study) {
    const S = get(id);
    S.skyZoom = Math.max(0.1, Number(opts?.skyZoom) || 1);
    S.viewHeight = vh;
    S.qualifying = id === 'qual' && opts?.qualifier != null;
    const yaw = opts?.yaw != null ? opts.yaw : (opts?.face || 0);
    S.panoYaw = yaw;
    S.panoFace = ((yaw % 4) + 4) % 4;
    S.panoActive = true;
    panoMode = true;
    try {
      // 短场的天空、远岸与看台依次落在各自深度上，取当前层的透明边界，转角和投影仍由原笔执行。
      if (study?.active) {
        S.study = study;
        g = study.begin(g);
      }
      S.back(g, vw, vh, oy, camx, t, opts);
      S.study?.actors();
      drawDynamicCrowd(id, S, g, vw, oy, camx, t, opts);
      animalBack(id, S, g, vw, oy, camx, t);
      S.study?.finish();
    } finally {
      if (S.study) S.study = null;
      panoMode = false;
      S.panoActive = false;
      S.panoYaw = 0;
      S.panoFace = 0;
    }
  }
  // 地面：世界坐标里平铺（调用前已经平移到镜头）
  function floor(id, g, cam) { const f = get(id).floor; for (let x = Math.floor((cam.x - 40) / TW) * TW; x < cam.x + cam.w + 40; x += TW) g.drawImage(f, x, F0); }
  // 近景：压在车前面，画在视口像素里（vh = 视口高，底边就是画面底边）。
  // opt（目前只有废土用）：{ groundAt(x), refX } 让近景跟着起伏的地面走；{ near: false } 不画近景剪影
  function front(id, g, vw, vh, oy, camx, t, opt) {
    const S = get(id);
    if (S.qualifying) return;
    // 前排属于镜头边缘，不随地面被推到车身旁；起伏路线继续沿用逐列地面采样。
    g.save();
    if (id === 'rural') {
      const z = S.skyZoom || 1, edge = 16 / z;
      g.beginPath(); g.rect(0, vh - edge, vw, edge); g.clip();
    }
    S.front(g, vw, vh, oy, camx, t, opt);
    g.restore();
  }

  // 样机页挑色调用：废土的 A / B / C（游戏里不调用，默认 A）
  const looks = (id) => (id === 'waste' ? Object.entries(stages.WASTE).map(([k, o]) => ({ id: k, name: o.name })) : []);
  function setLook(id, k) { if (id === 'waste' && stages.WASTE[k]) wasteLook = k; }
  return { pick, get, back, floor, front, fxBack, fxFront, barriers, beginAnimals, prepareSide, prepareRural, prepareOpening, installStages, fxOn: () => fxOn, fxLevel: () => gameQuality().level, createQuality, setFx, looks, setLook, NAMES };
})();
