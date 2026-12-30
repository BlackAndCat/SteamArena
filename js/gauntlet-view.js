// 突围战世界表现。只读战斗快照，粒子走战斗画面原有的容量和落地回收逻辑。
// 危机在车后、炮弹在车前，屏幕警戒留在调色之后，均不修改命中盒、随机序列或战斗时钟。
window.SA = window.SA || {};
SA.GauntletView = (() => {
  const A = SA.MobArt, P = SA.PAL;
  const visible = (cam, x, r) => x + r > cam.x && x - r < cam.x + cam.w;

  // 受击时刻按战局隔离，白影只随有限帧精灵生成一次。合成在小画布上进行，不回读像素。
  const flashes = new WeakMap(), masks = new WeakMap();
  let smokeShade, edgeLight, edgeWidth;
  function whiteMask(src) {
    let mask = masks.get(src);
    if (mask) return mask;
    mask = document.createElement('canvas'); mask.width = src.width; mask.height = src.height;
    const g = mask.getContext('2d');
    g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#fff'; g.fillRect(0, 0, mask.width, mask.height);
    masks.set(src, mask);
    return mask;
  }

  // 交错的深烟和火星停在实际热墙前沿。接近车队时还能透过烟看到路面和车辆。
  function smoke(g, b, t, groundAt) {
    const { front, row } = b.gauntlet, cam = b.cam;
    if (!row.crises.includes('smoke') || front < cam.x) return;
    const x = Math.round(front);
    if (!smokeShade) {
      smokeShade = g.createLinearGradient(-345, 0, 0, 0);
      smokeShade.addColorStop(0, '#351513bb'); smokeShade.addColorStop(0.86, '#9b372e86'); smokeShade.addColorStop(1, '#ed712309');
    }
    g.save(); g.translate(x, 0); g.fillStyle = smokeShade;
    g.fillRect(cam.x - x, cam.y, x - cam.x, cam.h); g.restore();
    if (!visible(cam, x, 220)) return;
    for (let i = 0; i < 42; i++) {
      const age = (t * 0.4 + i * 0.297) % 1, u = Math.round(x - 12 - (i * 37 % 167) + Math.sin(t + i) * 22);
      const y = Math.round(groundAt(u) - 250 * age);
      const r = Math.round(6 + 34 * age);
      g.fillStyle = i % 3 ? '#50242254' : '#8e352645';
      g.fillRect(u - r, y - r, r * 2, r * 2);
      g.fillStyle = P.fire[1 + i % 3]; g.fillRect(u + 20, y, 2, 3);
    }
  }

  // 运动相位只由出生时间、速度和真实击发时刻给出。向右追车的单位绕锚点镜像，炮口与落地点一起反向。
  function back(g, b, t, groundAt) {
    g.save();
    g.imageSmoothingEnabled = false;
    if (b.gauntlet) smoke(g, b, t, groundAt);
    for (const p of b.mobMines) {
      if (!visible(b.cam, p.x, 16)) continue;
      const x = Math.round(p.x), y = Math.round(p.y);
      const lit = t >= p.armed && Math.floor(t * 8) % 2;
      g.fillStyle = P.dark[0]; g.fillRect(x - 8, y - 4, 16, 4);
      g.fillStyle = P.iron[3]; g.fillRect(x - 6, y - 5, 12, 2);
      g.fillStyle = lit ? '#ff3726' : P.fire[1]; g.fillRect(x - 3, y - 7, 6, 3);
      if (lit) { g.fillStyle = '#f32f234d'; g.fillRect(x - 6, y - 10, 12, 9); }
    }
    const hits = flashes.get(b);
    for (const m of b.mobs) {
      if (m.dead || !visible(b.cam, m.x, m.w)) continue;
      const x = Math.round(m.x), y = Math.round(m.y), floor = m.airborne ? Math.round(groundAt(x)) : y;
      const elapsed = t - m.fired, moving = Math.abs(m.vx) > 2;
      const phase = Math.floor((t - m.born) * (moving ? 7 + Math.min(10, Math.abs(m.vx) / 14) : 10));
      const frame = m.kind === 'sentry' || m.kind === 'mortar_cart' ? elapsed < 0.1 ? 1 : elapsed < 0.21 ? 2 : 0
        : m.falling ? 2 : moving || m.airborne || m.kind === 'cauldron' || m.kind === 'supply_cart' ? phase : 0;
      const art = A.mob(m.kind, frame);
      g.fillStyle = m.airborne ? '#120e1b45' : '#10111c88';
      const shadow = Math.round(m.w);
      g.fillRect(x - Math.floor(shadow / 2), floor - 2, shadow, Math.round(2.5 * m.zoom));
      g.save(); g.translate(x, y);
      if (m.angle) g.rotate(m.angle);
      // 同一落点缩放整套画笔，吊舱断绳后的裁片、枪焰与引信仍使用原画局部坐标。
      g.scale(m.dir > 0 ? -m.zoom : m.zoom, m.zoom);
      if (m.falling && m.kind === 'paratroop_pod') {
        // 断绳后仅兵箱坠落，伞面在受击地点已经碎开。
        g.drawImage(art.c, 10, 40, 22, 20, -11, -20, 22, 20);
      } else g.drawImage(art.c, -art.ax, -art.ay);
      const flash = hits?.get(m.id);
      if (flash > t) {
        const alpha = g.globalAlpha;
        g.globalAlpha *= Math.min(0.88, (flash - t) * 12);
        g.drawImage(whiteMask(art.c), -art.ax, -art.ay);
        g.globalAlpha = alpha;
      } else if (flash) hits.delete(m.id);
      if (m.armed) {
        g.fillStyle = phase % 2 ? '#ff331b' : P.fire[3]; g.fillRect(-3, -16, 6, 6);
      }
      if (elapsed < 0.08 && m.kind !== 'steam_imp') {
        g.fillStyle = P.fire[3]; g.fillRect(-Math.round(m.w / (2 * m.zoom)) - 3, -Math.round(m.h * 0.65 / m.zoom), 6, 3);
      }
      g.restore();
      if (m.falling) {
        g.fillStyle = P.fire[2]; g.fillRect(x - 2, y - 23, 4, 8);
        g.fillStyle = '#382f36ad'; g.fillRect(x - 5 + phase % 5, y - 35, 7, 10);
      }
    }
    g.restore();
  }

  // 在火炮和车体之间显示小型曳光、迫击弹和水雾。雾的范围与 60 像素补给判定一致。
  function front(g, b, t) {
    g.save();
    for (const p of b.mobShots) {
      if (!visible(b.cam, p.x, 16)) continue;
      const x = Math.round(p.x), y = Math.round(p.y), r = p.size;
      if (r > 1) {
        g.fillStyle = P.dark[0]; g.fillRect(x - r, y - r, 2 * r, 2 * r);
        g.fillStyle = P.iron[3]; g.fillRect(x - 3, y - 3, 4, 2);
        g.fillStyle = P.fire[2]; g.fillRect(x - 1, y - r - 2, 2, 3);
      } else {
        g.strokeStyle = P.fire[3]; g.lineWidth = 1.5; g.beginPath();
        g.moveTo(x - p.vx * 0.027, y - p.vy * 0.027); g.lineTo(x, y); g.stroke();
        g.fillStyle = P.dark[1]; g.fillRect(x - 1, y - 1, 3, 3);
      }
    }
    for (const p of b.mobMists) {
      if (!visible(b.cam, p.x, 96)) continue;
      g.globalAlpha = Math.min(1, Math.max(0, p.until - t));
      const x = Math.round(p.x), y = Math.round(p.y);
      g.fillStyle = '#42c4cf7f'; g.fillRect(x - 60, y - 6, 120, 6);
      for (let i = 0; i < 30; i++) {
        const k = (t * 0.82 + i * 0.167) % 1;
        const u = x + Math.round(Math.sin(t * 1.4 + i * 7) * 53), v = y - Math.round(k * (45 + i % 5 * 9));
        g.fillStyle = i % 2 ? '#8ae3f35a' : '#3d95d264'; g.fillRect(u - 9, v - 5, 18, 10);
        g.fillStyle = P.water[3]; g.fillRect(u, v - 5, 2, 3);
      }
    }
    g.restore();
  }

  // 仅左侧有实际威胁时显示铜红色边光。使用设备像素，禁用动效时保留静态方向信息。
  function warning(g, b, pulse) {
    if (!(b.gauntlet?.warning > 0)) return;
    const { width, height } = g.canvas, w = Math.round(width * 0.075);
    g.save(); g.resetTransform();
    if (w !== edgeWidth) {
      edgeWidth = w; edgeLight = g.createLinearGradient(0, 0, w, 0);
      edgeLight.addColorStop(0, '#ff9954'); edgeLight.addColorStop(0.22, '#ce472ea3'); edgeLight.addColorStop(1, '#af351a00');
    }
    g.globalAlpha = b.gauntlet.warning * (pulse ? 0.68 + 0.2 * Math.sin(b.t * 9) : 0.64);
    g.fillStyle = edgeLight; g.fillRect(0, 0, w, height);
    g.restore();
  }

  // 一次事实只触发一簇表现。用局部编号打散速度，连续热伤、落水和埋雷都不逐帧堆积碎件。
  function event(d, part, b, feel, jolt) {
    const { action, kind, x, y, id, dir, sizeScale = 1, zoom = 1 } = d;
    if (action === 'death') flashes.get(b)?.delete(id);
    if (action === 'hit' && b) {
      let hits = flashes.get(b);
      if (!hits) flashes.set(b, hits = new Map());
      if (hits.get(id) > b.t + 0.04) return;
      hits.set(id, b.t + (d.deflect ? 0.13 : 0.085));
      const px = d.hitX ?? x, py = d.hitY ?? y - 12;
      // 锅沿挡弹时沿来弹一侧斜向上飞溅，普通命中只留短火星。顶口暴击仍走死亡分支。
      const back = Math.sign(px - x) || dir;
      if (d.deflect) part('glance', px, py, back * 250, -170, 0.19);
      for (let i = 0; i < Math.round((d.deflect ? 7 : 3) * sizeScale); i++)
        part('spark', px, py, back * (45 + i * 22), -30 - (i * 71 % 135), 0.12 + i * 0.012, i % 2 ? P.white : P.brass[3]);
    }
    const t = b.t;
    // 在表现侧按战斗时间合并连续接触，保留每轮第一声的完整碎片和手感，后续只撒少量特征件。
    const dense = t < feel.mobBurstUntil;
    if (action === 'death' && !dense) feel.mobBurstUntil = t + 0.12;
    if (d.cause === 'crush' && action === 'death' && !feel.jolt && !feel.reduced && !(t < feel.crushUntil)) {
      feel.crushUntil = t + 0.18;
      jolt(2.4 * sizeScale, 0.018, 0.12);
    }
    if (action === 'fire' && d.style === 'steamjet') {
      for (let i = 0; i < 8; i++) part('steam', x, y - 16 * zoom, dir * (170 + 31 * i), -25 - i * 5, 0.25 + 0.016 * i);
    }
    if (action === 'impact' || action === 'mine' || action === 'crash' || action === 'death') {
      const burst = action === 'mine' || kind === 'flank_spider' || kind === 'barrel' || d.critical;
      const n = Math.round(sizeScale * (d.critical ? 24 : dense ? 2 : burst ? 12 : 4));
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + (id || 0);
        const lift = (d.critical ? 55 : 6) * zoom, speed = burst ? 195 : 72;
        part(burst ? 'fire' : 'spark', x, y - lift, speed * Math.cos(a),
          speed * (Math.sin(a) - (d.critical ? 1.5 : 0.65)), burst ? 0.28 + i % 6 * 0.05 : 0.18);
      }
    }
    if (action === 'death') {
      const pieces = A.DEBRIS[kind], crush = d.cause === 'crush';
      const count = Math.round(sizeScale * (dense && !d.critical ? 2 : pieces.length + 1));
      for (let i = 0; i < count; i++) {
        const a = id + i * 2.4;
        part('shard', x, y - (d.critical ? 49 : 11) * zoom, Math.cos(a) * 145 - (crush ? dir * 78 : 0),
          Math.sin(a) * 70 - (crush ? 215 : 171), 0.94, { piece: pieces[i % pieces.length], zoom });
      }
    }
    if (action === 'cool' || action === 'death' && kind === 'supply_cart') {
      for (let i = 0; i < 15; i++) part('droplet', x, y - 8, 136 * Math.cos(i * 2.4), -110 - i * 13, 0.83);
    }
  }

  return { back, front, warning, event };
})();
