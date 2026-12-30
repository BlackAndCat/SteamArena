// 荣誉突围和商业压力赛。图纸、车辆和波次属于签位，计时、警戒方向与损坏的场地只属于当前战局。
// 此模块没有 DOM、声音或绘制依赖。镜头和事件只读取本帧的事实，不消耗战斗随机数。
window.SA = window.SA || {};
SA.Gauntlet = (() => {
  const config = SA.RULES.league.gauntlet;
  const fields = config.fields;
  const byField = id => fields.find(row => row.field === id);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // 在开签时从现行战役读取实车，固定整张票的装配。此后仅复制战斗副本，不改关卡车或玩家库存。
  function opponent(number) {
    for (const [ci, chapter] of SA.CAMPAIGN.entries()) {
      const si = chapter.stages.findIndex(st => st.challenge.number === number);
      if (si < 0) continue;
      const st = SA.Camp.stage(ci, si);
      return { number, name: st.name, vehicle: st.vehicle, style: st.style, tactic: st.challenge.tactic };
    }
    throw Error('突围签位找不到战役车辆 ' + number);
  }

  // 普通场一辆先锋、一辆压轴。压力赛入场方向和车型随签位锁定，重试不得再次抽取。
  function plan(field, stars = 0, lineup) {
    const row = byField(field);
    const order = stars === 1 ? [row.final] : stars === 3
      ? [row.vanguard === 5 ? 7 : 5, row.vanguard, row.final] : [row.vanguard, row.final];
    const vehicles = (lineup || order).map(opponent);
    return { field, tier: row.tier, difficulty: row.difficulty, stars, vehicles };
  }

  function init(b, ticket, api) {
    const row = byField(ticket.field), g = b.gauntlet;
    if (!row || row.field !== b.ter.id || !ticket.vehicles.length) throw Error('突围图纸与签位不符');
    const { left, right } = b.bounds;
    const start = left + 420;
    api.place(b.p, start);
    if (b.wingman) {
      const wing = api.bounds(b.wingman);
      api.place(b.wingman, api.bounds(b.p).left - 32 - (wing.right - wing.left) / 2);
    }
    Object.assign(g, { row, ticket, act: 0, wave: 0, since: 0, limit: config.limit,
      start, end: right - 360, progress: 0, front: left, nextFall: 11, warning: 0 });
    if (row.crises.includes('fracture')) {
      g.panels = b.ter.damage.posts.filter(p => ['rotten', 'glass', 'ice'].includes(p.kind)).sort((a, b) => a.x - b.x);
    }
    if (row.crises.includes('flood')) {
      const water = b.ter.works.water;
      // 入口高堤与低渠分别蓄水。不能把高堤的水面整块平移进低渠，导致刚进场的车直接没顶。
      const lip = b.ter.points.find(p => p.y > api.groundAt(left) + 1);
      g.inlet = water.add({ l: 0, r: 0, level: 0 });
      g.inlet.x0 = g.inlet.x1 = left;
      g.inlet.y = api.groundAt(left);
      g.water = water.add({ l: 0, r: 0, level: 0 });
      g.water.x0 = g.water.x1 = lip.x - 48;
      g.datum = g.water.y;
    }
    waves(b, api);
  }

  // 波次使用相对幕首的秒数、兵种、数量、来向。空气中的吊舱和扑翼机仍由杂兵模块裁剪净空。
  function waves(b, api) {
    const g = b.gauntlet, list = g.row.waves[g.act], p = api.bounds(b.p);
    while (g.wave < list.length && b.t - g.since >= list[g.wave][0]) {
      const [, kind, count = 1, side] = list[g.wave++];
      const left = side === 'left', pod = kind === 'paratroop_pod';
      const distance = pod ? 160 : kind === 'supply_cart' ? 165 : left ? 492 : 460;
      for (let i = 0; i < count; i++) {
        const dx = distance + i * (kind === 'soldier' ? 33 : 58);
        api.spawnMob({ kind, spawnSide: side, x: left ? p.left - dx : p.right + dx });
      }
    }
  }

  // 入场时使用车队真实外沿，避免僚机已经冲到主车前方时与其重叠。满速冲到右止挡会改从后方追入。
  function deploy(b, api, row, boss, flank = false) {
    const g = b.gauntlet, stars = g.ticket.stars, scale = g.ticket.difficulty;
    const allies = b.allies.filter(s => !s.dead).map(api.bounds);
    const occupied = allies.concat(b.enemies.filter(s => !s.dead).map(api.bounds));
    const left = Math.min(...allies.map(v => v.left)), right = Math.max(...allies.map(v => v.right));
    const anchor = g.start + (g.end - g.start) * (boss ? 0.86 : 0.48);
    // 整车静置要能托住底盘。满速贴着止挡、前方淹没或被另一辆入场车占用时，改从另一边驶入。
    let lo = Infinity, hi = -Infinity, height = 0;
    SA.V.each(row.vehicle, (cell, r, c) => {
      lo = Math.min(lo, c);
      hi = Math.max(hi, c + SA.fp(cell.id).w);
      height = Math.max(height, (SA.K.ROWS - r) * SA.K.CELL);
    });
    const half = (hi - lo) * SA.K.CELL / 2, roof = b.ter.vault;
    function road(rear) {
      const min = rear ? b.bounds.left + half + 4 : right + half + 28;
      const max = rear ? left - half - 28 : b.bounds.right - half - 4;
      if (max < min) return null;
      // 低顶区不能隔着两道石喉架炮。把来车放在相邻洞厅内，保留原有车高和弹道的净空限制。
      const goal = clamp(rear ? left - 510 : clamp(anchor, right + 480, right + (roof ? 620 : 920)), min, max);
      let best = null, distance = Infinity;
      for (let u = min; u <= max; u += 12) {
        if (Math.abs(u - goal) >= distance) continue;
        if (occupied.some(v => v.right + 28 > u - half && v.left - 28 < u + half)) continue;
        const y = api.groundAt(u);
        if (b.ter.solids.some(p => p.x1 > u - half && p.x0 < u + half && p.y1 > y - height && p.y0 < y)) continue;
        // 折线最低处可能在两端之间。只看车头、车尾会把炮塔塞进吊石内。
        if (roof && (y + Math.min(roof.at(u - half), roof.at(u + half)) < height ||
            roof.points.some(p => Math.abs(p.x - u) < half && y + p.y < height))) continue;
        if (b.ter.damage?.posts.some(p => p.reach && Math.abs(u - p.x) < p.reach + half && (p.kind === 'ice' || !p.hp))) continue;
        if ([u - half, u, u + half].some(xx => b.ter.works.water.depth(xx) > 36 || Math.abs(api.groundAt(xx) - y) > 49)) continue;
        best = { x: u, rear }; distance = Math.abs(u - goal);
      }
      return best;
    }
    const place = road(flank) || road(!flank);
    if (!place) return false;
    const { x, rear } = place;
    const escortSpawns = [{ kind: g.row.escort, at: 3, every: boss ? 9 : 10, limit: 4 }];
    if (boss) escortSpawns.push({ kind: 'supply_cart', hpBelow: 0.55 });
    // 重装冠军的实装总耐久相差数倍。按本幕可承受的总装甲量封顶，保留各格相对强弱与原车构型。
    let hp = 0;
    SA.V.each(row.vehicle, c => { hp += SA.V.maxHp(c, row.vehicle); });
    const armor = Math.min(boss ? 0.53 : 0.56, (boss ? 1050 + 55 * g.row.tier : 510) / hp);
    const s = api.spawnEnemy({ ...row, boss, x, spawnSide: rear ? 'left' : 'right', escortSpawns,
      aim: 0.58 + g.row.tier * 0.035, hpMul: armor * scale * (1 + stars * 0.05),
      statMultipliers: { damage: (boss ? 0.38 : 0.36) * scale * (1 + stars * 0.04) } });
    api.emit('gauntlet', { action: 'arrive', x: s.pivX, y: api.groundAt(s.pivX), boss, rear, unit: s.unitId });
    return true;
  }

  // 承重板先传三次脆响，最后交给原有断裂、塌落和回填规则。炮火提前打穿时跳过该板的余下预警。
  function crack(b, api, g) {
    for (const p of g.panels) {
      if (!p.hp || p.x > g.front + 115) continue;
      p.crackAt ??= b.t;
      const elapsed = b.t - p.crackAt;
      if (elapsed >= 1.5) SA.TerrainDamage.fracture(b.ter, p, p.hp);
      else {
        const stage = Math.floor(elapsed / 0.5) + 1;
        if (p.cracks === stage) continue;
        p.cracks = stage;
        api.emit('terrainDamage', { action: 'strain', kind: p.kind, stage, strain: stage / 3, load: p.load,
          limit: p.tons, x: p.x, y: api.groundAt(p.x), width: p.reach });
      }
    }
  }

  // 浸水按模块实盒判定。轮足阻力、淹没和水花由同一个水体处理，离水后锅炉沿用水炮的复燃计时。
  function inundate(b, api, g, dt) {
    const water = g.water, works = b.ter.works;
    g.inlet.x1 = Math.min(water.x0, g.front);
    g.inlet.y = api.groundAt(b.bounds.left) - clamp((b.t - 8) * 1.65, 0, 66);
    water.x1 = Math.max(water.x0, g.front);
    water.y = g.datum - clamp((b.t - 9) * 0.68, 0, 60);
    if (works.flood) for (const site of works.flood.sites) {
      if (!site.piece && site.broken == null && site.x <= g.front + 24)
        works.flood.burst(site.x, site.y, SA.MODULES.cannon_heavy);
    }
    for (const s of [...b.allies, ...b.enemies]) {
      if (s.dead || api.bounds(s).left > g.front) continue;
      let changed = false;
      SA.V.each(s.v, (cell, r, c, layer) => {
        if (!SA.V.alive(cell) || !SA.MODULES[cell.id].supply) return;
        const box = api.modBox(s, r, c, cell.id);
        const pool = box.x0 < water.x0 ? g.inlet : water;
        if (box.x0 >= pool.x1 || box.y1 - 5 <= pool.y) return;
        if (!cell.quench) changed = true;
        cell.quench = Math.max(cell.quench || 0, 1.2);
        api.damage(s, { layer, r, c, source: 'terrain' }, 4 * dt);
      });
      if (changed) api.refresh(s);
    }
  }

  // 危机追的是路程，不跟踪某一发炮的目标。撤退能回到已经漫水或断裂的区域，不能倒车重置场景。
  function crisis(b, api, g, dt) {
    const { left } = b.bounds, works = b.ter.works;
    const advance = clamp((b.t - 6 - (g.act === 2 ? config.quiet : 0)) / 97, 0, 1);
    g.front = left + (g.end - left) * advance;
    if (g.panels) crack(b, api, g);
    if (g.water) inundate(b, api, g, dt);
    if (g.row.crises.includes('smoke')) {
      for (const s of [...b.allies, ...b.enemies]) {
        if (s.dead) continue;
        const box = api.bounds(s), amount = clamp((g.front - box.left) / (box.right - box.left), 0, 1);
        if (amount) api.heat(s, dt * 8 * amount);
      }
      for (const m of b.mobs) if (m.x < g.front) b.mobSystem.strike(m, 7 * dt, 'heat');
    }
    if (g.row.crises.includes('barrage') && b.t >= g.nextFall) {
      const x = clamp(g.front + 625, g.start, g.end);
      g.nextFall = b.t + (g.act === 2 ? 4.5 : 6.5);
      const kind = g.row.field === 'crystal' ? 'glass' : g.row.field === 'dover' ? 'chalk' : 'basalt';
      const y = b.ter.vault ? -b.ter.vault.at(x) + 24 : api.groundAt(x) - 415;
      works.drop(kind, x, y, kind === 'glass' ? 13 : 34, kind === 'glass' ? 4 : 15, 0.9);
    }
  }

  // 路程只记到达过的最远点。时间上界保证停车也会遇敌，不提供自动胜利。主车失能和同帧互杀由战斗统一结算。
  function step(b, dt, api) {
    const g = b.gauntlet, cars = g.ticket.vehicles;
    const front = Math.max(...b.allies.filter(s => !s.dead).map(s => api.bounds(s).right));
    g.progress = Math.max(g.progress, clamp((front - g.start) / (g.end - g.start), 0, 1));
    const due = phase => b.t >= phase.latest || b.t >= phase.at && g.progress >= phase.progress;
    if (g.act === 0 && due(config.vanguard)) {
      g.act = 1; g.since = b.t; g.wave = 0;
      // 双车签分两幕进场，三车压力签保留整支车队，静场之后同时从两侧夹击。
      if (cars.length === 2) g.arrivals = [{ car: cars[0], boss: false }];
    }
    if (g.act === 1 && !g.quiet && due(config.final) && !g.arrivals?.length && g.wave === g.row.waves[1].length && b.enemies.every(s => s.dead)) {
      g.quiet = true; g.clearAt = b.t;
      api.emit('gauntlet', { action: 'quiet', x: b.p.pivX });
    }
    if (g.quiet && b.t - g.clearAt >= config.quiet) {
      g.act = 2; g.since = b.t; g.wave = 0; g.quiet = false;
      api.emit('gauntlet', { action: 'whistle', x: b.p.pivX });
      g.arrivals = [{ car: cars.at(-1), boss: true }];
      if (cars.length === 3) g.arrivals.push({ car: cars[0], flank: true }, { car: cars[1] });
    }
    // 退路被车队和机关同时占满时保留原签，等待真实空位。没有落位的车不能算已被击毁。
    if (g.arrivals?.length && b.t >= (g.tryAt || 0)) {
      g.arrivals = g.arrivals.filter(q => !deploy(b, api, q.car, !!q.boss, !!q.flank));
      g.tryAt = b.t + 0.4;
      if (g.act === 2 && !g.arrivals.length) g.pending = false;
    }
    if (!g.quiet) {
      crisis(b, api, g, dt);
      waves(b, api);
    }
    const tail = api.bounds(b.p).left;
    const danger = entity => !entity.dead && !entity.falling && entity.x < tail && entity.x > tail - 610;
    const rear = b.mobs.some(danger) || b.enemies.some(s => !s.dead && s.pivX < tail && s.pivX > tail - 850);
    g.warning = clamp(g.warning + dt * (rear ? 4 : -2), 0, 1);
  }

  // 车队只读真实承重板与追击前沿。驶上薄冰后不在桥心驻停交火，重炮在过河前也不向自己要走的冰面开坑。
  // 越过危机的指令只给 AI，玩家仍能主动倒车，实际吨位、弹坑和炉渣损伤照常生效。
  function steer(b, s) {
    const g = b.gauntlet, box = b.bridge.bounds(s);
    if (g.panels?.length && g.panels[0].kind === 'ice') {
      const start = g.panels[0].x0, end = g.panels.at(-1).x1;
      if (box.left < end + 96 && box.right > start - 650) {
        s.dir = 1;
        const gun = s.weapons.find(w => !w.blocked && SA.V.groupKey(w.cell) === s.sel);
        if (gun?.m.proj === 'shell') s.fireHeld = false;
      }
    }
    // 追击危机临近时先驶离，防止 AI 在已起火的车顶反复后退寻找常规单挑间距。
    if (g.row.crises.length && box.left < g.front + 260 && g.front < g.end - 200) {
      // 护背和殿后位跟在主车外沿后方。热墙追到车尾时也不能把整台僚机塞进主车。
      if (!s.wingMode || s.wingMode === 'rush' || box.right + 12 < b.bridge.bounds(b.p).left) s.dir = 1;
    }
    // 低渠要优先听汽笛躲高潮，不因后方追击强行压进水里。
    if (g.water) b.ter.works.water.steer(s);
  }

  // 仅在推进战使用队形构图。阵亡车辆留在路上，不能把后半场的镜头一直钉在先锋残骸上。
  function camera(b, frame) {
    const g = b.gauntlet, p = b.p.pivX;
    let left = p - 235 - 320 * g.warning, right = p + 515;
    for (const s of [...b.allies, ...b.enemies]) if (!s.dead) {
      const box = b.bridge.bounds(s);
      left = Math.min(left, box.left - 115); right = Math.max(right, box.right + 115);
    }
    const z = Math.min(frame.width / (right - left), 1.36, frame.zoom);
    return { center: (left + right) / 2, zoom: z * (g.quiet ? 0.83 : 1) };
  }

  return { fields, byField, plan, init, step, steer, camera };
})();
