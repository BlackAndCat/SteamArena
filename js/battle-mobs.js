// 突围战轻型单位。规则始终以世界像素、秒、摄氏度为接口，所有推进都在战斗固定步中完成。
// 车辆仍使用完整的模块和悬挂。杂兵只保留朝向、地面切线与一个局部矩形，不能参与车辆阵营判胜。
window.SA = window.SA || {};
SA.BattleMobs = (() => {
  // 宽、高、耐久、装甲、每秒行程、单次伤害、攻击间隔。炮手与掷弹兵共享弹丸积分。
  const types = {
    soldier:       [16, 27, 4, 0, 30, 2.1, 2.3],
    barrel:        [25, 26, 4, 0, 92, 14, 0],
    sentry:        [37, 27, 10, 2, 16, 5.2, 2.8],
    crawler:       [31, 19, 5, 0, 73, 2.6, 0.8],
    mortar_cart:   [36, 31, 8, 1, 21, 7, 3.8],
    steam_imp:     [20, 29, 5, 0, 57, 0.7, 0.24],
    supply_cart:   [42, 32, 7, 0, 54, 0, 0],
    flank_spider:  [26, 20, 4, 0, 136, 22, 0],
    cauldron:      [62, 58, 85, 12, 23, 6, 1.9],
    gyro_drone:    [43, 25, 7, 0, 92, 7, 2.8],
    paratroop_pod: [40, 60, 5, 0, 35, 0, 0],
    sapper_hound:  [34, 20, 5, 0, 115, 12, 2.5],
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
    const left = B.bounds?.left ?? 0, right = B.bounds?.right ?? ter.len;
    let serial = 0;
    const mid = s => (s.mobBox.left + s.mobBox.right) * 0.5;
    const notice = (m, action, data = {}) => emit('mob', {
      action, kind: m.kind, id: m.id, x: m.x, y: m.y, dir: m.dir, source: m.source, escortOwner: m.escortOwner, ...data,
    });

    // 取道路切线而非相邻两帧位移。静止的大锅与倒退的推车在斜坡上也有相同的顶口法线。
    function settle(m) {
      const w = m.w * 0.4, a = groundAt(m.x - w), b = groundAt(m.x + w);
      m.angle = Math.atan2(b - a, 2 * w);
      m.y = Math.min(groundAt(m.x), (a + b) * 0.5);
    }
    // 玻璃、桥腹和溶洞按图纸给出的实体裁切空降高度。禁在闸门、承重体或车内生成。
    function ceiling(m) {
      let y = ter.vault ? -ter.vault.at(m.x) : -Infinity;
      for (const p of ter.solids || []) if (p.x0 <= m.x + m.w / 2 && p.x1 >= m.x - m.w / 2 && p.y1 < groundAt(m.x) - 60)
        y = Math.max(y, p.y1);
      for (const p of ter.roofs || []) if (p.x0 <= m.x && p.x1 >= m.x) y = Math.max(y, p.y);
      return y + m.h + 3;
    }
    const touches = (m, p) => m.x + m.w / 2 > p.x0 && m.x - m.w / 2 < p.x1 && m.y > p.y0 && m.y - m.h < p.y1;
    function spawn(spec) {
      const type = types[spec.kind];
      if (!Object.hasOwn(types, spec.kind) || mobs.length >= 80 || B.gauntlet?.quiet) return null;
      const [w, h, hp, armor, speed, power, cycle] = type;
      const tier = Number(spec.tier ?? opts.tier ?? 0), stars = Number(spec.stars ?? opts.stars ?? 0);
      const scale = limit((1 + Math.max(0, tier) * 0.055 + Math.max(0, stars - 1) * 0.08) *
        (spec.difficulty ?? opts.difficulty ?? 1), 0.55, 2.5);
      if (!Number.isFinite(scale)) return null;
      const side = spec.spawnSide || (air(spec.kind) ? 'air' : 'right'), dir = side === 'left' ? 1 : -1;
      const base = bounds(B.p), x = spec.x ?? (dir > 0 ? base.left - 420 : base.right + 520);
      if (!Number.isFinite(x) || spec.y != null && !Number.isFinite(spec.y)) return null;
      const m = { id: ++serial, kind: spec.kind, spawnSide: side, dir, w, h, x: limit(x, left + w / 2, right - w / 2),
        y: 0, angle: 0, vx: 0, vy: 0, hp: hp * scale, max: hp * scale, armor: armor * scale, speed: speed * Math.sqrt(scale),
        power: power * scale, cycle, airborne: air(spec.kind) || side === 'air', born: B.t, ready: B.t + (spec.delay ?? 0.7),
        source: spec.source || 'wave', escortOwner: spec.escortOwner ?? null, scale, payload: spec.payload };
      // 只在出生瞬间搜索最近的空隙，运动中由实体拦停。掩体后的炮手不会跨墙瞬移。
      for (let i = 0; i < 33; i++) {
        const offset = i % 2 ? -dir * Math.ceil(i / 2) * 12 : dir * i / 2 * 12;
        m.x = limit(x + offset, left + w / 2, right - w / 2);
        settle(m);
        if (m.airborne) {
          const floor = m.y;
          m.y = Math.max(ceiling(m), Math.min(floor - 4, spec.y ?? floor - (m.kind === 'gyro_drone' ? 174 : 315)));
          m.angle = 0;
          if (m.y >= floor - 3) continue;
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
          const x = spec.spawnSide === 'left' ? bounds(B.p).left - (spec.distance ?? 395)
            : side === 'left' ? b.right + (spec.distance ?? 52) : b.left - (spec.distance ?? 52);
          for (let i = 0; i < (spec.count || 1); i++)
            spawn({ ...spec, x: x - i * (spec.spacing || 40), escortOwner: s.unitId, source: 'escort' });
          e.count++; e.next = spec.every > 0 ? B.t + spec.every : Infinity;
        }
      }
    }

    // 向受击点投影真实模块盒。地雷与爬车优先承重件，喷汽和炮弹取碰到的第一块外壳。
    function hurt(s, x, y, amount, under = false, part = null) {
      if (!s || s.dead) return;
      if (!part) {
        let best = Infinity;
        SA.V.each(s.v, (cell, r, c, layer) => {
          if (!SA.V.alive(cell) || cell.id === 'open_frame') return;
          const b = api.modBox(s, r, c, cell.id);
          const score = (x - limit(x, b.x0, b.x1)) ** 2 + (y - limit(y, b.y0, b.y1)) ** 2 +
            (under && SA.MODULES[cell.id].layer !== 'chassis' ? 100000 : 0);
          if (score < best) { best = score; part = { layer, r, c }; }
        });
      }
      if (part) stats.damage += damage(s, { ...part, source: 'mob' }, amount) || 0;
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
      const loss = top ? amount * 3 : hard ? Math.max(amount * 0.075, amount - m.armor) *
        (m.kind === 'cauldron' ? 0.19 : 1) : amount;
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
      notice(m, 'death', { cause, damage: loss, critical: top, group, facing, weapon: cell?.id, shooter: who?.unitId });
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
            hurt(s, m.x, m.y - 19, m.power * ratio);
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
          const lip = half - 6;
          t = Math.min(boxTime(u, v, dx, dy, radius, -half, -m.h, -lip, 0),
            boxTime(u, v, dx, dy, radius, lip, -m.h, half, 0),
            boxTime(u, v, dx, dy, radius, -half, -m.h + 14, half, 0));
          // 弹心必须落到锅唇下方的内腔。仅擦过开口平面的平射子弹会先撞对侧厚唇。
          const entry = (-m.h + 7 - v) / dy;
          if (Y > y && dy > 0 && entry >= 0 && entry <= 1 && entry < t && Math.abs(u + entry * dx) + radius < lip) {
            t = entry; rim = true;
          }
        } else t = boxTime(u, v, dx, dy, radius, -half, -m.h, half, 0);
        if (!Number.isFinite(t) || best && t >= best.t - 1e-8) continue;
        best = { t, x: x + (X - x) * t, y: y + (Y - y) * t, result: { mob: m, rim }, key: 'mob' };
      }
      return best;
    }
    function impact(sh, result) {
      if (result.mob) {
        const m = result.mob;
        strike(m, sh.dmg * (sh.from.statMultipliers?.damage || 1), result.rim ? 'rim' : 'bullet', sh);
        sh.from.events.hit++;
        emit('impact', { x: sh.x, y: sh.y, w: sh.weaponCell.id, p: true, big: sh.big, damage: sh.dmg, mobHit: true });
      }
      const splash = sh.weapon.splash;
      if (splash?.r && sh.from?.side === 'p' && !sh.contact?.inside)
        blast(sh.x, sh.y, splash.r, sh.dmg * (splash.k ?? 0.6), sh, result.mob);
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
          if (hit?.target) {
            hurt(hit.target, p.x, p.y, p.power, false, hit.result);
            if (p.kind === 'sentry') {
              hit.target.focus *= 0.3;
              for (const w of hit.target.weapons) if (w.cell.prime) delete w.cell.prime;
            }
          }
          if (p.size > 1) blast(p.x, p.y, 44, 6);
          emit('mob', { action: 'impact', kind: p.kind, x: p.x, y: p.y });
        }
      }
      compact(bombs);
      for (const p of mines) {
        p.dead = B.t >= p.until;
        if (p.dead || B.t < p.armed || B.gauntlet?.quiet) continue;
        for (const s of B.allies) {
          const b = s.mobBox;
          if (s.dead || p.x < b.left - 4 || p.x > b.right + 4 || s.airHeight > 12 || Math.abs(b.bottom - p.y) > 36) continue;
          hurt(s, p.x, p.y, p.power, true); p.dead = true;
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
            const add = Math.min(repair, Math.max(0, (cell.max || SA.V.maxHp(cell, s.v)) - cell.hp));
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
    function move(m, dt) {
      const old = m.x, floor = groundAt(old);
      m.x = limit(old + m.vx * dt, left + m.w / 2, right - m.w / 2);
      if (m.airborne) {
        m.y += m.vy * dt;
        if (!m.falling) m.y = Math.max(ceiling(m), m.y);
      } else {
        if (Math.abs(groundAt(m.x) - floor) > m.h * 0.65) m.x = old;
        settle(m);
      }
      // 地面随从不能钻进本队的精英车里喷汽或送水。被追上时沿原来所在的一侧让行，飞行单位从上方越过。
      if (!m.airborne && B.gauntlet) for (const e of B.enemies) {
        if (e.dead) continue;
        const box = e.mobBox;
        if (!box || m.x + m.w / 2 <= box.left || m.x - m.w / 2 >= box.right || m.y <= box.top || m.y - m.h >= box.bottom) continue;
        const edge = old < e.pivX ? box.left - m.w / 2 : box.right + m.w / 2;
        if (edge < left + m.w / 2 || edge > right - m.w / 2) { strike(m, Infinity, 'crush'); return; }
        m.x = edge; m.vx = e.vx; settle(m);
      }
      for (const p of ter.solids || []) {
        if (p.role === 'snare' || !touches(m, p)) continue;
        m.x = old; m.vx = 0;
        if (!m.airborne) settle(m);
        if (p.role === 'gate' && touches(m, p)) strike(m, 48 * dt, 'gate');
        if (m.airborne && m.y - m.h < p.y0) m.y = p.y0;
        break;
      }
      if (!m.falling) hazards(m, dt);
    }
    // 每兵只向最近存活友车行动。空降兵生成子单位时延至下一帧驱动，避免同帧无限递归。
    function advance(m, dt, quiet) {
      const age = B.t - m.born;
      if (m.falling) {
        m.vy += 600 * dt; m.angle += 4 * dt; move(m, dt);
        if (m.y >= groundAt(m.x) || age > 48) {
          m.dead = true; m.y = groundAt(m.x);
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
      const ready = !quiet && B.t >= m.ready, speed = m.speed;
      m.dir = side; m.vx = 0;
      if (m.airborne) {
        if (m.kind === 'gyro_drone') {
          const tx = mid(s) - (m.spawnSide === 'left' ? 1 : -1) * (93 + 68 * Math.sin(age * 1.65));
          m.vx = limit((tx - m.x) * 2.4, -speed, speed);
          const y = Math.min(groundAt(m.x) - 115, b.top - 94 + 25 * Math.sin(age * 2.25));
          m.vy = limit((y - m.y) * 2.6, -90, 90);
          if (ready && gap < 282) shoot(m, s, gap < 105 ? 'drop' : 'strafe');
        } else {
          m.vx = limit((works?.climate.wind || 0) * 0.08 + Math.sin(age * 2) * 13, -36, 36); m.vy = speed;
          if (m.y >= groundAt(m.x) - 1) {
            if (quiet) return;
            m.dead = true; notice(m, 'land');
            const n = random() < 0.5 ? 1 : 2;
            for (let i = 0; i < n; i++) spawn({ kind: m.kind === 'paratroop_pod' ? m.payload || (random() < 0.35 ? 'flank_spider' : 'soldier') : m.kind,
              x: m.x + (i ? 16 : -8), spawnSide: side > 0 ? 'left' : 'right', source: 'pod', difficulty: m.scale, tier: 0, stars: 0 });
            return;
          }
        }
      } else if (m.kind === 'cauldron') {
        if (contact) {
          // 铸铁锅挡住履带，只消解朝向锅身的速度，不拦截退车。
          if (s.vx * side < 0) s.vx = 0;
          if (distance < 0) api.shiftSide(s, -side * distance);
          if (ready) { hurt(s, m.x, m.y - 22, m.power, true); m.ready = B.t + m.cycle; }
        } else if (distance > 12) m.vx = side * speed;
      } else if (m.kind === 'flank_spider' || m.kind === 'barrel') {
        if (m.kind === 'barrel') {
          m.roll = limit((m.roll ?? side * speed) + (Math.sin(m.angle) * 475 + side * 40) * dt, -218, 218);
          m.vx = m.roll;
        } else m.vx = side * speed;
        if (!quiet && (contact || m.armed)) {
          if (m.kind === 'barrel') return strike(m, Infinity, 'detonate');
          if (!m.armed) { m.armed = B.t + 0.32; notice(m, 'warn'); }
          m.vx = 0;
          if (B.t >= m.armed) return strike(m, Infinity, 'detonate');
        }
      } else if (m.kind === 'crawler') {
        m.vx = side * speed;
        if (contact) {
          m.vx = s.vx;
          if (ready) { s.crawlUntil = B.t + 0.65; hurt(s, m.x, m.y, m.power, true); m.ready = B.t + m.cycle; }
          if (Math.abs(s.vx) > 62) return strike(m, Infinity, 'crush', { from: s });
        }
      } else if (contact) {
        return strike(m, Infinity, 'crush', { from: s });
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
        let leader = null;
        for (const e of B.enemies) if (!e.dead && (!leader || Math.abs(e.pivX - m.x) < Math.abs(leader.pivX - m.x))) leader = e;
        if (leader && m.escortOwner != null) {
          const box = leader.mobBox, edge = m.x < leader.pivX ? box.left - m.w / 2 : box.right + m.w / 2;
          if (Math.abs(edge - m.x) < 60) heat(leader, -dt * 0.7);
          m.vx = limit(edge - m.x, -speed, speed);
        }
      } else if (m.kind === 'steam_imp') {
        if (distance > 85) m.vx = side * speed;
        if (ready && distance < 115 && !api.blocked(m.x, m.y - 20, mid(s), b.bottom - 35)) {
          hurt(s, m.x, m.y - 29, m.power); heat(s, 1.25 * m.scale); m.ready = B.t + m.cycle;
          m.fired = B.t; notice(m, 'fire', { style: 'steamjet', tx: mid(s), ty: b.bottom - 35 });
        }
      } else {
        const lob = m.kind === 'mortar_cart', range = lob ? 690 : m.kind === 'sentry' ? 485 : 337;
        if (distance > range) m.vx = side * speed;
        if (ready && distance < range + 64) shoot(m, s, lob ? 'mortar' : m.kind);
      }
      move(m, dt);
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

    // 警戒索敌与主炮自动选敌共用方向和射程。近身引信优先于绕后敌车，普通步兵让位给反向战车。
    function aim(s, w, mode) {
      if (s.side !== 'p') return null;
      const face = SA.V.facingOf(w.cell), guard = mode !== 'main', mechanical = mode === 'mechanical';
      const [x, y] = api.muzzle(s, w), range = Math.min(w.m.range || 1500, mechanical ? 514 : 1800);
      let best, score = Infinity;
      for (const m of mobs) {
        if (m.dead || m.falling || face * (m.x - x) < 1 || Math.abs(m.x - x) > range) continue;
        if (m.airborne && !w.antiAir || m.kind === 'supply_cart' && (guard || Math.abs(m.x - x) > 138)) continue;
        if (guard && face > 0 && (!w.antiAir || !m.airborne && Math.abs(m.x - x) > 285)) continue;
        const t = limit(Math.abs(m.x - x) / w.m.v, 0, 1);
        const pot = m.kind === 'cauldron' && w.m.indirect;
        let px = m.x + m.vx * t, py = m.y - m.h * 0.55 + m.vy * t;
        if (m.kind === 'cauldron' && !pot) py = m.y - m.h * 0.82;
        if (pot) {
          // 由实际装药、炮口与重力算下降时刻。封顶场减装药，不能使用固定的前置秒数。
          const mouth = m.x + Math.sin(m.angle) * (m.h - 7);
          py = m.y - Math.cos(m.angle) * (m.h - 7);
          const shot = api.launch(s, w, api.aimAngle(s, w, mouth, py).a, 0);
          const disc = shot.vy * shot.vy + 2 * shot.g * (py - shot.y);
          if (disc < 0) continue;
          px = mouth + m.vx * (Math.sqrt(disc) - shot.vy) / shot.g;
        }
        const d = Math.hypot(px - x, py - y);
        if (d > range || face * (px - x) < 0) continue;
        const danger = m.kind === 'flank_spider' || m.kind === 'barrel';
        const weight = pot ? -2 : m.kind === 'gyro_drone' ? 0 : m.kind === 'paratroop_pod' ? 1 :
          danger ? (face < 0 ? 0 : 2) : m.kind === 'sapper_hound' || m.kind === 'crawler' ? 4 : 5;
        const rank = weight * 2000 + d;
        if (rank >= score) continue;
        const a = api.aimAngle(s, w, px, py, m.airborne);
        if (!a.reach || a.behind || a.over) continue;
        best = [px, py]; best.air = m.airborne; best.mob = m; best.urgent = danger || m.airborne; score = rank;
      }
      return best || null;
    }
    return { spawn, attach, step, trace, strike, impact, blast, aim };
  }

  return { create, types };
})();
