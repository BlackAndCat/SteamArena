// 风、喷口、焦油、煤烟和滩头水雷。各场只建图纸声明的区域，武器预判只读当下风场。
window.SA = window.SA || {};
SA.TerrainClimate = (() => {
  const G = SA.K.CELL * 2;
  const clamp = x => Math.max(0, Math.min(1, x));
  const intersects = (l, r, z) => l < z.x1 && r > z.x0;

  // 水束和贴脸喷火不当作飞弹。重炮弹惯性大，轻弹与曲射弹受风更明显。
  function drift(m) {
    if (!m || m.quenchTime || m.heatPerSec) return 0;
    return m.indirect ? 0.92 : m.proj === 'shell' ? 0.54 : 1.18;
  }
  function create(ter, api, works) {
    const { add, remove, exposed, hurt, blast, signal } = works;
    const { span, modBox } = api, { def, at } = ter;
    const zones = [], jets = [], clouds = [];
    let wind = 0, now = 0;
    function area(spec) {
      const x0 = ter.x0 + spec.l * G, x1 = ter.x0 + spec.r * G, x = (x0 + x1) / 2;
      const z = { ...spec, x0, x1, x, y: at(x), fire: 0 };
      if (z.kind === 'mine') z.piece = add('mine', x, z.y, x1 - x0, 21, 0, 'mine');
      zones.push(z);
      return z;
    }
    for (const spec of def.hazards || []) area(spec);
    // 总管位于维修道正下方。重炮开坑时才撕开管壁，同一破口加深不叠加多股热流。
    const main = def.beds?.find(b => b.kind === 'steamMain');
    function dig({ x, rupture }) {
      const u = (x - ter.x0) / G;
      if (!rupture || u < main.l || u > main.r || zones.some(z => z.rupture && Math.abs(x - z.x) < 36)) return;
      const z = area({ kind: 'vent', l: u - 0.43, r: u + 0.43, rupture: true });
      z.power = 1; z.height = 372;
      signal('steam', x, z.y, 'steamMain');
    }

    // 落地瞬间的碎屑遮蔽留在原位，之后随风散开。白垩尘和油烟不占用实体截面。
    function cloud(x, y, kind) {
      clouds.push({ x, y, kind, at: now, life: kind === 'chalk' ? 2.7 : 1.5 });
    }
    function mine(z, owner) {
      if (z.spent) return;
      z.spent = true;
      remove(z.piece);
      blast(z.x, z.y - 9, 159, 68, owner);
      cloud(z.x, z.y, 'smoke');
    }
    function ignite(x, y, radius, owner) {
      for (const z of zones) {
        if (z.spent || x < z.x0 - radius || x > z.x1 + radius || Math.abs(y - z.y) > 20 + radius) continue;
        if (z.kind === 'mine') mine(z, owner);
        if (z.kind === 'tar' && z.fire <= 0) {
          z.fire = 8;
          signal('fall', x, y, 'tar');
        }
      }
    }
    // 贴地毒雾以驾驶室进气口高度为准。站在槽外的高驾驶室不会因车头探进烟里被罚。
    function exposure(s, z) {
      let depth = 0, count = 0;
      SA.V.each(s.v, (cell, r, c) => {
        if (!SA.V.alive(cell) || !SA.isCockpit(cell.id)) return;
        const b = modBox(s, r, c, cell.id);
        // 履带车从舱底进气，机械足的通气管从舱顶探出。四足主动收膝或被掀歪也会吸到烟。
        const intake = s.chassisId === 'quad' ? b.y0 - 5 : b.y1;
        if (intersects(b.x0, b.x1, z)) depth += clamp((intake - z.y + 78) / 28);
        count++;
      });
      return count ? depth / count : 0;
    }
    // 横风只吹散实际经过的烟、汽和明火。升汽喷口仍按原来的压力周期工作。
    function blown(x, y) {
      return jets.some(j => j.ax && x >= j.x0 && x <= j.x1 && y >= j.top && y <= j.bottom);
    }
    function step(b, cars, dt, draft) {
      now = b.t;
      jets.length = 0;
      if (draft) {
        jets.push(draft);
        for (const m of b.mists || []) if (blown(m.x, m.y)) m.life = 0;
      }
      wind = def.wind ? def.wind.force * Math.sin((now + def.wind.offset) * 2 * Math.PI / def.wind.period) ** 3 : 0;
      for (const z of zones) {
        if (z.kind === 'spill') z.y = at(z.x);
        if (z.rupture) {
          // 坑沿能继续下挖。压力边界、烫伤与绘制都从本帧坑底算起。
          z.y = at(z.x);
          jets.push({ x0: z.x0, x1: z.x1, top: z.y - z.height, bottom: z.y, ax: 0, ay: -2460 });
        } else if (z.kind === 'vent') {
          const t = (now + z.period - z.delay) % z.period;
          const warm = t > z.period - 0.78;
          if (warm && !z.warn) signal('steam', z.x, z.y, 'vent');
          z.warn = warm;
          z.power = clamp(t * 6) * clamp((2.32 - t) * 3.7);
          if (z.power) jets.push({ x0: z.x0, x1: z.x1, top: z.y - 254 * z.power, bottom: z.y,
            ax: 0, ay: -1870 * z.power });
        }
        if (draft && intersects(z.x0, z.x1, draft) && z.y >= draft.top && z.y <= draft.bottom) {
          if (z.kind === 'fume') z.clear = now + 0.82;
          if (z.kind === 'tar') z.fire = 0;
        }
        z.fire = Math.max(0, z.fire - dt);
      }
      for (let i = clouds.length - 1; i >= 0; i--) {
        const p = clouds[i];
        if (now - p.at > p.life || draft && blown(p.x, p.y)) clouds.splice(i, 1);
        else p.x += (22 + wind * 0.18) * dt;
      }
      if (!zones.length && !def.wind && !clouds.length && !def.rockfall && !draft) return;
      for (const s of cars) {
        if (s.dead) continue;
        const [l, r] = span(s);
        s.smokeBlind = s.fumes = 0; s.oil = false;
        s.windPush = 0;
        const force = wind + (draft && blown(s.pivX, at(s.pivX) - 78) ? draft.ax : 0);
        if (force) {
          // 以实际尚存的最高部件取迎风高度。悬高的腿架下方也灌风，贴地履带的挡风面积和滑移均小得多。
          let height = 0;
          for (const p of s.frame.hull) height = Math.max(height, p.h);
          const sail = (s.chassisId === 'quad' ? 1 : s.chassisId === 'track' ? 0.086 : 0.54) * height / 144;
          const gust = force * sail * 1.54 / Math.max(2.4, s.mass);
          // 静摩擦能抵住弱风。否则每个固定步都会留下不足一像素的反向速度，令换向蓄汽永远不能结束。
          const hold = Math.abs(s.vx) < 1 && !s.airDuration ? 70 : 0;
          s.windPush = Math.abs(gust) <= hold ? 0 : gust * clamp(1 - Math.sign(force) * s.vx / 225);
        }
        for (const p of clouds) if (p.x >= l - 63 && p.x <= r + 63)
          s.smokeBlind = Math.max(s.smokeBlind, 0.71 * (1 - (now - p.at) / p.life));
        for (const z of zones) {
          // 隔着白汽瞄准也有散布，不能仅给压在裂口上的车施加遮蔽。多股汽柱取最强一股。
          if (z.rupture && cars.some(o => !o.dead && o.side !== s.side && (o.pivX - z.x) * (s.pivX - z.x) < 0))
            s.smokeBlind = Math.max(s.smokeBlind, 0.36);
          if (z.spent || !intersects(l, r, z)) continue;
          if (z.kind === 'fume') {
            if (!(z.clear > now)) s.fumes = Math.max(s.fumes, exposure(s, z));
            s.smokeBlind = Math.max(s.smokeBlind, s.fumes * 0.61);
          }
          if (z.kind === 'mine' && s.support?.points.some(p => p.load && p.x > z.x0 && p.x < z.x1)) mine(z);
          if (z.kind === 'tar' && !s.airHeight) s.oil = true;
          const heat = z.power || (z.fire > 0 ? 0.86 : 0);
          if (!heat) continue;
          const part = exposed(s, z.x0, z.x1, true);
          if (part && part.y > z.y - (z.fire ? 78 : z.height || 254 * heat)) {
            hurt(s, part, dt * 8.4 * heat);
            s.heat += dt * 5 * heat;
            s.smokeBlind = Math.max(s.smokeBlind, heat * 0.62);
          }
        }
      }
    }

    // 本步横跨边缘时只计进入喷流的时间。用分段匀加速，飞弹、扇面和避弹共用位移与末速。
    function flight(sh, dt, out = {}) {
      const k = drift(sh.weapon), dx = sh.vx * dt;
      let ax = k * wind, ay = sh.g;
      for (const j of jets) {
        if (!k || Math.max(sh.x, sh.x + dx) < j.x0 || Math.min(sh.x, sh.x + dx) > j.x1) continue;
        const a = dx ? clamp((j.x0 - sh.x) / dx) : 0, b = dx ? clamp((j.x1 - sh.x) / dx) : 1;
        const y = sh.y + sh.vy * dt * (a + b) * 0.5;
        if (y < j.top || y > j.bottom) continue;
        const f = k * Math.abs(b - a);
        ax += j.ax * f; ay += j.ay * f;
      }
      // 预瞄只向前逐步走时允许覆写前一位置。实弹和需要回查的预测仍各自取得独立结果。
      out.x = sh.x + dx + ax * dt * dt / 2; out.y = sh.y + sh.vy * dt + ay * dt * dt / 2;
      out.vx = sh.vx + ax * dt; out.vy = sh.vy + ay * dt;
      out.weapon = sh.weapon; out.g = sh.g;
      return out;
    }
    // 一条曲线只算一次过流段。扇面法平面回查较早的时刻时从前面的采样点继续。
    function forecast(sh) {
      if (!jets.length) return t => flight(sh, t);
      const steps = [sh];
      return t => {
        const i = Math.max(0, Math.floor(120 * t));
        while (steps.length <= i) steps.push(flight(steps.at(-1), 1 / 120));
        return flight(steps[i], t - i / 120);
      };
    }
    return { zones, jets, clouds, step, area, ignite, cloud, blown, flight, forecast, dig: main ? dig : null,
      mainY: main && at(ter.x0 + ter.len / 2),
      get wind() { return wind; }, get active() { return !!wind || !!jets.length; } };
  }
  return { create, drift };
})();
