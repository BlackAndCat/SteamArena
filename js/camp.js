// 挑战规则：进度、逐步解锁、每关对手、首胜赠品和额外缴获。
// 数据在 content.js 的 SA.CAMPAIGN；存档在 SA.S.d.camp
window.SA = window.SA || {};

// 作者关卡保存后通知其他已打开的本机游戏页重新读取正式配置。
const STAGE_CARS_CHANNEL_NAME = 'steam-arena-stage-cars';
let stageCarsBus = null;
// 关卡标题和车辆铭牌分别保存；旧手工记录没有 vehicleName 时仍沿用原来的关卡名。
// 原始关卡车文件由用户工作台生成，这里只扩展公开接口，不手工改写其内容。
function supportStageVehicleName() {
  if (!SA.StageCars) return;
  const cars = SA.StageCars;
  const makeRecord = cars.makeRecord, merge = cars.merge, applyToCampaign = cars.applyToCampaign;
  cars.makeRecord = (chapter, stage, base, vehicle, meta = {}) => {
    const record = makeRecord(chapter, stage, base, vehicle, meta);
    record.vehicleName = String(meta.vehicleName || vehicle.name || record.name).trim();
    return record;
  };
  cars.merge = (base, chapter, stage) => {
    const merged = merge(base, chapter, stage);
    const name = cars.get(chapter, stage)?.vehicleName;
    if (name && merged.vehicle) merged.vehicle.name = name;
    return merged;
  };
  cars.applyToCampaign = () => {
    const result = applyToCampaign();
    // 原函数内部直接调用自己的 merge，随后修正已放进战役的车辆铭牌。
    for (const key of cars.targetKeys()) {
      const [chapter, stage] = key.split(':').map(Number);
      const name = cars.get(chapter, stage)?.vehicleName;
      const vehicle = SA.CAMPAIGN[chapter]?.stages?.[stage]?.vehicle;
      if (name && vehicle) vehicle.name = name;
    }
    return result;
  };
}

// 关卡布局升级时旧编号的去处，按版本逐级换算：
// 1 → 2：序章插入甲片关，旧第二关（铲斗关）顺延到第三关；
// 2 → 3：第三、四、五章在末关前各插入一关，旧末关（工厂缠斗王 / 铁甲圣堂 / 维多利亚女王号）顺延一位；
//        第一、四章另在章末追加的新关不占旧编号。
// 3 → 4：章节改成设计稿的 34 关结构（每章只记计划关数 plannedStages），只留序章三关和第一章前三关，
//        留下的六关编号不变；其余关卡删除，指向它们的旧记录由各读取方按「关卡不存在」丢弃。
const migrateStageIndex = (chapter, stage, layout) => SA.StageCars.migrateStageIndex(chapter, stage, layout);
function migrateStageRecords(records, layout) {
  const result = {};
  for (const [key, record] of Object.entries(records || {})) {
    const [ci, si] = key.split(':').map(Number), target = `${ci}:${migrateStageIndex(ci, si, layout)}`;
    result[target] = record ? { ...record, id: target } : record;
  }
  return result;
}
// 报告按其布局版本迁移副本；包括候选、选关证据和失败行，不改历史文件或车辆构筑。
function migrateEvolutionReport(report) {
  if (!report || report.campaignLayout >= SA.CAMPAIGN_LAYOUT) return report;
  const result = JSON.parse(JSON.stringify(report)), layout = report.campaignLayout;
  const spec = value => { if (value && Number.isInteger(value.stage)) value.stage = migrateStageIndex(value.chapter, value.stage, layout); };
  const record = value => { if (value) spec(value.spec); };
  for (const ch of result.chapters || []) for (const stage of ch.stages || []) {
    spec(stage.spec); record(stage.selected); (stage.top || []).forEach(record);
  }
  (result.candidates || []).forEach(record);
  (result.selectionFailures || []).forEach(spec);
  if (result.scope?.stage != null) spec(result.scope);
  result.campaignLayout = SA.CAMPAIGN_LAYOUT;
  return result;
}

function stageCarsChannel() {
  if (stageCarsBus || typeof BroadcastChannel !== 'function') return stageCarsBus;
  stageCarsBus = new BroadcastChannel(STAGE_CARS_CHANNEL_NAME);
  stageCarsBus.onmessage = event => {
    if (event.data?.type !== 'saved') return;
    try {
      SA.Config.clear('stage-cars');
      const fresh = SA.Config.get('stage-cars');
      Object.assign(SA.STAGE_CARS, fresh);
      SA.StageCars.applyToCampaign();
      if (SA.current === 'arena' && SA.Arena?.open) SA.Arena.open(undefined, true);
      else if (SA.current === 'garage' && !SA.Camp?.isDesignMode?.() && SA.Editor?.open) SA.Editor.open();
      SA.UI?.topbar?.();
    } catch (error) { console.error('关卡配置刷新失败', error); }
  };
  return stageCarsBus;
}

SA.Camp = (() => {
  const M = SA.MODULES;
  const d = () => SA.S.d;
  const c = () => d().camp;
  // 原坐标始终指向作者的车和剧情。冠军赛以游标推进，其余首胜各有记录，跳过不等于打赢。
  const league = SA.RULES.league;
  // 旧版每四场成对发放的十件装备。只用于迁移既得权益，新档跟随各自的首胜配置。
  const formerArmory = {
    6: ['scatter_gun', 'slope_armor'], 10: ['mine_layer', 'buffer_armor'], 14: ['water_cannon', 'reverse_jet'],
    18: ['flywheel', 'smoke_stack'], 22: ['siege_cannon', 'stabilizer'],
  };
  const armoryIds = new Set(Object.values(formerArmory).flat());
  // 商业赛借用已有车辆，单独结算奖金，不占用这些车辆原有的首胜奖励。
  const category = n => ['camp', 'elite', 'extra'].find(mode => league[mode].includes(n));
  const sideCategory = id => league.side.includes(id) ? 'side' : 'extra';
  const passed = (ci, si, C) => C.done || ci < C.ch || (ci === C.ch && si < C.st);
  function beaten(ci, si, C = c()) {
    const n = SA.CAMPAIGN[ci].stages[si].challenge.number;
    // 无独立胜场表的线性旧档和数值工具按原编号展开。
    return !C.rivals || league.camp.includes(n) ? passed(ci, si, C) : !!C.rivals[n];
  }
  // 老档已胜寡妇，视作完成海选。仅过教程的存档仍需三场，不补发旧档奖励。
  const qualified = (C = c()) => crownWins(C) > 3 || C.qualifiers?.wins === league.qualifiers.length;
  // 荣誉赛顺序辅助：查找同一冠军段内紧邻的前一位荣誉赛编号，自动跳过已并入商业赛的 extra 编号（18/25/26/31/33）。
  function prevEliteNumber(n) {
    const idx = league.elite.indexOf(n);
    if (idx <= 0) return null;
    const prev = league.elite[idx - 1];
    return league.camp.some(cNum => cNum > prev && cNum < n) ? null : prev;
  }
  // 原 extra 组已并入商业赛，其隐藏序位排在同冠军段末位荣誉赛之后，确保荣誉赛不被 extra 锁死且不与荣誉赛同拍并行揭晓。
  function prevExtraNumber(n) {
    const nextCamp = league.camp.find(cNum => cNum > n) ?? Infinity;
    const prevCamp = [...league.camp].reverse().find(cNum => cNum < n) ?? 0;
    const prevInExtra = [...league.extra].reverse().find(eNum => eNum > prevCamp && eNum < n);
    if (prevInExtra != null) return prevInExtra;
    const lastElite = [...league.elite].reverse().find(eNum => eNum > prevCamp && eNum < nextCamp);
    return lastElite ?? null;
  }
  // 冠军轮次和作者关号原样保留，章节间的突围只在赢下对应节点时签发。
  // 旧档没有待战签就沿用原进度，不能从已过的轮次倒推关卡让玩家补打。
  function mainGauntlet(C = c()) {
    if (!C.nextGauntlet || C.done || C.gauntletWon?.[C.nextGauntlet]) return null;
    const last = league.camp[crownWins(C) - 1];
    return league.gauntlet.fields.find(f => f.mainAfter === last && f.field === C.nextGauntlet) || null;
  }
  // 荣誉与主线共用首胜，按场地销签。比赛失败、商业赛和重打不走这里。
  function winGauntlet(field) {
    const C = c();
    (C.gauntletWon ||= {})[field] = true;
    if (C.nextGauntlet === field) delete C.nextGauntlet;
  }
  function available(ci, si, C = c()) {
    if (ci > 0 && !qualified(C) && !beaten(ci, si, C)) return false;
    if (!passed(ci, si, C)) return ci === C.ch && si === C.st && !C.done && !mainGauntlet(C);
    const n = SA.CAMPAIGN[ci].stages[si].challenge.number;
    // 荣誉赛按自身列表前序解锁（跳过已并入商业赛的 extra 编号 18/25/26/31/33），防止链式锁死；
    // 旧档通过 backfill() 设置的 openThrough 保留历史全开放，新档仍保持组内逐场揭晓。
    if (league.elite.includes(n)) {
      if (beaten(ci, si, C) || n <= C.openThrough) return true;
      const prev = prevEliteNumber(n);
      return prev == null || !!C.rivals?.[prev];
    }
    if (league.extra.includes(n)) {
      if (beaten(ci, si, C) || n <= C.openThrough) return true;
      const prev = prevExtraNumber(n);
      return prev == null || !!C.rivals?.[prev];
    }
    // 每次晋级另开一小组可选赛。组内先见第一位，首胜后才见下一位；
    // 不参加也可以继续打冠军赛。旧档已经见过的对手和已胜场始终保留。
    return beaten(ci, si, C) || n <= C.openThrough || league.camp.includes(n - 1) || !!C.rivals?.[n - 1];
  }
  function crownWins(C = c()) {
    if (C.done) return league.camp.length;
    const chIdx = Math.max(0, Math.min(chapterCount() - 1, Math.floor(Number(C.ch) || 0)));
    const stages = SA.CAMPAIGN[chIdx]?.stages;
    if (!stages?.length) return 0;
    const stIdx = Math.max(0, Math.floor(Number(C.st) || 0));
    const next = stages[stIdx]?.challenge?.number ?? ((stages.at(-1)?.challenge?.number || 0) + 1);
    return league.camp.filter(n => n < next).length;
  }
  // 冠军游标只标识下一轮，不代领沿途可选场的实物、奖金和锭。
  function skipOptional(C) {
    while (!C.done) {
      const ch = SA.CAMPAIGN[C.ch], st = ch?.stages[C.st];
      if (!st || st.unfinished || league.camp.includes(st.challenge.number)) break;
      C.st++;
    }
  }
  // 仅新档第一组挑战共用乡野场地；老档和后续章节保留原有院子及导航。
  const inPasture = () => !!d()?.opening && c().ch === 0;

  const has = (f) => c().feat.includes(f) || ((f === 'bank' || f === 'bet') && (c().feat.includes('shop') || crownWins() >= 3));
  const qualifierUnlocked = (C = c()) => league.qualifiers.slice(0, Math.min(league.qualifiers.length, C.qualifiers?.wins || 0)).map(q => q.gift);
  const hasMod = (id) => c().mods.includes(id) && !reserved(id);

  // 旧档按原来的首胜顺序继续。预览、读档补发与正式结算共用这份编排，
  // 不靠当前库存推断是否领过赠品，也不把迁移结果写回公共关卡表。
  function challengeFor(st, C) {
    const plan = st.challenge;
    if (C?.roster !== 2 || !plan) return plan;
    if (plan.number === 1) return { ...plan, gift: { ...plan.gift, id: 'tank_s' } };
    if (plan.number === 3) return { ...plan, extras: plan.extras.map(x => x.id === 'tank_s' ? { ...x, id: 'cannon_s' } : x) };
    return plan;
  }

  // 用奖励身份保留首胜件。普通底盘解锁后仍可购买，后续关卡的专属型号不能提前缴获。
  function reserved(key, C = c(), mt = null) {
    if (isDesignMode()) return false;
    // 旧专属腿沿用 biped:外观 的账本键，不能因玩家已经通关而重新开放。
    if (SA.isParkedPart(key) || key.startsWith('biped:')) return true;
    if (key.includes(':') && SA.SIDE_LINES.some(line => line.episodes.some(ep =>
      !C.side?.won?.[ep.id] && ep.rewardItems?.some(item => item.key === key)))) return true;
    // 直冲路线可以付费选购必要配件。对应可选赛仍送实物，专属型号仍由原赛保留。
    if (qualifierUnlocked(C).includes(key)) return false;
    if (league.camp.slice(0, crownWins(C)).some(n => league.kits[n]?.items.some(item => item.id === key)
      || league.kits[n]?.shop?.includes(key))) return false;
    return SA.CAMPAIGN.some((ch, ci) => ci < chapterCount() &&
      ch.stages.some((st, si) => {
        if (beaten(ci, si, C)) return false;
        const { gift, extras } = challengeFor(st, C);
        // 晋级补给也有自己的首胜门槛。普通底盘改由晋级送出后，不能再依赖后续专属型号替它挡住提前购买和缴获。
        const kit = league.kits[st.challenge.number];
        if (kit?.items.some(item => item.id === key && !(key === 'armor' && mt != null && mt < (item.mt || 1)))) return true;
        // 上架前不从早期对手身上提前捡到。保留可选赛已解锁的同款和作者本章指定的货架。
        if (kit?.shop?.includes(key) && !(key === 'armor' && mt != null) && !C.mods?.includes(key) && !SA.CAMPAIGN[C.ch]?.shopExtras?.includes(key)) return true;
        // 未解锁前不从幸存车重复捡到序章赠品。发奖时先解锁再入库，也尊重作者另设的提前赠送。
        return (gift.key || gift.id) === key || extras?.some(item =>
          item.key === key || ((ci === 0 || armoryIds.has(key)) && item.id === key
            && !(key === 'armor' && mt != null && mt < (item.mt || 1)) && !C.mods?.includes(key)));
      }));
  }
  const maxMat = () => c().mat;
  // 旧存档和历史扩建奖励保留，但有效车间始终等于物理底图。
  const grid = () => SA.V.fullGrid();
  // 发行包只开放指定章数；开发目录始终使用完整战役。
  const chapterCount = () => SA.RELEASE ? Math.min(SA.RELEASE_CHAPTERS, SA.CAMPAIGN.length) : SA.CAMPAIGN.length;
  const done = () => !!(c().done || (SA.RELEASE && c().ch >= chapterCount()));
  // 当前章节序号（通关后停在最后一章）
  const chIndex = () => Math.min(c().ch, chapterCount() - 1);
  // 每章计划的关数（content.json 的 plannedStages）；已做出的关比计划少，这一章就还没做完
  const plannedStages = (ch) => Math.max(ch.stages.length, ch.plannedStages || 0);
  const unfinished = (ch) => ch.stages.length < plannedStages(ch) || ch.stages.some(st => st.unfinished);
  // 进度能走到的最远位置：第一个没做完的章节里、已做出的最后一关之后；全部做完时为 null
  function frontier() {
    for (let ci = 0; ci < chapterCount(); ci++) {
      const ch = SA.CAMPAIGN[ci];
      if (unfinished(ch)) return { ch: ci, st: ch.stages.findIndex(st => st.unfinished) < 0 ? ch.stages.length : ch.stages.findIndex(st => st.unfinished) };
    }
    return null;
  }
  // 已做出的关都打完了，正停在没做完的章节里等后续关卡
  function pending() {
    const C = c(), f = frontier();
    return !done() && !!f && C.ch === f.ch && C.st >= f.st;
  }
  // 关卡删减后（关卡布局 4）或早期实验版存档，旧档的进度可能落在不存在的章/关上：夹回合法位置。已有的解锁、库存原样保留。
  function clampProgress() {
    const C = c(), count = chapterCount();
    let changed = false;
    if (!Number.isInteger(C.ch) || C.ch < 0) { C.ch = 0; changed = true; }
    if (!Number.isInteger(C.st) || C.st < 0) { C.st = 0; changed = true; }
    const f = frontier();
    if (f && (C.done || C.ch > f.ch || (C.ch === f.ch && C.st > f.st))) {
      Object.assign(C, { ch: f.ch, st: f.st, done: false, intro: Math.min(C.intro ?? f.ch, f.ch) });
      changed = true;
    } else if (!f) {
      if (C.ch >= count) {
        const lastCh = Math.max(0, count - 1);
        Object.assign(C, { ch: lastCh, st: SA.CAMPAIGN[lastCh]?.stages?.length || 0, done: true });
        changed = true;
      } else if (!C.done) {
        const len = SA.CAMPAIGN[C.ch]?.stages?.length || 0;
        if (C.st >= len) {
          if (C.ch + 1 >= count) { C.done = true; C.st = len; }
          else { C.ch += 1; C.st = 0; }
          changed = true;
        }
      }
    }
    if (changed) SA.S.save();
    return changed;
  }

  // 商店以当前战役坐标重新计算可售模块，避免旧档或开发者解锁写入的 C.mods 提前泄漏未来章节。
  // 已通关关卡、已完成章节与本章作者白名单可售；背包和一般解锁仍照常使用 C.mods。
  // 数值自测可传入关卡坐标，直接查目录，不必读取或临时修改玩家存档。
  function shopMods(C = c()) {
    const available = new Set([...SA.CAMP_START.mods, ...(C.legacyParts || [])]);
    const earned = new Set();
    for (let ci = 0; ci < chapterCount(); ci++) {
      const chapter = SA.CAMPAIGN[ci];
      if (C.done || ci < C.ch || ci === C.ch) for (let si = 0; si < chapter.stages.length; si++) {
        if (!beaten(ci, si, C)) continue;
        const raw = chapter.stages[si], plan = challengeFor(raw, C);
        const unlocked = plan === raw.challenge ? raw.unlock : SA.StageCars.merge({ ...raw, challenge: plan }, ci, si).unlock;
        for (const id of unlocked?.mods || []) { available.add(id); earned.add(id); }
        const kit = league.kits[plan.number];
        for (const item of kit?.items || []) { available.add(item.id); earned.add(item.id); }
        for (const id of kit?.shop || []) { available.add(id); earned.add(id); }
      }
      if (C.done || ci < C.ch) for (const id of chapter.unlock?.mods || []) available.add(id);
    }
    for (const id of SA.CAMPAIGN[Math.min(C.ch, chapterCount() - 1)]?.shopExtras || []) available.add(id);
    for (const id of qualifierUnlocked(C)) { available.add(id); earned.add(id); }
    // 出线后允许购买高罐，供下一场晋级车体与自定义构筑使用。未完成三场海选前仍保持商店的早期边界。
    if (qualified(C)) { available.add('tank_tall'); earned.add('tank_tall'); }
    for (const id of available) if (!earned.has(id) && reserved(id, C)) available.delete(id);
    return available;
  }

  // 玩家的车带上改装台大小，编辑器和出战检查都按它限制可用格子
  function syncLim() {
    if (!d()) return;
    c().grid = grid();
    if (d().vehicle) d().vehicle.lim = grid();
  }

  // 第 ci 章第 si 关的对手
  function stage(ci = c().ch, si = c().st) {
    if (SA.RELEASE && (ci < 0 || ci >= chapterCount())) return null;
    const ch = SA.CAMPAIGN[ci], o = ch && ch.stages[si];
    if (!o || o.unfinished) return null;
    const challenge = ci === 0 ? challengeFor(o, d()?.camp) : o.challenge;
    const base = challenge === o.challenge ? o : { ...o, challenge };
    const merged = SA.StageCars ? SA.StageCars.merge(base, ci, si) : { ...base, source: 'original', locked: false, stageCar: null };
    if (!merged.vehicle) merged.vehicle = SA.V.fromAscii(merged.name, merged.rows, merged.sides || [], merged.mt || 1, merged.elite || [], merged.subs || []);
    merged.vehicle.lim = grid();
    // 刚登记的设计稿只有关卡车记录，未获正式赛程编号。保存校验应读原稿，不套用晋级或首胜规则。
    if (!challenge && isDesignMode()) {
      merged.vehicle.isEnemy = true;
      return { ...merged, ci, si, chapter: ch };
    }
    // 只给指定的普通正赛签附带分段场。原地形键继续供目录、译名、旧票据和回退使用。
    const course = { 7: 'logging', 8: 'marsh', 9: 'canal' }[challenge.number];
    if (course && !merged.boss) merged.course = course;
    // 散件零金币新档靠乡野的首两胜获得第一笔现金；原第二场奖金为零，补为与首场相同的 60。
    // 不读取玩家存档的数值工具按新档验算；已有旧档仍沿用原来的前两场发钱开关。
    if ((!d() || d().opening) && ci === 0 && si < 2) {
      merged.rewardMoney = true;
      if (si === 1 && !merged.prize) merged.prize = 60;
    }
    // 冠军路线自给应战所需的车组和基础套件。作者额外配置的同款实物不叠发。
    const kit = league.kits[challenge.number];
    if (kit) {
      // 首胜锭与证书赠材、购买配额分账。套件只补足保底，作者配置的更多掉落照常保留。
      if (kit.drop) {
        merged.drop = { ...merged.drop };
        for (const [id, n] of Object.entries(kit.drop)) merged.drop[id] = Math.max(merged.drop[id] || 0, n);
      }
      merged.rewardItems.push(...kit.items.filter(item => !merged.rewardItems.some(x => !x.key && x.id === item.id)));
      merged.unlock.mods = [...new Set([...merged.unlock.mods, ...kit.items.map(x => x.id), ...(kit.shop || [])])];
      merged.unlock.feat = [...new Set([...merged.unlock.feat, ...(kit.feat || [])])];
    }
    // 旧档在原关卡已经领过的限次赠品，即使卖掉也不在新位置再发或预告。
    const legacy = d()?.camp.legacyParts;
    if (legacy?.length && !beaten(ci, si)) merged.rewardItems = merged.rewardItems.filter(item => !armoryIds.has(item.id) || !legacy.includes(item.id));
    // 晋级车在战役副本上升材，设计台始终读作者原稿。精英和普通关不再沿用旧的材料解锁点。
    const tier = challenge?.promotion;
    if (merged.unlock?.mat) delete merged.unlock.mat;
    if (tier) {
      const matTier = Math.min(SA.MAT_MAX, tier);
      merged.unlock.mat = matTier;
      if (matTier === 2) merged.unlock.feat.push('upgrade');
      if (!isDesignMode()) {
        SA.V.each(merged.vehicle, cell => {
          cell.id = SA.materialId(cell.id, matTier);
          cell.mt = matTier;
          cell.hp = SA.V.maxHp(cell);
        });
        merged.cells = SA.StageCars.cellsOf(merged.vehicle);
      }
    }
    if (challenge?.number != null) SA.V.assignHull?.(merged.vehicle, 'stage:' + challenge.number);
    if (merged.vehicle) merged.vehicle.isEnemy = true;
    // 保留作者的原始奖金与禁发设置；中后期普通场只补足一部分改装费，主要收入留给晋级赛。
    if (merged.rewardMoney) {
      const rate = tier ? SA.RULES.economy.promotionRate[tier - 2] : SA.RULES.economy.stageRate[ci];
      merged.prize = Math.round(merged.prize * rate / 5) * 5;
      // 教程末场只有固定奖金。冠军赛的改装费在晋级当场发放。
      if (kit?.prize != null) merged.prize = kit.prize;
      if (kit?.refitBonus) merged.prize += kit.refitBonus;
    }
    return { ...merged, ci, si, chapter: ch };
  }
  const current = () => (done() ? null : stage());

  // 试驾场临时换材料仍由规则层重算耐久；界面只传入材料等级，不直接改车格。
  function prepareTrialVehicle(v, mt) {
    if (!v || !mt) return v;
    SA.V.each(v, (cell) => { cell.mt = mt; cell.hp = SA.mod(cell).hp; SA.fixCell(cell); cell.hp = SA.V.maxHp(cell); });
    return v;
  }

  // ---------- 解锁 ----------
  function applyUnlock(u, noIngots) {
    if (!u) return;
    const C = c();
    for (const f of u.feat || []) if (!C.feat.includes(f)) C.feat.push(f);
    for (const id of u.mods || []) if (!SA.isParkedPart(id) && !C.mods.includes(id)) C.mods.push(id);
    if (u.mat) C.mat = Math.min(SA.MAT_MAX, Math.max(C.mat, u.mat));
    // 旧扩建奖励不再缩小已开放的车间；奖励原始数据和其他解锁保持不变。
    C.grid = grid();
    if (!noIngots) SA.S.addIngots(u.ingots);
    syncLim();
  }
  // 读档时补发：已经打过的关卡 / 章节，按现在的数据重新发一遍解锁（以后新加的解锁内容老存档也能拿到；锭不重复发）
  function backfill() {
    const C = c();
    const armory = !C.armoryGranted;
    // 镂空框架延后到第 28 场。旧档达到该节点但尚未领到实物时，按新套件补发。
    const frameNode = league.camp.find(number => number >= 28 && number <= 32) || 28;
    const ownsFrame = C.openFrameGranted || C.mods.includes('open_frame') || owns('open_frame', 1);
    const reachedFrameNode = SA.CAMPAIGN.some((ch, ci) => ch.stages.some((st, si) =>
      st.challenge.number === frameNode && beaten(ci, si, C)));
    const frames = !ownsFrame && reachedFrameNode;
    let frameIssued = false;
    // 已经打完十五关的旧挑战档继续面对第十六关。只补这次新增的赠品，售出的原奖励不会重发。
    const expand = !C.roster;
    if (expand) C.roster = 2;   // 旧十五关档按原来的赠品表回填，不能把已售的水罐再次送回。
    if (expand && C.done && C.ch === 2 && C.st === 5) C.done = false;
    clampProgress();
    // 迁移前用旧游标复原胜场及原本已发的物品种类。卖掉、装车或用掉都算已发。
    const migrate = !C.rivals, issued = new Set();
    // 旧档按原首胜记录识别已经发过的装备。未参加独角兽、夜枭或零号样车也能领晋级补给。
    const supplement = !C.leagueKitGranted;
    const formerGifts = { spike: 9, mg_heavy: 18, smoke_stack: 18, boiler_l: 26 };
    if (migrate) {
      if (ownsFrame) issued.add('open_frame');
      C.rivals = {};
      SA.CAMPAIGN.forEach((ch, ci) => ch.stages.forEach((st, si) => {
        if (!passed(ci, si, C)) return;
        if (!league.camp.includes(st.challenge.number)) C.rivals[st.challenge.number] = 1;
        for (const item of st.rewardItems || []) if (!item.key) issued.add(item.id);
        // 旧线性路线在大铁壶送直射炮、在棉花包送普通四足。改到晋级补给后，售出也算领过。
        if (st.challenge.number === 7) issued.add('cannon');
        if (st.challenge.number === 14) issued.add('quad');
      }));
      skipOptional(C);
    }
    // 批量开放赛程的旧存档，保留更新前已经可打的全部可选赛。
    const oldSchedule = C.openThrough == null;
    const reachedThrough = C.done ? league.camp.at(-1) : Math.max(0, (current()?.challenge.number || 1) - 1);
    let honorOpenFix = false;
    if (oldSchedule) {
      C.openThrough = reachedThrough;
    } else if (C.done && C.openThrough < reachedThrough) {
      C.openThrough = reachedThrough;
      honorOpenFix = true;
    }
    if (oldSchedule || armory) {
      // 只依据当时的胜场保留货架，不能用当前库存推断是否领过，也不把旧的开发者解锁当作首胜。
      C.legacyParts = [];
      for (const [ci, ch] of SA.CAMPAIGN.entries()) for (const [si, raw] of ch.stages.entries()) {
        const n = raw.challenge.number;
        if (!formerArmory[n] || !beaten(ci, si, C)) continue;
        C.legacyParts.push(...formerArmory[n]);
        if (n === 22) C.legacyParts.push('pressure_tank');
      }
      applyUnlock({ mods: C.legacyParts }, true);
      if (armory) {
        const parts = SA.CAMPAIGN.flatMap(ch => ch.stages.flatMap(st => st.challenge.extras || []));
        giveItems(parts.filter(item => armoryIds.has(item.id) && C.legacyParts.includes(item.id)), []);
      }
    }
    SA.CAMPAIGN.slice(0, chapterCount()).forEach((ch, ci) => {
      ch.stages.forEach((raw, si) => {
        if (!beaten(ci, si, C)) return;
        const s = stage(ci, si) || raw;
        applyUnlock(s.unlock, true);
        if (migrate) giveItems(league.kits[s.challenge.number]?.items.filter(item => !issued.has(item.id)), []);
        else if (frames && !frameIssued && s.challenge.number === frameNode) {
          giveItems(s.rewardItems.filter(item => item.id === 'open_frame'), []);
          frameIssued = true;
          C.openFrameGranted = true;
        }
        if (expand) giveItems(s.challenge.extras?.filter(item => !armoryIds.has(item.id)), []);
        // 线性档已在上面的 migrate 分支领取整套补给。分组档只补新增的四件，旧军械库领过的烟幕也不重发。
        if (supplement && !migrate) giveItems(league.kits[s.challenge.number]?.items.filter(({ id }) =>
          formerGifts[id] && !C.rivals[formerGifts[id]] && !C.legacyParts?.includes(id) && !owns(id, 1)), []);
      });
      if (C.done || ci < C.ch) applyUnlock(ch.unlock, true);
    });
    for (const id of qualifierUnlocked(C)) if (!C.mods.includes(id)) C.mods.push(id);
    if (C.done) SA.S.unlockHull?.('royal_free_frame');
    // 旧档已完成的首胜同步补齐百点新规下的专精点差额。来源账本保证迁移、刷新和重打都不会重复发放。
    let pointBackfill = false;
    const grantPoint = (entry, key) => {
      const gained = SA.S.claimUpgradePoints?.(entry, key) || 0;
      if (gained > 0) pointBackfill = true;
    };
    SA.CAMPAIGN.slice(0, chapterCount()).forEach((ch, ci) => ch.stages.forEach((raw, si) => {
      if (!beaten(ci, si, C)) return;
      const s = stage(ci, si) || raw;
      grantPoint({ ...s, mode: 'campaign', key: `${ci},${si}`, boss: s.boss }, `${ci},${si}`);
    }));
    for (let i = 0; i < (C.qualifiers?.wins || 0); i++) grantPoint({ mode: 'qualifier', key: `qualifier:${i}` }, `qualifier:${i}`);
    for (const id of Object.keys(C.side?.won || {})) {
      const found = SA.Side?.find?.(id);
      grantPoint({ mode: 'side', key: id, sideId: id, boss: found?.ep?.boss }, `side:${id}`);
    }
    for (const hKey of Object.keys(C.honorWon || {})) {
      if (!C.honorWon[hKey]) continue;
      const spec = (league.honorExtras || []).find(x => 'honor:' + x.id === hKey);
      grantPoint({ honorExtra: true, key: hKey, boss: !!spec?.boss }, hKey);
    }
    if (migrate || expand || armory || oldSchedule || honorOpenFix || frames || pointBackfill || supplement) {
      C.leagueKitGranted = true;
      if (expand && C.side?.won?.['martha.1']) giveItems(SA.Side.find('martha.1').ep.rewardItems, []);
      C.armoryGranted = true;
      SA.S.save();
    }
    // 检查并同步五级资格证达标状态（旧档继承后也会立即收到待拆封的皇家资格来函）
    SA.S.checkLicenseProgress?.();
  }
  function unlockLines(u) {
    const out = [];
    if (u.grid) out.push(SA.Config.text('camp_unlock_grid', u.grid.cols, u.grid.rows));
    if (u.mat) out.push(SA.Config.text('camp_unlock_material', SA.MATS[u.mat].name, SA.MATS[u.mat].mul));
    if (u.mods && u.mods.length) out.push(SA.Config.text('camp_unlock_modules', u.mods.map(id => M[id].name).join('、')));
    if (u.feat && u.feat.length) out.push(SA.Config.text('camp_unlock_features', u.feat.map(f => SA.FEATURES[f]).join('、')));
    for (const k in u.ingots || {}) out.push(SA.Config.text('camp_unlock_ingots', SA.INGOTS[k].name, u.ingots[k]));
    return out;
  }

  // 保底赠品与额外挑战共用入库路径。专属底盘保存完整实例，按身份登记，不依赖敌件是否幸存。
  function giveItems(items, lines, primary) {
    const received = [];
    for (const item of items || []) {
      if (SA.isParkedPart(item)) continue;
      // 配置指定的专属件正是在此处发放。普通额外赠品仍不能占用后续主奖励。
      if (!item.key && item.id !== primary && reserved(item.id)) continue;
      const rule = SA.uniqueByKey(item.key || item.id);
      // 入库前比较车上和仓库里的实物。已拥有同款同材或更高材料时直接亮明，
      // 不往奖励配置或存档写展示状态，也不把专属外观误当成同型号的普通零件。
      const known = !rule && owns(item.id, item.mt || 1);
      if (rule) {
        if (!SA.S.claimUnique(rule.key, rule.mt, 'challenge')) continue;
        const cell = { ...SA.newCell(rule.id, rule.mt), unique: rule.key };
        if (rule.look) cell.look = rule.look;
        SA.S.addInv(rule.id, 1, rule.mt, cell);
      } else SA.S.addInv(item.id, item.count, item.mt);
      // 结算图和车间高亮只认成功入库的实物。未开放或已经领过的专属件不能出现在图上。
      received.push(rule ? { id: rule.id, count: 1, mt: rule.mt, key: rule.key } : known ? { ...item, known } : item);
      lines.push(SA.Config.text('camp_reward_item', rule?.name || M[item.id].name, item.count));
    }
    return received;
  }

  // 赢下当前这一关：推进进度、发放解锁与掉落。返回 { lines, unlocks: [{ title, u }] }
  function win(st = current()) {
    const C = c();
    const out = { lines: [], unlocks: [] };
    if (!st || !available(st.ci, st.si) || beaten(st.ci, st.si)) return out;
    const stageKey = `${st.ci ?? C.ch},${st.si ?? C.st}`;
    SA.S.claimUpgradePoints?.({ ...st, mode: 'campaign', key: stageKey, boss: st.boss }, stageKey);
    const mods = new Set(C.mods.filter(hasMod)), feat = new Set(C.feat), mat = C.mat;
    // 关卡与章节可能同时授予同一权限。照常发实物和锭，系统通知只列本场实际新增的权限。
    // 旧章节的扩建字段不改变已开放的全尺寸车间，因此不产生扩建事件。
    function finish() {
      if (!out.unlocks.length) return out;
      const u = { mods: C.mods.filter(id => !mods.has(id) && hasMod(id)), feat: C.feat.filter(f => !feat.has(f)), ingots: {} };
      if (C.mat > mat) u.mat = C.mat;
      for (const entry of out.unlocks) for (const [id, n] of Object.entries(entry.u.ingots || {})) {
        u.ingots[id] = (u.ingots[id] || 0) + n;
      }
      out.unlocks[0].u = u;
      out.unlocks.length = u.mods.length || u.feat.length || u.mat || Object.keys(u.ingots).length ? 1 : 0;
      return out;
    }
    if (st.unlock) { applyUnlock(st.unlock); out.unlocks.push({ title: SA.Config.text('camp_new_feature'), u: st.unlock }); }
    const number = st.challenge.number, crown = league.camp.includes(number);
    if (!crown) C.rivals[number] = 1;
    // 先记首胜，解开本次套件的保留限制。可选比赛没有改变冠军游标的权限。
    if (crown) C.st++;
    // 固定模块奖励只由首次通关发放；读档补解锁和重打均不会经过此处。
    out.received = giveItems(st.rewardItems, out.lines, st.challenge.gift.id);
    if (st.rewardItems?.some(item => item.id === 'open_frame')) C.openFrameGranted = true;
    if (st.drop) {
      SA.S.addIngots(st.drop);
      for (const k in st.drop) out.lines.push(SA.Config.text('camp_drop_ingot', SA.INGOTS[k].name, st.drop[k]));
    }
    if (!crown) return finish();
    if (C.st >= st.chapter.stages.length || st.chapter.stages[C.st]?.unfinished) {
      // 这一章还没做完：停在已有的关之后，不发通关奖励，等后续关卡做进来
      if (unfinished(st.chapter)) return finish();
      applyUnlock(st.chapter.unlock);
      if (st.chapter.unlock) out.unlocks.push({ title: SA.Config.text('camp_new_feature'), u: st.chapter.unlock });
      if (C.ch + 1 >= SA.CAMPAIGN.length) {
        C.done = true;
        C.st = st.chapter.stages.length;
        // 终局冠军赛完成后，把自由蓝图交给存档层登记。可选钩子保持旧存档和工具模式兼容。
        SA.S.unlockHull?.('royal_free_frame');
      }
      else { C.ch++; C.st = 0; }
    }
    skipOptional(C);
    const next = league.gauntlet.fields.find(f => f.mainAfter === number);
    if (next && !C.gauntletWon?.[next.field]) C.nextGauntlet = next.field;
    return finish();
  }

  // ---------- 缴获：只在战役 / 终局锦标赛赢了之后，从对手还完好的模块里挑一件 ----------
  // 只看实际库存，已卖出的旧战利品不算备用件。避免把另一件在用的炮当成备用炮。
  function stockMaterial(id) {
    for (let mt = SA.MAT_MAX; mt >= 1; mt--) if (d().inv[SA.invKey(id, mt)] > 0) return mt;
    return 0;
  }
  function owns(id, mt) {
    let yes = false;
    SA.V.each(d().vehicle, cell => { if (cell.id === id && (cell.mt || 1) >= mt) yes = true; });
    return yes || stockMaterial(id) >= mt;
  }
  // 生成结算弹窗之前先排除尚未开放的种类。当前关卡的专属外观仍可作为额外缴获。
  function eligibleSalvage(survivors, giftId) {
    return survivors.filter(x => {
      if (SA.isParkedPart(x)) return false;
      if (x.id === giftId) return !!x.unique || !!SA.uniqueRule(x);
      return !reserved(x.id, c(), x.mt || 1);
    });
  }
  // 锦标赛先留出在车同款升级和新火力，再考虑换底盘、已备齐的高阶零件。
  function tourSalvage(pool) {
    const mounted = new Map();
    SA.V.each(d().vehicle, cell => {
      if (!SA.isUnique(cell)) mounted.set(cell.id, Math.min(mounted.get(cell.id) || Infinity, cell.mt || 1));
    });
    const upgrades = pool.filter(x => mounted.get(x.id) < x.mt && stockMaterial(x.id) < x.mt);
    const better = pool.filter(x => !owns(x.id, x.mt));
    const arms = better.filter(x => SA.isWeapon(x.id) || SA.isRam(x.id));
    const sameGear = better.filter(x => M[x.id].layer !== 'chassis' || mounted.has(x.id));
    // 同一门炮可能同时满足两类条件，只占一格。剩余空位仍可放同款备用件。
    return [...new Set([...pool.filter(x => x.unique), ...upgrades.slice(0, 1), ...arms.slice(0, 1),
      ...upgrades, ...sameGear, ...better, ...pool])].slice(0, 3);
  }
  function salvageOptions(survivors, tour = false) {
    const seen = new Set(), pool = [];
    for (const x of eligibleSalvage(survivors)) {
      const unique = x.unique && typeof x.unique === 'object' ? SA.rewardRule({ ...x.unique, id: x.id }) : SA.uniqueRule(x);
      // 晋级首胜结算已经开放新材料，其他场次的幸存件仍受当前材料许可限制。
      if ((unique?.mt || x.mt || 1) > maxMat()) continue;
      if (unique && unique.once !== false) {
        if (reserved(unique.key) || SA.S.hasUnique(unique.key)) continue;
        const key = `unique:${unique.key}`;
        if (seen.has(key)) continue;
        seen.add(key);
        pool.push({ ...x, id: unique.id, mt: unique.mt || x.mt || 5, look: unique.look, unique });
        continue;
      }
      const k = SA.invKey(x.id, x.mt);
      if (seen.has(k) || (x.mt < 5 && owns(x.id, x.mt))) continue;
      seen.add(k); pool.push(x);
    }
    // 结算只抽一次。界面收到至多三件已选实物，复核领取资格时保留原顺序。
    if (pool.length <= 3) return pool;
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    if (tour) return tourSalvage(pool);
    pool.sort((a, b) => (b.mt >= 5) - (a.mt >= 5));
    return pool.slice(0, 3);
  }
  // 挑战列表不再提供章节开场。保留旧调用方使用的查询接口。
  const takeIntro = () => null;

  // 缴获选择的唯一件检查与入库集中在规则层，失败时不重复发放。
  function claimSalvage(x, received) {
    if (SA.isParkedPart(x) || reserved(x.id, c(), x.mt || 1)) return false;
    const unique = x.unique && typeof x.unique === 'object' ? SA.rewardRule(x.unique) : SA.uniqueRule(x);
    if ((unique?.mt || x.mt || 1) > maxMat()) return false;
    if (unique && (reserved(unique.key) || !SA.S.claimUnique(unique.key, unique.mt, unique.source || 'salvage'))) return false;
    const cell = SA.newCell(x.id, unique ? unique.mt : x.mt);
    if (unique) { cell.unique = unique.key; if (unique.look) cell.look = unique.look; }
    SA.S.addInv(cell.id, 1, cell.mt || 1, unique ? cell : null);
    // 只有确认领取并通过唯一性校验后才加入结算清单，关闭窗口和未选候选都不算入库。
    received?.push({ id: cell.id, mt: cell.mt || 1, count: 1, key: unique?.key, salvage: true });
    return true;
  }
  // 固定缴获与手选缴获共用同一领取账本，不依赖敌件存活，也不会因已有普通同类件而被过滤。
  function claimReward(reward) {
    const rule = SA.rewardRule(reward);
    return claimSalvage({ id: rule.id, mt: rule.mt, look: rule.look, unique: rule });
  }

  // 保留旧公共入口；界面模块在 camp.js 之后加载，调用时再转交。
  const salvageDialog = (...args) => SA.CampUI.salvageDialog(...args);
  const unlockDialog = (...args) => SA.CampUI.unlockDialog(...args);
  const introIfNew = (...args) => SA.CampUI.introIfNew(...args);
  const matChip = (...args) => SA.CampUI.matChip(...args);

  // 设计存档只存在当前页面内：不写正式存档，退出时恢复快照。
  let designSnapshot = null;
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function restoreObject(target, snapshot) {
    for (const key of Object.keys(target)) delete target[key];
    Object.assign(target, clone(snapshot));
  }
  function designMode() {
    if (designSnapshot) return { active: true, save: false };
    designSnapshot = clone(SA.S.d);
    try { localStorage.removeItem('steam_arena_design_v1'); } catch (error) { /* 隐私模式 */ }
    const D = SA.S.d, C = D.camp;
    C.feat = Object.keys(SA.FEATURES || {});
    C.mods = Object.keys(M).filter(id => !M[id].retired);
    C.mat = Math.max(1, (SA.MATS || []).length - 1);
    C.grid = grid();
    C.ch = 0; C.st = 0; C.done = false; C.intro = -1;
    D.money = 999999999;
    D.debt = 0;
    // 设计存档把每种非退役模块的各级材料都放进库存，避免工作台还要经过
    // 商店购买或材料升级流程；唯一件也只在这个隔离存档里提供，不会写进正式库存。
    D.inv = {};
    for (const id of Object.keys(M)) {
      if (M[id].retired) continue;
      for (let mt = SA.minMt(id); mt <= SA.maxMt(id); mt++) D.inv[SA.invKey(id, mt)] = 99;
    }
    D.ingots = { wootz: 999999, aether: 999999 };
    if (D.vehicle) D.vehicle.lim = { ...C.grid };
    return { active: true, save: false, money: D.money, grid: C.grid, modules: C.mods.length };
  }
  function exitDesign() {
    if (!designSnapshot) return { active: false, restored: false };
    restoreObject(SA.S.d, designSnapshot);
    designSnapshot = null;
    SA.S.save();
    try { localStorage.removeItem('steam_arena_design_v1'); } catch (error) { /* 隐私模式 */ }
    if (SA.UI && SA.UI.topbar) SA.UI.topbar();
    return { active: false, restored: true };
  }
  const isDesignMode = () => !!designSnapshot;
  function loadStageCar(chapter, stageIndex) {
    if (!designSnapshot) designMode();
    const st = stage(chapter, stageIndex);
    if (!st) throw new Error(`找不到第 ${chapter + 1} 章第 ${stageIndex + 1} 关`);
    const v = SA.V.clone(st.vehicle);
    v.name = st.stageCar?.vehicleName || st.vehicle.name || st.name;
    v.lim = grid();
    SA.S.d.vehicle = v;
    SA.S.d.camp.grid = grid();
    syncLim();
    // 控制台调用时直接切进现有车间；工具页没有 SA.nav 时只更新设计存档。
    if (typeof SA.nav === 'function' && SA.Editor) SA.nav('garage');
    return { ...st, vehicle: v, design: true };
  }
  function checkStageCar(chapter, stageIndex, record, vehicle) {
    const check = SA.StageCars.validate(record, chapter, stageIndex, vehicle);
    if (check.ok) return check;
    const current = stage(chapter, stageIndex);
    if (!current?.vehicle) return check;
    const baseline = SA.StageCars.makeRecord(chapter, stageIndex, current, current.vehicle, record);
    const original = SA.StageCars.validate(baseline, chapter, stageIndex, current.vehicle);
    // 分享码不含材料和改造，解码还会过滤悬空件。直接核对原车清单和布局，只有构筑与错误均未变才能沿用。
    const sameVehicle = JSON.stringify(record.cells) === JSON.stringify(baseline.cells)
      && JSON.stringify(SA.V.layout(vehicle)) === JSON.stringify(SA.V.layout(current.vehicle));
    if (!original.ok && sameVehicle && JSON.stringify(check.errors) === JSON.stringify(original.errors)) {
      return { ...check, ok: true, warnings: [...check.warnings, `沿用原关卡车已有问题：${check.errors.join('；')}`] };
    }
    return check;
  }
  async function saveStageCar(chapter, stageIndex, meta = {}) {
    if (!designSnapshot) throw new Error('请先调用 SA.dev.designMode()');
    const st = stage(chapter, stageIndex);
    if (!st) throw new Error(`找不到第 ${chapter + 1} 章第 ${stageIndex + 1} 关`);
    const v = SA.V.clone(SA.S.d.vehicle);
    // 重新保存当前车时保留既有记录的附加字段，当前拼装和表单字段仍由新记录覆盖。
    const previous = SA.STAGE_CARS.records?.[`${chapter}:${stageIndex}`];
    const record = { ...(previous || {}), ...SA.StageCars.makeRecord(chapter, stageIndex, st, v, meta) };
    const check = checkStageCar(chapter, stageIndex, record, v);
    if (!check.ok) throw new Error(`关卡车不能保存：${check.errors.join('；')}`);
    if (check.warnings.length) console.warn(`关卡车保存警告（允许保存）：${check.warnings.join('；')}`);
    // 磁盘写入成功才替换当前页关卡；失败时编辑车辆留在设计模式中供重试。
    const response = await fetch('/__stage-cars/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workbenchVersion: 1, target: { kind: 'stage', id: record.id }, record }),
    });
    const saved = await response.json();
    if (!response.ok || !saved.ok) throw new Error(saved.error || `关卡配置保存失败（HTTP ${response.status}）`);
    SA.STAGE_CARS.records[record.id] = record;
    SA.StageCars.applyToCampaign();
    stageCarsChannel()?.postMessage({ type: 'saved', id: record.id });
    return { record, stats: check.stats, warnings: check.warnings, response: response.status, filePersisted: true };
  }

  let devGarage = null;
  const dev = {
    get garageEnabled() { return !!devGarage && devGarage === SA.S.d || isDesignMode(); },
    goto(ci) {
      const C = c();
      delete C.nextGauntlet;
      for (let i = 0; i < ci && i < SA.CAMPAIGN.length; i++) {
        for (let si = 0; si < SA.CAMPAIGN[i].stages.length; si++) applyUnlock(stage(i, si)?.unlock || SA.CAMPAIGN[i].stages[si].unlock);
        applyUnlock(SA.CAMPAIGN[i].unlock);
      }
      Object.assign(C, { ch: Math.min(ci, SA.CAMPAIGN.length - 1), st: 0, intro: -1, done: ci >= SA.CAMPAIGN.length, rivals: {} });
      SA.CAMPAIGN.slice(0, ci).forEach(ch => ch.stages.forEach(st => {
        if (!league.camp.includes(st.challenge.number)) C.rivals[st.challenge.number] = 1;
      }));
      skipOptional(C);
      clampProgress();
      SA.S.save(); SA.nav('arena');
    },
    // 关卡删减后章节奖励发不全：全部解锁直接开放全部功能、模块、材料和满格改装台，进度停在最远位置
    unlockAll() {
      // 预设只随本次主动解锁的存档对象生效，换档后不会由进度反推开发权限。
      devGarage = SA.S.d;
      dev.goto(SA.CAMPAIGN.length);
      applyUnlock({ feat: Object.keys(SA.FEATURES || {}), mods: Object.keys(M).filter(id => !M[id].retired), mat: Math.max(1, (SA.MATS || []).length - 1), grid: { cols: 8, rows: 6 } }, true);
      const hulls = SA.S.hullList?.() || [];
      SA.S.d.hulls ||= { unlocked: [], purchased: [] };
      for (const hull of hulls) {
        if (!SA.S.d.hulls.unlocked.includes(hull.id)) SA.S.d.hulls.unlocked.push(hull.id);
        if (!SA.S.d.hulls.purchased.includes(hull.id)) SA.S.d.hulls.purchased.push(hull.id);
      }
      // 双人舱属于限购件。只给开发者补足一件，重复解锁不累积，也不放宽普通蓝图的采购校验。
      if (!SA.S.invCount('cockpit_pair') && !SA.V.countIds(SA.S.d.vehicle).cockpit_pair) SA.S.addInv('cockpit_pair', 1, 1);
      // 开发者解锁保留 100 点，契合百点派系取舍体系验收，并直接授予五级皇家金印资格证。
      SA.S.d.upgradePoints = Math.max(100, Number(SA.S.d.upgradePoints) || 0);
      SA.S.d.upgradePointSources = [...new Set(SA.S.d.upgradePointSources || [])];
      SA.S.checkLicenseProgress();
      for (let lv = 1; lv <= 5; lv++) SA.S.claimLicense?.(lv);
      SA.S.d.camp.qualifiers = { ...(SA.S.d.camp.qualifiers || {}), wins: league.qualifiers.length, draws: [] };
      SA.S.d.money = Math.max(999999, Number(SA.S.d.money) || 0);
      SA.S.save(); SA.UI?.topbar?.();
    },
    money(n = 1000) { d().money += n; SA.S.save(); SA.UI.topbar(); },
    ingots(n = 3) { SA.S.addIngots({ wootz: n, aether: n }); SA.S.save(); SA.UI.topbar(); },
    sandbox: (...args) => SA.CampUI.sandbox(...args),
    drive: (...args) => SA.CampUI.drive(...args),
    panel: (...args) => SA.CampUI.devPanel(...args),
    designMode,
    exitDesign,
    loadStageCar,
    checkStageCar,
    saveStageCar,
    resetVehicle: () => SA.S.replaceWithStarter(),
  };

  return { category, sideCategory, crownWins, mainGauntlet, winGauntlet, qualified, beaten, available, inPasture, migrateStageIndex, migrateEvolutionReport, backfill, owns, stockMaterial, reserved, eligibleSalvage, salvageOptions, has, hasMod, shopMods, maxMat, grid, chapterCount, done, chIndex, plannedStages, unfinished, frontier, pending, clampProgress, syncLim, stage, current, prepareTrialVehicle, win, giveItems, applyUnlock, unlockLines, takeIntro, claimSalvage, claimReward, salvageDialog, unlockDialog, introIfNew, matChip, isDesignMode, ...(!SA.RELEASE ? { dev } : {}) };
})();
// 额外挑战只在指定主线首胜后开放。玩家自行选择是否参加，支线只记录首胜。
SA.Side = (() => {
  const lines = () => SA.SIDE_LINES || [];
  const rec = () => { const C = SA.S.d.camp; C.side ||= { won: {} }; return C.side; };
  const parse = (key) => String(key || '').split(',').map(Number);
  // 打过指定对手就收到邀请。直接晋级的车手在这一轮结束时也会收到，
  // 不会刚进新赛区就同时看到本轮所有支线，也不用为了支线回头补赛。
  function beaten(key) {
    const [ci, si] = parse(key), C = SA.S.d.camp;
    const n = SA.CAMPAIGN[ci]?.stages[si]?.challenge.number;
    if (!n) return false;
    return SA.Camp.beaten(ci, si) || n <= C.openThrough || n < SA.RULES.league.camp[SA.Camp.crownWins() - 1];
  }
  function find(id) {
    for (const line of lines()) {
      const i = line.episodes.findIndex(ep => ep.id === id);
      if (i >= 0) return { line, ep: line.episodes[i], i };
    }
    return null;
  }
  function isOpen(line, i) {
    const ep = line.episodes[i], o = ep.open || {}, R = rec();
    if (R.won[ep.id]) return true;
    if (o.after && !beaten(o.after)) return false;
    if (o.prev && i > 0 && !R.won[line.episodes[i - 1].id]) return false;
    return i === 0 || isOpen(line, 0);
  }
  const playable = (ep) => !ep.unfinished && Array.isArray(ep.cells) && ep.cells.length > 0;
  const lineOpen = (line) => line.episodes.length > 0 && isOpen(line, 0);
  const anyOpen = () => lines().some(lineOpen);
  const won = (id) => !!rec().won[id];
  // 旧出战页在确认挑战时仍会询问是否需要强制遭遇。
  const ambushAt = () => null;
  const title = (line, i) => SA.Config.text('state_side_title', line.name, i + 1, line.episodes[i].name);
  function vehicle(ep) {
    const v = SA.StageCars.vehicle(ep, ep.vehicleName || ep.name);
    const out = ep?.id ? SA.V.assignHull?.(v, 'side:' + ep.id) || v : v;
    if (out) out.isEnemy = true;
    return out;
  }
  // 额外挑战与主线独立结算，打赢以后再打按重打处理。
  function battleOpts(found) {
    const { line, ep } = found, done = won(ep.id);
    const ch = SA.CAMPAIGN[parse(ep.open?.after)[0]];
    return { mode: 'side', sideId: ep.id, sideLine: line.id, replay: done, contract: SA.S.d.battles, tactic: ep.tactic, statMultipliers: ep.statMultipliers,
      enemyVehicle: vehicle(ep), enemyName: ep.vehicleName || ep.name, aim: ep.aim, style: ep.style, terrain: ep.terrain || 'flat',
      bounds: ep.bounds || ch?.bounds || null, scene: ep.scene || null, boss: !!ep.boss, hpMul: 1,
      prize: done || !ep.rewardMoney ? 0 : (ep.prize || 0), rewardMoney: !!ep.rewardMoney, uniqueLoot: done ? [] : (ep.uniqueLoot || []) };
  }
  function canStart(opts) {
    const f = opts && find(opts.sideId);
    return !!f && !opts.ambush && playable(f.ep) && isOpen(f.line, f.i);
  }
  function start(id) {
    const f = find(id);
    if (!f || !canStart({ sideId: id })) return false;
    return SA.S.startRival(id, battleOpts(f));
  }
  // 出战黑板「支线」页签：能打的关（和战役列表同一种条目）
  function entries() {
    const out = [];
    for (const line of lines()) {
      if (!lineOpen(line)) continue;
      line.episodes.forEach((ep, i) => {
        if (!isOpen(line, i) || !playable(ep)) return;
        const v = vehicle(ep), replay = won(ep.id);
        out.push({ key: ep.id, line: line.id, index: i, gifts: ep.rewardItems, name: ep.name, pilot: ep.pilot, blurb: ep.blurb, v, raw: v, hpMul: 1, rating: SA.V.stats(v).rating,
          prize: replay || !ep.rewardMoney ? 0 : (ep.prize || 0), boss: !!ep.boss, terrain: ep.terrain || 'flat', replay, next: !replay,
          tag: replay ? ['ok', SA.Config.text('state_f75385ead4d2')] : ['next', SA.Config.text('state_6439bf33ade5')],
          title: title(line, i), lock: null, start: () => start(ep.id) });
      });
    }
    return out;
  }
  // 黑板上每条已开放支线的行：开放的关、还没做好的关、下一关的开放条件（只透露条件，不透露对手）
  function board() {
    return lines().filter(lineOpen).map(line => {
      const rows = [];
      for (let i = 0; i < line.episodes.length; i++) {
        const ep = line.episodes[i];
        if (isOpen(line, i)) { rows.push({ ep, i, state: playable(ep) ? 'open' : 'wip' }); continue; }
        rows.push({ ep, i, state: 'locked', after: ep.open?.after || null });
        break;
      }
      return { line, rows };
    });
  }
  // 额外挑战结算只记录首次击败。
  function markWon(id) { rec().won[id] = 1; }
  // 主线推进前后对比：新开放、能打的关
  const openIds = () => lines().flatMap(line => line.episodes.filter((ep, i) => playable(ep) && isOpen(line, i)).map(ep => ep.id));
  const newlyOpen = (before) => openIds().filter(id => !before.includes(id)).map(find);
  return { lines, find, isOpen, lineOpen, anyOpen, playable, won, ambushAt, title, vehicle, battleOpts, canStart, start, entries, board, markWon, openIds, newlyOpen };
})();

if (!SA.RELEASE) SA.dev = SA.Camp.dev;
if (SA.StageCars) {
  supportStageVehicleName();
  if (!SA.RELEASE) stageCarsChannel();
}
