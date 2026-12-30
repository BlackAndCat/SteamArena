// 载具模型：子格网格、两层（主体/侧挂）、摆放规则、属性计算、分享码
// 子格 24px，全车 16 列 × 12 行；模块只记在左上角那一格（锚点），占 SA.fp(id) = w×h 个子格。
// 「占格表」occ() 把每个子格指向盖住它的模块，摆放、连通、点选都查它
window.SA = window.SA || {};

SA.V = (() => {
  const K = SA.K, M = SA.MODULES;
  const hullConfig = SA.Config.get('hulls') || {};
  const HULL_LIST = Array.isArray(hullConfig.hulls) ? hullConfig.hulls : [];
  const HULLS = Object.fromEntries(HULL_LIST.map(hull => [hull.id, hull]));
  const VEHICLE_HULLS = hullConfig.vehicleHulls || {};
  const DEFAULT_HULL = HULLS.rocket ? 'rocket' : HULL_LIST[0]?.id || null;
  // 老存档、作者车及未记录安装顺序的蓝图沿用原组序。新装武器按装车先后排在其后。
  const GROUP_ORDER = ['cannon', 'cannon_m', 'mortar', 'mortar_s', 'mg', 'mg2', 'side_cannon',
    'cannon_s', 'cannon_heavy', 'cannon_giant', 'rocket_rack', 'harpoon', 'flamer', 'steamjet', 'mg_s', 'mg_heavy', 'knight_cannon', 'knight_gun',
    'siege_cannon', 'scatter_gun', 'water_cannon'];
  // 炮向相对于车头。未记录字段的旧件始终朝前，后向炮的默认防卫可被显式关闭。
  const facingOf = cell => cell?.facing === -1 || cell?.f === -1 ? -1 : 1;
  const autoDefendOf = cell => typeof cell?.autoDefend === 'boolean' ? cell.autoDefend : facingOf(cell) < 0;
  // 手操槽可混合不同型号，但前后炮永不混组。旧车仍直接使用模块 ID，保留原键位。
  const groupKey = cell => Number.isInteger(cell?.group) && cell.group >= 1 && cell.group <= 3
    ? `group${cell.group}${facingOf(cell) < 0 ? '_rear' : ''}` : `${cell.id}${facingOf(cell) < 0 ? '_rear' : ''}`;
  const groupModule = (weapons, key) => weapons.find(w => groupKey(w.cell) === key)?.cell.id || (M[key] ? key : key?.replace(/_rear$/, ''));
  const validGroupKey = key => typeof key === 'string' && (GROUP_ORDER.includes(key)
    || /^group[1-3](?:_rear)?$/.test(key) || key.endsWith('_rear') && GROUP_ORDER.includes(key.slice(0, -5)));
  // 各种蓝图和参战副本共用白名单。朝前不写 f，防止旧分享码因缺省值改变。
  function fireControl(cell, packed = false) {
    if (!cell) return {};
    return { ...(facingOf(cell) < 0 ? packed ? { f: -1 } : { facing: -1 } : {}),
      ...(Number.isInteger(cell.group) && cell.group >= 1 && cell.group <= 3 ? { group: cell.group } : {}),
      ...(typeof cell.autoDefend === 'boolean' ? { autoDefend: cell.autoDefend } : {}) };
  }
  // 换装复用的是实物，操作指令来自蓝图，必须先清除旧实物上遗留的指令。
  function applyFireControl(target, source) {
    delete target.f; delete target.facing; delete target.group; delete target.autoDefend;
    if (SA.isGun(target.id)) Object.assign(target, fireControl(source));
    return target;
  }
  const grid = () => Array.from({ length: K.ROWS }, () => Array(K.COLS).fill(null));
  // 全部车间统一开放物理底图：返回独立的大格尺寸对象，不扩充底层子格数组。
  const fullGrid = () => ({ cols: K.COLS / 2, rows: K.ROWS / 2 });
  // av：铁装甲的数据版本。2026-09-28 铁装甲从 2×2 改成竖着的 1×2；没有 av 的旧数据读进来时由 widenArmor 拆成并排两块
  const ARMOR_VER = 2;
  // pv：加压舱占格版本。旧车未记录 pv，表示仍按 1×1 摆放，读入后迁移到 1×2。
  const PRESSURE_VER = 2;
  const MOVED_TO_SIDE = new Set(['boss_lens', 'periscope', 'autoloader', 'rangefinder', 'gyroscope']);
  const create = (name = SA.Config.text("state_3a7baff38a97"), hullId) => ({
    name, hullId: hullId === undefined ? DEFAULT_HULL : hullId,
    ...(hullId === undefined ? { hullLegacy: true } : {}),
    body: grid(), side: grid(), av: ARMOR_VER, pv: PRESSURE_VER, lim: fullGrid()
  });
  const hullOf = v => HULLS[v?.hullId] || HULLS[DEFAULT_HULL] || null;
  const hullFree = hull => !!hull?.free;
  // 纳尔逊型和维多利亚型的上装只有 14 列，底盘却必须铺满 16 列。
  // 仅底部两行取较宽的底盘尺寸，焊接格和上装继续使用原来的车体包络。
  const hullBounds = (v, chassisRow = false, hull = hullOf(v)) => boundsAtChassis(chassisAnchors(v), chassisRow, hull);
  const boundsAtChassis = (chassis, chassisRow, hull) => {
    const envelope = hull?.envelope || { cols: K.COLS, rows: K.ROWS };
    const base = envelope.cols ?? K.COLS, chassisCols = hull?.chassisMaxCols || 0;
    const cols = Math.min(K.COLS, chassisRow ? Math.max(base, chassisCols) : base), rows = Math.min(K.ROWS, envelope.rows ?? K.ROWS);
    const defaultC0 = Math.floor((K.COLS - cols) / 2);
    let c0 = defaultC0;
    if (chassis.length && chassisCols <= base) {
      const left = Math.min(...chassis.map(x => x.c));
      const right = Math.max(...chassis.map(x => x.c + fp(x.cell.id).w));
      // 默认固定在工作台正中工位，不再围绕现有底盘强制归中（避免 8 格空间装 3 个履带后左右各剩 1 格装不上第 4 个）；
      // 仅在已有底盘越出默认窗口边界时才做最小幅度平移以容纳它。
      if (left < c0) c0 = Math.max(0, left);
      else if (right > c0 + cols) c0 = Math.min(K.COLS - cols, right - cols);
    }
    return { c0, c1: c0 + cols - 1, r0: K.ROWS - rows, r1: K.ROWS - 1 };
  };
  const hullExpandedSet = v => {
    const out = new Set();
    const list = Array.isArray(v?.hullExpanded) ? v.hullExpanded : (SA.S?.hullExpandedList?.(v?.hullId) || []);
    for (const pair of list) if (Array.isArray(pair) && pair.length >= 2) out.add(`${pair[0]},${pair[1]}`);
    return out;
  };
  // 狮心王的预设铲斗只认底盘正前方。底盘必须占满 12 列，车头外的两格仅容纳这件低位挂件。
  const bucketMount = (v, hull = hullOf(v)) => hull?.id === 'lionheart' ? hullBounds(v, false, hull).c1 + 1 : null;
  const inHull = (v, r, c, id) => {
    const b = hullBounds(v, r >= CH && M[id]?.layer === 'chassis');
    if (r >= b.r0 && r <= b.r1 && c >= b.c0 && c <= b.c1) return true;
    return hullExpandedSet(v).has(`${r},${c}`);
  };
  const boxInHull = (v, r, c, w, h, id) => {
    if (id === 'bucket' && r === CH && c === bucketMount(v) && fits(r, c, w, h)) return true;
    for (let rr = r; rr < r + h; rr++) for (let cc = c; cc < c + w; cc++) if (!inHull(v, rr, cc, id)) return false;
    return true;
  };
  // 计算当前车体紧邻核心区或已扩格外围一圈、可花费英镑焊接扩张的候选格列表（不越底盘行）。
  function hullExpandCandidates(v) {
    const hull = hullOf(v);
    if (!hull || hullFree(hull) || v?.hullLegacy) return [];
    const floor = floorRow(v);
    const out = [];
    for (let r = 0; r < floor; r++) {
      for (let c = 0; c < K.COLS; c++) {
        if (inHull(v, r, c)) continue;
        // 紧邻上下左右任一有效格即可作为焊接扩格点
        if (inHull(v, r + 1, c) || inHull(v, r - 1, c) || inHull(v, r, c - 1) || inHull(v, r, c + 1)) {
          out.push([r, c]);
        }
      }
    }
    return out;
  }
  const weaponClass = id => {
    const m = M[id];
    if (!m || !SA.isGun(id)) return null;
    if (id === 'cannon_giant') return 'giant';
    if (id === 'cannon_heavy') return 'heavy';
    if (id === 'siege_cannon') return 'siege';
    if (m.indirect) return 'indirect';
    if (m.proj === 'steam') return 'steam';
    if (m.proj === 'flame') return 'flame';
    if (id === 'scatter_gun') return 'scatter';
    if (id === 'harpoon' || id === 'water_cannon' || id === 'rocket_rack' || id === 'mine_layer') return 'special';
    if (id === 'cannon_m' || id === 'cannon') return 'medium';
    return 'light';
  };
  const WEAPON_CLASS_ZH = {
    light: '轻武器', medium: '中型炮', heavy: '重型炮', siege: '攻城炮', giant: '巨炮',
    indirect: '抛射炮', steam: '蒸汽', flame: '喷火', scatter: '霰弹', special: '特种',
  };
  const WEAPON_CLASS_EN = {
    light: 'Light', medium: 'Medium', heavy: 'Heavy', siege: 'Siege', giant: 'Giant',
    indirect: 'Lobbed', steam: 'Steam', flame: 'Flame', scatter: 'Scatter', special: 'Special',
  };
  // 轻型抛射武器（如 1×1 小臼炮 mortar_s）归属轻武器体量，只要车体允许轻武器或抛射武器均可安装。
  const hullWeaponAllowed = (hull, id) => {
    const allowed = hull?.weapon?.allow;
    if (!Array.isArray(allowed)) return true;
    const cls = weaponClass(id);
    if (allowed.includes(cls)) return true;
    if (cls === 'indirect' && (SA.weaponSize?.(id) === 'small' || id === 'mortar_s') && allowed.includes('light')) return true;
    return false;
  };
  const hullDisplayName = hull => (SA.I18N?.lang === 'en' ? (hull?.nameEn || hull?.name || '') : (hull?.name || ''));
  const hullWeaponIssue = (v, id, current = null) => {
    const hull = hullOf(v);
    if (!hull || hullFree(hull) || !SA.isGun(id)) return null;
    const en = SA.I18N?.lang === 'en';
    const hName = hullDisplayName(hull);
    if (!hullWeaponAllowed(hull, id)) {
      const names = (hull.weapon?.allow || []).map(k => (en ? WEAPON_CLASS_EN[k] : WEAPON_CLASS_ZH[k]) || k).join(en ? ', ' : '、');
      return en
        ? `${hName} does not permit this weapon (allows: ${names})`
        : `「${hName}」不许可该武器（允许：${names}）`;
    }
    const count = [];
    each(v, cell => { if (SA.isGun(cell.id) && cell !== current) count.push(cell); });
    if (hull.weapon?.max != null && count.length >= hull.weapon.max) {
      return en
        ? `${hName} weapon slots full (${count.length}/${hull.weapon.max}) — remove one or switch hull`
        : `「${hName}」武器位已满（${count.length}/${hull.weapon.max} 门），请拆下旧武器或更换车体`;
    }
    return null;
  };
  const hullModuleIssue = (v, id, cell = null) => {
    const hull = hullOf(v);
    if (!hull || hullFree(hull) || v.hullLegacy) return null;
    const m = M[id];
    const en = SA.I18N?.lang === 'en';
    const hName = hullDisplayName(hull);
    if (m?.supply && hull.boilerMax) {
      const order = ['boiler_s', 'boiler', 'boiler_l'];
      if (order.indexOf(id) > order.indexOf(hull.boilerMax)) {
        const bName = M[hull.boilerMax]?.name || hull.boilerMax;
        return en
          ? `${hName} boiler rating maxes at ${bName}`
          : `「${hName}」锅炉上限为${bName}，请更换高阶车体`;
      }
    }
    if (SA.isCockpit(id)) {
      const count = [];
      each(v, other => { if (SA.isCockpit(other.id) && other !== cell) count.push(other); });
      if (hull.cockpitMax != null && count.length >= hull.cockpitMax) {
        return en
          ? `${hName} cockpit slots full (${count.length}/${hull.cockpitMax})`
          : `「${hName}」驾驶舱已满（${count.length}/${hull.cockpitMax} 席）`;
      }
    }
    if (m?.layer === 'ram' && hull.melee === 'none') {
      return en
        ? `${hName} has no melee mount`
        : `「${hName}」未配备近战挂架`;
    }
    return hullWeaponIssue(v, id, cell);
  };
  // 车体框架的六项硬约束集中在这里，车间试放、严格摆放和出战检查共用同一结果。
  function hullPlacementIssue(v, id, r, c, cell = null) {
    const hull = hullOf(v), f = fp(id);
    if (!hull || hullFree(hull)) return null;
    // 旧关卡 ASCII 与旧存档可能使用过已取消的全尺寸工作台，只迁移其车体归类，不把历史布局强行裁掉。
    if (!v.hullLegacy) {
      const en = SA.I18N?.lang === 'en';
      const hName = hullDisplayName(hull);
      if (!boxInHull(v, r, c, f.w, f.h, id)) {
        return en
          ? `Outside ${hName} build space — use "Expand Space" or switch hull`
          : `超出「${hName}」车体空间，可点击上方「扩增空间」或更换更大车体`;
      }
      if (M[id]?.layer === 'chassis' && hull.chassisMaxCols != null) {
        const anchors = chassisAnchors(v).filter(item => item.cell !== cell);
        const left = Math.min(c, ...anchors.map(item => item.c));
        const right = Math.max(c + f.w, ...anchors.map(item => item.c + fp(item.cell.id).w));
        if (right - left > hull.chassisMaxCols) {
          return en
            ? `Exceeds ${hName} chassis width limit (${+(hull.chassisMaxCols / 2).toFixed(1)} slots)`
            : `超出「${hName}」底盘最大宽度（上限 ${+(hull.chassisMaxCols / 2).toFixed(1)} 格）`;
        }
      }
    }
    return hullModuleIssue(v, id, cell);
  }

  // 车体默认预设只负责生成可验证的摆放结果，库存扣除与缺件记录由 state.js 处理。
  function applyHullPreset(v, hullId = v?.hullId || DEFAULT_HULL, options = null) {
    const hull = HULLS[hullId] || HULLS[DEFAULT_HULL];
    if (!hull || !v) return { vehicle: v, missing: [] };
    v.hullId = hull.id;
    v.hullGhosts = [];
    const missing = [];
    const preset = hull.defaultPreset || {};
    const take = id => options?.take ? options.take(id) : SA.newCell(id, SA.minMt(SA.liveId(id)));
    const installed = new Map();
    each(v, cell => installed.set(cell.id, (installed.get(cell.id) || 0) + 1));
    const useInstalled = id => {
      const count = installed.get(id) || 0;
      if (!count) return false;
      installed.set(id, count - 1);
      return true;
    };
    const chassisId = preset.chassis, full = hullMinimums(hull).fullChassis;
    const mountChassis = (cid) => {
      if (!cid || !M[cid]) return false;
      if (useInstalled(cid)) return true;
      const f = fp(cid), r = chassisRow(cid);
      // 满铺车以底盘包络左边为起点对齐整件。直接居中会在两边各剩半件，无法再接满。
      const center = Math.max(0, Math.floor((K.COLS - f.w) / 2));
      let c = center;
      if (full && cid !== 'biped') {
        const front = bucketMount(v, hull);
        c = front != null ? front - f.w : center - (center - hullBounds(v, true).c0) % f.w;
      }
      const cell = take(cid);
      if (cell && fits(r, c, f.w, f.h)) { mount(v, cell, r, c); return true; }
      if (cell) options?.release?.(cell);
      return false;
    };
    if (chassisId && M[chassisId]) {
      if (!mountChassis(chassisId)) {
        // 预设底盘缺货时自动回退仓库里其他可用底盘（如玩家已改用四足），避免整车无法承托而清空。
        const fallback = ['track', 'quad', 'biped'].find(cid => cid !== chassisId && !SA.isParkedPart(cid) && mountChassis(cid));
        if (!fallback) missing.push({ id: chassisId, count: 1 });
      }
    }
    // 预设只取首件底盘，须把后续必装的两行留空，避免自动放置的甲或铲斗堵住接头。
    const floor = full && !bipedOf(v) ? CH : K.ROWS;
    for (const id of preset.modules || []) {
      if (!M[id]) continue;
      if (useInstalled(id)) continue;
      const candidate = take(id);
      if (!candidate) { missing.push({ id, count: 1 }); continue; }
      const f = fp(id), positions = [];
      for (let r = (id === 'bucket' ? K.ROWS : floor) - f.h; r >= 0; r--)
        for (let c = 0; c + f.w <= K.COLS; c++) positions.push([r, c]);
      const spot = positions.find(([r, c]) => canPut(v, id, r, c, candidate).fit);
      if (!spot) { options?.release?.(candidate); missing.push({ id, count: 1 }); continue; }
      mount(v, candidate, spot[0], spot[1]);
    }
    v.hullGhosts = missing;
    return { vehicle: v, missing };
  }
  const layerOf = (id) => (M[id].layer === 'side' ? 'side' : 'body');
  // 满耐久：改装（炮盾 / 附加装甲）每级按比例加；参战副本直接带 max
  const maxHp = (cell, v = null) => cell.max || Math.round((v ? SA.modForVehicle(cell, v) : SA.mod(cell)).hp * (1 + SA.upHp(cell.id) * (cell.lv || 0)));
  const alive = (cell) => cell && cell.hp > 0;
  const fp = SA.fp;
  const CH = K.ROWS - 2;   // 履带 / 四足的锚点行：占最底下两行子格
  // 底盘锚点行 = 贴底：真双足 2×4（胯一层 + 腿区一层）锚在第 ROWS-4 行，其余底盘在 CH（docs/collab.md §5 2026-09-26）
  const chassisRow = (id) => K.ROWS - fp(id).h;
  // 旧蓝图可能把整件底盘写成多个逐格锚点；读取时统一成一个底盘整件。
  function chassisAnchors(v) {
    const out = [];
    for (let r = 0; r < K.ROWS; r++) for (let c = 0; c < K.COLS; c++) {
      const cell = v.body[r][c];
      if (cell && M[cell.id] && M[cell.id].layer === 'chassis') out.push({ cell, r, c });
    }
    return out;
  }
  function normalizeChassis(v) {
    const a = chassisAnchors(v);
    if (!a.length) return v;
    // 履带仍可由多个同类锚点组成；整件双足只能保留一个；整件四足可以多件相连（chain），旧的逐格四足（2 宽锚点）
    // 读进来会互相重叠，从左往右只保留不重叠、放得下的那些。混用时优先保留整件底盘。
    const whole = a.find(x => M[x.cell.id].whole);
    const type = whole ? whole.cell.id : a[0].cell.id;
    if (type === 'biped') return liftForBiped(v, a);
    let keptWhole = false, end = -1;
    for (const x of a) {
      const m = M[type], w = fp(type).w;
      if (x.cell.id !== type || (m.whole && x.r !== chassisRow(type)) || (m.chassisLimit === 1 && keptWhole) || (m.chain && (x.c < end || x.c + w > K.COLS))) v.body[x.r][x.c] = null;
      else { if (m.chassisLimit === 1) keptWhole = true; if (m.chain) end = x.c + w; }
    }
    return v;
  }
  // 真双足只保留一个 2×4 整件。旧格式（逐格双足、1×2 双足，锚在第 CH 行）：原来的底盘行变成胯层，腿区加在下面——
  // 整车往上移一层（最高一层放不下的丢掉），保留中间那一格的位置作胯（true-biped.md §8 迁移）
  function liftForBiped(v, a) {
    const want = chassisRow('biped'), bip = a.filter(x => x.cell.id === 'biped').sort((p, q) => p.r - q.r || p.c - q.c);
    const keep = bip.find(x => x.r === want) || bip[Math.floor((bip.length - 1) / 2)];
    for (const x of a) v.body[x.r][x.c] = null;
    const dr = keep.r - want;
    // 旧加压舱扩高与旧双足抬升同时发生时，不能让底盘清场/顶部裁剪先吞掉加压舱。
    const preservePressure = (cell, r, c) => {
      if (cell?.id === 'pressure_chamber') (v.pressureMoves || (v.pressureMoves = [])).push({ cell, r, c });
    };
    if (dr > 0) for (const layer of ['body', 'side']) {
      const L = v[layer];
      for (let r = 0; r < K.ROWS; r++) for (let c = 0; c < K.COLS; c++) {
        const cell = L[r][c];
        if (!cell) continue;
        L[r][c] = null;
        if (r - dr >= 0) L[r - dr][c] = cell;
        else preservePressure(cell, r - dr, c);
      }
    }
    // 迁移时胯放在车身重心正下方（旧车身往往好几格宽，直接用原来的某一格会失衡、走不动）
    let mx = 0, mw = 0;
    if (dr > 0) each(v, (cell, r, c, layer) => { if (layer === 'body' && !SA.isRam(cell.id)) { const w = SA.weightOf(cell); mx += w * (c + fp(cell.id).w / 2); mw += w; } });
    const c0 = Math.max(0, Math.min(K.COLS - 2, mw ? Math.round(mx / mw - 1) : keep.c)), f = fp('biped');
    const O = occ(v, 'body');
    if (dr > 0) {   // 只在迁移旧格式时清场；新格式里放错的模块留着，由 issues() 标红
      for (const [rr, cc] of box(want, c0, f.w, f.h)) { const o = O[rr][cc]; if (o && v.body[o.r][o.c]) { preservePressure(o.cell, o.r, o.c); v.body[o.r][o.c] = null; } }   // 压在胯 / 腿区上的模块让位
      for (let r = want + 2; r < K.ROWS; r++) for (let c = 0; c < K.COLS; c++) if (v.body[r][c]) { preservePressure(v.body[r][c], r, c); v.body[r][c] = null; }   // 腿区不能放模块
    }
    delete keep.cell.bipedZones;
    v.body[want][c0] = keep.cell;
    // 旧车挂在躯干上的撞击件：双足的撞击件只能在胯层，迁移时挪到胯正前方（放得下就挪，放不下留在原处由 issues() 标红）
    if (dr > 0) each(v, (cell, r, c, layer) => {
      if (layer !== 'body' || !SA.isRam(cell.id) || (r >= want && r + fp(cell.id).h <= want + 2)) return;
      v.body[r][c] = null;
      if (canPlace(v, cell.id, want, c0 + 2, cell).ok) v.body[want][c0 + 2] = cell; else v.body[r][c] = cell;
    });
    return v;
  }
  const inGrid = (r, c) => r >= 0 && r < K.ROWS && c >= 0 && c < K.COLS;
  const fits = (r, c, w, h) => r >= 0 && c >= 0 && r + h <= K.ROWS && c + w <= K.COLS;
  const box = (r, c, w, h) => { const out = []; for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) out.push([r + i, c + j]); return out; };
  // 紧贴模块外圈的子格（上下左右，不含对角）
  const ring = (r, c, w, h) => {
    const out = [];
    for (let j = 0; j < w; j++) out.push([r - 1, c + j], [r + h, c + j]);
    for (let i = 0; i < h; i++) out.push([r + i, c - 1], [r + i, c + w]);
    return out.filter(([rr, cc]) => inGrid(rr, cc));
  };

  // 占格表：每个子格 → { cell, r, c }（盖住它的模块和锚点），没有就是 null
  function occ(v, layer = 'body') {
    const g = grid(), L = v[layer];
    for (let r = 0; r < K.ROWS; r++)
      for (let c = 0; c < K.COLS; c++) {
        const cell = L[r][c];
        if (!cell) continue;
        const ref = { cell, r, c };
        for (const [rr, cc] of box(r, c, fp(cell.id).w, fp(cell.id).h)) if (inGrid(rr, cc)) g[rr][cc] = ref;
      }
    return g;
  }
  // 某个子格上是哪个模块（点选用）
  const at = (v, layer, r, c) => (inGrid(r, c) ? occ(v, layer)[r][c] : null);

  // 大格关卡字母。新模块只占用未使用字母；未完成专用美术时由 sprites.js 的 art 借形显示。
  const ASCII = {
    T: 'track', Q: 'quad', B: 'biped', K: 'cockpit', k: 'helmet', A: 'armor', H: 'armor_heavy', C: 'cannon', P: 'mortar',
    M: 'mg', O: 'boiler', W: 'water', S: 'side_cannon', U: 'bucket', X: 'spike', Y: 'piston', V: 'copilot',
    L: 'cannon_s', R: 'cannon_heavy', G: 'rocket_rack', J: 'harpoon', F: 'flamer', N: 'pressure_tank',
    D: 'pressure_chamber', E: 'condenser', I: 'boss_core', Z: 'boss_lens', a: 'mortar_s', b: 'mg2', c: 'steamjet', d: 'periscope', e: 'autoloader', f: 'rangefinder', g: 'gyroscope'
  };

  // 车体动态承重体系：车体骨架只提供「全黄铜底盘」基准承重（hull.loadKg）；
  // 随底盘材质升级（T1 黄铜 1.00× → T6 以太合金 2.00×）与工坊/驾驶承重技能提升，承重上限动态增长，且全底盘型号完全兼容。
  const CHASSIS_LOAD_MAT_MUL = [1, 1.00, 1.15, 1.32, 1.52, 1.75, 2.00];
  const chassisLoadMatMul = (mt = 1) => {
    const idx = Math.max(1, Math.min(CHASSIS_LOAD_MAT_MUL.length - 1, Math.floor(Number(mt) || 1)));
    return CHASSIS_LOAD_MAT_MUL[idx] || 1;
  };
  function hullLoadInfo(v, options = null) {
    const hull = options?.hull || hullOf(v);
    if (hullFree(hull)) {
      return { free: true, legacy: false, baseKg: null, loadKg: 0, matMul: 1, avgChassisMt: 1, chassisCount: 0, skillBonus: 0, refitBonus: 0, variantBonus: 0 };
    }
    let chCount = 0, matMulSum = 0, mtSum = 0, refitSum = 0, legacyLoad = 0;
    if (v) {
      each(v, (cell) => {
        if (!alive(cell)) return;
        const m = M[cell.id];
        if (!m || m.layer !== 'chassis') return;
        const mt = Math.max(1, Math.min(SA.MAT_MAX || 6, Math.floor(Number(cell.mt) || 1)));
        chCount++;
        mtSum += mt;
        matMulSum += chassisLoadMatMul(mt);
        if (cell.refit > 0) refitSum += cell.refit * 0.1;
        legacyLoad += (SA.modForVehicle ? SA.modForVehicle(cell, v) : SA.mod(cell)).load || 0;
      });
    }
    const useSkills = options?.includeSkills !== undefined ? !!options.includeSkills : !v?.isEnemy;
    const skillBonus = useSkills ? Math.min(1.0, Math.max(0, Number(SA.S?.upgradeEffect?.('loadCap')) || 0)) : 0;
    const bb = options?.buildBonuses || (v ? buildBonuses(v) : null);
    const variantBonus = Number(bb?.loadMul) || 0;
    const legacy = !!(v?.hullLegacy || hull?.loadKg == null);
    if (legacy) {
      const baseKg = Math.round(legacyLoad);
      const loadKg = Math.round(baseKg * (1 + skillBonus) * Math.max(0.5, 1 + variantBonus));
      return {
        free: false, legacy: true, baseKg, loadKg,
        matMul: chCount ? +(matMulSum / chCount).toFixed(3) : 1,
        avgChassisMt: chCount ? Math.round(mtSum / chCount) : 1,
        chassisCount: chCount, skillBonus, refitBonus: 0, variantBonus,
      };
    }
    const baseKg = Number(hull.loadKg) || 0;
    const matMul = chCount ? +(matMulSum / chCount).toFixed(3) : 1;
    const refitBonus = chCount ? +(refitSum / chCount).toFixed(3) : 0;
    const loadKg = Math.round(baseKg * matMul * (1 + skillBonus) * Math.max(0.5, 1 + refitBonus + variantBonus));
    return {
      free: false, legacy: false, baseKg, loadKg,
      matMul, avgChassisMt: chCount ? Math.round(mtSum / chCount) : 1,
      chassisCount: chCount, skillBonus, refitBonus, variantBonus,
    };
  }

  // 各车体最低编制下限（防拿着高阶大车体摆 1 格小车白嫖流派加成）：
  // T1 小车与 T5 自由蓝图不设额外编制下限（1～2 节履带自由构筑）；
  // T2 中型车设基础底盘/武装/装甲下限；T3/T4 高阶重车与旗舰要求底盘必须摆满（双足限 1 件豁免宽度），并配套最低锅炉、武器与装甲数。
  function hullMinimums(hull) {
    const empty = { minChassisCols: 0, fullChassis: false, minBoilers: 0, minWeapons: 0, minArmor: 0, hasAny: false };
    if (!hull || hullFree(hull)) return empty;
    if (hull.minReq && typeof hull.minReq === 'object') {
      const r = hull.minReq;
      const out = {
        minChassisCols: Math.max(0, Number(r.minChassisCols) || 0),
        fullChassis: !!r.fullChassis,
        minBoilers: Math.max(0, Number(r.minBoilers) || 0),
        minWeapons: Math.max(0, Number(r.minWeapons) || 0),
        minArmor: Math.max(0, Number(r.minArmor) || 0),
      };
      out.hasAny = !!(out.minChassisCols || out.fullChassis || out.minBoilers || out.minWeapons || out.minArmor);
      return out;
    }
    const tier = Number(hull.tier) || 1;
    if (tier <= 1) return empty;
    const chMax = Number(hull.chassisMaxCols) || (tier * 4);
    const wMax = Number(hull.weapon?.max) || 0;
    const faction = hull.faction || '';
    const isHeavyArmor = faction === 'turtle' || hull.id === 'warrior' || hull.id === 'hadrian' || hull.id === 'great_eastern';
    const isRam = faction === 'ram' || hull.melee === 'strong';

    let minChassisCols = 0, fullChassis = false, minBoilers = 1, minWeapons = 1, minArmor = 0;
    if (tier === 2) {
      minChassisCols = Math.min(chMax, 4); // 至少 2 节履带 / 1 件四足
      minBoilers = 1;
      minWeapons = wMax >= 5 ? 2 : 1;
      minArmor = isHeavyArmor ? 3 : 2;
    } else if (tier === 3) {
      minChassisCols = chMax;
      fullChassis = true; // T3 要求履带/四足必须摆满（12 子格 = 6 节履带 / 3 四足）
      minBoilers = 2;
      minWeapons = wMax >= 6 ? 3 : 2;
      minArmor = isHeavyArmor ? 4 : (hull.id === 'royal_sovereign' || isRam ? 3 : 2);
    } else {
      minChassisCols = chMax;
      fullChassis = true; // T4 超级车体要求履带/四足必须摆满（16 子格 = 8 节履带 / 4 四足）
      minBoilers = 2;
      minWeapons = hull.id === 'victoria' ? 3 : 2;
      minArmor = isHeavyArmor ? 5 : (hull.id === 'brunel' ? 3 : 4);
    }
    return { minChassisCols, fullChassis, minBoilers, minWeapons, minArmor, hasAny: true };
  }

  function hullMinimumStatus(v, hull = hullOf(v)) {
    const req = hullMinimums(hull);
    const counts = { chassisCols: 0, chassisType: null, boilers: 0, weapons: 0, armor: 0 };
    if (v) {
      each(v, (cell) => {
        if (!alive(cell)) return;
        const m = M[cell.id];
        if (!m) return;
        if (m.layer === 'chassis') {
          counts.chassisCols += fp(cell.id).w;
          if (!counts.chassisType) counts.chassisType = cell.id;
        }
        if (m.supply) counts.boilers++;
        if (SA.isGun(cell.id) || m.layer === 'ram') counts.weapons++;
        if (BUILD_ARMOR_IDS.has(cell.id)) counts.armor++;
      });
    }
    const items = [];
    if (!req.hasAny) return { req, counts, items, ok: true };
    const en = SA.I18N?.lang === 'en';
    const hName = hullDisplayName(hull);
    const isBiped = counts.chassisType === 'biped';
    if (req.minChassisCols > 0 && !isBiped && counts.chassisCols < req.minChassisCols) {
      const needTracks = Math.ceil(req.minChassisCols / 2);
      const curTracks = +(counts.chassisCols / 2).toFixed(1);
      const needQuads = Math.ceil(req.minChassisCols / 4);
      items.push(req.fullChassis
        ? (en
          ? `${hName} requires a full chassis span (${curTracks}/${needTracks} tracks or ${needQuads} quads)`
          : `「${hName}」要求底盘摆满（当前 ${curTracks}/${needTracks} 节履带，或摆满 ${needQuads} 件四足）`)
        : (en
          ? `${hName} requires at least ${needTracks} tracks / ${needQuads} quad (${curTracks}/${needTracks})`
          : `「${hName}」至少需 ${needTracks} 节履带（或 ${needQuads} 件四足，当前 ${curTracks}/${needTracks}）`));
    }
    if (req.minBoilers > 1 && counts.boilers < req.minBoilers) {
      items.push(en
        ? `${hName} requires at least ${req.minBoilers} boilers (${counts.boilers}/${req.minBoilers})`
        : `「${hName}」至少需 ${req.minBoilers} 台锅炉（当前 ${counts.boilers}/${req.minBoilers}）`);
    }
    if (req.minWeapons > 0 && counts.weapons < req.minWeapons) {
      items.push(en
        ? `${hName} requires at least ${req.minWeapons} weapons/rams (${counts.weapons}/${req.minWeapons})`
        : `「${hName}」至少需 ${req.minWeapons} 门武器/近战件（当前 ${counts.weapons}/${req.minWeapons}）`);
    }
    if (req.minArmor > 0 && counts.armor < req.minArmor) {
      items.push(en
        ? `${hName} requires at least ${req.minArmor} armor modules (${counts.armor}/${req.minArmor})`
        : `「${hName}」至少需 ${req.minArmor} 块装甲（当前 ${counts.armor}/${req.minArmor}）`);
    }
    return { req, counts, items, ok: items.length === 0 };
  }

  function formatHullMinimums(hull, lang = 'zh') {
    const req = hullMinimums(hull);
    const en = lang === 'en';
    if (!req.hasAny) {
      return [en ? 'No minimum build quota (1–2 tracks allowed)' : '无额外编制下限（1～2 节履带自由构筑）'];
    }
    const tags = [];
    if (req.minChassisCols > 0) {
      const tr = Math.ceil(req.minChassisCols / 2), qd = Math.ceil(req.minChassisCols / 4);
      tags.push(req.fullChassis
        ? (en ? `Full chassis (${tr} tracks / ${qd} quads)` : `底盘须摆满（${tr} 节履带 / ${qd} 四足）`)
        : (en ? `Chassis ≥ ${tr} tracks (${qd} quad)` : `底盘 ≥ ${tr} 节履带（或 ${qd} 四足）`));
    }
    if (req.minBoilers > 0) tags.push(en ? `Boilers ≥ ${req.minBoilers}` : `锅炉 ≥ ${req.minBoilers} 台`);
    if (req.minWeapons > 0) tags.push(en ? `Weapons ≥ ${req.minWeapons}` : `武器/近战 ≥ ${req.minWeapons} 件`);
    if (req.minArmor > 0) tags.push(en ? `Armor ≥ ${req.minArmor}` : `装甲 ≥ ${req.minArmor} 块`);
    return tags;
  }

  // 同一辆车试配多个框架时，零件、尺寸与煤水满载重量只统计一次。结果只在本次推断内有效。
  function measureHull(v) {
    const cells = [], chassis = [];
    let minC = Infinity, maxC = -Infinity, minR = Infinity, chMin = Infinity, chMax = -Infinity;
    let weightKg = 0, cockpits = 0, weapons = 0;
    each(v, (cell, r, c, layer) => {
      const f = fp(cell.id), m = M[cell.id];
      cells.push({ cell, r, c, w: f.w, h: f.h, layer });
      minC = Math.min(minC, c); maxC = Math.max(maxC, c + f.w); minR = Math.min(minR, r);
      weightKg += SA.weightOf(cell);
      if (m.layer === 'chassis') {
        if (layer === 'body') chassis.push({ cell, r, c });
        chMin = Math.min(chMin, c); chMax = Math.max(chMax, c + f.w);
      }
      if (SA.isCockpit(cell.id)) cockpits++;
      if (SA.isGun(cell.id)) weapons++;
    });
    const width = minC < Infinity ? maxC - minC : 0;
    const height = minR < Infinity ? K.ROWS - minR : 0;
    const chassisSpan = chMin < Infinity ? chMax - chMin : 0;
    // 满载总重包含煤水与零件重量，与 stats().overloadKg 保持完全同一口径。
    const fullWeight = Math.round(weightKg + cells.reduce((sum, x) => {
      const m = SA.mod(x.cell);
      return sum + (m.water || 0) * (K.WATER_KG || 1) + (m.coal || 0) * (K.COAL_KG || 1);
    }, 0));
    const roundedWeight = Math.max(Math.round(weightKg), fullWeight);
    return { cells, width, height, chassisSpan, roundedWeight, cockpits, weapons, chassis };
  }

  // 严格检测指定框架下的七项硬约束。旧车仍按底盘计算载重，不能跳过包络或武装检查。
  function checkHullStrict(v, hullId = v?.hullId) {
    const hull = HULLS[hullId] || hullOf(v);
    if (!hull) return { ok: false, hullId: null, hullName: '—', issues: ['未知车体框架'] };
    return checkMeasuredHull(v, hull, measureHull(v));
  }

  // 每个框架仍独立校验包络和约束。旧车的载重取自底盘，同一次试配中所有非自由框架共用该值。
  function checkMeasuredHull(v, hull, measured) {
    const { cells, width, height, chassisSpan, roundedWeight, cockpits, weapons, chassis } = measured;
    const dynLoad = measured.legacyLoad || hullLoadInfo(v, { hull, includeSkills: false });
    if (v?.hullLegacy && !dynLoad.free) measured.legacyLoad = dynLoad;
    const effectiveLoadKg = dynLoad.free ? null : dynLoad.loadKg;
    const issues = [];
    if (!hullFree(hull)) {
      const cols = Math.min(K.COLS, hull.envelope?.cols ?? K.COLS);
      const rows = Math.min(K.ROWS, hull.envelope?.rows ?? K.ROWS);
      const body = boundsAtChassis(chassis, false, hull), bottom = boundsAtChassis(chassis, true, hull);
      if (hull.chassisMaxCols != null && chassisSpan > hull.chassisMaxCols) issues.push(`底盘跨度超限(${chassisSpan}>${hull.chassisMaxCols})`);
      if (cells.some(x => {
        const b = M[x.cell.id].layer === 'chassis' ? bottom : body;
        if (x.cell.id === 'bucket' && x.r === CH && x.c === bucketMount(v, hull) && fits(x.r, x.c, x.w, x.h)) return false;
        return x.c < b.c0 || x.c + x.w - 1 > b.c1 || x.r < b.r0 || x.r + x.h - 1 > b.r1;
      })) {
        issues.push(`超出包络(${width}×${height} > ${cols}×${rows})`);
      }
      if (effectiveLoadKg != null && roundedWeight > effectiveLoadKg) issues.push(`超重(${roundedWeight}kg>${effectiveLoadKg}kg)`);
      const bOrder = ['boiler_s', 'boiler', 'boiler_l'];
      for (const x of cells) {
        const m = M[x.cell.id];
        if (m.supply && hull.boilerMax && bOrder.indexOf(x.cell.id) > bOrder.indexOf(hull.boilerMax)) {
          issues.push(`锅炉超阶(${x.cell.id}>${hull.boilerMax})`);
        }
        if (m.layer === 'ram' && hull.melee === 'none') issues.push(`禁近战(${x.cell.id})`);
        if (SA.isGun(x.cell.id) && !hullWeaponAllowed(hull, x.cell.id)) {
          issues.push(`武器类不许(${x.cell.id}:${weaponClass(x.cell.id)})`);
        }
      }
      if (hull.cockpitMax != null && cockpits > hull.cockpitMax) issues.push(`驾驶舱超限(${cockpits}>${hull.cockpitMax})`);
      if (hull.weapon?.max != null && weapons > hull.weapon.max) issues.push(`武器数超限(${weapons}>${hull.weapon.max})`);
    }
    return {
      ok: issues.length === 0,
      hullId: hull.id, hullName: hull.name, hullNameEn: hull.nameEn || hull.name, tier: hull.tier, faction: hull.faction, free: !!hull.free,
      issues: [...new Set(issues)],
      width, height, envCols: hull.envelope?.cols ?? K.COLS, envRows: hull.envelope?.rows ?? K.ROWS,
      chassisSpan, chassisMaxCols: hull.chassisMaxCols ?? K.COLS,
      weightKg: roundedWeight, loadKg: effectiveLoadKg, baseLoadKg: hull.loadKg ?? null,
      weapons, weaponMax: hull.weapon?.max ?? null,
      cockpits, cockpitMax: hull.cockpitMax ?? null,
    };
  }

  // 为车辆显式绑定正式车体框架并解除 hullLegacy 绕过。
  function assignHull(v, uidOrHullId = null) {
    if (!v) return v;
    const prefabHull = uidOrHullId && VEHICLE_HULLS[uidOrHullId] ? VEHICLE_HULLS[uidOrHullId] : null;
    const mapped = prefabHull || (uidOrHullId && HULLS[uidOrHullId] ? uidOrHullId : null);
    v.hullId = mapped || inferHullId(v, v.name);
    v.hullLegacy = false;
    // 预置固定车可能早于正式车体包络保存；仅在车体能容纳、且唯一问题是横向超界时，
    // 对运行副本尝试最小横移。其他车体约束继续严格生效，玩家车辆与作者原稿不在此修改。
    if (prefabHull) {
      const check = checkHullStrict(v);
      if (!check.ok && check.issues.length === 1 && check.issues[0].startsWith('超出包络(')) {
        for (let distance = 1; distance < K.COLS; distance++) {
          let shifted = false;
          for (const dc of [-distance, distance]) {
            const candidate = clone(v);
            if (!translate(candidate, dc).ok || !checkHullStrict(candidate).ok) continue;
            v.body = candidate.body; v.side = candidate.side;
            shifted = true;
            break;
          }
          if (shifted) break;
        }
      }
    }
    return v;
  }

  // 优先按严格七项硬约束匹配最贴合职能的正式框架，找不到正式框再回退至皇家工程院自由蓝图。
  function inferHullId(v, name = '') {
    const measured = measureHull(v), ids = new Set(), wclasses = new Set();
    let hasRam = false;
    for (const { cell } of measured.cells) {
      ids.add(cell.id);
      if (SA.isGun(cell.id)) wclasses.add(weaponClass(cell.id));
      if (M[cell.id]?.layer === 'ram') hasRam = true;
    }
    const prefFactions = [];
    if (ids.has('cannon_giant')) prefFactions.push('turtle', 'artillery');
    if (hasRam && (wclasses.has('flame') || wclasses.has('steam') || wclasses.has('scatter') || measured.weapons <= 2)) prefFactions.push('ram');
    if (wclasses.has('special') || wclasses.has('flame') || wclasses.has('steam')) prefFactions.push('trickster', 'ram');
    if (measured.weapons >= 4) prefFactions.push('multiturret', 'turtle', 'artillery');
    if (wclasses.has('indirect')) prefFactions.push('artillery', 'multiturret', 'direct', 'turtle');
    if (ids.has('armor_heavy') || ids.has('cannon_heavy') || ids.has('siege_cannon')) prefFactions.push('turtle', 'direct');
    prefFactions.push('direct', 'multiturret', 'turtle', 'ram', 'trickster', 'artillery');
    const rankOf = f => { const i = prefFactions.indexOf(f); return i < 0 ? 99 : i; };
    // 同一优先级仍按配置顺序取第一项。找到最优合规框架后无需再试配剩余的低优先级框架。
    const formal = HULL_LIST.filter(h => !h.free)
      .sort((a, b) => a.tier - b.tier || rankOf(a.faction) - rankOf(b.faction) || (a.envelope.cols * a.envelope.rows - b.envelope.cols * b.envelope.rows))
      .find(h => checkMeasuredHull(v, h, measured).ok);
    if (formal) return formal.id;
    return HULLS.royal_free_frame ? 'royal_free_frame' : DEFAULT_HULL;
  }
  function normalizeHull(v) {
    if (!v.hullId || !HULLS[v.hullId]) { v.hullId = inferHullId(v, v.name); v.hullLegacy = true; }
    return v;
  }

  // 关卡和锦标赛车辆的 ASCII 按大格写（6 行 × 8 列，一个字符 = 一个 2×2 模块），锚点换算成子格 (2r, 2c)
  // mt：整车材料；sides / elite 也用大格坐标。elite：个别格子的材料 [[r, c, mt, 'side'?], ...]（Boss 身上的史诗件）
  // subs：子格上的小模块 [[r, c, id], ...]（子格坐标）。
  // 模块要求的材料比整车高（黄铜车上的直射火炮）时换成 lowAlt（中炮）：小一号的替代品贴着大格的底边和车头一侧，
  // 上面还压着模块时，大格里剩下的子格用甲片补上，保证上层照样连得到底盘
  function fromAscii(name, rows, sides = [], mt = 1, elite = [], subs = []) {
    const v = create(name);
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const id0 = ASCII[row[c]];
        if (!id0) continue;
        if (id0 === 'armor') { v.body[r * 2][c * 2] = SA.newCell(id0, mt); v.body[r * 2][c * 2 + 1] = SA.newCell(id0, mt); continue; }   // 字母 A = 一个大格 = 并排两块 1×2
        if (mt >= SA.minMt(id0) || !M[id0].lowAlt) { v[layerOf(id0)][r * 2][c * 2] = SA.newCell(id0, mt); continue; }
        const id = M[id0].lowAlt, f = fp(id), rr = r * 2 + 2 - f.h, cc = c * 2 + 2 - f.w;
        v[layerOf(id)][rr][cc] = SA.newCell(id, mt);
        if (r > 0 && ASCII[(rows[r - 1] || '')[c]])
          for (const [pr, pc] of box(r * 2, c * 2, 2, 2)) if (pr < rr || pc < cc) v.body[pr][pc] = SA.newCell('plate', mt);
      }
    });
    for (const [r, c, id] of subs) v[layerOf(id)][r][c] = SA.newCell(id, mt);
    sides.forEach(([r, c]) => { v.side[r * 2][c * 2] = SA.newCell('side_cannon', mt); });
    for (const [r, c, t, layer] of elite) {
      const L = v[layer || 'body'], cell = L[r * 2][c * 2];
      if (!cell) continue;
      L[r * 2][c * 2] = SA.newCell(cell.id, t);
      if (cell.id === 'armor' && L[r * 2][c * 2 + 1] && L[r * 2][c * 2 + 1].id === 'armor') L[r * 2][c * 2 + 1] = SA.newCell('armor', t);
    }
    // ASCII 关卡车属于作者构筑。旧格式若带有重武器装弹机，直接移除失效件，不把作者车辆污染到玩家库存。
    v.hullId = inferHullId(v, name);
    v.hullLegacy = true;
    return migratePressure(normalizeAutoloaders(normalizeChassis(v), false), true);
  }
  // 旧数据里的一块 2×2 铁装甲 → 并排两块 1×2（右边那块复制材料、改装和耐久），占满原来的格子
  function widenArmor(v) {
    const O = occ(v, 'body'), add = [];
    for (let r = 0; r < K.ROWS - 1; r++) for (let c = 0; c < K.COLS - 1; c++) {
      const cell = v.body[r][c];
      if (cell && cell.id === 'armor' && !O[r][c + 1] && !O[r + 1][c + 1]) add.push([r, c, cell]);
    }
    for (const [r, c, cell] of add) v.body[r][c + 1] = JSON.parse(JSON.stringify(cell));
    v.av = ARMOR_VER;
    return v;
  }
  // 大格网格（6 × 8，每格一个模块对象）→ 子格载具
  function fromBig(name, body, side, lim, keepInvalid = true) {
    const v = create(name);
    v.pv = undefined;
    if (lim) v.lim = lim;
    for (const [layer, g] of [['body', Array.isArray(body) ? body : []], ['side', Array.isArray(side) ? side : []]])
      g.forEach((row, r) => {
        if (!Array.isArray(row) || r * 2 >= K.ROWS) return;
        row.forEach((cell, c) => {
          if (!cell || c * 2 >= K.COLS) return;
          const fixed = SA.fixCell(cell);
          if (fixed && M[fixed.id]) v[layer][r * 2][c * 2] = fixed;
        });
      });
    return migratePressure(normalizeAutoloaders(migrateSide(normalizeHull(normalizeChassis(widenArmor(v)))), keepInvalid));
  }
  // 只迁移本次换层的五种旧主体件；原位置侧挂已被占用时退库，避免覆盖现有模块。
  function migrateSide(v) {
    const moved = [];
    each(v, (cell, r, c, layer) => { if (layer === 'body' && MOVED_TO_SIDE.has(cell.id)) moved.push({ cell, r, c }); });
    for (const { cell, r, c } of moved) {
      v.body[r][c] = null;
      const f = fp(cell.id);
      if (fits(r, c, f.w, f.h) && free(v, 'side', r, c, f.w, f.h)) v.side[r][c] = cell;
      else (v.migrationStock || (v.migrationStock = [])).push(cell);
    }
    return v;
  }
  // 清洗残缺网格和未知旧模块，保证任意早期实验版载具都不会在迁移阶段崩溃。
  function sanitizeGrid(v) {
    for (const layer of ['body', 'side']) {
      const src = Array.isArray(v[layer]) ? v[layer] : [];
      const clean = grid();
      for (let r = 0; r < K.ROWS; r++) {
        const row = Array.isArray(src[r]) ? src[r] : null;
        if (!row) continue;
        for (let c = 0; c < K.COLS; c++) {
          const cell = row[c];
          if (!cell || typeof cell !== 'object') continue;
          const fixed = SA.fixCell(cell);
          if (fixed && M[fixed.id]) clean[r][c] = fixed;
        }
      }
      v[layer] = clean;
    }
    return v;
  }
  // 旧存档（6 × 8 大格）→ 子格；所有读入车辆解除旧战役扩建限位。
  function migrate(v) {
    if (!v || !Array.isArray(v.body)) return create();
    const out = v.body.length === K.ROWS
      ? migratePressure(normalizeAutoloaders(migrateSide(normalizeHull(normalizeChassis(v.av ? sanitizeGrid(v) : widenArmor(sanitizeGrid(v))))), true))
      : fromBig(v.name, v.body, v.side);
    out.lim = fullGrid();
    return out;
  }

  // 通用显式限位接口（大格数），供规则工具检查；实际车间和加载入口统一使用 fullGrid。
  function region(v) {
    const L = v && v.lim;
    if (!L) return { c0: 0, c1: K.COLS - 1, r0: 0 };
    const c0 = 2 * Math.floor((K.COLS / 2 - L.cols) / 2);
    return { c0, c1: c0 + 2 * L.cols - 1, r0: K.ROWS - 2 * L.rows };
  }
  const inRegion = (v, r, c) => { const g = region(v); return r >= g.r0 && c >= g.c0 && c <= g.c1; };
  const boxInRegion = (v, r, c, w, h) => inRegion(v, r, c) && inRegion(v, r + h - 1, c + w - 1);
  const LOCKED = SA.Config.text("vehicle_bd09be8e512a");

  function each(v, fn) {
    if (!v) return;
    for (const layer of ['body', 'side']) {
      const g = v[layer];
      if (!Array.isArray(g)) continue;
      for (let r = 0; r < K.ROWS; r++) {
        const row = g[r];
        if (!Array.isArray(row)) continue;
        for (let c = 0; c < K.COLS; c++)
          if (row[c]) fn(row[c], r, c, layer);
      }
    }
  }

  // 兼容旧尺寸存档和蓝图迁移时临时退库的侧挂，避免只查底盘而漏掉独立的骑士装备。
  function hasParkedParts(v) {
    return [v?.body, v?.side].some(grid => grid?.some(row => row.some(SA.isParkedPart)))
      || !!v?.migrationStock?.some(SA.isParkedPart);
  }

  const isRamCell = (cell) => cell && SA.isRam(cell.id);
  const mountText = (m) => SA.Config.text("vehicle_00ad5972b1d4", `${m.name}`, `${m.mount.map(x => M[x].name).join('/')}`);
  // 真双足：锚在第 ROWS-4 行的 2×4 整件；胯层 = 锚点那两行，腿区 = 下面两行（不能放任何模块）
  const bipedOf = (v) => chassisAnchors(v).find(x => x.cell.id === 'biped' && x.r === chassisRow('biped')) || null;
  // 近侧小腿位和胯位各一格；另一列留给骨架，不允许同类重复挂装。
  function legMount(v, id, r, c) {
    const a = bipedOf(v), m = M[id];
    if (!a || !m.legPart || c !== a.c || r !== a.r + (m.legSlot === 'shin' ? 3 : 0)) return null;
    return a;
  }
  // 机甲头盔下面才是肩膀（用户 2026-10-05，Opus 按用户要求加）：车上有机甲头盔时，骑士手臂整条都要在头盔那一行下面，
  // 不能盖住头盔，也不能和头盔并排。helmBottom = 机甲头盔底边的下一行（没有头盔为 -1）
  function helmBottom(v) { let b = -1; for (let r = 0; r < K.ROWS; r++) for (let c = 0; c < K.COLS; c++) { const x = v.body[r][c]; if (x && x.id === 'mech_helm') b = Math.max(b, r + fp(x.id).h); } return b; }
  const armAboveHelm = (v, id, r, hb = helmBottom(v)) => !!M[id].knight && hb >= 0 && r < hb;
  function armsAtOrAbove(v, row) { for (let r = 0; r < Math.min(row, K.ROWS); r++) for (let c = 0; c < K.COLS; c++) { const x = v.side[r][c]; if (x && M[x.id].knight) return true; } return false; }
  // 骑士手臂可覆盖多块车体并伸出边缘；至少贴住一个主体，腿区只容许专用腿件。
  function knightHosts(v, id, r, c, O = occ(v, 'body')) {
    if (!M[id].knight) return [];
    const f = fp(id), refs = [...box(r, c, f.w, f.h), ...ring(r, c, f.w, f.h)]
      .map(([rr, cc]) => inGrid(rr, cc) && O[rr][cc]).filter(Boolean);
    return refs.filter((o, i) => M[o.cell.id].layer === 'body' && refs.findIndex(x => x.r === o.r && x.c === o.c) === i);
  }
  // 战斗每帧可读取有效挂件：损毁、摆错位置和失去腿骨架时能力立即消失。
  function bipedParts(v) {
    const a = bipedOf(v), bipedClass = a ? SA.uniqueRule(a.cell)?.bipedClass || 'standard' : 'standard';
    const rule = K.BIPED_CLASSES[bipedClass], out = { kind: a ? 'biped' : null, bipedClass, spring: [], booster: [], speedBoost: 1, jumpHeight: rule.jumpHeight, crouchStability: rule.crouchStability };
    if (!a || !alive(a.cell) || (a.cell.bipedZones && (a.cell.bipedZones.hip <= 0 || a.cell.bipedZones.leg <= 0))) return out;
    each(v, (cell, r, c, layer) => {
      const m = M[cell.id];
      if (layer === 'side' && alive(cell) && m.legPart && legMount(v, cell.id, r, c)) out[m.legPart].push({ cell, r, c, layer });
    });
    if (out.booster.length) out.speedBoost = SA.mod(out.booster[0].cell).speedMul;
    return out;
  }
  // 底盘保留区从哪一行开始：双足占最底下两层（4 行），其余底盘两行
  const floorRow = (v) => (bipedOf(v) ? chassisRow('biped') : CH);
  // 腰挂位：胯层左右各 1 大格（2 子格宽），模块整个落在里面才算
  function bipedWaist(v, r, c, w, h) {
    const a = bipedOf(v);
    if (!a || r < a.r || r + h > a.r + 2) return false;
    return (c >= a.c - 2 && c + w <= a.c) || (c >= a.c + 2 && c + w <= a.c + 4);
  }
  // 骑士手臂允许从躯干跨入腰胯，也可覆盖胯本体；底边不能越过胯底进入腿区。
  // 横向支撑和侧挂冲突继续独立检查，普通侧挂件仍遵循原腰挂位矩形限制。
  const knightHip = (v, id, r, h) => !!M[id].knight && !!bipedOf(v) && r + h <= floorRow(v) + 2;
  // 模块类别与实例改造统一判定专属限制，头盔仍不触发手臂宿主规则。
  const bipedOnly = (id, cell = null) => SA.isBipedOnly(cell || { id });
  const KNIGHT_ONLY = '骑士组件及骑士改造件为双足专属，不能安装在其他底盘上';
  // 只允许三种实体装甲贴在连续履带/四足链的整体端部，向下伸入底盘保留区。
  // 位置判定同时供摆放、出战连通和速度计算使用，避免链内接缝被误认成车头/车尾。
  function endArmorSide(v, id, r, c) {
    if (!['plate', 'armor', 'armor_heavy'].includes(id)) return null;
    const { w, h } = fp(id), floor = floorRow(v);
    if (r + h <= floor || r >= CH + 2 || r + h <= CH) return null;
    const anchors = chassisAnchors(v).sort((a, b) => a.c - b.c);
    if (!anchors.length || !['track', 'quad'].includes(anchors[0].cell.id)) return null;
    const type = anchors[0].cell.id, width = fp(type).w;
    if (anchors.some((x, i) => x.cell.id !== type || x.r !== CH || (i && x.c !== anchors[i - 1].c + width))) return null;
    if (c + w === anchors[0].c) return 'rear';
    if (c === anchors[anchors.length - 1].c + width) return 'front';
    return null;
  }
  // 每侧只计算一次 30% 罚速；战斗中只看仍有耐久的装甲，击毁后即时恢复。
  function armorSpeedFactor(v) {
    const sides = new Set();
    each(v, (cell, r, c, layer) => {
      if (layer !== 'body' || !alive(cell)) return;
      const side = endArmorSide(v, cell.id, r, c);
      if (side) sides.add(side);
    });
    return 1 - sides.size * 0.3;
  }
  const inHipRows = (v, r, h) => { const a = bipedOf(v); return !!a && r >= a.r && r + h <= a.r + 2; };
  // 撞击件不能替普通车体或底盘承重。可拆的外层撞角在专用挂点里另行校验。
  const ramBehind = (O, r, c, h) => { for (let i = 0; i < h; i++) for (let k = 0; k < c; k++) if (O[r + i][k] && isRamCell(O[r + i][k].cell)) return true; return false; };
  // 这几行里，模块右边还有没有东西（撞击件必须是最前端）
  const anyAhead = (O, r, c, w, h) => { for (let i = 0; i < h; i++) for (let k = c + w; k < K.COLS; k++) if (O[r + i][k]) return true; return false; };
  // 紧贴在模块正后方（左边一列）的模块
  const behind = (O, r, c, h) => { const out = []; if (c > 0) for (let i = 0; i < h; i++) { const o = O[r + i][c - 1]; if (o && !out.includes(o)) out.push(o); } return out; };

  // 同高、整面贴合的钢角能套在另一段钢角或撞锤头上。装配、出战与战损都从车尾向前认支点。
  const ramHost = (id, r, o) => M[id].mount.includes(o.cell.id) ||
    (id === 'spike' && o.r === r && (o.cell.id === 'spike' || o.cell.id === 'piston'));
  function ramObstructed(O, id, r, c, w, h) {
    if (id === 'spike' || id === 'piston') {
      while (O[r][c + w]?.cell.id === 'spike' && O[r][c + w].r === r) c += fp('spike').w;
    }
    return anyAhead(O, r, c, w, h);
  }

  // 挂点说明和实际摆放共用同一份装甲名单。按部件宽高过滤，避免让玩家拿四片小甲拼凑侧炮位置。
  const sideArmor = ['plate', 'armor', 'armor_heavy'];
  const autoloaderHosts = SA.AUTOLOADER_HOSTS || new Set(['cannon_s', 'mortar_s', 'mg_s', 'mg', 'mg2', 'mg_heavy']);
  function mountHint(id, error = false) {
    const m = M[id];
    if (!m) return null;
    // 主体特殊空间限制件在悬浮说明里一并写明装配位置要求，避免玩家试错才发现。
    if (!error) {
      if (id === 'mine_layer') return SA.Config.text('vehicle_armory_mine_tail');
      if (id === 'stabilizer') return SA.Config.text('vehicle_armory_stabilizer_low');
      if (id === 'buffer_armor') return SA.Config.text('vehicle_armory_buffer_front');
    }
    if (m.layer !== 'side' || m.knight || m.legPart) return null;
    if (id === 'autoloader') return SA.Config.text('mount_loader');
    const f = fp(id);
    const names = sideArmor.filter(key => fp(key).w >= f.w && fp(key).h >= f.h).map(key => M[key].name);
    return SA.Config.text(error ? 'mount_single_plate' : 'mount_support', names.join(' / '));
  }

  // 侧挂必须完整落在同一主体模块上；常规挂件只认实体装甲，装弹机只认足够大的兼容武器。
  function sideHost(v, id, r, c, O = occ(v, 'body')) {
    if (M[id].legPart) return legMount(v, id, r, c);
    if (M[id].knight) return knightHosts(v, id, r, c, O)[0] || null;
    const f = fp(id), refs = box(r, c, f.w, f.h).map(([rr, cc]) => inGrid(rr, cc) && O[rr][cc]);
    const host = refs[0];
    if (!host || refs.some(o => !o || o.r !== host.r || o.c !== host.c)) return null;
    const hf = fp(host.cell.id), hm = M[host.cell.id];
    if (r < host.r || c < host.c || r + f.h > host.r + hf.h || c + f.w > host.c + hf.w) return null;
    if (id !== 'autoloader') return sideArmor.includes(host.cell.id) ? host : null;
    if (hm.layer !== 'body' || !hm.dmg || !autoloaderHosts.has(host.cell.id)) return null;
    if (['rocket_rack', 'steamjet', 'flamer'].includes(host.cell.id)
      || /rocket|steam|flame/.test(`${hm.proj || ''} ${hm.special || ''}`)) return null;
    // 一门轻武器最多接受两台装弹机，保留轻型排炮的自动化收益并阻止无限堆叠。
    let loaderCount = 0;
    for (let sr = 0; sr < K.ROWS; sr++) for (let sc = 0; sc < K.COLS; sc++) {
      const other = v.side[sr][sc];
      if (!other || other.id !== 'autoloader' || (sr === r && sc === c)) continue;
      const refs2 = box(sr, sc, f.w, f.h).map(([rr, cc]) => inGrid(rr, cc) && O[rr][cc]);
      if (refs2[0] === host && refs2.every(o => o === host)) loaderCount++;
    }
    if (loaderCount >= 2) return null;
    return host;
  }
  function isAutoloaded(v, r, c, layer = 'body') {
    if (layer !== 'body') return false;
    const O = occ(v, 'body'), host = O[r]?.[c];
    if (!host || !autoloaderHosts.has(host.cell.id)) return false;
    return eachSideAutoloader(v, loader => sideHost(v, 'autoloader', loader.r, loader.c, O) === host);
  }
  function eachSideAutoloader(v, test) {
    for (let r = 0; r < K.ROWS; r++) for (let c = 0; c < K.COLS; c++)
      if (v.side[r][c]?.id === 'autoloader' && test({ cell: v.side[r][c], r, c })) return true;
    return false;
  }
  // 旧关卡车或分享码里的重炮装弹机按新白名单迁出。玩家存档保留为迁移库存，作者关卡直接移除失效件。
  function normalizeAutoloaders(v, keepInvalid = true) {
    const O = occ(v, 'body'), invalid = [];
    each(v, (cell, r, c, layer) => {
      if (layer !== 'side' || cell.id !== 'autoloader' || sideHost(v, cell.id, r, c, O)) return;
      v.side[r][c] = null;
      if (keepInvalid) invalid.push(cell);
    });
    if (invalid.length) (v.migrationStock ||= []).push(...invalid);
    return v;
  }
  // 同一门武器上的装弹机可叠加；损毁的装弹机不再提供倍率。
  function weaponReloadMul(v, r, c, layer = 'body') {
    if (layer !== 'body') return 1;
    let mul = 1;
    each(v, (cell, sr, sc, sl) => {
      if (sl !== 'side' || cell.id !== 'autoloader' || !alive(cell)) return;
      const host = sideHost(v, cell.id, sr, sc);
      if (host && host.r === r && host.c === c) mul *= SA.mod(cell).reloadMul || 1;
    });
    return mul;
  }

  // 舷门要有车尾落雷通道，驻锄的伸缩行程只够从底盘上方一层落到地上。
  function workingSpace(O, id, r, c, floor) {
    if (id === 'mine_layer' && O.slice(r + 1).some(row => row.slice(0, c).some(Boolean))) return SA.Config.text('vehicle_armory_mine_tail');
    if (id === 'stabilizer' && r + fp(id).h !== floor) return SA.Config.text('vehicle_armory_stabilizer_low');
    if (id === 'buffer_armor' && anyAhead(O, r, c, fp(id).w, fp(id).h)) return SA.Config.text('vehicle_armory_buffer_front');
  }

  // 主体层武器共用同一套遮挡规则。车间提示和战斗失能都从这里取结果，避免画面与实战分叉。
  const fireGunKind = (id, cell = null) => {
    const live = cell?.id || id, m = M[live];
    if (!m || (m.layer !== 'body' && !(m.layer === 'side' && facingOf(cell) < 0)) || !SA.isGun(live)) return null;
    if (m.arc === 'low') return 'direct';
    if (m.arc === 'high' && m.indirect) return 'indirect';
    return null;
  };
  const directFireGun = (id, cell = null) => fireGunKind(id, cell) === 'direct';
  // 不论直射火炮占 1 格、2 格还是 3 格，其占用的全部高度行正前方均不得有遮挡模块。
  function gunClearRows(id, r) {
    const f = fp(id), rows = [];
    for (let i = 0; i < f.h; i++) rows.push(r + i);
    return rows;
  }
  function fireFrontClearance(v, id, r, c, cell = null) {
    const m = M[id], f = fp(id);
    if (!m || !fits(r, c, f.w, f.h)) return null;
    const body = occ(v, 'body'), side = occ(v, 'side'), conflicts = [];
    const occupiedAhead = (row, start) => {
      for (let cc = start; cc < K.COLS; cc++) if ([body[row][cc], side[row][cc]].some(o => o && alive(o.cell))) return cc;
      return -1;
    };
    const add = (kind, row, start, end, source) => conflicts.push({
      kind, row, start, end, source,
      reason: kind === 'direct' ? SA.Config.text('vehicle_armory_direct_front') : SA.Config.text('vehicle_armory_indirect_front'),
    });
    // 新装模块落进已有直射炮的任意占用行前方，或落进已有抛射炮的正上方任何高度，均判为遮挡。
    for (let rr = r; rr < r + f.h; rr++) for (let cc = c; cc < c + f.w; cc++)
      for (let gr = 0; gr < K.ROWS; gr++) for (let gc = 0; gc < K.COLS; gc++)
        for (const gun of [v.body[gr][gc], v.side[gr][gc]]) {
          const kind = gun && fireGunKind(gun.id, gun);
          if (!kind || !alive(gun)) continue;
          const gf = fp(gun.id), rows = gunClearRows(gun.id, gr);
          if (kind === 'direct' && rows.includes(rr) && (facingOf(gun) < 0 ? cc < gc : cc >= gc + gf.w))
            add(kind, rr, facingOf(gun) < 0 ? cc : gc + gf.w, facingOf(gun) < 0 ? gc : cc, gun);
          if (kind === 'indirect' && rr < gr && cc >= gc && cc < gc + gf.w) add(kind, rr, cc, cc + 1, gun);
        }
    // 新装火炮自身的炮管行前方已有模块。
    const ownKind = fireGunKind(id, cell);
    if (ownKind === 'direct') {
      for (const barrelRow of gunClearRows(id, r)) {
        if (facingOf(cell) < 0) {
          for (let cc = c - 1; cc >= 0; cc--) if ([body[barrelRow][cc], side[barrelRow][cc]].some(o => o && o.cell !== cell && alive(o.cell))) {
            add(ownKind, barrelRow, cc, c, { id, r, c }); break;
          }
        } else {
          const end = occupiedAhead(barrelRow, c + f.w);
          if (end >= 0) add(ownKind, barrelRow, c + f.w, end, { id, r, c });
        }
      }
    } else if (ownKind === 'indirect') {
      for (let rr = 0; rr < r; rr++) for (let cc = c; cc < c + f.w; cc++) {
        const refs = [body[rr][cc], side[rr][cc]].filter(Boolean);
        const blocker = refs.find(o => o.cell !== cell && alive(o.cell));
        if (blocker) { add(ownKind, rr, cc, cc + 1, blocker); break; }
      }
    }
    // 同一落点既挡直射也挡高抛时优先提示失能。
    return conflicts.find(x => x.kind === 'direct') || conflicts[0] || null;
  }
  function directFireFrontIssue(v, id, r, c, cell = null) {
    const issue = fireFrontClearance(v, id, r, c, cell);
    return issue?.kind === 'direct' ? issue.reason : null;
  }

  // 直射炮自身的炮管行前方有存活模块时，该炮在战斗中失去射击能力。
  // 这里单独检查炮自身，不能复用 fireFrontClearance 的任意冲突结果，
  // 否则会把“这块新装模块挡住另一门炮”误报成新模块是一门失能炮。
  function directFireBlocked(v, id, r, c, cell = null) {
    if (fireGunKind(id, cell) !== 'direct') return null;
    const f = fp(id), body = occ(v, 'body'), side = occ(v, 'side');
    for (const row of gunClearRows(id, r)) {
      const dir = facingOf(cell);
      for (let cc = dir < 0 ? c - 1 : c + f.w; cc >= 0 && cc < K.COLS; cc += dir) {
        const refs = [body[row][cc], side[row][cc]].filter(Boolean);
        const blocker = refs.find(o => o.cell !== cell && alive(o.cell));
        if (blocker) return { blocker, reason: SA.Config.text('vehicle_armory_direct_front') };
      }
    }
    return null;
  }

  // 所有抛射型火炮的正上方全部高度均不得被存活模块遮挡（无论是否紧贴），否则无法开火。
  function indirectFireBlocked(v, id, r, c, cell = null) {
    if (fireGunKind(id, cell) !== 'indirect') return null;
    if (r <= 0) return null;
    const f = fp(id), body = occ(v, 'body'), side = occ(v, 'side');
    for (let rr = 0; rr < r; rr++) for (let cc = c; cc < c + f.w; cc++) {
      if (!inGrid(rr, cc)) continue;
      const refs = [body[rr][cc], side[rr][cc]].filter(Boolean);
      const blocker = refs.find(o => o.cell !== cell && alive(o.cell));
      if (blocker) return { blocker, reason: SA.Config.text('vehicle_armory_indirect_front') };
    }
    return null;
  }

  function fireBlocked(v, id, r, c, cell = null) {
    return directFireBlocked(v, id, r, c, cell) || indirectFireBlocked(v, id, r, c, cell);
  }

  // 唯一 Boss 装备（模块定义声明 unique，如圣堂压力核心、公爵测距棱镜、寡妇液压撞头、巨炮）每台战车限装 1 件。
  function uniqueDuplicateReason(id) {
    const m = M[id];
    const en = SA.I18N?.lang === 'en';
    return en ? `${m?.name || id} is a unique Boss item (max 1 per vehicle)` : `${m?.name || id}为唯一 Boss 装备，每台战车限装 1 件`;
  }
  function hasMountedUniqueMod(v, id, ignoreCell = null) {
    if (!M[id]?.unique) return false;
    let found = false;
    each(v, other => { if (other !== ignoreCell && other.id === id) found = true; });
    return found;
  }

  // 严格摆放：这个位置是否合规（能连上、不悬空）
  // 蒸汽压路巨滚（track:roller）巨轮排斥格位计算：
  // 最前节履带化为 3 小格高齿轮大滚轮，正上方 1 行共 2 小格不可放置其他任何部件。
  function rollerReserved(v, forceRoller = false) {
    const set = new Set(), cells = [];
    if (!v) return { set, cells };
    const tracks = [];
    each(v, (cell, r, c, layer) => {
      if (layer === 'body' && cell.id === 'track' && alive(cell)) tracks.push({ cell, r, c });
    });
    if (tracks.length < 2) return { set, cells };
    const isRoller = forceRoller || tracks.some(x => x.cell.chassisVariant === 'track:roller' || x.cell.look === 'roller');
    if (!isRoller) return { set, cells };
    tracks.sort((a, b) => a.c - b.c);
    const front = tracks[tracks.length - 1];
    const addCell = (r, c, kind) => {
      if (r < 0 || r >= K.ROWS || c < 0 || c >= K.COLS) return;
      const k = `${r},${c}`;
      if (!set.has(k)) { set.add(k); cells.push({ r, c, kind }); }
    };
    // 最前节履带（宽 2）正上方 1 行共 1×2 格被 3 格高齿轮大滚轮占据
    for (let dc = 0; dc < 2; dc++) addCell(front.r - 1, front.c + dc, 'front3');
    return { set, cells };
  }

  function rollerObstruction(v, id, r, c) {
    if (!v || id === 'track') return null;
    const res = rollerReserved(v);
    if (!res.set.size) return null;
    const { w, h } = fp(id);
    for (let rr = r; rr < r + h; rr++) {
      for (let cc = c; cc < c + w; cc++) {
        if (res.set.has(`${rr},${cc}`)) {
          return SA.I18N?.lang === 'en'
            ? 'Blocked by Colossus Steamroller 3-cell front gear wheel.'
            : '该格位被蒸汽压路巨滚的 3 格前大轮占据，不能放置其他部件。';
        }
      }
    }
    return null;
  }

  function canPlace(v, id, r, c, cell = null, options = null) {
    const m = M[id], { w, h } = fp(id);
    const allowFireConflict = !!options?.allowFireConflict;
    const no = (reason) => ({ ok: false, reason });
    if (!fits(r, c, w, h)) return no(SA.Config.text("vehicle_7230b6f9f8a8"));
    if (!boxInRegion(v, r, c, w, h)) return no(LOCKED);
    if (hasMountedUniqueMod(v, id, cell)) return no(uniqueDuplicateReason(id));
    const hullIssue = hullPlacementIssue(v, id, r, c, cell);
    if (hullIssue) return no(hullIssue);
    const rollerBlk = rollerObstruction(v, id, r, c);
    if (rollerBlk) return no(rollerBlk);
    if (bipedOnly(id, cell) && !bipedOf(v)) return no(KNIGHT_ONLY);
    const O = occ(v, 'body'), cells = box(r, c, w, h);
    const obstruction = workingSpace(O, id, r, c, floorRow(v));
    if (obstruction) return no(obstruction);
    // 严格摆放必须拒绝挡住已有直射炮的落点。车间 canPut() 会显式放宽此项并返回黄色警示。
    const frontConflict = fireFrontClearance(v, id, r, c, cell);
    if (frontConflict?.kind === 'direct' && !allowFireConflict) return no(frontConflict.reason);
    const fireConflict = fireBlocked(v, id, r, c, cell);
    if (fireConflict && !allowFireConflict) return no(fireConflict.reason);
    if (m.layer === 'side') {
      if (r + h > floorRow(v) && !legMount(v, id, r, c) && !bipedWaist(v, r, c, w, h) && !knightHip(v, id, r, h)) return no(SA.Config.text("vehicle_790b7c4b3a97"));
      const S = occ(v, 'side');
      if (cells.some(([rr, cc]) => S[rr][cc])) return no(SA.Config.text("vehicle_3ef702ab6894"));
      if (armAboveHelm(v, id, r)) return no('骑士手臂要装在机甲头盔下面（肩膀在胸口），不能盖住头盔或和头盔并排');
      if (!sideHost(v, id, r, c, O)) return no(mountHint(id, true) || '侧挂必须完整挂在同一块足够大的装甲上');
      return { ok: true };
    }
    if (cells.some(([rr, cc]) => O[rr][cc])) return no(SA.Config.text("vehicle_45f9e24da252"));
    if (m.layer === 'ram') {
      if (bipedOf(v) && !inHipRows(v, r, h)) return no(SA.Config.text("vehicle_4eee3911ae77"));
      if (!behind(O, r, c, h).some(o => ramHost(id, r, o))) return no(mountText(m));
      if (ramObstructed(O, id, r, c, w, h)) return no(SA.Config.text("vehicle_1aaaf5795430"));
      return { ok: true };
    }
    if (m.layer === 'chassis') {
      if (r !== chassisRow(id)) return no(SA.Config.text("vehicle_3ad9ab98b50f", `${m.name}`));
      const chassis = chassisAnchors(v);
      if (chassis.some(x => x.cell.id !== id)) return no(SA.Config.text("vehicle_2d644a62c152"));
      if (m.chassisLimit === 1 && chassis.some(x => x.cell.id === id)) return no(SA.Config.text("vehicle_8349bca866a2"));
      if (m.chain && chassis.length && !chassis.some(x => x.c + w === c || c + w === x.c)) return no(SA.Config.text("vehicle_080e3f8388ac", `${m.name}`));
      if (ramBehind(O, r, c, h)) return no(SA.Config.text("vehicle_7da5b5f98f49"));
      return { ok: true };
    }
    if (r + h > floorRow(v) && !bipedWaist(v, r, c, w, h) && !endArmorSide(v, id, r, c)) return no(bipedOf(v) ? SA.Config.text("vehicle_c7a7f2dde86c") : SA.Config.text("vehicle_1aaebea2f8b1"));
    // 外圈只要挨着一个（非撞击件的）模块就能塞进去；是否一路连到底盘由 issues() 检查
    const near = ring(r, c, w, h).map(([rr, cc]) => O[rr][cc]).filter(Boolean);
    if (!near.length) return no(SA.Config.text("vehicle_08441cb986b1"));
    if (near.every(o => isRamCell(o.cell))) return no(SA.Config.text("vehicle_772300b88a8a"));
    if (ramBehind(O, r, c, h)) return no(SA.Config.text("vehicle_7da5b5f98f49"));
    if (id === 'mech_helm' && armsAtOrAbove(v, r + h)) return no('机甲头盔这一行及以上已经挂着骑士手臂：先把手臂挪到头盔下面');
    return { ok: true };
  }

  // 只有实际装车才分配编号。挪位置沿用旧件；车上已有同型号时继承该组顺位，拆回库存再装才排到末尾。
  function mount(v, cell, r, c) {
    if (SA.isGun(cell.id)) {
      let same = Infinity, last = 0;
      each(v, other => {
        if (other.mountOrder) {
          last = Math.max(last, other.mountOrder);
          if (other.id === cell.id) same = Math.min(same, other.mountOrder);
        }
      });
      cell.mountOrder = same < Infinity ? same : last + 1;
    }
    v[layerOf(cell.id)][r][c] = cell;
  }
  function place(v, id, r, c, mt = SA.minMt(SA.liveId(id))) {
    const chk = canPlace(v, id, r, c);
    if (chk.ok) mount(v, SA.newCell(id, mt), r, c);
    return chk;
  }

  // ---------- 改装台上的自由摆放：出战前允许悬空、乱放，出战时再由 issues() 把关 ----------
  const hurt = (x) => x && x.hp > 0 && x.hp < maxHp(x);
  // 同一层这块地方有没有空
  const free = (v, layer, r, c, w, h) => { const O = occ(v, layer); return box(r, c, w, h).every(([rr, cc]) => !O[rr][cc]); };

  // 只检查位置是否空着；返回 { ok, reason, fit }，fit 表示这个位置是否已经合规
  function canPut(v, id, r, c, cell = null) {
    const { w, h } = fp(id), layer = layerOf(id);
    if (!fits(r, c, w, h)) return { ok: false, reason: SA.Config.text("vehicle_7230b6f9f8a8") };
    if (!boxInRegion(v, r, c, w, h)) return { ok: false, reason: LOCKED };
    if (hasMountedUniqueMod(v, id, cell)) return { ok: false, reason: uniqueDuplicateReason(id) };
    const hullIssue = hullPlacementIssue(v, id, r, c, cell);
    if (hullIssue) return { ok: false, reason: hullIssue };
    const rollerBlk = rollerObstruction(v, id, r, c);
    if (rollerBlk) return { ok: false, reason: rollerBlk };
    if (!free(v, layer, r, c, w, h)) return { ok: false, reason: layer === 'side' ? SA.Config.text("vehicle_3ef702ab6894") : SA.Config.text("vehicle_45f9e24da252") };
    // 自由摆放保留 ok/fit 语义，但实例骑士改造必须参与合规判定，不能只按基础 id 检查。
    // 车间允许先装上会挡住直射炮的模块，严格规则仍由 canPlace() 默认执行。
    const chk = canPlace(v, id, r, c, cell, { allowFireConflict: true });
    const fire = fireFrontClearance(v, id, r, c, cell);
    const directConflict = fire?.kind === 'direct';
    return { ok: true, fit: chk.ok && !directConflict, reason: !chk.ok ? chk.reason : directConflict ? fire.reason : chk.reason, fire,
      fireConflict: chk.ok && directConflict,
      fireWarning: fire?.kind === 'indirect' ? fire.reason : null };
  }

  function put(v, id, r, c, mt = SA.minMt(SA.liveId(id))) {
    const chk = canPut(v, id, r, c);
    if (chk.ok) v[layerOf(id)][r][c] = SA.newCell(id, mt);
    return chk;
  }

  // 挂在某个主体模块上的侧炮：侧炮整个落在这个模块范围里（拆 / 搬主体模块时跟着走）
  function ridersOf(v, r, c) {
    const cell = v.body[r][c];
    if (!cell) return [];
    const f = fp(cell.id), out = [];
    each(v, (sc, sr, scc, layer) => {
      if (layer !== 'side') return;
      const g = fp(sc.id);
      if (sr >= r && scc >= c && sr + g.h <= r + f.h && scc + g.w <= c + f.w) out.push({ cell: sc, dr: sr - r, dc: scc - c });
    });
    return out;
  }

  // 拆下：主体模块连同挂在它上面的侧炮一起拆；上方的模块留在原地悬空。(r, c) 是锚点
  // 受损模块要先修理；报废模块直接清除（由调用方回收残值）
  function remove(v, layer, r, c) {
    const cell = inGrid(r, c) && v[layer][r][c];
    if (!cell) return { ok: false, reason: SA.Config.text("vehicle_d2156defb0c9") };
    const riders = layer === 'body' ? ridersOf(v, r, c) : [];
    if (hurt(cell) || riders.some(x => hurt(x.cell))) return { ok: false, reason: SA.Config.text("vehicle_469eb834c128") };
    const out = [cell];
    for (const x of riders) { out.push(x.cell); v.side[r + x.dr][c + x.dc] = null; }
    v[layer][r][c] = null;
    if (Array.isArray(v.weaponOrder) && out.some(x => SA.isGun(x.id))) {
      const present = new Set();
      each(v, x => { if (SA.isGun(x.id)) present.add(x.id); });
      v.weaponOrder = v.weaponOrder.filter(id => present.has(id));
      if (!v.weaponOrder.length) delete v.weaponOrder;
    }
    return { ok: true, removed: out };
  }

  // 移动：把锚点 (r1, c1) 的模块搬到锚点 (r2, c2)。目标位置正好压着另一个模块就对调（对方搬到原位，放得下才行）
  // 主体模块连同挂在它上面的侧炮一起搬
  function move(v, layer, r1, c1, r2, c2, options = null) {
    const allowFireConflict = !!options?.allowFireConflict;
    if (!inGrid(r1, c1) || !inGrid(r2, c2)) return { ok: false, reason: SA.Config.text("vehicle_7230b6f9f8a8") };
    if (r1 === r2 && c1 === c2) return { ok: false, reason: '' };
    const cell = v[layer][r1][c1];
    if (!cell) return { ok: false, reason: SA.Config.text("vehicle_d2156defb0c9") };
    const { w, h } = fp(cell.id);
    if (!fits(r2, c2, w, h)) return { ok: false, reason: SA.Config.text("vehicle_7230b6f9f8a8") };
    if (!boxInRegion(v, r2, c2, w, h)) return { ok: false, reason: LOCKED };
    const lift = (r, c) => {
      const riders = layer === 'body' ? ridersOf(v, r, c) : [];
      const it = { cell: v[layer][r][c], riders };
      v[layer][r][c] = null;
      for (const x of riders) v.side[r + x.dr][c + x.dc] = null;
      return it;
    };
    const drop = (it, r, c) => {
      v[layer][r][c] = it.cell;
      for (const x of it.riders) v.side[r + x.dr][c + x.dc] = x.cell;
    };
    const a = lift(r1, c1);
    const O = occ(v, layer);
    const hits = [];
    for (const [rr, cc] of box(r2, c2, w, h)) { const o = O[rr][cc]; if (o && !hits.includes(o)) hits.push(o); }
    if (!hits.length) {
      const sample = clone(v);
      sample[layer][r2][c2] = a.cell;
      const directFront = directFireFrontIssue(sample, a.cell.id, r2, c2, a.cell);
      if (directFront && !allowFireConflict) { drop(a, r1, c1); return { ok: false, reason: directFront }; }
      drop(a, r2, c2);
      return { ok: true, swapped: false };
    }
    if (hits.length > 1) { drop(a, r1, c1); return { ok: false, reason: SA.Config.text("vehicle_33e9896fda49") }; }
    const X = hits[0], xf = fp(X.cell.id);
    const b = lift(X.r, X.c);
    // 先放搬过去的，再看对方能不能放回原位
    if (free(v, layer, r2, c2, w, h) && fits(r1, c1, xf.w, xf.h) && boxInRegion(v, r1, c1, xf.w, xf.h)) {
      const sample = clone(v);
      sample[layer][r2][c2] = a.cell; sample[layer][r1][c1] = b.cell;
      const directFront = directFireFrontIssue(sample, a.cell.id, r2, c2, a.cell)
        || directFireFrontIssue(sample, b.cell.id, r1, c1, b.cell);
      if (directFront && !allowFireConflict) { drop(b, X.r, X.c); drop(a, r1, c1); return { ok: false, reason: directFront }; }
      drop(a, r2, c2);
      if (free(v, layer, r1, c1, xf.w, xf.h)) {
        drop(b, r1, c1);
        return { ok: true, swapped: true };
      }
      v[layer][r2][c2] = null; for (const x of a.riders) v.side[r2 + x.dr][c2 + x.dc] = null;
    }
    drop(b, X.r, X.c); drop(a, r1, c1);
    return { ok: false, reason: SA.Config.text("vehicle_2189a813bf25", `${M[X.cell.id].name}`) };
  }

  // 整车只横移：先检查主层与侧挂层的全部占格，再一次替换锚点表；失败时原车完全不变。
  function translate(v, dc) {
    if (!Number.isInteger(dc) || dc === 0) return { ok: false, reason: '' };
    const body = grid(), side = grid(), used = { body: new Set(), side: new Set() };
    let reason = '';
    each(v, (cell, r, c, layer) => {
      if (reason) return;
      const nc = c + dc, { w, h } = fp(cell.id);
      if (!fits(r, nc, w, h)) { reason = SA.Config.text("vehicle_7230b6f9f8a8"); return; }
      if (!boxInRegion(v, r, nc, w, h)) { reason = LOCKED; return; }
      for (const [rr, cc] of box(r, nc, w, h)) {
        const key = rr * K.COLS + cc;
        if (used[layer].has(key)) { reason = SA.Config.text("vehicle_45f9e24da252"); return; }
        used[layer].add(key);
      }
      (layer === 'body' ? body : side)[r][nc] = cell;
    });
    if (reason) return { ok: false, reason };
    v.body = body; v.side = side;
    return { ok: true };
  }

  // 战损只检查承力关系，不重做车间的解锁、朝向和摆放检查。即便履带断了，底盘残架仍托得住车身；
  // 撞击件不能充当承重支柱，跨在多个主体上的骑士部件则要等最后一个有效支点消失才脱落。
  function supportedCells(v, O) {
    // 蓝图保留已毁底盘供战后维修。只有仍占着战场格子的底盘（包括断带残架）才能承重。
    const queue = chassisAnchors(v).filter(o => O[o.r][o.c]?.cell === o.cell);
    const supported = new Set(queue.map(o => o.cell));
    for (let i = 0; i < queue.length; i++) {
      const { r, c, cell } = queue[i], f = fp(cell.id);
      for (const [rr, cc] of ring(r, c, f.w, f.h)) {
        const o = O[rr][cc];
        if (!o || !alive(o.cell) || supported.has(o.cell) || M[o.cell.id].layer !== 'body') continue;
        supported.add(o.cell); queue.push(o);
      }
    }
    const attached = host => host && alive(host.cell) && supported.has(host.cell);
    each(v, (cell, r, c, layer) => {
      if (!alive(cell)) return;
      const m = M[cell.id];
      if (layer === 'side') {
        if (m.knight ? knightHosts(v, cell.id, r, c, O).some(attached) : attached(sideHost(v, cell.id, r, c, O))) supported.add(cell);
      } else if (m.layer === 'ram' && behind(O, r, c, fp(cell.id).h).some(o => attached(o) && ramHost(cell.id, r, o))) supported.add(cell);
    });
    return supported;
  }

  // 在参战副本上试断一个主体支点。保留被毁件的占格，和战斗里的断带残架一致。
  // 只比较前后承力关系，不推算爆炸波及，也不把原本就悬空或已损毁的零件算进去。
  function supportLosses(v, r, c) {
    const sample = battleCopy(v), root = sample.body[r][c];
    if (!alive(root)) return [];
    const O = occ(sample), before = supportedCells(sample, O);
    root.hp = 0;
    const after = supportedCells(sample, O), losses = [];
    each(sample, (cell, r, c, layer) => {
      if (alive(cell) && before.has(cell) && !after.has(cell)) losses.push({ layer, r, c });
    });
    return losses;
  }

  // 出战检查：逐个模块找出悬空（没有一路连到底盘）或摆放不合规的。
  // 连通规则：从底盘出发，四周紧贴的主体模块都算连上（可以侧挂、可以悬挑）；撞击件不传导支撑
  function issues(v) {
    const out = [];
    const B = v.body, O = occ(v, 'body');
    const ok = new Set();
    const key = (r, c) => r * K.COLS + c;
    const flag = (layer, r, c, reason) => out.push({ layer, r, c, reason });
    const queue = [];
    const chassis = chassisAnchors(v);
    const chassisIds = new Set(chassis.map(x => x.cell.id));
    if (chassisIds.size > 1) for (const x of chassis) flag('body', x.r, x.c, SA.Config.text("vehicle_2d644a62c152"));
    for (const id of chassisIds) if (M[id].chassisLimit === 1 && chassis.filter(x => x.cell.id === id).length > 1)
      for (const x of chassis.filter(x => x.cell.id === id).slice(1)) flag('body', x.r, x.c, SA.Config.text("vehicle_8349bca866a2"));
    // 连续底盘（履带、四足）：只认最长的一段，隔着空子的其余几件都标红。
    for (const id of chassisIds) if (M[id].chain) {
      const w = fp(id).w, xs = chassis.filter(x => x.cell.id === id).sort((p, q) => p.c - q.c), runs = [];
      for (const x of xs) { const last = runs[runs.length - 1]; if (last && last[last.length - 1].c + w === x.c) last.push(x); else runs.push([x]); }
      const best = runs.reduce((p, q) => (q.length > p.length ? q : p));
      for (const run of runs) if (run !== best) for (const x of run) flag('body', x.r, x.c, SA.Config.text("vehicle_82d980e8a835", `${M[id].name}`));
    }
    // 蒸汽压路巨滚的 3 格前齿轮大轮格位排斥一切非底盘部件。
    const rollerRes = rollerReserved(v);
    if (rollerRes.set.size) {
      each(v, (cell, r, c, layer) => {
        if (cell.id === 'track') return;
        const { w, h } = fp(cell.id);
        for (let rr = r; rr < r + h; rr++) {
          for (let cc = c; cc < c + w; cc++) {
            if (rollerRes.set.has(`${rr},${cc}`)) {
              flag(layer, r, c, SA.I18N?.lang === 'en'
                ? 'Blocked by Colossus Steamroller giant wheel space'
                : '该格位被蒸汽压路巨滚的大巨轮占据，请移开此部件');
              return;
            }
          }
        }
      });
    }
    const isBiped = !!bipedOf(v), floor = floorRow(v);
    for (const x of chassis) if (x.r === chassisRow(x.cell.id) && inRegion(v, x.r, x.c)) { ok.add(key(x.r, x.c)); queue.push([x.r, x.c]); }
    while (queue.length) {
      const [r, c] = queue.shift();
      const f = fp(B[r][c].id);
      for (const [rr, cc] of ring(r, c, f.w, f.h)) {
        const o = O[rr][cc];
        if (!o || ok.has(key(o.r, o.c))) continue;
        const m = M[o.cell.id];
        const of = fp(o.cell.id);
        if (m.layer !== 'body' || (o.r + of.h > floor && !(isBiped && bipedWaist(v, o.r, o.c, of.w, of.h)) && !endArmorSide(v, o.cell.id, o.r, o.c))) continue;
        ok.add(key(o.r, o.c)); queue.push([o.r, o.c]);
      }
    }
    for (let r = K.ROWS - 1; r >= 0; r--)
      for (let c = 0; c < K.COLS; c++) {
        const cell = B[r][c];
        if (!cell) continue;
        const m = M[cell.id], { w, h } = fp(cell.id);
        if (bipedOnly(cell.id, cell) && !isBiped) flag('body', r, c, KNIGHT_ONLY);
        if (m.layer === 'side') flag('body', r, c, '侧挂件必须放在侧挂层');
        const obstruction = workingSpace(O, cell.id, r, c, floor);
        if (obstruction) flag('body', r, c, obstruction);
        const frontConflict = fireFrontClearance(v, cell.id, r, c, cell);
        if (frontConflict?.kind === 'direct') flag('body', r, c, frontConflict.reason);
        const fireConflict = fireBlocked(v, cell.id, r, c, cell);
        if (fireConflict) flag('body', r, c, fireConflict.reason);
        const hullIssue = hullPlacementIssue(v, cell.id, r, c, cell);
        if (hullIssue) flag('body', r, c, hullIssue);
        if (!boxInRegion(v, r, c, w, h)) flag('body', r, c, LOCKED);
        else if (m.layer === 'chassis') {
          if (r !== chassisRow(cell.id)) flag('body', r, c, SA.Config.text("vehicle_3ad9ab98b50f", `${m.name}`));
        } else if (m.layer === 'ram') {
          if (isBiped && !inHipRows(v, r, h)) flag('body', r, c, SA.Config.text("vehicle_4eee3911ae77"));
          else if (!behind(O, r, c, h).some(o => ramHost(cell.id, r, o) && ok.has(key(o.r, o.c)))) flag('body', r, c, mountText(m));
          else if (ramObstructed(O, cell.id, r, c, w, h)) flag('body', r, c, SA.Config.text("vehicle_92097b2f55f0"));
          else ok.add(key(r, c));
        } else if (r + h > floor && !(isBiped && bipedWaist(v, r, c, w, h)) && !endArmorSide(v, cell.id, r, c)) {
          flag('body', r, c, isBiped ? (r + h > floor + 2 ? SA.Config.text("vehicle_0789672892e8") : SA.Config.text("vehicle_277b96ce365a")) : SA.Config.text("vehicle_b4682b465b5e"));
        } else if (!ok.has(key(r, c))) {
          const below = ring(r, c, w, h).filter(([rr]) => rr === r + h).map(([rr, cc]) => O[rr][cc]).filter(Boolean);
          flag('body', r, c, below.length && below.every(o => isRamCell(o.cell)) ? SA.Config.text("vehicle_c549eb415298") : SA.Config.text("vehicle_e1cb25bb5a9c"));
        }
      }
    // 旧车或分享码可能绕过 canPlace；按实际占格标记冲突双方，不能只检查被覆盖后的占格表。
    const sideGrid = grid(), sideConflicts = new Set();
    each(v, (cell, r, c, layer) => {
      if (layer !== 'side') return;
      const f = fp(cell.id);
      for (const [rr, cc] of box(r, c, f.w, f.h)) if (inGrid(rr, cc)) {
        if (sideGrid[rr][cc] != null) { sideConflicts.add(sideGrid[rr][cc]); sideConflicts.add(key(r, c)); }
        sideGrid[rr][cc] = key(r, c);
      }
    });
    const hb = helmBottom(v);
    for (let r = 0; r < K.ROWS; r++)
      for (let c = 0; c < K.COLS; c++) {
        const cell = v.side[r][c];
        if (!cell) continue;
        const { w, h } = fp(cell.id), host = sideHost(v, cell.id, r, c, O);
        // 旧车可能在新白名单生效前把装弹机挂在重武器上。正常入口会先迁出，直接读入的旧夹具忽略该失效件，避免它阻断整车出战。
        if (cell.id === 'autoloader' && !host) continue;
        const obstruction = workingSpace(O, cell.id, r, c, floor);
        if (obstruction) flag('side', r, c, obstruction);
        if (bipedOnly(cell.id, cell) && !isBiped) flag('side', r, c, KNIGHT_ONLY);
        if (sideConflicts.has(key(r, c))) flag('side', r, c, SA.Config.text("vehicle_3ef702ab6894"));
        if (armAboveHelm(v, cell.id, r, hb)) flag('side', r, c, '骑士手臂要装在机甲头盔下面（肩膀在胸口），不能盖住头盔或和头盔并排');
        if (M[cell.id].layer !== 'side') flag('side', r, c, '主体件不能放在侧挂层');
        const hullIssue = hullPlacementIssue(v, cell.id, r, c, cell);
        if (hullIssue) flag('side', r, c, hullIssue);
        if (!boxInRegion(v, r, c, w, h)) flag('side', r, c, LOCKED);
        else if (r + h > floor && !legMount(v, cell.id, r, c) && !(isBiped && bipedWaist(v, r, c, w, h)) && !knightHip(v, cell.id, r, h)) flag('side', r, c, SA.Config.text("vehicle_790b7c4b3a97"));
        else if (!host) flag('side', r, c, mountHint(cell.id, true) || '侧挂必须完整挂在同一块足够大的装甲上');
        else if (!(M[cell.id].knight ? knightHosts(v, cell.id, r, c, O).some(x => ok.has(key(x.r, x.c))) : ok.has(key(host.r, host.c)))) flag('side', r, c, SA.Config.text("vehicle_bc6fe015ba42"));
      }
    // 唯一 Boss 装备全车限装 1 件，防止旧档或导入蓝图绕过摆放校验出现多件同类唯一核心/武器。
    const seenUnique = new Set();
    each(v, (cell, r, c, layer) => {
      if (!M[cell.id]?.unique) return;
      if (seenUnique.has(cell.id)) flag(layer, r, c, uniqueDuplicateReason(cell.id));
      else seenUnique.add(cell.id);
    });
    return out;
  }

  // 旧加压舱原占 1×1；只搬这件，按离原锚点最近的合法位置尝试，其他模块和侧挂都不挪。
  // 找不到不会丢弃：完整 cell 留在 migrationStock，由存档层退回库存；重复读取 pv=2 的车不再迁移。
  function migratePressure(v, conflictsOnly = false) {
    if (!conflictsOnly && v.pv === PRESSURE_VER && !v.pressureMoves) return v;
    const cells = v.pressureMoves || [];
    delete v.pressureMoves;
    each(v, (cell, r, c, layer) => { if (layer === 'body' && cell.id === 'pressure_chamber') cells.push({ cell, r, c }); });
    for (const x of cells) if (inGrid(x.r, x.c) && v.body[x.r][x.c] === x.cell) v.body[x.r][x.c] = null;
    v.migrationStock = v.migrationStock || [];
    v.pv = PRESSURE_VER;
    for (const x of cells) {
      // 无版本的关卡 cells 也可能已经按 1×2 写好；合法且不冲突的锚点原样保留。
      const f = fp(x.cell.id);
      if (conflictsOnly && fits(x.r, x.c, f.w, f.h) && free(v, 'body', x.r, x.c, f.w, f.h)) { v.body[x.r][x.c] = x.cell; continue; }
      const before = new Set(issues(v).filter(i => !(i.layer === 'body' && i.r === x.r && i.c === x.c)).map(i => `${i.layer}:${i.r}:${i.c}`));
      const positions = [];
      for (let r = 0; r < K.ROWS; r++) for (let c = 0; c < K.COLS; c++) positions.push([r, c]);
      positions.sort((a, b) => Math.abs(a[0] - x.r) + Math.abs(a[1] - x.c) - Math.abs(b[0] - x.r) - Math.abs(b[1] - x.c) || Math.abs(a[0] - x.r) - Math.abs(b[0] - x.r) || a[0] - b[0] || a[1] - b[1]);
      let placed = false;
      for (const [r, c] of positions) {
        if (!canPlace(v, x.cell.id, r, c, x.cell).ok) continue;
        v.body[r][c] = x.cell;
        const newIssues = issues(v).some(i => !(i.layer === 'body' && i.r === r && i.c === c) && !before.has(`${i.layer}:${i.r}:${i.c}`));
        if (!newIssues) { placed = true; break; }
        v.body[r][c] = null;
      }
      if (!placed) v.migrationStock.push(x.cell);
    }
    if (!v.migrationStock.length) delete v.migrationStock;
    return v;
  }

  // 保留旧蓝图工具和载具报表的查询接口。每门失能炮都保留坐标，供战斗层重建 weapon.blocked。
  function blockedList(v) {
    const out = [];
    each(v, (cell, r, c, layer) => {
      if ((layer !== 'body' && facingOf(cell) > 0) || !alive(cell)) return;
      const blocked = fireBlocked(v, cell.id, r, c, cell);
      if (blocked) out.push({ id: cell.id, r, c, layer, reason: blocked.reason });
    });
    return out;
  }

  function sortWeaponGroupIds(weapons, weaponOrder) {
    if (weapons.some(w => groupKey(w.cell) !== w.cell.id)) {
      const groups = [...new Set(weapons.map(w => groupKey(w.cell)))];
      const order = Array.isArray(weaponOrder) ? weaponOrder : [];
      const rank = key => order.includes(key) ? order.indexOf(key) : 100;
      const mount = key => Math.min(...weapons.filter(w => groupKey(w.cell) === key).map(w => w.cell.mountOrder || 0));
      groups.sort((a, b) => rank(a) - rank(b) || mount(a) - mount(b)
        || (Number(/^group([1-3])/.exec(a)?.[1] || 4) - Number(/^group([1-3])/.exec(b)?.[1] || 4))
        || GROUP_ORDER.indexOf(groupModule(weapons, a)) - GROUP_ORDER.indexOf(groupModule(weapons, b))
        || Number(a.endsWith('_rear')) - Number(b.endsWith('_rear')));
      return groups;
    }
    const groups = GROUP_ORDER.filter(id => weapons.some(w => w.cell.id === id));
    if (groups.length <= 1) return groups;
    const hasExplicit = Array.isArray(weaponOrder) && weaponOrder.length > 0;
    const hasMount = weapons.some(w => w.cell.mountOrder);
    if (!hasExplicit && !hasMount) return groups;
    const first = new Map();
    for (const { cell } of weapons) {
      first.set(cell.id, Math.min(first.get(cell.id) ?? Infinity, cell.mountOrder || 0));
    }
    const rank = new Map();
    if (hasExplicit) weaponOrder.forEach((id, i) => { if (!rank.has(id)) rank.set(id, i); });
    groups.sort((a, b) => {
      if (hasExplicit) {
        const ra = rank.has(a) ? rank.get(a) : Infinity;
        const rb = rank.has(b) ? rank.get(b) : Infinity;
        if (ra !== rb) return ra - rb;
      }
      if (hasMount) {
        const fa = first.get(a) ?? 0, fb = first.get(b) ?? 0;
        if (fa !== fb) return fa - fb;
      }
      return GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b);
    });
    return groups;
  }

  // 返回车上当前所有远程武器组（严格与战斗底部武器栏 1..N 同序），供车间排序与默认首控武器设置使用。
  function weaponGroups(v) {
    if (!v) return [];
    const blocked = new Set(blockedList(v).map(x => `${x.layer}:${x.r},${x.c}`));
    const weapons = [];
    each(v, (cell, r, c, layer) => {
      if (!alive(cell) || !SA.isGun(cell.id)) return;
      weapons.push({ cell, r, c, layer, blocked: blocked.has(`${layer}:${r},${c}`) });
    });
    const ids = sortWeaponGroupIds(weapons, v.weaponOrder);
    return ids.map(id => {
      const cells = weapons.filter(w => groupKey(w.cell) === id);
      const rep = cells.reduce((best, cur) => (!best || (cur.cell.mt || 1) > (best.cell.mt || 1) ? cur : best), null);
      const blockedCount = cells.filter(w => w.blocked).length;
      return {
        id,
        moduleId: rep.cell.id, facing: facingOf(rep.cell), slot: rep.cell.group || null,
        autoDefend: cells.some(w => autoDefendOf(w.cell)),
        count: cells.length,
        blocked: blockedCount,
        allBlocked: blockedCount >= cells.length,
        mt: rep?.cell.mt || 1,
        look: rep?.cell.look || null,
        cells,
      };
    });
  }

  // 按玩家设定的顺序重排武器组：同步写入 v.weaponOrder 与每门炮的 cell.mountOrder，第一位即进战默认武器。
  function setWeaponOrder(v, order) {
    if (!v) return [];
    const cur = weaponGroups(v).map(g => g.id);
    const present = new Set(cur);
    const next = [];
    for (const id of Array.isArray(order) ? order : []) {
      if (present.has(id) && !next.includes(id)) next.push(id);
    }
    for (const id of cur) if (!next.includes(id)) next.push(id);
    if (next.length) v.weaponOrder = next;
    else delete v.weaponOrder;
    const rank = new Map(next.map((id, i) => [id, i + 1]));
    each(v, cell => {
      if (SA.isGun(cell.id) && rank.has(groupKey(cell))) cell.mountOrder = rank.get(groupKey(cell));
    });
    return next;
  }

  // 武器组只决定瞄准和自动开火归属；驾驶员先逐门装填，富余人员辅助同门时最多提速 50%。
  function crewPlan(weapons, drivers, selected, weaponOrder = null) {
    const groups = sortWeaponGroupIds(weapons, weaponOrder);
    // 同组最后一门可射炮被毁时，剩下的遮挡炮仍占原键位，扳机交给可用组。
    const usable = id => weapons.some(w => groupKey(w.cell) === id && !w.blocked);
    let sel = groups.includes(selected) ? selected : groups[0] || null;
    if (sel && !usable(sel)) sel = groups.find(usable) || sel;
    // 自动装弹机的既有组控沿用原行为；自动防卫则保留到逐炮筛选，不能把同组其他炮一并打开。
    const automatic = groups.filter(id => weapons.some(w => groupKey(w.cell) === id && w.autoloaded && !w.blocked));
    const crewGroups = groups.filter(id => id !== sel && usable(id)).slice(0, Math.max(0, drivers - 1));
    const autoGroups = [...new Set([...automatic, ...crewGroups])];
    const guardWeapons = weapons.filter(w => !w.blocked && autoDefendOf(w.cell));
    return { groups, selected: sel, autoGroups, automatic, crewGroups, guardWeapons, loaders: Math.max(0, drivers), assistRate: 0.5 };
  }

  // 超额需求按锅炉实际供给计算。供能充足不封顶加速器，超出一半时停车、装填降至 5%。
  // 锅炉全部停机时连最低装填也不能维持。车间和战斗共用这条曲线。
  function powerFactors(demand, supply) {
    if (supply <= 0) return { speed: 0, reload: 0 };
    if (demand <= supply) return { speed: Infinity, reload: 1 };
    const remaining = Math.max(0, 1 - 2 * (demand / supply - 1));
    return { speed: remaining, reload: 0.05 + 0.95 * remaining };
  }

  // 只在展开热量提示时计算单组持续射击，其他组停火，全部装填手可辅助本组。
  function groupHeat(s) {
    return Object.entries(s.groupRates || {}).map(([id, { rate, count }]) => {
      const loaders = Math.min(count, s.drivers) + 0.5 * Math.min(count, Math.max(0, s.drivers - count));
      const kw = rate * s.power * loaders / count;
      return { id, time: overheatTime(kw, s.cool, s.water, s.dryCool, s.waterSave, s.heatCapacity,
        Math.min(s.supply, s.demand), s.boilerHeat) };
    });
  }
  function overheatTime(weaponKw, coolRate, water, dryCool, waterSave, capacity, shaftKw, heatKw, thermalInput = {}) {
    thermalCounters.cpuForecastCalls++;
    let heat = 0;
    for (let t = 0; t < 300; t += 0.5) {
      const next = SA.Phys.thermalStep(heat, water, 0.5, { ...thermalInput, shaftKw, heatKw, weaponKw, cool: coolRate, dryCool, waterSave, capacity });
      heat = next.heat; water = next.water;
      if (heat >= (120 - 20) * capacity) return t + 0.5;
    }
    return Infinity;
  }

  // 仅在进化器显式安装认证结果时复用；键包含全部热输入和规则实现，普通游戏仍走精确热循环。
  const thermalRuleVersion = [SA.Phys.thermalStep, SA.Phys.temp, SA.coolRate,
    SA.Phys.waterCoolingPower, SA.Phys.waterCoolingEfficiency,
    SA.K.IDLE_HEAT, SA.K.DISSIPATE, SA.K.COOL_FULL,
    SA.K.WATER_FLOW, SA.K.WATER_HEAT_PER_L, SA.K.WATER_SOFT_LIMIT].map(String).join('|');
  // 双层键把完整规则源码只存一次，单项键保留所有热输入的原始数值。
  const thermalPredictions = new Map([[thermalRuleVersion, new Map()]]);
  const thermalCache = thermalPredictions.get(thermalRuleVersion);
  const THERMAL_CACHE_LIMIT = 8192;
  function readThermalCache(key) {
    const found = thermalCache.get(key);
    if (found) { thermalCache.delete(key); thermalCache.set(key, found); }
    return found;
  }
  function writeThermalCache(key, value) {
    thermalCache.delete(key);
    thermalCache.set(key, value);
    if (thermalCache.size > THERMAL_CACHE_LIMIT) thermalCache.delete(thermalCache.keys().next().value);
  }
  const thermalCounters = { cpuForecastCalls: 0, cacheHits: 0, gpuCacheHits: 0, cpuCacheHits: 0 };
  function thermalSummary() { return { ...thermalCounters, cacheEntries: thermalCache.size }; }
  function thermalKey(input) {
    const values = Object.values(input);
    return values.every(Number.isFinite) ? JSON.stringify(values) : null;
  }
  function installThermalPredictions(entries) {
    for (const entry of entries) {
      if (!entry || !Number.isInteger(entry.steps) || entry.steps < 0 || entry.steps > 600) continue;
      const key = thermalKey(entry.input);
      if (!key) continue;
      writeThermalCache(key, { time: entry.steps ? entry.steps * 0.5 : Infinity,
        source: entry.source === 'gpu' ? 'gpu' : 'cpu' });
    }
  }
  function thermalPrediction(input) {
    const key = thermalKey(input), found = key ? readThermalCache(key) : null;
    return found ? { input, steps: Number.isFinite(found.time) ? Math.round(found.time * 2) : 0, source: found.source } : null;
  }
  function clearThermalPredictions() { thermalCache.clear(); }

  function stats(v, options = null) {
    normalizeHull(v);
    const hull = hullOf(v);
    const s = {
      aimShrink: K.AIM_SHRINK, aimSpeed: K.AIM_SPEED,   // 瞄准：基础值 + 瞄准类部件加成
      demand: 0, equip: 0, drive: 0, weight: 0, loadKg: 0, load: 0, supply: 0, hp: 0, maxHp: 0, cockpits: 0, chassis: 0, boilers: 0, tanks: 0,
      water: 0, cool: 0, dryCool: 0, waterSave: 1, store: 0, dps: 0, weapons: 0, drivers: 0, heatRate: 0, heatMul: 1, evade: 0, acc: 0, broken: 0, damaged: 0,
      value: 0, count: 0, height: 0, byId: {}, speed: 0, rams: 0, accel: 0, brake: 0, sway: 0, salvoDps: 0, splashDps: 0, heatDps: 0, tether: 0,
      center: 0, d: 0, balance: '无底盘', balanceState: '无底盘', balanceTolerance: 0, comHeight: 0, topHeavy: false, hip: '正常', legs: '正常',
    };
    s.hullId = hull?.id || null;
    s.hull = hull || null;
    s.hullLoad = hull?.loadKg ?? null;
    s.hullFree = hullFree(hull);
    const parts = bipedParts(v);
    s.bipedClass = parts.bipedClass;
    s.speedBoost = parts.kind ? K.BIPED_SPEED_BOOST : K.SPEED_BOOST;
    let aimShrinkBonus = 0, aimSpeedBonus = 0, massX = 0, massY = 0, mass = 0, legacyLoad = 0;
    let chassisCenter = K.COLS / 2, chassisMt = 1, chassisCell = null;
    each(v, (cell, r, c) => {
      const m = SA.modForVehicle(cell, v);
      s.value += SA.cellValue(cell); s.count++;
      s.byId[cell.id] = (s.byId[cell.id] || 0) + (cell.hp > 0 ? 1 : 0);
      if (M[cell.id].layer === 'chassis' && !chassisCell) { chassisCell = cell; chassisCenter = c + fp(cell.id).w / 2; chassisMt = cell.mt || 1; }
      if (cell.hp <= 0) { s.broken++; return; }
      if (cell.hp < maxHp(cell)) s.damaged++;
      s.height = Math.max(s.height, Math.ceil((K.ROWS - r) / 2));   // 按大格算层数
      s.hp += cell.max ? cell.hp : cell.hp * maxHp(cell, v) / maxHp(cell); s.maxHp += maxHp(cell, v);
      s.equip += m.power || 0;
      aimShrinkBonus = Math.max(aimShrinkBonus, m.aimShrink || 0);
      aimSpeedBonus = Math.max(aimSpeedBonus, m.aimSpeed || 0);
      s.weight += SA.weightOf(cell);
      const f = fp(cell.id), weight = SA.weightOf(cell), cx = c + f.w / 2, cy = r + f.h / 2;
      if (!m.legPart) s.loadKg += weight;
      // 腿件只豁免承重额度；真实质量仍参与整车重心、牵引和惯性。
      massX += weight * cx; massY += weight * cy; mass += weight;
      s.supply += m.supply || 0;
      s.heatMul = Math.min(s.heatMul, m.heatMul || 1);
      s.store += m.store || 0;
      s.dryCool += m.dryCool || 0;
      if (m.waterSave) s.waterSave = Math.max(K.WATER_SAVE_MIN, s.waterSave * m.waterSave);
      // 腿部承重由单件属性计算强化，速度代价仅在底盘汇总时应用一次。
      if (m.layer === 'chassis') { s.chassis++; s.evade += m.evade || 0; s.acc += m.acc || 0; s.speed += m.speed * SA.refitSpeed(cell); s.accel += m.accel; s.brake += m.brake; s.sway += m.sway; }
      // 兼容旧车体时沿用原底盘承重。新车体不读取此额度，但要保留材料与专属底盘的旧数值。
      if (m.layer === 'chassis') legacyLoad += m.load || 0;
      if (m.ram) s.rams++;
      if (SA.isCockpit(cell.id)) { s.cockpits++; s.drivers += SA.driversOf(cell.id); }
      if (m.supply) { s.boilers++; s.heatRate += m.heatRate; }
      if (m.water || m.cool) { if (m.cat === 'cooling') s.tanks++; s.water += m.water || 0; s.cool += m.cool || 0; }
    });
    s.center = mass ? massX / mass : chassisCenter;
    // 先汇总车体/底盘流派加成，再统一通过 hullLoadInfo 计算「黄铜车体基准 × 底盘材质倍率 × 技能升级」动态有效承重。
    const bb = buildBonuses(v);
    s.buildBonuses = bb;
    const loadInfo = hullLoadInfo(v, { hull, buildBonuses: bb, includeSkills: options?.includeSkills });
    s.loadInfo = loadInfo;
    s.load = loadInfo.free ? 0 : loadInfo.loadKg;
    s.hullLoad = loadInfo.baseKg;
    // 重心偏移 d 和重心高度都按大格算（true-biped.md §2 的阈值是「格」）；双足从胯层中线量起
    s.d = (s.center - chassisCenter) / 2;
    const hipY = chassisCell && chassisCell.id === 'biped' ? chassisRow('biped') + 1 : CH + 0.5;
    const comY = mass ? massY / mass : hipY;
    s.comHeight = Math.max(0, (hipY - comY) / 2);
    // 实体辅助模块（观察镜 / 装弹机 / 陀螺仪 / 测距仪）
    const cells = [];
    each(v, (cell) => cells.push(cell));
    const ax = s.aux = SA.auxEffect(cells);
    s.aimShrink = Math.min(K.AIM_SHRINK_MAX, K.AIM_SHRINK + Math.max(aimShrinkBonus, ax.aimShrink));
    s.aimSpeed = K.AIM_SPEED + Math.max(aimSpeedBonus, ax.aimSpeed);
    if (s.chassis) for (const k of ['evade', 'acc', 'speed', 'accel', 'brake', 'sway']) s[k] /= s.chassis;
    s.sway *= ax.sway;
    s.speed *= parts.speedBoost;
    // 车体架构与专属四足变体加成同步反映到车间纸面数据（极速、稳度、动力、散热、耐久、输出）；
    // 同时保留纯基础耐久/火力基线供 s.rating 评分使用，确保既有 AI 锦标赛与关卡评分排序零回归。
    const baseHpForRating = s.hp, baseEvadeForRating = s.evade, baseDryCoolForRating = s.dryCool;
    if (bb.speedMul) s.speed = Math.max(10, s.speed * (1 + bb.speedMul));
    if (bb.accelMul) { s.accel *= (1 + bb.accelMul); s.brake *= (1 + bb.accelMul); }
    if (bb.swayCut) s.sway *= Math.max(0.25, 1 - bb.swayCut);
    if (bb.evadeAdd) s.evade = Math.min(0.6, s.evade + bb.evadeAdd);
    if (bb.steamSupply) s.supply *= (1 + bb.steamSupply);
    if (bb.coolRate) { s.cool *= (1 + bb.coolRate); s.dryCool *= (1 + bb.coolRate); }
    if (bb.aimRate) s.aimSpeed *= (1 + bb.aimRate);
    s.coalUseMul = Math.max(0.5, 1 + (bb.coalUse || 0));
    s.waterUseMul = Math.max(0.5, 1 + (bb.waterUse || 0));
    if (bb.allHp || bb.armorHp || bb.coreHp || bb.chassisHp) {
      let adjMaxHp = 0, adjHp = 0;
      each(v, (cell) => {
        if (cell.hp <= 0) return;
        let hpB = bb.allHp || 0;
        if (BUILD_ARMOR_IDS.has(cell.id)) hpB += bb.armorHp || 0;
        else hpB += bb.coreHp || 0;
        if (M[cell.id]?.layer === 'chassis') hpB += bb.chassisHp || 0;
        const mhp = maxHp(cell, v) * (1 + hpB);
        adjMaxHp += mhp;
        adjHp += (cell.max ? cell.hp : cell.hp * maxHp(cell, v) / maxHp(cell)) * (1 + hpB);
      });
      s.maxHp = Math.round(adjMaxHp);
      s.hp = Math.round(adjHp);
    }
    // 动力：设备耗能 + 行驶耗能（按车重）；锅炉供给不够时，装填和车速一起按比例下降
    s.dryWeight = s.weight;
    s.loadKg += s.water;
    s.weight += s.water; // 满水纸面重量；战斗帧中使用实时剩余水量。
    s.drive = SA.Phys.driveKw(s.weight, s.speed);
    s.demand = Math.round((s.equip + s.drive) * 10) / 10;
    s.blocked = blockedList(v);
    // 保留设备优先和载重限制，超额供能的车速上限只取更低的那一项。
    const power = powerFactors(s.demand, s.supply);
    s.speedMul = Math.min(power.speed, s.drive ? Math.min(s.speedBoost, Math.max(0, s.supply - s.equip) / s.drive) : 1);
    s.loadSpeedFactor = s.hullFree ? 1 : SA.Phys.loadSpeedFactor(s.loadKg, s.load);
    s.armorSpeedFactor = armorSpeedFactor(v);
    s.topSpeed = s.speed * s.speedMul * s.armorSpeedFactor * s.loadSpeedFactor;
    s.power = power.reload;
    const util = s.supply ? Math.min(1, s.demand / s.supply) : 0;
    const weapons = [];
    each(v, (cell, r, c, layer) => {
      if (!alive(cell) || !SA.isGun(cell.id)) return;
      if (!s.blocked.some(b => b.layer === layer && b.r === r && b.c === c)) weapons.push({ cell, r, c, layer });
    });
    // 同型炮共享瞄点，前后排都计入可用火力。驾驶员数量决定同时操控的组数。
    const crew = crewPlan(weapons, s.drivers, null, v.weaponOrder);
    s.gunGroups = crew.groups.length;
    s.crewedGroups = new Set([...(crew.automatic || []), ...(crew.selected ? [crew.selected] : [])]).size;
    // 纸面持续产出与战斗共用逐门并行、富余人员辅助的口径；单门装填速率最多 1.5 倍。
    const crewRate = weapons.length ? (Math.min(crew.loaders, weapons.length)
      + crew.assistRate * Math.min(Math.max(0, crew.loaders - weapons.length), weapons.length)) / weapons.length : 0;
    let weaponHeat = 0;
    let baseDps = 0, baseSalvoDps = 0, baseSplashDps = 0;
    s.groupRates = {};
    each(v, (cell, r, c, layer) => {
      const m = SA.modForVehicle(cell, v);
      if (!alive(cell) || !SA.isWeapon(cell.id)) return;
      s.weapons++;
      // 近战不占射击装填组，纸面伤害沿用独立活塞冷却，避免不存在 reload 的除法。
      if (m.punch) { const pd = m.punch / m.punchCd * s.power; s.dps += pd; baseDps += pd; weaponHeat += (m.heat || 0) / m.punchCd * s.power; return; }
      if (s.blocked.some(b => b.layer === layer && b.r === r && b.c === c)) return;
      // 与战斗共用辅助件汇总倍率，纸面输出不再重复应用装弹、散布和晃动收益。
      let bDmg = 1 + (bb.allDmg || 0);
      if (BUILD_DIRECT_IDS.has(cell.id) && bb.directDmg) bDmg *= (1 + bb.directDmg);
      if (BUILD_HEAVY_IDS.has(cell.id) && bb.heavyDmg) bDmg *= (1 + bb.heavyDmg);
      if (BUILD_RAPID_IDS.has(cell.id) && bb.rapidDmg) bDmg *= (1 + bb.rapidDmg);
      if (BUILD_INDIRECT_IDS.has(cell.id) && bb.indirectDmg) bDmg *= (1 + bb.indirectDmg);
      if (BUILD_SPECIAL_IDS.has(cell.id) && bb.specialDmg) bDmg *= (1 + bb.specialDmg);
      const bRel = 1 + (bb.reloadMul || 0);
      const bSpr = Math.max(0.4, 1 - (bb.spreadCut || 0));
      const baseReload = m.reload * weaponReloadMul(v, r, c, layer) + (m.chargeTime || 0);
      const reload = (m.reload * weaponReloadMul(v, r, c, layer) / bRel) + (m.chargeTime || 0);
      const salvo = m.pellets || m.salvo || 1;
      const baseShotDps = m.dmgPerSec ? m.dmgPerSec * salvo : m.dmg * salvo / baseReload;
      const shotDps = (m.dmgPerSec ? m.dmgPerSec * salvo : m.dmg * salvo / reload) * bDmg;
      const ownHeatRate = m.heatPerSec ? m.heat * m.reload / reload : m.heat / reload;
      const group = s.groupRates[cell.id] ||= { rate: 0, count: 0 };
      group.rate += ownHeatRate;
      group.count++;
      const splash = m.splash ? (m.splash.k * Math.PI * m.splash.r * m.splash.r / (K.CELL * K.CELL)) : 0;
      baseDps += (baseShotDps * Math.max(0.4, 0.95 - (m.spread || 0) * ax.spread * 0.03 + s.acc)) * s.power * crewRate;
      baseSalvoDps += baseShotDps * s.power * crewRate;
      baseSplashDps += baseShotDps * splash * 0.08 * s.power * crewRate;
      s.dps += (shotDps * Math.max(0.4, 0.95 - (m.spread || 0) * ax.spread * bSpr * 0.03 + s.acc)) * s.power * crewRate;
      s.salvoDps += shotDps * s.power * crewRate;
      s.splashDps += shotDps * splash * 0.08 * s.power * crewRate;
      s.heatDps += ownHeatRate * s.power * crewRate;
      s.tether += m.tether ? 12 : 0;
      weaponHeat += ownHeatRate * s.power * crewRate;
    });
    s.heatCapacity = SA.Phys.heatCapacity(s.dryWeight);
    s.heatMax = SA.Phys.heatMax(s.dryWeight);
    s.boilerHeat = s.heatRate * s.heatMul * Math.max(0.3, util);
    s.heatGen = s.boilerHeat + weaponHeat;
    const effWaterSave = s.waterSave * (s.waterUseMul || 1);
    const thermalInput = { water: s.water, shaftKw: Math.min(s.supply, s.demand), heatKw: s.boilerHeat,
      weaponKw: weaponHeat, cool: s.cool, dryCool: s.dryCool, waterSave: effWaterSave,
      capacity: s.heatCapacity, idleHeat: SA.K.IDLE_HEAT, dissipate: SA.K.DISSIPATE, coolFull: SA.K.COOL_FULL,
      // 固定字段顺序同时构成缓存键；热调参数变更后不复用上一组流量的预测。
      waterFlow: SA.K.WATER_FLOW, waterHeatPerL: SA.K.WATER_HEAT_PER_L, waterSoftLimit: SA.K.WATER_SOFT_LIMIT };
    if (options?.captureThermalInput) options.captureThermalInput(thermalInput);
    // 构筑筛选只读机械字段时延迟求热：不生成伪造的过热时间或综合评分。
    if (!options?.deferHeat) {
      const key = thermalKey(thermalInput), predicted = key ? readThermalCache(key) : null;
      if (predicted) {
        thermalCounters.cacheHits++;
        thermalCounters[predicted.source === 'gpu' ? 'gpuCacheHits' : 'cpuCacheHits']++;
      }
      s.overheat = predicted ? predicted.time :
        overheatTime(weaponHeat, s.cool, s.water, s.dryCool, effWaterSave, s.heatCapacity, thermalInput.shaftKw, s.boilerHeat, thermalInput);
      if (!predicted && key) writeThermalCache(key, { time: s.overheat, source: 'cpu' });
      s.rating = Math.round(baseHpForRating / 12 + baseDps * 5 + baseSalvoDps * 0.8 + baseSplashDps + s.heatDps / 25 + s.tether + s.store * 0.014 + baseDryCoolForRating * 0.16 + (1 - s.waterSave) * 120 + baseEvadeForRating * 60 + s.rams * 15 + Math.min(s.overheat, 120) / 4);
      // 商业赛筛选要用完整火力和热预测评分，无需为未选中的候选逐车生成装配问题和警告。
      if (options?.ratingOnly) return s;
    }

    s.problems = [];
    if (!s.chassis) s.problems.push(SA.Config.text("vehicle_a3a9bdd8de8e"));
    if (!s.cockpits) s.problems.push(SA.Config.text("vehicle_7abfbf6b281e"));
    if (!s.boilers) s.problems.push(SA.Config.text("vehicle_fdab84d99c43"));
    // 车体最低编制下限（防大车体摆 1 格小车逃课）：仅对正式绑定车体的玩家车辆生效，旧档/自由蓝图/敌方关卡车不误伤。
    const minCheck = (!v.hullLegacy && !v.isEnemy && !options?.ignoreHullMin && !s.hullFree)
      ? hullMinimumStatus(v, hull)
      : { req: hullMinimums(hull), counts: null, items: [], ok: true };
    s.hullMin = minCheck.req;
    s.hullMinIssues = minCheck.items;
    if (minCheck.items.length) s.problems.push(...minCheck.items);
    // 出战先按原始载重判定，正差额最少显示 0.1 kg，避免两端同为 12.6 t 或舍入为零。
    s.overloadKg = s.chassis && !s.hullFree && s.loadKg > s.load ? Math.max(0.1, +(s.loadKg - s.load).toFixed(1)) : 0;
    if (s.overloadKg) s.problems.push(SA.Config.text("vehicle_4fe380eb9d59", SA.loadMass(s.overloadKg), SA.tons(s.load)));
    s.issues = issues(v);
    const directReason = SA.Config.text('vehicle_armory_direct_front');
    const indirectReason = SA.Config.text('vehicle_armory_indirect_front');
    const structuralIssues = s.issues.filter(issue => issue.reason !== directReason && issue.reason !== indirectReason);
    if (structuralIssues.length) s.problems.push(SA.Config.text("vehicle_ed6884f4d489", `${structuralIssues.length}`));
    // 履带是一个整体：有一段被毁就整条掉链，修好之前开不动
    const deadTracks = v.body[CH].filter(cell => cell && cell.id === 'track' && cell.hp <= 0).length;
    s.thrown = deadTracks > 0;
    if (s.thrown) s.problems.push(SA.Config.text("vehicle_68c64e650c10"));
    s.warnings = [];
    if (chassisCell && chassisCell.id === 'biped') {
      const rule = M.biped.balance || { steady: 0.25, limit: 0.6, topHeavy: 1.8, toleranceByMt: [] };
      s.balanceTolerance = rule.toleranceByMt[chassisMt - 1] || rule.limit;
      s.balance = Math.abs(s.d) <= rule.steady ? '平衡' : (Math.abs(s.d) <= s.balanceTolerance ? (s.d > 0 ? SA.Config.text("vehicle_252ba89c1ba5") : SA.Config.text("vehicle_ecc051faaf16")) : '失衡');
      s.balanceState = s.balance;
      s.topHeavy = s.comHeight > rule.topHeavy;
      const zones = chassisCell.bipedZones;
      s.hip = zones ? (zones.hip > 0 ? '正常' : SA.Config.text("vehicle_b0272ae322c9")) : (chassisCell.hp > 0 ? '正常' : SA.Config.text("vehicle_b0272ae322c9"));
      s.legs = zones ? (zones.leg > 0 ? '正常' : SA.Config.text("vehicle_b0272ae322c9")) : (chassisCell.hp > 0 ? '正常' : SA.Config.text("vehicle_b0272ae322c9"));
      if (s.balance === '失衡') s.problems.push(SA.Config.text("vehicle_cec73c2faa72"));
      if (s.topHeavy) s.warnings.push(SA.Config.text("vehicle_03c3bbe5dda8"));
    }
    if (s.demand > s.supply && s.boilers) s.warnings.push(SA.Config.text("vehicle_5be9817aa75b", `${Math.round(s.power * 100)}`));
    // 铲斗冲撞、倒车布雷和平衡双足的踢击都不占炮组。只在能开动的车上计作攻击手段，不虚增射击输出。
    const driveAttack = !s.thrown && s.topSpeed > 0 && (s.rams || s.byId.mine_layer ||
      (s.byId.biped && s.balance === '平衡' && s.legs === '正常'));
    if (!s.weapons && !driveAttack) s.warnings.push(SA.Config.text("vehicle_36768053c9a3"));
    // 满火力时长只在热量条的详情中显示，不在车间和出战页重复报警。
    const brokenOther = s.broken - deadTracks;
    if (brokenOther > 0) s.warnings.push(SA.Config.text("vehicle_a34380ad5380", `${brokenOther}`));
    if (s.blocked.length) s.warnings.push(SA.Config.text('vehicle_7ff3b573c8ca', `${s.blocked.length}`));
    s.canDeploy = s.problems.length === 0;
    return s;
  }

  const clone = (v) => JSON.parse(JSON.stringify(v));

  // 参战副本：剔除损毁模块；hpMul 用于赛季强化
  function battleCopy(v, hpMul = 1, fullHp = false) {
    const b = create(v.name, hullOf(v)?.id || DEFAULT_HULL);
    // 旧关卡车与旧蓝图继续走兼容车体规则。新建或切换到明确车体的车辆保持严格约束。
    if (v.hullLegacy) b.hullLegacy = true;
    if (v.isEnemy) b.isEnemy = true;
    if (Array.isArray(v.weaponOrder) && v.weaponOrder.length) b.weaponOrder = v.weaponOrder.slice();
    each(v, (cell, r, c, layer) => {
      if (cell.hp <= 0) return;
      // 极小的正倍率仍保留至少一点最大耐久，避免 max=0 被当成缺省值回退。
      const max = Math.max(1, Math.round(maxHp(cell, v) * hpMul));
      // 盾按精确耐久比例生成，避免基础半点耐久在每轮四舍五入后逐次回血。
      const hp = M[cell.id].knight === 'shield' && bipedOf(v)
        ? cell.hp / maxHp(cell) * max : Math.round(cell.hp * maxHp(cell, v) / maxHp(cell) * hpMul);
      b[layer][r][c] = { id: cell.id, mt: cell.mt || 1, lv: cell.lv || 0, hp: fullHp ? max : Math.min(max, hp), max };
      if (cell.mountOrder) b[layer][r][c].mountOrder = cell.mountOrder;
      Object.assign(b[layer][r][c], fireControl(cell));
      if (cell.refit) b[layer][r][c].refit = cell.refit;
      if (cell.armorTrait) b[layer][r][c].armorTrait = cell.armorTrait;
      if (cell.chassisVariant) b[layer][r][c].chassisVariant = cell.chassisVariant;
      if (cell.look) b[layer][r][c].look = cell.look;
      if (cell.unique) b[layer][r][c].unique = cell.unique;
    });
    return b;
  }

  // 布局（本地蓝图用）：原样记录每个模块的锚点，悬空的也保留。g: 2 = 子格坐标（没有 g 的旧蓝图是大格坐标，读的时候 ×2）
  function layout(v) {
    const b = [], s = [];
    each(v, (cell, r, c, layer) => {
      const variant = { ...(cell.look ? { look: cell.look } : {}), ...(cell.unique ? { unique: cell.unique } : {}), ...(cell.armorTrait ? { armorTrait: cell.armorTrait } : {}), ...(cell.chassisVariant ? { chassisVariant: cell.chassisVariant } : {}), ...fireControl(cell, true) };
      (layer === 'body' ? b : s).push(Object.keys(variant).length ? [r, c, cell.id, variant] : [r, c, cell.id]);
    });
    const wo = weaponGroups(v).map(g => g.id);
    return { b, s, g: 2, a: ARMOR_VER, pv: PRESSURE_VER,
      ...(v.hullLegacy ? {} : { hullId: hullOf(v)?.id || DEFAULT_HULL }),
      ...(wo.length > 1 && (Array.isArray(v.weaponOrder) || weaponsHaveMountOrder(v)) ? { wo } : {}),
      ms: v.migrationStock || [] };
  }
  function weaponsHaveMountOrder(v) {
    let found = false;
    each(v, cell => { if (SA.isGun(cell.id) && cell.mountOrder) found = true; });
    return found;
  }
  // 迁移退库也是外部蓝图的一部分：未知模块或非法数值不能进入后续补购规划。
  function validStockCell(cell) {
    const valid = !!cell && typeof cell === 'object' && !Array.isArray(cell)
      && typeof cell.id === 'string' && Object.hasOwn(M, SA.liveId(cell.id))
      && (cell.mt == null || (Number.isInteger(cell.mt) && cell.mt >= 1 && cell.mt <= SA.MAT_MAX))
      && (cell.lv == null || (Number.isInteger(cell.lv) && cell.lv >= 0 && cell.lv <= K.UP_MAX))
      && (cell.refit == null || (Number.isInteger(cell.refit) && cell.refit >= 0 && cell.refit <= K.UP_MAX && (!cell.refit || !!SA.refitKind(SA.liveId(cell.id)))))
      && (cell.armorTrait == null || (cell.id === 'armor_heavy' && ['slope', 'buffer', 'insulation'].includes(cell.armorTrait)))
      && Number.isFinite(cell.hp) && cell.hp >= 0
      && (cell.max == null || (Number.isFinite(cell.max) && cell.max > 0));
    if (!valid) return false;
    // max 只允许记录规范耐久，不能由分享码放大。先验原材料，再沿用旧件比例迁移。
    const id = Object.hasOwn(M, cell.id) ? cell.id : SA.liveId(cell.id);
    const max = Math.round(SA.mod({ id, mt: cell.mt || 1, refit: cell.refit || 0 }).hp * (1 + SA.upHp(id) * (cell.lv || 0)));
    return cell.hp <= max && (cell.max == null || cell.max === max);
  }
  // 只验证数据结构，不拿当前摆放规则拒绝旧码或车间自由摆放；尺寸迁移仍走原来的流程。
  // indexed 表示分享码使用 MODULE_ORDER 的索引，本地蓝图则直接记录模块 id。
  function validLayout(L, indexed = false) {
    if (!L || typeof L !== 'object' || Array.isArray(L)) return false;
    const k = L.g === 2 ? 1 : 2;
    for (const [layer, list] of [['body', L.b ?? []], ['side', L.s ?? []]]) {
      if (!Array.isArray(list) || list.length > K.ROWS * K.COLS) return false;
      const anchors = new Set();
      for (const item of list) {
        if (!Array.isArray(item) || item.length < 3 || item.length > 4) return false;
        const [r, c, key, variant] = item;
        const id = indexed ? (Number.isInteger(key) && SA.MODULE_ORDER[key]) : key;
        if (typeof id !== 'string' || !Object.hasOwn(M, SA.liveId(id))
          || !Number.isInteger(r) || !Number.isInteger(c) || !inGrid(r * k, c * k)
          || (layerOf(SA.liveId(id)) !== layer && !(layer === 'body' && MOVED_TO_SIDE.has(SA.liveId(id)))) || anchors.has(`${r},${c}`)) return false;
        if (variant != null && (typeof variant !== 'object' || Array.isArray(variant)
          || (variant.look != null && typeof variant.look !== 'string')
          || (variant.unique != null && typeof variant.unique !== 'string')
          || (variant.armorTrait != null && (id !== 'armor_heavy' || !['slope', 'buffer', 'insulation'].includes(variant.armorTrait)))
          || (variant.chassisVariant != null && typeof variant.chassisVariant !== 'string')
          || (variant.f != null && variant.f !== -1 && variant.f !== 1)
          || (variant.group != null && (!Number.isInteger(variant.group) || variant.group < 1 || variant.group > 3))
          || (variant.autoDefend != null && typeof variant.autoDefend !== 'boolean')
          || ((variant.f != null || variant.group != null || variant.autoDefend != null) && !SA.isGun(SA.liveId(id))))) return false;
        anchors.add(`${r},${c}`);
      }
    }
    if (L.wo != null) {
      if (!Array.isArray(L.wo) || L.wo.length > GROUP_ORDER.length * 2 + 6) return false;
      for (const item of L.wo) {
        const id = indexed && typeof item !== 'string' ? (Number.isInteger(item) && SA.MODULE_ORDER[item]) : item;
        if (typeof id !== 'string' || !(validGroupKey(id) || (Object.hasOwn(M, SA.liveId(id)) && SA.isGun(SA.liveId(id))))) return false;
      }
    }
    return L.ms == null || (Array.isArray(L.ms) && L.ms.length <= K.ROWS * K.COLS && L.ms.every(validStockCell));
  }
  function fromLayout(name, L) {
    const hullId = HULLS[L.hullId] ? L.hullId : undefined;
    const v = create(name, hullId), k = L.g === 2 ? 1 : 2;
    v.migrationStock = (Array.isArray(L.ms) ? L.ms : []).filter(validStockCell).map(cell => SA.fixCell(JSON.parse(JSON.stringify(cell))));
    for (const [layer, list] of [['body', L.b || []], ['side', L.s || []]])
      for (const [r, c, id, variant] of list)
        if (M[id] && inGrid(r * k, c * k) && (layerOf(SA.liveId(id)) === layer || (layer === 'body' && MOVED_TO_SIDE.has(SA.liveId(id))))) {
          const cell = SA.newCell(id);
          if (variant) {
            applyFireControl(cell, variant);
            if (variant.look) cell.look = variant.look;
            if (variant.unique) cell.unique = variant.unique;
            if (variant.armorTrait) cell.armorTrait = variant.armorTrait;
            if (variant.chassisVariant) cell.chassisVariant = variant.chassisVariant;
          }
          v[layer][r * k][c * k] = SA.fixCell(cell);
        }
    v.pv = L.pv;
    // 兼容曾经保存的污染蓝图：保留正常构筑，只过滤无法规划的迁移退库项。
    // 蓝图来自玩家或外部分享。失效装弹机保留到迁移库存，交给车间的库存归并流程处理。
    if (hullId) v.hullId = hullId;
    const out = migratePressure(normalizeAutoloaders(migrateSide(normalizeHull(normalizeChassis(L.a === ARMOR_VER ? v : widenArmor(v)))), true));
    if (Array.isArray(L.wo) && L.wo.length) setWeaponOrder(out, L.wo.map(id => validGroupKey(id) ? id : SA.liveId(id)));
    return out;
  }
  // 完整模块清单 [层(0 主体 / 1 侧挂), 行, 列, id, 材料, 改装等级] → 载具（进化报告用；分享码不记材料和改装）
  function fromCells(name, cells, keepInvalid = false) {
    const v = create(name);
    for (const [l, r, c, id, mt, lv, variant] of cells || []) {
      const live = SA.liveId(id);
      if (!M[live] || !inGrid(r, c)) continue;
      const cell = SA.newCell(live, mt || 1);
      // 进化报告的实例变体保留独立改造等级；分享码仍沿用不记录材料和强化的既有协议。
      if (variant?.refit) { cell.refit = variant.refit; SA.fixCell(cell); cell.hp = maxHp(cell); }
      if (variant?.armorTrait) { cell.armorTrait = variant.armorTrait; SA.fixCell(cell); cell.hp = maxHp(cell); }
      if (lv) { cell.lv = lv; cell.hp = maxHp(cell); }
      if (variant) { applyFireControl(cell, variant); if (variant.look) cell.look = variant.look; if (variant.unique) cell.unique = variant.unique; if (variant.armorTrait) cell.armorTrait = variant.armorTrait; if (variant.chassisVariant) cell.chassisVariant = variant.chassisVariant; }
      v[l ? 'side' : 'body'][r][c] = SA.fixCell(cell);
    }
    v.hullId = inferHullId(v, name);
    v.hullLegacy = true;
    return migratePressure(normalizeAutoloaders(migrateSide(normalizeHull(normalizeChassis(v))), keepInvalid), true);
  }
  // 友谊赛和试驾都只操作副本。保留车间里的改造、缺损和材料，连已报废件也只在副本中临时复原。
  function repairedCopy(v) {
    const full = clone(v);
    each(full, cell => { cell.hp = maxHp(cell); });
    return full;
  }
  // 每次选择时重建奇观车，试驾调材与战损不会写回车谱或下次出战。
  function showpiece(spec) {
    const v = fromCells(SA.Config.text('rig_' + spec.id), spec.b.map(part => [0, ...part, spec.mt]));
    return assignHull(v, spec.hullId || (spec.id ? 'rig:' + spec.id : null));
  }
  // 布局需要的模块数量 { id: n }
  function countIds(v) {
    const n = {};
    each(v, (cell) => { n[cell.id] = (n[cell.id] || 0) + 1; });
    return n;
  }

  // 分享码：SA2.<base64>（子格坐标）；旧的 SA1 码是大格坐标，照样能读
  function encode(v) {
    const b = [], s = [];
    each(v, (cell, r, c, layer) => {
      const variant = { ...(cell.look ? { look: cell.look } : {}), ...(cell.unique ? { unique: cell.unique } : {}), ...(cell.armorTrait ? { armorTrait: cell.armorTrait } : {}), ...(cell.chassisVariant ? { chassisVariant: cell.chassisVariant } : {}), ...fireControl(cell, true) };
      (layer === 'body' ? b : s).push(Object.keys(variant).length ? [r, c, SA.MODULE_ORDER.indexOf(cell.id), variant] : [r, c, SA.MODULE_ORDER.indexOf(cell.id)]);
    });
    const wo = weaponGroups(v).map(g => M[g.id] ? SA.MODULE_ORDER.indexOf(g.id) : g.id);
    const json = JSON.stringify({ n: v.name, b, s, a: ARMOR_VER, pv: PRESSURE_VER,
      ...(v.hullLegacy ? {} : { hullId: hullOf(v)?.id || DEFAULT_HULL }),
      ...(wo.length > 1 && (Array.isArray(v.weaponOrder) || weaponsHaveMountOrder(v)) ? { wo } : {}),
      ms: v.migrationStock || [] });
    return 'SA2.' + btoa(unescape(encodeURIComponent(json)));
  }

  function decode(code) {
    try {
      const raw = String(code).trim();
      const ver = raw.startsWith('SA2.') ? 2 : raw.startsWith('SA1.') ? 1 : 0;
      if (!ver) return null;
      const k = ver === 1 ? 2 : 1;
      const d = JSON.parse(decodeURIComponent(escape(atob(raw.slice(4)))));
      // 必须先验完整包，再创建车辆；不能静默丢掉损坏记录后仍把分享码当成成功导入。
      if (!d || typeof d !== 'object' || Array.isArray(d) || !validLayout({ ...d, g: ver }, true)) return null;
      const hullId = HULLS[d.hullId] ? d.hullId : undefined;
      const v = create(String(d.n || SA.Config.text("vehicle_a7a357a827fb")).slice(0, 20), hullId);
      // 没有车体字段的旧分享码沿用历史兼容规则。带明确车体 ID 的新码进入严格框架校验。
      if (!hullId || ver === 1) v.hullLegacy = true;
      v.pv = d.pv;
      v.migrationStock = (d.ms || []).map(cell => SA.fixCell(JSON.parse(JSON.stringify(cell))));
      // 自下而上摆放，保证规则合法；侧炮最后挂
      let list = [...(d.b || []), ...(d.s || [])].map(([r, c, i, variant]) => [r * k, c * k, i, variant]);
      // 旧分享码（没有 a）里的铁装甲是 2×2：右边补一块，拼回原来的大小
      const ai = SA.MODULE_ORDER.indexOf('armor');
      if (d.a !== ARMOR_VER) list = list.concat(list.filter(x => x[2] === ai && x[1] + 1 < K.COLS).map(([r, c, i, variant]) => [r, c + 1, i, variant]));
      // 旧分享码里的双足锚在第 CH 行（逐格或 1×2）：和 liftForBiped 一样整车上移一层，只留中间那一格作 2×4 双足的胯
      const bi = SA.MODULE_ORDER.indexOf('biped'), feet = list.filter(x => x[2] === bi);
      if (feet.length && feet.some(x => x[0] !== chassisRow('biped'))) {
        const keep = feet.sort((p, q) => p[1] - q[1])[Math.floor((feet.length - 1) / 2)], dr = keep[0] - chassisRow('biped');
        list = list.filter(x => x[2] !== bi).map(([r, c, i, variant]) => [r - Math.max(0, dr), c, i, variant]);
        for (const [r, c, i] of list) if (r < 0 && SA.MODULE_ORDER[i] === 'pressure_chamber')
          (v.pressureMoves || (v.pressureMoves = [])).push({ cell: SA.newCell('pressure_chamber'), r, c });
        list = list.filter(([r]) => r >= 0);
        list.push([chassisRow('biped'), Math.min(K.COLS - 2, keep[1]), bi, keep[3]]);
      }
      // 旧码里的加压舱仍是 1×1。先保留全部锚点，再统一扩格，避免逐件摆放时把被它支撑的模块提前丢掉。
      if (d.pv !== PRESSURE_VER && list.some(x => SA.MODULE_ORDER[x[2]] === 'pressure_chamber')) {
        for (const [r, c, i, variant] of list) {
          const id = SA.MODULE_ORDER[i];
          if (!id || !inGrid(r, c)) continue;
          const cell = SA.newCell(SA.liveId(id));
          if (variant) { applyFireControl(cell, variant); if (variant.look) cell.look = variant.look; if (variant.unique) cell.unique = variant.unique; if (variant.armorTrait) cell.armorTrait = variant.armorTrait; if (variant.chassisVariant) cell.chassisVariant = variant.chassisVariant; }
          const layer = layerOf(cell.id), f = fp(cell.id);
          if (fits(r, c, f.w, f.h) && free(v, layer, r, c, f.w, f.h)) v[layer][r][c] = SA.fixCell(cell);
          else v.migrationStock.push(SA.fixCell(cell));
        }
        const out = migratePressure(normalizeAutoloaders(migrateSide(normalizeChassis(v)), true));
      if (Array.isArray(d.wo) && d.wo.length) {
        setWeaponOrder(out, d.wo.map(i => typeof i === 'string' ? i : SA.liveId(SA.MODULE_ORDER[i])).filter(validGroupKey));
      }
      return out;
      }
      list = list.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
      let pending = list.filter(x => SA.MODULE_ORDER[x[2]] !== 'side_cannon').concat(list.filter(x => SA.MODULE_ORDER[x[2]] === 'side_cannon'));
      // 侧挂 / 悬挑的模块要等撑住它的模块摆好才合法，而那个模块可能排在后面：摆不下的留到下一轮再试，直到没有进展
      while (pending.length) {
        const next = pending.filter(([r, c, i, variant]) => {
          const id = SA.MODULE_ORDER[i];
          if (!id) return false;
          // 分享的是车间构筑。炮口被挡只影响实战射界，不能在拼装次序不同的导入途中删枪或删掉遮挡物。
          // 仍检查支撑、占格、车体和专属件。先恢复炮向，避免把尾炮按朝前火炮校验。
          const cell = applyFireControl(SA.newCell(SA.liveId(id)), variant);
          if (!canPlace(v, cell.id, r, c, cell, { allowFireConflict: true }).ok) return true;
          if (variant?.look) cell.look = variant.look;
          if (variant?.unique) cell.unique = variant.unique;
          if (variant?.armorTrait) cell.armorTrait = variant.armorTrait;
          if (variant?.chassisVariant) cell.chassisVariant = variant.chassisVariant;
          // 自底向上的还原次序不代表玩家的装炮顺序。无 wo 的旧车沿用默认武器组，
          // 带 wo 的分享码等所有锚点就位后再统一恢复组序。
          v[layerOf(cell.id)][r][c] = SA.fixCell(cell);
          return false;
        });
        if (next.length === pending.length) break;
        pending = next;
      }
      // 历史侧挂和骑士专属件允许标红待调整，避免新底盘限制丢掉旧头盔；其余非法主体仍沿用旧分享码的过滤规则。
      for (const [r, c, i, variant] of pending) {
        const id = SA.liveId(SA.MODULE_ORDER[i]), layer = layerOf(id), f = fp(id);
        if (layer !== 'side' && id !== 'pressure_chamber' && !bipedOnly(id)) continue;
        const cell = SA.newCell(id);
        if (variant) { applyFireControl(cell, variant); if (variant.look) cell.look = variant.look; if (variant.unique) cell.unique = variant.unique; if (variant.armorTrait) cell.armorTrait = variant.armorTrait; if (variant.chassisVariant) cell.chassisVariant = variant.chassisVariant; }
        SA.fixCell(cell);
        if (fits(r, c, f.w, f.h) && free(v, layer, r, c, f.w, f.h)) v[layer][r][c] = cell;
        else v.migrationStock.push(cell);
      }
      const out = migratePressure(normalizeAutoloaders(migrateSide(normalizeChassis(v)), true));
      if (Array.isArray(d.wo) && d.wo.length) {
        setWeaponOrder(out, d.wo.map(i => typeof i === 'string' ? i : SA.liveId(SA.MODULE_ORDER[i])).filter(validGroupKey));
      }
      return out;
    } catch (e) { return null; }
  }

  // 车间摆放与预览所需的模型计算，界面仅负责坐标和呈现。
  function editorSpot(id, hv, v, ignore = null) {
    const f = SA.fp(id), clampI = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
    const r = M[id].layer === 'chassis' ? chassisRow(id) : clampI(Math.round(hv.fr - f.h / 2), 0, K.ROWS - f.h);
    const c = clampI(Math.round(hv.fc - f.w / 2), 0, K.COLS - f.w);
    const O = SA.V.occ(v, SA.V.layerOf(id)), hits = [];
    for (let i = 0; i < f.h; i++) for (let j = 0; j < f.w; j++) {
      const o = O[r + i][c + j];
      if (o && !(ignore && o.r === ignore.r && o.c === ignore.c) && !hits.some(x => x.r === o.r && x.c === o.c)) hits.push(o);
    }
    return { r, c, w: f.w, h: f.h, hits };
  }

  function placeCheck(v, id, r, c, cell = null, options = null) {
    if (M[id].layer !== 'chassis') return SA.V.canPlace(v, id, r, c, cell, options);
    const test = SA.V.clone(v);
    for (const o of chassisClash(v, id, null)) test.body[o.r][o.c] = null;
    return SA.V.canPlace(test, id, r, c, cell, options);
  }
  // 车上和新底盘冲突的底盘：不同种的全部；同种的整件底盘（chassisLimit 1）已有的那个。cur = 正好被替换的那个（不重复算）
  function chassisClash(v, id, cur) {
    const out = [];
    SA.V.each(v, (cell, r, c, layer) => {
      if (layer !== 'body' || M[cell.id].layer !== 'chassis' || (cur && cur.r === r && cur.c === c)) return;
      if (cell.id !== id || M[id].chassisLimit === 1) out.push({ cell, r, c });
    });
    return out;
  }


  function statsWith(v, id, mt = 1, stock) {
    const layer = SA.V.layerOf(id) === 'side' ? 'side' : 'body', f = SA.fp(id), o = SA.V.occ(v, layer);
    for (let r = 0; r + f.h <= SA.K.ROWS - 2; r++) for (let c = 0; c + f.w <= SA.K.COLS; c++) {
      let free = true;
      for (let i = 0; i < f.h && free; i++) for (let j = 0; j < f.w && free; j++) if (o[r + i][c + j]) free = false;
      if (!free) continue;
      const w = SA.V.clone(v);
      // 库存预览保留实物身份。商店仍按货架上的普通件估算。
      w[layer][r][c] = stock ? { ...stock } : SA.newCell(id, mt);
      return SA.V.stats(w);
    }
    return null;
  }
  // 自动生成与自动补强载具的专项合规校验：
  // 1) 必须通过全部基础出战、无重叠、无封存件与无阻塞检查；
  // 2) 实体装甲（甲片/铁装甲/重装甲/缓冲甲）严禁拍到底盘/履带行（r + h > floorRow）；
  // 3) 主体层直射火炮严禁放在车体后部或底盘后方，且整个模块高度前方均不得有存活模块遮挡。
  function checkAutoCarCompliance(v, options = null) {
    const reasons = [];
    if (!v || !v.body) return { ok: false, reasons: ['invalid_vehicle'] };
    const strictFront = !!options?.strictFront;
    const allowChassisArmor = !!options?.allowChassisArmor;
    if (hasParkedParts(v)) reasons.push('parked_parts');
    for (const layer of ['body', 'side']) {
      const used = new Set();
      each(v, (cell, r, c, l) => {
        if (l !== layer) return;
        const f = fp(cell.id);
        for (const [rr, cc] of box(r, c, f.w, f.h)) {
          if (!inGrid(rr, cc)) { reasons.push(`oob:${layer}:${cell.id}@${r},${c}`); return; }
          const k = rr * K.COLS + cc;
          if (used.has(k)) { reasons.push(`overlap:${layer}:${cell.id}@${r},${c}`); return; }
          used.add(k);
        }
      });
    }
    const iss = issues(v);
    if (iss.length) reasons.push(...iss.map(x => `issue:${x.layer}@${x.r},${x.c}:${x.reason}`));
    const s = stats(v);
    if (!s.canDeploy) reasons.push('cannot_deploy');
    if (s.blocked.length) reasons.push(...s.blocked.map(x => `blocked:${x.id}@${x.r},${x.c}`));
    if (s.overloadKg) reasons.push('overload');
    const floor = floorRow(v), occBody = occ(v, 'body'), occSide = occ(v, 'side');
    let chMin = K.COLS, chMax = -1, hullMin = K.COLS, hullMax = -1;
    each(v, (cell, r, c, layer) => {
      if (layer !== 'body') return;
      const m = M[cell.id], f = fp(cell.id);
      if (m.layer === 'chassis') { chMin = Math.min(chMin, c); chMax = Math.max(chMax, c + f.w - 1); }
      else if (m.layer === 'body') { hullMin = Math.min(hullMin, c); hullMax = Math.max(hullMax, c + f.w - 1); }
    });
    const hullSpan = hullMax >= hullMin ? hullMax - hullMin + 1 : 0;
    const armorIds = new Set(['plate', 'armor', 'armor_heavy', 'buffer_armor']);
    each(v, (cell, r, c, layer) => {
      if (layer !== 'body') return;
      const m = M[cell.id], f = fp(cell.id);
      if (!allowChassisArmor && armorIds.has(cell.id) && r + f.h > floor) {
        reasons.push(`armor_on_chassis_row:${cell.id}@${r},${c}`);
      }
      if (SA.isGun(cell.id) && m.arc === 'low') {
        let occluded = false;
        for (let rr = r; rr < r + f.h && !occluded; rr++) {
          for (let cc = c + f.w; cc < K.COLS; cc++) {
            const b = occBody[rr][cc], sd = occSide[rr][cc];
            if ((b && b.cell !== cell && alive(b.cell)) || (sd && sd.cell !== cell && alive(sd.cell))) {
              occluded = true; break;
            }
          }
        }
        if (occluded) reasons.push(`direct_gun_occluded:${cell.id}@${r},${c}`);
        if (chMin < K.COLS && c < chMin) reasons.push(`direct_gun_behind_chassis:${cell.id}@${r},${c}`);
        const gunFront = c + f.w - 1;
        if (hullSpan >= 3 && gunFront < hullMin + Math.floor((hullSpan - 1) / 2)) {
          reasons.push(`direct_gun_rear_half:${cell.id}@${r},${c}`);
        }
        if (hullSpan >= 4 && c === hullMin && hullMax - gunFront >= 2) {
          reasons.push(`direct_gun_rear_edge:${cell.id}@${r},${c}`);
        }
        if (strictFront && hullSpan >= 3) {
          const minFront = Math.max(hullMin + Math.ceil(hullSpan / 2), hullMax - 1, chMax - 1);
          if (gunFront < minFront) reasons.push(`direct_gun_not_front:${cell.id}@${r},${c}`);
        }
      }
    });
    return { ok: reasons.length === 0, reasons };
  }

  const BUILD_ARMOR_IDS = new Set(['plate', 'armor', 'armor_heavy', 'slope_armor', 'buffer_armor', 'knight_shield']);
  const BUILD_DIRECT_IDS = new Set(['cannon_s', 'cannon_m', 'cannon', 'cannon_heavy', 'siege_cannon', 'cannon_giant', 'side_cannon']);
  const BUILD_HEAVY_IDS = new Set(['cannon_heavy', 'siege_cannon', 'cannon_giant']);
  const BUILD_RAPID_IDS = new Set(['mg', 'mg_s', 'mg2', 'mg_heavy', 'cannon_s', 'cannon_m', 'side_cannon', 'scatter_gun']);
  const BUILD_INDIRECT_IDS = new Set(['mortar', 'mortar_s', 'rocket_rack', 'mine_layer', 'harpoon']);
  const BUILD_SPECIAL_IDS = new Set(['flamer', 'steamjet', 'harpoon', 'mine_layer', 'water_cannon', 'scatter_gun']);

  // 汇总车体架构 + 存活专属四足变体的组合流派加成（多节同款四足只计一次，避免叠爆）。
  function buildBonuses(v) {
    const out = { sources: [] };
    if (!v) return out;
    const merge = (kind, name, b) => {
      if (!b || typeof b !== 'object') return;
      out.sources.push({ kind, name, bonuses: b });
      for (const [k, raw] of Object.entries(b)) {
        const val = Number(raw || 0);
        if (!val) continue;
        if (k === 'mudSpeed') out.mudSpeed = Math.max(out.mudSpeed || 0, val);
        else out[k] = (out[k] || 0) + val;
      }
    };
    const hull = hullOf(v);
    if (hull?.bonuses) merge('hull', hull.name, hull.bonuses);
    const seenVariants = new Set();
    each(v, (cell) => {
      if (!alive(cell) || M[cell.id]?.layer !== 'chassis') return;
      const key = SA.chassisVariantKey ? SA.chassisVariantKey(cell) : (cell.chassisVariant || (cell.look ? `${cell.id}:${cell.look}` : null));
      if (!key || seenVariants.has(key)) return;
      const variant = SA.chassisVariantInfo ? SA.chassisVariantInfo(key) : (SA.LEG_VARIANTS || []).find(x => x.key === key);
      if (variant?.bonuses) {
        seenVariants.add(key);
        merge('variant', variant.name || key, variant.bonuses);
      }
    });
    return out;
  }

  // 判定装甲是否处于「前沿无遮挡」位置：所占各行右侧（更高列号）没有任何其他存活部件（火炮、装甲或其他装备）。
  function isExposedFrontArmor(v, r, c, layer = 'body') {
    if (!v || layer !== 'body') return false;
    const cell = v.body?.[r]?.[c];
    if (!cell || !alive(cell) || !BUILD_ARMOR_IDS.has(cell.id)) return false;
    const f = fp(cell.id);
    const occBody = occ(v, 'body'), occSide = occ(v, 'side');
    for (let rr = r; rr < r + f.h; rr++) {
      for (let cc = c + f.w; cc < K.COLS; cc++) {
        const b = occBody[rr]?.[cc];
        if (b && b.cell !== cell && alive(b.cell)) return false;
        const sd = occSide[rr]?.[cc];
        if (sd && sd.cell !== cell && alive(sd.cell)) return false;
      }
    }
    return true;
  }

  // 载具的底盘锚点行（没有底盘时是 CH）；战斗悬挂、画面找底盘都用它
  const chassisRowOf = (v) => { const a = chassisAnchors(v)[0]; return a ? a.r : CH; };
  const hullList = () => HULL_LIST.map(hull => ({ ...hull, envelope: { ...hull.envelope }, weapon: hull.weapon && { ...hull.weapon, allow: hull.weapon.allow && [...hull.weapon.allow] }, bonuses: hull.bonuses ? { ...hull.bonuses } : undefined }));
  const vehicleHullMap = () => ({ ...VEHICLE_HULLS });
  return { facingOf, autoDefendOf, groupKey, groupModule, fireControl, applyFireControl, groupHeat, fullGrid, helmBottom, widenArmor, chassisRow, chassisRowOf, bipedOf, bipedParts, legMount, bipedWaist, floorRow, endArmorSide, armorSpeedFactor, sideHost, mountHint, isAutoloaded, weaponReloadMul, create, fromAscii, fromBig, migrate, region, inRegion, boxInRegion, occ, at, CH, each, hasParkedParts, canPlace, place, mount, canPut, remove, move, translate, issues, supportedCells, supportLosses, layout, fromLayout, fromCells, showpiece, repairedCopy, countIds, blockedList, directFireBlocked, indirectFireBlocked, fireBlocked, weaponGroups, setWeaponOrder, crewPlan, powerFactors, stats, clone, battleCopy, encode, decode, validLayout, validStockCell, layerOf, maxHp, alive, editorSpot, placeCheck, chassisClash, statsWith, installThermalPredictions, thermalPrediction, clearThermalPredictions, thermalSummary, fireFrontClearance, hullOf, hullBounds, inHull, boxInHull, hullExpandCandidates, hullList, hullWeaponIssue, hullModuleIssue, applyHullPreset, checkHullStrict, assignHull, inferHullId, vehicleHullMap, checkAutoCarCompliance, buildBonuses, isExposedFrontArmor, rollerReserved, CHASSIS_LOAD_MAT_MUL, chassisLoadMatMul, hullLoadInfo, hullMinimums, hullMinimumStatus, formatHullMinimums, BUILD_ARMOR_IDS, BUILD_DIRECT_IDS, BUILD_HEAVY_IDS, BUILD_RAPID_IDS, BUILD_INDIRECT_IDS, BUILD_SPECIAL_IDS };
})();
