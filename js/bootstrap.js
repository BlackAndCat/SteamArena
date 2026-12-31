// 首页先准备真实存档与标题，再在后台接上车间和战斗。各组并行预取，执行顺序仍由首页清单决定。
(async function () {
  if (window.SA_SHELL) return;
  const gate = document.getElementById('sa-entry');
  if (gate?.dataset.started) return;
  if (gate) gate.dataset.started = '1';
  window.SA = window.SA || {};
  const initial = [...document.querySelectorAll('link[data-sa-entry]')];
  const entries = [...document.querySelectorAll('script[type="application/x-sa-script"][src]')];
  const bootBar = document.getElementById('sa-boot-bar');
  const bootText = document.getElementById('sa-boot-text');
  // 进度条还会移到菜单和转场。首屏文案离开后继续使用同一个无障碍名称。
  if (bootBar && bootText) bootBar.setAttribute('aria-label', bootText.textContent);
  const bootSlow = document.getElementById('sa-boot-slow');
  const bootRetry = document.getElementById('sa-boot-retry');
  // 断流重试沿用该资源已显示的进度。下载和执行都完成后才能填满整条。
  let shown = 2;
  const setProgress = (pct, text) => {
    if (bootBar && Math.round(pct) > shown) {
      shown = Math.min(100, Math.round(pct));
      bootBar.style.width = shown + '%';
      bootBar.setAttribute('aria-valuenow', shown);
    }
    if (bootText && text) bootText.textContent = text;
  };
  if (bootRetry) {
    bootRetry.onclick = () => {
      const next = new URL(location.href);
      next.searchParams.set('_reload', String(Date.now()));
      location.replace(next.href);
    };
  }
  const slowTimer = setTimeout(() => {
    if (bootSlow) bootSlow.hidden = false;
  }, 10000);

  const versionSuffix = (src, extra = '') => {
    if (starting || !SA.RELEASE || !SA.RELEASE_VERSION) return extra ? `${src}${src.includes('?') ? '&' : '?'}${extra}` : src;
    const url = new URL(src, location.href);
    url.searchParams.set('v', SA.RELEASE_VERSION);
    if (extra) {
      for (const [k, v] of new URLSearchParams(extra)) url.searchParams.set(k, v);
    }
    return url.href;
  };

  // 同批预取共用起点。若多份文件一起断流，轮到下一份时不再从头等一轮。
  // 已挂到页面的脚本单独等执行结果，超时也不能重跑，以免迟到后重复初始化。
  const now = () => window.performance?.now?.() ?? Date.now();
  const batchClock = (limit = 20000) => ({ last: now(), limit });
  function withDeadline(promise, src, batch = batchClock()) {
    return new Promise((resolve, reject) => {
      let timer;
      const check = () => {
        const remaining = batch.limit - (now() - batch.last);
        if (remaining > 0) timer = setTimeout(check, remaining);
        else reject(new Error('脚本加载失败：' + src));
      };
      check();
      promise.then(value => { clearTimeout(timer); resolve(value); }, err => { clearTimeout(timer); reject(err); });
    });
  }

  let resolveGame, resolveSave, starting = true;
  try {
    const requests = new Map();
    const received = new Set();
    let loadedCount = 0;
    // 同组的网络请求已经在途。每次只执行下一份脚本，失败时不会让后续模块抢跑或重复初始化。
    const execute = (entry, retry = '') => new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.async = false;
      script.src = versionSuffix(entry.src || entry.href, retry);
      if (entry.hasAttribute('data-sa-preload')) script.setAttribute('data-sa-preload', '');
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

    // HTML 已经并行预取入口。沿用同一套脚本顺序和断流恢复，横屏外壳与本地文件跳转到此为止。
    if (initial.length) {
      preload(initial, batchClock(6000));
      await run(initial);
    }
    if (window.SA_SHELL || !SA.Config) return;
    // 桌面壳先处理本地镜像与云端版本，再让标题预读和正式读档看到同一份数据。
    if (SA.Platform.ready) await SA.Platform.ready;
    starting = false;
    const url = new URL(location.href);
    // 只给本地开发清单插入自由赛。正式域名不预取工具脚本，首页的静态依赖也不包含它。
    if (SA.LOCAL_PREVIEW && !SA.RELEASE) {
      const free = document.createElement('script');
      free.src = 'tools/free-arena.js';
      free.setAttribute('data-sa-workshop', '');
      entries.unshift(free);
      // 只有明确指定画稿的本地试驾才加载比稿画笔，发行清单与普通入口均不引用它。
      if (/^[12]$/.test(url.searchParams.get('feel'))) {
        for (const [key, file] of [['chem', 'tools/chem-view.js'], ['scenery', 'tools/scenery-view.js']]) {
          const take = url.searchParams.get(key);
          if (!['a', 'b', 'c'].includes(take)) continue;
          const pen = document.createElement('script');
          pen.src = file;
          pen.setAttribute('data-sa-workshop', '');
          entries.unshift(pen);
          if (key === 'chem') SA.chemPreview = take;
          else SA.sceneryPreview = take;
        }
      }
    }
    const totalScripts = entries.length;

    // 标题皮肤从 HTML 开始下载。能提前显示菜单时，完整样式和剩余模块在标题挂好后才下载。
    // 文字编辑及直达战斗仍需在初始化前取得完整样式。
    async function loadStyle(id, batch, retry = false) {
      const sheet = document.getElementById(id);
      if (!sheet) return;
      const loaded = new Promise((resolve, reject) => {
        sheet.onload = resolve;
        sheet.onerror = () => reject(new Error(sheet.href));
        if (retry) sheet.href += (sheet.href.includes('?') ? '&' : '?') + '_r=' + Date.now();
        else {
          sheet.rel = 'stylesheet';
          if (sheet.dataset.href) sheet.href = sheet.dataset.href;
        }
      });
      try {
        await withDeadline(loaded, sheet.href, batch);
        if (batch) batch.last = now();
        // 完整皮肤接管后撤下临时通用规则，旧浏览器也无需等整份车间样式才能操作标题。
        if (id === 'sa-play-style') document.getElementById('sa-boot-controls')?.remove();
      } catch (error) {
        if (retry) throw error;
        await loadStyle(id, undefined, true);
      }
    }
    const direct = !SA.RELEASE && (url.searchParams.has('feel') || url.hash.startsWith('#sandbox='));
    // 这里只决定能提前显示哪些按钮，不推算轮次、不迁移或写入。第三胜后的跳过资格
    // 依赖当前赛程，用 null 留待正式读档确认。作者入口和无法识别的存档仍走原路径。
    function previewTitle() {
      if (direct || url.searchParams.has('editText')) return null;
      // 浏览器拒绝读取时，正式读档会从临时序战开始。这里沿用同一入口，仍要在操作前
      // 重新读档校验，避免权限恢复后把回访玩家当成新玩家。
      let raw;
      try { raw = SA.Platform.storage.getItem(SA.Platform.keys.save); }
      catch { raw = null; }
      if (raw === null) return { duel: true, skip: true };
      try {
        const save = JSON.parse(raw), camp = save?.camp, opening = save?.opening;
        if (save?.formatVersion !== SA.Platform.saveVersion || !Array.isArray(save.vehicle?.body) || !camp || typeof camp !== 'object' || Array.isArray(camp)) return null;
        if (opening?.phase === 'duel') return !opening.skipped && camp.ch === 0 && camp.st === 0 && !camp.done
          ? { duel: true, skip: true } : null;
        if (opening && opening.phase !== 'build' && opening.phase !== 'complete') return null;
        if (!opening || opening.skipped) return { duel: false, skip: false };
        // 赛程字段不完整时不提前开放跳过，正式读档负责校验所有字段。
        if (!Number.isInteger(camp.ch) || !Number.isInteger(camp.st)) return { duel: false, skip: null };
        if (camp.ch === 0) return { duel: false, skip: true };
        return { duel: false, skip: camp.leagueIntro ? false : null };
      } catch { return null; }
    }
    const preview = previewTitle();
    const titleBatch = batchClock(preview ? 6000 : 20000);
    // 线上即使要先核对存档也不等公告。作者入口与本地编排仍检查完整配置。
    const optionalNotice = SA.RELEASE && !url.searchParams.has('editText');
    const display = optionalNotice ? ['ui', 'text'] : ['ui', 'text', 'notice'];
    const rules = ['rules', 'modules', 'content', 'stage-cars', 'hulls'];
    const configNames = preview ? display : display.concat(rules);
    let configured = 0;
    const total = configNames.length + 1;
    setProgress(5, `正在加载配置 (0/${total})…`);
    // 配置按文件数计，每个文件有总长时再细分。语言清单和实际语言包合算一份。
    const transfers = new Map();
    function transfer(name, fraction) {
      transfers.set(name, Math.max(transfers.get(name) || 0, fraction));
      let units = 0;
      for (const value of transfers.values()) units += value;
      setProgress(5 + units / total * 25);
    }
    const progress = name => {
      titleBatch.last = now();
      configured++;
      transfer(name, 1);
      setProgress(shown, `正在加载配置 (${configured}/${total})…`);
    };
    // 语言清单很小，先发起。所选语言包能与大配置重叠，英文首页无需同步 GET。
    const language = SA.Config.preload(['i18n'], null, true).then(async ([manifest]) => {
      const file = SA.Config.language(manifest).file;
      if (file) await SA.Config.preload([file], null, true, transfer);
      progress(file || 'i18n');
    });
    const configuration = Promise.all([language, SA.Config.preload(configNames, (_, __, name) => progress(name), !!preview, transfer),
      loadStyle('sa-style', preview ? titleBatch : batchClock(6000)), !preview && loadStyle('sa-play-style')]);
    if (optionalNotice) {
      SA.noticeReady = SA.Config.preload(['notice'], null, true).then(
        ([notice]) => !!notice?.version, error => { console.warn(error); return false; });
    }

    // 清单内顺序不变。回访者先完成存档校验以显示准确轮次、允许重开，然后取其余模块。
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

    // 预取可乱序完成，进度按实际到达的文件前进，不被排在前面的大脚本卡住。
    let prepared = 0;
    function advance(retrying = false) {
      const completed = (received.size * 3 + loadedCount) / 4;
      setProgress(32 + ((completed + prepared) / (totalScripts + (preview ? rules.length : 0))) * 66, retrying
        ? `检测到模块加载中断，正在重试 (${loadedCount + 1}/${totalScripts})…`
        : `正在加载游戏模块 (${loadedCount}/${totalScripts})…`);
    }
    function preload(group, batch = batchClock()) {
      for (const entry of group) {
        const link = document.createElement('link');
        link.rel = 'preload';
        link.as = 'script';
        link.href = versionSuffix(entry.src || entry.href);
        // 等预取成功才挂脚本，失败或断流时可安全换地址重试。移除已挂出的脚本并不能阻止迟到的执行。
        if (link.relList?.supports?.('preload')) {
          const ready = new Promise(resolve => {
            link.onload = () => {
              // 补取已开始时，迟到的原预取不再重置同批其余断流文件的计时。
              if (!requests.delete(entry)) return;
              batch.last = now();
              if (!initial.includes(entry)) {
                received.add(entry);
                if (loadedCount) advance();
              }
              resolve(true);
            };
            link.onerror = () => resolve(false);
          });
          requests.set(entry, { ready, batch });
        }
        document.head.append(link);
      }
    }
    async function run(group) {
      for (const entry of group) {
        const src = entry.getAttribute('src') || entry.getAttribute('href');
        // 只在显式的开发候选中加载音效库的内部依赖。清单顺序、预取和进度数字沿用原入口。
        if (!starting && !SA.RELEASE && src === 'js/audio.js' && url.searchParams.get('audioLab') === '1') {
          for (const name of ['audio-mix', 'audio-actions', 'audio-lab']) {
            const dependency = document.createElement('script');
            dependency.src = 'js/' + name + '.js';
            if (!await withDeadline(execute(dependency), dependency.src)) throw Error(dependency.src);
          }
        }
        const pending = requests.get(entry);
        const available = !pending || await withDeadline(pending.ready, src, pending.batch).catch(() => {
          requests.delete(entry);
          return null;
        });
        if (!available || !await withDeadline(execute(entry), src)) {
          if (!starting) advance(true);
          // 明确报错时稍后重试。断流已经等完整个停滞期，同批超时的文件不再逐个多等。
          if (available !== null) await new Promise(resolve => setTimeout(resolve, 500));
          if (!await withDeadline(execute(entry, `_r=${Date.now()}`), src))
            throw new Error('脚本加载失败：' + src);
        }
        if (starting) continue;
        received.add(entry);
        loadedCount++;
        advance();
      }
    }

    preload(title, titleBatch);
    await configuration;
    if (document.title === '') document.title = SA.Config.text('page_title');
    setProgress(32, `正在加载游戏模块 (0/${totalScripts})…`);
    await run(title);
    if (start.length) {
      const batch = batchClock();
      const remaining = preview && Promise.all([
        SA.Config.preload(rules, done => { batch.last = now(); prepared = done; advance(); }, true),
        loadStyle('sa-play-style', batch),
      ]);
      preload(start, batch);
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
    // 订阅是独立会话。网络延迟、坏包或取消订阅都不阻塞开战，不向原版目录写任何记录。
    if (SA.Platform.workshopAvailable) SA.workshopReady = SA.ModRuntime.fromSubscriptions();
    setProgress(100, '正在启动车间…');
  } catch (error) {
    if (starting) {
      if (bootSlow) bootSlow.hidden = false;
      console.error(error);
      return;
    }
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
