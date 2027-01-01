// 巨塔外阶与钟楼铁桥的单局机关。实弹、预瞄和车体沿用战斗的圆角扫掠，绘画直接读世界坐标。
window.SA = window.SA || {};
SA.TerrainLondon = (() => {
  const gravity = SA.K.GRAVITY, grid = 2 * SA.K.CELL;

  // 石阶自左向右下行。木扣走原有掩体耐久，扣断后只释放一次，不给已脱开的木料再造一堵墙。
  function stairs(ter, api, signal) {
    const { pitch, rise } = ter.def.stairs;
    const locks = ter.solids.filter(p => p.kind === 'trunk'), rolling = [];
    function release(kind, owner, x, y) {
      const log = kind === 'trunk', shell = kind === 'shell';
      rolling.push({ kind, owner, x, y, angle: 0, r: log ? 11 : shell ? 5 : 8,
        power: log ? 22 : shell ? 7 : 13, vx: log ? 48 : 82, vy: log ? 0 : -75 });
    }
    // 正在承重、踩实不同踏面的机械足可以抵住后坐。履带向下退时，附着需要额外抵消沿坡的分力。
    function recoil(s, speed, slip) {
      const support = s.support;
      if (!support || support.air) return speed;
      if (s.chassisId === 'quad' && support.stable) {
        let floor;
        for (const p of support.points) if (p.load && !ter.segment(p.x).slope) {
          if (floor != null && Math.abs(floor - p.y) >= rise - 0.01) return speed * 0.32;
          floor = p.y;
        }
      }
      if (s.chassisId !== 'track' || api.facesRight(s) || !slip) return speed;
      // 只让超出附着上限的后坐带动履带退阶。最多计入一整级的真实落差，刹车仍由底盘结算。
      const drop = Math.max(0, Math.min(rise, ter.at(s.pivX + pitch) - ter.at(s.pivX)));
      return speed + Math.sqrt(2 * gravity * drop) * Math.min(1, slip);
    }
    // 台阶只向右下行，滚落物半径小于踏面宽。圆心左侧至多有一道斜凿边能比正下方先托住圆。
    // 若斜面切点越过上端，就用阶角与圆的交点。切点越过下端时，下一级平面自然更高。
    function floorY(x, r) {
      let edge = ter.segment(x);
      const floor = edge.y + (x - edge.x) * edge.slope - r;
      if (!edge.slope) {
        if (x - edge.x >= r || edge.x === ter.x0) return floor;
        edge = ter.segment(edge.x - 1);
      }
      const dx = Math.min(x - edge.x, r * edge.slope / edge.norm);
      return Math.min(floor, edge.y + (x - edge.x - dx) * edge.slope - Math.sqrt(r * r - dx * dx));
    }
    // 两根等重木料在同一条阶道上追及。只在圆缘相交时沿行进方向分开，悬空越过的间隙不算碰撞。
    function bump(back, front) {
      const dx = front.x - back.x, dy = front.y - back.y, size = front.r + back.r;
      if (dx * dx + dy * dy >= size * size) return;
      const shift = (Math.sqrt(size * size - dy * dy) - dx) / 2;
      front.x += shift;
      back.x -= shift;
      back.y = Math.min(back.y, floorY(back.x, back.r));
      // 两木均分接近速度，再按落阶的回弹比例分开。分离中的木料不重复传力。
      const impulse = Math.max(0, back.vx - front.vx) * (1 + 0.28) / 2;
      back.vx -= impulse;
      front.vx += impulse;
    }
    // 踏面间按重力飞落。落差把一部分势能转为滚速，其余在磕碰中耗散；只在实际踏面上反弹。
    function step(cars, dt) {
      for (let i = locks.length - 1; i >= 0; i--) if (locks[i].hp <= 0) {
        const [p] = locks.splice(i, 1);
        release('trunk', null, (p.x0 + p.x1) / 2, p.y0 + 11);
      }
      let log;
      for (const p of rolling) {
        p.fromX = p.x;
        p.fromY = p.y;
        p.x += p.vx * dt;
        p.y += (p.vy + gravity * dt * 0.5) * dt;
        p.vy += gravity * dt;
        const floor = floorY(p.x, p.r);
        if (p.y >= floor) {
          // 扣掉本步穿入踏面的虚假落高，避免在平地上每帧凭空加速。
          const impact = Math.sqrt(Math.max(0, p.vy ** 2 - 2 * gravity * (p.y - floor)));
          p.y = floor;
          p.vx = Math.min(265, Math.hypot(p.vx, impact * 0.65));
          p.vy = impact > 54 ? -impact * 0.28 : 0;
        }
        if (p.kind === 'trunk') {
          if (log) {
            if (log.fromX < p.fromX) bump(log, p);
            else bump(p, log);
          }
          log = p;
        }
      }
      // 两木都到达本步终点后再扫车辆和未断的扣，避免穿过前木先给下游车辆结算伤害。
      for (let i = rolling.length - 1; i >= 0; i--) {
        const p = rolling[i], x = p.fromX, y = p.fromY;
        p.angle += (p.x - x) / p.r;
        // 铁料取自真正掉落的那一件。通过本车时不反打自己，其他车辆只结算最先接触的一个模块。
        let hit;
        for (const s of cars) if (s !== p.owner && !s.dead)
          hit = api.hullSweep(s, x, y, p.x, p.y, p.r, false, hit);
        const mobHit = api.mobTrace?.(x, y, p.x, p.y, p.r, hit);
        if (mobHit) hit = mobHit;
        // 下一道木扣能接住滚落物。只取本步最早的接触，不穿透扣木打到后面的车。
        for (const q of locks) {
          const t = api.boxTime(x, y, p.x - x, p.y - y, p.r, q.x0, q.y0, q.x1, q.y1);
          if (Number.isFinite(t) && (!hit || t <= hit.t))
            hit = { t, x: x + (p.x - x) * t, y: y + (p.y - y) * t };
        }
        if (hit) {
          if (hit.result?.mob) api.mobStrike(hit.result.mob, p.power, p.kind);
          // 排壳归开火车辆，断件和木料按环境伤害记账，不把丢失模块当成主动攻击。
          if (hit.target) api.damage(hit.target, p.kind === 'shell' ? p.owner : null, { ...hit.result, source: 'terrain' }, p.power);
          signal('fall', hit.x, hit.y, p.kind === 'trunk' ? 'trunk' : 'iron');
        }
        if (hit || p.x > ter.x0 + ter.len + p.r) rolling.splice(i, 1);
      }
    }
    // 炮击可发生在本步机关更新之后。保留原扣引用供画面交接，下一步照原时序松脱。
    return { locks, rolling, release, recoil, step };
  }

  // 摆长量到圆盘中心。用大振幅单摆周期的一阶修正，读战斗秒而非绘制帧数。
  function clock(ter, api, signal) {
    const spec = ter.def.sweep, length = spec.length * grid, radius = spec.radius * grid, half = 13;
    const clearance = spec.clearance * grid;
    let ox = ter.x0 + ter.len / 2;
    const oy = ter.at(ox) - clearance - radius - length;
    const omega = Math.sqrt(gravity / length) / (1 + spec.amplitude ** 2 / 16);
    const iron = { kind: 'iron', key: 'pendulum' }, struck = new Map();
    function pose(time, pivot = ox) {
      const angle = spec.amplitude * Math.cos(omega * time), sin = Math.sin(angle), cos = Math.cos(angle);
      return { angle, sin, cos, ox: pivot, x: pivot + length * sin, y: oy + length * cos };
    }
    let current = pose(0), previous = current, last = 0, interval = 0;
    // 完成签位排车之后才安放滑轮，避免首步从场中央横扫到出生点。
    const follow = spec.trolley ? car => {
      ox = car.pivX + spec.trolley;
      previous = current = pose(0);
    } : null;
    // 预瞄可任意查询未来时段，不修改当前姿态、受击记录与战斗随机流。
    // 弹丸扫过本步时按子步时间插值轴心。尚未发生的驾驶输入不外推。
    function sample(time) {
      if (!spec.trolley || !interval || time >= last) return pose(time);
      const u = Math.min(1, (last - time) / interval);
      return pose(time, ox + (previous.ox - ox) * u);
    }
    const path = (time, dt) => [sample(time), sample(time + dt)];
    function contact(x, y, dx, dy, r, [a, b] = [current, current]) {
      if (Math.min(y, y + dy) - r > Math.max(a.y, b.y) + radius) return null;
      const u = x - a.x, v = y - a.y, rr = radius + r;
      const inside = u * u + v * v < radius * radius - 1e-7;
      const disk = inside ? 0 : api.cornerTime(u, v, dx + a.x - b.x, dy + a.y - b.y, rr);
      // 摆杆两端分别反转到各自时刻的轴坐标，再以弹丸半径扫过杆的窄边和顶角。
      const l = x - a.ox, h = y - oy, X = l + dx + (a.ox - b.ox), Y = h + dy;
      const px = l * a.cos - h * a.sin, py = l * a.sin + h * a.cos;
      const vx = X * b.cos - Y * b.sin - px, vy = X * b.sin + Y * b.cos - py;
      const arm = api.boxTime(px, py, vx, vy, r, -half, 0, half, length);
      const t = Math.min(disk, arm);
      if (!Number.isFinite(t)) return null;
      let hx = x + dx * t, hy = y + dy * t;
      // 画出金属表面上真实的弹着点。爆风从受击面向外传播，不能沿弹心钻进铜盘。
      const embedded = inside || (Math.abs(px) < half - 1e-7 && py > 0 && py < length);
      // 射线扫过的是本子步的弦。爆风沿同一插值姿态向外扩散，不拿帧末锤位吞掉近侧爆点。
      const angle = a.angle + (b.angle - a.angle) * t, c = Math.cos(angle), s = Math.sin(angle);
      const cx = a.x + (b.x - a.x) * t, cy = a.y + (b.y - a.y) * t;
      const at = { x: cx, y: cy, angle, cos: c, sin: s, ox: a.ox + (b.ox - a.ox) * t };
      if (!embedded && disk <= arm) {
        const scale = radius / Math.hypot(hx - cx, hy - cy);
        hx = cx + (hx - cx) * scale; hy = cy + (hy - cy) * scale;
      } else if (!embedded) {
        const along = Math.max(0, py + vy * t), across = Math.max(-half, Math.min(half, px + vx * t));
        hx = at.ox + c * across + s * along; hy = oy - s * across + c * along;
      }
      return { t, x: hx, y: hy, result: { cover: iron }, key: iron.key, inside: embedded, swing: [at, at] };
    }
    // 一次过桥只扫一次。按每辆车当前仍在的受击格取接触，收膝、击落高件和换边不需要车型白名单。
    function step(cars, now, dt) {
      if (spec.trolley) {
        previous = current; last = now; interval = dt;
        // 横梁上的吊车短暂滞后，制动或掉头后平滑追上。车体与炮弹都扫同一段位移。
        ox += (cars[0].pivX + spec.trolley - ox) * (1 - Math.exp(-6 * dt));
      }
      const a = current, b = current = pose(now);
      const pass = Math.floor(now * omega / Math.PI);
      if (b.x === a.x || !dt) return;
      for (const s of cars) {
        if (s.dead || struck.get(s) === pass) continue;
        const hit = api.hullSweep(s, a.x, a.y, b.x, b.y, radius, false, null);
        if (!hit) continue;
        struck.set(s, pass);
        api.damage(s, null, { ...hit.result, source: 'terrain' }, 23);
        signal('fall', hit.x, hit.y, 'iron', 2);
        if (s.dead) continue;
        // 沿实际摆动方向抛出，重载车飞得更近。统一走战斗的空中位移和着陆流程。
        const speed = (b.x - a.x) / dt * Math.min(0.55, 2.6 / Math.sqrt(s.mass));
        s.vx = speed;
        s.jumpPeak = Math.max(s.airHeight, Math.min(78, Math.abs(speed) * 0.18));
        s.airDuration = 2 * Math.sqrt(2 * s.jumpPeak / gravity);
        s.airTime = (1 - Math.sqrt(1 - s.airHeight / s.jumpPeak)) * s.airDuration / 2;
      }
    }
    // 四足驾驶员在锤到桥心前预留半秒收膝。人工驾驶和回放不调用此项。
    function steer(s, now) {
      if (s.chassisId !== 'quad' || s.airDuration) return;
      // 镂空框架参与承重，摆盘却会穿过。按剩余实物的站高判断，收到底也躲不开时保持车速。
      let height = 0;
      for (const p of s.frame.hull) if (p.id !== 'open_frame') height = Math.max(height, p.h);
      if (height < clearance || height - SA.MODULES.quad.susp.up >= clearance) return;
      const [l, r] = api.span(s), ahead = pose(now + 0.5);
      if (Math.min(current.x, ahead.x) < r + radius && Math.max(current.x, ahead.x) > l - radius)
        s.ceiling = now + 0.45;
    }
    return { get ox() { return ox; }, oy, radius, length, half, period: 2 * Math.PI / omega, get current() { return current; },
      path, contact, step, steer, follow };
  }
  return { stairs, clock };
})();
