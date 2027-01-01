// 入口与页面切换。战役在车间、挑战赛与战场间切换，旧院子入口统一返回车间。
window.SA = window.SA || {};

// 文本管理使用独立 locale JSON，其他 HTML5 游戏只需把 game 改成自己的标识即可复用。
SA.Text.init({ game: 'steam-arena', locale: 'zh-CN', page: 'main', toolbar: new URL(location.href).searchParams.has('editText') });

// 版本标记：系统和视觉分别维护，控制台输入 SA.BUILD 可同时核对两条基线。
function reportBuild() {
  SA.BUILD = [SA.BUILD_SYS, SA.BUILD_VIS].filter(Boolean).join(' / ');
  console.info(`蒸汽竞技场 build ${SA.BUILD}`);
}
if (SA.gameReady) SA.gameReady.then(ok => { if (ok) reportBuild(); });
else reportBuild();

SA.current = null;
// 车间旋律独立于本机环境声。战斗与车间共用音乐总线，进下一场前先撤下旧播放器。
// 每次进入车间按洗牌袋轮换不同风格的轻松曲目，单曲播完后自动续接下一首，防止听觉疲劳。
const WORKSHOP_TRACKS = [
  { name: 'Clockwork Workshop', level: 0.55 },
  { name: 'Clockwork Tea', level: 0.55 },
  { name: 'Brass & Ragtime', level: 0.55 },
  { name: 'Sunlit Shed', level: 0.55 },
  { name: 'Blueprint Daydream', level: 0.55 },
  { name: 'Rain on the Iron Roof', level: 0.62 },
  { name: 'Victorian Steam Workshop', level: 0.55 },
];
let workshopMusic = null;
let workshopBag = [];
let lastWorkshopTrack = null;
function nextWorkshopTrack() {
  if (!workshopBag.length) {
    workshopBag = WORKSHOP_TRACKS.slice();
    // 首次进入先听完 Clockwork Workshop，余下六首照常洗牌。以后每轮七首一起轮换。
    const first = !lastWorkshopTrack && workshopBag.shift();
    for (let i = workshopBag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [workshopBag[i], workshopBag[j]] = [workshopBag[j], workshopBag[i]];
    }
    if (first) workshopBag.push(first);
    else if (workshopBag.length > 1 && workshopBag[workshopBag.length - 1].name === lastWorkshopTrack) {
      [workshopBag[0], workshopBag[workshopBag.length - 1]] = [workshopBag[workshopBag.length - 1], workshopBag[0]];
    }
  }
  const track = workshopBag.pop();
  lastWorkshopTrack = track.name;
  return track;
}
function startWorkshopMusic(fadeIn = 1.8) {
  const track = nextWorkshopTrack();
  const handle = SA.Audio?.campaignMusic?.(track.name, 0, () => {
    if (workshopMusic !== handle) return;
    workshopMusic = null;
    handle.dispose?.();
    if (SA.current === 'garage' || SA.current === 'arena') startWorkshopMusic(1.4);
  });
  if (!handle) return null;
  workshopMusic = handle;
  workshopMusic.setLevel(0, 0);
  workshopMusic.setLevel(track.level, fadeIn);
  workshopMusic.resume();
  return workshopMusic;
}
// 标记当前页面并刷新顶栏；页面自己负责渲染
SA.go = (name) => {
  // 切页只回收提示。拉杆等明确达成的目标由各自的完成事件确认。
  SA.Guide?.clear?.('nav');
  // 说明纸条挂在页面根部。切换场景可能直接移除旧按钮，收不到移出事件。
  SA.PX.ui.tipHide();
  if (name === 'garage' && SA.current && SA.current !== name) SA.WarAudio?.ui('garage', 3);
  SA.current = name;
  // 乡野三场可能直接拉杆出发，利用车间或赛程空闲帧提前准备共用的静态布景。
  if ((name === 'garage' || name === 'arena') && SA.Camp.inPasture()) SA.Scenes.prepareRural();
  if (SA.AudioLab?.menu) SA.AudioLab.menu(name);
  else if (name === 'garage' || name === 'arena') {
    if (!workshopMusic) startWorkshopMusic(1.8);
    else workshopMusic.resume();
  } else if (workshopMusic) {
    if (workshopMusic.fadeOut) workshopMusic.fadeOut(1.1);
    else workshopMusic.dispose();
    workshopMusic = null;
  }
  if (name === 'battle') {
    document.querySelector('#toast')?.classList.remove('show');
    SA.Audio?.stopScore?.(true);
  }
  SA.WarAudio?.room?.();
  delete document.body.dataset.yard;   // 院子（主页面 / 出战黑板）自己再标上
  SA.Camp.syncLim();
  document.body.dataset.screen = name;
  SA.UI.topbar();
};
// 直达试车没有先前的正式页面，退出时重新走正常启动和读档，不能直接解锁临时数据。
SA.leavePreview = () => {
  if (!SA.S.previewOnly) return true;
  if (SA.S.leaveFree()) {
    SA.Home?.refreshWallet?.();
    SA.UI.topbar();
    return true;
  }
  const url = new URL(location.href);
  url.searchParams.delete('feel');
  url.searchParams.delete('route3d');
  url.hash = '';
  location.replace(url);
  return false;
};
// 新档从车间组装直接进入乡野首战，续玩按已保存的进度解锁。战后弹窗用 quiet 暂缓章节开场。
SA.nav = (name, arg, quiet) => {
  if (arg !== 'free' && !SA.leavePreview()) return;
  // 导航时清掉旧弹窗及其 onDismiss，避免战报/修车卡的迟到回调落到新页面。
  if (SA.UI?.hideModal) SA.UI.hideModal();
  else {
    const modal = document.querySelector('#modal');
    if (modal) modal.hidden = true;
  }
  // 兼容旧入口，战役的整备和返回地点统一为车间。
  if (name === 'home') name = 'garage';
  if (name === 'garage' && !SA.Camp.has('garage')) name = 'arena';
  if (SA.S.d.opening?.phase === 'build' && name === 'arena') {
    if (SA.S.openingReady()) {
      const next = SA.S.arenaEntries('camp').find(e => e.next);
      SA.BattleAudio?.deploy?.(next.boss);
      next.start();
      return;
    }
    name = 'garage';
  }
  // 教程期间从车间直接赴下一场。战报下方的静默重绘和重新整备都不能自动开战。
  if (name === 'arena' && !quiet && SA.current === 'garage' && SA.Camp.inPasture() && SA.V.stats(SA.S.d.vehicle).canDeploy) {
    const next = SA.S.arenaEntries('camp').find(e => e.next);
    if (next) {
      SA.BattleAudio?.deploy?.(next.boss);
      SA.StoryDev.before({ key: next.key, replay: false }, () => next.start());
      return;
    }
  }
  if (!SA.Camp.inPasture() && SA.Story.enterPipStory(name)) return;
  if (name === 'arena') SA.Arena.open(arg, quiet);
  else SA.Editor.open(arg);
};

// 直达试车在读档前就确定权限。随后弹层、重试和地址栏清理都不改变本页的身份。
const entryUrl = new URL(location.href);
const trial = !SA.RELEASE && /^([12])(?:-(base|rules|motion|prev|v2|v3|v4|v5|v6|v7|v8|v9|v10|v11|v12|v13|v14|v15))?$/.exec(entryUrl.searchParams.get('feel'));
// 选场、直达和重试都只接受本次开发版开放的场地。关闭战报后重新选场，不把旧战损写回存档。
const route3d = SA.routeFields?.includes(entryUrl.searchParams.get('route3d'))
  ? entryUrl.searchParams.get('route3d') : null;
const rigs = !SA.RELEASE && entryUrl.hash === '#sandbox=rigs';
const workbench = !SA.RELEASE && entryUrl.hash === '#sandbox=workbench';
const free = !SA.RELEASE && SA.FreeArena && entryUrl.hash === '#sandbox=free';
const previewOnly = !!(trial || SA.routeFields || free || rigs || workbench);

function showBootRecovery(err) {
  document.getElementById('sa-text-startup-hide')?.remove();
  document.getElementById('sa-boot-overlay')?.remove();
  document.body.style.setProperty('opacity', '1', 'important');
  const box = document.createElement('div');
  box.id = 'sa-boot-recovery';
  box.style.cssText = 'position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(15,18,24,.94);color:#efe4cc;font:14px/1.6 "Microsoft YaHei",system-ui,sans-serif';
  const card = document.createElement('div');
  card.style.cssText = 'max-width:460px;width:100%;padding:20px 22px;background:#202531;border:2px solid #d5a855;box-shadow:0 12px 32px rgba(0,0,0,.6)';
  const h = document.createElement('h2');
  h.textContent = '游戏初始化遇到异常';
  h.style.cssText = 'margin:0 0 10px;font-size:18px;color:#f5d77a';
  const p = document.createElement('p');
  p.textContent = '可能是浏览器缓存了旧版本文件，或早期实验版旧存档格式不兼容。你可以先尝试清除缓存重新加载；若仍无法进入，可备份旧档后重置启动。';
  p.style.cssText = 'margin:0 0 10px;color:#d6cbb5';
  const detail = document.createElement('pre');
  // 解析异常可能把原存档片段带进错误信息，恢复页不展示这些数据。
  detail.textContent = SA.S?.d ? String(err?.stack || err?.message || err || 'Unknown error').slice(0, 420) : '';
  detail.style.cssText = 'margin:0 0 14px;padding:8px 10px;background:#12161e;border:1px solid #394152;color:#f29b7e;font-size:12px;white-space:pre-wrap;word-break:break-word;max-height:140px;overflow:auto';
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px';
  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.textContent = '清除缓存并重试';
  reloadBtn.style.cssText = 'padding:8px 14px;border:2px solid #0b0e15;background:#d9a441;color:#2a1a05;font-weight:700;cursor:pointer';
  reloadBtn.onclick = () => {
    const u = new URL(location.href);
    u.searchParams.set('_reload', String(Date.now()));
    location.replace(u.href);
  };
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.textContent = '备份旧档并重置启动';
  resetBtn.style.cssText = 'padding:8px 14px;border:2px solid #0b0e15;background:#59261c;color:#ffe9d2;font-weight:700;cursor:pointer';
  resetBtn.onclick = () => {
    if (previewOnly || !SA.S?.backupAndReset()) return;
    try { sessionStorage.setItem('steam_arena_recovered', '1'); } catch { /* 仅影响重载后的提示。 */ }
    const u = new URL(location.href);
    u.searchParams.set('_reload', String(Date.now()));
    location.replace(u.href);
  };
  row.append(reloadBtn);
  if (!previewOnly && SA.S) row.append(resetBtn);
  card.append(h, p, detail, row);
  box.append(card);
  document.body.append(box);
}

// 异步引导可能在 DOM 就绪后载入入口；两种加载路径都只执行一次原初始化。
async function initializeGame() {
  try {
    // 音效库后到时仍在第一次真实手势中解锁。正式混音器复用同一个上下文，
    // 不能把解锁推迟到下载完成的回调中。直达试驾已装好监听，不重复绑定。
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!SA.Audio && AC && SA.gameReady) {
      const gestures = ['pointerdown', 'keydown', 'touchstart'];
      function unlockEarly() {
        if (SA.Audio) return;
        try {
          const ctx = SA.earlyAudioContext ||= new AC();
          if (ctx.state === 'suspended') ctx.resume()?.catch(() => {});
        } catch { /* 嵌入页可能拒绝创建。正式音效库仍可使用原生媒体。 */ }
      }
      for (const type of gestures) window.addEventListener(type, unlockEarly, { capture: true, passive: true });
      SA.gameReady.then(() => {
        for (const type of gestures) window.removeEventListener(type, unlockEarly, true);
      });
    }
    // 预取等进场脚本就绪后再开始，避免争用弱网带宽。
    function prepareAudio() {
      SA.WarAudio?.bindUI?.();
      SA.Audio?.load?.(['cue.call', 'cue.muster']);
    }
    if (SA.gameReady) SA.gameReady.then(ok => { if (ok) prepareAudio(); });
    else prepareAudio();
    // 提前显示的标题不自行构造存档。所有进场和跳过操作都在同一个正式读档流程完成后执行。
    const preview = SA.titlePreview;
    if (preview) {
      // 首屏只绘按钮和公告。正式读档后可以立即重开，须先补齐弹窗、齿轮与界面纹理。
      SA.PX.initTitle();
      let openingReady = true;
      preview.ready = preview.ready.then(ok => {
        if (!ok) return false;
        try {
          SA.PX.init();
          SA.S.load();
          // 有些作者会替换序战女王号。读档后再检查两层装配，异常仍走同一恢复入口。
          if (preview.duel && SA.S.d.opening?.phase === 'duel' && !SA.LEGLAB && SA.CampUI.openingNeedsLegs())
            openingReady = SA.gameReady;
          return true;
        } catch (err) {
          showBootRecovery(err);
          return false;
        }
      });
      // 只让开战按钮等腿式画法。引导会先等正式读档才执行后置脚本，不能让两者互相等待。
      if (preview.duel) preview.duelReady = preview.ready.then(ok => ok && openingReady);
    } else {
      SA.PX.init();
      SA.S.load({ preview: previewOnly });
    }
    // 只在游戏入口处理原生页面手势。输入框、链接、作者工具和游戏自己的右键逻辑保留。
    for (const type of ['contextmenu', 'dragstart', 'selectstart']) {
      document.addEventListener(type, event => SA.Input.protectSurface(event));
    }
    document.querySelector('#modal').addEventListener('pointerdown', (e) => {
      if (e.target.id !== 'modal') return;
      // 遮罩即将从页面消失。阻止这一按重新落焦到正文，保留 closeModal 归还的入口。
      e.preventDefault();
      SA.UI.closeModal();
    });
    document.addEventListener('keydown', (e) => {
      // 分批载入时黑板监听可能晚于此处安装，同一次 Esc 只能关闭最上层窗口。
      if (e.key === 'Escape' && !e.repeat && !e.defaultPrevented && !SA.Input.systemKey(e) && !document.querySelector('#modal').hidden) {
        e.preventDefault();
        SA.UI.closeModal();
      }
    });
    if (SA.routeFields && !route3d) {
      SA.Story.title((field = SA.routeFields[0]) => {
        const url = new URL(location.href);
        url.searchParams.set('route3d', field);
        location.assign(url);
      });
      return;
    }
    if (route3d || trial) {
      // 原试驾不带地形参数时保持原样。仅接受内置样本，1 为履带、2 为四足。
      const params = entryUrl.searchParams, field = route3d || params.get('terrain');
      const quad = route3d ? params.get('chassis') === 'quad' : trial[1] === '2';
      // 模型加载成功才开始计时。失败时沿用初始化重试，避免悄悄换成旧场开战。
      let scenery;
      if (route3d || (!trial[2] && params.get('scene3d') === '1' && ['channel', 'tower', 'clock'].includes(field))) {
        const { loadScene } = await import('../tools/console-3d/travel.mjs');
        scenery = await loadScene(field);
      }
      if (route3d || (!trial[2] && params.get('convoy') === '1' && SA.Gauntlet.byField(field))) {
        const options = SA.CampUI.convoyTrial(field, quad, params.get('steam'));
        if (scenery) options.trial.scenery = scenery;
        if (SA.chemPreview && SA.S.previewOnly && params.get('garage') === '1') {
          // 车间只用同构试驾车，库存和解锁限本页临时副本。退出仍走预览的重新读档。
          SA.S.reset();
          SA.dev.unlockAll(true);
          SA.S.d.vehicle = options.trial.vehicle;
          SA.Editor.open('mods');
        } else SA.Battle.start(options);
      } else if (!trial[2] && (field === 'flat' || SA.Terrain.has(field))) {
        const rig = !SA.RELEASE && field === 'spur' && params.get('chassis');
        const chassis = ['level', 'up', 'down'].includes(rig) || quad && ['rock', 'clear', 'section'].includes(rig);
        const options = chassis ? SA.CampUI.chassisTrial(rig, quad) : SA.CampUI.terrainTrial(field, quad, params.get('heavy') === '1');
        if (scenery) options.trial.scenery = scenery;
        const repair = !SA.RELEASE && !quad && params.get('repair') === '1';
        if (repair) {
          // 单节、单人、手装机枪。开局断链只作用于隔离试驾副本，复用原有场地与敌车。
          const cells = [[10, 6, 'track'], [8, 6, 'boiler'], [7, 6, 'helmet'], [7, 7, 'mg_s']];
          options.trial.vehicle = SA.V.fromCells(SA.RULES.initial.vehicleName, cells.map(p => [0, ...p, 2]));
          options.frontGap = 160;
          options.openingAim = 10;
        }
        SA.Battle.start(options);
        if (chassis) {
          // 只让对手静止。油门与刹车仍用真实输入，断首节通过实战受击刷新幸存脚位。
          const b = SA.Battle.debug.B;
          b.replayDriver = () => {};
          if (rig === 'section') {
            const c = b.p.v.body[10].findLastIndex(cell => cell?.id === 'quad');
            SA.Battle.debug.damage('p', 10, c, 'body', 10000);
          }
        }
        if (repair) {
          const row = SA.Battle.debug.B.p.v.body[10];
          const c = row.findIndex(cell => cell?.id === 'track');
          SA.Battle.debug.damage('p', 10, c, 'body', row[c].hp);
        }
      } else {
        SA.CampUI.feelTrial(+trial[1], trial[2]);
      }
      return;
    }
    if (rigs || workbench) {
      history.replaceState(null, '', location.pathname);
      SA.CampUI.sandbox(rigs ? 'rigs' : 'workbench');
      return;
    }
    if (free) {
      history.replaceState(null, '', location.pathname + location.search);
      SA.Arena.open('free', true);
      return;
    }
    // 只有新档进入序战；中途读档按上次已经保存的阶段恢复。
    SA.Story.title(() => {
      // 铁铲号领奖后尚未进过正式赛场，续玩仍从车间开始。打开赛程后不再因库存里有水罐而折返。
      const firstRefit = SA.S.d.opening?.phase === 'complete' && SA.Camp.crownWins() === 3 && !SA.Camp.qualified() && !SA.S.d.camp.leagueIntro;
      if (SA.S.d.opening?.phase === 'duel') { SA.S.save(); SA.CampUI.openingDuel(); }
      else if (SA.S.d.opening?.phase === 'build' || firstRefit || SA.Editor.needsWorkshopLesson?.()) SA.nav('garage');
      else SA.Arena.open(SA.UI.raceGoal().mode, false);
    }, preview);
    // 延后读档时，待正式读档完成再告知原有的备份状态。
    function reportRecovery() {
      try {
        if (!sessionStorage.getItem('steam_arena_recovered')) return;
        sessionStorage.removeItem('steam_arena_recovered');
      } catch { return; }
      SA.UI?.toast?.('检测到早期旧版损坏存档，已备份原档并开启新档。');
    }
    if (preview) preview.ready.then(ok => { if (ok) reportRecovery(); });
    else reportRecovery();
  } catch (err) {
    console.error('蒸汽竞技场初始化失败：', err);
    showBootRecovery(err);
  }
}
if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', initializeGame, { once: true });
else initializeGame();

// 控制台重开与玩家重开共用同一入口，避免调试新档时跳过序战。
if (!SA.RELEASE) SA.reset = () => SA.restartGame();

// 玩家重开在正式与开发版均可用；重新加载会结束旧战斗/剧情并回到全新存档的开场页。
SA.restartGame = () => {
  // 战斗和剧情仍可能在导航后异步结算；这些界面没有设置入口，公开调用也一并拒绝。
  if (SA.current === 'battle' || document.querySelector('.vn')) return false;
  if (!SA.S.restartGame()) return false;
  SA.Story.reset();
  const curtain = SA.h('div', { class: 'restart-curtain', 'aria-hidden': 'true' }, '⚙');
  document.body.append(curtain);
  document.body.inert = true;
  workshopMusic?.fadeOut?.(0.22);
  setTimeout(() => window.location.reload(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240);
  return true;
};
