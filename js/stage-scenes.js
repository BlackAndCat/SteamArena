// 序战以外的场地随车间加载。通过同一套画笔访问动物与全景状态，不重建已经预热的伦敦赛场。
SA.Scenes.installStages(({
  P, TAU, GROUND, HZ, GE, F0, TW, SKY0, bayer, hash, Pix, mk, rng, ridge, CLIMBERS,
  animal, animalPaint, headTop, skyTex, floorTex, nearTex, coalSprite, beginSky, R, blob, cloud,
  clouds, birds, depthLayer, strip, spots, smoke, panoMapped,
}) => {
  // =====================================================================
  // 铁匠铺后院（序章）：就是主页面那个院子（js/home-scene.js 画的同一座铁匠铺、同一种天气）。
  // 院子的 1 个原生像素 = 世界 1 像素；院子墙根（y 272）对上中景底 GE。中景是一整圈院墙，铁匠铺和院门嵌在里面；
  // 远景是城市剪影，天空是院子的色带；地面是同一种夯土。老汤姆在门口铁砧前打铁、亲戚在旁边看（和老汤姆对打的那一关只剩亲戚）。
  // =====================================================================
  function buildForge() {
    const HS = SA.HomeScene, wk = HS.weather(), t = HS.theme(wk);
    const S = { id: 'forge', wk };
    const DY = GE - HS.BASE;   // 院子的 y + DY = 世界 y
    const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0'); return '#' + f(n >> 16) + f((n >> 8) & 255) + f(n & 255); };
    const [g0, g1, g2] = t.ground, SH = `rgba(${t.sh.join(',')})`;
    // 天空：院子的几条色带（往上一直是最顶那一色）
    const bh = HS.HOR / t.sky.length, stops = [[SKY0, t.sky[0]]];
    t.sky.forEach((c, i) => { if (i) stops.push([Math.round(DY + i * bh), c]); });
    stops.push([HZ + 160, t.sky[t.sky.length - 1]]);
    S.skyTop = t.sky[0];
    S.sky = skyTex(stops);
    // 云：晴天几朵平涂的白云，雨天一排压低的乌云；夜里、雾天没有
    const flatCloud = (w, c0, c1) => { const [c, x] = mk(w, 12); const r = (a, b, ww, hh, col) => { x.fillStyle = col; x.fillRect(Math.round(a), Math.round(b), Math.round(ww), Math.round(hh)); };
      r(0, 6, w, 5, c0); r(5, 3, w * 0.45, 3, c0); r(w * 0.4, 0, w * 0.34, 6, c0); r(2, 11, w - 4, 1, c1); return c; };
    S.clouds = t.rain ? [0, 1, 2, 3, 4].map(i => ({ img: flatCloud(260 + i * 30, t.cloud[1], shade(t.cloud[1], 0.8)), x: i * 330, y: DY + 18 + (i % 2) * 14, v: 6 + i, par: 0.02 }))
      : t.cloud ? [0, 1, 2].map(i => ({ img: flatCloud(52 + i * 14, t.cloud[0], t.cloud[1]), x: i * 520, y: DY + 14 + (i % 3) * 22, v: 3 + i * 0.8, par: 0.02 })) : [];
    // 远景：城市剪影（最低对比），亮窗排成行
    {
      const y0 = 380, p = Pix(TW, F0 - y0, true), r = rng(5), far = t.far[0], win = t.far[1], chim = [];
      for (let x = 0; x < TW;) {
        const w = 20 + Math.floor(r() * 30), top = 30 + Math.floor(r() * 40);
        p.rect(x, top, w, F0 - y0 - top, far);
        if (win) for (let wy = top + 5; wy < 110; wy += 9) for (let wx = x + 3; wx < x + w - 4; wx += 7) if (r() < 0.22) p.rect(wx, wy, 2, 3, win);
        if (r() < 0.3) { const cx = x + 3 + Math.floor(r() * (w - 8)); p.rect(cx, top - 26, 5, 26, far); chim.push([cx + 2, y0 + top - 28]); }
        x += w + (r() < 0.25 ? 8 : 0);
      }
      p.rect(640, 4, 12, 120, far); p.rect(638, 0, 16, 5, far); p.rect(642, -8, 8, 8, far); p.rect(643, 10, 6, 6, win || t.sky[3]);   // 钟塔
      p.rect(1000, 10, 10, 120, far); for (let k = 0; k < 24; k++) p.rect(1005 - k / 5, -14 + k, 1 + (k / 5) * 2, 1, far);   // 教堂尖塔
      S.far = p.done(); S.farY = y0; S.farChim = chim.slice(0, 4);
    }
    // 中景：一整圈院墙；铁匠铺（院子里那座，只要建筑层）嵌在 X0，院门在它右边；墙根前一条夯土
    {
      const y0 = 190, MW = TW * 2, X0 = 300, [c, g] = mk(MW, F0 - y0), ty = (hy) => hy + DY - y0;   // 院子 y → 纹理 y
      const R2 = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
      g.drawImage(HS.yardWall(wk, MW), 0, ty(222));
      g.clearRect(X0 + HS.L.gate[0], ty(222), HS.L.gate[1] - HS.L.gate[0], 50);
      R2(0, ty(HS.BASE), MW, F0 - GE, g0); R2(0, ty(HS.BASE), MW, 2, g1);
      if (t.spill) { g.fillStyle = `rgba(255,176,80,${t.spill})`; g.fillRect(X0 + 150, ty(HS.BASE) + 2, 90, F0 - GE - 2); }
      g.drawImage(HS.layer(wk, { build: true }), X0, ty(0));
      // 院墙边的两只木桶、一座煤气路灯（亮不亮看天气）
      for (const bx of [980, 1002]) { R2(bx, ty(252), 18, 22, t.wood[1]); R2(bx, ty(252), 18, 1, t.wood[0]); R2(bx, ty(258), 18, 2, t.iron[2]); R2(bx, ty(268), 18, 2, t.iron[2]); R2(bx + 1, ty(274), 16, 2, SH); }
      const lx = 1500; R2(lx, ty(196), 3, 80, t.iron[2]); R2(lx - 5, ty(194), 13, 3, t.iron[2]); R2(lx - 3, ty(182), 9, 12, t.iron[2]); R2(lx - 2, ty(184), 7, 8, t.lit ? '#ffd070' : t.iron[1]); R2(lx - 3, ty(276), 9, 2, SH);
      S.lamp = t.lit ? [lx - 2, y0 + ty(184)] : null;
      // 铁砧：门左边、墙根前一点点（老汤姆就在这儿打铁）
      const ax = X0 + 112, ay = F0 - y0 - 3;
      R2(ax - 10, ay - 1, 36, 3, SH);
      R2(ax, ay - 9, 12, 9, t.wood[1]); R2(ax - 1, ay - 9, 14, 1, t.wood[0]);
      R2(ax - 4, ay - 16, 22, 5, t.iron[2]); R2(ax - 8, ay - 16, 6, 3, t.iron[2]); R2(ax + 2, ay - 11, 10, 2, t.iron[1]); R2(ax - 4, ay - 16, 22, 1, t.iron[0]);
      S.anvil = [ax + 6, y0 + ay - 17];
      S.hearth = [X0 + HS.L.hearth[0], HS.L.hearth[1] + DY, HS.L.hearth[2] - HS.L.hearth[0], HS.L.hearth[3] - HS.L.hearth[1]];
      S.chimney = [X0 + (HS.L.chimney[0] + HS.L.chimney[2]) / 2, HS.L.chimney[1] + DY - 6];
      S.houseX = X0;
      S.mid = c; S.midY = y0;
    }
    // 地面（世界坐标 1:1）：院子那种平的夯土，稀疏石子；雨天几个映着天色的水洼
    const G = [shade(g1, 0.7), g1, g0, g2, shade(g2, 1.12)];
    S.floor = floorTex(G, (p, x, y) => {
      const d = y + F0, k = d - GROUND;
      if (d < GROUND) return g0;
      return k < 2 ? G[3] : k < 4 ? G[2] : (k - 8) % 14 === 0 && hash(x >> 3, k) < 0.6 ? G[0] : G[1];
    }, [], (p, r, Y) => {
      for (let i = 0; i < 90; i++) { const x = r() * TW, y = Y(556 + r() * 88), w = 1 + Math.floor(r() * 3); p.rect(x, y, w + 1, 1, g1); p.rect(x, y - 1, w, 1, g2); }
      if (t.rain) for (const px of [200, 640, 1010]) { const py = Y(600 + (px % 3) * 12); p.disc(px, py, 30, t.water, 3); p.rect(px - 14, py, 14, 1, t.sky[3]); }
    });
    // 近景：废料堆、半埋的车轮和齿轮剪影（地面最暗色），顶边描一道受光
    S.near = nearTex(1680, 64, (p, r) => {
      const N = shade(g1, 0.45);
      const heap = (cx, w, hh) => { for (let k = -w; k <= w; k++) { const tt = Math.round(hh * (1 - (k / w) ** 2) + (hash(cx + k, 1) - 0.5) * 3); p.rect(cx + k, 64 - tt, 1, tt, N); } };
      heap(140, 90, 30); heap(760, 70, 22); heap(1300, 110, 34);
      p.disc(120, 32, 18, (x, y, a, b) => (Math.hypot(a, b) > 0.7 || Math.abs(a) < 0.12 || Math.abs(b) < 0.12 ? N : null));
      p.disc(500, 58, 26, (x, y, a, b) => { const rr = Math.hypot(a, b), an = Math.atan2(b, a); return rr > 0.78 && Math.abs(((an / (TAU / 12)) % 1 + 1) % 1 - 0.5) > 0.22 ? null : rr < 0.3 && rr > 0.15 ? null : N; });
      for (let k = 0; k < 30; k++) { const x = Math.floor(r() * 1680), hh = 5 + Math.floor(r() * 9); p.line(x, 64, x + (r() - 0.5) * 6, 64 - hh, N); }
    }, [g1, shade(g1, 0.7)]);
    // ---- 每帧 ----
    const tom = (pose) => coalSprite(SA.Config.text("home_8a44e806c998"), pose, 'normal', 1), uncle = (pose, expr = 'normal') => coalSprite(SA.Config.text("home_d095d42ab435"), pose, expr, -1);
    // 雨天 / 夜里人回屋（和主页面同一套：home-scene.js 的 indoor / inside）：老汤姆在门里打铁，亲戚雨天站门口雨棚下、夜里在窗后打盹。
    // 屋里 / 门口的人和铁匠铺同一个比例（scene 尺寸），套上天气的轮廓光
    const IN = HS.indoor(wk), homeCache = {};
    const homeCoal = (name, pose, expr, look) => { const k = `${name}|${pose}|${expr}|${look}`; return homeCache[k] || (homeCache[k] = HS.lift(SA.Coal.draw(SA.Coal.byName[name], { size: 'scene', pose, expr, look }), wk)); };
    S.back = (g, vw, vh, oy, camx, tt, opts) => {
      const { skyW, skyY } = beginSky(g, S, vw, vh, oy);
      if (t.stars) for (let i = 0; i < 40; i++) { const x = Math.round(hash(i, 1) * skyW), y = Math.round(-300 + hash(i, 2) * (DY + 150 + 300) - skyY); if (Math.sin(tt * (1 + hash(i, 3) * 2) + i) > -0.4) R(g, x, y, 1, 1, i % 3 ? '#6a7498' : '#e8ecf8'); }
      if (t.orb) { const [ox, oyy, r, col, ring] = t.orb, x = Math.round((ox < 320 ? skyW * 0.12 : skyW * 0.86) - (S.panoYaw || 0) * skyW), y = Math.round(oyy + DY - skyY); if (x > -160 && x < skyW + 160) { if (ring) blob(g, x, y, r + 3, ring); blob(g, x, y, r, col); } }
      clouds(g, S, skyW, skyY, camx, tt);
      if (wk === 'sun') birds(g, skyW, skyY, tt, DY + 40, 38, t.iron[2]);
      g.restore();
      depthLayer(g, S, vw, oy, camx, 0.05, (vw, oy, lx, bottom) => {
        strip(g, S.far, S.farY, lx, vw, oy, bottom);
        for (const [u, y] of S.farChim) spots(u, lx, TW, vw, 60, (x) => smoke(g, x, y - oy, tt, u, [t.smoke, t.smoke], 0.6, 50, 20));
      });
      depthLayer(g, S, vw, oy, camx, 0.45, (vw, oy, lx, bottom) => {
        strip(g, S.mid, S.midY, lx, vw, oy, bottom);
        const rot = lx, MW = S.panoActive ? TW * 4 : S.mid.width, strike = (tt % 0.9) / 0.9;
        // 炉口的火（和主页面同一种画法）
        spots(S.hearth[0], rot, MW, vw, 120, (x) => {
          const [, hy, hw, hh] = S.hearth, y = hy - oy, f = Math.floor(tt * 10);
          for (let i = 0; i < hw; i++) { const h1 = 4 + Math.floor(hash(i, f) * 6 + Math.sin(i * 0.7 + tt * 5) * 1.5); for (let k = 0; k < Math.min(hh, h1); k++) R(g, x + i, y + hh - 1 - k, 1, 1, k < 2 ? '#b8391b' : k < h1 - 2 ? '#ef7a21' : '#ffd166'); }
          R(g, x, y + hh - 2, hw, 2, '#ffd166');
        });
        spots(S.chimney[0], rot, MW, vw, 120, (x) => smoke(g, x, S.chimney[1] - oy, tt, 3, [t.smoke, t.smoke], 1.2, t.rain ? 40 : 90, t.rain ? 60 : 40));
        if (S.lamp) spots(S.lamp[0], rot, MW, vw, 40, (x) => { R(g, x + 2, S.lamp[1] + 2 - oy, 3, 4 + (Math.sin(tt * 11) > 0 ? 1 : 0), '#fff1b8'); g.globalAlpha = 0.1; blob(g, x + 3, S.lamp[1] + 4 - oy, 22, '#ffc060'); g.globalAlpha = 1; });
        // 老汤姆打铁 + 远房亲戚（和老汤姆对打的那一关，他在对面车里，这里只剩亲戚）；脚下平涂影子
        const tomHere = !(opts && opts.storyKey === '0,2');
        if (IN) spots(S.houseX, rot, MW, vw, 460, (x) => {
          const oy2 = DY - oy, relAt = IN.rel;
          HS.inside(g, wk, { forge: tomHere ? homeCoal(SA.Config.text("home_8a44e806c998"), strike < 0.55 ? 'cheer' : 'point', 'normal', 1) : null, window: relAt === 'window' ? homeCoal(SA.Config.text("home_d095d42ab435"), 'idle', 'sleepy', 1) : null }, tt, x, oy2);
          if (tomHere && strike > 0.55 && strike < 0.8) { const [ax, ay] = HS.SPOT.anvil; for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * 0.4, k = (strike - 0.55) / 0.25, d = 2 + k * (8 + (i % 3) * 4); R(g, x + ax + 8 + Math.cos(a) * d, oy2 + ay - 4 + Math.sin(a) * d + k * k * 5, 1, 1, k < 0.5 ? P.fire[3] : P.fire[2]); } }
          if (relAt === 'step') { const cheer = !tomHere && Math.floor(tt / 1.6) % 3 === 0; g.drawImage(homeCoal(SA.Config.text("home_d095d42ab435"), cheer ? 'cheer' : Math.floor(tt / 5) % 4 === 3 ? 'salute' : 'idle', cheer ? 'happy' : 'normal', 1), Math.round(x + HS.SPOT.step.x - 28), Math.round(oy2 + HS.SPOT.step.feet - 46)); }
          if (relAt === 'window') for (let i = 0; i < 3; i++) { const f = (tt * 0.4 + i / 3) % 1; g.globalAlpha = 1 - f; R(g, x + HS.L.window[2] + 3 + f * 10 + i, oy2 + HS.L.window[1] + 4 - f * 16 - i * 4, 3 + i, 1, '#e4e0d6'); } g.globalAlpha = 1;   // 窗边飘出的 z
        });
        if (!IN) spots(S.anvil[0], rot, MW, vw, 80, (x) => {
          const ay = S.anvil[1] - oy, foot = ay + 17 - 34;
          g.fillStyle = SH;
          if (tomHere) g.fillRect(Math.round(x - 36), Math.round(ay + 15), 26, 2);
          g.fillRect(Math.round(x + 12), Math.round(ay + 15), 26, 2);
          if (tomHere) {
            const up = strike < 0.55;
            g.drawImage(tom(up ? 'cheer' : 'hold'), x - 42, foot + (up ? 0 : 1));
            if (strike > 0.55 && strike < 0.8) for (let i = 0; i < 9; i++) { const a = -Math.PI / 2 + (i - 4) * 0.33, k = (strike - 0.55) / 0.25, d = 3 + k * (10 + (i % 3) * 5); R(g, x + Math.cos(a) * d, ay + Math.sin(a) * d + k * k * 6, 1, 1, k < 0.5 ? P.fire[3] : P.fire[2]); }
          }
          const cheer = !tomHere && Math.floor(tt / 1.6) % 3 === 0, bob = Math.floor(tt * 2) % 2;
          g.drawImage(uncle(cheer ? 'cheer' : Math.floor(tt / 5) % 4 === 3 ? 'salute' : 'idle', cheer ? 'happy' : 'normal'), x + 6, foot - bob);
        });
      });
      // 雾：几条横雾慢慢飘（不跟镜头，像空气）
      if (t.fog) [[DY + 96, 14, 0.18, 4], [DY + 138, 18, 0.18, -3], [DY + 182, 14, 0.2, 5], [DY + 226, 20, 0.24, -4], [DY + 262, 16, 0.28, 3]].forEach(([y, hh, a, sp], i) => {
        g.fillStyle = `rgba(228,229,230,${a})`;
        const len = 420 + i * 60, period = len + 240, off = ((tt * sp * 6) % period + period) % period;
        for (let x = -period + off; x < vw; x += period) { g.fillRect(Math.round(x), Math.round(y - oy), len, hh); g.fillRect(Math.round(x) + 12, Math.round(y - oy) - 2, len - 24, 2); g.fillRect(Math.round(x) + 12, Math.round(y - oy) + hh, len - 24, 2); }
      });
      // 雨丝：1 像素宽、2:1 斜率（画在背景上，不挡车）
      if (t.rain) {
        g.fillStyle = 'rgba(196,212,232,.45)';
        const Pp = vh + 20, Q = vw + 60, f = Math.floor(tt * 12);
        for (let i = 0; i < 160; i++) { const u = (hash(i, 2) * Pp + f * 9) % Pp, y = u - 10, x = ((hash(i, 1) * Q - u / 2) % Q + Q) % Q - 30; for (let k = 0; k < 8; k++) g.fillRect(Math.round(x - (k >> 1)), Math.round(y + k), 1, 1); }
      }
    };
    S.front = (g, vw, vh, oy, camx, tt) => {
      // 已移除前景遮挡剪影，仅保留极小飘浮火星氛围。
      if (t.rain || t.fog) return;
      // 空气里飘的火星（从炉子那边来，很小）
      for (let i = 0; i < 8; i++) {
        const f = (tt * (0.06 + (i % 5) * 0.012) + i * 0.137) % 1, x = ((i * 211 + tt * 12 - camx * 1.2) % (vw + 80) + vw + 80) % (vw + 80) - 40 + Math.sin(tt * 1.7 + i) * 10;
        g.globalAlpha = f < 0.1 ? f * 10 : f > 0.8 ? (1 - f) * 5 : 1;
        R(g, x, vh - f * vh * 0.85, 1, 1, i % 3 ? P.fire[2] : P.fire[3]);
      }
      g.globalAlpha = 1;
    };
    return S;
  }

  // =====================================================================
  // 野地：阴天傍晚的荒原。远山、山头上转着的风车、高架桥上开过的蒸汽火车；中景是干砌石墙、电报线杆、歪脖子山楂树；
  // 近景是随风摆动的长草、蓟、栅栏桩，草籽飘过
  // =====================================================================
  function buildWild() {
    const S = { id: 'wild' };
    const C = {
      sky: [[SKY0, '#222a32'], [60, '#28313a'], [190, '#36404a'], [280, '#465052'], [340, '#585e56'], [390, '#6a6a56'], [430, '#787258'], [HZ + 160, '#787258']],
      hill1: '#4a525a', hill1D: '#444c54', hill2: '#3a4640', hill2D: '#34403a',
      field: ['#2a3526', '#313d2a', '#3a4830', '#4c5838'], stone: ['#2e302c', '#3c3e38', '#4c4e46', '#5a5c52'], wood: ['#221c16', '#2e261e', '#3c3226'],
      gorse: ['#1e2618', '#2a3420', '#6a6a3a'], near: '#0f130f', rim: '#2a3326',
      gnd: ['#1c1a14', '#262219', '#30291e', '#3a3226', '#4a4030'],
    };
    C.rim = ['#3e4a36', '#1e2a1c'];
    S.skyTop = C.sky[0][1];
    S.sky = skyTex(C.sky);
    S.clouds = [0, 1, 2, 3, 4].map(i => ({ img: cloud(220 + (i % 3) * 70, 44 + (i % 2) * 16, ['#3c464e', '#4c5456', '#76705c'], 31 + i), x: i * 380, y: 40 + (i % 3) * 70, v: 5 + (i % 3) * 2.5, par: 0.015 }));
    // 远景：两道远山 + 高架桥 + 山头风车塔
    {
      const y0 = 300, p = Pix(TW, F0 - y0, true);
      for (let x = 0; x < TW; x++) {
        const a = Math.round(ridge(x, 70, [[18, 1], [9, 3], [4, 7]], 1.3)), b = Math.round(ridge(x, 98, [[14, 2], [6, 5], [3, 11]], 2.9));
        for (let y = a; y < F0 - y0; y++) p.put(x, y, y < b ? (y - a < 2 ? '#5a6064' : C.hill1) : y - b < 2 ? '#48544a' : C.hill2);
      }
      // 高架桥：一排拱，桥面在 y0 + 88
      const vx0 = 120, vx1 = 620, deck = 88;
      for (let x = vx0; x < vx1; x++) {
        p.rect(x, deck, 1, 4, C.hill2D);
        const k = (x - vx0) % 36, pier = k < 6, crown = 6 + (15 - Math.sqrt(Math.max(0, 225 - (k - 21) ** 2)));   // 拱顶离桥面 6px，两边往下落
        for (let y = deck + 4; y < F0 - y0; y++) if (pier || y - deck - 4 < crown) p.put(x, y, C.hill2D);
      }
      S.viaduct = [vx0, vx1, y0 + deck];
      // 风车塔（叶片动效另画）
      const wx = 900, wy = Math.round(ridge(wx, 70, [[18, 1], [9, 3], [4, 7]], 1.3));
      for (let k = 0; k < 34; k++) p.rect(wx - 4 - k / 6, wy - 34 + k, 8 + k / 3, 1, C.hill2D);   // 上窄下宽的塔身
      p.rect(wx - 5, wy - 38, 10, 5, C.hill2D);
      S.mill = [wx, y0 + wy - 34];
      S.far = p.done(); S.farY = y0;
    }
    // 中远景：近一点的缓坡、树篱、石头农舍（冒烟）、草垛、零星的树
    {
      const y0 = 400, p = Pix(TW, F0 - y0, true), r = rng(3);
      for (let x = 0; x < TW; x++) {
        const top = Math.round(ridge(x, 42, [[10, 2], [5, 5]], 4.1));
        for (let y = top; y < F0 - y0; y++) p.put(x, y, y - top < 2 ? C.field[3] : y - top < 8 ? (bayer(x, y) < 0.5 ? C.field[2] : C.field[1]) : C.field[1]);   // 坡顶被夕阳照亮
        if (x % 3 === 0 && hash(x, 7) < 0.9) { const hy = top + 18 + Math.round(Math.sin(x / 60) * 6); p.rect(x, hy, 3, 3, C.field[0]); }   // 树篱线
      }
      const tree = (tx, ty, rr) => { p.rect(tx - 1, ty, 3, rr + 4, C.wood[0]); p.disc(tx, ty, rr, (x, y, a, b) => (b < -0.3 && a < 0 && bayer(x, y) < 0.5 ? C.field[2] : C.field[0])); };
      for (let i = 0; i < 9; i++) { const tx = Math.floor(r() * TW); tree(tx, Math.round(ridge(tx, 42, [[10, 2], [5, 5]], 4.1)) - 8, 6 + Math.floor(r() * 5)); }
      // 石头农舍：墙 + 石板屋顶 + 烟囱 + 亮窗
      const hx = 460, hy = Math.round(ridge(hx, 42, [[10, 2], [5, 5]], 4.1));
      p.rect(hx, hy - 20, 44, 26, C.stone[1]); for (let k = 0; k < 44; k++) p.rect(hx + k, hy - 20 - Math.floor(12 - Math.abs(k - 22) * 0.55), 1, Math.floor(12 - Math.abs(k - 22) * 0.55) + 1, C.stone[0]);
      p.rect(hx + 32, hy - 36, 5, 10, C.stone[0]); p.rect(hx + 8, hy - 12, 6, 6, '#8a6a3a'); p.rect(hx + 22, hy - 12, 8, 18, C.wood[0]);
      S.cottage = [hx + 34, y0 + hy - 37, hx + 8, y0 + hy - 12];
      // 草垛
      for (const sx of [180, 780, 1040]) { const sy = Math.round(ridge(sx, 42, [[10, 2], [5, 5]], 4.1)) + 6; p.disc(sx, sy, 10, (x, y, a, b) => (b < -0.2 && a < 0.2 ? '#4a4630' : '#3a3726'), 9); p.rect(sx - 10, sy, 21, 4, '#34321f'); }
      S.mid2 = p.done(); S.mid2Y = y0;
    }
    // 中景：干砌石墙 + 电报线杆 + 山楂树 + 荆豆丛 + 路牌 + 立石
    {
      const y0 = 300, p = Pix(TW, F0 - y0, true), r = rng(17), Y = (wy) => wy - y0;
      // 背后的荒草坡（整圈连续）
      for (let x = 0; x < TW; x++) { const top = Y(488) + Math.round(ridge(x, 0, [[6, 3], [3, 8]], 0.7)); for (let y = top; y < F0 - y0; y++) p.put(x, y, y - top < 1 ? C.field[3] : bayer(x, y) < 0.35 ? C.field[1] : C.field[2]); }
      // 干砌石墙：一块块圆角石头
      for (let x = 0; x < TW; x += 9) for (let row = 0; row < 4; row++) {
        if ((x > 540 && x < 620 && row > 1)) continue;   // 豁口
        const sx = x + (row % 2) * 4 + Math.floor(hash(x, row) * 3), sy = Y(GE) - 8 - row * 7, sw = 8 + Math.floor(hash(x, row + 9) * 3);
        p.rect(sx, sy, sw, 6, C.stone[1]); p.rect(sx, sy, sw, 1, C.stone[2]); p.rect(sx, sy, 1, 6, C.stone[2]); p.put(sx, sy, C.stone[0]); p.put(sx + sw - 1, sy + 5, C.stone[0]);
        p.rect(sx, sy + 6, sw, 1, C.stone[0]);
      }
      p.rect(0, Y(GE), TW, F0 - GE, C.gnd[1]);
      // 电报线杆（线另画，好让它随风轻晃）
      S.poles = [];
      for (let x = 80; x < TW; x += 312) { p.rect(x, Y(356), 3, Y(GE) - Y(356), C.wood[1]); p.rect(x, Y(356), 1, Y(GE) - Y(356), C.wood[2]); p.rect(x - 9, Y(362), 21, 2, C.wood[1]); p.rect(x - 7, Y(374), 17, 2, C.wood[1]); for (const k of [-8, -2, 5, 11]) p.put(x + k, Y(361), C.stone[3]); S.poles.push(x + 1); }
      // 山楂树：被风吹歪的树干 + 一侧茂密的树冠
      const tx = 610;
      p.line(tx, Y(GE), tx + 8, Y(470), C.wood[1], 5); p.line(tx + 8, Y(470), tx + 30, Y(420), C.wood[1], 4); p.line(tx + 14, Y(456), tx - 10, Y(430), C.wood[1], 3); p.line(tx + 26, Y(428), tx + 56, Y(410), C.wood[0], 2);
      for (let i = 0; i < 26; i++) { const cx = tx + 12 + r() * 60, cy = Y(412) + r() * 30 - (cx - tx) * 0.1; p.disc(cx, cy, 6 + r() * 6, (x, y, a, b) => (b < -0.2 && a < 0.2 && bayer(x, y) < 0.6 ? C.gorse[1] : C.gorse[0]), 5 + r() * 3); }
      S.tree = [tx + 40, y0 + Y(414)];
      // 荆豆丛（黄花点）
      for (const gx of [220, 420, 980, 1150]) { for (let i = 0; i < 6; i++) p.disc(gx + (i - 2.5) * 8 + r() * 4, Y(GE) - 6 - r() * 6, 7, (x, y, a, b) => (b < -0.3 && bayer(x, y) < 0.5 ? C.gorse[1] : C.gorse[0]), 6); for (let i = 0; i < 12; i++) p.put(gx - 20 + r() * 44, Y(GE) - 4 - r() * 14, C.gorse[2]); }
      // 路牌 + 立石
      p.rect(870, Y(486), 3, 52, C.wood[1]); p.rect(858, Y(488), 26, 7, C.wood[2]); p.rect(880, Y(489), 6, 5, C.wood[2]); p.rect(862, Y(499), 20, 6, C.wood[1]); p.rect(856, Y(500), 6, 4, C.wood[1]);
      p.disc(1060, Y(GE) - 20, 9, (x, y, a) => (a < -0.3 ? C.stone[2] : C.stone[1]), 22); p.rect(1051, Y(GE) - 4, 19, 4, C.stone[0]);
      // 翻倒的车轮
      p.disc(330, Y(GE) - 6, 12, (x, y, a, b) => { const rr = Math.hypot(a, b); return rr > 0.75 || rr < 0.2 || Math.abs(a) < 0.1 || Math.abs(b) < 0.1 ? C.wood[1] : null; }, 5);
      S.mid = p.done(); S.midY = y0;
      // 电报线一跨（杆距 312）：两根下垂的线，按风摆幅画 6 帧
      S.wires = [0, 1, 2, 3, 4, 5].map(f => {
        const q = Pix(314, 44), sway = (f / 5 * 2 - 1) * 1.5;
        for (const [wy, sag] of [[5, 14], [17, 17]]) for (let k = 0; k <= 312; k++) q.put(k, Math.round(wy + Math.sin(k / 312 * Math.PI) * (sag + sway)), '#1a1c1a');
        return q.done();
      });
      S.tufts = []; for (let i = 0; i < 70; i++) S.tufts.push([Math.floor(hash(i, 4) * TW), Math.floor(hash(i, 5) * 4) + 3]);
    }
    S.floor = floorTex(C.gnd, (p, x, y) => {
      const d = y + F0;
      if (d < GROUND - 26) { const k = (d - F0) / (GROUND - 26 - F0); return bayer(x, y) < 0.15 + k * 0.35 ? C.field[0] : C.field[1]; }
      if (d < GROUND) { const k = (d - (GROUND - 26)) / 26; return bayer(x, y) < k ? C.gnd[3] : C.gnd[2]; }
      return null;
    }, [['#141210', 0.04]], (p, r, Y) => {
      // 草地：一簇簇亮一点的草、零星的蓟花和金雀花；下面一条土路（两道车辙、积水、石子）
      for (let i = 0; i < 520; i++) { const x = Math.floor(r() * TW), y = Math.floor(Y(556 + r() * 62)), c = r() < 0.5 ? C.field[2] : C.field[3]; p.put(x, y, c); p.put(x - 1, y - 1, c); p.put(x + 1, y - 1, c); if (r() < 0.4) p.put(x, y - 2, c); }
      for (let i = 0; i < 50; i++) { const x = r() * TW, y = Y(560 + r() * 56), c = r() < 0.5 ? '#5e4a5e' : '#6e6a3a'; p.put(x, y + 1, C.field[3]); p.rect(x - 1, y - 1, 2, 2, c); }
      for (let x = 0; x < TW; x++) { p.put(x, Y(GROUND - 26), C.field[0]); if (hash(x >> 2, 3) < 0.85) p.put(x, Y(GROUND - 17), C.gnd[1]); if (hash(x >> 2, 5) < 0.85) p.put(x, Y(GROUND - 7), C.gnd[1]); }
      for (const px of [300, 820]) { p.rect(px, Y(GROUND - 19), 38, 3, '#3a4146'); p.rect(px + 4, Y(GROUND - 19), 12, 1, '#575e5c'); }
      for (let i = 0; i < 40; i++) { const x = r() * TW, y = Y(GROUND - 24 + r() * 22); p.rect(x, y, 2, 1, C.gnd[4]); }
    });
    S.near = nearTex(1520, 64, (p, r) => {
      // 栅栏桩 + 带刺铁丝、一块大圆石
      for (const fx of [200, 520, 1100]) { p.rect(fx, 8, 6, 56, C.near); p.rect(fx - 1, 6, 8, 3, C.near); }
      p.line(200, 18, 520, 22, C.near); p.line(200, 32, 520, 36, C.near);
      p.disc(820, 60, 40, C.near, 22);
    }, C.rim);
    // 近景的长草：固定位置、按时间摆（离画面近，摆幅大）
    // 近景的长草：12 帧一个循环（4 秒），每根草按自己的相位摆，帧里预先画好
    S.grass = []; { const r = rng(77); for (let i = 0; i < 90; i++) S.grass.push([r() * 1520, 12 + r() * 28, r() < 0.12 ? 'thistle' : r() < 0.3 ? 'reed' : 'blade', r() * TAU]); }
    S.grassFrames = Array.from({ length: 12 }, (_, f) => {
      const q = Pix(1520, 72, true), a = f / 12 * TAU, wind = Math.sin(a) * 0.6 + Math.sin(2 * a + 1) * 0.25, H0 = 71;
      for (const [u, hh, kind, ph] of S.grass) {
        const bend = (wind + Math.sin(a + ph) * 0.15) * hh * 0.35;
        for (let k = 0; k < hh; k++) { const ff = k / hh, x = u + bend * ff * ff; q.rect(Math.round(x), H0 - k, kind === 'reed' ? 2 : 1, 1, C.near); if (kind === 'blade' && k < hh * 0.6) q.put(Math.round(u + 3 + bend * 0.8 * ff * ff), H0 - k, C.near); }
        const tx = u + bend;
        if (kind === 'thistle') { q.disc(tx, H0 - hh - 2, 3, C.near); q.rect(Math.round(tx) - 2, H0 - hh - 6, 5, 2, '#3a2e3a'); }
        if (kind === 'reed') q.rect(Math.round(tx) - 1, H0 - hh - 6, 3, 7, C.near);
      }
      return q.done();
    });
    // ---- 每帧 ----
    S.back = (g, vw, vh, oy, camx, t) => {
      const { skyW, skyY } = beginSky(g, S, vw, vh, oy);
      // 云后的淡太阳
      const sx = Math.round(skyW * 0.72 - (S.panoYaw || 0) * skyW), sy = Math.round(318 - skyY);
      if (sx > -260 && sx < skyW + 260) {
        g.globalAlpha = 0.1; blob(g, sx, sy, 70, '#9a8e66'); blob(g, sx, sy, 44, '#9a8e66'); g.globalAlpha = 1; blob(g, sx, sy, 18, '#b0a070');
        // 从云缝里斜着漏下来的几道光，慢慢变强变弱
        for (let i = 0; i < 4; i++) {
          const a = 0.035 + 0.025 * Math.sin(t * 0.3 + i * 1.7), x0 = sx - 180 + i * 70;
          g.globalAlpha = Math.max(0, a); g.fillStyle = '#b0a070';
          for (let y = -150; y < 180; y += 2) { const k = (y + 150) / 330, l = x0 + (-170 + i * 30) * k, r = x0 + 26 + (-146 + i * 30) * k; g.fillRect(Math.round(l), sy + y, Math.round(r - l), 2); }   // 按 2px 一行画，不做抗锯齿的斜边
        }
        g.globalAlpha = 1;
      }
      clouds(g, S, skyW, skyY, camx, t);
      birds(g, skyW, skyY, t + 11, 170, 46, '#23282a', -1);
      g.restore();
      depthLayer(g, S, vw, oy, camx, 0.04, (vw, oy, lx, bottom) => {
        strip(g, S.far, S.farY, lx, vw, oy, bottom);
        const rF = lx;
        // 风车叶片：四片十字，一直在转
        spots(S.mill[0], rF, S.panoActive ? TW * 4 : TW, vw, 40, (x) => {
          const y = S.mill[1] - oy, a = t * 0.9;
          for (let k = 0; k < 4; k++) { const b = a + k * Math.PI / 2; for (let d = 2; d < 24; d++) { const px = x + Math.cos(b) * d, py = y + Math.sin(b) * d; R(g, px, py, 1, 1, C.hill2D); if (d > 8) R(g, px - Math.sin(b) * 2, py + Math.cos(b) * 2, 1, 1, C.hill2D); } }
          R(g, x - 1, y - 1, 3, 3, C.hill2D);
        });
        // 高架桥上的火车：每 40 秒开过一趟（车头 + 煤水车 + 四节车厢），后面拖一串白烟
        const [v0, v1, vy] = S.viaduct, span = v1 - v0 + 200, pos = (t * 28) % (span * 2.2) - 100;
        if (pos < span) spots(v0 + pos, rF, TW, vw, 200, (x) => {
          const y = vy - oy;
          for (let k = 0; k < 6; k++) { const cx = x - k * 17; if (cx < 0 && cx < -20) continue; R(g, cx - 14, y - 9, k ? 15 : 14, k ? 8 : 9, C.hill2D); if (k === 0) { R(g, cx - 4, y - 14, 3, 5, C.hill2D); R(g, cx - 14, y - 12, 5, 3, C.hill2D); } }
          for (let i = 0; i < 8; i++) { const f = i / 8, px = x - 2 - i * 9 - ((t * 20) % 9), py = y - 16 - f * 10 - Math.sin(i + t) * 1.5; g.globalAlpha = 0.55 * (1 - f); blob(g, px, py, 3 + f * 5, '#6e706a'); }
          g.globalAlpha = 1;
        });
      });
      depthLayer(g, S, vw, oy, camx, 0.15, (vw, oy, lx, bottom) => {
        strip(g, S.mid2, S.mid2Y, lx, vw, oy, bottom);
        const cPer = S.panoActive ? TW * 4 : TW;
        spots(S.cottage[0], lx, cPer, vw, 60, (x) => smoke(g, x, S.cottage[1] - oy, t, 5, ['#4a5050', '#5c6260'], 0.7, 60, 40));
        spots(S.cottage[2], lx, cPer, vw, 10, (x) => { if (Math.sin(t * 0.7) > -0.8) R(g, x, S.cottage[3] - oy, 6, 6, '#a07a40'); });
      });
      depthLayer(g, S, vw, oy, camx, 0.45, (vw, oy, lx, bottom) => {
        strip(g, S.mid, S.midY, lx, vw, oy, bottom);
        const rM = lx, sway = Math.sin(t * 0.8) * 1.5;
        // 电报线：两根杆之间下垂的弧，随风轻轻晃（6 帧预先画好）
        const wire = S.wires[Math.floor((Math.sin(t * 0.8) + 1) / 2 * 5.99)];
        for (const a of S.poles) spots(a, rM, TW, vw, 330, (x) => g.drawImage(wire, x, 356 - oy));
        // 墙头的草丛随风摆
        g.fillStyle = C.field[3];
        for (const [u, hh] of S.tufts) spots(u, rM, TW, vw, 10, (x) => { const s = Math.round(Math.sin(t * 2 + u) * 1.2 + sway * 0.5); g.fillRect(x + s, GE - 30 - hh - oy, 1, hh); g.fillRect(x + s + 2, GE - 29 - hh - oy, 1, hh - 1); });
        // 山楂树冠飘几片叶子
        spots(S.tree[0], rM, TW, vw, 200, (x) => { for (let i = 0; i < 4; i++) { const f = (t * 0.2 + i / 4) % 1; R(g, x + f * 160 + Math.sin(f * 12 + i) * 6, S.tree[1] - oy + f * 110 + i * 5, 2, 1, i % 2 ? C.gorse[1] : '#4a4a30'); } });
      });
    };
    S.front = (g, vw, vh, oy, camx, t) => {
      // 已移除前景草丛与栅栏桩遮挡，仅保留极细微飘过草籽。
      for (let i = 0; i < 10; i++) {
        const span = vw + 100, x = ((i * 173 + t * (18 + i * 2) - camx * 1.1) % span + span) % span - 50, y = vh * (0.25 + (i % 5) * 0.12) + Math.sin(t * 1.3 + i) * 12;
        g.globalAlpha = 0.7; R(g, x, y, 1, 1, '#b4b2a4'); R(g, x - 1, y - 1, 3, 1, '#7a7a6e'); g.globalAlpha = 1;
      }
    };
    return S;
  }

  // =====================================================================
  // 乡野起步：暖灰天空、三层牧场、红砖谷仓与风车。木栏后只有三位邻人，
  // 牛羊和观众的动效只读场景时钟，静态纹理缓存后复用，不接入战斗随机数。
  // 整备时每次只画一层。中途拉杆就从同一个断点画完，调用方永远拿不到半张场景。
  let ruralDraft;
  function buildRural(_look, step = false) {
    const draft = ruralDraft ||= ruralLayers();
    let layer;
    do { layer = draft.next(); } while (!step && !layer.done);
    if (!layer.done) return;
    ruralDraft = null;
    return layer.value;
  }
  function* ruralLayers() {
    const S = { id: 'rural' }, MW = TW * 2;
    const C = { grass: ['#354832', '#465b39', '#5a7044', '#79874e'], wood: ['#362e22', '#645239', '#92774c'],
      dirt: ['#30291f', '#413729', '#554734', '#6b5940', '#918064'] };
    S.skyTop = '#526d80';
    S.sky = skyTex([[SKY0, S.skyTop], [90, '#678394'], [240, '#899da4'], [350, '#b5b8a5'], [HZ + 160, '#d2c7a0']]);
    S.clouds = [0, 1, 2, 3].map(i => ({ img: cloud([290, 162, 365, 225][i], [52, 29, 57, 34][i], ['#9aa9aa', '#bec4b7', '#ded9bd'], 91 + i), x: [15, 515, 880, 1350][i], y: [122, 222, 170, 91][i], v: 3 + i, par: 0.015 }));
    yield;
    // 缓坡上分割田块，空气透视逐层加深；远处不堆城市建筑。
    {
      const y0 = 208, p = Pix(TW, F0 - y0, true);
      const fields = ['#7e925e', '#8e9b64', '#738958'];
      for (let x = 0; x < TW; x++) {
        // 田块每列独立采样。拆成四段，保留同一条像素缓冲和原来跨列的树丛覆盖顺序。
        if (x && x % (TW / 4) === 0) yield;
        const a = Math.round(ridge(x, 385 - y0, [[19, 1], [9, 3]], 0.8)), b = Math.round(ridge(x, 432 - y0, [[16, 2], [7, 5]], 3));
        const rise = Math.sin(x / 130) * 8;
        for (let y = a; y < F0 - y0; y++) {
          const band = Math.floor((y - b + rise) / 19), hedge = (y - b + Math.round(rise)) % 19;
          p.put(x, y, y < b ? (y < a + 2 ? '#a2b09a' : y < a + 13 ? '#8fa18c' : '#849885') : y < b + 2 ? '#91a16e' : hedge < 2 && hedge >= 0 ? '#657d53' : fields[((band % 3) + 3) % 3]);
        }
        if (x % 110 < 2) p.rect(x, b + 10, 2, F0 - y0 - b, '#647c53');
        if (x % 8 === 0) { const ty = a + 21 + Math.round(Math.sin(x / 90) * 4); p.disc(x, ty, 4 + hash(x, 8) * 3, '#7b927a', 3); }
      }
      // 磨坊独占右侧山头。塔脚埋进起伏的草坡，背光的屋檐和迎光的灰泥分面着色。
      const mx = 850, base = 406 - y0, hub = base - 122;
      for (let i = -164; i <= 164; i++) {
        const y = base - 4 + Math.round(i * i / 890 + Math.sin(i / 26) * 2);
        p.rect(mx + i, y, 1, 422 - y0 - y + Math.abs(i) / 5, '#788e6c');
        p.rect(mx + i, y, 1, 2, '#9dad80');
        if (i % 9 === 0) p.disc(mx + i, y + 1, 5 + hash(i, 3) * 4, '#708768', 3 + hash(i, 4) * 3);
      }
      for (let i = 0; i < 111; i++) {
        const w = Math.round(15 + i / 9), y = hub + 10 + i;
        p.rect(mx - w, y, 2 * w, 1, '#738080');
        p.rect(mx - w, y, w * 1.47, 1, '#adae94');
        p.rect(mx - w + 2, y, w * 0.68, 1, '#c5c2a2');
      }
      for (let i = -22; i <= 22; i++) {
        const top = Math.floor(18 * Math.sqrt(1 - (i / 22) ** 2));
        p.rect(mx + i, hub + 9 - top, 1, top + 2, i < -5 ? '#79665a' : '#575859');
      }
      p.rect(mx - 23, hub + 9, 46, 3, '#51595a');
      for (const i of [24, 50, 85]) {
        p.rect(mx - 7, hub + i, 6, 9, '#566162');
        p.rect(mx - 8, hub + i + 9, 8, 2, '#b9b69a');
      }
      p.rect(mx - 2, base - 18, 11, 17, '#545f5e');
      p.rect(mx - 32, hub + 72, 64, 4, '#515d5f');
      p.rect(mx - 32, hub + 62, 64, 2, '#626964');
      for (let i = -30; i <= 30; i += 10) p.rect(mx + i, hub + 63, 2, 10, '#606461');
      for (const sign of [-1, 1]) p.line(mx + sign * 30, hub + 75, mx + sign * 22, hub + 84, '#535d59', 2);
      // 四片帆共用木骨帆布纹理，转轴与塔身共用投影，镜头推进时不改变叶片长度。
      const sail = Pix(18, 92);
      sail.rect(2, 0, 14, 66, '#747970'); sail.rect(3, 2, 12, 61, '#d2cbae');
      for (let y = 11; y < 66; y += 13) sail.rect(2, y, 14, 2, '#aea98f');
      sail.rect(2, 0, 3, 92, '#545d5c');
      sail.line(15, 64, 4, 80, '#656d65', 2);
      S.sail = sail.done();
      S.mill = [mx, hub + y0]; S.far = p.done(); S.farY = y0;
    }
    yield;
    {
      const y0 = 410, p = Pix(MW, F0 - y0, true);
      for (let x = 0; x < MW; x++) {
        const top = Math.round(48 + 10 * Math.sin(x / MW * TAU * 2) + 4 * Math.sin(x / MW * TAU * 7));
        for (let y = top; y < F0 - y0; y++) { const band = (y - top) % 24; p.put(x, y, y - top < 2 ? '#96a16a' : band < 2 ? '#536d42' : band < 12 ? '#71874b' : '#7f8d50'); }
        if (x % 5 === 0) { const hy = top + 24 + Math.round(Math.sin(x / 77) * 3); p.disc(x, hy, 3 + hash(x, 4) * 3, hash(x, 5) < 0.5 ? '#4b653e' : '#5b7546', 3); }
      }
      // 红砖谷仓：石基、深色瓦顶、双开木门和斜撑，让畜牧场在远镜头中仍可辨认。
      const bx = 315, by = 112;
      p.rect(bx, by - 58, 124, 58, '#62483a'); p.rect(bx, by - 58, 3, 58, '#81634a');
      // 檐下压一道阴影，砖缝逐行错开。用少量明暗砖块打散平涂的墙面。
      p.rect(bx + 114, by - 55, 10, 55, '#503d34');
      for (let i = 0; i < 8; i++) for (let x = bx + 4 + i % 2 * 6; x < bx + 104; x += 12) {
        const y = by - 50 + i * 6;
        p.rect(x, y, 10, 2, hash(x, y) < 0.35 ? '#543e34' : '#795743');
      }
      p.rect(bx, by - 55, 124, 4, '#48392e');
      for (let x = -8; x < 133; x++) {
        const h = Math.round(Math.max(0, 27 - Math.abs(x - 62) * 0.4));
        p.rect(bx + x, by - 58 - h, 1, h + 3, x < 62 ? '#39413d' : '#303733');
        for (let k = 3; k < h; k += 5) if ((x + 9 + k) % 12 < 8) p.put(bx + x, by - 58 - k, x < 62 ? '#505649' : '#41493f');
      }
      p.rect(bx + 45, by - 36, 36, 36, C.wood[0]); p.rect(bx + 47, by - 34, 32, 34, C.wood[1]);
      for (let x = bx + 50; x < bx + 79; x += 4) p.rect(x, by - 34, 1, 34, '#51412f');
      p.line(bx + 48, by - 32, bx + 77, by - 2, C.wood[2], 2); p.line(bx + 77, by - 32, bx + 48, by - 2, C.wood[2], 2);
      p.rect(bx + 62, by - 34, 2, 34, C.wood[0]); p.rect(bx + 58, by - 59, 10, 8, '#272c26'); p.rect(bx - 2, by, 128, 4, '#4b4c3b');
      for (const x of [bx + 12, bx + 98]) {
        p.rect(x, by - 38, 14, 15, '#343f33'); p.rect(x + 2, by - 35, 10, 5, '#686751');
        p.rect(x, by - 38, 14, 2, '#a28b66'); p.rect(x + 6, by - 36, 2, 13, '#8a7554');
        p.rect(x, by - 30, 14, 1, '#8a7554'); p.rect(x - 1, by - 23, 16, 2, '#967653');
      }
      for (let x = bx - 8; x < bx + 134; x += 8) p.rect(x, by - 59 - Math.max(0, 27 - Math.abs(x - bx - 62) * 0.4), 5, 1, '#6a7060');
      // 低矮树篱、成排草捆和浅色石农舍。
      for (const x of [210, 475, 655, 1090, 1600, 1880, 2250]) { p.disc(x, 101, 24, '#344a32', 13); p.disc(x - 9, 98, 15, '#42573a', 10); }
      for (const x of [485, 518, 551]) { p.disc(x, 94, 16, '#8e774c', 13); p.disc(x - 2, 92, 12, '#b09a65', 10); p.disc(x - 2, 92, 6, '#877347', 5); p.rect(x - 15, 99, 30, 3, '#746441'); }
      // 农舍与谷仓共用左上方的光线，保留石墙转角、瓦檐、窗台和烟囱的受光边。
      p.rect(1050, 71, 64, 42, '#7c7b65'); p.rect(1103, 71, 11, 42, '#606352');
      p.rect(1050, 73, 64, 4, '#555846');
      for (let y = 78; y < 111; y += 6) {
        p.rect(1050, y, y % 12 ? 7 : 4, 4, '#999278');
        p.rect(1059 + hash(y, 1) * 36, y + 1, 6, 2, '#696c57');
      }
      for (let x = -6; x < 71; x++) {
        const h = Math.round(Math.max(0, 18 - Math.abs(x - 32) * 0.5));
        p.rect(1050 + x, 71 - h, 1, h + 2, x < 32 ? '#475046' : '#38423b');
        p.put(1050 + x, 71 - h, '#707664');
      }
      p.rect(1098, 48, 5, 18, '#50584a'); p.rect(1098, 48, 2, 15, '#89816a');
      p.rect(1096, 47, 9, 3, '#3d483e'); p.rect(1096, 46, 9, 1, '#938b70');
      p.rect(1061, 86, 11, 11, '#363e35'); p.rect(1062, 87, 9, 4, '#a99768');
      p.rect(1066, 86, 1, 11, '#545543'); p.rect(1059, 97, 15, 2, '#afa080');
      p.rect(1084, 90, 14, 23, '#493f30'); p.rect(1086, 92, 10, 20, '#65533d');
      p.rect(1082, 88, 18, 2, '#afa080'); p.rect(1087, 98, 2, 2, '#ad905d');
      S.mid2 = p.done(); S.mid2Y = y0;
    }
    yield;
    // 近侧围栏与安全的草地，避免装饰盖住车体与炮弹。
    {
      const y0 = 480, p = Pix(MW, F0 - y0, true);
      for (let x = 0; x < MW; x++) { const top = 32 + Math.round(2 * Math.sin(x / 41)); for (let y = top; y < F0 - y0; y++) p.put(x, y, hash(x >> 1, y >> 1) < 0.12 ? C.grass[2] : C.grass[1]); }
      // 栅栏与草地共用同一层，镜头缩放时栏脚不会悬空。
      for (let x = 15; x < MW; x += 68) { p.rect(x, 24, 5, 33, C.wood[0]); p.rect(x, 24, 2, 32, C.wood[2]); }
      for (const y of [31, 46]) { p.rect(0, y, MW, 4, C.wood[1]); p.rect(0, y, MW, 1, C.wood[2]); }
      S.mid = p.done(); S.midY = y0;
    }
    {
      // 场边老橡树的树冠分成受光面和阴影，不遮挡战车。
      const p = Pix(200, 200), r = rng(72), tx = 100;
      p.line(tx, 192, tx + 9, 105, '#4b4230', 9); p.line(tx + 6, 125, tx - 20, 89, '#4b4230', 5); p.line(tx + 6, 122, tx + 38, 82, '#554a33', 4);
      p.line(tx - 3, 192, tx + 4, 117, '#81704a', 2);
      for (let i = 0; i < 30; i++) { const x = tx - 52 + r() * 112, y = 106 - r() * 68; p.disc(x, y, 16 + r() * 18, (xx, yy, a, b) => b < -0.25 && a < 0.3 ? '#8a9857' : b > 0.35 ? '#3c5535' : '#637c44', 12 + r() * 10); }
      S.oak = p.done();
    }
    yield;
    S.floor = floorTex(C.dirt, (p, x, y) => {
      const d = y + F0;
      if (d < 609) return bayer(x, y) < 0.28 ? C.grass[2] : C.grass[1];
      if (d < GROUND) return d < 617 || (d > 627 && d < 636) ? C.dirt[2] : C.dirt[3];
      return null;
    }, [['#6b6148', 0.07]], (p, r, Y) => {
      for (let i = 0; i < 290; i++) { const x = r() * TW, y = Y(555 + r() * 49); p.put(x, y, C.grass[3]); p.put(x + 1, y - 2, C.grass[2]); }
      for (let i = 0; i < 75; i++) p.rect(r() * TW, Y(620 + r() * 26), 2, 1, C.dirt[4]);
      for (let i = 0; i < 45; i++) { const x = r() * TW, y = Y(614 + r() * 33); p.rect(x, y, 3, 2, '#8c8168'); p.rect(x, y, 2, 1, '#b0a185'); }
    });
    yield;
    // 路边只站几位观众和一只竖耳小猫；把剪影底部放到画外，留下高低错开的头顶。
    S.near = nearTex(1520, 38, p => {
      for (const x of [140, 171, 543, 895, 1195, 1230]) {
        const y = x === 171 ? 39 : 42;
        p.disc(x, y, 19, '#121820'); p.disc(x - 2, y, 17, '#222527');
        if (x === 543 || x === 1195) {
          p.line(x - 12, 31, x - 11, 20, '#161920', 5);
          p.line(x + 11, 20, x + 12, 31, '#161920', 5);
        }
      }
    }, ['#38432c', '#172015']);
    const folk = SA.Coal && [0, 1, 2].map(i => ({ x: [180, 720, 770][i], idle: SA.Coal.draw(SA.Coal.crew('rural' + i), { size: 'sprite', pose: 'idle', expr: 'normal', look: i ? -1 : 1 }),
      cheer: SA.Coal.draw(SA.Coal.crew('rural' + i), { size: 'sprite', pose: 'cheer', expr: 'happy', look: i ? -1 : 1 }) }));
    S.back = (g, vw, vh, oy, camx, t, opts) => {
      const { skyW, skyY } = beginSky(g, S, vw, vh, oy);
      const sx = Math.round(skyW * 0.17 - (S.panoYaw || 0) * skyW);
      if (sx > -140 && sx < skyW + 140) {
        g.globalAlpha = 0.025; blob(g, sx, 296 - skyY, 92, '#f3d69c'); g.globalAlpha = 0.035; blob(g, sx, 296 - skyY, 66, '#f3d69c'); g.globalAlpha = 0.05; blob(g, sx, 296 - skyY, 39, '#f3d69c'); g.globalAlpha = 1; blob(g, sx, 296 - skyY, 17, '#e4c990');
      }
      clouds(g, S, skyW, skyY, camx, t); birds(g, skyW, skyY, t, 250, 55, '#536455');
      g.restore();
      depthLayer(g, S, vw, oy, camx, 0.025, (lw, ly, lx, bottom) => {
        strip(g, S.far, S.farY, lx, lw, ly, bottom);
        spots(S.mill[0], lx, S.panoActive ? TW * 4 : TW, lw, 96, x => {
          g.save();
          g.translate(x, S.mill[1] - ly);
          g.rotate(t * 0.22);
          for (let i = 0; i < 4; i++) {
            g.drawImage(S.sail, -3, -92);
            g.rotate(TAU / 4);
          }
          blob(g, 0, 0, 6, '#4f5855'); blob(g, -1, -1, 3, '#a89b7b');
          g.restore();
        });
      });
      depthLayer(g, S, vw, oy, camx, 0.07, (lw, ly, lx, bottom) => {
        strip(g, S.mid2, S.mid2Y, lx, lw, ly, bottom);
      });
      depthLayer(g, S, vw, oy, camx, 0.14, (lw, ly, lx) => {
        // 放牧的牛羊也使用同一圆球像素骨架，木栏在前方遮住脚边。
        if (SA.Animals) {
          for (const [u, cow] of [[620, false], [652, false], [700, false], [850, true], [1280, true]]) spots(u, lx, MW, lw, 40, x => {
            animalPaint(g, cow ? 'cow' : 'lamb', x, 508 - ly, cow ? 8 : 6, t, -1);
          });
        } else {
          for (const [u, cow] of [[620, false], [652, false], [700, false], [850, true], [1280, true]]) spots(u, lx, MW, lw, 40, x => {
            const y = 508 - ly, bob = Math.sin(t * 1.1 + u) > 0.65 ? 1 : 0, w = cow ? 29 : 18, h = cow ? 15 : 11;
            R(g, x, y - h, w, h - 3, cow ? '#a49b7e' : '#c0b99a');
            R(g, x + 2, y - 5, 3, 6, '#403c30'); R(g, x + w - 5, y - 5, 3, 6, '#403c30');
            if (cow) { R(g, x + 5, y - h + 1, 8, 7, '#4b4a3a'); R(g, x + 18, y - h + 5, 7, 7, '#4b4a3a'); }
            R(g, x + w - 1, y - h + 3 + bob, cow ? 9 : 6, cow ? 9 : 7, '#514b39'); R(g, x + w + 3, y - h + 5 + bob, 1, 1, '#ded6ae');
            R(g, x - 2 - Math.round(Math.sin(t * 2 + u)), y - h + 2, 2, 8, '#514b39');
          });
        }
      });
      depthLayer(g, S, vw, oy, camx, 0.22, (lw, ly, lx) => {
        for (const u of [70, 1420]) spots(u, lx, MW, lw, 110, x => g.drawImage(S.oak, Math.round(x - 100), Math.round(340 - ly)));
      });
      depthLayer(g, S, vw, oy, camx, 0.22, (lw, ly, lx, bottom) => {
        strip(g, S.mid, S.midY, lx, lw, ly, bottom);
        // 三位邻人听到终场掌声后先后举手，落地后再回应一轮，不靠随机待机恰好撞上胜利。
        if (!S.panoActive) folk?.forEach((f, i) => spots(f.x, lx, MW, lw, 35, x => {
          const age = (opts?.cheerAge ?? -1) - 0.25 - i * 0.23;
          const cheering = age >= 0 && age < 3.8 && age % 2 < 1.5;
          const cheer = cheering || Math.sin(t * 0.45 + f.x) > 0.93;
          const hop = cheering ? Math.max(0, Math.sin(age * Math.PI * 4)) * 5 : cheer ? 1 : 0;
          g.drawImage(cheer ? f.cheer : f.idle, Math.round(x - 20), Math.round(GE - 32 - ly - hop));
          if (SA.Animals && i === animal('rural:owner', [0, 1, 2])) {
            animalPaint(g, animal('rural:head', CLIMBERS, 0.6), x, GE - 32 - ly - hop + headTop(cheer ? f.cheer : f.idle), 5, t, i ? -1 : 1);
          }
        }));
      });
    };
    S.front = () => {
      // 已全面移除前景草丛与遮挡剪影，确保战车轮廓与弹道完全无遮挡。
    };
    return S;
  }

  // =====================================================================
  // 废土（出征，49eb83a:docs/expedition-plan.md V2）：荒废的蒸汽英格兰。只画「荒废」，不交代原因（计划 §12）。
  // 远景：远山 + 塌了一半的厂区天际线（断烟囱、缺齿的锯齿厂房、断尖塔的教堂、矿井井架、水塔），一根断烟囱还在闷烧；
  // 中远景：渣堆、断成两截的高架桥（断口垂着铁轨）、锈蚀的煤气罐框架（罐体沉了一半、歪着）、只剩骨架的塔式风车（叶片吱呀摆）、枯树；
  // 中景（两倍宽，一趟路上同一处废墟不会反复出现）：塌墙（拱窗透空、墙头挂着被风掀动的铁皮）、塌掉的大烟囱（残桩 + 躺在地上的几截）、
  //   弯折的铁栏杆、歪倒的电报杆和垂到地上的线、没顶的石屋、折了臂的铁路臂板信号机、半埋的锈锅炉、枯树、翻倒的大车、一片片荒草；
  // 地面：枯草坡 + 煤渣路（车辙、油污水洼、碎砖）；近景：歪铁丝网桩、半埋的车轮、斜插的工字梁、枯草和酸模的种穗。
  // 三套色调（A 锈黄昏 / B 煤烟霾 / C 冷灰晨）先在「当前开发」页挑，定了以后只留一套。全部只用中低明度、低饱和，不发光
  // =====================================================================
  const WASTE = {
    A: { name: '锈黄昏',
      sky: [[SKY0, '#1a1617'], [60, '#211b1b'], [190, '#2e2523'], [280, '#3e302a'], [340, '#523e31'], [390, '#664b36'], [430, '#73553a'], [HZ + 160, '#73553a']],
      sun: ['#b08a5c', '#8a6a48', 0.7, 352, 20], cloud: ['#3a2c27', '#4a3830', '#6e543e'], crow: '#1e1818', smoke: ['#3a2e2a', '#463830'],
      hill: ['#56443a', '#604c3e'], far: ['#45372f', '#504036', '#5e4a3a'], m2: ['#2a221e', '#352b25', '#42352d', '#4e3f34'], slag: ['#211b18', '#2b2320'], m2r: ['#3a2a22', '#47332a', '#563e30'],
      brick: ['#3a2520', '#4a3027', '#5c3d30', '#6c4a3a'], stone: ['#2c2825', '#3b3530', '#4c453d', '#5d554b'], rust: ['#33221b', '#45301f', '#5a3d28', '#6e4c32'],
      iron: ['#1c1919', '#2b2626', '#3d3633'], wood: ['#1f1914', '#2c241c', '#3a3026'], grass: ['#2a2419', '#352d22', '#443a28', '#574a32', '#6e5e3e'],
      gnd: ['#171311', '#201b17', '#2a231e', '#352c25', '#43382e'], puddle: ['#151313', '#3e322b', '#4a4246'], near: '#0d0a09', rim: ['#4a3828', '#22170e'],
      drift: { n: 16, vx: 34, vy: 0, col: ['#8a7058', '#6a5644'], a: 0.6 },
      fx: { grade: ['#ff9a58', 0.14, 'soft-light'], haze: ['#9c7c5c', 0.22], bank: ['#a88a6a', 0.15], mist: ['#9c8264', 0.16], light: ['#ffb878', 0.45], vig: 0.55, nearCol: '#0c0908',
        motes: { kind: 'dust', col: '#e8c49a', glow: 1, n: 26, bokeh: 4, drift: 22, size: 2 } } },
    B: { name: '煤烟霾',
      sky: [[SKY0, '#181a1a'], [60, '#1e2120'], [190, '#282b28'], [280, '#333630'], [340, '#3f4136'], [390, '#4b4c3d'], [430, '#525242'], [HZ + 160, '#525242']],
      sun: ['#8e8a66', '#6a684e', 0.6, 230, 14], cloud: ['#2c2e2a', '#363832', '#4a4b40'], crow: '#151615', smoke: ['#262724', '#30312c'],
      hill: ['#45463a', '#4d4e40'], far: ['#393a31', '#424337', '#4e4f42'], m2: ['#232420', '#2d2e29', '#383a32', '#43453b'], slag: ['#1b1c1a', '#232421'], m2r: ['#352b24', '#41342b', '#4e3f33'],
      brick: ['#30282a', '#3c3230', '#4a3d39', '#584a44'], stone: ['#282927', '#353633', '#44453f', '#53534c'], rust: ['#30231c', '#422f23', '#563d2c', '#6a4d36'],
      iron: ['#191a1a', '#262727', '#363735'], wood: ['#1b1916', '#27241f', '#343028'], grass: ['#24261a', '#2e3020', '#3a3c27', '#4a4a31', '#5c5b3c'],
      gnd: ['#141414', '#1b1b1a', '#242421', '#2e2e29', '#3a3a33'], puddle: ['#121313', '#30322d', '#3e3f3c'], near: '#090a09', rim: ['#3a3b30', '#1a1b14'],
      drift: { n: 26, vx: 10, vy: 22, col: ['#2a2a26', '#3a3a34'], a: 0.7 },
      fx: { grade: ['#d0cc98', 0.12, 'soft-light'], haze: ['#6c6c5a', 0.3], bank: ['#77776a', 0.2], mist: ['#6e6e60', 0.2], light: ['#e8e0b0', 0.28], vig: 0.62, nearCol: '#090a09',
        motes: { kind: 'specks', col: '#3c3c36', n: 36, bokeh: 5, speed: 14, size: 2, a: 0.5 } } },
    C: { name: '冷灰晨',
      sky: [[SKY0, '#191c21'], [60, '#1f242a'], [190, '#2a3138'], [280, '#363f47'], [340, '#444e56'], [390, '#535c62'], [430, '#5c6468'], [HZ + 160, '#5c6468']],
      sun: ['#a4a8a4', '#808a8c', 0.22, 300, 16], cloud: ['#2e353c', '#3a424a', '#5a6268'], crow: '#14171a', smoke: ['#30363c', '#3a4046'],
      hill: ['#454e55', '#4f585e'], far: ['#384047', '#424a51', '#4e575d'], m2: ['#22272b', '#2b3135', '#363d42', '#42494e'], slag: ['#1a1e21', '#22272a'], m2r: ['#33292a', '#3f3330', '#4c3e39'],
      brick: ['#33292a', '#403432', '#4e403c', '#5c4d47'], stone: ['#272a2c', '#343839', '#434748', '#535758'], rust: ['#33241e', '#453026', '#5a3e30', '#6e4e3b'],
      iron: ['#181a1d', '#25282b', '#35393c'], wood: ['#1a1b1c', '#262728', '#333434'], grass: ['#23272a', '#2c3230', '#383f3a', '#4a5048', '#5f6658'],
      gnd: ['#131517', '#1a1d20', '#232729', '#2d3134', '#393e41'], puddle: ['#111315', '#3a444c', '#4a545a'], near: '#080a0c', rim: ['#3c4650', '#1a2028'],
      drift: { n: 14, vx: 8, vy: 14, col: ['#9aa2a8', '#7a8288'], a: 0.5 },
      fx: { grade: ['#a8c4e8', 0.14, 'soft-light'], haze: ['#929ea8', 0.26], bank: ['#a2acb4', 0.18], mist: ['#aab4bc', 0.24], light: ['#e8f0ff', 0.32], vig: 0.5, nearCol: '#080a0c',
        motes: { kind: 'specks', col: '#d8dce0', n: 24, bokeh: 4, speed: 9, size: 2, a: 0.4 } } },
  };
  const flat_ = (w, h) => Array(w).fill(h);
  // 烟霾带：又长又扁的一条，上沿受光一格
  function streak(w, h, cols, seed) {
    const p = Pix(w, h), r = rng(seed), ph = r() * TAU, ph2 = r() * TAU;
    for (let x = 0; x < w; x++) {
      const k = x / (w - 1), env = Math.pow(Math.sin(Math.PI * k), 0.7), wob = 0.75 + 0.15 * Math.sin(k * 9 + ph) + 0.1 * Math.sin(k * 23 + ph2);
      const th = Math.round(h * 0.5 * env * wob), mid = Math.round(h * 0.55 + Math.sin(k * 5 + ph) * 2);
      for (let y = mid - th; y < mid + Math.ceil(th * 0.6); y++) p.put(x, y, y === mid - th ? cols[2] : y > mid + th * 0.2 ? cols[0] : cols[1]);
    }
    return p.done();
  }
  function buildWaste(look) {
    const L = WASTE[look] || WASTE.A, S = { id: 'waste', look, L };
    S.skyTop = L.sky[0][1];
    S.sky = skyTex(L.sky);
    S.clouds = [0, 1, 2, 3, 4, 5].map(i => ({ img: streak(300 + (i % 3) * 140, 18 + (i % 2) * 8, L.cloud, 61 + i), x: i * 340, y: 70 + (i % 3) * 60 + (i % 2) * 22, v: 3 + (i % 3) * 1.5, par: 0.012 }));
    // ---------- 远景：远山 + 塌了一半的厂区天际线（基线 base 以下被中远景挡住）----------
    {
      const y0 = 300, H0 = F0 - y0, p = Pix(TW, H0, true), F = L.far, base = 152;
      for (let x = 0; x < TW; x++) { const a = Math.round(ridge(x, 96, [[14, 1], [7, 3], [3, 8]], 0.6)); for (let y = a; y < H0; y++) p.put(x, y, y === a ? L.hill[1] : L.hill[0]); }
      // 按列给高度画剪影：左面（往上的台阶）和平顶受光一格
      const prof = (x0, hs, lit = true) => hs.forEach((h, i) => { const prev = i ? hs[i - 1] : 0; for (let y = base - h; y < base; y++) p.put(x0 + i, y, lit && (i === 0 || base - y > prev || (y === base - h && hs[i + 1] === h)) ? F[1] : F[0]); });
      const flat = (w, h) => Array(w).fill(h);
      const holes = (x0, w, h, rows, seed) => { for (let rr = 0; rr < rows; rr++) for (let x = x0 + 4; x < x0 + w - 4; x += 7) if (hash(x, rr + seed) < 0.55) p.rect(x, base - h + 6 + rr * 9, 3, 4, F[2]); };
      // 烟囱：上沿一道箍；broke = 断茬斜率（左高右低）
      const stack = (x, w, h, broke) => {
        prof(x, Array.from({ length: w }, (_, i) => (broke ? h - Math.round(i * broke) - (hash(x + i, 3) < 0.4 ? 2 : 0) : h)));
        if (!broke) { p.rect(x - 1, base - h, w + 2, 2, F[0]); p.put(x - 1, base - h, F[1]); }
      };
      // 锯齿厂房：一排斜屋顶（左低右高、右边一道竖的天窗面），miss 里的齿塌了只剩残茬
      const saw = (x, n, tw, h, miss) => prof(x, Array.from({ length: n * tw }, (_, i) => { const k = Math.floor(i / tw), j = i % tw; return h + (miss.includes(k) ? Math.round(hash(x + i >> 1, 5) * 3) : Math.round(j / tw * 10)); }));
      saw(24, 5, 22, 24, [2, 3]); stack(128, 6, 88); stack(152, 5, 62, 0.8);
      prof(196, Array.from({ length: 70 }, (_, i) => 18 + (i > 40 && i < 58 ? Math.round(hash(i, 7) * 3) : Math.max(0, Math.round(12 - Math.abs(i - 35) * 0.34)))));   // 仓库：人字顶塌了一截
      prof(296, flat(44, 22).map((h, i) => h + Math.max(0, Math.round(9 - Math.abs(i - 22) * 0.45))));   // 教堂正殿
      prof(340, Array.from({ length: 14 }, (_, i) => 52 + Math.min(9, Math.max(0, Math.round(18 - Math.abs(i - 7) * 2.6))) - (i > 8 ? Math.round(hash(i, 2) * 4) : 0)));   // 钟楼 + 断了的尖顶
      p.rect(345, base - 40, 4, 7, F[2]);
      for (let k = 0; k < 6; k++) { const h = 14 + (k % 2) * 3; prof(392 + k * 20, flat(19, h).map((v, i) => (k === 2 || k === 4) && i > 4 && i < 15 ? v - 3 - Math.round(hash(i, k) * 3) : v)); if (k % 3 !== 2) p.rect(395 + k * 20, base - h - 5, 3, 5, F[0]); }   // 一排联排屋，两栋没了顶
      prof(556, Array.from({ length: 124 }, (_, i) => (i < 88 ? 42 : 42 - Math.round((i - 88) / 4) * 3 + (hash(i >> 2, 9) < 0.5 ? 2 : 0))));   // 纺纱厂大楼，右上角塌了
      holes(556, 88, 42, 3, 11);
      stack(640, 9, 108, 0.5); S.farSmoke = [644, y0 + base - 106];   // 最高那根断烟囱还在闷烧
      stack(722, 5, 72); stack(736, 5, 50, 1.2);
      // 矿井井架：A 字架 + 顶上的天轮 + 绞车房
      p.line(800, base, 822, base - 64, F[0], 2); p.line(848, base, 826, base - 64, F[0], 2); p.line(806, base - 20, 842, base - 20, F[0]); p.line(812, base - 40, 836, base - 40, F[0]);
      p.line(806, base - 20, 836, base - 40, F[0]); p.line(842, base - 20, 812, base - 40, F[0]);
      p.disc(824, base - 70, 9, (x, y, a, b) => (Math.abs(Math.hypot(a, b) - 0.85) < 0.2 || Math.abs(a) < 0.12 || Math.abs(b) < 0.12 ? F[0] : null));
      prof(852, flat(26, 22));
      saw(930, 6, 18, 20, [1, 2, 4]);
      // 水塔：四条腿 + 斜撑 + 水柜
      for (const lx of [1058, 1080]) p.rect(lx, base - 34, 2, 34, F[0]);
      p.line(1060, base - 2, 1080, base - 30, F[0]); p.line(1080, base - 2, 1060, base - 30, F[0]);
      p.rect(1052, base - 50, 32, 16, F[0]); p.rect(1052, base - 50, 1, 16, F[1]); p.rect(1052, base - 50, 32, 1, F[1]);
      stack(1122, 6, 80, 0.6);
      prof(1150, flat(40, 14)); prof(1196, flat(44, 20)); holes(1196, 44, 20, 1, 3);
      for (let x = 0; x < TW; x++) { const hh = Math.round(3 + 3 * Math.sin(x / 37) + hash(x >> 3, 4) * 3); p.rect(x, base - hh, 1, hh + 4, F[0]); }   // 一路的瓦砾堆
      S.far = p.done(); S.farY = y0;
    }
    // ---------- 中远景：渣堆、断高架桥、煤气罐框架、风车骨架、枯树 ----------
    {
      const y0 = 380, H0 = F0 - y0, p = Pix(TW, H0, true), M = L.m2, top = (x) => Math.round(ridge(x, 66, [[7, 2], [4, 5]], 3.3));
      const heap = (cx, w, h) => {   // 矿渣山：顶上平一点，左坡受光
        for (let i = -w / 2; i < w / 2; i++) {
          const x = Math.round(cx + i), k = Math.abs(i) / (w / 2), hh = Math.round(h * Math.min(1, (1 - k) * 1.6) * (1 - k * 0.1)), t0 = top(x) + 2;
          for (let y = t0 - hh; y < t0 + 4; y++) p.put(x, y, i < -w * 0.06 ? L.slag[1] : L.slag[0]);
          if (hh > 2) p.put(x, t0 - hh, i < 0 ? M[2] : L.slag[1]);
          if (i < -4 && hash(x, 5) < 0.08) for (let y = t0 - hh + 3; y < t0; y++) p.put(x, y, L.slag[0]);   // 冲沟
        }
      };
      heap(60, 150, 46); heap(640, 100, 30); heap(985, 90, 22);
      for (let x = 0; x < TW; x++) { const t0 = top(x); for (let y = t0; y < H0; y++) if (!p.has(x, y) || y > t0 + 3) p.put(x, y, y === t0 ? M[3] : M[1]); }
      // 高架桥：一排拱，中间断了两跨（只剩矮墩和一堆碎石，断口垂着铁轨）
      const vx0 = 150, vx1 = 560, deck = 24, g0 = 300, g1 = 372;
      for (let x = vx0; x < vx1; x++) {
        const k = (x - vx0) % 36, pier = k < 6, gap = x >= g0 && x < g1;
        if (!gap) { const eat = x >= g0 - 5 && x < g0 ? (x - g0 + 6) * 1.5 : x >= g1 && x < g1 + 5 ? (g1 + 5 - x) * 1.5 : 0; p.rect(x, deck + Math.round(eat * 0.4), 1, 4, M[1]); if (!eat) p.put(x, deck, M[3]); }
        const crown = 6 + (15 - Math.sqrt(Math.max(0, 225 - (k - 21) ** 2)));
        let y1 = deck + 4;
        if (gap) { if (!pier) continue; y1 = deck + 18 + Math.round(hash(x, 7) * 8) + (x > 330 && x < 340 ? 8 : 0); p.put(x, y1, M[2]); }
        for (let y = y1; y < top(x) + 1; y++) if (pier || y - deck - 4 < crown) p.put(x, y, pier && k === 0 ? M[2] : M[1]);
      }
      for (let x = g0 - 6; x < g1 + 8; x++) { const hh = Math.round(9 * Math.sin(Math.PI * (x - g0 + 6) / (g1 - g0 + 14)) + hash(x >> 1, 8) * 3), t0 = top(x); for (let y = t0 - hh; y < t0; y++) p.put(x, y, y === t0 - hh ? M[2] : M[0]); }
      p.line(g0 - 1, deck + 1, g0 + 5, deck + 11, M[0]); p.line(g0 + 5, deck + 11, g0 + 7, deck + 22, M[0]); p.line(g1, deck + 1, g1 - 4, deck + 9, M[0]);   // 垂下来的铁轨
      // 煤气罐：罐体沉了一半、往右歪（铆接缝、锈流痕、一个锈穿的洞），外面一圈导轨框架，右上角断了一根柱子、顶圈弯下来
      const gx = 790, R0 = 46, gb = top(gx) + 1, Q = L.m2r;
      for (let x = gx - R0 + 6; x <= gx + R0 - 6; x++) {
        const dx = (x - gx) / (R0 - 6), h = Math.round(34 - dx * 4 + 4 * Math.sqrt(Math.max(0, 1 - dx * dx)));
        for (let y = gb - h; y < gb; y++) { const seam = (gb - y) % 10 === 0, streak = !seam && hash(x, Math.floor((gb - y) / 10)) < 0.12 && (gb - y) % 10 > 4; p.put(x, y, y === gb - h ? Q[2] : seam ? Q[0] : streak ? Q[2] : dx < -0.45 ? Q[2] : Q[1]); }
      }
      p.disc(gx + 14, gb - 20, 4, M[0], 3);
      const colX = [-90, -60, -30, 0, 30, 60, 90].map(d => Math.round(gx + R0 * Math.sin(d * Math.PI / 180)));
      colX.forEach((cx, i) => { const h = i === 5 ? 58 : i === 6 ? 64 : 90, w = i === 0 || i === 6 ? 1 : 2; p.rect(cx, gb - h, w, h, M[0]); if (w > 1) p.rect(cx, gb - h, 1, h, M[2]); });
      for (const h of [30, 60]) { p.rect(colX[0], gb - h, colX[6] - colX[0] + 1, 1, M[0]); for (let i = 0; i < 6; i++) p.line(colX[i], gb - h + 30, colX[i + 1], gb - h, M[0]); }
      p.rect(colX[0], gb - 90, Math.round(R0 * 1.4), 2, M[0]); p.line(colX[0] + Math.round(R0 * 1.4), gb - 89, colX[5] + 4, gb - 76, M[0]);
      // 塔式风车：上窄下宽的砖塔、门洞、小窗，帽子歪了（叶片每帧另画，S.mill = 轴心）
      const mx = 1110, mb = top(mx) + 1, MH = 56;
      for (let k = 0; k < MH; k++) { const w = Math.round(12 + k * 10 / MH), y = mb - MH + k; p.rect(mx - w / 2, y, w, 1, M[1]); p.rect(mx - w / 2, y, 2, 1, M[2]); }
      p.rect(mx - 2, mb - 12, 4, 12, M[0]); p.rect(mx - 1, mb - 36, 2, 4, M[0]);
      for (let i = 0; i < 18; i++) { const hh = Math.round(6 - Math.abs(i - 8) * 0.45); p.rect(mx - 9 + i, mb - MH - hh + Math.round(i * 0.18), 1, hh + 1, i < 7 ? M[2] : M[0]); }
      S.mill = [mx + 7, y0 + mb - MH - 3];
      // 枯树：歪着的树干、几根光秃的枝
      const tree = (x, s) => { const b = top(x) + 1; p.line(x, b, x + 2 * s, b - 20 * s, M[0], 2); p.line(x + 2 * s, b - 20 * s, x - 7 * s, b - 31 * s, M[0]); p.line(x + 2 * s, b - 20 * s, x + 9 * s, b - 29 * s, M[0]); p.line(x + 1 * s, b - 13 * s, x + 8 * s, b - 18 * s, M[0]); p.line(x - 4 * s, b - 27 * s, x - 3 * s, b - 35 * s, M[0]); };
      tree(24, 1); tree(586, 0.8); tree(905, 1.1); tree(1196, 0.9);
      S.mid2 = p.done(); S.mid2Y = y0;
    }
    // ---------- 中景：两倍宽的一圈废墟 ----------
    {
      const y0 = 300, MW = TW * 2, H0 = F0 - y0, p = Pix(MW, H0, true), Y = (wy) => wy - y0, gl = Y(GE);
      const G = L.grass, B = L.brick, ST = L.stone, RU = L.rust, IR = L.iron, WD = L.wood;
      for (let x = 0; x < MW; x++) { const t0 = Y(486) + Math.round(ridge(x, 0, [[6, 3], [3, 8]], 1.1)); for (let y = t0; y < gl; y++) p.put(x, y, y === t0 ? G[3] : y - t0 < 3 && bayer(x, y) < 0.5 ? G[2] : G[1]); }
      p.rect(0, gl, MW, H0 - gl, L.gnd[1]);
      // 砌体：prof = 每列高度；holes = 拱窗 / 门洞 [x, 底边 y, 宽, 高]（透空）；左面、顶面受光一格，灰缝只暗一阶；bw × bh = 一块砖 / 石
      const inHole = (x, y, hs) => hs.some(([hx, hb, hw, hh, sq]) => { if (x < hx || x >= hx + hw || y >= hb || y < hb - hh) return false; if (sq) return true; const ay = hb - hh + hw / 2; if (y >= ay) return true; const dx = (x + 0.5 - hx - hw / 2) / (hw / 2), dy = (ay - y - 0.5) / (hw / 2); return dx * dx + dy * dy <= 1; });
      const mason = (x0, hs, C, holes = [], base = gl, bw = 8, bh = 4) => hs.forEach((h, i) => {
        const x = x0 + i, prev = i ? hs[i - 1] : 0, next = i < hs.length - 1 ? hs[i + 1] : 0;
        for (let y = base - h; y < base; y++) {
          if (inHole(x, y, holes)) continue;
          const row = Math.floor((base - 1 - y) / bh), joint = (base - 1 - y) % bh === bh - 1 || (x + (row & 1) * (bw >> 1)) % bw === 0;
          let c = joint ? C[0] : bw > 8 && hash(Math.floor((x + (row & 1) * (bw >> 1)) / bw), row) < 0.3 ? C[2] : C[1];
          if (y === base - h) c = C[3]; else if (i < 2 || base - y > prev) c = C[2]; else if (base - y > next && !joint) c = C[0];
          if (inHole(x - 1, y, holes)) c = C[0]; else if (inHole(x + 1, y, holes)) c = C[2];   // 窗洞两侧：左边背光、右边受光
          p.put(x, y, c);
        }
      });
      const steps = (pts) => { const out = []; for (let i = 0; i < pts.length - 1; i++) for (let x = pts[i][0]; x < pts[i + 1][0]; x++) out.push(pts[i][1]); return out; };
      const sag = (x0, y0_, x1, y1, s, col) => { const n = Math.max(1, Math.ceil(Math.abs(x1 - x0))); for (let k = 0; k <= n; k++) { const f = k / n; p.put(x0 + (x1 - x0) * f, y0_ + (y1 - y0_) * f + Math.sin(f * Math.PI) * s, col); } };
      const pole = (x, h, lean, arm) => {   // 电报杆：歪着，横担上几只瓷瓶；不带横担的是折断的
        p.line(x, gl, x + lean, gl - h, WD[1], 3); p.line(x - 1, gl, x + lean - 1, gl - h, WD[2]);
        if (arm) { const ax = x + lean * 0.95, ay = gl - h * 0.95; p.line(ax - 10, ay + lean * 0.12, ax + 10, ay - lean * 0.12, WD[1], 2); for (const k of [-8, -3, 4, 9]) p.put(ax + k, ay - 2 - lean * 0.012 * k, ST[3]); return [ax, ay]; }
        return [x + lean, gl - h];
      };
      const tie = (x, y) => { p.line(x - 2, y - 2, x + 2, y + 2, RU[2]); p.line(x - 2, y + 2, x + 2, y - 2, RU[2]); p.put(x, y, RU[3]); };   // 墙上的铁拉结板（十字形）
      const bricks = (x0, x1, n, seed) => { for (let i = 0; i < n; i++) { const x = x0 + hash(i, seed) * (x1 - x0), y = gl - 1 - Math.floor(hash(i, seed + 1) * 4); p.rect(x, y, 4, 2, hash(i, seed + 2) < 0.5 ? B[2] : B[1]); p.rect(x, y + 2, 4, 1, B[0]); } };
      const rails = (x0, x1, lean) => {   // 铁栏杆：每 9px 一根矛头立柱，上下两道横杆；lean(x) = 歪斜（0 竖直，1 倒平）
        let last = null;
        for (let x = x0; x < x1; x += 9) {
          const k = lean(x);
          if (k >= 1) { p.rect(x, gl - 2, 30, 2, IR[1]); p.put(x + 29, gl - 3, IR[2]); last = null; continue; }
          const a = k * Math.PI / 2, tx = Math.round(x + Math.sin(a) * 34), ty = Math.round(gl - Math.cos(a) * 34);
          p.line(x, gl, tx, ty, IR[1], 2); p.line(x - 1, gl, tx - 1, ty, IR[2]); p.rect(tx - 1, ty - 1, 3, 1, IR[1]); p.put(tx, ty - 2, IR[2]);
          if (hash(x, 3) < 0.5) p.put(x + Math.round(Math.sin(a) * 18), gl - Math.round(Math.cos(a) * 18), RU[2]);
          if (last) { p.line(last[0], last[1] + 4, tx, ty + 4, IR[1]); p.line(last[2], gl - 8, x, gl - 8, IR[1]); }
          last = [tx, ty, x];
        }
      };
      // —— 前半圈 ——
      // 塌墙：一面砖砌山墙，上沿一级级塌下来，两扇拱窗透空，右边断口上挂着一片铁皮（每帧另画，S.sheet）
      mason(40, steps([[0, 96], [10, 104], [30, 100], [46, 84], [54, 72], [62, 76], [74, 60], [86, 64], [100, 80], [112, 76], [124, 52], [134, 36], [142, 20], [150, 0]]), B, [[56, gl - 36, 16, 36], [136, gl - 28, 14, 30]]);
      tie(84, gl - 72); tie(120, gl - 50); S.sheet = [160, y0 + gl - 54];
      bricks(40, 230, 26, 3);
      // 塌掉的大烟囱：石墩上的残桩（斜断口），倒下的三截躺在右边，最上面那截还带着铁箍和烟道口
      mason(292, flat_(38, 12), ST, [], gl, 12, 6);
      { const w = 24, x0 = 299, b = gl - 12;
        for (let i = 0; i < w; i++) { const h = 78 - Math.round(i * 1.3) - (hash(i >> 1, 4) < 0.4 ? 3 : 0), s = i < 6 ? 2 : i < 17 ? 1 : 0; for (let y = b - h; y < b; y++) p.put(x0 + i, y, y === b - h ? B[3] : (b - y) % 4 === 0 ? B[Math.max(0, s - 1)] : B[s]); } }
      const chunk = (x0, len, dia, collar) => {
        for (let j = 0; j < dia; j++) {
          const s = j < dia * 0.3 ? 2 : j < dia * 0.75 ? 1 : 0, y = gl + 1 - dia + j, e = (j + 0.5 - dia / 2) / (dia / 2), cap = Math.round(5 * (1 - Math.sqrt(Math.max(0, 1 - e * e))));
          const a = cap + Math.round(hash(j >> 2, x0) * 3), b = len - cap - (collar ? 0 : Math.round(hash(j >> 2, x0 + 1) * 3));
          for (let i = a; i < b; i++) p.put(x0 + i, y, j === 0 || (i === a && j < dia * 0.6) ? B[3] : i % 4 === 3 ? B[Math.max(0, s - 1)] : B[s]);
        }
        if (collar) { p.rect(x0 + len - 6, gl + 1 - dia, 3, dia, IR[1]); p.rect(x0 + len - 6, gl + 1 - dia, 1, dia, IR[2]); p.disc(x0 + len, gl + 1 - dia / 2, 3, IR[0], dia / 2 - 2); }
      };
      chunk(334, 44, 20); chunk(386, 38, 20); chunk(430, 34, 18, true);
      bricks(320, 500, 30, 7);
      const [p1x, p1y] = pole(560, 96, 16, true); p.line(p1x + 10, p1y - 2, p1x + 26, p1y + 20, WD[1]);   // 歪电报杆 + 掉下来的一截横担
      sag(p1x - 10, p1y + 2, 700, gl - 1, 10, IR[0]); sag(p1x + 10, p1y - 2, 742, gl - 40, 16, IR[0]);
      pole(742, 40, -2, false);
      rails(640, 880, (x) => (x < 700 ? 0 : x < 740 ? (x - 700) / 60 : x < 790 ? 1 : x < 820 ? 0.08 * hash(x, 2) : 0));
      // 一截歪倒的里程碑 + 荆棘
      p.disc(920, gl - 9, 6, (x, y, a) => (a < -0.3 ? ST[2] : ST[1]), 12); p.rect(914, gl - 2, 13, 2, ST[0]);
      mason(1010, steps([[0, 30], [8, 44], [18, 40], [28, 26], [36, 14], [44, 0]]), B, [], gl);   // 一截矮墙残段
      pole(1180, 88, -9, false);
      // —— 后半圈 ——
      // 没顶的石屋：山墙 + 门洞 + 窗洞 + 断了的烟囱，屋顶没了只剩两根椽子，后面一截矮侧墙
      { const x0 = 1300, w = 60;
        mason(x0 + 56, steps([[0, 30], [20, 26], [34, 18], [50, 0]]), ST, [[x0 + 70, gl - 8, 7, 9, 1]], gl, 12, 6);
        mason(x0, Array.from({ length: w }, (_, i) => 34 + Math.max(0, Math.round(22 - Math.abs(i - 30) * 0.74)) - (i > 33 && i < 44 ? Math.round(hash(i, 5) * 4) : 0)), ST, [[x0 + 10, gl, 12, 22, 1], [x0 + 36, gl - 14, 10, 10, 1]], gl, 12, 6);
        p.rect(x0 + 26, gl - 64, 8, 9, ST[1]); p.rect(x0 + 26, gl - 64, 2, 9, ST[2]); p.put(x0 + 33, gl - 64, ST[0]);
        p.line(x0 + 34, gl - 54, x0 + 78, gl - 38, WD[0], 2); p.line(x0 + 30, gl - 50, x0 + 70, gl - 30, WD[0], 2); }
      // 铁路臂板信号机：高杆 + 梯子 + 灯箱，信号臂折了垂下来
      { const sx = 1480;
        p.rect(sx, gl - 112, 3, 112, IR[1]); p.rect(sx, gl - 112, 1, 112, IR[2]); p.rect(sx - 1, gl - 116, 5, 4, IR[1]); p.put(sx + 1, gl - 118, IR[2]);
        p.rect(sx + 5, gl - 96, 1, 96, IR[1]); p.rect(sx + 8, gl - 96, 1, 96, IR[1]); for (let y = gl - 94; y < gl; y += 5) p.rect(sx + 5, y, 4, 1, IR[1]);
        p.line(sx - 1, gl - 100, sx - 9, gl - 82, RU[2], 3); p.line(sx - 5, gl - 91, sx - 7, gl - 87, ST[3], 2);
        p.rect(sx - 7, gl - 98, 5, 6, IR[0]); p.put(sx - 6, gl - 96, RU[3]);
        mason(sx - 4, flat_(12, 6), ST, [], gl, 12, 6); }
      // 半埋的锈锅炉：铆接缝、锈穿的洞、折了的短烟囱、汽包
      { const x0 = 1560, len = 96, dia = 36, sunk = 10, yt = gl - dia + sunk;
        for (let j = 0; j < dia - sunk + 2; j++) { const s = j < 3 ? 3 : j < 9 ? 2 : j < 20 ? 1 : 0; for (let i = 0; i < len; i++) { const seam = i % 18 === 0; p.put(x0 + i, yt + j, seam ? (j % 3 === 1 ? RU[3] : RU[0]) : RU[s]); } }
        p.disc(x0, yt + dia / 2, 7, (x, y, a, b) => (b < -0.2 ? RU[3] : a < 0 ? RU[2] : RU[1]), dia / 2 - 1);
        p.disc(x0 + 62, yt + 12, 6, IR[0], 5); for (let k = -5; k <= 5; k++) p.put(x0 + 62 + k, yt + 17 - Math.round(Math.abs(k) * 0.3), RU[3]);
        p.rect(x0 + 30, yt - 13, 7, 13, RU[1]); p.rect(x0 + 30, yt - 13, 2, 13, RU[2]); p.line(x0 + 30, yt - 13, x0 + 38, yt - 17, RU[1], 2);
        p.disc(x0 + 78, yt, 6, (x, y, a, b) => (b > 0 ? null : a < 0 ? RU[3] : RU[2]), 5); }
      // 枯树 + 树上一只乌鸦
      { const tx = 1770; p.line(tx, gl, tx + 4, gl - 30, WD[1], 5); p.line(tx + 4, gl - 30, tx - 2, gl - 58, WD[1], 4); p.line(tx - 1, gl, tx + 3, gl - 30, WD[2]);
        p.line(tx + 3, gl - 34, tx + 30, gl - 52, WD[1], 2); p.line(tx + 18, gl - 44, tx + 22, gl - 60, WD[1]); p.line(tx - 2, gl - 56, tx - 18, gl - 70, WD[1], 2); p.line(tx - 1, gl - 58, tx + 6, gl - 74, WD[1]); p.line(tx + 4, gl - 26, tx - 16, gl - 36, WD[1], 2);
        p.rect(tx + 24, gl - 53, 4, 3, IR[0]); p.put(tx + 28, gl - 54, IR[0]); p.put(tx + 23, gl - 51, IR[0]); }
      // 翻倒的大车：车斗歪着、一只轮子还立着、一只躺平，车辕斜指着天
      { const cx = 1880;
        p.line(cx - 30, gl - 6, cx + 38, gl - 18, WD[1], 12); for (let k = 0; k < 68; k += 9) p.line(cx - 30 + k, gl - 12 - k * 0.18, cx - 30 + k, gl - k * 0.18, WD[0]); p.line(cx - 30, gl - 12, cx + 38, gl - 24, WD[2]);
        p.disc(cx - 12, gl - 14, 13, (x, y, a, b) => { const q = Math.hypot(a, b), an = Math.atan2(b, a); return q > 0.78 || q < 0.2 || Math.abs((((an / (TAU / 10)) % 1) + 1) % 1 - 0.5) < 0.12 ? WD[2] : null; });
        p.disc(cx + 62, gl - 2, 13, WD[1], 2); p.line(cx + 34, gl - 18, cx + 86, gl - 44, WD[1], 2); p.line(cx + 38, gl - 14, cx + 92, gl - 38, WD[1], 2); }
      mason(2060, steps([[0, 40], [12, 56], [26, 52], [40, 38], [56, 44], [70, 30], [84, 34], [100, 18], [112, 8], [120, 0]]), B, [[2086, gl, 16, 32]], gl);
      p.line(2130, gl - 30, 2178, gl, WD[1], 3); p.line(2129, gl - 31, 2176, gl - 1, WD[2]);   // 斜靠着的房梁
      tie(2072, gl - 40);
      bricks(2050, 2200, 24, 11);
      pole(2250, 52, 4, false); sag(2254, gl - 52, 2300, gl - 1, 6, IR[0]);
      rails(2380, 2480, (x) => (x < 2410 ? 0.12 : x < 2440 ? 1 : 0.3 + hash(x, 5) * 0.2));
      // 一路的荒草：一丛丛，高矮不一，草尖亮一格
      for (let x = 0; x < MW; x += 2) {
        const dense = 0.5 + 0.5 * Math.sin(x / 90) * Math.sin(x / 233 + 1);
        if (hash(x, 31) > 0.25 + dense * 0.6) continue;
        const h = 3 + Math.round(hash(x, 32) * 6 + dense * 8), lean = Math.round((hash(x, 33) - 0.3) * 4);
        p.line(x, gl + 1, x + lean, gl + 1 - h, hash(x, 34) < 0.5 ? G[2] : G[1]); p.put(x + lean, gl + 1 - h, G[4]);
        if (h > 7) { p.line(x + 1, gl + 1, x + 1 + lean * 2, gl + 3 - h, G[2]); p.put(x + 1 + lean * 2, gl + 3 - h, G[3]); }
      }
      S.tufts = []; for (let i = 0; i < 110; i++) S.tufts.push([Math.floor(hash(i, 14) * MW), Math.floor(hash(i, 15) * 6) + 6]);
      S.mid = p.done(); S.midY = y0;
    }
    S.floor = floorTex(L.gnd, (p, x, y) => {
      const d = y + F0;
      if (d < GROUND - 30) return d < F0 + 2 ? L.grass[0] : L.grass[1];
      if (d < GROUND - 26) return bayer(x, y) < (d - (GROUND - 30)) / 4 ? L.gnd[3] : L.grass[1];   // 枯草地和煤渣路之间只留一道抖动
      if (d < GROUND) return L.gnd[2];
      return null;
    }, [['#0c0a09', 0.035]], (p, r, Y) => {
      // 枯草簇、碎砖；路上的车辙、油污水洼（映一点天色和油光）、煤渣粒
      for (let i = 0; i < 420; i++) { const x = Math.floor(r() * TW), y = Math.floor(Y(556 + r() * 58)), c = r() < 0.6 ? L.grass[2] : L.grass[3]; p.put(x, y, c); p.put(x - 1, y - 1, c); p.put(x + 1, y - 2, c); if (r() < 0.3) p.put(x + 1, y - 3, L.grass[4]); }
      for (let i = 0; i < 40; i++) { const x = r() * TW, y = Y(560 + r() * 54); p.rect(x, y, 3, 2, r() < 0.5 ? L.brick[2] : L.brick[1]); p.rect(x, y + 2, 3, 1, L.brick[0]); }
      for (let x = 0; x < TW; x++) { if (hash(x >> 2, 3) < 0.85) p.put(x, Y(GROUND - 18), L.gnd[1]); if (hash(x >> 2, 5) < 0.85) p.put(x, Y(GROUND - 8), L.gnd[1]); }
      for (const px of [180, 610, 1010]) { const w = 30 + (px % 17); p.rect(px, Y(GROUND - 21), w, 3, L.puddle[0]); p.rect(px + 4, Y(GROUND - 21), Math.round(w * 0.35), 1, L.puddle[1]); p.rect(px + w - 9, Y(GROUND - 19), 4, 1, L.puddle[2]); }
      for (let i = 0; i < 60; i++) { const x = r() * TW, y = Y(GROUND - 25 + r() * 23); p.rect(x, y, r() < 0.5 ? 2 : 1, 1, L.gnd[4]); }
    });
    S.near = nearTex(1520, 64, (p) => {
      for (const [fx, lean] of [[160, 3], [470, -5], [1180, 2]]) { p.line(fx, 64, fx + lean, 6, L.near, 5); p.rect(fx + lean - 2, 4, 9, 3, L.near); }
      p.line(162, 18, 470, 24, L.near); p.line(162, 32, 300, 50, L.near); p.line(300, 50, 466, 40, L.near);   // 铁丝，有一根断了垂下来
      p.disc(760, 66, 30, (x, y, a, b) => { const q = Math.hypot(a, b), an = Math.atan2(b, a); return q > 0.78 || q < 0.22 || Math.abs((((an / (TAU / 12)) % 1) + 1) % 1 - 0.5) < 0.13 ? L.near : null; });   // 半埋的车轮
      p.line(980, 64, 1052, 10, L.near, 9); p.line(1046, 12, 1074, 4, L.near, 9);   // 斜插的弯工字梁
    }, L.rim);
    S.grass = []; { const r = rng(91); for (let i = 0; i < 80; i++) S.grass.push([r() * 1520, 12 + r() * 30, r() < 0.15 ? 'dock' : r() < 0.35 ? 'stalk' : 'blade', r() * TAU]); }
    S.grassFrames = Array.from({ length: 12 }, (_, f) => {
      const q = Pix(1520, 72, true), a = f / 12 * TAU, wind = Math.sin(a) * 0.7 + Math.sin(2 * a + 1) * 0.25, H0 = 71;
      for (const [u, hh, kind, ph] of S.grass) {
        const bend = (wind + Math.sin(a + ph) * 0.15) * hh * 0.3;
        for (let k = 0; k < hh; k++) { const ff = k / hh, x = u + bend * ff * ff; q.rect(Math.round(x), H0 - k, kind === 'dock' ? 2 : 1, 1, L.near); if (kind === 'blade' && k < hh * 0.55) q.put(Math.round(u + 3 + bend * 0.7 * ff * ff), H0 - k, L.near); }
        const tx = u + bend;
        if (kind === 'dock') for (let k = 0; k < 9; k++) q.rect(Math.round(tx + bend * 0.03 * k) - 1 - (k & 1), Math.round(H0 - hh - k * 1.5), 3 + (k & 1), 1, L.near);   // 酸模的种穗：一串小疙瘩
        if (kind === 'stalk') { q.line(tx, H0 - hh, tx - 4, H0 - hh - 6, L.near); q.line(tx, H0 - hh, tx + 3, H0 - hh - 7, L.near); }
      }
      return q.done();
    });
    // ---- 每帧 ----
    const sails = (g, x, y, t) => {   // 风车只剩骨架：一片还带着格栅、一片格栅掉了几根、一片折断、一片只剩光杆；被风吹得来回吱呀摆
      const a = 0.42 + Math.sin(t * 0.35) * 0.05 + Math.sin(t * 1.3) * 0.012, c = L.m2[0];
      const arm = (b, len, frame, gaps) => {
        for (let d = 2; d < len; d++) R(g, x + Math.cos(b) * d, y + Math.sin(b) * d, 1, 1, c);
        if (frame) for (let d = 7; d < len; d++) {
          if (!gaps || hash(d, 9) > 0.35) R(g, x + Math.cos(b) * d - Math.sin(b) * 4, y + Math.sin(b) * d + Math.cos(b) * 4, 1, 1, c);
          if (d % 4 === 0 && (!gaps || hash(d, 7) > 0.5)) for (let e = 1; e < 4; e++) R(g, x + Math.cos(b) * d - Math.sin(b) * e, y + Math.sin(b) * d + Math.cos(b) * e, 1, 1, c);
        }
      };
      arm(a, 28, true, false); arm(a + Math.PI / 2, 26, true, true); arm(a + Math.PI, 12, false); arm(a + Math.PI * 1.5, 27, false);
      R(g, x - 1, y - 1, 3, 3, c);
    };
    const sheet = (g, x, y, t) => {   // 墙头那片铁皮：上沿挂着，一阵风来就往右掀起来
      const gust = Math.max(0, Math.sin(t * 0.9)) ** 2, ang = gust * 0.9 + Math.sin(t * 7) * 0.1 * (0.3 + gust), RU = L.rust;
      for (let k = 0; k < 18; k++) { const ox = Math.round(Math.sin(ang) * k * 0.9), yy = y + Math.round(Math.cos(ang) * k); for (let i = 0; i < 12; i++) R(g, x + ox + i, yy, 1, 1, i === 0 ? RU[3] : i % 3 === 0 ? RU[1] : RU[2]); }
      R(g, x - 1, y - 1, 3, 2, L.iron[1]);
    };
    S.back = (g, vw, vh, oy, camx, t) => {
      const { skyW, skyY } = beginSky(g, S, vw, vh, oy);
      const [sc, hc, fx, fy, fr] = L.sun, sx = Math.round(skyW * fx - (S.panoYaw || 0) * skyW), sy = Math.round(fy - skyY);
      if (sx > -180 && sx < skyW + 180) {
        g.globalAlpha = 0.1; blob(g, sx, sy, fr * 3.6, hc); blob(g, sx, sy, fr * 2.2, hc); g.globalAlpha = 1; blob(g, sx, sy, fr, sc);
      }
      clouds(g, S, skyW, skyY, camx, t);
      birds(g, skyW, skyY, t + 5, 196, 38, L.crow, 1);
      g.restore();
      depthLayer(g, S, vw, oy, camx, 0.04, (vw, oy, lx, bottom) => {
        const rF = lx;
        strip(g, S.far, S.farY, rF, vw, oy, bottom);
        spots(S.farSmoke[0], rF, TW, vw, 160, (x) => smoke(g, x, S.farSmoke[1] - oy, t * 0.7, 2, L.smoke, 1.3, 110, 80));
      });
      depthLayer(g, S, vw, oy, camx, 0.15, (vw, oy, lx, bottom) => {
        const r2 = lx;
        strip(g, S.mid2, S.mid2Y, r2, vw, oy, bottom);
        spots(S.mill[0], r2, S.panoActive ? TW * 4 : TW, vw, 40, (x) => sails(g, x, S.mill[1] - oy, t));
      });
      depthLayer(g, S, vw, oy, camx, 0.45, (vw, oy, lx, bottom) => {
        const rM = lx, MW = S.mid.width;
        strip(g, S.mid, S.midY, rM, vw, oy, bottom);
        // 中景底下一直铺到画面底：起伏路线的镜头上下走、背景只跟一点，谷底时中景底边会浮到路面上方，下面接着是荒地（不能露天）
        const yb = S.midY + S.mid.height - oy;
        if (yb < bottom) {
          R(g, 0, yb, vw, bottom - yb, L.grass[1]);
          const yd = yb + 36;
          if (yd < bottom) { R(g, 0, yd + 1, vw, bottom - yd - 1, L.gnd[1]); g.fillStyle = L.gnd[1]; for (let x = 0; x < vw; x += 2) g.fillRect(x, yd, 1, 1); }   // 远一点的荒草地 → 近处的煤渣地，交界一行抖动
        }
        spots(S.sheet[0], rM, MW, vw, 30, (x) => sheet(g, x, S.sheet[1] - oy, t));
        g.fillStyle = L.grass[3];
        for (const [u, hh] of S.tufts) spots(u, rM, MW, vw, 10, (x) => { const s = Math.round(Math.sin(t * 2.2 + u) * 1.3 + Math.sin(t * 0.9) * 0.8); g.fillRect(x + s, GE - 1 - hh - oy, 1, hh); g.fillRect(x + s + 2, GE - hh - oy, 1, hh - 1); });
      });
    };
    // opt.groundAt = 起伏路线的地面高度：近景跟着地面走（见 nearFollow）；opt.near === false = 不画近景剪影（只留飘的灰）
    S.front = (g, vw, vh, oy, camx, t, opt) => {
      // 已移除废土前景荒草与近景杂物剪影，保留微弱飘灰氛围。
      const D = L.drift;
      for (let i = 0; i < D.n; i++) {
        const span = vw + 100, x = ((i * 173 + t * (D.vx + (i % 5) * 3) - camx * 1.1) % span + span) % span - 50;
        const ys = vh + 60, y = D.vy ? ((i * 97 + t * D.vy * (0.7 + (i % 4) * 0.15)) % ys + ys) % ys - 30 : vh * (0.2 + (i % 6) * 0.12) + Math.sin(t * 1.4 + i) * 14;
        g.globalAlpha = D.a; R(g, x, y, 1, 1, D.col[0]); if (i % 3 === 0) R(g, x - 1, y + 1, 2, 1, D.col[1]); g.globalAlpha = 1;
      }
    };
    return S;
  }

  // =====================================================================
  // 后巷（第一章 · 白教堂后巷）：窄、脏、挤。煤烟熏黑的三四层砖砌民房贴着街，一排排推拉窗，酒馆和挂三只铜球的当铺；
  // 窗户里探出头的、对面人行道上站着的都是围观的小黑煤球；当铺门口庄家摆着赔率黑板收注，放贷的掏着怀表盯人。
  // 天只剩屋顶上面一窄条，满街煤气灯。地面是湿的方石块路。两头的路障见下面的 barriers
  // =====================================================================
  function buildAlley() {
    const S = { id: 'alley' };
    const C = {
      sky: [[SKY0, '#121014'], [0, '#18161a'], [140, '#221e20'], [240, '#302824'], [320, '#3e3228'], [380, '#4a3a2a'], [HZ + 160, '#4a3a2a']],
      far: '#2a2224', farD: '#211b1d',
      brick: [['#241814', '#35231c', '#432d24', '#523a2e'], ['#22191a', '#33242a', '#402e32', '#4e3a3c'], ['#1e1a16', '#2e2820', '#3c3428', '#4a4132']],
      soot: '#110d0e', stone: ['#34302c', '#4a443e', '#5e5850'], wood: ['#1a130f', '#281d16', '#38291e'], iron: ['#121214', '#222428', '#383a40'],
      lit: ['#a0642a', '#d0923e', '#f0c070'], glass: ['#181c24', '#2a303a'], inside: '#120e0c',
      pub: ['#13241a', '#1e3426'], pawn: ['#151a2a', '#222a40'], gold: ['#7a5a24', '#b88a3a', '#e8c070'],
      gnd: ['#151311', '#201e1a', '#2a2722', '#36322c', '#45403a'], near: '#0b0909',
    };
    S.skyTop = C.sky[0][1];
    S.sky = skyTex(C.sky);
    S.clouds = [0, 1, 2].map(i => ({ img: cloud(240 + i * 60, 30 + i * 6, ['#241e20', '#2c2426', '#3a2e2a'], 61 + i), x: i * 520, y: 60 + i * 50, v: 4 + i, par: 0.02 }));
    // 远景：一大片屋顶和烟囱帽（伦敦东区的「烟囱森林」）+ 基督教堂的尖塔
    {
      const y0 = 150, p = Pix(TW, F0 - y0, true), r = rng(71), chim = [];
      for (let x = 0; x < TW;) {
        const w = 30 + Math.floor(r() * 50), top = 90 + Math.floor(r() * 40);
        p.rect(x, top, w, F0 - y0 - top, r() < 0.5 ? C.far : C.farD);
        if (r() < 0.5) for (let k = 0; k < w; k++) p.rect(x + k, top - Math.floor((w / 2 - Math.abs(k - w / 2)) * 0.5), 1, Math.floor((w / 2 - Math.abs(k - w / 2)) * 0.5) + 1, C.far);
        for (let k = 0; k < 2; k++) if (r() < 0.75) {   // 烟囱：砖垛 + 一排陶烟囱帽
          const cx = x + 4 + Math.floor(r() * (w - 18)), ch = 14 + Math.floor(r() * 16);
          p.rect(cx, top - ch, 14, ch, C.farD); p.rect(cx - 1, top - ch, 16, 2, C.far);
          for (let q = 0; q < 3; q++) p.rect(cx + 1 + q * 5, top - ch - 5, 3, 5, C.farD);
          if (r() < 0.6) chim.push([cx + 7, y0 + top - ch - 6]);
        }
        for (let wy = top + 10; wy < 200; wy += 14) for (let wx = x + 5; wx < x + w - 5; wx += 10) if (r() < 0.06) p.rect(wx, wy, 2, 3, '#6a4a2a');
        x += w;
      }
      p.rect(600, 20, 22, 160, C.farD); p.rect(596, 14, 30, 8, C.far);   // 尖塔
      for (let k = 0; k < 60; k++) p.rect(611 - k / 8, -46 + k, 1 + k / 4, 1, C.farD);
      p.disc(611, 60, 6, '#5a4430');
      S.far = p.done(); S.farY = y0; S.farChim = chim.slice(0, 7);
    }
    // 中远景：隔一条街的后排公寓，晾衣绳横着拉过去
    {
      const y0 = 250, p = Pix(TW, F0 - y0, true), r = rng(73);
      for (let x = 0; x < TW;) {
        const w = 70 + Math.floor(r() * 60), top = 20 + Math.floor(r() * 30);
        p.rect(x, top, w, F0 - y0 - top, '#1d1718'); p.rect(x, top, w, 3, '#262022');
        for (let wy = top + 14; wy < 240; wy += 34) for (let wx = x + 10; wx < x + w - 14; wx += 26) { p.rect(wx, wy, 10, 16, '#141012'); if (r() < 0.22) p.rect(wx + 1, wy + 1, 8, 14, '#5a3a20'); }
        x += w + 1;
      }
      for (let i = 0; i < 6; i++) {   // 晾衣绳：两头钉在墙上，下垂，挂着几件衣服
        const x0 = Math.floor(r() * TW), len = 120 + Math.floor(r() * 90), yy = 60 + Math.floor(r() * 80);
        for (let k = 0; k <= len; k++) p.put(x0 + k, yy + Math.round(Math.sin(k / len * Math.PI) * 10), '#2e2826');
        for (let k = 12; k < len - 10; k += 14 + Math.floor(r() * 10)) { const h = 8 + Math.floor(r() * 10), cy = yy + Math.round(Math.sin(k / len * Math.PI) * 10); p.rect(x0 + k, cy + 1, 7 + Math.floor(r() * 4), h, ['#3a3430', '#2e3236', '#3a2c2c'][k % 3]); }
      }
      S.mid2 = p.done(); S.mid2Y = y0;
    }
    // 中景：沿街一排民房（两屏宽，拉到最远也不重复）。记下窗、门、路灯的位置给动效、围观的人和氛围层用
    {
      const y0 = 150, MW = TW * 2, p = Pix(MW, F0 - y0, true), r = rng(79), Y = (wy) => wy - y0;
      const wins = [], lamps = [], chims = [], laundry = [];
      const FLOOR_H = 62, GROUND_Y = Y(GE);
      let x = 0, idx = 0;
      while (x < MW) {
        let w = 130 + Math.floor(r() * 50); if (MW - x < 230) w = MW - x;
        const shop = idx === 2 ? 'pub' : idx === 6 ? 'pawn' : idx === 11 ? 'pub' : idx === 14 ? 'pawn' : null;
        const floors = 3 + (r() < 0.45 ? 1 : 0), top = GROUND_Y - floors * FLOOR_H - 12, B = C.brick[idx % 3];
        // 砖墙：错缝砖、偶尔一块深浅，越往上越被煤烟熏黑（抖动过渡），窗台下面一道道黑色水渍
        for (let yy = top; yy < GROUND_Y; yy++) {
          const row = Math.floor((yy - top) / 5), mortar = (yy - top) % 5 === 4, soot = 1 - (yy - top) / (GROUND_Y - top);
          for (let xx = x; xx < x + w; xx++) {
            const joint = ((xx - x + (row % 2 ? 6 : 0)) % 12) === 0, v = hash(Math.floor((xx - x + (row % 2 ? 6 : 0)) / 12) + idx * 50, row);
            p.put(xx, yy, mortar || joint ? B[0] : v > 0.93 ? B[2] : v < 0.06 ? B[0] : bayer(xx, yy) < soot * 0.55 ? B[0] : B[1]);
          }
        }
        p.rect(x, top - 6, w, 6, C.stone[1]); p.rect(x, top - 6, w, 1, C.stone[2]); p.rect(x, top, w, 2, C.soot);   // 檐口
        p.rect(x, top - 10, w, 4, B[1]);   // 女儿墙
        for (const cx of [x + 14 + Math.floor(r() * (w - 46))]) {   // 烟囱垛 + 陶烟囱帽
          p.rect(cx, top - 40, 24, 30, B[1]); p.rect(cx - 2, top - 42, 28, 3, C.stone[1]);
          for (let q = 0; q < 4; q++) { p.rect(cx + 1 + q * 6, top - 50, 4, 8, '#5a3a2a'); p.rect(cx + 1 + q * 6, top - 50, 4, 1, '#7a5238'); }
          chims.push([cx + 12, y0 + top - 52]);
        }
        p.rect(x + w - 4, top, 3, GROUND_Y - top, C.iron[1]); for (let yy = top + 20; yy < GROUND_Y; yy += 40) p.rect(x + w - 5, yy, 5, 2, C.iron[2]);   // 落水管
        // 楼层腰线 + 推拉窗（石过梁 + 窗台，上下两扇，玻璃格；三成亮灯）
        const nWin = w > 160 ? 3 : 2;
        for (let f = 1; f < floors; f++) {
          const fy = GROUND_Y - f * FLOOR_H - FLOOR_H;
          p.rect(x, fy + FLOOR_H - 2, w, 2, C.stone[0]);
          for (let k = 0; k < nWin; k++) {
            const wx = x + Math.round((k + 0.5) * w / nWin) - 10, wy = fy + 14, ww = 20, wh = 34, lit = r() < 0.32, open = !lit && r() < 0.45 && f <= 2;
            p.rect(wx - 3, wy - 4, ww + 6, 4, C.stone[1]); p.rect(wx - 3, wy - 4, ww + 6, 1, C.stone[2]);
            p.rect(wx - 2, wy + wh, ww + 4, 3, C.stone[1]); p.rect(wx - 2, wy + wh + 3, ww + 4, 1, C.stone[0]);
            for (let k2 = 0; k2 < 14; k2 += 2) if (hash(wx, k2) < 0.6) p.rect(wx + 2 + k2, wy + wh + 4, 1, 4 + Math.floor(hash(k2, wx) * 10), C.soot);   // 水渍
            p.rect(wx, wy, ww, wh, C.wood[0]);
            if (open) {   // 下扇推上去了：下半截是黑洞洞的屋里（有人探头），上半截是重叠的两扇玻璃
              p.rect(wx + 2, wy + 2, ww - 4, 14, C.glass[1]); p.rect(wx + 2, wy + 9, ww - 4, 2, C.wood[1]); p.rect(wx + 9, wy + 2, 2, 14, C.wood[1]);
              p.rect(wx + 2, wy + 17, ww - 4, wh - 19, C.inside);
            } else {
              const gc = lit ? C.lit : null;
              p.rect(wx + 2, wy + 2, ww - 4, wh - 4, gc ? gc[0] : C.glass[0]);
              if (gc) { p.rect(wx + 2, wy + 2, ww - 4, 10, gc[1]); p.rect(wx + 4, wy + 4, 5, 5, gc[2]); }
              else for (let q = 0; q < 8; q++) p.put(wx + 4 + q, wy + 12 - q, C.glass[1]);
              p.rect(wx + 9, wy + 2, 2, wh - 4, C.wood[1]); p.rect(wx + 2, wy + 16, ww - 4, 2, C.wood[1]);
            }
            wins.push({ x: wx, y: y0 + wy, w: ww, h: wh, lit, open, f });
          }
          if (f === 2 && r() < 0.5) laundry.push([x + 10, y0 + fy + 8, w - 20]);
        }
        // 底层：门（台阶 + 扇形气窗）、窗，或者铺面
        const gy = GROUND_Y - FLOOR_H;
        if (shop) {
          const P2 = shop === 'pub' ? C.pub : C.pawn;
          p.rect(x + 4, gy + 4, w - 8, 12, P2[0]); p.rect(x + 4, gy + 4, w - 8, 1, P2[1]);
          for (let k = x + 14; k < x + w - 14; k += 7) p.rect(k, gy + 8, 4, 4, C.gold[1]);   // 招牌上的描金字（只是笔画，不写字）
          p.rect(x + 8, gy + 18, w - 16, FLOOR_H - 18, P2[0]);
          for (let k = 0; k < 2; k++) { const sx = x + 14 + k * Math.floor((w - 28) / 2), sw = Math.floor((w - 28) / 2) - 8; p.rect(sx, gy + 22, sw, 30, shop === 'pub' ? C.lit[0] : C.glass[0]); if (shop === 'pub') { p.rect(sx, gy + 22, sw, 12, C.lit[1]); for (let q = sx + 6; q < sx + sw; q += 8) p.rect(q, gy + 22, 1, 30, P2[0]); } else for (let q = sx + 6; q < sx + sw; q += 8) p.rect(q, gy + 22, 2, 30, C.iron[1]); wins.push({ x: sx, y: y0 + gy + 22, w: sw, h: 30, lit: shop === 'pub', f: 0, shop }); }
          if (shop === 'pawn') { const bx = x + w / 2; p.rect(bx - 1, gy - 18, 2, 14, C.iron[2]); p.rect(bx - 12, gy - 18, 24, 2, C.iron[2]); S.pawn = (S.pawn || []).concat([[x + w / 2, y0 + gy - 16, x, w]]); }   // 三只铜球挂在动效里
          else { p.rect(x + w - 30, gy - 22, 22, 2, C.iron[2]); S.pubSign = (S.pubSign || []).concat([[x + w - 20, y0 + gy - 20]]); }
        } else {
          const dx = x + 16 + Math.floor(r() * (w - 70));
          p.rect(dx - 3, gy + 6, 28, FLOOR_H - 6, C.stone[0]); p.rect(dx, gy + 14, 22, FLOOR_H - 14, ['#2a1814', '#14202a', '#1c1c14'][idx % 3]);
          p.disc(dx + 11, gy + 14, 11, C.glass[0], 6); p.rect(dx + 2, gy + 30, 18, 1, C.wood[0]); p.rect(dx + 2, gy + 44, 18, 1, C.wood[0]); p.put(dx + 17, gy + 38, C.gold[1]);
          p.rect(dx - 5, GROUND_Y - 3, 32, 3, C.stone[1]); p.rect(dx - 5, GROUND_Y - 3, 32, 1, C.stone[2]);
          const wx = dx > x + w / 2 ? x + 14 : x + w - 40, lit = r() < 0.4;
          p.rect(wx, gy + 18, 24, 30, C.wood[0]); p.rect(wx + 2, gy + 20, 20, 26, lit ? C.lit[0] : C.glass[0]); if (lit) p.rect(wx + 2, gy + 20, 20, 8, C.lit[1]); p.rect(wx + 11, gy + 20, 2, 26, C.wood[1]);
          wins.push({ x: wx + 2, y: y0 + gy + 20, w: 20, h: 26, lit, f: 0 });
          if (r() < 0.6) { const px = (dx > x + w / 2 ? dx + 40 : dx - 44), pw = 26 + Math.floor(r() * 10); p.rect(px, gy + 14, pw, 34, '#4a4234'); p.rect(px + 3, gy + 18, pw - 6, 3, '#2a221c'); for (let q = 0; q < 4; q++) p.rect(px + 3, gy + 25 + q * 5, pw - 6 - (q % 2) * 8, 1, '#2a221c'); p.rect(px + pw - 6, gy + 40, 6, 8, B[1]); }   // 贴在墙上的旧海报（一角撕掉）
        }
        x += w; idx++;
      }
      // 对面人行道：石板 + 路沿 + 排水沟；煤气路灯
      p.rect(0, GROUND_Y, MW, F0 - GE, C.stone[0]);
      for (let k = 0; k < MW; k += 22) p.rect(k, GROUND_Y, 1, F0 - GE - 3, C.gnd[1]);
      p.rect(0, Y(F0) - 3, MW, 2, C.stone[2]); p.rect(0, Y(F0) - 1, MW, 1, C.soot);
      for (let lx = 150; lx < MW; lx += 330) {
        p.rect(lx, GROUND_Y - 78, 3, 78, C.iron[1]); p.rect(lx - 2, GROUND_Y - 6, 7, 6, C.iron[1]); p.rect(lx - 5, GROUND_Y - 62, 13, 2, C.iron[1]);
        p.rect(lx - 4, GROUND_Y - 92, 11, 14, C.iron[1]); p.rect(lx - 3, GROUND_Y - 90, 9, 10, C.lit[1]); p.rect(lx - 5, GROUND_Y - 94, 13, 3, C.iron[2]);
        lamps.push([lx + 1, y0 + GROUND_Y - 85]);
      }
      // 庄家的摊子：当铺门口一张折叠桌 + 画架上的赔率黑板（粉笔划的几行赔率，只是笔画）
      S.bookies = (S.pawn || []).map(([bx, , hx, hw]) => {
        const tx = Math.round(hx + hw + 18 > MW - 60 ? hx - 60 : hx + hw - 40);
        p.rect(tx, GROUND_Y - 14, 30, 3, C.wood[2]); p.rect(tx + 2, GROUND_Y - 11, 2, 11, C.wood[1]); p.rect(tx + 26, GROUND_Y - 11, 2, 11, C.wood[1]);
        p.rect(tx + 4, GROUND_Y - 17, 6, 3, '#d8d0b8'); p.rect(tx + 14, GROUND_Y - 16, 4, 2, C.gold[1]); p.rect(tx + 19, GROUND_Y - 16, 4, 2, C.gold[1]);   // 账本、几摞硬币
        const ex = tx - 32;
        p.line(ex, GROUND_Y, ex + 10, GROUND_Y - 46, C.wood[1]); p.line(ex + 24, GROUND_Y, ex + 14, GROUND_Y - 46, C.wood[1]);
        p.rect(ex - 2, GROUND_Y - 46, 28, 26, C.wood[1]); p.rect(ex, GROUND_Y - 44, 24, 22, '#1c2420');
        for (let q = 0; q < 4; q++) { p.rect(ex + 3, GROUND_Y - 41 + q * 5, 8, 1, '#c8c8b8'); p.rect(ex + 14, GROUND_Y - 41 + q * 5, 2 + (q * 3) % 7, 1, '#c8c8b8'); }
        return tx;
      });
      S.mid = p.done(); S.midY = y0; S.wins = wins; S.lamps = lamps; S.chims = chims; S.laundry = laundry;
      S.sills = wins.filter(w => !w.open);
    }
    // 围观的煤球：窗里探头的（开着的窗）、对面人行道上的人群、当铺门口的庄家和放贷的
    {
      const r = rng(83), MW = TW * 2;
      S.watch = S.wins.filter(w => w.open).map((w, i) => ({ w, ch: SA.Coal && SA.Coal.crew(`win${i}`), ph: r() * TAU, look: r() < 0.5 ? 1 : -1 }));
      S.crowd = [];
      for (let u = 40; u < MW; u += 30 + Math.floor(r() * 70)) {
        if (S.bookies.some(tx => Math.abs(u - tx) < 70)) continue;
        const n = 1 + Math.floor(r() * 3);
        for (let k = 0; k < n; k++) S.crowd.push({ u: u + k * 13, ch: SA.Coal && SA.Coal.crew(`street${u}-${k}`), ph: r() * TAU, look: r() < 0.5 ? 1 : -1 });
      }
      const BOOKIE = { id: 'bookie', name: SA.Config.text("scenes_1b90bfffb937"), tint: 'plum', eyes: 2, iris: 'ink', acc: [['cravat', { color: '#e8e0d0' }], ['monocle'], ['topHat', { color: '#141418', band: '#8a2a2a' }]] };
      const SHARK = { id: 'shark', name: SA.Config.text("scenes_cd091c5432fc"), tint: 'ash', eyes: 2, iris: 'ink', item: 'watch', acc: [['handlebar', { color: '#2a2a2a' }], ['bowler', { color: '#141418' }]] };
      S.gang = S.bookies.flatMap((tx) => [
        { u: tx + 4, ch: BOOKIE, role: 'bookie', look: 1 }, { u: tx + 40, ch: SHARK, role: 'shark', look: -1 },
        { u: tx + 64, ch: SA.Coal && SA.Coal.crew(`punter${tx}a`), role: 'punter', look: -1, ph: 1 }, { u: tx + 78, ch: SA.Coal && SA.Coal.crew(`punter${tx}b`), role: 'punter', look: -1, ph: 2.5 },
      ]);
    }
    S.floor = floorTex(C.gnd, (p, x, y) => {
      const d = y + F0;
      if (d < GROUND) {   // 方石块路（伦敦的 setts）：一排排错缝的圆角石块，越近越大
        const k = (d - F0) / (GROUND - F0), rowH = Math.round(5 + k * 5), rowI = Math.floor(Math.log(1 + (d - F0) / 5) * 6), ry = (d - F0) % rowH;
        const bw = Math.round(9 + k * 8), off = rowI % 2 ? Math.floor(bw / 2) : 0, bx = (x + off) % bw;
        if (ry === 0 || bx === 0) return C.gnd[0];
        const v = hash(Math.floor((x + off) / bw), rowI);
        if (ry === 1 && bx > 1) return v < 0.3 ? C.gnd[4] : C.gnd[3];
        return v < 0.18 ? C.gnd[1] : v > 0.85 ? C.gnd[3] : C.gnd[2];
      }
      return null;
    }, [['#0f0d0c', 0.03]], (p, r, Yf) => {
      for (const px of [180, 520, 860, 1130]) { const py = Yf(600 + (px % 4) * 9); p.disc(px, py, 26 + (px % 3) * 8, (x, y, a, b) => (b < -0.2 ? '#2a2a2e' : '#1c1c22'), 3); p.rect(px - 10, py - 1, 14, 1, '#6a5030'); p.rect(px + 6, py + 1, 6, 1, '#4a3a28'); }   // 映着路灯的水洼
      for (let x = 0; x < TW; x++) if (hash(x >> 2, 9) < 0.7) p.put(x, Yf(GROUND - 4), C.gnd[0]);   // 车辙
    });
    S.near = nearTex(1500, 64, (p) => {
      for (const bx of [160, 760, 1240]) { p.rect(bx, 20, 12, 44, C.near); p.disc(bx + 6, 20, 7, C.near, 5); p.rect(bx - 2, 30, 16, 3, C.near); }   // 系马桩
      p.rect(420, 50, 90, 14, C.near); for (let k = 0; k < 90; k += 8) p.rect(420 + k, 46, 3, 4, C.near);   // 排水沟铁篦子
      p.rect(980, 30, 40, 34, C.near); p.line(978, 30, 1022, 64, C.near, 2);   // 摔破的木箱
    }, ['#4a3a28', '#241c14']);
    // ---- 每帧 ----
    const crowdCache = {};
    const sprite = (ch, pose, expr, look, key) => { const k = `${key}|${pose}|${expr}|${look}`; return crowdCache[k] || (crowdCache[k] = ch ? SA.Coal.draw(ch, { size: 'sprite', pose, expr, look }) : document.createElement('canvas')); };
    S.back = (g, vw, vh, oy, camx, t) => {
      const { skyW, skyY } = beginSky(g, S, vw, vh, oy);
      clouds(g, S, skyW, skyY, camx, t);
      g.restore();
      depthLayer(g, S, vw, oy, camx, 0.05, (vw, oy, lx, bottom) => {
        strip(g, S.far, S.farY, lx, vw, oy, bottom);
        for (const [u, y] of S.farChim) spots(u, lx, TW, vw, 60, (x) => smoke(g, x, y - oy, t, u, ['#2e2628', '#3a3032'], 0.7, 60, 26));
      });
      depthLayer(g, S, vw, oy, camx, 0.18, (vw, oy, lx, bottom) => {
        strip(g, S.mid2, S.mid2Y, lx, vw, oy, bottom);
      });
      depthLayer(g, S, vw, oy, camx, 0.45, (vw, oy, lx, bottom) => {
        strip(g, S.mid, S.midY, lx, vw, oy, bottom);
        const rot = lx, MW = S.mid.width;
        const mapMid = (u, width, pad, cb) => {
          if (S.panoActive && typeof panoMapped === 'function') {
            panoMapped(S.mid, u, width, (mu, per) => spots(mu, rot, per, vw, pad, cb));
          } else spots(u, rot, MW, vw, pad, cb);
        };
        for (const [u, y] of S.chims) mapMid(u, 4, 80, (x) => smoke(g, x, y - oy, t, u, ['#2a2224', '#3e3436'], 1, 80, 34));
        // 路灯火苗
        for (const [u, y] of S.lamps) mapMid(u, 4, 20, (x) => { R(g, x - 2, y - oy, 5, 6 + (Math.sin(t * 11 + u) > 0 ? 1 : 0), '#f4cc7a'); R(g, x - 1, y + 1 - oy, 3, 3, '#fff0c0'); });
        // 晾衣绳：衣服随风晃
        for (const [u, y, len] of S.laundry) mapMid(u, len, len + 10, (x) => {
          g.fillStyle = '#2a2420';
          for (let k = 0; k <= len; k += 2) g.fillRect(Math.round(x + k), Math.round(y - oy + Math.sin(k / len * Math.PI) * 8), 2, 1);
          for (let k = 10, i = 0; k < len - 10; k += 18, i++) { const sw = Math.round(Math.sin(t * 2 + i + u) * 1.5), cy = y - oy + Math.sin(k / len * Math.PI) * 8; R(g, x + k + sw, cy + 1, 8, 9 + (i % 3) * 3, ['#5a524a', '#3a4450', '#5a3a3a', '#6a6250'][i % 4]); }
        });
        // 当铺门口挂的三只铜球，轻轻晃
        for (const [u, y] of S.pawn || []) mapMid(u, 16, 20, (x) => {
          const a = Math.sin(t * 1.4) * 1.5;
          for (const [dx, dy] of [[-8, 6], [8, 6], [0, 14]]) { g.fillStyle = '#1a1612'; g.fillRect(Math.round(x + dx + a * 0.5), y - oy, 1, dy); blob(g, x + dx + a, y - oy + dy + 3, 4, '#b88a3a'); R(g, x + dx + a - 2, y - oy + dy + 1, 2, 2, '#e8c070'); }
        });
        for (const [u, y] of S.pubSign || []) mapMid(u, 18, 20, (x) => { const a = Math.round(Math.sin(t * 1.1 + u) * 1.2); R(g, x - 9 + a, y - oy + 2, 18, 14, '#1e3426'); R(g, x - 9 + a, y - oy + 2, 18, 1, '#b88a3a'); R(g, x - 5 + a, y - oy + 7, 10, 4, '#b88a3a'); });
        // 窗里探头的：裁在开着的那半扇窗里，身子随着比赛一起一伏，偶尔挥手
        for (const W0 of S.watch) mapMid(W0.w.x, W0.w.w, 30, (x) => {
          const w = W0.w, cheer = Math.sin(t * 0.9 + W0.ph) > 0.7, bob = Math.round(Math.max(0, Math.sin(t * 2.2 + W0.ph)) * 2);
          g.save(); g.beginPath(); g.rect(x + 2, w.y + 17 - oy, w.w - 4, w.h - 19); g.clip();
          g.drawImage(sprite(W0.ch, cheer ? 'cheer' : 'idle', cheer ? 'happy' : 'normal', W0.look, `w${w.x}`), Math.round(x + w.w / 2 - 20), Math.round(w.y + w.h - 30 - bob - oy));
          g.restore();
        });
        // 对面人行道上的人群：正式战斗交由四面均衡动态观众层统一绘制；沙箱测试保留原列表
        if (!S.panoActive) for (const P1 of S.crowd) spots(P1.u, rot, MW, vw, 30, (x) => {
          const cheer = Math.sin(t * 0.7 + P1.ph * 3) > 0.6, bob = Math.round(Math.max(0, Math.sin(t * 2.4 + P1.ph)) * 2);
          const viewer = sprite(P1.ch, cheer ? 'cheer' : (P1.ph > 4 ? 'point' : 'idle'), cheer ? 'happy' : 'normal', P1.look, `c${P1.u}`);
          const top = Math.round(GE - 33 - bob - oy);
          g.drawImage(viewer, Math.round(x - 20), top);
          if (SA.Animals && P1 === animal('alley:owner', S.crowd)) {
            animalPaint(g, animal('alley:head', ['mouse', 'siam', 'soot'], 0.65), x, top + headTop(viewer), 5, t, P1.look);
          }
        });
        // 庄家（礼帽 + 单片眼镜，举着赌票吆喝）、放贷的（圆顶礼帽 + 八字胡，掏怀表）、两个下注的举着票
        for (const G1 of S.gang) mapMid(G1.u, 14, 30, (x) => {
          const beat = Math.floor(t * 1.6 + (G1.ph || 0)) % 4;
          const pose = G1.role === 'bookie' ? (beat < 2 ? 'wave' : 'point') : G1.role === 'shark' ? 'hold' : (beat === 1 ? 'cheer' : 'idle');
          const y = Math.round(GE - 33 - oy - (G1.role === 'punter' && beat === 1 ? 2 : 0));
          g.drawImage(sprite(G1.ch, pose, G1.role === 'shark' ? 'normal' : beat === 1 ? 'happy' : 'normal', G1.look, `g${G1.u}`), Math.round(x - 20), y);
          if (G1.role === 'bookie' && beat < 2) R(g, x + 6, y + 6, 4, 5, '#e8e0c8');   // 举着的赌票
          if (G1.role === 'punter' && beat === 1) R(g, x - 12, y + 4, 4, 5, '#e8e0c8');
          if (G1.role === 'bookie') { const f = (t * 0.8) % 1; if (f < 0.4) R(g, x + 24 + f * 30, y + 14 - Math.sin(f / 0.4 * Math.PI) * 10, 2, 2, '#e8c070'); }   // 抛给放贷的一枚硬币
        });
      });
    };
    S.front = () => {
      // 已移除后巷前景箱柜与遮挡剪影。
    };
    return S;
  }

  // =====================================================================
  // 伦敦郊区（第二章）：泰晤士河上游的河畔郊外，夏天午后（参考从里士满山远眺圣保罗的那条视线）。
  // 远景：地平线上一溜蓝灰色的伦敦——水晶宫的玻璃拱顶和两座水塔、圣保罗的圆顶、威斯敏斯特宫和钟楼、塔桥，夹着工厂烟囱和教堂尖塔；
  //       地标都在纹理前 1300 像素里（镜头拉到最远时右边接的是没有地标的市郊，不会看到第二座圣保罗）。
  // 中远景：对岸连成片的树林、一座白色庄园、村里的教堂塔；下面是泰晤士河（树林倒影、波光），赭红帆的驳船慢慢漂、小蒸汽艇突突开过、两只天鹅。
  // 中景：这边河岸的垂柳和橡树、纤道（碎石小路）、栈桥、船屋、木栅栏。围观的人很少：树下野餐的一对、栈桥上钓鱼的（偶尔回头看）、
  //       拴在栈桥边小划艇里的孩子、骑高轮自行车来回溜达的绅士；两头路障上各坐一个（见 barriers）。
  // 地面：草地 + 一条碎石路（两道车辙，中间长着草），车就在碎石路上打。两头的路障是关上的收费栅门 + 树篱 + 草捆（见 barricade）
  // =====================================================================
  function buildSuburb() {
    const S = { id: 'suburb' };
    const C = {
      sky: [[SKY0, '#33435a'], [20, '#3a4b5e'], [150, '#475869'], [240, '#556573'], [310, '#64717a'], [360, '#757f7e'], [400, '#878b7c'], [HZ + 160, '#878b7c']],
      cloud: ['#5a6670', '#6a757d', '#8c928e'],
      city: ['#4e5b63', '#56636b', '#606c72', '#74808a'],   // 地标暗部 / 地标 / 普通街区（更远更淡）/ 朝太阳的受光边
      glass: ['#5e6c72', '#6e7c82', '#8c9a9a'], clock: '#868c7e', land: ['#5c6665', '#646e6c'], farTree: ['#52605c', '#5a6763'],
      bank: ['#222c23', '#28332a', '#2f3c30', '#3a4938'], field: ['#3b4835', '#44523c'],
      house: ['#686659', '#7a776a', '#3c4046', '#363a38'], church: ['#55564e', '#62625a'], cottage: '#4a3c34',
      water: ['#2e3d44', '#36474e', '#405259', '#566a6e', '#7a8a8a'], refl: ['#1f2925', '#25302a'],
      grass: ['#253020', '#2c3824', '#344229', '#3e4d30', '#4a5a38'],
      leaf: ['#1c271b', '#233121', '#2c3c27', '#37482e'], willow: ['#283823', '#30432a', '#3b5132', '#475f3b'],
      trunk: ['#1b1713', '#27211a', '#352d22'], wood: ['#231a13', '#32261b', '#433424', '#544230'], iron: ['#16181a', '#24272a', '#34383c'],
      reed: ['#2f3622', '#3c432a', '#4c5233', '#3a2a1e'],
      gravel: ['#33312a', '#3e3b32', '#49453a', '#555043', '#625c4d', '#6e6856'], soil: ['#1b1813', '#25211a', '#2f2a20', '#463f30', '#57503f'],
      cloth: ['#5a3430', '#76695a'], sail: ['#5e3626', '#6e4430', '#4a2c20'], near: '#0c100b',
    };
    S.skyTop = C.sky[0][1];
    S.sky = skyTex(C.sky);
    S.clouds = [0, 1, 2, 3, 4, 5].map(i => ({ img: cloud(150 + (i % 3) * 60, 34 + (i % 2) * 12, C.cloud, 121 + i), x: i * 330, y: i < 4 ? 50 + (i % 3) * 64 : -260 + (i - 4) * 120, v: 3 + (i % 3) * 1.5, par: 0.015 }));
    // 远处往城里飞的小飞艇
    S.airship = (() => {
      const p = Pix(40, 14), [, cM, cB] = C.city;
      p.disc(18, 5, 17, (x, y, a, b) => (b < -0.3 ? cB : cM), 5); p.rect(33, 2, 3, 6, cM); p.rect(31, 4, 7, 2, cM);
      p.rect(14, 10, 9, 3, C.city[0]); p.line(15, 9, 14, 10, cM); p.line(21, 9, 22, 10, cM);
      return p.done();
    })();
    // ---- 远景：伦敦天际线（两屏宽，地标都在前 1300 像素）----
    {
      const y0 = 290, FW = TW * 2, h = F0 - y0, p = Pix(FW, h, true), r = rng(101), BL = 128;   // BL = 城市地平线（世界 y 418）
      const [cD, cM, cB, cL] = C.city, lit = (x, y, hh) => p.rect(x, y, 1, hh, cL);   // 朝左（朝太阳）的一道受光边
      for (let x = 0; x < FW; x++) { const top = BL + Math.round(ridge(x, 1, [[1.5, 3], [1, 8]], 0.4)); for (let y = top; y < h; y++) p.put(x, y, y === top ? C.land[1] : C.land[0]); }   // 城市脚下的远地
      // 普通街区：平顶 / 坡顶的楼、烟囱垛；地标那几段让开；1500 以后渐渐矮下去变成市郊（夹着树丛）
      const skip = [[60, 300], [996, 1206]];
      for (let x = 0; x < FW;) {
        const sk = skip.find(([a, b]) => x >= a && x < b); if (sk) { x = sk[1]; continue; }
        const w = 8 + Math.floor(r() * 18), sub = x > 1500 ? Math.min(1, (x - 1500) / 600) : 0, hh = Math.max(3, Math.round((5 + r() * 14) * (1 - sub * 0.65)));
        if (sub > 0.3 && r() < sub * 0.6) { p.disc(x + w / 2, BL - 4, w / 2 + 2, (xx, yy, a, b) => (yy > BL ? null : b < -0.3 && a < 0 ? C.farTree[1] : C.farTree[0]), 7 + r() * 4); x += w; continue; }
        p.rect(x, BL - hh, w, hh + 1, cB);
        if (r() < 0.35) for (let k = 0; k < w; k++) { const rh = Math.floor((w / 2 - Math.abs(k + 0.5 - w / 2)) * 0.6); if (rh > 0) p.rect(x + k, BL - hh - rh, 1, rh, cB); }
        else if (r() < 0.5) p.rect(x + 2 + Math.floor(r() * (w - 5)), BL - hh - 3, 2, 3, cM);
        x += w;
      }
      // 工厂烟囱（冒烟）、雷恩式教堂尖塔、两座储气罐
      const chim = [];
      const stack = (x, hh) => { p.rect(x, BL - hh, 3, hh, cM); p.rect(x - 1, BL - hh, 5, 1, cD); chim.push([x + 1, y0 + BL - hh - 1]); };
      const spire = (x, hh) => { const th = Math.round(hh * 0.5), sh = hh - th; p.rect(x - 2, BL - th, 5, th, cM); lit(x - 2, BL - th, th); for (let k = 0; k < sh; k++) { const w = Math.max(1, Math.round(3 * (1 - k / sh))); p.rect(x - Math.floor(w / 2), BL - th - k - 1, w, 1, cM); } };
      for (const [x, hh] of [[332, 30], [590, 26], [962, 32], [1290, 28], [1452, 24], [1588, 22]]) stack(x, hh);
      for (const [x, hh] of [[366, 34], [560, 40], [646, 30], [930, 36], [1230, 32], [1530, 28], [1820, 26], [2160, 24]]) spire(x, hh);
      for (const gx of [1330, 1362]) { p.rect(gx, BL - 13, 26, 14, cB); p.rect(gx, BL - 13, 26, 1, cM); for (let k = 0; k <= 26; k += 6) p.rect(gx + k, BL - 22, 1, 22, cM); p.rect(gx, BL - 22, 27, 1, cM); }
      // 水晶宫：小山上一长溜玻璃厅（两层台阶、亮一阶的玻璃、每 3px 一根竖框），正中和两头是朝外的半圆拱；两头是布鲁内尔的两座水塔
      for (let x = 60; x < 300; x++) { const k = (x - 180) / 120, hy = Math.round(13 * (1 - k * k)); if (hy > 0) { p.rect(x, BL - hy, 1, hy, C.land[0]); p.put(x, BL - hy, C.land[1]); } }
      const [g0, g1, g2] = C.glass;
      p.rect(110, BL - 22, 140, 12, g1); p.rect(118, BL - 28, 124, 6, g1); p.rect(122, BL - 30, 116, 2, g2);
      for (let x = 111; x < 250; x += 3) p.rect(x, x > 118 && x < 242 ? BL - 27 : BL - 21, 1, x > 118 && x < 242 ? 17 : 11, g0);
      p.rect(110, BL - 17, 140, 1, g0); p.rect(110, BL - 23, 140, 1, g2); p.rect(110, BL - 10, 140, 2, cM);
      for (const [ax, ar] of [[180, 16], [132, 8], [228, 8]]) p.disc(ax, BL - 28, ar, (x, y, a, b) => (y >= BL - 28 ? null : Math.hypot(a, b) > 0.82 ? (a < 0.2 ? g2 : g0) : Math.abs(Math.atan2(b, a) / (Math.PI / 6) % 1) < 0.18 ? g0 : g1), ar);
      for (const wx of [94, 262]) { p.rect(wx, BL - 52, 4, 46, cM); lit(wx, BL - 52, 46); p.rect(wx - 1, BL - 56, 6, 4, cM); p.rect(wx + 1, BL - 59, 2, 3, cM); }
      S.glass = [110, 250, y0 + BL - 22, 11];
      // 圣保罗大教堂：中殿 + 西端塔楼 + 东端半圆后殿，鼓座一圈柱廊，穹顶左上受光，顶上采光亭、金球、十字
      const SP = 470;
      p.rect(SP - 48, BL - 26, 98, 27, cM); p.rect(SP - 48, BL - 27, 98, 1, cD); lit(SP - 48, BL - 26, 26);
      for (let x = SP - 44; x < SP + 46; x += 6) { p.rect(x, BL - 21, 1, 4, cD); p.rect(x, BL - 12, 1, 4, cD); }
      p.rect(SP - 58, BL - 50, 12, 51, cM); lit(SP - 58, BL - 50, 50); p.rect(SP - 56, BL - 58, 8, 8, cM); p.disc(SP - 52, BL - 59, 4, cM, 3); p.rect(SP - 53, BL - 66, 2, 5, cM);
      for (let y = BL - 44; y < BL - 28; y += 6) p.rect(SP - 54, y, 1, 3, cD);
      p.disc(SP + 50, BL - 13, 8, (x) => (x < SP + 50 ? null : cM), 13);
      p.rect(SP - 18, BL - 44, 36, 18, cM); for (let x = SP - 16; x < SP + 17; x += 3) p.rect(x, BL - 42, 1, 13, cD); p.rect(SP - 19, BL - 45, 38, 2, cB); lit(SP - 18, BL - 44, 18);
      p.rect(SP - 14, BL - 50, 28, 5, cM);
      p.disc(SP, BL - 50, 18, (x, y, a, b) => (y >= BL - 50 ? null : a < -0.45 && b < -0.25 ? cL : a > 0.6 ? cD : cM), 18);
      p.rect(SP - 3, BL - 76, 7, 9, cM); lit(SP - 3, BL - 76, 9); p.rect(SP - 4, BL - 68, 9, 1, cD); p.disc(SP + 0.5, BL - 77, 4, cM, 2); p.disc(SP + 0.5, BL - 81, 2, cB); p.rect(SP, BL - 90, 1, 8, cM); p.rect(SP - 2, BL - 87, 5, 1, cM);
      // 威斯敏斯特宫：长长的哥特立面（一排尖顶小塔、窄长窗），左头维多利亚塔（旗杆，旗子另画）、中间尖塔、右头钟楼（钟面亮一点，分针另画）
      const WX = 700;
      p.rect(WX, BL - 22, 186, 23, cM); p.rect(WX, BL - 22, 186, 1, cB);
      for (let x = WX + 2; x < WX + 184; x += 5) { p.rect(x, BL - 25, 1, 3, cM); p.rect(x + 2, BL - 17, 1, 6, cD); }
      p.rect(WX + 2, BL - 80, 24, 80, cM); lit(WX + 2, BL - 80, 80); for (let k = 0; k < 4; k++) p.rect(WX + 7 + k * 5, BL - 72, 2, 40, cD);
      for (const px of [WX + 2, WX + 9, WX + 17, WX + 24]) p.rect(px, BL - 86, 2, 6, cM);
      p.rect(WX + 14, BL - 100, 1, 14, cD); S.flag = [WX + 15, y0 + BL - 100];
      const CX = WX + 96; p.rect(CX - 5, BL - 40, 11, 18, cM); lit(CX - 5, BL - 40, 18); for (let k = 0; k < 22; k++) { const w = Math.max(1, Math.round(9 * (1 - k / 22))); p.rect(CX - Math.floor(w / 2), BL - 41 - k, w, 1, cM); }
      const BX = WX + 172;
      p.rect(BX, BL - 84, 12, 85, cM); lit(BX, BL - 84, 84); for (let y = BL - 78; y < BL - 26; y += 8) { p.rect(BX + 3, y, 1, 4, cD); p.rect(BX + 8, y, 1, 4, cD); }
      p.rect(BX - 2, BL - 98, 16, 14, cM); lit(BX - 2, BL - 98, 14); p.disc(BX + 6, BL - 91, 5, C.clock); p.put(BX + 5, BL - 92, cD);
      p.rect(BX - 1, BL - 106, 14, 8, cM); for (let k = 0; k < 3; k++) p.rect(BX + 2 + k * 4, BL - 104, 2, 5, cD);
      for (let k = 0; k < 18; k++) { const w = Math.max(1, Math.round(14 * (1 - k / 18))); p.rect(BX + 6 - Math.floor(w / 2), BL - 107 - k, w, 1, cM); }
      p.rect(BX + 5, BL - 130, 1, 6, cM); for (const px of [BX - 2, BX + 12]) p.rect(px, BL - 112, 2, 6, cM);
      S.clock = [BX + 5, y0 + BL - 92];
      // 塔桥：两座哥特塔（尖顶 + 四角小塔），上层两道人行桥夹斜撑，下层开合桥面；两边悬索吊跨弯下来接到岸边桥墩
      p.rect(996, BL - 1, 210, 2, C.land[1]);
      for (const tx of [1052, 1130]) {
        p.rect(tx, BL - 64, 16, 65, cM); lit(tx, BL - 64, 64); p.rect(tx + 4, BL - 58, 2, 10, cD); p.rect(tx + 10, BL - 58, 2, 10, cD); p.rect(tx + 5, BL - 32, 6, 12, cD);
        for (let k = 0; k < 12; k++) { const w = Math.max(1, Math.round(12 * (1 - k / 12))); p.rect(tx + 8 - Math.floor(w / 2), BL - 65 - k, w, 1, cM); }
        for (const px of [tx - 1, tx + 15]) { p.rect(px, BL - 72, 2, 9, cM); p.put(px + (px < tx ? 1 : 0), BL - 74, cM); }
        p.rect(tx + 7, BL - 82, 2, 6, cM);
      }
      p.rect(1068, BL - 54, 62, 2, cM); p.rect(1068, BL - 47, 62, 2, cM); for (let x = 1069; x < 1128; x += 4) p.line(x, BL - 52, x + 3, BL - 48, cD);
      p.rect(1068, BL - 18, 62, 2, cD);
      for (const [x0, x1] of [[1052, 1000], [1146, 1200]]) {
        const n = Math.abs(x1 - x0), sg = Math.sign(x1 - x0);
        for (let k = 0; k <= n; k++) { const tt = k / n, y = Math.round(BL - 48 + 32 * tt + 14 * tt * (1 - tt)); p.rect(x0 + sg * k, y, 1, 2, cD); if (k % 6 === 3) p.rect(x0 + sg * k, y + 2, 1, BL - 16 - y - 2, cD); }
        p.rect(Math.min(x0, x1), BL - 16, n, 2, cD);
      }
      p.rect(996, BL - 22, 6, 22, cM); p.rect(1198, BL - 22, 6, 22, cM);
      S.far = p.done(); S.farY = y0; S.farChim = chim;
    }
    // ---- 中远景：对岸树林 + 庄园 + 村子，下面是泰晤士河（倒影、波光）----
    {
      const y0 = 400, FW = TW * 2, h = F0 - y0, p = Pix(FW, h, true), r = rng(131), WL = 78, B = C.bank;   // WL = 水线（世界 y 478）
      const slope = (x) => Math.round(ridge(x, 50, [[6, 2], [3, 5]], 1.1));
      const canopy = (x) => Math.round(ridge(x, 44, [[7, 3], [4, 7], [2, 13]], 2.4));
      const gaps = [[566, 716], [1118, 1214], [1880, 1990]];
      const inGap = (x) => gaps.some(([a, b]) => x > a && x < b);
      // 草坡（树林的空当里露出来），树林底下的暗处
      for (let x = 0; x < FW; x++) { const t = slope(x); for (let y = t; y < WL; y++) p.put(x, y, y === t ? C.field[1] : C.field[0]); if (!inGap(x)) for (let y = canopy(x) + 10; y < WL; y++) p.put(x, y, B[0]); }
      // 庄园：白色乔治式大宅（中间柱廊、四坡石板顶、两根烟囱），前面一片草坪
      const hx = 612, hb = slope(650) + 16;
      p.rect(hx - 10, hb, 76, WL - hb, C.field[1]);
      p.rect(hx, hb - 18, 56, 18, C.house[0]); p.rect(hx, hb - 18, 1, 18, C.house[1]);
      for (let k = 0; k < 58; k++) { const rh = Math.min(5, k + 1, 58 - k); p.rect(hx - 1 + k, hb - 18 - rh, 1, rh, C.house[2]); }
      for (const ry of [hb - 15, hb - 8]) for (let wx = hx + 4; wx < hx + 54; wx += 6) if (wx < hx + 22 || wx > hx + 32) p.rect(wx, ry, 2, 4, C.house[3]);
      p.rect(hx + 22, hb - 21, 12, 21, C.house[1]); for (let k = 0; k < 12; k++) p.rect(hx + 22 + k, hb - 21 - Math.floor((6 - Math.abs(k - 5.5)) * 0.6), 1, Math.floor((6 - Math.abs(k - 5.5)) * 0.6) + 1, C.house[1]);
      for (let k = 0; k < 4; k++) p.rect(hx + 23 + k * 3, hb - 16, 1, 16, C.house[0]);
      for (const cx of [hx + 6, hx + 47]) p.rect(cx, hb - 27, 3, 6, C.house[2]);
      S.villaChim = [[hx + 7, y0 + hb - 28], [hx + 48, y0 + hb - 28]];
      // 村子：诺曼式方塔教堂（城垛）+ 几间坡顶小屋
      const vx = 1150, vb = slope(1160) + 12;
      p.rect(vx, vb - 30, 12, 30, C.church[0]); p.rect(vx, vb - 30, 1, 30, C.church[1]); for (let k = 0; k < 12; k += 3) p.rect(vx + k, vb - 32, 2, 2, C.church[0]); p.rect(vx + 5, vb - 24, 2, 4, C.house[3]);
      p.rect(vx + 12, vb - 14, 26, 14, C.church[0]); for (let k = 0; k < 26; k++) p.rect(vx + 12 + k, vb - 14 - Math.min(5, Math.floor(k / 3)), 1, Math.min(5, Math.floor(k / 3)), C.house[2]);
      for (const [cx, cw] of [[vx - 30, 16], [vx + 44, 18]]) { p.rect(cx, vb - 9, cw, 9, C.house[0]); for (let k = 0; k < cw; k++) { const rh = Math.floor((cw / 2 - Math.abs(k + 0.5 - cw / 2)) * 0.7); p.rect(cx + k, vb - 9 - rh, 1, rh + 1, C.cottage); } p.rect(cx + 3, vb - 6, 2, 3, C.house[3]); }
      // 树林：一团团圆树冠沿起伏线排开，按高低先远后近画（低的在前），左上受光
      const crowns = [];
      for (let i = 0; i < 560; i++) { const cx = r() * FW; if (inGap(cx)) continue; const rr = 6 + r() * 8; crowns.push([cx, canopy(cx) + rr * 0.6 + r() * 7, rr]); }
      crowns.sort((a, b) => a[1] - b[1]);
      for (const [cx, cy, rr] of crowns) p.disc(cx, cy, rr * 1.15, (x, y, a, b) => (b < -0.35 && a < 0.2 ? B[3] : a > 0.45 || b > 0.5 ? B[1] : B[2]), rr);
      // 空当两边的树林收边：几棵单独的树
      for (const gx of [570, 712, 1122, 1210]) { p.rect(gx - 1, canopy(gx) + 14, 2, 10, C.trunk[1]); p.disc(gx, canopy(gx) + 12, 7, (x, y, a, b) => (b < -0.35 && a < 0.2 ? B[3] : B[2]), 9); }
      // 对岸水边：一道暗边 + 芦苇
      for (let x = 0; x < FW; x++) { p.put(x, WL - 1, B[0]); if (hash(x, 31) < 0.12) p.rect(x, WL - 2 - Math.floor(hash(x, 32) * 4), 1, 3, C.reed[1]); }
      // 河：上面一截是对岸的倒影（压暗、一行行断开），往下是天光，越近越亮一点
      for (let x = 0; x < FW; x++) {
        const rl = inGap(x) ? 5 : Math.max(5, Math.round((WL - canopy(x)) * 0.5));
        for (let y = WL; y < h; y++) {
          const d = y - WL;
          let col;
          if (d < rl) col = (d % 3 === 2 && hash((x + d * 7) >> 3, d) < 0.55) ? C.water[1] : inGap(x) ? C.water[0] : C.refl[d < rl * 0.5 ? 0 : 1];
          else if (d < rl + 2) col = bayer(x, y) < 0.5 ? C.water[1] : C.water[0];
          else col = d < 20 ? C.water[1] : d < 22 ? (bayer(x, y) < 0.5 ? C.water[2] : C.water[1]) : C.water[2];
          p.put(x, y, col);
        }
      }
      for (let i = 0; i < 260; i++) { const x = Math.floor(r() * FW), y = WL + 14 + Math.floor(r() * 22), w = 3 + Math.floor(r() * 6); p.rect(x, y, w, 1, y > WL + 22 ? C.water[3] : C.water[2]); }   // 静止的波纹
      S.mid2 = p.done(); S.mid2Y = y0; S.WL = y0 + WL;
    }
    // 驳船（泰晤士帆驳：黑船身、赭红的斜桁帆 + 顶帆 + 前帆）、小蒸汽艇、天鹅
    S.barge = (() => {
      const p = Pix(72, 48), [s0, s1, s2] = C.sail, hull = 41;
      p.rect(4, hull, 60, 5, '#1a1816'); p.rect(2, hull, 4, 2, '#1a1816'); p.rect(62, hull - 1, 6, 3, '#1a1816'); p.rect(4, hull, 60, 1, '#3a3630'); p.disc(30, hull + 3, 6, '#242220', 3);   // 船身 + 披水板
      p.rect(28, 4, 1, hull - 4, C.wood[1]);
      for (let y = 8; y < hull - 2; y++) { const k = (y - 8) / (hull - 10); p.rect(29, y, Math.round(8 + k * 22), 1, y % 7 === 0 ? s2 : s1); p.put(29, y, s0); }   // 主帆（往后张开）
      p.line(29, hull - 3, 54, 9, C.wood[0]);   // 斜桁
      for (let y = 0; y < 8; y++) p.rect(29, y + 1, Math.round(8 - y * 0.6), 1, s1);   // 顶帆
      for (let y = 10; y < hull - 2; y++) { const k = (y - 10) / (hull - 12); p.rect(Math.round(27 - k * 16), y, Math.round(k * 16), 1, k > 0.5 && y % 5 === 0 ? s2 : s0); }   // 前帆
      p.rect(60, 26, 1, hull - 26, C.wood[1]); for (let y = 28; y < hull - 2; y++) p.rect(61, y, 4, 1, s0);   // 后桅小帆
      return p.done();
    })();
    S.launch = (() => {
      const p = Pix(34, 16);
      p.rect(2, 11, 30, 3, '#6e6b60'); p.rect(0, 10, 4, 2, '#6e6b60'); p.rect(2, 11, 30, 1, '#86837a'); p.rect(3, 14, 26, 1, '#2a2c2c');
      p.rect(12, 6, 12, 5, '#4a3a2a'); p.rect(12, 6, 12, 1, '#5e4a34'); for (let k = 0; k < 3; k++) p.rect(14 + k * 3, 8, 2, 2, '#2a2c2c');
      p.rect(8, 2, 3, 9, '#2a2c2c'); p.rect(8, 2, 3, 1, '#7a6a40');   // 烟囱（黄铜箍）
      p.rect(30, 8, 1, 3, '#2a2c2c'); p.rect(25, 7, 1, 4, '#2a2c2c');
      return p.done();
    })();
    // ---- 中景：这边的河岸（两屏宽）：草岸、纤道、橡树、栈桥、船屋、栅栏、长椅；垂柳另画（随风摆） ----
    {
      const y0 = 300, MW = TW * 2, h = F0 - y0, p = Pix(MW, h, true), r = rng(151), Y = (wy) => wy - y0;
      const G = C.grass, bankAt = (x) => 511 + Math.round(ridge(x, 0, [[1.5, 3], [1, 9]], 3.3));
      for (let x = 0; x < MW; x++) {
        const t = Y(bankAt(x));
        for (let y = t; y < h; y++) { const d = y - t; p.put(x, y, d === 0 ? G[4] : d === 1 ? G[3] : d < 5 ? (bayer(x, y) < 0.5 ? G[3] : G[2]) : G[2]); }
        if (hash(x, 41) < 0.25) p.put(x, t - 1, G[3]);   // 岸边的草尖
      }
      // 纤道：一条碎石小路，上沿受光、下沿压暗，稀疏的石子
      for (let x = 0; x < MW; x++) { p.put(x, Y(520), C.gravel[1]); p.rect(x, Y(521), 1, 6, C.gravel[3]); p.put(x, Y(521), C.gravel[4]); p.put(x, Y(527), C.gravel[1]); if (hash(x, 43) < 0.18) p.put(x, Y(522) + Math.floor(hash(x, 44) * 4), hash(x, 45) < 0.5 ? C.gravel[5] : C.gravel[2]); }
      // 芦苇丛：一簇簇竖线，几根顶着香蒲棒
      for (let i = 0; i < 70; i++) {
        const cx = Math.floor(r() * MW), t = Y(bankAt(cx));
        for (let k = 0; k < 7; k++) { const x = cx + k * 2 - 6 + Math.floor(r() * 2), hh = 6 + Math.floor(r() * 9); p.rect(x, t - hh, 1, hh + 1, k % 3 ? C.reed[1] : C.reed[2]); if (r() < 0.2) p.rect(x, t - hh - 3, 2, 4, C.reed[3]); }
      }
      // 橡树：一团团平涂的树冠（暗 → 中 → 亮三层往左上错开），树干左边受光；树下平涂影子（光从左上来，影子偏右）
      const oak = (tx, k) => {
        const b = Y(GE) - 2 + Math.round(hash(tx, 3) * 3), th = Math.round(54 * k), tw = Math.round(8 * k);
        for (let i = -30; i <= 40; i++) p.rect(tx + i, b - 1, 1, 2, G[0]);
        p.line(tx, b - th + 4, tx - 24 * k, b - th - 26 * k, C.trunk[1], 4); p.line(tx, b - th + 4, tx + 22 * k, b - th - 30 * k, C.trunk[1], 4); p.line(tx, b - th, tx + 2, b - th - 40 * k, C.trunk[1], 3);
        p.rect(tx - tw / 2 - 2, b - 3, tw + 4, 3, C.trunk[1]); p.rect(tx - tw / 2, b - th, tw, th, C.trunk[1]); p.rect(tx - tw / 2, b - th, 2, th, C.trunk[2]); p.rect(tx + tw / 2 - 2, b - th, 2, th, C.trunk[0]);
        const cy = b - th - 34 * k, blobs = [[-30, 6, 24], [-6, -14, 30], [24, -2, 26], [-18, 20, 20], [14, 20, 22], [38, 16, 16], [-40, 22, 14]];
        for (const [dx, dy, rr] of blobs) p.disc(tx + dx * k, cy + dy * k, rr * k, C.leaf[1], rr * k * 0.85);
        for (const [dx, dy, rr] of blobs) p.disc(tx + (dx - 4) * k, cy + (dy - 5) * k, rr * k * 0.78, C.leaf[2], rr * k * 0.62);
        for (const [dx, dy, rr] of blobs) if (dy < 10) p.disc(tx + (dx - 9) * k, cy + (dy - 10) * k, rr * k * 0.42, C.leaf[3], rr * k * 0.32);
        for (let i = 0; i < 5; i++) p.disc(tx + (-22 + i * 12) * k, cy + (26 + (i % 2) * 3) * k, 3 * k, C.leaf[0], 2 * k);
      };
      for (const [tx, k] of [[30, 1.1], [652, 1.15], [1268, 1.05], [1380, 0.9], [2120, 1.1], [2230, 0.95], [2400, 1.15]]) oak(tx, k);
      // 栈桥：木板桥面 + 一排桩子插进水里，栏杆柱子；钓鱼的坐在头上
      const jx = 770, jy = Y(505);
      for (let x = jx; x < jx + 66; x += 9) { p.rect(x, jy, 2, 10, C.wood[1]); p.put(x, jy, C.wood[2]); }
      p.rect(jx - 2, jy - 3, 70, 3, C.wood[2]); p.rect(jx - 2, jy - 3, 70, 1, C.wood[3]); for (let x = jx; x < jx + 66; x += 5) p.put(x, jy - 2, C.wood[1]);
      for (const x of [jx, jx + 33]) { p.rect(x, jy - 13, 2, 10, C.wood[1]); p.put(x, jy - 13, C.wood[3]); }
      p.rect(jx, jy - 11, 35, 1, C.wood[2]);
      S.jetty = [jx, y0 + jy - 3];
      // 船屋：两层木板房、陡山墙、二楼阳台栏杆、下面黑洞洞的船库门通到水里，屋脊上一根旗杆（小旗另画）
      const bx = 1536, bb = Y(512);
      p.rect(bx, bb - 44, 64, 44, C.wood[2]); for (let x = bx + 3; x < bx + 64; x += 4) p.rect(x, bb - 44, 1, 44, C.wood[1]); p.rect(bx, bb - 44, 2, 44, C.wood[3]);
      for (let k = 0; k < 74; k++) { const rh = Math.round((37 - Math.abs(k - 36.5)) * 0.62); p.rect(bx - 5 + k, bb - 44 - rh, 1, rh + 1, k < 37 ? '#3e4246' : '#34383c'); p.put(bx - 5 + k, bb - 44 - rh, '#7a776a'); }
      p.rect(bx + 14, bb - 22, 36, 22, '#141a18'); p.rect(bx + 12, bb - 24, 40, 2, C.wood[3]);
      p.rect(bx - 2, bb - 30, 68, 1, '#7a776a'); for (let x = bx - 2; x < bx + 66; x += 4) p.rect(x, bb - 29, 1, 5, '#6a675c'); p.rect(bx - 2, bb - 25, 68, 1, '#6a675c');
      p.rect(bx + 26, bb - 40, 12, 7, '#1e2422'); p.rect(bx + 31, bb - 40, 1, 7, C.wood[2]);
      p.rect(bx + 31, bb - 84, 1, 22, C.wood[1]); S.boatFlag = [bx + 32, y0 + bb - 84];
      p.line(bx + 14, bb + 2, bx + 50, bb + 2, C.gravel[2], 2);   // 船台
      // 栅栏（柱子 + 两道横杆）和一张铸铁长椅，都按脚落地 + 平涂影子
      for (const [a, b2] of [[880, 1010], [1430, 1520], [1700, 1860]]) {
        for (let x = a; x <= b2; x += 18) { p.rect(x, Y(530), 2, 11, C.wood[1]); p.put(x, Y(530), C.wood[3]); p.rect(x + 2, Y(540), 3, 1, G[0]); }
        p.rect(a, Y(532), b2 - a + 2, 1, C.wood[2]); p.rect(a, Y(536), b2 - a + 2, 1, C.wood[2]);
      }
      const bn = 1312; p.rect(bn, Y(531), 18, 2, C.wood[3]); p.rect(bn, Y(525), 18, 1, C.wood[2]); p.rect(bn, Y(527), 18, 1, C.wood[2]); for (const lx of [bn, bn + 16]) p.rect(lx, Y(525), 2, 13, C.iron[1]); p.rect(bn - 2, Y(538), 24, 1, G[0]);
      // 野餐布（红白格）+ 藤篮，铺在 652 那棵橡树下
      const px0 = 546;
      for (let x = 0; x < 50; x++) for (let y = 0; y < 4; y++) p.put(px0 + x + Math.round((3 - y) * 0.7), Y(535) + y, ((x >> 2) + (y >> 1)) % 2 ? C.cloth[0] : C.cloth[1]);
      p.rect(px0 + 40, Y(530), 9, 6, '#5a4630'); p.rect(px0 + 40, Y(530), 9, 1, '#6e5a3e'); p.line(px0 + 41, Y(530), px0 + 44, Y(527), '#4a3a28'); p.line(px0 + 47, Y(530), px0 + 44, Y(527), '#4a3a28');
      S.picnic = px0;
      // 零星的野花
      for (let i = 0; i < 160; i++) { const x = Math.floor(r() * MW), y = Y(530 + r() * 21); if (y > Y(519) && y < Y(529)) continue; p.put(x, y, r() < 0.6 ? '#7a7868' : '#7a6c3a'); }
      S.mid = p.done(); S.midY = y0;
    }
    // 垂柳：三层往下垂的柳帘叠起来（后层最宽最长、快拖到地，前层短、受光），整体上窄下宽像喷泉；每层上沿一道受光边、下沿参差，
    // 每 4 列一道暗缝像一束束柳条；后层中间短一截，露出树干。柳帘下半截随风摆（6 帧预先画好）
    S.willowF = Array.from({ length: 6 }, (_, f) => {
      const Wd = 160, Hd = 136, q = Pix(Wd, Hd), sway = (f / 5 * 2 - 1) * 3, base = Hd - 1, cx = 80, [w0, w1, w2, w3] = C.willow, HI = '#536b42';
      q.line(cx + 2, base, cx - 4, base - 46, C.trunk[1], 8); q.line(cx - 1, base, cx - 7, base - 46, C.trunk[2], 2);
      q.line(cx - 4, base - 44, cx - 26, base - 84, C.trunk[1], 5); q.line(cx - 3, base - 44, cx + 22, base - 88, C.trunk[1], 4); q.line(cx - 4, base - 46, cx - 2, base - 100, C.trunk[1], 4);
      q.rect(cx - 6, base - 2, 16, 2, C.trunk[1]);
      const tiers = [
        { top: 22, hw: 62, curve: 34, len: 86, jit: 20, cols: [w2, w1, w0], gap: true },
        { top: 12, hw: 50, curve: 28, len: 54, jit: 16, cols: [w3, w2, w1] },
        { top: 4, hw: 34, curve: 20, len: 30, jit: 12, cols: [HI, w3, w2] },
      ];
      for (const T of tiers) for (let x = cx - T.hw; x <= cx + T.hw; x++) {
        const a = (x - cx) / T.hw, top = Math.round(T.top + a * a * T.curve);
        let len = T.len + Math.round(hash(x, T.top) * T.jit) - Math.round(a * a * 14);
        if (T.gap && Math.abs(x - cx + 3) < 7) len = Math.round(len * 0.45);
        len = Math.min(len, base - 4 - top);
        const col = a < -0.45 ? T.cols[0] : a > 0.4 || (x + (T.top >> 2)) % 4 === 0 ? T.cols[2] : T.cols[1];
        for (let k = 0; k < len; k++) {
          if (k > len - 4 && (x & 1)) continue;
          const ff = k / len;
          q.put(Math.round(x + a * 6 * ff + sway * ff * ff * (0.6 + hash(x, 8) * 0.8)), top + k, k === 0 ? T.cols[0] : col);
        }
      }
      return q.done();
    });
    S.willows = [[330, 516], [946, 514], [1800, 515]];   // [中景 x, 树根世界 y]
    // 高轮自行车的轮子（大轮 8 帧转动）
    S.wheel = Array.from({ length: 8 }, (_, f) => {
      const q = Pix(25, 25), c = 12.5;
      for (let k = 0; k < 72; k++) { const a = k / 72 * TAU; q.put(c + Math.cos(a) * 11.5 - 0.5, c + Math.sin(a) * 11.5 - 0.5, '#1a1c1e'); q.put(c + Math.cos(a) * 10.5 - 0.5, c + Math.sin(a) * 10.5 - 0.5, '#2a2c2e'); }
      for (let s = 0; s < 6; s++) { const a = f / 8 * (TAU / 6) + s * TAU / 6; for (let d = 2; d < 10; d += 1) if ((d + s) % 2) q.put(c + Math.cos(a) * d - 0.5, c + Math.sin(a) * d - 0.5, '#4a4c4e'); }
      q.rect(11, 11, 3, 3, '#6a6050');
      return q.done();
    });
    // ---- 地面（世界 1:1）：远处是草地，近处一条碎石路（两道车辙、中间一溜草）；路面以下是碎石层 + 泥土截面 ----
    const RT = GROUND - 30;   // 碎石路的上沿
    S.floor = floorTex(C.soil, (p, x, y) => {
      const d = y + F0, gr = C.gravel;
      if (d < RT) {   // 草地：大块平涂的深浅草斑（被风吹倒的方向不同），斑块边上只留一圈抖动
        if (d === RT - 1) return C.grass[0];
        const v = Math.sin(x / 97 + d / 9) + Math.sin(x / 41 - d / 5) * 0.5 + Math.sin(x / 233) * 0.4;
        return v > 0.75 + (bayer(x, y) - 0.5) * 0.12 ? '#39482c' : v < -1.15 + (bayer(x, y) - 0.5) * 0.12 ? C.grass[1] : C.grass[2];
      }
      if (d < GROUND) {
        const e = d - RT, v = hash(x >> 1, d >> 1), rut = (e >= 7 && e <= 10) || (e >= 20 && e <= 23);
        if (e === 0) return v < 0.5 ? gr[1] : C.grass[1];   // 草边压着路沿
        if (e === 1) return gr[4];
        if (rut) return v < 0.12 ? gr[1] : gr[2];
        return v < 0.06 ? gr[5] : v < 0.16 ? gr[1] : gr[3];
      }
      const k = d - GROUND;
      if (k >= 4 && k < 10) { const v = hash(x >> 1, k >> 1); return v < 0.3 ? C.soil[1] : v < 0.5 ? gr[1] : gr[2]; }   // 碎石层
      return null;
    }, [], (p, r, Yf) => {
      for (let i = 0; i < 420; i++) { const x = Math.floor(r() * TW), y = Math.floor(Yf(556 + r() * (RT - 560))), tall = r() < 0.3; p.put(x, y, C.grass[3]); p.put(x - 1, y - 1, C.grass[3]); p.put(x + 1, y - 1, C.grass[3]); if (tall) { p.put(x - 1, y - 2, C.grass[4]); p.put(x + 1, y - 2, C.grass[3]); } else p.put(x, y - 1, C.grass[1]); }   // 草簇（三成高一点、尖上受光）
      for (let i = 0; i < 26; i++) { const cx = r() * TW, cy = Yf(560 + r() * (RT - 568)), col = r() < 0.6 ? '#8a887a' : '#8a7a3e'; for (let k = 0; k < 6; k++) { const x = cx + (r() - 0.5) * 16, y = cy + (r() - 0.5) * 5; p.put(x, y, col); p.put(x, y + 1, C.grass[3]); } }   // 一小片一小片的雏菊、毛茛
      for (let x = 0; x < TW; x++) if (hash(x >> 1, 51) < 0.35) p.rect(x, Yf(RT) - 1, 1, 1 + Math.floor(hash(x, 52) * 2), C.grass[3]);   // 路沿垂下来的草
      for (let i = 0; i < 120; i++) { const x = Math.floor(r() * TW), y = Yf(RT + 12 + Math.floor(r() * 7)); p.put(x, y, C.grass[2]); if (r() < 0.5) p.put(x + 1, y - 1, C.grass[3]); }   // 两道车辙中间那溜草
      for (let i = 0; i < 70; i++) { const x = Math.floor(r() * TW), y = Yf(RT + 3 + Math.floor(r() * 26)); p.rect(x, y, 2, 1, C.gravel[4]); p.put(x + 2, y, C.gravel[0]); p.rect(x, y + 1, 2, 1, C.gravel[1]); }   // 大一点的石子：亮面在左上
    });
    // ---- 近景：里程碑、栅栏残段、牛蒡叶的剪影 ----
    S.near = nearTex(1600, 64, (p) => {
      p.disc(300, 40, 10, C.near, 14); p.rect(290, 40, 21, 24, C.near);   // 里程碑
      for (const fx of [820, 900]) p.rect(fx, 18, 6, 46, C.near); p.rect(816, 26, 90, 4, C.near); p.rect(816, 40, 90, 4, C.near);
      for (const [cx, rr] of [[1260, 22], [1300, 16], [520, 18]]) p.disc(cx, 64, rr, C.near, rr * 0.7);
    }, ['#3e4a34', '#1e2a1a']);
    S.grass = []; { const r = rng(171); for (let i = 0; i < 80; i++) S.grass.push([r() * 1600, 12 + r() * 30, r() < 0.14 ? 'parsley' : 'blade', r() * TAU]); }
    S.grassFrames = Array.from({ length: 12 }, (_, f) => {
      const q = Pix(1600, 80, true), a = f / 12 * TAU, wind = Math.sin(a) * 0.5 + Math.sin(2 * a + 1) * 0.2, H0 = 79;
      for (const [u, hh, kind, ph] of S.grass) {
        const bend = (wind + Math.sin(a + ph) * 0.15) * hh * 0.35;
        for (let k = 0; k < hh; k++) { const ff = k / hh, x = u + bend * ff * ff; q.put(Math.round(x), H0 - k, C.near); if (kind === 'blade' && k < hh * 0.6) q.put(Math.round(u + 3 + bend * 0.8 * ff * ff), H0 - k, C.near); }
        if (kind === 'parsley') { const tx = Math.round(u + bend), ty = H0 - hh; for (let k = -6; k <= 6; k++) q.put(tx + k, ty - 2 + Math.round((k * k) / 18), C.near); for (let k = -6; k <= 6; k += 2) q.rect(tx + k - 1, ty - 4 + Math.round((k * k) / 18), 3, 2, C.near); }   // 峨参的平顶花伞
      }
      return q.done();
    });
    // ---- 人：野餐的一对、钓鱼的、划艇里的孩子、骑高轮车的绅士 ----
    const P0 = { name: SA.Config.text("coal_50e716572f3a"), eyes: 2, iris: 'ink' };
    S.folk = {
      lady: { ...P0, id: 'sub-lady', tint: 'rose', iris: 'green', wig: ['bun', 'chestnut'], acc: [['blush']] },
      gent: { ...P0, id: 'sub-gent', tint: 'navy', acc: [['handlebar', { color: '#3a2a20' }], ['bowler', { color: '#1a1a1e', band: '#5a3a2a' }]] },
      angler: { ...P0, id: 'sub-angler', tint: 'moss', acc: [['pipe'], ['flatCap', { color: '#4a4a3a' }]] },
      kid: { ...P0, id: 'sub-kid', tint: 'ochre', acc: [['beanie', { color: '#5a6a8a', shade: '#3a4a6a' }]] },
      rider: { ...P0, id: 'sub-rider', tint: 'ash', acc: [['cravat', { color: '#e0d8c8' }], ['handlebar', { color: '#4a4a4a' }], ['topHat', { color: '#18181c', band: '#6a2a2a' }]] },
    };
    const folkCache = {};
    const folk = (key, pose, expr, look) => { const k = `${key}|${pose}|${expr}|${look}`; return folkCache[k] || (SA.Coal ? (folkCache[k] = SA.Coal.draw(S.folk[key], { size: 'sprite', pose, expr, look })) : document.createElement('canvas')); };
    // ---- 每帧 ----
    S.back = (g, vw, vh, oy, camx, t) => {
      const { skyW, skyY } = beginSky(g, S, vw, vh, oy);
      const sx = Math.round(skyW * 0.16 - (S.panoYaw || 0) * skyW), sy = Math.round(110 - skyY);   // 左上的太阳：暖白小圆 + 很淡的一圈光
      if (sx > -120 && sx < skyW + 120) {
        g.globalAlpha = 0.07; blob(g, sx, sy, 56, '#d8cca0'); g.globalAlpha = 0.12; blob(g, sx, sy, 26, '#e0d4a8'); g.globalAlpha = 1; blob(g, sx, sy, 11, '#e4dab4'); blob(g, sx - 2, sy - 2, 6, '#ece4c4');
      }
      clouds(g, S, skyW, skyY, camx, t);
      birds(g, skyW, skyY, t + 7, 240, 50, '#2c343a', 1);
      g.restore();
      depthLayer(g, S, vw, oy, camx, 0.025, (lw, ly, lx) => {
        spots(820 + t * 0.8, lx, TW * 2, lw, 150, x => g.drawImage(S.airship, Math.round(x), Math.round(262 - ly + Math.sin(t * 0.3) * 2)));
      });
      depthLayer(g, S, vw, oy, camx, 0.04, (vw, oy, lx, bottom) => {
        const rF = lx, FW = S.panoActive ? TW * 4 : S.far.width, [cD, , , cL] = C.city;
        strip(g, S.far, S.farY, rF, vw, oy, bottom);
        for (const [u, y] of S.farChim) spots(u, rF, FW, vw, 40, (x) => smoke(g, x, y - oy, t, u, ['#5c666a', '#677074'], 0.45, 36, 30));
        spots(S.clock[0], rF, FW, vw, 10, (x) => { const a = t * 0.2 - Math.PI / 2; R(g, x + Math.round(Math.cos(a) * 3), S.clock[1] - oy + Math.round(Math.sin(a) * 3), 1, 1, cD); });   // 钟楼的分针
        spots(S.flag[0], rF, FW, vw, 10, (x) => { for (let k = 0; k < 6; k++) R(g, x + k, S.flag[1] - oy + Math.round(Math.sin(t * 5 - k * 0.8) * (k / 6) * 1.2), 1, 3, k % 3 ? '#5e4a4c' : '#4a5066'); });
        // 水晶宫玻璃上慢慢滑过一道反光
        { const [a, b, gy, gh] = S.glass, f = (t * 0.07) % 1; if (f < 0.6) spots(a + (b - a) * (f / 0.6), rF, FW, vw, 4, (x) => { g.globalAlpha = Math.sin(f / 0.6 * Math.PI) * 0.8; R(g, x, gy - oy, 2, gh, cL); R(g, x + 3, gy - oy, 1, gh, cL); g.globalAlpha = 1; }); }
      });
      depthLayer(g, S, vw, oy, camx, 0.12, (vw, oy, lx, bottom) => {
        const r2 = lx, W2 = S.mid2.width, wl = S.WL - oy;
        strip(g, S.mid2, S.mid2Y, r2, vw, oy, bottom);
        for (const [u, y] of S.villaChim) spots(u, r2, W2, vw, 30, (x) => smoke(g, x, y - oy, t, u, ['#4a5452', '#56605e'], 0.35, 30, 24));
        // 河面波光：一段段亮线，轮流闪
        for (let i = 0; i < 70; i++) spots(Math.floor(hash(i, 61) * W2), r2, W2, vw, 8, (x) => { if (Math.sin(t * (1.2 + hash(i, 62)) + i * 2.3) > 0.55) R(g, x, wl + 16 + Math.floor(hash(i, 63) * 18), 2 + Math.floor(hash(i, 64) * 4), 1, i % 4 ? C.water[3] : C.water[4]); });
        // 驳船往右慢慢漂，蒸汽艇往左开（后面拖两道尾浪、冒烟），两只天鹅
        const boat = (u, img, dx, dy, fn) => spots(u, r2, W2, vw, img.width + 40, (x) => { const bob = Math.round(Math.sin(t * 1.3 + u) * 0.6); if (fn) fn(x, bob); g.drawImage(img, Math.round(x - dx), Math.round(wl + dy - img.height + bob)); g.globalAlpha = 0.35; R(g, x - dx + 4, wl + dy + 1 + bob, img.width - 10, 1, '#1a2024'); R(g, x - dx + 8, wl + dy + 3 + bob, img.width - 18, 1, '#1a2024'); g.globalAlpha = 1; });
        for (const k of [0, 0.5]) boat(((t * 3.5 + k * (W2 + 300)) % (W2 + 300)) - 150, S.barge, 36, 14, (x, bob) => { g.globalAlpha = 0.3; for (let i = 0; i < 4; i++) R(g, x - 6 + (i % 2) * 2, wl + 16 + i * 2 + bob, 20 - i * 3, 1, C.sail[2]); g.globalAlpha = 1; });   // 帆的倒影
        boat(W2 + 150 - ((t * 11) % (W2 + 300)), S.launch, 17, 19, (x, bob) => {
          g.globalAlpha = 0.5; for (let i = 1; i < 6; i++) { R(g, x + 14 + i * 7, wl + 18 + i + bob, 5, 1, C.water[4]); R(g, x + 14 + i * 7, wl + 20 - Math.floor(i / 2) + bob, 4, 1, C.water[3]); } g.globalAlpha = 1;
          smoke(g, x - 7, wl + 19 - 15 + bob, t, 4, ['#5a6266', '#6a7276'], 0.4, 24, 30);
        });
        for (const [k, ph] of [[0, 0], [1, 2.1]]) spots(((t * 1.6 + 400 + k * 14) % W2), r2, W2, vw, 12, (x) => {
          const y = wl + 24 + k * 2, nod = Math.sin(t * 0.8 + ph) > 0.7 ? 1 : 0;
          R(g, x, y - 2, 6, 2, '#8c8c84'); R(g, x + 1, y - 3, 4, 1, '#a2a29a'); R(g, x + 5, y - 6 + nod, 1, 4, '#9a9a92'); R(g, x + 5, y - 7 + nod, 2, 1, '#9a9a92'); R(g, x + 7, y - 7 + nod, 1, 1, '#6a4a2a');
          g.globalAlpha = 0.3; R(g, x, y + 1, 6, 1, '#a2a29a'); g.globalAlpha = 1;
        });
      });
      depthLayer(g, S, vw, oy, camx, 0.45, (vw, oy, lx, bottom) => {
        const wl = S.WL - oy;
        strip(g, S.mid, S.midY, lx, vw, oy, bottom);
        const rM = lx, MW = S.panoActive ? TW * 4 : S.mid.width, wf = S.willowF[Math.floor((Math.sin(t * 0.7) + 1) / 2 * 5.99)];
        for (const [u, by] of S.willows) {
          if (S.panoActive && typeof panoMapped === 'function') {
            panoMapped(S.mid, u, 16, (mu, per) => spots(mu, rM, per, vw, 160, (x) => { g.fillStyle = C.grass[0]; g.fillRect(Math.round(x - 30), by - oy - 1, 90, 2); g.drawImage(wf, Math.round(x - 80), Math.round(by - oy - wf.height + 1)); }));
          } else spots(u, rM, MW, vw, 160, (x) => { g.fillStyle = C.grass[0]; g.fillRect(Math.round(x - 30), by - oy - 1, 90, 2); g.drawImage(wf, Math.round(x - 80), Math.round(by - oy - wf.height + 1)); });
        }
        // 船屋屋脊上的小旗
        spots(S.boatFlag[0], rM, MW, vw, 12, (x) => { for (let k = 0; k < 9; k++) R(g, x + k, S.boatFlag[1] - oy + Math.round(Math.sin(t * 4 - k * 0.7) * (k / 9) * 1.5), 1, Math.max(1, 5 - Math.floor(k / 2)), '#6a3a32'); });
        const look = (x) => (x < vw / 2 ? 1 : -1);   // 背景里的人都朝画面中间（打架的地方）看
        // 野餐的一对：女士撑着阳伞，先生时不时指着这边
        spots(S.picnic, rM, MW, vw, 80, (x) => {
          const beat = Math.floor(t / 2.2) % 5, foot = GE - 2 - oy;
          g.drawImage(folk('lady', beat === 3 ? 'cheer' : 'hold', beat === 3 ? 'happy' : 'normal', look(x)), Math.round(x - 6), Math.round(foot - 33));
          const px2 = x + 21, py2 = foot - 38 + (beat === 3 ? -2 : 0);   // 阳伞：女士右手撑着，伞面粉白相间、下沿一道暗边
          R(g, px2, py2, 1, 32, '#3a2e26');
          for (let k = -12; k <= 12; k++) { const hh = Math.round(Math.sqrt(144 - k * k) * 0.55); R(g, px2 + k, py2 - hh, 1, hh + 1, Math.floor((k + 12) / 4) % 2 ? '#94867a' : '#8a6460'); }
          R(g, px2 - 12, py2 + 1, 25, 1, '#5a4440'); R(g, px2, py2 - 9, 1, 2, '#3a2e26');
          g.drawImage(folk('gent', beat === 1 || beat === 2 ? 'point' : 'idle', 'normal', look(x)), Math.round(x + 18), Math.round(foot - 33));
        });
        // 钓鱼的：坐在栈桥头，竿子伸向河面，浮漂一上一下；偶尔回头看一眼
        spots(S.jetty[0] + 56, rM, MW, vw, 80, (x) => {
          const foot = S.jetty[1] - oy, turn = Math.sin(t * 0.25) > 0.75, bob = Math.round(Math.max(0, Math.sin(t * 2.6)) * 1.5);
          g.drawImage(folk('angler', 'hold', 'normal', turn ? look(x) : -1), Math.round(x - 20), Math.round(foot - 33));
          g.fillStyle = C.wood[2]; for (let k = 0; k <= 26; k++) g.fillRect(Math.round(x - 10 - k), Math.round(foot - 14 - k * 0.9), 1, 1);
          g.fillStyle = '#8a9090'; for (let y = Math.round(foot - 38); y < wl + 14 + bob; y += 2) g.fillRect(Math.round(x - 37), y, 1, 1);
          R(g, x - 38, wl + 13 + bob, 3, 2, '#8a3a2a'); R(g, x - 38, wl + 13 + bob, 3, 1, '#c8c0b0');
        });
        // 拴在栈桥边的小划艇，里面的孩子跟着水一起一伏，看到精彩处站起来欢呼
        spots(S.jetty[0] - 34, rM, MW, vw, 60, (x) => {
          const bob = Math.round(Math.sin(t * 1.4) * 1), y = wl + 26 + bob, cheer = Math.sin(t * 0.6 + 1) > 0.6;
          g.drawImage(folk('kid', cheer ? 'cheer' : 'idle', cheer ? 'happy' : 'normal', look(x)), Math.round(x - 6), Math.round(y - 30 - (cheer ? 2 : 0)));
          R(g, x - 12, y - 4, 30, 4, C.wood[2]); R(g, x - 12, y - 4, 30, 1, C.wood[3]); R(g, x - 10, y, 26, 2, C.wood[1]); R(g, x - 14, y - 5, 3, 3, C.wood[2]); R(g, x + 17, y - 5, 2, 2, C.wood[2]);
          g.fillStyle = '#4a4034'; for (let k = 0; k < 14; k++) g.fillRect(Math.round(x + 18 + k), Math.round(y - 5 - Math.sin(k / 14 * Math.PI) * -2 - k * 0.3), 1, 1);   // 缆绳
          g.globalAlpha = 0.3; R(g, x - 10, y + 2, 26, 1, '#1a2024'); g.globalAlpha = 1;
        });
        // 骑高轮自行车的绅士：沿纤道来回溜达，路过时抬帽致意
        {
          const L = 1000, s = (t * 15) % (2 * L), dir = s < L ? 1 : -1, u = 170 + (s < L ? s : 2 * L - s);
          spots(u, rM, MW, vw, 60, (x) => {
            const yb = 527 - oy, wf2 = S.wheel[Math.floor(((s / 11) % (TAU / 6)) / (TAU / 6) * 8) % 8];
            g.drawImage(wf2, Math.round(x - 12), Math.round(yb - 24));
            g.fillStyle = '#1a1c1e'; for (let k = -3; k <= 3; k++) for (let j = -3; j <= 3; j++) if (Math.abs(Math.hypot(k, j) - 2.6) < 0.7) g.fillRect(Math.round(x - dir * 17 + k), Math.round(yb - 3 + j), 1, 1);   // 小轮
            for (let k = 0; k <= 16; k++) { const tt = k / 16; g.fillRect(Math.round(x - dir * 2 - dir * 15 * tt), Math.round(yb - 22 + 19 * tt * tt), 1, 1); }   // 车架
            g.fillRect(Math.round(x + dir * 2 - 2), Math.round(yb - 25), 5, 1);
            const doff = Math.sin(t * 0.9) > 0.8 && Math.abs(x - vw / 2) < vw * 0.4;
            g.drawImage(folk('rider', doff ? 'salute' : 'hold', 'normal', dir), Math.round(x - 20 - dir * 2), Math.round(yb - 24 - 31));
          });
        }
      });
    };
    S.front = (g, vw, vh, oy, camx, t) => {
      // 已移除公园/伦敦郊区前景草丛、峨参花伞与栅栏遮挡，仅保留轻盈蒲公英绒毛。
      for (let i = 0; i < 10; i++) {
        const span = vw + 100, x = ((i * 191 + t * (10 + i * 2) - camx * 1.1) % span + span) % span - 50, y = vh * (0.55 + (i % 5) * 0.07) + Math.sin(t * 0.9 + i) * 10;
        g.globalAlpha = 0.7; R(g, x, y, 1, 1, '#c8c4b4'); R(g, x - 1, y - 1, 3, 1, '#8a887c'); R(g, x, y + 1, 1, 2, '#6a685e'); g.globalAlpha = 1;
      }
    };
    return S;
  }

  return { forge: buildForge, wild: buildWild, rural: buildRural, waste: buildWaste, alley: buildAlley, suburb: buildSuburb, WASTE };
});
