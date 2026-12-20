// 动力辅助件选稿。实体与白汽、烟幕分层，原生坐标保持整数像素。
(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const opening = s => Math.max(0, Math.sin(Math.PI * s.phase));
  const pulse = s => Math.max(0, 1 - Math.abs(s.phase - 0.5) / 0.17);
  const turn = (s, rate = 4) => Math.floor(s.t * rate) % 4 * Math.PI / 8;

  // 飞轮留下真正的透空，轮缘承重，辐条只在对称关键帧转动。
  function wheel(p, cx, cy, radius, a, count = 4, ramp = p.B) {
    const { ring, line, disc } = p;
    ring(cx, cy, radius, ramp[0]);
    ring(cx, cy, radius - 1, ramp[2]);
    ring(cx, cy, radius - 2, ramp[2]);
    ring(cx, cy, radius - 3, ramp[3]);
    for (let k = 0; k < count; k++) {
      const theta = a + k * TAU / count;
      const dx = Math.cos(theta), dy = Math.sin(theta);
      line(cx + dx * 3, cy + dy * 3, cx + dx * (radius - 3), cy + dy * (radius - 3), 3, ramp[1]);
      line(cx + dx * 3 - 1, cy + dy * 3 - 1, cx + dx * (radius - 3) - 1, cy + dy * (radius - 3) - 1, 1, ramp[3]);
    }
    disc(cx, cy, 4, p.D[0]);
    disc(cx, cy, 3, ramp[2]);
    disc(cx - 1, cy - 1, 1, ramp[3]);
    // 轮缘高光只占左上方，不用整圈亮线抢夺主体。
    for (let i = 0; i < 8; i++) {
      const t = Math.PI * (1.08 + i * 0.045);
      p.px(cx + Math.cos(t) * (radius - 1), cy + Math.sin(t) * (radius - 1), ramp[3]);
    }
  }

  function mounts(p, w = 48, h = 48) {
    const { box, I, D, rivet } = p;
    // 短悬臂接到上下横梁，四角挂点与轮架构成连续受力路径。
    box(3, 7, w - 6, 3, D); box(3, h - 10, w - 6, 3, D);
    box(0, 3, 5, 9, D); box(0, h - 12, 5, 9, D);
    box(w - 5, 3, 5, 9, I); box(w - 5, h - 12, 5, 9, I);
    rivet(1, 6); rivet(1, h - 9); rivet(w - 4, 6); rivet(w - 4, h - 9);
  }

  function jet(p, s, ports, spread = 5) {
    const q = pulse(s);
    if (q <= 0) return;
    const { line, R, P } = p;
    for (const [x, y] of ports) {
      for (let k = 0; k < 6; k++) {
        const u = (s.t * 3 + k / 6) % 1;
        const length = 7 + u * 21 * q;
        const dy = (k % 3 - 1) * (1 + u * spread);
        line(x + 1, y, x + length, y + dy, 1, P.steam[k % 2 ? 1 : 2]);
        R(x + length, y + dy, 2 + Math.round(u * 3), 2, P.steam[2]);
      }
    }
  }

  function smoke(p, s, ports, sway = 0) {
    if (s.phase === 0) return;
    const { R, P } = p;
    const flow = opening(s);
    for (const [x, y] of ports) for (let k = 0; k < 7; k++) {
      const u = (s.t * 0.55 + k / 7) % 1;
      const r = 2 + Math.round(u * 3 * flow);
      const xx = x + Math.round(Math.sin(u * 8 + k) * (1 + u * 5) + sway * u);
      const yy = y - Math.round(u * 16 * flow);
      const color = P.steam[u < 0.25 ? 0 : u < 0.7 ? 1 : 2];
      R(xx - r + 1, yy - r, r * 2 - 2, r * 2, color);
      R(xx - r, yy - r + 1, r * 2, r * 2 - 2, color);
    }
  }

  SA.Foundry.add('flywheel', [
    {
      name: '立轮曲柄',
      note: '大轮缘围住四根粗辐条，偏心曲柄带动下置离合。',
      draw(p, s) {
        const { box, line, disc, I, D, B, htube, rivet } = p;
        mounts(p);
        box(4, 39, 40, 7, I); box(5, 3, 8, 8, D);
        line(9, 8, 21, 26, 4, D[2]); line(40, 8, 28, 28, 4, D[2]);
        wheel(p, 25, 23, 19, turn(s), 4);
        const a = turn(s), x = 25 + Math.cos(a) * 8, y = 23 + Math.sin(a) * 8;
        line(x, y, 35, 40, 3, I[0]); line(x, y, 35, 40, 1, I[3]);
        disc(x, y, 2, B[2]); htube(21, 39, 19, 6, I); box(9, 39, 10, 6, D);
        rivet(10, 41); rivet(40, 41);
      }
    },
    {
      name: '双层平衡轮',
      note: '两只反向飞轮夹住传动轴，中央齿轮负责接合。',
      draw(p, s) {
        const { box, line, I, D, B, vtube, gear } = p;
        mounts(p); box(3, 0, 8, 48, D); box(38, 0, 7, 48, D);
        vtube(22, 3, 5, 42, I); line(10, 4, 39, 4, 3, I[2]); line(10, 44, 39, 44, 3, I[2]);
        wheel(p, 24, 13, 12, turn(s), 4, B);
        wheel(p, 24, 35, 12, -turn(s), 4, p.L);
        gear(37, 24, 6, 8, turn(s), B); box(4, 19, 9, 10, I);
        p.R(6, 21, 5, 6, D[0]); p.R(7, 21 + Math.round(opening(s) * 4), 3, 2, B[3]);
      }
    },
    {
      name: '桁架惯性轮',
      note: '斜撑构成轻型承重框，六辐飞轮与外置小齿咬合。',
      draw(p, s) {
        const { box, line, I, D, gear, htube } = p;
        mounts(p);
        box(4, 1, 40, 5, I); box(4, 42, 40, 5, I);
        line(6, 5, 42, 43, 3, D[2]); line(42, 5, 6, 43, 3, D[2]);
        wheel(p, 22, 24, 18, turn(s), 6, p.L);
        gear(39, 24, 7, 12, -turn(s), p.B);
        htube(35, 31, 7, 11, I); box(5, 16, 5, 16, D);
        p.rivet(6, 2); p.rivet(39, 43);
      }
    },
    {
      name: '半罩重轮',
      note: '上半圈铆接护罩保护轮缘，下方开口露出粗辐轮。',
      draw(p, s) {
        const { poly, box, line, I, D, B, rivet, vents } = p;
        mounts(p); box(4, 40, 40, 7, D);
        wheel(p, 24, 25, 20, turn(s, 3), 4, B);
        poly([[3, 20], [3, 9], [11, 1], [36, 1], [45, 10], [45, 20], [38, 20], [36, 11], [12, 11], [10, 20]], I);
        line(3, 21, 12, 39, 3, I[2]); line(45, 21, 36, 39, 3, I[2]);
        box(19, 22, 10, 7, I); box(19, 35, 10, 8, D);
        rivet(10, 4); rivet(36, 4); vents(17, 3, 14, s.mt >= 4 ? 2 : 1);
      }
    },
    {
      name: '皮带复合轮',
      note: '前后两轮通过双层皮带传力，侧置摇臂控制接合。',
      draw(p, s) {
        const { box, line, I, D, B, disc, rivet } = p;
        mounts(p); box(2, 39, 44, 7, I); box(3, 2, 42, 4, D);
        line(10, 11, 35, 11, 3, D[2]); line(10, 34, 35, 34, 3, D[2]);
        line(9, 13, 35, 13, 1, B[1]); line(9, 33, 35, 33, 1, B[2]);
        wheel(p, 15, 24, 14, turn(s), 4, B);
        wheel(p, 36, 24, 10, turn(s), 4, p.L);
        const y = 37 - Math.round(opening(s) * 5);
        line(26, 42, 31, y, 3, I[0]); line(26, 42, 31, y, 1, I[3]);
        disc(31, y, 2, B[2]); rivet(4, 41); rivet(42, 41);
      }
    }
  ]);

  SA.Foundry.add('booster', [
    {
      name: '主阀扩散器',
      note: '横向阀体连接宽口扩散嘴，开启时阀杆向上抽起。',
      draw(p, s) {
        const { box, htube, vtube, poly, I, D, B, line, disc } = p;
        box(0, 3, 5, 18, D); box(4, 17, 35, 6, I); htube(3, 8, 25, 9, I);
        box(12, 5, 13, 15, I); vtube(17, 2 - Math.round(opening(s) * 2), 4, 8, B);
        line(13, 2, 25, 2, 2, B[2]); disc(19, 2, 2, B[3]);
        poly([[27, 8], [36, 8], [46, 3], [48, 3], [48, 21], [46, 21], [36, 17], [27, 17]], I);
        // 后部供汽折管、方形阀盖和喷口拉杆，让开阀动作能从结构上读出。
        htube(3, 3, 11, 4, B); vtube(8, 5, 4, 7, B);
        box(13, 8, 11, 9, D); box(15, 9, 7, 6, I);
        line(25, 5, 36, 8, 2, B[1]); line(25, 4, 36, 7, 1, B[3]);
        for (const [x, y] of [[13, 6], [23, 6], [13, 17], [23, 17], [40, 6], [40, 16]]) p.rivet(x, y);
        p.R(29, 10, 10, 2, I[3]); p.R(29, 15, 10, 2, I[1]);
        p.R(44, 6, 4, 12, D[0]); p.R(44, 6, 1, 12, I[3]);
      },
      fx(p, s) { jet(p, s, [[48, 12]], 7); }
    },
    {
      name: '双腔汽喷器',
      note: '两根短汽筒共用供汽歧管，双喷口交替排放白汽。',
      draw(p, s) {
        const { box, htube, vtube, I, D, B, R } = p;
        box(0, 2, 5, 20, D); vtube(8, 1, 6, 22, I);
        for (const y of [3, 14]) {
          htube(9, y, 29, 7, I); box(17, y - 1, 5, 9, B); box(36, y - 1, 11, 9, I);
          R(43, y + 1, 4, 3, D[0]); R(37, y, 1, 5, I[3]);
          // 四点法兰与背光套管表达两个独立汽腔。
          R(23, y + 2, 11, 2, D[1]); R(23, y + 1, 11, 1, I[3]);
          p.rivet(18, y); p.rivet(18, y + 5); p.rivet(38, y); p.rivet(38, y + 5);
        }
        box(23, 9, 8, 6, D); R(25, 10 + Math.round(opening(s) * 2), 4, 2, B[3]);
        htube(3, 10, 10, 5, B); box(6, 1, 10, 3, I); box(6, 20, 10, 3, I);
        p.line(13, 11, 23, 11, 1, B[3]); p.line(13, 13, 23, 13, 1, B[1]);
      },
      fx(p, s) { jet(p, s, [[47, s.phase < 0.5 ? 6 : 17]], 3); }
    },
    {
      name: '回缩活塞喷阀',
      note: '弹簧压住大汽缸，蓄压后活塞回缩并开启尾喷口。',
      draw(p, s) {
        const { box, htube, line, I, D, B, R } = p;
        box(0, 1, 5, 22, D); box(3, 19, 39, 4, I);
        const dx = Math.round(opening(s) * 5);
        htube(6, 5, 25, 14, I); box(7, 3, 5, 18, B); box(25, 3, 7, 18, I);
        htube(30, 10, 12 - dx, 5, p.L);
        for (let x = 13; x < 25; x += 3) { line(x, 6, x + 2, 17, 1, D[0]); line(x + 1, 6, x + 3, 17, 1, I[3]); }
        box(38 - dx, 6, 10, 13, I); R(43 - dx, 9, 5, 7, D[0]);
        // 上方铜管绕开弹簧行程，压阀手柄随活塞缩回。
        htube(4, 0, 30, 3, B); p.vtube(31, 1, 3, 8, B);
        line(29, 5, 37 - dx, 3, 2, D[0]); line(29, 4, 37 - dx, 2, 1, B[3]);
        p.rivet(8, 5); p.rivet(8, 17); p.rivet(27, 5); p.rivet(27, 17);
        box(35 - dx, 9, 4, 7, B); R(39 - dx, 7, 7, 1, I[3]);
      },
      fx(p, s) { jet(p, s, [[48 - Math.round(opening(s) * 5), 12]], 4); }
    },
    {
      name: '铆接风箱',
      note: '剪式连杆挤压折叠汽箱，方形排气槽集中喷向前方。',
      draw(p, s) {
        const { box, poly, line, I, D, B, R } = p;
        box(0, 2, 5, 20, D); box(4, 19, 40, 4, I);
        const q = Math.round(opening(s) * 4);
        poly([[6, 3], [28 - q, 3], [35 - q, 8], [35 - q, 17], [28 - q, 21], [6, 21]], I);
        for (let x = 10; x < 28 - q; x += 4) {
          line(x, 5, x + 2, 18, 2, D[0]); line(x + 1, 5, x + 3, 18, 1, B[1]);
        }
        line(7, 5, 28 - q, 18, 2, I[3]); line(7, 18, 28 - q, 5, 2, I[3]);
        box(34 - q, 7, 14, 12, I); R(43 - q, 9, 4, 8, D[0]); R(43 - q, 10, 4, 1, B[3]);
        p.htube(3, 0, 19, 3, B); p.vtube(19, 1, 3, 6, B);
        // 连杆销与端板相连，折面只在暗部显露，保留风箱伸缩的主轮廓。
        for (const [x, y] of [[7, 5], [7, 17], [26 - q, 6], [26 - q, 17]]) p.disc(x, y, 2, B[2]);
        R(5, 4, 2, 16, I[3]); R(29 - q, 7, 2, 10, I[1]);
        p.rivet(36 - q, 8); p.rivet(36 - q, 16); p.line(32 - q, 19, 38 - q, 19, 2, D[2]);
      },
      fx(p, s) { jet(p, s, [[48 - Math.round(opening(s) * 4), 13]], 5); }
    },
    {
      name: '三通旋塞',
      note: '中央旋塞分配上下两路蒸汽，转到横位时打开喷嘴。',
      draw(p, s) {
        const { box, htube, vtube, ball, line, I, D, B, R } = p;
        box(0, 4, 5, 16, D); htube(3, 9, 15, 7, I);
        ball(23, 12, 10, I); vtube(20, 0, 6, 7, B); vtube(20, 18, 6, 6, B);
        const a = opening(s) * Math.PI / 2;
        line(23 - Math.cos(a) * 7, 12 - Math.sin(a) * 7, 23 + Math.cos(a) * 7, 12 + Math.sin(a) * 7, 3, B[0]);
        line(23 - Math.cos(a) * 6, 11 - Math.sin(a) * 6, 23 + Math.cos(a) * 6, 11 + Math.sin(a) * 6, 1, B[3]);
        htube(31, 8, 13, 9, I); box(41, 5, 7, 15, I); R(45, 8, 3, 9, D[0]);
        box(9, 6, 5, 13, B); p.rivet(10, 7); p.rivet(10, 16);
        p.ring(23, 12, 7, B[1]); p.disc(23, 12, 3, D[0]); p.disc(22, 11, 2, B[3]);
        p.rivet(17, 5); p.rivet(28, 5); p.rivet(17, 18); p.rivet(28, 18);
        R(34, 10, 5, 2, I[3]); R(34, 15, 5, 1, I[1]);
        // 一只下置短托脚承受喷阀反力，后部细管回接上方支路。
        box(14, 20, 23, 4, D); htube(4, 2, 15, 3, B); vtube(16, 3, 3, 5, B);
      },
      fx(p, s) { jet(p, s, [[48, 12]], 5); }
    }
  ]);

  SA.Foundry.add('smoke', [
    {
      name: '高烟囱发生炉',
      note: '底部小室产生烟气，长烟囱顶部的铰接雨帽抬起。',
      draw(p, s) {
        const { box, vtube, line, I, D, B, R, vents } = p;
        box(0, 18, 4, 8, D); box(0, 37, 4, 8, D);
        box(3, 28, 18, 19, I); box(6, 31, 12, 12, D); vents(8, 33, 8, 2);
        vtube(8, 6, 9, 24, I); box(6, 23, 13, 5, B); box(6, 5, 13, 4, I);
        const up = Math.round(opening(s) * 2);
        line(7, 4, 19, 4 - up, 3, D[0]); line(7, 3, 19, 3 - up, 1, I[3]);
        R(5, 44, 14, 3, D[2]);
        // 两处托箍接住悬挂耳，管身的纵向接缝一直通到发生室。
        p.htube(2, 19, 8, 4, D); box(6, 17, 13, 4, I);
        line(13, 9, 13, 22, 1, I[1]); line(10, 9, 10, 22, 1, I[3]);
        p.vtube(3, 25, 3, 17, B); p.htube(4, 40, 13, 3, B);
        box(17, 31, 4, 12, I); p.rivet(18, 32); p.rivet(18, 39);
        R(10, 40, 5, 2, B[3]); p.rivet(5, 29); p.rivet(18, 29);
      },
      fx(p, s) { smoke(p, s, [[13, 3]], 2); }
    },
    {
      name: '双管混烟罐',
      note: '侧挂混烟罐连向两根高低烟管，阀杆带动交替排烟。',
      draw(p, s) {
        const { box, vtube, htube, I, D, B, R } = p;
        box(0, 5, 4, 9, D); box(0, 35, 4, 9, D);
        vtube(4, 5, 6, 21, I); vtube(15, 12, 6, 14, I);
        box(3, 3, 8, 4, B); box(14, 10, 8, 4, B);
        box(2, 25, 21, 21, I); htube(4, 27, 17, 6, B);
        R(5, 35, 15, 7, D[0]); R(6, 36, 13, 4, I[2]);
        const shift = Math.round(opening(s) * 5);
        p.line(8 + shift, 33, 8 + shift, 44, 2, B[3]); box(5, 44, 15, 3, D);
        // 两条铜色阀杆分别穿进左右烟管，柜门上的滑块表示交替配气。
        vtube(3, 9, 3, 19, B); htube(5, 23, 16, 3, I);
        box(13, 17, 10, 3, I); p.rivet(15, 17); p.rivet(20, 17);
        p.line(8, 22, 8, 28, 1, D[0]); p.line(18, 20, 18, 28, 1, D[0]);
        p.rivet(3, 29); p.rivet(19, 29); p.rivet(3, 42); p.rivet(19, 42);
        R(6, 34, 13, 1, I[3]); R(6, 41, 13, 1, I[1]);
        box(18, 35, 4, 7, B);
      },
      fx(p, s) { smoke(p, s, [[7, 2], [18, 9]], -2); }
    },
    {
      name: '风扇抽烟器',
      note: '开放桁架内的四叶抽烟轮转动，把发生室烟气抽出。',
      draw(p, s) {
        const { box, line, disc, ring, I, D, B, htube, vtube } = p;
        box(0, 8, 4, 9, D); box(0, 35, 4, 9, D); box(3, 31, 19, 16, I);
        box(4, 29, 17, 5, B); vtube(9, 22, 7, 10, I);
        line(3, 7, 3, 29, 3, D[2]); line(22, 7, 22, 29, 3, D[2]);
        htube(2, 4, 22, 5, I); ring(13, 17, 10, I[3]); ring(13, 17, 9, D[0]);
        const a = turn(s, 6);
        for (let k = 0; k < 4; k++) {
          const t = a + k * Math.PI / 2;
          line(13 + Math.cos(t) * 3, 17 + Math.sin(t) * 3, 13 + Math.cos(t) * 7, 17 + Math.sin(t) * 7, 4, B[2]);
        }
        disc(13, 17, 3, B[0]); disc(12, 16, 2, B[3]);
        p.vents(7, 36, 10, s.mt >= 4 ? 3 : 2);
        // 皮带接到发生室侧面的凸轮，轮与烟室有清楚的机械联系。
        line(16, 20, 19, 34, 1, D[0]); line(20, 20, 22, 34, 1, B[2]);
        p.gear(19, 34, 3, 8, -turn(s, 6), B);
        box(3, 27, 6, 4, I); box(18, 27, 5, 4, I);
        p.rivet(4, 5); p.rivet(20, 5); p.rivet(4, 43); p.rivet(18, 43);
        p.htube(5, 0, 16, 4, I); p.R(8, 1, 10, 1, D[0]);
      },
      fx(p, s) { smoke(p, s, [[13, 3]], 4); }
    },
    {
      name: '折返导烟塔',
      note: '三段粗导管折返升高，烟气经过开阀后从顶端排出。',
      draw(p, s) {
        const { box, htube, vtube, line, disc, I, D, B } = p;
        box(0, 9, 4, 9, D); box(0, 35, 4, 9, D);
        box(3, 33, 20, 14, I); box(5, 36, 15, 8, D); p.vents(7, 37, 10, 2);
        vtube(16, 22, 6, 13, I); htube(5, 21, 17, 6, I);
        vtube(5, 10, 6, 16, I); htube(5, 8, 15, 6, I); vtube(14, 1, 6, 11, I);
        for (const [x, y] of [[4, 19], [15, 27], [13, 6]]) box(x, y, 9, 3, B);
        const a = opening(s) * Math.PI / 2;
        disc(8, 16, 3, B[1]); line(8 - Math.cos(a) * 4, 16 - Math.sin(a) * 4, 8 + Math.cos(a) * 4, 16 + Math.sin(a) * 4, 1, B[3]);
        htube(2, 12, 5, 4, D); vtube(2, 16, 3, 20, D);
        // 外置驱动杆上下联动两只阀，管路转角使用法兰加厚。
        vtube(1, 24, 3, 19, B); htube(3, 29, 15, 3, B);
        box(13, 1, 9, 3, I); box(3, 9, 10, 4, I);
        p.rivet(4, 10); p.rivet(10, 10); p.rivet(14, 2); p.rivet(20, 2);
        p.rivet(4, 34); p.rivet(19, 34); p.rivet(19, 43);
        p.R(5, 44, 13, 2, B[1]);
      },
      fx(p, s) { smoke(p, s, [[17, 0]], -3); }
    },
    {
      name: '百叶烟柜',
      note: '狭高发生柜上方分层百叶抬起，烟气沿导流帽向上。',
      draw(p, s) {
        const { box, poly, line, I, D, B, R } = p;
        box(0, 6, 4, 9, D); box(0, 35, 4, 9, D);
        box(3, 18, 20, 29, I); box(5, 29, 16, 15, D); R(8, 33, 10, 7, I[2]);
        line(9, 34, 9, 39, 1, B[3]); line(16, 34, 16, 39, 1, B[1]);
        box(5, 4, 16, 21, D);
        const rise = Math.round(opening(s) * 3);
        for (let y = 7; y < 23; y += 5) poly([[4, y], [21, y - rise], [21, y + 3 - rise], [4, y + 3]], I);
        poly([[2, 3], [6, 0], [19, 0], [23, 3], [23, 5], [2, 5]], I);
        box(7, 44, 12, 3, B);
        // 百叶用右侧连杆同步抬升，柜体下方是带铰链的检修门。
        p.vtube(21, 7, 3, 21, B); p.line(21, 24, 21, 35, 1, D[0]);
        for (let y = 7; y < 23; y += 5) p.disc(21, y + 1 - rise, 1, B[3]);
        box(6, 31, 13, 12, I); R(8, 33, 8, 7, D[1]);
        box(5, 32, 3, 4, B); box(5, 39, 3, 4, B); p.line(16, 35, 16, 39, 2, B[3]);
        p.rivet(4, 26); p.rivet(20, 26); p.rivet(4, 44); p.rivet(20, 44);
      },
      fx(p, s) { smoke(p, s, [[9, 0], [17, 0]], 1); }
    }
  ]);
})();
