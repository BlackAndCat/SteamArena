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
    const order = [row.final];
    if (stars !== 1) order.unshift(row.vanguard);
    if (stars === 3) order.unshift(row.vanguard === 5 ? 7 : 5);
    const vehicles = (lineup || order).map(opponent);
    return { field, tier: row.tier, difficulty: row.difficulty, stars, vehicles };
  }

  // 只在签位副本上为坡肩、坡脚倒圆。用相邻直线的二次曲线截取过渡面，
  // 每段尽量留够一只脚掌的宽度，避免细碎折点让四足找不到完整的落脚面。
  function roundedRoad(def) {
    // 整座炉台、油罐和灯座都有平底。把与它们相邻的倒角收进坡道，不削平台两端。
    const profile = def.profile.map(([x, y]) => ({ x, y }));
    const road = profile.map((point, index) => {
      const previous = profile[index - 1];
      const next = profile[index + 1];
      if (!previous || !next || !def.stations || def.train) return point;
      const { x, y } = point;
      const platform = def.stations.some(station =>
        previous.y === y && station.x > previous.x && station.x < x ||
        next.y === y && station.x > x && station.x < next.x);
      if (!platform) return point;
      return { x: x + (previous.y === y ? 0.375 : -0.375), y, anchored: true };
    });
    const result = [road[0]];
    for (let index = 1; index < road.length - 1; index++) {
      const { x, y, anchored } = road[index];
      const previous = road[index - 1];
      const next = road[index + 1];
      const enter = (y - previous.y) / (x - previous.x);
      const leave = (next.y - y) / (next.x - x);
      // 跳动的车钩和两边的压板合成一组。升降台两端钢轨共线，不能移动端点。
      const coupler = def.train?.joints.some(u => Math.abs(u - x) <= 0.701);
      const span = Math.min(x - previous.x, next.x - x);
      if (coupler || enter === leave || def.lifts && span < def.liftBuffer) {
        if (x > result.at(-1).x + 1e-6) result.push(road[index]);
        continue;
      }
      // 窄脊至少留半宽的平面。煤斗紧邻车钩压板，过渡面直接从固定板缘开始。
      let radius = span < 1.5 ? span / 4 : Math.min(1.5, (span - 0.5) / 2);
      if (def.train && span < 0.5) radius = span;
      if (anchored) radius = 0.375;
      // 不把低廊的弧面延长到玻璃床内。每跨两端的承重横梁必须齐平。
      for (const bed of def.beds || []) {
        if (bed.kind !== 'glass') continue;
        radius = Math.min(radius, Math.abs(bed.l - x), Math.abs(bed.r - x));
      }
      const segments = Math.max(1, Math.floor(2 * radius / 0.5));
      for (let step = 0; step <= segments; step++) {
        const u = step / segments;
        const px = x + radius * (2 * u - 1);
        if (px <= result.at(-1).x + 1e-6) continue;
        const py = y + radius * (leave * u * u - enter * (1 - u) ** 2);
        result.push({ x: px, y: py });
      }
    }
    result.push(road.at(-1));
    return result.map(point => [point.x, point.y]);
  }

  // 每次开局由原图纸工厂新建，普通场、重赛和工作台看不到这些突围专用改动。
  function terrain(id) {
    const row = byField(id);
    if (!row) return id;
    const def = SA.TerrainFields[id]();
    def.gauntlet = true;
    def.surge = row.crises.includes('flood');
    if (def.id === 'dover') {
      // 保留两岸原始崖肩和坡脚的横距。倒圆后折点会增多，破坏层不能再按折点序号寻找受力点。
      const positions = def.profile.map(([x]) => x);
      def.chalkBanks = [
        { rim: positions[1], toe: positions[2] },
        { rim: positions.at(-2), toe: positions.at(-3) },
      ];
      for (const p of def.solids) if (p.kind === 'trunk') {
        p.kind = 'log';
        p.loose = true;
        p.h = p.w * 0.65;
        p.w = 0.94;
      }
    }
    if (!def.stairs) def.profile = roundedRoad(def);
    return def;
  }

  function init(b, ticket, api) {
    const field = byField(ticket.field);
    const g = b.gauntlet;
    // 自定义签位只替换本场的兵种与三段预算。危机、计时、补给、随机抽样仍走相同调度。
    const wave = customWaves.get(ticket);
    let row = wave && field ? { ...field, troop: wave.troop, support: wave.support } : field;
    if (!row || row.field !== b.ter.id || !ticket.vehicles.length) throw Error('突围图纸与签位不符');
    // 没有岸炮的长桥也没有追击炮火。调度与车手避险共读此副本，保留其余场地的原签位。
    if (b.ter.def.noBatteries) row = { ...row, crises: row.crises.filter(kind => kind !== 'barrage') };
    // 仅原版签位接入实车管路。自定义波次保持 v1 工坊的战斗合同，外部字段不能替换此判断。
    if (!customWaves.has(ticket)) b.circuit = SA.SteamCircuit.create(b, api);
    const { left, right } = b.bounds;
    const start = left + 420;
    api.place(b.p, start);
    if (b.wingman) SA.Convoy.deploy(b, api);
    Object.assign(g, { row, ticket, act: 0, nextPack: 0.55, nextSupply: 13 + api.random() * 5, limit: config.limit,
      start, end: right - 360, progress: 0, front: left, nextFall: 11, warning: 0 });
    if (row.crises.includes('fracture')) {
      g.panels = b.ter.damage.posts.filter(p => ['rotten', 'glass', 'ice'].includes(p.kind)).sort((a, b) => a.x - b.x);
    }
    if (row.crises.includes('flood')) g.water = b.ter.works.water;
    if (row.crises.includes('smoke')) {
      // 列车按车钩、厂房按实际管道与炉座布置排口。追击从入口管起，依次接通沿途支管。
      const ter = b.ter;
      const vents = ter.works.climate.zones.filter(z => z.kind === 'vent' || z.kind === 'hotplate');
      const ports = [left, ...vents.map(z => z.x)];
      if (ter.def.train) {
        for (const joint of ter.works.motion.joints) ports.push(joint.x);
      } else {
        for (const station of ter.works.stations.items) if (station.kind === 'oven') ports.push(station.x);
      }
      ports.sort((a, b) => a - b);
      g.smoke = {
        kind: ter.def.train ? 'exhaust' : 'furnace', front: left, height: 170,
        ports: ports.map(x => ({ x, y: ter.at(x) - 18 })), sourceX: left, sourceY: ter.at(left) - 18,
      };
    }
    // 首批等镜头跟到车队再发，避免把建场时的默认画幅当成首帧。
    g.support = Object.entries(row.support).map(([kind, weight]) => ({ kind, weight }));
    g.weight = g.support.reduce((sum, unit) => sum + unit.weight, 0);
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
    for (const { kind, weight } of g.support) if ((r -= weight) < 0) return kind;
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
  function entrySite(b, api, row, boss, flank = false) {
    const allies = b.allies.filter(car => !car.dead);
    // 终局定格仍会查询来车方向。没有存活车时无处排阵，也不能从负无穷开始找路。
    if (!allies.length) return null;
    const lead = api.bounds(b.p);
    const hulls = allies.map(api.bounds);
    const occupied = hulls.concat(b.enemies.filter(car => !car.dead).map(api.bounds));
    const convoyLeft = Math.min(...hulls.map(box => box.left));
    const convoyRight = Math.max(...hulls.map(box => box.right));
    // 整车静置要能托住底盘。满速贴着止挡、前方淹没或被另一辆入场车占用时，改从另一边驶入。
    let firstColumn = Infinity;
    let lastColumn = -Infinity;
    let height = 0;
    SA.V.each(row.vehicle, (cell, line, column) => {
      firstColumn = Math.min(firstColumn, column);
      lastColumn = Math.max(lastColumn, column + SA.fp(cell).w);
      height = Math.max(height, (SA.K.ROWS - line) * SA.K.CELL);
    });
    const half = (lastColumn - firstColumn) * SA.K.CELL / 2;
    const roof = b.ter.vault;
    function road(rear, inside = false) {
      // 先沿整支车队外沿排阵。钟摆等机关可能让僚机落后半张图，这时再查主车旁的空路。
      const left = inside ? lead.left : convoyLeft;
      const right = inside ? lead.right : convoyRight;
      const min = rear ? b.bounds.left + half + 4 : right + half + 28;
      const max = rear ? left - half - 28 : b.bounds.right - half - 4;
      if (max < min) return null;
      const spacing = boss ? 362 : 425;
      const goal = clamp(rear ? lead.left - half - spacing : lead.right + half + spacing, min, max);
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
        const gap = rear ? lead.left - u - half : u - half - lead.right;
        best = { x: u, rear, gap };
        distance = Math.abs(u - goal);
      }
      return best;
    }
    // 不因短暂并线强行拆开编队。只有外侧完全失去接战距离时，才允许敌车从两车的真实空档切入。
    let place = road(flank) || road(!flank);
    if ((!place || place.gap > 650) && allies.length > 1 && !b.convoy?.lane) {
      for (const rear of [flank, !flank]) {
        const slot = road(rear, true);
        if (slot && (!place || slot.gap < place.gap)) place = slot;
        if (place && place.gap <= 650) break;
      }
    }
    if (!place) return null;
    const { x, rear } = place;
    return { x, rear, half, height, split: x > convoyLeft && x < convoyRight };
  }

  // 灯与烟只预示来车方向。实际入场当步重新查验全部空位，不能用静场时的旧车位压住玩家。
  function approach(b) {
    const route = b.gauntlet;
    if (!route.quiet || route.quietUntil - b.t > 1.25) return null;
    return entrySite(b, b.bridge, route.ticket.vehicles.at(-1), true);
  }

  function deploy(b, api, row, boss, flank = false) {
    const site = entrySite(b, api, row, boss, flank);
    if (!site) return false;
    const { x, rear, half, height, split } = site;
    const g = b.gauntlet;
    const { stars, difficulty: scale } = g.ticket;
    const escortSpawns = [{ kind: g.row.escort, at: 3, every: boss ? 9 : 10, limit: 4 }];
    if (boss) escortSpawns.push({ kind: 'supply_cart', hpBelow: 0.55 });
    // 重装冠军的实装总耐久相差数倍。按本幕可承受的总装甲量封顶，保留各格相对强弱与原车构型。
    let hp = 0;
    SA.V.each(row.vehicle, c => { hp += SA.V.maxHp(c); });
    const armor = Math.min(boss ? 0.53 : 0.56, (boss ? 1050 + 55 * g.row.tier : 510) / hp);
    const s = api.spawnEnemy({ ...row, boss, x, spawnSide: rear ? 'left' : 'right', escortSpawns,
      aim: 0.58 + g.row.tier * 0.035, hpMul: armor * scale * (1 + stars * 0.05),
      statMultipliers: { damage: (boss ? 0.38 : 0.36) * scale * (1 + stars * 0.04) } });
    // 入场时一次锁定每一对车的相对顺序。落单僚机能从另一面夹击，敌车被击毁前双方仍受实体阻挡。
    if (split) {
      s.formationSides = new Map(b.allies.map(ally => [ally.unitId, x < ally.pivX ? 'left' : 'right']));
    }
    api.emit('gauntlet', {
      action: 'arrive', x: s.pivX, y: api.groundAt(s.pivX), half, height, boss, rear, unit: s.unitId,
    });
    return true;
  }

  // 承重板先传三次脆响，最后交给原有断裂、塌落和回填规则。炮火提前打穿时跳过该板的余下预警。
  function crack(b, api, g) {
    for (const p of g.panels) {
      if (!p.hp || p.x > g.front + 115) continue;
      p.crackAt ??= g.elapsed;
      const elapsed = g.elapsed - p.crackAt;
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

  // 机关结算之前推进一次。预警、追水与热烟共用扣除静场的时间，原有闸门、潮汐和在途弹仍按战斗秒运行。
  function advance(b) {
    const g = b.gauntlet;
    if (g.quiet) return;
    const time = b.t - (g.act === 2 ? config.quiet : 0);
    g.elapsed = time;
    // 钟楼的可行驶区随车延伸，追击线仍按原签位的出发岸计算。
    const left = b.ter.def.clockRunout ? b.ter.bounds.left : b.bounds.left;
    g.front = left + (g.end - left) * clamp((time - 6) / 97, 0, 1);
    if (g.water) {
      const surge = g.water.surge;
      surge.front = g.front;
      surge.bank = clamp((time - 8) * 1.65, 0, 66);
      surge.basin = clamp((time - 9) * 0.68, 0, 60);
    }
    if (g.smoke) {
      const smoke = g.smoke;
      smoke.front = g.front;
      for (const port of smoke.ports) {
        if (port.x > g.front) break;
        smoke.sourceX = port.x;
        smoke.sourceY = port.y;
      }
    }
  }

  // 浸水按模块实盒判定。锅炉两端和中心分别取合并水面，跨过坡肩时不会误用另一侧的水位。
  function inundate(b, api, g, dt) {
    const works = b.ter.works;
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
        const wet = x => x < g.front && g.water.depth(x, box.y1) > 5;
        if (!wet(box.x0) && !wet((box.x0 + box.x1) / 2) && !wet(box.x1)) return;
        if (!cell.quench) changed = true;
        cell.quench = Math.max(cell.quench || 0, 1.2);
        api.damage(s, { layer, r, c, source: 'terrain' }, 4 * dt);
      });
      if (changed) api.refresh(s);
    }
  }

  // 危机追的是路程，不跟踪某一发炮的目标。撤退能回到已经漫水或断裂的区域，不能倒车重置场景。
  function crisis(b, api, g, dt) {
    const works = b.ter.works;
    if (g.panels) crack(b, api, g);
    if (g.water) inundate(b, api, g, dt);
    if (g.smoke) {
      for (const s of [...b.allies, ...b.enemies]) {
        if (s.dead) continue;
        const box = api.bounds(s);
        if (box.left >= g.front || box.bottom < api.groundAt(s.pivX) - g.smoke.height) continue;
        const amount = clamp((g.front - box.left) / (box.right - box.left), 0, 1);
        api.heat(s, dt * 8 * amount);
      }
      for (const m of b.mobs) {
        if (m.x < g.front && m.y > api.groundAt(m.x) - g.smoke.height) b.mobSystem.strike(m, 7 * dt, 'heat');
      }
    }
    // 预警和两轮间隔都按实际追击秒数计，静场结束不会补发错过的炮弹。
    if (g.row.crises.includes('barrage') && g.elapsed >= g.nextFall) {
      // 开阔处的第一轮炮火先切断冲锋路线，再渐次把火力收回到推进的追击线前方。
      // 瞄准由炮兵自己的时钟决定，无论玩家加速、后退或转身，已经亮起的落点绝不追车。
      const recede = clamp((g.elapsed - 17.5) / 37.5, 0, 1);
      const range = works.batteries.length ? 1536 + (625 - 1536) * recede : 625;
      works.barrage(clamp(g.front + range, g.start, g.end));
      g.nextFall = g.elapsed + (g.act === 2 ? 4.5 : 6.5);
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
      g.quiet = true;
      g.clearAt = b.t;
      g.quietUntil = b.t + config.quiet;
      g.pack = null;
      api.emit('gauntlet', { action: 'quiet', x: b.p.pivX });
    }
    if (g.quiet && b.t - g.clearAt >= config.quiet) {
      g.act = 2;
      g.quiet = false;
      g.nextPack = b.t;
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
    const danger = entity => !entity.dead && !entity.falling && !entity.withdraw &&
      entity.kind !== 'supply_cart' && entity.x < tail && entity.x > tail - 610;
    const rear = b.mobs.some(danger) || b.enemies.some(s => !s.dead && s.pivX < tail && s.pivX > tail - 850);
    g.warning = clamp(g.warning + dt * (rear ? 4 : -2), 0, 1);
  }

  // 只有整车交给电脑驾驶的突围才会自行判断转向。玩家即使开启自动射击也始终握着方向。
  // 尾炮若能持续压制就继续开路。最后的守将失驱且车尾多次未打伤它，才回头让主炮接手。
  function turnForStranded(b, target) {
    const primary = b.p;
    if (!primary.isAI || primary.turn || b.replayDriver) return false;
    const route = b.gauntlet;
    const behind = target && target.pivX < primary.pivX;
    if (!behind || target.speed > 0 || b.enemies.some(car => !car.dead && car.pivX > primary.pivX)) {
      route.standoff = null;
      return primary.facing < 0 && (!behind || route.quiet);
    }
    if (primary.facing < 0) return false;
    if (!primary.weapons.some(gun => !gun.blocked && SA.V.facingOf(gun.cell) > 0)) return false;
    const saved = route.standoff;
    if (saved?.unit !== target.unitId || saved.taken !== target.taken) {
      route.standoff = { unit: target.unitId, taken: target.taken, since: b.t };
      return false;
    }
    return b.t - saved.since >= 3.6;
  }

  // 车队只读真实承重板与追击前沿。驶上薄冰后不在桥心驻停交火，重炮在过河前也不向自己要走的冰面开坑。
  // 越过危机的指令只给 AI，玩家仍能主动倒车，实际吨位、弹坑和炉渣损伤照常生效。
  function steer(b, s) {
    const g = b.gauntlet, box = b.bridge.bounds(s);
    if (g.panels?.length && g.panels[0].kind === 'ice') {
      const start = g.panels[0].x0, end = g.panels.at(-1).x1;
      // 领车须为后车留出下桥宽度。后车在岸上错开一块承重板再出发，避免同时压住同一块冰。
      const partner = s === b.p ? b.wingman : b.p;
      const companion = partner && !partner.dead ? b.bridge.bounds(partner) : null;
      const leading = companion && box.right > companion.right;
      const runout = leading ? companion.right - companion.left + 110 : 96;
      if (box.left < end + runout && box.right > start - 650) {
        const plate = g.panels[0].x1 - start;
        const wait = companion && !leading && box.right < start && box.right > start - 96 &&
          companion.left - box.right < plate + 44;
        if (wait) s.dir = 0;
        else if (s !== b.wingman || !b.convoy.target || b.convoy.target > 0 || box.right >= start) s.dir = 1;
        const gun = s.weapons.find(w => !w.blocked && SA.V.groupKey(w.cell) === s.sel);
        if (gun?.m.proj === 'shell') s.fireHeld = false;
      }
    }
    // 追击危机临近时先驶离，防止 AI 在已起火的车顶反复后退寻找常规单挑间距。
    const backtracking = s === b.p && s.facing < 0 && !g.smoke && !g.panels && !g.water;
    if (!backtracking && g.row.crises.length && box.left < g.front + 260 && g.front < g.end - 200) {
      // 护背和殿后位跟在主车外沿后方。热墙追到车尾时也不能把整台僚机塞进主车。
      if (!s.wingMode || s.wingMode === 'rush' || box.right + 12 < b.bridge.bounds(b.p).left) s.dir = 1;
    }
    // 低渠要优先听汽笛躲高潮，不因后方追击强行压进水里。
    if (g.water) b.ter.works.water.steer(s);
  }

  // 高抛僚机能在坡顶就打到冰面，副炮也可能独立选点。只限制本方自动扳机瞄向尚需通行的冰。
  // 玩家亲自射击、对手炮火和超载依旧会真实开洞。全部幸存车辆过桥后，火力可以回头封路。
  function protectIce(b, weapon, point, shot) {
    const panels = b.gauntlet.panels;
    if (panels?.[0]?.kind !== 'ice' || !point) return false;
    if (weapon.m.proj !== 'shell' || weapon.cell.id === 'harpoon') return false;
    const start = panels[0].x0;
    const end = panels.at(-1).x1;
    if (!b.allies.some(car => !car.dead && b.bridge.bounds(car).left < end + 24)) return false;

    // 瞄在岸上也可能凿穿桥头。按真实炮口取中线和两侧极限，计算弹心降至承重面时的横距。
    // 不抽取实弹偏差，也不假设飞行期间移动的目标一定会替冰面挡住这一炮。
    const { shooter, angle, spread } = shot;
    const [aimX] = point;
    const margin = weapon.m.dmg >= 60 ? 95 : 66;
    let left = aimX;
    let right = aimX;
    for (const offset of [-spread, 0, spread]) {
      const shell = b.bridge.launch(shooter, weapon, angle, offset);
      const drop = panels[0].y - shell.y;
      const speedSquared = shell.vy ** 2 + 2 * shell.g * drop;
      if (speedSquared < 0 || shell.g <= 0) continue;
      const time = (Math.sqrt(speedSquared) - shell.vy) / shell.g;
      if (time < 0) continue;
      const x = shell.x + time * shell.vx;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    return left <= end + margin && right >= start - margin;
  }

  // 突围战随车构图。准星、屏外补位和画面都用这一份固定步视口，不读设备尺寸与画面帧率。
  // 远端来车由边缘警戒指向，只有驶近的车才会逐步争取更多可视空间。
  function camera(b, { width, height, dt }) {
    const { cam, bridge, gauntlet, p, bounds } = b;
    const body = bridge.bounds(p);
    const center = (body.left + body.right) / 2;
    const facing = p.facing;
    const rearPressure = gauntlet.warning;
    const look = clamp(p.vx * 0.38, -58, 58);
    let left = body.left - 316 - 176 * rearPressure;
    let right = body.right + 316;
    if (facing > 0) right += 184;
    else left -= 184;
    if (p.weapons.some(weapon => !weapon.blocked && weapon.m.indirect && SA.V.groupKey(weapon.cell) === p.sel)) {
      left -= 76;
      right += 76;
    }
    // 在近景和画外之间留一个连续过渡区，避免同一辆跟车反复出入视野时抽动镜头。
    const minZoom = 0.94;
    const centerTravel = 0.22;
    const reach = 0.5 + centerTravel;
    const maxReach = width * reach / minZoom;
    let duel = null;
    let lowGround = body.bottom;
    let rightLimit = Math.max(bounds.right - 195, body.right + 130);
    function follow(car) {
      if (car.dead || car === p) return;
      const other = bridge.bounds(car);
      const separation = Math.max(body.left - other.right, other.left - body.right);
      let weight = clamp((885 - separation) / 285, 0, 1);
      // 主将或单独来车进入可兼顾的距离后，尽量留出前半台车和炮口。不为远车继续缩小主车。
      // 超过极限视野时平滑交回边标，不能把镜头一直拉到一侧，或让后方一名散兵遮住前方重炮。
      if (car.side === 'e' && (car.boss || b.enemies.length === 1)) {
        const direction = other.left > body.right ? 1 : -1;
        const nose = direction > 0 ? other.left - center : center - other.right;
        const room = maxReach - nose;
        if (room > 0 && separation > 0) {
          const emphasis = clamp(room / 128, 0, 1);
          const margin = Math.min(128, (other.right - other.left) / 2);
          const distance = nose + Math.min(room, margin);
          duel = { direction, distance, emphasis };
          weight = Math.max(weight, emphasis);
        }
      }
      if (weight <= 0) return;
      left = Math.min(left, center + (other.left - 106 - center) * weight);
      right = Math.max(right, center + (other.right + 106 - center) * weight);
      lowGround = Math.max(lowGround, body.bottom + (other.bottom - body.bottom) * weight);
      // 尾车被前车顶在止挡时，原先留给刷兵的边带不能把正在开火的敌人长久藏在镜外。
      if (car.side === 'e') rightLimit = Math.max(rightLimit, center + (other.right + 42 - center) * weight);
    }
    for (const car of b.allies) follow(car);
    for (const car of b.enemies) follow(car);

    // 平缓后拉、再压向来车。只给邻近战场留高度，不受远端峭壁、深水底和高抛弹顶点牵制。
    const breath = gauntlet.quiet ? Math.sin(Math.PI * clamp((b.t - gauntlet.clearAt) / config.quiet, 0, 1)) : 0;
    const apron = Math.min(78, lowGround - body.bottom);
    const roof = body.top - 0.5 * (body.right - body.left) * Math.abs(Math.sin(p.kw || 0));
    const fitHeight = (height - 250) / Math.max(1, body.bottom + apron - roof);
    const target = Math.min(width / (right - left), fitHeight, 1.36) * (1 - breath * 0.1);
    const zoom = clamp(target, minZoom, 1.36);
    const blend = rate => dt >= 1 ? 1 : 1 - Math.exp(-dt * rate);
    const zoomStep = blend(zoom < cam.z ? 4.8 : 2.6);
    cam.z = Math.max(minZoom, cam.z + (zoom - cam.z) * zoomStep);
    const span = width / cam.z;
    const rise = height / cam.z;
    // 止挡前尽量给兵线预留画外入口。主车已经驶到尽头时，始终保住整车外沿和近身空间。
    const desired = (left + right) / 2 + look + breath * 54;
    const ahead = clamp(desired - center, -span * 0.155, span * 0.155);
    let goal = Math.min(center + ahead, rightLimit - span / 2);
    if (duel) {
      const { direction, distance, emphasis } = duel;
      const available = span / 2 + direction * (goal - center);
      const shortage = Math.max(0, distance - available);
      goal += direction * shortage * emphasis;
    }
    // 只在随车钟摆试驾里给最右摆幅留出净空。按吊点和整段摆幅取景，镜头不追着摆盘往复。
    // 到达止挡时仍沿用同一个固定步镜头，准星、投射物和三维机关共享屏幕位置。
    const sweep = b.ter?.def?.sweep;
    const trolley = sweep?.trolley && b.ter.works.clock;
    if (trolley) {
      // 排车时先定位镜头再安放滑轮，直接取吊点的目标位置，避免首帧从场心拉回。
      const rim = p.pivX + sweep.trolley + trolley.length * Math.sin(sweep.amplitude) + trolley.radius;
      goal = Math.max(goal, rim + 36 - span / 2);
    }
    const focus = cam.x + cam.w / 2;
    const next = focus + (goal - focus) * blend(5.5);
    const safeCenter = clamp(next, center - span * centerTravel, center + span * centerTravel);
    const targetBottom = body.bottom + apron + 156 / cam.z;
    const bottom = cam.y + cam.h;
    const floor = bottom + (targetBottom - bottom) * blend(4.8);
    const safeBottom = clamp(floor, body.bottom + 104 / cam.z, roof + rise - 82 / cam.z);
    cam.x = safeCenter - span / 2;
    cam.y = trolley ? Math.min(safeBottom - rise, trolley.oy - 40) : safeBottom - rise;
    cam.w = span;
    cam.h = rise;
  }

  return { fields, byField, plan, customPlan, terrain, init, advance, step, steer, protectIce, camera, approach, turnForStranded };
})();
