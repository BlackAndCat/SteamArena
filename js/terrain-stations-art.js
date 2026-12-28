// 补给地标的砖、铜和铆接件都定位在真实基座。驱动杆、余火和弹色读取本帧规则，不用文字提示。
window.SA = window.SA || {};
SA.TerrainStationArt = (() => {
  const { brass, steel, rust } = SA.TerrainMachinery, { sin, cos, round } = Math;
  const paint = ['#161b20', '#183032', '#2b4b47', '#46665a', '#7b9071', '#b1bf8b'];
  const wood = ['#261922', '#452722', '#75412f', '#a5623a', '#c68c52', '#fbc984'];

  function sparks(a, x, y, t, size = 1) {
    for (let j = 0; j < 19; j++) {
      const k = (j / 19 + t * (0.94 + 0.17 * cos(j))) % 1;
      const v = x + size * (8 * sin(j * 13) + 16 * k * cos(3 * j + t));
      a.box(v, y - k * 51 * size, k < 0.65 ? 2 : 1, 2 + 3 * (1 - k), k < 0.16 ? '#fff3ad' : k < 0.46 ? '#ff983d' : '#e94f21');
    }
  }
  function fire(a, x, y, t, size = 1) {
    for (let j = -9; j <= 9; j++) {
      const h = (13 + sin(j * 0.87 + t * 17) * 4 + 5 * sin(j * 2.7 - t * 13) - Math.abs(j)) * size;
      a.box(x + j, y - h * 2, 2, 2 * h, '#ee5319d1'); a.box(x + j, y - h, 1, h, '#ffcc54');
    }
    sparks(a, x, y, t, size);
  }
  // 实弹只有在装入滑槽弹药时呈白热橙红。尾部氧化铁屑沿已飞过的轨迹脱落。
  function redIron(g, sh) {
    g.save(); g.translate(round(sh.x), round(sh.y)); g.rotate(Math.atan2(sh.vy, sh.vx));
    const len = Math.min(49, Math.hypot(sh.x - sh.originX, sh.y - sh.originY));
    g.fillStyle = '#f0532477'; g.fillRect(-len, -3, len, 6);
    g.fillStyle = '#f24614'; g.fillRect(-8, -5, 13, 10); g.fillRect(5, -3, 3, 6);
    g.fillStyle = '#ffbe43'; g.fillRect(-7, -4, 11, 7);
    g.fillStyle = '#ffffd1'; g.fillRect(-7, -3, 8, 4); g.restore();
  }
  function lever(a, q, t) {
    const p = q.valve, x = (p.x0 + p.x1) / 2, y = (p.y0 + p.y1) / 2;
    a.beam(x, y + 28, x, y + (p.dead ? 17 : 0), 9, brass);
    if (p.dead) return;
    a.plate(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0, rust);
    a.wheel(x, y, 10, t * 0.3, brass);
    a.box(x - 2, y - 3, 5, 6, '#dc4d23'); a.box(x - 2, y - 3, 5, 2, '#ffb351');
  }
  function furnace(a, q, t) {
    const { x, y } = q, { box, plate, rod, oval } = a;
    plate(x - 46, y - 12, 92, 13, steel);
    if (q.dead) {
      plate(x - 29, y - 22, 52, 11, rust);
      if (t - q.broken < 2) fire(a, x, y - 17, t, 1.5);
      return;
    }
    plate(x - 19, y - 98, 38, 57, steel);
    for (let i = 0; i < 10; i++) {
      const h = y - 12 - 8 * i, w = 34 - Math.max(0, i - 5) * 5;
      box(x - w, h - 8, w * 2, 9, rust[0]);
      for (let j = -w; j < w - 2; j += 14) {
        box(x + j + 1, h - 7, Math.min(13, w - j - 1), 7, (j + i) % 3 ? '#864037' : '#683030');
        box(x + j + 2, h - 7, Math.min(11, w - j - 2), 1, '#b66343');
      }
    }
    for (const k of [13, 55, 93]) plate(x - (k === 93 ? 23 : 40), y - k, k === 93 ? 46 : 80, 9, steel);
    oval(x, y - 31, 21, 19, rust[0]); box(x - 21, y - 32, 43, 18, rust[0]);
    if (q.ready <= t) {
      oval(x, y - 31, 16, 15, '#ff5415'); box(x - 16, y - 32, 33, 15, '#ff8821');
      fire(a, x, y - 17, t, 0.78); sparks(a, x - 9, y - 94, t, 0.77);
      for (let i = -1; i <= 1; i++) oval(x + i * 10, y - 22, 5, 5, '#fff2a0');
    }
    const rise = q.progress * 26 + Math.max(0, 1 - (t - q.used) * 1.6) * 24;
    for (const d of [-1, 1]) {
      plate(x + d * 32 - 4, y - 61, 8, 52, steel);
      rod(x + d * 19, y - 40, x + d * 49, y - 20 - rise, 7, brass[3]);
      a.bolt(x + d * 18, y - 40);
    }
    if (t - q.used < 0.78) sparks(a, x, y - 54, t, 1.4);
    lever(a, q, t);
  }
  function oil(a, q, t) {
    const { x, y } = q;
    a.plate(x - 35, y - 6, 70, 7, steel);
    if (q.dead) {
      if (t - q.broken < 2.2) for (let i = -1; i <= 1; i++) fire(a, x + i * 16, y - 5, t + i, 1.5);
      return;
    }
    a.plate(x - 21, y - 53, 42, 49, paint);
    a.plate(x - 15, y - 58, 14, 7, brass);
    for (const h of [11, 43]) a.plate(x - 23, y - h, 46, 8, brass);
    for (const p of q.parts) if (p.role === 'plank' && !p.dead) {
      a.plate(p.x0, p.y0, 10, 60, wood);
      for (const h of [12, 46]) a.bolt(p.x0 + 5, p.y0 + h, steel);
      if (p.burn != null) fire(a, p.x0 + 5, p.y0 + 27, t);
    }
    if (q.ignition) fire(a, x, y - 48, t, 1.4);
  }

  // 斜城垛上靠下坡侧的砌石加高，铜炮绕耳轴升降。点火、后坐和复进用同一支炮管。
  function battery(a, q, t) {
    const { x, y } = q, { plate, beam, box, wheel, oval, g } = a;
    for (let i = -2; i <= 2; i++) {
      const u = x + 23 * i, h = q.floor(u) - y + 39;
      box(u - 11, y - 39, 23, h, '#343037');
      for (let j = 0; j < h - 3; j += 12) {
        box(u - 10, y - 38 + j, 21, Math.min(10, h - 1 - j), (i + j) % 3 ? '#786c5d' : '#615951');
        box(u - 10, y - 38 + j, 18, 2, '#a29274');
      }
    }
    plate(x - 62, y - 45, 124, 12, steel);
    if (q.dead) { beam(x - 39, y - 50, x + 39, y - 71, 21, paint); return; }
    const m = q.gun, age = t - (m?.fired ?? -90);
    const angle = m?.angle ?? -0.44, elev = angle < -Math.PI / 2 ? -Math.PI - angle : angle;
    const back = 22 * Math.max(0, Math.min(age * 16, 1 - age));
    const turning = Math.min(1, (t - q.used) * 2.6);
    plate(x - 50, y - 64, 100, 20, rust);
    beam(x - 30, y - 55, x - 12, y - 155, 6, brass);
    if (!q.valve.dead) lever(a, q, t);
    g.save(); g.translate(round(x), round(y - 87)); g.scale(angle < -Math.PI / 2 ? -1 : 1, 1);
    g.rotate(-0.44 + (elev + 0.44) * turning); g.translate(-round(back), 0);
    oval(-28, 0, 26, 26, brass[0]); oval(-29, -1, 22, 22, brass[2]);
    for (let j = 0; j < 12; j++) {
      const h = 23 - Math.floor(j * 0.91), u = -31 + j * 12;
      box(u, -h, 13, h * 2, brass[0]); box(u, 1 - h, 13, h * 2 - 5, brass[2]);
      box(u, 3 - h, 13, 5, brass[4]); box(u, 11 - h, 13, 5, paint[3]);
      box(u + j % 6, 2, 4, 3, j % 2 ? paint[2] : brass[1]);
    }
    for (const u of [-38, -25, 21, 54, 96, 108]) {
      const h = u < 40 ? 26 : 18;
      plate(u, -h, u === 108 ? 13 : 7, h * 2, u === 54 ? paint : brass);
    }
    box(118, -11, 4, 22, steel[0]); g.restore();
    for (const d of [-1, 1]) beam(x + d * 34, y - 54, x, y - 87, 15, steel);
    wheel(x, y - 87, 22, elev + back * 0.05, paint, 13);
    wheel(x - 22, y - 60, 12, t < q.ready ? t : 0, brass, 10);
    if (m && !m.fired) sparks(a, x - 16, y - 118, t);
    if (age < 2.1 || q.ready > t && q.ready - t < 1.3)
      SA.TerrainMachinery.plume(a, x + 23, y - 74, t, 108, 22, -15);
  }

  // 信号臂抬起、铜铃摆动、继电器冒火星。阵地丢失时机械臂落回，断塔只留歪斜底脚。
  function telegraph(a, q, t) {
    const { x, y } = q, { plate, beam, rod, box, oval } = a;
    for (const d of [-1, 1]) {
      plate(x + d * 35 - 13, y - 11, 26, 13, steel);
      beam(x + d * 35, y - 7, x + d * 14, y - (q.dead ? 32 : 122), 9, steel);
    }
    if (q.dead) { beam(x - 38, y - 27, x + 48, y - 10, 14, rust); return; }
    plate(x - 17, y - 42, 35, 41, paint);
    a.wheel(x, y - 23, 12, q.progress * 7, brass);
    for (const d of [-1, 1]) beam(x + d * 12, y - 39, x + d * 12, y - 175, 5, paint);
    for (let i = 0; i < 6; i++) {
      const h = y - 22 * i - 42, d = i % 2 ? 1 : -1;
      rod(x - 11 * d, h, x + 11 * d, h - 22, 3, steel[2]); rod(x - 14, h, x + 14, h, 2, brass[3]);
    }
    plate(x - 35, y - 180, 70, 10, brass);
    for (const d of [-1, 1]) beam(x + d * 24, y - 176, x + d * 24, y - 219, 6, steel);
    plate(x - 30, y - 221, 60, 8, paint);
    const work = q.progress || (t - q.used < 3.4 ? 1 : 0), swing = work ? sin(13 * t) : 0;
    const u = x + swing * 6, h = y - 198;
    beam(x, h - 17, u, h, 6, brass);
    oval(u, h, 14, 13, brass[1]); oval(u - 1, h, 12, 12, brass[3]);
    box(u - 12, h, 25, 9, brass[3]); box(u - 8, h - 8, 5, 15, brass[4]);
    plate(u - 17, h + 5, 35, 7, brass); oval(u - 4 * swing, h + 12, 4, 4, brass[4]);
    for (const d of [-1, 1]) {
      const k = 1.1 - 1.55 * work + 0.22 * swing * d, z = y - (d > 0 ? 153 : 115);
      const X = x + d * 79 * cos(k), Y = z + 79 * sin(k);
      beam(x, z, X, Y, 13, rust); a.wheel(x, z, 11, k, brass);
      rod(X - d * 17 * cos(k), Y - 17 * sin(k), X - d * 9 * cos(k), Y - 9 * sin(k), 10, '#f4d8a0');
      if (work) sparks(a, x + d * 14, z - 8, t, 0.61);
    }
  }

  // 料斗挂在平车自身的高桁架上。放煤口的两扇钢闸对开，碎煤按下落加速度倾入炉口。
  function coal(a, q, t) {
    const { x, y } = q, { plate, beam, box, oval } = a, age = t - q.used;
    for (const d of [-1, 1]) {
      plate(x + 79 * d - 8, y - 251, 16, 252, steel);
      plate(x + 79 * d - 17, y - 20, 34, 21, rust);
      beam(x + 79 * d, y - 157, x + 39 * d, y - 233, 12, steel);
    }
    plate(x - 95, y - 257, 190, 15, rust);
    if (q.dead) return;
    for (let i = -8; i <= 8; i++) oval(x + i * 5, y - 249 - 9 * cos(i * 0.2), 7, 6 + 3 * sin(i * 9), steel[i % 2 ? 0 : 1]);
    plate(x - 47, y - 252, 94, 51, steel);
    for (let i = 0; i < 7; i++) {
      const w = 46 - 4 * i;
      box(x - w, y - 203 + i * 4, w * 2, 4, steel[2]); box(x - w, y - 203 + i * 4, 6, 4, steel[4]);
    }
    const open = Math.max(q.progress * 0.39, Math.min(1, Math.max(0, 1.04 - age) * 2));
    for (const d of [-1, 1]) {
      plate(x + d * (11 + 13 * open) - 11, y - 178, 22, 10, brass);
      beam(x + d * 26, y - 175, x + d * 38, y - 219, 6, rust);
      a.wheel(x + d * 36, y - 223, 13, d * open * 2, brass);
    }
    if (age < 1.17) for (let i = 0; i < 46; i++) {
      const f = (age - i * 0.016) / 0.43;
      if (f < 0 || f > 1) continue;
      const u = x + sin(i * 3.5) * (8 + 11 * f), v = y - 169 + 118 * f * f;
      box(u, v, 6, 6, steel[0]); box(u + 1, v + 1, 3, 2, steel[3]);
    }
  }

  // 维修架两端的脚座各自贴合坡面。卷扬机悬一摞备板，左侧的铆接炉向焊臂送汽。
  function derrick(a, q, t) {
    const { x, y, weld, fall } = q, { plate, beam, box, wheel, rod } = a;
    for (const d of [-1, 1]) {
      const u = x + d * 98, ground = q.floor(u);
      plate(u - 9, y - 294, 18, ground - y + 292, paint);
      plate(u - 21, ground - 21, 42, 22, steel);
      beam(u, y - 198, x + d * 35, y - 291, 14, paint);
      for (let j = 0; j < 3; j++) plate(u - 12, y - 245 + j * 86, 24, 9, brass);
    }
    plate(x - 118, y - 307, 236, 20, paint);
    plate(x - 32, y - 300, 64, 18, rust);
    wheel(x, y - 292, 18, q.progress * 5, brass, 13);
    const left = q.floor(x - 98);
    plate(x - 123, left - 118, 19, 66, steel);
    plate(x - 128, left - 67, 54, 61, rust); plate(x - 133, left - 71, 64, 10, steel);
    box(x - 120, left - 48, 38, 26, steel[0]);
    for (let i = 0; i < 5; i++) {
      const h = (weld ? 17 : 7) + 4 * sin(t * 10 + i);
      box(x - 117 + 7 * i, left - 24 - h, 5, h, weld ? '#ffbb50' : '#b34728');
    }
    if (weld) SA.TerrainMachinery.plume(a, x - 113, left - 120, t, 70, 16, 22, '#c9bba3');
    if (q.dead) {
      a.chain(x, y - 278, y - 263);
      if (!fall) return;
    } else {
      a.chain(x, y - 278, y - 235);
      for (const d of [-1, 1]) rod(x, y - 247, x + 39 * d, y - 234, 4, steel[0]);
      wheel(x, y - 243, 10, 0, brass);
    }
    const base = fall ? (fall.landed ? y : fall.y) : q.body.y1;
    for (let i = 0; i < 3; i++) plate(x - 54 + 2 * i, base - 8 * (i + 1), 108 - 2 * i, 9, steel);
    for (const d of [-1, 1]) plate(x + d * 36 - 6, base - 26, 12, 27, rust);
  }

  // 车前只叠窄钳口与飞溅的焊花，不让龙门的立柱盖住驾驶舱。
  function rivet(a, q, t) {
    const { x, y } = q.weld, u = q.x - 97, v = q.y - 123;
    const elbow = (u + x) / 2 + 12, high = Math.min(y, v) - 45 + 3 * sin(13 * t);
    a.beam(u, v, elbow, high, 13, steel); a.beam(elbow, high, x, y - 6, 9, brass);
    a.wheel(u, v, 13, q.progress, brass); a.wheel(elbow, high, 10, -q.progress, rust);
    a.rod(x, y - 9, x, y, 5, steel[0]); sparks(a, x, y, t, 0.81);
    a.box(x - 3, y - 4, 7, 6, sin(50 * t) > 0 ? '#fff6c3' : '#ff9b3f');
  }

  // 铸铁水鹤的鹅颈下接活动软管。开阀时让出车顶，破裂后水流从真正的基座缺口喷出。
  function crane(a, q, t) {
    const { x, y } = q, { plate, rod, beam, wheel, box, oval } = a, u = x - 69;
    plate(u - 31, y - 15, 62, 16, steel);
    if (q.dead) {
      plate(u - 16, y - 25, 32, 14, paint);
      const age = t - q.broken;
      if (age > 2.2) return;
      for (let j = 0; j < 82; j++) {
        const time = age - j * 0.017, v = 365 * (1 - j / 98);
        if (time < 0 || time > 0.81) continue;
        const dx = (j % 2 ? 1 : -1) * (0.32 + 0.28 * sin(7 * j)) * v;
        const h = y - 18 - time * v + time * time * 470;
        if (h < q.spill.pool.y) box(u + dx * time, h, 5, 8, j % 3 ? '#b1d4cfcc' : '#f1f8e9');
      }
      return;
    }
    const age = t - q.used, open = age < 0.87, angle = Math.min(1, q.progress + (open ? 1 : 0));
    plate(u - 14, y - 195, 28, 181, paint);
    plate(u - 21, y - 61, 42, 54, steel);
    for (const z of [57, 137, 185]) plate(u - 19, y - z, 38, 10, brass);
    wheel(u, y - 33, 15, angle * 2.8, rust);
    beam(u, y - 124, x + 9, y - 196, 9, brass);
    const h = y - 210, outlet = x + 35, throat = h + 34 - 13 * angle;
    for (const [w, color] of [[22, paint[0]], [17, paint[2]], [7, paint[3]]]) {
      rod(u, h + 23, u + 12, h, w, color);
      rod(u + 12, h, outlet - 15, h, w, color);
      rod(outlet - 15, h, outlet, h + 16, w, color);
      rod(outlet, h + 16, outlet, throat, w, color);
    }
    for (const X of [u + 19, outlet - 28]) plate(X - 5, h - 14, 10, 28, brass);
    for (let i = 0; i < 5; i++) plate(outlet - 10, throat - 1 + 5 * i, 20, 7, steel);
    plate(outlet - 15, throat + 22, 30, 9, brass);
    if (open) {
      for (let j = 0; j < 18; j++) {
        const v = (j / 18 + t * 3) % 1;
        box(outlet + sin(j * 7) * (6 + v * 11), throat + 29 + v * v * 128, 4, 9 + 16 * v,
          j % 3 ? '#75b0bacc' : '#eef7e7');
      }
      SA.TerrainMachinery.plume(a, q.owner.pivX, y - 85, t, 95, 42, 20);
    } else {
      const f = (1.2 * t) % 1;
      oval(outlet, throat + 29 + 132 * f * f, 2, 3, '#c8e2d5');
    }
  }

  // 两只木轮分别压在砾脊上。炉膛、侧把、腹部压花和开盖的白汽构成一辆可辨认的野战茶炊车。
  function tea(a, q, t) {
    const { x, y } = q, { plate, beam, wheel, box, oval, rod } = a, age = t - q.used;
    const red = ['#261e20', '#492627', '#743328', '#a1442f', '#cb7143', '#edc68a'];
    for (const d of [-1, 1]) {
      const h = q.floor(x + d * 27);
      beam(x, y - 21, x + d * 27, h - 14, 7, wood);
      wheel(x + d * 27, h - 14, 14, 0, wood);
    }
    plate(x - 44, y - 32, 88, 11, wood);
    if (q.dead) return;
    const open = age < 1.17 ? Math.sin(age / 1.17 * Math.PI) : q.progress * 0.34;
    plate(x - 33, y - 53, 66, 24, red);
    box(x - 12, y - 46, 24, 11, steel[0]);
    for (let i = -2; i <= 2; i++) box(x + 4 * i - 1, y - 43, 3, 6, i % 2 ? '#ce542a' : '#ffd76f');
    for (const d of [-1, 1]) {
      const u = x + d * 35;
      beam(x + d * 14, y - 57, u, y - 79, 6, brass);
      beam(x + d * 12, y - 91, u, y - 88, 6, brass);
      plate(u - 5, y - 96, 10, 22, wood);
    }
    for (const [dx, rx, col] of [[0, 25, 0], [0, 23, 2], [-4, 17, 3], [-12, 6, 4], [-16, 2, 5]])
      oval(x + dx, y - 76, rx, 14 + rx * 0.43, brass[col]);
    for (const z of [59, 95]) plate(x - 24, y - z, 48, 8, brass);
    // 皇冠直接錾在弧面上，随着釜腹的高光明暗变化。
    oval(x, y - 74, 13, 13, red[1]); oval(x, y - 74, 11, 11, red[2]);
    for (const d of [-1, 0, 1]) {
      const h = y - (d ? 78 : 81);
      rod(x + d * 7, h, x + d * 5, y - 72, 3, brass[4]);
      oval(x + d * 7, h, 1, 1, brass[5]);
    }
    box(x - 6, y - 71, 13, 3, brass[4]);
    const lid = y - 98 - 10 * open;
    oval(x, lid, 21, 7, brass[3]); plate(x - 24, lid, 48, 6, brass);
    oval(x, lid - 9, 5, 5, wood[1]); oval(x - 1, lid - 10, 3, 3, wood[4]);
    SA.TerrainMachinery.plume(a, x + 13, y - 98, t, 46 + open * 63, 9 + open * 22, 17, '#f4e5c7', 7);
  }
  // 地锚的锻铁机座留在车后。近侧的双链先松垂，再绕前后两根车轴拉紧。
  function capstan(a, q, t) {
    const { x, y } = q, { plate, wheel, rod } = a;
    plate(x - 46, y - 9, 92, 11, steel);
    if (q.dead) { plate(x - 23, y - 15, 38, 8, rust); return; }
    const u = q.progress + (q.owner?.anchorUntil > t ? 1 : 0);
    for (const d of [-1, 1]) {
      plate(x + d * 25 - 6, y - 29, 12, 23, paint);
      rod(x + 26 * d, y - 21, x + 44 * d, y - 6, 6, steel[0]);
    }
    plate(x - 30, y - 32, 60, 20, brass);
    for (let k = -2; k <= 2; k++) plate(x + k * 8 - 3, y - 34, 6, 25, steel);
    wheel(x, y - 23, 22, -u * 4.6, brass, 12);
    if (q.progress || t - q.used < 0.45) SA.TerrainMachinery.plume(a, x + 26, y - 27, t, 58, 12, 26);
  }
  function secure(a, q, t) {
    const s = q.claim || q.owner, k = q.progress || (s?.anchorUntil > t && !s.dead ? 1 : 0);
    if (!k || q.dead) return;
    const { x, y } = q, { wheel, rod, oval } = a;
    const h = y - (s.chassisId === 'quad' ? 53 : 27);
    for (const d of [-1, 1]) {
      const end = s.pivX + d * 40, n = Math.ceil(Math.hypot(end - x, h - y) / 6);
      for (let j = 0; j <= n; j++) {
        const u = k * j / n, X = x + (end - x) * u, Y = y - 8 + (h - y + 8) * u + 11 * sin(u * Math.PI) * (1 - k);
        oval(X, Y, 5, 4, steel[0]); oval(X, Y - 1, 3, j % 2 ? 1 : 2, steel[4]);
        if (j % 2 === 0) oval(X, Y, 1, 1, steel[0]);
      }
      const u = x + (end - x) * k, v = y - 8 + (h - y + 8) * k;
      rod(u - d * 5, v, u + d * 4, v - 5, 6, brass[0]);
      rod(u - d * 5, v - 1, u + d * 3, v - 6, 3, brass[4]);
    }
    wheel(x, y - 11, 10, k * 5, brass);
  }

  // 盾墙与总管共用检修栈道。开阀时踏板压平，铜活塞沿两侧导轨推起带横肋的厚钢面。
  function shield(a, q, t) {
    const { x, y, lift, body } = q, { beam, plate, rod, box, wheel } = a;
    const active = !q.dead && q.ready > t;
    for (const u of q.pads) {
      const h = q.floor(u), d = Math.sign(u - x);
      rod(u, h - 1, x + d * 18, y - 1, 5, steel[0]);
      plate(u - 27, h - 7, 54, 8, steel);
      beam(u - 21 * d, h - 7, u + d * 21, h - (active ? 8 : 17), 7, brass);
      wheel(u - 21 * d, h - 7, 6, 0, rust);
    }
    plate(x - 42, y - 9, 84, 11, steel);
    if (q.dead) {
      plate(x - 13, y - 17, 25, 9, rust);
      if (t - q.broken < 0.8) sparks(a, x, y, t);
      return;
    }
    plate(x - 72, y - 36, 12, 32, paint); plate(x - 76, y - 9, 20, 10, brass);
    lever(a, q, t);
    const z = body.y0;
    if (lift > 2) {
      plate(x - 18, z, 36, lift, steel);
      for (const d of [-1, 1]) {
        const u = x + 15 * d;
        box(u - 3, z, 6, lift, steel[1]); box(u - 2, z, 2, lift, steel[4]);
        if (lift > 24) plate(u - 6, y - lift * 0.46, 12, lift * 0.46, brass);
      }
      for (let i = 11; i < lift - 8; i += 31) {
        plate(x - 14, z + i, 28, 8, paint);
        for (const u of [-9, 7]) box(x + u, z + i + 2, 3, 3, brass[4]);
      }
      for (let i = 0; i < (274 - q.hp) / 29 && i * 17 + 13 < lift; i++) {
        const u = x + sin(i * 17) * 9;
        box(u, z + i * 17 + 6, 5, 5, steel[0]); box(u + 1, z + i * 17 + 11, 4, 1, steel[5]);
      }
    }
    plate(x - 21, z - 3, 42, 9, rust);
    if (t - q.used < 0.75 || t >= q.lower && lift > 0)
      for (const d of [-1, 1]) SA.TerrainMachinery.plume(a, x + d * 30, y - 8, t, 98, 17, 39 * d);
  }

  const render = { oven: furnace, oil, battery, telegraph, coal, derrick, crane, tea, capstan, shield };
  function draw(a, stations, t, front) {
    if (!front) for (const q of stations.items) render[q.kind](a, q, t);
    if (!front) return;
    for (const q of stations.items) {
      if (q.weld) rivet(a, q, t);
      if (q.kind === 'capstan') secure(a, q, t);
    }
    for (const q of stations.items) if (q.exhaust && t < q.owner.coalUntil) {
      const { x, y } = q.exhaust;
      fire(a, x, y, t, 1.22);
      SA.TerrainMachinery.plume(a, x, y - 19, t, 81, 22, -43, '#493932');
    }
    for (const p of stations.fires) if (p.x != null) fire(a, p.x, p.y + 6, t, 0.81);
    for (const s of stations.cars) {
      if (s.patch && t - s.patch.at < 0.17) sparks(a, s.patch.x, s.patch.y, t, 0.44);
      const m = s.hotFlash;
      if (!m || t - m.t > 0.19) continue;
      for (let i = 0; i < 16; i++) {
        const angle = m.angle + sin(i * 7) * 0.36, d = (t - m.t) * (215 + 124 * cos(i));
        a.box(m.x + cos(angle) * d, m.y + sin(angle) * d, 4, 2, i % 2 ? '#ff7328' : '#ffee8e');
      }
    }
  }
  return { paint: draw, redIron };
})();
