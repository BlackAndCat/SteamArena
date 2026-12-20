// 按实际进度显示教学提示，文字从当前语言配置读取。
// · 全部台词从 config/text.json（及当前语言包）读取 story:guide.<id>；若作者清空某条文案则静默跳过，不卡流程。
// · 普通旁白可关闭；桌面新档首次组装与出战由明确的点击或放置事件推进，聚焦当前目标。
// · 使用几何避让定位与视口夹紧，确保不遮挡竖屏摇杆/瞄准圈、战场计时与名牌、白旗电报及车间导航/商店/选件按钮；
//   战斗中的提示条文字区不拦截指针事件，仅关闭按钮可点。
// · 已读进度沿用 SA.Story.seen / mark（键 guide:<id>），区分主动关闭/停留读完与短时被替换，不动玩家存档结构。
window.SA = window.SA || {};

SA.Guide = (() => {
  const h = SA.h;
  const key = (id) => `guide:${id}`;
  const seen = (id) => SA.Story.seen(key(id));
  const mark = (id) => SA.Story.mark(key(id));
  const $ = (sel) => (typeof sel === 'function' ? sel() : typeof sel === 'string' ? document.querySelector(sel) : (sel || null));

  // 读取配置文案：过滤空行，返回首句可用文本
  const lines = (id) => {
    let rows;
    try { rows = SA.StoryData ? SA.StoryData.get(`guide.${id}`) : null; } catch (e) { rows = null; }
    if (!rows) rows = (SA.STORY.guides || {})[id] || [];
    return rows.map(l => (typeof l === 'string' ? { text: l } : { ...l })).filter(l => (l.text || '').trim());
  };
  const firstText = (id) => {
    const list = lines(id);
    return list.length ? list[0].text.trim() : '';
  };

  const MIN_READ_MS = 2200;    // 停留满此时长才视为已读；若短于此时长被另一条替换则不消耗已读
  const replacedCount = {};    // 防止极端情况下同一条提示被无限反复替换

  let active = null;           // 当前活跃提示条 { id, modal, shownAt, stop }
  let pendingTimer = 0;        // 等待页面空闲的定时器
  let lastBattleAt = -Infinity; // 战斗中相邻提示条的最小冷却，防止连续刷屏（首次不受限制）

  function clear(reason = 'clear') {
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = 0; }
    if (active) { const a = active; active = null; a.stop(reason); }
  }

  function onModalClose() {
    if (active && active.modal) clear('modal-close');
  }

  // 普通提示框住元素；装车可按蓝图缩放后的实际零件范围聚焦。
  function spot(dim = false, locate) {
    const el = h('div', { class: dim ? 'guide-spot dim' : 'guide-spot' });
    document.body.append(el);
    let target = null, raf = 0;
    const tick = () => {
      const t = $(target);
      if (t && t.isConnected && t.getClientRects().length) {
        const r = locate ? locate() : t.getBoundingClientRect(), pad = 4;
        // 卷出目录的物品仍有布局坐标。只框滚动区中实际可见的部分，不能把框画到旁边的蓝图或工单上。
        const side = t.closest?.('.ed-landscape-controls');
        const clip = (side || t.closest?.('.panel-list'))?.getBoundingClientRect();
        const top = clip ? Math.max(r.top, clip.top) : r.top;
        const bottom = side ? Math.min(r.bottom, side.querySelector('.ed-landscape-exit').getBoundingClientRect().top)
          : clip ? Math.min(r.bottom, clip.bottom) : r.bottom;
        if (r.width > 0 && bottom > top) {
          el.style.cssText = `left:${Math.round(r.left - pad)}px;top:${Math.round(top - pad)}px;width:${Math.round(r.width + pad * 2)}px;height:${Math.round(bottom - top + pad * 2)}px`;
          el.hidden = false;
        } else el.hidden = true;
      } else el.hidden = true;
      raf = requestAnimationFrame(tick);
    };
    return {
      set(t) {
        target = t;
        cancelAnimationFrame(raf);
        if (t) tick(); else el.hidden = true;
      },
      close() { cancelAnimationFrame(raf); el.remove(); },
    };
  }

  // ---------- 几何避让定位器 ----------
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function rectOf(sel) {
    const el = $(sel);
    if (!el || !el.isConnected || !el.getClientRects || !el.getClientRects().length) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r : null;
  }
  function overlapArea(a, b) {
    const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return x * y;
  }
  function viewport() {
    const vv = window.visualViewport, de = document.documentElement;
    const w = Math.min((vv && vv.width) || Infinity, window.innerWidth || Infinity, (de && de.clientWidth) || Infinity);
    const h = Math.min((vv && vv.height) || Infinity, window.innerHeight || Infinity, (de && de.clientHeight) || Infinity);
    return {
      w: Math.round(Number.isFinite(w) && w > 0 ? w : 1280),
      h: Math.round(Number.isFinite(h) && h > 0 ? h : 720),
    };
  }

  function positionBox(box, opts) {
    const vp = viewport(), pad = 6;
    const { id, page, modal, target } = opts;

    // 1. 先按容器决定合理宽度，再测量真实高度
    let anchorLeft = pad, anchorRight = vp.w - pad, maxW = Math.min(640, vp.w - pad * 2);
    if (page === 'garage' && !modal) {
      const st = rectOf('.ed-stage');
      const sheet = rectOf('.ed-sheet');
      // 竖屏说明借用性能单，关闭时不改变蓝图大小和零件落点。
      if (sheet && st && sheet.bottom <= st.top && sheet.height > 0) {
        box.style.width = `${sheet.width}px`;
        box.style.left = `${sheet.left}px`;
        let top = sheet.top;
        const name = id === 'garage.build' && rectOf('.ed-sheet .plate-name');
        if (name && name.bottom > sheet.top) {
          // 首次装车保留车名输入框。短屏性能单只够一行，借用顶部计数器，避开设置按钮。
          top = name.bottom + pad;
          if (top + box.offsetHeight > sheet.bottom) {
            const gear = rectOf('#side > :last-child');
            if (gear) box.style.width = `${gear.left - sheet.left - pad}px`;
            top = pad;
          }
        }
        box.style.top = `${top}px`;
        return;
      }
      if (st && st.width >= 200) {
        anchorLeft = Math.max(pad, st.left + pad);
        anchorRight = Math.min(vp.w - pad, st.right - pad);
        maxW = Math.min(620, Math.max(180, anchorRight - anchorLeft));
      }
    } else if (page === 'battle' && !modal) {
      const st = rectOf('.bt-stage');
      if (st && vp.w > vp.h && st.width >= 260) {
        anchorLeft = Math.max(pad, st.left + pad);
        anchorRight = Math.min(vp.w - pad, st.right - pad);
        maxW = Math.min(600, Math.max(220, anchorRight - anchorLeft));
      } else {
        maxW = Math.min(580, vp.w - pad * 2);
      }
    }
    box.style.width = `${Math.max(160, Math.round(maxW))}px`;
    box.style.transform = 'none';
    box.style.bottom = 'auto';

    const measured = box.getBoundingClientRect ? box.getBoundingClientRect() : { width: maxW, height: 48 };
    const bw = Math.min(vp.w - pad * 2, Math.max(160, Math.round(measured.width || maxW)));
    const bh = Math.min(vp.h - pad * 2, Math.max(32, Math.round(measured.height || 48)));

    // 2. 收集关键禁止遮挡矩形（带权重：核心导航与输入控件权重极高）
    const avoid = [];
    const addAvoid = (sel, weight = 100) => {
      if (typeof sel === 'string') {
        document.querySelectorAll?.(sel).forEach(el => {
          if (!el.isConnected || !el.getClientRects?.().length) return;
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) avoid.push({ r, w: weight });
        });
      } else {
        const r = rectOf(sel);
        if (r) avoid.push({ r, w: weight });
      }
    };

    if (modal) {
      addAvoid('#modal > .panel', 120);
      addAvoid('#modal .dialog-actions', 200);
    } else if (page === 'garage') {
      addAvoid('.ed-lever', 200);
      addAvoid('.ed-dock', 140);
      addAvoid('.ed-landscape-exit', 200);
      addAvoid('.ed-landscape-panes', 160);
      addAvoid('.ed-view', 150);
      addAvoid('.ed-panel .switch', 180);
      addAvoid('.ed-cat', 80);
      addAvoid('.ed-sheet', 80);
      addAvoid('#side', 120);
      addAvoid('.ed-tip', 40);
      addAvoid('.ed-help', 100);
      if (target) addAvoid(target, 90);
    } else if (page === 'battle') {
      const surEl = document.querySelector?.('.bt-sur');
      const stEl = document.querySelector?.('.bt-stage');
      let surStable = rectOf(surEl);
      // .bt-sur 有 0.3s 向下滑入动画（translateY -40px -> 0）；合并其最终落位，确保动画全程与落定后都不重叠
      if (surEl && stEl && surStable) {
        const stR = rectOf(stEl);
        if (stR && surEl.offsetHeight > 0) {
          const finalTop = stR.top + surEl.offsetTop;
          const finalBottom = finalTop + surEl.offsetHeight;
          surStable = {
            left: surStable.left,
            right: surStable.right,
            top: Math.min(surStable.top, finalTop),
            bottom: Math.max(surStable.bottom, finalBottom),
            width: surStable.width,
            height: Math.max(surStable.bottom, finalBottom) - Math.min(surStable.top, finalTop),
          };
        }
      }
      addAvoid('.bt-top', 600);
      if (surStable) avoid.push({ r: surStable, w: 600 });
      addAvoid('.bt-stick', 600);
      addAvoid('.bt-aimhome', 600);
      addAvoid('.bt-move', 250);
      addAvoid('.dash-act', 200);
      addAvoid('.dash-keys', 140);
      addAvoid('.bt-scope.on', surStable ? 40 : 90);
      addAvoid('.dash-car', 60);
      addAvoid('#modal > .panel', 500);
      addAvoid('#modal .dialog-actions', 600);
    } else if (page === 'arena') {
      addAvoid('.ar-go .px-thr', 180);
      addAvoid('.ar-garage', 160);
      addAvoid('#side', 100);
    }

    // 3. 构造页面适配候选坐标 [cx, y]
    const cx = (anchorLeft + anchorRight) / 2;
    const cands = [];
    const pushY = (y, xCenter = cx, bias = 0) => {
      if (!Number.isFinite(y)) return;
      const left = clamp(Math.round(xCenter - bw / 2), pad, Math.max(pad, vp.w - bw - pad));
      const top = clamp(Math.round(y), pad, Math.max(pad, vp.h - bh - pad));
      cands.push({ left, top, right: left + bw, bottom: top + bh, bias });
    };

    if (modal) {
      const panel = rectOf('#modal > .panel');
      if (panel) {
        pushY(panel.top - bh - 8, vp.w / 2, 0);
        pushY(panel.bottom + 8, vp.w / 2, 10);
      }
      pushY(pad, vp.w / 2, 20);
      pushY(vp.h - bh - pad, vp.w / 2, 30);
    } else if (page === 'garage') {
      const st = rectOf('.ed-stage'), vw = rectOf('.ed-view'), side = rectOf('#side');
      if (st) {
        const viewInsideTop = vw && vw.top >= st.top - 4 && vw.bottom < st.top + 96 && vw.left < st.right;
        if (viewInsideTop) pushY(vw.bottom + 6, (st.left + st.right) / 2, 0);
        pushY(st.top + 6, (st.left + st.right) / 2, 2);
        pushY(st.bottom - bh - 36, (st.left + st.right) / 2, 15);
      }
      if (side) pushY(side.bottom + 6, cx, 25);
      pushY(pad, cx, 40);
    } else if (page === 'battle') {
      const st = rectOf('.bt-stage'), topBar = rectOf('.bt-top');
      const surEl = document.querySelector?.('.bt-sur');
      const surRect = rectOf(surEl);
      const sur = (surEl && st && surRect && surEl.offsetHeight > 0)
        ? { ...surRect, bottom: Math.max(surRect.bottom, st.top + surEl.offsetTop + surEl.offsetHeight) }
        : surRect;
      const keys = rectOf('.dash-keys'), car = rectOf('.dash-car'), act = rectOf('.dash-act'), scope = rectOf('.bt-scope.on');
      const modalPanel = rectOf('#modal > .panel');
      if (modalPanel) {
        pushY(modalPanel.top - bh - 8, vp.w / 2, 0);
        pushY(modalPanel.bottom + 8, vp.w / 2, 5);
        pushY(pad, vp.w / 2, 10);
      } else if (vp.h >= vp.w) {
        // 竖屏战斗：优先放到武器键下方空白、举旗横幅下方、仪表/主画布交界或主画布顶条正下方，绝不压摇杆、白旗电报和计时鼓
        if (keys && !scope) pushY(keys.bottom + 8, vp.w / 2, 0);
        if (sur) pushY(sur.bottom + 6, vp.w / 2, 1);
        if (scope && keys) pushY(keys.bottom + 4, vp.w / 2, 3);
        if (act) pushY(act.bottom + 6, vp.w / 2, 5);
        if (st && car) pushY(st.bottom + 4, vp.w / 2, 6);
        if (topBar && !sur) pushY(topBar.bottom + 4, vp.w / 2, 8);
        if (car && act) pushY(car.bottom + 2, vp.w / 2, 12);
        if (st) pushY(st.bottom - bh - 4, vp.w / 2, 16);
      } else {
        // 桌面 / 横屏战斗：优先天空区域（顶条/白旗正下方，绝不盖住计时鼓、名牌、白旗电报或底栏仪表）
        const sx = st ? (st.left + st.right) / 2 : vp.w / 2;
        if (sur) pushY(sur.bottom + 6, sx, 0);
        if (topBar) pushY(topBar.bottom + 6, sx, 2);
        if (st) pushY(st.bottom - bh - 8, sx, 8);
        if (st) pushY(st.top + 6, sx, 20);
      }
      pushY(pad, cx, 40);
    } else {
      // 挑战页等
      pushY(pad, vp.w / 2, 0);
      pushY(vp.h - bh - pad, vp.w / 2, 12);
    }

    // 4. 选出惩罚分数最低的候选位置
    let best = cands[0] || { left: pad, top: pad };
    let bestScore = Infinity;
    for (const c of cands) {
      let score = c.bias;
      for (const a of avoid) score += overlapArea(c, a.r) * a.w;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    box.style.left = `${best.left}px`;
    box.style.top = `${best.top}px`;
  }

  // 等弹窗与剧情框关闭后再触发页面提示；切页自动取消
  function whenFree(page, fn, tries = 120) {
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = 0; }
    const free = () => {
      const m = document.querySelector('#modal');
      return (!m || m.hidden) && !document.querySelector('.vn');
    };
    const go = () => {
      pendingTimer = 0;
      if (SA.current !== page) return;
      if (!free()) { if (--tries > 0) pendingTimer = setTimeout(go, 250); return; }
      fn();
    };
    pendingTimer = setTimeout(go, 220);
  }

  // 展示单条不挡操作的轻提示；区分主动关闭/停留读完与短时被替换
  function showHint(id, opts = {}) {
    if (!id || seen(id)) return false;
    // 选件、安装和属性刷新可能指向同一条说明，保留原节点、已读计时和可跟随的锚点。
    if (active?.id === id && active.modal === !!opts.modal) return false;
    const text = firstText(id);
    // 尚未载入或暂时留空的词条没有展示过，后续补齐时仍应有首次阅读机会。
    if (!text) return false;
    if (active) {
      if (opts.replace === false) return false;
      clear('replaced');
    }
    const {
      target = null, page = SA.current, modal = false, keepOnModal = false,
      compact = false, autoMs = 0, until = null, stale = null, onDone = null, onDismiss = null,
    } = opts;
    const isBattle = page === 'battle';
    // 横屏的奖励行可能已把层切换或商店开关滚出侧栏。只在首次显示时带回目标，随后允许自由滚动。
    if (page === 'garage' && (id === 'garage.side' || id === 'shop.open' || id === 'garage.side_no_host')) {
      const el = $(target);
      if (el?.closest?.('.ed-landscape-controls, .panel-list')) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    const sp = target ? spot() : null;
    if (sp) sp.set(target);
    const closeLabel = SA.Config.text('guide_hint_close');
    const box = h('div', {
      class: `guide-hint${compact || modal || isBattle ? ' compact' : ''}${isBattle ? ' in-battle' : ''}${page === 'garage' ? ' in-garage' : ''}`,
      role: 'status',
      'data-guide-id': id,
    },
      h('div', { class: 'guide-hint-in' },
        h('span', {}, text),
        h('button', { class: 'guide-hint-x', type: 'button', onclick: () => stop('dismiss') }, closeLabel)));
    document.body.append(box);

    const shownAt = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    let iv = 0, tm = 0, readTm = 0, closed = false;
    const now = () => ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now());
    const place = () => positionBox(box, { id, page, modal, target });

    // 停留满 MIN_READ_MS 即落盘已读，这样即使后续切页或刷新也不再重复打扰
    readTm = setTimeout(() => { if (!closed) mark(id); }, MIN_READ_MS);

    function stop(reason) {
      if (closed) return;
      closed = true;
      if (iv) { clearInterval(iv); iv = 0; }
      if (tm) { clearTimeout(tm); tm = 0; }
      if (readTm) { clearTimeout(readTm); readTm = 0; }
      if (sp) sp.close();
      box.remove();
      if (active && active.id === id) active = null;

      const elapsed = now() - shownAt;
      if (reason === 'dismiss' || reason === 'until' || reason === 'auto' || elapsed >= MIN_READ_MS) {
        mark(id);
      } else if (reason === 'replaced') {
        replacedCount[id] = (replacedCount[id] || 0) + 1;
        if (replacedCount[id] >= 2) mark(id);
      } else if (reason === 'modal-close') {
        // 弹窗伴随提示在玩家看过并关闭弹窗后也视为已读
        mark(id);
      }
      if (reason === 'until' && onDone) onDone();
      else if (reason === 'dismiss' && onDismiss) onDismiss();
    }

    place();
    iv = setInterval(() => {
      if (page && SA.current !== page) { stop('nav'); return; }
      if (modal) {
        const m = document.querySelector('#modal');
        if (!m || m.hidden) { stop('modal-close'); return; }
      } else if (!keepOnModal) {
        const m = document.querySelector('#modal');
        if ((m && !m.hidden) || document.querySelector('.vn')) { stop('modal-open'); return; }
      }
      // 取消选件不等于读完。撤掉已失效的提示，不误记为达成目标。
      if (stale && stale()) { stop('stale'); return; }
      if (until && until()) { stop('until'); return; }
      place();
    }, 200);
    if (autoMs > 0) tm = setTimeout(() => stop('auto'), autoMs);
    active = { id, modal, shownAt, stop };
    return true;
  }

  // 桌面新档的操作课和普通旁白共用生命周期。遮罩只负责表现，捕获阶段同时挡住
  // 背景点击、快捷键和键盘换焦；不拦截指针抬起，以便画布和拉杆正常释放捕获。
  const desktop = () => typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
  // 短句和普通教学共用剧情目录。替换实时数值与名称时保留编辑器里的原模板。
  function stepText(id, ...args) {
    return firstText(id).replace(/\{\{(\d+)\}\}/g, (_, index) => args[+index] ?? '');
  }
  function focusStep(id, target, fallback, next, locate, ...args) {
    clear();
    const el = $(target);
    if (!el?.isConnected) return;
    const sp = spot(true, locate), page = SA.current, events = new AbortController();
    const complete = () => {
      clear('until');
      next();
    };
    const box = h('div', { class: 'guide-focus', 'data-guide-id': id, role: 'status' },
      h('span', {}, stepText(id, ...args) || fallback));
    document.body.append(box);
    if (id === 'arena.pull_right') el.dataset.guidePull = 'right';
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    sp.set(el);
    const place = () => {
      if (!el.isConnected || SA.current !== page) { clear('nav'); return; }
      const r = locate ? locate() : el.getBoundingClientRect(), w = box.offsetWidth, b = box.offsetHeight;
      const top = r.top >= b + 46 || r.top > innerHeight - r.bottom ? r.top - b - 36 : r.bottom + 36;
      const mid = (r.left + r.right) / 2;
      const left = clamp(mid - w / 2, 10, innerWidth - w - 10);
      box.style.left = left + 'px';
      box.style.setProperty('--guide-aim', clamp(mid - left, 12, w - 12) + 'px');
      box.style.top = clamp(top, 10, innerHeight - b - 10) + 'px';
      box.classList.toggle('below', top > r.top);
    };
    // 只接受本步骤开始后的新点击，避免落件的 pointerup 紧接着产生 click 跳过说明。
    let pressed = false;
    const guard = e => {
      if (!document.querySelector('#modal')?.hidden || document.querySelector('.vn')) return;
      if (e.type === 'keydown') {
        if (e.key === 'Enter' && next && !e.repeat && !e.isComposing) { e.preventDefault(); e.stopImmediatePropagation(); complete(); return; }
        if ((!next || el.matches('input')) && el.contains(e.target) && e.key !== 'Tab' && e.key !== 'Escape') return;
      } else if (el.contains(e.target) && (!next || el.matches('input'))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!next) return;
      if (e.type === 'pointerdown') pressed = e.button === 0;
      if (e.type === 'click' && pressed) complete();
    };
    for (const type of ['pointerdown', 'click', 'contextmenu', 'wheel', 'keydown']) {
      window.addEventListener(type, guard, { capture: true, passive: false, signal: events.signal });
    }
    const timer = setInterval(place, 100);
    active = { id, stop(reason) {
      clearInterval(timer);
      events.abort();
      delete el.dataset.guidePull;
      sp.close();
      box.remove();
      if (reason === 'until') {
        mark(id);
        if (id === 'arena.pull_right') mark('arena.lever');
      }
    } };
    place();
  }

  // ---------- 通用状态读取 ----------
  const onCar = (id) => {
    let n = 0;
    if (SA.S?.d?.vehicle) SA.V.each(SA.S.d.vehicle, (cell) => { if (cell.id === id) n++; });
    return n;
  };
  const invCount = (id) => (SA.S?.invCount ? SA.S.invCount(id) : 0);
  const inStock = (id) => invCount(id) > 0;
  const stockRow = (id) => () => document.querySelector(`.mrow[data-page-key^="inventory:${id}"]`);

  // ---------- 1. 挑战页：首战前单向拉杆 / 首胜后双向拉杆与车间 ----------
  // 实际拉到底才算完成操作。仅切去车间或点了不可用的出战杆仍保留未读。
  function leverUsed() {
    if (active?.id === 'arena.start' || active?.id === 'arena.lever' || active?.id === 'arena.pull_right') clear('until');
  }

  function arena() {
    if (SA.current !== 'arena') return;
    whenFree('arena', () => {
      if (!document.querySelector('.ar-go .px-thr')) return;
      // 第二胜后刷新会先回到挑战页。仅在车间确认原机枪可以安全换成甲片时续接该步。
      if (desktop() && SA.S.d.opening && SA.S.d.camp.ch === 0 && SA.Editor?.armorTarget?.()) {
        SA.nav('garage');
        return;
      }
      // 新档从车间直接进第一场。首次面对第二场时，只能把可用的握柄往右拉。
      if (desktop() && SA.S.d.opening && SA.S.d.camp.ch === 0 && SA.S.d.camp.st <= 1) {
        const lever = document.querySelector('.ar-go .px-thr');
        if (SA.S.d.camp.st === 1 && !seen('arena.pull_right') && !lever.querySelector('.r.off')) {
          // 首胜入库后若中途刷新，从尚未完成的装炮继续，不能把人直接锁到第二场。
          if (!seen('garage.mount_cannon') && inStock('cannon_s') && !onCar('cannon_s')) {
            SA.nav('garage');
            return;
          }
          const pull = () => focusStep('arena.pull_right', lever, [SA.Config.text('arena_a7caf88fcaa9'), '  ⟶']);
          // 介绍对手时一起照亮下方的战前故事，读完后才把焦点移到拉杆。
          const preview = $('.ar-opponent-preview')?.closest('.ar-poster');
          if (!seen('arena.opponent') && preview) {
            const name = $('.ar-challenge-list .challenge-row.on .nm')?.textContent || SA.Config.text('arena_7ae0219da3ae');
            focusStep('arena.opponent', preview, name, pull, null, name);
          } else pull();
        }
      } else if (!SA.Camp.has('garage')) {
        showHint('arena.start', { page: 'arena', target: '.ar-go .px-thr' });
      } else if (!seen('arena.lever')) {
        showHint('arena.lever', { page: 'arena', target: '.ar-go .px-thr' });
      }
    });
  }

  // ---------- 2. 战后：首次手选缴获、首次结算与图纸、首败与重试 ----------
  function salvage() {
    showHint('salvage.pick', { page: null, modal: true, replace: true });
  }

  function afterResult({ win, draw, replay, received, hasArt, hasDamageArt, hasGarage, firstReport, reportOnly } = {}) {
    if (replay) return;
    // 桌面首胜已用互动蓝图介绍实物。记下实际奖励，避免后续水罐被误认成首胜礼物。
    if (firstReport) {
      if (received?.some(item => item.id === 'cannon_s')) mark('result.first_cannon');
      if (received?.some(item => item.id === 'tank_s')) mark('result.first_tank');
      return;
    }
    if (reportOnly) return;
    const garageOpen = hasGarage != null ? !!hasGarage : !!SA.Camp.has('garage');
    const sawDamageArt = seen('result.defeat') || seen('result.defeat_art_nogarage');
    if (!win) {
      if (hasDamageArt) {
        if (!sawDamageArt) {
          showHint(garageOpen ? 'result.defeat' : 'result.defeat_art_nogarage', { page: null, modal: true, replace: true });
        }
      } else if (!garageOpen) {
        if (!sawDamageArt && !seen('result.defeat_early')) {
          showHint('result.defeat_early', { page: null, modal: true, replace: true });
        }
      } else if (!sawDamageArt && !seen('result.defeat_nodamage_garage')) {
        showHint('result.defeat_nodamage_garage', { page: null, modal: true, replace: true });
      }
      return;
    }
    const items = Array.isArray(received) ? received : [];
    const ids = new Set(items.map(x => x && x.id).filter(Boolean));
    // 首胜实物提示按实际拿到的是小炮（新顺序）还是小水罐（旧档顺序）区分
    if (!seen('result.first_cannon') && !seen('result.first_tank')) {
      if (ids.has('cannon_s')) {
        showHint('result.first_cannon', { page: null, modal: true, replace: true });
        return;
      }
      if (ids.has('tank_s')) {
        showHint('result.first_tank', { page: null, modal: true, replace: true });
        return;
      }
    }
    // 结算图纸（尤其出现手选缴获或后续场次实物图纸时）
    if (hasArt && items.length && !seen('result.plan')) {
      showHint('result.plan', { page: null, modal: true, replace: true });
    }
  }

  // ---------- 3. 车间：按实际库存、解锁与操作触发单条轻引导 ----------
  // 和战役共用首胜奖励顺序。旧档即使很快跳过首罐说明，也不会被当成第三胜新领。
  const firstTank = () => SA.Camp.stage(0, 0)?.challenge?.gift?.id === 'tank_s';
  const needThirdTankHint = () => !seen('garage.first_tank') && !seen('garage.third_tank') &&
    SA.Camp.has('shop') && !firstTank() && (inStock('tank_s') || onCar('tank_s') > 0);

  function showThirdTank(replace = false) {
    if (!needThirdTankHint() || SA.current !== 'garage') return false;
    const row = stockRow('tank_s');
    const target = () => row() || $('.ed-sheet');
    return showHint('garage.third_tank', { page: 'garage', target, replace });
  }

  function garage() {
    if (!SA.Camp.has('garage') || SA.current !== 'garage') return;
    whenFree('garage', () => {
      // 序战后首次散件组装：只弹一条组装提示，装齐含机枪的可出战车自动收起
      if (SA.S?.d?.opening?.phase === 'build') {
        if (!seen('garage.build')) {
          showHint('garage.build', { page: 'garage', target: '.ed-stage', until: () => SA.S.openingReady() });
        }
        return;
      }
      // 每次进车间按优先级最多弹一条入场提示，不一次塞满多个系统
      if (SA.Camp.has('side') && !seen('garage.side')) {
        showHint('garage.side', { page: 'garage', target: '.ed-view' });
        return;
      }
      if (SA.Camp.has('shop') && !seen('shop.open') && document.querySelector('.ed-panel .switch')) {
        // 关掉商店开张提示后，如果玩家手里刚拿到第三胜小水罐，立刻衔接提示一次水冷用途
        showHint('shop.open', {
          page: 'garage',
          target: '.ed-panel .switch',
          onDismiss: () => { if (inStock('tank_s')) showThirdTank(false); },
        });
        return;
      }
      if (inStock('cockpit_pair') && !onCar('cockpit_pair') && !seen('garage.cockpit_pair')) {
        showHint('garage.cockpit_pair', { page: 'garage', target: stockRow('cockpit_pair') });
        return;
      }
      if (invCount('plate') >= 2 && !seen('garage.plates')) {
        showHint('garage.plates', { page: 'garage', target: stockRow('plate') });
        return;
      }
      if (inStock('cannon_s') && !onCar('cannon_s') && !seen('garage.first_cannon')) {
        showHint('garage.first_cannon', { page: 'garage', target: stockRow('cannon_s'), until: () => onCar('cannon_s') > 0 });
        return;
      }
      // 旧档首胜得水罐，按实物来源区分，不依赖之后是否拥有小炮。
      if (inStock('tank_s') && !onCar('tank_s') && !seen('garage.first_tank') && firstTank()) {
        showHint('garage.first_tank', { page: 'garage', target: stockRow('tank_s'), until: () => onCar('tank_s') > 0 });
        return;
      }
      // 新档第三胜首次获得水罐（即便之前已看过属性单，也不遗漏）
      if (inStock('tank_s') && !onCar('tank_s') && needThirdTankHint()) {
        showThirdTank(false);
      }
    });
  }

  function garageEvent(kind, info = {}) {
    if (SA.current !== 'garage' || !SA.Camp.has('garage')) return;
    if (SA.S.d.opening && document.querySelector('.ed.first-workshop')) return;
    const m = document.querySelector('#modal');
    if (m && !m.hidden) return;
    // 首次散件组装阶段保留主目标提示，待四件拼齐后自动收起，不被选件说明提前顶掉
    if (SA.S?.d?.opening?.phase === 'build' && kind === 'select' && active?.id === 'garage.build') return;
    if (kind === 'side_no_host') {
      const armor = stockRow('armor_heavy');
      showHint('garage.side_no_host', { page: 'garage', target: () => (inStock('armor_heavy') && armor()) || $('.ed-cat'), stale: info.stale });
      return;
    }
    // 选完水罐常会接着装铲斗。短时间内的通用选件和属性提醒不能挤掉正在阅读的水冷提示。
    if (active?.id === 'garage.third_tank' && !seen(active.id) &&
        (kind === 'select' || kind === 'keyboard' || kind === 'stats') && (inStock('tank_s') || onCar('tank_s'))) return;
    if (kind === 'keyboard') {
      if (info.id === 'tank_s' && needThirdTankHint() && seen('garage.keyboard')) {
        showThirdTank(true);
        return;
      }
      showHint('garage.keyboard', { page: 'garage', target: '.ed-stage', replace: true });
      return;
    }
    if (kind === 'side_layer') {
      showHint('garage.side', { page: 'garage', target: '.ed-view', replace: true });
      return;
    }
    if (kind === 'select') {
      if (info.id && SA.V.layerOf(info.id) === 'side' && !seen('garage.side')) {
        showHint('garage.side', { page: 'garage', target: '.ed-view', replace: true });
        return;
      }
      if (info.id === 'tank_s' && needThirdTankHint() && seen('garage.place')) {
        showThirdTank(true);
        return;
      }
      showHint('garage.place', { page: 'garage', target: '.ed-stage', replace: true });
      return;
    }
    if (kind === 'shop_close') {
      showHint('shop.close', { page: 'garage', target: '.ed-panel .switch', replace: true });
      return;
    }
    if (kind === 'stats' && info.stats) {
      // 第三胜当场直接装上小水罐时，也要给一次结合实物的水冷说明
      if (info.installed === 'tank_s' && needThirdTankHint()) {
        showThirdTank(true);
        return;
      }
      // 桌面动力不足已在性能单即时标黄，换下机枪恢复供能后也不再弹旧的水冷合并说明。
      if (desktop() && SA.S.d.opening) return;
      const s = info.stats;
      const lowPowerOk = s.canDeploy && s.demand > s.supply;
      const noWaterWithGun = s.canDeploy && s.tanks === 0 && (onCar('cannon_s') > 0 || SA.S.d.camp.st >= 1 || SA.S.d.camp.ch > 0);
      if ((lowPowerOk || noWaterWithGun) && !seen('garage.power_water')) {
        showHint('garage.power_water', { page: 'garage', target: '.ed-sheet', replace: true });
      }
    }
  }

  function shop() {
    if (!SA.Camp.has('shop') || seen('shop.open') || SA.current !== 'garage') return;
    whenFree('garage', () => {
      if (!document.querySelector('.ed-panel .switch')) return;
      showHint('shop.open', {
        page: 'garage',
        target: '.ed-panel .switch',
        onDismiss: () => { if (inStock('tank_s')) showThirdTank(false); },
      });
    });
  }

  // ---------- 4. 战斗：按实时事件与状态触发单句不挡操作提示 ----------
  function canBattleHint(B) {
    if (!B || B.done || B.ending || B.intro || B.headless || B.opening || B.pcLesson || SA.current !== 'battle') return false;
    if (B.opts && B.opts.mode === 'route') return false;
    const m = document.querySelector('#modal');
    if ((m && !m.hidden) || document.querySelector('.vn')) return false;
    if (active) return false;
    if (performance.now() - lastBattleAt < 1800) return false;
    return true;
  }

  function showBattleHint(id, opts = {}) {
    if (showHint(id, { page: 'battle', compact: true, autoMs: 8500, replace: false, ...opts })) {
      lastBattleAt = performance.now();
      return true;
    }
    return false;
  }

  function battleTick(B, hud, touchUI) {
    if (!canBattleHint(B) || !hud || B.gunLesson) return;
    const p = B.p;
    if (!p || p.dead) return;

    // 为乡野首场旁白保留开局的提示位。缺少文案时不记已读，直接放行特写说明。
    if (B.opts?.mode === 'campaign' && (B.opts.storyKey || B.opts.stageKey) === '0,0' && !B.opts.replay && !seen('battle.rural_first')) {
      if (B.t <= 0.35 || showBattleHint('battle.rural_first')) return;
    }
    // 桌面首发后只补乡野旁白，不提示极简仪表已隐藏的功能。
    if (hud.simple) return;

    // 1) 触屏竖屏首次出现瞄准特写窗
    if (touchUI && hud.scope && hud.scope.classList.contains('on') && !seen('battle.scope')) {
      showBattleHint('battle.scope', { target: '.bt-scope' });
      return;
    }
    // 2) 首次进入最后 15 秒时间裁决金框
    if (hud.top?.dataset.lead && !seen('battle.clock_lead')) {
      showBattleHint('battle.clock_lead', { target: '.bt-top .bt-clock' });
      return;
    }
    // 3) 首次失去全部远程火力（失炮 / 纯近战 / 全被遮挡）：触屏指向真实摇杆，完全失能指向撤退按钮
    const noRanged = hud.root && (hud.root.classList.contains('drive-only') || hud.root.classList.contains('stranded'));
    if (noRanged && !seen('battle.no_ranged')) {
      const target = hud.root.classList.contains('stranded')
        ? '.bt.stranded .dash-act > .px-btn'
        : (touchUI ? '.bt-stick' : '.bt-move');
      showBattleHint('battle.no_ranged', { target });
      return;
    }
    // 4) 首次热警告、过热停火或战中失去水罐
    const hot = (p.heatMax > 0 && p.heat / p.heatMax > SA.K.BATTLE.HEAT_ALERT) || p.hold || (hud.hadTank && !p.waterMax);
    if (hot && !seen('battle.heat')) {
      showBattleHint('battle.heat', { target: '.dash-vent' });
      return;
    }
    // 5) 首次使用慢装/需蓄稳炮或多组武器切换
    const hasSlowOrMulti = p.groups.length > 1 || p.weapons.some(w => !w.blocked && (SA.MODULES[w.cell.id]?.reload || 0) >= 1);
    if (hasSlowOrMulti && B.t > 0.25 && !seen('battle.slow_gun') && (touchUI || !seen('battle.pc_cannon'))) {
      showBattleHint('battle.slow_gun', { target: '.dash-keys' });
      return;
    }
    // 6) 残车继续作战：已损失座舱或武器，但仍有存活座舱与可用武器
    if (!seen('battle.crippled') && B.t > 1) {
      let deadCore = 0, liveCockpit = 0;
      SA.V.each(p.v, (cell) => {
        const m = SA.MODULES[cell.id];
        if (!m) return;
        if (SA.isCockpit(cell.id)) { if (cell.hp > 0) liveCockpit++; else deadCore++; }
        else if (m.dmg && cell.hp <= 0) deadCore++;
      });
      if (deadCore > 0 && liveCockpit > 0 && p.weapons.some(w => !w.blocked)) {
        showBattleHint('battle.crippled', { target: '.dash-keys' });
      }
    }
  }

  function battleEvent(type, data, B, hud) {
    if (!B || B.headless || B.opening || B.pcLesson || SA.current !== 'battle' || (B.opts && B.opts.mode === 'route')) return;
    if (desktop() && B.opts?.mode === 'campaign' && B.opts.stageKey === '0,0' && !B.opts.replay) return;
    // 白旗升旗或弹出确认窗时，自动避让电报和确认按钮显示白旗说明
    if ((type === 'surrender-start' || type === 'surrender') && !seen('battle.surrender')) {
      showHint('battle.surrender', { page: 'battle', modal: type === 'surrender', keepOnModal: true, compact: true, autoMs: 10000, replace: true });
      lastBattleAt = performance.now();
      return;
    }
    if ((type === 'ricochet' || type === 'break') && !seen('battle.damage') && canBattleHint(B)) {
      showBattleHint('battle.damage');
    }
  }

  // 保留兼容旧接口：首胜后不再强制把玩家强行拉进车间，由结算按钮自主选择
  function afterBattle() { return false; }

  return { arena, leverUsed, garage, garageEvent, shop, salvage, afterResult, battleTick, battleEvent, afterBattle, clear, onModalClose, seen, focusStep, stepText };
})();
