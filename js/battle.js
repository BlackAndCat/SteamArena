// 竞技场：加速/撞击、直射与高抛弹道 + 弹道预览、数字键切换武器、侧挂层优先、热量/水、AI
// 战斗事实提供给回放与画面。零件碎片、飘字和弹迹由各自的画笔在发生时采样。
window.SA = window.SA || {};
// 规则指纹的手工版本；战斗规则改动时必须递增，进化候选会因此被标记为需要复核。
SA.RULES_VERSION = '2026-12-31-workshop-grip';

SA.Battle = (() => {
  const h = SA.h, K = SA.K, T = K.BATTLE, M = SA.MODULES, P = SA.PAL, C = K.CELL, PADX = SA.SPR.PADX;
  const W = 1280, H = 720, GROUND = 648, VY = GROUND - K.ROWS * C;
  const VW = K.COLS * C + PADX * 2;
  const HALF = C / 2;   // C = 子格 24px；模块的实际大小按 SA.fp 算（modBox / modCenter）
  // 几何、规则参数和画布坐标只有一个来源。视图构造时显式传入，不再自行重算。
  const constants = Object.freeze({ h, K, T, M, P, C, PADX, W, H, GROUND, VY, VW, HALF });
  const alive = SA.V.alive;
  // 接销的轮架仍是承力实体。牵引、接触与新来弹按实物判，耐久和结算继续按 alive 判。
  const solidPart = (s, cell) => alive(cell) || s.relinked?.has(cell);
  let B = null;
  let view = null;
  const CAMERA_ZMIN = SA.Config.get('rules').battle.cameraMinZoom;
  // 投降演出按真实秒数推进，不受战斗倍速影响；先伸杆，再升旗。
  const SURRENDER_DURATION = SA.Config.get('rules').battle.surrenderDurationSec,
    SURRENDER_POLE_TIME = SA.Config.get('rules').battle.surrenderPoleSec;

  // 无画面模拟可以注入固定种子，实战只在开局取一次种子。音效变体、帧数和画面随机数不参与战斗判定。
  let random = Math.random;
  const seededRandom = (seed) => {
    let state = (Number(seed) >>> 0) || 1;
    return () => {
      state = (state + 0x6D2B79F5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const rnd = (a, b) => a + random() * (b - a);
  // 实战只在原本的触发点调用画笔。无头模拟与只订阅战斗事实的工具均不采样。
  const effects = () => B.headless ? null : view?.effects;
  // 散布分布：两个均匀数相加（三角分布），中间密、边缘稀，但扇区边缘确实会打到
  const gauss = () => random() + random() - 1;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  // 原地清理战斗短数组，保留数组引用并避免每帧创建新数组。
  const compact = (arr, keep) => {
    let write = 0;
    for (let read = 0; read < arr.length; read++) if (keep(arr[read])) arr[write++] = arr[read];
    arr.length = write;
  };
  const aiStyles = SA.AI_STYLES, normalizeAiStyle = SA.normalizeAiStyle;
  // 每门炮以本轮发射后的实际周期计算进度，供驾驶员分配与装填提示共用。
  function reloadProgress(s, w) {
    const left = s.timers[w.key] || 0;
    if (left <= 0) return 1;
    return clamp(1 - left / (s.reloadTotals[w.key] || w.m.reload), 0, 1);
  }

  // 驾驶员专精定向生效模块集合（与工坊悬浮详情一一对应）
  const UP_ARMOR_IDS = new Set(['plate', 'armor', 'armor_heavy', 'slope_armor', 'buffer_armor', 'knight_shield']);
  const UP_HEAVY_IDS = new Set(['cannon_heavy', 'siege_cannon', 'cannon_giant']);
  const UP_RAPID_IDS = new Set(['mg', 'mg_s', 'mg2', 'mg_heavy', 'cannon_s', 'cannon_m', 'cannon', 'side_cannon', 'scatter_gun', 'flamer', 'steamjet', 'water_cannon', 'knight_gun']);
  const UP_INDIRECT_IDS = new Set(['mortar', 'mortar_s', 'rocket_rack', 'mine_layer', 'harpoon']);

  // 只有正式编号关使用章、节坐标。海选、商业与荣誉增补也借用战役模式，不能凭车型判断赛制。
  function stageNumber(key) {
    const m = /^(\d+),(\d+)$/.exec(key);
    return m && SA.CAMPAIGN?.[+m[1]]?.stages?.[+m[2]]?.challenge?.number || 0;
  }
  function championship(opts) {
    return opts.mode === 'campaign' && !opts.openingDuel && SA.RULES.league.camp.includes(stageNumber(opts.stageKey));
  }

  // Boss 隐藏强力数值与差异化特化：不在面板明文暴露，按赛段与定位拉满 Boss 战压迫感。
  function computeBossProfile(opts, side) {
    if (!side?.boss || opts?.openingDuel) return null;
    const key = String(opts?.stageKey || '');
    let stageNum = stageNumber(key);
    if (!stageNum && opts?.honorExtra) {
      const spec = (SA.RULES?.league?.honorExtras || []).find(x => 'honor:' + x.id === key || x.id === opts.honorId);
      stageNum = spec?.after || 28;
    } else if (!stageNum && opts?.mode === 'tournament') stageNum = 34;
    else if (!stageNum && opts?.mode === 'side') stageNum = 20;

    // 阶梯隐藏倍率：海选/初期 → 中期冠军/荣誉 → 后期/女王号
    let hp = 1.65, armorMul = 1.25, damage = 1.20, reloadRate = 1.12, ramDmgMul = 1.20, breakRatio = 0.55;
    if (stageNum >= 28 || key.includes('tour:5') || side.tactic === 'queen') {
      hp = side.tactic === 'queen' ? 4.50 : 2.95;
      armorMul = 1.65; damage = 1.45; reloadRate = 1.28; ramDmgMul = 1.38; breakRatio = 0.45;
    } else if (stageNum >= 10 || opts?.honorExtra) {
      hp = stageNum >= 20 ? 2.45 : 2.05;
      armorMul = 1.45; damage = 1.30; reloadRate = 1.18; ramDmgMul = 1.28; breakRatio = 0.50;
    }

    // 按 Boss 武装特征叠加差异化激进词条（部分偏高伤害、部分偏高射速、部分偏狂暴冲撞）
    let heavyCount = 0, rapidCount = 0, weaponCount = 0, ramCount = 0;
    SA.V.each(side.v, (cell) => {
      if (!alive(cell)) return;
      if (UP_HEAVY_IDS.has(cell.id)) heavyCount++;
      if (UP_RAPID_IDS.has(cell.id)) rapidCount++;
      if (SA.isGun(cell.id)) weaponCount++;
      if (SA.isRam(cell.id)) ramCount++;
    });
    if (side.tactic === 'engine') {
      // 差分机保留标志性的精密钟表逐拍轮射节拍，特化转向高单发伤害与厚重铜甲。
      reloadRate = 1;
      damage *= 1.35;
      armorMul *= 1.20;
    } else if (weaponCount >= 3 || rapidCount >= 2 || side.tactic === 'broadside') {
      reloadRate *= 1.30; // 弹幕/多炮塔型 Boss：激进装填与射速压制
    }
    if (heavyCount >= 1 || side.tactic === 'queen' || stageNum === 22) {
      damage *= 1.22; armorMul *= 1.16; // 重炮铁壁型 Boss：超高单发伤害与厚甲
    }
    if (ramCount >= 1 || side.tactic === 'widow' || side.tactic === 'hook' || stageNum === 6 || stageNum === 16) {
      ramDmgMul *= 1.40; hp *= 1.12; // 近战重装型 Boss：超高耐久与凶猛冲撞
    }
    return { hp, armorMul, damage, reloadRate, ramDmgMul, breakRatio };
  }

  function bossTotalHp(s) {
    if (!s?.v) return 0;
    let sum = 0;
    SA.V.each(s.v, (cell) => { if (alive(cell)) sum += Math.max(0, cell.hp); });
    return sum;
  }

  function applyBossProfile(side, opts) {
    const prof = computeBossProfile(opts, side);
    if (!prof) return;
    side.bossProfile = prof;
    side.bossBreakRatio = prof.breakRatio;
    side.bossShieldBroken = false;
    side.bossShieldHitAt = -99;
    SA.V.each(side.v, (cell) => {
      if (!alive(cell)) return;
      const baseMax = cell.max > 0 ? cell.max : SA.V.maxHp(cell, side.v);
      // 决赛已取消整车耐久折扣，炮组与车体统一应用一次首领耐久倍率。
      cell.max = Math.max(1, Math.round(baseMax * prof.hp));
      cell.hp = Math.max(1, Math.round(cell.hp * prof.hp));
    });
    side.statMultipliers = { ...side.statMultipliers, damage: (side.statMultipliers?.damage || 1) * prof.damage };
    refresh(side);
    side.startHp = Math.max(1, bossTotalHp(side));
  }

  function checkBossShield(def) {
    if (!def?.boss || B.opening || def.bossShieldBroken) return;
    const curHp = bossTotalHp(def);
    let nonCockpitAlive = 0;
    SA.V.each(def.v, (cell) => {
      if (!alive(cell) || SA.isCockpit(cell.id)) return;
      if (M[cell.id]?.layer !== 'chassis') nonCockpitAlive++;
    });
    const ratio = curHp / Math.max(1, def.startHp);
    if (ratio <= (def.bossBreakRatio || 0.5) || nonCockpitAlive === 0) {
      def.bossShieldBroken = true;
      let cx = def.x + VW / 2, cy = GROUND - 80;
      SA.V.each(def.v, (cell, r, c, layer) => {
        if (alive(cell) && SA.isCockpit(cell.id)) [cx, cy] = modCenter(def, layer, r, c);
      });
      emit('boss_shield_break', { x: cx, y: cy, name: def.name });
    }
  }

  // ---------- 阵营 ----------
  // 固定车辆保留本身的结构和底盘效果。专精只属于正式玩家，不能从当前存档流入试车。
  const skillEffect = (s, key) => s.useUpgrades ? (SA.S?.upgradeEffect?.(key) || 0) : 0;
  function makeSide({ vehicle: v, name, isAI, aim, x, multipliers, side, spawnSide, facing, index }) {
    // 驾驶员与工坊专精耐久叠加 + 车体架构与专属四足变体耐久加成（仅玩家侧生效，不改变既有 AI 关卡平衡）。
    // 按出战身份固定成长资格。双 AI 对打的左车同样会成为 B.p，不能在毁件重建时继承本机存档。
    const playerBuild = side === 'p' && !isAI;
    const useUpgrades = playerBuild && !B.trial && !B.opts.freeArena;
    if (playerBuild) {
      const initBuild = SA.V.buildBonuses(v);
      const skills = useUpgrades ? SA.S : null;
      const allHp = Math.min(0.6, Math.max(0, skills?.upgradeEffect?.('allHp') || 0)) + (initBuild.allHp || 0);
      const armorHpBonus = Math.min(1.0, Math.max(0, skills?.upgradeEffect?.('armorHp') || 0)) + (initBuild.armorHp || 0);
      const coreHpBonus = Math.min(0.8, Math.max(0, skills?.upgradeEffect?.('coreHp') || 0)) + (initBuild.coreHp || 0);
      const chassisHpBonus = initBuild.chassisHp || 0;
      const wootzHp = Math.min(1.2, Math.max(0, skills?.upgradeEffect?.('wootzHp') || 0));
      const aetherHp = Math.min(1.5, Math.max(0, skills?.upgradeEffect?.('aetherHp') || 0));
      if (allHp || armorHpBonus || coreHpBonus || chassisHpBonus || wootzHp || aetherHp) {
        SA.V.each(v, (cell) => {
          if (!(cell.hp > 0)) return;
          let bonus = allHp + (UP_ARMOR_IDS.has(cell.id) ? armorHpBonus : coreHpBonus);
          if (M[cell.id]?.layer === 'chassis') bonus += chassisHpBonus;
          if ((cell.mt || 1) === 5) bonus += wootzHp;
          else if ((cell.mt || 1) >= 6) bonus += aetherHp;
          // 轻骑履带的减耐久与车体、专精相加后仍可能为负。只跳过净零，带伤出战的活件至少留一点。
          if (!bonus) return;
          const baseMax = cell.max > 0 ? cell.max : SA.V.maxHp(cell, v);
          cell.max = Math.max(1, Math.round(baseMax * (1 + bonus)));
          cell.hp = Math.max(1, Math.round(cell.hp * (1 + bonus)));
        });
      }
    }
    const ventLv = useUpgrades ? (SA.S?.upgradeLevel?.('driver', 'emergency_vent') || 0) : 0;
    let ventCharges = 1;
    if (ventLv >= 5) ventCharges = 3;
    else if (ventLv >= 3) ventCharges = 2;
    const s = {
      // 阵营只管敌我归属。炮口、足底和精灵只读当前朝向，车头掉转时仍保留出生边。
      v, name, isAI, side, spawnSide, facing, index, aim, playerBuild, useUpgrades,
      x, homeX: x, goalX: x, vx: 0, dir: 0,
      spawnFacing: facing, turn: null, turnShift: 0,
      anim: SA.Dyn.animator(),
      // 动力、水热与状态效果
      heat: 0, water: 0, effects: {},
      vented: false, ventCharges, ventMaxCharges: ventCharges,
      ventSurgeUntil: 0, surgeUntil: 0, surgeShots: 0,
      mistHeat: 0, mistAmbientKw: 0, mistBlind: 0,
      // 驾驶、瞄准与火控。focus 是瞄准稳定度，jolt 记录起步和刹车颠簸。
      co: { target: null, err: { x: 0, y: 0 }, retarget: 0 },
      target: null, retarget: 0, err: { x: 0, y: 0 }, moveT: 0, charge: false,
      timers: {}, reloadTotals: {}, punch: {}, punchT: {}, tether: null,
      hold: false, fireHeld: false, release: false, sel: null, lastSel: null, heldT: 0,
      elev: {}, loadingCrew: 0, focus: 0, jolt: 0, recoil: 0,
      // 传动、接地、姿态与腿式动作
      thrown: false, spool: 0, spoolDir: 0, chuffT: 0, rock: 0,
      spooling: false, routeLayer: 0, tip: 0, tipV: 0, tipLift: 0, scoop: null,
      kick: 0, kickCooldown: 0, kickMoment: 0, knightCooldown: 0,
      bipedLegHp: null, bipedHipHp: null, bipedLegDead: false, bipedHipDead: false,
      balance: '无底盘', crouch: 0, crouchHeld: false, jumpHeld: false,
      jumpLatch: false, jumpCharge: 0, jumpCooldown: 0,
      airHeight: 0, airTime: 0, airDuration: 0, tuck: 0,
      // 用于判定、回放与赛后统计的实战记录
      dead: false, reason: '', failureType: null, failureAt: null,
      dealt: 0, taken: 0, holdSeconds: 0, fireHeldSeconds: 0, ventCount: 0,
      events: {
        fire: 0, hit: 0, ricochet: 0, chargedHit: 0, ram: 0, kick: 0, knock: 0,
        terrainBlock: 0, highHit: 0, downhillRam: 0, destroyed: 0
      }
    };
    s.statMultipliers = SA.StageCars.statMultipliers(multipliers);
    s.occ = SA.V.occ(v, 'body'); s.occS = SA.V.occ(v, 'side');
    s.supported = SA.V.supportedCells(v, s.occ);   // 用开局真实支撑作基准，避免旧车原有的悬空件被无关攻击顺带清掉。
    refresh(s);
    settle(s, 1);
    s.water = s.waterMax;
    s.waterCooled = 0;
    if (!s.water) s.firstWaterEmptyAt = 0;
    refresh(s); // 开局按满水质量计算驱动需求与碰撞质量。
    // 开战时每门存活武器都已装满，首次发射后才记录各自的完整装填周期。
    for (const w of s.weapons) s.timers[w.key] = 0;
    // 战斗副本逐件耐久已经完成倍率和取整，不能再经车间估算叠一次车体加成。试驾侧挂仍不计分。
    s.startHp = 0;
    SA.V.each(s.v, (cell, r, c, layer) => {
      if (!B.trial?.arenaShow || layer !== 'side') s.startHp += SA.V.maxHp(cell, s.v);
    });
    s.startSupply = s.supply;
    s.maxHeat = 0;
    s.minWater = s.water;
    s.armed = s.weapons.length > 0;   // 开局有武器（敌方判负规则用）
    s.startedMelee = s.rams > 0;
    // 夺旗模式复活使用开局车体快照，避免把上一条命的战损带入下一条命。
    s.respawnVehicle = SA.V.battleCopy(v, 1, true);
    s.respawnX = x;
    s.respawnCount = 0;
    s.respawnT = 0;
    // 单桥守护从桥面开始，普通高架仍由玩家在岔口按住上键选择路线。
    if (B.ter?.bridge) s.routeLayer = 1;
    return s;
  }

  function refresh(s) {
    const playerUpgrade = key => skillEffect(s, key);
    const bb = s.playerBuild ? SA.V.buildBonuses(s.v) : {};
    s.buildBonuses = bb;
    // 布雷器是驾驶机关，不占炮组。两条开火路径共用同一份成长倍率，始终从原始材质值计算。
    function damageMultiplier(cell) {
      const allDmg = Math.min(0.6, Math.max(0, playerUpgrade('allDmg')));
      let mul = (1 + allDmg) * (1 + (bb.allDmg || 0));
      if (SA.V.BUILD_DIRECT_IDS?.has(cell.id) && bb.directDmg) mul *= (1 + bb.directDmg);
      if (SA.V.BUILD_SPECIAL_IDS?.has(cell.id) && bb.specialDmg) mul *= (1 + bb.specialDmg);
      if (UP_HEAVY_IDS.has(cell.id)) mul *= (1 + Math.min(0.6, Math.max(0, playerUpgrade('heavyDmg')))) * (1 + (bb.heavyDmg || 0));
      if (UP_RAPID_IDS.has(cell.id)) mul *= (1 + Math.min(0.5, Math.max(0, playerUpgrade('rapidDmg')))) * (1 + (bb.rapidDmg || 0));
      if (cell.mt === 5) mul *= 1 + Math.min(1.0, Math.max(0, playerUpgrade('wootzDmg')));
      else if (cell.mt >= 6) mul *= 1 + Math.min(1.2, Math.max(0, playerUpgrade('aetherDmg')));
      if (UP_INDIRECT_IDS.has(cell.id)) {
        // 地雷保留独立的间接专精上限，车体、材质不受这个上限影响。
        const cap = cell.id === 'mine_layer' ? 0.45 : 0.95;
        mul *= (1 + Math.min(cap, Math.max(0, playerUpgrade('indirectDmg')))) * (1 + (bb.indirectDmg || 0));
      }
      return mul;
    }
    let supply = 0, equip = 0, heatRate = 0, heatMul = 1, cool = 0, dryCool = 0, waterSave = 1, storeMax = 0, waterMax = 0, ev = 0, acc = 0, ch = 0, sp = 0, cock = 0, kg = 0, rams = 0, minCol = K.COLS, frontCol = -1, prism = false;
    let ak = 0, bk = 0, sw = 0, spk = 0, cop = 0, aimSh = 0, aimSp = 0;
    const chIds = {};
    const live = [];
    // 只缓存战斗副本上的活动机关。支撑断裂、炮位被毁、锅炉复燃都会重建此表。
    s.gear = [];
    s.cold = [];
    SA.V.each(s.v, (cell, r, c, layer) => {
      if (!solidPart(s, cell)) return;
      live.push(cell);
      const m = SA.modForVehicle(cell, s.v);   // 按材料放大后的属性
      effect(s, cell.id, 'active');
      minCol = Math.min(minCol, c);
      if (layer === 'body') frontCol = Math.max(frontCol, c + SA.fp(cell).w - 1);
      if (cell.quench > 0) s.cold.push(cell);
      else { supply += m.supply || 0; heatRate += m.heatRate || 0; }
      if (m.mineDamage || ['flywheel', 'reverse_jet', 'smoke_stack', 'stabilizer', 'buffer_armor'].includes(cell.id)) {
        const gear = m.mineDamage ? { ...m, mineDamage: m.mineDamage * damageMultiplier(cell) } : m;
        s.gear.push({ cell, r, c, m: gear });
      }
      equip += m.power || 0; heatMul = Math.min(heatMul, m.heatMul || 1);
      cool += m.cool || 0; dryCool += m.dryCool || 0; if (m.waterSave) waterSave = Math.max(K.WATER_SAVE_MIN, waterSave * m.waterSave);
      storeMax += m.store || 0; waterMax += m.water || 0; kg += SA.weightOf(cell);
      if (m.layer === 'chassis') { chIds[cell.id] = (chIds[cell.id] || 0) + 1; ch++; ev += m.evade || 0; acc += m.acc || 0; sp += m.speed; ak += m.accel; bk += m.brake; sw += m.sway; spk += m.spool; }
      if (m.layer === 'ram') rams++;
      if (SA.isCockpit(cell.id)) { cock++; cop += SA.driversOf(cell.id); }
      if (m.special === 'range-prism') prism = true;
      aimSh = Math.max(aimSh, m.aimShrink || 0); aimSp = Math.max(aimSp, m.aimSpeed || 0);
    });
    // 履带是一个整体：任意一段被毁 = 掉链子，整车趴窝
    let thrown = false;
    // 序战女王号的六段履带独立驱动，打掉外侧一段不会令其余五段一起失驱。
    if (!(B.opening && s === B.e)) SA.V.each(s.v, (cell) => { if (cell.id === 'track' && cell.hp <= 0 && !s.relinked?.has(cell)) thrown = true; });
    // mass = 车重（吨）：决定加速、起步、碰撞和撞击伤害；动力需求 = 设备耗能 + 车重 × 行驶系数
    const mass = Math.max(T.MASS_MIN_TONS, (kg + Math.max(0, s.water)) / 1000);
    const driveKw = SA.Phys.driveKw(mass * 1000, ch ? sp / ch : 0);
    const demand = equip + driveKw;
    if (s.fuelFactor < 1) {
      // 缺煤时给原本能动的车留低速行驶余量，绝不超过幸存锅炉的额定功率。
      const reserve = Math.max(equip + driveKw * 0.25, demand * 0.75);
      supply = Math.min(supply, Math.max(supply * s.fuelFactor, reserve));
    }
    // 底盘手感（多种底盘取平均）：accelK 起步、brakeK 刹车、sway 移动时的晃动、spoolK 起步憋气时间
    const avg = (x, d) => (ch ? x / ch : d);
    // 瞄准能力：基础值 + 瞄准类部件加成（以后的瞄准镜等）
    // 实体辅助模块：只算仍有耐久的模块，被击毁即失效。
    const ax = SA.auxEffect(live);
    const aimRate = (1 + Math.min(1.5, Math.max(0, playerUpgrade('aimRate')))) * (1 + (bb.aimRate || 0));
    const steamSupply = (1 + Math.min(0.9, Math.max(0, playerUpgrade('steamSupply')))) * (1 + (bb.steamSupply || 0));
    const coolRate = (1 + Math.min(0.9, Math.max(0, playerUpgrade('coolRate')))) * (1 + (bb.coolRate || 0));
    s.coalUseMul = Math.max(0.5, 1 + (bb.coalUse || 0));
    s.waterUseMul = Math.max(0.5, 1 + (bb.waterUse || 0));
    supply *= steamSupply;
    cool *= coolRate;
    dryCool *= coolRate;
    s.aimShrink = Math.min(K.AIM_SHRINK_MAX, K.AIM_SHRINK + Math.max(aimSh, ax.aimShrink));
    s.aimSpeed = (K.AIM_SPEED + Math.max(aimSp, ax.aimSpeed)) * aimRate;
    // 端部挂甲在动力倍率之后扣速；锅炉富余无法抵消这项罚速。
    const armorSpeedFactor = SA.V.armorSpeedFactor(s.v);
    const handlingBonus = Math.min(0.75, Math.max(0, playerUpgrade('handling')));
    const handling = 1 + handlingBonus;
    const accelMul = 1 + (bb.accelMul || 0);
    const swayMul = Math.max(0.25, 1 - (bb.swayCut || 0));
    const speedUp = (1 + handlingBonus * 0.6) * Math.max(0.5, 1 + (bb.speedMul || 0));
    Object.assign(s, { accelK: avg(ak, 1) * handling * accelMul, brakeK: avg(bk, 1) * handling * accelMul, sway: avg(sw, 1) * ax.sway * swayMul / handling, spoolK: avg(spk, 1), armorSpeedFactor });
    s.chassisId = Object.keys(chIds).sort((a, b) => chIds[b] - chIds[a])[0] || 'track';
    let bipedCell = null;
    if (s.chassisId === 'biped') {
      SA.V.each(s.v, (cell) => { if (!bipedCell && cell.id === 'biped') bipedCell = cell; });
      const hp = bipedCell ? SA.V.maxHp(bipedCell) : 0;
      // 分区只在入战时初始化，均分当前耐久；零耐久表示损毁，刷新不能当成尚未初始化。
      if (s.bipedHipHp === null) s.bipedHipHp = s.bipedLegHp = bipedCell ? clamp(bipedCell.hp, 0, hp) / 2 : 0;
      if (bipedCell) bipedCell.bipedZones = { hip: Math.max(0, s.bipedHipHp), leg: Math.max(0, s.bipedLegHp), max: hp };
    }
    const vehicleStats = SA.V.stats(s.v, { includeSkills: s.useUpgrades, ignoreHullMin: true, relinked: s.relinked });
    s.bipedParts = SA.V.bipedParts(s.v);
    s.loadKg = vehicleStats.loadKg; s.dryLoadKg = vehicleStats.loadKg - vehicleStats.water; s.load = vehicleStats.load; s.hullFree = !!vehicleStats.hullFree;
    s.loadSpeedFactor = s.hullFree ? 1 : SA.Phys.loadSpeedFactor(s.dryLoadKg + s.water, s.load);
    s.speedBoost = vehicleStats.speedBoost;
    s.speedMul = (supply <= 0 ? 0 : driveKw ? Math.min(s.speedBoost, Math.max(0, supply - equip) / driveKw) : 1) * armorSpeedFactor * s.loadSpeedFactor;
    s.balance = vehicleStats.balance || '无底盘';
    s.balanceTolerance = vehicleStats.balanceTolerance || 0;
    s.topHeavy = !!vehicleStats.topHeavy;
    if (s.chassisId === 'biped') {
      s.bipedLegDead = s.bipedLegHp <= 0;
      s.bipedHipDead = s.bipedHipHp <= 0;
    }
    const heatCapacity = SA.Phys.heatCapacity(kg), heatMax = SA.Phys.heatMax(kg);
    // 被毁模块带走其自身热容对应的能量；幸存回路保持原温升，不因质量突降凭空跳温。
    if (s.heatCapacity && heatCapacity < s.heatCapacity) s.heat *= heatCapacity / s.heatCapacity;
    // 战损会让车体外框缩短。中心随外框变化的部分不是步行位移，不能让幸存脚凭空倒迈半步。
    if (s.runningGear?.feet.length && s.runningGear.lastX != null)
      s.runningGear.lastX += s.facing * (minCol + frontCol - s.minCol - s.frontCol) * HALF;
    Object.assign(s, { supply, demand, driveKw, equip, dryKg: kg, heatRate, heatMul, heatCapacity, heatMax, cool, dryCool, waterSave, storeMax, waterMax, minCol, frontCol, rams, mass, thrown, prism,
      evade: Math.min(0.65, (ch ? ev / ch : 0) + (bb.evadeAdd || 0)), acc: ch ? acc / ch : 0, speed: thrown ? 0 : ch ? (sp / ch) * speedUp : 0, cockpits: cock, crewSize: cop });   // 每个自动武器组占用一名驾驶员
    if (s.chassisId === 'biped') {
      s.speed = vehicleStats.speed * speedUp;
      if (s.bipedLegDead || s.balance === '失衡') s.speed = 0;
      if (s.bipedHipDead) s.sway *= T.BIPED_HIP_SWAY;
      if (s.topHeavy) s.sway *= T.TOP_HEAVY_SWAY;
    }
    // 最后一只盛水部件被击毁或脱落时，水量当场清零。不能把这笔损失记到下一次散热。
    if (s.water > 0 && !waterMax) s.firstWaterEmptyAt = B.t;
    s.water = Math.min(s.water, waterMax);
    if (!Number.isFinite(s.store) || s.store > storeMax) s.store = 0;
    s.frame = supportFrame(s);
    // 底盘或撞击件损毁时同步更新接地轮廓，幸存脚保留原锁点。其余部件只需重算重心。
    if (B.ter?.points) {
      if (s.runningGear && (s.chCount !== ch || s.ramCount !== rams)) {
        const legs = s.runningGear.feet.length;
        s.runningGear = SA.Terrain.chassis(s, SA.V.chassisRowOf(s.v), s.runningGear);
        if (s.tipAxis) s.tipAxis.brace = null;
        // 命中当步就移除已断的脚。零时长只重算支点和载荷，不重走摆腿、牵引或重力。
        if (legs && legs !== s.runningGear.feet.length) {
          if (s.runningGear.feet.length) settle(s, 0);
          else s.support = s.rockBrace = null;
        }
      }
      s.chCount = ch; s.ramCount = rams;
    }
    s.weapons = [];
    const blocked = new Set(SA.V.blockedList(s.v).map(x => `${x.layer}:${x.r},${x.c}`));
    SA.V.each(s.v, (cell, r, c, layer) => {
      if (!alive(cell) || !SA.isGun(cell.id)) return;
      const m = SA.modForVehicle(cell, s.v);
      // 装弹机只加速其下方的武器；测距仪与精准稳射影响全车散布。
      const autoloaded = SA.V.isAutoloaded(s.v, r, c, layer);
      const automation = autoloaded ? Math.min(0.85, Math.max(0, playerUpgrade('autoloadReload'))) : 0;
      const allReload = Math.min(0.6, Math.max(0, playerUpgrade('allReload')));
      const allSpreadCut = Math.min(0.6, Math.max(0, playerUpgrade('allSpreadCut')));
      let reloadMul = SA.V.weaponReloadMul(s.v, r, c, layer) / ((1 + automation) * (1 + allReload) * (1 + (bb.reloadMul || 0)));
      let spreadMul = ax.spread * (1 - allSpreadCut) * Math.max(0.45, 1 - (bb.spreadCut || 0));
      const dmgMul = damageMultiplier(cell);
      let penMul = 1;
      if (UP_HEAVY_IDS.has(cell.id)) {
        penMul *= (1 + Math.min(1.0, Math.max(0, playerUpgrade('heavyPen')))) * (1 + (bb.heavyPen || 0));
        reloadMul /= 1 + Math.min(0.75, Math.max(0, playerUpgrade('heavyReload')));
      }
      if (UP_RAPID_IDS.has(cell.id)) {
        reloadMul /= 1 + Math.min(0.85, Math.max(0, playerUpgrade('rapidRate')));
        spreadMul *= 1 - Math.min(0.55, Math.max(0, playerUpgrade('rapidSpread')));
      }
      if (cell.mt >= 6) reloadMul /= 1 + Math.min(0.5, Math.max(0, playerUpgrade('aetherReload')));
      if (s.boss && !B.opening && s.bossProfile?.reloadRate) reloadMul /= s.bossProfile.reloadRate;
      // 只有衰减至零的轻弹需要截停。把终点交给已有的射程、试射和自动接敌逻辑，
      // 保留中重炮的完整弹道，不给车间原件和同材缓存写入战斗属性。
      const falloff = T.DAMAGE_FALLOFF[m.weaponBase || cell.id];
      const limit = falloff && !falloff.min && falloff.end;
      const adjusted = (!limit && reloadMul === 1 && spreadMul === 1 && dmgMul === 1 && penMul === 1) ? m : {
        ...m,
        ...(limit ? { range: limit } : {}),
        reload: (m.reload || 0) * reloadMul,
        spread: (m.spread || 0) * spreadMul,
        ...(m.spreadMin != null ? { spreadMin: m.spreadMin * spreadMul } : {}),
        ...(dmgMul !== 1 && m.dmg != null ? { dmg: m.dmg * dmgMul } : {}),
        // 喷射武器按每秒伤害和真实发射间隔结算，不能只放大未被实弹读取的单发字段。
        ...(dmgMul !== 1 && m.dmgPerSec != null ? { dmgPerSec: m.dmgPerSec * dmgMul } : {}),
        ...(dmgMul !== 1 && m.damage != null ? { damage: m.damage * dmgMul } : {}),
        ...(dmgMul !== 1 && m.mineDamage != null ? { mineDamage: m.mineDamage * dmgMul } : {}),
        ...(penMul !== 1 && m.penetration != null ? { penetration: m.penetration * penMul } : {}),
      };
      s.weapons.push({ cell, r, c, layer, autoloaded, group: SA.V.groupKey(cell), m: adjusted, key: `${r},${c},${layer === 'side' ? 's' : 'b'}`,
        blocked: blocked.has(`${layer}:${r},${c}`) });
    });
    // 顶部通道在模块受损或拆除时重建。对空只放宽轻炮，前方有实物遮挡仍由 blockedList 拦截。
    for (const w of s.weapons) if (['mg', 'mg_s', 'mg2', 'mg_heavy', 'cannon_s', 'side_cannon', 'knight_gun'].includes(w.cell.id)) {
      w.antiAir = true;
      const width = SA.fp(w.cell).w;
      for (let r = 0; r < w.r && w.antiAir; r++) for (let c = w.c; c < w.c + width; c++) {
        const above = s.occ[r][c]?.cell;
        if (above && alive(above) && above.id !== 'open_frame') { w.antiAir = false; break; }
      }
    }
    // 巨炮被拆或失去射界，原来的瞄点也要一起撤下。已经出膛的弹丸独立飞行。
    if (s.royalAim && !s.weapons.some(w => w.cell === s.phasePart && !w.blocked)) s.royalAim = null;
    // 炮位实物消失才撤掉指定，暂时离岗或手动接管都保留本局的顺序。
    if (s.crewPriority) s.crewPriority = s.crewPriority.filter(id => s.weapons.some(w => w.group === id));
    const crew = updateStaff(s);
    s.groups = crew.groups;
    s.sel = crew.selected;
    s.pistons = [];
    SA.V.each(s.v, (cell, r, c, layer) => { if ((layer === 'body' || M[cell.id].knight === 'melee') && alive(cell) && (M[cell.id].type === 'piston' || cell.id === 'piston' || M[cell.id].special === 'hydraulic-bite')) s.pistons.push({ cell, r, c, layer }); });
    if (!s.gear.some(g => g.cell.id === 'smoke_stack')) s.screen = 0;
    if (!s.gear.some(g => g.cell.id === 'stabilizer')) s.braced = false;
    if (!cock) kill(s, SA.Config.text(s.lastCockpitFell ? 'battle_cockpit_fell' : 'battle_d45a8a5771ea'));
    if (B.onEvent && (s === B.p || s === B.e)) reportSystems(s);
  }

  // 逐模块回归在初始装车、破损重算后采集功能状态，不向外暴露可写的战斗对象。
  function reportSystems(s) {
    B.onEvent('systems', { p: isP(s), armed: s.weapons.some(w => !w.blocked) || canMelee(s) || canLayMines(s),
      drive: s.speed > 0 && canDrive(s), supply: s.supply > 0 }, B.t);
  }

  function kill(s, reason, failure) {
    if (s.dead) return;
    s.dead = true; s.reason = reason; s.failureAt = B.t;
    s.turn = null;
    if (s === B.p) B.turnRequested = false;
    if (B.convoy && (s === B.p || s === B.wingman)) B.convoy.order = null;
    s.failureType = reason.includes(SA.Config.text("battle_fe1b451306a3")) || reason.includes(SA.Config.text("battle_9ffc666969e6")) ? 'overheat' : (reason.includes(SA.Config.text("battle_327b54d04f71")) ? 'dry' : null);
    s.fireHeldAtFailure = !!s.fireHeld; s.holdAtFailure = !!s.hold; s.ventAtFailure = !!s.vented;
    s.dir = 0; s.fireHeld = false;
    // 冰水灌入由水花和实际下沉表现，不按锅炉炸裂喷汽，也不改变座舱耐久。
    if (failure === 'ice') { s.failureType = failure; s.vx = 0; return; }
    // 翻车由着地冲击和尘土表现。直接判负，保留整车耐久，不额外喷汽或炸毁驾驶舱。
    if (s.submerged) { s.vx = 0; return; }
    if (s.events.tipped) { s.failureType = 'topple'; s.vx = 0; return; }
    // 只为实际失能给出终结反馈；计分、认输和主动撤退没有发生额外爆炸。
    if (!B.timeout && B.surrender !== 'accepted' && (!s.cockpits || s.failureType))
      emit('final', { p: isP(s), ...(s.unitId && { unit: s.unitId }), x: s.pivX, y: pivY(s) - 2 * C,
        thermal: s.heat >= s.heatMax, disarmed: !!s.cockpits && s.heat < s.heatMax });
    effects()?.failureSteam(s);
  }

  // 诊断遥测：只记录首次触达阈值的时间，不参与战斗判定。
  function markTelemetry(s) {
    if (s.firstWaterEmptyAt == null && s.water <= 0) s.firstWaterEmptyAt = B.t;
    if (s.firstHeatMaxAt == null && s.heat >= s.heatMax) s.firstHeatMaxAt = B.t;
  }

  // 诊断只读耐久快照，供经济模拟按实际受损模块估算修理费；不参与判定。
  function cellTelemetry(v) {
    const out = [];
    SA.V.each(v, (cell, r, c, layer) => out.push({ id: cell.id, mt: cell.mt || 1, lv: cell.lv || 0,
      ...(cell.refit ? { refit: cell.refit } : {}), hp: cell.hp, max: SA.V.maxHp(cell), r, c, layer }));
    return out;
  }

  // ---------- 地形 ----------
  // B.ter：每个像素的地面高度（土坡）、泥地区间、货箱。数据在 SA.TERRAINS；没有地形就是平地
  const MUD = T.MUD_SPEED;   // 泥地里的速度系数（按底盘）
  function terrainRng(seed = 1) {
    let state = (Number(seed) >>> 0) || 1;
    return () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function generatedTerrainDef(theme = 'mixed', seed = 1) {
    const rnd = terrainRng(seed), defs = {
      snow: { mud: [[350, 970]], surface: { track: 0.62, quad: 0.96, biped: 0.86 }, traction: { track: 0.55, quad: 1.08, biped: 0.92 } },
      mud: { mud: [[320, 980]], surface: { track: 0.58, quad: 0.9, biped: 0.82 }, traction: { track: 0.48, quad: 1.12, biped: 0.88 } },
      bridge: { upper: [{ x0: 300, x1: 980, h: 76 }], ramps: [{ x0: 220, x1: 300, h: 76 }, { x0: 980, x1: 1060, h: 76 }], bridge: true, bridgeLine: 250 },
      tunnel: { hills: [{ x: 640, w: 430, h: 32 }], roofs: [{ x0: 480, x1: 800, h: 108 }], tunnel: true },
      dual_highland: { hills: [{ x: 480, w: 210, h: 76 }, { x: 800, w: 210, h: 76 }], flags: [{ x: 390, side: 'p' }, { x: 890, side: 'e' }], dualHighland: true },
      highland: { hills: [{ x: 640, w: 430, h: 110 }], highland: true },
    };
    const base = defs[theme] || {};
    if (theme === 'mixed') {
      const peak = 44 + Math.round(rnd() * 55);
      base.hills = [{ x: 470 + Math.round(rnd() * 330), w: 270 + Math.round(rnd() * 160), h: peak }];
      base.mud = [[300, 490], [790, 990]];
      base.surface = { track: 0.72, quad: 0.94, biped: 0.88 };
      base.traction = { track: 0.7, quad: 1.05, biped: 0.94 };
    }
    const crates = [{ x: 310 + Math.round(rnd() * 120), w: 48, h: 64, hp: 60 }, { x: 880 + Math.round(rnd() * 120), w: 48, h: 48, hp: 42 }];
    const rocks = [{ x: 590, w: 64, h: 74 }, { x: 690, w: 64, h: 74 }];
    if (base.hills) {
      // 双峰之间留出一格射口。岩石宽度收进谷底平地，避免封住夺旗车从坡底瞄向峰顶的射线。
      const first = base.hills[0], last = base.hills[base.hills.length - 1];
      const left = Math.floor(first.x - first.w / 2), right = Math.ceil(last.x + last.w / 2);
        if (base.dualHighland) {
        const mid = (first.x + last.x) / 2;
        rocks[0].w = rocks[1].w = 40;
        rocks[0].x = mid - 32; rocks[1].x = mid + 32;
      } else {
          // 单峰保留原来的两岩间距。混合场顶台太窄时，分别退到两侧坡脚外。
          const half = rocks[0].w / 2, fits = first.w / 2 - SA.slopeRun(first.w) >= 50 + half;
          rocks[0].x = fits ? first.x - 50 : left - half;
          rocks[1].x = fits ? first.x + 50 : right + half;
      }
      // 箱底全宽落在外侧平地。岩箱间至少空一子格，避免同一列同时命中两件掩体。
      crates[0].x = Math.min(crates[0].x, Math.min(left, rocks[0].x - rocks[0].w / 2 - C) - crates[0].w / 2);
      crates[1].x = Math.max(crates[1].x, Math.max(right, rocks[1].x + rocks[1].w / 2 + C) + crates[1].w / 2);
    }
    return { name: theme, len: W, crates, rocks, ...base };
  }
  function makeTerrain(id, opts) {
    // 实机与模拟都在建场时查原战役编号。序战、前六场和重打沿用旧场，试驾选车不受车型牵连。
    const n = stageNumber(opts.stageKey);
    // 整座运转的刚性巨构只有活动面掌握轮廓，避免再按初始地基挖坑、重建出第二套标高。
    function mount(ter) {
      if (opts.openingDuel || n > 0 && n <= 6 || ter.def?.rigidDeck || !SA.TerrainDamage) return ter;
      // 只有地基真正挖开才通知管道。两种实弹触地和地雷共用这条回调，不借画面或监听器改变结果。
      const dig = ter.works?.climate.dig;
      return SA.TerrainDamage.attach(ter, !dig ? emit : (type, data) => {
        if (type === 'terrainDamage' && data.action === 'dig') dig(data);
        emit(type, data);
      }, terrainSweep);
    }
    // 新场保留折点，不把浮点坐标截到最近像素。旧坡、泥地及货箱仍走原采样。
    const field = opts.gauntlet ? SA.Gauntlet.terrain(id) : id;
    const profile = SA.Terrain?.create(field, W / 2, GROUND);
    if (profile) {
      const ter = { ...profile, mud: [], crates: [], props: [], upper: [], ramps: [], roofs: [], rocks: [], flags: [] };
      // 林场的树桩和原木也要接收弹着与轮压，仍沿用短场的边界和转角。
      if (profile.def.relief || profile.def.id === 'logging') ter.works = SA.TerrainWorks.create(ter, { span, modBox, damage, kill, emit, contact, isP, facesRight, human: isHuman,
        boxTime, cornerTime, hullSweep, sweep, stationShot, targetVehicle,
        mobTrace: (...args) => B?.mobs?.length ? B.mobSystem.trace(...args) : null,
        mobStrike: (m, amount, kind) => B.mobSystem.strike(m, amount, kind) });
      return mount(ter);
    }
    const requested = id && typeof id === 'object' ? id : null;
    const generated = requested?.generated || requested?.theme || (typeof id === 'string' && id.startsWith('generated:') ? id.slice(10) : null);
    const key = generated ? `generated:${typeof generated === 'string' ? generated : generated.theme || 'mixed'}` : id && typeof id === 'object' ? id.id : SA.TERRAINS[id] ? id : 'flat';
    const def = generated ? generatedTerrainDef(typeof generated === 'string' ? generated : generated.theme, requested?.seed || 1) : id && typeof id === 'object' ? id : SA.TERRAINS[key], len = def.len || W;
    const ground = new Float32Array(len + 1).fill(GROUND);
    let peak = GROUND;
    for (const hl of def.hills || [])
      for (let x = Math.max(0, Math.floor(hl.x - hl.w / 2)); x <= Math.min(len, Math.ceil(hl.x + hl.w / 2)); x++) {
        ground[x] -= SA.hillHeight(hl, x);
        peak = Math.min(peak, ground[x]);
      }
    const at = (x) => ground[Math.max(0, Math.min(len, Math.round(x)))];
    const crates = (def.props || def.crates || []).map(c => { const y1 = at(c.x); return { kind: c.kind || 'crate', x0: c.x - c.w / 2, x1: c.x + c.w / 2, y0: y1 - c.h, y1, hp: c.hp, max: c.hp, dead: false, shake: 0 }; });
    const rocks = (def.rocks || []).map(c => { const y1 = at(c.x); return { kind: 'rock', x0: c.x - c.w / 2, x1: c.x + c.w / 2, y0: y1 - c.h, y1, hard: true }; });
    const roofs = (def.roofs || []).map(c => ({ ...c, y: at((c.x0 + c.x1) / 2) - c.h }));
    return mount({ id: key, def, len, ground, peak, mud: def.mud || [], surface: def.surface || null, traction: def.traction || null, upper: def.upper || [], ramps: def.ramps || [], roofs, rocks, flags: def.flags || [], bridge: !!def.bridge, tunnel: !!def.tunnel, highland: !!def.highland, dualHighland: !!def.dualHighland, crates, props: crates });
  }
  // 作者目录只取得场地能力标志。用独立样场测地层，不触发机关、不泄露战局，也不依赖调试接口。
  function terrainSupportsSculpt(id, gauntlet) {
    return SA.TerrainDamage.hasLooseSoil(makeTerrain(id, { gauntlet }));
  }

  const groundAt = (x) => B?.ter?.at ? B.ter.at(x) :
    (B?.ter && x >= 0 && x <= B.ter.len ? B.ter.ground[Math.round(x)] : GROUND);
  const upperAt = (x) => {
    const ter = B?.ter; if (!ter) return null;
    if (ter.damage?.spans.length) return SA.TerrainDamage.upper(ter, x);
    const ramp = ter.ramps.find(r => x >= r.x0 && x <= r.x1);
    if (ramp) return groundAt(x) - ramp.h * (ramp.dir === -1 ? 1 - (x - ramp.x0) / Math.max(1, ramp.x1 - ramp.x0) : (x - ramp.x0) / Math.max(1, ramp.x1 - ramp.x0));
    const upper = ter.upper.find(r => x >= r.x0 && x <= r.x1);
    return upper ? groundAt(x) - upper.h : null;
  };
  // 视觉层只读取车辆所在路线层，不参与碰撞、弹道或规则结算。
  const surfaceAtLayer = (routeLayer, x) => routeLayer ? (upperAt(x) ?? groundAt(x)) : groundAt(x);
  const surfaceAt = (s, x) => surfaceAtLayer(!!s?.routeLayer, x);
  function chooseRoute(s) {
    if (!B?.ter?.upper?.length && !B?.ter?.ramps?.length) return;
    const ramp = B.ter.ramps.find(r => s.x >= r.x0 - VW / 2 && s.x <= r.x1 + VW / 2);
    if (!s.routeLayer && ramp && s.jumpHeld && s.dir && Math.abs(s.vx) > 1) s.routeLayer = 1;
    if (s.routeLayer && !upperAt(s.x + VW / 2) && !B.ter.ramps.some(r => s.x >= r.x0 - VW && s.x <= r.x1 + VW)) s.routeLayer = 0;
  }
  const crateAt = (x, y) => (B && B.ter ? B.ter.crates.findIndex(c => !c.dead && x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1) : -1);
  // 悬挂用未翻转的底盘，碰撞与场边用翻转后实际占用的范围。位移修正同步带走旋转支点。
  const flatSpan = (s) => (facesRight(s) ? [cellX(s, s.minCol), cellX(s, s.frontCol) + C] : [cellX(s, s.frontCol), cellX(s, s.minCol) + C]);
  const span = s => s.tippedSpan ? [s.x + s.tippedSpan[0], s.x + s.tippedSpan[1]] : flatSpan(s);
  function shiftSide(s, dx) { s.x += dx; s.pivX += dx; }
  // 在消解速度前只报告真实接触。持续推墙每帧只增加很小的速度，按车、材质和时间去重。
  // 声音、弹簧、镜头和顿帧均由表现层决定，战斗随机流不参与。
  function contact(s, kind, x, y, speed = Math.abs(s.vx)) {
    if (speed < 3 || s.dead) return;
    const last = s.lastContact;
    if (last?.kind === kind && B.t - last.t < 0.22 && speed <= last.speed * 1.5) return;
    s.lastContact = { kind, t: B.t, speed };
    emit('contact', { kind, x, y, speed, mass: s.mass, p: isP(s), unit: s.unitId, dir: Math.sign(s.vx) });
  }
  // 有场地边界时，按整车外沿限制中心位置。碰撞会再次推动车身，因此每帧碰撞后统一限位。
  function enforceBounds(s) {
    const bounds = B.bounds;
    if (!bounds || s.frontCol < 0) return;
    const [left, right] = span(s);
    if (left < bounds.left) { shiftSide(s, bounds.left - left); if (s.vx < 0) { contact(s, 'wall', bounds.left, pivY(s)); s.vx = 0; } }
    else if (right > bounds.right) { shiftSide(s, bounds.right - right); if (s.vx > 0) { contact(s, 'wall', bounds.right, pivY(s)); s.vx = 0; } }
  }

  // 正方形赛道沿行驶方向展开。车、飞弹、地雷、绳索和原地形都保留世界坐标，只把对手身后的
  // 空路转到车尾。两端保留机动余地，避免每转一次就把交战距离放大一倍或把对手移走。
  const AI_CORNER_LIMIT = 2;
  const canTurnAI = s => !B.ter?.def?.relief && !B.p.isAI && B.bounds && (s.events.corner || 0) < AI_CORNER_LIMIT && B.t >= (s.nextCorner || 0);
  function arenaCorner(dt) {
    const { p, e, cam, bounds } = B;
    // 长场两端都是实际尽头。即使玩家一直倒车，镜头和对手也留在同一幅图内。
    if (!bounds || !e || p.isAI || B.opening || B.ter?.def?.relief) return;
    if (cam.turn) {
      cam.turn.t = Math.min(1, cam.turn.t + dt / 1.05);
      if (cam.turn.t === 1) {
        cam.side = ((cam.side || 0) + cam.turn.step + 4) % 4;
        cam.turn = null;
      }
      return;
    }
    // 主动按住倒车才过弯。冲撞、后坐、失驱、起跳或两个方向一起按均不能代替玩家输入。
    const ready = s => canDrive(s) && !s.airDuration && !s.crouch && !s.jumpCharge && !offWheels(s);
    let step = 0;
    if (!B.ending && !p.dead && !e.dead) {
      if (p.dir < 0 && ready(p) && span(p)[0] <= bounds.left + 0.5) step = 1;
      else if (e.dir > 0 && ready(e) && canTurnAI(e)
        && span(e)[1] >= bounds.right - 0.5) step = -1;
    }
    cam.hold = step ? (cam.step === step ? cam.hold : 0) + dt : 0;
    cam.step = step;
    if (cam.hold < 0.48) return;
    const length = bounds.right - bounds.left;
    // 优先把对手身后的空地转到车尾。即便对手一直驻守远端，每转一面也至少留出半屏退路。
    const reach = W / CAMERA_ZMIN - 360;
    let left, right;
    if (step > 0) {
      right = Math.min(bounds.right, span(e)[1] + 4 * C);
      left = clamp(right - reach, bounds.left - W, bounds.left - W / 2);
    } else {
      left = Math.max(bounds.left, span(p)[0] - 4 * C);
      right = clamp(left + reach, bounds.right + W / 2, bounds.right + W);
      e.nextCorner = B.t + 12;
    }
    cam.hold = 0;
    cam.turn = { t: 0, edge: bounds.left, length, step };
    // 关卡边界可能被多场共用，改用本局的新对象。留在原处的路障在画面层随旧边退场。
    B.bounds = { left, right };
    // 场边与退路已改变，上一面的让路指令不再约束新一面的驻点。
    if (B.ter?.points) for (const s of [...B.allies, ...B.enemies]) s.coverMove = null;
    const driver = step > 0 ? p : e;
    driver.events.corner = (driver.events.corner || 0) + 1;
  }
  // 地形对速度的影响：泥地按底盘减速；上坡慢、下坡快（按车头车尾的高度差）
  function terrainK(s, dir) {
    if (!B.ter) return { top: 1, acc: 1, brake: 1, grip: 1 };
    if (s.support) {
      const road = s.support.road;
      if (!s.oil) return road;
      // 油膜不改脚轮的支承高度。换向和松油门时先滑行，离开油洼立即恢复原有路面。
      return { ...road, grip: road.grip * 0.72, acc: road.acc * 0.62, brake: 0.28, reverse: 0.24 };
    }
    const [L, R] = span(s), wd = Math.max(1, R - L);
    let mud = 0, junk = 0;
    for (const [a, b] of B.ter.mud) mud += Math.max(0, Math.min(R, b) - Math.max(L, a));
    for (const c of B.ter.crates) if (c.dead) junk += Math.max(0, Math.min(R, c.x1 + T.DEBRIS_SLOW_RADIUS) - Math.max(L, c.x0 - T.DEBRIS_SLOW_RADIUS));   // 碎木堆：谁开过去都慢一点
    const base0 = MUD[s.chassisId] || T.MUD_DEFAULT_SPEED, custom = B.ter.surface?.[s.chassisId];
    const base = Math.max(base0, s.buildBonuses?.mudSpeed || 0);
    const mk = (1 - (mud / wd) * (1 - (custom || base))) * (1 - Math.min(1, junk / wd) * T.DEBRIS_SLOW_FACTOR);
    const traction = B.ter.traction?.[s.chassisId] || 1;
    return { top: mk, acc: mk, brake: s.chassisId === 'track' && custom ? custom : 1, grip: traction }; // 坡阻已由牵引力方程计算，不在速度上重复处罚。
  }
  // 车身贴地 + 悬挂（见 49eb83a:docs/game-design.md §4.1）：上层车体是刚体，底盘每格两个接地点（履带的两组负重轮、腿式的两只脚）各自在行程内伸缩。
  // 车底是一条斜线，坡度 kw（世界里每往右 1px 往下多少 px）= 接地点下面地面的最小二乘拟合 × 主底盘的跟坡比例；
  // 车底放在各点的平均高度，避免超过上收行程。旧场在撞击件底部留 6px 余量，分段场按前伸刃口接地。
  // 画面上整车绕车底中点旋转 atan(kw)，每个接地点的伸缩存进 s.gnd 交给 renderVehicle
  function settle(s, dt) {
    // 钟锤抛起的车辆暂时卸载所有脚轮。桥面是平的，落地后再按新的水平位置选脚。
    const [L, R] = flatSpan(s), xc = (L + R) / 2;
    if (s.airDuration && s.chassisId !== 'biped' && B.ter?.works?.clock) {
      s.pivX = xc; s.support = s.runningGear = null; s.gnd = {};
      return;
    }
    const cr = SA.V.chassisRowOf(s.v);   // 底盘锚点行：履带 / 四足在 CH，真双足 2×4 在 ROWS-4
    const forward = s.frame.soles.length && s.tipAxis?.sign === -1;
    if (B.ter?.points && s.chassisId !== 'biped' && (!s.tip || forward || s.tipAxis?.terrain) && s.frame.nose) {
      const facing = facesRight(s) ? 1 : -1, origin = cellX(s, 0) + (facing < 0 ? C : 0);
      const { arm, height } = moments(s);
      const com = k => xc + (origin + facing * (s.frame.rear + arm) - xc + height * k) / Math.hypot(1, k);
      s.runningGear ||= SA.Terrain.chassis(s, cr);
      if (SA.Terrain.settle(s, B.ter, origin, facing, xc, com, GROUND, dt)) {
        if (s.landSpeed) {
          contact(s, 'land', xc, GROUND + s.yo, s.landSpeed);
          s.landSpeed = 0;
        }
        if (s.tipAxis?.terrain && !forward) {
          // 失去最后支点后无地面支反力。台沿不再拖住车尾；车架随重力下落。
          if (s.vy > 0 && s.support.air) { s.tipV = s.tip = 0; s.tipAxis = null; }
          else if (s.support.offset && Math.sign(s.support.offset) === -facing * s.tipAxis.sign)
            s.tipAxis.x = s.support.pivot;
        }
        if (s.tip) placeTipped(s);
        else { s.tipLift = 0; s.tippedSpan = null; }
        return;
      }
    }
    if (s.support) { s.support = null; s.runningGear = null; }
    const pts = [], rigid = [], row = s.v.body[cr];
    const same = (k, id) => k >= 0 && k < K.COLS && row[k] && row[k].id === id;
    for (let c = 0; c < K.COLS; c++) {
      const cell = row[c];
      if (!cell) continue;
      const m = SA.MODULES[cell.id], w = SA.fp(cell).w;
      let a0 = c, a1 = c;   // 同类底盘连续段（蜘蛛腿按它决定往前还是往后张）
      while (same(a0 - w, cell.id)) a0 -= w;
      while (same(a1 + w, cell.id)) a1 += w;
      if (m.susp && solidPart(s, cell)) SA.suspPts(cell.id, (c - a0) / w, (a1 - a0) / w + 1).forEach((px, i) => pts.push({ key: `${cr},${c}`, i, x: facesRight(s) ? cellX(s, c) + px : cellX(s, c) + C - px, up: m.susp.up, down: m.susp.down }));
      else if (SA.isRam(cell.id)) for (let k = 0; k < SA.fp(cell).w; k++) rigid.push(cellX(s, c + k) + HALF);
    }
    if (!pts.length) for (let x = L + T.SETTLE_FALLBACK_INSET; x <= R - T.SETTLE_FALLBACK_INSET; x += T.SETTLE_FALLBACK_STEP) pts.push({ x, up: 0, down: 0 });   // 底盘全毁：整车趴在地上
    for (const p of pts) p.y = surfaceAt(s, p.x);
    const n = pts.length, mx = pts.reduce((a, p) => a + p.x, 0) / n, my = pts.reduce((a, p) => a + p.y, 0) / n;
    let sxy = 0, sxx = 0;
    for (const p of pts) { sxy += (p.x - mx) * (p.y - my); sxx += (p.x - mx) ** 2; }
    const follow = (SA.MODULES[s.chassisId] && SA.MODULES[s.chassisId].susp || { follow: 1 }).follow;
    // 旧场也复用接地点拟合出的坡度，不用仍在回正的车身角度给平地加速。
    s.floorSlope = sxx ? sxy / sxx : 0;
    const kT = clamp(s.floorSlope * follow, -T.SETTLE_TILT_MAX, T.SETTLE_TILT_MAX);
    s.kw = (s.kw || 0) + (kT - (s.kw || 0)) * Math.min(1, dt * T.SETTLE_TILT_RESPONSE);
    const rel = (x, y) => y - s.kw * (x - xc);   // 地面相对车底线的高度
    for (const p of pts) p.r = rel(p.x, p.y);
    const lo = Math.max(...pts.map(p => p.r - p.down));
    let hi = Math.min(...pts.map(p => p.r + p.up));
    for (const x of rigid) hi = Math.min(hi, rel(x, surfaceAt(s, x)) + T.SETTLE_RIGID_CLEARANCE);
    const mean = pts.reduce((a, p) => a + p.r, 0) / n, want = lo <= hi ? clamp(mean, lo, hi) : hi;
    s.pivX = xc;
    s.yo = (s.yo || 0) + (want - GROUND - (s.yo || 0)) * Math.min(1, dt * T.SETTLE_HEIGHT_RESPONSE);
    const cs = Math.cos(Math.atan(s.kw)), py = GROUND + s.yo;
    // 按车身这一刻的真实高度检查悬挂行程。刚炸空、还没落地的脚不受地热，也不给桥墩增加载荷。
    if (B.ter.damage || B.ter.works?.motion) {
      const contacts = s.floorContacts = pts.filter(p => (p.r - py) * cs <= p.down + 0.01);
      for (const p of contacts) p.load = 1 / contacts.length;
    }
    s.gnd = {};
    for (const p of pts) if (p.key) (s.gnd[p.key] = s.gnd[p.key] || [0, 0])[p.i] = clamp((p.r - py) * cs, -p.up, p.down);
    if (s.tip) placeTipped(s);
    else { s.tipLift = 0; s.tippedSpan = null; }
  }
  // 质量矩以最末段履带接地边为原点。钢架、装甲和侧挂件按实际自重计入，存水按各罐容量分摊。
  // 只在装车或战损刷新时重建轮廓。水消耗时按剩余比例对一阶矩和转动惯量插值。
  function supportFrame(s) {
    const hull = [], dry = [0, 0, 0], water = [0, 0, 0];
    let rear = K.COLS * C, nose = 0;
    SA.V.each(s.v, (cell, r, c) => {
      if (!solidPart(s, cell)) return;
      const f = SA.fp(cell), x = c * C, h = (K.ROWS - r) * C, w = f.w * C, d = f.h * C;
      const m = SA.modForVehicle(cell, s.v);
      if (m.layer === 'chassis') { rear = Math.min(rear, x); nose = Math.max(nose, x + w); }
      hull.push({ x, w, h, d, id: cell.id });   // 外伸的侧挂也不能穿地或伸出边界。
      const cx = x + w / 2, cy = h - d / 2, i = cx * cx + cy * cy + (w * w + d * d) / 12;
      const kg = SA.weightOf(cell);
      dry[0] += kg * cx; dry[1] += kg * cy; dry[2] += kg * i;
      if (m.water) { water[0] += m.water * cx; water[1] += m.water * cy; water[2] += m.water * i; }
    });
    if (!nose) rear = s.minCol * C;
    // 仅取底排向车头伸出的固定撞击件。挂在炮塔上的尖端不能替履带提供支撑。
    const soles = [];
    if (B?.ter?.points && s.chassisId === 'track' && s.rams && nose) for (const b of hull) {
      if (b.x < nose || b.h !== b.d || !ramSoles[b.id]) continue;
      b.sole = ramSoles[b.id];
      for (const [dx, height] of b.sole) soles.push({ x: b.x + dx, height, first: dx === 0 });
    }
    // 四足的铲斗装在车头底排时，刃口随铰点转动。上层铲斗、旧场和履带继续用原来的安装方式。
    let bucket;
    if (B?.ter?.points && s.chassisId === 'quad' && s.rams && nose) {
      const box = hull.find(b => b.id === 'bucket' && b.x === nose && b.h === b.d);
      if (box) {
        box.sole = ramSoles.bucket;
        const cell = s.v.body[K.ROWS - 2][nose / C];
        bucket = { x: nose, y: (K.ROWS - 1) * C, cell, angle: s.frame?.bucket?.cell === cell ? s.frame.bucket.angle : 0,
          soles: box.sole.map(([dx, height]) => ({ x: nose + dx, height, first: dx === 0 })) };
      }
    }
    return { rear, nose, hull, dry, water, soles, bucket, height: hull.reduce((h, p) => Math.max(h, p.h), 0) };
  }
  function moments(s) {
    const { rear, dry, water } = s.frame, fill = s.waterMax ? s.water / s.waterMax : 0;
    const mean = k => (dry[k] + fill * water[k]) / (1000 * s.mass);
    const x = mean(0);
    return { arm: Math.max(1, x - rear), height: mean(1), inertia: Math.max(C * C, mean(2) - 2 * rear * x + rear * rear) };
  }

  // 铲尖行程和履带附着力共同限制能做的功。按每公斤折算为重心能升高的像素，
  // 与绕后支点翻过最高点所需的高度差比较。宽履带的同一行程只能转过更小的角度。
  function scoopLimit(a, d, speed) {
    const { arm, height, inertia } = moments(d), span = Math.max(C, d.frame.nose - d.frame.rear);
    const g = SA.Phys.GRAVITY / SA.Phys.PX_M, ratio = a.mass / d.mass;
    const angle = d.tip - (d === B?.p ? 1 : -1) * Math.atan(d.kw || 0);
    const rise = angle >= Math.atan2(arm, height) ? 0 : Math.hypot(arm, height) - height * Math.cos(angle) - arm * Math.sin(angle);
    const grip = Math.min(1.05, 0.48 * ratio);
    const stroke = Math.min(32, 0.62 * span);
    const work = grip * stroke + Math.min(0.45 * stroke, speed * speed / (2 * g) * ratio * 0.36);
    // 低平车在越过支点之前就会从斜铲上滑下，余下推力消耗在履带打滑上。
    const travel = Math.min(work, (arm * stroke / span) * 1.35);
    return { omega: Math.sqrt(2 * g * travel / inertia), stable: rise > travel, grip, rise, travel };
  }
  // 商赛试装按满水和干车各算一次：以水平齐射的总角冲量估算，给悬挂和坡度留余量。
  function stableVolley(v, stats) {
    const frame = supportFrame({ v });
    let kick = 0;
    SA.V.each(v, (cell, r) => {
      const m = SA.modForVehicle(cell, v);
      if (m.kick && SA.isGun(cell.id)) kick += T.RECOIL_PITCH * m.kick * Math.min(1, m.kick / M.cannon.kick)
        * ((K.ROWS - r) * C - (m.piv?.[1] ?? HALF));
    });
    return [0, stats.water].every(water => {
      const mass = (stats.weight - stats.water + water) / 1000;
      const { arm, height, inertia } = moments({ frame, water, waterMax: stats.water, mass });
      const rise = Math.hypot(arm, height) - height;
      return arm > C * 0.4 && arm < frame.nose - frame.rear &&
        (kick / mass) ** 2 < 1.6 * inertia * rise * SA.Phys.GRAVITY / SA.Phys.PX_M;
    });
  }
  // 商业签也按实车满水质量和同一铲程估算；没有低位铲口或对手前缘没有履带时不派此任务。
  function canScoopOver(player, enemy) {
    const support = v => {
      const stats = SA.V.stats(v, { deferHeat: true });
      const s = { v, water: stats.water, waterMax: stats.water, mass: stats.weight / 1000, tip: 0 };
      s.frame = supportFrame(s);
      const row = SA.V.occ(v, 'body')[K.ROWS - 1];
      s.front = row.findLast(o => o && alive(o.cell));
      return s;
    };
    const a = support(player), d = support(enemy);
    if (a.front?.cell.id !== 'bucket' || a.front.r !== K.ROWS - 2 || d.front?.cell.id !== 'track' ||
        a.mass < d.mass * T.SCOOP_MASS_RATIO) return false;
    // 给阻尼、悬挂和推举时已消耗的功留出余量。
    const { rise, travel } = scoopLimit(a, d, 0);
    return rise < travel * 0.65;
  }

  // 撞击件朝下的固定轮廓，以安装面为横向起点，高度从零件底边向上量。
  // 撞角的斜刃、铲斗的滑靴能托住前倾的车身。活动锤头和悬空尖端不算平底。
  const ramSoles = {
    spike: [[0, 4], [6, 4], [40, 10], [47, 14]],
    bucket: [[0, 4], [6, 4], [14, 1], [30, 1], [46, 4]],
    piston: [[0, 4], [24, 4]],
  };

  // 翻起后逐件投影矩形的四角，车尾悬挑、炮塔先着地时把支点抬高。姿态同时用于射击和反查命中。
  function placeTipped(s) {
    const dir = facesRight(s) ? 1 : -1, rear = s.tipAxis?.x ?? s.frame.rear, hull = s.frame.hull;
    s.pivX = dir > 0 ? s.x + PADX + rear : s.x + VW - PADX - rear;
    const a = tiltOf(s), co = Math.cos(a), si = Math.sin(a), py = GROUND + s.yo;
    let left = Infinity, right = -Infinity, lift = -Infinity;
    const forward = s.frame.soles.length && s.tipAxis?.sign === -1;
    const pin = s.tipAxis;
    for (const box of hull) {
      const hinge = box.sole && s.frame.bucket;
      const sole = forward && box.sole || hinge;
      for (let i = 0; i < 4; i++) {
        let u = box.x + (i & 1 ? box.w : 0), y = (i & 2 ? box.d : 0) - box.h;
        if (hinge) {
          [u, y] = SA.Terrain.bucketPoint(hinge, u, y + K.ROWS * C);
          y -= K.ROWS * C;
        }
        const x = dir * (u - rear);
        const wx = s.pivX + x * co - y * si;
        left = Math.min(left, wx); right = Math.max(right, wx);
        if (sole && i >= 2) continue;
        // 翘起时履带两个空角只限制车宽，承重仍从首末负重轮的切点算起。
        const shift = forward && box.id === 'track' && i >= 2 ? dir * (i & 1 ? -3 : 5) : 0;
        const rise = py + (x + shift) * si + y * co - groundAt(wx + shift * co);
        lift = Math.max(lift, rise);
      }
    }
    // 四足翻起时保留铰点角度，刃口仍可能先于车架碰到坡顶，不能把它当成负重轮。
    if (s.frame.bucket) {
      const shoe = SA.Terrain.soleContact(s, B.ter, dir, s.pivX, rear, co, si);
      lift = Math.max(lift, py - shoe.level);
    }
    if (forward) {
      // 车架已绕前轮旋转，尖峰仍可能从两只负重轮之间顶住腹板，不能只验外框四角。
      const up = M.track.susp.up;
      for (const p of B.ter.points) {
        const along = (p.x - s.pivX) * co + (p.y - py + lift) * si;
        const local = rear + dir * along;
        if (local < s.frame.rear || local > s.frame.nose || co <= 0) continue;
        lift = Math.max(lift, py - p.y + ((p.x - s.pivX) * si - up) / co);
      }
      // 滑靴压地后，按悬挂卸去的行程连续转移载荷，避免在前轮和刃口间逐帧切换。
      const shoe = SA.Terrain.soleContact(s, B.ter, dir, s.pivX, rear, co, si);
      const extra = py - shoe.level - lift;
      pin.brace = null;
      if (extra > 0) {
        pin.brace = { x: shoe.local, world: shoe.x, height: shoe.height, load: Math.min(1, extra / up) };
        lift += extra;
      }
    }
    // 绕边缘倾转时，低侧车轮或脚掌会在车体外框之前再次着地。将可达触点投影
    // 到当前刚体姿态，取倾倒方向上最远的真实支反力，不让原来悬空的一排提供虚假支撑。
    if (pin?.terrain && !forward && s.support) {
      const susp = M[s.chassisId].susp;
      pin.returnArm = 0;
      for (const p of s.support.points) {
        if (p.swing || p.wait) continue;
        const local = p.spec ? rear + dir * (p.x - s.pivX) * Math.hypot(1, s.kw) : p.local;
        const arm = pin.sign * (rear - local);
        if (!(arm > Math.max(1, pin.returnArm))) continue;
        const dx = dir * (local - rear);
        const space = groundAt(s.pivX + dx * co) - (py - lift + dx * si);
        if (space <= susp.down && space >= -susp.up) {
          // 脚跟或脚趾贴地时，压力中心可随恢复力矩外移到掌沿。
          pin.returnArm = arm + (p.spec?.r || 0);
        }
      }
    }
    s.tippedSpan = hull.length ? [left - s.x, right - s.x] : null;
    s.tipLift = hull.length ? lift : 0;
    if (forward) s.support = null;
    if (forward && co > 0 && s.runningGear?.wheels.length) {
      const m = moments(s), mass = s.pivX + dir * (s.frame.rear + m.arm - rear) * co + m.height * si;
      SA.Terrain.bracedTrack(s, B.ter, dir, py - lift, co, si, mass);
    }
  }

  // 检查车尾是否紧贴场地路障、活货箱或陡坡，被阻拦物撑住时极难被硬顶翻过去。
  function rearBraced(s, hardStop = false) {
    if (!s || s.frontCol < 0) return false;
    const dir = facesRight(s) ? 1 : -1, [left, right] = span(s);
    const rearX = dir > 0 ? left : right;
    if (B?.bounds) {
      if (dir > 0 && rearX <= B.bounds.left + 12) return true;
      if (dir < 0 && rearX >= B.bounds.right - 12) return true;
    }
    if (B?.ter?.crates) {
      for (const c of B.ter.crates) {
        if (c.dead || c.y1 - c.y0 < 18) continue;
        if (dir > 0 && c.x1 <= rearX + 6 && rearX - c.x1 <= 16) return true;
        if (dir < 0 && c.x0 >= rearX - 6 && c.x0 - rearX <= 16) return true;
      }
    }
    // 分段坡面只能连续抵消倾倒力矩，车身转过坡口时不能像竖直路障一样把角度锁回去。
    // 翻起后外框的后沿可能在高悬的炮塔上，用底盘后下角的真实位置比较后方坡高。
    if (B?.ter?.points) {
      if (hardStop) return false;
      if (s.tippedSpan && s.frame.nose) {
        const rear = s.pivX + dir * (s.frame.rear - (s.tipAxis?.x ?? s.frame.rear));
        const [x, y] = toWorld(s, rear, pivY(s));
        return groundAt(x - dir * C) < y - 9;
      }
    }
    if (B?.ter && groundAt(rearX - dir * 24) < groundAt(rearX) - 9) return true;
    return false;
  }
  // 被推方主动倒车卸力或身后有阻拦物撑住时，大幅抵消推翻力矩。
  function pushResistance(a, d) {
    const dir = facesRight(a) ? 1 : -1;
    let factor = 1;
    if (rearBraced(d)) factor *= 0.22;
    if (d.dir === dir && canDrive(d) && !d.dead) factor *= 0.35;
    return factor;
  }
  // 坡面支反力的水平分量压住硬岩。岩壁只能在实际接触高度抵消朝向它的力矩。
  // 这里将反力矩除以重力，得到可抵消的水平力臂。平地、反向和失载均无此支撑。
  function rockArm(s, sign) {
    const stop = s.rockBrace, h = s.support;
    if (!stop || stop.p.dead || !stop.p.hp || !h || h.air || stop.dir !== sign || sign * s.kw <= 0) return 0;
    return Math.max(0, groundAt(h.edge) - stop.y) * Math.abs(s.kw);
  }
  // 重心越出实承区时，重力绕最后一只脚或负重轮产生角加速度。短暂换脚可由悬挂吃掉；
  // 一端抬升超过上收行程后交给原倾覆、失驱和判负流程，正反两端均绕真实支点旋转。
  function loseSupport(s, dt) {
    const h = s.support;
    if (!h?.offset || s.tip || s.tipV || s.dead) { s.lean = null; return; }
    const dir = Math.sign(h.offset), excess = Math.abs(h.offset) - rockArm(s, dir);
    if (excess <= 0) { s.lean = null; return; }
    const sign = dir * (facesRight(s) ? -1 : 1);
    if (s.lean?.sign !== sign) s.lean = { sign, angle: 0, speed: 0 };
    const m = moments(s), arm = m.arm + s.frame.rear - h.pivot;
    const inertia = Math.max(C * C, m.inertia - m.arm ** 2 + arm ** 2);
    s.lean.speed += dt * SA.Phys.GRAVITY / SA.Phys.PX_M * excess / inertia;
    s.lean.angle += dt * s.lean.speed;
    // 前伸滑靴可能在整车抬起一个行程以前就碰到地面，不能把这段小角度积攒到同一帧释放。
    if (!(sign < 0 && s.frame.soles.length) && (s.frame.nose - s.frame.rear) * s.lean.angle < M[s.chassisId].susp.up) return;
    // 车轮正离开高台且重心下方已经悬空时，剩余水平动量先带车驶出台沿。
    // 停在边上的悬挑车、遭强掀的车仍按实际支点受力。
    if (h.offset * s.vx > 0 && Math.abs(s.vx) > 8 && groundAt(h.com) - pivY(s) > C) {
      s.lean = null;
      return;
    }
    s.tipAxis = { x: h.pivot, sign, terrain: true };
    s.tip = s.lean.angle; s.tipV = s.lean.speed; s.lean = null;
  }

  // 前倾时角速度正向指向车头下压，铲举、顶推、水平后坐的抬头冲量要反向抵消它。
  // 只有继续加速倾倒的那部分才可计入翻覆归因。落回底盘时仍由原流程统一清零。
  function pitchImpulse(s, omega, cause) {
    const change = (s.tipAxis?.sign ?? 1) * omega;
    s.tipV += change;
    if (change > 0) s[cause] = (s[cause] || 0) + change;
  }

  // 撞角接地时支点随轮载连续转移。重力与炮架冲量共用这根轴和它的转动惯量。
  function pitchAxis(s) {
    const pin = s.tipAxis, brace = pin.brace;
    return brace ? { x: pin.x + (brace.x - pin.x) * brace.load, height: brace.height * brace.load }
      : { x: pin.x, height: 0 };
  }
  function pitchMoments(s) {
    const m = moments(s);
    if (!s.tipAxis) return m;
    const axis = pitchAxis(s);
    const arm = s.tipAxis.sign * (m.arm + s.frame.rear - axis.x), height = m.height - axis.height;
    const inertia = Math.max(C * C, m.inertia - m.arm ** 2 + arm ** 2 + (height ** 2 - m.height ** 2));
    return { arm, height, inertia };
  }

  // 默认车头抬升为正。重心还在支点内时重力帮它落回去，越过支点后重力反过来加速倒下。
  // 短暂翘头仍能落回履带。完全侧倒时车轮失去接地能力，按失能判负，不再自动扶正。
  function rockChassis(s, dt) {
    if (s.support) loseSupport(s, dt);
    if (!s.dead && (s.tip || s.tipV)) {
      const { arm, height, inertia } = pitchMoments(s);
      const sign = s.tipAxis?.sign ?? 1;
      // 滑靴和悬挂共同着地时，阻尼吸收压缩与回弹的角动量。
      if (s.tipAxis?.brace) s.tipV *= Math.exp(-dt * T.SETTLE_TILT_RESPONSE);
      const gravity = SA.Phys.GRAVITY / SA.Phys.PX_M;
      const angle = s.tip - sign * (facesRight(s) ? 1 : -1) * Math.atan(s.kw || 0);
      // 支点转移到再次着地的低侧。双侧接地时悬挂耗散角速度，重力矩可自然反向。
      const wall = s.tipAxis?.terrain ? rockArm(s, -sign * s.facing) : 0;
      const reach = (s.tipAxis?.returnArm || 0) + wall;
      if (reach) {
        // 两侧重新承重时，压缩的悬挂与地面反力共同把车架送回拟合姿态。
        // 只有低侧触地且支撑区已包住质心才施加回正弹力，单边悬挑仍由重力矩决定。
        if (s.support.stable) s.tipV -= dt * T.SETTLE_TILT_RESPONSE ** 2 * s.tip;
        s.tipV *= Math.exp(-dt * T.SETTLE_TILT_RESPONSE);
      }
      s.tipV += dt * gravity * (height * Math.sin(angle) - (arm + reach) * Math.cos(angle)) / inertia;
      // 车尾顶到后方墙/货箱等阻拦物时，支撑反力抵住倾斜，避免被硬顶翻倒。
      if (sign > 0 && s.tip > 0.08 && rearBraced(s)) {
        s.tipV -= dt * Math.min(4.2, 1.4 + s.tip * 3.6);
        if (s.tipV > 0) s.tipV *= Math.exp(-3.2 * dt);
      }
      s.tipV *= Math.exp(-0.38 * dt);
      s.tip = Math.max(0, s.tip + s.tipV * dt);
      if (sign > 0 && s.tip > 0.62 && rearBraced(s, true)) { s.tip = 0.62; if (s.tipV > 0) s.tipV = 0; }
      // 落地后清掉这次抬头的来源。只用正向角冲量归因，不影响实际角速度。
      if (!s.tip && s.tipV < 0) contact(s, 'land', s.pivX, pivY(s), -s.tipV * (s.frame.nose - s.frame.rear));
      if (!s.tip) { s.tipAxis = null; s.tipV = s.scoopLift = s.recoilLift = s.impactLift = 0; }
      if (s.tip >= Math.PI / 2) {
        s.tip = Math.PI / 2; s.tipV = 0;
        s.events.tipped = 1;
        kill(s, SA.Config.text('battle_topple'));
        B.shake = Math.max(B.shake, 7);
        const x = facesRight(s) ? span(s)[0] : span(s)[1], y = groundAt(x);
        emit('ram', { x, y, ma: s.mass, mb: s.mass, speed: 70, kinds: [], p: isP(s), topple: true });
        effects()?.toppleDust(x, y);
      }
    }
  }
  const offWheels = s => s.tip > 0.45;
  // 坡上前撑时，带载的履带仍可倒出。开火、换面和冲撞沿用原来的倾角限制。
  const lostGrip = s => offWheels(s) && !(s.tipAxis?.brace && s.support?.coverage > 0);
  // 坡度与刚体翻转共同构成姿态；平放坐标和世界坐标的正反变换共用同一角度与支点。
  const tiltOf = (s) => Math.atan(s.kw || 0) - (facesRight(s) ? 1 : -1) * (s.tipAxis?.sign ?? 1) * s.tip;
  const poseOffset = (s) => (s.chassisId === 'biped' ? 24 * s.crouch - s.airHeight
    : s.airDuration && B.ter?.works?.clock ? -s.airHeight : 0) - s.tipLift
    + (s.immersion ? 380 * s.immersion ** 2 : 0);
  const pivY = (s) => GROUND + (s.yo || 0) + poseOffset(s);
  function toWorld(s, x, y) {
    const a = tiltOf(s);
    if (!a || s.pivX == null) return [x, y];
    const dx = x - s.pivX, dy = y - pivY(s), c = Math.cos(a), n = Math.sin(a);
    return [s.pivX + dx * c - dy * n, pivY(s) + dx * n + dy * c];
  }
  function toFlat(s, x, y) {
    const a = tiltOf(s);
    if (!a || s.pivX == null) return [x, y];
    const dx = x - s.pivX, dy = y - pivY(s), c = Math.cos(a), n = Math.sin(a);
    return [s.pivX + dx * c + dy * n, pivY(s) - dx * n + dy * c];
  }
  // 车头抬起的角度（度，两边都是「抬头为正」）：瞄准和出膛方向要加上它
  const pitchOf = (s) => (facesRight(s) ? -1 : 1) * tiltOf(s) * 180 / Math.PI;
  // 货箱挨打 / 被碾：一抖、飞木屑，打烂了就散成一地碎木。crush = 被车碾（每帧都有，不飘数字，木屑少一点）
  function hitCrate(k, dmg, crush) {
    const c = B.ter.crates[k];
    if (!c || c.dead) return;
    c.hp -= dmg;
    c.shake = 0.2;
    const x = (c.x0 + c.x1) / 2, y = (c.y0 + c.y1) / 2;
    effects()?.crateHit(c, x, y, dmg, crush);
    if (c.hp <= 0) {
      c.dead = true;
      emit('terrain', { action: 'break', kind: 'crate', force: 1, x, y });
      effects()?.crateBreak(c, x, y);
      B.shake = Math.max(B.shake, 4);
    }
  }

  // ---------- 坐标 ----------
  const isP = (s) => s?.side === 'p' || s === B.p;
  // 车身局部 +X 指向车头。炮塔自身的安装方向再相对这条轴换算。
  const facesRight = car => car.facing > 0;
  // 换边回放让同一套手动扳机、收圈和松手规则跟随驾驶席。正式对局仍只认玩家首车。
  const isHuman = s => s === B.p && !s.isAI || (!SA.RELEASE && B.replaySeat === s && !!B.replayDriver);
  // 多车战斗的阵营查询统一从数组读取，旧 1v1 仍回退到首车别名。
  const sideVehicles = s => s?.side === 'p' ? (B?.allies || [B?.p].filter(Boolean)) : (B?.enemies || [B?.e].filter(Boolean));
  const opposingVehicles = s => s?.side === 'p' ? (B?.enemies || [B?.e].filter(Boolean)) : (B?.allies || [B?.p].filter(Boolean));
  const teamDefeated = side => sideVehicles(side).length > 0 && sideVehicles(side).every(v => v.dead);
  const teamAlive = side => sideVehicles(side).some(v => v && !v.dead);
  const teamDamage = side => sideVehicles(side).reduce((sum, v) => sum + (v.dealt || 0), 0);
  // 每帧目标查询只需最近一辆存活车辆。线性扫描避免 filter / sort 产生短生命周期数组。
  const targetVehicle = s => {
    const list = opposingVehicles(s);
    const sx = frontEdge(s);
    // 两侧同时有敌车时，掉头后先让所选炮组接敌。没有同向目标仍保留最近车供碰撞和观察。
    const gun = list.length > 1 && s === B.p && s.facing !== s.spawnFacing &&
      s.weapons.find(w => !w.blocked && weaponGroup(w) === s.sel);
    const direction = gun && weaponDirection(s, gun);
    let first = null;
    let nearest = null;
    let nearestDistance = Infinity;
    let ahead = null;
    let aheadDistance = Infinity;
    for (let i = 0; i < list.length; i++) {
      const vehicle = list[i];
      if (!vehicle) continue;
      if (!first) first = vehicle;
      if (vehicle.dead) continue;
      const distance = Math.abs(frontEdge(vehicle) - sx);
      if (distance < nearestDistance) {
        nearest = vehicle;
        nearestDistance = distance;
      }
      if (direction && direction * (vehicle.pivX - s.pivX) > 0 && distance < aheadDistance) {
        ahead = vehicle;
        aheadDistance = distance;
      }
    }
    return ahead || nearest || (B.gauntlet ? null : first);
  };
  const projectileTargets = (s, preferred, weapon) => {
    const list = opposingVehicles(s).filter(v => v && !v.dead);
    // 预告车尚未落位。高抛与直射都按实际轨迹碰撞在场敌车，不得越过前车锁后车。
    if (B.gauntlet) return list;
    const dir = facesRight(s) ? 1 : -1;
    list.sort((a, b) => dir * (frontEdge(a) - frontEdge(b)));
    return list.length ? list : (preferred ? [preferred] : []);
  };
  // 地标火力沿用炮弹的扫掠、掩体、溅射和归属。炮手没有消耗本车弹药，也不触发车载武器的开火技能。
  function stationShot(from, id, x, y, vx, vy, g) {
    if (B.gauntlet?.quiet) return;
    const to = targetVehicle(from), weapon = M[id];
    if (!to && !B.mobSystem) return;
    B.shots.push({ x, y, vx, vy, g, originX: x, originY: y, from, to, weapon, weaponCell: { id },
      targets: projectileTargets(from, to, weapon), dmg: weapon.dmg, delay: 0, big: true, station: true });
    if (id === 'cannon_giant') {
      B.shake = Math.max(B.shake, 5);
      emit('fire', { p: isP(from), x, y, angle: Math.atan2(vy, vx), id, shell: true });
    }
  }
  // 按实际部署顺序区分接触的左右，掉头只改变受击面。压轴车截在主僚之间时，每一对都有各自的次序。
  function enemyOnLeft(ally, enemy) {
    const side = enemy.formationSides?.get(ally.unitId) || enemy.spawnSide;
    return side === 'left';
  }

  function preventCrossSideOverlap() {
    const allies = B.allies || [B.p].filter(Boolean), enemies = B.enemies || [B.e].filter(Boolean);
    if (allies.length === 1 && enemies.length === 1) return;
    for (const a of allies) for (const e of enemies) {
      if (!a || !e || a.dead || e.dead || a.frontCol < 0 || e.frontCol < 0) continue;
      if (enemyOnLeft(a, e)) continue;  // 左侧接触已按该车对的顺序反向分离。
      const overlap = span(a)[1] - span(e)[0];
      if (overlap <= 0) continue;
      const total = Math.max(0.1, a.mass + e.mass);
      shiftSide(a, -overlap * e.mass / total);
      shiftSide(e, overlap * a.mass / total);
      if (a.vx > e.vx) a.vx = e.vx = (a.mass * a.vx + e.mass * e.vx) / total;
    }
  }   // 数值自测时玩家这一侧也交给 AI
  const cellX = (s, c) => (facesRight(s) ? s.x + PADX + c * C : s.x + VW - PADX - (c + 1) * C);
  const weaponGroup = w => w.group || SA.V.groupKey(w.cell);
  const groupHas = (s, group, id) => s.weapons.some(w => weaponGroup(w) === group && w.cell.id === id);
  const weaponDirection = (car, weapon) => car.facing * SA.V.facingOf(weapon.cell);
  const cellY = (r, s) => {
    const base = VY + (s ? (s.yo || 0) + poseOffset(s) : 0) + r * C;
    if (!s || s.chassisId !== 'biped' || r < bipedLegStart(s)) return base;
    return base - (r - bipedLegStart(s)) * C * legCompression(s);
  };   // s.yo：车被地形抬高 / 压低的量（负 = 抬高）
  const frontEdge = (s) => s.tippedSpan ? span(s)[facesRight(s) ? 1 : 0] :
    (facesRight(s) ? cellX(s, s.frontCol) + C : cellX(s, s.frontCol));
  // 模块在世界里的包围盒（敌方镜像：锚点列在世界里是最右边那一列）
  function modBox(s, r, c, reference) {
    const id = typeof reference === 'string' ? reference : reference.id;
    const f = SA.fp(reference), x0 = facesRight(s) ? cellX(s, c) : cellX(s, c + f.w - 1);
    // 前铲的接触边、命中特效和断件都要跟随铰点。其余模块保持原来的中心投影。
    const hinge = s.frame?.bucket;
    if (hinge && id === 'bucket' && c * C === hinge.x && r === K.ROWS - 2) {
      const dir = facesRight(s) ? 1 : -1, a = tiltOf(s) - dir * hinge.angle;
      const [u, v] = SA.Terrain.bucketPoint(hinge, hinge.x + C, hinge.y);
      const [cx, cy] = toWorld(s, cellX(s, 0) + (dir < 0 ? C : 0) + dir * u, cellY(0, s) + v);
      const half = C * (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)));
      return { x0: cx - half, x1: cx + half, y0: cy - half, y1: cy + half };
    }
    // 车身倾斜时模块中心跟着转（包围盒大小不变，够画角框、军衔杠、特效用）
    const height = cellY(r + f.h, s) - cellY(r, s);
    const [cx, cy] = toWorld(s, x0 + f.w * C / 2, cellY(r, s) + height / 2);
    return { x0: cx - f.w * C / 2, x1: cx + f.w * C / 2, y0: cy - height / 2, y1: cy + height / 2 };
  }
  function modCenter(s, layer, r, c) {
    const cell = s.v[layer][r][c], b = modBox(s, r, c, cell || 'armor_heavy');
    return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  }
  // 真双足的腿区从胯锚点下两行开始；按载具实际锚点取值，避免把普通底盘的 CH 当成固定分界。
  const bipedLegStart = (s) => (SA.V.bipedOf && SA.V.bipedOf(s.v) ? SA.V.bipedOf(s.v).r + 2 : SA.V.CH);
  // 蹲姿把腿区高度压成一半；空中收腿同样使用这份几何，炮口、瞄准和命中共用。
  const legCompression = (s) => s.chassisId === 'biped' ? Math.max(s.crouch, s.tuck) * 0.5 : 0;
  // 世界坐标 → 子格
  function cellAt(s, x, y) {
    if (!s) return null; // 空敌时准星、预览与自由炮弹仍可检测地形。
    [x, y] = toFlat(s, x, y);   // 先转回车身平放时的坐标
    let localY = y - VY - (s.yo || 0) - poseOffset(s);
    const hinge = s.frame?.bucket;
    if (hinge?.angle) {
      const u = facesRight(s) ? x - s.x - PADX : s.x + VW - PADX - x;
      const [bx, by] = SA.Terrain.bucketPoint(hinge, u, localY, true);
      const inside = (px, py) => px >= hinge.x && px < hinge.x + 2 * C && py >= hinge.y - C && py < hinge.y + C;
      if (inside(bx, by)) return { r: Math.floor(by / C), c: Math.floor(bx / C) };
      if (inside(u, localY)) return null;
    }
    const legY = bipedLegStart(s) * C;
    if (s.chassisId === 'biped' && localY >= legY) localY = legY + (localY - legY) / (1 - legCompression(s));
    const r = Math.floor(localY / C);
    const c = facesRight(s) ? Math.floor((x - s.x - PADX) / C) : Math.floor((s.x + VW - PADX - x) / C);
    return r >= 0 && r < K.ROWS && c >= 0 && c < K.COLS ? { r, c } : null;
  }
  // 射线查询只返回能吃弹的实物。镂空框架保留实体占格与支撑，直击、贯穿、预览和水束都从孔中穿过。
  function modAt(s, layer, r, c) {
    const o = (layer === 'side' ? s.occS : s.occ)[r][c];
    if (o?.cell.id === 'open_frame') return null;
    if (o && o.cell.id === 'biped' && layer === 'body' && (r >= bipedLegStart(s) ? s.bipedLegDead : s.bipedHipDead)) return null;
    return o && solidPart(s, o.cell) ? { layer, r: o.r, c: o.c, hitR: r, hitC: c, zone: o.cell.id === 'biped' && layer === 'body' ? (r >= bipedLegStart(s) ? 'leg' : 'hip') : null } : null;
  }
  // 发射通道和炮口共用同一个耳轴。反装炮从模块另一端量取，车体镜像与安装朝向分别计算。
  function barrelPivotX(car, weapon, offset) {
    const anchor = cellX(car, weapon.c);
    if (SA.V.facingOf(weapon.cell) > 0) {
      return facesRight(car) ? anchor + offset : anchor + C - offset;
    }
    const width = SA.fp(weapon.cell).w;
    if (facesRight(car)) return anchor + width * C - offset;
    return cellX(car, weapon.c + width - 1) + offset;
  }

  function muzzle(s, w, deg = barrel(s, w)) {
    const [px, py] = w.m.piv || [HALF, HALF];
    const angle = deg * Math.PI / 180;
    const length = SA.barrelLength(w.m, angle);
    const x = barrelPivotX(s, w, px) + weaponDirection(s, w) * Math.cos(angle) * length;
    const y = cellY(w.r, s) + py - Math.sin(angle) * length;
    return toWorld(s, x, y);
  }
  // 所有炮弹由车头方向逐格碰撞。侧挂是安装位置，瞄准它不会让子弹跳过前排；
  // 真正包在车体外的防护件仍在同一条弹道上先承伤。实际命中和躲弹预测共用此查询。
  function frontPart(def, r, c) {
    const mount = def.occS[r][c], guard = mount?.cell;
    // 外露炮管只占耳轴所在行，穿过同一安装格的其他炮弹仍打在正面装甲上。
    // 这样侧炮既不会成为隔空可点的靶子，也不能用整块挂架替车体吸收伤害。
    if (guard && alive(guard)) {
      // 侧炮缩放后，受击行必须跟随实物的耳轴，不能沿用原型的炮管高度。
      const m = SA.mod(guard);
      if (guard.id === 'slope_armor' || guard.id === 'buffer_armor' ||
          (def.chassisId === 'biped' && m.legPart) ||
          (!B.trial?.arenaShow && SA.isGun(guard.id) && r === mount.r + Math.floor(m.piv[1] / C)))
        return modAt(def, 'side', r, c);
    }
    return modAt(def, 'body', r, c);
  }
  function targetAt(def, x, y) {
    const cell = cellAt(def, x, y);
    return cell && frontPart(def, cell.r, cell.c);
  }

  // ---------- 弹道 ----------
  function solve(x0, y0, tx, ty, v, gr, high, ax = 0) {
    if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(tx) || !Number.isFinite(ty) || !(v > 0) || !Number.isFinite(gr)) {
      return { a: 0, reach: false };
    }
    const dx = Math.max(1, Math.abs(tx - x0)), dy = y0 - ty, v2 = v * v;
    // 普通正重力仍保持原求解顺序。零重力无风时是直线，反向重力由同一抛物线方程求解。
    if (!gr && !ax) return { a: Math.atan2(dy, dx), reach: true };
    // 横风和重力共同决定飞行时间。先求时间平方的两根，代回出膛方向；只有当前风速可见。
    if (ax || gr < 0) {
      const a = ax * Math.sign(tx - x0), d = dx * dx + dy * dy, k = v2 + dx * a - dy * gr;
      const q = gr * gr + a * a, disc = k * k - q * d;
      if (k <= 0 || disc < 0) return { a: Math.PI / 4, reach: false };
      const u = k + Math.sqrt(disc), t2 = high ? 2 * u / q : 2 * d / u;
      const horizontal = dx - a * t2 / 2;
      return { a: Math.atan2(dy + gr * t2 / 2, horizontal), reach: horizontal >= 0 };
    }
    const disc = v2 * v2 - gr * (gr * dx * dx + 2 * dy * v2);
    if (!Number.isFinite(disc) || disc < 0) return { a: Math.PI / 4, reach: false };
    const sq = Math.sqrt(disc);
    const a = Math.atan((v2 + (high ? sq : -sq)) / (gr * dx));
    return { a: Number.isFinite(a) ? a : 0, reach: Number.isFinite(a) };
  }
  // 车身不稳的程度：移动速度 + 起步/刹车颠簸，乘底盘晃动系数；精准稳射专精大幅压缩移动散布惩罚。
  const shakeOf = (s) => {
    const moveCut = s.playerBuild
      ? Math.min(0.85, Math.max(-0.5, (skillEffect(s, 'moveSpreadCut')) + (s.buildBonuses?.moveSpreadCut || 0)))
      : 0;
    return s.sway * (1 - moveCut) * (Math.min(1, Math.abs(s.vx) / T.AIM_SPEED_REFERENCE) * T.AIM_SPEED_SPREAD + Math.min(T.AIM_JOLT_MAX, s.jolt) * T.AIM_JOLT_SPREAD);
  };
  // 散布随聚焦和车身晃动变化；显式设置下限的抛射炮将当前角度限制在配置区间。
  const spreadDeg = (s, o, w, focus = s.focus) => {
    // 灯束只替取得控制权的射手穿雾。保留原烟幕和热汽的计时，离开光路时立即恢复。
    const lit = o?.litBy === s;
    const mistBlur = !lit && !isHeatJet(w) ? Math.max(s.mistBlind || 0, s.smokeBlind || 0) : 0;
    const mistExtra = mistBlur * (T.MIST_SPREAD_DEG ?? 7.5) + (s.litBy && !isHeatJet(w) ? 5.5 : 0);
    if ((w.m.indirect && !w.m.spread) || (s.prism && focus >= 1)) return s.prism && focus >= 1 ? mistExtra * 0.65 : mistExtra;
    let spread = (w.m.spread * (1 - s.acc * T.AIM_ACCEL_SPREAD) + shakeOf(s) * T.AIM_SHAKE_SPREAD) * (1 - s.aimShrink * focus) + (o ? o.evade : 0) * T.AIM_EVADE_SPREAD;
    if (!w.m.indirect && w.m.arc !== 'high' && crouchStable(s)) spread *= 0.75 * s.bipedParts.crouchStability;
    if (s.braced) spread *= 0.6;
    if (s.anchorUntil > B.t) spread *= 0.28;
    if (w.m.indirect && w.m.spreadMin != null) {
      spread = clamp(spread, w.m.spreadMin, w.m.spread);
      // 增程后，近射时同一角误差能把落点拉回车前。超过世界仰角 60° 后，
      // 按水平初速相对 60° 的比例连续收窄两种臼炮的散布，保留原下限和封顶场的旧装药手感。
      if (!B.ter?.vault) {
        const angle = (barrel(s, w) + SA.V.facingOf(w.cell) * pitchOf(s)) * Math.PI / 180;
        spread = Math.max(w.m.spreadMin, spread * Math.min(1, 2 * Math.cos(angle)));
      }
    }
    if (mistBlur > 0) spread *= 1 + (T.MIST_SPREAD_MUL ?? 0.35) * mistBlur;
    return spread + mistExtra + (!lit && o?.screen > 0 ? 8 : 0);
  };
  // 间接炮的最高仰角限制在世界竖直方向；下坡时允许车身相对角超过 90°。
  // 瞄准与散布发射共用此界，直射炮仍使用模块原射界。
  const aimLimits = (s, w, air) => [w.m.elev[0], w.m.indirect ? w.m.elev[1] - SA.V.facingOf(w.cell) * pitchOf(s) : air && w.antiAir ? 83 : w.m.elev[1]];
  // 全程封顶的隧道和溶洞沿用原装药，避免增程后近射也打在头顶。普通墙、门和局部顶盖仍按实体截弹。
  // 试射、实弹、偏弹及镜头只读同一档初速，不随抽出的散布、移动的炮口或瞄准目标跳变。
  const launchSpeed = w => w.m.indirect && B.ter?.vault ? w.m.v * 0.8 : w.m.v;
  // 瞄准点 → 炮管该抬到的仰角（度），受射界限制
  function aimAngle(s, w, tx, ty, air = false) {
    // 手动准星直接压住空中单位时也可抬高炮管。普通水平对射不扩大射界。
    if (!air && w.antiAir && B.mobs && isP(s)) air = B.mobs.some(m => m.airborne && !m.dead && !m.falling &&
      Math.abs(m.x - tx) <= m.w / 2 + 6 && ty >= m.y - m.h - 6 && ty <= m.y + 6);
    let a = barrel(s, w), sol, raw, behind;
    const [lo, hi] = aimLimits(s, w, air);
    // 高抛炮的炮口会随仰角明显移动：从候选仰角的炮口迭代求解，
    // 让 AI 预判、慢速转炮后的发射和弹道预览使用同一个出膛点。
    for (let i = 0; i < (w.m.indirect || w.m.quenchTime ? 4 : 1); i++) {
      const [x0, y0] = muzzle(s, w, a);
      behind = weaponDirection(s, w) * (tx - x0) <= 0;
      // 水束没有弹道下坠，不能走重力为零时会除零的抛物线求解。
      sol = w.m.quenchTime
        ? { a: Math.atan2(y0 - ty, Math.abs(tx - x0)), reach: Math.hypot(tx - x0, ty - y0) <= w.m.range }
        : solve(x0, y0, tx, ty, launchSpeed(w), K.GRAVITY * w.m.g, w.m.arc === 'high',
          B.ter?.works?.climate.wind && B.ter.works.climate.wind * SA.TerrainClimate.drift(w.m));
      // 无精确落点时用手动指向求最近许可仰角，自动索敌仍得到原来的不可达结果。
      const angle = !sol.reach && isHuman(s) && !B.autoAim && weaponGroup(w) === s.sel
        ? Math.atan2(y0 - ty, Math.abs(tx - x0)) : sol.a;
      raw = angle * 180 / Math.PI - SA.V.facingOf(w.cell) * pitchOf(s);
      a = clamp(raw, lo, hi);
    }
    // 世界里要的仰角 → 炮管相对车身的仰角（车身在坡上抬头 / 低头，射界也跟着车身走）
    return { a, reach: sol.reach, behind, over: sol.reach && raw > hi ? 'high' : sol.reach && raw < lo ? 'low' : null };
  }
  const barrel = (s, w) => (Number.isFinite(s.elev[w.key]) ? s.elev[w.key] : w.m.rest);
  // 试驾重炮从静止逐渐起转，接近目标时提前减速，反向输入先抵消原有速度。
  // 按格子保存转速，车体受损重建武器列表时不丢失。发射和预览继续共用这一帧的实际角度。
  function heavyTurn(s, w, cur, want, dt) {
    const speed = s.turnSpeed ||= {}, delta = want - cur, acc = w.m.slew * 2;
    const target = Math.sign(delta) * Math.min(w.m.slew * 0.75, Math.sqrt(2 * acc * Math.abs(delta)));
    const prev = speed[w.key] || 0, v = prev + clamp(target - prev, -acc * dt, acc * dt);
    const next = clamp(cur + v * dt, ...w.m.elev);
    if ((want - next) * delta <= 0) { speed[w.key] = 0; return want; }
    speed[w.key] = next === cur ? 0 : v;
    return next;
  }
  // 自动扳机仍须有可达解。真人点按只查安装方向，已装填的炮立即沿当步炮管出膛。
  // 持续瞄准时照常追随合法解，无解也能在机械限位内射击，不把一次点击排到未来。
  function indirectReady(s, w, pt, dt, hand) {
    if (hand && w.m.indirect) {
      const [px, py] = w.m.piv || [HALF, HALF];
      const [x] = toWorld(s, barrelPivotX(s, w, px), cellY(w.r, s) + py);
      if (!pt || (pt[0] - x) * weaponDirection(s, w) < 0) return false;
      if (s.release) return true;
      // 长按仍让慢炮瞄稳，超程和超出仰角改用正在追随的许可角，不再要求精确落点。
      const aim = aimAngle(s, w, ...pt);
      return Math.abs(aim.a - barrel(s, w)) <= w.m.slew * dt;
    }
    if (s.isAI && !B.replayDriver && w.m.range && !inGunRange(s, w, pt)) return false;
    if (!w.m.indirect) return true;
    if (!pt) return false;
    const aim = aimAngle(s, w, pt[0], pt[1]);
    return aim.reach && !aim.over && !aim.behind && Math.abs(aim.a - barrel(s, w)) <= w.m.slew * dt;
  }
  // 有限射程按真实炮口到目标的距离判断。空水罐只保留低压喷射能到达的那段。
  const isHeatJet = w => !!(w.m.heatToEnemy && w.m.heatPerSec && w.m.range);
  const closeWeapon = w => isHeatJet(w) || w.m.quenchTime || w.m.pellets;
  function inGunRange(s, w, pt) {
    if (!pt) return false;
    const aim = aimAngle(s, w, pt[0], pt[1]), [x, y] = muzzle(s, w, aim.a);
    // 近身时机枪和小炮压到限位也能打到前排。不能因为瞄点在后排低处，就给贴身车辆下达继续顶推的指令。
    if (aim.behind || !aim.reach || (aim.over && (w.m.indirect || closeWeapon(w)))) return false;
    return withinRange(s, w, Math.hypot(pt[0] - x, pt[1] - y));
  }
  // 近身时高炮压不到的目标，低位同型炮仍可能够到。换瞄点与迫近沿用同一组炮位，
  // 不因第一门俯角不足反复重抽驾驶员误差。实际击发时仍逐门核对射程和俯角。
  function groupInRange(s, pt) {
    return s.weapons.some(w => weaponGroup(w) === s.sel && !w.blocked && alive(w.cell) && inGunRange(s, w, pt));
  }
  const waterPower = (s, w) => w.m.waterCost ? clamp((s.water || 0) / w.m.waterCost, w.m.emptyFactor ?? 0.3, 1) : 1;
  // 索敌沿用武器警戒距离，实射再折算余水。两者共用当前管路，预瞄和自动炮不预扣蓄压。
  function alertRange(car, weapon) {
    const base = weapon.m.range || 0;
    if (!B.circuit || !isHeatJet(weapon)) return base;
    return base * (B.circuit.feed(car, weapon)?.rangeScale ?? 1);
  }
  const weaponRange = (s, w) => alertRange(s, w) * waterPower(s, w);

  // 水束在尽头仍能浇到锅炉。轻弹到达尽头时威力已经归零，瞄准与自动开火都要排除这个点。
  const withinRange = (s, w, distance) => w.m.quenchTime ? distance <= w.m.range : distance < weaponRange(s, w);

  // 起点前全伤，末端保留 min（轻弹为零）。用平滑阶跃接住两端，避免只差一像素就跳一档。
  // 每次接触量炮口到弹心的直线距离。贯穿只追加本段新增衰减，回落时不会恢复已消耗的威力。
  function impactPower(sh) {
    const curve = T.DAMAGE_FALLOFF[sh.weapon.weaponBase || sh.weaponCell.id];
    if (!curve || sh.originX == null) return 1;
    const end = sh.range || curve.end || sh.weapon.range;
    const scaleRange = sh.weapon.waterCost || sh.weaponCell.id === 'flamer' && end > sh.weapon.range;
    const start = curve.start * (scaleRange ? end / sh.weapon.range : 1);
    const distance = sh.distance ?? Math.hypot(sh.x - sh.originX, sh.y - sh.originY);
    if (distance <= start) return 1;
    if (distance >= end - CONTACT_EPS) return curve.min || 0;
    const t = (distance - start) / (end - start);
    return 1 - (1 - (curve.min || 0)) * t * t * (3 - 2 * t);
  }

  // 仅求出膛几何。射界和实弹共享炮口、转角、风场与初速，画面不查车体和地形。
  function shotGeometry(s, w, deg, jitter) {
    const [x0, y0] = muzzle(s, w, deg);
    // 有散布的抛射件限制偏弹射界；预览和实射共用，避免平射、反向射击或预览扇区越界。
    const shotDeg = w.m.indirect ? clamp(deg + jitter, ...aimLimits(s, w)) : deg + jitter;
    const a = shotDeg * Math.PI / 180;
    const dir = weaponDirection(s, w);
    // 坡面抬头和极端散布也不能把出膛方向翻到安装朝向的背面。
    const wa = clamp(a + SA.V.facingOf(w.cell) * pitchOf(s) * Math.PI / 180, -Math.PI / 2, Math.PI / 2);
    // 每发按本次出膛时的炮口记距。延迟排炮尚未出膛时不记原点，车身后坐不会拖走在途弹的起点。
    const speed = launchSpeed(w);
    const sh = { x: x0, y: y0, vx: dir * speed * Math.cos(wa), vy: -speed * Math.sin(wa), g: K.GRAVITY * w.m.g,
      // 发射身份从出膛起就要完整，预瞄、偏弹和实弹才能按同一武器和发射方判断遮挡。
      originX: x0, originY: y0, direction: dir, range: weaponRange(s, w), weapon: w.m, weaponCell: w.cell, from: s };
    // 钟楼里从实际出膛时刻开始累计飞行时间。延迟齐射按各自出膛帧计时，试射只更新临时弹丸。
    if (B.ter?.works?.clock) sh.clockAt = B.t;
    return sh;
  }
  function launch(s, w, deg, jitter) {
    const sh = shotGeometry(s, w, deg, jitter);
    if (sweptTerrain()) {
      const { x: x0, y: y0 } = sh;
      // 出膛通道只沿真实炮管，散布从炮口开始。长炮跨过一堵薄墙也要停在入射面。
      // 自车装配遮挡仍由 blockedList 处理；外部遮挡照常消耗热量、弹次和装填。
      const [px, py] = w.m.piv || [HALF, HALF];
      const pivotX = barrelPivotX(s, w, px);
      const [x, y] = toWorld(s, pivotX, cellY(w.r, s) + py);
      sh.channel = sweep(x, y, x0, y0, shotRadius(w.m));
      if (sh.channel) { sh.x = sh.channel.x; sh.y = sh.channel.y; }
    }
    return sh;
  }
  // 残架只占车身的背景格。清掉同一锚点覆盖的整片钢架，保留已归零的耐久记录，
  // 不再扣血或重复判毁。底盘被清空后原来的承力路径也随之消失。
  function flatten(def, r, c, ram, strike = 0, loose = false) {
    const o = def.occ[r]?.[c];
    if (!o || alive(o.cell)) return;
    const { id } = o.cell, f = SA.fp(o.cell), [x, y] = modCenter(def, 'body', o.r, o.c);
    for (let i = o.r; i < o.r + f.h; i++) for (let j = o.c; j < o.c + f.w; j++) {
      if (def.occ[i][j]?.cell === o.cell) def.occ[i][j] = null;
    }
    if (def.relinked?.delete(o.cell)) refresh(def);
    if (!loose) def.crushed = { ram, strike };
    emit('flatten', { p: isP(def), x, y, r: o.r, c: o.c, id, ram, strike, loose, routeLayer: def.routeLayer ? 1 : 0 });
  }

  // 一次贯穿可能先炸坏水罐，再拔掉它下面的支点。整帧连锁结束后才检查一遍残架，
  // 能沿四邻接到活件或地面的钢架继续保留，孤立的整片落地。
  function dropLooseFrames(def) {
    const { ram, strike } = def.crushed;
    def.crushed = null;
    // 碾压或炮弹扫过旧底架时没有新的击毁事件。先摘下失去支点的活件，避免它们反过来托住残架。
    if (detachUnsupported(def, strike)) refresh(def);
    const linked = new Set();
    function connect(r, c) {
      const key = r * K.COLS + c;
      if (!def.occ[r]?.[c] || linked.has(key)) return;
      linked.add(key);
      connect(r - 1, c); connect(r + 1, c); connect(r, c - 1); connect(r, c + 1);
    }
    def.occ.forEach((row, r) => row.forEach((o, c) => {
      if (o && (alive(o.cell) || r === K.ROWS - 1)) connect(r, c);
    }));
    def.occ.forEach((row, r) => row.forEach((o, c) => {
      if (o && !linked.has(r * K.COLS + c)) flatten(def, r, c, ram, strike, true);
    }));
  }

  // 只有较重的来车带着足够的相对速度压进来，才沿真实接触行铲平旧残架。
  // 一行不越过活件。宽件跨数行时，第一行清掉占格后其余行自然不会重复触发。
  function rollOver(a, def, dr, closing) {
    if (a.mass < 5 || a.mass < def.mass * 1.1 || closing < 55) return;
    for (let r = 0; r < K.ROWS; r++) {
      const tr = r + dr;
      if (!def.occ[tr]) continue;
      const front = rowFront(a, r), wreck = rowFrontAny(def, tr);
      if (!front || !wreck || solidPart(def, wreck.cell)) continue;
      if ((rowEdge(a, front) - rowEdge(def, wreck)) * (facesRight(a) ? 1 : -1) >= 0) flatten(def, tr, wreck.c, true);
    }
  }

  // 只跟踪真正出膛的炮弹。每个物理子步在目标的局部坐标下量取当列车顶净空，
  // 飞出车尾后才算险过，擦到前一件却打中后件的炮弹不会先引起一声误报。
  function passHull(sh) {
    const def = sh.to;
    if (!def || def.dead || sh.passed || sh.piercing) return;
    const [x, y] = toFlat(def, sh.x, sh.y);
    const c = Math.floor((facesRight(def) ? x - def.x - PADX : def.x + VW - PADX - x) / C);
    // 越过最后一列实际车体就响应。若尾部还有未碾碎的旧架，继续跟踪到这片钢架后面。
    if (c < def.minCol && !def.occ.some(row => row.some((cell, col) => cell && col <= c))) {
      sh.passed = true;
      sh.nearMiss = sh.clearance != null && !sh.cutFrame;
      if (sh.nearMiss) emit('nearMiss', { p: isP(sh.from), x: sh.x, y: sh.y,
        w: sh.weaponCell.id, clearance: sh.clearance });
      return;
    }
    if (c >= K.COLS) return;
    const r = Math.floor((y - cellY(0, def)) / C), o = def.occ[r]?.[c];
    // 主线只量净空供观众反应。扫除旧架仍限于试驾，不能改变正式弹道上的占格。
    if (B.trial?.arenaShow && o && !alive(o.cell) && sh.dmg >= 40) {
      flatten(def, r, c, false);
      sh.cutFrame = true;
    }
    if (c > def.frontCol || c < def.minCol) return;
    const top = def.occ.findIndex(row => alive(row[c]?.cell));
    if (top < 0) return;
    const gap = cellY(top, def) - y;
    if (gap > 0 && gap <= C * 0.85) sh.clearance = Math.min(sh.clearance ?? Infinity, gap);
  }

  // 分段赛道共用的扫掠查询。坐标单位是世界像素，t 是这一小段弦上的时间比例。
  // 允许贴边向外离开；从实体内部出发则必定在原处命中。圆弹擦角用圆与角点求交，
  // 不能简单把矩形四边放大，否则斜擦窗角时会撞上并不存在的方角。
  const CONTACT_EPS = 1e-7;
  const shotRadius = weapon => weapon?.proj === 'shell' ? 3 : 1;
  function cornerTime(x, y, dx, dy, r) {
    const dot = x * dx + y * dy, c = x * x + y * y - r * r;
    if (c <= CONTACT_EPS) return dot > CONTACT_EPS ? Infinity : 0;
    if (dot >= 0) return Infinity;
    const a = dx * dx + dy * dy, disc = dot * dot - a * c;
    if (disc < -CONTACT_EPS) return Infinity;
    const t = (-dot - Math.sqrt(Math.max(0, disc))) / a;
    return t <= 1 + CONTACT_EPS ? Math.min(t, 1) : Infinity;
  }

  function boxTime(x, y, dx, dy, r, l, top, right, bottom) {
    if (Math.max(x, x + dx) + r < l || Math.min(x, x + dx) - r > right ||
        Math.max(y, y + dy) + r < top || Math.min(y, y + dy) - r > bottom) return Infinity;
    const ax = x - clamp(x, l, right), ay = y - clamp(y, top, bottom);
    if (ax * ax + ay * ay <= r * r + CONTACT_EPS) {
      if (ax || ay) return ax * dx + ay * dy > CONTACT_EPS ? Infinity : 0;
      if ((x <= l + CONTACT_EPS && dx < 0) || (x >= right - CONTACT_EPS && dx > 0) ||
          (y <= top + CONTACT_EPS && dy < 0) || (y >= bottom - CONTACT_EPS && dy > 0)) return Infinity;
      return 0;
    }
    let t = Infinity;
    if (dx) {
      const u = ((dx > 0 ? l - r : right + r) - x) / dx, v = y + dy * u;
      if (u >= 0 && u <= 1 && v >= top && v <= bottom) t = u;
    }
    if (dy) {
      const u = ((dy > 0 ? top - r : bottom + r) - y) / dy, v = x + dx * u;
      if (u >= 0 && u <= 1 && v >= l && v <= right) t = Math.min(t, u);
    }
    if (r && !Number.isFinite(t)) {
      t = Math.min(cornerTime(x - l, y - top, dx, dy, r), cornerTime(x - right, y - top, dx, dy, r),
        cornerTime(x - l, y - bottom, dx, dy, r), cornerTime(x - right, y - bottom, dx, dy, r));
    }
    return t;
  }

  // 地面是折线以下的实心区域。沿坡面法线解圆心离地一个半径的时刻，凸出的折点另按圆弧处理。
  // 场地外的首尾平段随换面无限延长，不能把跨过折点的一步当成两端高度的直线。
  function groundSweep(ter, x, y, dx, dy, r) {
    if (Math.max(y, y + dy) + r < ter.peak) return null;
    if (y > ter.at(x) + CONTACT_EPS) return { t: 0, x, y, result: 'ground', key: 'ground', inside: true };
    const points = ter.points, min = Math.min(x, x + dx) - r, max = Math.max(x, x + dx) + r;
    let best = Infinity, px, key;
    let first = ter.pixel ? clamp(Math.floor(min) - 1, 0, points.length - 1) : 0;
    // 长场每次只从弦左端之前的最后一段开始，保留恰好压在折点上的前一段。
    if (!ter.pixel && points.length > 12) {
      let end = points.length;
      while (first + 1 < end) {
        const mid = (first + end) >> 1;
        if (points[mid].x < min) first = mid; else end = mid;
      }
    }
    for (let i = first; i < points.length; i++) {
      const p = points[i], l = i ? p.x : -Infinity, h = points[i + 1]?.x ?? Infinity;
      if (l > max) break;
      if (h < min) continue;
      const rise = dy - p.slope * dx, depth = y - p.y - p.slope * (x - p.x);
      if (rise >= -CONTACT_EPS) {
        const t = depth >= -r * p.norm - CONTACT_EPS ? 0 : rise > 0 ? -(depth + r * p.norm) / rise : Infinity;
        if (t <= 1 && t < best) {
          const u = x + t * dx + p.slope * (depth + t * rise) / (p.norm * p.norm);
          if (u >= l - CONTACT_EPS && u <= h + CONTACT_EPS) { best = t; px = u; key = i; }
        }
      }
      if (r && i && p.x >= min && p.x <= max && Math.max(y, y + dy) + r >= p.y) {
        const t = cornerTime(x - p.x, y - p.y, dx, dy, r);
        if (t < best && (t || x !== p.x || y !== p.y)) { best = t; px = p.x; key = i; }
      }
    }
    return Number.isFinite(best) ? { t: best, x: px, y: ter.at(px), result: 'ground', key: 'ground-' + key } : null;
  }

  // 水束仍只认外挂装甲、主体装甲与锅炉。普通弹逐格用原有侧挂、防护件和镂空车架规则。
  function waterPart(o, r, c) {
    for (const layer of ['side', 'body']) {
      const part = modAt(o, layer, r, c);
      if (!part) continue;
      const id = o.v[layer][part.r][part.c].id;
      if (M[id].armor || isFurnace(id)) return part;
    }
    return null;
  }

  // 每次绘制散布扇面时，目标的姿态在所有偏弹之间固定。实弹则按当下的车身姿态求交。
  function hullAxes(o) {
    const a = tiltOf(o), dir = facesRight(o) ? 1 : -1;
    return {
      dir, origin: cellX(o, 0) + (dir < 0 ? C : 0), roof: cellY(0, o),
      tilted: !!a && o.pivX != null, px: o.pivX, py: pivY(o), c: Math.cos(a), n: Math.sin(a),
    };
  }

  // 把弦的两端反投影到本车局部坐标。只枚举与弹体包围盒相交的子格，命中点再随车架转回世界。
  function hullSweep(o, x, y, X, Y, radius, water, best, axes) {
    if (!o || o.dead || o.frontCol < 0) return best;
    // 两端共用同一次反投影，保留 toFlat 的运算次序，避免擦边时出现舍入差异。
    const { dir, origin, roof, tilted, px, py, c, n } = axes || hullAxes(o);
    let a = x, b = y, z = X, w = Y;
    if (tilted) {
      const ax = x - px, ay = y - py, bx = X - px, by = Y - py;
      a = px + ax * c + ay * n; b = py - ax * n + ay * c;
      z = px + bx * c + by * n; w = py - bx * n + by * c;
    }
    const u = (a - origin) * dir, du = (z - a) * dir, dv = w - b;
    // 转动后的铲尖能伸出原占格。先在铲斗自己的坐标中求交，再与车身和地面的最早接触比较。
    const hinge = o.frame?.bucket;
    if (hinge?.angle && (!water || M[hinge.cell.id].armor)) {
      const [x0, y0] = SA.Terrain.bucketPoint(hinge, u, b - roof, true);
      const [x1, y1] = SA.Terrain.bucketPoint(hinge, u + du, w - roof, true);
      const l = hinge.x, top = hinge.y - C;
      const t = boxTime(x0, y0, x1 - x0, y1 - y0, radius, l, top, l + 2 * C, top + 2 * C);
      if (Number.isFinite(t) && (!best || t < best.t - CONTACT_EPS)) {
        const bx = clamp(x0 + (x1 - x0) * t, l, l + 2 * C), by = clamp(y0 + (y1 - y0) * t, top, top + 2 * C);
        const part = modAt(o, 'body', by >= hinge.y ? K.ROWS - 1 : K.ROWS - 2, bx >= l + C ? l / C + 1 : l / C);
        if (part) {
          const [rx, ry] = SA.Terrain.bucketPoint(hinge, bx, by);
          const [hx, hy] = toWorld(o, origin + dir * rx, roof + ry);
          best = { t, x: hx, y: hy, result: part, target: o, key: part.layer + part.r + ',' + part.c };
        }
      }
    }
    const first = Math.max(0, Math.floor((Math.min(u, u + du) - radius - CONTACT_EPS) / C));
    const last = Math.min(K.COLS - 1, Math.floor((Math.max(u, u + du) + radius) / C));
    if (first > last) return best;
    const low = Math.max(0, Math.floor((Math.min(b, w) - radius - roof - CONTACT_EPS) / C));
    const high = Math.min(K.ROWS - 1, Math.floor((Math.max(b, w) + radius - roof) / C));
    for (let r = low; r <= high; r++) for (let c = first; c <= last; c++) {
      const part = water ? waterPart(o, r, c) : frontPart(o, r, c);
      if (!part) continue;
      if (hinge?.angle && part.layer === 'body' && o.occ[r][c].cell === hinge.cell) continue;
      const l = c * C, top = roof + r * C;
      const t = boxTime(u, b, du, dv, radius, l, top, l + C, top + C);
      if (!Number.isFinite(t) || (best && t >= best.t - CONTACT_EPS)) continue;
      const [px, py] = toWorld(o, origin + dir * clamp(u + du * t, l, l + C), clamp(b + dv * t, top, top + C));
      best = { t, x: px, y: py, result: part, target: o, key: part.layer + part.r + ',' + part.c };
    }
    return best;
  }

  // 双层桥与分段场共用连续碰撞。旧桥的下层折线独立于上层桥板，轮足仍沿原选路行驶。
  const sweptTerrain = () => B.ter?.points || B.ter?.damage?.bed;
  // 遮挡由传入的场地决定。工具切到另一局再查看旧喷口时，闸板和掩体仍取原场的实时位置。
  function terrainSweep(ter, x, y, X, Y, radius = 0, swing) {
    const dx = X - x, dy = Y - y;
    let hit = groundSweep(ter.damage?.bed || ter, x, y, dx, dy, radius);
    if (ter.damage?.bed) {
      const deck = SA.TerrainDamage.bridgeHit(ter, x, y, X, Y, radius, boxTime);
      if (deck && (!hit || deck.t < hit.t - CONTACT_EPS)) hit = deck;
    }
    // 顶岩只在弹道查询时镜像。出膛、上升、下落和爆风都取同一处最早交点，回报真实世界高度。
    if (ter.vault) {
      const roof = groundSweep(ter.vault, x, -y, dx, -dy, radius);
      if (roof && (!hit || roof.t < hit.t - CONTACT_EPS)) {
        hit = { ...roof, y: -roof.y, key: 'vault', result: { cover: { kind: 'vault', y1: -roof.y } } };
      }
    }
    // 随机桥的旧货箱、岩石也占用桥孔。货箱原有的破坏和补给仍由 hitCrate 结算。
    for (const cover of ter.solids || ter.damage?.bed?.solids || []) {
      if (cover.dead || Math.max(x, X) + radius < cover.x0 || Math.min(x, X) - radius > cover.x1 ||
          Math.max(y, Y) + radius < cover.y0 || Math.min(y, Y) - radius > cover.y1) continue;
      let { x0, x1, y0, y1 } = cover;
      let t = boxTime(x, y, dx, dy, radius, x0, y0, x1, y1);
      if (!Number.isFinite(t) || (hit && t >= hit.t - CONTACT_EPS)) continue;
      // 外框只供快速排除。削过的岩肩、断砖和劈茬按真实截面找第一处切点，弹着也落在这一面。
      if (cover.faces) {
        t = Infinity;
        for (const f of cover.faces) {
          const top = cover.y0 + f.top, bottom = cover.y0 + f.bottom;
          const time = boxTime(x, y, dx, dy, radius, f.x0, top, f.x1, bottom);
          if (time >= t) continue;
          t = time; x0 = f.x0; x1 = f.x1; y0 = top; y1 = bottom;
        }
        if (!Number.isFinite(t) || (hit && t >= hit.t - CONTACT_EPS)) continue;
      }
      const inside = !t && x > x0 + CONTACT_EPS && x < x1 - CONTACT_EPS && y > y0 + CONTACT_EPS && y < y1 - CONTACT_EPS;
      const crate = ter.damage?.bed ? ter.crates.indexOf(cover) : -1;
      const result = crate >= 0 ? { crate } : { cover };
      hit = { t, x: clamp(x + t * dx, x0, x1), y: clamp(y + t * dy, y0, y1), result, key: cover.key || cover.kind, inside };
    }
    // 钟锤是圆盘，摆杆随轴倾斜。取它与地表、车体之间最早的实际交点。
    if (ter.works?.clock) {
      const touch = ter.works.clock.contact(x, y, dx, dy, radius, swing);
      if (touch && (!hit || touch.t < hit.t - CONTACT_EPS)) hit = touch;
    }
    return hit;
  }

  // 旧地面按最近整数像素取高，每列覆盖左右各半个像素。只访问本段弦经过的列，
  // 直接读取当下坑底，不另存一份随开坑、坍塌同步的轮廓。旧图仍以弹心判定。
  function pixelContact(ter, x, y, X, Y) {
    const dx = X - x, dy = Y - y;
    let hit = null;
    if (Math.max(y, Y) >= ter.peak) {
      const first = Math.round(Math.min(x, X)), last = Math.round(Math.max(x, X));
      for (let i = first; i <= last; i++) {
        const t = boxTime(x, y, dx, dy, 0, i - .5, groundAt(i), i + .5, Infinity);
        if (Number.isFinite(t) && (!hit || t < hit.t))
          hit = { t, x: x + t * dx, y: y + t * dy, result: 'ground', key: 'ground' };
      }
    }
    for (const a of ter.rocks) {
      const t = boxTime(x, y, dx, dy, 0, a.x0, a.y0, a.x1, a.y1);
      if (Number.isFinite(t) && (!hit || t < hit.t - CONTACT_EPS))
        hit = { t, x: x + t * dx, y: y + t * dy, result: { terrainRock: a }, key: 'rock-' + a.x0 };
    }
    for (let crate = 0; crate < ter.crates.length; crate++) {
      const a = ter.crates[crate];
      if (a.dead) continue;
      const t = boxTime(x, y, dx, dy, 0, a.x0, a.y0, a.x1, a.y1);
      if (Number.isFinite(t) && (!hit || t < hit.t - CONTACT_EPS))
        hit = { t, x: x + t * dx, y: y + t * dy, result: { crate }, key: 'crate-' + crate };
    }
    return hit;
  }

  // 等距时先地面、再掩体、最后车辆。双方试射、出膛、实弹与爆风共用此路径。
  function sweep(x, y, X, Y, radius = 0, target = null, water = false, axes, swing) {
    let hit = sweptTerrain() ? terrainSweep(B.ter, x, y, X, Y, radius, swing) : pixelContact(B.ter, x, y, X, Y);
    if (Array.isArray(target)) {
      // 仅本次扇面提供与目标同序的姿态。存活、挂件和受击格仍按当前状态查。
      for (let i = 0; i < target.length; i++) hit = hullSweep(target[i], x, y, X, Y, radius, water, hit, axes?.[i]);
    } else if (target) hit = hullSweep(target, x, y, X, Y, radius, water, hit);
    return hit;
  }

  // 硬射程约束弹心。基础场、分段场和散布预览都截在本步弦与射程圆的交点。
  function rangeContact(sh, x, y, X, Y) {
    if (!sh.range || (X - sh.originX) ** 2 + (Y - sh.originY) ** 2 <= sh.range ** 2) return null;
    const dx = X - x, dy = Y - y, a = dx * dx + dy * dy;
    const u = x - sh.originX, v = y - sh.originY, b = u * dx + v * dy;
    const t = (Math.sqrt(Math.max(0, b * b + a * (sh.range ** 2 - u * u - v * v))) - b) / a;
    return { t, x: x + t * dx, y: y + t * dy, result: 'range', key: 'range' };
  }

  // 未设实体顶盖和硬岩的基础场按旧版固定步弹心采样。保留其受击格、坡体、上下路线
  // 与货箱的先后次序，不能在基础场凭空增加一个弹体半径。
  const continuousFlight = () => sweptTerrain() || B.ter.rocks.length || B.ter.roofs.length;
  function pointContact(sh, x, y, targets) {
    for (const target of targets) {
      if (!target || target.dead) continue;
      const result = targetAt(target, x, y);
      if (result) return { t: 1, x, y, result, target, key: result.layer + result.r + ',' + result.c };
    }
    const crate = crateAt(x, y);
    if (crate >= 0) return { t: 1, x, y, result: { crate }, key: 'crate-' + crate };
    if (y >= (sh.from?.routeLayer ? surfaceAt(sh.from, x) : groundAt(x)))
      return { t: 1, x, y, result: 'ground', key: 'hill' };
    return null;
  }

  // 扇面内的弹丸共用同一张保守的遮挡上沿表。只跳过整段都在实体上方的短弦，
  // 取景、地形和目标变化后逐次重建。摆锤、洞顶和双层桥仍逐步交给完整求交。
  function flightCeiling(targets, axes, bins) {
    const ter = B.ter;
    if (!ter.points || ter.vault || ter.works?.clock || ter.damage?.bed || !Number.isFinite(ter.peak)) return null;
    const first = Math.floor((B.bounds?.left ?? 0) / 64) - 16;
    bins.length = Math.ceil((B.bounds?.right ?? ter.len) / 64) + 17 - first;
    bins.fill(ter.peak - 4);
    const mark = (l, r, top) => {
      const end = Math.min(bins.length - 1, Math.floor((r + 4) / 64) - first);
      for (let i = Math.max(0, Math.floor((l - 4) / 64) - first); i <= end; i++)
        bins[i] = Math.min(bins[i], top - 4);
    };
    for (const p of ter.solids || []) if (!p.dead) mark(p.x0, p.x1, p.y0);
    for (const p of ter.rocks) mark(p.x0, p.x1, p.y0);
    for (const p of ter.crates) if (!p.dead) mark(p.x0, p.x1, p.y0);
    for (const p of ter.roofs) mark(p.x0, p.x1, p.y);
    for (const m of B.mobs || []) if (!m.dead) {
      const reach = m.h + m.w;
      mark(m.x - reach, m.x + reach, m.y - reach);
    }
    for (let i = 0; i < targets.length; i++) {
      const { origin, roof, dir, px, py, c, n, tilted } = axes[i];
      // 取实际活模块的包围框，避免把车顶以上的空格也当成掩体。活动铲另留三格回转余量。
      const pad = targets[i].frame?.bucket ? C * 3 : 0;
      let l = Infinity, r = -Infinity, top = Infinity;
      for (let j = 0; j < 4; j++) {
        const car = targets[i], u = origin + dir * (j & 1 ? K.COLS : car.minCol) * C;
        const v = roof + K.ROWS * C - (j & 2 ? 0 : car.frame.height);
        const x = tilted ? px + (u - px) * c - (v - py) * n : u;
        const y = tilted ? py + (u - px) * n + (v - py) * c : v;
        l = Math.min(l, x); r = Math.max(r, x); top = Math.min(top, y);
      }
      mark(l - pad, r + pad, top - pad);
    }
    bins.first = first;
    return bins;
  }

  // 推进一步并检测命中。预览与实射都不读取准星所在的安装层，恰好压线时保留实体接触。
  function flightContact(sh, x, y, X, Y, targets, axes, swing) {
    if (sh.channel) return sh.channel;
    // 贯穿后的短段与跨格长弦都按弹心线段查最近接触，不给基础场增加半径。
    const crossesCell = sh.piercing || (X - x) ** 2 + (Y - y) ** 2 >= C * C - CONTACT_EPS;
    let hit = continuousFlight() || crossesCell
      ? sweep(x, y, X, Y, sweptTerrain() ? shotRadius(sh.weapon) : 0, targets, false, axes, swing)
      : pointContact(sh, X, Y, targets);
    if (B.mobs?.length && sh.from?.side === 'p') hit = B.mobSystem.trace(x, y, X, Y, shotRadius(sh.weapon), hit);
    // 局部隧道顶盖只拦下降穿越顶面的高抛弹。桥板、岩块、车体和顶盖按接触时间竞争。
    if (sh.weapon?.arc === 'high' && Y > y) for (const roof of B.ter.roofs) {
      const t = (roof.y - y) / (Y - y), px = x + (X - x) * t;
      if (t < 0 || t > 1 || px < roof.x0 || px > roof.x1 || hit && hit.t <= t) continue;
      hit = { t, x: px, y: roof.y, result: { terrainRoof: roof }, key: 'roof' };
    }
    const limit = rangeContact(sh, x, y, X, Y);
    return limit && (!hit || limit.t < hit.t - CONTACT_EPS) ? limit : hit;
  }

  // 同一次瞄准的中心线和散布线共用全步长与对实体上界的保守判定。有限射程仍须逐步裁剪。
  function clearFlight(sky, x, y, X, Y) {
    const high = Math.max(y, Y);
    return Math.abs(X - x) <= 64 && high < sky[Math.floor(x / 64) - sky.first] && high < sky[Math.floor(X / 64) - sky.first];
  }

  function advance(sh, def, dt) {
    const air = B.ter.works?.climate;
    const flow = air?.active && air.flight(sh, dt);
    const x = flow ? flow.x : sh.x + sh.vx * dt, fall = sh.g * dt * dt / 2;
    // 两种场地保留各自的浮点相加顺序，避免固定种子擦边时积累微小的伤害偏差。
    const y = flow ? flow.y : sweptTerrain() ? sh.y + sh.vy * dt + fall : sh.y + (sh.vy * dt + fall);
    const hit = sh.sky && clearFlight(sh.sky, sh.x, sh.y, x, y) ? null :
      flightContact(sh, sh.x, sh.y, x, y, sh.targets ?? [def], sh.axes,
      B.ter.works?.clock?.path(sh.clockAt, dt));
    // 命中瞬间停止积分，入射角不含本步剩余重力。通道内的弹丸没有空中飞行时间。
    const u = sh.channel ? 0 : hit?.t ?? 1;
    if (sh.clockAt != null) sh.clockAt += u * dt;
    if (flow) sh.vx += (flow.vx - sh.vx) * u;
    sh.vy += (flow ? flow.vy - sh.vy : sh.g * dt) * u;
    // 接触点在物体表面，可能比弹心更远一个半径。伤害和射程都以接触瞬间的弹心为准。
    if (hit && !sh.channel) {
      hit.cx = sh.x + (x - sh.x) * u;
      hit.cy = sh.y + (y - sh.y) * u;
      if (sh.originX != null) sh.distance = Math.hypot(hit.cx - sh.originX, hit.cy - sh.originY);
    }
    sh.x = hit ? hit.x : x; sh.y = hit ? hit.y : y;
    if (hit) {
      sh.contact = hit;
      if (hit.target) sh.to = hit.target;
      return hit.result;
    }
    if (continuousFlight() || sh.piercing) {
      // 拉远看高抛或转场时视口会变化。分段场地按本局已经展开的实际场界清理远弹，
      // 保留原有的横向余量，预览、模拟和实机不因取景不同而提前丢掉同一发炮弹。
      if (sh.y > (B.ter.shotBottom ?? H + 100) || sh.x < (B.bounds?.left ?? 0) - 800 ||
          sh.x > (B.bounds?.right ?? B.ter.len) + 800) return 'out';
      return null;
    }
    if (sh.y > H + 100 || (B.cam && (sh.x < B.cam.x - 800 || sh.x > B.cam.x + B.cam.w + 800))) return 'out';
    return null;
  }

  // 自动瞄准保留世界坐标，避免下一次镜头更新把准星拉回旧鼠标位置。
  function cameraAim(cam) {
    if (B.autoAim) return;
    if (!B.aimScreen) {
      B.aim = null;
      return;
    }
    const [x, y] = B.aimScreen;
    B.aim = [cam.x + x / cam.z, cam.y + y / cam.z];
  }

  // 突围战按局部交火构图。单挑和竞技场沿用同屏构图，两者都在规则步换算手动准星。
  const cameraCars = [];
  function camera(dt) {
    const cam = B.cam;
    if (B.gauntlet) {
      SA.Gauntlet.camera(B, { width: W, height: H, dt });
      cameraAim(cam);
      return;
    }
    const cars = cameraCars;
    cars.length = 0;
    let carCount = 0, left = Infinity, right = -Infinity, corner = false, lob = false, foes = 0;
    for (const side of B.allies) {
      cars.push(side);
      lob ||= side.weapons.some(w => weaponGroup(w) === side.sel && w.m.indirect);
    }
    for (const side of B.enemies) {
      cars.push(side); foes++;
    }
    for (const side of cars) {
      const box = span(side); left = Math.min(left, box[0]); right = Math.max(right, box[1]); carCount++;
      corner ||= !!side.events.corner;
    }
    // 绕过场角时向外退半步，把即将出现的后方路面带入构图。全程由同一相机换算输入和弹道。
    const arc = cam.turn ? Math.sin(Math.PI * cam.turn.t) ** 2 : 0;
    const pr = (carCount ? left : span(B.p)[0]) - 184 * arc;
    const er = carCount > 1 ? right : frontEdge(B.p) + 360;
    // 直射交战拉近半个车身的留白，抛射仍给弹道留出纵深。拉远略快于推近，交错冲撞后不追着抖。
    // 连续转边时对手可以留在原处。只给这种拉长的场地放开远景限制，确保双方始终同屏。
    const minZoom = corner || B.ter?.points || B.trial?.terrainTest ? 0 : CAMERA_ZMIN;
    let tz = foes ? clamp((W - 60) / (er - pr + (lob ? 360 : 272)), minZoom, lob ? 1.25 : 1.92) : 1;
    // 大落差场把低车的承重面留在画面内，也给两座高台之间的低谷和桥腹留出空间。
    const relief = B.ter?.def?.relief, stairs = B.ter?.works?.stairs;
    const columns = B.ter?.def?.columns && B.ter.works.motion.cells;
    const balance = B.ter?.id === 'balance';
    const apron = stairs ? 110 : balance ? 144 : relief ? 178 : 0, base = GROUND + (relief ? 0 : 60);
    // 两车之间最低的可见路面同时影响缩放与垂直跟随。水下仍只跟水线，不能把深水河床算进构图。
    let lowRoad = -Infinity;
    // 配重桥只有两个场外折点。取两车占用区间内较低的一端，车头与车尾随梁下沉时仍留出脚下空间。
    if (balance) lowRoad = Math.max(groundAt(left), groundAt(right));
    else if (relief) for (const p of B.ter.points) if (p.x >= left && p.x <= right)
      lowRoad = Math.max(lowRoad, p.y - B.ter.works.water.depth(p.x, p.y));
    // 长阶和陡坡近战都可能把高车推到战斗栏里。图纸用 frameHull 沿用长阶的上装与倾角限幅。
    // 差分机以固定机座为下沿。两车一起抬起再快速落下时，画面仍能看见下一段落脚处。
    if (stairs || B.ter?.def?.frameHull || columns || balance) {
      let roof = Infinity, ground = stairs ? -Infinity : columns ? GROUND : lowRoad;
      for (const s of cars) {
        const top = s.frame.height;
        const tilted = Math.abs(Math.sin(tiltOf(s))) * (s.frontCol - s.minCol + 1) * C / 2;
        const cell = columns?.find(c => c.l.x <= s.pivX && s.pivX <= c.r.x);
        roof = Math.min(roof, pivY(s) - top - tilted - (cell?.riseAhead || 0));
        ground = Math.max(ground, GROUND + (s.yo || 0));
      }
      if (ground > roof) tz = Math.min(tz, (H - apron - 114) / (ground - roof));
    }
    // 巨炮接近竖直发射。提前按弹丸下个瞬间的高度拉远，能同时看清弹道顶点与场边残车。
    if (B.opening?.fired) {
      const shell = B.shots.find(sh => sh.from === B.e);
      if (shell) {
        const y = shell.y + Math.min(0, shell.vy) * 0.24;
        tz = Math.min(tz, clamp(H / (GROUND + 164 - y), CAMERA_ZMIN, 1.92));
      }
    }
    // 炮管抬升时先为预计顶点留空。增程后的慢速高抛无需等出膛才突然拉远，敌方选炮也同样处理。
    if (B.ter?.points) for (const s of cars) {
      const w = s.weapons.find(w => weaponGroup(w) === s.sel && !w.blocked && w.m.indirect);
      if (!w || !(w.m.g > 0)) continue;
      const deg = barrel(s, w), [, y] = muzzle(s, w, deg), speed = launchSpeed(w);
      const up = Math.max(0, Math.sin((deg + SA.V.facingOf(w.cell) * pitchOf(s)) * Math.PI / 180));
      const peak = y - (speed * up) ** 2 / (2 * K.GRAVITY * w.m.g);
      const height = base + (cam.lift || 0) - peak;
      if (height > 0) tz = Math.min(tz, (H - 96 - apron) / height);
    }
    // 已出膛的高抛弹按当前速度算剩余上升高度。下落后逐渐交还视野，保留车底和上方战斗栏净空。
    // 双方与齐射的每一发共用一个构图，未到出膛时刻的排炮还没有世界坐标。
    if (B.ter?.points) for (const sh of B.shots) {
      if (sh.pending || sh.channel || sh.done || sh.weapon?.arc !== 'high' || !(sh.g > 0)) continue;
      const peak = sh.y - Math.min(0, sh.vy) ** 2 / (2 * sh.g);
      const height = base + (cam.lift || 0) - peak;
      if (height > 0) tz = Math.min(tz, (H - 96 - apron) / height);
    }
    // 海底隧道按钢壳内顶、外侧铆板和固定底梁取景。常规交战占九成画高，远离时优先容纳两车。
    const tube = B.ter?.works?.flood;
    if (tube) tz = Math.min(tz, 0.9 * H / (tube.bottom - tube.top));
    tz *= 1 - 0.1 * arc;
    tz = Math.max(minZoom, tz);
    cam.z += (tz - cam.z) * (dt >= 1 ? 1 : 1 - Math.exp(-dt * (tz < cam.z ? 4.8 : 2.6)));
    const sw = W / cam.z, sh = H / cam.z;
    const tx = (pr + er) / 2 - sw / 2;
    // 分段场追弹时先围绕原视野中心缩放，再平滑跟车，避免镜头左缘固定让整条赛道左右滑动。
    if (B.ter?.points) cam.x += (cam.w - sw) / 2;
    cam.x += (tx - cam.x) * (dt >= 1 ? 1 : 1 - Math.exp(-dt * 5.5));
    // 车架的平均高度决定纵向构图。脚掌在短沟内换步时镜头不跟随单脚。
    if (B.ter?.points) {
      const a = B.p.yo || 0, b = B.e && !B.e.reserve ? B.e.yo || 0 : a;
      let offset = columns ? 0 : relief ? Math.max(a, b) : (a + b) / 2;
      // 低谷最多把镜头往下带画幅的 17%，高车的炮口仍在画内。
      // 两车同在桥头时一秒能下沉近三百像素，跟住梁面能避免低车驶出画面。
      if (balance) offset = lowRoad - GROUND;
      else if (relief) offset = Math.max(offset, Math.min(lowRoad - GROUND, offset + sh * 0.17));
      cam.lift = (cam.lift || 0) + (offset - (cam.lift || 0)) * (dt >= 1 ? 1 : 1 - Math.exp(-dt * (balance ? 10 : 3)));
    }
    cam.y = tube ? (tube.top + tube.bottom - sh) / 2 : base + (cam.lift || 0) - sh + apron / cam.z;
    cam.w = sw; cam.h = sh;
    cameraAim(cam);
  }
  // 双柱水炮只按射线实际经过的格子判定，预览、AI 试射和实射共用。
  // 先查外挂装甲再查主体。只浇到第一座锅炉，已熄火的炉也会挡住后炉。
  function traceWater(s, o, w, deg, jitter) {
    const sh = launch(s, w, deg, jitter), { x, y, vx, vy } = sh, pts = [[x, y]];
    if (sweptTerrain()) {
      const X = x + w.m.range * vx / w.m.v, Y = y + w.m.range * vy / w.m.v;
      const touch = sh.channel || sweep(x, y, X, Y, shotRadius(w.m), projectileTargets(s, o, w.m), true);
      const end = touch ? [touch.x, touch.y] : [X, Y];
      const length = Math.hypot(end[0] - x, end[1] - y);
      for (let d = 12; d < length; d += 12) pts.push([x + d * vx / w.m.v, y + d * vy / w.m.v]);
      pts.push(end);
      return prediction(pts, end, touch);
    }
    let hit = null, blocked = null, end;
    for (let d = 1; d <= w.m.range; d++) {
      const X = x + d * vx / w.m.v, Y = y + d * vy / w.m.v;
      end = [X,Y];
      if (d % 12 === 0) pts.push(end);
      if (Y >= groundAt(X)) { blocked = 'hill'; break; }
      if (crateAt(X,Y) >= 0) { blocked = 'crate'; break; }
      const at = cellAt(o, X, Y);
      if (!at) continue;
      for (const layer of ['side', 'body']) {
        const part = modAt(o, layer, at.r, at.c);
        if (!part) continue;
        const id = o.v[layer][part.r][part.c].id;
        if (M[id].armor || isFurnace(id)) { hit = part; break; }
      }
      if (hit) break;
    }
    pts.push(end);
    return { pts, hit, blocked, end };
  }
  const isFurnace = SA.isFurnace;
  // 只返回开发侧需要的遮挡身份，不把墙体当成车辆模块，也不触发任何玩家提示。
  function prediction(pts, end, contact) {
    const res = contact?.result;
    const blocked = res?.cover || res?.terrainRoof || res?.terrainRock ? 'cover' : res?.crate != null ? 'crate' : res === 'ground' ? 'hill' : null;
    return { pts, end, hit: res?.layer ? res : null, blocked, blocker: blocked && contact.key, contact };
  }

  function predict(s, o, w, deg, jitter = 0, sample = true, preview) {
    if (w.m.quenchTime) return traceWater(s, o, w, deg, jitter);
    const sh = launch(s, w, deg, jitter);
    sh.targets = continuousFlight() || B.mobSystem || opposingVehicles(s).length > 1 ? projectileTargets(s, o, w.m) : [o];
    if (preview && B.ter.points) {
      sh.axes = sh.targets.map(hullAxes);
      if (!sh.range && !sh.channel) sh.sky = flightCeiling(sh.targets, sh.axes, preview);
    }
    const pts = [];
    for (let i = 0; i < T.PREVIEW_STEPS; i++) {
      const res = advance(sh, o, T.PREVIEW_STEP);
      if (res && (continuousFlight() || res === 'range')) {
        const end = [sh.x, sh.y];
        pts.push(end);
        return prediction(pts, end, sh.contact);
      }
      if (sample && i % T.PREVIEW_SAMPLE_EVERY === 0) pts.push([sh.x, sh.y]);
      // 基础场沿用逐像素弹道，只给实际挡弹的坡体、顶岩补齐绕行所读的接触信息。
      // 平地落弹与可打碎的货箱仍按原先的命中处理，不能因此让车放弃当前射位。
      if (res && B.ter?.def?.hills?.length && res === 'ground' && sh.y < GROUND - 1)
        return prediction(pts, [sh.x, sh.y], sh.contact);
      if (res) return { pts, hit: res.layer ? res : null, blocked: res.crate != null ? 'crate' : res === 'ground' && sh.y < GROUND - 1 ? 'hill' : null, end: [sh.x, sh.y] };
    }
    return { pts, hit: null, end: [sh.x, sh.y] };
  }

  // ---------- 特效 ----------
  // 诊断只订阅战斗事实，画面粒子和声音不进入复盘。新增事件须显式登记。
  const observedEvents = new Set([
    'contact', 'mob', 'gauntlet', 'steam', 'terrain', 'terrainDamage', 'fire',
    'impact', 'ricochet', 'ram', 'hit', 'break', 'final',
    'frame', 'flatten', 'nearMiss', 'salvo', 'ovation', 'boss_shield_hit',
    'boss_shield_break', 'boss_collapse', 'vent_burst', 'surge_burst', 'giantFinisher', 'reaction',
  ]);
  function emit(type, data = {}) {
    if (B.onEvent && observedEvents.has(type)) B.onEvent(type, data, B.t);
    if (!B.headless && view) view.emit(type, data);
  }

  // 喷射器按这一小段喷射时间折算产热，普通炮和整轮齐射只计一次。
  const shotHeat = w => w.m.heatPerSec ? w.m.heat * w.m.reload : w.m.heat;

  // 蒸汽喷口用扣水前的功率。灭火水束沿用固定热量，其余武器受所在热雾影响。
  function dischargeHeat(car, weapon, waterFactor) {
    const heat = shotHeat(weapon);
    if (weapon.m.quenchTime) return heat;
    const fog = (car.mistHeat || 0) * (T.MIST_HEAT_BOOST ?? 0.4);
    return heat * waterFactor * (1 + fog);
  }

  // 只有原版突围启用回路，也只在那里按本次实际扣费预判自动停火。手动扳机仍允许冒险。
  function risksOverheat(car, weapon) {
    if (car.heat > car.heatMax * T.HEAT_ALERT) return true;
    if (!B.circuit) return car.heat + shotHeat(weapon) >= car.heatMax;
    const base = dischargeHeat(car, weapon, waterPower(car, weapon));
    const pressure = B.circuit.feed(car, weapon);
    return car.heat + base + (pressure?.extraHeat ?? 0) >= car.heatMax;
  }

  function fire(s, o, w, focus = s.focus, mainGroup = true, accuracy = 1) {
    // 鱼叉已牵引时保持绳索，直到绳索断开才允许再次发射。
    if (w.cell.id === 'harpoon' && s.tether) return;
    // 蒸汽喷射器每次喷射都消耗储水。水量不足时仍可喷出低功率蒸汽，避免旧车因空罐直接失去操作反馈。
    const pressure = B.circuit?.feed(s, w);
    const waterFactor = waterPower(s, w);
    const rangeAtTrigger = (w.m.range || 0) * waterFactor * (pressure?.rangeScale ?? 1);
    if (w.m.waterCost) s.water = Math.max(0, s.water - w.m.waterCost);
    // 只观察已成功发射的最高威胁武器，即使它由副驾驶操控也可被对手看见。
    const primary = s.weapons.filter(x => !x.blocked).sort((a, b) => (b.m.dmg || 0) / Math.max(0.4, b.m.reload || 1) - (a.m.dmg || 0) / Math.max(0.4, a.m.reload || 1))[0];
    if (primary?.key === w.key) { s.lastMainFireAt = B.t; s.lastMainReload = w.m.reload; }
    if (B.aiStats) B.aiStats[isP(s) ? 'p' : 'e'].shots += w.m.pellets || w.m.salvo || 1;
    // 机械哨戒按准确率反推散布宽度；0.72 准确率应产生更大的落点误差。
    const spread = spreadDeg(s, o, w, focus) / Math.max(0.01, accuracy);
    let jit = gauss() * spread;
    if (random() < (w.m.wild || 0)) jit += (random() < T.WILD_SIGN_CHANCE ? -1 : 1) * rnd(T.WILD_JITTER_MIN, T.WILD_JITTER_MAX) * w.m.spread; // 偏弹
    // 双方主炮组的偏弹最多打到瞄准扇区边缘。副驾驶另算误差，仍遵守零散布和抛射炮的硬上限。
    // 蓄压炮沿用扣扳机时的操作者，蓄压中切组不会改变精度。霰弹各根炮管的张角另算。
    if (mainGroup || spread === 0 || (w.m.indirect && w.m.spreadMin != null)) jit = clamp(jit, -spread, spread);
    const count = w.m.pellets || w.m.salvo || 1, gap = w.m.salvoGap || 0;
    effect(s, w.cell.id, 'fire', count);
    s.events.fire += count;
    // 乡野第一场只等玩家亲手按住机枪打出首发，再让对手开始实战。
    if (s === B.p && B.gunLesson) {
      if (B.pcLesson) {
        if (B.pcLesson.kind === 'mg' && B.pcLesson.stage === 'hold') {
          B.pcLesson.stage = 'sustain'; B.pcLesson.age = 0; B.pcLesson.first = s.events.fire;
        }
      } else B.gunLesson = false;
    }
    if (B.opening && s === B.p && w.cell.id === 'cannon_heavy') {
      const run = B.opening;
      if (++run.heavyShots === 1) {
        run.lesson = 'reload';
        run.spreadLesson = false;
        run.loader = w.key;
      } else if (B.releaseOnly && run.heavyShots === 2) {
        // 第二发必须真正离膛，先前的装填完成和鼠标抬起都不能提前放行女王。
        run.spreadLesson = false;
        run.lesson = null;
        run.push = true;
      }
    }
    const charged = focus >= 0.999;
    const muzzleShot = launch(s, w, barrel(s, w), 0);
    if (!mainGroup) w.autoFiredAt = B.t;
    // 焰心沿画面中真实的出膛方向展开，不能提前用命中位置猜测方向。
    emit('fire', { x: muzzleShot.x, y: muzzleShot.y, angle: Math.atan2(muzzleShot.vy, muzzleShot.vx), id: w.cell.id, shell: w.m.proj === 'shell', p: isP(s),
      ...(B.mobSystem || w.cell.facing || w.cell.group != null || w.cell.autoDefend != null ? { unit: s.unitId, group: weaponGroup(w), key: w.key, facing: SA.V.facingOf(w.cell), mode: w.guardMode, spread } : {}), ...(muzzleShot.channel ? { obstructed: true } : {}) });
    // 激锋射击 Lv.3 质变：每有效开火 4 次触发 4 秒激锋装填爆发！
    if (s.useUpgrades && !B.opening && (SA.S?.upgradeLevel?.('driver', 'surge_fire') || 0) >= 3) {
      if (!(s.surgeUntil > B.t)) {
        s.surgeShots = (s.surgeShots || 0) + 1;
        if (s.surgeShots >= 4) {
          s.surgeShots = 0;
          s.surgeUntil = B.t + 4;
          emit('surge_burst', { x: s.x + VW / 2, y: VY + 36 });
        }
      }
    }
    if (w.m.chargeTime || w.m.pellets || w.m.quenchTime) {
      w.cell.firedAt = B.t;
      w.cell.workPhase = w.m.quenchTime ? 0.35 : 0.48;
    }
    if (w.m.quenchTime) {
      const { hit, end, contact, blocked } = traceWater(s, o, w, barrel(s,w), jit);
      if (!muzzleShot.channel) B.streams.push({ x: muzzleShot.x, y: muzzleShot.y, tx: end[0], ty: end[1], life: 0.32, from: s });
      if (contact && blocked) terrainImpact(s, w.cell.id, contact, false);
      if (contact?.target) o = contact.target;
      s.heat += dischargeHeat(s, w, waterFactor);
      const furnace = hit && o.v[hit.layer][hit.r][hit.c];
      if (furnace && isFurnace(furnace.id)) {
        furnace.quench = w.m.quenchTime;
        refresh(o);
        effect(s, w.cell.id, 'hit'); s.events.hit++;
      }
      return; // 水束没有弹丸、反冲、直接扣血或击退。
    }
    for (let i = 0; i < count; i++) {
      // 同一枪束共用瞄准误差和装填。七根管沿扇面等分，不能用七次独立抽样挤在中心。
      const offset = w.m.pellets ? jit + w.m.fan * (2 * i / (count - 1) - 1) : count > 1 ? gauss() * spread : jit;
      // 延迟排炮在扣扳机时只抽一次偏差，后几发的出膛位置留到实际发射那一帧计算。
      const sh = i * gap > 0 && (B.ter?.points || w.m.customBurst)
        ? { pending: { w, offset }, from: s, weapon: w.m, weaponCell: w.cell }
        : launch(s, w, barrel(s, w), offset);
      const tick = w.m.reload < 1 && w.m.heatPerSec ? w.m.reload : 1;
      // 本发的蒸汽压力取扣水之前的余量，与扣动扳机时的预览一致。
      const shot = { ...sh, delay: i * gap, range: rangeAtTrigger,
        to: o, targets: projectileTargets(s, o, w.m), focusAtFire: charged,
        dmg: (w.m.dmgPerSec ? w.m.dmgPerSec * tick : w.m.dmg) * waterFactor * (pressure?.damageScale ?? 1),
        heatToEnemy: (w.m.heatToEnemy ? w.m.heatToEnemy * tick : 0) * waterFactor, big: w.m.proj === 'shell' };
      // 突围签位按本幕火力配置喷汽。热损伤与模块伤害各自缩放一次，避免轻型先锋带入冠军赛的全额灌热。
      if (B.gauntlet && s.side === 'e' && shot.heatToEnemy) shot.heatToEnemy *= s.statMultipliers.damage;
      B.ter?.works?.stations?.load(s, w.m, shot);
      B.shots.push(shot);
    }
    s.heat += dischargeHeat(s, w, waterFactor);
    // 制退与反作用：炮管后坐（动态模块）、车身被往后推、整车晃一下；越重的车越稳
    const dir = facesRight(s) ? 1 : -1, facing = SA.V.facingOf(w.cell), up = w.m.arc === 'high';
    s.anim.gun(w.key, w.m);
    const recoilCut = Math.min(0.7, Math.max(0, s.buildBonuses?.recoilCut || 0));
    // 地锚把整个底座的反冲传给栈桥，炮管本身仍按上面的击发动作回缩。
    const push = s.anchorUntil > B.t ? 0 : (w.m.kick || 0) / s.mass * (1 - recoilCut) * (s.braced ? 0.25 : 1) * (crouchStable(s) ? 0.5 * s.bipedParts.crouchStability : 1);
    // 后坐沿炮轴反向作用。先按每门的力臂积累角冲量，所有同帧炮口都用击发前的姿态。
    // 一束霰弹或一架排炮只取一次底座冲量；俯射更容易抬头，朝天打则主要把车压向地面。
    const elevation = barrel(s, w) * Math.PI / 180;
    const horizontal = push * (up ? T.RECOIL_HIGH_SPEED_FACTOR : Math.max(0, Math.cos(elevation)));
    s.recoil += facing * horizontal;
    if (pressure) {
      // 用已经过地锚、制退、支撑修正的反作用比例。起跳、失驱和换向时驱动轮收不到推进。
      const coupling = w.m.kick ? push * s.mass / w.m.kick : 0;
      // 高抛架让回座活塞先打开朝后的排汽阀，主推力沿车架，余力仍取实际炮轴投影。
      const along = Math.max(0, Math.cos(elevation));
      const transfer = coupling * (up ? 0.65 + 0.35 * along : along);
      B.circuit.discharge(s, w, pressure, muzzleShot, transfer);
    }
    // 只让真实击发的大口径弹壳进入阶道。预瞄、散布扇面和一炮多弹不重复抛壳。
    if (B.ter?.works?.stairs && w.m.proj === 'shell' && w.m.kick >= M.cannon.kick)
      B.ter.works.stairs.release('shell', s, ...modCenter(s, w.layer, w.r, w.c));
    if (push && !B.opening && s.chassisId !== 'biped' && s.frame.nose && !offWheels(s)) {
      const [px, py] = w.m.piv || [HALF, HALF];
      const axis = s.tipAxis && pitchAxis(s);
      const arm = (K.ROWS - w.r) * C - py - (axis?.height || 0), along = w.c * C + (facing > 0 ? px : SA.fp(w.cell).w * C - px) - (axis?.x ?? s.frame.rear);
      const torque = facing * arm * Math.cos(elevation) - along * Math.sin(elevation);
      // 小炮的短促反冲优先被炮架和悬挂吸收。达到标准直射炮的冲量后，完整传给车体。
      const transfer = Math.min(1, w.m.kick / M.cannon.kick);
      // 朝上发射的前炮会压低车头，先让它抵消同一轮齐射中其他炮位的抬头力矩。
      s.kickMoment += T.RECOIL_PITCH * transfer * push * torque;
    }
    // 车体局部坐标始终朝向自身车头；炮口朝后时，动画后坐也随炮轴反向。
    SA.Dyn.kick(s.anim.body, -facing * push * (up ? T.RECOIL_ANIM_HIGH : T.RECOIL_ANIM_NORMAL));
    if (w.m.proj === 'shell') B.shake = Math.max(B.shake, T.SHELL_SHAKE_BASE + push / T.SHELL_SHAKE_PUSH_DIVISOR);
    if (!muzzleShot.channel) effects()?.muzzleBurst(muzzleShot, dir * facing, up, w.m.proj === 'shell');
  }

  // 车身正撞、冲角、腿踢和撞锤共用实时质量比。轻车撞两倍重的车只传递一半，
  // 差距再大仍保留四分之一；等重或重车主动进攻不额外增伤。
  const meleeTransfer = (att, def) => clamp(att.mass / def.mass, 0.25, 1);

  function damage(def, att, imp, dmg, broken = null) {
    // 输出倍率只在实际受击入口应用一次；分摊仍按原预算分份，返回实际扣血供反震记账。
    dmg *= att ? att.statMultipliers.damage : 1;
    if (imp.source === 'melee' && att) {
      dmg *= meleeTransfer(att, def);
      if (att.playerBuild) {
        const allDmg = Math.min(0.6, Math.max(0, skillEffect(att, 'allDmg'))) + (att.buildBonuses?.allDmg || 0);
        const ramDmg = Math.min(1.0, Math.max(0, skillEffect(att, 'ramDmg'))) + (att.buildBonuses?.ramDmg || 0);
        dmg *= (1 + allDmg) * (1 + ramDmg);
      }
      if (att.boss && !B.opening && att.bossProfile?.ramDmgMul) dmg *= att.bossProfile.ramDmgMul;
    }
    // 专属重甲四足（如裙甲堡）的整车受击减免，不作用于反震自伤。
    if (def.playerBuild && imp.source !== 'recoil' && def.buildBonuses?.dmgResist > 0) {
      dmg *= Math.max(0.5, 1 - Math.min(0.45, def.buildBonuses.dmgResist));
    }
    if (!(dmg > 0)) return 0;
    const cell = def.v[imp.layer][imp.r][imp.c];
    // 接销能传力但没有新耐久。再中弹只断链，不重复记伤、击毁或掉落。
    if (def.repair?.cab && imp.source !== 'recoil') def.repair.hit = true;
    if (!alive(cell)) {
      if (def.relinked?.delete(cell)) refresh(def);
      return 0;
    }
    const before = cell.hp;
    // 只在真车发生新碰撞时开一笔账。反震、锅炉殉爆、残骸磨损和脱落不能充当撞击实伤。
    if (B.ram && imp.charge && att === B.p && def === B.e && !B.impact) {
      B.impact = { damage: 0, broken: 0, quitting: !!quitReason(def, att) };
    }
    // 只用扣甲后的单次冲量判断能否连框架一并打穿。残血补刀、反震和小幅擦伤不触发。
    if (B.trial?.arenaShow && imp.layer === 'body' && imp.armor !== 'bounce' && imp.armor !== 'stop') {
      if (imp.strike && dmg >= 40 && M[imp.sourceId]?.proj === 'shell') imp.flatten = true;
      if (imp.source === 'melee' && dmg >= 8 && att?.mass >= 5 && att.mass >= def.mass * 1.1 &&
          Math.abs(att.vx - def.vx) >= 55) imp.flatten = true;
    }
    const zone = imp.zone || (cell.id === 'biped' && imp.layer === 'body' ? (imp.hitR >= bipedLegStart(def) ? 'leg' : 'hip') : null);
    if (cell.id === 'biped' && zone) {
      // 分区各自承受伤害：超出该区的部分不扣另一分区，也不计入伤害账本。
      if (zone === 'leg') def.bipedLegHp = Math.max(0, def.bipedLegHp - dmg);
      else def.bipedHipHp = Math.max(0, def.bipedHipHp - dmg);
      def.bipedLegDead = def.bipedLegHp <= 0;
      def.bipedHipDead = def.bipedHipHp <= 0;
      cell.bipedZones = { hip: Math.max(0, def.bipedHipHp), leg: Math.max(0, def.bipedLegHp), max: SA.V.maxHp(cell) };
      cell.hp = def.bipedHipHp + def.bipedLegHp;
      refresh(def);
    } else {
      // 序幕的女王号仍会挨打、冒烟，但不会掉件。正式挑战照常击破装甲与巨炮。
      let reserve = B.opening && def === B.e ? 1 : 0;
      // Boss 驾驶舱护甲破盾规则：整体血量跌破破盾阈值前，驾驶舱免疫秒杀且大幅减伤。
      if (def.boss && !B.opening && !def.bossShieldBroken && SA.isCockpit(cell.id)) {
        dmg *= 0.12;
        reserve = Math.max(reserve, Math.max(1, Math.ceil(SA.V.maxHp(cell, def.v) * 0.35)));
        if (B.t - (def.bossShieldHitAt || -99) >= 0.08) {
          def.bossShieldHitAt = B.t;
          const [sx, sy] = modCenter(def, imp.layer, imp.r, imp.c);
          emit('boss_shield_hit', { x: imp.x ?? sx, y: imp.y ?? sy, r: imp.r, c: imp.c });
        }
      }
      cell.hp = Math.max(reserve, cell.hp - dmg);
    }
    // 超时评分、结算统计和受击数字共用实际扣掉的耐久，避免巨炮超额伤害改变胜负。
    dmg = before - cell.hp;
    // 实扣在递归拆件前就已确定。无画面和有画面的源件编号顺序必须一致，零伤不占号。
    const receiver = dmg > 0 && imp.reaction && B.circuit.identify({ cell, r: imp.r, c: imp.c });
    // 只有真实扣血才拉开烟门。多根烟囱共用冷却，不能靠叠放让烟幕常驻。
    if (dmg > 0 && def.supply > 0 && !(def.smokeReady > B.t) && def.gear.some(g => g.cell.id === 'smoke_stack' && alive(g.cell))) {
      def.screen = 2.4; def.smokeReady = B.t + 8;
      effect(def, 'smoke_stack', 'fire');
    }
    def.taken += dmg; if (att) att.dealt += dmg;
    if (B.ram && att === B.p && def === B.e && imp.source === 'melee') {
      B.ram.damage += dmg;
      if (imp.charge && B.impact) {
        B.impact.damage += dmg;
        if (cell.hp <= 0) {
          B.impact.broken++;
          if (M[cell.id].layer === 'chassis') B.ram.track = true;
        }
      }
    }
    // 决赛的舱前甲被击穿或舱内实损达到四分之一，女王号就要突围。
    // 取受击装甲背后的真实占格，拆别处的装甲不算破防，也不依赖工作台里的固定坐标。
    if (def.tactic === 'queen' && !B.opening && !def.events.secondPhase && dmg > 0) {
      const guard = imp.layer === 'body' && M[cell.id].armor && M[def.occ[imp.r][imp.c - 1]?.cell.id]?.cockpit;
      if ((guard && cell.hp <= 0) || (SA.isCockpit(cell.id) && cell.hp <= SA.V.maxHp(cell, def.v) * 0.75)) def.breached = true;
    }
    // 逐件战报与总分共用扣甲、剩余耐久封顶后的数值。实物作键，同格的侧挂和主体分别累计。
    // 连射只占一项，不保存逐帧弹道。不属于我方输出的反震、自爆和无伤水束均不记入。
    if (B.dealtParts && dmg > 0 && att === B.p && (B.gauntlet ? !isP(def) : def === B.e)) {
      // 入场时各自对齐过车头。实伤保留车号，不能借压轴车的格偏移回推先锋和夹击车。
      const part = B.dealtParts.get(cell) || { layer: imp.layer, r: imp.r, c: imp.c - (def.reportShift ?? B.eShift),
        damage: 0, ...(B.gauntlet && { unit: def.unitId }) };
      part.damage += dmg;
      // 击破的额外奖励取决于最后一下实扣。先挨一炮再被断架带走或自行殉爆，不能算玩家拆掉了它。
      if (cell.hp <= 0) part.destroyed = true;
      B.dealtParts.set(cell, part);
    }
    // 微小实扣也记入战报，画笔自己决定是否显示数字。无伤仍有原来的火星。
    if (!B.headless || (dmg > 0 && B.onEvent)) {
      const [x, y] = modCenter(def, imp.layer, imp.r, imp.c);
      if (dmg > 0) emit('hit', {
        p: isP(def), ...(def.unitId && { unit: def.unitId }), attackerP: att ? isP(att) : null, id: cell.id, mt: cell.mt || 1, layer: imp.layer, r: imp.r, c: imp.c,
        x, y, damage: dmg, broken: cell.hp <= 0, source: imp.source || 'other', sourceId: imp.sourceId || null,
        ...(receiver && { reaction: imp.reaction, target: receiver }),
        armor: imp.armor || null, strike: imp.strike || 0, ...(imp.cover ? { cover: imp.cover } : {}),
      });
      effects()?.moduleHit(def, imp, dmg, x, y);
    }
    if (cell.id === 'biped' ? (def.bipedLegDead && def.bipedHipDead) : cell.hp <= 0) {
      // 同一发的直击与范围实扣全部落账后再拆支撑，避免先遍历到的甲片把邻件提前摘走。
      if (broken) broken.push(imp);
      else destroy(def, att, imp);
    }
    if (def.boss && !B.opening && !def.bossShieldBroken && dmg > 0) checkBossShield(def);
    return dmg;
  }

  // 受击后按幸存动力源重算，保留本帧已经释放的蓄汽。锅炉全被水炮暂熄时与实际供汽规则一致。
  const availablePower = s => {
    if (!s.supply && s.cold.length) return 0;
    const stored = s.storeMax > 0 ? Math.min(T.STORE_RELEASE_PER_SEC, Math.max(0, s.store || 0) / Math.max(1e-6, s.driveDt || 1 / 60) + (s.driveRelease || 0)) : 0;
    return s.supply + stored;
  };
  // 动力有余量仍可能因整车超出供能上限而停驶，使用与逐帧驾驶相同的重量和限速公式。
  const canDrive = (s, water = s.water) => {
    if (s.dead || s.repair?.cab || lostGrip(s) || s.speed <= 0 || s.armorSpeedFactor <= 0) return false;
    const supply = availablePower(s);
    return supply > s.equip && SA.V.powerFactors(s.equip + SA.Phys.driveKw(s.dryKg + water, s.speed), supply).speed > 0;
  };
  // 残骸单独记磨损。它的实物耐久已经为零，清架不能再次给伤害分或击破奖励。
  // 只有脱离后新的一撞或撞锤下一次有效行程才会扣除；持续推挤不按帧计伤。
  function wearFrame(def, att, imp, cell, amount) {
    if (def.repair?.cab) def.repair.hit = true;
    if (def.relinked?.delete(cell)) refresh(def);
    const frames = def.frames ||= new WeakMap();
    const max = clamp(Math.round(SA.V.maxHp(cell) * 0.2), 14, 48);
    const before = frames.get(cell) ?? max;
    const hp = Math.max(0, before - amount * meleeTransfer(att, def) * att.statMultipliers.damage);
    frames.set(cell, hp);
    if (!B.headless || B.onEvent) emit('frame', { p: isP(def), ...(def.unitId && { unit: def.unitId }), r: imp.r, c: imp.c, hp, max, damage: before - hp });
    if (!hp) flatten(def, imp.r, imp.c, true);
    return before - hp;
  }

  // 从接触件沿上下左右的实体连接传力。扩散严格限制在撞击面两格（2 子格）以内，更远模块不受伤；
  // 每条路径每跨一件只剩两成，同一圈平分，避免大片装甲把冲量复制到车尾。
  function transmitImpact(def, att, imp, budget) {
    const origin = def.occ[imp.r]?.[imp.c];
    if (!origin) return 0;
    const of = SA.fp(origin.cell);
    const faceC = imp.hitC ?? (origin.c + of.w - 1);
    const faceR0 = imp.hitR ?? origin.r, faceR1 = imp.hitR ?? (origin.r + of.h - 1);
    const withinTwoCells = (nb) => {
      const nf = SA.fp(nb.cell);
      const dc = nb.c + nf.w - 1 < faceC ? faceC - (nb.c + nf.w - 1) : nb.c > faceC ? nb.c - faceC : 0;
      const dr = nb.r + nf.h - 1 < faceR0 ? faceR0 - (nb.r + nf.h - 1) : nb.r > faceR1 ? nb.r - faceR1 : 0;
      return dc <= 2 && dr <= 2;
    };
    const seen = new Set([origin.cell]);
    let ring = [origin], dealt = 0;
    for (let depth = 1; depth <= 2 && ring.length && budget >= 0.2; depth++, budget *= 0.2) {
      const next = [];
      for (const { cell, r, c } of ring) {
        const f = SA.fp(cell);
        const add = (y, x) => {
          const neighbor = def.occ[y]?.[x];
          if (!neighbor || seen.has(neighbor.cell) || !withinTwoCells(neighbor)) return;
          seen.add(neighbor.cell);
          next.push(neighbor);
        };
        for (let x = c; x < c + f.w; x++) { add(r - 1, x); add(r + f.h, x); }
        for (let y = r; y < r + f.h; y++) { add(y, c - 1); add(y, c + f.w); }
      }
      for (const { cell, r, c } of next) {
        if (!alive(cell)) continue;
        const zone = cell.id === 'biped' ? (def.bipedHipDead ? 'leg' : 'hip') : null;
        dealt += damage(def, att, { ...imp, r, c, hitR: r, hitC: c, zone }, budget / next.length);
      }
      ring = next;
    }
    return dealt;
  }

  // 冲撞低速衰减模型：近距离低速蹭撞按动能曲线大幅削减至约 1-2 点且无扩散伤害；
  // 反复短间隔贴脸蹭撞叠加蓄势衰减，只有拉开距离高速冲锋才打出完整伤害与结构扩散。
  const RAM_FULL_SPEED = 105;
  const RAM_SPREAD_SPEED = 72;
  const RAM_CADENCE_SEC = 2.2;
  function ramImpactProfile(att, speed) {
    const vMin = T.RAM_SPEED_THRESHOLD;
    if (speed <= vMin) return { mult: 0, spreadScale: 0 };
    const u = clamp((speed - vMin) / (RAM_FULL_SPEED - vMin), 0, 1);
    const speedAtten = u >= 1 ? 1 : (0.08 + 0.92 * Math.pow(u, 2.4));
    let cadence = 1;
    if (u < 1 && att && att.lastRamAt != null) {
      const gap = Math.max(0, B.t - att.lastRamAt);
      if (gap < RAM_CADENCE_SEC) cadence = clamp(gap / RAM_CADENCE_SEC, 0.25, 1);
    }
    const spreadScale = speed < RAM_SPREAD_SPEED ? 0 : clamp((speed - RAM_SPREAD_SPEED) / (RAM_FULL_SPEED - RAM_SPREAD_SPEED), 0, 1);
    return { mult: speedAtten * cadence, spreadScale };
  }

  // 有效正撞主要由首件承受。冲击通过坏掉的支点也只波及邻件，不能隔空打坏车尾。
  function meleeDamage(def, att, imp, amount) {
    const cell = def.v[imp.layer][imp.r][imp.c];
    if (!cell || !(amount > 0)) return 0;
    const spreadScale = imp.spreadScale ?? 1;
    const hitRow = imp.hitR ?? imp.r;
    const zone = cell.id === 'biped' ? (hitRow >= bipedLegStart(def) ? 'leg' : 'hip') : null;
    if (zone && (zone === 'leg' ? def.bipedLegDead : def.bipedHipDead) && alive(cell)) {
      // 双足仍有一半存活时不能把整件当成残架拆掉。
      return damage(def, att, { ...imp, zone: zone === 'leg' ? 'hip' : 'leg' }, amount * 0.2);
    }
    if (!alive(cell)) {
      if (def.occ[imp.r]?.[imp.c]?.cell !== cell) return 0;
      const loss = transmitImpact(def, att, imp, amount * 0.16);
      return loss + wearFrame(def, att, imp, cell, amount);
    }
    const direct = damage(def, att, { ...imp, hitR: hitRow, hitC: imp.hitC ?? imp.c, zone }, amount * 0.8);
    return direct + (spreadScale > 0 ? transmitImpact(def, att, imp, amount * 0.12 * spreadScale) : 0);
  }

  // 撞击件承受冲击反震。撞碎残架产生的阻力也会磨掉铲斗，溢出不转嫁给其他部件。
  function recoilDamage(s, imp, contact, directLoss, tethered = false) {
    if (!(directLoss > 0)) return 0;
    if (!contact || !alive(contact.cell)) return 0;
    const ratio = SA.isRam(contact.cell.id) ? rnd(K.RAM_MELEE_SELF_MIN, K.RAM_MELEE_SELF_MAX) : tethered ? K.RAM_TETHER_SELF : K.RAM_SELF;
    const resist = s.playerBuild ? Math.min(0.82, Math.max(-0.4, (skillEffect(s, 'ramResist')) + (s.buildBonuses?.ramResist || 0))) : 0;
    return damage(s, null, { ...imp, source: 'recoil', layer: contact.layer, r: contact.r, c: contact.c }, directLoss * ratio * (1 - resist));
  }

  // 弹开概率：装甲厚度（材料放大后的 armor）对武器穿深。抽成纯函数，车间用它给出穿深对照（SA.Battle.ricochetChance）
  function ricochetChance(armor, weapon, id, trait = null, angle = 0) {
    // 斜铸甲只偏转低穿深的小口径弹。大口径炮弹仍依照实际厚度判穿。
    if (id === 'slope_armor' && weapon.proj === 'bullet' && weapon.penetration <= armor) return 1;
    const thickness = Math.max(0, armor || 0), penetration = Math.max(0, weapon.penetration || 0);
    const deficit = Math.max(0, thickness - penetration) / Math.max(1, thickness);
    const base = penetration >= thickness ? 0 : T.RICOCHET_BASE + deficit * T.RICOCHET_DEFICIT;
    const grazing = 1 - Math.min(1, Math.abs(Math.sin(angle || 0)));
    const slope = trait?.id === 'slope' ? (trait.ricochet || 0) + grazing * (trait.grazing || 0) : 0;
    return clamp(base + slope + (weapon.ricochet || 0), 0, T.RICOCHET_MAX);
  }
  // 炮弹命中装甲时独立检查穿深。装甲厚度来自材料放大后的 armor，穿深来自武器原始字段，
  // 因而升级材料只会让装甲更难打穿，不会把同一门炮的穿深一起放大。
  function projectileDamage(def, att, imp, dmg, weapon) {
    const cell = def.v[imp.layer][imp.r][imp.c], m = cell ? SA.mod(cell) : null;
    if (!m || (!m.armor && m.deflectChance == null) || !weapon) return dmg;
    const trait = SA.armorTraitInfo(cell), melted = cell.meltUntil > B.t ? (cell.meltFactor || 1) : 1;
    const isArmorPart = UP_ARMOR_IDS.has(cell.id);
    const defBuild = def.buildBonuses || {};
    const exposedFront = defBuild.exposedFrontArmorMul > 0 && SA.V?.isExposedFrontArmor?.(def.v, imp.r, imp.c, imp.layer);
    const wootzArm = def.useUpgrades && (cell.mt || 1) === 5 ? Math.min(1.0, Math.max(0, SA.S?.upgradeEffect?.('wootzArmor') || 0)) : 0;
    const buildArmorMul = (1 + (defBuild.armorMul || 0)) * (exposedFront ? (1 + defBuild.exposedFrontArmorMul) : 1);
    const armorMul = (def.useUpgrades && isArmorPart ? 1 + Math.min(0.85, Math.max(0, SA.S?.upgradeEffect?.('armorMul') || 0)) : 1) * (1 + wootzArm) * buildArmorMul;
    const bossArmorMul = def.boss && !B.opening ? (def.bossProfile?.armorMul || 1) : 1;
    const armorAdd = (isArmorPart || M[cell.id]?.layer === 'chassis') ? (defBuild.armorAdd || 0) : 0;
    const armor = ((m.armor || 0) + armorAdd) * melted * armorMul * bossArmorMul;
    const ricochet = def.playerBuild && isArmorPart ? Math.min(0.45, Math.max(0, (skillEffect(def, 'ricochet')) + (defBuild.ricochet || 0))) : 0;
    const chance = m.deflectChance ?? ricochetChance(armor, { ...weapon, ricochet: (weapon.ricochet || 0) + ricochet }, cell.id, trait, imp.angle);
    // 爆风独立计甲，不再抽一次弹体跳弹，也不消耗反应层。
    if (imp.source === 'splash' || random() >= chance) {
      imp.armor = weapon.penetration >= armor ? 'through' : 'stop';
      // 重装甲挡停爆炸弹，穿甲弹沿用自身穿深与逐层预算。
      // 装甲铁壁 Lv.3 质变：玩家任何装甲被击穿时同样截断后续溢出穿透，保护后方核心部件。
      if (cell.id === 'armor_heavy' && weapon.splash) imp.armor = 'stop';
      if (def.useUpgrades && isArmorPart && (SA.S?.upgradeLevel?.('driver', 'armor') || 0) >= 3) imp.armor = 'stop';
      const cutDmg = SA.armorCut({ ...m, armor }, dmg);
      // 前沿无遮挡装甲额外获得结构抗冲击减伤，直观拉开重甲车体硬度差距。
      return exposedFront ? cutDmg * Math.max(0.65, 1 - defBuild.exposedFrontArmorMul * 0.45) : cutDmg;
    }
    imp.armor = 'bounce';
    if (trait?.id === 'slope') effect(def, cell.id, 'hit');
    if (att) att.events.ricochet++;
    const [x, y] = modCenter(def, imp.layer, imp.r, imp.c);
    // 跳弹先于实扣和落点通知。各模式的喷流都要带上弹源，避免在接触声前再响一次擦弹。
    emit('ricochet', { x: x, y: y, id: cell.id, back: att && att.x < def.x ? -1 : 1,
      ...(B.trial?.contactAudio || (!B.headless && (B.opts.mode === 'campaign' || weapon.proj === 'flame' || weapon.proj === 'steam'))
        ? { w: imp.sourceId, p: att === B.p, source: imp.source } : {}) });
    return trait?.id === 'slope' && chance === 1 ? 0 : dmg * T.RICOCHET_DAMAGE;
  }

  // 直击只花掉实际损失和防御吸收的部分。每次穿出沿用原有的层间损耗，
  // 命中过的实物已损毁并移出碰撞查询，幸存、分区承载和特殊弹一律不续穿。
  function passTarget(sh, hit, broken, left, exit) {
    if (!broken || hit.zone || hit.rim || hit.armor === 'bounce' || hit.armor === 'stop' ||
        sh.weapon.tether || !['bullet', 'shell'].includes(sh.weapon.proj)) return false;
    if (left > 0 && (!sh.weapon.splash || nextTarget(sh))) {
      sh.dmg = left * 0.68;
      sh.piercing = true;
      return true;
    }
    // 爆炸弹只在穿透后判断末敌。弹心被实体遮挡时不能隔墙取远端出口。
    if (exit) {
      const stop = sweep(sh.x, sh.y, exit[0], exit[1]);
      sh.x = stop?.x ?? exit[0];
      sh.y = stop?.y ?? exit[1];
    }
    return false;
  }

  // 命中前按该实物的局部坐标取远端交点，避免断件刷新支撑后把爆点带到别处。
  function exitPoint(sh, hit, cell) {
    if (!sh.weapon.splash) return;
    const m = hit.mob, a = m ? m.angle : tiltOf(sh.to), c = Math.cos(a), s = Math.sin(a);
    const box = m ? null : modBox(sh.to, hit.r, hit.c, cell);
    const w = m ? m.w : box.x1 - box.x0, h = m ? m.h : box.y1 - box.y0;
    const x = sh.x - (m ? m.x + s * h / 2 : box.x0 + w / 2);
    const y = sh.y - (m ? m.y - c * h / 2 : box.y0 + h / 2);
    const edge = (p, v, size) => v ? (Math.sign(v) * size / 2 - p) / v : Infinity;
    const time = Math.min(edge(x * c + y * s, sh.vx * c + sh.vy * s, w),
      edge(y * c - x * s, sh.vy * c - sh.vx * s, h));
    if (time > 0 && Number.isFinite(time)) return [sh.x + sh.vx * time, sh.y + sh.vy * time];
  }

  // 只读探测下一件仍可达的敌方实物，遇到首堵墙、地面或射程终点就收束。
  // 查询副本不触及随机流、装填、伤害或当前时钟。下一步仍以当时的位置重新扫掠。
  function nextTarget(sh) {
    if (!sh.targets?.some(t => !t.dead) && !B.mobs?.some(m => !m.dead && !m.falling)) return false;
    const probe = { ...sh, x: sh.contact.cx, y: sh.contact.cy, piercing: true };
    for (let i = 0; i < T.PREVIEW_STEPS; i++) {
      const hit = advance(probe, sh.to, T.PREVIEW_STEP);
      if (hit) return !!(hit.layer || hit.mob) && impactPower(probe) > 0;
    }
    return false;
  }

  // 受阻的每一发只产生一个弹着。墙根与墙顶的接触点由规则层确定，碎屑方向交给画面。
  function terrainImpact(from, id, contact, big, nearMiss, hot, powder, power = 1) {
    const { x, y, key, result } = contact, wall = result.cover || B.ter.crates[result.crate];
    const debris = !wall && !contact.inside && SA.TerrainDamage?.material(B.ter, x);
    from.events.terrainBlock++;
    B.ter.works?.impact(from, id, contact, hot, powder, power);
    const face = wall ? (x === wall.x0 ? -1 : x === wall.x1 ? 1 : 0) : 0;
    emit('impact', { x, y, big: !!big, p: isP(from), terrain: wall?.kind || 'ground', blocker: key,
      face, debris, inside: !!contact.inside, w: id, ...(powder ? { splash: powder.splash.r } : {}), ...(nearMiss ? { nearMiss: true } : {}) });
    if (wall?.post) SA.TerrainDamage.strike(B.ter, id, wall, x, power);
    else if (!wall && !contact.inside) SA.TerrainDamage?.impact(B.ter, id, x, power);
  }

  // 一发只有一个主爆心。先在同一份地形上收集车件、兵群、掩体和地面，再逐项兑现。
  // 直击幸存者仍参加本次独立计甲；锅炉、滚桶等殉爆有自己的来源。
  function detonate(sh, res, first, broken) {
    const { splash } = sh.weapon;
    if (!splash || sh.contact?.inside || first?.armor === 'bounce') return;
    const { x, y, strike } = sh, id = sh.weaponCell.id;
    const amount = sh.payload, targets = [];
    for (const to of sh.targets || []) {
      if (to.dead) continue;
      const shot = { ...sh, dmg: amount, to };
      const shield = to === sh.to && first?.layer && B.trial?.roofCover;
      targets.push([shot, splashTargets(shot, shield ? first : { sourceId: id, strike }, shield)]);
    }
    // 一窗多片、一座机关多个碰撞体都只结算最强的一处，直击表面已有自己的结算。
    const nearby = new Map(), works = B.ter.works;
    const owner = p => p.post || (p.role === 'pane' ? works.panes[p.pane] :
      p.station != null ? works.stations.items[p.station] : p.rig != null ? works.rigging.items[p.rig] : p);
    const direct = res.cover && owner(res.cover);
    // 将爆风投到最近的实面。被另一件遮住的物体不能因前一件刚好被炸碎而补吃伤害。
    function weight(px, py, part) {
      const k = 1 - Math.hypot(px - x, py - y) / splash.r;
      if (!(k > 0)) return 0;
      const stop = sweep(x, y, px, py);
      if (stop && stop.t < 1 - CONTACT_EPS && (!part || stop.result.cover !== part)) return 0;
      return k * splash.k;
    }
    for (const p of B.ter.solids || []) {
      if (p.dead || !(p.tier || p.post || p.station != null || p.rig != null)) continue;
      const part = owner(p);
      if (part === direct) continue;
      const px = clamp(x, p.x0, p.x1), py = clamp(y, p.y0, p.y1), k = weight(px, py, p);
      if (k > (nearby.get(part)?.k || 0)) nearby.set(part, { x: px, y: py, result: { cover: p }, k });
    }
    const ground = res !== 'ground' && !res.terrainRoof && !res.terrainRock && !res.cover?.post &&
      !sh.weapon.effects?.some(e => e.kind === 'terrain') && weight(x, groundAt(x));
    const soldiers = [];
    if (sh.from.side === 'p' && B.mobs) for (const m of B.mobs) {
      if (m.dead || m.falling) continue;
      const k = weight(clamp(x, m.x - m.w / 2, m.x + m.w / 2), clamp(y, m.y - m.h, m.y));
      if (k) soldiers.push([m, amount * k]);
    }
    sh.detonated = true;
    for (const [shot, parts] of targets) applySplash(shot, parts, shot.to === sh.to ? broken : null);
    for (const [mob, dmg] of soldiers) B.mobSystem.strike(mob, dmg, 'blast', sh);
    for (const contact of nearby.values()) {
      const p = contact.result.cover;
      if (p.post) SA.TerrainDamage?.strike(B.ter, id, p, contact.x, sh.power * contact.k);
      else B.ter.works?.impact(sh.from, id, contact, sh.hot, sh.weapon, sh.power * contact.k, true);
    }
    if (ground) SA.TerrainDamage?.impact(B.ter, id, x, sh.power * ground);
    if (res.layer || res.mob) {
      B.ter.works?.climate.ignite(x, y, 47, sh.from);
      B.ter.works?.flood?.burst(x, y, sh.weapon);
    }
  }

  // 原有顶甲试验需要把全部拆件延迟到最后。其他情况仍按行列顺序逐件立即结算。
  function applySplash(sh, targets, broken) {
    for (const area of targets) {
      const cell = sh.to.v[area.layer][area.r][area.c];
      if (!solidPart(sh.to, cell)) continue;
      effect(sh.from, sh.weaponCell.id, 'hit');
      damage(sh.to, sh.from, area, projectileDamage(sh.to, sh.from, area, area.amount, sh.weapon), broken);
    }
    if (broken) for (const part of broken) destroy(sh.to, sh.from, part);
  }

  // 范围效果以命中瞬间的车体为准。沿本车网格逐列查看上方装甲，倾斜、镜像和一件占多格均不改变覆盖比例。
  // 同层与外露侧挂沿用原衰减。下层完全遮住时范围伤害减半，部分覆盖按宽度折算，同一列不重复减免。
  function splashTargets(sh, first, shield) {
    const def = sh.to, splash = sh.weapon.splash, targets = [];
    const { x, y } = sh;
    // 击中锤面时沿用交点处的姿态。击中其他物体时也按爆炸时刻查询钟锤遮挡。
    const swing = sh.contact?.swing || B.ter.works?.clock?.path(sh.clockAt, 0);
    SA.V.each(def.v, (cell, r, c, layer) => {
      if (!solidPart(def, cell) || (B.trial?.arenaShow && layer === 'side')) return;
      const [cx, cy] = modCenter(def, layer, r, c);
      const k = (1 - Math.hypot(cx - x, cy - y) / splash.r) * splash.k;
      if (!(k > 0) || (sweptTerrain() && sweep(x, y, cx, cy, 0, null, false, undefined, swing))) return;
      let cover = 0;
      if (shield && layer === 'body' && r > first.hitR) {
        const width = SA.fp(cell).w;
        for (let col = c; col < c + width; col++) {
          for (let row = first.hitR; row < r; row++) {
            const top = def.occ[row][col]?.cell;
            if (alive(top) && M[top.id].layer === 'body' && M[top.id].armor) { cover += 1 / width; break; }
          }
        }
      }
      targets.push({ layer, r, c, cover, source: 'splash', sourceId: first.sourceId, strike: first.strike, amount: sh.dmg * k * (1 - 0.5 * cover) });
    });
    // 保持主体、侧挂各自按行列的判定顺序，避免枚举次序改变护甲抽样或连锁爆炸的来源。
    return targets.sort((a, b) => (a.layer === b.layer ? 0 : a.layer === 'body' ? -1 : 1) || a.r - b.r || a.c - b.c);
  }

  // 主体直毁与失去支承的部件共用位置信息。事件不持有模块引用，后续连锁刷新也不会篡改记录。
  function breakEvent(def, layer, r, c, detached, strike = 0, sourceId = null, parent) {
    // 最后一个驾驶舱随支点掉落和直接被打穿是两种败因。多驾驶舱只看最后一次实际损失。
    if (SA.isCockpit(def.v[layer][r][c].id)) {
      def.lastCockpitFell = detached;
      if (def === B.e && !B.headless) def.exitSeat = detached ? null : modCenter(def, layer, r, c);
    }
    const stairs = B.ter?.works?.stairs;
    if (B.headless && !B.onEvent && !stairs) return;
    const cell = def.v[layer][r][c], [x, y] = modCenter(def, layer, r, c);
    // 击毁时只崩出一块铁料，原件和残架仍由车辆系统结算。无画面模拟也要滚落。
    if (stairs && layer === 'body') stairs.release('scrap', def, x, y);
    // 只在正式对局保留本车的损失顺序。战场向前对齐过车身，战报必须还原到车间列号。
    // 脱落仅记录丢失支撑的事实，不把引发断裂的炮弹写成每个脱落件的直接伤害来源。
    let link;
    if (def === B.p && !B.headless && !B.trial && !B.opening) {
      link = B.losses.length;
      const loss = { t: B.t, layer, r, c: c - B.pShift, detached, sourceId };
      if (parent != null) loss.parent = parent;
      B.losses.push(loss);
    }
    // 对手按实伤排序，不能用数组序号回指。断点记录挂在受击件上，互相关联只拷贝坐标。
    // 没挨过炮的脱落件仅画在支点旁边，不往伤害表里塞一笔零伤或虚报剩余耐久。
    if (B.dealtParts && (B.gauntlet ? !isP(def) : def === B.e)) {
      let hit = B.dealtParts.get(cell);
      if (!detached) link = hit;
      else {
        if (parent) (parent.fallen ||= []).push({ layer, r, c: c - (def.reportShift ?? B.eShift), detached: true });
        // 没挨过炮的枪也可能随支点脱落。单独保留原因，不让零实伤挤进伤害榜或计入额外奖励。
        if (!hit && SA.isGun(cell.id)) {
          hit = {};
          (B.fallenGuns ||= new Map()).set(cell, hit);
        }
        if (hit) {
          hit.detached = true;
          if (parent) hit.support = { layer: parent.layer, r: parent.r, c: parent.c };
        }
      }
    }
    emit('break', { p: isP(def), ...(def.unitId && { unit: def.unitId }), layer, r, c, x, y, id: cell.id, mt: cell.mt || 1, detached, strike, vx: def.vx,
      ...(def.frame.bucket?.cell === cell ? { angle: tiltOf(def) - (facesRight(def) ? 1 : -1) * def.frame.bucket.angle } : {}),
      // 桥面残骸保留当前路线层，供画面层正确贴地。
      routeLayer: def.routeLayer ? 1 : 0 });
    return link;
  }

  // Boss 专属重力塌落物理：拆毁底层支撑模块时，上方悬空部件向下塌落到残余支撑座上继续作战，
  // 杜绝普通车那种“打断一格底座就整座塔飞出消失 / 提前悬空秒杀驾驶舱”的逃课打法。
  function bossGravityCollapse(def) {
    const floor = SA.V.floorRow ? SA.V.floorRow(def.v) : K.ROWS - 2;
    let anyMoved = false;
    for (let pass = 0; pass < K.ROWS; pass++) {
      const supported = SA.V.supportedCells(def.v, def.occ);
      const floating = [];
      SA.V.each(def.v, (cell, r, c, layer) => {
        if (layer !== 'body' || !alive(cell) || supported.has(cell)) return;
        if (M[cell.id]?.layer === 'chassis') return;
        floating.push({ cell, r, c });
      });
      if (!floating.length) break;
      // 自下而上（r 从大到小）依次下落，保证底层先坐实、上层再落到下层顶部。
      floating.sort((a, b) => b.r - a.r || a.c - b.c);
      let movedThisPass = false;
      for (const item of floating) {
        const { cell, r, c } = item;
        if (def.v.body[r][c] !== cell || !alive(cell)) continue;
        const f = SA.fp(cell);
        const maxR = Math.min(K.ROWS - f.h, floor - f.h);
        if (r >= maxR) continue;
        // 寻找最深可落行（允许砸碎下方死掉的残骸空壳，但不能穿透存活实心部件）
        let targetR = r;
        for (let tryR = r + 1; tryR <= maxR; tryR++) {
          let blocked = false;
          for (let i = 0; i < f.h && !blocked; i++) {
            for (let j = 0; j < f.w; j++) {
              const o = def.occ[tryR + i]?.[c + j];
              if (o && o.cell !== cell && alive(o.cell)) { blocked = true; break; }
            }
          }
          if (blocked) break;
          targetR = tryR;
        }
        if (targetR <= r) continue;
        const dr = targetR - r;
        // 收集附着在该主体模块上的侧挂件一起下沉
        const riders = [];
        for (let sr = r; sr < r + f.h; sr++) {
          for (let sc = c; sc < c + f.w; sc++) {
            const scell = def.v.side[sr]?.[sc];
            if (scell && alive(scell)) {
              riders.push({ cell: scell, sr, sc, sf: SA.fp(scell) });
              def.v.side[sr][sc] = null;
              const sf = SA.fp(scell);
              for (let i = 0; i < sf.h; i++) for (let j = 0; j < sf.w; j++) if (def.occS[sr + i]?.[sc + j]?.cell === scell) def.occS[sr + i][sc + j] = null;
            }
          }
        }
        // 清理目标区域的死残骸占位并搬迁主体模块
        def.v.body[r][c] = null;
        for (let i = 0; i < f.h; i++) for (let j = 0; j < f.w; j++) if (def.occ[r + i]?.[c + j]?.cell === cell) def.occ[r + i][c + j] = null;
        for (let i = 0; i < f.h; i++) {
          for (let j = 0; j < f.w; j++) {
            const deadOcc = def.occ[targetR + i]?.[c + j];
            if (deadOcc && !alive(deadOcc.cell)) {
              def.v.body[deadOcc.r][deadOcc.c] = null;
              const df = SA.fp(deadOcc.cell);
              for (let di = 0; di < df.h; di++) for (let dj = 0; dj < df.w; dj++) if (def.occ[deadOcc.r + di]?.[deadOcc.c + dj]?.cell === deadOcc.cell) def.occ[deadOcc.r + di][deadOcc.c + dj] = null;
            }
          }
        }
        def.v.body[targetR][c] = cell;
        const entry = { cell, r: targetR, c };
        for (let i = 0; i < f.h; i++) for (let j = 0; j < f.w; j++) def.occ[targetR + i][c + j] = entry;
        // 同步搬迁侧挂件与武器冷却计时器
        for (const rd of riders) {
          const nsr = rd.sr + dr;
          if (nsr + rd.sf.h <= K.ROWS && !def.v.side[nsr][rd.sc]) {
            def.v.side[nsr][rd.sc] = rd.cell;
            const sEntry = { cell: rd.cell, r: nsr, c: rd.sc };
            for (let i = 0; i < rd.sf.h; i++) for (let j = 0; j < rd.sf.w; j++) def.occS[nsr + i][rd.sc + j] = sEntry;
            const ok = `${rd.sr},${rd.sc},s`, nk = `${nsr},${rd.sc},s`;
            if (def.timers[ok] != null) { def.timers[nk] = def.timers[ok]; delete def.timers[ok]; }
            if (def.reloadTotals[ok] != null) { def.reloadTotals[nk] = def.reloadTotals[ok]; delete def.reloadTotals[ok]; }
            if (def.elev[ok] != null) { def.elev[nk] = def.elev[ok]; delete def.elev[ok]; }
          }
        }
        const ok = `${r},${c},b`, nk = `${targetR},${c},b`;
        if (def.timers[ok] != null) { def.timers[nk] = def.timers[ok]; delete def.timers[ok]; }
        if (def.reloadTotals[ok] != null) { def.reloadTotals[nk] = def.reloadTotals[ok]; delete def.reloadTotals[ok]; }
        if (def.elev[ok] != null) { def.elev[nk] = def.elev[ok]; delete def.elev[ok]; }
        const [cx, cy] = modCenter(def, 'body', targetR, c);
        emit('boss_collapse', { x: cx, y: cy, id: cell.id, rows: dr });
        movedThisPass = true;
        anyMoved = true;
      }
      if (!movedThisPass) break;
    }
    return anyMoved;
  }

  // 只摘下刚失去最后一条承力路径的部件。结算仍按原装车位置维修，战斗占格中则不能留下隐形撞墙。
  // 脱落不计第二份伤害，也不会把尚未受击的罐子和弹架当作被直接打爆。
  function detachUnsupported(def, strike, parent) {
    if (def.boss && !B.opening) bossGravityCollapse(def);
    const next = SA.V.supportedCells(def.v, def.occ);
    // Boss 塌落到支撑座高度（底座行）的部件及未破盾驾驶舱均保持在车上，不被提前悬空判死。
    if (def.boss && !B.opening) {
      const floor = SA.V.floorRow ? SA.V.floorRow(def.v) : K.ROWS - 2;
      const grounded = new Set(next);
      // 先收录已落到底座行的主体模块与未破盾驾驶舱，再向上做四邻连通扩散，确保坐实的一整堆组件都存活。
      const queue = [];
      SA.V.each(def.v, (cell, r, c, layer) => {
        if (layer !== 'body' || !alive(cell) || grounded.has(cell)) return;
        const f = SA.fp(cell);
        if (r + f.h >= floor || (!def.bossShieldBroken && SA.isCockpit(cell.id))) {
          grounded.add(cell);
          queue.push({ cell, r, c });
        }
      });
      while (queue.length) {
        const cur = queue.shift(), f = SA.fp(cur.cell);
        for (let i = -1; i <= f.h; i++) for (let j = -1; j <= f.w; j++) {
          if ((i === -1 || i === f.h) === (j === -1 || j === f.w)) continue;
          const o = def.occ[cur.r + i]?.[cur.c + j];
          if (o && alive(o.cell) && !grounded.has(o.cell)) {
            grounded.add(o.cell);
            queue.push(o);
          }
        }
      }
      // 宿主在 grounded 中的侧挂件同样保留
      SA.V.each(def.v, (cell, r, c, layer) => {
        if (layer !== 'side' || !alive(cell) || grounded.has(cell)) return;
        const host = def.occ[r]?.[c];
        if (host && grounded.has(host.cell)) grounded.add(cell);
      });
      for (const cell of grounded) next.add(cell);
    }
    let detached = false;
    SA.V.each(def.v, (cell, r, c, layer) => {
      if (!alive(cell) || next.has(cell) || !def.supported.has(cell)) return;
      detached = true;
      cell.hp = 0;
      // 试驾侧挂与宿主一起失效，不计额外伤害、掉件或观众反应，也不单独飞出去。
      const mounted = B.trial?.arenaShow && layer === 'side';
      if (!mounted) breakEvent(def, layer, r, c, true, strike, null, def.lostSupport?.get(cell) ?? parent);
      if (layer === 'side' && !mounted) effects()?.looseMount(def, layer, r, c);
      const f = SA.fp(cell), occ = layer === 'side' ? def.occS : def.occ;
      for (let i = 0; i < f.h; i++) for (let j = 0; j < f.w; j++) occ[r + i][c + j] = null;
    });
    def.supported = next;
    return detached;
  }

  function destroy(def, att, imp) {
    const cell = def.v[imp.layer][imp.r][imp.c];
    cell.hp = 0;
    if (att) att.events.destroyed++;
    // 贯穿只在同一弹丸打碎首件后发生。殉爆、溅射和支点脱落没有 through 来源。
    if (att?.side === 'p' && def?.side === 'e' && imp.source === 'through') B.pierced = true;
    const parent = breakEvent(def, imp.layer, imp.r, imp.c, false, imp.strike, imp.sourceId);
    const [x, y] = modCenter(def, imp.layer, imp.r, imp.c);
    emit('boom', { x: x, y: y });
    emit('shatter', { x: x, y: y, cell: cell });
    if (imp.flatten) flatten(def, imp.r, imp.c, !imp.strike, imp.strike);
    const f = SA.fp(cell);
    const m = M[cell.id];
    if (cell.id === 'track' && !def.thrown) effects()?.trackDebris(x);
    // 蓄压罐只有在罐内存量超过一半时才会因击毁爆炸；普通爆炸模块保持原规则。
    const pressurized = cell.id === 'pressure_tank' && def.storeMax > 0 && def.store > def.storeMax * T.STORE_BURST_RATIO;
    // 装填状态属于被击毁的实车，同坐标的主车、僚机和其他敌车不能代它决定是否殉爆。
    const wkey = `${imp.r},${imp.c},b`;
    const loaded = !(def.timers[wkey] > 0);
    const broken = { cell, r: imp.r, c: imp.c };
    if (imp.layer === 'body') B.circuit?.spill(def, broken, imp.reaction);
    if (m.explode && (cell.id !== 'pressure_tank' || pressurized) && (cell.id !== 'rocket_rack' || loaded)) {
      // 热爆沿用原四邻伤害。父反应只挂在这一层调用中，内层返回后继续指回外炉。
      const flash = B.circuit?.explosion(def, broken, m.explode, imp.reaction);
      const damagePerPart = flash?.damage ?? m.explode;
      // 爆炸可能递归打掉另一根支柱。记下此刻已断开的活件，不能让内层爆炸冒领。
      // 仍按原顺序结算爆炸实伤；随后被直接炸毁的部件不会进入脱落分支。
      if (parent != null && imp.layer === 'body') {
        const linked = SA.V.supportedCells(def.v, def.occ);
        def.lostSupport ??= new WeakMap();
        for (const part of def.supported) {
          if (alive(part) && !linked.has(part) && !def.lostSupport.has(part)) def.lostSupport.set(part, parent);
        }
      }
      emit('boom', { x: x, y: y, n: 30 });
      // 波及外圈紧贴的每个模块（各炸一次）
      const hit = new Set();
      for (let i = -1; i <= f.h; i++) for (let j = -1; j <= f.w; j++) {
        if ((i === -1 || i === f.h) === (j === -1 || j === f.w)) continue;   // 只要上下左右，不要对角和自己
        const r = imp.r + i, c = imp.c + j;
        if (r < 0 || r >= K.ROWS || c < 0 || c >= K.COLS) continue;
        const o = def.occ[r][c];
        if (o && alive(o.cell) && !hit.has(o.cell)) {
          hit.add(o.cell);
          if (B.ter?.points && sweep(x, y, ...modCenter(def, 'body', o.r, o.c))) continue;
          const blast = { layer: 'body', r: o.r, c: o.c, source: 'blast', sourceId: cell.id };
          if (flash) blast.reaction = flash.reaction;
          damage(def, att, blast, damagePerPart);
        }
      }
    }
    // 只把失去支撑的原因带给观察器。锅炉爆炸等独立伤害仍无弹丸编号，不能合并为原炮的第二笔输出。
    if (imp.layer === 'body') detachUnsupported(def, imp.strike, parent);
    if (def.boss && !B.opening && !def.bossShieldBroken) checkBossShield(def);
    refresh(def);
  }

  // ---------- 移动与撞击 ----------
  // 起步：停稳后要先让锅炉「库吃库吃」憋几口蒸汽，才开得动；越重憋得越久
  const spoolTime = (s) => clamp(T.SPOOL_BASE + s.mass * T.SPOOL_MASS, T.SPOOL_MIN, T.SPOOL_MAX) * s.spoolK;
  function chuff(s, dt) {
    s.chuffT -= dt;
    if (s.chuffT > 0) return;
    s.chuffT = T.CHUFF_INTERVAL;
    s.rock = 1;
    effects()?.chuff(s);
  }

  // 承载面切向重力再投回世界横轴，返回相对重力加速度的有符号比例。
  // 多脚跨岸或轮组骑在折角时没有共同斜面，仍由原牵引、悬挂与溜坡处理局部高差。
  function roadGravity(s) {
    const h = s.support;
    if (!s.vx || !s.frame.nose || s.airDuration || s.anchorUntil > B.t || B.ter?.id === 'balance') return 0;
    let slope;
    if (h) {
      if (h.air || !h.coverage || h.hi <= h.lo || !s.kw) return 0;
      const plane = B.ter.segment(h.lo);
      if (plane !== B.ter.segment(h.hi) || plane.slope * s.kw <= 0) return 0;
      slope = plane.slope;
    } else {
      if (s.floorContacts?.length === 0) return 0;
      slope = s.floorSlope || 0;
    }
    return slope / (1 + slope * slope);
  }

  // 惯性：起步要憋气再加速，松开/反向要先制动滑行；越重越慢
  function drive(s, dt) {
    rockChassis(s, dt);
    // 上帧车速包含收绳分量；先恢复自主驱动速度，避免高目标速度的限加速吞掉绳索抵抗。
    // 外部收绳独立推进后再合成实际车速，移动、碰撞、炮口和下一帧供能仍使用同一份 vx。
    // 收绳解除时把已有分量留在实际惯性里，由原 drive 自然制动/加速；不能在断绳帧直接扣掉它。
    const roadVx = s.vx, pull = s.tetherPullVx || 0, previousPull = pull ? s.appliedTetherVx || 0 : 0;
    s.vx -= previousPull;
    let dir = s.dead || s.anchorUntil > B.t || lostGrip(s) || s.crouch > 0 || s.jumpCharge > 0 ? 0 : s.dir;
    if (s.chassisId === 'biped' && (s.crouch > 0 || s.jumpCharge > 0)) s.vx = 0;
    s.spooling = false;
    // 换向时制动与蓄汽并行。即便低帧率下单帧刹过了零点，也一定先停稳，再用牵引力反向。
    const reversing = dir * s.vx < 0;
    if (dir && (reversing || Math.abs(s.vx) < T.START_SPEED) && s.speed > 0 && s.power > 0) {
      if (s.spoolDir !== dir) { s.spoolDir = dir; s.spool = spoolTime(s); s.chuffT = 0; }
      if (s.spool > 0) { s.spool -= dt; s.spooling = true; chuff(s, dt); dir = 0; }
    } else if (!dir) s.spoolDir = 0;
    s.rock = Math.max(0, s.rock - dt * T.ROCK_DECAY);
    // 最高速度 = 底盘速度 × 动力比（锅炉富余可按 K.SPEED_BOOST 超速）
    // 地形：泥地减速、上坡慢下坡快
    const road = s.airDuration > 0 ? { top: 1, acc: 1, brake: 1, grip: 1 } : terrainK(s, dir || Math.sign(s.vx));
    const tk = B.ter?.damage && !s.airDuration ? SA.TerrainDamage.road(B.ter, s, road) : road;
    // 额定速度只约束传动。坡面可以带动车轮继续加速，超出原打滑界限则照常制动。
    const slope = roadGravity(s), downhill = Math.max(0, dir * slope);
    const gravity = SA.Phys.GRAVITY / SA.Phys.PX_M;
    const own = s.speed * (s.speedMul || 0) * tk.top * s.statMultipliers.speed;
    const skidAt = own * T.SKID_SPEED_MULT + T.SKID_SPEED_OFFSET;
    const top = dir * (downhill && own ? Math.min(skidAt, own * (1 + downhill)) : own);
    const k = clamp(Math.sqrt(T.MASS_ACCEL_FACTOR / s.mass), T.MASS_ACCEL_MIN, T.MASS_ACCEL_MAX);
    const braking = s.vx !== 0 && (top === 0 || Math.sign(top) !== Math.sign(s.vx) || Math.abs(top) < Math.abs(s.vx));
    // 被撞飞（速度超过自己能开出的最高速度）：履带和脚在地上打滑，急停。正常松手 / 掉头仍按原来的刹车慢慢停
    const skid = braking && Math.abs(s.vx) > skidAt;
    // 打滑时沿用原撞击冲量。地表只影响后续制动，草皮反向先滑过一小段，再咬住底土。
    const brake = reversing && tk.reverse != null ? tk.reverse : tk.brake;
    let acc = (braking ? Math.max(K.BRAKE * s.brakeK * brake, skid ? K.SKID * brake : 0) * s.statMultipliers.brake : K.ACCEL * s.accelK * tk.acc) * k;
    // 原干地刹车已经包含松手阻力。涨水预判和实际制动都只叠加承重面相对干土的差额。
    const watchWater = B.ter?.works?.water.pools.length;
    const drag = (braking || watchWater) && s.support
      ? SA.Phys.GRAVITY * SA.Phys.ROLL * (tk.roll - 1) / SA.Phys.PX_M * s.support.coverage : 0;
    if (braking) acc = Math.max(0, acc + drag);
    // 自主牵引力受本车动力限制；外部绳索提供收绳力，无动力车辆也能被拖动。
    // 四足全部失载时，脚下没有可传力的坡面。保留水平惯性，重新接地才计算爬坡和滚阻。
    if (!braking && dir && !(s.chassisId === 'quad' && s.support?.air)) {
      const [left, right] = span(s), front = dir > 0 ? right : left, back = dir > 0 ? left : right;
      const grade = downhill ? -downhill : s.support ? -dir * s.kw :
        (surfaceAt(s, back) - surfaceAt(s, front)) / Math.max(1, right - left);
      const kg = s.mass * 1000, metresPerSec = Math.abs(roadVx) * SA.Phys.PX_M;
      // 巨塔连续长坡提供履带低挡。只降低牵引换算的最低车速，不补功率，离坡、断汽和四足仍走原规则。
      const crawl = s.chassisId === 'track' && grade > 0 ? B.ter?.def?.stairs?.crawl ?? 0.4 : 0.4;
      const tractionN = (Math.max(0, s.driveAvailableKw || 0) + (s.wheelBoost || 0)) * 1000 * SA.Phys.TRANSMISSION * tk.grip / Math.max(crawl, metresPerSec);
      const resistanceN = kg * SA.Phys.GRAVITY * (SA.Phys.ROLL * (tk.roll ?? 1) + grade);
      // 上坡先消耗已有惯性。坡向重力超过驻车摩擦后，由下方的有符号速度接管。
      const net = (tractionN - resistanceN) / kg / SA.Phys.PX_M;
      const physicalAcc = s.support ? net : Math.max(0, net);
      // 真实牵引与踏板响应分别限幅，取较小值，坡向重力只计一次。达到额定速度后只留顺坡分量。
      const engine = acc * (s.wheelBoost ? 1.6 : 1);
      const thrust = downhill && dt ? clamp((own - Math.abs(s.vx)) / dt, 0, engine) + Math.min(engine, gravity) * downhill : engine;
      acc = Math.min(thrust, physicalAcc);
    }
    // 沿坡重力和库仑摩擦均投影回水平轴。正常坡段保留制动；断汽时驻车能力降低。
    // 配重桥已经单独结算桥面滑移，悬空和被锚住时不再重复施力。
    const grade = s.support && !s.support.air && !s.airDuration && !(s.anchorUntil > B.t) &&
      B.ter.id !== 'balance' ? s.kw : 0;
    const loose = grade && B.ter.def.rockfall === 'chalk';
    // 油膜的刹车衰减描述滑行中的制动距离。静止时按剩余抓地力驻车，不能把缓坡当作冰坡。
    const parking = grade && s.oil ? Math.min(tk.grip, s.support.road.brake) : tk.brake;
    const hold = (s.driveAvailableKw > 0 ? loose ? 0.43 : 0.52 : 0.29) *
      Math.min(1, parking / Math.max(0.1, s.support?.coverage || 1));
    // 在底盘跨度内量坡，避免把塌陷断面、炮坑边缘的一小段陡折算成整车所在的斜面。
    let incline = grade;
    if (Math.abs(grade) > 0.4) {
      const x = s.support.center, r = (s.frame.nose - s.frame.rear) / (2 * Math.hypot(1, grade));
      const slope = (groundAt(x + r) - groundAt(x - r)) / (2 * r);
      if (grade * slope > 0 && Math.abs(slope) < 1) incline = slope;
    }
    // 已经倒滑时，换向制动不是额外动力。按低挡可用牵引检查能否重新咬坡，
    // 避免缺少动力的车在零速和一个步长的倒滑之间来回跳动。
    let slip = Math.abs(incline) > hold && !dir;
    if (Math.abs(incline) > hold && dir * grade < 0 && (reversing || acc <= 0)) {
      const crawl = s.chassisId === 'track' ? B.ter.def.stairs?.crawl ?? 0.4 : 0.4;
      const pull = ((s.driveAvailableKw || 0) + (s.wheelBoost || 0)) * SA.Phys.TRANSMISSION * tk.grip;
      slip = pull < s.mass * SA.Phys.GRAVITY * (Math.abs(incline) + SA.Phys.ROLL * tk.roll) * crawl;
    }
    // 以踏板最大响应限幅重力，二者均为像素每秒²。坡向比例无量纲，符号由车速决定。
    // 顺坡减弱刹车，上坡帮助制动。越过驻车极限的溜坡单独结算，不在这里逆转车速。
    const coast = slope * Math.sign(s.vx);
    if (braking) acc -= coast * Math.min(gravity, acc);
    if (watchWater) {
      // 涨水预判按松油门所用的制动能力计算，避免用反向指令自身反复改变预判。
      const stop = Math.max(0, K.BRAKE * s.brakeK * tk.brake * s.statMultipliers.brake * k + drag);
      s.coastDecel = stop - coast * Math.min(gravity, stop);
    }
    if (s.vy > 0 && s.support?.air) acc = 0; // 离地后保持水平速度，落地再传递牵引。
    if (slip) {
      const downhill = Math.sign(grade), friction = s.vx * grade < 0 ? -hold : hold * 0.84;
      s.vx += downhill * dt * SA.Phys.GRAVITY / SA.Phys.PX_M * (Math.abs(incline) - friction) / (1 + incline * incline);
    }
    else if (s.airDuration > 0) s.vx += clamp(dir * s.speed * 0.25 - s.vx, -25 * dt, 25 * dt);
    else if (acc < 0) s.vx = Math.sign(s.vx) * Math.max(0, Math.abs(s.vx) + acc * dt);
    else s.vx += clamp((reversing ? 0 : top) - s.vx, -acc * dt, acc * dt);
    // 越过牵引极限的横风仍需经过碰撞、阻挡和原本的边界限制。保留惯性，风停后由车轮自行制动。
    if (s.windPush && !(s.anchorUntil > B.t)) s.vx += s.windPush * dt;
    // 留下未叠加收绳的自由速度和驾驶目标，用于区分相对牵拉与两车共同平移。
    s.freeDriveVx = s.vx; s.driveTargetVx = top;
    // 铁链绷紧时快速建立牵引；处于质量/抓地劣势的一方反向倒车会被绳索张力压制打滑，确保重车能拽动轻车。
    const pullAcc = K.ACCEL * k * 3.2;
    s.appliedTetherVx = pull ? previousPull + clamp(pull - previousPull, -pullAcc * dt, pullAcc * dt) : 0;
    const dragShare = s.tetherDragShare || 0;
    if (s.appliedTetherVx && dragShare > 0.52 && s.vx * s.appliedTetherVx < 0) {
      const suppress = clamp((dragShare - 0.5) * 1.45, 0, 0.72);
      s.vx *= 1 - suppress;
    }
    s.vx += s.appliedTetherVx;
    // 颠簸：速度变化越猛越颠（起步、刹车、撞击），慢慢平复
    // 颠簸：当前速度和「平滑速度」的差（起步、刹车、撞击时大；开火的小后坐几乎不算）
    s.vxs = (s.vxs == null ? s.vx : s.vxs + (s.vx - s.vxs) * Math.min(1, dt * T.SPEED_SMOOTHING));
    if (dt > 0) s.jolt += (Math.min(T.JOLT_MAX, Math.abs(s.vx - s.vxs) / T.JOLT_SPEED_REFERENCE) - s.jolt) * Math.min(1, dt * T.JOLT_SMOOTHING);
    if (!B.headless && !s.support && braking && Math.abs(s.vx) > T.BRAKE_DUST_SPEED) effects()?.brakeDust(s, dt);
    // 自由场地可无限延伸；有限场地在本帧碰撞与推挤结束后统一钳住整车外沿。
    let nx = s.x + s.vx * dt;
    if (B.mobSystem && !s.dead && (s.side === 'p' || B.gauntlet) && nx !== s.x) {
      const dir = Math.sign(s.vx), room = B.mobSystem.cauldronRoom(s, dir);
      if (room < Math.abs(nx - s.x)) {
        nx = s.x + dir * room;
        s.vx = (nx - s.x) / dt;
      }
    }
    // 货箱：不经撞，车一顶上去就碾碎（车越重、越快碎得越快），碾的时候车速被拖慢；碎了留一堆碎木，开过去再慢一点
    if (B.ter && s.airHeight <= 0) {
      const [L, R] = span(s);
      for (let k2 = 0; k2 < B.ter.crates.length; k2++) {
        const cb = B.ter.crates[k2];
        if (cb.dead) continue;
        const dx = nx - s.x;
        let stop = null;
        if (dx > 0 && R <= cb.x0 + T.CRATE_EDGE_MARGIN && R + dx > cb.x0) stop = s.x + (cb.x0 - R);
        else if (dx < 0 && L >= cb.x1 - T.CRATE_EDGE_MARGIN && L + dx < cb.x1) stop = s.x + (cb.x1 - L);
        if (stop == null) continue;
        const v = Math.abs(s.vx), hit = !cb.touch;   // 刚撞上的那一下另算冲击
        if (hit) contact(s, 'crate', dx > 0 ? cb.x0 : cb.x1, cb.y0);
        cb.touch = 0.15;
        let dmg = s.mass * (T.CRATE_DAMAGE_BASE + v * T.CRATE_DAMAGE_SPEED) * dt * (s.rams ? T.CRATE_RAM_MULTIPLIER : 1);
        if (hit && v > T.CRATE_IMPACT_SPEED) dmg += s.mass * v * T.CRATE_IMPACT_FACTOR * (s.rams ? T.CRATE_RAM_IMPACT_MULTIPLIER : 1);
        hitCrate(k2, dmg, true);
        if (cb.dead) { s.vx *= T.CRATE_SLOWDOWN; continue; }      // 碾碎了：冲过去，只丢一点速度
        nx = stop;
        s.vx = Math.sign(s.vx) * Math.min(Math.abs(s.vx), T.CRATE_PUSH_SPEED_MAX);   // 还没碎：顶着慢慢碾
      }
    }
    if (B.ter?.works) nx = B.ter.works.move(s, nx, dt);
    // 在接地之前截住本步已经撞到路障的行程，避免同一只脚先越界、再被拉回触发反向步。
    if (s.support && B.bounds) {
      const [left, right] = span(s);
      const x = clamp(nx, s.x + B.bounds.left - left, s.x + B.bounds.right - right);
      if (x !== nx) {
        contact(s, 'wall', nx < x ? B.bounds.left : B.bounds.right, pivY(s));
        nx = x; s.vx = 0;
      }
    }
    // 真实锁足、打滑和制动仍在接地前结算。动画按同一滑移比例消费碰撞修正后的净位移。
    const displacement = nx - s.x;
    if (s.support) {
      const slide = SA.Terrain.slip(s, B.ter, displacement, braking, reversing, dir && Math.abs(s.vx) < own);
      s.roadSlip = dt ? slide / dt : 0;
      s.roadBrake = braking;
      if (!B.headless && displacement) s.anim.drive.traction = (displacement - slide) / displacement;
    }
    s.x = nx;
    settle(s, dt);
  }

  // ---------- 逐行碰撞 ----------
  // 两车只在「同一高度的行」上相撞：每一行各自最前端的模块互相顶住。
  // 这样底盘伸得再长也只在底盘那一行挡路，上层的撞角可以从光秃秃的底盘上方越过去撞到后面的模块。
  // 每一行子格最前端的活模块（占格表里的 { cell, r, c }），没有就是 null
  const rowFront = (s, r) => { for (let c = K.COLS - 1; c >= 0; c--) { const o = s.occ[r][c]; if (o && solidPart(s, o.cell) && !(o.cell.id === 'biped' && (r >= bipedLegStart(s) ? s.bipedLegDead : s.bipedHipDead))) return o; } return null; };
  const rowFrontAny = (s, r) => { for (let c = K.COLS - 1; c >= 0; c--) if (s.occ[r][c]) return s.occ[r][c]; return null; };
  const rowEdge = (s, o) => { const b = modBox(s, o.r, o.c, o.cell); return facesRight(s) ? b.x1 : b.x0; };
  // 返回 { gap, rows }：最小间距，以及贴得最近（在 1px 内）的那些行
  // 两车被地形抬到不同高度时，按世界高度对齐：p 的第 r 行对着 e 的第 r + dr 行
  function rowContact(p, e) {
    let gap = Infinity;
    const rows = [];
    const dr = Math.round(((p.yo || 0) + poseOffset(p) - (e.yo || 0) - poseOffset(e)) / C);
    for (let r = 0; r < K.ROWS; r++) {
      let re = r + dr;
      if (p.chassisId === 'biped' || e.chassisId === 'biped') {
        let y = (cellY(r, p) + cellY(r + 1, p)) / 2 - VY - (e.yo || 0) - poseOffset(e);
        const legY = bipedLegStart(e) * C;
        if (e.chassisId === 'biped' && y >= legY) y = legY + (y - legY) / (1 - legCompression(e));
        re = Math.floor(y / C);
      }
      if (re < 0 || re >= K.ROWS) continue;
      const pc = rowFront(p, r), ec = rowFront(e, re);
      if (!pc || !ec) continue;
      const g0 = rowEdge(e, ec) - rowEdge(p, pc);
      rows.push({ r, re, g: g0, pc, ec });
      gap = Math.min(gap, g0);
    }
    // 碰撞热路径只需保留最近接触行。原地压缩避免每帧再次创建筛选数组。
    let count = 0;
    for (let i = 0; i < rows.length; i++) if (rows[i].g <= gap + T.CONTACT_GAP) rows[count++] = rows[i];
    rows.length = count;
    return { gap, dr, rows };
  }

  // 撞角可先接触残骸；失去武器后也可以用活车头从同一条接触线清架。
  function meleeContact(p, e, dr) {
    const pairs = [];
    for (let r = 0; r < K.ROWS; r++) {
      const re = r + dr;
      if (re < 0 || re >= K.ROWS) continue;
      const pf = rowFront(p, r), ef = rowFront(e, re);
      const pa = rowFrontAny(p, r), ea = rowFrontAny(e, re);
      if (pf && ea && (SA.isRam(pf.cell.id) || (!B.trial && !solidPart(e, ea.cell)))) pairs.push({ a: p, d: e, am: pf, dm: ea, r, tr: re, g: rowEdge(e, ea) - rowEdge(p, pf) });
      if (ef && pa && (SA.isRam(ef.cell.id) || (!B.trial && !solidPart(p, pa.cell)))) pairs.push({ a: e, d: p, am: ef, dm: pa, r: re, tr: r, g: rowEdge(e, ef) - rowEdge(p, pa) });
    }
    return pairs;
  }

  // 已毁底盘（履带、轮、腿）不再像存活模块那样把撞击件弹回去，但仍是一大块铁：
  // 撞击件顶进残骸时限速、艰涩地往里挤，按节拍给一次比正常撞击轻的反震，并让两车震动。
  // 只限速和反推，不阻止深入或重叠；伤害只在下方真实再次撞击时结算。
  function grindWreck(melee, dt, p = B.p, e = B.e) {
    if (p) { p.grind = Math.max(0, (p.grind || 0) - dt * T.WRECK_GRIND_FADE); p.grindT = Math.max(0, (p.grindT || 0) - dt); }
    if (e) { e.grind = Math.max(0, (e.grind || 0) - dt * T.WRECK_GRIND_FADE); e.grindT = Math.max(0, (e.grindT || 0) - dt); }
    const done = new Set();
    for (const x of melee) {
      const a = x.a, d = x.d;
      if (x.g > 0 || done.has(a) || !alive(x.am.cell)) continue;
      const dir = facesRight(a) ? 1 : -1, ex = rowEdge(a, x.am), ey = cellY(x.r, a) + HALF;
      // 撞击件前沿此刻压着的那一格：必须是已毁底盘（穿出残骸、碰到活模块或空格都不算）
      const px = ex - dir, dc = facesRight(d) ? Math.floor((px - d.x - PADX) / C) : Math.floor((d.x + VW - PADX - px) / C);
      const under = dc >= 0 && dc < K.COLS ? d.occ[x.tr][dc] : null;
      if (!under || solidPart(d, under.cell) || M[under.cell.id].layer !== 'chassis') continue;
      const rel = dir * (a.vx - d.vx);
      if (rel <= 0 && !(a.dir === dir && canDrive(a))) continue;
      done.add(a);
      const fresh = !a.grinding;
      // 往里挤的相对速度封顶。残骸趴在地上，多出来的速度大半被地面吃掉，只把一小份拱给对方
      const sum = a.mass + d.mass, share = T.WRECK_PUSH_SHARE * a.mass / sum;
      if (rel > T.WRECK_GRIND_SPEED_MAX) {
        const dv = rel - T.WRECK_GRIND_SPEED_MAX;
        a.vx -= dir * dv; d.vx += dir * dv * share;
      }
      a.grind = 1; d.grind = Math.max(d.grind, 0.6);
      if (!fresh && a.grindT > 0) continue;
      a.grindT = T.WRECK_GRIND_INTERVAL;
      // 一次反震：把撞击方往回顶一点（远小于正常撞击的弹开），刚顶上那一下按来速加重
      const k = fresh ? Math.min(T.WRECK_IMPACT_MAX, 1 + Math.max(0, rel - T.WRECK_GRIND_SPEED_MAX) / T.RAM_CLOSING_REFERENCE) : 1;
      const back = T.WRECK_GRIND_RECOIL * k;
      a.vx -= dir * back; d.vx += dir * back * share;
      // 画面（用户 2026-10-10）：挤残骸已不再扣血，持续往里挤时不再一下下震颤；只有刚顶上那一下有火花和晃动
      if (fresh) {
        contact(a, 'wreck', ex, ey, Math.max(6, rel));
        SA.Dyn.kick(a.anim.body, -T.WRECK_GRIND_ANIM * k);
        SA.Dyn.kick(d.anim.body, T.WRECK_GRIND_ANIM * 0.5 * k);
        effects()?.wreckContact(ex, ey, dir);
        B.shake = Math.max(B.shake, 3 + 2 * k);
      }
    }
    if (p) p.grinding = done.has(p);
    if (e) e.grinding = done.has(e);
  }

  // 只拦本次撞击真正碰到的承载甲。多格同时接触按同一冲击处理，不连带近战锤和持续顶推。
  function buffered(def, target, amount) {
    if (amount <= 0) return amount;
    const cover = def.occS[target.r][target.c]?.cell;
    const body = def.occ[target.r][target.c]?.cell;
    const guard = cover?.id === 'buffer_armor' ? cover : SA.armorTrait(body) === 'buffer' ? body : null;
    if (!guard || !alive(guard)) return amount;
    if (guard.impactAt === B.t) return amount * 0.35;
    if (guard.impactAt != null && B.t - guard.impactAt < 2.5) return amount;
    guard.impactAt = B.t;
    guard.workPhase = 0.52;
    effect(def, guard.id, 'hit');
    return amount * 0.35;
  }
  // 低位铲刃在接触当帧卡入履带。先要有冲速和质量优势顶出翻车征兆，再靠持续加力推翻。
  // 被推方主动倒车卸力或身后有路障/货箱撑住时，力矩明显折减，不能怼到底下就轻易掀翻。
  function catchTrack(a, d, blade, track, closing) {
    const dir = facesRight(a) ? 1 : -1, speed = Math.min(closing, a.vx * dir);
    if (blade.cell.id !== 'bucket' || blade.r !== K.ROWS - 2 || track.cell.id !== 'track' ||
        a.mass < d.mass * T.SCOOP_MASS_RATIO || a.dead || d.dead || a.tip > 0.05 || d.tip > 0.05 || a.dir === -dir ||
        a.scoop || rowFrontAny(d, track.r) !== track || !canDrive(a)) return;
    const moving = speed > T.RAM_SPEED_THRESHOLD;
    // 无足够初速时必须处于持续全油门推进且具备显著质量优势，才允许缓慢楔入顶出征兆。
    if (!moving && (a.dir !== dir || a.spooling || a.driveTargetVx * dir <= 0 || a.mass < d.mass * 1.45)) return;
    const limit = scoopLimit(a, d, moving ? speed : 0);
    const speedScale = moving ? clamp(0.62 + (speed - T.RAM_SPEED_THRESHOLD) / 140, 0.62, 0.92) : 0.56;
    const resist = pushResistance(a, d);
    // 初次楔入先顶出明显抬头征兆，随后依靠持续加力推压才越过重心线。
    a.scoop = { blade: blade.cell, track: track.cell, age: 0, insert: moving ? 0.12 : 0.38,
      moving, impulse: limit.omega * speedScale * resist, stable: limit.stable, reach: 0, height: 0 };
    if (limit.stable) B.scoopDrag = { a, d, blade: blade.cell, grip: limit.grip };
    a.events.scoop = (a.events.scoop || 0) + 1;
  }

  // 先贴地伸铲，顶出翻车征兆；若攻击方继续踩油门顶推且对方未卸力/未靠阻拦物，则持续加力推翻。
  function liftTrack(a, d, dt) {
    const q = a.scoop, dir = facesRight(a) ? 1 : -1;
    const [al, ar] = span(a), [dl, dr] = span(d);
    const gap = ar < dl ? dl - ar : dr < al ? al - dr : 0;
    if (a.dead || d.dead || !alive(q.blade) || gap > C || (!q.moving &&
        (a.dir !== dir || !canDrive(a) || !alive(q.track)))) { a.scoop = null; return; }
    const stroke = 0.14, t = (q.age += dt) - q.insert;
    const advance = clamp(t / stroke, 0, 1) - clamp((t - dt) / stroke, 0, 1);
    if (advance > 0) {
      const resist = pushResistance(a, d);
      const gain = q.impulse * advance * Math.min(1, resist * 1.15);
      pitchImpulse(d, gain, 'scoopLift');
      B.scoopSpent = true;
    }
    const release = clamp((t - stroke) / 0.26, 0, 1);
    q.reach = Math.min(1, q.age / q.insert) * (1 - release);
    q.height = Math.min(32, Math.sin(d.tip) * (d.frame.nose - d.frame.rear)) * (1 - release);
    if (release === 1) a.scoop = null;
  }
  // 持续顶推物理推翻：
  // 1) 铲斗把车顶出抬头征兆后，攻击方继续踩油门加力，才逐步将不稳定目标推过重心线；
  // 2) 不止铲斗，足够厚重且足够高的车从上方顶住对方“头/上部”，也能把高而不稳的对手顶翻。
  function sustainedTopplePush(a, d, dt, closing = 0, topRow = null) {
    if (a.dead || d.dead || d.chassisId === 'biped' || !d.frame?.nose) return;
    const dir = facesRight(a) ? 1 : -1;
    const pushing = a.dir === dir && canDrive(a) && a.power > 0 && !a.spooling;
    const ramming = closing > T.RAM_SPEED_THRESHOLD;
    if (!pushing && !ramming) return;
    const resist = pushResistance(a, d);
    if (resist <= 0.1) return;
    const dm = moments(d), ratio = a.mass / Math.max(0.2, d.mass);
    const hasLowBucket = a.v.body[K.ROWS - 2]?.some(cell => cell?.id === 'bucket' && alive(cell));
    // 铲斗持续加力段：已有抬头征兆且非极稳低矮底盘，持续推压才翻车。
    if (hasLowBucket && d.tip > 0.04 && ratio >= T.SCOOP_MASS_RATIO && pushing) {
      const limit = scoopLimit(a, d, Math.max(0, a.vx * dir));
      if (!limit.stable) {
        const driveForce = (0.75 + Math.min(1.1, (ratio - 1) * 0.9)) * Math.max(0.4, a.power);
        const torque = dt * driveForce * 2.15 * resist * (dm.height / Math.max(C, dm.arm));
        pitchImpulse(d, torque, 'scoopLift');
        return;
      }
    }
    // 高重车顶头推翻：攻击方足够厚重且接触高度高于目标重心，目标偏高不稳时可从上方顶翻。
    if (ratio < 1.15) return;
    const maxAHeight = a.frame.hull.reduce((mx, b) => Math.max(mx, b.h), 0);
    const maxDHeight = d.frame.hull.reduce((mx, b) => Math.max(mx, b.h), 0);
    const contactH = topRow != null ? (K.ROWS - topRow) * C : Math.min(maxAHeight, maxDHeight);
    // 最多能由轮地静摩擦传给车身的水平力是 μmg。推力达不到越过支撑边的
    // 重力矩时，持续推压交给下方质量合速与滑移。高速初撞仍有瞬时角冲量，不能用静摩擦直接抹去。
    const grip = Math.min(1, d.support?.road.grip ?? 1);
    const margin = d.support ? Math.max(0, dir > 0 ? d.support.hi - d.support.com : d.support.com - d.support.lo) : dm.arm;
    if (!ramming && d.support && !d.tip && !rearBraced(d) && contactH * 0.62 * grip <= margin) return;
    const unstable = dm.height > dm.arm * 0.72 || d.tip > 0.12;
    if (!unstable || contactH < dm.height * 1.02 || maxAHeight < dm.height * 1.05) return;
    const lever = Math.max(0, contactH - dm.height * 0.45);
    if (ramming) {
      const dv = closing * a.mass / (a.mass + d.mass);
      const impulse = dv * lever / dm.inertia * clamp((ratio - 1) * 0.95, 0.25, 1.35) * resist;
      pitchImpulse(d, impulse, 'impactLift');
    } else if (pushing) {
      // 参战副本的底盘基准速度是 speed，按实时供能折算推力。车间的 topSpeed 不在战斗副本上。
      const pushAcc = clamp(a.speed * a.power / 110, 0.35, 1.35) * clamp((ratio - 1) * 1.1, 0.2, 1.4);
      const torque = dt * pushAcc * lever * 28 / dm.inertia * resist;
      pitchImpulse(d, torque, 'impactLift');
    }
  }
  // 高速撞上远重于自己的迎面车辆时，车头受到的反冲绕后接地点抬头。
  // 用约化质量折算速度损失；宽、低的底盘只滑移，不对贴身顶推重复加冲量。
  function impactPitch(s, other, closing, row) {
    if (s.isAI || s.dead || s.chassisId !== 'track' || offWheels(s) || s.airDuration ||
        s.vx * s.facing < 76 || closing < 96 || other.mass < 2.25 * s.mass || !s.frame.nose) return;
    const { height, arm, inertia } = moments(s);
    if (height < arm * 1.18 || height < (s.frame.nose - s.frame.rear) * 0.65) return;
    const lever = Math.min(height, (K.ROWS - row - 0.5) * C);
    const dv = closing * other.mass / (s.mass + other.mass);
    const impulse = dv * lever / inertia;
    pitchImpulse(s, impulse, 'impactLift');
  }

  function collidePair(dt, p = B.p, e = B.e) {
    // 阵营决定归属，出生边决定原本相对次序，接触面由当前朝向决定。
    // 两车正面相遇时，逐行碰撞沿世界从左至右求解，再把接触行还给各自的撞锤。
    const fromLeft = enemyOnLeft(p, e);
    const direction = fromLeft ? 1 : -1;
    if (p.facing === e.facing || e.facing !== direction) {
      // 两车背对背也有实体外沿，不能把背面的接触误判成两台车头完全穿过对方。
      rearContact(p, e, direction, p.facing === e.facing);
    } else if (fromLeft) {
      collideFronts(dt, e, p);
      [B.contactRows, B.contactRowsE] = [B.contactRowsE, B.contactRows];
      B.rowShift = -B.rowShift;
    } else collideFronts(dt, p, e);
  }

  // 同向追尾只结算受击面的真实外沿，背对来车的一方不能借车头撞角、铲斗或撞锤隔车还击。
  function rearContact(ally, enemy, direction, canRam) {
    const [enemyLeft, enemyRight] = span(enemy);
    const [allyLeft, allyRight] = span(ally);
    const fromLeft = direction > 0;
    const back = fromLeft ? allyLeft : allyRight;
    const nose = fromLeft ? allyRight : allyLeft;
    const overlap = fromLeft ? enemyRight - back : back - enemyLeft;
    const withinReach = fromLeft ? nose >= enemyLeft : nose <= enemyRight;
    B.contactRows = [];
    B.contactRowsE = [];
    B.contact = !ally.dead && !enemy.dead && overlap >= -1 && withinReach;
    if (!B.contact || overlap <= 0) return;
    const totalMass = ally.mass + enemy.mass;
    const closing = direction * (enemy.vx - ally.vx);
    shiftSide(enemy, -direction * overlap * ally.mass / totalMass);
    shiftSide(ally, direction * overlap * enemy.mass / totalMass);
    if (closing <= 0) return;
    const velocity = (ally.mass * ally.vx + enemy.mass * enemy.vx) / totalMass;
    ally.vx = velocity;
    enemy.vx = velocity;
    if (!canRam || closing < T.RAM_SPEED_THRESHOLD || enemy.rearHitUntil > B.t) return;
    enemy.rearHitUntil = B.t + 0.68;
    const y = groundAt(back) - C * 1.5;
    const hit = hullSweep(ally, back - direction * 8, y, nose, y, 4, false, null);
    if (hit) damage(ally, enemy, { ...hit.result, source: 'melee' }, Math.min(32, closing * 0.1 * enemy.mass));
    emit('ram', { x: back, y, ma: enemy.mass, mb: ally.mass, speed: closing, kinds: [], p: false });
  }

  function collideFronts(dt, p, e) {
    if (p.scoop) liftTrack(p, e, dt);
    if (e.scoop) liftTrack(e, p, dt);
    if (p.frontCol < 0 || e.frontCol < 0) return;
    // 明显翘起时不再按原先的水平行撞击空处。用旋转后的轮廓顶推，落地后才能再蓄下一撞。
    if (p.tip > 0.18 || e.tip > 0.18) {
      const overlap = span(p)[1] - span(e)[0], total = p.mass + e.mass;
      B.contact = B.ramContact = overlap >= -T.CONTACT_GAP;
      B.contactRows = []; B.contactRowsE = [];
      p.grinding = e.grinding = false;
      if (B.contact) {
        sustainedTopplePush(p, e, dt, Math.max(0, p.vx - e.vx));
        sustainedTopplePush(e, p, dt, Math.max(0, p.vx - e.vx));
      }
      if (overlap > 0) {
        shiftSide(p, -overlap * e.mass / total); shiftSide(e, overlap * p.mass / total);
        if (p.vx > e.vx) p.vx = e.vx = (p.mass * p.vx + e.mass * e.vx) / total;
      }
      return;
    }
    if (p.airDuration > 0 || e.airDuration > 0) {
      const [pl, pr] = span(p), [el, er] = span(e), overlap = pr - el;
      if (overlap > 0) { p.x -= overlap * e.mass / (p.mass + e.mass); e.x += overlap * p.mass / (p.mass + e.mass); }
    }
    const { gap, rows, dr } = rowContact(p, e);
    if (B.trial?.arenaShow) {
      rollOver(p, e, dr, p.vx - e.vx);
      rollOver(e, p, -dr, p.vx - e.vx);
    }
    const nearMelee = meleeContact(p, e, dr);
    // 与 rowContact 相同，复用近战候选数组，避免接触时每帧分配一个新数组。
    let meleeCount = 0;
    for (let i = 0; i < nearMelee.length; i++) if (nearMelee[i].g <= T.CONTACT_GAP) nearMelee[meleeCount++] = nearMelee[i];
    nearMelee.length = meleeCount;
    const melee = nearMelee;
    // 连续接触只结算一次撞击；多留 2px 脱离余量，避免分离修正与浮点抖动重新触发。
    if (gap > T.CONTACT_GAP + 2 && nearMelee.every(x => x.g > T.CONTACT_GAP + 2)) B.ramContact = false;
    // 碰撞速度取刚触及时的值。底盘残架随后限速，不能吃掉这一撞本身。
    const closing = p.vx - e.vx;
    grindWreck(melee, dt, p, e);
    B.contactRows = gap <= T.CONTACT_GAP ? rows.map(x => x.r) : [];
    B.contactRowsE = gap <= T.CONTACT_GAP ? rows.map(x => x.re) : [];
    for (const x of melee) { B.contactRows.push(x.a === p ? x.r : x.tr); B.contactRowsE.push(x.a === e ? x.r : x.tr); }
    B.rowShift = dr;
    B.contact = gap <= T.CONTACT_GAP || melee.length > 0;
    if (B.contact) {
      for (const [a, d] of [[p, e], [e, p]]) {
        if (a.chassisId === 'biped' && a.balance === '平衡' && !a.bipedLegDead && a.kickCooldown <= 0 && a.speed > 0 && !a.crouch && !a.airDuration && !a.pistons.some(pc => M[pc.cell.id].knight)) {
          const target = rows.find(x => {
            const part = a === p ? x.ec : x.pc;
            return x.g <= T.CONTACT_GAP && part && solidPart(d, part.cell);
          });
          if (target) {
            const hit = a === p ? target.ec : target.pc;
            const hitRow = a === p ? target.re : target.r;
            const kick = M.biped.kick || { ram: 12, knock: 0.35, cooldown: 0.7 };
            damage(d, a, { layer: 'body', r: hit.r, c: hit.c, hitR: hitRow, hitC: hit.c, zone: hitRow >= bipedLegStart(d) ? 'leg' : 'hip', source: 'melee', sourceId: 'biped' }, kick.ram * SA.ramMul(a.mass * 1000));
            if (kick.knock) meleeShove(a, d, kick.knock * T.BIPED_KICK_SHOVE);
            a.events.kick++; a.kickCooldown = kick.cooldown;
          }
        }
      }
    }
    // 残骸前沿不参加正常车体分离，但真实高速撞入仍结算一次；贴身继续推进不再补伤害。
    if (gap > 0 && melee.some(x => x.g <= 0) && !B.ramContact) {
      B.ramContact = true;
      if (closing > T.RAM_SPEED_THRESHOLD && B.ramCd <= 0) {
        B.ramCd = T.RAM_COOLDOWN;
        const used = [];
        for (const x of melee) {
          if (x.g > 0 || used.some(q => q.a === x.a && q.am.cell === x.am.cell && q.dm.cell === x.dm.cell)) continue;
          used.push(x);
        }
        const rammedSides = new Set();
        for (const x of used) {
          const contacts = used.filter(q => q.am.cell === x.am.cell);
          const speed = closing;
          const prof = ramImpactProfile(x.a, speed);
          const isWreck = !alive(x.dm.cell);
          const mult = isWreck ? Math.max(0.45, prof.mult) : prof.mult;
          const dmg = (SA.mod(x.am.cell).ram || T.RAM_DEFAULT_DAMAGE) * (speed / T.RAM_CLOSING_REFERENCE) * mult * SA.ramMul(x.a.mass * 1000) / contacts.length;
          if (mult > 0) rammedSides.add(x.a);
          if (SA.isRam(x.am.cell.id) && contacts[0] === x) x.a.events.ram++;
          const directLoss = meleeDamage(x.d, x.a, { layer: 'body', r: x.dm.r, c: x.dm.c, hitR: x.tr, source: 'melee', sourceId: x.am.cell.id, charge: true, spreadScale: prof.spreadScale }, buffered(x.d, x.dm, SA.isRam(x.dm.cell.id) ? dmg * T.RAM_TARGET_DAMAGE : dmg));
          recoilDamage(x.a, { layer: 'body', r: x.am.r, c: x.am.c, hitR: x.r }, { ...x.am, layer: 'body' }, directLoss);
          // 只通知画面（撞击声）：两车质量、相对速度、撞上去的撞击件
          emit('ram', { x: rowEdge(x.a, x.am), y: cellY(x.r, x.a) + HALF, speed, ma: x.a.mass, mb: x.d.mass, kinds: [x.am.cell.id], p: x.a === p || x.d === p });
        }
        for (const s of rammedSides) s.lastRamAt = B.t;
      }
    }
    if (gap > 0) return;
    const cx = (rowEdge(p, rows[0].pc) + rowEdge(e, rows[0].ec)) / 2;
    const newImpact = !B.ramContact;
    // 允许贴住后再给油，等炉压上来才伸铲。每次接触只做一次有效行程，不重算碰撞伤害。
    if (newImpact) {
      B.scoopSpent = false; B.scoopDrag = null;
      p.ramImpactSpeed = Math.max(0, closing);
      e.ramImpactSpeed = Math.max(0, closing);
      if (closing >= RAM_FULL_SPEED) { p.punchStreak = 0; e.punchStreak = 0; }
    }
    if (!B.scoopSpent && !p.scoop && !e.scoop) for (const x of rows) {
      if (x.g > 0 || x.r !== K.ROWS - 1 || x.re !== K.ROWS - 1) continue;
      catchTrack(p, e, x.pc, x.ec, closing);
      catchTrack(e, p, x.ec, x.pc, closing);
    }
    B.ramContact = true;
    const topHitRow = Math.min(...rows.filter(x => x.g <= 0).map(x => Math.min(x.r, x.re)));
    sustainedTopplePush(p, e, dt, newImpact ? closing : 0, Number.isFinite(topHitRow) ? topHitRow : null);
    sustainedTopplePush(e, p, dt, newImpact ? closing : 0, Number.isFinite(topHitRow) ? topHitRow : null);
    if (newImpact && closing > T.RAM_SPEED_THRESHOLD && B.ramCd <= 0) {
      B.ramCd = T.RAM_COOLDOWN;
      const contactRows = rows.filter(x => x.g <= 0);
      if (!p.isAI) impactPitch(p, e, closing, Math.min(...contactRows.map(x => x.r)));
      else if (!e.isAI) impactPitch(e, p, closing, Math.min(...contactRows.map(x => x.re)));
      // 双足提速只改变运动，不放大其自身撞击伤害；其他底盘仍使用真实速度。
      const damageV = q => q.chassisId === 'biped' ? clamp(q.vx, -97.5, 97.5) : q.vx;
      const f = closing / T.RAM_CLOSING_REFERENCE;
      let knockP = 0, knockE = 0;
      // 一对模块顶在一起（可能跨好几行子格）只算一次
      const pairs = [];
      for (const x of rows) if (!pairs.some(q => q.pc === x.pc && q.ec === x.ec)) pairs.push(x);
      for (const [a, d] of [[p, e], [e, p]]) {
        let rammed = false;
        for (const x of pairs) {
          const am = a === p ? x.pc : x.ec, dm = a === p ? x.ec : x.pc;
          const ma = am.cell, m = SA.mod(ma);
          // 同一把宽铲同时碰到两块小甲时平分冲量，不能按接触到的零件数倍增伤害与反弹。
          const faces = m.ram ? pairs.filter(q => (a === p ? q.pc : q.ec).cell === ma) : null;
          const speed = Math.max(0, a === p ? damageV(a) - d.vx : d.vx - damageV(a));
          const prof = ramImpactProfile(a, speed);
          const dmg = (m.ram || T.RAM_DEFAULT_DAMAGE) * (speed / T.RAM_CLOSING_REFERENCE) * prof.mult * SA.ramMul(a.mass * 1000) / (faces?.length || 1);
          if (prof.mult > 0) rammed = true;
          if (faces?.[0] === x) a.events.ram++;
          const contact = melee.find(q => q.a === a && q.am.cell === ma && q.tr === (a === p ? x.re : x.r) && q.g <= 0);
          const target = contact ? contact.dm : dm, hitR = contact ? contact.tr : (a === p ? x.re : x.r);
          const hit = { layer: 'body', r: target.r, c: target.c, hitR, source: 'melee', sourceId: ma.id, charge: true, spreadScale: prof.spreadScale };
          const incoming = buffered(d, target, SA.isRam(target.cell.id) ? dmg * T.RAM_TARGET_DAMAGE : dmg);
          const directLoss = SA.isRam(ma.id) || !alive(target.cell)
            ? meleeDamage(d, a, hit, incoming)
            : damage(d, a, hit, incoming);
          const tethered = (a.tether && a.tether.target === d) || (d.tether && d.tether.target === a);
          recoilDamage(a, { layer: 'body', r: am.r, c: am.c, hitR: a === p ? x.r : x.re }, { ...am, layer: 'body' }, directLoss, tethered);
          // 仅接触到的撞角参与反弹。板簧与普通撞角仍共用质量折减和冲量上限。
          if (m.knock && (!faces || faces[0] === x)) {
            if (a.scoop?.blade === ma) continue;
            if (a === p) knockE += m.knock;
            else knockP += m.knock;
          }
        }
        if (rammed) a.lastRamAt = B.t;
      }
      effects()?.ramSparks(cx, cellY(rows[0].r, p) + HALF);
      B.shake = Math.max(B.shake, 5 + f * 4);
      // 只通知画面（撞击声）：两车质量、相对速度、顶在前面的模块（有铲斗 / 撞角就是它们）
      emit('ram', { x: cx, y: cellY(rows[0].r, p) + HALF, speed: closing, ma: p.mass, mb: e.mass, kinds: pairs.flatMap(x => [x.pc.cell.id, x.ec.cell.id]).filter(id => SA.isRam(id)), p: p === B.p || e === B.p });
      // 一维碰撞：恢复系数由战斗常量控制，铲斗额外击退
      const mp = p.mass, me = e.mass, vp = p.vx, ve = e.vx;
      const vcm = (mp * vp + me * ve) / (mp + me);
      // 楔住时先随车共速，反弹冲量已用于向上抬车，不能再把目标从铲刃上水平弹开。
      const bounce = p.scoop || e.scoop ? 0 : T.RAM_RESTITUTION;
      p.vx = vcm - bounce * (vp - vcm);
      e.vx = vcm - bounce * (ve - vcm);
      // 铲斗 / 撞角的额外击退：两车之间的一对冲量，谁重谁的速度变化小
      if (knockE) meleeShove(p, e, knockE * T.BIPED_KICK_SHOVE * f);
      if (knockP) meleeShove(e, p, knockP * T.BIPED_KICK_SHOVE * f);
    } else if (closing > 0) {
      if (newImpact && closing > 6) emit('ram', { x: cx, y: cellY(rows[0].r, p) + HALF, speed: closing, ma: p.mass, mb: e.mass, kinds: [], soft: true, p: p === B.p || e === B.p });   // 只通知画面：轻轻碰上
      // 顶牛：按质量合成速度
      const v = (p.mass * p.vx + e.mass * e.vx) / (p.mass + e.mass);
      p.vx = v; e.vx = v;
    }
    // 抬不动的铲刃在履带下打滑。只制动向前的共同速度，后退或脱离接触立即放行。
    if (B.scoopDrag) {
      const { a, d, blade, grip } = B.scoopDrag, dir = facesRight(a) ? 1 : -1;
      if (!alive(blade) || a.dir === -dir || !rows.some(x => (a === p ? x.pc : x.ec).cell === blade)) B.scoopDrag = null;
      else if (B.scoopSpent && d.dir !== dir) {
        const dv = Math.max(0, Math.min(dir * a.vx, dir * d.vx, dt * grip * SA.Phys.GRAVITY / SA.Phys.PX_M));
        a.vx -= dir * dv; d.vx -= dir * dv;
      }
    }
    // 分离，按质量分摊
    const ov = -gap;
    shiftSide(p, -ov * e.mass / (p.mass + e.mass));
    shiftSide(e, ov * p.mass / (p.mass + e.mass));
  }

  // 跨阵营接触逐对结算伤害。友军间距交给编队约束，避免把并线算成相互冲撞。
  function collide(dt) {
    const allies = B.allies || [B.p].filter(Boolean), enemies = B.enemies || [B.e].filter(Boolean);
    const pairs = [];
    for (const ally of allies) for (const enemy of enemies) {
      if (!ally || !enemy || ally.dead && enemy.dead || B.gauntlet && (ally.dead || enemy.dead)) continue;
      pairs.push([ally, enemy]);
    }
    pairs.sort((a, b) => Math.abs(frontEdge(a[0]) - frontEdge(a[1])) - Math.abs(frontEdge(b[0]) - frontEdge(b[1])));
    if (allies.length === 1 && enemies.length === 1 && (!B.gauntlet || pairs.length)) { B.contactPairs = null; collidePair(dt, pairs[0]?.[0], pairs[0]?.[1]); return; }
    B.contactPairs = [];
    let anyContact = false;
    for (const [ally, enemy] of pairs) {
      // 每组敌我车辆独立结算首次接触，避免第一组的 ramContact/scoop 状态抑制同帧后续车辆。
      B.ramContact = false;
      B.scoopSpent = false;
      B.scoopDrag = null;
      B.contact = false;
      collidePair(dt, ally, enemy);
      anyContact ||= !!B.contact || !!B.ramContact;
      B.contactPairs.push({ ally, enemy, contact: !!B.contact, rows: [...(B.contactRows || [])], rowsE: [...(B.contactRowsE || [])], rowShift: B.rowShift || 0 });
    }
    B.contact = anyContact;
    B.ramContact = anyContact;
  }

  // 近战附加击退在封顶后再折减，双方向仍是一对冲量。炮弹击退保持原值。
  function meleeShove(a, t, dv) {
    shove(a, t, Math.min(dv, K.KNOCK_MAX) * meleeTransfer(a, t));
  }

  // a 把 t 往前推：动量守恒的一对冲量。dv 是两车一样重时各自的速度变化；
  // 质量不同时按质量反比分摊，重车的速度变化永远比轻车小（以前只推对方、还按比例截断，重车会被推得比轻车更远）
  function shove(a, t, dv, dir = a.facing) {
    dv = Math.min(dv, K.KNOCK_MAX);   // 击退封顶：一下撞不飞几十米
    if (a && a.events && dv > 0) a.events.knock++;
    const sum = a.mass + t.mass;
    t.vx += dir * dv * 2 * a.mass / sum * (crouchStable(t) ? 0.5 * t.bipedParts.crouchStability : 1);
    a.vx -= dir * dv * 2 * t.mass / sum;
  }

  // 只在无画面模拟中读取的模块遥测；普通战斗不显示这些计数。
  function effect(s, id, key, value = 1) {
    if (!s || !id || !value) return;
    const e = s.effects[id] || (s.effects[id] = { active: 0, fire: 0, hit: 0, tether: 0, energy: 0, waterSaved: 0, dryCool: 0 });
    e[key] = (e[key] || 0) + value;
  }

  // 有效锚定质量：质量越大、多履带/滚轮接地越稳，越不易被铁链拽走；离地或倾覆时抓地锐减。
  function tetherAnchor(car, pullDir) {
    let grip = 1;
    if (car.airDuration > 0 || offWheels(car)) grip = 0.35;
    else {
      let pads = 0;
      SA.V.each(car.v, cell => { if (alive(cell) && M[cell.id]?.cat === 'mobility') pads++; });
      grip = 1 + Math.min(0.55, Math.max(0, pads - 1) * 0.18);
      if (car.tip > 0.25) grip *= 0.65;
      if (car.dir && pullDir && car.dir * pullDir < 0 && car.power > 0) grip *= 1.12;
    }
    return Math.max(0.5, car.mass * grip * (car.support?.coverage ?? 1));
  }

  // 缆绳距离沿用开局基准。车体掉头带来的画布平移既不拉断缆绳，也不改变牵引方向。
  const tetherDelta = (s, o) => (o.x - o.turnShift) - (s.x - s.turnShift);
  // 鱼叉牵引：牛顿第三定律相互作用力，按双方有效锚定质量反比分摊收绳速度（总动量为零）。
  // 重车勾轻车可强势拖拽对方；轻车勾重车收紧时会把自己拽向重车。
  function updateTether(s, o, dt) {
    const t = s.tether;
    if (!t) return;
    t.time -= dt;
    const target = o.v[t.layer] && o.v[t.layer][t.r] && o.v[t.layer][t.r][t.c];
    const dist = Math.abs(tetherDelta(s, o));
    if (s.dead || o.dead || t.time <= 0 || dist > T.TETHER_MAX_DISTANCE || !target || !alive(target) || !alive(t.cell)) { s.tether = null; return; }
    // 用当前帧的两端检查缆绳，遮断当帧不再施加收绳力。
    if (B.ter?.points && !tetherState(s)) { s.tether = null; return; }
    // 按两车外沿真实间距判断收绳完成，避免贴脸后继续叠加速度把两车一起推成火车。
    const [sL, sR] = span(s), [oL, oR] = span(o);
    const gap = Math.max(oL - sR, sL - oR, 0);
    if (gap > T.TETHER_PULL_DISTANCE) {
      const dir = Math.sign(tetherDelta(s, o));
      const mt = t.cell.mt || 1;
      const base = (SA.mod(t.cell).tether || M.harpoon.tether || 80) * (0.95 + 0.12 * Math.max(0, mt - 1));
      const powerMul = s.power > 0 ? 1 : 0.45;
      const speed = Math.min(base * powerMul, T.TETHER_SPEED_MAX);
      // 收绳速度按车体质量反比分摊，确保两车的牵引动量严格相抵。
      const ms = Math.max(1, s.mass || 1), mo = Math.max(1, o.mass || 1), massSum = ms + mo;
      const shareS = mo / massSum, shareO = ms / massSum;
      s.tetherPullVx += dir * speed * 2 * shareS;
      o.tetherPullVx -= dir * speed * 2 * shareO;
      s.tetherDragShare = Math.max(s.tetherDragShare || 0, shareS);
      o.tetherDragShare = Math.max(o.tetherDragShare || 0, shareO);
    }
  }

  // 掉头只接受主车真人的一次按下。输入事件不触碰物理，下一固定步仍要复核驾驶资格。
  function canTurn() {
    const s = B?.p;
    return !!s && !s.isAI && !B.done && !B.ending && !B.watching && !B.frozen &&
      !B.intro && !B.opening && !B.gunLesson && !B.pcLesson &&
      (!B.surrender || B.surrender === 'refused') && !B.turnRequested && !s.turn && !s.repair && turnGrip(s);
  }

  function requestTurn() {
    if (!canTurn()) return false;
    B.turnRequested = true;
    return true;
  }

  // 不能借掉头落回地面、脱离锚定或抵消外力造成的翻覆。正常行驶中按下会自然制动。
  function turnFooting(car) {
    return canDrive(car) && car.loadSpeedFactor > 0 && !(car.anchorUntil > B.t) &&
      !car.airDuration && !car.support?.air && !car.tip && !car.crouch && !car.jumpCharge;
  }

  function turnGrip(car) {
    return !car.tipV && turnFooting(car);
  }

  // 弹着在悬挂结算之后。若只留下尚未积分的角速度，已开始掉头的真人可等一次真实接地结果。
  // 长场按承重区判断，固定平场只在启用地表接触时才记录轮足列表。
  function canSettleTurn(car) {
    if (car.turn.settling && car.tipV) return false;
    if (car.isAI || car.tipAxis || car.lean || car.immersion) return false;
    if (car.support) return car.support.stable && car.support.coverage > 0;
    return car.floorContacts?.length !== 0;
  }

  // 车体按前缘对齐在编辑网格中，画布中心通常不在车身中央。翻向时只补偿画布原点，
  // 保持实际外沿不动，不搬运部件、发射物或损毁记录。轮足在新位置重新找地，不跨车锁足。
  function flipHeading(s, targetFacing) {
    const [left, right] = flatSpan(s);
    s.facing = targetFacing;
    const [nextLeft, nextRight] = flatSpan(s);
    const shift = ((left - nextLeft) + (right - nextRight)) / 2;
    s.x += shift;
    s.turnShift += shift;
    s.runningGear = s.rockBrace = null;
    s.lean = null;
    s.support = null;
    s.scoop = null;
    for (const enemy of B.enemies) {
      if (enemy.scoop && s.occ.some(row => row.some(o => o?.cell === enemy.scoop.track))) enemy.scoop = null;
    }
    B.scoopDrag = null;
    s.gunner = null;
    s.co.target = null;
    settle(s, 0);
  }

  // 转向时长按当前实车的格数与吨位计算。四足可换脚原地转，履带需要更长的差速行程。
  function beginTurn(car) {
    const width = car.frontCol - car.minCol + 1;
    let chassisDelay = 0;
    if (car.chassisId === 'quad') chassisDelay = -0.18;
    if (car.chassisId === 'track') chassisDelay = 0.16;
    const duration = clamp(0.43 + width * 0.055 + car.mass * 0.064 + chassisDelay, 0.65, 2.4);
    car.turn = {
      fromFacing: car.facing, targetFacing: -car.facing,
      progress: 0, elapsed: 0, duration, settling: false,
    };
    car.focus = 0;
    car.heldT = 0;
    // 未完成的蓄压与尚未出膛的排炮不能在转后打向另一侧。装填、耗热和在途实弹照常结算。
    for (const weapon of car.weapons) {
      if (!weapon.cell.prime) continue;
      delete weapon.cell.prime;
      weapon.cell.workPhase = 0;
    }
    // 平地提前算整轮弹道，长场只保存待发炮位。两种都按出膛时刻扣回未发的弹次。
    compact(B.shots, shot => {
      if (shot.from !== car || (!shot.pending && !(shot.delay > 0))) return true;
      car.events.fire--;
      effect(car, shot.weaponCell.id, 'fire', -1);
      return false;
    });
  }

  // 只有跨过中点的这一步换向。中途失驱沿用已经生效的方向，不额外送半圈或倒放位置。
  function stepTurn(dt) {
    const s = B.p;
    if (B.turnRequested) {
      B.turnRequested = false;
      if (canTurn()) beginTurn(s);
    }
    const turn = s.turn;
    if (!turn) return;
    // 换向后新的轮足可能短暂颠簸。换向已落地，此时仍要付足剩余制动和停火时间。
    if (s.facing === turn.fromFacing) {
      // 观察步保持原方向、进度、制动和停火，让 rockChassis 照常积分。不能用固定角速度
      // 阈值替代不同车重、支点及步长下的受力，也不能借连续命中无限延长观察。
      const checkContact = s.tipV || turn.settling;
      if (!turnFooting(s) || (checkContact && !canSettleTurn(s))) {
        s.turn = null;
        return;
      }
      turn.settling = !!s.tipV;
      if (turn.settling) return;
    }
    turn.elapsed = Math.min(turn.duration, turn.elapsed + dt);
    turn.progress = turn.elapsed / turn.duration;
    if (turn.progress >= 0.5 && s.facing !== turn.targetFacing) flipHeading(s, turn.targetFacing);
    if (turn.progress >= 1) s.turn = null;
  }

  // 主动松开自己发射的铁链（挂上时立即松钩收链，飞行途中也可直接召回）。
  function releaseTether(side = 'p') {
    if (!B || B.done || B.ending || B.paused) return false;
    const s = side === 'e' ? B.e : B.p;
    if (!s) return false;
    let released = false;
    if (s.tether) {
      s.tetherReleasedAt = B.t;
      s.tether = null;
      released = true;
    }
    for (const sh of B.shots) {
      if (sh.from === s && !sh.done && sh.weapon && sh.weapon.tether) {
        sh.done = true;
        released = true;
      }
    }
    return released;
  }

  // 先确认自由驾驶确实试图拉开缆绳，再取向外驾驶的当帧富余动力（kW）。
  // 超限比例按时间累计危险度，首次超载才抽指数阈值；未超载不改变随机序列。
  function overloadTether(s, o, dt) {
    const t = s.tether;
    if (!t) return;
    if (!tetherState(s)) { s.tether = null; return; }
    const dir = Math.sign(tetherDelta(s, o));
    if (Math.abs(tetherDelta(s, o)) <= T.TETHER_PULL_DISTANCE) return;
    const separating = dir * (o.vx - s.vx) > 1e-6;
    const freeSeparating = dir * (o.freeDriveVx - s.freeDriveVx) > 1e-6;
    // 同向同速的共同平移不产生拉力；扣除历史收绳速度产生的假分離不能累计危险。
    const sharedMotion = s.dir === o.dir && Math.abs(s.driveTargetVx - o.driveTargetVx) <= 1e-6;
    if (!separating && (!freeSeparating || sharedMotion)) return;
    const outward = (side, away) => side.dir === away && side.speed > 0 && side.power > 0
      ? Math.max(0, side.driveAvailableKw - side.driveKw) : 0;
    const load = outward(s, -dir) + outward(o, dir);
    const strength = SA.mod(t.cell).tetherStrength;
    const rate = Math.max(0, load / strength - 1);
    // 动力预算浮点相减可能在恰好满载时残留极小误差，不为这种误差抽随机数。
    if (!(rate > 1e-12)) return;
    if (t.breakThreshold == null) t.breakThreshold = -Math.log(1 - random());
    t.overload = (t.overload || 0) + rate * dt;
    if (t.overload >= t.breakThreshold) s.tether = null;
  }

  // 蒸汽撞锤：贴身时周期性猛击
  function pistons(s, o, dt) {
    for (const k in s.punch) s.punch[k] = Math.max(0, s.punch[k] - dt * T.PISTON_DECAY);
    if (s.dead || o.dead || s.power <= 0 || !B.contact) return;
    for (const pc of s.pistons) {
      // 撞锤要在自己这几行的最前端，并且其中一行正顶着对方
      const pm = SA.modForVehicle(pc.cell, s.v);
      if (pm.knight && s.knightCooldown > 0) continue;
      const f = SA.fp(pc.cell);
      let row = -1;
      const mine = (isP(s) ? B.contactRows : B.contactRowsE) || [];
      for (let i = 0; i < f.h; i++) { const rr = pc.r + i, fr = rowFront(s, rr); if (mine.includes(rr) && (pm.knight === 'melee' || (fr && fr.cell === pc.cell))) row = rr; }
      if (!alive(pc.cell) || row < 0) continue;
      const key = `${pc.r},${pc.c}`;
      s.punchT[key] = (s.punchT[key] || 0) - dt;
      if (s.punchT[key] > 0) continue;
      s.punchT[key] = pm.punchCd;
      const tr = row + (isP(s) ? 1 : -1) * (B.rowShift || 0);   // 对方那边同一高度的行
      const tgt = tr >= 0 && tr < K.ROWS ? rowFrontAny(o, tr) : null;
      if (!tgt) continue;
      if (pm.knight) s.knightCooldown = pm.punchCd;
      const dc = tgt.c;
      s.punch[key] = 1;
      s.heat += pm.heat;
      const isPiston = pc.cell.id === 'piston';
      let punchScale = 1, punchSpread = 1;
      if (isPiston) {
        const impSpeed = Math.max(s.ramImpactSpeed || 0, Math.abs(s.vx || 0));
        const u = clamp((impSpeed - T.RAM_SPEED_THRESHOLD) / (RAM_FULL_SPEED - T.RAM_SPEED_THRESHOLD), 0, 1);
        const speedFactor = u >= 1 ? 1 : (0.09 + 0.91 * Math.pow(u, 2.4));
        const streak = s.punchStreak || 0;
        const streakFactor = streak > 0 ? Math.max(0.45, Math.pow(0.6, streak)) : 1;
        punchScale = alive(tgt.cell) ? (speedFactor * streakFactor) : Math.max(0.2, speedFactor);
        punchSpread = impSpeed < RAM_SPREAD_SPEED ? 0 : clamp((impSpeed - RAM_SPREAD_SPEED) / (RAM_FULL_SPEED - RAM_SPREAD_SPEED), 0, 1);
        s.punchStreak = streak + 1;
        if (streak === 0) s.ramImpactSpeed = Math.min(s.ramImpactSpeed || 0, T.RAM_SPEED_THRESHOLD);
      }
      const rawPunch = SA.armorCut(SA.mod(tgt.cell), pm.punch) * punchScale;
      meleeDamage(o, s, { layer: 'body', r: tgt.r, c: dc, hitR: tr, source: 'melee', sourceId: pc.cell.id, spreadScale: punchSpread }, rawPunch);
      meleeShove(s, o, pm.punchKnock || T.PISTON_SHOVE);   // 撞锤的推力同样是一对冲量：推重车时自己被弹开得更多
      const x = frontEdge(s), y = cellY(row, s) + HALF;
      effects()?.punchSteam(x, y);
      B.shake = Math.max(B.shake, 4);
      emit('ram', { x, y, speed: 0, ma: s.mass, mb: o.mass, kinds: [pc.cell.id], punch: true, p: isP(s) });   // 只通知画面（撞锤 / 骑士臂的打击声）
    }
  }

  // 双足动作状态与地形高度分开：yo 只跟坡，airHeight 只负责跳跃，避免 settle 吞掉位移。
  const crouchStable = s => s.chassisId === 'biped' && s.crouch >= 0.999 && !s.bipedLegDead && !s.bipedHipDead && !s.airDuration && !s.jumpCharge && Math.abs(s.vx) < 5;
  function canJump(s) {
    return s.chassisId === 'biped' && !s.dead && !s.bipedLegDead && !s.bipedHipDead && s.balance === '平衡'
      && (s.hullFree || s.loadKg <= s.load) && s.bipedParts.spring.length > 0 && s.jumpCooldown <= 0 && !s.airDuration && !s.crouch && !s.crouchHeld;
  }
  // 弹簧起跳和钟锤击飞都只取这一条抛物线，悬挂和命中共用垂直位移。
  function airborne(s, dt) {
    s.airTime += dt;
    const u = clamp(s.airTime / s.airDuration, 0, 1);
    s.airHeight = 4 * s.jumpPeak * u * (1 - u); s.tuck = Math.sin(Math.PI * u);
    if (u >= 1) { contact(s, 'land', s.pivX, pivY(s), 4 * s.jumpPeak / s.airDuration); s.airDuration = 0; s.airHeight = 0; s.tuck = 0; s.jolt = Math.max(s.jolt, 1); s.events.land = (s.events.land || 0) + 1; }
  }
  function updateBiped(s, dt) {
    if (s.chassisId !== 'biped') {
      // 其他场地也会用腾空标记判断冰洞承重，只有钟锤给非双足设置了抛物线。
      if (s.airDuration && B.ter?.works?.clock) airborne(s, dt);
      return;
    }
    s.jumpCooldown = Math.max(0, s.jumpCooldown - dt);
    if (!s.jumpHeld) s.jumpLatch = false;
    if (s.jumpHeld && !s.jumpLatch) {
      s.jumpLatch = true;
      if (canJump(s)) s.jumpCharge = 0.15;
    }
    if (s.jumpCharge > 0) {
      // 蓄力途中失去腿、胯或跳跃件会取消起跳，不能借上一帧缓存继续跳。
      if (s.bipedLegDead || s.bipedHipDead || !s.bipedParts.spring.length || s.balance !== '平衡' || (!s.hullFree && s.loadKg > s.load)) s.jumpCharge = 0;
      else {
        s.jumpCharge = Math.max(0, s.jumpCharge - dt);
        if (!s.jumpCharge) {
          const spring = s.bipedParts.spring[0].cell, ratio = s.hullFree ? 0 : clamp(s.loadKg / Math.max(1, s.load), 0, 1);
          // 蹬缸每跳需求 12kJ，供汽以 kW×0.15s 加上蓄压罐 kJ 表示；冷却储水不作汽库存。
          const steamNeed = 12, direct = Math.max(0, s.supply - s.equip) * 0.15;
          const stored = Math.min(s.store || 0, Math.max(0, steamNeed - direct));
          const gas = clamp((direct + stored) / steamNeed, 0, 1), power = clamp(s.power || 0, 0, 1);
          s.store = Math.max(0, (s.store || 0) - stored);
          s.jumpPeak = (24 + 96 * (1 - ratio)) * s.bipedParts.jumpHeight * (1 + ((spring.mt || 1) - 1) * 0.03) * gas * power;
          s.heat += steamNeed * gas;
          s.jumpCooldown = 3; s.crouch = 0;
          s.airDuration = s.jumpPeak > 0 ? 2 * Math.sqrt(2 * s.jumpPeak / K.GRAVITY) : 0;
          s.airTime = 0; s.events.jump = (s.events.jump || 0) + 1;
        }
      }
    }
    if (s.airDuration > 0) airborne(s, dt);
    const want = !s.airDuration && (s.bipedLegDead || s.crouchHeld || s.jumpCharge > 0) ? 1 : 0;
    s.crouch = clamp(s.crouch + clamp(want - s.crouch, -dt / 0.25, dt / 0.25), 0, 1);
  }

  // ---------- 模拟 ----------
  // 在驾驶积分前更新车载机关。时钟和储能只保存在本场战斗副本，损毁后 refresh 会移出活动表。
  function machinery(s, dt) {
    const forward = facesRight(s) ? 1 : -1, powered = s.supply > 0 && s.power > 0;
    const backing = powered && s.dir === -forward && s.speed > 0 && s.speedMul > 0;
    s.screen = Math.max(0, (s.screen || 0) - dt);
    s.braced = false; s.wheelBoost = 0;
    for (const {cell, m, r, c} of s.gear) {
      switch (cell.id) {
        case 'flywheel': {
          // 稳态时从富余轴功率取能，每轮最多储存 18 kJ。只能助推，不能单独驱动车辆。
          const accelerating = s.dir && s.dir * s.vx < s.speed * s.speedMul * 0.85;
          const energy = cell.energy || 0;
          if (powered && accelerating && s.driveAvailableKw > 0 && energy > 0) {
            const out = Math.min(25, energy / dt);
            cell.energy = Math.max(0, energy - out * dt);
            s.wheelBoost += out; effect(s, cell.id, 'energy', out * dt);
          } else if (powered && !accelerating) {
            cell.energy = Math.min(18, energy + Math.min(9, s.driveAvailableKw) * dt);
          }
          cell.workPhase = ((cell.workPhase || 0) + dt * (Math.abs(s.vx) * 0.003 + (cell.energy || 0) / 36)) % 1;
          break;
        }
        case 'reverse_jet': {
          // 反向驾驶时短喷，不能在原地连续点按叠加速度。失驱、断履带时不启动。
          if (backing && !(cell.jetReady > B.t)) {
            cell.jetReady = B.t + 3.5;
            s.vx = -forward * Math.max(-forward * s.vx, Math.min(170, 300 / s.mass));
            s.heat += 100; effect(s, cell.id, 'fire');
          }
          cell.workPhase = cell.jetReady > B.t + 3.05 ? 0.5 : 0;
          break;
        }
        case 'smoke_stack':
          cell.workPhase = s.screen > 0 ? 0.5 : 0;
          break;
        case 'stabilizer': {
          const rest = !s.turn && !s.dir && Math.abs(s.vx) < 4 && !s.airDuration;
          cell.workPhase = clamp((cell.workPhase || 0) + dt * (rest ? 0.76 : -2), 0, 0.38);
          if (rest && cell.workPhase >= 0.38) s.braced = true;
          break;
        }
        case 'buffer_armor':
          cell.workPhase = cell.impactAt != null && B.t - cell.impactAt < 2.5 ? 0.52 + (B.t - cell.impactAt) * 0.18 / 2.5 : 0;
          break;
        case 'mine_layer': {
          // 全停火时收回尚未落地的雷，恢复后仍需满足倒车与冷却条件。
          if (s.turn || (s === B.wingman && B.convoy.lane > 0) || (isHuman(s) && B.fireMode === 'hold')) {
            cell.loadedMine = false;
            cell.workPhase = 0;
            break;
          }
          // 车尾舷门转开，雷心滚到左侧 16 像素处才脱离车体。镜像车的落点随之翻转。
          if (backing && s.vx * forward < -5 && !(cell.nextMine > B.t)) {
            cell.nextMine = B.t + m.mineCooldown;
            cell.dropAt = B.t; cell.loadedMine = true;
          }
          const age = cell.dropAt == null ? 1 : B.t - cell.dropAt;
          cell.workPhase = age < 1 ? age : 0;
          if (cell.loadedMine && age >= 0.55) {
            const [x,y] = toWorld(s, cellX(s,c) + (facesRight(s) ? -16 : C + 16), cellY(r,s) + 33);
            B.mines.push({x, y, vy: 0, from: s, life: 15, damage: m.mineDamage, routeLayer: s.routeLayer});
            cell.loadedMine = false; effect(s, cell.id, 'fire');
          }
          break;
        }
      }
    }
  }

  // 地雷一旦脱离便留在世界中。只检查敌方接地底盘，不会炸到正在倒车的布雷者。
  // 夺旗赛的车辆被击毁后进入短暂倒计时，复位到各自出发点再投入战斗。
  function respawnChallengeCars(dt) {
    if (B.challenge?.mode !== 'flag') return;
    const limit = Math.max(0, B.challenge.limit | 0);
    for (const s of [...(B.allies || []), ...(B.enemies || [])]) {
      if (!s.dead) { s.respawnT = 0; continue; }
      if (s.respawnCount >= limit) continue;
      if (!(s.respawnT > 0)) s.respawnT = B.challenge.respawnDelay;
      s.respawnT -= dt;
      if (s.respawnT > 0) continue;
      s.v = SA.V.battleCopy(s.respawnVehicle, 1, true);
      s.occ = SA.V.occ(s.v, 'body'); s.occS = SA.V.occ(s.v, 'side');
      s.supported = SA.V.supportedCells(s.v, s.occ);
      s.dead = false; s.reason = ''; s.failureType = null; s.failureAt = null;
      s.submerged = false; s.immersion = 0; s.nextScald = 0;
      s.dir = 0; s.vx = 0; s.heat = 0; s.water = 0; s.effects = {};
      s.timers = {}; s.reloadTotals = {}; s.tether = null; s.punch = {}; s.punchT = {};
      s.events = { fire: 0, hit: 0, ricochet: 0, chargedHit: 0, ram: 0, kick: 0, knock: 0, terrainBlock: 0, highHit: 0, downhillRam: 0, destroyed: 0 };
      s.dealt = 0; s.taken = 0; s.crushed = false; s.tippedSpan = null;
      s.tip = 0; s.tipV = 0; s.tipLift = 0; s.scoopLift = 0; s.recoilLift = 0; s.impactLift = 0;
      if (B.ter?.points) s.tipAxis = s.lean = s.support = s.runningGear = null;
      s.bipedLegHp = null; s.bipedHipHp = null; s.bipedLegDead = false; s.bipedHipDead = false;
      s.airHeight = 0; s.airTime = 0; s.airDuration = 0;
      s.respawnCount++;
      s.respawnT = 0;
      s.x = s.respawnX;
      s.facing = s.spawnFacing;
      s.turnShift = 0;
      B.challenge.respawns++;
      refresh(s);
      s.water = s.waterMax;
      for (const w of s.weapons) s.timers[w.key] = 0;
      settle(s, 1);
      emit('respawn', { p: isP(s), x: s.x, count: s.respawnCount });
    }
  }

  // 夺旗和单桥模式的胜负目标，按车辆前缘判定以兼容不同底盘宽度。
  function challengeObjectives() {
    const challenge = B.challenge;
    if (!challenge || challenge.winner) return;
    if (challenge.mode === 'flag') {
      const flags = B.ter?.flags || [];
      const pFlag = flags.find(f => f.side === 'p')?.x;
      const eFlag = flags.find(f => f.side === 'e')?.x;
      const p = (B.allies || []).find(s => !s.dead && eFlag != null && Math.abs(frontEdge(s) - eFlag) < C * 2);
      const e = (B.enemies || []).find(s => !s.dead && pFlag != null && Math.abs(frontEdge(s) - pFlag) < C * 2);
      if (p || e) {
        challenge.winner = p ? 'p' : 'e';
        challenge.flag = { p: p ? B.t : challenge.flag.p, e: e ? B.t : challenge.flag.e };
        B.ending = B.ending || T.ENDING_TIME;
      }
    } else if (challenge.mode === 'bridge') {
      const line = B.ter?.bridgeLine ?? 250;
      if ((B.enemies || []).some(s => !s.dead && span(s)[0] <= line)) {
        challenge.breakthrough = true;
        challenge.winner = 'e';
        B.ending = B.ending || T.ENDING_TIME;
      }
    }
  }

  function fieldGear(dt) {
    for (const stream of B.streams) stream.life -= dt;
    if (B.streams.length) compact(B.streams, v => v.life > 0);
    for (const mine of B.mines) {
      mine.life -= dt;
      // 按投放瞬间的路线落雷，断梁上的雷跟梁下落，桥下的雷不能隔着桥板引爆。
      const deck = B.ter.damage?.bed && mine.routeLayer ? upperAt(mine.x) : null;
      const ground = (deck ?? groundAt(mine.x)) - 8;
      mine.vy += K.GRAVITY * dt;
      mine.y = Math.min(ground, mine.y + mine.vy * dt);
      const def = targetVehicle(mine.from);
      if (!def || def.dead || def.airHeight > 8 || mine.y < ground || mine.life <= 0) continue;
      const r = SA.V.chassisRowOf(def.v);
      for (let c = 0; c < K.COLS; c++) {
        const o = def.occ[r][c];
        if (!o || !solidPart(def, o.cell) || M[o.cell.id].layer !== 'chassis') continue;
        if (Math.abs(mine.x - cellX(def, c) - HALF) > HALF + 8) continue;
        if (B.ter.damage?.bed && Math.abs(surfaceAt(def, mine.x) - ground - 8) > 12) continue;
        if (sweptTerrain() && sweep(mine.x, mine.y, ...modCenter(def, 'body', o.r, o.c))) continue;
        const hit = {layer:'body', r:o.r, c:o.c, hitR:r, source:'blast', sourceId:'mine_layer'};
        damage(def, mine.from, hit, SA.armorCut(SA.mod(o.cell), mine.damage));
        effect(mine.from, 'mine_layer', 'hit');
        if (deck == null) SA.TerrainDamage?.impact(B.ter, 'mine_layer', mine.x);
        emit('boom', {x:mine.x, y:mine.y, n:16});
        mine.life = 0;
        break;
      }
    }
    if (B.mines.length) compact(B.mines, m => m.life > 0);
  }

  // 蒸汽喷射器与喷火器喷出的滚烫白雾会在车前聚成可见雾团：
  // 滞留期间持续炙烤并放大雾中车辆升温速度（约 +40%），同时遮蔽车前视线、撑大火炮散布扇形。
  function spawnHeatMist(sh, x, y, directHit) {
    if (!sh.weapon || (sh.weapon.proj !== 'steam' && sh.weapon.proj !== 'flame')) return;
    if (!B.mists) B.mists = [];
    const kind = sh.weapon.proj;
    const ownerSide = isP(sh.from) ? 'p' : 'e';
    const maxLife = T.MIST_DURATION ?? 4.2;
    // 射程尽头保留一团看得见的冷雾。雾的热量与视觉浓度分开，冷雾不能续热或放大升温。
    const power = sh.power ?? 1;
    const heatRate = (sh.weapon.mistHeat || (kind === 'flame' ? 185 : 130)) * power *
      (B.gauntlet && ownerSide === 'e' ? sh.from.statMultipliers.damage : 1);
    let mx = x, my = y;
    if (directHit && sh.to && !sh.to.dead) {
      const faceDir = facesRight(sh.to) ? 1 : -1;
      const nose = frontEdge(sh.to);
      // 紧贴受击车前脸并向前延伸一层厚白雾，笼罩车头与前方炮口
      mx = nose + faceDir * 22;
      const gy = groundAt(mx);
      my = clamp(y, gy - 84, gy - 34);
    } else {
      const gy = groundAt(mx);
      my = clamp(y, gy - 78, gy - 30);
    }
    // 撞墙时把雾心留在入射面稍外。直接命中后也不能把雾心平移到挡板另一侧。
    if (B.ter?.points) {
      const wall = sh.contact?.result.cover;
      if (wall) {
        mx = x + (x === wall.x0 ? -1 : x === wall.x1 ? 1 : 0);
        my = y + (y === wall.y0 ? -1 : y === wall.y1 ? 1 : 0);
      } else if (sweep(x, y, mx, my)) { mx = x; my = y; }
    }
    const densityAdd = directHit ? 0.24 : 0.14;
    const targetRx = directHit ? 114 : 84;
    const targetRy = directHit ? 84 : 62;
    const driftVx = (sh.direction ?? sh.from.facing) * (directHit ? 16 : 30);
    const existing = B.mists.find(m => m.ownerSide === ownerSide && (m.power === 0) === (power === 0) && Math.abs(m.x - mx) < 92 &&
      (!B.ter?.points || !sweep(m.x, m.y, mx, my)));
    if (existing) {
      existing.x += (mx - existing.x) * 0.35;
      existing.y += (my - existing.y) * 0.35;
      existing.rx = Math.min(130, Math.max(existing.rx, targetRx) + (directHit ? 2.5 : 1));
      existing.ry = Math.min(96, Math.max(existing.ry, targetRy) + (directHit ? 1.5 : 0.6));
      existing.density = Math.min(1, existing.density + densityAdd);
      existing.life = maxLife;
      existing.maxLife = maxLife;
      existing.heatRate += (heatRate - existing.heatRate) * 0.35;
      existing.power = (existing.power ?? 1) * 0.65 + power * 0.35;
      if (kind === 'flame') existing.kind = 'flame';
      existing.vx = driftVx * 0.5;
      return;
    }
    B.mists.push({
      x: mx, y: my, rx: targetRx * 0.86, ry: targetRy * 0.86,
      density: directHit ? 0.44 : 0.28, life: maxLife, maxLife,
      kind, heatRate, power, from: sh.from, ownerSide, vx: driftVx,
      seed: ((B.mists.length + 1) * 131 + Math.round(mx)) & 1023,
    });
    if (B.mists.length > 8) B.mists.shift();
  }

  function updateMists(dt) {
    const list = B.mists;
    const allies = B.allies || [B.p].filter(Boolean), enemies = B.enemies || [B.e].filter(Boolean);
    if (!list || !list.length) {
      for (const s of allies) { s.mistHeat = 0; s.mistAmbientKw = 0; s.mistBlind = 0; }
      for (const s of enemies) { s.mistHeat = 0; s.mistAmbientKw = 0; s.mistBlind = 0; }
      return;
    }
    for (const m of list) {
      m.life -= dt;
      if (B.ter?.points && sweep(m.x, m.y, m.x + m.vx * dt, m.y)) m.vx = 0;
      m.x += m.vx * dt;
      m.vx *= Math.exp(-3.5 * dt);
    }
    compact(list, m => m.life > 0);
    const evalSide = (s, o) => {
      if (!s) return;
      const [x0, x1] = span(s), nose = frontEdge(s), faceDir = facesRight(s) ? 1 : -1;
      const oNose = o ? frontEdge(o) : nose + faceDir * 240;
      const lo = Math.min(nose, oNose), hi = Math.max(nose, oNose);
      let heat = 0, ambient = 0, blind = 0;
      for (const m of B.mists) {
        const fade = clamp(m.life / 1.4, 0, 1) * m.density;
        if (fade <= 0.01) continue;
        // 以最靠近雾心的一段车身判断热量和遮眼，不让大半径白雾隔墙烫到另一侧。
        if (B.ter?.points && sweep(m.x, m.y, clamp(m.x, x0, x1), pivY(s) - C * 2)) continue;
        if (m.from !== s) {
          const dx = m.x < x0 - 24 ? (x0 - 24) - m.x : m.x > x1 + 24 ? m.x - (x1 + 24) : 0;
          const cover = clamp(1 - dx / Math.max(48, m.rx), 0, 1);
          const imm = cover * fade;
          heat = Math.max(heat, imm * (m.power ?? 1));
          if (imm * m.heatRate > ambient) ambient = imm * m.heatRate;
        }
        const dFront = Math.abs(m.x - (nose + faceDir * 22));
        const frontCover = clamp(1 - dFront / (m.rx + 36), 0, 1);
        const betweenCover = (m.x >= lo - m.rx * 0.45 && m.x <= hi + m.rx * 0.45) ? 0.85 : 0;
        const sightWeight = m.from !== s ? 1 : 0.45;
        const b = Math.max(frontCover, betweenCover) * fade * sightWeight;
        if (b > blind) blind = b;
      }
      s.mistHeat = clamp(heat, 0, 1);
      s.mistAmbientKw = ambient;
      s.mistBlind = clamp(blind, 0, 1);
    };
    for (const s of allies) evalSide(s, targetVehicle(s));
    for (const s of enemies) evalSide(s, targetVehicle(s));
  }

  function sim(s, o, dt) {
    if (s.dead) {
      // 多车对战仍会继续。飞行中被击毁的车也要落桥，不能停在失去驾驶员的那一帧。
      if (s.airDuration && B.ter?.works?.clock) airborne(s, dt);
      drive(s, dt);
      return;
    }
    // 熄火只扣这座炉的供能和产热。复燃时重新读取存活件，不能把已毁的炉加回去。
    let relight = false;
    for (const cell of s.cold) {
      cell.quench = Math.max(0, cell.quench - dt);
      if (!cell.quench) relight = true;
    }
    if (relight) refresh(s);
    if (s.hold) s.holdSeconds += dt;
    if (s.fireHeld) s.fireHeldSeconds += dt;
    s.knightCooldown = Math.max(0, s.knightCooldown - dt);
    // 蓄压罐按秒充放：富余动力存入，短缺时按 STORE_RELEASE_PER_SEC 限制释放。
    // 每帧按剩水重算质量；锅炉供能不受冷却储水限制。
    s.mass = Math.max(T.MASS_MIN_TONS, (s.dryKg + s.water) / 1000);
    s.loadKg = s.dryLoadKg + s.water;
    s.loadSpeedFactor = s.hullFree ? 1 : SA.Phys.loadSpeedFactor(s.loadKg, s.load);
    s.driveKw = SA.Phys.driveKw(s.mass * 1000, s.speed);
    s.demand = s.equip + s.driveKw;
    const baseSupply = s.supply;
    const surplus = Math.max(0, baseSupply - s.demand);
    let chargeKw = 0;
    if (s.storeMax > 0) {
      chargeKw = Math.min(surplus, (s.storeMax - s.store) / Math.max(dt, 1e-9));
      s.store = clamp(s.store + chargeKw * dt, 0, s.storeMax);
      if (chargeKw > 0) SA.V.each(s.v, cell => { if (alive(cell) && SA.mod(cell).store) effect(s, cell.id, 'energy', chargeKw * dt); });
    }
    const release = s.storeMax > 0 && baseSupply < s.demand && (baseSupply || !s.cold.length) ? Math.min(T.STORE_RELEASE_PER_SEC, s.store / Math.max(dt, 1e-6), s.demand - baseSupply) : 0;
    s.driveRelease = release; s.driveDt = dt;
    if (release > 0) {
      s.store = Math.max(0, s.store - release * dt);
      SA.V.each(s.v, cell => { if (alive(cell) && (SA.mod(cell).store || 0)) effect(s, cell.id, 'energy', release * dt); });
    }
    const availableSupply = baseSupply + release;
    const util = availableSupply ? Math.min(1, s.demand / availableSupply) : 0;
    s.power = availableSupply <= 0 ? 0 : s.demand ? Math.min(1, availableSupply / s.demand) : 1;
    // 加煤斗只给原本能输出的锅炉增压。缺动力、熄火和损坏仍按本车结算。
    const stoked = s.coalUntil > B.t;
    s.driveAvailableKw = Math.max(0, availableSupply - s.equip) * (stoked ? 1.68 : 1);
    // 行走与装填共用全车供需惩罚。动力比仍供射击资格和仪表读取，装填另用非线性倍率。
    const powerFactors = SA.V.powerFactors(s.demand, availableSupply);
    s.reloadPower = powerFactors.reload;
    // 原来的行驶供能与加速器上限保留，再取缺能限速的较小值，避免重复乘上同一惩罚。
    const driveFactor = s.driveKw ? Math.min(s.speedBoost || K.SPEED_BOOST, s.driveAvailableKw / s.driveKw) : 0;
    s.speedMul = Math.min(driveFactor, powerFactors.speed) * s.armorSpeedFactor * s.loadSpeedFactor * (stoked ? 1.39 : 1);
    if (s.crawlUntil > B.t) s.speedMul *= 0.54;
    updateBiped(s, dt);
    machinery(s, dt);
    drive(s, dt);
    if (s.dead) return;
    const waterBeforeCooling = s.water;
    const mist = s.mistHeat || 0;
    const mistMul = 1 + mist * (T.MIST_HEAT_BOOST ?? 0.4);
    s.thermalIdleInput = {
      shaftKw: Math.min(baseSupply, Math.max(0, s.demand - release) + chargeKw),
      heatKw: s.heatRate * s.heatMul * Math.max(T.UTIL_MIN, util) * mistMul,
      weaponKw: s.mistAmbientKw || 0,
      cool: s.cool * (1 - (T.MIST_COOL_CUT ?? 0.45) * mist),
      dryCool: s.dryCool * (1 - (T.MIST_DRY_COOL_CUT ?? 0.4) * mist),
      waterSave: s.waterSave * (s.waterUseMul || 1), capacity: s.heatCapacity,
    };
    const result = SA.Phys.thermalStep(s.heat, s.water, dt, s.thermalIdleInput);
    // 等玩家摸索操作时不消耗双方冷却资源，防止放下手机后还没开炮就烧毁锅炉。
    if (!B.gunLesson && (!B.opening?.lesson || B.opening.lesson === 'reload')) {
      s.heat = result.heat; s.water = result.water;
      // 只累计热循环实际带走的能量。破箱溢水属于战损，不记成主动散热或水耗。
      s.waterCooled += result.cooled;
      if (s.bunker && !B.ending && s === B.p) {
        s.fuelUsed = (s.fuelUsed || 0) + (s.thermalIdleInput.heatKw + result.shaftKw) * (s.coalUseMul || 1) * dt;
        s.waterUsed = (s.waterUsed || 0) + Math.max(0, waterBeforeCooling - result.water);
      }
    }
    // 由实际耗水反推相同冷却量的无冷凝耗水；高温效率已包含在实际热循环中。
    const saved = (waterBeforeCooling - result.water) * Math.max(0, 1 / s.waterSave - 1);
    if (saved > 0) SA.V.each(s.v, cell => { if (alive(cell) && SA.mod(cell).waterSave) effect(s, cell.id, 'waterSaved', saved); });
    if (s.dryCool > 0) SA.V.each(s.v, cell => { if (alive(cell) && SA.mod(cell).dryCool) effect(s, cell.id, 'dryCool', result.passive * SA.mod(cell).dryCool / (K.DISSIPATE + s.dryCool)); });
    s.maxHeat = Math.max(s.maxHeat, s.heat);
    s.minWater = Math.min(s.minWater, s.water);
    markTelemetry(s);
    // 紧急散热自动救场：点出「紧急散热」专精且仍有余次时，若玩家忘记按泄压导致冲向过热红线，自动触发救场！
    if (s.useUpgrades && !B.opening && !B.watching && !B.ending && s.heat >= s.heatMax * 0.96
      && (s.ventCharges > 0) && (SA.S?.upgradeLevel?.('driver', 'emergency_vent') || 0) >= 1) {
      vent(true);
    }
    if (s.heat >= s.heatMax) {
      // 只在热循环确实判负时截取现场，不靠本地化死因猜测，也不把终场残骸的水量算进去。
      if (s === B.p && !B.headless && !B.trial && !B.opening) {
        B.heatStop = { at: B.t, water: s.water, emptyAt: s.firstWaterEmptyAt, waterCooled: s.waterCooled,
          ventAt: s.ventAt, ventHeat: s.ventHeat };
      }
      kill(s, SA.Config.text("battle_39f68a635696")); return;
    }
    // 已经预告的攻击锁定当时的世界坐标。对手开走后，不能再追着车修正这一轮。
    const aimPt = isHuman(s) ? B.aim : s.mobAim || (o ? (s.heavyAim?.point || s.hookAim?.point || s.volleyAim?.main ||
      (!B.replayDriver && s.coverMove?.rock?.hp && s.coverMove.point) || aiAimPoint(s, o)) : null);
    // 机枪入门提示尚未完成时，对手主炮和副驾驶都等玩家首发，避免教学中受袭。
    // 商业赛的重火力车先展开、找射角。只延后对手第一次扣扳机，
    // 期间可以驾驶、瞄准和被拆炮，炮弹出膛后的威力及后续装填周期不变。
    // 僚机横越主车射线时收炮，驶回本侧以后继续用已装填的炮组接敌。
    const changingLane = s === B.wingman && B.convoy.lane > 0;
    const waitForFire = !!s.turn || changingLane || B.gauntlet?.quiet || offWheels(s) || (isHuman(s) && B.fireMode === 'hold') ||
      (s === B.e && (B.gunLesson || B.t < (B.opts.openingAim || 0)));
    const aiming = s.fireHeld && aimPt && s.power > 0 && !s.hold && !waitForFire && (!o || !o.dead || B.mobSystem && (aimPt?.mob || isHuman(s)));
    // 玩家松开按键的这一帧也算开火（提前松手 = 用当前稳定度打出去）
    const firing = aiming || (isHuman(s) && !waitForFire && s.release && aimPt && s.power > 0 && (!o || !o.dead || B.mobSystem && (aimPt?.mob || isHuman(s))));
    if (firing) {
      markTelemetry(s);
    }
    // 玩家按住时保证稳定度持续积累。运动本身仍增加散布、延长收圈，频繁碰撞不会让扳机无限期失效。
    const selW = s.weapons.find(w => weaponGroup(w) === s.sel && !w.blocked);
    const shake = shakeOf(s);
    if (aiming) {
      const rate = s.aimSpeed / (selW ? selW.m.aimT : 1);
      const moving = rate / (1 + shake) - shake * T.FOCUS_SHAKE_DECAY;
      s.focus = clamp(s.focus + dt * (isHuman(s) ? Math.max(0.64 * rate, moving) : moving), 0, 1);
    } else s.focus = Math.max(0, s.focus - dt * T.FOCUS_IDLE_DECAY);
    // 扳机延迟（AI 用）：按住开火后要等一小会儿才打出第一发；换武器组重新计时
    if (s.sel !== s.lastSel) { s.lastSel = s.sel; s.heldT = 0; s.focus = 0; }
    s.heldT = aiming ? s.heldT + dt : 0;
    // 玩家通常蓄满自动开火；PC 序战改为松手发射，让瞄准与击发分成两步。
    // 快枪（机枪）：按住装好就打，不用等蓄满；稳定度照样影响散布，每发后坐会把它震掉一些
    // AI 按智力等级在开场略作试探，进入正式进攻后开火节拍明显提速。
    const aiWindupScale = !isHuman(s) && s.aiWindupScale ? s.aiWindupScale : 1;
    const ready = (w) => (isHuman(s) ? (!B.releaseOnly && s.focus >= 1) || s.release || w.m.reload < K.FAST_RELOAD : s.heldT >= w.m.windup * aiWindupScale);
    // 多出来的驾驶员：每人接管一组「当前没在手操」的武器，自己挑目标开火（枪法比玩家差）
    const crew = planCrew(s);
    const coPt = !waitForFire && s.attackPhase !== 'regroup' && s.coGroups.length && s.power > 0 && !s.hold && o && !o.dead
      ? (s.volleyAim?.co || copilotAim(s, o, dt)) : null;
    // 先每门分配一名驾驶员，再用富余人员辅助；同门最多加速 50%，保留多炮并行。
    const waiting = s.weapons.filter(w => s.timers[w.key] > 0);
    const loading = [];
    // 激锋射击与紧急散热冷机增压：短时间内大幅强化装填进度速率。
    let burstReload = stoked ? 1.62 : 1;
    if (s.useUpgrades) {
      if (s.surgeUntil > B.t) burstReload *= 1 + 0.30 + Math.min(0.85, SA.S?.upgradeEffect?.('surgeBonus') || 0);
      if (s.ventSurgeUntil > B.t) burstReload *= 1 + 0.15 + Math.min(0.5, SA.S?.upgradeEffect?.('ventSurge') || 0);
    }
    const effReloadPower = s.reloadPower * burstReload * (1 - 0.48 * (s.fumes || 0));
    // 轻武器装上装弹机后独立完成装填，不占驾驶员。每门武器仍只认一台装弹机。
    for (const w of waiting.filter(x => x.autoloaded)) {
      s.timers[w.key] -= dt * effReloadPower;
      loading.push(w);
    }
    // 士气只加速乘员亲手送弹与协助，自动装弹机仍按动力独立运转。
    const crewPower = s.teaUntil > B.t ? effReloadPower * 1.7 : effReloadPower;
    const crewWaiting = waiting.filter(w => !w.autoloaded);
    for (let i = 0; i < crew.loaders && crewWaiting.length; i++) {
      let best = -1, chosen = -1, ties = 0;
      for (let j = 0; j < crewWaiting.length; j++) {
        const progress = reloadProgress(s, crewWaiting[j]);
        if (progress > best) { best = progress; chosen = j; ties = 1; }
        else if (progress === best && random() < 1 / ++ties) chosen = j;
      }
      const [w] = crewWaiting.splice(chosen, 1);
      s.timers[w.key] -= dt * crewPower;
      loading.push(w);
    }
    const crewLoading = loading.filter(w => !w.autoloaded);
    for (let i = 0; i < Math.min(crew.loaders - crewLoading.length, crewLoading.length); i++) s.timers[crewLoading[i].key] -= dt * crewPower * crew.assistRate;
    // 画面只读取此帧在装弹或协助的实际人数，不干预驾驶员分配和装填计时。
    s.loadingCrew = s.reloadPower > 0 ? Math.min(crew.loaders, crewLoading.length * 2) : 0;
    const again = rnd(T.SALVO_FACTOR_MIN, T.SALVO_FACTOR_MAX);
    for (const w of s.weapons) {
      if (w.blocked) continue;
      const mine = s.drivers > 0 && weaponGroup(w) === s.sel, co = !mine && s.coGroups.includes(weaponGroup(w));
      const defend = SA.V.autoDefendOf(w.cell);
      const controlled = !mine && defend && crew.crewGroups.includes(weaponGroup(w));
      const guard = !mine && defend && !controlled;
      w.guardMode = mine ? 'manual' : guard ? 'mechanical' : co ? 'copilot' : null;
      const defense = !mine && defend && !waitForFire && !s.hold && s.power > 0 ? guardAimPoint(s, w, controlled) : null;
      // 副驾驶用独立的锅炉目标，不改变同一名副驾驶接管的其他炮组瞄点。
      const waterCo = co && coPt && w.m.quenchTime && !(s.timers[w.key] > 0) ? priorityTarget(s, o, 'disruptor', w) : null;
      const royal = s.tactic === 'queen' && w.cell === s.phasePart && !B.opening;
      const pt = royal && s.royalAim ? s.royalAim.point
        : waterCo ? (waterCo.score ? modCenter(o, waterCo.target.layer, waterCo.target.r, waterCo.target.c) : null)
          : !mine && defend ? defense : co ? coPt : s.drivers ? aimPt : null;
      w.aimingAir = !!pt?.air;
      // 击发后的轮架退回再复位，装填期间也要推进。泵的回程更短。
      if (w.cell.firedAt != null) {
        const age = B.t - w.cell.firedAt;
        w.cell.workPhase = w.m.quenchTime ? 0.35 + age : 0.48 + age / 3;
        if (w.cell.workPhase >= 0.92) { w.cell.workPhase = 0; delete w.cell.firedAt; }
      }
      // 转向期间仍走上面的装填和制退，炮架不追逐旧目标，也不会替副驾驶扣扳机。
      if (s.turn) continue;
      // 炮管以有限角速度转向瞄准点
      const cur = barrel(s, w), aim = pt && Number.isFinite(pt[0]) && Number.isFinite(pt[1]) ? aimAngle(s, w, pt[0], pt[1], w.aimingAir) : null;
      const want = aim && Number.isFinite(aim.a) ? aim.a : cur;
      const slew = w.m.slew * (guard ? 0.8 : 1);
      const nextElev = B.trial?.heavyRules && isP(s) && w.cell.id === 'cannon_heavy'
        ? heavyTurn(s, w, cur, want, dt)
        : cur + clamp(want - cur, -slew * dt, slew * dt);
      if (Number.isFinite(nextElev)) s.elev[w.key] = nextElev;
      // 女王号只锁巨炮这一门。换驾驶员照常转炮，断供、无人操炮或目标越出射界就撤掉预告。
      // 固定的是世界坐标。玩家开走以后仍向原处开火，其他四门炮各自正常选点、装填。
      if (royal) {
        if (!(mine ? aiming : co && coPt) || s.timers[w.key] > 0 || !aim?.reach || aim.over || aim.behind) {
          s.royalAim = null;
          continue;
        }
        s.royalAim ??= { point: pt, fireAt: B.t + 1.45 };
        if (B.t + 1e-9 < s.royalAim.fireAt) continue;
      }
      // 公爵的鱼叉只能在预告结束后由主驾驶发射。副驾驶仍能操纵喷火器，不能抢先抛钩。
      const winch = s.tactic === 'winch' && w.cell.id === 'harpoon';
      if (winch && (!mine || !s.hookAim || B.t < s.hookAim.fireAt)) continue;
      // 圣堂在测距时照常转炮、收圈和装填。击发后才消耗这一次瞄准，不能被副驾驶提前触发。
      if (s.tactic === 'bastion' && (!s.heavyAim || B.t < s.heavyAim.fireAt)) continue;
      // 寡妇先让炮管抬稳。颠簸时最多等一轮瞄准，仍须满足转速、射界和装填条件。
      if (s.tactic === 'widow' && w.m.indirect && (B.t < 2.1 || (s.focus < 0.85 && s.heldT < 3.25))) continue;
      // 差分机的同型侧炮都能转向和装填，只有本拍轮到的炮位能扣扳机。
      if (s.timers[w.key] > 0 || (s.relayGun && s.relayGun !== w.key)) continue;
      s.timers[w.key] = 0;
      // 空舱时只有独立哨戒能扣扳机。已装弹机器照常工作，人工蓄压保留已有进度。
      if (!s.drivers && (!guard || w.cell.prime?.manual)) continue;
      if (changingLane || B.gauntlet?.quiet || (!mine && defend && (!pt || !autoReach(s, w, aim, pt) || !s.power || waitForFire || s.hold))) continue;
      // 在途槽不足时保留已装填和已蓄压状态，不消耗热量、焦点或下一轮随机数。
      if (w.m.customFire && B.shots.length + (w.m.salvo || 1) > SA.BattleEffects.maxInFlight) continue;
      let manual = mine;
      // 真人车的副驾驶在高温警报时停火，降温后自行恢复。逐门核算同帧产热，不能一轮齐射烧停整车。
      // 只暂停自动击发和自动蓄压，手操炮仍可冒险发射，既有蓄压保留最初扣动扳机的人。
      if ((isHuman(s) || !mine && defend) && (B.autoAim || !(w.cell.prime?.manual ?? mine)) &&
          risksOverheat(s, w)) continue;
      // 自动扳机等待炮口转到目标并进入射程。已启动的蓄压沿用原来的锁定规则。
      if (isHuman(s) && B.autoAim && mine && !w.cell.prime && !autoReach(s, w, aim, pt)) continue;
      // 副驾驶沿用自己的瞄点，但不能在换向后朝背离目标的一侧白白击发。
      if (!mine && co && s.facing !== s.spawnFacing && aim?.behind) continue;
      if (!w.cell.prime) {
        const trigger = mine ? firing && (ready(w) || (isHuman(s) && w.m.chargeTime && !B.releaseOnly))
          : (co || guard) && pt && Math.abs(want - cur) < T.AIM_TURN_THRESHOLD && (!w.m.range || inGunRange(s, w, pt));
        if (!trigger) continue;
        // 斜坡上的喷口可能够得到岩肩，够不到瞄准的岩心。只按实际转到的炮管试射，沿用出膛通道、
        // 喷射距离和余水限制。车身还在晃动或炮口没压到石面时，保留瞄准，不提前耗掉这一发。
        const rock = s.isAI && !w.m.indirect && !B.replayDriver && pt === s.coverMove?.point && s.coverMove?.rock;
        if (rock) {
          if (predict(s, o, w, barrel(s, w), 0, false).contact?.result.cover !== rock) continue;
        } else if (!indirectReady(s, w, pt, dt, mine && isHuman(s) && !B.autoAim)) continue;
        // 驾驶员、自动扳机和副驾驶都看当前真实炮管。手动射击与录制的外部指令可照常打墙。
        // 预告已经发出后，锁定点不再追车。对手引炮打墙也要完成这一轮动作和装填。
        if (!rock && usesCoverAI() && !B.replayDriver && (!isHuman(s) || B.autoAim || co || guard) && pt &&
            !s.heavyAim && !s.hookAim && !s.volleyAim && !(royal && s.royalAim)) {
          const block = lineBlock(s, o, w, pt, barrel(s, w), aim);
          if (block && !block.result.cover?.tier) continue;
        }
        // 扣动一次便锁住本轮蓄压，松手无需再按。仍可跟随准星转炮，断供时停在当前进度。
        if (w.m.chargeTime) w.cell.prime = { elapsed: 0, manual };
      }
      if (w.cell.prime) {
        const prime = w.cell.prime;
        if (s.hold || waitForFire || o?.dead && !B.mobSystem || !s.power) continue;
        // 破城炮发射前的蓄压与装填是两个阶段，蓄压沿用供能比例。
        prime.elapsed += dt * s.power;
        w.cell.workPhase = 0.46 * Math.min(1, prime.elapsed / w.m.chargeTime);
        if (prime.elapsed + 1e-9 < w.m.chargeTime) continue;
        manual = prime.manual;
      }
      const assistedFocus = controlled ? 1 : T.COPILOT_FOCUS;
      const focus = manual ? s.focus : assistedFocus;
      const accuracy = guard ? 0.72 : 1;
      const target = pt?.vehicle || o;
      // 等到实际击发前再查自动炮的散布扇。中途变向、蓄压和车身俯仰都可能改变出膛方向。
      if (B.gauntlet?.panels && isP(s) && (s.isAI || !manual || B.autoAim)) {
        const shot = { shooter: s, angle: barrel(s, w), spread: spreadDeg(s, target, w, focus) / accuracy };
        if (SA.Gauntlet.protectIce(B, w, pt, shot)) continue;
      }
      if (w.cell.prime) delete w.cell.prime;
      fire(s, target, w, focus, manual, accuracy);
      if (royal) s.royalAim = null;
      if (s.heavyAim) s.heavyAim = null;
      if (winch) { s.hookAim = null; s.hookReady = B.t + 2.65; }
      s.timers[w.key] = s.reloadTotals[w.key] = w.m.reload * (manual ? again : rnd(T.COPILOT_RELOAD_FACTOR_MIN, T.COPILOT_RELOAD_FACTOR_MAX));
      if (manual && !(s.anchorUntil > B.t)) s.kick = w.m.reload < K.FAST_RELOAD ? K.FOCUS_KICK_FAST : K.FOCUS_KICK;
    }
    // 同帧的角冲量合并后，先扣除压缩一次悬挂可吸收的能量。轮架已经离地时不能再次减震。
    // 低炮台的小反冲只表现为炮架回弹，高炮台或多炮齐射则有余力抬起整台车。
    if (s.kickMoment) {
      const { inertia } = pitchMoments(s), omega = s.kickMoment / inertia;
      const travel = M[s.chassisId]?.susp?.up || 0;
      if (s.tip) pitchImpulse(s, omega, 'recoilLift');
      else if (omega > 0) pitchImpulse(s, Math.sqrt(Math.max(0, omega * omega - 2 * SA.Phys.GRAVITY / SA.Phys.PX_M * travel / inertia)), 'recoilLift');
      s.kickMoment = 0;
    }
    // 同时击发只消耗一次地面附着余量。超出部分带动车架滑退，下一帧继续由正常刹车和地形收速。
    const thrust = B.circuit?.takeThrust(s) || 0;
    if (s.recoil || thrust) {
      const excess = Math.max(0, Math.abs(s.recoil) - T.RECOIL_GRIP);
      const skid = Math.sign(s.recoil) * excess;
      // 已转化为驱动轮牵引的能量只加一次。车头向左、反装炮推车上阶时，不借用向右下阶的落差。
      const speed = s.recoil + skid * T.RECOIL_SLIDE - thrust;
      const slip = B.circuit && speed < 0 ? 0 : excess / T.RECOIL_GRIP;
      const stairs = B.ter?.works?.stairs;
      const velocity = stairs ? stairs.recoil(s, speed, slip) : speed;
      s.vx -= s.facing * velocity;
      s.recoil = 0;
    }
    if (s.kick) { s.focus *= s.kick; s.kick = 0; }   // 后坐力把准星震开（快枪只震掉一点）
    s.release = false;
    effects()?.exhaust(s, dt);
  }

  // ---------- AI ----------
  function aiAimPoint(s, o) {
    const t = s.target;
    if (!t) return null;
    const [x, y] = modCenter(o, t.layer, t.r, t.c);
    return [x + s.err.x, y + s.err.y];
  }
  // 按权重随机挑一个敌方模块当目标：武器、驾驶舱、锅炉优先
  function pickTarget(o, uniform = false) {
    const cands = [];
    SA.V.each(o.v, (cell, r, c, layer) => {
      // 普通驾驶员只按车身挑瞄点。同格多装一个侧挂件不会让对方多抽一次这个位置。
      if (!alive(cell) || layer === 'side' || cell.id === 'open_frame') return;
      const id = cell.id;
      const w = uniform ? 1 : M[id].dmg ? T.AI_TARGET_WEIGHTS.weapon : SA.isCockpit(id) ? T.AI_TARGET_WEIGHTS.cockpit : M[id].supply ? T.AI_TARGET_WEIGHTS.boiler : M[id].water ? T.AI_TARGET_WEIGHTS.water : M[id].layer === 'chassis' ? T.AI_TARGET_WEIGHTS.chassis : T.AI_TARGET_WEIGHTS.other;
      cands.push({ w, t: { layer, r, c } });
    });
    let x = random() * cands.reduce((a, b) => a + b.w, 0);
    for (const cnd of cands) { x -= cnd.w; if (x <= 0) return cnd.t; }
    return null;
  }
  // 其他驾驶员的瞄准点：自己挑目标，几秒换一次，带固定的手抖误差
  function copilotAim(s, o, dt, co = s.co) {
    co.retarget -= dt;
    if (!co.target || !alive(o.v[co.target.layer][co.target.r][co.target.c]) || co.retarget <= 0) {
      co.target = pickTarget(o);
      co.err = { x: gauss() * T.AI_COPILOT_ERROR_X, y: gauss() * T.AI_COPILOT_ERROR_Y };
      co.retarget = rnd(T.AI_RETARGET_MIN, T.AI_RETARGET_MAX);
    }
    if (!co.target) return null;
    const [x, y] = modCenter(o, co.target.layer, co.target.r, co.target.c);
    return [x + co.err.x, y + co.err.y];
  }
  // 单人舱机械哨戒只寻找车尾警戒范围内的敌车。空中杂兵由独立规则模块提供点位，
  // 这里不把正前方地面战车当作自动防卫目标，也不抽取战斗随机数。
  function guardAimPoint(s, w, precise) {
    const mobPoint = B.mobSystem?.aim(s, w, precise ? 'copilot' : 'mechanical');
    if (mobPoint?.urgent) return mobPoint;
    if (SA.V.facingOf(w.cell) > 0 && !precise) return mobPoint;
    const muzzleX = muzzle(s, w)[0], direction = weaponDirection(s, w);
    const reach = alertRange(s, w);
    const watchDistance = precise ? (reach || Infinity) : Math.min(reach || 514, 514);
    let best = null, bestScore = -Infinity;
    for (const target of opposingVehicles(s)) {
      if (!target || target.dead) continue;
      const box = span(target), dx = (box[0] + box[1]) / 2 - muzzleX;
      if (dx * direction <= 0 || Math.abs(dx) > watchDistance) continue;
      const picked = priorityTarget(s, target, 'sniper', w);
      if (picked.score <= bestScore || !picked.target) continue;
      const point = modCenter(target, picked.target.layer, picked.target.r, picked.target.c);
      if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;
      point.vehicle = target; best = point; bestScore = picked.score;
    }
    return best || mobPoint;
  }
  // 自动主炮沿用驾驶员的选点和误差，独立计时，不占用副驾驶的目标。
  function autoReach(s, w, aim, pt) {
    return aim?.reach && !aim.over && !aim.behind && Math.abs(aim.a - barrel(s, w)) < T.AIM_TURN_THRESHOLD &&
      (!w.m.range || inGunRange(s, w, pt));
  }
  function autoTrigger(s, o, dt) {
    if (!o || o.dead || s.dead) return null;
    let pt = copilotAim(s, o, dt, s.gunner ??= { retarget: 0 });
    if (pt && B.ter?.points && !(B.t < s.gunner.checkAt)) {
      s.gunner.checkAt = B.t + 0.15;
      if (groupBlock(s, o, pt)) {
        const next = firingOpening(s, o, s.gunner.err, B.fireMode === 'all' ? null : s.sel);
        if (next) {
          s.gunner.target = next.target;
          s.sel = weaponGroup(next.w);
          const [x, y] = modCenter(o, next.target.layer, next.target.r, next.target.c);
          pt = [x + s.gunner.err.x, y + s.gunner.err.y];
        }
      }
    }
    // 全自动只轮换主驾驶的空闲扳机，保留驾驶员人数、炮组顺序和真实装填速度。
    if (pt && B.fireMode === 'all' && s.groups.length > 1) {
      const ready = id => s.weapons.some(w => weaponGroup(w) === id && !w.blocked && !(s.timers[w.key] > 0) &&
        (w.cell.prime || (w.cell.id !== 'harpoon' || !s.tether) && autoReach(s, w, aimAngle(s, w, ...pt), pt) &&
          (!B.ter?.points || !lineBlock(s, o, w, pt, barrel(s, w)))));
      const start = s.groups.indexOf(s.sel);
      for (let i = 0; i < s.groups.length; i++) {
        const id = s.groups[(Math.max(0, start) + i) % s.groups.length];
        if (ready(id)) { s.sel = id; break; }
      }
    }
    return pt;
  }
  const canMelee = (s) => s.rams > 0 || s.pistons.some(pc => M[pc.cell.id].knight === 'melee') || (s.chassisId === 'biped' && s.balance === '平衡' && !s.bipedLegDead && s.speed > 0);
  // 拆炮手仍会优先考虑侧挂武器，先识别挂点外露的实物。所有选择都要通过同一条正面射线。
  function priorityTarget(s, o, style, w, error) {
    const cands = [];
    let obstruction = null;
    SA.V.each(o.v, (cell, r, c, layer) => {
      if (!alive(cell) || cell.id === 'open_frame' || (B.trial?.arenaShow && layer === 'side')) return;
      if (w?.m.quenchTime && (!isFurnace(cell.id) || cell.quench > 0)) return;
      const m = SA.mod(cell), weapon = !!m.dmg, cockpit = SA.isCockpit(cell.id), boiler = !!m.supply;
      if (layer === 'side') {
        const front = frontPart(o, r, c);
        if (!front || (front.layer === 'body' && !weapon)) return;
        ({ layer, r, c } = front);
      }
      let score = style === 'sniper' ? weapon ? 100 + m.dmg / Math.max(0.4, m.reload || 1) : cockpit ? 20 : 1
        : style === 'assassin' ? cockpit ? 200 : weapon ? 25 : 1
        : boiler && o.supply > o.startSupply * 0.5 ? 200 : weapon ? 70 + m.dmg / Math.max(0.4, m.reload || 1) : cockpit ? 50 : 1;
      const pt = modCenter(o, layer, r, c);
      if (error) { pt[0] += error.x; pt[1] += error.y; }
      if (w) {
        const a = aimAngle(s, w, pt[0], pt[1]);
        if (a.behind || !a.reach || a.over || isHeatJet(w) && !inGunRange(s, w, pt)) score = 0;
        else {
          const hit = predict(s, o, w, a.a, 0, false).hit;
          if (!hit || hit.layer !== layer || hit.r !== r || hit.c !== c) {
            if (hit && !obstruction) obstruction = { layer: hit.layer, r: hit.r, c: hit.c };
            // 绕墙试射时保留真正打到前排的瞄点。优先命中原目标，水炮仍只认可指定活炉。
            score = hit && error && !w.m.quenchTime ? 0.5 : 0;
          }
        }
      }
      cands.push({ t: { layer, r, c }, score });
    });
    cands.sort((a, b) => b.score - a.score);
    return { target: cands[0]?.score > 0 ? cands[0].t : obstruction || cands[0]?.t || null, score: cands[0]?.score || 0 };
  }
  // 基础坡沿用自己的接地和弹道，驾驶和扳机共用分段场的遮挡判断。
  const usesCoverAI = () => B.ter?.points || B.ter?.def?.hills?.length;
  // 只认目标前方的实心遮挡。落在对手身后的偏弹仍由原有瞄准误差和散布处理。
  function lineBlock(s, o, w, pt, deg, aim) {
    const ray = predict(s, o, w, deg, 0, false);
    if (ray.blocked && (pt[0] - ray.end[0]) * weaponDirection(s, w) >= -CONTACT_EPS) return ray.contact;
    // 双高地出生时车头已经上仰。直射炮压到底仍越过车顶时先换位，避免连发重置装填，
    // 使驾驶员每次检查都以为还没有可用炮。前排有实际命中时照常开火。
    if (B.ter.def.hills?.length && aim?.over && aim.reach && !w.m.indirect && Math.abs(s.kw) > 0.05 && !ray.hit)
      return { key: 'slope', result: 'ground' };
    return null;
  }

  // 仅接近冰洞和热渣时试算当前射位。装填期间仍保留射位，没射角、射程不足或打在墙上则放行。
  function terrainFireLine(s) {
    const o = targetVehicle(s), pt = o && aiAimPoint(s, o);
    if (!pt || !s.drivers) return false;
    return s.weapons.some(w => {
      if (w.blocked || !alive(w.cell) || w.m.quenchTime || w.m.tether) return false;
      const a = aimAngle(s, w, ...pt);
      return a.reach && !a.over && !a.behind && !!predict(s, o, w, a.a, 0, false).hit;
    });
  }

  // 不读下一发偏弹。先验现有高抛，再看其他已装好的枪炮能否打到真正露出的部件。
  // 换点保留驾驶员原来的瞄准误差，瞄到前排护甲也只能打在护甲上。
  function firingOpening(s, o, error, group) {
    const guns = s.weapons.filter(w => !w.blocked && (!group || weaponGroup(w) === group) &&
      !(s.timers[w.key] > 0) && !(w.m.tether && s.tether) && (!s.relayGun || s.relayGun === w.key));
    guns.sort((a, b) => Number(!!b.m.indirect) - Number(!!a.m.indirect));
    for (const w of guns) {
      const choice = priorityTarget(s, o, s.style, w, error);
      if (choice.score > 0) return { w, target: choice.target };
    }
    return null;
  }

  // 同组武器按各自的耳轴和射程试射。返回首个实物遮挡，空值表示已有通路，未定义表示尚无可用炮。
  // 鱼叉在找不到连接点时会让出主控位，单独装备它的车仍需知道是哪件实物挡路。
  function groupBlock(s, o, pt) {
    let stop;
    for (const w of s.weapons) {
      if (w.blocked || (s.sel ? weaponGroup(w) !== s.sel : !w.m.tether) ||
          (w.m.tether && s.tether) || (s.relayGun && s.relayGun !== w.key)) continue;
      // 装填中的炮不能启动绕行。若同组的高位炮仍有射角，别趁它装填让低炮把车带离射位。
      const loading = s.timers[w.key] > 0;
      if (loading && s.weapons.length === 1) continue;
      const a = aimAngle(s, w, ...pt);
      if (a.behind) continue;
      const block = lineBlock(s, o, w, pt, a.a, a);
      if (!block && a.reach && !a.over) return null;
      if (block && !loading && !stop) stop = { block, w };
      // 向拱冠爬坡时，枪管可能已经压到头，弹道却从对方车顶越过。交给原换炮、找点和推进逻辑，
      // 避免双方在两面坡上一直对空扫射。射程外、平地或已能命中前排时不接管驾驶。
      if (B.ter.def.relief && a.over && a.reach && !w.m.indirect && !loading && !stop &&
          Math.abs(s.kw) > 0.05 && !predict(s, o, w, a.a, 0, false).hit)
        stop = { block: { key: 'slope', result: 'ground' }, w };
    }
    return stop;
  }

  // 最后一次换面后，敌车可能被一辆彻底断供的残车顶在场边，高炮即使压到底也打不到低舱。
  // 只给单门直射炮尝试一次顶开、倒回。能换炮、能近战或仍有射线时保留原来的驾驶决定。
  function makeFiringRoom(s, o) {
    if (s !== B.e || s.events.corner !== AI_CORNER_LIMIT || s.cornerPush === false || !B.bounds || B.cam.turn ||
        s.tactic || s.tether || o.tether || o.cold.length || availablePower(o) > 0 ||
        s.weapons.length !== 1 || s.weapons[0].blocked || canMelee(s) || !canDrive(s) || offWheels(s)) return false;
    const w = s.weapons[0], rear = B.bounds.right - span(s)[1];
    if (!s.cornerPush) {
      if (!B.contact || rear > 0.5 || Math.abs(s.vx) >= 2 || Math.abs(o.vx) >= 2 ||
          w.m.indirect || w.m.arc === 'high' || closeWeapon(w) || w.m.tether ||
          predict(s, o, w, w.m.elev[0], 0, false).hit || priorityTarget(s, o, s.style, w, { x: 0, y: 0 }).score) return false;
      s.cornerPush = { x: o.x, limit: B.t + 2 };
    }
    const push = s.cornerPush;
    // 用车架位移计进度，拆件后的重心变化不算前进。每顶开两像素，只把试射用的炮位
    // 平移回场边，按真实弹道检查俯角。两秒推不动或已让出三个子格就交还驾驶。
    if (!push.back && push.x - o.x >= 2) {
      push.x = o.x; push.limit = B.t + 2;
      const probe = Object.create(s);
      shiftSide(probe, rear);
      push.back = !!predict(probe, o, w, w.m.elev[0], 0, false).hit;
    }
    if (B.t >= push.limit || rear >= 3 * C || push.back && rear <= 0.5) {
      s.cornerPush = false;
      return false;
    }
    s.dir = push.back ? 1 : -1;
    s.fireHeld = false;
    return true;
  }

  // 硬岩不能靠持续顶推清除。驶近时先试射岩肩，只有实际弹道先打中这块岩石才换炮。
  // 过近压不下炮口时向后让出射角；照常转炮、装填和散热，清障后立刻交回原驾驶。
  function clearRock(s, o, m, fwd, gap) {
    const nose = frontEdge(s);
    // 对手还在全车射程外时，轻直射车可一边接近一边清障。有高抛或远射机会的车保留原来的选炮时机。
    const approach = s.weapons.every(w => !w.m.indirect && w.m.range && alertRange(s, w) < gap);
    for (const p of B.ter.works.rocks) {
      const x = (p.x0 + p.x1) / 2, distance = fwd * (x - nose);
      if (!p.hp || distance < 0 || distance > Math.min(gap, approach ? 480 : 240)) continue;
      let reach = 0;
      for (const w of s.weapons.slice().sort((a, b) => !!a.m.indirect - !!b.m.indirect)) {
        if (w.blocked || !alive(w.cell) || (!w.m.dmg && !w.m.quenchTime) || (w.m.tether && (s.tether || s.tactic === 'winch')) ||
            (s.relayGun && s.relayGun !== w.key)) continue;
        // 空水罐时蒸汽射程只有正常值的三成，先靠到实际喷得到岩壁的位置再找射角。
        const range = w.m.range ? weaponRange(s, w) : Infinity;
        reach = Math.max(reach, range);
        // 岩心用于压低炮管。短喷口的射程由试射最先碰到的岩面决定，不必穿过整块岩石。
        for (const h of [0.32, 0.12, 0.65, 0.035]) {
          const point = [x, p.y0 + (p.y1 - p.y0) * h], a = aimAngle(s, w, ...point);
          if (w.m.indirect && (!a.reach || a.over || a.behind)) continue;
          if (predict(s, o, w, a.a, 0, false).contact?.result.cover !== p) continue;
          s.sel = m.group = weaponGroup(w);
          s.retarget = Math.max(s.retarget, w.m.windup + 0.45);
          // 保留约两个半大格的制动距离。炮口压不下去时仍由下方的倒车逻辑处理。
          m.point = point; m.dir = approach && distance > 120 ? fwd : 0; m.rock = p;
          return;
        }
      }
      // 长履带在东坡需要退过坡折才能压下炮口。已进入清障范围时保持找角，不把车在坡中途交还冲锋。
      if (reach && distance <= 240 && canDrive(s)) {
        m.rock = p; m.dir = distance >= reach * 0.6 ? fwd : -fwd; m.point = null;
      }
    }
  }

  // 只在实车上计算射线，约六帧复查一次。绕过遮挡后记下第一处射线畅通的车位，
  // 退守或拉距离时在这里收油，给履带与支撑脚留一点滑行余地。近身、躲弹及换炮另作判断。
  function passCover(s, o) {
    if (!o || o.dead || !s.target || s.hold || s.heavyAim || s.hookAim || s.volleyAim || s.royalAim ||
        s.evadeReact > 0 || B.t < s.evadeUntil || B.t < s.withdrawUntil || B.t < (B.opts.openingAim || 0) || makeFiringRoom(s, o)) {
      s.coverMove = null;
      return;
    }
    const fwd = facesRight(s) ? 1 : -1, gap = fwd * (frontEdge(o) - frontEdge(s));
    const car = o.index;
    if (!s.coverMove || s.coverMove.car !== car || s.coverMove.group !== s.sel) s.coverMove = { car, group: s.sel, next: 0 };
    const m = s.coverMove;
    if (B.ter.works?.rocks?.length && !B.replayDriver) {
      if (B.t >= m.next || m.rock?.hp === 0) {
        if (m.rock) { m.rock = null; m.dir = null; m.key = null; m.next = 0; }
        clearRock(s, o, m, fwd, gap);
        if (m.rock) m.next = B.t + 0.095;
      }
      if (m.rock) { s.dir = m.dir; s.fireHeld = !!m.point; return; }
    }
    if (B.t >= m.next) {
      m.next = B.t + 0.095;
      const stop = groupBlock(s, o, aiAimPoint(s, o));
      if (!stop) {
        if (m.dir === fwd && stop === null) m.edge = s.x;
        if (m.dir && stop === null) {
          m.rest = B.t + 0.45;
          s.moveT = 0;
        }
        m.key = null; m.dir = null; m.lock = 0;
      } else {
        const { block, w } = stop;
        if (m.key !== block.key) {
          m.key = block.key; m.since = B.t; m.rest = 0;
          m.breach = !!block.result.cover?.tier;
        }
        if (B.t - m.since >= Math.max(0.1, w.m.windup * (s.aiWindupScale || 1)) && !(B.t < m.lock)) {
          const choice = firingOpening(s, o, s.err, s.relayGun ? s.sel : null);
          if (choice) {
            s.target = choice.target;
            s.sel = weaponGroup(choice.w);
            const aim = aimAngle(s, choice.w, ...aiAimPoint(s, o));
            s.retarget = Math.max(s.retarget, Math.abs(aim.a - barrel(s, choice.w)) / choice.w.m.slew + choice.w.m.windup + 0.45);
            m.group = s.sel; m.key = null; m.dir = null; m.rest = B.t + 0.45;
          } else if (canDrive(s)) {
            // 对称时按原有模拟顺序先到先走。另一车保留三子格净空，不在墙心对顶。
            // 不接管玩家油门。零表示主动让路，空值才交还性格或战术控制。
            // 基础场的山岩由弹道返回 terrainRock，与分段场的 cover 共用让路判断。
            const { cover, terrainRock } = block.result, obstacle = cover || terrainRock;
            const other = o.coverMove, yieldWay = obstacle && other?.key === m.key && other.dir === -fwd && canDrive(o);
            // 车头已经顶住静止对手时，低速硬推可能让两门炮一直埋在墙里。
            // 只借通常倒车和起步攒一次撞速；对手若也在让路，维持原来的通过次序。
            // 坡顶岩石会同时遮住两门低炮。只让一侧退开，对手已在退远时继续前进，别让两边都退下坡。
            const rock = B.ter.def.hills?.length && (terrainRock || cover?.kind === 'rock');
            const stuck = obstacle && (rock ? !yieldWay && o.vx * fwd < 12 : !other?.key) &&
              gap < C / 4 && Math.abs(s.vx) < 12;
            if (stuck && m.dir === fwd && !(B.t < m.retry)) {
              m.dir = -fwd; m.lock = B.t + 1.3; m.retry = B.t + 4;
            } else {
              m.dir = yieldWay ? (gap < C * 3 ? -fwd : 0) : fwd;
              m.lock = B.t + 0.35;
            }
            s.retarget = Math.max(s.retarget, 0.45);
          }
        }
      }
    }
    if (m.dir != null) {
      s.dir = m.dir;
      if (m.key) s.fireHeld = !!m.breach;
    } else if (!s.charge && (B.t < m.rest || (m.edge != null && s.dir === -fwd && gap > C * 2 && fwd * (s.x - m.edge) < 2 * C))) s.dir = 0;
  }

  // 躲弹只推演当前确实还在飞的弹。按实弹子步找出墙面、短坡或硬射程先截住它的时刻，
  // 后续三种驾驶方向共用该上限，避免把已经打上树干的弹计成车身风险。
  function threatEnd(sh, forecast) {
    const dt = T.PREVIEW_STEP;
    let x = sh.x, y = sh.y;
    for (let i = 1; i * dt <= 1.2; i++) {
      const t = i * dt, at = forecast?.(t);
      const X = at?.x ?? sh.x + sh.vx * t, Y = at?.y ?? sh.y + sh.vy * t + sh.g * t * t / 2;
      const hit = flightContact(sh, x, y, X, Y, undefined, undefined, B.ter.works?.clock?.path(sh.clockAt + t - dt, dt));
      if (hit) return (i - 1 + hit.t) * dt;
      x = X; y = Y;
    }
    return Infinity;
  }

  // 对可见来弹采样短时弹道。反应时间同时用于推演和执行，不能把延迟期间算成已经在躲。
  const EVADE_REACTION = 0.2;
  function evadeAction(s, o) {
    const shots = B.shots.filter(sh => sh.from === o && sh.to === s && sh.delay <= 0 && !sh.pending && !sh.done);
    if (!shots.length) return null;
    const air = B.ter?.works?.climate;
    const paths = air?.active ? new Map(shots.map(sh => [sh, air.forecast(sh)])) : null;
    const stops = B.ter?.points ? new Map(shots.map(sh => [sh, threatEnd(sh, paths?.get(sh))])) : null;
    if (s.chassisId === 'biped') {
      // 蹲跳只应对直射；高抛和间接火力继续进入下方的横向规避评分。
      for (const sh of shots.filter(sh => sh.weapon?.arc !== 'high' && !sh.weapon?.indirect)) for (let t = 0.2; t <= 0.7; t += 0.05) {
        if (stops && t >= stops.get(sh)) break;
        const at = paths?.get(sh)(t);
        const x = at?.x ?? sh.x + sh.vx * t, y = at?.y ?? sh.y + sh.vy * t + sh.g * t * t / 2;
        const hit = targetAt(s, x - s.vx * t, y);
        if (!hit) continue;
        if ((hit.zone === 'leg' || hit.r >= bipedLegStart(s)) && canJump(s)) return { dir: 0, jump: true };
        if (hit.zone !== 'leg' && !s.airDuration) return { dir: 0, crouch: true };
      }
    }
    // 只按当前车身、惯性与蓄汽估算未来 1.2 秒。每 25 毫秒采样，不提前读取下一次射击或随机结果。
    const [left, right] = span(s), center = (left + right) / 2, radius = (right - left) / 2 + HALF;
    const k = clamp(Math.sqrt(T.MASS_ACCEL_FACTOR / s.mass), T.MASS_ACCEL_MIN, T.MASS_ACCEL_MAX);
    const limit = s.speed * (s.speedMul || 0) * s.statMultipliers.speed, dt = 1 / 40;
    const reactionSteps = Math.round(EVADE_REACTION / dt);
    const risks = [0, -1, 1].map(dir => {
      let hits = 0, clearance = 0, dx = 0, v = s.vx, wait = 0, cost = 0;
      const seen = new Set();
      for (let i = 1; i <= 48; i++) {
        const t = i * dt, input = i <= reactionSteps ? s.dir || Math.sign(s.vx) : dir;
        if (i === reactionSteps + 1 && dir && (v * dir < 0 || Math.abs(v) < T.START_SPEED))
          wait = dir === s.spoolDir ? Math.max(0, s.spool - EVADE_REACTION) : spoolTime(s);
        const top = wait > 0 || input * v < 0 ? 0 : input * limit;
        wait -= dt;
        const dv = (top ? K.ACCEL * s.accelK : K.BRAKE * s.brakeK * s.statMultipliers.brake) * k * dt;
        v += clamp(top - v, -dv, dv);
        dx += v * dt;
        if (B.bounds) dx = clamp(dx, B.bounds.left - left, B.bounds.right - right);
        for (const sh of shots) {
          if (stops && t >= stops.get(sh)) continue;
          const at = paths?.get(sh)(t);
          const x = (at?.x ?? sh.x + sh.vx * t) - dx, y = at?.y ?? sh.y + sh.vy * t + sh.g * t * t / 2;
          if (y < VY + (B.ter?.def?.relief ? s.yo : 0) - 180 || y > groundAt(center) + 20) continue;
          const dist = Math.abs(x - center);
          if (dist < radius) hits++;
          clearance += Math.min(200, dist);
          // 每发只估一次最先接触的活件。能躲开最好，躲不开时优先护住舱与供能，允许甲片承受。
          if (dist > radius || seen.has(sh)) continue;
          const hit = targetAt(s, x, y);
          if (!hit) continue;
          seen.add(sh);
          const part = s.v[hit.layer][hit.r][hit.c];
          cost += SA.isCockpit(part.id) ? 2 : M[part.id].supply ? 1.4 : M[part.id].armor ? 0.7 : 1;
        }
      }
      return { dir, hits, clearance, cost };
    });
    if (!risks[0].hits) return null;
    risks.sort((a, b) => a.cost - b.cost || a.hits - b.hits || b.clearance - a.clearance);
    return risks[0].dir;
  }
  // 每场只记录当前控制器的状态。实战和无画面检验都通过同一套油门、瞄准、弹药和热量规则行动。
  function setTactic(s, tactic) {
    // 测距只适用于独立重炮。工作台改成其他武装后，按原齐射规则分配各门炮。
    if (tactic === 'bastion' && (s.weapons.length !== 1 || s.weapons[0].cell.id !== 'cannon_heavy')) tactic = 'salvo';
    s.tactic = tactic;
    // 三座侧炮各占固定一拍。记开局炮位的键，受损重建武器列表时不让幸存炮顶替缺口。
    if (tactic === 'engine' && s.weapons.length === 3 && s.weapons.every(w => w.cell.id === 'side_cannon')) {
      s.relayOrder = s.weapons.map(w => w.key);
    }
    if (tactic !== 'queen' && tactic !== 'cathedral') return;
    const part = tactic === 'queen' ? 'cannon_giant' : 'boss_core';
    SA.V.each(s.v, cell => { if (cell.id === part) s.phasePart = cell; });
  }

  // 刹停与警示先于出招，给玩家留出变向的时间。只在动作切换时计数，模拟可据此复核实战。
  function phase(s, name, signal) {
    if (s.attackPhase === name) return;
    s.attackPhase = name;
    s.events[name] = (s.events[name] || 0) + 1;
    if (signal) effects()?.tacticSignal(s, signal);
  }

  function bossAction(s, o, gap, fwd) {
    let tactic = s.tactic;
    const now = B.t;
    // 只剩近战件后，不再按测距或收绳节拍提前撤步。每次真正接触后才退开蓄力。
    if ((tactic === 'bastion' || tactic === 'winch') && !s.weapons.length && canMelee(s)) {
      s.heavyAim = s.hookAim = null;
      if (s.attackPhase === 'windup') s.attackPhase = null;
      s.tactic = tactic = 'charge';
    }
    if (tactic === 'queen' || tactic === 'cathedral') {
      // 关键件被拆时立即突围。厚车底盘占据大量总耐久，累计承伤达到四分之一也会触发一次。
      if (!s.events.secondPhase && (s.breached || (s.phasePart && !alive(s.phasePart)) || s.taken >= s.startHp * 0.25)) {
        s.events.secondPhase = 1;
        s.statMultipliers.speed *= tactic === 'queen' ? 1.45 : 1.2;
        s.retarget = 0;
        phase(s, 'breakout', 'Ⅱ');
      }
      if (s.events.secondPhase) tactic = 'charge';
      else if (tactic === 'cathedral') tactic = 'siege';
      else {
        // 主炮先制动、再发射，装填期间向后拉开距离，副驾驶继续操纵其他组。
        const turret = s.weapons.find(w => w.cell === s.phasePart && !w.blocked);
        if (!turret) return;
        const cooling = (s.timers[turret.key] || 0) > 0;
        s.sel = weaponGroup(turret);
        s.dir = gap < 240 ? -fwd : gap > 560 ? fwd : 0;
        if (cooling) { phase(s, 'reload'); s.warnAt = 0; s.fireHeld = false; }
        else {
          // 先用 0.45 秒转向，再锁定 1.45 秒。统一正面弹道后，重车也有时间挪出落点。
          if (!s.warnAt) { phase(s, 'windup', '!'); s.warnAt = now + 0.45; }
          s.fireHeld = !!s.target && now >= s.warnAt;
        }
        return;
      }
    }
    if (tactic === 'charge') {
      if (!canMelee(s)) {
        // 女王新车没有撞锤，二阶段仍会前移突围；只有实际向前时记录这一动作。
        if (s.events.secondPhase) { s.dir = gap > 170 ? fwd : 0; if (s.dir) phase(s, 'rushIn'); }
        return;
      }
      // 接触后先脱离，再停一下蓄力。受地形或边界阻挡时也能按时结束撤步。
      if (s.attackPhase === 'rushIn' && (B.contact || now >= s.rushEnd)) {
        phase(s, 'stepBack'); s.backEnd = now + 1.8;
      }
      if (s.attackPhase === 'stepBack' && gap < 175 && now < s.backEnd) { s.dir = -fwd; return; }
      if (s.attackPhase !== 'windup' && s.attackPhase !== 'rushIn') {
        phase(s, 'windup', '!'); s.rushAt = now + 0.6; s.rushEnd = s.rushAt + 5;
      }
      if (now < s.rushAt) s.dir = 0;
      else {
        phase(s, 'rushIn'); s.dir = fwd;
        // 冲撞最后三格收住带击退的蒸汽喷口，避免反冲减速且把近在车头的目标推走。
        if (gap < 3 * C && s.weapons.some(w => isHeatJet(w) && w.m.knock && weaponGroup(w) === s.sel))
          s.fireHeld = false;
      }
    } else if (tactic === 'winch') {
      // 公爵先收绳贴身，留出一轮锤撞和喷火，然后两名驾驶员一起停火、倒车重整。
      // 绳索仍按真实的质量、动力与断绳条件受力。被顶住也按时收手，不等车距拉开。
      if (s.tether) s.releaseAt = now + 1.85;
      const hook = s.weapons.find(w => w.cell.id === 'harpoon' && !w.blocked && alive(w.cell));
      // 对方已无炮且不能再起步，自己也退到场边时，反复倒车无法扩大间距，
      // 还会在 1.15 秒时取消 1.35 秒的鱼叉预告。
      const wreck = hook && gap < 145 && !o.weapons.length && !canResumeDrive(o);
      const closeWreck = wreck && canMelee(s) && (s.hold || s.weapons.some(w => isHeatJet(w) && weaponGroup(w) === s.sel));
      const noRetreat = wreck && !B.contact && (closeWreck || (B.bounds &&
        (facesRight(s) ? span(s)[0] <= B.bounds.left + 1 : span(s)[1] >= B.bounds.right - 1)));
      // 鱼叉失效后交还普通追击。继续执行收绳后的撤步会让剩下的喷火器刚进入射程就再次离开。
      if (!hook) s.withdrawUntil = s.pressUntil = 0;
      else if (now < s.withdrawUntil || (gap >= 145 && !B.contact) || noRetreat) s.pressUntil = 0;
      else if (!s.pressUntil) s.pressUntil = now + 1.15;
      else if (now >= s.pressUntil) { s.withdrawUntil = now + 2.65; s.pressUntil = 0; }
      if (now < s.withdrawUntil) {
        phase(s, 'regroup'); s.dir = -fwd; s.fireHeld = false; s.hookAim = null;
        return;
      }
      if (!hook || s.hold || s.tether || availablePower(s) <= 0) s.hookAim = null;
      if (s.tether) { phase(s, 'reelIn'); s.dir = fwd; }
      else if (now < s.releaseAt) { phase(s, 'unhook'); s.dir = -fwd; }
      else if (!hook) {
        // 鱼叉被拆以后交回正常驾驶。结束重整，确保尚存的副炮也能继续开火。
        phase(s, 'pursue');
        if (!s.groups.length && canMelee(s)) s.dir = fwd;
      } else {
        // 主驾驶已按射界选中鱼叉才开始预告。锁定后只转炮，不追踪目标，也不跳过装填。
        if (!s.hookAim && groupHas(s, s.sel, 'harpoon') && s.target && !s.hold && availablePower(s) > 0 &&
            !(s.timers[hook.key] > 0) && now >= (s.hookReady || 1.2) && Math.abs(tetherDelta(s, o)) <= T.TETHER_MAX_DISTANCE) {
          const point = aiAimPoint(s, o);
          if (!B.ter?.points || !lineBlock(s, o, hook, point, aimAngle(s, hook, ...point).a))
            s.hookAim = { point, fireAt: now + 1.35 };
        }
        if (s.hookAim) {
          phase(s, 'drawHook'); s.sel = weaponGroup(hook); s.dir = 0; s.fireHeld = true;
        } else {
          // 残车无法追上倒退的公爵。主控喷火或缺水停火时，用尚在的撞锤接近；
          // 已经锁定的鱼叉仍走完整预告，接触后的停火撤步也照常执行。
          phase(s, 'castHook'); s.dir = closeWreck || gap > 380 ? fwd : gap < 140 ? -fwd : 0;
        }
      }
    } else if (tactic === 'hook') {
      // 只对真实连接作反应。脱钩后先让开一个身位，鱼叉被拆后仍按原性格接敌。
      if (s.tether) { phase(s, 'reelIn'); s.dir = fwd; s.releaseAt = now + 1.25; }
      else if (now < s.releaseAt) { phase(s, 'unhook'); s.dir = -fwd; }
      else if (s.groups.some(id => groupHas(s, id, 'harpoon'))) {
        phase(s, 'castHook');
        s.dir = gap > 380 ? fwd : gap < 140 ? -fwd : 0;
      } else if (B.contact && s.speed > 0 && (canMelee(s) || s.weapons.some(isHeatJet)) && now - (s.lastMainFireAt || 0) > 1.5) {
        // 长底盘可能先挡住车身，令撞锤够不着、喷口也压不低。短撤后靠真实相对速度重新撞击。
        phase(s, 'unhook'); s.dir = -fwd; s.releaseAt = now + 1.8;
      } else if (!s.groups.length && canMelee(s)) s.dir = fwd;   // 只剩撞击件时不再退守炮战距离。
    } else if (tactic === 'duelist') {
      const melee = s.pistons.length > 0;
      // 有近战臂的双足起跳切入，远程型用反跳拉开距离。失去蹬缸后仍可正常行走。
      if (s.airDuration || s.jumpCharge || (gap < 420 && canJump(s))) {
        phase(s, 'leap'); s.jumpHeld = true; s.crouchHeld = false;
        s.dir = melee || gap > 300 ? fwd : -fwd;
      } else if (now >= (s.evadeUntil || 0)) {
        // 四足横移只有方向，没有蹲跳姿势。规避时间结束后才能交回普通走位。
        phase(s, 'footwork'); s.dir = melee || gap > 365 ? fwd : gap < 200 ? -fwd : 0;
      }
    } else if (tactic === 'guard') {
      const close = gap < 150;
      phase(s, close ? 'withdraw' : 'brace');
      s.dir = close ? -fwd : gap > 470 ? fwd : 0;
      s.crouchHeld = !s.dir;
    } else if (tactic === 'pursuit') {
      const jet = s.weapons.find(w => !w.blocked && isHeatJet(w));
      if (!jet) return;
      // 过热时先退出喷射范围，留一段回冲距离。持续倒车会把双方拉出射程，缺水时甚至退到终场。
      if (s.hold) { phase(s, 'ventBack'); s.dir = gap < alertRange(s, jet) * 2 ? -fwd : 0; }
      else if (inGunRange(s, jet, aiAimPoint(s, o))) {
        phase(s, 'jetClose'); s.sel = weaponGroup(jet); s.dir = gap > 80 ? fwd : 0;
      } else { phase(s, 'pursue'); s.dir = fwd; }
    } else if (tactic === 'widow') {
      const lob = s.weapons.find(w => !w.blocked && w.m.indirect);
      if (!lob) return;
      const wait = s.timers[lob.key] || 0, reload = wait > 1.05;
      phase(s, reload ? 'relocate' : 'bombard');
      s.sel = weaponGroup(lob);
      // 每次出膛只选一次挪位方向。离得远就迫近，贴身先拉开，正常距离前后交替。
      // 余下一段装填时停稳，给玩家追瞄车顶的机会。
      if (reload && s.lastLob !== s.events.fire) {
        s.lastLob = s.events.fire;
        s.lobDir = gap > 365 ? fwd : gap < 245 ? -fwd : s.lastLob % 2 ? fwd : -fwd;
      }
      const move = reload && (s.lobDir === fwd ? gap > 210 : gap < 480);
      s.dir = gap < 125 ? -fwd : gap > 540 ? fwd : move ? s.lobDir : 0;
      // 隔一发尝试拆火力，沿用普通炮手的散布和射界，不穿透顶甲选中藏在下面的炮座。
      if (s.events.fire % 2 && wait <= 0.7 && s.lobAim !== s.events.fire) {
        s.lobAim = s.events.fire;
        const pick = priorityTarget(s, o, 'sniper', lob);
        if (pick.target) { s.target = pick.target; s.retarget = 1.5; }
      }
    } else if (tactic === 'siege') {
      const lob = s.weapons.find(w => !w.blocked && w.m.indirect);
      if (!lob) return;
      const reload = (s.timers[lob.key] || 0) > 0.6;
      phase(s, reload ? 'relocate' : 'bombard');
      s.sel = weaponGroup(lob);
      s.dir = gap < 130 ? -fwd : gap > 480 ? fwd : reload && gap < 340 ? -fwd : 0;
    } else if (tactic === 'broadside') {
      // 码头齐射每轮先找射角，收炮的最后 1.1 秒锁定两个炮组的落点，再集中射击 2 秒。
      // 当轮错过瞄准就等下一轮。炮管、装填、散布与受损都沿用正常规则，不能免费补射。
      const beat = now % 4.8;
      if (beat < 1.7 || s.hold || !s.groups.length || availablePower(s) <= 0) s.volleyAim = null;
      else if (!s.volleyAim && beat < 2.8 && s.target) {
        s.co.retarget = 0;
        s.volleyAim = { main: aiAimPoint(s, o), co: copilotAim(s, o, 0), fireAt: now + 1.1 };
      }
      const rest = !s.volleyAim || now < s.volleyAim.fireAt;
      phase(s, rest ? 'regroup' : 'volley');
      s.dir = gap > 510 ? fwd : rest && gap < 380 ? -fwd : 0;
      s.fireHeld = !!s.target && !rest;
    } else if (tactic === 'bastion') {
      // 圣堂平时只在装填前段调整距离，其余时间让双方都能架稳炮。
      const gun = s.weapons[0], left = gun && s.timers[gun.key] || 0;
      s.fireHeld = false;
      // 被顶到场边且炮口压不低时，先用履带把对方推开，再倒车拉出射距。两段都走正常驾驶，
      // 不给额外推力。每次装填最多尝试一次，顶不动也按时收手，不打断已锁定的射击。
      if (gun && !gun.blocked && !s.heavyAim && !s.hold && B.bounds && gap < 215 && canDrive(s)) {
        const room = facesRight(s) ? span(s)[0] - B.bounds.left : B.bounds.right - span(s)[1];
        if (gap < 3 * C && room < 3 * C && s.pressShot !== s.events.fire && s.target) {
          const pt = aiAimPoint(s, o);
          if (pt && aimAngle(s, gun, ...pt).over === 'low') {
            s.pressUntil = now + 4.5;
            s.pressShot = s.events.fire;
          }
        }
        if (now < s.pressUntil && (room >= 215 || gap >= 3 * C)) s.pressUntil = now;
        if (s.pressUntil && now < s.pressUntil + 1.8) {
          phase(s, 'reload');
          s.dir = now < s.pressUntil ? fwd : -fwd;
          return;
        }
      }
      // 失去行动能力、过热或对手离开时结束本次动作，恢复后不续推同一发。
      s.pressUntil = 0;
      if (!gun || gun.blocked || s.hold || availablePower(s) <= 0 || now < 1.45 || left > 0.4) {
        phase(s, 'reload');
        s.heavyAim = null;
        s.dir = left < 1.5 ? 0 : gap > 490 ? fwd : gap < 215 ? -fwd : 0;
        return;
      }
      s.dir = 0;
      s.sel = weaponGroup(gun);
      if (!s.heavyAim && s.target) {
        const point = aiAimPoint(s, o);
        if (B.ter?.points && lineBlock(s, o, gun, point, aimAngle(s, gun, ...point).a)) return;
        s.heavyAim = { point, fireAt: now + 1.55, hp: gun.cell.hp };
        phase(s, 'windup');
      }
      // 瞄准期间累计炮身实扣。一次小炮直击或一串机枪能多抢近一秒，但不能让重炮一直哑火。
      const lock = s.heavyAim;
      if (lock && !lock.struck && lock.hp - gun.cell.hp >= 21) {
        lock.struck = now;
        lock.fireAt += 0.98;
        phase(s, 'stagger');
      }
      s.fireHeld = !!lock;
    } else if (tactic === 'salvo' || tactic === 'engine') {
      // 统一正面弹道后，差分机的后炮有整排前甲遮护。三炮仍各隔 1.6 秒，
      // 打完一轮留三拍换位和反击。开场只留最后一拍，不让玩家空等整轮。
      const relay = tactic === 'engine', beat = s.relayOrder ? (now + 8) % 9.6 : now % (relay ? 6.4 : 4.8);
      const rest = s.hold || beat > (relay ? 4.8 : 3.2);
      if (relay && s.groups.length) {
        const step = Math.min(2, Math.floor(beat / 1.6));
        s.sel = s.groups[step % s.groups.length];
        if (s.relayOrder) s.relayGun = s.relayOrder[step];
        else {
          // 工作台换成其它武装时，仍按可用炮组或同组炮位轮转。
          const guns = s.weapons.filter(w => !w.blocked && weaponGroup(w) === s.sel);
          s.relayGun = s.groups.length === 1 && guns.length ? guns[step % guns.length].key : null;
        }
      }
      phase(s, rest ? 'regroup' : 'volley');
      s.dir = gap > 510 ? fwd : rest && gap < 380 ? -fwd : 0;
      s.fireHeld = !!s.target && !rest;
      // 零号样车只靠重炮，未停稳时留给对手靠近的机会。
      const heavyGroup = s.groups.find(id => groupHas(s, id, 'cannon_heavy'));
      if (s.style === 'hesitant' && heavyGroup) {
        s.sel = heavyGroup;
        s.fireHeld = s.fireHeld && Math.abs(s.vx) < 20;
      }
    }
  }

  // AI 进攻欲望过渡：按智力等级与性格决定开场试探时长，一旦交火或过窗即逐步提速施压。
  function updateAiTempo(s, dt) {
    const style = normalizeAiStyle(s.style);
    if (B.opening || style === 'rookie') { s.aiWindupScale = 1; return; }
    const smartBonus = ['sniper', 'assassin', 'disruptor'].includes(style) ? 0.18
      : style === 'rush' ? 0.1 : style === 'clumsy' ? -0.22 : 0;
    const intel = clamp((s.aim ?? 0.6) + smartBonus + (B.opts.boss ? 0.12 : 0), 0.2, 1);
    if (s.aiWarmT == null) s.aiWarmT = clamp(2.8 - intel * 1.6, 1.0, 2.8);
    if (!s.aiEngaged && (B.t >= s.aiWarmT || s.taken > 1 || s.dealt > 1 || B.contact || s.events.fire > 0)) s.aiEngaged = true;
    if (s.aiEngaged) {
      s.aiEngageT = Math.min(8, (s.aiEngageT || 0) + dt);
      const ramp = s.aiEngageT / 6;
      s.aiWindupScale = clamp(1.0 - ramp * (0.06 + intel * 0.16), 0.78, 1);
    } else {
      s.aiWindupScale = 1.18 + (1 - intel) * 0.42;
    }
  }

  function ai(s, o, dt) {
    if (s.dead) return;
    // 推进战的场景机关先于车辆行动。若该步已经失去最后一辆目标车，不再尝试沿上帧的模块坐标瞄准。
    if (!o) { s.dir = 0; s.fireHeld = false; s.target = null; return; }
    // 隔离回放可接管双方的操作意图，转炮、装填、热量和实弹仍逐帧走正式规则。
    if (!SA.RELEASE && B.replayDriver) return B.replayDriver(s, o, dt);
    updateAiTempo(s, dt);
    const profile = s.aiProfile || {};
    const heatHigh = Number.isFinite(profile.heatHoldHigh) ? profile.heatHoldHigh / 100 : T.AI_HEAT_HIGH;
    const heatLow = Number.isFinite(profile.heatHoldLow) ? profile.heatHoldLow / 100 : T.AI_HEAT_LOW;
    if (s.heat / s.heatMax > heatHigh) s.hold = true;
    if (s.hold && s.thermalIdleInput && heatLow >= 0 && heatHigh > heatLow && B.t >= (s.heatResumeAt || 0)) {
      s.heatResumeAt = B.t + 1;
      s.heatResumeLow = heatLow;
      // 只试算，不扣真实水量或发射热。锅炉不停产热时，原恢复线可能低于水冷平衡点。
      const warming = ratio => SA.Phys.thermalStep(ratio * s.heatMax, s.water, dt, s.thermalIdleInput).heat > ratio * s.heatMax;
      if (warming(heatLow) && !warming(heatHigh - 0.01)) {
        let lo = heatLow, hi = heatHigh;
        for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (warming(mid)) lo = mid; else hi = mid; }
        // 为渐近平衡留下约 1℃ 的恢复余量；平衡已接近停火线时继续安全保持，避免抖动开火。
        s.heatResumeLow = Math.min(heatHigh - 0.01, hi + 0.01);
      }
      const defaultHeat = !Number.isFinite(profile.heatHoldLow) && !Number.isFinite(profile.heatHoldHigh);
      // 喷射车挨近后才有威力。水冷还在时降到温控区间中点就回冲，给接近目标的路程留出散热时间。
      if (defaultHeat && s.water > 0 && s.tactic === 'pursuit') s.heatResumeLow = Math.max(s.heatResumeLow, (heatLow + heatHigh) / 2);
      // 缺水后自然散热很慢，等到常规恢复线可能耗掉半场。默认 AI 以停火线附近约五秒的降温量为一次间隔。
      // 保留至少 1℃ 的回差。停炉、停火仍会升温或已有专用温控设置时沿用原判定。
      if (defaultHeat && !s.water && s.thermalIdleInput.shaftKw > 0) {
        const edge = (heatHigh - 0.01) * s.heatMax;
        const drop = edge - SA.Phys.thermalStep(edge, 0, dt, s.thermalIdleInput).heat;
        if (drop > 0) s.heatResumeLow = Math.max(s.heatResumeLow, heatHigh - Math.max(0.01, 5 * drop / dt / s.heatMax));
      }
    }
    if (s.heat / s.heatMax < (s.hold ? s.heatResumeLow ?? heatLow : heatLow)) { s.hold = false; s.heatResumeAt = 0; }
    s.retarget -= dt;
    // 主控武器损毁或喷射目标拉出射程时立即重新分配，不能继续占用单驾驶员的火力位。
    const current = s.weapons.find(w => weaponGroup(w) === s.sel && !w.blocked && alive(w.cell));
    if (!current || isHeatJet(current) && !groupInRange(s, aiAimPoint(s, o))) s.retarget = 0;
    // 鱼叉发射后立即让出单驾驶员的主控位；连接期间不等待鱼叉装填再换炮。
    if (groupHas(s, s.sel, 'harpoon') && (s.tether || !s.weapons.some(w => weaponGroup(w) === s.sel && w.cell.id === 'harpoon' && !w.blocked && alive(w.cell) && !(s.timers[w.key] > 0)))) s.retarget = 0;
    if (current?.m.quenchTime && s.timers[current.key] > 0 && s.groups.length > 1) s.retarget = 0;
    const style = normalizeAiStyle(s.style);
    if (s.chassisId === 'biped') { s.crouchHeld = false; s.jumpHeld = false; }
    // 只剩布雷器时，按原炮组射程停车会整场无事可做。先贴近，再用半个装填周期倒车引对手追入雷区。
    // 这里仅给电脑下驾驶指令。开闸、实际倒车速度、投放与冷却仍由车上机关逐件判断。
    if (!s.weapons.some(w => !w.blocked) && !canMelee(s) && canLayMines(s)) {
      const fwd = facesRight(s) ? 1 : -1, gap = fwd * (frontEdge(o) - frontEdge(s));
      const back = s.gear.some(({ cell, m }) => m.mineDamage &&
        (B.t - cell.dropAt < m.mineCooldown / 2 || (gap < 2 * C && !(cell.nextMine > B.t))));
      s.dir = back ? -fwd : fwd;
      s.fireHeld = false;
      if (B.aiStats) B.aiStats[isP(s) ? 'p' : 'e'][back ? 'retreat' : 'advance'] += dt;
      return;
    }
    const tAlive = s.target && alive(o.v[s.target.layer]?.[s.target.r]?.[s.target.c]);
    if (!tAlive || s.retarget <= 0) {
      const precise = ['sniper', 'assassin', 'disruptor'].includes(style);
      let usable = s.weapons.filter(w => !w.blocked && alive(w.cell) && (w.cell.id !== 'harpoon' || (!s.tether && !(s.timers[w.key] > 0))));
      if (B.mobSystem) {
        // 自动尾炮仍可作独立防卫，正面交锋时不能把驾驶席交给射线朝后的同名机枪。
        const facing = usable.filter(w => weaponDirection(s, w) * (o.pivX - s.pivX) > 0);
        const main = facing.filter(w => !SA.V.autoDefendOf(w.cell));
        usable = main.length ? main : facing;
      }
      const jets = usable.filter(isHeatJet).map(w => ({ w, target: priorityTarget(s, o, style, w) })).filter(q => q.target.score > 0);
      // 水炮只抢可浇到的活炉，装填或目标被甲护住时让其他炮继续射击。
      const pump = usable.find(w => w.m.quenchTime && (usable.length === 1 || !(s.timers[w.key] > 0)));
      const water = pump && priorityTarget(s, o, 'disruptor', pump);
      const available = usable.filter(w => !w.m.quenchTime && (!isHeatJet(w) || jets.some(q => q.w === w)));
      const ranked = precise ? available.filter(w => w.cell.id !== 'harpoon').sort((a, b) => (b.m.dmg || 0) / Math.max(0.4, b.m.reload || 1) - (a.m.dmg || 0) / Math.max(0.4, a.m.reload || 1)) : [];
      let best = ranked[0], choice = precise ? priorityTarget(s, o, style, best) : null;
      // 首选炮没有有效射线时，再试其他已存活武器；始终以实际选中的炮评估目标。
      for (const w of ranked.slice(1)) {
        if (choice.score > 0) break;
        const alt = priorityTarget(s, o, style, w);
        if (alt.score > 0) { best = w; choice = alt; }
      }
      s.target = precise ? choice.target : pickTarget(o, style === 'clumsy');
      if (water?.score || (water?.target && !available.length)) { best = pump; s.target = water.target; }
      // 控制武器不按低伤害 DPS 排到最后：只在正常重选时寻找真实可达的收绳机会。
      // priorityTarget 同时检查射界、地形和实际命中模块，装填中或已有绳索不抢主炮。
      // 弹道能命中但中心距超过绳索长度时不能控制目标，不为无效连接占主控位。
      for (const w of available.filter(w => w.cell.id === 'harpoon' && Math.abs(tetherDelta(s, o)) <= T.TETHER_MAX_DISTANCE)) {
        const hook = priorityTarget(s, o, style, w);
        if (hook.score > 0) { best = w; s.target = hook.target; break; }
      }
      if (B.aiStats && s.target) {
        const id = o.v[s.target.layer][s.target.r][s.target.c].id, m = M[id];
        const kind = m.dmg ? 'weapon' : SA.isCockpit(id) ? 'cockpit' : m.supply ? 'boiler' : 'other';
        const targets = B.aiStats[isP(s) ? 'p' : 'e'].targets;
        targets[kind] = (targets[kind] || 0) + 1;
      }
      const e = (1 - s.aim) * T.AI_ERROR_SCALE + T.AI_ERROR_BIAS;
      s.err = { x: gauss() * e, y: gauss() * e * T.AI_ERROR_Y_SCALE };
      s.retarget = (['sniper', 'assassin', 'disruptor'].includes(style) ? 1.3 : rnd(T.AI_RETARGET_MIN, T.AI_RETARGET_MAX)) * (Number.isFinite(profile.retargetFactor) ? profile.retargetFactor : 1);
      // 选武器组：直射打得到就直射，否则换高抛
      const groups = s.groups.filter(id => !available.some(w => weaponGroup(w) === id && w.cell.id === 'harpoon') && available.some(w => weaponGroup(w) === id));
      // 喷射器只在真实可达近点接管；远处优先其他武器，只剩喷射器则保持选中并迫近。
      if (!best && jets.length) { best = jets[0].w; s.target = jets[0].target.target; }
      s.sel = best && weaponGroup(best) || groups[Math.floor(random() * groups.length)] || (usable.find(isHeatJet) && weaponGroup(usable.find(isHeatJet))) || (pump && weaponGroup(pump)) || null;
      // 高抛兜底必须确实有可用炮；被遮挡的高抛组不能把正常机枪主控位改成 undefined。
      if (!B.ter?.points && !groupHas(s, s.sel, 'harpoon') && !groupHas(s, s.sel, 'water_cannon') && s.target && s.target.layer === 'body' && available.some(w => w.m.indirect)) {
        const w = s.weapons.find(x => !x.blocked && !x.m.indirect && (x.cell.id === 'cannon' || x.cell.id === 'cannon_m' || x.cell.id === 'cannon_s' || x.cell.id === 'cannon_heavy'));
        const pt = aiAimPoint(s, o);
        const pr = w && predict(s, o, w, aimAngle(s, w, pt[0], pt[1]).a);
        if (!pr || !pr.hit || pr.hit.c !== s.target.c || pr.hit.r !== s.target.r) s.sel = weaponGroup(available.find(w => w.m.indirect));
      }
    }
    if (style === 'rookie') {
      // 教学新手的时序和远近驾驶权重来自配置；随机调用顺序保持不变，确保回放可复现。
      if (!s.rookie) s.rookie = { fireT: rnd(...T.AI_ROOKIE_FIRE_START), firing: false, driveT: rnd(...T.AI_ROOKIE_DRIVE_START) };
      const novice = s.rookie;
      novice.fireT -= dt;
      if (novice.fireT <= 0) {
        novice.firing = !novice.firing;
        novice.fireT = novice.firing ? rnd(...T.AI_ROOKIE_FIRE_ON) : rnd(...T.AI_ROOKIE_FIRE_OFF);
      }
      s.fireHeld = !!s.target && novice.firing;
      novice.driveT -= dt;
      if (novice.driveT <= 0) {
        // 远处会慌忙追近；贴近后乱踩油门和倒车，避免退远后把教学战拖到锅炉烧干。
        const fwd = facesRight(s) ? 1 : -1;
        const gap = fwd * (frontEdge(o) - frontEdge(s));
        const choices = (gap > T.AI_ROOKIE_FAR_GAP ? T.AI_ROOKIE_FAR_DIRS : T.AI_ROOKIE_NEAR_DIRS).map(dir => dir === 0 ? 0 : dir * fwd);
        s.dir = choices[Math.floor(random() * choices.length)];
        novice.driveT = s.dir === -fwd ? rnd(...T.AI_ROOKIE_DRIVE_BACK) : rnd(...T.AI_ROOKIE_DRIVE_OTHER);
      }
      if (usesCoverAI()) passCover(s, o);
      if (B.aiStats) {
        const st = B.aiStats[isP(s) ? 'p' : 'e'], fwd = facesRight(s) ? 1 : -1;
        if (s.fireHeld) st.fireIntent += dt;
        if (s.dir === fwd) st.advance += dt;
        if (s.dir === -fwd) st.retreat += dt;
      }
      return;
    }
    s.fireHeld = !!s.target;
    // 移动：按性格来。默认 = 有撞击武器就周期性冲撞，否则在交战距离内游走；
    // rush 冲锋：几乎一直在冲，退也只退一小段助跑；kite 放风筝：保持远距离，很少冲撞；turtle 龟缩：守在出发点附近
    const rushMelee = style === 'rush' && canMelee(s);
    const pureMeleeRush = rushMelee && s.weapons.length === 0;
    // 混合武装在火力段失去最后一门炮时，立即改用近战短撤步节奏。
    if (pureMeleeRush && !s.charge) s.moveT = Math.min(s.moveT, T.AI_CONTACT_MOVE_TIME);
    s.moveT -= dt;
    if (s.moveT <= 0) {
      const sty = style;
      // 未接触前持续冲锋；纯近战可继续顶推，混合武装接触后必定转入火力段。
      s.charge = canMelee(s) && sty !== 'turtle' && (sty === 'rush' ? !s.charge || !B.contact || (pureMeleeRush && random() < T.AI_CHARGE_RUSH_CHANCE) : !s.charge && random() < (sty === 'kite' ? T.AI_CHARGE_KITE_CHANCE : T.AI_CHARGE_DEFAULT_CHANCE));
      const [lo, hi] = sty === 'kite' ? T.AI_MOVE_RANGE_KITE : sty === 'rush' ? T.AI_MOVE_RANGE_RUSH : T.AI_MOVE_RANGE_DEFAULT;
      const fwd = facesRight(s) ? 1 : -1, gap = fwd * (frontEdge(o) - frontEdge(s));   // 两车车头之间的距离
      s.goalX = sty === 'turtle' ? s.homeX + rnd(-T.AI_TURTLE_OFFSET, T.AI_TURTLE_OFFSET) : s.x + fwd * (gap - rnd(lo, hi));
      s.moveT = s.charge ? rnd(T.AI_CHARGE_TIME[0], T.AI_CHARGE_TIME[1]) : pureMeleeRush ? T.AI_CONTACT_MOVE_TIME : rnd(T.AI_MOVE_TIME[0], T.AI_MOVE_TIME[1]) * (s.speed * s.statMultipliers.speed > T.AI_FAST_SPEED ? T.AI_FAST_MOVE_FACTOR : 1);
    }
    const selected = s.weapons.find(w => weaponGroup(w) === s.sel && !w.blocked);
    // 高抛炮只对超出有效射界或炮口后方的目标后退；前方近点可竖直高抛。
    // 远到弹道不可达或压不低时前进；进入射界后仍按原性格移动。
    const aimPt = selected && selected.m.indirect ? aiAimPoint(s, o) : null;
    const lob = aimPt ? aimAngle(s, selected, aimPt[0], aimPt[1]) : null;
    const fwd = facesRight(s) ? 1 : -1;
    const gapNow = selected && selected.m.range ? Math.abs(frontEdge(o) - frontEdge(s)) : 0;
    // 冲锋阶段优先接敌；纯近战火力段改成定向短撤步，混合武装沿用原站位开火。
    if (rushMelee && (s.charge || pureMeleeRush)) { s.dir = s.charge ? fwd : -fwd; if (s.charge && B.contact && Math.abs(s.vx) < T.AI_CONTACT_SPEED) s.moveT = Math.min(s.moveT, T.AI_CONTACT_MOVE_TIME); }
    else if (lob && (lob.behind || lob.over === 'high')) s.dir = -fwd;
    else if (lob && (!lob.reach || lob.over === 'low')) s.dir = fwd;
    else if (selected && selected.m.range && gapNow > alertRange(s, selected) * T.AI_RANGE_MARGIN) s.dir = fwd;
    else if (s.charge) { s.dir = facesRight(s) ? 1 : -1; if (B.contact && Math.abs(s.vx) < T.AI_CONTACT_SPEED) s.moveT = Math.min(s.moveT, T.AI_CONTACT_MOVE_TIME); }
    else s.dir = Math.abs(s.goalX - s.x) > T.AI_GOAL_EPSILON ? Math.sign(s.goalX - s.x) : 0;
    const gap = Math.abs(frontEdge(o) - frontEdge(s));
    const main = selected || s.weapons.find(w => !w.blocked);
    const range = main && alertRange(s, main);
    const usefulRange = clamp((range || 650) * 0.65, 180, 650);
    if (style === 'rush') {
      // 近战被拆掉后也持续贴近炮战；接触时有近战则顶压。
      if (pureMeleeRush && !s.charge) s.dir = -fwd;
      else if (canMelee(s) && s.charge) s.dir = fwd;
      else if (!canMelee(s) && gap > 190) s.dir = fwd;
      else if (gap < 90 && !canMelee(s)) s.dir = -fwd;
    } else if (style === 'kite') {
      // 距离由当前可用主武器决定，射界失效时优先回到可射位置。
      if (lob && (!lob.reach || lob.over === 'low')) s.dir = fwd;
      else if (gap > usefulRange + 70) s.dir = fwd;
      else if (gap < usefulRange - 70 && ((!isP(s) && canTurnAI(s) && gap < 180) || (Math.abs(s.x - s.homeX) < 320 &&
        (!B.bounds || (s.x > B.bounds.left + 70 && s.x + VW < B.bounds.right - 70))))) s.dir = -fwd;
      else s.dir = 0;
    } else if (style === 'turtle') {
      // 超过驻守范围就回位。近身或已在前进时，预测射线不会改变这一帧的行驶方向。
      if (Math.abs(s.x - s.homeX) > 110) s.dir = Math.sign(s.homeX - s.x);
      else if (main && gap > 100 && s.dir !== fwd) {
        // 只有选中的高抛炮才在前面算过射角，此时它也正是当前主炮。
        const pt = aimPt || aiAimPoint(s, o);
        const a = lob || (pt && aimAngle(s, main, pt[0], pt[1]));
        if (!a?.reach || a.over || !predict(s, o, main, a.a).hit) s.dir = fwd;
      }
    } else if (style === 'sniper' || style === 'assassin') {
      // 稳车使散布收紧，但两秒内仍必须寻找并抓住开火窗口。
      if (gap > usefulRange) s.dir = fwd;
      else if (Math.abs(s.vx) > 45) s.dir = -Math.sign(s.vx);
      else s.dir = 0;
      s.aimWait = (s.aimWait || 0) + dt;
      s.fireHeld = !!s.target && (Math.abs(s.vx) < 65 || s.aimWait > 2);
      if (s.lastMainFireAt != null && s.lastMainFireAt !== s.aimLastFire) { s.aimWait = 0; s.aimLastFire = s.lastMainFireAt; }
    } else if (style === 'disruptor') {
      if (gap > usefulRange * 0.85) s.dir = fwd;
      else if (gap < 170) s.dir = -fwd;
      else s.dir = 0;
    } else if (style === 'evade') {
      // 决定后在当前动作完成前不重复推演，密集齐射也不会每帧重新选向。
      const dodge = B.t >= (s.evadeUntil || 0) && (s.evadeReact || 0) <= 0 ? evadeAction(s, o) : null;
      if (dodge !== null) {
        s.evadeReact = EVADE_REACTION;
        s.evadeDir = typeof dodge === 'object' ? dodge.dir : dodge;
        s.evadePose = typeof dodge === 'object' ? dodge : null;
      }
      if (s.evadeReact > 0) {
        // 反应期间保持原来的行驶方向，避免短暂收油把速度刹光。期满后才执行规避动作。
        if (s.vx && !s.dir) s.dir = Math.sign(s.vx);
        s.evadeReact -= dt;
        if (s.evadeReact <= 0) s.evadeUntil = B.t + 0.8;
      }
      if (B.t < (s.evadeUntil || 0)) { s.dir = s.evadeDir; if (s.evadePose) { s.crouchHeld = !!s.evadePose.crouch; s.jumpHeld = !!s.evadePose.jump; } }
    } else if (style === 'counter') {
      // 未观察到发射时照常交战；观察到后利用短暂空当进攻，不读取对方装填表。
      const elapsed = B.t - (o.lastMainFireAt ?? -Infinity);
      const opening = clamp((o.lastMainReload || 1) * 0.8, 0.6, 2.2);
      if (elapsed >= 0 && elapsed <= 0.25 && opening > 0.8) s.fireHeld = false;
      else if (elapsed > 0.25 && elapsed < opening) { s.dir = fwd; s.fireHeld = !!s.target; }
      else if (gap < usefulRange * 0.75) s.dir = -fwd;
    } else if (style === 'burst') {
      const state = s.burst || (s.burst = { phase: 'ready', until: B.t + 1.5 });
      const armed = s.weapons.filter(w => !w.blocked && weaponGroup(w) === s.sel);
      const rapid = armed.some(w => w.m.reload < 1.2);
      if (state.phase === 'ready' && (armed.length && armed.every(w => (s.timers[w.key] || 0) <= 0) || B.t >= state.until)) { state.phase = 'burst'; state.started = B.t; state.until = B.t + (rapid ? 3.4 : 2.3); }
      if (state.phase === 'burst' && (B.t >= state.until || s.heat / s.heatMax > 0.97 && B.t - state.started > 0.8)) {
        state.phase = 'cool'; state.until = B.t + (rapid ? s.heat / s.heatMax > 0.8 ? 0.65 : 0.2 : 0.55);
      }
      if (state.phase === 'cool' && (B.t >= state.until || rapid && s.heat / s.heatMax < 0.65 && armed.every(w => (s.timers[w.key] || 0) <= 0) && B.t - (s.lastMainFireAt ?? -Infinity) > 0.2)) { state.phase = 'ready'; state.until = B.t + 1.5; }
      s.fireHeld = !!s.target && state.phase === 'burst';
      if (state.phase === 'cool') s.dir = gap < 220 ? -fwd : 0;
    } else if (style === 'veteran') {
      // 与超时判定使用同一伤害/耐久比例；临近超时或落后时主动缩短距离。
      const mine = timeScore(s, o), theirs = timeScore(o, s);
      const urgent = mine < theirs + 0.025 || (!B.championship && K.BATTLE_TIME - B.t < 18);
      if (urgent || hpFrac(o) < 0.2) s.dir = gap > 130 ? fwd : 0;
      else if (gap < usefulRange * 0.8) s.dir = -fwd;
      else if (gap > usefulRange) s.dir = fwd;
      else s.dir = 0;
    } else if (style === 'clumsy') {
      // 武器手生会在装好后错过一小段窗口，随后照正常炮管、弹道和热量规则开火。
      if (!s.clumsy) s.clumsy = { firing: false, until: B.t + 0.9 };
      if (B.t >= s.clumsy.until) {
        s.clumsy.firing = !s.clumsy.firing;
        s.clumsy.until = B.t + (s.clumsy.firing ? 1.1 : 0.8);
      }
      s.fireHeld = !!s.target && s.clumsy.firing;
    } else if (style === 'misjudge') {
      // 驾驶者交替误认为应该贴脸或远退；短暂修正时仍会向有效射程回归。
      if (!s.misjudge) s.misjudge = { phase: 0, until: B.t + 3.8 };
      if (B.t >= s.misjudge.until) { s.misjudge.phase = (s.misjudge.phase + 1) % 3; s.misjudge.until = B.t + (s.misjudge.phase === 2 ? 0.9 : 3.8); }
      const desired = s.misjudge.phase === 0 ? (main?.m.indirect ? 35 : 95) : s.misjudge.phase === 1 ? Math.min(1000, (range || 650) * 1.15) : usefulRange;
      s.dir = gap > desired + 50 ? fwd : gap < desired - 50 ? -fwd : 0;
      // 错误的距离信念同时影响开火时机；短暂纠正期仍可照常交战。
      s.fireHeld = !!s.target && (s.misjudge.phase === 2 || Math.abs(gap - desired) < 130);
    } else if (style === 'hesitant') {
      // 观察与行动分段，观察期结束必定恢复交战，避免永久停火。
      if (!s.hesitant) s.hesitant = { acting: false, until: B.t + 1.3 };
      if (B.t >= s.hesitant.until) {
        s.hesitant.acting = !s.hesitant.acting;
        s.hesitant.until = B.t + (s.hesitant.acting ? 2.4 : 1.3);
      }
      if (!s.hesitant.acting) { s.dir = 0; s.fireHeld = false; }
    }
    // 硬射程外先接敌，进入有效距离后按原性格开火。贴身时保留退让和换射位的方向。
    if (selected?.m.range && !groupInRange(s, aiAimPoint(s, o))) {
      if (gap > 0 && !lob?.behind) s.dir = fwd;
      s.fireHeld = false;
    }
    if (s.chassisId === 'biped') {
      if (style === 'turtle' && !s.dir) s.crouchHeld = true;
      if (style === 'rush' && gap > 100 && gap < 350 && s.dir === fwd && canJump(s)) s.jumpHeld = true;
    }
    if (s.tactic) bossAction(s, o, gap, fwd);
    if (usesCoverAI()) passCover(s, o);
    // 守将不能在洞顶后的无效射位无限重复架炮。先让底盘实际接敌，再由机关驾驶检查水深和承重。
    if (B.gauntlet && s.side === 'e' && !s.coverMove?.rock) {
      if (s.lastPressure !== s.dealt) { s.lastPressure = s.dealt; s.approachAt = B.t + 4; }
      if (B.t >= s.approachAt && gap > 250 && !s.heavyAim && !s.volleyAim) s.dir = fwd;
    }
    // 撞锤刚被拆掉但仍有动力时，退开一点再用车头冲最后一次。只能靠真实速度造成伤害。
    if (!B.trial && s.startedMelee && !canMelee(s) && !s.weapons.length && !canLayMines(s) && canDrive(s)) {
      s.lastChargeAt ??= B.t + (gap < 90 ? 0.8 : 0);
      s.dir = B.t < s.lastChargeAt ? -fwd : fwd;
    }
    if (B.aiStats) {
      const st = B.aiStats[isP(s) ? 'p' : 'e'];
      if (s.fireHeld) st.fireIntent += dt;
      if (s.dir === fwd) st.advance += dt;
      if (s.dir === -fwd) st.retreat += dt;
      if (style === 'evade' && B.t < (s.evadeUntil || 0)) st.evade += dt;
      if (style === 'counter' && B.t - (o.lastMainFireAt ?? -Infinity) < 2.2) st.counter += dt;
      if (style === 'burst' && s.burst?.phase === 'burst') st.burst += dt;
      if (style === 'veteran' && (timeScore(s, o) < timeScore(o, s) || (!B.championship && K.BATTLE_TIME - B.t < 18))) st.chase += dt;
    }
  }

  // 水量减少会减轻车重，暂熄的锅炉也会复燃。按冷却水耗尽时的最低重量判断还能否恢复行驶。
  const canResumeDrive = s => s.speed > 0 && (s.cold.length > 0 || canDrive(s, 0));
  // 布雷机构需要锅炉供汽并能倒车，不占用炮组。
  const canLayMines = s => s.gear.some(g => g.m.mineDamage) && (s.supply > 0 || s.cold.length > 0) && canResumeDrive(s);
  // 蓄汽尚能开炮或锅炉只是暂时熄火，都不能认定永久断供。
  function crippled(s) {
    if (availablePower(s) <= 0 && !s.cold.length) return SA.Config.text("battle_e35b14a75262");
    if (!s.weapons.some(w => !w.blocked) && !canLayMines(s)) return SA.Config.text("battle_3992a84f4604");
    return null;
  }
  // 远处瘫痪的撞击车无法主动接敌。对方也能冲撞时仍可能再次接触，不能在它撤步蓄力时举旗。
  function helpless(s) {
    if (!crippled(s)) return false;
    if (!canMelee(s)) return true;
    if (canResumeDrive(s) || B.p.tether || B.e.tether || B.p.vx - B.e.vx > T.RAM_SPEED_THRESHOLD) return false;
    const other = isP(s) ? B.e : B.p;
    if (canMelee(other) && canResumeDrive(other) && availablePower(s) > 0) return false;
    // 贴身的撞锤和双足踢击不需要底盘再次起步。
    return !(B.contact && (s.pistons.length || s.chassisId === 'biped') && (availablePower(s) > 0 || s.cold.length));
  }

  // 彻底失能保留短等待；还能作战时给反击机会。新版试驾只让举旗方停火。
  // 只有对手会投降（玩家没了武器还能等对手烧干）；无画面模拟里视为玩家接受投降
  // 剩余耐久比例（含已损毁的模块）
  const hpFrac = (s) => {
    let a = 0, m = 0;
    SA.V.each(s.v, (cell, r, c, layer) => {
      if (B.trial?.arenaShow && layer === 'side') return;
      a += Math.max(0, cell.hp); m += SA.V.maxHp(cell);
    });
    return a / Math.max(1, m);
  };
  // 双方按实伤瓜分输出分，不再各用对方的总耐久作分母。空局各半，车况仍取各自的剩余比例。
  const damageFrac = (s, other) => s.dealt + other.dealt > 0 ? s.dealt / (s.dealt + other.dealt) : 0.5;
  const timeScore = (s, other) => damageFrac(s, other) * T.SCORE_DAMAGE_WEIGHT + hpFrac(s) * T.SCORE_HP_WEIGHT;
  // 只在主动暂停时展开双方分项。与裁决、追击共用同一口径，不在逐帧判断里分配表格对象。
  function clockBreakdown() {
    const share = (s, other) => ({ damage: damageFrac(s, other), remaining: hpFrac(s) });
    return { p: share(B.p, B.e), e: share(B.e, B.p) };
  }
  // 比分牌与战报读取同一对原始分数。平手区按未舍入的分差判断，终场后不再重新估分。
  function clockScores() {
    return B.timeout || { p: timeScore(B.p, B.e), e: timeScore(B.e, B.p) };
  }
  // 计时鼓与裁决共用较早的截止时间。最后一发落地、双方失能后才开始算冲撞余时。
  function clockRemaining() {
    // 冠军赛没有总时限，也不以双方失能后的短倒数判分。撤退、举旗和实车损毁仍走原结算。
    if (B.gauntlet) return Math.max(0, (B.gauntlet.limit || 125) - (B.resultTime ?? B.t));
    if (B.championship) return Infinity;
    if (B.timeout) return 0;
    let left = K.BATTLE_TIME - (B.resultTime ?? B.t);
    if (B.drawT && !B.opening) {
      const hold = canDrive(B.p) || canDrive(B.e) ? 8 : T.DRAW_HOLD_TIME;
      left = Math.min(left, hold - B.drawT);
    }
    return Math.max(0, left);
  }
  function clockLead(scores = clockScores()) {
    const diff = scores.p - scores.e;
    return Math.abs(diff) < T.SCORE_TIE_EPSILON ? 'tie' : diff > 0 ? 'p' : 'e';
  }
  // 对手想不想投降：返回理由，否则 null。耐久阈值和比较倍数由 T.SURRENDER_* 统一控制。
  // Boss 有骨气：只有 ① 才投降
  function quitReason(e, p) {
    if (helpless(e)) return crippled(e);
    if (e.boss) return null;
    const fe = hpFrac(e);
    if (crippled(e) && fe < T.SURRENDER_CRIPPLED_HP) return SA.Config.text("battle_92c305567d28", `${crippled(e)}`);
    if (fe < T.SURRENDER_LOW_HP && hpFrac(p) >= fe * T.SURRENDER_HP_MULTIPLIER) return SA.Config.text("battle_c1e99faef1e7");
    return null;
  }

  // 鱼叉缆绳两端的实时世界坐标；目标模块中心随镜像、移动和坡地倾斜更新。
  // 查询不修改牵引状态、不消耗随机数，画面和检查脚本可在任意帧重复读取。
  function tetherState(s) {
    if (!B) return null;
    if (typeof s === 'string') s = s === 'e' ? B.e : B.p;
    s = s || B.p;
    const t = s.tether, o = t && t.target;
    if (!t || !o || s.dead || o.dead || t.time <= 0 || Math.abs(tetherDelta(s, o)) > T.TETHER_MAX_DISTANCE) return null;
    const target = o.v[t.layer] && o.v[t.layer][t.r] && o.v[t.layer][t.r][t.c];
    const w = s.weapons.find(item => item.cell === t.cell);
    if (!w || !alive(t.cell) || !alive(target)) return null;
    const from = muzzle(s, w), to = modCenter(o, t.layer, t.r, t.c);
    if (B.ter?.points && sweep(...from, ...to)) return null;
    return { cell: t.cell, from, to, remaining: t.time,
      target: { layer: t.layer, r: t.r, c: t.c } };
  }

  // 在残存模块的顶边中点中取最高处；敌车镜像和坡角都沿用真实战斗坐标。
  // 锚点同时保留模块位置，画面层可按造型补充像素偏移，不必改变规则状态。
  function surrenderAnchor(s) {
    let top = null;
    SA.V.each(s.v, (cell, r, c, layer) => {
      if (!alive(cell)) return;
      const f = SA.fp(cell), x0 = facesRight(s) ? cellX(s, c) : cellX(s, c + f.w - 1);
      const [x, y] = toWorld(s, x0 + f.w * C / 2, cellY(r, s));
      if (!top || y < top.y) top = { x, y, layer, r, c, id: cell.id };
    });
    // 全车被摧毁时仍能在残骸上举旗，避免没有存活模块导致败局白旗消失。
    return top || { x: s.x + VW / 2, y: groundAt(s.x + VW / 2) - 22 };
  }

  // 只读演出快照：驾驶员统一读 crewExpression，伸杆和升旗分别读两个进度。
  // 拒绝投降后返回 null，画面据此撤旗并恢复正常表情。
  function surrenderState() {
    if (!B) return null;
    const resultFlag = B.defeatFlag || B.victoryFlag;
    if (resultFlag && (B.defeatFlag || !['raising', 'asked', 'accepted'].includes(B.surrender))) {
      const elapsed = Math.max(0, B.t - resultFlag.at);
      return { phase: B.defeatFlag ? 'defeat' : 'victory', side: B.defeatFlag ? 'p' : 'e', elapsed,
        poleProgress: clamp(elapsed / SURRENDER_POLE_TIME, 0, 1),
        flagProgress: clamp((elapsed - SURRENDER_POLE_TIME) / (SURRENDER_DURATION - SURRENDER_POLE_TIME), 0, 1),
        crewExpression: 'sad', anchor: { ...resultFlag.anchor } };
    }
    if (!['raising', 'asked', 'accepted'].includes(B.surrender)) return null;
    const elapsed = B.surrenderElapsed;
    return { phase: B.surrender, side: 'e', name: B.e.name, why: B.surrenderWhy,
      duration: SURRENDER_DURATION, elapsed, poleProgress: clamp(elapsed / SURRENDER_POLE_TIME, 0, 1),
      flagProgress: clamp((elapsed - SURRENDER_POLE_TIME) / (SURRENDER_DURATION - SURRENDER_POLE_TIME), 0, 1),
      canConfirm: B.surrender === 'asked' || (B.trial?.arenaShow && B.surrender === 'raising'),
      crewExpression: 'sad', anchor: { ...(B.trial?.arenaShow ? surrenderAnchor(B.e) : B.surrenderAnchor) } };
  }

  // 新画面须在每个 rAF（包括 frozen 时）传入真实 dt；规则只推进演出，不消耗战斗时间。
  function advanceSurrender(dt) {
    if (!B || B.surrender !== 'raising' || !Number.isFinite(dt) || dt <= 0) return surrenderState();
    B.surrenderElapsed = Math.min(SURRENDER_DURATION, B.surrenderElapsed + dt);
    if (B.surrenderElapsed >= SURRENDER_DURATION) {
      B.surrender = 'asked';
      emit('surrender', surrenderState());
    }
    return surrenderState();
  }

  // 点击跳过只完成升旗并打开确认，不代替玩家接受；重复请求不重复发事件。
  function skipSurrenderAnimation() {
    if (!B || B.surrender !== 'raising') return false;
    advanceSurrender(SURRENDER_DURATION);
    return true;
  }

  // 冠军赛若双方都已失去攻击手段，等最后的攻击、牵引和高速冲撞结束后，允许对手提出投降。
  // 仍有蓄汽的武器、可复燃锅炉和能主动接敌的撞击车由 helpless 排除，不能因暂时停火触发。
  function strandedPair(p, e) {
    return B.championship && B.allies.length === 1 && B.enemies.length === 1 && helpless(e) &&
      !B.shots.length && !B.mines.length && !B.streams.length && !B.mists.length &&
      !p.tether && !e.tether && !p.cold.length && !e.cold.length && !p.airTime && !e.airTime &&
      B.p.vx - B.e.vx <= T.RAM_SPEED_THRESHOLD;
  }

  function surrender(dt) {
    // 固定车镜像测试只交换出生方位，投降资格仍归挑战对手。真人对局永远由右侧对手举旗。
    const p = B.mirror ? B.e : B.p, e = B.mirror ? B.p : B.e;
    if (B.opening || p.dead || e.dead || B.surrender) return;
    const disarmed = helpless(p);
    const why = disarmed && !strandedPair(p, e) ? null : quitReason(e, p);
    if (!why) {
      if (B.trial?.arenaShow) B.heavyOffer = null;
      B.ramOffer = false;
      B.surT = 0;
      return;
    }
    B.surT = (B.surT || 0) + dt;
    // 正式对局中，刚刚失炮但还能移动时留两秒看清残车。开发试驾保留原始对照时序。
    let wait = T.SURRENDER_HOLD_TIME;
    if (!B.trial) {
      // 仍可驾驶时保留原有的最后一撞机会。升旗后仍能拒绝，不按时间或得分自动结算。
      if (disarmed && (canResumeDrive(p) || canResumeDrive(e))) wait = 8;
      else if (!helpless(e)) wait = 4;
      else if (canDrive(e) && (e.armed || e.startedMelee)) wait = e.startedMelee ? 4 : 2;
    }
    if (B.surT < wait) return;
    if (B.ramOffer) B.ram.forced = true;
    if (B.headless) { B.surrender = 'accepted'; kill(e, SA.Config.text("battle_979e372e75a8", `${why}`)); return; }
    // 旧画面尚未接入升旗时仍使用即时确认，避免冻结后无人推进演出。
    const animated = !!view?.supportsSurrenderAnimation;
    B.surrender = animated ? 'raising' : 'asked';
    B.surrenderWhy = why;
    B.surrenderElapsed = animated ? 0 : SURRENDER_DURATION;
    B.surrenderAnchor = surrenderAnchor(e);
    if (B.trial?.arenaShow) {
      // 不打断玩家正在进行的瞄准与驾驶。举旗方的副炮也沿用停火开关，在途弹仍按原轨迹飞行。
      e.dir = 0; e.fireHeld = false; e.target = null; e.hold = true;
    } else {
      B.frozen = true;
      B.keys.left = B.keys.right = B.keys.fire = false;
    }
    effects()?.surrenderSteam(e);
    emit(animated ? 'surrender-start' : 'surrender', surrenderState());
  }

  // 画面层只发出操作请求；泄压、投降和撤退的状态变化统一留在规则层。
  // 支持主动按键（Q/按钮）与过热红线自动触发救场（auto = true），专精「紧急散热」可增加可用次数与降温幅度。
  function vent(auto = false) {
    if (!B || !B.p.playerBuild || B.opening || B.gunLesson || B.watching || B.ending || B.p.dead) return false;
    if (!B.trial?.arenaShow && (B.surrender === 'raising' || B.surrender === 'asked')) return false;
    const charges = B.p.ventCharges != null ? B.p.ventCharges : (B.p.vented ? 0 : 1);
    if (charges <= 0) return false;
    B.p.ventCharges = charges - 1;
    B.p.vented = B.p.ventCharges <= 0;
    B.p.ventAt = B.t;
    const ventPower = 1 + Math.min(1.2, Math.max(0, skillEffect(B.p, 'ventPower')));
    const coolAmount = T.VENT_HEAT * ventPower;
    B.p.ventHeat = Math.min(B.p.heat, coolAmount);
    B.p.ventCount++;
    B.p.heat = Math.max(0, B.p.heat - coolAmount);
    if (B.p.useUpgrades && (SA.S?.upgradeLevel?.('driver', 'emergency_vent') || 0) >= 1) {
      B.p.ventSurgeUntil = B.t + 4;
    }
    effects()?.ventSteam(B.p);
    emit('vent_burst', { auto: !!auto, remaining: B.p.ventCharges, x: B.p.x + VW / 2, y: VY + 40 });
    return true;
  }

  function retreat() {
    if (!B || B.opening || B.watching || B.ending || B.p.dead) return false;
    if (!B.trial?.arenaShow && (B.surrender === 'raising' || B.surrender === 'asked')) return false;
    B.retreated = true;
    kill(B.p, SA.Config.text("battle_114d47b4788d"));
    // 自由赛夺旗会复活，攻城也可能仍有队友。主动撤退直接结算，避免等队友打完。
    if (B.trial || B.opts.freeArena) finish();
    return true;
  }

  function acceptSurrender() {
    // 继续交火只收起首次确认。已经提出的投降仍可在本场结束前收下，不能改写已定结果。
    if (!B || B.done || B.ending || B.p.dead || B.e.dead) return false;
    if (B.surrender !== 'asked' && !(!B.trial && B.surrender === 'refused') &&
        !(B.trial?.arenaShow && B.surrender === 'raising')) return false;
    if (B.trial?.arenaShow) B.surrenderElapsed = SURRENDER_DURATION;
    const why = B.surrenderWhy || SA.Config.text("battle_ae17083576e8");
    B.frozen = false;
    B.surrender = 'accepted';
    kill(B.e, why + SA.Config.text("battle_c7ce70ac076e"));
    effects()?.surrenderText(B.e);
    watchTrial();
    // 正式比赛已经演过升旗，接受后直接结算，不再重复播放一轮胜利留场。
    if (!B.trial && !B.headless && ['campaign', 'side', 'street', 'tournament'].includes(B.opts.mode)) { B.resultTime = B.t; stopForResult(); finish(); }
    return true;
  }

  function refuseSurrender() {
    if (!B || B.surrender !== 'asked') return false;
    B.frozen = false;
    B.surrender = 'refused';
    return true;
  }

  // 贯穿会跨步。仅归集各次接触及其同步连锁的差值，飞行间隙的其他伤害不记入此炮。
  function scoreShell(before, sh) {
    const { p, e } = B;
    const tally = sh.tally ??= { damage: 0, broken: 0 };
    tally.damage += p.dealt - before.dealt;
    tally.broken += p.events.destroyed - before.destroyed;
    if (!tally.damage) return;
    const shot = { strike: sh.strike, damage: Math.round(tally.damage), broken: tally.broken, at: B.t };
    if (tally.broken >= 2 && !tally.salvo) {
      emit('salvo', shot);
      tally.salvo = true;
    }
    // 比较本炮前后是否首次迫降或彻底失能。低血量已经触发投降意向时，最后打掉动力或武器仍能升级战果。
    if (e.dead) B.heavyFinish = shot;
    else if (!helpless(p) && ((!before.quitting && quitReason(e, p)) || (!before.helpless && helpless(e)))) B.heavyOffer = shot;
  }

  // 仅新版试驾拆开胜负与离场。胜负确定后不再运行 AI、计时、冷却或在途伤害，保留画面的独立时钟。
  function watchTrial() {
    if (!B.trial || (B.trial.originalView && !B.trial.heavyRules) || B.watching) return;
    B.watching = true;
    B.ending = T.ENDING_TIME;
    if (B.trial.arenaShow) {
      // 只影响本场展示，不调用战役奖励、存档或战绩接口。拍照和礼炮的随机性不参与计分。
      const accepted = B.surrender === 'accepted', shot = accepted ? B.heavyOffer : B.heavyFinish;
      if (!accepted) B.surrender = null;
      B.tips = 0;
      if (shot && B.e.dead && !B.p.dead && !B.draw && !B.timeout) {
        B.tips = 30 + 10 * shot.broken + Math.round(shot.damage / 5);
        emit('ovation', { ...shot, tips: B.tips });
      }
      B.ending = B.watchDuration = 5.5;
    }
    stopForResult();
    if (!B.trial.originalView) view?.watchTrial();
  }

  // 留场镜头和直接结算都收回出勤人员，不补算未完成的断口。
  function clearRepair() {
    if (!B.p.repair) return;
    B.p.repair = null;
    updateStaff(B.p);
  }

  // 定局后不再结算命中，留场时也不能把正在飞的机枪曳光和开火动作定在半空。
  function stopForResult() {
    clearRepair();
    B.shots.length = 0;
    B.aim = B.aimScreen = null;
    for (const key of Object.keys(B.keys)) B.keys[key] = false;
    for (const s of [...B.allies, ...B.enemies]) {
      s.dir = s.vx = 0;
      s.fireHeld = s.release = false;
      s.anim.drive.moving = false;
      s.anim.drive.liftScale = 0;
      s.anim.drive.speed = 0;
    }
  }

  function leaveTrial() {
    if (B?.watching && !B.done) finish();
  }

  // 画面层只在胜负已定后的新操作中请求快进；规则层仍只结算一次。
  function skipResult() {
    if (!B || B.done || !B.ending || B.opening || B.trial || B.headless) return false;
    finish();
    return true;
  }

  // 序战按实际位移、指向、重炮离膛和装填结束逐步放行。没有限时，连续触控可一气完成。
  function openingDrive() {
    const { opening: run, e, p } = B;
    if (run.lesson) {
      p.sel = 'cannon_heavy';
      if (run.lesson === 'move' && Math.abs(p.x - run.startX) >= 3) {
        run.moved = true;
        run.lesson = 'aim';
      }
      // 首次按下瞄准即讲散布，后续装填和第二炮不重复盖住战场。
      if (B.releaseOnly && !run.heavyShots && B.keys.fire && !run.spreadSeen) {
        run.spreadLesson = run.spreadSeen = true;
      }
      // 触屏允许手指落在轮廓附近再拖动，鼠标可以先瞄准再按。第一发仍用真实弹道。
      if (run.lesson === 'aim' && B.aim && (!B.releaseOnly || B.keys.fire)) {
        const [left, right] = span(e), [x, y] = B.aim;
        if (x >= left - C && x <= right + C && y >= cellY(0, e) - C && y <= GROUND + C) run.lesson = 'fire';
      }
      if (run.lesson === 'reload' && p.timers[run.loader] <= 0) {
        if (B.releaseOnly && run.heavyShots < 2) {
          run.lesson = 'aim';
          run.spreadLesson = false;
        } else {
          run.lesson = null;
          run.push = true;
        }
      }
      if (run.lesson !== 'fire') p.fireHeld = p.release = false;
    }
    e.dir = run.push && !run.pinned ? -1 : 0;
    if (!run.pinned) return;
    // 已抵到路障。锁定期间不接受换向或松键补射，避免后坐力改变落点。
    p.dir = 0;
    p.fireHeld = p.release = false;
    e.target = run.roof;
  }

  function openingContact() {
    const { opening: run, p, e } = B;
    if (run.fired) return;
    const gap = frontEdge(e) - frontEdge(p);
    if (gap > 0.01) { B.contact = false; return; }
    if (!B.contact) {
      emit('ram', { x: frontEdge(p), y: GROUND - C, speed: Math.max(0, p.vx - e.vx),
        ma: p.mass, mb: e.mass, kinds: ['piston'], p: false });
    }
    B.contact = true;
    // 重车先前进，轻车只退让实际接触的距离。多余位移由场边吸收，不穿车、不瞬移。
    p.x += gap;
    p.vx = e.vx;
    const room = span(p)[0] - B.bounds.left;
    if (room > 0.01 || !run.push) return;
    e.x -= room;
    p.x -= room;
    e.vx = p.vx = 0;
    if (!run.pinned) {
      run.pinned = B.t;
      run.wreckX = (span(p)[0] + span(p)[1]) / 2;
      run.loadTime = 5;   // 前 3.1 秒吊运、弹尾先入膛，随后夯实、闭锁、排汽，停一拍再点火。
      emit('openingCue', { name: 'load' });
      B.shake = 6;
      SA.Dyn.kick(p.anim.body, -7);
    }
    const gun = e.weapons.find(w => w.cell.id === 'cannon_giant');
    const aim = aiAimPoint(e, p);
    if (!aim || B.t - run.pinned < run.loadTime || Math.abs(barrel(e, gun) - aimAngle(e, gun, ...aim).a) > 0.05) return;
    // 仅这一发使用攻城装药。仍由真实炮口、仰角、重力、占格与范围伤害决定破坏及脱落。
    const siege = { ...gun, m: { ...gun.m, dmg: gun.m.dmg * 2.8, splash: { r: 180, k: 1 } } };
    fire(e, p, siege, false, 1);
    run.fired = B.t;
    e.timers[gun.key] = e.reloadTotals[gun.key] = gun.m.reload;
  }

  function step(dt, traceShot) {
    // 原模式升旗时停表；新版试驾只在定局后冻结胜负，留场时钟按实秒走。
    if (!B || B.done) return;
    if (B.opening && B.ending) {
      // 定局后只播放残骸、烟尘与余响，不弹试驾成绩，也不再计算空车的悬挂和碰撞。
      B.t += dt;
      view?.tick?.(dt);
      if ((B.ending -= dt) <= 0) finish();
      return;
    }
    // 只有实际出战才留场看白旗。浏览器里的无画面模拟也加载了视图脚本，不能调用未初始化的镜头。
    // 翻倒即定局。无画面回放同样冻结车和在途弹，避免在等待离场时把胜负打成平局。
    if (B.ending && B.headless && (B.gauntlet || B.wingman || teamDefeated(B.p) || teamDefeated(B.e))) { finish(); return; }
    if (B.ending && !B.trial && !B.headless) {
      B.t += dt;
      for (const side of [...B.allies, ...B.enemies]) side.anim.step(dt);
      view?.tick?.(dt);
      // 完整留场后自动交给画面层合门。实战用时已锁定，不计白旗与门动画。
      if ((B.ending -= dt) <= 0) finish();
      return;
    }
    if (B.watching) {
      // 重炮规则对照也在胜负确定帧冻结在途伤害。它仍沿用旧画面的自动离场倒计时。
      view?.tick?.(dt);
      if (B.trial.arenaShow) {
        B.ending -= dt / (B.trial.pace ?? 1);
        if (B.ending <= 0) finish();
      } else if (B.trial.originalView && (B.ending -= dt) <= 0) finish();
      return;
    }
    const whiteFlag = B.surrender === 'raising' || B.surrender === 'asked';
    if (whiteFlag && !B.trial?.arenaShow) return;
    if (!whiteFlag && (B.turnRequested || B.p.turn)) stepTurn(dt);
    const beforeX = B.telemetry ? { p: B.p.x, e: B.e.x } : null;
    // 首战机枪课从实弹发射时计时，对手等到座舱说明结束才行动。
    if (B.pcLesson) {
      const lesson = B.pcLesson;
      const weapon = 'mg_s';
      B.p.sel = weapon;
      lesson.age += dt;
      if (B.p.dead || B.e?.dead || B.ending || !B.p.weapons.some(w => w.cell.id === weapon && !w.blocked)) { B.pcLesson = null; B.gunLesson = false; }
      else if (lesson.kind === 'mg') {
        if (lesson.stage === 'sustain' && lesson.age >= 5 && B.p.events.fire - lesson.first >= 2) {
          lesson.stage = 'cockpit'; lesson.age = 0;
        } else if (lesson.stage === 'cockpit' && lesson.age >= 2.8) { B.pcLesson = null; B.gunLesson = false; emit('lessonComplete', { kind: lesson.kind }); }
      }
    }
    // 首发前留足找目标的时间。出膛后即使说明还在显示，实战用时也应计入战报。
    if (!B.gunLesson || B.p.events.fire > 0) B.t += dt;
    // 车轮、落脚、兵和锅炉都看本步的追击水位。自然潮和闸门仍由场地按自己的时钟先后更新。
    if (B.gauntlet) SA.Gauntlet.advance(B);
    B.ter?.works?.step(B, dt);
    if (B.gauntlet) SA.Gauntlet.step(B, dt, B.bridge);
    if (B.mobSystem) B.mobSystem.step(dt);
    B.ramCd = Math.max(0, B.ramCd - dt);
    for (const s of B.allies) s.kickCooldown = Math.max(0, s.kickCooldown - dt);
    for (const s of B.enemies) s.kickCooldown = Math.max(0, s.kickCooldown - dt);
    if (B.ter) for (const c of B.ter.crates) { c.shake = Math.max(0, c.shake - dt); c.touch = Math.max(0, (c.touch || 0) - dt); }
    const allies = B.allies || [B.p].filter(Boolean), enemies = B.enemies || [B.e].filter(Boolean);
    const terrainRevision = B.ter.damage?.revision;
    if (B.reactions) B.reactions.step(dt);
    if (B.p.repair) leaveCab(B.p);
    controlDrivers(dt, allies, enemies, whiteFlag);
    advanceVehicles(dt, allies, enemies);
    resolveContacts(dt, allies, enemies);
    collectMetrics(dt, beforeX);
    camera(dt);
    advanceProjectiles(dt, traceShot || effects()?.traceShot);
    // 炮击和塌方发生在常规悬挂更新之后。只在轮廓变化的帧重算接地，零步长不重复走步或下沉。
    if (terrainRevision !== B.ter.damage?.revision) {
      for (const s of [...allies, ...enemies]) if (!s.dead) settle(s, 0);
      settleConvoyProjection();
    }
    for (const side of allies) if (side.crushed) dropLooseFrames(side);
    for (const side of enemies) if (side.crushed) dropLooseFrames(side);
    if (B.p.repair) advanceRepair(B.p, dt);

    // 目标检查放在本帧弹道结算后，复活倒计时从车辆确认失能的下一帧开始。
    respawnChallengeCars(dt);
    challengeObjectives();

    if (!B.headless && view && view.tick) view.tick(dt);

    evaluateObjectives(dt, allies, enemies);
  }


  // 命中冲量跟随入射方向，车辆质量和命中高度决定平移、转动的分配。负数允许牵引。
  // 极端参数只限制单步位移和转速，避免越过一整辆车，正常支撑和侧翻判定照常运行。
  function impactImpulse(target, shot, force) {
    const direction = Math.sign(shot.vx) || shot.direction || shot.from.facing;
    if (!target.v) {
      target.knockSpeed = clamp((target.knockSpeed || 0) + direction * force, -1600, 1600);
      return;
    }
    if (target.anchorUntil > B.t) return;
    const delta = direction * force / target.mass;
    target.vx = clamp(target.vx + delta, -1600, 1600);
    if (delta) shot.from.events.knock++;
    if (target.chassisId === 'biped' || !target.frame.nose || offWheels(target)) return;
    const height = Math.max(0, pivY(target) - shot.y);
    const rotation = -target.facing * delta * height / pitchMoments(target).inertia;
    pitchImpulse(target, clamp(rotation, -12, 12), 'impactLift');
  }

  // 真人、主车、僚车和敌车在同一步采样。避险最后修正 AI 的选择，不接管已经录制的输入。
  function controlDrivers(dt, allies, enemies, whiteFlag) {
    const automated = B.p.isAI && B.mobSystem && !B.replayDriver;
    if (automated && B.gauntlet && !whiteFlag && !B.ending && !B.p.turn &&
        SA.Gauntlet.turnForStranded(B, targetVehicle(B.p)) && turnGrip(B.p)) {
      beginTurn(B.p);
    }
    if (B.p.turn) {
      // 丢弃转向中发生的点射，持续按下的方向键在收尾后按屏幕左右恢复，不交换键位。
      B.p.dir = 0;
      B.p.crouchHeld = B.p.jumpHeld = B.p.fireHeld = B.p.release = B.keys.tap = false;
      if (B.autoAim) B.aim = null;
      B.autoAim = false;
    } else if (automated) convoyAI(B.p, dt);
    else if (B.p.isAI) ai(B.p, targetVehicle(B.p), dt);
    else {
      if (!B.p.dead) B.p.dir = B.p.repair?.cab ? 0 : (B.keys.right ? 1 : 0) - (B.keys.left ? 1 : 0);
      if (!B.p.drivers) B.keys.fire = B.keys.tap = B.keys.pointer = B.keys.space = false;
      // 使用上一帧实际显示的相机换算本次输入；快速点按可能在两帧之间完成。
      if (B.aimScreen && Number.isFinite(B.aimScreen[0]) && Number.isFinite(B.aimScreen[1]) && B.cam.z > 0) {
        B.aim = [B.cam.x + B.aimScreen[0] / B.cam.z, B.cam.y + B.aimScreen[1] / B.cam.z];
      }
      // 手动按住时可临时接管准星。切换模式时不把自动扳机的释放算成手动点射。
      const hold = B.fireMode === 'hold';
      const wasAuto = B.autoAim;
      B.autoAim = !!B.p.drivers && !B.keys.fire && !B.keys.tap && (B.fireMode === 'auto' || B.fireMode === 'all');
      if (B.autoAim) B.aim = automaticPoint(dt);
      else if (wasAuto && !B.aimScreen) B.aim = null;
      B.p.release = !hold && !B.autoAim && ((!wasAuto && B.p.fireHeld && !B.keys.fire) || B.keys.tap);
      B.keys.tap = false;
      B.p.fireHeld = !hold && (B.keys.fire || (B.autoAim && !!B.aim));
      B.p.crouchHeld = !!B.keys.crouch; B.p.jumpHeld = !!B.keys.jump;
    }
    if (B.opening) openingDrive();
    // 首车接受真人输入，其余友军与全部敌军使用同一多目标 AI 接口。
    for (let i = 1; i < allies.length; i++) {
      const ally = allies[i];
      if (B.mobSystem && !B.replayDriver) convoyAI(ally, dt);
      else if (!ally.dead) ai(ally, targetVehicle(ally), dt);
    }
    if (!B.opening && !whiteFlag && !B.gunLesson) for (const enemy of enemies) if (!enemy.dead) ai(enemy, targetVehicle(enemy), dt);
    // 只让实战驾驶员响应危险区。录制输入和玩家油门始终优先。
    const d = B.ter?.damage, avoid = d && (d.danger.length || d.vents.some(v => v.life > 0));
    if ((B.ter?.works || avoid) && !B.replayDriver && !whiteFlag) for (const side of [...allies, ...enemies]) {
      if (isHuman(side) || side.dead || side.turn || !canDrive(side)) continue;
      if (avoid) SA.TerrainDamage.steer(B.ter, side, terrainFireLine);
      B.ter.works?.steer(side);
      if (B.gauntlet && side.side === 'p') SA.Gauntlet.steer(B, side);
    }
  }

  // 状态、牵引、动力依次进入物理步。双方的当步动力都确定之后再检查绳索承载。
  function advanceVehicles(dt, allies, enemies) {
    // 先刷新白雾分布，再统一结算热循环、散布与绳索。
    updateMists(dt);
    for (const side of allies) { side.tetherPullVx = 0; side.tetherDragShare = 0; }
    for (const side of enemies) { side.tetherPullVx = 0; side.tetherDragShare = 0; }
    for (const side of allies) if (side.tether?.target) updateTether(side, side.tether.target, dt);
    for (const side of enemies) if (side.tether?.target) updateTether(side, side.tether.target, dt);
    if (!B.headless || B.presentation) {
      for (const car of allies) SA.Dyn.beginDrive(car);
      for (const car of enemies) SA.Dyn.beginDrive(car);
    }
    for (const ally of allies) sim(ally, targetVehicle(ally), dt);
    for (const enemy of enemies) sim(enemy, targetVehicle(enemy), dt);
    // 双方供能和行驶需求都已更新，再结算绳索超载，避免用上一帧动力。
    for (const side of allies) if (side.tether?.target) overloadTether(side, side.tether.target, dt);
    for (const side of enemies) if (side.tether?.target) overloadTether(side, side.tether.target, dt);
    for (const side of allies) { side.anim.step(dt); enforceBounds(side); }
    for (const side of enemies) { side.anim.step(dt); enforceBounds(side); }
  }

  // 车体横移到升降台沿或受损坡肩时，悬挂可能换支点。倾车外沿取决于新支点，
  // 只对这类车队重新约束净距并校正落脚。零步长不消耗动力，也不推进倾覆或轮足相位。
  function settleConvoyProjection() {
    if (!B.convoy || !(B.p.tippedSpan || B.wingman.tippedSpan)) return;
    for (let pass = 0; pass < 10; pass++) {
      if (!SA.Convoy.resolve(B)) return;
      for (const car of B.allies) {
        if (car.support && car.pivX !== car.support.center) settle(car, 0);
      }
    }
  }

  // 先做分离和限位，再按真实位移提交支撑姿态。机关和地形不能提前消耗下一步输入。
  function resolveContacts(dt, allies, enemies) {
    if (B.e && enemies.length) {
      if (B.opening) openingContact();
      else {
        collide(dt);
        if (B.impact) {
          B.ram.peak = Math.max(B.ram.peak, B.impact.damage);
          B.ram.broken = Math.max(B.ram.broken, B.impact.broken);
          // 必须是这一撞首次令对手决定举旗。随后撞锤敲击和独立炮弹另算。
          if (!B.impact.quitting && B.impact.damage > 0 && !B.e.dead && quitReason(B.e, B.p)) B.ramOffer = true;
          B.impact = null;
        }
        if (B.contactPairs?.length) {
          const anyPairContact = B.contact;
          for (const pair of B.contactPairs) {
            B.contact = pair.contact;
            B.contactRows = pair.rows;
            B.contactRowsE = pair.rowsE;
            B.rowShift = pair.rowShift;
            pistons(pair.ally, pair.enemy, dt);
            pistons(pair.enemy, pair.ally, dt);
          }
          B.contact = anyPairContact;
        } else {
          pistons(B.p, B.e, dt); pistons(B.e, B.p, dt);
        }
        // 先解算敌我挤压，再用本步剩余净空约束编队。
        preventCrossSideOverlap();
        // 碰撞分离可能把车辆再次推向边界，统一在分离后做第二次外沿限位。
        for (const side of allies) enforceBounds(side);
        for (const side of enemies) enforceBounds(side);
      }
    }
    if (B.gauntlet && enemies.length > 1) SA.Convoy.escort(B);
    if (B.convoy) SA.Convoy.resolve(B);
    // 边界、碰撞和牵引修正了水平位置时，同一步把脚尖和悬挂投影回实际地面。
    if (B.ter?.points) {
      for (const side of allies) if (side.support && side.pivX !== side.support.center) settle(side, 0);
      for (const side of enemies) if (side.support && side.pivX !== side.support.center) settle(side, 0);
      settleConvoyProjection();
      B.ter.works?.crush();
    }
    if (!B.headless || B.presentation) {
      for (const car of allies) SA.Dyn.commitDrive(car, dt);
      for (const car of enemies) SA.Dyn.commitDrive(car, dt);
    }
    arenaCorner(dt);
    fieldGear(dt);
    if (B.ter?.damage) SA.TerrainDamage.step(B, dt, { modBox, damage, kill, facesRight });
  }

  function collectMetrics(dt, beforeX) {
    // 进化评分只保存时间摘要，不保存逐帧录像；同一帧由双方共享一份距离统计。
    if (B.metrics && B.e) {
      const distance = Math.abs(frontEdge(B.e) - frontEdge(B.p));
      B.metrics.distanceSum += distance * dt;
      B.metrics.samples += dt;
      if (distance < 200) B.metrics.nearTime += dt;
      if (distance > 500) B.metrics.farTime += dt;
      if (distance > 500 && !B.shots.length && !B.contact) B.metrics.noEngageTime += dt;
    }
    if (B.telemetry) {
      for (const key of ['p', 'e']) {
        B.telemetry[key].distance += Math.abs(B[key].x - beforeX[key]);
        B.telemetry[key].speedIntegral += Math.abs(B[key].vx) * dt;
      }
      B.telemetry.seconds += dt;
    }
  }

  // 待发、积分、接触、退休保持同一顺序。只在遍历结束后接纳本步产生的子弹。
  function advanceProjectiles(dt, traceShot) {
    for (const sh of B.shots) {
      if (!sh.to) sh.to = targetVehicle(sh.from); // 自由飞行的炮弹默认锁定最近敌车，旧目标仍保持原有锁定。
      if (!sh.targets?.length && sh.to) sh.targets = projectileTargets(sh.from, sh.to, sh.weapon);
      const n = Math.max(1, Math.ceil(dt * 120));
      if (sh.delay > 0) { sh.delay -= dt; continue; }
      if (sh.pending) {
        const { w, offset } = sh.pending;
        Object.assign(sh, launch(sh.from, w, barrel(sh.from, w), offset));
        sh.pending = null;
      }
      // 延迟齐射及分裂弹各在真正出膛时领号，在途换组不影响来源。
      sh.strike ??= B.nextStrike = (B.nextStrike || 0) + 1;
      if (B.presentation && !sh.presented) {
        sh.presented = true;
        B.presentation.push({ type: 'launch', shot: sh, x: sh.x, y: sh.y });
      }
      // 新弹此刻才到炮口，不能倒扫上一帧锤位。炮管本身撞上摆锤则立即结算。
      if (sh.clockAt === B.t && !sh.channel) continue;
      for (let i = 0; i < n && !sh.done; i++) {
        let dtLeft = dt / n;
        // 弹心从接触时刻继续推进，本段已经飞过的时间不能再花一次。
        while (dtLeft > 0) {
          const res = advance(sh, sh.to, dtLeft);
          if (!res) {
            if (sh.big && (B.trial?.arenaShow || (!B.headless && B.opts.mode === 'campaign'))) passHull(sh);
            break;
          }
          sh.done = true;
          if (res === 'out') break;
          const oldPower = sh.power ?? 1;
          sh.power = res === 'range' ? 0 : Math.min(oldPower, impactPower(sh));
          sh.dmg *= sh.power / oldPower;
          if (sh.heatToEnemy) sh.heatToEnemy *= sh.power / oldPower;
          if (!sh.power) {
            spawnHeatMist(sh, sh.x, sh.y, false);
            if (res !== 'range') emit('impact', { x: sh.x, y: sh.y, big: !!sh.big, p: isP(sh.from), w: sh.weaponCell.id,
              car: !!res.layer, terrain: res.cover?.kind || (res === 'ground' ? 'ground' : undefined), damage: 0 });
            break;
          }
          // 弹头装药随飞行衰减，不因贯穿预算恰好用尽而凭空消失。
          if (sh.weapon.splash) sh.payload = sh.payload == null ? sh.dmg : sh.payload * sh.power / oldPower;
          const cell = res.mob || (res.layer && sh.to.v[res.layer][res.r][res.c]);
          if (resolveImpact(sh, res, cell)) {
            // 逐件保留实际火花位置，不能在贯穿时把终点伪装成第一处装甲接触。
            if (B.presentation) B.presentation.push({ type: 'impact', shot: sh, cell, x: sh.x, y: sh.y, through: true });
            const { cx, cy, t } = sh.contact;
            sh.x = cx; sh.y = cy; sh.done = false;
            dtLeft *= 1 - t;
            continue;
          }
          // 声明式分裂、地形等只在终点执行一轮。跳弹没有第二个爆源。
          if (sh.weapon.effects && !sh.bounced) {
            if (!B.reactions) {
              B.fragments = [];
              B.reactions = SA.BattleEffects.create(B, { damage, impulse: impactImpulse, emit });
            }
            B.reactions.resolve(sh, res, cell);
          }
          if (B.presentation) B.presentation.push({ type: 'impact', shot: sh, cell, x: sh.x, y: sh.y });
          break;
        }
      }
      traceShot?.(sh);
    }
    compact(B.shots, shot => !shot.done);
    if (B.fragments?.length) {
      B.shots.push(...B.fragments);
      B.fragments.length = 0;
    }
  }

  // 返回真表示仍有穿透余量，调用方从当前接触时刻继续。只有最后一个接触能触发爆风与派生弹。
  function resolveImpact(sh, res, tc) {
    const id = sh.weaponCell.id;
    if (res.mob) {
      const exit = exitPoint(sh, res, tc);
      const { loss, left } = B.mobSystem.impact(sh, res);
      const pass = passTarget(sh, res, tc.dead || tc.falling, left, exit);
      if (!pass) {
        spawnHeatMist(sh, sh.x, sh.y, false);
        detonate(sh, res);
      }
      emit('impact', { x: sh.x, y: sh.y, w: id, p: true, big: sh.big, damage: loss, mobHit: true,
        strike: sh.strike, through: pass, splash: sh.detonated ? sh.weapon.splash.r : 0 });
      return pass;
    }
    if (!res.layer) detonate(sh, res);
    if (res.cover || (res === 'ground' && sweptTerrain())) {
      if (!sh.contact.inside) spawnHeatMist(sh, sh.x, sh.y, false);
      // 本发爆风按命中时的坡面遮挡。下一发（包括同帧后续弹）才读到新坑底。
      terrainImpact(sh.from, id, sh.contact, sh.big, sh.nearMiss, sh.hot, sh.powder ? sh.weapon : undefined, sh.power);
    } else if (res.terrainRoof || res.terrainRock) {
      spawnHeatMist(sh, sh.x, sh.y, false);
      sh.from.events.terrainBlock++;
      SA.TerrainDamage?.strike(B.ter, sh.weaponCell.id, res.terrainRoof || res.terrainRock, sh.x, sh.power);
      emit('impact', { x: sh.x, y: sh.y, big: !!sh.big, p: isP(sh.from), terrain: res.terrainRoof ? 'roof' : 'rock', w: sh.weaponCell.id });
    } else if (res === 'ground') {
      spawnHeatMist(sh, sh.x, groundAt(sh.x) - 10, false);
      sh.from.events.terrainBlock++;
      const gy = groundAt(sh.x);
      const debris = SA.TerrainDamage?.impact(B.ter, sh.weaponCell.id, sh.x, sh.power);
      if (!debris) effects()?.groundImpact(sh, gy);
      emit('impact', { x: sh.x, y: gy, big: !!sh.big, p: isP(sh.from), debris, w: sh.weaponCell.id, ...(sh.nearMiss ? { nearMiss: true } : {}) });
    } else if (res.crate != null) {
      spawnHeatMist(sh, sh.x, sh.y, false);
      emit('impact', { x: sh.x, y: sh.y, big: !!sh.big, p: isP(sh.from), crate: true });
      hitCrate(res.crate, sh.dmg);
    } else {
      const exit = exitPoint(sh, res, tc);
      if (!sh.weapon.splash) {
        if (sh.heatToEnemy) B.ter.works?.climate.ignite(sh.x, sh.y, 18, sh.from);
        B.ter.works?.flood?.burst(sh.x, sh.y, sh.weapon);
      }
      effect(sh.from, sh.weaponCell.id, 'hit');
      sh.from.events.hit++;
      if (sh.focusAtFire) sh.from.events.chargedHit++;
      if (sh.weapon && sh.weapon.arc === 'high') sh.from.events.highHit++;
      // 命中描述使用本发独立对象，不能把弹种或穿甲结果写回车体占格缓存。
      // 反应甲全拦或跳弹也是真实受击，不能等到扣血才叫回车外作业者。
      if (sh.to.repair?.cab) sh.to.repair.hit = true;
      const direct = { ...res, angle: Math.atan2(sh.vy, sh.vx), source: sh.piercing ? 'through' : 'projectile', sourceId: id, strike: sh.strike };
      if (sh.weapon.meltArmor && tc.armor) {
        tc.meltUntil = B.t + (sh.weapon.meltDuration || 3);
        tc.meltFactor = 1 - (1 - sh.weapon.meltArmor) * sh.power;
      }
      // 只有实际弹体正面接触才试耗反应层。穿深与跳弹先行，后续贯穿和战报共用剩余伤害。
      let budget = projectileDamage(sh.to, sh.from, direct, sh.dmg, sh.weapon);
      if (SA.PartVariants.has(tc)) {
        const remaining = SA.BattleEffects.intercept(sh, direct, tc, budget, emit);
        if (remaining < budget && B.presentation) {
          B.presentation.push({ type: 'reactive', x: sh.x, y: sh.y, cell: tc });
        }
        budget = remaining;
      }
      // 顶棚减免比例只在开发试驾中对照，正式车与战役模拟继续用原结算时序。
      const burst = sh.weapon.splash && B.trial?.roofCover;
      // 爆炸弹在甲面只由穿芯部分承担直击，装药威力留给随后逐件计甲的爆风。
      // 使用弹种原有穿深作上限，普通穿甲弹仍可投入整发预算。反应甲先拦截入射弹体。
      if (sh.weapon.splash && UP_ARMOR_IDS.has(tc.id) && direct.armor && direct.armor !== 'bounce')
        budget = Math.min(budget, sh.weapon.penetration ?? budget);
      sh.bounced = direct.armor === 'bounce';
      const broken = burst ? [] : null;
      const before = B.trial?.arenaShow && sh.from === B.p && !sh.to.dead && direct.sourceId === 'cannon_heavy'
        ? { dealt: B.p.dealt, destroyed: B.p.events.destroyed, quitting: !!quitReason(sh.to, B.p), helpless: helpless(sh.to) } : null;
      // 仅在玩家巨炮命中存活敌主车时记一次事件判断，避免每帧扫描武器或状态。
      const giantCheck = !sh.station && !B.opening && sh.from === B.p && sh.to === B.e && direct.sourceId === 'cannon_giant' && !sh.to.dead;
      const loss = damage(sh.to, sh.from, direct, budget, broken);
      if (sh.hot) B.ter.works.stations.contact(sh, direct, tc);
      const scale = sh.from.statMultipliers.damage;
      const left = scale > 0 ? budget - loss / scale : 0;
      const pass = passTarget(sh, direct, !alive(tc), left, exit);
      if (!pass) detonate(sh, res, direct, broken);
      emit('impact', { x: sh.x, y: sh.y, big: !!sh.big, p: isP(sh.from), ...(sh.from.unitId && { unit: sh.from.unitId }), car: true, w: id,
        id: tc.id, armor: direct.armor, damage: loss, broken: !alive(tc), splash: sh.detonated ? sh.weapon.splash.r : 0,
        strike: direct.strike, through: pass });
      if (giantCheck && sh.to.dead && !B.p.dead && !B.draw) {
        B.giantKill = { at: B.t, wreckX: (span(sh.to)[0] + span(sh.to)[1]) / 2 };
      }
      if (before) scoreShell(before, sh);
      // 喷火 / 蒸汽喷射的升温效果与伤害分开结算：命中时在受击车前生成滚烫白雾，
      // 处在白雾中时升温速度明显加快，热量仍按正常锅炉规则检查过热与烧干。
      if (sh.heatToEnemy) {
        spawnHeatMist(sh, sh.x, sh.y, true);
        const boost = 1 + (sh.to.mistHeat || 0) * (T.MIST_HEAT_BOOST ?? 0.4);
        const insulation = SA.armorTrait(tc) === 'insulation' ? (SA.armorTraitInfo(tc)?.heatMul || 0.5) : 1;
        sh.to.heat += sh.heatToEnemy * boost * insulation;
      }
      if (sh.weapon.knock) shove(sh.from, sh.to, sh.weapon.knock * T.WEAPON_KNOCK_FACTOR * sh.power, sh.direction);
      if (sh.weapon && sh.weapon.tether) {
        sh.from.tether = { layer: res.layer, r: res.r, c: res.c, cell: sh.weaponCell, target: sh.to, time: T.TETHER_TIMEOUT };
        // 钩头掠过窗沿能击中车辆时，拉直后的缆绳仍可能被窗框挡住。
        if (B.ter?.points && !tetherState(sh.from)) sh.from.tether = null;
        else effect(sh.from, sh.weaponCell.id, 'tether');
      }
      if (sh.big) B.shake = Math.max(B.shake, 3);
      return pass;
    }
  }

  // 所有同帧伤害结清后再比较目标、时钟、投降与胜负，避免同归于尽被先后手拆成两局。
  function evaluateObjectives(dt, allies, enemies) {
    if (!B.ending) {
      // 推进战只有这辆失能的敌车退出，其余车辆照常交火。仍有在途弹或暂熄的炉时先等结果。
      if (B.gauntlet) {
        for (const enemy of enemies) {
          if (enemy.dead) continue;
          const why = helpless(enemy) && crippled(enemy);
          enemy.flagTime = why ? (enemy.flagTime || 0) + dt : 0;
          if (enemy.flagTime < 2 || B.shots.some(sh => sh.from === enemy)) continue;
          enemy.surrendered = true;
          kill(enemy, SA.Config.text('battle_979e372e75a8', why));
        }
      } else if (B.enemies.length === 1) surrender(dt);
      const offered = B.surrender === 'raising' || B.surrender === 'asked';
      if (offered && !B.trial?.arenaShow) return;
      // 枪炮、冷却水同时耗尽并不等于舱毁。仍可驾驶时允许最后一次车身对撞，
      // 不能行动的双方只等待在途弹落地。分出高下时沿用同一块比分牌，不按阵营判负。
      const both = !B.gauntlet && !B.championship && allies.every(s => !s.dead && helpless(s)) && enemies.every(s => !s.dead && helpless(s)) && !B.shots.length;
      B.drawT = both ? (B.drawT || 0) + dt : 0;
      if (B.gauntlet && clockRemaining() === 0 && !B.p.dead && (B.gauntlet.pending || teamAlive(B.e))) {
        B.gauntlet.expired = true;
        kill(B.p, SA.Config.text("battle_e512cf016f96"));
      }
      if (!B.gauntlet && !B.opening && !B.draw && !B.p.dead && !B.e.dead && clockRemaining() === 0) {
        // 双方失能与时间耗尽共用实时比分，最后一发也以实际扣血为准。
        B.timeout = clockScores();
        const lead = clockLead();
        if (lead === 'tie') { B.draw = SA.Config.text("battle_b4c1399f333d"); B.ending = T.ENDING_TIME; }
        else if (lead === 'p') kill(B.e, SA.Config.text("battle_62b0dcd35067"));
        else kill(B.p, SA.Config.text("battle_62b0dcd35067"));
      }
      // 同一帧双双侧倒时，真人结算和无画面模拟一致按平局处理。
      if (allies.length === 1 && enemies.length === 1 && B.p.events.tipped && B.e.events.tipped) B.draw = SA.Config.text('battle_topple');
      const flagRespawnPending = B.challenge?.mode === 'flag' && [...(B.allies || []), ...(B.enemies || [])]
        .some(s => s.dead && s.respawnCount < (B.challenge.limit | 0));
      // 突围期间空场不判胜，主车失能即结束。双方最后一车同帧阵亡沿用原平局结算。
      const lost = B.gauntlet || B.wingman ? B.p.dead : teamDefeated(B.p);
      const won = !B.gauntlet?.pending && teamDefeated(B.e);
      if (lost && won && (B.gauntlet || B.wingman)) B.draw ||= SA.Config.text('battle_b4c1399f333d');
      if (!flagRespawnPending && (lost || won)) B.ending = B.ending || T.ENDING_TIME;
      if (B.ending && B.opening) {
        B.opening.impact = B.t;
        B.opening.outroDuration = 5.2;
        B.ending = 16.4;   // 主持人说完两句，煤球才拨开残骸、举旗并低头离场。
      }
      else if (B.ending) {
        if (!B.headless && !B.trial) stopForResult();
        if (!B.headless && !B.trial && (!B.draw || B.timeout)) {
          // 按分裁决时停表展示比分。普通胜败仍用车顶白旗，车手离车动作由画面层处理。
          B.resultTime = B.t;
          if (B.timeout) {
            B.ending = 2.6;
            if (B.p.dead) emit('defeat', { reason: B.p.reason });
          } else if (!B.p.dead && B.e.dead) {
            if (B.giantKill && (!B.enemies || B.enemies.length === 1)) {
              B.giantFinisher = { impact: B.t, wreckX: B.giantKill.wreckX, delay: 1.1 };
              B.ending = 11.8;
              emit('giantFinisher', B.giantFinisher);
            } else {
              B.victoryFlag = { at: B.t, anchor: surrenderAnchor(B.e) };
              B.ending = 5.5;
            }
          } else if (B.p.dead && !B.e.dead && ['campaign', 'side', 'street', 'tournament'].includes(B.opts.mode)) {
            B.defeatFlag = { at: B.t, anchor: surrenderAnchor(B.p) };
            B.ending = 3;
            emit('defeat', { reason: B.p.reason });
          }
          emit('result-start');
        }
        watchTrial();
      }
    } else {
      B.ending -= dt;
      if (B.ending <= 0 && !B.done) finish();
    }
  }

  function frontShift(v) {
    let m = -1;
    SA.V.each(v, (cell, r, c) => { m = Math.max(m, c + SA.fp(cell).w - 1); });
    return m < 0 ? 0 : K.COLS - 1 - m;
  }
  function shiftVeh(v, k) {
    if (!k) return v;
    const out = SA.V.create(v.name, SA.V.hullOf?.(v)?.id || v.hullId);
    if (v.unframed) out.unframed = true;
    if (v.isEnemy) out.isEnemy = true;
    if (Array.isArray(v.weaponOrder) && v.weaponOrder.length) out.weaponOrder = v.weaponOrder.slice();
    SA.V.each(v, (cell, r, c, layer) => { if (c + k >= 0 && c + k < K.COLS) out[layer][r][c + k] = cell; });
    return out;
  }

  // 编队和压力矩阵先统一选出源车。复制实物与身份绑定只在布阵时发生。
  const vehicleOf = entry => entry?.vehicle || entry?.v || entry;

  // 玩法只提供目标、场地和初始编队。每种玩法都进入同一套固定步、碰撞与弹着结算。
  function challengeEntries(opts, defaultAlly, defaultEnemy) {
    const mode = opts.specialMode || null;
    let allies = Array.isArray(opts.allies) && opts.allies.length ? opts.allies.slice() : [defaultAlly];
    let enemies = Array.isArray(opts.enemies) && opts.enemies.length ? opts.enemies.slice() : [defaultEnemy];
    // 一张签可登记同一蓝图的多辆车。这里只排编队，实车在 deploy 中分别创建。
    function repeat(entry, count, extra = {}) {
      const template = entry?.vehicle || entry?.v ? entry : { vehicle: vehicleOf(entry) };
      const name = entry?.name || vehicleOf(entry)?.name || '挑战车';
      return Array.from({ length: count }, (_, index) => ({
        ...extra,
        ...template,
        name: name + ' ' + (index + 1),
      }));
    }
    if (mode === 'swarm' && !Array.isArray(opts.enemies)) enemies = repeat(enemies[0], clamp(opts.swarmCount || 3, 3, 5), { style: 'rush' });
    if (mode === 'castle' && !Array.isArray(opts.allies)) allies = repeat(allies[0], opts.allyCount || 3, { style: 'rush' });
    if (mode === 'castle' && !Array.isArray(opts.enemies)) enemies = [{ ...enemies[0], statMultipliers: { hp: 3, damage: 1.15 }, boss: true, name: enemies[0]?.name || '超级移动城堡' }];
    if (mode === 'flag') {
      if (!Array.isArray(opts.allies)) allies = repeat(allies[0], opts.allyCount || 2, { style: 'rush' });
      if (!Array.isArray(opts.enemies)) enemies = repeat(enemies[0], opts.enemyCount || 2, { style: 'rush' });
    }
    if (opts.wingman && allies.length === 1 && (opts.gauntlet || opts.mobs)) {
      const vehicle = SA.S.Blueprints.wingman(opts.wingman);
      if (vehicle) allies.push({ vehicle, name: vehicle.name, wingman: true });
    }
    const themes = { swarm: 'snow', castle: 'highland', flag: 'dual_highland', bridge: 'bridge' };
    let terrain = opts.terrain ?? (themes[mode] ? { generated: themes[mode], seed: opts.seed || 1 } : 'flat');
    // 仅携带场地图纸的普通单挑合成分段场。试驾、多人和特殊目标按指定地形开局。
    if (opts.course && !mode && !opts.trial && allies.length === 1 && enemies.length === 1 && opts.frontGap == null) {
      terrain = SA.Terrain?.raceProfile(opts.course, terrain, opts.bounds, vehicleOf(allies[0]), vehicleOf(enemies[0])) || terrain;
    }
    // 特殊模式允许玩家自由更换地形，但模式目标必须始终存在。夺旗补上两面旗，
    // 单桥补上桥面和突破线，保留玩家选择的坡地、泥地或货箱数据。
    if (mode === 'flag' && typeof terrain === 'string') {
      const base = SA.TERRAINS[terrain] || {};
      terrain = { ...base, id: terrain, flags: [{ x: 390, side: 'p' }, { x: 890, side: 'e' }], dualHighland: true };
    } else if (mode === 'bridge' && typeof terrain === 'string') {
      const base = SA.TERRAINS[terrain] || {};
      terrain = {
        ...base,
        id: terrain,
        upper: base.upper?.length ? base.upper : [{ x0: 300, x1: 980, h: 76 }],
        ramps: base.ramps?.length ? base.ramps : [{ x0: 220, x1: 300, h: 76 }, { x0: 980, x1: 1060, h: 76 }],
        bridge: true,
        bridgeLine: base.bridgeLine ?? 250,
      };
    }
    return { mode, allies, enemies, terrain };
  }

  function supplyStart(s, stock) {
    if (!stock) return;
    s.bunker = (s.heatRate + s.supply) * 16;
    s.tank = s.waterMax;
    s.fuelFactor = Math.max(0.75, stock.coal);
    s.minWater = s.water = s.waterMax * Math.max(0.25, stock.water);
    if (s.water !== s.waterMax || s.fuelFactor !== 1) refresh(s);
    s.startSupply = s.supply;
  }
  const consumption = s => s.bunker ? { fuel: s.fuelUsed || 0, water: s.waterUsed || 0, bunker: s.bunker, tank: s.tank, coalMul: s.coalUseMul || 1, waterMul: s.waterUseMul || 1 } : null;

  // 长战把部署、火控和伤害留在本局。脚本只读世界坐标并发出部署指令，不另造战车或绕过实物战损。
  function vehicleBounds(s) {
    const [left, right] = span(s);
    let top = pivY(s), bottom = top;
    for (const p of s.frame.hull) top = Math.min(top, pivY(s) - p.h);
    return { left, right, top, bottom };
  }
  function placeVehicle(s, x) {
    const [l, r] = span(s);
    shiftSide(s, x - (l + r) / 2);
    enforceBounds(s);
    s.runningGear = s.lean = s.support = null;
    s.kw = 0; s.homeX = s.goalX = s.x;
    settle(s, 1);
  }
  // 只接通战斗副本上仍在原格的轮架。零耐久继续留在战损表，已脱落的空格没有抢修目标。
  function brokenTrack(s) {
    if (!s.thrown) return null;
    const row = SA.V.chassisRowOf(s.v);
    for (let c = 0; c < K.COLS; c++) {
      const cell = s.v.body[row][c];
      if (cell?.id !== 'track' || solidPart(s, cell)) continue;
      const frame = s.occ[row][c];
      if (frame?.cell === cell) return frame;
    }
    return null;
  }

  // 沿用驻锄的停车条件。单节断带时轮组已经撤下，仍可从贴地的残架下车。
  function repairRest(s) {
    return !s.turn && !B.turnRequested && !offWheels(s) && !s.tipAxis && !s.support?.air &&
      !s.airDuration && !s.submerged && Math.abs(s.vx) < 4;
  }

  // 只登记一次出勤或撤回意图。重复输入不会让同一人占用两个岗位。
  function requestRepair() {
    if (!canCommand()) return false;
    const s = B.p;
    if (s.repair) {
      if (s.repair.phase === 'back') return false;
      s.repair.recall = true;
      return true;
    }
    const target = brokenTrack(s);
    if (!target || !s.drivers || s.turn || B.turnRequested || offWheels(s)) return false;
    s.repair = { target, phase: 'wait', elapsed: 0 };
    return true;
  }

  // 取最后一个座位，先让出空闲岗，再从后往前临时调岗，主驾最后离车。
  function leaveCab(s) {
    const job = s.repair;
    if (job.phase !== 'wait') return;
    if (job.recall || s.dead || job.target !== brokenTrack(s)) { s.repair = null; return; }
    if (!repairRest(s)) return;
    reserveSeat(s, job);
    job.phase = 'out';
    updateStaff(s);
  }

  // 返程期间原舱也可能再次遭到破坏，按当前幸存舱位重排空席。
  function reserveSeat(s, job) {
    SA.V.each(s.v, (cell, r, c, layer) => {
      if (alive(cell) && SA.isCockpit(cell.id)) job.cab = { cell, r, c, layer };
    });
    job.seat = SA.driversOf(job.cab.cell.id) - 1;
  }

  function updateStaff(s) {
    s.drivers = Math.max(0, s.crewSize - (s.repair?.cab ? 1 : 0));
    s.copilots = Math.max(0, s.drivers - 1);
    const crew = planCrew(s);
    // 最后一人离车会截断旧扳机。归舱后只认玩家重新按下的那一次。
    if (s === B.p && !s.drivers && s.repair?.cab) {
      B.keys.fire = B.keys.tap = B.keys.space = B.keys.pointer = false;
      B.autoAim = s.fireHeld = s.release = false;
    }
    return crew;
  }

  // 伤害、推撞和清架均在完工前复核。当步中止后只走返舱，不把残余工时记入下一次。
  function advanceRepair(s, dt) {
    const job = s.repair;
    if (s.dead) { s.repair = null; return; }
    if (job.phase === 'wait') return;
    const { target } = job;
    if (job.phase !== 'back' && (job.recall || job.hit || !repairRest(s) ||
        !alive(job.cab.cell) || s.occ[target.r][target.c]?.cell !== target.cell)) {
      job.from = job.phase === 'out' ? job.elapsed / .5 : 1;
      job.phase = 'back';
      job.elapsed = 0;
    }
    if (!alive(job.cab.cell)) reserveSeat(s, job);
    job.elapsed += dt;
    if (job.phase === 'out' && job.elapsed + 1e-9 >= .5) {
      job.phase = 'work'; job.elapsed = 0;
    } else if (job.phase === 'work' && job.elapsed + 1e-9 >= 3) {
      (s.relinked ??= new WeakSet()).add(target.cell);
      job.phase = 'back'; job.from = 1; job.elapsed = 0;
      refresh(s);
      settle(s, 0);
    } else if (job.phase === 'back' && job.elapsed + 1e-9 >= .5) {
      s.repair = null;
      updateStaff(s);
    }
  }

  // 用同一份编制同时刷新界面与逐炮控制，组指定不改变装车顺序或手操选择。
  function planCrew(s) {
    const plan = SA.V.crewPlan(s.weapons, s.drivers, s.sel, s.v.weaponOrder, s.crewPriority);
    s.crewGroups = plan.crewGroups;
    s.coGroups = plan.autoGroups;
    return plan;
  }

  // 从空闲顺序提到前列。指定已满时，新的指派替换最后一个岗位。
  function assignGroup(id) {
    if (!canCommand()) return false;
    const s = B.p, priorities = s.crewPriority || [];
    if (priorities.includes(id)) s.crewPriority = priorities.filter(key => key !== id);
    else {
      if (s.copilots < 1 || id === s.sel || !s.weapons.some(w => w.group === id && !w.blocked)) return false;
      s.crewPriority = [id, ...priorities].slice(0, s.copilots);
    }
    planCrew(s);
    return true;
  }

  function canCommand() {
    return B && !B.p.dead && !B.done && !B.ending && !B.watching && !B.p.isAI && !B.intro &&
      !B.opening && !B.gunLesson && !B.pcLesson && !['raising', 'asked', 'accepted'].includes(B.surrender);
  }

  function setWingMode(mode) {
    if (!B?.wingman || B.wingman.dead || (B.convoy && !canCommand()) ||
        !['rush', 'guard', 'rear'].includes(mode)) return false;
    // 开局编队是初始姿态，不算玩家在途指令。主动换位再次按同一张卡才撤回。
    if (B.convoy) SA.Convoy.order(B, mode);
    else B.wingman.wingMode = mode;
    return true;
  }
  // 各模式共享的战斗上下文。这里不读存档、画布或输入设备，物理场景在本局建车前建立。
  function createBattle(options, scenario, { settings, speed, headless, trial }) {
    const primary = vehicleOf(scenario.allies[0]);
    const opponent = vehicleOf(scenario.enemies[0]);
    const challenge = scenario.mode && {
      mode: scenario.mode, respawnDelay: options.respawnDelay || 4,
      respawns: 0, limit: options.respawnLimit ?? 1, breakthrough: false, flag: { p: 0, e: 0 },
    };
    return {
      opts: settings, speed, headless, trial,
      pShift: frontShift(primary), eShift: frontShift(opponent), bounds: options.bounds || null,
      ter: makeTerrain(scenario.terrain, options), challenge: challenge || null,
      championship: championship(options),
      allies: [], enemies: [], losses: [], shots: [], mines: [], streams: [], mists: [],
      parts: [], texts: [], t: 0, shake: 0, ending: 0, done: false, hudT: 0, ramCd: 0, contact: false,
      keys: { left: false, right: false, fire: false, crouch: false, jump: false },
      cam: { x: 0, y: 0, z: 1, w: W, h: H }, aim: null, aimScreen: null,
    };
  }

  // 主车、僚机、对手与增援都从自己的新副本出发，一次性分开阵营、控制权、出生边和朝向。
  // 血量恢复与倍率须由调用者显式指定，不能在换边时重新猜测。
  function deploy({ vehicle, hpScale, restore, facing, spawnSide, ...driver }) {
    // 默认面朝场内。编队可让同侧车辆各自守住一个方向，不必更换阵营或修改炮组。
    const edge = spawnSide ?? (driver.side === 'p' ? 'left' : 'right');
    const heading = facing ?? (edge === 'left' ? 1 : -1);
    if (heading !== 1 && heading !== -1) throw new TypeError('车辆 facing 必须为 1 或 -1');
    const copy = SA.V.battleCopy(vehicle, hpScale, restore);
    const aligned = shiftVeh(copy, frontShift(vehicle));
    return makeSide({ ...driver, vehicle: aligned, spawnSide: edge, facing: heading });
  }

  function deployEnemy(entry) {
    const v = entry.vehicle || entry.v, stats = SA.StageCars.statMultipliers(entry.statMultipliers);
    if (!v || !Number.isFinite(entry.x)) throw Error('长场敌车缺少蓝图或有效世界坐标');
    const shift = frontShift(v);
    const s = deploy({
      vehicle: v, name: entry.name || v.name, isAI: true, aim: entry.aim ?? 0.8,
      x: entry.x - VW / 2, hpScale: (entry.hpMul || 1) * stats.hp, restore: true,
      multipliers: stats, side: 'e', spawnSide: entry.spawnSide, facing: entry.facing, index: B.enemies.length,
    });
    s.unitId = 'e' + s.index;
    if (B.gauntlet) { s.reportShift = shift; s.reportVehicle = v; }
    s.style = normalizeAiStyle(entry.style); s.boss = !!entry.boss; setTactic(s, entry.tactic);
    // 压轴车已随本场签位配置耐久、装甲预算与火力。保留驾驶舱破盾过程，不再叠一轮单挑首领倍率。
    if (s.boss && !B.gauntlet) applyBossProfile(s, entry);
    placeVehicle(s, entry.x);
    B.enemies.push(s); B.mobSystem.attach(s, entry.escortSpawns);
    if (B.e?.reserve || B.e?.dead || s.boss) { B.e = s; B.eShift = shift; }
    return s;
  }
  // 平地测试仍无折线点集，轻弹直接与车体扫掠。长场共用炮弹对墙、闸、顶盖和车体的最早接触。
  function mobSweep(x, y, X, Y, r, cars) {
    if (sweptTerrain()) return sweep(x, y, X, Y, r, cars);
    let hit = null;
    for (const car of cars) hit = hullSweep(car, x, y, X, Y, r, false, hit);
    return hit;
  }
  function initLongBattle(opts, allyEntries, enemyEntries) {
    if (!opts.gauntlet && !opts.mobs && !opts.wingman &&
        !enemyEntries.some(e => e?.escortSpawns || e?.spawnSide || e?.x != null)) return;
    B.allies.forEach((s, i) => {
      s.unitId = 'p' + i;
      if (Number.isFinite(allyEntries[i].x)) placeVehicle(s, allyEntries[i].x);
    });
    if (B.allies[1] && opts.wingman && allyEntries[1].wingman) {
      B.wingman = B.allies[1];
      if (!setWingMode(opts.wingMode)) setWingMode('guard');
    }
    const bridge = B.bridge = {
      damage: (s, hit, amount) => damage(s, null, hit, amount),
      heat: (s, degrees) => { s.heat = Math.max(0, s.heat + degrees * s.heatCapacity); },
      bounds: vehicleBounds, groundAt, hpFrac, canDrive, random: () => random(), emit, place: placeVehicle, shiftSide,
      modBox, boxTime, sweep: mobSweep, muzzle, aimAngle, launch, refresh, alertRange,
      modCenter, offWheels, isFurnace, shotHeat,
      blocked: (x, y, X, Y) => sweptTerrain() && !!terrainSweep(B.ter, x, y, X, Y),
      spawnEnemy: deployEnemy, spawnMob: spec => B.mobSystem.spawn(spec),
    };
    if (B.wingman && !opts.gauntlet) SA.Convoy.deploy(B, bridge);
    B.mobSystem = SA.BattleMobs.create(B, bridge, opts.gauntlet || opts);
    if (opts.gauntlet) {
      // 旧视图使用 B.e 存放对手名牌和入口预览。首幕保留只读参照，实体、射线和判胜只认在场阵列。
      B.e.reserve = true; B.enemies.length = 0;
      B.gauntlet = { pending: true, quiet: false, limit: 125 };
      SA.Gauntlet.init(B, opts.gauntlet, bridge);
      camera(1);
    } else B.enemies.forEach((s, i) => {
      const entry = enemyEntries[i];
      s.unitId = 'e' + i;
      if (Number.isFinite(entry.x) || entry.spawnSide === 'left') {
        placeVehicle(s, entry.x ?? span(B.p)[0] - 370 - (span(s)[1] - span(s)[0]) / 2);
      }
      B.mobSystem.attach(s, entry.escortSpawns);
    });
    for (const spec of opts.mobs || []) bridge.spawnMob(spec);
  }

  // 僚机用本车射界筛选目标。护背位跟随车尾，殿后位进一步拉开齐射距离，前冲位主动越过主车清障。
  function convoyAim(s, automatic) {
    const selected = s.weapons.find(w => !w.blocked && weaponGroup(w) === s.sel);
    const point = selected && B.mobSystem.aim(s, selected, 'main');
    if (point || !automatic) return point;
    for (const w of s.weapons) {
      if (w.blocked || w === selected || SA.V.autoDefendOf(w.cell)) continue;
      const pt = B.mobSystem.aim(s, w, 'main');
      if (pt) { s.sel = weaponGroup(w); return pt; }
    }
    return null;
  }

  // 编队齐射时让僚机掩护步兵线，主车优先压制已进射界的整车。
  // 贴身引信和空袭保留紧急插队。手动扳机、单车与选定炮组都不由编队换目标。
  function automaticPoint(dt) {
    const car = B.p;
    const all = B.fireMode === 'all';
    const mob = B.mobSystem && convoyAim(car, all);
    const enemy = targetVehicle(car);
    if (!mob) return autoTrigger(car, enemy, dt);
    if (!all || !B.gauntlet || !B.wingman || B.wingman.dead || !enemy || mob.urgent) return mob;
    const target = autoTrigger(car, enemy, dt);
    if (!target) return mob;
    for (const gun of car.weapons) {
      if (gun.blocked || weaponGroup(gun) !== car.sel || SA.V.autoDefendOf(gun.cell)) continue;
      const aim = aimAngle(car, gun, target[0], target[1]);
      if (aim.reach && !aim.over && !aim.behind && (!gun.m.range || inGunRange(car, gun, target))) return target;
    }
    return mob;
  }

  function convoyAI(s, dt) {
    if (s.dead) return;
    const o = targetVehicle(s);
    s.mobAim = null;
    if (o && !o.dead && !B.gauntlet?.quiet) ai(s, o, dt);
    else {
      s.fireHeld = false; s.target = null; s.retarget = 0;
      s.hold = s.heat > (s.hold ? 0.56 : 0.84) * s.heatMax;
      // 单车推进要留出瞄准和清场时间。按剩余路程与幕首约定的交战区行驶，真人油门仍完全自由。
      const g = B.gauntlet;
      s.dir = g && s.pivX < g.start + (g.end - g.start) * (g.act === 0 ? 0.38 : g.quiet ? 0.78 : 0.66) ? 1 : 0;
      // 护背枪由独立哨戒接管，主驾驶在空档恢复指向前方的常规主炮。
      const main = s.weapons.find(w => !w.blocked && !SA.V.autoDefendOf(w.cell));
      if (main && SA.V.autoDefendOf(s.weapons.find(w => weaponGroup(w) === s.sel)?.cell)) s.sel = weaponGroup(main);
    }
    if (!B.gauntlet?.quiet) {
      const point = convoyAim(s, true);
      if (point && (s.wingMode || !o || o.dead || point.urgent || Math.abs(point[0] - s.pivX) < Math.abs(o.pivX - s.pivX))) {
        s.mobAim = point; s.fireHeld = !s.hold;
      }
      // 直射车贴锅后往往压不下炮口。退到锅沿能进射界的距离，仍按侧甲结算，不冒充锅口命中。
      if (B.gauntlet && !s.wingMode) {
        const nose = span(s)[1], hazard = B.mobs.find(m => !m.dead && m.x >= nose && m.x - nose < 220 &&
          (m.kind === 'cauldron' || m.kind === 'steam_imp'));
        if (hazard?.kind === 'steam_imp') s.dir = 1;
        else if (hazard && !s.weapons.some(w => !w.blocked && w.m.indirect)) s.dir = hazard.x - nose < 135 ? -1 : 0;
      }
    }
    if (s === B.wingman) SA.Convoy.steer(B, dt);
  }

  function startState(opts) {
    SA.go('battle');
    // 试驾车只在本场作为主车，正式比赛的阵容由已经校验的签位决定。
    const trial = opts.mode === 'friendly' && (!SA.RELEASE || opts.openingDuel) ? opts.trial : null;
    const defaultVehicle = trial?.vehicle || (opts.mode === 'friendly' && opts.sandboxVehicle) || opts.allies?.[0]?.vehicle || opts.allies?.[0]?.v || opts.allies?.[0] || SA.S?.d?.vehicle;
    const scenario = challengeEntries(opts, defaultVehicle, opts.enemyVehicle);
    const allyEntries = scenario.allies, enemyEntries = scenario.enemies;
    if (trial) random = seededRandom(trial.seed);
    B = createBattle(opts, scenario, { settings: opts, speed: view ? view.gameSpeed() : 1, headless: false, trial });
    if (opts.commercial || opts.qualifier != null) B.ram = { damage: 0, peak: 0, broken: 0, track: false, forced: false };
    if (!trial && ['campaign', 'side', 'tournament'].includes(opts.mode)) B.dealtParts = new Map();
    // 平地对照只借试验场的边界与出生距离，不参与新地形的物理和贴图。
    const field = trial?.terrainTest && opts.terrain === 'flat' ? SA.Terrain.create('quarry', W / 2, GROUND) : B.ter;
    B.bounds ||= field.bounds || null;
    const halfGap = (opts.frontGap ?? field.frontGap ?? 400) / 2;
    const pX = W / 2 - halfGap - PADX - K.COLS * C, eX = W / 2 + halfGap - PADX;
    allyEntries.forEach((entry, index) => {
      const vehicle = vehicleOf(entry);
      const side = deploy({
        vehicle, name: entry?.name || vehicle.name, isAI: index > 0, aim: 1,
        x: pX - index * (VW + C), hpScale: 1, restore: opts.mode === 'friendly',
        multipliers: entry?.statMultipliers, side: 'p', spawnSide: entry?.spawnSide, facing: entry?.facing, index,
      });
      side.blueprint = entry?.blueprint || null;
      if (opts.mode !== 'friendly' && !entry?.wingman) supplyStart(side, SA.S.supplies?.());
      if (index === 0 && trial) side.sel = trial.selected;
      B.allies.push(side);
    });
    enemyEntries.forEach((entry, index) => {
      const vehicle = vehicleOf(entry);
      const stats = SA.StageCars.statMultipliers(entry?.statMultipliers || (index === 0 ? opts.statMultipliers : null));
      const side = deploy({
        vehicle, name: entry?.name || (index === 0 ? opts.enemyName : vehicle.name), isAI: true, aim: opts.aim || 0.9,
        x: eX + index * (VW + C), hpScale: (opts.hpMul || 1) * stats.hp, restore: true,
        multipliers: stats, side: 'e', spawnSide: entry?.spawnSide, facing: entry?.facing, index,
      });
      side.style = normalizeAiStyle(entry?.style || (index === 0 ? opts.style : null));
      setTactic(side, entry?.tactic || (index === 0 ? opts.tactic : null)); side.boss = !!(entry?.boss || (index === 0 && opts.boss));
      if (side.boss && !opts.openingDuel) applyBossProfile(side, opts);
      B.enemies.push(side);
    });
    B.p = B.allies[0]; B.e = B.enemies[0];
    initLongBattle(opts, allyEntries, enemyEntries);
    if (opts.openingDuel && trial) {
      B.opening = { heavyShots: 0, lesson: 'move', startX: B.p.x };
      B.releaseOnly = true;
      B.e.sel = 'cannon_giant'; B.e.hold = true;
      SA.V.each(B.p.v, (cell, r, c, layer) => { if (cell.id === 'plate' && !B.opening.roof) B.opening.roof = { layer, r, c }; });
    }
    return B;
  }

  function start(opts) {
    if (opts?.freeArena && (SA.RELEASE || !SA.FreeArena || opts.mode !== 'friendly')) return false;
    if (opts?.mode === 'route') return false; // 已退役的入口不得进入普通对战。
    // 额外挑战只允许手动选择已经开放的关卡，拒绝旧版自动遭遇请求。
    if (opts?.mode === 'side' && !SA.Side?.canStart(opts)) return false;
    // 资格赛不借用原关卡编号。正式入口与结算都校验签位，冠军预览不能绕过海选。
    if (opts?.mode === 'campaign' && !opts.openingDuel) {
      if (opts.gauntlet) {
        if (!SA.S.gauntletTicket(opts)) return false;
      } else if (opts.commercial) {
        if (!SA.S.commercialTicket(opts)) return false;
      } else if (opts.qualifier != null) {
        // 回顾只认已胜签，允许出线后重赛。首战还必须对应当前海选轮次。
        const d = SA.S.d, q = d.camp.qualifiers, ticket = d.qualifierTicket;
        if (!q || !ticket || ticket.contract !== d.battles || opts.contract !== d.battles ||
            opts.stageKey !== 'qualifier:' + ticket.round || opts.qualifier !== ticket.draw ||
            !!opts.replay !== !!ticket.replay) return false;
        if (ticket.replay) {
          if (q.history?.[ticket.round]?.draw !== ticket.draw) return false;
        } else if (SA.Camp.crownWins() !== 3 || SA.Camp.qualified() || ticket.round !== q.wins ||
                   q.draws[q.wins] !== ticket.draw) return false;
      } else if (opts.honorExtra) {
        // 扩展荣誉赛（传奇名车/奇观车）使用 honor:* 键值，正式版同样按规则表校验放行。
        const key = String(opts.stageKey || '');
        const spec = (SA.RULES.league?.honorExtras || []).find(x => 'honor:' + x.id === key);
        if (!spec) return false;
      } else {
        const key = /^(\d+),(\d+)$/.exec(String(opts.stageKey || ''));
        if (SA.RELEASE && (!key || !SA.Camp.stage(+key[1], +key[2]))) return false;
        if (key && SA.CAMPAIGN[+key[1]]?.stages[+key[2]]?.challenge.number === 6 && !SA.Camp.qualified()) return false;
      }
    }
    if (!view) throw new Error(SA.Config.text("battle_282b507870d1"));
    random = seededRandom(Math.random() * 4294967296);
    view.start(opts);
  }

  // 真人战报与连续通关测试共用击破口径。只复制结算需要的字段，不把战斗中的实物引用带出本局。
  function damageReport(report) {
    return report?.size ? Array.from(report, ([cell, part]) =>
      ({ ...part, id: cell.id, hp: cell.hp, max: SA.V.maxHp(cell) })).sort((a, b) => b.damage - a.damage) : [];
  }

  // 同场只记一件，先看翻车的主要推力，再看贯穿。无伤速胜按实战停表时间判定。
  function reportMoment() {
    const { p, e } = B;
    if (B.retreated) return null;
    if (p.events.tipped && p.recoilLift > Math.max(p.scoopLift || 0, p.impactLift || 0)) return 'recoil';
    if (e.events.tipped && e.scoopLift > (e.recoilLift || 0)) return 'scoop';
    if (B.pierced) return 'pierce';
    if (!B.draw && !p.dead && e.dead && p.taken === 0 && p.dealt > 0 && (B.resultTime ?? B.t) <= 12) return 'clean';
    return null;
  }

  // 主车失能直接结束突围与护卫。其余多车局允许僚机继续，挑战模式以自身目标为准。
  function winningSide(allies, enemies) {
    if (B.challenge?.winner) return B.challenge.winner;
    if (B.draw) return 'draw';
    if ((B.gauntlet || B.wingman) && B.p.dead) return 'e';
    const playerAlive = B.gauntlet || B.wingman ? !B.p.dead : allies.some(car => !car.dead);
    const enemyAlive = enemies.some(car => !car.dead);
    if (playerAlive === enemyAlive) return 'draw';
    return playerAlive ? 'p' : 'e';
  }

  // 夹击车可能比压轴活得久。取最后失能的对手，不能把僚机先前的损坏记成最后一击。
  function defeatedCar(winner, allies, enemies) {
    if (winner !== 'p') return allies.find(car => car.dead) || allies[0];
    if (!B.gauntlet) return enemies.find(car => car.dead) || enemies[0];
    return enemies.reduce((last, car) => car.failureAt >= last.failureAt ? car : last);
  }

  // 战报的事件统计和末帧状态使用固定字段，不持有武器、画笔或车辆内部的引用。
  function reportEvents(car) {
    return {
      ...car.events,
      maxHeat: car.maxHeat,
      heatMax: car.heatMax,
      minWater: car.minWater,
      failureType: car.failureType,
      failureAt: car.failureAt,
      firstWaterEmptyAt: car.firstWaterEmptyAt,
      firstHeatMaxAt: car.firstHeatMaxAt,
      fireHeldAtFailure: car.fireHeldAtFailure,
      holdAtFailure: car.holdAtFailure,
      ventAtFailure: car.ventAtFailure,
      holdSeconds: car.holdSeconds,
      fireHeldSeconds: car.fireHeldSeconds,
      ventCount: car.ventCount,
    };
  }

  function reportState(car) {
    return {
      x: car.x, hp: hpFrac(car), heat: car.heat, water: car.water,
      cells: cellTelemetry(car.v),
    };
  }

  function carSummary(car) {
    return { name: car.name, x: car.x, dead: car.dead, dealt: car.dealt, taken: car.taken };
  }

  function sideSummary(car) {
    return { ...carSummary(car), hp: hpFrac(car), events: car.events };
  }

  function finish() {
    if (!B || B.done) return;
    B.done = true;
    clearRepair();
    B.moment = reportMoment();
    const allies = B.allies || [B.p].filter(Boolean);
    const enemies = B.enemies || [B.e].filter(Boolean);
    const winner = winningSide(allies, enemies);
    const reasonSide = defeatedCar(winner, allies, enemies);
    if (B.headless) {
      const { gauntlet, challenge } = B;
      B.result = {
        winner,
        ...(B.mobStats && { mobStats: B.mobStats, completed: true }),
        ...(gauntlet && { expired: !!gauntlet.expired, progress: gauntlet.progress, act: gauntlet.act }),
        t: B.t,
        reason: B.draw || reasonSide?.reason || '',
        pDealt: teamDamage(B.p),
        eDealt: teamDamage(B.e),
        effectStats: { p: B.p.effects, e: B.e.effects },
        events: { p: reportEvents(B.p), e: reportEvents(B.e) },
        state: { p: reportState(B.p), e: reportState(B.e) },
        allies: allies.map(sideSummary),
        enemies: enemies.map(sideSummary),
        ...(challenge && {
          challenge: {
            mode: challenge.mode,
            winner: challenge.winner || null,
            respawns: challenge.respawns,
            limit: challenge.limit,
            breakthrough: !!challenge.breakthrough,
            flag: { ...challenge.flag },
          },
        }),
        ...(B.telemetry && { telemetry: B.telemetry }),
        metrics: { ...B.metrics },
        timeout: B.timeout || null,
        ...(B.aiStats && { aiStats: B.aiStats }),
      };
      return;
    }
    if (view) view.teardown();
    const draw = !!B.draw;
    const win = !draw && winner === 'p';
    // 试验车不进入常规结算和真人战绩，正式账本保持原样。
    if (B.opening) { view?.finishOpening(); return; }
    if (B.trial || (B.opts.mode === 'friendly' && B.opts.sandboxVehicle)) { view?.presentTrial(win, draw); return; }
    if (win && B.opts.mode !== 'friendly' && !B.opts.freeArena) SA.S.Blueprints.remember(SA.S.d.vehicle);
    let flawless = true;
    SA.V.each(B.p.v, (cell) => { if (SA.isCockpit(cell.id) && cell.hp < SA.V.maxHp(cell)) flawless = false; });
    // 缴获仍只看存活实物。复盘使用独立的终场读数，也能查没被玩家直接打伤的炮。
    const survivors = [], enemyGuns = [], enemyVehicles = {};
    const report = (!win || B.gauntlet || B.opts.commercial || B.opts.qualifier != null) && B.dealtParts;
    const uniqueLoot = Array.isArray(B.opts.uniqueLoot) ? B.opts.uniqueLoot : [];
    // 战报只读取真实入场的图纸。候场车没有可供复盘的枪，突围对手也不进入单挑缴获池。
    for (const foe of B.gauntlet ? enemies : [B.e]) {
      if (B.gauntlet) enemyVehicles[foe.unitId] = { vehicle: foe.reportVehicle, facesRight: facesRight(foe) };
      SA.V.each(foe.v, (cell, r, c, layer) => {
        if (report && SA.isGun(cell.id)) {
          const hit = report.get(cell) || B.fallenGuns?.get(cell);
          enemyGuns.push({ layer, r, c: c - (foe.reportShift ?? B.eShift), damage: 0, ...hit,
            ...(B.gauntlet && { unit: foe.unitId }), id: cell.id, hp: cell.hp, max: SA.V.maxHp(cell) });
        }
        if (B.gauntlet || cell.hp <= 0) return;
        const unique = uniqueLoot.find(item => item.id === cell.id && (!cell.unique || (item.key || item.id) === cell.unique)) || SA.uniqueRule(cell);
        survivors.push({ id: cell.id, mt: cell.mt || 1, ...(cell.look ? { look: cell.look } : {}), ...(unique ? { unique: SA.rewardRule({ ...unique, id: cell.id }) } : {}) });
      });
    }
    // 先标出剩余耐久最低的在车枪炮，随后是已经失去的枪炮。并存的主体与侧挂分别保留。
    enemyGuns.sort((a, b) => (a.hp <= 0) - (b.hp <= 0) || a.hp - b.hp);
    // 真人记录只保存一局的聚合指标，供 P8 校准代理 AI；不写逐帧数据，也不记录友谊赛以外的隐私信息。
    const humanId = recordHumanBattle({
      terrain: B.opts.terrain || 'flat', outcome: draw ? 'draw' : win ? 'p' : 'e', time: B.resultTime ?? B.t,
      events: B.p.events, metrics: B.metrics, maxHeat: B.p.maxHeat, heatMax: B.p.heatMax, minWater: B.p.minWater,
      pDealt: B.p.dealt, pTaken: B.p.taken,
    });
    const victorTarget = B.gauntlet && win ? reasonSide : B.e;
    if (view) view.presentResult({
      // 结算规则和结果弹窗都读取顶层 replay；漏传会把重打胜利误当成当前关卡首次通关。
      mode: B.opts.mode, replay: !!B.opts.replay, opts: B.opts, win, draw, prize: B.opts.prize || 0, enemyName: victorTarget.name,
      consumption: consumption(B.p),
      reason: draw ? B.draw : win ? SA.Config.text('battle_opponent_result', victorTarget.name, victorTarget.reason) : SA.Config.text("battle_31229846c96d", `${B.p.name}`, `${B.p.reason}`), surrendered: win && B.surrender === 'accepted',
      playerVehicle: shiftVeh(B.p.v, -B.pShift), losses: B.losses, survivors, dealt: B.p.dealt, taken: B.p.taken, time: B.resultTime ?? B.t, flawless: win && flawless,
      // 商业试车胜利后也能查实伤，其他首胜的票面仍留给奖品。这份图纸不写入存档。
      enemyGuns, ...(B.gauntlet && { enemyVehicles }),
      dealtParts: damageReport(report),
      // 传给战报的分数以停表时为准，终局举旗和战后维修均不再参与计分。
      timeout: B.timeout || null,
      heatStop: B.heatStop, noOverheat: win && (B.p.maxHeat || 0) < B.p.heatMax, retreated: !!B.retreated, ram: B.ram, toppled: !!B.e.events.tipped, moment: B.moment,
      humanId,   // 真人记录的 id：结算弹窗的一键评价按钮用它调 SA.HUMAN_BATTLES.feedback
    });
  }

  // 与 tools/ai-calibration.js 共用 steam_arena_human_battles_v1 协议。
  // localStorage 失败（隐私模式或容量不足）时不影响战斗结算。
  function recordHumanBattle(input) {
    if (SA.S.previewOnly) return;
    const KEY = 'steam_arena_human_battles_v1', MAX = 200, LIMIT = 1024 * 1024;
    try {
      const raw = localStorage.getItem(KEY), old = raw ? JSON.parse(raw) : {}, rows = Array.isArray(old.records) ? old.records : [];
      const fire = input.events?.fire || 0, hit = input.events?.hit || 0, charged = input.events?.chargedHit || 0, t = Math.max(0, input.time || 0);
      const id = `${Date.now()}-${rows.length}`;
      rows.push({ version: 1, id, at: new Date().toISOString(), terrain: input.terrain,
        outcome: input.outcome, time: t, shots: fire, hits: hit, ricochets: input.events?.ricochet || 0, chargedHits: charged,
        hitRate: fire ? hit / fire : 0, chargedRate: fire ? charged / fire : 0,
        closeRate: t ? (input.metrics?.nearTime || 0) / t : 0, farRate: t ? (input.metrics?.farTime || 0) / t : 0,
        noEngageRate: t ? (input.metrics?.noEngageTime || 0) / t : 0, maxHeat: input.maxHeat || 0, heatMax: input.heatMax || 0,
        minWater: input.minWater || 0, damageDealt: input.pDealt || 0, damageTaken: input.pTaken || 0, feedback: null });
      let kept = rows.slice(-MAX), encoded = () => JSON.stringify({ version: 1, records: kept });
      while (kept.length > 1 && encoded().length > LIMIT) kept.shift();
      localStorage.setItem(KEY, encoded());
      // 给开发者面板 / Opus 的评价按钮一个无样式数据接口；按钮呈现不在这里实现。
      SA.HUMAN_BATTLES = SA.HUMAN_BATTLES || {
        exportJson() { return localStorage.getItem(KEY) || JSON.stringify({ version: 1, records: [] }); },
        feedback(id, value) {
          const raw = localStorage.getItem(KEY), payload = raw ? JSON.parse(raw) : { version: 1, records: [] };
          const row = payload.records.find(item => item.id === id);
          const key = ["battle_21c3183d825b", "battle_43932aa17701", "battle_c42008a148a6"].find(key => SA.Config.text(key) === value);
          if (!row || !key) return false;
          // 评价文字可翻译，校准记录仍按原中文协议保存，避免换语言后拆成两种类别。
          row.feedback = SA.I18n?.sourceText(key) ?? value; localStorage.setItem(KEY, JSON.stringify(payload)); return true;
        },
        clear() { localStorage.removeItem(KEY); },
      };
      return id;
    } catch (e) { return null; /* 记录失败不应阻断战斗结算 */ }
  }

  // ---------- 无画面模拟（tools/sim.html 数值自测用）----------
  // 两边都交给 AI。到达离线观察上限仍未分胜负的场次返回 open，不计平局或胜负。
  // o = { p: 载具, e: 载具, pAim, eAim, pStyle, eStyle, eBoss, terrain, dt, seed }
  function simulate(o) {
    const keep = B;
    const previousRandom = random;
    // 关卡解析、车辆复制和地图初始化也可能拒绝输入。无论在哪一步退出，都归还原战斗和随机流。
    try {
      random = o?.seed != null ? seededRandom(o.seed) : Math.random;
      return runSimulation(o);
    } finally {
      B = keep;
      random = previousRandom;
    }
  }

  // 无画面批测与可视预览调用同一个初始化过程，脚本回调只由内部工具安装。
  function beginSimulation(o) {
    const scenario = challengeEntries(o, o.p, o.e);
    const { allies: allyEntries, enemies: enemyEntries } = scenario;
    B = createBattle(o, scenario, {
      settings: { mode: 'sim', openingAim: o.openingAim }, speed: 1, headless: true, trial: null,
    });
    B.mirror = !!o.mirror;
    B.bounds ||= B.ter.bounds || null;
    B.metrics = { distanceSum: 0, samples: 0, nearTime: 0, farTime: 0, noEngageTime: 0 };
    if (o.telemetry) {
      const travel = () => ({ distance: 0, speedIntegral: 0 });
      B.telemetry = { p: travel(), e: travel(), seconds: 0 };
    }
    if (o.aiStats) {
      const counters = () => ({
        shots: 0, fireIntent: 0, advance: 0, retreat: 0, evade: 0, counter: 0, burst: 0, chase: 0, targets: {},
      });
      B.aiStats = { p: counters(), e: counters() };
    }
    if (o.raceReport) {
      B.dealtParts = new Map();
      B.ram = { damage: 0, peak: 0, broken: 0, track: false, forced: false };
    }
    const profileAim = Number.isFinite(o.aiProfile?.aim) ? o.aiProfile.aim : null;
    const halfGap = (o.frontGap ?? B.ter.frontGap ?? 400) / 2;

    // 矩阵双方用同一部署流程。战役档位和阵容倍率随车换边，补给只由明确指定的左队消耗。
    function team(entries, side) {
      const ally = side === 'p';
      const roster = ally ? B.allies : B.enemies;
      const formation = ally ? W / 2 - halfGap - PADX - K.COLS * C : W / 2 + halfGap - PADX;
      const stageKey = (ally ? o.pStageKey : o.eStageKey) ?? o.stageKey;
      const primary = ally
        ? { multipliers: o.pStatMultipliers, style: o.pStyle, aim: o.pAim, boss: o.pBoss, tactic: o.pTactic }
        : { multipliers: o.eStatMultipliers, style: o.eStyle, aim: o.eAim, boss: o.eBoss, tactic: o.eTactic };
      entries.forEach((entry, index) => {
        const stats = SA.StageCars.statMultipliers(entry?.statMultipliers || (index === 0 ? primary.multipliers : null));
        const car = deploy({
          vehicle: vehicleOf(entry), name: entry?.name || (ally ? 'A' : 'B'),
          isAI: true, aim: profileAim ?? primary.aim ?? 0.8, x: formation + (ally ? -index : index) * (VW + C),
          hpScale: stats.hp, restore: true, multipliers: stats,
          side, spawnSide: entry?.spawnSide, facing: entry?.facing, index,
        });
        car.style = normalizeAiStyle(entry?.style || (index === 0 ? primary.style : null));
        car.aiProfile = o.aiProfile || null;
        car.boss = !!(entry?.boss || (index === 0 && primary.boss));
        if (ally) supplyStart(car, o.supplies);
        setTactic(car, entry?.tactic || (index === 0 ? primary.tactic : null));
        if (car.boss) applyBossProfile(car, { ...o, stageKey });
        roster.push(car);
      });
    }

    team(allyEntries, 'p');
    team(enemyEntries, 'e');
    B.p = B.allies[0];
    B.e = B.enemies[0];
    if (o.onEvent) {
      B.onEvent = o.onEvent;
      reportSystems(B.p);
      reportSystems(B.e);
    }
    initLongBattle(o, allyEntries, enemyEntries);
    const dt = B.ter?.points || B.mobSystem ? 1 / 60 : (o.dt || 1 / 30);
    let limit = K.BATTLE_TIME + 10;
    if (B.championship) limit = 3600;
    if (B.gauntlet) limit = (B.gauntlet.limit || 125) + 10;
    return { dt, limit };
  }

  function runSimulation(o) {
    const { dt, limit } = beginSimulation(o);
    const observe = !SA.RELEASE && o.onStep;
    while (!B.done && B.t < limit) {
      step(dt);
      if (observe) observe(B);
    }
    return simulationReport(o);
  }

  // 离线整局与分帧预览只在终止时各生成一次完整报告。到达观察上限也须返回可比较的状态。
  function simulationReport(options) {
    if (!B.result) {
      return {
        ...(B.mobStats && { mobStats: B.mobStats, completed: false }),
        winner: B.championship || B.gauntlet ? 'open' : 'draw',
        t: B.t,
        reason: SA.Config.text("battle_e512cf016f96"),
        pDealt: teamDamage(B.p),
        eDealt: teamDamage(B.e),
        effectStats: { p: B.p.effects, e: B.e.effects },
        events: { p: B.p.events, e: B.e.events },
        allies: (B.allies || [B.p]).map(carSummary),
        enemies: (B.enemies || [B.e]).map(carSummary),
        metrics: { ...B.metrics },
        ...(B.aiStats && { aiStats: B.aiStats }),
      };
    }
    // 连续通关测试可回收原坐标的实战车体，让正式结算处理战损。
    if (options.returnVehicle) B.result.playerVehicle = shiftVeh(B.p.v, -B.pShift);
    if (options.supplies) B.result.consumption = consumption(B.p);
    if (options.raceReport) {
      B.result.ram = B.ram;
      B.result.dealtParts = damageReport(B.dealtParts);
    }
    return B.result;
  }

  // 仅开发侧手操预览使用。消费屏幕坐标和动作快照，与正式战斗共用下一步的瞄准、
  // 刹车和掉头规则。拒绝外部对象直接替换按键表、驾驶员、阵营或射界。
  function previewInput(input) {
    const keys = B.keys;
    const pilot = B.p;
    keys.left = input.left === true;
    keys.right = input.right === true;
    keys.jump = input.jump === true;
    keys.crouch = input.crouch === true;
    keys.fire = input.fire === true;
    keys.tap = input.tap === true;
    if (Number.isFinite(input.x) && Number.isFinite(input.y)) {
      B.aimScreen = [clamp(input.x, 0, W), clamp(input.y, 0, H)];
    } else if (keys.fire || keys.tap) {
      B.aimScreen = [W * 0.72, H * 0.62];
    } else {
      B.aimScreen = null;
    }
    // 一帧内可以连续切换两次。保留动作顺序，不用一个布尔位吞掉第二次按下。
    for (const action of input.actions || []) {
      if (action === 'turn') requestTurn();
      if (action === 'next' && !B.ending) {
        const start = pilot.groups.indexOf(pilot.sel);
        for (let offset = 1; offset < pilot.groups.length; offset++) {
          const group = pilot.groups[(start + offset) % pilot.groups.length];
          if (!pilot.weapons.some(gun => weaponGroup(gun) === group && !gun.blocked)) continue;
          pilot.sel = group;
          break;
        }
      }
      if (action === 'auto' || action === 'all' || action === 'hold') {
        B.fireMode = B.fireMode === action ? null : action;
        pilot.fireHeld = false;
        pilot.release = false;
      }
    }
    // 取消捕获、失焦和换窗口不视为松开扳机，不补发蓄力弹。
    if (input.cancel) {
      pilot.fireHeld = false;
      pilot.release = false;
      keys.tap = false;
    }
  }

  // 可视预览每次只借用一个固定步的上下文。场外保留自己的随机流、物理状态和画笔，
  // 从不初始化真人界面、读取奖励或调用正式结算，渲染出错也会归还原局。
  function playback(options) {
    let state;
    let renderer;
    const stream = seededRandom(options.seed);
    function within(action) {
      const previousState = B;
      const previousRandom = random;
      try {
        B = state;
        random = stream;
        return action();
      } finally {
        B = previousState;
        random = previousRandom;
      }
    }
    const { dt, limit } = within(() => {
      const timing = beginSimulation(options);
      state = B;
      state.presentation = [];
      if (options.manual === true) {
        // 装配依旧来自隔离副本。只交出驾驶权，不授予主存档的升级和技能。
        state.p.isAI = false;
        camera(1);
      }
      return timing;
    });
    const ended = () => state.done || state.t >= limit;
    return Object.freeze({
      dt,
      get done() { return ended(); },
      get result() { return state.result; },
      get state() { return state; },
      get hitStop() { return renderer?.pause || 0; },
      attach(canvas) {
        renderer?.dispose();
        renderer = within(() => SA.BattleView.create(viewApi).preview(canvas));
      },
      step(input) {
        if (ended()) return;
        within(() => {
          if (options.manual === true) previewInput(input || {});
          state.presentation.length = 0;
          // 预览独立记录弹迹，不借用真人对局的画笔。未挂载画布时不采样。
          step(dt, renderer?.traceShot);
          if (ended()) state.result = simulationReport(options);
          renderer?.consume();
        });
      },
      draw() {
        if (renderer) within(renderer.draw);
      },
      dispose() {
        renderer?.dispose();
        renderer = null;
      },
    });
  }

  // 调试：预览环境里 rAF 可能不跑，可手动推进
  const debug = {
    playback, canTurn, requestTurn,
    // 隔离回放复用正式种子算法，不改全局随机源。正常开战仍在 start() 重新抽取本局种子。
    startSeeded(opts, seed) { random = seededRandom(seed); return startState(opts); },
    canJump(side = 'p') { return canJump(side === 'e' ? B.e : B.p); },
    targetAt(side, x, y) { return targetAt(side === 'e' ? B.e : B.p, x, y); },
    muzzle(side = 'p', index = 0) { const s = side === 'e' ? B.e : B.p; return muzzle(s, s.weapons[index]); },
    damage(side, r, c, layer = 'body', amount = 1) { const s = side === 'e' ? B.e : B.p; damage(s, null, { layer, r, c }, amount); }, // 单位检查用真实受击与刷新路径。
    step(sec = 1) { for (let i = 0; i < sec * 60; i++) { if (B.done) break; step(1 / 60); } if (view) { view.draw(); view.hudTick(1); } return { t: B.t, px: B.p.x, ex: B.e?.x ?? null, pv: B.p.vx, ev: B.e?.vx ?? null, ph: B.p.heat, eh: B.e?.heat ?? null, pd: B.p.dead, ed: B.e?.dead ?? null }; },
    get B() { return B; },
    // 试驾回放只设置开局车位；姿态、射界和飞行使用实战函数，测试不另算弹道。
    place(side, x, index = 0) {
      const s = (side === 'e' ? B.enemies : B.allies)[index];
      shiftSide(s, x - s.pivX);
      s.runningGear = s.lean = s.support = null;
      s.kw = 0;
      settle(s, 1);
      camera(1);
    },
    sweep(x, y, X, Y, radius, side, water = false) {
      return sweep(x, y, X, Y, radius, side ? B[side] : null, water);
    },
    trace(side, index, x, y) {
      const s = side === 'e' ? B.e : B.p, o = s === B.p ? B.e : B.p, w = s.weapons[index];
      const aim = aimAngle(s, w, x, y);
      return { aim, ...predict(s, o, w, aim.a) };
    },
    cellCenter(side, r, c, layer = 'body') { const s = side === 'e' ? B.e : B.p; return modCenter(s, layer, r, c); },
    aimWorld(x, y) { if (view) view.aimWorld(x, y); },
    fx: { ricochet: (x, y, back = 1) => emit('ricochet', { x, y, back }), shatter: (x, y, id = 'plate', mt = 1) => emit('shatter', { x, y, cell: { id, mt } }) },
  };
  const viewApi = {
    constants,
    getState: () => B, startState, step, camera, kill, crippled, alive, clamp, isP, facesRight, cellX, cellY, frontEdge, groundAt,
    surfaceAt: surfaceAtLayer, crateAt, modCenter, modAt, frontPart, cellAt,
    muzzle, targetAt, targetVehicle, aimAngle, spreadDeg, shakeOf, barrel, shotGeometry, launch, predict, flightContact, flightCeiling, clearFlight, rangeContact, withinRange, projectileTargets, hullAxes, tiltOf, pivY, toWorld, modBox, frontShift, shiftVeh, tetherState, releaseTether,
    availablePower, canDrive, canTurn, requestTurn, brokenTrack, offWheels, canMelee, canLayMines, helpless, clockScores, clockRemaining, clockLead, clockBreakdown, vent, retreat, acceptSurrender, refuseSurrender, surrenderState, advanceSurrender, skipSurrenderAnimation, leaveTrial, skipResult,
    emit: (type, data) => emit(type, data),
  };
  if (SA.BattleView?.create) view = SA.BattleView.create(viewApi);
  return {
    // 正式操控与对局观察。演练只返回战报，调试工具不能从发行接口取得战局对象。
    start, setWingMode, assignGroup, requestRepair, canScoopOver, stableVolley, scoreDuel: simulate, terrainSupportsSculpt,
    aiStyles, normalizeAiStyle, reloadProgress, ricochetChance, emit, tetherState, releaseTether, vent,
    retreat, acceptSurrender, refuseSurrender, surrenderState, advanceSurrender, skipSurrenderAnimation, skipResult,
    ...(!SA.RELEASE ? { startState, simulate, debug, constants } : {}),
  };
})();
