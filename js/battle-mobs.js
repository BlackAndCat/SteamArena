// 突围战轻型单位。规则始终以世界像素、秒、摄氏度为接口，所有推进都在战斗固定步中完成。
// 车辆仍使用完整的模块和悬挂。杂兵只保留朝向、地面切线与一个局部矩形，不能参与车辆阵营判胜。
window.SA = window.SA || {};
SA.BattleMobs = (() => {
  // 宽、高、耐久、装甲、每秒行程、单次伤害、攻击间隔、基准放大倍数。炮手与掷弹兵共享弹丸积分。
  const types = {
    soldier:       [16, 27, 4, 0, 30, 2.1, 2.3, 1.5],
    barrel:        [25, 26, 4, 0, 92, 14, 0, 1.62],
    sentry:        [37, 27, 10, 2, 16, 5.2, 2.8, 1.55],
    crawler:       [31, 19, 5, 0, 73, 2.6, 0.8, 1.42],
    mortar_cart:   [36, 31, 8, 1, 21, 7, 3.8, 1.58],
    steam_imp:     [20, 29, 5, 0, 57, 0.7, 0.24, 1.64],
    supply_cart:   [42, 32, 7, 0, 54, 0, 0, 1.52],
    flank_spider:  [26, 20, 4, 0, 136, 22, 0, 1.45],
    cauldron:      [62, 58, 85, 12, 23, 6, 1.9, 1.46],
    gyro_drone:    [43, 25, 7, 0, 92, 7, 2.8, 1.54],
    paratroop_pod: [40, 60, 5, 0, 35, 0, 0, 1.43],
    sapper_hound:  [34, 20, 5, 0, 115, 12, 2.5, 1.4],
  };
  const air = kind => kind === 'gyro_drone' || kind === 'paratroop_pod';
  const limit = (x, a, b) => Math.max(a, Math.min(b, x));
  const compact = a => {
    let n = 0;
    for (const item of a) if (!item.dead) a[n++] = item;
    a.length = n;
  };

  function create(B, api, opts) {
    const { groundAt, bounds, boxTime, emit, random, damage, heat, sweep } = api;
    const ter = B.ter, works = ter.works;
    const mobs = B.mobs = [], bombs = B.mobShots = [], mines = B.mobMines = [], mist = B.mobMists = [];
    const stats = B.mobStats = { spawned: 0, kills: 0, rear: 0, air: 0, wing: 0, rim: 0, crush: 0, supplies: 0,
      escort: 0, byKind: {}, byGroup: {}, damage: 0 };
    // 钟楼随车展开道路。保留本局范围对象，出兵、移动和推挤均读取这一步的两端。
    const road = B.bounds || { left: 0, right: ter.len };
    let serial = 0;
    const mid = s => (s.mobBox.left + s.mobBox.right) * 0.5;
    const notice = (m, action, data = {}) => emit('mob', {
      action, kind: m.kind, id: m.id, x: m.x, y: m.y, dir: m.dir, sizeScale: m.sizeScale, zoom: m.zoom, h: m.h, source: m.source, escortOwner: m.escortOwner, ...data,
    });

    // 取道路切线而非相邻两帧位移。静止的大锅与倒退的推车在斜坡上也有相同的顶口法线。
    function settle(m) {
      const w = m.w * 0.4, a = groundAt(m.x - w), b = groundAt(m.x + w);
      m.angle = Math.atan2(b - a, 2 * w);
      m.y = Math.min(groundAt(m.x), (a + b) * 0.5);
    }
    // 玻璃、桥腹和溶洞按图纸给出的实体裁切空降高度。禁在闸门、承重体或车内生成。
    function ceiling(m) {
      const l = m.x - m.w / 2, r = m.x + m.w / 2;
      let y = -Infinity;
      if (ter.vault) {
        y = -Math.min(ter.vault.at(l), ter.vault.at(r));
        for (const p of ter.vault.points) if (p.x > l && p.x < r) y = Math.max(y, -p.y);
      }
      for (const p of ter.solids || []) if (p.x0 <= m.x + m.w / 2 && p.x1 >= m.x - m.w / 2 && p.y1 < groundAt(m.x) - 60)
        y = Math.max(y, p.y1);
      for (const p of ter.roofs || []) if (p.x0 <= r && p.x1 >= l) y = Math.max(y, p.y);
      return y + m.h + 3;
    }
    const touches = (m, p) => m.x + m.w / 2 > p.x0 && m.x - m.w / 2 < p.x1 && m.y > p.y0 && m.y - m.h < p.y1;
    // 落地载荷和行进中的地兵共用低坎支撑面。闸门和上方净空不足的通道仍然拦车。
    function foothold(m, p) {
      return (!p.role || p.role === 'station') && p.y1 - p.y0 <= 48 &&
        m.y - p.y0 <= Math.max(48, m.h * 0.9) && p.y0 >= ceiling(m);
    }
    function spawn(spec) {
      const { left, right } = road;
      const type = types[spec.kind];
      if (!Object.hasOwn(types, spec.kind) || mobs.length >= 80 || B.gauntlet?.quiet && spec.source !== 'pod') return null;
      if (spec.edge && mobs.length >= B.gauntlet.budget) return null;
      const [width, height, hp, armor, speed, power, cycle, baseSize] = type;
      const tier = Number(spec.tier ?? opts.tier ?? 0), stars = Number(spec.stars ?? opts.stars ?? 0);
      const scale = limit((1 + Math.max(0, tier) * 0.055 + Math.max(0, stars - 1) * 0.08) *
        (spec.difficulty ?? opts.difficulty ?? 1), 0.55, 2.5);
      if (!Number.isFinite(scale)) return null;
      let side = spec.spawnSide || (air(spec.kind) ? 'air' : 'right');
      // 单次抽样按分位切分小个体、常规与精英。难度倍率只管战力，不能再乘到图像或吊舱载荷上。
      const roll = random();
      const sizeScale = roll < 0.05 ? 0.76 + roll * 2 : roll < 0.94 ? 0.86 + (roll - 0.05) * 0.32 / 0.89
        : 1.22 + (roll - 0.94) * 0.13 / 0.06;
      const zoom = baseSize * sizeScale, w = width * zoom, h = height * zoom;
      const vitality = hp * scale * (1 + (sizeScale - 1) * 0.52);
      // 潮水中有多列同时射击。单兵火力让出一部分给数量，保留锅、地雷和自爆的威胁差异。
      const firepower = B.gauntlet ? (spec.kind === 'soldier' ? 0.42 : 0.65) : 1;
      const airborne = air(spec.kind) || side === 'air', cam = B.cam;
      const base = bounds(B.p), edge = !!spec.edge;
      // 车队逼近岸端时优先换边。镜头可以越过止挡，刷点不能穿出封闭管壁或悬在列车外。
      const margin = Math.hypot(w / 2, h) + 28 + (edge ? random() * 66 : 0);
      if (edge && !airborne) {
        if (side === 'right' && cam.x + cam.w + margin > right - w / 2) side = 'left';
        else if (side === 'left' && cam.x - margin < left + w / 2) side = 'right';
      }
      const dir = side === 'left' ? 1 : -1;
      const x = edge ? (dir > 0 ? cam.x : cam.x + cam.w) - dir * margin
        : spec.x ?? (dir > 0 ? base.left - 420 : base.right + 520);
      if (!Number.isFinite(x) || spec.y != null && !Number.isFinite(spec.y)) return null;
      const m = { id: ++serial, kind: spec.kind, spawnSide: side, dir, w, h, x, zoom, sizeScale, edge,
        mass: width * height / 432 * (1 + 0.7 * (sizeScale - 1)),
        y: 0, angle: 0, vx: 0, vy: 0, hp: vitality, max: vitality, armor: armor * scale,
        speed: speed * Math.sqrt(scale) * (1 - 0.34 * (sizeScale - 1)),
        power: power * scale * firepower, cycle, airborne, born: B.t, ready: B.t + (spec.delay ?? 0.7),
        source: spec.source || 'wave', escortOwner: spec.escortOwner ?? null, scale, payload: spec.payload };
      const sky = edge && airborne && !ter.vault;
      const dropX = sky && limit((base.left + base.right) / 2 - dir * (146 + random() * 355), left + w, right - w);
      // 空中先找敞开的天窗。遇到实体顶棚则改走屏侧，不能把降落伞压到画面中间出生。
      for (let i = 0; i < 33; i++) {
        const overhead = sky && i < 8;
        const offset = (i % 2 ? -1 : 1) * Math.ceil(i / 2);
        m.x = overhead ? dropX + offset * 48 : edge ? x - dir * (i - (sky ? 8 : 0)) * 18
          : limit(x + dir * offset * 12, left + w / 2, right - w / 2);
        if (edge && (m.x < left + w / 2 || m.x > right - w / 2)) continue;
        settle(m);
        if (edge && (works.water.depth(m.x) > h * 0.65 || works.water.depth(m.x - w / 2) > h * 0.65 ||
            works.water.depth(m.x + w / 2) > h * 0.65)) continue;
        if (airborne) {
          const floor = m.y;
          m.y = overhead ? cam.y - 45 - i * 18 : Math.max(ceiling(m), Math.min(floor - 4, spec.y ?? floor - (m.kind === 'gyro_drone' ? 174 : 315)));
          m.angle = 0;
          if (m.y >= floor - 3 || overhead && m.y < ceiling(m)) continue;
        } else if (edge && m.y < ceiling(m)) continue;
        if (edge && mobs.some(o => !o.dead && Math.abs(o.x - m.x) < (o.w + w) * 0.48 && Math.abs(o.y - m.y) < h)) continue;
        if (spec.source === 'pod') for (const p of ter.solids || []) {
          if (touches(m, p) && foothold(m, p)) { m.y = p.y0; m.angle = 0; }
        }
        if (ter.solids?.some(p => p.role !== 'snare' && touches(m, p))) continue;
        if (works?.clock?.contact(m.x, m.y - h / 2, 0, 0, Math.min(w, h) * 0.5)) continue;
        if ([...B.allies, ...B.enemies].some(s => {
          const b = bounds(s);
          return !s.dead && m.x + w / 2 > b.left && m.x - w / 2 < b.right && m.y > b.top && m.y - h < b.bottom;
        })) continue;
        mobs.push(m); indexed = false; stats.spawned++;
        if (m.escortOwner != null) stats.escort++;
        notice(m, 'spawn', { spawnSide: side });
        return m;
      }
      return null;
    }

    // 母车只保存自己的下一次触发时刻和次数。阈值默认一次，声明 every 时才连续补兵。
    function attach(s, list) {
      if (!Array.isArray(list)) return;
      s.escortSpawns = list.map(spec => ({ spec, next: B.t + (spec.at ?? spec.after ?? 0), count: 0 }));
    }
    function escorts() {
      for (const s of B.enemies) {
        if (!s.escortSpawns || s.dead || s.surrendered || B.surrender || B.ending) continue;
        for (const e of s.escortSpawns) {
          const spec = e.spec;
          if (B.t < e.next || e.count >= (spec.limit ?? Infinity)) continue;
          const threshold = spec.hpBelow ?? spec.hp;
          if (threshold != null && api.hpFrac(s) > threshold) continue;
          const side = spec.spawnSide || s.spawnSide || 'right', b = bounds(s);
          // 母车触发的支援与普通潮水共用屏边与预算。场满稍后重试，离场后不补欠兵。
          if (B.gauntlet) {
            if (spawn({ ...spec, edge: true, spawnSide: side, escortOwner: s.unitId, source: 'escort' })) {
              e.count++; e.next = spec.every > 0 ? B.t + spec.every : Infinity;
            } else e.next = B.t + 0.35;
            continue;
          }
          const x = spec.spawnSide === 'left' ? bounds(B.p).left - (spec.distance ?? 395)
            : side === 'left' ? b.right + (spec.distance ?? 52) : b.left - (spec.distance ?? 52);
          for (let i = 0; i < (spec.count || 1); i++)
            spawn({ ...spec, x: x - i * (spec.spacing || 40), escortOwner: s.unitId, source: 'escort' });
          e.count++; e.next = spec.every > 0 ? B.t + spec.every : Infinity;
        }
      }
    }

    // 向受击点投影真实模块盒。地雷与爬车优先承重件，喷汽和炮弹取碰到的第一块外壳。
    // 保留本次攻击的实际来源。命中与落点可以同帧同格，不能在表现层按坐标猜是哪一发。
    function hurt(s, x, y, amount, under = false, part = null, incoming) {
      if (!s || s.dead) return;
      if (!part) {
        let best = Infinity;
        SA.V.each(s.v, (cell, r, c, layer) => {
          if (!SA.V.alive(cell) || cell.id === 'open_frame') return;
          const b = api.modBox(s, r, c, cell);
          const score = (x - limit(x, b.x0, b.x1)) ** 2 + (y - limit(y, b.y0, b.y1)) ** 2 +
            (under && SA.MODULES[cell.id].layer !== 'chassis' ? 100000 : 0);
          if (score < best) { best = score; part = { layer, r, c }; }
        });
      }
      if (!part) return;
      const cell = s.v[part.layer][part.r][part.c];
      const loss = damage(s, { ...part, source: 'mob', incoming }, amount) || 0;
      stats.damage += loss;
      return loss > 0 ? cell.id : null;
    }
    function blast(x, y, radius, amount, source, skip) {
      for (const m of mobs) {
        if (m === skip || m.dead || m.falling) continue;
        const d = Math.hypot(Math.max(0, Math.abs(x - m.x) - m.w / 2), y - limit(y, m.y - m.h, m.y));
        if (d < radius) strike(m, amount * (1 - d / radius), 'blast', source);
      }
    }
    // 在衍生爆炸前锁定死亡状态，连环滚桶不能重复结算。坠机保留位置直到首次落地。
    function strike(m, amount, cause, shot) {
      if (!m || m.dead || m.falling || !(amount > 0)) return 0;
      const top = cause === 'rim', hard = cause === 'bullet' || cause === 'blast';
      // 只登记真实耐久损失。命中实物的预算还要扣除装甲与固有减免。
      const loss = top ? amount * 3 : hard ? Math.min(m.hp, bulletDamage(m, amount)) : amount;
      m.hp -= loss;
      if (m.hp > 0 && !top) { notice(m, 'hit', { cause, damage: loss,
        deflect: cause === 'bullet' && m.kind === 'cauldron',
        hitX: cause === 'bullet' ? shot?.x : undefined, hitY: cause === 'bullet' ? shot?.y : undefined }); return loss; }
      m.hp = 0; m.dead = true;
      const who = shot?.from, cell = shot?.weaponCell;
      const group = cell && SA.V.groupKey(cell), facing = SA.V.facingOf(cell);
      if (who?.side === 'p') {
        stats.kills++; stats.byKind[m.kind] = (stats.byKind[m.kind] || 0) + 1;
        if (group) stats.byGroup[group] = (stats.byGroup[group] || 0) + 1;
        if (facing < 0) stats.rear++;
        if (m.airborne) stats.air++;
        if (who !== B.p) stats.wing++;
      }
      if (top) stats.rim++;
      if (cause === 'crush') stats.crush++;
      // 表现只取接触时的来向。爆风从爆心向外吹，不从武器安装朝向反推弹道。
      const kick = cause === 'blast' ? m.x - shot?.x : cause === 'crush' ? who?.vx : shot?.vx;
      notice(m, 'death', { cause, damage: loss, critical: top, group, facing, weapon: cell?.id, shooter: who?.unitId,
        ...(top && { strike: shot?.strike }),
        hitDir: Math.sign(kick || 0) });
      if (m.kind === 'gyro_drone' || m.kind === 'paratroop_pod') {
        m.falling = true; m.dead = false; m.vy = 46; m.vx *= 0.4;
      } else if (m.kind === 'supply_cart') {
        mist.push({ x: m.x, y: m.y, until: B.t + 5.5, used: new Set() });
      } else if (m.kind === 'barrel' || m.kind === 'flank_spider' || top) {
        const radius = top ? 125 : m.kind === 'barrel' ? 93 : 66;
        if (!top) for (const s of B.allies) {
          const b = bounds(s), d = Math.hypot(m.x - limit(m.x, b.left, b.right), m.y - limit(m.y, b.top, b.bottom));
          if (!s.dead && d < radius) {
            const ratio = 1 - d / radius;
            hurt(s, m.x, m.y - 19, m.power * ratio, false, null, m.kind);
            heat(s, (m.kind === 'barrel' ? 9 : 4) * ratio);
          }
        }
        blast(m.x, m.y - 10, radius, top ? 42 : 20, shot, m);
        if (m.kind === 'barrel') {
          SA.TerrainDamage?.impact(ter, 'mine_layer', m.x);
          for (const p of (ter.solids || []).slice()) if (p.role === 'pane' && Math.abs(m.x - limit(m.x, p.x0, p.x1)) < 64 &&
              Math.abs(m.y - limit(m.y, p.y0, p.y1)) < radius) works?.impact(null, 'cannon', { x: m.x, y: m.y, result: { cover: p } });
        }
      }
      return loss;
    }

    // 只给密集兵群建立横向宽阶段。固定步或新生后首次查询才重建，桶内严格保留出生顺序。
    // 每侧多留 32 像素接纳常规短弦及弹径，长弦直接回退原扫描，不改变等时碰撞优先级。
    const lanes = new Map();
    let indexed = false;
    function rebuildLanes() {
      for (const list of lanes.values()) list.length = 0;
      for (const m of mobs) {
        if (m.dead || m.falling) continue;
        const reach = m.w + m.h + 32;
        for (let k = Math.floor((m.x - reach) / 96); k <= Math.floor((m.x + reach) / 96); k++) {
          let list = lanes.get(k);
          if (!list) lanes.set(k, list = []);
          list.push(m);
        }
      }
      indexed = true;
    }

    // 把弦段反转到单位切线坐标。锅的两侧是实体厚唇，锅腔在顶面以下。
    // 只在向下穿过开口时触发殉爆，弹心和弹丸半径都必须在两唇之间，先命中侧壁的弹丸不算。
    function trace(x, y, X, Y, radius, best = null) {
      let candidates = mobs;
      if (mobs.length >= 12 && Math.abs(X - x) + radius <= 32) {
        if (!indexed) rebuildLanes();
        candidates = lanes.get(Math.floor(x / 96));
        if (!candidates) return best;
      }
      for (const m of candidates) {
        if (m.dead || m.falling || Math.abs(m.x - x) > Math.abs(X - x) + m.w + radius ||
            Math.abs(m.y - y) > Math.abs(Y - y) + m.h + m.w + radius) continue;
        const c = Math.cos(m.angle), s = Math.sin(m.angle), half = m.w / 2;
        const u = (x - m.x) * c + (y - m.y) * s, v = (y - m.y) * c - (x - m.x) * s;
        const dx = (X - x) * c + (Y - y) * s, dy = (Y - y) * c - (X - x) * s;
        let t, rim = false;
        if (m.kind === 'cauldron') {
          const lip = half - 6 * m.zoom;
          t = Math.min(boxTime(u, v, dx, dy, radius, -half, -m.h, -lip, 0),
            boxTime(u, v, dx, dy, radius, lip, -m.h, half, 0),
            boxTime(u, v, dx, dy, radius, -half, -m.h + 14 * m.zoom, half, 0));
          // 弹心必须落到锅唇下方的内腔。仅擦过开口平面的平射子弹会先撞对侧厚唇。
          const entry = (-m.h + 7 * m.zoom - v) / dy;
          if (Y > y && dy > 0 && entry >= 0 && entry <= 1 && entry < t && Math.abs(u + entry * dx) + radius < lip) {
            t = entry; rim = true;
          }
        } else t = boxTime(u, v, dx, dy, radius, -half, -m.h, half, 0);
        if (!Number.isFinite(t) || best && t >= best.t - 1e-8) continue;
        best = { t, x: x + (X - x) * t, y: y + (Y - y) * t, result: { mob: m, rim }, key: 'mob' };
      }
      return best;
    }
    function bulletDamage(m, amount) {
      return Math.max(amount * 0.075, amount - m.armor) * (m.kind === 'cauldron' ? 0.19 : 1);
    }
    // 直击和后续爆风分开结算，剩余预算换回射手倍率之前的单位，传给同一发弹。
    function impact(sh, result) {
      const m = result.mob, scale = sh.from.statMultipliers.damage;
      const amount = sh.dmg * scale;
      const loss = strike(m, amount, result.rim ? 'rim' : 'bullet', sh);
      sh.from.events.hit++;
      return { loss, left: scale > 0 ? (bulletDamage(m, amount) - loss) / scale : 0 };
    }

    // 杂兵的小弹也走原场景与真实车辆的扫掠。迫击雷使用指定飞行时间的抛物线，离膛后不跟踪目标。
    function shoot(m, s, style) {
      const b = s.mobBox, lob = style === 'mortar', drop = style === 'drop';
      const x = m.x, y = m.y - (drop ? 1 : m.h * 0.65);
      const dx = mid(s) - x, t = lob ? limit(Math.abs(dx) / 380, 0.93, 1.8) : drop ? 0.68 : Math.max(0.09, Math.abs(dx) / 450);
      const g = drop ? 640 : lob ? 780 : 48;
      const tx = mid(s) + s.vx * t * (lob ? 0.65 : 0.25) + (random() - 0.5) * (lob ? 76 : 28);
      const ty = b.top + (b.bottom - b.top) * (lob || drop ? 0.2 : 0.5);
      bombs.push({ x, y, vx: (tx - x) / t, vy: drop ? 0 : (ty - y) / t - g * t / 2, g,
        kind: style, size: lob || drop ? 4 : 1, power: m.power, until: B.t + 3.2 });
      notice(m, 'fire', { style }); m.fired = B.t; m.ready = B.t + m.cycle;
    }
    function ordnance(dt) {
      for (const p of bombs) {
        const x = p.x + dt * p.vx, y = p.y + dt * (p.vy + p.g * dt / 2);
        const hit = sweep(p.x, p.y, x, y, p.size, B.allies);
        p.x = hit?.x ?? x; p.y = hit?.y ?? y; p.vy += p.g * dt;
        if (hit || p.y >= groundAt(p.x) || B.t >= p.until) {
          p.dead = true;
          let damaged;
          if (hit?.target) {
            damaged = hurt(hit.target, p.x, p.y, p.power, false, hit.result, p.kind);
            if (p.kind === 'sentry') {
              hit.target.focus *= 0.3;
              for (const w of hit.target.weapons) if (w.cell.prime) delete w.cell.prime;
            }
          }
          if (p.size > 1) blast(p.x, p.y, 44, 6);
          emit('mob', { action: 'impact', kind: p.kind, x: p.x, y: p.y, damaged });
        }
      }
      compact(bombs);
      for (const p of mines) {
        p.dead = B.t >= p.until;
        if (p.dead || B.t < p.armed || B.gauntlet?.quiet) continue;
        for (const s of B.allies) {
          const b = s.mobBox;
          if (s.dead || p.x < b.left - 4 || p.x > b.right + 4 || s.airHeight > 12 || Math.abs(b.bottom - p.y) > 36) continue;
          hurt(s, p.x, p.y, p.power, true, null, 'mine'); p.dead = true;
          blast(p.x, p.y, 68, 14); SA.TerrainDamage?.impact(ter, 'mine_layer', p.x, 0.5);
          emit('mob', { action: 'mine', kind: 'sapper_hound', x: p.x, y: p.y }); break;
        }
      }
      compact(mines);
      for (const p of mist) {
        p.dead = B.t >= p.until;
        if (p.dead) continue;
        for (const s of B.allies) {
          const b = s.mobBox;
          if (s.dead || p.used.has(s) || p.x < b.left - 60 || p.x > b.right + 60 || Math.abs(p.y - b.bottom) > 86) continue;
          p.used.add(s); stats.supplies++;
          heat(s, -25); s.water = Math.min(s.waterMax, s.water + 0.3 * s.waterMax);
          let repair = 9;
          SA.V.each(s.v, cell => {
            if (!SA.V.alive(cell) || !repair) return;
            const add = Math.min(repair, Math.max(0, (cell.max || SA.V.maxHp(cell)) - cell.hp));
            cell.hp += add; repair -= add;
          });
          emit('mob', { action: 'cool', kind: 'supply_cart', x: p.x, y: p.y, unit: s.unitId });
        }
      }
      compact(mist);
    }

    // 与场景共用滚木、摆锤、碎片、闸板、水深和地表层。空中单位只在真实高度与机关相交时受击。
    function hazards(m, dt) {
      const w = works, x = m.x, y = m.y - m.h / 2;
      if (w?.clock?.contact(x, y, 0, 0, Math.min(m.w, m.h) / 2, w.clock.path(B.t - dt, dt)))
        return strike(m, 160, 'clock');
      if (w?.climate) {
        for (const jet of w.climate.jets) if (x >= jet.x0 && x <= jet.x1 && m.y >= jet.top && m.y - m.h <= jet.bottom)
          strike(m, 19 * dt, 'steam');
        for (const p of w.climate.zones) if (!p.spent && x >= p.x0 && x <= p.x1 && m.y >= p.y - 44) {
          if (p.kind === 'mine') { w.climate.ignite(x, p.y, 5, null); strike(m, 55, 'mine'); }
          else if (p.fire > 0 || p.kind === 'fume' && !(p.clear > B.t)) strike(m, 7 * dt, 'heat');
        }
      }
      if (m.airborne) return;
      if (w?.water.depth(x, m.y) > m.h * 0.86) strike(m, 30 * dt, 'water');
      const ground = ter.damage && SA.TerrainDamage.sample(ter.damage, x);
      if (ground?.exposed && (ground.layer === 'deep' || ground.layer === 'slag')) strike(m, 44 * dt, ground.layer);
      for (const p of w?.zones || []) if (p.kind === 'snare' || p.kind === 'wire' || p.kind === 'scrap' || p.kind === 'hedgehog') {
        if (x > p.x0 && x < p.x1) { m.vx *= 0.25; strike(m, 3 * dt, 'wire'); }
      }
    }
    // 行走和接触让位共用同一越坎限高。
    const maxRise = m => Math.max(31, m.h * 0.82);
    function move(m, dt) {
      const { left, right } = road;
      const old = m.x, floor = groundAt(old);
      m.x = limit(old + m.vx * dt, left + m.w / 2, right - m.w / 2);
      if (m.airborne) {
        m.y += m.vy * dt;
        if (!m.falling) m.y = Math.max(ceiling(m), m.y);
      } else {
        if (floor - groundAt(m.x) > maxRise(m)) { m.x = old; m.vx = 0; }
        settle(m);
      }
      // 地面随从不能钻进本队的精英车里喷汽或送水。被追上时沿原来所在的一侧让行，飞行单位从上方越过。
      if (!m.airborne && B.gauntlet) for (const e of B.enemies) {
        if (e.dead) continue;
        const box = e.mobBox;
        if (!box || m.x + m.w / 2 <= box.left || m.x - m.w / 2 >= box.right || m.y <= box.top || m.y - m.h >= box.bottom) continue;
        const edge = old < e.pivX ? box.left - m.w / 2 : box.right + m.w / 2;
        if (edge < left + m.w / 2 || edge > right - m.w / 2) { strike(m, Infinity, 'pinned'); return; }
        m.x = edge; m.vx = e.vx; settle(m);
      }
      // 反向也看实物边界。被顶行或受到冲量时，不能从静止的我车下方挤过去。
      if (m.kind === 'cauldron' && !m.airborne && m.x !== old) {
        const dir = Math.sign(m.x - old), room = pushRoom(m, old, dir);
        if (room < Math.abs(m.x - old)) {
          m.x = old + dir * room;
          m.vx = (m.x - old) / dt;
          settle(m);
        }
      }
      for (const p of ter.solids || []) {
        if (p.role === 'snare' || !touches(m, p)) continue;
        // 短台阶按实体顶面支撑，连续几步保持高度。闸门和上方净空不足的通道仍然拦车。
        if (!m.airborne && foothold(m, p)) {
          m.y = p.y0; m.angle = 0; continue;
        }
        m.x = old; m.vx = 0;
        if (!m.airborne) settle(m);
        if (p.role === 'gate' && touches(m, p)) strike(m, 48 * dt, 'gate');
        if (m.airborne && m.y - m.h < p.y0) {
          // 伞箱和坠骸先撞上实体顶面时，不能悬在那里永远等着接触更低的地表。
          m.y = p.y0;
          if (m.kind === 'paratroop_pod' && !m.falling && !foothold(m, p)) strike(m, Infinity, 'impact');
          if (m.falling || m.kind === 'paratroop_pod') m.landed = true;
        }
        break;
      }
      if (!m.falling) hazards(m, dt);
    }
    // 只看车朝接触面开去的速度。背面不能借前铲、倒退不能借来敌的速度，受损脱落的装甲不计。
    function crushes(s, m, side) {
      const closing = -s.vx * side;
      if (closing < 13 || s.airHeight > 10) return false;
      let leverage = 1;
      if (side * s.facing < 0) {
        if (s.rams) leverage = 1.65;
        else for (const row of s.occ) {
          const part = row[s.frontCol]?.cell;
          if (part?.id === 'armor_heavy' && SA.V.alive(part)) { leverage = 1.25; break; }
        }
      }
      return closing * Math.sqrt(s.mass) * leverage >= (66 + 14 * m.mass) * (m.kind === 'crawler' ? 1.24 : 1);
    }

    // 用车与锅原有的高度口径。锅底碰到车顶算接触，锅口与车底贴边仍可从下方经过。
    const sameHeight = (m, h) => m.y >= h.top && m.y - m.h < h.bottom;
    // 只限朝锅身驶入的方向。现有交叠不变成反弹动力，倒出、空投和上下错层不受影响。
    function clearance(hull, m, x, dir) {
      if (!sameHeight(m, hull) || dir !== (x < (hull.left + hull.right) / 2 ? -1 : 1)) return Infinity;
      return Math.max(0, (dir > 0 ? x - hull.right : hull.left - x) - m.w / 2);
    }
    // 只计本方向上的我方车。突围精英仍可把本队锅车往前推，顶到我方实体时才收住。
    function pushRoom(m, x, dir) {
      let room = Infinity;
      for (const s of B.allies) if (!s.dead) room = Math.min(room, clearance(bounds(s), m, x, -dir));
      return room;
    }
    // 撤退只改变行驶意图。锅先走过坡面、门和石块，再按它本步实际腾出的空间约束行车和编队推挤。
    function cauldronRoom(s, dir) {
      let hull, room = Infinity;
      for (const m of mobs) {
        if (m.kind !== 'cauldron' || m.dead || m.airborne) continue;
        hull ||= bounds(s);
        const gap = clearance(hull, m, m.x, dir);
        if (gap < room) room = Math.min(room, gap + (s.side === 'p' ? 0 : pushRoom(m, m.x, dir)));
      }
      return room;
    }

    const overlaps = (m, h) => sameHeight(m, h) && m.x > h.left - m.w / 2 && m.x < h.right + m.w / 2;

    // 升降台跨层或编队倾斜时不推行玩家。让锅沿接触前的一侧退到车沿，并按实际地面重新落脚。
    function yieldPot(m, h, x) {
      const { left, right } = road;
      if (x < left + m.w / 2 || x > right - m.w / 2) return;
      const probe = { x, w: m.w, h: m.h };
      settle(probe);
      // 跨在台沿时，略退就可能恢复垂直净空。二分收回多余横移，保留原越坎限制。
      if (!sameHeight(probe, h)) {
        let inside = m.x;
        for (let i = 0; i < 16; i++) {
          probe.x = (inside + x) / 2;
          settle(probe);
          if (sameHeight(probe, h)) inside = probe.x;
          else x = probe.x;
        }
        probe.x = x; settle(probe);
      }
      if (groundAt(m.x) - groundAt(x) > maxRise(m)) return;
      for (const p of ter.solids || []) {
        if (p.role === 'snare' || !touches(probe, p)) continue;
        if (!foothold(probe, p)) return;
        probe.y = p.y0; probe.angle = 0;
      }
      for (const s of B.allies) if (!s.dead && overlaps(probe, bounds(s))) return;
      for (const s of B.enemies) if (!s.dead && overlaps(probe, bounds(s))) return;
      m.x = x; m.y = probe.y; m.angle = probe.angle;
      indexed = false;
    }

    // 将单车原先下一步才做的分离提前。只收回本步伸进锅内的车沿，不能用旧交叠产生推力，
    // 不能挤进另一侧的场界、锅、墙或精英。换支点后只重贴地，不推进时间或速度。
    function retract(s, h, dx, m, dir, settleCar) {
      const { left, right } = road;
      if (B.convoy || m.withdraw || !sameHeight(m, s.mobBox)) return false;
      const oldGap = (dir < 0 ? s.mobBox.left - m.x : m.x - s.mobBox.right) - m.w / 2;
      if (oldGap < -1e-7) return false;
      const l = h.left + dx, r = h.right + dx;
      if (l < left || r > right || cauldronRoom(s, -dir) < Math.abs(dx)) return false;
      for (const p of ter.solids || []) {
        if (p.role !== 'snare' && h.top < p.y1 && h.bottom > p.y0 && l < p.x1 && r > p.x0) return false;
      }
      for (const a of B.enemies) if (!a.dead) {
        const q = bounds(a);
        if (h.top < q.bottom && h.bottom > q.top && l < q.right && r > q.left) return false;
      }
      api.shiftSide(s, dx);
      if (s.support) settleCar(s, 0);
      return true;
    }

    // 横向限位之后，升降、机关和倾覆回正仍可能改变同层投影。这里仅校正位置，
    // 接触音、伤害与冷却仍由 advance 在原时机结算一次。
    function alignCauldrons(settleCar) {
      for (const m of mobs) {
        if (m.kind !== 'cauldron' || m.dead || m.airborne) continue;
        for (const s of B.allies) {
          if (s.dead) continue;
          const h = bounds(s);
          if (!overlaps(m, h)) continue;
          const dir = m.x < mid(s) ? -1 : 1;
          const x = dir < 0 ? h.left - m.w / 2 : h.right + m.w / 2;
          if (Math.abs(m.x - x) < 1e-9) continue;
          if (!retract(s, h, m.x - x, m, dir, settleCar)) yieldPot(m, h, x);
        }
      }
    }

    // 每兵只向最近存活友车行动。空降兵生成子单位时延至下一帧驱动，避免同帧无限递归。
    function advance(m, dt, quiet) {
      const age = B.t - m.born;
      if (m.falling) {
        m.vy += 600 * dt; m.angle += 4 * dt; move(m, dt);
        if (m.landed || m.y >= groundAt(m.x) || age > 48) {
          m.dead = true;
          if (!m.landed) m.y = groundAt(m.x);
          if (m.kind === 'gyro_drone') blast(m.x, m.y, 63, 18);
          notice(m, 'crash');
        }
        return;
      }
      let s = null, gap = Infinity;
      for (const a of B.allies) if (!a.dead) {
        const d = Math.abs(mid(a) - m.x);
        if (d < gap) { gap = d; s = a; }
      }
      if (!s) return;
      const b = s.mobBox, side = mid(s) > m.x ? 1 : -1;
      const distance = Math.max(0, side > 0 ? b.left - m.x : m.x - b.right) - m.w / 2;
      const contact = !m.airborne && distance <= 3 && m.y - m.h < b.bottom && m.y >= b.top;
      const ready = !quiet && B.t >= m.ready;
      // 远端加速驶近，进入交火范围再减速。静场逐步收慢地面部队，空中与坠落仍按原轨迹行进。
      const pace = quiet ? Math.max(0.22, 1 - (B.t - B.gauntlet.clearAt) * 0.8) : 1;
      const speed = (m.edge && !m.airborne ? m.speed + limit((distance - 180) * 0.23, 0, 102) : m.speed) *
        (m.airborne ? 1 : pace);
      m.dir = side; m.vx = 0;
      if (m.airborne) {
        if (m.kind === 'gyro_drone') {
          const tx = mid(s) - (m.spawnSide === 'left' ? 1 : -1) * (93 + 68 * Math.sin(age * 1.65));
          m.vx = limit((tx - m.x) * 2.4, -speed, speed);
          const y = Math.min(groundAt(m.x) - 115, b.top - 94 + 25 * Math.sin(age * 2.25));
          m.vy = limit((y - m.y) * 2.6, -90, m.edge ? 198 : 90);
          if (ready && gap < 282) shoot(m, s, gap < 105 ? 'drop' : 'strafe');
        } else {
          m.vx = limit((works?.climate.wind || 0) * 0.08 + Math.sin(age * 2) * 13, -36, 36);
          m.vy = speed + (m.edge ? limit((groundAt(m.x) - m.y - 182) * 0.42, 0, 152) : 0);
          if (m.landed || m.y >= groundAt(m.x) - 1) {
            m.dead = true; notice(m, 'land');
            const n = random() < 0.5 ? 1 : 2;
            for (let i = 0; i < n; i++) spawn({ kind: m.kind === 'paratroop_pod' ? m.payload || (random() < 0.35 ? 'flank_spider' : 'soldier') : m.kind,
              x: m.x + (i ? 16 : -8), spawnSide: side > 0 ? 'left' : 'right', source: 'pod', difficulty: m.scale, tier: 0, stars: 0 });
            return;
          }
        }
      } else if (m.withdraw) {
        m.vx = -side * Math.max(98, speed);
      } else if (m.kind === 'cauldron') {
        if (contact) {
          SA.AudioContact?.(B, 'pot', m, -s.vx * side);
          // 车队压住锅身时只退回本步驶入的距离。敌车或机关造成的深重叠由锅身向外挪，
          // 仍经正常移动处理坡面与障碍。不能按半个锅宽连续弹动车身，更不能阻拦主动退车。
          const closing = Math.max(0, -s.vx * side);
          if (closing > 0) s.vx = 0;
          if (distance < 0) {
            const correction = B.convoy ? Math.min(-distance, closing * dt) : -distance;
            api.shiftSide(s, side * correction);
            if (B.convoy) {
              const edge = side > 0 ? b.left - m.w / 2 : b.right + m.w / 2;
              const remaining = side * (m.x - edge) - correction;
              m.vx = -side * limit(remaining / dt, 0, 160);
            }
          }
          if (ready) { hurt(s, m.x, m.y - 22, m.power, true, null, m.kind); m.ready = B.t + m.cycle; }
        } else if (distance > 12) m.vx = side * speed;
      } else if (contact && crushes(s, m, side)) {
        return strike(m, Infinity, 'crush', { from: s });
      } else if (m.kind === 'flank_spider' || m.kind === 'barrel') {
        if (m.kind === 'barrel') {
          m.roll = limit((m.roll ?? side * speed) + (Math.sin(m.angle) * 475 + side * 40) * dt, -218, 218);
          m.vx = quiet && contact ? 0 : m.roll * pace;
        } else m.vx = quiet && contact ? 0 : side * speed;
        if (!quiet && (contact || m.armed)) {
          if (m.kind === 'barrel') return strike(m, Infinity, 'detonate');
          if (!m.armed) { m.armed = B.t + 0.32; notice(m, 'warn'); }
          m.vx = 0;
          if (B.t >= m.armed) return strike(m, Infinity, 'detonate');
        }
      } else if (m.kind === 'crawler') {
        m.vx = side * speed;
        if (contact) {
          SA.AudioContact?.(B, 'grip', m);
          m.vx = s.vx;
          if (ready) { s.crawlUntil = B.t + 0.65; hurt(s, m.x, m.y, m.power, true, null, m.kind); m.ready = B.t + m.cycle; }
        }
      } else if (contact && m.kind !== 'steam_imp' && m.kind !== 'sapper_hound') {
        // 静止或低速接触时沿外壳推挤。炮手改为间歇敲击，没有武器的水车不造成伤害。
        m.vx = -side * Math.max(0, -side * s.vx);
        if (ready && m.power) {
          hurt(s, m.x, m.y - m.h / 2, Math.min(3, m.power));
          m.ready = B.t + m.cycle;
        }
      } else if (m.kind === 'sapper_hound') {
        if (m.retreat) { m.vx = -side * speed; if (B.t >= m.retreat || gap > 720) m.dead = true; }
        else {
          m.vx = side * speed;
          if (ready && distance < 190) {
            mines.push({ x: m.x, y: m.y, power: m.power, armed: B.t + 0.6, until: B.t + 16 });
            notice(m, 'lay'); m.retreat = B.t + 3.4;
          }
        }
      } else if (m.kind === 'supply_cart') {
        const leader = m.escortOwner != null && B.enemies.find(e => !e.dead && m.escortOwner === e.unitId);
        if (leader) {
          const box = leader.mobBox, edge = m.x < leader.pivX ? box.left - m.w / 2 : box.right + m.w / 2;
          if (Math.abs(edge - m.x) < 60) heat(leader, -dt * 0.7);
          m.vx = limit(edge - m.x, -speed, speed);
        } else m.vx = side * speed;
      } else if (m.kind === 'steam_imp') {
        if (distance > 85) m.vx = side * speed;
        if (ready && distance < 115 && !api.blocked(m.x, m.y - 20, mid(s), b.bottom - 35)) {
          hurt(s, m.x, m.y - 29, m.power, false, null, 'steamjet'); heat(s, (B.gauntlet ? 0.84 : 1.25) * m.scale); m.ready = B.t + m.cycle;
          m.fired = B.t; notice(m, 'fire', { style: 'steamjet', tx: mid(s), ty: b.bottom - 35 });
        }
      } else {
        // 短枪前排持续压近，后排按各自步幅停射，不会全部叠在同一条射程线上。
        const lob = m.kind === 'mortar_cart', range = (lob ? 690 : m.kind === 'sentry' ? 485 : 337) *
          (m.edge ? m.kind === 'soldier' ? limit((m.sizeScale - 0.83) * 2.6, 0, 1) : 0.95 / m.sizeScale : 1);
        if (distance > range) m.vx = side * speed;
        if (ready && distance < range + 64) shoot(m, s, lob ? 'mortar' : m.kind);
      }
      const walking = m.vx !== 0;
      // 同向步兵在停射或遇到母车时收步，留出各自肩宽。滚桶、蜘蛛仍可穿过步兵群抢先接敌。
      if (m.edge && !m.withdraw && m.kind === 'soldier' && side * m.vx > 0) {
        for (const o of mobs) {
          if (o === m || o.dead || o.kind !== m.kind || o.dir !== side) continue;
          const ahead = (o.x - m.x) * side;
          if (ahead > 0 && ahead < (m.w + o.w) * 0.42) m.vx = side * Math.max(0, Math.min(side * m.vx, side * o.vx));
        }
      }
      // 命中冲量在本步自主行走决策之后叠加。沿用同一条坡面、墙体和车辆碰撞路径。
      if (m.knockSpeed) {
        m.vx += m.knockSpeed;
        m.knockSpeed *= Math.exp(-9 * dt);
        if (Math.abs(m.knockSpeed) < 1) m.knockSpeed = 0;
      }
      const old = m.x, queued = !m.vx;
      move(m, dt);
      // 久困于高墙或滞留远端的队伍从原路撤出，只在画幅以外回收，不在视野中凭空消失。
      if (m.edge && !m.airborne) {
        m.stuck = walking && Math.abs(old - m.x) < 0.01 ? (m.stuck || 0) + dt : 0;
        const outside = m.x + m.w < B.cam.x || m.x - m.w > B.cam.x + B.cam.w;
        if (m.stuck > 3 && !contact && (!queued || outside)) m.withdraw = true;
        if ((age > 22 || m.withdraw) && outside) m.dead = true;
      }
    }

    // 固定步先走场景机关和脚本，再为火控采集本帧位置。静场不新生炮弹、布雷或伴生兵。
    function step(dt) {
      for (const s of B.allies) s.mobBox = bounds(s);
      for (const s of B.enemies) if (!s.dead) s.mobBox = bounds(s);
      const quiet = !!B.gauntlet?.quiet;
      if (!quiet) escorts();
      const n = mobs.length;
      for (let i = 0; i < n; i++) if (!mobs[i].dead) advance(mobs[i], dt, quiet);
      indexed = false;
      ordnance(dt);
      compact(mobs);
    }

    // 数值越小越先处理，同档再比较实际距离。尾炮优先截住已经绕后的自爆单位。
    function targetPriority(kind, pot, danger, mount) {
      if (pot) return -2;
      if (kind === 'gyro_drone') return 0;
      if (kind === 'paratroop_pod') return 1;
      if (danger) return mount < 0 ? 0 : 2;
      if (kind === 'sapper_hound' || kind === 'crawler') return 4;
      return 5;
    }

    // 警戒索敌与主炮自动选敌共用方向和射程。近身引信优先于绕后敌车，普通步兵让位给反向战车。
    function aim(s, w, mode) {
      if (s.side !== 'p') return null;
      // 哨戒分工看安装位置，目标是否在射界内则看炮口在世界中指向哪边。
      const mount = SA.V.facingOf(w.cell);
      const direction = s.facing * mount;
      const guard = mode !== 'main';
      const mechanical = mode === 'mechanical';
      const [x, y] = api.muzzle(s, w);
      const range = Math.min(api.alertRange(s, w) || 1500, mechanical ? 514 : 1800);
      let best, score = Infinity;
      for (const m of mobs) {
        if (m.dead || m.falling || direction * (m.x - x) < 1 || Math.abs(m.x - x) > range) continue;
        if (m.airborne && !w.antiAir || m.kind === 'supply_cart' && (guard || Math.abs(m.x - x) > 138)) continue;
        if (guard && mount > 0 && (!w.antiAir || !m.airborne && Math.abs(m.x - x) > 285)) continue;
        const t = limit(Math.abs(m.x - x) / w.m.v, 0, 1);
        const pot = m.kind === 'cauldron' && w.m.indirect;
        let px = m.x + m.vx * t, py = m.y - m.h * 0.55 + m.vy * t;
        if (m.kind === 'cauldron' && !pot) py = m.y - m.h * 0.82;
        if (pot) {
          // 由实际装药、炮口与重力算下降时刻。封顶场减装药，不能使用固定的前置秒数。
          const mouth = m.x + Math.sin(m.angle) * (m.h - 7 * m.zoom);
          py = m.y - Math.cos(m.angle) * (m.h - 7 * m.zoom);
          const shot = api.launch(s, w, api.aimAngle(s, w, mouth, py).a, 0);
          const disc = shot.vy * shot.vy + 2 * shot.g * (py - shot.y);
          if (disc < 0) continue;
          px = mouth + m.vx * (Math.sqrt(disc) - shot.vy) / shot.g;
        }
        const d = Math.hypot(px - x, py - y);
        if (d > range || direction * (px - x) < 0) continue;
        const danger = m.kind === 'flank_spider' || m.kind === 'barrel';
        const weight = targetPriority(m.kind, pot, danger, mount);
        const rank = weight * 2000 + d;
        if (rank >= score) continue;
        const a = api.aimAngle(s, w, px, py, m.airborne);
        if (!a.reach || a.behind || a.over) continue;
        best = [px, py];
        best.air = m.airborne;
        best.mob = m;
        best.urgent = danger || m.airborne;
        score = rank;
      }
      return best || null;
    }
    return { spawn, attach, step, cauldronRoom, alignCauldrons, trace, strike, impact, blast, aim };
  }

  return { create, types };
})();
