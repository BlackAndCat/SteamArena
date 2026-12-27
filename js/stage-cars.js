// 关卡车与战斗参数来自作者工作台；挑战名称、特色和保底赠品由战役编排决定。
window.SA = window.SA || {};
SA.STAGE_CARS = SA.Config.get('stage-cars');
SA.StageCars = (() => {
  const data = SA.STAGE_CARS;
  // 每关只有一条最终记录；手工作者字段与原始关卡字段已在迁移时合并。
  const keyOf = (chapter, stage) => `${chapter}:${stage}`;
  // 历史布局的关卡索引换算是纯规则，候选库在不加载玩家存档的后台页也要使用。
  function migrateStageIndex(chapter, stage, layout) {
    const from = layout || 1;
    if (from < 2 && chapter === 0 && stage === 1) stage = 2;
    if (from < 3 && chapter >= 3 && chapter <= 5 && stage === 2) stage = 3;
    return stage;
  }
  // 前十五台来自作者工作台。后续固定构筑单独登记，工作台以后保存的新车仍然优先。
  const fixed = SA.BOSS_CARS || {};
  const targetKeys = () => [...new Set([...(data.targets || []), ...Object.keys(fixed)])];
  function get(chapter, stage) {
    const key = keyOf(chapter, stage);
    let record = data.records?.[key] || fixed[key] || null;
    // 新构筑只替换本次确认的旧版本副本，保留作者原稿及其奖励。工作台再次保存后产生新时间戳，优先使用作者新车。
    const fitting = SA.BOSS_FITTINGS?.[key], baseline = SA.BOSS_FITTING_BASELINES?.[key];
    if (record && fitting && (baseline === null ? !data.records?.[key] : record.updatedAt === baseline)) {
      const { code, analysis, ...preserved } = record;
      record = { ...preserved, cells: fitting };
    }
    // 走锭机的双足原稿属于作者。只在读到封存构筑时替换运行副本，工作台以后保存的新车自然优先。
    const cells = SA.CAMPAIGN[chapter]?.stages?.[stage]?.challenge?.replacementCells;
    if (!cells || !record?.cells?.some(([, , , id, , , attrs]) => SA.isParkedPart({ id, ...attrs }))) return record;
    const { code, analysis, ...active } = record;
    return { ...active, cells, unlock: { ...record.unlock, mods: record.unlock.mods.filter(id => !SA.isParkedPart(id)) } };
  }
  const isLocked = (chapter, stage) => !!get(chapter, stage)?.locked;
  // 规则指纹只来自后台版本，不把用户的手工数据算进去。
  const ruleFingerprint = () => String(SA.RULES_VERSION || SA.BUILD_SYS || 'rules-unknown');
  // 关卡整车倍率只保存四项独立规则；缺省为原始数值，非法倍率拒绝进入战斗或落盘。
  function statMultipliers(value = {}) {
    value = value ?? {};
    const out = {};
    for (const key of ['hp', 'damage', 'speed', 'brake']) {
      const n = value[key] === undefined ? 1 : Number(value[key]);
      if (!Number.isFinite(n) || n < 0.0001 || n > 100) throw new Error('关卡整车增减范围为 -99.99%～+9900%：' + key);
      out[key] = n;
    }
    return out;
  }
  function cellsOf(vehicle) {
    const cells = [];
    // 与工作台完整种子保持同一语义：普通车仍输出六项，外观／唯一身份和专项改造保留第七项。
    // 草稿、makeRecord 和用户手动保存共用此出口，避免保存后丢失身份或改造等级。
    SA.V.each(vehicle, (cell, row, col, layer) => {
      const item = [layer === 'side' ? 1 : 0, row, col, cell.id, cell.mt || 1, cell.lv || 0];
      if (cell.look || cell.unique || cell.refit) item.push({ look: cell.look, unique: cell.unique,
        ...(cell.refit ? { refit: cell.refit } : {}) });
      cells.push(item);
    });
    return cells;
  }
  function readVehicle(record, name) {
    if (!record) return null;
    if (Array.isArray(record.cells) && typeof SA.V?.fromCells === 'function') return SA.V.fromCells(name || record.name || '手工关卡车', record.cells);
    if (record.code && typeof SA.V?.decode === 'function') {
      const decoded = SA.V.decode(record.code);
      if (decoded && name) decoded.name = name;
      return decoded;
    }
    return null;
  }
  // 只整理对手的出场副本。通用读车已处理底盘尺寸和履带、四足互斥，玩家蓝图与工作台原稿保留原样。
  function opponent(record, name) {
    const v = readVehicle(record, name);
    const legs = [];
    if (v) SA.V.each(v, cell => { if (SA.MODULES[cell.id].layer === 'chassis') legs.push(cell); });
    if (legs.length < 2) return { vehicle: v };
    // 沿用车上已有的最高档材料，避免统一后承重不足。同档优先保留专属腿，再按车身顺序取第一节。
    const model = legs.sort((a, b) => (b.mt || 1) - (a.mt || 1) || Number(!!b.look) - Number(!!a.look))[0];
    const mixed = legs.filter(c => (c.mt || 1) !== (model.mt || 1) || c.look !== model.look || c.unique !== model.unique);
    if (!mixed.length) return { vehicle: v };
    for (const cell of mixed) {
      cell.mt = model.mt;
      cell.look = model.look;
      cell.unique = model.unique;
      SA.fixIdentity(cell);
      cell.hp = SA.V.maxHp(cell);
    }
    // 关卡模拟还会按清单重建车辆。旧分享码和旧评分只对应原稿，不能带进统一后的出场记录。
    return { vehicle: v, cells: cellsOf(v), code: SA.V.encode(v), analysis: undefined };
  }
  const vehicle = (record, name) => opponent(record, name).vehicle;
  function merge(base, chapter, stage) {
    const record = get(chapter, stage);
    if (!record) throw new Error('缺少关卡配置：' + keyOf(chapter, stage));
    if (typeof record.rewardMoney !== 'boolean' || typeof record.victoryRepairFree !== 'boolean')
      throw new Error('关卡结算配置不完整：' + keyOf(chapter, stage));
    // 每次刷新从原始关卡车合并，避免将上一次生成的奖励写回作者记录。
    const out = { ...record, stageRef: keyOf(chapter, stage) };
    // 只合并带挑战编排的正式关卡；工作台原车保留独立铭牌、数值和难度标记。
    const challenge = base.challenge;
    if (challenge) {
      const { name, blurb, gift, extras = [], feat = [] } = challenge;
      // 关卡车另设的奖励可以增加数量或追加其他物品，清空原车奖励也不能删掉首胜保底。
      // 仅初代原车把原战役保底又记了一次。作者后来明确指定同款水罐时仍要发放。
      const original = record.rewardItems?.[0];
      const movedTank = chapter === 0 && stage === 0 && gift.id === 'cannon_s'
        && (record.rewardUpdatedAt || record.updatedAt) === '2026-10-02T06:11:36.419Z' && record.rewardItems?.length === 1
        && original.id === 'tank_s' && original.count === 1 && original.mt === 1 && !original.key;
      const items = movedTank ? [] : record.rewardItems || [];
      const count = Math.max(gift.count, ...items.filter(item => item.id === gift.id).map(item => item.count));
      const rewardItems = [{ ...gift, count }, ...extras, ...items.filter(item =>
        item.id !== gift.id && !extras.some(extra => extra.id === item.id))];
      Object.assign(out, { challenge, name, blurb, rewardItems });
      // 难度调整只影响正式挑战。与作者逐车设定相乘，每次都从原记录开始，反复预览不会叠加。
      if (challenge.balance) {
        out.statMultipliers = statMultipliers(record.statMultipliers);
        for (const [key, scale] of Object.entries(challenge.balance)) out.statMultipliers[key] *= scale;
      }
      const unlock = record.unlock || {};
      const mods = (unlock.mods || []).filter(id => !movedTank || id !== 'tank_s');
      out.unlock = { ...unlock, mods: [...new Set([...mods, ...rewardItems.filter(item => !item.key).map(item => item.id)])],
        feat: [...new Set([...(unlock.feat || []), ...feat])] };
      // 老提示会承诺未实际发放的物品，战后直接使用本场赠品与解锁清单。
      delete out.unlock.note;
    }
    if (record.cells || record.code) for (const field of ['rows', 'sides', 'elite', 'subs']) delete out[field];
    if (record.cells || record.code) Object.assign(out, opponent(record, record.vehicleName || record.name || out.name));
    out.source = record.source || (record.cells || record.code ? 'manual' : 'original');
    out.locked = record.locked !== false;
    out.stageCar = out.source === 'manual' ? record : null;
    return out;
  }
  function applyToCampaign() {
    if (!Array.isArray(SA.CAMPAIGN)) return;
    for (const key of targetKeys()) {
      const [chapter, stage] = key.split(':').map(Number);
      const ref = SA.CAMPAIGN[chapter]?.stages?.[stage];
      if (!ref || ref.stageRef !== key) throw new Error('关卡引用与配置不匹配：' + key);
      SA.CAMPAIGN[chapter].stages[stage] = merge(ref, chapter, stage);
    }
    SA.PROLOGUE_PLATE_STAGE = { ...SA.CAMPAIGN[0].stages[1] };
  }
  function makeRecord(chapter, stage, base, vehicleValue, meta = {}) {
    const stats = SA.V.stats(vehicleValue);
    // 保存改车时沿用该关未编辑的规则和规格，同时移除旧 ASCII 车体。
    const { rows, sides, elite, subs, vehicle: oldVehicle, stageCar, ...preserved } = get(chapter, stage) || {};
    // 单独保存车辆时沿用作者原始资料，避免编排层的名称和保底奖励回写到手工记录。
    if (base.challenge) base = preserved;
    const updatedAt = new Date().toISOString();
    // 首关旧记录的水罐与当时的战役保底重叠。只改车体时保留奖励版本，由作者保存奖励时再更新。
    if (chapter === 0 && stage === 0)
      preserved.rewardUpdatedAt = meta.rewardItems === undefined ? preserved.rewardUpdatedAt || preserved.updatedAt : updatedAt;
    return {
      ...preserved,
      version: 1, id: keyOf(chapter, stage), cells: cellsOf(vehicleValue), code: SA.V.encode(vehicleValue),
      statMultipliers: statMultipliers(meta.statMultipliers ?? base.statMultipliers),
      style: meta.style ?? base.style ?? 'wander', aim: Number.isFinite(+meta.aim) ? +meta.aim : (base.aim ?? 0.8), terrain: meta.terrain || base.terrain || 'flat', boss: meta.boss === undefined ? !!base.boss : !!meta.boss,
      prize: Number.isFinite(+meta.prize) ? +meta.prize : (base.prize || 0), unlock: meta.unlock === undefined ? (base.unlock || null) : meta.unlock, uniqueLoot: meta.uniqueLoot === undefined ? (base.uniqueLoot || []) : meta.uniqueLoot,
      rewardItems: meta.rewardItems === undefined ? (base.rewardItems || []) : meta.rewardItems,
      rewardMoney: meta.rewardMoney === undefined ? base.rewardMoney : !!meta.rewardMoney,
      victoryRepairFree: meta.victoryRepairFree === undefined ? base.victoryRepairFree : !!meta.victoryRepairFree,
      repairFree: meta.repairFree === undefined ? base.repairFree === true : !!meta.repairFree,
      name: meta.name || base.name || vehicleValue.name, pilot: meta.pilot || base.pilot || '', blurb: meta.blurb ?? base.blurb ?? '', weakness: meta.weakness ?? base.weakness ?? '',
      source: 'manual', locked: meta.locked !== false, updatedAt, rules: ruleFingerprint(),
      analysis: { rating: stats.rating, value: stats.value, weight: stats.weight, drive: stats.drive, water: stats.water, overheat: stats.overheat, dps: stats.dps, hp: stats.hp },
    };
  }
  function validate(record, chapter, stage, vehicleValue) {
    const out = { ok: false, warnings: [], errors: [], stats: null };
    if (!vehicleValue) { out.errors.push('没有可分析的载具'); return out; }
    const stats = SA.V.stats(vehicleValue, { ignoreHullMin: true }); out.stats = stats;
    if (!stats.canDeploy) out.errors.push(...(stats.problems || ['载具不能出战']));
    if (!record || !Array.isArray(record.cells) || !record.cells.length) out.errors.push('没有模块清单');
    const allowed = new Set(SA.CAMP_START?.mods || []), base = SA.CAMPAIGN?.[chapter]?.stages?.[stage];
    if (SA.STARTER && SA.V?.fromAscii) {
      const starter = SA.V.fromAscii('开局车', SA.STARTER.rows, SA.STARTER.sides || [], 1, [], SA.STARTER.subs || []);
      SA.V.each(starter, cell => allowed.add(cell.id));
    }
    // 开局车的 ASCII 车体用 K 表示驾驶舱，正式模块清单使用 cockpit；两者都属于开局可用部件。
    allowed.add('cockpit');
    for (let ci = 0; ci <= chapter; ci++) {
      const ch = SA.CAMPAIGN[ci], stop = ci === chapter ? stage : ch.stages.length;
      for (let si = 0; si < stop; si++) for (const id of ch.stages[si]?.unlock?.mods || []) allowed.add(id);
      if (ci < chapter) for (const id of ch.unlock?.mods || []) allowed.add(id);
    }
    for (const id of record?.unlock?.mods || []) allowed.add(id);
    for (const loot of record?.uniqueLoot || []) if (loot?.id) allowed.add(loot.id);
    if (base?.spec?.reward) allowed.add(base.spec.reward);
    for (const row of base?.subs || []) if (row?.[2]) allowed.add(row[2]);
    for (const cell of record?.cells || []) if (cell && SA.MODULES[cell[3]] && !allowed.has(cell[3]) && !record.boss) out.warnings.push(`使用了该关尚未解锁的模块：${cell[3]}`);
    out.ok = out.errors.length === 0;
    return out;
  }
  applyToCampaign();
  return { data, keyOf, migrateStageIndex, targetKeys, get, isLocked, merge, applyToCampaign, vehicle, cellsOf, makeRecord, validate, ruleFingerprint, statMultipliers };
})();
