// 车间、战斗与比稿台共用同一画笔。所有坐标使用己车主体格，朝向、悬挂与镜头由外层共用。
// 装配快照、当步询价、已经发生的反应分别读取。画笔既不试射，也不预支下一轮能量。
window.SA = window.SA || {};
SA.ChemView = (() => {
  'use strict';

  const same = (a, b) => a && b && a.r === b.r && a.c === b.c;
  const duration = { jet: 0.26, shell: 0.46, thrust: 0.68, flash: 0.66, spill: 0.78 };
  const limit = n => Math.min(1, Math.max(0, n));
  const fraction = (value, max) => max > 0 ? limit(value / max) : 0;

  // 只有出膛时刻才读装配。水箱和热爆在递归过程中已可能不存在，必须用事件内的实物尺寸。
  function recorder() {
    let history = [], weapons, layout;
    function emit(b, type, event) {
      if (!b.circuit || event.unit !== b.p.unitId) return;
      if (type === 'hit' && event.reaction && event.damage > 0) {
        const flash = history.find(x => x.reaction === event.reaction);
        if (flash) flash.hits.push({ ...event.target, damage: event.damage });
        return;
      }
      if (type !== 'steam' || !duration[event.action]) return;
      const { action, reaction, targets, boost } = event;
      const part = a => a && { r: a.r, c: a.c, ...SA.fp(b.p.v.body[a.r][a.c]) };
      const path = reaction ? [reaction.source] : [event.furnace, event.tank, event.gun].filter(Boolean).map(part);
      history.push({ at: b.t, action, path, boost, reaction, hits: targets?.map(t => ({
        ...t.target, stopped: t.stopped, extinguished: t.extinguished,
      })) || [] });
    }

    // 战损保留原占格框架，但刷新武器表。按该次刷新重取装配，炉火与整车库存逐步读。
    function sample(b) {
      const s = b.p, ready = [], faults = [], cold = [];
      if (weapons !== s.weapons) {
        weapons = s.weapons;
        layout = SA.SteamCircuit.layout(s.v);
      }
      if (!b.circuit) return { layout };
      b.circuit.visit(s, p => ready.push(p), (gun, part) => faults.push({ gun, part }));
      for (const p of layout.parts) if (s.v.body[p.r][p.c]?.quench > 0) cold.push(p);
      history = history.filter(e => b.t - e.at < duration[e.action]);
      return { layout, ready, faults, cold, time: b.t, history: history.slice(),
        water: fraction(s.water, s.waterMax), pressure: fraction(s.store, s.storeMax) };
    }
    return { emit, sample };
  }

  // 通路在两件的实际共边中点穿壳。宽件对窄件用直角弯管，避免斜线经过第三件。
  function paint(g, frame, style) {
    const P = SA.PAL, S = SA.K.CELL, { parts, paths, risks } = frame.layout;
    const cut = style === 'a', plan = style === 'b', flow = style === 'c';
    const box = (x, y, w, h, ink) => {
      g.fillStyle = ink;
      g.fillRect(Math.round(x), Math.round(y), w, h);
    };
    function panel(x, y, w, h, ink) {
      box(x + 2, y, w - 4, h, ink);
      box(x, y + 2, w, h - 4, ink);
    }
    function center(p) {
      const size = p.w ? p : SA.fp(p);
      return [(p.c + size.w / 2) * S, (p.r + size.h / 2) * S];
    }
    function bridge(a, b) {
      const [x, y] = center(a), [X, Y] = center(b);
      const u = a.w ? a : SA.fp(a), v = b.w ? b : SA.fp(b);
      const cx = (Math.max(a.c, b.c) + Math.min(a.c + u.w, b.c + v.w)) * S / 2;
      const cy = (Math.max(a.r, b.r) + Math.min(a.r + u.h, b.r + v.h)) * S / 2;
      return Math.abs(x - X) === (u.w + v.w) * S / 2
        ? [[x, y], [x, cy], [cx, cy], [X, cy], [X, Y]]
        : [[x, y], [cx, y], [cx, cy], [cx, Y], [X, Y]];
    }
    function line(points, size, ink, offset = 0) {
      const d = Math.floor(size / 2) - offset;
      for (let i = 1; i < points.length; i++) {
        const [x, y] = points[i - 1], [X, Y] = points[i];
        box(Math.min(x, X) - d, Math.min(y, Y) - d, Math.abs(X - x) + size, Math.abs(Y - y) + size, ink);
      }
    }
    function along(points, fn) {
      let len = 0;
      for (let i = 1; i < points.length; i++) {
        const [x, y] = points[i - 1], [X, Y] = points[i];
        const n = Math.abs(X - x) + Math.abs(Y - y);
        if (n) fn(x, y, Math.sign(X - x), Math.sign(Y - y), n, len);
        len += n;
      }
      return len;
    }

    // 甲保留原装甲和拘束带，乙压暗全车并画出锚件轮廓，丙只提亮会参与的接缝。
    g.save();
    g.translate(SA.SPR.PADX, 0);
    const drives = parts.filter(p => p.kind === 'drive');
    const active = p => frame.ready?.some(a => same(a.gun, p.gun) &&
      same(a.furnace, p.furnace) && (!a.tank && !p.tank || same(a.tank, p.tank)));
    for (const p of parts) {
      const x = p.c * S, y = p.r * S, w = p.w * S, h = p.h * S;
      g.globalAlpha = plan ? 0.86 : cut ? (p.kind && p.kind !== 'drive' ? 0.18 : 0.55) : 0.14;
      box(x, y, w, h, P.dark[0]);
      if (!plan) continue;
      g.globalAlpha = 1;
      const edge = p.kind && p.kind !== 'drive' ? P.glass[2] : P.iron[2];
      // 工程剖面在四角留切口，螺钉与阴影线单独占层，炮管外露部分保留原方位。
      for (let j = 0; j < 3; j++) {
        box(x + j + 1, y + 3 - j, 1, 1, edge);
        box(x + w - 2 - j, y + h + j - 4, 1, 1, edge);
      }
      for (let j = 4; j < h - 6; j += 5) {
        box(x + 3, y + j, 2, 1, P.iron[2]);
        box(x + w - 6, y + j + 2, 3, 1, P.iron[1]);
      }
      for (const i of [0, 1]) {
        box(x + 3, y + 1 + (h - 3) * i, w - 6, 1, edge);
        box(x + 1 + (w - 3) * i, y + 3, 1, h - 6, edge);
        for (let j = 6; j < w - 5; j += 6) box(x + j, y + 2 + i * (h - 6), 1, 2, P.iron[2]);
      }
      if (p.kind === 'drive') {
        for (let j = 6; j < w - 6; j += 12) {
          panel(x + j, y + h - 16, 10, 10, P.iron[2]);
          panel(x + j + 1, y + h - 15, 8, 8, P.dark[2]);
        }
      }
    }
    g.globalAlpha = 1;

    // 在风险源一侧留短箍，两个相邻源各占半边。只标接缝，尚未发生时不把波及画成流动。
    for (const { source, action, targets } of risks) {
      const tone = action === 'flash' ? P.fire : P.water;
      for (const target of targets) {
        const [x, y] = bridge(source, target)[2], [u, v] = center(source);
        const vertical = Math.abs(x - u) === source.w * S / 2;
        const dx = vertical ? Math.sign(u - x) : 0, dy = vertical ? 0 : Math.sign(v - y);
        for (const i of [-3, 3]) {
          const X = x + dx * 3 + Math.abs(dy) * i, Y = y + dy * 3 + Math.abs(dx) * i;
          box(X - 2, Y - 2, 5, 5, P.dark[0]);
          box(X - 1, Y - 1, 3, 3, tone[flow ? 1 : 2]);
        }
      }
    }

    // 先铺全部候选，再盖上规则选中的一支。甲用黄铜双层管壁，乙用工程断线，丙留窄槽。
    function conduit(points, live, tone) {
      const [x, y] = points[2];
      line(points, cut ? 9 : live ? 7 : 5, P.dark[0]);
      if (cut) {
        line(points, 7, P.brass[0]);
        line(points, 5, P.brass[2], -1);
        line(points, 4, P.iron[0]);
      }
      line(points, live ? 3 : 1, live ? tone[2] : P.iron[2]);
      if (live) line(points, 1, tone[3]);
      else along(points, (u, v, dx, dy, n) => {
        for (let i = 0; i < n; i += 6) box(u + i * dx - 1, v + i * dy - 1, 3, 3, plan ? P.iron[4] : P.brass[2]);
      });
      if (cut || plan) {
        const horizontal = points[1][1] === y && points[3][1] === y;
        for (const i of [-3, 3]) {
          const u = horizontal ? x + i - 1 : x - 5, v = horizontal ? y - 5 : y + i - 1;
          box(u, v, horizontal ? 3 : 11, horizontal ? 11 : 3, P.dark[0]);
          box(u, v, horizontal ? 2 : 10, horizontal ? 10 : 2, cut ? P.brass[2] : P.iron[3]);
          box(u, v, 2, 2, P.white);
        }
      }
    }
    function recoil(gun) {
      if (!drives.length) return [];
      const [x, y] = center(gun);
      const left = Math.min(...drives.map(p => p.c)) * S, right = Math.max(...drives.map(p => p.c + p.w)) * S;
      const Y = drives[0].r * S + 6, X = Math.min(right - 12, Math.max(left + 6, x));
      return [[x, y], [x, Y], [X, Y], [right - 6, Y]];
    }
    for (const live of [false, true]) for (const p of paths) {
      if (!!active(p) !== live) continue;
      if (p.tank) conduit(bridge(p.furnace, p.tank), live, P.fire);
      conduit(bridge(p.tank || p.furnace, p.gun), live, p.tank ? P.gauge : P.fire);
      if (p.action === 'thrust' && drives.length) {
        const rail = recoil(p.gun);
        line(rail, 5, P.dark[0]);
        line(rail, 2, live ? P.gauge[2] : P.iron[3]);
        const [x, y] = rail.at(-1);
        for (let i = -3; i <= 3; i++) box(x - Math.abs(i), y + i, 2, 1, live ? P.gauge[3] : P.iron[4]);
      }
    }

    // 炉排、水位窗和蓄压活塞有独立形状。没有战局供读时保留空表与斜纹，不伪造液位。
    for (const p of parts) {
      const { kind } = p;
      if (!kind || kind === 'drive') continue;
      const [x, y] = center(p), cold = frame.cold?.includes(p);
      const hot = kind === 'furnace', tank = kind === 'tank', water = kind === 'water';
      const tone = cold || water ? P.water : hot ? P.fire : tank ? P.gauge : P.brass;
      const h = flow ? 6 : tank && p.h > 1 ? 15 : 8;
      const w = flow ? 5 : cut && hot && p.w > 1 ? 14 : hot || water ? 8 : 6;
      const edge = cut ? P.brass : tone;
      panel(x - w - 2, y - h - 2, w * 2 + 4, h * 2 + 4, P.dark[0]);
      panel(x - w, y - h, w * 2, h * 2, edge[2]);
      panel(x - w + 1, y - h + 1, w * 2 - 2, h * 2 - 2, tone[0]);
      box(x - w + 2, y - h, w * 2 - 4, 1, edge[3]);
      if (water || tank) {
        const ratio = water ? frame.water : frame.pressure;
        if (ratio == null) {
          for (let j = 3; j < h * 2 - 2; j += 4) box(x - w + 2, y - h + j, 2 * w - 4, 1, tone[2]);
        } else {
          const fill = Math.round((h * 2 - 4) * ratio), level = y + h - 2 - fill;
          if (fill) {
            box(x - w + 2, level, 2 * w - 4, fill, tone[1]);
            box(x - w + 2, level, 2 * w - 4, 2, tone[3]);
            box(x - w + 3, level, 1, fill, tone[2]);
          }
          for (let j = 4; j < h * 2 - 2; j += 4) box(x + w - 3, y - h + j, 2, 1, P.white);
        }
      } else if (cut && hot && !cold) {
        // 甲在炉门后露出炭火与炉栅，逐格错开焰舌。停炉时改由湿炉排接管。
        for (let i = -w + 2; i < w - 2; i++) {
          const flame = Math.floor(4 + 2 * Math.cos(i * 2.3 + x) + 2 * Math.sin(i + (frame.time || 0) * 18));
          box(x + i, y + 4 - flame, 1, flame + 2, P.fire[1]);
          box(x + i, y + 5 - Math.floor(flame * 0.75), 1, 1 + Math.floor(flame * 0.75), P.fire[2]);
          if (flame >= 5) box(x + i, y + 2, 1, 4, P.fire[3]);
          if (i % 5 === 0) {
            box(x + i, y - h + 1, 2, h * 2 - 2, P.dark[1]);
            box(x + i, y - h + 1, 1, h * 2 - 2, P.iron[2]);
          }
        }
      } else if (hot) {
        for (let i = -1; i <= 1; i++) {
          const height = cold ? 2 : h - (i ? 2 : -1);
          box(x + i * 3 - 1, y + h - 3 - height, 2, height, tone[2]);
          box(x + i * 3 - 1, y + h - 5, 2, 2, tone[3]);
        }
        if (cold) box(x - w + 1, y - 2, w * 2 - 2, 2, P.water[3]);
      } else if (plan) {
        // 工程剖面只显炮闩与两端导轨，炮口朝向仍看原零件。
        box(x - 4, y - 4, 8, 8, tone[3]);
        box(x - 3, y - 3, 6, 6, P.iron[0]);
        for (let i = -1; i <= 1; i += 2) box(x - 8, y + 2 * i, 17, 1, P.white);
      } else {
        // 枪座用中空炮环，仍能循原画看出炮管朝向。
        panel(x - 4, y - 4, 8, 8, tone[3]);
        panel(x - 3, y - 3, 6, 6, P.black);
      }
    }

    // 失效在规则点名的部位断开，不能仅凭另一路有压就把暂不可用的枪画成可用。
    for (const { gun, part } of frame.faults || []) {
      const path = paths.find(p => same(p.gun, gun));
      const failed = part === 'drive' ? drives[0] : part === 'water' ? parts.find(p => p.kind === 'water') : path?.[part];
      const node = failed || parts.find(p => same(p, gun));
      if (!node) continue;
      const [x, y] = center(node);
      const u = x + 5, v = y + 4;
      box(u - 2, v - 1, 10, 8, P.black);
      for (let i = 0; i < 5; i++) {
        box(u + i, v + i, 2, 1, P.fire[2]);
        box(u + 4 - i, v + i, 2, 1, P.fire[3]);
      }
    }

    // 动作只有一次。甲亮接头，乙保留整段实线与源端，丙沿实际通路向前送出一段亮芯。
    // 炉爆由同一反应的实扣确定受体，破箱只读受淋件。两者均不另绘战斗爆炸或弹道。
    function pulse(points, t, tone, source, end) {
      const len = along(points, () => {});
      const head = flow ? limit(t * 1.7) * len : len;
      g.globalAlpha = limit((1 - t) * 3);
      if (!cut) {
        line(points, 5, tone[0]);
        line(points, 1, tone[2]);
      }
      if (flow) {
        along(points, (x, y, dx, dy, n, start) => {
          const l = Math.max(0, Math.round(head - 18 - start)), r = Math.min(n, Math.round(head - start));
          if (r <= l) return;
          const piece = [[x + l * dx, y + l * dy], [x + r * dx, y + r * dy]];
          line(piece, 5, tone[2]);
          line(piece, 3, tone[3]);
          line(piece, 1, P.white);
          if (head - start <= n) {
            const u = x + r * dx, v = y + r * dy;
            for (let j = -4; j <= 4; j++) {
              box(u - dx * Math.abs(j) + dy * j - 1, v - dy * Math.abs(j) + dx * j - 1, 3, 3, tone[3]);
            }
            box(u - 1, v - 1, 3, 3, P.white);
          }
        });
      }
      const [x, y] = source, [X, Y] = end;
      const span = flow ? 5 + Math.round(6 * Math.sin(Math.PI * t)) : 7;
      for (const s of [-1, 1]) {
        box(x + s * span - 1, y - 3, 3, 6, tone[3]);
        box(x - 3, y + s * span - 1, 6, 3, tone[2]);
      }
      if (head >= len) {
        for (const i of [-1, 1]) for (const j of [-1, 1]) {
          box(X + i * 9 - 1, Y + j * 9 - 1, 3, 3, tone[3]);
          box(X + i * 7, Y + j * 7, 2, 2, tone[2]);
        }
        if (cut || flow) {
          g.globalAlpha *= 0.32;
          panel(X - 9, Y - 9, 18, 18, tone[2]);
        }
      }
    }
    for (const e of frame.history || []) {
      const t = (frame.time - e.at) / duration[e.action];
      const [origin] = e.path;
      if (e.reaction) {
        const wet = e.action === 'spill', tone = wet ? P.water : P.fire;
        for (const hit of e.hits) {
          pulse(bridge(origin, hit), t, tone, center(origin), center(hit));
          // 同步记录停炉与灭火。停炉还有当前炉排状态，单纯降温只留水迹。
          if (wet && hit.extinguished) {
            const [x, y] = center(hit);
            for (let i = 0; i < 7; i++) box(x + i - 4, y - i + 4, 3, 2, P.water[3]);
          }
        }
      } else {
        // 支架已毁时收起刚才的供能脉冲，仍保留这一击在原位造成的热爆与泼水。
        if (!paths.some(p => same(p.furnace, origin) && same(p.gun, e.path.at(-1)) &&
            (p.tank ? e.path.length === 3 && same(p.tank, e.path[1]) : e.path.length === 2))) continue;
        const points = [];
        for (let i = 1; i < e.path.length; i++) points.push(...bridge(e.path[i - 1], e.path[i]));
        if (e.boost > 0) points.push(...recoil(e.path.at(-1)));
        pulse(points, t, e.boost > 0 ? P.gauge : P.fire, center(origin), points.at(-1));
      }
    }
    g.restore();
  }
  // 正常入场用乙稿。显式比稿只改变画法，不能反向设置试驾权限或开启临时车间。
  return Object.freeze({ recorder, paint, style: SA.chemPreview || 'b' });
})();
