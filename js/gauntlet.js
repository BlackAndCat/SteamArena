// 荣誉突围和商业压力赛。图纸、车辆和波次属于签位，计时、警戒方向与损坏的场地只属于当前战局。
// 此模块没有 DOM、声音或绘制依赖。镜头和事件只读取本帧的事实，不消耗战斗随机数。
window.SA = window.SA || {};
SA.Gauntlet = (() => {
  // 只依赖本次交付的规则表。作者试验场也能运行波次，不必为此初始化存档服务。
  const config = SA.Config.get('rules').league.gauntlet;
  const fields = config.fields;
  const byField = id => fields.find(row => row.field === id);
  // 扩展只凭本次创建的签位对象生效，读档中的同名属性不能修改原版调度。
  const customWaves = new WeakMap();
  function customPlan(field, opponent, wave) {
    const rules = byField(field);
    const ticket = {
      field,
      tier: rules.tier,
      difficulty: rules.difficulty,
      stars: 0,
      vehicles: [opponent],
    };
    customWaves.set(ticket, wave);
    return ticket;
  }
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
    const field = byField(ticket.field);
    const g = b.gauntlet;
    // 自定义签位只替换本场的兵种与三段预算。危机、计时、补给、随机抽样仍走相同调度。
    const wave = customWaves.get(ticket);
    const row = wave && field ? { ...field, troop: wave.troop, support: wave.support } : field;
    if (!row || row.field !== b.ter.id || !ticket.vehicles.length) throw Error('突围图纸与签位不符');
    const { left, right } = b.bounds;
    const start = left + 420;
    api.place(b.p, start);
    if (b.wingman) {
      const wing = api.bounds(b.wingman);
      api.place(b.wingman, api.bounds(b.p).left - 32 - (wing.right - wing.left) / 2);
    }
    Object.assign(g, { row, ticket, act: 0, nextPack: 0.55, nextSupply: 13 + api.random() * 5, limit: config.limit,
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
    // 首批等镜头跟到车队再发，避免把建场时的默认画幅当成首帧。
    g.support = Object.entries(row.support);
    g.weight = g.support.reduce((sum, pair) => sum + pair[1], 0);
    g.rank = clamp(row.tier - 1 + Math.max(0, ticket.stars - 1), 0, 5);
    g.horde = wave?.phases || config.horde;
    g.budget = g.horde[0].budget;
  }

  // 每张地图沿用自己的主力与支援兵种。高档另有低空和绕后小队，封闭通管与溶洞不从岩顶空降。
  function reinforcement(g, random) {
    if (g.rank >= 2 && random() < 0.13 * g.rank) {
      if (g.row.field !== 'karst' && g.row.field !== 'channel' && random() < 0.6)
        return random() < 0.55 ? 'gyro_drone' : 'paratroop_pod';
      return random() < 0.5 ? 'sapper_hound' : 'flank_spider';
    }
    let r = random() * g.weight;
    for (const [kind, weight] of g.support) if ((r -= weight) < 0) return kind;
  }

  // 只存正在入场的一簇，不排未来波表。车队推进立即提档，停车时先锋和压轴仍会带来下一轮攻势。
  // 固定步、路程和在场实体决定补位，绝不把帧耗、绘制回调或声音并发计入压力。
  function waves(b, api) {
    const g = b.gauntlet;
    const random = api.random;
    const stages = g.horde;
    const phase = Math.max(g.act, g.progress >= stages[2].progress ? 2 : g.progress >= stages[1].progress ? 1 : 0);
    const stage = stages[phase], rank = g.rank;
    if (phase !== g.phase) {
      g.phase = phase;
      g.nextPack = Math.min(g.nextPack, b.t + 0.55);
    }
    if (b.t < g.nextPack) return;
    // 多辆精英、在飞的雷弹和地雷也占预算。打空前一排以后可在短间隔内再次补满。
    const load = b.enemies.reduce((n, s) => n + (s.dead ? 0 : 1), 0) + Math.floor((b.mobShots.length + b.mobMines.length) / 6);
    g.budget = Math.round(stage.budget + rank * (phase || 0.5) + g.progress * 3 - load);
    if (b.mobs.length >= g.budget) { g.nextPack = b.t + 0.24; return; }
    if (!g.pack) {
      const [lo, hi] = stage.pack, count = lo + Math.floor(random() * (hi - lo + 1));
      const flank = phase && random() < 0.07 + 0.05 * rank;
      g.pack = { left: count, flank, troop: flank ? 'flank_spider' : random() < 0.6 ? 'soldier' : g.row.troop };
    }
    const q = g.pack;
    let kind = q.troop;
    if (b.t >= g.nextSupply) kind = 'supply_cart';
    else if (phase && (q.left === 1 || random() < 0.13 + 0.04 * rank)) kind = reinforcement(g, random);
    // 首次上冰前先派爬车，避免正面首轮滚桶必在车轮下炸穿必经冰皮。过岸后仍按原池抽桶。
    if (kind === 'barrel' && g.panels?.[0]?.kind === 'ice' && api.bounds(b.p).left < g.panels.at(-1).x1)
      kind = 'crawler';
    // 厚甲与自爆单位是队形中的压力点，不能挤满道路或替代整群步兵。
    const cap = kind === 'cauldron' || kind === 'mortar_cart' ? 1 :
      kind === 'barrel' || kind === 'flank_spider' || kind === 'steam_imp' ? 2 + phase : 0;
    if (cap && b.mobs.filter(m => m.kind === kind).length >= cap) kind = 'soldier';
    // 前方被整车堵住时把独立补给改由后方送进来，避免整场都藏在压轴车后。
    const rear = kind === 'supply_cart' ? b.enemies.some(s => !s.dead && s.pivX > b.p.pivX)
      : q.flank || (kind === 'sapper_hound' || kind === 'flank_spider') && random() < 0.62;
    // 一侧被涨水或实体封死时再试另一侧。两侧都不通就把名额让给下一小队，避免补给堵住整轮增援。
    const m = api.spawnMob({ kind, edge: true, spawnSide: rear ? 'left' : 'right' }) ||
      api.spawnMob({ kind, edge: true, spawnSide: rear ? 'right' : 'left' });
    if (kind === 'supply_cart') g.nextSupply = b.t + (m ? 12 + random() * 6 : 1.5);
    if (--q.left) g.nextPack = b.t + 0.07 + random() * (phase === 2 ? 0.14 : 0.29);
    else {
      g.pack = null;
      const [min, max] = stage.gap;
      // 连续短促的波峰间偶尔拉开半拍。晚期即使喘息也不等前浪清零。
      const gap = (min + random() * (max - min)) * (random() < 0.24 ? 1.32 : 0.84);
      g.nextPack = b.t + gap / (g.ticket.difficulty + 0.055 * rank + 0.12 * g.progress);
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
      hi = Math.max(hi, c + SA.fp(cell).w);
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
        const box = api.modBox(s, r, c, cell);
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
    const front = b.p.pivX;
    g.progress = Math.max(g.progress, clamp((front - g.start) / (g.end - g.start), 0, 1));
    const due = phase => b.t >= phase.latest || b.t >= phase.at && g.progress >= phase.progress;
    if (g.act === 0 && due(config.vanguard)) {
      g.act = 1;
      // 双车签分两幕进场，三车压力签保留整支车队，静场之后同时从两侧夹击。
      if (cars.length === 2) g.arrivals = [{ car: cars[0], boss: false }];
    }
    if (g.act === 1 && !g.quiet && due(config.final) && !g.arrivals?.length && b.enemies.every(s => s.dead)) {
      g.quiet = true; g.clearAt = b.t; g.pack = null;
      api.emit('gauntlet', { action: 'quiet', x: b.p.pivX });
    }
    if (g.quiet && b.t - g.clearAt >= config.quiet) {
      g.act = 2; g.quiet = false; g.nextPack = b.t;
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
    let left = p - 235 - 320 * g.warning, right = p + 515, last = p;
    for (const s of [...b.allies, ...b.enemies]) if (!s.dead) {
      const box = b.bridge.bounds(s);
      last = Math.max(last, box.right);
      left = Math.min(left, box.left - 115); right = Math.max(right, box.right + 115);
    }
    const zoom = Math.min(frame.width / (right - left), 1.36, frame.zoom) * (g.quiet ? 0.83 : 1);
    // 接近终点时优先利用车后的空地，给右岸留一小段屏外引道。不能为刷兵裁掉已入场的车辆。
    const half = frame.width / (2 * zoom);
    return { center: Math.min((left + right) / 2, Math.max(last + 90, b.bounds.right - 215) - half), zoom };
  }

  return { fields, byField, plan, customPlan, init, step, steer, camera };
})();
