(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const categories = {
    mobility: '底盘', control: '操控', structure: '结构', energy: '动力',
    cooling: '冷却', firepower: '火力', ram: '撞击', ingot: '稀有材料',
    quad_variant: '专属四足', track_variant: '专属履带', trophy_weapon: '定制唯一武器',
    workshop: '车间线', driver: '车手线',
    T1: 'T1 启蒙制式', T2: 'T2 正规制式', T3: 'T3 皇家主力', T4: 'T4 帝国巨舰', T5: 'T5 终局特许',
    escape_poor: '低级穷车', escape_noble: '高级豪车 / 贵族', escape_crew: '多人车组 / 车队',
    escape_solo: '单人车手', escape_friendly: '友谊赛 / 切磋', escape_any: '通用对手',
  };
  const ESCAPE_CAT_BY_KEY = {
    battle_escape_c21: 'escape_any', battle_escape_c22: 'escape_solo', battle_escape_c23: 'escape_crew',
    battle_escape_c24: 'escape_any', battle_escape_c25: 'escape_crew', battle_escape_c26: 'escape_any',
    battle_escape_c27: 'escape_crew', battle_escape_c28: 'escape_any', battle_escape_c29: 'escape_any',
    battle_escape_c30: 'escape_poor', battle_escape_c31: 'escape_poor', battle_escape_c32: 'escape_poor',
    battle_escape_c33: 'escape_poor', battle_escape_c34: 'escape_solo', battle_escape_c35: 'escape_poor',
    battle_escape_c36: 'escape_poor', battle_escape_c37: 'escape_poor', battle_escape_c38: 'escape_poor',
    battle_escape_c39: 'escape_poor', battle_escape_c40: 'escape_any', battle_escape_c41: 'escape_any',
    battle_escape_c42: 'escape_noble', battle_escape_c43: 'escape_any', battle_escape_c44: 'escape_noble',
    battle_escape_c45: 'escape_noble', battle_escape_c46: 'escape_noble', battle_escape_c47: 'escape_noble',
    battle_escape_c48: 'escape_noble', battle_escape_c49: 'escape_noble', battle_escape_c50: 'escape_crew',
    battle_escape_c51: 'escape_any', battle_escape_c52: 'escape_any', battle_escape_c53: 'escape_crew',
    battle_escape_c54: 'escape_crew', battle_escape_c55: 'escape_any', battle_escape_c56: 'escape_friendly',
    battle_escape_c57: 'escape_solo', battle_escape_c58: 'escape_any', battle_escape_c59: 'escape_solo',
    battle_escape_c60: 'escape_solo',
  };
  const ESCAPE_RULE_HINT = {
    escape_poor: '仅低级/廉价对手车（整车价值 ≤ £2,000 且最高材质 ≤ 2 档、非贵族）被打爆时触发。',
    escape_noble: '仅高级昂贵战车（价值 ≥ £6,000 或材质 ≥ 5 档）或公爵/贵族绅士车手被打爆时触发（胡子/头发类也兼容对应外貌车手）。',
    escape_crew: '仅多人驾驶舱（双人/四人联合舱）、多座驾驶舱或多辆敌车被打爆跳车 / 举白旗斗嘴时触发。',
    escape_solo: '仅单人驾驶员（单座驾驶舱且单车对手）被打爆跳车时触发。',
    escape_friendly: '仅友谊赛或重打切磋场对手被打爆跳车时触发。',
    escape_any: '通用池：各类对手被打爆跳车时均可抽中（含裁判台词仅在正式竞技场生效）。',
  };
  const TAB_KEYS = ['modules', 'uniques', 'hulls', 'skills', 'escapes'];
  const rowsByKey = new Map();
  const tabRows = { modules: [], uniques: [], hulls: [], skills: [], escapes: [] };
  const saveQueues = new Map(); // 按配置文件名串行写入，避免并发整文件保存互相覆盖
  let activeTab = 'modules';
  let useLegacyApi = false;
  const rowKey = item => `${item.kind}:${item.id}`;
  const fieldPending = f => f && (f.busy || f.conflict || f.input.value !== f.base);
  const rowPending = row => fieldPending(row.descField) || fieldPending(row.mechField);
  const rowChanged = row => (row.descField.input.value !== row.original || row.descField.edited)
    || !!(row.mechField && row.mechField.edited);
  const draftPrefix = 'steam-arena:desc:pending:';
  const pageKey = draftPrefix + crypto.randomUUID() + ':';
  const legacyKey = 'steam-arena-module-desc-edits-v1';
  let loading = false, loadError = '', revision = 0, savedAt = '';

  const modDesc = m => (m && (m.desc !== undefined ? m.desc : (m.descTemplate || ''))) || '';

  function enqueueConfigSave(cfgName, fn) {
    const prev = saveQueues.get(cfgName) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    saveQueues.set(cfgName, next);
    return next;
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function mapTrackVariants(list) {
    return (list || []).map(v => ({
      kind: 'track_variant',
      id: v.key,
      name: v.name || v.key,
      cat: 'track_variant',
      desc: v.desc || '',
      original: '',
      minCount: v.minCount || 0,
      bonuses: v.bonuses || {},
    }));
  }

  async function loadTrackVariantsFallback() {
    const mods = await fetchJson('../config/modules.json');
    return mapTrackVariants(mods.TRACK_VARIANTS);
  }

  async function loadEscapesFallback() {
    const [ui, en] = await Promise.all([
      fetchJson('../config/ui.json'),
      fetchJson('../config/lang-en.json').catch(() => ({})),
    ]);
    const msgs = ui.messages || {};
    const enMsgs = en.messages || {};
    const keys = Object.keys(msgs)
      .filter(k => k.startsWith('battle_escape_'))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    return keys.map((key, idx) => ({
      kind: 'escape',
      id: key,
      name: `爆车发言 #${String(idx + 1).padStart(2, '0')}`,
      cat: ESCAPE_CAT_BY_KEY[key] || 'escape_any',
      desc: msgs[key] || '',
      original: '',
      enRef: enMsgs[key] || '',
    }));
  }

  // 兼容旧版尚未重启的 tools/serve.py：当 /__copy/catalog 返回 404 时直接读取 config/*.json 组装五页签。
  async function loadCatalogFallback() {
    const [mods, hulls, rules, content, escapesList] = await Promise.all([
      fetchJson('../config/modules.json'),
      fetchJson('../config/hulls.json'),
      fetchJson('../config/rules.json'),
      fetchJson('../config/content.json'),
      loadEscapesFallback(),
    ]);
    const defaults = mods.factory?.MODULES || {};
    const modulesList = [];
    for (const key of mods.MODULE_ORDER || []) {
      const m = mods.MODULES?.[key];
      if (!m || m.retired || m.knight || key.startsWith('leg_') || key === 'biped' || key === 'mech_helm') continue;
      modulesList.push({
        kind: 'module', id: key, name: m.name, cat: m.cat,
        desc: modDesc(m), original: modDesc(defaults[key]), mech: m.mechDesc || '', hasMech: 'mechDesc' in m,
      });
    }
    for (const [key, info] of Object.entries(mods.INGOTS || {})) {
      modulesList.push({
        kind: 'ingot', id: key, name: info.name || key, cat: 'ingot',
        desc: info.desc || '', original: '', mech: info.mechDesc || '', hasMech: true,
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
    uniquesList.push(...mapTrackVariants(mods.TRACK_VARIANTS));
    for (const line of content.SIDE_LINES || []) {
      for (const ep of line.episodes || []) {
        for (const item of ep.rewardItems || []) {
          if (!item.tuning) continue;
          uniquesList.push({
            kind: 'trophy', id: item.key, name: item.name || item.key, cat: 'trophy_weapon',
            desc: item.desc || '', original: '', mech: item.mechDesc || '', hasMech: true, tuning: item.tuning || {},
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
    return { modules: modulesList, uniques: uniquesList, hulls: hullsList, skills: skillsList, escapes: escapesList };
  }

  // 兼容旧版 tools/serve.py 的保存路径：
  // 注意：不传 keepalive:true，避免超过浏览器 64KB keepalive 限制导致 Failed to fetch！
  async function saveViaLegacy(row, fieldKey, value, expected) {
    if (row.kind === 'module' && fieldKey === 'desc') {
      const bodyStr = JSON.stringify({ id: row.id, expectedDesc: expected, changes: { desc: value } });
      const response = await fetch('/__modules/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
        signal: AbortSignal.timeout(12000),
      });
      const data = await response.json();
      if (response.status === 409) return { conflict: true, remote: data.desc };
      if (!response.ok || !data.ok) throw new Error(data.error || '后台未确认');
      return { ok: true };
    }
    const cfgName = row.kind === 'escape' ? 'ui'
      : row.kind === 'hull' ? 'hulls'
      : row.kind === 'skill' ? 'rules'
      : row.kind === 'trophy' ? 'content' : 'modules';
    return enqueueConfigSave(cfgName, async () => {
      const data = await fetchJson(`../config/${cfgName}.json`);
      let target = null;
      let targetField = fieldKey === 'mechDesc' ? 'mechDesc' : 'desc';
      if (row.kind === 'escape') {
        target = data.messages;
        targetField = row.id;
      } else if (row.kind === 'module') {
        target = data.MODULES?.[row.id];
      } else if (row.kind === 'ingot') {
        target = data.INGOTS?.[row.id];
      } else if (row.kind === 'variant') {
        target = (data.LEG_VARIANTS || []).find(v => v.key === row.id);
      } else if (row.kind === 'track_variant') {
        target = (data.TRACK_VARIANTS || []).find(v => v.key === row.id);
      } else if (row.kind === 'trophy') {
        for (const line of data.SIDE_LINES || []) {
          for (const ep of line.episodes || []) {
            for (const it of ep.rewardItems || []) if (it.key === row.id) target = it;
          }
        }
      } else if (row.kind === 'hull') {
        target = (data.hulls || []).find(h => h.id === row.id);
      } else if (row.kind === 'skill') {
        targetField = fieldKey === 'mechDesc' ? 'mechDesc' : 'flavor';
        for (const lk of ['workshopNodes', 'driverNodes']) {
          for (const node of data.upgradeTree?.[lk] || []) if (node.id === row.id) target = node;
        }
      }
      if (!target) throw new Error('目标条目不存在');
      const cur = target[targetField] || '';
      if (cur === value) return { ok: true };
      if (cur !== expected) return { conflict: true, remote: cur };
      target[targetField] = value;
      const res = await fetch('/__config/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cfgName, data }),
        signal: AbortSignal.timeout(15000),
      });
      const out = await res.json();
      if (!res.ok || !out.ok) throw new Error(out.error || '后台未确认');
      return { ok: true };
    });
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
    if (item.kind === 'track_variant' && rt) {
      const bonusLines = rt.formatBonusLines(item.bonuses, 'zh');
      const lines = [
        ...(item.minCount ? [`• 装车条件：需至少 ${item.minCount} 节履带成车`] : []),
        ...bonusLines.map(x => `• ${x}`),
      ];
      return lines.length
        ? { title: '专属履带特性加成（只读 · 来自 config/modules.json）', body: lines.join('\n') }
        : null;
    }
    if (item.kind === 'trophy' && rt) {
      const tune = rt.formatTrophyTuning(item.tuning, 'zh');
      return tune ? { title: '定制武器数值参数（只读 · 来自 config/content.json）', body: tune } : null;
    }
    if (item.kind === 'escape') {
      return {
        title: `触发类型：${categories[item.cat] || '通用对手'}（只读 · 来自 config/ui.json）`,
        body: ESCAPE_RULE_HINT[item.cat] || ESCAPE_RULE_HINT.escape_any,
      };
    }
    return null;
  }

  function backupField(row, f) {
    if (!f) return;
    const storageKey = pageKey + row.key + (f.fieldKey === 'mechDesc' ? ':mech' : '');
    try {
      if (fieldPending(f)) localStorage.setItem(storageKey, f.input.value);
      else localStorage.removeItem(storageKey);
      f.noBackup = false;
    } catch { f.noBackup = true; }
  }

  function recover() {
    const drafts = [];
    function legacy(raw) {
      try {
        for (const [id, value] of Object.entries(JSON.parse(raw))) drafts.push({ keyStr: `module:${id}`, fieldKey: 'desc', value });
      } catch {}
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
          let idPart = idx >= 0 ? rest.slice(idx + 1) : rest;
          let fieldKey = 'desc';
          if (idPart.endsWith(':mech')) { fieldKey = 'mechDesc'; idPart = idPart.slice(0, -5); }
          const keyStr = idPart.includes(':') ? idPart : `module:${idPart}`;
          drafts.push({ keyStr, fieldKey, value: localStorage.getItem(key), storageKey: key });
        }
      }
    } catch {}
    const seen = new Set();
    for (const { keyStr, fieldKey, value, storageKey } of drafts) {
      const row = rowsByKey.get(keyStr);
      const f = row ? (fieldKey === 'mechDesc' ? row.mechField : row.descField) : null;
      if (!row || !f || typeof value !== 'string') continue;
      if (value === f.base) {
        if (storageKey) localStorage.removeItem(storageKey);
        continue;
      }
      const token = JSON.stringify([keyStr, fieldKey, value]);
      if (seen.has(token)) continue;
      seen.add(token);
      const box = document.createElement('div');
      box.className = 'notice';
      box.innerHTML = '<strong></strong><p class="text"></p><details><summary>对照后台内容</summary><p class="text"></p></details>' +
        '<div class="row"><button>使用这份旧稿</button><button>暂不使用</button></div>';
      box.querySelector('strong').textContent = `${row.name}${fieldKey === 'mechDesc' ? '（机制说明）' : ''}`;
      box.querySelector('p').textContent = value || '（空白）';
      const details = box.querySelector('details');
      details.ontoggle = () => { details.querySelector('p').textContent = f.base || '（空白）'; };
      const [use, skip] = box.querySelectorAll('button');
      skip.onclick = () => {
        box.remove();
        $('#recovery').hidden = !$('#drafts').childElementCount;
      };
      use.onclick = () => {
        if (fieldPending(f) && !confirm('这条说明还有未保存的输入。用旧稿替换当前输入？')) return;
        skip.click();
        switchTab(row.tab);
        reset();
        f.input.value = value;
        editField(row, f);
        row.el.scrollIntoView({ block: 'center' });
        f.input.focus({ preventScroll: true });
      };
      $('#drafts').append(box);
    }
    $('#recovery').hidden = !$('#drafts').childElementCount;
  }

  function fit(input) {
    if (!input || !input.offsetWidth) return;
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight + 2}px`;
  }

  function showField(row, f) {
    if (!f) return;
    const { input, error, conflict, busy, stateEl, conflictEl } = f;
    if (f.fieldKey === 'desc') {
      row.el.querySelector('.length').textContent = `${[...input.value].length} 字` +
        (/\{[A-Z][A-Z0-9_.]*\}/.test(input.value) ? ' · 花括号内为动态数值' : '');
    }
    stateEl.classList.toggle('warn', conflict || !!error);
    stateEl.textContent = conflict ? '需要核对' : error || (busy ? '正在保存…' : fieldPending(f) ? '待保存' :
      f.edited ? '已永久保存' : !input.value.trim() ? '空白' :
      (f.fieldKey === 'desc' && input.value !== row.original && row.original) ? '已修改' : '');
    conflictEl.hidden = !conflict;
    if (conflict) conflictEl.querySelector('p').textContent = f.remote || '（空白）';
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
      const fields = [row.descField, row.mechField].filter(Boolean);
      for (const f of fields) {
        if (fieldPending(f)) unsaved++;
        if (f.conflict) conflicts++;
        if (f.error) errors++;
      }
      if (rowChanged(row)) edits++;
      const inTab = row.tab === activeTab;
      const mechVal = row.mechField ? row.mechField.input.value : '';
      const hay = `${row.name} ${row.id} ${row.autoText || ''} ${mechVal} ${row.descField.input.value}`.toLowerCase();
      const matches = inTab && (!cat || cat === row.cat) && (!search || hay.includes(search)) &&
        (filter === 'all' || (filter === 'empty' && !row.descField.input.value.trim()) ||
          (filter === 'edited' && row.descField.input.value !== row.original) ||
          (filter === 'session' && (row.descField.edited || !!row.mechField?.edited)) ||
          (filter === 'pending' && rowPending(row)));
      const focused = inTab && fields.some(f => document.activeElement === f.input);
      const hidden = !matches && !focused;
      if (!hidden) visible++;
      if (hidden !== row.el.hidden) {
        row.el.hidden = hidden;
        if (!hidden) fields.forEach(f => fit(f.input));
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
      loadError || (unsaved ? `${unsaved} 条待保存` : savedAt ? `已写入本地配置文件 · ${savedAt}` : '已连接后台');
  }

  function acceptField(row, f, text) {
    f.base = text;
    f.conflict = false;
    f.error = '';
    if (f.input.value !== text) {
      f.input.value = text;
      fit(f.input);
    }
    f.before = text;
    backupField(row, f);
    showField(row, f);
  }

  function receiveField(row, f, text) {
    if (!f || f.busy || f.composing) return;
    if (!fieldPending(f) || f.input.value === text) {
      if (text !== f.base || f.conflict) {
        f.edited = false;
        acceptField(row, f, text);
      }
    } else if (f.conflict || text !== f.base) {
      f.remote = text;
      f.conflict = true;
      showField(row, f);
    }
  }

  async function saveField(row, f) {
    if (!f) return;
    clearTimeout(f.timer);
    if (f.busy || f.conflict || f.composing || !fieldPending(f)) return;
    const value = f.input.value;
    f.busy = true;
    f.error = '';
    showField(row, f);
    try {
      let handled = false;
      if (!useLegacyApi) {
        const response = await fetch('/__copy/save', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: row.kind, id: row.id, field: f.fieldKey, expectedDesc: f.base, desc: value }),
          signal: AbortSignal.timeout(12000),
        });
        if (response.status === 404) {
          useLegacyApi = true;
        } else if (response.status === 400 && (row.kind === 'escape' || row.kind === 'track_variant')) {
          // 旧版 serve.py 未重启时不识别新增 kind，仅该类条目回退至 /__config/save。
          handled = false;
        } else {
          handled = true;
          const data = await response.json();
          if (response.status === 409) {
            f.remote = data.desc;
            f.conflict = f.input.value !== f.remote;
            if (!f.conflict) f.base = f.remote;
          } else {
            if (!response.ok || !data.ok || data.id !== row.id) throw new Error(data.error || '后台未确认');
            f.base = value;
            savedAt = new Date().toLocaleTimeString('zh-CN', { hour12: false });
          }
        }
      }
      if (!handled) {
        const res = await saveViaLegacy(row, f.fieldKey, value, f.base);
        if (res.conflict) {
          f.remote = res.remote;
          f.conflict = f.input.value !== f.remote;
          if (!f.conflict) f.base = f.remote;
        } else {
          f.base = value;
          savedAt = new Date().toLocaleTimeString('zh-CN', { hour12: false });
        }
      }
    } catch (error) {
      f.error = `${error.message} · ${f.noBackup ? '未保存，请勿关闭' : '仅浏览器暂存'}`;
    } finally {
      revision++;
      f.busy = false;
      backupField(row, f);
      showField(row, f);
      refresh();
      if (!f.error && !f.conflict && fieldPending(f)) saveField(row, f);
    }
  }

  function editField(row, f) {
    f.edited = true;
    f.error = '';
    clearTimeout(f.timer);
    backupField(row, f);
    fit(f.input);
    showField(row, f);
    refresh();
    if (!f.composing) f.timer = setTimeout(() => saveField(row, f), 350);
  }

  function wireField(row, f, remoteBtn, mineBtn) {
    const { input } = f;
    input.value = f.base;
    input.onfocus = () => { f.before = input.value; };
    input.oncompositionstart = () => { f.composing = true; };
    input.oncompositionend = () => { f.composing = false; editField(row, f); };
    input.oninput = () => editField(row, f);
    input.onblur = () => { saveField(row, f); refresh(); };
    input.onkeydown = event => {
      if (event.isComposing || f.composing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        input.value = f.before;
        editField(row, f);
        input.blur();
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) input.blur();
    };
    remoteBtn.onclick = () => {
      f.edited = false;
      acceptField(row, f, f.remote);
      refresh();
    };
    mineBtn.onclick = () => {
      f.base = f.remote;
      f.conflict = false;
      editField(row, f);
      saveField(row, f);
    };
    showField(row, f);
  }

  function add(tab, item, index) {
    const el = $('#card').content.firstElementChild.cloneNode(true);
    const descInput = el.querySelector('textarea.desc');
    const key = rowKey(item);
    const auto = autoRuleSummary(item);
    const descField = {
      fieldKey: 'desc',
      input: descInput,
      base: item.desc || '',
      before: item.desc || '',
      stateEl: el.querySelector('.meta .state'),
      conflictEl: el.querySelector('.notice.conflict'),
      busy: false, conflict: false, error: '', edited: false, composing: false,
    };
    const showMech = Boolean(item.hasMech || item.mech);
    let mechField = null;
    if (showMech) {
      const mechBox = el.querySelector('.mech-edit');
      mechBox.hidden = false;
      const mechInput = mechBox.querySelector('textarea.mech-input');
      mechInput.setAttribute('aria-label', `${item.name}机制说明`);
      mechField = {
        fieldKey: 'mechDesc',
        input: mechInput,
        base: item.mech || '',
        before: item.mech || '',
        stateEl: mechBox.querySelector('.mech-state'),
        conflictEl: mechBox.querySelector('.mech-conflict'),
        busy: false, conflict: false, error: '', edited: false, composing: false,
      };
    }

    const row = { ...item, tab, key, el, descField, mechField, autoText: auto ? auto.body : '' };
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
    if (item.original) details.querySelector('p').textContent = item.original;
    else if (item.enRef) {
      details.querySelector('summary').textContent = '查看英文对照';
      details.querySelector('p').textContent = item.enRef;
    } else details.hidden = true;

    if (item.kind === 'escape') {
      el.querySelector('.field-lb').textContent = '对手被打爆时的气泡发言（可编辑 · 自动保存）';
      descInput.placeholder = '点击编辑对手被打爆时的短喊气泡（建议 2~12 字）';
      descInput.style.minHeight = '68px';
    }
    descInput.setAttribute('aria-label', `${item.name}${item.kind === 'escape' ? '气泡发言' : '风味简介'}`);
    wireField(row, descField, el.querySelector('.conflict .remote'), el.querySelector('.conflict .mine'));
    if (mechField) {
      wireField(row, mechField, el.querySelector('.mech-conflict .mech-remote'), el.querySelector('.mech-conflict .mech-mine'));
    }

    rowsByKey.set(key, row);
    tabRows[tab].push(row);
    $('#grid').append(el);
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
          if (!tabs.escapes) tabs.escapes = await loadEscapesFallback();
          if (Array.isArray(tabs.uniques) && !tabs.uniques.some(x => x.kind === 'track_variant')) {
            const trackItems = await loadTrackVariantsFallback();
            const trophyIdx = tabs.uniques.findIndex(x => x.kind === 'trophy');
            if (trophyIdx >= 0) tabs.uniques.splice(trophyIdx, 0, ...trackItems);
            else tabs.uniques.push(...trackItems);
          }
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
            if (!row) continue;
            receiveField(row, row.descField, item.desc || '');
            if (row.mechField) receiveField(row, row.mechField, item.mech || '');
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
    for (const row of tabRows[activeTab] || []) {
      if (!row.el.hidden) {
        fit(row.descField.input);
        if (row.mechField) fit(row.mechField.input);
      }
    }
  }
  function flush() {
    for (const row of rowsByKey.values()) {
      saveField(row, row.descField);
      if (row.mechField) saveField(row, row.mechField);
    }
  }
  function retry() { flush(); load(); }

  for (const btn of document.querySelectorAll('.tabbtn')) {
    btn.onclick = () => switchTab(btn.dataset.tab);
  }
  $('#search').oninput = $('#category').onchange = $('#filter').onchange = refresh;
  $('#reset').onclick = reset;
  $('#save').onclick = retry;
  $('#export').onclick = () => {
    $('#output textarea').value = [...rowsByKey.values()].filter(rowChanged)
      .map(row => {
        const parts = [`【${row.kind}:${row.id}｜${row.name}】`];
        if (row.mechField && row.mechField.edited) parts.push(`（机制说明）\n${row.mechField.input.value}`);
        parts.push(row.descField.input.value);
        return parts.join('\n');
      }).join('\n\n');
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
