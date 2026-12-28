// 悬吊物。由实际命中的帆布段或吊索打开机关，承重件本身不响应打断绳索的操作。
window.SA = window.SA || {};
SA.TerrainRigging = (() => {
  const G = 2 * SA.K.CELL;
  function create(ter, api, { hang, remove, exposed, hurt, climate, signal }) {
    const items = [], { at } = ter;
    function piece(q, role, x, y, w, h) {
      const p = hang(q.kind, x, y, w, h, 0, role);
      p.rig = items.length; p.key = 'rig-' + p.rig + '-' + role;
      q.pieces.push(p);
      return p;
    }
    for (const spec of ter.def.rigging) {
      const x = ter.x0 + spec.x * G, y = at(x) - spec.h * G;
      const q = { kind: spec.kind, x, y, pieces: [], hp: 18 };
      if (q.kind === 'bag') {
        // 囊体从缝线处分带。窄边避开空角，命中任何一带都损伤同一个气室。
        for (let i = -3; i <= 3; i++) {
          const h = [89, 85, 72, 47][Math.abs(i)];
          piece(q, 'canvas', x + 19 * i, y + h / 2, 19, h);
        }
      } else if (q.kind === 'skip') {
        // 矿斗沿天轨往返。吊索分段摆动，扫中真索才能释放，斗口与斗底的宽度分别截弹。
        q.origin = x; q.rest = y;
        for (let i = 0; i < 10; i++) {
          const p = piece(q, 'cable', x, y - 45 - 36 * i, 9, 36);
          p.u = (i + 0.5) / 10;
        }
        q.cable = q.pieces[0];
        piece(q, 'weight', x, y + 6, 96, 50);
        piece(q, 'weight', x, y + 39, 74, 33);
        haul(q, 0, 0);
      } else {
        q.cable = piece(q, 'cable', x, y - 42, 9, 435);
        piece(q, 'weight', x, y + 32, 14, 74);
        piece(q, 'weight', x, y + 39, 67, 23);
        piece(q, 'weight', x, y - 8, 49, 10);
      }
      items.push(q);
    }
    function haul(q, now, dt) {
      const t = now + q.origin, rail = q.origin + 69 * Math.sin(0.63 * t);
      const sway = 22 * Math.sin(t * 1.76);
      const x = rail + sway, y = q.rest - sway * sway / 720 - 19 * Math.cos(t * 0.92);
      for (const p of q.pieces) {
        const dx = x - q.x - (p.u || 0) * (sway - (q.sway || 0));
        p.x0 += dx; p.x1 += dx;
        p.y0 += y - q.y; p.y1 += y - q.y;
      }
      q.vx = dt ? (x - q.x) / dt : 0;
      q.x = x; q.y = y; q.sway = sway; q.rail = rail;
    }
    // 先拆掉本体再判通路，避免爆风撞上自己的帆布。引燃邻囊留出传播时间，两塔间不会隔空相连。
    function burst(q, from, now, cars) {
      q.burst = now;
      for (const p of q.pieces) remove(p);
      api.emit('boom', { x: q.x, y: q.y, n: 29 });
      climate.cloud(q.x, q.y, 'smoke');
      for (const next of items) {
        if (next === q || next.kind !== 'bag' || next.burst != null || next.fuse != null) continue;
        if (Math.hypot(next.x - q.x, next.y - q.y) > 224) continue;
        const stop = api.sweep(q.x, q.y, next.x, next.y);
        if (stop?.result?.cover?.rig !== items.indexOf(next)) continue;
        next.fuse = now + 0.21; next.owner = from;
      }
      for (const s of cars) {
        if (s.dead) continue;
        const hit = exposed(s, q.x - 175, q.x + 175);
        if (!hit) continue;
        const dist = Math.hypot(q.x - hit.x, q.y - hit.y);
        if (dist > 280 || api.sweep(q.x, q.y, hit.x, hit.y)) continue;
        hurt(s, hit, 78 * (1 - dist / 280), s === from ? null : from);
      }
    }
    function hit(p, force, from, now) {
      const q = items[p.rig];
      if (p.role === 'weight' || q.hp <= 0) return;
      q.hp -= force;
      if (q.hp > 0) return;
      q.owner = from;
      if (q.kind === 'bag') { q.fuse = now; return; }
      for (const part of q.pieces) remove(part);
      q.vy = 0;
      signal('loose', q.x, q.y - 44, q.kind);
    }
    // 每步按扫过的下沿比较车顶、掩体和路面。撞车只结算第一件上装；地基形变仍走破坏层。
    function fall(q, cars, dt) {
      q.vy += 730 * dt;
      if (q.vx) q.x += q.vx * dt;
      const l = q.x - 33, r = q.x + 33, old = q.y + 39;
      let y = at(q.x), hit, victim, wall;
      for (const p of ter.solids) {
        if (l >= p.x1 || r <= p.x0 || p.y1 < old || p.y0 >= y) continue;
        y = p.y0; wall = p;
      }
      for (const s of cars) {
        if (s.dead || q.struck) continue;
        const part = exposed(s, l, r);
        if (!part || part.y < old - 4 || part.y >= y) continue;
        y = part.y; victim = s; hit = part;
      }
      q.y += q.vy * dt;
      if (q.y + 39 < y) return;
      q.y = y - 39;
      if (hit) {
        hurt(victim, hit, 104, q.owner === victim ? null : q.owner);
        q.struck = true; q.vy *= 0.45;
        signal('fall', q.x, y, q.kind);
        return;
      }
      q.landed = true;
      signal('fall', q.x, y, q.kind);
      if (q.kind === 'skip') climate.cloud(q.x, y, 'smoke');
      // 仅复用破坏层的重击开坑强度，不生成炮弹、爆风或额外车辆伤害。
      if (!wall) SA.TerrainDamage?.impact(ter, 'cannon_giant', q.x);
    }
    function step(cars, now, dt) {
      for (const q of items) {
        if (q.kind === 'bag') {
          if (q.burst == null && q.fuse != null && q.fuse <= now) burst(q, q.owner, now, cars);
          if (q.burst == null || q.spill || now < q.burst + 0.77) continue;
          const x = q.x + climate.wind * 0.072;
          const stop = api.sweep(q.x, q.y, x, at(x) - 1);
          q.spill = true;
          if (stop) continue;
          const u = (x - ter.x0) / G;
          const z = climate.area({ kind: 'spill', l: u - 1.53, r: u + 1.53 });
          z.fire = 4.6;
          signal('fall', x, z.y, 'tar');
        } else if (q.vy != null && !q.landed) fall(q, cars, dt);
        else if (q.kind === 'skip' && q.vy == null) haul(q, now, dt);
      }
    }
    return { items, step, hit };
  }
  return { create };
})();
