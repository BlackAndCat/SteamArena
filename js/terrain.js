// 分段地形的尺寸一律按改装台大格填写，进入战斗时只换算一次。
// 规则坐标向下为正，图纸高度向上为正。场外接回原有平地，转角不重定位物体。
window.SA = window.SA || {};
SA.Terrain = (() => {
  const g = 2 * SA.K.CELL;

  // 普通采石沟保留一百二十像素开口与十二像素落差，出口各放缓五像素。
  // 双节短腿从沟底换到远岸时不用一帧收尽悬挂。旧稿及其余试验段单独指定岸坡。
  function quarry(width = 2.5, depth = 0.25, bank = 41 / g, height = 1.8, innerRun = 6.25) {
    const left = 24 - width / 2, right = 24 + width / 2;
    const ditch = depth ? [[left, 0], [left + bank, -depth], [right - bank, -depth], [right, 0]] : [];
    // 低位机枪和高抛火炮共用射位，按新悬挂的实弹落点抬高顶台，保留原稿用于回放。
    return { id: 'quarry', name: SA.TERRAINS.hills.name, gaps: depth ? [[left, right]] : [],
      profile: [[0, 0], [6, 0], [12, height], [22 - innerRun, height], [22, 0], ...ditch,
      [26, 0], [26 + innerRun, height], [36, height], [42, 0], [48, 0]], frontGap: 36 * g };
  }
  // 正式窄场使用原有 1280 像素边界与 400 像素出生间距。以下图纸从场心向两侧量大格，
  // 外沿各留两整格平路给转角。坐标统一转换到与双坡相同的图纸原点，长试验场维持原尺寸。
  function arena(id, name, profile, materials, gaps = [], solids = []) {
    const half = (640 - 2 * g) / g;
    const shift = ([l, r, ...rest]) => [half + l, half + r, ...rest];
    return { id, name: SA.TERRAINS[id]?.name || SA.TERRAINS[name].name,
      profile: [[0, 0], ...profile.map(([x, h]) => [half + x, h]), [2 * half, 0]],
      materials: materials.map(shift), gaps: gaps.map(shift),
      solids: solids.map(piece => ({ ...piece, x: half + piece.x })) };
  }

  const courses = {
    ...SA.TerrainFields,
    // 普通沟和填平对照的内坡各延长四分之一格，保留原射位的坡顶遮挡和反坡射界。
    quarry: () => quarry(), ridge: () => quarry(0, 0),
    // 半格断口留二十像素平底，跨不过的短腿仍能踏实。宽沟出口与断口都用八格内坡。
    short: () => quarry(0.5, 0.1, 2 / g, 1.8, 8), wide: () => quarry(4, 0.25, 1, 1.8, 8),
    // 原稿、八像素尖底断口与半格深沟仍可在试驾中逐个重放。
    original: () => quarry(2.5, 0.25, 0.75, 1.5, 6), notch: () => quarry(0.5, 1 / 6, 0.25, 1.8, 6),
    deep: () => quarry(2.5, 0.5, 0.75, 1.8, 6),
    // 西肩露出能停车的岩台，东肩在长陡坡下另落一级。峰顶保留低炮制动和反击的距离。
    spur: () => ({ id: 'spur', name: SA.TERRAINS.hills.name, relief: true, frameHull: true, frontGap: 36 * g,
      profile: [[0, 0], [7.25, 0], [13.25, 2.65], [17.25, 2.65], [23.25, 5.1875], [28.25, 5.1875],
        [35.25, 1.625], [38.25, 1.625], [41.25, 0], [48, 0]],
      beds: [{ kind: 'bedrock', l: 15.25, r: 17.25 }],
      solids: [{ x: 14.62, w: 0.52, h: 0.38, kind: 'basalt', tier: 1, loose: true },
        { x: 15.57, w: 1.08, h: 0.64, kind: 'basalt', tier: 1, loose: true },
        { x: 16.29, w: 0.29, h: 0.28, kind: 'basalt', tier: 1, loose: true },
        { x: 35.8, w: 0.66, h: 0.4, kind: 'basalt', tier: 1, loose: true },
        { x: 38.67, w: 0.98, h: 0.62, kind: 'basalt', tier: 1, loose: true }] }),
    // 十格盆底给低位车辆横移。两端土肩拦住低射线，露出的车顶仍能被瞄准。
    basin: () => ({ id: 'basin', name: SA.TERRAINS.hills.name, relief: true, frameHull: true, frontGap: 36 * g,
      profile: [[0, 0], [6.5, 0], [11, 1.625], [13, 1.625], [19, -0.625], [29, -0.625],
        [35, 1.625], [37, 1.625], [41.5, 0], [48, 0]] }),
    // 代表车长两格、高三格，首件矮墙宽半格、高一格半。平直试验段允许最长炮从两侧完全退出。
    wall: () => ({ id: 'wall', name: SA.TERRAINS.flat.name, frontGap: 36 * g, profile: [[0, 0], [48, 0]],
      materials: [[8, 40, 'stone']], solids: [{ x: 24, w: 0.5, h: 1.5, kind: 'brick' }] }),
    // 伐倒的树身横在树桩西侧，东侧散落劈开的枝段。中间老桩可顶断，两头的木料不拦住转角。
    logging: () => arena('logging', 'mud', [[-3.9, 0], [-2.15, 0.42], [1.45, 0.42], [3.75, 0]],
      [[-8, -0.05, 'grass'], [-0.05, 1.5, 'mud'], [1.5, 8, 'grass']], [],
      [{ x: -0.4, w: 0.6, h: 1.3, kind: 'trunk', tier: 2 },
        { x: -1.47, w: 1.31, h: 0.48, kind: 'log', tier: 1, loose: true },
        { x: 0.26, w: 0.63, h: 0.32, kind: 'log', tier: 1, loose: true },
        { x: 1.02, w: 0.72, h: 0.21, kind: 'log', tier: 1, loose: true },
        { x: -10.25, w: 1.32, h: 0.39, kind: 'log', tier: 1, loose: true },
        { x: -9.21, w: 0.61, h: 0.27, kind: 'log', tier: 1, loose: true },
        { x: 9.89, w: 1.66, h: 0.52, kind: 'log', tier: 1, loose: true }]),
    // 厂房正中矮墙两侧各有 444 像素石台，完整十六子格车身和最长炮管一起退出也有余量。
    // 维修道留在平台外，短下坡和出口都接回原场高。实车矮墙降至 60 像素，仍能拦住贴地枪位。
    foundry: () => arena('foundry', 'yard',
      [[-11, 0], [-10.55, -0.16], [-10.1, -0.16], [-9.5, 0], [9.5, 0], [10.1, -0.16], [10.55, -0.16], [11, 0]],
      [[-11, 11, 'stone']], [], [{ x: 0, w: 0.5, h: 1.25, kind: 'brick' }]),
    // 冰面略低于两岸，出冰后仍有足够雪地消掉整车的惯性。
    canal: () => arena('canal', 'snow', [[-3.9, 0], [-2.55, -0.18], [2.55, -0.18], [3.9, 0]],
      [[-10, -2.7, 'snow'], [-2.7, 2.7, 'ice'], [2.7, 10, 'snow']]),
    // 水道仍为半格实测跨距的八成，两岸与一格宽的硬土墩等高。水下平底留 16.8 像素，
    // 让短腿在减速时也能放下整掌。真正踏入浅水的脚只获得沼泽抓地，跨到墩上才按干土算。
    marsh: () => arena('marsh', 'mud',
      [[-3.9, 0], [-2, -0.18], [-0.9, -0.18], [-0.875, -0.205], [-0.525, -0.205], [-0.5, -0.18],
       [0.5, -0.18], [0.525, -0.205], [0.875, -0.205], [0.9, -0.18], [2, -0.18], [3.9, 0]],
      [[-9, -0.9, 'grass'], [-0.9, -0.5, 'marsh'], [0.5, 0.9, 'marsh'], [0.9, 9, 'grass']],
      [[-0.9, -0.5], [0.5, 0.9]]),
  };

  // 正赛沿用原签的本地化名称。场边不相合、双足或长试验段均回退到原场，
  // 不改变章节边界、出生点或原车的接地方法。每次只取新副本，不改共享地形表。
  function raceProfile(id, terrain, bounds, a, b) {
    if (!Object.hasOwn(courses, id) || !SA.TERRAINS[terrain]) return null;
    if (bounds && (bounds.left !== 0 || bounds.right !== 1280)) return null;
    if (SA.V.bipedOf(a) || SA.V.bipedOf(b)) return null;
    const def = courses[id]();
    if (def.frontGap) return null;
    // 厂房石台从场心向两边各伸 9.5 格。车头离场心 200 像素，车尾到维修道只余 256 像素。
    // 同一张签换装后再量两辆实车，连侧挂一起算，放不下就沿用原场与原出生点。
    if (id === 'foundry') for (const v of [a, b]) {
      let left = SA.K.COLS, right = 0;
      SA.V.each(v, (cell, r, c) => {
        left = Math.min(left, c);
        right = Math.max(right, c + SA.fp(cell).w);
      });
      if ((right - left) * SA.K.CELL > 9.5 * g - 200) return null;
    }
    def.name = SA.TERRAINS[terrain].name;
    return def;
  }

  // 地表只改变牵引、制动和滚动阻力。小幅压缩量按脚轮分配，整段同材质时不附加俯仰。
  // 干土沿用旧车参数，急反向先制动至零。均匀试验段的长度、两侧助跑和回转净空相同。
  const surfaces = {
    dirt:  { pull: 1,    brake: 1,    roll: 1,    sink: 0 },
    grass: { pull: 0.96, brake: 0.94, roll: 1.08, sink: 0.3, reverse: 0.74 },
    mud:   { pull: 0.51, brake: 1.23, roll: 3.8,  sink: 2 },
    stone: { pull: 1.08, brake: 1.21, roll: 0.85, sink: 0 },
    snow:  { pull: 0.88, brake: 1.04, roll: 2.4,  sink: 1.3 },
    ice:   { pull: 0.57, brake: 0.39, roll: 0.4,  sink: 0 },
    marsh: { pull: 0.62, brake: 1.13, roll: 7.2,  sink: 1.6 },
  };
  for (const material of Object.keys(surfaces)) {
    const id = 'lane-' + material;
    courses[id] = () => ({ id, name: SA.TERRAINS.flat.name, frontGap: 36 * g,
      profile: [[0, 0], [48, 0]], materials: [[8, 40, material]] });
  }

  // 松煤只铺在运煤斗内，不单列试车跑道。抓地与沉降按每个实接点混合，不套用泥地改装。
  surfaces.coal = { pull: 0.64, brake: 0.89, roll: 3.2, sink: 2.4 };

  // 抓地和踏步预测都按本车真实的泥地保底算，不能让已经抵消滑移的底盘仍然缩步。
  const traction = (id, mudSpeed) => id === 'mud' ? Math.max(surfaces.mud.pull, mudSpeed) : surfaces[id].pull;
  // 每个实接点的载荷总和为一。载荷为零的摆动脚、悬空履带和接触区之外的地表不参与混合。
  // 悬挂压缩差相对重心作力矩拟合，前脚踏出软土时会先抬起，最后一只后脚离开后逐渐放平。
  function roadFor(ter, support, mudSpeed) {
    const { points, coverage, com } = support;
    let pull = 1, brake = 1, reverse = 1, roll = 1, torque = 0, variance = 0;
    for (const p of points) {
      p.material = p.load ? ter.materialAt(p.x) : null;
      if (!p.load || p.material === 'dirt') continue;
      const m = surfaces[p.material];
      // 步行履带和螺旋筒的泥速保底只抵消泥地造成的动力损失。全额保底时驱动恢复干土，
      // 部分保底按尚未抵消的阻力占比折算，不给坡度、制动和其他材质额外加成。
      p.pull = traction(p.material, mudSpeed);
      const drag = p.pull === m.pull ? 1 : (1 - p.pull) / (1 - m.pull);
      pull += p.load * (p.pull - 1);
      brake += p.load * (m.brake - 1);
      reverse += p.load * ((m.reverse ?? m.brake) - 1);
      roll += p.load * (m.roll - 1) * drag;
      torque += p.load * m.sink * (p.x - com);
    }
    if (support.stable && Math.abs(torque) > 1e-6) {
      for (const p of points) variance += p.load * (p.x - com) ** 2;
    }
    const pitch = variance > 1 ? clamp(torque / variance, -0.04, 0.04) : 0;
    // 材质混合用各轮在履带上的占比。对外提供整车载荷，完全卸载时不留轮印和打滑。
    if (support.brace) for (const p of points) p.load *= 1 - support.brace.load;
    return { top: 1, acc: pull * coverage, grip: pull * coverage, brake: brake * coverage,
      reverse: reverse * coverage, roll, pitch };
  }

  // 用同一项纵向滑移估计加速时的实际退脚量和下一步需要预留的腿长。
  const slipRatio = pull => Math.max(0, 1 - pull) * 0.5;
  // 车体惯性仍由战斗的动力方程处理。打滑只改变脚掌和链条相对路面的行程。
  // 石板一侧的脚仍锁定，只有实际承重且处于低摩擦面上的脚允许滑动，不能沿滑移跨过台阶。
  function slip(s, ter, travel, braking, reverse, pulling) {
    let slide = 0;
    for (const p of s.support.points) {
      if (!p.load || p.material === 'dirt') continue;
      const m = surfaces[p.material];
      const loss = braking ? Math.max(0, 1 - (reverse ? m.reverse ?? m.brake : m.brake))
        : pulling ? -slipRatio(p.pull) : 0;
      if (!loss) continue;
      const dx = travel * loss;
      if (p.spec) {
        const x = p.x + dx, r = p.spec.r, plane = ter.segment(p.x);
        if (ter.segment(x - r) !== plane || ter.segment(x + r) !== plane) continue;
        p.x = x; p.y = ter.at(x);
      }
      slide += p.load * dx;
    }
    return slide;
  }

  // 洞顶沿世界水平轴镜像，岩石和地面都落在各自折线的下方，可复用同一套扫掠和折点圆角。
  function contour(profile, x0, floor, sign) {
    const points = [];
    for (const [u, h] of profile) {
      const x = x0 + u * g, y = sign * (floor - h * g), prev = points.at(-1);
      if (prev?.x === x) continue; // 宽沟两端与外坡共用岸点。
      if (prev) prev.slope = (y - prev.y) / (x - prev.x);
      points.push({ x, y, slope: 0 });
    }
    function segment(x) {
      let lo = 0, hi = points.length;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (points[mid].x > x) hi = mid;
        else lo = mid;
      }
      return points[lo];
    }
    function at(x) {
      const p = segment(x);
      return p.y + p.slope * (x - p.x);
    }
    for (const p of points) p.norm = Math.hypot(1, p.slope);
    return { points, segment, at, peak: Math.min(...points.map(p => p.y)) };
  }

  // 轮廓与高度查询只用连续世界坐标。负坐标也属于场内，不能按画布宽度截断。
  function create(spec, center, floor) {
    const def = typeof spec === 'string' && Object.hasOwn(courses, spec) ? courses[spec]() : spec;
    if (!def?.profile) return null;
    const len = def.profile.at(-1)[0] * g, x0 = center - len / 2;
    const ground = contour(def.profile, x0, floor, 1);
    const vault = def.vault ? contour(def.vault, x0, floor, -1) : null;
    const gaps = (def.gaps || []).map(([l, r]) => ({ left: x0 + l * g, right: x0 + r * g }));
    // 玻璃分段与承重板共用图纸边界。机械足优先选梁座，履带按玻璃当前的实际标高承重。
    for (const b of def.beds || []) if (b.kind === 'glass')
      gaps.push({ left: x0 + b.l * g, right: x0 + b.r * g, beam: true });
    const materials = (def.materials || []).map(([l, r, material]) => ({ left: x0 + l * g, right: x0 + r * g, material }));
    // 长场的初始战区保留原宽，两头各接十二格退路。管道另留两座更长的装卸区。
    // 延伸段继承岸上的整幅底材，泥沟、玻璃、煤斗等局部材质仍先按原图纸命中。
    const apron = (def.relief ? def.runout ?? 12 : 2) * g;
    const bank = def.relief && materials.find(m => m.left <= x0 && m.right >= x0 + len);
    function materialAt(x) {
      for (const m of materials) if (x >= m.left && x < m.right) return m.material;
      return bank ? bank.material : 'dirt';
    }
    // 挡弹截面只描述实心部分，门窗与树冠之间不生成假矩形。坐标以各自的路面为基准。
    const solids = (def.solids || []).map((piece, i) => {
      const x = x0 + piece.x * g, w = piece.w * g / 2, base = ground.at(x) - (piece.base || 0) * g;
      return { x0: x - w, x1: x + w, y0: base - piece.h * g, y1: base,
        kind: piece.kind || 'brick', key: 'cover-' + (piece.group ?? i) };
    });
    return { id: typeof spec === 'string' ? spec : def.id, def, len, x0, ...ground, vault, gaps, materialAt, solids,
      // 谷底可能低于初始画布。弹丸仅在越过最低标高后清理，避免低处提前丢弹。
      shotBottom: Math.max(820, ...ground.points.map(p => p.y + 100)),
      bounds: { left: x0 - apron, right: x0 + len + apron }, frontGap: def.frontGap };
  }

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // 两脚的最大跨度只做初筛。具体一步是否跨过沟，要看落脚后的载荷和重心。
  function canSpan(spec, gap) {
    return gap.right - gap.left + 2 * spec.r <= spec.x[1] - spec.x[0] + 2 * spec.limit;
  }

  // 只在原定步点和可达的完整小平面上选脚心。跨岸的脚掌离沟沿另留一像素余量。
  // 一节腿不够长时不再搜对岸，按同样步序走近坡、沟底和远坡。
  function landing(p, ter, rest, target, massX, reach, spanBeams) {
    const { r, limit } = p.spec, lo = rest - reach, hi = rest + reach;
    const grade = ter.segment(rest).slope, height = ter.at(rest);
    let best = null, score = Infinity;
    const test = px => {
      if (px < lo || px > hi) return;
      const y = ter.at(px), tilt = ter.segment(px).slope;
      const gap = ter.gaps.find(d => px + r > d.left && px - r < d.right);
      // 两组腿交替托住车架时，可以让够不到横梁的脚先悬着。单组腿则保留落到玻璃上的退路。
      if (spanBeams && gap?.beam) return;
      // 定长腿在连续坡脚可以把整掌放到折点旁，不能为额外余量退到重心另一侧。
      // 沟边仍留足一像素；下沟贴坡或踏底都按真实半掌宽检查。
      const pad = (gap ? px > gap.left && px < gap.right : p.joint) ? r - 1 : r;
      if (Math.abs(ter.at(px - pad) - y + pad * tilt) > 0.01 ||
          Math.abs(ter.at(px + pad) - y - pad * tilt) > 0.01) return;
      const bridge = gap && canSpan(p.spec, gap);
      const dy = y - (height + grade * (px - rest));
      const value = Math.abs(px - target) + Math.abs(dy) * 0.8 + Math.abs(tilt) * 5
        + (bridge ? 2 * reach : 0) + ((target - massX) * (px - massX) < 0 ? 100 : 0);
      if (value < score) { score = value; best = px; }
    };
    test(clamp(target, lo, hi));
    test(clamp(massX + Math.sign(rest - massX) * 3, lo, hi));
    // 玻璃和铸梁齐平时，折线里没有板缝。只把完整落得下一掌的梁边加入候选，不放宽腿的行程。
    for (const d of ter.gaps) if (d.beam) { test(d.left - r - 1); test(d.right + r + 1); }
    for (const a of ter.points) if (a.x >= lo - r && a.x <= hi + r) {
      test(a.x - r); test(a.x + r);
      test(a.x - r + 1); test(a.x + r - 1);
    }
    // 找不到完整落点，或定长腿只能踩到重心的另一侧时，再用足弯膝余量找一次。
    if (reach < limit && (best == null || p.joint && (best - massX) * (target - massX) < 0))
      return landing(p, ter, rest, target, massX, limit, spanBeams);
    return best;
  }

  // 初次落脚和迈步都按前后髋距预估坡度。能跨两岸时先沿岸顶估算，实际承重仍由着地脚决定。
  function hipSlope(ter, spec, center) {
    const span = spec.x[1] - spec.x[0];
    const height = x => {
      const gap = ter.gaps.find(d => x > d.left && x < d.right && canSpan(spec, d));
      return gap ? ter.at(gap.left) : ter.at(x);
    };
    return (height(center + span / 2) - height(center - span / 2)) / span;
  }

  // 髋踝总长小于髋高的单节短腿，伸直后仍要收膝降车身。铲刃另有被动支点。
  function shortStairLeg(ter, feet, s) {
    const joint = feet[0].joint;
    return ter.def.stairs && feet.length === 4 && joint && joint.length < joint.dy && !s.frame.bucket;
  }

  // 按实际位移交替移动两组对角脚。下一对脚的可支撑距离由腿长和重心共同限制，
  // 上坡时后腿缩步，车架不能先越过尚未换下的前脚。换向只重算空中腿的目的地。
  function walk(model, s, ter, world, center, com, dt, endLoaded) {
    // 同帧碰撞分离只重算车架与现有脚掌的接触。保留上一步中心，让下一帧按净位移迈步，
    // 否则持续顶推时每次向后的微量修正都会重选摆脚，承重腿走到尽头仍等不到换脚。
    if (model.walking && dt === 0) return;
    const feet = model.feet, dx = center - (model.lastX ?? center);
    model.lastX = center;
    const kw = s.kw || 0, co = 1 / Math.hypot(1, kw), massX = com(kw);
    // 定长腿要为坡口的高差留出弯膝余量，伸缩腿只预留一个模拟步的位移。
    const reach = (p, cosine = co, slope = kw) => {
      if (p.joint) return p.spec.limit * 0.65 * cosine;
      // 多节低侧腿向下伸展时，行程沿车身横轴也有投影。把它从落点预算扣除，避免停步时两脚过伸。
      const down = endLoaded && (world(p.local) - center) * slope > 0 ? Math.abs(slope) * SA.MODULES.quad.susp.down : 0;
      return (p.spec.limit - 2 - down) * cosine;
    };
    // 停车和初次着地时，坡度会使重心偏离两髋中点。短腿若正好收在重心下，优先向本侧多探三像素。
    const plant = (p, rest, mass, slope = kw) => {
      const side = Math.sign(rest - center);
      const goal = side * (rest - mass) < (p.joint ? 3 : 0) ? mass + side * 3 : rest;
      // 陡坡上伸缩腿的后髋也可能越过重心。首次落脚时车架还没倾转，
      // 把髋位和横向行程一起投到预计坡面上，避免把踩不到的远处折点选作支脚。
      if (!p.joint && goal !== rest) {
        const c = 1 / Math.hypot(1, slope);
        return landing(p, ter, center + (rest - center) * c / co, goal, mass, reach(p, c, slope), feet.length > 4);
      }
      return landing(p, ter, rest, goal, mass, reach(p), feet.length > 4);
    };
    // 全脚悬空时旧锁点已不传力。摆脚继续收回，其他脚按当前髋位找落点，
    // 避免长车在收步期间被身后的旧锁点和前铲反复撬起。
    if (!model.walking || (s.support?.air && (!model.step || s.frame.bucket))) {
      const slope = hipSlope(ter, feet[0].spec, center) * SA.MODULES.quad.susp.follow, initial = com(slope);
      for (const p of feet) if (!p.swing) {
        const rest = world(p.local), x = plant(p, rest, initial, slope);
        p.x = x ?? rest; p.wait = x == null;
        p.lift = p.wait ? 2 : 0; p.y = ter.at(p.x) - p.lift; p.swing = false;
      }
      model.walking = true;
    }
    // 全脚失载时的水平余速不算一步。让摆脚按停车时的节奏落回身下，踏实后再按新位移迈步。
    // 活动桥面将脚和车架分别投影回世界坐标，浮点尾差不应让停住的机械足假走一步。
    const dir = s.support?.air || (ter.works?.motion && Math.abs(dx) < 1e-8) ? 0 : Math.sign(dx);
    if (dir && (!model.step || model.step.lower || dir !== model.step.dir)) {
      let pair = model.step?.pair ?? model.nextPair ?? (dir === (s.side === 'p' ? 1 : -1) ? 0 : 1);
      if (!model.step && model.dir && model.dir !== dir) {
        // 停稳再反向时先提离行驶前方较远的那一对，另一对继续托住重心。
        const ahead = [-Infinity, -Infinity];
        for (const p of feet) if (!p.air) ahead[p.pair] = Math.max(ahead[p.pair], dir * (p.x - massX));
        pair = ahead[0] > ahead[1] ? 1 : 0;
      }
      // 坡折处若计划留地的一对脚只能单边承重，优先交换摆动对。找不到完整落掌时
      // 仍按原步序探脚，不能把等待中的脚当作支撑，也不能让整车永久停在棱上。
      if (!model.step && feet.some(p => p.wait) && !s.support?.stable) {
        const holds = pair => {
          let lo = Infinity, hi = -Infinity;
          for (const p of feet) if (p.pair === pair && !p.air && !p.wait) {
            lo = Math.min(lo, p.x - p.spec.r); hi = Math.max(hi, p.x + p.spec.r);
          }
          return lo <= massX && massX <= hi;
        };
        if (!holds(1 - pair) && holds(pair)) pair = 1 - pair;
      }
      // 倒出时低侧脚若只剩一只承重，先送另一组去接，不把过伸的空脚当作支撑。
      if (!model.step && endLoaded && s.support && !s.support.stable && dir * (s.support.com - center) < 0) {
        const p = feet.find(q => q.load && !q.air);
        if (p) pair = 1 - p.pair;
      }
      // 刹车末段每帧移动不足半个最短步时，若另一对脚还托不住重心，就先保留四脚站姿。
      // 只延后下一次提脚，已经离地的脚照常走完，锁在地上的脚不随车架前移。
      if (!model.step && s.roadBrake && Math.abs(dx) <= 0.25 && s.support?.stable) {
        let lo = Infinity, hi = -Infinity;
        for (const p of feet) if (p.pair !== pair && !p.air) {
          lo = Math.min(lo, p.x); hi = Math.max(hi, p.x);
        }
        if (massX < lo || massX > hi) return;
      }
      // 跨阶时若另一对的后脚已超出水平行程、前脚还够不到踏面，就先留住原支脚。
      // 只在靠近已对准的锁点时等。双脚都未落准、越过锁点或已开始摆脚时照常换步。
      if (!model.step && shortStairLeg(ter, feet, s) && feet.some(p => p.pair === pair && !p.air) &&
          feet.some(p => p.pair !== pair && dir * (world(p.local) - p.x) > p.spec.limit) &&
          feet.some(p => p.pair !== pair && !p.wait && p.air && dir * (p.x - world(p.local)) > 0)) return;
      model.dir = dir;
      let stride = SA.LEGLAB.quadStride(Math.abs(s.vx)), length = Infinity, front = -Infinity;
      let braced = false;
      for (const p of feet) {
        stride = Math.min(stride, reach(p));
        if (p.pair !== pair) {
          // 起步时脚掌会相对冰、泥向后滑。按该脚在本地面最大滑动量缩短这一步，
          // 否则车身还没走完原步长，承重腿就已被滑动拉过行程上限，下一对脚还悬在空中。
          const pull = traction(ter.materialAt(p.x), s.buildBonuses?.mudSpeed || 0);
          const rate = 1 + slipRatio(pull);
          const room = (reach(p) + dir * (p.x - world(p.local))) / rate;
          length = Math.min(length, room);
          if (p.joint && p.load && room <= 3 * Math.abs(dx)) braced = true;
          front = Math.max(front, (dir * (p.x - massX) - 2) / rate);
        }
      }
      // 标记支撑腿剩余行程只够三帧的短步。即使贴着岸边，也保留抬脚、越过、落脚的过程。
      const shortStep = length <= 3 * Math.abs(dx);
      length = Math.max(0.5, 3 * Math.abs(dx), Math.min(length, front, 2 * stride));
      model.step = { pair, dir, length, stride, u: 0, shortStep, braced };
      // 本帧的路程已经计入步相，预测落地位置时不再重复前进。
      const travel = dir * length - dx, end = center + travel;
      // 到达坡脚前先按前后排髋距估计下一个重心，不能把后脚放到未来重心的前面。
      const slope = hipSlope(ter, feet[0].spec, end);
      const mass = travel + (dir > 0 ? Math.min : Math.max)(massX, com(slope));
      for (const p of feet) if (p.pair === pair) {
        const rest = world(p.local) + travel;
        const trailing = dir * (rest - end) < 0;
        const goal = rest + dir * (trailing ? clamp(dir * (mass - rest) - 6, -stride, stride) : stride);
        p.from = p.x; p.fromY = p.y; p.swing = true;
        const to = landing(p, ter, rest, goal, mass, reach(p), feet.length > 4);
        p.to = to ?? rest; p.miss = to == null;
      }
    }
    const step = model.step;
    if (!step) return;
    // 松手后把未走完的半步放回身下，不让脚长时间停在空中。原地修正碰撞不算松手。
    if (!dir && dt && !step.lower) {
      step.lower = true;
      for (const p of feet) if (p.swing) {
        const rest = world(p.local);
        const to = plant(p, rest, massX);
        p.from = p.x; p.fromY = p.y; p.to = to ?? rest; p.miss = to == null;
      }
      step.u = 0;
    }
    // 制动时，低抓地或定长承重腿只剩三帧行程的最短步要按时收完。
    const brake = step.shortStep && dt > 0 && dir && s.roadBrake && s.support &&
      (step.braced || s.support.road.grip < s.support.coverage);
    const advance = brake ? 1 / 3 : Math.min(1 / 3, Math.abs(dx) / step.length);
    step.u = Math.min(1, step.u + (step.lower ? dt * 9 : advance));
    if (step.u > 1 - 1e-8) step.u = 1;
    const u = step.u, ease = u * (0.5 + u * (1.5 - u));
    for (const p of feet) if (p.swing) {
      const rest = world(p.local), span = p.spec.limit;
      p.x = clamp(p.from + (p.to - p.from) * ease, rest - span, rest + span);
      const y = ter.at(p.x);
      // 跨过凸缘时，脚尖抬到地面与两端连线中较高处。收脚时仍从当前高度起算。
      p.lift = Math.sin(Math.PI * u) * (step.lower ? 1 : 4 + 0.3 * step.stride);
      const pad = p.spec.r - 1;
      const clear = Math.min(y, ter.at(p.x - pad) + kw * pad, ter.at(p.x + pad) - kw * pad);
      p.y = Math.min(clear, p.fromY + (ter.at(p.to) - p.fromY) * ease) - p.lift;
      if (u === 1) {
        // 只在预定位置着地。被推离可达范围时保留悬脚，等下一次迈步，不能在着地帧改落点。
        p.wait = p.miss || Math.abs(p.x - p.to) > 1e-6; p.swing = false;
        p.lift = p.wait ? 2 : 0; p.y = (p.wait ? clear : y) - p.lift;
      }
    }
    if (u === 1) { model.nextPair = 1 - step.pair; model.step = null; }
  }

  // 履带取每节两组悬挂和其余负重轮，端点按外轮与地面的切点收进半个轮宽。
  // 四足的髋位、伸腿方向与腿长由现有 Q6 提供。部件损毁后只重建仍能承重的部分。
  function chassis(s, row, previous) {
    const wheels = [], feet = [], rigid = [];
    let first;
    s.v.body[row].forEach((cell, c) => {
      if (!SA.V.alive(cell) && !s.relinked?.has(cell)) return;
      const key = row + ',' + c, x = c * SA.K.CELL;
      if (cell.id === 'track') {
        for (const dx of [5, 13, 21, 29, 37, 45])
          wheels.push({ local: x + dx, key, end: dx === 5 || dx === 45, index: dx === 13 ? 0 : dx === 37 ? 1 : -1 });
      } else if (cell.id === 'quad') {
        first ??= c;
        const spec = SA.LEGLAB.Q6.contact(cell);
        spec.x.forEach((px, i) => feet.push({ local: x + px, key, index: i, spec, joint: spec.anchors?.[i % 2],
          pair: +(i === 1 || i === 2) ^ ((c - first) / 4 & 1) }));
      } else if (SA.isRam(cell.id) && !s.frame.hull.some(b => b.sole && b.x === x))
        rigid.push(x, x + SA.fp(cell).w * SA.K.CELL);
    });
    // 底盘战损后保留幸存脚的步序、锁点和正在进行的半步，不能把它们重置到车架正下方。
    if (previous?.walking && feet.length) {
      for (let i = 0; i < feet.length; i++) {
        const p = feet[i], old = previous.feet.find(q => q.key === p.key && q.index === p.index);
        if (old) feet[i] = old;
      }
    }
    return { ...previous, wheels, feet, rigid };
  }

  // 最小二乘只取实际支点，悬空轮不参与第二次拟合。单个支点只提供高度，不能凭空拉平整车。
  function fit(points, fallback) {
    let x = 0, y = 0, xx = 0, xy = 0, n = 0;
    for (const p of points) {
      if (p.air) continue;
      x += p.x; y += p.y; xx += p.x * p.x; xy += p.x * p.y; n++;
    }
    const den = xx * n - x * x;
    return den > 1e-5 ? (xy * n - x * y) / den : fallback;
  }

  // 只用最小二乘会让长履带在沟边偶尔只剩车头一只轮着地，下一步又反向跳起。
  // 找到重心两侧最高的实际接点；若一侧整段超出悬挂，就以两点连线重新找支撑。
  function trackSlope(points, com, stroke, fallback) {
    let k = fit(points, fallback);
    for (let i = 0; i < 5; i++) {
      let left, right, lo = Infinity, hi = Infinity;
      for (const p of points) {
        const z = p.y - k * (p.x - com);
        if (p.x <= com && z < lo) { lo = z; left = p; }
        if (p.x >= com && z < hi) { hi = z; right = p; }
      }
      if (!left || !right || left === right) break;
      if (Math.abs(lo - hi) < stroke * 0.75) {
        if (i) break;
        for (const p of points) p.air = p.y - k * (p.x - com) > Math.min(lo, hi) + stroke;
        k = fit(points, k);
      } else k = (right.y - left.y) / (right.x - left.x);
    }
    return k;
  }

  // 给各支点分配垂直载荷。投影重叠的前后脚可分担载荷，支撑区仍只取真实最左和最右端。
  function distribute(points, com) {
    let lo = Infinity, hi = -Infinity, left = 0, right = 0;
    for (const p of points) {
      p.load = 0;
      if (p.air) continue;
      lo = Math.min(lo, p.x); hi = Math.max(hi, p.x);
      if (p.x < com) left += com - p.x;
      else right += p.x - com;
    }
    if (lo > hi) return { lo: com, hi: com, stable: false, edge: com, offset: 0, air: true };
    const edge = clamp(com, lo, hi);
    let total = 0;
    for (const p of points) if (!p.air) {
      // 失稳时车重只压在即将绕行的那条边，恢复双侧支撑后再按力矩平衡分配。
      p.load = left && right ? (p.x < com ? right : left) : +(p.x === edge);
      total += p.load;
    }
    if (total) for (const p of points) p.load /= total;
    return { lo, hi, stable: com >= lo && com <= hi, edge, offset: total ? com - edge : 0 };
  }

  // 折点可能落在两轮之间。即使是比一个负重轮还窄的尖峰，也必须托住底板。
  function beltCorners(ter, points, local) {
    const lo = points[0].x, hi = points.at(-1).x;
    for (const p of ter.points) if (p.x > lo && p.x < hi) {
      const i = points.findIndex(w => w.x >= p.x), a = points[i - 1], b = points[i];
      if (p.x === b.x || Math.abs(b.local - a.local) > 8) continue;
      points.splice(i, 0, { x: p.x, y: p.y, local: local(p) });
    }
  }

  // 车头被撞击件托住后，车架已有刚体姿态，不能再用整条履带拟合一个会把车吸回坡面的倾角。
  // 沿每个轮组的悬挂方向找到真实地面，将折点和轮点投回同一根车轴，超出行程的轮不给牵引。
  function bracedTrack(s, ter, facing, base, co, si, mass) {
    const pin = s.tipAxis, susp = SA.MODULES.track.susp, points = s.runningGear.wheels.slice();
    if (facing < 0) points.reverse();
    const u = p => (p.x - s.pivX) * co + (p.y - base) * si;
    const road = ter.points;
    let i = 0;
    for (const p of points) {
      const offset = facing * (p.local - pin.x);
      while (i + 1 < road.length && u(road[i + 1]) <= offset) i++;
      const a = road[i], scale = co + si * a.slope;
      if (scale <= 0) return;
      p.x = a.x + (offset - u(a)) / scale;
      p.y = ter.at(p.x);
    }
    beltCorners(ter, points, p => pin.x + facing * u(p));
    const line = x => base + (x - s.pivX) * si / co;
    for (const p of points) {
      const d = (p.y - line(p.x)) * co;
      p.air = d > susp.down + 1e-6 || d < -susp.up - 1e-6;
      if (p.index >= 0) s.gnd[p.key][p.index] = clamp(d, -susp.up, susp.down);
    }
    const h = distribute(points, mass);
    h.points = points; h.com = mass; h.center = s.pivX;
    // 撞角只传递支反力。履带同时受剩余轮载和连续贴地长度限制，不从撞角借用驱动力。
    h.coverage = h.air ? 0 : clamp(belt(points, line, susp.down / co), 0, 1 - (pin.brace?.load || 0));
    if (pin.brace) h.brace = { x: pin.brace.world, load: pin.brace.load };
    h.road = roadFor(ter, h, s.buildBonuses?.mudSpeed || 0);
    s.support = h;
  }

  // 履带的可牵引长度由悬挂能触及的折线区间积分，陡峰只承托中段时不能拿到整条履带的抓地。
  function belt(points, line, down) {
    let length = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (Math.abs(b.local - a.local) > 8) continue; // 被摧毁的一节不能跨空传力。
      const ha = a.y - line(a.x) - down, hb = b.y - line(b.x) - down;
      if (ha > 0 && hb > 0) continue;
      const share = ha <= 0 && hb <= 0 ? 1 : Math.abs(Math.min(ha, hb) / (ha - hb));
      length += (b.x - a.x) * share;
    }
    return length / (points.at(-1).x - points[0].x);
  }

  // 把定长腿的髋点投到世界中。落点与髋点给出水平距离后，勾股关系直接给出
  // 能够到地面的最低车架纵坐标。左右分别至少留一个可承重点，重叠的脚不增加跨度。
  function stance(points, origin, facing, center, com, target, susp, s, ter, dt, endLoaded) {
    const T = SA.K.BATTLE, maxTilt = T.SETTLE_TILT_MAX;
    const old = s.kw || 0, response = Math.min(1, dt * T.SETTLE_TILT_RESPONSE);
    // 离开台沿后，远处的地面不能隔空扭动车架。保持离地姿态，首次接地后再拟合。
    const falling = s.support?.air && s.vy > 0;
    let split, turn = falling ? 0 : Infinity;
    // 短腿跨两级台阶时，直接跟随阶面会把重心带过后脚。其他腿保留原行程。
    if (shortStairLeg(ter, points, s)) {
      let lo = Infinity, hi = -Infinity;
      for (const p of points) if (!p.air) {
        lo = Math.min(lo, p.x); hi = Math.max(hi, p.x);
      }
      const flat = com(0);
      if (lo < flat && flat < hi) {
        // 只在两排落脚夹住平车重心时，按脚心内一像素估算回正目标。
        const mass = com(target);
        if (mass < lo || mass > hi) {
          const edge = mass < lo ? Math.min(lo + 1, flat) : Math.max(hi - 1, flat);
          target *= (edge - flat) / (mass - flat);
        }
        // 回正途中仍要分前后排求腿长。仅在拟合时使用这个分界，分配载荷和倾覆均取实际重心。
        const next = com(old + (target - old) * response);
        if (next < lo || next > hi) split = flat;
      }
      // 换脚时相邻两级可能同时够不到。限制跟坡后额外补偿的幅度，避免反复点头。
      if (s.support) turn = maxTilt * response;
    }
    // 多节伸缩腿在同一斜面上用实际行程调平。平放时都托不住的悬挑仍按原支点倾覆。
    // 跨坡口只确保低侧脚参与行程求解，载荷和倾覆力矩在姿态落定后仍按实际重心计算。
    if (target && endLoaded) {
      let lo = Infinity, hi = -Infinity;
      for (const p of points) if (!p.air) { lo = Math.min(lo, p.x); hi = Math.max(hi, p.x); }
      const flat = com(0), mass = com(target);
      if (lo < flat && flat < hi && (mass > hi || mass < lo)) {
        const segment = ter.segment(lo);
        if (segment === ter.segment(hi)) {
          const tilt = Math.abs(segment.slope) - (susp.up + susp.down) / (hi - lo);
          target = Math.sign(target) * clamp(tilt, 0, Math.abs(target));
        }
        split = mass > hi ? hi : lo;
      }
    }
    let kw = falling ? old : old + (target - old) * response;
    const lower = Math.max(-maxTilt, kw - turn), upper = Math.min(maxTilt, kw + turn);
    let low, high, minY, blade;
    for (let i = 0; i < 5; i++) {
      const co = 1 / Math.hypot(1, kw), si = kw * co, mass = split ?? com(kw);
      let left = Infinity, right = Infinity, lx, rx, topX;
      high = Infinity;
      for (const p of points) if (!p.swing && !p.wait) {
        const z = p.y - kw * (p.x - center);
        let bottom = z - susp.down / co;
        if (p.joint) {
          const { dx, dy, length } = p.joint;
          const arm = origin - center + facing * (p.local - dx);
          const x = p.x - center - arm * co - dy * si;
          const span = Math.sqrt(Math.max(0, length * length - x * x));
          bottom = Math.max(bottom, p.y - arm * si + dy * co - span);
        }
        if (z + susp.up / co < high) { high = z + susp.up / co; topX = p.x; }
        if (p.x <= mass && bottom < left) { left = bottom; lx = p.x; }
        if (p.x >= mass && bottom < right) { right = bottom; rx = p.x; }
      }
      minY = Math.min(left, right);
      low = Math.max(left, right);
      // 铲刃比前脚先碰上坡时，把它作为前端的被动支点。后脚仍须够到地面，
      // 不能按铲刃的高度直接抬起整车，也不能用收起的脚代替实际腿长。
      const hinge = s.frame.bucket;
      if (hinge) {
        const pivot = facing * (center - origin);
        if (!i && dt) {
          // 用未弯折的刃口与脚掌平面的高差驱动回弹。单帧只推进一次，最大上抬约七度。
          const last = hinge.angle;
          hinge.angle = 0;
          const level = soleContact(s, ter, facing, center, pivot, co, si).level;
          const target = Number.isFinite(high) ? clamp((high - susp.up / co - level) / (2 * SA.K.CELL), 0, 0.12) : 0;
          hinge.angle = last + (target - last) * Math.min(1, dt * 24);
          if (hinge.angle < 0.0001) hinge.angle = 0;
        }
        blade = soleContact(s, ter, facing, center, pivot, co, si);
        if (blade.level < high) {
          high = blade.level; topX = blade.x;
          if (facing > 0) right = Math.min(right, high);
          else left = Math.min(left, high);
          low = Math.max(left, right);
        }
      }
      // 一侧的腿够不到时，仅按缺少的行程和支点间距补足俯仰，避免换脚瞬间大幅点头。
      if (low <= high || !Number.isFinite(low) || i === 4) break;
      const span = (left > right ? lx : rx) - topX;
      if (Math.abs(span) < 1) break;
      kw = clamp(kw + (low - high + 0.15) / span, lower, upper);
    }
    return { kw, low: low <= high ? low : minY, high, minY, blade };
  }

  // 铲斗绕安装面中点上抬。输入和输出都用车身格网的像素坐标，反变换供射线查回原占格。
  function bucketPoint(hinge, x, y, inverse = false) {
    const dx = x - hinge.x, dy = y - hinge.y, co = Math.cos(hinge.angle);
    const si = (inverse ? -1 : 1) * Math.sin(hinge.angle);
    return [hinge.x + dx * co + dy * si, hinge.y + dy * co - dx * si];
  }

  // 把实际刃口投到路面。最低点既可能是刃口顶点，也可能是两个顶点之间的路面折点。
  // level 是刚好接地时旋转轴的纵坐标。local 与 height 保留力臂，x 供轮载和地表计算。
  function soleContact(s, ter, facing, center, pivot, co, si) {
    let best, last;
    function check(local, height, x, y) {
      const level = y - facing * (local - pivot) * si + height * co;
      if (!best || level < best.level) best = { x, local, height, level };
    }
    const hinge = s.frame.bucket;
    for (const p of hinge?.soles || s.frame.soles) {
      let local = p.x, height = p.height;
      if (hinge?.angle) {
        const bottom = SA.K.ROWS * SA.K.CELL;
        const pos = bucketPoint(hinge, local, bottom - height);
        local = pos[0]; height = bottom - pos[1];
      }
      const x = center + facing * (local - pivot) * co + height * si;
      check(local, height, x, ter.at(x));
      if (!p.first && ter.segment(last.x) !== ter.segment(x)) {
        for (const t of ter.points) if ((t.x - last.x) * (t.x - x) < 0) {
          const u = (t.x - last.x) / (x - last.x);
          check(last.local + u * (local - last.local), last.height + u * (height - last.height), t.x, t.y);
        }
      }
      last = { x, local, height };
    }
    return best;
  }

  // 坡底的铲刃可能早于履带到达上坡。车架应从刃口向后转到实轮压地，不能整车平移抬起。
  // 每次取地面最高的负重轮和最先接触的刃口，用两点的高差收掉俯仰误差。
  function noseContact(s, ter, points, origin, facing, center) {
    for (let step = 0; ; step++) {
      const k = s.kw, co = 1 / Math.hypot(1, k);
      let wheel = Infinity, wx;
      for (const p of points) {
        // 中段的凸起可由悬挂上收，车身倾转与接地共用首末轮的切点和腹底净空。
        const level = p.y - k * (p.x - center) + (p.end ? 0 : SA.MODULES.track.susp.up / co);
        if (level < wheel) { wheel = level; wx = p.x; }
      }
      const nose = soleContact(s, ter, facing, center, facing * (center - origin), co, k * co);
      const gap = nose.level - wheel;
      nose.touch = Math.abs(gap) < 0.001;
      if (nose.touch || (!step && gap > 0) || step === 6 || (nose.x - wx) * facing < 1) return nose;
      const max = SA.K.BATTLE.SETTLE_TILT_MAX;
      s.kw = clamp(k + gap / (nose.x - wx), -max, max);
    }
  }

  // 车架支撑平面。所有拟合以世界横轴为准，最后反投影到车体局部坐标交给原悬挂和腿部画法。
  function settle(s, ter, origin, facing, center, com, floor, dt) {
    const T = SA.K.BATTLE, model = s.runningGear, quad = model.feet.length > 0;
    const susp = SA.MODULES[quad ? 'quad' : 'track'].susp;
    const cos = 1 / Math.hypot(1, s.kw || 0), world = x => center + (origin + facing * x - center) * cos;
    const points = quad ? model.feet : model.wheels.slice();
    if (!points.length) return false;
    // 只有平放重心压在首尾节外半段的多节伸缩腿需要提前留出调平行程。
    // 取真实支腿的半节长度，定长腿和重心在两组髋部之间的车沿用原落点。
    let endLoaded = false;
    if (quad && points.length > 4 && !points[0].joint) {
      const mass = facing * (com(0) - origin), half = SA.MODULES.quad.w * SA.K.CELL / 2;
      endLoaded = mass < s.frame.rear + half || mass > s.frame.nose - half;
    }
    if (quad) {
      // 爆坑从承重脚下挖走地面时，锁住横向落点，按新高度检查伸腿行程。摆动脚仍走原步序。
      if (model.walking && (ter.works?.motion || model.terrainRevision !== ter.damage?.revision)) {
        for (const p of points) if (!p.swing && !p.wait) p.y = ter.at(p.x);
      }
      model.terrainRevision = ter.damage?.revision;
      walk(model, s, ter, world, center, com, dt, endLoaded);
    }
    else {
      for (const p of points) {
        p.x = world(p.local); p.y = ter.at(p.x); p.air = false;
      }
      if (facing < 0) points.reverse();
      beltCorners(ter, points, p => facing * (center - origin + (p.x - center) / cos));
    }
    if (quad) for (const p of points) p.air = p.swing || p.wait;
    const old = s.kw || 0;
    let k = quad ? fit(points, old) : trackSlope(points, com(old), susp.up + susp.down, old);
    k = clamp(k * susp.follow + (s.support?.road.pitch || 0), -T.SETTLE_TILT_MAX, T.SETTLE_TILT_MAX);
    const pose = stance(points, origin, facing, center, com, k, susp, s, ter, dt, endLoaded);
    s.kw = pose.kw;
    const nose = s.frame.soles.length ? noseContact(s, ter, points, origin, facing, center) : pose.blade;
    const co = 1 / Math.hypot(1, s.kw), si = s.kw * co;
    const relative = x => ter.at(x) - s.kw * (x - center);
    const footX = (p, base) => facing * ((p.x - center) * co + (p.y - base) * si + center - origin) - p.local;
    const y = floor + (s.yo || 0);
    let sum = 0, count = 0;
    for (const p of points) {
      if (quad && p.air) continue;
      sum += relative(p.x); count++;
    }
    // 腹底、铲尖与突起的岸口逐一比较。允许悬挂上收，车体本身不能埋进山脊。
    let limit = pose.high;
    for (const x of model.rigid) limit = Math.min(limit, relative(world(x)) + T.SETTLE_RIGID_CLEARANCE);
    if (nose) limit = Math.min(limit, nose.level);
    const a = world(s.frame.rear), b = world(s.frame.nose);
    for (const p of ter.points) if ((p.x - a) * (p.x - b) <= 0)
      limit = Math.min(limit, relative(p.x) + (quad ? 21 : susp.up));
    // 摆脚在触地前收短悬挂避开高台。将来要落下的脚不计入本步支持点或抓地力。
    if (quad && model.step) {
      const u = model.step.u, travel = model.step.lower ? 0 : model.step.dir * model.step.length * (1 - u);
      for (const p of points) if (p.swing) {
        const to = relative(p.to) + s.kw * travel;
        limit = Math.min(limit, Math.max(pose.low, to + susp.up / co + (1 - u) * SA.K.CELL));
      }
    }
    const wanted = Math.min(limit, count ? sum / count + (quad && s.kneel ? s.kneel * susp.up : 0) : y);
    // 向上不能滞后穿地，向下不能把车吊在全部悬挂的行程之外。两排脚都能踏实时确保同时够到地面。
    let floorY = count ? pose.low : y;
    // 换脚时若要一次跌过整段收膝行程才能踏上低处，分两步落下。必须至少够到一处实地，
    // 没够到的那一排继续悬空，不参与载荷、抓地和倾覆支点的计算。
    if (quad && count && s.support && !s.support.air && floorY > y) {
      // 同帧碰撞分离只补回最近支点所需的行程，不重复推进车架下沉。
      if (!dt) floorY = Math.max(pose.minY, y);
      else if (floorY - y > susp.up) floorY = Math.max(pose.minY, (floorY + y) / 2);
    }
    let base = Math.min(limit, Math.max(floorY, y + (wanted - y) * Math.min(1, dt * T.SETTLE_HEIGHT_RESPONSE)));
    if (nose?.touch) base = limit;
    // 最近的真实支点也超出伸长行程时，车架携带竖直速度落下。重摆、开局定位时
    // 不凭空制造落差；同帧位置修正不能再次积分。触地冲量只压缩悬挂，不抛高车身。
    const stop = quad ? Math.min(limit, relative(a) + 21, relative(b) + 21) : limit;
    const gap = Math.min(stop, pose.minY) - y;
    if (s.support && (s.vy > 0 || gap > susp.up + susp.down || quad && (!count || s.support.air))) {
      const speed = (s.vy || 0) + dt * SA.Phys.GRAVITY / SA.Phys.PX_M;
      const landing = count ? Math.min(stop, wanted + Math.min(susp.up, speed * 0.025)) : stop;
      base = Math.min(landing, y + dt * speed);
      s.vy = base < landing ? speed : 0;
      if (!s.vy && speed > 24) s.landSpeed = speed;
    } else s.vy = 0;
    s.pivX = center; s.yo = base - floor;
    const line = x => base + s.kw * (x - center);
    s.gnd = { planted: quad };
    for (const p of points) {
      const d = (relative(p.x) - base) * co;
      p.air = !!(p.swing || p.wait) || d > susp.down + 1e-6;
      if (p.index < 0 || !p.key) continue;
      const offsets = s.gnd[p.key] ||= [];
      offsets[p.index] = clamp(d, -susp.up, susp.down);
      if (quad) {
        const localX = footX(p, base), localY = (p.y - base) * co - (p.x - center) * si;
        const lift = p.swing || p.wait ? offsets[p.index] - localY : 0;
        const down = p.spec.extension(p.index, localX, lift);
        p.air ||= d > down + 0.01 || Math.abs(localX) > 24.01;
        // 先按原落点判定承重。仅在定长腿悬空时收回够不到的脚尖，不移动锁点或预定落点。
        let x = clamp(localX, -24, 24);
        if (p.air && p.joint) {
          const foot = p.spec.freeFoot(p.index, x, offsets[p.index] - lift, lift);
          x = foot[0]; offsets[p.index] = foot[1] + lift;
        } else offsets[p.index] = Math.min(offsets[p.index], down + lift);
        // 伸缩腿限位和定长腿屈膝都会改变空脚横坐标。按收回后的脚心避开上阶角，
        // 只调整空脚的显示高度，保留原定落点、承重和步相。
        if (p.air && x !== localX) {
          const arm = origin - center + facing * (p.local + x);
          const px = center + arm * co, py = base + arm * si;
          let lo = -susp.up - lift, hi = offsets[p.index] - lift;
          if (py + hi * co > ter.at(px - hi * si)) {
            // 沟岸可能短于回收行程。按实际折线收脚，不把当前坡段延伸到下一个折点外。
            for (let i = 0; i < 10; i++) {
              const d = (lo + hi) / 2;
              if (py + d * co > ter.at(px - d * si)) hi = d;
              else lo = d;
            }
            offsets[p.index] = lo + lift;
          }
        }
        (offsets.feet ||= [])[p.index] = [x, lift];
      }
    }
    const massX = com(s.kw), support = distribute(points, massX);
    support.points = points; support.com = massX; support.center = center; support.base = base;
    // 载荷仍按各脚心分配。重心落在最后一只完整脚掌内时，足底压力中心可移到脚趾，
    // 只让越过脚掌外沿的剩余力臂参与倾覆。摆脚和悬空脚没有支反力。
    if (quad && support.offset) {
      let edge = support.edge;
      for (const p of points) if (!p.air && p.load) {
        const toe = p.x + Math.sign(support.offset) * p.spec.r;
        // 必须与脚心所在踏面共面。阶沿外的落差即使小于悬挂行程，也不能托住刚性脚趾。
        if (Math.abs(ter.at(toe) - p.y - (toe - p.x) * ter.segment(p.x).slope) <= 0.01)
          edge = support.offset > 0 ? Math.max(edge, toe) : Math.min(edge, toe);
      }
      support.edge = clamp(massX, Math.min(edge, support.edge), Math.max(edge, support.edge));
      support.offset = massX - support.edge;
    }
    support.coverage = quad ? 1 : clamp(belt(points, line, susp.down / co), 0, 1);
    // 重心在底盘和刃口之间时，刃口托住超出脚轮的部分，不能把这份载荷变成牵引力。
    if (nose && nose.level - base < 0.001 && !support.air && support.offset * facing > 0 && (nose.x - massX) * facing > 0) {
      const load = support.offset / (nose.x - support.edge);
      support.coverage = Math.min(support.coverage, 1 - load);
      support.brace = { x: nose.x, load };
      support.offset = 0;
      if (quad) {
        // 计入被动支点后重心已在支撑区内。脚掌载荷仍由 roadFor 扣去刃口承担的份额。
        support.stable = true;
        support.lo = Math.min(support.lo, nose.x); support.hi = Math.max(support.hi, nose.x);
        support.edge = massX;
      }
    }
    if (!support.stable) {
      const span = s.frame.nose - s.frame.rear;
      support.coverage *= !support.air ? clamp(1 - Math.abs(support.offset) / span, 0, 1) : 0;
      support.pivot = facing * (center - origin + (support.edge - center) / co);
    }
    support.road = roadFor(ter, support, s.buildBonuses?.mudSpeed || 0);
    s.support = support;
    return true;
  }

  return { quarry, create, raceProfile, chassis, settle, soleContact, bucketPoint, bracedTrack, slip, has: id => Object.hasOwn(courses, id) };
})();
