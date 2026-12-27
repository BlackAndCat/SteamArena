// 纯代码像素绘制：五级皇家维多利亚盾徽 + 像素火漆御印 + 像素黄铜印章手把。
// 遵循 SA.PX 像素规范：四阶色 [描边, 暗, 固有, 亮]、左上受光、硬边不抗锯齿、整数倍缩放。
window.SA = window.SA || {};

SA.CrestPx = (() => {
  'use strict';

  const cache = new Map();

  function makeGrid(w, h) {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d');
    return {
      cv, g, w, h,
      p(x, y, col) {
        x = Math.round(x); y = Math.round(y);
        if (!col || x < 0 || y < 0 || x >= w || y >= h) return;
        g.fillStyle = col;
        g.fillRect(x, y, 1, 1);
      },
      r(x, y, ww, hh, col) {
        if (!col) return;
        g.fillStyle = col;
        g.fillRect(Math.round(x), Math.round(y), Math.round(ww), Math.round(hh));
      },
      sym(x, y, col) {
        this.p(x, y, col);
        this.p(w - 1 - x, y, col);
      },
    };
  }

  // 标准维多利亚盾牌半宽轮廓（总宽 28，高 32，盾身 y=4..30，顶部留 4 像素给皇冠/羽饰）
  function shieldHalfWidth(y) {
    if (y < 4 || y > 30) return 0;
    if (y <= 15) return 11;
    const t = (y - 15) / 15; // 0..1
    return Math.max(1, Math.round(11 * (1 - t * t * 0.92)));
  }

  const PALETTES = {
    // Lv.1 生铁齿轮
    1: {
      rim: ['#161a1f', '#4e5864', '#8693a0', '#c2ced9'],
      bg:  ['#222830', '#2d3540', '#384350'],
      acc: ['#1a1e24', '#697582', '#a8b6c4', '#e4edf5'],
    },
    // Lv.2 黄铜卡尺
    2: {
      rim: ['#2b1b08', '#8c5d1c', '#d49a3a', '#ffe08a'],
      bg:  ['#162230', '#1e3044', '#29415c'],
      acc: ['#33200a', '#b37a24', '#ebb54c', '#fff0b3'],
    },
    // Lv.3 精钢冠冕
    3: {
      rim: ['#132433', '#3b6a8c', '#7eb8db', '#d6f0ff'],
      bg:  ['#1a2636', '#223348', '#2d4460'],
      acc: ['#291b08', '#a37322', '#e8b84b', '#fff2b0'],
    },
    // Lv.4 乌兹钢双翼
    4: {
      rim: ['#1c1329', '#5d4285', '#a27ad6', '#e6d4ff'],
      bg:  ['#1c1526', '#281e38', '#392b4f'],
      acc: ['#1d232b', '#7b8899', '#c2cedb', '#ffffff'],
    },
    // Lv.5 皇家以太金印
    5: {
      rim: ['#382206', '#ad7616', '#f2bf3d', '#fff4a8'],
      bg:  ['#0f1f30', '#163047', '#1e425e'],
      acc: ['#0b3b45', '#279db0', '#79eef7', '#e6ffff'],
    },
  };

  function drawShieldBase(k, lv) {
    const pal = PALETTES[lv] || PALETTES[1];
    const cx = 14;
    for (let y = 4; y <= 30; y++) {
      const hw = shieldHalfWidth(y);
      const x0 = cx - hw, x1 = cx + hw - 1;
      for (let x = x0; x <= x1; x++) {
        const edge = (x === x0 || x === x1 || y === 4 || y === 30 ||
          x < cx - shieldHalfWidth(y + 1) || x > cx + shieldHalfWidth(y + 1) - 1);
        const rim2 = !edge && (x === x0 + 1 || x === x1 - 1 || y === 5 || y === 29 ||
          x <= cx - shieldHalfWidth(y + 1) + 1 || x >= cx + shieldHalfWidth(y + 1) - 2);
        const rimIn = !edge && !rim2 && (x === x0 + 2 || x === x1 - 2 || y === 6 || y === 28);
        if (edge) {
          k.p(x, y, pal.rim[0]);
        } else if (rim2) {
          const lit = (x < cx && y < 18) || y === 5;
          k.p(x, y, lit ? pal.rim[3] : (x > cx + 4 || y > 22) ? pal.rim[1] : pal.rim[2]);
        } else if (rimIn) {
          k.p(x, y, pal.rim[0]);
        } else {
          // 盾面材质底纹：Lv.4 乌兹流水纹 / 其余 Bayer 斜光
          let c = pal.bg[1];
          if (lv === 4) {
            const wave = ((x + Math.floor(Math.sin(y * 0.55) * 2) + y) & 3);
            c = wave === 0 ? pal.bg[2] : wave === 2 ? pal.bg[0] : pal.bg[1];
          } else {
            const d = (x - cx) + (y - 16);
            c = d < -4 ? pal.bg[2] : d > 5 ? pal.bg[0] : pal.bg[1];
          }
          k.p(x, y, c);
        }
      }
    }
    // 四角小铆钉
    k.sym(5, 7, pal.rim[3]);
    k.sym(6, 7, pal.rim[1]);
    k.sym(6, 20, pal.rim[2]);
  }

  function drawEmblem(k, lv) {
    const pal = PALETTES[lv] || PALETTES[1];
    const [o, d, b, l] = pal.acc;
    if (lv === 1) {
      // Ⅰ 生铁齿轮（居中 8 齿像素齿轮）
      const cx = 13.5, cy = 16.5;
      for (let y = 9; y <= 24; y++) {
        for (let x = 6; x <= 21; x++) {
          const dx = x - cx, dy = y - cy;
          const dist = Math.hypot(dx, dy);
          const ang = Math.atan2(dy, dx);
          const tooth = Math.cos(ang * 8) > 0.35;
          const rOut = tooth ? 7.2 : 5.4;
          if (dist <= rOut && dist >= 2.0) {
            const isRim = dist > rOut - 1.1 || dist < 2.8;
            k.p(x, y, isRim ? o : (dx + dy < -1 ? l : dx + dy > 2.5 ? d : b));
          } else if (dist < 2.0) {
            k.p(x, y, pal.bg[0]);
          }
        }
      }
      // 顶部生铁方栓
      k.r(11, 2, 6, 3, pal.rim[0]);
      k.r(12, 3, 4, 1, pal.rim[3]);
    } else if (lv === 2) {
      // Ⅱ 黄铜卡尺（顶部枢轴 + 弧形双臂 + 底部刻度横尺）
      k.r(12, 9, 4, 4, o);
      k.r(13, 10, 2, 2, l);
      const pts = [[12,13],[11,14],[10,15],[9,16],[8,17],[8,18],[9,19],[10,20],[11,21],[11,22]];
      for (const [x, y] of pts) {
        k.sym(x - 1, y, o);
        k.sym(x, y, y < 17 ? l : b);
        k.sym(x + 1, y, d);
      }
      // 中央水平刻度标尺
      k.r(8, 22, 12, 3, o);
      k.r(9, 23, 10, 1, b);
      for (let x = 10; x <= 18; x += 2) k.p(x, 23, l);
      // 顶部黄铜圆环
      k.r(11, 1, 6, 4, pal.rim[0]);
      k.r(12, 2, 4, 2, pal.rim[2]);
      k.r(13, 2, 2, 1, pal.rim[3]);
    } else if (lv === 3) {
      // Ⅲ 精钢冠冕 + 交叉双扳手
      // 顶部三尖像素皇冠（y=0..4）
      k.r(7, 2, 14, 3, o);
      k.r(8, 3, 12, 1, b);
      for (const x of [8, 13, 14, 19]) { k.p(x, 1, o); k.p(x, 2, l); }
      k.p(13, 0, o); k.p(14, 0, o); k.p(13, 1, l); k.p(14, 1, b);
      // 盾内交叉扳手
      for (let i = 0; i <= 10; i++) {
        const x = 9 + i, y = 11 + i;
        k.p(x, y, i < 5 ? l : b); k.p(x - 1, y, o); k.p(x + 1, y, d);
        const x2 = 19 - i;
        k.p(x2, y, i < 5 ? l : b); k.p(x2 + 1, y, o);
      }
      // 扳手U口与中心徽扣
      k.r(12, 15, 4, 4, pal.rim[0]);
      k.r(13, 16, 2, 2, l);
    } else if (lv === 4) {
      // Ⅳ 乌兹钢双翼 + 中央乌兹菱核
      const wing = [
        [6,11,5],[7,12,5],[8,13,4],[9,14,4],[9,15,3],[10,16,3],[10,17,2],[11,18,2],
      ];
      for (const [x0, y, len] of wing) {
        for (let i = 0; i < len; i++) {
          const x = x0 + i;
          k.sym(x, y, i === 0 ? l : i === len - 1 ? d : b);
        }
        k.sym(x0 - 1, y, o);
      }
      // 中央发光紫银乌兹菱形
      for (let dy = -4; dy <= 4; dy++) {
        const hw = 4 - Math.abs(dy);
        for (let dx = -hw; dx <= hw; dx++) {
          const edge = Math.abs(dx) === hw;
          k.p(14 + dx, 17 + dy, edge ? pal.rim[0] : (dx + dy < 0 ? '#f4e8ff' : pal.rim[2]));
        }
      }
      // 顶部双尖羽饰
      k.sym(10, 1, pal.rim[0]); k.sym(11, 2, pal.rim[3]); k.sym(12, 3, pal.rim[2]);
      k.r(12, 2, 4, 3, pal.rim[0]); k.r(13, 3, 2, 1, '#f4e8ff');
    } else {
      // Ⅴ 皇家以太金印（镶宝石大皇冠 + 发光以太八芒星 + 底部金穗）
      // 大皇冠 y=0..4
      k.r(6, 2, 16, 3, pal.rim[0]);
      k.r(7, 3, 14, 1, pal.rim[2]);
      for (const x of [7, 11, 16, 20]) { k.p(x, 1, pal.rim[0]); k.p(x, 2, pal.rim[3]); }
      k.r(13, 0, 2, 3, pal.rim[3]);
      k.p(13, 2, '#d92b2b'); k.p(14, 2, '#ff6b57'); // 红宝石
      // 中央八芒以太结晶
      for (let i = -6; i <= 6; i++) {
        k.p(14 + i, 16, Math.abs(i) <= 2 ? l : b);
        k.p(14, 16 + i, Math.abs(i) <= 2 ? l : b);
      }
      for (let i = -4; i <= 4; i++) {
        k.p(14 + i, 16 + i, Math.abs(i) <= 1 ? l : d);
        k.p(14 + i, 16 - i, Math.abs(i) <= 1 ? l : d);
      }
      k.r(13, 15, 2, 2, '#ffffff');
      // 底部金穗托环
      for (let i = 0; i < 4; i++) {
        k.sym(8 + i, 22 + Math.floor(i / 2), pal.rim[3]);
        k.sym(8 + i, 23 + Math.floor(i / 2), pal.rim[1]);
      }
    }
  }

  function renderCrestCanvas(lv) {
    const key = `crest:${lv}`;
    if (cache.has(key)) return cache.get(key);
    const k = makeGrid(28, 32);
    drawShieldBase(k, lv);
    drawEmblem(k, lv);
    cache.set(key, k.cv);
    return k.cv;
  }

  // 24×24 纯像素绯红火漆御印（不规则滴蜡锯齿外缘 + 凹刻皇家齿轮星纹）
  function renderWaxCanvas() {
    const key = 'wax';
    if (cache.has(key)) return cache.get(key);
    const k = makeGrid(24, 24);
    const cx = 11.5, cy = 11.5;
    for (let y = 0; y < 24; y++) {
      for (let x = 0; x < 24; x++) {
        const dx = x - cx, dy = y - cy;
        const ang = Math.atan2(dy, dx);
        const wob = 10.2 + Math.sin(ang * 5 + 0.6) * 0.9 + Math.cos(ang * 3 - 0.4) * 0.7;
        const dist = Math.hypot(dx, dy);
        if (dist > wob) continue;
        if (dist > wob - 1.2) k.p(x, y, '#3d0a06');
        else if (dist > 7.4) k.p(x, y, (dx + dy < -1) ? '#d93d2b' : (dx + dy > 4 ? '#6e140c' : '#a82216'));
        else if (dist > 6.3) k.p(x, y, '#590e08');
        else k.p(x, y, (dx + dy < -2) ? '#c92d1e' : '#8f1b11');
      }
    }
    // 印面皇家星冠浮雕
    for (let i = -4; i <= 4; i++) {
      k.p(12 + i, 12, '#f28b66');
      k.p(12, 12 + i, '#f28b66');
    }
    k.r(10, 10, 4, 4, '#6e140c');
    k.r(11, 11, 2, 2, '#ffb58a');
    cache.set(key, k.cv);
    return k.cv;
  }

  // 22×28 纯像素胡桃木与黄铜皇家印章手把
  function renderHandleCanvas() {
    const key = 'handle';
    if (cache.has(key)) return cache.get(key);
    const k = makeGrid(22, 28);
    // 木柄圆顶 (y=1..14)
    for (let y = 1; y <= 14; y++) {
      const hw = y <= 3 ? y + 2 : y <= 8 ? 6 : Math.max(3, 6 - (y - 8));
      for (let x = 11 - hw; x < 11 + hw; x++) {
        const edge = x === 11 - hw || x === 11 + hw - 1 || y === 1;
        k.p(x, y, edge ? '#1e0e06' : x < 9 ? '#8f522a' : x > 13 ? '#3b1d0d' : '#633318');
      }
    }
    k.r(8, 3, 2, 4, '#bd7b48'); // 左上木柄高光
    // 黄铜颈环 (y=15..19)
    k.r(7, 15, 8, 5, '#2b1b08');
    k.r(8, 16, 6, 3, '#d49a3a');
    k.r(8, 16, 2, 3, '#ffe08a');
    k.r(12, 16, 2, 3, '#8c5d1c');
    // 雕刻黄铜印座 (y=20..26)
    k.r(3, 20, 16, 7, '#2b1b08');
    k.r(4, 21, 14, 5, '#d49a3a');
    k.r(4, 21, 14, 1, '#ffe08a');
    k.r(4, 25, 14, 1, '#8c5d1c');
    k.r(5, 22, 3, 3, '#ffe08a');
    cache.set(key, k.cv);
    return k.cv;
  }

  function toDataUrl(cv) {
    if (!cv._dataUrl) cv._dataUrl = cv.toDataURL('image/png');
    return cv._dataUrl;
  }

  function makeImg(cv, cls = '', alt = '', scale = 2) {
    const img = document.createElement('img');
    img.src = toDataUrl(cv);
    img.alt = alt;
    img.width = cv.width * scale;
    img.height = cv.height * scale;
    if (cls) img.className = cls;
    img.style.imageRendering = 'pixelated';
    return img;
  }

  return {
    crestCanvas: renderCrestCanvas,
    waxCanvas: renderWaxCanvas,
    handleCanvas: renderHandleCanvas,
    crestUrl: lv => toDataUrl(renderCrestCanvas(Math.max(1, Math.min(5, Number(lv) || 1)))),
    waxUrl: () => toDataUrl(renderWaxCanvas()),
    handleUrl: () => toDataUrl(renderHandleCanvas()),
    crestImg: (lv, cls = '', alt = '', scale = 2) => makeImg(renderCrestCanvas(Math.max(1, Math.min(5, Number(lv) || 1))), cls, alt, scale),
    waxImg: (cls = '', alt = '', scale = 2) => makeImg(renderWaxCanvas(), cls, alt, scale),
    handleImg: (cls = '', alt = '', scale = 2) => makeImg(renderHandleCanvas(), cls, alt, scale),
  };
})();
