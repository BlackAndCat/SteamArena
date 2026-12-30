// 本局地层。纵轴向下，深度从开战时的地表量起，绝不从上一次的坑底重新量。
// 只在真实弹着、承重和战斗步中写入。预瞄、试射、接地和绘制都读同一份轮廓。
window.SA = window.SA || {};
SA.TerrainDamage = (() => {
  const G = 2 * SA.K.CELL;

  // 图纸的床层区间用大格，实际接地、弹着和机关使用世界像素。厚冰与薄冰的面材相同。
  function bedAt(ter, x) {
    // 多佛两端的回车台接着同一段白崖，剖面延伸到原有岸端，中央潮滩仍按图纸分层。
    if (ter.id === 'dover' && (x < ter.x0 || x >= ter.x0 + ter.len)) return 'chalk';
    return ter.def.beds?.find(b => x >= ter.x0 + b.l * G && x < ter.x0 + b.r * G)?.kind;
  }

  // 旧场的坡是逐像素高度，泥带和积雪只在原配置区间内生效。保留原图，不向共享配置写回。
  function surface(ter, x) {
    if (ter.damage.bank && (x < ter.x0 || x >= ter.x0 + ter.len)) return ter.damage.bank;
    if (ter.materialAt) return ter.materialAt(x);
    if (ter.mud.some(([a, b]) => x >= a && x <= b)) return ter.id?.endsWith('snow') ? 'snow' : 'mud';
    if (ter.id === 'yard' || ter.bridge) return 'stone';
    return 'dirt';
  }

  // 材质决定露出的下层。厂房两种管道各有独立阀段，炸开一处不会把整条管道反复点燃。
  function geology(ter, x, skin, bed) {
    if (skin === 'ice') return !ter.def.beds || bed === 'ice' ? 'deep' : 'frozen';
    // 潮滩只和海水连通。退潮时露湿沙，坑中是否有水也只读同一条潮线。
    if (bed === 'sand' || bed === 'slag' || panel(bed)) return bed;
    if (ter.id === 'mine' && skin !== 'mud' && Math.abs(x - ter.def.hills[0].x) <= ter.def.hills[0].w / 2) return 'slag';
    if (ter.highland || ter.dualHighland || ter.def.id === 'quarry') return 'rock';
    if (skin === 'stone') {
      // 裂解厂普通地板下有管道。集液槽、烟道和定时喷口各有自己的效果，留出喷柱的半宽。
      if (ter.id === 'retort') {
        if (ter.works.climate.zones.some(z => x >= z.x0 - 10 && x <= z.x1 + 10)) return 'rock';
      } else if (bed !== 'marble' && (ter.def.relief || ter.bridge)) return 'rock';
      return Math.floor(x / 144) % 2 ? 'gas' : 'steam';
    }
    return 'water';
  }

  // 同是硬路，铁梁、碎石基和铺在管网上的石板允许损坏的厚度不同。
  // 跨在玻璃上的轮足只压板，不挖两侧横梁。矿井朽板也按整段断裂，端点留在原座上。
  const panel = kind => kind === 'glass' || kind === 'rotten';
  // 板缝按左闭右开处理。弹着材质和板损查同一块承重板，不受最近采样列偏向邻座的影响。
  function panelAt(ter, x) {
    if (!ter.def.openDeck || !ter.damage) return null;
    return ter.damage.posts.find(p => panel(p.kind) && x >= p.x - p.reach && x < p.x + p.reach) || null;
  }

  // 首发命中铁梁就只溅火星，不让爆心越过梁座挖开相邻普通路面。
  function fixedDeck(ter, x) {
    // 货台与岸脚之间留有约两像素宽的钢轨。两端都不能挖，落平时才不会多出一道断坎。
    if (ter.def.lifts) return ter.works.motion.cells.some(c => Math.abs(x - c.x0) <= 2 || Math.abs(x - c.x1) <= 2);
    return ter.id === 'cutwater' || ter.id === 'crystal' && ter.gaps.some(g => x >= g.left - G / 2 && x <= g.right + G / 2);
  }
  function depthLimit(ter, x, skin, bed, layer) {
    if (panel(bed)) return bed === 'glass' ? 18 : 22;
    if (bed === 'bedrock' || fixedDeck(ter, x)) return 0;
    if (layer === 'frozen') return 8;
    if (layer === 'deep') return 24;
    if (layer === 'rock' && ter.def.relief && bed !== 'steamMain') return 14;
    return skin === 'stone' || layer === 'slag' ? 28 : 32;
  }

  // 用原折点划分地基，再按一个足掌以上的间距细分。不随命中次数追加折点或保存弹着历史。
  // 未挖动的区段不加入实时折线，避免平地多出的假支点干扰脚掌选点和履带载荷。
  function prepare(ter) {
    const d = ter.damage, grid = d.grid = [];
    const anchors = ter.points ? [ter.bounds.left, ...ter.points.map(p => p.x), ter.bounds.right] : [0, ter.len];
    // 补齐板缝和板心，尤其是最短的一格玻璃。不可在两块板之间插值出一起下沉的铁梁。
    const edges = new Map(), iceSamples = new Set();
    for (const p of d.posts) if (panel(p.kind)) {
      edges.set(p.x - p.reach, 0); edges.set(p.x + p.reach, 0);
      anchors.push(p.x);
    }
    // 断桥梁根可能位于长直段中间。把梁根和河床边界单列，避免跨界插值把岸上或河底带低。
    for (const p of d.posts) if (p.kind === 'abutment') {
      edges.set(p.anchor, 0); edges.set(p.lip, 0);
    }
    // 裸岩两端直接固定在图纸边界，邻接软土被掏开后不把整段岩台带低。
    for (const b of ter.def.beds || []) if (b.kind === 'bedrock') {
      edges.set(ter.x0 + b.l * G, 0); edges.set(ter.x0 + b.r * G, 0);
    }
    // 流冰两岸交界按厚冰限深。让未穿的支点正好落在图纸边线上，冰洞半列宽也不能伸进厚冰。
    for (const b of ter.def.beds || []) if (b.kind === 'ice') {
      const left = ter.x0 + b.l * G, right = ter.x0 + b.r * G;
      edges.set(left, 8); edges.set(right, 8);
      // 两岸首列距岸半个小格，第二列再向内一小格，压断后的洞沿仍距岸 24 像素。
      // 只标定取样间距，冰面完好时不在此处添加落脚折点。
      for (const dx of [G / 4, 3 * G / 4]) { iceSamples.add(left + dx); iceSamples.add(right - dx); }
    }
    // 碎砖堆的最高点对齐真实墩心。仅按等距分列时，偏离采样列的断墩会悬在废墟上方。
    if (d.spans.length) for (const p of d.posts) if (p.kind === 'pier') anchors.push(p.x);
    // 按每块薄冰的两端分段，避免窄冰沿被邻块的列距吞掉。原坡、梁座和岸线仍是固定折点。
    for (const p of d.posts) if (p.kind === 'ice') { iceSamples.add(p.x0); iceSamples.add(p.x1); }
    if (edges.size || d.spans.length || iceSamples.size) {
      anchors.push(...edges.keys());
      if (iceSamples.size) {
        for (const x of anchors) iceSamples.delete(x);
        anchors.push(...iceSamples);
      }
      anchors.sort((a, b) => a - b);
    }
    if (ter.ground) d.original = ter.ground.slice();
    function add(x, fixed) {
      const skin = surface(ter, x), bed = bedAt(ter, x), layer = geology(ter, x, skin, bed);
      const base = ter.points ? ter.at(x) : d.original[Math.round(x)];
      const hard = skin === 'stone' || layer === 'slag';
      const limit = edges.get(x) ?? depthLimit(ter, x, skin, bed, layer);
      const reveal = panel(bed) ? 1 : bed === 'slag' ? 10 : layer === 'deep' ? 9 :
        skin === 'marsh' ? 5 : skin === 'mud' ? 11 : hard ? 15 : 18;
      // 首次受击时货台可能已升起。实时地表仍用 base，开战标高须补回这段行程。
      const platform = ter.def.lifts && ter.works.motion.cells.find(c => x >= c.x0 && x <= c.x1);
      const origin = base + (platform?.lift || 0);
      grid.push({ x, fixed, skin, bed, base, origin, platform, layer, limit, reveal, depth: 0, settled: 0, char: false });
    }
    add(anchors[0], true);
    for (let i = 1; i < anchors.length; i++) {
      const a = anchors[i - 1], b = anchors[i], span = b - a;
      if (a === b) continue;
      // 折线场的重四足要有连续 18 像素才能落下整掌。尽量成对分坡，让长直段的中心也能被直接命中。
      // 旧像素场与整块下沉的玻璃、朽板沿用原列距，保留板缝两边的载荷和退路。
      const pieces = !ter.points || panel(bedAt(ter, (a + b) / 2)) ? Math.round(span / 16) :
        Math.min(2 * Math.round(span / 40), Math.floor(span / 18));
      const n = Math.max(1, pieces);
      for (let j = 1; j < n; j++) add(a + span * j / n, false);
      add(b, !iceSamples.has(b));
    }
    // 让未展开的相邻平路仍接在原高度。承重点保留地脚，不能隔着货箱打穿水管，
    // 也不能从桥孔一侧掏空仍在承重的桥墩。掩体或墩脚倒下以后再放开这几列。
    for (const p of grid) {
      if (p === grid[0] || p === grid.at(-1) || ter.rocks.some(c => c.x0 <= p.x + 8 && c.x1 >= p.x - 8)) p.limit = 0;
      p.footing = (ter.solids || ter.crates).find(c => !c.role && !c.loose && c.y1 >= p.base - 1 && c.x0 <= p.x + 8 && c.x1 >= p.x - 8);
      if (d.spans.length) p.pier = d.posts.find(q => q.kind === 'pier' && Math.abs(p.x - q.x) <= 15);
    }
    if (ter.points) {
      // 悬空截面保留图纸给定的离地高度。卷扬门另由机关管理，不参与这里的随地移动。
      for (const c of ter.solids) if (!c.role) c.clearance = ter.at((c.x0 + c.x1) / 2) - c.y1;
      const old = ter.materialAt;
      ter.materialAt = x => {
        const p = sample(d, x);
        if (!p) return old(x);
        if (p.rubble) return 'stone';
        if (p.layer === 'water' && ter.works?.water.depth(x) > 0) return old(x);
        if (p.exposed && p.layer === 'water') return 'marsh';
        if (p.depth > 5 && p.layer === 'water') return 'mud';
        return p.char ? 'dirt' : old(x);
      };
    }
  }

  // 取包围横坐标的两列中靠左的一列。陡坡原折点和窄沟不等距，区间查询从左邻列开始逐列核实。
  function leftColumn(grid, x) {
    let l = 0, r = grid.length - 1;
    while (l + 1 < r) {
      const i = (l + r) >> 1;
      if (grid[i].x <= x) l = i;
      else r = i;
    }
    return l;
  }

  function sample(d, x) {
    const grid = d.grid;
    if (!grid || x < grid[0].x || x > grid.at(-1).x) return null;
    const l = leftColumn(grid, x), r = l + 1;
    // 与危险区共用同一条中线。小数列距分别相减会在恰好压线时把轮足误分给左列。
    return x < (grid[l].x + grid[r].x) / 2 ? grid[l] : grid[r];
  }

  // 从两侧向坑心限坡。连爆也只能在原坡和可爬坡中取较陡者，不能把旧坡重新抬高。
  // 折点数组由地形查询闭包持有，必须原地更新。扫掠所用的法线和最高点同时重算。
  function rebuild(ter, force = false) {
    const d = ter.damage, grid = d.grid;
    // 斜坡上的墙基不能把沉降坡度再叠到原坡上。碎石先从高处回填，保留窄沟原有的陡边，
    // 再按这条新地基给炮坑限坡。只在岩肩、桥头或城垛实际塌落的帧做这次回填。
    if (force && d.posts.some(p => p.members && p.fall)) {
      const settle = (p, edge) => {
        const rise = Math.max(Math.abs(p.origin - edge.origin), Math.abs(p.x - edge.x) * 0.42);
        p.base = Math.min(p.base, edge.base + rise);
      };
      for (let i = 1; i < grid.length; i++) settle(grid[i], grid[i - 1]);
      for (let i = grid.length - 2; i >= 0; i--) settle(grid[i], grid[i + 1]);
    }
    // 碎板下有接料格栅，断口比散土陡，仍给车轮留出可反爬的坡。两端的座不会沉。
    // 货台及进出各一格内的坑沿再放缓，给跨缝换脚的重四足留出落脚面。保留岸上的原坡。
    const grade = (a, b) => {
      const apron = ter.def.lifts && ter.works.motion.cells.some(c => a.x >= c.x0 - G && b.x <= c.x1 + G);
      return Math.max(Math.abs(a.base - b.base), (b.x - a.x) * (panel(a.bed) ? 0.54 : apron ? 0.24 : 0.29));
    };
    // 每一趟只会回填。未挖列的深度已是零，仍作为相邻坑壁的坡脚，但自身不必再算坡度。
    for (let i = 1; i < grid.length; i++) {
      const a = grid[i - 1], b = grid[i];
      if (b.depth) b.depth = Math.min(b.depth, a.base + a.depth + grade(a, b) - b.base);
    }
    for (let i = grid.length - 2; i >= 0; i--) {
      const a = grid[i], b = grid[i + 1];
      if (a.depth) a.depth = Math.min(a.depth, b.base + b.depth + grade(a, b) - a.base);
    }
    // 贴墙和旧陡坡的深度可能先增大、又被限坡还原。轮廓没变时不丢弃脚点和画面缓存。
    let changed = force;
    for (const p of grid) {
      if (p.depth === p.settled) continue;
      p.depth = p.depth < 1e-6 ? 0 : p.depth;
      if (Math.abs(p.depth - p.settled) < 1e-6) p.depth = p.settled;
      else { changed = true; p.settled = p.depth; }
    }
    if (!changed) return false;
    const line = ter.points ? ter : null;
    if (line) { line.points.length = 0; line.peak = Infinity; }
    d.danger.length = 0;
    for (let i = 0; i < grid.length; i++) {
      const p = grid[i], a = grid[i - 1];
      p.exposed = p.depth >= p.reveal;
      // 连续冰洞、炉渣或碎板只留一对边界，范围和轮足取样的相邻列中线相同。
      if (p.exposed && (p.layer === 'slag' || p.layer === 'deep' || panel(p.layer))) {
        const prev = d.danger.at(-1), left = (a.x + p.x) / 2, right = (p.x + grid[i + 1].x) / 2;
        if (prev?.right === left && prev.kind === p.layer) prev.right = right;
        else d.danger.push({ left, right, kind: p.layer });
      }
      if (!ter.points && a) {
        const da = a.base - a.origin + a.depth, db = p.base - p.origin + p.depth;
        for (let x = Math.ceil(a.x); x <= p.x; x++)
          ter.ground[x] = d.original[x] + da + (db - da) * (x - a.x) / (p.x - a.x);
      }
      if (line) {
        if (!p.fixed && !p.mound && !a.mound && !grid[i + 1].mound && !p.depth && !a.depth && !grid[i + 1].depth && !p.rubble && !a.rubble && !grid[i + 1].rubble) continue;
        const prev = line.points.at(-1), y = p.base + p.depth;
        if (prev) {
          prev.slope = (y - prev.y) / (p.x - prev.x);
          prev.norm = Math.hypot(1, prev.slope);
        }
        line.points.push({ x: p.x, y, slope: 0, norm: 1 });
        line.peak = Math.min(line.peak, y);
      }
    }
    // 转角后战斗边界可以继续向左展开。首段会向场外延伸，坑沿抵到左端时先接一小段水平面。
    // 只补查询折线，不动原来的地基列、可挖范围和世界坐标。右端末点本身就是水平的。
    if (line && line.points[0].slope) {
      const p = line.points[0];
      line.points.unshift({ x: p.x - 1, y: p.y, slope: 0, norm: 1 });
    }
    if (d.bed) refreshBridgeBed(ter);
    // 旧场的岩块、货箱有各自独立的遮挡和受击框。塌方时随所在地面一起下落。
    for (const c of ter.solids || [...ter.rocks, ...ter.crates]) {
      if (c.role === 'gate' || c.role === 'shutter') continue;
      const x = (c.x0 + c.x1) / 2, y = ter.at ? ter.at(x) - (c.clearance || 0) : ter.ground[Math.round(x)];
      c.y0 += y - c.y1;
      c.y1 = y;
    }
    for (const gate of ter.works?.gates || []) {
      gate.floor = ter.at(gate.x);
      gate.travel = gate.floor - gate.pieces[0].rest;
      ter.works.placeGate(gate);
    }
    // 地雷的实体、触发点和爆心必须一起落进坑中。槽口、排气口和毒雾同样按新的底面计算。
    for (const z of ter.works?.climate.zones || []) if (!z.spent) z.y = ter.at(z.x);
    d.revision++;
    return true;
  }

  // 只认开战时的固定地基。转角展开的退路接续岸材，但不能隔着原端点挖动场内地面。
  const outside = (ter, x) => x <= (ter.bounds?.left ?? 0) || x >= (ter.bounds?.right ?? ter.len);

  // 弹着碎屑取自命中前的表面。挖穿普通地基后只留火星，不再继续改写两侧。
  function material(ter, x, plate = panelAt(ter, x)) {
    if (!ter.damage) return ter.def.rigidDeck ? 'bedrock' : undefined;
    if (plate) return plate.hp ? plate.kind : 'bedrock';
    // 钢轨、梁座和岩块按实物边界挡弹。限深为零的采样列托住地基，不把保护区扩到邻近半列。
    if (bedAt(ter, x) === 'bedrock' || fixedDeck(ter, x) || ter.rocks.some(c => x >= c.x0 && x <= c.x1)) return 'bedrock';
    if (outside(ter, x)) return ter.id === 'dover' ? 'marble' : ter.damage.bank || 'bedrock';
    // 只有受损区才从网格取破坏状态。未动的地面仍按实际弹着点分材质，首炮不能挪动远处的交界。
    const q = sample(ter.damage, x), p = q && (q.depth || q.rubble || q.char) ? q : null;
    if (p?.exposed && p.layer === 'deep') return 'water';
    if (p && p.depth >= p.limit - 0.01) return 'bedrock';
    if (p?.rubble) return 'stone';
    const skin = p?.skin || surface(ter, x);
    const bed = p ? p.bed : bedAt(ter, x);
    if (ter.def.id === 'quarry') return 'sandstone';
    if (bed === 'marble' || bed === 'chalk') return 'marble';
    if ((p?.layer || geology(ter, x, skin, bed)) === 'slag') return p?.exposed ? 'slag' : 'stone';
    return skin;
  }

  // 轻弹只溅屑。曲射和高爆挖碗，重炮能一发揭开硬路面；热弹与喷火单独处理植被和冰雪。
  function impact(ter, id, x, strength = 1) {
    const d = ter.damage, gun = SA.MODULES[id];
    if (!d) return;
    // 蓄压破城炮现有的炽热锻钢弹承担红铁弹的地表作用，沿用其装填、弹道和对车伤害。
    const fire = id === 'siege_cannon' || gun?.proj === 'flame', mine = id === 'mine_layer';
    const shell = mine || gun?.proj === 'shell' && id !== 'harpoon';
    const plate = panelAt(ter, x), skin = material(ter, x, plate);
    if ((!shell && !fire) || outside(ter, x)) return skin;
    // 先检查承重结构。坡脚可能已经挖到基岩，仍然能用重炮打碎暴露的支座。
    if (gun?.dmg >= 60) for (const post of d.posts) {
      if (post.toes?.some(toe => Math.abs(x - toe) <= 45)) fracture(ter, post, gun.dmg * strength);
    }
    // 一击只落在命中板上，不能隔着铁梁把邻板也掏空。轻弹不伤板，火焰只烧朽木。
    if (plate) {
      if (plate.hp && (shell || skin === 'rotten' && fire)) fracture(ter, plate, (mine ? 38 : gun.dmg) * strength);
      return skin;
    }
    if (skin === 'bedrock') return skin;
    // 炮弹在冰洞中炸开仍可崩裂薄冰边缘，深水本身不再下挖。底层基岩始终只溅火星。
    if (!d.grid) prepare(ter);
    const center = sample(d, x);
    if (!center) return;
    // 先查开火前已经裸露的管段。揭开路面的这一炮不能同时打爆下面的管道。
    if (center.exposed && (center.layer === 'steam' || center.layer === 'gas')) {
      const section = Math.floor(center.x / 144);
      if (!d.vents.some(v => v.section === section)) {
        const gas = center.layer === 'gas';
        d.vents.push({ section, x: center.x, kind: center.layer, life: gas ? 4.5 : 2.6, height: gas ? 108 : 146 });
        d.emit('terrainDamage', { action: center.layer, x: center.x, y: center.base + center.depth });
      }
    }
    const heavy = gun.dmg >= 60, he = mine || gun.splash || gun.indirect;
    // 弹种决定能否破坏支座和爆坑宽度，剩余威力只折算掉血、入土深度和融冰量。
    const power = (heavy ? 24 : he ? 14 : 8) * strength;
    const radius = heavy ? 116 : he ? 82 : shell ? 58 : 37;
    // 先记下弹着处当下的地面，坡上或复击时，最近一列的初始地基并不在炮弹落点上。
    const hitY = groundY(ter, x);
    let changed = false, burned = false;
    // 跨台面的高差只会缩小有效半径。先按水平方向取候选列，边界仍用与爆心的实距判定。
    for (let i = leftColumn(d.grid, x - radius); i < d.grid.length; i++) {
      const p = d.grid[i];
      if (p.x - x >= radius) break;
      const dx = Math.abs(x - p.x);
      if (dx >= radius || !p.limit || panel(p.bed) || p.pier?.hp) continue;
      // 跨越升降缝时，爆心到对岸按实际高差衰减。同一台面仍沿用原有的碗形断面。
      const t = (center.platform === p.platform ? dx : Math.hypot(dx, p.base + p.depth - hitY)) / radius;
      if (t >= 1) continue;
      if (p.footing && (ter.solids ? ter.solids.includes(p.footing) : !p.footing.dead)) continue;
      const frost = p.skin === 'snow' || p.skin === 'ice';
      if (p.layer === 'deep' && p.exposed && !shell) continue;
      if (fire && !p.char && (p.skin === 'grass' || p.skin === 'snow')) { p.char = true; burned = true; }
      if (!shell && !(fire && frost)) continue;
      const hard = p.skin === 'stone' || p.layer === 'slag' || p.rubble;
      const dig = shell ? power * (hard ? heavy ? 0.82 : 0.37 : 1) : 0;
      const depth = Math.min(p.limit, p.depth + (dig + (fire && frost ? 5 * strength : 0)) * (1 - t * t) ** 2);
      if (depth > p.depth + 0.01) { p.depth = depth; changed = true; }
    }
    if ((changed || burned) && rebuild(ter, burned)) {
      // 总管只接收真正挖开地面的炮弹。入土深度按材质和衰减计算，不再兼任破管门槛。
      d.emit('terrainDamage', { action: 'dig', x, y: hitY, skin: center.skin, power, fire,
        rupture: changed && shell && heavy });
    }
    return skin;
  }

  // 破碎路面的附加阻力只作用于真实承重区。四足能择点，履带连续压过斜面时损失更大。
  function road(ter, s, road) {
    const d = ter.damage;
    if (!d?.grid || s.airHeight > 0) return road;
    let loss = 0, mud = 0;
    for (const { x, load } of s.support?.points || s.floorContacts || []) if (load) {
      const p = sample(d, x);
      if (!p) continue;
      if (s.routeLayer) { if (p.rubble) loss += load; continue; }
      loss += Math.min(1, p.depth / 14 + (p.rubble ? 0.75 : 0)) * load;
      // 分段场的水洼已按沼泽计算抓地。旧场只补原地带之外新渗出的地下水。
      if (!s.support && p.exposed && p.layer === 'water' && p.skin !== 'mud') mud += load;
    }
    if (!loss) return road;
    const k = 1 - loss * (s.chassisId === 'track' ? 0.43 : 0.12);
    return { ...road, top: road.top * k, acc: road.acc * k, grip: road.grip * (1 - mud * 0.28) };
  }

  // 破口可能在本步最后一发炮弹落地时才出现，闸板也能随时升降。按当下坑底向上扫到第一道实物，
  // 让热伤和前后两层画面共用同一个截面，不把暂时的遮挡写回喷高或压力余量。
  function jetTop(ter, vent, y) {
    const top = y - vent.height;
    return ter.damage.sweep?.(ter, vent.x, y - 1, vent.x, top)?.y ?? top;
  }

  // 每车按原始行列次序记录所有存活模块的实时外框，不把脚点或履带跨度当车体。
  function jetBoxes(s, api) {
    const boxes = [];
    SA.V.each(s.v, (cell, r, c, layer) => {
      if (SA.V.alive(cell)) boxes.push({ b: api.modBox(s, r, c, cell), r, c, layer });
    });
    return boxes;
  }

  // 从喷口向上取第一个真实模块。底边等高时保留原遍历顺序，实物遮住这一口才跳过它。
  function jetHit(ter, boxes, vent, y) {
    let hit, bottom = y - vent.height;
    for (const box of boxes) {
      const b = box.b;
      if (b.x1 < vent.x - 10 || b.x0 > vent.x + 10 || b.y1 <= bottom || b.y0 > y) continue;
      bottom = b.y1;
      hit = box;
    }
    if (!hit || jetTop(ter, vent, y) >= Math.min(y - 1, bottom)) return;
    return { layer: hit.layer, r: hit.r, c: hit.c, source: 'terrain' };
  }

  // 冰洞、炉渣只认实载脚轮。横跨洞口和腾空不算掉进水里，刚擦过坑边也能抢救。
  // 旧场按原底盘的实际占格取样，双足腿区与履带共用原有伤害入口。
  function contact(s, d) {
    let wet = 0, slag = null, shard = null;
    if (d.danger.length && !s.airDuration && !s.tip && !s.routeLayer) {
      for (const { x, load, key } of s.support?.points || s.floorContacts || []) {
        if (!load) continue;
        const p = sample(d, x);
        if (!p?.exposed) continue;
        if (p.layer === 'deep') wet += load;
        if (!key || p.layer !== 'slag' && !panel(p.layer)) continue;
        const [r, c] = key.split(',').map(Number);
        const hit = { r, c, hitR: SA.K.ROWS - 1, layer: 'body', source: 'terrain', load };
        if (p.layer === 'slag') {
          if (!slag || load > slag.load) slag = hit;
        } else if (!shard || load > shard.load) shard = hit;
      }
    }
    return { wet, slag, shard };
  }

  // 每辆车每个时刻只结算接触最强的热源，避免一条长履带按轮数重复扣血。
  function step(b, dt, api) {
    const d = b.ter.damage;
    if (b.ending) return;
    // 音画通知只读本局模拟时钟。受击限流不参与耐久、载荷或战斗随机序列。
    d.time = b.t;
    if (d.posts.length) structures(b, dt);
    if (!d.danger.length && !d.vents.some(v => v.life > 0)) return;
    for (const vent of d.vents) vent.life = Math.max(0, vent.life - dt);
    for (const s of [...b.allies, ...b.enemies]) {
      if (s.dead) continue;
      const { wet, slag, shard } = contact(s, d);
      // 碎玻璃与断木只磨实际压住碎片、向前碾动的底盘。按行程计一次磨损，停住或倒出不扣血。
      const forward = api.facesRight(s) ? 1 : -1;
      if (shard && !slag && s.dir === forward && s.vx * forward > 0) {
        s.scrape = (s.scrape || 0) + Math.abs(s.vx) * dt;
        if (s.scrape >= SA.K.CELL) {
          s.scrape -= SA.K.CELL;
          api.damage(s, null, shard, 2);
        }
      } else s.scrape = 0;
      s.immersion = wet >= 0.32 ? (s.immersion || 0) + dt : 0;
      if (s.immersion >= 0.55) {
        s.immersion = 1;
        s.submerged = true;
        api.kill(s, SA.Config.text('vehicle_b0272ae322c9'), 'ice');
        d.emit('terrainDamage', { action: 'sink', x: s.pivX, y: b.ter.at(s.pivX) });
        continue;
      }
      // 碾伤与浸水先更新本车姿态。只在本车本步首次遇到仍有压力的喷口时取一次模块外框。
      let boxes, hit = slag, heat = slag ? 125 : 0, amount = 5;
      for (const v of d.vents) if (v.life > 0) {
        const y = b.ter.at ? b.ter.at(v.x) : b.ter.ground[Math.round(v.x)];
        boxes ??= jetBoxes(s, api);
        const part = jetHit(b.ter, boxes, v, y);
        if (!part) continue;
        hit = part;
        heat = v.kind === 'gas' ? 235 : 165;
        amount = v.kind === 'gas' ? 7 : 4;
        if (v.kind === 'gas') break;
      }
      if (!hit) continue;
      s.heat += heat * dt;
      if (b.t >= (s.nextScald || 0)) {
        api.damage(s, null, hit, amount);
        s.nextScald = b.t + 0.25;
      }
    }
  }

  // 驾驶员只看自己承重的轮足。可开火时在危险带前刹车，已经压上则走较近的一端。
  // 没有远射手段的车可以硬闯炉渣，喷管泄压后立即恢复原来的行驶目标。
  function steer(ter, s, canShoot) {
    const d = ter.damage;
    if (s.routeLayer || s.airDuration || s.tip || !d.danger.length && !d.vents.length) return;
    let left = Infinity, right = -Infinity;
    for (const p of s.support?.points || s.floorContacts || []) if (p.load) {
      left = Math.min(left, p.x);
      right = Math.max(right, p.x);
    }
    if (left > right) return;
    const brake = Math.min(80, 14 + Math.abs(s.vx) * 0.48);
    function avoid(a, b, kind) {
      // 冰洞和炉渣的右沿已是安全列，朝内只需刹车。喷流按实体宽度判接触，两边都算。
      if ((kind ? left < b : left <= b) && right >= a) {
        if (kind === 'slag' && s.dir && !canShoot(s)) return;
        s.dir = right - a < b - left ? -1 : 1;
        return true;
      }
      const near = s.dir > 0 && a > right && a - right < brake || s.dir < 0 && b <= left && left - b < brake;
      if (near && (!kind || canShoot(s))) s.dir = 0;
    }
    for (const p of d.danger) if (!panel(p.kind) && avoid(p.left, p.right, p.kind)) return;
    for (const v of d.vents) if (v.life > 0 && avoid(v.x - 10, v.x + 10)) return;
  }

  // 每个支点只属于本局。桥面两端共用桥墩，一个断口会同时拉低两边的梁。
  // 坡脚则共用整座台地的承重，不在山体表面另放一堵挡弹墙。
  function supports(ter) {
    const d = ter.damage;
    function post(kind, x, y, max, tons, extra) {
      const p = { kind, x, y, top: y, max, hp: max, tons, load: 0, strain: 0, fall: 0, ...extra };
      d.posts.push(p);
      return p;
    }
    for (const upper of ter.upper) {
      const { x0, x1, h } = upper, w = x1 - x0, n = Math.max(1, Math.round(w / 180));
      let a;
      for (let i = 0; i <= n; i++) {
        const x = Math.round(x0 + (w - 14) * i / n) + 7, floor = ter.ground[x];
        const b = post('pier', x, floor - h, 126, 7.5, { floor, drop: h - 26 });
        if (a) d.spans.push({ a, b, x0: i === 1 ? x0 : a.x, x1: i === n ? x1 : b.x });
        a = b;
      }
    }
    for (const roof of ter.roofs) {
      const x = (roof.x0 + roof.x1) / 2;
      post('arch', x, roof.y, 154, 0, { roof, drop: roof.h - 18, toes: [roof.x0 + 9, roof.x1 - 9] });
    }
    for (const h of ter.def.hills || []) {
      if (ter.tunnel || h.h < 40) continue;
      const mine = ter.id === 'mine', floor = ter.ground[Math.round(h.x)] + h.h;
      post(mine ? 'timber' : 'bank', h.x, floor - h.h, mine ? 116 : 160, mine ? 7 : 12,
        { floor, reach: h.w / 2, toes: [h.x - h.w * 0.36, h.x + h.w * 0.36] });
    }
    // 采石沟两岸分别失稳。按图纸顶台、内外坡脚定位，保留中间的原沟底和另一侧高地。
    if (ter.id === 'quarry' || ter.id === 'ridge') {
      const a = ter.points;
      for (const i of [2, a.length - 4]) {
        const x = (a[i].x + a[i + 1].x) / 2, l = a[i - 1].x, r = a[i + 2].x;
        post('chalk', x, a[i].y, 168, 12, { floor: a[i - 1].y, reach: (r - l) / 2 + 6, toes: [l + 42, r - 42] });
      }
    }
    // 两岸从外平台向潮滩取点。直坡在第一个内侧折点接平，旧白崖多一段短肩，第二点才是坡脚。
    // 裂纹、重炮命中范围和本岸沉降都跟随同一个坡脚，潮线仍由水面控制。
    if (ter.def.chalkBanks) {
      // 突围圆坡的实际高度取自本局接地线，受击纵深仍量到原岸脚。
      for (const { rim, toe } of ter.def.chalkBanks) {
        const x = ter.x0 + rim * G;
        const end = ter.x0 + toe * G;
        post('chalk', x, ter.at(x), 168, 12, { reach: 5 * G, toes: [end], drop: (ter.at(end) - ter.at(x)) * 0.5 });
      }
    } else if (ter.id === 'dover') {
      const a = ter.points;
      for (const [rim, edge, next] of [[a[1], a[2], a[3]], [a.at(-2), a.at(-3), a.at(-4)]]) {
        const toe = edge.y === next.y ? edge : next;
        post('chalk', rim.x, rim.y, 168, 12, { reach: 5 * G, toes: [toe.x], drop: (toe.y - rim.y) * 0.5 });
      }
    }
    // 断桥两侧的砖券已相互分离。向内的断面是受击点，岸上梁根不动，河心和对岸不随本跨下沉。
    if (ter.id === 'cutwater') for (const [root, end, lip] of [[16.4, 21.77, 22.67], [32, 27.72, 26.73]]) {
      const x = ter.x0 + end * G, anchor = ter.x0 + root * G;
      post('abutment', x, ter.at(x), 146, 8, { anchor, lip: ter.x0 + lip * G, toes: [x], drop: 108 });
    }
    // 屋顶花窗和脚下玻璃各有独立耐久。只在图纸划出的弱板上建立承重点，不占用普通掩体。
    for (const { kind, l, r } of ter.def.beds || []) if (panel(kind)) {
      const x = ter.x0 + (l + r) * G / 2, glass = kind === 'glass';
      post(kind, x, ter.at(x), glass ? 44 : 62, glass ? 3.6 : 4.5, { reach: (r - l) * G / 2 });
    }
    // 深渊矿井的冷壳覆盖实际热渣床。整车重量仍由真实轮足分配，轻车可停留，
    // 重履带持续压住完整壳体才会压穿。其他矿渣丘继续沿用原有炮击开口。
    if (ter.id === 'pithead') for (const { kind, l, r } of ter.def.beds || []) if (kind === 'slag') {
      const x = ter.x0 + (l + r) * G / 2;
      post('slag', x, ter.at(x), 96, 5.8, { reach: (r - l) * G / 2, x0: ter.x0 + l * G, x1: ter.x0 + r * G });
    }
    // 薄冰分块承重。图纸没划厚冰岸的旧运河按连续薄冰处理。普通车可以快速通过整块冰面。
    const beds = ter.def.beds || (ter.def.materials || []).filter(m => m[2] === 'ice').map(([l, r]) => ({ l, r, kind: 'ice' }));
    for (const bed of beds) if (bed.kind === 'ice') {
      const left = ter.x0 + bed.l * G, width = (bed.r - bed.l) * G;
      const count = Math.ceil(width / 200) | 1, reach = width / (count * 2);
      // 邻块用同一道接缝分载。两块分别从中心加减半宽，舍入误差会漏掉或重复计算正好踩缝的脚轮。
      for (let i = 0; i < count; i++) {
        const x = left + (i * 2 + 1) * reach;
        post('ice', x, ter.at(x), 1, 6, { reach, x0: left + width * i / count, x1: left + width * (i + 1) / count });
      }
    }
    // 卷扬引桥、悬轨和岩肩沿用既有机关的实际支柱。命中、顶推与落石都由机关结算一次耐久，
    // 此处只观察同簇最后一件是否已脱离地面。悬吊的配重、铁帘和丝网不计入基础。
    if (['railway', 'hoist', 'escarpment', 'hadrian'].includes(ter.id)) {
      const groups = new Map();
      // 崖上的孤石和松散岩屑不承受整段岩肩的重量。
      for (const c of ter.solids) if (!c.role && c.tier && !c.loose && !c.strikeOnly) {
        if (!groups.has(c.key)) groups.set(c.key, []);
        groups.get(c.key).push(c);
      }
      for (const members of groups.values()) {
        const x = (members[0].x0 + members.at(-1).x1) / 2, iron = members[0].kind === 'iron';
        post(iron ? 'girder' : members[0].kind, x, ter.at(x), 1, 0,
          { members, reach: iron ? 242 : 192, drop: iron ? 50 : 34 });
      }
    }
  }

  // 桥上车轮和桥下射击都取这两根实梁的当前端点，桥面不会随桥下的弹坑起伏。
  const deckY = (span, x) => span.a.y + (span.b.y - span.a.y) * (x - span.x0) / (span.x1 - span.x0);
  function upper(ter, x) {
    const span = ter.damage.spans.find(p => x >= p.x0 && x <= p.x1);
    if (span) return deckY(span, x);
    for (const ramp of ter.ramps) if (x >= ramp.x0 && x <= ramp.x1) {
      const left = ter.damage.spans.find(p => p.x0 === ramp.x1);
      const end = left ? left.a : ter.damage.spans.find(p => p.x1 === ramp.x0)?.b;
      if (!end) continue;
      const base = ter.ground[left ? ramp.x0 : ramp.x1];
      return base + (end.y - base) * (left ? x - ramp.x0 : ramp.x1 - x) / (ramp.x1 - ramp.x0);
    }
    return null;
  }

  // 把飞行弦减去桥面斜率，再复用原有的矩形扫掠。低射能穿桥孔，高抛能打中梁面。
  function bridgeHit(ter, x, y, X, Y, r, boxTime) {
    const d = ter.damage, dx = X - x, dy = Y - y;
    let best;
    function test(x0, x1, y0, y1, slope, kind, support) {
      const t = boxTime(x, y - slope * (x - x0), dx, dy - slope * dx, r, x0, y0, x1, y1);
      if (!Number.isFinite(t) || best && t >= best.t) return;
      const px = Math.max(x0, Math.min(x1, x + t * dx)), py = y + t * dy;
      const post = kind === 'pier' ? support : px < (x0 + x1) / 2 ? support.a : support.b;
      const cover = { kind, x0, x1, y0, y1, post };
      best = { t, x: px, y: Math.max(y0 + slope * (px - x0), Math.min(y1 + slope * (px - x0), py)),
        result: { cover }, key: 'bridge-' + post.x };
    }
    for (const p of d.posts) if (p.kind === 'pier' && p.hp > 0)
      test(p.x - 7, p.x + 7, p.y + 9, p.floor, 0, 'pier', p);
    for (const span of d.spans) {
      const { a, b, x0, x1 } = span;
      test(x0, x1, a.y, a.y + 10, (b.y - a.y) / (x1 - x0), 'deck', span);
    }
    return best;
  }

  // 断裂时按当前地面取碎屑起点，坡顶可能早已被削低。桥墩和洞拱仍断在上层，
  // 不能把梁端或拱顶本身的高度改成桥下、洞内的地面。
  const groundY = (ter, x) => ter.at ? ter.at(x) : ter.ground[Math.round(x)];
  function fracture(ter, p, force) {
    if (!p.hp) return;
    const before = p.hp;
    p.hp = Math.max(0, p.hp - force);
    const y = p.roof || p.kind === 'pier' ? p.y : groundY(ter, p.x);
    const d = ter.damage, time = d.time || 0;
    if (p.hp) {
      // 同一结构的连射只稀疏发出实扣通知，耐久仍逐发结算。主断裂永不被限流吞掉。
      if (p.hp < before && time >= (p.chipAt || 0)) {
        p.chipAt = time + 0.12;
        d.emit('terrainDamage', { action: 'chip', kind: p.kind, x: p.x, y,
          damage: before - p.hp, integrity: p.hp / p.max, width: p.reach || 98 });
      }
      return;
    }
    d.emit('terrainDamage', { action: 'fracture', kind: p.kind, x: p.x, y, integrity: 0, width: p.reach || 98 });
  }
  function strike(ter, id, cover, x, strength = 1) {
    const d = ter.damage, gun = SA.MODULES[id];
    if (!d || !(gun?.dmg >= 60)) return;
    const p = cover.post || d.posts.find(q => q.roof === cover && q.toes.some(toe => Math.abs(toe - x) <= 45));
    if (p) fracture(ter, p, gun.dmg * strength * (cover.kind === 'deck' ? 0.72 : 1));
  }

  // 只缩小单个支点写入地基的范围。断桥台和白崖两侧不等宽，断拱还要算上整个拱顶。
  // 边界是否包含、挖深与碎砖的叠加仍由各材质判定，之后的整场回填顺序不变。
  function fallReach(p) {
    if (p.kind === 'ice') return p.reach + 32;
    if (p.kind === 'abutment') return Math.max(Math.abs(p.anchor - p.x), Math.abs(p.lip - p.x));
    if (p.kind === 'chalk' && p.drop && p.toes) return Math.max(p.reach, Math.abs(p.toes[0] - p.x));
    return p.reach || 98 + (p.roof ? (p.roof.x1 - p.roof.x0) / 2 : 0);
  }

  // 水箱余量和模块战损已计入实时吨位。按实载轮足的位置给梁两端分力，短暂冲过与长期压桥分开。
  function structures(b, dt) {
    const ter = b.ter, d = ter.damage;
    for (const p of d.posts) p.load = 0;
    for (const s of [...b.allies, ...b.enemies]) {
      if (s.dead || s.airDuration || s.tip) continue;
      // 轮足的分力已扣除车头刃口托住的部分。那份重量只压刃口下方的结构，不重复压轮足。
      const points = s.support?.points || s.floorContacts || [];
      const contacts = s.support?.brace ? [...points, s.support.brace] : points;
      for (const { x, load } of contacts) if (load) {
        const tons = s.mass * load;
        if (s.routeLayer) {
          const span = d.spans.find(u => x >= u.x0 && x <= u.x1);
          if (!span) continue;
          const k = (x - span.x0) / (span.x1 - span.x0);
          span.a.load += tons * (1 - k);
          span.b.load += tons * k;
        } else for (const p of d.posts) {
          if (p.kind === 'abutment') {
            const u = (x - p.anchor) / (p.x - p.anchor);
            if (u > 0 && u <= 1.12) p.load += tons * Math.min(1, u);
          } else if (p.kind === 'ice') {
            if (x < p.x0 || x >= p.x1) continue;
            const q = sample(d, x);
            // 炮击和熔冰会先削弱承重。已经打通的冰洞只进入浸水判定，不能继续分担车重。
            if (!q?.exposed) p.load += tons * (1 + (q ? q.depth / q.reveal : 0));
          } else if (p.kind === 'slag') {
            if (!p.hp || x < p.x0 || x >= p.x1) continue;
            const q = sample(d, x);
            // 露出的热渣已不能承担冷壳的重量。先被炮击削薄的壳体按相同厚度修正计载。
            if (!q?.exposed) p.load += tons * (1 + (q ? q.depth / q.reveal : 0));
          } else if (p.reach && x >= p.x - p.reach && x < p.x + p.reach) {
            if (panel(p.kind) && !p.hp) continue;
            p.load += tons;
          }
        }
      }
    }
    // 弯载取本步开始时的实载。旧断板已排除，新断板仍分担这一步，避免先结算的一侧卸掉另一侧的载荷。
    let update = false, landed;
    for (const p of d.posts) {
      if (p.hp && p.members && !p.members.some(c => c.hp > 0)) fracture(ter, p, p.hp);
      if (p.hp && p.tons) {
        const limit = p.tons * (0.3 + 0.7 * p.hp / p.max);
        let load = p.load;
        if (p.kind === 'glass' && load) for (const q of d.posts)
          if (q !== p && q.kind === 'glass' && q.load && Math.abs(q.x - p.x) <= p.reach + q.reach + G) load += Math.min(p.load, q.load) * 0.5;
        p.strain = Math.max(0, p.strain + dt * (load > limit ? load / limit - 0.75 : -1));
        if (p.kind === 'ice' || p.kind === 'slag') {
          // 跨过真实失稳进程的三档才通知一次。只有完全卸载、应力归零后允许重新发声，
          // 不为预警延长倒计时，也不因玩家是否看到裂纹而改变断裂时刻。
          const stage = p.strain >= 0.34 ? 3 : p.strain >= 0.2 ? 2 : p.strain >= 0.07 ? 1 : 0;
          if (!p.strain) p.warnStage = 0;
          if (stage > (p.warnStage || 0)) {
            p.warnStage = stage;
            d.emit('terrainDamage', { action: 'strain', kind: p.kind, stage,
              strain: Math.min(1, p.strain / 0.46), load, limit, x: p.x, y: groundY(ter, p.x), width: p.reach });
          }
        }
        if (p.strain > 0.46) fracture(ter, p, p.max);
      }
      if (p.hp || p.fall >= 1) continue;
      if (!d.grid) prepare(ter);
      update = true;
      p.fall = Math.min(1, p.fall + dt / (p.kind === 'ice' || panel(p.kind) ? 0.14 : 0.56));
      const k = p.fall ** 2;
      if (p.drop && p.kind !== 'pier') p.y = p.top + p.drop * k;
      if (p.roof) p.roof.y = p.y;
      // 断墩和断拱在下层堆起碎砖。土台回落到原坡脚以上，保留一段可翻越的硬质废墟。
      const radius = fallReach(p);
      for (let i = leftColumn(d.grid, p.x - radius); i < d.grid.length; i++) {
        const q = d.grid[i];
        if (q.x - p.x > radius) break;
        const dx = Math.abs(q.x - p.x);
        if (panel(p.kind)) {
          if (dx < p.reach) q.depth = q.limit * k;
          continue;
        }
        if (p.kind === 'slag') {
          // 只揭开图纸内这块冷壳。相邻腐木、货台与岩脚不随热渣床沉降。
          if (q.x >= p.x0 && q.x < p.x1 && q.bed === 'slag')
            q.depth = Math.max(q.depth, Math.min(q.limit, (q.reveal + 6) * k));
          continue;
        }
        if (p.kind === 'ice') {
          // 两岸交界都保留厚冰承座。表面可以挖浅痕，压垮邻块不能再带低未穿水的岸线。
          if (q.layer === 'deep' && dx <= radius && q.limit >= q.reveal)
            q.depth = Math.max(q.depth, Math.min(q.limit, 17 * k));
          continue;
        } else if (p.kind === 'abutment') {
          const u = (q.x - p.anchor) / (p.x - p.anchor);
          if (u < 0 || (q.x - p.lip) * (p.x - p.anchor) >= 0) continue;
          const floor = ter.works.water.pools[0].y + 42;
          q.base = q.origin + Math.max(0, Math.min(p.drop * Math.min(u, 1), floor - q.origin)) * k;
        } else if (p.members || p.kind === 'chalk' && p.drop) {
          // 崖顶的后坡收进平台，前坡一直连到受击坡脚。古墙则只在最后一块墙石倒下后沉降。
          const toe = p.toes?.[0];
          const reach = p.toes && (toe - p.x) * (q.x - p.x) > 0 ? Math.abs(toe - p.x) : p.reach;
          if (dx >= reach) continue;
          q.base = q.origin + p.drop * (1 - dx / reach) * k;
        } else if (p.reach) {
          if (dx > p.reach || q.origin >= p.floor - 0.1) continue;
          // 单桥挑战能把桥架在土台上。地基的沉降与碎砖的堆高分别记录，先拆哪一层都不抹掉另一层。
          q.sink = (p.floor - q.origin) * 0.72 * k;
          q.base = q.origin + q.sink - (q.heap || 0);
          if (q.heap) continue; // 上面已有碎砖，保留砖面的断口材质。
        } else {
          const dist = p.roof ? Math.max(0, dx - (p.roof.x1 - p.roof.x0) / 2 + 40) : dx;
          if (dist >= 98) continue;
          q.heap = Math.max(q.heap || 0, (1 - dist / 98) * 26 * k);
          q.base = q.origin + (q.sink || 0) - q.heap;
        }
        q.rubble = p.kind;
      }
      if (p.fall === 1) {
        if (p.roof) ter.roofs.splice(ter.roofs.indexOf(p.roof), 1);
        (landed ||= []).push(p);
      }
    }
    if (update) rebuild(ter, true);
    // 回填会改变城垛和桥头的实际落差。碎屑与落地声取回填后的接地线。
    if (landed) for (const p of landed) {
      // 所有梁本步下落完毕后再传一跨冲击。左右邻墩若同时断裂，都从下一步开始垮塌。
      for (const s of d.spans) if (s.a === p || s.b === p) fracture(ter, s.a === p ? s.b : s.a, 34 + p.load * 4);
      const y = groundY(ter, p.x);
      if (p.members || panel(p.kind)) p.y = y;
      d.emit('terrainDamage', { action: 'collapse', kind: p.kind, x: p.x, y, integrity: 0, width: p.reach || 98 });
    }
  }

  // 单桥挑战也能架在旧矿山、土坡和隧道上。保留桥下逐像素原坡，直接按横坐标索引，
  // 避免空中每一段弹道都从地图左端扫描。桥面仍单独由承重梁决定。
  function refreshBridgeBed(ter) {
    const d = ter.damage, bed = d.bed;
    // 完好桥墩锚在深层，土台垮塌只露出原先埋住的墩脚，梁面不会跟着土层移动。
    // 断墩按原落程加上本地沉降和挖深落向碎砖，落定后梁端随残骸表面一起变化。
    for (const p of d.posts) if (p.kind === 'pier') {
      p.floor = ter.ground[p.x];
      if (p.fall === 1) p.y = p.floor;
      else if (p.fall) {
        const q = sample(d, p.x);
        p.y = p.top + (p.drop + (q.sink || 0) + q.depth) * p.fall ** 2;
      }
    }
    let peak = Infinity;
    const ground = ter.ground, points = bed.points, len = ter.len;
    for (let x = 0; x <= len; x++) {
      const p = points[x] ||= { x, y: 0, slope: 0, norm: 1 };
      p.y = ground[x];
      const slope = x < len ? ground[x + 1] - p.y : 0;
      // 按本次实高逐点更新。平移或未受波及的路段坡度不变，可沿用原来的法线长度。
      if (slope !== p.slope) {
        p.slope = slope;
        p.norm = slope ? Math.hypot(1, slope) : 1;
      }
      if (p.y < peak) peak = p.y;
    }
    bed.peak = peak;
  }

  function attach(ter, emit, sweep) {
    ter.damage = { grid: null, revision: 0, danger: [], vents: [], posts: [], spans: [], emit };
    // 这四场的首末两岸铺同一种底材。先记住完好岸面，烧黑图纸边缘不会熏黑整条退路。
    if (ter.id === 'floe' || ter.id === 'ford' || ter.id === 'hadrian' || ter.id === 'dover')
      ter.damage.bank = ter.materialAt(ter.x0);
    supports(ter);
    if (ter.damage.spans.length) {
      ter.damage.bed = { pixel: true, points: [], solids: [...ter.rocks, ...ter.crates],
        at: x => ter.ground[Math.max(0, Math.min(ter.len, Math.round(x)))] };
      refreshBridgeBed(ter);
    }
    // 只在有连续碰撞轮廓的场地查询遮挡。旧像素地面的普通弹坑沿用原始喷高。
    if (ter.points || ter.damage.bed) ter.damage.sweep = sweep;
    return ter;
  }

  // 公开目录从独立样场取可塑地面，实弹也使用同一个承重条件。
  function looseSoil(ter, column) {
    if (!column.limit || column.pier?.hp || column.platform || panel(column.bed)) return false;
    if (!column.footing) return true;
    if (ter.solids) return !ter.solids.includes(column.footing);
    return !!column.footing.dead;
  }
  function hasLooseSoil(ter) {
    if (!ter.damage) return false;
    if (!ter.damage.grid) prepare(ter);
    return ter.damage.grid.some(column => looseSoil(ter, column));
  }

  // 可组合的地形作用使用现有地基、坡度和承重点。正深度先削去堆土，再开挖到本场地层上限。
  // 负深度先填坑，余量成为隆起。只改变本局地表副本，不能撬开固定梁、桥墩或仍承重的基础。
  function sculpt(ter, x, y, radius, depth) {
    const soil = ter.damage;
    if (!soil || !depth || outside(ter, x)) return false;
    if (!soil.grid) prepare(ter);
    let changed = false;
    const center = sample(soil, x);
    if (!center) return false;
    for (const column of soil.grid) {
      if (!looseSoil(ter, column)) continue;
      const distance = Math.hypot(column.x - x, column.base + column.depth - y);
      if (distance >= radius) continue;
      const shape = (1 - (distance / radius) ** 2) ** 2;
      const original = column.base + (column.mound || 0);
      const offset = column.depth - (column.mound || 0) + depth * shape;
      const excavation = Math.min(column.limit, Math.max(0, offset));
      // 隆起不能挤出场景顶界，邻列在下一段按可承载斜率回填。
      const mound = Math.max(0, Math.min(original - G, -offset));
      if (mound === (column.mound || 0) && excavation === column.depth) continue;
      column.base = original - mound;
      column.mound = mound;
      column.depth = excavation;
      changed = true;
    }
    if (!changed) return false;
    function settleMound(column, edge) {
      if (!column.mound) return;
      const slope = Math.max(Math.abs(column.origin - edge.origin), Math.abs(column.x - edge.x) * 0.54);
      const fill = Math.min(column.mound, Math.max(0, edge.base - column.base - slope));
      column.mound -= fill;
      column.base += fill;
    }
    const grid = soil.grid;
    for (let index = 1; index < grid.length; index++) settleMound(grid[index], grid[index - 1]);
    for (let index = grid.length - 2; index >= 0; index--) settleMound(grid[index], grid[index + 1]);
    rebuild(ter, true);
    soil.emit('terrainDamage', { action: 'sculpt', x, y, radius, depth, skin: center.skin });
    return true;
  }

  return { attach, impact, sculpt, hasLooseSoil, sample, road, step, steer, material, upper, bridgeHit, strike, fracture, jetTop };
})();
