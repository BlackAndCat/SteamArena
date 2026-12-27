// 首页加载引导：配置并行请求 + 统一版本缓存控制 + 并行下载按序执行；避免 40 次串行等待与 Edge 新旧缓存混搭。
(async function () {
  // file 页面由 config.js 迁往本机 HTTP 服务，当前页面不再继续初始化。
  if (!window.SA?.Config) return;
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
    if (bootSlow && document.getElementById('sa-boot-overlay')) bootSlow.hidden = false;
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

  try {
    const configNames = ['rules', 'ui', 'text', 'modules', 'content', 'stage-cars', 'hulls', 'i18n', 'notice'];
    setProgress(5, `正在加载配置 (0/${configNames.length})…`);
    // 配置是后续执行的前置条件，先发起请求并带超时重试。
    const configuration = SA.Config.preload(configNames, (done, total) => {
      setProgress(5 + (done / total) * 25, `正在加载配置 (${done}/${total})…`);
    });
    // 预加载脚本使用与实际挂载完全一致的带版本号 URL，防止 Edge 混用早期旧缓存或重复下载。
    const resolvedUrls = entries.map(entry => versionSuffix(entry.src));
    for (const href of resolvedUrls) {
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'script';
      link.href = href;
      document.head.append(link);
    }
    await configuration;
    if (document.title === '') document.title = SA.Config.text('page_title');

    // 浏览器规范：同时挂载多个 async = false 的动态脚本会并发下载、并严格按插入顺序依次执行，
    // 彻底消除 40 次串行等待往返，显著缩短公网与 Edge 首次加载时间。
    let loadedCount = 0;
    const totalScripts = entries.length;
    setProgress(32, `正在加载游戏模块 (0/${totalScripts})…`);

    const mountBatch = (startIndex, retryBust = '') => new Promise((resolve, reject) => {
      const slice = entries.slice(startIndex);
      if (!slice.length) { resolve(); return; }
      let remaining = slice.length;
      let failed = null;
      const scripts = [];
      slice.forEach((entry, offset) => {
        const idx = startIndex + offset;
        const script = document.createElement('script');
        script.async = false;
        script.src = retryBust ? versionSuffix(entry.src, retryBust) : resolvedUrls[idx];
        script.onload = () => {
          if (failed) return;
          loadedCount = Math.max(loadedCount, idx + 1);
          setProgress(32 + (loadedCount / totalScripts) * 66, `正在加载游戏模块 (${loadedCount}/${totalScripts})…`);
          if (--remaining === 0) resolve();
        };
        script.onerror = () => {
          if (failed) return;
          failed = { idx, src: entry.getAttribute('src') };
          // 清理尚未执行的后续脚本，避免乱序执行。
          for (const node of scripts.slice(offset)) node.remove();
          reject(failed);
        };
        scripts.push(script);
        document.head.append(script);
      });
    });

    try {
      await mountBatch(0);
    } catch (firstErr) {
      // 弱网或代理半包缓存导致某脚本失败时，从失败位置起带防缓存参数重拉剩余脚本。
      setProgress(35 + (firstErr.idx / totalScripts) * 60, `检测到模块加载中断，正在重试 (${firstErr.idx + 1}/${totalScripts})…`);
      await new Promise(r => setTimeout(r, 500));
      try {
        await mountBatch(firstErr.idx, `_r=${Date.now()}`);
      } catch (secondErr) {
        throw new Error('脚本加载失败：' + (secondErr?.src || firstErr?.src || 'unknown'));
      }
    }
    setProgress(100, '正在启动车间…');
  } catch (error) {
    clearTimeout(slowTimer);
    document.getElementById('sa-boot-overlay')?.remove();
    SA.Config.fail(error?.message || String(error));
  } finally {
    clearTimeout(slowTimer);
  }
})();
