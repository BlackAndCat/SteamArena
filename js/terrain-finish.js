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

  // 只在尚有压力的破口喷发。两层共用战斗时间，停用动效时保留静帧和有效高度。
  function jets(g, ter, t, front) {
    if (!front) for (const zone of ter.damage.danger) {
      if (zone.kind === 'slag') slag(pen(g), ter, zone, t);
    }
    if (!ter.damage.vents.length) return;
    const a = pen(g);
    for (const v of ter.damage.vents) {
      if (v.life <= 0) continue;
      const x = round(v.x), y = round(ter.at ? ter.at(v.x) : ter.ground[x]), fire = v.kind === 'gas';
      const pressure = min(1, 0.48 + v.life * 2.6), tick = floor(t * 20) / 20;
      g.save();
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
        if (fire) gasFire(a, x, y, v.height, tick);
        else steam(a, x, y, v.height, tick);
      }
      g.restore();
    }
  }

  // 矿渣只在破壳处发光。暗块压住热芯，各条缝有独立的呼吸节奏，少量火星自缝里上浮。
  function slag(a, ter, zone, t) {
    const l = Math.ceil(zone.left), r = floor(zone.right);
    for (let x = l; x < r; x += 2) {
      // 旧矿丘保留逐像素地面，竖井渣床随本局轮廓下陷。热边从实际接触面向下铺开。
      const y = ter.at ? round(ter.at(x)) : ter.ground[x], d = min(x - l, r - x), h = min(1, (d + 3) / 14);
      const k = 0.5 + 0.5 * sin(x * 0.33 + sin(x * 0.81)), hot = sin(t * 4 - x * 0.14);
      const v = ter.at ? y : round(y - h * (3 + 4 * k));
      a.box(x, v - 1, 2, 13 * h, '#4a191c');
      a.box(x, v, 2, 10 * h, '#a7341c');
      a.box(x, v + 1, 2, (2 + 4 * k) * h, hot > 0.5 ? '#ff922e' : '#ed581b');
      if (k > 0.55) a.box(x, v + 1, 2, h * (hot > 0 ? 3 : 1), '#ffd365');
      if (k < 0.55) a.box(x, v + 3, 2, 5, k < 0.25 ? '#241c22' : '#502124');
      if (d > 6 && x % 14 < 2) {
        const u = (t * 0.91 + x * 0.21) % 1;
        a.box(x + 4 * sin(u * 5 + x), v - 36 * u, 2, 3 - 2 * u, u < 0.5 ? '#ffbc46' : '#cf5927');
      }
    }
  }

  // 没打穿时仍有一条连续的雪白承重沿。破损深度只削薄下面的蓝冰，不画远侧坑壁。
  function iceEdge({ box }, x, y, old, depth) {
    // 只补切口上部。旧运河的厚冰延伸到岸脚，保留原有冰底可以避免出现横穿实冰的水缝。
    const h = max(4, 9 - round(depth));
    box(x, y, 2, h, '#5799b0');
    box(x, y, 2, min(h, 5), '#99d4d9');
    box(x, y, 2, 2, '#e9fff7');
  }

  // 水上只露出一角碎冰，底部沉在水里。飞溅时也使用这块有缺角的侧影。
  function floe({ box }, x, y, w, h, dir) {
    for (let j = 0; j < w; j++) {
      const k = j / w, dx = x + j * dir;
      const rise = round(h * (k < 0.28 ? k * 3.45 : 1.14 - k));
      box(dx, y - rise, 1, rise + 2, '#5799b0');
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
    const l = row[0].x, r = row.at(-1).x + 2;
    const y = iceLevel(damage, damage.danger.find(z => z.kind === 'deep' && l < z.right && r > z.left));
    for (const q of row) {
      const x = q.x, d = min(x - l, r - x - 2);
      a.box(x, y, 2, max(36, q.y - y + 3), '#164058');
      // 冰面有整条白边，开水只留深色切口和零星浮光。冰茬向水下折入，两岸长短不同。
      const h = (x < (l + r) / 2 ? 16 : 11) - d;
      if (h > 0) {
        a.box(x, y, 2, h, '#102a42');
        if (h > 4) a.box(x, y, 2, h - 3, d < 4 ? '#99d4d9' : '#407b95');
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
      const k = sin(l + 4 * i), size = 16 + 7 * k, dir = i % 2 ? -1 : 1;
      const x = l + (i + 0.5 + 0.18 * k) / n * w + 4 * sin(t * 0.84 + 3 * i);
      floe(a, x - dir * size / 2, y + sin(t * 2.8 + i), size, 6 + 3 * k, dir);
    }
  }

  // 以实际承重点的合力为裂心。主裂缝逐段向两边传开，支缝错开，遇到已打开的水面即停止。
  function cracks(g, ter, p, cars) {
    const a = pen(g);
    let force = 0, moment = 0;
    for (const s of cars) {
      if (s.dead || s.airDuration || s.tip || s.routeLayer) continue;
      for (const q of s.support?.points || s.floorContacts || []) {
        if (!q.load || abs(q.x - p.x) >= p.reach || SA.TerrainDamage.sample(ter.damage, q.x)?.exposed) continue;
        force += q.load * s.mass;
        moment += q.x * q.load * s.mass;
      }
    }
    const x = force ? moment / force : p.x, length = min(1, p.strain / 0.46);
    if (SA.TerrainDamage.sample(ter.damage, x)?.exposed) return;
    // 主缝和支缝都留在冰内，车轮压住表面时仍可从侧面读出受力。
    for (const dir of [-1, 1]) {
      const n = (p.reach + dir * (p.x - x)) * length;
      let u = x, y = ter.at(u) + 4;
      for (let d = 0, j = 0; d < n; j++) {
        d = min(n, d + 11 + 5 * sin(p.x + dir * 7 * j));
        const v = x + dir * d;
        if (SA.TerrainDamage.sample(ter.damage, v)?.exposed) break;
        const h = ter.at(v) + 4 + (j % 2 ? -3 : 3) + 2 * sin(9 * j + dir);
        a.rod(u, y, v, h, d < n * 0.74 ? 3 : 2, '#102b43');
        a.rod(u, y - 2, v, h - 2, 1, '#e3fff3');
        if (j % 2 === 0 && d < n) {
          const tip = v + dir * min(9, n - d);
          if (!SA.TerrainDamage.sample(ter.damage, tip)?.exposed) {
            const end = ter.at(tip) + (j % 4 ? 11 : 1);
            a.rod(v, h, tip, end, 2, '#23465e');
            a.rod(v - 1, h, tip - 1, end, 1, '#bfe5dd');
          }
        }
        u = v; y = h;
      }
    }
  }

  // 只在战斗已经发出相应事件后取一次落点。短命记录留在本局的表现层，和碰撞、承重完全分开。
  function splash(feel, ter, d, t) {
    const sink = d.action === 'sink', quay = d.kind === 'abutment', ice = d.kind === 'ice';
    const dig = d.action === 'dig' && d.skin === 'ice';
    if (!sink && !dig && !(d.action === 'collapse' && (ice || quay))) return false;
    let x = d.x, y, left, right;
    if (quay) {
      y = round(ter.works.water.pools[0].y);
      const [p, q] = ter.damage.posts;
      left = shore(ter, p, y);
      right = shore(ter, q, y);
    } else {
      let pool, gap = Infinity;
      for (const z of ter.damage.danger) if (z.kind === 'deep') {
        const dist = max(0, z.left - x, x - z.right);
        if (dist < gap) { pool = z; gap = dist; }
      }
      if (!pool || dig && gap > 0) return false;
      left = pool.left; right = pool.right;
      x = min(right, max(left, x));
      y = iceLevel(ter.damage, pool);
    }
    const list = feel.ripples ||= [];
    list.push({ x, y, left, right, at: t, sink, quay });
    if (list.length > 8) list.shift();
    return true;
  }

  // 先抛起大小不同的碎块，再由每块自己的触水时间带出水沫。波峰向两边跑，碰到岸便收住。
  function ripples(g, list, t) {
    const a = pen(g);
    while (list.length && t - list[0].at > 1.4) list.shift();
    for (const { x, y, left, right, at, sink, quay } of list) {
      const age = t - at;
      if (age < 0) continue;
      for (let i = 0; i < 13; i++) {
        const dir = i % 2 ? -1 : 1, k = 0.5 + 0.5 * sin(i * 4.8 + x);
        const flight = 0.32 + 0.39 * k, u = age / flight;
        const end = min(right - 2, max(left + 2, x + dir * (9 + i * 4.8)));
        const cx = x + (end - x) * min(1, u), size = 3 + round(6 * k);
        const cy = y - (sink ? 340 : 450) * age * (flight - age);
        if (u < 1) {
          if (i % 3 || sink) {
            a.box(cx, cy, 3, 3 + 4 * abs(2 * u - 1), '#76afbe');
            a.box(cx, cy, 2, 2, '#e5f9e6');
          } else if (quay) block(a, cx - 5, cy - 4, size + 4, size, masonry, i);
          else floe(a, cx, cy, size + 2, size, dir);
        } else if (age < flight + 0.21) {
          const v = (age - flight) / 0.21;
          const h = 20 * v * (1 - v);
          a.box(end - v * 6, y - h, 3, h + 1, '#c9e6df');
          a.box(end + v * 5, y - h * 1.4, 2, h, '#8ec7ce');
        }
        if (i % 2 && age < 1.16) {
          // 大气泡先浮上水面，细泡从不同深度追上来，不让整排气泡同时回卷。
          const d = age * (0.78 + 0.7 * k) - 0.21 * abs(sin(i * 17));
          if (d <= 0 || d >= 1) continue;
          const u = end + sin(i * 7 + age * 4) * 3, v = y + 3 + (21 + 18 * k) * (1 - d);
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
        const v = y + i * 3;
        for (let j = -round(w); j <= w / 2; j += 2) {
          const p = round(c) + j * dir;
          if (p < left || p + 2 > right) continue;
          const lift = round(h * max(0, 1 - abs(j / w) * (j > 0 ? 2 : 1)) ** 1.6);
          if (lift) a.box(p, v - lift, 2, lift + 1, quay ? '#497785' : '#508da3');
          if (lift > 1 || abs(j) < (1 - u) * w) a.box(p, v - lift, 2, lift > 4 ? 2 : 1, '#c4e9df');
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
  function pier(a, post) {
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
    box(x - 8, y + 9, 16, base - y - 7, masonry[0]);
    for (let v = base - 6, i = 0; v > y + 12; v -= 6, i++) {
      box(x - 7, v, 14, 5, i % 3 ? masonry[2] : '#6b3f31');
      box(x - 7, v, 3, 5, masonry[3]);
      box(x + 4, v, 3, 5, masonry[1]);
      box(x + (i % 2 ? -3 : 2), v, 1, 5, masonry[0]);
    }
    box(x - 11, base - 5, 22, 7, steel[0]);
    box(x - 10, base - 4, 20, 2, '#907761');
    box(x - 12, y + 12, 24, 7, steel[0]);
    box(x - 11, y + 13, 22, 4, '#7f6650');
    box(x - 11, y + 13, 19, 1, '#c5a578');
    box(x - 8, y + 7, 16, 6, steel[1]);
    bolt(x, y + 10);
  }

  // 斜杆只连相邻节点。下弦接近真实碎料面时折短，碎砖之下不再透出一套完整桁架。
  // 上弦仍然连续，行车线与规则层的两端线性插值完全相同。
  function truss(g, upper, spans, groundAt) {
    const brush = pen(g), { box, beam, bolt } = brush;
    for (const { a, b, x0, x1 } of spans) {
      if (x0 < upper.x0 || x1 > upper.x1) continue;
      if (x0 === upper.x0) pier(brush, a);
      pier(brush, b);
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
      if (x0 < upper.x0 || x1 > upper.x1) continue;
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
  function block(a, x, y, w, h, c, seed) {
    const { box } = a;
    if (h < 5) {
      box(x, y + 1, w, h, c[1]);
      box(x + 1, y, w - 2, h - 1, c[2]);
      box(x + 1, y, w - 4, 1, c[4]);
      return;
    }
    const tilt = 0.4 * sin(seed * 3.84), chip = 1 + seed % 4;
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

  return { jets, steam, iceEdge, iceHole, driftIce, cracks, splash, ripples, harbor, truss, block, masonry };
})();
