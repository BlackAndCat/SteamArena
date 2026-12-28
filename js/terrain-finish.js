// 前景地形的最终像素绘制。只读本局受力、破口和时钟，不向规则层回写，不消耗战斗随机数。
window.SA = window.SA || {};
SA.TerrainFinish = (() => {
  const { round, sin, cos, floor, abs, min, max } = Math;
  const { pen, steel, brass } = SA.TerrainMachinery;

  // 压力刚出裂口时水汽几乎透明。冷凝后团块迎光面变亮，随高度膨胀、失速并飘散。
  // 喷口的丝流与膨胀的雾团相接。风只带动上端，喷口始终指向原来的受击点。
  function steam(a, x, y, h, t, pressure) {
    const { g, box, oval } = a;
    // 同一股汽流越往上速度越慢。迎光轮廓先向左翻卷，背面扩散后才被风带走。
    // 每两行沿横截面画一片，保留连贯的负形，避免一串独立的圆球盖住彼此。
    for (let j = 4; j < h; j += 2) {
      const k = j / h, v = k * k, u = k * 13 + v * 7 - t * 10;
      const eddy = sin(u) + 0.4 * sin(2.3 * u + 0.7);
      const cx = x + v * 23 + k * (4 * sin(0.57 * u) + 2 * cos(u * 1.48));
      const width = 1.8 + k * (13 + 23 * k) * min(1, (1.04 - k) * 4.7);
      const l = round(cx - width * (1 + 0.17 * eddy)), r = round(cx + width * (1 + 0.16 * sin(u + 2)));
      const w = r - l, y0 = y - j;
      g.globalAlpha = pressure * min(0.84, k * 3.8, (1 - k) * 2.4);
      box(l, y0, w, 2, '#72949f');
      box(l, y0, w * (0.74 + 0.13 * sin(u * 0.8)), 2, '#b0cfcd');
      box(l, y0, w * (0.34 + 0.17 * eddy), 2, '#edf3e1');
      if (eddy > 0.38) box(l + w * 0.41, y0, w * 0.2 * eddy, 2, '#e5ebd8');
    }
    // 湍流把汽柱两边带成翻卷的雾瓣，高处的雾片各自分离。明暗随风向和原来的光面延续。
    for (let i = 0; i < 12; i++) {
      const k = (t * 1.17 + i * 0.419) % 1, side = i % 2 ? 1 : -1;
      const cx = x + k * k * 24 + side * (5 + k * (19 + 11 * sin(i * 8)));
      const cy = y - h * (0.25 + 0.75 * k), w = 3 + k * (11 + 5 * sin(i * 2));
      g.globalAlpha = pressure * k * (1 - k) * 2.7;
      oval(cx, cy, w, w * 0.87, side === 1 ? '#84a6b0' : '#cadcd6');
      oval(cx - w * 0.29, cy - w * 0.26, w * 0.78, w * 0.65, side === 1 ? '#b9d3d1' : '#eff4e3');
    }
    g.globalAlpha = pressure;
    for (const side of [-1, 1]) {
      // 收束的喷口留一道暗缝，偶尔甩出的冷凝水滴走抛物线。
      a.rod(x + side * 2, y - 1, x + side * 4, y - 15, 2, '#e0ece3');
      for (let j = 0; j < 4; j++) {
        const u = (t * 2.9 + j * 0.27 + side * 0.12 + 1) % 1;
        box(x + side * (3 + (17 + j * 6) * u), y - 3 - (20 + j * 6) * 4 * u * (1 - u), 2, 3, '#ddedde');
      }
    }
  }

  // 破管截面固定在缓存中。法兰包在管壁外面，裂口的铜皮朝两侧掀起，泄压后仍能看见黑色内孔。
  function pipe({ box }, p, x, y, old, vents) {
    const gas = p.layer === 'gas', c = gas ? ['#2b151a', '#612921', '#a34024', '#ce6932', '#fcae59', '#ffdb89']
      : ['#15222a', '#203c42', '#30605a', '#548e85', '#82b8a5', '#c8e6c6'];
    const v = vents.find(v => v.kind === p.layer && abs(x - v.x) < 14);
    const dx = v ? abs(x - v.x) : Infinity, u = abs((x % 48 + 72) % 48 - 24);
    const band = dx < 14 ? dx >= 9 : u < 5;
    if (dx < 9) {
      const h = 13 + max(0, 7 - abs(dx - 6) * 2);
      box(x, y - h, 2, h + 5, c[0]);
      box(x, y - h + 1, 2, 3, dx < 4 ? c[1] : c[4]);
      if (dx > 4) box(x, y - h + 3, 2, h - 5, c[2]);
      box(x, y + 1, 2, 2, c[2]);
      return;
    }
    // 管线埋在原路面之下。浅坑只露出管顶，打深后才露出管腹，硬管不跟着弹坑弯成漏斗。
    const top = old + p.limit - (band ? 19 : 16), metal = band ? brass : c;
    const h = min(band ? 23 : 18, y + 3 - top);
    if (h < 1) return;
    box(x, top - 1, 2, h + 3, c[0]);
    box(x, top, 2, h, metal[1]);
    box(x, top + 1, 2, min(h - 1, band ? 14 : 12), metal[2]);
    box(x, top + 1, 2, min(h - 1, 5), metal[3]);
    if (h >= 4) box(x, top + 2, 2, 2, metal[5]);
    if (h > 8) box(x, top + 7, 2, 1, metal[3]);
    if (h > 9 && band && (dx < 12 || u < 2)) {
      box(x, top + 6, 2, 4, brass[0]);
      box(x, top + 6, 2, 2, brass[4]);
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
    // 破管旁的蓝焰只占火根，暖色外焰和亮芯在不同背景上仍能看清。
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
      const x = round(v.x), y = round(ter.at ? ter.at(x) : ter.ground[x]) - 9, fire = v.kind === 'gas';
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
        // 反光落在断口，泄压后不再发亮。
        a.oval(x, y, 14, 3, fire ? '#f5802f66' : '#a7cace4d');
        if (fire) {
          g.globalAlpha = pressure;
          gasFire(a, x, y, v.height, tick);
        } else steam(a, x, y, v.height, tick, pressure);
      }
      g.restore();
    }
  }

  // 矿渣只在破壳处发光。暗块压住热芯，各条缝有独立的呼吸节奏，少量火星自缝里上浮。
  function slag(a, ter, zone, t) {
    const l = Math.ceil(zone.left), r = floor(zone.right);
    for (let x = l; x < r; x += 2) {
      const y = ter.ground[x], d = min(x - l, r - x), h = min(1, (d + 3) / 14);
      const k = 0.5 + 0.5 * sin(x * 0.33 + sin(x * 0.81)), hot = sin(t * 4 - x * 0.14);
      const v = round(y - h * (3 + 4 * k));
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

  // 冰层破损但仍能承重时，断面沿受力后的高度延续。保留冰蓝色的断层和亮边，不画土坑。
  function iceEdge(a, x, y, old, depth) {
    const { box } = a, band = floor(x / 37), u = x - 37 * band;
    const facet = round(2 * sin(band * 5.2) + (u < 9 ? 4 - u * 0.46 : sin(u * 0.13)));
    const rim = old - 23, contact = y - 4 - round(2 * sin(x * 0.11));
    // 延续完整冰板远沿的标高和明暗。只有向前折断的一角下沉，不能随每个切面竖起方柱。
    box(x, rim, 2, y - rim, '#608fa2');
    box(x, rim, 2, 4, '#416b80');
    box(x, rim, 2, 1, '#d8eee3');
    const cut = rim + 5 + round(0.3 * depth + (37 - u) * 0.38);
    box(x, cut, 2, contact - cut, '#86b7be');
    box(x, contact, 2, y - contact, '#548496');
    if (depth > 2 && u < 25) {
      const v = contact - round(u * 0.65 + sin(0.4 * u) * 2);
      box(x, v, 2, 2, '#21455f');
      box(x, v - 1, 2, 1, '#d8eee3');
    }
    box(x, y - 1, 2, 13 + facet, '#1a384e');
    box(x, y - 1, 2, 10 + facet, '#37677c');
    box(x, y, 2, 5 + facet, u < 9 ? '#6fabb5' : '#8ebcc6');
    box(x, y - 1, 2, 2, '#cce8de');
  }

  // 裂隙两端的冰唇由折面组成。浮冰和实冰共用同一组顶面、断层和水下暗面。
  function floe(a, x, y, w, h, dir) {
    for (let j = 0; j < w; j++) {
      const k = j / w, dx = x + j * dir;
      const top = round(y - h * (k < 0.22 ? k * 3.9 : 1 - 0.43 * k));
      const bottom = round(y + h * (k < 0.71 ? 0.34 : 1 - k));
      const side = round(y - h * (0.17 + 0.23 * k));
      a.box(dx, top, 1, bottom - top + 2, '#16364d');
      a.box(dx, top, 1, bottom - top, k < 0.73 ? '#477e97' : '#326178');
      a.box(dx, top, 1, max(1, side - top), k < 0.75 ? '#a3cfd1' : '#7babb9');
      a.box(dx, top, 1, 1, '#e3f6e7');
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

  // 近沿负责裁车，后沿露出青色冰壁。开口宽度来自破坏列，不覆盖未破的冰。
  function iceHole(a, row, pools, damage) {
    const l = row[0].x, r = row.at(-1).x + 2;
    const y = iceLevel(damage, damage.danger.find(z => z.kind === 'deep' && l < z.right && r > z.left));
    for (const q of row) {
      const x = q.x, d = min(x - l, r - x), k = floor(x / 13);
      // 断层是斜切的板片。长裂面中间穿插较短的缺角，越靠近两端越低。
      const j = floor(x / 47), u = x - j * 47, bevel = 7 + round(6 * sin(3 * j + 1));
      const slope = (u < bevel ? 5 - 5 * u / bevel : 2 * sin(j) * (u - bevel) / 25);
      const back = y - 30 + round(2 * sin(4.7 * j) + slope);
      const lip = back + 6 + round(2.3 * sin(0.18 * x + j));
      a.box(x, back, 2, y - back + 6, '#123047');
      a.box(x, back, 2, lip - back, '#497d92');
      a.box(x, back, 2, 3, '#8fc0c6');
      a.box(x, back, 2, 1, k % 4 ? '#d8f0e3' : '#a9d5d4');
      a.box(x, lip, 2, 3, '#0b2035');
      a.box(x, lip + 3, 2, y - lip, u < bevel ? '#316478' : '#25566d');
      a.box(x, y - 7, 2, 8, '#38768a');
      a.box(x, y, 2, 1, k % 3 ? '#89c3ce' : '#5998ac');
      a.box(x, y + 2, 2, max(12, q.y - y + 7), '#16364d');
      // 近沿开口仍以真实断裂列为界，远沿向洞内斜切。两岸一长一短，露出明暗相反的侧面。
      const left = x - l < r - x, width = min(left ? 26 : 18, (r - l) * 0.36);
      if (d < width) {
        const k = d / width, v = y - 28, edge = y - 4 - round(k * 22 + (k < 0.45 ? 0 : 3));
        a.box(x, v, 2, edge - v, left ? '#86b7be' : '#709fac');
        a.box(x, v, 2, min(4, edge - v), '#416b80');
        a.box(x, v, 2, 1, '#d8eee3');
        a.box(x, edge, 2, 2, '#c2e4dd');
        a.box(x, edge + 2, 2, 4, left ? '#407588' : '#6498a6');
        a.box(x, edge + 6, 2, 2, '#15354e');
        if (d < 10) a.box(x, y + 1, 2, 9 + d, '#245069');
      }
    }
    const w = min(22, floor((r - l) / 4));
    floe(a, l - 4, y - 3, w, 14, 1);
    floe(a, l + 5, y + 1, round(w * 0.6), 6, 1);
    floe(a, r + 1, y - 2, round(w * 0.82), 9, -1);
    pools.push({ l, r, y, ice: true });
  }

  // 微波、漂冰和上浮气泡只在开水范围内活动。世界坐标定初相，停表后不会继续漂动。
  function driftIce(a, pool, t) {
    const { l, r, y } = pool, w = r - l;
    if (w < 20) return;
    for (let i = 0; i < w / 13; i++) {
      const u = sin(i * 31.7 + l), phase = t * 2 + i * 13;
      const x = l + (0.5 + 0.46 * u) * (w - 12) + 3 * sin(phase);
      a.box(x, y - 8 + sin(i * 4.2) * 6, 6 + 5 * sin(phase), 1, i % 3 ? '#78b1bd' : '#b4dcdc');
      if (i % 3) continue;
      const v = (t * 0.57 + i * 0.19) % 1;
      a.box(x, y + 24 - 22 * v, 2, 2, v < 0.8 ? '#376782' : '#91bcc1');
    }
    const n = min(6, floor(w / 40));
    for (let i = 0; i < n; i++) {
      const k = sin(l + 4 * i), size = 13 + 7 * k;
      const x = l + 15 + (i + 0.5) / n * (w - 30) + 5 * sin(t * 0.76 + 3 * i);
      const v = y - 8 + 4 * sin(9 * i + l) + 1.2 * sin(t * 2.8 + i);
      const dir = i % 2 ? -1 : 1;
      floe(a, x - dir * size / 2, v, size, 5 + 2 * k, dir);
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
    // 车底正好会挡住冰面上的细裂，因此把裂心画到近侧断面，支缝再斜穿到顶面。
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
            const end = ter.at(tip) + (j % 4 ? 11 : -9);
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

  return { jets, pipe, iceEdge, iceHole, driftIce, cracks, splash, ripples, harbor, truss, block, masonry };
})();
