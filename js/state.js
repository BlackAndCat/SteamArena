// 存档与经济
window.SA = window.SA || {};
// 可调经济、赛季和随机赛事参数的唯一来源；存档结构与版本号仍由规则代码维护。
SA.RULES = SA.Config.get('rules');

SA.S = (() => {
  const ECON = SA.RULES.economy, TOUR = SA.RULES.tournament;
  const KEY = 'steam_arena_save_v3';   // 挑战版单独起档，旧版进度和独立蓝图库均不覆盖。
  const DESIGN_KEY = 'steam_arena_design_v1'; // 设计模式的临时存档，与正式进度完全分开
  let d = null;
  // 读权限不足时仍可临时开局，但不能把尚未读到的旧进度当作空档覆盖。
  let unreadable = false, loadedRaw = null;
  // 试驾的写入权限跟随本次读档，不能依赖会被 replaceState 清掉的网址或当前页面。
  // 迁移失败时保留读到的原串，直到玩家在恢复页明确备份并重置。
  let previewOnly = false, failedRaw = null, beforeFree = null;
  // 读档和战役补发会从多个旧入口调用保存。全部完成前只记录请求，异常时丢弃整次迁移。
  let migrating = false, migrationDirty = false;
  // 车间试装只在同步操作期间借用副本；任何退出或异常均恢复真实存档。
  let workshopDraft = false;

  // 新档与开发者主动替换共用同一份固定的黄铜四件车配置。
  function starterVehicle() { return SA.V.fromAscii(SA.RULES.initial.vehicleName, SA.STARTER.rows, [], 1, [], SA.STARTER.subs); }

  function fresh() {
    return {
      money: SA.RULES.initial.money, debt: 0, rep: 0, season: 1, round: 0,
      inv: {}, ingots: {},   // 新档只有四件初始车，额外零件随首胜入库。
      vehicle: starterVehicle(),
      // 领取账本按奖励 key 记；stockCells 保存有身份或迁移耐久的库存实例，inv 仍是供现有车间读取的总件数。
      uniqueClaims: {}, stockCells: [],
      bet: null,
      betRecord: { winStreak: 0, lossByTarget: {} },
      // 战役进度：ch 章、st 关；feat 已开放的功能、mods 商店里能买的模块、mat 能升级到的材料、grid 改装台大小
      camp: { ch: 0, st: 0, intro: -1, done: false, roster: 3, armoryGranted: true, leagueKitGranted: true, rivals: {}, openThrough: 0, sideWins: {}, ...JSON.parse(JSON.stringify(SA.CAMP_START)), grid: SA.V.fullGrid() },
      orders: [], ordersDone: [],
      wins: 0, losses: 0, battles: 0, champion: 0,
      news: SA.RULES.initial.news,
      // 双线升级树只保存已购买节点，节点定义统一来自 rules.json。
      upgrades: { workshop: {}, driver: {} },
      // 专精点与英镑分开记账。来源 key 只记录首胜，避免重打重复领取。
      upgradePoints: 0,
      upgradePointSources: [],
      // 车体设计图和各车体独立蓝图。内部派系字段只存在配置，不写入玩家界面数据。
      hulls: { unlocked: ['rocket'], purchased: ['rocket'] },
      hullBlueprints: {},
      // 车体框架付费扩格记录（严格按 hullId 绑定：[r, c] 列表）
      hullExpansions: {},
      // 五级皇家执业资格证账本
      license: { level: 0, claimed: [], pending: [], records: {} },
      // 商店「材料页」已购统计（受资格证配额控制）
      materialBought: { wootz: 0, aether: 0 },
      // 工作室猫窝数量（0~3）与部署状态：买满 3 个后全部车间小猫乖乖待在窝里，收起后小猫恢复自由乱跑
      catBeds: 0,
      catBedsDeployed: true,
    };
  }

  // 只有键不存在才是新档。损坏的 JSON、缺少车体的残档与迁移异常走同一个恢复入口。
  function load({ preview = false, backfill = false } = {}) {
    previewOnly = preview;
    beforeFree = null;
    failedRaw = null;
    let rawText = null;
    try { rawText = localStorage.getItem(KEY); unreadable = false; } catch { unreadable = true; }
    loadedRaw = rawText;
    migrating = true;
    migrationDirty = false;
    try {
      d = rawText === null ? fresh() : JSON.parse(rawText);
      if (rawText === null) d.opening = { phase: 'duel' };
      // 空车也有完整网格。旧版大格和当前子格都能读，残缺网格不能被当成旧车扩成一辆空车。
      const body = d?.vehicle?.body, cols = body?.length === SA.K.ROWS ? SA.K.COLS : SA.K.COLS / 2;
      if (!Array.isArray(body) || (body.length !== SA.K.ROWS && body.length !== SA.K.ROWS / 2) ||
          !body.every(row => Array.isArray(row) && row.length === cols) ||
          !d.camp || typeof d.camp !== 'object' || Array.isArray(d.camp))
        throw new TypeError('存档缺少车辆或赛程');
      // 归一化基础经济与进度数值，兼容早期实验版缺失或异常字段。
      d.money = Number.isFinite(Number(d.money)) ? Math.round(Number(d.money) * 100) / 100 : SA.RULES.initial.money;
      d.debt = Number.isFinite(Number(d.debt)) ? Math.max(0, Math.round(Number(d.debt) * 100) / 100) : 0;
      if (d.debt < 0.01) d.debt = 0;
      d.rep = Number.isFinite(Number(d.rep)) ? Math.max(0, Math.floor(Number(d.rep))) : 0;
      d.season = Number.isFinite(Number(d.season)) ? Math.max(1, Math.floor(Number(d.season))) : 1;
      const oppLen = Math.max(1, (SA.OPPONENTS || []).length);
      d.round = Number.isFinite(Number(d.round)) ? Math.max(0, Math.min(oppLen - 1, Math.floor(Number(d.round)))) : 0;
      d.wins = Number.isFinite(Number(d.wins)) ? Math.max(0, Math.floor(Number(d.wins))) : 0;
      d.losses = Number.isFinite(Number(d.losses)) ? Math.max(0, Math.floor(Number(d.losses))) : 0;
      d.battles = Number.isFinite(Number(d.battles)) ? Math.max(0, Math.floor(Number(d.battles))) : 0;
      d.champion = Number.isFinite(Number(d.champion)) ? Math.max(0, Math.floor(Number(d.champion))) : 0;
      d.camp.ch = Number.isFinite(Number(d.camp.ch)) ? Math.max(0, Math.floor(Number(d.camp.ch))) : 0;
      d.camp.st = Number.isFinite(Number(d.camp.st)) ? Math.max(0, Math.floor(Number(d.camp.st))) : 0;
      d.camp.intro = Number.isFinite(Number(d.camp.intro)) ? Math.floor(Number(d.camp.intro)) : -1;
      d.camp.mat = Number.isFinite(Number(d.camp.mat)) ? Math.max(1, Math.min(SA.MAT_MAX, Math.floor(Number(d.camp.mat)))) : 1;
      d.camp.feat = Array.isArray(d.camp.feat) ? [...d.camp.feat] : [...(SA.CAMP_START?.feat || [])];
      d.camp.mods = Array.isArray(d.camp.mods) ? [...d.camp.mods] : [...(SA.CAMP_START?.mods || [])];
      // 尚未领取首胜的存档可以直接采用新顺序。已经领奖的档保留原顺序，含装车或卖掉的物品。
      if (!d.camp.done && !d.camp.ch && !d.camp.st) d.camp.roster = 3;
      d.ingots = d.ingots && typeof d.ingots === 'object' ? d.ingots : {};
      d.uniqueClaims = d.uniqueClaims && typeof d.uniqueClaims === 'object' ? d.uniqueClaims : {};
      d.stockCells = Array.isArray(d.stockCells) ? d.stockCells : [];
      d.betRecord = d.betRecord && typeof d.betRecord === 'object' ? d.betRecord : { winStreak: 0, lossByTarget: {} };
      d.betRecord.lossByTarget = d.betRecord.lossByTarget && typeof d.betRecord.lossByTarget === 'object' ? d.betRecord.lossByTarget : {};
      d.catBeds = Math.max(0, Math.min(3, Math.floor(Number(d.catBeds) || 0)));
      if (typeof d.catBedsDeployed !== 'boolean') d.catBedsDeployed = true;
      d.upgradePoints = Number.isFinite(Number(d.upgradePoints)) ? Math.max(0, Math.floor(Number(d.upgradePoints))) : 0;
      d.upgradePointSources = [...new Set(Array.isArray(d.upgradePointSources)
        ? d.upgradePointSources.filter(source => typeof source === 'string' && source)
        : [])];
      delete d.betRecord.lossStreak;
      normalizeUpgrades();
      const parked = prepareBipedArchive();
      // 取消以太+1（7 阶）后，在迁移钳制车格之前先统计车上旧 7 阶部件，确保退还对应数量的以太结晶。
      let preMigrateAetherRefund = 0;
      if (d.vehicle) SA.V.each(d.vehicle, cell => { if ((cell?.mt || 1) > SA.MAT_MAX) preMigrateAetherRefund += (cell.mt - SA.MAT_MAX); });
      const oldArmor = !d.vehicle.av;         // 铁装甲 2×2 → 1×2 之前的存档：车上的由 migrate 拆成两块，库存里的数量翻倍
      d.vehicle = SA.V.migrate(d.vehicle);   // 旧格式换算成子格，同时解除旧车的小网格限位
      d.camp.grid = SA.V.fullGrid();         // 新旧存档均开放完整车间，旧扩建进度不限制可用空间
      if (oldArmor) for (const k in d.inv || {}) if (SA.parseKey(k).id === 'armor') d.inv[k] *= 2;
      if (preMigrateAetherRefund > 0) d.ingots.aether = (d.ingots.aether || 0) + preMigrateAetherRefund;
      fixModules(d);
      normalizeHulls();
      normalizeLicense();
      // 放不下的旧加压舱保留材料、耐久和改装后入库；清空待退清单，刷新不重复补偿。
      if (!parked?.vehicle) for (const cell of d.vehicle.migrationStock || []) addInv(cell.id, 1, cell.mt || 1, cell);
      delete d.vehicle.migrationStock;
      if (parked) finishBipedArchive(parked);
      if (backfill && !preview) SA.Camp.backfill();
    } catch (err) {
      if (!preview || rawText === null) {
        failedRaw = rawText;
        d = null;
        throw err;
      }
      // 开发试车不要求有可用的正式存档，临时车况只活到离开当前页面。
      d = fresh();
      d.opening = { phase: 'duel' };
    } finally {
      migrating = false;
    }
    if (migrationDirty) save();
    return d;
  }

  // 正式黑板内切进自由赛也要隔离内存。仅跳过 save 会让借款、编辑等临时变动
  // 随下一次正式保存一起写回。退场时恢复同一个正式对象，包括尚未落盘的操作。
  function enterFree() {
    if (previewOnly) return;
    beforeFree = d;
    d = JSON.parse(JSON.stringify(d));
    previewOnly = true;
  }
  function leaveFree() {
    if (!beforeFree) return false;
    d = beforeFree;
    beforeFree = null;
    previewOnly = false;
    return true;
  }

  // 只供恢复页的主动重置按钮调用。先确认原件没有被别页替换，再逐字回读备份。
  // 配额不足或权限被拒时不删除任何进度，早先留下的不同备份也不覆盖。
  function backupAndReset() {
    if (previewOnly || unreadable) return false;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw !== loadedRaw) return false;
      if (raw !== null) {
        const base = KEY + '_legacy_backup';
        let key = base, previous = localStorage.getItem(key), stamp = Date.now();
        // 多次恢复可能共用同一毫秒。已有同稿可直接回读，异稿则继续寻找未占用的键。
        while (previous !== null && previous !== raw) {
          key = base + '_' + stamp++;
          previous = localStorage.getItem(key);
        }
        if (previous === null) localStorage.setItem(key, raw);
        if (localStorage.getItem(key) !== raw || localStorage.getItem(KEY) !== raw) return false;
      }
      localStorage.removeItem(KEY);
      localStorage.removeItem('steam_arena_story_v1');
      localStorage.removeItem('steam_arena_board_mode_v1');
      return true;
    } catch { return false; }
  }

  // 迁移旧存档的车体字段，并确保当前车辆所属车体始终可用。历史车辆按 vehicle.js 的规则归类。
  function normalizeHulls() {
    const list = SA.V.hullList?.() || [], valid = new Set(list.map(hull => hull.id));
    const defaultId = valid.has('rocket') ? 'rocket' : list[0]?.id;
    d.hulls ||= {};
    d.hulls.unlocked = [...new Set((d.hulls.unlocked || []).filter(id => valid.has(id)))];
    d.hulls.purchased = [...new Set((d.hulls.purchased || []).filter(id => valid.has(id)))];
    if (defaultId && !d.hulls.unlocked.length) d.hulls.unlocked.push(defaultId);
    if (defaultId && !d.hulls.purchased.length) d.hulls.purchased.push(defaultId);
    d.hullBlueprints ||= {};
    const current = d.vehicle?.hullId && valid.has(d.vehicle.hullId) ? d.vehicle.hullId : defaultId;
    if (current) {
      d.vehicle.hullId = current;
      if (!d.hulls.unlocked.includes(current)) d.hulls.unlocked.push(current);
      if (!d.hulls.purchased.includes(current)) d.hulls.purchased.push(current);
      d.hullExpansions ||= {};
      if (d.hullExpansions[current]?.length || d.vehicle.hullExpanded)
        d.vehicle.hullExpanded = (d.hullExpansions[current] || []).map(p => [p[0], p[1]]);
    }
    for (const id of Object.keys(d.hullBlueprints)) if (!valid.has(id)) delete d.hullBlueprints[id];
  }

  // ==================== 五级皇家执业资格证 · 商店材料页 · 车体金币扩增空间 ====================
  const LICENSES = [
    {
      level: 1, roman: 'Ⅰ', badge: '⚙', color: '#9aa8b4',
      crest: 'assets/crest-lv1.png',
      name: '见习技师证', nameEn: 'Apprentice Permit',
      seal: '生铁齿轮盾徽', sealEn: 'Cast-Iron Gear Crest',
      giftHull: 'flatbed', money: 120, ingots: {}, unlockMat: 2,
      expandCap: 4, wootzQuota: 0, aetherQuota: 0,
      condText: '通过乡野第 3 场「铁铲号」毕业考核', condTextEn: 'Complete Stage 3 (Shovel) graduation match',
      perks: ['提前解锁【熟铁】材质锻造与部件强化', '免费获赠 T1 进阶制式车体「平板型」', '奖励启动资金 £120', '开放 T1 车体采购与基础扩增空间上限（4 格）'],
      perksEn: ['Early unlock: Wrought Iron material forging & part upgrades', 'Free T1 Standard Hull: Flatbed', 'Grant £120 workshop funds', 'Unlocks T1 hulls & 4 space expansion slots'],
      check: (cWins) => cWins >= 3,
    },
    {
      level: 2, roman: 'Ⅱ', badge: '⚖', color: '#e2ad4b',
      crest: 'assets/crest-lv2.png',
      name: '蒸汽技师执照', nameEn: 'Steam Technician License',
      seal: '黄铜卡尺盾徽', sealEn: 'Brass Caliper Crest',
      giftHull: 'wellington', money: 260, ingots: { wootz: 1 }, unlockMat: 3,
      expandCap: 6, wootzQuota: 4, aetherQuota: 0,
      condText: '通过 3 场海选赛出线（或击败第 6 场「煤灰寡妇」）', condTextEn: 'Clear 3 Qualifiers (or defeat Stage 6 Soot Widow)',
      perks: ['提前解锁【钢】材质锻造', '免费获赠 T2 制式车体「威灵顿型」', '奖励 £260 与 乌兹钢锭 ×1', '解锁商店「材料页」（基础配额：乌兹钢 +4）与扩增空间上限（6 格）'],
      perksEn: ['Early unlock: Steel material forging', 'Free T2 Standard Hull: Wellington', 'Grant £260 & 1 Wootz Ingot', 'Unlocks Shop Materials tab (base Wootz +4) & 6 space expansion slots'],
      check: (cWins, _hWins, _done, qualified) => !!qualified || cWins >= 4,
    },
    {
      level: 3, roman: 'Ⅲ', badge: '♛', color: '#8ac8e8',
      crest: 'assets/crest-lv3.png',
      name: '首席工程师执照', nameEn: 'Chief Engineer Charter',
      seal: '精钢冠冕盾徽', sealEn: 'Steel Crown Crest',
      giftHull: 'royal_sovereign', money: 450, ingots: { wootz: 2, aether: 1 }, unlockMat: 4,
      expandCap: 9, wootzQuota: 10, aetherQuota: 3,
      condText: '击败第 10 场「码头齐射」（或冠军 4 胜且荣誉 6 胜）', condTextEn: 'Defeat Stage 10 (Dock Broadside) or 4 Crown + 6 Honor wins',
      perks: ['提前解锁【镀镍】材质锻造', '免费获赠 T3 制式车体「皇家君主型」', '奖励 £450、乌兹钢锭 ×2 与 以太结晶 ×1', '商店材料基础配额提升（乌兹钢 10 / 首批以太 3）与扩增空间上限（9 格）'],
      perksEn: ['Early unlock: Nickel-Plated material forging', 'Free T3 Standard Hull: Royal Sovereign', 'Grant £450, 2 Wootz & 1 Aether Crystal', 'Raises base Shop Materials (Wootz 10 / Aether 3) & 9 space expansion slots'],
      check: (cWins, hWins) => cWins >= 5 || (cWins >= 4 && hWins >= 6),
    },
    {
      level: 4, roman: 'Ⅳ', badge: '⚜', color: '#c492f2',
      crest: 'assets/crest-lv4.png',
      name: '皇家特许匠师证', nameEn: 'Royal Master Artificer',
      seal: '乌兹钢双翼盾徽', sealEn: 'Wootz Winged Crest',
      giftHull: 'nelson', money: 750, ingots: { wootz: 3, aether: 2 }, unlockMat: 5,
      expandCap: 12, wootzQuota: 16, aetherQuota: 7,
      condText: '击败第 16 场「黄铜公爵」（或冠军 5 胜且荣誉 10 胜）', condTextEn: 'Defeat Stage 16 (Brass Duke) or 5 Crown + 10 Honor wins',
      perks: ['提前解锁【乌兹钢】材质锻造', '免费获赠 T4 巨型制式车体「纳尔逊型」', '奖励 £750、乌兹钢锭 ×3 与 以太结晶 ×2', '商店材料基础配额封顶（乌兹钢 16 / 以太 7，可叠加赛程与技能）与 12 格扩增'],
      perksEn: ['Early unlock: Wootz Steel material forging', 'Free T4 Heavy Hull: Nelson', 'Grant £750, 3 Wootz & 2 Aether Crystals', 'Top base Shop Materials (Wootz 16 / Aether 7, stacks with progress & skills) & 12 slots'],
      check: (cWins, hWins) => cWins >= 6 || (cWins >= 5 && hWins >= 10),
    },
    {
      level: 5, roman: 'Ⅴ', badge: '✦', color: '#ffe066',
      crest: 'assets/crest-lv5.png',
      name: '维多利亚金印院士', nameEn: 'Victorian Gold-Seal Fellow',
      seal: '皇家以太金印盾徽', sealEn: 'Royal Aether Gold Crest',
      giftHull: 'royal_free_frame', money: 1200, ingots: { wootz: 4, aether: 4 }, unlockMat: 6,
      expandCap: 20, wootzQuota: 999, aetherQuota: 999,
      condText: '击败最终卫冕冠军「维多利亚女王号」登顶', condTextEn: 'Defeat Queen Victoria to claim the Grand Championship',
      perks: ['解锁最高阶【以太合金】材质锻造', '获颁「皇家工程院自由蓝图」', '奖励 £1,200、乌兹钢锭 ×4 与 以太结晶 ×4', '商店「材料页」全材料 ∞ 不限量采购、开放稀有材质部件出售与全额扩增空间（20 格）'],
      perksEn: ['Unlocks top-tier Aether Alloy forging', 'Grants Royal Engineering Free Blueprint', 'Grant £1,200, 4 Wootz & 4 Aether Crystals', 'Unlimited Shop Materials (∞), rare-part selling unlocked & full 20 space slots'],
      check: (_cWins, _hWins, done) => !!done,
    },
  ];
  // 维多利亚 1870 年代英国贸易部（Board of Trade）工程执业证书编号规范：
  // 连续 4 位纯数字序列号（1862 年制度确立后至 1870s 常见于 6000–9800 号段），晋升沿用同一执业编号。
  function ensureVictorianRegNo() {
    d.license ||= { level: 0, claimed: [], pending: [], records: {} };
    if (!Number.isInteger(d.license.regNo) || d.license.regNo < 6000 || d.license.regNo > 9999) {
      const seed = ((d.wins || 0) * 73 + (d.battles || 0) * 31 + (d.rep || 0) * 17 + 418) % 3400;
      d.license.regNo = 6100 + seed;
    }
    return d.license.regNo;
  }
  function victorianYearFor(lv) {
    return 1872 + Math.max(1, Math.min(5, Number(lv) || 1));
  }
  function syncLicenseMaterials() {
    if (!d?.camp || !d?.license?.claimed?.length) return false;
    let topMat = 1;
    for (const lv of d.license.claimed) {
      const lic = LICENSES.find(x => x.level === lv);
      if (lic?.unlockMat && lic.unlockMat > topMat) topMat = lic.unlockMat;
    }
    let changed = false;
    if (topMat > (d.camp.mat || 1)) {
      d.camp.mat = topMat;
      changed = true;
    }
    if ((d.camp.mat || 1) > 1 && Array.isArray(d.camp.feat) && !d.camp.feat.includes('upgrade')) {
      d.camp.feat.push('upgrade');
      changed = true;
    }
    return changed;
  }
  function normalizeLicense() {
    d.license ||= { level: 0, claimed: [], pending: [], records: {} };
    d.license.claimed = [...new Set((d.license.claimed || []).map(Number).filter(n => n >= 1 && n <= 5))].sort((a, b) => a - b);
    d.license.pending = [...new Set((d.license.pending || []).map(Number).filter(n => n >= 1 && n <= 5 && !d.license.claimed.includes(n)))].sort((a, b) => a - b);
    d.license.level = d.license.claimed.length ? Math.max(...d.license.claimed) : 0;
    d.license.records ||= {};
    const regNo = ensureVictorianRegNo();
    // 迁移旧档曾写入的现代年份（如 2026-xx-xx）或带字母的旧编号为 1870 年代英国纯数字编号。
    for (const lv of Object.keys(d.license.records)) {
      const rec = d.license.records[lv];
      if (!rec) continue;
      if (!/^No\.\s*\d{4,5}$/.test(String(rec.serial || ''))) rec.serial = `No. ${regNo}`;
      const yr = victorianYearFor(lv);
      if (!/^187\d/.test(String(rec.date || ''))) rec.date = `${yr} 年`;
      rec.year = yr;
    }
    d.hullExpansions ||= {};
    d.materialBought ||= { wootz: 0, aether: 0 };
    syncLicenseMaterials();
  }
  function honorWinCount() {
    const rivals = d?.camp?.rivals || {};
    const extra = d?.camp?.honorWon || {};
    const eliteNums = SA.RULES?.league?.elite || [];
    return eliteNums.filter(n => !!rivals[n]).length + Object.values(extra).filter(Boolean).length;
  }
  function sideWinCount() {
    return Object.values(d?.camp?.side?.won || {}).filter(Boolean).length;
  }
  // 商店材料限购三轨精确分配（击败维多利亚女王前：乌兹钢上限 44 / 以太结晶上限 22；通关领 Ⅴ 级证后无限买）。
  const CROWN_QUOTA_STEPS = [
    { cWins: 4, name: '#6 煤灰寡妇', nameEn: 'Stage 6 Soot Widow', wootz: 2, aether: 0 },
    { cWins: 5, name: '#10 码头齐射', nameEn: 'Stage 10 Dock Broadside', wootz: 2, aether: 1 },
    { cWins: 6, name: '#16 黄铜公爵', nameEn: 'Stage 16 Brass Duke', wootz: 2, aether: 1 },
    { cWins: 7, name: '#22 铁甲圣堂', nameEn: 'Stage 22 Iron Cathedral', wootz: 2, aether: 2 },
    { cWins: 8, name: '#28 差分机', nameEn: 'Stage 28 Difference Engine', wootz: 2, aether: 2 },
  ];
  const HONOR_QUOTA_STEPS = [
    { wins: 4, wootz: 2, aether: 1 },
    { wins: 10, wootz: 2, aether: 1 },
    { wins: 16, wootz: 2, aether: 1 },
    { wins: 22, wootz: 2, aether: 1 },
  ];
  function materialQuotaState() {
    normalizeLicense();
    const lv = licenseLevel();
    const done = !!SA.Camp?.done?.();
    const unlimited = done && lv >= 5;
    const curLic = licenseInfo(Math.min(4, lv));
    const licW = curLic?.wootzQuota || 0;
    const licA = curLic?.aetherQuota || 0;
    const cWins = SA.Camp?.crownWins ? SA.Camp.crownWins() : 0;
    const optWins = honorWinCount() + sideWinCount();
    let crownW = 0, crownA = 0, nextCrownW = null, nextCrownA = null;
    for (const s of CROWN_QUOTA_STEPS) {
      if (cWins >= s.cWins) { crownW += s.wootz; crownA += s.aether; }
      else {
        if (!nextCrownW && s.wootz > 0) nextCrownW = s;
        if (!nextCrownA && s.aether > 0) nextCrownA = s;
      }
    }
    let honorW = 0, honorA = 0, nextHonor = null;
    for (const s of HONOR_QUOTA_STEPS) {
      if (optWins >= s.wins) { honorW += s.wootz; honorA += s.aether; }
      else if (!nextHonor) nextHonor = s;
    }
    const skillW = Math.min(10, Math.max(0, Math.round(upgradeEffect('wootzQuota'))));
    const skillA = Math.min(5, Math.max(0, Math.round(upgradeEffect('aetherQuota'))));
    const wootzQuota = unlimited ? 999 : Math.min(44, licW + crownW + honorW + skillW);
    const aetherQuota = unlimited ? 999 : Math.min(22, licA + crownA + honorA + skillA);
    return {
      lv, done, unlimited, cWins, optWins,
      wootz: {
        quota: wootzQuota, cap: 44,
        parts: { license: licW, licenseCap: 16, crown: crownW, crownCap: 10, honor: honorW, honorCap: 8, skill: skillW, skillCap: 10 },
        nextCrown: nextCrownW, nextHonor,
      },
      aether: {
        quota: aetherQuota, cap: 22,
        parts: { license: licA, licenseCap: 7, crown: crownA, crownCap: 6, honor: honorA, honorCap: 4, skill: skillA, skillCap: 5 },
        nextCrown: nextCrownA, nextHonor,
      },
    };
  }
  function checkLicenseProgress() {
    if (!d || !SA.Camp) return [];
    normalizeLicense();
    const cWins = SA.Camp.crownWins ? SA.Camp.crownWins() : 0;
    const hWins = honorWinCount();
    const done = SA.Camp.done ? SA.Camp.done() : false;
    const qualified = SA.Camp.qualified ? SA.Camp.qualified() : false;
    const newlyPending = [];
    for (const lic of LICENSES) {
      if (d.license.claimed.includes(lic.level) || d.license.pending.includes(lic.level)) continue;
      if (lic.check(cWins, hWins, done, qualified)) {
        d.license.pending.push(lic.level);
        newlyPending.push(lic.level);
      }
    }
    if (newlyPending.length) {
      d.license.pending.sort((a, b) => a - b);
      save();
    }
    return newlyPending;
  }
  function claimLicense(level) {
    normalizeLicense();
    const lv = Number(level);
    const lic = LICENSES.find(x => x.level === lv);
    // 领取只消费已达标的来函。重复点击或旧页面的按钮都不能绕过达标检查。
    if (!lic || !d.license.pending.includes(lv)) return null;
    const prevMat = d.camp?.mat || 1;
    d.license.pending = d.license.pending.filter(x => x !== lv);
    d.license.claimed.push(lv);
    d.license.claimed.sort((a, b) => a - b);
    d.license.level = Math.max(d.license.level, lv);
    syncLicenseMaterials();
    const unlockedMat = (d.camp?.mat || 1) > prevMat ? (SA.MATS[lic.unlockMat] || SA.MATS[d.camp.mat] || null) : null;
    if (lic.money) d.money += lic.money;
    if (lic.ingots && Object.keys(lic.ingots).length) addIngots(lic.ingots);
    let giftedHull = null;
    if (lic.giftHull && hullInfo(lic.giftHull)) {
      unlockHull(lic.giftHull);
      giftedHull = hullInfo(lic.giftHull);
    }
    const regNo = ensureVictorianRegNo();
    const yr = victorianYearFor(lv);
    d.license.records[lv] = {
      date: `${yr} 年`,
      year: yr,
      vehicleName: d.vehicle?.name || '一号原型机',
      hullId: d.vehicle?.hullId || 'rocket',
      serial: `No. ${regNo}`,
    };
    save();
    return { lic, giftedHull, unlockedMat, record: d.license.records[lv] };
  }
  const licenseLevel = () => { normalizeLicense(); return d.license.level || 0; };
  const licenseInfo = (lv = licenseLevel()) => LICENSES.find(x => x.level === lv) || null;
  const licenseCatalog = () => LICENSES.map(x => ({ ...x }));
  const pendingLicenses = () => { normalizeLicense(); return [...d.license.pending]; };

  // 商店「材料页」：三轨（执业资格证 + 冠军/荣誉赛程 + 工坊技能树）平滑解锁乌兹钢（44）与以太结晶（22），击败女王号后 ∞ 无限买。
  function materialShopList() {
    const qs = materialQuotaState();
    const lv = qs.lv;
    const disc = Math.min(0.45, Math.max(0, upgradeEffect('buyDiscount')));
    const wootzQuota = qs.wootz.quota;
    const aetherQuota = qs.aether.quota;
    const wootzBought = d.materialBought.wootz || 0;
    const aetherBought = d.materialBought.aether || 0;
    return [
      {
        id: 'wootz',
        name: SA.INGOTS?.wootz?.name || '乌兹钢锭',
        nameEn: 'Wootz Ingot',
        reqLicense: 2,
        unlocked: lv >= 2 || qs.unlimited,
        unlimited: qs.unlimited,
        price: Math.max(40, Math.round(180 * (1 - disc))),
        owned: d.ingots?.wootz || 0,
        bought: wootzBought,
        quota: wootzQuota,
        cap: qs.wootz.cap,
        breakdown: qs.wootz.parts,
        nextCrown: qs.wootz.nextCrown,
        nextHonor: qs.wootz.nextHonor,
        optWins: qs.optWins,
        remaining: qs.unlimited ? 999 : Math.max(0, wootzQuota - wootzBought),
        desc: SA.INGOTS?.wootz?.mechDesc || '用于将部件晋升至第 5 档「乌兹钢」材质，大幅提升强度并可享受乌兹钢专精加成。',
        flavor: SA.INGOTS?.wootz?.desc || '',
        descEn: 'Required to forge parts to Tier 5 Wootz Steel; scales with Wootz Mastery.',
      },
      {
        id: 'aether',
        name: SA.INGOTS?.aether?.name || '以太结晶',
        nameEn: 'Aether Crystal',
        reqLicense: 3,
        unlocked: lv >= 3 || qs.unlimited,
        unlimited: qs.unlimited,
        price: Math.max(120, Math.round(420 * (1 - disc))),
        owned: d.ingots?.aether || 0,
        bought: aetherBought,
        quota: aetherQuota,
        cap: qs.aether.cap,
        breakdown: qs.aether.parts,
        nextCrown: qs.aether.nextCrown,
        nextHonor: qs.aether.nextHonor,
        optWins: qs.optWins,
        remaining: qs.unlimited ? 999 : Math.max(0, aetherQuota - aetherBought),
        desc: SA.INGOTS?.aether?.mechDesc || '用于将部件晋升至第 6～7 档「以太合金」顶级材质，可享受以太谐振专精加成。',
        flavor: SA.INGOTS?.aether?.desc || '',
        descEn: 'Required to forge Tier 6–7 Aether Alloy; scales with Aether Resonance.',
      },
    ];
  }
  function buyMaterial(kind) {
    const item = materialShopList().find(x => x.id === kind);
    if (!item || !item.unlocked || item.remaining <= 0 || d.money < item.price) return false;
    d.money -= item.price;
    addIngots({ [kind]: 1 });
    d.materialBought[kind] = (d.materialBought[kind] || 0) + 1;
    save();
    return true;
  }

  // 工作室舒适猫窝：与「猫猫模式」联动，共可购入 3 个；支持随时收起让小猫重新自由乱跑，或再次部署。
  const CAT_BED_PRICES = [60, 80, 100];
  function catBedsCount() {
    return Math.max(0, Math.min(3, Math.floor(Number(d?.catBeds) || 0)));
  }
  function catBedsDeployed() {
    return d?.catBedsDeployed !== false;
  }
  function activeCatBedsCount() {
    return catBedsDeployed() ? catBedsCount() : 0;
  }
  function catBedPrice() {
    const n = catBedsCount();
    return CAT_BED_PRICES[n] ?? 100;
  }
  function buyCatBed() {
    if (!d) return { ok: false, reason: '存档未就绪' };
    const n = catBedsCount();
    if (n >= 3) return { ok: false, reason: '已购齐全部 3 个猫窝' };
    const price = catBedPrice();
    if (d.money < price) return { ok: false, reason: `英镑不足（需 ${formatMoney(price)}）` };
    d.money -= price;
    d.catBeds = n + 1;
    d.catBedsDeployed = true;
    save();
    SA.Editor?.syncCats?.();
    return { ok: true, count: d.catBeds, price };
  }
  function toggleCatBeds(deployed) {
    if (!d || catBedsCount() <= 0) return false;
    d.catBedsDeployed = deployed == null ? !catBedsDeployed() : !!deployed;
    save();
    SA.Editor?.syncCats?.();
    return d.catBedsDeployed;
  }

  // 车体框架金币扩增空间：强绑定于对应车体框架，上限由资格证等级控制。
  function hullExpandCap() {
    const lv = licenseLevel();
    return lv <= 0 ? 2 : (licenseInfo(lv)?.expandCap || 4);
  }
  function hullExpandedList(hullId = d?.vehicle?.hullId) {
    if (!d || !hullId) return [];
    d.hullExpansions ||= {};
    return Array.isArray(d.hullExpansions[hullId]) ? d.hullExpansions[hullId].map(p => [p[0], p[1]]) : [];
  }
  function hullExpandPrice(hullId = d?.vehicle?.hullId) {
    const count = hullExpandedList(hullId).length;
    const hull = hullInfo(hullId);
    const tierBase = ({ 1: 55, 2: 85, 3: 120, 4: 160 }[hull?.tier || 1]) || 70;
    const disc = Math.min(0.55, Math.max(0, upgradeEffect('expandDiscount')));
    return Math.max(15, Math.round((tierBase + count * 35) * (1 - disc)));
  }
  function buyHullExpand(hullId, r, c) {
    if (!d || !hullId || !hullUnlocked(hullId)) return { ok: false, reason: '未拥有该车体框架' };
    const hull = hullInfo(hullId);
    if (!hull || hull.free) return { ok: false, reason: '自由蓝图无需扩增空间' };
    d.hullExpansions ||= {};
    const list = d.hullExpansions[hullId] ||= [];
    const cap = hullExpandCap();
    if (list.length >= cap) return { ok: false, reason: `已达当前资格证扩增空间上限（${cap} 格），考取更高资格证可继续扩展` };
    if (list.some(p => p[0] === r && p[1] === c)) return { ok: false, reason: '该槽位已完成扩增' };
    const v = d.vehicle?.hullId === hullId ? d.vehicle : null;
    if (!v) return { ok: false, reason: '请先装配该车体再扩增空间' };
    const cands = SA.V.hullExpandCandidates ? SA.V.hullExpandCandidates(v) : [];
    if (!cands.some(p => p[0] === r && p[1] === c)) return { ok: false, reason: '仅可焊接紧邻现有车体的外围槽位' };
    const price = hullExpandPrice(hullId);
    if (d.money < price) return { ok: false, reason: `英镑不足（需 ${formatMoney(price)}）` };
    d.money -= price;
    list.push([r, c]);
    v.hullExpanded = list.map(p => [p[0], p[1]]);
    save();
    return { ok: true, price, count: list.length, cap };
  }
  // 正式档先保留未经格式修正的原件，再做一次迁移；普通档不创建封存副本。
  // 实例库存同时占用 inv 聚合数量，骑士改造通用件只扣对应实例，不封存同款普通件。
  function prepareBipedArchive() {
    if (d.bipedArchive || SA.Camp?.isDesignMode?.()) return null;
    const vehicle = SA.V.hasParkedParts(d.vehicle);
    const stockCells = d.stockCells.filter(SA.isParkedPart);
    const inv = {};
    for (const key in d.inv || {}) if (SA.isParkedPart(SA.parseKey(key).id)) inv[key] = d.inv[key];
    for (const cell of stockCells) {
      if (SA.isParkedPart(cell.id)) continue;
      const key = SA.invKey(cell.id, cell.mt || 1);
      inv[key] = (inv[key] || 0) + 1;
    }
    const mods = (d.camp.mods || []).filter(SA.isParkedPart);
    if (!vehicle && !stockCells.length && !Object.keys(inv).length && !mods.length) return null;
    const copy = value => JSON.parse(JSON.stringify(value));
    d.bipedArchive = copy({ version: 1, vehicle: vehicle ? d.vehicle : null, inv, stockCells, mods, uniqueClaims: d.uniqueClaims });
    return { vehicle, uniqueClaims: copy(d.uniqueClaims) };
  }

  // 封存不卖件、不维修、不退升级款；通用件按完整实例返库，起步履带车只补一次。
  // 与封存副本一起写入同一正式存档，写入失败也不会先覆盖浏览器里的旧资产。
  function finishBipedArchive(parked) {
    const stock = [];
    for (const cell of d.stockCells) {
      if (!SA.isParkedPart(cell)) { stock.push(cell); continue; }
      const key = SA.invKey(cell.id, cell.mt || 1);
      if (d.inv[key] > 0 && --d.inv[key] <= 0) delete d.inv[key];
    }
    d.stockCells = stock;
    for (const key in d.inv) if (SA.isParkedPart(SA.parseKey(key).id)) delete d.inv[key];
    d.camp.mods = d.camp.mods.filter(id => !SA.isParkedPart(id));
    if (parked.vehicle) {
      // 从原始锚点返库，避免旧双足布局正规化时移出顶行的通用件被遗漏。
      const original = d.bipedArchive.vehicle;
      const cells = [...['body', 'side'].flatMap(layer => (original[layer] || []).flat()).filter(Boolean), ...(original.migrationStock || [])];
      for (const cell of cells) if (!SA.isParkedPart(cell))
        addInv(cell.id, !original.av && cell.id === 'armor' ? 2 : 1, cell.mt || 1, cell);
      const name = d.vehicle.name;
      d.vehicle = starterVehicle();
      d.vehicle.name = name;
    }
    Object.assign(d.uniqueClaims, parked.uniqueClaims);
    save();
  }
  // 模块表改动后的旧存档修正：副驾驶 → 联合驾驶舱；低于最低材料的（黄铜直射火炮）补到最低材料；开局的新模块补进商店
  function fixModules(s) {
    s.inv = s.inv && typeof s.inv === 'object' ? s.inv : {};
    s.stockCells = Array.isArray(s.stockCells) ? s.stockCells : [];
    const oldAux = { scope: 'periscope', loader: 'autoloader', gyro: 'gyroscope', ranger: 'rangefinder' };
    // 取消以太+1（7 阶）后，将旧存档中超过最高阶（6 阶以太合金）的部件平滑降回 6 阶，并自动退还多余的以太结晶。
    let refundAether = 0;
    SA.V.each(s.vehicle, (cell, r, c, layer) => {
      if ((cell.mt || 1) > SA.MAT_MAX) refundAether += (cell.mt - SA.MAT_MAX);
      // 旧存档的驾驶舱槽位迁移为库存中的 1×1 实体模块。
      for (const old of cell.aux || []) if (oldAux[old]) s.inv[oldAux[old]] = (s.inv[oldAux[old]] || 0) + 1;
      delete cell.aux;
      if (!SA.fixCell(cell)) s.vehicle[layer][r][c] = null;
    });
    const inv = {};
    for (const k in s.inv) {
      const p = SA.parseKey(k);
      const count = Number(s.inv[k]) || 0;
      if (count > 0 && p.mt > SA.MAT_MAX) refundAether += (p.mt - SA.MAT_MAX) * count;
      const f = SA.fixKey(k);
      if (f && count > 0) inv[f] = (inv[f] || 0) + count;
    }
    s.inv = inv;
    if (refundAether > 0) {
      s.ingots = s.ingots && typeof s.ingots === 'object' ? s.ingots : {};
      s.ingots.aether = (s.ingots.aether || 0) + refundAether;
    }
    // 清掉旧实现把普通模块库存误算成唯一件的账本条目；旧支线记录只供存档兼容。
    for (const key of Object.keys(s.uniqueClaims)) if (!SA.uniqueByKey(key) && !s.bipedArchive?.uniqueClaims?.[key]) delete s.uniqueClaims[key];
    const cleanStock = [];
    for (const cell of s.stockCells) {
      if (!cell || typeof cell !== 'object') continue;
      const oldKey = SA.fixKey(SA.invKey(cell.id, cell.mt || 1));
      const fixed = SA.fixCell(cell);
      if (!fixed || !SA.MODULES[fixed.id]) continue;
      const newKey = SA.invKey(fixed.id, fixed.mt || 1);
      // 唯一件的固定材料纠正必须同时移动聚合计数，否则旧键会残留一件可再次取出的普通模块。
      if (oldKey && oldKey !== newKey && s.inv[oldKey] > 0) {
        if (--s.inv[oldKey] <= 0) delete s.inv[oldKey];
        s.inv[newKey] = (s.inv[newKey] || 0) + 1;
      }
      cleanStock.push(fixed);
    }
    s.stockCells = cleanStock;
    // 已持有的实例保留身份；普通观察镜、重装甲、四足和双足不再登记全局唯一。
    SA.V.each(s.vehicle, (cell) => {
      const rule = SA.uniqueRule(cell);
      if (rule) s.uniqueClaims[rule.key] = s.uniqueClaims[rule.key] || { mt: cell.mt || 1, source: 'legacy' };
    });
    for (const cell of s.stockCells) { const rule = SA.uniqueRule(cell); if (rule) s.uniqueClaims[rule.key] = s.uniqueClaims[rule.key] || { mt: cell.mt || 1, source: 'legacy' }; }
    for (const k in s.inv) {
      const p = SA.parseKey(k);
      if (s.inv[k] > 0 && SA.isUnique(p.id)) s.uniqueClaims[p.id] = s.uniqueClaims[p.id] || { mt: p.mt, source: 'legacy' };
    }
    // 唯一 Boss 装备（如圣堂压力核心）旧档去重：全存档（在车+库存）至多保留 1 件，多余件自动移除并按原价全额退还英镑。
    for (const id of Object.keys(SA.MODULES)) {
      if (!SA.MODULES[id]?.unique) continue;
      const rule = SA.uniqueByKey(id);
      const mounted = [];
      SA.V.each(s.vehicle, (cell, r, c, layer) => { if (cell.id === id) mounted.push({ layer, r, c, cell }); });
      mounted.sort((a, b) => (b.cell.lv || 0) - (a.cell.lv || 0) || (b.cell.hp || 0) - (a.cell.hp || 0));
      let kept = false;
      if (mounted.length) {
        kept = true;
        SA.fixCell(mounted[0].cell);
        for (let i = 1; i < mounted.length; i++) {
          const dup = mounted[i];
          s.vehicle[dup.layer][dup.r][dup.c] = null;
          s.money = (s.money || 0) + SA.cellValue(dup.cell);
        }
      }
      // 同步清理车体预设快照中超过 1 件的重复唯一 Boss 装备
      if (s.hulls?.vehicles) {
        for (const hv of Object.values(s.hulls.vehicles)) {
          if (!hv?.cells) continue;
          let seenInHull = false;
          hv.cells = hv.cells.filter(part => {
            if (part[3] !== id) return true;
            if (!seenInHull) { seenInHull = true; part[4] = Math.min(SA.MAT_MAX, Math.max(rule.mt, part[4] || rule.mt)); return true; }
            return false;
          });
        }
      }
      const stockIdx = [];
      s.stockCells.forEach((cell, idx) => { if (cell.id === id) stockIdx.push(idx); });
      let invTotal = 0;
      const invKeys = [];
      for (const k of Object.keys(s.inv)) {
        if (SA.parseKey(k).id === id && s.inv[k] > 0) { invTotal += s.inv[k]; invKeys.push(k); }
      }
      const totalStock = Math.max(invTotal, stockIdx.length);
      if (totalStock > 0) {
        const curCell = stockIdx.length ? s.stockCells[stockIdx[0]] : null;
        const keptMt = curCell ? Math.min(SA.MAT_MAX, Math.max(rule.mt, curCell.mt || rule.mt)) : rule.mt;
        const wantKey = SA.invKey(id, keptMt);
        const alreadyClean = !kept && totalStock === 1 && stockIdx.length === 1 && invKeys.length === 1 && invKeys[0] === wantKey && s.inv[wantKey] === 1 && curCell?.unique === rule.key;
        if (!alreadyClean) {
          let keptStockCell = null;
          if (!kept) {
            kept = true;
            const base = stockIdx.length ? s.stockCells[stockIdx[0]] : SA.newCell(id, rule.mt);
            keptStockCell = SA.fixCell(JSON.parse(JSON.stringify(base)));
            keptStockCell.unique = rule.key;
          }
          const removedStock = keptStockCell ? Math.max(0, totalStock - 1) : totalStock;
          if (removedStock > 0) s.money = (s.money || 0) + SA.cellValue(SA.newCell(id, rule.mt)) * removedStock;
          for (const k of invKeys) delete s.inv[k];
          s.stockCells = s.stockCells.filter(cell => cell.id !== id);
          if (keptStockCell) {
            s.stockCells.push(keptStockCell);
            s.inv[SA.invKey(id, keptStockCell.mt || rule.mt)] = 1;
          }
        } else {
          kept = true;
        }
      }
      if (kept) s.uniqueClaims[rule.key] = s.uniqueClaims[rule.key] || { mt: rule.mt, source: 'legacy' };
    }
    const C = s.camp;
    C.sideWins = C.sideWins && typeof C.sideWins === 'object' ? C.sideWins : {};
    C.feat = Array.isArray(C.feat) ? C.feat : [...(SA.CAMP_START?.feat || [])];
    const mods = [];
    for (const id of [...SA.CAMP_START.mods, ...(Array.isArray(C.mods) ? C.mods : [])]) {
      const f = SA.liveId(id);
      if (SA.MODULES[f] && !mods.includes(f)) mods.push(f);
    }
    C.mods = mods;
  }
  // 以读到的原串为基准，包含空槽和旧版未迁移的格式。另一页已推进、重开或删除时，
  // 旧页面不再持有写权。重新载入后再以新原件为准，设计车间和试车副本不参与竞争。
  function currentSave() {
    try {
      if (localStorage.getItem(KEY) === loadedRaw) return true;
    } catch { return false; }
    SA.UI?.toast?.(SA.Config.text('battle_view_speed_save_failed'));
    return false;
  }
  function save() {
    if (failedRaw !== null || !d) return false;
    if (workshopDraft) return true;
    if (migrating) { migrationDirty = true; return true; }
    try {
      const design = !!(SA.Camp && SA.Camp.isDesignMode && SA.Camp.isDesignMode());
      // 后台拼装台以预览身份载入，只允许独立设计键及其保存通知，退出设计模式仍不能写正式档。
      if (previewOnly && !design) return true;
      const key = design ? DESIGN_KEY : KEY;
      // 权限恢复后只允许填入确实为空的槽。已有存档须等正式读档，设计车间仍使用独立键。
      if (!design && !currentSave()) return false;
      const raw = JSON.stringify(d);
      localStorage.setItem(key, raw);
      if (!design) { unreadable = false; loadedRaw = raw; }
      // 设计车间只在一次实际写入成功后通知宿主；正式游戏的存档流程不变。
      if (design && typeof window.dispatchEvent === 'function' && typeof Event === 'function')
        window.dispatchEvent(new Event('sa-design-save'));
      return true;
    } catch (e) { /* 隐私模式 */ return false; }
  }
  function reset() { d = fresh(); save(); return d; }

  // 序战只用临时参赛车。结束后一次性取出起步四件，普通战绩、经济和车况均不接受序战结算。
  // phase 随正式存档保存，刷新后分别恢复序战、组装或已经开始的战役。
  function finishOpeningDuel() {
    if (d?.opening?.phase !== 'duel') return false;
    const parts = starterVehicle();
    d.vehicle = SA.V.create(parts.name);
    d.money = 0; d.debt = 0; d.bet = null;
    d.inv = {}; d.stockCells = [];
    SA.V.each(parts, cell => addInv(cell.id, 1, cell.mt || 1, cell));
    if (!d.camp.feat.includes('garage')) d.camp.feat.push('garage');
    d.opening.phase = 'build';
    return save();
  }

  // 只给还在前三场或尚未看完第三胜车间教学的新流程存档提供入口。
  function canSkipTutorial() {
    return !!d.opening && !d.opening.skipped && !SA.Camp.isDesignMode() &&
      (SA.Camp.inPasture() || (SA.Camp.crownWins() === 3 && !d.camp.leagueIntro));
  }

  // 取用这辆车和库存里的实物，按教学中的参考位置装好炮、甲片和水罐。
  // 中途读档若玩家已自行改过布局，保留原车，剩余奖励照常入库。
  function fitTutorialCar() {
    const layout = SA.V.layout(starterVehicle()).b;
    const gun = layout.find(part => part[2] === 'mg_s');
    const [r, c] = gun;
    gun[2] = 'plate';
    layout.push([r - 1, c, 'cannon_s'], [r - 2, c, 'tank_s']);
    const current = SA.V.layout(d.vehicle);
    if (current.s.length || current.b.some(([y, x, id]) =>
      !(id === 'mg_s' && y === r && x === c) && !layout.some(([row, col, part]) => y === row && x === col && id === part))) return;
    if (layout.some(([y, x, id]) => d.vehicle.body[y][x]?.id !== id && !d.inv[SA.invKey(id, 1)])) return;
    const v = SA.V.create(d.vehicle.name);
    const mg = d.vehicle.body[r][c];
    if (mg?.id === 'mg_s') addInv(mg.id, 1, mg.mt, mg);
    for (const [y, x, id] of layout) {
      const old = d.vehicle.body[y][x];
      SA.V.mount(v, old?.id === id ? old : takeStock(id, 1), y, x);
    }
    d.vehicle = v;
    SA.Camp.syncLim();
  }

  // 跳过只补未领的首胜奖金、实物和权限，不伪造战报、战绩或声望。
  // 用存档副本一次写入，避免保存失败后重试再次领钱。
  function skipTutorial() {
    if (!canSkipTutorial()) return false;
    const previous = d;
    d = JSON.parse(JSON.stringify(previous));
    // 序战前的四件仍在车上，初始余额与正常进入组装时一样归零。
    if (d.opening.phase === 'duel') d.money = 0;
    for (let i = SA.Camp.crownWins(); i < 3; i++) {
      const stage = SA.Camp.current();
      SA.Camp.win(stage);
      claimUpgradePoints({ ...stage, mode: 'campaign', key: `${stage.ci},${stage.si}` }, `${stage.ci},${stage.si}`);
      if (stage.rewardMoney) d.money += stage.prize;
    }
    fitTutorialCar();
    d.opening = { phase: 'complete', skipped: true };
    d.camp.leagueIntro = true;
    d.news = SA.Config.text('league_qualifier_round', 1);
    checkLicenseProgress();
    if (save()) return true;
    d = previous;
    return false;
  }

  // 普通战役可以裸车冲撞。第一次组装要求有能开火的武器，避免漏装或挡住唯一的机枪。
  function openingReady(stats = SA.V.stats(d.vehicle)) {
    return stats.canDeploy && stats.weapons > 0 && !stats.blocked.length;
  }

  // 玩家重开只替换正式进度；设计模式拒绝调用，蓝图库和作者草稿均不在此处清理。
  function restartGame() {
    if (previewOnly || failedRaw !== null || SA.Camp?.isDesignMode?.()) return false;
    const previous = d;
    d = fresh();
    d.opening = { phase: 'duel' };
    if (save()) return true;
    d = previous;
    return false;
  }

  // 主动换车时逐件退回原车，保留每件的耐久、等级、唯一身份和外观；其余存档字段不动。
  function replaceWithStarter() {
    if (!d || !d.vehicle) throw new Error(SA.Config.text("state_6082495bfe0b"));
    SA.V.each(d.vehicle, cell => addInv(cell.id, 1, cell.mt || 1, cell));
    d.vehicle = starterVehicle();
    if (SA.Camp?.syncLim) SA.Camp.syncLim();
    save();
    return d.vehicle;
  }

  // 库存按「模块 + 材料」分开记：黄铜的键就是 id，其余是 id@材料（SA.invKey）
  function addInv(id, n = 1, mt = SA.buyMt(id), cell = null) {
    // 聚合数量与完整实例必须用同一合法键，旧高档蒸汽 / 低档喷火不能留下可重复取出的旧行。
    const item = cell ? SA.fixCell(JSON.parse(JSON.stringify(cell))) : SA.newCell(id, mt);
    id = item.id; mt = item.mt || 1;
    if (n < 0) { for (let i = 0; i < -n; i++) takeStock(id, mt); return; }
    // 唯一 Boss 装备库存中至多存在 1 件，并始终以完整实例落库。
    if (SA.MODULES[id]?.unique) {
      const k = SA.invKey(id, mt);
      if ((d.inv[k] || 0) >= 1 || d.stockCells.some(x => x.id === id)) return;
      d.inv[k] = 1;
      d.stockCells.push(JSON.parse(JSON.stringify(item)));
      return;
    }
    const k = SA.invKey(id, mt);
    d.inv[k] = (d.inv[k] || 0) + n;
    if (cell) for (let i = 0; i < n; i++) d.stockCells.push(JSON.parse(JSON.stringify(item)));
  }
  // 存档按种类和材料合计数量。车间传唯一键精确取件，null 指普通件，未指定时沿用唯一件优先。
  function stockOptions(id, mt) {
    const saved = d.stockCells.filter(x => x.id === id && (x.mt || 1) === mt);
    const plain = Math.max(0, (d.inv[SA.invKey(id, mt)] || 0) - saved.length);
    return [...saved.filter(x => SA.isUnique(x)), ...saved.filter(x => !SA.isUnique(x)), ...Array.from({ length: plain }, () => SA.newCell(id, mt))];
  }
  function takeStock(id, mt, uniqueKey) {
    if (!(d.inv[SA.invKey(id, mt)] > 0)) return null;
    const cell = stockOptions(id, mt).find(x => uniqueKey === undefined || (SA.uniqueRule(x)?.key || null) === uniqueKey);
    if (!cell) return null;
    const at = d.stockCells.indexOf(cell);
    if (at >= 0) d.stockCells.splice(at, 1);
    const k = SA.invKey(id, mt);
    if (--d.inv[k] <= 0) delete d.inv[k];
    return cell;
  }
  // 取库存里该模块最高材料的一件，供车体默认预设和缺件补装使用。
  function takeAvailableHullPart(id) {
    const mts = [];
    for (const key in d.inv) { const p = SA.parseKey(key); if (p.id === id && d.inv[key] > 0) mts.push(p.mt); }
    const mt = Math.max(...mts, 0);
    return mt ? takeStock(id, mt) : null;
  }
  const hullList = () => SA.V.hullList?.() || [];
  const hullInfo = id => hullList().find(hull => hull.id === id) || null;
  const hullUnlocked = id => !!hullInfo(id) && !!d.hulls?.unlocked?.includes(id);
  const hullPrice = id => {
    const hull = hullInfo(id);
    if (hull?.free) return 0;
    const base = Number.isFinite(Number(hull?.price))
      ? Number(hull.price)
      : ({ 1: 140, 2: 280, 3: 440, 4: 650 }[hull?.tier || 1] ?? 180);
    const disc = Math.min(0.4, Math.max(0, upgradeEffect('buyDiscount')));
    return Math.max(1, Math.round(base * (1 - disc)));
  };
  // 检查指定关号的敌人是否已被击败（用于高阶车体解锁购买资格）。
  function stageNumberBeaten(stageNum) {
    if (stageNum <= 0) return true;
    if (SA.Camp?.done?.()) return true;
    const chs = SA.CAMPAIGN || [];
    for (let ci = 0; ci < chs.length; ci++) {
      const stages = chs[ci]?.stages || [];
      for (let si = 0; si < stages.length; si++) {
        if (stages[si]?.challenge?.number === stageNum) return !!SA.Camp?.beaten?.(ci, si);
      }
    }
    return false;
  }
  // 车体购买前检查出厂标配零件是否已拥有或解锁购买（boilerMax 是规格上限，不作为购买门槛）。
  function hullMissingUnlocks(id) {
    const hull = hullInfo(id);
    if (!hull || hull.free) return [];
    const required = [...new Set((hull.defaultPreset?.modules || []).filter(Boolean))];
    const owned = partId => {
      let mounted = false;
      if (d?.vehicle) SA.V.each(d.vehicle, cell => { if (cell.id === partId) mounted = true; });
      return mounted || (d?.inv ? invCount(partId) > 0 : false) || (d?.stockCells || []).some(cell => cell.id === partId);
    };
    const shop = SA.Camp?.shopMods?.();
    return required.filter(partId => !owned(partId)
      && !(shop instanceof Set ? shop.has(partId) : d?.camp?.mods?.includes(partId)));
  }
  // 按击败敌人进度逐步解锁可购买的车体框架（打完敌人解锁购买资格，不直接免费拥有）。
  function hullVisible(id) {
    const hull = hullInfo(id);
    if (!hull) return false;
    if (hullUnlocked(id)) return true;
    if (hull.free) return !!SA.Camp?.done?.();
    if (!SA.Camp?.has?.('shop')) return false;
    const gates = Array.isArray(hull.unlockStages) ? hull.unlockStages : null;
    if (gates && gates.length) {
      if (!gates.some(n => stageNumberBeaten(n))) return false;
    } else {
      const wins = SA.Camp?.crownWins?.() || 0;
      const tierGate = { 1: 3, 2: 4, 3: 5, 4: 6 };
      if (!SA.Camp?.done?.() && wins < (tierGate[hull.tier || 1] ?? 6)) return false;
    }
    return hullMissingUnlocks(id).length === 0;
  }
  const visibleHullList = () => hullList().filter(hull => hullVisible(hull.id));
  function unlockHull(id) {
    if (!hullInfo(id)) return false;
    normalizeHulls();
    let changed = false;
    if (!d.hulls.unlocked.includes(id)) { d.hulls.unlocked.push(id); changed = true; }
    if (!d.hulls.purchased.includes(id)) { d.hulls.purchased.push(id); changed = true; }
    if (changed) save();
    return changed;
  }
  function buyHull(id) {
    const hull = hullInfo(id);
    buyHull.lastMissing = [];
    if (!hull || hull.free || hullUnlocked(id) || !SA.Camp?.has?.('shop')) return false;
    const missing = hullMissingUnlocks(id);
    buyHull.lastMissing = missing;
    if (missing.length) return false;
    const price = hullPrice(id);
    if (d.money < price) return false;
    d.money -= price;
    d.hulls.unlocked.push(id); d.hulls.purchased.push(id);
    save();
    return true;
  }
  function stashHullVehicle(v) {
    SA.V.each(v, cell => addInv(cell.id, 1, cell.mt || 1, cell));
  }
  function restoreHullBlueprint(saved, id, name) {
    const next = SA.V.create(name, id), missing = (saved.hullGhosts || []).map(x => ({ ...x }));
    SA.V.each(saved, (savedCell, r, c, layer) => {
      // 恢复原车须按身份取件。普通件显式传 null，不能被库存优先的同材质独特件替换。
      const uniqueKey = SA.uniqueRule(savedCell)?.key || null;
      const item = takeStock(savedCell.id, savedCell.mt || 1, uniqueKey);
      if (!item) { const old = missing.find(x => x.id === savedCell.id); if (old) old.count++; else missing.push({ id: savedCell.id, count: 1 }); return; }
      Object.assign(item, JSON.parse(JSON.stringify(savedCell)));
      delete item.workshopTrial;
      SA.fixCell(item);
      if (SA.V.boxInHull(next, r, c, SA.fp(item.id).w, SA.fp(item.id).h, item.id)) SA.V.mount(next, item, r, c);
      else {
        addInv(item.id, 1, item.mt || 1, item);
        const old = missing.find(x => x.id === item.id); if (old) old.count++; else missing.push({ id: item.id, count: 1 });
      }
    });
    next.hullGhosts = missing.filter(x => x.count > 0);
    return next;
  }
  // 切换车体：mode='saved' 恢复旧蓝图或默认标配；'preset' 按标准样式装配；'empty' 退回全部零件为空框自建；'keep' 保留当前全部零件直接切到新车体（不合规处进车间标红闪烁提醒）。
  function switchHull(id, mode = 'saved') {
    normalizeHulls();
    if (!hullUnlocked(id)) return false;
    const old = d.vehicle, oldId = old.hullId || 'rocket';
    let oldCount = 0;
    SA.V.each(old, () => oldCount++);
    if (oldCount > 0 && (oldId !== id || mode === 'saved')) d.hullBlueprints[oldId] = SA.V.clone(old);
    if (mode === 'keep') {
      const next = SA.V.clone(old);
      next.hullId = id;
      delete next.hullLegacy;
      next.hullGhosts = [];
      next.hullExpanded = hullExpandedList(id);
      d.vehicle = next;
      d.hullBlueprints[id] = SA.V.clone(next);
      save();
      return true;
    }
    const backupVehicle = SA.V.clone(old);
    const backupInv = JSON.parse(JSON.stringify(d.inv));
    const backupStock = JSON.parse(JSON.stringify(d.stockCells));
    stashHullVehicle(old);
    const saved = mode === 'saved' ? d.hullBlueprints[id] : null;
    let next;
    if (saved) next = restoreHullBlueprint(saved, id, old.name);
    else if (mode === 'empty') {
      next = SA.V.create(old.name, id);
      next.hullGhosts = [];
      d.hullBlueprints[id] = SA.V.clone(next);
    } else {
      next = SA.V.create(old.name, id);
      SA.V.applyHullPreset(next, id, { take: takeAvailableHullPart, release: item => addInv(item.id, 1, item.mt || 1, item) });
      let nextCount = 0;
      SA.V.each(next, () => nextCount++);
      // 若玩家缺少所有可用底盘导致标准预设完全无法装上，保留原车并安全回滚，绝不令车体变空白。
      if (nextCount === 0 && oldCount > 0) {
        d.vehicle = backupVehicle;
        d.inv = backupInv;
        d.stockCells = backupStock;
        return false;
      }
      d.hullBlueprints[id] = SA.V.clone(next);
    }
    next.hullExpanded = hullExpandedList(id);
    d.vehicle = next;
    save();
    return true;
  }
  function installHullPreset(id = d.vehicle.hullId) {
    if (!hullUnlocked(id)) return false;
    d.vehicle.hullId = id;
    SA.V.applyHullPreset(d.vehicle, id, { take: takeAvailableHullPart, release: item => addInv(item.id, 1, item.mt || 1, item) });
    d.hullBlueprints[id] = SA.V.clone(d.vehicle);
    save();
    return true;
  }
  // 一键购买并补装当前车体的缺件。库存已有的零件优先被预设使用，不能重复扣款。
  function buyHullMissing(id = d.vehicle.hullId) {
    if (!hullUnlocked(id) || d.vehicle.hullId !== id || !SA.Camp?.has?.('shop')) return false;
    const missing = d.vehicle.hullGhosts || [], bought = [];
    for (const item of missing) {
      for (let i = 0; i < (item.count || 0); i++) if (buy(item.id, 1)) bought.push(item.id);
    }
    if (!bought.length) return false;
    SA.V.applyHullPreset(d.vehicle, id, { take: takeAvailableHullPart, release: item => addInv(item.id, 1, item.mt || 1, item) });
    d.hullBlueprints[id] = SA.V.clone(d.vehicle);
    save();
    return true;
  }
  const invCount = (id) => Object.keys(d.inv).reduce((a, k) => a + (SA.parseKey(k).id === id ? d.inv[k] : 0), 0);
  // 从库存取出一个该模块，优先拿材料最好的；返回材料等级，没有就返回 0
  function takeBest(id) {
    let best = 0;
    for (const k in d.inv) { const p = SA.parseKey(k); if (p.id === id && d.inv[k] > 0) best = Math.max(best, p.mt); }
    if (best) addInv(id, -1, best);
    return best;
  }
  const addIngots = (map) => { for (const k in map || {}) d.ingots[k] = (d.ingots[k] || 0) + map[k]; };
  // 首胜和缴获共用唯一件账本，重复调用不会发出第二件。
  function hasUnique(key) { return !!(d.uniqueClaims && d.uniqueClaims[key]); }
  function claimUnique(key, mt, source = 'salvage') {
    if (hasUnique(key)) return false;
    d.uniqueClaims[key] = { mt: mt || SA.uniqueByKey(key)?.mt || 5, source, at: Date.now() };
    return true;
  }

  // 银行：主线胜利或参加锦标赛时，未还清的债务按规则计息。
  const loanCap = () => ECON.loanCap + Math.round(Math.max(0, upgradeEffect('loanCap')));
  const interestRate = () => ECON.interestRate * (1 - Math.min(0.75, Math.max(0, upgradeEffect('interestCut'))));
  const prizeWithSponsor = (amount) => {
    if (!(amount > 0)) return 0;
    const bonus = Math.min(0.7, Math.max(0, upgradeEffect('prizeBonus')));
    return Math.round(amount * (1 + bonus));
  };
  // 未开放银行时没有可借额度；旧档缺失债务按零处理。
  const loanRoom = () => SA.Camp.has('bank') ? Math.max(0, loanCap() - (Math.max(0, Number(d?.debt) || 0))) : 0;
  function borrow(n) {
    const req = Number(n);
    if (!Number.isFinite(req) || req <= 0 || req > loanRoom()) return false;
    d.debt = Math.max(0, Math.round(((Number(d.debt) || 0) + req) * 100) / 100);
    d.money = Math.round(((Number(d.money) || 0) + req) * 100) / 100;
    save();
    return true;
  }
  // 买下 n 个模块进库存
  function buy(id, n = 1) {
    if (!buyable(id)) return false;
    const cost = SA.buyPrice(id) * n;
    if (d.money < cost) return false;
    d.money -= cost; addInv(id, n, SA.buyMt(id));
    return true;
  }

  // 四面八方扩散技能树：节点来自 rules.json，支持 1~5 级整数等级，旧版布尔存档自动退点重配。
  function upgradeNodeList(branch = null) {
    const tree = SA.RULES.upgradeTree || {};
    const branches = branch ? [branch] : ['workshop', 'driver'];
    return branches.flatMap(b => (tree[b + 'Nodes'] || []).map(node => ({ ...node, branch: b })));
  }
  function normalizeUpgrades() {
    const saved = d.upgrades || {};
    let refundedLegacy = 0;
    d.upgrades = { workshop: {}, driver: {} };
    for (const branch of ['workshop', 'driver']) {
      const nodes = upgradeNodeList(branch);
      const byId = new Map(nodes.map(n => [n.id, n]));
      const src = Array.isArray(saved[branch])
        ? Object.fromEntries(saved[branch].map(id => [id, true]))
        : saved[branch] || {};
      for (const [id, val] of Object.entries(src)) {
        if (!val) continue;
        const node = byId.get(id);
        if (node && typeof val === 'number' && val > 0) {
          d.upgrades[branch][id] = Math.min(node.maxLv || 5, Math.floor(val));
        } else {
          refundedLegacy += typeof val === 'number' && val > 0 ? Math.floor(val) : 1;
        }
      }
    }
    if (refundedLegacy > 0) d.upgradePoints = (Number(d.upgradePoints) || 0) + refundedLegacy;
  }
  function upgradeNodes(branch = null) {
    return upgradeNodeList(branch);
  }
  function upgradeTree() {
    const tree = JSON.parse(JSON.stringify(SA.RULES.upgradeTree || {}));
    return { ...tree, owned: JSON.parse(JSON.stringify(d.upgrades || { workshop: {}, driver: {} })) };
  }
  function upgradeLevel(branch, id) {
    return Math.max(0, Math.floor(Number(d?.upgrades?.[branch]?.[id]) || 0));
  }
  function upgradeNodeUnlocked(branch, node) {
    if (!node) return false;
    const reqs = Array.isArray(node.req) ? node.req : (node.requires ? [node.requires] : []);
    if (!reqs.length) return true;
    const needLv = Math.max(1, Number(node.reqLv) || 1);
    return reqs.some(rid => upgradeLevel(branch, rid) >= needLv);
  }
  function upgradeEffect(key) {
    if (!d) return 0;
    let total = 0;
    for (const node of upgradeNodeList()) {
      const lv = upgradeLevel(node.branch, node.id);
      if (lv > 0 && node.perLv?.[key]) total += Number(node.perLv[key]) * lv;
    }
    return total;
  }
  function buyUpgrade(branch, id) {
    if (!['workshop', 'driver'].includes(branch)) return false;
    const node = upgradeNodeList(branch).find(item => item.id === id);
    if (!node) return false;
    const curLv = upgradeLevel(branch, id);
    const maxLv = Math.max(1, Number(node.maxLv) || 5);
    const cost = Math.max(1, Number(node.cost) || 1);
    if (curLv >= maxLv || !upgradeNodeUnlocked(branch, node) || d.upgradePoints < cost) return false;
    d.upgradePoints -= cost;
    d.upgrades[branch][id] = curLv + 1;
    save();
    return true;
  }
  // 驾驶员线洗点全额返还专精点。保留此接口兼容既有测试，工坊界面的统一洗点使用 resetAllUpgrades。
  function resetDriverUpgrades() {
    const owned = d.upgrades?.driver || {};
    let refund = 0;
    for (const node of upgradeNodeList('driver')) {
      const lv = Math.max(0, Math.floor(Number(owned[node.id]) || 0));
      if (lv > 0) refund += lv * Math.max(1, Number(node.cost) || 1);
    }
    if (!refund && !Object.keys(owned).length) return false;
    d.upgradePoints += refund;
    d.upgrades.driver = {};
    save();
    return true;
  }
  // 统一洗点：同时重置工坊线与驾驶员线，全额返还两条线已消耗的专精点。
  function resetAllUpgrades() {
    let refund = 0, had = false;
    for (const branch of ['workshop', 'driver']) {
      const owned = d.upgrades?.[branch] || {};
      for (const node of upgradeNodeList(branch)) {
        const lv = Math.max(0, Math.floor(Number(owned[node.id]) || 0));
        if (lv > 0) { refund += lv * Math.max(1, Number(node.cost) || 1); had = true; }
      }
      if (Object.keys(owned).length) had = true;
    }
    if (!had) return false;
    d.upgradePoints += refund;
    d.upgrades = { workshop: {}, driver: {} };
    save();
    return true;
  }

  // 按出战条目计算首胜专精点（全流程总产出约 100 点，单个 Boss 最多给 3 点）：
  // 商业赛、友谊赛、终局锦标赛不给点；教程前 3 场 1 点；海选 2 点；荣誉精英与支线普通场 2 点；所有 Boss 与冠军晋级战 3 点。
  function stageUpgradePointReward(entry) {
    const item = typeof entry === 'string' ? { key: entry } : (entry || {});
    const key = item.key || item.stageKey;
    const mode = item.mode || (item.qualifier != null ? 'qualifier' : item.sideId ? 'side'
      : String(key || '').startsWith('qualifier:') ? 'qualifier'
      : String(key || '').startsWith('side:') ? 'side' : null);
    if (['commercial', 'friendly', 'tournament'].includes(mode)) return 0;
    if (mode === 'qualifier' || item.qualifier != null) return 2;
    const challenge = item.challenge || {};
    const isBoss = !!(item.boss || challenge.boss);
    if (item.honorExtra || String(key || '').startsWith('honor:')) return isBoss ? 3 : 2;
    if (mode === 'side' || item.sideId || String(item.key || '').startsWith('side:')) return isBoss ? 3 : 2;
    const number = Number(item.number ?? challenge.number);
    const category = item.category || SA.Camp?.category?.(number);
    if (category === 'elite') return isBoss ? 3 : 2;
    if (category !== 'camp') return 0;
    const promotionStage = Number.isFinite(number) && number > 3 && SA.RULES.league?.camp?.includes(number);
    return (isBoss || item.promotion != null || challenge.promotion != null || promotionStage) ? 3 : 1;
  }
  const upgradePoints = () => Math.max(0, Number(d?.upgradePoints) || 0);
  function claimUpgradePoints(entry, sourceKey) {
    const reward = stageUpgradePointReward(entry);
    const key = sourceKey || entry?.key || entry?.stageKey;
    if (!reward || !key) return 0;
    d.upgradePointGrants ||= {};
    const prev = d.upgradePointGrants[key] != null
      ? Number(d.upgradePointGrants[key])
      : (d.upgradePointSources.includes(key) ? 1 : 0);
    const delta = Math.max(0, reward - prev);
    if (!delta) return 0;
    if (!d.upgradePointSources.includes(key)) d.upgradePointSources.push(key);
    d.upgradePointGrants[key] = prev + delta;
    d.upgradePoints += delta;
    return delta;
  }

  // 赛会保修和车间报价共用同一折扣基数，只有最终应付额向上取整。
  const repairQuote = (cell, lost) => lost * SA.buildCost(cell) * SA.repairRate(cell.id) *
    (1 - Math.min(0.8, Math.max(0, upgradeEffect('repairDiscount'))));
  function repairCost(cell) {
    if (SA.Camp && SA.Camp.isDesignMode && SA.Camp.isDesignMode()) return 0;
    // 整件报废按全额损伤算，修理不重复收取武器的市场溢价。
    const lost = 1 - Math.max(0, cell.hp) / SA.V.maxHp(cell);
    return lost <= 0 ? 0 : Math.max(1, Math.ceil(repairQuote(cell, lost)));
  }

  // 车手和签位固定，按实际赛季轮换座驾。只取名单时不拼装整辆车，重试与读档也不会换签。
  function tourFoe(i = d.round) {
    const list = SA.OPPONENTS || [];
    const idx = list.length ? Math.max(0, Math.min(list.length - 1, Math.floor(Number(i) || 0))) : 0;
    const raw = list[idx] || { name: '?', rows: [], sides: [], prize: 0, variants: [] };
    const { variants = [], ...base } = raw;
    const season = Math.max(1, Math.floor(Number(d?.season) || 1));
    const slot = (season - 1) % (variants.length + 1);
    return { ...base, terrain: SA.TERRAIN_ORDER?.[idx] || 'flat', ...variants[slot - 1],
      rival: 'tour:' + idx + (slot ? ':' + slot : '') };
  }

  // 材料、耐久和奖金按原有赛季上限增长。到达上限后继续换车、换场地。
  function opponent(i = d.round) {
    const list = SA.OPPONENTS || [];
    const idx = list.length ? Math.max(0, Math.min(list.length - 1, Math.floor(Number(i) || 0))) : 0;
    const o = tourFoe(idx);
    const curSeason = Math.max(1, Math.floor(Number(d?.season) || 1));
    const season = Math.min(curSeason, TOUR.lastGrowthSeason);
    const mt = Math.min(SA.MAT_MAX, TOUR.materialSeasonOffset + season);
    const mul = 1 + Math.max(0, season - TOUR.extraHpAfterSeason) * TOUR.extraHpPerSeason;
    const v = SA.V.fromAscii(o.name, o.rows, o.sides, mt);
    const slot = (curSeason - 1) % ((list[idx]?.variants || []).length + 1);
    SA.V.assignHull?.(v, 'tour:' + idx + (slot ? ':v' + (slot - 1) : ':base'));
    v.isEnemy = true;
    return { ...o, index: idx, hpMul: mul, mt, prize: Math.round(o.prize * (TOUR.prizeBaseMultiplier + (season - 1) * TOUR.prizePerSeason)), vehicle: v };
  }

  // 赔率只记录当前签位的真打连败。换车或换签时清掉上一签，避免把强车风险带到弱车。
  const betTargetKey = (value) => String(value?.targetKey ?? value?.rival ?? value?.key ?? value?.name ?? 'unknown');
  // 赔率：对手/我方评分比叠加连胜降赔与当前签位连败翻盘加成，基础上限为 2.0 倍。
  function betCap() {
    const bet = SA.Config.get('rules').bet || {};
    const base = bet.baseCap || 100, per = bet.capPerNode || 50, max = bet.maxAmount || 500;
    return Math.min(max, base + commercialNode().step * per + upgradeEffect('betCap'));
  }
  function odds(ev, hpMul = 1) {
    const me = SA.V.stats(d.vehicle).rating;
    const them = SA.V.stats(SA.V.battleCopy(ev, hpMul, true)).rating;
    const ratio = Math.max(0.35, Math.min(1.8, them / Math.max(1, me)));
    const baseProfit = Math.max(0.06, (TOUR.oddsBase - 1) + ratio * TOUR.oddsRatingFactor);
    const rec = d.betRecord || { winStreak: 0, lossByTarget: {} }, targetKey = betTargetKey(ev);
    let profit = baseProfit;
    if (rec.winStreak > 0) profit = baseProfit / (1 + rec.winStreak * (TOUR.oddsWinDecay ?? 0.55));
    else if (rec.targetKey === targetKey && rec.lossByTarget?.[targetKey] > 0)
      profit = baseProfit + Math.min(4, rec.lossByTarget[targetKey]) * (TOUR.oddsLossBoost ?? 0.42);
    const cap = 2 + Math.min(1.0, Math.max(0, upgradeEffect('oddsCap')));
    return Math.max(TOUR.oddsMinimum, Math.min(cap, +(1 + profit).toFixed(2)));
  }

  // 提示金额的格式与原界面一致，结算规则不依赖 DOM。
  const formatMoney = (n) => `£${Math.round(n).toLocaleString()}`;

  // 蓝图库独立存储与应用规则；重置主存档时仍保留蓝图。
  const Blueprints = (() => {
    const M = SA.MODULES;
  const KEY = 'steam_arena_blueprints_v1';   // 独立于存档，SA.reset() 不会清掉
  const d = () => SA.S.d;
  const money = formatMoney;

  function mine() {
    try {
      const list = JSON.parse(localStorage.getItem(KEY));
      if (!Array.isArray(list)) return [];
      // 旧存档可能已导入坏迁移退库项；读时隔离污染，不因单张坏蓝图卡住整个列表。
      return list.filter(bp => bp && typeof bp === 'object' && !Array.isArray(bp) && SA.V.validLayout({ ...bp, ms: [] }))
        .map(bp => ({ ...bp, ms: (Array.isArray(bp.ms) ? bp.ms : []).filter(SA.V.validStockCell) }));
    } catch (e) { return []; }
  }
  // 本机拒绝写入或空间不足时，车间保留原列表，不能把失败的写入提示为已保存。
  function store(list) {
    if (previewOnly) return false;
    try { localStorage.setItem(KEY, JSON.stringify(list)); return true; }
    catch (e) { return false; }
  }

  // 最近胜车与手工蓝图库分键保存。去重只比较构筑，不比较改名、时间和损伤。
  const RECENT = KEY + '_recent';
  function recent() {
    try {
      const rows = JSON.parse(localStorage.getItem(RECENT));
      return Array.isArray(rows) ? rows.filter(bp => typeof bp?.name === 'string' && Array.isArray(bp.b) && SA.V.validLayout(bp)).slice(0, 5) : [];
    } catch (_) { return []; }
  }
  function remember(v) {
    if (previewOnly || !v || SA.dev?.garageEnabled) return false;
    const layout = SA.V.layout(v);
    if (!layout.b.length || !SA.V.validLayout(layout)) return false;
    const signature = p => JSON.stringify([p.hullId, p.b, p.s, p.wo]);
    const key = signature(layout), list = recent().filter(bp => signature(bp) !== key);
    list.unshift({ name: v.name || '', ...layout, at: Date.now() });
    try { localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 5))); return true; }
    catch (_) { return false; }
  }

  // 八辆试验车按子格组装。只在开发者主动解锁或进入设计模式后创建，不混入可改名、删除的玩家列表。
  // 用现有模块名标识各样车，跟随当前语言。图纸本身不携带强化、耐久或库存。
  function presets() {
    if (SA.RELEASE || !SA.dev?.garageEnabled) return [];
    const back = { f: -1, group: 2, autoDefend: true }, sky = { group: 3, autoDefend: true };
    const frame = [[8, 3, 'water'], [8, 5, 'boiler'], [9, 7, 'helmet'], [10, 4, 'track'], [10, 6, 'track'], [10, 8, 'track']];
    const pair = [[8, 3, 'water'], [8, 5, 'boiler'], [8, 7, 'cockpit_pair'], [10, 4, 'track'], [10, 6, 'track'], [10, 8, 'track']];
    const rows = [
      ['quad', [[8, 4, 'tank_tall'], [8, 5, 'boiler'], [9, 7, 'helmet'], [8, 8, 'mg2'], [10, 6, 'quad']]],
      ['cannon', [...frame, [8, 8, 'cannon'], [10, 2, 'armor_heavy']]],
      ['bucket', [...frame, [8, 8, 'armor_heavy'], [7, 8, 'cannon_m'], [10, 2, 'armor_heavy'], [10, 10, 'bucket']]],
      ['mortar', [...frame, [8, 8, 'mortar'], [10, 2, 'armor_heavy']]],
      ['mg2', [...frame, [8, 8, 'cannon', { group: 1 }], [8, 1, 'mg2', back], [6, 5, 'mg2', sky], [6, 3, 'boiler'], [10, 2, 'track']]],
      ['cockpit_pair', [...pair, [8, 8, 'cannon', { group: 1 }], [8, 1, 'mg2', back], [10, 2, 'armor_heavy'], [6, 5, 'boiler']]],
      ['steamjet', [...pair, [8, 8, 'steamjet'], [9, 8, 'flamer'], [10, 10, 'bucket']]],
      ['cannon_heavy', [...pair, [8, 8, 'cannon_heavy', { group: 1 }], [8, 1, 'mg2', back], [6, 8, 'mg2', sky],
        [6, 6, 'mortar', { group: 1 }], [5, 3, 'boiler_l'], [10, 2, 'armor_heavy'], [10, 10, 'bucket']]],
    ];
    return rows.map(([id, b], index) => ({
      name: (index + 1) + ' · ' + M[id].name, source: 'dev',
      layout: SA.V.layout(SA.V.fromLayout('', { b, s: [], hullId: 'royal_free_frame', g: 2, a: 2, pv: 2 })),
    }));
  }
  function candidates() {
    const entry = source => bp => ({ name: bp.name, layout: bp, source });
    return [...mine().map(entry('mine')), ...recent().map(entry('recent')), ...presets()];
  }
  // 僚机不从玩家库存取件，也不把战斗副本的战损写回。无效旧蓝图仍可在车间修正。
  function wingman(entry) {
    if (!entry || !SA.V.validLayout(entry.layout) || typeof entry.name !== 'string') return null;
    // 来源和车名都能被分享者改写。普通档按装车时相同的车体、库存和解锁规则审核，不能靠改来源越级。
    // 这里只取换装计划里的裸车，不执行采购、退库或转移升级，战损也不会回写这张图纸。
    let v;
    if (entry.source === 'dev') {
      if (SA.RELEASE || !SA.dev?.garageEnabled) return null;
      v = SA.V.fromLayout(entry.name, entry.layout);
    } else {
      if (entry.layout.hullId && !hullUnlocked(entry.layout.hullId)) return null;
      const p = plan(entry.layout);
      if (p.blocked.length || p.requests.some(({ cell }) => !buyable(cell.id) &&
          !p.pool[p.identity(cell)]?.length && !p.stock[p.identity(cell)]?.length)) return null;
      if (p.requests.some(({ cell }) => cell.chassisVariant && !unlockedChassisVariants(cell.id)
          .some(option => option.key === cell.chassisVariant && option.unlocked))) return null;
      v = p.target; v.name = entry.name;
    }
    if (!SA.V.stats(v).canDeploy || !SA.V.weaponGroups(v).some(g => !g.allBlocked)) return null;
    return SA.V.repairedCopy(v);
  }

  // 快存只新增，不覆盖。同一车名下删掉旧方案后，跳过仍由其他蓝图占用的编号。
  function save(name) {
    const list = mine();
    if (!name) {
      let n = list.length + 1;
      do { name = SA.Config.text('editor_37c6dc463bb6', d().vehicle.name, n++); }
      while (list.some(bp => bp.name === name));
    }
    list.unshift({ name, ...SA.V.layout(d().vehicle), at: Date.now() });
    return store(list) ? name : null;
  }
  function overwrite(i) {
    const list = mine();
    Object.assign(list[i], SA.V.layout(d().vehicle), { at: Date.now() });
    return store(list);
  }
  function del(i) { const list = mine(); list.splice(i, 1); return store(list); }
  function rename(i, name) { const list = mine(); if (!list[i]) return false; list[i].name = name; return store(list); }

  // 应用蓝图要花多少钱：优先复用车上的模块（受损的先用上，保留原耐久），再用库存，最后补买
  // 保留件不可通过旧蓝图补购；封存件连已持有实例也不能重新应用。
  const parkedPart = cell => !SA.Camp?.isDesignMode?.() && SA.isParkedPart(cell);
  const blockedPurchase = id => parkedPart(id) || SA.Camp.reserved(id) || SA.minMt(id) > SA.Camp.maxMat() ||
    ((SA.isCockpit(id) || ['steamjet', 'flamer'].includes(id)) && !SA.S.buyable(id));
  function plan(bp, opts = null) {
    const target = SA.V.fromLayout(d().vehicle.name, bp);
    const curHullId = d().vehicle?.hullId;
    const keepHull = !!(opts?.keepHull || (target.hullId && !target.hullLegacy && !hullUnlocked(target.hullId)));
    if (keepHull && curHullId) {
      target.hullId = curHullId;
      delete target.hullLegacy;
      target.hullExpanded = hullExpandedList(curHullId);
    } else if (target.hullId && !target.hullLegacy) {
      target.hullExpanded = hullExpandedList(target.hullId);
    }
    const requests = [];
    SA.V.each(target, (cell, r, c, layer) => requests.push({ cell, r, c, layer }));
    // 旧蓝图放不下的加压舱仍计入需求，应用后留在库存；分享蓝图不会凭空赠送这些零件。
    for (const cell of target.migrationStock || []) requests.push({ cell, stock: true });
    const identity = cell => SA.uniqueRule(cell)?.key || cell.id;
    const need = {}, kinds = {};
    for (const { cell } of requests) { const key = identity(cell); need[key] = (need[key] || 0) + 1; kinds[key] = cell; }
    const pool = {};
    let scrap = 0;
    const blocked = [];
    SA.V.each(d().vehicle, (cell) => {
      if (cell.hp <= 0) scrap += Math.round(SA.cellValue({ id: cell.id, mt: cell.mt }) * ECON.scrapRate);
      else { const key = identity(cell); (pool[key] = pool[key] || []).push(cell); }
    });
    // 车上的同款模块：材料好的先用，同材料里受损的先用上（保留原耐久）
    for (const id in pool) pool[id].sort((a, b) => (b.mt || 1) - (a.mt || 1) || a.hp / SA.V.maxHp(a) - b.hp / SA.V.maxHp(b));
    const buy = {}, stock = {};
    let buyCost = 0, fixCost = 0;
    for (const key in need) {
      const cell = kinds[key], id = cell.id;
      stock[key] = [];
      for (let mt = SA.MAT_MAX; mt >= 1; mt--) stock[key].push(...stockOptions(id, mt).filter(x => identity(x) === key));
      const miss = Math.max(0, need[key] - (pool[key] || []).length - stock[key].length);
      if (parkedPart(cell)) blocked.push(SA.Config.text("state_6514d6c49044", `${M[id].name}`));
      else if (miss && SA.isUnique(cell)) blocked.push(SA.Config.text("state_d1bd62c1d982", `${SA.uniqueRule(cell).name || M[id].name}`));
      else if (miss && blockedPurchase(id)) blocked.push(SA.Config.text("state_6514d6c49044", `${M[id].name}`));
      else if (miss) { buy[id] = (buy[id] || 0) + miss; buyCost += miss * SA.buyPrice(id); }
    }
    // 退库要修复受损件，未复用的升级按原规则折价。即使不扣款，也要在拆掉升级前让玩家确认。
    let upgradeRefund = 0;
    for (const id in pool) for (const cell of pool[id].slice(need[id] || 0)) {
      if (cell.hp < SA.V.maxHp(cell)) fixCost += SA.S.repairCost(cell);
      for (let k = 1; k <= (cell.lv || 0); k++) upgradeRefund += Math.round(SA.upCost(cell.id, k) * ECON.upgradeRefundRate);
    }
    const targetIssues = SA.V.issues(target).length;
    return { target, requests, identity, need, pool, stock, buy, buyCost, fixCost, scrap, upgradeRefund, blocked, cost: buyCost + fixCost, keepHull, targetIssues };
  }

  // 付款确认后按原计划组装，库存、回收款与车辆变更统一在逻辑层处理。
  function applyPlan(p) {
      if (p.blocked.length || p.requests.some(x => parkedPart(x.cell)) || Object.keys(p.buy).some(blockedPurchase)) return false;
      for (const id in p.buy) SA.S.addInv(id, p.buy[id], SA.buyMt(id));
      // 报价已经选好了要复用的实物。先给同一格的同款件留位，再用余下的补空位。
      // 只在报价选中的前几件里找，不能改变退库、维修、改装折价或旧蓝图迁移的账单。
      const remaining = { ...p.need };
      for (const req of p.requests) {
        if (req.stock) continue;
        const key = p.identity(req.cell), pool = p.pool[key];
        const i = pool?.indexOf(d().vehicle[req.layer][req.r][req.c]) ?? -1;
        if (i < 0 || i >= remaining[key]) continue;
        req.kept = pool.splice(i, 1)[0];
        remaining[key]--;
      }
      for (const { cell, r, c, layer, stock, kept } of p.requests) {
        const key = p.identity(cell), reuse = kept || p.pool[key]?.shift();
        const saved = !reuse && p.stock[key].shift();
        const item = reuse || takeStock(cell.id, saved ? saved.mt || 1 : SA.buyMt(cell.id), SA.uniqueRule(cell)?.key || null);
        SA.V.applyFireControl(item, cell);
        if (stock) addInv(item.id, 1, item.mt || 1, item);
        else p.target[layer][r][c] = item;
      }
      delete p.target.migrationStock;
      // 用不上的模块回库存；改装件按半价回收
      for (const id in p.pool) for (const cell of p.pool[id]) {
        const restored = SA.newCell(cell.id, cell.mt || 1);
        if (cell.unique) restored.unique = cell.unique;
        if (cell.look) restored.look = cell.look;
        if (cell.chassisVariant) restored.chassisVariant = cell.chassisVariant;
        if (cell.armorTrait) restored.armorTrait = cell.armorTrait;
        if (cell.refit) { restored.refit = cell.refit; restored.hp = SA.V.maxHp(restored); }
        SA.S.addInv(cell.id, 1, cell.mt || 1, SA.isUnique(cell) || cell.refit || cell.chassisVariant || cell.armorTrait ? restored : null);
      }
      d().money += p.scrap + p.upgradeRefund;
      d().vehicle = p.target;
      SA.Camp.syncLim();
      SA.S.save();
      return true;
  }

  // 导入分享码：存成自己的蓝图
  function importCode(code) {
    const v = SA.V.decode(code);
    if (!v) return null;
    const list = mine();
    list.unshift({ name: v.name, ...SA.V.layout(v), at: Date.now() });
    return store(list) ? v : false;
  }

  // 分享：只生成分享码，不写任何云端或本地上传记录。
  function share(bp) {
    const v = SA.V.fromLayout(bp.name, bp);
    return SA.V.encode(v);
  }

    return { save, overwrite, del, rename, mine, plan, applyPlan, importCode, share, recent, remember, presets, candidates, wingman };
  })();

  // 按档位将原额外挑战、重装/花园/深海及友谊赛全部奇观/传奇名车并入商业赛抽签池（原 0..11 槽位保持不变）。
  const COMMERCIAL_EXTRA_POOLS = [
    ['side:martha.1', 'side:martha.4', 'side:garden.1', 'tour:0:base', 'tour:0:v0', 'tour:0:v1', 'rig:viper'],
    ['side:martha.2', 'side:garden.2', 'side:garden.3', 'side:deep.1', 18, 'side:deep.2', 'side:martha.3',
      'tour:1:base', 'tour:1:v0', 'tour:1:v1', 'tour:3:base', 'tour:3:v0', 'tour:3:v1',
      'rig:bull', 'rig:punch', 'rig:nest', 'rig:barge', 'rig:stilts'],
    [25, 26, 31, 33, 'side:garden.4', 'side:garden.6', 'side:garden.5', 'side:martha.5',
      'tour:2:base', 'tour:2:v0', 'tour:2:v1', 'tour:4:base', 'tour:4:v0', 'tour:4:v1',
      'tour:5:base', 'tour:5:v0', 'tour:5:v1', 'rig:duet', 'rig:fist', 'rig:fang', 'rig:fort'],
  ];
  // 商业赛查签号只需要确认车谱存在。与实际造车共用来源查找，避免每查一签就装配整池车辆并逐车推算车体。
  function poolCarSource(id) {
    if (typeof id !== 'string') return null;
    if (id.startsWith('rig:')) {
      const rigId = id.slice(4);
      const rig = (SA.RULES.friendly?.rigs || []).find(r => r.id === rigId);
      return rig ? { rig } : null;
    }
    if (!id.startsWith('tour:')) return null;
    const [, idxStr, slot] = id.split(':');
    const idx = Number(idxStr), base = SA.OPPONENTS?.[idx];
    if (!base) return null;
    const isBase = !slot || slot === 'base';
    const vrIdx = isBase ? -1 : Number(String(slot).replace(/^v/, ''));
    const src = isBase ? base : base.variants?.[vrIdx];
    return src ? { idx, base, isBase, vrIdx, src } : null;
  }
  // 商业赛和荣誉赛真正取用车辆时再按本轮材料新建副本，不在签位间共享车况。
  function resolvePoolCar(id, overrideMt = null) {
    const source = poolCarSource(id);
    if (!source) return null;
    if (source.rig) {
      const spec = source.rig;
      const useSpec = overrideMt ? { ...spec, mt: overrideMt } : spec;
      const v = SA.V.showpiece(useSpec);
      v.isEnemy = true;
      return {
        name: v.name, vehicle: v, aim: 0.78, style: spec.style || 'balanced',
        pilot: SA.Config.text('rig_source'), terrain: 'flat', bounds: SA.CAMPAIGN[1].bounds,
      };
    }
    const { idx, base, isBase, vrIdx, src } = source;
    const defaultMt = Math.min(SA.MAT_MAX, (SA.RULES.tournament?.materialSeasonOffset || 3) + (isBase ? 1 : vrIdx + 2));
    const mt = overrideMt || defaultMt;
    const v = SA.V.fromAscii(src.name, src.rows, src.sides || [], mt, src.elite || [], src.subs || []);
    SA.V.assignHull?.(v, id);
    v.isEnemy = true;
    return {
      name: src.name, vehicle: v, aim: src.aim ?? base.aim ?? 0.8,
      style: src.style || base.style || 'balanced', tactic: src.tactic || base.tactic,
      pilot: base.pilot || '', blurb: src.blurb || base.blurb || '',
      terrain: src.terrain || SA.TERRAIN_ORDER?.[idx] || 'flat',
      bounds: SA.CAMPAIGN[Math.min(idx, SA.CAMPAIGN.length - 1)]?.bounds || SA.CAMPAIGN[1].bounds,
    };
  }
  // 玩家在冠军赛 / 荣誉赛击败的高级名车（含维多利亚女王号、差分机、铁甲圣堂、黄铜公爵、煤灰寡妇·复仇等）
  // 固定槽位并入商业赛抽签池，未击败前不参与抽签，击败后自动进入随机池，不额外制造新车。
  const COMMERCIAL_BEATEN_POOLS = [
    [],
    [6, 8, 9, 10, 12, 13, 15, 16, 19, 20, 21],
    [16, 22, 23, 24, 27, 28, 29, 30, 32, 34],
  ];
  const WOOTZ_MT = 5;
  function stageBeaten(number) {
    return SA.CAMPAIGN.some((ch, ci) => ch.stages.some((st, si) => !st.unfinished && st.challenge.number === number && SA.Camp.beaten(ci, si)));
  }
  function hullTierOf(v) {
    const h = SA.V.hullOf(v);
    return h ? (h.free ? 5 : (h.tier || 1)) : 1;
  }
  function minCommercialHullTier(tier) {
    const pTier = hullTierOf(d.vehicle);
    if (tier === 2) {
      if (pTier >= 4 || SA.Camp.done()) return 4;
      if (pTier >= 3) return 3;
      return 1;
    }
    if (tier === 1) {
      if (pTier >= 4 || SA.Camp.done()) return 3;
      if (pTier >= 3) return 2;
      return 1;
    }
    return 1;
  }
  function commercialExtras(tier) {
    const base = (COMMERCIAL_EXTRA_POOLS[tier] || []).filter(id => {
      if (typeof id === 'number') return SA.CAMPAIGN.some(ch => ch.stages.some(s => !s.unfinished && s.challenge.number === id));
      if (typeof id === 'string' && id.startsWith('side:')) return !!SA.Side?.find?.(id.slice(5))?.ep;
      return !!poolCarSource(id);
    });
    const seen = new Set([...(SA.RULES.league.commercial[tier]?.stages || []), ...base]);
    for (const num of COMMERCIAL_BEATEN_POOLS[tier] || []) {
      if (!seen.has(num) && SA.CAMPAIGN.some(ch => ch.stages.some(s => !s.unfinished && s.challenge.number === num))) {
        base.push(num);
        seen.add(num);
      }
    }
    return base;
  }
  function commercialSlotEligible(tier, slot) {
    const rule = SA.RULES.league.commercial[tier];
    const extraIdx = slot - rule.stages.length - rule.cars.length;
    if (extraIdx < 0) return true;
    const id = commercialId(tier, slot);
    const inStatic = (COMMERCIAL_EXTRA_POOLS[tier] || []).includes(id);
    if (inStatic) return true;
    return typeof id === 'number' ? stageBeaten(id) : true;
  }
  // 按车型记交手，不依赖胜负、显示语言或本轮抽签的材料。关卡车在不同赛事共用编号。
  function commercialId(tier, slot) {
    const rule = SA.RULES.league.commercial[tier];
    if (slot < rule.stages.length) return rule.stages[slot];
    const carIdx = slot - rule.stages.length;
    if (carIdx < rule.cars.length) return rule.cars[carIdx].name;
    const extras = commercialExtras(tier);
    return extras[carIdx - rule.cars.length] ?? rule.cars[0].name;
  }
  function commercialSpec(tier, slot) {
    const rule = SA.RULES.league.commercial[tier];
    const carIdx = slot - rule.stages.length;
    return carIdx >= 0 && carIdx < rule.cars.length ? rule.cars[carIdx] : null;
  }
  // 显影可以追溯全部战绩，避重只看最近已出过场的商赛车，不把海报上的待战签算进去。
  function recentCommercial(id) {
    return d.commercial?.some((draw, tier) => draw.recent.some(i => commercialId(tier, i) === id));
  }
  function metRival(id) {
    if (d.encounters?.[id]) return true;
    // 快进前三场只发放通关权益。没真正交手的教程车在商业赛中仍显示剪影。
    if (d.opening?.skipped && [1, 2, 3].includes(id)) return false;
    // 旧档只采信可证明已出场的记录，当前未打的签和仅解锁的关卡都不算。
    const q = d.camp.qualifiers;
    if (q?.draws.slice(0, q.wins).includes(id)) return true;
    if (recentCommercial(id)) return true;
    return typeof id === 'number' && SA.CAMPAIGN.some((chapter, ci) =>
      chapter.stages.some((stage, si) => stage.challenge.number === id && SA.Camp.beaten(ci, si)));
  }
  // 被拦下的开战不揭晓。商赛随本场票据一起写盘。
  function startRival(id, opts) {
    const started = SA.Battle.start(opts);
    if (started === false) return false;
    // 旧档已胜关卡可直接从胜场判定，重打时不另写一份记录。
    if ((!opts.commercial && opts.replay) || d.encounters?.[id]) return started;
    (d.encounters ||= {})[id] = true;
    if (!opts.commercial) save();
    return started;
  }

  // 商业赛的对手隐藏评分上限、材质上限与奖金上限随正式海选/冠军赛节点逐级解禁：
  // 未打海选前封顶在入门档且仅给少量毛毛雨奖金，防止刷商业赛变成十里坡剑神；每过一关海选或冠军赛解锁下一档。
  // 通关后或玩家已使用四级/自由车体时，解除旧 1180 隐藏分封顶，让高级商业赛能够紧跟玩家战力。
  function commercialNode() {
    const qWins = d.camp.qualifiers?.wins || 0;
    const cWins = Math.max(0, SA.Camp.crownWins() - 3);
    const step = qWins + cWins;
    const ratingCaps = [130, 185, 240, 310];
    const prizeCaps = [20, 35, 50, 75];
    const baseRatingCap = step < ratingCaps.length ? ratingCaps[step] : 310 + (step - 3) * 145;
    const basePrizeCap = step < prizeCaps.length ? prizeCaps[step] : 75 + (step - 3) * 45;
    const pRating = SA.V.stats(SA.V.repairedCopy(d.vehicle), { ratingOnly: true }).rating;
    const pHullTier = hullTierOf(d.vehicle);
    const uncapped = SA.Camp.done() || pHullTier >= 4;
    const ratingCap = uncapped ? Math.max(baseRatingCap, Math.round(pRating * 1.12)) : baseRatingCap;
    const prizeCap = SA.Camp.done() ? Math.max(basePrizeCap, Math.round(basePrizeCap + Math.max(0, pRating - baseRatingCap) * 0.14)) : basePrizeCap;
    const matCap = step < 3 ? 1 : Math.min(SA.MATS.length - 1, Math.max(1, SA.Camp.maxMat()));
    return { qWins, cWins, step, ratingCap, prizeCap, matCap, uncapped, pRating };
  }
  // 每档一张在售赛票。轮换顺序、改装部位随档保存，换页和刷新都不能重抽。
  // 首签只从专属车型中抽，随后和旧对手轮换。每轮抽尽，跨轮也避开最近四台。
  function commercialTarget(tier) {
    const recent = d.commercialRecord?.results || [];
    const rate = (2 + recent.filter(Boolean).length) / (4 + recent.length);
    const node = commercialNode();
    const playerRating = node.pRating;
    const effectiveRating = Math.min(playerRating, node.ratingCap);
    if (node.uncapped) {
      // 通关/高阶车体：高级商业赛目标隐藏分紧贴玩家（约 90%～103%），不虐待玩家；初/中级保持温和阶梯。
      const tierScale = [0.76, 0.88, 0.96][tier] ?? 0.9;
      const rateScale = [0.16, 0.16, 0.16][tier] ?? 0.16;
      const raw = effectiveRating * (tierScale + (rate - 0.5) * rateScale);
      return Math.min(playerRating * (tier === 2 ? 1.04 : 0.98), raw);
    }
    const tierScale = [0.86, 0.98, 1.08][tier] ?? 0.95;
    const rateScale = [0.28, 0.34, 0.38][tier] ?? 0.32;
    return Math.min(node.ratingCap * (1 + tier * 0.08), effectiveRating * (tierScale + (rate - 0.5) * rateScale));
  }
  function commercialDraw(tier, previous, relief = false) {
    const rule = SA.RULES.league.commercial[tier];
    const stock = rule.stages.length + rule.cars.length + commercialExtras(tier).length;
    const allEligible = Array.from({ length: stock }, (_, i) => i).filter(i => commercialSlotEligible(tier, i));
    const recent = previous ? [previous.slot, ...previous.recent].slice(0, 4) : [];
    let pool = previous?.pool.length ? previous.pool.filter(i => commercialSlotEligible(tier, i)) : allEligible.slice();
    // 新击败的冠军/精英车若已解锁但不在旧 pool 中，及时并入候选池，使玩家击败女王/冠军后可立即在商业赛遇到。
    if (previous?.pool.length) {
      for (const i of allEligible) {
        if (!pool.includes(i) && !recent.includes(i) && i >= rule.stages.length + rule.cars.length + (COMMERCIAL_EXTRA_POOLS[tier] || []).length) {
          pool.push(i);
        }
      }
    }
    if (!pool.length) pool = allEligible.slice();
    const minHull = minCommercialHullTier(tier);
    const metaOf = i => {
      const car = rivalCar(commercialId(tier, i), commercialSpec(tier, i));
      const hTier = hullTierOf(car.vehicle);
      const rating = SA.V.stats(car.vehicle, { ratingOnly: true }).rating;
      return { i, hTier, rating };
    };
    const byHull = (list, floor) => list.filter(x => x.hTier >= floor);
    const baseOptions = pool.filter(i => previous ? !recent.includes(i) : i >= rule.stages.length);
    // 海选期间，新开的商业赛票尽量绕开正要打或刚打完的签。旧票仍有效，
    // 本轮只剩相同号码时正常发出，保证池内车型都能出场。
    const draws = d.camp.qualifiers?.draws;
    const live = draws?.length && SA.Camp.crownWins() === 3 ? draws[draws.length - 1] : null;
    const other = baseOptions.filter(i => commercialId(tier, i) !== live);
    let choices = other.length ? other : baseOptions.length ? baseOptions : pool;
    let metas = choices.map(metaOf);
    // 按玩家车体阶位过滤：四级/自由车体玩家在高级商业赛不再遇到低级小车体，若当前轮换余池无高级车则重充高级车池。
    if (minHull > 1) {
      let matched = byHull(metas, minHull);
      if (!matched.length) {
        const refilled = allEligible.filter(i => !recent.includes(i) && commercialId(tier, i) !== live).map(metaOf);
        const refilledMatched = byHull(refilled, minHull);
        if (refilledMatched.length) {
          pool = allEligible.filter(i => refilledMatched.some(m => m.i === i) || pool.includes(i));
          matched = refilledMatched;
        }
      }
      if (!matched.length && minHull > 2) matched = byHull(metas, minHull - 1);
      if (!matched.length && minHull > 2) {
        const refilled = allEligible.filter(i => !recent.includes(i)).map(metaOf);
        matched = byHull(refilled, minHull - 1);
      }
      if (matched.length) metas = matched;
    }
    const target = commercialTarget(tier) * (relief ? 0.8 : 1);
    // 优先在同高阶车体与评分最接近目标的前若干候选中随机排下一场，让女王/冠军/精英/传奇车都能自然出场。
    const ranked = metas.map(m => {
      // 预估经乌兹钢封顶升级后的大致战力（低材大车升级后评分可观，避免只挑高材车而漏掉大车体）
      const proj = m.hTier >= 4 ? Math.max(m.rating, m.rating * 1.45) : m.rating;
      const dist = Math.min(Math.abs(m.rating - target), Math.abs(proj - target));
      return { i: m.i, hTier: m.hTier, distance: dist };
    }).sort((a, b) => a.distance - b.distance);
    const pickSpan = minHull >= 4 ? Math.min(8, ranked.length) : Math.min(4, ranked.length);
    const slot = ranked[Math.floor(Math.random() * pickSpan)].i;
    const idx = pool.indexOf(slot);
    if (idx >= 0) pool.splice(idx, 1);
    // 数量和起始位置独立抽签。战斗中不用这份随机源。
    return { slot, pool, recent, target, offset: Math.random(), fraction: Math.random(), goalRoll: Math.random() };
  }

  // 半数以上的在车零件升级，对手的基础材料才跟进。偶数件平分时取低档，
  // 让刚换上的高级炮真正提供优势；库存、商店进度和未装车的奖品不参与配对。
  function raceMaterial() {
    const grades = [];
    SA.V.each(d.vehicle, cell => grades.push(cell.mt || 1));
    grades.sort((a, b) => a - b);
    return grades[Math.floor((grades.length - 1) / 2)] || 1;
  }

  // 关卡车只取装配副本，不带原关卡的剧情、首胜或解锁。支线车与自制车均走同一构建接口。
  function rivalCar(id, spec) {
    if (typeof id === 'number') {
      const ci = SA.CAMPAIGN.findIndex(ch => ch.stages.some(s => s.challenge.number === id));
      const si = SA.CAMPAIGN[ci].stages.findIndex(s => s.challenge.number === id);
      const stage = SA.Camp.stage(ci, si);
      return { name: stage.name, vehicle: SA.V.clone(stage.vehicle), aim: stage.aim, style: stage.style,
        tactic: stage.challenge.tactic, statMultipliers: stage.statMultipliers,
        pilot: stage.pilot, bounds: stage.chapter.bounds, terrain: stage.terrain };
    }
    if (typeof id === 'string' && id.startsWith('side:')) {
      const found = SA.Side?.find?.(id.slice(5));
      if (found?.ep) {
        const ep = found.ep, v = SA.Side.vehicle(ep);
        return { name: ep.name, vehicle: v, aim: ep.aim ?? 0.65, style: ep.style || 'balanced',
          tactic: ep.tactic, pilot: ep.pilot, bounds: ep.bounds || SA.CAMPAIGN[1].bounds, terrain: ep.terrain || 'flat' };
      }
    }
    if (typeof id === 'string' && (id.startsWith('rig:') || id.startsWith('tour:'))) {
      const car = resolvePoolCar(id);
      if (car) return car;
    }
    const name = SA.Config.text(id);
    const v = SA.V.fromLayout(name, { g: 2, a: 2, b: spec.b });
    const uid = String(id).startsWith('qualifier_') ? 'qual:' + id : 'comm:' + id;
    SA.V.assignHull?.(v, uid);
    v.isEnemy = true;
    return { name, vehicle: v, aim: spec.aim, style: spec.style,
      tactic: spec.tactic, openingAim: spec.openingAim, terrain: 'flat', bounds: SA.CAMPAIGN[1].bounds };
  }

  // 检查载具上所有主体直射火炮是否在完整模块高度前方均无遮挡（防止在双格火炮上格前贴甲或叠炮）。
  function directGunsFullClear(v) {
    const occBody = SA.V.occ(v, 'body'), occSide = SA.V.occ(v, 'side');
    let clear = true;
    SA.V.each(v, (cell, r, c, layer) => {
      if (!clear || layer !== 'body' || !SA.isGun(cell.id) || SA.MODULES[cell.id].arc !== 'low') return;
      const f = SA.fp(cell.id);
      for (let rr = r; rr < r + f.h && clear; rr++) {
        for (let cc = c + f.w; cc < SA.K.COLS; cc++) {
          const b = occBody[rr][cc], sd = occSide[rr][cc];
          if ((b && b.cell !== cell && SA.V.alive(b.cell)) || (sd && sd.cell !== cell && SA.V.alive(sd.cell))) {
            clear = false; break;
          }
        }
      }
    });
    return clear;
  }

  // 在驾驶舱前方补真实装甲，逐格试装并复核动力、承重和炮口，避免靠虚增耐久掩盖裸舱。
  function protectRival(vehicle, required, relocate = true) {
    if (!required) return vehicle;
    const floor = SA.V.floorRow(vehicle), plateH = SA.fp('plate').h;
    const cockpits = [];
    SA.V.each(vehicle, (cell, r, c) => { if (SA.MODULES[cell.id].cockpit) cockpits.push({ cell, r, c, w: SA.fp(cell.id).w, h: SA.fp(cell.id).h }); });
    for (const cockpit of cockpits) {
      const armored = () => {
        let found = false;
        SA.V.each(vehicle, (cell, r, c) => {
          if (['plate', 'armor', 'armor_heavy', 'buffer_armor'].includes(cell.id) && c >= cockpit.c + cockpit.w
            && r < cockpit.r + cockpit.h && r + SA.fp(cell.id).h > cockpit.r) found = true;
        });
        return found;
      };
      if (armored()) continue;
      let placed = false;
      for (let c = cockpit.c + cockpit.w; c < SA.K.COLS && !placed; c++) for (let r = cockpit.r; r < cockpit.r + cockpit.h && !placed; r++) {
        if (r + plateH > floor) continue;
        if (!SA.V.canPlace(vehicle, 'plate', r, c).ok) continue;
        const test = SA.V.clone(vehicle);
        SA.V.place(test, 'plate', r, c, raceMaterial());
        const stats = SA.V.stats(test);
        if (!stats.canDeploy || stats.blocked.length || SA.V.issues(test).length || !directGunsFullClear(test)) continue;
        SA.V.place(vehicle, 'plate', r, c, raceMaterial());
        placed = true;
      }
      // 炮口占住舱前时优先挪舱，保留武器与战术；只接受已经完整校验通过的副本。
      if (!placed && relocate) {
        for (let r = Math.max(0, cockpit.r - 3); r <= Math.min(floor - cockpit.h, cockpit.r + 1) && !placed; r++)
          for (let c = Math.max(0, cockpit.c - 4); c <= cockpit.c + 2 && !placed; c++) {
            const test = SA.V.clone(vehicle), cell = test.body[cockpit.r][cockpit.c];
            test.body[cockpit.r][cockpit.c] = null;
            if (!SA.V.canPlace(test, cell.id, r, c, cell).ok) continue;
            test.body[r][c] = cell;
            protectRival(test, true, false);
            const stats = SA.V.stats(test);
            let guarded = false;
            SA.V.each(test, (part, a, b) => {
              if (['plate', 'armor', 'armor_heavy', 'buffer_armor'].includes(part.id) && b >= c + cockpit.w
                && a < r + cockpit.h && a + SA.fp(part.id).h > r) guarded = true;
            });
            if (!guarded || !stats.canDeploy || stats.blocked.length || SA.V.issues(test).length || !directGunsFullClear(test)) continue;
            vehicle.body = test.body; vehicle.side = test.side;
            placed = true;
          }
      }
    }
    return vehicle;
  }

  function strengthen(vehicle, target, draw, tier = 0, maxMat = 1) {
    const V = SA.V, stats = v => V.stats(v);
    let current = stats(vehicle);
    const floor = V.floorRow(vehicle);
    const baseHasChassisArmor = (() => {
      let found = false;
      V.each(vehicle, (cell, r, c, layer) => {
        if (layer === 'body' && ['plate', 'armor', 'armor_heavy', 'buffer_armor'].includes(cell.id) && r + SA.fp(cell.id).h > floor) found = true;
      });
      return found;
    })();
    const baseCompliant = V.checkAutoCarCompliance(vehicle, { allowChassisArmor: baseHasChassisArmor }).ok;
    const accept = v => {
      const s = stats(v);
      if (!s.canDeploy || s.blocked.length || s.overloadKg || s.demand > s.supply || V.issues(v).length ||
          !directGunsFullClear(v) || (baseCompliant && !V.checkAutoCarCompliance(v, { allowChassisArmor: baseHasChassisArmor }).ok) ||
          !SA.Battle.stableVolley(v, s)) return false;
      vehicle = v; current = s;
      return true;
    };
    // 先补锅炉余量；严格遵守当前进度节点的材质上限，不跨级碾压玩家。
    const parts = [];
    V.each(vehicle, (cell, r, c, layer) => {
      if (SA.MODULES[cell.id].layer !== 'chassis') parts.push({ layer, r, c, boiler: !!SA.MODULES[cell.id].supply });
    });
    parts.push(...parts.splice(0, Math.floor(draw.fraction * parts.length)));
    parts.sort((a, b) => Number(b.boiler) - Number(a.boiler));
    const upgrade = ({ layer, r, c, boiler }) => {
      const v = V.clone(vehicle), cell = v[layer][r][c];
      // 原车已是乌兹钢及以上（>= 5，如维多利亚女王的以太合金件）原样保留，不降级也不越级强化；
      // 原车低于乌兹钢的部件至多升至乌兹钢（mt <= 5）。
      if ((cell.mt || 1) >= WOOTZ_MT) return;
      const wootzCeiling = Math.min(SA.maxMt(cell.id), WOOTZ_MT);
      const ceiling = boiler && current.demand > current.supply ? wootzCeiling : Math.min(wootzCeiling, maxMat);
      while (cell.mt < ceiling) {
        cell.id = SA.materialId(cell.id, ++cell.mt);
        cell.hp = V.maxHp(cell);
        if (accept(v) || !boiler || current.demand <= current.supply) break;
      }
    };
    if (current.demand > current.supply || current.rating < target * 0.85)
      for (const part of parts) if (part.boiler) upgrade(part);
    if (current.rating >= target * 0.88) return vehicle;
    // 初级商业赛最多温和补 1 件轻装，不再乱堆高伤机枪；中高档最多补 2 件。
    // 严格遵守装配合理性：装甲与火炮严禁贴到底盘/履带行，直射火炮只能装在车头前半段且全高无遮挡。
    const ids = tier === 0 ? ['plate', 'cannon_s', 'spike'] : ['cannon_s', 'mg_s', 'spike', 'plate'];
    const maxAdd = tier === 0 ? 1 : 2;
    ids.push(...ids.splice(0, Math.floor(draw.offset * ids.length)));
    let added = 0;
    const partMt = Math.min(maxMat, raceMaterial());
    for (const id of ids) {
      if (added >= maxAdd || current.rating >= target * 0.92) break;
      const occ = V.occ(vehicle, 'body'), f = SA.fp(id), m = SA.MODULES[id];
      const isRam = m.layer === 'ram';
      const isDirectGun = SA.isGun(id) && m.arc === 'low';
      const isArmor = ['plate', 'armor', 'armor_heavy', 'buffer_armor'].includes(id);
      let chMin = SA.K.COLS, chMax = -1, hullMin = SA.K.COLS, hullMax = -1;
      V.each(vehicle, (cell, r, c, layer) => {
        if (layer !== 'body') return;
        const cf = SA.fp(cell.id), cm = SA.MODULES[cell.id];
        if (cm.layer === 'chassis') { chMin = Math.min(chMin, c); chMax = Math.max(chMax, c + cf.w - 1); }
        else if (cm.layer === 'body') { hullMin = Math.min(hullMin, c); hullMax = Math.max(hullMax, c + cf.w - 1); }
      });
      const maxRow = isRam ? SA.K.ROWS - f.h : floor - f.h;
      const hullSpan = hullMax >= hullMin ? hullMax - hullMin + 1 : 0;
      const minDirectFront = hullSpan >= 3 ? Math.max(chMax - 1, hullMax - 1, hullMin + Math.ceil(hullSpan / 2)) : chMin;
      const minArmorCol = hullSpan >= 3 ? Math.max(chMin, hullMin + Math.floor(hullSpan / 2)) : chMin;
      search: for (let r = maxRow; r >= 0; r--) for (let c = SA.K.COLS - f.w; c >= 0; c--) {
        if (occ[r][c] || !(occ[r][c-1] || occ[r][c+f.w] || occ[r-1]?.[c] || occ[r+f.h]?.[c])) continue;
        if (!isRam && r + f.h > floor) continue;
        if (isArmor && chMin < SA.K.COLS && c < minArmorCol) continue;
        if (isDirectGun) {
          if (chMin < SA.K.COLS && c < chMin) continue;
          if (c + f.w - 1 < minDirectFront) continue;
        }
        if (!V.canPlace(vehicle, id, r, c).ok) continue;
        const v = V.clone(vehicle);
        V.place(v, id, r, c, Math.min(SA.maxMt(id), Math.max(SA.minMt(id), partMt)));
        if (accept(v)) { added++; break search; }
      }
    }
    for (const part of parts) {
      if (current.rating >= target * 0.92) return vehicle;
      if (!part.boiler) upgrade(part);
    }
    return vehicle;
  }

  const COMMERCIAL_BUILD_VER = 3;
  const lockedBuild = draw => draw.build?.slot === draw.slot && draw.build.ver === COMMERCIAL_BUILD_VER ? draw.build : null;

  // 仅在换到更高车体门槛且原签不合格时作废。抽签池不足时允许的降一档不能在每次开页时被反复重抽。
  function commercialExpired(tier, draw) {
    const floor = minCommercialHullTier(tier), build = lockedBuild(draw);
    if (floor <= (build?.floor || 1)) return false;
    const vehicle = build || rivalCar(commercialId(tier, draw.slot), commercialSpec(tier, draw.slot)).vehicle;
    return hullTierOf(vehicle) < floor;
  }

  // 普通签和精炼签共用首签快照。保留原有第三版实装，精炼来源保存稳定配置键，不保存本地化名称。
  function lockCommercialCar(tier, draw, car, smallSource) {
    draw.build = { ver: COMMERCIAL_BUILD_VER, slot: draw.slot, floor: minCommercialHullTier(tier),
      aim: car.aim, hullId: car.vehicle.hullId, cells: SA.StageCars.cellsOf(car.vehicle),
      statMultipliers: car.statMultipliers ? { ...car.statMultipliers } : undefined, smallSource };
    return car;
  }

  // 在不破坏原车造型与乌兹钢封顶原则的前提下，按武器优先顺序逐件提升改造等级（cell.lv <= UP_MAX），
  // 让高阶商业赛对手的火炮耐久与整车强度平滑贴近目标评分。
  function upgradeCommercialLevels(vehicle, target, draw) {
    const V = SA.V, maxLv = SA.K.UP_MAX || 3;
    let cur = V.stats(vehicle).rating;
    if (cur >= target * 0.95) return vehicle;
    const list = [];
    V.each(vehicle, (cell, r, c, layer) => {
      if (SA.MODULES[cell.id]?.layer === 'chassis') return;
      const prio = SA.isWeapon(cell.id) || SA.isRam(cell.id) ? 0
        : SA.MODULES[cell.id]?.supply || SA.isCockpit(cell.id) ? 1 : 2;
      list.push({ cell, prio });
    });
    list.push(...list.splice(0, Math.floor((draw.offset || 0) * list.length)));
    list.sort((a, b) => a.prio - b.prio);
    for (let lv = 1; lv <= maxLv && cur < target * 0.96; lv++) {
      for (const { cell } of list) {
        if (cur >= target * 0.96) break;
        if ((cell.lv || 0) >= lv) continue;
        cell.lv = lv;
        cell.hp = V.maxHp(cell);
        cur = V.stats(vehicle).rating;
      }
    }
    return vehicle;
  }

  // 计算商业赛克制的车体属性隐藏加成：让隐藏综合战力尽量贴近玩家，同时严格封顶（尤其限制伤害倍率 <= 1.25），避免虐待玩家。
  function commercialStatBonus(vehicle, target, tier, node) {
    const cur = SA.V.stats(vehicle).rating;
    if (!cur || !target) return { hp: 1, damage: 1, speed: 1, brake: 1 };
    const pTier = hullTierOf(d.vehicle);
    if (tier === 0 && !node.uncapped) return { hp: 1, damage: 1, speed: 1, brake: 1 };
    const gap = target / cur;
    if (gap > 1.05 && (node.uncapped || tier >= 1 && pTier >= 3)) {
      const excess = gap - 1;
      const hp = +Math.min(1.75, 1 + excess * 0.65).toFixed(2);
      const damage = +Math.min(1.25, 1 + excess * 0.25).toFixed(2);
      const speed = +Math.min(1.15, 1 + excess * 0.12).toFixed(2);
      return { hp, damage, speed, brake: 1 };
    }
    if (gap < 0.88 && tier >= 1) {
      // 若抽到的高阶车（例如全以太材质的维多利亚女王号）原车评分略高于玩家，温和微调免得碾压玩家。
      const hp = +Math.max(0.82, gap).toFixed(2);
      const damage = +Math.max(0.82, 0.5 + 0.5 * gap).toFixed(2);
      return { hp, damage, speed: 1, brake: 1 };
    }
    return { hp: 1, damage: 1, speed: 1, brake: 1 };
  }

  function commercialCar(tier, draw) {
    const rule = SA.RULES.league.commercial[tier], id = commercialId(tier, draw.slot);
    const node = commercialNode();
    const pHullTier = hullTierOf(d.vehicle);
    // 玩家达到三级及以上车体或通关后，高级商业赛不再用低级车体小车替代高阶车体。
    const build = lockedBuild(draw);
    const smallPool = SA.RULES.league.commercial[0]?.cars || [];
    const smallElite = build ? smallPool.find(spec => spec.name === build.smallSource)
      : tier === 2 && !SA.Camp.done() && pHullTier < 3 && node.step >= 4 && draw.fraction >= 0.68
        && smallPool[Math.floor(draw.offset * smallPool.length)];
    const car = smallElite ? rivalCar(smallElite.name, smallElite) : rivalCar(id, commercialSpec(tier, draw.slot));
    if (smallElite) {
      const en = SA.I18N?.lang === 'en';
      car.name = en ? `${car.name} [Masterwork]` : `${car.name} · 精炼`;
      car.vehicle.name = car.name;
    }
    if (build) {
      car.vehicle = SA.V.fromCells(car.name, build.cells);
      SA.V.assignHull(car.vehicle, build.hullId);
      car.vehicle.isEnemy = true;
      car.aim = build.aim;
      if (build.statMultipliers) car.statMultipliers = { ...build.statMultipliers };
      return car;
    }
    if (smallElite) {
      const topMt = Math.min(WOOTZ_MT, Math.max(1, node.matCap));
      SA.V.each(car.vehicle, cell => {
        const origMt = cell.mt || 1;
        if (origMt >= WOOTZ_MT) { SA.fixCell?.(cell); cell.hp = SA.V.maxHp(cell); return; }
        const maxCellMt = SA.maxMt ? SA.maxMt(cell.id) : WOOTZ_MT;
        cell.mt = Math.min(maxCellMt, topMt);
        cell.lv = Math.max(cell.lv || 0, 2);
        cell.id = SA.materialId(cell.id, cell.mt);
        SA.fixCell?.(cell);
        cell.hp = SA.V.maxHp(cell);
      });
      car.aim = Math.min(0.95, Math.max(0.84, car.aim + 0.28));
      return lockCommercialCar(tier, draw, car, smallElite.name);
    }
    // 烟囱和棉花包用商业赛轻装车出场。仍是原先的选手和战术，签号、交手记录与主线车均不变。
    if (rule.layouts?.[id]) {
      car.vehicle = SA.V.fromLayout(car.name, { g: 2, a: 2, b: rule.layouts[id] });
      SA.V.assignHull?.(car.vehicle, 'comm_layout:' + id);
      if (car.vehicle) car.vehicle.isEnemy = true;
    }
    const target = draw.target ?? commercialTarget(tier);
    // 中高级签仅在实车基准上克制提升部分零件。底盘整组同材，防止多节履带混材断链。
    // 材质升级严格封顶于乌兹钢（mt <= 5）；原车本就达到乌兹钢及以上（如维多利亚女王的以太合金件）原样保留。
    const wins = d.commercialRecord?.wins || 0, material = raceMaterial();
    protectRival(car.vehicle, true);
    const aimCap = tier === 0 ? 0.78 : tier === 1 ? 0.88 : 0.94;
    car.aim = Math.min(aimCap, car.aim + Math.min(6, wins) * 0.012);
    const matCeiling = Math.min(WOOTZ_MT, node.matCap);
    const maxMat = node.uncapped && tier === 2 ? matCeiling : Math.min(matCeiling, material + (tier >= 1 && node.step >= 3 ? 1 : 0));
    const base = Math.min(maxMat, material);
    const parts = [], chassis = [];
    SA.V.each(car.vehicle, cell => (SA.MODULES[cell.id].layer === 'chassis' ? chassis : parts).push(cell));
    const total = parts.length + chassis.length, first = Math.floor(draw.offset * parts.length);
    const count = tier === 0 ? 0 : tier === 1 ? Math.ceil(total * (0.15 + draw.fraction * 0.18))
      : Math.ceil(total * (0.45 + draw.fraction * 0.2));
    const boosted = new Set();
    if (tier === 2 && node.step >= 4) for (const cell of chassis) boosted.add(cell);
    for (let i = 0; i < parts.length && boosted.size < count; i++) boosted.add(parts[(first + i) % parts.length]);
    const beforeMat = SA.V.clone(car.vehicle);
    const preserveFloor = node.uncapped && tier >= 1;
    SA.V.each(car.vehicle, cell => {
      const origMt = cell.mt || 1;
      if (origMt >= WOOTZ_MT) {
        // 原车已是乌兹钢或顶级以太合金，完整保留原材，绝不降级也不再往上堆材质。
        SA.fixCell?.(cell);
        cell.hp = SA.V.maxHp(cell);
        return;
      }
      const minMt = SA.minMt ? SA.minMt(cell.id) : 1;
      const maxCellMt = Math.min(WOOTZ_MT, SA.maxMt ? SA.maxMt(cell.id) : WOOTZ_MT);
      const wantMt = Math.min(maxMat, base + (boosted.has(cell) ? 1 : 0));
      cell.mt = Math.max(preserveFloor ? origMt : minMt, minMt, Math.min(maxCellMt, wantMt));
      cell.id = SA.materialId(cell.id, cell.mt);
      SA.fixCell?.(cell);
      cell.hp = SA.V.maxHp(cell);
    });
    // 若低材降级导致底盘承重或动力不足，逐档抬升底盘与锅炉材质（仍不越过乌兹钢上限），仍不合法则回退原车配材。
    let matCheck = SA.V.stats(car.vehicle);
    for (let bump = 0; !matCheck.canDeploy && bump < WOOTZ_MT; bump++) {
      let raised = false;
      SA.V.each(car.vehicle, cell => {
        if (SA.MODULES[cell.id].layer === 'chassis' || SA.MODULES[cell.id].supply) {
          const maxCellMt = Math.min(WOOTZ_MT, SA.maxMt ? SA.maxMt(cell.id) : WOOTZ_MT);
          if (cell.mt < maxCellMt) {
            cell.mt++;
            cell.id = SA.materialId(cell.id, cell.mt);
            SA.fixCell?.(cell);
            cell.hp = SA.V.maxHp(cell);
            raised = true;
          }
        }
      });
      if (!raised) break;
      matCheck = SA.V.stats(car.vehicle);
    }
    if (!matCheck.canDeploy || matCheck.overloadKg) car.vehicle = beforeMat;
    car.vehicle = strengthen(car.vehicle, target, draw, tier, maxMat);
    if (tier >= 1 && (node.uncapped || node.step >= 4)) {
      car.vehicle = upgradeCommercialLevels(car.vehicle, target, draw);
    }
    // 冠军/精英车进入商业赛时清零原本面向战役 Boss 的极端倍率（如女王 0.5 或公爵 1.95），改由商业赛克制属性加成统一校准。
    const isBeatenStage = typeof id === 'number' && (COMMERCIAL_BEATEN_POOLS[tier] || []).includes(id);
    if (isBeatenStage || node.uncapped || (tier >= 1 && pHullTier >= 3)) {
      car.statMultipliers = commercialStatBonus(car.vehicle, target, tier, node);
    }
    return lockCommercialCar(tier, draw, car);
  }

  // 普通与高难目标共用实际战斗数据。只抽当前双方构筑确实具备完成条件的目标，抽签结果随赛票保存。
  function raceGoal(vehicle, roll = Math.random(), level = 0) {
    let guns = 0, parts = 0, hp = 0, melee = false;
    // 普通履带也能顶车，但不给纯枪车派多件冲撞任务。侧挂炮只会随支点脱落，不要求精确击破。
    SA.V.each(vehicle, (cell, r, c, layer) => {
      if (layer !== 'body') return;
      guns += SA.isGun(cell.id) ? 1 : 0;
      parts++; hp += SA.V.maxHp(cell);
    });
    SA.V.each(d.vehicle, cell => { if (cell.hp > 0 && (SA.isRam(cell.id) || cell.id === 'biped' || SA.MODULES[cell.id].knight === 'melee')) melee = true; });
    let hard = roll >= 0.5;
    const pool = ['quick'];
    if (guns) pool.push('gun', 'intactGun');
    if (melee) pool.push('ramDamage', 'ramPeak', 'ramForced');
    if (melee && parts >= 3) pool.push('ramParts');
    const goal = pool[Math.min(pool.length - 1, Math.floor((roll * 2 % 1) * pool.length))];
    if (goal === 'intactGun' || goal === 'gun' && guns < 2) hard = false;
    if (goal === 'ramForced') hard = true;
    const values = { quick: hard ? 25 : 50, gun: hard ? Math.min(2, guns) : 1, intactGun: 1,
      ramDamage: Math.max(20, Math.round(hp * (hard ? 0.32 : 0.15))),
      ramPeak: Math.max(12, Math.round(hp * (hard ? 0.16 : 0.07))), ramForced: 1, ramParts: hard ? 3 : 2 };
    return { goal, goalHard: hard, goalValue: values[goal], bonus: Math.round((hard ? 35 : 20) * (1 + level * 0.5) / 5) * 5 };
  }

  // 从当前已解锁模块中挑选价格与目标奖金大致对等的随机零件（含合理材质档位）。
  function pickBonusPart(targetValue, roll) {
    const unlocked = [...(SA.Camp?.shopMods?.() || [])].filter(id => {
      const m = SA.MODULES[id];
      return m && !m.unique && m.price > 0;
    });
    if (!unlocked.length) return null;
    const maxMt = Math.min(SA.MATS.length - 1, Math.max(1, SA.Camp?.maxMat?.() || 1));
    const choices = [];
    for (const id of unlocked) {
      const basePrice = SA.MODULES[id].price || 20;
      const minMt = SA.minMt ? SA.minMt(id) : 1;
      const hiMt = Math.min(SA.maxMt ? SA.maxMt(id) : maxMt, maxMt);
      for (let mt = minMt; mt <= hiMt; mt++) {
        const mult = 1 + (SA.MATS[mt]?.cost || 0);
        const price = Math.round(basePrice * mult);
        choices.push({ id, mt, price, diff: Math.abs(price - targetValue) / Math.max(20, targetValue) });
      }
    }
    if (!choices.length) return null;
    choices.sort((a, b) => a.diff - b.diff || a.price - b.price);
    const band = choices.filter(c => c.price >= targetValue * 0.55 && c.price <= targetValue * 1.55);
    const pool = (band.length ? band : choices).slice(0, Math.min(6, (band.length ? band : choices).length));
    const pick = pool[Math.floor((((roll * 73.137) % 1) + 1) % 1 * pool.length)];
    return { id: pick.id, mt: pick.mt, count: 1, value: pick.price };
  }

  // 商业签同时提供三项：取消「无伤获胜」，改为绿（常规）/ 红（高难）/ 金（极稀有）三档。
  // 高难金色悬赏（少量高难红色）改为发放价值大致对等的随机已解锁模块零件。
  function commercialGoals(vehicle, roll, level) {
    const r = (k) => (((roll * (13.37 + k * 7.91) + k * 0.317) % 1) + 1) % 1;
    let ram = false, bucket = false, guns = 0, parts = 0, hp = 0;
    SA.V.each(d.vehicle, (cell, row) => {
      if (!SA.V.alive(cell)) return;
      if (SA.isRam(cell.id) || cell.id === 'biped' || SA.MODULES[cell.id].knight === 'melee') ram = true;
      if (cell.id === 'bucket' && row === SA.K.ROWS - 2) bucket = true;
    });
    SA.V.each(vehicle, (cell, row, col, layer) => {
      if (layer !== 'body') return;
      parts++; hp += SA.V.maxHp(cell);
      if (SA.isGun(cell.id)) guns++;
    });

    const scale = 1 + level * 0.5;
    const greenPay = () => Math.round(20 * scale / 5) * 5;
    const redPay = () => Math.round(40 * scale / 5) * 5;
    const goldVal = () => Math.round(65 * scale / 5) * 5;

    const goals = [];
    const add = (goal, goalValue, grade, partRoll = null) => {
      if (goals.length >= 3 || goals.some(g => g.goal === goal)) return false;
      const isGold = grade === 'gold', isRed = grade === 'red';
      const wantPart = isGold || (isRed && partRoll != null && partRoll < 0.24);
      const targetVal = isGold ? goldVal() : isRed ? redPay() : greenPay();
      const part = wantPart ? pickBonusPart(targetVal, partRoll ?? r(goals.length + 5)) : null;
      const entry = {
        goal,
        goalValue,
        grade,
        goalHard: isRed || isGold,
        bonus: part ? 0 : targetVal,
        rewardKind: part ? 'part' : 'money',
        rewardValue: part ? part.value : targetVal,
      };
      if (part) entry.rewardPart = { id: part.id, mt: part.mt, count: 1, value: part.value };
      goals.push(entry);
      return true;
    };

    const canScoop = bucket && SA.Battle?.canScoopOver?.(d.vehicle, vehicle);
    // 1. 极稀有金色悬赏（约 22% 概率刷出，奖励随机已解锁部件）
    if (r(1) < 0.22) {
      const goldPool = [
        ['cleanSweep', 30],
        ['blitz', 18],
        ['forceSurrender', 1],
      ];
      if (ram) goldPool.push(['ramForced', 1]);
      if (canScoop) goldPool.push(['topple', 1]);
      const pick = goldPool[Math.floor(r(2) * goldPool.length)];
      add(pick[0], pick[1], 'gold', r(9));
    }

    // 2. 若带铲斗且可掀翻对手，保留掀翻目标（红档，避免与金色重复）
    if (canScoop) add('topple', 1, 'red', r(10));

    // 3. 红色高难目标（多样化：零掉件、护舱、不拆武器狙杀、速胜、多枪击毁、重撞）
    const redPool = [
      ['noLoss', 1],
      ['cockpitIntact', 1],
      ['quick', 25],
    ];
    if (guns >= 1) redPool.push(['intactGun', 1]);
    if (guns >= 2) redPool.push(['gun', Math.min(2, guns)]);
    if (ram) redPool.push(['ramPeak', Math.max(15, Math.round(hp * 0.16))]);
    if (ram && parts >= 3) redPool.push(['ramParts', 2]);
    if (!goals.some(g => g.grade === 'red')) {
      const pick = redPool[Math.floor(r(3) * redPool.length)];
      add(pick[0], pick[1], 'red', r(11));
    }

    // 4. 绿色常规目标（拆件、控温、拆枪、撞伤、伤害、50秒内胜）
    const greenPool = [
      ['damage', Math.max(25, Math.round(hp * 0.25 / 5) * 5)],
      ['quick', 50],
      ['keepCool', 1],
    ];
    if (parts >= 3) greenPool.push(['breakParts', Math.min(3, Math.max(2, Math.floor(parts / 3)))]);
    if (guns >= 1) greenPool.push(['gun', 1]);
    if (ram) greenPool.push(['ramDamage', 25]);
    const startIdx = Math.floor(r(4) * greenPool.length);
    for (let i = 0; i < greenPool.length && goals.length < 3; i++) {
      const [g, v] = greenPool[(startIdx + i) % greenPool.length];
      add(g, v, 'green');
    }
    // 兜底补满 3 条不重复目标
    for (const [g, v] of redPool) if (goals.length < 3) add(g, v, 'red');
    for (const [g, v] of [['damage', 25], ['quick', 50], ['keepCool', 1], ['noLoss', 1]]) if (goals.length < 3) add(g, v, 'green');

    const rankOf = g => g.grade === 'gold' ? 2 : g.grade === 'red' ? 1 : 0;
    goals.sort((a, b) => rankOf(a) - rankOf(b) || (a.rewardValue || a.bonus || 0) - (b.rewardValue || b.bonus || 0));
    return goals;
  }

  // 按实际烧掉的热量和冷却用水记账，拆炉、换罐都不会抹掉欠补的用量。
  // 老档没有记录便是满仓。赛场提供最低底火和四分之一罐水，不赊账也不拦出战。
  function supplies() {
    if (SA.Camp.crownWins() < 3 || SA.Camp.isDesignMode()) return null;
    const { coal = 0, water = 0, charge = 0 } = d.supplies || {};
    const discount = Math.min(0.8, Math.max(0, upgradeEffect('supplyDiscount')));
    return { coal: 1 - coal, water: 1 - water, cost: Math.ceil(charge * (1 - discount)) };
  }
  const chargedReplays = new WeakSet();
  function consume(res) {
    const used = res.consumption;
    if (!used || res.mode === 'friendly' || !supplies() || !(used.fuel > 0 || used.water > 0)) return;
    // 常规重打不推进出战序号，按本次开战参数去重；正式签另有票据校验。
    if (res.replay && res.opts) {
      if (chargedReplays.has(res.opts)) return;
      chargedReplays.add(res.opts);
    }
    const stock = d.supplies ||= { coal: 0, water: 0, charge: 0 };
    const fuelRatio = used.fuel / Math.max(1, used.bunker);
    const coal = Math.min(1 - stock.coal, fuelRatio);
    const water = Math.min(1 - stock.water, used.water / Math.max(1, used.tank));
    stock.coal += coal;
    stock.water += water;
    const billedFuel = Math.min(3.5, Math.max(coal, fuelRatio));
    stock.charge = Math.min(120, stock.charge + billedFuel * (used.bunker / 1120) ** 1.45 + water * used.tank / 28);
  }
  // 赛会把报废件拖回车间时只做应急固定。保留一点耐久，没钱也能带伤再战。
  function raceDamage(res, remaining = Infinity) {
    consume(res);
    if (!res.playerVehicle) return;
    SA.V.each(d.vehicle, (cell, r, c, layer) => {
      if (cell.hp <= 0) return;
      const prior = Number.isFinite(remaining) ? repairCost(cell) : 0;
      cell.hp = Math.min(cell.hp, Math.max(1, storedBattleHp(cell, res.playerVehicle[layer][r][c])));
      if (!Number.isFinite(remaining)) return;
      // 压力赛会场只补足超过上限的本场新增战损。按车间同一取整规则核价，保留旧伤，不直接扣玩家现金。
      if (repairCost(cell) > prior + remaining) {
        const rate = repairQuote(cell, 1);
        cell.hp = SA.V.maxHp(cell) * (1 - Math.max(0, prior + remaining - 1e-7) / rate);
      }
      remaining -= Math.max(0, repairCost(cell) - prior);
    });
  }

  // 旧签和海选仍用单项目标。主动撤退不兑现，原签重试只补发上次未达成的项目。
  function commercialBonus(ticket, res) {
    if (ticket.claimed || res.retreated) return {};
    const win = res.win && !res.draw, ram = res.ram || {};
    const allBroken = (res.dealtParts || []).filter(part => part.destroyed);
    const broken = allBroken.filter(part => SA.isGun(part.id));
    const noLoss = win && !(res.losses && res.losses.length);
    const earned = (ticket.goals || [ticket]).filter(g => {
      if (g.claimed) return false;
      const v = g.goalValue || 1;
      switch (g.goal) {
        case 'gun': return broken.length >= v;
        case 'intactGun': return win && Number.isFinite(res.time) && Array.isArray(res.dealtParts) && !broken.length;
        case 'quick': return win && Number.isFinite(res.time) && res.time <= v;
        case 'blitz': return win && Number.isFinite(res.time) && res.time <= v;
        case 'unhurt': return win && res.taken === 0; // 仅兼容旧赛票
        case 'breakParts': return allBroken.length >= v;
        case 'keepCool': return win && res.noOverheat === true;
        case 'noLoss': return noLoss;
        case 'cockpitIntact': return win && res.flawless === true;
        case 'forceSurrender': return win && res.surrendered === true;
        case 'cleanSweep': return noLoss && Number.isFinite(res.time) && res.time <= v;
        case 'topple': return win && res.toppled === true;
        case 'damage': return res.dealt >= v;
        case 'ramDamage': return ram.damage >= v;
        case 'ramTrack': return ram.track === true; // 已签下的旧赛票
        case 'ramPeak': return ram.peak >= v;
        case 'ramForced': return ram.forced === true;
        case 'ramParts': return ram.broken >= v;
        default: return false;
      }
    });
    const parts = earned.filter(g => g.rewardKind === 'part' && g.rewardPart).map(g => g.rewardPart);
    return { earned, parts, bonus: earned.reduce((sum, g) => sum + (g.rewardKind === 'part' ? 0 : (g.bonus || 0)), 0) };
  }

  // 暂拒按晋级节点锁存，花掉现金、拆低车评或故意输掉都不能解锁；通关后没有下一节点，恢复自由参赛。
  function commercialClosed() {
    const progress = SA.Camp.crownWins() + (d.camp.qualifiers?.wins || 0);
    const record = d.commercialRecord ||= { wins: 0, streak: 0, progress, since: 0, locked: false };
    if (record.progress !== progress) Object.assign(record, { progress, since: 0, streak: 0, locked: false });
    if (SA.Camp.done()) { record.locked = false; return false; }
    const rating = SA.V.stats(d.vehicle).rating, rank = Math.max(0, SA.Camp.crownWins() - 3);
    if (record.since >= 4 && ((record.streak >= 5 && (rating > 180 + rank * 160 || d.money > 500 + rank * 500))
      || d.money > 1200 + rank * 900)) record.locked = true;
    return record.locked;
  }

  // 商业赛基础奖金随双方战车平均分平滑提高，同时受当前正式进度节点（海选/冠军赛）封顶约束：
  // 未打海选前保持十几镑的入门毛毛雨，每推进一个正式节点解锁更高上限。
  function commercialPrize(tier, slot, promotions = 0, rivalRating = null) {
    const league = SA.RULES.league, node = commercialNode();
    const prizes = league.commercial[tier].prizes;
    const base = prizes[slot] ?? prizes[slot % prizes.length];
    const pRating = node.pRating;
    const avgRating = Math.min(node.ratingCap * (1 + tier * 0.1), rivalRating != null ? (pRating + rivalRating) / 2 : pRating);
    const refRating = [110, 210, 340][tier] || 150;
    const ratingBonus = Math.max(0, (avgRating - refRating) / refRating) * 1.1 + node.step * 0.14;
    const raw = base * (1 + promotions * league.commercialPromotionRate + ratingBonus + Math.min(0.4, (d.commercialRecord?.wins || 0) * 0.015));
    const cap = node.prizeCap * (1 + tier * 0.55);
    return Math.max(10, Math.round(Math.min(raw, cap) / 5) * 5);
  }

  // 每档锁存实车和本签已领项目。换装可以改变可选任务，不能重复领同一项。
  function commercialEntries() {
    if (SA.Camp.crownWins() < 3) return [];
    const D = d, rules = SA.RULES.league.commercial;
    D.commercial ||= rules.map((_, tier) => commercialDraw(tier));
    // 玩家换上更高级车体（如四级/自由车体）或升级新版商业赛后，自动重抽仍停留在低阶车体的旧签，避免用小车对抗重型堡垒。
    let redrew = false;
    rules.forEach((_, tier) => {
      const draw = D.commercial[tier];
      if (commercialExpired(tier, draw)) {
        D.commercial[tier] = commercialDraw(tier, draw);
        redrew = true;
      }
    });
    const fresh = redrew || D.commercial.some(draw => !lockedBuild(draw));
    const closed = commercialClosed();
    const promotions = SA.Camp.crownWins() - 3, contract = D.battles;
    const entries = rules.map((rule, tier) => {
      const draw = D.commercial[tier], car = commercialCar(tier, draw);
      const carRating = SA.V.stats(car.vehicle, { ratingOnly: true }).rating;
      const key = 'commercial:' + tier, prize = commercialPrize(tier, draw.slot, promotions, carRating);
      const id = draw.build.smallSource || commercialId(tier, draw.slot);
      const goals = commercialGoals(car.vehicle, draw.goalRoll ?? (draw.goalRoll = Math.random()), tier + promotions);
      for (const g of goals) if (draw.claimed?.includes(g.goal)) g.claimed = true;
      return { key, mode: 'commercial', rank: tier + 1, met: metRival(id), name: car.name, v: car.vehicle, goals,
        change: !closed && draw.losses >= 1 ? () => {
          if (d !== D || D.battles !== contract || D.commercial[tier] !== draw || commercialClosed() || SA.current === 'battle') return;
          D.commercial[tier] = commercialDraw(tier, draw, true);
          save();
        } : null,
        lock: closed ? SA.Config.text('league_commercial_closed') : null,
        rating: carRating, prize, gifts: [], replay: true,
        start: () => {
          if (d !== D || D.battles !== contract || commercialClosed() || D.commercial[tier] !== draw || SA.Camp.crownWins() !== promotions + 3) return;
          if (commercialExpired(tier, draw)) return;
          const foe = commercialCar(tier, draw);
          const ticket = { tier, slot: draw.slot, promotions, contract: D.battles, prize,
            goals: goals.map(g => ({ ...g })) };
          D.commercialTicket = ticket;
          const started = startRival(id, { mode: 'campaign', stageKey: key, scene: ['rural', 'alley', 'suburb'][tier],
            replay: true, commercial: true, slot: draw.slot, contract: D.battles, enemyName: foe.name,
            enemyVehicle: foe.vehicle, aim: foe.aim, style: foe.style, tactic: foe.tactic,
            openingAim: foe.openingAim ?? rules[tier].openingAim,
            terrain: 'flat', bounds: SA.CAMPAIGN[tier].bounds, statMultipliers: foe.statMultipliers,
            // 过第六场后，只给中档商业赛的新出战单附厂房。原签重试沿用当时的场地，不改抽签和奖金。
            ...(tier === 1 && stageBeaten(6) ? { course: 'foundry' } : {}),
            hpMul: 1, prize, rewardMoney: true });
          if (started === false) { delete D.commercialTicket; return; }
          save();
        } };
    });
    if (fresh) save();
    return entries;
  }

  // 赛票仅对应本次出战，战报提供的金额不会参与支付。
  function commercialTicket(opts) {
    const ticket = d.commercialTicket;
    return ticket && opts.replay && opts.commercial && opts.contract === d.battles && ticket.contract === d.battles
      && opts.stageKey === 'commercial:' + ticket.tier && opts.slot === ticket.slot ? ticket : null;
  }

  // 只把重试交给本次结算页。战斗使用敌车副本，开场参数仍是赛前的完整构型和材质。
  // 续一张独立赛票，沿用原签的奖金和额外奖励；免费换签后旧重试入口失效。
  function commercialRematch(ticket, opts) {
    const owner = d, draw = d.commercial[ticket.tier];
    return () => {
      if (d !== owner || d.commercial[ticket.tier] !== draw || d.battles !== ticket.contract + 1 || d.commercialTicket || commercialClosed()) return;
      if (commercialExpired(ticket.tier, draw)) return;
      d.commercialTicket = { ...ticket, contract: d.battles, rematch: true, claimed: !!ticket.claimed };
      if (SA.Battle.start({ ...opts, contract: d.battles }) === false) { delete d.commercialTicket; return; }
      save();
    };
  }

  // 数字签继续指向旧关卡，字符串签指向独立的海选车。存档只记签号，
  // 失败、换页和读档不会重抽，材料与耐久依出战时的实车重算。
  function qualifierStage(draw, round = 0) {
    const league = SA.RULES.league;
    const car = rivalCar(draw, league.qualifierCars[draw]);
    protectRival(car.vehicle, true);
    const material = raceMaterial();
    // 首签仅给一门炮升一档，保留能被拆掉的弱点。之后每轮再提高一部分非底盘件，履带始终同材。
    let materialIndex = 0, gunRaised = false;
    SA.V.each(car.vehicle, cell => {
      const raise = round === 0 ? !gunRaised && SA.isGun(cell.id)
        : SA.MODULES[cell.id].layer !== 'chassis' && materialIndex++ % 3 < round;
      if (round === 0 && raise) gunRaised = true;
      cell.mt = Math.min(SA.MATS.length - 1, material + Number(raise));
      cell.id = SA.materialId(cell.id, cell.mt);
      cell.hp = SA.V.maxHp(cell);
    });
    // 只在海选覆盖耐久和伤害，正式精英赛沿用原车数值。
    car.statMultipliers = { ...car.statMultipliers, ...league.qualifierBalance[draw] };
    car.statMultipliers.hp = Math.max(0.85, car.statMultipliers.hp || 1);
    car.statMultipliers.damage = Math.max(0.75, car.statMultipliers.damage || 1);
    // 抽中时就固定比赛命中率。回顾复用这辆车及参数，不重新套当前轮次。
    car.aim = Math.min(car.aim, 0.58 + round * 0.1) + (round === 0 ? 0.05 : 0);
    car.rating = SA.V.stats(car.vehicle).rating;
    return car;
  }

  // 换语言后只从签号查赛名、车名。重建对手会把玩家现在的材料带进旧比赛。
  function qualifierReplayStage({ draw, stage }) {
    let name, vehicleName;
    if (typeof draw === 'number') {
      const current = SA.CAMPAIGN.flatMap(ch => ch.stages).find(s => s.challenge?.number === draw);
      name = current?.name;
      vehicleName = current?.vehicle?.name;
    } else if (Object.hasOwn(SA.RULES.league.qualifierCars, draw) && typeof SA.Config.get('ui').messages[draw] === 'string') {
      name = SA.Config.text(draw);
    }
    // 已下架的签仍可按原快照重打。
    return name ? { ...stage, name, vehicle: { ...stage.vehicle, name: vehicleName || name } } : stage;
  }

  // 已胜签保存真正交手的整车副本；以后材料成长、清空当前抽签列表也不改变回顾对手。
  function qualifierEntries() {
    const D = d, C = D.camp, league = SA.RULES.league;
    const q = C.qualifiers ||= { wins: 0, draws: [] };
    q.history ||= [];
    for (let i = 0; i < q.wins; i++) if (!q.history[i] && q.draws[i] != null)
      q.history[i] = { draw: q.draws[i], stage: qualifierStage(q.draws[i], i) };
    const entries = [];
    if (SA.Camp.crownWins() === 3 && !SA.Camp.qualified()) {
      const round = q.wins, rule = league.qualifiers[round];
      if (q.draws[round] == null) {
        const target = Math.max(100, SA.V.stats(D.vehicle).rating) * (1.12 + round * 0.15);
        const pool = rule.pool.filter(id => !q.draws.includes(id))
          .map(id => ({ id, rating: qualifierStage(id, round).rating }))
          .sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target));
        const near = pool.filter(car => car.rating <= target * 1.18);
        const fresh = near.filter(car => !recentCommercial(car.id));
        const choices = fresh.length ? fresh : near.length ? near : pool.slice(0, 1);
        q.draws[round] = choices[Math.floor(Math.random() * choices.length)].id;
      }
      q.goals ||= [];
      const draw = q.draws[round], stage = qualifierStage(draw, round);
      const goal = q.goals[round] ||= raceGoal(stage.vehicle, Math.random(), round);
      const key = 'qualifier:' + round, gift = { id: rule.gift, count: 1, mt: 1 };
      entries.push({ mode: 'qualifier', key, met: metRival(draw), rank: round + 1, next: true,
        name: stage.name, pilot: stage.pilot, v: stage.vehicle, rating: stage.rating, prize: rule.prize,
        gift, gifts: [gift], ...goal, bonus: q.claimed?.[round] ? 0 : goal.bonus,
        start: () => {
          if (D !== d || q.wins !== round || SA.Camp.crownWins() !== 3 || SA.Camp.qualified()) return;
          const foe = qualifierStage(draw, round);
          const ticket = { round, draw, contract: D.battles, ...goal, claimed: !!q.claimed?.[round], stage: foe };
          D.qualifierTicket = ticket;
          if (startRival(draw, { mode: 'campaign', stageKey: key, qualifier: draw, contract: D.battles,
            enemyVehicle: foe.vehicle, enemyName: foe.name, aim: foe.aim,
            style: foe.style, tactic: foe.tactic, terrain: foe.terrain, bounds: foe.bounds,
            statMultipliers: foe.statMultipliers, hpMul: 1, prize: rule.prize, rewardMoney: true }) === false)
            delete D.qualifierTicket;
        } });
    }
    q.history.forEach((history, round) => {
      if (!history) return;
      const stage = qualifierReplayStage(history);
      entries.push({ mode: 'qualifier', key: 'qualifier:' + round, met: true, rank: round + 1, replay: true,
        name: stage.name, v: SA.V.clone(stage.vehicle), rating: stage.rating, prize: 10, gifts: [],
        start: () => {
          if (D !== d || q.history[round] !== history) return;
          D.qualifierTicket = { round, draw: history.draw, contract: D.battles, replay: true };
          if (startRival(history.draw, { mode: 'campaign', stageKey: 'qualifier:' + round, qualifier: history.draw,
            contract: D.battles, replay: true, enemyVehicle: SA.V.clone(stage.vehicle), enemyName: stage.name,
            aim: stage.aim, style: stage.style, tactic: stage.tactic, terrain: stage.terrain, bounds: stage.bounds,
            statMultipliers: stage.statMultipliers, hpMul: 1, prize: 10, rewardMoney: true }) === false)
            delete D.qualifierTicket;
        } });
    });
    save();
    return entries;
  }

  // 以存档票据验签，败局挑战只兑现一次；回顾不给实物、不推进，也不刷新商业暂停节点。
  function settleQualifier(res, out) {
    const q = d.camp.qualifiers, opts = res.opts, ticket = d.qualifierTicket;
    if (!q || !ticket || ticket.contract !== d.battles || opts.contract !== d.battles
      || opts.stageKey !== 'qualifier:' + ticket.round || opts.qualifier !== ticket.draw
      || !!res.replay !== !!ticket.replay) return out;
    if (!ticket.replay && (q.wins !== ticket.round || SA.Camp.crownWins() !== 3 || SA.Camp.qualified())) return out;
    delete d.qualifierTicket;
    d.battles++;
    const win = res.win && !res.draw;
    out.basePrize = ticket.replay ? (res.retreated ? 0 : win ? 10 : 0) : win ? SA.RULES.league.qualifiers[ticket.round].prize : 0;
    out.bonus = ticket.replay ? 0 : commercialBonus(ticket, res).bonus || 0;
    if (out.bonus) { (q.claimed ||= [])[ticket.round] = true; out.lines.push(SA.Config.text('league_bonus_pay', formatMoney(out.bonus))); }
    d.money += out.basePrize + out.bonus;
    if (out.basePrize) out.lines.push(SA.Config.text('state_290a6c1d1bac', formatMoney(out.basePrize)));
    if (!ticket.replay) {
      out.betResult = settleBetFor(res, out.lines, 'qualifier', 'qualifier:' + ticket.round);
      updateBetStreak(res);
      if (win) {
        const rule = SA.RULES.league.qualifiers[q.wins++];
        (q.history ||= [])[ticket.round] = { draw: ticket.draw, stage: ticket.stage };
        d.wins++;
        claimUpgradePoints({ mode: 'qualifier', key: `qualifier:${ticket.round}`, qualifier: ticket.draw }, `qualifier:${ticket.round}`);
        if (!d.camp.mods.includes(rule.gift)) d.camp.mods.push(rule.gift);
        out.received = SA.Camp.giveItems([{ id: rule.gift, count: 1, mt: 1 }], out.lines, rule.gift);
        checkLicenseProgress();
        commercialClosed();
      } else if (!res.draw) d.losses++;
    }
    raceDamage(res);
    out.repairFree = false;
    save();
    return out;
  }

  // 保留手工原车，也从接近玩家评分的合法材质变体里随机选车。所有变化只存在于本场副本。
  function friendlyVariantFromVehicle(base, player) {
    const target = SA.V.stats(player).rating;
    if (Math.random() < 0.35) return SA.V.clone(base);
    const random = Math.random;
    const build = mode => {
      const v = SA.V.clone(base); let changed = 0;
      SA.V.each(v, cell => {
        const min = SA.minMt(cell.id), max = SA.maxMt(cell.id), original = Math.max(min, Math.min(max, cell.mt || min));
        let mt = original;
        if (mode === 'min') mt = min;
        else if (mode === 'max') mt = max;
        else if (random() < 0.72) mt = Math.max(min, Math.min(max, original + Math.floor(random() * 3) - 1));
        else mt = min + Math.floor(random() * (max - min + 1));
        if (mt !== original) changed++;
        cell.mt = mt;
        cell.hp = SA.mod(cell).hp;
        SA.fixCell(cell);
        cell.hp = SA.V.maxHp(cell);
      });
      // 邀约对手沿用原装车体，不受玩家当前车架的最低编制约束。仍逐件核对射界、承重和连通。
      const stats = SA.V.stats(v, { ignoreHullMin: true });
      return { v, rating: stats.rating, changed, valid: stats.canDeploy && !stats.blocked.length && !stats.overloadKg && !SA.V.issues(v).length };
    };
    const candidates = [build('min'), build('max')];
    for (let i = 0; i < 10; i++) candidates.push(build('random'));
    candidates.sort((a, b) => Math.abs(a.rating - target) + a.changed * 0.02
      - (Math.abs(b.rating - target) + b.changed * 0.02));
    const closest = candidates.filter(x => x.valid && x.changed).slice(0, 4);
    return closest.length ? closest[Math.floor(random() * closest.length)].v : SA.V.clone(base);
  }
  function friendlyVariant(spec, player) {
    return friendlyVariantFromVehicle(SA.V.showpiece(spec), player);
  }
  // 友谊赛随机探索大池：整合原展示车 + 街头改装车 + 花园与深海 + 玛莎重装 + 传奇名车（原锦标赛）。
  function buildFriendlyPool() {
    const rules = SA.RULES.friendly;
    const pool = (rules.rigs || []).map(spec => ({
      id: spec.id, style: spec.style, aim: 0.8, terrain: 'flat',
      make: () => SA.V.showpiece(spec),
    }));
    for (const line of SA.SIDE_LINES || []) {
      for (const ep of line.episodes || []) {
        pool.push({
          id: 'side:' + ep.id, style: ep.style || 'balanced', tactic: ep.tactic,
          aim: ep.aim ?? 0.75, terrain: ep.terrain || 'flat',
          make: () => SA.Side.vehicle(ep),
        });
      }
    }
    if (SA.Street?.offers) {
      for (const [i, o] of SA.Street.offers(false, { preview: true }).entries()) {
        pool.push({
          id: 'street:' + i, style: o.style || 'balanced',
          aim: o.aim ?? 0.72, terrain: o.terrain || 'flat',
          make: () => SA.Street.vehicleOf(o),
        });
      }
    }
    for (let i = 0; i < (SA.OPPONENTS || []).length; i++) {
      pool.push({
        id: 'tour:' + i,
        makeEntry: () => {
          const op = opponent(i);
          return { vehicle: op.vehicle, style: op.style, tactic: op.tactic, aim: op.aim ?? 0.8, terrain: op.terrain || 'flat' };
        },
      });
    }
    return pool;
  }

  // 荣誉按已过对手或冠军进度解锁。主线按晋级节点接入同一场战斗，只有待战签标记为下一场。
  let activeGauntlet = null;
  function gauntletEntries(board) {
    if (!['camp', 'elite', 'commercial'].includes(board) || !SA.Gauntlet || !SA.Camp.qualified()) return [];
    const D = d, contract = D.battles, rule = SA.RULES.league.gauntlet;
    const crown = SA.RULES.league.camp[SA.Camp.crownWins() - 1] || 0;
    const pressure = board === 'commercial', onRoad = board === 'camp';
    let fields = rule.fields.filter(r => onRoad ? r.mainAfter && crown >= r.mainAfter : crown >= r.after || stageBeaten(r.after));
    if (!fields.length) return [];
    let stars = 0, closed = false;
    if (pressure) {
      // 在牌桌第一次展示时就锁图和车数。换装、切页、失败、撤退、刷新都沿用同一签，胜利才换下一签。
      closed = commercialClosed();
      const max = crown >= 22 ? 3 : crown >= 16 ? 2 : 1;
      let draw = D.pressureDraw;
      if (!draw || !fields.some(f => f.field === draw.field) || !Number.isInteger(draw.stars) || draw.stars < 1 || draw.stars > max) {
        draw = D.pressureDraw = { field: fields[Math.floor(Math.random() * fields.length)].field, stars: 1 + Math.floor(Math.random() * max) };
        save();
      }
      fields = fields.filter(r => r.field === draw.field);
      stars = draw.stars;
    }
    return fields.map(row => {
      const field = row.field, key = (pressure ? 'pressure:' : 'gauntlet:') + field;
      const replay = pressure || !!D.camp.gauntletWon?.[field], plan = SA.Gauntlet.plan(field, stars);
      const prize = pressure ? Math.round(row.prize * rule.pressure[stars - 1].prize) : replay ? 0 : row.prize;
      const feeCap = pressure ? rule.pressure[stars - 1].repair : 0;
      const boss = plan.vehicles.at(-1), v = boss.vehicle;
      return { key, mode: board, gauntlet: true, pressure, stars, after: row.mainAfter, terrain: field,
        next: onRoad && SA.Camp.mainGauntlet() === row,
        name: SA.TERRAINS[field].name, v: SA.V.clone(v), met: true, rating: SA.V.stats(v, { ratingOnly: true }).rating,
        prize, feeCap, replay, gifts: [], lock: closed ? SA.Config.text('league_commercial_closed') : null,
        start(wingman = null) {
          if (D !== d || contract !== d.battles || SA.current === 'battle' || previewOnly ||
              !SA.V.stats(D.vehicle).canDeploy || wingman && !Blueprints.wingman(wingman)) return false;
          if (pressure ? D.pressureDraw?.field !== field || D.pressureDraw.stars !== stars || commercialClosed()
            : replay !== !!D.camp.gauntletWon?.[field]) return false;
          // 只在签出时复制并逐层冻结纯数据。预览、车间和战斗都持有各自副本，不能倒改原签。
          const ticket = JSON.parse(JSON.stringify({ plan, wingman }), (_, value) =>
            value && typeof value === 'object' ? Object.freeze(value) : value);
          const opts = Object.freeze({ mode: 'campaign', board, stageKey: key, replay, contract, terrain: field,
            gauntlet: ticket.plan, wingman: ticket.wingman, enemyVehicle: ticket.plan.vehicles.at(-1).vehicle,
            enemyName: boss.name, prize, pressure });
          activeGauntlet = { opts, owner: D, feeCap };
          if (SA.Battle.start(opts) === false) { activeGauntlet = null; return false; }
          return true;
        } };
    });
  }

  // 正式战斗只接受本页刚签发的那张票。切换存档、替换票面、重复提交和原签回放均不能改变资产。
  function gauntletTicket(opts) {
    return !!activeGauntlet && activeGauntlet.owner === d && activeGauntlet.opts === opts &&
      opts.contract === d.battles && opts.terrain === opts.gauntlet.field && currentSave() &&
      (opts.pressure ? d.pressureDraw?.field === opts.terrain && d.pressureDraw.stars === opts.gauntlet.stars
        : opts.replay === !!d.camp.gauntletWon?.[opts.terrain]);
  }

  function settleGauntlet(res, out) {
    const opts = res.opts;
    if (!gauntletTicket(opts) || res.mode !== 'campaign' || !!res.replay !== opts.replay) return out;
    const { feeCap } = activeGauntlet;
    activeGauntlet = null;
    const won = res.win && !res.draw && !res.retreated;
    if (!opts.replay || opts.pressure) d.battles++;
    if (opts.pressure) {
      raceDamage(res, feeCap);
      const record = d.commercialRecord;
      record.since++;
      record.results = [...(record.results || []), !!won].slice(-10);
      if (won) {
        record.wins++; record.streak++; delete d.pressureDraw;
      } else record.streak = 0;
      commercialClosed();
    } else {
      // 荣誉赛只消耗主车实际煤水，不带回本场损伤，也不替赛前已有旧伤免单。
      consume(res);
      if (won && !opts.replay) {
        SA.Camp.winGauntlet(opts.terrain);
        d.wins++;
      }
    }
    const prize = won ? opts.prize : 0;
    d.money += prize;
    if (prize) out.lines.push(SA.Config.text('state_290a6c1d1bac', formatMoney(prize)));
    save();
    // 压力赛按星级给定额奖金，没有临时彩头。账单合计与实际入账使用同一份数值。
    return { ...out, basePrize: prize, bonus: 0, repairFree: !opts.pressure };
  }

  function arenaEntries(mode) {
    const D = d;
    if (mode === 'qualifier') return qualifierEntries();
    const buildCampaignEntries = (catMode) => {
      const list = [];
      if (catMode !== 'side') SA.CAMPAIGN.slice(0, SA.Camp.chapterCount()).forEach((chapter, ci) => chapter.stages.forEach((o, si) => {
        if (o.unfinished) return;
        const number = o.challenge.number, key = `${ci},${si}`;
        // 教程完成后，三位旧对手只在初级商业赛中出现。寡妇可以看车，不能抢跑。
        const preview = catMode === 'camp' && number === 6 && SA.Camp.crownWins() === 3 && !SA.Camp.qualified();
        if (SA.Camp.category(number) !== catMode || (!preview && !SA.Camp.available(ci, si))) return;
        if (catMode === 'camp' && number <= 3 && SA.Camp.crownWins() >= 3) return;
        const stage = SA.Camp.stage(ci, si), replay = SA.Camp.beaten(ci, si);
        const rank = SA.RULES.league[catMode].indexOf(number) + 1;
        const gifts = stage.rewardItems;
        // 荣誉赛与冠军赛、商业赛统一支持奖金与三档额外奖励目标。
        const isHonor = catMode === 'elite';
        const stageRating = SA.V.stats(stage.vehicle).rating;
        const honorPrize = stage.prize || Math.max(80, Math.round(stageRating * 0.6 / 10) * 10);
        const prize = !replay && (stage.rewardMoney || isHonor) ? (isHonor ? honorPrize : stage.prize) : 0;
        let goals = null;
        if (isHonor) {
          D.honorGoalRolls ||= {};
          D.honorClaimed ||= {};
          if (D.honorGoalRolls[key] == null) D.honorGoalRolls[key] = Math.random();
          const tierLevel = Math.min(2, Math.floor(Math.max(0, number - 4) / 8)) + Math.max(0, SA.Camp.crownWins() - 3);
          goals = commercialGoals(stage.vehicle, D.honorGoalRolls[key], tierLevel);
          const claimed = D.honorClaimed[key] || [];
          for (const g of goals) if (claimed.includes(g.goal)) g.claimed = true;
        }
        const title = SA.Config.text("state_535d83469241", String(rank).padStart(2, '0'), stage.name);
        list.push({ key, mode: catMode, number, met: replay || metRival(number), rank, promotion: stage.challenge.promotion, gift: gifts[0], gifts, goals, name: stage.name, pilot: stage.pilot, blurb: stage.blurb, v: stage.vehicle, raw: stage.vehicle, hpMul: 1, rating: SA.V.stats(stage.vehicle).rating, prize, boss: stage.boss, terrain: stage.terrain || 'flat', course: stage.course, bounds: chapter.bounds, replay, next: !replay && !preview,
          tag: [replay ? 'ok' : 'next', 'Boss'], title, lock: preview ? SA.Config.text('league_qualifier_lock', D.camp.qualifiers?.wins || 0) : null,
          start: () => {
            if (D !== d || preview || !SA.Camp.available(ci, si) || replay !== SA.Camp.beaten(ci, si)) return;
            if (D.opening?.phase === 'build') {
              if (!openingReady()) return;
              D.opening.phase = 'complete';
              save();
            }
            const latest = SA.Camp.stage(ci, si);
            if (isHonor && goals?.length) {
              D.honorTicket = { key, contract: D.battles, goals: goals.map(g => ({ ...g })) };
            } else delete D.honorTicket;
            const latestPrize = isHonor ? (latest.prize || Math.max(80, Math.round(SA.V.stats(latest.vehicle).rating * 0.6 / 10) * 10)) : latest.prize;
            const started = startRival(number, { mode: 'campaign', stageKey: key, storyKey: key, replay, honor: isHonor, contract: D.battles, enemyVehicle: latest.vehicle, enemyName: latest.name, aim: latest.aim, style: latest.style, tactic: latest.challenge.tactic, terrain: latest.terrain, course: latest.course, bounds: chapter.bounds, boss: latest.boss, statMultipliers: latest.statMultipliers, hpMul: 1, prize: !replay && (latest.rewardMoney || isHonor) ? latestPrize : 0, rewardMoney: latest.rewardMoney || isHonor, victoryRepairFree: latest.victoryRepairFree, repairFree: latest.repairFree === true, uniqueLoot: latest.uniqueLoot || [] });
            if (started === false) delete D.honorTicket;
          } });
      }));
      if (catMode === 'elite') {
        // 将精选友谊赛奇观与高级传奇名车穿插混入荣誉赛，按对应主线荣誉节点同步开放。
        const extras = SA.RULES.league?.honorExtras || [];
        const stageOpen = num => {
          for (let ci = 0; ci < SA.Camp.chapterCount(); ci++) {
            const stages = SA.CAMPAIGN[ci]?.stages || [];
            for (let si = 0; si < stages.length; si++) {
              if (!stages[si].unfinished && stages[si].challenge.number === num) {
                return SA.Camp.available(ci, si) || SA.Camp.beaten(ci, si);
              }
            }
          }
          return false;
        };
        const buildHonorExtra = (spec) => {
          const car = resolvePoolCar(spec.id, spec.mt || null);
          if (!car) return null;
          const key = 'honor:' + spec.id;
          const replay = !!D.camp.honorWon?.[key];
          const carRating = SA.V.stats(car.vehicle).rating;
          const honorPrize = spec.prize || Math.max(100, Math.round(carRating * 0.6 / 10) * 10);
          const prize = !replay ? honorPrize : 0;
          D.honorGoalRolls ||= {};
          D.honorClaimed ||= {};
          if (D.honorGoalRolls[key] == null) D.honorGoalRolls[key] = Math.random();
          const tierLevel = Math.min(2, Math.floor(Math.max(0, (spec.after || 8) - 4) / 8)) + Math.max(0, SA.Camp.crownWins() - 3);
          const goals = commercialGoals(car.vehicle, D.honorGoalRolls[key], tierLevel);
          const claimed = D.honorClaimed[key] || [];
          for (const g of goals) if (claimed.includes(g.goal)) g.claimed = true;
          const displayName = spec.name || car.name;
          return {
            key, mode: 'elite', honorExtra: true, honorId: spec.id, afterNumber: spec.after,
            met: replay || metRival(spec.id), rank: 0, gifts: [], goals,
            name: displayName, pilot: car.pilot, blurb: car.blurb, v: car.vehicle, raw: car.vehicle,
            hpMul: 1, rating: carRating, prize, boss: !!spec.boss, terrain: car.terrain || 'flat',
            bounds: car.bounds, replay, next: !replay,
            tag: [replay ? 'ok' : 'next', spec.boss ? 'Boss' : ''],
            title: displayName, lock: null,
            start: () => {
              if (D !== d || replay !== !!D.camp.honorWon?.[key]) return;
              const fresh = resolvePoolCar(spec.id, spec.mt || null);
              if (!fresh) return;
              if (goals?.length) D.honorTicket = { key, contract: D.battles, goals: goals.map(g => ({ ...g })) };
              else delete D.honorTicket;
              const started = startRival(spec.id, {
                mode: 'campaign', stageKey: key, storyKey: key, replay, honor: true, honorExtra: true, honorId: spec.id,
                contract: D.battles, enemyVehicle: fresh.vehicle, enemyName: displayName,
                aim: spec.aim ?? fresh.aim ?? 0.78, style: fresh.style, tactic: fresh.tactic,
                terrain: fresh.terrain || 'flat', bounds: fresh.bounds, boss: !!spec.boss, hpMul: 1,
                prize: !replay ? honorPrize : 0, rewardMoney: true, victoryRepairFree: false, repairFree: false, uniqueLoot: [],
              });
              if (started === false) delete D.honorTicket;
            },
          };
        };
        const merged = [];
        const used = new Set();
        for (const item of list) {
          merged.push(item);
          for (const spec of extras) {
            if (used.has(spec.id) || spec.after !== item.number) continue;
            if (!stageOpen(spec.after)) continue;
            const built = buildHonorExtra(spec);
            if (built) { merged.push(built); used.add(spec.id); }
          }
        }
        // 已通关或主线节点已开放但未挂在当前循环项后的扩展荣誉赛一并补入尾部。
        for (const spec of extras) {
          if (used.has(spec.id) || !stageOpen(spec.after)) continue;
          const built = buildHonorExtra(spec);
          if (built) { merged.push(built); used.add(spec.id); }
        }
        merged.forEach((item, idx) => {
          item.rank = idx + 1;
          item.title = SA.Config.text("state_535d83469241", String(item.rank).padStart(2, '0'), item.name);
        });
        return merged;
      }
      if (catMode === 'side' || catMode === 'extra') for (const e of SA.Side.entries()) {
        if (SA.Camp.sideCategory(e.key) === catMode) list.push({ ...e, mode: catMode, met: e.replay || metRival(e.key) });
      }
      return list;
    };
    const buildStreetEntries = () => {
      if (!SA.Camp.has('street') || !SA.Street?.offers) return [];
      const me = SA.V.stats(D.vehicle).rating;
      return SA.Street.offers().map((o, i) => {
        const tier = SA.STREET_TIERS[i];
        const v = SA.Street.vehicleOf(o), cap = SA.Street.cap(i);
        return { key: 'street:' + i, streetIndex: i, subGroup: 'street', met: !!o.met, name: o.name, pilot: o.pilot, blurb: SA.Config.text("state_72c6ba1f6c5b"), v, rating: o.rating, prize: o.prize, terrain: o.terrain || 'flat',
          tag: ['', SA.Config.text("state_2b94bb840fd2", `${cap}`)], title: `${tier.name} · ${o.name}`, lock: me > cap ? SA.Config.text("state_4ef28d7ca4c7", `${me}`, `${cap}`) : null,
          start: () => {
            if (SA.Battle.start({ mode: 'street', streetTier: i, contract: D.battles, enemyVehicle: v, enemyName: o.name, aim: o.aim, terrain: o.terrain, hpMul: 1, prize: o.prize }) === false) return;
            o.met = true;
            save();
          } };
      });
    };
    const buildTourEntries = () => {
      if (!SA.Camp.has('season')) return [];
      return SA.OPPONENTS.slice(0, D.round + 1).map((_, i) => {
        const op = opponent(i);
        const season = D.season;
        const bv = SA.V.battleCopy(op.vehicle, op.hpMul, true);
        return { key: 'tour:' + i, tourRound: i, subGroup: 'tour', met: i < D.round || metRival(op.rival), name: op.name, pilot: op.pilot, blurb: op.blurb, v: bv, raw: op.vehicle, hpMul: op.hpMul, rating: SA.V.stats(bv).rating, prize: op.prize, terrain: op.terrain,
          boss: i === SA.OPPONENTS.length - 1,
          tag: i < D.round ? ['ok', SA.Config.text("state_730671f5a683")] : ['next', SA.Config.text("state_6439bf33ade5")],
          title: SA.Config.text("state_f98b29d88349", `${i + 1}`, `${op.name}`), lock: i < D.round ? SA.Config.text("state_5c9b23250da9") : null,
          start: () => {
            if (D !== d || D.season !== season || D.round !== i) return;
            startRival(op.rival, { mode: 'tournament', season, round: i, contract: D.battles, enemyVehicle: op.vehicle, enemyName: op.name, aim: op.aim, style: op.style, tactic: op.tactic, terrain: op.terrain, boss: i === SA.OPPONENTS.length - 1, hpMul: op.hpMul, prize: op.prize });
          } };
      });
    };
    if (mode === 'commercial') {
      // 商业赛只保留三档悬赏签；原额外挑战及重装/花园/深海车型已全部整合进商业赛抽签池。
      return commercialEntries().map(e => ({ ...e, commercialTier: e.rank - 1, subGroup: 'commercial' }));
    }
    // 友谊赛：纯粹的大问号随机探索，把原展示车 + 街头赛 + 花园与深海 + 玛莎重装 + 传奇名车全部并入随机池。
    if (mode === 'friendly') {
      if (SA.Camp.crownWins() < 3) return [];
      const player = SA.V.repairedCopy(D.vehicle), rules = SA.RULES.friendly;
      return [{ mode, key: 'random', subGroup: 'friendly', name: SA.Config.text('league_friendly'), player, prize: 0,
        start: () => {
          if (D !== d || !SA.V.stats(player).canDeploy) return false;
          const pool = buildFriendlyPool();
          const pick = pool[Math.floor(Math.random() * pool.length)];
          const meta = pick.makeEntry ? pick.makeEntry() : { vehicle: pick.make(), style: pick.style, tactic: pick.tactic, aim: pick.aim, terrain: pick.terrain };
          const v = friendlyVariantFromVehicle(meta.vehicle, player);
          return SA.Battle.start({ mode, friendlyId: pick.id, sandboxVehicle: player, enemyVehicle: v,
            enemyName: v.name, aim: meta.aim ?? 0.8, style: meta.style, tactic: meta.tactic,
            terrain: meta.terrain || 'flat', bounds: rules.bounds, frontGap: rules.frontGap });
        } }];
    }
    // 开发工具独立加载，正式站点和普通模拟器均不生成自由赛签位。
    if (mode === 'free') return !SA.RELEASE && SA.FreeArena ? SA.FreeArena.entries() : [];
    // 模拟器按关号取原车，主赛程、继续游戏、战报与重试则共同使用这份穿插后的签序。
    if (mode === 'camp') {
      const main = gauntletEntries(mode);
      return buildCampaignEntries(mode).flatMap(e => [e, ...main.filter(g => g.after === e.number)]);
    }
    if (['elite', 'extra', 'side'].includes(mode)) return buildCampaignEntries(mode);
    if (mode === 'tour') return buildTourEntries().map(e => ({ ...e, key: e.tourRound }));
    if (mode === 'street') return buildStreetEntries().map(e => ({ ...e, key: e.streetIndex }));
    return [];
  }


  // 下注和撤回只变更存档；按赛事模式与签位隔离注单，防止跨赛误消耗。
  function placeBet(amount, odds, mode = null, key = null) {
    d.money -= amount;
    d.bet = { amount, odds };
    if (mode) d.bet.mode = mode;
    if (key != null) d.bet.key = key;
    save();
  }
  function cancelBet() { if (!d.bet) return; d.money += d.bet.amount; d.bet = null; save(); }
  function betMatches(mode, key = null) {
    if (!d.bet) return false;
    if (mode === 'camp' || mode === 'tour') {
      if (!d.bet.mode) return true;
      return d.bet.mode === mode && (d.bet.key == null || key == null || d.bet.key === key);
    }
    return d.bet.mode === mode && (d.bet.key == null || key == null || d.bet.key === key);
  }
  function settleBetFor(res, lines, mode, key = null) {
    if (!betMatches(mode, key)) return null;
    const b = d.bet;
    let result;
    if (res.draw) {
      d.money += b.amount;
      lines.push(SA.Config.text("state_eff3661cdc95", `${formatMoney(b.amount)}`));
      result = { status: 'draw', amount: b.amount, odds: b.odds, payout: b.amount };
    } else if (res.win) {
      const pay = Math.round(b.amount * b.odds);
      d.money += pay;
      lines.push(SA.Config.text("state_38a6f36039cc", `${formatMoney(pay)}`));
      result = { status: 'win', amount: b.amount, odds: b.odds, payout: pay };
    } else {
      lines.push(SA.Config.text("state_606dd2cb5e39", `${formatMoney(b.amount)}`));
      result = { status: 'loss', amount: b.amount, odds: b.odds, payout: 0 };
    }
    d.bet = null;
    return result;
  }
  function updateBetStreak(res) {
    const rec = d.betRecord ||= { winStreak: 0, lossByTarget: {} };
    rec.lossByTarget ||= {};
    if (res.draw) return;
    const targetKey = betTargetKey({ targetKey: res.opts?.stageKey || res.opts?.rival || res.opts?.round || res.enemyName });
    if (rec.targetKey && rec.targetKey !== targetKey) delete rec.lossByTarget[rec.targetKey];
    rec.targetKey = targetKey;
    if (res.win) { rec.winStreak = (rec.winStreak || 0) + 1; delete rec.lossByTarget[targetKey]; }
    else if (!res.retreated) { rec.lossByTarget[targetKey] = Math.min(4, (rec.lossByTarget[targetKey] || 0) + 1); rec.winStreak = 0; }
  }

  // 战斗期间有临时最大耐久加成的模块（如双足骑士盾、装甲铁壁专精）按剩余比例折回基础耐久，避免结算后溢出回血。
  function storedBattleHp(cell, battleCell) {
    if (!battleCell) return 0;
    const baseMax = SA.V.maxHp(cell);
    if (battleCell.max > 0 && battleCell.max !== baseMax)
      return Math.max(0, Math.min(baseMax, battleCell.hp / battleCell.max * baseMax));
    return Math.max(0, battleCell.hp);
  }

  // 战斗结算只更新存档并返回原提示；缴获与解锁弹窗由视觉层按顺序呈现。
  const drawFee = (prize) => Math.max(ECON.drawFeeMinimum, Math.round(prize * ECON.drawFeeRate / ECON.drawFeeStep) * ECON.drawFeeStep);
  function settleBattle(res, { claimVictoryRepair = false } = {}) {
    const lines = [], pre = [], money0 = d.money;
    // 序战结尾由独立演出回调调用 finishOpeningDuel，任何重复的通用结算都不能写入正式资产或战绩。
    if (res.opts?.openingDuel) return { lines, pre, money0 };
    if (res.opts?.gauntlet) return settleGauntlet(res, { lines, pre, money0 });
    // 败局、平局都可能留在原位，不能仅凭对手判断是否已结算。先核对开战序号，再记战损、出场费和利息。
    if (res.opts?.contract != null && res.opts.contract !== d.battles) return { lines, pre, money0 };
    // 锦标赛每季都从首轮开始，旧赛季的回调不能替下一季推进。
    if (res.mode === 'tournament' && (res.replay || !SA.Camp.has('season') || res.opts?.season !== d.season ||
        res.opts.round !== d.round || res.opts.contract !== d.battles)) return { lines, pre, money0 };
    let received = [];
    // 只有回车间入口的胜利战报随结算领取免修。独立维修按钮仍可手动领取，复赛不再领取首胜待遇。
    const repairFree = res.mode === 'campaign' && (res.opts?.repairFree === true ||
      (claimVictoryRepair && res.win && !res.draw && !res.replay && res.opts?.victoryRepairFree === true));
    // 教学关的全结果免修只处理当前参赛车；重打虽不记战损，原有旧伤也一并免修。
    const repairCurrentVehicle = () => {
      let count = 0;
      SA.V.each(d.vehicle, cell => { if (cell.hp < SA.V.maxHp(cell)) { cell.hp = SA.V.maxHp(cell); count++; } });
      return count;
    };
    // 支线（SA.Side）单独结算；旧链接或脚本传入已取消的遭遇战（没有支线编号）时，不结算战损、奖励或旧档进度。
    if (res.mode === 'side') return settleSide(res, { lines, pre, money0 });
    // 正式与开发入口都要求关卡编号。重复回调、越关及伪装成重打的结果不能改动进度或奖励。
    let stage;
    if (res.mode === 'campaign') {
      if (res.opts?.qualifier != null) return settleQualifier(res, { lines, pre, money0 });
      if (res.opts?.commercial) {
        const ticket = commercialTicket(res.opts);
        if (!res.replay || !ticket) return { lines, pre, money0 };
        const rawPrize = ticket.prize ?? commercialPrize(ticket.tier, ticket.slot, ticket.promotions);
        const prize = prizeWithSponsor(rawPrize);
        const { bonus = 0, earned = [], parts = [] } = commercialBonus(ticket, res);
        delete d.commercialTicket;
        d.battles++;
        raceDamage(res);
        const record = d.commercialRecord ||= { wins: 0, streak: 0, progress: SA.Camp.crownWins() + (d.camp.qualifiers?.wins || 0), since: 0 };
        record.since++;
        const draw = d.commercial[ticket.tier], won = res.win && !res.draw;
        record.results = [...(record.results || []), !!won].slice(-10);
        if (draw.slot === ticket.slot) {
          if (won) d.commercial[ticket.tier] = commercialDraw(ticket.tier, draw);
          else {
            if (!res.draw && !res.retreated) draw.losses = (draw.losses || 0) + 1;
            if (earned.length) draw.claimed = [...new Set([...(draw.claimed || []), ...earned.map(g => g.goal)])];
          }
        }
        for (const goal of earned) goal.claimed = true;
        d.money += bonus;
        if (bonus) lines.push(SA.Config.text('league_bonus_pay', formatMoney(bonus)));
        let received = [];
        if (parts.length) {
          received = SA.Camp.giveItems(parts.map(p => ({ id: p.id, mt: p.mt || 1, count: p.count || 1 })), lines);
        }
        if (res.win && !res.draw) {
          record.wins++; record.streak++;
          d.money += prize;
          lines.push(SA.Config.text('state_290a6c1d1bac', formatMoney(prize)));
        } else record.streak = 0;
        const betResult = settleBetFor(res, lines, 'commercial', res.opts.stageKey);
        updateBetStreak(res);
        const closed = commercialClosed();
        save();
        const retryCommercial = !closed && !res.win && !ticket.rematch ? commercialRematch(ticket, res.opts) : null;
        return { lines, pre, money0, basePrize: res.win && !res.draw ? prize : 0, bonus, earned, received, retryCommercial, betResult, repairFree: false };
      }
      if (res.opts?.honorExtra) {
        const key = String(res.opts?.stageKey || '');
        const spec = (SA.RULES.league?.honorExtras || []).find(x => 'honor:' + x.id === key);
        if (!spec || !!res.replay !== !!d.camp.honorWon?.[key]) return { lines, pre, money0 };
      } else {
        const key = /^(\d+),(\d+)$/.exec(String(res.opts?.stageKey || ''));
        stage = key && SA.Camp.stage(+key[1], +key[2]);
        if (!stage) return { lines, pre, money0 };
        if (!SA.Camp.available(stage.ci, stage.si) || !!res.replay !== SA.Camp.beaten(stage.ci, stage.si))
          return { lines, pre, money0 };
      }
    }
    consume(res);
    if (res.replay) {
      let bonus = 0, earned = [];
      // 荣誉赛重打仍可补领尚未完成的绿/红/金三档额外奖励目标。
      const hTicket = res.mode === 'campaign' && res.opts?.honor && d.honorTicket
        && d.honorTicket.key === res.opts.stageKey && d.honorTicket.contract === res.opts.contract ? d.honorTicket : null;
      delete d.honorTicket;
      if (hTicket) {
        const hit = commercialBonus(hTicket, res);
        bonus = hit.bonus || 0; earned = hit.earned || [];
        if (earned.length) {
          d.honorClaimed ||= {};
          d.honorClaimed[hTicket.key] = [...new Set([...(d.honorClaimed[hTicket.key] || []), ...earned.map(g => g.goal)])];
          for (const g of earned) g.claimed = true;
        }
        if (bonus) { d.money += bonus; lines.push(SA.Config.text('league_bonus_pay', formatMoney(bonus))); }
        if (hit.parts?.length) received = SA.Camp.giveItems(hit.parts.map(p => ({ id: p.id, mt: p.mt || 1, count: p.count || 1 })), lines);
      }
      const repaired = repairFree ? repairCurrentVehicle() : 0;
      d.news = res.win ? SA.Config.text("state_418ea32bb605", `${d.vehicle.name}`, `${res.enemyName}`) : SA.Config.text("state_fff0caf5f77d", `${d.vehicle.name}`, `${res.enemyName}`);
      save();
      return { lines, pre, money0, repairFree, repaired, bonus, earned, received };
    }
    if (res.mode !== 'friendly') d.battles++;
    // 主线与锦标赛判负、平局和撤退都保留出战前车况。原有旧伤照旧，胜利仍带回战损。
    const retry = (res.mode === 'campaign' || res.mode === 'tournament') && !res.win;
    if (res.mode !== 'friendly' && !retry) {
      // 损伤带回车间
      SA.V.each(d.vehicle, (cell, r, c, layer) => {
        if (cell.hp <= 0) return;
        const b = res.playerVehicle[layer][r][c];
        cell.hp = storedBattleHp(cell, b);
      });
    }
    const repaired = repairFree ? repairCurrentVehicle() : 0;
    if (res.mode === 'street') {
      const tier = SA.STREET_TIERS[res.opts.streetTier];
      if (res.draw) {
        const fee = drawFee(res.prize);
        d.money += fee;
        lines.push(SA.Config.text("state_5c577430044b", `${formatMoney(fee)}`));
        d.news = SA.Config.text("state_573d02ff78fc", `${d.vehicle.name}`, `${tier.name}`, `${res.enemyName}`);
      } else if (res.win) {
        d.money += res.prize; d.wins++;
        lines.push(SA.Config.text("state_290a6c1d1bac", `${formatMoney(res.prize)}`));
        d.news = SA.Config.text("state_7c0c433fd8e0", `${d.vehicle.name}`, `${tier.name}`, `${res.enemyName}`, `${formatMoney(res.prize)}`);
      } else {
        d.losses++;
        d.news = SA.Config.text("state_473121b65de9", `${d.vehicle.name}`, `${tier.name}`, `${res.enemyName}`);
      }
      lines.push(SA.Config.text("state_b1f7494b85c2"));
      SA.Street.consume(res.opts.streetTier);
    } else if (res.mode === 'campaign' && res.opts?.honorExtra) {
      const key = String(res.opts?.stageKey || '');
      const hTicket = d.honorTicket && d.honorTicket.key === key && d.honorTicket.contract === res.opts.contract ? d.honorTicket : null;
      delete d.honorTicket;
      let bonus = 0, earned = [], honorParts = [];
      if (hTicket) {
        const hit = commercialBonus(hTicket, res);
        bonus = hit.bonus || 0; earned = hit.earned || []; honorParts = hit.parts || [];
        if (earned.length) {
          d.honorClaimed ||= {};
          d.honorClaimed[key] = [...new Set([...(d.honorClaimed[key] || []), ...earned.map(g => g.goal)])];
          for (const g of earned) g.claimed = true;
        }
        if (bonus) { d.money += bonus; lines.push(SA.Config.text('league_bonus_pay', formatMoney(bonus))); }
      }
      if (d.debt && !retry) { const add = Math.ceil(d.debt * interestRate()); d.debt += add; lines.push(SA.Config.text("state_36815345bf25", `${formatMoney(add)}`)); }
      let betResult = null;
      if (res.draw) {
        const fee = drawFee(res.prize);
        d.money += fee;
        lines.push(SA.Config.text("state_a6ac8369e030", `${formatMoney(fee)}`));
        betResult = settleBetFor(res, lines, 'elite', key);
        d.news = SA.Config.text("state_dbdf2560827e", `${d.vehicle.name}`, `${res.enemyName}`);
      } else if (res.win) {
        const winPrize = prizeWithSponsor(res.prize);
        if (winPrize) { d.money += winPrize; lines.push(SA.Config.text("state_290a6c1d1bac", `${formatMoney(winPrize)}`)); }
        d.wins++;
        const rep = (res.flawless ? TOUR.flawlessReputation : TOUR.winReputation) + (res.surrendered ? TOUR.surrenderReputation : 0);
        d.rep += rep;
        lines.push(SA.Config.text("state_7b32c1800380", `${rep}`, `${[res.flawless ? SA.Config.text("state_d0f66ceb762f") : '', res.surrendered ? SA.Config.text("state_8494a30bb010") : ''].filter(Boolean).map(x => `（${x}）`).join('')}`));
        betResult = settleBetFor(res, lines, 'elite', key);
        d.camp.honorWon ||= {};
        d.camp.honorWon[key] = true;
        claimUpgradePoints({ honorExtra: true, key, boss: !!res.opts?.boss }, key);
        // 扩展荣誉赛首胜：仅 3 位阶段强敌与 3 位扩展 BOSS 额外赠送稀有锭，避免白送通胀架空材料商店。
        const hSpec = (SA.RULES.league?.honorExtras || []).find(x => 'honor:' + x.id === key);
        const hDrop = res.opts?.boss
          ? { wootz: 1, aether: 1 }
          : (hSpec && ['rig:viper', 'rig:bull', 'rig:fist'].includes(hSpec.id)) ? { wootz: 1 } : null;
        if (hDrop) {
          addIngots(hDrop);
          for (const k in hDrop) if (hDrop[k] > 0) lines.push(SA.Config.text('camp_drop_ingot', SA.INGOTS[k].name, hDrop[k]));
        }
        checkLicenseProgress();
        const survivors = SA.Camp.eligibleSalvage(res.survivors || []);
        const loot = SA.Camp.salvageOptions(survivors, false);
        if (loot.length) pre.push({ kind: 'salvage', survivors: loot });
        d.news = SA.Config.text('league_optional_win', d.vehicle.name, res.enemyName);
      } else {
        d.losses++;
        betResult = settleBetFor(res, lines, 'elite', key);
        d.news = SA.Config.text("state_5a7f94983b30", `${d.vehicle.name}`, `${res.enemyName}`, `${SA.Camp.has('garage') ? SA.Config.text("state_92ef37250041") : SA.Config.text("state_94a8c6ec0f16")}`);
      }
      if (honorParts.length) {
        const extraItems = SA.Camp.giveItems(honorParts.map(p => ({ id: p.id, mt: p.mt || 1, count: p.count || 1 })), lines);
        received = [...received, ...extraItems];
      }
      SA.S.save();
      return { lines, pre, money0, repairFree, repaired, received, betResult, bonus, earned };
    } else if (res.mode === 'campaign' || res.mode === 'tournament') {
      const camp = res.mode === 'campaign';
      const cat = camp ? SA.Camp.category(stage.challenge.number) : 'tour';
      // 冠军赛、荣誉赛和原锦标赛结算本场下注票据。额外挑战沿用可选赛规则，
      // 不应消耗玩家挂在其他场次上的注单，也不应改写下注连胜记录。
      const betMode = !camp ? 'tour' : cat;
      const allowBet = !camp || cat === 'camp';
      const hTicket = camp && res.opts?.honor && d.honorTicket
        && d.honorTicket.key === res.opts.stageKey && d.honorTicket.contract === res.opts.contract ? d.honorTicket : null;
      delete d.honorTicket;
      let bonus = 0, earned = [], honorParts = [];
      if (hTicket) {
        const hit = commercialBonus(hTicket, res);
        bonus = hit.bonus || 0; earned = hit.earned || []; honorParts = hit.parts || [];
        if (earned.length) {
          d.honorClaimed ||= {};
          d.honorClaimed[hTicket.key] = [...new Set([...(d.honorClaimed[hTicket.key] || []), ...earned.map(g => g.goal)])];
          for (const g of earned) g.claimed = true;
        }
        if (bonus) { d.money += bonus; lines.push(SA.Config.text('league_bonus_pay', formatMoney(bonus))); }
      }
      // 锦标赛只免去重试的新战损，旧档未还的贷款仍逐场计息。
      if (d.debt && (!camp || !retry)) { const add = Math.ceil(d.debt * interestRate()); d.debt += add; lines.push(SA.Config.text("state_36815345bf25", `${formatMoney(add)}`)); }
      // 关卡关闭金币时，平局也不发最低 5 金币的出场费；赌注仍按原规则退回。
      const earlyOpening = camp && !!d.opening && stage.challenge.number <= 3;
      // 教程赛奖金只发一次，平局重试不得提取出场费。
      const rewardMoney = (!camp || res.opts?.rewardMoney) && (!earlyOpening || res.win);
      if (retry && !repairFree && !camp) lines.push(SA.Config.text('league_tour_condition'));
      let betResult = null;
      if (res.draw) {
        if (rewardMoney) {
          const fee = drawFee(res.prize);
          d.money += fee;
          lines.push(SA.Config.text("state_a6ac8369e030", `${formatMoney(fee)}`));
        } else lines.push(SA.Config.text("state_d9a135d78404"));
        if (allowBet) betResult = settleBetFor(res, lines, betMode, camp ? res.opts?.stageKey : res.opts?.round);
        d.news = SA.Config.text("state_dbdf2560827e", `${d.vehicle.name}`, `${res.enemyName}`);
      } else if (res.win) {
        const sideBefore = camp && SA.Side ? SA.Side.openIds() : null;
        const winPrize = prizeWithSponsor(res.prize);
        if (rewardMoney) d.money += winPrize;
        d.wins++;
        const rep = (res.flawless ? TOUR.flawlessReputation : TOUR.winReputation) + (res.surrendered ? TOUR.surrenderReputation : 0);
        d.rep += rep;
        if (rewardMoney) lines.push(SA.Config.text("state_290a6c1d1bac", `${formatMoney(res.prize)}`));
        lines.push(SA.Config.text("state_7b32c1800380", `${rep}`, `${[res.flawless ? SA.Config.text("state_d0f66ceb762f") : '', res.surrendered ? SA.Config.text("state_8494a30bb010") : ''].filter(Boolean).map(x => `（${x}）`).join('')}`));
        if (allowBet) betResult = settleBetFor(res, lines, betMode, camp ? res.opts?.stageKey : res.opts?.round);
        // 先按获胜前的进度筛掉普通赠品和以后各关的保留件，再推进进度。
        // 只把已抽出的实物交给缴获窗口，避免刚分配的候选在展示时被重新抽取。
        const survivors = SA.Camp.eligibleSalvage(res.survivors || [], stage?.challenge.gift.id);
        const r = camp ? SA.Camp.win(stage) : null;
        if (camp) {
          claimUpgradePoints({ ...stage, mode: 'campaign', key: res.opts?.stageKey, boss: stage.boss || res.opts?.boss });
          // 常规荣誉赛首胜：仅 5 位赛段关底精英（#9/#15/#21/#27/#32）赠送稀有锭，其余场次主打英镑、星标与专精点。
          if (cat === 'elite') {
            const num = stage.challenge.number || 0;
            const ELITE_INGOT_DROPS = {
              9: { wootz: 1 },
              15: { wootz: 1 },
              21: { wootz: 1, aether: 1 },
              27: { wootz: 1, aether: 1 },
              32: { wootz: 2, aether: 1 },
            };
            const eDrop = ELITE_INGOT_DROPS[num] || null;
            if (eDrop) {
              addIngots(eDrop);
              for (const k in eDrop) if (eDrop[k] > 0) lines.push(SA.Config.text('camp_drop_ingot', SA.INGOTS[k].name, eDrop[k]));
            }
          }
          checkLicenseProgress();
        }
        const loot = SA.Camp.salvageOptions(survivors, !camp);
        if (loot.length) pre.push({ kind: 'salvage', survivors: loot });
        else if (!camp) lines.push(SA.Config.text("state_af3d68d7645f"));
        if (camp) {
          received = r.received || [];
          lines.push(...r.lines);
          for (const u of r.unlocks) pre.push({ kind: 'unlock', unlock: u });
          // 主线推进后新开放的支线关
          if (sideBefore) for (const f of SA.Side.newlyOpen(sideBefore)) pre.push({ kind: 'unlock', unlock: { title: SA.Config.text('state_side_open_title'), u: { lines: [SA.Config.text('state_side_episode_open', f.line.name, f.i + 1)] } } });
          const st = SA.Camp.current();
          d.news = cat !== 'camp' ? SA.Config.text('league_optional_win', d.vehicle.name, res.enemyName)
            : SA.Camp.done() ? SA.Config.text("state_dacfe49efade", d.vehicle.name)
            : !st ? SA.Config.text("state_campaign_pending", `${d.vehicle.name}`, `${res.enemyName}`)
            : SA.Config.text("state_affd2276d447", d.vehicle.name, res.enemyName);
        } else {
          d.round++;
          if (d.round >= SA.OPPONENTS.length) {
            d.champion++; d.season++; d.round = 0;
            SA.S.addIngots({ aether: TOUR.championAether });
            lines.push(SA.Config.text("state_22bb495c0f1e", `${d.season - 1}`, `${SA.INGOTS.aether.name}`));
            d.news = SA.Config.text("state_ffbd8f26ec18", `${d.vehicle.name}`, `${d.season - 1}`);
          } else {
            d.news = SA.Config.text("state_86eae551bda0", `${d.vehicle.name}`, `${res.enemyName}`, `${d.round + 1}`);
          }
        }
      } else {
        d.losses++;
        if (allowBet) betResult = settleBetFor(res, lines, betMode, camp ? res.opts?.stageKey : res.opts?.round);
        d.news = SA.Config.text("state_5a7f94983b30", `${d.vehicle.name}`, `${res.enemyName}`, `${SA.Camp.has('garage') ? SA.Config.text("state_92ef37250041") : SA.Config.text("state_94a8c6ec0f16")}`);
      }
      if (honorParts.length) {
        const extraItems = SA.Camp.giveItems(honorParts.map(p => ({ id: p.id, mt: p.mt || 1, count: p.count || 1 })), lines);
        received = [...received, ...extraItems];
      }
      if (allowBet && (!camp || stage.challenge.number > 3)) updateBetStreak(res);
      SA.S.save();
      return { lines, pre, money0, repairFree, repaired, received, betResult, bonus, earned };
    } else {
      lines.push(SA.Config.text("state_19588cbff97b"));
    }
    SA.S.save();
    return { lines, pre, money0, repairFree, repaired, received };
  }

  // 额外挑战无奖金，不计声望、赌注、利息或战损，玩家可在开放后随时尝试。
  // 首胜发关卡写好的固定奖励（奖金只在 rewardMoney 时发），并照常从对手车上缴获一件；赢过以后再打按重打（不奖不罚）。
  function settleSide(res, out) {
    const { lines, pre } = out;
    const found = SA.Side && SA.Side.find(res.opts?.sideId);
    if (!found || !SA.Side.canStart(res.opts) || !!res.replay !== SA.Side.won(found.ep.id)) return out;
    const { ep } = found;
    consume(res);
    const me = d.vehicle.name, foe = res.enemyName;
    if (res.replay) {
      d.news = res.win ? SA.Config.text('state_418ea32bb605', me, foe) : SA.Config.text('state_fff0caf5f77d', me, foe);
      save();
      return out;
    }
    d.battles++;
    if (res.draw) d.news = SA.Config.text('state_side_draw', me, foe);
    else if (res.win) {
      d.wins++;
      if (ep.rewardMoney && res.prize) { d.money += res.prize; lines.push(SA.Config.text('state_290a6c1d1bac', formatMoney(res.prize))); }
      claimUpgradePoints({ mode: 'side', key: ep.id, sideId: ep.id, boss: ep.boss }, `side:${ep.id}`);
      out.received = SA.Camp.giveItems(ep.rewardItems, lines);
      SA.S.addIngots(ep.drop);
      const loot = SA.Camp.salvageOptions(res.survivors || []);
      if (loot.length) pre.push({ kind: 'salvage', survivors: loot });
      else lines.push(SA.Config.text('state_af3d68d7645f'));
      SA.Side.markWon(ep.id);
      d.news = SA.Config.text('state_side_win', me, foe);
    } else {
      d.losses++;
      d.news = SA.Config.text('state_side_lose', me, foe);
    }
    save();
    return out;
  }

  function stashCell(cell) {
    // 尚未买下的试装件不属于玩家，拆卸和替换都不能回收为库存或现金。
    if (workshopDraft && cell.workshopTrial) return 0;
    let back = 0;
    for (let k = 1; k <= (cell.lv || 0); k++) back += Math.round(SA.upCost(cell.id, k) * ECON.upgradeRefundRate);
    if (cell.hp <= 0) back += Math.round(SA.cellValue({ id: cell.id, mt: cell.mt }) * ECON.scrapRate);
    else {
      const stock = SA.newCell(cell.id, cell.mt || 1);
      if (cell.unique) stock.unique = cell.unique;
      // 履带分支改装免费且随车自动同步，拆回库存时回归标准合并库存件；四足与重甲实例保留其专属身份。
      if (cell.id !== 'track') {
        if (cell.look) stock.look = cell.look;
        if (cell.chassisVariant) stock.chassisVariant = cell.chassisVariant;
      }
      if (cell.armorTrait) stock.armorTrait = cell.armorTrait;
      // 专项改造、四足形态与重甲分支随实例入库；普通耐久改装仍按原规则拆除并返款。
      if (cell.refit) { stock.refit = cell.refit; stock.hp = SA.V.maxHp(stock); }
      const keepInstance = SA.isUnique(cell) || cell.refit || cell.armorTrait || (cell.id === 'quad' && cell.chassisVariant);
      SA.S.addInv(cell.id, 1, cell.mt || 1, keepInstance ? stock : null);
    }
    d.money += back;
    return back;
  }

  // 晋级解锁材料。乌兹钢额外消耗乌兹钢锭，最高阶以太合金（6 阶）额外消耗以太结晶。
  // 所有部件（含 Boss 唯一件、支线专属战利品与底盘）均允许向上升级材质。
  function matUpInfo(cell) {
    const to = (cell.mt || 1) + 1;
    if (to > SA.maxMt(cell.id)) return { max: true, why: cell.id === 'steamjet' ? SA.Config.text("state_bf1e5125711d") : '' };
    const mat = SA.MATS[to];
    const matDisc = Math.min(0.5, Math.max(0, upgradeEffect('matUpDiscount')));
    const cost = Math.max(1, Math.ceil(SA.matUpCost(cell.id, to) * (1 - matDisc)));
    // 资格证或晋级许可和稀有锭必须同时满足，提前得到材料也不能跳过对应执证或晋级门槛。
    if (to > SA.Camp.maxMat()) {
      const reqLic = LICENSES.find(x => (x.unlockMat || 0) >= to) || null;
      const en = SA.I18N?.lang === 'en';
      const why = reqLic
        ? (en
          ? `Requires License ${reqLic.roman} (${reqLic.nameEn}) or promotion to unlock ${mat.name}`
          : `需考取 ${reqLic.roman} 级「${reqLic.name}」或推进晋级赛解锁【${mat.name}】`)
        : SA.Config.text("state_e66b1f675beb", `${mat.name}`);
      return { to, mat, cost, ok: false, reqLic, why };
    }
    if (mat.ingot) {
      const n = d.ingots[mat.ingot] || 0;
      return { to, mat, cost, ok: n > 0, why: n > 0 ? '' : SA.Config.text("state_6f8536e8e182", `${SA.INGOTS[mat.ingot].name}`) };
    }
    return { to, mat, cost, ok: true };
  }

  // 材质降级：乌兹钢（5）/ 以太合金（6）可往下降 1 档并返还 1 颗对应稀有材料。
  // 原生高阶唯一战利品不可降到出厂材质以下，彻底防止白嫖刷材料。
  function matDownInfo(cell) {
    if (!cell || cell.workshopTrial || !(cell.hp > 0)) return { ok: false };
    const cur = cell.mt || 1;
    if (cur < 5) return { ok: false };
    const to = cur - 1;
    if (to < SA.minMt(cell.id)) return { ok: false };
    const uRule = SA.uniqueRule(cell);
    if (uRule && cur <= (uRule.mt || 5)) return { ok: false };
    const refundIngot = SA.MATS[cur]?.ingot || (cur >= 6 ? 'aether' : 'wootz');
    return {
      ok: true,
      from: cur,
      to,
      mat: SA.MATS[to],
      refundIngot,
      refundName: SA.INGOTS?.[refundIngot]?.name || refundIngot,
    };
  }

  function downgradeMaterial(cell) {
    const info = matDownInfo(cell);
    if (!info.ok) return null;
    const beforeMax = SA.V.maxHp(cell);
    const ratio = beforeMax > 0 ? Math.min(1, Math.max(0, cell.hp / beforeMax)) : 1;
    cell.mt = info.to;
    // 改装分支与材质独立，降级材质仍保留当前底盘分支形象与特性。
    const afterMax = SA.V.maxHp(cell);
    if (cell.hp > 0) cell.hp = Math.max(1, Math.min(afterMax, Math.round(afterMax * ratio)));
    if (info.refundIngot) addIngots({ [info.refundIngot]: 1 });
    save();
    return info;
  }

  // 履带一键升级所有：收集车上当前最低材质的全部履带，统一计算总英镑与总稀有材料并一次升阶。
  function trackGroupUpInfo() {
    if (!d?.vehicle) return { max: true };
    const all = [];
    SA.V.each(d.vehicle, (cell, r, c, layer) => {
      if (cell && cell.id === 'track' && cell.hp > 0 && !cell.workshopTrial) all.push({ cell, r, c, layer });
    });
    if (!all.length) return { max: true };
    const minMt = Math.min(...all.map(x => x.cell.mt || 1));
    const to = minMt + 1;
    if (to > SA.maxMt('track')) return { max: true, count: all.length };
    const targets = all.filter(x => (x.cell.mt || 1) === minMt);
    const mat = SA.MATS[to];
    const matDisc = Math.min(0.5, Math.max(0, upgradeEffect('matUpDiscount')));
    const unitCost = Math.max(1, Math.ceil(SA.matUpCost('track', to) * (1 - matDisc)));
    const cost = unitCost * targets.length;
    const ingot = mat?.ingot || null;
    const ingotCount = ingot ? targets.length : 0;
    if (to > SA.Camp.maxMat()) {
      const reqLic = LICENSES.find(x => (x.unlockMat || 0) >= to) || null;
      const en = SA.I18N?.lang === 'en';
      const why = reqLic
        ? (en ? `Requires License ${reqLic.roman} (${reqLic.nameEn}) to unlock ${mat.name}` : `需考取 ${reqLic.roman} 级「${reqLic.name}」或推进晋级赛解锁【${mat.name}】`)
        : SA.Config.text("state_e66b1f675beb", `${mat.name}`);
      return { ok: false, from: minMt, to, mat, targets, count: targets.length, totalTracks: all.length, cost, ingot, ingotCount, reqLic, why };
    }
    if (ingot && (d.ingots?.[ingot] || 0) < ingotCount) {
      return {
        ok: false, from: minMt, to, mat, targets, count: targets.length, totalTracks: all.length, cost, ingot, ingotCount,
        why: `${SA.INGOTS[ingot].name}不足（需 ${ingotCount}，当前 ${d.ingots?.[ingot] || 0}）`,
      };
    }
    return { ok: true, from: minMt, to, mat, targets, count: targets.length, totalTracks: all.length, cost, ingot, ingotCount };
  }

  function upgradeAllTracks(payMoney = false) {
    const info = trackGroupUpInfo();
    if (!info.ok) return null;
    if (payMoney) {
      if (d.money < info.cost) return null;
      d.money -= info.cost;
    }
    if (info.ingot && info.ingotCount > 0) d.ingots[info.ingot] = Math.max(0, (d.ingots[info.ingot] || 0) - info.ingotCount);
    for (const { cell } of info.targets) {
      const before = SA.V.maxHp(cell);
      cell.mt = info.to;
      if (cell.hp > 0) cell.hp += SA.V.maxHp(cell) - before;
    }
    save();
    return info;
  }

  // 履带一键降级所有：将车上处于最高稀有材质（>=5）的全部履带一次降 1 阶并返还对应数量稀有材料。
  function trackGroupDownInfo() {
    if (!d?.vehicle) return { ok: false };
    const rare = [];
    SA.V.each(d.vehicle, (cell, r, c, layer) => {
      if (cell && cell.id === 'track' && cell.hp > 0 && !cell.workshopTrial && (cell.mt || 1) >= 5) rare.push({ cell, r, c, layer });
    });
    if (!rare.length) return { ok: false };
    const maxMt = Math.max(...rare.map(x => x.cell.mt || 1));
    const targets = rare.filter(x => (x.cell.mt || 1) === maxMt);
    const to = maxMt - 1;
    const refundIngot = SA.MATS[maxMt]?.ingot || (maxMt >= 6 ? 'aether' : 'wootz');
    return {
      ok: true, from: maxMt, to, mat: SA.MATS[to], targets, count: targets.length,
      refundIngot, refundCount: targets.length,
      refundName: SA.INGOTS?.[refundIngot]?.name || refundIngot,
    };
  }

  function downgradeAllTracks() {
    const info = trackGroupDownInfo();
    if (!info.ok) return null;
    for (const { cell } of info.targets) {
      const beforeMax = SA.V.maxHp(cell);
      const ratio = beforeMax > 0 ? Math.min(1, Math.max(0, cell.hp / beforeMax)) : 1;
      cell.mt = info.to;
      const afterMax = SA.V.maxHp(cell);
      if (cell.hp > 0) cell.hp = Math.max(1, Math.min(afterMax, Math.round(afterMax * ratio)));
    }
    if (info.refundIngot && info.refundCount > 0) addIngots({ [info.refundIngot]: info.refundCount });
    save();
    return info;
  }

  // 9 款特殊四足底盘的解锁说明与前置节点（同时随正式材质阶位自动解锁，确保全部四足底盘均可解锁使用）。
  const CHASSIS_VARIANT_SOURCES = {
    'quad:skirtfort': { side: 'martha.2', hint: '解锁【熟铁】材质（Ⅰ级证）或击败重装铲车解锁', hintEn: 'Unlock Wrought Iron (License I) or defeat Heavy Loader' },
    'quad:gren':      { side: 'martha.3', hint: '解锁【钢】材质（Ⅱ级证）或击败连环掷弹兵解锁', hintEn: 'Unlock Steel (License II) or defeat Chain Grenadier' },
    'quad:pedrail':   { stage: 14,        hint: '解锁【钢】材质（Ⅱ级证）或击败第 14 场棉花包解锁', hintEn: 'Unlock Steel (License II) or defeat Stage 14 Cotton Bale' },
    'quad:knight':    { side: 'garden.5', hint: '解锁【镀镍】材质（Ⅲ级证）或击败蒸汽圣骑解锁', hintEn: 'Unlock Nickel-Plated (License III) or defeat Steam Paladin' },
    'quad:mantis':    { side: 'garden.3', hint: '解锁【镀镍】材质（Ⅲ级证）或击败螳臂捕虫机解锁', hintEn: 'Unlock Nickel-Plated (License III) or defeat Mantis Catcher' },
    'quad:centaur':   { side: 'martha.4', hint: '解锁【乌兹钢】材质（Ⅳ级证）或击败半人马冲锋车解锁', hintEn: 'Unlock Wootz Steel (License IV) or defeat Centaur Charger' },
    'quad:anchor':    { side: 'deep.2',   hint: '解锁【乌兹钢】材质（Ⅳ级证）或击败锚链潜水钟解锁', hintEn: 'Unlock Wootz Steel (License IV) or defeat Anchor Bell' },
    'quad:bigben':    { side: 'martha.5', hint: '解锁【以太合金】材质（Ⅴ级证）或击败重甲运煤车解锁', hintEn: 'Unlock Aether Alloy (License V) or defeat Armored Coal Wagon' },
    'quad:dragon':    { stage: 30,        hint: '解锁【以太合金】材质（Ⅴ级证）或击败第 30 场黑龙解锁', hintEn: 'Unlock Aether Alloy (License V) or defeat Stage 30 Black Dragon' },
  };

  function hasChassisVariantOwned(key) {
    if (!d || !key) return false;
    if (hasUnique(key)) return true;
    const vInfo = SA.chassisVariantInfo?.(key);
    // 正式版已取消独立支线页签：达到对应材质阶位即自动解锁该阶全部特殊四足，保证所有设计好的四足均可解锁使用。
    if (vInfo && (SA.Camp?.maxMat?.() || 1) >= (vInfo.mt || 2)) return true;
    const src = CHASSIS_VARIANT_SOURCES[key];
    if (src?.side && d.camp?.side?.won?.[src.side]) return true;
    if (src?.stage && stageNumberBeaten(src.stage)) return true;
    // 检查当前车体与库存是否已有该变体实物
    let found = false;
    if (d.vehicle) SA.V.each(d.vehicle, c => { if (SA.chassisVariantKey?.(c) === key) found = true; });
    if (found) return true;
    if (Array.isArray(d.stockCells) && d.stockCells.some(c => SA.chassisVariantKey?.(c) === key)) return true;
    return false;
  }

  function unlockedChassisVariants(chassisId = 'quad') {
    if (chassisId === 'track') {
      return (SA.TRACK_VARIANTS || []).map(v => ({
        ...v,
        minMt: v.mt || 2,
        unlocked: true,
        unlockHint: '',
        unlockHintEn: '',
      }));
    }
    const all = (SA.LEG_VARIANTS || []).filter(v => v.id === 'quad').sort((a, b) => (a.mt || 2) - (b.mt || 2));
    return all.map(v => {
      const src = CHASSIS_VARIANT_SOURCES[v.key] || {};
      return {
        ...v,
        minMt: v.mt || 2,
        unlocked: hasChassisVariantOwned(v.key),
        unlockHint: src.hint || '推进战役与支线解锁',
        unlockHintEn: src.hintEn || 'Unlock via campaign or side encounters',
      };
    });
  }

  function chassisTargetCells(cell, applyAll = true) {
    if (!cell || !d?.vehicle) return [];
    if (!applyAll) return [cell];
    const out = [];
    SA.V.each(d.vehicle, (c) => {
      if (c && c.id === cell.id && c.hp > 0 && !c.workshopTrial) out.push(c);
    });
    return out.length ? out : [cell];
  }

  // 底盘分支改装完全免费且不改材质（升级材质单独花钱/稀有材料一键升级）；一键统一应用至整车全部同类底盘。
  function chassisUpgradePlan(cell, variantKey, applyAll = true) {
    if (!cell || (cell.id !== 'quad' && cell.id !== 'track')) return { ok: false, why: '仅限履带与四足底盘' };
    const targets = chassisTargetCells(cell, applyAll);
    if (!variantKey) return { ok: true, targets, cost: 0, ingots: {}, variant: null };
    const variant = unlockedChassisVariants(cell.id).find(v => v.key === variantKey);
    if (!variant) return { ok: false, why: '该构型不适用于当前底盘' };
    if (!variant.unlocked) return { ok: false, why: variant.unlockHint, locked: true, variant };
    if (variant.minCount && targets.length < variant.minCount) {
      const en = SA.I18N?.lang === 'en';
      return {
        ok: false, targets, variant, needCount: variant.minCount,
        why: en
          ? `${variant.nameEn || variant.name} requires at least ${variant.minCount} mounted ${SA.MODULES[cell.id]?.name || cell.id} sections (currently ${targets.length}).`
          : `【${variant.name}】至少需要装配 ${variant.minCount} 节${SA.MODULES[cell.id]?.name || '履带'}才能组成整车（当前仅 ${targets.length} 节）`,
      };
    }
    return { ok: true, targets, cost: 0, ingots: {}, variant };
  }

  // 将与蒸汽压路巨滚 3 格前大轮排斥格位重叠的非底盘部件安全退回库存。
  function clearRollerConflicts(v) {
    const res = SA.V.rollerReserved?.(v, true);
    if (!res?.set?.size) return [];
    const removedNames = [];
    const seen = new Set();
    for (const layer of ['side', 'body']) {
      SA.V.each(v, (cell, r, c, ly) => {
        if (ly !== layer || !cell || cell.id === 'track' || seen.has(cell)) return;
        const { w, h } = SA.fp(cell.id);
        let hit = false;
        for (let rr = r; rr < r + h && !hit; rr++) {
          for (let cc = c; cc < c + w && !hit; cc++) {
            if (res.set.has(`${rr},${cc}`)) hit = true;
          }
        }
        if (hit) {
          seen.add(cell);
          v[ly][r][c] = null;
          stashCell(cell);
          removedNames.push(SA.MODULES[cell.id]?.name || cell.id);
        }
      });
    }
    return removedNames;
  }

  function applyChassisVariant(cell, variantKey, applyAll = true) {
    const plan = chassisUpgradePlan(cell, variantKey, applyAll);
    if (!plan.ok) return { ok: false, why: plan.why };
    let stashedNames = [];
    if (plan.variant?.key === 'track:roller') {
      stashedNames = clearRollerConflicts(d.vehicle);
    }
    for (const c of plan.targets) {
      const beforeMax = SA.V.maxHp(c);
      if (plan.variant) {
        c.chassisVariant = plan.variant.key;
        c.look = plan.variant.look;
      } else {
        delete c.chassisVariant;
        if (!c.unique) delete c.look;
      }
      const afterMax = SA.V.maxHp(c);
      if (c.hp > 0 && afterMax > beforeMax) c.hp += afterMax - beforeMax;
      else if (c.hp > afterMax) c.hp = afterMax;
    }
    save();
    return { ok: true, plan, stashedNames };
  }

  // 只在当次自由改装中保留最近 32 步。实物含专属身份、耐久、挂点和炮组顺序，
  // 拆除报废件与改装件还会返款，所以两层布局、库存和当时余额必须一起恢复。
  function workshopHistory() {
    const owner = d, steps = [];
    const snapshot = () => JSON.stringify([d.vehicle.body, d.vehicle.side, d.inv, d.stockCells, d.money]);
    // 购买、出售、维修和升材不走 edit。实物或余额改变后，旧布置不能覆盖新交易。
    const available = () => d === owner && steps.length > 1 && steps.at(-1) === snapshot();
    function edit(action) {
      const before = snapshot(), result = action(), after = snapshot();
      if (after !== before) {
        if (steps.at(-1) !== before) { steps.length = 0; steps.push(before); }
        steps.push(after);
        if (steps.length > 33) steps.shift();
      }
      return result;
    }
    function undo() {
      if (!available()) return false;
      steps.pop();
      [d.vehicle.body, d.vehicle.side, d.inv, d.stockCells, d.money] = JSON.parse(steps.at(-1));
      return true;
    }
    return { edit, available, undo };
  }

  // 通过原摆放检查并付款后执行换件；回收和库存扣除保持原先顺序。
  function withWorkshopDraft(draft, action) {
    const owner = d, previous = workshopDraft;
    d = draft; workshopDraft = true;
    try { return action(); }
    finally { d = owner; workshopDraft = previous; }
  }

  function installStock(v, id, r, c, mt, layer, cur, clash, uniqueKey) {
    const check = SA.V.clone(v);
    if (cur) check[layer][cur.r][cur.c] = null;
    for (const o of clash) check.body[o.r][o.c] = null;
    const candidate = stockOptions(id, mt).find(x => uniqueKey === undefined || (SA.uniqueRule(x)?.key || null) === uniqueKey);
    if (!candidate || (!SA.Camp?.isDesignMode?.() && SA.isParkedPart(candidate)) || !SA.V.canPut(check, id, r, c, candidate).ok) return 0;
    const item = takeStock(id, mt, uniqueKey);
    if (!item) return 0;
    const old = cur && cur.cell;
      let scrap = 0;
      if (old) { v[layer][cur.r][cur.c] = null; scrap = stashCell(old); }
      for (const o of clash) { v.body[o.r][o.c] = null; scrap += stashCell(o.cell); }
    // 新装入的履带或普通四足自动继承车上已有同类底盘的改装分支型号（如普通履带放到炮台驻锄旁即刻变为炮台驻锄）。
    if ((id === 'track' || (id === 'quad' && !item.unique)) && v) {
      let existingKey = null;
      SA.V.each(v, c2 => {
        if (!existingKey && c2 && c2.id === id && c2.hp > 0) {
          const k = SA.chassisVariantKey?.(c2);
          if (k) existingKey = k;
        }
      });
      if (existingKey) {
        const vInfo = SA.chassisVariantInfo?.(existingKey);
        if (vInfo && vInfo.id === id) {
          item.chassisVariant = vInfo.key;
          item.look = vInfo.look;
        }
      }
    }
    SA.V.mount(v, item, r, c);
    // 若新装履带使蒸汽压路巨滚的前端延伸并覆盖到原有上方零件，将其安全退回库存，避免穿模。
    if (id === 'track' && item.chassisVariant === 'track:roller') clearRollerConflicts(v);
    return scrap;
  }

  // 编辑器操作：付款在原确认入口扣除，其余模块变更在此执行。
  // 商店只卖本进度已解锁或当前章节作者指定的有效模块；所有驾驶舱只靠初始装备和缴获获得。
  const shopEligible = (id) => typeof id === 'string' && Object.hasOwn(SA.MODULES, id) && !Object.hasOwn(SA.RETIRED, id)
    && (SA.Camp?.isDesignMode?.() || !SA.isParkedPart(id)) && !SA.isCockpit(id) && SA.Camp.has('shop') && SA.Camp.shopMods().has(id)
    && !SA.isUnique(id) && SA.minMt(id) <= SA.Camp.maxMat();
  const buyable = shopEligible;
  // 原界面在检查车间钱包时仍会查询玩法；新档只有常规经济。
  const isRouteMode = () => false;
  const setPlayMode = mode => mode === 'campaign';
  function payAmount(amount) {
    d.money = Math.round(((Number(d.money) || 0) - (Number(amount) || 0)) * 100) / 100;
    save();
  }
  function repay(n) {
    const curDebt = Number.isFinite(Number(d.debt)) ? Math.max(0, Number(d.debt)) : 0;
    const curMoney = Number.isFinite(Number(d.money)) ? Number(d.money) : 0;
    d.debt = curDebt;
    d.money = curMoney;
    const req = Number(n);
    if (!Number.isFinite(req) || req <= 0 || curDebt <= 0 || curMoney <= 0) return 0;
    const x = Math.min(req, curDebt, curMoney);
    d.debt = Math.max(0, Math.round((curDebt - x) * 100) / 100);
    if (d.debt < 0.01) d.debt = 0;
    d.money = Math.max(0, Math.round((curMoney - x) * 100) / 100);
    save();
    return x;
  }
  // 出战板修好后只在原页重绘。扣款时存下的仍是伤车，必须把整批修复后的耐久一并保存。
  function repairCells(cells, refill = false) {
    for (const c of cells) c.hp = SA.V.maxHp(c);
    if (refill) delete d.supplies;
    if (cells.length || refill) save();
  }
  // 现金不足以支付当前车辆维修费时，铁匠只免费修好受损部件，不替玩家补给或购买零件。
  function freeRepairIfBroke(cells) {
    const damaged = (cells || []).filter(c => c && c.hp < SA.V.maxHp(c));
    const cost = damaged.reduce((sum, cell) => sum + repairCost(cell), 0);
    if (!damaged.length || d.money >= cost || !(cost > 0)) return 0;
    repairCells(damaged);
    return damaged.length;
  }
  function upgradeMaterial(cell, u) {
    // 执行时重读规则，拒绝过期提示或直接调用绕过蒸汽 T3 上限；不额外扣除界面已经支付的费用。
    const current = matUpInfo(cell);
    if (!current.ok || !u || u.to !== current.to) return false;
    if (current.mat.ingot) d.ingots[current.mat.ingot]--;
    const before = SA.V.maxHp(cell);
    cell.mt = u.to;
    if (cell.hp > 0) cell.hp += SA.V.maxHp(cell) - before;
    return true;
  }
  function upgradeCell(cell, lv) {
    // 武器与底盘不再开放旧耐久改装（取消加固裙板）。已有旧存档等级保留兼容。
    if (SA.isWeapon(cell.id) || SA.MODULES[cell.id]?.layer === 'chassis') return false;
    const before = SA.V.maxHp(cell);
    cell.lv = lv;
    if (cell.hp > 0) cell.hp += SA.V.maxHp(cell) - before;
  }
  // 专项改造沿用菜单付款职责；只允许适用实例逐级提升，耐久补差与普通改装一致。
  function refitCell(cell, level) {
    if (!SA.Camp?.isDesignMode?.()) return false;
    if (!cell || !SA.refitKind(cell.id) || !Number.isInteger(level) || level !== SA.refitLevel(cell) + 1 || level > SA.K.UP_MAX) return false;
    let installed = false;
    SA.V.each(d.vehicle, x => { if (x === cell) installed = true; });
    if (installed && !SA.V.bipedOf(d.vehicle)) return false;
    const before = SA.V.maxHp(cell);
    cell.refit = level;
    if (cell.hp > 0) cell.hp += SA.V.maxHp(cell) - before;
    return true;
  }
  function renameVehicle(name) { d.vehicle.name = name.trim() || SA.Config.text("state_3a7baff38a97"); save(); }
  // 击败最终首领（维多利亚女王号）解锁无限购买前，禁止出售乌兹钢（T5）与以太合金（T6）部件，防止玩家误卖导致稀有材料短缺。
  function rareSellUnlocked() {
    return !!(SA.Camp?.done?.() || d?.camp?.done);
  }
  // 按功能类别统计车上和库存的可用实物。损坏但尚有耐久的零件仍可维修，封存件不能充当替代件。
  function sellStockInfo(id, mt, uniqueKey) {
    const cell = stockOptions(id, mt).find(x => (SA.uniqueRule(x)?.key || null) === (uniqueKey || null));
    if (!cell) return { ok: false, value: 0 };
    // 回收价以当前折后可购同档实物的成本为硬上限，避免采购折扣、升级和回收率叠加出刷钱路径。
    const currentBuyPrice = SA.cellValue({ id: cell.id, mt: cell.mt || 1 });
    const buyDisc = Math.min(0.4, Math.max(0, upgradeEffect('buyDiscount')));
    const buyCap = Math.max(1, Math.round(currentBuyPrice * (1 - buyDisc)));
    const sellRate = Math.min(1, Math.max(0, ECON.sellRate + upgradeEffect('sellRate')));
    const value = Math.min(buyCap, Math.round(currentBuyPrice * sellRate));
    const cellMt = cell.mt || 1;
    if (cellMt >= 5 && !rareSellUnlocked()) {
      const en = SA.I18N?.lang === 'en';
      const matName = SA.MATS[cellMt]?.name || (en ? 'Rare Material' : '稀有材料');
      return {
        ok: false,
        value,
        lockedRare: true,
        reason: 'rare_mat_sell_locked',
        why: en
          ? `Selling ${matName} parts is locked until Queen Victoria is defeated. Mount and downgrade the part to reclaim its rare ingot.`
          : `击败最终首领「维多利亚女王号」前禁止出售【${matName}】部件，避免误卖损耗限量稀有材料（如需回收材料，可先装车后点击「降级」返还）。`,
      };
    }
    const category = item => {
      const m = SA.MODULES[item.id];
      return m?.supply ? 'boiler' : m?.cockpit ? 'cockpit' : m?.layer === 'chassis' ? 'chassis' : '';
    };
    const usable = item => !!SA.MODULES[item.id] && !SA.RETIRED[item.id] && !SA.isParkedPart(item)
      && (item.hp == null || item.hp > 0);
    const kind = category(cell);
    if (kind && usable(cell)) {
      let count = 0;
      let alternateChassis = false;
      const add = item => {
        if (!usable(item) || category(item) !== kind) return;
        count++;
        if (kind === 'chassis' && (item.id !== cell.id || uniqueKey !== undefined)) alternateChassis = true;
      };
      SA.V.each(d.vehicle, add);
      for (const key in d.inv) {
        const p = SA.parseKey(key);
        if (SA.MODULES[p.id]) stockOptions(p.id, p.mt).forEach(add);
      }
      if (kind !== 'chassis' && count <= 1) return { ok: false, value, reason: 'editor_sell_required', kind };
      if (kind === 'chassis') {
        if (alternateChassis) return { ok: true, value, cell };
        // 购件补款按贷款步长向上取整，不能把不足一个实际借款步长的剩余额度计入购买力。
        const affordable = Object.keys(SA.MODULES).some(replacement => {
          if (SA.MODULES[replacement].layer !== 'chassis' || !buyable(replacement)) return false;
          const short = Math.max(0, SA.buyPrice(replacement) - d.money - value);
          // 新档不在出售动作里隐式开第一笔贷款。已有债务时才沿用剩余额度补足替代底盘。
          const availableLoan = (d.debt || 0) > 0 ? loanRoom() : 0;
          return Math.ceil(short / ECON.loanStep) * ECON.loanStep <= availableLoan;
        });
        if (!affordable) return { ok: false, value, reason: 'editor_sell_chassis', kind };
      }
    }
    return { ok: true, value, cell };
  }
  function sellStock(id, mt, uniqueKey) {
    // 旧库存行未展示唯一身份；未明确指定 key 时只出售普通件，避免合并行误卖不可再次领取的奖励。
    const info = sellStockInfo(id, mt, uniqueKey);
    if (!info.ok) return 0;
    const cell = takeStock(id, mt, uniqueKey === undefined ? null : uniqueKey);
    if (!cell) return 0;
    d.money += info.value;
    return info.value;
  }
  function removeVehicleCell(layer, r, c) {
    const res = SA.V.remove(d.vehicle, layer, r, c);
    if (!res.ok) return res;
    let scrap = 0;
    for (const cell of res.removed) scrap += stashCell(cell);
    // 拆除底盘后若剩余履带数低于当前改装分支的最低节数（如蒸汽压路巨滚需 ≥ 2 节），自动退回标准履带。
    if (res.removed.some(x => x.id === 'track')) {
      const rem = [];
      SA.V.each(d.vehicle, cell => { if (cell && cell.id === 'track' && cell.hp > 0) rem.push(cell); });
      for (const cell of rem) {
        const vInfo = SA.chassisVariantInfo?.(cell);
        if (vInfo?.minCount && rem.length < vInfo.minCount) {
          delete cell.chassisVariant;
          delete cell.look;
        }
      }
    }
    return { ...res, scrap };
  }
  return { enterFree, leaveFree, backupAndReset, get previewOnly() { return previewOnly; },
    supplies, load, save, restartGame, finishOpeningDuel, canSkipTutorial, skipTutorial, openingReady, ...(!SA.RELEASE ? { reset, replaceWithStarter } : {}), starterVehicle, get d() { return d; }, addInv, invCount, takeBest, stockOptions, takeStock, addIngots, hasUnique, claimUnique, hullList, visibleHullList, hullVisible, hullInfo, hullUnlocked, hullPrice, hullMissingUnlocks, buyHull, unlockHull, switchHull, installHullPreset, buyHullMissing, hullExpandCap, hullExpandedList, hullExpandPrice, buyHullExpand, licenseLevel, licenseInfo, licenseCatalog, pendingLicenses, checkLicenseProgress, claimLicense, materialShopList, buyMaterial, rareSellUnlocked, catBedsCount, catBedsDeployed, activeCatBedsCount, catBedPrice, buyCatBed, toggleCatBeds, get LOAN_CAP() { return loanCap(); }, loanCap, interestRate, loanRoom, borrow, buy, repairCost, tourFoe, opponent, betCap, odds, Blueprints, arenaEntries, gauntletEntries, gauntletTicket, startRival, commercialTicket, placeBet, cancelBet, settleBattle, stashCell, matUpInfo, matDownInfo, downgradeMaterial, trackGroupUpInfo, upgradeAllTracks, trackGroupDownInfo, downgradeAllTracks, unlockedChassisVariants, chassisUpgradePlan, applyChassisVariant, buyable, setPlayMode, isRouteMode, payAmount, repay, repairCells, freeRepairIfBroke, upgradeMaterial, upgradeCell, refitCell, renameVehicle, sellStockInfo, sellStock, installStock, removeVehicleCell, workshopHistory, withWorkshopDraft, upgradeTree, upgradeLevel, upgradeNodeUnlocked, buyUpgrade, resetDriverUpgrades, resetAllUpgrades, upgradeEffect, upgradePoints, stageUpgradePointReward, claimUpgradePoints };
})();
