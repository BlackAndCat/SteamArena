// 模块数值、外观和材料的唯一内容源是 config/modules.json；本文件只保留运行规则。
// legPart / legSlot：真双足腿件种类与挂位；knight：骑士主属性类别。
// cell.refit：独立骑士／腿部承重改造等级（0～UP_MAX），与耐久改装 lv 分开；改造不增加重量。
// BIPED_CLASSES：轻重腿速度、承重、闪避、跳高与下蹲倍率，均为机制数据。
// 抛射武器的 spread / spreadMin 分别是散布角度上、下限（度）；测距仪会同比缩放两端。
// tetherStrength：鱼叉可承受的向外拉扯富余动力（kW），随材料倍率提高；不以车重直接计算断裂。
// WATER_FLOW：湿冷额定流量倍率，限于 0～3；WATER_HEAT_PER_L：每升热水排出的基准热量（kJ/L）。
// WATER_SOFT_LIMIT：湿冷效率开始衰减的温度（°C）；120 °C 过热线不变，高温仍能缓慢水冷。
window.SA = window.SA || {};
const moduleConfig = SA.Config.get('modules');
SA.K = moduleConfig.K;
SA.MODULES = moduleConfig.MODULES;
SA.MODULE_ORDER = moduleConfig.MODULE_ORDER;
SA.LEG_VARIANTS = moduleConfig.LEG_VARIANTS;
// 履带专属分支构型（唯一内容源在 config/modules.json 的 TRACK_VARIANTS，此处保留回退基线）。
SA.TRACK_VARIANTS = Array.isArray(moduleConfig.TRACK_VARIANTS) && moduleConfig.TRACK_VARIANTS.length
  ? moduleConfig.TRACK_VARIANTS
  : [
    {
      key: 'track:skirmish', id: 'track', look: 'skirmish', mt: 1,
      name: '轻骑快链·突击轮', nameEn: 'Assault Wheels',
      desc: '受不了传统履带像蜗牛一样蠕动的赛场急性子，索性把履带板拆了个精光，换上几排夸张的大号装甲车轮和斜插在车侧的黄铜减震簧。跑起来快得连骏马都追不上。与此同时也催生出战车竞赛的新鲜玩法。\n“只要没人追得上我，我就不需要装甲。”——某位狂傲的轻骑车手。',
      descEn: 'Oversized armored assault wheels with angled brass shocks; blazing speed & evasion at the cost of fragile chassis & heavier ram recoil.',
      bonuses: { speedMul: 0.22, accelMul: 0.20, evadeAdd: 0.08, chassisHp: -0.15, ramResist: -0.15, coalUse: -0.10, waterUse: -0.05 },
    },
    {
      key: 'track:gunplatform', id: 'track', look: 'gunplatform', mt: 1,
      name: '炮台驻锄', nameEn: 'Artillery Spades',
      desc: '据说是从要塞炮兵手里借来的思路——在履带前后硬生生焊上两副夸张的液压三齿大犁爪。开火时铁爪刨进场地，哪怕满膛重炮齐射，车体也能稳如泰山；代价是拖着这身铁耙赶路实在费劲，挪两步就像在替主办方免费翻地。\n场地管理员至今仍在联名抗议这项改装。\n偶尔来观战的农场主对此很感兴趣。',
      descEn: 'Standard tracks braced by oversized hydraulic spades; ultra-steady cannon platform with slower mobility.',
      bonuses: { spreadCut: 0.20, recoilCut: 0.22, swayCut: 0.25, directDmg: 0.08, indirectDmg: 0.08, speedMul: -0.18, accelMul: -0.20, coalUse: 0.20, waterUse: 0.15 },
    },
    {
      key: 'track:screw', id: 'track', look: 'screw', mt: 1,
      name: '阿基米德螺旋筒', nameEn: 'Archimedes Screw Drive',
      desc: '一位痴迷古希腊几何学的机械师把两根巨大的螺旋推进钻筒装在了车底，本意是用来征服沼泽和冰原。在泥泞烂地里它确实如鱼得水、稳如磐石，可一开上坚硬的竞技场石板，两根大铁麻花便开始发出锯木头般的颤抖，连带着瞄准镜里的十字线也跟着微微发麻。',
      descEn: 'Giant helical screw pontoons; 100% mud traction and heavy stability, slower on flat ground with slight aim vibration.',
      bonuses: { mudSpeed: 1.0, swayCut: 0.22, ramResist: 0.22, speedMul: -0.12, aimRate: -0.10, coalUse: 0.35, waterUse: 0.20 },
    },
    {
      key: 'track:rhomboid', id: 'track', look: 'rhomboid', mt: 1,
      name: '菱形越壕巨履', nameEn: 'Rhomboid Trench Treads',
      desc: '原为陆军跨越铁丝网与战壕研制的怪异菱形大履带，整圈粗重铁链把底盘从头到脚裹得水泄不通。高高翘起的前斜面极擅长把迎面飞来的炮弹弹向半空，厚实得令人绝望，只是全车沉得像一座移动煤仓，煤水消耗量惊人。\n军方在测试报告里写下的唯一评语是：“很耐打，如果它能赶在战争结束前开到前线的话。”',
      descEn: 'Tall full-wrap rhomboid treads; heavy chassis HP, armor and ricochet at the cost of lower speed and acceleration.',
      bonuses: { chassisHp: 0.28, armorMul: 0.12, ricochet: 0.10, speedMul: -0.14, accelMul: -0.16, coalUse: 0.80, waterUse: 0.45 },
    },
    {
      key: 'track:roller', id: 'track', look: 'roller', mt: 1, minCount: 2,
      name: '蒸汽压路巨滚', nameEn: 'Colossus Steamroller',
      desc: '市政厅用来压平碎石大道的蒸汽压路机，被某个头脑发热的铁匠拆下前滚筒、刻上硬朗铁齿后直接焊上了战车车头。这尊巨轮滚过去时地动山摇，没人想拿自己的车架去试探它的分量；至于车上的火炮？没有必要存在啦！\n“打偏了没关系，反正待会儿都要从它身上压过去。”',
      descEn: 'Requires 2+ tracks: front track becomes a 3-cell-tall toothed gear roller wheel (reserving space directly above it); brutal ram power, poorer accuracy.',
      bonuses: { ramDmg: 0.45, ramResist: 0.40, chassisHp: 0.35, armorAdd: 8, spreadCut: -0.22, moveSpreadCut: -0.25, speedMul: -0.10, coalUse: 1.00, waterUse: 0.55 },
    },
  ];
// 以太合金（6 阶）为最高材质等级，不再设以太+1/+2 进阶档。
SA.MATS = [...moduleConfig.MATS];
SA.MAT_MAX = SA.MATS.length - 1;
SA.INGOTS = moduleConfig.INGOTS;
// AI 性格的唯一目录：等级按当前四构筑固定种子换边胜率分层，后续扩充样本须复核；training 不参与正式生成。
// 目录只描述行为，不给枪法、血量或伤害附加数值。
SA.AI_STYLES = Object.freeze([
  ['rookie', '教学新手', '间歇开火并慌乱驾驶', 1, true],
  ['clumsy', '武器生疏', '粗略选靶并错过开火窗口', 1, true],
  ['misjudge', '距离失准', '误判距离后再间歇修正', 1, true],
  ['hesitant', '迟疑不决', '观察后才接近和开火', 1, true],
  ['wander', '游走', '在交战距离内游走', 3],
  ['turtle', '驻守', '守住出发位置并微调射界', 3], ['rush', '猪突猛进', '逼近并顶压对手', 2],
  ['kite', '距离大师', '依据有效射程拉扯', 3], ['evade', '规避', '看见来弹后短时机动', 2],
  ['counter', '反击', '观察发射后利用空当', 2], ['burst', '爆发赌徒', '蓄势齐射后冷却', 1],
  ['sniper', '卸械狙击', '持续瞄准高威胁武器', 3], ['assassin', '斩首狙击', '优先瞄准驾驶舱', 3],
  ['disruptor', '动力猎手', '先毁供能再转攻要害', 3], ['veteran', '稳健老将', '根据超时局势调整风险', 3],
].map(([id, name, description, tier, training = false]) => Object.freeze({ id, name, description, tier, training })));
SA.normalizeAiStyle = style => SA.AI_STYLES.some(item => item.id === style) ? style : 'wander';
// 恢复默认仅供作者明确操作；正常游戏始终读取 MODULES 的当前值。
SA.MODULE_DEFAULTS = moduleConfig.factory.MODULES;
// 描述模板的数字从同一份 K 配置读取，避免调参后文案与规则脱节。
function applyStoreReleaseDescriptions(table) {
  for (const id of ['pressure_tank', 'boss_core']) {
    const module = table[id];
    if (!module || typeof module.desc !== 'string') continue;
    const base = module.desc;
    Object.defineProperty(module, 'desc', {
      enumerable: true,
      configurable: true,
      get() {
        const release = SA.K?.BATTLE?.STORE_RELEASE_PER_SEC || 0;
        const power = SA.Phys?.fmtPower ? SA.Phys.fmtPower(release) : `${release}`;
        return `${base}\n${SA.I18N?.lang === 'en' ? `Supplies up to ${power} when power runs short.` : `动力不足时最多补充 ${power}。`}`;
      },
    });
  }
}
applyStoreReleaseDescriptions(SA.MODULES);
function applyDescTemplates(table) {
  for (const module of Object.values(table)) {
    if (!module.descTemplate || module.desc !== undefined) continue;
    const template = module.descTemplate;
    delete module.descTemplate;
    Object.defineProperty(module, 'desc', { enumerable: true, configurable: true, get() {
      return template.replace(/\{([A-Z][A-Z0-9_.]*)\}/g, (_, path) => {
        const value = path.split('.').reduce((part, key) => part?.[key], SA.K);
        // 释放上限在规则里仍为 kW，动态说明与性能单共用马力换算。
        if (path === 'BATTLE.STORE_RELEASE_PER_SEC') return SA.Phys.fmtPower(value);
        return value === undefined ? '' : String(value);
      });
    } });
  }
}
applyDescTemplates(SA.MODULES);
applyDescTemplates(SA.MODULE_DEFAULTS);

SA.repairRate = (id) => (SA.MODULES[id].repairRate || 0.05) * 0.7;


// 水炮没有直接伤害，仍需驾驶员、射界、瞄准、装填和选组。布雷器则由倒车机构联动。
SA.isGun = id => !!SA.MODULES[id]?.dmg || SA.MODULES[id]?.proj === 'water';
SA.isWeapon = id => SA.isGun(id) || !!(SA.MODULES[id]?.knight && SA.MODULES[id]?.punch);
// 占格：w×h 个子格（默认 2×2）
SA.fp = (id) => { const m = SA.MODULES[id]; return m ? { w: m.w || 2, h: m.h || 2 } : { w: 2, h: 2 }; };
SA.isCockpit = (id) => !!SA.MODULES[id]?.cockpit;
SA.driversOf = (id) => SA.MODULES[id]?.drivers || 0;
// 已取消的模块 → 替代品（旧存档、旧分享码、旧蓝图读进来时换掉）
SA.RETIRED = { copilot: 'cockpit' };
SA.liveId = (id) => SA.RETIRED[id] || id;
SA.minMt = (id) => SA.MODULES[id]?.minMt || 1;
SA.maxMt = (id) => SA.MODULES[id]?.maxMt || SA.MAT_MAX;
// 指定材料的旧件、敌车和库存统一到对应喷射武器；无材料的蓝图仍按原 id 创建最低合法档。
SA.materialId = (id, mt) => id === 'flamer' && mt < 4 ? 'steamjet' : id === 'steamjet' && mt > 3 ? 'flamer' : id;
// 模块重量（kg）：基础重量（按面积折算）+ 自身重量 + 改装加重
SA.weightOf = (cell) => { const f = SA.fp(cell.id); return SA.K.WEIGHT_BASE * f.w * f.h / 4 + (SA.MODULES[cell.id].kg || 0) + (cell.lv || 0) * SA.K.UP_KG; };
// 选件和主条按吨保留至多两位，承重、碰撞和存档仍使用原始千克值。
SA.tons = (kg, digits = 2) => SA.Config.text('unit_tonnes', +(kg / 1000).toFixed(digits));
// 小额余量用公斤，避免轻微超重显示成零吨。
SA.loadMass = kg => Math.abs(kg) < 1000 ? SA.Config.text('unit_kilograms', +kg.toFixed(2)) : SA.tons(kg);
SA.kmh = (pxs) => `${(pxs * SA.K.KMH).toFixed(1)} km/h`;
// 动力与牵引的统一量纲：锅炉标称轴功率 kW，显示为公制马力 PS；1 L 冷却储水约为 1 kg。
SA.Phys = {
  PS_KW: 0.73549875, LATENT_KJ_L: 2257,
  PX_M: 1.5 / 48, GRAVITY: 9.81, ROLL: 0.025, TRANSMISSION: 0.8,
  kwToPs: kw => kw / 0.73549875,
  // 目标速度下预留 0.7 m/s² 起步牵引力；实战每帧再按 P=Fv 限制。
  driveKw: (kg, pxs) => kg * (0.7 + 9.81 * 0.025) * Math.max(0, pxs) * (1.5 / 48) / 0.8 / 1000,
  // 轻载时减速较少，满载时保留六成车速；锅炉的富余动力不能抵消承重造成的速度代价。
  loadSpeedFactor: (kg, load) => load > 0 ? 1 - 0.4 * Math.min(1, Math.max(0, kg / load)) ** 2 : 1,
  heatCapacity: kg => 8 * 4.18 + Math.max(0, kg) * 0.02 * 0.5, // 8 L 循环水及参与换热的 2% 金属（0.5 kJ/kg/K）
  heatMax: kg => (120 - 20) * SA.Phys.heatCapacity(kg),
  temp: (heat, cap) => 20 + heat / Math.max(1, cap),
  fmtPower: kw => SA.Config.text('unit_horsepower', +SA.Phys.kwToPs(kw).toFixed(1)),
  // 蓄压罐储存的是机械能，一匹持续一秒对应 0.73549875 kJ。
  fmtStore: kj => SA.Config.text('unit_stored_power', +SA.Phys.kwToPs(kj).toFixed(1)),
  fmtWater: l => `${l.toFixed(1)} L`,
  // 展示时每 50 kJ 折成一点。产热与冷却按同一比例换算，每发和每秒的小量保留两位。
  heatPoints: kj => kj / 50,
  fmtHeat: kj => SA.Config.text('unit_heat', +SA.Phys.heatPoints(kj).toFixed(2)),
  fmtHeatRate: kw => SA.Config.text('unit_heat_rate', +SA.Phys.heatPoints(kw).toFixed(2)),
  fmtTemp: c => `${c.toFixed(0)} °C`,
  // 温控阀供水功率（kW）：默认 60 °C 开始、90 °C 全开；低温巡航交给干冷，流量倍率封顶 3。
  waterCoolingPower: (cool, heat, cap, flow = SA.K.WATER_FLOW, softLimit = SA.K.WATER_SOFT_LIMIT, coolFull = SA.K.COOL_FULL) => cool * Math.max(0, Math.min(3, flow))
    * Math.max(0, Math.min(1, (SA.Phys.temp(heat, cap) - (softLimit - coolFull)) / coolFull)),
  // 高温时热水排出效率连续下降：90 °C 以下为 1，120 °C 为 1/4；更高温仍为正值。
  waterCoolingEfficiency: (heat, cap, softLimit = SA.K.WATER_SOFT_LIMIT) => 1 / (1 + 3 * Math.max(0, SA.Phys.temp(heat, cap) - softLimit)
    / (120 - softLimit)),
  // 储水只参与热水排出散热；锅炉轴功率及其产热不受储水量限制。
  // 热输入、干冷、湿冷按同一顺序用于实战和预测；水量与移热量使用同一实际流量，避免空耗或负数。
  thermalStep: (heat, water, dt, p) => {
    const shaftKw = p.shaftKw;
    heat = Math.max(0, heat + (p.heatKw * (p.shaftKw ? shaftKw / p.shaftKw : 0) + p.weaponKw + (shaftKw ? SA.K.IDLE_HEAT : 0)) * dt);
    const passive = Math.min(heat, (SA.K.DISSIPATE + p.dryCool) * Math.max(0, (SA.Phys.temp(heat, p.capacity) - 20) / 30) * dt);
    heat -= passive;
    // 捕获的预测输入自带三项热参数快照；实战未传快照时读取当前配置。
    const waterHeatPerL = p.waterHeatPerL ?? SA.K.WATER_HEAT_PER_L;
    const heatPerL = waterHeatPerL / p.waterSave * SA.Phys.waterCoolingEfficiency(heat, p.capacity, p.waterSoftLimit);
    const usedWater = Math.min(water, SA.Phys.waterCoolingPower(p.cool, heat, p.capacity, p.waterFlow, p.waterSoftLimit, p.coolFull) * dt
      / waterHeatPerL * p.waterSave, heat / heatPerL);
    const cooled = usedWater * heatPerL;
    heat -= cooled; water -= usedWater;
    return { heat: Math.max(0, heat), water: Math.max(0, water), shaftKw, cooled, passive };
  },
};
// 撞击伤害倍率：跟车重成正比（6 t 为 ×1），0.5 ~ 3 倍
SA.ramMul = (kg) => Math.max(0.5, Math.min(3, kg / 6000));
// 武器不再提供炮盾改装。旧车已有的强化等级仍计入耐久和重量。
SA.upName = (id) => SA.isWeapon(id) ? '' : SA.Config.text(SA.MODULES[id].layer === 'chassis' ? 'editor_refit_skirt' : SA.MODULES[id].layer === 'ram' ? 'editor_refit_ram' : 'editor_refit_armor');
SA.upHp = (id) => (SA.isWeapon(id) ? 0.3 : 0.25);   // 每级耐久 +%
SA.upCost = (id, lv) => Math.round(SA.MODULES[id].price * SA.K.UP_COST * lv);
// 专项改造：基础骑士件恒为双足专属，通用动力／冷却件完成骑士改造后才限制底盘。
SA.refitKind = (id) => {
  const m = SA.MODULES[id];
  if (!m) return '';
  if (id === 'biped') return 'load';
  return m.knight || id === 'mech_helm' || ['supply', 'water', 'cool', 'dryCool'].some(k => m[k] > 0) ? 'knight' : '';
};
SA.refitLevel = (cell) => SA.refitKind(cell?.id) && Number.isFinite(cell.refit)
  ? Math.max(0, Math.min(SA.K.UP_MAX, Math.floor(cell.refit))) : 0;
// 重装甲的三种取舍改造只保留在实体字段上，旧的侧挂装甲仍按原模块兼容。
SA.armorTrait = (cell) => {
  if (!cell) return '';
  if (cell.id === 'slope_armor') return 'slope';
  if (cell.id === 'buffer_armor') return 'buffer';
  if (cell.id !== 'armor_heavy') return '';
  return ['slope', 'buffer', 'insulation'].includes(cell.armorTrait) ? cell.armorTrait : '';
};
SA.armorTraitInfo = (cell) => {
  const trait = SA.armorTrait(cell), traits = SA.MODULES.armor_heavy?.armorTraits || {};
  return trait ? { id: trait, ...(traits[trait] || {}) } : null;
};
SA.isBipedOnly = (cell) => !!(SA.MODULES[cell?.id]?.knight || cell?.id === 'mech_helm'
  || (SA.refitKind(cell?.id) === 'knight' && SA.refitLevel(cell) > 0));
// 封存保留原编号和外观，旧车仍可解码。普通锅炉、水箱和冷却件只封存做过骑士改造的实例。
SA.isParkedPart = (part) => {
  const cell = typeof part === 'string' ? { id: part } : part;
  return cell?.id === 'biped' || !!SA.MODULES[cell?.id]?.legPart || SA.isBipedOnly(cell);
};
SA.refitSpeed = (cell) => cell?.id === 'biped' ? 1 - SA.refitLevel(cell) * 0.05 : 1;
// 同一说明用于改装按钮和确认框，百分比为相对未改造实例的累计加成。
SA.refitInfo = (cell, level = SA.refitLevel(cell)) => {
  const kind = SA.refitKind(cell.id), m = SA.MODULES[cell.id];
  level = Math.max(0, Math.min(SA.K.UP_MAX, Math.floor(level)));
  const attrs = m.knight === 'shield' || cell.id === 'mech_helm' ? ['耐久']
    : m.knight === 'melee' ? ['近战伤害'] : m.knight ? ['远程伤害']
    : [['supply', '动力'], ['water', '储水'], ['cool', '湿冷'], ['dryCool', '干冷']].filter(([k]) => m[k] > 0).map(([, name]) => name);
  return { kind, level, name: kind === 'load' ? '承重改造' : '骑士改造', cost: SA.upCost(cell.id, level),
    text: kind === 'load' ? `承重 +${level * 20}%，速度 -${level * 5}%；双足专属`
      : `${attrs.join('、')} +${level * 15}%；改造后双足专属` };
};
// 当前有效湿冷功率（kW）：cool 是模块额定值，实际值包含流量倍率、温差开启和高温衰减；不含库存限制。
SA.coolRate = (cool, heat, cap = 50) => SA.Phys.waterCoolingPower(cool, heat, cap) * SA.Phys.waterCoolingEfficiency(heat, cap);
SA.isRam = (id) => SA.MODULES[id]?.layer === 'ram';

// 唯一腿部外观：材料取造型原档，每种独立缴获一次。半人马同材料的速度、动力、重量均与普通四足一致。
// chapter 为战役数组序号（0=序章）。双足变体只供旧档、蓝图和实验室识别。

// 只有模块自身声明 unique 才封禁整类购买。普通观察镜 / 重装甲的支线奖励仅给那一件实例标身份。
SA.uniqueByKey = (key) => {
  const m = SA.MODULES[key];
  if (m && m.unique) return { id: key, key, mt: 5, once: true, source: 'salvage', ...(m.unique === true ? {} : m.unique) };
  return SA.CHALLENGE_TROPHIES?.get(key) || SA.LEG_VARIANTS.find(x => x.key === key)
    || (SA.SIDE_ENCOUNTERS || []).map(x => x.reward).find(x => x && x.key === key && x.unique) || null;
};
SA.chassisVariantKey = (cell) => {
  if (!cell || typeof cell !== 'object') return null;
  if (cell.id === 'track') {
    if (typeof cell.chassisVariant === 'string' && cell.chassisVariant.startsWith('track:')) return cell.chassisVariant;
    if (typeof cell.look === 'string' && SA.TRACK_VARIANTS.some(v => v.look === cell.look)) return `track:${cell.look}`;
    return null;
  }
  if (cell.id === 'quad') {
    if (typeof cell.chassisVariant === 'string' && cell.chassisVariant.startsWith('quad:')) return cell.chassisVariant;
    if (typeof cell.look === 'string' && cell.look) return `quad:${cell.look}`;
    if (typeof cell.unique === 'string' && cell.unique.startsWith('quad:')) return cell.unique;
  }
  return null;
};
SA.chassisVariantInfo = (cellOrKey) => {
  const key = typeof cellOrKey === 'string' ? cellOrKey : SA.chassisVariantKey(cellOrKey);
  if (!key) return null;
  if (key.startsWith('track:')) return (SA.TRACK_VARIANTS || []).find(v => v.key === key) || null;
  return (SA.LEG_VARIANTS || []).find(v => v.key === key) || null;
};
SA.uniqueRule = (x) => {
  if (typeof x === 'string') return SA.MODULES[x]?.unique ? SA.uniqueByKey(x) : null;
  if (!x) return null;
  // 玩家通过底盘升级页自行改装的 chassisVariant 不强制视为不可升材的唯一锁定件。
  if (x.chassisVariant && !x.unique) return null;
  const rule = typeof x.unique === 'string' ? SA.uniqueByKey(x.unique)
    : x.look ? SA.LEG_VARIANTS.find(v => v.id === x.id && v.look === x.look) : SA.uniqueRule(x.id);
  return rule && rule.id === x.id ? rule : null;
};
SA.isUnique = (x) => !!SA.uniqueRule(x);
// 战利品配置归一：key 是领取账本的身份，id 始终是基础模块种类。
SA.rewardRule = (x) => {
  if (!x) return null;
  const registered = SA.uniqueByKey(x.key || (typeof x.unique === 'string' ? x.unique : x.id));
  return { ...registered, ...x, key: x.key || registered?.key || x.id, mt: x.mt || registered?.mt || 5, once: x.once !== false, source: x.source || 'salvage' };
};
// 校验外观与身份组合；履带只允许挂载 track:*，四足只允许挂载 quad:*，并同步 look 让车体渲染即时生效。
SA.fixIdentity = (cell) => {
  if (cell && (cell.id === 'quad' || cell.id === 'track') && cell.chassisVariant) {
    const v = SA.chassisVariantInfo(cell.chassisVariant);
    if (v && v.id === cell.id) {
      cell.look = v.look;
    } else {
      delete cell.chassisVariant;
    }
  }
  const rule = SA.uniqueRule(cell);
  if (rule) { cell.unique = rule.key; if (rule.look) cell.look = rule.look; else delete cell.look; }
  else {
    delete cell.unique;
    if (!(cell && (cell.id === 'quad' || cell.id === 'track') && cell.chassisVariant)) delete cell.look;
  }
  return rule;
};

// ---------- 材料：模块品质 = 材料 ----------
// 每次晋级开放下一档。第 5 档额外消耗乌兹钢锭，第 6、7 档各消耗一颗以太结晶。
// mul 同步放大耐久、伤害、动力、水、冷却、撞击、活塞、承重、护甲和鱼叉强度。零件干重不变，扩容后的满水载重增加。
// cost：从上一级升到这一级的费用 = 模块原价 × cost；tint / a / lite / dark：换色（'color' 混合保留原图明暗，再提亮 / 压暗）
// 持续伤害率和单发伤害同样随材料放大；产热和射速仍沿用模块原值。
const MAT_SCALED = ['hp', 'dmg', 'mineDamage', 'dmgPerSec', 'heatToEnemy', 'mistHeat', 'supply', 'water', 'cool', 'ram', 'punch', 'load', 'tetherStrength'];
// 高阶材质储水容器耐压扩容倍率（黄铜 ×1.00 → 熟铁 ×1.30 → 钢 ×1.65 → 镀镍 ×2.05 → 乌兹钢 ×2.50 → 以太合金 ×3.00）。
const WATER_MAT_MUL = [1, 1, 1.3, 1.65, 2.05, 2.5, 3.0];
const modCache = new Map();
// 某一格模块按材料放大后的定义：SA.mod(cell) 或 SA.mod(id, mt)
SA.mod = (x, mt) => {
  const id = typeof x === 'object' ? x.id : x;
  mt = Math.max(1, Math.min(SA.MAT_MAX, (typeof x === 'object' ? x.mt : mt) || 1));
  const key = `${id}@${mt}`;
  let m = modCache.get(key);
  if (!m) {
    const base = SA.MODULES[id], mul = SA.MATS[mt].mul;
    m = { ...base, mt };
    // 新手臂暂借原武器的只读角度；模块表不写视觉数据，视觉侧定稿字段优先。
    if (base.weaponBase) for (const key of ['elev', 'rest'])
      if (m[key] === undefined) m[key] = SA.MODULES[base.weaponBase][key];
    for (const k of MAT_SCALED) if (base[k]) {
      const kMul = (k === 'water' && base.cat === 'cooling') ? (WATER_MAT_MUL[mt] ?? mul) : mul;
      m[k] = k === 'hp' || k === 'load' ? Math.round(base[k] * kMul) : Math.round(base[k] * kMul * 10) / 10;
    }
    if (base.armor) {
      const armorMul = SA.MATS[mt].armorMul ?? mul;
      m.armor = Math.round(base.armor * armorMul * 10) / 10;
    }
    modCache.set(key, m);
  }
  // 唯一变体的明确承重按最终kg覆盖；克隆材料缓存，不能影响同档普通件或其它唯一腿。
  const unique = typeof x === 'object' ? SA.uniqueRule(x) : null;
  let out = unique?.load !== undefined ? { ...m, load: unique.load } : m;
  // 专属件按固定材料给出最终参数，敌车与首胜实物共用。不得改写同材普通件的缓存。
  if (unique?.tuning) out = { ...out, ...unique.tuning, name: unique.name, desc: unique.desc };
  const level = typeof x === 'object' ? SA.refitLevel(x) : 0;
  if (level) {
    out = { ...out };
    const keys = id === 'biped' ? ['load'] : out.knight === 'shield' || id === 'mech_helm' ? ['hp']
      : out.knight === 'melee' ? ['punch'] : out.knight ? ['dmg', 'dmgPerSec'] : ['supply', 'water', 'cool', 'dryCool'];
    for (const k of keys) if (out[k]) out[k] = Math.round(out[k] * (1 + level * (id === 'biped' ? 0.2 : 0.15)) * (k === 'hp' || k === 'load' ? 1 : 10)) / (k === 'hp' || k === 'load' ? 1 : 10);
  }
  return out;
};
// 车辆上下文只用于双足腿型和骑士主属性；库存、材料缓存保持纯模块属性。
SA.modForVehicle = (cell, v) => {
  const m = SA.mod(cell);
  // 普通模块不依赖底盘上下文，避免每次属性读取都扫描整车。
  if (cell.id !== 'biped' && !m.knight) return m;
  const biped = v && SA.V?.bipedOf(v);
  if (!biped) return m;
  if (cell.id === 'biped') {
    const unique = SA.uniqueRule(cell), kind = unique?.bipedClass || 'standard', rule = SA.K.BIPED_CLASSES[kind];
    // 已给唯一件指定最终承重时不再乘腿型倍率，其余轻／重腿继续原有规则。
    return { ...m, bipedClass: kind, speed: m.speed * rule.speed, load: unique?.load !== undefined ? m.load : Math.round(m.load * rule.load), evade: rule.evade };
  }
  if (!m.knight) return m;
  const out = { ...m }, mul = SA.K.BIPED_KNIGHT_MUL;
  for (const key of m.knight === 'shield' ? ['hp'] : m.knight === 'melee' ? ['punch'] : ['dmg', 'dmgPerSec'])
    if (m[key]) out[key] = Math.round(m[key] * mul * 10) / 10;
  return out;
};
SA.newCell = (id, mt = SA.minMt(SA.liveId(id))) => {
  id = SA.materialId(SA.liveId(id), mt); mt = Math.max(mt, SA.minMt(id));
  return mt > 1 ? { id, mt, hp: SA.mod(id, mt).hp } : { id, hp: SA.MODULES[id].hp };
};
// 旧数据修正：退役件替代、喷射器按原材料换种类，其余模块补最低材料；保留含改装的耐久比例。
SA.fixCell = (cell) => {
  if (!cell) return cell;
  const live = SA.liveId(cell.id);
  if (!SA.MODULES[live]) return null;
  // 不适用的字段删除；非法、负数和超上限等级在存档入口归一，缓存定义不受实例影响。
  const refit = SA.refitLevel(cell);
  const armorTrait = SA.armorTrait(cell);
  if (refit) cell.refit = refit; else delete cell.refit;
  const unique = SA.fixIdentity(cell);
  const id = SA.materialId(live, cell.mt || 1);
  if (!SA.MODULES[id]) return null;
  if (id === 'armor_heavy' && armorTrait) cell.armorTrait = armorTrait;
  else delete cell.armorTrait;
  // 专属唯一件保底为出厂材质（unique.mt），并允许自由向上升级至最高材质（SA.MAT_MAX）。
  const rawMt = Math.min(SA.MAT_MAX, cell.mt || 1);
  const minAllowed = unique ? Math.min(SA.MAT_MAX, unique.mt || 1) : SA.minMt(id);
  const mt = Math.min(SA.maxMt(id), Math.max(rawMt, minAllowed));
  if (id === cell.id && mt === (cell.mt || 1)) return cell;
  const before = cell.max || (SA.MODULES[cell.id] ? Math.round(SA.mod(cell).hp * (1 + SA.upHp(cell.id) * (cell.lv || 0))) : 0) || 1;
  const ratio = Math.max(0, Math.min(1, (Number(cell.hp) || before) / before));
  cell.id = id; if (mt > 1) cell.mt = mt;
  const after = Math.round(SA.mod(cell).hp * (1 + SA.upHp(cell.id) * (cell.lv || 0)));
  cell.hp = Math.round(after * ratio);
  if (cell.max != null) cell.max = after;
  if (cell.aux && !SA.isCockpit(id)) delete cell.aux;
  return cell;
};
// 库存键修正：同上（未知旧模块键返回 null 供上层忽略）
SA.fixKey = (k) => {
  const p = SA.parseKey(k), live = SA.liveId(p.id), id = SA.materialId(live, p.mt);
  if (!SA.MODULES[id]) return null;
  const clamped = Math.min(SA.maxMt(id), Math.max(p.mt, SA.minMt(id)));
  return SA.invKey(id, clamped);
};
// 买一个新模块：材料至少是它的最低材料，价格按那一级的总价值算
SA.buyMt = (id) => SA.minMt(id);
SA.buyPrice = (id) => {
  const base = SA.cellValue({ id, mt: SA.buyMt(id) });
  const disc = Math.min(0.4, Math.max(0, SA.S?.upgradeEffect?.('buyDiscount') || 0));
  return Math.max(1, Math.round(base * (1 - disc)));
};
SA.matOf = (cell) => SA.MATS[Math.max(1, Math.min(SA.MAT_MAX, (cell && cell.mt) || 1))];
SA.matUpCost = (id, toMt) => Math.round(SA.MODULES[id].price * SA.MATS[Math.max(1, Math.min(SA.MAT_MAX, toMt))].cost);
// 制造成本只含基价、逐档材料和改装件。维修按这部分的实际战损收费。
SA.buildCost = (cell) => {
  let v = SA.MODULES[cell.id].price;
  const top = Math.min(SA.MAT_MAX, cell.mt || 1);
  for (let t = 2; t <= top; t++) v += SA.matUpCost(cell.id, t);
  for (let k = 1; k <= (cell.lv || 0); k++) v += SA.upCost(cell.id, k);
  for (let k = 1; k <= SA.refitLevel(cell); k++) v += SA.upCost(cell.id, k);
  return v;
};
// 各型武器按用途和开放时机设置固定溢价。整件买卖、蓝图补购与估值只计一次，升材不再乘上溢价。
SA.cellValue = (cell) => SA.buildCost(cell) + (moduleConfig.weaponPremium[cell.id] || 0);
// 护甲：每发炮弹先减掉固定伤害（最少保留 25%）
SA.armorCut = (m, dmg) => (m.armor ? Math.max(dmg * 0.25, dmg - m.armor) : dmg);
// 库存键：黄铜直接用 id，其余是 id@材料
SA.invKey = (id, mt = 1) => (mt > 1 ? `${id}@${mt}` : id);
SA.parseKey = (k) => { const [id, t] = String(k).split('@'); return { id, mt: +t || 1 }; };

// ---------- 实体辅助模块效果 ----------
// 全车辅助效果只统计仍有耐久的实体；装弹机倍率按武器宿主由 vehicle.js 单独计算。
SA.auxEffect = (cells) => {
  const e = { aimSpeed: 0, aimShrink: 0, sway: 1, spread: 1 };
  for (const cell of cells) {
    if (!(cell.hp > 0)) continue;
    const m = SA.mod(cell);
    if (!m.spreadMul && !m.swayMul) continue;
    e.sway *= m.swayMul || 1;
    e.spread *= m.spreadMul || 1;
  }
  return e;
};

// 武器体量分类与装弹机兼容白名单：供车体摆放校验、车间低饱和灰字小标签与对比面板共用。
SA.WEAPON_SIZE = {
  cannon_s: 'small', mortar_s: 'small', mg_s: 'small', mg: 'small', mg_heavy: 'small', mg2: 'small',
  cannon_m: 'medium', cannon: 'medium', mortar: 'medium', scatter_gun: 'medium',
  harpoon: 'medium', flamer: 'medium', steamjet: 'medium', water_cannon: 'medium', mine_layer: 'medium',
  cannon_heavy: 'heavy', siege_cannon: 'heavy', cannon_giant: 'heavy', rocket_rack: 'heavy',
  side_cannon: 'side', knight_cannon: 'side', knight_gun: 'side',
  bucket: 'melee', spike: 'melee', piston: 'melee', boss_ram: 'melee',
  knight_fist: 'melee', knight_hammer: 'melee', knight_sword: 'melee',
};
SA.AUTOLOADER_HOSTS = new Set(['cannon_s', 'mortar_s', 'mg_s', 'mg', 'mg2', 'mg_heavy']);
SA.weaponSize = (id) => {
  if (!id) return null;
  if (SA.WEAPON_SIZE[id]) return SA.WEAPON_SIZE[id];
  const m = SA.MODULES?.[id];
  if (!m || !['firepower', 'ram'].includes(m.cat)) return null;
  if (m.cat === 'ram') return 'melee';
  if (m.layer === 'side') return 'side';
  const area = (m.w || 1) * (m.h || 1);
  return area >= 6 ? 'heavy' : area <= 2 && (m.kg || 0) <= 160 ? 'small' : 'medium';
};
SA.isAutoloaderHost = (id) => SA.AUTOLOADER_HOSTS.has(id);
SA.weaponSizeLabel = (id) => {
  const sz = SA.weaponSize(id);
  if (!sz) return '';
  const fallback = { small: '小型武器', medium: '中型武器', heavy: '重型武器', side: '侧挂武器', melee: '近战武器' };
  const key = 'weapon_size_' + sz;
  const txt = SA.Config?.text?.(key);
  return txt && txt !== key ? txt : (fallback[sz] || '');
};
