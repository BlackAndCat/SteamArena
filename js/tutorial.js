// 按实际进度显示教学提示，文字从当前语言配置读取。
// · 全部台词从 config/text.json（及当前语言包）读取 story:guide.<id>；若作者清空某条文案则静默跳过，不卡流程。
// · 教学由明确的点击或放置事件推进，聚焦当前目标，并将文字夹在视口内。
// · 已读进度沿用 SA.Story.seen / mark（键 guide:<id>），仅实际完成操作时写入，不动玩家存档结构。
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

  let active = null;           // 当前聚焦步骤 { id, stop }
  let pendingTimer = 0;        // 等待页面空闲的定时器

  function clear(reason = 'clear') {
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = 0; }
    if (active) { const a = active; active = null; a.stop(reason); }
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

  // 挑战页从介绍对手接到亲手拉杆出战；刷新时先续接未完成的车间步骤。
  // 实际拉到底才算完成操作。仅切去车间或点了不可用的出战杆仍保留未读。
  function leverUsed() {
    if (active?.id === 'arena.pull_right') clear('until');
  }

  function arena() {
    if (SA.current !== 'arena') return;
    whenFree('arena', () => {
      if (!document.querySelector('.ar-go .px-thr')) return;
      // 第二胜后刷新会先回到挑战页。仅在车间确认原机枪可以安全换成甲片时续接该步。
      if (desktop() && SA.S.d.opening && SA.Editor?.needsWorkshopLesson?.()) {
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
      }
    });
  }

  // 首胜互动蓝图揭晓实物后保留原已读标记，兼容旧档先领取小水罐的顺序。
  function afterResult({ replay, received, firstReport } = {}) {
    if (replay || !firstReport) return;
    if (received?.some(item => item.id === 'cannon_s')) mark('result.first_cannon');
    if (received?.some(item => item.id === 'tank_s')) mark('result.first_tank');
  }

  return { arena, leverUsed, afterResult, clear, seen, focusStep, stepText };
})();
