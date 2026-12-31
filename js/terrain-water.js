// 战场原有的水道。水位与路面共用图纸基准，破口下面的薄冰、炉渣等由承重层各自处理。
window.SA = window.SA || {};
SA.TerrainWater = (() => {
  const G = SA.K.CELL * 2, deep = 1.65 * G;
  const clamp = x => Math.max(0, Math.min(1, x));
  function create(ter, api, signal) {
    const zero = ter.at(ter.x0) + ter.def.profile[0][1] * G;
    const pools = [], wakes = [], sand = [];
    // 潮线以下的松沙会在重车脚下堆成沙脊。这里仅计算车轮和脚掌受到的阻力，床层破坏另行结算。
    const shoals = (ter.def.beds || []).filter(p => p.kind === 'sand')
      .map(p => ({ x0: ter.x0 + p.l * G, x1: ter.x0 + p.r * G }));
    // 干渠也预留河床范围，潮水和漏水只改水位，不替换承重地表。
    function add(p) {
      const pool = { ...p, x0: ter.x0 + p.l * G, x1: ter.x0 + p.r * G, y: zero - p.level * G };
      pools.push(pool);
      return pool;
    }
    for (const p of ter.def.pools || []) add(p);
    // 追击水顺着开战时的下坡泄入低渠。取沿途最低标高，水到对岸时不会倒爬上回车台。
    // 只保存初始泄流线，弹坑和崖体塌落改变实际水深，不会带着整片水面一起下沉。
    const surge = ter.def.surge
      ? { front: ter.bounds.left, bank: 0, basin: 0, path: [] } : null;
    if (surge) {
      const inlet = ter.at(ter.bounds.left);
      let floor = inlet;
      for (const point of ter.points) {
        floor = Math.min(zero, Math.max(floor, point.y));
        surge.path.push({ x: point.x, y: floor, mix: (floor - inlet) / (zero - inlet) });
      }
    }
    // 同一处只取自然潮、破窗积水和追击水中最高的水面。前沿三格逐渐浅到零，
    // 即使车在坡脚反复进退，也不会碰到两片恒高水池之间的竖直断面。
    function surfaceAt(x) {
      const bed = ter.at(x);
      let y = bed;
      for (const p of pools) if (x >= p.x0 && x <= p.x1) y = Math.min(y, p.y);
      if (surge && x < surge.front) {
        const path = surge.path;
        let lo = 0, hi = path.length - 1;
        while (hi - lo > 1) {
          const mid = (hi + lo) >> 1;
          if (path[mid].x > x) hi = mid;
          else lo = mid;
        }
        const a = path[lo], b = path[hi];
        const u = clamp((x - a.x) / (b.x - a.x));
        const base = a.y + (b.y - a.y) * u;
        const mix = a.mix + (b.mix - a.mix) * u;
        const line = base - surge.bank - (surge.basin - surge.bank) * mix;
        const edge = clamp((surge.front - x) / (3 * G));
        y = Math.min(y, bed + (line - bed) * edge);
      }
      return y < bed ? y : null;
    }
    function depth(x, y = ter.at(x)) {
      if (surge) {
        const line = surfaceAt(x);
        return line == null ? 0 : Math.max(0, y - line);
      }
      let d = 0;
      for (const p of pools) if (x >= p.x0 && x <= p.x1) d = Math.max(d, y - p.y);
      return Math.max(0, d);
    }
    // 按实际着地的脚轮加权。仅车头悬在河上、脚掌跨在沟沿或整车腾空时不会按水底高度判负。
    function wet(s) {
      if (s.airHeight > 0) return 0;
      const pts = s.support?.points;
      if (!pts?.length) return depth(s.pivX);
      let total = 0, d = 0;
      for (const p of pts) if (p.load > 0) {
        d += depth(p.x, p.y) * p.load;
        total += p.load;
      }
      // 掉落中的车底已能穿过水面。只量实际车底的浸深，不把未触及的河床当成落脚点。
      if (total > 0) return d / total;
      if (!s.support.air || !pools.length) return 0;
      const { center, base } = s.support;
      const reach = (s.frame.nose - s.frame.rear) / (2 * Math.hypot(1, s.kw));
      return Math.max(depth(center, base), depth(center - reach, base - reach * s.kw),
        depth(center + reach, base + reach * s.kw));
    }
    function step(b, cars, dt) {
      const now = b.t;
      for (const p of pools) {
        if (!p.tide) continue;
        const { period, height, delay, rise, high, fall, warning } = p.tide;
        const t = (now + period - delay) % period;
        const warn = ter.id !== 'dover' && t > period - (warning || 1.8);
        if (warn && !p.warn) signal(warning ? 'whistle' : 'steam', (p.x0 + p.x1) / 2, p.y, 'water');
        // 当值泵房先泄压、再开闸。下一轮退潮时立即交还通路，不能继续按洪峰封死低地。
        if (warning) {
          const rising = t < rise;
          p.flood = (warn || t < rise + high) ? zero - (p.level + height) * G : null;
          if (rising && !p.rising) signal('fall', (p.x0 + p.x1) / 2, p.y, 'water');
          p.rising = rising;
        }
        const u = clamp(t / rise) - clamp((t - rise - high) / fall);
        p.y = zero - (p.level + u * u * (3 - 2 * u) * height) * G;
        p.warn = warn;
      }
      while (wakes.length && now - wakes[0].at > 1.25) wakes.shift();
      sand.length = 0;
      for (const s of cars) {
        if (s.dead) continue;
        const prev = s.wet || 0;
        s.wet = wet(s);
        if (shoals.length) {
          const feet = s.support?.points || [];
          let load = 0;
          if (!(s.airHeight > 0)) for (const p of feet) if (p.load) {
            for (const a of shoals) if (p.x >= a.x0 && p.x <= a.x1) { load += p.load; break; }
          }
          const sink = load * clamp((s.mass - 4) / (s.chassisId === 'quad' ? 1.6 : 3));
          // 放慢压实，快速松脱。车头离岸或只跨过一只脚时不会整车突然减速。
          s.sandSink = (s.sandSink || 0) + (sink - (s.sandSink || 0)) * Math.min(1, dt * (load ? 1.5 : 7));
          if (!b.headless && s.sandSink > 0.04 && load)
            sand.push({ span: api.span(s), level: s.sandSink, speed: s.vx });
        }
        if (s.wet <= 1) continue;
        const sunk = s.wet >= deep;
        // 水花留在产生的位置，不会跟着镜头或倒退的车辆移动。模拟局跳过纯表现记录。
        if (!b.headless && (sunk || ((prev < 2 || Math.abs(s.vx) > 6) && !(s.wakeAt > now)))) {
          const dir = Math.sign(s.vx || s.dir || 1), edge = api.span(s)[dir > 0 ? 1 : 0];
          const x = !sunk && depth(edge) > 0 ? edge : s.pivX;
          const y = surge ? surfaceAt(x) : pools.find(p => x >= p.x0 && x <= p.x1 && ter.at(x) > p.y)?.y;
          if (y != null) wakes.push({ x, y, at: now, dir, sunk, size: sunk ? 3 : 0.3 + clamp(Math.abs(s.vx) / 95) });
          s.wakeAt = now + 0.13;
        }
        if (sunk) {
          s.submerged = true;
          api.kill(s, SA.Config.text('vehicle_b0272ae322c9'));
        }
      }
    }
    // 涉水时驱动轮还在空转，前进量跟实际浸深走。倒车初段仍给出足够行程退出浅滩。
    function travel(s, dx) {
      if (s.airHeight > 0) return dx;
      // 涨潮后沙脊会被冲散，不能把同一次车轮空转按涉水和陷沙重复相乘。
      // 失去河床支撑后车体直接撞水，四足不再享有踩水底行进时的优势。
      const water = clamp((s.wet || 0) / G) * (s.chassisId === 'quad' && !s.support?.air ? 0.22 : 0.76);
      return dx * (1 - Math.max(water, (s.sandSink || 0) * 0.49));
    }
    // 预估惯性和半车长之后的河床。只禁止 AI 朝深水冲，不拦玩家，炮击和绳索仍能把车推进水里。
    function steer(s) {
      if (!pools.length) return;
      const [l, r] = api.span(s), x = s.pivX;
      // 汽笛响后沿较近的上坡撤离。左右各自沿真实河床找容得下本车的岸线，避免两个水槽互相误导。
      for (const p of pools) if (p.flood != null && x > p.x0 && x < p.x1) {
        const safe = u => ter.at(u) - p.flood < deep - 0.32 * G;
        if (!safe(x)) {
          for (let d = G / 4; d <= p.x1 - p.x0; d += G / 4) for (const dir of [-1, 1]) {
            if (safe(x + dir * d) && safe(x + dir * (d + r - l))) { s.dir = dir; return; }
          }
        }
        if (s.dir) {
          // 反向前先刹停。除了原有前视距离，还要检查刹停距离内的谷底，不能只看到对岸。
          const dir = s.dir, edge = (dir > 0 ? r : l) + dir * 18, speed = Math.max(0, dir * s.vx);
          const run = Math.max(speed * 0.52, speed * speed / (2 * Math.max(1, s.coastDecel || 0)));
          if (!safe(edge + dir * run) || ter.points.some(q => dir * (q.x - edge) > 0 && dir * (q.x - edge) < run && !safe(q.x))) s.dir = 0;
        }
      }
      for (const dir of [-1, 1]) {
        const edge = dir > 0 ? r : l, run = Math.max(0, dir * s.vx) * 0.58;
        const danger = depth(edge + dir * 12) >= deep || depth(edge + dir * (run + 22)) >= deep;
        if (!danger) continue;
        if (depth(x + dir * 35) >= deep || depth(edge) >= deep) s.dir = -dir;
        else if (s.dir === dir) s.dir = 0;
        return;
      }
    }
    return { pools, wakes, sand, step, travel, steer, add, depth, surge, surfaceAt };
  }
  // 舷窗嵌在侧壁，不占用平射空间。密封箍悬在拱顶下，只有打中实物或近处的重爆破才会破裂。
  // 每个破口只登记一次。首个破口启动共用排水泵与两端气密闸，后续破口不能重置关闸倒计时。
  function pressure(ter, water, api, signal, { hang, remove, gates }) {
    const pool = water.pools[0], dry = pool.y, period = gates[0].period, crest = dry - 2.09 * G;
    const sites = [], jets = [];
    let now = 0, start = null;
    // 同一圆口决定可受压的玻璃面积与透光边界。密封箍独立挡弹，保留原先的近爆半径。
    function site(u, radius, pipe, height) {
      // 车道上方的舷窗与阀门仍在近爆和水枪射界内。阀高按集水槽定，升高外壳不抬高喷流。
      const x = ter.x0 + u * G;
      const y = pipe ? dry - 292 : ter.at(x) - height;
      const piece = pipe ? hang('iron', x, y + 12, 38, 53, 0, 'seal') : null;
      sites.push({ x, y, radius, piece, dir: x <= (pool.x0 + pool.x1) / 2 ? 1 : -1, broken: null });
    }
    for (const u of ter.def.flood.seals) site(u, 16, true);
    for (const [u, r, h] of ter.def.flood.windows) site(u, r, false, h);
    function burst(x, y, gun, cover) {
      if (!(gun?.dmg >= 32 && (gun.splash || gun.dmg >= 60))) return;
      for (const p of sites) {
        if (p.broken != null) continue;
        const reach = p.radius + (gun.splash?.r || 34);
        if ((!p.piece || p.piece !== cover) && Math.hypot(x - p.x, y - p.y) > reach) continue;
        if (p.piece) remove(p.piece);
        p.broken = now;
        if (start == null) {
          start = now;
          for (const a of gates) a.delay = now + 2.1;
        }
        signal('break', p.x, p.y, p.piece ? 'iron' : 'glass');
        signal('fall', p.x, p.y, 'water');
      }
    }
    function step(t, cars) {
      now = t;
      if (start == null) return;
      const phase = (now - start) % period;
      const u = clamp(phase / 5.35) - clamp((phase - 6) / 3.3);
      pool.y = dry + (crest - dry) * u * u * (3 - 2 * u);
      pool.flood = phase < 6 ? crest : null;
      jets.length = 0;
      for (const s of cars) s.jetSpeed = 0;
      for (const p of sites) {
        if (p.broken == null) continue;
        // 破口初开时及排水泵下一次回压时形成急流。细流只灌水，不持续强制搬运车辆。
        const age = Math.min(t - p.broken, phase), power = clamp((1.94 - age) / 0.72);
        if (!power) continue;
        const { x, y, dir } = p, end = x + 565 * dir, bottom = y + (p.piece ? 365 : 174);
        const hit = api.sweep(x, y, end, bottom, 12, cars);
        const k = hit?.t ?? 1;
        jets.push({ x, y, dx: (end - x) * k, dy: (bottom - y) * k, power });
        // 取第一处实车或闸门接触。水压也要经过行车的门槛、夹持和净空限位，不能隔车冲到后排。
        if (hit?.target) hit.target.jetSpeed += dir * power * 915 / Math.max(2, hit.target.mass);
      }
    }
    // 外壳尺寸由图纸确定，镜头与静态画笔共享，不随积水、坡道或玻璃破损抖动。
    const top = -ter.vault.at(ter.x0) - 94, bottom = dry - 0.35 * G + 92;
    return { sites, jets, burst, step, top, bottom };
  }
  return { create, pressure };
})();
