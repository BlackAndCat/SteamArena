// 突围场地的危险源和在途物体。位置、时刻、方向与范围只读规则层，绘制不推进模拟。
// 本层位于地面与车辆之间。普通对战继续使用各场地原有的布景、机关和落物画笔。
window.SA = window.SA || {};
SA.GauntletSites = (() => {
  const { round, sin, cos, min, max } = Math;
  const clamp = u => max(0, min(1, u));
  const seen = (cam, x, margin) => x + margin > cam.x && x - margin < cam.x + cam.w;

  // 多佛的三段岸礁分别留出台地、断崖和向海的低滩。以炮口为原点，折点落在岩壁转折处。
  const reefs = [
    [[-250, 95], [-218, 76], [-211, 48], [-183, 47], [-175, 29], [-143, 24], [-108, 19],
      [-26, 18], [17, 29], [45, 27], [49, 53], [86, 59], [91, 80], [121, 81], [147, 95]],
    [[-189, 137], [-158, 112], [-151, 59], [-121, 54], [-117, 26], [-80, 17], [-28, 18],
      [9, 31], [18, 80], [31, 95], [48, 92], [54, 121], [103, 137]],
    [[-206, 74], [-187, 60], [-161, 56], [-158, 35], [-89, 15], [-46, 15], [1, 25],
      [40, 25], [42, 44], [77, 46], [84, 60], [131, 74]],
  ];

  // 海蚀平台以竖直节理分出受光面和背光面，崖脚碎石压住水下阴影。浅色海雾只擦过较远的浪脚。
  function headland(a, variant, offshore) {
    const { box, g } = a;
    const edge = reefs[variant];
    const base = edge[0][1];
    for (let j = 1; j < edge.length; j++) {
      const [l, high] = edge[j - 1], [r, low] = edge[j];
      for (let x = l; x < r; x++) {
        const seam = sin(x / 13 + variant) + 0.48 * sin(x / 5) + 0.13 * sin(x);
        const top = round(high + (low - high) * (x - l) / (r - l) + 3 * seam);
        // 湾外两座高岸直接落在近崖之后。只有海湾内的礁石露出独立浪脚。
        const foot = offshore ? base + round(2 * sin(x / 24) + 1.4 * cos(x / 3)) : 271;
        if (top >= foot) continue;
        let color = '#afb9b3';
        if (seam < -0.44 || r - l < 11) color = '#96a9ac';
        if (seam > 0.67) color = '#c9cbbd';
        box(x, top, 1, foot - top, color);
        const grass = min(foot - top, 5 + 2 * sin(x / 4));
        box(x, top - 2, 1, grass, '#77877c');
        if (seam < -0.89) box(x, top + grass, 1, (foot - top) * 0.56, '#83989c');
        if (seam > 0.31) box(x, top + grass, 1, (foot - top) * 0.29, '#d1d1b956');
        const stone = round(7 + 6 * cos(x / 14) + 4 * sin(x / 5));
        box(x, foot - stone, 1, stone + 3, '#819395');
        box(x, foot, 1, 4, '#637e87');
        box(x, foot + 3, 1, 4 + 4 * sin(x / 9), '#456a7266');
      }
    }
    if (!offshore) return;
    g.save();
    g.globalCompositeOperation = 'source-atop';
    const fog = g.createLinearGradient(0, 15, 0, base + 3);
    fog.addColorStop(0, '#bbd1cb00');
    fog.addColorStop(1, ['#b2cbc95a', '#c1d3ce28', '#c9d9d587'][variant]);
    g.fillStyle = fog;
    g.fillRect(-253, 12, 408, base);
    g.restore();
    for (let x = edge[0][0] + 5; x < edge.at(-1)[0]; x += 12) {
      box(x, base + 3 + 3 * sin(x), 14 + 9 * sin(x / 3), 2, '#d0ded3');
      box(x - 4, base + 11 + 4 * sin(x), 9 + 8 * cos(x), 1, '#94b2b1');
    }
  }

  // 岸炮和城楼共用三种炮组，炮塔按同一编号配好墙体和射孔。
  const emplacementsBySize = [
    { wall: { width: 149, center: -76, top: -36 }, gun: { length: 84, width: 108, top: -14, gauge: 12 } },
    { wall: { width: 103, center: -54, top: -20 }, gun: { length: 55, width: 67, top: -5, gauge: 8 } },
    { wall: { width: 126, center: -65, top: -28 }, gun: { length: 69, width: 87, top: -10, gauge: 10 } },
  ];

  // 外阶的后墙沿地面下延。炮塔的宽窄和顶部砌法交替变化，石缝、券拱与外挑的托木随墙面错开。
  function parapet(a, variant) {
    const { box, oval } = a;
    const { width, center, top } = emplacementsBySize[variant].wall;
    const left = center - Math.floor(width / 2);
    box(left, top + 13, width, 260 - top, '#9a9d95');
    box(left, top + 13, 26, 260 - top, '#778389');
    box(center + width / 2 - 24, top + 13, 22, 260 - top, '#b6b2a2');
    for (let v = 28; v < 260; v += 21) {
      box(left, v, width, 2, '#616d713d');
      for (let u = left + v % 32; u < left + width - 3; u += 39) box(u, v + 2, 2, 19, '#525c6938');
    }
    for (let v = 61 + variant * 6; v < 245; v += 76) {
      const slots = variant === 0 ? [center - 22, center + 22] : [center];
      for (const x of slots) {
        oval(x, v, 14, 14, '#bdb8a3');
        box(x - 14, v, 29, 32, '#bdb8a3');
        oval(x, v, 10, 10, '#65747a');
        box(x - 10, v, 21, 28, '#65747a');
        box(x - 2, v - 4, 5, 28, '#414e58');
        box(x - 7, v + 3, 15, 4, '#414e58');
      }
    }
    for (let u = left - 1; u < left + width - 14; u += 30) {
      box(u, top, 19, 19, '#9a9d95');
      box(u, top, 19, 4, '#c8bea3');
      box(u, top + 4, 5, 12, '#798589');
    }
    box(left - 4, top + 13, width + 7, 10 - top, '#909894');
    box(left - 4, top + 12, width + 7, 4, '#beb9a8');
    box(left - 5, 21, width + 9, 5, '#707e82');
    box(left - 5, 22, width + 9, 2, '#b4b4a3');
    for (let u = left + 3; u < left + width - 6; u += 18) box(u, 26, 9, 9, '#7b8687');
  }

  // 炮管靠近炮口处收细，抛光箍只在上缘留高光。射孔内保留带铆钉的耳轴及承重底座。
  function cannon(a, variant, coast) {
    const { box, rod, oval } = a;
    const { length, width, top, gauge } = emplacementsBySize[variant].gun;
    const left = -length - 25;
    if (coast) {
      const roof = top - 9;
      for (let y = roof; y < 20; y++) {
        const w = round((y - roof) * 0.59);
        box(left - w, y, width + w * 2, 1, '#758588');
      }
      box(left - 2, roof, width + 4, 5, '#bdbda8');
      box(left - 20, 17, width + 40, 7, '#89978e');
      box(left - 20, 17, width + 40, 2, '#bac0ae');
    }
    box(left, top, width, 18 - top, '#58676c');
    box(left + 3, top + 2, width - 6, 14 - top, '#344751');
    box(left + 8, 12, width - 15, 6, '#647475');
    box(left + 8, 12, width - 15, 2, '#aba78f');
    for (let i = 0; i < 5; i++) box(left + 10 + (width - 21) / 4 * i, 15, 2, 2, '#364650');
    const rise = round(length * 0.16);
    oval(-length + 2, rise, 14, 8, '#4c5c61');
    rod(-length, rise, -2, 0, gauge, '#2b3d46');
    rod(-length, rise - 2, -2, -2, gauge - 4, '#475861');
    rod(-length, rise - gauge / 2 + 1, -2, 1 - gauge / 2, 2, '#95a4a1');
    oval(-length, rise, 7, 7, '#31434b');
    oval(-length, rise, 5, 5, '#958d6e');
    box(-length - 2, rise - 2, 4, 4, '#43555b');
    for (const x of [-length + 13, -19, -4]) {
      const y = round(-x * 0.16 - gauge / 2);
      box(x - 2, y - 1, 5, gauge + 3, '#293a41');
      box(x - 1, y, 3, gauge, '#8a8167');
      box(x - 1, y, 3, 3, '#e7ca8e');
    }
    box(-1, -gauge / 2, 3, gauge, '#1e3039');
  }

  // 完整炮位按规则中的固定炮口烘在一起。左射时整座镜像，镜头移动不会改变击发点。
  const emplacements = new WeakMap();
  function fort(gun, coast, variant, offshore) {
    const canvas = document.createElement('canvas');
    canvas.width = 432;
    canvas.height = 310;
    const a = SA.TerrainMachinery.pen(canvas.getContext('2d'));
    a.g.translate(266, 46);
    if (coast) headland(a, variant, offshore);
    else parapet(a, variant);
    cannon(a, variant, coast);
    emplacements.set(gun, canvas);
    return canvas;
  }

  // 炮台处于远岸。近处的台阶、潮水和本步改过标高的滩面都能遮住其下缘。
  function battery(a, gun, ter, variant, t) {
    const { g, box } = a;
    const { x, y, dir } = gun;
    const coast = ter.id === 'dover';
    const bay = ter.works.water.pools[0];
    const offshore = coast && x >= bay.x0 && x <= bay.x1;
    const image = emplacements.get(gun) || fort(gun, coast, variant, offshore);
    g.save();
    // 天空已画在屏幕底层。世界画布保留的实物像素正好是近岸遮罩，木扣和海雷也能遮住墙脚。
    g.globalCompositeOperation = 'destination-over';
    g.translate(round(x), round(y));
    g.scale(dir, 1);
    // 海礁底下的远浪只贴着自己的潮痕走，独立于车道上按水深判定的近岸白浪。
    if (offshore) {
      const edge = reefs[variant];
      for (let i = edge[0][0] + 4; i < edge.at(-1)[0]; i += 35) {
        const u = sin(1.7 * t + i + x);
        box(i + u * 8, edge[0][1] + 2 + 2 * u, 15 + 11 * u, 2, '#e0eee2b0');
      }
    }
    g.drawImage(image, -266, -46);
    g.restore();
  }

  // 贴地照明沿真实坡面和台阶铺开。光心随逼近逐渐增亮，边缘在爆炸半径内消散。
  function groundLight(a, p, t, groundAt) {
    const heat = p.source === 'battery';
    const glass = p.source === 'pane';
    const strength = clamp((t - p.at) / (p.impactAt - p.at));
    const radius = round(p.radius || p.size * 1.6);
    const light = heat ? '#ff8e36' : '#c0e8de';
    const core = glass ? '#fffec9' : '#ffe0a2';
    const alpha = a.g.globalAlpha;
    for (let i = -radius; i <= radius; i += 3) {
      const ratio = 1 - (i / radius) ** 2;
      const x = round(p.targetX) + i;
      const y = groundAt(x);
      const h = 3 + ratio * (4 + 10 * strength + 2 * sin(0.17 * x + 5 * t));
      a.g.globalAlpha = alpha * ratio * (0.19 + 0.48 * strength);
      a.box(x, y - h, 3, h + 5, light);
      a.g.globalAlpha *= ratio;
      a.box(x, y - 2, 3, 4, core);
    }
    a.g.globalAlpha = alpha;
  }

  // 炮口先露引火，发射后膨起短促焰舌和烟团。曳迹只截取已飞过的一小段真实抛物线。
  function shot(a, p, t, study) {
    const { box, rod, oval, g } = a;
    const { sourceX, sourceY, targetX, targetY } = p;
    const dir = Math.sign(targetX - sourceX);
    const age = t - p.fireAt;
    // 独立比稿只能接管预热与炮口短闪，在途实弹、预警落点和弹道仍共用下方的原画。
    if (study?.active && age < 0.48) {
      study.muzzle(a, p, t);
      if (age < 0) return;
    } else if (age < 0) {
      const heat = clamp((t - p.at) / (p.fireAt - p.at));
      const r = 3 + 6 * heat;
      oval(sourceX, sourceY, r + 4, r + 3, '#ff5d273d');
      oval(sourceX, sourceY, r, r, '#ff8b2d98');
      rod(sourceX - dir * 16, sourceY - 2, sourceX, sourceY - 4, 2, '#ffc076');
      box(sourceX - 2, sourceY - 3, 4, 6, '#fff7ae');
      return;
    } else if (age < 0.48) {
      const alpha = g.globalAlpha;
      g.globalAlpha *= 1 - age / 0.48;
      for (let i = 0; i < 5; i++) {
        const x = sourceX + dir * (5 + i * 4 + 44 * age);
        const y = sourceY + 7 * sin(4 * i) - age * 52;
        const r = 5 + i + age * 19;
        oval(x, y, r, r * 0.81, '#e6d7b988');
      }
      if (age < 0.14) {
        const extent = 63 - 295 * age;
        oval(sourceX, sourceY, 39, 27, '#ff8e353a');
        oval(sourceX, sourceY, 20, 15, '#ff9a4188');
        for (let i = -2; i <= 2; i++) {
          const u = extent * (1 - Math.abs(i) * 0.24);
          const y = sourceY - 0.16 * u + 7 * i;
          rod(sourceX, sourceY, sourceX + dir * u, y, 5, '#ffb64c');
        }
        rod(sourceX, sourceY, sourceX + dir * extent * 0.76, sourceY - 8, 7, '#fffadc');
      }
      g.globalAlpha = alpha;
    }
    const u = clamp(age / (p.impactAt - p.fireAt));
    const r = round(p.size * (0.21 + 0.29 * u));
    for (let j = 6; j > 0; j--) {
      const k = u - j * 0.009;
      if (k <= 0) continue;
      const x = sourceX + (targetX - sourceX) * k;
      const y = sourceY + (targetY - sourceY) * k - p.arc * k * (1 - k);
      const w = max(1, r - j);
      oval(x, y, w, w, j > 3 ? '#c7ada180' : '#ff8d37bc');
    }
    oval(p.x, p.y, r, r, '#231f26');
    oval(p.x - 1, p.y - 1, r - 2, r - 2, '#675451');
    box(p.x - 2, p.y - r + 1, 3, 2, '#ffefb5');
  }

  // 顶窗裂口沿真实窗格方向展开，松动的洞石露出暗缝。剥落后仅从原接缝落下少量碎屑。
  function debris(a, p, t) {
    const glass = p.source === 'pane';
    const { sourceX, sourceY } = p;
    const r = p.size / 2;
    const age = t - p.fireAt;
    if (glass && age < 0) {
      const frame = p.pane;
      for (const dir of [-1, 1]) {
        const x = min(frame.x + frame.dx, max(frame.x, sourceX + dir * 24));
        const y = frame.y + frame.dy * (x - frame.x) / frame.dx;
        a.rod(sourceX, sourceY, x, y + 3, 2, '#f8ffe2');
        a.rod(sourceX, sourceY, x, y + 5, 1, '#337381');
      }
    }
    if (!glass && age < 0) a.oval(sourceX, sourceY, r + 4, r * 0.6, '#10202c');
    for (let i = 0; i < 8; i++) {
      const u = (t - p.at) * 1.64 - i * 0.14;
      if (u <= 0 || u >= 1) continue;
      const x = sourceX + sin(i * 10.96) * (r + 6 * u);
      const y = sourceY + 53 * u * u;
      a.box(x, y, 2, 2 + i % 3, glass ? '#ebffeb' : '#708484');
    }
    if (glass) {
      if (age < 0) return;
      for (let i = 0; i < 5; i++) {
        const x = p.x + 3 * (i - 2), y = p.y + 7 * sin(4.5 * i + 13 * age);
        const dx = cos(10 * age + i) * 4;
        a.rod(x, y - 5, x + dx, y + 4, 3, '#4b8589');
        a.rod(x, y - 5, x + dx, y + 4, 1, '#ddfff7');
        a.box(x, y - 5, 2, 2, '#fffac9');
      }
    } else {
      const top = round(p.y - r);
      SA.TerrainMachinery.boulder(a, p.kind, round(p.x - r), top, p.size, p.size);
    }
  }

  // 烟团只烘焙一次。内层是翻卷的热色，外层是渐淡的煤烟，透明角之间仍能看见原场景。
  function cloud(color, shade, glow) {
    const canvas = document.createElement('canvas');
    canvas.width = 112;
    canvas.height = 92;
    const g = canvas.getContext('2d');
    for (let i = 0; i < 15; i++) {
      const x = 56 + 26 * sin(i * 2.4), y = 46 + 18 * cos(i * 2.4);
      const r = 18 + i % 9;
      const roll = g.createRadialGradient(x, y, 1, x, y, r);
      roll.addColorStop(0, y < 44 ? color : glow);
      roll.addColorStop(0.55, shade);
      roll.addColorStop(1, '#271e2300');
      g.fillStyle = roll;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    return canvas;
  }

  // 排口由车钩和炉座供汽。前沿跨过下一支管时，旧口只留余烬，新口接替喷流。
  // 每个烟团在世界坐标内循环上升，沿着坡面收低，最前一层的外缘止于真实热区边界。
  const clouds = new Map();
  function smoke(a, cam, s, t, groundAt) {
    const { g, box, plate } = a;
    const train = s.kind === 'exhaust';
    const metal = SA.TerrainMachinery;
    for (const { x, y } of s.ports) {
      if (!seen(cam, x, 58)) continue;
      const hot = x <= s.front;
      plate(x - 12, y + 4, 24, 15, metal.steel);
      plate(x - 16, y, 32, 8, train ? metal.brass : metal.rust);
      box(x - 11, y + 1, 22, 4, '#231920');
      for (let i = -9; i <= 9; i += 5) box(x + i, y + 1, 3, 4, hot ? '#ffb044' : '#645151');
    }
    if (s.front < cam.x) return;
    if (!clouds.has(s.kind)) {
      const tile = train ? cloud('#322e4059', '#583d3b44', '#ed853342')
        : cloud('#3818216c', '#7d2a2450', '#f765214f');
      clouds.set(s.kind, tile);
    }
    const tile = clouds.get(s.kind);
    const start = Math.floor((cam.x - 120) / 39) * 39;
    const end = min(s.front, cam.x + cam.w + 80);
    g.save();
    g.beginPath();
    for (let x = start; x < end; x += 4) {
      const floor = round(groundAt(x));
      g.rect(x, floor - s.height, min(4, end - x), s.height);
    }
    g.clip();
    for (let x = start; x < end + 18; x += 39) {
      for (let i = 0; i < 3; i++) {
        const phase = 0.37 * sin(x) + i / 3;
        const u = (1 + 0.48 * t + phase) % 1;
        const width = round(108 + u * 64);
        const height = round(92 + u * 43);
        const left = min(s.front - width * 0.79, x - width / 2 + 17 * sin(3 * t + x + i));
        const floor = groundAt(left + width / 2);
        const y = floor - height * 0.61 - u * (s.height - height * 0.47);
        g.globalAlpha = (1 - u * u) * clamp((s.front - x + 24) / 41);
        g.drawImage(tile, round(left), round(y), width, height);
      }
    }
    g.restore();
    const { sourceX, sourceY } = s;
    if (seen(cam, sourceX, 80)) {
      const wind = min(43, (s.front - sourceX) * 0.54);
      metal.plume(a, sourceX, sourceY, t, 107, 17, wind, train ? '#ffd9a7' : '#ffa447');
    }
    // 火星只出现在热烟笼罩的路幅，既不飞进前方安全区，也不混到上层烟囱的冷烟里。
    for (let i = 0; i < 27; i++) {
      const u = (t * 0.88 + i * 0.27) % 1;
      const x = s.front - 7 - i * 71 % 272 + 5 * sin(2 * t + i);
      if (!seen(cam, x, 2)) continue;
      box(x, groundAt(x) - 8 - u * 132, 2, 3, i % 3 ? '#ffb04e' : '#ffd993');
    }
  }

  // 各危机共享同一战斗时钟，不在画笔内积累时间或重新抽取落点。
  function draw(g, b, t, groundAt, study) {
    const { ter, cam, gauntlet } = b;
    const { batteries, falling } = ter.works;
    const a = SA.TerrainMachinery.pen(g);
    g.save();
    // 三维桥面已经画在底层，世界画布不再自带近岸遮罩。只裁远炮台的墙脚，炮弹仍可越过桥沿。
    const bridge = b.trial?.scenery?.deck && ter.works.stairs;
    if (bridge) {
      const depth = SA.GauntletView.lanePose(b)?.depth || 138, l = cam.x - 96, r = cam.x + cam.w + 96;
      g.save(); g.beginPath(); g.moveTo(l, cam.y - 96);
      g.lineTo(l, ter.at(l) - depth);
      for (const p of ter.points) if (p.x > l && p.x < r) g.lineTo(p.x, p.y - depth);
      g.lineTo(r, ter.at(r) - depth); g.lineTo(r, cam.y - 96); g.clip();
    }
    for (let i = 0; i < batteries.length; i++) {
      const gun = batteries[i];
      if (!seen(cam, gun.x, 266)) continue;
      if (study?.active) study.battery(a, gun, t, reefs[i % 3]);
      else battery(a, gun, ter, i % 3, t);
    }
    if (bridge) g.restore();
    if (gauntlet.smoke) smoke(a, cam, gauntlet.smoke, t, groundAt);
    for (const p of falling) {
      if (!p.source) continue;
      if (seen(cam, p.targetX, 106)) groundLight(a, p, t, groundAt);
      if (!seen(cam, p.x, 103) && !seen(cam, p.sourceX, 80)) continue;
      if (p.source === 'battery') shot(a, p, t, study);
      else debris(a, p, t);
    }
    g.restore();
  }
  return { draw };
})();
