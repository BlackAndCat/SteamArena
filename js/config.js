// 可编辑内容统一从 config/*.json 加载；首页先异步预取，工具页保留同步读取接口。
(function () {
  const host = typeof window === 'undefined' ? self : window;
  // 强制横屏时，外层只管理 iframe，不迁移本地配置或启动第二份游戏。
  if (host.SA_SHELL) return;
  const page = typeof document === 'undefined' ? null : document;
  const SA = host.SA = host.SA || {};
  const source = page?.currentScript?.src || location.href;
  const preloadPage = page?.currentScript?.hasAttribute?.('data-sa-preload');
  const projectRoot = new URL('../', source);
  const cache = Object.create(null);
  // 并行连接满时，语言包可能仍在等其它展示配置让出连接。
  const waitingForData = new Set();
  const renderedKeys = new Map();
  const migrationKey = 'sa-config-migrate=';
  // 旧浏览器关卡车快照不再自动回灌；原 localStorage 内容保留供手工恢复。
  const legacyKeys = ['sa-text-steam-arena-zh-CN'];

  function legacy() {
    const data = {};
    for (const key of legacyKeys) {
      try { const value = localStorage.getItem(key); if (value) data[key] = value; }
      catch { /* 禁用本地存储时仍可读取正式配置。 */ }
    }
    return data;
  }
  function fail(message) {
    host.SA_CONFIG_ERROR = message;
    if (!page) throw new Error(message);
    const show = () => {
      page.getElementById('sa-text-startup-hide')?.remove();
      page.getElementById('sa-boot-overlay')?.remove();
      page.body.style.setProperty('opacity', '1', 'important');
      const panel = page.createElement('pre');
      panel.style.cssText = 'position:fixed;z-index:2147483647;inset:12px;padding:24px;background:#2d1010;color:white;white-space:pre-wrap;overflow:auto';
      panel.textContent = `配置加载失败：${message}\n旧作者数据仍保留；请启动 python tools/serve.py 后重试。`;
      page.body.append(panel);
    };
    if (page.body) show(); else page.addEventListener('DOMContentLoaded', show, { once: true });
    throw new Error(message);
  }
  // file 页面无法可靠写回 JSON；把旧作者缓存连同原路径交给本机服务一次迁入。
  if (page && location.protocol === 'file:') {
    if (SA.RELEASE) fail('发行包请通过发布网址或 HTTP 服务打开。');
    if (!location.href.startsWith(projectRoot.href)) fail('开发页面不在项目目录内。');
    const relative = location.href.slice(projectRoot.href.length).split(/[?#]/)[0];
    const payload = legacy();
    if (Object.keys(payload).length) payload.__returnHash = location.hash;
    const fragment = Object.keys(payload).length ? '#' + migrationKey + encodeURIComponent(JSON.stringify(payload)) : location.hash;
    location.replace('http://localhost:5173/' + relative + location.search + fragment);
    return;
  }
  // 与 release.js 共用同一回环判断。SA.LOCAL_PREVIEW 已由主入口设置，独立工具页
  // 没有加载 release.js 时再按地址兜底，避免 127.0.0.2 / IPv6 本地预览漏掉迁移。
  const localPreview = SA.LOCAL_PREVIEW === true || (SA.LOCAL_PREVIEW == null && (() => {
    const host = String(location.hostname || '').toLowerCase();
    const privateV4 = /^(10|192\.168)\./.test(host)
      || /^172\.(?:1[6-9]|2\d|3[0-1])\./.test(host);
    return location.protocol === 'file:' || host === 'localhost' || host === '::1' || host === '[::1]'
      || (/^127(?:\.\d{1,3}){3}$/.test(host) && host.split('.').every(part => Number(part) <= 255))
      || privateV4 || host.endsWith('.local');
  })());
  if (page && !SA.RELEASE && localPreview) {
    const incoming = location.hash.startsWith('#' + migrationKey) ? location.hash.slice(migrationKey.length + 1) : '';
    const httpLegacy = legacy();
    let payload = httpLegacy;
    if (incoming) {
      try { payload = { ...JSON.parse(decodeURIComponent(incoming)), __shadow: httpLegacy }; }
      catch { fail('旧作者数据片段无法解析。'); }
    }
    if (Object.keys(payload).length) {
      const request = new XMLHttpRequest();
      request.open('POST', '/__config/migrate', false);
      request.setRequestHeader('Content-Type', 'application/json');
      try { request.send(JSON.stringify(payload)); }
      catch (error) { fail('旧作者数据迁入失败：' + error.message); }
      if (request.status !== 200) fail('旧作者数据迁入失败：' + (request.responseText || request.status));
      if (incoming) history.replaceState(null, '', location.pathname + location.search + (payload.__returnHash || ''));
    }
  }
  SA.Config = {
    // 首页预取与工具页同步读取共用同一种语言选择顺序，避免先取错误的包再同步补读。
    language(manifest) {
      const find = id => manifest.locales.find(language => language.id === id);
      let remembered;
      try { remembered = localStorage.getItem(manifest.storageKey); }
      catch { /* 禁止存储时仍支持网址中的语言。 */ }
      return find(new URL(location.href).searchParams.get('lang')) || find(remembered) || find(manifest.defaultLocale);
    },
    // 首页启动前并行填充缓存，随后既有脚本仍可用 get 同步取得配置对象。
    // 不改变旧数据迁入的先后关系：执行到这里时，迁移 POST 已经完成。
    // 弱网或代理缓存异常时自动重试，并可选回调实时进度。
    preload(names, onProgress, urgent = false, onTransfer) {
      let done = 0;
      const total = names.length;
      const fetchOne = (name, attempt) => new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        const params = [];
        if (SA.RELEASE && SA.RELEASE_VERSION) params.push('v=' + encodeURIComponent(SA.RELEASE_VERSION));
        if (attempt > 0) params.push('r=' + attempt + '_' + Date.now());
        const suffix = params.length ? '?' + params.join('&') : '';
        request.open('GET', new URL('config/' + name + '.json' + suffix, projectRoot).href, true);
        // XHR 的 timeout 从 send 起算。首屏首次请求在同批配置都没有进度时才提前重试；
        // 收到数据后只看自己最后一次进度，避免大文件在慢网下反复下载到一半。
        const started = performance.now();
        const extend = () => { request.timeout = performance.now() - started + 6000; };
        request.timeout = 20000;
        if (urgent && !attempt) {
          extend();
          waitingForData.add(extend);
          request.onloadend = () => waitingForData.delete(extend);
        }
        request.onprogress = event => {
          // 仅使用服务器明确给出总长的响应。压缩流或分块传输没有总长时，仍以解析完成为准。
          if (event?.lengthComputable && event.total > 0) onTransfer?.(name, Math.min(1, event.loaded / event.total));
          waitingForData.delete(extend);
          request.timeout = performance.now() - started + 20000;
          for (const notify of waitingForData) notify();
        };
        if (!SA.RELEASE || attempt > 0) request.setRequestHeader('Cache-Control', 'no-cache');
        request.onload = () => {
          if (request.status !== 200) { reject(new Error(`${name}.json：HTTP ${request.status}`)); return; }
          try { cache[name] = JSON.parse(request.responseText); }
          catch { reject(new Error(`${name}.json 不是有效 JSON。`)); return; }
          resolve(cache[name]);
        };
        request.onerror = () => reject(new Error(`${name}.json：网络请求失败。`));
        request.ontimeout = () => reject(new Error(`${name}.json：请求超时。`));
        request.send();
      });
      return Promise.all(names.map(async name => {
        if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error('非法配置名：' + name);
        if (cache[name]) { done++; onProgress?.(done, total, name); return cache[name]; }
        let lastErr;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const data = await fetchOne(name, attempt);
            done++;
            onProgress?.(done, total, name);
            return data;
          } catch (err) {
            lastErr = err;
            if (attempt < 2) await new Promise(r => setTimeout(r, 400 * (attempt + 1)));
          }
        }
        throw lastErr;
      }));
    },
    // 异步引导发生配置或脚本错误时，沿用现有可见错误提示和旧数据保留行为。
    fail,
    get(name) {
      if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error('非法配置名：' + name);
      if (cache[name]) return cache[name];
      const request = new XMLHttpRequest();
      const suffix = SA.RELEASE && SA.RELEASE_VERSION ? '?v=' + encodeURIComponent(SA.RELEASE_VERSION) : '';
      request.open('GET', new URL('config/' + name + '.json' + suffix, projectRoot).href, false);
      if (!SA.RELEASE) request.setRequestHeader('Cache-Control', 'no-cache');
      request.send();
      if (request.status !== 200) fail(`${name}.json：HTTP ${request.status}`);
      try { return cache[name] = JSON.parse(request.responseText); }
      catch { return fail(`${name}.json 不是有效 JSON。`); }
    },
    replace(name, data) { cache[name] = data; return data; },
    clear(name) { if (name) delete cache[name]; else for (const key of Object.keys(cache)) delete cache[key]; },
    // 模板只替换显式编号占位符；作者编辑器可按 key 保存完整原模板。
    text(key, ...args) {
      const template = this.get('ui').messages[key];
      if (typeof template !== 'string') throw new Error('缺少界面文案：' + key);
      const rendered = template.replace(/\{\{(\d+)\}\}/g, (_, index) => String(args[+index]));
      const previous = renderedKeys.get(rendered);
      renderedKeys.set(rendered, previous === undefined || previous === key ? key : null);
      SA.Text?.registerUi?.(key, rendered, template, args);
      return rendered;
    },
    keyForText(rendered) { return renderedKeys.get(String(rendered)) || null; },
  };
  if (page && !preloadPage && page.title === '') page.title = SA.Config.text('page_title');
})();
