// 战役界面负责缴获与解锁弹窗、开发者面板和试驾场。各面板只通过 SA.Camp 查询和提交规则。
window.SA = window.SA || {};

SA.CampUI = (() => {
  const h = SA.h, M = SA.MODULES;
  const d = () => SA.S.d;
  const { salvageOptions, unlockLines, chIndex, stage, dev } = SA.Camp;

  // 每张卡只比一项与用途有关的单件数值。持续伤害按秒，霰弹按颗，耐久读满值而非战后残血。
  function partChange(cell, x) {
    const before = SA.mod(cell), after = SA.mod(x.id, x.mt);
    const diff = (key, field, fmt = String, ...args) => {
      const a = fmt(before[field]), b = fmt(after[field]);
      return a === b ? null : SA.Config.text(key, a + ' → ' + b, ...args);
    };
    if (after.load) return diff('editor_ecdf2eb87dc1', 'load', SA.tons);
    if (after.supply) return diff('salvage_power', 'supply', SA.Phys.fmtPower);
    if (after.dmgPerSec) return diff('damage_rate', 'dmgPerSec');
    if (after.dmg) return diff(after.pellets ? 'salvage_pellet' : 'editor_0effa98e724c', 'dmg');
    if (after.mineDamage) return diff('ui_armory_mine', 'mineDamage', String, after.mineCooldown);
    if (after.ram) return diff('ui_3e2b0d3da52f', 'ram');
    if (after.water) return diff('editor_985f298991a8', 'water', SA.Phys.fmtWater);
    if (after.cool) return diff('editor_c7661f3af3be', 'cool', SA.Phys.fmtHeatRate);
    if (after.armor) return diff('ui_b9e763ad20da', 'armor');
    const hp = SA.V.maxHp(cell);
    return hp === after.hp ? null : SA.Config.text('salvage_max_hp', hp + ' → ' + after.hp);
  }

  // 只比较车上同款普通件的最低材质。耐久改装和唯一件有各自的价值，领取只入库，不替玩家换装。
  function mountedComparison(x) {
    if (x.unique) return {};
    const v = d().vehicle;
    let low = Infinity, high = 0, slot, lowest;
    SA.V.each(v, (cell, r, c, layer) => {
      if (cell.id !== x.id || SA.isUnique(cell)) return;
      const mt = cell.mt || 1;
      if (mt < low) { slot = null; lowest = cell; }
      low = Math.min(low, mt);
      high = Math.max(high, mt);
      // 同档有多件时优先比较完好的普通件。报废或专项改造的部件不能假定可原位替换。
      if (mt !== low || !SA.V.alive(cell) || cell.refit) return;
      const hurt = cell.hp < SA.V.maxHp(cell);
      if (!slot || (slot.hurt && !hurt)) slot = { r, c, layer, hurt };
    });
    // 仓库已有足够好的备用件时一并告知，不让车上的低材质误导玩家再拿一件。
    const mt = SA.Camp.stockMaterial(x.id);
    const stock = mt && (!high || (mt >= x.mt && mt > low))
      ? h('div', { class: 'muted' }, SA.Config.text('salvage_stock', SA.MATS[mt].name)) : null;
    if (!high) return { material: stock };
    const change = slot && partChange(v[slot.layer][slot.r][slot.c], x);
    const material = h('div', { class: x.mt > low && !stock ? 'salvage-higher' : 'muted' },
      SA.Config.text(low === high ? 'salvage_current' : 'salvage_mounted', SA.MATS[low].name),
      !slot && !SA.V.alive(lowest) ? ' · ' + SA.Config.text('ui_d392529f3b02') : null,
      change ? h('span', { class: 'salvage-change' }, change) : null, stock);
    if (!slot || !M[x.id].supply || x.mt <= low) return { material };
    // 同款锅炉只置换一个锚点，保留其它锅炉、载荷、武器及旧伤。装填率沿用车间的整车计算。
    const copy = SA.V.clone(v), { layer, r, c, hurt } = slot, part = SA.newCell(x.id, x.mt);
    copy[layer][r][c] = null;
    if (!SA.V.canPut(copy, x.id, r, c, part).fit) return { material };
    copy[layer][r][c] = part;
    const rate = car => Math.round(SA.V.stats(car).power * 100) + '%';
    const before = rate(v), after = rate(copy);
    return { material, swap: before === after ? null : h('div', { class: 'salvage-higher' },
      SA.Config.text(hurt ? 'salvage_repair_swap' : 'salvage_swap', before, after)) };
  }

  function salvageDialog(survivors, next, received, onReport = false, claimed = [], heading = null) {
    const opts = salvageOptions(survivors).sort((a, b) => !!b.unique - !!a.unique);
    if (!opts.length) { next(); return false; }
    // 缴获可能是赛后第一屏。先让玩家看到本场奖章和白旗判词，再挑额外零件。
    const list = h('div', { class: 'salvage' }, heading);
    // 绿色回执没有领取键，也不占三个候选位。跳过缴获只会放弃下方的额外一件。
    if (claimed.length) list.append(h('div', { class: 'salvage-claimed' },
      h('b', {}, '✓ ', SA.Config.text('arena_first_win_claimed')),
      ...claimed.map(item => {
        const rule = SA.uniqueByKey(item.key);
        const name = SA.Config.text('module_material_name', SA.MATS[item.mt].name, rule?.name || M[item.id].name);
        return h('span', {}, SA.SPR.moduleCanvas(item.id, 0.5, item.mt, rule?.look), name + ' ×' + item.count);
      })));
    const actions = opts.map(x => {
      const part = x.unique?.name || M[x.id].name;
      const name = x.mt > 1 ? SA.Config.text('module_material_name', SA.MATS[x.mt].name, part) : part;
      // 辅助件的效果无法从耐久和重量看出。展开时与车间共用模块说明及对应尺寸的挂点。
      const mount = SA.V.mountHint(x.id);
      const { material, swap } = mountedComparison(x);
      // 文本管理器按实物身份识别卡片，避免随机排序后沿用上次位于第一格的装备参数。
      const card = h('div', { class: `dlg-item ${x.unique ? 'uniq-card' : ''}`, 'data-page-key': `salvage:${x.unique?.key || x.id}:${x.mt}` },
        SA.SPR.moduleCanvas(x.id, 1, x.mt, x.look),
        h('div', { class: 'salvage-info' }, h('b', {}, part), ' ', matChip(x.mt), material,
          x.unique ? h('div', { class: 'uniq-note' }, SA.Config.text("camp_ui_b98b7fd2b55b"), ' · ', SA.Config.text("camp_ui_a42c41f45f38")) : null),
        h('details', {}, h('summary', {}, SA.Config.text('salvage_stats')),
          swap,
          M[x.id].desc ? h('div', { class: 'salvage-purpose' }, M[x.id].desc) : null,
          mount ? h('div', { class: 'salvage-mount' }, mount) : null,
          SA.UI.statLine(x.id, x.mt)));
      list.append(card);
      // 领取键与实物共用一张卡。按钮保留完整的读屏名称，窄屏无需重复一遍长材料名。
      const label = h('span', {}, SA.Config.text('camp_ui_88cd706e4c17'), h('span', { class: 'salvage-target' }, ' ', name));
      return { slot: card, label, primary: x.mt >= 5 || !!x.unique, onClick: () => {
        if (!SA.Camp.claimSalvage(x, received)) { SA.UI.toast(SA.Config.text("camp_ui_b4532df81ba6", name)); next(); return; }
        // 领取后立即落盘，后续解锁窗口期间刷新也保留这件缴获。
        SA.S.save();
        if (!onReport) SA.UI.toast(SA.Config.text("camp_ui_758a9a07c654", name));
        next();
      } };
    });
    const title = claimed.length ? SA.Config.text('salvage_bonus', 1) : SA.Config.text("camp_ui_5cbdfd1def9d");
    SA.UI.dialog(title, list, actions, SA.Config.text('salvage_skip'), next);
    return true;
  }

  // u.lines：额外的整句（比如支线开放），和解锁清单排在一起
  function unlockDialog({ title, u }, next) {
    const lines = [...unlockLines(u), ...(u.lines || [])];
    if (!lines.length && !u.note) { next(); return; }
    SA.UI.dialog(title, [
      u.note ? h('p', { style: 'margin-top:0' }, u.note) : null,
      h('div', { class: 'unlocks' }, lines.map(l => h('div', { class: 'warn', style: 'border-left-color:var(--gauge2)' }, l))),
    ], [{ label: SA.Config.text("camp_ui_f867f3417859"), primary: true, onClick: next }], false, next);
  }

  const matChip = (mt) => h('span', { class: 'chip mat', style: `--mat:${SA.MATS[mt].chip}` }, SA.MATS[mt].rank ? `${SA.MATS[mt].rank} · ${SA.MATS[mt].name}` : SA.MATS[mt].name);

  // ---------- 调试（控制台）----------
  // SA.dev.goto(3)：直接跳到第 3 章开头（前面各章的解锁全部发放）；SA.dev.unlockAll()：全部解锁；SA.dev.money(n)
  // 开发者面板：侧边栏底部的「开发者」按钮。上面是开发工具（新标签页打开），下面是存档调试
  // 新做的工具页 / 预览页加到 DEV_TOOLS 里就会出现在面板上；视觉样机不单独加，登记到 tools/labs.js（视觉样机馆）
  const DEV_TOOLS = [
    { url: 'tools/console.html', name: SA.Config.text("camp_ui_539b6bdddbc8"), desc: SA.Config.text("camp_ui_47cf65196c5f") },
    { url: 'tools/sim.html', name: SA.Config.text("camp_ui_97d149dcb1be"), desc: SA.Config.text("camp_ui_6cfad2f5dc0c") },
    { url: 'tools/module-editor.html', name: SA.Config.text("camp_ui_fb225353439f"), desc: SA.Config.text("camp_ui_b3c7072a567e") },
    { url: () => `tools/yard-chat-editor.html?scope=${encodeURIComponent(SA.YardChat.currentScope())}`, name: SA.Config.text("camp_ui_bab1744a894a"), desc: SA.Config.text("camp_ui_d33460ac22da") },
    { url: 'tools/module-candidates.html', name: SA.Config.text("camp_ui_31ed0912659c"), desc: SA.Config.text("camp_ui_c7fbdda8d1f8") },
    { url: 'tools/current.html', name: SA.Config.text("camp_ui_68916e754d56"), desc: SA.Config.text("camp_ui_8858a6eb422d") },
    { url: 'tools/lab.html', name: SA.Config.text("camp_ui_39cef72c84db"), desc: SA.Config.text("camp_ui_8c8dd8911276") },
  ];
  function devPanel() {
    const act = (label, fn, primary) => h('button', { class: `btn ${primary ? 'primary' : ''}`, onclick: () => { SA.UI.closeModal(); fn(); SA.UI.toast(label); } }, label);
    const sel = h('select', {}, SA.CAMPAIGN.map((ch, i) => h('option', { value: i, selected: i === chIndex() }, ch.name)));
    const row = (...kids) => h('div', { class: 'dialog-actions dev-row' }, kids);
    SA.UI.openModal(SA.Config.text("camp_ui_cf048cf5e66b"), h('div', { class: 'dev-panel' },
      h('h3', { class: 'help-h' }, SA.Config.text("camp_ui_ec2ca169eb2b")),
      h('div', { class: 'dev-tools' }, DEV_TOOLS.map(t => h('a', { class: 'dev-tool', href: typeof t.url === 'function' ? t.url() : t.url, target: '_blank', rel: 'noopener' },
        h('b', {}, t.name, h('span', { class: 'ext' }, ' ↗')), h('span', { class: 'muted' }, t.desc)))),
      h('h3', { class: 'help-h' }, SA.Config.text("camp_ui_c37040ee49f6")),
      row(act(SA.Config.text("camp_ui_b9da081735b5"), () => { dev.unlockAll(); dev.money(10000); dev.ingots(5); }, true),
        act('+£1000', () => dev.money(1000)),
        act(SA.Config.text("camp_ui_0ddfa306526a"), () => dev.ingots(3))),
      row(sel, act(SA.Config.text("camp_ui_2c3de48a2313"), () => dev.goto(+sel.value)), act(SA.Config.text("camp_ui_06a422a6b529"), () => SA.reset())),
      row(h('button', { class: 'btn', onclick: () => SA.UI.dialog(SA.Config.text("camp_ui_3634dd543577"), [
        h('p', { style: 'margin-top:0' }, SA.Config.text("camp_ui_66ff8d11b836")),
        h('p', { class: 'muted' }, SA.Config.text("camp_ui_9ca4f4cf8cc3")),
      ], [{ label: SA.Config.text("camp_ui_7bb4853e68bf"), primary: true, onClick: () => { SA.dev.resetVehicle(); SA.UI.refresh(); SA.UI.toast(SA.Config.text("camp_ui_1f40b649e19f")); } }]) }, SA.Config.text("camp_ui_3634dd543577")),
      h('span', { class: 'muted' }, SA.Config.text("camp_ui_fc390fa4f462"))),
      SA.StoryDev ? h('h3', { class: 'help-h' }, SA.Config.text("camp_ui_bcb19f0a0cb3")) : null,
      SA.StoryDev && row(h('button', { class: 'btn primary', onclick: () => { SA.UI.closeModal(); SA.StoryDev.browser(); } }, SA.Config.text("camp_ui_e1a951389c80")),
        SA.VictoryFinale ? h('button', { class: 'btn', onclick: () => { SA.UI.closeModal(); SA.VictoryFinale.play(); } }, SA.I18n?.locale === 'en' ? '🏆 Preview Victory Finale' : '🏆 预览夺冠结局动画') : null,
        h('label', { class: 'dev-check' }, h('input', { type: 'checkbox', checked: SA.StoryDev.enabled(), onchange: (e) => SA.StoryDev.setEnabled(e.target.checked) }), SA.Config.text("camp_ui_521ea8b0bbb7"))) || null,
      h('h3', { class: 'help-h' }, SA.Config.text("camp_ui_f95dcccbb04f")),
      row(h('button', { class: 'btn primary', onclick: sandbox }, SA.Config.text("camp_ui_ab9a20e4e946")), h('span', { class: 'muted' }, SA.Config.text("camp_ui_e0759ef96ec8")))));
  }

  // ---------- 试驾场：任选场地和对手 ----------
  // 对手来源：战役各关 / 终局锦标赛 / 我的蓝图 / 随机街头车 / 奇观车；可以改材料、AI 性格、枪法。
  const SB = { src: 'camp', foe: '1,0', player: '', terrain: '', mt: 0, style: '', aim: '', scene: '', bounds: '1' };   // 记住上一次的选择
  const SRC = [['camp', SA.Config.text("camp_ui_aef74652a522")], ['tour', SA.Config.text("camp_ui_481666d112b2")], ['mine', SA.Config.text("camp_ui_77209467c816")], ['workbench', SA.Config.text("camp_ui_82481210220a")], ['street', SA.Config.text("camp_ui_61da76cd5798")]];
  SRC.push(['rigs', SA.Config.text('rig_source')]);
  // 试驾选择框在打开时读取战斗规则目录；空值沿用对手性格，roam 仍表示默认游走。
  const STYLES = () => [['', SA.Config.text("camp_ui_2c2210ed86d7")], ['roam', SA.Config.text("camp_ui_ddb2fe50fb4b")],
    ...SA.AI_STYLES.filter(item => item.id !== 'wander').map(item => [item.id, `${item.name} · ${['初级', '中级', '高级'][item.tier - 1]}${item.training ? ' · 教学' : ''}`])];
  // 试驾只交接工作台当前这一台车。读回时用同一套作者清单核对尺寸、材料和实物身份。
  // 损坏、越界或指向封存件的记录整体丢弃，不让半辆车进入对局，也不改动玩家的任何槽位。
  const workbenchTrial = Object.freeze({
    store(vehicle, { name, terrain, style, from }) {
      const record = { name, terrain, style, from, cells: SA.StageCars.cellsOf(vehicle) };
      SA.Platform.storage.setItem(SA.Platform.keys.trial, JSON.stringify(record));
    },
    load() {
      let record;
      try {
        const raw = SA.Platform.storage.getItem(SA.Platform.keys.trial);
        if (!raw) return null;
        record = JSON.parse(raw);
      } catch {
        return null;
      }
      if (typeof record?.name !== 'string' || typeof record.from !== 'string') return null;
      if (record.terrain && (typeof record.terrain !== 'string' || !Object.hasOwn(SA.TERRAINS, record.terrain))) return null;
      if (record.style && !SA.AI_STYLES.some(style => style.id === record.style)) return null;
      const cells = record.cells;
      if (!Array.isArray(cells) || !cells.length || cells.length > SA.K.ROWS * SA.K.COLS * 2) return null;
      for (const entry of cells) {
        if (!Array.isArray(entry)) return null;
        const [layer, row, col, id, material, level] = entry;
        if (!SA.isActivePart(id) || layer !== Number(SA.V.layerOf(id) === 'side')) return null;
        if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
        if (!Number.isInteger(material) || material < 1 || material > SA.MAT_MAX) return null;
        if (!Number.isInteger(level) || level < 0 || level > SA.K.UP_MAX) return null;
      }
      const vehicle = SA.V.fromCells(record.name, cells);
      if (SA.V.hasParkedParts(vehicle) || !SA.V.validLayout(SA.V.layout(vehicle))) return null;
      if (JSON.stringify(SA.StageCars.cellsOf(vehicle)) !== JSON.stringify(cells)) return null;
      return record;
    },
  });

  // 某个来源的对手列表：{ key, name, make() → { v, aim, style, terrain, boss } }
  function sourceFoes(src) {
    if (src === 'rigs') return SA.RULES.friendly.rigs.map(spec => ({
      key: spec.id, name: SA.Config.text('rig_' + spec.id), make: () => ({ v: SA.V.showpiece(spec), aim: 0.8, style: spec.style }),
    }));
    if (src === 'camp') return SA.CAMPAIGN.flatMap((ch, ci) => ch.stages.flatMap((o, si) => o.unfinished ? [] : [{ key: `${ci},${si}`, name: `${ch.name.split(' · ')[0]} · ${o.name}${o.boss ? '【Boss】' : ''}`,
      make: () => ({ v: stage(ci, si).vehicle, aim: o.aim, style: o.style, terrain: o.terrain, boss: o.boss, statMultipliers: stage(ci, si).statMultipliers }) }]));
    if (src === 'tour') return SA.OPPONENTS.map((_, i) => ({ key: String(i), name: SA.Config.text("state_f98b29d88349", `${i + 1}`, SA.S.tourFoe(i).name),
      make: () => { const op = SA.S.opponent(i); return { v: op.vehicle, aim: op.aim, style: op.style, tactic: op.tactic, hpMul: op.hpMul, terrain: op.terrain, boss: i === SA.OPPONENTS.length - 1 }; } }));
    if (src === 'mine') return SA.Blueprints.mine().map((b, i) => ({ key: String(i), name: b.name, make: () => ({ v: SA.V.fromLayout(b.name, b), aim: 0.8 }) }));
    if (src === 'workbench') {
      const trial = workbenchTrial.load();
      if (!trial) return [];
      return [{
        key: '0',
        name: trial.from ? trial.name + '（' + trial.from + '）' : trial.name,
        make: () => ({
          v: SA.V.fromCells(trial.name, trial.cells),
          aim: 0.8,
          style: trial.style && trial.style !== 'wander' ? trial.style : null,
          terrain: trial.terrain,
        }),
      }];
    }
    return [{ key: 'rand', name: SA.Config.text("camp_ui_52f8d5a7fc8e"), make: () => { let v = null; for (let k = 0; k < SA.RULES.street.trialAttempts && !v; k++) v = SA.Street.build(SA.Config.text("camp_ui_77d99f34e0ae"), Math.random() < SA.RULES.street.trialBigChance); return { v, aim: SA.RULES.street.trialAim }; } }];
  }
  // 只检查来自蓝图和工作台的试驾车。正式关卡已有现役编排，街头车按需随机生成。
  function foeList(src) {
    const list = sourceFoes(src);
    return src === 'mine' ? list.filter(f => !SA.V.hasParkedParts(f.make().v)) : list;
  }
  // 工作台直达试驾场时，选中拼装台刚送来的车。
  function sandbox(src) {
    if (src && SRC.some(([k]) => k === src)) { SB.src = src; SB.foe = '0'; }
    if (src === 'rigs') { SB.player = 'stilts'; SB.foe = 'bull'; }
    const rigs = sourceFoes('rigs');
    const list = () => foeList(SB.src);
    if (!list().some(f => f.key === SB.foe)) SB.foe = (list()[0] || {}).key;
    const sel = (opts, cur, onchange) => h('select', { onchange: (e) => { onchange(e.target.value); draw(); } }, opts.map(([v, n]) => h('option', { value: v, selected: String(v) === String(cur) }, n)));
    const body = h('div', { class: 'sandbox' });
    let foe = null, starting = false;   // 当前预览的对手（开打时直接用它，随机街头车也是看到的这台）
    function build() {
      const f = list().find(x => x.key === SB.foe);
      const r = f && f.make();
      if (!r || !r.v) return null;
      // 保持原样时练习当前赛季的实际对手。手选材料时只看所选档位，不叠加赛季额外耐久。
      if (+SB.mt) { SA.Camp.prepareTrialVehicle(r.v, +SB.mt); r.hpMul = 1; }
      return { ...r, name: f.name.replace(/^.* · /, '').replace('【Boss】', ''), terrain: SB.terrain || r.terrain || 'flat',
        style: SB.style ? (SB.style === 'roam' ? null : SB.style) : r.style, aim: SB.aim ? +SB.aim : r.aim };
    }
    function draw(keepFoe) {
      if (!keepFoe) foe = build();
      body.innerHTML = '';
      const L = list();
      const player = rigs.find(x => x.key === SB.player)?.make().v || SA.V.repairedCopy(d().vehicle);
      const fieldRules = SB.player || SB.src === 'rigs' ? SA.RULES.friendly : null;
      const field = (label, el) => h('label', { class: 'sb-field' }, h('span', { class: 'muted' }, label), el);
      body.append(h('div', { class: 'sb-grid' },

        field(SA.Config.text('rig_player'), sel([['', SA.Config.text('rig_workshop')], ...rigs.map(x => [x.key, x.name])], SB.player, v => { SB.player = v; })),
        field(SA.Config.text("camp_ui_11474bd8ffc9"), sel(SRC, SB.src, (v) => { SB.src = v; SB.foe = (foeList(v)[0] || {}).key; })),
        field(SA.Config.text("camp_ui_4ea064c4d27d"), L.length ? sel(L.map(f => [f.key, f.name]), SB.foe, (v) => { SB.foe = v; }) : h('span', { class: 'muted' }, SA.Config.text("camp_ui_a3fe69faec8c"))),
        field(SA.Config.text("camp_ui_e1d28b717f1e"), sel([['', SA.Config.text("camp_ui_2c2210ed86d7")], ...SA.TERRAIN_ORDER.map(k => [k, SA.TERRAINS[k].name])], SB.terrain, (v) => { SB.terrain = v; })),
        field(SA.Config.text("camp_ui_7f72f06a8877"), sel([['', SA.Config.text("camp_ui_9cda7385a1f3")], ...Object.entries(SA.Scenes.NAMES).filter(([k]) => k !== 'qual')], SB.scene, (v) => { SB.scene = v; })),
        field(SA.Config.text('camp_ui_trial_bounds'), sel([['', SA.Config.text('camp_ui_trial_bounds_off')], ['1', SA.Config.text('camp_ui_trial_bounds_on')]], SB.bounds, (v) => { SB.bounds = v; })),   // 两头摆路障（和战役同一套边界），看场景的路障用
        field(SA.Config.text("camp_ui_6e17d786b77d"), sel([[0, SA.Config.text("camp_ui_90b59fe7f8ac")], ...SA.MATS.slice(1).map((m, i) => [i + 1, m.rank ? `${m.rank} · ${m.name}` : m.name])], SB.mt, (v) => { SB.mt = +v; })),
        field(SA.Config.text("camp_ui_b4566d6d030d"), sel(STYLES(), SB.style, (v) => { SB.style = v; })),
        field(SA.Config.text("camp_ui_f787b4997419"), sel([['', SA.Config.text("camp_ui_2c2210ed86d7")], ...[0.3, 0.5, 0.65, 0.8, 0.9, 1].map(a => [a, SA.Config.text("camp_ui_c8ae3a7850bc", `${a}`)])], SB.aim, (v) => { SB.aim = v; }))));
      if (!foe) { body.append(h('p', { class: 'muted' }, SA.Config.text("camp_ui_d44831886e06"))); return; }
      const t = SA.TERRAINS[foe.terrain], st = SA.V.stats(foe.hpMul > 1 ? SA.V.battleCopy(foe.v, foe.hpMul, true) : foe.v), me = SA.V.stats(player);
      // 两台实车按相同的子格比例落在同一条地线上，换车时能直接比较车高和轴距。
      const left = SA.UI.vehiclePreview(player, 1), right = SA.UI.vehiclePreview(foe.v, 1);
      const scale = 100 / (left.width + right.width), maxHeight = Math.max(left.height, right.height);
      for (const cv of [left, right]) cv.style.width = 'min(' + cv.width * scale + '%, ' + 100 * cv.width / maxHeight + 'cqh)';
      right.style.transform = 'scaleX(-1)';
      body.append(h('div', { class: 'sb-preview' },
        h('div', { class: 'vs-pic sb-cars', style: 'background:' + SA.PAL.bg[2] }, left, right),
        h('div', { class: 'sb-info' },
          h('b', {}, foe.name, foe.boss ? ' 【Boss】' : ''),
          h('div', {}, h('span', { class: 'chip' }, SA.Config.text("camp_ui_3c474f64f788", `${st.rating}`)), ' ', h('span', { class: 'chip' }, SA.Config.text("camp_ui_fa293fb5cc44", `${me.rating}`)), ' ',
            h('span', { class: 'chip' }, SA.Config.text("camp_ui_e5e3905101d7", `${(STYLES().find(x => x[0] === (foe.style || 'roam')) || STYLES()[1])[1]}`)), ' ', h('span', { class: 'chip' }, SA.Config.text("camp_ui_c8ae3a7850bc", `${foe.aim}`))),
          h('div', { class: 'terrain-note' }, h('b', {}, SA.Config.text("camp_ui_33c84e18e918", `${t.name}`)), h('span', { class: 'muted' }, t.desc)),
          !me.canDeploy ? h('div', { class: 'warn bad' }, SA.Config.text("camp_ui_c972b6b78afa", `${me.problems[0]}`)) : null)),
        h('div', { class: 'dialog-actions', style: 'padding:10px 0 0;justify-content:flex-start' },
          h('button', { class: 'btn primary', disabled: !me.canDeploy, onclick: () => {
            starting = true;
            SA.UI.closeModal();
            SA.Battle.start({ mode: 'friendly', sandboxVehicle: player, enemyVehicle: foe.v, enemyName: foe.name, aim: foe.aim, style: foe.style, tactic: SB.style ? undefined : foe.tactic, terrain: SB.terrain || foe.terrain, boss: foe.boss, statMultipliers: foe.statMultipliers, hpMul: foe.hpMul || 1, scene: SB.scene || undefined,
              frontGap: fieldRules?.frontGap, bounds: SB.bounds ? fieldRules?.bounds || { left: 0, right: 1280 } : undefined });
          } }, SA.Config.text("camp_ui_308605e6e972")),
          SB.src === 'street' ? h('button', { class: 'btn', onclick: () => draw() }, SA.Config.text("camp_ui_2f07427ad654")) : null));
    }
    SA.UI.openModal(SA.Config.text("camp_ui_fd7105d81b1c"), body, () => {
      // 直达试驾或战后重选时，窗口背后没有可以恢复操作的游戏页面。
      if (!starting && (!SA.current || SA.current === 'battle')) location.reload();
    });
    draw();
  }

    // 在指定地形上和某一关的对手打一场友谊赛（不结算、不留损伤）；控制台用
  function drive(terrain = 'crates', foe = '1,0', trial = null) {
      const [ci, si] = String(foe).split(',').map(Number), st = stage(ci, si);
      if (!st) return;
      SA.Battle.start({ mode: 'friendly', enemyVehicle: st.vehicle, enemyName: st.name, aim: st.aim, style: st.style, terrain, statMultipliers: st.statMultipliers, hpMul: 1, trial, scene: trial?.audienceScene });
  }

  // 仅供开发试驾。普通履带与四足共用上装。承重试驾只在两张可压穿的地图上换装重甲。
  function terrainTrial(field, quad, heavy = false) {
    const loadTest = heavy && !quad && (field === 'floe' || field === 'pithead');
    const chassis = quad ? [[10, 6, 'quad']] : [[10, 6, 'track'], [10, 8, 'track']];
    const parts = loadTest
      ? [...chassis, [8, 4, 'armor_heavy'], [8, 6, 'armor_heavy'], [8, 8, 'boiler'],
        [6, 6, 'armor_heavy'], [6, 8, 'armor_heavy'], [5, 7, 'helmet'], [5, 8, 'mg_s']]
      : [...chassis, [8, 6, 'boiler'], [9, 8, 'helmet'], [9, 9, 'mg_s'], [6, 6, 'mortar'], [8, 9, 'cannon_s']];
    const vehicle = SA.V.fromCells(SA.RULES.initial.vehicleName, parts.map(p => [0, ...p, loadTest ? 1 : 2]));
    const foe = stage(1, 1);
    // 6.72 吨重车从薄冰或炉底的近侧起步。静止时分散承重，前进后由真实触地点决定何时压穿。
    return { mode: 'friendly', terrain: field, scene: 'rural', enemyVehicle: foe.vehicle, enemyName: foe.name,
      frontGap: loadTest ? 448 : undefined,
      aim: foe.aim, style: foe.style, statMultipliers: foe.statMultipliers,
      trial: { vehicle, seed: 48, selected: 'mg_s', pace: 1, terrainTest: true } };
  }

  // 隔离的山坡对照。实车八格宽，前端重甲与侧甲叠装，撞石和移石只差同一块硬岩。
  // 断节样本换为能由余节托住重心的装配，不向战役、进度或蓝图写入任何改装。
  function chassisTrial(kind, quad = true) {
    const opts = terrainTrial('spur', quad), broken = kind === 'section';
    // 同样的车位和直道长度，只反转高差。留出两端平台，驶离斜面后仍可检验速度回落。
    if (kind === 'level' || kind === 'up' || kind === 'down') {
      const rise = kind === 'level' ? 0 : kind === 'up' ? -1.2 : 1.2;
      opts.terrain = { id: 'spur', name: SA.TERRAINS.hills.name, relief: true, frontGap: 668,
        profile: [[0, rise], [12, rise], [36, -rise], [48, -rise]] };
      return opts;
    }
    const cells = [[0, 10, 4, 'quad', 1], [0, 10, 8, 'quad', 1]];
    if (broken) {
      for (const p of [[8, 4, 'boiler'], [8, 6, 'cockpit'], [7, 5, 'mg_s'], [8, 8, 'water']])
        cells.push([0, ...p, 1]);
    } else {
      for (const p of [[8, 9, 'boiler_s'], [8, 8, 'boiler_s'], [7, 8, 'helmet']]) cells.push([0, ...p, 1]);
      cells.push([0, 6, 8, 'mg_s', 1, 0, { facing: -1 }]);
      for (let r = 0; r <= 8; r += 2) cells.push([0, r, 10, 'armor_heavy', 1], [1, r, 10, 'slope_armor', 1]);
    }
    opts.trial.vehicle = SA.V.fromCells(SA.RULES.initial.vehicleName, cells);
    const h = broken ? 1 : 4.9;
    opts.terrain = { id: 'spur', name: SA.TERRAINS.hills.name, relief: true, frameHull: true, frontGap: 668,
      profile: [[0, h], [14, h], [34, -h], [48, -h]],
      solids: kind === 'rock' ? [{ x: 24, w: 1.06, h: 2.18, kind: 'basalt', tier: 1, strikeOnly: true }] : [] };
    return opts;
  }

  // 突围直达页复用十二场正式签位、编队和危机。只传内建车型，在隔离试驾中结算。
  function convoyTrial(field, quad, steam) {
    const pair = SA.S.Blueprints.previewConvoy(quad, steam);
    if (!pair || !SA.Gauntlet.byField(field)) return null;
    const gauntlet = SA.Gauntlet.plan(field);
    const finale = gauntlet.vehicles.at(-1);
    const first = SA.V.weaponGroups(pair.primary).find(group => !group.autoDefend && !group.allBlocked);
    return {
      mode: 'friendly',
      terrain: field,
      enemyVehicle: finale.vehicle,
      enemyName: finale.name,
      allies: [{ vehicle: pair.primary }, { vehicle: pair.wingman, wingman: true }],
      wingman: true,
      wingMode: pair.wingMode,
      gauntlet,
      trial: { vehicle: pair.primary, seed: 20261230, selected: pair.selected ?? first.id, pace: 1, terrainTest: true },
    };
  }

  // 序战玩家固定驾驶履带车。女王号可由工作台重配，用与开战相同的关卡副本核对两层模块。
  // 机甲头盔、骑士手臂与腿部挂件也使用腿式画笔，不能只看底盘或剩余耐久。
  function openingNeedsLegs() {
    let needed = false;
    SA.V.each(stage(5, 5).vehicle, cell => {
      if (/^(quad$|biped$|mech_|leg_|knight_)/.test(cell.id)) needed = true;
    });
    return needed;
  }

  // 两场试驾用同一副履带。单人舱保证未选组不会自行开火，换组仍按正式驾驶员规则排队装填。
  // 只从固定清单造临时车，网址不接收任意蓝图、数值或存档。对手直接取关卡车的战斗副本。
  function feelTrial(round, version, opening = false) {
    const heavy = round === 2;
    const parts = heavy ? [
      [8, 4, 'water'], [8, 6, 'boiler'], [8, 8, 'boiler_s'], [8, 9, 'cannon_heavy'],
      [7, 6, 'helmet'], [7, 7, 'plate'], [7, 8, opening ? 'plate' : 'mortar_s'],
    ] : [
      [8, 4, 'boiler'], [8, 6, 'water'], [8, 8, 'armor'], [8, 9, 'tank_tall'], [8, 10, 'boiler_s'],
      [7, 8, 'helmet'], [7, 9, 'plate'], [7, 10, 'cannon_m'], [8, 11, 'cannon_s'], [9, 11, 'mg_s'],
    ];
    for (const c of [4, 6, 8, 10]) parts.push([10, c, 'track']);
    // 序战保留五档主炮，旧副炮位换成铁皮，第一段操作只需认识一门武器。
    // 二档锅炉能边开炮边行驶，车体仍经不起巨炮。
    const vehicle = SA.V.fromCells(SA.RULES.initial.vehicleName, parts.map(part =>
      [0, ...part, opening && part[2] !== 'cannon_heavy' ? 2 : heavy ? 5 : 3]));
    // 直达试驾跳过出战黑板，仍让本车开火声优先于其余战场录音开始解码。
    const previous = ['v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10', 'v11', 'v12', 'v13', 'v14', 'v15'].includes(version);
    // v15 保留持续爆燃作对照。默认两场按履带分档点火，随后转入低声运转。
    const dieselIdle = !version, dieselTracks = dieselIdle || version === 'v15', steamTracks = version === 'v14';
    const risingCrowd = dieselTracks || steamTracks || version === 'v13';
    const contactAudio = risingCrowd || version === 'v12';
    const audienceScene = contactAudio || version === 'v11' ? (heavy ? 'qual' : 'alley') : null;
    const arenaShow = !!audienceScene || version === 'v10';
    const steelImpact = arenaShow || version === 'motion' || version === 'v9';
    const standAudio = steelImpact || version === 'v8';
    const yardAudio = standAudio || version === 'v7';
    const fieldAudio = yardAudio || version === 'v6';
    const heavyView = heavy && (fieldAudio || previous);
    const audio = { heavyView, fieldAudio, yardAudio, standAudio, steelImpact, arenaShow, audienceScene, contactAudio, risingCrowd, steamTracks, dieselTracks, dieselIdle };
    // 预取与进场并行。序战里即便只缺一条备用炮声，也不能让标题退场后一直停在桌面。
    SA.BattleAudio?.prepare?.(vehicle, audio);
    const trial = {
      round, version, vehicle, seed: heavy ? 1927 : 1864, selected: heavy ? 'cannon_heavy' : 'mg_s',
      // v6 至 v15 与默认组共用九成速，v9 及以前保留原侧挂与残架规则。其他单因素对照沿用原速。
      ...audio, pace: fieldAudio && version !== 'motion' ? 0.9 : 1,
      roofCover: version !== 'base' && version !== 'motion',
      originalView: version === 'base' || version === 'rules',
      // 第二场可直接与上一版比较。规则、视听各用自己的开关，普通友谊赛与战役不进试验。
      heavyRules: heavy && (!version || version === 'rules' || previous),
      // v2 即时拆件，v3 分层撕裂，v4 每件定格，v5 起一次受阻后连续回速。
      heavyImpact: heavyView && version !== 'v2',
      heavyPunch: heavyView && version !== 'v2' && version !== 'v3', heavyFlow: heavyView && (fieldAudio || version === 'v5'),
    };
    if (!opening) return drive('flat', heavy ? '1,3' : '1,1', trial);
    // 独立对局只取女王号的整车副本，不走正式挑战的解锁、奖励、损伤及重试入口。
    const queen = stage(5, 5);
    trial.pace = 1;
    // 序战巨炮固定按额定威力收尾，独立于正式关卡的伤害倍率。
    SA.Battle.start({ mode: 'friendly', openingDuel: true, trial, boss: true, scene: 'qual',
      terrain: 'flat', bounds: queen.chapter.bounds, enemyVehicle: queen.vehicle,
      enemyName: queen.name, statMultipliers: { ...queen.statMultipliers, damage: 1 } });
  }

  return {
    salvageDialog, unlockDialog, matChip, openingNeedsLegs,
    openingDuel: () => feelTrial(2, undefined, true),
    ...(!SA.RELEASE && { devPanel, sandbox, workbenchTrial, feelTrial, terrainTrial, chassisTrial, convoyTrial }),
  };
})();
