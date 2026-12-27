(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const categories = {
    mobility: '底盘', control: '操控', structure: '结构', energy: '动力',
    cooling: '冷却', firepower: '火力', ram: '撞击', ingot: '稀有材料',
    quad_variant: '专属四足', trophy_weapon: '定制唯一武器',
    workshop: '车间线', driver: '车手线',
    T1: 'T1 启蒙制式', T2: 'T2 正规制式', T3: 'T3 皇家主力', T4: 'T4 帝国巨舰', T5: 'T5 终局特许',
  };
  const TAB_KEYS = ['modules', 'uniques', 'hulls', 'skills'];
  const rowsByKey = new Map();
  const tabRows = { modules: [], uniques: [], hulls: [], skills: [] };
  let activeTab = 'modules';
  let useLegacyApi = false;
  const rowKey = item => `${item.kind}:${item.id}`;
  const pending = row => row.busy || row.conflict || row.input.value !== row.base;
  const changed = row => row.input.value !== row.original || row.edited;
  const draftPrefix = 'steam-arena:desc:pending:';
  const pageKey = draftPrefix + crypto.randomUUID() + ':';
  const legacyKey = 'steam-arena-module-desc-edits-v1';
  let loading = false, loadError = '', revision = 0, savedAt = '';

  const modDesc = m => (m && (m.desc !== undefined ? m.desc : (m.descTemplate || ''))) || '';

  async function fetchJson(url) {
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  // 兼容旧版尚未重启的 tools/serve.py：当 /__copy/catalog 返回 404 时直接读取 config/*.json 组装四页签。
  async function loadCatalogFallback() {
    const [mods, hulls, rules, content] = await Promise.all([
      fetchJson('../config/modules.json'),
      fetchJson('../config/hulls.json'),
      fetchJson('../config/rules.json'),
      fetchJson('../config/content.json'),
    ]);
    const defaults = mods.factory?.MODULES || {};
    const modulesList = [];
    for (const key of mods.MODULE_ORDER || []) {
      const m = mods.MODULES?.[key];
      if (!m || m.retired || m.knight || key.startsWith('leg_') || key === 'biped' || key === 'mech_helm') continue;
      modulesList.push({
        kind: 'module', id: key, name: m.name, cat: m.cat,
        desc: modDesc(m), original: modDesc(defaults[key]), mech: m.mechDesc || '',
      });
    }
    for (const [key, info] of Object.entries(mods.INGOTS || {})) {
      modulesList.push({
        kind: 'ingot', id: key, name: info.name || key, cat: 'ingot',
        desc: info.desc || '', original: info.mechDesc || '', mech: info.mechDesc || '',
      });
    }
    const uniquesList = [];
    for (const v of mods.LEG_VARIANTS || []) {
      if (v.id !== 'quad') continue;
      uniquesList.push({
        kind: 'variant', id: v.key, name: v.name || v.key, cat: 'quad_variant',
        desc: v.desc || '', original: '', bonuses: v.bonuses || {},
      });
    }
    for (const line of content.SIDE_LINES || []) {
      for (const ep of line.episodes || []) {
        for (const item of ep.rewardItems || []) {
          if (!item.tuning) continue;
          uniquesList.push({
            kind: 'trophy', id: item.key, name: item.name || item.key, cat: 'trophy_weapon',
            desc: item.desc || '', original: item.mechDesc || '', mech: item.mechDesc || '', tuning: item.tuning || {},
          });
        }
      }
    }
    const hullsList = (hulls.hulls || []).map(hull => {
      const env = hull.envelope || {};
      const loadStr = hull.loadKg ? `${(hull.loadKg / 1000).toFixed(1)} t` : '无限制';
      return {
        kind: 'hull', id: hull.id, name: hull.name || hull.id, nameEn: hull.nameEn || '',
        cat: `T${hull.tier || 1}`, faction: hull.faction || '',
        spec: `T${hull.tier || 1} · ${env.cols || 0}×${env.rows || 0} 格 · 承重 ${loadStr}`,
        desc: hull.desc || '', original: '', bonuses: hull.bonuses || {},
      };
    });
    const skillsList = [];
    const tree = rules.upgradeTree || {};
    for (const [branch, lk] of [['workshop', 'workshopNodes'], ['driver', 'driverNodes']]) {
      for (const node of tree[lk] || []) {
        skillsList.push({
          kind: 'skill', branch, id: node.id,
          name: `${node.icon || ''} ${node.name || node.id}`.trim(),
          cat: branch, desc: node.flavor || '', original: node.desc || '',
          node: { maxLv: node.maxLv || 5, perLv: node.perLv || {}, milestone: node.milestone || null },
        });
      }
    }
    return { modules: modulesList, uniques: uniquesList, hulls: hullsList, skills: skillsList };
  }

  // 兼容旧版 tools/serve.py 的保存路径：module 走 /__modules/save，其余走 /__config/save 并做同口径冲突核对。
  async function saveViaLegacy(row, desc) {
    if (row.kind === 'module') {
      const response = await fetch('/__modules/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ id: row.id, expectedDesc: row.base, changes: { desc } }),
        signal: AbortSignal.timeout(12000),
      });
      const data = await response.json();
      if (response.status === 409) return { conflict: true, remote: data.desc };
      if (!response.ok || !data.ok) throw new Error(data.error || '后台未确认');
      return { ok: true };
    }
    const cfgName = row.kind === 'hull' ? 'hulls'
      : row.kind === 'skill' ? 'rules'
      : row.kind === 'trophy' ? 'content' : 'modules';
    const data = await fetchJson(`../config/${cfgName}.json`);
    let target = null, field = 'desc';
    if (row.kind === 'ingot') {
      target = data.INGOTS?.[row.id];
    } else if (row.kind === 'variant') {
      target = (data.LEG_VARIANTS || []).find(v => v.key === row.id);
    } else if (row.kind === 'trophy') {
      for (const line of data.SIDE_LINES || []) {
        for (const ep of line.episodes || []) {
          for (const it of ep.rewardItems || []) if (it.key === row.id) target = it;
        }
      }
    } else if (row.kind === 'hull') {
      target = (data.hulls || []).find(h => h.id === row.id);
    } else if (row.kind === 'skill') {
      field = 'flavor';
      for (const lk of ['workshopNodes', 'driverNodes']) {
        for (const node of data.upgradeTree?.[lk] || []) if (node.id === row.id) target = node;
      }
    }
    if (!target) throw new Error('目标条目不存在');
    const cur = target[field] || '';
    if (cur === desc) return { ok: true };
    if (cur !== row.base) return { conflict: true, remote: cur };
    target[field] = desc;
    const res = await fetch('/__config/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ name: cfgName, data }),
      signal: AbortSignal.timeout(12000),
    });
    const out = await res.json();
    if (!res.ok || !out.ok) throw new Error(out.error || '后台未确认');
    return { ok: true };
  }

  function autoRuleSummary(item) {
    const rt = window.SA?.RulesText;
    if (item.kind === 'skill' && item.node && rt) {
      return { title: '代码自动生成效果（只读 · 来自 config/rules.json）', body: rt.describeSkillNode(item.node, { lang: 'zh' }) };
    }
    if (item.kind === 'hull' && rt) {
      const bonusLines = rt.formatBonusLines(item.bonuses, 'zh');
      const parts = [item.spec || '', ...(bonusLines.length ? bonusLines.map(x => `• ${x}`) : ['（暂无额外加成）'])].filter(Boolean);
      return { title: '车体规格与代码加成（只读 · 来自 config/hulls.json）', body: parts.join('\n') };
    }
    if (item.kind === 'variant' && rt) {
      const bonusLines = rt.formatBonusLines(item.bonuses, 'zh');
      return bonusLines.length
        ? { title: '专属四足特性加成（只读 · 来自 config/modules.json）', body: bonusLines.map(x => `• ${x}`).join('\n') }
        : null;
    }
    if (item.kind === 'trophy' && rt) {
      const tune = rt.formatTrophyTuning(item.tuning, 'zh');
      const text = [tune, item.mech].filter(Boolean).join('\n');
      return text ? { title: '定制武器机制参数（只读 · 来自 config/content.json）', body: text } : null;
    }
    if (item.mech) {
      return { title: '机制说明参考（只读）', body: item.mech };
    }
    return null;
  }

  function backup(row) {
    try {
      if (pending(row)) localStorage.setItem(pageKey + row.key, row.input.value);
      else localStorage.removeItem(pageKey + row.key);
      row.noBackup = false;
    } catch { row.noBackup = true; }
  }

  function recover() {
    const drafts = [];
    function legacy(raw) {
      try {
        for (const [id, value] of Object.entries(JSON.parse(raw))) drafts.push({ keyStr: `module:${id}`, value });
      } catch { /* 忽略旧格式 */ }
    }
    if (location.hash.startsWith('#recover=')) {
      try { legacy(decodeURIComponent(location.hash.slice(9))); } catch {}
      history.replaceState(null, '', location.pathname + location.search);
    }
    try {
      legacy(localStorage.getItem(legacyKey) || '{}');
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(draftPrefix)) {
          const rest = key.slice(draftPrefix.length);
          const idx = rest.indexOf(':');
          const idPart = idx >= 0 ? rest.slice(idx + 1) : rest;
          const keyStr = idPart.includes(':') ? idPart : `module:${idPart}`;
          drafts.push({ keyStr, value: localStorage.getItem(key), storageKey: key });
        }
      }
    } catch {}
    const seen = new Set();
    for (const { keyStr, value, storageKey } of drafts) {
      const row = rowsByKey.get(keyStr);
      if (!row || typeof value !== 'string') continue;
      if (value === row.base) {
        if (storageKey) localStorage.removeItem(storageKey);
        continue;
      }
      const token = JSON.stringify([keyStr, value]);
      if (seen.has(token)) continue;
      seen.add(token);
      const box = document.createElement('div');
      box.className = 'notice';
      box.innerHTML = '<strong></strong><p class="text"></p><details><summary>对照后台内容</summary><p class="text"></p></details>' +
        '<div class="row"><button>使用这份旧稿</button><button>暂不使用</button></div>';
      box.querySelector('strong').textContent = row.name;
      box.querySelector('p').textContent = value || '（空白）';
      const details = box.querySelector('details');
      details.ontoggle = () => { details.querySelector('p').textContent = row.base || '（空白）'; };
      const [use, skip] = box.querySelectorAll('button');
      skip.onclick = () => {
        box.remove();
        $('#recovery').hidden = !$('#drafts').childElementCount;
      };
      use.onclick = () => {
        if (pending(row) && !confirm('这条说明还有未保存的输入。用旧稿替换当前输入？')) return;
        skip.click();
        switchTab(row.tab);
        reset();
        row.input.value = value;
        edit(row);
        row.el.scrollIntoView({ block: 'center' });
        row.input.focus({ preventScroll: true });
      };
      $('#drafts').append(box);
    }
    $('#recovery').hidden = !$('#drafts').childElementCount;
  }

  function fit(input) {
    if (!input.offsetWidth) return;
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight + 2}px`;
  }

  function showRow(row) {
    const { el, input, error, conflict, busy } = row;
    const state = el.querySelector('.state');
    el.querySelector('.length').textContent = `${[...input.value].length} 字` +
      (/\{[A-Z][A-Z0-9_.]*\}/.test(input.value) ? ' · 花括号内为动态数值' : '');
    state.classList.toggle('warn', conflict || !!error);
    state.textContent = conflict ? '需要核对' : error || (busy ? '正在保存…' : pending(row) ? '待保存' :
      row.edited ? '本次已保存' : !input.value.trim() ? '空白' : input.value !== row.original && row.original ? '已修改' : '');
    el.querySelector('.conflict').hidden = !conflict;
    if (conflict) el.querySelector('.conflict p').textContent = row.remote || '（空白）';
  }

  function populateCategories() {
    const sel = $('#category');
    const prev = sel.value;
    sel.innerHTML = '<option value="">全部分类</option>';
    const seen = new Set();
    for (const row of tabRows[activeTab] || []) {
      if (!row.cat || seen.has(row.cat)) continue;
      seen.add(row.cat);
      sel.add(new Option(categories[row.cat] || row.cat, row.cat));
    }
    sel.value = seen.has(prev) ? prev : '';
  }

  function updateTabCounts() {
    for (const btn of document.querySelectorAll('.tabbtn')) {
      const t = btn.dataset.tab;
      const list = tabRows[t] || [];
      btn.querySelector('small').textContent = `(${list.length})`;
      const isAct = t === activeTab;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    }
  }

  function refresh() {
    const search = $('#search').value.trim().toLowerCase(), cat = $('#category').value, filter = $('#filter').value;
    let visible = 0, unsaved = 0, conflicts = 0, errors = 0, edits = 0;
    for (const row of rowsByKey.values()) {
      if (pending(row)) unsaved++;
      if (row.conflict) conflicts++;
      if (row.error) errors++;
      if (changed(row)) edits++;
      const inTab = row.tab === activeTab;
      const hay = `${row.name} ${row.id} ${row.autoText || ''} ${row.input.value}`.toLowerCase();
      const matches = inTab && (!cat || cat === row.cat) && (!search || hay.includes(search)) &&
        (filter === 'all' || (filter === 'empty' && !row.input.value.trim()) ||
          (filter === 'edited' && row.input.value !== row.original) ||
          (filter === 'session' && row.edited) || (filter === 'pending' && pending(row)));
      const hidden = !matches && !(inTab && document.activeElement === row.input);
      if (!hidden) visible++;
      if (hidden !== row.el.hidden) {
        row.el.hidden = hidden;
        if (!hidden) fit(row.input);
      }
    }
    const tabTotal = (tabRows[activeTab] || []).length;
    $('#count').textContent = tabTotal ? `${visible} / ${tabTotal} 条` : '';
    $('#empty').hidden = !!visible || !tabTotal;
    $('#export').disabled = !edits;
    $('#save').textContent = loadError || errors ? '重试' : '立即保存';
    const sync = $('#sync');
    sync.classList.toggle('warn', !!(loadError || conflicts || errors));
    sync.textContent = conflicts ? `${conflicts} 条同时被修改，请核对` : errors ? `${errors} 条保存失败` :
      loadError || (unsaved ? `${unsaved} 条待保存` : savedAt ? `已保存到后台 · ${savedAt}` : '已连接后台');
  }

  function accept(row, text) {
    row.base = text;
    row.conflict = false;
    row.error = '';
    if (row.input.value !== text) {
      row.input.value = text;
      fit(row.input);
    }
    row.before = text;
    backup(row);
    showRow(row);
  }

  function receive(row, text) {
    if (row.busy || row.composing) return;
    if (!pending(row) || row.input.value === text) {
      if (text !== row.base || row.conflict) {
        row.edited = false;
        accept(row, text);
      }
    } else if (row.conflict || text !== row.base) {
      row.remote = text;
      row.conflict = true;
      showRow(row);
    }
  }

  async function save(row) {
    clearTimeout(row.timer);
    if (row.busy || row.conflict || row.composing || !pending(row)) return;
    const desc = row.input.value;
    row.busy = true;
    row.error = '';
    showRow(row);
    try {
      let handled = false;
      if (!useLegacyApi) {
        const response = await fetch('/__copy/save', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
          body: JSON.stringify({ kind: row.kind, id: row.id, expectedDesc: row.base, desc }),
          signal: AbortSignal.timeout(12000),
        });
        if (response.status === 404) {
          useLegacyApi = true;
        } else {
          handled = true;
          const data = await response.json();
          if (response.status === 409) {
            row.remote = data.desc;
            row.conflict = row.input.value !== row.remote;
            if (!row.conflict) row.base = row.remote;
          } else {
            if (!response.ok || !data.ok || data.id !== row.id) throw new Error(data.error || '后台未确认');
            row.base = desc;
            savedAt = new Date().toLocaleTimeString('zh-CN', { hour12: false });
          }
        }
      }
      if (!handled) {
        const res = await saveViaLegacy(row, desc);
        if (res.conflict) {
          row.remote = res.remote;
          row.conflict = row.input.value !== row.remote;
          if (!row.conflict) row.base = row.remote;
        } else {
          row.base = desc;
          savedAt = new Date().toLocaleTimeString('zh-CN', { hour12: false });
        }
      }
    } catch (error) {
      row.error = `${error.message} · ${row.noBackup ? '未保存，请勿关闭' : '仅浏览器暂存'}`;
    } finally {
      revision++;
      row.busy = false;
      backup(row);
      showRow(row);
      refresh();
      if (!row.error && !row.conflict && pending(row)) save(row);
    }
  }

  function edit(row) {
    row.edited = true;
    row.error = '';
    clearTimeout(row.timer);
    backup(row);
    fit(row.input);
    showRow(row);
    refresh();
    if (!row.composing) row.timer = setTimeout(() => save(row), 350);
  }

  function add(tab, item, index) {
    const el = $('#card').content.firstElementChild.cloneNode(true);
    const input = el.querySelector('textarea');
    const key = rowKey(item);
    const auto = autoRuleSummary(item);
    const row = { ...item, tab, key, el, input, base: item.desc || '', before: item.desc || '', autoText: auto ? auto.body : '' };
    el.dataset.id = item.id;
    el.dataset.tab = tab;
    el.querySelector('.number').textContent = String(index + 1).padStart(2, '0');
    el.querySelector('h2').textContent = item.name;
    el.querySelector('code').textContent = item.id;
    el.querySelector('.label').textContent = categories[item.cat] || item.cat || '';
    const autoBox = el.querySelector('.auto-rules');
    if (auto && auto.body) {
      autoBox.hidden = false;
      autoBox.querySelector('strong').textContent = auto.title;
      autoBox.querySelector('.auto-body').textContent = auto.body;
    }
    const details = el.querySelector('details');
    if (item.original) {
      details.querySelector('p').textContent = item.original;
    } else {
      details.hidden = true;
    }
    input.setAttribute('aria-label', `${item.name}风味简介`);
    input.value = item.desc || '';
    input.onfocus = () => { row.before = input.value; };
    input.oncompositionstart = () => { row.composing = true; };
    input.oncompositionend = () => { row.composing = false; edit(row); };
    input.oninput = () => edit(row);
    input.onblur = () => { save(row); refresh(); };
    input.onkeydown = event => {
      if (event.isComposing || row.composing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        input.value = row.before;
        edit(row);
        input.blur();
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) input.blur();
    };
    el.querySelector('.remote').onclick = () => {
      row.edited = false;
      accept(row, row.remote);
      refresh();
    };
    el.querySelector('.mine').onclick = () => {
      row.base = row.remote;
      row.conflict = false;
      edit(row);
      save(row);
    };
    rowsByKey.set(key, row);
    tabRows[tab].push(row);
    $('#grid').append(el);
    showRow(row);
  }

  function switchTab(tab) {
    if (!TAB_KEYS.includes(tab)) return;
    activeTab = tab;
    updateTabCounts();
    populateCategories();
    refresh();
    resize();
  }

  async function load() {
    if (loading) return;
    loading = true;
    const start = revision;
    try {
      let tabs = null;
      if (!useLegacyApi) {
        const response = await fetch('/__copy/catalog', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (response.status === 404) {
          useLegacyApi = true;
        } else {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          tabs = (await response.json()).tabs;
        }
      }
      if (!tabs) tabs = await loadCatalogFallback();
      loadError = '';
      if (!rowsByKey.size) {
        for (const tab of TAB_KEYS) {
          (tabs[tab] || []).forEach((item, idx) => add(tab, item, idx));
        }
        updateTabCounts();
        populateCategories();
        recover();
        refresh();
        resize();
      } else if (start === revision) {
        for (const tab of TAB_KEYS) {
          for (const item of tabs[tab] || []) {
            const row = rowsByKey.get(rowKey(item));
            if (row) receive(row, item.desc || '');
          }
        }
      }
    } catch (error) {
      loadError = `后台读取失败（${error.message}），请检查 tools/serve.py`;
    } finally {
      loading = false;
      refresh();
    }
  }

  function reset() {
    $('#search').value = $('#category').value = '';
    $('#filter').value = 'all';
    refresh();
  }
  function resize() {
    for (const row of tabRows[activeTab] || []) if (!row.el.hidden) fit(row.input);
  }
  function flush() { for (const row of rowsByKey.values()) save(row); }
  function retry() { flush(); load(); }

  for (const btn of document.querySelectorAll('.tabbtn')) {
    btn.onclick = () => switchTab(btn.dataset.tab);
  }
  $('#search').oninput = $('#category').onchange = $('#filter').onchange = refresh;
  $('#reset').onclick = reset;
  $('#save').onclick = retry;
  $('#export').onclick = () => {
    $('#output textarea').value = [...rowsByKey.values()].filter(changed)
      .map(row => `【${row.kind}:${row.id}｜${row.name}】\n${row.input.value}`).join('\n\n');
    $('#copyStatus').textContent = '';
    $('#output').showModal();
  };
  $('#close').onclick = () => $('#output').close();
  $('#copy').onclick = async () => {
    const text = $('#output textarea');
    try {
      await navigator.clipboard.writeText(text.value);
      $('#copyStatus').textContent = '已复制';
    } catch {
      text.select();
      $('#copyStatus').textContent = '已选中，请按 Ctrl+C 复制';
    }
  };
  addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); retry(); }
  });
  addEventListener('resize', resize);
  addEventListener('focus', load);
  addEventListener('online', retry);
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.hidden ? flush() : load());
  setInterval(() => { if (!document.hidden) load(); }, 4000);
  load();
})();
