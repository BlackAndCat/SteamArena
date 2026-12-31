// 车间：改装台、商店、修理和个人蓝图，全在这一页（主体层 / 侧挂层，像素 / 图纸视图）。
// 桌面把部件详情放在左侧，触屏保留操作栏。右键优先取消选择，空手时才拆下指针下的模块。
// 工具栏可直接保存布局或切换到个人蓝图，支持导入与导出分享码。
// 车上的模块可以拖动（空格 = 移动，有模块 = 对调），拖出车外放回库存。
// 改装台上允许悬空、乱放；只有出战时才要求所有模块都连到底盘（SA.V.issues）。
window.SA = window.SA || {};

SA.Editor = (() => {
  const h = SA.h, K = SA.K, M = SA.MODULES, P = SA.PAL;
  const isEn = () => SA.I18n?.locale === 'en';
  const PADX = SA.SPR.PADX, C = K.CELL;
  const W = K.COLS * C + PADX * 2, H = K.ROWS * C + 12;
  const DRAG_PX = 6;
  // 蓝图缩放（2026-09-30 用户：缩小会露出一大片不像蓝图的底色、缩放发糊）：
  // 只用整数倍 1 / 2 / 3（画布只有 W×H 个像素，小数倍一重采样就糊、缩小就丢像素），最小 1 倍；关掉平滑、平移取整。
  // 蓝图纸比画布左右各宽 MX，平移（拖动 / 缩放锚点 / 打开时让车居中）始终夹在纸的范围里，永远看不到纸外面。
  const ZOOMS = [1, 2, 3], MX = 5 * C;
  // sel：准备连续放置的库存 / 商店键（id 或 id@材料，见 SA.invKey）；pick：车上选中的格子 { layer, r, c }
  // dock：底部操作栏显示「模块」还是「蓝图库」；bp：展开管理操作的个人蓝图序号
  const st = { layer: 'body', sel: null, pick: null, hover: null, stats: null, tab: 'all', plateOpen: null, press: null, drag: null, msg: null, noClick: false,
    dock: 'mods', bp: null, shop: false, cat: loadCat(), tradeAbove: false, zoom: 1, panX: 0, panY: 0,
    // up：升级材质模式（点模块逐件升级）；shift：Shift 是否按着（模式里预览全部升级）；flash：刚升级的模块闪一下金光
    up: false, shift: false, flash: null,
    // weaponOrderOpen：展开武器默认顺序拖动条；weaponOrderHover：条上悬停/拖拽中的武器 id；weaponDrag：拖拽状态
    weaponOrderOpen: false, weaponOrderHover: null, weaponDrag: null };
  // 商店分组的折叠状态记在本机
  // 模块清单的纸页签：一次只看一类（界面重建 v3，替换原来的折叠条）；记住上次看的是哪一类
  function loadCat() { try { const v = localStorage.getItem('steam_arena_cat_v1') || 'all'; return v === 'hulls' ? 'all' : v; } catch (e) { return 'all'; } }
  // 关卡车工作台共用编辑器，但其分类选择不写入普通游戏车间的偏好。
  const stageWorkbench = () => !!document.querySelector('#assembly-screen > #screen');
  function saveCat() { if (stageWorkbench()) return; try { localStorage.setItem('steam_arena_cat_v1', st.cat || ''); } catch (e) { /* ignore */ } }
  let cv, g, stage, tipEl, partPopEl, hullTagEl, gunTagsEl, hullModalEl, licCrestEl, helpEl, weaponBarEl, upCursor, viewEl, ctxEl, toolsEl, invEl, dockTabsEl, dockEl, tabsEl, plateEl, ghost, ro, frame = null, sheetEl = null, leverEl = null, exitsEl = null, repairEl = null;
  // 画布坐标缓存由 fit() 失效，拖拽期间按短时限刷新，避免每个 pointermove 都触发布局读取。
  let cachedRect = null, rectAt = 0;
  // 横屏只搬动既有节点，保留按钮、拖拽事件与选件状态；方向监听在模块初始化时仅注册一次。
  const landscapeQuery = matchMedia('(orientation: landscape) and (max-width: 1100px)');
  const compactQuery = matchMedia('(max-width: 1100px), (pointer: coarse)');
  const narrowTools = matchMedia('(max-width: 1580px)');
  let editorEl, mainEl, catalogEl, orderEl, landscapeEl, landscapeScrollEl, paneSlotEl, landscapeExitEl, paneButtons, landscapePane = 'parts';
  let leftTabBtn, rightTabBtn, drawerBackdrop;
  const mobileDrawerMode = () => !stageWorkbench() && !st.desktop && compactQuery.matches;
  const touchPoints = new Map();
  let touchView = null, touchBlocked = false;
  // 两倍时默认对齐蓝图底边，手机可向上浏览车顶。绘制、命中和浮层共用同一原点。
  const panRangeY = () => K.ROWS * C * (st.zoom - 1) - (cv.height - H);
  const viewY = () => st.panY - panRangeY();
  const clampPanY = y => Math.round(Math.max(0, Math.min(panRangeY(), y)));
  function setDrawer(side) {
    st.drawer = side === 'left' || side === 'right' ? side : null;
    syncDrawerUI();
  }
  function syncDrawerUI() {
    if (!editorEl?.isConnected) return;
    const on = mobileDrawerMode();
    editorEl.classList.toggle('mobile-drawers', on);
    if (!on) {
      editorEl.classList.remove('drawer-left-open', 'drawer-right-open');
      if (leftTabBtn) leftTabBtn.hidden = true;
      if (rightTabBtn) rightTabBtn.hidden = true;
      if (drawerBackdrop) drawerBackdrop.hidden = true;
      return;
    }
    const leftOpen = !st.dragDrawer && st.drawer === 'left', rightOpen = !st.dragDrawer && st.drawer === 'right';
    editorEl.classList.toggle('drawer-left-open', leftOpen);
    editorEl.classList.toggle('drawer-right-open', rightOpen);
    const en = isEn();
    if (leftTabBtn) {
      leftTabBtn.hidden = false;
      leftTabBtn.setAttribute('aria-expanded', String(leftOpen));
      leftTabBtn.classList.toggle('open', leftOpen);
      leftTabBtn.classList.toggle('alert', !!(st.stats?.issues?.length));
      const ar = leftTabBtn.querySelector('.ed-arrow'), lb = leftTabBtn.querySelector('.ed-tab-lb');
      if (ar) ar.textContent = leftOpen ? '◀' : '▶';
      if (lb) lb.textContent = en ? 'Stats' : '车况';
    }
    if (rightTabBtn) {
      rightTabBtn.hidden = false;
      rightTabBtn.setAttribute('aria-expanded', String(rightOpen));
      rightTabBtn.classList.toggle('open', rightOpen);
      rightTabBtn.classList.toggle('fresh', !!(st.rewards?.size));
      const ar = rightTabBtn.querySelector('.ed-arrow'), lb = rightTabBtn.querySelector('.ed-tab-lb');
      if (ar) ar.textContent = rightOpen ? '▶' : '◀';
      if (lb) lb.textContent = st.dock === 'bps' ? (en ? 'Plans' : '蓝图') : (en ? 'Parts' : '零件');
    }
    if (drawerBackdrop) drawerBackdrop.hidden = !(leftOpen || rightOpen);
  }
  landscapeQuery.addEventListener('change', syncLandscape);
  // 物理转屏和游戏内翻转都会改变格子位置，旧的触点只能取消，不能在新坐标上落件。
  matchMedia('(orientation: landscape)').addEventListener('change', interruptGestures);
  window.addEventListener('sa-shell-rotate', interruptGestures);
  // 窗口跨过窄屏断点时同步切换桌面/紧凑工单布局，避免高大桌面铭牌塞进矮顶栏裁掉载重条。
  function syncViewportLayout() {
    if (!editorEl?.isConnected) return;
    const nextDesktop = !stageWorkbench() && matchMedia('(pointer: fine)').matches && !compactQuery.matches;
    if (st.desktop !== nextDesktop) {
      interruptGestures();
      st.desktop = nextDesktop;
      // 桌面首装引导依赖常驻清单，切换成抽屉时释放原来的限定位置，保留已装实物。
      if (!st.desktop && st.first) {
        SA.Guide?.clear?.();
        st.first = false;
        st.armor = st.anchor = null;
        editorEl.classList.remove('first-workshop');
      }
      editorEl.classList.toggle('desktop-workshop', st.desktop);
      syncLandscape();
      renderAll();
      fit();
      return;
    } else {
      syncDrawerUI();
    }
    if (viewEl?.isConnected) renderView();
  }
  compactQuery.addEventListener('change', syncViewportLayout);
  narrowTools.addEventListener('change', () => { if (viewEl?.isConnected) renderView(); });
  // 工具页工单共用本轮性能单诊断，避免重复计算；普通车间始终为 null。
  let sheetDiagnosis = null;

  // 副本只供本次车间操作，持久化时剥离未付款件；其他页面始终读取真实资产。
  const rawState = SA.S;
  const copy = value => JSON.parse(JSON.stringify(value));
  const d = () => st.draft || rawState.d;
  const S = new Proxy(rawState, { get(target, key) {
    if (key === 'd') return d();
    if (key === 'save') return () => { publishDraft(); return rawState.save(); };
    const value = target[key];
    return typeof value !== 'function' ? value : (...args) => st.draft
      ? rawState.withWorkshopDraft(st.draft, () => value(...args)) : value(...args);
  } });
  const trials = () => {
    const list = [];
    if (st.draft) SA.V.each(veh(), (cell, r, c, layer) => { if (cell.workshopTrial) list.push({ cell, r, c, layer }); });
    return list;
  };
  const realAssets = () => JSON.stringify([rawState.d.vehicle, rawState.d.inv, rawState.d.stockCells, rawState.d.money, rawState.d.debt]);
  function publishDraft() {
    if (!st.draft) return;
    const clean = SA.V.clone(veh());
    SA.V.each(clean, (cell, r, c, layer) => { if (cell.workshopTrial) clean[layer][r][c] = null; });
    Object.assign(rawState.d.vehicle, clean);
    if (!st.draft.supplies) delete rawState.d.supplies;
    for (const key of ['inv', 'stockCells', 'money', 'ingots']) rawState.d[key] = copy(st.draft[key]);
  }
  function beginDraft() {
    if (st.draft) return;
    st.draft = copy(rawState.d);
    // 原历史绑定真实存档；副本历史在每次调用时恢复相同的规则上下文。
    const history = S.workshopHistory();
    st.history = Object.fromEntries(Object.entries(history).map(([key, fn]) => [key, (...args) => rawState.withWorkshopDraft(st.draft, () => fn(...args))]));
  }
  function syncWallet() {
    if (!st.draft) return;
    st.draft.money = rawState.d.money;
    st.draft.debt = rawState.d.debt;
  }
  function pay(options) {
    const onPaid = options.onPaid;
    SA.UI.pay({ ...options, onPaid: () => {
      syncWallet();
      onPaid();
    } });
  }
  const veh = () => d().vehicle;
  const money = (n) => SA.UI.money(n);
  const partPrice = id => money(SA.buyPrice(id));
  const buyLabel = id => SA.Config.text('editor_e328d285d23a', partPrice(id));
  const hurt = (cell) => cell && cell.hp > 0 && cell.hp < SA.V.maxHp(cell);
  const where = (r, c) => SA.Config.text("editor_817a33140466", `${K.ROWS - r}`, `${c + 1}`);   // 子格坐标，从地面往上数
  // 存档仍按模块和材料计数。界面在原键后加专属身份，同材料的普通件与不同底盘可分别选择。
  const kid = (k) => SA.parseKey(k.split('#')[0]).id, kmt = (k) => SA.parseKey(k.split('#')[0]).mt;
  const stockIdentity = key => key.split('#')[1] || SA.uniqueRule(kid(key))?.key || null;
  const stockKey = cell => {
    const base = SA.invKey(cell.id, cell.mt || 1), rule = SA.uniqueRule(cell);
    return rule && rule.key !== cell.id ? base + '#' + rule.key : base;
  };
  // 每次刷新清单从真实库存拆出专属件，不在存档中维护第二套数量。
  function stockList() {
    const counts = { ...d().inv }, variants = new Map();
    for (const cell of d().stockCells) {
      const key = stockKey(cell), base = SA.invKey(cell.id, cell.mt || 1);
      if (key === base) continue;
      counts[base]--;
      counts[key] = (counts[key] || 0) + 1;
      if (!variants.has(base)) variants.set(base, []);
      variants.get(base).push(key);
    }
    return { counts, variants };
  }
  const has = (f) => SA.Camp.has(f);
  // 教学只跟前三场教程赛走，选打精英与商业赛都不增加教学阶段。
  const lessonStage = () => SA.Camp.crownWins();
  // 序战的四件实物只有一套。用实际锚点恢复进度，刷新中途存档也不重复领取。
  const starterOrder = ['track', 'boiler_s', 'helmet', 'mg_s'];
  const fixedPart = cell => st.first && cell && starterOrder.includes(cell.id);
  const lockedRemoval = cell => fixedPart(cell) || (st.first && cell?.id === 'cannon_s');
  const learningCannon = () => st.first && !st.build && !st.armor && S.invCount('cannon_s') && !SA.Guide.seen('garage.mount_cannon');
  // 快存和换装共用战役的蓝图解锁条件。
  const bpOpen = () => has('blueprints');
  // 商店里能买的：商店已开放、战役已解锁这种模块（只卖黄铜，更好的材料在车上升级）
  const buyable = (id) => S.buyable(id);
  const matName = (mt) => SA.MATS[mt].name;
  const fullName = (id, mt) => (mt > 1 ? SA.Config.text('module_material_name', matName(mt), M[id].name) : M[id].name);
  const issueAt = (layer, r, c) => st.stats.issues.find(x => x.layer === layer && x.r === r && x.c === c);
  const isDirectFireIssue = issue => issue?.reason === SA.Config.text('vehicle_armory_direct_front');

  // 先维修、继续或连胜后才打开车间也能找到新件。仅在当前存档对象上暂记身份，不写入存档、不重复发货。
  const unviewed = new WeakMap();
  // 猫窝只在进车间时换班。首次看到蓝图、回水管和齿轮，以后每次保留一位常客。
  let workshopVisit = 0;
  let workshopCats = null;
  const residents = ['pipe', 'plan', 'gear'];
  const visitors = SA.Animals?.workshopCats.filter(id => !residents.includes(id));
  function noteRewards(items) {
    // 连胜后再进车间，最新一场主赠品排在最前，早先未看过的实物仍保留高亮。
    const keys = new Set(items.map(gift => stockKey({ id: gift.id, mt: gift.mt, unique: gift.key })));
    for (const key of unviewed.get(d()) || []) keys.add(key);
    unviewed.set(d(), keys);
  }
  function open(dock) {
    hideUpgradeTip();
    clearLicenseOverlay();
    cancelWeaponDrag();
    st.draft = null; st.offer = null; st.expandMode = false; st.weaponOrderOpen = false; st.weaponOrderHover = null;
    workshopCats?.dispose(); workshopCats = null;
    // 重开车间先取消上一帧（包括首次 fit 回调），始终只保留一条绘制循环。
    if (frame !== null) cancelAnimationFrame(frame);
    // 从胜利结算进入时切回实有库存。上次逛过的商店、蓝图库或分类不能遮住本场所获。
    // 同型号同材质可以同时有普通件和不同身份的专属件。只标记本场实际入库的那一行。
    if (dock?.rewards) noteRewards(dock.rewards);
    st.rewards = (!dock || dock === 'mods' || dock.rewards) && !stageWorkbench() ? unviewed.get(d()) : null;
    if (st.rewards) { unviewed.delete(d()); st.dock = 'mods'; st.shop = false; st.cat = 'all'; }
    else if (dock) st.dock = dock;
    if (st.dock === 'bps' && !bpOpen()) st.dock = 'mods';
    if (stageWorkbench()) st.cat = 'all';
    SA.go('garage');
    const catsAllowed = SA.UI?.catModeOn ? SA.UI.catModeOn() : true;
    if (catsAllowed && visitors && !stageWorkbench()) {
      const turn = workshopVisit++;
      let guest = (turn - 1) * 2;
      st.cats = residents.map((id, i) => !turn || i === turn % residents.length ? id : visitors[guest++ % visitors.length]);
    } else st.cats = null;
    // 拖件时用另一指离开车间，有些浏览器不会向旧节点补发松手事件。
    cancelPress();
    resetTouchView();
    const screen = document.querySelector('#screen');
    screen.innerHTML = '';
    Object.assign(st, { sel: null, pick: null, hover: null, press: null, drag: null, msg: null, zoom: 1, panX: 0, panY: 0, wheelAcc: 0, up: false, shift: false, flash: null, hullInspect: null });
    // 桌面新档按实际进度选择教程。工具、触屏与完成教学的档案使用自由装配。
    st.build = d().opening?.phase === 'build';
    if (st.build && !stageWorkbench()) SA.Audio?.load?.(['cue.built']);
    if (SA.Camp.crownWins() === 3 && !d().camp.leagueIntro) SA.Audio?.load?.(['cue.league']);
    st.desktop = !stageWorkbench() && matchMedia('(pointer: fine)').matches && !compactQuery.matches;
    const intro = st.desktop && !!d().opening && lessonStage() <= 3;
    st.armor = intro && armorTarget();
    st.first = intro && (lessonStage() <= 1 || !!st.armor);
    st.freeWorkshop = !stageWorkbench() && lessonStage() >= 3;
    st.history = st.freeWorkshop ? S.workshopHistory() : null;
    st.chem = st.chemLayout = null;
    st.chassisRows = [];
    st.undoButton = null;
    st.mouseX = st.mouseY = null;
    st.anchor = null;
    if (st.first) { st.dock = 'mods'; st.shop = false; st.cat = 'all'; st.layer = 'body'; }
    if (d().opening?.phase === 'build') {
      st.dock = 'mods'; st.shop = false; st.cat = 'all'; st.layer = 'body';
      st.reference = S.starterVehicle();
      if (S.invCount('track')) st.sel = 'track';
      // 首战不经过赛程板。利用组装时间预载两车首发声，空车和读档续装都按手里的起步零件准备。
      {
        const first = S.arenaEntries('camp').find(e => e.next);
        if (first) SA.BattleAudio?.prepareCampaign?.(st.reference, first.v, SA.Scenes.pick({ mode: 'campaign', storyKey: first.key }));
      }
    }
    if (st.plateOpen == null) st.plateOpen = window.innerWidth >= 1700;   // 展开的铭牌会盖住格子，默认收成一行
    st.stats = SA.V.stats(veh());
    if (st.first) prepareStep();
    centerView();

    cv = h('canvas', { class: 'px', width: W, height: H });
    g = cv.getContext('2d');
    tipEl = h('div', { class: 'ed-tip' });
    // 固定热点始终对准落点，活动的黄铜箭头独立于蓝图平移、缩放。触屏沿用付款前报价。
    upCursor = st.desktop ? h('span', { class: 'up-cursor', hidden: true, 'aria-hidden': true },
      SA.SPR.iconCanvas('upmat', '#ffe898', 2)) : null;
    plateEl = h('div', { class: 'ed-sheet-paper px-sk px-sk-paper' });
    sheetEl = h('aside', { class: 'ed-sheet px-sk px-sk-iron px-drop' }, SA.PX.ui.img(SA.PX.bigClip(34), 2, 'position:absolute;left:50%;top:-6px;margin-left:-34px;z-index:2'), plateEl);
    viewEl = h('div', { class: 'ed-view' });
    leverEl = h('div', { class: 'ed-lever' });
    // 维修与出战共用底部出口区，维修独立于拉杆，保留教程和键盘的出战定位。
    repairEl = h('div', { class: 'ed-repair-slot' });
    exitsEl = h('div', { class: 'ed-exits' }, repairEl, leverEl);
    partPopEl = h('div', { class: 'ed-part-pop', hidden: true });
    gunTagsEl = h('div', { class: 'ed-gun-tags', 'aria-hidden': 'true' });
    hullTagEl = h('div', { class: 'ed-hull-tag', hidden: true });
    licCrestEl = h('button', { type: 'button', class: 'ed-lic-crest', hidden: true });
    weaponBarEl = h('section', { class: 'ed-weapon-bar', hidden: true,
      onpointerdown: e => e.stopPropagation(),
      'aria-label': isEn() ? 'Weapon Order' : '默认武器与火炮顺序' });
    helpEl = !SA.RELEASE ? h('button', { class: 'ed-help', title: SA.Config.text('controls_title'), 'aria-label': SA.Config.text('controls_title'), onclick: () => SA.UI.controls() }, '?') : null;
    stage = h('div', { class: 'ed-stage' }, cv, licCrestEl, viewEl, weaponBarEl, tipEl, partPopEl, hullTagEl, gunTagsEl, upCursor, helpEl);
    if (st.history) {
      const title = SA.Config.text('editor_undo_layout');
      st.undoButton = h('button', { class: 'ed-help ed-undo', hidden: true, 'data-page-key': 'editor:undo',
        title, 'aria-label': title, onclick: undoLayout }, '↶');
      stage.append(st.undoButton);
    }
    // 中间：画布 + 下方操作栏；右边：模块清单 / 蓝图库（拖出车外的模块丢到这里就回库存）
    ctxEl = h('div', { class: 'dock-ctx' });
    toolsEl = h('div', { class: 'panel-tools' });
    invEl = h('div', { class: 'panel-list' });
    dockTabsEl = h('nav', { class: 'panel-bottom-tabs', role: 'tablist', hidden: true });
    dockEl = h('aside', { class: 'ed-panel' }, toolsEl, invEl, dockTabsEl);
    tabsEl = h('nav', { class: 'ed-tabs' });
    orderEl = h('div', { class: 'ed-dock' }, ctxEl, exitsEl);
    hullModalEl = h('div', { class: 'hull-stage-modal', hidden: true });
    mainEl = h('div', { class: 'ed-main' }, stage, orderEl, hullModalEl);
    catalogEl = h('div', { class: 'ed-cat' }, dockEl, tabsEl);
    drawerBackdrop = h('div', { class: 'ed-drawer-backdrop', hidden: true, onclick: () => setDrawer(null) });
    leftTabBtn = h('button', { type: 'button', class: 'ed-drawer-tab ed-drawer-tab-left', hidden: true,
      'aria-label': 'Toggle stats drawer', onclick: () => setDrawer(st.drawer === 'left' ? null : 'left') },
      h('span', { class: 'ed-arrow' }, '▶'), h('span', { class: 'ed-tab-lb' }, '车况'));
    rightTabBtn = h('button', { type: 'button', class: 'ed-drawer-tab ed-drawer-tab-right', hidden: true,
      'aria-label': 'Toggle parts drawer', onclick: () => setDrawer(st.drawer === 'right' ? null : 'right') },
      h('span', { class: 'ed-arrow' }, '◀'), h('span', { class: 'ed-tab-lb' }, '零件'));
    st.drawer = st.rewards?.size ? 'right' : null;
    editorEl = h('div', { class: 'ed' + (st.desktop ? ' desktop-workshop' : '') + (st.first ? ' first-workshop' : '') },
      sheetEl, mainEl, catalogEl, drawerBackdrop, leftTabBtn, rightTabBtn);
    landscapePane = 'parts';
    paneButtons = ['stats', 'parts'].map((pane) => h('button', { class: 'btn small', type: 'button',
      'data-editor-pane': pane, onclick: () => setLandscapePane(pane) }, SA.Config.text(pane === 'stats' ? 'editor_pane_stats' : 'editor_pane_parts')));
    paneSlotEl = h('div', { class: 'ed-landscape-slot' });
    landscapeExitEl = h('div', { class: 'ed-dock ed-landscape-exit' });
    landscapeScrollEl = h('div', { class: 'ed-landscape-scroll' },
      h('nav', { class: 'ed-landscape-panes', 'aria-label': SA.Config.text('editor_panes') }, ...paneButtons), paneSlotEl);
    landscapeEl = h('aside', { class: 'ed-landscape-controls' }, landscapeScrollEl, landscapeExitEl);
    screen.append(editorEl);
    if (st.cats) mountWorkshopCats();
    if (!st.first && !stageWorkbench()) {
      licFlyTimer = setTimeout(maybeShowLicenseFlyer, 220);
    }

    cv.addEventListener('pointerdown', onCanvasDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointercancel', cancelPointer);
    cv.addEventListener('lostpointercapture', lostPointer);
    // 蓝图在 pointerup 已完成点选。窄竖屏的工单展开后会移到手指下方，
    // 禁止浏览器再向新位置补发一次点击，避免碰到拆下或出战键。
    cv.addEventListener('touchend', e => e.preventDefault(), { passive: false });
    cv.addEventListener('wheel', onWheel, { passive: false });
    // 换件后工单可能撑高，画布从静止的鼠标下方移走。此时仍保留方向键选中的格。
    cv.addEventListener('pointerleave', () => { if (!st.press && !st.hover?.keyboard) st.hover = null; });
    // 取消拖动会释放指针捕获；松手可能落在画布外，统一接收才能拦住随后合成的点击。
    document.addEventListener('pointerup', onUp);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('keydown', onKey);
    document.addEventListener('keydown', onShift);
    document.addEventListener('keyup', onShift);
    document.addEventListener('pointerdown', dismissTip, true);
    window.addEventListener('blur', onShift);
    if (ro) ro.disconnect();
    ro = new ResizeObserver(fit);
    ro.observe(stage);
    renderAll();
    syncLandscape();
    frame = requestAnimationFrame(() => {
      fit();
      // Esc 或点背景关闭战报会再次刷新清单。等首帧布局完成才定位实物，避免聚焦已被移除的旧行。
      if (st.rewards && document.querySelector('#modal')?.hidden) {
        // 教程赛优先教学所指的部件。自由改装按战报顺序定位主赠品，不替玩家拿起或安装。
        const key = st.first ? (st.armor ? 'plate' : 'cannon_s') : st.rewards.values().next().value;
        const rows = invEl.querySelectorAll('.mrow');
        const first = Array.from(rows).find(row => row.dataset.pageKey === 'inventory:' + key) || invEl.querySelector('.mrow.earned');
        first?.scrollIntoView({ block: 'nearest' });
        first?.focus({ preventScroll: true });
      }
      loop();
    });
    // 新档由装车步骤接管引导；其余进度按库存和解锁显示旁白。后台拼装台不触发。
    guideWorkshop();
  }

  // 甲片教学落点走正式放置校验，不改玩家原有的其他装车位置。
  function tutorialSlot(id, replace) {
    const item = stockCell(id);
    if (!item) return null;
    const v = veh(), layer = SA.V.layerOf(id), f = SA.fp(id), targets = [];
    SA.V.each(v, (cell, r, c) => {
      if (replace && cell.id === replace && cell.hp > 0 && !hurt(cell)) targets.push({ r, c, replace });
    });
    if (!replace) {
      const center = [];
      SA.V.each(v, (cell, r, c) => center.push([r, c]));
      const mid = center.length ? center.reduce((n, p) => n + p[1], 0) / center.length : K.COLS / 2;
      for (let r = 0; r <= K.ROWS - f.h; r++) for (let c = 0; c <= K.COLS - f.w; c++) targets.push({ r, c, rank: Math.abs(c - mid) + (K.ROWS - r) * 0.1 });
      targets.sort((a, b) => a.rank - b.rank);
    }
    for (const pos of targets) {
      const test = SA.V.clone(v);
      if (replace) test.body[pos.r][pos.c] = null;
      if (!SA.V.canPlace(test, id, pos.r, pos.c, item).ok) continue;
      test[layer][pos.r][pos.c] = item;
      if (S.openingReady(SA.V.stats(test))) return pos;
    }
    return null;
  }
  // 仅保留首次以甲片替换机枪的操作。如果原车已改装，直接放开自由摆放。
  function armorTarget() {
    if (lessonStage() !== 2 || SA.Guide.seen('garage.mount_plate')) return null;
    const counts = SA.V.countIds(veh());
    if (counts.plate || !counts.cannon_s || !counts.mg_s) return null;
    return tutorialSlot('plate', 'mg_s');
  }
  // 第三胜后立即自由改车。只有车上已有小水罐时，才接续未看过的水量和热量说明。
  function heatTarget(issues) {
    if (lessonStage() !== 3 || SA.Guide.seen('garage.heat')) return null;
    // 蓝图允许暂存悬空件。说明只指向已经接好、能供水的小水罐。
    const v = veh(), faults = issues || SA.V.issues(v);
    let target = null;
    SA.V.each(v, (cell, r, c, layer) => {
      if (cell.id === 'tank_s' && cell.hp > 0 && !faults.some(p => p.layer === layer && p.r === r && p.c === c)) target = { r, c };
    });
    return target;
  }
  function needsWorkshopLesson() {
    return !!d().opening && matchMedia('(pointer: fine)').matches && !!(armorTarget() || heatTarget());
  }

  // 首车按中央参考位组装。读档续装时，已安装的每件都必须匹配同一套参考坐标。
  function prepareStep() {
    const placed = {};
    SA.V.each(veh(), (cell, r, c) => { placed[cell.id] = { r, c }; });
    const pending = starterOrder.find(id => !placed[id]);
    if (!st.build) {
      if (st.armor) return;
      if (pending || !st.stats.canDeploy) st.first = false;
      return;
    }
    const reference = {};
    SA.V.each(st.reference, (cell, r, c) => { reference[cell.id] = { r, c }; });
    const matches = starterOrder.every(id => !placed[id] ||
      (placed.track && placed[id].r === reference[id].r && placed[id].c === reference[id].c));
    if (!matches || (pending ? !S.invCount(pending) : !S.openingReady(st.stats))) {
      st.first = false;
      return;
    }
    // 完成当前零件说明之前不选下一件，也不画下一张虚影。
    st.sel = null;
    st.pending = pending;
    st.anchor = pending && { r: reference[pending].r, c: reference[pending].c };
  }

  // 由蓝图实际变换反算屏幕矩形。指引落在零件本身，缩放或调整窗口后仍与虚影重合。
  function partRect(id, pos) {
    return () => {
      const rc = cv.getBoundingClientRect(), f = SA.fp(id);
      const x = (PADX + pos.c * C) * st.zoom + st.panX;
      const y = pos.r * C * st.zoom + viewY();
      return new DOMRect(rc.left + x * rc.width / W, rc.top + y * rc.height / cv.height,
        f.w * C * st.zoom * rc.width / W, f.h * C * st.zoom * rc.height / cv.height);
    };
  }

  // 用与整车预测相同的半秒热循环快放一次，水量随冷却消耗。只更新示范行，不改变车辆。
  function previewHeat(target) {
    if (!target?.isConnected || !Number.isFinite(st.stats.overheat) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let input;
    const s = SA.V.stats(veh(), { captureThermalInput: p => { input = p; } });
    const start = performance.now(), steps = Math.round(s.overheat * 2);
    let sample = { heat: 0, water: input.water }, step = 0;
    function advance(now) {
      if (!target.isConnected || SA.current !== 'garage') return;
      const end = Math.min(steps, Math.floor(Math.max(0, now - start) / 2800 * steps));
      if (end > step) {
        for (; step < end; step++) sample = SA.Phys.thermalStep(sample.heat, sample.water, 0.5, input);
        const frame = SA.UI.heatMeter(s, sample.heat, end < steps ? Math.round(end / 2) : null);
        target.dataset.heat = frame.dataset.heat;
        // 保留原提示节点及其输入监听；演示只替换数值条，悬浮说明仍显示整车预计时间。
        target.replaceChildren(frame.children[0], target.children[1]);
      }
      if (end < steps) requestAnimationFrame(advance);
    }
    requestAnimationFrame(advance);
  }

  // 教程词条缺席时以实际零件、数值和操作图标示意，完整解释由文字配置提供。
  function guideWorkshop(installed) {
    // 不把水罐讲解切回首车模式，保留玩家的清单分类、选件、缩放和车间布局。
    const tank = st.desktop && st.freeWorkshop && d().opening && heatTarget(st.stats.issues);
    if (!st.first && !tank) return;
    const guide = SA.Guide, focus = guide.focusStep;
    const stat = k => plateEl.querySelector(`[data-stat="${k}"]`);
    const stats = plateEl.querySelector('.px-stats');
    const name = plateEl.querySelector('.plate-name');
    const part = id => SA.SPR.moduleCanvas(id, 1, 1);
    const next = () => guideWorkshop();
    const placed = id => {
      let pos;
      SA.V.each(veh(), (cell, r, c) => { if (cell.id === id) pos = { r, c }; });
      return partRect(id, pos);
    };
    if (landscapeQuery.matches) setLandscapePane(!st.first || st.build || installed ? 'stats' : 'parts');
    if (st.build) {
      // 按存档中的下一件和已读标记续接，被刷新打断不会提前选中后续部件。
      const pending = st.pending;
      if (pending === 'boiler_s' && !guide.seen('garage.chassis_load')) {
        return focus('garage.chassis_load', stats, [part('track'), ' → ', SA.Config.text('ui_5081ead9bbce'), ' ≤ ', SA.tons(st.stats.load)], next);
      }
      if (pending === 'helmet') {
        if (!guide.seen('garage.power')) return focus('garage.power', stat('power'), [part('boiler_s'), ' → ', SA.Config.text('editor_c9f16bb1e9d3')], next);
        if (!guide.seen('garage.speed')) return focus('garage.speed', stat('speed'), SA.Config.text('arena_0e14d148b46b'), next);
      }
      if (pending === 'mg_s') {
        if (!guide.seen('garage.cockpit_loss')) return focus('garage.cockpit_loss', cv, [part('helmet'), '× → ', SA.Config.text('ui_bd5cdcb6f4f6')], next, placed('helmet'));
      }
      if (pending) {
        st.sel = pending;
        renderInv();
        const key = pending === 'track' ? 'garage.assemble' : pending === 'mg_s' ? 'garage.main_weapon' : 'garage.continue';
        return focus(key, cv, [part(pending), M[pending].name, ' · ', starterOrder.indexOf(pending) + 1, '/4'], null, partRect(pending, st.anchor));
      }
      if (name && !guide.seen('garage.name')) {
        return focus('garage.name', name, SA.Config.text('editor_9f9462db7694'), () => {
          name.blur();
          renderPlate();
          next();
        });
      }
      if (!guide.seen('garage.deploy')) focus('garage.deploy', leverEl.querySelector('button'), SA.Config.text('editor_b6a22acb6784'));
    } else if (st.armor) {
      if (!guide.seen('garage.defense')) return focus('garage.defense', cv, [part('plate'), M.plate.name], next);
      if (st.sel === 'plate') focus('garage.mount_plate', cv, [part('plate')], null, partRect('plate', st.armor));
      else focus('garage.pick_plate', invEl.querySelector('.mrow[data-page-key="inventory:plate"]'), M.plate.name);
    } else if (tank) {
      if (!guide.seen('garage.tank_water')) return focus('garage.tank_water', cv, M.tank_s.name, next, partRect('tank_s', tank));
      previewHeat(stat('heat'));
      focus('garage.heat', stat('heat'), M.tank_s.name, renderAll);
    } else if (learningCannon()) {
      if (st.sel === 'cannon_s') focus('garage.mount_cannon', cv, [part('cannon_s'), M.cannon_s.name]);
      else focus('garage.pick_cannon', invEl.querySelector('.mrow[data-page-key="inventory:cannon_s"]'), M.cannon_s.name);
    } else if (lessonStage() === 1 && SA.V.countIds(veh()).cannon_s && st.stats.canDeploy) {
      if (st.stats.demand > st.stats.supply && !guide.seen('garage.low_power'))
        return focus('garage.low_power', stat('power'), SA.Config.text('editor_c9f16bb1e9d3'), next);
      if (!guide.seen('garage.reload')) return focus('garage.reload', stat('reload'), SA.Config.text('editor_reload'), () => { renderPlate(); next(); });
      finishWorkshopLesson();
    }
  }
  function finishWorkshopLesson() {
    st.armor = st.sel = null;
    st.first = false;
    editorEl.classList.remove('first-workshop');
    renderAll();
  }

  // 触屏选件的工单跟在该件和报价之后，避免展开时把别的货架或分类推到手指下。
  function placeLandscapeOrder() {
    // 抽屉模式没有常驻右栏，移入已脱离页面的旧栏会连带藏掉整备和出战。
    if (!landscapeQuery.matches || mobileDrawerMode()) return;
    const choice = !st.desktop && landscapePane === 'parts' && st.sel && invEl.querySelector('.inventory-choice');
    if (choice) choice.after(orderEl);
    else if (orderEl.parentElement !== landscapeScrollEl) landscapeScrollEl.insertBefore(orderEl, paneSlotEl);
  }
  // 参数与零件共用侧栏，转屏或从性能页回来时仍能看到当前选件。
  function setLandscapePane(pane) {
    landscapePane = pane;
    const active = landscapeQuery.matches && !mobileDrawerMode();
    sheetEl.classList.toggle('hidden', active && pane !== 'stats');
    catalogEl.classList.toggle('hidden', active && pane !== 'parts');
    placeLandscapeOrder();
    paneButtons.forEach((button) => {
      const selected = button.dataset.editorPane === pane;
      button.classList.toggle('on', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    if (active && pane === 'parts' && st.sel) revealTrade();
  }
  // 回到竖屏/桌面时恢复原来的三块区域与工具条位置，维持原布局和交互。
  function syncLandscape() {
    if (!editorEl || !editorEl.isConnected) return;
    // 移动端统一使用左右可折叠抽屉，中央蓝图始终满屏，不再启用挤占半屏的旧横屏固定右栏。
    if (landscapeQuery.matches && !mobileDrawerMode()) {
      editorEl.append(landscapeEl);
      landscapeScrollEl.prepend(viewEl);
      paneSlotEl.append(sheetEl, catalogEl);
      // 维修和出战独占底行，目录滚动时不能透到按钮下面。
      landscapeExitEl.append(exitsEl);
    } else {
      editorEl.prepend(sheetEl);
      if (drawerBackdrop?.isConnected) editorEl.insertBefore(catalogEl, drawerBackdrop);
      else editorEl.append(catalogEl);
      mainEl.append(orderEl);
      orderEl.append(exitsEl);
      stage.insertBefore(viewEl, tipEl);
      landscapeEl.remove();
    }
    setLandscapePane(landscapePane);
    syncDrawerUI();
    fit();
  }
  // 教程用：把清单翻到这个模块所在的那一类（shop 决定是否打开商店），返回清单里那一行
  function focusInv(id, shop) {
    if (!invEl || !invEl.isConnected || !M[id]) return null;
    if (mobileDrawerMode()) setDrawer('right');
    else if (landscapeQuery.matches) setLandscapePane('parts');
    if (shop != null) st.shop = !!shop && has('shop');
    st.cat = M[id].cat;
    renderTools(); renderInv();
    const row = invEl.querySelector(`.mrow[data-page-key^="inventory:${id}"]`);
    if (row) row.scrollIntoView({ block: 'nearest' });
    return row;
  }

  // 弹窗关闭后由 SA.UI.refresh 调用：钱、债务、库存可能变了
  function refresh() {
    syncWallet();
    if (!cv || !cv.isConnected) return;
    st.stats = SA.V.stats(veh());
    renderAll();
    // 结算用 Esc 或点击空白关闭时会触发一次刷新，聚焦框要指向重建后的真实库存行。
    guideWorkshop();
  }

  function onKey(e) {
    if (SA.current !== 'garage' || !document.querySelector('#modal').hidden) return;
    if (e.defaultPrevented || SA.Input.editing(e.target)) return;
    // 车间唯一需要系统修饰键的操作是撤销。浏览器选取、查找与刷新不能顺带修改炮向。
    const undo = st.history && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey &&
      !e.isComposing && e.keyCode !== 229 && e.key?.toLowerCase() === 'z';
    if (!undo && SA.Input.systemKey(e)) return;
    if (workshopCats?.isActive?.()) { e.preventDefault(); return; }
    if (e.code === 'KeyV' && st.chemButton && !e.shiftKey && !SA.Input.editing(document.activeElement) &&
        (e.target === document.body || editorEl.contains(e.target))) {
      e.preventDefault();
      if (!e.repeat) toggleChem();
      return;
    }
    if (e.target === cv || e.target === document.body) {
      const key = e.key?.toLowerCase();
      const cell = st.pick && !st.first && !stageWorkbench() && veh()[st.pick.layer]?.[st.pick.r]?.[st.pick.c];
      if (cell && SA.isGun(cell.id)) {
        if ((key === 'f' || key === 'r') && !e.repeat) {
          e.preventDefault(); setFireControl('facing'); return;
        }
        if (/^[123]$/.test(e.key) && !e.repeat) {
          e.preventDefault(); setFireControl('group', Number(e.key)); return;
        }
        if (key === 'a' && !e.repeat) {
          e.preventDefault(); setFireControl('autoDefend'); return;
        }
      }
    }
    if (undo) {
      // 页面管理工具和其他浮层有自己的焦点，不接管它们的编辑操作。
      if (e.target !== document.body && !editorEl.contains(e.target)) return;
      e.preventDefault();
      if (!e.repeat) undoLayout();
      return;
    }
    // 选中库存后才由画布接键，避免抢走弹窗、库存按钮或商店确认的回车。
    if (e.target === cv && st.sel && !st.press && !st.shop && stockCell(st.sel)) {
      if (['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        cycleFit(e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1);
        return;
      }
      if (e.key === 'Enter' && st.hover?.keyboard) {
        e.preventDefault();
        // 长按不能连装。车辆或库存已经刷新时，先前的候选位置失效。
        if (e.repeat || !fitHints(veh(), st.sel).spots.includes(st.hover)) return;
        placeAt(st.sel, st.hover);
        if (st.sel && !st.hover) cycleFit(0);
        return;
      }
    }
    if (e.key === 'Escape') {
      if (e.repeat) return;
      if (licModalEl) { clearLicenseOverlay(); return; }
      if (st.weaponOrderOpen) { setWeaponOrderOpen(false); return; }
      if (st.hullInspect) { closeHullModal(); return; }
      dismissTip();
      const key = e.target === cv && st.sel;
      cancelSelection();
      if (key) invEl.querySelector(`[data-page-key="inventory:${key}"]`)?.focus({ preventScroll: true });
    }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && st.pick) { e.preventDefault(); removeAt(st.pick); }
  }
  // 放弃进行中的手势，保留已选零件和抽屉位置，恢复未提交的炮序。
  function interruptGestures() {
    if (!editorEl?.isConnected) return;
    hideUpgradeTip();
    resetTouchView();
    if (st.press) cancelPress();
    if (st.weaponDrag) {
      cancelWeaponDrag();
      st.weaponOrderHover = null;
      renderWeaponOrderBar();
    }
  }
  // Shift 按下 / 松开（弹窗开着也记，免得关窗后状态卡住）；切走窗口一律当松开
  function onShift(e) {
    if (e.type === 'blur') { st.shift = false; interruptGestures(); }
    else if (e.key === 'Shift') st.shift = e.type === 'keydown';
  }

  function fit() {
    cachedRect = null;
    if (!cv || !stage.isConnected) return;
    // 窄屏按蓝图的真实内容区缩放，给层切换留出的空间不能再算进画布高度。
    const compact = compactQuery.matches;
    const style = compact ? getComputedStyle(stage) : null;
    const aw = compact ? Math.max(1, stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)) : stage.clientWidth - 16;
    const ah = compact ? Math.max(1, stage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) : stage.clientHeight - 16;
    let s = Math.min(aw / W, ah / H);
    s = s >= 1 ? Math.floor(s * 4) / 4 : compact ? s : Math.max(0.3, s);
    // 放大时竖屏还有纵向空间。增加可视行数而不拉伸格子，纸面资源仍用原来的尺寸。
    const extra = mobileDrawerMode() ? Math.min(K.ROWS * C * (st.zoom - 1), Math.max(0, Math.floor(ah / s) - H)) : 0;
    if (cv.height !== H + extra) cv.height = H + extra;
    st.panY = mobileDrawerMode() ? clampPanY(st.panY) : 0;
    cv.style.width = `${Math.round(W * s)}px`;
    cv.style.height = `${Math.round(cv.height * s)}px`;
  }

  // 鼠标先按画布的 CSS 大小换算，再逆向还原平移与缩放；fr / fc 用于模块中心对准鼠标。
  function cellAtXY(x0, y0) {
    const now = performance.now();
    if (!cachedRect || now - rectAt > 250) { cachedRect = cv.getBoundingClientRect(); rectAt = now; }
    const rc = cachedRect;
    if (!rc.width || !rc.height) return null;
    // 触屏拖拽零件时把落点上抬约 28px，避免手指完全挡住目标格子。
    const lift = st.press?.touch && (st.drag?.kind === 'inv' || st.drag?.kind === 'cell') ? 28 : 0;
    const py = y0 - lift;
    if (x0 < rc.left || x0 > rc.right || py < rc.top || py > rc.bottom) return null;
    const x = ((x0 - rc.left) / rc.width * W - st.panX) / st.zoom;
    const y = ((py - rc.top) / rc.height * cv.height - viewY()) / st.zoom;
    const fc = (x - PADX) / C, fr = y / C, c = Math.floor(fc), r = Math.floor(fr);
    return r >= 0 && r < K.ROWS && c >= 0 && c < K.COLS ? { r, c, fr, fc } : null;
  }
  function canvasRect() {
    const now = performance.now();
    if (!cachedRect || now - rectAt > 250) { cachedRect = cv.getBoundingClientRect(); rectAt = now; }
    return cachedRect;
  }
  function onWheel(e) {
    e.preventDefault();
    if (st.first && (st.build || st.armor)) return;
    // 模块按压或拖动期间固定落点；deltaMode 换算后各设备的滚轮幅度一致。
    if (st.press || st.drag) return;
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? cv.clientHeight : 1);
    // 滚轮一格（约 100）换一档；触控板的小幅滚动先攒着，攒够一档再换
    st.wheelAcc = (Math.sign(delta) === Math.sign(st.wheelAcc) ? st.wheelAcc : 0) + delta;
    if (Math.abs(st.wheelAcc) < 60) return;
    const i = ZOOMS.indexOf(st.zoom), zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + (st.wheelAcc < 0 ? 1 : -1)))];
    st.wheelAcc = 0;
    if (zoom === st.zoom) return;
    const rc = cachedRect || (cachedRect = cv.getBoundingClientRect());
    const x = (e.clientX - rc.left) / rc.width * W;
    // 鼠标下的蓝图横坐标不变；纵向始终以地面底线为缩放锚点。
    st.panX = clampPan(x - (x - st.panX) * zoom / st.zoom, zoom);
    st.zoom = zoom;
    if (mobileDrawerMode()) { fit(); renderView(); }
    st.hover = cellAtXY(e.clientX, e.clientY);
  }
  // 平移夹在蓝图纸里：纸在蓝图坐标 [-MX, W + MX]，画面 [0, W] 必须整个落在纸上；取整，像素不会错位
  function clampPan(p, z = st.zoom) { return Math.round(Math.max(W - z * (W + MX), Math.min(z * MX, p))); }
  // 打开车间：窄屏小车放大两倍，高车或宽车先完整显示，桌面保持原有居中方式。
  function centerView(forceZoom = null) {
    let c0 = K.COLS, c1 = -1, r0 = K.ROWS;
    SA.V.each(veh(), (cell, r, c) => { c0 = Math.min(c0, c); c1 = Math.max(c1, c + SA.fp(cell.id).w - 1); r0 = Math.min(r0, r); });
    const cx = c1 < 0 ? W / 2 : PADX + (c0 + c1 + 1) / 2 * C;
    const mobile = !stageWorkbench() && !st.desktop && compactQuery.matches && window.innerWidth <= 960;
    const fitsCloseView = (r0 >= K.ROWS / 2 || window.innerHeight >= window.innerWidth * 1.9) && (c1 - c0 + 1) * C <= W / 2 - C;
    const z = forceZoom != null ? forceZoom : (mobile && !st.first && fitsCloseView ? 2 : 1);
    st.zoom = z; st.panY = 0; st.wheelAcc = 0; st.panX = clampPan(W / 2 - cx * z, z);
  }
  function toggleMobileZoom() {
    const next = st.zoom >= 2 ? 1 : 2;
    centerView(next);
    fit();
    renderView();
    renderPartPop();
  }
  // 把模块 id 摆到鼠标位置：模块中心对准鼠标（底盘自动贴到最底两行），返回锚点和会压到的模块（ignore 的锚点除外）
  const overCanvas = (x, y) => { const rc = cv.getBoundingClientRect(); return x >= rc.left && x <= rc.right && y >= rc.top && y <= rc.bottom; };

  function triggerTipAlarm(text) {
    if (!tipEl || !text) return;
    tipEl._t = text;
    tipEl.textContent = text;
    tipEl.hidden = false;
    tipEl.classList.add('err');
    tipEl.classList.remove('warn', 'alarm-flash');
    void tipEl.offsetWidth;
    tipEl.classList.add('alarm-flash');
    if (st.desktop) placeDesktopTip();
  }
  function say(text, err, alarm = false) {
    const now = performance.now();
    st.msg = { text, err: !!err, at: now, alarm: !!alarm, ttl: alarm ? 3800 : 2800 };
    if (err && alarm) {
      SA.WarAudio?.ui('error');
      triggerTipAlarm(text);
    }
  }

  // 车间辅助纸条只在当前操作需要时出现。任意点击先收起旧纸条，避免它挡住蓝图或把旧错误带到下一步。
  function dismissTip() {
    if (SA.current !== 'garage') return;
    st.msg = null;
    st.hover = st.hover?.keyboard ? st.hover : null;
    if (tipEl) {
      tipEl._t = '';
      tipEl.hidden = true;
      tipEl.classList.remove('alarm-flash');
    }
    editorEl?.querySelectorAll?.('.px-bubble.on').forEach(bubble => bubble.classList.remove('on'));
    SA.PX.ui?.tipHide?.();
  }

  // ---------- 指针：点击 / 拖动 ----------
  // 库存、商店、车上点选和拖动共用取消逻辑；模块尚未落下时不扣库存，也不拆走原件。
  function cancelSelection() {
    if (st.first && (st.build && st.sel || learningCannon() || st.armor)) return;
    if (st.press) st.noClick = true;
    if (st.hover?.keyboard) st.hover = null;
    st.sel = null; st.pick = null; st.bp = null;
    if (st.up) { st.up = false; renderView(); }
    cancelPress();
    renderDock();
  }

  function onContextMenu(e) {
    if (SA.current !== 'garage' || !document.querySelector('#modal').hidden) return;
    if (SA.Input.editing(e.target) || e.target?.closest?.('a[href]')) return;
    // 部分手机会把长按合成为右键，不能因此拆走手指下的零件。
    if (e.target === cv && (e.pointerType === 'touch' || st.press?.touch)) { e.preventDefault(); return; }
    if (workshopCats?.isActive?.()) { e.preventDefault(); return; }
    if (st.sel || st.pick || st.press || st.drag || st.up) {
      e.preventDefault();
      cancelSelection();
      return;
    }
    if (e.target !== cv) return;
    e.preventDefault();
    const cell = cellAtXY(e.clientX, e.clientY);
    if (!cell) return;
    st.hover = cell;
    const v = veh();
    const layer = SA.V.at(v, st.layer, cell.r, cell.c) ? st.layer : SA.V.at(v, 'body', cell.r, cell.c) ? 'body' : null;
    if (layer) { const o = SA.V.at(v, layer, cell.r, cell.c); removeAt({ layer, r: o.r, c: o.c }); }
  }

  // 第二指只接管视图，不提交此前的装配。余下单指抬起前也不恢复装配。
  function startTouchView() {
    // 横拖库存件时画布已经露出。接管为缩放手势后保留这片视野，不让抽屉弹回来挡住两指。
    if (st.dragDrawer) setDrawer(null);
    cancelPress(true);
    touchBlocked = true;
    st.noClick = true;
    st.hover = null;
    const points = [...touchPoints.values()].slice(0, 2), rect = canvasRect();
    const x = (points[0].x + points[1].x) / 2, y = (points[0].y + points[1].y) / 2;
    touchView = {
      distance: Math.max(1, Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y)),
      x: ((x - rect.left) / rect.width * W - st.panX) / st.zoom,
      y: ((y - rect.top) / rect.height * cv.height - viewY()) / st.zoom,
      switched: false,
    };
    for (const id of touchPoints.keys()) try { cv.setPointerCapture(id); } catch (err) { /* 指针已由系统取消。 */ }
  }
  function moveTouchView() {
    if (!touchView || touchPoints.size < 2) return;
    const points = [...touchPoints.values()].slice(0, 2), view = touchView;
    const distance = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y);
    // 每次双指接触最多换一档，超过 28% 才切换，避免距离抖动反复缩放。
    if (!view.switched && ((st.zoom === 1 && distance > view.distance * 1.28) || (st.zoom >= 2 && distance < view.distance / 1.28))) {
      st.zoom = st.zoom === 1 ? 2 : 1;
      view.switched = true;
      fit();
      renderView();
    }
    const rect = canvasRect();
    const x = ((points[0].x + points[1].x) / 2 - rect.left) / rect.width * W;
    const y = ((points[0].y + points[1].y) / 2 - rect.top) / rect.height * cv.height;
    st.panX = clampPan(x - view.x * st.zoom);
    st.panY = clampPanY(y - view.y * st.zoom + panRangeY());
  }
  function endTouchView(e) {
    if (!touchPoints.has(e.pointerId)) return false;
    touchPoints.delete(e.pointerId);
    if (!touchBlocked) return false;
    e.preventDefault();
    touchView = null;
    if (!touchPoints.size) {
      touchBlocked = false;
      setTimeout(() => { st.noClick = false; }, 0);
    }
    return true;
  }
  function resetTouchView() {
    const ids = [...touchPoints.keys()];
    touchPoints.clear(); touchView = null; touchBlocked = false;
    for (const id of ids) try { cv?.releasePointerCapture(id); } catch (err) { /* 视图关闭时捕获可能已释放。 */ }
    st.noClick = false;
  }
  function cancelPointer(e) {
    const pressed = !!st.press && (!e || st.press.pid === e.pointerId);
    if (pressed) st.noClick = true;
    if (e && touchPoints.has(e.pointerId)) {
      touchPoints.delete(e.pointerId);
      if (touchBlocked) {
        touchView = null;
        if (!touchPoints.size) { touchBlocked = false; setTimeout(() => { st.noClick = false; }, 0); }
      }
    }
    if (!e || st.press?.pid === e.pointerId) cancelPress();
    if (pressed && e?.type === 'pointercancel') setTimeout(() => { st.noClick = false; }, 0);
  }
  function lostPointer(e) {
    // 图片起拖转给整行、双指接管转给画布时，旧节点的失捕事件仍会冒泡到这一行。
    // 新目标已持有同一触点，只有真正失去捕获才能取消装配。
    if (cv?.hasPointerCapture?.(e.pointerId) || st.press?.el?.hasPointerCapture?.(e.pointerId)) return;
    cancelPointer(e);
  }
  function onCanvasDown(e) {
    if (e.pointerType === 'touch' && mobileDrawerMode()) {
      touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPoints.size > 1 || touchBlocked) {
        e.preventDefault();
        if (touchPoints.size > 1 && !touchView) startTouchView();
        return;
      }
    }
    if (e.button !== 0 || workshopCats?.isActive?.()) return;   // 右键统一在 contextmenu 处理，悬停/拎猫时完全隔离底层操作。
    e.preventDefault();
    if (st.press) return;   // 另一根手指不能接管还没放下的零件。
    const cell = cellAtXY(e.clientX, e.clientY);
    st.hover = cell;
    // 升级材质模式：Shift + 点击 = 全部升级；单点在松手时升级指针下的模块，按住拖动仍然平移蓝图（模块不能拖）
    if (st.up) {
      if (e.shiftKey) { upAll(); return; }
      beginPress(e, { kind: 'pan', cell, panX: st.panX, panY: st.panY, up: true });
      return;
    }
    if (!cell) { if (st.sel) { emptyTap(null); return; } beginPress(e, { kind: 'pan', cell: null, panX: st.panX, panY: st.panY }); return; }
    const v = veh();
    // Shift 在按下时锁定整车模式；侧挂层也允许从可见的主体模块抓起。
    const so = SA.V.at(v, 'side', cell.r, cell.c), bo = SA.V.at(v, 'body', cell.r, cell.c);
    if (!st.first && e.shiftKey && (so || bo)) { beginPress(e, { kind: 'whole', startFc: cell.fc }); return; }
    // 点选后也要等抬手再落件。拖出蓝图、系统取消触摸或按下 Esc 都不会扣货或扣钱。
    if (st.sel) { beginPress(e, { kind: 'place', key: st.sel }); return; }
    const here = SA.V.at(v, st.layer, cell.r, cell.c);
    if (here) {
      beginPress(e, { kind: 'cell', layer: st.layer, r: here.r, c: here.c, id: here.cell.id, key: stockKey(here.cell) });
      // 自由改装中按住不动再横拖，复用 Shift 拖整车的预览、边界检查与撤销。
      // 直接拖仍移动单件。第二指、离页、松手、系统取消都经 cancelPress 释放等待。
      const press = st.press;
      if (press.touch && st.freeWorkshop && !st.expandMode && mobileDrawerMode()) {
        press.wholeHold = setTimeout(() => {
          if (st.press !== press || st.drag || !cv.isConnected) return;
          press.src = st.drag = { kind: 'whole', startFc: cell.fc };
          st.hover = cell;
          SA.WarAudio?.ui('pick');
        }, 500);
      }
      return;
    }
    // 空白按压暂不执行点击：超过阈值平移蓝图，否则松手时仍执行原来的空格操作。
    beginPress(e, { kind: 'pan', cell, panX: st.panX, panY: st.panY });
  }

  function emptyTap(cell) {
    if (!cell) { if (st.pick) { st.pick = null; renderDock(); } return; }
    // 车体扩格模式：点击外围紧邻的虚线槽位直接花费英镑焊接扩展格
    if (st.expandMode && !st.first && !stageWorkbench()) {
      const v = veh(), hullId = v?.hullId;
      const res = SA.S.buyHullExpand?.(hullId, cell.r, cell.c);
      if (res?.ok) {
        SA.WarAudio?.ui('upgrade');
        const en = isEn();
        SA.UI.toast(en ? `Space expanded (-${money(res.price)}) · ${res.count}/${res.cap}` : `已扩增空间（-${money(res.price)}）· ${res.count}/${res.cap}`);
        changed();
        return;
      } else if (res?.reason) {
        SA.UI.toast(res.reason);
        return;
      }
    }
    if (st.pick) moveTo(st.pick, cell);
    else if (st.layer === 'side' && SA.V.at(veh(), 'body', cell.r, cell.c)) say(SA.Config.text("editor_5cf43ce05f93"));
  }

  function beginPress(e, src) {
    if (st.press) return;
    // 触屏点击库存行可能在原地留下悬浮纸条。下一次碰蓝图时收起，避免盖住报价。
    SA.PX.ui.tipHide();
    const touch = e.pointerType === 'touch';
    if (touch && mobileDrawerMode()) touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
    st.press = { src, x: e.clientX, y: e.clientY, pid: e.pointerId, el: e.currentTarget, touch };
    // 触屏在零件清单上按压时不抢占指针捕获，避免拦截手机横竖屏列表的纵向滚动。
    if (!(touch && src.kind === 'inv')) {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
  }

  function onMove(e) {
    if (touchPoints.has(e.pointerId)) {
      touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchView || touchBlocked) { e.preventDefault(); moveTouchView(); return; }
    }
    if (workshopCats?.isActive?.()) {
      if (!st.hover?.keyboard) st.hover = null;
      return;
    }
    if (st.desktop) {
      st.mouseX = e.pointerType === 'touch' ? null : e.clientX;
      st.mouseY = e.pointerType === 'touch' ? null : e.clientY;
    }
    st.shift = e.shiftKey;
    const p = st.press;
    if (!p || p.pid !== e.pointerId) {
      if (!p && e.currentTarget === cv) st.hover = cellAtXY(e.clientX, e.clientY);
      return;
    }
    // 指尖贴着格线小幅移动也可能换格，放大预览与最终抬手取同一个位置。
    if (p.src.kind === 'place') st.hover = cellAtXY(e.clientX, e.clientY);
    if (p.src.kind === 'cell' && fixedPart(veh()[p.src.layer][p.src.r][p.src.c])) return;
    if (p.src.kind === 'pan') {
      if (!st.drag && Math.hypot(e.clientX - p.x, e.clientY - p.y) > DRAG_PX) st.drag = p.src;
      if (st.drag) {
        const rect = canvasRect();
        st.panX = clampPan(p.src.panX + (e.clientX - p.x) / rect.width * W);
        if (p.touch && mobileDrawerMode()) st.panY = clampPanY((p.src.panY || 0) + (e.clientY - p.y) / rect.height * cv.height);
      }
      st.hover = cellAtXY(e.clientX, e.clientY);
      return;
    }
    if (!st.drag && p.touch && p.src.kind === 'inv') {
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (Math.abs(dy) > 6 && Math.abs(dy) >= Math.abs(dx) * 0.85) { cancelPress(); return; }
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        st.drag = p.src;
        SA.WarAudio?.ui('pick');
        makeGhost(p.src.key);
        if (mobileDrawerMode() && st.drawer === 'right') { st.dragDrawer = true; syncDrawerUI(); }
        try { p.el?.setPointerCapture?.(p.pid); } catch (err) { /* ignore */ }
      }
    } else if (!st.drag && Math.hypot(e.clientX - p.x, e.clientY - p.y) > DRAG_PX) {
      st.drag = p.src;
      if (p.src.kind === 'cell' || p.src.kind === 'inv') SA.WarAudio?.ui('pick');
      if (p.src.kind !== 'whole') makeGhost(p.src.key);
    }
    if (st.drag) {
      st.hover = cellAtXY(e.clientX, e.clientY);
      // 进入蓝图后只画吸附到格子的虚影，避免手持件和落点叠出两件。
      if (ghost) ghost.hidden = !!st.hover;
      moveGhost(e.clientX, e.clientY);
      dockEl.classList.toggle('drop', st.drag.kind === 'cell' && !overCanvas(e.clientX, e.clientY));
    }
  }

  function onUp(e) {
    if (endTouchView(e)) return;
    if (SA.current !== 'garage' || e.button !== 0) return;
    // 拖动中右键 / Esc 取消后，仍需抑制这次左键松手产生的 click，随后恢复正常点选。
    if (st.noClick) setTimeout(() => { st.noClick = false; }, 0);
    const p = st.press;
    if (!p || p.pid !== e.pointerId) return;
    const src = p.src, drag = st.drag;
    const target = cellAtXY(e.clientX, e.clientY);
    const inside = overCanvas(e.clientX, e.clientY);
    cancelPress();
    if (src.kind === 'place') { if (target) placeAt(src.key, target, !!drag); return; }
    if (src.kind === 'pan') {
      st.hover = target;
      if (drag) { st.noClick = true; setTimeout(() => { st.noClick = false; }, 0); }
      else if (src.up) { const o = upTarget(src.cell); if (o) upOne(o, p.touch); }
      else emptyTap(src.cell);
      return;
    }
    if (!drag) { if (src.kind === 'cell') tapCell(src); return; }
    st.noClick = true;   // 拖完松手不再触发库存按钮的 click
    setTimeout(() => { st.noClick = false; }, 0);
    st.hover = target;
    if (src.kind === 'whole') { if (target) moveWhole(Math.round(target.fc - src.startFc)); return; }
    if (src.kind === 'inv') { if (target) placeAt(src.key, target, true); return; }
    if (target) moveTo(src, target);
    else if (!inside) removeAt(src);
  }

  function cancelPress(keepCapture = false) {
    const press = st.press;
    if (press?.wholeHold) clearTimeout(press.wholeHold);
    st.press = null; st.drag = null;
    if (!keepCapture && press?.el) try { press.el.releasePointerCapture(press.pid); } catch (err) { /* ignore */ }
    if (st.dragDrawer) { st.dragDrawer = false; syncDrawerUI(); }
    dropGhost();
    if (dockEl) dockEl.classList.remove('drop');
  }

  function makeGhost(key) {
    dropGhost();
    const s = cv.getBoundingClientRect().width / W * st.zoom;
    const id = kid(key), f = SA.fp(id);
    const img = SA.SPR.moduleCanvas(id, s, kmt(key), SA.uniqueByKey(stockIdentity(key))?.look);
    ghost = h('div', { class: 'ed-ghost' }, img);
    // 模块在卡片画布里底边对齐，鼠标对准模块中心
    ghost._ox = (2 + f.w * C / 2) * s; ghost._oy = (2 + K.ART - f.h * C / 2) * s;
    document.body.append(ghost);
  }
  function moveGhost(x, y) { if (ghost) ghost.style.transform = `translate(${x - ghost._ox}px, ${y - ghost._oy}px)`; }
  function dropGhost() { if (ghost) ghost.remove(); ghost = null; }

  // ---------- 操作 ----------
  function tapCell(src) {
    const same = st.pick && st.pick.layer === src.layer && st.pick.r === src.r && st.pick.c === src.c;
    st.pick = same ? null : { layer: src.layer, r: src.r, c: src.c };
    SA.WarAudio?.ui(same ? 'click' : 'pick');
    st.sel = null;
    renderDock();
    renderTools();
    // 超载告警或窄窗换行会把选件操作挤到纸页下方。只滚动左侧工单，蓝图不跟着跳。
    if (st.desktop && st.pick && !st.first) sheetEl.scrollTop = sheetEl.scrollHeight - sheetEl.clientHeight;
    // 横屏侧栏的全修和出战始终贴底，给它们让出高度，避免首次点击落到出战键上。
    if (!st.desktop && st.pick && !st.first) {
      if (landscapeQuery.matches) ctxEl.querySelector('.acts')?.scrollIntoView({ block: 'nearest' });
      else ctxEl.scrollTop = ctxEl.scrollHeight - ctxEl.clientHeight;
    }
  }

  // 仅正式落件、拆卸和搬动记入历史。购买后再装车时，起点已经是付清且入库的实物。
  const editLayout = action => st.history ? st.history.edit(action) : action();
  function undoLayout() {
    if (st.press || st.drag || touchBlocked || !st.history?.undo()) return;
    SA.WarAudio?.ui('remove', 3);
    st.sel = st.pick = st.hover = st.offer = st.flash = st.msg = st.bp = null;
    st.up = false;
    changed();
  }

  function changed(installed, previewOnly = false) {
    const assembling = st.build && !previewOnly && !stageWorkbench() && !S.openingReady(st.stats);
    st.stats = SA.V.stats(veh());
    if (assembling && S.openingReady(st.stats) && !SA.Story.seen('audio:built')) {
      SA.Story.mark('audio:built');
      SA.Audio?.menuCue?.('cue.built');
    }
    if (st.first) {
      SA.Guide.clear(installed ? 'until' : 'clear');
      // 从清单直接拖到车上也算完成，不能再让同一个教程把人锁住。
      if (installed === 'cannon_s' && !SA.Guide.seen('garage.mount_cannon')) SA.Story.mark('guide:garage.mount_cannon');
      if (st.armor && installed === 'plate') {
        SA.Story.mark('guide:garage.mount_plate');
        // 结束聚焦，但不收起剩余甲片。下一次点击由玩家自己选位。
        st.armor = null;
        st.first = false;
        editorEl.classList.remove('first-workshop');
      }
      if (st.build) prepareStep();
    }
    if (!previewOnly) S.save();
    SA.UI.topbar();
    renderAll();
    guideWorkshop(installed);
  }

  // 炮控属性属于已安装武器本身。所有入口都经同一条历史和保存路径，首车教学与关卡车不开放写入。
  function setFireControl(kind, value) {
    if (!st.pick || st.first || stageWorkbench()) return;
    const v = veh(), { layer, r, c } = st.pick, cell = v[layer]?.[r]?.[c];
    if (!cell || !SA.isGun(cell.id)) return;
    editLayout(() => {
      const target = v[layer][r][c];
      if (kind === 'facing') {
        if (SA.V.facingOf(target) < 0) delete target.facing;
        else target.facing = -1;
      } else if (kind === 'group') {
        if (target.group === value) delete target.group;
        else target.group = value;
      } else if (kind === 'autoDefend') target.autoDefend = !SA.V.autoDefendOf(target);
      SA.V.setWeaponOrder(v, SA.V.weaponGroups(v).map(group => group.id));
    });
    SA.WarAudio?.ui('click');
    changed();
  }

  // 拆下来的模块：完好的连同材料回库存，报废的按总价值 10% 回收；改装件拆掉按一半折价回收

  // ---------- 升级材质：熟铁解锁后画布上方出现「升级材质」按钮 ----------
  // 按下进入升级模式：点车上的模块逐件升一级（钱够直接升，不弹窗；要消耗锭的仍确认）；悬停的模块金色闪烁。
  // Shift + 点击（画布或按钮）= 全部升级：只把材料最低的那一档各升一级，中高档的不跟着升，弹窗确认。
  const upOpen = () => SA.Camp.maxMat() > 1;
  function setUp(on) {
    st.up = !!on && upOpen();
    st.msg = null;
    if (st.up) { st.sel = st.pick = null; if (st.weaponOrderOpen) { cancelWeaponDrag(); st.weaponOrderOpen = false; st.weaponOrderHover = null; } }
    renderView(); renderWeaponOrderBar(); renderDock();
    // 横屏的工单会占去左侧工具列底部，退出升材用的原按钮要跟着留在可见范围。
    if (mobileDrawerMode()) viewEl.querySelector('.material-up')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  // 指针下的模块：侧挂层优先看侧挂，其余先主体（和底部纸条同一规则）
  function upTarget(hv) {
    if (!hv) return null;
    const v = veh(), so = SA.V.at(v, 'side', hv.r, hv.c), bo = SA.V.at(v, 'body', hv.r, hv.c);
    const o = (st.layer === 'side' && so) || bo || so;
    return o && { layer: o === so ? 'side' : 'body', r: o.r, c: o.c, cell: o.cell };
  }
  function upCheck(cell) {
    if (cell.workshopTrial) return { ok: false, why: SA.Config.text('editor_buy_one') };
    if (cell.hp <= 0) return { ok: false, why: SA.Config.text('editor_up_wreck') };
    const u = S.matUpInfo(cell);
    return u.ok || u.why ? u : { ...u, why: SA.Config.text('editor_up_max') };
  }
  // 全部升级的名单：能直接花钱升的模块里（乌兹钢 / 以太合金要消耗锭，只能逐件升），材料最低的那一档
  function upPlan() {
    const all = [];
    SA.V.each(veh(), (cell, r, c, layer) => {
      if (cell.hp <= 0 || cell.workshopTrial) return;
      const u = S.matUpInfo(cell);
      if (u.ok && !u.mat.ingot) all.push({ cell, r, c, layer, u });
    });
    if (!all.length) return null;
    const low = Math.min(...all.map(x => x.cell.mt || 1));
    const list = all.filter(x => (x.cell.mt || 1) === low);
    return { from: SA.MATS[low].name, to: SA.MATS[low + 1].name, list, cost: list.reduce((a, x) => a + x.u.cost, 0) };
  }
  function upFlash(list) { st.flash = { list: list.map(x => ({ layer: x.layer, r: x.r, c: x.c })), at: performance.now() / 1000 }; }
  // 付款前在副本上试装整批变更。水罐扩容会增重，底盘升材也可能抵消这部分重量，统一按出战规则判断。
  // 升材记录带有目标材质，耐久改装则为当前选中件加一级。玩家仍可确认升级再调整其余部件。
  function upgradeLoadWarning(list) {
    const v = SA.V.clone(veh());
    for (const { layer, r, c, u } of list) {
      const cell = v[layer][r][c];
      if (u) cell.mt = u.to;
      else cell.lv = (cell.lv || 0) + 1;
    }
    const { overloadKg } = SA.V.stats(v, { deferHeat: true });
    if (!overloadKg) return null;
    const warning = h('p', { class: 'warn bad' }, SA.Config.text('editor_up_overload', SA.loadMass(overloadKg)));
    // 只在确定会超重的付款页试拆。每件分别从同一份升级后副本出发，不建议拆受损件、
    // 会折价的强化件、当前升级目标、带侧挂的支点或会令其他模块悬空的装甲。
    const choices = [];
    SA.V.each(v, (cell, r, c, layer) => {
      if (M[cell.id].cat !== 'structure' || !M[cell.id].armor || cell.lv || cell.hp <= 0 || SA.isUnique(cell) ||
          list.some(o => o.layer === layer && o.r === r && o.c === c)) return;
      const test = SA.V.clone(v), removed = SA.V.remove(test, layer, r, c);
      if (!removed.ok || removed.removed.length !== 1 || !SA.V.stats(test, { deferHeat: true }).canDeploy) return;
      choices.push({ name: M[cell.id].name, r, c, kg: SA.weightOf(cell) });
    });
    if (choices.length) {
      warning.append(h('strong', { class: 'trim-title' }, SA.Config.text('load_parts')));
      for (const { name, r, c, kg } of choices.sort((a, b) => a.kg - b.kg).slice(0, 2)) {
        warning.append(h('span', { class: 'trim-part' }, `${name} · ${where(r, c)} · −${SA.tons(kg)}`));
      }
    }
    return warning;
  }
  // 单件升级涉及稀有锭、超重或资金不足时，先展示新材料和属性变化。
  function upLines(cell, u) {
    // 只换材质，保留现有耐久等级和专项改造。满水增重只在确有扩容的零件上提示。
    const next = { ...cell, mt: u.to };
    const m0 = SA.modForVehicle(cell, veh()), m1 = SA.modForVehicle(next, veh());
    const value = (m, part, key) => {
      if (key === 'load') return SA.tons(m.load);
      if (key === 'supply') return SA.Phys.fmtPower(m.supply);
      if (key === 'cool') return SA.Phys.fmtHeatRate(m.cool);
      return key === 'hp' ? SA.V.maxHp(part, veh()) : m[key];
    };
    const diff = [[SA.Config.text("editor_5ad0c596f2dc"), 'hp'], [SA.Config.text("editor_30e1196888bd"), 'dmg'], [SA.Config.text("editor_c9f16bb1e9d3"), 'supply'], [SA.Config.text("battle_327b54d04f71"), 'water'], [SA.Config.text("editor_6cac16b39789"), 'cool'], [SA.Config.text("editor_2a28bc59be31"), 'ram'], [SA.Config.text("editor_d1cffb2453cb"), 'punch'], [SA.Config.text("editor_6fd9e54a0016"), 'load'], [SA.Config.text("editor_c18d8f09cb26"), 'armor']]
      .filter(([, k]) => m0[k]).map(([n, k]) => `${n} ${value(m0, cell, k)} → ${value(m1, next, k)}`);
    if (m1.water > m0.water) diff.push(SA.Config.text('editor_up_water_load', SA.loadMass(m1.water - m0.water)));
    return [h('div', { class: 'dlg-item' }, SA.SPR.moduleCanvas(cell.id, 1, u.to), h('div', {}, h('b', {}, M[cell.id].name), ' ', SA.CampUI.matChip(u.to),
      h('div', { class: 'muted' }, diff.join(' · ')))),
      u.mat.ingot ? h('p', { class: 'muted' }, SA.Config.text("editor_285778663729", `${SA.INGOTS[u.mat.ingot].name}`, `${(d().ingots[u.mat.ingot] || 0) - 1}`)) : null,
      h('p', { class: 'muted' }, SA.Config.text("editor_c71321d5beac"))];
  }
  function upTracks(touch) {
    const info = S.trackGroupUpInfo?.();
    if (!info || info.max) { say(SA.Config.text('editor_up_max'), true); return; }
    if (!info.ok) { say(`${M.track.name}：${info.why}`, true); return; }
    const list = info.targets.map(t => ({ ...t, u: { to: info.to, mat: info.mat, cost: info.cost } }));
    const warning = upgradeLoadWarning(list);
    pay({
      title: SA.Config.text("editor_7e10b9ed146f", `${info.mat.name}`),
      amount: info.cost,
      okLabel: SA.Config.text("editor_1adfa1565dd1", `${info.mat.name}`),
      confirm: touch || !!warning,
      lines: [warning, ...upLines(info.targets[0].cell, { to: info.to, mat: info.mat, cost: info.cost })],
      onPaid: () => {
        const res = S.upgradeAllTracks?.(false);
        if (!res) return;
        SA.WarAudio?.ui('upgrade');
        upFlash(res.targets);
        say(res.count > 1 ? `全部 ${res.count} 节履带已一键升级为【${res.mat.name}】` : SA.Config.text("editor_8e4ff009357b", `${M.track.name}`, `${res.mat.name}`));
        changed();
      },
    });
  }
  function downTracks() {
    const res = S.downgradeAllTracks?.();
    if (!res) return;
    SA.WarAudio?.ui('remove');
    upFlash(res.targets);
    const en = isEn();
    say(en
      ? `Downgraded ${res.count} track(s) to ${res.mat.name} (refunded ${res.refundCount}× ${res.refundName})`
      : `已将 ${res.count} 节履带一键降级为【${res.mat.name}】，返还 ${res.refundName} ×${res.refundCount}`);
    changed();
  }
  function upOne(o, touch) {
    const cell = o.cell;
    if (cell.id === 'track') { upTracks(touch); return; }
    const u = upCheck(cell);
    if (!u.ok) { say(`${fullName(cell.id, cell.mt || 1)}：${u.why}`, true); return; }
    const warning = upgradeLoadWarning([{ ...o, u }]);
    pay({ title: SA.Config.text("editor_7e10b9ed146f", `${u.mat.name}`), amount: u.cost, okLabel: SA.Config.text("editor_1adfa1565dd1", `${u.mat.name}`),
      // 升级到乌兹钢/以太合金无需二次确认界面，点击直接锻造完成（仅保留触屏与超重预警确认）。
      confirm: touch || !!warning, lines: [warning, ...upLines(cell, u)],
      onPaid: () => {
        if (!S.upgradeMaterial(cell, u)) return;
        SA.WarAudio?.ui('upgrade');
        upFlash([o]);
        say(SA.Config.text("editor_8e4ff009357b", `${M[cell.id].name}`, `${u.mat.name}`));
        changed();
      } });
  }
  function downOne(o) {
    const cell = o.cell;
    if (cell.id === 'track') { downTracks(); return; }
    const info = S.matDownInfo?.(cell);
    if (!info?.ok) return;
    const res = S.downgradeMaterial?.(cell);
    if (!res) return;
    SA.WarAudio?.ui('remove');
    upFlash([o]);
    const en = isEn();
    say(en
      ? `${M[cell.id].name} downgraded to ${res.mat.name} (refunded 1× ${res.refundName})`
      : `${M[cell.id].name} 已降级为【${res.mat.name}】，返还 ${res.refundName} ×1`);
    changed();
  }
  function upAll() {
    const p = upPlan();
    if (!p) { say(SA.Config.text('editor_up_none'), true); return; }
    const count = new Map();
    for (const x of p.list) count.set(x.cell.id, (count.get(x.cell.id) || 0) + 1);
    pay({ title: SA.Config.text('editor_up_all_title'), amount: p.cost, okLabel: SA.Config.text('editor_up_all_ok', p.to),
      lines: [upgradeLoadWarning(p.list), h('p', { style: 'margin-top:0' }, SA.Config.text('editor_up_all_body', `${p.list.length}`, p.from, p.to)),
        h('p', {}, [...count].map(([id, n]) => `${M[id].name}${n > 1 ? ` ×${n}` : ''}`).join('、')),
        h('p', { class: 'muted' }, SA.Config.text('editor_up_all_note'))],
      onPaid: () => {
        const done = p.list.filter(x => S.upgradeMaterial(x.cell, x.u));
        if (done.length) SA.WarAudio?.ui('upgrade');
        upFlash(done);
        say(SA.Config.text('editor_up_all_done', `${done.length}`, p.to));
        changed();
      } });
  }

  // 非武器改装每级增加耐久和重量。武器只开放材质升级，旧车已有等级保留。
  function upgrade(cell) {
    const lv = (cell.lv || 0) + 1, cost = SA.upCost(cell.id, lv), name = SA.upName(cell.id);
    pay({ title: SA.Config.text("editor_3dfbde750776", `${name}`), amount: cost, okLabel: SA.Config.text("editor_404bae5773c3", `${name}`),
      lines: [upgradeLoadWarning([st.pick]), h('p', { style: 'margin-top:0' }, SA.Config.text("editor_2a7bbb092bcc", `${M[cell.id].name}`, `${lv}`, `${Math.round(SA.upHp(cell.id) * 100)}`, SA.tons(SA.K.UP_KG))),
        h('p', { class: 'muted' }, SA.Config.text("editor_ac9c5c11c338"))],
      onPaid: () => {
        S.upgradeCell(cell, lv);
        SA.WarAudio?.ui('upgrade');
        st.pick = null;
        say(SA.Config.text("editor_4ea9417c56d2", `${M[cell.id].name}`, `${name}`, `${'▲'.repeat(lv)}`));
        changed();
      } });
  }

  // 专项改造与原附加装甲共用现有菜单和支付入口；说明同时展示能力增益与腿部降速代价。
  function refit(cell) {
    const level = SA.refitLevel(cell) + 1;
    if (!SA.refitKind(cell.id) || cell.hp <= 0 || level > K.UP_MAX) return;
    if (!SA.V.bipedOf(veh())) { say('专项改造仅限双足，请先移到双足底盘上。', true); return; }
    const info = SA.refitInfo(cell, level);
    pay({ title: info.name, amount: info.cost, okLabel: `${info.name} ${level} 级`,
      lines: [h('p', { style: 'margin-top:0' }, `${M[cell.id].name} · ${info.name} ${level} 级：${info.text}`),
        h('p', { class: 'muted' }, '专项改造不增加重量；拆回仓库仍保留改造等级。')],
      onPaid: () => {
        if (!S.refitCell(cell, level)) return;
        say(`${M[cell.id].name} · ${info.name} ${level} 级`);
        changed();
      } });
  }
  // 拖动预览、挂点检查和实际取件必须使用同一件库存。
  const stockCell = key => S.stockOptions(kid(key), kmt(key)).find(cell => stockKey(cell) === key) || null;

  // 库存拖放、试摆和付款前复核共享同一次换件算法。先腾空会被替换的实物，保留其余挂件。
  function placement(key, sp, item) {
    const id = kid(key), layer = SA.V.layerOf(id), v = veh(), { r, c } = sp;
    if (!SA.V.boxInRegion(v, r, c, sp.w, sp.h)) return { error: SA.Config.text("vehicle_bd09be8e512a") };
    let cur = sp.hits.length === 1 ? sp.hits[0] : null;
    // 无货模板只作比较。压到同款实物不能把已经安装的零件拆回仓库。
    if (cur && stockKey(cur.cell) === key) return { same: cur };
    if (cur && hurt(cur.cell)) return { hurt: cur, error: SA.Config.text("editor_3d2872b94543", M[cur.cell.id].name) };
    const clash = M[id].layer === 'chassis' ? SA.V.chassisClash(v, id, cur) : [];
    // 自由车间换底盘本就会整组退回异型底盘。正对两段履带时也只允许覆盖这批退库件。
    if (sp.hits.length > 1 && (!st.freeWorkshop || !sp.hits.every(hit => clash.some(o => o.cell === hit.cell))))
      return { error: SA.Config.text("editor_3c28233de0ef") };
    // 偏放只压到其中一段时，预览和退库也按整组计数。
    if (st.freeWorkshop && cur && cur.cell.id === clash[0]?.cell.id) {
      clash.unshift(cur);
      cur = null;
    }
    const damaged = clash.find(o => hurt(o.cell));
    if (damaged) return { error: SA.Config.text("editor_00b2f48b7a4e", M[damaged.cell.id].name) };
    const test = SA.V.clone(v);
    if (cur) test[layer][cur.r][cur.c] = null;
    for (const o of clash) test.body[o.r][o.c] = null;
    const chk = SA.V.canPut(test, id, r, c, item);
    if (!chk.ok) return { error: chk.reason };
    test[layer][r][c] = item || SA.newCell(id, kmt(key));
    return { key, v, r, c, cur, clash, test, chk };
  }

  // 仅在落点或整车变化时重算。试摆不求整场热量曲线，不改变库存，也不把替换件当成额外加装。
  function comparePlacement(plan) {
    if (!plan.test || (!plan.chk.fit && !plan.chk.fireConflict)) return plan;
    const before = st.stats, after = SA.V.stats(plan.test, { deferHeat: true });
    const rate = s => Math.round(s.power * 100), speed = s => (s.topSpeed * K.KMH).toFixed(1);
    const old = plan.cur || plan.clash[0], changes = [];
    if (old) {
      const label = !plan.cur && plan.clash.length > 1 ? `${M[old.cell.id].name} ×${plan.clash.length}` : fullName(old.cell.id, old.cell.mt || 1);
      changes.push(`${label} → ${M[kid(plan.key)].name}`);
    }
    if (rate(before) !== rate(after) && (before.gunGroups || after.gunGroups))
      changes.push(SA.Config.text('editor_preview_reload', rate(before), rate(after)));
    if (speed(before) !== speed(after)) changes.push(SA.Config.text('editor_preview_speed', speed(before), speed(after)));
    // 只在试装新增了驾驶员不能兼顾的炮组时提醒切换，不把驾驶员人数当成安装上限。
    if (after.drivers && after.gunGroups > before.gunGroups && after.gunGroups > after.crewedGroups)
      changes.push(SA.Config.text(st.desktop ? 'editor_switch_preview' : 'editor_switch_preview_touch'));
    // 仓库里的实物可以先放在半成品上慢慢调整。商店快捷安装只在挂点合规且不会新增故障时提供。
    // 炮口净空警示优先保留。其它半成品问题仍沿用性能单新增问题提示。
    plan.warning = plan.chk.fireConflict ? plan.chk.fire.reason
      : plan.chk.fireWarning || after.problems.find(p => !before.problems.includes(p));
    plan.changes = changes.join('\n');
    plan.after = after;
    return plan;
  }

  // 画布松手只消耗实有库存。无库存时将试摆固定到该格，选择清单内的购买按钮才允许扣钱。
  function placeAt(key, hv, dragged = false) {
    const id = kid(key), v = veh(), layer = SA.V.layerOf(id), item = stockCell(key);
    const sp = workshopSpot(id, hv, v), { r, c } = sp;
    // 同时校验指针所在格和锚点。底盘自动吸附到底线时，点同列的天空也不能落件。
    if (st.first && st.build && (key !== st.sel || !overAnchor(hv, id))) return;
    if (st.armor) {
      if (!atStep(id, r, c) || sp.hits.length !== 1 || sp.hits[0].cell.id !== 'mg_s') return;
    } else if (st.first && (sp.hits.length || !SA.V.canPlace(v, id, r, c, item).ok)) return;

    const plan = placement(key, sp, item);
    if (plan.error) {
      say(plan.error, true, true);
      if (plan.hurt) { st.pick = { layer, r: plan.hurt.r, c: plan.hurt.c }; st.sel = null; renderDock(); }
      return;
    }
    // 直射炮冲突在车间保留为黄色警示，其它不合规位置仍不能从库存落件。
    if (item && !plan.same && !plan.chk.fit && !plan.chk.fireConflict) { say(plan.chk.reason, true, true); return; }
    st.layer = layer;
    if (!item) {
      if (!canPreview(key)) { say(SA.Config.text('editor_c7f346912802'), true, true); return; }
      if (plan.same || (!plan.chk.fit && !plan.chk.fireConflict)) { say(plan.same ? SA.Config.text('editor_9916d8c2dbd0') : plan.chk.reason, true, true); return; }
      if (catBlocksDrop(id, r, c)) return;
      beginDraft();
      const target = veh();
      editLayout(() => {
        if (plan.cur) { target[layer][plan.cur.r][plan.cur.c] = null; S.stashCell(plan.cur.cell); }
        for (const old of plan.clash) { target.body[old.r][old.c] = null; S.stashCell(old.cell); }
        const cell = SA.newCell(id, kmt(key)); cell.workshopTrial = true;
        if (id === 'track' || id === 'quad') {
          let exKey = null;
          SA.V.each(target, c2 => { if (!exKey && c2 && c2.id === id && c2.hp > 0) exKey = SA.chassisVariantKey?.(c2) || null; });
          const exInfo = exKey ? SA.chassisVariantInfo?.(exKey) : null;
          if (exInfo && exInfo.id === id) { cell.chassisVariant = exInfo.key; cell.look = exInfo.look; }
        }
        SA.V.mount(target, cell, r, c);
      });
      if (dragged && mobileDrawerMode()) setDrawer(null);
      st.offer = { layer, r, c };
      SA.WarAudio?.ui('move');
      st.sel = st.pick = st.hover = st.msg = null; st.up = false;
      changed(undefined, true);
      return;
    }
    // 连放时点同款仍可拆卸。从库存拖到同款上只收起虚影，不能误拆整组底盘。
    if (plan.same) {
      if (dragged && st.freeWorkshop) st.hover = null;
      else removeAt({ layer, r: plan.same.r, c: plan.same.c });
      return;
    }
    if (catBlocksDrop(id, r, c)) return;
    if (dragged && mobileDrawerMode()) setDrawer(null);
    installPlacement(plan);
  }

  // 货架出售的基础款才能试摆。驾驶舱、专属件和封存件仍按原规则处理。
  const canPreview = key => !st.first && !stageWorkbench() && !stockIdentity(key)
    && kmt(key) === SA.buyMt(kid(key)) && buyable(kid(key));

  function installPlacement({ key, v, r, c, cur, clash }) {
    const id = kid(key), mt = kmt(key), layer = SA.V.layerOf(id), m = M[id];
    const old = cur && cur.cell;
    const scrap = editLayout(() => S.installStock(v, id, r, c, mt, layer, cur, clash, stockIdentity(key)));
    SA.WarAudio?.ui('install');
    // 用完同款库存就收起模板；放上履带/四足底盘后立即选中它，让详情区马上呈现升材、降级、底盘改装与拆卸选项。
    st.sel = !stockIdentity(key) && stockCell(key) ? key : null;
    st.hover = null;   // 还有同款时保留连放，等指针移向下一格再显示预览。
    st.pick = (id === 'track' || id === 'quad') ? { layer, r, c } : null;
    // 射界遮挡已有黄色斜线。只有结构故障才提示出战前要接好。
    const iss = SA.V.issues(v).find(x => x.layer === layer && x.r === r && x.c === c && !isDirectFireIssue(x));
    if (!iss) upFlash([{ layer, r, c }]);
    const tail = iss ? SA.Config.text("editor_e44e4ef0bd8f", `${iss.reason}`) : '';
    if (!old && clash.length) {
      const first = clash[0].cell;
      say(SA.Config.text("editor_810554d54102", clash.length > 1 ? M[first.id].name : fullName(first.id, first.mt || 1),
        clash.length > 1 ? ` ×${clash.length}` : '', fullName(id, mt), tail), !!iss);
    } else say(old ? `${fullName(old.id, old.mt || 1)} → ${fullName(id, mt)}${scrap ? SA.Config.text("editor_e38600a070d0", `${money(scrap)}`) : ''}${tail}` : SA.Config.text("editor_68df3a1d02bf", `${m.name}`, `${tail}`), !!iss);
    changed(id);
  }

  function removeAt({ layer, r, c }) {
    const v = veh(), target = v[layer][r][c];
    if (lockedRemoval(target)) return;
    if (!stageWorkbench() && !S.rareSellUnlocked?.()) {
      const rareWreck = [target, layer === 'body' && v.side?.[r]?.[c]].find(x => x && !x.workshopTrial && x.hp <= 0 && (x.mt || 1) >= 5);
      if (rareWreck) {
        const en = isEn();
        say(en
          ? 'Cannot scrap Wootz/Aether parts before defeating Queen Victoria. Please repair first.'
          : '击败最终首领「维多利亚女王号」前禁止报废变卖乌兹钢/以太合金部件，请先修理后再拆下或降级返还材料。', true);
        return;
      }
    }
    const res = editLayout(() => S.removeVehicleCell(layer, r, c));
    if (!res.ok) { say(res.reason, true); return; }
    SA.WarAudio?.ui('remove', 3);
    const scrap = res.scrap;
    say(SA.Config.text("editor_bf55ef095f4a", `${res.removed.map(x => M[x.id].name).join('、')}`, `${scrap ? SA.Config.text("editor_f3fc623aa03e", `${money(scrap)}`) : ''}`));
    st.pick = null;
    changed();
  }

  // 放置检查（预览、提示、绿色可放区域共用）：底盘先按「换下冲突的旧底盘」算，和真正点下去的结果一致
  // 把车上的模块（锚点 from）搬到鼠标位置；压着一个模块就对调
  function moveTo(from, hv) {
    const v = veh(), cell = v[from.layer][from.r][from.c];
    if (!cell || fixedPart(cell)) return;
    const sp = SA.V.editorSpot(cell.id, hv, v, from);
    if (sp.r === from.r && sp.c === from.c) return;
    if (st.first && (sp.hits.length || dropBad(from, sp))) return;
    // 先在副本上检验，猫挡住时不移动车上实物，也不产生交换或库存变化。
    const check = SA.V.move(SA.V.clone(v), from.layer, from.r, from.c, sp.r, sp.c, { allowFireConflict: true });
    if (!check.ok) { if (check.reason) say(check.reason, true, true); return; }
    if (catBlocksDrop(cell.id, sp.r, sp.c)) return;
    const res = editLayout(() => SA.V.move(v, from.layer, from.r, from.c, sp.r, sp.c, { allowFireConflict: true }));
    if (!res.ok) { if (res.reason) say(res.reason, true, true); return; }
    const other = res.swapped && v[from.layer][from.r][from.c];
    SA.WarAudio?.ui('move');
    say(other ? SA.Config.text("editor_dfd679d1cff6", `${M[cell.id].name}`, `${M[other.id].name}`) : SA.Config.text("editor_d0d9887d9d2f", `${where(sp.r, sp.c)}`));
    st.pick = null;   // 移动完成即取消选中
    changed();
  }

  // 整车位移只改已装模块的锚点；失败或原地松开都不动库存、存档与选中状态。
  function moveWhole(dc) {
    const res = editLayout(() => SA.V.translate(veh(), dc));
    if (!res.ok) { if (res.reason) say(res.reason, true); return; }
    SA.WarAudio?.ui('move');
    st.pick = null;
    say(SA.Config.text('editor_whole_move_done'));
    changed();
  }

  function repair(cells, refill = 0) {
    const cost = cells.reduce((a, x) => a + S.repairCost(x), refill);
    const smithy = S.freeRepairIfBroke(cells);
    if (smithy) {
      st.pick = null; changed();
      if (SA.UI.smithyRescue) SA.UI.smithyRescue();
      else SA.UI.toast(SA.Config.text('ui_smithy_free_repair'));
      return;
    }
    pay({ title: SA.Config.text("arena_a0b0db2e55b8"), amount: cost, okLabel: SA.Config.text("arena_a0b0db2e55b8"), confirm: false, lines: [SA.UI.repairList(cells)],
      onPaid: () => {
        S.repairCells(cells, !!refill);
        SA.WarAudio?.ui('repair');
        st.pick = null; say(SA.Config.text(refill ? 'editor_ready_paid' : 'editor_d21ee9fa97e4', money(cost))); changed();
      } });
  }

  // 单买只入库；蓝图报价购买已摆好的试装件，整批交易使用同一个付款快照。
  function buyOne(id) {
    if (!buyable(id)) return;
    pay({ title: fullName(id, SA.buyMt(id)), amount: SA.buyPrice(id), okLabel: SA.Config.text('editor_buy_one'), confirm: false,
      onPaid: () => { S.addInv(id, 1, SA.buyMt(id)); changed(); } });
  }
  const trialPrice = list => list.reduce((sum, item) => sum + SA.buyPrice(item.cell.id), 0);
  function deploy() {
    const pending = trials();
    if (!pending.length) { SA.nav('arena'); return; }
    const amount = trialPrice(pending), short = amount - rawState.d.money;
    const text = SA.Config.text.bind(SA.Config);
    const draft = st.draft, snapshot = JSON.stringify(draft);
    const current = () => SA.current === 'garage' && st.draft === draft && JSON.stringify(draft) === snapshot;
    SA.UI.dialog(text('editor_trial_title'), [
      h('p', {}, text('editor_trial_total', pending.length, money(amount))),
      short > 0 ? h('p', { class: 'warn' }, text('editor_trial_short', money(short))) : null,
    ], [
      { label: text(short > 0 ? 'editor_trial_finance' : 'editor_trial_buy', money(amount)), primary: true,
        onClick: () => { if (current()) buyTrials(pending, () => SA.nav('arena')); } },
      { label: text('editor_trial_discard'), onClick: () => {
        if (!current()) return;
        // 已付件和移动操作早已写入实车；只在明确放弃后离开本次试装副本。
        SA.nav('arena');
      } },
    ], text('editor_trial_back'));
  }
  function buyTrials(list = trials(), after) {
    if (!list.length) return;
    const draft = st.draft, snapshot = JSON.stringify(draft), assets = realAssets();
    const amount = trialPrice(list);
    const valid = () => SA.current === 'garage' && st.draft === draft && JSON.stringify(draft) === snapshot && realAssets() === assets
      && list.every(({ cell, layer, r, c }) => veh()[layer][r][c] === cell && cell.workshopTrial && canPreview(stockKey(cell)));
    pay({ title: SA.Config.text(list.length > 1 ? 'editor_buy_all' : 'editor_buy_one'), amount,
      okLabel: SA.Config.text(list.length > 1 ? 'editor_buy_all' : 'editor_buy_one'), confirm: false, beforePay: valid,
      onPaid: () => {
        for (const { cell } of list) delete cell.workshopTrial;
        const lastChassis = [...list].reverse().find(x => x.cell && (x.cell.id === 'track' || x.cell.id === 'quad'));
        if (lastChassis) st.pick = { layer: lastChassis.layer, r: lastChassis.r, c: lastChassis.c };
        st.offer = st.hover = null;
        // 付款是历史边界，撤销只能退回已付清的实物，不能退还购买款。
        const history = S.workshopHistory();
        st.history = Object.fromEntries(Object.entries(history).map(([key, fn]) => [key, (...args) => rawState.withWorkshopDraft(st.draft, () => fn(...args))]));
        changed();
        after?.();
      } });
  }

  // 点选时先保持原行的位置，转到横屏时也要露出整组按钮。
  function revealTrade(before, tapY) {
    const choice = invEl.querySelector('.inventory-choice');
    if (!choice) return;
    if (before) {
      const view = landscapeScrollEl.getBoundingClientRect();
      const box = choice.getBoundingClientRect(), height = box.height - before.height;
      const below = view.bottom - before.bottom;
      st.tradeAbove = below < height && before.top - view.top > below;
      landscapeScrollEl.scrollTop += box.top - before.top + (st.tradeAbove ? height : 0);
    }
    choice.scrollIntoView({ block: 'nearest' });
    // 短清单可能没有足够的滚动余量。若买卖键移到了原点击处，就把它们换到选件另一侧。
    if (before) {
      const box = choice.getBoundingClientRect();
      if (tapY < box.bottom - before.height) st.tradeAbove = false;
      else if (tapY >= box.top + before.height) st.tradeAbove = true;
      choice.classList.toggle('above', st.tradeAbove);
    }
  }
  function selectInv(key, event) {
    if (st.noClick) return;
    if (st.first && st.build) return;
    const keyboard = event?.detail === 0;
    const before = landscapeQuery.matches && !st.first && event?.currentTarget?.getBoundingClientRect();
    st.tradeAbove = false;
    st.hover = null;
    st.sel = st.sel === key ? null : key;
    SA.WarAudio?.ui(st.sel ? 'pick' : 'click');
    st.pick = null; st.up = false;
    if (st.sel) {
      st.layer = SA.V.layerOf(kid(key));
      // 移动端选中准备安装的零件后自动收起右侧零件抽屉，把一整块中央蓝图留给手指落件。
      if (mobileDrawerMode() && st.drawer === 'right') setDrawer(null);
      // 选中清单部件时立即预检当前车体框架硬限制（武器位满/不许可/锅炉超阶/无近战位），直接于右上角响警报提示原因。
      if (!st.first && !stageWorkbench()) {
        const hullErr = SA.V.hullModuleIssue?.(veh(), kid(key), stockCell(key));
        if (hullErr) say(hullErr, true, true);
      }
    }
    renderAll();
    if (before && st.sel) revealTrade(keyboard ? null : before, event.clientY);
    if ((learningCannon() && st.sel === 'cannon_s') || st.armor) guideWorkshop();
    if (keyboard && st.sel && !st.shop && !stageWorkbench() && stockCell(key) && cycleFit(0)) {
      cv.tabIndex = -1;
      cv.focus({ preventScroll: true });
    }
  }

  // 键盘按行循环浏览可安装的空位，落件仍走指针共用的安装校验。不能用键盘误购或替换旧件。
  function cycleFit(step) {
    const { spots } = fitHints(veh(), st.sel);
    if (!spots.length) return false;
    const i = spots.indexOf(st.hover);
    st.hover = spots[i < 0 || !step ? 0 : (i + step + spots.length) % spots.length];
    // 仅在缩放使选中格超出可见范围时才恢复全车视图。
    const x = (PADX + st.hover.fc * C) * st.zoom + st.panX;
    if (x < C || x > W - C || st.hover.fr * st.zoom < K.ROWS * (st.zoom - 1)) centerView();
    return true;
  }

  // ---------- 黄铜铭牌（画布左上角）：车名、评分、状态、一键修理；展开看性能条 ----------
  function damagedCells() {
    const out = [];
    SA.V.each(veh(), (cell) => { if (cell.hp < SA.V.maxHp(cell)) out.push(cell); });
    return out;
  }
  // 小炮装好即揭示装填行。讲解结束或已推进到下一场后，即使换炮也保留。
  // 关卡拼装台始终展示完整性能，不加载玩家教程，也不依赖正式档的教学进度。
  const showReload = s => stageWorkbench() || !d().opening || lessonStage() >= 2 || SA.Guide.seen('garage.reload') ||
    !!SA.V.countIds(veh()).cannon_s || (s.boilers && s.demand >= s.supply * 1.5);

  // 性能单只常驻驾驶员人数，分工规则留在悬停说明中。
  function crewRow(s) {
    if (stageWorkbench() || st.first || lessonStage() < 3 || !s.gunGroups || (s.drivers <= 1 && s.gunGroups === 1)) return null;
    const row = h('div', { class: 'ed-sheet-row', 'data-stat': 'crew' },
      h('span', {}, SA.Config.text('editor_drivers', s.drivers)));
    return SA.PX.ui.tip(row, () => [h('div', { class: 'tp-ks' }, SA.Config.text('crew_tip', s.drivers))]);
  }

  // 桌面性能单贯穿所有关卡。仅首次组装逐步揭示属性、锁定部件和出战入口。
  function desktopPlate(nameIn, s, UI) {
    const ready = st.build ? S.openingReady(s) : s.canDeploy;
    const tight = s.boilers && s.demand > s.supply;
    const severe = s.boilers && s.demand >= s.supply * 1.5;
    leverEl.replaceChildren();
    sheetEl.classList.toggle('blank', st.first && !s.chassis);
    if (st.first && !s.chassis) return;
    if (ready || !st.first) {
      plateEl.append(h('div', { class: 'first-name' + (!ready ? ' invalid' : tight ? ' tight' : '') }, nameIn, ready ? h('i', { 'aria-hidden': true }) : null));
    }
    if (!st.first || (ready && (!st.build || SA.Guide.seen('garage.name')) && !learningCannon() && !st.armor)) {
      leverEl.append(UI.btn(SA.Config.text('editor_b6a22acb6784'), { kind: st.build && !ready ? 'off' : 'pri', onclick: () => {
        if (st.first && st.build) SA.Guide.clear('until');
        deploy();
      } }));
    }
    const stats = h('div', { class: 'px-stats' });
    const row = (k, label, val, pct) => {
      const meter = UI.meter({ k, name: SA.Config.text(label), val, pct: Math.min(1, pct),
        bad: k === 'weight' ? !!s.overloadKg : severe && ['power', 'speed', 'reload'].includes(k), caution: k === 'power' && tight }, { w: 50 });
      // 条内普通文字保留单位，用描边保证在彩色条面上也能读清。
      meter.children[2].textContent = val;
      meter.dataset.stat = k;
      meter.classList.toggle('power-severe', !!severe && ['power', 'speed', 'reload'].includes(k));
      if (severe && k === 'speed') meter.append(h('span', { class: 'power-stop-note' }, SA.Config.text('editor_no_speed')));
      stats.append(k === 'reload' ? SA.UI.reloadTip(meter, s, veh()) : k === 'weight' && !st.first ? SA.UI.loadTip(meter, s) : meter);
    };
    if (s.boilers || !st.build) row('power', 'editor_c9f16bb1e9d3', SA.UI.powerReading(s), s.supply ? s.demand / s.supply : 0);
    // 双足腿件有质量，但不占底盘承重。载重条与出战校验都按满水载重计算。
    row('weight', 'editor_load', st.first ? SA.tons(s.loadKg) : SA.UI.loadReading(s), s.load ? s.loadKg / s.load : 0);
    if (s.boilers) row('speed', 'arena_0e14d148b46b', SA.kmh(s.topSpeed), s.topSpeed / 100);
    if (showReload(s)) row('reload', 'editor_reload', Math.round(s.power * 100) + '%', s.power);
    if (!d().opening || lessonStage() >= 3 || s.tanks) {
      stats.append(SA.UI.heatMeter(s));
    }
    plateEl.append(stats);
    const stock = supplyRow();
    if (stock) plateEl.append(stock);
    const crew = crewRow(s);
    if (crew) plateEl.append(crew);

    if (!st.first) {
      for (const p of s.problems) plateEl.append(h('div', { class: 'px-hand px-prob' }, p));
    }
    const item = st.pick ? veh()[st.pick.layer][st.pick.r][st.pick.c] : st.sel && !st.first && stockCell(st.sel);
    if (!item) { if (!st.first) plateEl.append(ctxEl); return; }
    const m = SA.mod(item);
    const detail = (key, value) => h('div', { class: 'ed-sheet-row' }, SA.Config.text(key), h('b', {}, value));
    plateEl.append(h('details', { class: 'first-detail', open: true },
      h('summary', {}, SA.uniqueRule(item)?.name || M[item.id].name),
      m.dmg || m.mineDamage ? detail('editor_30e1196888bd', m.pellets ? `${m.dmg} × ${m.pellets}` : m.dmg || m.mineDamage) : null,
      m.quenchTime ? detail('ui_armory_quench_label', `${m.quenchTime} s`) : null,
      detail('editor_5ad0c596f2dc', hpReading(item) + '/' + SA.V.maxHp(item)),
      st.first ? null : detail('editor_weight', SA.tons(SA.weightOf(item))),
      SA.CampUI.matChip(item.mt || 1),
      st.first ? null : ctxEl,
      m.desc ? h('div', { class: 'part-description' }, m.desc) : null));
  }

  // 报价只含价格和黄色购买键，保持在最后选中或落下的试装件旁。
  function renderTrialOffer(pending) {
    st.quote?.remove(); st.quote = null;
    const pick = st.pick || st.offer;
    const item = pending.find(o => pick && o.layer === pick.layer && o.r === pick.r && o.c === pick.c) || (pending.length === 1 ? pending[0] : null);
    if (!item) return;
    st.quote = h('div', { class: 'ed-trial-quote' },
      h('b', { class: 'gold' }, money(SA.buyPrice(item.cell.id))),
      h('button', { class: 'btn small primary', 'data-page-key': 'fit:' + stockKey(item.cell), onclick: () => buyTrials([item]) }, SA.Config.text('editor_buy_one')));
    st.quoteItem = item;
    stage.append(st.quote);
    positionTrialOffer();
  }
  // 使用绘制、触摸坐标完全相同的变换，平移与缩放时只更新位置，不重建按钮。
  function positionTrialOffer() {
    if (!st.quote || !st.quoteItem) return;
    const item = st.quoteItem, rect = cv.getBoundingClientRect(), parent = stage.getBoundingClientRect(), f = SA.fp(item.cell.id);
    const left = rect.left - parent.left + (st.panX + (PADX + (item.c + f.w) * C) * st.zoom) * rect.width / W;
    const top = rect.top - parent.top + (viewY() + item.r * C * st.zoom) * rect.height / cv.height;
    st.quote.style.left = Math.max(0, Math.min(parent.width - 145, left)) + 'px';
    st.quote.style.top = Math.max(0, Math.min(parent.height - 42, top)) + 'px';
  }

  function renderPlate() {
    // 关卡工具页可提供只读进化范围诊断；画布、摆放与普通玩家性能单仍使用原车。
    repairEl.innerHTML = '';
    const repairAll = repairButton(compactQuery.matches);
    const pending = trials();
    // 批量购买紧邻维修左侧，两项共用底部操作行。
    if (pending.length > 1) repairEl.append(h('button', { class: 'btn small primary ed-buy-all', 'data-page-key': 'editor:buy-all', onclick: () => buyTrials() },
      SA.Config.text('editor_buy_all'), ' ', money(trialPrice(pending))));
    if (repairAll) repairEl.append(repairAll);
    renderTrialOffer(pending);
    const diagnosis = SA.WorkbenchDiagnostics?.(veh());
    sheetDiagnosis = diagnosis || null;
    const s = diagnosis?.stats || st.stats, sheetVehicle = diagnosis?.vehicle || veh(), UI = SA.PX.ui;
    plateEl.innerHTML = '';
    const nameIn = h('input', { type: 'text', class: 'plate-name px-sk px-sk-brass', value: veh().name, maxLength: 20, 'aria-label': SA.Config.text("editor_9f9462db7694"),
      onchange: () => { S.renameVehicle(st.first && !nameIn.value.trim() ? SA.RULES.initial.vehicleName : nameIn.value); nameIn.value = veh().name; S.save(); } });
    if (st.desktop) { desktopPlate(nameIn, s, UI); return; }
    // 拿着库存里的零件：算一遍装上以后的数，性能单上用棋盘点标出变化
    let preview = null;
    if (st.offer?.stats === s && st.sel === st.offer.key) preview = st.offer.after;
    else if (st.sel) {
      const stock = stockCell(st.sel);
      if (stock) { try { preview = SA.V.statsWith(sheetVehicle, stock.id, stock.mt, stock); } catch (e) { preview = null; } }
    }
    plateEl.append(...[
      nameIn,
      diagnosis?.summary,
      h('div', { class: 'ed-sheet-row' }, h('span', {}, SA.Config.text("editor_9566c6f70a0d"), UI.num(s.rating)), s.problems.length ? UI.hand(SA.Config.text("editor_1e9ad60f3353", `${s.problems.length}`), 15) : h('span', { class: 'px-small' }, SA.Config.text("editor_4163fd6a7d4d"))),
      SA.UI.pxStats(diagnosis?.displayStats || s, sheetVehicle, preview, showReload(s)),
      supplyRow(),
      crewRow(s)].filter(Boolean));
    // 触屏的出战按钮放在工单右端，首车装齐前禁用。
    leverEl.innerHTML = '';
    const assembling = d().opening?.phase === 'build';
    leverEl.append(UI.btn(SA.Config.text("editor_b6a22acb6784"), { kind: assembling && !S.openingReady(s) ? 'off' : 'pri', sm: true, title: SA.Config.text("editor_3bdaf5a7cc79"), onclick: deploy }),
      ...(s.canDeploy ? [] : [h('div', { class: 'px-hand px-prob ed-exit-warn', title: s.problems.join('\n') },
        s.overloadKg ? SA.Config.text('editor_over_limit', SA.loadMass(s.overloadKg)) : SA.Config.text("editor_c196582c3cc5", `${s.problems.length}`))]));
  }

  // 窄屏使用一个切层键，图标下写当前层，读屏与悬停时说明按下后切到哪一层。
  function layerButton(compact) {
    const side = st.layer === 'side', next = side ? 'body' : 'side';
    const bodyLabel = SA.Config.text("editor_9155623ce3b0"), sideLabel = SA.Config.text("editor_edc7ed624d70");
    const change = () => {
      st.layer = next;
      st.pick = null;
      if (st.sel && SA.V.layerOf(kid(st.sel)) !== next) st.sel = null;
      renderAll();
    };
    if (!compact) return SA.PX.ui.toggle(bodyLabel, sideLabel, side, change);
    const title = SA.Config.text('editor_switch_layer', side ? bodyLabel : sideLabel);
    return h('button', { class: `btn small ed-layer ${side ? 'on' : ''}`, title, 'aria-label': title, 'aria-pressed': String(side), onclick: change },
      h('span', { 'aria-hidden': true }, '⇄'), SA.Config.text(side ? 'editor_layer_side' : 'editor_layer_body'));
  }
  // 横屏若在看性能单，打开蓝图也要把清单切到眼前。切换目录后从第一行开始。
  function setDock(k) {
    hideUpgradeTip();
    st.dock = k; st.sel = st.pick = st.bp = st.msg = null; st.up = false;
    if (k !== 'hulls') st.hullInspect = null;
    if (k !== 'hulls' && k !== 'mods') { st.expandMode = false; if (st.weaponOrderOpen) { cancelWeaponDrag(); st.weaponOrderOpen = false; st.weaponOrderHover = null; } }
    if (mobileDrawerMode()) setDrawer('right');
    else if (landscapeQuery.matches) setLandscapePane('parts');
    renderAll(); invEl.scrollTop = 0;
    if (!mobileDrawerMode() && landscapeQuery.matches) landscapeScrollEl.scrollTop = 0;
  }
  function renderLicenseCrest() {
    if (!licCrestEl) return;
    const showLic = !st.first && !stageWorkbench() && SA.S.licenseLevel;
    licCrestEl.hidden = !showLic;
    if (!showLic) return;
    const en = isEn();
    const licLv = SA.S.licenseLevel();
    const licInfo = SA.S.licenseInfo(licLv);
    const licPending = SA.S.pendingLicenses?.() || [];
    const crestLv = licInfo?.level || 1;
    const crestSrc = SA.CrestPx ? SA.CrestPx.crestUrl(crestLv) : (licInfo?.crest || 'assets/crest-lv1.png');
    const waxSrc = SA.CrestPx ? SA.CrestPx.waxUrl() : 'assets/royal-wax-seal.png';
    licCrestEl.className = `ed-lic-crest lv-${licLv}${licPending.length ? ' has-mail' : ''}${licLv === 0 ? ' is-unearned' : ''}`;
    licCrestEl.style.setProperty('--lic-c', licInfo?.color || '#7c8894');
    licCrestEl.title = licPending.length
      ? (en ? 'New Royal License Ready — Click to Unseal!' : '有新的皇家资格证来函 · 点击拆封盖印！')
      : (en ? 'Royal Heraldic Crests & Licenses' : '点击瞻仰五级皇家盾徽与执业资格证');
    licCrestEl.onclick = () => (licPending.length ? openLicenseCertModal(licPending[0]) : openLicenseBookModal());
    licCrestEl.innerHTML = '';
    licCrestEl.append(
      h('span', { class: 'crest-frame' },
        h('img', { class: 'crest-img', src: crestSrc, alt: licInfo ? (en ? licInfo.sealEn : licInfo.seal) : '' }),
        licPending.length ? h('span', { class: 'crest-mail-pip' },
          sealImage(waxSrc)) : null),
      h('span', { class: 'crest-ribbon' },
        licInfo
          ? `${licInfo.roman} ${en ? licInfo.nameEn : licInfo.name}`
          : (en ? 'No Crest' : '查看盾徽')));
  }
  // 切换只改当前视图和按键状态，不重建库存、触点、图纸或撤销栈。
  function toggleChem() {
    if (!document.querySelector('#modal').hidden || workshopCats?.isActive?.()) return;
    st.chem = !st.chem;
    st.chemButton.setAttribute('aria-pressed', String(st.chem));
    st.chemButton.classList.toggle('on', st.chem);
  }

  function renderView() {
    const hadMobileTools = licCrestEl.parentElement === viewEl;
    viewEl.innerHTML = '';
    if (st.history) st.undoButton.hidden = !st.history.available();
    const mobile = mobileDrawerMode();
    const compact = !stageWorkbench() && (compactQuery.matches || (bpOpen() && narrowTools.matches));
    viewEl.classList.toggle('compact-tools', compact);
    const en = isEn();
    renderLicenseCrest();
    // 盾徽、撤销和原有视图工具共用一条可滑动的工具栏，横竖屏切换不改变点击回调。
    if (mobile) {
      viewEl.append(licCrestEl);
      if (helpEl) viewEl.append(helpEl);
      if (st.undoButton) viewEl.append(st.undoButton);
    } else if (hadMobileTools) {
      stage.insertBefore(licCrestEl, tipEl);
      if (helpEl) stage.append(helpEl);
      if (st.undoButton) stage.append(st.undoButton);
    }

    const v = veh(), hull = SA.V.hullOf?.(v);
    const canExpand = !st.first && !stageWorkbench() && hull && !hull.free && !v.unframed && SA.S.hullExpandCap;
    const expCnt = canExpand ? (SA.S.hullExpandedList(hull.id).length) : 0;
    const expCap = canExpand ? SA.S.hullExpandCap() : 0;
    const expBtn = canExpand ? h('button', {
      type: 'button',
      class: `btn small bp-btn hull-expand-btn${st.expandMode ? ' on' : ''}`,
      'aria-pressed': String(!!st.expandMode),
      title: en ? 'Expand build space around this hull with coins' : '花费英镑为当前车体框架扩增空间',
      onclick: () => { st.expandMode = !st.expandMode; if (st.expandMode) { cancelWeaponDrag(); st.weaponOrderOpen = false; st.weaponOrderHover = null; } st.sel = st.pick = null; st.up = false; renderAll(); }
    }, `⊞ ${en ? 'Expand Space' : '扩增空间'} ${expCnt}/${expCap}`) : null;

    const wGroups = (!st.first && !stageWorkbench() && SA.V.weaponGroups) ? SA.V.weaponGroups(v) : [];
    const weaponOrderBtn = wGroups.length ? h('button', {
      type: 'button',
      class: `btn small bp-btn weapon-order-btn${st.weaponOrderOpen ? ' on' : ''}`,
      'aria-pressed': String(!!st.weaponOrderOpen),
      title: en ? 'Set default starting weapon (gold frame) and 1–N hotkey order' : '设定进战默认第一门武器（金框）并拖动调整 1–N 火炮顺序',
      onclick: () => setWeaponOrderOpen(!st.weaponOrderOpen)
    }, h('span', { class: 'wo-btn-star', 'aria-hidden': 'true' }, '★'),
      compact ? (en ? 'Order' : '炮序') : (en ? 'Weapon Order' : '默认武器')) : null;

    if (st.chemButton) st.chemButton.remove();
    st.chemButton = SA.chemPreview && S.previewOnly && st.freeWorkshop && !st.first && !st.build &&
      h('button', { type: 'button', class: `btn small bp-btn ed-chem${st.chem ? ' on' : ''}`,
        'aria-keyshortcuts': 'V', 'aria-pressed': String(!!st.chem), onclick: toggleChem }, 'V');
    // 宽屏许可盾徽占左上角，沿用右下空位。触屏抽屉则跟随可滚动工具栏。
    if (st.chemButton && !mobile) stage.append(st.chemButton);
    viewEl.append(...[
      mobile && st.chemButton,
      has('side') ? layerButton(compact) : null,
      weaponOrderBtn,
      expBtn,
      bpOpen() ? h('button', { class: `btn small bp-btn bp-switch ${st.dock === 'bps' ? 'on' : ''}`,
        title: SA.Config.text(st.dock === 'bps' ? 'editor_7cd3fb74211c' : 'editor_3dff92be0c24'),
        'aria-pressed': String(st.dock === 'bps'), onclick: () => setDock(st.dock === 'bps' ? 'mods' : 'bps') },
        SA.SPR.iconCanvas('scroll', st.dock === 'bps' ? '#e4e0d6' : '#f5d77a', 2),
        SA.Config.text('editor_plans')) : null,
      upOpen() ? h('button', { class: `btn small bp-btn material-up ${st.up ? 'on' : ''}`, title: SA.Config.text('editor_up_btn_title'),
        'aria-pressed': String(st.up), onclick: (e) => (e.shiftKey ? upAll() : setUp(!st.up)) },
        SA.SPR.iconCanvas('upmat', st.up ? '#e4e0d6' : '#f5d77a', 2),
        compact ? SA.Config.text('editor_up_btn') : `${SA.Config.text('editor_up_btn')} · ${SA.MATS[SA.Camp.maxMat()]?.name || ''}`) : null,
      !st.desktop && !stageWorkbench() && compactQuery.matches ? h('button', { class: `btn small bp-btn ed-zoom ${st.zoom >= 2 ? 'on' : ''}`,
        type: 'button', onclick: toggleMobileZoom }, st.zoom >= 2 ? '1×' : '2×') : null].filter(Boolean));
  }

  // ---------- 默认武器与火炮顺序拖动条 ----------
  function weaponShortName(id) {
    return SA.Config.get('ui')?.messages?.['battle_key_' + id] || M[id]?.name || id;
  }
  function cancelWeaponDrag() {
    const d = st.weaponDrag;
    if (!d) return;
    clearTimeout(d.hold);
    if (d.frame) cancelAnimationFrame(d.frame);
    if (d.onMove) window.removeEventListener('pointermove', d.onMove);
    if (d.onUp) { window.removeEventListener('pointerup', d.onUp); window.removeEventListener('pointercancel', d.onUp); }
    d.ghost?.remove();
    st.weaponDrag = null;
  }
  function setWeaponOrderOpen(on) {
    const groups = (!st.first && !stageWorkbench() && SA.V.weaponGroups) ? SA.V.weaponGroups(veh()) : [];
    const next = !!on && groups.length > 0;
    cancelWeaponDrag();
    st.weaponOrderOpen = next;
    st.weaponOrderHover = null;
    if (next) {
      st.expandMode = false;
      st.up = false;
      st.sel = null;
      st.pick = null;
      st.hullInspect = null;
    }
    SA.WarAudio?.ui('click');
    renderAll();
  }
  function commitWeaponOrder(nextOrder) {
    const v = veh();
    const before = SA.V.weaponGroups(v).map(g => g.id).join(',');
    editLayout(() => SA.V.setWeaponOrder(v, nextOrder));
    const after = SA.V.weaponGroups(v).map(g => g.id).join(',');
    if (before !== after) {
      if (!stageWorkbench()) S.save();
      SA.WarAudio?.ui('move');
    }
    renderAll();
  }
  function currentWeaponGroupsForDisplay() {
    const v = veh();
    const base = SA.V.weaponGroups ? SA.V.weaponGroups(v) : [];
    if (!st.weaponDrag?.dragging || !st.weaponDrag.order) return base;
    const byId = new Map(base.map(g => [g.id, g]));
    const ordered = [];
    for (const id of st.weaponDrag.order) if (byId.has(id)) ordered.push(byId.get(id));
    for (const g of base) if (!ordered.includes(g)) ordered.push(g);
    return ordered;
  }
  function buildWeaponSlotContent(group, idx, en) {
    const isDefault = idx === 0;
    const icon = SA.SPR.moduleCanvas(group.moduleId, 0.72, group.mt, group.look);
    if (group.facing < 0) icon.style.transform = 'scaleX(-1)';
    icon.classList.add('wo-icon');
    return [
      isDefault ? h('span', { class: 'wo-def-tag' }, en ? '★ 1ST' : '★ 默认') : null,
      h('span', { class: 'wo-num' }, String(idx + 1)),
      h('div', { class: 'wo-art' },
        icon,
        group.count > 1 ? h('span', { class: 'wo-cnt' }, `×${group.count}`) : null,
        group.allBlocked ? h('span', { class: 'wo-blk', title: en ? 'Line of fire blocked' : '射界被挡' }, '!') : null),
      h('span', { class: 'wo-name' }, weaponShortName(group.moduleId)),
      h('span', { class: 'wo-grip', 'aria-hidden': 'true' }, '⋮⋮'),
    ];
  }
  function updateWeaponGhost(ghostEl, group, idx, en) {
    if (!ghostEl || !group) return;
    ghostEl.classList.toggle('is-default', idx === 0);
    ghostEl.classList.toggle('is-blocked', !!group.allBlocked);
    ghostEl.innerHTML = '';
    for (const node of buildWeaponSlotContent(group, idx, en)) if (node) ghostEl.append(node);
  }
  function startWeaponDrag(e, group, startIdx, orderList, trackEl) {
    // 炮位会随排序重建，监听放在窗口，只接受起拖的那根手指。
    if (e.button !== 0 || orderList.length < 2 || st.weaponDrag) return;
    const en = isEn();
    const slotEl = e.currentTarget;
    const rect = slotEl.getBoundingClientRect();
    const offsetX = e.clientX - rect.left, offsetY = e.clientY - rect.top;
    // 一屏放得下就直接拖。超宽时先让横滑浏览整列，停留后再拎起排序。
    const slide = e.pointerType === 'touch' && trackEl.scrollWidth > trackEl.clientWidth + 1;
    const startScroll = trackEl.scrollLeft;
    const drag = {
      id: group.id,
      group,
      startX: e.clientX,
      startY: e.clientY,
      startOrder: orderList.slice(),
      order: orderList.slice(),
      dragging: false,
      ghost: null,
      onMove: null,
      onUp: null,
    };
    // 拎到边缘后，即使手指停住也能排到屏幕外。沿用同一套槽位命中和预览。
    const scrollEdge = time => {
      drag.frame = null;
      if (!trackEl.isConnected || st.weaponDrag !== drag) return;
      const r = trackEl.getBoundingClientRect(), x = drag.lastMove.clientX;
      const dir = x < r.left + 32 ? -1 : x > r.right - 32 ? 1 : 0;
      if (!dir) return;
      const prev = trackEl.scrollLeft;
      trackEl.scrollLeft += dir * Math.max(1, Math.min(15, (time - drag.lastTime) * .36));
      if (trackEl.scrollLeft !== prev) onMove(drag.lastMove);
    };
    const onMove = (ev, held = false) => {
      if (ev.pointerId !== e.pointerId) return;
      const dist = Math.hypot(ev.clientX - drag.startX, ev.clientY - drag.startY);
      if (!drag.dragging) {
        if (!held && dist < 6 && !drag.sliding) return;
        if (slide && !held) {
          clearTimeout(drag.hold);
          drag.sliding = true;
          trackEl.scrollLeft = startScroll + drag.startX - ev.clientX;
          return;
        }
        drag.dragging = true;
        st.weaponOrderHover = drag.id;
        SA.WarAudio?.ui('pick');
        const gEl = h('div', { class: 'wo-slot wo-drag-ghost', style: `width:${Math.round(rect.width)}px;height:${Math.round(rect.height)}px` });
        updateWeaponGhost(gEl, group, drag.order.indexOf(drag.id), en);
        document.body.append(gEl);
        drag.ghost = gEl;
        renderWeaponOrderTrack(trackEl);
      }
      if (drag.ghost) {
        drag.ghost.style.transform = `translate3d(${Math.round(ev.clientX - offsetX)}px, ${Math.round(ev.clientY - offsetY)}px, 0)`;
      }
      if (slide && !held) {
        drag.lastMove = ev;
        if (!drag.frame) {
          drag.lastTime = performance.now();
          drag.frame = requestAnimationFrame(scrollEdge);
        }
      }
      const slots = [...trackEl.querySelectorAll('.wo-slot')];
      if (slots.length < 2) return;
      const curIdx = drag.order.indexOf(drag.id);
      if (curIdx < 0 || curIdx >= slots.length) return;
      const rects = slots.map(el => el.getBoundingClientRect());
      let targetIdx = curIdx;
      const curCenter = rects[curIdx].left + rects[curIdx].width / 2;
      if (ev.clientX < curCenter) {
        for (let i = 0; i < curIdx; i++) {
          if (ev.clientX < rects[i].left + rects[i].width / 2) { targetIdx = i; break; }
        }
      } else {
        for (let i = rects.length - 1; i > curIdx; i--) {
          if (ev.clientX > rects[i].left + rects[i].width / 2) { targetIdx = i; break; }
        }
      }
      if (targetIdx !== curIdx) {
        const next = drag.order.slice();
        const [movedId] = next.splice(curIdx, 1);
        next.splice(targetIdx, 0, movedId);
        drag.order = next;
        updateWeaponGhost(drag.ghost, group, targetIdx, en);
        SA.WarAudio?.ui('click');
        renderWeaponOrderTrack(trackEl);
      }
    };
    const onUp = ev => {
      if (ev.pointerId !== e.pointerId) return;
      const wasDragging = drag.dragging;
      const finalOrder = drag.order.slice();
      const changed = finalOrder.join(',') !== drag.startOrder.join(',');
      cancelWeaponDrag();
      st.weaponOrderHover = null;
      // 系统手势打断时丢弃预览顺序，只有主动抬手才能写入车辆。
      if (ev.type === 'pointercancel' && wasDragging) trackEl.scrollLeft = startScroll;
      if (ev.type === 'pointerup' && wasDragging && changed) commitWeaponOrder(finalOrder);
      else if (wasDragging) renderWeaponOrderBar();
    };
    drag.onMove = onMove;
    drag.onUp = onUp;
    st.weaponDrag = drag;
    if (slide) drag.hold = setTimeout(() => onMove(e, true), 320);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }
  function renderWeaponOrderTrack(trackEl) {
    if (!trackEl) return;
    const en = isEn();
    const groups = currentWeaponGroupsForDisplay();
    const orderIds = groups.map(g => g.id);
    trackEl.innerHTML = '';
    groups.forEach((group, idx) => {
      const isDefault = idx === 0;
      const isGhost = !!(st.weaponDrag?.dragging && st.weaponDrag.id === group.id);
      const slot = h('div', {
        class: `wo-slot${isDefault ? ' is-default' : ''}${isGhost ? ' is-ghost' : ''}${group.allBlocked ? ' is-blocked' : ''}${groups.length < 2 ? ' is-solo' : ''}`,
        role: 'listitem',
        tabindex: '0',
        'data-wid': group.id,
        title: groups.length < 2
          ? (en ? 'Default starting weapon' : '进战默认操控的第一门武器')
          : (isDefault
            ? (en ? 'Slot 1 (Gold Frame): Default weapon on battle start. Drag to reorder.' : '1 号位（金框）：进战默认掌控的第一门炮，可左右拖动调序')
            : (en ? `Slot ${idx + 1}: Drag to reorder, or double-click to set as 1st.` : `${idx + 1} 号位：左右拖动调整顺序，双击可设为第 1 位`)),
        onpointerenter: () => { if (!st.weaponDrag?.dragging) st.weaponOrderHover = group.id; },
        onpointerleave: () => { if (!st.weaponDrag?.dragging && st.weaponOrderHover === group.id) st.weaponOrderHover = null; },
        onpointerdown: e => startWeaponDrag(e, group, idx, orderIds, trackEl),
        ondblclick: () => {
          if (idx === 0 || groups.length < 2) return;
          const next = [group.id, ...orderIds.filter(id => id !== group.id)];
          commitWeaponOrder(next);
        },
        onkeydown: e => {
          if (groups.length < 2 || !SA.Input.canStart(e)) return;
          if (e.key === 'ArrowLeft' && idx > 0) {
            e.preventDefault();
            const next = orderIds.slice();
            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
            commitWeaponOrder(next);
            weaponBarEl?.querySelector(`[data-wid="${group.id}"]`)?.focus({ preventScroll: true });
          } else if (e.key === 'ArrowRight' && idx < groups.length - 1) {
            e.preventDefault();
            const next = orderIds.slice();
            [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
            commitWeaponOrder(next);
            weaponBarEl?.querySelector(`[data-wid="${group.id}"]`)?.focus({ preventScroll: true });
          } else if ((e.key === 'Home' || e.key === 'Enter' || e.key === ' ') && idx > 0) {
            e.preventDefault();
            const next = [group.id, ...orderIds.filter(id => id !== group.id)];
            commitWeaponOrder(next);
            weaponBarEl?.querySelector(`[data-wid="${group.id}"]`)?.focus({ preventScroll: true });
          }
        },
      }, ...buildWeaponSlotContent(group, idx, en));
      trackEl.append(slot);
    });
  }
  function renderWeaponOrderBar() {
    if (!weaponBarEl) return;
    const groups = (!st.first && !stageWorkbench() && SA.V.weaponGroups) ? SA.V.weaponGroups(veh()) : [];
    const show = st.weaponOrderOpen && groups.length > 0;
    if (!show) {
      if (st.weaponOrderOpen && !groups.length) { st.weaponOrderOpen = false; st.weaponOrderHover = null; cancelWeaponDrag(); }
      weaponBarEl.hidden = true;
      return;
    }
    const en = isEn();
    const scroll = weaponBarEl.hidden ? 0 : weaponBarEl.querySelector('.wo-track')?.scrollLeft || 0;
    weaponBarEl.hidden = false;
    weaponBarEl.innerHTML = '';
    const trackEl = h('div', { class: 'wo-track', role: 'list' });
    renderWeaponOrderTrack(trackEl);
    weaponBarEl.append(
      h('div', { class: 'wo-head' },
        h('div', { class: 'wo-title' },
          h('span', { class: 'wo-title-star', 'aria-hidden': 'true' }, '★'),
          h('b', {}, en ? 'Default Weapon & Order' : '默认武器与火炮顺序'),
          h('span', { class: 'wo-hint' }, groups.length < 2
            ? (en ? 'Gold frame = starting weapon' : '金框即进战默认第一门炮')
            : (en ? 'Drag to reorder 1–N · Gold frame = default' : '左右拖动调序 · 金框1号为进战默认'))),
        h('button', {
          type: 'button', class: 'wo-close',
          title: en ? 'Close' : '关闭', 'aria-label': en ? 'Close' : '关闭',
          onclick: () => setWeaponOrderOpen(false)
        }, '×')),
      trackEl);
    trackEl.scrollLeft = scroll;
  }

  // ---------- 底部操作栏 ----------
  // 选件展示模块自重。满水重量计入整车载重，受损件只在显示时对耐久取整。
  const hpReading = cell => cell.hp > 0 ? Math.max(0.1, +cell.hp.toFixed(1)) : 0;
  function thumb(id, mt, look) { const cvs = SA.SPR.moduleCanvas(id, 0.75, mt, look); cvs.classList.add('thumb'); return cvs; }

  const partNotes = id => M[id].desc ? h('details', { class: 'part-notes' },
    h('summary', {}, SA.Config.text('editor_4262c45dc797')),
    h('div', { class: 'part-description' }, M[id].desc)) : null;
  function fireControlActions(v, cell) {
    if (st.first || stageWorkbench() || !cell || !SA.isGun(cell.id)) return null;
    const gunCount = SA.V.weaponGroups(v).reduce((sum, group) => sum + group.count, 0);
    if (gunCount < 2 && SA.V.facingOf(cell) > 0) return null;
    const facing = SA.V.facingOf(cell), slot = cell.group || 0, defend = SA.V.autoDefendOf(cell);
    return h('div', { class: 'fire-control-actions' },
      h('button', { type: 'button', class: `btn small fire-control-btn${facing < 0 ? ' on' : ''}`,
        title: SA.Config.text('gun_flip'), 'aria-label': SA.Config.text('gun_flip'),
        onclick: e => { e.stopPropagation(); setFireControl('facing'); } }, '⇄'),
      ...[1, 2, 3].map(group => h('button', { type: 'button', class: `btn small fire-control-btn${slot === group ? ' on' : ''}`,
        title: SA.Config.text('gun_group', group), 'aria-label': SA.Config.text('gun_group', group),
        'aria-pressed': String(slot === group), onclick: e => { e.stopPropagation(); setFireControl('group', group); } }, String(group))),
      h('button', { type: 'button', class: `btn small fire-control-btn${defend ? ' on' : ''}`,
        title: SA.Config.text('gun_defense'), 'aria-label': SA.Config.text('gun_defense'),
        'aria-pressed': String(defend), onclick: e => { e.stopPropagation(); setFireControl('autoDefend'); } }, '⚙'));
  }
  function renderCtx() {
    ctxEl.innerHTML = '';
    if (st.first) return;
    const v = veh();
    const pk = st.pick && v[st.pick.layer][st.pick.r][st.pick.c];
    if (st.sel && !(pk && (pk.id === 'track' || pk.id === 'quad'))) {
      const key = st.sel, id = kid(key), mt = kmt(key), rule = SA.uniqueByKey(stockIdentity(key));
      const n = stockList().counts[key] || 0, canBuy = !rule && mt === SA.buyMt(id) && buyable(id);
      if (!st.desktop || !n) ctxEl.append(thumb(id, mt, rule?.look),
        h('div', { class: 'info' },
          h('div', {}, h('b', {}, rule?.name || M[id].name), ' ', SA.UI.uniqueBadge(stockCell(key) || id), ' ', SA.CampUI.matChip(mt), ' ', SA.UI.repairChip({ id, mt }), ' ',
            n ? h('span', { class: 'chip' }, SA.Config.text("editor_990f4dd8bc60", `${n}`)) : canBuy ? h('span', { class: 'chip buy' }, SA.Config.text('editor_9916d8c2dbd0')) : h('span', { class: 'chip no' }, SA.isUnique(id) ? SA.Config.text("editor_d0de8bf9232c") : SA.Config.text("editor_c7f346912802"))),
          partNotes(id)));

      return;
    }
    if (st.up) {
      const p = upPlan();
      // data-page-key：页面改字按 DOM 路径记，不加就会和空闲时的提示行同路径、被那条改字盖掉
      ctxEl.append(h('div', { class: 'info', 'data-page-key': 'upgrade-mode' },
        h('div', {}, h('b', {}, SA.Config.text('editor_up_btn')), ' ', h('span', { class: 'muted' }, SA.Config.text(st.desktop ? 'editor_up_hint' : 'editor_up_touch'))),
        h('div', { class: 'sub' }, p ? SA.Config.text(st.desktop ? 'editor_up_all_sub' : 'editor_up_all_body', p.list.length, p.from, p.to) : SA.Config.text('editor_up_none'))),
      h('div', { class: 'acts' },
        h('button', { class: `btn small ${p ? 'primary' : ''}`, disabled: !p, title: SA.Config.text(st.desktop ? 'editor_up_all_key' : 'editor_up_all_title'), onclick: upAll }, p ? SA.Config.text('editor_up_all_btn', money(p.cost)) : SA.Config.text('editor_up_all_btn0'))));
      return;
    }
    if (pk?.workshopTrial) {
      ctxEl.append(h('button', { class: 'btn small', 'data-sound': 'remove', onclick: () => removeAt(st.pick) }, SA.Config.text('editor_675d2b7b9ed0')));
      return;
    }
    if (pk) {
      const { layer, r, c } = st.pick, m = M[pk.id], max = SA.V.maxHp(pk);
      const iss = issueAt(layer, r, c);
      const fix = [pk, layer === 'body' && v.side[r][c]].filter(x => x && x.hp < SA.V.maxHp(x));
      const cost = fix.reduce((a, x) => a + S.repairCost(x), 0);
      const canArmor = has('upgrade') && !SA.isWeapon(pk.id) && m.layer !== 'chassis';
      const isChassisUp = !st.first && !stageWorkbench() && pk.hp > 0 && (pk.id === 'quad' || pk.id === 'track');
      const lv = pk.lv || 0, upName = canArmor && SA.upName(pk.id), refitInfo = SA.Camp.isDesignMode() && SA.refitKind(pk.id) ? SA.refitInfo(pk) : null;
      const isTrack = pk.id === 'track';
      const matUp = upOpen() && pk.hp > 0 ? (isTrack ? S.trackGroupUpInfo?.() : upCheck(pk)) : null;
      const matDown = !st.first && !stageWorkbench() && pk.hp > 0 ? (isTrack ? S.trackGroupDownInfo?.() : S.matDownInfo?.(pk)) : null;
      const en = isEn();
      const cvInfo = SA.chassisVariantInfo?.(pk);
      if (!st.desktop) ctxEl.append(thumb(pk.id, pk.mt, pk.look),
        h('div', { class: 'info' },
          h('div', {}, h('b', {}, cvInfo ? (pk.id === 'track' ? `${m.name}·${cvInfo.name}` : cvInfo.name) : (SA.uniqueRule(pk)?.name || m.name)), ' ', SA.UI.uniqueBadge(pk), ' ', SA.CampUI.matChip(pk.mt || 1), ' ', h('span', { class: 'chip' }, pk.hp <= 0 ? SA.Config.text("editor_226b03150244") : SA.Config.text("editor_16f931d2b61c", `${hpReading(pk)}`, `${max}`)), ' ', SA.UI.repairChip(pk), ' ',
            canArmor ? h('span', { class: `chip rank ${lv ? 'on' : ''}`, title: SA.Config.text("editor_7c2e257c34bf", `${upName}`, `${lv}`, `${SA.K.UP_MAX}`) }, `${upName} ${'▲'.repeat(lv)}${'△'.repeat(SA.K.UP_MAX - lv)}`) : null, ' ',
            h('span', { class: 'muted' }, `${SA.Config.text('ui_db0892bbc48e', SA.tons(SA.weightOf(pk)))} · ${where(r, c)}`)),
          // 改造等级和代价在低高度窗口也必须可见，不能被通用 sub 样式隐藏。
          refitInfo ? h('div', { 'data-page-key': 'knight-refit-state' }, `${refitInfo.name} ${refitInfo.level}/${K.UP_MAX} · ${refitInfo.text}`) : SA.isBipedOnly(pk) ? h('div', {}, '双足专属') : null,
          iss ? h('div', { class: 'sub err' }, iss.reason) : null,
          partNotes(pk.id)));
      if (st.desktop && refitInfo) ctxEl.append(h('div', { 'data-page-key': 'knight-refit-state' }, `${refitInfo.name} ${refitInfo.level}/${K.UP_MAX} · ${refitInfo.text}`));
      const upMulti = isTrack && (matUp?.count || 0) > 1;
      const downMulti = isTrack && (matDown?.count || 0) > 1;
      const fireControls = fireControlActions(v, pk);
      ctxEl.append(h('div', { class: 'acts' },
          fireControls,
          matUp && !matUp.max ? h('button', {
            type: 'button',
            class: `btn small mat-up-act${matUp.ok ? ' primary' : ''}`,
            disabled: !matUp.ok,
            'data-sound': 'upgrade',
            title: matUp.ok
              ? (en
                ? `Upgrade ${upMulti ? `all ${matUp.count} tracks` : 'part'} to ${matUp.mat.name} (${money(matUp.cost)})`
                : `将${upMulti ? `全部 ${matUp.count} 节履带一键` : '该部件'}升级为【${matUp.mat.name}】（${money(matUp.cost)}${(matUp.ingot || matUp.mat?.ingot) ? ' + ' + (matUp.ingotCount || 1) + ' ' + SA.INGOTS[matUp.ingot || matUp.mat.ingot].name : ''}）`)
              : (matUp.why || ''),
            onclick: () => upOne({ layer, r, c, cell: pk }, !st.desktop)
          }, matUp.ok
            ? (en
              ? `⬆ ${upMulti ? `All ${matUp.count} ` : ''}${matUp.mat.name} · ${money(matUp.cost)}`
              : `⬆ ${upMulti ? `全履带(${matUp.count})·` : '升材·'}${matUp.mat.name} ${money(matUp.cost)}`)
            : (en ? `⬆ ${matUp.mat?.name || 'Mat'} (Locked)` : `⬆ ${matUp.mat?.name || '升材'}（${matUp.reqLic ? matUp.reqLic.roman + '级证' : '缺料'}）`)) : null,
          matDown?.ok ? h('button', {
            type: 'button',
            class: 'btn small mat-down-act',
            'data-sound': 'remove',
            title: en
              ? `Downgrade ${downMulti ? `all ${matDown.count} tracks` : 'part'} to ${matDown.mat.name} and refund ${matDown.refundCount || 1}× ${matDown.refundName}`
              : `${downMulti ? `一键将 ${matDown.count} 节履带` : ''}降级为【${matDown.mat.name}】，立即返还 ${matDown.refundName} ×${matDown.refundCount || 1}`,
            onclick: () => downOne({ layer, r, c, cell: pk })
          }, en
            ? `⬇ ${matDown.mat.name} (+${matDown.refundCount || 1} ${matDown.refundName})`
            : `⬇ ${downMulti ? `全降(${matDown.count})·` : '降级·'}返${matDown.refundName}${downMulti ? '×' + matDown.refundCount : ''}`) : null,
          isChassisUp ? h('button', {
            type: 'button',
            class: 'btn small primary chassis-up-act',
            onclick: () => chassisUpgradeDialog(pk, { layer, r, c })
          }, en ? '⚙ Chassis Refit' : '⚙ 底盘升级/改装') : null,
          canArmor && pk.hp > 0 && lv < SA.K.UP_MAX ? h('button', { class: 'btn small', 'data-sound': 'upgrade', title: SA.Config.text('editor_d4928db19a49', Math.round(SA.upHp(pk.id) * 100), SA.tons(SA.K.UP_KG)), onclick: () => upgrade(pk) },
            SA.Config.text("editor_3159ee17bc6b", `${upName}`, `${lv + 1}`, `${money(SA.upCost(pk.id, lv + 1))}`)) : null,
          has('upgrade') && pk.hp > 0 && refitInfo && refitInfo.level < K.UP_MAX ? h('button', { class: 'btn small', disabled: !SA.V.bipedOf(v), title: SA.V.bipedOf(v) ? SA.refitInfo(pk, refitInfo.level + 1).text : '专项改造仅限双足，请先移到双足底盘上。', onclick: () => refit(pk) },
            `${refitInfo.name} ${refitInfo.level + 1} · ${money(SA.upCost(pk.id, refitInfo.level + 1))}`) : null,
          !st.first && !stageWorkbench() && pk.id === 'armor_heavy' && pk.hp > 0 ? h('button', { class: 'btn small', onclick: () => armorTraitDialog(pk) }, SA.Config.text('editor_armor_trait')) : null,
          fix.length ? h('button', { class: 'btn small primary', 'data-sound': 'repair', title: SA.UI.repairBrief(fix), onclick: () => repair(fix) }, SA.Config.text("editor_229d6a641972", `${money(cost)}`)) : null,
          h('button', { class: 'btn small', 'data-sound': 'remove', title: pk.hp <= 0 && (pk.mt || 1) >= 5 && !S.rareSellUnlocked?.() ? (en ? 'Repair before removing rare-material part prior to defeating Queen Victoria' : '击败最终首领前禁止报废变卖乌兹钢/以太合金部件，请先修理') : 'Delete', onclick: () => {
            if (pk.hp <= 0 && (pk.mt || 1) >= 5 && !S.rareSellUnlocked?.()) {
              say(en ? 'Cannot scrap Wootz/Aether parts before defeating Queen Victoria. Please repair first.' : '击败最终首领「维多利亚女王号」前禁止报废变卖乌兹钢/以太合金部件，请先修理后再拆下或降级返还材料。', true);
              return;
            }
            if (pk.hp <= 0 && SA.isUnique(pk)) {
              uniqueConfirm(SA.Config.text("editor_40e1a6f0b50f", `${m.name}`), SA.Config.text("editor_fcdf6aa92335"), SA.Config.text("editor_71d597d4119c"), () => removeAt(st.pick));
            } else {
              removeAt(st.pick);
            }
          } }, pk.hp <= 0 ? SA.Config.text("editor_4bec8e3e7a2b", `${money(SA.cellValue({ id: pk.id, mt: pk.mt }) * 0.1)}`) : SA.Config.text("editor_675d2b7b9ed0")),
          st.desktop ? null : h('button', { class: 'btn small', title: SA.Config.text("editor_a7ef6e62ce6f"), onclick: cancelSelection }, SA.Config.text("editor_2cd0f3be8738"))));
      return;
    }
    st.pick = null;
    // 什么都没选：底栏留空（问题列在性能单和出战旁）；关卡车工作台另显示进化资格摘要
    if (sheetDiagnosis) ctxEl.append(h('div', { class: 'info' },
      // 资格摘要是关键状态，不能使用横屏低高度时会被全局样式隐藏的 sub 类。
      h('div', { class: `garage-deploy-summary ${sheetDiagnosis.grid && sheetDiagnosis.stats.canDeploy ? '' : 'err'}`, 'data-page-key': 'evolution-deploy-summary' }, sheetDiagnosis.compactText)));
  }

  // ---------- 右侧面板：页签 + 「商店」开关 / 个人蓝图 ----------
  // 第三胜可以直接逛店。桌面尚未看过热量时，商店开关旁不再同时招呼。
  function shopHint() {
    if (st.first || st.shop || !d().opening || stageWorkbench() || !has('shop')) return '';
    const wins = lessonStage();
    if (wins === 3 && st.desktop && !SA.Guide.seen('garage.heat')) return '';
    return (wins === 3 || wins === 4) && !SA.Guide.seen('garage.shop') ? SA.Guide.stepText('garage.shop') : '';
  }
  // 空仓按钮和开关共用入口。只在主动开店后记住已读，关店取消待购买件时也要同步开关外观。
  function setShop(open) {
    const focused = toolsEl.querySelector('.switch input:focus-visible');
    if (open && d().opening && !stageWorkbench() && !SA.Guide.seen('garage.shop')) SA.Story.mark('guide:garage.shop');
    st.shop = open;
    renderTools();
    if (!open && st.sel && !stockCell(st.sel)) cancelSelection();
    else renderInv();
    if (focused) toolsEl.querySelector('.switch input')?.focus({ preventScroll: true });
  }
  // ---------- 16+1 维多利亚历史车体侧面黑白剪影绘制器（支持 1x / 2x 高清渲染）----------
  function hullSilhouette(hull, scale = 1) {
    const cv = document.createElement('canvas');
    cv.width = Math.round(160 * scale); cv.height = Math.round(76 * scale);
    cv.className = 'hull-sil-cv';
    const ctx = cv.getContext('2d');
    if (!ctx) return cv;
    if (scale !== 1) ctx.scale(scale, scale);
    const isFree = !!hull?.free;
    // 背景：复古铜版工程底格
    ctx.fillStyle = isFree ? '#16202c' : '#ece2cb';
    ctx.fillRect(0, 0, 160, 76);
    ctx.strokeStyle = isFree ? 'rgba(232,196,112,0.16)' : 'rgba(54,42,28,0.11)';
    ctx.lineWidth = 1;
    for (let x = 16; x < 160; x += 16) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, 76); ctx.stroke(); }
    for (let y = 16; y < 76; y += 16) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(160, y + 0.5); ctx.stroke(); }
    // 地平基线
    ctx.strokeStyle = isFree ? 'rgba(232,196,112,0.55)' : 'rgba(35,28,20,0.55)';
    ctx.beginPath(); ctx.moveTo(8, 64.5); ctx.lineTo(152, 64.5); ctx.stroke();

    const ink = isFree ? '#f0c766' : '#181614';
    const cut = isFree ? '#16202c' : '#ece2cb';
    const mid = isFree ? '#b88f3a' : '#3a342c';
    const poly = (pts, col = ink) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fill();
    };
    const rect = (x, y, w, h, col = ink) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
    const wheelRow = (x0, x1, y, r, count) => {
      // 履带包络带 + 负重轮剪影孔
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x0 - r, y - r, (x1 - x0) + r * 2, r * 2, r) : ctx.fillRect(x0 - r, y - r, (x1 - x0) + r * 2, r * 2);
      ctx.fill();
      for (let i = 0; i < count; i++) {
        const cx = count === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * (i / (count - 1));
        ctx.fillStyle = cut;
        ctx.beginPath(); ctx.arc(cx, y, Math.max(1.5, r * 0.42), 0, Math.PI * 2); ctx.fill();
      }
    };
    const gun = (x, y, len, thick, deg = 0) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate((-deg * Math.PI) / 180);
      rect(0, -thick / 2, len, thick, ink);
      rect(len - 3, -thick / 2 - 1, 3, thick + 2, ink);
      ctx.restore();
    };
    const stack = (x, y, w, h, cap = true) => {
      rect(x, y, w, h, ink);
      if (cap) rect(x - 1.5, y - 2, w + 3, 2.5, ink);
    };

    switch (hull?.id) {
      case 'rocket': case 'stephenson':
        wheelRow(44, 108, 58, 6, 4);
        poly([[38, 52], [44, 34], [98, 34], [110, 44], [112, 52]]);
        rect(56, 22, 34, 13); // 驾驶与圆筒锅炉
        stack(92, 12, 6, 24); // 标志性高烟囱
        gun(90, 29, 26, 4, 6);
        break;
      case 'wellington':
        wheelRow(34, 118, 57, 6.5, 5);
        poly([[28, 51], [34, 32], [116, 32], [126, 42], [122, 51]]);
        poly([[56, 32], [62, 18], [94, 18], [100, 32]]);
        stack(40, 14, 7, 19);
        gun(98, 25, 34, 5, 4);
        break;
      case 'nelson':
        wheelRow(24, 128, 57, 7, 6);
        poly([[20, 50], [24, 29], [124, 29], [136, 40], [130, 50]]);
        poly([[30, 29], [34, 12], [62, 12], [68, 29]]); // 后置高大舰桥
        stack(46, 6, 8, 10);
        rect(72, 18, 28, 12); rect(102, 22, 20, 8);
        gun(98, 22, 42, 6.5, 5); gun(120, 26, 24, 4.5, 2);
        break;
      case 'beagle':
        wheelRow(34, 120, 58, 5.5, 5);
        poly([[28, 53], [34, 39], [120, 39], [128, 47], [124, 53]]);
        rect(44, 30, 18, 10); rect(68, 28, 18, 12); rect(92, 31, 16, 9);
        stack(36, 22, 5, 18);
        gun(61, 34, 20, 3.2, 8); gun(85, 32, 22, 3.5, 5); gun(107, 35, 18, 3, 2);
        break;
      case 'victory':
        wheelRow(28, 124, 57, 6, 6);
        poly([[24, 51], [30, 34], [122, 34], [130, 44], [126, 51]]);
        rect(38, 20, 24, 15); rect(66, 24, 22, 11); rect(92, 27, 22, 8);
        stack(46, 10, 6, 12); stack(56, 12, 5, 10);
        gun(61, 26, 26, 3.8, 6); gun(87, 28, 24, 3.8, 4); gun(112, 31, 24, 3.6, 2);
        break;
      case 'royal_sovereign':
        wheelRow(22, 130, 57, 6.5, 7);
        poly([[18, 51], [24, 33], [126, 33], [136, 43], [132, 51]]);
        rect(34, 16, 28, 18); rect(66, 21, 26, 13); rect(96, 24, 24, 10);
        stack(42, 7, 6, 11); stack(52, 7, 6, 11);
        gun(60, 21, 30, 4.2, 7); gun(90, 25, 28, 4.2, 4); gun(118, 28, 24, 4, 1);
        break;
      case 'victoria':
        wheelRow(18, 134, 57, 7, 7);
        poly([[14, 50], [20, 28], [132, 28], [140, 40], [136, 50]]);
        poly([[28, 28], [34, 13], [108, 13], [116, 28]]);
        rect(48, 6, 28, 8); // 皇冠指挥楼
        stack(34, 4, 7, 12); stack(88, 5, 7, 10);
        gun(76, 10, 26, 3.8, 10); gun(110, 19, 34, 5.2, 6); gun(124, 32, 26, 4.5, 2);
        break;
      case 'warrior':
        wheelRow(36, 116, 57, 6.5, 5);
        poly([[30, 51], [34, 31], [54, 20], [106, 20], [128, 42], [122, 51]]); // 斜面龟壳铁甲舰
        stack(50, 10, 7, 12);
        gun(108, 28, 30, 5.5, 3);
        break;
      case 'hadrian':
        wheelRow(26, 126, 57, 7, 6);
        poly([[22, 50], [22, 18], [34, 18], [34, 23], [46, 23], [46, 18], [104, 18], [126, 32], [132, 50]]); // 城垛厚壁垒
        stack(38, 10, 7, 14);
        gun(114, 28, 30, 6.5, 4);
        break;
      case 'great_eastern':
        wheelRow(18, 134, 57, 7.5, 7);
        poly([[14, 50], [18, 21], [126, 21], [142, 37], [136, 50]]);
        rect(30, 11, 86, 11);
        stack(38, 4, 6, 9); stack(52, 4, 6, 9); stack(66, 4, 6, 9);
        gun(114, 17, 36, 7, 9);
        break;
      case 'boudica':
        wheelRow(34, 112, 58, 6, 5);
        poly([[28, 53], [36, 38], [96, 38], [116, 48], [140, 57], [118, 58], [112, 53]]); // 贴地低矮大铲尖
        stack(44, 27, 6, 12);
        poly([[112, 47], [144, 54], [134, 61], [108, 54]]);
        break;
      case 'black_prince':
        wheelRow(30, 118, 57, 6.5, 5);
        poly([[24, 51], [32, 30], [92, 26], [122, 42], [118, 51]]);
        poly([[116, 36], [145, 47], [140, 58], [114, 54]]); // 重型突刺铲斗
        stack(42, 16, 7, 15);
        gun(94, 30, 22, 4.5, 2);
        break;
      case 'lionheart':
        wheelRow(22, 122, 57, 7, 6);
        poly([[18, 50], [26, 24], [98, 20], [124, 36], [120, 50]]);
        poly([[118, 30], [148, 42], [144, 58], [116, 54]]); // 巨锤冲角
        rect(50, 12, 32, 11);
        stack(34, 10, 7, 16);
        gun(98, 25, 28, 5.5, 1);
        break;
      case 'drake':
        wheelRow(32, 118, 57, 6, 5);
        poly([[24, 48], [32, 26], [64, 26], [76, 34], [122, 34], [132, 45], [120, 51], [28, 51]]); // 私掠艇轮廓
        stack(44, 13, 6, 14);
        // 前端鱼叉钩剪影
        gun(108, 34, 26, 3.5, 14);
        poly([[132, 22], [141, 25], [135, 31]]);
        break;
      case 'agincourt':
        wheelRow(44, 112, 57, 6.5, 4);
        poly([[42, 51], [48, 14], [104, 14], [114, 51]]); // 高耸箭塔炮台
        rect(54, 8, 40, 7);
        stack(52, 16, 5, 12);
        gun(88, 16, 34, 7.5, 46); // 高仰角臼炮
        break;
      case 'brunel':
        wheelRow(18, 134, 57, 7.5, 7);
        poly([[14, 50], [20, 29], [132, 29], [140, 42], [134, 50]]);
        // 标志性工业桁架龙门 + 巨炮炮管
        rect(28, 14, 5, 16); rect(94, 14, 5, 16); rect(26, 13, 75, 4);
        ctx.strokeStyle = ink; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(32, 29); ctx.lineTo(54, 15); ctx.lineTo(76, 29); ctx.lineTo(95, 15); ctx.stroke();
        gun(58, 28, 72, 10, 28);
        break;
      default:
        // 皇家工程院自由蓝图：圆规 + 虚线工程包络框 + 金色皇冠徽章
        ctx.save();
        ctx.strokeStyle = 'rgba(240,199,102,0.85)';
        ctx.setLineDash([5, 3]);
        ctx.lineWidth = 1.6;
        ctx.strokeRect(20, 12, 120, 48);
        ctx.setLineDash([]);
        // 圆规
        ctx.strokeStyle = ink; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(80, 18); ctx.lineTo(64, 54); ctx.moveTo(80, 18); ctx.lineTo(96, 54); ctx.stroke();
        ctx.beginPath(); ctx.arc(80, 18, 4.5, 0, Math.PI * 2); ctx.fillStyle = ink; ctx.fill();
        ctx.strokeStyle = mid; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(80, 32, 15, 0.35, Math.PI - 0.35); ctx.stroke();
        // 皇冠顶标
        poly([[72, 12], [74, 6], [78, 10], [80, 5], [82, 10], [86, 6], [88, 12]], ink);
        ctx.restore();
        break;
    }
    // 给实体剪影加一条极细的复古底盘反白轮廓线，增强辨识度
    if (!isFree) {
      ctx.strokeStyle = 'rgba(236,226,203,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(22, 51.5); ctx.lineTo(138, 51.5); ctx.stroke();
    }
    return cv;
  }

  // 车体框架占地位置与蓝图包络可视化（放大高清版：按物理全图 8×6 大格绘制，自由蓝图全格点亮）
  function hullFootprintMap(hull) {
    const en = isEn();
    const isFree = !!hull?.free;
    const totalCols = K.COLS / 2, totalRows = K.ROWS / 2; // 8 × 6 大格
    const envCols = isFree ? K.COLS : Math.min(K.COLS, hull?.envelope?.cols ?? K.COLS);
    const envRows = isFree ? K.ROWS : Math.min(K.ROWS, hull?.envelope?.rows ?? K.ROWS);
    const chCols = isFree ? K.COLS : Math.min(envCols, hull?.chassisMaxCols || Math.min(K.COLS, (hull?.tier || 1) * 4));
    const cellPx = 54, padL = 32, padR = 18, padT = 28, padB = 34;
    const gw = totalCols * cellPx, gh = totalRows * cellPx;
    const cv = document.createElement('canvas');
    cv.width = padL + gw + padR;
    cv.height = padT + gh + padB;
    cv.className = 'hull-map-cv';
    const ctx = cv.getContext('2d');
    if (!ctx) return cv;

    // 蓝图深蓝工程底板
    ctx.fillStyle = isFree ? '#142233' : '#182b40';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = 'rgba(230,192,110,0.24)';
    ctx.strokeRect(0.5, 0.5, cv.width - 1, cv.height - 1);

    const bCols = envCols / 2, bRows = envRows / 2;
    const c0 = (totalCols - bCols) / 2;
    const r0 = totalRows - bRows;
    const bx = padL + c0 * cellPx, by = padT + r0 * cellPx;
    const bw = bCols * cellPx, bh = bRows * cellPx;

    // 全图基础底格 + 框外暗区
    ctx.fillStyle = 'rgba(8,14,24,0.52)';
    ctx.fillRect(padL, padT, gw, gh);
    ctx.fillStyle = isFree ? 'rgba(240,199,102,0.20)' : 'rgba(66,144,212,0.26)';
    ctx.fillRect(bx, by, bw, bh);

    // 子格淡虚线 + 大格主网格线
    ctx.save();
    ctx.strokeStyle = 'rgba(182,210,236,0.12)';
    ctx.setLineDash([2, 3]);
    for (let c = 1; c < totalCols * 2; c += 2) {
      const x = padL + c * (cellPx / 2) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + gh); ctx.stroke();
    }
    for (let r = 1; r < totalRows * 2; r += 2) {
      const y = padT + r * (cellPx / 2) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + gw, y); ctx.stroke();
    }
    ctx.restore();

    for (let c = 0; c <= totalCols; c++) {
      const x = padL + c * cellPx + 0.5;
      ctx.strokeStyle = 'rgba(182,210,236,0.34)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + gh); ctx.stroke();
    }
    for (let r = 0; r <= totalRows; r++) {
      const y = padT + r * cellPx + 0.5;
      ctx.strokeStyle = 'rgba(182,210,236,0.34)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + gw, y); ctx.stroke();
    }

    // 框外轻斜线提示不可建造区
    if (!isFree) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, padT, gw, gh);
      ctx.rect(bx, by, bw, bh);
      ctx.clip('evenodd');
      ctx.strokeStyle = 'rgba(140,170,200,0.16)';
      ctx.lineWidth = 1;
      for (let d = -gh; d < gw + gh; d += 12) {
        ctx.beginPath();
        ctx.moveTo(padL + d, padT);
        ctx.lineTo(padL + d - gh, padT + gh);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 地面基准线
    ctx.strokeStyle = 'rgba(240,214,154,0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padL - 6, padT + gh + 0.5);
    ctx.lineTo(padL + gw + 6, padT + gh + 0.5);
    ctx.stroke();

    // 底部底盘允许宽度高亮带
    const chBig = chCols / 2;
    const chW = chBig * cellPx;
    const chX = padL + (totalCols - chBig) / 2 * cellPx;
    const chY = padT + gh - cellPx;
    ctx.fillStyle = isFree ? 'rgba(245,204,104,0.34)' : 'rgba(242,188,78,0.28)';
    ctx.fillRect(chX + 1, chY + 1, chW - 2, cellPx - 2);
    ctx.strokeStyle = '#f5d484';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(chX, padT + gh - 9);
    ctx.lineTo(chX, padT + gh - 1);
    ctx.lineTo(chX + chW, padT + gh - 1);
    ctx.lineTo(chX + chW, padT + gh - 9);
    ctx.stroke();

    // 包络黄铜框与四角铆钉
    ctx.save();
    ctx.strokeStyle = isFree ? '#f6d475' : '#e6b85c';
    ctx.lineWidth = 2.5;
    ctx.setLineDash(isFree ? [] : [8, 5]);
    ctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffe59c';
    for (const [cx0, cy0, sx, sy] of [[bx, by, 1, 1], [bx + bw, by, -1, 1], [bx, by + bh, 1, -1], [bx + bw, by + bh, -1, -1]]) {
      ctx.fillRect(cx0, cy0, sx * 10, sy * 3);
      ctx.fillRect(cx0, cy0, sx * 3, sy * 10);
    }
    ctx.restore();

    // 行列坐标标尺与尺寸读数
    ctx.fillStyle = 'rgba(208,226,246,0.78)';
    ctx.font = '700 12px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let c = 0; c < totalCols; c++) ctx.fillText(String(c + 1), padL + (c + 0.5) * cellPx, padT - 12);
    ctx.textAlign = 'right';
    for (let r = 0; r < totalRows; r++) ctx.fillText(String(totalRows - r), padL - 8, padT + (r + 0.5) * cellPx);

    // 底部底盘与全图文字标示
    ctx.fillStyle = '#ffe6a3';
    ctx.font = '700 13px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const footLabel = isFree
      ? (en ? `All ${totalCols}×${totalRows} Grid Slots Unlocked` : `全图 ${totalCols}×${totalRows} 格全部解锁`)
      : (en ? `Build ${+bCols.toFixed(1)}×${+bRows.toFixed(1)} · Chassis ≤${+chBig.toFixed(1)}` : `可用 ${+bCols.toFixed(1)}×${+bRows.toFixed(1)} 格 · 底盘 ≤${+chBig.toFixed(1)} 格`);
    ctx.fillText(footLabel, padL + gw / 2, padT + gh + 19);
    return cv;
  }

  // 为每个车体框架缓存一辆「标准样式」预览实车（真实游戏像素渲染，替代旧黑白剪影）。
  const hullPresetCache = new Map();
  function hullPresetVehicle(hull) {
    if (!hull || hull.free) return null;
    const key = hull.id;
    if (hullPresetCache.has(key)) return hullPresetCache.get(key);
    const v = SA.V.create(hull.name, hull.id);
    SA.V.applyHullPreset(v, hull.id);
    hullPresetCache.set(key, v);
    return v;
  }
  function hullPresetThumb(hull, scale = 1) {
    const pv = hullPresetVehicle(hull);
    if (!pv) {
      const badge = h('div', { class: 'hull-free-mark' },
        h('span', { class: 'hfm-star' }, '★'),
        h('span', { class: 'hfm-txt' }, isEn() ? '8×6 FREE' : '8×6 全图'));
      return badge;
    }
    const img = SA.UI.vehiclePreview(pv, scale);
    img.classList.add('hull-rig-img');
    return img;
  }
  function hullPresetItems(hull) {
    const list = [];
    const preset = hull?.defaultPreset || {};
    const ids = [preset.chassis, ...(preset.modules || [])].filter(id => id && M[id]);
    const counts = new Map();
    for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
    for (const [id, count] of counts.entries()) list.push({ id, count });
    return list;
  }

  // 简短格式化升级节点累计总效果标签（优先走 SA.RulesText 权威翻译字典，告别手写失步）
  function upgradeEffectText(effect, detailed = false) {
    if (!effect) return '';
    if (SA.RulesText?.formatUpgradeEffect) {
      return SA.RulesText.formatUpgradeEffect(effect, { lang: isEn() ? 'en' : 'zh' });
    }
    return '';
  }

  // 悬浮详情卡片（全工坊树共用一枚顶层提示框，展示该级累计总效果与具体适用模块清单）
  let utreeTipEl = null;
  function hideUpgradeTip() {
    if (utreeTipEl) { utreeTipEl.remove(); utreeTipEl = null; }
  }
  function showUpgradeTip(anchor, { title, badge, totalText, nextText, milestoneText, milestoneActive, scopeText, branch }) {
    hideUpgradeTip();
    if (!anchor || !anchor.isConnected) return;
    const en = isEn();
    const tip = h('div', { class: `utree-tip ${branch === 'driver' ? 'is-driver' : 'is-workshop'}`, role: 'tooltip' },
      h('div', { class: 'utree-tip-hd' },
        h('b', {}, title),
        badge ? h('span', { class: 'utree-tip-badge' }, badge) : null),
      totalText ? h('div', { class: 'utree-tip-total' },
        h('small', {}, SA.Config.text('editor_upgrade_tip_total')),
        h('span', {}, totalText)) : null,
      nextText ? h('div', { class: 'utree-tip-next' },
        h('small', {}, en ? 'Next Rank' : '下一级提升'),
        h('span', {}, nextText)) : null,
      milestoneText ? h('div', { class: `utree-tip-milestone${milestoneActive ? ' lit' : ''}` }, milestoneText) : null,
      scopeText ? h('div', { class: 'utree-tip-scope' },
        h('small', {}, SA.Config.text('editor_upgrade_tip_scope')),
        h('p', {}, scopeText)) : null);
    document.body.append(tip);
    utreeTipEl = tip;
    const ar = anchor.getBoundingClientRect();
    const tr = tip.getBoundingClientRect();
    const pad = 10;
    let left = ar.left - tr.width - 10;
    if (left < pad) left = ar.right + 10;
    if (left + tr.width > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - tr.width - pad);
    let top = ar.top + (ar.height - tr.height) / 2;
    // 窄屏放不下并排说明时，优先放在手指上方或下方空位更多的一侧。
    if (mobileDrawerMode() && left < ar.right && left + tr.width > ar.left) {
      top = ar.top >= window.innerHeight - ar.bottom ? ar.top - tr.height - pad : ar.bottom + pad;
    }
    top = Math.max(pad, Math.min(window.innerHeight - tr.height - pad, top));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  // 共享工坊双分支升级树渲染（16 条专精线，全部按累计总计显示并支持悬浮详情说明）
  const UPGRADE_TRACK_LABELS = {
    repair: ['editor_upgrade_track_repair', 'editor_upgrade_track_repair_tag'],
    supplies: ['editor_upgrade_track_supplies', 'editor_upgrade_track_supplies_tag'],
    sell: ['editor_upgrade_track_sell', 'editor_upgrade_track_sell_tag'],
    black: ['editor_upgrade_track_black', 'editor_upgrade_track_black_tag'],
    wholesale: ['editor_upgrade_track_wholesale', 'editor_upgrade_track_wholesale_tag'],
    forge: ['editor_upgrade_track_forge', 'editor_upgrade_track_forge_tag'],
    sponsor: ['editor_upgrade_track_sponsor', 'editor_upgrade_track_sponsor_tag'],
    credit: ['editor_upgrade_track_credit', 'editor_upgrade_track_credit_tag'],
    armor: ['editor_upgrade_track_armor', 'editor_upgrade_track_armor_tag'],
    automation: ['editor_upgrade_track_automation', 'editor_upgrade_track_automation_tag'],
    siege: ['editor_upgrade_track_siege', 'editor_upgrade_track_siege_tag'],
    steering: ['editor_upgrade_track_steering', 'editor_upgrade_track_steering_tag'],
    steam: ['editor_upgrade_track_steam', 'editor_upgrade_track_steam_tag'],
    rapid: ['editor_upgrade_track_rapid', 'editor_upgrade_track_rapid_tag'],
    ordnance: ['editor_upgrade_track_ordnance', 'editor_upgrade_track_ordnance_tag'],
    brawler: ['editor_upgrade_track_brawler', 'editor_upgrade_track_brawler_tag'],
  };
  function buildUpgradeTree(wrap, inline = false) {
    const ROMAN = ['0', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'];
    wrap.className = `utree-wrap utree-radial-mode${inline ? ' utree-inline' : ''}`;
    if (!st.upTab) st.upTab = 'driver';
    const scaleEffect = (perLv, mult) => {
      const out = {};
      for (const [k, v] of Object.entries(perLv || {})) out[k] = Number(v || 0) * mult;
      return out;
    };
    const renderTree = () => {
      hideUpgradeTip();
      wrap.innerHTML = '';
      const en = isEn();
      const tree = S.upgradeTree(), owned = tree.owned || {};
      const pts = S.upgradePoints ? S.upgradePoints() : 0;
      const wsNodes = tree.workshopNodes || [];
      const drNodes = tree.driverNodes || [];
      const sumSpent = (branch, nodes) => nodes.reduce((a, n) => a + (Math.max(0, Math.floor(Number(owned[branch]?.[n.id]) || 0)) * (n.cost || 1)), 0);
      const sumMax = (nodes) => nodes.reduce((a, n) => a + (n.maxLv || 5) * (n.cost || 1), 0);
      const wsSpent = sumSpent('workshop', wsNodes), drSpent = sumSpent('driver', drNodes);
      const totalSpent = wsSpent + drSpent;
      const activeBranch = st.upTab === 'workshop' ? 'workshop' : 'driver';
      const nodes = activeBranch === 'workshop' ? wsNodes : drNodes;
      const cols = tree.layoutCols || 5, rows = tree.layoutRows || 5;
      const byId = new Map(nodes.map(n => [n.id, n]));

      const respecBtn = h('button', {
        type: 'button',
        class: 'btn small utree-respec',
        disabled: !totalSpent,
        onclick: () => {
          hideUpgradeTip();
          if (!S.resetAllUpgrades()) return;
          SA.WarAudio?.ui('confirm', 1);
          changed();
          if (!inline) renderTree();
        }
      }, SA.Config.text('editor_upgrade_respec'));

      const tabBar = h('div', { class: 'utree-tabs', role: 'tablist' },
        h('button', {
          type: 'button', role: 'tab', 'aria-selected': String(activeBranch === 'driver'),
          class: `utree-tab is-driver${activeBranch === 'driver' ? ' active' : ''}`,
          onclick: () => { st.upTab = 'driver'; renderTree(); }
        }, `★ ${SA.Config.text('editor_upgrade_driver')}`, h('small', {}, `${drSpent}/${sumMax(drNodes)}`)),
        h('button', {
          type: 'button', role: 'tab', 'aria-selected': String(activeBranch === 'workshop'),
          class: `utree-tab is-workshop${activeBranch === 'workshop' ? ' active' : ''}`,
          onclick: () => { st.upTab = 'workshop'; renderTree(); }
        }, `⚙ ${SA.Config.text('editor_upgrade_workshop')}`, h('small', {}, `${wsSpent}/${sumMax(wsNodes)}`)));

      // SVG 机械铜管连线层（四面八方扩散网格）
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('class', 'utree-radial-svg');
      svg.setAttribute('viewBox', `0 0 ${cols * 100} ${rows * 100}`);
      svg.setAttribute('preserveAspectRatio', 'none');
      for (const node of nodes) {
        const curLv = Math.max(0, Math.floor(Number(owned[activeBranch]?.[node.id]) || 0));
        for (const rid of node.req || []) {
          const parent = byId.get(rid);
          if (!parent) continue;
          const pLv = Math.max(0, Math.floor(Number(owned[activeBranch]?.[rid]) || 0));
          const reqLv = Math.max(1, Number(node.reqLv) || 1);
          const line = document.createElementNS(svgNS, 'line');
          line.setAttribute('x1', String(parent.x * 100 + 50));
          line.setAttribute('y1', String(parent.y * 100 + 50));
          line.setAttribute('x2', String(node.x * 100 + 50));
          line.setAttribute('y2', String(node.y * 100 + 50));
          line.setAttribute('class', curLv > 0 ? 'utree-pipe is-lit' : pLv >= reqLv ? 'utree-pipe is-open' : 'utree-pipe is-locked');
          svg.appendChild(line);
        }
      }

      const gridEl = h('div', {
        class: `utree-radial-grid ${activeBranch === 'driver' ? 'is-driver' : 'is-workshop'}`,
        style: `grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${rows},minmax(0,1fr))`,
      });
      for (const node of nodes) {
        const curLv = Math.max(0, Math.floor(Number(owned[activeBranch]?.[node.id]) || 0));
        const maxLv = Math.max(1, Number(node.maxLv) || 5);
        const cost = Math.max(1, Number(node.cost) || 1);
        const unlocked = S.upgradeNodeUnlocked ? S.upgradeNodeUnlocked(activeBranch, node) : true;
        const maxed = curLv >= maxLv;
        const afford = pts >= cost;
        const stateCls = maxed ? 'is-maxed' : curLv > 0 ? 'is-owned' : unlocked ? (afford ? 'is-ready' : 'is-poor') : 'is-locked';
        const title = en ? (node.nameEn || node.name) : node.name;
        const flavor = en ? (node.flavorEn || node.descEn || node.flavor || node.desc) : (node.flavor || node.desc);
        const totalText = curLv > 0
          ? upgradeEffectText(scaleEffect(node.perLv, curLv), true)
          : (en ? 'Not learned yet' : '尚未点亮');
        const nextText = !maxed ? upgradeEffectText(scaleEffect(node.perLv, 1), true) : null;
        const badge = maxed
          ? (en ? 'MAX Ⅴ' : '已满级 Ⅴ')
          : unlocked ? `✦ ${cost} · ${ROMAN[curLv] || curLv}/${ROMAN[maxLv] || maxLv}`
          : (en ? `Locked (Req Lv.${node.reqLv || 1})` : `需前置 Lv.${node.reqLv || 1}`);
        const msText = node.milestone ? (en ? (node.milestone.textEn || node.milestone.text) : node.milestone.text) : null;
        const msActive = !!(node.milestone && curLv >= (node.milestone.lv || 3));

        const tipPayload = { title: `${node.icon || ''} ${title}`, badge, totalText, nextText, milestoneText: msText, milestoneActive: msActive, scopeText: flavor, branch: activeBranch };
        // 触屏按住节点可读详情。长按后的合成点击只结束查看，普通点按仍按原规则扣点。
        let touchAt = null, previewOnly = false;
        const btn = h('button', {
          type: 'button',
          class: `utree-hex ${stateCls}${node.x === 2 && node.y === 2 ? ' is-center' : ''}${node.milestone ? ' has-ms' : ''}`,
          disabled: maxed || !unlocked || !afford,
          'aria-label': `${title} Lv.${curLv}/${maxLv}`,
          onclick: e => {
            hideUpgradeTip();
            if (previewOnly && e.detail) return;
            if (!S.buyUpgrade(activeBranch, node.id)) return;
            SA.WarAudio?.ui('upgrade');
            changed();
            if (!inline) renderTree();
          }
        },
          h('span', { class: 'utree-hex-ico', 'aria-hidden': 'true' }, node.icon || '⚙'),
          h('span', { class: 'utree-hex-nm' }, title),
          h('span', { class: `utree-roman${curLv > 0 ? ' lit' : ''}${maxed ? ' max' : ''}` }, curLv > 0 ? (ROMAN[curLv] || String(curLv)) : `0/${maxLv}`));
        const slot = h('div', {
          class: 'utree-hex-slot',
          style: `grid-column:${node.x + 1};grid-row:${node.y + 1}`,
          onpointerenter: () => showUpgradeTip(slot, tipPayload),
          onpointerdown: e => {
            touchAt = e.pointerType === 'touch' ? e.timeStamp : null;
            previewOnly = false;
          },
          onpointerup: e => { previewOnly = touchAt !== null && e.timeStamp - touchAt >= 350; },
          onpointercancel: hideUpgradeTip,
          onpointerleave: hideUpgradeTip,
          onfocusin: () => { if (touchAt === null) showUpgradeTip(slot, tipPayload); },
          onfocusout: hideUpgradeTip,
        }, btn);
        gridEl.append(slot);
      }

      const hintBar = h('div', { class: 'utree-radial-hint' },
        en
          ? 'Radiate outward from center · Click to rank up (Max Ⅴ) · Build specialization requires trade-offs'
          : '由中央向四面八方扩散 · 点击逐级提升（最高 Ⅴ 级）· 总点数有限，请按流派取舍');

      wrap.append(
        h('div', { class: 'utree-wallet' },
          h('div', { class: 'utree-wallet-pts' },
            h('span', {}, SA.Config.text('editor_upgrade_wallet')),
            h('b', {}, SA.Config.text('editor_upgrade_pts', pts))),
          respecBtn),
        tabBar,
        hintBar,
        h('div', { class: `utree-radial-board ${activeBranch === 'driver' ? 'is-driver' : 'is-workshop'}` }, svg, gridEl));
    };
    renderTree();
  }
  function renderWorkshopPanel() {
    const wrap = h('div', {});
    buildUpgradeTree(wrap, true);
    invEl.append(wrap);
  }
  function upgradeDialog() {
    if (stageWorkbench() || st.first) return;
    setDock('workshop');
  }

  // 重装甲三分支短标签（语义色卡片与 modTip 悬浮纸条共用）
  function armorTraitMeta(traitId) {
    const map = {
      slope: {
        cls: 'trait-slope',
        icon: '◢',
        name: SA.Config.text('editor_armor_trait_slope'),
        pro: SA.Config.text('editor_armor_trait_slope_pro'),
        con: SA.Config.text('editor_armor_trait_slope_con'),
      },
      buffer: {
        cls: 'trait-buffer',
        icon: '≋',
        name: SA.Config.text('editor_armor_trait_buffer'),
        pro: SA.Config.text('editor_armor_trait_buffer_pro'),
        con: SA.Config.text('editor_armor_trait_buffer_con'),
      },
      insulation: {
        cls: 'trait-insulation',
        icon: '◈',
        name: SA.Config.text('editor_armor_trait_insulation'),
        pro: SA.Config.text('editor_armor_trait_insulation_pro'),
        con: SA.Config.text('editor_armor_trait_insulation_con'),
      },
    };
    return map[traitId] || null;
  }

  // 重装甲三种取舍改造：语义色三选一卡片，写入实体字段后立即刷新车体外观。
  function armorTraitDialog(cell) {
    if (!cell || cell.id !== 'armor_heavy' || st.first || stageWorkbench()) return;
    const cur = SA.armorTrait(cell);
    const ids = ['slope', 'buffer', 'insulation'];
    const grid = h('div', { class: 'trait-grid' }, ...ids.map(id => {
      const meta = armorTraitMeta(id), active = cur === id;
      return h('button', {
        type: 'button',
        class: `trait-card ${meta.cls}${active ? ' active' : ''}`,
        onclick: () => {
          cell.armorTrait = id;
          SA.fixCell(cell);
          SA.WarAudio?.ui('upgrade');
          SA.UI.closeModal();
          changed();
        }
      },
        h('div', { class: 'trait-card-hd' },
          h('span', { class: 'trait-ico' }, meta.icon),
          h('b', {}, meta.name),
          active ? h('span', { class: 'trait-cur' }, SA.Config.text('editor_armor_trait_active')) : null),
        h('div', { class: 'trait-pro' }, meta.pro),
        h('div', { class: 'trait-con' }, meta.con));
    }));
    SA.UI.openModal(SA.Config.text('editor_armor_trait'), grid);
  }

  // 履带与四足各自独立的「底盘升级与免费改装」弹窗：
  // 材质升级（花钱/材料，履带一键升/降全部）与形态改装（免费自由切换，特点+缺点取舍）彻底独立。
  const TRACK_TIER_NAMES = ['', '博伊德尔板轮', '熟铁木板条', '霍尔特链轨', '马克Ⅳ穿孔架', '桁架转向架', '全裙甲履带'];
  const QUAD_TIER_NAMES = ['', '工装 Mk.II', '桁架爬机', '板簧拖车', '曲柄步行机', '汽锤步行机', '哥特教堂'];
  function chassisUpgradeDialog(cell, pos) {
    if (!cell || (cell.id !== 'quad' && cell.id !== 'track') || st.first || stageWorkbench()) return;
    const modalTitle = (isQuad, en) => isQuad
      ? (en ? 'Quadruped Upgrade & Refit' : '四足底盘 · 升材与免费改装')
      : (en ? 'Track Upgrade & Refit' : '履带底盘 · 一键升材与免费改装');
    const renderBody = () => {
      const en = isEn();
      const isQuad = cell.id === 'quad';
      const isTrack = !isQuad;
      const curMt = cell.mt || 1;
      const curVarKey = SA.chassisVariantKey?.(cell) || null;
      const curVar = curVarKey ? SA.chassisVariantInfo?.(curVarKey) : null;
      const matUp = upOpen() ? (isTrack ? S.trackGroupUpInfo?.() : upCheck(cell)) : null;
      const matDown = isTrack ? S.trackGroupDownInfo?.() : S.matDownInfo?.(cell);
      const variants = S.unlockedChassisVariants?.(cell.id) || [];

      const previewCanvas = SA.SPR.moduleCanvas(cell.id, 1, curMt, cell.look || undefined);
      const previewEl = SA.PX?.ui?.img ? SA.PX.ui.img(SA.PX.trim(previewCanvas), 2) : previewCanvas;

      const wrap = h('div', { class: 'chup-wrap' });
      const upMulti = isTrack && (matUp?.count || 0) > 1;
      const downMulti = isTrack && (matDown?.count || 0) > 1;

      const matActs = h('div', { class: 'chup-mat-acts' },
        matUp && !matUp.max ? h('button', {
          type: 'button',
          class: `btn small${matUp.ok ? ' primary' : ''}`,
          disabled: !matUp.ok || d().money < matUp.cost,
          onclick: () => {
            if (d().money < matUp.cost) { say(en ? 'Not enough funds' : '英镑不足', true); return; }
            if (isTrack) {
              const res = S.upgradeAllTracks?.(true);
              if (!res) return;
              SA.WarAudio?.ui('upgrade');
              upFlash(res.targets);
              say(res.count > 1 ? `全部 ${res.count} 节履带已一键升级为【${res.mat.name}】` : `履带已升级为【${res.mat.name}】`);
            } else {
              d().money -= matUp.cost;
              if (!S.upgradeMaterial(cell, matUp)) { d().money += matUp.cost; return; }
              S.save();
              SA.WarAudio?.ui('upgrade');
              if (pos) upFlash([pos]);
            }
            changed();
            SA.UI.openModal(modalTitle(isQuad, en), renderBody());
          }
        }, matUp.ok
          ? (en
            ? `⬆ Upgrade ${upMulti ? `All ${matUp.count} ` : ''}to ${matUp.mat.name} (${money(matUp.cost)})`
            : `⬆ ${upMulti ? `一键升全履带(${matUp.count})至` : '升至'}【${matUp.mat.name}】${money(matUp.cost)}${(matUp.ingot || matUp.mat?.ingot) ? ' + ' + (matUp.ingotCount || 1) + ' ' + SA.INGOTS[matUp.ingot || matUp.mat.ingot].name : ''}`)
          : (matUp.why || (en ? 'Locked' : '未解锁'))) : h('span', { class: 'chup-max-tag' }, en ? 'MAX TIER' : '已达最高材质'),
        matDown?.ok ? h('button', {
          type: 'button',
          class: 'btn small mat-down-act',
          onclick: () => {
            const res = isTrack ? S.downgradeAllTracks?.() : S.downgradeMaterial?.(cell);
            if (!res) return;
            SA.WarAudio?.ui('remove');
            if (isTrack) upFlash(res.targets);
            else if (pos) upFlash([pos]);
            const rc = res.refundCount || 1;
            say(en ? `Downgraded to ${res.mat.name}, refunded ${rc}× ${res.refundName}` : `已${downMulti ? `一键将 ${res.count} 节履带` : ''}降级为【${res.mat.name}】，返还 ${res.refundName} ×${rc}`);
            changed();
            SA.UI.openModal(modalTitle(isQuad, en), renderBody());
          }
        }, en
          ? `⬇ Downgrade ${downMulti ? `All ${matDown.count} ` : ''}to ${matDown.mat.name} (+${matDown.refundCount || 1} ${matDown.refundName})`
          : `⬇ ${downMulti ? `全降(${matDown.count})为` : '降为'}【${matDown.mat.name}】· 返 ${matDown.refundName} ×${matDown.refundCount || 1}`) : null);

      const baseLookName = isQuad ? QUAD_TIER_NAMES[curMt] : TRACK_TIER_NAMES[curMt];
      const header = h('div', { class: 'chup-head' },
        h('div', { class: 'chup-preview' }, previewEl),
        h('div', { class: 'chup-summary' },
          h('div', { class: 'chup-title-row' },
            h('b', {}, curVar ? `${M[cell.id].name} · ${en ? (curVar.nameEn || curVar.name) : curVar.name}` : M[cell.id].name),
            SA.CampUI.matChip(curMt),
            !curVar && baseLookName ? h('span', { class: 'chup-track-look' }, baseLookName) : null),
          h('div', { class: 'chup-ingots' },
            h('span', {}, `£ ${d().money}`),
            h('span', { class: 'ing-w' }, `◆ ${SA.INGOTS?.wootz?.name || '乌兹钢锭'} ${d().ingots?.wootz || 0}`),
            h('span', { class: 'ing-a' }, `✧ ${SA.INGOTS?.aether?.name || '以太结晶'} ${d().ingots?.aether || 0}`)),
          matActs));

      // 构型卡片网格：标准构型 + 对应底盘免费改装分支（全部保持当前材质不变，特点+缺点分色显示）
      const grid = h('div', { class: 'chup-grid' });

      const stdActive = !curVarKey;
      grid.append(h('button', {
        type: 'button',
        class: `chup-card${stdActive ? ' is-active' : ''}`,
        onclick: () => {
          if (stdActive) return;
          const res = S.applyChassisVariant?.(cell, null, true);
          if (!res?.ok) { say(res?.why || '切换失败', true); return; }
          SA.WarAudio?.ui('switch');
          say(en ? `Switched to standard ${M[cell.id].name}` : `已免费切换为标准${M[cell.id].name}`);
          changed();
          SA.UI.openModal(modalTitle(isQuad, en), renderBody());
        }
      },
        h('div', { class: 'chup-card-top' },
          h('div', { class: 'chup-card-ico' }, SA.PX?.ui?.img ? SA.PX.ui.img(SA.PX.trim(SA.SPR.moduleCanvas(cell.id, 1, curMt)), 1) : null),
          h('div', { class: 'chup-card-hd' },
            h('b', {}, isQuad ? (en ? 'Standard Quad' : '标准四足构型') : (en ? 'Standard Track' : '标准履带构型')),
            h('small', {}, baseLookName ? `${baseLookName} · ${en ? 'Balanced, no drawback' : '均衡稳健，无额外缺点'}` : (en ? 'Balanced base chassis' : '均衡稳健，无额外缺点'))),
          stdActive ? h('span', { class: 'chup-cur-badge' }, en ? 'ACTIVE' : '当前') : null),
        h('div', { class: 'chup-card-foot' }, stdActive ? (en ? 'ACTIVE' : '当前使用') : (en ? 'Free Switch' : '免费切换'))));

      for (const v of variants) {
        const isActive = curVarKey === v.key;
        const plan = S.chassisUpgradePlan?.(cell, v.key, true) || { ok: false };
        const icoCanvas = SA.SPR.moduleCanvas(cell.id, 1, curMt, v.look);
        const icoEl = SA.PX?.ui?.img ? SA.PX.ui.img(SA.PX.trim(icoCanvas), 1) : icoCanvas;
        const proTags = [], conTags = [];
        for (const [bk, bv] of Object.entries(v.bonuses || {})) {
          const line = SA.RulesText?.formatBonusLines?.({ [bk]: bv }, en ? 'en' : 'zh')?.[0];
          if (!line) continue;
          const isCon = (bk === 'coalUse' || bk === 'waterUse') ? bv > 0 : bv < 0;
          if (isCon) conTags.push(line);
          else proTags.push(line);
        }

        grid.append(h('button', {
          type: 'button',
          class: `chup-card${isActive ? ' is-active' : ''}${!v.unlocked ? ' is-locked' : !plan.ok ? ' is-blocked' : ''}`,
          onclick: () => {
            if (isActive) return;
            if (!v.unlocked) { say(en ? (v.unlockHintEn || 'Locked') : (v.unlockHint || '尚未解锁'), true); return; }
            if (!plan.ok) { say(plan.why || (en ? 'Unavailable' : '暂不可切换'), true); return; }
            const res = S.applyChassisVariant?.(cell, v.key, true);
            if (!res?.ok) { say(res?.why || '改装失败', true); return; }
            SA.WarAudio?.ui('upgrade');
            if (pos) upFlash([pos]);
            const stashedNote = res.stashedNames?.length
              ? (en ? ` (Returned ${res.stashedNames.length} blocked part(s) to inventory)` : `（已将巨轮占位的 ${res.stashedNames.join('、')} 退回库存）`)
              : '';
            say(en ? `Refitted chassis to ${v.nameEn || v.name}${stashedNote}` : `已免费将全车${M[cell.id].name}改装为【${v.name}】${stashedNote}`);
            changed();
            SA.UI.openModal(modalTitle(isQuad, en), renderBody());
          }
        },
          h('div', { class: 'chup-card-top' },
            h('div', { class: 'chup-card-ico' }, icoEl),
            h('div', { class: 'chup-card-hd' },
              h('b', {}, en ? (v.nameEn || v.name) : v.name),
              h('small', {}, v.minCount
                ? (en ? `Requires ${v.minCount}+ tracks · Free refit` : `需 ≥${v.minCount} 节履带成车 · 免费改装`)
                : (en ? 'Free refit · keeps current material' : '免费改装 · 保持当前材质'))),
            isActive ? h('span', { class: 'chup-cur-badge' }, en ? 'ACTIVE' : '当前') : null),
          (proTags.length || conTags.length) ? h('div', { class: 'chup-card-bonuses' },
            ...proTags.map(b => h('span', { class: 'chup-pro' }, `✦ ${b}`)),
            ...conTags.map(b => h('span', { class: 'chup-con' }, `▾ ${b}`))) : null,
          (!en && v.mechDesc) ? h('div', { class: 'chup-card-mech' }, v.mechDesc) : null,
          (en ? (v.descEn || v.desc || v.mechDesc) : v.desc)
            ? h('div', { class: 'chup-card-desc' }, en ? (v.descEn || v.desc || v.mechDesc) : v.desc)
            : null,
          h('div', { class: 'chup-card-foot' },
            isActive ? (en ? 'ACTIVE' : '当前使用') : !v.unlocked ? (en ? v.unlockHintEn : v.unlockHint) : !plan.ok ? (plan.why || (en ? 'Unavailable' : '暂不满足条件')) : (en ? 'Free Switch' : '免费切换'))));
      }

      wrap.append(header, grid);
      return wrap;
    };
    const en = isEn();
    SA.UI.openModal(modalTitle(cell.id === 'quad', en), renderBody());
  }

  // 车体框架详情大弹窗（占满整个蓝图页）：展示高清缩略图、蓝图占地位置大小网格、完整规格与切换/购买操作。
  function openHullModal(hullId) {
    st.hullInspect = hullId;
    if (mobileDrawerMode()) setDrawer(null);
    SA.WarAudio?.ui('open', 1);
    renderHullModal();
    if (st.dock === 'hulls') renderInv();
  }
  function closeHullModal() {
    if (!st.hullInspect) return;
    st.hullInspect = null;
    SA.WarAudio?.ui('close', 1);
    renderHullModal();
    // 浏览后返回刚才的车体清单。实际换车走完成回调，仍直接回到蓝图。
    if (st.dock === 'hulls') {
      if (mobileDrawerMode()) setDrawer('right');
      renderInv();
    }
  }
  function hullSpecMeta(hull) {
    const en = isEn();
    const allowName = id => SA.Config.text(`editor_hull_allow_${id}`) || id;
    const unlimTxt = SA.Config.text('editor_hull_unlimited');
    const totalW = K.COLS / 2, totalH = K.ROWS / 2;
    const bigW = +(hull.envelope.cols / 2).toFixed(1), bigH = +(hull.envelope.rows / 2).toFixed(1);
    const sizeTxt = hull.free
      ? SA.Config.text('editor_hull_size_free', totalW, totalH)
      : SA.Config.text('editor_hull_size', bigW, bigH);
    const shortSize = hull.free
      ? (en ? `All ${totalW}×${totalH}` : `全图 ${totalW}×${totalH} 格`)
      : (en ? `${bigW}×${bigH}` : `${bigW}×${bigH} 格`);
    const chassisCols = hull.free ? K.COLS : (hull.chassisMaxCols || Math.min(K.COLS, (hull.tier || 1) * 4));
    const chassisBig = Math.max(1, Math.round(chassisCols / 2));
    const chassisTxt = hull.free
      ? SA.Config.text('editor_hull_chassis_free')
      : chassisCols >= K.COLS
        ? SA.Config.text('editor_hull_chassis_full')
        : SA.Config.text('editor_hull_chassis_cap', chassisBig);
    const boiler = hull.boilerMax ? (M[hull.boilerMax]?.name || hull.boilerMax) : unlimTxt;
    const weapon = hull.weapon?.max == null ? unlimTxt
      : SA.Config.text('editor_hull_weapon_count', hull.weapon.max, (hull.weapon.allow || []).map(allowName).join(en ? ', ' : '、'));
    const meleeKey = hull.free ? 'strong' : (hull.melee === 'none' ? 'none' : hull.melee === 'strong' ? 'strong' : 'normal');
    const melee = hull.free ? unlimTxt : SA.Config.text(`editor_hull_melee_${meleeKey}`);
    return { sizeTxt, shortSize, chassisTxt, boiler, weapon, melee, meleeKey, unlimTxt };
  }
  function renderHullModal() {
    if (!hullModalEl) return;
    const hulls = (SA.S.visibleHullList ? SA.S.visibleHullList() : SA.S.hullList?.()) || [];
    const hull = st.hullInspect ? hulls.find(x => x.id === st.hullInspect) : null;
    if (!hull || st.first || stageWorkbench()) {
      hullModalEl.hidden = true;
      hullModalEl.innerHTML = '';
      return;
    }
    const en = isEn();
    const TIER_SEAL = ['', 'I', 'II', 'III', 'IV', '★'];
    const hullLabel = item => (en ? (item.nameEn || item.name) : item.name);
    const idx = hulls.indexOf(hull);
    const prevHull = hulls[(idx - 1 + hulls.length) % hulls.length];
    const nextHull = hulls[(idx + 1) % hulls.length];
    const current = veh().hullId;
    const unlocked = SA.S.hullUnlocked(hull.id), active = hull.id === current;
    const price = SA.S.hullPrice(hull.id);
    const missingUnlocks = unlocked ? [] : (SA.S.hullMissingUnlocks?.(hull.id) || []);
    const spec = hullSpecMeta(hull);
    const presetItems = hullPresetItems(hull);
    const canBuy = !unlocked && !hull.free && has('shop') && !missingUnlocks.length && d().money >= price;
    const ownsPart = pid => {
      let have = S.invCount(pid);
      SA.V.each(veh(), cell => { if (cell.id === pid) have++; });
      return have;
    };
    const onBuy = () => {
      if (!canBuy || !SA.S.buyHull(hull.id)) return;
      SA.WarAudio?.ui('confirm', 1);
      changed();
    };
    const onSwitchMode = (mode) => {
      if (!unlocked || !SA.S.switchHull(hull.id, mode)) return;
      SA.WarAudio?.ui('confirm', 1);
      st.hullInspect = null;
      if (mode === 'keep') {
        const cnt = SA.V.issues(veh()).length;
        SA.UI.toast(cnt > 0
          ? (en ? `Switched to ${hullLabel(hull)} with current layout — ${cnt} issue(s) flashing red to adjust`
                : `已沿用当前布局切至「${hullLabel(hull)}」，有 ${cnt} 处超出规范已标红闪烁，请直接修改`)
          : (en ? `Switched to ${hullLabel(hull)} with current layout`
                : `已沿用当前布局切换至「${hullLabel(hull)}」`));
      }
      changed();
    };
    let curPartCount = 0;
    SA.V.each(veh(), () => curPartCount++);
    const onSaveCurrentBp = () => {
      const name = SA.Blueprints.save();
      if (!name) { SA.UI.toast(SA.Config.text('editor_bp_failed')); return; }
      SA.WarAudio?.ui('save');
      SA.UI.toast(SA.Config.text('editor_3ba65d126dd6', name));
    };
    const footActions = [];
    if (curPartCount > 0 && bpOpen()) {
      footActions.push(h('button', {
        type: 'button',
        class: 'btn',
        title: en ? 'Save your current vehicle to Blueprints before switching hull' : '将当前车辆直接保存为个人蓝图，方便随时跨车体套用',
        onclick: onSaveCurrentBp
      }, en ? 'Save Current as Plan' : '存当前为蓝图'));
    }
    if (!unlocked) {
      const buyLabelTxt = hull.free ? SA.Config.text('editor_hull_locked')
        : missingUnlocks.length ? SA.Config.text('editor_hull_parts_locked')
        : `${SA.Config.text('editor_hull_buy')} ${money(price)}`;
      footActions.push(h('button', {
        type: 'button',
        class: `btn${canBuy ? ' primary' : ''}`,
        disabled: !canBuy,
        onclick: onBuy
      }, buyLabelTxt));
    } else {
      if (!active && curPartCount > 0) {
        footActions.push(h('button', {
          type: 'button',
          class: 'btn primary',
          title: en ? 'Carry current parts into this hull; any invalid spots will flash red to adjust' : '保留当前全部零件直接切到该车体，不合规部位会红框闪烁提醒修改',
          onclick: () => onSwitchMode('keep')
        }, en ? 'Switch & Keep Layout' : '带入当前布局'));
      }
      if (!hull.free) {
        footActions.push(h('button', {
          type: 'button',
          class: (!active && curPartCount > 0) ? 'btn' : 'btn primary',
          onclick: () => onSwitchMode('preset')
        }, SA.Config.text(active ? 'editor_hull_apply_preset' : 'editor_hull_use_preset')));
      }
      footActions.push(h('button', {
        type: 'button',
        class: (hull.free && (active || !curPartCount)) ? 'btn primary' : 'btn',
        onclick: () => onSwitchMode('empty')
      }, SA.Config.text(active ? 'editor_hull_clear_rebuild' : 'editor_hull_use_empty')));
    }
    footActions.push(h('button', { type: 'button', class: 'btn', onclick: closeHullModal }, SA.Config.text('ui_3fd47edce45b')));

    hullModalEl.innerHTML = '';
    hullModalEl.append(
      h('div', { class: `hsm-card${hull.free ? ' hull-free' : ''}${active ? ' active' : ''}` },
        h('div', { class: 'hsm-head' },
          h('div', { class: 'hsm-title' },
            h('span', { class: 'hdc-tier' }, TIER_SEAL[hull.tier] || 'I'),
            h('h2', {}, hullLabel(hull)),
            active ? h('span', { class: 'hull-badge-cur' }, SA.Config.text('editor_hull_current'))
              : unlocked ? h('span', { class: 'hdc-owned' }, SA.Config.text('editor_hull_owned'))
              : h('span', { class: 'hull-badge-price' }, money(price))),
          h('div', { class: 'hsm-nav' },
            h('button', { type: 'button', class: 'btn small', title: hullLabel(prevHull), onclick: () => openHullModal(prevHull.id) }, '◀'),
            h('span', { class: 'hsm-idx' }, `${idx + 1} / ${hulls.length}`),
            h('button', { type: 'button', class: 'btn small', title: hullLabel(nextHull), onclick: () => openHullModal(nextHull.id) }, '▶'),
            h('button', { type: 'button', class: 'btn small hsm-close', onclick: closeHullModal }, SA.Config.text('ui_3fd47edce45b')))),
        h('div', { class: 'hsm-body' },
          h('div', { class: 'hsm-main-grid' },
            h('div', { class: 'hsm-pane hsm-map-pane' },
              h('div', { class: 'hsm-pane-lb' }, SA.Config.text('editor_hull_footprint_title')),
              h('div', { class: 'hsm-map-box' }, hullFootprintMap(hull))),
            h('div', { class: 'hsm-right-col' },
              h('div', { class: 'hsm-pane hsm-rig-pane' },
                h('div', { class: 'hsm-pane-lb' }, SA.Config.text('editor_hull_preview_title')),
                h('div', { class: 'hsm-rig-box' },
                  hull.free
                    ? h('div', { class: 'hsm-free-note' }, SA.Config.text('editor_hull_free_preview_note'))
                    : hullPresetThumb(hull, 2))),
              presetItems.length ? h('div', { class: 'hsm-pane hsm-preset-pane' },
                h('div', { class: 'hsm-pane-lb' }, SA.Config.text('editor_hull_preset').replace(/[：:]\s*$/, '')),
                h('div', { class: 'hsm-preset-grid' }, ...presetItems.map(({ id, count }) => {
                  const have = ownsPart(id);
                  const pic = bigPic(id, SA.buyMt(id));
                  return h('div', { class: `hsm-part-chip${have >= count ? ' has' : ''}`, title: M[id]?.name || id },
                    h('span', { class: 'hpc-ico' }, pic),
                    h('span', { class: 'hpc-nm' }, M[id]?.name || id),
                    count > 1 ? h('span', { class: 'hpc-cnt' }, `×${count}`) : null);
                }))) : null,
              h('div', { class: 'hsm-specs' },
                h('span', { class: 'hull-chip hc-size' }, spec.sizeTxt),
                h('span', { class: 'hull-chip hc-chassis' }, spec.chassisTxt),
                (() => {
                  const previewLoad = hull.loadKg == null ? null : SA.V.hullLoadInfo?.(veh(), { hull, includeSkills: true });
                  const baseTxt = hull.loadKg == null ? spec.unlimTxt : SA.tons(hull.loadKg);
                  const effTxt = previewLoad && !previewLoad.free && previewLoad.loadKg > hull.loadKg
                    ? (en ? `${baseTxt} → Now ${SA.tons(previewLoad.loadKg)}` : `${baseTxt}（当前 ${SA.tons(previewLoad.loadKg)}）`)
                    : (hull.loadKg == null ? baseTxt : (en ? `${baseTxt} (Brass base)` : `${baseTxt}（黄铜基准）`));
                  const loadHint = hull.loadKg == null ? ''
                    : (en
                      ? 'Base load capacity at Brass (T1) chassis; scales up with chassis material tier & load skills, compatible with all chassis types.'
                      : '车体在黄铜底盘下的基础承重上限；随底盘材质升级与承重技能动态提高，兼容全部底盘型号。');
                  return h('span', { class: 'hull-chip hc-load', title: loadHint },
                    en ? `Base Load ${effTxt}` : `基础承重 ${effTxt}`);
                })(),
                h('span', { class: 'hull-chip hc-boiler' }, SA.Config.text('editor_hull_boiler', spec.boiler)),
                h('span', { class: 'hull-chip hc-crew' }, SA.Config.text('editor_hull_cockpit', hull.cockpitMax == null ? spec.unlimTxt : hull.cockpitMax)),
                h('span', { class: 'hull-chip hc-weap' }, SA.Config.text('editor_hull_weapons', spec.weapon)),
                h('span', { class: `hull-chip hc-melee melee-${spec.meleeKey}` }, SA.Config.text('editor_hull_melee', spec.melee))),
              (() => {
                const minTags = SA.V.formatHullMinimums?.(hull, en ? 'en' : 'zh') || [];
                const status = active ? SA.V.hullMinimumStatus?.(veh(), hull) : null;
                return minTags.length ? h('div', { class: 'hsm-pane hsm-min-pane' },
                  h('div', { class: 'hsm-pane-lb' },
                    en ? 'Minimum Build Quota' : '最低编制下限',
                    status && !status.ok
                      ? h('span', { style: 'margin-left:8px;color:#e87d65;font-weight:700;' },
                        en ? `(${status.items.length} unmet)` : `（尚有 ${status.items.length} 项未达标）`)
                      : status && status.req.hasAny
                        ? h('span', { style: 'margin-left:8px;color:#7ed69a;font-weight:700;' },
                          en ? '(Met)' : '（已达标）')
                        : null),
                  h('div', { class: 'hsm-bonus-list' }, ...minTags.map(tag => h('span', { class: 'hsm-bonus-tag' }, `▪ ${tag}`)))) : null;
              })(),
              (() => {
                const tags = [];
                for (const [bk, bv] of Object.entries(hull.bonuses || {})) {
                  const line = SA.RulesText?.formatBonusLines?.({ [bk]: bv }, en ? 'en' : 'zh')?.[0];
                  if (!line) continue;
                  const isCon = (bk === 'coalUse' || bk === 'waterUse') ? bv > 0 : bv < 0;
                  tags.push({ line, isCon });
                }
                return tags.length ? h('div', { class: 'hsm-pane hsm-bonus-pane' },
                  h('div', { class: 'hsm-pane-lb' }, en ? 'Hull Doctrine Bonuses' : '车体流派加成'),
                  h('div', { class: 'hsm-bonus-list' }, ...tags.map(t => h('span', { class: `hsm-bonus-tag${t.isCon ? ' is-con' : ''}` }, `${t.isCon ? '▾' : '✦'} ${t.line}`)))) : null;
              })(),
              hull.desc ? h('div', { class: 'hsm-pane hsm-desc-pane' },
                h('div', { class: 'hsm-pane-lb' }, en ? 'Engineering Notes' : '架构简介'),
                h('p', { class: 'hsm-desc-txt' }, hull.desc)) : null,
              missingUnlocks.length ? h('div', { class: 'hdc-missing-unlock' },
                h('b', {}, SA.Config.text('editor_hull_missing_unlocks')),
                h('span', {}, missingUnlocks.map(pid => M[pid]?.name || pid).join(en ? ', ' : '、'))) : null))),
        h('div', { class: 'hsm-foot' }, ...footActions)));
    hullModalEl.hidden = false;
  }

  // 右侧「车体框架」页签：紧凑列表，点击任意框架即在蓝图区展开占满蓝图页的详情大弹窗。
  function renderHullsCatalog() {
    const en = isEn();
    const current = veh().hullId, missing = veh().hullGhosts || [];
    const TIER_SEAL = ['', 'I', 'II', 'III', 'IV', '★'];
    const hullLabel = hull => (en ? (hull.nameEn || hull.name) : hull.name);
    if (missing.length) {
      invEl.append(h('div', { class: 'hull-missing-bar' },
        h('div', { class: 'hull-missing-info' },
          h('b', {}, SA.Config.text('editor_hull_missing')),
          h('span', {}, missing.map(x => `${M[x.id]?.name || x.id} ×${x.count}`).join(en ? ', ' : '、'))),
        h('button', {
          type: 'button',
          class: 'btn small primary',
          disabled: !has('shop'),
          onclick: () => { if (SA.S.buyHullMissing(current)) changed(); }
        }, SA.Config.text('editor_hull_buy_missing'))));
    }
    const listWrap = h('div', { class: 'hull-nav-list' });
    const hulls = SA.S.visibleHullList ? SA.S.visibleHullList() : SA.S.hullList();
    for (const hull of hulls) {
      const unlocked = SA.S.hullUnlocked(hull.id), active = hull.id === current;
      const inspecting = st.hullInspect === hull.id;
      const price = SA.S.hullPrice(hull.id);
      const missingUnlocks = unlocked ? [] : (SA.S.hullMissingUnlocks?.(hull.id) || []);
      const spec = hullSpecMeta(hull);
      const badge = active ? h('span', { class: 'hull-badge-cur' }, SA.Config.text('editor_hull_current'))
        : unlocked ? h('span', { class: 'hdc-owned' }, SA.Config.text('editor_hull_owned'))
        : hull.free || missingUnlocks.length ? h('span', { class: 'hull-badge-lock' }, SA.Config.text('editor_hull_locked'))
        : h('span', { class: 'hull-badge-price' }, money(price));
      listWrap.append(h('button', {
        type: 'button',
        class: `hull-nav-item${active ? ' active' : ''}${inspecting ? ' inspecting' : ''}${unlocked ? ' unlocked' : ' locked'}${hull.free ? ' hull-free' : ''}`,
        onclick: () => openHullModal(hull.id)
      },
        h('span', { class: 'hni-thumb' }, hullPresetThumb(hull, 1)),
        h('span', { class: 'hni-meta' },
          h('span', { class: 'hni-top' },
            h('span', { class: 'hdc-tier' }, TIER_SEAL[hull.tier] || 'I'),
            h('b', { class: 'hni-name' }, hullLabel(hull))),
          h('span', { class: 'hni-sub' },
            h('span', { class: 'hni-size' }, spec.shortSize),
            badge))));
    }
    invEl.append(listWrap);
  }
  function hullDialog() {
    if (st.first || stageWorkbench()) return;
    setDock('hulls');
    const vis = SA.S.visibleHullList ? SA.S.visibleHullList() : SA.S.hullList();
    openHullModal(veh().hullId || vis[0]?.id);
  }
  function renderModeTabs() {
    if (!dockTabsEl) return;
    const show = st.dock !== 'bps' && !st.first && !stageWorkbench();
    dockTabsEl.hidden = !show;
    dockTabsEl.innerHTML = '';
    if (!show) return;
    const en = isEn();
    const pts = S.upgradePoints?.() || 0;
    const tabBtns = [
      h('button', {
        type: 'button', role: 'tab', 'aria-selected': String(st.dock === 'mods'),
        class: `pm-tab${st.dock === 'mods' ? ' on' : ''}`,
        onclick: () => setDock('mods')
      }, SA.Config.text('editor_7d9c9bca7baf')),
      h('button', {
        type: 'button', role: 'tab', 'aria-selected': String(st.dock === 'workshop'),
        class: `pm-tab${st.dock === 'workshop' ? ' on' : ''}`,
        onclick: () => setDock('workshop')
      }, SA.Config.text('editor_upgrade_tab'), pts > 0 ? h('span', { class: 'utree-btn-pts' }, `✦${pts}`) : null),
      h('button', {
        type: 'button', role: 'tab', 'aria-selected': String(st.dock === 'hulls'),
        class: `pm-tab${st.dock === 'hulls' ? ' on' : ''}`,
        onclick: () => setDock('hulls')
      }, SA.Config.text('editor_hull_frame')),
    ];
    if (has('shop')) {
      tabBtns.push(h('button', {
        type: 'button', role: 'tab', 'aria-selected': String(st.dock === 'materials'),
        class: `pm-tab${st.dock === 'materials' ? ' on' : ''}`,
        onclick: () => setDock('materials')
      }, en ? '◈ Materials' : '◈ 材料'));
    }
    dockTabsEl.append(...tabBtns);
  }

  // ==================== 商店「材料」标签页（凭五级资格证逐级解锁采购） ====================
  function renderMaterialsShop() {
    const en = isEn();
    const lv = SA.S.licenseLevel?.() || 0;
    const curLic = SA.S.licenseInfo?.(lv);
    const items = SA.S.materialShopList?.() || [];
    const curMatName = SA.MATS[SA.Camp.maxMat()]?.name || '黄铜';
    const wrap = h('div', { class: 'mat-shop-wrap' },
      h('div', { class: 'mat-shop-hd' },
        h('div', { class: 'mat-shop-title' },
          h('b', {}, en ? '◈ Royal Material Exchange' : '◈ 皇家特许材料行'),
          h('small', {}, curLic
            ? (en ? `${curLic.roman} ${curLic.nameEn} · Forging Cap: ${curMatName}` : `当前执证：${curLic.roman} ${curLic.name} · 锻造上限：${curMatName}`)
            : (en ? `Forging Cap: ${curMatName} · Earn Licenses to unlock higher tiers` : `当前锻造上限：${curMatName} · 考取资格证逐级解锁更高材质`))),
        h('button', { type: 'button', class: 'btn small', onclick: () => openLicenseBookModal() },
          en ? 'Licenses' : '查看资格证')),
      h('div', { class: 'mat-shop-guide' },
        h('span', {}, en
          ? 'How to upgrade materials: click any mounted part on your vehicle and press "Upgrade Material", or toggle the "Upgrade Material" button above the blueprint.'
          : '材质升级方法：选中车上任意部件后点击底栏「⬆ 升材」，或点击蓝图上方「升级材质」按钮即可逐件/批量锻造升级。'),
        upOpen() ? h('button', {
          type: 'button',
          class: `btn small${st.up ? ' primary' : ''}`,
          onclick: () => setUp(!st.up)
        }, st.up ? (en ? 'Exit Forge Mode' : '退出升材模式') : (en ? 'Forge Parts Now' : '立即升级材质')) : null));
    for (const item of items) {
      const canBuy = item.unlocked && item.remaining > 0 && d().money >= item.price;
      const quotaTxt = item.unlimited
        ? (en ? '∞ Unlimited (Champion)' : '∞ 不限量（登顶特权）')
        : (en ? `Left ${item.remaining} / Unlocked ${item.quota} (Pre-Queen Cap ${item.cap})` : `可购余量 ${item.remaining} / 已解锁 ${item.quota}（通关前上限 ${item.cap}）`);
      const bd = item.breakdown || {};
      const nextTips = [];
      if (!item.unlimited) {
        if (item.nextCrown) nextTips.push(en ? `Beat ${item.nextCrown.nameEn}` : `击败${item.nextCrown.name}`);
        if (item.nextHonor) nextTips.push(en ? `Honor/Side wins ${item.optWins}/${item.nextHonor.wins}` : `荣誉/支线累计 ${item.optWins}/${item.nextHonor.wins} 胜`);
        if (bd.skill < bd.skillCap) nextTips.push(item.id === 'wootz'
          ? (en ? 'Upgrade Wholesale / Wootz Smelting' : '升级商会批购/乌兹钢冶炼')
          : (en ? 'Upgrade Aether Refining' : '升级以太精炼'));
      }
      wrap.append(h('div', { class: `mat-shop-card mat-${item.id}${item.unlocked ? '' : ' is-locked'}` },
        h('div', { class: 'mat-card-top' },
          h('span', { class: 'mat-card-ico' }, item.id === 'wootz' ? '◆' : '✧'),
          h('div', { class: 'mat-card-meta' },
            h('b', {}, en ? item.nameEn : item.name),
            h('span', { class: 'mat-card-own' }, en ? `Owned: ${item.owned}` : `当前持有：${item.owned}`)),
          h('span', { class: 'mat-card-price' }, money(item.price))),
        h('p', { class: 'mat-card-desc' }, en ? item.descEn : item.desc),
        !en && item.flavor ? h('p', { class: 'mat-card-flavor' }, item.flavor) : null,
        !item.unlimited ? h('div', { class: 'mat-quota-bd' },
          h('span', {}, en ? `License ${bd.license}/${bd.licenseCap}` : `资格证 ${bd.license}/${bd.licenseCap}`),
          h('span', {}, en ? `Crown ${bd.crown}/${bd.crownCap}` : `冠军赛 ${bd.crown}/${bd.crownCap}`),
          h('span', {}, en ? `Honor ${bd.honor}/${bd.honorCap}` : `荣誉胜场 ${bd.honor}/${bd.honorCap}`),
          h('span', {}, en ? `Skills ${bd.skill}/${bd.skillCap}` : `工坊技能 ${bd.skill}/${bd.skillCap}`)) : null,
        nextTips.length ? h('div', { class: 'mat-quota-next' },
          (en ? 'Next quota: ' : '下批配额途径：') + nextTips.join(en ? ' · ' : ' / ')) : null,
        h('div', { class: 'mat-card-foot' },
          h('span', { class: 'mat-card-quota' }, item.unlocked
            ? quotaTxt
            : (en ? `Requires License ${['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'][item.reqLicense]}` : `需考取 ${['', '一', '二', '三', '四', '五'][item.reqLicense]}级资格证解锁`)),
          h('button', {
            type: 'button',
            class: `btn small${canBuy ? ' primary' : ''}`,
            disabled: !canBuy,
            onclick: () => {
              if (!SA.S.buyMaterial?.(item.id)) return;
              SA.WarAudio?.ui('pay');
              SA.UI.toast(en ? `Purchased 1× ${item.nameEn}` : `已购入 ${item.name} ×1`);
              changed();
            }
          }, item.unlocked ? (item.remaining <= 0 ? (en ? 'Quota Full' : '当前配额已买满') : (en ? 'Buy ×1' : '购入 ×1')) : (en ? 'Locked' : '未授权')))));
    }
    // 舒适猫窝卡片：与设置中的「猫猫模式」联动，关闭猫猫模式后自动隐藏；买完后支持随时收起与重新部署。
    const catMode = SA.UI?.catModeOn ? SA.UI.catModeOn() : true;
    if (catMode && SA.S.catBedsCount) {
      const beds = SA.S.catBedsCount();
      const deployed = SA.S.catBedsDeployed ? SA.S.catBedsDeployed() : true;
      const bedPrice = SA.S.catBedPrice();
      const bedFull = beds >= 3;
      const canBuyBed = !bedFull && d().money >= bedPrice;
      const statusTxt = beds === 0
        ? (en ? 'Remaining slots: 3' : '还可购入：3 个')
        : !deployed
          ? (en ? `Stowed (${beds}/3) · Cats roaming freely` : `已收起（${beds}/3）· 小猫自由乱跑中`)
          : bedFull
            ? (en ? 'Deployed · All 3 cats napping in beds' : '已部署 · 全部 3 只小猫乖乖睡在窝里')
            : (en ? `Deployed · ${beds} cat(s) resting, ${3 - beds} left` : `已部署 · ${beds} 只入窝，还可购 ${3 - beds} 个`);
      wrap.append(h('div', { class: `mat-shop-card mat-catbed${bedFull && deployed ? ' is-full' : ''}` },
        h('div', { class: 'mat-card-top' },
          h('span', { class: 'mat-card-ico' }, '🐾'),
          h('div', { class: 'mat-card-meta' },
            h('b', {}, en ? 'Cozy Cat Bed' : '工作室舒适猫窝'),
            h('span', { class: 'mat-card-own' }, en ? `Owned: ${beds}/3` : `已购数量：${beds}/3`)),
          h('span', { class: 'mat-card-price' }, bedFull ? (en ? 'FULL' : '已买齐') : money(bedPrice))),
        h('p', { class: 'mat-card-desc' }, en
          ? 'Each bed settles 1 workshop cat to nap peacefully. Buy all 3 to keep them curled up, or stow beds anytime to let them roam again!'
          : '每买 1 个猫窝，就有 1 只小猫乖乖蜷在窝里打盹；买齐 3 个后全部小猫不乱跑，也可随时「收起」放猫出来玩或「重新部署」！'),
        h('div', { class: 'mat-card-foot' },
          h('span', { class: 'mat-card-quota' }, statusTxt),
          h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
            beds > 0 ? h('button', {
              type: 'button',
              class: `btn small${deployed ? '' : ' primary'}`,
              onclick: () => {
                const nowOn = SA.S.toggleCatBeds?.();
                SA.WarAudio?.ui('switch');
                SA.UI.toast(nowOn
                  ? (en ? `Redeployed ${beds} cat bed(s)! Cats curled back in.` : `已重新部署 ${beds} 个猫窝，小猫乖乖钻回窝里啦！`)
                  : (en ? 'Cat beds stowed — cats are roaming freely again!' : '已收起猫窝，小猫又出来满工作室乱跑啦！'));
                renderDock();
              }
            }, deployed ? (en ? 'Stow Beds' : '收起') : (en ? 'Redeploy' : '重新部署')) : null,
            !bedFull ? h('button', {
              type: 'button',
              class: `btn small${canBuyBed ? ' primary' : ''}`,
              disabled: !canBuyBed,
              onclick: () => {
                const res = SA.S.buyCatBed?.();
                if (!res?.ok) { if (res?.reason) SA.UI.toast(res.reason); return; }
                SA.WarAudio?.ui('pay');
                SA.UI.toast(res.count >= 3
                  ? (en ? 'Bought 3rd Cat Bed! All cats are now napping peacefully.' : '已买齐 3 个猫窝！全部小猫都乖乖待在窝里啦')
                  : (en ? `Bought Cat Bed (${res.count}/3)! A cat curled right into it.` : `已购入猫窝（${res.count}/3），1 只小猫已经乖乖钻进窝里！`));
                changed();
              }
            }, en ? `Buy · ${money(bedPrice)}` : `购入 · ${money(bedPrice)}`) : null))));
    }
    wrap.append(h('div', { class: 'mat-shop-tip' },
      en ? 'Tip: Honor Matches & License promotions also award abundant Wootz Ingots and Aether Crystals.'
         : '提示：挑战荣誉赛与晋升五级资格证同样会直接颁发大量乌兹钢锭与以太结晶。'));
    invEl.append(wrap);
  }

  // ==================== 五级资格证仪式感演出：像素飞信 → 羊皮纸证书 + 亲手盖火漆印 → 车间常驻徽章 ====================
  let licFlyEl = null, licModalEl = null, licFlyTimer;
  // 火漆和印柄只作按钮装饰，按住移动时不能启动浏览器的原生图片拖放。
  function sealImage(src, className) {
    const img = h('img', { src, class: className, alt: '' });
    img.draggable = false;
    return img;
  }
  function clearLicenseOverlay() {
    // 首函、续函和窄屏自动收起互斥。离开车间或提前点盾徽时，旧计时不能影响下一封。
    clearTimeout(licFlyTimer);
    licFlyEl?.remove(); licFlyEl = null;
    licModalEl?.remove(); licModalEl = null;
  }
  function maybeShowLicenseFlyer() {
    if (SA.current !== 'garage' || !editorEl?.isConnected || licFlyEl || licModalEl || st.first || stageWorkbench()) return;
    const gap = document.querySelector('#side .top-gap');
    if (!gap) return;
    const pending = SA.S.pendingLicenses?.() || [];
    if (!pending.length) return;
    const lv = pending[0];
    const lic = SA.S.licenseInfo?.(lv);
    if (!lic) return;
    const en = isEn();
    SA.WarAudio?.ui('confirm', 1);
    const waxUrl = SA.CrestPx ? SA.CrestPx.waxUrl() : 'assets/royal-wax-seal.png';
    const flyer = h('button', {
      type: 'button',
      class: 'lic-letter-fly',
      onclick: () => openLicenseCertModal(lv)
    },
      h('span', { class: 'lic-env-flap', 'aria-hidden': 'true' }),
      h('span', { class: 'lic-env-wax' },
        sealImage(waxUrl)),
      h('span', { class: 'lic-env-body' },
        h('b', {}, en ? 'Royal Engineering Dispatch!' : '皇家工程委员会羊皮来函！'),
        h('small', {}, en ? `License ${lic.roman} · ${lic.nameEn} — Click to unseal` : `${lic.roman} 级「${lic.name}」授证函 · 点击拆封`)));
    // 来信只用钱包旁的空位，避免让工具按钮横移或在横屏窄栏中截断。余量很小时盾徽仍能拆信。
    gap.append(flyer);
    licFlyEl = flyer;
    // 保留窄屏原有的短暂展示，收起信封不改变待领状态。
    if (compactQuery.matches) licFlyTimer = setTimeout(clearLicenseOverlay, 5000);
  }
  function openLicenseCertModal(lv) {
    clearLicenseOverlay();
    const lic = SA.S.licenseInfo?.(lv);
    if (!lic) return;
    const en = isEn();
    const already = (d()?.license?.claimed || []).includes(lv);
    const rec = d()?.license?.records?.[lv];
    const regNo = d()?.license?.regNo || 6418;
    const estYear = rec?.year || (1872 + lv);
    const workshop = editorEl;
    let stamped = already, stamping = false;
    const certBox = h('div', { class: `lic-cert-paper${stamped ? ' is-stamped' : ''}`, style: `--lic-c:${lic.color}` });
    const serialEl = h('span', {},
      en ? `Cert. No. ${String(rec?.serial || ('No. ' + regNo)).replace(/^No\.\s*/, '')}`
         : `执业编号：第 ${String(rec?.serial || ('No. ' + regNo)).replace(/^No\.\s*/, '')} 号`);
    const dateEl = h('span', {},
      en ? `Issued: A.D. ${estYear}` : `颁证年份：${estYear} 年`);
    const waxUrl = SA.CrestPx ? SA.CrestPx.waxUrl() : 'assets/royal-wax-seal.png';
    const handleUrl = SA.CrestPx ? SA.CrestPx.handleUrl() : 'assets/royal-stamp-handle.png';
    const crestUrl = SA.CrestPx ? SA.CrestPx.crestUrl(lic.level) : (lic.crest || 'assets/crest-lv1.png');
    const buildWaxImpression = (animate = false) => {
      const wrap = h('span', { class: `lic-wax-seal${animate ? ' is-fresh' : ''}` },
        sealImage(waxUrl, 'lic-wax-img'));
      if (animate) {
        for (let i = 0; i < 8; i++) {
          const ang = (Math.PI * 2 * i) / 8 + 0.25;
          const dx = Math.round(Math.cos(ang) * (28 + (i % 2) * 10));
          const dy = Math.round(Math.sin(ang) * (28 + ((i + 1) % 2) * 10));
          wrap.append(h('i', { class: 'wax-spark', style: `--dx:${dx}px;--dy:${dy}px` }));
        }
      }
      return wrap;
    };
    const stampBtn = h('button', {
      type: 'button',
      class: `lic-stamp-zone${stamped ? ' stamped' : ''}`,
      onclick: () => {
        if (stamped || stamping) return;
        stamping = true;
        stampBtn.classList.add('is-pressing');
        const handleImg = sealImage(handleUrl, 'lic-stamp-handle');
        stampBtn.append(handleImg);
        // 180ms 印头按压落纸瞬间：扣章入账 + 震动反馈 + 火漆挤压摊开 + 飞溅微粒
        setTimeout(() => {
          // 原车间已销毁时，迟到的印章不能写入新页面或新存档。
          if (SA.current !== 'garage' || !workshop.isConnected) return;
          const result = SA.S.claimLicense?.(lv);
          if (!result) { stamping = false; stampBtn.classList.remove('is-pressing'); handleImg.remove(); return; }
          stamped = true;
          const rNo = String(result.record?.serial || ('No. ' + regNo)).replace(/^No\.\s*/, '');
          const rYr = result.record?.year || estYear;
          serialEl.textContent = en ? `Cert. No. ${rNo}` : `执业编号：第 ${rNo} 号`;
          dateEl.textContent = en ? `Issued: A.D. ${rYr}` : `颁证年份：${rYr} 年`;
          certBox.classList.add('is-stamped', 'shake-hit');
          stampBtn.classList.add('stamped');
          stampBtn.querySelector('.lic-stamp-prompt')?.remove();
          stampBtn.insertBefore(buildWaxImpression(true), handleImg);
          stampBtn.insertBefore(h('small', {}, en ? 'ROYAL SEALED' : '皇家御印已落'), handleImg);
          SA.WarAudio?.ui('upgrade');
          SA.UI?.topbar?.();
          renderAll();
          closeBtn.textContent = en ? 'Mount Crest in Workshop' : '收起证书 · 悬挂盾徽';
          closeBtn.classList.add('primary');
          closeBtn.disabled = false;
          if (result.unlockedMat) {
            setTimeout(() => {
              if (SA.current !== 'garage' || !workshop.isConnected) return;
              SA.UI?.toast?.(en
                ? `Unlocked ${result.unlockedMat.name} forging! Click any mounted part or "Upgrade Material" above the blueprint.`
                : `已解锁【${result.unlockedMat.name}】材质锻造！选中车上部件或点击画布上方「升级材质」即可升材`);
            }, 340);
          }
          setTimeout(() => {
            handleImg.remove();
            stampBtn.classList.remove('is-pressing');
            stamping = false;
          }, 560);
        }, 180);
      }
    },
      stamped ? buildWaxImpression(false) : h('span', { class: 'lic-stamp-prompt' }, en ? 'CLICK TO PRESS\nROYAL WAX SEAL' : '点击亲手按压\n皇家火漆御印'),
      stamped ? h('small', {}, en ? 'ROYAL SEALED' : '皇家御印已落') : null);

    const dismissCert = () => {
      clearLicenseOverlay();
      if (stamped) {
        const more = SA.S.pendingLicenses?.() || [];
        if (more.length) licFlyTimer = setTimeout(maybeShowLicenseFlyer, 260);
      }
    };
    const closeBtn = h('button', {
      type: 'button',
      class: `btn${stamped ? ' primary' : ''}`,
      disabled: !stamped,
      onclick: dismissCert
    }, stamped ? (en ? 'Close Charter' : '收起证书') : (en ? 'Press Royal Wax Seal First' : '请先点击右侧按压火漆御印'));
    const topCloseBtn = h('button', {
      type: 'button',
      class: 'lic-cert-close',
      title: en ? 'Close' : '关闭',
      'aria-label': en ? 'Close' : '关闭',
      onclick: dismissCert
    }, '✕');

    const giftHull = lic.giftHull ? SA.S.hullInfo?.(lic.giftHull) : null;
    const unlockMatObj = lic.unlockMat ? SA.MATS?.[lic.unlockMat] : null;
    const giftChips = [];
    if (unlockMatObj) giftChips.push(h('span', { class: 'lic-gift-chip mat' }, `⚒ ${en ? 'Unlock Forging: ' + unlockMatObj.name : '解锁锻造：' + unlockMatObj.name}`));
    if (giftHull) giftChips.push(h('span', { class: 'lic-gift-chip hull' }, `⊞ ${en ? 'Free Hull: ' + (giftHull.nameEn || giftHull.name) : '赠制式车体：' + giftHull.name}`));
    if (lic.money) giftChips.push(h('span', { class: 'lic-gift-chip gold' }, `£ +${lic.money}`));
    if (lic.ingots?.wootz) giftChips.push(h('span', { class: 'lic-gift-chip wootz' }, `◆ ${en ? 'Wootz' : '乌兹钢锭'} ×${lic.ingots.wootz}`));
    if (lic.ingots?.aether) giftChips.push(h('span', { class: 'lic-gift-chip aether' }, `✧ ${en ? 'Aether' : '以太结晶'} ×${lic.ingots.aether}`));

    certBox.append(
      h('div', { class: 'lic-cert-head' },
        h('div', { class: 'lic-crest-emblem' },
          h('img', { class: 'lic-crest-emblem-img', src: crestUrl, alt: en ? lic.sealEn : lic.seal }),
          h('span', { class: 'lic-emblem-roman' }, lic.roman)),
        h('div', { class: 'lic-cert-titles' },
          h('small', {}, en ? 'ROYAL STEAM ARENA ENGINEERING COMMITTEE · LONDON' : '维多利亚皇家蒸汽竞技场工程委员会 · 伦敦'),
          h('h2', {}, `${lic.roman} · ${en ? lic.nameEn : lic.name}`),
          h('span', { class: 'lic-seal-sub' }, en ? lic.sealEn : lic.seal)),
        topCloseBtn),
      h('div', { class: 'lic-cert-body' },
        h('p', { class: 'lic-cert-oath' }, en
          ? `Be it known that the workshop operating "${rec?.vehicleName || d()?.vehicle?.name || 'Prototype'}" has passed official examination and is hereby conferred the rank of ${lic.nameEn}, entitled to display this Royal Heraldic Crest.`
          : `兹证明「${rec?.vehicleName || d()?.vehicle?.name || '一号原型机'}」所属工坊已通过官方定级考核，特颁授【${lic.name}】，准予在车间蓝图左上角悬挂本级皇家纹章盾徽。`),
        h('div', { class: 'lic-cert-gifts' },
          h('div', { class: 'lic-sec-lb' }, en ? 'CHARTER AWARDS' : '授证即时赠礼'),
          h('div', { class: 'lic-gift-row' }, ...giftChips)),
        h('div', { class: 'lic-cert-perks' },
          h('div', { class: 'lic-sec-lb' }, en ? 'AUTHORIZED PRIVILEGES' : '正式授权特权'),
          h('ul', {}, ...(en ? lic.perksEn : lic.perks).map(p => h('li', {}, `✓ ${p}`))))),
      h('div', { class: 'lic-cert-bottom' },
        h('div', { class: 'lic-cert-foot' },
          h('div', { class: 'lic-cert-meta' }, serialEl, dateEl),
          stampBtn),
        h('div', { class: 'lic-cert-acts' }, closeBtn)));

    const overlay = h('div', {
      class: 'lic-cert-overlay',
      onclick: e => { if (e.target === overlay) dismissCert(); }
    }, certBox);
    document.body.append(overlay);
    licModalEl = overlay;
  }
  function openLicenseBookModal() {
    clearLicenseOverlay();
    const en = isEn();
    const catalog = SA.S.licenseCatalog?.() || [];
    const claimed = d()?.license?.claimed || [];
    const pending = SA.S.pendingLicenses?.() || [];
    const records = d()?.license?.records || {};
    const book = h('div', { class: 'lic-book-panel' },
      h('div', { class: 'lic-book-hd' },
        h('div', {},
          h('h3', {}, en ? 'Royal Heraldic Crests & Licenses (5 Ranks)' : '皇家执业盾徽与资格证档案册（五级）'),
          h('small', {}, en ? 'Each rank confers a distinct Victorian crest, unlocks a higher material forging tier, and grants standard hulls, funds, ingots, and space expansion caps.'
            : '每级资格证均颁授专属维多利亚盾徽，逐级解锁更高材质锻造（熟铁→钢→镀镍→乌兹钢→以太进阶），并赠制式车体、英镑、稀有材料与扩增空间上限。')),
        h('button', { type: 'button', class: 'btn small', onclick: clearLicenseOverlay }, '✕')),
      h('div', { class: 'lic-book-list' }, ...catalog.map(lic => {
        const isClaimed = claimed.includes(lic.level);
        const isPend = pending.includes(lic.level);
        const rec = records[lic.level];
        return h('div', { class: `lic-book-row${isClaimed ? ' is-claimed' : isPend ? ' is-pending' : ''}`, style: `--lic-c:${lic.color}` },
          h('div', { class: `lic-book-crest${isClaimed ? ' owned' : isPend ? ' pending' : ' locked'}` },
            h('img', { src: SA.CrestPx ? SA.CrestPx.crestUrl(lic.level) : (lic.crest || 'assets/crest-lv1.png'), alt: en ? lic.sealEn : lic.seal }),
            h('b', {}, lic.roman)),
          h('div', { class: 'lic-book-info' },
            h('div', { class: 'lic-book-nm' },
              h('b', {}, en ? lic.nameEn : lic.name),
              h('span', { class: 'lic-book-cond' }, en ? lic.condTextEn : lic.condText)),
            h('div', { class: 'lic-book-perks' }, (en ? lic.perksEn : lic.perks).join(' · ')),
            rec ? h('div', { class: 'lic-book-rec' }, `${rec.serial} · ${rec.date} · ${rec.vehicleName}`) : null),
          h('div', { class: 'lic-book-act' },
            isPend
              ? h('button', { type: 'button', class: 'btn small primary', onclick: () => openLicenseCertModal(lic.level) }, en ? 'Unseal & Press' : '拆封盖印')
              : isClaimed
                ? h('button', { type: 'button', class: 'btn small', onclick: () => openLicenseCertModal(lic.level) }, en ? 'Inspect' : '瞻仰证书')
                : h('span', { class: 'lic-book-lock' }, en ? 'Locked' : '未达标')));
      })));
    const overlay = h('div', { class: 'lic-cert-overlay', onclick: e => { if (e.target === overlay) clearLicenseOverlay(); } }, book);
    document.body.append(overlay);
    licModalEl = overlay;
  }
  function renderTools() {
    toolsEl.innerHTML = '';
    // 材料页自带标题与采购条件，避免再显示模块清单和无关的商店开关。
    if (mobileDrawerMode() && st.dock === 'materials') return;
    const title = (t, extra) => h('div', { class: 'panel-title' }, h('b', {}, t), extra);
    if (st.dock === 'bps') {
      toolsEl.append(title(SA.Config.text('camp_ui_77209467c816'), h('div', { class: 'bp-codes' },
        h('button', { class: 'btn small', title: SA.Config.text('editor_0ff3efae1125'),
          onclick: () => shareDialog(veh().name, SA.V.encode(veh()), veh()) }, SA.Config.text('editor_bp_share')),
        h('button', { class: 'btn small', title: SA.Config.text('editor_e3eeaa364bd3'), onclick: importDialog }, SA.Config.text('editor_bp_import')))),
        h('div', { class: 'panel-row bp-actions' },
          h('button', { class: 'btn small primary bp-save', title: SA.Config.text('editor_e19b8383bcef'), onclick: saveBlueprint },
            h('span', { 'aria-hidden': true }, '＋'), SA.Config.text('editor_12e06b04ad77')),
          h('button', { class: 'btn small', onclick: () => setDock('mods') }, SA.Config.text('editor_bp_back'))));
      return;
    }
    if (st.dock === 'workshop') {
      toolsEl.append(title(SA.Config.text('editor_upgrade_tab')));
      return;
    }
    if (st.dock === 'hulls') {
      const vis = SA.S.visibleHullList ? SA.S.visibleHullList() : SA.S.hullList();
      const ownedHulls = vis.filter(x => SA.S.hullUnlocked(x.id)).length;
      toolsEl.append(title(SA.Config.text('editor_hull_frame'), h('span', { class: 'muted' }, `${ownedHulls} / ${vis.length}`)));
      return;
    }
    const owned = Object.values(d().inv).reduce((a, n) => a + n, 0), hint = shopHint();
    const picked = st.pick && veh()[st.pick.layer]?.[st.pick.r]?.[st.pick.c];
    toolsEl.append(title(SA.Config.text("editor_7d9c9bca7baf"), h('span', { class: 'muted' }, SA.Config.text("editor_a96bcf971039", `${owned}`))));
    if (picked?.id === 'armor_heavy' && !st.first && !stageWorkbench()) {
      toolsEl.append(h('div', { class: 'panel-row' },
        h('button', { class: 'btn small', onclick: () => armorTraitDialog(picked) }, SA.Config.text('editor_armor_trait'))));
    }
    if (has('shop') && !st.first) {
      toolsEl.append(h('div', { class: hint ? 'panel-row shop-invite' : 'panel-row' },
        h('span', {}, hint),
        h('label', { class: `switch ${st.shop ? 'on' : ''}`, title: (hint ? hint + ' ' : '') + SA.Config.text("editor_66a163f614e7") },
          h('input', { type: 'checkbox', checked: st.shop, onchange: e => setShop(e.target.checked) }),
          h('span', { class: 'knob' }), SA.Config.text("editor_61f96c6aac6a"))));
    }
  }

  // 清单里的模块图：按整数倍放大（高不超过 96、宽不超过 120 像素）
  function bigPic(id, mt, look) {
    const c1 = SA.PX.trim(SA.SPR.moduleCanvas(id, 1, mt, look)), s = Math.max(1, Math.min(3, Math.floor(Math.min(96 / c1.height, 120 / c1.width))));
    return SA.PX.ui.img(c1, s);
  }
  // 模块功能一句话摘要（中英双语）：让玩家一眼看懂用途，避免被大量底层参数淹没
  const MOD_ROLE_ZH = {
    steamjet: '近距喷射高温蒸汽，使敌方快速过热',
    flamer: '近距持续喷火，高温灼烧并融化敌甲',
    water_cannon: '高压水柱浇熄敌方锅炉，短暂瘫痪动力',
    harpoon: '发射铁链钩住敌车并向内强力牵引',
    scatter_gun: '近距扇面喷射铁砂，压制轻甲目标',
    siege_cannon: '蓄压发射超高穿深重弹，正面击穿重盾',
    cannon_heavy: '大口径重炮，正面破甲并引发强力冲击',
    cannon_giant: '超巨型重炮，毁灭级范围爆破与冲击',
    cannon_s: '轻巧快装火炮，可配装弹机解放人手',
    cannon_m: '中远距精准直射主力火炮',
    cannon: '高威力直射主力炮，攻防均衡',
    side_cannon: '挂在车体侧面的直射副炮，不占主体格',
    mortar_s: '轻型高抛臼炮，越过前排障碍轰炸后排',
    mortar: '高抛曲射重炮，越盾打击敌方核心部件',
    rocket_rack: '高抛多发齐射，大范围溅射爆破',
    mg_s: '按住连续速射，快速拆解无甲脆弱件',
    mg: '高射速机炮，持续火力压制轻甲目标',
    mg2: '双管密集连射，极高近中距火力密度',
    mg_heavy: '重型水冷机枪，高耐久持续扫射',
    autoloader: '侧挂覆盖在「小型武器」上加速装填并解放人手（单武器最多 2 台）',
    helmet: '紧凑单人座舱，提供 1 名驾驶员',
    cockpit_pair: '双人座舱，可并行装填并自动托管一组副武器',
    cockpit: '四人联合座舱，多组并行装填与自动开火',
    mech_helm: '高耐久带甲头盔座舱',
    bucket: '低位强力铲击，可掀起并掀翻对手',
    spike: '正面尖刺突撞，击穿敌方前排结构',
    piston: '贴身液压重锤，高爆发近距冲击',
    boss_ram: '重型液压撞头，碾压正面防线',
    plate: '轻便甲片，保护关键部件免受轻火力直击',
    armor: '标准铁甲，稳固抵挡轻火力与溅射',
    armor_heavy: '厚重装甲，硬扛大口径并阻挡贯穿',
    slope_armor: '倾斜甲面，高概率弹开直射炮弹',
    buffer_armor: '弹簧缓冲甲，大幅吸收正面冲撞反震',
    open_frame: '极轻镂空钢架，承托上层且不挡己方炮火',
    boiler_s: '紧凑蒸汽锅炉，为车辆与装填提供动力',
    boiler: '主力燃煤锅炉，稳定输出强劲蒸汽动力',
    boiler_l: '大型重工锅炉，支撑重装多炮满载运转',
    pressure_tank: '储存富余蒸汽压力，关键时刻释放爆发',
    pressure_chamber: '强制加压增幅动力，代价是高产热',
    flywheel: '飞轮储能，提供短时起步与爆发动力',
    boss_core: '圣堂高压核心，超大马力输出',
    tank_s: '小型玻璃水罐，缓解初期持续开火过热',
    tank_tall: '细长立式水罐，为水冷系统提供充沛水量',
    water_l: '巨型蓄水箱，支撑高热武器长久作战',
    radiator: '不耗水干式散热，持久作战稳定降温',
    condenser: '回收蒸汽冷却水，大幅降低耗水率',
    periscope: '加快瞄准缩圈速度，提升射击稳定度',
    rangefinder: '缩小直射火炮散布，提高远距命中率',
    boss_lens: '特制水晶棱镜，极大收束射击散布',
    gyroscope: '高速陀螺稳像，减轻行驶与开火晃动',
    smoke_stack: '喷出浓密烟幕，遮蔽敌方瞄准视野',
    stabilizer: '液压支撑脚插地，稳住重炮巨大后坐力',
    reverse_jet: '倒车喷汽急退，迅速拉开贴脸距离',
    track: '高承重履带底盘，稳固承载重甲与大炮',
    quad: '四足机械腿，行驶平稳且适应复杂地形',
    biped: '高机动双足底盘，起步与移速极快',
  };
  const MOD_ROLE_EN = {
    steamjet: 'Sprays hot steam at close range to overheat foes',
    flamer: 'Blasts sustained fire to scorch and soften armor',
    water_cannon: 'Douses enemy boilers to stall power briefly',
    harpoon: 'Hooks and reels the enemy closer with a chain',
    scatter_gun: 'Close-range shrapnel spread against light targets',
    siege_cannon: 'Charged high-penetration shell that smashes heavy armor',
    cannon_heavy: 'Heavy caliber cannon built to punch through thick plates',
    cannon_giant: 'Colossal siege gun with massive blast shockwaves',
    cannon_s: 'Light fast-reloading cannon, ideal for autoloading',
    cannon_m: 'Accurate mid-to-long range direct-fire workhorse',
    cannon: 'Balanced heavy direct-fire main gun',
    side_cannon: 'Side-mounted direct cannon that saves hull space',
    mortar_s: 'Light lobbed mortar that arcs over front shields',
    mortar: 'High-arc artillery that strikes rear modules over armor',
    rocket_rack: 'High-arc salvo launcher with wide splash blast',
    mg_s: 'Hold to rapid-fire and shred unarmored parts',
    mg: 'Fast autocannon for sustained pressure',
    mg2: 'Twin barrels delivering dense close-mid fire',
    mg_heavy: 'Sturdy water-cooled machine gun for sustained bursts',
    autoloader: 'Side-mount over Light weapons to speed up & automate reload (max 2/gun)',
    helmet: 'Compact 1-crew cockpit',
    cockpit_pair: '2-crew cockpit: parallel reload + 1 auto weapon group',
    cockpit: '4-crew cockpit: multi-gun reload & auto firing',
    bucket: 'Low ramming scoop capable of flipping opponents',
    spike: 'Front ramming spike that tears into enemy frames',
    piston: 'Close-range hydraulic slammer',
    plate: 'Light armor plate shielding vital parts',
    armor: 'Standard iron plating against light fire',
    armor_heavy: 'Heavy armor that stops high-caliber penetration',
    slope_armor: 'Angled plating with high shell ricochet chance',
    buffer_armor: 'Spring-backed armor that absorbs ramming recoil',
    boiler_s: 'Compact boiler supplying steam power',
    boiler: 'Main coal boiler for steady power output',
    boiler_l: 'Massive boiler built for heavy multi-gun rigs',
    tank_s: 'Small water jar to cool sustained firing',
    tank_tall: 'Tall water tank extending cooling endurance',
    water_l: 'Huge water reservoir for high-heat builds',
    radiator: 'Waterless passive cooling for long fights',
    condenser: 'Recycles steam to drastically save cooling water',
    smoke_stack: 'Deploys thick smoke to obscure enemy aim',
    stabilizer: 'Anchors hull to counter heavy cannon recoil',
    reverse_jet: 'Blasts reverse steam to rapidly disengage',
    track: 'High-load tracked chassis for heavy armor & guns',
    quad: 'Four-legged walker with steady aim & terrain grip',
    biped: 'Fast agile walker with top speed and acceleration',
  };
  function modRoleText(id, m) {
    const en = isEn();
    const map = en ? MOD_ROLE_EN : MOD_ROLE_ZH;
    if (map[id]) return map[id];
    if (m.quenchTime) return en ? 'Quenches enemy boiler to cut power' : '浇熄敌方锅炉，短暂切断动力';
    if (m.heatToEnemy) return en ? 'Heats enemy hull rapidly at close range' : '近距持续喷射，使敌人迅速过热';
    if (m.indirect) return en ? 'High-arc fire over front armor' : '高抛曲射，越过前排装甲轰击后方';
    if (m.dmg) return en ? 'Direct-fire weapon' : '直射火力部件';
    if (m.armor && m.cat === 'structure') return en ? 'Armored hull protection' : '提供车体装甲防护';
    if (m.supply) return en ? 'Generates steam power' : '产出蒸汽动力';
    if (m.water || m.cool || m.dryCool) return en ? 'Cools heat during battle' : '提供散热与冷却续航';
    if (m.ram || m.punch) return en ? 'Close-range melee impact' : '近距冲撞与肉搏部件';
    return '';
  }
  function modCoreRows(id, mt, cell) {
    const m = SA.mod(cell || id, mt), en = isEn();
    const f1 = x => String(Math.round(x * 10) / 10);
    const rows = [];
    const add = (label, val, tone) => rows.push({ label, val, tone });
    if (m.dmgPerSec) add(en ? 'Damage' : '伤害', f1(m.dmgPerSec) + '/s', 'dmg');
    else if (m.dmg) add(en ? 'Damage' : '伤害', m.pellets ? f1(m.dmg) + ' × ' + m.pellets : f1(m.dmg), 'dmg');
    if (m.heatToEnemy) add(en ? 'Heat Inflict' : '致热', String(SA.Phys.fmtHeatRate(m.heatToEnemy)), 'heat');
    if (m.quenchTime) add(en ? 'Quench' : '熄火', f1(m.quenchTime) + 's', 'cool');
    if (m.ram) add(en ? 'Ram' : '撞击', f1(m.ram), 'dmg');
    if (m.punch) add(en ? 'Strike' : '打击', f1(m.punch), 'dmg');
    if ((m.dmg || m.quenchTime) && !m.dmgPerSec && m.reload) add(en ? 'Reload' : '装填', f1(m.reload) + 's', 'time');
    if (m.penetration && m.penetration < 99) add(en ? 'Pierce' : '穿甲', f1(m.penetration), 'armor');
    if (m.range) add(en ? 'Range' : '射程', String(Math.round(m.range)), 'util');
    if (m.armor) add(en ? 'Armor' : '防御', f1(m.armor), 'armor');
    if (m.supply) add(en ? 'Power' : '动力', SA.Phys.fmtPower(m.supply), 'pwr');
    if (m.store) add(en ? 'Reserve' : '储能', SA.Phys.fmtStore(m.store), 'pwr');
    if (m.water) add(en ? 'Water' : '储水', SA.Phys.fmtWater(m.water), 'cool');
    if (m.dryCool) add(en ? 'Cooling' : '散热', SA.Phys.fmtHeatRate(m.dryCool), 'cool');
    if (m.load) {
      const chMt = cell?.mt || mt || 1;
      const matMul = SA.V.chassisLoadMatMul ? SA.V.chassisLoadMatMul(chMt) : 1;
      const refitMul = cell?.refit > 0 ? (1 + cell.refit * 0.1) : 1;
      const totalMul = +(matMul * refitMul).toFixed(2);
      const mulText = totalMul <= 1.001
        ? (en ? '×1.00 (Base)' : '×1.00（基准）')
        : `×${totalMul.toFixed(2)}`;
      add(en ? 'Load Scale' : '承重倍率', mulText, 'wt');
      add(en ? 'Speed' : '速度', SA.kmh(m.speed), 'cool');
    }
    if (m.drivers) add(en ? 'Crew' : '乘员', String(m.drivers), 'util');
    if (m.reloadMul) add(en ? 'Reload' : '装填', '-' + Math.round((1 - m.reloadMul) * 100) + '%', 'time');
    add(en ? 'HP' : '耐久', String(Math.round(m.hp)), 'hp');
    add(en ? 'Weight' : '重量', SA.tons(SA.weightOf({ id })), 'wt');
    return rows;
  }
  // 悬浮纸条（精简多色版）：名称/材质（含重甲分支徽章）→ 高亮功能栏 → 精简核心属性行 → 低调简介区
  function modTip(id, mt, cell) {
    const m = SA.mod(cell || id, mt), mount = SA.V.mountHint(id), en = isEn();
    const traitId = id === 'armor_heavy' && cell ? SA.armorTrait?.(cell) : null;
    const trait = traitId ? armorTraitMeta(traitId) : null;
    const uniqueRule = SA.uniqueRule?.(cell);
    const cvKey = SA.chassisVariantKey?.(cell);
    const variant = (cvKey ? SA.chassisVariantInfo?.(cvKey) : null)
      || (uniqueRule?.key ? SA.chassisVariantInfo?.(uniqueRule.key) : null)
      || (cell?.look ? (id === 'track' ? (SA.TRACK_VARIANTS || []) : (SA.LEG_VARIANTS || [])).find(x => x.id === id && x.look === cell.look) : null);
    const variantBonuses = variant?.bonuses && SA.RulesText?.formatBonusLines
      ? SA.RulesText.formatBonusLines(variant.bonuses, en ? 'en' : 'zh')
      : [];
    const displayDesc = (en && variant?.descEn) ? variant.descEn : (variant?.desc || uniqueRule?.desc || m.desc);
    const mechNote = variant?.mechDesc || uniqueRule?.mechDesc || m.mechDesc || '';
    const role = trait ? `${trait.pro}（${trait.con}）`.replace('（', en ? ' (' : '（').replace('）', en ? ')' : '）') : modRoleText(id, m);
    const rows = modCoreRows(id, mt, cell);
    const wSizeTxt = SA.weaponSizeLabel?.(id) || '';
    const loaderReady = SA.isAutoloaderHost?.(id);
    const displayTitle = variant ? (id === 'track' ? `${fullName(id, mt)} · ${variant.name}` : variant.name) : (uniqueRule?.name || fullName(id, mt));
    return [
      h('div', { class: 'tp-nm' }, displayTitle),
      h('div', { class: 'tp-mt' }, SA.CampUI.matChip(mt), ' ', SA.UI.uniqueBadge(cell || id), ' ',
        h('span', { class: 'tp-cat cat-' + (m.cat || 'other') }, SA.CAT[m.cat] ? catName(m.cat) : ''),
        wSizeTxt ? ' ' : null,
        wSizeTxt ? h('span', { class: 'wsize-tag' }, wSizeTxt) : null,
        trait ? ' ' : null,
        trait ? h('span', { class: 'tp-trait ' + trait.cls }, `${trait.icon} ${trait.name}`) : null),
      role ? h('div', { class: 'tp-fn ' + (trait ? trait.cls : 'cat-' + (m.cat || 'other')) },
        h('span', { class: 'tp-fn-tag' }, trait ? (en ? 'Refit' : '改造') : (en ? 'Role' : '功能')),
        h('span', { class: 'tp-fn-txt' }, role)) : null,
      variantBonuses.length ? h('div', { class: 'tp-fn tp-variant-bonus' },
        h('span', { class: 'tp-fn-tag' }, en ? 'Trait' : '特性'),
        h('span', { class: 'tp-fn-txt' }, variantBonuses.join(' · '))) : null,
      h('div', { class: 'tp-ks tp-attrs' }, rows.map(r =>
        h('div', { class: 'tp-attr' },
          h('span', { class: 'tp-k' }, r.label),
          h('b', { class: 'tp-v tp-v-' + r.tone }, r.val)))),
      loaderReady ? h('div', { class: 'tp-wsize-compat' }, SA.Config.text('weapon_autoloader_ready')) : null,
      mechNote ? h('div', { class: 'tp-mount' }, mechNote) : null,
      mount ? h('div', { class: 'tp-mount' }, mount) : null,
      displayDesc ? h('div', { class: 'tp-note tp-desc' },
        h('span', { class: 'tp-desc-tag' }, en ? 'Note' : '简介'),
        h('div', { class: 'part-description' }, displayDesc)) : null,
      m.lore ? h('div', { class: 'tp-note tp-desc' },
        h('span', { class: 'tp-desc-tag' }, SA.Config.text("editor_f4b669c55756")),
        h('div', { class: 'part-description' }, m.lore)) : null,
    ];
  }
  // 采集玩家现有同类武器（优先车上已装，再按库存材质从高到低），供商店/清单悬停对比面板使用。
  function collectWeaponCompareTargets(targetId, targetMt) {
    const baseMod = M[targetId];
    if (!baseMod || !['firepower', 'ram'].includes(baseMod.cat)) return [];
    const wantCat = baseMod.cat;
    const seen = new Set();
    const out = [];
    const pushItem = (id, mt, source, cell = null) => {
      const m = M[id];
      if (!m || m.cat !== wantCat) return;
      const sig = `${source}:${id}@${mt}`;
      if (seen.has(sig)) return;
      if (source === 'stock' && id === targetId && mt === targetMt) return;
      seen.add(sig);
      out.push({ id, mt, source, cell, mod: SA.mod(cell || id, mt) });
    };
    const v = veh();
    if (v) SA.V.each(v, (c) => {
      if (M[c.id]?.cat === wantCat) pushItem(c.id, c.mt || 1, 'mounted', c);
    });
    const inv = d()?.inv || {};
    const stockKeys = Object.keys(inv).filter(k => inv[k] > 0).map(k => SA.parseKey(k))
      .filter(p => M[p.id]?.cat === wantCat)
      .sort((a, b) => (b.mt - a.mt) || (SA.mod(b.id, b.mt).dmg || SA.mod(b.id, b.mt).ram || 0) - (SA.mod(a.id, a.mt).dmg || SA.mod(a.id, a.mt).ram || 0));
    for (const p of stockKeys) pushItem(p.id, p.mt, 'stock', null);
    return out;
  }
  function weaponMetricValue(mod, key) {
    if (key === 'dmg') return mod.dmgPerSec ? mod.dmgPerSec : (mod.dmg ? mod.dmg * (mod.pellets || 1) : (mod.ram || mod.punch || 0));
    if (key === 'pen') return mod.penetration && mod.penetration < 99 ? mod.penetration : 0;
    if (key === 'reload') return (mod.dmg || mod.quenchTime) && !mod.dmgPerSec && mod.reload ? mod.reload : 0;
    if (key === 'spread') return mod.spread || 0;
    if (key === 'kg') return mod.kg || 0;
    if (key === 'q') return mod.q || 0;
    if (key === 'hp') return mod.hp || 0;
    return 0;
  }
  function formatMetricVal(key, val) {
    const f1 = x => String(Math.round(x * 10) / 10);
    if (key === 'reload') return f1(val) + 's';
    if (key === 'spread') return f1(val) + '°';
    if (key === 'kg') return SA.tons(val);
    if (key === 'hp') return String(Math.round(val));
    return f1(val);
  }
  // 构建武器悬停常驻对比面板：左栏为该武器详情，右栏为可滚动的现有武器逐项对比（带红/绿上下箭头）。
  function modCompareTip(id, mt, cell) {
    const baseNodes = modTip(id, mt, cell);
    const targets = collectWeaponCompareTargets(id, mt);
    if (!targets.length) return baseNodes;
    const en = isEn();
    const curMod = SA.mod(cell || id, mt);
    const metrics = [
      { key: 'dmg', label: en ? 'DMG' : '伤害', higherBetter: true },
      { key: 'pen', label: en ? 'PEN' : '穿深', higherBetter: true },
      { key: 'reload', label: en ? 'RLD' : '装填', higherBetter: false },
      { key: 'spread', label: en ? 'SPR' : '散布', higherBetter: false },
      { key: 'kg', label: en ? 'WT' : '重量', higherBetter: false },
      { key: 'q', label: en ? 'PWR' : '功耗', higherBetter: false },
      { key: 'hp', label: en ? 'HP' : '耐久', higherBetter: true },
    ];
    const cards = targets.map(t => {
      const stats = [];
      for (const met of metrics) {
        const nv = weaponMetricValue(curMod, met.key);
        const ov = weaponMetricValue(t.mod, met.key);
        if (!nv && !ov) continue;
        const diff = nv - ov;
        const eps = met.key === 'kg' ? 1 : 0.05;
        let cls = 'tp-cmp-eq', arrow = '·', deltaStr = '';
        if (Math.abs(diff) >= eps) {
          const better = met.higherBetter ? diff > 0 : diff < 0;
          cls = better ? 'tp-cmp-better' : 'tp-cmp-worse';
          arrow = diff > 0 ? '▲' : '▼';
          const absFmt = met.key === 'kg' ? SA.tons(Math.abs(diff)) : String(Math.round(Math.abs(diff) * 10) / 10) + (met.key === 'reload' ? 's' : met.key === 'spread' ? '°' : '');
          deltaStr = `${diff > 0 ? '+' : '-'}${absFmt}`;
        }
        stats.push(h('div', { class: 'tp-cmp-stat' },
          h('span', { class: 'tp-cmp-k' }, met.label),
          h('span', { class: 'tp-cmp-ov' }, formatMetricVal(met.key, ov)),
          h('span', { class: `tp-cmp-d ${cls}` }, arrow, deltaStr ? ` ${deltaStr}` : '')));
      }
      const wSize = SA.weaponSizeLabel?.(t.id) || '';
      return h('div', { class: `tp-cmp-card ${t.source === 'mounted' ? 'is-mounted' : ''}` },
        h('div', { class: 'tp-cmp-hd' },
          h('span', { class: 'tp-cmp-nm' }, SA.uniqueRule(t.cell)?.name || M[t.id].name),
          h('span', { class: 'tp-cmp-badges' },
            SA.CampUI.matChip(t.mt),
            wSize ? h('span', { class: 'wsize-tag' }, wSize) : null,
            h('span', { class: `tp-cmp-src ${t.source}` }, t.source === 'mounted' ? (en ? 'Mounted' : '车上') : (en ? 'Stock' : '库存')))),
        h('div', { class: 'tp-cmp-grid' }, stats));
    });
    return [
      h('div', { class: 'tp-dual' },
        h('div', { class: 'tp-main-col' }, baseNodes),
        h('div', { class: 'tp-cmp-col' },
          h('div', { class: 'tp-cmp-title' },
            h('b', {}, en ? `Compare (${targets.length})` : `对比现有武器 (${targets.length})`),
            targets.length > 3 ? h('small', {}, en ? 'Scroll ↕' : '可滚动 ↕') : null),
          h('div', { class: 'tp-cmp-list' }, cards))),
    ];
  }
  const CAT_ORDER = ['mobility', 'control', 'energy', 'cooling', 'structure', 'firepower', 'ram'];
  // 目录标题、页签与选件说明统一按分类标识翻译，配色和存档仍沿用原标识。
  const catName = cat => SA.Config.text('editor_cat_' + cat);
  // 切到其他类别时，不能让已经看不见的商品继续跟着手指或占用触屏性能单。
  function selectCategory(cat) {
    st.cat = cat;
    saveCat();
    if (st.sel && cat !== 'all' && M[kid(st.sel)].cat !== cat && (st.freeWorkshop || !stockCell(st.sel))) cancelSelection();
    else renderInv();
    invEl.scrollTop = 0;
  }
  function renderInv() {
    // 纸条挂在页面根部。清单被销毁时不一定触发移出事件，切换蓝图后不能留下上一件的说明。
    SA.PX.ui.tipHide();
    const keep = invEl.scrollTop;
    invEl.innerHTML = '';
    if (st.dock === 'bps') { tabsEl.innerHTML = ''; renderBps(); invEl.scrollTop = keep; return; }
    if (st.dock === 'workshop') { tabsEl.innerHTML = ''; renderWorkshopPanel(); placeLandscapeOrder(); invEl.scrollTop = keep; return; }
    if (st.dock === 'hulls') { tabsEl.innerHTML = ''; renderHullsCatalog(); placeLandscapeOrder(); invEl.scrollTop = keep; return; }
    if (st.dock === 'materials') { tabsEl.innerHTML = ''; renderMaterialsShop(); placeLandscapeOrder(); invEl.scrollTop = keep; return; }
    const { counts: inv, variants } = stockList();
    const picked = st.pick && veh()[st.pick.layer][st.pick.r][st.pick.c];
    const activeKey = st.sel || (picked && stockKey(picked));
    const shop = st.shop && has('shop');
    let shown = 0;
    // 每一类要列的模块（按材料分行：库存里有的都列，材料好的排前面；商店打开时补上能买的黄铜款）
    const keysOf = (cat) => {
      const keys = [];
      // 工作台以正式注册表兜底补齐排序表遗漏的模块；普通车间沿用既有清单。
      const ids = stageWorkbench() ? [...new Set([...SA.MODULE_ORDER, ...Object.keys(M)])] : SA.MODULE_ORDER;
      for (const id of ids) {
        if (!M[id] || M[id].retired || (cat ? M[id].cat !== cat : CAT_ORDER.includes(M[id].cat))) continue;
        for (let mt = SA.MAT_MAX; mt >= 1; mt--) {
          const k = SA.invKey(id, mt);
          if (variants.has(k)) keys.push(...variants.get(k));
          // 唯一件装上车后库存归零。选中它时临时列出车上这件，不借用同材普通件的纸条。
          if (picked && !st.sel && activeKey.startsWith(k + '#') && !inv[activeKey]) keys.push(activeKey);
          if (inv[k] > 0 || activeKey === k || (mt === SA.buyMt(id) && shop && buyable(id))) keys.push(k);
        }
      }
      // 首次按车型与材质排。换下的底盘先补刚用空的行，再排到末尾，连续接装时不用追着清单找。
      if (cat === 'mobility' && st.freeWorkshop && !shop) {
        const old = st.chassisRows, added = keys.filter(k => inv[k] && !old.includes(k));
        st.chassisRows = old.map(k => inv[k] ? k : added.shift()).filter(Boolean).concat(added);
        // 点选车上的实物只临时列出，不占用退库的位置。
        return st.chassisRows.concat(keys.filter(k => !inv[k]));
      }
      return keys;
    };
    // 类别表之外的 cat（数据里新加、还没进类别表的）归到「其他」，只在「全部」里列出，免得模块凭空消失
    const cats = [...CAT_ORDER.map(cat => ({ cat, keys: keysOf(cat) })), { cat: 'other', keys: keysOf(null) }];
    const catColor = (cat) => cat === 'other' ? 'var(--brass2)' : SA.CAT[cat].plate;
    const catCount = (keys) => shop ? SA.Config.text("editor_a067a474e68e", `${keys.length}`) : SA.Config.text("editor_1e57c27d2795", `${keys.reduce((a, k) => a + (inv[k] || 0), 0)}`);
    if (st.cat !== 'all' && !cats.some(c => c.cat === st.cat && c.cat !== 'other' && c.keys.length)) st.cat = 'all';
    // 右边一列纸页签：最上面「全部」，下面类别色条 + 名字 + 件数
    tabsEl.innerHTML = '';
    tabsEl.append(h('button', { class: `ed-tab ${st.cat === 'all' ? 'on' : ''}`, title: SA.Config.text("editor_8cf2d1e66c01"),
      onclick: () => selectCategory('all') }, h('span', { class: 'nm' }, SA.Config.text("editor_5c55a67935af"))));
    for (const { cat, keys } of cats) {
      if (!keys.length || cat === 'other') continue;   // 没有库存（商店模式下没有可买）的大类不显示页签
      const have = keys.reduce((a, k) => a + (inv[k] || 0), 0);
      tabsEl.append(h('button', { class: `ed-tab ${st.cat === cat ? 'on' : ''}`, style: `--c:${SA.CAT[cat].plate}`, title: `${catName(cat)} · ${catCount(keys)}`,
        onclick: () => selectCategory(cat) },
        h('i', {}), h('span', { class: 'nm' }, catName(cat)), h('b', {}, shop ? keys.length : have)));
    }
    // 「全部」按类分组，每组前一条细分隔；单类页签不再重复页签名
    const groups = st.cat === 'all' ? cats.filter(c => c.keys.length) : cats.filter(c => c.cat === st.cat);
    for (const { cat, keys } of groups) {
      if (st.cat === 'all') invEl.append(h('div', { class: 'cat-head', style: `--c:${catColor(cat)}` },
        h('span', { class: 'px-h2' }, catName(cat)), h('span', { class: 'px-small' }, catCount(keys))));
      for (const key of keys) {
        shown++;
        const id = kid(key), mt = kmt(key), m = M[id], n = inv[key] || 0, cell = picked && !st.sel && key === activeKey ? picked : stockCell(key);
        // 选中车上实物时也会临时列出该行。驾驶舱、专属件及高阶材料没有对应商品，不挂虚构价签。
        const soldHere = activeKey === key ? !stockIdentity(key) && mt === SA.buyMt(id) && buyable(id) : !n && shop;
        // 清单只放大图、名字、材质和数量；属性、修理难度、说明都在悬浮纸条里（2026-09-30 用户：要清爽，名字最要紧）
        const wSizeLabel = SA.weaponSizeLabel?.(id) || '';
        const row = h('button', { class: `mrow cat-${m.cat} ${activeKey === key ? 'sel' : ''} ${n ? '' : 'unowned'}`, 'data-page-key': `inventory:${key}`, onclick: e => selectInv(key, e) },
        h('span', { class: 'pic' }, bigPic(id, mt, cell?.look)),
        h('span', { class: 'mid' },
          h('span', { class: 'nm' }, SA.uniqueRule(cell)?.name || m.name),
          h('span', { class: 'mt' }, SA.CampUI.matChip(mt), ' ', SA.UI.uniqueBadge(cell || id),
            wSizeLabel ? h('span', { class: 'wsize-tag' }, wSizeLabel) : null)),
        !n && !soldHere && picked ? h('span', { class: 'cnt' }, h('small', {}, SA.Config.text('editor_installed')))
          : n || !soldHere ? h('span', { class: 'cnt' }, h('b', {}, `×${n}`), h('small', {}, SA.Config.text("editor_780c5fd5b105")))
          : h('span', { class: 'cnt buy' }, h('b', {}, partPrice(id)), h('small', {}, SA.Config.text("editor_cc6f86bd41a6"))));
        if (n && !shop && (st.rewards?.has(key) || d().opening?.phase === 'build')) row.classList.add('earned');
        // 触屏松手会重排清单。蓝图选件和报价期间，不让落回原货架的悬停纸条挡住图纸和操作键。
        const isWeaponRow = m.cat === 'firepower' || m.cat === 'ram';
        if (!st.first && (st.desktop || (!st.offer && !st.pick && !st.up))) {
          if (st.desktop && isWeaponRow) SA.PX.ui.tip(row, () => modCompareTip(id, mt, cell), { interactive: true });
          else SA.PX.ui.tip(row, () => modTip(id, mt, cell));
        }
        if ((st.first && st.build) || (!n && !soldHere)) row.disabled = true;
        row.addEventListener('pointerdown', (e) => { if (e.button === 0) beginPress(e, { kind: 'inv', id, key }); });
        row.addEventListener('pointermove', onMove);
        row.addEventListener('pointercancel', cancelPointer);
        row.addEventListener('lostpointercapture', lostPointer);
        // 选中模块才展示买卖；教学结束且商店开放后才能交易，按钮不进入拖动事件。
        let trade = null;
        if (activeKey === key && has('shop') && !st.first) {
          const sellInfo = n ? S.sellStockInfo(id, mt, stockIdentity(key)) : null;
          const en = isEn();
          const actions = h('div', { class: 'inventory-trade', 'data-module-trade': key },
            soldHere ? h('button', { class: 'btn small', 'data-sound': 'pay', onclick: () => buyOne(id) }, buyLabel(id)) : null,
            n ? h('button', {
              class: `btn small${sellInfo?.lockedRare ? ' rare-sell-locked' : ''}`,
              'data-sound': sellInfo?.lockedRare ? 'deny' : 'sell',
              title: sellInfo?.lockedRare ? sellInfo.why : '',
              onclick: () => sellOne(key)
            }, sellInfo?.lockedRare
              ? (en ? '🔒 Sell Locked' : '🔒 通关后可售')
              : SA.Config.text('editor_822dd009ddaf', money(sellInfo?.value || 0))) : null);
          if (actions.childElementCount) trade = actions;
        }
        if (trade && st.sel) {
          invEl.append(h('div', { class: `inventory-choice${st.tradeAbove ? ' above' : ''}` }, row, trade));
        } else {
          invEl.append(row);
          if (trade) invEl.append(trade);
        }
        // 选中时不再展开对照表（2026-09-30 用户：只要悬浮纸条）
      }
    }
    if (!shown && st.desktop) invEl.append(h('div', { class: 'empty' }, SA.Guide.stepText('garage.empty') || SA.Config.text('editor_934c41f01b3a')));
    else if (!shown) invEl.append(h('div', { class: 'empty' },
      h('b', {}, SA.Config.text("editor_934c41f01b3a")),
      h('span', { class: 'muted' }, has('shop') && !st.first ? SA.Config.text("editor_8f7abe76989b") : SA.Config.text("editor_f7a79c7f5b47")),
      has('shop') && !st.first ? h('button', { class: 'btn primary', onclick: () => setShop(true) }, SA.Config.text("editor_e3e0b1d93238")) : null));
    placeLandscapeOrder();
    invEl.scrollTop = keep;
  }

  // 点击车上受损组件后，在部件旁弹出独立悬浮窗，支持一键修理单个组件（资金不足时自动走银行贷款流程）。
  function renderPartPop() {
    if (!partPopEl) return;
    partPopEl.innerHTML = '';
    const v = veh(), pk = !st.first && !st.sel && !st.up && !st.drag && st.pick && v[st.pick.layer]?.[st.pick.r]?.[st.pick.c];
    if (!pk || pk.workshopTrial) { partPopEl.hidden = true; return; }
    const { layer, r, c } = st.pick;
    const fix = [pk, layer === 'body' && v.side[r][c]].filter(x => x && x.hp < SA.V.maxHp(x));
    if (!fix.length) { partPopEl.hidden = true; return; }
    const cost = fix.reduce((a, x) => a + S.repairCost(x), 0);
    const m = M[pk.id], max = SA.V.maxHp(pk);
    const afford = d().money + S.loanRoom() >= cost;
    partPopEl.append(
      h('div', { class: 'ed-pop-head' }, h('b', {}, SA.uniqueRule(pk)?.name || m.name),
        h('span', { class: 'chip' }, pk.hp <= 0 ? SA.Config.text('editor_226b03150244') : SA.Config.text('editor_16f931d2b61c', `${hpReading(pk)}`, `${max}`))),
      h('div', { class: 'ed-pop-acts' },
        h('button', { class: 'btn small primary', 'data-sound': 'repair', disabled: !afford, title: SA.UI.repairBrief(fix),
          onclick: (e) => { e.stopPropagation(); repair(fix); } }, SA.Config.text('editor_229d6a641972', `${money(cost)}`)),
        h('button', { class: 'btn small', 'data-sound': 'remove', onclick: (e) => { e.stopPropagation(); removeAt(st.pick); } },
          pk.hp <= 0 ? SA.Config.text('editor_4bec8e3e7a2b', `${money(SA.cellValue({ id: pk.id, mt: pk.mt }) * 0.1)}`) : SA.Config.text('editor_675d2b7b9ed0'))));
    partPopEl.hidden = false;
    if (cv && stage) {
      const rc = cv.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      if (rc.width > 0 && rc.height > 0 && sr.width > 0) {
        const [cx, cy] = cellXY(r, c), f = SA.fp(pk.id);
        const sx = rc.left - sr.left + (st.panX + (cx + f.w * C) * st.zoom) * rc.width / W;
        const sy = rc.top - sr.top + (viewY() + cy * st.zoom) * rc.height / cv.height;
        const pw = partPopEl.offsetWidth || 168, ph = partPopEl.offsetHeight || 68;
        const left = Math.max(8, Math.min(sr.width - pw - 8, sx + 10 > sr.width - pw - 8 ? sx - f.w * C * st.zoom * rc.width / W - pw - 10 : sx + 10));
        const top = Math.max(46, Math.min(sr.height - ph - 8, sy - 6));
        partPopEl.style.left = `${Math.round(left)}px`;
        partPopEl.style.top = `${Math.round(top)}px`;
      }
    }
  }
  function renderDock() { renderPlate(); renderCtx(); renderPartPop(); renderInv(); renderHullModal(); renderWeaponOrderBar(); }
  function renderAll() { if (st.up && !upOpen()) st.up = false; renderPlate(); renderView(); renderWeaponOrderBar(); renderCtx(); renderPartPop(); renderTools(); renderModeTabs(); renderInv(); renderHullModal(); syncDrawerUI(); }
  function supplyRow() {
    const stock = !stageWorkbench() && S.supplies?.();
    if (!stock) return null;
    const gauge = (key, value) => h('span', { class: 'stock-' + key, style: `--fill:${value * 100}%` },
      SA.Config.text('editor_' + key), ' ', Math.round(value * 100), '%');
    return h('div', { class: 'ed-stock', title: SA.Config.text('editor_supply_help') },
      gauge('coal', stock.coal), gauge('water', stock.water),
      stock.cost ? h('button', { class: 'stock-buy', disabled: d().money + S.loanRoom() < stock.cost, onclick: () => repair([], stock.cost) },
        SA.Config.text('editor_refill'), ' ', money(stock.cost)) : null,
      stock.cost > d().money + S.loanRoom() ? h('small', {}, SA.Config.text('editor_supply_help')) : null);
  }
  // 满耐久也保留底部整备按钮；只够补煤水时可以点性能单上的补给。
  function repairButton(compact) {
    if (stageWorkbench() || !has('shop')) return null;
    const stock = S.supplies?.(), refill = stock?.cost || 0;
    const cells = damagedCells(), cost = cells.reduce((sum, cell) => sum + S.repairCost(cell), refill);
    if (!cells.length && !refill) return h('div', { class: 'ed-repair-all' },
      h('button', { class: 'btn small ed-repair-button intact', disabled: true }, SA.Config.text(stock ? 'editor_ready' : 'editor_repaired')));
    const label = stock ? 'editor_service' : 'editor_repair';
    return h('div', { class: 'ed-repair-all' }, h('button', { class: 'btn small ed-repair-button', title: SA.Config.text(label + '_all'), disabled: d().money + S.loanRoom() < cost, onclick: () => repair(cells, refill) },
      compact ? null : h('span', { class: 'ed-repair-icon', 'aria-hidden': true }, '⚒'), SA.Config.text(label + (compact ? '_short' : '_all')), h('b', { class: 'gold' }, money(cost))));
  }

  // ---------- 个人蓝图：保存当前布局，点每张图旁的换装键直接使用 ----------
  // 保存按钮放在蓝图目录内，保存后回到首行，立即可见新设计。
  function saveBlueprint() {
    const name = SA.Blueprints.save();
    if (!name) { SA.UI.toast(SA.Config.text('editor_bp_failed')); return; }
    SA.WarAudio?.ui('save');
    SA.UI.toast(SA.Config.text('editor_3ba65d126dd6', name));
    st.bp = null; renderInv(); invEl.scrollTop = 0;
  }

  // 只有确认装车成功才回零件清单，取消付款或被锁定时保留所浏览的蓝图。
  function equipBlueprint(bp, opts = null) {
    SA.Blueprints.apply(bp, () => {
      SA.WarAudio?.ui('equip');
      st.draft = null; st.offer = null;
      st.dock = 'mods'; st.sel = st.pick = st.bp = null; st.up = false;
      centerView();
      changed();
    }, opts);
  }

  function renderBps() {
    // 手工条目排在前面并沿用原索引，自动记忆和开发者样车只读，应用仍走统一采购与装配校验。
    const list = SA.S.Blueprints.candidates();
    const en = isEn();
    const curHullId = veh()?.hullId;
    if (!list.length) invEl.append(h('div', { class: 'empty' }, SA.Config.text('editor_bp_empty')));
    list.forEach(({ layout, name, source }, i) => {
      // 来源由当前列表决定，绝不写进可分享数据或让外部图纸声明管理权限。
      const bp = { ...layout, name };
      const diffHull = !!(bp.hullId && curHullId && bp.hullId !== curHullId && !veh().unframed);
      const bpHullUnlocked = !bp.hullId || SA.S.hullUnlocked?.(bp.hullId);
      const defaultKeep = diffHull && !bpHullUnlocked;
      const p = SA.Blueprints.plan(bp, defaultKeep ? { keepHull: true } : null), open = st.bp === i;
      const pic = SA.UI.vehiclePreview(p.target, 1);
      pic.classList.add('bp-pic');
      const bpHull = bp.hullId ? SA.S.hullInfo?.(bp.hullId) : null;
      const bpHullTag = bpHull ? (en ? (bpHull.nameEn || bpHull.name) : bpHull.name) : '';
      // 缺少不能补买的零件时不报半截价格。点按钮仍能看到具体原因。
      const quote = p.blocked.length ? SA.Config.text('blueprints_257e2665f40c') :
        p.cost ? SA.Config.text('editor_7bb3a181404c', money(p.cost)) : SA.Config.text('editor_f76c83a5a0ec');
      const row = h('div', { class: 'bp-item', 'data-page-key': `blueprint:${source}:${bp.at || i}` },
        h('button', { class: 'bprow' + (open ? ' sel' : ''), title: bp.name, 'aria-expanded': String(open),
          onclick: () => {
            if (source !== 'mine') { equipBlueprint(bp, defaultKeep ? { keepHull: true } : null); return; }
            st.bp = open ? null : i; renderInv();
            invEl.children[i].querySelector('.bprow').focus({ preventScroll: true });
            if (!open) invEl.querySelector('.bp-actions').scrollIntoView({ block: 'nearest' });
          } },
        pic, h('span', { class: 'mid' },
          h('span', { class: 'nm' }, bp.name),
          h('span', { class: 'ks' }, h('span', {}, bpHullTag ? `${bpHullTag} · ${quote}` : quote)),
          source === 'mine' && h('span', { class: 'bp-edit' }, SA.Config.text('editor_bp_manage'), open ? ' ▴' : ' ▾'))),
        h('div', { class: 'bp-row-btns' },
          h('button', { class: 'btn small bp-apply' + (p.blocked.length ? '' : ' primary'),
            onclick: () => equipBlueprint(bp, defaultKeep ? { keepHull: true } : null) },
            p.blocked.length ? SA.Config.text('editor_bp_reason') : (defaultKeep ? (en ? 'To This Hull' : '套用本车体') : SA.Config.text('editor_bp_equip'))),
          diffHull && !defaultKeep && !p.blocked.length ? h('button', {
            class: 'btn small bp-copy-hull',
            title: en ? 'Copy this blueprint into your current hull (invalid parts will flash red to adjust)' : '将此蓝图复制到当前车体，超出规范的部位会标红闪烁供你修改',
            onclick: () => equipBlueprint(bp, { keepHull: true })
          }, en ? 'To This Hull' : '套用本车体') : null));
      if (open && source === 'mine') row.append(blueprintActions(bp, i, p.target));
      invEl.append(row);
    });
  }

  // 管理操作就放在所选图下方，横屏和触屏无需切到性能页才能改名或删除。
  function blueprintActions(bp, i, preview) {
    const stats = SA.V.stats(preview);
    const nameIn = h('input', { type: 'text', class: 'bp-name', value: bp.name, maxLength: 20,
      'aria-label': SA.Config.text('editor_ef2f63edef4d'), onchange: () => {
        const name = nameIn.value.trim() || bp.name;
        if (!SA.Blueprints.rename(i, name)) SA.UI.toast(SA.Config.text('editor_bp_failed'));
        else bp.name = name;
        nameIn.value = bp.name;
        // 失焦时可能正在按换装或分享。只更新标题，保留接下来要接收点击的按钮。
        const row = nameIn.closest('.bp-item').querySelector('.bprow');
        row.title = row.querySelector('.nm').textContent = bp.name;
      } });
    let armed = false;
    const del = h('button', { class: 'btn small', onclick: () => {
      if (!armed) { armed = true; del.textContent = SA.Config.text('editor_7e18d0731e35'); del.classList.add('danger'); return; }
      if (!SA.Blueprints.del(i)) { SA.UI.toast(SA.Config.text('editor_bp_failed')); return; }
      st.bp = null; SA.UI.toast(SA.Config.text('editor_07d3f0d376eb')); renderInv();
    } }, SA.Config.text('editor_2f9daa828907'));
    return h('div', { class: 'bp-actions' },
      h('span', { class: 'bp-rating' }, SA.Config.text('camp_ui_3c474f64f788', stats.rating),
        stats.problems.length ? ' · ' + stats.problems[0] : ''), nameIn,
      h('button', { class: 'btn small', title: SA.Config.text('editor_ad1607048874'), onclick: () => {
        if (!SA.Blueprints.overwrite(i)) { SA.UI.toast(SA.Config.text('editor_bp_failed')); return; }
        SA.WarAudio?.ui('save');
        SA.UI.toast(SA.Config.text('editor_140365d0c5e6')); renderInv();
      } }, SA.Config.text('editor_4ce4c98eb27e')),
      h('button', { class: 'btn small', title: SA.Config.text('editor_f363270466c3'),
        onclick: () => shareDialog(bp.name, SA.Blueprints.share(bp), SA.V.fromLayout(bp.name, bp)) }, SA.Config.text('editor_3323a4368524')),
      del);
  }

  // 分享码是纯字符串：不上传、不经过服务器。导入时边粘贴边预览，读不出来就说清楚
  function codePreview(v) {
    if (!v) return h('div', { class: 'code-pv bad' }, h('b', {}, SA.Config.text("editor_58dffa0254e6")), h('span', { class: 'muted' }, SA.Config.text("editor_0bf4190baab4")));
    const s = SA.V.stats(v), n = Object.values(SA.V.countIds(v)).reduce((a, x) => a + x, 0);
    const pic = SA.UI.vehiclePreview(v, 1.5); pic.classList.add('bp-pic');
    return h('div', { class: 'code-pv' }, pic, h('div', {}, h('b', {}, v.name), h('div', { class: 'muted' }, SA.Config.text("editor_4fbc81ed5db3", `${n}`, `${s.rating}`, `${SA.tons(s.weight)}`)),
      s.issues.length ? h('div', { class: 'muted' }, SA.Config.text("editor_0ca7b69b1d58", `${s.issues.length}`)) : null));
  }
  function importDialog() {
    const box = h('textarea', { rows: 3, placeholder: SA.Config.text("editor_cadd60e2a809") });
    const pv = h('div', { class: 'code-pv-wrap' }, h('span', { class: 'muted' }, SA.Config.text("editor_a166808ddb3b")));
    let v = null;
    box.addEventListener('input', () => {
      const raw = box.value.trim();
      v = raw ? SA.V.decode(raw) : null;
      pv.innerHTML = ''; pv.append(raw ? codePreview(v) : h('span', { class: 'muted' }, SA.Config.text("editor_a166808ddb3b")));
    });
    SA.UI.dialog(SA.Config.text("editor_e3eeaa364bd3"), [h('p', { class: 'muted', style: 'margin-top:0' }, SA.Config.text("editor_b25a49f5defe")), box, pv],
      [{ label: SA.Config.text("editor_97af1a02123c"), primary: true, onClick: () => {
        const nv = SA.Blueprints.importCode(box.value);
        if (!nv) { SA.UI.toast(SA.Config.text(nv === false ? 'editor_bp_failed' : 'editor_0f5bae508180')); return; }
        st.bp = null;
        SA.UI.toast(SA.Config.text('editor_46fea2a5ba83', nv.name)); renderInv(); invEl.scrollTop = 0;
      } }]);
    setTimeout(() => box.focus(), 0);
  }
  // 分享：显示分享码 + 一键复制；剪贴板不可用时代码框已全选，手动 Ctrl+C 也行
  function shareDialog(name, code, v) {
    const box = h('textarea', { rows: 3, readOnly: true, class: 'code-out' });
    box.value = code;
    const note = h('span', { class: 'muted' });
    const copy = () => {
      box.focus(); box.select();
      const ok = () => { note.textContent = SA.Config.text("editor_cce28dd1fcdf"); };
      const fail = () => { note.textContent = SA.Config.text("editor_7faef4f108ea"); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(ok, fail);
      else { try { document.execCommand('copy') ? ok() : fail(); } catch (e) { fail(); } }
    };
    SA.UI.dialog(SA.Config.text("editor_c542e28278d6", `${name}`), [h('p', { class: 'muted', style: 'margin-top:0' }, SA.Config.text("editor_af0e4adae50e")),
      v ? codePreview(v) : null, box, h('div', { class: 'code-act' }, h('button', { class: 'btn small primary', onclick: copy }, SA.Config.text("editor_ae71ee588850")), note)], []);
    setTimeout(() => { box.focus(); box.select(); }, 0);
  }

  // 唯一件卖掉 / 报废就再也拿不到：先确认一次
  function uniqueConfirm(title, text, okLabel, onOk) {
    SA.UI.dialog(title, [h('p', { style: 'margin-top:0' }, text)], [{ label: okLabel, onClick: onOk }], SA.Config.text("editor_6b7589029582"));
  }
  function sellOne(key) {
    const id = kid(key), mt = kmt(key);
    const info = S.sellStockInfo(id, mt, stockIdentity(key));
    if (!info.ok) {
      if (info.why) say(info.why, true);
      else if (info.reason) say(SA.Config.text(info.reason, M[info.kind]?.name || ''), true);
      return;
    }
    if (stockIdentity(key) && !sellOne.ok) {
      uniqueConfirm(SA.Config.text("editor_94d2a7e18c5d", SA.uniqueByKey(stockIdentity(key))?.name || M[id].name), SA.Config.text("editor_01ff78b3e6b5"), SA.Config.text("editor_1bbb29c0ff2f"), () => { sellOne.ok = true; try { sellOne(key); } finally { sellOne.ok = false; } });
      return;
    }
    const x = S.sellStock(id, mt, stockIdentity(key));
    SA.WarAudio?.ui('sell');
    if (!stockCell(key)) st.sel = null;
    say(SA.Config.text("editor_3beffd1d7455", `${fullName(id, mt)}`, `${money(x)}`));
    changed();
  }

  // ---------- 绘制 ----------
  // 状态提示：整格缓慢闪烁的颜色（红 = 不可用/悬空，绿 = 选中/可放置），不再描边
  const RED = '#ff3b2f', GREEN = '#6fcf6a', WHITE = '#ffffff', GOLD = '#ffc93a';   // 金 = 升级材质
  const pulse = (t, lo, hi, per = 1.6) => lo + (hi - lo) * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 / per));
  const tmp = document.createElement('canvas');
  const tg = tmp.getContext('2d');
  // 把 paint(tg, m) 画出来的像素整体染色后叠到画布上（只染模块本身，不染背景）；w, h 是模块像素大小，
  // m = 四周多留的边（整件四足的腿、炮管伸出模块外，也一起染色）。草稿画布按需要长大（整件底盘比 48px 宽）
  function tint(paint, x, y, w, h, color, a, m = 0) {
    const W2 = w + m * 2, H2 = h + m * 2;
    if (tmp.width < W2 || tmp.height < H2) { tmp.width = Math.max(tmp.width, W2); tmp.height = Math.max(tmp.height, H2); }
    tg.globalCompositeOperation = 'source-over';
    tg.clearRect(0, 0, W2, H2);
    paint(tg, m);
    tg.globalCompositeOperation = 'source-atop';
    tg.fillStyle = color;
    tg.fillRect(0, 0, W2, H2);
    g.globalAlpha = a;
    g.drawImage(tmp, 0, 0, W2, H2, x - m, y - m, W2, H2);
    g.globalAlpha = 1;
  }
  const fromVeh = (vc, x, y, w, h) => (c2d) => c2d.drawImage(vc, x, y, w, h, 0, 0, w, h);
  const fromModule = (id, t, mt, look) => (c2d, m = 0) => SA.SPR.drawModule(c2d, id, m, m, { t, heat: 0.3, water: 1, mt, look });
  const tintPad = (id) => (M[id].layer === 'chassis' ? 64 : 0);
  function fillCell(x, y, color, a) {
    g.globalAlpha = a; g.fillStyle = color; g.fillRect(x + 1, y + 1, C - 1, C - 1); g.globalAlpha = 1;
  }
  function cross(x, y, w, h) {
    SA.SPR.useCtx(g);
    const x0 = x + Math.round(w * 0.3), x1 = x + Math.round(w * 0.7), y0 = y + Math.round(h * 0.3), y1 = y + Math.round(h * 0.7);
    SA.SPR.line(x0, y0, x1, y1, 5, P.black);
    SA.SPR.line(x1, y0, x0, y1, 5, P.black);
    SA.SPR.line(x0, y0, x1, y1, 3, P.white);
    SA.SPR.line(x1, y0, x0, y1, 3, P.white);
  }
  // 炮口前方有遮挡时画醒目的黄色斜杠。直射炮可以在车间保留这种半成品状态，出战时由战斗层使该炮失能。
  function fireSlash(x, y, w, h, alpha = 1) {
    g.save();
    g.globalAlpha = alpha;
    g.lineCap = 'square';
    g.strokeStyle = '#24170c';
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(x + 3, y + h - 3); g.lineTo(x + w - 3, y + 3); g.stroke();
    g.strokeStyle = '#ffd24a';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(x + 3, y + h - 3); g.lineTo(x + w - 3, y + 3); g.stroke();
    g.restore();
  }
  // 模块（锚点）在画布上的位置和像素大小
  const cellXY = (r, c) => [PADX + c * C, r * C];
  const boxOf = (v, layer, r, c) => { const cell = v[layer][r][c], f = SA.fp(cell ? cell.id : 'armor_heavy'); return [PADX + c * C, r * C, f.w * C, f.h * C]; };

  // 变更车辆时会重建 stats。选中同一件期间复用锚点和覆盖格，呼吸动画不再每帧遍历全部摆法。
  const atStep = (id, r, c) => st.armor ? id === 'plate' && r === st.armor.r && c === st.armor.c
    : !st.first || !st.build || (id === st.sel && r === st.anchor?.r && c === st.anchor.c);
  // 虚影的每一格都能接收点击。普通自由拼装、移动仍按指针中心取锚点。
  function overAnchor(hv, id) {
    const a = st.anchor, f = SA.fp(id);
    return a && hv.r >= a.r && hv.r < a.r + f.h && hv.c >= a.c && hv.c < a.c + f.w;
  }
  function workshopSpot(id, hv, v, from) {
    const target = st.first && st.build ? st.anchor : st.armor;
    if (target && id === (st.armor ? 'plate' : st.sel)) {
      const f = SA.fp(id);
      if (hv.r >= target.r && hv.r < target.r + f.h && hv.c >= target.c && hv.c < target.c + f.w)
        hv = { fr: target.r + f.h / 2, fc: target.c + f.w / 2 };
    }
    return SA.V.editorSpot(id, hv, v, from);
  }
  // 教学领件和 placeAt 一样严格检查射界。自由改装和搬移允许带着黄色警示落件。
  const freeFit = { allowFireConflict: true };
  function fitHints(v, key, from = null) {
    const origin = from && `${from.layer}:${from.r},${from.c}`;
    const options = st.first && !from ? null : freeFit;
    if (st.fit?.stats === st.stats && st.fit.key === key && st.fit.origin === origin && st.fit.options === options) return st.fit;
    // 同一份车况和库存只查一次实例。空仓的商品也缓存空结果；真落件和付款始终重新取货。
    const item = from ? v[from.layer][from.r][from.c] : stockCell(key);
    const id = kid(key), f = SA.fp(id), cover = new Set(), warn = new Set(), spots = [];
    const test = (from || SA.V.layerOf(id) === 'body') ? SA.V.clone(v) : null;
    if (from) test[from.layer][from.r][from.c] = null;
    if (st.armor?.replace && id === 'plate') test.body[st.armor.r][st.armor.c] = null;
    if (M[id].layer === 'chassis') for (const o of SA.V.chassisClash(v, id, null)) test.body[o.r][o.c] = null;
    const part = item || SA.newCell(id, kmt(key));
    for (let r = 0; r <= K.ROWS - f.h; r++) for (let c = 0; c <= K.COLS - f.w; c++) {
      if (!atStep(id, r, c) || (from && r === from.r && c === from.c)) continue;
      if (!SA.V.canPlace(test || v, id, r, c, part, options).ok) continue;
      if (from && dropBad(from, { r, c })) continue;
      const fire = SA.V.fireFrontClearance(test || v, id, r, c, part);
      const warning = fire?.kind === 'direct' || fire?.kind === 'indirect';
      if (M[id].layer !== 'chassis') spots.push({ r, c, fr: r + f.h / 2, fc: c + f.w / 2, keyboard: true });
      // 多种合法摆法可能覆盖同一格，提示只需绘制一次。
      for (let i = 0; i < f.h; i++) for (let j = 0; j < f.w; j++) {
        const cellKey = (r + i) * K.COLS + c + j;
        cover.add(cellKey);
        if (warning) warn.add(cellKey);
      }
    }
    return st.fit = { stats: st.stats, key, origin, options, item, cover, warn, spots };
  }

  // 拖动到某处后，搬过去的模块会不会悬空 / 放不下（按目标锚点缓存，避免每帧克隆）
  let dropMemo = { key: '', bad: false, fire: null };
  function dropPreview(drag, sp) {
    const key = `${drag.layer}${drag.r},${drag.c}>${sp.r},${sp.c}`;
    if (dropMemo.key !== key || dropMemo.stats !== st.stats) {
      const v = SA.V.clone(veh());
      const res = SA.V.move(v, drag.layer, drag.r, drag.c, sp.r, sp.c, { allowFireConflict: true });
      const moved = res.ok && v[drag.layer][sp.r][sp.c];
      const fire = moved ? SA.V.fireFrontClearance(v, moved.id, sp.r, sp.c, moved) : null;
      dropMemo = { key, stats: st.stats, vehicle: SA.chemPreview && moved ? v : null, bad: !res.ok || SA.V.issues(v).some(x => x.r === sp.r && x.c === sp.c && !isDirectFireIssue(x)), fire };
    }
    return dropMemo;
  }
  function dropBad(drag, sp) {
    return dropPreview(drag, sp).bad;
  }

  // 拖动预览与松手使用同一整车规则；相同列位移复用结果，避免每帧克隆车辆。
  function wholePreview() {
    const drag = st.drag, hv = st.hover;
    if (!drag || drag.kind !== 'whole' || !hv) return null;
    const dc = Math.round(hv.fc - drag.startFc);
    if (drag.preview && drag.preview.dc === dc) return drag.preview;
    const test = SA.V.clone(veh());
    const res = dc === 0 ? { ok: true } : SA.V.translate(test, dc);
    return (drag.preview = { dc, ok: res.ok, reason: res.reason, vehicle: res.ok ? test : null });
  }

  // 单击已装件和直接拖动它都进入搬移预览，不在选择时改写车体。
  function movingPart() {
    if (st.drag) return st.drag.kind === 'cell' ? st.drag : null;
    if (!st.pick || st.sel) return null;
    const cell = veh()[st.pick.layer][st.pick.r][st.pick.c];
    return cell && !fixedPart(cell) ? { ...st.pick, id: cell.id, key: stockKey(cell) } : null;
  }

  // 同一落点的渲染和纸条共用副本，鼠标停住时不重复克隆或计算整车属性。
  function hoverPlacement(hints, key, sp) {
    if (hints.hover?.r !== sp.r || hints.hover.c !== sp.c) {
      const item = hints.item;
      hints.hover = { r: sp.r, c: sp.c, trial: !item && canPreview(key), ...comparePlacement(placement(key, sp, item)) };
    }
    return hints.hover;
  }

  function tipText() {
    const v = veh(), hv = st.hover, now = performance.now();

    // 悬停按实际锚点判断安装与试装结果。
    const from = movingPart(), held = from?.key || st.drag?.key || st.sel;
    if (hv && held) {
      const id = kid(held), sp = workshopSpot(id, hv, v, from);
      // 桌面通常只显示可放位置的名称。侧挂压到水罐等错误宿主时，在鼠标下直接指出所需挂点。
      if (st.desktop && M[id].layer === 'side' && !sp.hits.length && !SA.V.sideHost(v, id, sp.r, sp.c)) {
        const mount = SA.V.mountHint(id);
        if (mount) return { text: mount, err: true };
      }
      const hints = fitHints(v, held, from);
      if (!from && !st.first && !stageWorkbench()) {
        const plan = hoverPlacement(hints, held, sp);
        // 压到多件或受损件时，换件检查已拒绝该位置，还没有炮口净空结果。
        if (plan.error) return { text: plan.error, err: true };
        const trial = plan.trial;
        const title = trial ? SA.Config.text('editor_preview', M[id].name, partPrice(id)) : '＋ ' + M[id].name;
        if (plan.same && !trial && st.freeWorkshop && st.drag) return null;
        if (plan.same) return { text: trial ? SA.Config.text('editor_9916d8c2dbd0') : SA.Config.text('editor_57e9347b20fa', M[id].name) };
        const fireWarning = plan.chk.fireConflict ? plan.chk.fire.reason : plan.chk.fireWarning;
        if (!plan.chk.fit && !fireWarning) return { text: plan.chk.reason, err: true };
        if (fireWarning || plan.warning) return { text: fireWarning || plan.warning, warn: true };
        if (trial || plan.changes) return { text: [title, plan.changes, trial && SA.Config.text('editor_no_charge')].filter(Boolean).join('\n') };
      }
      if (st.desktop && atStep(id, sp.r, sp.c) && (!st.first || !st.build || overAnchor(hv, id)) &&
        (st.armor || (!sp.hits.length && SA.V.placeCheck(v, id, sp.r, sp.c, hints.item, hints.options).ok))) {
        return { text: '＋ ' + M[id].name };
      }
    }
    if (st.desktop && !st.up && st.drag?.kind !== 'whole') {
      if (!st.first && st.msg?.err && now - st.msg.at < (st.msg.ttl || 2600)) return st.msg;
      const o = upTarget(hv);
      return o && !st.sel ? { text: M[o.cell.id].name } : null;
    }
    if (st.drag && st.drag.kind === 'whole') {
      const preview = wholePreview();
      return preview && !preview.ok ? { text: preview.reason, err: true } : { text: SA.Config.text('editor_whole_move_hint') };
    }
    if (st.drag && st.drag.kind === 'cell' && !hv) return { text: SA.Config.text("editor_41244e613de2", `${M[st.drag.id].name}`) };
    if (hv && !SA.V.inRegion(v, hv.r, hv.c)) return { text: SA.Config.text("vehicle_bd09be8e512a"), err: true };
    // 连续升材时优先报下一件的价格，上一件的成功消息不能遮住新报价。
    if (st.msg && now - st.msg.at < 2600 && !(st.up && hv)) return st.msg;
    if (st.up && st.shift && hv) {
      const p = upPlan();
      return p ? { text: SA.Config.text('editor_up_all_tip', `${p.list.length}`, p.from, p.to, money(p.cost)) } : { text: SA.Config.text('editor_up_none'), err: true };
    }
    if (!hv) return st.msg && now - st.msg.at < 5000 ? st.msg : null;
    if (st.up) {
      const o = upTarget(hv);
      if (!o) return { text: SA.Config.text(st.desktop ? 'editor_up_hint' : 'editor_up_touch') };
      const u = upCheck(o.cell), nm = fullName(o.cell.id, o.cell.mt || 1);
      if (!u.ok) return { text: `${nm}：${u.why}`, err: true };
      return { text: SA.Config.text('editor_up_one_tip', nm, u.mat.name, money(u.cost), u.mat.ingot ? ` + ${SA.INGOTS[u.mat.ingot].name}` : '') };
    }
    const key = st.drag ? st.drag.key : st.sel;
    if (key) {
      const id = kid(key), mt = kmt(key);
      const dragCell = st.drag && st.drag.kind === 'cell' ? st.drag : null;
      const sp = SA.V.editorSpot(id, hv, v, dragCell), cur = sp.hits.length === 1 ? sp.hits[0].cell : null;
      if (dragCell) {
        if (sp.r === dragCell.r && sp.c === dragCell.c) return { text: SA.Config.text("editor_c6276b4534ae") };
        if (sp.hits.length > 1) return { text: SA.Config.text("editor_f48c28de1e1e"), err: true };
        return { text: cur ? SA.Config.text("editor_a462c4d4dd7e", `${M[dragCell.id].name}`, `${M[cur.id].name}`) : SA.Config.text("editor_d0d9887d9d2f", `${where(sp.r, sp.c)}`) };
      }
      if (sp.hits.length > 1) return { text: SA.Config.text("editor_3c28233de0ef"), err: true };
      if (cur && stockKey(cur) === key) return { text: SA.Config.text("editor_57e9347b20fa", `${M[id].name}`) };
      if (cur && hurt(cur)) return { text: SA.Config.text("editor_3d2872b94543", `${M[cur.id].name}`), err: true };
      if (cur) return { text: SA.Config.text("editor_43c7ad13af38", '', `${M[cur.id].name}`, `${M[id].name}`) };
      const chk = SA.V.placeCheck(v, id, sp.r, sp.c, stockCell(key), { allowFireConflict: true }), clash = M[id].layer === 'chassis' ? SA.V.chassisClash(v, id, null) : [];
      if (chk.ok && clash.length) return { text: SA.Config.text("editor_a5d71e9795eb", '', `${M[clash[0].cell.id].name}`, `${M[id].name}`) };
      return chk.ok ? { text: SA.Config.text("editor_ce8ff20e77b5", '', `${M[id].name}`, `${where(sp.r, sp.c)}`) } : { text: SA.Config.text("editor_13e430cf8e22", '', `${M[id].name}`, `${chk.reason}`), err: true };
    }
    const so = SA.V.at(v, 'side', hv.r, hv.c), bo = SA.V.at(v, 'body', hv.r, hv.c);
    const o = (st.layer === 'side' && so) || bo || so;
    if (!o) return { text: SA.Config.text("editor_0fb95f36b58a", `${where(hv.r, hv.c)}`) };
    const cell = o.cell, m = M[cell.id], layer = o === so ? 'side' : 'body';
    const iss = issueAt(layer, o.r, o.c);
    if (iss) return { text: `${m.name}：${iss.reason}`, err: !isDirectFireIssue(iss), warn: isDirectFireIssue(iss) };
    // 底部纸条只说三件事：名字 · 材质 · 耐久（其余属性看悬浮纸条和性能单）
    return { text: SA.Config.text("editor_5547c59f25d9", `${m.name}`, `${matName(cell.mt || 1)}`, `${Math.max(0, cell.hp)}`, `${SA.V.maxHp(cell)}`) };
  }

  // 桌面纸条放到蓝图四周的空位，只有没有空位时才退回舞台边缘，不跟着鼠标盖住核心格子。
  function placeDesktopTip() {
    if (!tipEl || !stage || !cv) return;
    const sr = stage.getBoundingClientRect(), cr = cv.getBoundingClientRect(), tr = tipEl.getBoundingClientRect();
    const gap = 10, candidates = [
      [cr.right + gap, cr.top], [cr.left - tr.width - gap, cr.top],
      [cr.left, cr.bottom + gap], [cr.left, cr.top - tr.height - gap],
    ];
    const inside = (x, y) => x >= sr.left + 4 && y >= sr.top + 4 && x + tr.width <= sr.right - 4 && y + tr.height <= sr.bottom - 4
      && (x + tr.width <= cr.left - gap || x >= cr.right + gap || y + tr.height <= cr.top - gap || y >= cr.bottom + gap);
    const chosen = candidates.find(([x, y]) => inside(x, y));
    const [x, y] = chosen || [Math.max(sr.left + 6, Math.min(sr.right - tr.width - 6, cr.right + gap)), Math.max(sr.top + 6, Math.min(sr.bottom - tr.height - 6, cr.top))];
    tipEl.style.left = `${Math.round(x)}px`;
    tipEl.style.top = `${Math.round(y)}px`;
  }

  // 未扩建格子的斜线纹理（8×8 平铺）
  let hatchPat = null;
  function hatch() {
    if (hatchPat) return hatchPat;
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const hg = c.getContext('2d');
    hg.fillStyle = 'rgba(160,200,240,0.2)';
    for (let i = 0; i < 8; i++) hg.fillRect(7 - i, i, 1, 1);
    return (hatchPat = g.createPattern(c, 'repeat'));
  }


  // ---------- 蓝图纸（界面重建 v3 · 手绘晒图）：古旧的普鲁士蓝，墨线是手画的 ----------
  // 格子只在车周围一圈画全（车占的子格外扩 2 格），再往外每根线伸出去一截、越来越断，像没画完的笔迹；车变大，画全的范围跟着变。
  // 左上角压一把黄杨木尺，右上角放一块印度橡皮、一支蘸水笔和一滴墨——纯装饰，不能点。整张按「车占的范围 + 可建造区」缓存。
  let bpKey = '', bpCv = null;
  const BPC = { deep: '#1c3550', base: '#26435f', lite: '#2d4d6b', faint: 'rgba(176,200,222,', ink: 'rgba(214,226,236,' };
  function hsh(x, y, s = 1) { let v = (x * 374761393 + y * 668265263 + s * 982451653) | 0; v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; }
  const BAY4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const bay4 = (x, y) => (BAY4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
  // 低频斑驳（8 像素一格的值噪声，双线性）
  function wash(x, y, s) { const gx = x / 22, gy = y / 22, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    const a = hsh(x0, y0, s), b = hsh(x0 + 1, y0, s), c = hsh(x0, y0 + 1, s), d2 = hsh(x0 + 1, y0 + 1, s);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d2 * fx) * fy; }
  function occBox(v) {
    let c0 = K.COLS, c1 = -1, r0 = K.ROWS, r1 = -1;
    SA.V.each(v, (cell, r, c) => { const f = SA.fp(cell.id); c0 = Math.min(c0, c); c1 = Math.max(c1, c + f.w - 1); r0 = Math.min(r0, r); r1 = Math.max(r1, r + f.h - 1); });
    if (c1 < 0) { c0 = Math.floor(K.COLS / 2) - 2; c1 = c0 + 3; r0 = K.ROWS - 4; r1 = K.ROWS - 1; }
    return { c0: Math.max(0, c0 - 2), c1: Math.min(K.COLS - 1, c1 + 2), r0: Math.max(0, r0 - 2), r1: K.ROWS - 1 };
  }
  function blueprint(v) {
    const box = occBox(v), reg = SA.V.region(v);
    const key = `${box.c0},${box.c1},${box.r0}|${reg.r0},${reg.c0},${reg.c1}`;
    if (key === bpKey && bpCv) return bpCv;
    bpKey = key;
    const BW = W + MX * 2;   // 纸比画布左右各宽 MX（平移、居中时不露底）
    bpCv = bpCv || document.createElement('canvas'); bpCv.width = BW; bpCv.height = H;
    const k = bpCv.getContext('2d'), img = k.createImageData(BW, H), px = img.data;
    const hex = (hx) => [parseInt(hx.slice(1, 3), 16), parseInt(hx.slice(3, 5), 16), parseInt(hx.slice(5, 7), 16)];
    const T = [hex(BPC.deep), hex(BPC.base), hex(BPC.lite)];
    // 纸：斑驳三阶抖动 + 边缘压暗 + 两圈淡淡的水渍
    const rings = [[W * 0.18, H * 0.72, 34], [W * 0.83, H * 0.3, 22]];
    for (let y = 0; y < H; y++) for (let xi = 0; xi < BW; xi++) {
      const x = xi - MX;
      let n = wash(x + 400, y, 3) * 0.75 + wash((x + 400) * 3, y * 3, 9) * 0.25;
      const e = Math.min(xi, y, BW - 1 - xi, H - 1 - y); if (e < 14) n -= (14 - e) / 14 * 0.55;
      for (const [rx, ry, rr] of rings) { const dd = Math.abs(Math.hypot(x - rx, y - ry) - rr); if (dd < 1.5) n -= 0.35; }
      const t = Math.max(0, Math.min(2, Math.floor(n * 2.2 + bay4(x, y) - 0.35)));
      const i = (y * BW + xi) * 4, c = T[t];
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255;
      if (hsh(x, y, 5) > 0.996) { px[i] = c[0] + 22; px[i + 1] = c[1] + 26; px[i + 2] = c[2] + 30; }   // 纸纤维亮点
    }
    k.putImageData(img, 0, 0);
    k.save(); k.translate(MX, 0);   // 以下按蓝图坐标画（格子从 PADX 开始）
    // 手画的线：每 ~26 像素抖一下，笔压不匀（偶尔断一个像素），画全区之外伸出去一截渐渐断掉
    const dot = (x, y, a, strong) => { k.fillStyle = `${strong ? BPC.ink : BPC.faint}${a})`; k.fillRect(x, y, 1, 1); };
    const X0 = PADX + box.c0 * C, X1 = PADX + (box.c1 + 1) * C, Y0 = box.r0 * C, Y1 = K.ROWS * C;
    function stroke(vertical, pos, from, to, strong, seed) {
      const tailA = 14 + Math.floor(hsh(pos, 1, seed) * 60), tailB = 14 + Math.floor(hsh(pos, 2, seed) * 60);   // 两头伸出去多长
      const lo = Math.max(vertical ? 0 : PADX - 20, from - tailA), hi = Math.min(vertical ? H - 13 : W - PADX + 20, to + tailB);
      let wob = 0;
      for (let t = lo; t <= hi; t++) {
        if (t % 26 === 0) wob = hsh(pos, t, seed) < 0.3 ? (hsh(t, pos, seed) < 0.5 ? -1 : 1) : 0;
        const out = t < from ? (from - t) / tailA : t > to ? (t - to) / tailB : 0;   // 伸出去的那截：0 → 1
        if (out > 0 && hsh(t, pos, seed + 7) < out * 1.1) continue;                 // 越往外越断
        if (!strong && t % 2) continue;                                               // 细线是虚的
        if (hsh(t, pos, seed + 3) < 0.06) continue;                                   // 笔压不匀
        const a = (strong ? 0.85 : 0.5) * (1 - out * 0.7) * (0.8 + hsh(t, pos, seed + 11) * 0.2);
        if (vertical) dot(pos + wob, t, a.toFixed(2), strong); else dot(t, pos + wob, a.toFixed(2), strong);
      }
    }
    for (let c = box.c0; c <= box.c1 + 1; c++) stroke(true, PADX + c * C, Y0, Y1, c % 2 === 0, 13);
    for (let r = box.r0; r <= K.ROWS; r++) stroke(false, r * C, X0, X1, r % 2 === 0, 29);
    // 地面：一道粗墨线 + 下面几笔斜线
    for (let x = PADX - 10; x < W - PADX + 10; x++) { if (hsh(x, 3, 41) > 0.05) dot(x, H - 12, 0.7, true); if (hsh(x, 4, 41) > 0.35) dot(x, H - 10, 0.35, true); if (x % 7 === 0) for (let j = 0; j < 4; j++) dot(x - j, H - 8 + j, 0.28, false); }
    // 还没扩建的格子：一层暗蓝 + 斜线（铅笔打的阴影）
    for (let r = 0; r < K.ROWS; r++) for (let c = 0; c < K.COLS; c++) {
      if (r >= reg.r0 && c >= reg.c0 && c <= reg.c1) continue;
      const x = PADX + c * C, y = r * C;
      k.fillStyle = 'rgba(12,26,42,0.35)'; k.fillRect(x, y, C, C);
      k.fillStyle = `${BPC.faint}0.12)`; for (let j = 0; j < C; j++) if (((x + j) % 8) === 0 || true) { const q = (x + y + j) % 8; if (q === 0) k.fillRect(x + j, y + C - 1 - j, 1, 1); }
    }
    decorate(k);
    k.restore();
    return bpCv;
  }
  // 桌上的小物件（画在车下面，纯装饰）
  function decorate(k) {
    const R = (x, y, w, hh, col) => { k.fillStyle = col; k.fillRect(x, y, w, hh); };
    // 黄杨木尺：左上角斜放，用像素画最干净的 2:1 斜率。用整数坐标 w = 2y - x（横穿尺子）、u = 2x + y（顺着尺子）判断每个像素：
    // 边缘是规整的两格台阶，刻度和端头顺着尺子的垂直方向（1:2），不是竖直的；两头黄铜包角，下面一道影子
    const RX = 64, RY = 4, TT = 11, UL = 360;   // 往里放一点：打开时为了让车居中会左右平移，别被切掉
      // 厚 11 行、长 360 个 u 单位（横向约 144 像素）
    const ruler = (ox, oy, shadow) => {
      for (let y = -2; y < UL / 2 + TT * 2; y++) for (let x = -TT * 2; x < UL / 2 + 2; x++) {
        const w = 2 * y - x, u = 2 * x + y;
        if (w < 0 || w >= TT * 2 || u < 0 || u >= UL) continue;
        if (shadow) { R(ox + x, oy + y, 1, 1, 'rgba(8,18,30,.45)'); continue; }
        const j = w >> 1, cap = u < 16 || u >= UL - 16, end = u < 2 || u >= UL - 2;
        let col = j === 0 || j === TT - 1 || end ? (cap ? '#4e3510' : '#5a3a18') : j === 1 ? (cap ? '#f5d77a' : '#e3c48c') : j === TT - 2 ? (cap ? '#9a6b1d' : '#9a7442') : (cap ? '#d9a441' : '#c9a36a');
        const t = u - 18;
        if (!cap && !end && t >= 0 && u < UL - 18 && t % 10 < 2 && j >= 1 && j <= (Math.floor(t / 10) % 5 === 0 ? 5 : 3)) col = '#5a3a18';   // 刻度：每 5 格一根长的
        R(ox + x, oy + y, 1, 1, col);
      }
    };
    ruler(RX + 2, RY + 3, true); ruler(RX, RY, false);
    // 右上角：印度橡皮（旧红褐，一角磨圆）+ 几粒橡皮屑
    const ex = W - 52, ey = 10;
    R(ex + 2, ey + 3, 24, 12, 'rgba(8,18,30,.45)');
    R(ex, ey, 24, 12, '#4a2418'); R(ex + 1, ey + 1, 22, 10, '#8a4a3a'); R(ex + 1, ey + 1, 22, 2, '#a86454'); R(ex + 1, ey + 9, 22, 2, '#6e3628');
    k.clearRect(ex, ey, 1, 1); R(ex + 1, ey + 1, 1, 1, '#4a2418'); R(ex + 3, ey + 4, 16, 1, '#7a3e30');
    for (const [dx, dy] of [[-4, 14], [-7, 11], [28, 16], [30, 12], [-2, 17]]) R(ex + dx, ey + dy, 1, 1, '#b07a68');
    // 蘸水笔：深色木杆 + 黄铜箍 + 钢笔尖，斜放；笔尖旁一滴墨
    const x0 = W - 110, y0 = 44, len = 58;
    for (let t = 0; t < len; t++) {
      const x = x0 + t, y = y0 - Math.round(t * 0.42);
      const col = t < 8 ? (t < 4 ? '#8a939c' : '#5a646e') : t < 12 ? '#d9a441' : '#3b2418';
      R(x + 1, y + 3, 1, 2, 'rgba(8,18,30,.4)');
      R(x, y, 1, 2, col); if (t >= 12) R(x, y, 1, 1, '#6b4128');
    }
    for (const [dx, dy, a] of [[-4, 2, 1], [-5, 3, 1], [-4, 3, 1], [-3, 3, 1], [-4, 4, 1], [-6, 1, .5]]) R(x0 + dx, y0 + dy, 1, 1, `rgba(10,20,34,${a})`);
  }

  // 竖屏小格容易被指尖遮住。把手指下的三格蓝图原样放大到另一侧，仍按原画布坐标落件。
  function magnifyDrop(hv) {
    if (!hv || !st.press?.touch || (!st.drag && st.press.src.kind !== 'place') ||
        st.drag?.kind === 'pan' || st.zoom !== 1 || cv.clientWidth * C / W >= 30) return;
    const [cx, cy] = cellXY(hv.r, hv.c), size = 3 * C, side = size * 2;
    const sx = st.panX + cx - C, sy = cy - C;
    const x = sx + size / 2 < W / 2 ? W - side - 12 : 12, y = 12;
    g.save();
    g.imageSmoothingEnabled = false;
    g.fillStyle = P.black; g.fillRect(x - 5, y - 5, side + 10, side + 10);
    g.fillStyle = P.brass[2]; g.fillRect(x - 3, y - 3, side + 6, side + 6);
    g.fillStyle = BPC.deep; g.fillRect(x, y, side, side);
    g.drawImage(cv, sx, sy, size, size, x, y, side, side);
    g.strokeStyle = '#fff4c2'; g.lineWidth = 2; g.strokeRect(x + C * 2, y + C * 2, C * 2, C * 2);
    g.restore();
    return x === 12 ? 'left' : 'right';
  }

  // 落件和猫使用同一屏幕投影。驱赶在正式校验通过后执行，首次失败保留手中模块。
  function catBlocksDrop(id, r, c) {
    if (!workshopCats || mobileDrawerMode()) return false;
    const rc = cv.getBoundingClientRect(), [x, y] = cellXY(r, c), f = SA.fp(id);
    return workshopCats.displace({ x: rc.left + (st.panX + x * st.zoom) * rc.width / W,
      y: rc.top + (viewY() + y * st.zoom) * rc.height / cv.height,
      width: f.w * C * st.zoom * rc.width / W, height: f.h * C * st.zoom * rc.height / cv.height });
  }

  // 猫避开现有实物，选中模板和落件预览不会提前把猫隐藏或赶走。
  function drawCats(occupied) {
    if (!workshopCats) return;
    const side = SA.V.occ(veh(), 'side'), rc = cv.getBoundingClientRect();
    // 停留点和避让区都从屏幕像素换算到同一张蓝图上，放大后纸面猫不能跑进侧栏。
    const sx = st.zoom * rc.width / W, sy = st.zoom * rc.height / cv.height;
    const project = (x, y) => [rc.left + st.panX * rc.width / W + x * sx,
      rc.top + viewY() * rc.height / cv.height + y * sy];
    workshopCats.blueprint(W, H, (x, y) => {
      const [px, py] = project(x, y);
      if (px < rc.left + 72 || px > rc.right - 72 || py < rc.top + 114 || py > rc.bottom - 18) return false;
      const left = Math.max(0, Math.floor((x - 66 / sx - PADX) / C));
      const right = Math.min(K.COLS - 1, Math.floor((x + 66 / sx - PADX) / C));
      for (let r = Math.floor((y - 114 / sy) / C); r <= Math.floor((y + 12 / sy) / C); r++) {
        for (let c = left; c <= right; c++) {
          if (occupied[r]?.[c] || side[r]?.[c]) return false;
        }
      }
      return true;
    }, project);
  }

  // 桌面停在主体件上，触屏点中它时，才在蓝图上试断这个支点。
  // 选件后移向别处就让位给搬移预览。车况快照改变时，即使仍在原格也要重算。
  let supportMemo;
  function supportPreview(O, t) {
    const pick = st.pick;
    const show = st.freeWorkshop && !st.first && !st.up && !st.press && !st.sel && !st.offer && !pick?.gun;
    const at = show && (st.desktop ? st.layer === 'body' && st.hover && O[st.hover.r][st.hover.c] : pick);
    if (!at || (pick && (pick.layer !== 'body' || pick.r !== at.r || pick.c !== at.c))) {
      supportMemo = null;
      return null;
    }
    const cell = veh().body[at.r][at.c];
    if (!SA.V.alive(cell)) return null;
    if (supportMemo?.cell !== cell || supportMemo.stats !== st.stats) supportMemo = { cell, stats: st.stats, since: t };
    if (!pick && t - supportMemo.since < 0.32) return null;
    supportMemo.falls ??= SA.V.supportLosses(veh(), at.r, at.c);
    return supportMemo.falls.length ? supportMemo.falls : null;
  }

  function draw(t) {
    const v = veh();
    g.clearRect(0, 0, W, cv.height);
    g.fillStyle = BPC.deep;
    g.fillRect(0, 0, W, cv.height);
    // 蓝图、车辆、标记和预览使用同一变换；手机可纵移，桌面仍固定底线。
    g.save();
    g.imageSmoothingEnabled = false;   // 整数倍放大 + 最近邻，像素不糊
    g.translate(st.panX, viewY());
    g.scale(st.zoom, st.zoom);
    g.drawImage(blueprint(v), -MX, 0);
    // 车体已焊接扩展格：无论处于哪个标签页，均以独立亮黄铜双线铆接边框与四角焊点清晰区分原装格！
    const curHull = !st.first && !stageWorkbench() && !v.unframed && SA.V.hullOf?.(v);
    if (curHull && !curHull.free) {
      const expList = SA.S.hullExpandedList?.(curHull.id) || v.hullExpanded || [];
      if (expList.length) {
        g.save();
        for (const [er, ec] of expList) {
          const ex = PADX + ec * C, ey = er * C;
          g.fillStyle = 'rgba(232, 182, 74, 0.14)';
          g.fillRect(ex + 1, ey + 1, C - 2, C - 2);
          g.strokeStyle = '#ffd56b';
          g.lineWidth = 1.6;
          g.strokeRect(ex + 1.5, ey + 1.5, C - 3, C - 3);
          g.fillStyle = '#fff0b3';
          g.fillRect(ex + 2, ey + 2, 2.5, 2.5);
          g.fillRect(ex + C - 4.5, ey + 2, 2.5, 2.5);
          g.fillRect(ex + 2, ey + C - 4.5, 2.5, 2.5);
          g.fillRect(ex + C - 4.5, ey + C - 4.5, 2.5, 2.5);
        }
        g.restore();
      }
    }
    // 车体扩格模式：外围紧邻一圈绘制虚线待焊槽位，点击即可花英镑焊接扩建。
    if (st.expandMode && curHull && !curHull.free && SA.V.hullExpandCandidates) {
      const cands = SA.V.hullExpandCandidates(v);
      const price = SA.S.hullExpandPrice?.(curHull.id) || 0;
      const reachedCap = (SA.S.hullExpandedList?.(curHull.id)?.length || 0) >= (SA.S.hullExpandCap?.() || 0);
      g.save();
      for (const [cr, cc] of cands) {
        const cx = PADX + cc * C, cy = cr * C;
        const isHov = st.hover && st.hover.r === cr && st.hover.c === cc;
        g.fillStyle = reachedCap ? 'rgba(90, 82, 74, 0.18)' : isHov ? 'rgba(255, 214, 96, 0.34)' : 'rgba(230, 184, 92, 0.13)';
        g.fillRect(cx + 1, cy + 1, C - 2, C - 2);
        g.strokeStyle = reachedCap ? 'rgba(156, 144, 128, 0.45)' : isHov ? '#fff2a8' : 'rgba(242, 198, 96, 0.72)';
        g.lineWidth = isHov ? 2 : 1.2;
        g.setLineDash([4, 3]);
        g.strokeRect(cx + 1.5, cy + 1.5, C - 3, C - 3);
        g.setLineDash([]);
        g.fillStyle = reachedCap ? 'rgba(180,170,156,0.6)' : isHov ? '#fff9d6' : 'rgba(255, 226, 140, 0.85)';
        g.font = 'bold 9px "Microsoft YaHei", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(reachedCap ? '🔒' : (isHov ? `£${price}` : '+'), cx + C / 2, cy + C / 2);
      }
      g.restore();
    }
    // 车体包络黄铜虚线边界：在「车体框架」页或开启「焊接扩格」模式时展示包络框与尺寸浮标。
    const activeHull = (st.dock === 'hulls' || st.expandMode) && curHull;
    if (activeHull && !activeHull.free && SA.V.hullBounds) {
      const b = SA.V.hullBounds(v), bottom = SA.V.hullBounds(v, true);
      const bx0 = PADX + b.c0 * C, by0 = b.r0 * C;
      const bw = (b.c1 - b.c0 + 1) * C, bh = (b.r1 - b.r0 + 1) * C;
      const gx0 = PADX, gy0 = 0, gw = K.COLS * C, gh = K.ROWS * C;
      // 底盘两端可以伸出上装包络。遮罩、边框和标尺都沿实际可装区域收边。
      const left = PADX + bottom.c0 * C;
      // 专用铲斗挂位只延长底部轮廓，底盘标尺和上装的付费格仍取原边界。
      const bucket = SA.fp('bucket');
      const extra = SA.V.boxInHull(v, K.ROWS - bucket.h, bottom.c1 + 1, bucket.w, bucket.h, 'bucket') ? bucket.w : 0;
      const right = PADX + (bottom.c1 + 1 + extra) * C;
      const wide = left < bx0 || right > bx0 + bw;
      const ledge = wide ? (K.ROWS - 2) * C : by0 + bh;
      g.save();
      // 柔和压暗包络外的蓝图格
      g.fillStyle = 'rgba(7,14,24,0.40)';
      if (by0 > gy0) g.fillRect(gx0, gy0, gw, by0 - gy0);
      if (bx0 > gx0) g.fillRect(gx0, by0, bx0 - gx0, ledge - by0);
      if (bx0 + bw < gx0 + gw) g.fillRect(bx0 + bw, by0, gx0 + gw - (bx0 + bw), ledge - by0);
      if (wide && left > gx0) g.fillRect(gx0, ledge, left - gx0, by0 + bh - ledge);
      if (wide && right < gx0 + gw) g.fillRect(right, ledge, gx0 + gw - right, by0 + bh - ledge);
      if (by0 + bh < gy0 + gh) g.fillRect(gx0, by0 + bh, gw, gy0 + gh - (by0 + bh));
      // 维多利亚黄铜双层虚线包络框
      g.beginPath();
      if (wide) {
        g.moveTo(bx0 + 1, by0 + 1);
        g.lineTo(bx0 + bw - 1, by0 + 1);
        g.lineTo(bx0 + bw - 1, ledge + 1);
        g.lineTo(right - 1, ledge + 1);
        g.lineTo(right - 1, by0 + bh - 1);
        g.lineTo(left + 1, by0 + bh - 1);
        g.lineTo(left + 1, ledge + 1);
        g.lineTo(bx0 + 1, ledge + 1);
        g.closePath();
      } else g.rect(bx0 + 1, by0 + 1, bw - 2, bh - 2);
      g.strokeStyle = 'rgba(12,18,28,0.68)';
      g.lineWidth = 3;
      g.setLineDash([6, 4]);
      g.stroke();
      g.strokeStyle = '#e6b85c';
      g.lineWidth = 1.5;
      g.stroke();
      g.setLineDash([]);
      // 四角黄铜直角托架与铆钉
      g.fillStyle = '#f5d484';
      const arm = 7;
      for (const [cx0, cy0, sx, sy] of [[bx0, by0, 1, 1], [bx0 + bw, by0, -1, 1], [left, by0 + bh, 1, -1], [right, by0 + bh, -1, -1]]) {
        g.fillRect(cx0, cy0, sx * arm, sy * 2);
        g.fillRect(cx0, cy0, sx * 2, sy * arm);
      }
      // 底盘行极细黄铜宽度标尺（2/4/6/8大格），玩家放履带或四足时一眼看清底盘上限
      const maxChCols = Math.min(bottom.c1 - bottom.c0 + 1, activeHull.chassisMaxCols || Math.min(K.COLS, (activeHull.tier || 1) * 4));
      if (maxChCols < K.COLS) {
        const chW = maxChCols * C;
        const chX0 = bx0 + Math.floor((bw - chW) / 2);
        const chY = K.ROWS * C - 2;
        g.strokeStyle = 'rgba(245,212,132,0.88)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(chX0, chY - 5); g.lineTo(chX0, chY); g.lineTo(chX0 + chW, chY); g.lineTo(chX0 + chW, chY - 5);
        g.stroke();
        g.fillStyle = 'rgba(245,212,132,0.72)';
        for (let step = 2; step < maxChCols; step += 2) {
          g.fillRect(chX0 + step * C - 0.5, chY - 3, 1, 3);
        }
      }
      // 使用高清矢量 DOM 浮标定位到包络框左上角，彻底避免低分像素画布字体发糊
      if (hullTagEl) {
        const en = isEn();
        const hName = en ? (activeHull.nameEn || activeHull.name) : activeHull.name;
        const bigW = +(activeHull.envelope.cols / 2).toFixed(1), bigH = +(activeHull.envelope.rows / 2).toFixed(1);
        const tagText = en ? `${hName} · ${bigW}×${bigH}` : `${hName} · ${bigW}×${bigH} 格`;
        if (hullTagEl.textContent !== tagText) hullTagEl.textContent = tagText;
        const sr = stage.getBoundingClientRect(), cr = cv.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0) {
          const sx = cr.width / W, sy = cr.height / cv.height;
          const px = (cr.left - sr.left) + (st.panX + bx0 * st.zoom) * sx;
          const py = (cr.top - sr.top) + (viewY() + by0 * st.zoom) * sy;
          hullTagEl.style.left = `${Math.max(4, Math.round(px))}px`;
          hullTagEl.style.top = `${Math.max(4, Math.round(py - 26))}px`;
          hullTagEl.hidden = false;
        }
      }
      g.restore();
    } else if (hullTagEl) {
      hullTagEl.hidden = true;
    }
    const O = SA.V.occ(v, 'body');
    const drag = movingPart();
    // 从货架直接拖入时尚未选中库存行。始终用实际手持件，避免画出上一次选中的模板。
    const selKey = st.drag?.kind === 'whole' ? null : drag?.key || st.drag?.key || st.sel;
    const id = selKey && kid(selKey), selMt = selKey ? kmt(selKey) : 1;
    const hints = id && fitHints(v, selKey, drag), item = hints?.item;
    drawCats(O);
    // 初次组装用起步车轮廓提示零件用途，无文字、无自动安装。只在真实可放的空位画虚影。
    // PC 只在该步的说明结束后展示唯一目标；触屏保留全部参考轮廓。
    if (st.sel && d().opening?.phase === 'build' && !stageWorkbench()) {
      const installed = SA.V.countIds(v), reference = st.reference;
      SA.V.each(reference, (cell, r, c) => {
        if (cell.id !== kid(st.sel)) return;
        if (st.first) {
          if (cell.id !== st.sel) return;
          c = st.anchor.c;
        }
        if (installed[cell.id] || !S.invCount(cell.id) || !SA.V.placeCheck(v, cell.id, r, c, cell, { allowFireConflict: true }).ok) return;
        const [x, y] = cellXY(r, c), f = SA.fp(cell.id);
        g.save();
        g.globalAlpha = pulse(t, 0.16, 0.3, 0.7);
        SA.SPR.drawModule(g, cell.id, x, y, { t, mt: cell.mt || 1, look: cell.look, heat: 0, water: 1 });
        g.globalAlpha = 0.75; g.strokeStyle = '#a1efaa'; g.lineWidth = 1;
        g.setLineDash([3, 3]); g.strokeRect(x + 1, y + 1, f.w * C - 2, f.h * C - 2);
        g.restore();
      });
    }
    // 只有教学甲片指定替换位置，其余奖励沿用自由装车的落件预览。
    if (st.armor && st.sel === 'plate') {
      const [x, y] = cellXY(st.armor.r, st.armor.c), f = SA.fp('plate');
      g.save(); g.globalAlpha = pulse(t, 0.16, 0.3, 0.7);
      SA.SPR.drawModule(g, 'plate', x, y, { t, mt: 1, heat: 0, water: 1 });
      g.globalAlpha = 0.75; g.strokeStyle = '#a1efaa'; g.lineWidth = 1;
      g.setLineDash([3, 3]); g.strokeRect(x + 1, y + 1, f.w * C - 2, f.h * C - 2); g.restore();
    }
    g.fillStyle = 'rgba(111,207,106,0.06)';
    for (let c = 0; c < K.COLS; c++) if (id && O[K.ROWS - 1][c]) g.fillRect(PADX + c * C, 0, C, K.ROWS * C);
    // 蒸汽压路巨滚排斥格位（前 3 格齿轮大滚轮正上方 1×2 格）：蓝图上以暖棕斜纹禁区提示不可放件。
    const rollerZone = SA.V.rollerReserved?.(v);
    if (rollerZone?.cells?.length) {
      g.save();
      for (const rc of rollerZone.cells) {
        const rx = PADX + rc.c * C, ry = rc.r * C;
        g.fillStyle = 'rgba(214, 146, 62, 0.14)';
        g.fillRect(rx + 1, ry + 1, C - 2, C - 2);
        g.strokeStyle = 'rgba(232, 174, 86, 0.55)';
        g.lineWidth = 1;
        g.setLineDash([3, 3]);
        g.strokeRect(rx + 1.5, ry + 1.5, C - 3, C - 3);
        g.setLineDash([]);
        g.strokeStyle = 'rgba(232, 174, 86, 0.25)';
        g.beginPath();
        g.moveTo(rx + 3, ry + C - 3); g.lineTo(rx + C - 3, ry + 3);
        g.stroke();
      }
      g.restore();
    }
    const opts = {
      key: 'editor', t, heat: 0.35, water: 1, showWrecks: true,
      dimBody: st.layer === 'side', dimCell: drag && drag.layer === 'body' ? drag : null,
      ghostLegs: !!(st.sel || drag),   // 正在摆放 / 拖动：四足的腿半透明，底盘两侧的格子看得清
      sponsorLevel: !stageWorkbench() ? (SA.UI?.sponsorPaintLevel?.() || 0) : 0,
    };
    const vc = SA.SPR.renderVehicle(v, opts), whole = wholePreview();
    const moved = whole && whole.ok && whole.dc !== 0;
    let section = moved ? whole.vehicle : v;
    if (moved) g.globalAlpha = 0.25;
    g.drawImage(vc, 0, 0);
    if (moved) {
      g.globalAlpha = 0.8;
      g.drawImage(SA.SPR.renderVehicle(whole.vehicle, opts), 0, 0);
      g.globalAlpha = 1;
    }

    // 悬空 / 不合规：整个模块红色闪烁 + 感叹号
    for (const x of moved ? [] : st.stats.issues) {
      if (isDirectFireIssue(x)) continue;
      if (!v[x.layer][x.r][x.c]) continue;
      const [px, py, w, h] = boxOf(v, x.layer, x.r, x.c);
      tint(fromVeh(vc, px, py, w, h), px, py, w, h, RED, pulse(t, 0.2, 0.65));
      SA.SPR.text(g, '!', px + w - 8, py + 5, RED, 2);
    }
    const pinned = null;
    const hv = pinned ? pinned.hv : st.hover;
    if (id) {
      // 亮角标出全部可放置的覆盖格。炮口冲突用黄色保留自由改装提示，普通位置使用绿色。
      if (hints) for (const k of hints.cover) {
        const [x, y] = cellXY(Math.floor(k / K.COLS), k % K.COLS);
        const warning = hints.warn?.has(k);
        fillCell(x, y, warning ? '#b97824' : GREEN, pulse(t, 0.25, warning ? 0.55 : 0.39, 1));
        g.fillStyle = warning ? '#ffd24a' : '#a1efaa';
        for (const dx of [2, C - 4]) for (const dy of [2, C - 4]) {
          g.fillRect(x + dx, y + (dy === 2 ? dy : dy - 4), 2, 6);
          g.fillRect(x + (dx === 2 ? dx : dx - 4), y + dy, 6, 2);
        }
      }
      if (hv) {
        const sp = workshopSpot(id, hv, v, drag);
        const [x, y] = cellXY(sp.r, sp.c), w = sp.w * C, h = sp.h * C;
        const cur = sp.hits.length === 1 ? sp.hits[0] : null;
        const home = drag && drag.r === sp.r && drag.c === sp.c;
        const plan = !drag && !st.first && !stageWorkbench() && (pinned || hoverPlacement(hints, selKey, sp));
        if (!drag && cur && stockKey(cur.cell) === selKey) {           // 同款：有库存时再点一次才拆下
          if (item && !(st.freeWorkshop && st.drag)) {
            const [bx, by, bw, bh] = boxOf(v, SA.V.layerOf(id), cur.r, cur.c);
            tint(fromVeh(vc, bx, by, bw, bh), bx, by, bw, bh, RED, pulse(t, 0.3, 0.7, 1));
            cross(bx, by, bw, bh);
          }
        } else if (!home) {
          const drop = drag ? dropPreview(drag, sp) : null;
          const bad = plan ? !plan.after : !atStep(id, sp.r, sp.c) || (st.first && st.build && !overAnchor(hv, id)) || (st.first && !st.armor && sp.hits.length > 0) || !SA.V.boxInRegion(v, sp.r, sp.c, sp.w, sp.h) || sp.hits.length > 1
            || (drag ? drop.bad : (cur ? hurt(cur.cell) : !SA.V.placeCheck(v, id, sp.r, sp.c, item, hints.options).ok));
          if (st.chem && !bad) section = drop?.vehicle || plan?.test || section;
          for (const o of sp.hits) { const [bx, by, bw, bh] = boxOf(v, SA.V.layerOf(id), o.r, o.c); g.fillStyle = 'rgba(7,8,12,0.6)'; g.fillRect(bx, by, bw, bh); }
          g.globalAlpha = pinned ? 0.58 : 0.8;
          SA.SPR.drawModule(g, id, x, y, { t, heat: 0.3, water: 1, mt: selMt, look: item?.look });
          if (SA.isCockpit(id)) SA.SPR.cockpitCrew(g, id, x, y, { t, mt: selMt, seed: 0 }, null, { pilot: SA.Config.text("arena_a0c7716669b5"), t });   // 驾驶舱：驾驶员 + 操纵件也画出来
          if (id === 'boiler_l') SA.SPR.bigStoker(g, x, y, { t, mt: selMt, seed: 0 });   // 大锅炉：司炉小工
          g.globalAlpha = 1;
          const fire = plan?.chk?.fire || drop?.fire || (st.first && !drag && !sp.hits.length && SA.V.fireFrontClearance(v, id, sp.r, sp.c, item));
          tint(fromModule(id, t, selMt, item?.look), x, y, w, h, bad ? RED : (plan?.warning || fire) ? '#ffb849' : GREEN, pulse(t, 0.3, 0.6, 1), tintPad(id));
          if (fire) fireSlash(x, y, w, h, pulse(t, 0.65, 1, 1.1));
          if (pinned) {
            g.save(); g.strokeStyle = GOLD; g.lineWidth = 2; g.setLineDash([6, 3]);
            g.strokeRect(x + 1, y + 1, w - 2, h - 2); g.restore();
          }
        }
      }
    } else if (st.up) {
      // 升级材质：悬停的模块金色闪烁（升不了的只淡淡提亮）；按着 Shift 时，全部升级会升的那一批一起闪
      const blink = pulse(t, 0.12, 0.72, 0.7);
      const plan = st.shift && hv ? upPlan() : null;
      if (plan) for (const x of plan.list) { const [bx, by, bw, bh] = boxOf(v, x.layer, x.r, x.c); tint(fromVeh(vc, bx, by, bw, bh), bx, by, bw, bh, GOLD, blink); }
      else if (hv && !st.shift) {
        const o = upTarget(hv);
        if (o) { const [x, y, w, h] = boxOf(v, o.layer, o.r, o.c), ok = upCheck(o.cell).ok; tint(fromVeh(vc, x, y, w, h), x, y, w, h, ok ? GOLD : WHITE, ok ? blink : 0.18); }
      }
    } else if (hv) {
      const o = SA.V.at(v, st.layer, hv.r, hv.c);
      if (o) { const [x, y, w, h] = boxOf(v, st.layer, o.r, o.c); tint(fromVeh(vc, x, y, w, h), x, y, w, h, WHITE, 0.18); }
    }
    // 只读取已通过摆放检查的预览。实体同一位置换件也会刷新统计，撤销后不能复用旧管路。
    if (st.chem) {
      if (st.chemLayout?.vehicle !== section || st.chemLayout.stats !== st.stats) {
        st.chemLayout = { vehicle: section, stats: st.stats, layout: SA.SteamCircuit.layout(section) };
      }
      SA.ChemView.paint(g, st.chemLayout, SA.chemPreview);
    }
    // 装车或升级成功时，只在对应部件上闪一道暖光，0.6 秒淡掉。
    if (st.flash) {
      const k = (t - st.flash.at) / 0.6;
      if (k >= 1) st.flash = null;
      else for (const x of st.flash.list) {
        if (!v[x.layer][x.r][x.c]) continue;
        const [bx, by, bw, bh] = boxOf(v, x.layer, x.r, x.c);
        tint(fromVeh(vc, bx, by, bw, bh), bx, by, bw, bh, '#fff4c2', 0.85 * (1 - k));
      }
    }
    // 选中：整个模块绿色闪烁
    if (st.pick && !st.drag && v[st.pick.layer][st.pick.r][st.pick.c]) {
      const [x, y, w, h] = boxOf(v, st.pick.layer, st.pick.r, st.pick.c);
      tint(fromVeh(vc, x, y, w, h), x, y, w, h, GREEN, pulse(t, 0.25, 0.6));
    }

    // 虚线与战报的脱落轮廓对应。侧挂向内缩一格像素，与同位的主体分开。
    // 金色细框区分尚未付款的试装件，不增加说明文字。
    for (const item of trials()) {
      const [x, y, w, h] = boxOf(v, item.layer, item.r, item.c);
      g.strokeStyle = '#ffdc76'; g.lineWidth = 1;
      g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    }
    // 与战斗共用被挡炮位。最后覆盖在选中、试装和落件闪光之上，付款后也不会被涂掉。
    if (!moved) {
      for (const { layer, r, c } of st.stats.blocked) fireSlash(...boxOf(v, layer, r, c), 0.97);
    }
    const falls = supportPreview(O, t);
    if (falls) {
      g.save();
      for (const a of falls) {
        const [x, y, w, h] = boxOf(v, a.layer, a.r, a.c), pad = a.layer === 'side' ? 3 : 1;
        g.setLineDash([]); g.lineWidth = 2; g.strokeStyle = '#291f1b';
        g.strokeRect(x + pad, y + pad, w - pad * 2, h - pad * 2);
        g.setLineDash([5, 3]); g.strokeStyle = '#ffdc76';
        g.strokeRect(x + pad, y + pad, w - pad * 2, h - pad * 2);
      }
      g.restore();
    }
    // 角标用舞台的 CSS 像素定位。仅复用当前可见的几个节点，空闲时不读布局。
    let used = 0;
    if (!st.first && !moved && !st.drag && !st.weaponOrderOpen && !stageWorkbench()) {
      const pick = st.pick, hover = !st.sel && st.hover;
      const at = hover && (st.layer === 'body' ? O : SA.V.occ(v, st.layer))[hover.r]?.[hover.c];
      let sr, cr;
      for (const group of SA.V.weaponGroups(v)) for (const { cell, layer, r, c } of group.cells) {
        const selected = pick?.layer === layer && pick.r === r && pick.c === c;
        const over = layer === st.layer && at?.r === r && at.c === c;
        const dir = SA.V.facingOf(cell), auto = SA.V.autoDefendOf(cell);
        if (!selected && !over && dir > 0 && !cell.group && cell.autoDefend !== true) continue;
        sr ||= stage.getBoundingClientRect(); cr ||= cv.getBoundingClientRect();
        const [x, y, width] = boxOf(v, layer, r, c);
        const left = cr.left - sr.left + (st.panX + (x + (dir > 0 ? width : 0)) * st.zoom) * cr.width / W;
        const top = cr.top - sr.top + (viewY() + y * st.zoom) * cr.height / cv.height;
        const tag = gunTagsEl.children[used++] || gunTagsEl.appendChild(h('span'));
        const label = (dir < 0 ? '←' : '→') + (cell.group || (auto ? '⚙' : ''));
        if (tag.textContent !== label) tag.textContent = label;
        tag.classList.toggle('auto', auto);
        tag.style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px) translateX(${dir > 0 ? '-100%' : '0'})`;
      }
    }
    while (gunTagsEl.childElementCount > used) gunTagsEl.lastChild.remove();
    // 展开「默认武器」顺序拖动条时，在蓝图实车每门炮上同步标出 1..N 序号，并为 1 号默认武器套上醒目金框。
    if (st.weaponOrderOpen && !moved && SA.V.weaponGroups) {
      const groups = currentWeaponGroupsForDisplay();
      if (groups.length) {
        g.save();
        groups.forEach((grp, idx) => {
          const isDef = idx === 0;
          const isHov = st.weaponOrderHover === grp.id;
          for (const wCell of grp.cells) {
            const [x, y, w, h] = boxOf(v, wCell.layer, wCell.r, wCell.c);
            if (isHov) {
              tint(fromVeh(vc, x, y, w, h), x, y, w, h, GOLD, pulse(t, 0.22, 0.52));
            }
            if (isDef) {
              g.strokeStyle = '#2e1a04';
              g.lineWidth = 3;
              g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
              g.strokeStyle = pulse(t, 0.5, 1, 1.1) > 0.72 ? '#fff0a6' : '#f6c94c';
              g.lineWidth = 1.6;
              g.strokeRect(x + 1, y + 1, w - 2, h - 2);
            } else if (isHov) {
              g.strokeStyle = '#ffe28a';
              g.lineWidth = 1.5;
              g.strokeRect(x + 1, y + 1, w - 2, h - 2);
            }
            const tag = isDef ? '★1' : String(idx + 1);
            const bw = isDef ? 17 : 12, bh = 11;
            const bx = x + 1, by = y + 1;
            g.fillStyle = isDef ? '#f6c94c' : (isHov ? '#4e3c1b' : 'rgba(18, 22, 32, 0.9)');
            g.fillRect(bx, by, bw, bh);
            g.strokeStyle = isDef ? '#422505' : '#cfa252';
            g.lineWidth = 1;
            g.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
            g.fillStyle = isDef ? '#251402' : '#ffe8a8';
            g.font = 'bold 8px "Microsoft YaHei", sans-serif';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(tag, bx + bw / 2, by + bh / 2 + 0.5);
          }
        });
        g.restore();
      }
    }
    g.restore();
    const lens = magnifyDrop(hv);
    tipEl.classList.toggle('lens-left', lens === 'left');
    tipEl.classList.toggle('lens-right', lens === 'right');
    const tip = tipText();
    // 指针在工具栏、弹窗或画布外时恢复系统光标。没有可升目标时不播放催促动画。
    if (upCursor) {
      const visible = st.up && st.mouseX != null && !st.drag && cv.matches(':hover') && document.querySelector('#modal').hidden;
      if (upCursor.hidden === visible) {
        upCursor.hidden = !visible;
        cv.classList.toggle('upgrade-pointer', visible);
      }
      if (visible) {
        upCursor.style.transform = `translate(${Math.round(st.mouseX)}px, ${Math.round(st.mouseY)}px)`;
        upCursor.classList.toggle('ready', !tip?.err && (st.shift || !!upTarget(hv)));
      }
    }
    const describe = !!falls && !tip?.err;
    const text = describe ? (st.desktop && tip ? tip.text + ' · ' : '') + SA.Config.text('editor_support_loss') : tip?.text || '';
    if (tipEl._t !== text) { tipEl._t = text; tipEl.textContent = text; }
    tipEl.hidden = !text;
    tipEl.classList.toggle('err', !!(tip && tip.err));
    tipEl.classList.toggle('warn', !!(tip && tip.warn));
    tipEl.classList.toggle('support-tip', describe);
    if (describe && st.desktop) {
      tipEl.style.left = tipEl.style.top = '';
    } else if (st.desktop && text) {
      placeDesktopTip();
    }
  }

  let lastDrawAt = 0;
  // 车间猫只在当前同步帧读取这些矩形。保留对象槽位并复用数组，避免手机静置重绘仍持续产生短命对象。
  const catPartsBuf = [];
  function loop() {
    frame = null;
    if (SA.current !== 'garage' || !editorEl?.isConnected) {
      clearLicenseOverlay();
      st.chemLayout = st.chem = null;
      cancelPress(); resetTouchView(); cancelWeaponDrag(); hideUpgradeTip();
      workshopCats?.dispose(); workshopCats = null; return;
    }
    if (document.hidden) { frame = requestAnimationFrame(loop); return; }
    const now = performance.now(), t = now / 1000;
    // 移动端静置非拖拽时按 ~24 FPS 节流重绘蓝图（拖拽/平移/缩放即时满帧），杜绝手机车间耗电发烫
    const active = !!(st.drag || st.panDrag || touchView || st.mouseX != null);
    const minStep = (!st.desktop && !active) ? 42 : 0;
    if (!minStep || !lastDrawAt || now - lastDrawAt >= minStep) {
      if (workshopCats?.isActive?.() && !st.hover?.keyboard) {
        st.hover = null;
        if (tipEl) tipEl.hidden = true;
      }
      lastDrawAt = now;
      draw(t);
      positionTrialOffer();
    }
    if (workshopCats) {
      let cockpit = null;
      if (!cachedRect || now - rectAt > 250 || active) { cachedRect = cv.getBoundingClientRect(); rectAt = now; }
      const rect = cachedRect, carParts = catPartsBuf;
      let partCount = 0;
      const sx = rect.width / W, sy = rect.height / cv.height;
      SA.V.each(veh(), (cell, r, c) => {
        const [x, y] = cellXY(r, c), f = SA.fp(cell.id);
        const left = rect.left + (st.panX + x * st.zoom) * sx;
        const top = rect.top + (viewY() + y * st.zoom) * sy;
        const width = f.w * C * st.zoom * sx, height = f.h * C * st.zoom * sy;
        const part = carParts[partCount] || (carParts[partCount] = {});
        part.id = cell.id; part.left = left; part.top = top; part.right = left + width; part.bottom = top + height;
        part.width = width; part.height = height; partCount++;
        if (SA.isCockpit(cell.id) && !cockpit) cockpit = [left + width / 2, top + height / 2];
      });
      carParts.length = partCount;
      workshopCats.frame(t, cockpit, carParts);
    }
    frame = requestAnimationFrame(loop);
  }

  function mountWorkshopCats() {
    workshopCats?.dispose();
    workshopCats = null;
    const allowed = SA.UI?.catModeOn ? SA.UI.catModeOn() : true;
    if (!allowed || !st.cats || !editorEl?.isConnected || stageWorkbench()) return;
    workshopCats = SA.WorkshopCats?.create(editorEl, st.cats, () =>
      st.first || st.up || !!st.hullInspect || (mobileDrawerMode() && (st.weaponOrderOpen || st.expandMode ||
        !!st.drawer || st.build || st.sel || st.pick || st.press || st.drag || touchPoints.size)) ||
      !!document.querySelector('.guide-focus') || !document.querySelector('#modal')?.hidden, {
      mobile: mobileDrawerMode,
      // 第一指恰好按在路过的猫上时，两指仍能接管蓝图。画布外的双触不改变视图。
      onTouchPair: (first, e) => {
        if (!overCanvas(first.x, first.y) || !overCanvas(e.clientX, e.clientY)) return false;
        touchPoints.set(first.id, { x: first.x, y: first.y });
        touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
        startTouchView();
        return true;
      },
      getCatBeds: () => SA.S.activeCatBedsCount?.() || 0,
      isPartBusy: () => !!(st.press || st.drag || touchBlocked),
      onIntercept: (active) => {
        if (active) {
          if (!st.hover?.keyboard) st.hover = null;
          if (tipEl) tipEl.hidden = true;
          SA.PX.ui?.tipHide?.();
        }
      },
    });
  }
  function syncCats() {
    if (SA.current !== 'garage' || !editorEl?.isConnected || stageWorkbench()) {
      workshopCats?.dispose();
      workshopCats = null;
      return;
    }
    const allowed = SA.UI?.catModeOn ? SA.UI.catModeOn() : true;
    if (!allowed) {
      workshopCats?.dispose();
      workshopCats = null;
      st.cats = null;
      if (st.dock === 'materials') renderDock();
      return;
    }
    if (!st.cats && visitors) {
      const turn = workshopVisit++;
      let guest = (turn - 1) * 2;
      st.cats = residents.map((id, i) => !turn || i === turn % residents.length ? id : visitors[guest++ % visitors.length]);
    }
    if (!workshopCats) mountWorkshopCats();
    if (st.dock === 'materials') renderDock();
  }
  return { open, refresh, syncWallet, focusInv, noteRewards, armorTarget, needsWorkshopLesson, syncCats };
})();
