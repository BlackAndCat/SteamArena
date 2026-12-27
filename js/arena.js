// 出战（界面重建 v3）：不单独跳页——院子暗下来，拉下一块黑板（js/home.js 的 board()），内容画在黑板上：
// 左边粉笔写赛程（战役 / 街头赛 / 终局锦标赛，后两项随战役解锁），中间钉一张对决海报、下面贴缴获便签，
// 右边下注凭单、出战前要处理的事和调速杆。所有「要打的比赛」和「能赚钱的事」都在这块黑板上，选好就走。
window.SA = window.SA || {};

SA.Arena = (() => {
  const h = SA.h, M = SA.MODULES;
  const d = () => SA.S.d;
  const money = (n) => SA.UI.money(n);
  // 赛区页签固定顺序：友谊赛 -> 商业赛 ->（海选赛）-> 荣誉赛 -> 冠军赛（自由赛及特殊比赛入口已停用并注释）。
  const MODES = [
    ['friendly', 'league_friendly'],
    ['commercial', 'league_commercial'],
    ['qualifier', 'league_qualifier'],
    ['elite', 'league_elite'],
    ['camp', 'arena_7ae0219da3ae'],
    // ['free', 'league_free'], // 自由赛入口已注释停用
    ['route', 'route_tab', 'route'],
  ];
  const LEGACY_MODE_MAP = { extra: 'commercial', side: 'friendly', street: 'friendly', tour: 'friendly', free: 'camp' };
  function modes() {
    if (SA.Camp.crownWins() < 3) return [MODES.find(([id]) => id === 'camp')];
    // 打完海选赛出线之前隐藏冠军赛、荣誉赛与自由赛，只开放友谊赛、商业赛与海选赛。
    if (!SA.Camp.qualified()) return MODES.filter(([id]) => ['friendly', 'commercial', 'qualifier'].includes(id));
    // 出线后保留海选页，名单由已打赢的签组成，不再另开复赛入口。
    const open = new Set(['friendly', 'commercial', 'camp']), qualifiers = d().camp.qualifiers;
    if (qualifiers?.draws?.length || qualifiers?.history?.length) open.add('qualifier');
    SA.CAMPAIGN.slice(0, SA.Camp.chapterCount()).forEach((ch, ci) => ch.stages.forEach((stage, si) => {
      if (!stage.unfinished && SA.Camp.available(ci, si) && SA.Camp.category(stage.challenge.number) === 'elite') open.add('elite');
    }));
    // 自由赛入口已注释停用：不再开放自由赛及特殊比赛页签。
    // if (SA.Camp.done()) open.add('free');
    return MODES.filter(([k, , f]) => f === 'route' ? !SA.RELEASE && SA.Route?.start : open.has(k));
  }
  // 上次看的页签记在本机（界面偏好，不进存档），旧版已合并的页签自动映射到新页签。
  // 出征不记在这里：它跟着存档里的玩法（SA.S.isRouteMode）恢复，免得一刷新就把钱包切到出征。
  const loadMode = () => {
    try {
      const raw = localStorage.getItem('steam_arena_board_mode_v1');
      const m = LEGACY_MODE_MAP[raw] || raw;
      return m && m !== 'route' ? m : 'camp';
    } catch (e) { return 'camp'; }
  };
  const saveMode = () => { try { localStorage.setItem('steam_arena_board_mode_v1', st.mode); } catch (e) { /* ignore */ } };
  const st = { mode: loadMode(), pick: {}, bet: null, listOpen: false, betOpen: false };
  /* 自由赛及特殊比赛配置台已注释停用：
  // 自由赛配置台状态：保留本轮已选玩法模式、地形、对手与强度。
  const freeCfg = { specialMode: '', src: 'camp', foe: '5,5', player: '', terrain: '', mt: 0, style: '', aim: '', scene: '', bounds: '1', streetCar: null };
  const FREE_MODE_OPTS = () => [
    ['', SA.Config.text('free_mode_duel')],
    ['flag', SA.Config.text('free_mode_flag')],
    ['bridge', SA.Config.text('free_mode_bridge')],
    ['swarm', SA.Config.text('free_mode_swarm')],
    ['castle', SA.Config.text('free_mode_castle')],
  ];
  const freeModeLabel = (m) => SA.Config.text(m ? 'free_mode_' + m : 'free_mode_duel');
  function freeRigs() {
    return (SA.RULES.friendly?.rigs || []).map(spec => ({
      key: spec.id, name: SA.Config.text('rig_' + spec.id),
      make: () => ({ v: SA.V.showpiece(spec), aim: 0.8, style: spec.style }),
    }));
  }
  function freeSources() {
    const en = SA.I18N?.lang === 'en';
    return [
      ['camp', SA.Config.text('camp_ui_aef74652a522')],
      ['tour', SA.Config.text('camp_ui_481666d112b2')],
      ['side', en ? 'Side & Special Rigs' : '花园 / 深海 / 重装'],
      ['rigs', SA.Config.text('rig_source')],
      ['mine', SA.Config.text('camp_ui_77209467c816')],
      ['street', SA.Config.text('camp_ui_61da76cd5798')],
    ];
  }
  function freeFoeList(src) {
    if (src === 'rigs') return freeRigs();
    if (src === 'camp') return SA.CAMPAIGN.flatMap((ch, ci) => ch.stages.flatMap((o, si) => o.unfinished ? [] : [{
      key: `${ci},${si}`, name: `${ch.name.split(' · ')[0]} · ${SA.Camp.stage(ci, si)?.name || o.name}${o.boss ? '【Boss】' : ''}`,
      make: () => { const sg = SA.Camp.stage(ci, si); return { v: SA.V.clone(sg.vehicle), aim: sg.aim, style: sg.style, tactic: sg.challenge?.tactic, terrain: sg.terrain, boss: sg.boss, statMultipliers: sg.statMultipliers }; },
    }]));
    if (src === 'tour') return (SA.OPPONENTS || []).map((_, i) => ({
      key: String(i), name: SA.Config.text('state_f98b29d88349', `${i + 1}`, SA.S.tourFoe(i).name),
      make: () => { const op = SA.S.opponent(i); return { v: SA.V.clone(op.vehicle), aim: op.aim, style: op.style, tactic: op.tactic, hpMul: op.hpMul, terrain: op.terrain, boss: i === SA.OPPONENTS.length - 1 }; },
    }));
    if (src === 'side') return (SA.SIDE_LINES || []).flatMap(line => (line.episodes || []).map(ep => ({
      key: ep.id, name: `${line.name} · ${ep.name}`,
      make: () => ({ v: SA.Side.vehicle(ep), aim: ep.aim ?? 0.75, style: ep.style, tactic: ep.tactic, terrain: ep.terrain || 'flat', boss: !!ep.boss }),
    })));
    if (src === 'mine') return (SA.Blueprints?.mine?.() || []).map((b, i) => ({
      key: String(i), name: b.name,
      make: () => ({ v: SA.V.fromLayout(b.name, b), aim: 0.8 }),
    })).filter(f => !SA.V.hasParkedParts(f.make().v));
    return [{
      key: 'rand', name: SA.Config.text('camp_ui_52f8d5a7fc8e'),
      make: () => {
        if (!freeCfg.streetCar) {
          let v = null;
          for (let k = 0; k < SA.RULES.street.trialAttempts && !v; k++) v = SA.Street.build(SA.Config.text('camp_ui_77d99f34e0ae'), Math.random() < SA.RULES.street.trialBigChance);
          freeCfg.streetCar = v;
        }
        return { v: SA.V.clone(freeCfg.streetCar), aim: SA.RULES.street.trialAim };
      },
    }];
  }
  function buildFreeCustom() {
    const D = d(), rigs = freeRigs(), list = freeFoeList(freeCfg.src);
    if (!list.some(f => f.key === freeCfg.foe)) freeCfg.foe = (list[0] || {}).key || '';
    const f = list.find(x => x.key === freeCfg.foe);
    const raw = f?.make?.() || { v: SA.V.clone(SA.Camp.stage(5, 5).vehicle), aim: 0.8 };
    const v = SA.V.clone(raw.v);
    let hpMul = raw.hpMul || 1;
    if (+freeCfg.mt) { SA.Camp.prepareTrialVehicle(v, +freeCfg.mt); hpMul = 1; }
    const player = rigs.find(x => x.key === freeCfg.player)?.make().v || SA.V.repairedCopy(D.vehicle);
    const themes = { swarm: 'snow', castle: 'highland', flag: 'dual_highland', bridge: 'bridge' };
    const terrain = freeCfg.terrain || (freeCfg.specialMode ? themes[freeCfg.specialMode] : (raw.terrain || 'flat'));
    const style = freeCfg.style ? (freeCfg.style === 'roam' ? null : freeCfg.style) : raw.style;
    const aim = freeCfg.aim ? +freeCfg.aim : (raw.aim ?? 0.8);
    const foeName = (f?.name || v.name || '').replace(/^.* · /, '').replace('【Boss】', '');
    const fieldRules = freeCfg.player || freeCfg.src === 'rigs' ? SA.RULES.friendly : null;
    const start = () => {
      if (!SA.V.stats(player).canDeploy) return false;
      return SA.Battle.start({
        mode: 'friendly', freeArena: true, freeKey: 'custom',
        specialMode: freeCfg.specialMode || undefined,
        swarmCount: freeCfg.specialMode === 'swarm' ? 4 : undefined,
        allyCount: freeCfg.specialMode === 'castle' ? 3 : freeCfg.specialMode === 'flag' ? 2 : undefined,
        enemyCount: freeCfg.specialMode === 'flag' ? 2 : undefined,
        sandboxVehicle: SA.V.clone(player), enemyVehicle: SA.V.clone(v), enemyName: foeName,
        aim, style, tactic: freeCfg.style ? undefined : raw.tactic,
        terrain: freeCfg.terrain || (freeCfg.specialMode ? undefined : (raw.terrain || 'flat')),
        boss: !!raw.boss || freeCfg.specialMode === 'castle',
        statMultipliers: freeCfg.specialMode === 'castle' ? undefined : raw.statMultipliers,
        hpMul, scene: freeCfg.scene || undefined,
        frontGap: fieldRules?.frontGap,
        bounds: freeCfg.bounds ? fieldRules?.bounds || { left: 0, right: 1280 } : undefined,
      });
    };
    return { player, v, hpMul, foeName, aim, style, terrain, boss: !!raw.boss, list, rigs, start };
  }
  */
  const mobileArena = () => typeof matchMedia === 'function' && (matchMedia('(max-width: 800px)').matches || (matchMedia('(pointer: coarse)').matches && innerWidth <= 960));
  let root = null;
  // 每次拉下黑板只抽一次。切换签位、修车和重绘都保留这句话。
  let remaining = [], mutterKey;
  function drawMutter() {
    if (!remaining.length) remaining = Object.keys(SA.Config.get('ui').messages).filter(k => k.startsWith('arena_mutter_'));
    // 新一轮的第一条也避开上一轮末尾。文案抽取不占用对战随机序列。
    const choices = remaining.length > 1 ? remaining.filter(k => k !== mutterKey) : remaining;
    const index = Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * choices.length);
    mutterKey = choices[index];
    remaining.splice(remaining.indexOf(mutterKey), 1);
  }
  function driverThought() {
    const face = SA.Coal.draw(SA.Coal.pilotOf(d().vehicle), { size: 'scene', look: 1 });
    return h('aside', { class: 'driver-mutter' }, face,
      h('span', { class: 'px-sk px-sk-paper' }, SA.Config.text(mutterKey)));
  }

  // 用户选择的玩法影响车间钱包，只有切换时落盘，重绘和再次打开不重复保存。
  function selectPlayMode(mode) {
    const next = mode === 'route' ? 'route' : 'campaign';
    if (d().playMode === next) return;
    SA.S.setPlayMode(next);
    SA.S.save();
  }

  // quiet：战后结算会接着弹窗，先不弹章节开场
  function open(mode, quiet) {
    const welcome = SA.Camp.crownWins() === 3 && !SA.Camp.qualified() && !d().camp.leagueIntro;
    if (welcome) st.mode = 'commercial';
    else if (mode) st.mode = LEGACY_MODE_MAP[mode] || mode;
    // 跳过教程后第一次从车间出战定位到首签。抽签后照常保留玩家自己选择的页签。
    else if (d().opening?.skipped && !d().camp.qualifiers && SA.Camp.crownWins() === 3) st.mode = 'qualifier';
    else if (SA.S.isRouteMode()) st.mode = 'route';
    if (!modes().some(([k]) => k === st.mode)) st.mode = modes()[0]?.[0] || 'camp';
    // 当前玩法保留到车间、返院和重载，普通战役页签恢复金币经济。
    selectPlayMode(st.mode);
    SA.BattleAudio?.prepare?.(d().vehicle);
    // 结算、继续存档等显式切换时重新定位。单纯回车间整备则保留选中的对手，
    // 避免刚接到新比赛，回来却被同组更早的未胜场次替换。
    if (mode || SA.current !== 'garage') st.pick = {};
    carPrints.clear();
    root = SA.Home.board({ instant: !!quiet });   // 院子里拉下黑板，返回黑板上的内容容器
    if (!quiet) SA.WarAudio?.ui('board', 1);
    // 标题淡出期间旧按钮仍在文档里。只释放已退出的焦点，避免吞掉黑板上的第一次回车。
    if (document.activeElement?.matches?.('.title.out .title-go')) document.activeElement.blur();
    render();
    // 战报在黑板上方，等玩家真正打开比赛页再播，读档不重复。
    if (welcome && !quiet) {
      d().camp.leagueIntro = true;
      SA.Audio?.menuCue?.('cue.league');
      SA.S.save();
      SA.Story.talk([{ text: SA.Config.text('league_birthday') }], { cls: 'vn-hint' });
    } else if (!quiet) SA.Camp.introIfNew();
    if (SA.Guide && SA.Guide.arena) SA.Guide.arena();
  }
  function unmount() {
    if (SA.Guide && SA.Guide.clear) SA.Guide.clear();
    root = null;
    carPrints.clear();
  }
  // 回车 = 推杆出战（和点「出战 →」一样，杆自己推到底）
  document.addEventListener('keydown', (e) => {
    const modal = document.querySelector('#modal');
    if (e.key !== 'Enter' || e.defaultPrevented || e.repeat || document.querySelector('.vn') || SA.current !== 'arena' || !root || !root.isConnected || (modal && !modal.hidden)) return;
    if (e.target.closest && e.target.closest('input, textarea, select, button, .vn, #sa-text-manager')) return;
    const thr = root.querySelector('.ar-go .px-thr');
    if (thr && thr.pull) { e.preventDefault(); thr.pull('r'); }
  });

  // 这一场赢了能拿到的唯一件；claimed = 这个存档已经拿过。
  function rewardsOf(e) {
    if (!e) return [];
    let raw = [];
    if (e.number && String(e.key).includes(',')) { const [ci, si] = String(e.key).split(',').map(Number); raw = (SA.CAMPAIGN[ci] && SA.CAMPAIGN[ci].stages[si]?.uniqueLoot) || []; }
    if (e.line || e.subGroup === 'side') raw = SA.Side.find(e.key)?.ep.uniqueLoot || [];
    // 唯一腿型按变体身份记账和起名（「步行履带」而不是「钢四足底盘」）
    return raw.map(r => {
      const leg = r.key ? (SA.LEG_VARIANTS || []).find(x => x.key === r.key) : null;
      return { id: r.id, mt: (leg && leg.mt) || r.mt || 1, name: leg ? leg.name : null, claimed: SA.S.hasUnique(r.key || r.id) };
    });
  }
  // 首胜物品直接使用规则层返回的完整数组，保留唯一件名称和数量，不遗漏同关多件奖励。
  const giftsOf = (e) => e.gifts || (e.gift ? [e.gift] : []);
  const giftName = (r) => (r.key && SA.uniqueByKey(r.key)?.name) || M[r.id]?.name || r.id;
  // 黑板只预告主奖。同款件数用乘号，其他品种另计，避免把“还有两种”读成又送两件主奖。
  function giftPreview(items) {
    const first = items[0], name = giftName(first) + (first.count > 1 ? ' ×' + first.count : '');
    return items.length > 1 ? SA.Config.text('arena_first_win_more', name, items.length - 1) : SA.Config.text('arena_first_win', name);
  }
  const challengeMode = () => ['camp', 'qualifier', 'elite', 'commercial', 'friendly' /* , 'free' */].includes(st.mode);
  // 桌面挑战页统一采用精简目录与预览，教学锁定由 Guide 另外控制。
  const desktopChallenge = () => challengeMode() && typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
  // ---------- 页面（界面重建 v3）：左黑板赛程 · 中对决海报 · 右对手档案 + 下注凭单 + 调速杆 ----------
  function render() {
    if (!root || !root.isConnected) return;
    const D = d(), UI = SA.PX.ui;
    root.innerHTML = '';
    root.classList.toggle('challenge-board', challengeMode());
    root.classList.toggle('tour-board', st.mode === 'tour');
    root.classList.toggle('challenge-desktop', desktopChallenge());
    root.classList.toggle('author-preview', !SA.RELEASE);
    // 页签装在木框外侧，独立于内部的名单和窄屏滚动区。出征页也共用同一条侧栏。
    const frame = root.closest('.yard-board'), tabs = tabsEl();
    frame.querySelector('.ch-tabs')?.remove();
    frame.classList.toggle('has-league', !!tabs);
    root.classList.toggle('league-board', !!tabs);
    root.classList.toggle('commercial-board', st.mode === 'commercial');
    const isMob = mobileArena();
    root.classList.toggle('mobile-arena', isMob);
    root.classList.toggle('mobile-list-open', isMob && !!st.listOpen);
    frame.classList.toggle('mobile-arena-frame', isMob);
    if (tabs) frame.append(tabs);
    if (st.mode === 'route') { root.classList.remove('friendly-board', 'friendly-with-list'); renderRoute(); focusRow(); return; }
    if (st.pick.camp == null) st.pick.camp = `${SA.Camp.chIndex()},${Math.min(D.camp.st, SA.CAMPAIGN[SA.Camp.chIndex()].stages.length - 1)}`;
    const list = SA.S.arenaEntries(st.mode);
    const pickKey = st.pick[st.mode];
    // 手选优先。首次打开分组时先找本轮已开放的邀请，直冲晋级或读档后仍与战报一致。
    // 早先跳过的赛程保留原次序；本轮已经打完，就从最早漏掉的对手补起。
    const lastWin = SA.RULES.league.camp[SA.Camp.crownWins() - 1] || 0;
    const cur = list.find(x => x.key === pickKey) || list.find(x => x.next && x.number > lastWin)
      || list.find(x => x.next) || list.find(x => !x.lock) || list[0] || null;
    if (cur) st.pick[st.mode] = cur.key;
    /* 自由赛配置台已注释停用：
    if (st.mode === 'free' && cur?.freeCustom) {
      const cfg = buildFreeCustom();
      cur.player = cfg.player; cur.v = cfg.v; cur.terrain = cfg.terrain;
      cur.rating = SA.V.stats(cfg.hpMul > 1 ? SA.V.battleCopy(cfg.v, cfg.hpMul, true) : cfg.v).rating;
      cur.start = cfg.start;
      cur._freeCfg = cfg;
    }
    */
    const pureFriendly = st.mode === 'friendly';
    root.classList.toggle('friendly-board', pureFriendly);
    // root.classList.toggle('free-board', st.mode === 'free'); // 自由赛已注释停用
    root.classList.remove('friendly-with-list', 'tour-board');
    // 只预载已选场次的交火声，真正进场后才开启配乐。
    if (!SA.RELEASE && cur?.number)
      SA.BattleAudio?.prepareCampaign?.(D.vehicle, cur.v, SA.Scenes.pick({ mode: 'campaign', storyKey: cur.key }));
    else if (cur?.v) SA.BattleAudio?.prepareWar?.(cur.player || D.vehicle, cur.v);
    const s = SA.V.stats(cur?.player || D.vehicle);
    if (pureFriendly && cur) {
      root.append(garageSign(), h('section', { class: 'blind-draw' },
        h('strong', {}, cur.name), h('b', { 'aria-hidden': 'true' }, '?')),
        h('section', { class: 'ar-side' }, side(cur, s)));
      focusRow();
      return;
    }
    root.append(
      h('section', { class: 'ar-chalk' }, board(list, cur)),
      h('section', { class: 'ar-mid' },
        h('div', { class: 'ar-poster px-sk px-sk-paperOld px-drop' }, UI.img(SA.PX.pin(), 2, 'position:absolute;left:50%;top:-16px;margin-left:-8px;z-index:2'), poster(cur, s)),
        h('div', { class: 'ar-notes' }, leagueProgress(list), notes(cur))),
      h('section', { class: 'ar-side' }, side(cur, s)));
    // 只移动赛程列表本身，切到末关时不会把整个黑板或拉杆一并卷出屏幕。
    focusRow();
  }
  window.addEventListener('resize', () => {
    if (!root?.isConnected) return;
    focusRow();
  });
  // 只提示被截住的那一端，选中对手、缩放窗口和直接滚动都使用当前的可见范围。
  function fadeEdges(box) {
    box.classList.toggle('more-above', box.scrollTop > 1);
    box.classList.toggle('more-below', box.scrollHeight - box.clientHeight - box.scrollTop > 1);
  }
  function focusRow() {
    // 仅滚动侧栏本身，保持当前比赛页签可见。
    const tab = root.closest('.yard-board').querySelector('.ch-tabs .on');
    if (tab && tab.offsetTop + tab.offsetHeight > tab.parentNode.clientHeight)
      tab.parentNode.scrollTop = tab.offsetTop + tab.offsetHeight - tab.parentNode.clientHeight;
    const row = root.querySelector('.ch-row.on');
    if (row) {
      const box = row.parentNode;
      box.scrollTop = row.offsetTop - box.offsetTop - (box.clientHeight - row.offsetHeight) / 2;
    }
    for (const box of [tab?.parentNode, row?.parentNode]) if (box) {
      box.onscroll = () => fadeEdges(box);
      fadeEdges(box);
    }
  }

  // ---------- 左：黑板（打过的划掉，要打的圈起来，选中的框起来；底下粉笔画场地）----------
  // 图标逐点落在整数网格。金冠保留三枚冠珠，压印币的深色轮廓在选中签上也能辨认。
  function badge(rows) {
    const x = SA.PX, sprite = x.C(rows[0].length, rows.length);
    const ink = { '#': '#48270f', o: '#9b5619', g: '#eda527', l: '#ffd956', w: '#fff5b8', r: '#ae3022',
      W: '#fffdf4', b: '#b8d4dc', B: '#63859a', n: '#243345', v: '#8ad555', V: '#376a31' };
    rows.forEach((line, y) => [...line].forEach((key, i) => { if (ink[key]) sprite.p(i, y, ink[key]); }));
    return x.ui.img(sprite.c, 2);
  }
  function crown() {
    return badge([
      '.........##.........', '........#wl#........', '........#gg#........', '.##.....#ll#.....##.',
      '#wl#...#lwgl#...#wl#', '#gg##..#lggg#..##gg#', '.#wll##wggggg##llg#.', '.#glwwwggllgggllgo#.',
      '..#glggglrrlggggo#..', '..#glggglrrlggggo#..', '..#olggggllgggggo#..', '...#oooooooooooo#...',
      '...#wwlllllllllg#...', '...#lggggggggggo#...', '...##############...'
    ]);
  }
  // 白鸽衔枝。深色描边让浅色羽翼在金色选中签上仍看得清。
  function dove() {
    return badge([
      '.....nn.......n.......', '....nWWn.....nWn......', '....nWWWn...nWWn......',
      '..nnnWWWWn.nWWbn......', '..nWWWWWWWnbWbbn......', '...nWbWWWWWnbbn..nnn..',
      '..nWWWbWWWWWnn..nWWWn.', '...nWbbWWWWWWnnnWWnWn.', '....nnnbWWWWWWWWWbWWgg',
      '......nnbbWWWWWWWWWnV.', '..nnnnWWWWWWWWWWWWbnVv', '.nWWWbbWWWWWWWWbbbn.Vv',
      'nWWbbWWbnnnbbbbbnn.vV.', '.nnnWWbn...nnnnn..vvV.', '...nWbn............Vvv',
      '....nn............V..v'
    ]);
  }
  // 荣誉赛勋章：绯红缎带配金星圆章。
  function honorMedal() {
    return badge([
      '....##....##....', '...#rr#..#rr#...', '...#rr####rr#...', '....#rrrrrr#....',
      '.....######.....', '...##wllllg##...', '..#wlgggggggo#..', '.#wlgllwwllggo#.',
      '.#lgglwwwwlggo#.', '.#lggllwwllggo#.', '..#lggggggggo#..', '...##gggggo##...',
      '.....######.....'
    ]);
  }
  /* 自由赛徽章已注释停用：
  // 自由赛徽章：黄铜罗盘星章。
  function freeCompass() {
    return badge([
      '......####......', '....##wllg##....', '...#wlgggggo#...', '..#lggl##lggo#..',
      '.#lgg#bWWb#ggo#.', '.#lgg#WllW#ggo#.', '#wlg#bWwwWb#ggo#', '#llg#WwwwwW#ggo#',
      '#llg#bWllWb#ggo#', '#lgg#bWbbWb#ggo#', '.#lgg#bbbb#ggo#.', '.#lggo####gggo#.',
      '..#oggggggggo#..', '...#oggggggo#...', '....##oooo##....', '......####......'
    ]);
  }
  */
  // 侧签和奖章都只切换赛程与选中的对手，不在这里触发战斗。
  function showPage(mode) {
    st.mode = mode;
    st.listOpen = false;
    st.betOpen = false;
    saveMode();
    selectPlayMode(mode);
    render();
  }
  function tabsEl() {
    const ms = modes();
    if (ms.length < 2) return null;
    return h('div', { class: 'ch-tabs' }, ms.map(([k, n]) => h('button', {
      class: `ch-tab tab-${k} ${st.mode === k ? 'on' : ''}`, 'aria-pressed': String(st.mode === k),
      onclick: () => showPage(k),
    }, k === 'camp' ? crown() : k === 'commercial' ? prizeCoin() : k === 'elite' ? honorMedal() : k === 'friendly' ? dove() /* : k === 'free' ? freeCompass() */ : null,
    h('span', {}, SA.Config.text(n)))));
  }
  function board(list, cur) {
    const UI = SA.PX.ui, X = SA.PX;
    const line = (e) => {
      const simple = desktopChallenge();
      const round = st.mode === 'camp' && e.rank > 3 ? SA.Config.text('league_round_' + e.rank)
        : e.line ? SA.Side.find(e.key)?.line.name
        : e.subGroup === 'tour' ? SA.UI.tourRound(e.tourRound) : '';
      const name = e.subGroup === 'street' ? e.title : [round, e.name].filter(Boolean).join(' · ');
      const done = e.commercialTier == null && (e.replay || (e.tag && e.tag[0] === 'ok')), next = e.next || (e.tag && e.tag[0] === 'next');
      const marker = simple ? (cur?.key === e.key ? '→' : '') : (done ? '✓' : '');
      const w = Math.round(([...name].length * 18 + 8) / 2);
      return h('button', { class: `ch-row ${challengeMode() ? 'challenge-row' : ''} ${simple && done ? 'completed' : ''} ${cur && cur.key === e.key ? 'on' : ''} ${e.lock && !done ? 'lock' : ''}`, 'data-page-key': `arena:${st.mode}:${e.key}`, onclick: () => { st.pick[st.mode] = e.key; st.listOpen = false; st.betOpen = false; render(); } },
        h('span', { class: 'ck' }, marker),
        h('span', { class: 'nm' }, name, done && !challengeMode() ? UI.img(X.chalkLine(w), 2, 'position:absolute;left:-4px;top:11px') : null,
          next && !challengeMode() ? UI.img(X.ellipse(w + 10, 17, SA.PAL.fire[3], 0.06), 2, 'position:absolute;left:-14px;top:-4px') : null),
        simple ? h('span', { class: 'challenge-check', 'aria-hidden': 'true' }, done ? '✓' : '') : null,
        challengeMode() ? h('span', { class: 'challenge-detail' },
          e.prize ? h('span', { class: 'challenge-gifts' }, SA.Config.text('arena_f7bb3f29fe85'), money(e.prize)) : null,
          !done && giftsOf(e).length ? h('span', {}, giftPreview(giftsOf(e))) : null
          /* 自由赛标签已注释停用：
          , e.freeCustom ? h('span', { class: 'free-row-tag' }, SA.Config.text('free_custom_sub')) : null,
          e.freePreset ? h('span', { class: 'free-row-tag' },
            `${freeModeLabel(e.specialMode)} · ${SA.TERRAINS[e.terrain]?.name || e.terrain}`) : null
          */
        ) : null,
        !challengeMode() ? h('span', { class: 'who' }, e.boss || (e.tag && e.tag[1] === 'Boss') ? 'Boss' : (e.pilot || '').split(' ').pop()) : null,
        !challengeMode() && rewardsOf(e).filter(x => !x.claimed).length ? h('span', { class: 'uq', title: SA.Config.text("arena_c99992c3e6ed") }, '★') : null);
    };
    const offerRow = (e) => {
      const selected = e.key === cur?.key;
      const art = carArt(e.v, e.met, 'offer-' + e.rank);
      const shownName = e.met ? e.name : '???';
      return h('button', { class: 'ch-row offer-row' + (selected ? ' on' : ''),
        'aria-pressed': String(selected), 'data-page-key': 'arena:commercial:' + e.rank,
        onclick: () => { st.pick.commercial = e.key; st.listOpen = false; st.betOpen = false; render(); } },
        h('span', { class: 'offer-tier' }, SA.Config.text('league_tier_' + e.rank), h('span', {}, shownName)),
        h('span', { class: 'offer-car' }, UI.img(art, 1)),
        h('span', { class: 'offer-pay', 'aria-label': SA.Config.text('arena_f7bb3f29fe85') + money(e.prize) },
          prizeCoin(), '+' + money(e.prize)));
    };
    const rows = [];
    if (st.mode === 'commercial') {
      for (const e of list) rows.push(offerRow(e));
    /* 自由赛分组已注释停用：
    } else if (st.mode === 'free') {
      let lastGroup = null;
      for (const e of list) {
        if (e.subGroup && e.subGroup !== lastGroup) {
          lastGroup = e.subGroup;
          rows.push(h('div', { class: 'arena-group-hd' }, SA.Config.text('free_group_' + e.subGroup)));
        }
        rows.push(line(e));
      }
    */
    } else {
      for (const e of list) rows.push(line(e));
    }
    const foot = null;
    // 黑板左下角钉一块朝左的木路牌：直接回车间改车（和右下角的出战拉杆左右对着）
    const heading = st.mode === 'camp' && cur?.rank <= 3 ? 'league_round_1' : MODES.find(([k]) => k === st.mode)[1];
    return [!root.classList.contains('league-board') && desktopChallenge() ? h('div', { class: 'ar-challenge-title' }, SA.Config.text(heading)) : null,
      st.mode === 'camp' && SA.Camp.done() ? h('div', { class: 'challenge-complete-wrap' },
        h('div', { class: 'challenge-complete', role: 'status' }, SA.Config.text('arena_challenge_complete')),
        SA.VictoryFinale ? h('button', { type: 'button', class: 'vf-replay-pill', onclick: () => SA.VictoryFinale.play() },
          SA.I18N?.lang === 'en' ? '🏆 Replay Finale' : '🏆 重温夺冠庆典') : null) : null,
      mobileArena() && st.mode !== 'commercial' && list.length > 1 ? h('button', {
        type: 'button',
        class: 'm-opp-toggle' + (st.listOpen ? ' open' : ''),
        onclick: () => { st.listOpen = !st.listOpen; render(); }
      },
        h('span', { class: 'm-opp-cur' }, cur?.name || SA.Config.text(heading)),
        h('span', { class: 'm-opp-btn' }, st.listOpen
          ? (SA.I18N?.lang === 'en' ? 'Hide ▴' : '收起 ▴')
          : (SA.I18N?.lang === 'en' ? `Matches (${list.length}) ▾` : `切换对手 (${list.length}) ▾`))) : null,
      h('div', { class: 'ch-list ar-challenge-list' }, rows), foot, garageSign()];
  }
  const garageSign = () => (SA.Camp.has('garage') ? h('div', { class: 'ar-garage' },
    SA.PX.ui.sign(SA.Config.text('home_98d39d5eed3f'), -1, 72, { onclick: () => SA.nav('garage'), title: SA.Config.text('arena_back_garage'), seed: 11 })) : null);

  // ---------- 出征页签（docs/expedition-plan.md V1）：左黑板列路线 · 中间海报画路线剖面 + 便签 · 右边装车单和出发拉杆 ----------
  // 路线定义读 SA.Route（js/route.js，astra）：get(id) 或 list() 的条目；字段按计划 §8.1（len / hills / mud / props / pickups / encounters / end）
  const routeOf = (id) => (SA.Route.get ? SA.Route.get(id) : null) || (SA.Route.list() || []).find(r => r.id === id) || null;
  const routeEnd = (r) => (r && r.end != null ? (r.end.x != null ? r.end.x : r.end) : (r && r.len) || 0);
  const meters = (px) => Math.round(px * 1.5 / 24);   // 一格 24px ≈ 1.5 m
  function renderRoute() {
    const D = d(), s = SA.V.stats(D.vehicle), routes = SA.Route.list() || [];
    if (!routes.some(r => r.id === st.pick.route)) st.pick.route = routes[0] ? routes[0].id : null;
    const r = st.pick.route ? routeOf(st.pick.route) : null;
    root.append(
      h('section', { class: 'ar-chalk', 'data-page-key': 'route-chalk' }, routeBoard(routes, r)),
      h('section', { class: 'ar-mid', 'data-page-key': 'route-mid' },
        h('div', { class: 'ar-poster px-sk px-sk-paperOld px-drop' }, SA.PX.ui.img(SA.PX.pin(), 2, 'position:absolute;left:50%;top:-16px;margin-left:-8px;z-index:2'), routePoster(r, s)),
        h('div', { class: 'ar-notes' }, routeNotes(r))),
      h('section', { class: 'ar-side', 'data-page-key': 'route-side' }, routeSide(r, s)));
  }
  function routeBoard(routes, cur) {
    const UI = SA.PX.ui, X = SA.PX;
    const rows = routes.map(r => {
      const done = !!r.cleared, name = r.name || r.id, w = Math.round(([...name].length * 18 + 8) / 2);
      return h('button', { class: `ch-row ${cur && cur.id === r.id ? 'on' : ''}`, 'data-page-key': `arena:route:${r.id}`, onclick: () => { st.pick.route = r.id; render(); } },
        h('span', { class: 'ck' }, done ? '✓' : ''),
        h('span', { class: 'nm' }, name, !done ? UI.img(X.ellipse(w + 10, 17, SA.PAL.fire[3], 0.06), 2, 'position:absolute;left:-14px;top:-4px') : null),
        h('span', { class: 'who' }, SA.Route.best && SA.Route.best(r.id) ? `${meters(SA.Route.best(r.id))} m` : ''));   // 这条路线走到过的最远处
    });
    return [h('div', { class: 'ch-list' }, rows), garageSign()];
  }
  // 路线剖面（海报上用墨线画，原生像素、放大 2 倍）：地面线、土坡鼓包、泥地点点、木箱方块、路障叉、遭遇红圈、难民小人、遗迹齿轮、终点小旗
  function routeSketch(r, W = 236) {
    const X = SA.PX, INK = X.INK, RED = X.RED, k = X.C(W, 64), len = Math.max(1, routeEnd(r) || r.len || 1), G = 48;
    const sx = (x) => Math.round(x / len * (W - 14)) + 4;
    // 起伏路线按 profile 控制点线性插值（缩 9 倍），否则按土坡
    const prof = (x) => { const P = r.profile; let i = 1; while (i < P.length - 1 && P[i][0] < x) i++; const a = P[i - 1], b = P[i], k = Math.max(0, Math.min(1, (x - a[0]) / Math.max(1, b[0] - a[0]))); return a[1] + (b[1] - a[1]) * k; };
    const yAt = (x) => { if (r.profile && r.profile.length > 1) return G - Math.round(prof(x) / 9); let y = 0; for (const hl of r.hills || []) { const d0 = Math.abs(x - hl.x); if (d0 < hl.w / 2) y = Math.max(y, hl.h * 0.5 * (1 + Math.cos(Math.PI * d0 / (hl.w / 2)))); } return G - Math.round(y / 4); };
    for (let px = 0; px < W - 6; px++) { const x = (px - 4) / (W - 14) * len; if (X.hash(px, 3, 7) > 0.08) k.p(px, yAt(x), INK); }
    for (const [a, b] of r.mud || []) for (let px = sx(a); px < sx(b); px += 3) k.p(px, G + 2, '#7a6a3a');
    const at = (o) => (o.x != null ? o.x : (o.x0 + o.x1) / 2);
    for (const p of r.props || []) {
      const x = sx(at(p)), y = yAt(at(p));
      if (p.kind === 'barricade') { X.line(k, x - 3, y - 7, x + 3, y - 1, INK); X.line(k, x + 3, y - 7, x - 3, y - 1, INK); }
      else if (p.kind === 'ruinDoor') { k.r(x - 4, y - 10, 2, 10, INK); k.r(x + 3, y - 10, 2, 10, INK); k.r(x - 4, y - 11, 9, 1, INK); }
      else { k.r(x - 2, y - 4, 5, 1, INK); k.r(x - 2, y - 4, 1, 4, INK); k.r(x + 2, y - 4, 1, 4, INK); }
    }
    for (const p of r.pickups || []) {
      const x = sx(at(p)), y = yAt(at(p));
      if (p.kind === 'refugee') { k.r(x - 2, y - 6, 2, 2, INK); k.r(x + 1, y - 5, 2, 2, INK); k.r(x - 3, y - 4, 7, 3, INK); }
      else if (p.kind === 'relic') { k.g.drawImage(X.gear(4, 6, X.RAMP.brass, 0), x - 4, y - 12); }
      else if (p.kind === 'coal') { k.r(x - 2, y - 2, 4, 2, '#323844'); }
      else if (p.kind === 'water') { k.r(x, y - 9, 1, 9, INK); k.r(x - 2, y - 11, 5, 3, '#1f7a86'); }
    }
    for (const e of r.encounters || []) { const x = sx(e.at), y = yAt(e.at) - 18; k.g.drawImage(X.ellipse(15, 13, RED, 0), x - 7, y - 6); X.line(k, x - 3, y - 2, x + 3, y + 2, RED); X.line(k, x + 3, y - 2, x - 3, y + 2, RED); }
    const ex = sx(routeEnd(r)), ey = yAt(routeEnd(r)); k.r(ex, ey - 16, 1, 16, INK); k.r(ex + 1, ey - 16, 7, 4, RED);
    return k.c;
  }
  function routePoster(r, s) {
    const D = d(), UI = SA.PX.ui, X = SA.PX;
    if (!r) return h('p', {}, SA.Config.text('arena_7bd3bb3555fd'));
    return [
      h('div', { class: 'ar-kick' }, SA.Config.text('route_where')),
      h('div', { class: 'ar-title' }, UI.img(X.brush(r.name || r.id, 22, X.INK, '#b59c6c', 3), 2)),
      h('div', { class: 'ar-route' }, UI.img(routeSketch(r), 2)),
      h('div', { class: 'ar-cars' }, engraved(D.vehicle, false)),
      h('div', { class: 'ar-prize' }, SA.Config.text('route_len', meters(routeEnd(r)))),
    ];
  }
  function routeNotes(r) {
    if (!r) return [];
    const UI = SA.PX.ui, X = SA.PX;
    const note = (title, ...body) => h('div', { class: 'ar-stick px-sk px-sk-note px-drop' }, UI.img(X.tape(24), 2, 'position:absolute;left:50%;top:-14px;margin-left:-24px'), h('div', { class: 'nt' }, title), ...body);
    const line = (key) => h('div', { class: 'nb' }, SA.Config.text(key));
    const terr = [r.profile ? 'route_terrain_profile' : null, (r.mobs || []).length ? 'route_terrain_mobs' : null, (r.mud || []).length ? 'route_terrain_mud' : null, (r.hills || []).length ? 'route_terrain_hills' : null, (r.props || []).length ? 'route_terrain_crates' : null].filter(Boolean);
    const count = (kind) => (r.pickups || []).filter(p => p.kind === kind).length;
    return [
      terr.length ? note(SA.Config.text('route_note_terrain'), ...terr.map(line)) : null,
      note(SA.Config.text('route_note_find'), h('div', { class: 'nb' }, SA.Config.text('route_find', (r.encounters || []).length, count('refugee'), count('relic')))),
      note(SA.Config.text('route_note_home'), line('route_home_short')),
    ];
  }
  function routeSide(r, s) {
    const D = d(), UI = SA.PX.ui;
    if (!r) return [];
    let chassis = '';
    SA.V.each(D.vehicle, (cell) => { if (!chassis && M[cell.id] && M[cell.id].layer === 'chassis') chassis = M[cell.id].name; });
    const field = (k, ...v) => h('div', { class: 'f' }, h('span', { class: 'k' }, k), h('span', {}, ...v));
    const cap = SA.Route.capacity ? SA.Route.capacity(D.vehicle) : null;   // R2：货位 / 煤量（astra 提供后自动显示）
    const card = h('div', { class: 'ar-dossier px-sk px-sk-kraft px-drop' }, UI.sk('paper', [
      h('div', { class: 'ar-dt' }, h('span', { class: 'px-h2' }, SA.Config.text('route_load_title'))),
      field(SA.Config.text('arena_58045ad11948'), D.vehicle.name), chassis ? field(SA.Config.text('arena_d55ac43b9ae9'), chassis) : null,
      field(SA.Config.text('arena_0e14d148b46b'), SA.kmh(s.topSpeed)),
      cap && cap.cargo != null ? h('div', { class: 'px-small' }, SA.Config.text('route_load_cargo', cap.cargo)) : null]));
    // 按当前实际选中的路线预热；同输入复用已有任务，不改变黑板或拉杆的画面。
    SA.Route.preload(r.id);
    const why = !s.canDeploy ? SA.Config.text('arena_ea58e9813630') : null;
    const go = () => {
      if (why) { SA.UI.toast(why); return; }
      document.querySelector('#modal').hidden = true;
      // 离页、重绘、换页签或换路线会取消等待中的出发，异步失败沿既有提示路径呈现。
      SA.Route.startWhenReady(r.id, { isCurrent: () => SA.current === 'arena' && st.mode === 'route'
        && st.pick.route === r.id && card.isConnected }).catch(error => SA.UI.toast(error.message));
    };
    return [
      card,
      ...readiness(s),
      h('div', { class: 'ar-go' }, UI.throttle({ title: why || `${SA.Config.text('route_tab')} · ${r.name || r.id}`,
        left: null,
        right: { label: SA.Config.text('route_go'), go, disabled: why } }),
        why ? h('div', { class: 'px-cap' }, why) : null),
    ];
  }
  // 64 强至决赛的奖章进度条只在冠军赛里显示，商业赛保持纯悬赏面板。
  function leagueProgress(list) {
    if (!SA.Camp.qualified() || st.mode !== 'camp') return null;
    const entries = list;
    return h('div', { class: 'medal-rail' }, SA.RULES.league.camp.slice(3).map((number, i) => {
      const entry = entries.find(e => e.number === number);
      const label = SA.Config.text('league_round_' + (i + 4));
      const title = entry ? label + ' · ' + entry.name : label;
      return h('button', { type: 'button', class: 'medal-place' + (entry?.next ? ' current' : ''),
        title, 'aria-label': title, disabled: !entry,
        onclick: () => { st.pick.camp = entry.key; showPage('camp'); } },
      SA.UI.medal(number, !!entry?.replay), h('span', {}, label));
    }));
  }

  // 便签（贴在海报下面）：能缴获的唯一件
  function notes(e) {
    if (!e || challengeMode()) return [];
    const UI = SA.PX.ui, X = SA.PX, rs = rewardsOf(e);
    const note = (title, ...body) => h('div', { class: 'ar-stick px-sk px-sk-note px-drop' }, UI.img(X.tape(24), 2, 'position:absolute;left:50%;top:-14px;margin-left:-24px'), h('div', { class: 'nt' }, title), ...body);
    return [
      // 场地、情报便签去掉（2026-10-10 用户），只留能缴获的唯一件
      rs.length ? note(SA.Config.text("arena_c51834a41645"), ...rs.map(r => h('div', { class: 'nu' }, SA.SPR.moduleCanvas(r.id, 0.5, r.mt, SA.uniqueByKey(r.key)?.look),
        h('div', {}, h('b', {}, r.name || `${r.mt > 1 ? SA.MATS[Math.min(SA.MAT_MAX, r.mt)].name : ''}${M[r.id].name}`), h('div', { class: 'px-small' }, r.claimed ? SA.Config.text("arena_260e1d99c461") : e.replay ? SA.Config.text("arena_8c9eaa468201") : SA.Config.text("arena_1c589341288b")))))) : null,
    ];
  }
  // ---------- 中：对决海报 ----------
  const oval = (name) => {
    const X = SA.PX, UI = X.ui, k = X.C(52, 62), INK = X.INK;
    for (let y = 0; y < 62; y++) for (let x = 0; x < 52; x++) { const dx = (x + 0.5 - 26) / 23, dy = (y + 0.5 - 31) / 28; if (dx * dx + dy * dy < 1) k.p(x, y, dx * dx + dy * dy > 0.8 ? SA.PAL.paper[2] : SA.PAL.paper[3]); }
    k.g.drawImage(X.ellipse(52, 62, INK, 0), 0, 0); k.g.drawImage(X.ellipse(46, 56, INK, 0), 3, 3);
    const ch = SA.Coal.byName[name] || SA.Coal.crew(name || 'x');
    return h('div', { class: 'ar-oval' }, UI.img(k.c), h('div', { class: 'face' }, UI.img(SA.Coal.draw(ch, { size: 'sprite', look: name === '你' ? 1 : -1 }))));
  };
  // 最多保留一轮黑板的三张候选车和一张己车。切签会重建车辆对象，按整车现状、车手和涂装核对。
  const carPrints = new Map();
  // 只复用独立裁好的原色图，剪影在取图后单独上墨，避免名单与海报相互染色。
  function carArt(v, met, key = 'arena-poster') {
    const X = SA.PX, sponsorLevel = v === SA.S?.d?.vehicle ? (SA.UI?.sponsorPaintLevel?.() || 0) : 0;
    const pilot = SA.Coal?.pilotOf?.(v);
    // 抽签与读签的材料字段位置不同，读签还会省略一档。只在车图快照里把材料排到最前。
    let reusable = true;
    const stamp = JSON.stringify([v, pilot, sponsorLevel], (_, x) => {
      if (!x?.id || x.hp == null) return x;
      // 残骸的明暗滤镜取决于画布，火箭齐射姿态还依赖上次绘制，均按现状重画。
      if (x.hp <= 0 || x.id === 'rocket_rack') reusable = false;
      return { mt: 1, ...x };
    });
    let src = reusable && carPrints.get(stamp);
    if (src) {
      // 最近用过的图放到末尾，车况变化时仍保留其余三张。
      carPrints.delete(stamp);
      carPrints.set(stamp, src);
    } else {
      // 赛单与海报都立刻裁出副本，可以共用一张整车底图，无需为每个签位另开画布。
      const sheet = SA.SPR.renderVehicle(v, { key: 'arena-poster', t: 0, heat: 0.45, water: 0.8, sponsorLevel, pilot });
      src = X.trim(sheet);
      // 全透明图会返回整车画布池的原件，下一次绘制就会被覆盖。
      if (reusable && src !== sheet) {
        if (carPrints.size >= 4) carPrints.delete(carPrints.keys().next().value);
        carPrints.set(stamp, src);
      }
    }
    if (met) return src;
    const ink = X.C(src.width, src.height);
    ink.g.drawImage(src, 0, 0);
    ink.g.globalCompositeOperation = 'source-in';
    ink.g.fillStyle = key === 'arena-poster' ? '#27232a' : '#928c82';
    ink.g.fillRect(0, 0, src.width, src.height);
    return ink.c;
  }
  const engraved = (v, flip, met = true) => {
    const X = SA.PX;
    let src = carArt(v, met);
    if (src.width > 160 || src.height > 76) {   // 大车缩成一半（整数倍、最近邻，像素不糊），海报才放得下
      const k = document.createElement('canvas'); k.width = Math.ceil(src.width / 2); k.height = Math.ceil(src.height / 2);
      const g = k.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(src, 0, 0, k.width, k.height); src = k;
    }
    const c = X.ui.img(met ? X.engrave(src, [42, 26, 5], [184, 57, 27]) : src, 1, flip ? 'transform:scaleX(-1)' : '');
    c.classList.add('ar-car'); return c;
  };
  // 己车与已交手的对手保留材料和特殊底盘外观。
  function contender(v, flip, rating, met = true) {
    const X = SA.PX, art = carArt(v, met);
    const image = X.ui.img(art, art.width <= 80 && art.height <= 88 ? 2 : 1, flip ? 'transform:scaleX(-1)' : '');
    return h('div', { class: 'challenge-car' }, h('div', { class: 'machine' }, image),
      desktopChallenge() ? null : h('div', { class: 'nm' }, h('span', { class: 'px-small' }, SA.Config.text('arena_b9905636ed01')), X.ui.num(rating)));
  }

  function prizeCoin() {
    return badge([
      '.....######.....','...##wwllgg##...','..#wlgggggggo#..','.#wlgooooggggo#.',
      '.#lgoglllogggo#.','#wgoglooologggo#','#lgoglggggogggo#','#lgoolllloggggo#',
      '#lggglggggogggo#','#lgoglggggogggo#','#lggolllllogggo#','.#lggggggggggo#.',
      '.#gllgggggggoo#.','..#oggllllgoo#..','...##oooooo##...','.....######.....'
    ]);
  }

  /* 自由赛配置台海报已注释停用：
  function freeCustomPoster(e, s) {
    const cfg = e._freeCfg || buildFreeCustom();
    const sel = (opts, curVal, onChange) => h('select', {
      class: 'free-sel',
      onchange: (ev) => { onChange(ev.target.value); render(); },
    }, opts.map(([v, n]) => h('option', { value: v, selected: String(v) === String(curVal) }, n)));
    const field = (label, el) => h('label', { class: 'free-field' }, h('span', {}, label), el);
    const styles = [['', SA.Config.text('camp_ui_2c2210ed86d7')], ['roam', SA.Config.text('camp_ui_ddb2fe50fb4b')],
      ...(SA.AI_STYLES || []).filter(item => item.id !== 'wander').map(item => [item.id, item.name])];
    const terr = SA.TERRAINS[cfg.terrain];
    return [
      h('div', { class: 'ar-kick ar-challenge-id' }, SA.Config.text('league_free'), ' · ', freeModeLabel(freeCfg.specialMode)),
      h('div', { class: 'ar-title challenge-title' }, SA.Config.text('free_custom_title')),
      h('div', { class: 'free-config-grid' },
        field(SA.Config.text('free_mode_label'), sel(FREE_MODE_OPTS(), freeCfg.specialMode, v => { freeCfg.specialMode = v; })),
        field(SA.Config.text('camp_ui_e1d28b717f1e'), sel([['', SA.Config.text('free_terrain_auto')], ...SA.TERRAIN_ORDER.map(k => [k, SA.TERRAINS[k].name])], freeCfg.terrain, v => { freeCfg.terrain = v; })),
        field(SA.Config.text('rig_player'), sel([['', SA.Config.text('rig_workshop')], ...cfg.rigs.map(x => [x.key, x.name])], freeCfg.player, v => { freeCfg.player = v; })),
        field(SA.Config.text('camp_ui_11474bd8ffc9'), sel(freeSources(), freeCfg.src, v => { freeCfg.src = v; freeCfg.streetCar = null; freeCfg.foe = (freeFoeList(v)[0] || {}).key || ''; })),
        field(SA.Config.text('camp_ui_4ea064c4d27d'), cfg.list.length
          ? sel(cfg.list.map(f => [f.key, f.name]), freeCfg.foe, v => { freeCfg.foe = v; })
          : h('span', { class: 'px-small' }, SA.Config.text('camp_ui_a3fe69faec8c'))),
        field(SA.Config.text('camp_ui_7f72f06a8877'), sel([['', SA.Config.text('camp_ui_9cda7385a1f3')], ...Object.entries(SA.Scenes?.NAMES || {}).filter(([k]) => k !== 'qual')], freeCfg.scene, v => { freeCfg.scene = v; })),
        field(SA.Config.text('camp_ui_6e17d786b77d'), sel([[0, SA.Config.text('camp_ui_90b59fe7f8ac')], ...SA.MATS.slice(1).map((m, i) => [i + 1, m.rank ? `${m.rank} · ${m.name}` : m.name])], freeCfg.mt, v => { freeCfg.mt = +v; })),
        field(SA.Config.text('camp_ui_b4566d6d030d'), sel(styles, freeCfg.style, v => { freeCfg.style = v; })),
        field(SA.Config.text('camp_ui_f787b4997419'), sel([['', SA.Config.text('camp_ui_2c2210ed86d7')], ...[0.3, 0.5, 0.65, 0.8, 0.9, 1].map(a => [a, SA.Config.text('camp_ui_c8ae3a7850bc', `${a}`)])], freeCfg.aim, v => { freeCfg.aim = v; })),
        field(SA.Config.text('camp_ui_trial_bounds'), sel([['1', SA.Config.text('camp_ui_trial_bounds_on')], ['', SA.Config.text('camp_ui_trial_bounds_off')]], freeCfg.bounds, v => { freeCfg.bounds = v; }))),
      h('div', { class: 'challenge-versus ar-opponent-preview free-custom-vs' },
        contender(cfg.player, false, s.rating),
        h('span', { class: 'challenge-vs', 'aria-label': 'VS' }, 'VS'),
        contender(cfg.v, true, e.rating, true)),
      h('div', { class: 'free-preset-meta' },
        h('span', { class: 'free-chip' }, freeModeLabel(freeCfg.specialMode)),
        terr ? h('span', { class: 'free-chip terr' }, `${terr.name} · ${terr.desc || ''}`) : null,
        freeCfg.src === 'street' ? h('button', { type: 'button', class: 'btn small', onclick: () => { freeCfg.streetCar = null; render(); } }, SA.Config.text('camp_ui_2f07427ad654')) : null),
      h('div', { class: 'free-no-record' }, SA.Config.text('free_no_record')),
    ];
  }
  */

  function poster(e, s) {
    const D = d(), UI = SA.PX.ui, X = SA.PX;
    if (!e) return h('p', {}, SA.Config.text("arena_7bd3bb3555fd"));
    // if (st.mode === 'free' && e.freeCustom) return freeCustomPoster(e, s); // 自由赛已注释停用
    const simple = desktopChallenge();
    const isOffer = e.commercialTier != null;
    const isTour = e.subGroup === 'tour';
    const where = st.mode === 'camp' ? SA.Config.text('league_round_' + e.rank)
      : st.mode === 'qualifier' ? SA.Config.text('league_qualifier')
      : isOffer ? SA.Config.text('league_tier_' + e.rank)
      // : e.freePreset ? `${SA.Config.text('league_free')} · ${freeModeLabel(e.specialMode)}` // 自由赛已注释停用
      : e.line ? SA.Config.text('arena_side_where', SA.Side.find(e.key).line.name, e.index + 1)
      : e.subGroup === 'extra' ? SA.Config.text('league_extra')
      : e.subGroup === 'street' ? SA.Config.text('arena_dc638f0b9759')
      : isTour ? SA.Config.text('arena_c177769a100d', SA.UI.tourRound(e.tourRound))
      : SA.Config.text(MODES.find(([key]) => key === st.mode)[1]);
    // 街头赛、支线和商业复赛没有声望奖励。常规首胜保留原有说明，决赛预告固定冠军奖。
    const extra = isTour && e.tourRound === SA.OPPONENTS.length - 1
      ? SA.Config.text('league_tour_prize', SA.INGOTS.aether.name, SA.RULES.tournament.championAether)
      : isTour || (!simple && e.number && !e.replay) ? SA.Config.text('arena_dc4c740e190f') : null;
    const terrName = e.terrain && (isTour || e.terrain !== 'flat') && SA.TERRAINS[e.terrain] ? SA.TERRAINS[e.terrain].name : null;
    const posterName = isOffer && !e.met ? '???' : e.name;
    const out = [
      where ? h('div', { class: 'ar-kick ar-challenge-id' }, where, terrName ? ' · ' + terrName : null) : null,
      challengeMode() ? h('div', { class: 'ar-title challenge-title' }, posterName) : e.boss || (e.tag && e.tag[1] === 'Boss')
        ? h('div', { class: 'ar-title boss' }, UI.img(X.brush(SA.Config.text("arena_c56a1dfb49ec"), 34, X.RED, X.INK, 5), 2), UI.stamp('Boss', 'position:absolute;right:6px;top:10px'))
        : h('div', { class: 'ar-title' }, UI.img(X.brush(e.v?.name || e.name, 22, X.INK, '#b59c6c', 3), 2)),
      challengeMode() ? h('div', { class: 'challenge-versus ar-opponent-preview' },
        contender(e.player || D.vehicle, false, s.rating),
        simple ? h('span', { class: 'challenge-vs', 'aria-label': 'VS' }, 'VS') : UI.loop(h('span', { class: 'dui' }, SA.Config.text('arena_74570c72706a')), 42, 38, 7),
        contender(e.v, true, e.rating, e.met)) : h('div', { class: 'ar-vs' },
        h('div', { class: 'who' }, oval(SA.Config.text("arena_a0c7716669b5")), h('div', { class: 'nm' }, h('span', { class: 'px-small' }, SA.Config.text("arena_b9905636ed01")), UI.num(s.rating))),
        h('div', { class: 'mid' }, UI.loop(h('span', { class: 'dui' }, SA.Config.text("arena_74570c72706a")), 42, 38, 7)),
        h('div', { class: 'who' }, oval(e.pilot), h('div', { class: 'nm' }, h('span', { class: 'px-small' }, SA.Config.text("arena_b9905636ed01")), UI.num(e.rating)))),
      challengeMode() ? null : h('div', { class: 'ar-cars' }, engraved(D.vehicle, false), engraved(e.v, true, e.met)),
      challengeMode() && giftsOf(e).length ? h('div', { class: 'challenge-info' },
        e.promotion && e.promotion <= SA.MAT_MAX && SA.MATS[e.promotion] && !e.replay ? h('div', { class: 'ar-material' }, SA.Config.text('league_material', SA.MATS[e.promotion].name)) : null,
        h('div', { class: 'challenge-reward-head' }, SA.Config.text(e.replay ? 'arena_first_win_claimed' : 'arena_first_win_title')),
        h('div', { class: 'challenge-reward-list' }, giftsOf(e).map(r => h('div', { class: 'challenge-reward' },
          SA.SPR.moduleCanvas(r.id, 0.5, r.mt || 1, SA.uniqueByKey(r.key)?.look), h('span', {}, `${giftName(r)} ×${r.count || 1}`))))) : null,
      challengeMode() && !e.prize ? null : h('div', { class: 'ar-prize' }, e.prize
        ? [SA.Config.text('arena_f7bb3f29fe85'), simple ? prizeCoin() : null, UI.underline(UI.num(money(e.prize)), 30, 4),
          extra ? h('div', { class: 'ar-prize-note' }, extra) : null] : SA.Config.text("arena_aa2838275625")),
      (() => {
        const ptsMode = e.subGroup === 'side' ? 'side' : st.mode;
        const pts = SA.S.stageUpgradePointReward?.({ ...e, mode: ptsMode }) || 0;
        if (!pts || e.replay) return null;
        const srcKey = st.mode === 'qualifier' ? `qualifier:${e.round ?? e.key}` : e.subGroup === 'side' ? `side:${e.key}` : String(e.key);
        if ((D.upgradePointSources || []).includes(srcKey)) return null;
        return h('div', { class: 'ar-pts-reward' },
          h('span', { class: 'ar-pts-star' }, '✦'),
          h('b', {}, SA.Config.text('arena_pts_first_win', pts)));
      })(),
      bonusList(e),
      /* 自由赛预设卡片已注释停用：
      e.freePreset ? h('div', { class: 'free-preset-box' },
        h('div', { class: 'free-preset-meta' },
          h('span', { class: 'free-chip' }, freeModeLabel(e.specialMode)),
          SA.TERRAINS[e.terrain] ? h('span', { class: 'free-chip terr' }, SA.TERRAINS[e.terrain].name) : null),
        e.blurb ? h('div', { class: 'free-preset-desc' }, e.blurb) : null,
        h('div', { class: 'free-no-record' }, SA.Config.text('free_no_record'))) : null,
      */
      e.change ? h('button', { class: 'btn small', onclick: () => { e.change(); render(); } }, SA.Config.text('league_change')) : null,
    ];
    return out;
  }
  // 额外奖励纵向排成一列，按绿/红/金三档区分颜色，按奖励等价从小到大排序。
  function bonusList(e) {
    const rankOf = g => g.grade === 'gold' ? 2 : (g.grade === 'red' || g.goalHard) ? 1 : 0;
    const valOf = g => g.rewardValue || g.bonus || 0;
    const goals = (e.goals || (e.goal && (e.bonus || e.rewardKind === 'part') ? [e] : []))
      .slice().sort((a, b) => rankOf(a) - rankOf(b) || valOf(a) - valOf(b));
    if (!goals.length) return null;
    return h('div', { class: 'offer-goals', 'aria-label': SA.Config.text('league_goals') },
      goals.map(g => {
        const grade = g.grade || (g.goalHard ? 'red' : 'green');
        const isPart = g.rewardKind === 'part';
        const badgeText = g.claimed ? '✓' : isPart ? SA.Config.text('league_reward_part') : '+' + money(g.bonus);
        return h('div', { class: `offer-goal grade-${grade}${g.goalHard ? ' hard' : ''}${isPart ? ' part-reward' : ''}${g.claimed ? ' claimed' : ''}` },
          h('span', { class: 'offer-star', 'aria-hidden': 'true' }, grade === 'gold' ? '✦' : '★'),
          h('b', {}, badgeText),
          h('span', { class: 'offer-goal-text' }, SA.Config.text('league_goal_' + g.goal, g.goalValue)));
      }));
  }
  // 出战前要处理的：红笔手写 + 按钮
  function readiness(s, repairOnly = false, e = null) {
    const D = d(), UI = SA.PX.ui;
    const isSandbox = /* st.mode === 'free' || */ (st.mode === 'friendly' && e?.key === 'random');
    const hurt = [];
    if (!isSandbox) SA.V.each(D.vehicle, (cell) => { if (cell.hp < SA.V.maxHp(cell)) hurt.push(cell); });
    const refill = isSandbox ? 0 : SA.S.supplies?.()?.cost || 0;
    const cost = hurt.reduce((a, c) => a + SA.S.repairCost(c), refill);
    const out = [];
    if (s.problems.length && !repairOnly) out.push(h('div', { class: 'ar-note' }, UI.hand(SA.Config.text("arena_e8c028877d36", `${s.problems.join('；')}`), 16, 'white-space:normal'),
      SA.Camp.has('garage') ? UI.btn(SA.Config.text("arena_9199b38df764"), { sm: true, onclick: () => SA.nav('garage') }) : null));
    // 扣款飘字和受损清单消失已能反馈修理结果，立即出战时不携带额外提示。
    if (hurt.length || refill) out.push(h('div', { class: 'ar-note' }, hurt.length ? UI.hand(SA.Config.text("arena_05a52db1749a", `${hurt.length}`), 16) : null,
      UI.btn(refill ? SA.Config.text('editor_service_all') + ' ' + money(cost) : SA.Config.text("arena_218d949df8a3", `${money(cost)}`), { sm: true, title: SA.Config.text("arena_414fbcf0218b", `${SA.UI.repairBrief(hurt)}`), onclick: () => {
        if (SA.S.freeRepairIfBroke(hurt)) { if (SA.UI.smithyRescue) SA.UI.smithyRescue(() => render()); else { SA.UI.toast(SA.Config.text('ui_smithy_free_repair')); render(); } return; }
        SA.UI.pay({ title: SA.Config.text("arena_a0b0db2e55b8"), amount: cost, okLabel: SA.Config.text("arena_a0b0db2e55b8"), confirm: false, lines: [SA.UI.repairList(hurt)],
          onPaid: () => { SA.S.repairCells(hurt, !!refill); SA.WarAudio?.ui('repair'); render(); } }) } })));
    if (desktopChallenge()) {
      if (s.canDeploy && s.demand > s.supply) out.push(h('div', { class: 'ar-note ar-power-warning', role: 'status' },
        h('span', { class: 'ar-warning-mark', 'aria-hidden': 'true' }, '!'),
        h('span', {}, SA.Config.text('vehicle_5be9817aa75b', Math.round(s.power * 100)))));
    } else {
      const warns = s.warnings.filter(w => !/损毁/.test(w));
      if (warns.length) out.push(h('div', { class: 'ar-note px-small' }, warns.join('；')));
    }
    return out;
  }

  // 下注目标统一映射，确保商业赛/荣誉赛/冠军赛/海选赛/合并后的额外挑战与传奇名车均准确匹配结算键。
  function betTargetOf(e) {
    if (!e || e.lock || !SA.Camp.has('bet') || !(e.raw || e.v)) return null;
    if (st.mode === 'camp' || st.mode === 'qualifier' || st.mode === 'elite') {
      return e.replay ? null : { mode: st.mode, key: e.key };
    }
    if (st.mode === 'commercial') {
      if (e.commercialTier != null) return { mode: 'commercial', key: e.key };
      if (e.subGroup === 'extra' && e.number && !e.replay) return { mode: 'commercial', key: e.key };
      return null;
    }
    if (st.mode === 'friendly' && e.subGroup === 'tour') {
      return { mode: 'tour', key: e.tourRound ?? e.key };
    }
    return null;
  }

  // ---------- 右：对手档案 · 下注凭单 · 调速杆 ----------
  function side(e, s) {
    const D = d(), UI = SA.PX.ui, X = SA.PX;
    if (!e) return [];
    // 对手档案整张去掉（2026-10-10 用户：评分、底盘、速度都删；Boss 海报上有印章）
    // 报废的底盘或驾驶舱仍在车上。只有修满副本就能正常参赛时，才把玩家留在本页修理。
    let repairOnly = false;
    if (!s.canDeploy && s.broken) {
      repairOnly = SA.V.stats(SA.V.repairedCopy(D.vehicle)).canDeploy;
    }
    const why = e.lock || (!s.canDeploy ? SA.Config.text(repairOnly ? 'league_repair_to_fight' : 'arena_ea58e9813630') : null);
    const label = (e.replay && e.commercialTier == null) ? SA.Config.text("arena_c0db7b4d07f1") : SA.Config.text("arena_a7caf88fcaa9");
    const go = () => {
      if (why) { SA.UI.toast(why); return; }
      SA.Guide?.leverUsed?.();
      document.querySelector('#modal').hidden = true;
      // 第一次开打某一主线关时，支线的人可能先在路上拦住你（SA.Side：过场 + 正式战斗，打完那一关照旧没过）
      const ambush = st.mode === 'camp' && !e.replay && SA.Side ? SA.Side.ambushAt(e.key) : null;
      const isTourFinal = e.subGroup === 'tour' && e.tourRound === SA.OPPONENTS.length - 1;
      SA.BattleAudio?.deploy?.(!ambush && (e.boss || isTourFinal));
      if (ambush) { SA.Side.start(ambush.ep.id, true); return; }
      if (st.mode === 'qualifier' || e.commercialTier != null || e.honorExtra || st.mode === 'friendly' /* || st.mode === 'free' */ || e.line) { e.start(); return; }
      SA.StoryDev.before({ key: e.number ? e.key : 'current', replay: e.replay }, () => e.start());
    };
    if (mobileArena()) return mobileSide(e, s, repairOnly, why, label, go);
    const topItems = [betSlip(e), ...readiness(s, repairOnly, e)].filter(Boolean);
    return [
      topItems.length ? h('div', { class: 'ar-side-scroll' }, ...topItems) : null,
      // 拉杆右推到底出战，左下路牌和 Esc 均回车间。固定在侧栏操作位，不被凭单或提示挤出视口。
      h('div', { class: 'ar-go' }, UI.throttle({ title: why || `${label} · ${e.commercialTier != null && !e.met ? '???' : e.name}`,
        left: null,
        right: { label: `${label} →`, go, disabled: why } }),
        why ? h('div', { class: 'px-cap' }, why) : null),
    ].filter(Boolean);
  }
  // 移动端极简底部操作条：← 车间 | 🎲 押注胶囊（点击弹轻浮筹码条）| 🔧 仅受损修车 | ⚔ 一键开战
  function mobileSide(e, s, repairOnly, why, label, go) {
    const D = d(), en = SA.I18N?.lang === 'en';
    const isSandbox = /* st.mode === 'free' || */ (st.mode === 'friendly' && e?.key === 'random');
    const hurt = [];
    if (!isSandbox) SA.V.each(D.vehicle, cell => { if (cell.hp < SA.V.maxHp(cell)) hurt.push(cell); });
    const refill = isSandbox ? 0 : SA.S.supplies?.()?.cost || 0;
    const repairCost = hurt.reduce((a, c) => a + SA.S.repairCost(c), refill);
    const betTarget = betTargetOf(e);
    let betBtn = null, betPop = null;
    if (betTarget) {
      const foe = e.raw || e.v;
      const odds = SA.S.odds(foe, e.hpMul || 1);
      const betCfg = SA.Config.get('rules').bet;
      const otherBet = D.bet && ((D.bet.mode && D.bet.mode !== betTarget.mode) || (D.bet.key != null && D.bet.key !== betTarget.key));
      const activeBet = D.bet && !otherBet;
      const cap = Math.min(Math.max(0, Math.floor(D.money / betCfg.step) * betCfg.step), SA.S.betCap ? SA.S.betCap() : (betCfg.maxAmount || 500));
      const baseOpts = betCfg.amounts.filter(x => x > 0 && x <= cap);
      if (cap >= betCfg.step && !baseOpts.includes(cap)) baseOpts.push(cap);
      const trimmed = baseOpts.length > 4 ? baseOpts.slice(-4) : baseOpts;
      const rec = D.betRecord || { winStreak: 0, lossByTarget: {} };
      const targetKey = String(e.raw?.targetKey ?? e.raw?.rival ?? e.key);
      const loss = rec.targetKey === targetKey ? (rec.lossByTarget?.[targetKey] || 0) : 0;
      const maxOdds = 2 + Math.min(0.5, Math.max(0, SA.S.upgradeEffect?.('oddsCap') || 0));
      const hint = rec.winStreak > 0 ? SA.Config.text('arena_bet_win_streak', rec.winStreak)
        : loss > 0 ? SA.Config.text('arena_bet_loss_streak', loss, maxOdds)
          : SA.Config.text('arena_bet_cap_hint', maxOdds);
      betBtn = h('button', {
        type: 'button',
        class: `m-bar-btn m-bet-btn${activeBet ? ' lit' : ''}${st.betOpen ? ' open' : ''}`,
        onclick: () => { st.betOpen = !st.betOpen; render(); }
      }, activeBet ? `🎲 ${money(D.bet.amount)} ×${D.bet.odds}` : `🎲 ${en ? 'Bet' : '押注'} ×${odds}`);
      if (st.betOpen) {
        betPop = h('div', { class: 'm-bet-backdrop', onclick: ev => { if (ev.target === ev.currentTarget) { st.betOpen = false; render(); } } },
          h('div', { class: 'm-bet-pop' },
            h('div', { class: 'm-bet-hd' },
              h('b', {}, `${SA.Config.text('arena_03d9ed2a2824')} · ×${odds}`),
              h('button', { type: 'button', class: 'm-bet-x', onclick: () => { st.betOpen = false; render(); } }, '✕')),
            h('div', { class: 'm-bet-hint' }, hint),
            otherBet ? h('div', { class: 'm-bet-row' },
              h('span', {}, SA.Config.text('arena_bet_other', money(D.bet.amount))),
              h('button', { type: 'button', class: 'btn small', onclick: () => { SA.S.cancelBet(); SA.WarAudio?.ui('sell'); SA.UI.topbar(); render(); } }, SA.Config.text('arena_bet_cancel_other')))
              : activeBet ? h('div', { class: 'm-bet-row' },
                h('span', {}, SA.Config.text('arena_4f2102ac02bc', money(D.bet.amount * D.bet.odds))),
                h('button', { type: 'button', class: 'btn small', onclick: () => { SA.S.cancelBet(); SA.WarAudio?.ui('sell'); st.betOpen = false; SA.UI.topbar(); render(); } }, SA.Config.text('arena_6b5819895525')))
                : trimmed.length ? h('div', { class: 'm-bet-chips' }, ...trimmed.map(amt =>
                  h('button', {
                    type: 'button',
                    class: 'm-bet-chip',
                    onclick: () => {
                      SA.S.placeBet(amt, odds, betTarget.mode, betTarget.key);
                      SA.WarAudio?.ui('pay');
                      st.betOpen = false;
                      SA.UI.topbar();
                      SA.UI.toast(SA.Config.text('arena_efa9ac78224c', money(amt)));
                      render();
                    }
                  }, h('b', {}, money(amt)), h('small', {}, `→ ${money(amt * odds)}`))))
                  : h('div', { class: 'm-bet-hint' }, SA.Config.text('arena_bcc74c52d3fc'))));
      }
    }
    const repairBtn = (hurt.length || refill) ? h('button', {
      type: 'button',
      class: 'm-bar-btn m-repair-btn',
      onclick: () => {
        if (SA.S.freeRepairIfBroke(hurt)) { if (SA.UI.smithyRescue) SA.UI.smithyRescue(() => render()); else { SA.UI.toast(SA.Config.text('ui_smithy_free_repair')); render(); } return; }
        SA.UI.pay({
          title: SA.Config.text('arena_a0b0db2e55b8'), amount: repairCost, okLabel: SA.Config.text('arena_a0b0db2e55b8'), confirm: false,
          lines: [SA.UI.repairList(hurt)],
          onPaid: () => { SA.S.repairCells(hurt, !!refill); SA.WarAudio?.ui('repair'); render(); }
        });
      }
    }, `🔧 ${money(repairCost)}`) : null;
    const garageBtn = SA.Camp.has('garage') ? h('button', {
      type: 'button',
      class: 'm-bar-btn m-garage-btn',
      onclick: () => SA.nav('garage')
    }, `← ${SA.Config.text('home_98d39d5eed3f')}`) : null;
    const fightBtn = h('button', {
      type: 'button',
      class: `m-bar-btn m-fight-btn${why ? ' is-disabled' : ''}`,
      onclick: go
    }, `⚔ ${label}`);
    const warnLine = s.problems.length && !repairOnly
      ? h('div', { class: 'm-arena-warn' }, s.problems.join('；')) : null;
    return [
      warnLine,
      betPop,
      h('div', { class: 'm-arena-bar' }, garageBtn, betBtn, repairBtn, fightBtn),
    ].filter(Boolean);
  }
  // 下注凭单：印好的金额，押哪个就用红笔圈哪个；连败只绑定当前签位，基础封顶 ×2。
  function betSlip(e) {
    const D = d(), UI = SA.PX.ui;
    const betTarget = betTargetOf(e);
    if (!betTarget) return null;
    const foe = e.raw || e.v;
    const odds = SA.S.odds(foe, e.hpMul || 1);
    const bet = SA.Config.get('rules').bet;
    const rec = D.betRecord || { winStreak: 0, lossByTarget: {} };
    const targetKey = String(e.raw?.targetKey ?? e.raw?.rival ?? e.key);
    const loss = rec.targetKey === targetKey ? (rec.lossByTarget?.[targetKey] || 0) : 0;
    const maxOdds = 2 + Math.min(0.5, Math.max(0, SA.S.upgradeEffect?.('oddsCap') || 0));
    const note = rec.winStreak > 0 ? SA.Config.text('arena_bet_win_streak', rec.winStreak)
      : loss > 0 ? SA.Config.text('arena_bet_loss_streak', loss, maxOdds)
        : SA.Config.text('arena_bet_cap_hint', maxOdds);
    const noteClass = rec.winStreak > 0 ? 'ar-bet-note win' : loss > 0 ? 'ar-bet-note loss' : 'ar-bet-note';
    const otherBet = D.bet && ((D.bet.mode && D.bet.mode !== betTarget.mode) || (D.bet.key != null && D.bet.key !== betTarget.key));
    const activeBet = D.bet && !otherBet;
    const cap = Math.min(Math.max(0, Math.floor(D.money / bet.step) * bet.step), SA.S.betCap ? SA.S.betCap() : (bet.maxAmount || 500));
    const baseOpts = bet.amounts.filter(x => x > 0 && x <= cap);
    if (cap >= bet.step && !baseOpts.includes(cap)) baseOpts.push(cap);
    // 最多保留 4 个高价值筹码档位 + 「不下」，保持单行紧凑不撑爆出战栏。
    const trimmed = baseOpts.length > 4 ? baseOpts.slice(-4) : baseOpts;
    const opts = activeBet ? [D.bet.amount] : [0, ...trimmed];
    const pick = activeBet ? D.bet.amount : (st.bet != null && opts.includes(st.bet) ? st.bet : 0);
    const opt = (x) => {
      const loopW = x ? Math.max(40, String(x).length * 9 + 24) : 34;
      return h('button', { class: 'ar-opt', onclick: activeBet ? null : () => { st.bet = x; render(); } },
        x === pick ? UI.loop([x ? '■ ' : '■ ', x ? UI.num(money(x)) : SA.Config.text("arena_7c9567e20f32")], loopW, 20, 13 + x) : [x ? '□ ' : '□ ', x ? UI.num(money(x)) : SA.Config.text("arena_7c9567e20f32")]);
    };
    return h('div', { class: 'ar-slip' },
      h('div', { class: 'stub px-sk px-sk-green' }, [...'0042'].map(ch => UI.num(ch, '#2e3a26'))),
      UI.sk('green', [
        h('div', { class: 'ar-st' }, SA.Config.text("arena_03d9ed2a2824")),
        h('div', { class: 'ar-bet-odds' }, SA.Config.text("arena_57875902c2aa"), UI.num(`×${odds}`)),
        h('div', { class: noteClass }, note),
        otherBet ? h('div', { class: 'ar-bet' },
          h('div', { class: 'px-small' }, SA.Config.text('arena_bet_other', money(D.bet.amount))),
          UI.btn(SA.Config.text('arena_bet_cancel_other'), { sm: true, onclick: () => { SA.S.cancelBet(); SA.WarAudio?.ui('sell'); SA.UI.topbar(); render(); } }))
          : [
            h('div', { class: 'ar-opts' }, opts.map(opt)),
            activeBet ? h('div', { class: 'ar-bet' }, UI.hand(SA.Config.text("arena_4f2102ac02bc", `${money(D.bet.amount * D.bet.odds)}`), 15), UI.btn(SA.Config.text("arena_6b5819895525"), { sm: true, onclick: () => { SA.S.cancelBet(); SA.WarAudio?.ui('sell'); SA.UI.topbar(); render(); } }))
              : pick ? h('div', { class: 'ar-bet' }, UI.hand(SA.Config.text("arena_3744568f40c5", `${money(pick * odds)}`), 15), UI.btn(SA.Config.text("arena_f4fd8bf4a76a"), { sm: true, kind: 'pri', onclick: () => { SA.S.placeBet(pick, odds, betTarget.mode, betTarget.key); SA.WarAudio?.ui('pay'); st.bet = null; SA.UI.topbar(); SA.UI.toast(SA.Config.text("arena_efa9ac78224c", `${money(pick)}`)); render(); } }))
                : !cap ? h('div', { class: 'px-small' }, SA.Config.text("arena_bcc74c52d3fc")) : null,
          ]], 'flex:1;padding:0 5px', 'px-drop'));
  }

  // 战报只定位到匹配的对手，不代替玩家推动出战拉杆。
  function select(key) { if (key != null) { st.pick[st.mode] = key; render(); } }
  return { open, render, unmount, select };
})();
