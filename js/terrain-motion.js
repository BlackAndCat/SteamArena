// 机械活动面。每个战斗步只推进一次，各车接地、瞄准和实弹扫掠共用同一组世界折点。
window.SA = window.SA || {};
SA.TerrainMotion = (() => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // 轮廓查询闭包持有原数组。原位更新折点和法线，镜头与弹丸的上下界也随之移动。
  function refresh(ter) {
    let top = Infinity, bottom = 820;
    for (let i = 0; i < ter.points.length; i++) {
      const p = ter.points[i], q = ter.points[i + 1];
      p.slope = q ? (q.y - p.y) / (q.x - p.x) : 0;
      p.norm = Math.hypot(1, p.slope);
      top = Math.min(top, p.y); bottom = Math.max(bottom, p.y + 100);
    }
    ter.peak = top; ter.shotBottom = bottom;
  }

  // 力矩以吨乘世界像素计。履带和脚掌已扣除刃口分力，悬空的脚、跳起的车都不传力。
  function moment(s, x) {
    if (s.dead || s.airDuration || s.support?.air) return 0;
    const h = s.support, points = h?.points || s.floorContacts;
    if (!points?.length) return 0;
    let arm = h?.brace ? (h.brace.x - x) * h.brace.load : 0;
    for (const p of points) if (p.load && !p.air) arm += (p.x - x) * p.load;
    return s.mass * arm;
  }

  function balance(ter, signal) {
    // 大轴埋在桥面下 88 像素。桥臂、承重脚、车身和摆脚目标均绕同一个固定销心转动。
    const x = ter.x0 + ter.len / 2, depth = 88, y = ter.at(x) + depth;
    const limit = Math.atan(0.44), pull = 1 / 7900;
    const deck = { x, y, depth, angle: 0, speed: 0, torque: 0, step, move };
    let tooth = 0;
    function step(b, cars, dt) {
      const a = deck.angle;
      deck.torque = cars.reduce((v, s) => v + moment(s, x), 0);
      // 配重回正力和油缸阻尼允许过零后回摆，机械止挡限制最大俯仰。转速上限避免一帧穿过整段悬挂。
      deck.speed = clamp(deck.speed + dt * (3.4 * (deck.torque * pull - Math.sin(a)) - 2.43 * deck.speed), -0.24, 0.24);
      deck.angle = clamp(a + dt * deck.speed, -limit, limit);
      if (Math.abs(deck.angle) === limit) deck.speed = 0;
      if (deck.angle === a) return;
      const co = Math.cos(deck.angle), si = Math.sin(deck.angle);
      const project = u => x + (u - x - depth * Math.sin(a)) * co / Math.cos(a) + depth * si;
      const surface = u => y - depth / co + (u - x) * si / co;
      // 两端止挡之外留足整车余量，弹道在场界外仍能回落到同一根梁上。
      ter.points[0].x = b.bounds.left - 240;
      ter.points[1].x = b.bounds.right + 240;
      for (const p of ter.points) p.y = surface(p.x);
      refresh(ter);
      for (const s of cars) {
        if (s.dead || s.airDuration || s.support?.air) continue;
        const dx = project(s.pivX) - s.pivX;
        s.x += dx; s.pivX += dx;
        const gear = s.runningGear;
        if (gear?.walking) {
          gear.lastX += dx;
          for (const p of gear.feet) {
            p.x = project(p.x);
            if (p.swing) {
              // 收腿中途换向的起点可能已经在空中，保留它相对旧梁面的净空。
              const lift = y - depth / Math.cos(a) + (p.from - x) * Math.tan(a) - p.fromY;
              p.from = project(p.from); p.to = project(p.to); p.fromY = surface(p.from) - lift;
            }
          }
        }
      }
      if (Math.abs(deck.angle - tooth) > 0.087) {
        tooth = deck.angle; signal('loose', x, y, 'iron', 0.64);
      }
    }
    // 超过履带在湿铁板上的静摩擦角才开始溜坡。反向给油能回爬，伸爪扣梁的四足不会被平移。
    function move(s, dx, dt) {
      if (s.chassisId !== 'track' || !s.support || s.support.air || s.airDuration) return dx;
      const grade = Math.sin(deck.angle), down = Math.sign(grade);
      const slip = Math.max(0, Math.abs(grade) - (s.dir === -down ? 0.255 : 0.18));
      const speed = s.deckSlip || 0;
      s.deckSlip = speed + clamp(165 * down * slip - speed, -72 * dt, 72 * dt);
      return dx + s.deckSlip * dt;
    }
    return deck;
  }
  // 柱阵和升降台都用柱顶本身挡车，禁止在几乎竖直的折点上用一个水平步长爬完整面墙。
  // 原地被举起时允许从夹缝往外倒车，支点越过边线的车辆交给接地和倾覆处理。
  function ledge(s, dx, edges, api) {
    if (!dx || s.airDuration) return dx;
    const [l, r] = api.span(s), d = Math.sign(dx);
    for (const seam of edges) {
      const height = d * (seam.left.y - seam.right.y);
      if (height <= (s.chassisId === 'quad' ? 28 : 12)) continue;
      const room = d * (seam.x - (d > 0 ? r : l)) - 2;
      if (room < -0.1 || room >= Math.abs(dx)) continue;
      api.contact(s, 'ledge', seam.x, Math.max(seam.left.y, seam.right.y));
      s.vx = 0; return d * Math.max(0, room);
    }
    return dx;
  }

  function columns(ter, signal, api) {
    const G = SA.K.CELL * 2, ground = ter.at(ter.x0), period = 13.8;
    const cells = ter.def.columns.map((h, i) => {
      const l = ter.points[2 * i], r = ter.points[2 * i + 1], j = Math.abs(i - 7);
      return { l, r, x: (l.x + r.x) / 2, h: h * G, y: ground,
        delay: j < 4 ? 4.8 + j * 0.39 : 9.2 + (6 - j) * 0.54 };
    });
    const edges = cells.slice(1).map((right, i) => ({ x: (cells[i].r.x + right.l.x) / 2, left: cells[i], right }));
    const ease = v => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
    // 突升一侧的支承力使车体绕另一侧转动。仅在同一车两侧的轮脚确实承重时施加一次角冲量。
    function kick(s, seam, d, stroke) {
      if (s.dead || s.tip || s.tipV || s.airDuration) return;
      const feet = s.support?.points || s.floorContacts;
      if (!feet) return;
      let left = 0, right = 0, pivot, near = Infinity;
      for (const p of feet) if (p.load && !p.air) {
        if (p.x < seam.left.l.x || p.x > seam.right.r.x) continue;
        const arm = p.x - seam.x;
        if (arm < -1) left += p.load;
        if (arm > 1) right += p.load;
        if (d * arm < 0 && Math.abs(arm) < near) { near = Math.abs(arm); pivot = p; }
      }
      const share = Math.min(left, right);
      if (share < 0.075 || !pivot) return;
      const face = api.facesRight(s) ? 1 : -1;
      s.tipAxis = { x: pivot.local ?? (s.frame.rear + s.frame.nose) / 2 + face * (pivot.x - s.pivX), sign: face * d };
      s.tipV = Math.min(4.4, stroke * (0.42 + 1.8 * share) / Math.max(45, s.frame.nose - s.frame.rear) * 2.14);
      s.jolt = Math.max(s.jolt, 0.52);
    }
    function step(b, cars) {
      for (const c of cells) {
        if (!c.h) continue;
        const f = (b.t + period - c.delay) % period;
        const warn = f > period - 1.85 || (f > 1.52 && f < 2.59);
        if (warn && !c.warn) signal('steam', c.l.x, c.y, 'ram');
        c.warn = warn;
        const up = ease(f / 0.97), u = up - ease((f - 2.59) / 0.47);
        // 只在上行时给镜头预留接下来 0.24 秒的升程。实际接地和翻车仍取本步的柱顶。
        c.riseAhead = c.h * (ease((f + 0.24) / 0.97) - up);
        c.l.y = c.r.y = c.y = ground - c.h * u;
        const phase = f < 0.97 ? 1 : f >= 2.59 && f < 3.06 ? -1 : 0;
        c.start = phase && c.phase !== phase ? phase : 0;
        if (c.phase && !phase) signal('loose', c.x, c.y, 'ram');
        c.phase = phase;
      }
      refresh(ter);
      for (const seam of edges) {
        const { left, right } = seam;
        const stroke = right.start * right.h - left.start * left.h;
        if (!stroke) continue;
        for (const s of cars) if (Math.abs(s.pivX - seam.x) < 222) kick(s, seam, Math.sign(stroke), Math.abs(stroke));
      }
    }
    // 满速履带即便反打也要滑行近半个车长。预警时先估算停车点，再向最近的完整柱顶收车。
    // 在柱顶留出一段可用的瞄准区，避免原地频繁换向，等两侧高差消失后立即放行。
    function steer(s) {
      const stop = s.pivX + s.vx * Math.abs(s.vx) / 300;
      let dist = Infinity, goal;
      for (const { left, right, x } of edges) {
        if (!left.warn && !right.warn && left.y === right.y) continue;
        if (Math.abs(stop - x) >= dist) continue;
        dist = Math.abs(stop - x); goal = stop < x ? left : right;
      }
      if (!goal || Math.abs(goal.x - stop) > 96) return;
      const dx = goal.x - stop;
      s.dir = Math.abs(dx) < 18 ? 0 : Math.sign(dx);
    }
    return { cells, edges, step, steer, move: (s, dx) => ledge(s, dx, edges, api) };
  }
  // 矿井货台落平后锁止供车辆进出。只搬动台缘之间的承重面，炮击削去的厚度不随升降复原。
  function lifts(ter, signal, api) {
    const G = 2 * SA.K.CELL, period = 12.8;
    const cells = ter.def.lifts.map(({ l, r, delay }) => {
      const x0 = ter.x0 + l * G, x1 = ter.x0 + r * G, rest = ter.at(x0);
      return { x0, x1, x: (x0 + x1) / 2, rest, y: rest, delay, lift: 0, refuges: new WeakMap() };
    });
    const edges = [], buffer = ter.def.liftBuffer * G;
    function step(b, cars, dt) {
      edges.length = 0;
      let moved = false;
      for (const c of cells) {
        const t = (b.t + period - c.delay) % period;
        c.until = period - t;
        const warn = t > period - 1.55 || t > 2.54 && t < 3.42;
        if (warn && !c.warn) signal('steam', c.x, c.y, 'ram');
        // 升程受跨缝载荷约束。车身压着导轨时不从下方顶起单侧，离开后按限速续升，
        // 不补跳已错过的行程。降台仍跟随原相位，已经抬高的台沿只阻挡从低侧撞入的车辆。
        const u = clamp(t / 1.55, 0, 1) - clamp((t - 3.42) / 1.5, 0, 1);
        const target = 146 * u * u * (3 - 2 * u);
        const crossing = target > c.lift && c.lift < 12 && cars.some(s => {
          if (s.dead || s.airDuration || s.support?.air) return false;
          const [l, r] = api.span(s);
          return l < c.x0 && r > c.x0 - buffer || l < c.x1 + buffer && r > c.x1;
        });
        const lift = crossing ? c.lift : Math.min(target, c.lift + 144 * dt), dy = c.lift - lift;
        c.warn = warn;
        if (!dy) continue;
        if (!lift || lift === 146) signal('loose', c.x, c.y, 'ram');
        c.lift = lift; c.y = c.rest - lift; moved = true;
        // 破坏层会重建数组，不能缓存旧折点。尚未开坑的地基按首次命中时的真实高度建立。
        for (const p of ter.points) if (p.x >= c.x0 && p.x <= c.x1) p.y += dy;
        for (const p of ter.damage?.grid || []) if (p.x >= c.x0 && p.x <= c.x1) p.base += dy;
      }
      if (moved) refresh(ter);
      for (const c of cells) for (const x of [c.x0 - 0.96, c.x1 + 0.96])
        edges.push({ x, left: { y: ter.at(x - 0.96) }, right: { y: ter.at(x + 0.96) } });
    }
    // 货台没有护栏。汽笛预告时按停车距离选择留在台上或驶离，升起后仍可在台上开火。
    function steer(s) {
      // 用本车质量、制动件和当前接地估计刹停位置。长足重车不能套用短车的固定刹车常数，
      // 停车所需时间长于鸣笛提前量时，按货台的重复行程更早收车，防止刹到一半被抬起。
      const K = SA.K, T = K.BATTLE, road = s.support?.road;
      const mass = clamp(Math.sqrt(T.MASS_ACCEL_FACTOR / s.mass), T.MASS_ACCEL_MIN, T.MASS_ACCEL_MAX);
      const grip = Math.min(road?.brake ?? 1, road?.reverse ?? 1);
      const brake = Math.max(1, K.BRAKE * s.brakeK * grip * s.statMultipliers.brake * mass);
      const stop = s.pivX + s.vx * Math.abs(s.vx) / (2 * brake), seconds = Math.abs(s.vx) / brake;
      const [left, right] = api.span(s);
      const contacts = s.support?.points || [];
      const reach = Math.max(s.pivX - left, right - s.pivX,
        ...contacts.map(p => Math.abs(p.x - s.pivX) + (p.spec?.r || 0))) + 12;
      for (const c of cells) {
        if (!c.warn && !c.lift && c.until > seconds + 1.55) { c.refuges.delete(s); continue; }
        if (!c.refuges.has(s) && Math.abs(stop - c.x) > 120 + reach + Math.abs(s.vx) * 0.35) continue;
        // 预计停点进入台面内侧才留台；车头刚擦到台缘仍应驶离，不能反向追回台心。
        const on = stop >= c.x0 + 32 && stop <= c.x1 - 32;
        const side = Math.sign(stop - c.x) || Math.sign(s.pivX - c.x) || 1;
        // 一次升降期间固定避让目标，防止刹车中车头跨界后反复换边。
        const goal = c.refuges.get(s) ?? (on ? c.x : side > 0 ? c.x1 + reach + 24 : c.x0 - reach - 24);
        c.refuges.set(s, goal);
        s.dir = Math.abs(goal - stop) < 16 ? 0 : Math.sign(goal - stop);
      }
    }
    return { cells, step, steer, move: (s, dx) => ledge(s, dx, edges, api) };
  }
  // 列车沿正向行驶，龙门按世界速度从右向左掠过。灯、汽笛和横梁从同一进站时刻换算。
  function express(ter, signal, { hang, remove, exposed, hurt }) {
    const X = u => ter.x0 + u * 2 * SA.K.CELL, deck = ter.at(ter.x0);
    const joints = ter.def.train.joints.map((u, i) => {
      const point = ter.points.find(p => p.x === X(u));
      return { x: point.x, point, rest: point.y, phase: i * 2.39 };
    });
    const bunkers = ter.def.train.bunkers.map(X), struck = new Set();
    const portal = { joints, bunkers, deck, limit: deck - 132, step, move, steer };
    const start = ter.bounds.right + 92, end = ter.bounds.left - 92, speed = 923;
    // 两侧车厢向外接长，龙门提前进入远端，首次经过出生台的时刻保持不变。
    let arrive = 10.6 - (ter.bounds.right - ter.x0 - ter.len - 4 * SA.K.CELL) / speed;
    function step(b, cars) {
      for (const c of joints) {
        const a = b.t * 9.8 + c.phase;
        c.point.y = c.rest + 13 * Math.sin(a) + 4 * Math.sin(2.3 * a);
      }
      refresh(ter);
      const t = b.t - arrive, x = start - speed * t;
      if (t < -5.6) return;
      if (!portal.warn) {
        portal.warn = true;
        signal('whistle', start, portal.limit, 'train');
      }
      if (t < 0) return;
      if (x < end) {
        if (portal.beam) remove(portal.beam);
        portal.beam = null; portal.warn = false; struck.clear(); arrive += 15.8;
        return;
      }
      const p = portal.beam ||= hang('iron', start, portal.limit, 86, 117, 0, 'gantry');
      const tail = p.x1;
      p.x0 = x - 43; p.x1 = x + 43;
      // 比较本步扫过的整段宽度，按迎面接触到的实际上装扣血。车矮或已躲在煤斗里就能穿过。
      for (const s of cars) {
        if (s.dead || struck.has(s)) continue;
        const hit = exposed(s, p.x0, tail);
        if (!hit || hit.y >= p.y1) continue;
        struck.add(s);
        hurt(s, hit, 148);
        s.vx -= 118 / Math.max(1, s.mass / 2.4);
        s.jolt = Math.max(0.58, s.jolt);
        signal('fall', hit.x, p.y1, 'girder');
      }
    }
    // 仅实际压到车钩的履带跳齿一次。摆动脚没有承重，机械腿可以跨过。
    function move(s, dx) {
      if (s.chassisId !== 'track' || !s.support || s.support.air) return dx;
      const c = joints.find(j => s.support.points.some(p => p.load && Math.abs(p.x - j.x) < 27));
      if (c && c !== s.coupler) {
        s.vx *= 0.61;
        s.jolt = Math.max(s.jolt, 0.19);
      }
      s.coupler = c;
      return c ? dx * 0.64 : dx;
    }
    // 车顶高于净空才需离开平车。按车的制动距离选择最近的煤斗，横梁已经越过车尾就恢复追击。
    function steer(s) {
      if (!portal.warn || portal.beam?.x1 < s.pivX - 147 || struck.has(s)) return;
      const top = exposed(s, -Infinity, Infinity);
      if (!top || ter.at(s.pivX) - top.y < 131) return;
      const [l, r] = bunkers, x = s.pivX < (l + r) / 2 ? l : r;
      const stop = s.pivX + s.vx * Math.abs(s.vx) / 280;
      s.dir = Math.abs(x - stop) < 24 ? 0 : Math.sign(x - stop);
    }
    return portal;
  }
  function create(ter, signal, api, works) {
    if (ter.id === 'balance') return balance(ter, signal);
    if (ter.def.columns) return columns(ter, signal, api);
    if (ter.def.lifts) return lifts(ter, signal, api);
    if (ter.def.train) return express(ter, signal, works);
  }
  return { create };
})();
