// 统一规则效果自动翻译引擎（游戏前端与后台文案工作台共用，零外部依赖）。
// 覆盖：1) 工坊技能树全部 perLv 数值字段；2) 19 种车体架构流派加成；3) 专属底盘变体与定制件属性。
window.SA = window.SA || {};

SA.RulesText = (() => {
  'use strict';

  const pct = v => `${Math.round(Math.abs(v) * 100)}%`;
  const signedPct = v => `${v >= 0 ? '+' : '-'}${Math.round(Math.abs(v) * 100)}%`;
  const signedInt = v => `${v >= 0 ? '+' : '-'}${Math.round(Math.abs(v))}`;
  const money = v => `£${Math.round(Math.abs(v))}`;
  const multX = v => `${v >= 0 ? '+' : '-'}${Math.abs(v).toFixed(2).replace(/\.?0+$/, '')}×`;

  // 全部 45 个技能树 perLv 字段的权威翻译表（中英文同步）
  const SKILL_FIELDS = {
    repairDiscount: { zh: v => `维修费 -${pct(v)}`, en: v => `Repair cost -${pct(v)}`, capZh: '总上限 -75%', capEn: 'cap -75%' },
    supplyDiscount: { zh: v => `煤水补给费 -${pct(v)}`, en: v => `Resupply cost -${pct(v)}`, capZh: '总上限 -75%', capEn: 'cap -75%' },
    matUpDiscount: { zh: v => `材质升级英镑费 -${pct(v)}`, en: v => `Material upgrade coin cost -${pct(v)}`, capZh: '上限 -50%', capEn: 'cap -50%' },
    buyDiscount: { zh: v => `商店购件/购材/车体费 -${pct(v)}`, en: v => `Shop parts/materials/hulls -${pct(v)}`, capZh: '上限 -45%', capEn: 'cap -45%' },
    expandDiscount: { zh: v => `车体空间扩建费 -${pct(v)}`, en: v => `Hull expansion cost -${pct(v)}`, capZh: '上限 -55%', capEn: 'cap -55%' },
    sellRate: { zh: v => `库存零件回收返还 +${pct(v)}`, en: v => `Part sellback rate +${pct(v)}` },
    prizeBonus: { zh: v => `赛事胜场奖金 +${pct(v)}`, en: v => `Match victory prize +${pct(v)}` },
    betCap: { zh: v => `单场下注上限 +${money(v)}`, en: v => `Max bet +${money(v)}` },
    oddsCap: { zh: v => `最高赔率上限 ${multX(v)}`, en: v => `Max odds ${multX(v)}` },
    loanCap: { zh: v => `皇家银行授信额度 +${money(v)}`, en: v => `Bank loan cap +${money(v)}` },
    interestCut: { zh: v => `贷款利息 -${pct(v)}`, en: v => `Loan interest -${pct(v)}` },
    wootzQuota: { zh: v => `乌兹钢可购上限 +${Math.round(v)} 块`, en: v => `Wootz shop quota +${Math.round(v)}` },
    aetherQuota: { zh: v => `以太结晶可购上限 +${Math.round(v)} 块`, en: v => `Aether shop quota +${Math.round(v)}` },
    wootzHp: { zh: v => `乌兹钢部件耐久 +${pct(v)}`, en: v => `Wootz part HP +${pct(v)}` },
    wootzArmor: { zh: v => `乌兹钢部件护甲 +${pct(v)}`, en: v => `Wootz part armor +${pct(v)}` },
    wootzDmg: { zh: v => `乌兹钢部件伤害 +${pct(v)}`, en: v => `Wootz part DMG +${pct(v)}` },
    aetherHp: { zh: v => `以太合金耐久 +${pct(v)}`, en: v => `Aether part HP +${pct(v)}` },
    aetherDmg: { zh: v => `以太合金伤害 +${pct(v)}`, en: v => `Aether part DMG +${pct(v)}` },
    aetherReload: { zh: v => `以太合金装填速度 +${pct(v)}`, en: v => `Aether reload speed +${pct(v)}` },
    allDmg: { zh: v => `全武器与撞击伤害 +${pct(v)}`, en: v => `All weapon & ram DMG +${pct(v)}` },
    allHp: { zh: v => `全车部件耐久 +${pct(v)}`, en: v => `All part HP +${pct(v)}` },
    loadCap: { zh: v => `车体承重上限 +${pct(v)}`, en: v => `Hull load capacity +${pct(v)}`, capZh: '总上限 +100%', capEn: 'cap +100%' },
    coreHp: { zh: v => `非装甲核心件耐久 +${pct(v)}`, en: v => `Core (non-armor) HP +${pct(v)}` },
    armorHp: { zh: v => `装甲耐久 +${pct(v)}`, en: v => `Armor HP +${pct(v)}` },
    armorMul: { zh: v => `等效护甲 +${pct(v)}`, en: v => `Effective armor +${pct(v)}` },
    ricochet: { zh: v => `装甲跳弹率 +${pct(v)}`, en: v => `Armor ricochet +${pct(v)}` },
    heavyPen: { zh: v => `重型/破城/巨炮穿深 +${pct(v)}`, en: v => `Heavy/Siege/Giant pen +${pct(v)}` },
    heavyReload: { zh: v => `重型/破城/巨炮装填 +${pct(v)}`, en: v => `Heavy/Siege/Giant reload +${pct(v)}` },
    heavyDmg: { zh: v => `重型/破城/巨炮伤害 +${pct(v)}`, en: v => `Heavy/Siege/Giant DMG +${pct(v)}` },
    allReload: { zh: v => `全武器装填速度 +${pct(v)}`, en: v => `All reload speed +${pct(v)}` },
    surgeBonus: { zh: v => `激锋爆发装填增幅 +${pct(v)}`, en: v => `Frenzy burst reload +${pct(v)}` },
    indirectDmg: { zh: v => `抛射/布雷/鱼叉伤害 +${pct(v)}`, en: v => `Indirect/Ordnance DMG +${pct(v)}` },
    aimRate: { zh: v => `全车瞄准缩圈速度 +${pct(v)}`, en: v => `Aim focus speed +${pct(v)}` },
    allSpreadCut: { zh: v => `全武器基础散布 -${pct(v)}`, en: v => `Base spread -${pct(v)}` },
    moveSpreadCut: { zh: v => `移动射击散布惩罚 -${pct(v)}`, en: v => `Moving spread penalty -${pct(v)}` },
    rapidRate: { zh: v => `轻中型与速射武器射速 +${pct(v)}`, en: v => `Light/Rapid fire rate +${pct(v)}` },
    rapidSpread: { zh: v => `速射连发散布 -${pct(v)}`, en: v => `Rapid burst spread -${pct(v)}` },
    rapidDmg: { zh: v => `轻中型与速射伤害 +${pct(v)}`, en: v => `Light/Rapid DMG +${pct(v)}` },
    autoloadReload: { zh: v => `装弹机覆盖小炮装填 +${pct(v)}`, en: v => `Autoloaded light gun reload +${pct(v)}` },
    ramDmg: { zh: v => `近战与冲撞伤害 +${pct(v)}`, en: v => `Ram & melee DMG +${pct(v)}` },
    ramResist: { zh: v => `自身冲撞反震减免 -${pct(v)}`, en: v => `Self ram recoil -${pct(v)}` },
    handling: { zh: v => `车速 +${pct(v * 0.6)} / 加减速与稳度 +${pct(v)}`, en: v => `Speed +${pct(v * 0.6)} / Handling +${pct(v)}` },
    steamSupply: { zh: v => `锅炉蒸汽出力 +${pct(v)}`, en: v => `Boiler steam output +${pct(v)}` },
    coolRate: { zh: v => `综合散热效率 +${pct(v)}`, en: v => `Cooling efficiency +${pct(v)}` },
    ventPower: { zh: v => `紧急泄压降温幅度 +${pct(v)}`, en: v => `Emergency vent cooling +${pct(v)}` },
    ventSurge: { zh: v => `泄压后冷机装填增压 +${pct(v)}`, en: v => `Post-vent reload surge +${pct(v)}` },
  };

  // 车体架构与专属底盘变体共用加成词条字典
  const BUILD_BONUS_FIELDS = {
    allDmg: { zh: v => `全伤害 ${signedPct(v)}`, en: v => `All DMG ${signedPct(v)}` },
    directDmg: { zh: v => `直射火炮伤害 ${signedPct(v)}`, en: v => `Direct cannon DMG ${signedPct(v)}` },
    heavyDmg: { zh: v => `重炮/破城/巨炮伤害 ${signedPct(v)}`, en: v => `Heavy/Siege/Giant DMG ${signedPct(v)}` },
    heavyPen: { zh: v => `重炮/破城/巨炮穿深 ${signedPct(v)}`, en: v => `Heavy/Siege/Giant pen ${signedPct(v)}` },
    rapidDmg: { zh: v => `轻中与速射武器伤害 ${signedPct(v)}`, en: v => `Light/Rapid DMG ${signedPct(v)}` },
    indirectDmg: { zh: v => `抛射与远程火力伤害 ${signedPct(v)}`, en: v => `Indirect/Artillery DMG ${signedPct(v)}` },
    specialDmg: { zh: v => `喷火/蒸汽/鱼叉/布雷伤害 ${signedPct(v)}`, en: v => `Special/Flame/Steam DMG ${signedPct(v)}` },
    ramDmg: { zh: v => `冲撞与近战伤害 ${signedPct(v)}`, en: v => `Ram & melee DMG ${signedPct(v)}` },
    ramResist: { zh: v => `自身冲撞反震 ${v >= 0 ? '-' : '+'}${pct(v)}`, en: v => `Self ram recoil ${v >= 0 ? '-' : '+'}${pct(v)}` },
    reloadMul: { zh: v => `全武器装填速度 ${signedPct(v)}`, en: v => `All reload speed ${signedPct(v)}` },
    aimRate: { zh: v => `瞄准缩圈速度 ${signedPct(v)}`, en: v => `Aim focus speed ${signedPct(v)}` },
    spreadCut: { zh: v => `基础射击散布 ${v >= 0 ? '-' : '+'}${pct(v)}`, en: v => `Base spread ${v >= 0 ? '-' : '+'}${pct(v)}` },
    moveSpreadCut: { zh: v => `移动射击稳度 ${signedPct(v)}`, en: v => `Moving aim stability ${signedPct(v)}` },
    recoilCut: { zh: v => `开火后坐偏移 ${v >= 0 ? '-' : '+'}${pct(v)}`, en: v => `Firing recoil ${v >= 0 ? '-' : '+'}${pct(v)}` },
    allHp: { zh: v => `全车耐久 ${signedPct(v)}`, en: v => `All part HP ${signedPct(v)}` },
    coreHp: { zh: v => `核心部件耐久 ${signedPct(v)}`, en: v => `Core part HP ${signedPct(v)}` },
    chassisHp: { zh: v => `底盘本体耐久 ${signedPct(v)}`, en: v => `Chassis HP ${signedPct(v)}` },
    armorHp: { zh: v => `全车装甲耐久 ${signedPct(v)}`, en: v => `Armor HP ${signedPct(v)}` },
    armorMul: { zh: v => `全车等效护甲 ${signedPct(v)}`, en: v => `Effective armor ${signedPct(v)}` },
    armorAdd: { zh: v => `底盘与前甲额外护甲 ${signedInt(v)}`, en: v => `Bonus armor ${signedInt(v)}` },
    dmgResist: { zh: v => `受击实伤减免 -${pct(v)}`, en: v => `Incoming DMG -${pct(v)}` },
    ricochet: { zh: v => `装甲跳弹率 ${signedPct(v)}`, en: v => `Armor ricochet ${signedPct(v)}` },
    exposedFrontArmorMul: {
      zh: v => `前沿无遮挡装甲（右侧无其他部件）硬度 +${pct(v)}`,
      en: v => `Exposed front armor (nothing to its right) +${pct(v)} hardness`,
    },
    speedMul: { zh: v => `最高车速 ${signedPct(v)}`, en: v => `Top speed ${signedPct(v)}` },
    accelMul: { zh: v => `起步加速与制动 ${signedPct(v)}`, en: v => `Accel & braking ${signedPct(v)}` },
    swayCut: { zh: v => `行驶车身稳定度 ${signedPct(v)}`, en: v => `Chassis ride stability ${signedPct(v)}` },
    evadeAdd: { zh: v => `机动规避率 ${signedPct(v)}`, en: v => `Evasion ${signedPct(v)}` },
    mudSpeed: { zh: v => `泥地通过速度保底 ${pct(v)}`, en: v => `Mud speed retention ${pct(v)}` },
    steamSupply: { zh: v => `锅炉蒸汽出力 ${signedPct(v)}`, en: v => `Steam output ${signedPct(v)}` },
    coolRate: { zh: v => `综合散热效率 ${signedPct(v)}`, en: v => `Cooling efficiency ${signedPct(v)}` },
    coalUse: {
      zh: v => `煤炭消耗 ${signedPct(v)}（×${Math.max(0.5, 1 + v).toFixed(2)}）`,
      en: v => `Coal usage ${signedPct(v)} (×${Math.max(0.5, 1 + v).toFixed(2)})`,
    },
    waterUse: {
      zh: v => `冷却水耗 ${signedPct(v)}（×${Math.max(0.5, 1 + v).toFixed(2)}）`,
      en: v => `Cooling water usage ${signedPct(v)} (×${Math.max(0.5, 1 + v).toFixed(2)})`,
    },
    loadMul: { zh: v => `车体承重上限 ${signedPct(v)}`, en: v => `Hull load capacity ${signedPct(v)}` },
  };

  function formatPerLvList(perLv, mult = 1, lang = 'zh') {
    if (!perLv || typeof perLv !== 'object') return [];
    const en = lang === 'en';
    const out = [];
    for (const [key, raw] of Object.entries(perLv)) {
      const val = Number(raw || 0) * mult;
      if (!val) continue;
      const def = SKILL_FIELDS[key];
      if (def) out.push(en ? def.en(val) : def.zh(val));
      else out.push(`${key} ${signedPct(val)}`);
    }
    return out;
  }

  function formatUpgradeEffect(effect, { lang = 'zh', sep = ' · ' } = {}) {
    return formatPerLvList(effect, 1, lang).join(sep);
  }

  // 生成技能节点的完整规则说明（供后台只读预览与游戏内悬浮卡片共用）
  function describeSkillNode(node, { lv = 0, lang = 'zh' } = {}) {
    if (!node) return '';
    const en = lang === 'en';
    const maxLv = Math.max(1, Number(node.maxLv) || 5);
    const curLv = Math.max(0, Math.min(maxLv, Math.floor(Number(lv) || 0)));
    const lines = [];
    const perLv = node.perLv || {};
    for (const [key, raw] of Object.entries(perLv)) {
      const val = Number(raw || 0);
      if (!val) continue;
      const def = SKILL_FIELDS[key];
      const perStr = def ? (en ? def.en(val) : def.zh(val)) : `${key} ${signedPct(val)}`;
      const maxStr = def ? (en ? def.en(val * maxLv) : def.zh(val * maxLv)) : `${key} ${signedPct(val * maxLv)}`;
      const cap = def ? (en ? def.capEn : def.capZh) : '';
      if (curLv > 0) {
        const curStr = def ? (en ? def.en(val * curLv) : def.zh(val * curLv)) : `${key} ${signedPct(val * curLv)}`;
        lines.push(en
          ? `Per rank: ${perStr} (Current: ${curStr} / Max: ${maxStr}${cap ? `, ${cap}` : ''})`
          : `每级 ${perStr}（当前 ${curStr} / 满级 ${maxStr}${cap ? `，${cap}` : ''}）`);
      } else {
        lines.push(en
          ? `Per rank: ${perStr} (Max Lv.${maxLv}: ${maxStr}${cap ? `, ${cap}` : ''})`
          : `每级 ${perStr}（满 ${maxLv} 级 ${maxStr}${cap ? `，${cap}` : ''}）`);
      }
    }
    if (node.milestone) {
      const ms = en ? (node.milestone.textEn || node.milestone.text) : node.milestone.text;
      if (ms) lines.push(ms);
    }
    return lines.join('\n');
  }

  function formatBonuses(bonuses, { lang = 'zh', sep = ' · ' } = {}) {
    if (!bonuses || typeof bonuses !== 'object') return [];
    const en = lang === 'en';
    const items = [];
    for (const [key, raw] of Object.entries(bonuses)) {
      const val = Number(raw || 0);
      if (!val) continue;
      const def = BUILD_BONUS_FIELDS[key];
      if (def) items.push(en ? def.en(val) : def.zh(val));
      else items.push(`${key} ${signedPct(val)}`);
    }
    return sep === null ? items : items.join(sep);
  }

  function formatBonusLines(bonuses, lang = 'zh') {
    return formatBonuses(bonuses, { lang, sep: null });
  }

  function formatTrophyTuning(tuning, lang = 'zh') {
    if (!tuning || typeof tuning !== 'object') return '';
    const en = lang === 'en';
    const parts = [];
    if (tuning.reload != null) parts.push(en ? `Reload ${tuning.reload}s` : `装填 ${tuning.reload}s`);
    if (tuning.heat != null) parts.push(en ? `Heat/shot ${tuning.heat}` : `单发产热 ${tuning.heat}`);
    if (Array.isArray(tuning.elev)) parts.push(en ? `Elevation ${tuning.elev[0]}°~${tuning.elev[1]}°` : `射角 ${tuning.elev[0]}°～${tuning.elev[1]}°`);
    if (tuning.slew != null) parts.push(en ? `Slew ${tuning.slew}°/s` : `炮管转速 ${tuning.slew}°/s`);
    if (tuning.ram != null) parts.push(en ? `Ram base ${tuning.ram}` : `撞击基准 ${tuning.ram}`);
    if (tuning.knock != null) parts.push(en ? `Knockback ×${tuning.knock}` : `弹飞倍率 ×${tuning.knock}`);
    return parts.join(' · ');
  }

  return {
    SKILL_FIELDS,
    BUILD_BONUS_FIELDS,
    formatPerLvList,
    formatUpgradeEffect,
    describeSkillNode,
    formatBonuses,
    formatBonusLines,
    formatTrophyTuning,
  };
})();
