// 车间共用一组三只猫，统一用屏幕像素绘制，缩放蓝图不会改变猫的大小。
window.SA = window.SA || {};
SA.WorkshopCats = (() => {
  // 车间猫统一缩小约 30%；尺寸、交互、停留间距和移动距离共用比例，蓝图缩放不参与计算。
  const SCALE = 0.7, RADIUS = Math.round(39 * SCALE), BODY_X = 57 * SCALE, BODY_TOP = 99 * SCALE;
  const SIDE = 78 * SCALE, FOOT = 24 * SCALE, HIT_TOP = 129 * SCALE, GAP = 225 * SCALE;
  // 精灵从脚底往上占 3.5 倍半径，并给同比缩小的跑动起伏留出空间。
  const MIN_Y = Math.ceil(RADIUS * 3.5 + 3 * SCALE);
  function create(root, ids, blocked) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const layer = document.createElement('canvas'), ink = layer.getContext('2d');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:8;image-rendering:pixelated';
    root.append(layer);
    const cats = ids.slice(0, 3).map(id => ({ id, x: 0, y: 0, next: 0, visible: false, react: 0, target: null, swing: 0, swingV: 0, thrown: null, dizzy: 0, squash: 0 }));
    let readingUntil = 0, protectedAreas = [];
    const coversText = (x, y) => protectedAreas.some(r => x + SIDE > r.left && x - SIDE < r.right &&
      y + FOOT > r.top && y - MIN_Y < r.bottom);
    let last = 0, nextPaw = performance.now() / 1000 + 3.5, nextLayout = 0, targets = [], paper = null, press = null, disposed = false;
    let visitor = null, lastButton = null, grab = null;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    function flee(cat, t, avoidRect = null) {
      if (!choose(cat, t, true, avoidRect)) {
        const edgeX = cat.x > innerWidth / 2 ? SIDE + 12 : innerWidth - SIDE - 12;
        const edgeY = clamp(cat.y + (Math.random() - 0.5) * 140, MIN_Y + 8, innerHeight - FOOT - 8);
        cat.target = { x: edgeX, y: edgeY, region: 'bottom', kind: 'rest' };
        cat.next = t + 26;
      }
      if (!reduce.matches) cat.run = { start: t, end: t + 1.15, x: cat.x, y: cat.y };
    }
    // 轻点猫球触发受惊逃跑；按住拖动则拎起来挣扎（> < 眼），松手带初速度抛到旁边。
    function touch(e) {
      const now = performance.now() / 1000;
      if (e.type === 'scroll' || e.type === 'pointerdown' || e.type === 'wheel') nextLayout = 0;
      if (e.target && e.target.closest && e.target.closest('.ed-cat')) {
        // 阅读清单时暂停探爪。
        readingUntil = now + 2.5;
      }
      if (e.type === 'pointerdown' || e.type === 'wheel') {
        nextPaw = now + 3;
        withdraw();
      }
      if (e.type === 'pointerdown') {
        if (grab && !grab.lifted) grab = null;
        if (e.button !== 0 || blocked() || grab) return;
        const holdingPart = !!root.querySelector('.mrow.sel') && !!(e.target?.closest?.('canvas'));
        if (holdingPart) return;
        const hit = cats.find(cat => cat.visible && !cat.thrown && Math.abs(e.clientX - cat.x) < SIDE && e.clientY > cat.y - HIT_TOP && e.clientY < cat.y + FOOT);
        if (hit) {
          hit.react = now + 0.65;
          hit.run = null;
          hit.dizzy = 0;
          SA.Audio?.meow?.(cats.indexOf(hit));
          grab = {
            cat: hit, id: e.pointerId, startX: e.clientX, startY: e.clientY,
            x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, lastT: now,
            vx: 0, vy: 0, downAt: now, lifted: false,
          };
        }
      }
    }
    function onWinMove(e) {
      if (!grab || (grab.id != null && e.pointerId !== grab.id)) return;
      const now = performance.now() / 1000;
      const dt = Math.max(0.008, now - grab.lastT);
      const dx = e.clientX - grab.lastX, dy = e.clientY - grab.lastY;
      grab.vx = grab.vx * 0.45 + (dx / dt) * 0.55;
      grab.vy = grab.vy * 0.45 + (dy / dt) * 0.55;
      grab.x = e.clientX; grab.y = e.clientY;
      grab.lastX = e.clientX; grab.lastY = e.clientY; grab.lastT = now;
      if (!grab.lifted && (Math.hypot(e.clientX - grab.startX, e.clientY - grab.startY) >= 7 || now - grab.downAt >= 0.16)) {
        grab.lifted = true;
        grab.cat.run = null;
      }
      if (grab.lifted) {
        grab.cat.swingV += clamp(-dx * 0.045, -6, 6);
      }
    }
    function onWinUp(e) {
      if (!grab || (grab.id != null && e.pointerId !== grab.id)) return;
      const now = performance.now() / 1000;
      const g0 = grab, cat = g0.cat;
      grab = null;
      if (!g0.lifted) {
        flee(cat, now, { x: cat.x - BODY_X, y: cat.y - BODY_TOP, width: BODY_X * 2, height: BODY_TOP + FOOT });
        return;
      }
      const stale = now - g0.lastT > 0.12;
      const vx = stale ? 0 : clamp(g0.vx * 0.72, -1100, 1100);
      const vy = stale ? 40 : clamp(g0.vy * 0.72, -980, 520);
      const floor = clamp(Math.max(cat.y + 42, innerHeight - FOOT - 18), MIN_Y + 24, innerHeight - FOOT - 8);
      cat.thrown = { vx, vy, angle: clamp(cat.swing || 0, -0.5, 0.5), spin: clamp(vx * 0.006, -8, 8), floor, bounces: 0 };
      cat.swing = 0; cat.swingV = 0;
    }
    const events = ['pointerdown', 'pointermove', 'input', 'wheel', 'scroll'];
    for (const type of events) root.addEventListener(type, touch, { capture: true, passive: true });
    window.addEventListener?.('pointermove', onWinMove, { passive: true });
    window.addEventListener?.('pointerup', onWinUp, { passive: true });
    window.addEventListener?.('pointercancel', onWinUp, { passive: true });

    // 蓝图仅提供占用与投影，所有猫在同一个覆盖层绘制，拖动期间也保持可见。
    function blueprint(width, height, safe, transform) { paper = { width, height, safe, transform }; }
    function project(target) {
      if (target.region !== 'paper') return target;
      if (!paper || !paper.safe(target.px, target.py)) return null;
      const [x, y] = paper.transform(target.px, target.py);
      return x > SIDE && x < innerWidth - SIDE && y >= MIN_Y && y < innerHeight - FOOT ? { ...target, x, y } : null;
    }
    // 低频采样四个模块的停留点。面板共用数量限制，不额外创建访客猫。
    function layout(t) {
      nextLayout = t + 0.5;
      if (layer.width !== innerWidth) layer.width = innerWidth;
      if (layer.height !== innerHeight) layer.height = innerHeight;
      targets = [];
      // 按实际可见的文字和控件留空。面板下部空白仍可落脚，滚动或换页后重算。
      protectedAreas = [...root.querySelectorAll('.panel-tools,.cat-head,.mrow,.ed-tabs,.ed-sheet-paper > *,.ed-exits button,.ed-exit-warn,.dock-ctx,.ed-landscape-panes,.ed-trial-quote,.ed-help')]
        .filter(el => el.getClientRects().length).map(el => el.getBoundingClientRect());
      const header = document.querySelector?.('#side')?.getBoundingClientRect();
      if (header) protectedAreas.push(header);
      // 手机横屏目录会滚到固定的出口下方，猫的脚不能跟着滚到维修键上。
      const exit = root.querySelector('.ed-landscape-exit')?.getBoundingClientRect();
      for (const [selector, region, kind] of [['.plate-name', 'left', 'name'], ['.px-stats [data-stat]', 'left', 'meter'], ['.ed-sheet .meter', 'left', 'meter'], ['.ed-lever button', 'bottom', 'deploy'], ['.ed-cat .switch', 'right', 'shop'], ['.ed-panel', 'right', 'parts']]) {
        const el = root.querySelector(selector);
        if (!el || !el.getClientRects().length) continue;
        const r = el.getBoundingClientRect();
        // 清单猫落在面板内部的不同高度，避免大猫整只藏到页面上方。
        const slots = kind === 'parts' ? [0, 1, 2] : [0];
        const top = Math.max(MIN_Y, r.top + 120 * SCALE), bottom = Math.min(innerHeight - FOOT, r.bottom - 15 * SCALE, exit ? exit.top - 20 * SCALE : Infinity);
        for (const slot of slots) {
          if (kind === 'parts' && top > bottom) continue;
          const x = kind === 'parts' ? r.left + (r.right - r.left) * [0.32, 0.68, 0.5][slot]
            : kind === 'shop' ? r.left - SIDE - 6 : r.right + SIDE + 6;
          const y = kind === 'parts' ? top + (bottom - top) * slot / 2
            : Math.max(MIN_Y, Math.min(innerHeight - FOOT, r.bottom + (kind === 'shop' ? 94 : 0) * SCALE));
          if (x < SIDE || x > innerWidth - SIDE || coversText(x, y) || (region === 'right' && exit && y > exit.top - 20 * SCALE)) continue;
          targets.push({ x, y, region, kind, selector, el, slot, edge: x > r.right ? r.right : r.left });
        }
      }
      if (paper) for (let n = 0; n < 18; n++) {
        const px = 38 + Math.random() * Math.max(1, paper.width - 76), py = 52 + Math.random() * Math.max(1, paper.height - 64);
        const point = project({ region: 'paper', kind: 'paper', px, py });
        if (point && !targets.some(other => other.region === 'paper' && Math.hypot(other.x - point.x, other.y - point.y) < GAP)) targets.push(point);
        if (targets.filter(other => other.region === 'paper').length === 3) break;
      }
    }
    function withdraw() {
      press?.cancel(); press = null;
      if (visitor) {
        if (visitor.target === visitor.paw.target) visitor.next = 0;
        visitor.paw = null;
      }
      visitor = null;
    }
    // 只借用控件的位置和声音，绝不调用 click、focus、交易或导航处理函数。
    function investigate(t) {
      nextPaw = t + 2;
      const buttons = [...root.querySelectorAll('button,.switch')];
      const options = [];
      for (const el of buttons) {
        if (el.matches(':disabled,[aria-disabled="true"],.off') || !el.getClientRects().length) continue;
        const r = el.getBoundingClientRect(), cy = (r.top + r.bottom) / 2;
        const dir = (r.left + r.right) / 2 > innerWidth / 2 ? 1 : -1;
        const tx = dir > 0 ? r.left + Math.min(14, r.width / 2) : r.right - Math.min(14, r.width / 2);
        const x = (dir > 0 ? r.left : r.right) - dir * (SIDE + 10);
        const y = Math.min(innerHeight - FOOT, Math.max(MIN_Y, cy + 21));
        if (x < SIDE || x > innerWidth - SIDE || Math.abs(y - cy - 21) > 36 || coversText(x, y) || !el.contains(document.elementFromPoint(tx, cy))) continue;
        const near = cats.filter(cat => cat.visible && !cat.run && !crowded(cat, { x, y }))
          .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
        if (!near) continue;
        const sound = el.dataset.sound || (el.matches('.ed-tab,.switch') ? 'switch' : el.matches('.mrow') ? 'pick'
          : el.closest('.ed-lever') ? 'lever' : el.matches('.ed-repair-button') ? 'repair'
          : el.matches('.ed-undo') ? 'remove' : el.matches('.bp-save') ? 'save' : el.matches('.primary') ? 'confirm' : 'click');
        // 按权重抽签，避免买卖键一直轮流胜出，长清单也要给其他按钮留机会。
        const weight = el.dataset.sound ? 3 : el.matches('.mrow') ? 0.15 : 1;
        const score = el === lastButton ? -1 : Math.random() ** (1 / weight);
        options.push({ near, el, tx, cy, sound, score, x, y, edge: tx,
          region: el.closest('.ed-cat') ? 'right' : 'bottom', kind: 'button' });
      }
      if (!options.length) return;
      const { near, ...target } = options.sort((a, b) => b.score - a.score)[0];
      visitor = near;
      visitor.target = target;
      visitor.next = t + 14;
      visitor.paw = { target };
      nextPaw = t + 9 + 5 * Math.random();
    }
    function reachButton(cat, t, arrived) {
      const action = cat.paw, { el, tx, cy, sound } = action.target;
      if (!el.isConnected || cat.target !== action.target || el.disabled || t >= cat.next) { withdraw(); return 0; }
      if (!arrived) return 0;
      action.start ??= t;
      const age = t - action.start;
      if (age >= 1.1) { withdraw(); cat.next = t + 2; return 0; }
      if (!action.tapped && age >= 0.52) {
        if (!el.contains(document.elementFromPoint(tx, cy))) { withdraw(); return 0; }
        action.tapped = true;
        lastButton = el;
        press = el.animate?.([{ translate: '0 0', filter: 'brightness(1)' },
          { translate: '0 3px', filter: 'brightness(1.42)', offset: 0.18 },
          { translate: '0 2px', filter: 'brightness(.87)', offset: 0.6 },
          { translate: '0 0', filter: 'brightness(1)' }], { duration: 340 });
        SA.WarAudio?.ui(sound, 0);
      }
      const u = Math.max(0, Math.min(1, (age - 0.18) / 0.34, (1.05 - age) / 0.31));
      return u * u * (3 - 2 * u);
    }
    // 选新位置和窗口重排都使用同一段间距，避免两只猫在相邻面板的边缘重叠。
    function crowded(cat, point) {
      return cats.some(other => other !== cat && other.target && Math.hypot(other.target.x - point.x, other.target.y - point.y) < GAP);
    }
    function choose(cat, t, fleeing = false, avoid = null) {
      const occupied = region => cats.filter(other => other !== cat && other.target?.region === region).length;
      let choices = targets.filter(point => occupied(point.region) < 2 && (!fleeing || point.region !== 'paper') &&
        (!avoid || point.x + BODY_X <= avoid.x || point.x - BODY_X >= avoid.x + avoid.width || point.y <= avoid.y || point.y - BODY_TOP >= avoid.y + avoid.height) &&
        !crowded(cat, point));
      const fresh = choices.filter(point => point.region !== cat.target?.region);
      if (fresh.length) choices = fresh;
      const empty = choices.filter(point => occupied(point.region) === 0);
      if (empty.length) choices = empty;
      const point = choices[Math.floor(Math.random() * choices.length)];
      if (!point) return false;
      cat.target = point; cat.next = reduce.matches ? Infinity : t + 22 + Math.random() * 22;
      if (!cat.visible || reduce.matches) { cat.x = point.x; cat.y = point.y; }
      if (fleeing && !reduce.matches) cat.run = { start: t, end: t + 1.5, x: cat.x, y: cat.y };
      return true;
    }
    // 在正式装配校验之后、扣库存和移动车辆之前调用，失败一次只驱赶猫，不修改资产。
    function displace(rect) {
      if (disposed || blocked()) return false;
      const t = performance.now() / 1000;
      // 跨区途中也按此刻的身体位置判断，不能拿远处的目标点挡零件；透明画布边缘不算身体。
      const hit = cats.filter(cat => cat.visible && !cat.run &&
        cat.x + BODY_X > rect.x && cat.x - BODY_X < rect.x + rect.width && cat.y > rect.y && cat.y - BODY_TOP < rect.y + rect.height);
      for (const cat of hit) {
        // 极窄屏缺少可见面板时，沿纸边离开当前落件区域。
        if (!choose(cat, t, true, rect)) {
          cat.target = { x: rect.x > innerWidth / 2 ? SIDE : innerWidth - SIDE, y: Math.min(innerHeight - FOOT, Math.max(MIN_Y, rect.y)), region: 'bottom', kind: 'rest' };
          cat.next = t + 30;
          cat.run = { start: t, end: t + 1.5, x: cat.x, y: cat.y };
        }
      }
      return hit.length > 0;
    }
    function frame(t, cockpit) {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0, t - last)); last = t;
      ink.clearRect(0, 0, layer.width, layer.height);
      if (blocked() || document.hidden) { for (const cat of cats) cat.visible = false; withdraw(); return; }
      const resized = layer.width !== innerWidth || layer.height !== innerHeight;
      if (resized || reduce.matches) withdraw();
      else if (!visitor && t >= nextPaw && t >= readingUntil) investigate(t);
      if (resized || t >= nextLayout) {
        layout(t);
        // 装拆会重建面板节点。先按控件与槽位更新所有落点，避免选位置时混用新旧坐标。
        for (const cat of cats) {
          const old = cat.target;
          if (old?.selector) cat.target = targets.find(point => point.selector === old.selector && point.slot === old.slot);
          else if (resized && old) cat.target = old.region === 'paper' ? project(old) : null;
          if (resized) cat.run = null;
        }
      }
      if (grab && !grab.lifted && t - grab.downAt >= 0.16) {
        grab.lifted = true;
        grab.cat.run = null;
      }
      for (const cat of cats) {
        if (grab && grab.lifted && grab.cat === cat) {
          const tx = clamp(grab.x, SIDE, innerWidth - SIDE);
          const ty = clamp(grab.y + RADIUS * 1.45, MIN_Y, innerHeight - FOOT);
          cat.x += (tx - cat.x) * Math.min(1, dt * 26);
          cat.y += (ty - cat.y) * Math.min(1, dt * 26);
          cat.swingV += (-cat.swing * 46 - cat.swingV * 7.5) * dt;
          cat.swing = clamp(cat.swing + cat.swingV * dt, -0.52, 0.52);
          const wiggle = Math.sin(t * 42) * 0.08;
          SA.Animals.paint(ink, cat.id, cat.x, cat.y, RADIUS, t, grab.vx < -40 ? -1 : 1, 'picked', { angle: cat.swing + wiggle, sx: 0.94, sy: 1.08 });
          cat.visible = true;
          continue;
        }
        if (cat.thrown) {
          const th = cat.thrown;
          th.vy += 1720 * dt;
          cat.x += th.vx * dt;
          cat.y += th.vy * dt;
          th.angle += th.spin * dt;
          if (cat.x < SIDE) { cat.x = SIDE; th.vx = Math.abs(th.vx) * 0.55; th.spin *= -0.7; }
          if (cat.x > innerWidth - SIDE) { cat.x = innerWidth - SIDE; th.vx = -Math.abs(th.vx) * 0.55; th.spin *= -0.7; }
          if (cat.y < MIN_Y) { cat.y = MIN_Y; th.vy = Math.abs(th.vy) * 0.45; }
          if (cat.y >= th.floor && th.vy > 0) {
            cat.y = th.floor;
            th.bounces++;
            cat.squash = 1;
            if (th.bounces >= 2 || Math.abs(th.vy) < 160) {
              cat.thrown = null;
              cat.dizzy = t + 0.42;
              cat.target = { x: cat.x, y: cat.y, region: 'bottom', kind: 'rest' };
              cat.next = t + 0.44;
              SA.Audio?.meow?.(cats.indexOf(cat));
            } else {
              th.vy = -th.vy * 0.42;
              th.vx *= 0.62;
              th.spin *= 0.5;
            }
          }
          SA.Animals.paint(ink, cat.id, cat.x, cat.y, RADIUS, t, th.vx < 0 ? -1 : 1, 'thrown', { angle: clamp(th.angle, -0.65, 0.65), sx: 1.04, sy: 0.96 });
          cat.visible = true;
          continue;
        }
        if (cat.dizzy > t) {
          cat.squash = Math.max(0, cat.squash - dt * 5.2);
          const sq = cat.squash;
          SA.Animals.paint(ink, cat.id, cat.x, cat.y, RADIUS, t, 1, 'thrown', { angle: Math.sin(t * 36) * 0.08 * sq, sx: 1 + 0.24 * sq, sy: 1 - 0.22 * sq });
          cat.visible = true;
          continue;
        }
        if (cat.dizzy > 0 && cat.dizzy <= t) {
          cat.dizzy = 0;
          flee(cat, t);
        }
        let point = cat.target;
        if (point?.region === 'paper') point = project(point);
        if (resized && point && crowded(cat, point)) point = null;
        // 平时轮流走动，避免几只猫同时横穿蓝图。被零件惊走时不必排队。
        if (!point || (t >= cat.next && !cats.some(other => other !== cat && other.walking))) {
          if (!choose(cat, t) && !point) cat.target = null;
          point = cat.target && project(cat.target);
        }
        if (!point) { cat.visible = false; cat.walking = false; continue; }
        cat.target = point;
        // 视口重排时随面板落位，不能从旧屏幕外跑回来。蓝图拖动和日常走动仍按原速进行。
        if (resized) { cat.x = point.x; cat.y = point.y; }
        const dx = point.x - cat.x, dy = point.y - cat.y, distance = Math.hypot(dx, dy);
        if (cat.run) {
          const progress = Math.min(1, Math.max(0, (t - cat.run.start) / (cat.run.end - cat.run.start)));
          cat.x = cat.run.x + (point.x - cat.run.x) * progress;
          cat.y = cat.run.y + (point.y - cat.run.y) * progress;
          if (progress === 1) cat.run = null;
        } else {
          const step = reduce.matches ? 1 : Math.min(1, dt * 110 * SCALE / Math.max(1, distance));
          cat.x += dx * step; cat.y += dy * step;
        }
        const arrived = distance < 4 * SCALE, acting = arrived && !reduce.matches;
        const reach = cat.paw ? reachButton(cat, t, acting) : 0;
        cat.walking = !arrived;
        const moving = cat.walking || cat.react > t;
        const hop = !reduce.matches && moving ? Math.abs(Math.sin(t * (cat.run ? 25 : 14))) * 3 * SCALE : 0;
        const phase = t * 2.5, direction = point.kind === 'shop' ? 1 : Math.sign((point.edge ?? point.x) - cat.x) || 1;
        const glance = acting && point.kind === 'deploy' && cockpit && Math.cos(phase) < 0;
        const look = cat.walking ? Math.sign(dx) : glance ? Math.sign(cockpit[0] - cat.x) : direction;
        // 静止时冻结姿态，只有走动、点击和偶尔探爪使用动画。
        const curious = acting && Math.sin(t * 0.28 + cats.indexOf(cat)) > 0.9;
        const lean = direction * reach * 7;
        // 经过文字时从面板后穿过，空白处始终按原色绘制，避免半透明水印。
        if (coversText(cat.x + lean, cat.y - hop)) { cat.visible = false; continue; }
        SA.Animals.paint(ink, cat.id, cat.x + lean, cat.y - hop, RADIUS, !reduce.matches && (moving || curious || reach) ? t : 0, look || 1);
        if (reach) SA.Animals.paw(ink, cat.id, cat.x + lean, cat.y, point.tx, point.cy, reach);
        cat.visible = true;
      }
    }
    function dispose() {
      disposed = true; grab = null; withdraw(); layer.remove();
      for (const type of events) root.removeEventListener(type, touch, true);
      window.removeEventListener?.('pointermove', onWinMove);
      window.removeEventListener?.('pointerup', onWinUp);
      window.removeEventListener?.('pointercancel', onWinUp);
    }
    return { blueprint, frame, displace, dispose };
  }
  return { create };
})();
