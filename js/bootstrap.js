// 首页先准备真实存档与标题，再在后台接上车间和战斗。各组并行预取，执行顺序仍由首页清单决定。
(async function () {
  // file 页面由 config.js 迁往本机 HTTP 服务，当前页面不再继续初始化。
  if (window.SA_SHELL || !window.SA?.Config) return;
  const entries = [...document.querySelectorAll('script[type="application/x-sa-script"][src]')];
  const bootBar = document.getElementById('sa-boot-bar');
  const bootText = document.getElementById('sa-boot-text');
  const bootSlow = document.getElementById('sa-boot-slow');
  const bootRetry = document.getElementById('sa-boot-retry');
  const setProgress = (pct, text) => {
    if (bootBar) bootBar.style.width = `${Math.max(4, Math.min(100, Math.round(pct)))}%`;
    if (bootText && text) bootText.textContent = text;
  };
  if (bootRetry) {
    bootRetry.addEventListener('click', () => {
      const next = new URL(location.href);
      next.searchParams.set('_reload', String(Date.now()));
      location.replace(next.href);
    });
  }
  const slowTimer = setTimeout(() => {
    if (bootSlow) bootSlow.hidden = false;
  }, 10000);

  const versionSuffix = (src, extra = '') => {
    if (!SA.RELEASE || !SA.RELEASE_VERSION) return extra ? `${src}${src.includes('?') ? '&' : '?'}${extra}` : src;
    const url = new URL(src, location.href);
    url.searchParams.set('v', SA.RELEASE_VERSION);
    if (extra) {
      for (const [k, v] of new URLSearchParams(extra)) url.searchParams.set(k, v);
    }
    return url.href;
  };

  // 浏览器预取只通知整份文件完成。按最近完成的文件计时，避免用整批总时长判定超时。
  let lastProgress = Date.now();
  function withDeadline(promise, src) {
    lastProgress = Date.now();
    return new Promise((resolve, reject) => {
      let timer;
      const check = () => {
        const remaining = 20000 - (Date.now() - lastProgress);
        if (remaining > 0) timer = setTimeout(check, remaining);
        else reject(new Error('脚本加载失败：' + src));
      };
      check();
      promise.then(value => { clearTimeout(timer); resolve(value); }, err => { clearTimeout(timer); reject(err); });
    });
  }

  let resolveGame, resolveSave;
  try {
    // 标题皮肤从 HTML 开始下载。能提前显示菜单时，完整样式和剩余模块在标题挂好后才下载。
    // 文字编辑及直达战斗仍需在初始化前取得完整样式。
    function loadStyle(id) {
      const sheet = document.getElementById(id);
      if (!sheet) return;
      const loaded = new Promise((resolve, reject) => {
        sheet.onload = resolve;
        sheet.onerror = () => reject(new Error(sheet.href));
        sheet.rel = 'stylesheet';
        if (sheet.dataset.href) sheet.href = sheet.dataset.href;
      });
      return withDeadline(loaded, sheet.href);
    }
    const url = new URL(location.href);
    const direct = !SA.RELEASE && (url.searchParams.has('feel') || url.hash.startsWith('#sandbox='));
    // 这里只决定能提前显示哪些按钮，不推算轮次、不迁移或写入。第三胜后的跳过资格
    // 依赖当前赛程；仅凭存档不能确认时，仍由完整读档决定。作者入口和异常存储同样走原路径。
    function previewTitle() {
      if (direct || url.searchParams.has('editText')) return null;
      try {
        const raw = localStorage.getItem('steam_arena_save_v3');
        if (raw === null) return { duel: true, skip: true };
        const save = JSON.parse(raw), camp = save?.camp, opening = save?.opening;
        if (!Array.isArray(save?.vehicle?.body) || !Number.isInteger(camp?.ch) || !Number.isInteger(camp.st)) return null;
        if (opening?.phase === 'duel') return !opening.skipped && camp.ch === 0 && camp.st === 0 && !camp.done
          ? { duel: true, skip: true } : null;
        if (opening && opening.phase !== 'build' && opening.phase !== 'complete') return null;
        if (opening && !opening.skipped && camp.ch !== 0 && !camp.leagueIntro) return null;
        return { duel: false, skip: !!opening && !opening.skipped && camp.ch === 0 };
      } catch { return null; }
    }
    const preview = previewTitle();
    // 不支持 CSS 层的旧浏览器直接使用完整皮肤，避免临时出现未着色的按钮。
    const earlyTitle = preview && 'CSSLayerBlockRule' in window;
    const display = ['ui', 'text', 'notice'];
    const rules = ['rules', 'modules', 'content', 'stage-cars', 'hulls'];
    const configNames = preview ? display : display.concat(rules);
    let configured = 0;
    const total = configNames.length + 1;
    setProgress(5, `正在加载配置 (0/${total})…`);
    const progress = () => {
      lastProgress = Date.now();
      configured++;
      setProgress(5 + (configured / total) * 25, `正在加载配置 (${configured}/${total})…`);
    };
    // 语言清单很小，先发起。所选语言包能与大配置重叠，英文首页无需同步 GET。
    const language = SA.Config.preload(['i18n']).then(async ([manifest]) => {
      const file = SA.Config.language(manifest).file;
      if (file) await SA.Config.preload([file]);
      progress();
    });
    const configuration = Promise.all([language, SA.Config.preload(configNames, progress),
      loadStyle('sa-style'), !earlyTitle && loadStyle('sa-play-style')]);

    // 清单内顺序不变。回访者先完成存档迁移以显示准确轮次、允许重开，然后取其余模块。
    // 序战需要战斗脚本，本机开发面板还可以直接切到车间，只有线上序战能把车间留到开场后。
    const title = [], start = [], later = [];
    for (const entry of entries) {
      const workshop = entry.hasAttribute('data-sa-workshop');
      const play = workshop || entry.hasAttribute('data-sa-play');
      if (direct || (!play && !(preview && entry.hasAttribute('data-sa-save')))) title.push(entry);
      else if (preview && play && (!preview.duel || (SA.RELEASE && workshop))) later.push(entry);
      else start.push(entry);
    }
    if (preview) {
      preview.ready = new Promise(resolve => { resolveSave = resolve; });
      SA.titlePreview = preview;
    }
    if (start.length) SA.gameReady = new Promise(resolve => { resolveGame = resolve; });

    const requests = new Map();
    const received = new Set();
    let loadedCount = 0;
    const totalScripts = entries.length;
    // 预取可乱序完成，进度按实际到达的文件前进，不被排在前面的大脚本卡住。
    function advance(retrying = false) {
      const completed = (received.size * 3 + loadedCount) / 4;
      setProgress(32 + (completed / totalScripts) * 66, retrying
        ? `检测到模块加载中断，正在重试 (${loadedCount + 1}/${totalScripts})…`
        : `正在加载游戏模块 (${loadedCount}/${totalScripts})…`);
    }
    function preload(group) {
      for (const entry of group) {
        const link = document.createElement('link');
        link.rel = 'preload';
        link.as = 'script';
        link.href = versionSuffix(entry.src);
        // 等预取成功才挂脚本，失败或断流时可安全换地址重试。移除已挂出的脚本并不能阻止迟到的执行。
        if (link.relList?.supports?.('preload')) {
          requests.set(entry, new Promise(resolve => {
            link.onload = () => {
              lastProgress = Date.now();
              received.add(entry);
              if (loadedCount) advance();
              resolve(true);
            };
            link.onerror = () => resolve(false);
          }));
        }
        document.head.append(link);
      }
    }
    // 同组的网络请求已经在途。每次只执行下一份脚本，失败时不会让后续模块抢跑或重复初始化。
    const execute = (entry, retry = '') => new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.async = false;
      script.src = versionSuffix(entry.src, retry);
      // 脚本自身抛错时浏览器仍会派发 load。已执行过的模块不能靠重跑来恢复。
      const onError = event => {
        if (event.filename === script.src) reject(event.error || new Error(event.message));
      };
      window.addEventListener('error', onError);
      script.onload = () => { window.removeEventListener('error', onError); resolve(true); };
      script.onerror = () => {
        window.removeEventListener('error', onError);
        script.remove();
        resolve(false);
      };
      document.head.append(script);
    });
    async function run(group) {
      for (const entry of group) {
        const src = entry.getAttribute('src');
        const pending = requests.get(entry);
        const available = !pending || await withDeadline(pending, src).catch(() => false);
        if (!available || !await withDeadline(execute(entry), src)) {
          advance(true);
          await new Promise(resolve => setTimeout(resolve, 500));
          if (!await withDeadline(execute(entry, `_r=${Date.now()}`), src))
            throw new Error('脚本加载失败：' + src);
        }
        received.add(entry);
        loadedCount++;
        advance();
      }
    }

    preload(title);
    await configuration;
    if (document.title === '') document.title = SA.Config.text('page_title');
    setProgress(32, `正在加载游戏模块 (0/${totalScripts})…`);
    await run(title);
    if (start.length) {
      const remaining = preview && Promise.all([SA.Config.preload(rules), earlyTitle && loadStyle('sa-play-style')]);
      preload(start);
      if (remaining) await remaining;
      await run(start);
      if (preview) {
        // 先排好下一批请求再放行输入，避免进场音效挤占脚本通道。
        preload(later);
        resolveSave(true);
        if (!await preview.ready) { resolveGame(false); return; }
        delete SA.titlePreview;
        await run(later);
      }
      delete SA.gameReady;
      resolveGame(true);
    }
    setProgress(100, '正在启动车间…');
  } catch (error) {
    resolveSave?.(false);
    resolveGame?.(false);
    // 已开打时，后置资源失败不盖住战场。退场时保留原刷新入口，当前阶段尚未入账。
    if (SA.current === 'battle' && !SA.titlePreview) { console.error(error); return; }
    document.getElementById('sa-boot-overlay')?.remove();
    SA.Config.fail(error?.message || String(error));
  } finally {
    clearTimeout(slowTimer);
  }
})();
