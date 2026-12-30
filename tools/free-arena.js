// 本地预览才载入这份自由赛配置台。黑板只负责展示和切页，实战仍走原有的无损试驾。
if (SA.LOCAL_PREVIEW && !SA.RELEASE) SA.FreeArena = (() => {
  const d = () => SA.S.d;
  // 分段场直接使用图纸代号和图纸自己的场界。特殊玩法仍需要原场的旗帜或桥面。
  const courses = ['logging', 'marsh', 'quarry', 'foundry', 'canal'];
  // 下拉框和直达链接共用同一份目录。脚本比场地配置更早加载，等到打开配置台再取值。
  function terrainIds(special = '') {
    const order = SA.TERRAIN_FREE_ORDER || SA.TERRAIN_ORDER;
    if (special) return order.filter(id => !Object.hasOwn(SA.TerrainFields, id));
    return [...new Set([...order, ...courses])];
  }
  // 自由赛配置台状态：保留本轮已选玩法模式、地形、对手与强度。
  const freeCfg = { specialMode: '', src: 'camp', foe: '1,1', player: '', terrain: '', mt: 0, style: '', aim: '', scene: '', bounds: '1', streetCar: null };
  const FREE_MODE_OPTS = () => [
    ['', SA.Config.text('free_mode_duel')],
    ['flag', SA.Config.text('free_mode_flag')],
    ['bridge', SA.Config.text('free_mode_bridge')],
    ['swarm', SA.Config.text('free_mode_swarm')],
    ['castle', SA.Config.text('free_mode_castle')],
  ];
  const freeModeLabel = (m) => SA.Config.text(m ? 'free_mode_' + m : 'free_mode_duel');
  function freeRigs() {
    return (SA.RULES.friendly?.rigs || []).map(spec => ({
      key: spec.id, name: SA.Config.text('rig_' + spec.id),
      make: () => ({ v: SA.V.showpiece(spec), aim: 0.8, style: spec.style }),
    }));
  }
  function freeSources() {
    const en = SA.I18n?.locale === 'en';
    return [
      ['camp', SA.Config.text('camp_ui_aef74652a522')],
      ['tour', SA.Config.text('camp_ui_481666d112b2')],
      ['side', en ? 'Side & Special Rigs' : '花园 / 深海 / 重装'],
      ['rigs', SA.Config.text('rig_source')],
      ['mine', SA.Config.text('camp_ui_77209467c816')],
      ['street', SA.Config.text('camp_ui_61da76cd5798')],
    ];
  }
  function freeFoeList(src) {
    if (src === 'rigs') return freeRigs();
    if (src === 'camp') return SA.CAMPAIGN.flatMap((ch, ci) => ch.stages.flatMap((o, si) => o.unfinished ? [] : [{
      key: `${ci},${si}`, name: `${ch.name.split(' · ')[0]} · ${SA.Camp.stage(ci, si)?.name || o.name}${o.boss ? '【Boss】' : ''}`,
      make: () => { const sg = SA.Camp.stage(ci, si); return { v: SA.V.clone(sg.vehicle), aim: sg.aim, style: sg.style, tactic: sg.challenge?.tactic, terrain: sg.terrain, boss: sg.boss, statMultipliers: sg.statMultipliers }; },
    }]));
    if (src === 'tour') return (SA.OPPONENTS || []).map((_, i) => ({
      key: String(i), name: SA.Config.text('state_f98b29d88349', `${i + 1}`, SA.S.tourFoe(i).name),
      make: () => { const op = SA.S.opponent(i); return { v: SA.V.clone(op.vehicle), aim: op.aim, style: op.style, tactic: op.tactic, hpMul: op.hpMul, terrain: op.terrain, boss: i === SA.OPPONENTS.length - 1 }; },
    }));
    if (src === 'side') return (SA.SIDE_LINES || []).flatMap(line => (line.episodes || []).map(ep => ({
      key: ep.id, name: `${line.name} · ${ep.name}`,
      make: () => ({ v: SA.Side.vehicle(ep), aim: ep.aim ?? 0.75, style: ep.style, tactic: ep.tactic, terrain: ep.terrain || 'flat', boss: !!ep.boss }),
    })));
    if (src === 'mine') return (SA.Blueprints?.mine?.() || []).map((b, i) => ({
      key: String(i), name: b.name,
      make: () => ({ v: SA.V.fromLayout(b.name, b), aim: 0.8 }),
    })).filter(f => !SA.V.hasParkedParts(f.make().v));
    return [{
      key: 'rand', name: SA.Config.text('camp_ui_52f8d5a7fc8e'),
      make: () => {
        if (!freeCfg.streetCar) {
          let v = null;
          for (let k = 0; k < SA.RULES.street.trialAttempts && !v; k++) v = SA.Street.build(SA.Config.text('camp_ui_77d99f34e0ae'), Math.random() < SA.RULES.street.trialBigChance);
          freeCfg.streetCar = v;
        }
        return freeCfg.streetCar && { v: SA.V.clone(freeCfg.streetCar), aim: SA.RULES.street.trialAim };
      },
    }];
  }
  function buildFreeCustom() {
    const D = d(), rigs = freeRigs(), list = freeFoeList(freeCfg.src);
    if (!list.some(f => f.key === freeCfg.foe)) freeCfg.foe = (list[0] || {}).key || '';
    const f = list.find(x => x.key === freeCfg.foe);
    const raw = f?.make?.() || {};
    const v = raw.v;
    let hpMul = raw.hpMul || 1;
    if (v && +freeCfg.mt) { SA.Camp.prepareTrialVehicle(v, +freeCfg.mt); hpMul = 1; }
    const player = rigs.find(x => x.key === freeCfg.player)?.make().v || SA.V.repairedCopy(D.vehicle);
    const themes = { swarm: 'snow', castle: 'highland', flag: 'dual_highland', bridge: 'bridge' };
    const terrain = freeCfg.terrain || (freeCfg.specialMode ? themes[freeCfg.specialMode] : (raw.terrain || 'flat'));
    const style = freeCfg.style ? (freeCfg.style === 'roam' ? null : freeCfg.style) : raw.style;
    const aim = freeCfg.aim ? +freeCfg.aim : (raw.aim ?? 0.8);
    const foeName = (f?.name || v?.name || '').replace(/^.* · /, '').replace('【Boss】', '');
    const profile = courses.includes(terrain) || Object.hasOwn(SA.TerrainFields, terrain);
    const fieldRules = !profile && (freeCfg.player || freeCfg.src === 'rigs') ? SA.RULES.friendly : null;
    // 奇观样车按原车谱出战，只豁免车体最低装配数量。车间自车仍按正常条件检查。
    const stats = SA.V.stats(player, { ignoreHullMin: !!freeCfg.player, includeSkills: false });
    const start = () => {
      if (D !== d() || !v || !stats.canDeploy) return false;
      return SA.Battle.start({
        mode: 'friendly', freeArena: true, freeKey: 'custom',
        specialMode: freeCfg.specialMode || undefined,
        swarmCount: freeCfg.specialMode === 'swarm' ? 4 : undefined,
        allyCount: freeCfg.specialMode === 'castle' ? 3 : freeCfg.specialMode === 'flag' ? 2 : undefined,
        enemyCount: freeCfg.specialMode === 'flag' ? 2 : undefined,
        sandboxVehicle: SA.V.clone(player), enemyVehicle: SA.V.clone(v), enemyName: foeName,
        aim, style, tactic: freeCfg.style ? undefined : raw.tactic,
        terrain: freeCfg.terrain || (freeCfg.specialMode ? undefined : (raw.terrain || 'flat')),
        boss: !!raw.boss || freeCfg.specialMode === 'castle',
        statMultipliers: freeCfg.specialMode === 'castle' ? undefined : raw.statMultipliers,
        hpMul, scene: freeCfg.scene || undefined,
        frontGap: fieldRules?.frontGap,
        bounds: !profile && freeCfg.bounds ? fieldRules?.bounds || { left: 0, right: 1280 } : undefined,
      });
    };
    return { player, v, stats, terrain, list, rigs, start, profile,
      rating: v ? SA.V.stats(hpMul > 1 ? SA.V.battleCopy(v, hpMul, true) : v).rating : 0 };
  }

  // 自由赛图纸不另起名字。把同一组标高、洞顶、掩体和水位缩成实线横剖面，点图换场。
  // 只在打开配置台时读本页参数，不能把预设、正式赛或存档的地形悄悄改掉。
  let requested = true;
  function reliefPicker(h, select, render) {
    const key = freeCfg.terrain, all = Object.keys(SA.TerrainFields);
    const selected = all.includes(key);
    function card(id, choose) {
      const def = SA.TerrainFields[id](), c = document.createElement('canvas');
      c.width = 220; c.height = 80; c.style.cssText = 'display:block;width:100%;height:100%;image-rendering:pixelated';
      const g = c.getContext('2d'), lines = [...def.profile, ...(def.vault || def.canopy || [])];
      // 柱阵的静态剖面取升到顶点时的各柱高度，战斗仍从全平的开局开始。
      if (def.columns) for (let j = 0; j < def.profile.length; j++) def.profile[j][1] = def.columns[j >> 1];
      const top = Math.max(...lines.map(p => p[1])), low = Math.min(...lines.map(p => p[1]));
      const sx = 220 / def.profile.at(-1)[0], sy = 51 / Math.max(7, top - low);
      const x = u => Math.round(u * sx), y = v => 68 - Math.round((v - low) * sy);
      const sky = { parade: '#fff2cb', ford: '#adc19a', cutwater: '#bacad6', floe: '#e3f4ff', salient: '#958469',
        hadrian: '#75847c', retort: '#b37055', dover: '#c1d4d5', tower: '#c9bfaa', crystal: '#cce1cb', clock: '#624434', pumphouse: '#875b46' };
      g.fillStyle = sky[id] || (def.vault ? '#537376' : def.gate ? '#ce9165' : '#adb3a6');
      g.fillRect(0, 0, 220, 80);
      function face(points, base, color) {
        g.beginPath(); g.moveTo(0, base);
        for (const [u, v] of points) g.lineTo(x(u), y(v));
        g.lineTo(220, base); g.fillStyle = color; g.fill();
        g.lineWidth = 2; g.strokeStyle = '#ebd199'; g.stroke();
      }
      if (def.vault) face(def.vault, 0, '#25333a');
      if (def.canopy) face(def.canopy, 0, '#387267');
      for (const p of def.pools || []) {
        g.fillStyle = '#488491';
        g.fillRect(x(p.l), y(p.level + (p.tide?.height || 0)), x(p.r) - x(p.l), 80);
      }
      if (id === 'balance') {
        // 预览以一侧压低的桥臂和固定轴心区分水平开局的活动场。
        g.fillStyle = '#354452'; g.fillRect(99, 8, 22, 72);
        for (const d of [-1, 1]) for (const arm of [46, 91]) {
          g.beginPath(); g.moveTo(110, 10); g.lineTo(110 + arm * d, 45 + arm * d / 5);
          g.strokeStyle = '#394247'; g.stroke();
        }
        g.beginPath(); g.moveTo(0, 23); g.lineTo(220, 67);
        g.strokeStyle = '#783224'; g.lineWidth = 8; g.stroke();
        g.beginPath(); g.arc(110, 51, 8, 0, 2 * Math.PI); g.fillStyle = '#dba350'; g.fill();
      } else face(def.profile, 84, id === 'floe' ? '#55788a' : id === 'parade' ? '#bca381' : '#3d3934');
      const ter = SA.Terrain.create(id, 0, 0);
      // 巨塔三跨石券按所在平台取高。钟桥直接缩放开局锤位，避免水平桥面和其他平地混淆。
      if (def.stairs) {
        const span = ter.len / 3, grid = 2 * SA.K.CELL;
        for (let u = span / 2; u < ter.len; u += span) {
          const cx = x(u / grid), cy = y(-ter.at(ter.x0 + u) / grid) + 30;
          g.beginPath(); g.arc(cx, cy, 23, Math.PI, 2 * Math.PI);
          g.lineTo(cx + 23, 84); g.lineTo(cx - 23, 84); g.fillStyle = '#191e26'; g.fill();
        }
      }
      if (def.sweep) {
        const { ox, oy, radius, current } = SA.TerrainLondon.clock(ter);
        const z = (y(0) - 5) / -oy, cx = 110 + (current.x - ox) * z, cy = y(0) + current.y * z;
        g.beginPath(); g.moveTo(110, 0); g.lineTo(cx, cy); g.strokeStyle = '#efc074'; g.lineWidth = 4; g.stroke();
        g.beginPath(); g.arc(cx, cy, radius * z, 0, 2 * Math.PI); g.fillStyle = '#b37435'; g.fill(); g.stroke();
      }
      for (const p of def.beds || []) if (p.kind === 'glass') {
        g.fillStyle = '#8ce5e6';
        g.fillRect(x(p.l), y(-ter.at(ter.x0 + p.l * 48) / 48) - 1, x(p.r) - x(p.l), 5);
      }
      for (const p of ter.solids) {
        const u = (p.x0 - ter.x0) / (2 * SA.K.CELL);
        g.fillStyle = p.kind === 'iron' ? '#7a382a' : '#30272a';
        g.fillRect(x(u), y(-p.y0 / (2 * SA.K.CELL)), Math.max(2, Math.round((p.x1 - p.x0) * sx / (2 * SA.K.CELL))),
          Math.max(3, Math.round((p.y1 - p.y0) * sy / (2 * SA.K.CELL))));
      }
      for (const z of def.hazards || []) {
        const h = z.kind === 'vent' ? 19 : z.kind === 'fume' ? 7 : 3;
        g.fillStyle = z.kind === 'vent' ? '#fff7da' : z.kind === 'fume' ? '#afa248' : '#2f2830';
        const u = (z.l + z.r) / 2;
        g.fillRect(x(z.l), y(-ter.at(ter.x0 + u * 48) / 48) - h, Math.max(2, x(z.r) - x(z.l)), h);
      }
      const button = h('button', { type: 'button', onclick: choose, 'aria-label': def.name }, c);
      button.style.cssText = 'cursor:pointer;padding:1px;min-width:0;background:#201a17;border:2px solid ' +
        (id === key ? '#f6c46a' : '#836844');
      return button;
    }
    // 使用原生弹层处理键盘关闭和焦点恢复。场地增多时只滚动弹层，不把开战拉杆挤到屏外。
    function open() {
      const panel = document.createElement('dialog');
      panel.style.cssText = 'background:#262321;border:2px solid #b0905a;padding:8px;max-height:65vh;width:min(750px,82vw)';
      const grid = document.createElement('div');
      grid.style.cssText = 'display:grid;gap:6px;grid-template-columns:repeat(auto-fit,minmax(min(146px,100%),1fr))';
      for (const id of all) grid.append(card(id, () => { panel.close(); freeCfg.terrain = id; render(); }));
      panel.append(grid);
      panel.onclick = e => { if (e.target === panel) panel.close(); };
      panel.onclose = () => panel.remove();
      document.body.append(panel); panel.showModal();
    }
    const current = card(selected ? key : all[0], open);
    // 图纸只用剖面表示。旧菜单仍然保留全部原项，选中图纸时收窄到下拉箭头，避免再列一次同名旧场。
    current.style.cssText += selected ? ';flex:1;height:32px' : ';width:38%;max-width:72px;height:26px';
    select.style.minWidth = 0;
    if (selected) { select.selectedIndex = -1; select.style.cssText += ';flex:0 0 26px;padding:0'; }
    const row = h('div', {}, select, current);
    row.style.cssText = 'display:flex;gap:3px;align-items:center;min-width:0';
    return row;
  }

  function freeCustomPoster(cfg, s, contender, render) {
    const h = SA.h;
    // 特殊玩法只显示可直接转换成该玩法目标的基础场地。正式长场在普通自由赛中使用原始图纸。
    const terrainOptions = terrainIds(freeCfg.specialMode)
      .map(id => [id, id === 'quarry' ? SA.Terrain.quarry().name : SA.TERRAINS[id].name]);
    const sel = (opts, curVal, onChange) => h('select', {
      class: 'free-sel',
      onchange: (ev) => { onChange(ev.target.value); render(); },
    }, opts.map(([v, n]) => h('option', { value: v, selected: String(v) === String(curVal) }, n)));
    const field = (label, el) => h('label', { class: 'free-field' }, h('span', {}, label), el);
    const styles = [['', SA.Config.text('camp_ui_2c2210ed86d7')], ['roam', SA.Config.text('camp_ui_ddb2fe50fb4b')],
      ...(SA.AI_STYLES || []).filter(item => item.id !== 'wander').map(item => [item.id, item.name])];
    const terr = SA.TERRAINS[cfg.terrain];
    const terrainSelect = sel([['', SA.Config.text('free_terrain_auto')], ...terrainOptions], freeCfg.terrain, v => { freeCfg.terrain = v; });
    return [
      h('div', { class: 'ar-kick ar-challenge-id' }, SA.Config.text('league_free'), ' · ', freeModeLabel(freeCfg.specialMode)),
      h('div', { class: 'ar-title challenge-title' }, SA.Config.text('free_custom_title')),
      h('div', { class: 'free-config-grid' },
        field(SA.Config.text('free_mode_label'), sel(FREE_MODE_OPTS(), freeCfg.specialMode, v => {
          freeCfg.specialMode = v;
          if (v && cfg.profile) freeCfg.terrain = '';
        })),
        h('div', { class: 'free-field' }, h('span', {}, SA.Config.text('camp_ui_e1d28b717f1e')),
          freeCfg.specialMode ? terrainSelect : reliefPicker(h, terrainSelect, render)),
        field(SA.Config.text('rig_player'), sel([['', SA.Config.text('rig_workshop')], ...cfg.rigs.map(x => [x.key, x.name])], freeCfg.player, v => { freeCfg.player = v; })),
        field(SA.Config.text('camp_ui_11474bd8ffc9'), sel(freeSources(), freeCfg.src, v => { freeCfg.src = v; freeCfg.streetCar = null; freeCfg.foe = (freeFoeList(v)[0] || {}).key || ''; })),
        field(SA.Config.text('camp_ui_4ea064c4d27d'), cfg.list.length
          ? sel(cfg.list.map(f => [f.key, f.name]), freeCfg.foe, v => { freeCfg.foe = v; })
          : h('span', { class: 'px-small' }, SA.Config.text('camp_ui_a3fe69faec8c'))),
        field(SA.Config.text('camp_ui_7f72f06a8877'), sel([['', SA.Config.text('camp_ui_9cda7385a1f3')], ...Object.entries(SA.Scenes?.NAMES || {}).filter(([k]) => k !== 'qual')], freeCfg.scene, v => { freeCfg.scene = v; })),
        field(SA.Config.text('camp_ui_6e17d786b77d'), sel([[0, SA.Config.text('camp_ui_90b59fe7f8ac')], ...SA.MATS.slice(1).map((m, i) => [i + 1, m.rank ? `${m.rank} · ${m.name}` : m.name])], freeCfg.mt, v => { freeCfg.mt = +v; })),
        field(SA.Config.text('camp_ui_b4566d6d030d'), sel(styles, freeCfg.style, v => { freeCfg.style = v; })),
        field(SA.Config.text('camp_ui_f787b4997419'), sel([['', SA.Config.text('camp_ui_2c2210ed86d7')], ...[0.3, 0.5, 0.65, 0.8, 0.9, 1].map(a => [a, SA.Config.text('camp_ui_c8ae3a7850bc', `${a}`)])], freeCfg.aim, v => { freeCfg.aim = v; })),
        cfg.profile ? null : field(SA.Config.text('camp_ui_trial_bounds'), sel([['1', SA.Config.text('camp_ui_trial_bounds_on')], ['', SA.Config.text('camp_ui_trial_bounds_off')]], freeCfg.bounds, v => { freeCfg.bounds = v; }))),
      cfg.v ? h('div', { class: 'challenge-versus ar-opponent-preview free-custom-vs' },
        contender(cfg.player, false, s.rating),
        h('span', { class: 'challenge-vs', 'aria-label': 'VS' }, 'VS'),
        contender(cfg.v, true, cfg.rating, true)) : null,
      h('div', { class: 'free-preset-meta' },
        h('span', { class: 'free-chip' }, freeModeLabel(freeCfg.specialMode)),
        terr ? h('span', { class: 'free-chip terr' }, [terr.name, terr.desc].filter(Boolean).join(' · ')) : null,
        freeCfg.src === 'street' ? h('button', { type: 'button', class: 'btn small', onclick: () => { freeCfg.streetCar = null; render(); } }, SA.Config.text('camp_ui_2f07427ad654')) : null),
      terr?.tip?.trim() ? h('div', { class: 'terrain-note', role: 'note' },
        h('b', {}, terr.name), h('span', { class: 'muted' }, terr.tip.trim())) : null,
      h('div', { class: 'free-no-record' }, SA.Config.text('free_no_record')),
    ];
  }

  // 预设只用关卡车副本，重新出战不带入本场战损。
  function entries() {
    const D = d();
    const player = SA.V.repairedCopy(D.vehicle);
    const stage = SA.Camp.stage;
    const queen = stage(5, 5), widow = stage(1, 2), duke = stage(2, 5), tank = stage(3, 5), bastion = stage(4, 5);
    const en = SA.I18n?.locale === 'en';
    const presetDefs = [
      { key: 'preset:flag', name: en ? 'Twin Highlands CTF' : '夺旗双高地', specialMode: 'flag', terrain: 'dual_highland', allyCount: 2, enemyCount: 2, stage: duke,
        blurb: en ? '2v2 Capture the Flag across twin highlands with respawns.' : '双高地 2v2 夺旗混战：阵亡可复活，率先冲抵敌方旗帜取胜。' },
      { key: 'preset:bridge', name: en ? 'Iron Bridge Defense' : '单桥守卫战', specialMode: 'bridge', terrain: 'bridge', stage: bastion,
        blurb: en ? 'Hold or break the elevated Victorian iron bridge line.' : '高架铁桥双层路线攻防：抢占桥面制高点或突破防线。' },
      { key: 'preset:swarm', name: en ? 'Snowfield Swarm' : '雪原蜂群冲锋', specialMode: 'swarm', terrain: 'snow', swarmCount: 4, stage: widow,
        blurb: en ? 'Survive a 4-rig rushing swarm across slippery snow.' : '深雪低抓地荒原：迎战四台高速冲锋战车的蜂群围攻。' },
      { key: 'preset:castle', name: en ? 'Highland Castle Siege' : '高地远征攻城', specialMode: 'castle', terrain: 'highland', allyCount: 3, stage: queen,
        blurb: en ? 'Lead 3 rigs uphill against a triple-HP mobile fortress.' : '率三台战车仰攻孤峰高地，围攻三倍耐久的超级移动城堡。' },
      { key: 'preset:tunnel', name: en ? 'Masonry Tunnel Ambush' : '砖石隧道伏击', terrain: 'tunnel', stage: tank,
        blurb: en ? 'Low-ceiling masonry tunnel duel favoring direct fire.' : '砖石穹顶隧道对决：顶棚限高，正面直射火力贴脸交锋。' },
      { key: 'preset:snow', name: en ? 'Frost & Mud Tug-of-War' : '风雪泥泞拉锯', terrain: 'snow', stage: duke,
        blurb: en ? 'Slippery frost and slush testing chassis traction.' : '积雪湿滑路面拉锯战：考验履带与机械腿的牵引稳定度。' },
      { key: 'preset:bridge_duel', name: en ? 'Viaduct Two-Tier Duel' : '高架铁桥对决', terrain: 'bridge', stage: bastion,
        blurb: en ? '1v1 across upper iron deck and lower road.' : '1v1 高架铁桥对决：沿斜坡冲上桥面俯射，或从桥底绕突。' },
      { key: 'preset:highland', name: en ? 'Ridge Artillery Clash' : '孤峰高地炮战', terrain: 'highland', stage: duke,
        blurb: en ? 'Steep central ridge duel testing elevation and mortars.' : '中央陡坡高地阵地争夺：考验车体俯仰角与高抛炮弹道。' },
      { key: 'preset:mine', name: en ? 'Mine & Crates Skirmish' : '矿道货箱混战', terrain: 'mine', stage: tank,
        blurb: en ? 'Crates, slopes and mine timber cover.' : '矿道斜坡与碎木货箱掩体交火，拆毁障碍打开射界。' },
      { key: 'preset:queen', name: en ? 'Queen Victoria Exhibition' : '女王号巅峰演习', terrain: 'dual_highland', stage: queen, boss: true,
        blurb: en ? 'Full-strength sparring match against HMS Queen Victoria.' : '在双高地赛场与满编维多利亚女王号展开无损巅峰演习。' },
    ];
    if (requested && window.location?.search) {
      requested = false;
      const id = new URLSearchParams(window.location.search).get('terrain');
      if (terrainIds().includes(id)) freeCfg.terrain = id;
    }
    const custom = buildFreeCustom();
    const list = [{
      ...custom, mode: 'free', key: 'custom', subGroup: 'custom', freeCustom: true, met: true,
      name: SA.Config.text('free_custom_title'), blurb: SA.Config.text('free_custom_sub'),
      lock: custom.v ? null : SA.Config.text('camp_ui_d44831886e06'), prize: 0, gifts: [],
    }];
    for (const p of presetDefs) {
      const foeV = SA.V.clone(p.stage.vehicle);
      list.push({
        mode: 'free', key: p.key, subGroup: 'presets', met: true, freePreset: true,
        name: p.name, blurb: p.blurb, specialMode: p.specialMode || null,
        terrain: p.terrain || 'flat', player, v: foeV, raw: foeV,
        rating: SA.V.stats(foeV).rating, boss: !!p.boss || p.specialMode === 'castle',
        prize: 0, gifts: [],
        start: () => {
          if (D !== d() || !SA.V.stats(player, { includeSkills: false }).canDeploy) return false;
          return SA.Battle.start({
            mode: 'friendly', freeArena: true, freeKey: p.key,
            specialMode: p.specialMode || undefined,
            swarmCount: p.swarmCount, allyCount: p.allyCount, enemyCount: p.enemyCount,
            sandboxVehicle: player, enemyVehicle: SA.V.clone(foeV), enemyName: p.name,
            aim: p.stage.aim ?? 0.8, style: p.stage.style, tactic: p.stage.challenge?.tactic,
            terrain: p.terrain || 'flat', boss: !!p.boss || p.specialMode === 'castle',
            statMultipliers: p.specialMode === 'castle' ? undefined : p.stage.statMultipliers,
            hpMul: 1, bounds: { left: 0, right: 1280 },
          });
        },
      });
    }
    return list;
  }
  return { entries, poster: freeCustomPoster, modeLabel: freeModeLabel };
})();
