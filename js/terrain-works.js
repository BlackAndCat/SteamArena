// 单局战场机关。所有几何都用世界像素；预瞄只查询当下的实体，不推进机构、不消耗战斗随机数。
window.SA = window.SA || {};
SA.TerrainWorks = (() => {
  const G = 2 * SA.K.CELL;
  const limit = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const mid = p => (p.x0 + p.x1) / 2;
  const meets = (a, b, p) => a < p.x1 && b > p.x0;
  const durability = [0, 34, 96, 185];

  // 缺角不挡弹。只在建场时展开一次实体轮廓，整件仍共用一份耐久和一个碰撞键。
  // 横向是世界坐标，纵向取相对顶面的距离，受弹坑影响时整块会随地面下沉。
  function rubbleFaces(p) {
    const seed = Math.round(p.x0), w = Math.round(p.x1) - seed;
    const h = Math.round(p.y1) - Math.round(p.y0), faces = [];
    // 断边按图纸位置固定，不消耗开战、散布和驾驶的随机序列。
    const sample = i => {
      let n = (seed * 374761393 + i * 668265263) | 0;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    const band = (l, top, r, bottom) => faces.push({ x0: l ? seed + l : p.x0, x1: r === w ? p.x1 : seed + r,
      top, bottom: bottom >= h ? p.y1 - p.y0 : bottom });
    if (p.kind === 'log') {
      // 锯口略圆，劈茬每两行改变一次长度。
      p.sawRight = sample(9) < 0.5;
      for (let y = 0; y < h; y++) {
        const t = y / (h - 1), arc = Math.sqrt(4 * t * (1 - t));
        const edge = Math.round(Math.ceil(h * 0.29) * (1 - arc)), bite = Math.floor(sample(y >> 1) * w * 0.14);
        band(p.sawRight ? bite : edge, y, w - (p.sawRight ? edge : bite), y + 1);
      }
    } else if (p.kind === 'brick') {
      const flip = sample(41) > 0.5, step = p.loose ? 5 : 7;
      for (let y = 0; y < h; y += step) {
        const cut = Math.round(w * Math.max(0, 0.44 - y / h * 0.81) * (0.82 + 0.37 * sample(y / step)));
        band(flip ? cut : 0, y, flip ? w : w - cut, y + step);
      }
    } else {
      // 岩顶偏心，两肩斜率不同。等高的相邻列合在一起，射线只复查穿过外框的实体。
      const crown = 0.21 + sample(18) * 0.56, lean = sample(27) > 0.5 ? 1 : -1;
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1), d = Math.abs(u - crown) / (u < crown ? crown : 1 - crown);
        const cut = d * (lean * (u - crown) < 0 ? 0.19 : 0.41) + Math.max(0, d - 0.69) * 0.65;
        const top = Math.max(0, Math.floor((cut + sample(x >> 2) * 0.05 - 0.05) * h));
        const last = faces.at(-1);
        if (last?.top === top) last.x1 = x + 1 === w ? p.x1 : seed + x + 1;
        else band(x, top, x + 1, h);
      }
    }
    return faces;
  }

  // 这里仅建本局的可变状态。此时开战初始化尚未完成，不能读取上局的时间、车辆或镜头。
  function create(ter, api) {
    const { def, solids, at } = ter, { span, modBox, damage, emit } = api;
    const X = u => ter.x0 + u * G;
    const zones = [], falling = [], scars = [], gates = [];
    let now = 0, cars = [], serial = 0, rockReady = 0, gauntlet;
    // 露天炮位固定在远侧城墙和岸防线，按当地地势定炮口。镜头、车辆和绘制开关都不能改变射向。
    const batteries = [];
    if (def.gauntlet && !def.noBatteries && (def.stairs || def.rockfall === 'chalk')) {
      const height = def.stairs ? 184 : 232;
      for (let i = 0; i <= 6; i++) {
        const x = X(i * 10 - 3);
        batteries.push({ x, y: at(x) - height, dir: i % 2 ? -1 : 1 });
      }
    }
    const signal = (action, x, y, kind, force = 1) => emit('terrain', { action, x, y, kind, force });
    const water = SA.TerrainWater.create(ter, api, signal);
    const motion = SA.TerrainMotion.create(ter, signal, api, { hang, remove, exposed, hurt });
    function grade(p, tier) {
      p.tier = tier; p.max = p.hp = durability[tier];
      return p;
    }
    function add(kind, x, bottom, w, h, tier, role) {
      const p = { x0: x - w / 2, x1: x + w / 2, y0: bottom - h, y1: bottom,
        kind, key: 'work-' + serial++, role };
      solids.push(p);
      return tier ? grade(p, tier) : p;
    }
    // 独立吊在屋架上的实体固定在世界高度。地基破口重算净空时，扣掉实时地面到吊点的距离。
    function hang(kind, x, bottom, w, h, tier, role) {
      const p = add(kind, x, bottom, w, h, tier, role);
      Object.defineProperty(p, 'clearance', { get: () => at(mid(p)) - p.y1 });
      return p;
    }
    function remove(p) {
      const i = solids.indexOf(p);
      if (i >= 0) solids.splice(i, 1);
    }
    for (const [i, p] of solids.entries()) {
      const spec = def.solids[i];
      if (spec.tier) grade(p, spec.tier);
      // 松动的砖木只剩一层断面，低位机枪也能很快扫开；整堵墙仍按原有分级承伤。
      if (spec.loose) { p.loose = true; p.max = p.hp = 12; }
      if (spec.strikeOnly) p.strikeOnly = true;
      if (p.loose || p.strikeOnly || p.kind === 'brick' && (ter.id === 'salient' || ter.id === 'retort') ||
          p.kind === 'basalt' && p.tier === 3 && (ter.id === 'karst' || ter.id === 'escarpment')) p.faces = rubbleFaces(p);
    }
    // 只保留图纸里的散件引用，发射物和落石不会往这里追加。炮击和轮压共用同一份耐久。
    const loose = solids.filter(p => p.loose), rocks = solids.filter(p => p.strikeOnly), remnants = [];
    const climate = SA.TerrainClimate.create(ter, api, { add, remove, exposed, hurt, blast, signal });
    const rigging = def.rigging && SA.TerrainRigging.create(ter, api, { hang, remove, exposed, hurt, climate, signal });
    // 拱顶以窗框为一跨，斜面拆成首尾相接的窄截面，共用同一扇窗的耐久与破口。
    // 只把薄窗放进挡弹列表。窗口上方没有无限延伸的岩顶，穿出的炮弹仍可能击中另一扇窗。
    const panes = [];
    if (def.canopy) {
      const base = at(ter.x0) + def.profile[0][1] * G;
      for (let i = 1; i < def.canopy.length; i++) {
        const [u, h] = def.canopy[i - 1], [v, k] = def.canopy[i];
        const x = X(u), y = base - h * G, dx = X(v) - x, dy = (h - k) * G;
        const pane = { x, y, dx, dy, hp: 26, pieces: [] };
        const n = Math.max(1, Math.ceil(Math.abs(dy) / 10));
        for (let j = 0; j < n; j++) {
          const end = y + (dy * j + Math.max(0, dy)) / n;
          const p = hang('glass', x + dx * (j + 0.5) / n, end, dx / n, 9 + Math.abs(dy) / n, 1, 'pane');
          p.key = 'pane-' + i; p.pane = i - 1; p.max = p.hp = pane.hp;
          pane.pieces.push(p);
        }
        panes.push(pane);
      }
    }
    // 丝网是可点射的低矮截面。坡面上的桩按当地标高打入，不能用整条车道的平面代替。
    function zone(kind, x0, x1) {
      const z = { kind, x0, x1, x: (x0 + x1) / 2 };
      if (kind === 'wire' || kind === 'scrap' || kind === 'hedgehog') {
        z.piece = add(kind, z.x, at(z.x), x1 - x0, kind === 'wire' ? 19 : kind === 'scrap' ? 24 : 43, 2, 'snare');
      }
      zones.push(z);
      return z;
    }
    for (const z of def.zones || []) zone(z.kind, X(z.l), X(z.r));
    for (const spec of def.gates || (def.gate ? [def.gate] : [])) {
      const pieces = solids.filter(p => p.key === 'cover-' + (spec.group || 'lift'));
      const x = mid(pieces[0]), floor = at(x);
      for (const p of pieces) {
        p.role = 'gate'; p.rest = p.y1; p.height = p.y1 - p.y0;
        // 气密闸按实物记住这一轮从上面压住的模块。两道闸、两辆车都不能互相续夹。
        if (spec.sealed) p.pressed = new Set();
      }
      // 横梁下放时，卷在门楣内的厚铁帘跟着展开，不能从两根钢索之间直接平射穿门。
      const cap = pieces.at(-1);
      const shutter = add('iron', x, cap.y0, cap.x1 - cap.x0 - 26, 4, 0, 'shutter');
      gates.push({ ...spec, pieces, shutter, x, floor, travel: floor - pieces[0].rest, down: 0 });
    }
    const flood = def.flood && SA.TerrainWater.pressure(ter, water, api, signal, { hang, remove, gates });
    const stations = def.stations && SA.TerrainStations.create(ter, api, { add, remove, hurt, exposed, blast, signal, climate, water });

    // 长阶的滚落物与钟楼的摆锤只在各自场内存在。木扣沿用本局实体，钟摆不登记为可破坏掩体。
    const stairs = def.stairs && SA.TerrainLondon.stairs(ter, api, signal);
    const clock = def.sweep && SA.TerrainLondon.clock(ter, api, signal);

    // 从受力方向找第一件仍装在车上的模块。窄吊物可以擦过车头，不能隔空打到车尾或驾驶舱。
    function exposed(s, l, r, below = false, beam) {
      let best;
      SA.V.each(s.v, (cell, row, col, layer) => {
        if (!SA.V.alive(cell)) return;
        const b = modBox(s, row, col, cell);
        if (beam) {
          // 先筛出梁底实际扫到、尚未脱离的件，再取其中最高的一件。侧抵的高甲不能替下方的炮挨伤。
          if (!meets(l, r, b) || b.y0 >= beam.y1 - 1e-7) { beam.pressed.delete(cell); return; }
          if (b.y0 >= beam.before - 1e-7) beam.pressed.add(cell);
          else if (!beam.pressed.has(cell)) return;
        } else if (!meets(l, r, b)) return;
        const y = below ? b.y1 : b.y0;
        if (!best || (below ? y > best.y : y < best.y))
          best = { y, x: mid(b), layer, r: row, c: col, cell };
      });
      return best;
    }
    function hurt(s, part, amount, owner = null) {
      if (part && !s.dead) damage(s, owner, { layer: part.layer, r: part.r, c: part.c, source: 'terrain' }, amount);
    }
    // 爆风按实际距离衰减。掩体坍落和机关伤害均经正式模块损毁入口，车架、火炮和动力会一起重算。
    function blast(x, y, radius, power, owner, screened = false, contact) {
      emit('boom', { x, y, n: Math.min(32, Math.ceil(power / 3)) });
      for (const s of cars) {
        const [a, b] = span(s);
        if (x < a - radius || x > b + radius || s.dead) continue;
        let part = contact ? contact(s, x, y) : exposed(s, x - radius, x + radius, y > at(s.pivX) - G);
        if (!part) continue;
        // 火药车旁的石脊能挡下爆风。取最先接触的车体表面，打掉岩柱后下一桶才会穿过缺口。
        if (screened) {
          const b = modBox(s, part.r, part.c, part.cell);
          const h = api.sweep(x, y, part.x, (b.y0 + b.y1) / 2, 0, s);
          if (h?.target !== s) continue;
          part = { ...h.result, x: h.x, y: h.y };
        }
        const d = Math.hypot(x - part.x, y - part.y);
        if (d < radius) {
          hurt(s, part, power * (1 - d / radius), s === owner ? null : owner);
          s.vx += Math.sign(s.pivX - x) * (1 - d / radius) * power * 3 / Math.max(1, s.mass);
        }
      }
    }
    function fracture(p, amount, push = 0) {
      if (!p.tier || p.hp <= 0) return;
      if (p.role === 'pane') {
        const a = panes[p.pane];
        a.hp = Math.max(0, a.hp - amount);
        for (const q of a.pieces) q.hp = a.hp;
        if (a.hp) return;
        for (const q of a.pieces) remove(q);
        signal('break', a.x + a.dx / 2, a.y + a.dy / 2, 'glass');
        // 碎片扇面比原窗窄，落下前先闪亮一拍，留出倒车躲避的时间。每簇只伤最先碰到的模块。
        const count = Math.ceil(a.dx / 18);
        for (let j = 0; j < count; j++) {
          const u = (j + 0.5) / count;
          falling.push({ kind: 'glass', x: a.x + u * a.dx, y: a.y + u * a.dy, size: 9 + j % 4,
            power: 9, vy: j % 3 * 31, delay: 0.11 + j * 0.031 % 0.17 });
        }
        return;
      }
      p.hp = Math.max(0, p.hp - amount);
      if (p.hp) return;
      remove(p);
      // 留下的碎片只供画面查询。每件已出列的图纸障碍至多记一次，不能再挡弹或承重。
      if (loose.length && !p.role && p.key.startsWith('cover-')) {
        remnants.push(p);
        // 只报一次破坏事件。带上破坏前的截面和碾过时的车速，画面可以沿整块断面分散碎片。
        emit('terrain', { action: 'break', x: mid(p), y: p.y0, kind: p.kind, force: p.tier,
          width: p.x1 - p.x0, height: p.y1 - p.y0, push, ...(!p.loose && { blocker: p.key }) });
      } else if (p.kind === 'brick' && !p.role && !p.loose && p.key.startsWith('cover-')) {
        // 固定墙与掉落散砖同为砖材，按被移除的实物区分，不能串到同帧的另一发。
        emit('terrain', { action: 'break', x: mid(p), y: p.y0, kind: p.kind, force: p.tier, blocker: p.key });
      } else signal('break', mid(p), p.y0, p.kind, p.tier);
      const z = zones.findIndex(a => a.piece === p);
      if (z >= 0) zones.splice(z, 1);
    }
    // 砸落前先松动。首次触及上装时扣耐久，落地才生成新的可破坏掩体，避免同一块石头逐帧扣血。
    function drop(kind, x, y, size, power, delay = 0.56) {
      const p = { kind, x, y, size, power, vy: 0, delay, struck: new Set() };
      falling.push(p);
      signal('loose', x, y, kind);
      return p;
    }

    // 追击与重击诱发的二次险情共用真实发源点。屋顶只从仍然完整的窗跨剥落，
    // 洞顶取本列岩面，远景火炮按既有朝向挑选能照到落点的炮口。
    function barrage(x, triggered = false) {
      if (gauntlet?.quiet) return;
      let source, y, piece;
      if (batteries.length) {
        let gun, best = Infinity;
        for (const a of batteries) {
          const distance = (x - a.x) * a.dir;
          if (distance <= 0) continue;
          const score = Math.abs(distance - 460);
          if (score < best) {
            gun = a;
            best = score;
          }
        }
        // 只允许从朝向落点的现存炮口发射。工坊地形可能只保留单侧炮位。
        if (!gun) return;
        source = 'battery';
        piece = drop('shell', gun.x, gun.y, 14, triggered ? 36 : 24, 0.65);
        piece.radius = 92;
        piece.arc = 440;
      } else if (def.canopy) {
        x = limit(x, panes[0].x + 8, panes.at(-1).x + panes.at(-1).dx - 8);
        const pane = panes.find(p => p.hp && x >= p.x && x < p.x + p.dx);
        if (!pane) return;
        source = 'pane';
        y = pane.y + pane.dy * (x - pane.x) / pane.dx;
        piece = drop('glass', x, y, 13, 4, 0.9);
        piece.pane = pane;
      } else {
        if (!ter.vault) return;
        source = 'vault';
        // 前沿到达终点后不在同一列反复垒墙。原岩块被打碎或滚开后才允许再次松脱。
        if (solids.some(p => p.kind === 'basalt' && p.tier === 2 && Math.abs(mid(p) - x) < 42)) return;
        y = -ter.vault.at(x);
        piece = drop('basalt', x, y, triggered ? 42 : 34, triggered ? 32 : 15, 0.9);
      }
      const targetY = at(x);
      const fireAt = now + piece.delay;
      const flight = source === 'battery' ? 1.25 : Math.sqrt(2 * Math.max(0, targetY - y - piece.size / 2) / 730);
      Object.assign(piece, {
        source, sourceX: piece.x, sourceY: piece.y, targetX: x, targetY,
        at: now, fireAt, impactAt: fireAt + flight,
      });
    }

    // 台阶上最低的履带可能离爆心最远。按真实模块盒的最近边计算爆风衰减，
    // 每辆车只结算一次，避免同一发炮弹按零件数量重复扣血。
    function shellContact(s, x, y) {
      let best, distance = Infinity;
      SA.V.each(s.v, (cell, r, c, layer) => {
        if (!SA.V.alive(cell)) return;
        const box = modBox(s, r, c, cell);
        const u = limit(x, box.x0, box.x1);
        const v = limit(y, box.y0, box.y1);
        const d = (u - x) ** 2 + (v - y) ** 2;
        if (d >= distance) return;
        best = { layer, r, c, x: u, y: v };
        distance = d;
      });
      return best;
    }

    // 远侧炮弹在景深中飞行，到达车道才爆炸，途中不能穿过后景去撞前景车辆。
    // 从发射到命中都锁定同一横坐标。若途中地面被打低，炸点和最后一段弧线一起下移。
    function shell(p, mobs) {
      const u = limit((now - p.fireAt) / (p.impactAt - p.fireAt));
      p.targetY = at(p.targetX);
      p.x = p.sourceX + u * (p.targetX - p.sourceX);
      p.y = p.sourceY + u * (p.targetY - p.sourceY) - p.arc * u * (1 - u);
      if (u < 1) return false;
      blast(p.x, p.y, p.radius, p.power, null, false, shellContact);
      mobs?.blast(p.x, p.y, p.radius, p.power);
      if (def.rockfall === 'chalk') climate.cloud(p.x, p.y, 'chalk');
      return true;
    }
    function fall(dt, mobs) {
      for (let i = falling.length - 1; i >= 0; i--) {
        const p = falling[i], w = p.size * 0.5;
        // 静场撤回尚未发出的预警，已离膛或松脱的物体继续。被先打碎的窗跨只落原来那一扇。
        const waiting = p.delay > 0;
        if (waiting && p.source && (gauntlet?.quiet || p.pane?.hp === 0)) {
          falling.splice(i, 1);
          continue;
        }
        p.delay = p.source ? p.fireAt - now : p.delay - dt;
        if (p.delay > 0) continue;
        if (p.source === 'battery') {
          if (waiting) emit('gauntlet', { action: 'battery', x: p.sourceX, y: p.sourceY });
          if (shell(p, mobs)) falling.splice(i, 1);
          continue;
        }
        p.vy += 730 * dt;
        const bottom = p.y + w + p.vy * dt;
        // 先找石块或碎片下方最高的实体。一步可扫过几道相邻柱顶和车顶，不能按图纸先后决定命中。
        const glass = p.kind === 'glass', floor = at(p.x);
        let y = floor, ledge;
        for (const a of solids) {
          if (glass ? a.role === 'pane' : !a.tier || a.role) continue;
          if (a.y0 > y || a.y1 <= p.y - w || !meets(p.x - w, p.x + w, a)) continue;
          // 同高时取石心下最近的柱子，正压缝线时取左柱。埋在地面以下的截面不吃冲击。
          if (a.y0 === y) {
            if (!ledge) continue;
            const da = Math.abs(mid(a) - p.x), db = Math.abs(mid(ledge) - p.x);
            if (da > db || da === db && a.x0 >= ledge.x0) continue;
          }
          y = a.y0; ledge = a;
        }
        // 落石和玻璃按本步真实下落弦段扫轻型单位。掩体优先，石块每只只扣一次。
        const mobHit = api.mobTrace?.(p.x, p.y, p.x, Math.min(bottom, y) - w, w);
        const mob = mobHit?.result.mob;
        if (mob && (!p.struck || !p.struck.has(mob))) {
          api.mobStrike(mob, p.power, p.kind);
          if (glass) { falling.splice(i, 1); continue; }
          p.struck.add(mob);
        }
        // 玻璃碰到第一处接触面就碎掉，等高时掩体优先。
        if (glass) {
          let car, hit;
          for (const s of cars) {
            if (s.dead || p.y - w >= at(s.pivX)) continue;
            const part = exposed(s, p.x - w, p.x + w);
            if (part && part.y < y && part.y >= p.y - w) { car = s; hit = part; y = part.y; }
          }
          p.y = bottom - w;
          if (bottom >= y) {
            if (hit) hurt(car, hit, p.power);
            falling.splice(i, 1);
          }
          continue;
        }
        for (const s of cars) {
          if (s.dead || p.struck.has(s) || !meets(...span(s), { x0: p.x - w, x1: p.x + w })) continue;
          const part = exposed(s, p.x - w, p.x + w);
          if (part && part.y < y && part.y <= bottom && part.y >= p.y - w) {
            hurt(s, part, p.power); p.struck.add(s);
          }
        }
        // 只有第一次砸中柱顶才传递冲击。柱子挡住就向近侧滚，砸穿后从破口继续下坠。
        p.y = bottom - w;
        if (bottom < y) continue;
        if (ledge) {
          if (!p.roll) {
            p.roll = p.x < mid(ledge) ? -1 : 1;
            fracture(ledge, p.power);
          }
          if (ledge.hp) p.x += p.roll * 104 * dt;
          p.y = y - w; p.vy = 0;
          continue;
        }
        falling.splice(i, 1);
        signal('fall', p.x, floor, p.kind);
        if (p.kind === 'chalk') climate.cloud(p.x, floor, 'chalk');
        if (!solids.some(a => meets(p.x - w, p.x + w, a) && a.y1 >= floor - 8))
          add(p.kind, p.x, floor, p.size, p.size * 0.83, 2);
      }
    }
    // 机关沿用各弹种原本的破坏力基准，只按本发飞到接触面时剩余的比例扣减。
    function impact(from, id, contact, hot = false, gun = SA.MODULES[id], power = 1, splashOnly = false) {
      const { x, y, result } = contact, p = result.cover, force = (gun?.dmg || 0) * power;
      // 水束只冲蚀断崖的两块硬岩，三次直接命中冲开裂隙，不给水炮增加对车或整墙的伤害。
      if (p?.strikeOnly && gun?.quenchTime) return fracture(p, 12);
      if (force <= 0 && !gun?.heatToEnemy) return;
      if (!splashOnly) flood?.burst(x, y, gun, p);
      if (p?.rig != null) return rigging.hit(p, force || 1, from, now);
      if (!splashOnly) climate.ignite(x, y, gun?.splash ? 47 : 4, from);
      if (p?.station != null) return stations.hit(p, from, force || 1, hot);
      // 堡垒仅被重弹和攻城炮有效凿穿。折成多段的石柱只掉命中的一段，弹道下一帧就能穿过缺口。
      if (p?.tier) {
        fracture(p, p.tier === 3 && gun.dmg < 32 ? force * 0.09 : force);
        // 机枪连打同一堵厚墙时，按真实弹着决定靠近，不在单次预瞄后接管驾驶。
        if (from && p.tier === 3 && gun.dmg < 32) {
          const old = from.breach;
          from.breach = { p, until: now + 2, hits: old?.p === p && old.until > now ? old.hits + 1 : 1 };
        }
      }
      // 邻近掩体只承受本次爆风，不为每块碎片重新触发落石或地表弹痕。
      if (splashOnly) return;
      if (def.rockfall && force >= 32 && now >= rockReady && (p?.kind === 'vault' || gun.splash || def.rockfall === 'chalk')) {
        rockReady = now + 4.5;
        if (def.gauntlet) barrage(x, true);
        else if (def.rockfall === 'chalk') drop('chalk', x, at(x) - 404, 46, 36);
        else drop('basalt', x, -ter.vault.at(x) + 10, 42, 32);
      }
      // 旧场的临时弹痕不盖到刚性台阶或活动甲板上，防止一条接地线看成两层。
      if (!p && !ter.damage && !def.rigidDeck && force >= 14) {
        if (ter.id === 'parade') signal('chip', x, y, 'marble');
        scars.push({ x, y, r: limit(force * 0.45, 8, 25) });
        if (scars.length > 64) scars.shift();
      }
    }
    // 先解锁、排汽，随后快速落闸。急流扫掠前就要把活动梁和铁帘移到本帧位置。
    function gateStep(a) {
      if (a.delay == null || now < a.delay) return;
      const phase = (now - a.delay + a.period) % a.period;
      const u = limit((phase - 1.3) / 0.55), lift = limit((phase - 3.5) / 1.95);
      const down = u * u - lift * lift * (3 - 2 * lift);
      const warn = phase < 1.3 || (phase > 3.15 && phase < 3.5);
      if (warn && !a.warn) {
        if (!a.sealed) signal('steam', a.x, a.floor - a.travel, 'iron');
        else if (phase < 1.3 && a === gates[0]) signal('whistle', a.x, a.floor - a.travel, 'bell');
      }
      if (down >= 1 && a.down < 1) signal('fall', a.x, a.floor, 'iron');
      // 仅推进时钟时保存上一帧梁底。重画闸位和复查弹道都不应改变夹持关系。
      if (a.sealed) for (const p of a.pieces) {
        p.before = p.y1;
        if (!down && a.down) p.pressed.clear();
      }
      a.warn = warn; a.down = down;
      placeGate(a);
    }
    // 只同步几何。炮弹重塑闸底时仍用本步开度，不推进时钟，也不重复发出落闸信号或夹伤。
    function placeGate(a) {
      for (const p of a.pieces) {
        p.y1 = p.rest + a.down * a.travel; p.y0 = p.y1 - p.height;
      }
      a.shutter.y1 = a.pieces.at(-1).y0;
    }
    // 排水和沉没仍先于夹伤结算。压住上装的车在抬闸前不能靠油门直接穿过。
    function pinch(a, dt) {
      if (a.delay == null || now < a.delay || (a.sealed && !a.down)) return;
      for (const s of cars) {
        if (s.dead) continue;
        for (const p of a.pieces) {
          // 斜置上装可以伸出平放车宽。梁边排除浮点擦边，已停住或上升的空闸不再夹新车。
          if (a.sealed ? p.before >= p.y1 && !p.pressed.size : !meets(...span(s), p)) continue;
          const part = a.sealed ? exposed(s, p.x0 + 1e-7, p.x1 - 1e-7, false, p) : exposed(s, p.x0, p.x1);
          if (part && part.y < p.y1) {
            // 停车时闸梁也能从上方压中车体。只在梁底首次越过该件时传递垂直冲击。
            if (a.dropSpeed > 0 && p.y1 - a.dropSpeed * dt <= part.y)
              api.contact(s, 'gate', mid(p), part.y, a.dropSpeed);
            hurt(s, part, dt * 16);
            s.pinned = true;
            break;
          }
        }
      }
    }
    // 逐件比较上装跨过的全部洞顶折点。只挡继续挤进岩石的方向，掉件、压腿和原路退出都可解困。
    function roofLimit(s, dx) {
      const v = ter.vault;
      const dy = at(s.pivX + dx) - at(s.pivX);
      let before = Infinity, after = Infinity;
      function clearance(x0, x1, y) {
        let d = Math.min(v.at(x0), v.at(x1));
        for (const p of v.points) if (p.x > x0 && p.x < x1) d = Math.min(d, p.y);
        return y + d;
      }
      SA.V.each(s.v, (cell, r, c) => {
        if (!SA.V.alive(cell)) return;
        const { x0, x1, y0 } = modBox(s, r, c, cell);
        before = Math.min(before, clearance(x0, x1, y0));
        after = Math.min(after, clearance(x0 + dx, x1 + dx, y0 + dy));
      });
      if (after < 1 && after < before - 1e-6) {
        api.contact(s, 'vault', s.pivX + dx, -v.at(s.pivX + dx));
        s.vx = 0; s.ceiling = now + 0.65;
        return dx * limit((before - 1) / (before - after));
      }
      return dx;
    }
    function step(b, dt) {
      gauntlet = b.gauntlet;
      now = b.t; cars = [...b.allies, ...b.enemies];
      // 方形钟楼的路面向两侧自然延伸。每辆车外再留一屏供追车和入场，折返时不收回已展开的路段。
      // 刷兵选位和射线分格仍需要有限区间，不能直接给它们无穷大。
      if (def.clockRunout) for (const car of cars) {
        b.bounds.left = Math.min(b.bounds.left, car.pivX - def.clockRunout);
        b.bounds.right = Math.max(b.bounds.right, car.pivX + def.clockRunout);
      }
      for (const s of cars) s.pinned = false;
      motion?.step(b, cars, dt);
      for (const a of gates) {
        const before = a.down;
        gateStep(a);
        a.dropSpeed = dt ? (a.down - before) * a.travel / dt : 0;
      }
      flood?.step(b.t, cars);
      water.step(b, cars, dt);
      for (const a of gates) pinch(a, dt);
      climate.step(b, cars, dt, stations?.air(now));
      stations?.step(b, cars, dt);
      if (falling.length) fall(dt, b.mobSystem);
      if (stairs) stairs.step(cars, dt);
      if (clock) clock.step(cars, now, dt);
      rigging?.step(cars, now, dt);
    }
    // 在本帧驱动、碰撞和贴地全部完成后检查。履带轮点相距八像素，脚掌按真实半宽落压，
    // 车头、炮管或抬起的脚越过散件都不算。一次踩中一堆也只给底盘一次短促的阻力。
    function crush() {
      if (!loose.length) return;
      for (const s of cars) {
        if (s.dead || s.airDuration || s.airHeight > 0 || s.tip || !s.support?.points) continue;
        let pressed = false;
        for (const p of loose) {
          if (!p.hp) continue;
          for (const foot of s.support.points) {
            if (!(foot.load > 0) || foot.air || foot.swing || foot.wait) continue;
            const r = foot.spec?.r ?? 4;
            if (!meets(foot.x - r, foot.x + r, p) || foot.y < p.y0 - 1 || foot.y > p.y1 + r + 1) continue;
            fracture(p, p.hp, s.vx);
            pressed = true;
            break;
          }
        }
        if (pressed) {
          // 静止落脚只传递重量。车速越高，压过碎石引起的短暂瞄准晃动越明显。
          s.jolt = Math.max(s.jolt, Math.min(0.12, Math.abs(s.vx) * 0.0015));
          s.vx *= 0.9;
        }
      }
    }
    // 车头高低件各自探到相应的岩面。高位炮座可以越过缺角，缩在别的模块后方的撞角不能隔空破岩。
    function rockContact(s, p, dx) {
      let gap = Infinity, ram = Infinity, y = Infinity;
      SA.V.each(s.v, (cell, row, col) => {
        if (!SA.V.alive(cell)) return;
        const b = modBox(s, row, col, cell);
        if (b.y0 >= p.y1 || b.y1 <= p.y0) return;
        // 固定件的包围盒只旋转了中心，斜坡上还要算迎面一角的投影。铰接铲斗本身已有旋转包围盒。
        const reach = s.frame?.bucket && cell.id === 'bucket' ? 0 : Math.abs(Math.sin(s.kw)) * (b.y1 - b.y0) / 2;
        for (let i = 0; i < p.faces.length; i++) {
          const f = p.faces[dx > 0 ? i : p.faces.length - i - 1];
          if (b.y1 <= p.y0 + f.top) continue;
          const d = Math.max(0, (dx > 0 ? f.x0 - b.x1 : b.x0 - f.x1) - reach);
          // 只有同一迎面上实际重叠的高度能托住前倾车身。较远的高炮塔不提供力臂。
          const top = Math.max(b.y0, p.y0 + f.top);
          if (d < gap) { gap = d; y = top; }
          else if (d === gap) y = Math.min(y, top);
          if (s.rams && SA.mod(cell).ram) ram = Math.min(ram, d);
          break;
        }
      });
      return { gap, y, ram: ram <= gap + 1 && Number.isFinite(ram) };
    }
    // 只在跨入一侧边缘时拦车。刚落在车身之上的碎石允许退出，不能生成永久困住车辆的夹缝。
    function move(s, target, dt) {
      if (s.pinned || s.anchorUntil > now) { s.vx = 0; return s.x; }
      const [l, r] = span(s), quad = s.chassisId === 'quad';
      let dx = water.travel(s, target - s.x);
      if (flood) dx += (s.jetSpeed || 0) * dt;
      if (motion) dx = motion.move(s, dx, dt);
      // 蹲行保留牵引，只占用机械腿已有的收膝行程。压低后的模块、枪口与车影仍走统一姿态。
      if (quad && (ter.vault || def.sweep)) {
        const down = s.crouchHeld || (!api.human(s) && s.ceiling > now);
        s.kneel = limit((s.kneel || 0) + (down ? 4 : -3) * dt);
        dx *= 1 - s.kneel * 0.46;
      }
      if (ter.vault && dx) dx = roofLimit(s, dx);
      // 停油时仅复核上一处接触，不重复撞击。驶离、岩体破碎或接触件消失立即撤去侧撑。
      const stop = s.rockBrace;
      if (stop) {
        if (dx || stop.p.dead || !stop.p.hp || !quad) s.rockBrace = null;
        else {
          const touch = rockContact(s, stop.p, stop.dir);
          if (touch.gap > 0.01) s.rockBrace = null;
          else stop.y = touch.y;
        }
      }
      for (const z of zones) {
        if (!meets(l, r, z) || quad) continue;
        if (z.kind === 'wire' || z.kind === 'scrap' || z.kind === 'hedgehog') {
          if (s.snag !== z) { api.contact(s, z.kind, mid(z), at(mid(z))); s.snag = z; s.enter = 0; s.tight = now + 1.65; }
          if (!s.enter) s.enter = Math.sign(dx || s.dir || 0);
          // 反转主动轮会放松钢丝。保持冲撞也能慢慢绞断，失去火炮后仍有脱困途径。
          if (s.enter * dx < 0) { s.tight = 0; if (z.kind === 'wire') dx *= 0.78; }
          else {
            const wire = z.kind === 'wire', jam = z.kind === 'hedgehog';
            if (!wire && s.dir && dx) {
              // 只磨压在废钢上的下层模块。反向退车不重复扣血，机械足从铁轨之间落脚。
              hurt(s, exposed(s, z.x0, z.x1, true), dt * (jam ? 6 : 4));
              s.jolt = Math.max(s.jolt, jam ? 0.32 : 0.16);
            }
            dx *= z.kind === 'scrap' ? 0.43 : now < s.tight ? 0.045 : jam ? 0.14 : 0.23;
            if (s.dir) fracture(z.piece, s.mass * (wire ? 6 : 8) * dt);
          }
        }
      }
      if (s.snag && (!s.snag.piece.hp || !meets(l, r, s.snag))) s.snag = null;
      for (const p of solids) {
        if (p.dead || p.loose || (p.role !== 'gate' && !p.footing && (!p.tier || p.role))) continue;
        let edge = dx > 0 ? p.x0 - r : l - p.x1, ram = false;
        let rockY;
        if (p.strikeOnly && (!s.tippedSpan || quad)) {
          // 只限制朝岩体行驶的位移。即便炮座已经探入原外框，反向倒车也能立刻退出。
          // 倾转时旋转中心会切到脚掌，行驶方向仍相对车架中心判断，不能因支点换边穿岩。
          const center = s.tippedSpan ? s.support?.center ?? (l + r) / 2 : s.pivX;
          if ((mid(p) - center) * dx <= 0 || edge > Math.abs(dx) + SA.K.CELL + Math.abs(s.kw) * SA.K.ROWS * SA.K.CELL) continue;
          const contact = rockContact(s, p, dx);
          edge = contact.gap; ram = contact.ram; rockY = contact.y;
        }
        // 海底闸梁悬起时只拦实际抵梁的高件。闭闸还要封住平放车宽，取两者中更早的接触。
        if (p.role === 'gate' && flood) {
          if (!dx) continue;
          const reach = Math.abs(s.kw || 0) * SA.K.ROWS * SA.K.CELL + 1;
          // 刚开始倾覆时，车身旧跨度可能还没有计入这一帧的翻转。此时直接检查模块。
          if (!s.tip && !s.frame?.bucket && (edge >= Math.abs(dx) + reach || edge < l - r - reach)) continue;
          const raised = p.y1 < at(mid(p)) - 1e-6;
          // 升降途中车头可能已钻过梁底，后排高件随车架贴坡也会前伸。
          const tilted = raised && p.y1 > p.rest && Math.abs(s.kw || 0) > 1e-7;
          if (raised || edge < -0.01) edge = Math.abs(dx);
          let left = false, right = false, blocked = false;
          SA.V.each(s.v, (cell, row, col) => {
            if (!SA.V.alive(cell)) return;
            const b = modBox(s, row, col, cell);
            if (b.y0 >= p.y1) return;
            blocked = true;
            const gap = dx > 0 ? p.x0 - b.x1 : b.x0 - p.x1;
            // 横移后还会贴地，给外伸件和升降途中的倾斜上装留一像素净空。
            const overhang = dx > 0 ? b.x1 > r + 1e-7 : b.x0 < l - 1e-7;
            if (gap >= 0) edge = Math.min(edge, Math.max(0, gap - (overhang || tilted ? 1 : 0)));
            if (meets(b.x0, b.x1, p)) {
              left ||= b.x0 < p.x0;
              right ||= b.x1 > p.x1;
            }
          });
          // 整车都在梁底以下时不拦。接地后高件已压入一侧时只拦继续挤入，跨在两侧仍留退路。
          if (!blocked) continue;
          if (left !== right && (dx > 0 ? left : right)) edge = 0;
        }
        if (edge < -0.01 || edge >= Math.abs(dx)) continue;
        if (p.role === 'gate' && !flood) {
          const top = exposed(s, l, r);
          if (!top || top.y >= p.y1) continue;
        }
        api.contact(s, p.role === 'gate' ? 'gate' : p.kind, dx > 0 ? p.x0 : p.x1, Math.min(p.y1, at(mid(p)) - 8));
        if (p.strikeOnly) {
          // 沿用撞墙的瞬时动能，不叠加持续油门。停在岩前的近战车要先倒出距离才能再撞。
          const dir = api.facesRight(s) ? 1 : -1;
          if (ram && dir * dx > 0) {
            if (s.vx * dir > SA.K.BATTLE.RAM_SPEED_THRESHOLD) fracture(p, s.mass * 1.7 * 0.175 * Math.abs(s.vx));
            if (!p.hp) { dx *= 0.58; s.vx *= 0.58; continue; }
            s.rockRunUp = p;
          }
          if (quad) s.rockBrace = { p, y: rockY, dir: Math.sign(dx) };
        } else if (p.role !== 'gate') {
          // 撞击取进入瞬间的速度，后续只计持续顶推。同一帧不能对一列石柱重复结算整车动能。
          const first = !(p.touch > now);
          const force = s.mass * (s.rams ? 1.7 : 1) * (dt * 23 + (first ? 0.175 * Math.abs(s.vx) : 0));
          p.touch = now + 0.14;
          // 顶推作用在整道岩根，和炮击逐柱凿开缺口不同。按同一组传力，避免窄柱叠出数十秒堵车。
          // 炮座的落地柱可顶断，路旁的架空设施可从下方通过。整件共享耐久，不能让车钻进柱内继续隔墙对推。
          if (p.footing) stations.hit(p, s, force);
          else if (p.tier === 3) {
            for (const q of solids.filter(q => q.key === p.key)) fracture(q, force);
          } else fracture(p, force);
          if (p.footing ? p.dead : !p.hp) { dx *= 0.58; s.vx *= 0.58; continue; }
        }
        dx = Math.sign(dx) * Math.max(0, edge); s.vx = 0;
      }
      return s.x + dx;
    }
    function steer(s) {
      const target = s.breach;
      if (target?.hits >= 2 && target.until > now && target.p.hp > 0)
        s.dir = Math.sign(mid(target.p) - s.pivX);
      stations?.steer(s);
      water.steer(s);
      if (clock) clock.steer(s, now);
      motion?.steer?.(s);
      if (s.rockRunUp) {
        const p = s.rockRunUp, forward = api.facesRight(s);
        const gap = forward ? p.x0 - span(s)[1] : span(s)[0] - p.x1;
        // 坡上平置车宽与撞角的真实投影有偏差。只要岩石还在车架前面，就允许从岩肩倒出助跑。
        const behind = forward ? mid(p) <= s.pivX : mid(p) >= s.pivX;
        if (!p.hp || !s.rams || gap >= 120 || behind || s.coverMove?.point) s.rockRunUp = null;
        else s.dir = forward ? -1 : 1;
      }
    }
    return { zones, falling, drop, barrage, batteries, gates, scars, panes, remnants, rocks, water, climate, motion, stairs, clock, rigging, flood, stations, step, crush, placeGate, move, impact, steer };
  }
  return { create };
})();
