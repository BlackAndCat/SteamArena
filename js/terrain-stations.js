// 战场补给与争夺。停靠按实际车心、着地和刹停计时，点射只认正式弹丸的第一处接触。
// 规则只持有本局状态，补给和引燃都不回写仓库、车图、模块表或存档。
window.SA = window.SA || {};
SA.TerrainStations = (() => {
  const G = SA.K.CELL * 2;
  const types = {
    oven: { hold: 1.2, cooldown: 13, hp: 88 },
    oil: { hp: 48 },
    battery: { cooldown: 26, hp: 254 },
    telegraph: { hold: 3.2, cooldown: 29, hp: 86 },
    coal: { hold: 1.25, cooldown: 16, hp: 102 },
    derrick: { hold: 1.85, cooldown: 16, hp: 150 },
    crane: { hold: 0.85, cooldown: 12, hp: 52 },
    tea: { hold: 0.9, cooldown: 17, hp: 42 },
    capstan: { hold: 0.65, reach: 53, cooldown: 14, hp: 54 },
    shield: { cooldown: 14, hp: 274 },
  };

  function create(ter, api, { add, remove, hurt, exposed, blast, signal, climate, water }) {
    const items = [], fires = [];
    let now = 0, cars = [], mists;

    // 支脚随破口下沉。实体保留相对于同一基座的高度，铜杆、护板与车站不会各自向坑底滑落。
    function part(a, role, material, offset, high, w, h) {
      const p = add(material, a.x + offset, a.y - high, w, h, 0, role);
      p.station = items.indexOf(a);
      Object.defineProperty(p, 'clearance', { get: () => ter.at(a.x + offset) - ter.at(a.x) + high });
      a.parts.push(p);
      return p;
    }
    for (const { kind, x } of ter.def.stations) {
      const a = { kind, x: ter.x0 + x * G, ...types[kind], parts: [], progress: 0, ready: 0, used: -Infinity };
      Object.defineProperty(a, 'y', { get: () => ter.at(a.x) });
      items.push(a);
      if (kind === 'oven') {
        a.body = part(a, 'station', 'brick', 0, 0, 59, 56);
        a.valve = part(a, 'lever', 'iron', 0, 111, 32, 22);
      } else if (kind === 'oil') {
        a.body = part(a, 'station', 'iron', 0, 0, 43, 53);
        for (const d of [-1, 1]) part(a, 'plank', 'trunk', d * 27, 0, 10, 60).hp = 36;
      } else if (kind === 'battery') {
        a.floor = ter.at;
        a.body = part(a, 'station', 'roman', 0, 0, 91, 61);
        a.body.footing = true;
        part(a, 'station', 'iron', 0, 61, 65, 45);
        a.valve = part(a, 'lever', 'iron', -12, 145, 29, 23);
      } else if (kind === 'telegraph') {
        // 下部电报机与上部铃台共用耐久，空腹桁架间保留直射窗口。
        a.body = part(a, 'station', 'iron', 0, 0, 35, 42);
        part(a, 'station', 'iron', 0, 173, 60, 40);
      } else if (kind === 'coal') {
        a.body = part(a, 'station', 'iron', 0, 197, 93, 55);
        part(a, 'station', 'iron', 0, 169, 37, 29);
      } else if (kind === 'derrick') {
        a.floor = ter.at;
        a.body = part(a, 'station', 'iron', 0, 213, 108, 23);
        a.cable = part(a, 'cable', 'iron', 0, 236, 12, 46);
      } else if (kind === 'crane') {
        a.body = part(a, 'station', 'iron', -69, 0, 40, 61);
      } else if (kind === 'tea') {
        a.body = part(a, 'station', 'trunk', 0, 0, 64, 57);
        a.floor = ter.at;
      } else if (kind === 'capstan') {
        a.body = part(a, 'station', 'iron', 0, 0, 59, 39);
      } else if (kind === 'shield') {
        // 收起时只有铜阀可打。两端踏板独立贴地，不能隔空踩中被炸低的控制杆。
        a.body = part(a, 'shield', 'iron', 0, 0, 36, 4);
        a.body.footing = a.body.dead = true;
        a.valve = part(a, 'lever', 'iron', -66, 47, 27, 25);
        a.pads = [-128, 128].map(dx => a.x + dx);
        a.floor = ter.at; a.lift = 0;
      }
    }
    function withdraw(a) {
      a.claim = null; a.progress = 0; a.weld = null;
    }
    function use(a, s) {
      if (!s || s.dead || a.dead || now < a.ready) return;
      a.owner = s; a.used = now; a.ready = now + a.cooldown;
      if (a.valve) a.valve.dead = true;
      withdraw(a);
      if (a.kind === 'oven') s.hotRounds = 3;
      if (a.kind === 'capstan') { s.vx = 0; s.anchorUntil = now + 5; }
      if (a.kind === 'tea') { s.teaUntil = now + 9; s.nextPatch = now + 0.5; }
      if (a.kind === 'battery') aimCannon(a, s);
      if (a.kind === 'telegraph') { a.salvo = 0; a.next = now + 0.45; }
      if (a.kind === 'coal') s.coalUntil = now + 7;
      if (a.kind === 'crane') {
        s.water = s.waterMax; s.heat = 0;
        extinguish(s, Infinity);
        for (let i = fires.length - 1; i >= 0; i--) if (fires[i].s === s) fires.splice(i, 1);
      }
      if (a.kind === 'derrick') {
        // 一次只用掉一组备板，优先修复耐久占比最低的幸存件。
        let stock = 68;
        while (stock > 0) {
          const p = worn(s);
          if (!p) break;
          const n = Math.min(stock, p.max - p.cell.hp);
          p.cell.hp += n; stock -= n;
        }
      }
      signal('steam', a.x, a.y - 85, 'iron');
    }
    // 锁定拉火瞬间的敌车位置。炮口按炮耳、炮管长度和高差对齐，目标仍可以在引火后驶离。
    function aimCannon(a, s) {
      const dir = api.isP(s) ? 1 : -1, target = api.targetVehicle(s);
      const dx = dir * (target.pivX - a.x) > 150 ? target.pivX - a.x : dir * ter.len * 0.31;
      const time = 0.94 + Math.abs(dx) / 1900, g = 793, y = a.y - 87;
      const rise = ter.at(a.x + dx) - 59 - y - g * time * time / 2;
      const angle = Math.atan2(rise, dx), x0 = Math.cos(angle) * 123, y0 = Math.sin(angle) * 123;
      a.gun = { angle, x0, y0, vx: (dx - x0) / time, vy: (rise - y0) / time, g, at: now + 0.52 };
    }
    // 场外炮兵从远端扫向前沿，落点和起始高度都取真实敌半场。进入炮击后不再追踪车辆。
    function artillery(a) {
      if (a.gun && !a.gun.fired && now >= a.gun.at) {
        const m = a.gun;
        api.stationShot(a.owner, 'cannon_giant', a.x + m.x0, a.y - 87 + m.y0, m.vx, m.vy, m.g);
        m.fired = now;
      }
      if (a.salvo < 12 && now >= a.next) {
        const dir = api.isP(a.owner) ? 1 : -1, x = ter.x0 + ter.len * (0.5 + dir * (0.472 - a.salvo * 0.04));
        api.stationShot(a.owner, 'mortar', x - dir * 92, ter.at(x) - 610, dir * 92, 230, 760);
        a.salvo++; a.next += 0.18;
      }
    }
    // 维修不复活脱落件，也不跨过双足的髋、腿独立损伤区。焊钳的位置取真实模块外框。
    function worn(s) {
      let best;
      SA.V.each(s.v, (cell, r, c) => {
        if (!SA.V.alive(cell) || cell.id === 'biped') return;
        const max = SA.V.maxHp(cell);
        if (cell.hp >= max || best && best.cell.hp / best.max <= cell.hp / max) return;
        best = { cell, r, c, max };
      });
      return best;
    }
    // 钢索断裂才释放整块吊板。按下沿扫过的高度挑中最先碰到的上装，离开吊臂下方即可躲开。
    function drop(a, dt) {
      const m = a.fall;
      m.v += 765 * dt;
      const old = m.y;
      m.y = Math.min(a.y, old + m.v * dt);
      let hit, victim;
      if (!m.struck) for (const s of cars) {
        if (s.dead) continue;
        const p = exposed(s, a.body.x0, a.body.x1);
        if (p && p.y >= old - 3 && p.y <= m.y && (!hit || p.y < hit.y)) { hit = p; victim = s; }
      }
      if (hit) {
        hurt(victim, hit, 122, victim === m.from ? null : m.from);
        signal('fall', a.x, hit.y, 'iron');
        m.y = hit.y; m.struck = true; m.v *= 0.36;
      }
      if (m.y >= a.y) { m.landed = true; signal('fall', a.x, a.y, 'iron'); }
    }
    // 落在同一辆车的同一件模块上的多发红铁弹只续燃，不叠加一串相互独立的伤害。
    function burn(s, hit, from, duration) {
      if (!hit || !SA.V.alive(hit.cell)) return;
      const f = fires.find(p => p.cell === hit.cell);
      if (f) { f.left = Math.max(duration, f.left); f.from = from; }
      else fires.push({ ...hit, s, from, left: duration });
    }
    function detonate(a, from) {
      a.dead = true; a.broken = now;
      withdraw(a);
      for (const p of a.parts) { p.dead = true; remove(p); }
      const y = (a.body.y0 + a.body.y1) / 2;
      signal('break', a.x, y, a.body.kind);
      if (a.kind === 'capstan' && a.owner) a.owner.anchorUntil = now;
      if (a.kind === 'crane') {
        // 水压先冲开基座，再沿轨床向两岸漫开。地形破口与水深分别复用地基和浅水的结算。
        const x = (a.body.x0 + a.body.x1) / 2;
        SA.TerrainDamage.impact(ter, 'cannon_heavy', x);
        const pool = water.add(ter.def.spill);
        a.spill = { pool, x, l: pool.x0, r: pool.x1, top: pool.y };
        pool.x0 = pool.x1 = x; pool.y = ter.at(x);
        signal('fall', x, pool.y, 'water');
        return;
      }
      if (a.kind !== 'oil' && a.kind !== 'oven') return;
      blast(a.x, y, 210, 62, from);
      climate.ignite(a.x, y, 98, from);
      for (const s of cars) if (!s.dead) {
        const part = exposed(s, a.x - 114, a.x + 114, true);
        if (part && Math.hypot(a.x - part.x, y - part.y) < 145)
          burn(s, part, s === from ? null : from, 3.4);
      }
    }
    // 车体与靶杆各有独立截面。阀门收起时恢复原来的弹道，不能靠打空位置续上冷却。
    function hit(p, from, power, hot) {
      const a = items[p.station];
      if (p.dead || a.dead) return;
      if (p === a.valve) { use(a, from); return; }
      if (p === a.cable) {
        a.fall = { y: a.body.y1, v: 0, from };
        detonate(a, from);
        signal('loose', a.x, p.y1, 'iron');
        return;
      }
      if (p.role === 'plank') {
        p.hp -= power;
        if (hot) { p.burn = now; a.ignition = now + 0.85; a.attacker = from; }
        if (p.hp <= 0) {
          p.dead = true; remove(p);
          signal('break', a.x, a.y - 36, 'trunk');
        }
        return;
      }
      if (hot && a.kind === 'oil') { a.ignition = now + 0.38; a.attacker = from; }
      a.hp -= power;
      if (a.hp <= 0) detonate(a, from);
    }
    function contact(sh, part, cell) {
      if (!sh.hot || !SA.V.alive(cell)) return;
      // 油污、喷火器的燃料比裸露金属烧得更久。水箱、水罐均不视为燃料。
      const s = sh.to, fuel = s.oil || cell.id === 'flamer';
      burn(s, { ...part, cell }, sh.from, fuel ? 5.2 : 1.45);
    }
    // 只扑灭与车身相接且没有隔墙的火焰。普通白汽、另一侧车辆及远处的地表油火不受影响。
    function extinguish(s, time) {
      if (!mists?.length) return;
      const [l, r] = api.span(s);
      for (const m of mists) {
        if (m.kind !== 'flame' || m.life <= 0) continue;
        const x = Math.max(l, Math.min(r, m.x)), y = ter.at(x) - 48;
        if (Math.abs(x - m.x) < m.rx && Math.abs(y - m.y) < m.ry && !api.sweep(m.x, m.y, x, y))
          m.life = Math.max(0, m.life - time);
      }
    }
    // 茶水加快乘员的动作和应急工作。半秒一次的小修少于维修架整组铁板的修量。
    function tend(dt) {
      for (const s of cars) if (!s.dead && s.teaUntil > now && s.drivers) {
        s.crewOffset = (s.crewOffset || 0) + dt * 0.7;
        extinguish(s, dt * 2.6);
        if (now < s.nextPatch) continue;
        s.nextPatch += 0.5;
        const p = worn(s);
        if (!p) continue;
        p.cell.hp = Math.min(p.max, p.cell.hp + 2);
        const b = api.modBox(s, p.r, p.c, p.cell.id);
        s.patch = { x: (b.x0 + b.x1) / 2, y: b.y0, at: now };
      }
      for (let i = fires.length - 1; i >= 0; i--) {
        const f = fires[i], s = f.s;
        if (s.dead || !SA.V.alive(f.cell) || f.left <= 0 || s.wet > 32) { fires.splice(i, 1); continue; }
        f.left -= dt * (s.teaUntil > now && s.drivers ? 3.6 : 1);
        s.heat += dt * 4.5;
        hurt(s, f, 6.4 * dt, f.from);
        const b = api.modBox(s, f.r, f.c, f.cell.id);
        f.x = (b.x0 + b.x1) / 2; f.y = b.y0;
      }
    }
    function dock(a, dt) {
      const near = cars.filter(s => !s.dead && Math.abs(s.pivX - a.x) <= (a.reach || 101));
      if (!near.length || near.some(s => api.isP(s) !== api.isP(near[0]))) return withdraw(a);
      const s = near.find(s => !s.dir && !s.airDuration && !s.airHeight && Math.abs(s.vx) < 4 && !s.pinned);
      if (!s) return withdraw(a);
      if (s !== a.claim) { withdraw(a); a.claim = s; }
      if (a.kind === 'derrick') {
        const p = worn(s);
        if (!p) return withdraw(a);
        const b = api.modBox(s, p.r, p.c, p.cell.id);
        a.weld = { x: (b.x0 + b.x1) / 2, y: b.y0 };
      }
      const prev = a.progress;
      a.progress = Math.min(1, prev + dt / a.hold);
      if (a.kind === 'telegraph' && (!prev || Math.floor(prev * 3) < Math.floor(a.progress * 3)))
        signal('whistle', a.x, a.y - 185, 'bell');
      if (a.progress >= 1 - 1e-9) use(a, s);
    }
    // 阀门只开一个短暂的供压窗口。有人站在缝上就先排汽，等车尾让开再顶升，超时直接泄压。
    // 盾面从下向上长出，顶边同时是画面、炮弹扫掠与瞄准的边界。收回后仍保留上一轮的损伤。
    function shield(a, dt) {
      const p = a.body;
      if (now >= a.ready) {
        const s = cars.find(s => !s.dead && s.support?.points.some(pt => pt.load > 0 &&
          a.pads.some(x => Math.abs(pt.x - x) < 24 && Math.abs(pt.y - ter.at(x)) < 12)));
        if (s) use(a, s);
      }
      const age = now - a.used;
      if (!a.lift && (age < 0.22 || age > 1.55 || cars.some(s => {
        if (s.dead) return false;
        const [l, r] = api.span(s);
        return r > p.x0 && l < p.x1;
      }))) return;
      if (!a.lift) { a.lower = now + 3.6; signal('steam', a.x, a.y, 'iron'); }
      a.lift = now < a.lower ? Math.min(171, a.lift + dt * 402) : Math.max(0, a.lift - dt * 246);
      p.y0 = a.y - (a.lift || 4); p.y1 = a.y; p.dead = !a.lift;
    }
    function step(b, list, dt) {
      now = b.t; cars = list; mists = b.mists;
      tend(dt);
      for (const a of items) {
        if (a.kind === 'coal' && a.owner?.coalUntil > now) {
          const s = a.owner;
          a.exhaust = null;
          if (!s.dead) SA.V.each(s.v, (c, r, k) => {
            if (!SA.V.alive(c) || !SA.MODULES[c.id].supply) return;
            const b = api.modBox(s, r, k, c.id);
            if (!a.exhaust || b.y0 < a.exhaust.y) a.exhaust = { x: (b.x0 + b.x1) / 2, y: b.y0 };
          });
        }
        if (a.fall && !a.fall.landed) drop(a, dt);
        if (a.spill && !a.spill.full) {
          const f = a.spill, spread = (now - a.broken) * 276;
          f.pool.x0 = Math.max(f.l, f.x - spread); f.pool.x1 = Math.min(f.r, f.x + spread);
          f.pool.y = Math.max(f.top, f.pool.y - dt * 60);
          f.full = f.pool.x0 === f.l && f.pool.x1 === f.r && f.pool.y === f.top;
        }
        if (a.dead) continue;
        if (a.ignition <= now) { detonate(a, a.attacker); continue; }
        if (a.kind === 'battery' || a.kind === 'telegraph') artillery(a);
        if (a.kind === 'shield') shield(a, dt);
        if (a.ready > now) continue;
        if (a.valve) a.valve.dead = false;
        if (a.hold) dock(a, dt);
      }
    }
    // 只在已驶到补给区时短暂停车。不会从其他坡头强抢驾驶，也不会在敌我同时进站时互等。
    function steer(s) {
      for (const a of items) {
        if (!a.hold || a.dead || a.ready > now || Math.abs(s.pivX - a.x) > (a.reach || 101) - 6) continue;
        if (cars.some(o => !o.dead && api.isP(o) !== api.isP(s) && Math.abs(o.pivX - a.x) < 195)) continue;
        if (a.kind === 'oven' && (!s.weapons.some(w => ordinary(w.m)) || s.hotRounds)) continue;
        if (a.kind === 'derrick' && !worn(s)) continue;
        if (a.kind === 'crane' && s.water >= s.waterMax * 0.78 && s.heat < s.heatMax * 0.27 && !fires.some(f => f.s === s)) continue;
        s.dir = 0; return;
      }
    }
    // 仅实射创建弹丸的分支调用。机枪、迫击炮、鱼叉和火箭不装入烘烤滑槽。
    function ordinary(m) {
      return m.proj === 'shell' && m.arc === 'low' && !m.indirect && !m.tether && !m.salvo;
    }
    function load(s, m, sh) {
      if (!ordinary(m)) return;
      if (s.hotRounds > 0) {
        s.hotRounds--; sh.hot = true;
        s.hotFlash = { x: sh.x, y: sh.y, angle: Math.atan2(sh.vy, sh.vx), t: now };
      }
    }
    return { items, fires, hit, contact, load, step, steer, get cars() { return cars; } };
  }
  return { create };
})();
