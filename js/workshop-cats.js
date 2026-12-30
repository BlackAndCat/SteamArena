// 车间共用一组三只猫，统一用屏幕像素绘制，缩放蓝图不会改变猫的大小。
// 小猫在车间的动态落点（按钮旁、车上模块旁、清单模块旁、商店旁及 UI 边缘躲藏点）间按随机弯折轨迹自由乱跑，
// 到达 UI 边缘藏身点时会躲在面板后方探出半颗猫脑袋偷看，且绝不触碰顶栏的金钱与设置区域。
window.SA = window.SA || {};
SA.WorkshopCats = (() => {
  function create(root, ids, blocked, opts = {}) {
    // 手机横竖屏与车间小屏布局同步收小，绘制、触摸、落件避让与停留间距始终用同一比例。
    let mobile, SCALE, RADIUS, BODY_X, BODY_TOP, SIDE, FOOT, HIT_TOP, GAP, MIN_Y;
    function sizeCats() {
      mobile = opts.mobile?.() ?? innerWidth <= 1100;
      SCALE = mobile ? 0.3 : 0.7;
      RADIUS = Math.round(39 * SCALE);
      BODY_X = 57 * SCALE; BODY_TOP = 99 * SCALE;
      SIDE = 78 * SCALE; FOOT = 24 * SCALE; HIT_TOP = 129 * SCALE; GAP = 165 * SCALE;
      MIN_Y = Math.ceil(RADIUS * 3.5 + 3 * SCALE);
    }
    sizeCats();
    const isPartBusy = opts.isPartBusy || (() => false);
    const onIntercept = opts.onIntercept || null;
    const getCatBeds = opts.getCatBeds || (() => 0);
    const bedCount = () => Math.max(0, Math.min(3, Math.floor(Number(getCatBeds()) || 0)));
    function bedSlots(count) {
      if (!count) return [];
      const stageEl = root.querySelector?.('.ed-stage');
      const sr = stageEl?.getBoundingClientRect?.();
      const baseLeft = sr ? Math.max(sr.left + 84, 72) : 84;
      const baseBottom = sr ? Math.min(sr.bottom - 10, innerHeight - 14) : innerHeight - 18;
      const step = Math.min(72, Math.max(52, Math.floor(((sr ? sr.width : innerWidth) - 160) / 3.5)));
      const out = [];
      for (let i = 0; i < count; i++) {
        out.push({ x: clamp(baseLeft + i * step, 56, innerWidth - 56), y: clamp(baseBottom, topSafeY + 20, innerHeight - 10) });
      }
      return out;
    }
    function drawCatBedBack(x, y) {
      const rx = Math.round(x), ry = Math.round(y);
      ink.save();
      ink.fillStyle = 'rgba(10, 14, 22, 0.34)';
      ink.fillRect(rx - 24, ry - 1, 48, 5);
      ink.fillStyle = '#5c3b1e';
      ink.fillRect(rx - 22, ry - 16, 44, 15);
      ink.fillStyle = '#7e542c';
      ink.fillRect(rx - 20, ry - 15, 40, 12);
      ink.fillStyle = '#a83c32';
      ink.fillRect(rx - 18, ry - 11, 36, 9);
      ink.fillStyle = '#d96952';
      ink.fillRect(rx - 15, ry - 10, 30, 5);
      ink.restore();
    }
    function drawCatBedFront(x, y) {
      const rx = Math.round(x), ry = Math.round(y);
      ink.save();
      ink.fillStyle = '#5c3b1e';
      ink.fillRect(rx - 23, ry - 6, 46, 8);
      ink.fillStyle = '#8f6033';
      ink.fillRect(rx - 21, ry - 5, 42, 6);
      ink.fillStyle = '#b6834c';
      for (let ox = -18; ox <= 14; ox += 8) ink.fillRect(rx + ox, ry - 4, 4, 2);
      ink.fillStyle = '#6e4722';
      for (let ox = -14; ox <= 14; ox += 8) ink.fillRect(rx + ox, ry - 2, 4, 2);
      ink.restore();
    }
    function drawSleepZzz(x, y, t, seed) {
      const phase = (t * 0.55 + seed) % 2.4;
      if (phase > 1.7) return;
      const u = phase / 1.7;
      const alpha = Math.sin(u * Math.PI) * 0.85;
      ink.save();
      ink.globalAlpha = alpha;
      ink.fillStyle = '#fff3cf';
      ink.font = 'bold 10px monospace';
      ink.textAlign = 'center';
      ink.fillText(u > 0.5 ? 'Z' : 'z', Math.round(x + 14 + u * 8), Math.round(y - 26 - u * 16));
      ink.restore();
    }
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const layer = document.createElement('canvas'), ink = layer.getContext('2d');
    layer.setAttribute('aria-hidden', 'true');
    // 猫画布与透明命中层独立叠在蓝图上方，低于全局弹窗和移动端操作栏。
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:45;image-rendering:pixelated';
    root.append(layer);
    const cats = ids.slice(0, 3).map((id, i) => ({
      id, seed: i * 2.17 + Math.random() * 6,
      x: 0, y: 0, drawX: 0, drawY: 0, next: 0, visible: false, react: 0,
      target: null, waypoints: [], speed: 150, pauseUntil: 0,
      swing: 0, swingV: 0, thrown: null, dizzy: 0, squash: 0,
      mood: null, moodUntil: 0, startle: 0, run: null, peeking: null,
    }));
    let readingUntil = 0, protectedAreas = [], forbiddenAreas = [], topSafeY = MIN_Y + 8;
    const inRect = (x, y, r, padX = SIDE, padTop = MIN_Y, padBot = FOOT) =>
      x + padX > r.left && x - padX < r.right && y + padBot > r.top && y - padTop < r.bottom;
    const coversForbidden = (x, y) => y < topSafeY || forbiddenAreas.some(r => inRect(x, y, r, SIDE * 0.9, MIN_Y, FOOT));
    // 移动端整个触摸框都要让开车辆与工具。路过这些区域时仍会画猫，但不接管点按。
    const coversWork = (x, y) => mobile && (carParts.some(r => inRect(x, y, r)) || protectedAreas.some(r => inRect(x, y, r)));
    const coversText = (x, y) => coversForbidden(x, y) || (mobile ? coversWork(x, y) :
      protectedAreas.some(r => inRect(x, y, r, SIDE * 0.72, MIN_Y * 0.82, FOOT * 0.8)));
    let last = 0, nextPaw = performance.now() / 1000 + 3.5, nextLayout = 0, targets = [], paper = null, press = null, disposed = false;
    let visitor = null, lastButton = null, grab = null, hoveredCat = null, carParts = [];
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const notifyIntercept = () => onIntercept?.(!!grab || !!hoveredCat);
    const stopEvent = (e) => {
      e.preventDefault?.();
      e.stopPropagation?.();
      e.stopImmediatePropagation?.();
    };
    function catHitRect(cat) {
      if (!cat.visible || cat.thrown) return null;
      const hx = cat.drawX || cat.x, hy = cat.drawY || cat.y;
      // 桌面猫从工具栏旁经过时，透明抓取框也会盖住蓝图按钮边缘。避开控件，已拎起的猫仍能拖动。
      if (grab?.cat !== cat && (coversWork(hx, hy) || forbiddenAreas.some(r => inRect(hx, hy, r)))) return null;
      let l = hx - SIDE, r = hx + SIDE, tp = hy - HIT_TOP, bt = hy + FOOT;
      if (cat.peeking?.host?.isConnected) {
        const hr = cat.peeking.host.getBoundingClientRect();
        if (cat.peeking.side === 'left') r = Math.min(r, hr.left);
        else if (cat.peeking.side === 'right') l = Math.max(l, hr.right);
        else if (cat.peeking.side === 'top') bt = Math.min(bt, hr.top);
      }
      if (r - l < 12 || bt - tp < 12) return null;
      return { l, r, tp, bt };
    }
    const shield = document.createElement('div');
    if (shield.setAttribute) {
      shield.setAttribute('aria-hidden', 'true');
      shield.className = 'workshop-cat-shield';
    }
    shield.style.cssText = 'position:fixed;inset:0;display:none;pointer-events:auto;z-index:47;cursor:grabbing;background:transparent;touch-action:none;user-select:none';
    const hitEls = cats.map((cat) => {
      const el = document.createElement('div');
      if (el.setAttribute) {
        el.setAttribute('aria-hidden', 'true');
        el.className = 'workshop-cat-hit';
      }
      el.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;display:none;pointer-events:auto;z-index:46;cursor:grab;background:transparent;touch-action:none;user-select:none;border-radius:44% 44% 36% 36%';
      el.addEventListener?.('pointerenter', (e) => {
        if (blocked() || isPartBusy() || !cat.visible || cat.thrown) return;
        hoveredCat = cat;
        notifyIntercept();
        e.stopPropagation?.();
      });
      el.addEventListener?.('pointermove', (e) => {
        if (blocked() || isPartBusy() || !cat.visible || cat.thrown) return;
        if (hoveredCat !== cat) { hoveredCat = cat; notifyIntercept(); }
        e.stopPropagation?.();
      });
      el.addEventListener?.('pointerleave', () => {
        if (hoveredCat === cat && !grab) { hoveredCat = null; notifyIntercept(); }
      });
      el.addEventListener?.('pointerdown', (e) => {
        if (e.button !== 0 || blocked() || isPartBusy() || grab || !cat.visible || cat.thrown) { stopEvent(e); return; }
        stopEvent(e);
        startGrab(cat, e, el);
      });
      for (const ev of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel']) {
        el.addEventListener?.(ev, stopEvent);
      }
      root.append(el);
      return el;
    });
    for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel']) {
      shield.addEventListener?.(ev, stopEvent);
    }
    root.append(shield);
    function hideHitBoxes() {
      for (const el of hitEls) if (el.style.display !== 'none') el.style.display = 'none';
      if (shield.style.display !== 'none') shield.style.display = 'none';
      if (hoveredCat && !grab) { hoveredCat = null; notifyIntercept(); }
    }
    function syncHitBoxes() {
      if (blocked() || document.hidden) { hideHitBoxes(); return; }
      const busy = isPartBusy();
      shield.style.display = grab ? 'block' : 'none';
      for (let i = 0; i < cats.length; i++) {
        const cat = cats[i], el = hitEls[i];
        if (!cat.visible || cat.thrown || busy || (grab && grab.cat !== cat)) {
          if (el.style.display !== 'none') el.style.display = 'none';
          if (hoveredCat === cat && !grab) { hoveredCat = null; notifyIntercept(); }
          continue;
        }
        const rect = catHitRect(cat);
        if (!rect) {
          if (el.style.display !== 'none') el.style.display = 'none';
          if (hoveredCat === cat && !grab) { hoveredCat = null; notifyIntercept(); }
          continue;
        }
        const { l, r, tp, bt } = rect;
        const w = Math.round(r - l), h = Math.round(bt - tp);
        const lx = Math.round(l) + 'px', ty = Math.round(tp) + 'px', ws = w + 'px', hs = h + 'px';
        if (el.style.left !== lx) el.style.left = lx;
        if (el.style.top !== ty) el.style.top = ty;
        if (el.style.width !== ws) el.style.width = ws;
        if (el.style.height !== hs) el.style.height = hs;
        if (el.style.display !== 'block') el.style.display = 'block';
      }
    }

    // 判断控件是否属于金钱或设置禁区，绝不让小猫靠近或拍打。
    function isForbiddenControl(el) {
      if (!el) return true;
      if (el.closest?.('#side, [data-guide-money], .ed-help, .ed-lic-crest, .home-settings, .arena-tools, .report-settings')) return true;
      const title = (el.getAttribute?.('title') || el.getAttribute?.('aria-label') || '').toLowerCase();
      if (/设置|setting|bank|银行|金钱|余额/.test(title)) return true;
      return false;
    }

    // 为当前位置到目标点生成 1~3 个随机弯曲拐点，营造小猫在车间里自由乱跑的轨迹。
    function buildWaypoints(fromX, fromY, toX, toY) {
      const dx = toX - fromX, dy = toY - fromY, dist = Math.hypot(dx, dy);
      if (dist < 110 || reduce.matches) return [{ x: toX, y: toY }];
      const hops = dist > 460 ? (Math.random() < 0.5 ? 3 : 2) : (Math.random() < 0.75 ? 2 : 1);
      const nx = -dy / dist, ny = dx / dist;
      const pts = [];
      let sideBias = Math.random() < 0.5 ? 1 : -1;
      for (let i = 1; i <= hops; i++) {
        const u = i / (hops + 1);
        const jitterAlong = (Math.random() - 0.5) * 0.16;
        const frac = clamp(u + jitterAlong, 0.14, 0.86);
        const arc = (0.38 + Math.random() * 0.62) * Math.min(180, dist * 0.34) * sideBias;
        if (Math.random() < 0.55) sideBias = -sideBias;
        const wx = clamp(fromX + dx * frac + nx * arc, SIDE + 8, innerWidth - SIDE - 8);
        const wy = clamp(fromY + dy * frac + ny * arc, topSafeY + 6, innerHeight - FOOT - 8);
        pts.push({ x: wx, y: wy });
      }
      pts.push({ x: toX, y: toY });
      return pts;
    }

    function flee(cat, t, avoidRect = null, mood = null) {
      cat.pauseUntil = 0;
      cat.waypoints = [];
      if (!choose(cat, t, true, avoidRect)) {
        const edgeX = cat.x > innerWidth / 2 ? SIDE + 12 : innerWidth - SIDE - 12;
        const edgeY = clamp(cat.y + (Math.random() - 0.5) * 160, topSafeY + 8, innerHeight - FOOT - 8);
        cat.target = { x: edgeX, y: edgeY, region: 'bottom', kind: 'rest' };
        cat.next = t + 7 + Math.random() * 6;
      }
      if (mood) {
        cat.mood = mood;
        cat.moodUntil = t + 1.55;
        cat.startle = reduce.matches ? 0 : t + 0.24;
      }
      const delay = mood && !reduce.matches ? 0.18 : 0;
      if (!reduce.matches) {
        cat.run = { start: t + delay, end: t + delay + 0.95, x: cat.x, y: cat.y };
        cat.waypoints = [];
      }
    }

    function startGrab(hit, e, captureEl = null) {
      const now = performance.now() / 1000;
      nextPaw = now + 3;
      withdraw();
      hit.react = now + 0.65;
      hit.run = null;
      hit.dizzy = 0;
      hit.pauseUntil = 0;
      SA.Audio?.meow?.(cats.indexOf(hit));
      grab = {
        cat: hit, id: e.pointerId, touch: e.pointerType === 'touch', startX: e.clientX, startY: e.clientY,
        x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, lastT: now,
        vx: 0, vy: 0, downAt: now, lifted: false, captureEl,
      };
      hoveredCat = hit;
      shield.style.display = 'block';
      if (captureEl && e.pointerId != null) {
        try { captureEl.setPointerCapture?.(e.pointerId); } catch (err) { /* ignore */ }
      }
      notifyIntercept();
    }

    // 轻点猫球触发惊恐/不满逃跑；按住拖动则拎起来挣扎（> < 眼），松手带初速度抛到旁边。
    function touch(e) {
      const now = performance.now() / 1000;
      if (e.type === 'scroll' || e.type === 'pointerdown' || e.type === 'wheel') nextLayout = 0;
      if (e.target && e.target.closest && e.target.closest('.ed-cat')) {
        readingUntil = now + 2.2;
      }
      if (e.type === 'pointerdown' || e.type === 'wheel') {
        nextPaw = now + 3;
        withdraw();
      }
      if (grab && (e.type === 'pointerdown' || e.type === 'wheel')) {
        stopEvent(e);
        // 两指捏合优先于拎猫。此时画布已接管两根手指，不能在松手时再把猫扔出去。
        if (mobile && grab.touch && e.pointerType === 'touch' && grab.id !== e.pointerId &&
            !blocked() && opts.onTouchPair?.(grab, e)) {
          grab = null;
          hideHitBoxes();
        }
        return;
      }
      if (e.type === 'pointerdown') {
        // 命中层上的点击交由对应 hitEl 自身处理，避免与 root 捕获阶段重复触发。
        if (hitEls.includes(e.target)) return;
        // 手机上只认实际命中层，圆角外和更高层的工具按钮都归原控件。
        // 第一指落到画布时立刻让开第二指，不等下一帧才隐藏。
        if (mobile) {
          if (e.pointerType === 'touch') hideHitBoxes();
          return;
        }
        if (e.button !== 0 || blocked() || isPartBusy() || grab) return;
        const hit = cats.find(cat => {
          const rect = catHitRect(cat);
          return rect && e.clientX >= rect.l && e.clientX <= rect.r && e.clientY >= rect.tp && e.clientY <= rect.bt;
        });
        if (hit) {
          stopEvent(e);
          startGrab(hit, e);
        }
      }
    }
    function onWinMove(e) {
      if (!grab || (grab.id != null && e.pointerId !== grab.id)) return;
      stopEvent(e);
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
        grab.cat.mood = null;
      }
      if (grab.lifted) {
        grab.cat.swingV += clamp(-dx * 0.045, -6, 6);
      }
    }
    function onWinUp(e) {
      if (!grab || (grab.id != null && e.pointerId !== grab.id)) return;
      stopEvent(e);
      const now = performance.now() / 1000;
      const g0 = grab, cat = g0.cat;
      grab = null;
      shield.style.display = 'none';
      if (g0.captureEl && e.pointerId != null) {
        try { g0.captureEl.releasePointerCapture?.(e.pointerId); } catch (err) { /* ignore */ }
      }
      if (hoveredCat === cat) hoveredCat = null;
      notifyIntercept();
      if (!g0.lifted) {
        // 未拎起即松手：小猫惊恐炸毛或不满气鼓鼓，原地吓一跳后加速跑掉。
        const mood = Math.random() < 0.55 ? 'scared' : 'grumpy';
        flee(cat, now, { x: cat.x - BODY_X, y: cat.y - BODY_TOP, width: BODY_X * 2, height: BODY_TOP + FOOT }, mood);
        return;
      }
      const stale = now - g0.lastT > 0.12;
      const vx = stale ? 0 : clamp(g0.vx * 0.72, -1100, 1100);
      const vy = stale ? 40 : clamp(g0.vy * 0.72, -980, 520);
      const floor = clamp(Math.max(cat.y + 42, innerHeight - FOOT - 18), topSafeY + 24, innerHeight - FOOT - 8);
      cat.thrown = { vx, vy, angle: clamp(cat.swing || 0, -0.5, 0.5), spin: clamp(vx * 0.006, -8, 8), floor, bounces: 0 };
      cat.swing = 0; cat.swingV = 0;
    }
    function onWinBlur() {
      if (!grab) return;
      onWinUp({ pointerId: grab.id });
    }
    const events = ['pointerdown', 'input', 'wheel', 'scroll'];
    for (const type of events) root.addEventListener(type, touch, { capture: true });
    // 在 window 捕获阶段最先接管拎猫拖动与松手，防止被 root 或底层画布拦截，同时彻底隔离车间底层交互。
    window.addEventListener?.('pointermove', onWinMove, true);
    window.addEventListener?.('pointerup', onWinUp, true);
    window.addEventListener?.('pointercancel', onWinUp, true);
    window.addEventListener?.('blur', onWinBlur);

    // 蓝图仅提供占用与投影，所有猫在同一个覆盖层绘制，拖动期间也保持可见。
    function blueprint(width, height, safe, transform) { paper = { width, height, safe, transform }; }
    function project(target) {
      if (target.region !== 'paper') return target;
      if (!paper || !paper.safe(target.px, target.py)) return null;
      const [x, y] = paper.transform(target.px, target.py);
      return x > SIDE && x < innerWidth - SIDE && y >= topSafeY && y < innerHeight - FOOT ? { ...target, x, y } : null;
    }

    // 动态扫描页面所有可落脚点：按钮旁、动态操作旁、车上具体模块旁、清单模块旁、商店旁以及 UI 边缘探头藏身点。
    function layout(t) {
      nextLayout = t + 0.55;
      if (layer.width !== innerWidth) layer.width = innerWidth;
      if (layer.height !== innerHeight) layer.height = innerHeight;
      targets = [];
      forbiddenAreas = [];
      const header = document.querySelector?.('#side')?.getBoundingClientRect();
      if (header && header.height > 0) {
        forbiddenAreas.push(header);
        topSafeY = Math.max(MIN_Y + 6, Math.ceil(header.bottom + MIN_Y * 0.58));
      } else {
        topSafeY = MIN_Y + 6;
      }
      for (const el of document.querySelectorAll?.('[data-guide-money], .ed-help, .ed-lic-crest, .home-settings, .arena-tools, .ed-view, .fire-control-actions') || []) {
        if (el.getClientRects().length) forbiddenAreas.push(el.getBoundingClientRect());
      }
      const protectedSelector = mobile ? '.ed-view,.ed-exits,.ed-drawer-tab,.dock-ctx,.ed-trial-quote,.ed-weapon-bar' :
        '.panel-tools,.panel-bottom-tabs,.cat-head,.mrow,.ed-tabs,.ed-sheet-paper > *,.ed-exits button,.ed-exit-warn,.dock-ctx,.ed-landscape-panes,.ed-trial-quote,.ed-help';
      protectedAreas = [...root.querySelectorAll(protectedSelector)]
        .filter(el => el.getClientRects().length).map(el => el.getBoundingClientRect());

      const exit = root.querySelector('.ed-landscape-exit')?.getBoundingClientRect();
      const pushSpot = (spot) => {
        if (spot.x < SIDE * 0.5 || spot.x > innerWidth - SIDE * 0.5) return;
        if (spot.y < topSafeY || spot.y > innerHeight - FOOT) return;
        if (exit && spot.region === 'right' && spot.y > exit.top - 20 * SCALE) return;
        if (spot.kind !== 'peek' && coversText(spot.x, spot.y)) return;
        if (spot.kind === 'peek' && (coversForbidden(spot.x, spot.y) || coversWork(spot.x, spot.y))) return;
        targets.push(spot);
      };

      // 1. 车间各类静态 & 动态按钮旁边（撤销/重置、修理、出战拉杆、商店开关、底栏标签、层切换、重装甲/交易按钮等）
      const anchorSpecs = [
        ['.ed-undo', 'stage', 'undo', 'right'],
        ['.ed-repair-button', 'bottom', 'repair', 'top'],
        ['.ed-lever button', 'bottom', 'deploy', 'left'],
        ['.ed-cat .switch', 'right', 'shop', 'left'],
        ['.ed-view button', 'stage', 'viewbtn', 'bottom'],
        ['.panel-bottom-tabs .pm-tab', 'right', 'tab', 'left'],
        ['.inventory-trade button', 'right', 'trade', 'left'],
        ['.dock-ctx', 'bottom', 'ctx', 'top'],
        ['.plate-name', 'left', 'name', 'right'],
      ];
      for (const [selector, region, kind, pref] of anchorSpecs) {
        const els = [...root.querySelectorAll(selector)].filter(el => el.getClientRects().length && !isForbiddenControl(el));
        for (const el of els.slice(0, 3)) {
          const r = el.getBoundingClientRect();
          const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
          const candidates = pref === 'left'
            ? [[r.left - SIDE * 0.75, clamp(cy + 18 * SCALE, topSafeY, innerHeight - FOOT), r.left]]
            : pref === 'right'
              ? [[r.right + SIDE * 0.75, clamp(cy + 18 * SCALE, topSafeY, innerHeight - FOOT), r.right]]
              : pref === 'top'
                ? [[clamp(cx + (Math.random() - 0.5) * r.width * 0.5, SIDE, innerWidth - SIDE), r.top - 4, cx]]
                : [[clamp(cx, SIDE, innerWidth - SIDE), r.bottom + MIN_Y * 0.65, cx]];
          for (const [x, y, edge] of candidates) {
            pushSpot({ x, y, region, kind, selector, el, edge });
          }
        }
      }

      // 2. 车上具体的模块旁边（动态跟随玩家当前搭的每个零件：大炮、锅炉、驾驶舱、甲片、底盘周围）
      if (carParts.length) {
        const sample = carParts.slice().sort(() => Math.random() - 0.5).slice(0, 6);
        for (const part of sample) {
          const cx = part.left + part.width / 2;
          const spots = [
            { x: cx, y: part.top - 2, edge: cx },                                   // 蹲在模块顶上
            { x: part.left - SIDE * (mobile ? 1.3 : 0.62), y: part.bottom, edge: part.left },
            { x: part.right + SIDE * (mobile ? 1.3 : 0.62), y: part.bottom, edge: part.right },
          ];
          const chosen = spots[Math.floor(Math.random() * spots.length)];
          pushSpot({ x: chosen.x, y: chosen.y, region: 'car', kind: 'carPart', edge: chosen.edge, partId: part.id });
        }
      }

      // 3. 藏在 UI 面板 / 模块清单条目后面一点、探出猫脑袋偷看的秘密藏身点（kind: 'peek'）
      const panelEl = root.querySelector('.ed-panel');
      if (panelEl && panelEl.getClientRects().length) {
        const pr = panelEl.getBoundingClientRect();
        // 模块清单左侧边缘多个高度（靠近具体模块卡片 .mrow）
        const visibleRows = [...panelEl.querySelectorAll('.mrow, .hull-nav-item')].filter(el => {
          const rr = el.getBoundingClientRect();
          return rr.height > 0 && rr.top >= pr.top + 36 && rr.bottom <= pr.bottom - 36;
        });
        const pickRows = visibleRows.sort(() => Math.random() - 0.5).slice(0, 4);
        for (const row of pickRows) {
          const rr = row.getBoundingClientRect();
          const py = clamp(rr.top + rr.height * 0.72, Math.max(topSafeY, pr.top + MIN_Y * 0.5), Math.min(innerHeight - FOOT, pr.bottom - 14));
          pushSpot({
            x: pr.left - SIDE * 0.36, y: py,
            region: 'peek-right', kind: 'peek', side: 'left',
            host: panelEl, edge: pr.left - 40,
          });
        }
        // 模块清单底部上方边缘探头（如果面板没贴满底部）
        // 收起到屏外的侧栏仍有布局尺寸，不能把它的顶边夹回视口充作探头落点。
        if (pr.top > topSafeY + 12 && pr.left < innerWidth && pr.right > 0) {
          pushSpot({
            x: clamp(pr.left + pr.width * (0.28 + Math.random() * 0.44), SIDE, innerWidth - SIDE),
            y: pr.top + RADIUS * 0.6,
            region: 'peek-right', kind: 'peek', side: 'top',
            host: panelEl, edge: pr.left,
          });
        }
      }
      // 左侧性能夹板右侧边缘探出猫脑袋
      const sheetEl = root.querySelector('.ed-sheet');
      if (sheetEl && sheetEl.getClientRects().length) {
        const sr = sheetEl.getBoundingClientRect();
        for (const frac of [0.28, 0.56, 0.80]) {
          const py = clamp(sr.top + sr.height * frac, Math.max(topSafeY, sr.top + MIN_Y * 0.6), Math.min(innerHeight - FOOT, sr.bottom - 16));
          pushSpot({
            x: sr.right + SIDE * 0.36, y: py,
            region: 'peek-left', kind: 'peek', side: 'right',
            host: sheetEl, edge: sr.right + 40,
          });
        }
      }
      // 下方操作栏边缘探出猫脑袋
      const dockCtx = root.querySelector('.dock-ctx');
      if (dockCtx && dockCtx.getClientRects().length) {
        const dr = dockCtx.getBoundingClientRect();
        if (dr.width > 120) {
          pushSpot({
            x: clamp(dr.left + dr.width * (0.25 + Math.random() * 0.5), SIDE, innerWidth - SIDE),
            y: dr.top + RADIUS * 0.65,
            region: 'peek-bottom', kind: 'peek', side: 'top',
            host: dockCtx, edge: dr.left + dr.width / 2,
          });
        }
      }

      // 4. 蓝图纸四周随机空旷落脚点（自由乱跑）
      if (paper) {
        let added = 0;
        for (let n = 0; n < 24 && added < 6; n++) {
          const px = 28 + Math.random() * Math.max(1, paper.width - 56);
          const py = 44 + Math.random() * Math.max(1, paper.height - 56);
          const point = project({ region: 'paper', kind: 'paper', px, py });
          if (point && !coversText(point.x, point.y) && !targets.some(other => other.region === 'paper' && Math.hypot(other.x - point.x, other.y - point.y) < GAP * 0.85)) {
            targets.push(point);
            added++;
          }
        }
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
    // 只借用控件的位置和声音，绝不调用 click、focus、交易或导航处理函数；严格避开金钱与设置控件。
    function investigate(t) {
      nextPaw = t + 2.5;
      const buttons = [...root.querySelectorAll('button,.switch')];
      const options = [];
      for (const el of buttons) {
        if (isForbiddenControl(el) || el.matches(':disabled,[aria-disabled="true"],.off') || !el.getClientRects().length) continue;
        const r = el.getBoundingClientRect(), cy = (r.top + r.bottom) / 2;
        if (r.top < topSafeY - MIN_Y * 0.5) continue;
        const dir = (r.left + r.right) / 2 > innerWidth / 2 ? 1 : -1;
        const tx = dir > 0 ? r.left + Math.min(14, r.width / 2) : r.right - Math.min(14, r.width / 2);
        const x = (dir > 0 ? r.left : r.right) - dir * (SIDE + 10);
        const y = Math.min(innerHeight - FOOT, Math.max(topSafeY, cy + 21));
        if (x < SIDE || x > innerWidth - SIDE || Math.abs(y - cy - 21) > 36 || coversText(x, y) || !el.contains(document.elementFromPoint(tx, cy))) continue;
        const beds = bedCount();
        const near = cats.filter((cat, idx) => idx >= beds && cat.visible && !cat.run && !crowded(cat, { x, y }))
          .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
        if (!near) continue;
        const sound = el.dataset.sound || (el.matches('.ed-tab,.switch,.pm-tab') ? 'switch' : el.matches('.mrow') ? 'pick'
          : el.closest('.ed-lever') ? 'lever' : el.matches('.ed-repair-button') ? 'repair'
          : el.matches('.ed-undo') ? 'remove' : el.matches('.bp-save') ? 'save' : el.matches('.primary') ? 'confirm' : 'click');
        const weight = el.dataset.sound ? 3 : el.matches('.mrow') ? 0.25 : 1;
        const score = el === lastButton ? -1 : Math.random() ** (1 / weight);
        options.push({ near, el, tx, cy, sound, score, x, y, edge: tx,
          region: el.closest('.ed-cat') ? 'right' : 'bottom', kind: 'button' });
      }
      if (!options.length) return;
      const { near, ...target } = options.sort((a, b) => b.score - a.score)[0];
      visitor = near;
      visitor.target = target;
      visitor.waypoints = buildWaypoints(visitor.x, visitor.y, target.x, target.y);
      visitor.speed = 140 + Math.random() * 85;
      visitor.next = t + 11;
      visitor.paw = { target };
      nextPaw = t + 7 + 5 * Math.random();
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

    function crowded(cat, point) {
      return cats.some(other => other !== cat && other.target && Math.hypot(other.target.x - point.x, other.target.y - point.y) < GAP);
    }

    function choose(cat, t, fleeing = false, avoid = null) {
      const occupied = region => cats.filter(other => other !== cat && other.target?.region === region).length;
      let choices = targets.filter(point => !coversWork(point.x, point.y) && occupied(point.region) < 2 && (!fleeing || point.region !== 'paper') &&
        (!avoid || point.x + BODY_X <= avoid.x || point.x - BODY_X >= avoid.x + avoid.width || point.y <= avoid.y || point.y - BODY_TOP >= avoid.y + avoid.height) &&
        !crowded(cat, point));
      // 尽量挑一个与当前位置有距离的新点，鼓励满屏到处窜。
      const far = choices.filter(point => Math.hypot(point.x - cat.x, point.y - cat.y) > 90);
      if (far.length) choices = far;
      const fresh = choices.filter(point => point.region !== cat.target?.region);
      if (fresh.length && Math.random() < 0.78) choices = fresh;
      const point = choices[Math.floor(Math.random() * choices.length)];
      if (!point) return false;
      cat.target = point;
      // 更活泼的随机停留时长，让三只猫轮番在各处乱跑与探头。
      cat.next = reduce.matches ? Infinity : t + (point.kind === 'peek' ? 5.5 + Math.random() * 5.5 : 4.2 + Math.random() * 7.2);
      cat.speed = Math.random() < 0.45 ? (180 + Math.random() * 75) : (108 + Math.random() * 48);
      cat.pauseUntil = 0;
      if (!cat.visible || reduce.matches) {
        cat.x = point.x; cat.y = point.y;
        cat.waypoints = [];
      } else if (!fleeing) {
        cat.waypoints = buildWaypoints(cat.x, cat.y, point.x, point.y);
      } else {
        cat.waypoints = [];
      }
      if (fleeing && !reduce.matches) cat.run = { start: t, end: t + 1.15, x: cat.x, y: cat.y };
      return true;
    }

    // 在正式装配校验之后、扣库存和移动车辆之前调用，失败一次只驱赶未入窝的猫，不修改资产。
    function displace(rect) {
      if (disposed || blocked()) return false;
      const t = performance.now() / 1000;
      const beds = bedCount();
      const hit = cats.filter((cat, idx) => idx >= beds && cat.visible && !cat.run &&
        cat.x + BODY_X > rect.x && cat.x - BODY_X < rect.x + rect.width && cat.y > rect.y && cat.y - BODY_TOP < rect.y + rect.height);
      for (const cat of hit) {
        const mood = Math.random() < 0.5 ? 'scared' : 'grumpy';
        flee(cat, t, rect, mood);
      }
      return hit.length > 0;
    }

    // 绘制藏在 UI 面板后方探出猫脑袋的小猫（用 evenodd 反向裁剪避开面板内部，绝不遮挡 UI 文字）。
    function paintPeeking(cat, point, t, look, pose, poseXf) {
      const hr = point.host?.isConnected ? point.host.getBoundingClientRect() : null;
      if (!hr || !hr.width || !hr.height) {
        SA.Animals.paint(ink, cat.id, cat.x, cat.y, RADIUS, t, look, pose, poseXf);
        cat.drawX = cat.x; cat.drawY = cat.y;
        return;
      }
      // 减少动效时探头的位置也要静止，否则画面和透明命中框仍会跟着呼吸左右摆动。
      const breath = 0.5 + 0.5 * Math.sin((reduce.matches ? 0 : t) * 1.85 + cat.seed);
      const poke = 0.36 + breath * 0.34; // 0.36 -> 0.70 缓缓探出来再微缩
      let px = cat.x, py = cat.y, angle = 0;
      if (point.side === 'left') {
        px = hr.left - RADIUS * (0.25 + poke * 0.85);
        py = clamp(cat.y, Math.max(topSafeY, hr.top + MIN_Y * 0.4), Math.min(innerHeight - FOOT, hr.bottom - 10));
        angle = -0.18 * poke;
      } else if (point.side === 'right') {
        px = hr.right + RADIUS * (0.25 + poke * 0.85);
        py = clamp(cat.y, Math.max(topSafeY, hr.top + MIN_Y * 0.4), Math.min(innerHeight - FOOT, hr.bottom - 10));
        angle = 0.18 * poke;
      } else {
        px = clamp(cat.x, hr.left + SIDE * 0.4, hr.right - SIDE * 0.4);
        py = hr.top + RADIUS * (1.28 - poke * 0.82);
      }
      cat.drawX = px; cat.drawY = py;
      ink.save();
      ink.beginPath();
      ink.rect(0, 0, layer.width, layer.height);
      ink.rect(hr.left, hr.top, hr.width, hr.height);
      ink.clip('evenodd');
      const xf = poseXf || { angle, sx: 1, sy: 1 };
      SA.Animals.paint(ink, cat.id, px, py, RADIUS, !reduce.matches ? t : 0, look, pose, xf);
      ink.restore();
    }

    function frame(t, cockpit, parts = null) {
      if (disposed) return;
      if (Array.isArray(parts)) carParts = parts;
      const dt = Math.min(0.05, Math.max(0, t - last)); last = t;
      ink.clearRect(0, 0, layer.width, layer.height);
      if (blocked() || document.hidden) { for (const cat of cats) { cat.visible = false; cat.peeking = null; } hideHitBoxes(); withdraw(); return; }
      const resized = layer.width !== innerWidth || layer.height !== innerHeight;
      if (resized) sizeCats();
      if (resized || reduce.matches) withdraw();
      else if (!visitor && t >= nextPaw && t >= readingUntil) investigate(t);
      if (resized || t >= nextLayout) {
        layout(t);
        for (const cat of cats) {
          const old = cat.target;
          if (resized) {
            // 切换横竖屏时控件可能已折叠，仍连接着的旧面板也可能移到屏外。
            // 纸面坐标可以重新投影，其余落点只从新布局中选择。
            cat.target = old?.region === 'paper' ? project(old) : null;
            cat.run = null; cat.waypoints = [];
          } else if (old?.kind === 'peek') {
            if (!old.host?.isConnected) cat.target = null;
          } else if (old?.selector) {
            cat.target = targets.find(point => point.selector === old.selector && point.el === old.el) || old;
          }
        }
      }
      if (grab && !grab.lifted && t - grab.downAt >= 0.16) {
        grab.lifted = true;
        grab.cat.run = null;
        grab.cat.mood = null;
      }
      const beds = bedCount();
      const slots = bedSlots(beds);
      const walkers = () => cats.filter((c, idx) => idx >= beds && c.walking).length;
      for (let ci = 0; ci < cats.length; ci++) {
        const cat = cats[ci];
        cat.peeking = null;
        if (ci < beds && slots[ci] && !(grab && grab.lifted && grab.cat === cat) && !cat.thrown) {
          // 已购猫窝：对应小猫乖乖蜷缩在猫窝内打盹，不再出来乱跑挡蓝图
          const slot = slots[ci];
          cat.x = slot.x; cat.y = slot.y - 3;
          cat.drawX = cat.x; cat.drawY = cat.y;
          cat.walking = false; cat.run = null; cat.waypoints = []; cat.paw = null; cat.target = null;
          const breath = Math.sin(t * 2.1 + cat.seed) * 0.035;
          drawCatBedBack(slot.x, slot.y);
          SA.Animals.paint(ink, cat.id, cat.x, cat.y, RADIUS * 0.9, !reduce.matches ? t * 0.45 : 0, ci % 2 ? -1 : 1, 'rest', { angle: 0, sx: 1.06 + breath, sy: 0.88 - breath });
          drawCatBedFront(slot.x, slot.y);
          if (!reduce.matches) drawSleepZzz(slot.x, slot.y, t, cat.seed);
          cat.visible = true;
          continue;
        }
        if (grab && grab.lifted && grab.cat === cat) {
          const tx = clamp(grab.x, SIDE, innerWidth - SIDE);
          const ty = clamp(grab.y + RADIUS * 1.45, topSafeY, innerHeight - FOOT);
          cat.x += (tx - cat.x) * Math.min(1, dt * 26);
          cat.y += (ty - cat.y) * Math.min(1, dt * 26);
          cat.drawX = cat.x; cat.drawY = cat.y;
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
          if (cat.y < topSafeY) { cat.y = topSafeY; th.vy = Math.abs(th.vy) * 0.45; }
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
          cat.drawX = cat.x; cat.drawY = cat.y;
          SA.Animals.paint(ink, cat.id, cat.x, cat.y, RADIUS, t, th.vx < 0 ? -1 : 1, 'thrown', { angle: clamp(th.angle, -0.65, 0.65), sx: 1.04, sy: 0.96 });
          cat.visible = true;
          continue;
        }
        if (cat.dizzy > t) {
          cat.squash = Math.max(0, cat.squash - dt * 5.2);
          const sq = cat.squash;
          cat.drawX = cat.x; cat.drawY = cat.y;
          SA.Animals.paint(ink, cat.id, cat.x, cat.y, RADIUS, t, 1, 'thrown', { angle: Math.sin(t * 36) * 0.08 * sq, sx: 1 + 0.24 * sq, sy: 1 - 0.22 * sq });
          cat.visible = true;
          continue;
        }
        if (cat.dizzy > 0 && cat.dizzy <= t) {
          cat.dizzy = 0;
          flee(cat, t, null, 'grumpy');
        }

        let point = cat.target;
        if (point?.region === 'paper') point = project(point);
        if (point && ((resized && crowded(cat, point)) || coversWork(point.x, point.y))) point = null;
        // 允许最多两只猫同时自由乱跑，车间充满生机。
        if (!point || (t >= cat.next && walkers() < 2)) {
          if (!choose(cat, t) && !point) cat.target = null;
          point = cat.target && (cat.target.region === 'paper' ? project(cat.target) : cat.target);
        }
        if (!point) { cat.visible = false; cat.walking = false; continue; }
        cat.target = point;
        if (resized) { cat.x = point.x; cat.y = point.y; cat.waypoints = []; }

        let moveDx = point.x - cat.x, moveDy = point.y - cat.y;
        const totalDist = Math.hypot(moveDx, moveDy);
        if (cat.run && t >= cat.run.start) {
          const progress = Math.min(1, Math.max(0, (t - cat.run.start) / (cat.run.end - cat.run.start)));
          cat.x = cat.run.x + (point.x - cat.run.x) * progress;
          cat.y = cat.run.y + (point.y - cat.run.y) * progress;
          if (progress === 1) cat.run = null;
        } else if (!cat.run) {
          if (cat.pauseUntil > t) {
            moveDx = 0; moveDy = 0;
          } else {
            const wp = cat.waypoints.length ? cat.waypoints[0] : point;
            const wx = wp.x - cat.x, wy = wp.y - cat.y, wd = Math.hypot(wx, wy);
            moveDx = wx; moveDy = wy;
            if (wd <= 6 * SCALE && cat.waypoints.length > 1) {
              cat.waypoints.shift();
              // 拐点偶发短暂停顿张望，更像真实小猫。
              if (Math.random() < 0.28) cat.pauseUntil = t + 0.24 + Math.random() * 0.34;
            } else if (wd > 0.5) {
              const spd = (cat.speed || 150) * SCALE;
              const step = reduce.matches ? 1 : Math.min(1, dt * spd / Math.max(1, wd));
              cat.x = clamp(cat.x + wx * step, SIDE * 0.45, innerWidth - SIDE * 0.45);
              cat.y = clamp(cat.y + wy * step, topSafeY, innerHeight - FOOT);
              if (cat.waypoints.length === 1 && Math.hypot(point.x - cat.x, point.y - cat.y) < 4 * SCALE) cat.waypoints = [];
            }
          }
        }

        const arrived = totalDist < 5 * SCALE && (!cat.waypoints.length || cat.waypoints.length <= 1);
        const acting = arrived && !reduce.matches;
        const reach = cat.paw ? reachButton(cat, t, acting) : 0;
        cat.walking = !arrived && !(cat.pauseUntil > t);
        if (cat.mood && t >= cat.moodUntil && !cat.run) cat.mood = null;
        const startled = cat.startle > t;
        const pose = cat.mood || '';
        const moving = cat.walking || cat.react > t || startled || !!cat.run;
        const startleJump = startled ? Math.sin(Math.max(0, Math.min(1, (cat.startle - t) / 0.24)) * Math.PI) * 18 * SCALE : 0;
        const fastRun = !!cat.run || (cat.walking && cat.speed > 175);
        const hop = startleJump + (!reduce.matches && moving && !startled ? Math.abs(Math.sin(t * (fastRun ? 26 : 15))) * (fastRun ? 4.8 : 3) * SCALE : 0);
        const phase = t * 2.5, direction = point.kind === 'shop' ? 1 : point.side === 'left' ? -1 : point.side === 'right' ? 1 : Math.sign((point.edge ?? point.x) - cat.x) || 1;
        const glance = acting && point.kind === 'deploy' && cockpit && Math.cos(phase) < 0;
        const look = cat.walking ? (Math.sign(moveDx) || 1) : glance ? Math.sign(cockpit[0] - cat.x) : direction;
        const curious = acting && Math.sin(t * 0.42 + cat.seed) > 0.72;
        const lean = direction * reach * 7;
        const poseXf = startled
          ? { angle: Math.sin(t * 58) * (pose === 'grumpy' ? 0.14 : 0.09), sx: pose === 'scared' ? 0.88 : 1.08, sy: pose === 'scared' ? 1.18 : 0.92 }
          : pose && cat.run
            ? { angle: Math.sin(t * 34) * 0.08, sx: 1.04, sy: 0.96 }
            : null;

        // 到达 UI 边缘藏身点且没有惊恐跑动时：躲在面板后方探出猫脑袋偷看！
        if (arrived && point.kind === 'peek' && !cat.run && !startled) {
          cat.peeking = point;
          paintPeeking(cat, point, t, look || 1, pose, poseXf);
          cat.visible = true;
          continue;
        }
        // 绝对不可覆盖顶栏金钱/设置禁区；路过文字控件时保持不挡字。
        if (coversForbidden(cat.x + lean, cat.y - hop) || (!cat.walking && !cat.run && point.kind !== 'peek' && coversText(cat.x + lean, cat.y - hop))) {
          cat.visible = false;
          continue;
        }
        cat.drawX = cat.x + lean;
        cat.drawY = cat.y - hop;
        const pawDir = reach > 0.01 ? (Math.sign(point.tx - cat.drawX) || 1) : 0;
        const drawXf = pawDir ? { ...(poseXf || {}), hidePaw: pawDir } : poseXf;
        SA.Animals.paint(ink, cat.id, cat.drawX, cat.drawY, RADIUS, !reduce.matches && (moving || curious || reach) ? t : 0, look || 1, pose, drawXf);
        if (reach > 0.01) SA.Animals.paw(ink, cat.id, cat.drawX, cat.drawY, point.tx, point.cy, reach, RADIUS);
        cat.visible = true;
      }
      syncHitBoxes();
    }
    function dispose() {
      disposed = true; grab = null; hoveredCat = null; withdraw();
      layer.remove?.();
      shield.remove?.();
      for (const el of hitEls) el.remove?.();
      for (const type of events) root.removeEventListener(type, touch, true);
      window.removeEventListener?.('pointermove', onWinMove, true);
      window.removeEventListener?.('pointerup', onWinUp, true);
      window.removeEventListener?.('pointercancel', onWinUp, true);
      window.removeEventListener?.('blur', onWinBlur);
    }
    return { blueprint, frame, displace, dispose, isActive: () => !!grab || !!hoveredCat };
  }
  return { create };
})();
