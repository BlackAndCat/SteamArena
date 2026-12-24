(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const categories = { mobility: '底盘', control: '操控', structure: '结构', energy: '动力', cooling: '冷却', firepower: '火力', ram: '撞击' };
  const rows = new Map();
  const pending = row => row.busy || row.conflict || row.input.value !== row.base;
  const changed = row => row.input.value !== row.original || row.edited;
  const draftPrefix = 'steam-arena:desc:pending:';
  const pageKey = draftPrefix + crypto.randomUUID() + ':';
  const legacyKey = 'steam-arena-module-desc-edits-v1';
  let loading = false, loadError = '', revision = 0, savedAt = '';

  // 只缓存尚未确认的输入。恢复时单独展示，绝不用缓存初始化后台或覆盖输入框。
  function backup(row) {
    try {
      if (pending(row)) localStorage.setItem(pageKey + row.id, row.input.value);
      else localStorage.removeItem(pageKey + row.id);
      row.noBackup = false;
    } catch { row.noBackup = true; }
  }

  function recover() {
    const drafts = [];
    function legacy(raw) {
      try {
        for (const [id, value] of Object.entries(JSON.parse(raw))) drafts.push({ id, value });
      } catch { /* 旧页面没有可识别的草稿。 */ }
    }
    // 本地旧文件通过片段带来它所在浏览器的草稿；片段不会送入服务器日志。
    if (location.hash.startsWith('#recover=')) {
      try { legacy(decodeURIComponent(location.hash.slice(9))); } catch { /* 片段不完整。 */ }
      history.replaceState(null, '', location.pathname + location.search);
    }
    try {
      legacy(localStorage.getItem(legacyKey) || '{}');
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(draftPrefix)) drafts.push({ id: key.split(':').pop(), value: localStorage.getItem(key), key });
      }
    } catch { /* 禁用浏览器存储时仍可使用后台。 */ }
    const seen = new Set();
    for (const { id, value, key } of drafts) {
      const row = rows.get(id);
      if (!row || typeof value !== 'string') continue;
      if (value === row.base) {
        if (key) localStorage.removeItem(key);
        continue;
      }
      const token = JSON.stringify([id, value]);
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
      row.edited ? '本次已保存' : input.value !== row.original ? '已修改' : '');
    el.querySelector('.conflict').hidden = !conflict;
    if (conflict) el.querySelector('.conflict p').textContent = row.remote || '（空白）';
  }

  function refresh() {
    const search = $('#search').value.trim().toLowerCase(), cat = $('#category').value, filter = $('#filter').value;
    let visible = 0, unsaved = 0, conflicts = 0, errors = 0, edits = 0;
    for (const row of rows.values()) {
      if (pending(row)) unsaved++;
      if (row.conflict) conflicts++;
      if (row.error) errors++;
      if (changed(row)) edits++;
      // 输入过程中即使删掉了搜索词，也不要让光标所在的卡片消失。
      const matches = (!cat || cat === row.cat) && (!search || `${row.name} ${row.id} ${row.input.value}`.toLowerCase().includes(search)) &&
        (filter === 'all' || (filter === 'edited' && row.input.value !== row.original) ||
          (filter === 'session' && row.edited) || (filter === 'pending' && pending(row)));
      const hidden = !matches && document.activeElement !== row.input;
      if (!hidden) visible++;
      if (hidden !== row.el.hidden) {
        row.el.hidden = hidden;
        if (!hidden) fit(row.input);
      }
    }
    $('#count').textContent = rows.size ? `${visible} / ${rows.size} 个模块` : '';
    $('#empty').hidden = !!visible || !rows.size;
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

  // 每条说明同时最多一个请求；请求期间的新输入在收到确认后接着写。
  async function save(row) {
    clearTimeout(row.timer);
    if (row.busy || row.conflict || row.composing || !pending(row)) return;
    const desc = row.input.value;
    row.busy = true;
    row.error = '';
    showRow(row);
    try {
      const response = await fetch('/__modules/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ id: row.id, expectedDesc: row.base, changes: { desc } }),
        signal: AbortSignal.timeout(12000),
      });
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

  function add(item) {
    const el = $('#card').content.firstElementChild.cloneNode(true);
    const input = el.querySelector('textarea');
    const row = { ...item, el, input, base: item.desc, before: item.desc };
    el.dataset.id = item.id;
    el.querySelector('.number').textContent = String(rows.size + 1).padStart(2, '0');
    el.querySelector('h2').textContent = item.name;
    el.querySelector('code').textContent = item.id;
    el.querySelector('.label').textContent = categories[item.cat] || item.cat;
    el.querySelector('details p').textContent = item.original || '（空白）';
    input.setAttribute('aria-label', `${item.name}说明`);
    input.value = item.desc;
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
    rows.set(item.id, row);
    $('#grid').append(el);
    showRow(row);
  }

  async function load() {
    if (loading) return;
    loading = true;
    const start = revision;
    try {
      const response = await fetch('/__modules/descriptions', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { items } = await response.json();
      loadError = '';
      if (!rows.size) {
        items.forEach(add);
        for (const cat of new Set(items.map(item => item.cat))) $('#category').add(new Option(categories[cat] || cat, cat));
        recover();
        resize();
      } else if (start === revision) {
        // 保存完成之前开始的读取，可能仍含有旧值。
        for (const item of items) {
          const row = rows.get(item.id);
          if (row) receive(row, item.desc);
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
  function resize() { for (const row of rows.values()) fit(row.input); }
  function flush() { for (const row of rows.values()) save(row); }
  function retry() { flush(); load(); }
  $('#search').oninput = $('#category').onchange = $('#filter').onchange = refresh;
  $('#reset').onclick = reset;
  $('#save').onclick = retry;
  $('#export').onclick = () => {
    $('#output textarea').value = [...rows.values()].filter(changed)
      .map(row => `【${row.id}｜${row.name}】\n${row.input.value}`).join('\n\n');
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
