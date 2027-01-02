(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const categories = {
    mobility: '底盘', control: '操控', structure: '结构', energy: '动力',
    cooling: '冷却', firepower: '火力', ram: '撞击', ingot: '稀有材料',
    quad_variant: '专属四足', track_variant: '专属履带', trophy_weapon: '定制唯一武器',
    workshop: '车间线', driver: '车手线',
    T1: 'T1 启蒙制式', T2: 'T2 正规制式', T3: 'T3 皇家主力', T4: 'T4 帝国巨舰', T5: 'T5 终局特许',
    opening_player: '玩家开局', opening_poor: '对手 · 低级穷车', opening_noble: '对手 · 高级豪车 / 贵族',
    opening_crew: '对手 · 多人车组 / 车队', opening_solo: '对手 · 单人车手',
    opening_friendly: '对手 · 友谊赛 / 切磋', opening_any: '对手 · 通用开局',
    escape_poor: '低级穷车', escape_noble: '高级豪车 / 贵族', escape_crew: '多人车组 / 车队',
    escape_solo: '单人车手', escape_friendly: '友谊赛 / 切磋', escape_any: '通用对手',
    mutter_short: '原黑色幽默 · 短独白', mutter_story: '原黑色幽默 · 维多利亚段子',
    post_victory: '新增战胜小文案', post_defeat: '新增战败小文案',
  };
  const OPENING_RULE_HINT = {
    opening_player: '玩家座驾开局起跑 / 对峙前的气泡自语（建议简短自然、带维多利亚市井吐槽感）。',
    opening_poor: '低级 / 廉价对手车（整车价值偏低、低阶材质、非贵族）开局起跑时触发。',
    opening_noble: '高级昂贵战车或公爵 / 贵族绅士对手开局起跑时触发。',
    opening_crew: '多人驾驶舱或多车编队对手开局起跑 / 舱内拌嘴时触发。',
    opening_solo: '单人车手对手开局起跑时喊出的自信或挑衅台词。',
    opening_friendly: '友谊赛或街坊切磋场对手开局起跑时触发。',
    opening_any: '通用池：各类对手在开局起跑时均可抽中。',
  };
  const ESCAPE_RULE_HINT = {
    escape_poor: '仅低级/廉价对手车（整车价值 ≤ £2,000 且最高材质 ≤ 2 档、非贵族）被打爆时触发。',
    escape_noble: '仅高级昂贵战车（价值 ≥ £6,000 或材质 ≥ 5 档）或公爵/贵族绅士车手被打爆时触发（胡子/头发类也兼容对应外貌车手）。',
    escape_crew: '仅多人驾驶舱（双人/四人联合舱）、多座驾驶舱或多辆敌车被打爆跳车 / 举白旗斗嘴时触发。',
    escape_solo: '仅单人驾驶员（单座驾驶舱且单车对手）被打爆跳车时触发。',
    escape_friendly: '仅友谊赛或重打切磋场对手被打爆跳车时触发。',
    escape_any: '通用池：各类对手被打爆跳车时均可抽中（含裁判台词仅在正式竞技场生效）。',
  };
  const ADDABLE_TABS = {
    openings: {
      title: '新增「开局的话」',
      hint: '创建后直接写入 config/ui.json（并自动补英文占位），后续可随时修改。',
      cats: ['opening_player', 'opening_poor', 'opening_noble', 'opening_crew', 'opening_solo', 'opening_friendly', 'opening_any'],
    },
    escapes: {
      title: '新增「战败爆车发言」',
      hint: '创建后会作为通用对手爆车发言写入 config/ui.json。',
      cats: [],
    },
    victory_notes: {
      title: '新增「战胜小文案」',
      hint: '用于胜利战报下方展示的小幽默或短段子，创建后直接写入 config/ui.json。',
      cats: [],
    },
    defeat_notes: {
      title: '新增「战败小文案」',
      hint: '用于战败战报下方展示的黑色幽默或自嘲段子，创建后直接写入 config/ui.json。',
      cats: [],
    },
  };
  const TAB_KEYS = ['modules', 'uniques', 'hulls', 'skills', 'openings', 'escapes', 'victory_notes', 'defeat_notes'];
  const rowsByKey = new Map();
  const tabRows = Object.fromEntries(TAB_KEYS.map(k => [k, []]));
  const initialHash = location.hash.replace(/^#/, '');
  let activeTab = TAB_KEYS.includes(initialHash) ? initialHash : 'modules';
  const rowKey = item => `${item.kind}:${item.id}`;
  const fieldPending = f => f && (f.busy || f.conflict || f.input.value !== f.base);
  const rowPending = row => fieldPending(row.descField) || fieldPending(row.mechField);
  const rowChanged = row => (row.descField.input.value !== row.original || row.descField.edited)
    || !!(row.mechField && row.mechField.edited);
  const draftPrefix = 'steam-arena:desc:pending:';
  const pageKey = draftPrefix + crypto.randomUUID() + ':';
  let loading = false, loadError = '', revision = 0, savedAt = '';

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
    if (item.kind === 'opening') {
      return {
        title: `开局类型：${categories[item.cat] || '对手 · 通用开局'}（只读 · 来自 config/ui.json）`,
        body: OPENING_RULE_HINT[item.cat] || OPENING_RULE_HINT.opening_any,
      };
    }
    if (item.kind === 'escape') {
      return {
        title: `触发类型：${categories[item.cat] || '通用对手'}（只读 · 来自 config/ui.json）`,
        body: ESCAPE_RULE_HINT[item.cat] || ESCAPE_RULE_HINT.escape_any,
      };
    }
    if (item.kind === 'victory_note') {
      const fromMutter = item.id.startsWith('arena_mutter_');
      return {
        title: `槽位：战胜战报下方小文案（只读 · 来自 config/ui.json）`,
        body: fromMutter
          ? '来自此前被暂隐的出战黑色幽默独白，现归档至战胜后小文案，供后续润色与接入。'
          : '新增的战胜后小幽默文案，保存在 config/ui.json 中，供后续润色与接入。',
      };
    }
    if (item.kind === 'defeat_note') {
      const fromMutter = item.id.startsWith('arena_mutter_');
      return {
        title: `槽位：战败战报下方小文案（只读 · 来自 config/ui.json）`,
        body: fromMutter
          ? '来自此前被暂隐的出战黑色幽默独白，现归档至战败后小文案，供后续润色与接入。'
          : '新增的战败后小幽默文案，保存在 config/ui.json 中，供后续润色与接入。',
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

  // 未保存的草稿以页面标识隔离。只接收本工具实际写入的行键，不从 URL 导入内容。
  function recover() {
    const drafts = [];
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(draftPrefix)) continue;
        const rest = key.slice(draftPrefix.length);
        const separator = rest.indexOf(':');
        if (separator <= 0) continue;
        const field = rest.slice(separator + 1);
        const mechanism = field.endsWith(':mech');
        const keyStr = mechanism ? field.slice(0, -5) : field;
        if (!rowsByKey.has(keyStr)) continue;
        drafts.push({
          keyStr,
          fieldKey: mechanism ? 'mechDesc' : 'desc',
          value: localStorage.getItem(key),
          storageKey: key,
        });
      }
    } catch { /* 存储被禁用时，仍可正常打开当前配置。 */ }
    const seen = new Set();
    for (const { keyStr, fieldKey, value, storageKey } of drafts) {
      const row = rowsByKey.get(keyStr);
      const f = fieldKey === 'mechDesc' ? row.mechField : row.descField;
      if (!f || typeof value !== 'string') continue;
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
      // 只提交当前字段及编辑前的值。旧服务、断网或拒写时保留本页草稿，不能回写整份配置。
      const response = await fetch('/__copy/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: row.kind, id: row.id, field: f.fieldKey, expectedDesc: f.base, desc: value }),
        signal: AbortSignal.timeout(12000),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 409 && typeof data.desc === 'string') {
        f.remote = data.desc;
        f.conflict = f.input.value !== f.remote;
        if (!f.conflict) f.base = f.remote;
      } else {
        if (!response.ok || !data.ok || data.id !== row.id) throw new Error(data.error || '后台未确认');
        f.base = value;
        savedAt = new Date().toLocaleTimeString('zh-CN', { hour12: false });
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

    if (item.kind === 'opening') {
      el.querySelector('.field-lb').textContent = '开局起跑时的气泡发言（可编辑 · 自动保存）';
      descInput.placeholder = '点击编辑开局起跑短喊（建议 6~24 字）';
      descInput.style.minHeight = '72px';
    } else if (item.kind === 'escape') {
      el.querySelector('.field-lb').textContent = '对手被打爆时的气泡发言（可编辑 · 自动保存）';
      descInput.placeholder = '点击编辑对手被打爆时的短喊气泡（建议 2~12 字）';
      descInput.style.minHeight = '68px';
    } else if (item.kind === 'victory_note') {
      el.querySelector('.field-lb').textContent = '战胜后战报下方小文案（可编辑 · 自动保存）';
      descInput.placeholder = '点击编辑战胜后的黑色幽默或冷面吐槽';
      descInput.style.minHeight = '92px';
    } else if (item.kind === 'defeat_note') {
      el.querySelector('.field-lb').textContent = '战败后战报下方小文案（可编辑 · 自动保存）';
      descInput.placeholder = '点击编辑战败后的黑色幽默或自嘲段子';
      descInput.style.minHeight = '92px';
    }
    const fieldLabel = { opening: '开局发言', escape: '气泡发言', victory_note: '战胜小文案', defeat_note: '战败小文案' }[item.kind] || '风味简介';
    descInput.setAttribute('aria-label', `${item.name}${fieldLabel}`);
    wireField(row, descField, el.querySelector('.conflict .remote'), el.querySelector('.conflict .mine'));
    if (mechField) {
      wireField(row, mechField, el.querySelector('.mech-conflict .mech-remote'), el.querySelector('.mech-conflict .mech-mine'));
    }

    rowsByKey.set(key, row);
    tabRows[tab].push(row);
    $('#grid').append(el);
  }

  function updateAddButton() {
    const btn = $('#add-btn');
    if (btn) btn.hidden = !ADDABLE_TABS[activeTab];
  }

  function switchTab(tab) {
    if (!TAB_KEYS.includes(tab)) return;
    activeTab = tab;
    if (location.hash !== `#${tab}`) history.replaceState(null, '', `#${tab}`);
    updateTabCounts();
    updateAddButton();
    populateCategories();
    refresh();
    resize();
  }

  async function load() {
    if (loading) return;
    loading = true;
    const start = revision;
    try {
      // 展示和保存使用同一套服务端目录，避免页面猜测字段归属。
      const response = await fetch('/__copy/catalog', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { tabs } = await response.json();
      const missingTabs = TAB_KEYS.filter(key => !Array.isArray(tabs?.[key]));
      if (missingTabs.length) {
        throw new Error(tabs?.modules ? '端口仍被旧版 serve.py 占用，请关闭旧后台并重启' : '后台未确认');
      }
      loadError = '';
      if (!rowsByKey.size) {
        for (const tab of TAB_KEYS) {
          (tabs[tab] || []).forEach((item, idx) => add(tab, item, idx));
        }
        updateTabCounts();
        updateAddButton();
        populateCategories();
        recover();
        refresh();
        resize();
      } else if (start === revision) {
        let added = false;
        for (const tab of TAB_KEYS) {
          for (const item of tabs[tab] || []) {
            const row = rowsByKey.get(rowKey(item));
            if (!row) {
              add(tab, item, tabRows[tab].length);
              added = true;
              continue;
            }
            receiveField(row, row.descField, item.desc || '');
            if (row.mechField) receiveField(row, row.mechField, item.mech || '');
          }
        }
        if (added) {
          updateTabCounts();
          populateCategories();
          refresh();
          resize();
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
  const addDialog = $('#add-dialog');
  $('#add-btn').onclick = () => {
    const cfg = ADDABLE_TABS[activeTab];
    if (!cfg || !addDialog) return;
    $('#add-title').textContent = cfg.title;
    $('#add-hint').textContent = cfg.hint;
    const catWrap = $('#add-cat-wrap');
    const catSel = $('#add-cat');
    catSel.innerHTML = '';
    if (cfg.cats.length) {
      cfg.cats.forEach(c => catSel.add(new Option(categories[c] || c, c)));
      const curCat = $('#category').value;
      if (cfg.cats.includes(curCat)) catSel.value = curCat;
      catWrap.hidden = false;
    } else {
      catWrap.hidden = true;
    }
    $('#add-text').value = '';
    $('#add-status').textContent = '';
    $('#add-status').classList.remove('warn');
    addDialog.showModal();
    $('#add-text').focus();
  };
  $('#add-close').onclick = () => addDialog.close();
  $('#add-submit').onclick = async () => {
    const cfg = ADDABLE_TABS[activeTab];
    if (!cfg) return;
    const text = $('#add-text').value.trim();
    const status = $('#add-status');
    if (!text) {
      status.classList.add('warn');
      status.textContent = '请先输入文案内容';
      $('#add-text').focus();
      return;
    }
    const submitBtn = $('#add-submit');
    submitBtn.disabled = true;
    status.classList.remove('warn');
    status.textContent = '正在写入配置…';
    try {
      const cat = cfg.cats.length ? $('#add-cat').value : '';
      const response = await fetch('/__copy/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tab: activeTab, cat, desc: text }),
        signal: AbortSignal.timeout(12000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok || !data.item) throw new Error(data.error || '新增失败');
      revision++;
      savedAt = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      const idx = tabRows[activeTab].length;
      add(activeTab, data.item, idx);
      const row = rowsByKey.get(rowKey(data.item));
      updateTabCounts();
      populateCategories();
      reset();
      addDialog.close();
      if (row) {
        row.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        row.descField.input.focus({ preventScroll: true });
      }
    } catch (error) {
      status.classList.add('warn');
      status.textContent = error.message;
    } finally {
      submitBtn.disabled = false;
    }
  };
  addEventListener('hashchange', () => {
    const h = location.hash.replace(/^#/, '');
    if (TAB_KEYS.includes(h) && h !== activeTab) switchTab(h);
  });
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
