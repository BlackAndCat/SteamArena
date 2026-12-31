// 通用界面：弹窗 / 确认框 / 付款（含贷款询问）、顶栏导航、属性条、载具预览、银行、战后结算
window.SA = window.SA || {};

SA.h = (tag, props, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
};

SA.UI = (() => {
  const h = SA.h, M = SA.MODULES, P = SA.PAL;
  const $ = (s) => document.querySelector(s);
  const S = () => SA.S.d;
  const money = (n) => `£${Math.round(n).toLocaleString()}`;
  const openPerformanceTips = new Set();
  const repositionPerformanceTips = () => { for (const place of openPerformanceTips) place(); };
  window.addEventListener('resize', repositionPerformanceTips);
  window.visualViewport?.addEventListener('resize', repositionPerformanceTips);

  // 捕获阶段记录指针，保证编辑器拦截冒泡、拖入安装和弹窗确认都能把扣款提示放在鼠标旁。
  const payPointer = { x: innerWidth / 2, y: innerHeight / 2 };
  const rememberPayPointer = e => { payPointer.x = e.clientX; payPointer.y = e.clientY; };
  document.addEventListener('pointermove', rememberPayPointer, { capture: true, passive: true });
  document.addEventListener('pointerdown', rememberPayPointer, { capture: true, passive: true });

  // 每笔实际支出各自上浮淡出；显示付款金额，避免借贷补款或回收收入影响本次花费的提示。
  function spendFloat(amount) {
    if (amount <= 0) return;
    SA.WarAudio?.ui('pay');
    const el = h('div', { class: 'money-spend', 'aria-hidden': 'true' }, `−${money(amount)}`);
    document.body.append(el);
    // 给上浮留出 32px，靠近窗口边缘时也让金额完整留在画面内。
    el.style.left = `${Math.max(8, Math.min(payPointer.x + 16, innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(40, Math.min(payPointer.y - 18, innerHeight - el.offsetHeight - 8))}px`;
    setTimeout(() => el.remove(), 1200);
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.tm);
    toast.tm = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // ---------- 弹窗 ----------
  let modalOnClose = null;
  let modalOpener = null, modalWatch = null;
  // 同一弹层会原地换页，也会先关再开下一次确认。只记最外层的入口。
  function prepareModal(m) {
    const active = document.activeElement;
    if (m.hidden && active && active !== document.body && !m.contains(active)) modalOpener = active;
    m.classList.remove('battle-report', 'friendly-report');
    m.replaceChildren();
  }
  // 每次换焦点都按当前内容找可操作项。可滚动区域内的控件仍需保留，交给浏览器滚入视野。
  function canTab(el) {
    if (el.tabIndex < 0 || el.matches(':disabled') ||
      el.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]')) return false;
    const box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0 &&
      (el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? getComputedStyle(el).visibility === 'visible');
  }
  function modalStops(m) {
    return [...m.querySelectorAll('button, input, select, textarea, a[href], summary, [tabindex], [contenteditable]')].filter(canTab);
  }
  // 控件被移除、隐藏或禁用时，浏览器可能直接把焦点交给页面。只修复失效的焦点，保留输入和滚动。
  function keepModalFocus() {
    const m = $('#modal'), active = document.activeElement;
    if (!m || m.hidden || active?.closest('.sa-text-editing #sa-text-manager')) return;
    if (m.contains(active) && canTab(active)) return;
    (modalStops(m)[0] || m).focus({ preventScroll: true });
  }
  function focusModal(m, preferred) {
    if (!m.isConnected) return;
    m.tabIndex = -1;
    if (preferred && canTab(preferred)) preferred.focus({ preventScroll: true });
    else keepModalFocus();
    modalWatch ??= new MutationObserver(keepModalFocus);
    modalWatch.observe(m, { childList: true, subtree: true,
      attributeFilter: ['hidden', 'disabled', 'inert', 'aria-hidden', 'aria-disabled', 'tabindex', 'class', 'style', 'open'] });
  }
  document.addEventListener('focusin', keepModalFocus);
  document.addEventListener('focusout', e => {
    if (!e.relatedTarget && e.target.closest?.('#modal')) queueMicrotask(keepModalFocus);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || e.defaultPrevented || SA.Input.systemKey(e)) return;
    const m = $('#modal');
    if (!m || m.hidden || e.target.closest?.('.sa-text-editing #sa-text-manager')) return;
    e.preventDefault();
    const stops = modalStops(m);
    const current = stops.indexOf(document.activeElement);
    const next = e.shiftKey ? current - 1 : current + 1;
    const wrap = e.shiftKey ? stops.at(-1) : stops[0];
    (stops[next] || wrap || m).focus();
  }, true);
  // 设置与战报共用同一个弹层。保留这一张已经结算的战报，回到它时不能再发一次奖励。
  let pausedReport = null;
  function resumeReport() {
    const m = $('#modal');
    if (!pausedReport || !m.hidden) return;
    const { nodes, classes, dismiss, scroll } = pausedReport;
    pausedReport = null;
    m.replaceChildren(...nodes);
    m.className = classes;
    modalOnClose = dismiss;
    m.hidden = false;
    m.querySelector('.panel-body').scrollTop = scroll;
    // 被设置页暂时摘下的试射卡已停帧。恢复装填和回正，不能把旧的按压带回来。
    for (const card of m.querySelectorAll('.report-gift.revealed')) card.dispatchEvent(new Event('reportresume'));
    focusModal(m, m.querySelector('.report-settings'));
  }
  function openModal(title, body, onClose) {
    SA.WarAudio?.ui('open', 1);
    const m = $('#modal');
    prepareModal(m);
    const close = h('button', { class: 'btn small', onclick: closeModal }, SA.Config.text("ui_3fd47edce45b"));
    m.append(h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h2', {}, title), close),
      h('div', { class: 'panel-body' }, body)));
    m.hidden = false;
    modalOnClose = onClose || null;
    focusModal(m, close);
  }
  function closeModal() {
    modalWatch?.disconnect();
    if (!$('#modal').hidden) SA.WarAudio?.ui('close', 1);
    $('#modal').hidden = true;
    $('#modal').classList.remove('battle-report', 'friendly-report');
    const f = modalOnClose; modalOnClose = null;
    if (f) f();
    refresh();
    // 操作按钮可能接着打开下一层设置。等它处理完，再判断是否已返回战报。
    if (pausedReport) queueMicrotask(resumeReport);
    // 确认按钮在 closeModal 返回后才执行操作，不能先抢走下一层弹窗或新页面的焦点。
    else if (modalOpener) queueMicrotask(() => {
      const m = $('#modal');
      if (!m?.hidden) return;
      const opener = modalOpener;
      modalOpener = null;
      if (opener?.isConnected && canTab(opener) && (document.activeElement === document.body || m.contains(document.activeElement))) {
        opener.focus({ preventScroll: true });
      }
    });
  }
  // 页面切换时只撤下当前弹窗并清掉旧回调。导航不应在新页面里迟到地执行上一张战报的 onDismiss。
  // 普通取消、背景点击和 Esc 仍走 closeModal()，继续保留原有回调链路。
  function hideModal() {
    pausedReport = null;
    modalWatch?.disconnect();
    modalOpener = null;
    const modal = $('#modal');
    if (!modal) { modalOnClose = null; return; }
    if (!modal.hidden) SA.WarAudio?.ui('close', 1);
    modal.hidden = true;
    modal.classList?.remove?.('battle-report', 'friendly-report');
    modalOnClose = null;
  }

  // 小确认框：actions = [{ label, primary, onClick }]，自动附带「取消」（cancelLabel = false 不带）
  // onDismiss：没点任何按钮就关掉（取消 / 点背景 / Esc）时调用，用来把一串战后弹窗接下去
  function dialog(title, body, actions = [], cancelLabel = SA.Config.text("editor_2cd0f3be8738"), onDismiss = null) {
    SA.WarAudio?.ui('open', 1);
    const m = $('#modal');
    prepareModal(m);
    const btns = actions.map(a => h('button', { class: `btn ${a.primary ? 'primary' : ''}`, onclick: () => {
      modalOnClose = null;
      closeModal();
      if (a.primary) SA.WarAudio?.ui('confirm', 1);
      a.onClick();
    } }, a.label));
    if (cancelLabel !== false || !btns.length) btns.push(h('button', { class: 'btn', onclick: closeModal }, actions.length ? cancelLabel : SA.Config.text("ui_de32e20193ad")));
    // 缴获键跟随各自的零件卡滚动，跳过仍在底栏。所有按钮共用原来的焦点和关闭流程。
    const footer = btns.filter((btn, i) => {
      const slot = actions[i]?.slot;
      if (slot) slot.append(btn);
      return !slot;
    });
    const canClose = cancelLabel !== false || !btns.length;
    m.append(h('div', { class: 'panel dialog' },
      h('div', { class: 'panel-head' },
        h('h2', {}, title),
        canClose ? h('button', { type: 'button', class: 'btn small dlg-head-close', 'aria-label': SA.Config.text("ui_3fd47edce45b"), onclick: closeModal }, '✕') : null),
      h('div', { class: 'panel-body' }, body),
      h('div', { class: 'dialog-actions' }, footer)));
    m.hidden = false;
    modalOnClose = onDismiss;
    // 结算的重试键可能排在车间之后。仅按明确指定的操作移交焦点，购买等确认窗保持原顺序。
    focusModal(m, btns[actions.findIndex(a => a.focus)] || btns[0]);
  }

  // 付钱：钱够就（按需确认后）直接扣款；不够就问要不要向银行贷款补齐差额
  function pay({ title, amount, lines = [], okLabel = SA.Config.text('ui_pay_confirm'), confirm = true, beforePay, onPaid }) {
    const d = S();
    // 贷款确认可能比试摆晚很多。最后一次确认落点必须早于借钱和扣钱，避免交易中断后留下债务。
    const done = (loan = 0) => {
      if (beforePay && !beforePay()) return;
      if (loan) SA.S.borrow(loan);
      SA.S.payAmount(amount); spendFloat(amount); topbar(); onPaid();
    };
    if (d.money >= amount) {
      if (!confirm) { done(); return; }
      dialog(title, [lines, h('p', {}, SA.Config.text("ui_3f0e5c97fad1"), h('b', { class: 'gold' }, money(amount)), SA.Config.text("ui_a0760d8f2f4c", `${money(d.money - amount)}`))],
        [{ label: `${okLabel} ${money(amount)}`, primary: true, onClick: done }]);
      return;
    }
    const short = amount - d.money;
    const loan = Math.ceil(short / SA.RULES.economy.loanStep) * SA.RULES.economy.loanStep;
    const room = SA.S.loanRoom();
    if (!SA.Camp.has('bank')) {
      SA.WarAudio?.ui('error');
      dialog(SA.Config.text("ui_80d4c44d2226"), [lines, h('p', {}, SA.Config.text("ui_9cbb5113eb59", `${money(short)}`)), h('p', { class: 'muted' }, SA.Config.text("ui_6ea3a743798b"))]);
      return;
    }
    if (loan > room) {
      SA.WarAudio?.ui('error');
      dialog(SA.Config.text("ui_80d4c44d2226"), [lines, h('p', {}, SA.Config.text("ui_18635c16e28f", `${money(short)}`, `${money(room)}`, `${money(SA.S.LOAN_CAP)}`)),
        h('p', { class: 'muted' }, SA.Config.text("ui_7fab240fea6f"))]);
      return;
    }
    dialog(SA.Config.text("ui_80d4c44d2226"), [lines,
      h('p', {}, SA.Config.text("ui_52a8748e9409", `${money(d.money)}`), h('b', { class: 'gold' }, money(short)), SA.Config.text("ui_b58ee0d02f5d")),
      h('p', { class: 'muted' }, SA.Config.text("ui_961ce2520103", `${money(loan)}`, `${money(d.debt)}`, `${money(d.debt + loan)}`, `${SA.RULES.economy.interestRate * 100}%`))],
    [{ label: SA.Config.text("ui_1935f944ce05", `${money(loan)}`, `${okLabel}`), primary: true, onClick: () => done(loan) }]);
  }


  // 锦标赛每季从头揭晓。海报回看已胜场时用所选轮，其余页面只读当前轮。
  function tourRound(i) {
    const count = SA.OPPONENTS.length;
    return i === count - 1 ? SA.Config.text('league_tour_final', S().season)
      : SA.Config.text('league_tour_round', S().season, i + 1, count);
  }
  // 标题、车间和战报共用主赛程目标。可选赛不改晋级游标，夺冠后改看本季当前轮。
  function raceGoal() {
    const main = SA.Camp.mainGauntlet();
    if (main) return { mode: 'camp', round: SA.Config.text('league_gauntlet'), name: SA.TERRAINS[main.field].name };
    const stage = SA.Camp.current();
    if (SA.Camp.crownWins() === 3 && !SA.Camp.qualified()) {
      if (!S().camp.leagueIntro) return { mode: 'commercial', round: SA.Config.text('league_commercial'), name: '' };
      return { mode: 'qualifier', round: SA.Config.text('league_qualifier_round', (S().camp.qualifiers?.wins || 0) + 1), name: '' };
    }
    if (stage) {
      const roundIdx = Math.max(1, Math.min(9, SA.Camp.crownWins() + 1));
      return { mode: 'camp', round: SA.Config.text('league_round_' + roundIdx), name: stage.name };
    }
    if (SA.Camp.done() && SA.Camp.has('season')) {
      const len = SA.OPPONENTS?.length || 1;
      const i = Math.max(0, Math.min(len - 1, Math.floor(Number(S().round) || 0)));
      return { mode: 'tour', round: SA.Config.text('ui_977e74339430', tourRound(i)), name: SA.S.tourFoe(i)?.name || '' };
    }
    const chIdx = Math.max(0, Math.min((SA.CAMPAIGN?.length || 1) - 1, SA.Camp.chIndex()));
    return { mode: 'camp', round: SA.CAMPAIGN[chIdx]?.name || '', name: '' };
  }
  const isEn = () => SA.I18n?.locale === 'en';
  // 车间顶栏在库存、修理和余额变化后一起刷新。
  function topbar() {
    const d = S(), UI = SA.PX.ui;
    SA.PX.init();
    const bar = $('#side');
    // 关窗刷新会重建顶栏按钮，设置和银行各自把焦点交给重建后的同一入口。
    const restoreGear = modalOpener?.matches('#side > .px-btn:last-child');
    const restoreBank = modalOpener?.matches('#side > .top-bank-btn');
    // 刷新余额时不摘下车间来函，避免重播飞入动画或丢失键盘焦点。切页时一并移除。
    const gap = SA.current === 'garage' && bar.querySelector('.top-gap');
    for (const child of [...bar.childNodes]) if (child !== gap) child.remove();
    const has = SA.Camp.has;
    const debt = Math.max(0, Number(d.debt) || 0);
    const canBank = has('bank') || debt > 0;
    const en = isEn();
    // 车间和出战页只展示现金，不把声望和材料混进余额。点金额、欠款标签或银行按钮均可弹出银行贷款/还款窗。
    const counter = UI.counter({ money: d.money, onclick: canBank });
    (counter.firstElementChild || counter).setAttribute('data-guide-money', '');
    if (canBank) { counter.title = SA.Config.text("home_285c90f90398"); counter.addEventListener('click', openBank); }
    const debtTag = debt > 0 ? h('button', {
      type: 'button',
      class: 'top-bank-btn is-debt',
      title: en ? 'Click to repay bank loans' : '点击归还银行贷款',
      onclick: openBank,
    }, en ? `🏦 Debt ${money(debt)} · Repay` : `🏦 欠款 ${money(debt)} · 还款`) : null;
    const bankBtn = canBank && !debtTag ? h('button', {
      type: 'button',
      class: 'top-bank-btn',
      title: SA.Config.text("home_285c90f90398"),
      onclick: openBank,
    }, `🏦 ${SA.Config.text("home_920e88c5a602")}`) : null;
    const gear = UI.btn(null, { title: SA.Config.text("home_df3d58c7d84b"), icon: UI.img(SA.PX.gear(6, 8, SA.PX.RAMP.brass, 0.1)), onclick: settings }); gear.style.padding = '0 2px';
    if (restoreGear) modalOpener = gear;
    if (restoreBank) modalOpener = debtTag || bankBtn;
    // 保持余额和设置的节点顺序，车间不再重复预告对手。
    bar.prepend(
      has('garage') ? UI.plate(SA.Config.text("home_98d39d5eed3f"), 'font-size:16px') : UI.plate(SA.Config.text("ui_726a56454720"), 'font-size:18px'),
      h('span', { class: 'top-where' }));
    bar.append(...[
      !gap && h('span', { class: 'top-gap' }),
      counter,
      debtTag || bankBtn,
      gear,
    ].filter(Boolean));
    SA.Home?.refreshWallet?.();
  }
  // 玩家重开需要两次明确确认；dialog 会先关闭当前层，再运行按钮回调。
  function confirmRestartGame() {
    dialog(SA.Config.text("ui_3cc5117ceee4"), [
      h('p', {}, SA.Config.text("ui_e043c6a05108")),
      h('p', { class: 'muted' }, SA.Config.text("ui_e3f2b2f425d5")),
    ], [{ label: SA.Config.text("ui_9907489e0983"), onClick: () => dialog(SA.Config.text("ui_e4446a3a1904"), [
      h('p', {}, SA.Config.text("ui_cd55ed2fa5f6")),
      h('p', { class: 'muted' }, SA.Config.text("ui_0a13f1e061a7")),
    ], [{ label: SA.Config.text("ui_0d031bc74539"), primary: true, onClick: () => {
      if (!SA.restartGame()) toast(SA.Config.text("ui_200b105318dc"));
    } }]) }]);
  }
  // 操作一览：车间和战斗的键鼠操作，随时可查（车间「?」、设置、战斗暂停都能打开），代替散在各处的常驻操作说明
  function controls() {
    const rows = (pre, ids) => h('table', { class: 'controls-tb' }, ids.map(id =>
      h('tr', {}, h('th', {}, SA.Config.text(`${pre}${id}_k`)), h('td', {}, SA.Config.text(`${pre}${id}_v`)))));
    openModal(SA.Config.text('controls_title'), h('div', { class: 'controls' },
      h('h3', {}, SA.Config.text('controls_garage')), rows('controls_g', [1, 2, 3, 4, 5, 6]),
      h('h3', {}, SA.Config.text('controls_battle')), rows('controls_b', [1, 2, 3, 4, 8, 6, 7])));
  }
  // 设置：发行包只显示玩家可用的选项；设计模式不能删除正式进度。
  const CAT_MODE_KEY = 'steam_arena_cat_mode';
  const SPONSOR_PAINT_KEY = 'steam_arena_sponsor_paint';
  function catModeOn() {
    try { return localStorage.getItem(CAT_MODE_KEY) !== '0'; } catch { return true; }
  }
  function setCatMode(on) {
    try { localStorage.setItem(CAT_MODE_KEY, on ? '1' : '0'); } catch { /* ignore */ }
    SA.Editor?.syncCats?.();
  }
  function sponsorPaintOn() {
    try { return localStorage.getItem(SPONSOR_PAINT_KEY) !== '0'; } catch { return true; }
  }
  function setSponsorPaint(on) {
    try { localStorage.setItem(SPONSOR_PAINT_KEY, on ? '1' : '0'); } catch { /* ignore */ }
    if (SA.current === 'garage') SA.Editor?.refresh?.();
  }
  function sponsorPaintLevel() {
    if (!sponsorPaintOn()) return 0;
    return Math.max(0, Number(SA.S?.upgradeLevel?.('workshop', 'sponsor')) || 0);
  }
  function settings() {
    const editing = SA.Text && SA.Text.isEditing();
    const en = isEn();
    const audioBox = (() => {
      const catCur = catModeOn();
      const beds = SA.S?.catBedsCount?.() || 0;
      const catDescEl = h('span', { class: 'settings-cat-desc' }, catCur
        ? (en ? 'Welcome cats into the workshop' : '欢迎猫猫进入工作室')
        : (en ? 'Shoo the cats outside the workshop' : '把猫赶到工作室外边'));
      const catBedHint = h('div', { class: 'settings-cat-bed-hint', hidden: !catCur }, en
        ? `Cat Beds in Shop (${beds}/3): buy all 3 so cats nap in their beds instead of roaming.`
        : `商店「材料」页可购舒适猫窝（已购 ${beds}/3），买满 3 个小猫就会待在窝里不乱跑。`);
      const catInput = h('input', {
        type: 'checkbox',
        checked: catCur,
        onchange: e => {
          const on = !!e.target.checked;
          setCatMode(on);
          const msg = on
            ? (en ? 'Welcome cats into the workshop' : '欢迎猫猫进入工作室')
            : (en ? 'Shoo the cats outside the workshop' : '把猫赶到工作室外边');
          catDescEl.textContent = msg;
          catBedHint.hidden = !on;
          toast(msg);
        }
      });
      const catRow = h('div', { class: 'settings-cat-box' },
        h('div', { class: 'settings-cat-top' },
          h('label', { class: 'settings-mute-row settings-cat-row' },
            catInput,
            h('span', { class: 'settings-cat-lb' }, en ? '🐱 Cat Mode' : '🐱 猫猫模式')),
          catDescEl),
        catBedHint);
      const sponsorCur = sponsorPaintOn();
      const sponsorDescEl = h('span', { class: 'settings-cat-desc' }, sponsorCur
        ? (en ? 'Enabled' : '已开启')
        : (en ? 'Disabled' : '已关闭'));
      const sponsorInput = h('input', {
        type: 'checkbox',
        checked: sponsorCur,
        onchange: e => {
          const on = !!e.target.checked;
          setSponsorPaint(on);
          sponsorDescEl.textContent = on
            ? (en ? 'Enabled' : '已开启')
            : (en ? 'Disabled' : '已关闭');
        }
      });
      const sponsorRow = h('div', { class: 'settings-cat-box' },
        h('div', { class: 'settings-cat-top' },
          h('label', { class: 'settings-mute-row settings-cat-row' },
            sponsorInput,
            h('span', { class: 'settings-cat-lb' }, en ? '🎨 Victorian Sponsors' : '🎨 维多利亚赞助商')),
          sponsorDescEl));
      if (!SA.Audio?.settings) return h('div', { class: 'settings-audio' }, catRow, sponsorRow);
      const cur = SA.Audio.settings();
      const makeSlider = (labelKey, prop, initVal) => {
        const pct = Math.round(Math.max(0, Math.min(1, Number(initVal) || 0)) * 100);
        const valEl = h('span', { class: 'settings-vol-val' }, `${pct}%`);
        const input = h('input', {
          type: 'range', min: 0, max: 100, step: 1, value: pct,
          class: 'settings-slider',
          'aria-label': SA.Config.text(labelKey),
          oninput: e => {
            const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
            valEl.textContent = `${v}%`;
            const patch = { [prop]: v / 100 };
            if (v > 0 && SA.Audio.settings().mute) {
              patch.mute = false;
              if (muteInput) muteInput.checked = false;
            }
            SA.Audio.settings(patch);
          }
        });
        return h('label', { class: 'settings-vol-row' },
          h('span', { class: 'settings-vol-lb' }, SA.Config.text(labelKey)),
          input,
          valEl);
      };
      const muteInput = h('input', {
        type: 'checkbox',
        checked: !!cur.mute,
        onchange: e => SA.Audio.settings({ mute: !!e.target.checked })
      });
      return h('div', { class: 'settings-audio' },
        makeSlider('settings_music_vol', 'music', cur.music ?? 1),
        makeSlider('settings_sfx_vol', 'sfx', cur.sfx ?? 0.7),
        h('label', { class: 'settings-mute-row' },
          muteInput,
          h('span', {}, SA.Config.text('settings_mute'))),
        catRow,
        sponsorRow);
    })();
    const canBankInSettings = SA.current !== 'battle' && (SA.Camp?.has?.('bank') || (Number(S()?.debt) || 0) > 0);
    dialog(SA.Config.text("home_df3d58c7d84b"), audioBox ? [audioBox] : [], [
      canBankInSettings ? {
        label: (Number(S()?.debt) || 0) > 0
          ? (en ? `🏦 Repay Loan (${money(S().debt)})` : `🏦 偿还银行贷款（${money(S().debt)}）`)
          : (en ? '🏦 Bank & Loans' : '🏦 银行与贷款'),
        primary: (Number(S()?.debt) || 0) > 0,
        onClick: openBank,
      } : null,
      !SA.RELEASE ? { label: SA.Config.text('controls_title'), onClick: controls } : null,
      ...(SA.I18n?.locales?.() || []).filter(l => !l.current).map(l => ({ label: l.label, onClick: () => SA.I18n.setLocale(l.id) })),
      !SA.RELEASE && SA.CampUI?.devPanel ? { label: SA.Config.text("ui_38084d301e3f"), onClick: () => SA.CampUI.devPanel() } : null,
      SA.Scenes ? { label: SA.Config.text("ui_ca3bf7a57916", `${SA.Scenes.fxOn() ? SA.Config.text("ui_39eae64cfc41") : SA.Config.text("ui_5d0ae622f61f")}`), onClick: () => { SA.Scenes.setFx(!SA.Scenes.fxOn()); } } : null,
      // 横屏模式（js/orient.js）：手机浏览器转不过来时把整个游戏转 90° 显示；只给手机 / 平板看
      SA.Orient?.can() ? { label: SA.Config.text(SA.Orient.on() ? "orient_exit" : "orient_enter"), onClick: () => (SA.Orient.on() ? SA.Orient.exit() : SA.Orient.enter()) } : null,
      SA.Orient?.rotated() ? { label: SA.Config.text("orient_flip"), onClick: () => SA.Orient.flip() } : null,
      !SA.Camp?.isDesignMode?.() ? { label: SA.Config.text("ui_cb26ea7b2b32"), onClick: confirmRestartGame } : null,
      !SA.RELEASE && SA.Text ? { label: editing ? SA.Config.text("ui_4e8fb22363f8") : SA.Config.text("ui_7034b0e63dfd"), onClick: () => { SA.Text.toggle(); topbar(); } } : null,
    ].filter(Boolean));
  }

  // 性能细节由鼠标悬浮、键盘焦点或触屏轻点展开，不占用常驻性能单。
  function performanceTip(el, build) {
    const panel = h('div', { class: 'performance-tip', role: 'tooltip', hidden: true });
    let pinned = false;
    const place = () => {
      if (panel.hidden || !panel.isConnected) { openPerformanceTips.delete(place); return; }
      const box = el.getBoundingClientRect(), rect = panel.getBoundingClientRect();
      const above = box.top > rect.height + 10 && (el.classList.contains('offer-star') || box.bottom + rect.height > innerHeight - 6);
      panel.style.left = Math.max(6, Math.min(box.left, innerWidth - rect.width - 6)) + 'px';
      panel.style.top = Math.max(6, Math.min(innerHeight - rect.height - 6, above ? box.top - rect.height - 4 : box.bottom)) + 'px';
    };
    const show = on => {
      el.setAttribute('aria-expanded', String(on));
      if (!on) {
        openPerformanceTips.delete(place);
        if (panel.popover && panel.isConnected) panel.hidePopover();
        panel.hidden = true;
        return;
      }
      panel.hidden = false;
      panel.innerHTML = '';
      panel.append(...build());
      // 窄屏性能单允许独立滚动，详情放在浏览器顶层，避免底部的热量和装填行裁掉提示。
      if (panel.showPopover && panel.isConnected) {
        panel.popover = 'manual';
        if (!panel.matches(':popover-open')) panel.showPopover();
        openPerformanceTips.add(place);
        place();
        // 黑板初次显示的帧末才完成等比缩放，按最终屏幕坐标复位。
        if (el.classList.contains('offer-star')) requestAnimationFrame(() => requestAnimationFrame(place));
      }
    };
    el.classList.add('performance-detail'); el.tabIndex = 0;
    el.setAttribute('role', 'button'); el.setAttribute('aria-expanded', 'false');
    el.append(panel);
    el.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') show(true); });
    el.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch' && !pinned && document.activeElement !== el) show(false); });
    el.addEventListener('focus', () => show(true));
    el.addEventListener('blur', () => { pinned = false; show(false); });
    el.addEventListener('click', () => { pinned = !pinned; show(pinned); });
    el.addEventListener('keydown', e => {
      if (e.key === 'Escape') { pinned = false; show(false); }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pinned = !pinned; show(pinned); }
    });
    return el;
  }
  // 热量条只显示整数点。填充按实际能量连续变化，提前四舍五入不能让玩家误以为已经过热。
  function heatMeter(s, heat = 0, seconds = null) {
    const max = Math.max(1, Math.round(SA.Phys.heatPoints(s.heatMax)));
    const pct = Math.min(1, Math.max(0, heat / s.heatMax));
    const value = pct === 1 ? max : Math.min(max - 1, Math.floor(SA.Phys.heatPoints(Math.max(0, heat))));
    const val = SA.Config.text('unit_heat', value + ' / ' + max);
    const bar = SA.PX.ui.meter({ k: 'heat', name: SA.Config.text('editor_heat'), val, pct }, { w: 50 });
    bar.children[2].textContent = val;
    const forecast = seconds != null ? SA.Config.text('ui_2120a43f4ebd', seconds)
      : Number.isFinite(s.overheat) ? SA.Config.text('ui_43b4be7f8c73', Math.round(s.overheat)) : SA.Config.text('ui_e7c64cf199f7');
    return performanceTip(h('div', { 'data-stat': 'heat', 'data-heat': value + '/' + max }, bar), () => [
      h('div', { class: 'tp-ks' }, forecast),
      ...SA.V.groupHeat(s).map(({ id, time }) => h('div', {},
        Number.isFinite(time) ? SA.Config.text('editor_group_heat', M[id].name, Math.ceil(time))
          : SA.Config.text('editor_group_cool', M[id].name))),
    ]);
  }
  // 展示动力导致的装填变化；保留实车装弹机倍率，不把额外驾驶员协助或瞄准蓄力误算成动力效果。
  function reloadTip(el, s, v) {
    // 提示纸条放在条外，保留性能条针对末尾数值 span 的窄屏排版规则。
    return performanceTip(h('div', { 'data-stat': 'reload' }, el), () => {
      const lines = [h('div', { class: 'tp-ks' }, SA.Config.text('editor_reload_rate', Math.round(s.power * 100)))];
      SA.V.each(v, (cell, r, c, layer) => {
        if (!SA.V.alive(cell) || !SA.isGun(cell.id)) return;
        const m = SA.modForVehicle(cell, v);
        if (!(m.reload > 0)) return;
        const base = m.reload * SA.V.weaponReloadMul(v, r, c, layer);
        const seconds = n => n.toFixed(2).replace(/\.?0+$/, '');
        const name = SA.uniqueRule(cell)?.name || m.name;
        const actual = s.power > 0 ? seconds(base / s.power) : '∞';
        const timing = actual === seconds(base) ? SA.Config.text('editor_reload_normal', name, actual)
          : SA.Config.text('editor_reload_weapon', name, seconds(base), actual);
        lines.push(h('div', { class: 'tp-ks' }, timing));
      });
      return lines;
    });
  }

  // 轴功率两端都转换为公制马力。整车质量及载重条只在末尾标一次单位。
  const powerReading = s => SA.Config.text('unit_horsepower',
    f1(SA.Phys.kwToPs(s.demand)) + '/' + f1(SA.Phys.kwToPs(s.supply)));
  const loadReading = s => s.load ? +(s.loadKg / 1000).toFixed(2) + '/' + SA.tons(s.load) : SA.tons(s.loadKg);

  // 与出战判定共用满水承重。开详情才列出水量和余量，键鼠与触屏沿用同一块提示纸。
  function loadTip(el, s) {
    return performanceTip(h('div', { 'data-stat': 'weight' }, el), () => {
      const en = SA.I18n?.locale === 'en';
      const line = (key, ...args) => h('div', { class: 'tp-ks' }, SA.Config.text(key, ...args));
      const lines = [line('load_full', SA.tons(s.loadKg), SA.tons(s.load))];
      if (s.load) lines.push(s.overloadKg ? line('editor_over_limit', SA.loadMass(s.overloadKg)) : line('load_left', SA.loadMass(s.load - s.loadKg)));
      const li = s.loadInfo;
      if (li && !li.free && !li.usesChassisLoad && li.baseKg) {
        const matObj = SA.MATS?.[li.avgChassisMt || 1];
        const matNm = en ? (matObj?.nameEn || matObj?.key || `T${li.avgChassisMt || 1}`) : (matObj?.name || `T${li.avgChassisMt || 1}`);
        const factors = [];
        if (li.matMul > 1.001) factors.push(en ? `Chassis ${matNm} ×${li.matMul.toFixed(2)}` : `底盘(${matNm}) ×${li.matMul.toFixed(2)}`);
        if (li.skillBonus > 0.001) factors.push(en ? `Skills +${Math.round(li.skillBonus * 100)}%` : `技能 +${Math.round(li.skillBonus * 100)}%`);
        if (li.refitBonus > 0.001) factors.push(en ? `Refit +${Math.round(li.refitBonus * 100)}%` : `改造 +${Math.round(li.refitBonus * 100)}%`);
        if (Math.abs(li.variantBonus || 0) > 0.001) {
          const sign = li.variantBonus > 0 ? '+' : '';
          factors.push(en ? `Frame ${sign}${Math.round(li.variantBonus * 100)}%` : `构型 ${sign}${Math.round(li.variantBonus * 100)}%`);
        }
        const detail = factors.length
          ? (en ? `Base ${SA.tons(li.baseKg)} (Brass) × ${factors.join(' · ')} = ${SA.tons(li.loadKg)}` : `车体基础 ${SA.tons(li.baseKg)}（黄铜基准）· ${factors.join(' · ')} → ${SA.tons(li.loadKg)}`)
          : (en ? `Base ${SA.tons(li.baseKg)} (Brass) — upgrade chassis material or skills to raise cap` : `车体基础 ${SA.tons(li.baseKg)}（黄铜基准，升级底盘材质或点承重技能可提高上限）`);
        lines.push(h('div', { class: 'tp-ks' }, detail));
      }
      if (s.water) lines.push(line('load_water', SA.loadMass(s.water)));
      // 撞击使用整车质量，腿件虽不占底盘承重仍参与撞击；此处只报车重系数。
      lines.push(line('ui_2304a7fe5bed', SA.tons(s.weight), SA.tons(s.dryWeight), SA.ramMul(s.weight).toFixed(2)));
      return lines;
    });
  }

  // ---------- 像素性能单（界面重建 v3）：齿条表 + 问题；preview = 装上手里零件以后的 stats（棋盘点显示变化）----------
  function pxStats(s, v, preview, showReload) {
    const severe = s.boilers && s.demand >= s.supply * 1.5;
    const UI = SA.PX.ui, P = SA.PAL;
    const effW = (x) => (x.waterSave < 1 ? x.water / x.waterSave : x.water);
    const wScale = Math.max(250, effW(s), preview ? effW(preview) : 0);
    const rows = (x) => [
      { k: 'power', name: SA.Config.text("editor_c9f16bb1e9d3"), pct: x.demand / Math.max(x.supply, x.demand, 1e-6), val: powerReading(x), bad: x.demand > x.supply,
        note: SA.Config.text("ui_dd2ba6832fa3", `${SA.Phys.fmtPower(x.demand)}`, `${SA.Phys.fmtPower(x.equip)}`, `${SA.Phys.fmtPower(x.drive)}`, `${SA.Phys.fmtPower(x.supply)}`) },
      // 腿件豁免底盘承重。刻度和预览均读载重，详情中的车重和撞击仍按实际质量计算。
      { k: 'weight', name: SA.Config.text('editor_load'), pct: x.loadKg / Math.max(x.load, x.loadKg, 1e-6), val: loadReading(x), bad: !!x.overloadKg },
      { k: 'speed', name: SA.Config.text("arena_0e14d148b46b"), pct: x.topSpeed / 100, val: SA.kmh(x.topSpeed), note: SA.Config.text("ui_bdad79e35b3e", `${SA.kmh(x.topSpeed)}`, `${SA.kmh(x.speed)}`, `${Math.round((x.speedMul || 0) * 100)}`, `${(x.brake || 0).toFixed(2)}`, `${(x.sway || 0).toFixed(2)}`) },
      ...(showReload ? [{ k: 'reload', name: SA.Config.text('editor_reload'), pct: x.power, val: Math.round(x.power * 100) + '%', note: SA.Guide?.stepText?.('garage.reload') || SA.Config.text('editor_reload') }] : []),
      { k: 'heat' },
      { k: 'water', name: SA.Config.text("battle_327b54d04f71"), pct: effW(x) / wScale, val: SA.Phys.fmtWater(x.water), note: SA.Config.text("ui_c6dd24aef1cf", `${x.tanks}`, `${SA.Phys.fmtWater(x.water)}`, `${x.waterSave < 1 ? SA.Config.text("ui_079442820900", `${f1(x.waterSave)}`) : ''}`) },
    ];
    const now = rows(s), nxt = preview ? rows(preview) : null;
    const lim = { power: s.supply / Math.max(s.supply, s.demand, 1e-6), weight: s.load / Math.max(s.load, s.loadKg, 1e-6) };
    return h('div', { class: 'px-stats' },
      now.map((g, i) => {
        if (g.k === 'heat') return heatMeter(s);
        const d2 = nxt ? nxt[i].pct - g.pct : 0;
        // 轻微降速用琥珀色，避免首件刚装好就与禁止出战混淆。
        const caution = g.bad && s.canDeploy && g.k === 'power' && s.power >= 0.9;
        const stopped = severe && ['power', 'speed', 'reload'].includes(g.k);
        const el = UI.meter({ ...g, bad: g.bad || stopped, caution, pct: Math.min(1, g.pct), delta: Math.abs(d2) > 0.004 ? d2 : 0 }, { w: 50, lim: lim[g.k] });
        // 普通文字覆盖在条内，速度等单位不受像素字库限制。
        el.children[2].textContent = g.val + (Math.abs(d2) > 0.004 ? (d2 > 0 ? ' ▲' : ' ▼') : '');
        if (stopped) el.classList.add('power-severe');
        if (severe && g.k === 'speed') el.append(h('span', { class: 'power-stop-note' }, SA.Config.text('editor_no_speed')));
        if (el.dataset) el.dataset.stat = g.k;   // 车间教程按这个指着讲（js/tutorial.js）
        if (g.k === 'reload') return reloadTip(el, s, v);
        if (g.k === 'weight') return loadTip(el, s);
        return UI.tip(el, () => [h('div', { class: 'tp-nm' }, g.name, ' ', h('span', { class: 'tp-val' }, g.val)),
          h('div', { class: 'tp-ks' }, g.note.split(' · ').map(t => h('div', {}, t)))]);
      }),
      s.problems.map(p => h('div', { class: 'px-hand px-prob' }, p)),
      s.warnings.map(w => h('div', { class: 'px-small px-warn' }, w)));
  }

  // ---------- 属性条 ----------
  function statBars(s, v) {
    const pmax = Math.max(s.supply, s.demand, 1);
    const wmax = Math.max(s.load, s.weight, 1);
    const pct = (x, m) => `${Math.max(0, Math.min(100, (x / m) * 100))}%`;
    const oh = s.overheat === Infinity ? SA.Config.text("ui_e7c64cf199f7") : SA.Config.text("ui_43b4be7f8c73", `${Math.round(s.overheat)}`);
    const heatShare = Math.min(1, (s.heatGen + SA.K.IDLE_HEAT) / Math.max(0.1, SA.K.DISSIPATE + s.cool + (s.dryCool || 0)));
    // 省水：同样的水按耗水倍率折算成"等效水量"，水条后面用斜纹接上多出来的那一截
    const effWater = s.waterSave < 1 ? s.water / s.waterSave : s.water, wScale = Math.max(250, effWater);
    // 全车最大穿深 / 最厚装甲（v 可选：给了才算；穿深对照表在选中武器时的清单里）
    let pen = 0, thick = 0;
    if (v) SA.V.each(v, (cell) => { if (cell.hp <= 0) return; const m = SA.mod(cell); if (m.penetration < 99) pen = Math.max(pen, m.penetration || 0); thick = Math.max(thick, m.armor || 0); });
    const value = text => h('span', { class: 'bar-value' }, text);
    return h('div', { class: 'bars' },
      h('div', { class: 'bar-row' }, h('span', { class: 'name' }, SA.Config.text("editor_c9f16bb1e9d3")),
        h('div', { class: 'bar power' }, value(powerReading(s)), h('i', { style: `width:${pct(s.demand, pmax)}` }),
          h('span', { class: 'mark', style: `left:${pct(s.supply, pmax)}`, title: SA.Config.text("ui_837baeae286f") }))),
      h('div', { class: 'bar-note' }, SA.Config.text("ui_78d2b317ecf0", `${SA.Phys.fmtPower(s.demand)}`, `${SA.Phys.fmtPower(s.equip)}`, `${SA.Phys.fmtPower(s.drive)}`, `${SA.Phys.fmtPower(s.supply)}`),
        s.store ? h('span', { class: SA.Config.text("ui_a29e2c245294") }, SA.Config.text("ui_25c6ce346308", `${SA.Phys.fmtStore(s.store)}`, `${SA.Phys.fmtPower(SA.K.BATTLE.STORE_RELEASE_PER_SEC)}`)) : null),
      h('div', { class: 'bar-row' }, h('span', { class: 'name' }, SA.Config.text("ui_5081ead9bbce")),
        h('div', { class: `bar weight ${s.weight > s.load ? 'over' : ''}` }, value(SA.tons(s.weight)), h('i', { style: `width:${pct(s.weight, wmax)}` }),
          h('span', { class: 'cap', style: `left:calc(${pct(s.load, wmax)} - 2px)`, title: SA.Config.text("ui_ef556a1de8c2") }))),
      h('div', { class: 'bar-note' }, SA.Config.text("ui_8abf9c618f0b", `${SA.tons(s.weight)}`, `${SA.tons(s.dryWeight)}`, `${SA.tons(s.load)}`, `${SA.ramMul(s.weight).toFixed(2)}`)),
      h('div', { class: 'bar-row' }, h('span', { class: 'name' }, SA.Config.text("arena_0e14d148b46b")),
        h('div', { class: 'bar speed' }, value(SA.kmh(s.topSpeed)), h('i', { style: `width:${pct(s.topSpeed, 100)}` }),
          h('span', { class: 'mark', style: `left:${pct(s.speed, 100)}`, title: SA.Config.text("ui_efde08aac68b") }))),
      h('div', { class: 'bar-note' }, SA.Config.text("ui_65abfa74630c", `${SA.kmh(s.topSpeed)}`, `${SA.kmh(s.speed)}`, `${Math.round((s.speedMul || 0) * 100)}`, `${Math.round(SA.K.SPEED_BOOST * 100)}`, `${(s.brake || 0).toFixed(2)}`, `${(s.sway || 0).toFixed(2)}`)),
      h('div', { class: 'bar-row' }, h('span', { class: 'name' }, SA.Config.text("ui_04ea5112801b")),
        h('div', { class: 'bar aim' }, value(Math.round(s.aimShrink * 100) + '%'), h('i', { style: `width:${pct(s.aimShrink, SA.K.AIM_SHRINK_MAX)}` }))),
      h('div', { class: 'bar-note' }, SA.Config.text("ui_3b5463a80b95", `${Math.round(s.aimShrink * 100)}`, `${s.aimSpeed.toFixed(2)}`, `${(SA.MODULES.cannon.aimT / s.aimSpeed).toFixed(1)}`)),
      h('div', { class: 'bar-row', title: oh }, h('span', { class: 'name' }, SA.Config.text("ui_941ba5f9ea73")),
        h('div', { class: 'bar heat' }, value(SA.Phys.fmtHeat(s.heatMax)), h('i', { style: `width:${pct(heatShare, 1)}` }))),
      h('div', { class: 'bar-note' }, SA.Config.text("ui_8081499a3def", `${SA.Phys.fmtHeat(s.heatMax)}`, `${SA.Phys.fmtHeatRate(s.heatGen + SA.K.IDLE_HEAT)}`, `${SA.Phys.fmtHeatRate(s.cool)}`),
        s.dryCool ? h('span', { class: SA.Config.text("ui_08b2f31aa1ca") }, SA.Config.text("ui_b8e0c575c812", `${SA.Phys.fmtHeatRate(s.dryCool)}`)) : null),
      h('div', { class: 'bar-row' }, h('span', { class: 'name' }, SA.Config.text("battle_327b54d04f71")),
        h('div', { class: 'bar water' }, value(SA.Phys.fmtWater(s.water)), h('i', { style: `width:${pct(s.water, wScale)}` }),
          effWater > s.water ? h('b', { class: 'eff', style: `left:${pct(s.water, wScale)};width:${pct(effWater - s.water, wScale)}`, title: SA.Config.text("ui_9dc2ccc6ba98") }) : null)),
      h('div', { class: 'bar-note' }, SA.Config.text("ui_625ee25f58d5", `${s.tanks}`, `${SA.Phys.fmtWater(s.water)}`),
        s.waterSave < 1 ? h('span', { class: SA.Config.text("ui_72db466848ad") }, SA.Config.text("ui_971b4ea550ce", `${f1(s.waterSave)}`, `${SA.Phys.fmtWater(effWater)}`)) : null),
      h('div', { class: 'bar-row' }, h('span', { class: 'name' }, SA.Config.text("editor_5ad0c596f2dc")),
        h('div', { class: 'bar hp' }, value(s.hp + '/' + s.maxHp), h('i', { style: `width:${pct(s.hp, Math.max(s.maxHp, 1))}` }))),
      h('div', { class: 'bar-note' }, SA.Config.text("ui_0b18f5d932b8", `${s.hp}`, `${s.maxHp}`, `${s.dps.toFixed(1)}`, `${s.rating}`),
        pen ? SA.Config.text("ui_07808fb055a4", `${f1(pen)}`) : '', thick ? SA.Config.text("ui_b00550fdd016", `${f1(thick)}`) : '',
        s.tether ? h('span', { class: SA.Config.text("ui_ce25ea0e33e7") }, SA.Config.text("ui_f2871d82062d")) : null),
      s.problems.map(p => h('div', { class: 'warn bad' }, p)),
      s.warnings.map(w => h('div', { class: 'warn' }, w)),
    );
  }

  function statLine(id, mt = 1, cell) {
    const m = SA.mod(cell || id, mt);
    const parts = [SA.Config.text("editor_ae508f51291d", `${m.hp}`)];
    if (m.armor) parts.push(SA.Config.text("ui_b9e763ad20da", `${f1(m.armor)}`));
    if (m.power) parts.push(SA.Config.text("editor_7e866effc5db", `${SA.Phys.fmtPower(m.power)}`));
    if (m.supply) parts.push(SA.Config.text("ui_e00fabb109dd", `${SA.Phys.fmtPower(m.supply)}`), SA.Config.text("ui_5b7c85e16107", `${SA.Phys.fmtHeatRate(m.heatRate)}`));
    if (m.load) parts.push(SA.Config.text("editor_ecdf2eb87dc1", `${SA.tons(m.load)}`), SA.Config.text("ui_fdd2cea6a21d", `${SA.kmh(m.speed)}`), SA.Config.text("ui_ccbdfb7e3fae", `${m.accel}`), SA.Config.text("ui_9285d5f1bd99", `${m.brake}`), SA.Config.text("ui_2a5c23686ee1", `${m.sway}`));
    parts.push(SA.Config.text("ui_db0892bbc48e", `${SA.tons(SA.weightOf({ id }))}`));
    // 七管显示每粒伤害与弹数，零伤害水炮仍展示真实装填、射界和耗热。
    // 连续喷射按当前材质的每秒伤害和传热读数展示，不能把一次短脉冲写成整秒伤害。
    if (m.dmgPerSec) parts.push(SA.Config.text('damage_rate', m.dmgPerSec));
    else if (m.dmg) parts.push(m.pellets ? SA.Config.text('ui_armory_pellets', m.dmg, m.pellets) : SA.Config.text("editor_0effa98e724c", `${m.dmg}`));
    if (m.heatToEnemy) parts.push(SA.Config.text('enemy_heat_rate', SA.Phys.fmtHeatRate(m.heatToEnemy)));
    if (m.mineDamage) parts.push(SA.Config.text('ui_armory_mine', m.mineDamage, m.mineCooldown));
    if (m.quenchTime) parts.push(SA.Config.text('ui_armory_quench', m.quenchTime));
    if (m.chargeTime) parts.push(SA.Config.text('ui_armory_charge', m.chargeTime));
    if (m.dmg || m.quenchTime) parts.push(SA.Config.text("editor_4c4721f23bca", `${m.reload}`), m.indirect ? (m.spread ? SA.Config.text("ui_62edfc3b1a32", `${m.spread}`, `${m.elev[0]}`, `${m.elev[1]}`) : SA.Config.text("ui_76ec43f019a0")) : SA.Config.text("ui_456e52ca73eb", `${m.spread}`, `${m.elev[0]}`, `${m.elev[1]}`), m.heatPerSec ? SA.Config.text("editor_9795e140f483", `${SA.Phys.fmtHeatRate(m.heat)}`) : SA.Config.text("ui_cfa8e0a5b2cf", `${SA.Phys.fmtHeat(m.heat)}`));
    if (m.penetration) parts.push(m.penetration >= 99 ? SA.Config.text("editor_d06576d004d2") : SA.Config.text("ui_25b82177bb7f", `${m.penetration}`, `${m.ricochet ? SA.Config.text("ui_4079b6a3cda8", `${Math.round(m.ricochet * 100)}`) : ''}`));
    if (m.tether) parts.push(SA.Config.text("ui_ae38d4203b57", `${m.tether}`));
    if (m.store) parts.push(SA.Config.text("editor_397947920edb", `${SA.Phys.fmtStore(m.store)}`));
    if (m.dryCool) parts.push(SA.Config.text("editor_6fd4db5f7540", `${SA.Phys.fmtHeatRate(m.dryCool)}`));
    if (m.waterSave) parts.push(SA.Config.text("ui_6553898b4a04", `${m.waterSave}`));
    if (m.ram) parts.push(SA.Config.text("ui_3e2b0d3da52f", `${m.ram}`));
    if (m.punch) parts.push(SA.Config.text("ui_82bcb5384a65", `${m.punch}`, `${m.punchCd}`));
    // 加压舱提供储水，但没有独立冷却功率。两个属性分别显示，避免悬停时格式化缺失的数值。
    if (m.cool) parts.push(SA.Config.text("editor_c7661f3af3be", `${SA.Phys.fmtHeatRate(m.cool)}`));
    if (m.water) parts.push(SA.Config.text("editor_985f298991a8", `${SA.Phys.fmtWater(m.water)}`));
    if (m.evade) parts.push(SA.Config.text("ui_a7337f7d8462", `${Math.round(m.evade * 100)}`));
    if (m.acc && !m.dmg) parts.push(SA.Config.text("ui_4abc54d1f61c", `${Math.round(m.acc * 100)}`));
    return parts.join(' · ');
  }

  function vehiclePreview(v, scale = 4, report = null) {
    const enemy = report === 'dealt' || report === 'guns';
    const cv = h('canvas', { class: 'px' });
    // 车队战报逐件翻页时，画布、裁边和点击坐标必须同步切到受击车辆。单挑仍只测量一次。
    const C = SA.K.CELL, g = cv.getContext('2d');
    let sx, sy, W, H, right = false;
    function fit() {
      let c0 = SA.K.COLS, c1 = -1, r0 = SA.K.ROWS;
      SA.V.each(v, (cell, r, c) => { c0 = Math.min(c0, c); c1 = Math.max(c1, c + SA.fp(cell.id).w - 1); r0 = Math.min(r0, r); });
      if (c1 < 0) { c0 = 0; c1 = SA.K.COLS - 1; r0 = 0; }
      if (!report) r0 = Math.min(r0, SA.K.ROWS - 6);
      sx = SA.SPR.PADX + c0 * C - 16; sy = Math.max(0, r0 * C - 12);
      W = (c1 - c0 + 1) * C + 16 + 20; H = SA.K.ROWS * C - sy + 12;
      cv.width = W; cv.height = H;
      cv.style.maxWidth = `${W * scale}px`;
    }
    fit();
    const draw = (t, selected, related = [], owner) => {
      if (owner && (owner.vehicle !== v || owner.facesRight !== right)) {
        v = owner.vehicle; right = owner.facesRight;
        cv.style.transform = right ? 'none' : '';
        fit();
      }
      // 车身单独透明绘制，方便选中部件。
      if (report) g.clearRect(0, 0, W, H);
      else {
        g.fillStyle = P.bg[2];
        g.fillRect(0, 0, W, H);
        g.fillStyle = P.bg[3]; g.fillRect(0, H - 12, W, 12);
        g.fillStyle = P.bg[4]; g.fillRect(0, H - 12, W, 1);
      }
      g.drawImage(SA.SPR.renderVehicle(v, { key: 'preview', t, heat: 0.3, water: 1, showWrecks: true, sponsorLevel: v === S()?.vehicle ? sponsorPaintLevel() : 0 }), -sx, -sy);
      // 画在已复制的预览上，不能把标记留在公用车身缓存里。红叉标报废位置，黄线只标重伤。
      if (report === 'damage') SA.V.each(v, (cell, r, c) => {
        if (cell.hp > SA.V.maxHp(cell) / 2) return;
        const f = SA.fp(cell.id), x = SA.SPR.PADX + c * C - sx, y = r * C - sy;
        const w = f.w * C, h = f.h * C;
        if (cell.hp > 0) { g.fillStyle = P.brass[3]; g.fillRect(x + 2, y + h - 4, w - 4, 3); return; }
        g.fillStyle = '#b336244d'; g.fillRect(x, y, w, h);
        const cx = x + w / 2, cy = y + h / 2, a = Math.min(12, Math.min(w, h) / 3);
        g.beginPath(); g.moveTo(cx - a, cy - a); g.lineTo(cx + a, cy + a);
        g.moveTo(cx + a, cy - a); g.lineTo(cx - a, cy + a);
        g.lineWidth = 6; g.strokeStyle = P.black; g.stroke();
        g.lineWidth = 3; g.strokeStyle = '#ff8251'; g.stroke();
      });
      // 对敌伤害页按开战时的外形辨认部件。只给确实扣过血的部件着色，颜色深浅表示各自损失的比例。
      if (enemy) for (const part of related) {
        const { r, c, layer } = part, f = SA.fp(v[layer][r][c].id);
        const x = SA.SPR.PADX + c * C - sx, y = r * C - sy;
        if (report === 'guns') {
          // 每门炮的余量直接标在原格，底部黑槽与当前选件金框留一圈间隔。
          const width = f.w * C - 12, bottom = y + f.h * C - 10;
          g.fillStyle = P.black; g.fillRect(x + 4, bottom - 2, width + 4, 8);
          g.fillStyle = part.hp > part.max / 2 ? '#a1e5a1' : '#ffb65e';
          if (part.hp > 0) g.fillRect(x + 6, bottom, Math.max(1, Math.round(width * part.hp / part.max)), 4);
        } else {
          g.fillStyle = 'rgba(252, 98, 42, ' + (0.18 + 0.48 * part.damage / part.max) + ')';
          g.fillRect(x + 1, y + 1, f.w * C - 2, f.h * C - 2);
        }
      }
      // 同组支点用红框，连带脱落件用青色虚线。关联框略内收，侧挂与宿主共格时也能看到。
      // 两幅图纸都按模块的实占范围定位，最后画当前选中的金框。
      if (enemy) related = selected?.support ? [selected.support] : selected?.fallen || [];
      if (selected) for (const part of [...related, selected]) {
        const { r, c, layer } = part, cell = v[layer][r][c];
        if (!cell) continue;
        const f = SA.fp(cell.id), x = SA.SPR.PADX + c * C - sx, y = r * C - sy;
        const active = part === selected, inset = active ? 0 : 5;
        const box = [x + inset, y + inset, f.w * C - 2 * inset, f.h * C - 2 * inset];
        g.save();
        if (!active && part.detached) g.setLineDash([9, 5]);
        g.lineWidth = 7; g.strokeStyle = P.black; g.strokeRect(...box);
        g.lineWidth = 4; g.strokeStyle = active ? '#ffde66' : part.detached ? '#93dbfb' : '#ff9776';
        g.strokeRect(...box);
        g.restore();
      }
    };
    draw(0);
    cv._draw = draw;
    // 左侧入场的敌车朝右，其余敌车水平翻转。扣掉 object-fit 留白后回到原始蓝图格。
    if (enemy) cv._gridAt = event => {
      const box = cv.getBoundingClientRect(), zoom = Math.min(box.width / W, box.height / H);
      const x = ((right ? event.clientX - box.left : box.right - event.clientX) - (box.width - W * zoom) / 2) / zoom;
      const y = (event.clientY - box.top - (box.height - H * zoom) / 2) / zoom;
      return [Math.floor((sy + y) / C), Math.floor((sx + x - SA.SPR.PADX) / C)];
    };
    return cv;
  }


  // ---------- 银行（点顶栏资金/欠款/银行按钮或设置打开，支持一键归还全部贷款）----------
  function openBank() {
    const d = S();
    d.money = Number.isFinite(Number(d.money)) ? Number(d.money) : 0;
    d.debt = Number.isFinite(Number(d.debt)) ? Math.max(0, Number(d.debt)) : 0;
    const en = isEn();
    const act = (label, ok, fn, primary, doneToast) => h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, disabled: !ok, onclick: () => {
      const before = d.money, debtBefore = d.debt;
      fn();
      if (before !== d.money || debtBefore !== d.debt) SA.WarAudio?.ui(before < d.money ? 'sell' : 'pay');
      SA.Editor?.syncWallet?.();
      SA.S.save();
      topbar();
      SA.Home?.refreshWallet?.();
      if (doneToast && d.debt === 0 && debtBefore > 0) toast(doneToast);
      if (SA.current === 'arena' && SA.Arena) SA.Arena.render();
      if (SA.current === 'garage' && SA.Editor) SA.Editor.refresh();
      openBank();
    } }, label);
    const canRepayAll = d.debt > 0 && d.money >= d.debt;
    const partialPay = d.debt > 0 && d.money > 0 && d.money < d.debt ? d.money : 0;
    const repayStep = Math.min(SA.RULES.economy.quickRepay, d.debt);
    openModal(SA.Config.text("ui_4569315e5df3"), [
      h('p', { class: 'muted', style: 'margin-top:0' }, SA.Config.text('ui_bank_short', `${Math.round((SA.S.interestRate ? SA.S.interestRate() : SA.RULES.economy.interestRate) * 1000) / 10}%`, `${money(SA.S.LOAN_CAP)}`)),
      h('div', { class: 'bank' },
        h('div', {}, h('span', { class: 'k' }, SA.Config.text("home_4cd1c821039a")), h('b', { class: 'gold' }, money(d.money))),
        h('div', {}, h('span', { class: 'k' }, SA.Config.text("ui_095b45ce7df5")), h('b', { style: 'color:var(--fire2)' }, money(d.debt)))),
      d.debt > 0 && d.money <= 0 ? h('p', { class: 'muted', style: 'margin:8px 0 0;font-size:12px' },
        en ? 'No cash on hand yet. Win a match or sell spare parts to repay.' : '当前手头暂无现金，赢得比赛或在车间出售闲置零件后即可还款。') : null,
      h('div', { class: 'dialog-actions', style: 'padding:12px 0 0;justify-content:flex-start;flex-wrap:wrap;gap:8px' },
        d.debt > 0 ? act(
          en ? `Repay All Loans (${money(d.debt)})` : `归还全部贷款（${money(d.debt)}）`,
          canRepayAll,
          () => SA.S.repay(d.debt),
          canRepayAll,
          en ? 'All bank loans repaid!' : '已还清全部银行贷款！'
        ) : null,
        partialPay > 0 ? act(
          en ? `Repay Available (${money(partialPay)})` : `先还全部现金（${money(partialPay)}）`,
          true,
          () => SA.S.repay(partialPay),
          true
        ) : null,
        d.debt > 0 && repayStep < d.debt ? act(
          SA.Config.text("ui_669f79bba87e"),
          d.money >= repayStep,
          () => SA.S.repay(SA.RULES.economy.quickRepay)
        ) : null,
        act(SA.Config.text("ui_23969a7b639a"), SA.S.loanRoom() >= SA.RULES.economy.quickBorrow, () => SA.S.borrow(SA.RULES.economy.quickBorrow), d.debt === 0)),
    ]);
    $('#modal > .panel').classList.add('dialog');
  }

  // 关掉弹窗后刷新当前页面
  function refresh() {
    // 临时试驾的暂停、投降和重试也共用弹窗。关窗时不把临时战局写回正式进度。
    const battle = SA.current === 'battle' && SA.Battle?.debug?.B;
    // 战报的返回回调会先打开黑板，重试回调则在关窗后才开战。两条路径都保留正式存档。
    if (battle?.trial || battle?.opts?.freeArena || (SA.current === 'arena' && SA.Arena?.isFree?.())) return;
    SA.Editor?.syncWallet?.();
    SA.S.save();
    topbar();
    SA.Home?.refreshWallet?.();
    if (SA.current === 'arena' && SA.Arena) SA.Arena.render();
    if (SA.current === 'garage' && SA.Editor) SA.Editor.refresh();
  }

  // 实物图鉴用实际入库的造型和材质。去掉缩略图为长炮管预留的空边，短小件也能在图纸上居中。
  function rewardPicture(item) {
    const src = SA.SPR.moduleCanvas(item.id, 1, item.mt, SA.uniqueByKey(item.key)?.look);
    const w = src.width, hgt = src.height, pixels = src.getContext('2d').getImageData(0, 0, w, hgt).data;
    let l = w, r = 0, t = hgt, b = 0;
    for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) if (pixels[(w * y + x) * 4 + 3]) {
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
    }
    const cv = h('canvas', { class: 'px', width: r - l + 1, height: b - t + 1 });
    cv.getContext('2d').drawImage(src, -l, -t);
    return cv;
  }

  // 战报只画本局终场快照。车间维修读取自己的实车状态。
  function resultArt(received, res) {
    if (received?.length) return h('div', { class: 'result-plan result-gifts' }, received.map(item =>
      h('div', { class: item.salvage ? 'result-loot' : '' }, rewardPicture(item), item.count === 2 ? rewardPicture(item) : null)));
    const hasGuns = !!res.enemyGuns?.length;
    if ((res.win && !res.opts?.gauntlet && !res.opts?.commercial && !res.opts?.qualifier) || !res.playerVehicle) return null;
    // 没有交火就撤出的局保持简短。商业胜局即使只靠对手过热取胜，也可以核对枪炮。
    if (!(res.taken > 0) && !res.dealtParts?.length && !(res.win && hasGuns)) return null;
    const scale = res.losses?.length || res.dealtParts?.length || hasGuns ? 3 : 1;
    const damaged = vehiclePreview(res.playerVehicle, scale, 'damage');
    const cars = [damaged];
    const photos = h('div', { class: 'loss-cars' }, cars);
    if (!res.losses?.length && !res.dealtParts?.length && !hasGuns) return h('div', { class: 'result-plan result-repair' }, photos);
    const own = res.losses?.length ? lossTimeline(res, damaged) : null;
    const plan = h('div', { class: 'result-plan result-repair with-losses' }, photos, own);
    if (!res.dealtParts?.length && !hasGuns) return plan;

    // 每页独立保留选中的部件。枪炮页只在第一次翻到时绘制，普通结算不用多画一辆车。
    const tabs = h('div', { class: 'loss-tabs' }), pages = [];
    if (res.taken > 0) pages.push({ key: 'loss_own', pictures: cars, recap: own });
    if (res.dealtParts?.length) {
      const enemy = vehiclePreview(res.opts.enemyVehicle, 3, 'dealt');
      pages.push({ key: 'loss_dealt', pictures: [enemy], recap: damageReport(res, enemy) });
    }
    if (hasGuns) pages.push({ key: 'loss_guns' });
    function show(page) {
      if (!page.pictures) {
        const guns = vehiclePreview(res.opts.enemyVehicle, 3, 'guns');
        page.pictures = [guns];
        page.recap = damageReport(res, guns, true);
        plan.append(page.recap);
      }
      photos.replaceChildren(...page.pictures);
      pages.forEach((p, i) => {
        if (pages.length > 1) tabs.children[i].setAttribute('aria-pressed', String(p === page));
        if (p.recap) p.recap.hidden = p !== page;
      });
    }
    for (const page of pages) {
      const label = SA.Config.text(page.key);
      // 小屏有时刚好只露出页签。主动翻页才把图纸带入视口，弹窗初次出现仍从战果读起。
      tabs.append(pages.length > 1 ? h('button', { type: 'button', onclick: () => {
        show(page);
        plan.scrollIntoView?.({ block: 'nearest' });
      } }, label) : h('b', {}, label));
    }
    plan.replaceChildren(tabs, photos, ...pages.map(page => page.recap).filter(Boolean));
    // 商业胜局先看对敌实伤，败平优先显示本车的第一处损失。
    show((res.win && pages.find(p => p.key === 'loss_dealt')) || pages[0]);
    return plan;
  }

  // 复盘各页共用滑杆、方向键和读屏操作，各自保留排序与框选，不写入存档。
  function partSteps(total, kind, render, first = 0) {
    const text = SA.Config.text.bind(SA.Config);
    let index = 0;
    const line = h('div', { class: 'loss-line' }), number = h('span', { class: 'loss-index' });
    const step = (delta, key, glyph) => h('button', { type: 'button', title: text(key), 'aria-label': text(key),
      onclick: () => select(index + delta) }, glyph);
    const prev = step(-1, kind + '_previous', '‹');
    const next = step(1, kind + '_next', '›');
    const range = h('input', { type: 'range', min: 1, max: total, step: 1, 'aria-label': text(kind === 'loss_gun' ? 'loss_gun_order' : kind === 'loss_part' ? 'loss_by_damage' : 'loss_timeline'),
      oninput: e => select(+e.target.value - 1) });
    function select(i) {
      index = i;
      number.textContent = (i + 1) + ' / ' + total;
      prev.disabled = i === 0;
      next.disabled = i === total - 1;
      range.value = i + 1;
      range.setAttribute('aria-valuetext', render(line, i));
    }
    select(first);
    const el = h('div', { class: 'loss-recap' }, line, total > 1 ?
      h('div', { class: 'loss-steps' }, prev, range, number, next) : null);
    return { el, select };
  }

  // 点图查单件。枪炮页也包含未受伤的炮，同格的侧挂与主体分两次点选，不合并耐久。
  function damageReport(res, enemy, guns = false) {
    enemy.classList.add('enemy-plan');
    const parts = guns ? res.enemyGuns : res.dealtParts, text = SA.Config.text.bind(SA.Config);
    let v = res.opts.enemyVehicle;
    const partName = ({ layer, r, c }) => {
      const cell = v[layer][r][c];
      return SA.uniqueRule(cell)?.name || M[cell.id].name;
    };
    let current;
    const steps = partSteps(parts.length, guns ? 'loss_gun' : 'loss_part', (line, i) => {
      const part = parts[i], owner = res.enemyVehicles?.[part.unit];
      v = owner?.vehicle || res.opts.enemyVehicle;
      const name = partName(part);
      current = i;
      const damage = part.damage ? text('loss_part_damage', part.damage < 0.05 ? '<0.1' : f1(part.damage)) : '';
      const state = part.support ? text('loss_support', partName(part.support))
        : part.detached ? text('loss_detached_spoken') : part.hp <= 0 ? text('loss_destroyed')
        : text('loss_part_hp', Math.max(1, Math.round(part.hp)), part.max);
      const chain = part.fallen?.length ? text('loss_chain', part.fallen.length) : '';
      line.replaceChildren(h('b', {}, name), ...(damage ? [h('span', { class: 'loss-index' }, damage)] : []),
        h('span', { class: part.detached ? 'lost' : part.hp <= 0 ? 'broken' : '' }, state));
      if (chain) line.append(h('span', { class: 'lost' }, chain));
      enemy._draw(0, part, owner ? parts.filter(p => p.unit === part.unit) : parts, owner);
      return [i + 1 + ' / ' + parts.length, name, damage || text('loss_gun_untouched'), state, chain].filter(Boolean).join(' · ');
    });
    enemy.addEventListener('click', event => {
      const [r, c] = enemy._gridAt(event);
      const i = parts.findIndex((p, index) => {
        if (p.unit !== parts[current].unit) return false;
        const f = SA.fp(v[p.layer][p.r][p.c].id);
        return index !== current && p.r <= r && r < p.r + f.h && p.c <= c && c < p.c + f.w;
      });
      if (i >= 0) steps.select(i);
    });
    return steps.el;
  }

  // 只保留可展开的水冷记录，不在战报重复播报胜负原因。
  function heatRecord(res) {
    const stop = res.heatStop;
    if (!stop) return null;
    const text = SA.Config.text.bind(SA.Config), { at, water, emptyAt, ventAt } = stop;
    const reserve = water > 0 ? text('heat_left', water < 0.1 ? '<0.1' : f1(water))
      : emptyAt === 0 ? text('heat_no_water') : text('heat_dry', emptyAt.toFixed(1));
    const events = [
      [emptyAt ?? at, 'water', reserve],
      [at, 'heat', text('heat_full', at.toFixed(1))],
      [ventAt ?? at, 'vent', ventAt == null ? text('heat_vent_unused') : text('heat_vent_used', ventAt.toFixed(1), SA.Phys.fmtHeat(stop.ventHeat))],
    ];
    if (water > 0 && stop.waterCooled > 0) events.push([at, 'water', text('heat_cooling', SA.Phys.fmtHeat(stop.waterCooled))]);
    return h('details', { class: 'report-stop' }, h('summary', {}, text('battle_view_lamp_heat')),
      h('div', { class: 'report-heat' }, events.sort((a, b) => a[0] - b[0]).map(([, kind, label]) =>
        h('span', { class: kind }, label))));
  }

  // 默认指出最早失去的部件。缺水后停摆时，先翻到断水前最后损失的储水件，保留前后时间与断架关系。
  function lossTimeline(res, damaged) {
    const total = res.losses.length, text = SA.Config.text.bind(SA.Config);
    function partName({ layer, r, c }) {
      const cell = res.playerVehicle[layer][r][c];
      return SA.uniqueRule(cell)?.name || M[cell.id].name;
    }
    const dry = res.heatStop?.emptyAt;
    const tank = dry > 0 ? res.losses.findLastIndex(a =>
      a.t <= dry && M[res.playerVehicle[a.layer][a.r][a.c].id].water > 0) : -1;
    return partSteps(total, 'loss', (line, i) => {
      const event = res.losses[i], { detached, sourceId, t, parent } = event, name = partName(event);
      // 只关联战斗层明确记录的断点。即便两次命中在同一帧，也不能凭时间或弹种合并。
      const group = parent ?? i;
      const related = res.losses.filter((loss, j) => j !== i && (j === group || loss.parent === group));
      const chain = !detached && related.length ? text('loss_chain', related.length) : '';
      const status = parent != null ? text('loss_support', partName(res.losses[parent])) : text(detached ? 'loss_detached' : 'loss_destroyed');
      const cause = M[sourceId] ? text('loss_cause', M[sourceId].name) : '';
      const time = text('ui_2120a43f4ebd', t.toFixed(1));
      const label = text('loss_entry_spoken', i + 1, total, time, name, detached && parent == null ? text('loss_detached_spoken') : status);
      line.replaceChildren(h('time', {}, time), h('b', {}, name), h('span', { class: detached ? 'lost' : 'broken' }, status));
      if (cause) line.append(h('span', { class: 'loss-cause' }, cause));
      if (chain) line.append(h('span', { class: 'lost' }, chain));
      damaged._draw(0, event, related);
      return [label, cause, chain].filter(Boolean).join(' ');
    }, Math.max(0, tank)).el;
  }

  // 图纸揭晓只使用实际入库实物。预览按部件的转速与装填周期运行，不写战斗或存档状态。
  function giftGallery(received, extra, announced) {
    const page = h('div', { class: 'gift-page', hidden: true, 'aria-live': 'polite' });
    let active;
    const select = (card, desc, initial) => {
      if ((initial && active) || card === active) return;
      active?.setAttribute('aria-pressed', 'false');
      active = card;
      card.setAttribute('aria-pressed', 'true');
      page.hidden = !desc;
      page.replaceChildren(h('div', { class: 'part-description' }, desc));
    };
    const cards = received.map((item, i) => reportGift(item, extra && i > 0, announced(item), select));
    return h('div', { class: 'result-plan report-gifts' }, cards, page);
  }
  function reportGift(item, extra, announced, select) {
    const rule = SA.uniqueByKey(item.key), look = rule?.look;
    const m = SA.mod({ id: item.id, mt: item.mt, unique: item.key });
    const name = rule?.name || m.name;
    // 附赠品与手选缴获直接列明实物，只有后者标作缴获。武器都能在图纸上操作。
    const listed = item.salvage || extra;
    // 赛前逐件公布过的实物到账时直接展示，保留大图和试射。
    const visible = listed || item.known || announced;
    const matName = SA.MATS[Math.min(SA.MAT_MAX, item.mt || 1)]?.name || '';
    const title = item.salvage ? SA.Config.text('result_salvaged', item.mt > 1 ? `${matName} · ${name}` : name)
      : extra ? SA.Config.text('module_material_name', matName, name) : name;
    const unknown = reportLabel('result_new_part', SA.Config.text('arena_first_win_title'));
    const card = h('button', { type: 'button', class: `report-gift unrevealed${item.salvage ? ' result-loot' : ''}`, 'aria-label': unknown });
    const picture = rewardPicture(item), cv = h('canvas', { class: 'px', width: 420, height: 220 });
    const label = h('span', { class: 'report-gift-name', 'aria-live': 'polite' }, unknown);
    const status = h('span', { class: 'report-gift-status' }, reportLabel('result_reveal', ''));
    const g = cv.getContext('2d'), pivot = { x: cv.width / 2, y: 100 };
    const weapon = !!((m.dmg || m.quenchTime) && m.piv), limits = m.elev || [-65, 65];
    const fireHint = reportLabel(matchMedia('(pointer: coarse)').matches ? 'result_fire_touch' : 'result_fire_ready', SA.Config.text('battle_view_fire'));
    // 用炮架、炮管活动范围与枪口火光共同定比例，静止时将实物居中。底部留给装填条。
    const barrel = m.blen || 24;
    let scale;
    if (weapon) {
      // 旧炮省略的宽高按默认两格读取，避免同批奖励中的旧炮在缩放时得到 NaN。
      const size = SA.fp(item.id);
      const [px, py] = m.piv, reach = barrel + 8;
      const up = Math.max(py, reach * Math.sin(limits[1] * Math.PI / 180) + 2);
      const down = Math.max(size.h * SA.K.CELL - py, -reach * Math.sin(limits[0] * Math.PI / 180) + 2);
      scale = Math.min(350 / Math.max(picture.width, px + reach), 174 / Math.max(picture.height, up + down));
      const right = Math.max(size.w * SA.K.CELL - px, barrel * Math.cos((m.rest || 0) * Math.PI / 180));
      pivot.x -= (right - px) * scale / 2;
      pivot.y += (up - down) * scale / 2;
    }
    let revealed = false, angle = m.rest || 0, target = angle, firedAt = -Infinity;
    let previous = 0, frame = null, held = false, loaded = true;
    // 试射没有命中目标。每张卡独立保留一条喷口声，避免每 0.1 秒重复供弹、闭锁和点火。
    const jet = SA.BattleAudio?.jets?.[item.id], jetKey = jet && Symbol(jet);
    const report = m.quenchTime ? 'steam.hiss' : m.reload < 1 ? 'gun.shot'
      : item.id === 'cannon_s' ? 'cannon.eject' : item.id === 'mortar_s' ? 'cannon.light' : 'cannon.fire';
    const sounds = !weapon ? [] : jet ? [jet] : [report, 'mechanism.feed', 'mechanism.lock'];
    SA.Audio?.load?.(['scrap.pickup', ...sounds]);
    const draw = () => {
      const elapsed = performance.now() - firedAt, recoil = Math.max(0, 1 - elapsed / 240);
      g.clearRect(0, 0, cv.width, cv.height); g.imageSmoothingEnabled = false;
      if (weapon) {
        g.save(); g.translate(pivot.x, pivot.y); g.scale(scale, scale);
        // 试射也让炮床沿轨后坐、泵杆回程。超出工作周期后恢复静态造型。
        const phase = m.quenchTime ? 0.35 + elapsed / 1000 : 0.48 + elapsed / 3000;
        SA.SPR.drawModule(g, item.id, -m.piv[0], -m.piv[1], { a: angle, recoil, mt: item.mt, look, workPhase: phase < 0.92 ? phase : 0 });
        if (revealed && elapsed < 90) {
          const a = -angle * Math.PI / 180;
          g.translate(Math.cos(a) * barrel, Math.sin(a) * barrel); g.rotate(a);
          g.fillStyle = m.quenchTime ? P.water[1] : '#f3b348'; g.fillRect(0, -3, m.quenchTime ? 22 : 6, 6);
          g.fillStyle = m.quenchTime ? P.water[3] : '#fff2b5'; g.fillRect(0, -1, m.quenchTime ? 25 : 8, 2);
        }
        g.restore();
      } else {
        const z = Math.min(250 / picture.width, 160 / picture.height);
        g.drawImage(picture, (cv.width - picture.width * z) / 2, (cv.height - picture.height * z) / 2, picture.width * z, picture.height * z);
      }
      // 描边保留形状辨识，剪影状态不暴露材质和名称。
      if (!revealed) { g.globalCompositeOperation = 'source-in'; g.fillStyle = '#080f1a'; g.fillRect(0, 0, cv.width, cv.height); g.globalCompositeOperation = 'source-over'; }
      if (revealed && weapon && !loaded) {
        const progress = Math.min(1, elapsed / (m.reload * 1000));
        g.fillStyle = '#102135'; g.fillRect(80, 202, 260, 5);
        g.fillStyle = '#e3bd68'; g.fillRect(80, 202, 260 * progress, 5);
      }
    };
    const fire = () => {
      const now = performance.now();
      if (!revealed || !weapon || now - firedAt < m.reload * 1000) return;
      firedAt = now; loaded = false;
      if (jet) { SA.Audio?.loop(jet, jetKey, { x: 0.5, vol: 0.65 }); return; }
      SA.Audio?.play?.(sounds[0], { x: 0.5, vol: 0.65 });
      SA.Audio?.play?.('mechanism.feed', { x: 0.5, vol: 0.45 });
    };
    const animate = now => {
      frame = null;
      if (!cv.isConnected || $('#modal').hidden) {
        if (jet) SA.Audio?.stop(jetKey);
        return;
      }
      const dt = previous ? Math.min(0.05, (now - previous) / 1000) : 0; previous = now;
      angle += Math.max(-(m.slew || 0) * dt, Math.min((m.slew || 0) * dt, target - angle));
      if (revealed && weapon) {
        const remaining = Math.max(0, m.reload - (now - firedAt) / 1000);
        if (!loaded && !remaining) {
          loaded = true;
          if (!jet) SA.Audio?.play?.('mechanism.lock', { x: 0.5, vol: 0.45 });
        }
        if (held) fire();
        else if (jet && loaded) SA.Audio?.stop(jetKey, true);
        status.textContent = remaining ? SA.Config.text('editor_4c4721f23bca', remaining.toFixed(1)) : fireHint;
      }
      draw();
      if (held || Math.abs(target - angle) > 0.01 || !loaded) frame = requestAnimationFrame(animate);
    };
    const wake = () => { if (frame === null) { previous = 0; frame = requestAnimationFrame(animate); } };
    const release = () => { held = false; };
    card.addEventListener('reportresume', () => { release(); target = m.rest || 0; wake(); });
    card.addEventListener('pointermove', e => {
      if (!revealed || !weapon) return;
      const rect = cv.getBoundingClientRect();
      // 画布按 contain 等比缩放，宽屏两侧的留白不能压扁鼠标对应的仰角。
      const ratio = Math.min(rect.width / cv.width, rect.height / cv.height);
      const x = (e.clientX - rect.left - rect.width / 2) / ratio + cv.width / 2 - pivot.x;
      const y = (e.clientY - rect.top - rect.height / 2) / ratio + cv.height / 2 - pivot.y;
      target = Math.max(limits[0], Math.min(limits[1], -Math.atan2(y, Math.max(1, x)) * 180 / Math.PI)); wake();
    });
    card.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !revealed || !weapon) return;
      select(card, m.desc);
      held = true; card.setPointerCapture?.(e.pointerId); fire(); wake();
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) card.addEventListener(event, release);
    card.addEventListener('pointerleave', () => { release(); target = m.rest || 0; wake(); });
    const reveal = () => {
      revealed = true; card.classList.remove('unrevealed'); card.classList.add('revealed'); card.setAttribute('aria-label', title);
      card.setAttribute('aria-pressed', 'false');
      select(card, m.desc, visible);
      label.replaceChildren(title, h('b', {}, ` ×${item.count || 1}`));
      status.textContent = weapon ? fireHint : '';
      if (!visible) {
        if (SA.WarAudio?.enabled && SA.Audio?.ready('war.ui.reward')) SA.WarAudio.ui('reward');
        else SA.Audio?.play?.('scrap.pickup', { x: 0.5, vol: 0.45 });
        SA.Audio?.rewardChime?.();
      }
      draw();
    };
    card.addEventListener('click', e => {
      if (!revealed) reveal();
      else {
        select(card, m.desc);
        if (weapon && e.detail === 0) { fire(); wake(); }
      }
    });
    card.append(cv, label, status);
    if (visible) reveal();
    else draw();
    return card;
  }

  // 旧版语言包缺少独立标签时沿用原有完整字段或无字图形。
  function reportLabel(key, fallback) {
    return typeof SA.Config.get('ui').messages[key] === 'string' ? SA.Config.text(key) : fallback;
  }
  // 有独立表头时逐列显示；缺席时把原统计完整句按其既有分隔符排成表格，保留原字句。
  function reportStats(res, compact) {
    // 停摆记录精确到十分之一秒，表头也用同样的精度，避免读成终场之后才过热。
    const dealt = Math.round(res.dealt), taken = Math.round(res.taken), time = res.heatStop ? res.time.toFixed(1) : Math.round(res.time);
    const sentence = SA.Config.text('ui_0cf010dd881d', `${dealt}`, `${taken}`, `${time}`);
    // 内部裁决分数仅用于后台判胜，不对玩家展示。
    if (!compact) return h('p', { class: 'muted' }, sentence);
    const keys = ['result_stat_dealt', 'result_stat_taken', 'result_stat_time'];
    const labels = keys.map(key => reportLabel(key, ''));
    if (labels.every(Boolean)) return [h('table', { class: 'report-stats' },
      h('caption', {}, sentence),
      h('thead', {}, h('tr', {}, labels.map(label => h('th', { scope: 'col' }, label)))),
      h('tbody', {}, h('tr', {}, h('td', {}, dealt), h('td', {}, taken), h('td', {}, SA.Config.text('ui_2120a43f4ebd', `${time}`)))))];
    const fields = sentence.split(/\s*·\s*/);
    return [h('table', { class: 'report-stats report-stats-sentence' }, h('tbody', {}, h('tr', {}, fields.map(field => h('td', {}, field)))))];
  }

  // 收入只取已结算的实发金额。即使输掉比赛，已完成的撞击目标或赌注结算也可能单独入账。
  function leagueIncome(basePrize, bonus, replay, earned, betResult) {
    if (!basePrize && !bonus && !earned?.length && !betResult) return null;
    const prize = SA.Config.text('state_290a6c1d1bac', money(basePrize));
    if (replay) return h('div', { class: 'report-money' }, prize);
    const goalText = g => {
      const grade = g.grade || (g.goalHard ? 'red' : 'green');
      const reward = g.rewardKind === 'part' && g.rewardPart
        ? SA.Config.text('league_bonus_part_pay', SA.MODULES[g.rewardPart.id]?.name || g.rewardPart.id)
        : '+' + money(g.bonus);
      return h('div', { class: 'earned-goal', 'data-grade': grade }, '✓ ', SA.Config.text('league_goal_' + g.goal, g.goalValue), ' ', reward);
    };
    const betLine = betResult ? h('div', { class: 'bet-line', 'data-status': betResult.status },
      betResult.status === 'win' ? SA.Config.text('state_38a6f36039cc', money(betResult.payout))
        : betResult.status === 'draw' ? SA.Config.text('state_eff3661cdc95', money(betResult.amount))
          : SA.Config.text('state_606dd2cb5e39', money(betResult.amount))) : null;
    const partEarned = (earned || []).filter(g => g.rewardKind === 'part' && g.rewardPart);
    const total = basePrize + bonus + (betResult?.status === 'win' ? betResult.payout : 0);
    return h('div', { class: 'commercial-bill' }, h('div', {}, prize),
      earned?.map(goalText),
      betLine,
      bonus ? h('div', { class: 'bonus-lit' }, '★ ✓ +', money(bonus)) : (!partEarned.length ? h('div', {}, '☆ +', money(0)) : null),
      h('div', {}, SA.Config.text('ui_e009c148d189'), ' +', money(total)));
  }

  // 晋级章按关卡编号取图，大奖赛用独立杯章，和轮次数值、重赛次数无关。
  function medal(number, earned) {
    const icon = h('canvas', { class: 'league-medal px', width: 40, height: 40, 'aria-hidden': 'true' });
    SA.Medals.draw(icon.getContext('2d'), number, earned);
    return icon;
  }

  // 首次过关直接在战报上授章，名次和新材料随章出现，不增加领奖弹窗或等待时间。
  function award(stage, rank, promotion) {
    return h('div', { class: 'report-medal', role: 'status' },
      medal(stage.challenge.number, true),
      h('div', {}, h('b', {}, SA.Config.text('league_round_' + rank), ' · ', stage.name),
        promotion ? h('div', {}, promotion) : null));
  }

  // 颁奖只报本季头衔、累计成绩和实物，升材条件留在车间。
  function tourCup(season, titles) {
    return h('div', { class: 'report-medal report-cup', role: 'status' }, medal('tour', true),
      h('div', {}, h('b', {}, SA.Config.text('league_tour_champion', season)),
        h('div', {}, SA.Config.text('league_tour_titles', titles)),
        h('div', {}, SA.INGOTS.aether.name + ' ×' + SA.RULES.tournament.championAether)));
  }

  // 借用海报上的缺墨印边，每枚章只加一幅 11×11 的单色小版画。
  const momentCuts = {
    recoil: [0x008,0x00c,0x7fe,0x40c,0x408,0x000,0x1dc,0x3fe,0x1fc,0x070,0x078],
    scoop:  [0x040,0x0e0,0x151,0x043,0x047,0x00e,0x01c,0x438,0x270,0x1e0,0x0c0],
    pierce: [0x084,0x294,0x108,0x089,0x002,0x7fc,0x002,0x089,0x108,0x294,0x084],
    clean:  [0x020,0x0f8,0x38e,0x206,0x20a,0x292,0x262,0x104,0x088,0x050,0x020],
  };
  function stampMoment(id) {
    if (!id) return;
    const cut = momentCuts[id];
    if (!cut) return;
    const icon = h('canvas', { width: 11, height: 11, 'aria-hidden': 'true' }), g = icon.getContext('2d');
    g.fillStyle = '#912a17';
    cut.forEach((row, y) => {
      for (let x = 0; x < 11; x++) if (row & (1 << (10 - x))) g.fillRect(x, y, 1, 1);
    });
    const stamp = SA.PX.ui.stamp([icon, SA.Config.text('report_moment_' + id)]);
    stamp.classList.add('report-moment');
    $('#modal .panel-head').append(stamp);
  }

  // 战报和先出现的缴获窗共用一张现场快照，不在领奖时提前露出下轮的海报。
  function appendReportSettings() {
    const openSettings = () => {
      const m = $('#modal');
      pausedReport = { nodes: [...m.childNodes], classes: m.className, dismiss: modalOnClose,
        scroll: m.querySelector('.panel-body').scrollTop };
      settings();
    };
    const settingsTitle = SA.Config.text('home_df3d58c7d84b');
    const canDrawGear = SA.PX?.ui && typeof SA.PX.ui.btn === 'function' && typeof SA.PX.ui.img === 'function'
      && typeof SA.PX.gear === 'function' && SA.PX.RAMP?.brass;
    const settingsBtn = canDrawGear ? SA.PX.ui.btn(null, {
      title: settingsTitle,
      icon: SA.PX.ui.img(SA.PX.gear(6, 8, SA.PX.RAMP.brass, 0.1)),
      onclick: openSettings,
    }) : h('button', { type: 'button', class: 'btn', title: settingsTitle, onclick: openSettings }, '⚙');
    settingsBtn.classList.add('report-settings');
    settingsBtn.setAttribute('aria-label', settingsTitle);
    const head = $('#modal .panel-head');
    if (head && !head.querySelector?.('.report-settings')) head.append(settingsBtn);
  }
  function reportDialog(res, body, actions, cancelLabel, onDismiss, battlefield) {
    dialog(res.draw ? SA.Config.text('ui_53829b1ffb0b') : res.win ? SA.Config.text('ui_c328cf26a3fd') : SA.Config.text('ui_bd5cdcb6f4f6'), body, actions, cancelLabel, onDismiss);
    $('#modal').classList.add('battle-report');
    appendReportSettings();
    stampMoment(res.moment);
    reportField(battlefield);
  }

  function reportField(battlefield) {
    if (!battlefield) return;
    const modal = $('#modal');
    modal.prepend(battlefield);
    // 缴获转战报会在同一帧重新挂入画布，此时保留原监听，不重复注册。
    if (battlefield.className === 'report-battlefield') return;
    battlefield.className = 'report-battlefield';
    battlefield.setAttribute('aria-hidden', 'true');
    const watch = new MutationObserver(() => {
      if (pausedReport?.nodes.includes(battlefield) || (!modal.hidden && modal.contains(battlefield))) return;
      battlefield.remove();
      battlefield.className = '';
      watch.disconnect();
    });
    watch.observe(modal, { attributes: true, attributeFilter: ['hidden'], childList: true });
  }

  // ---------- 战后结算 ----------
  function afterBattle(res, battlefield = null) {
    const d = S();
    // 战役、锦标赛的触屏和桌面共用可滚动战报，重试、改车和维修按钮留在票面下方。
    const tour = res.mode === 'tournament';
    const compactReport = typeof matchMedia === 'function' && (matchMedia('(pointer: fine)').matches ||
      (matchMedia('(pointer: coarse)').matches && (res.mode === 'campaign' || tour)));
    // 商业赛保留单独的奖金明细和赛程入口。
    const reportOnly = compactReport && res.mode === 'campaign' && !!res.win && !res.draw && !res.opts?.commercial && !(res.opts?.qualifier && res.replay);
    // 结算后按实际开放的比赛衔接下一场，失败和复赛始终保留原入口。
    const challenge = res.mode === 'campaign' || res.mode === 'side' || tour;
    // 战报绑定本场真实来源，避免把精英战失利、额外挑战或商业复赛导向下一位冠军对手。
    const match = res.mode === 'campaign' && /^(\d+),(\d+)$/.exec(res.opts?.stageKey || '');
    const played = match ? SA.Camp.stage(+match[1], +match[2]) : null;
    const longRace = !!res.opts?.gauntlet;
    const group = longRace ? res.opts.board : res.opts?.qualifier ? 'qualifier' : res.opts?.commercial ? 'commercial' : res.opts?.honorExtra ? 'elite' : tour ? 'tour' : played ? SA.Camp.category(played.challenge.number) : res.mode === 'side' ? SA.Camp.sideCategory(res.opts?.sideId) : null;
    const finalWin = group === 'camp' && played?.challenge.number === SA.RULES.league.camp.at(-1) && res.win && !res.replay;
    // 教程后续要回车间实装赠品。正式首胜可直接看赛程，夺冠沿用直达锦标赛的按钮。
    const garageOnly = reportOnly && (played?.ci === 0 || finalWin || res.replay);
    // 关闭战报会露出已打开的赛程。补打或重赛时仍定位到本场，不跳到该组另一份邀请。
    const playedKey = tour ? res.opts.round : res.opts?.sideId || res.opts?.stageKey || res.opts?.storyKey;
    const backToBoard = () => {
      if (challenge && (!res.win || res.replay)) SA.Arena.select(playedKey);
    };
    const dismissLabel = hasRepair => garageOnly ? false :
      SA.Config.text(challenge ? 'ui_challenge_fixtures' : hasRepair ? 'ui_99845832ed7f' : 'ui_7c9691192f1b');
    const challengeActions = finish => {
      if (!challenge) return [];
      const retry = !res.win || res.replay && !res.opts.pressure;
      // 实物在结算时已经登记待查看。首胜后突出改车入口，仍由玩家自己选择去向和安装位置。
      const rewards = !retry && received?.length ? received : null;
      const mode = retry ? group : destination;
      const label = tour ? 'league_tour_retry' : retry ? 'ui_challenge_retry' : mode === 'tour' ? 'league_enter_tour'
        : mode === 'camp' && group !== 'camp' ? 'ui_challenge_main' : 'ui_challenge_next';
      const preview = () => {
        const entries = longRace ? SA.S.gauntletEntries(group) : SA.S.arenaEntries(mode);
        if (retry) {
          // 重新取出原场次的正式入口，带上最新战斗序号。
          const same = entries.find(e => e.key === playedKey);
          if (same) { SA.BattleAudio?.deploy?.(res.opts.boss); same.start(longRace ? res.opts.wingman : undefined); return; }
        }
        SA.nav('arena', mode, true);
        SA.Arena.select(follow?.key ?? entries.find(e => e.next)?.key);
      };
      // 补打旧赛失利或复赛后进车间整备，再出战仍面向刚才的对手。直接重试不绕回赛程板。
      const workshop = () => { if (retry) SA.Arena.select(playedKey); SA.nav('garage'); };
      // 战败重试时若有战损，优先自动修理再开战（现金不足则自动引导银行贷款，额度不足也可带伤重试）。
      const autoRepairThen = (launch) => () => {
        const damaged = [];
        SA.V.each(d.vehicle, cell => { if (cell.hp < SA.V.maxHp(cell)) damaged.push(cell); });
        const fixCost = damaged.reduce((sum, cell) => sum + SA.S.repairCost(cell), 0);
        if (!damaged.length || !fixCost) { finish(launch); return; }
        if (SA.S.freeRepairIfBroke(damaged)) {
          smithyRescue(() => finish(launch));
          return;
        }
        if (d.money >= fixCost) {
          SA.S.repairCells(damaged);
          SA.WarAudio?.ui('repair');
          toast(SA.Config.text('ui_6da34172caea', `${damaged.length}`, `${money(fixCost)}`));
          finish(launch);
          return;
        }
        if (d.money + SA.S.loanRoom() >= fixCost) {
          pay({ title: SA.Config.text('arena_a0b0db2e55b8'), amount: fixCost, okLabel: SA.Config.text('arena_a0b0db2e55b8'), confirm: false,
            onPaid: () => { SA.S.repairCells(damaged); SA.WarAudio?.ui('repair'); finish(launch); } });
          return;
        }
        finish(launch);
      };
      const commEntry = group === 'commercial' && !res.win ? SA.S.arenaEntries('commercial').find(e => e.key === playedKey) : null;
      const freeChange = commEntry?.change ? { label: SA.Config.text('league_change'), onClick: () => finish(() => {
        commEntry.change();
        SA.nav('arena', 'commercial', true);
        SA.Arena.select(playedKey);
      }) } : null;
      return [
        SA.Camp.has('garage') ? { label: compactReport ? reportLabel('result_back_garage', SA.Config.text('ui_b9b89cadaed4')) : SA.Config.text('arena_back_garage'), primary: tour ? res.win : !finalWin && !!rewards, focus: tour && res.win, onClick: () => finish(workshop) } : null,
        freeChange,
        // 商业赛输后保留原签：支持免费换对手，直接重试也会自动修理战损。
        longRace ? retry && { label: SA.Config.text(label), onClick: res.opts.pressure ? autoRepairThen(preview) : () => finish(preview) } :
        group === 'commercial' ? retryCommercial && { label: SA.Config.text(label), onClick: autoRepairThen(retryCommercial) } :
        (tour && !retry) || (reportOnly && !finalWin) ? null :
        { label: SA.Config.text(label), primary: finalWin || !rewards, focus: finalWin || !rewards, onClick: retry && !tour ? autoRepairThen(preview) : () => finish(preview) },
      ].filter(Boolean);
    };
    // 过关提示（SA.Story）：记下打的是哪一场、结算前开放了哪些功能，结算弹窗之后由亲戚补一句
    const at = !res.replay ? played : null;
    // 教程首胜从车间衔接装炮教学，夺冠才额外提供锦标赛直达入口。
    const firstReport = reportOnly && at?.ci === 0 && at?.si === 0;
    const feat0 = d.camp.feat.slice(), crownsBefore = SA.Camp.crownWins(), titlesBefore = d.champion;
    const qualifying = group === 'qualifier' && !SA.Camp.qualified();
    // 战后剧情插入点（SA.StoryDev）：按开战时记下的关卡 key，不读胜利推进后的新当前关；写好的段落先演，再是亲戚的提示
    const inserted = (next) => (!longRace && SA.StoryDev && !res.opts?.qualifier && !res.opts?.commercial && !res.opts?.honorExtra ? SA.StoryDev.after({ key: res.opts && res.opts.storyKey, replay: res.replay }, next) : next());
    const story = (next) => longRace ? next() : inserted(() => (SA.Story ? SA.Story.afterBattle({ key: at && `${at.ci},${at.si}`, win: res.win, newFeat: reportOnly ? [] : d.camp.feat.filter(f => !feat0.includes(f)) }, next) : next()));
    const { lines, pre: pending, money0, repairFree, received, basePrize, bonus, earned, retryCommercial, betResult } = SA.S.settleBattle(res, { claimVictoryRepair: reportOnly });
    // 海选与商业赛共用实收明细。海选回顾只有单笔奖金，既不重复发实物也不预告下一场。
    const league = group === 'commercial' || group === 'qualifier';
    const bill = league ? leagueIncome(basePrize, bonus, group === 'qualifier' && res.replay, earned, betResult) : null;
    // 海选首胜把票面留给刚拿到的实物，逐件实伤可单独展开。没有命中时不放空入口。
    let damage = null;
    if (group === 'qualifier' && received?.length && res.dealtParts?.length) {
      const enemy = vehiclePreview(res.opts.enemyVehicle, 3, 'dealt');
      damage = h('details', {
        class: 'report-damage',
        // 展开后才知道图纸的高度。只滚到能看全翻页键的位置，收起时不抢焦点。
        ontoggle: ({ currentTarget: detail }) => { if (detail.open) detail.scrollIntoView({ block: 'nearest' }); },
      }, h('summary', {}, SA.Config.text('loss_dealt')),
        h('div', { class: 'result-plan result-repair with-losses' }, h('div', { class: 'loss-cars' }, enemy), damageReport(res, enemy)));
    }
    const outcome = () => h('div', { class: 'report-outcome' }, heatRecord(res),
      league ? bill : lines.map(line => h('div', {}, line)),
      repairFree && !league ? h('div', {}, SA.Config.text('ui_repair_free_done')) : null);
    const victory = res.win && !res.draw && !res.replay;
    const goal = victory && challenge && (!longRace || group === 'camp') ? raceGoal() : null;
    // 只介绍刚打完这场所衔接的一位可选对手。直接晋级不需要先清空这些比赛。
    const nextNumber = at && victory ? at.challenge.number + 1 : null;
    const optional = nextNumber && SA.Camp.category(nextNumber);
    const invite = optional && optional !== 'camp' && SA.S.arenaEntries(optional).find(e => e.next && e.number === nextNumber);
    // 主线默认继续晋级。主动打可选赛后跟到下一位，打完一组再回当前主赛程。
    const nextSide = victory && res.mode === 'side' && SA.S.arenaEntries(group).find(e => e.next && e.line === SA.Side.find(res.opts.sideId)?.line.id);
    const follow = group !== 'camp' && (invite || nextSide);
    const destination = follow ? follow.mode : goal?.mode || group;
    // 只认本次结算实际增加的冠军次数，不能在新赛季首轮凭上一季的过期回调重授杯章。
    const tourWon = victory && tour && d.champion === titlesBefore + 1;
    const promoted = victory && group === 'camp' && crownsBefore >= 3 && SA.Camp.crownWins() === crownsBefore + 1;
    const promotion = at?.challenge.promotion && at.challenge.promotion <= SA.MAT_MAX && SA.MATS[at.challenge.promotion] && res.win
      ? SA.Config.text('league_promotion', SA.MATS[at.challenge.promotion].name) : null;
    const ribbon = !compactReport ? null : promoted ? award(at, crownsBefore + 1, promotion) :
      tourWon ? tourCup(res.opts.season, d.champion) : null;
    const cleared = qualifying && victory && SA.Camp.qualified();
    const reportSound = () => {
      if (res.draw) return SA.BattleAudio?.report?.(res.opts, 'draw');
      if (!res.win) return;
      if (ribbon) SA.WarAudio?.ui('medal');
      SA.BattleAudio?.report?.(res.opts, tourWon || (promoted && finalWin) ? 'champion'
        : cleared ? 'qualified' : promoted ? 'rank' : 'ledger');
    };
    // 冠军首胜只展示学院邀请函。常驻夺冠提示由赛程黑板根据通关状态展示，普通战报不重复宣告。
    const enLang = SA.I18n?.locale === 'en';
    const campaignClear = finalWin ? h('div', { class: 'report-next campaign-clear royal-invite' },
      h('div', { class: 'royal-invite-crest' }, enLang ? 'ROYAL COLLEGE OF ENGINEERING · LONDON' : '伦敦 · 皇家工程学院'),
      h('div', { class: 'royal-invite-title' }, enLang ? 'Letter of Invitation' : '皇家工程学院邀请函'),
      h('div', { class: 'royal-invite-salute' },
        enLang ? `To Champion Driver · ${d.vehicle.name || '—'}` : `致冠军车手 · ${d.vehicle.name || '—'}`),
      h('p', { class: 'royal-invite-body' },
        enLang
          ? 'In recognition of your championship triumph, the College formally invites you to co-design unrestricted chassis frames.'
          : '鉴你在冠军赛中的卓越表现，学院诚邀你加入车体设计席位，不再受常规车体框限。'),
      h('div', { class: 'royal-invite-unlock' },
        h('span', { class: 'royal-invite-star' }, '★'),
        h('b', {}, enLang ? 'Unlocked: Royal Free Frame' : '已解锁：皇家工程院自由蓝图')),
      h('div', { class: 'royal-invite-next' },
        `${SA.Config.text('campaign_complete_title')} · ${SA.Config.text('campaign_complete_next')}`),
      h('div', { class: 'royal-wax-seal', 'aria-hidden': 'true' },
        h('span', {}, enLang ? 'R.C.E.' : '皇家'))) : null;
    // 缴获和战报核对同一份赛前海报。只提前列出已公示且实际到账的固定奖，保留教程图纸的揭晓。
    const posted = at?.ci > 0 ? at.rewardItems : res.mode === 'side' ? SA.Side.find(res.opts.sideId)?.ep.rewardItems : null;
    const announced = item => !item.salvage && (group === 'qualifier' || posted?.some(gift =>
      gift.id === item.id && gift.key === item.key && gift.mt === item.mt));
    let presented = false;
    const pre = pending.filter(p => !reportOnly || p.kind === 'salvage').map(p => p.kind === 'salvage'
      ? (next) => {
        const shown = SA.CampUI.salvageDialog(p.survivors, next, received, compactReport, received?.filter(announced), [ribbon]);
        if (!shown || !compactReport) return;
        reportField(battlefield);
        if (ribbon) { presented = true; reportSound(); }
      } : (next) => SA.CampUI.unlockDialog(p.unlock, next));
    // 击败大奖赛终局 Boss 赢得总冠军时，先播放山呼海啸的夺冠举杯大结局与华丽通关视觉奖励，再无缝衔接自由畅玩与结算。
    if (finalWin && SA.VictoryFinale?.play) {
      pre.unshift((next) => SA.VictoryFinale.play(next));
    }
    // 重打不再发放实物。商业赛胜负都可在明细下复盘伤害。
    if (res.replay) {
      SA.nav('arena', group, true);
      reportSound();
      if (received?.length) SA.Editor?.noteRewards?.(received);
      if (compactReport) {
        const details = !res.win || longRace || league || bonus || received?.length
          ? [outcome(), received?.length ? giftGallery(received, false, () => true) : null, resultArt(null, res)].filter(Boolean)
          : lines.map(line => h('div', { class: 'report-money' }, line));
        reportDialog(res, [reportStats(res, true), ...details], challengeActions(next => { refresh(); inserted(next); }), dismissLabel(), () => { refresh(); inserted(reportOnly ? () => SA.nav('garage') : backToBoard); }, battlefield);
        return;
      }
      dialog(res.draw ? SA.Config.text("ui_ca6350e432ac") : res.win ? SA.Config.text("ui_8c5653c2e9ca") : SA.Config.text("ui_7841c5ca8f04"), [
        heatRecord(res),
        reportStats(res, false),
        league ? bill : lines.map(line => h('div', { class: 'warn' }, line)),
        repairFree && !league ? h('div', { class: 'warn repair-free-note', style: 'border-left-color:var(--brass2)' }, SA.Config.text('ui_repair_free_done')) : null,
        feedbackRow(res.humanId),
        resultArt(null, res),
      ], challengeActions(next => { refresh(); inserted(next); }), dismissLabel(), () => { refresh(); inserted(backToBoard); });
      appendReportSettings();
      return;
    }
    SA.nav('arena', destination, true);
    if (follow) SA.Arena.select(follow.key);
    // 受损就直接给出修理入口，不让玩家自己找
    const summary = () => {
      // 若已在缴获窗授章，战报保留同一枚奖章，不重放音效和落章动画。
      if (presented) ribbon.classList.add('settled');
      else reportSound();
      // 手选缴获确认后才知道完整清单。先修车、关闭结算窗也保留下一次车间的高亮。
      if (challenge && res.win && received?.length) SA.Editor?.noteRewards(received);
      const hurt = [];
      SA.V.each(d.vehicle, (cell) => { if (cell.hp < SA.V.maxHp(cell)) hurt.push(cell); });
      // 通用战报保留手动领取免修。战役和锦标赛败平、支线不带回本场损伤，付费按钮只处理出战前的旧伤。
      const freeRepair = !repairFree && res.mode === 'campaign' && res.win && !res.draw && res.opts?.victoryRepairFree === true;
      const cost = freeRepair ? 0 : hurt.reduce((a, c) => a + SA.S.repairCost(c), 0);
      const repairLabel = freeRepair ? SA.Config.text('ui_cf2f1a6510a9') :
        SA.Config.text(res.mode === 'side' || (challenge && !res.win && !league) ? 'result_prior_repair' : 'arena_218d949df8a3', money(cost));
      const fixAll = () => {
        SA.S.repairCells(hurt);
        SA.WarAudio?.ui('repair');
        toast(freeRepair ? SA.Config.text("ui_54a224778a07", `${hurt.length}`) : SA.Config.text("ui_6da34172caea", `${hurt.length}`, `${money(cost)}`));
      };
      const paidRepair = done => {
        if (SA.S.freeRepairIfBroke(hurt)) {
          smithyRescue(done);
          return;
        }
        pay({ title: SA.Config.text('arena_a0b0db2e55b8'), amount: cost, okLabel: SA.Config.text('arena_a0b0db2e55b8'), confirm: false,
          onPaid: () => { fixAll(); done(); } });
      };
      // 结算后保留剧情提示；去车间或下一场由玩家按钮决定，不强制启动教学。
      const after = () => { refresh(); story(backToBoard); };
      const gain = d.money - money0, net = gain - cost;
      if (compactReport) {
        const finish = next => { refresh(); story(next); };
        const dismiss = garageOnly ? () => finish(() => SA.nav('garage')) : after;
        reportDialog(res, [
          ribbon,
          reportStats(res, true),
          !res.win ? outcome() : league ? bill : gain ? h('div', { class: 'report-money' }, h('span', {}, reportLabel('result_victory_income', SA.Config.text('arena_f7bb3f29fe85'))), h('b', {}, `${gain > 0 ? '+' : '−'}${money(Math.abs(gain))}`)) : null,
          reportOnly && repairFree && !res.opts?.repairFree ? h('div', { class: 'report-repair' }, SA.Config.text('ui_repair_free_done')) : null,
          // 只报价，实际修复仍由玩家在车间或出战板确认。免修和无损时不占用票面。
          reportOnly && cost ? h('div', { class: 'report-repair' }, SA.Config.text('result_repair_quote', money(cost))) : null,
          !promoted && promotion ? h('div', { class: 'warn' }, promotion) : null,
          campaignClear,
          // 同场入库的实物在同一张图纸上并排展示。教程仍保留逐件揭晓。
          (() => {
            const isMob = typeof matchMedia === 'function' && matchMedia('(max-width: 720px), (pointer: coarse)').matches;
            const en = SA.I18n?.locale === 'en';
            const art = received?.length ? giftGallery(received, reportOnly && at?.ci > 0, announced) : challenge ? resultArt(received, res) : null;
            if (isMob && art && !received?.length && art.classList?.contains('with-losses')) {
              return h('details', { class: 'm-report-fold' },
                h('summary', {}, en ? '▸ Damage & Loss Recap' : '▸ 战损与伤害复盘'),
                art);
            }
            return art;
          })(),
          damage,
          (() => {
            if (reportOnly || repairFree || !hurt.length) return null;
            const box = h('div', { class: 'rp-sum' }, repairList(hurt, 5, freeRepair));
            const isMob = typeof matchMedia === 'function' && matchMedia('(max-width: 720px), (pointer: coarse)').matches;
            if (!isMob) return box;
            const en = SA.I18n?.locale === 'en';
            return h('details', { class: 'm-report-fold' },
              h('summary', {}, en ? `▸ Repair Details (${hurt.length})` : `▸ 修理明细（${hurt.length} 件受损）`),
              box);
          })(),
        ], [
          !reportOnly && !repairFree && hurt.length ? { label: repairLabel, primary: !challenge || (res.win && !tour), onClick: () => freeRepair ? (fixAll(), dismiss()) : paidRepair(dismiss) } : null,
          !challenge && !repairFree && hurt.length && SA.Camp.has('garage') ? { label: SA.Config.text('ui_b9b89cadaed4'), onClick: () => finish(() => SA.nav('garage')) } : null,
          ...challengeActions(finish),
        ].filter(Boolean), dismissLabel(!repairFree && hurt.length), dismiss, battlefield);
      } else reportDialog(res, [
        heatRecord(res),
        reportStats(res, false),
        campaignClear,
        league ? bill : lines.map(l => h('div', { class: 'warn', style: 'border-left-color:var(--brass2)' }, l)),
        repairFree && !league ? h('div', { class: 'warn repair-free-note', style: 'border-left-color:var(--brass2)' }, SA.Config.text('ui_repair_free_done')) : null,
        !repairFree && hurt.length ? h('div', { class: 'rp-sum' },
          h('div', { class: 'rp-head' }, h('b', {}, SA.Config.text("ui_2837356f3ad9", `${freeRepair ? SA.Config.text("ui_b41b7071ad0a") : SA.Config.text("ui_18a30ed66d7a")}`, `${hurt.length}`)), freeRepair ? h('span', { class: 'muted' }, SA.Config.text("ui_19790ec76561")) : null),
          repairList(hurt, 5, freeRepair),
          gain > 0 || freeRepair ? h('div', { class: `rp-net ${net < 0 ? 'bad' : ''}` },
            SA.Config.text("ui_a491f0181535", `${money(gain)}`, `${freeRepair ? SA.Config.text("ui_649a0fc7237e") : money(cost)}`), h('b', {}, `${net < 0 ? SA.Config.text("ui_1ccb728430fa") : SA.Config.text("ui_75fb0e9d94fa")} ${money(Math.abs(net))}`)) : null) : null,
        feedbackRow(res.humanId),
        // 页面配置以原有子节点序号为准，图纸放在最后，避免改变作者在各语言中指定的显示范围。
        challenge ? resultArt(received, res) : null,
        damage,
      ], [
        !repairFree && hurt.length ? { label: repairLabel, primary: !challenge || (res.win && !tour), onClick: () => freeRepair ? (fixAll(), after()) : paidRepair(after) } : null,
        !challenge && !repairFree && hurt.length && SA.Camp.has('garage') ? { label: SA.Config.text("ui_b9b89cadaed4"), onClick: () => { SA.nav('garage'); story(() => {}); } } : null,
        ...challengeActions(next => { refresh(); story(next); }),
      ].filter(Boolean), dismissLabel(!repairFree && hurt.length), after, battlefield);
      SA.Guide?.afterResult?.({ firstReport, received });
    };
    const run = (i) => (i < pre.length ? pre[i](() => run(i + 1)) : summary());
    run(0);
  }

  // ---------- 修理费呈现（W2，49eb83a:docs/campaign-direction.md §5）----------
  // 修理费比例（SA.repairRate，astra 定）分四档给玩家看：越精密越贵。"修满" = 这一件（含材料和改装）从报废修到满耐久的钱
  const RP_LABELS = [SA.Config.text("ui_303a288691f8"), SA.Config.text("ui_91e25f4ddc6f"), SA.Config.text("ui_1f13c5c40e9e"), SA.Config.text("ui_a1d6ce790593")];
  const RP_TIERS = [...SA.RULES.economy.repairTierLimits, Infinity].map((limit, i) => [limit, RP_LABELS[i]]);
  function repairTier(id) {
    const rate = SA.repairRate(id), i = RP_TIERS.findIndex(([x]) => rate <= x + 1e-9);
    return { n: i + 1, name: RP_TIERS[i][1], rate };
  }
  const repairFull = (cell) => Math.max(1, Math.ceil(SA.buildCost(cell) * SA.repairRate(cell.id)));
  // 四格小扳手刻度：亮几格 = 第几档
  function repairPips(id, label) {
    const t = repairTier(id);
    return h('span', { class: `rp rp-${t.n}`, title: SA.Config.text("ui_3008085a1b75", `${t.name}`, `${Math.round(t.rate * 100)}`) },
      label ? h('em', {}, label) : null, h('i'), h('i'), h('i'), h('i'));
  }
  function repairChip(cell) {
    const t = repairTier(cell.id);
    return h('span', { class: `chip rp-chip rp-${t.n}`, title: SA.Config.text("ui_2a06cb87199b", `${t.name}`, `${money(SA.buildCost(cell))}`, `${Math.round(t.rate * 100)}`) },
      SA.Config.text("ui_93a9d219e6a7", `${money(repairFull(cell))}`, `${t.name}`));
  }
  // 修理清单：按花费从高到低，最贵的几件单独列出，条的长短 = 占总修理费的比例
  function repairList(cells, top = 5, free = false) {
    const rows = cells.map(c => ({ c, cost: SA.S.repairCost(c) })).filter(r => r.cost > 0).sort((a, b) => b.cost - a.cost);
    const total = rows.reduce((a, r) => a + r.cost, 0), rest = rows.slice(top);
    const row = ({ c, cost }) => {
      const max = SA.V.maxHp(c), lost = c.hp <= 0 ? SA.Config.text("ui_d392529f3b02") : SA.Config.text("ui_24612fe74a25", `${Math.round((1 - c.hp / max) * 100)}`), t = repairTier(c.id);
      const pic = SA.SPR.moduleCanvas(c.id, 0.5, c.mt); pic.classList.add('px');
      return h('div', { class: `rp-row rp-${t.n}`, style: `--f:${(cost / Math.max(1, total) * 100).toFixed(1)}%` },
        h('span', { class: 'pic' }, pic), h('span', { class: 'nm' }, SA.MODULES[c.id].name, ' ', SA.CampUI.matChip(c.mt || 1)),
        h('span', { class: `lost ${c.hp <= 0 ? 'dead' : ''}` }, lost), repairPips(c.id), h('b', {}, free ? SA.Config.text("ui_649a0fc7237e") : money(cost)));
    };
    return h('div', { class: 'rp-list' }, rows.slice(0, top).map(row),
      rest.length ? h('div', { class: 'rp-row more' }, h('span', { class: 'nm' }, SA.Config.text("ui_327b3c268175", `${rest.length}`)), h('b', {}, free ? SA.Config.text("ui_649a0fc7237e") : money(rest.reduce((a, r) => a + r.cost, 0)))) : null,
      rows.length > 1 ? h('div', { class: 'rp-row total' }, h('span', { class: 'nm' }, SA.Config.text("ui_e009c148d189")), h('b', {}, free ? SA.Config.text("ui_649a0fc7237e") : money(total))) : null);
  }
  // 一行文字版（按钮的鼠标提示用）
  const repairBrief = (cells) => cells.map(c => [c, SA.S.repairCost(c)]).sort((a, b) => b[1] - a[1]).slice(0, 4)
    .map(([c, k]) => `${SA.MODULES[c.id].name} ${money(k)}`).join('\n');

  // ---------- 新属性（V4）：储能、省水、不耗水散热、牵引、穿深 / 装甲厚度 ----------
  const f1 = (x) => (Math.round(x * 10) / 10).toString();
  // 弹开概率（和战斗里同一个公式，SA.Battle.ricochetChance）
  const bounce = (armor, w, id) => (SA.Battle && SA.Battle.ricochetChance ? SA.Battle.ricochetChance(armor, w, id) : 0);
  const ARMOR_REF = ['plate', 'armor', 'bucket', 'armor_heavy', 'slope_armor', 'buffer_armor'];
  const PEN_REF = ['mg', 'side_cannon', 'cannon_s', 'cannon_m', 'rocket_rack', 'mortar', 'cannon', 'cannon_heavy', 'cannon_giant', 'siege_cannon', 'scatter_gun'];
  function bounceCell(ch) {
    const k = ch <= 0 ? 0 : ch < 0.3 ? 1 : ch < 0.55 ? 2 : 3;
    return h('td', { class: `pen pen-${k}`, title: ch <= 0 ? SA.Config.text("ui_a95b5b403044") : SA.Config.text("ui_a666a150add1", `${Math.round(ch * 100)}`) },
      ch <= 0 ? SA.Config.text("ui_9fdbcf447095") : `${Math.round(ch * 100)}%`);
  }
  // 穿深对照表：武器 → 各种装甲 × 各级材料；装甲 → 常见武器 × 这块装甲的各级材料
  function penTable(id, maxMt = SA.MAT_MAX) {
    const m = SA.MODULES[id], mats = SA.MATS.slice(1, Math.max(1, maxMt) + 1);
    const head = h('tr', {}, h('th', {}, ''), mats.map((mt) => h('th', { title: mt.rank ? `${mt.rank} · ${mt.name}` : mt.name }, h('i', { class: 'mat-dot', style: `background:${mt.chip}` }), mt.name)));
    if (m.dmg) {
      if (!m.penetration || m.penetration >= 99) return h('div', { class: 'pen-note' }, SA.Config.text("ui_c5dbdcb6aef6"));
      return h('div', { class: 'pen-wrap' },
        h('div', { class: 'pen-cap' }, SA.Config.text("ui_da9309ffd798", `${m.penetration}`, `${m.ricochet ? SA.Config.text("ui_b7d5880e54ca", `${Math.round(m.ricochet * 100)}`) : ''}`)),
        h('table', { class: 'pen-tab' }, head, ARMOR_REF.map(a => h('tr', {}, h('th', {}, SA.MODULES[a].name),
          mats.map((mt, i) => bounceCell(bounce(SA.mod(a, i + 1).armor, m, a)))))));
    }
    if (m.armor) {
      return h('div', { class: 'pen-wrap' },
        h('div', { class: 'pen-cap' }, SA.Config.text("ui_3945240b5d26", `${mats.map((mt, i) => f1(SA.mod(id, i + 1).armor)).join(' / ')}`)),
        h('table', { class: 'pen-tab' }, head, PEN_REF.map(w => h('tr', {}, h('th', {}, `${SA.MODULES[w].name} ${SA.MODULES[w].penetration}`),
          mats.map((mt, i) => bounceCell(bounce(SA.mod(id, i + 1).armor, SA.MODULES[w], id)))))));
    }
    return null;
  }
  // 把一件模块临时放进车的空位，算出装上前后的整车属性（只用来预览，不管摆放规则）
  const secs = (t) => (t === Infinity ? SA.Config.text("ui_d2e2fca06f76") : SA.Config.text("ui_2120a43f4ebd", `${Math.round(t)}`));
  // 新属性模块的说明 + 装上后的变化（车间右侧选中行展开）
  function newAttrInfo(id, mt, v) {
    const m = SA.mod(id, mt), out = [];
    if (m.store) out.push([SA.Config.text("ui_017f1d8e6c7b"), SA.Config.text("ui_ad45cf325b05", `${SA.Phys.fmtStore(m.store)}`, `${SA.Phys.fmtPower(SA.K.BATTLE.STORE_RELEASE_PER_SEC)}`)]);
    if (m.waterSave) out.push([SA.Config.text("ui_78401a6c4264"), SA.Config.text("ui_cb6f445d1eda", `${m.waterSave}`, `${SA.K.WATER_SAVE_MIN}`)]);
    if (m.dryCool) out.push([SA.Config.text("ui_6154cf8de0a5"), SA.Config.text("ui_7c55c2e5ac59", `${SA.Phys.fmtHeatRate(m.dryCool)}`)]);
    if (m.tether) out.push([SA.Config.text("editor_c83dfc2b7d1f"), SA.Config.text("ui_235a3c43442d", `${m.tether}`, `${Math.round(SA.K.RAM_SELF * 100)}`, `${Math.round(SA.K.RAM_TETHER_SELF * 100)}`)]);
    if (!out.length) return null;
    const a = v && SA.V.stats(v), b = v && SA.V.statsWith(v, id, mt);
    const diff = [];
    if (a && b) {
      if ((m.store || m.waterSave || m.dryCool) && a.overheat !== b.overheat) diff.push(SA.Config.text("ui_5ad9feecc59e", `${secs(a.overheat)}`, `${secs(b.overheat)}`));
      if (m.store) diff.push(SA.Config.text("ui_d95999a4b86c", `${SA.Phys.fmtStore(a.store)}`, `${SA.Phys.fmtStore(b.store)}`));
      if (m.waterSave) diff.push(SA.Config.text("ui_ae4b48a0af31", `${f1(a.waterSave)}`, `${f1(b.waterSave)}`));
      if (m.dryCool) diff.push(SA.Config.text("ui_3bb44f1f99f9", `${SA.Phys.fmtHeatRate(a.dryCool)}`, `${SA.Phys.fmtHeatRate(b.dryCool)}`));
      diff.push(SA.Config.text("ui_5160c44c2fd9", `${a.rating}`, `${b.rating}`), SA.Config.text("ui_df8e9f5e17c8", `${SA.tons(a.weight)}`, `${SA.tons(b.weight)}`));
    }
    return h('div', { class: 'na-wrap' },
      out.map(([k, t]) => h('div', { class: 'na-row' }, h('b', { class: `na-tag na-${k}` }, k), h('span', {}, t))),
      diff.length ? h('div', { class: 'na-diff' }, h('span', { class: 'muted' }, SA.Config.text("ui_35b82e4563ef")), diff.map(x => h('span', {}, x))) : null);
  }

  // ---------- 唯一件（K5）：金色星标徽章。规则只看 SA.isUnique / SA.uniqueRule，不在界面里写死哪几件 ----------
  function uniqueBadge(id, opts = {}) {
    if (!SA.isUnique(id)) return null;
    const r = SA.uniqueRule(id), mt = r && r.mt ? SA.MATS[r.mt] : null;
    return h('span', { class: `chip uniq ${opts.big ? 'big' : ''}`, title: SA.Config.text("ui_35dcb25b8be7", `${mt ? SA.Config.text("ui_a05866272c7b", `${mt.name}`) : ''}`, `${r && r.once ? SA.Config.text("ui_d631e71b71f0") : ''}`) }, SA.Config.text("camp_ui_b98b7fd2b55b"));
  }

  // ---------- 战后一键评价（49eb83a:docs/evolve-plan.md §11，数据由 SA.HUMAN_BATTLES 记录）----------
  // 三个按钮，点一下就记下，可以改选；记录失败（隐私模式等）就不显示
  const FEEL = [[SA.Config.text("battle_21c3183d825b"), 'fun'], [SA.Config.text("battle_43932aa17701"), 'dull'], [SA.Config.text("battle_c42008a148a6"), 'unfair']];
  function feedbackRow(id) {
    if (!id || !SA.HUMAN_BATTLES || !SA.HUMAN_BATTLES.feedback) return null;
    const row = h('div', { class: 'feel' }, h('span', { class: 'muted' }, SA.Config.text("ui_1932c5f37881")));
    const btns = FEEL.map(([v, k]) => h('button', { class: `btn small feel-${k}`, onclick: () => {
      if (!SA.HUMAN_BATTLES.feedback(id, v)) { toast(SA.Config.text("ui_5ff91251386d")); return; }
      for (const b of btns) b.classList.toggle('on', b === btns[FEEL.findIndex(x => x[0] === v)]);
      row.querySelector('.feel-thanks').textContent = SA.Config.text("ui_8f045d788c02");
    } }, v));
    row.append(...btns, h('span', { class: 'feel-thanks muted' }));
    return row;
  }

  // 破产铁匠免费修车兜底小卡：严格按 dialog(title, body, actions, cancelLabel, onDismiss) 位置参数调用，确保回调 100% 触发且不卡死
  function smithyRescue(onDone) {
    const quote = SA.Config.text('ui_smithy_free_repair');
    SA.WarAudio?.ui('repair');
    let called = false;
    const finish = () => { if (called) return; called = true; onDone?.(); };
    dialog(
      SA.Config.text('ui_smithy_title'),
      h('div', { class: 'smithy-rescue-box' },
        h('div', { class: 'smithy-rescue-lead' },
          h('span', { class: 'smithy-anvil', 'aria-hidden': 'true' }, '⚒'),
          h('span', {}, SA.Config.text('ui_smithy_lead'))),
        h('blockquote', { class: 'smithy-rescue-quote' }, `“${quote}”`)),
      [{ label: SA.Config.text('ui_smithy_thanks'), primary: true, onClick: finish }],
      false,
      finish
    );
  }

  return { toast, openModal, closeModal, hideModal, dialog, smithyRescue, pay, tourRound, raceGoal, medal, topbar, settings, catModeOn, setCatMode, sponsorPaintOn, setSponsorPaint, sponsorPaintLevel, controls, heatMeter, reloadTip, powerReading, loadReading, loadTip, pxStats, refresh, openBank, statBars, statLine, vehiclePreview, afterBattle, money,
    performanceTip, repairTier, repairFull, repairPips, repairChip, repairList, repairBrief, penTable, newAttrInfo, statsWith: SA.V.statsWith, uniqueBadge, feedbackRow, stampMoment };
})();
