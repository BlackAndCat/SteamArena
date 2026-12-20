// 十款独立武器选稿。实体按原生像素绘制，炮管组件围绕耳轴一起转动。
(() => {
  'use strict';
  const clamp = v => Math.max(0, Math.min(1, v));
  const cycle = s => {
    const q = s.phase || 0;
    return { q, charge: clamp(q / 0.4), kick: q >= 0.48 && q < 0.74 ? Math.round(4 * (1 - (q - 0.48) / 0.26)) : 0,
      blast: q > 0.48 && q < 0.57 ? (q - 0.48) / 0.09 : -1 };
  };
  // 从目标像素反查炮管坐标。直接把原图像素转到最近点会在倾斜的宽管壁上留下针孔。
  function aimed(p, s, cx, cy) {
    const a = -(s.angle || 0), co = Math.cos(a), si = Math.sin(a);
    function rect(x,y,w,h,color) {
      if(!a) return p.R(x,y,w,h,color);
      const u=x+w/2-cx, v=y+h/2-cy;
      const X=cx+u*co-v*si, Y=cy+u*si+v*co;
      const dx=(co*w-si*h)/2, dy=(co*h-si*w)/2;
      for(let j=Math.floor(Y-dy);j<Y+dy;j++) for(let i=Math.floor(X-dx);i<X+dx;i++) {
        const tx=i+.5-cx, ty=j+.5-cy;
        const sx=cx+tx*co+ty*si, sy=cy-tx*si+ty*co;
        if(sx>=x && sx<x+w && sy>=y && sy<y+h) p.px(i,j,color);
      }
    }
    const box = (x, y, w, h, r = p.L) => {
      rect(x, y, w, h, r[0]); rect(x + 1, y + 1, w - 2, h - 2, r[2]);
      rect(x + 1, y + 1, w - 2, 1, r[3]); rect(x + 1, y + 1, 1, h - 2, r[3]);
      rect(x + 1, y + h - 2, w - 2, 1, r[1]); rect(x + w - 2, y + 1, 1, h - 2, r[1]);
    };
    const line = (x0, y0, x1, y1, w, color) => {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1), pad = Math.floor(w / 2);
      for (let i = 0; i <= n; i++) rect(Math.round(x0 + (x1 - x0) * i / n) - pad,
        Math.round(y0 + (y1 - y0) * i / n) - pad, w, w, color);
    };
    const tube = (x, y, w, h, r = p.L) => {
      rect(x, y, w, h, r[0]); rect(x, y + 1, w, h - 2, r[2]);
      rect(x, y + 1, w, 1, r[3]); rect(x, y + h - 2, w, 1, r[1]);
    };
    return { rect, box, line, tube };
  }
  // 破城炮的统一炮膛轴线，炮口静止端点为 85。炮尾的压力活塞在开火瞬间后退。
  function longBarrel(p, s, y, form = 0) {
    const { L, I, B, D, P } = p, k = cycle(s).kick, a = aimed(p, s, 36, y + 5);
    const rear = 20 - k;
    a.box(rear, y - 3, 28, 17, I);
    a.tube(40 - k, y, 43, 11, L);
    a.box(48 - k, y - 2, 5, 15, B); a.box(65 - k, y - 1, 4, 13, I);
    // 炮口前端是有壁厚的孔，黑膛留六像素宽，侧视缩小时仍能判断口径。
    a.box(76 - k, y - 3, 10, 17, form === 2 ? B : L);
    a.rect(79 - k, y, 7, 11, D[0]); a.rect(80 - k, y + 1, 6, 9, P.black);
    a.rect(79 - k, y + 1, 1, 8, I[1]); a.rect(78 - k, y - 1, 7, 1, L[3]);
    a.rect(78 - k, y + 11, 7, 1, I[1]); a.rect(76 - k, y + 1, 1, 8, B[2]);
    a.rect(27 - k, y, 11, 2, L[3]); a.rect(26 - k, y + 8, 12, 3, D[1]);
    if (form === 1) {
      // 厚套筒连续贯通，只保留两道收紧箍，避免轮廓被凸环切成数段。
      a.tube(51 - k, y, 24, 11, L); a.box(55 - k, y - 1, 4, 13, I);
      a.rect(60 - k, y + 1, 14, 2, L[3]); a.rect(60 - k, y + 8, 14, 2, I[1]);
      a.box(70 - k, y - 1, 3, 13, I);
    }
    if (form === 2) { a.box(39 - k, y - 5, 8, 21, B); a.rect(41 - k, y - 3, 2, 17, B[3]); }
    a.line(16, y + 4, rear + 2, y + 4, 3, L[2]);
  }
  // 少量蒸汽和炮口闪光由材质层之后绘制，静止状态没有特效。
  function siegeFx(p, s, y, ventX, ventY) {
    const st = cycle(s);
    if (st.blast < 0) return;
    const a = aimed(p, s, 36, y + 5), x = 86 - st.kick, n = 4 + Math.round(st.blast * 8);
    a.line(x, y + 5, x + n, y + 5, 4, p.P.fire[2]);
    a.line(x, y + 4, x + n - 2, y + 4, 2, p.P.fire[3]);
    p.disc(ventX - st.blast * 3, ventY - 3 - st.blast * 7, 2 + st.blast * 2, p.P.steam[1]);
    p.disc(ventX + 3 + st.blast * 3, ventY - 2 - st.blast * 5, 1 + st.blast * 2, p.P.steam[2]);
  }
  SA.Foundry.add('siege', [
    {
      name: '双缸卧式闩机', note: '两根卧缸推入闩锁，套箍长炮沿滑座后退。',
      draw(p, s) {
        const { box, htube, vtube, line, gauge, rivet, R, I, L, B, D } = p, st = cycle(s);
        box(2, 39, 68, 9, D); box(7, 35, 54, 5, I);
        box(6, 22, 10, 14, I); box(47, 26, 10, 10, I);
        line(10, 35, 28, 22, 4, I[0]); line(10, 34, 28, 21, 2, I[3]);
        htube(3, 4, 29, 10, L); htube(3, 18, 25, 10, L);
        box(7, 2, 4, 14, B); box(23, 2, 4, 14, B);
        box(6, 16, 4, 14, B); box(21, 16, 4, 14, B);
        const stem = Math.round(st.charge * 6);
        htube(30, 7, 5 + stem, 4, I); vtube(34 + stem, 8, 4, 13, B);
        gauge(10, 33, 4, st.q < 0.48 ? st.charge : 0.15);
        longBarrel(p, s, 20, 0);
        box(27, 31, 19, 5, B); R(31 + stem, 32, 3, 3, D[0]);
        rivet(4, 43); rivet(65, 43); if (s.mt >= 3) p.vents(51, 39, 12, 2);
      }, fx(p, s) { siegeFx(p, s, 20, 5, 5); },
    },
    {
      name: '汽钟高座炮', note: '立式汽钟压低升降杆，叉架承住高位炮身。',
      draw(p, s) {
        const { box, poly, vtube, htube, line, gauge, R, I, L, D, B } = p, st = cycle(s);
        box(3, 41, 67, 7, D);
        poly([[4, 40], [4, 9], [9, 2], [26, 2], [31, 9], [31, 40]], I);
        vtube(7, 11, 21, 26, L); box(6, 9, 23, 5, B); box(6, 34, 23, 5, B);
        box(10, 17, 15, 12, D); R(12, 19 + Math.round(st.charge * 5), 11, 3, B[2]);
        gauge(18, 7, 4, st.q < 0.48 ? st.charge : 0.1);
        vtube(32, 30, 7, 13, I); htube(25, 35, 11, 4, B);
        poly([[35, 40], [38, 25], [53, 25], [57, 40]], I);
        longBarrel(p, s, 14, 1);
        box(29, 26, 11, 6, D); p.ball(36, 21, 5, B);
        line(48, 35, 64, 41, 3, L[1]);
        if (s.mt >= 3) p.vents(9, 29, 16, 1);
      }, fx(p, s) { siegeFx(p, s, 14, 10, 2); },
    },
    {
      name: '龙门滑轨炮', note: '双梁龙门框留出滑膛，齿条先蓄力再解闸。',
      draw(p, s) {
        const { box, R, line, htube, gear, gauge, I, L, D, B } = p, st = cycle(s);
        box(1, 39, 70, 9, D); box(3, 3, 8, 37, I); box(58, 4, 9, 35, I);
        box(3, 2, 64, 8, I); R(12, 4, 44, 2, L[3]);
        htube(11, 11, 44, 6, B); box(11, 27, 48, 6, I);
        for (let x = 14; x < 56; x += 5) R(x, 30, 2, 3, B[2]);
        longBarrel(p, s, 17, 0);
        box(10, 34, 24, 6, D); gear(20, 33, 8, 12, st.charge * 0.6, B);
        p.disc(20, 33, 5, D[0]); p.ring(20, 33, 6, B[3]);
        line(20, 27, 20, 39, 2, B[2]); line(14, 33, 26, 33, 2, B[2]);
        p.ball(20, 33, 3, B); p.disc(20, 33, 1, D[0]);
        line(25, 34, 39 - st.kick, 30, 3, D[0]); line(25, 34, 39 - st.kick, 30, 1, L[3]); gauge(63, 12, 3, st.charge);
        box(36 + Math.round(st.charge * 8), 9, 4, 9, B);
        p.rivet(5, 5); p.rivet(61, 5); p.rivet(5, 43); p.rivet(65, 43);
      }, fx(p, s) { siegeFx(p, s, 17, 15, 11); },
    },
    {
      name: '飞轮增压炮', note: '低位大轮驱动压气泵，连杆回行带动炮膛。',
      draw(p, s) {
        const { box, poly, line, htube, vtube, gear, gauge, R, I, L, D, B } = p, st = cycle(s);
        box(1, 41, 70, 7, D); poly([[34, 40], [40, 20], [60, 20], [68, 40]], I);
        // 大轮的厚轮缘包住真正镂空的三对辐条，连杆通过偏心销把力传给增压泵。
        p.ring(18, 30, 14, D[0]); p.ring(18, 30, 13, B[1]);
        p.ring(18, 30, 12, B[3]); p.ring(18, 30, 11, B[2]); p.ring(18, 30, 10, B[0]);
        const wheel = Math.round(st.charge * 4) * Math.PI / 8;
        for (let i = 0; i < 6; i++) {
          const z = wheel + i * Math.PI / 3, dx = Math.cos(z), dy = Math.sin(z);
          line(18 + dx * 3, 30 + dy * 3, 18 + dx * 10, 30 + dy * 10, 4, B[0]);
          line(18 + dx * 3, 29 + dy * 3, 18 + dx * 10, 29 + dy * 10, 2, B[3]);
        }
        p.ball(18, 30, 4, B); p.disc(18, 30, 1, D[0]);
        const a = st.charge * 4.1, x = 18 + Math.cos(a) * 8, y = 30 + Math.sin(a) * 8;
        line(x, y, 45 - st.kick, 33, 4, D[0]); line(x, y, 45 - st.kick, 33, 2, L[3]); p.disc(x, y, 2, B[3]);
        vtube(35, 31, 7, 10, I); htube(35, 33, 20, 6, L); box(48, 31, 5, 10, B);
        box(3, 1, 23, 14, I); htube(5, 3, 19, 10, L); box(7, 1, 4, 14, B);
        line(25, 8, 34, 8, 4, B[1]); line(34, 8, 34, 18, 4, B[1]); gauge(21, 8, 4, st.charge);
        longBarrel(p, s, 12, 2); R(4, 44, 19, 2, L[2]);
        if (s.mt >= 3) p.vents(55, 31, 10, 2);
      }, fx(p, s) { siegeFx(p, s, 12, 7, 2); },
    },
    {
      name: '楔闸装甲炮', note: '阶梯炮壳护住双储筒，楔块抬起释放长炮。',
      draw(p, s) {
        const { box, poly, htube, gauge, R, line, I, L, D, B } = p, st = cycle(s);
        box(2, 41, 69, 7, D);
        // 两座承力鞍连接楔壳与底座，齿条下面保留一线滑槽。
        box(22, 37, 9, 7, I); box(57, 37, 11, 7, I);
        htube(2, 9, 21, 11, L); htube(2, 25, 21, 11, L);
        box(6, 7, 4, 15, B); box(6, 23, 4, 15, B);
        poly([[22, 40], [22, 10], [31, 3], [53, 3], [69, 17], [69, 40]], I);
        poly([[28, 8], [51, 8], [62, 18], [28, 18]], L);
        longBarrel(p, s, 22, 1);
        box(28, 34, 35, 6, D); for (let x = 32; x < 60; x += 7) R(x, 35, 3, 3, B[2]);
        const y = 17 - Math.round(st.charge * 4);
        poly([[25, y], [35, y], [31, y + 7], [25, y + 7]], B);
        line(16, 20, 25, 20, 3, B[1]); gauge(44, 12, 4, st.q < 0.48 ? st.charge : 0.05);
        if (s.mt >= 3) p.vents(53, 9, 8, 2); p.rivet(65, 37);
      }, fx(p, s) { siegeFx(p, s, 22, 3, 10); },
    },
  ]);

  // 霰弹炮的零件都在 48×24 本体附近，短炮口允许伸到 x=54。不同供弹结构直接改变外轮廓。
  function shortTube(p, s, y, x, width, h, ramp, k = cycle(s).kick) {
    const a = aimed(p, s, 25, 12);
    a.tube(x - k, y, width, h, ramp || p.L);
    a.box(46 - k, y - 1, 9, h + 2, p.L);
    a.rect(50 - k, y, 5, h, p.D[0]); a.rect(51 - k, y + 1, 4, Math.max(1, h - 2), p.P.black);
    a.rect(48 - k, y - 1, 6, 1, p.L[3]); a.rect(48 - k, y + h, 6, 1, p.I[1]);
    return a;
  }
  function scatterFx(p, s, mouths) {
    const z = cycle(s);
    if (z.blast < 0) return;
    const a = aimed(p, s, 25, 12), end = 10 + Math.round(z.blast * 16);
    for (const [y, slope] of mouths) {
      a.line(55 - z.kick, y, 55 + end, y + slope * end, 2, p.P.steam[2]);
      a.rect(60 + end, y + slope * end, 2, 1, p.B[3]);
    }
  }
  SA.Foundry.add('scatter', [
    {
      name: '扇列三膛', note: '三根短膛分列扇面，汽缸收紧后同时喷发。',
      draw(p, s) {
        const { box, poly, vtube, R, I, L, B, D } = p, st = cycle(s), a = aimed(p, s, 25, 12);
        box(2, 18, 44, 6, D); poly([[5, 18], [11, 4], [24, 4], [29, 18]], I);
        vtube(4, 5, 7, 12, B); R(5, 6, 2, 9, B[3]);
        for (const [y, start] of [[3, 22], [10, 17], [17, 22]]) shortTube(p, s, y, start, 54 - start, 4, L, st.kick);
        a.box(18 - st.kick, 7, 10, 11, B); a.rect(20 - st.kick, 9, 2, 7, B[3]);
        p.ball(24, 17, 3, I); p.line(10, 13, 18, 12, 2, B[2]);
      }, fx(p, s) { scatterFx(p, s, [[5, -0.23], [12, 0], [19, 0.23]]); },
    },
    {
      name: '阶梯扩口膛', note: '大口径短膛逐级展开，活塞把散弹推出宽口。',
      draw(p, s) {
        const { box, poly, htube, gauge, R, I, L, B, D } = p, st = cycle(s), a = aimed(p, s, 25, 12);
        box(1, 18, 43, 6, D); poly([[7, 18], [13, 10], [29, 10], [35, 18]], I);
        htube(1, 1, 22, 8, L); box(5, 0, 4, 10, B); gauge(17, 5, 3, st.charge);
        a.box(14 - st.kick, 8, 15, 10, B); a.box(25 - st.kick, 5, 10, 15, L);
        a.box(33 - st.kick, 3, 11, 18, I); a.box(42 - st.kick, 1, 13, 22, L);
        a.rect(48 - st.kick, 4, 7, 16, D[0]); a.rect(49 - st.kick, 5, 6, 14, p.P.black);
        a.rect(46 - st.kick, 3, 8, 1, L[3]); a.rect(46 - st.kick, 20, 8, 1, I[1]);
        a.rect(44 - st.kick, 4, 2, 16, B[2]); p.line(7, 9, 14, 13, 2, B[1]);
      }, fx(p, s) { scatterFx(p, s, [[6, -0.22], [11, -0.07], [16, 0.12], [19, 0.25]]); },
    },
    {
      name: '上下双闩炮', note: '双膛上下叠置，回转闩轮交替闭锁与排汽。',
      draw(p, s) {
        const { box, vtube, gear, line, R, I, L, B, D } = p, st = cycle(s);
        box(2, 20, 44, 4, D); box(5, 3, 11, 18, I);
        vtube(2, 6, 5, 13, B); vtube(15, 7, 4, 12, L);
        shortTube(p, s, 2, 21, 32, 7, L, st.kick);
        shortTube(p, s, 13, 21, 32, 7, L, st.q > 0.53 && st.q < 0.76 ? st.kick + 1 : 0);
        gear(21, 12, 7, 8, st.charge * 1.6, B);
        line(11, 10, 18, 12, 3, D[0]); line(11, 10, 18, 12, 1, L[3]);
        R(3, 3, 8, 2, B[3]); if (s.mt >= 3) p.vents(7, 14, 6, 2);
      }, fx(p, s) { scatterFx(p, s, [[5, -0.18], [16, 0.18]]); },
    },
    {
      name: '分流六管匣', note: '楔形汽室向六管均压，齿杆推进整排封闩。',
      draw(p, s) {
        const { box, poly, htube, line, R, I, L, B, D } = p, st = cycle(s), a = aimed(p, s, 25, 12);
        box(1, 19, 45, 5, D); poly([[3, 19], [3, 6], [15, 1], [30, 4], [35, 19]], I);
        a.box(17 - st.kick, 3, 18, 18, B); a.box(30 - st.kick, 2, 7, 20, I);
        for (let i = 0; i < 6; i++) {
          const y = 3 + i * 3;
          a.tube(36 - st.kick, y, 19, 2, L); a.rect(51 - st.kick, y, 4, 2, p.P.black);
        }
        htube(1, 10, 14, 6, L); box(5, 8, 4, 10, B);
        line(8, 18, 24, 18, 2, B[1]); R(11 + Math.round(st.charge * 6), 17, 3, 3, B[3]);
        p.rivet(8, 5); if (s.mt >= 3) p.vents(18, 8, 8, 2);
      }, fx(p, s) { scatterFx(p, s, [[4, -0.25], [7, -0.15], [10, -0.05], [13, 0.05], [16, 0.15], [19, 0.25]]); },
    },
    {
      name: '回转双腔炮', note: '八角双腔鼓转过半周，短粗炮口排出余汽。',
      draw(p, s) {
        const { box, poly, ring, disc, line, R, I, L, B, D } = p, st = cycle(s);
        box(1, 20, 45, 4, D); box(8, 17, 24, 4, I);
        poly([[4, 6], [10, 0], [25, 0], [31, 6], [31, 17], [25, 22], [10, 22], [4, 17]], I);
        ring(17, 11, 8, B[2]); disc(17, 11, 3, D[0]); disc(17, 11, 1, B[3]);
        const q = Math.round(st.charge * 2) * Math.PI / 2;
        for (const d of [0, Math.PI]) {
          const x = 17 + Math.cos(q + d) * 6, y = 11 + Math.sin(q + d) * 6;
          p.ball(x, y, 3, B); disc(x, y, 1, D[0]);
        }
        shortTube(p, s, 6, 27, 26, 12, L, st.kick);
        const a = aimed(p, s, 25, 12); a.box(35 - st.kick, 4, 5, 16, B);
        line(2, 16, 8, 16, 3, L[2]); R(1, 4, 4, 9, B[1]);
      }, fx(p, s) { scatterFx(p, s, [[8, -0.2], [11, 0], [15, 0.2]]); },
    },
  ]);
})();
