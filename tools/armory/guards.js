// 防御与支撑的结构选稿。占格、支点和动作分开，供样机台检查剪影与装车关系。
(() => {
  const clamp = x => Math.max(0, Math.min(1, x));
  const deploy = s => clamp(Math.min(s.phase / 0.4, (1 - s.phase) / 0.25));
  const hit = s => clamp(1 - Math.abs(s.phase - 0.52) / 0.17);
  const pin = (p, x, y, r = 2) => { p.disc(x, y, r, p.B[0]); p.disc(x, y, r - 1, p.B[3]); };
  const rod = (p, x1, y1, x2, y2, w = 4) => {
    p.line(x1, y1, x2, y2, w + 2, p.D[0]);
    p.line(x1, y1, x2, y2, w, p.L[2]);
    p.line(x1 - 1, y1, x2 - 1, y2, 1, p.L[3]);
  };
  const shoe = (p, x, y, w) => {
    p.poly([[x, y], [x + w - 3, y], [x + w, y + 3], [x + w, y + 4], [x, y + 4]], p.I);
    p.R(x + 2, y + 3, w - 4, 1, p.D[0]);
  };
  // 接缝上的两枚固定销是侧挂关系的锚点，镂空处保留后方装甲可见。
  const mounts = (p, x, y, h = 38) => {
    p.box(x, y, 5, h, p.D);
    pin(p, x + 2, y + 4); pin(p, x + 2, y + h - 5);
  };
  const spring = (p, x, y, w, h, count = 5) => {
    p.R(x, y, w, 1, p.L[1]);
    for (let i = 0; i < count; i++) {
      const xx = x + i * w / count;
      p.line(xx, y, xx + w / count / 2, y + h, 1, p.L[3]);
      p.line(xx + w / count / 2, y + h, xx + w / count, y, 1, p.L[1]);
    }
  };
  const steam = (p, s, x, y) => {
    if (s.phase < 0.42 || s.phase > 0.69) return;
    const u = (s.phase - 0.42) / 0.27;
    for (let i = 0; i < 3; i++) p.disc(x + (i - 1) * (2 + u * 4), y - i * 3 - u * 6, 1 + u, p.P.steam[i % 2 + 1]);
  };
  const spark = (p, s, x, y, upward = true) => {
    if (s.phase < 0.46 || s.phase > 0.62) return;
    const u = (s.phase - 0.46) / 0.16, dy = upward ? -1 : 1;
    p.line(x + 2 + u * 22, y - dy * 5, x, y, 1, p.P.steam[2]);
    for (let i = 0; i < 4; i++) {
      const q = u * (8 + i * 4);
      p.line(x + 1 + q, y + dy * q * 0.65, x + 3 + q, y + dy * q * 0.65 - 2, 1, p.P.brass[i % 2 + 2]);
    }
  };

  SA.Foundry.add('brace', [
    {
      name: '螺杆落地柱', note: '蜗轮带动粗螺杆伸出，方形撑靴压地锁止。',
      draw(p, s) {
        const e = deploy(s), y = 39 + 53 * e;
        mounts(p, 2, 3, 40);
        p.box(7, 5, 13, 28, p.I); p.vents(10, 9, 7, 2);
        p.vtube(11, 25, 6, y - 21, p.L);
        for (let z = 29; z < y - 2; z += 4) p.line(11, z + 1, 16, z - 1, 1, p.D[0]);
        p.gear(13, 24, 7, 8, e * 5, p.B); pin(p, 13, 24);
        p.box(9, y - 3, 10, 4, p.D); shoe(p, 4, y, 19);
      },
    },
    {
      name: '折肘撑靴', note: '上臂推开两段折肘，膝销越过死点承重。',
      draw(p, s) {
        const e = deploy(s), y = 39 + 53 * e, kx = 16 + e * 13, ky = 29 + e * 24;
        mounts(p, 1, 3, 39); p.box(7, 5, 13, 12, p.I);
        rod(p, 12, 15, kx, ky, 5); rod(p, kx, ky, 12, y, 5);
        rod(p, 6, 21, kx - 2, ky - 3, 2);
        p.vtube(6, 18, 5, 12, p.B); pin(p, 12, 15); pin(p, kx, ky, 3); pin(p, 12, y);
        p.poly([[kx - 4, ky - 3], [kx + 4, ky - 3], [kx + 4, ky + 3], [kx - 2, ky + 5]], p.I);
        shoe(p, 3, y, 20);
      },
    },
    {
      name: '剪架地锚', note: '中央丝杠撑开交叉连杆，宽脚板垂直落地。',
      draw(p, s) {
        const e = deploy(s), y = 39 + 53 * e, middle = 23 + e * 25;
        p.box(2, 3, 20, 9, p.I); p.box(5, 13, 14, 6, p.D);
        const x = 3 + e * 2, r = 21 - e * 2;
        rod(p, x, 17, r, middle, 3); rod(p, r, 17, x, middle, 3);
        rod(p, x, middle, r, y, 3); rod(p, r, middle, x, y, 3);
        p.vtube(10, 8, 4, 12, p.L); p.gear(12, 10, 5, 8, e * 4, p.B);
        pin(p, 12, (17 + middle) / 2); pin(p, 12, (middle + y) / 2);
        pin(p, x, middle); pin(p, r, middle); shoe(p, 0, y, 24);
      },
    },
    {
      name: '卷链沉靴', note: '棘轮放下双链吊靴，套筒下沉后插销锁定。',
      draw(p, s) {
        const e = deploy(s), y = 39 + 53 * e;
        p.poly([[3, 2], [19, 2], [23, 8], [23, 27], [17, 33], [4, 33]], p.I);
        p.gear(13, 15, 9, 12, e * 4, p.B); p.disc(13, 15, 5, p.D[0]);
        p.line(9, 14, 17, 14, 2, p.L[3]); p.line(13, 10, 13, 19, 2, p.L[2]);
        for (const x of [5, 19]) for (let z = 29; z < y; z += 5) {
          p.R(x, z, 3, 4, p.D[0]); p.R(x + 1, z + 1, 1, 2, p.B[2]);
          p.R(x + 1, z + 3, 1, 2, p.L[2]);
        }
        p.vtube(9, 30, 7, y - 27, p.L); p.box(6, y - 4, 14, 5, p.I);
        p.R(17, 30, 6, 3, p.B[2]); shoe(p, 0, y, 24);
      },
    },
    {
      name: '八字双撑', note: '双缸向两侧撑开斜腿，两块地靴共同落稳。',
      draw(p, s) {
        const e = deploy(s), y = 39 + 53 * e, dx = 3 + 12 * e;
        p.box(5, 2, 14, 17, p.I); p.box(8, 5, 8, 8, p.B);
        for (const side of [-1, 1]) {
          const x = 12 + side * dx;
          rod(p, 12 + side * 4, 16, x, y, 4);
          const mx = 12 + side * (dx * 0.6), my = 29 + e * 25;
          rod(p, 12, 23, mx, my, 3); pin(p, mx, my);
          pin(p, 12 + side * 4, 16); shoe(p, x - 7, y, 14);
        }
        p.vtube(10, 17, 4, 17, p.B); p.box(7, 32, 10, 5, p.D);
      },
    },
  ]);

  // 先让小弹沿水平方向入射，触板后沿斜面离开。弹体和短尾迹与撞甲的压缩火花区分。
  function deflect(p,s,x,y,up=true) {
    if(s.phase<.35||s.phase>.7) return;
    const before=s.phase<.48, dz=up?-1:1;
    const t=before?(.48-s.phase)/.13:(s.phase-.48)/.22;
    const X=x+Math.round(t*(before?22:14)), Y=y+(before?0:Math.round(t*24)*dz);
    if(!before) spark(p,s,x,y,up);
    p.line(X,Y,X+(before?6:-3),Y+(before?0:-5*dz),1,p.P.fire[2]);
    p.R(X-1,Y-1,3,3,p.B[1]); p.R(X-1,Y-1,2,2,p.B[3]);
  }
  SA.Foundry.add('slope', [
    {
      name: '长楔盾板', note: '整块斜板跨在两根挂梁上，来弹沿坡面偏转。',
      draw(p, s) {
        const k = Math.round(hit(s)); mounts(p, 2, 4); rod(p, 7, 10, 26, 10); rod(p, 7, 37, 37, 37);
        p.poly([[17 - k, 2], [25 - k, 2], [46 - k, 43], [46 - k, 47], [37 - k, 47]], p.L);
        p.line(22 - k, 6, 40 - k, 41, 2, p.I[1]);
        p.line(19 - k, 4, 39 - k, 43, 1, p.L[3]);
        for (const [x, y] of [[23, 9], [31, 25], [39, 41]]) pin(p, x - k, y, 2);
      }, fx(p, s) { deflect(p, s, 34, 24); },
    },
    {
      name: '叠瓦偏弹甲', note: '三片独立斜瓦搭接，受击时各自轻摆卸力。',
      draw(p, s) {
        mounts(p, 2, 3, 41); p.vtube(10, 6, 4, 36, p.B);
        for (let i = 0; i < 3; i++) {
          const y = 2 + i * 14, k = Math.round(hit(s) * (i === 1 ? 2 : 1));
          rod(p, 7, y + 7, 23 - k, y + 7, 3);
          p.poly([[15 - k, y], [31 - k, y], [44 - k, y + 15], [30 - k, y + 17], [15 - k, y + 5]], p.I);
          p.line(18 - k, y + 3, 31 - k, y + 3, 1, p.L[3]); pin(p, 19 - k, y + 6);
        }
      }, fx(p, s) { deflect(p, s, 39, 23); },
    },
    {
      name: '折脊双坡盾', note: '中央突脊分开上下斜面，两端挂耳承担撞击。',
      draw(p, s) {
        const k = Math.round(hit(s)); mounts(p, 1, 4, 39);
        rod(p, 6, 10, 20, 10); rod(p, 6, 38, 20, 38);
        p.poly([[18 - k, 2], [27 - k, 2], [47 - k, 23], [44 - k, 27], [20 - k, 17]], p.L);
        p.poly([[20 - k, 29], [44 - k, 21], [47 - k, 25], [27 - k, 47], [18 - k, 47]], p.I);
        p.box(36 - k, 21, 11, 7, p.D); p.R(39 - k, 22, 6, 1, p.L[3]);
        pin(p, 21 - k, 10); pin(p, 21 - k, 38);
      }, fx(p, s) { deflect(p, s, 46, 23); },
    },
    {
      name: '百叶甲扇', note: '四道厚百叶共同倾斜，连杆牵住每片后缘。',
      draw(p, s) {
        mounts(p, 2, 3, 42); p.vtube(11, 5, 4, 37, p.B);
        for (let i = 0; i < 4; i++) {
          const y = 3 + i * 10, k = Math.round(hit(s));
          p.poly([[16, y], [35 - k, y], [46 - k, y + 9], [31 - k, y + 11], [16, y + 5]], p.L);
          p.line(20, y + 3, 33 - k, y + 3, 1, p.I[1]);
          pin(p, 17, y + 4);
        }
        rod(p, 13, 9, 13, 39, 2); p.box(6, 18, 11, 11, p.D); pin(p, 10, 23);
      }, fx(p, s) { deflect(p, s, 41, 24); },
    },
    {
      name: '阶梯折面甲', note: '错开的箱形折板压成梯面，背后桁架保持透空。',
      draw(p, s) {
        mounts(p, 1, 3, 41); rod(p, 6, 7, 27, 42, 3); rod(p, 6, 42, 28, 7, 3);
        rod(p, 26, 42, 40, 42, 3); rod(p, 22, 7, 28, 7, 3);
        const k = Math.round(hit(s));
        p.poly([[16, 2], [26 - k, 2], [26 - k, 13], [34 - k, 13], [34 - k, 25], [41 - k, 25], [47 - k, 42], [47 - k, 47], [37 - k, 47], [22, 23]], p.I);
        p.line(18, 4, 24 - k, 11, 1, p.L[3]); p.line(28 - k, 15, 33 - k, 23, 1, p.L[3]);
        p.line(36 - k, 28, 43 - k, 42, 1, p.L[3]);
        pin(p, 22, 9); pin(p, 30 - k, 21); pin(p, 40 - k, 38);
      }, fx(p, s) { deflect(p, s, 37, 27); },
    },
  ]);

  SA.Foundry.add('buffer', [
    {
      name: '双缸浮盾', note: '两根液压活塞退入导套，厚前盾缓慢回弹。',
      draw(p, s) {
        const k = Math.round(hit(s) * 9), x = 39 - k;
        mounts(p, 1, 3, 42);
        for (const y of [10, 34]) {
          p.htube(5, y - 4, 18, 8, p.I); p.htube(18, y - 2, x - 15, 4, p.L);
          p.box(6, y - 6, 5, 12, p.B); pin(p, x, y);
        }
        p.poly([[x, 2], [47 - k, 6], [47 - k, 41], [x, 47], [x - 2, 41], [x - 2, 8]], p.L);
        p.R(x + 2, 10, 3, 28, p.I[1]); p.line(x + 1, 8, x + 1, 40, 1, p.L[3]);
        p.line(13, 14, 13, 29, 2, p.B[2]); p.line(13, 29, 20, 29, 2, p.B[2]);
        p.gauge(20, 25, 4, 0.2 + hit(s) * 0.75);
      }, fx(p, s) { steam(p, s, 17, 5); spark(p, s, 46 - Math.round(hit(s) * 9), 22, false); },
    },
    {
      name: '板簧弓甲', note: '四条层叠钢簧向内弯曲，中央撞甲顺势后退。',
      draw(p, s) {
        const k = Math.round(hit(s) * 8), x = 40 - k;
        mounts(p, 1, 3, 42);
        for (let i = 0; i < 4; i++) {
          const bx = 9 + i * 3, mid = 35 - k + i * 1;
          p.line(bx, 6, mid, 23, 2, p.I[0]); p.line(mid, 23, bx, 42, 2, p.I[0]);
          p.line(bx, 6, mid, 23, 1, i % 2 ? p.L[2] : p.L[3]);
          p.line(mid, 23, bx, 42, 1, p.L[1]);
        }
        p.box(5, 4, 17, 5, p.B); p.box(5, 40, 17, 5, p.B);
        p.poly([[x - 2, 11], [47 - k, 15], [47 - k, 33], [x - 2, 38], [x - 4, 31], [x - 4, 18]], p.L);
        p.box(x - 7, 20, 10, 8, p.D); pin(p, x - 4, 24);
      }, fx(p, s) { spark(p, s, 46 - Math.round(hit(s) * 8), 23, false); },
    },
    {
      name: '双簧门闩盾', note: '横向螺簧夹住滑杆，中央闩扣限制最大行程。',
      draw(p, s) {
        const k = Math.round(hit(s) * 9), x = 38 - k;
        mounts(p, 1, 3, 41);
        for (const y of [10, 34]) {
          p.htube(7, y, x - 3, 4, p.D);
          spring(p, 10, y - 4, x - 9, 11, 5);
          p.box(6, y - 6, 5, 15, p.I); p.box(x - 1, y - 5, 4, 13, p.B);
        }
        p.poly([[x + 1, 3], [47 - k, 3], [47 - k, 45], [x + 1, 45], [x - 2, 38], [x - 2, 10]], p.I);
        p.box(7, 20, x + 1, 8, p.D); p.R(9, 23, x - 7, 2, p.L[3]);
        p.box(x - 1, 18, 7, 12, p.B); p.R(x + 3, 20, 1, 8, p.B[0]);
        p.line(x + 3, 7, x + 3, 15, 1, p.L[3]); p.line(x + 3, 33, x + 3, 41, 1, p.L[3]);
      }, fx(p, s) { spark(p, s, 46 - Math.round(hit(s) * 9), 24, false); },
    },
    {
      name: '剪架缓冲盾', note: '交叉支架压开滑块，底部阻尼筒吸收猛撞。',
      draw(p, s) {
        const k = Math.round(hit(s) * 9), x = 38 - k;
        mounts(p, 1, 2, 44); p.box(7, 4, 5, 40, p.D);
        rod(p, 10, 9, x, 37, 4); rod(p, 10, 38, x, 9, 4);
        pin(p, (10 + x) / 2, 23, 3);
        for (const y of [9, 37]) { p.box(6, y - 3, 9, 7, p.B); pin(p, x, y); }
        p.htube(12, 39, x - 4, 7, p.I); p.htube(21, 41, x - 13, 3, p.L);
        p.poly([[x, 2], [47 - k, 6], [47 - k, 42], [x, 47], [x - 2, 43], [x - 2, 7]], p.L);
        p.box(x + 1, 17, 5, 15, p.I); p.R(x + 2, 19, 1, 11, p.L[3]);
      }, fx(p, s) { steam(p, s, 18, 39); spark(p, s, 46 - Math.round(hit(s) * 9), 23, false); },
    },
    {
      name: '配重摆甲', note: '前甲带动摆臂上抬配重，重块下落令盾复位。',
      draw(p, s) {
        const k = Math.round(hit(s) * 8), x = 39 - k, lift = Math.round(hit(s) * 10);
        mounts(p, 1, 3, 42); p.gear(15, 13, 8, 8, -hit(s) * 0.6, p.B);
        rod(p, 15, 13, x, 8 + k, 4); rod(p, 15, 13, 11, 32 - lift, 4);
        p.poly([[4, 28 - lift], [17, 28 - lift], [22, 36 - lift], [19, 44 - lift], [2, 44 - lift]], p.D);
        p.R(5, 32 - lift, 11, 3, p.I[2]); p.R(5, 38 - lift, 12, 2, p.I[1]);
        pin(p, 15, 13, 3); pin(p, x, 9 + k);
        rod(p, 12, 42, x, 39, 3);
        p.poly([[x, 3 + k], [47 - k, 8 + k], [47 - k, 40], [x - 3, 46], [x - 3, 12]], p.I);
        p.R(x + 1, 16 + k, 3, 20 - k, p.L[3]); pin(p, x, 38);
      }, fx(p, s) { spark(p, s, 46 - Math.round(hit(s) * 8), 24, false); },
    },
  ]);
})();
