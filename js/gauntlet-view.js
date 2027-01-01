// 突围战世界表现。只读战斗快照，粒子走战斗画面原有的容量和落地回收逻辑。
// 危机在车后、炮弹在车前，屏幕警戒留在调色之后，均不修改命中盒、随机序列或战斗时钟。
window.SA = window.SA || {};
SA.GauntletView = (() => {
  const A = SA.MobArt, P = SA.PAL;
  const visible = (cam, x, r) => x + r > cam.x && x - r < cam.x + cam.w;

  // 受击时刻按战局隔离，白影只随有限帧精灵生成一次。合成在小画布上进行，不回读像素。
  const flashes = new WeakMap(), masks = new WeakMap();
  // 扫射与投弹共用射击时钟。只在这艘艇实际投弹的那一轮打开舱门。
  const drops = new WeakMap();
  let edgeLight, edgeWidth;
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

  // 铁路信号柱沿实路布置，末端有双立柱、绞盘和大灯。用同一组机械件让来时和回望仍能认出地点。
  // 每场只找一次不会压在断桥、机座或危岩上的柱脚，破坏后也不跟着车跑。
  const routePosts = new WeakMap();
  const laneRoads = new WeakMap();
  function posts(b, groundAt) {
    const route = b.gauntlet;
    if (routePosts.has(route)) return routePosts.get(route);
    const list = [];
    const span = route.end - route.start;
    for (const fraction of [0.29, 0.57, 0.8, 1]) {
      const finish = fraction === 1;
      const intended = route.start + span * fraction;
      const radius = finish ? 38 : 12;
      for (let i = 0; i < 25; i++) {
        const offset = Math.ceil(i / 2) * 16;
        const x = Math.round(intended + (i % 2 ? -offset : offset));
        const y = Math.round(groundAt(x));
        if (b.ter.damage?.posts.some(piece => piece.reach && Math.abs(piece.x - x) < radius + piece.reach)) continue;
        if (b.ter.solids.some(piece => piece.x0 < x + radius && piece.x1 > x - radius &&
            piece.y0 < y && piece.y1 > y - 90)) continue;
        if (Math.abs(groundAt(x - radius) - groundAt(x + radius)) > radius * 0.52) continue;
        if (b.ter.works.water.depth(x) > 8) continue;
        list.push({ x, y, finish });
        break;
      }
    }
    routePosts.set(route, list);
    return list;
  }

  // 灯笼保留深色轮廓和受光铜箍，白日场景与暗井都能看到灯芯。光晕只覆盖灯具近旁。
  function lamp(g, x, y, glass, energy) {
    g.fillStyle = '#252331';
    g.fillRect(x - 10, y - 13, 20, 26);
    g.fillRect(x - 13, y - 9, 26, 18);
    g.fillStyle = '#a16b40';
    g.fillRect(x - 10, y - 10, 20, 20);
    g.fillStyle = '#382932';
    g.fillRect(x - 8, y - 8, 16, 16);
    g.fillStyle = '#f0bd73';
    g.fillRect(x - 8, y - 10, 10, 2);
    if (energy <= 0) return;
    g.save();
    g.globalAlpha *= energy;
    g.fillStyle = glass;
    g.fillRect(x - 6, y - 7, 12, 14);
    g.fillRect(x - 7, y - 5, 14, 10);
    g.fillStyle = '#fff9d4';
    g.fillRect(x - 3, y - 5, 5, 7);
    g.globalAlpha *= 0.26;
    g.fillStyle = glass;
    g.fillRect(x - 20, y - 5, 40, 10);
    g.fillRect(x - 14, y - 14, 28, 28);
    g.restore();
  }

  function signal(g, b, post, time, active) {
    const { x, y, finish } = post;
    const route = b.gauntlet;
    const passed = route.start + route.progress * (route.end - route.start) >= x - 8;
    const height = finish ? 182 : 84;
    const alert = finish && route.act === 2 && b.enemies.some(car => car.boss && !car.dead);
    const warm = '#ffb441';
    let tint = passed ? '#60daca' : warm;
    if (alert) tint = '#ff6537';
    g.save();
    g.translate(x, y);
    // 限定塔脚与灯架，路面阴影和主角处在更近的一层。
    g.globalAlpha *= finish ? 0.92 : 0.77;
    if (finish) {
      g.fillStyle = '#4b4141';
      g.fillRect(-24, -height + 19, 48, 17);
      g.lineWidth = 4;
      g.strokeStyle = '#594844';
      g.beginPath();
      for (let i = 0; i < 3; i++) {
        const level = -i * 46;
        g.moveTo(-22, level);
        g.lineTo(22, level - 46);
        g.moveTo(22, level);
        g.lineTo(-22, level - 46);
      }
      g.stroke();
      g.fillStyle = '#262636';
      g.fillRect(-39, -height + 14, 78, 9);
      g.fillStyle = '#b78551';
      g.fillRect(-37, -height + 15, 74, 2);
      for (let bolt = -31; bolt <= 31; bolt += 10) g.fillRect(bolt, -height + 19, 2, 2);
      if (active && (route.quiet || alert)) {
        // 从灯头斜照至近侧地面。压轴上场后扫动范围缩短，始终给正面的车体留对比度。
        const reach = 255 + 130 * Math.sin(time * (alert ? 1.8 : 0.78));
        const light = g.createLinearGradient(0, -height, -reach, 0);
        light.addColorStop(0, alert ? '#ff723b7b' : '#fff4a78a');
        light.addColorStop(1, '#ffce6e00');
        g.fillStyle = light;
        g.beginPath();
        g.moveTo(0, -height - 6);
        g.lineTo(-reach - 123, -37);
        g.lineTo(-reach + 88, 0);
        g.lineTo(0, -height + 7);
        g.fill();
      }
    }
    for (const pole of finish ? [-22, 22] : [0]) {
      g.fillStyle = '#292836';
      g.fillRect(pole - 5, -height + 6, 10, height - 6);
      g.fillRect(pole - 9, -12, 18, 13);
      g.fillStyle = '#847161';
      g.fillRect(pole - 3, -height + 9, 3, height - 16);
      g.fillStyle = '#bf8650';
      for (let i = 16; i < height - 10; i += 36) g.fillRect(pole - 6, -i, 12, 3);
      g.fillStyle = '#a57444';
      g.fillRect(pole - 8, -10, 16, 2);
    }
    const pulse = active ? 0.8 + 0.2 * Math.sin(time * 7) : 1;
    const lit = passed || finish || route.quiet;
    lamp(g, 0, -height, tint, lit ? pulse : 0.32);
    if (finish) {
      // 双侧灯从静场到鸣笛依次锁定。空场保持余烬，压轴车阵亡后不再显示敌方警戒色。
      const ready = route.quiet ? (b.t - route.clearAt) / (route.quietUntil - route.clearAt) : 0;
      const leftOn = alert || ready > 0.33;
      const rightOn = alert || ready > 0.78;
      lamp(g, -22, -height, tint, leftOn ? pulse : 0.12);
      lamp(g, 22, -height, tint, rightOn ? 1 : 0.12);
    }
    g.restore();
  }

  function route(g, b, groundAt, active, study) {
    const t = b.t;
    for (const post of posts(b, groundAt)) {
      if (visible(b.cam, post.x, post.finish ? 510 : 26)) signal(g, b, post, t, active);
    }
    SA.GauntletSites.draw(g, b, t, groundAt, study);
  }

  // 两车共享一条固定宽度的路面。换位只投影僚机和接地点，主车速度、镜头和路肩都不随横移改变。
  function lanePose(b) {
    if (!b.convoy) return null;
    const car = b.wingman;
    const progress = car.dead ? 0 : b.convoy.lane;
    if (!progress && !b.gauntlet) return null;
    const amount = progress * progress * (3 - 2 * progress);
    const scale = 1 - 0.2 * amount;
    const base = b.bridge.bounds(car).bottom;
    // 首次铺路后固定纵深，打掉主车上层装甲也不让整幅路面突然收窄。
    const depth = laneRoads.get(b.convoy)?.height
      || Math.round(Math.min(204, Math.max(96, b.p.frame.height * 0.83 + 18)));
    let clearance = depth - 18;
    // 洞口取车顶经过的整段岩面，连窄石喉的折点也要检查。窗梁只看仍有玻璃的跨。
    const roof = b.ter?.vault;
    const panes = b.ter?.works?.panes;
    if (amount && (roof || panes?.length)) {
      const half = (car.frontCol - car.minCol + 1) * SA.K.CELL * scale / 2;
      const l = car.pivX - half, r = car.pivX + half;
      let limit = -Infinity;
      if (roof) {
        limit = Math.max(-roof.at(l), -roof.at(r));
        for (const point of roof.points) {
          if (point.x >= l && point.x <= r) limit = Math.max(limit, -point.y);
        }
      }
      for (const p of panes || []) {
        if (!p.hp || p.x + p.dx < l || p.x > r) continue;
        limit = Math.max(limit, p.y, p.y + p.dy);
      }
      const top = base - car.frame.height * scale - Math.abs(car.kw) * half;
      clearance = Math.max(0, Math.min(clearance, top - limit - 10));
    }
    const rise = Math.round(clearance * amount);
    return { amount, scale, rise, base, depth };
  }

  // 每幅路面由远、中、近三段组成，接缝与高光共用同一组材质色。
  function roadPalette(id, plate) {
    switch (id) {
      case 'parade':
        return { strata: { far: '#a7a198', mid: '#bcb6ac', near: '#d3ccbf' }, seam: '#736c68', highlight: '#fbf5e7' };
      case 'floe':
        return { strata: { far: '#7da1ab', mid: '#a4c2ca', near: '#cde2df' }, seam: '#4f798e', highlight: '#e8fff7' };
      case 'channel':
        return { strata: { far: '#284053', mid: '#334e60', near: '#3e5e6b' }, seam: '#12212f', highlight: '#86afba' };
      case 'karst':
        return { strata: { far: '#2b424d', mid: '#3c5660', near: '#516c71' }, seam: '#192b35', highlight: '#84a7a1' };
      case 'dover':
        return { strata: { far: '#82705a', mid: '#9f8a70', near: '#b6a282' }, seam: '#584f46', highlight: '#d6c8ab' };
      default:
        if (plate) {
          return { strata: { far: '#3c444c', mid: '#4b555a', near: '#5d686a' }, seam: '#1c2932', highlight: '#9a9c8d' };
        }
        return { strata: { far: '#797778', mid: '#938b80', near: '#afa494' }, seam: '#615c58', highlight: '#deceaf' };
    }
  }

  // 先烘一段能首尾相接的透视铺装，再按实际地高逐段贴在近岸之后。
  // 横向纹理只认世界列；镜头移动、停车、刹车与切换编队都不会挪动砖缝或凭空生成土台。
  function passingLane(g, b, lane, groundAt, study) {
    const car = b.wingman;
    const { amount, scale, rise, base, depth } = lane;
    const { flood, water } = b.ter?.works || {};
    let strip = laneRoads.get(b.convoy);
    if (!strip) {
      strip = document.createElement('canvas');
      strip.width = 960;
      strip.height = depth;
      const ctx = strip.getContext('2d');
      const { box, rod } = SA.TerrainMachinery.pen(ctx);
      const id = b.ter?.id;
      const snow = id === 'floe';
      const rock = id === 'karst' || id === 'dover';
      const plate = ['clock', 'channel', 'express', 'pithead', 'retort'].includes(id);
      const { strata, seam, highlight } = roadPalette(id, plate);
      const middle = Math.round(depth * 0.22);
      const near = Math.round(depth * 0.53);
      const rows = [
        { top: 0, height: middle, pitch: 96, offset: 0, color: strata.far },
        { top: middle, height: near - middle, pitch: 120, offset: 60, color: strata.mid },
        { top: near, height: depth - near, pitch: 160, offset: 0, color: strata.near },
      ];
      for (const { top, height, pitch, offset, color } of rows) {
        box(0, top, strip.width, height, color);
        if (rock || snow) continue;
        // 后排石板更短、更窄，竖缝向远处收束。钢板在接缝旁留成对的铆头。
        box(0, top, strip.width, 2, seam);
        box(0, top + 2, strip.width, 1, highlight);
        for (let x = offset; x < strip.width; x += pitch) {
          const skew = Math.round(Math.sin(x / strip.width * Math.PI * 2) * height * 0.48);
          rod(x, top + 2, x - skew, top + height - 1, 2, seam);
          rod(x + 2, top + 3, x - skew + 2, top + height - 1, 1, highlight);
          if (plate) {
            for (const u of [x + 7, x + pitch - 9]) {
              box(u, top + 6, 3, 4, seam);
              box(u, top + 6, 2, 1, highlight);
            }
          }
        }
      }
      // 干滩和冰面只保留细砾与擦痕，不在天然坡面上切出整齐的板缝。
      const count = rock || snow ? 235 : 63;
      for (let i = 0; i < count; i++) {
        const x = i * 257 % strip.width, y = 4 + i * 137 % (depth - 5);
        ctx.globalAlpha = 0.13 + 0.12 * Math.sin(i * 3.9);
        box(x, y, 3 + i * 7 % 19, 1 + i % 2, i % 3 ? seam : highlight);
      }
      ctx.globalAlpha = 1;
      box(0, 0, strip.width, 2, highlight);
      box(0, 3, strip.width, 1, seam);
      // 隧道侧道由透光钢栅接起，后轮下方留一条连续承重梁。舷窗下缘和水光能从横板间穿出。
      if (id === 'channel') {
        for (let y = 5; y < depth; y += 9) ctx.clearRect(0, y, strip.width, 6);
        box(0, 17, strip.width, 8, seam);
        box(0, 17, strip.width, 2, '#edc689');
        box(0, 19, strip.width, 2, '#8a714f');
      }
      // 潮痕只给原路面染色。小片从远到近逐渐加深，透明的远沿不重复勾出一条水线。
      if (water?.pools.length || water?.surge) {
        const film = document.createElement('canvas');
        film.width = 240;
        film.height = depth;
        const ink = film.getContext('2d');
        const wash = ink.createLinearGradient(0, 0, 0, depth);
        wash.addColorStop(0, '#4e889b42');
        wash.addColorStop(0.16, '#4e889ba8');
        wash.addColorStop(1, id === 'pumphouse' ? '#36574be6' : '#29576be3');
        ink.fillStyle = wash;
        ink.fillRect(0, 0, film.width, depth);
        ink.fillStyle = '#b1dfdd73';
        for (let i = 0; i < 19; i++) ink.fillRect(i * 97 % film.width, 14 + i * 53 % (depth - 15), 5 + i % 11, 1);
        strip.film = film;
      }
      strip.marks = [];
      laneRoads.set(b.convoy, strip);
    }
    // 铺装在已有机关和水面之后。并拢相邻等高列，洞口、弹坑和会升降的车厢仍按当前标高收笔。
    const left = Math.floor(b.cam.x) - 18, right = Math.ceil(b.cam.x + b.cam.w) + 18;
    g.save();
    if (flood) {
      // 海底隧道的钢壁不透光。钢栅在墙前延伸，留出喷流、闸板和可击碎的实体位置。
      g.globalAlpha *= 0.76;
      const holes = () => {
        g.rect(left, b.cam.y - 24, right - left, b.cam.h + 48);
        g.clip('evenodd');
        g.beginPath();
      };
      g.beginPath();
      for (const s of b.ter.solids) {
        if (s.x1 < left || s.x0 > right) continue;
        g.rect(s.x0 - 1, s.y0 - 1, s.x1 - s.x0 + 2, s.y1 - s.y0 + 2);
      }
      holes();
      for (const jet of flood.jets) {
        const { x, y, dx, dy } = jet;
        g.moveTo(x, y - 16);
        g.lineTo(x + dx, y + dy - 16);
        g.lineTo(x + dx, y + dy + 16);
        g.lineTo(x, y + 16);
        g.closePath();
        holes();
      }
    } else {
      g.globalCompositeOperation = 'destination-over';
      // 只沿规则已经打通的列延展断口。前沿的真实裂纹、水花和掉落碎片仍留在断口上层。
      for (const gap of b.ter?.damage?.danger || []) {
        if (gap.right <= left || gap.left >= right) continue;
        const w = gap.right - gap.left;
        const ice = gap.kind === 'deep';
        const h = Math.min(depth * 0.65, 7 + w * 0.18);
        const line = ice ? SA.TerrainDamageArt.waterline(b.ter, gap.left + w / 2) : null;
        for (let x = Math.floor(gap.left); x < gap.right; x += 4) {
          const u = Math.min(1, (x + 2 - gap.left) / w);
          const cut = Math.round(h * Math.sqrt(4 * u * (1 - u)) + 2 * Math.sin(x));
          const y = Math.round(line ?? groundAt(x));
          const span = Math.min(4, Math.ceil(gap.right - x));
          if (ice && cut > 13 && Math.sin(x * 0.42) > 0.4) {
            g.fillStyle = '#6da6b5';
            g.fillRect(x, y - 10 - Math.round(3 * Math.sin(x * 0.087)), span, 1);
          }
          g.fillStyle = ice ? '#234f68' : '#2c2629b8';
          g.fillRect(x, y - cut, span, cut + 1);
          g.fillStyle = ice ? '#89beca' : '#191820';
          g.fillRect(x, y - cut - 3, span, 3);
        }
      }
    }
    // 样机只换底纹，水膜、破口、钢栅透空和实际车辙仍读同一张原始路面。
    const road = study?.active ? study.road(strip) : strip;
    let start = left, y = Math.round(groundAt(left));
    for (let x = left + 1; x <= right; x++) {
      const next = Math.round(groundAt(x));
      if (next === y && x < right && x % strip.width && (!strip.film || x % 24)) continue;
      const u = (start % strip.width + strip.width) % strip.width;
      // 在同高段取实水深，追击水前缘按半格收口。原有水面、浪花和掩体仍由场地画笔遮挡。
      const wet = strip.film && water.surfaceAt((start + x) / 2);
      const height = flood && wet != null ? Math.max(0, depth + Math.round(wet) - y - 3) : depth;
      if (height && wet != null) {
        const alpha = g.globalAlpha;
        g.globalAlpha *= Math.min(1, Math.max(0, (y - wet) / 22));
        g.drawImage(strip.film, u % strip.film.width, 0, x - start, height, start, y - depth, x - start, height);
        g.globalAlpha = alpha;
      }
      // 隔离试装由实车道的三维网格承接铺装，水膜、弹坑和正在换位的车辙照常落在原处。
      if (height && !b.trial?.scenery?.deck) g.drawImage(road, u, 0, x - start, height, start, y - depth, x - start, height);
      y = next;
      start = x;
    }
    g.restore();
    // 每只承重轮足按车身相同的支点缩放。只在实际滚动中记录尾端车辙，轮印留在原地逐渐淡出。
    const marks = strip.marks;
    let rear;
    g.save();
    if (amount) {
      g.globalAlpha *= amount;
      for (const point of car.support?.points || []) {
        if (!point.load || water?.depth(point.x, point.y)) continue;
        const x = Math.round(car.pivX + (point.x - car.pivX) * scale);
        const y = Math.round(base + (point.y - base) * scale - rise);
        g.fillStyle = '#1716209e';
        g.fillRect(x - 4, y - 1, 8, 4);
        if (!rear || (x - rear.x) * car.vx < 0) rear = { x, y, t: b.t, ground: groundAt(x) };
      }
    }
    if (rear && Math.abs(car.vx) > 2 && (!marks.length || Math.abs(marks.at(-1).x - rear.x) >= 6)) {
      marks.push(rear);
    }
    while (marks.length && b.t - marks[0].t > 2.2) marks.shift();
    for (const mark of marks) {
      if (Math.abs(groundAt(mark.x) - mark.ground) > 3 || water?.depth(mark.x)) continue;
      g.globalAlpha = Math.min(0.36, (2.2 + mark.t - b.t) * 0.36);
      g.fillStyle = '#2d2626';
      g.fillRect(mark.x - 2, mark.y, 4, 3);
      g.fillRect(mark.x - 3, mark.y + 5, 4, 2);
    }
    g.restore();
  }

  // 运动相位只由出生时间、速度和真实击发时刻给出。向右追车的单位绕锚点镜像，炮口与落地点一起反向。
  function back(g, b, t, groundAt, active, lane, study) {
    g.save();
    g.imageSmoothingEnabled = false;
    if (lane) passingLane(g, b, lane, groundAt, study);
    if (b.gauntlet) route(g, b, groundAt, active, study);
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
      // 行进相位不得进入击发、卸雷或坠毁帧。只读取这台机械已经发生的事件。
      const firing = m.kind === 'soldier' || m.kind === 'sentry' || m.kind === 'mortar_cart' ||
        (m.kind === 'gyro_drone' && drops.get(m) === m.fired);
      let frame = moving || m.airborne || m.kind === 'cauldron' || m.kind === 'supply_cart' ? phase % 4 : 0;
      if (m.falling) frame = m.kind === 'paratroop_pod' ? 4 : 6;
      else if (firing && elapsed < 0.21) frame = elapsed < 0.1 ? 4 : 5;
      else if (m.kind === 'sapper_hound' && m.retreat) frame += 4;
      else if (m.kind === 'barrel' && moving) frame = phase % 8;
      const art = A.mob(m.kind, frame);
      g.fillStyle = m.airborne ? '#120e1b45' : '#10111c88';
      const shadow = Math.round(m.w);
      g.fillRect(x - Math.floor(shadow / 2), floor - 2, shadow, Math.round(2.5 * m.zoom));
      g.save(); g.translate(x, y);
      if (m.angle) g.rotate(m.angle);
      // 同一落点缩放整套画笔。断绳后的兵箱与受击白影使用同一张无伞帧。
      g.scale(m.dir > 0 ? -m.zoom : m.zoom, m.zoom);
      g.drawImage(art.c, -art.ax, -art.ay);
      const flash = hits?.get(m.id);
      if (flash > t) {
        const alpha = g.globalAlpha;
        g.globalAlpha *= Math.min(0.88, (flash - t) * 12);
        g.drawImage(whiteMask(art.c), -art.ax, -art.ay);
        g.globalAlpha = alpha;
      } else if (flash) hits.delete(m.id);
      if (m.armed) {
        g.fillStyle = phase % 2 ? '#ff331b' : P.fire[3]; g.fillRect(-3, -19, 6, 6);
      }
      if (elapsed < 0.08 && art.muzzle) {
        g.fillStyle = P.fire[3]; g.fillRect(art.muzzle[0] - 4, art.muzzle[1] - 1, 6, 3);
      }
      g.restore();
      if (m.falling) {
        g.fillStyle = P.fire[2]; g.fillRect(x - 2, y - 23, 4, 8);
        g.fillStyle = '#382f36ad'; g.fillRect(x - 5 + phase % 5, y - 35, 7, 10);
      }
    }
    g.restore();
  }

  // 静场尽头先见车灯穿雾，再由汽笛和履带声接手。画笔只按规则给出的入场位取景，
  // 不登记碰撞体。换位时每隔短时重新判断来车方向，实际出现后改用不可移动的入场事实。
  const entries = new WeakMap();
  const forecasts = new WeakMap();
  let steamTile;
  function arrive(b, event) {
    const recent = entries.get(b) || [];
    recent.push({ ...event, time: b.t });
    entries.set(b, recent);
  }

  function vapor() {
    if (steamTile) return steamTile;
    steamTile = document.createElement('canvas');
    steamTile.width = 52;
    steamTile.height = 36;
    const { oval } = SA.TerrainMachinery.pen(steamTile.getContext('2d'));
    for (let i = 0; i < 13; i++) {
      const x = 26 + Math.round(13 * Math.cos(i * 2.4));
      const y = 18 + Math.round(7 * Math.sin(i * 2.4));
      oval(x, y + 2, 12, 9, '#72717d4d');
      oval(x, y, 11, 8, '#ccbfa649');
      oval(x - 1, y - 3, 9, 6, '#f5edd23e');
    }
    return steamTile;
  }

  // 保留车顶与炮口的可读轮廓。雾贴着接地线向两侧分开，亮斑沿来车方向扫过，不遮玩家车头。
  function engineLight(g, b, site, age) {
    const { x, half, height, rear, boss } = site;
    if (age > 0.85 || !visible(b.cam, x, half + 242)) return;
    const build = Math.min(1, Math.max(0, 1 + age / 1.25));
    const release = Math.max(0, age / 0.85);
    const strength = build * (1 - release);
    const dir = rear ? 1 : -1;
    const nose = x + dir * (half - 11);
    const y = b.bridge.groundAt(nose) - Math.min(48, height * 0.38);
    g.save();
    const width = half * 2 + 24;
    const tile = vapor();
    const count = boss ? 14 : 8;
    for (let i = 0; i < count; i++) {
      const flow = 2 * i / (count - 1) - 1;
      const center = x + flow * (width / 2 + 75 * release);
      const size = 65 + 23 * Math.sin(3 * age + i * 4.1) + 33 * strength;
      const rise = (1 - Math.abs(flow)) * 19 + 12 * Math.sin(i * 1.8) + release * 43;
      g.globalAlpha = strength * (boss ? 0.72 : 0.46);
      g.drawImage(tile, Math.round(center - size / 2), Math.round(b.bridge.groundAt(center) - rise - size * 0.55),
        Math.round(size), Math.round(size * 0.64));
    }
    if (boss && age < 0.4) {
      g.translate(Math.round(nose), Math.round(y));
      g.scale(dir, 1);
      const reach = 108 + 124 * build;
      const glow = g.createLinearGradient(0, 0, reach, 0);
      glow.addColorStop(0, '#fffad8');
      glow.addColorStop(0.22, '#ffc36fa6');
      glow.addColorStop(1, '#ffbb4900');
      g.globalAlpha = strength * Math.min(1, (0.4 - age) * 4);
      g.fillStyle = glow;
      g.beginPath();
      g.moveTo(0, -4);
      g.lineTo(reach, -24);
      g.lineTo(reach, 58);
      g.lineTo(0, 4);
      g.fill();
      g.fillStyle = '#ffffda';
      g.fillRect(-5, -5, 12, 9);
      g.fillRect(-19, -1, 55, 2);
    }
    g.restore();
  }

  function arrivals(g, b) {
    const route = b.gauntlet;
    if (route.quiet && route.quietUntil - b.t <= 1.25) {
      let forecast = forecasts.get(b);
      if (!forecast || b.t >= forecast.until) {
        const site = SA.Gauntlet.approach(b);
        forecast = { until: b.t + 0.1, site: site && { ...site, boss: true } };
        forecasts.set(b, forecast);
      }
      if (forecast.site) engineLight(g, b, forecast.site, b.t - route.quietUntil);
      return;
    }
    const recent = entries.get(b);
    if (!recent) return;
    while (recent.length && recent[0].time + 0.85 < b.t) recent.shift();
    if (!recent.length) entries.delete(b);
    for (const event of recent) engineLight(g, b, event, b.t - event.time);
  }

  // 在火炮和车体之间显示小型曳光、迫击弹和水雾。雾的范围与 60 像素补给判定一致。
  function front(g, b, t, active) {
    g.save();
    if (active && b.gauntlet) arrivals(g, b);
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

  // 只收集真实画外目标。大车压过小兵，同一方向只留一个铜标；已经入画的车辆交回世界画面。
  function threats(b) {
    const { cam, bridge } = b;
    const edges = { left: null, right: null };
    function choose(left, right, y, weight) {
      if (right >= cam.x && left <= cam.x + cam.w) return;
      const side = right < cam.x ? 'left' : 'right';
      const distance = side === 'left' ? cam.x - right : left - cam.x - cam.w;
      if (weight < 3 && distance > 205) return;
      const current = edges[side];
      if (current && (current.weight > weight || current.weight === weight && current.distance <= distance)) return;
      edges[side] = { y, distance, weight };
    }
    if (b.gauntlet.quiet || b.ending || b.intro) return edges;
    for (const car of b.enemies) {
      if (car.dead || car.reserve) continue;
      const box = bridge.bounds(car);
      choose(box.left, box.right, (box.top + box.bottom) / 2, car.boss ? 4 : 3);
    }
    for (const mob of b.mobs) {
      if (mob.dead || mob.falling || mob.withdraw || mob.kind === 'supply_cart') continue;
      // 正面每批步兵都会从屏边入场。只标侧袭、高威胁和已开火的远程组。
      const danger = mob.armed || mob.kind === 'flank_spider' || mob.kind === 'barrel' || mob.kind === 'sapper_hound';
      if (!danger && mob.x > b.p.pivX && !(b.t - mob.fired < 0.5)) continue;
      choose(mob.x - mob.w / 2, mob.x + mob.w / 2, mob.y - mob.h / 2, danger ? 2 : 1);
    }
    return edges;
  }

  // 铜色折角的尖端指向来袭方向。缩小到掌机宽度后保留深色描边与一枚高亮铆钉。
  function bearing(g, target, height, cam, pulse) {
    const scale = height / 720;
    const y = Math.max(176, Math.min(475, (target.y - cam.y) * cam.z));
    const heavy = target.weight > 2;
    const boss = target.weight === 4;
    g.save();
    g.scale(scale, scale);
    g.translate(18 + pulse * 3, Math.round(y));
    if (!heavy) g.scale(0.78, 0.78);
    function chevron(x, size, color) {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + size, -size);
      g.lineTo(x + size + 4, -size + 7);
      g.lineTo(x + 10, 0);
      g.lineTo(x + size + 4, size - 7);
      g.lineTo(x + size, size);
      g.fill();
    }
    chevron(-3, 22, '#211b25');
    chevron(0, 18, '#ad5932');
    chevron(2, 15, boss ? '#ff8c40' : '#e7aa57');
    g.fillStyle = '#ffe5a1';
    g.fillRect(6, -2, 4, 4);
    if (heavy) {
      g.fillStyle = '#291e24';
      g.fillRect(17, -6, 12, 12);
      g.fillStyle = boss ? '#ff572e' : '#d68948';
      g.fillRect(19, -4, 8, 8);
      g.fillStyle = '#fff6c9';
      g.fillRect(20, -3, 4, 4);
    }
    g.restore();
  }

  // 交火时压低前方余光、保留绕后警戒。静场用短暂冷光收束，再从终点方向透入暖色。
  function warning(g, b, animated) {
    if (b.ending || b.intro) return;
    const { width, height } = g.canvas;
    const route = b.gauntlet;
    g.save();
    g.resetTransform();
    if (route.quiet) {
      const elapsed = (b.t - route.clearAt) / (route.quietUntil - route.clearAt);
      const strength = Math.sin(Math.PI * Math.min(1, elapsed));
      g.fillStyle = '#78978d';
      g.globalAlpha = 0.085 * strength;
      g.fillRect(0, 0, width, height);
      if (animated && elapsed > 0.65) {
        const light = g.createLinearGradient(width * 0.5, 0, width, 0);
        light.addColorStop(0, '#fbc36700');
        light.addColorStop(1, '#ffbb55');
        g.fillStyle = light;
        g.globalAlpha = 0.27 * (elapsed - 0.65) / 0.35;
        g.fillRect(width * 0.5, 0, width * 0.5, height);
      }
      g.restore();
      return;
    }
    const edges = threats(b);
    const w = Math.round(width * 0.068);
    if (w !== edgeWidth) {
      edgeWidth = w;
      edgeLight = g.createLinearGradient(0, 0, w, 0);
      edgeLight.addColorStop(0, '#ff9954');
      edgeLight.addColorStop(0.22, '#ce472ea3');
      edgeLight.addColorStop(1, '#af351a00');
    }
    const pulse = animated ? Math.sin(b.t * 8) : 0;
    for (const side of ['left', 'right']) {
      const target = edges[side];
      const rear = side === 'left' ? route.warning : 0;
      if (!target && !rear) continue;
      g.save();
      if (side === 'right') {
        g.translate(width, 0);
        g.scale(-1, 1);
      }
      const severity = target ? 0.42 + 0.11 * target.weight : 0;
      g.globalAlpha = Math.max(rear * 0.62, severity) * (0.74 + pulse * 0.2);
      g.fillStyle = edgeLight;
      g.fillRect(0, 0, w, height);
      g.globalAlpha = 1;
      if (target) bearing(g, target, height, b.cam, pulse);
      g.restore();
    }
    g.restore();
  }

  // 直接从原锅图拆下轮架、整圈锅沿和两片铆板。沿用小兵乙稿的低抛主体和顺弹道高抛，
  // 第一帧就留出断缝，免得夹车时所有碎件都重叠在轮底。只关动效时在原地留下翻扣的轮架。
  function breakCauldron(d, part, dense, still) {
    const { x, y, zoom, dir } = d, kick = d.hitDir || -dir;
    const flip = dir > 0 ? -1 : 1;
    part('shard', x, still ? y - 1 : y - 11 * zoom, still ? 0 : kick * 84, still ? 0 : -76, 6,
      { piece: 'wheel', cut: [3, 35, 56, 23], flip, zoom, wreck: true, still });
    if (still) return;
    part('shard', x + kick * 5 * zoom, y - 62 * zoom, kick * 195, -270, 1.9,
      { piece: 'lip', cut: [0, 0, 62, 12], flip, zoom });
    if (dense) return;
    for (const side of [-1, 1]) {
      const forward = side === kick;
      part('shard', x + side * 21 * zoom, y - (forward ? 36 : 32) * zoom,
        kick * (forward ? 308 : 47), forward ? -178 : -234, 1.7,
        { piece: 'plate', cut: [side === flip ? 31 : 0, 12, 31, 23], flip, zoom });
    }
  }

  // 一次事实只触发一簇表现。用局部编号打散速度，连续热伤、落水和埋雷都不逐帧堆积碎件。
  function event(d, part, b, feel, jolt, active = true) {
    const { action, kind, x, y, id, dir, sizeScale = 1, zoom = 1 } = d;
    if (action === 'fire' && d.style === 'drop') {
      const drone = b.mobs.find(m => m.id === id);
      if (drone) drops.set(drone, b.t);
    }
    if (action === 'death') flashes.get(b)?.delete(id);
    const pot = action === 'death' && kind === 'cauldron';
    if (!active) {
      if (pot) breakCauldron(d, part, false, true);
      return;
    }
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
      // 蜘蛛的死亡事件和规则爆心同位。保留随后抛出的实物残骸，火核和火星只发一次。
      const spider = action === 'death' && kind === 'flank_spider';
      if (spider) part('blast_core', x, y - 10, 0, 0, 0.56, { r: 31 * sizeScale, spider: true });
      const n = Math.round(sizeScale * (d.critical ? 24 : dense ? 2 : burst ? 12 : 4));
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + (id || 0);
        const lift = (d.critical ? 55 : pot ? 32 : 6) * zoom, speed = burst ? 195 : pot ? 145 : 72;
        part(spider ? 'ember' : burst ? 'fire' : 'spark', x, y - lift, speed * Math.cos(a),
          speed * (Math.sin(a) - (d.critical ? 1.5 : 0.65)), burst ? 0.28 + i % 6 * 0.05 : 0.18, spider ? P.fire[2 + i % 2] : undefined);
      }
    }
    if (pot) return breakCauldron(d, part, dense, false);
    if (action === 'death' || action === 'crash') {
      const pieces = A.DEBRIS[kind], crush = d.cause === 'crush', crash = action === 'crash';
      const air = kind === 'gyro_drone' || kind === 'paratroop_pod';
      const kick = d.hitDir || (crush ? -dir : Math.cos(id));
      // 小兵乙稿以实际击飞方向镜像。密集时留低抛主件和一枚高抛轻片，沿用原粒子上限。
      if (kind === 'soldier' && d.hitDir && !crush) {
        for (let i = 0; i < (dense ? 2 : 7); i++) {
          const a = i * 2.399;
          const vx = kick * (232 + 130 * Math.cos(a)), vy = i ? -110 - 142 * (1 + Math.sin(a)) : -76;
          const size = Math.round((!i ? 22 : i % 3 ? 9 : 13) * sizeScale);
          part('shard', x, y - 25 * sizeScale, vx, vy, i ? 1.5 : 6,
            { piece: pieces[i % pieces.length], zoom, size, wreck: !i });
        }
        return;
      }
      // 主件低抛先落，空中散架时保留坠落主体，直到真实撞地通知再就地拆下它。
      if (!air || crash) part('shard', x, y - (crash ? 3 : 10) * zoom, kick * 64,
        crash ? -38 : -81, 6, { piece: pieces[0], zoom, wreck: true });
      const count = crash ? 0 : Math.round(sizeScale * (dense && !d.critical ? 2 : pieces.length + 1));
      for (let i = 1; i < count; i++) {
        const a = id + i * 2.4;
        part('shard', x, y - (d.critical ? 49 : 11) * zoom, Math.cos(a) * 112 + kick * 78,
          Math.sin(a) * 70 - (crush ? 215 : 171), 0.94, { piece: pieces[i % pieces.length], zoom });
      }
    }
    if (action === 'cool' || action === 'death' && kind === 'supply_cart') {
      for (let i = 0; i < 15; i++) part('droplet', x, y - 8, 136 * Math.cos(i * 2.4), -110 - i * 13, 0.83);
    }
  }

  return { back, front, warning, event, lanePose, threats, posts, arrive };
})();
