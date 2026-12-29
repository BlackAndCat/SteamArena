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
    if (!p.strain) return;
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
    if (center === null && (l !== p.x0 || r !== p.x1)) return;
    const lo = Math.ceil(l), hi = Math.ceil(r) - 1;
    if (lo > hi) return;
    const x = min(hi, max(lo, round(center ?? p.x))), length = min(1, p.strain / 0.46);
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

  return { jets, steam, iceEdge, iceHole, driftIce, loadCenter, cracks, splash, ripples, harbor, truss, block, masonry };
})();
