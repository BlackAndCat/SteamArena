// 前景地形的最终像素绘制。只读本局受力、破口和时钟，不向规则层回写，不消耗战斗随机数。
window.SA = window.SA || {};
SA.TerrainFinish = (() => {
  const { round, sin, cos, floor, abs, min, max } = Math;
  const { pen, steel, brass } = SA.TerrainMachinery;

  // 白汽从裂缝直冲，遇冷才在高处展开。三块实色沿同一条风向卷起，不叠半透明烟球。
  function steam(a, x, y, h, t, radius = 2) {
    const { box, g } = a, main = radius > 2;
    for (let j = 0; j < h; j += 2) {
      const u = j / h, k = u * u, phase = 15 * u + 6 * k - t * 9;
      const bend = u * (4 * sin(phase * 0.5) + 2 * sin(phase * 1.3));
      let center = x + 22 * k + bend;
      let w = (2 + u * 5 + 18 * k) * min(1, (1 - u) * 9);
      if (main) {
        // 高压破口的汽芯在下半段保持挺直。高处随风扩散，错开相邻两处凝结的节奏。
        center += k * (24 + 15 * sin(x * 0.035) + 10 * sin(phase * 1.53));
        w = (radius * 0.58 + 7 * u + 47 * k + 8 * u * sin(phase * 1.83)) * min(1, (1 - u) * 7);
        g.globalAlpha = min(1, (1 - u) * 1.9) * (0.77 + 0.18 * sin(phase * 1.56));
      }
      const l = round(center - w * (1 + 0.24 * sin(phase)));
      const r = round(center + w * (1 + 0.32 * sin(phase + 2)));
      const v = y - j - 2, fold = sin(phase * 1.4);
      box(l, v, r - l, 2, '#91b7c5');
      box(l, v, (r - l) * (0.77 + 0.17 * fold), 2, '#d5e9e4');
      if (u < 0.79 && fold > -0.76) box(l, v, (r - l) * (0.32 + 0.16 * fold), 2, '#fffbe8');
      if (main && u < 0.51) box(x - 2 + u * 5, v, (4 + u * 10) * min(1, (0.51 - u) * 8), 2, '#fffdf0');
    }
    if (main) g.globalAlpha = 1;
    // 脱离汽柱的零星白絮随风上浮，越接近顶端越短，始终留在真实喷高以内。
    for (let i = 0; i < 5; i++) {
      const u = (t * 1.35 + i * 0.39) % 1, k = 0.47 + 0.5 * u;
      const dx = (main ? 46 : 22) * k * k + (i % 2 ? 1 : -1) * (radius - 2 + k * (18 + 10 * u + 5 * sin(i)));
      const w = round(4 * sin(u * Math.PI));
      if (w) box(x + dx, y - k * h, w, w + 2, '#d5e9e4');
    }
  }

  // 以两像素高的扫描行描火舌。横向的弯曲从火根向上输送，火头卷走时下方已经长出下一瓣。
  // 各层共用一条中线，灼白芯、金焰和红边不会像独立粒子那样彼此跳动。
  function gasFire(a, x, y, h, t) {
    const { box } = a;
    const sway = 10 * t;
    for (const side of [-1, 1, 0]) {
      const height = round(h * (side ? 0.51 + 0.13 * sin(sway * 1.3 + side * 1.8) : 0.93 + 0.07 * sin(sway)));
      for (let j = 0; j < height; j += 2) {
        const u = j / height, wave = sway - u * 7;
        const center = x + side * (3 + 16 * u) + (sin(wave) * 6 + sin(1.65 * wave) * 3) * u;
        const w = (side ? 5 : 10) * (1 - u) ** 0.6 * (0.63 + 0.72 * sin(3.14 * u) + 0.14 * cos(2 * wave));
        const v = y - j - 2;
        box(center - w - 1, v, 2 * w + 2, 2, '#b7381c');
        box(center - w, v, max(1, 2 * w), 2, '#f36a1d');
        if (u < 0.8) box(center - 0.72 * w, v, w * (1.36 - u), 2, '#ffb72e');
        if (!side && u < 0.53) box(center - w * 0.44, v, w * (0.95 - 1.7 * u), 2, '#fff2a0');
      }
    }
    // 蓝焰只占裂口处的火根，暖色外焰和亮芯在不同背景上仍能看清。
    for (let i = 0; i < 6; i++) box(x - 5 + i, y - 2 * i, 11 - 2 * i, 2, i < 2 ? '#69c6e5' : '#e2f8e8');
    for (let i = 0; i < 7; i++) {
      const u = (i * 0.38 + t * 1.63) % 1;
      box(x + (i % 2 ? 1 : -1) * (7 + u * (12 + 7 * sin(i * 4))), y - h * u, 2, 5 - 4 * u, u < 0.6 ? '#ffd46a' : '#ef8234');
    }
  }

  // 满压时两类普通喷柱各保留当前一帧。汽絮与侧焰横向不超过 64 像素，火星最下沿留 6 像素。
  // 只复用不透明的柱身，坑底、遮挡和压力仍逐口读取。高压主管的半透明画笔不经过这里。
  const jetFrames = { steam: {}, gas: {} };
  function jetFrame(v, tick, draw) {
    const frame = jetFrames[v.kind], h = v.height;
    if (frame.height !== h) {
      const canvas = document.createElement('canvas');
      canvas.width = 128; canvas.height = h + 6;
      frame.canvas = canvas; frame.brush = pen(canvas.getContext('2d'));
      frame.height = h; frame.tick = null;
    }
    if (frame.tick !== tick) {
      frame.brush.g.clearRect(0, 0, 128, h + 6);
      draw(frame.brush, 64, h, h, tick);
      frame.tick = tick;
    }
    return frame.canvas;
  }

  // 只在尚有压力的破口喷发。两层共用战斗时间，停用动效时保留静帧和有效高度。
  function jets(g, ter, t, front) {
    if (!front) for (const zone of ter.damage.danger) {
      if (zone.kind === 'slag') slag(pen(g), ter, zone, t);
    }
    if (!ter.damage.vents.length || !ter.damage.vents.some(v => v.life > 0)) return;
    const a = pen(g), tick = floor(t * 20) / 20, m = g.getTransform?.();
    // 前后层的变换不同。用各自画布的整宽保守剔除屏外喷口；缩绘或非整数震屏仍逐笔画，避免滤糊边缘。
    const axis = m && !m.b && !m.c && m.a > 0;
    const left = axis ? -m.e / m.a - 64 : -Infinity, right = axis ? (g.canvas.width - m.e) / m.a + 64 : Infinity;
    const aligned = axis && m.a === 1 && m.d === 1 && Number.isInteger(m.e) && Number.isInteger(m.f);
    for (const v of ter.damage.vents) {
      const x = round(v.x);
      if (v.life <= 0 || x < left || x > right) continue;
      const base = ter.at ? ter.at(v.x) : ter.ground[x], y = round(base), fire = v.kind === 'gas';
      const top = SA.TerrainDamage.jetTop(ter, v, base);
      if (top >= base - 1) continue;
      const pressure = min(1, 0.48 + v.life * 2.6);
      g.save();
      // 喷柱主轴先按实际喷高截断。闸板上宽下窄，贴着梁边逸出的汽絮、侧焰和飞沫还须扣掉侧面。
      // 每段用同一对整数端点交接，活动梁和铁帘的裁剪区不重叠，保留闸下仍可伤车的间隙。
      if (top > base - v.height || ter.works?.gates.length) {
        const edge = top > base - v.height ? Math.ceil(top) : y - v.height;
        g.beginPath();
        g.rect(x - v.height, edge, 2 * v.height, y + 6 - edge);
        for (const p of ter.solids || []) {
          if (p.role !== 'gate' && p.role !== 'shutter' || p.x0 > x + v.height || p.x1 < x - v.height) continue;
          const roof = max(edge, round(p.y0)), floor = round(p.y1);
          if (floor > roof) g.rect(round(p.x0), roof, round(p.x1) - round(p.x0), floor - roof);
        }
        g.clip('evenodd');
      }
      if (front) {
        // 车身前只露出一小片反光与两三星飞沫，不再整束重复覆盖履带。
        g.globalAlpha = 0.4 * pressure;
        for (let j = 0; j < 4; j++) {
          const u = (tick * 2 + j * 0.27) % 1;
          a.box(x + sin(7 * u + j) * (4 + u * 9), y - v.height * u * 0.44, 2, 4, fire ? '#ffe483' : '#ebf4ed');
        }
      } else {
        // 危险高度从地面算起。只在实际喷发时点亮裂缝，泄压后仍是原来的地层。
        g.globalAlpha = pressure;
        a.box(x - 5, y - 1, 10, 2, fire ? '#ffb72e' : '#d5e9e4');
        const draw = fire ? gasFire : steam;
        if (aligned && pressure === 1) {
          g.imageSmoothingEnabled = false;
          g.drawImage(jetFrame(v, tick, draw), x - 64, y - v.height);
        } else draw(a, x, y, v.height, tick);
      }
      g.restore();
    }
  }

  // 地表重建会换掉整段危险区。只复用同一区段的上一帧，塌落和扩坑当帧直接改画新轮廓。
  const slagFrames = new WeakMap();
  function slag(a, ter, zone, t) {
    const g = a.g, m = g.getTransform?.(), tick = floor(t * 20) / 20;
    const l = Math.ceil(zone.left), r = Math.ceil(zone.right);
    const edge = x => round(ter.at ? ter.at(x) : ter.ground[x]);
    // 小数震屏和缩绘时逐笔保留原轮廓，半透明叠色也不能用整张贴片代替。
    if (!m || m.b || m.c || m.a !== 1 || m.d !== 1 || g.globalAlpha !== 1 || !Number.isInteger(m.e) || !Number.isInteger(m.f))
      return hotEdge(a, edge, l, r, tick);
    if (r + m.e <= 0 || l + m.e >= g.canvas.width) return;
    let frame = slagFrames.get(zone);
    if (!frame) {
      // 塌落中的每一步只画一次，不为尚在下落的岩层分配画布。
      slagFrames.set(zone, {});
      return hotEdge(a, edge, l, r, tick);
    }
    if (!frame.canvas) {
      let high = Infinity, low = -Infinity;
      for (let x = l; x < r; x++) {
        const y = edge(x);
        high = min(high, y); low = max(low, y);
      }
      const c = frame.canvas = document.createElement('canvas');
      // 炉星最多上浮 36 像素，最厚处的暗红渣壳向下 16 像素。
      c.width = r - l; c.height = low - high + 52;
      frame.y = high - 36;
      frame.brush = pen(c.getContext('2d'));
      frame.brush.g.translate(-l, -frame.y);
    }
    if (frame.tick !== tick) {
      frame.brush.g.clearRect(l, frame.y, r - l, frame.canvas.height);
      hotEdge(frame.brush, edge, l, r, tick);
      frame.tick = tick;
    }
    g.drawImage(frame.canvas, l, frame.y);
  }

  // 炉渣只在实际灼伤的列露出亮边。左闭右开，带小数的断口也要画完末列。
  function hotEdge({ box }, edge, l, r, t) {
    let x = l, y = edge(l);
    while (x < r) {
      // 沿接地线逐列取高，只有同高的一小段才合笔。壳片的位置固定，熔缝随战斗时间明灭。
      const u = x, v = y;
      while (++x < r) {
        y = edge(x);
        if (y !== v || x % 4 === 0) break;
      }
      const w = x - u, d = min(u - l, r - x), n = u >> 2;
      const k = sin(n * 0.78 + sin(n * 1.83)), pulse = sin(t * 4 - n * 0.51);
      const h = min(6 + d, 10 + 3 * k);
      box(u, v, w, h + 3, '#43181f');
      box(u, v, w, h, '#a62b18');
      box(u, v, w, min(h - 1, 6 + 3 * k), pulse > 0.6 ? '#ff8320' : '#f45616');
      box(u, v, w, k > 0.54 ? 4 : 2, pulse + k > 0.5 ? '#fff095' : '#ffb02b');
      if (k < -0.23 && d > 2) box(u, v + 4, w, 3 - 2 * k, '#301b22');
      if (d > 6 && u % 20 === 0) {
        const j = (t * 0.91 + u * 0.21) % 1;
        box(u + 4 * sin(j * 5 + u), v - 36 * j, 2, 3 - 2 * j, j < 0.5 ? '#ffbc46' : '#cf5927');
      }
    }
  }

  // 轻炮凿出的短茬留在尚未贯穿的薄冰里。上沿始终连通，只有受力画笔会把长缝推向两侧。
  function iceEdge({ box }, x, y, old, depth, thin, w = 2) {
    if (!thin || depth < 1) {
      // 厚冰与运河岸脚只补切口上部，留住原来的冰底。
      const h = max(4, 9 - round(depth));
      box(x, y, w, h, '#5799b0');
      box(x, y, w, min(h, 5), '#99d4d9');
      box(x, y, w, 2, '#e9fff7');
      return;
    }
    // 紧邻水洞时，斜面插值会低于原来的冰底。只留一行贴着接地点的白茬，不向水下补冰。
    const h = old + 11 - y;
    box(x, y, w, h > 1 ? 2 : 1, '#e9fff7');
    // 残片的迎光面和背光缝共用同一条斜边，向下收在原冰底以内。
    const block = floor(x / 31), k = sin(block * 11), u = x - block * 31 - round(15 + 6 * k);
    for (let j = 2; j < h; j++) {
      const v = u + round((j - 4) * (k < 0 ? 1.7 : -1.2));
      const tint = v < -3 ? '#428099' : v <= 0 ? '#173b52' : v < 6 ? '#d9f5ea' : '#76bfd1';
      box(x, y + j, w, 1, j < h * 0.77 || abs(v) < 4 ? tint : '#306178');
    }
  }

  // 水上只露出一角碎冰，底部沉在水里。飞溅时也使用这块有缺角的侧影。
  function floe({ box }, x, y, w, h, dir) {
    // 冰片断茬较陡，另一头贴水。宽片留平顶和缺口，细片只露薄薄一层。
    const shoulder = w > 17 ? 0.61 : 0.36;
    for (let j = 0; j < w; j++) {
      const k = j / w, dx = x + j * dir;
      const chip = w > 17 && k > 0.33 && k < 0.47 ? 2 : 0;
      const rise = max(0, round(h * min(0.94 - k * 0.27, 0.3 + k * 3.4, (1 - k) / (1 - shoulder))) - chip);
      box(dx, y - rise, 1, rise + 2, k < 0.21 ? '#407b95' : '#5799b0');
      box(dx, y - rise, 1, min(2, rise + 1), '#dcf5ef');
    }
  }

  // 水线取同片冰层原先的低点，弹着、承重断裂与车身入水共用。
  function iceLevel(damage, pool) {
    let base = -Infinity;
    for (const p of damage.grid) {
      if (p.x >= pool.right) break;
      if (p.x >= pool.left) base = max(base, p.origin);
    }
    return round(base) + 5;
  }

  // 洞口直接透出背景，水线两端贴住真实断裂列。只有未贯穿的冰面具有白色接地线。
  function iceHole(a, row, pools, damage) {
    const l = row[0].x, r = row.at(-1).x + row.at(-1).w;
    const y = iceLevel(damage, damage.danger.find(z => z.kind === 'deep' && l < z.right && r > z.left));
    for (const q of row) {
      const x = q.x, d = min(x - l, r - x - q.w);
      a.box(x, y, q.w, max(36, q.y - y + 3), '#164058');
      // 冰面有整条白边，开水只留深色切口和零星浮光。冰茬向水下折入，两岸长短不同。
      const h = (x < (l + r) / 2 ? 16 : 11) - d;
      if (h > 0) {
        a.box(x, y, q.w, h, '#102a42');
        if (h > 4) a.box(x, y, q.w, h - 3, d < 4 ? '#99d4d9' : '#407b95');
      }
    }
    pools.push({ l, r, y, ice: true });
  }

  // 冰片在同一条水线上起伏，中间留出连续空隙，避免几块碎冰连成看似能走的新桥。
  function driftIce(a, pool, t) {
    const { l, r, y } = pool, w = r - l;
    if (w < 18) return;
    for (let i = 0; i < floor(w / 27); i++) {
      const v = (t * 0.53 + i * 0.31) % 1;
      const x = l + (0.5 + 0.39 * sin(i * 31 + l)) * (w - 11) + 2 * sin(t * 2 + i);
      a.box(x, y + i % 3, 6 + 5 * sin(t * 2 + i * 4), 1, '#68b3c3');
      if (i % 2) a.box(x, y + 27 - 22 * v, 2, 2, v < 0.8 ? '#376782' : '#7cabbc');
    }
    const n = min(3, floor(w / 48));
    for (let i = 0; i < n; i++) {
      const k = sin(l + 4 * i), size = 15 + 7 * k, dir = i % 2 ? -1 : 1;
      const x = l + (i + 0.5 + 0.12 * k) / n * w + 4 * sin(t * 0.84 + 3 * i);
      floe(a, x - dir * size / 2, y + sin(t * 2.8 + i), size, 4 + 2 * cos(i * 8 + l), dir);
    }
  }

  // 按真实冰洞分开剩下的冰面。两组履带分别压着洞沿时，整块冰的合力点可能恰在水里。
  function cracks(g, ter, p, cars) {
    if (!p.strain && !p.cracks) return;
    const a = pen(g);
    let l = p.x0;
    for (const z of ter.damage.danger) {
      if (z.left >= p.x1) break;
      if (z.kind !== 'deep' || z.right <= l) continue;
      if (z.left > l) crackRun(a, ter, p, cars, l, z.left);
      l = z.right;
      if (l >= p.x1) return;
    }
    crackRun(a, ter, p, cars, l, p.x1);
  }

  // 按世界坐标定折点深浅。错开相邻高低点，冰面受压和卸载时仍沿原缝伸缩。
  function crackDepth(k) {
    return 0.5 + 0.48 * sin(2.82 * k + 1.25 * sin(11 * k));
  }

  // 冰层和矿井冷壳共用实际受力点。轮足与撑地刃口各计一次，接缝右端归下一块。
  function loadCenter(ter, cars, l, r) {
    let force = 0, moment = 0;
    for (const s of cars) {
      if (s.dead || s.airDuration || s.tip || s.routeLayer) continue;
      const points = s.support?.points || s.floorContacts || [];
      const contacts = s.support?.brace ? [...points, s.support.brace] : points;
      for (const q of contacts) {
        if (!q.load || q.x < l || q.x >= r) continue;
        // 同一车重压在削薄处会产生更大的应力，沿用结构判定的厚度修正。
        const layer = SA.TerrainDamage.sample(ter.damage, q.x);
        if (layer?.exposed) continue;
        const weight = q.load * s.mass * (1 + (layer ? layer.depth / layer.reveal : 0));
        force += weight;
        moment += q.x * weight;
      }
    }
    return force ? moment / force : null;
  }

  // 完整冰块卸载时让余纹收回。开洞后只在仍有实载的冰沿上画，两侧按实际列界收笔。
  function crackRun({ box }, ter, p, cars, l, r) {
    const center = loadCenter(ter, cars, l, r);
    if (!p.cracks && center === null && (l !== p.x0 || r !== p.x1)) return;
    const lo = Math.ceil(l), hi = Math.ceil(r) - 1;
    if (lo > hi) return;
    // 预裂逐级延伸到板边。只读真实载荷和危机阶段，移车不能抹去已经压白的裂口。
    const length = min(1, max(p.strain / 0.46, (p.cracks || 0) / 3));
    const x = min(hi, max(lo, round(center ?? p.x)));
    // 裂心恰在首列时仍用首列和右邻列插值，右端点不属于本段。
    const grid = ter.damage.grid, mid = grid?.findIndex(q => q.x > x);
    // 折角固定在冰层中。先画裂心，再向两侧扩展，车轮移动时不带着整条裂缝平移。
    for (const dir of [-1, 1]) {
      const end = x + ((dir < 0 ? lo : hi) - x) * length;
      let i = mid, block, v1, v2;
      for (let u = dir < 0 ? x : x + 1; dir < 0 ? u >= end : u <= end; u += dir) {
        const surface = round(ter.at(u)), top = surface + 2;
        let bed = surface + 11;
        if (grid) {
          // 冰底仍在原来的位置。沿破口顺次取两邻列，连运河岸脚的浅坡也与冰茬逐列相接。
          while (grid[i].x < u) i++;
          while (grid[i - 1].x > u) i--;
          const a = grid[i - 1], b = grid[i], f = (u - a.x) / (b.x - a.x);
          const q = u < (a.x + b.x) / 2 ? a : b;
          const old = round(a.origin + (b.origin - a.origin) * f);
          // 末半列可能更靠近岸土。只有破口补片真正重画了这列，才不用图纸原来的冰面。
          if (q.layer !== 'deep' && (q.char || q.rubble || surface !== old || a.depth * (1 - f) + b.depth * f >= 0.3)) continue;
          bed = old + 11;
        }
        const room = bed - top;
        if (room < 1) continue;
        const k = floor(u / 11);
        if (block !== k) {
          block = k;
          v1 = crackDepth(k);
          v2 = crackDepth(k + 1);
        }
        const d = u - block * 11, w = min(room, abs(end - u) < 7 ? 1 : length >= 0.74 ? 3 : 2);
        const y = top + round((room - w) * (v1 + (v2 - v1) * d / 11));
        // 应力先显细纹，随后沿旧纹压白，临断时才张开深缝。三层都夹在当前冰面和原冰底之间，
        // 不改变可行驶面，也不把水洞或薄岸重新画成可承重的白桥。
        if (length >= 0.43) {
          const spread = length >= 0.74 ? 2 : 1;
          const whiteTop = max(top, y - spread), whiteBottom = min(bed, y + w + spread);
          box(u, whiteTop, 1, whiteBottom - whiteTop, length >= 0.74 ? '#c8eee6' : '#82c2ce');
        }
        box(u, y, 1, w, '#102b43');
        if (v2 > v1 && y > top) box(u, y - 1, 1, 1, length >= 0.43 ? '#f2fff0' : '#b5ddd9');
        // 只在迎光面留亮边。支缝反向分叉，冰层太薄时收笔，保留接地白线和冰底。
        if (room > 5 && block % 3 === 0 && d > 0 && d < 9 && length >= 0.2) {
          const tip = top + round((room - 1) * (v1 + ((v2 > v1 ? 0.03 : 0.97) - v1) * d / 9));
          if (tip > y + w || tip < y - 1) {
            if (length >= 0.74 && tip > top) box(u, tip - 1, 1, 1, '#d7f5e9');
            box(u, tip, 1, 1, '#173b52');
          }
        }
      }
    }
  }

  // 只在战斗已经发出相应事件后取一次落点。短命记录留在本局的表现层，和碰撞、承重完全分开。
  function splash(feel, ter, d, t) {
    const sink = d.action === 'sink', quay = d.kind === 'abutment', ice = d.kind === 'ice';
    const dig = d.action === 'dig' && d.skin === 'ice';
    if (!sink && !dig && !(d.action === 'collapse' && (ice || quay))) return false;
    let x = d.x, y, left, right, wake, deep;
    if (quay) {
      y = round(ter.works.water.pools[0].y);
      const [p, q] = ter.damage.posts;
      left = shore(ter, p, y);
      right = shore(ter, q, y);
      // 塌桥两侧是斜岸。落水时一次取齐回波、深泡各自能到的岸脚，留出取整的半列。
      wake = [shore(ter, p, y + 3) + 1, shore(ter, q, y + 3)];
      deep = [shore(ter, p, y + 36) + 1, shore(ter, q, y + 36)];
    } else {
      let pool, gap = Infinity;
      for (const z of ter.damage.danger) if (z.kind === 'deep') {
        const dist = max(0, z.left - x, x - z.right);
        if (dist < gap) { pool = z; gap = dist; }
      }
      // 开挖必须命中真实水列。沉车时车心可能悬在岸上，仍沿用最近一处水面。
      if (!pool || dig && (x < pool.left || x >= pool.right)) return false;
      left = pool.left; right = pool.right;
      x = min(right, max(left, x));
      y = iceLevel(ter.damage, pool);
    }
    const list = feel.ripples ||= [];
    const line = [Math.ceil(left), Math.ceil(right)];
    list.push({ x, y, left, right, at: t, sink, quay, line, wake: wake || line, deep: deep || line });
    if (list.length > 8) list.shift();
    return true;
  }

  // 先抛起大小不同的碎块，再由每块自己的触水时间带出水沫。波峰向两边跑，碰到岸便收住。
  function ripples(g, list, t) {
    const a = pen(g);
    while (list.length && t - list[0].at > 1.4) list.shift();
    for (const { x, y, left, right, at, sink, quay, line, wake, deep } of list) {
      const age = t - at;
      if (age < 0) continue;
      for (let i = 0; i < 13; i++) {
        const dir = i % 2 ? -1 : 1, k = 0.5 + 0.5 * sin(i * 4.8 + x);
        // 把碎片的下缘当成起落点。碎砖翻起一小段就落水，冰片和水珠能飞得更高。
        const drop = i % 3 || sink;
        const flight = quay && !drop ? 0.46 - 0.17 * k : 0.32 + 0.39 * k, u = age / flight;
        const end = min(right - 2, max(left + 2, x + dir * (9 + i * 4.8)));
        if (age < flight + 0.21) {
          // 整块都要能落进水里。最窄的冰洞只露一角，遇岸的水花在岸前收笔。
          const l = Math.ceil(left), r = Math.ceil(right), size = 3 + round(6 * k);
          const w = min(r - l, drop ? 3 : size + (quay ? 4 : 2)), mid = floor(w / 2);
          const start = min(r - w, max(l, round(x) - mid)), land = min(r - w, max(l, round(end) - mid));
          if (u < 1) {
            const cx = round(start + (land - start) * u);
            const cy = y - round((sink ? 340 : 450) * age * (flight - age));
            if (drop) {
              const h = 3 + round(4 * abs(2 * u - 1));
              a.box(cx, cy - h, w, h, '#76afbe');
              a.box(cx, cy - h, min(w, 2), 2, '#e5f9e6');
            } else if (quay) block(a, cx, cy - size - 1, w, size, masonry, i, true);
            else floe(a, dir < 0 ? cx + w - 1 : cx, cy - 2, w, size, dir);
          } else {
            // 溅起两束高低不同的水花，向外散开再落回水线。较大的落料才打出白沫。
            const v = (age - flight) / 0.21;
            for (const side of [-1, 1]) {
              const h = round((drop ? 13 : 29) * v * (1 - v) * (side === dir ? 1 : 0.64));
              for (let j = 0; j < h; j += 2) {
                const p = land + mid + side * round(4 * v + j * 0.68);
                const x0 = max(l, p - 1), x1 = min(r, p + 2);
                if (x1 > x0) a.box(x0, y - j - 2, x1 - x0, 2, !drop && j + 2 >= h ? '#dbf2e9' : '#8ec7ce');
              }
            }
          }
        }
        if ((i % 4 === 1 || i % 4 === 2) && age < 1.16) {
          // 左右各取三处落点。把气泡半径和横摆都留在水色以内，小洞先缩短横摆。
          const d = age * (0.78 + 0.7 * k) - 0.21 * abs(sin(i * 17));
          if (d <= 0 || d >= 1) continue;
          const pad = round(1 + k), lo = deep[0] + pad, hi = deep[1] - 1 - pad;
          if (lo > hi) continue;
          const sway = min(3, (hi - lo) / 2);
          const u = min(hi - sway, max(lo + sway, end)) + sin(i * 7 + age * 4) * sway;
          const v = y + 3 + (21 + 9 * k) * (1 - d);
          a.oval(u, v, 1 + k, 1 + k, '#497e91');
          if (k > 0.42) a.box(u - 1, v - 1, 2, 1, '#a1c6c6');
        }
      }
      // 波峰外侧陡、内侧缓，逐渐摊平。退波只留一条较短的水光，不挡车身。
      for (const dir of [-1, 1]) for (let i = 0; i < 2; i++) {
        const u = (age - i * 0.19) / 1.12;
        if (u < 0 || u >= 1) continue;
        const c = x + dir * (9 + 122 * u / (0.74 + u)), w = 20 - 9 * u;
        const h = (i ? 5 : sink ? 15 : 10) * (1 - u) ** 2;
        const v = y + i * 3, bounds = i ? wake : line;
        for (let j = -round(w); j <= w / 2; j += 2) {
          const p = round(c) + j * dir, start = max(p, bounds[0]), width = min(p + 2, bounds[1]) - start;
          if (width <= 0) continue;
          const lift = round(h * max(0, 1 - abs(j / w) * (j > 0 ? 2 : 1)) ** 1.6);
          if (lift) a.box(start, v - lift, width, lift + 1, quay ? '#497785' : '#508da3');
          if (lift > 1 || abs(j) < (1 - u) * w) a.box(start, v - lift, width, lift > 4 ? 2 : 1, '#c4e9df');
        }
      }
    }
  }

  // 沿岸向河心找当下的水陆交点。桥面下落会把水边推回岸内，左右两边互不影响。
  function shore(ter, p, y) {
    const dir = Math.sign(p.lip - p.anchor);
    const lo = min(p.anchor, p.lip), hi = max(p.anchor, p.lip);
    // 用本帧折线的确切交点。缓坡塌落时不必逐像素试探，也不会每三像素跳一下。
    for (let i = 1; i < ter.points.length; i++) {
      const a = ter.points[i - 1], b = ter.points[i];
      if (a.x >= hi) break;
      if (b.x <= lo || (a.y < y) === (b.y < y) || (b.y - a.y) * dir < 0) continue;
      const x = a.x + (y - a.y) / (b.y - a.y) * (b.x - a.x);
      if (x >= lo && x <= hi) return round(x);
    }
    return round(p.lip);
  }

  // 桥孔、河心与水下桥脚合画在一个断面上。倒影随深度收短，用断续的暗部遮住水下剖面。
  function harbor(a, ter, pool, t, front) {
    const { box, oval, rod } = a, [p, q] = ter.damage.posts;
    const y = round(pool.y), l = round(p.anchor + 54), r = round(q.anchor - 54);
    const left = shore(ter, p, y), right = shore(ter, q, y);
    if (!front) {
      box(l, y, r - l, ter.shotBottom - y + 240, '#131e2b');
      for (let x = l; x < r; x += 6) {
        const w = min(6, r - x), k = 0.4 * sin(x * 0.11) + 0.6 * sin(x * 0.026) + 0.17 * sin(x * 1.7);
        const edge = min(x - left, right - x), open = edge + 9 * k;
        // 桥洞里只反射很窄的天光，河心留一大片干净的深水。相邻色阶在不同位置收口。
        box(x, y, w, 87 + 8 * k + min(30, open * 0.25), '#172b39');
        box(x, y, w, 36 + 5 * k + min(27, open * 0.14), open > 35 ? '#203e4e' : '#1b3340');
        box(x, y, w, 13 + 4 * k + min(19, max(0, open * 0.26)), open > 2 ? '#305564' : '#223e4a');
        box(x, y, w, 6 + k, open > 1 ? '#497680' : '#2e4e5a');
      }
      // 近岸几层倒砖半没在水下，脚座的湿边与倒影不再沿着高差画成一条亮斜线。
      for (const [x, dir, post] of [[left, 1, p], [right, -1, q]]) {
        const base = x - dir * 15;
        // 完好的墩脚向下隐入深水。桥台倒下时由承重面的实际落幅带着砖块散开。
        for (let j = 0; j < 8; j++) {
          const w = 31 + round(6 * sin(j * 4 + post.x) - j * post.fall * 2);
          const u = base + dir * (j + post.fall * (5 * j + 5 * sin(8 * j)));
          const v = y + 3 + j * 8;
          a.g.globalAlpha = max(0, 1 - (j / 8) ** 1.5 - post.fall * 0.06 * j);
          box(u - w / 2, v, w, 8, '#172731');
          box(u - w / 2 + 1, v, w - 2, 7, post.fall ? '#35383e' : '#2c4248');
          box(u - w / 2 + 1, v, w - 3, 1, post.fall ? '#675146' : '#455852');
        }
        a.g.globalAlpha = 1;
      }
      return;
    }
    // 透明水色只遮住水线以下的车。拱下以冷光为主，向河心过渡至暖天光。
    box(l, y, r - l, ter.shotBottom - y + 240, '#14324162');
    box(l, y, r - l, 1, '#5b7777');
    box(left, y, right - left, 2, '#7a9d9a');
    for (let x = l + 7; x < r - 14; x += 17) {
      const k = sin(t * 1.4 + x), light = x > left && x < right;
      const v = 6 + round(5 * sin(0.45 * x + t));
      box(x, y, 7 + 6 * k, 1, light ? '#e8dcae' : '#849690');
      box(x + k * 4, y + v, 8 + 5 * k, 1, light ? '#9da998' : '#4d6970');
      box(x + k * 4, y + 19 + v * 2, 9 - k * 7, 2, '#152b38a0');
    }
    for (const [x, dir] of [[left, 1], [right, -1]]) {
      for (let j = 0; j < 4; j++) {
        const u = (t * 0.59 + j * 0.25) % 1, w = 4 + 18 * u;
        box(x + dir * (3 + 24 * u) - w / 2, y + 1 + j * 3, w, 1, u < 0.44 ? '#b5c4ad' : '#628586');
      }
    }
    // 油膜压暗木料的倒影，木梢随浪头轻轻俯仰。
    for (let i = 0; i < 3; i++) {
      const x = (pool.x0 + pool.x1) / 2 + 68 * sin(i * 4.5 + t * 0.19);
      const v = y + 5 + i * 5;
      oval(x, v, 16 + i * 3, 2, '#1e202c88');
      box(x - 15, v - 1, 22, 1, '#b8905899');
      if (i !== 1) continue;
      const end = y + 2 * sin(2.9 * t);
      rod(x - 16, y + 1, x + 14, end, 5, '#362828');
      rod(x - 16, y, x + 13, end - 1, 3, '#835035');
      rod(x - 17, y - 1, x + 12, end - 2, 1, '#d19d5d');
      box(x + 9, end - 2, 2, 4, steel[1]);
    }
  }

  // 桥墩只在支点仍能承重时出现。帽石、铁靴和收脚分别承接上梁、墩身和地面。
  function pier(a, post, height) {
    const { box, bolt } = a, x = post.x, y = round(post.y), base = round(post.floor);
    if (!post.hp) {
      // 砖身从破口向下解体，余下几段按同一个坠落进度散开，落地后交给静态碎料。
      if (post.fall >= 1) return;
      const k = post.fall;
      for (let i = 0; i < 7; i++) {
        const u = x + k * sin(i * 3.8) * (19 + i * 4);
        const v = post.top + 12 + (base - post.top - 12) * (i / 7 + (1 - i / 7) * k * k);
        if (v < base - 4) block(a, u - 6, v, 12 - i % 4, 6, masonry, i);
      }
      return;
    }
    // 砖行和铁靴锁在架桥时的地坪。土层下降只揭开下方的条石，塌拱堆高则埋住最下面几行砖。
    const seat = round(post.top + height);
    box(x - 8, y + 9, 16, base - y - 7, masonry[0]);
    for (let v = seat - 6, i = 0; v > y + 12; v -= 6, i++) {
      const h = min(5, base + 2 - v);
      if (h <= 0) continue;
      box(x - 7, v, 14, h, i % 3 ? masonry[2] : '#6b3f31');
      box(x - 7, v, 3, h, masonry[3]);
      box(x + 4, v, 3, h, masonry[1]);
      box(x + (i % 2 ? -3 : 2), v, 1, h, masonry[0]);
    }
    for (let v = seat + 2, i = 0; v < base; v += 9, i++) {
      const h = min(8, base - v);
      box(x - 7, v, 14, h, i % 2 ? '#504341' : '#584a46');
      box(x - 7, v, 3, h, '#716159');
      box(x - 7, v, 13, 1, '#91816d');
      box(x + (i % 2 ? -4 : 3), v, 1, h, masonry[0]);
    }
    const shoe = min(7, base - seat + 7);
    if (shoe > 0) box(x - 11, seat - 5, 22, shoe, steel[0]);
    if (shoe > 1) box(x - 10, seat - 4, 20, min(2, shoe - 1), '#907761');
    box(x - 12, y + 12, 24, 7, steel[0]);
    box(x - 11, y + 13, 22, 4, '#7f6650');
    box(x - 11, y + 13, 19, 1, '#c5a578');
    box(x - 8, y + 7, 16, 6, steel[1]);
    bolt(x, y + 10);
  }

  // 取景按当前画布反推。断墩最外块砖的横移不超过 43 像素，另留半砖和取整余量。
  const trussFrames = new WeakMap();
  function truss(g, upper, spans, groundAt) {
    const m = g.getTransform?.(), axis = m && !m.b && !m.c && m.a > 0;
    const l = axis ? -m.e / m.a - 52 : -Infinity, r = axis ? (g.canvas.width - m.e) / m.a + 52 : Infinity;
    if (upper.x1 < l || upper.x0 > r) return;
    // 缩绘、非整数震屏和正在坠落的砖块逐笔绘制，不把抗锯齿或运动中的残影烘进贴片。
    if (!axis || m.a !== 1 || m.d !== 1 || !Number.isInteger(m.e) || !Number.isInteger(m.f) || g.globalAlpha !== 1 ||
        spans.some(s => !s.a.hp && s.a.fall < 1 || !s.b.hp && s.b.fall < 1))
      return drawTruss(g, upper, spans, groundAt, l, r);

    // 桥下土台能单独沉降。除梁端与墩脚外，只复核上次下弦实际取过的地面节点，包括半截斜撑的折点。
    // 固定桥图纸会跨局共用，以本局第一跨为键，退场后不让图纸留住旧桥与画布。
    const first = spans.find(s => s.x0 === upper.x0);
    if (!first) return drawTruss(g, upper, spans, groundAt, l, r);
    const frame = trussFrames.get(first);
    if (frame && frame.posts.every(v => v.p.y === v.y && v.p.floor === v.floor && !!v.p.hp === v.alive) &&
        frame.nodes.every(v => groundAt(v.x) === v.y)) {
      if (!frame.c) {
        // 同一形状连续出现才制图，避免塌坡时每步分配画布。最低的下弦在梁下 31 像素。
        const c = frame.c = document.createElement('canvas');
        c.width = Math.ceil(upper.x1) - frame.x + 16;
        c.height = frame.bottom - frame.y + 36;
        const ctx = c.getContext('2d');
        ctx.translate(-frame.x, -frame.y);
        drawTruss(ctx, upper, spans, groundAt);
      }
      g.drawImage(frame.c, frame.x, frame.y);
      return;
    }
    const posts = [], nodes = [];
    let top = Infinity, bottom = -Infinity;
    for (const { a, b, x0, x1 } of spans) if (x0 >= upper.x0 && x1 <= upper.x1) {
      for (const p of x0 === upper.x0 ? [a, b] : [b]) {
        posts.push({ p, y: p.y, floor: p.floor, alive: !!p.hp });
        top = min(top, p.y); bottom = max(bottom, p.floor, p.y);
      }
    }
    drawTruss(g, upper, spans, x => {
      const y = groundAt(x);
      nodes.push({ x, y }); top = min(top, y);
      return y;
    });
    trussFrames.set(first, { posts, nodes, x: floor(upper.x0) - 16, y: floor(top) - 8, bottom: Math.ceil(bottom) });
  }

  // 斜杆只连相邻节点。下弦接近真实碎料面时折短，碎砖之下不再透出一套完整桁架。
  // 上弦仍然连续，行车线与规则层的两端线性插值完全相同。
  function drawTruss(g, upper, spans, groundAt, l = -Infinity, r = Infinity) {
    const brush = pen(g), { box, beam, bolt } = brush;
    for (const { a, b, x0, x1 } of spans) {
      if (x0 < upper.x0 || x1 > upper.x1 || x1 < l || x0 > r) continue;
      if (x0 === upper.x0) pier(brush, a, upper.h);
      pier(brush, b, upper.h);
      const w = x1 - x0, n = max(2, round(w / 34)), slope = (b.y - a.y) / w;
      const deck = x => round(a.y + slope * (x - x0));
      let left = x0, low = min(deck(left) + 31, groundAt(left) - 5);
      for (let j = 1; j <= n; j++) {
        const right = round(x0 + j * w / n), mid = round((left + right) / 2);
        const tip = min(deck(right) + 31, groundAt(right) - 5);
        const openL = low - deck(left) > 15, openR = tip - deck(right) > 15;
        if (openL && openR) {
          beam(left, low, right, tip, 5);
          beam(left + 1, low - 1, mid, deck(mid) + 7, 5);
          beam(mid, deck(mid) + 7, right - 1, tip - 1, 5);
          box(left - 3, low - 4, 8, 6, steel[1]);
          box(left - 2, low - 3, 5, 1, steel[4]);
          box(left, low, 2, 1, brass[3]);
        } else if (openL || openR) {
          // 最后一节只留下半根下弦和一根向内弯折的斜撑。
          const x = openL ? left : right, y = openL ? low : tip, end = min(groundAt(mid) - 4, deck(mid) + 15);
          beam(x, y, mid, end, 5);
          beam(x, y, mid - (openL ? 6 : -6), deck(mid) + 7, 4);
          bolt(x, y);
          box(mid - 2, end - 2, 4, 2, '#be8c5c');
        }
        left = right; low = tip;
      }
      // 逐段填同一标高的像素，斜梁仍是硬边。枕木和铆接点锁在材料上，不随下落重新排列。
      for (let x = x0; x < x1;) {
        const y = deck(x);
        let r = x + 1;
        while (r < x1 && deck(r) === y) r++;
        box(x, y - 3, r - x, 14, steel[0]);
        box(x, y - 2, r - x, 2, '#c29b60');
        box(x, y, r - x, 2, '#76412b');
        box(x, y + 3, r - x, 5, steel[2]);
        box(x, y + 3, r - x, 1, steel[4]);
        box(x, y + 8, r - x, 1, steel[1]);
        x = r;
      }
      for (let x = x0 + 8; x < x1 - 4; x += 13) {
        box(x, deck(x) - 1, 2, 3, steel[0]);
        box(x, deck(x) + 5, 2, 2, brass[4]);
      }
    }
    // 相邻两跨都铺好后才压接缝板，右半边不会被后画的斜梁盖住。
    for (const { a, b, x0, x1 } of spans) {
      if (x0 < upper.x0 || x1 > upper.x1 || x1 < l || x0 > r) continue;
      for (const p of x0 === upper.x0 ? [a, b] : [b]) {
        const x = p.x, y = round(p.y);
        box(x - 7, y + 1, 14, 9, steel[0]);
        box(x - 6, y + 2, 12, 6, p.hp ? steel[3] : '#6b4734');
        for (const dx of [-4, 3]) box(x + dx, y + 3, 2, 2, brass[4]);
      }
    }
  }

  const masonry = ['#251c21', '#40262a', '#7e4432', '#a8603e', '#d79560'];
  // 倾倒的大砖沿长边受光，一端缺角，暗底压进碎料堆。小块飞屑只保留三个色阶。
  function block(a, x, y, w, h, c, seed, falling = false) {
    const { box } = a;
    if (h < 5) {
      box(x, y + 1, w, h, c[1]);
      box(x + 1, y, w - 2, h - 1, c[2]);
      box(x + 1, y, w - 4, 1, c[4]);
      return;
    }
    const tilt = 0.4 * sin(seed * 3.84), chip = 1 + seed % 4;
    // 水上飞起的砖块以最低的砖角为准，倾斜时不插入岸边。
    if (falling) y -= round((tilt < 0 ? -w / 2 : w / 2 - 1) * tilt);
    for (let i = 0; i < w; i++) {
      const v = y + round((i - w / 2) * tilt);
      const cut = max(0, chip - (seed % 2 ? i : w - 1 - i));
      box(x + i, v + cut, 1, h + 1 - cut, c[0]);
      if (!i || i === w - 1) continue;
      box(x + i, v + cut, 1, h - 1 - cut, c[1]);
      if (i >= w - 3) continue;
      box(x + i, v + cut, 1, h - 2 - cut, i <= 2 ? c[3] : c[2]);
      box(x + i, v + cut, 1, 1, cut || i > w * 0.72 ? c[3] : c[4]);
    }
  }


  // 静态景物只保存表现贴片，不登记碰撞，也不调用规则随机数。
  // 后层压低明暗差，前层永远裁在真实地面以下，弹坑扩大后不会留下悬空的假挡墙。
  const sceneryFrames = new WeakMap();
  const sceneryKinds = new Set(['salient', 'retort', 'spur', 'logging', 'ford', 'karst', 'escarpment']);
  function scenery(g, ter, front = false) {
    if (!sceneryKinds.has(ter.id) || !ter.at) return;
    let state = sceneryFrames.get(ter);
    if (!state) {
      // 留住开场剖面供静态布景取景。后续凿坑仅更新裁剪，不重新生成整幅山壁或废墟。
      const left = floor(ter.x0), right = Math.ceil(ter.x0 + ter.len), ground = [];
      for (let x = left; x <= right; x++) ground.push(round(ter.at(x)));
      const at = x => ground[max(0, min(ground.length - 1, round(x) - left))];
      state = { left, right, at, tiles: [new Map(), new Map()] };
      sceneryFrames.set(ter, state);
    }
    const m = g.getTransform?.(), width = 640;
    // 镜头可能缩到很远，按横轴逆变换挑选缓存。旋转画布时保守保留整场。
    const axis = m && m.a > 0 && !m.b && !m.c;
    const l = axis ? max(state.left, -m.e / m.a) : state.left;
    const r = axis ? min(state.right, (g.canvas.width - m.e) / m.a) : state.right;
    const tiles = state.tiles[front ? 1 : 0];
    for (let x = state.left + max(0, floor((l - state.left) / width)) * width; x < r; x += width) {
      let tile = tiles.get(x);
      if (!tile) {
        const end = min(state.right, x + width), pad = 8;
        let high = Infinity, low = -Infinity;
        for (let u = x - pad; u <= end + pad; u += 4) {
          high = min(high, state.at(u)); low = max(low, state.at(u));
        }
        const canvas = document.createElement('canvas');
        canvas.width = end - x + pad * 2; canvas.height = low - high + 456;
        const y = high - 212, brush = pen(canvas.getContext('2d'));
        brush.g.translate(pad - x, -y);
        drawScenery(brush, ter, state.at, front, x - pad, end + pad);
        tile = { canvas, x: x - pad, y, end: end + pad, bottom: y + canvas.height, revision: null };
        tiles.set(x, tile);
      }
      if (front) {
        const revision = ter.damage?.revision || 0;
        if (tile.revision !== revision) {
          // 每块只在地表变化时重取剖面，裁好的前景继续按整张贴片复用，平时不逐帧扫地面。
          if (!tile.clipped) {
            tile.clipped = document.createElement('canvas');
            tile.clipped.width = tile.canvas.width; tile.clipped.height = tile.canvas.height;
            tile.brush = tile.clipped.getContext('2d'); tile.brush.translate(-tile.x, -tile.y);
          }
          const b = tile.brush;
          b.globalCompositeOperation = 'source-over';
          b.clearRect(tile.x, tile.y, tile.canvas.width, tile.canvas.height);
          b.drawImage(tile.canvas, tile.x, tile.y);
          b.globalCompositeOperation = 'destination-in';
          b.beginPath(); b.moveTo(tile.x, ter.at(tile.x) + 5);
          for (let u = tile.x + 2; u < tile.end; u += 2) b.lineTo(u, ter.at(u) + 5);
          b.lineTo(tile.end, ter.at(tile.end) + 5);
          b.lineTo(tile.end, tile.bottom); b.lineTo(tile.x, tile.bottom); b.closePath(); b.fill();
          tile.revision = revision;
        }
      }
      // 两边的缓冲只用于烘焙斜梁和轮廓，合成时只取本块，避免重画相邻的半透明边。
      const src = front ? tile.clipped : tile.canvas, span = min(state.right - x, width);
      g.drawImage(src, x - tile.x, 0, span, src.height, x, tile.y, span, src.height);
    }
  }

  // 构图使用少数不等距主簇；碎料从主簇向两侧衰减，不铺等距重复的小图案。
  function drawScenery(a, ter, at, front, left, right) {
    const { box, rod, g } = a, unit = 2 * SA.K.CELL;
    const world = n => ter.x0 + n * unit;
    const polygon = (points, color) => {
      g.fillStyle = color; g.beginPath();
      points.forEach(([x, y], i) => i ? g.lineTo(round(x), round(y)) : g.moveTo(round(x), round(y)));
      g.closePath(); g.fill();
    };
    const near = (x, w) => x + w >= left && x - w <= right;
    const timber = (x, y, X, Y, w, wet = false) => {
      rod(x, y, X, Y, w, wet ? '#242c28' : '#302a24');
      rod(x, y - 1, X, Y - 1, max(1, w - 3), wet ? '#434b38' : '#574635');
      rod(x + 2, y - w / 3, X - 3, Y - w / 3, 1, wet ? '#636a4b' : '#79634a');
    };
    // 碎料压进地表，几块较大的断面带出材质，细屑只在簇心附近出现。
    const debris = (center, radius, seed, wood = false) => {
      if (!near(center, radius + 25)) return;
      for (let i = 0; i < 29; i++) {
        const v = sin(i * 13.17 + seed), k = cos(i * 7.31 + seed);
        const x = center + v * radius * (0.38 + 0.62 * abs(k));
        const y = at(x) + (front ? 9 + abs(k) * 35 : 1 - abs(k) * 7);
        const w = 5 + (i % 5) * 3, h = 3 + i % 4;
        if (wood && i % 3 === 0) timber(x, y, x + 19 + k * 26, y + v * 8, 4 + i % 3);
        else {
          polygon([[x, y + 2], [x + w * 0.3, y - h], [x + w, y], [x + w - 3, y + h]],
            wood ? '#494532' : ter.id === 'karst' ? '#60605a' : '#574b3b');
          rod(x + 2, y, x + w * 0.7, y - h + 2, 1, wood ? '#6c6546' : '#81745b');
        }
      }
    };
    // 民房、断炉和扭架分别保留自己的大轮廓。碎砖只聚在墙脚，不把整面残墙铺成透视网格。
    const ruin = (n, w, h, dir, factory = false) => {
      const x = world(n), y = at(x) + 12;
      if (!near(x, w + 50)) return;
      const dark = factory ? '#393632' : '#423b32';
      const wall = factory ? '#725240' : '#79634b';
      const light = factory ? '#9a6d4b' : '#a38b65';
      // 洞口的背墙保持暗色，断窗下沿接一点天光；门框残边各不完整，不画成完好新房。
      const opening = (X, Y, W, H, door = false) => {
        polygon([[X, Y + 7], [X + 7, Y + 7], [X + 7, Y], [X + W - 9, Y],
          [X + W - 9, Y + 4], [X + W, Y + 4], [X + W, Y + H], [X, Y + H]], dark);
        box(X - 4, Y + 6, 4, H - 7, light);
        box(X + 4, Y + H - 5, W - 4, 5, factory ? '#aa8052' : '#b39c72');
        box(X + W - 5, Y + 11, 5, H - 21, '#544639');
        if (!door) {
          timber(X + W * 0.51, Y + 5, X + W * 0.43, Y + H - 9, 4);
          rod(X + 7, Y + H - 10, X + W * 0.35, Y + H - 19, 2, '#8c795a');
        }
      };
      // 只有局部剥落处露出砖层。短横缝和错开的竖断面留出大块有重量的墙皮。
      const brickPatch = (X, Y, rows, cols) => {
        for (let row = 0; row < rows; row++) for (let col = 0; col < cols - row % 2; col++) {
          const u = X + col * 22 + row % 2 * 9, v = Y + row * 11;
          box(u, v, 19, 8, (row + col) % 3 ? wall : light);
          box(u, v + 8, 20, 2, dark);
        }
      };
      if (!front) {
        if (!factory && dir > 0) {
          // 主屋是被炸去右半边的宽山墙，左侧仍留破屋檐，门洞和楼窗形成两级尺度。
          polygon([[x - w * 0.49, at(x - w * 0.49) + 27], [x - w * 0.49, y - h * 0.58],
            [x - w * 0.43, y - h * 0.58], [x - w * 0.43, y - h * 0.91],
            [x - w * 0.30, y - h], [x - w * 0.17, y - h * 0.86],
            [x - w * 0.13, y - h * 0.86], [x - w * 0.13, y - h * 0.74],
            [x + w * 0.08, y - h * 0.74], [x + w * 0.08, y - h * 0.65],
            [x + w * 0.17, y - h * 0.65], [x + w * 0.17, y - h * 0.39],
            [x + w * 0.25, y - h * 0.39], [x + w * 0.25, y - h * 0.22],
            [x + w * 0.42, y - h * 0.18], [x + w * 0.45, at(x + w * 0.45) + 30]], wall);
          polygon([[x - w * 0.49, y - h * 0.58], [x - w * 0.43, y - h * 0.58],
            [x - w * 0.43, y + 29], [x - w * 0.49, y + 29]], '#574939');
          polygon([[x - w * 0.39, y - h * 0.79], [x - w * 0.23, y - h * 0.8],
            [x - w * 0.19, y - h * 0.63], [x - w * 0.35, y - h * 0.58]], '#8a7658');
          opening(x - w * 0.32, y - 109, 43, 108, true);
          opening(x - w * 0.08, y - 127, 49, 64);
          opening(x - w * 0.33, y - 170, 27, 34);
          brickPatch(x - w * 0.43, y - 64, 4, 2);
          brickPatch(x + w * 0.1, y - 57, 3, 2);
          timber(x - w * 0.45, y - h * 0.93, x - w * 0.29, y - h - 1, 9);
          timber(x - w * 0.29, y - h, x - w * 0.16, y - h * 0.86, 8);
          // 断屋檐只有短短一截，斜梁由高处折入门旁砖堆，不再横拉过整条坡面。
          timber(x + w * 0.03, y - h * 0.72, x + w * 0.12, y - 94, 11);
          polygon([[x + w * 0.11, y - 98], [x + w * 0.15, y - 85],
            [x + w * 0.12, y - 89], [x + w * 0.13, y - 80], [x + w * 0.1, y - 93]], '#9c8155');
          // 中梁在半空折断，落下的一段偏向窗下，梁脚用集中的砖堆接住。
          timber(x + w * 0.19, y - 54, x + w * 0.3, at(x + w * 0.3) + 8, 10);
          timber(x + w * 0.22, at(x + w * 0.22) + 2, x + w * 0.36, at(x + w * 0.36) + 12, 6);
          rod(x - w * 0.15, y - h * 0.71, x - w * 0.13, y - 88, 3, dark);
        } else if (!factory) {
          // 副屋只剩横向侧墙和一段短烟囱，右侧门洞被斜落的楼板割开，与主屋轮廓不同。
          polygon([[x - w * 0.48, at(x - w * 0.48) + 25], [x - w * 0.48, y - h * 0.43],
            [x - w * 0.34, y - h * 0.45], [x - w * 0.34, y - h * 0.65],
            [x - w * 0.07, y - h * 0.65], [x - w * 0.07, y - h * 0.82],
            [x + w * 0.03, y - h * 0.82], [x + w * 0.03, y - h],
            [x + w * 0.17, y - h], [x + w * 0.17, y - h * 0.55],
            [x + w * 0.4, y - h * 0.37], [x + w * 0.47, at(x + w * 0.47) + 28]], '#695743');
          opening(x - w * 0.21, y - 68, 42, 65, true);
          opening(x + w * 0.16, y - 45, 29, 39);
          // 侧墙断口露出厚度，窗边砖头错开，不再只有一片单色剪影。
          polygon([[x + w * 0.17, y - h * 0.55], [x + w * 0.23, y - h * 0.5],
            [x + w * 0.23, y - 48], [x + w * 0.17, y - 51]], '#4e4437');
          box(x + w * 0.15, y - 49, 13, 5, '#a28a64');
          box(x + w * 0.26, y - 44, 10, 6, '#8b7452');
          timber(x + w * 0.18, y - 42, x + w * 0.24, y - 16, 3);
          brickPatch(x - w * 0.46, y - 42, 3, 2);
          brickPatch(x + w * 0.06, y - h + 4, 2, 1);
          timber(x - w * 0.33, y - h * 0.65, x - w * 0.54, at(x - w * 0.54) + 5, 9);
          timber(x - w * 0.1, y - 42, x + w * 0.31, at(x + w * 0.31) + 10, 7);
        } else if (dir > 0) {
          // 近处炉房炸掉屋顶，留下半截厚炉墙与黑炉膛。右侧压塌的烟道只露出弯折的一段。
          polygon([[x - w * 0.47, at(x - w * 0.47) + 31], [x - w * 0.47, y - h * 0.68],
            [x - w * 0.4, y - h * 0.68], [x - w * 0.4, y - h * 0.9],
            [x - w * 0.31, y - h * 0.9], [x - w * 0.31, y - h],
            [x - w * 0.19, y - h], [x - w * 0.19, y - h * 0.83],
            [x + w * 0.01, y - h * 0.83], [x + w * 0.01, y - h * 0.7],
            [x + w * 0.12, y - h * 0.7], [x + w * 0.12, y - h * 0.42],
            [x + w * 0.23, y - h * 0.42], [x + w * 0.31, at(x + w * 0.31) + 26]], wall);
          polygon([[x - w * 0.43, y - h * 0.61], [x - w * 0.36, y - h * 0.73],
            [x - w * 0.28, y - h * 0.76], [x - w * 0.16, y - h * 0.62],
            [x - w * 0.16, y + 11], [x - w * 0.43, y + 11]], '#302f2b');
          polygon([[x - w * 0.39, y - 25], [x - w * 0.23, y - 39],
            [x - w * 0.17, y + 5], [x - w * 0.4, y + 9]], '#94744c');
          // 残券逐块转折，右半边已经掉落，没有完整而规则的拱廊。
          for (let i = 0; i < 7; i++) {
            const angle = 3.12 + i * 0.31;
            const X = x - w * 0.29 + cos(angle) * 58, Y = y - 44 + sin(angle) * 77;
            box(X - 6, Y - 5, 16, 10, i % 2 ? '#a27751' : '#895c42');
            box(X - 5, Y - 5, 14, 2, '#b18b5b');
          }
          brickPatch(x - w * 0.45, y - h * 0.86, 3, 2);
          brickPatch(x - 5, y - 62, 4, 2);
          rod(x + w * 0.03, y - 114, x + w * 0.31, at(x + w * 0.31) - 4, 26, '#373a35');
          rod(x + w * 0.04, y - 117, x + w * 0.31, at(x + w * 0.31) - 8, 17, '#66675a');
          rod(x + w * 0.07, y - 112, x + w * 0.3, at(x + w * 0.3) - 8, 3, '#97917a');
          for (let i = 0; i < 3; i++) {
            const u = i / 3, X = x + w * (0.08 + u * 0.22), Y = y - 99 + u * 88;
            rod(X - 8, Y + 6, X + 12, Y - 7, 4, '#41433b');
          }
        } else {
          // 东端炉房只剩矮砖脚与扭断钢桁架，空三角和短立柱打破另一侧厚墙的重复感。
          polygon([[x - w * 0.49, at(x - w * 0.49) + 27], [x - w * 0.49, y - 31],
            [x - w * 0.33, y - 31], [x - w * 0.33, y - 52], [x - w * 0.12, y - 52],
            [x - w * 0.12, y - 28], [x + w * 0.31, y - 21],
            [x + w * 0.48, at(x + w * 0.48) + 25]], wall);
          brickPatch(x - w * 0.46, y - 28, 3, 3);
          rod(x - w * 0.34, y - 28, x - w * 0.19, y - h, 10, '#373d37');
          rod(x - w * 0.19, y - h, x + w * 0.39, at(x + w * 0.39) + 7, 10, '#4e5449');
          rod(x - w * 0.25, y - h + 18, x + w * 0.42, at(x + w * 0.42) + 20, 7, '#3b4039');
          rod(x - w * 0.18, y - h + 2, x + w * 0.38, at(x + w * 0.38) + 5, 2, '#8c8b70');
          for (const [u, v] of [[0.08, 0.3], [0.34, 0.56], [0.6, 0.81]]) {
            rod(x - w * 0.22 + w * u * 0.64, y - h + 18 + u * h,
              x - w * 0.19 + w * v * 0.61, y - h + v * h, 3, '#74725c');
          }
          rod(x + w * 0.22, y - 24, x + w * 0.23, y - 73, 8, '#4a4b40');
        }
      }
      // 墙脚大块优先于细屑，随实际坡面沉到土里；前层只留短断梁，避免贯穿山体的长横条。
      const foot = x + (factory ? 0.08 : 0.17) * w;
      if (factory) debris(foot, w * 0.49, n);
      else {
        debris(x + w * 0.28, w * 0.19, n);
        debris(x - w * 0.14, w * 0.13, n + 3);
      }
      for (let i = 0; i < 8; i++) {
        const X = factory ? foot + sin(i * 7.8 + n) * w * 0.4 :
          x + (i < 5 ? 0.28 + sin(i * 7.8 + n) * 0.14 : -0.14 + sin(i * 7.8 + n) * 0.09) * w;
        const Y = at(X) + (front ? 13 : 2);
        const W = 12 + i % 3 * 6, H = 7 + i % 4 * 3;
        polygon([[X - W / 2, Y + H], [X - W / 2, Y - 2], [X + 2, Y - H],
          [X + W / 2, Y - H + 3], [X + W / 2, Y + H]], factory ? '#654b3a' : '#68563f');
        rod(X - W / 2 + 2, Y - 2, X + 2, Y - H + 1, 2, light);
      }
      if (front) {
        timber(x + w * 0.13, at(x + w * 0.13) + 12,
          x + w * 0.36, at(x + w * 0.36) + 26, 9);
        timber(x - w * 0.18, at(x - w * 0.18) + 19,
          x - w * 0.06, at(x - w * 0.06) + 34, 6);
      }
    };

    if (ter.id === 'salient') {
      ruin(19.3, 440, 204, 1); ruin(39.4, 264, 121, -1);
      // 半埋的屋梁从坑沿倒向土脊，只露出上半截，地下暗面接回同一处断层。
      const x = world(22.95), X = world(24.7);
      if (near((x + X) / 2, 67)) {
        timber(x, at(x) + (front ? 14 : 2), X, at(X) + (front ? 28 : -6), front ? 12 : 10);
        if (!front) timber(x + 28, at(x + 28) + 1, x + 42, at(x + 42) - 11, 4);
      }
    } else if (ter.id === 'retort') {
      // 两个主簇分别靠西槽前缘与东端炉房，中央闸门、双喷口和风箱留空。
      ruin(14.2, 394, 192, 1, true); ruin(46.7, 286, 124, -1, true);
    } else if (ter.id === 'spur' || ter.id === 'karst' || ter.id === 'escarpment') {
      const spur = ter.id === 'spur', cave = ter.id === 'karst';
      // 取图纸上的落石源，清障后坡脚的崩落带与剖面仍留在原地。
      const rocks = ter.id === 'escarpment' && ter.def.solids.filter(p => p.strikeOnly);
      // 风蚀岩塔立在远处的坡肩，塔顶和台地断口相接。前方的实车、碎石与炮口仍有自己的明暗轮廓。
      if (spur && !front) {
        for (const [n, r, h, tilt] of [[12.7, 91, 70, 0.24], [14.05, 66, 147, -0.16], [17.05, 74, 38, 0.23]]) {
          const x = world(n), y = at(x);
          if (!near(x, r + 44)) continue;
          for (let j = 0; j < h + r * 0.6; j++) {
            const t = j / h, u = x + j * tilt, seam = 3 * sin(j * 0.13 + n) + 2 * sin(j * 0.04);
            const w = r * (0.29 + 0.19 * t + max(0, t - 0.54) * 0.81 + (j < h * 0.14 ? 0.07 : 0));
            // 主柱一边削肩、一边留突出的岩檐，顶部和腰部不再左右镜像。
            const main = n === 14.05, shoulder = main && t > 0.26 && t < 0.47 ? 8 : 0;
            const l = round(u - w * (main && t < 0.58 ? 0.7 : 1) + seam + max(0, 11 - j) + shoulder);
            const end = round(u + w * (main && t < 0.23 ? 1.2 : main && t < 0.65 ? 0.7 : 1) + sin(j * 0.23) * 2 - max(0, 6 - j));
            const v = y - h + j, lit = j < 3 || abs(j - h * (0.26 + 0.14 * sin(n))) < 1;
            box(l, v, end - l, 1, lit ? '#c39972' : '#745952');
            box(l, v, round(w * 0.7 + seam), 1, lit ? '#e4b77e' : j < h * 0.12 ? '#ae8563' : '#a47b5a');
            if (w > 12) box(u - w * 0.21, v, w * 0.57 + 2 * cos(j * 0.32), 1, sin(j * 0.09 + n) + sin(j * 0.23) > 1.62 ? '#75534a' : '#8c6855');
          }
        }
        // 东侧沿用风蚀柱的厚岩块画法：顶面平钝崩缺，腰部偏蚀，两侧厚度不同，不用大三角纸片。
        for (const [n, radius, h, lean] of [[27.62, 91, 51, -0.12], [29.45, 69, 98, 0.16],
          [31.15, 93, 62, -0.08], [33.6, 61, 28, 0.21]]) {
          const x = world(n), y = at(x) + 12;
          if (!near(x, radius + 36)) continue;
          for (let j = 0; j < h + 34; j++) {
            const t = j / h, center = x + j * lean;
            const foot = max(0, t - 0.64) * radius * 0.63;
            const base = radius * (0.37 + t * 0.13);
            const erode = 3 * sin(j * 0.18 + n) + 2 * sin(j * 0.53 + n * 2);
            const notch = t > 0.23 && t < 0.43 ? 9 : 0;
            const l = round(center - base * 0.71 - foot + erode + notch + max(0, 6 - j));
            const r = round(center + base + foot * 0.6 + 2 * sin(j * 0.11) - max(0, 4 - j));
            const Y = y - h + j, light = round(center - base * 0.08 + erode * 0.5);
            box(l, Y, r - l, 1, '#72584b');
            box(l, Y, max(1, light - l), 1, j < 4 ? '#b08d65' : '#997451');
            box(light, Y, max(1, r - light - 4), 1, '#82624f');
            if (j > h * 0.13 && j < h * 0.75) box(light + 2 + round(sin(j * 0.07) * 3), Y, 3, 1, '#57453c');
            // 裂缝只横断局部暗面，各块错开标高，不能连成连续的亮色梯级。
            if (abs(j - h * (0.33 + 0.12 * sin(n))) < 1 || abs(j - h * 0.79) < 1)
              box(light + 4, Y, max(1, (r - light) * 0.72), 1, '#5f493e');
          }
        }

      }
      if (!front && !spur && !cave) {
        // 右硬岩前后只叠低矮断石，露出的高度远低于硬核，不能把真实靶面藏进假掩体。
        for (const [n, w, h] of [[54.1, 39, 23], [55.98, 27, 13]]) {
          const x = world(n), y = at(x) + 4;
          if (!near(x, w + 10)) continue;
          polygon([[x - w, at(x - w) + 8], [x - w * 0.52, y - h * 0.7],
            [x + w * 0.13, y - h], [x + w * 0.6, y - h * 0.56], [x + w, at(x + w) + 11]], '#665348');
          rod(x - w * 0.49, y - h * 0.7, x + w * 0.13, y - h, 2, '#ad8a63');
          rod(x + w * 0.1, y - h + 3, x + w * 0.3, y + 3, 2, '#433832');
        }
      }
      if (!front && cave) {
        // 西侧石喉外只有这一处坍塌坡，粗块挤在暗石帘脚下，向坑底变细；东侧高厅继续留空。
        const x = world(16.1), y = at(x) + 10;
        if (near(x, 184)) {
          polygon([[x - 164, at(x - 164) + 18], [x - 121, y - 28], [x - 98, y - 71],
            [x - 73, y - 91], [x - 48, y - 84], [x - 29, y - 50],
            [x + 47, y - 17], [x + 173, at(x + 173) + 16]], '#2d4650');
          polygon([[x - 121, y - 28], [x - 98, y - 71], [x - 73, y - 91],
            [x - 69, y - 38], [x - 14, y + 8]], '#47636a');
          rod(x - 72, y - 84, x - 59, y - 21, 3, '#213842');
          rod(x - 100, y - 58, x - 94, y - 5, 2, '#617d7c');
          for (let i = 0; i < 20; i++) {
            const u = i / 19, X = x - 116 + u * 273 + 9 * sin(i * 4.2);
            const W = (1 - u) * 20 + 4, Y = at(X) + 4, H = W * (0.45 + 0.2 * sin(i));
            polygon([[X - W, Y + 5], [X - W * 0.6, Y - H * 0.72],
              [X + W * 0.1, Y - H], [X + W, Y - H * 0.12], [X + W * 0.83, Y + 6]],
              i % 3 ? '#39515a' : '#2b434e');
            if (i < 13) rod(X - W * 0.58, Y - H * 0.7, X + W * 0.1, Y - H, 1, '#718682');
          }
        }
      }
      if (!front && !spur && !cave) {
        // 两道硬核的碎落路径顺长坡向右延伸，近源大而密，远端只余小片，轮廓始终低于硬核。
        for (const [n, length, width] of [[rocks[0].x, 443, 29], [rocks[1].x, 319, 23]]) {
          const start = world(n) + 27;
          if (!near(start + length / 2, length / 2 + 31)) continue;
          for (let i = 0; i < 24; i++) {
            const u = i / 23, X = start + length * u + sin(i * 5.6 + n) * 12;
            if (i % 5 === 3 || u > 0.65 && i % 2) continue;
            const W = width * (1 - u) ** 1.3 + 3, H = W * (0.35 + 0.3 * abs(sin(i * 2.1)));
            const Y = at(X) + 5;
            polygon([[X - W, Y + 7], [X - W * 0.71, Y - H * 0.62],
              [X - W * 0.08, Y - H], [X + W * 0.61, Y - H * 0.57], [X + W, Y + 6]], '#625246');
            rod(X - W * 0.69, Y - H * 0.6, X - W * 0.07, Y - H, 1, '#a08362');
            if (i < 9) rod(X + W * 0.1, Y - H * 0.65, X + W * 0.25, Y + 3, 2, '#443b34');
          }
        }
      }
      if (!front) return;
      // 以真实坡面逐列压入断续的岩脉。厚度向两端收敛，错台下层保留原有岩色与裂隙。
      const colors = spur ? ['#402b2c', '#5d3b32', '#7d4934', '#a86843', '#cc9157']
        : cave ? ['#1c2735', '#263a49', '#334c5b', '#436371', '#648886']
        : ['#271e25', '#402a2e', '#593934', '#81503d', '#ab7756'];
      const veins = spur ? [[16.2, 366, 81], [22.58, 202, 67], [29.2, 275, 108], [35.8, 124, 43]]
        : cave ? [[14.9, 120, 34], [21.55, 82, 51], [32.4, 61, 19]]
        : [[20.5, 224, 76], [38.6, 126, 91], [55.1, 193, 63], [63.7, 99, 36]];
      for (const [n, r, depth] of veins) {
        const x = world(n);
        if (!near(x, r + 15)) continue;
        for (let j = -r; j <= r; j++) {
          const u = round(x + j), k = 1 - (j / r) ** 2, grain = sin(u * 0.24) + sin(u * 0.741);
          const y = at(u) + 9 + round(4 * sin(u * 0.041) + grain + 8 * (1 - k));
          const d = round(k * (depth * (0.64 + 0.2 * cos(u * 0.037) + 0.12 * sin(u * 0.067 + n)) + 2 * grain));
          if (d < 3) continue;
          box(u, y, 1, d, colors[1]);
          box(u, y, 1, d * 0.58, colors[2]);
          box(u, y + d * 0.68, 1, max(1, d * 0.08), colors[0]);
          if (cos(u * 0.063 + n) + sin(u * 0.11) > -0.57) box(u, y, 1, d * 0.13, colors[3]);
          if (k > 0.65 && grain > 0.43) box(u, y, 1, 2, colors[4]);
        }
        // 节理在层内折返，大小不一的崩片只沉在断层附近，不横穿整张剖面。
        for (let j = 0; j < r / (cave ? 10 : 7); j++) {
          if (j % 4 === 2) continue;
          const u = x + r * 0.87 * sin(j * 7.51 + n), k = 1 - ((u - x) / r) ** 2;
          const y = at(u) + 11 + k * depth * abs(cos(j * 6.7 + n)) * 0.45, w = min(r / 5, 4 + j % 7 * 3);
          const h = 2 + k * w * 0.45, slope = sin(j + n) * 0.29;
          if (cave || j % 3) {
            // 断边有平段和缺角，大片暗底在簇间连通。洞底只留稀疏的扁崩片。
            polygon([[u - w, y + 2], [u - w * 0.63, y - h * 0.49],
              [u + w * 0.12, y - h * 0.58], [u + w * 0.29, y - h * 0.19],
              [u + w, y + w * slope * 0.4], [u + w * 0.54, y + h * 0.39]], colors[j % 3]);
            rod(u - w * 0.61, y - h * 0.48, u + w * 0.11, y - h * 0.57, 1, colors[j % 3 + 1]);
          } else {
            polygon([[u - w, y], [u, y - h], [u + w, y + w * slope], [u + w * 0.17, y + h]], colors[j % 3]);
            rod(u - w + 1, y, u, y - h, 1, colors[j % 3 + 1]);
          }
        }
      }
      if (spur) {
        // 斜沟切入山体剖面，开口宽窄和走向不一。沟底仍在真实地表下，不向天空画假裂口。
        for (const [n, run, depth, width] of [[21.1, -71, 96, 14], [26.2, 47, 122, 20],
          [30.25, 104, 108, 24], [33.35, 78, 69, 12]]) {
          const x = world(n), y = at(x) + 13;
          if (!near(x + run / 2, abs(run) + 35)) continue;
          polygon([[x - width, y], [x + width * 0.25, y + 5], [x + run * 0.51, y + depth * 0.47],
            [x + run + width * 0.39, y + depth], [x + run - width * 0.34, y + depth - 9],
            [x + run * 0.31 - width, y + depth * 0.42]], '#3e3030');
          rod(x - width + 3, y + 4, x + run * 0.31 - width + 3, y + depth * 0.42, 3, '#95603e');
          // 沟内不再等步摆亮石，只在末端留一片半埋暗石，斜岩脉仍由周围连续地层承担。
          const X = x + run + width * 0.42, Y = y + depth - 2;
          polygon([[X - 17, Y + 4], [X - 11, Y - 5], [X + 2, Y - 7],
            [X + 14, Y + 3], [X + 5, Y + 8]], '#513b32');
        }
      }
      if (!spur && !cave) {
        // 斜向崩落带在地表下接成断续的嵌岩，而非沿长坡等距摆一排石头。
        for (const [n, length, depth] of [[22.15, 386, 59], [55.75, 287, 47]]) {
          const start = world(n);
          if (!near(start + length / 2, length / 2 + 25)) continue;
          for (let i = 0; i < 16; i++) {
            if (i % 5 === 2) continue;
            const u = i / 15, X = start + length * u + 13 * sin(i * 5.7), Y = at(X) + 12 + depth * (0.23 + 0.5 * abs(sin(i * 2.8)));
            const W = 27 * (1 - u) + 5;
            polygon([[X - W, Y], [X - W * 0.63, Y - W * 0.42], [X + W * 0.09, Y - W * 0.49],
              [X + W, Y + 3], [X + W * 0.27, Y + W * 0.53]], '#695044');
            rod(X - W * 0.6, Y - W * 0.4, X + W * 0.08, Y - W * 0.47, 2, '#8a6750');
          }
        }
      }
      if (!spur && !cave) {
        // 主断面沉在硬核底下，斜面一明一暗，前沿只在地表以下露出，不遮车辆与硬岩截面。
        const x = world(rocks[1].x), y = at(x) + 8;
        if (near(x, 93)) {
          polygon([[x - 91, at(x - 91) + 9], [x - 46, y + 2], [x + 29, y + 11],
            [x + 61, at(x + 61) + 29], [x + 8, y + 53], [x - 67, y + 35]], '#665042');
          polygon([[x - 91, at(x - 91) + 9], [x - 46, y + 2], [x + 29, y + 11],
            [x + 9, y + 20], [x - 57, y + 16]], '#9e7854');
          rod(x - 45, y + 4, x - 27, y + 32, 3, '#44372f');
          rod(x + 5, y + 15, x - 4, y + 42, 2, '#4e3c31');
        }
      }
    } else if (ter.id === 'logging') {
      // 粗根在根颈最厚，转折后逐渐埋进同色的土层，不再用均匀细线画地下根系。
      for (const [n, dir, size] of [[10.94, 1, 1], [16.45, -1, 0.74]]) {
        const x = world(n), y = at(x) + (front ? 9 : 1);
        if (!near(x, 112)) continue;
        if (front) {
          polygon([[x - 15, y - 3], [x + 14, y - 3], [x + 21, y + 16],
            [x + 9, y + 24], [x - 18, y + 17]], '#53452f');
          for (const [side, reach, depth] of [[-1, 49, 21], [1, 42, 28], [dir, 24, 37]]) {
            const X = x + side * reach * size, Y = y + depth * size;
            polygon([[x + side * 4, y + 3], [x + side * 14, y + 7],
              [X, Y], [X - side * 14, Y + 2], [x + side * 5, y + 17]], '#5b4a31');
            polygon([[x + side * 7, y + 5], [x + side * 12, y + 7],
              [X - side * 12, Y - 2], [X - side * 20, Y - 2]], '#786144');
            // 尖端改成埋入土中的短暗面，不留发亮的箭头和长线。
            polygon([[X - side * 17, Y - 3], [X + side * 5, Y + 1],
              [X + side * 2, Y + 8], [X - side * 16, Y + 5]], '#4a3d2e');
          }
          box(x - 16, y + 19, 10, 4, '#4a3d2e');
          box(x + 7, y + 22, 14, 5, '#4a3d2e');
        } else {
          // 根部保留圆钝的老皮瘤；右侧腐桩顶面低矮平钝，不做尖冠状锯齿。
          a.oval(x, y + 2, 21 * size, 7 * size, '#4a422d');
          if (n > 12) {
            polygon([[x - 15, y + 3], [x - 13, y - 9], [x - 7, y - 12],
              [x - 1, y - 10], [x + 8, y - 12], [x + 14, y - 6], [x + 17, y + 5]], '#51472f');
            a.oval(x + 1, y - 8, 11, 4, '#857044');
            a.oval(x + 1, y - 8, 6, 2, '#4c432f');
            box(x - 10, y - 5, 3, 9, '#70603d');
          }
          // 矮蕨与灌草只在两侧根盘附近成簇，叶片从共同叶轴长出，路中不另铺草墙。
          for (const [dx, height, lean] of [[-62, 12, -1], [-39, 17, 1], [47, 10, 1], [66, 14, -1]]) {
            const X = x + dx * size, Y = at(X) + 2, H = height * size;
            rod(X, Y, X + lean * 5, Y - H, 2, '#4b5635');
            for (let j = 1; j < 4; j++) {
              const v = j / 4, u = X + lean * v * 5, V = Y - H * v;
              rod(u, V, u - (8 - j) * size, V - 2, 2, '#667044');
              rod(u + 1, V - 2, u + (7 - j) * size, V - 5, 2, '#59653c');
            }
          }
          timber(x - 26, at(x - 26) + 2, x - 41, at(x - 41) - 3, 3);
          // 锯末只是一小撮色点，混在断枝周围，避免沿车道均匀撒满。
          for (let i = 0; i < 17; i++) {
            const X = x + sin(i * 7.9 + n) * 37, Y = at(X) + (i % 3 ? 1 : -1);
            box(X, Y, i % 4 ? 2 : 4, 1, i % 3 ? '#938152' : '#6f6940');
          }
        }
      }
      if (!front) {
        // 斜断木用深色底腹、粗皮脊和朝向一致的裂缝表现圆木厚度，右端露出椭圆年轮。
        const x = world(11.55), y = at(x) + 4, X = x + 103, Y = at(x + 103) - 33;
        if (near(x + 40, 120)) {
          // 另一根半埋的横木托住翘起的一端。散枝被碾碎后，斜木仍有支点。
          const base = at(X - 16);
          timber(X - 27, base + 2, X + 8, base - 4, 14);
          a.oval(X - 16, base - 7, 14, 13, '#3c3528');
          a.oval(X - 16, base - 7, 10, 10, '#80663f');
          a.oval(X - 16, base - 7, 6, 6, '#5c4930');
          polygon([[x - 6, y - 7], [X - 6, Y - 14], [X + 5, Y + 9],
            [x + 2, y + 12], [x - 6, y + 7]], '#332d24');
          polygon([[x - 3, y - 7], [X - 7, Y - 12], [X + 2, Y + 2],
            [x + 1, y + 6]], '#71543a');
          for (let i = 0; i < 7; i++) {
            const u = i / 7, v = Math.min(0.96, u + 0.17), dy = i % 3 * 4 - 5;
            rod(x + 103 * u, y + (Y - y) * u + dy,
              x + 103 * v, y + (Y - y) * v + dy - (i % 2 ? 1 : -1), 2,
              i % 3 ? '#9b7548' : '#473a2b');
          }
          rod(x + 8, y + 6, X - 5, Y + 6, 3, '#44372a');
          // 枝杈由主干的节疤长出，粗细递减，断头露一点浅木心。
          a.oval(x + 42, y + (Y - y) * 0.4 - 2, 6, 4, '#4a3929');
          timber(x + 42, y - 15, x + 50, y - 43, 8);
          timber(x + 50, y - 42, x + 67, y - 52, 4);
          box(x + 65, y - 54, 4, 3, '#a0804e');
          timber(x + 18, y - 6, x + 12, y - 18, 4);
          // 端面横向收窄、纵向展开，分层实色年轮保留像素轮廓，不用平板形三角断面。
          a.oval(X, Y - 1, 8, 13, '#443524');
          a.oval(X + 1, Y - 2, 6, 10, '#b18d55');
          a.oval(X + 1, Y - 2, 4, 8, '#89643b');
          a.oval(X + 1, Y - 2, 3, 6, '#b79a60');
          a.oval(X + 1, Y - 2, 1, 3, '#785433');
          rod(X - 2, Y + 3, X - 4, Y + 9, 1, '#5f452e');
          polygon([[x + 80, at(x + 80) + 1], [x + 103, at(x + 103) - 5],
            [x + 97, at(x + 97) + 3]], '#8b714a');
        }
      }
      if (!front) {
        // 斜木一侧的锯屑被拖成偏东的扇面，另一侧只有暗压痕，保留大片干净路面。
        const x = world(12.15);
        if (near(x, 131)) {
          for (let i = 0; i < 49; i++) {
            const u = (i % 17) / 16, X = x + u * 112 + 9 * sin(i * 6.3), Y = at(X) + 1 - abs(sin(i * 2.7)) * 3;
            box(X, Y, i % 7 ? 2 : 5, 1, i % 3 ? '#8b7848' : '#ae9055');
          }
          for (const [dx, length] of [[-53, 25], [-30, 19], [79, 31], [109, 17]]) {
            const X = x + dx, Y = at(X) + 1;
            rod(X, Y, X + length, at(X + length) + 2, 2, '#4a5037');
            rod(X + 4, Y - 1, X + 15, Y - 4, 1, '#697044');
          }
        }
      }
    } else if (ter.id === 'ford') {
      // 西岸十二至十七格留一片被水流拉长的厚泥舌，东岸缩为小块，轮廓不作左右对称。
      for (const [n, r, depth, wet] of [[12.24, 91, 33, true], [15.32, 158, 53, true],
        [22.88, 112, 29, true], [36.85, 54, 13, false]]) {
        const x = world(n);
        if (!near(x, r + 30)) continue;
        if (front) {
          for (let j = -r; j <= r; j++) {
            const X = x + j, v = j / r, k = max(0, 1 - v * v), Y = at(X) + 5;
            const d = k * (depth + 9 * sin(X * 0.071 + n) + 5 * sin(X * 0.19)) * (v < 0 ? 0.77 : 1);
            if (d < 2) continue;
            box(X, Y, 1, d, wet ? '#3d3c30' : '#4a4033');
            box(X, Y, 1, d * (0.54 + 0.1 * sin(X * 0.034)), wet ? '#545940' : '#655a44');
            if (wet && sin(X * 0.13) + cos(X * 0.047) > 0.4) box(X, Y + 4, 1, 2, '#7b8460');
            if (wet && sin(X * 0.063) > 0.5) box(X, Y + d * 0.58, 1, 2, '#687453');
          }
          // 短水痕依附泥面自身的起伏，只用微亮灰绿，避开真实水面最亮的水平线。
          if (wet && n < 17) for (let i = 0; i < 7; i++) {
            const X = x + sin(i * 7.3 + n) * r * 0.7, Y = at(X) + 9 + i % 3 * 5;
            rod(X, Y, X + 9 + i % 3 * 7, Y + (i % 2 ? 1 : -1), 1, '#858968');
          }
          continue;
        }
        for (let j = 0; j < (n < 17 ? 3 : 1); j++) {
          const u = x + sin(j * 12.08 + n) * r * 0.78;
          for (let i = 0; i < 7; i++) {
            const X = u + 11 * sin(j + 7.87 * i), Y = at(X) + 2;
            const dx = i * 2 - 6, H = (wet ? 13 : 10) * (0.4 + abs(sin(i + n)));
            rod(X, Y, X + dx, Y - H, 2, i % 2 ? '#4d5c38' : '#737346');
            if (i % 3 === 0) rod(X + dx, Y - H + 1, X + dx + 7, Y - H - 1, 2, '#777447');
          }
        }
      }
      if (!front) {
        // 主簇放在西岸入水前的干湿交界，露出水面的轮廓由短湿岸、根盘和倾倒枝干连成，不向槽心铺满。
        const shore = world(12.45), water = at(world(13.3));
        if (near(shore + 18, 137)) {
          const l = world(11.72), r = world(13.16);
          for (let X = round(l); X <= r; X++) {
            const u = (X - l) / (r - l), height = max(0, sin(u * Math.PI)) * (7 + 3 * sin(X * 0.16));
            const Y = at(X);
            box(X, Y - height, 1, height + 7, '#48543d');
            if (sin(X * 0.23) > 0.25) box(X, Y - height, 1, 2, '#79805a');
          }
          const y = at(shore) + 3;
          // 根盘厚而偏斜，只有少数断根高出泥面；圆钝土团压住底端，避免画成整齐的齿冠。
          polygon([[shore - 37, y + 6], [shore - 29, y - 6], [shore - 17, y - 11],
            [shore - 11, y - 25], [shore - 2, y - 30], [shore + 6, y - 25],
            [shore + 10, y - 15], [shore + 24, y - 6], [shore + 43, y + 7]], '#414b35');
          polygon([[shore - 23, y - 4], [shore - 12, y - 17], [shore - 3, y - 22],
            [shore + 3, y - 16], [shore + 14, y - 2], [shore + 26, y + 5]], '#6b6a48');
          timber(shore - 7, y - 9, shore + 64, water - 7, 11, true);
          timber(shore - 13, y - 6, shore - 25, y - 33, 6, true);
          timber(shore - 24, y - 31, shore - 42, y - 40, 3, true);
          timber(shore + 23, y - 5, shore + 40, y - 25, 4, true);
          rod(shore - 8, y - 10, shore + 54, water - 10, 2, '#88815a');
          a.oval(shore - 7, y - 10, 5, 7, '#958159');
          a.oval(shore - 7, y - 10, 2, 4, '#58523a');
          for (const [dx, h, lean] of [[-61, 14, 7], [-47, 23, 9], [28, 12, 12], [48, 17, 8]]) {
            const X = shore + dx, Y = at(X) + 2;
            for (let i = 0; i < 5; i++) {
              const top = h * (0.55 + 0.39 * sin(i * 2.4 + dx));
              rod(X + i * 2, Y, X + i * 2 + lean, Y - top, 2, i % 2 ? '#727648' : '#4f6040');
            }
          }
          for (const [dx, w, h] of [[-50, 13, 8], [-34, 17, 11], [30, 11, 5]]) {
            const X = shore + dx, Y = at(X) + 3;
            polygon([[X - w, Y + 4], [X - w * 0.6, Y - h], [X + w * 0.2, Y - h - 2],
              [X + w, Y], [X + w * 0.6, Y + 6]], '#5b6149');
          }
        }
        // 西槽冲积砾滩只有一处宽密核心，向水中拖成长而低的尾巴；岛西湿泥与它遥相呼应。
        for (const [n, span, count, wet] of [[14.15, 241, 47, true], [23.58, 127, 21, false]]) {
          const x = world(n);
          if (!near(x + span * 0.29, span * 0.81)) continue;
          for (let i = 0; i < count; i++) {
            const u = i / (count - 1), X = x - span * 0.42 + span * 1.23 * u + 13 * sin(i * 7.2);
            if (u > 0.65 && i % 3) continue;
            const W = (wet ? 16 : 10) * (1 - u * 0.76) + i % 3 * 2;
            const Y = at(X) + 3, H = (wet ? 0.63 : 0.45) * W;
            polygon([[X - W, Y + 4], [X - W * 0.63, Y - H * 0.7], [X + W * 0.1, Y - H],
              [X + W * 0.91, Y - H * 0.21], [X + W, Y + 5]], i % 3 ? '#5b6450' : '#475344');
            if (i % 2) rod(X - W * 0.6, Y - H * 0.68, X + W * 0.09, Y - H, 1, '#939476');
          }
          for (const [dx, length, rise] of [[-46, 103, 8], [14, 77, -6], [61, 66, 4]]) {
            const X = x + dx, Y = at(X) + 3;
            timber(X, Y, X + length, at(X + length) + rise, wet ? 10 : 7, true);
            timber(X + 21, Y - 1, X + 34, Y - 17, 3, true);
          }
          for (let i = 0; i < (wet ? 8 : 4); i++) {
            const X = x - 53 + i * 21 + 11 * sin(i * 4.1), Y = at(X) + 3;
            for (let j = 0; j < 5; j++) {
              const H = 8 + (j + i) % 4 * 4, lean = 5 + j * 2;
              rod(X + j * 2, Y, X + j * 2 + lean, Y - H, 2, j % 2 ? '#657048' : '#4a5a3d');
            }
          }
        }
        // 长横木一端压入西岸，另一端半浸在十三点三格的实际水线，不横跨整段低洼地。
        const x = world(12.65), X = world(16.5), y = at(world(13.3)) - 3;
        if (near((x + X) / 2, (X - x) / 2 + 36)) {
          timber(x, y - 1, X, y + 3, 13, true);
          rod(x + 12, y - 4, X - 8, y, 2, '#7b7752');
          rod(x + 41, y - 1, x + 61, y - 22, 5, '#454b36');
          rod(x + 60, y - 21, x + 79, y - 28, 3, '#636545');
          rod(X - 45, y + 1, X - 24, y - 12, 3, '#4a5039');
          a.oval(X, y + 3, 4, 6, '#8d8156');
          a.oval(X + 1, y + 3, 2, 4, '#575b3d');
        }
        // 两簇低石在泥舌上错开，东岸只留一小簇，所有石块都低于车轮上沿。
        for (const [n, spread, count] of [[12.28, 31, 5], [16.28, 22, 4], [37.16, 19, 3]]) {
          const x = world(n);
          if (!near(x, spread + 19)) continue;
          for (let i = 0; i < count; i++) {
            const u = x + sin(i * 8.2 + n) * spread, v = at(u) + 3;
            const w = 5 + i % 3 * 3, h = 4 + i % 2 * 4;
            polygon([[u - w, v + 3], [u - w * 0.63, v - h * 0.63],
              [u + w * 0.17, v - h], [u + w, v - 2], [u + w * 0.81, v + 4]], '#535a45');
            rod(u - w * 0.6, v - h * 0.62, u + w * 0.16, v - h, 1, '#8a8b65');
          }
        }
      }
    }
    // 不可挖的床岩在软土下露出一条带断面的硬层，表面的实体仍能被炮火打掉。
    if (front) for (const bed of ter.def.beds || []) {
      if (bed.kind !== 'bedrock') continue;
      const l = world(bed.l), r = world(bed.r), blue = ter.id === 'karst';
      for (let u = l; u < r; u++) {
        const y = at(u) + 5, d = 8 + 12 * (1 - abs((u - l) * 2 / (r - l) - 1)) + sin(u * 0.32) * 3;
        box(u, y, 1, d, blue ? '#44616b' : '#695644');
        if (sin(u * 0.17) < 0.79) box(u, y, 1, 4, blue ? '#84a8a4' : '#a28a64');
      }
    }
  }

  return { scenery, jets, steam, iceEdge, iceHole, driftIce, loadCenter, cracks, splash, ripples, harbor, truss, block, masonry };
})();
