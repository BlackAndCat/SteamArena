// 战场原有的水道。水位与路面共用图纸基准，破口下面的薄冰、炉渣等由承重层各自处理。
window.SA = window.SA || {};
SA.TerrainWater = (() => {
  const G = SA.K.CELL * 2, deep = 1.65 * G;
  const clamp = x => Math.max(0, Math.min(1, x));
  function create(ter, api, signal) {
    const zero = ter.at(ter.x0) + ter.def.profile[0][1] * G;
    const pools = [], wakes = [];
    // 干渠也预留河床范围，潮水和漏水只改水位，不替换承重地表。
    function add(p) {
      const pool = { ...p, x0: ter.x0 + p.l * G, x1: ter.x0 + p.r * G, y: zero - p.level * G };
      pools.push(pool);
      return pool;
    }
    for (const p of ter.def.pools || []) add(p);
    function depth(x, y = ter.at(x)) {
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
      return total > 0 ? d / total : 0;
    }
    function step(b, cars, dt) {
      const now = b.t;
      for (const p of pools) {
        if (!p.tide) continue;
        const { period, height, delay, rise, high, fall } = p.tide;
        const t = (now + period - delay) % period;
        const warn = t > period - 1.8;
        if (warn && !p.warn) signal('steam', (p.x0 + p.x1) / 2, p.y, 'water');
        const u = clamp(t / rise) - clamp((t - rise - high) / fall);
        p.y = zero - (p.level + u * u * (3 - 2 * u) * height) * G;
        p.warn = warn;
      }
      while (wakes.length && now - wakes[0].at > 1.25) wakes.shift();
      for (const s of cars) {
        if (s.dead) continue;
        const prev = s.wet || 0;
        s.wet = wet(s);
        if (s.wet <= 1) continue;
        const sunk = s.wet >= deep;
        // 水花留在产生的位置，不会跟着镜头或倒退的车辆移动。模拟局跳过纯表现记录。
        if (!b.headless && (sunk || ((prev < 2 || Math.abs(s.vx) > 6) && !(s.wakeAt > now)))) {
          const dir = Math.sign(s.vx || s.dir || 1), edge = api.span(s)[dir > 0 ? 1 : 0];
          const x = !sunk && depth(edge) > 0 ? edge : s.pivX;
          const p = pools.find(p => x >= p.x0 && x <= p.x1 && ter.at(x) > p.y);
          if (p) wakes.push({ x, y: p.y, at: now, dir, sunk, size: sunk ? 3 : 0.3 + clamp(Math.abs(s.vx) / 95) });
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
      if (!s.wet || s.airHeight > 0) return dx;
      const k = clamp(s.wet / G);
      return dx * (1 - k * (s.chassisId === 'quad' ? 0.22 : 0.76));
    }
    // 预估惯性和半车长之后的河床。只禁止 AI 朝深水冲，不拦玩家，炮击和绳索仍能把车推进水里。
    function steer(s) {
      if (!pools.length) return;
      const [l, r] = api.span(s), x = s.pivX;
      for (const dir of [-1, 1]) {
        const edge = dir > 0 ? r : l, run = Math.max(0, dir * s.vx) * 0.58;
        const danger = depth(edge + dir * 12) >= deep || depth(edge + dir * (run + 22)) >= deep;
        if (!danger) continue;
        if (depth(x + dir * 35) >= deep || depth(edge) >= deep) s.dir = -dir;
        else if (s.dir === dir) s.dir = 0;
        return;
      }
    }
    return { pools, wakes, step, travel, steer, add, depth };
  }
  return { create };
})();
