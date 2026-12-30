/* 固定手工基准车与原规则对局。只读内容，不搜索、不生成关卡车，不写战役或剧情。
 * node tools/fixed-balance.js --quick [--stages 1-3,8] [--seed 20261214]
 * node tools/fixed-balance.js --standard [--main-only | --extra-only]
 * 每个样本包含同种子换边两局；variant=0/1 是明确的两种装配与驾驶思路。
 */
'use strict';

// 关号按内容表顺序展开，额外挑战的开放坐标始终引用同一张表。
function stages(SA) {
  const out = [];
  for (let ci = 0; ci < SA.CAMPAIGN.length; ci++) {
    const chapter = SA.CAMPAIGN[ci];
    for (let si = 0; si < chapter.stages.length; si++) {
      const number = out.length + 1, st = SA.Camp.stage(ci, si);
      out.push({ number, ci, si, stageKey: ci + ',' + si, st, chapter });
    }
  }
  return out;
}

// 数值页与离线战报共用同一个对局入口。每对比赛交换左右出生边，共用构筑和种子。
// 只读取正式签位的地形、战术、属性和边界，不能把页面上其他模式的覆盖项带进来。
function campaignTrial(SA, { stage, vehicle, variant, aim, round }) {
  const { st, chapter, stageKey, number } = stage;
  const mirror = round % 2 === 1;
  const seed = 20261214 + number * 1000 + variant * 100 + Math.floor(round / 2);
  const player = { v: vehicle, style: vehicle.arenaStyle, aim };
  const enemy = {
    v: st.vehicle,
    style: st.style,
    aim: st.aim ?? 0.8,
    tactic: st.challenge?.tactic,
    boss: !!st.boss,
    statMultipliers: st.statMultipliers,
    stageKey,
  };
  const options = matchOptions(player, enemy, {
    mirror, seed, stageKey,
    mode: 'campaign',
    terrain: st.terrain || 'flat',
    course: st.course,
    bounds: st.bounds || chapter.bounds,
  });
  const result = SA.Battle.simulate(options);
  return { number, stageKey, variant, mirror, seed, result };
}

// 用测试关卡的进度读取正式目录，驾驶舱和唯一件只计算初始车及已通关的固定赠品。
function availability(SA, number, crownOnly = false) {
  const all = stages(SA), item = all[number - 1];
  const location = item || all[all.length - 1];
  const progress = { ch: location.ci, st: item ? location.si : location.si + 1, done: !item };
  // 只测冠军路线时，可选赛一场未打，不凭游标自动领装备或开商店权限。
  if (crownOnly) progress.rivals = {};
  progress.mods = SA.CAMP_START.mods;
  const mat = all.slice(0, number - 1).reduce((mt, x) => Math.max(mt, x.st.unlock?.mat || 1), 1);
  const shop = SA.Camp.shopMods(progress);
  for (const id of shop) {
    if (number < 4 || SA.isCockpit(id) || SA.isUnique(id) || SA.minMt(id) > mat) shop.delete(id);
  }
  const owned = new Map(), starter = SA.S.starterVehicle();
  SA.V.each(starter, cell => owned.set(cell.id, (owned.get(cell.id) || 0) + 1));
  for (const entry of all) {
    if (entry.number >= number) break;
    if (crownOnly && SA.Camp.category(entry.number) !== 'camp') continue;
    const gifts = entry.st.rewardItems;
    for (const gift of gifts) owned.set(gift.id, (owned.get(gift.id) || 0) + (gift.count || 1));
  }
  const allowed = id => owned.has(id) || shop.has(id);
  return { owned, shop, allowed, mat };
}

// 每种底盘、供汽、储水、驾驶舱和武器位置均手工指定；没有随机选件或强度搜索。
// 早期只重新布置实际原车及已领赠品，商店开放后才增加可购买的普通模块。
function reference(SA, number, variant = 0, crownOnly = false) {
  if (!Number.isInteger(number) || number < 1 || ![0, 1].includes(variant)) throw new Error('关号须为正整数，变体须为0或1');
  const access = availability(SA, number, crownOnly), cells = [];
  // 商店开放新材质后，常规车仍保留旧车身，重装车代表主动改装后的上限。
  const material = number < 8 ? 1 : number < 15 ? 2 : number < (variant ? 20 : 24) ? 3 : 4;
  const add = (r, c, id, layer = 0, mt = material) => cells.push([layer, r, c, id, mt, 0]);
  const choose = (...ids) => {
    const id = ids.find(id => SA.MODULES[id] && access.allowed(id));
    if (!id) throw new Error(`#${number}没有可用模块：${ids.join('/')}`);
    return id;
  };
  let idea, style;
  if (number <= 3) {
    cells.push(...SA.StageCars.cellsOf(SA.S.starterVehicle()));
    if (number >= 2) add(7, variant ? 8 : 7, 'cannon_s');
    if (number >= 3) {
      add(9, 9, 'plate');
      add(variant ? 7 : 10, variant ? 7 : 6, 'plate');
    }
    idea = number === 1 ? '实际初始车' : variant ? '小炮前置' : '小炮后置';
    style = variant ? 'kite' : 'wander';
  } else if (number === 4) {
    // 首场商业赛只使用前三胜实物，两块甲片、水罐和铲斗，不额外花钱。
    add(10, 7, 'track'); add(8, 7, 'boiler_s'); add(9, 8, 'helmet');
    add(8, 8, 'plate'); add(7, 7, 'plate'); add(7, 8, 'tank_s');
    add(8, 9, 'cannon_s'); add(10, 9, 'bucket');
    idea = '水冷铲斗小炮'; style = variant ? 'kite' : 'wander';
  } else if (number <= 6) {
    // 两履带紧凑车：平射炮保持低车高，机炮车以露顶驾驶位换近距离射界。
    add(10, 6, 'track'); add(10, 8, 'track');
    add(8, 6, 'boiler_s'); add(8, 7, choose('tank_tall', 'water', 'tank_s'));
    if (variant) {
      add(8, 8, choose('mg', 'mg_s')); add(7, 7, 'helmet');
      idea = '紧凑机枪突进'; style = 'rush';
    } else {
      add(8, 8, choose('cannon_m', 'cannon_s')); add(9, 8, 'helmet'); add(9, 9, 'tank_s');
      idea = '低矮中炮拉距'; style = 'kite';
    }
  } else if (number <= 10) {
    // 只有挑战过双管哨兵的路线才有双人舱，直冲路线继续使用起步驾驶舱。
    for (const c of [3, 5, 7]) add(10, c, 'track');
    add(8, 3, 'boiler'); add(8, 5, 'tank_tall'); add(8, 6, choose('cockpit_pair', 'helmet'));
    if (variant) {
      add(8, 7, 'armor_heavy'); add(8, 7, 'side_cannon', 1);
      add(6, 5, 'mortar'); add(6, 4, 'boiler_s');
      idea = '重甲侧炮抛射'; style = 'turtle';
    } else {
      if (number === 7) { add(8, 7, 'cannon_m'); add(9, 7, 'cannon_m'); }
      else { add(8, 7, 'cannon'); add(7, 7, 'cannon_m'); }
      add(7, 5, 'plate'); add(7, 6, 'plate');
      idea = '双炮齐射'; style = 'kite';
    }
  } else {
    // 两类手工车延续至终局。重炮车保持距离，四足车靠正面装甲与多组火力推进。
    const heavy = number >= 21 && !variant, wide = number >= 24 && (variant || number >= 28);
    if (number >= 15 && variant) for (const c of [3, 7, 11]) add(10, c, 'quad');
    else for (const c of [3, 5, 7, 9, 11]) add(10, c, 'track');
    add(8, 3, 'water'); add(8, 5, 'boiler'); add(8, 7, wide ? 'tank_tall' : choose('cockpit_pair', 'helmet'));
    add(8, 8, 'boiler');
    add(8, 10, variant ? 'armor_heavy' : heavy ? 'cannon_heavy' : 'cannon', 0, heavy ? 4 : material);
    add(6, 5, 'tank_tall');
    if (variant) {
      add(8, 10, 'side_cannon', 1); add(6, 6, 'mortar'); add(6, 8, 'mortar');
      add(6, 10, 'mg2');
      if (!wide && access.allowed('cockpit_pair')) add(7, 4, 'helmet');
      idea = '双臼炮重甲突进'; style = 'rush';
    } else {
      add(6, 10, 'mg2'); add(6, 6, 'armor_heavy');
      idea = '穿甲炮车'; style = 'kite';
    }
    if (number >= 13) { add(8, 2, 'armor'); add(8, 2, 'radiator', 1); }
    if (number >= 16) add(8, 1, 'condenser');
    if (wide) {
      add(6, 3, 'cockpit');
      if (!variant) add(6, 8, 'mortar');
      add(6, 10, 'autoloader', 1);
    }
    // 主力车身到普通 T4 为止，稀有锭优先给驾驶舱和主武器。
    if (number >= 24) {
      const rare = number >= 30 ? 6 : 5;
      cells.find(x => SA.isCockpit(x[3]))[4] = rare;
      cells.find(x => x[3] === (variant ? 'mg2' : 'cannon_heavy'))[4] = rare;
    }
  }
  const counts = {};
  for (const cell of cells) {
    const id = cell[3]; counts[id] = (counts[id] || 0) + 1;
    if (cell[4] > access.mat || cell[4] < SA.minMt(id)) throw new Error(`#${number}材料尚未开放或低于最低等级：${id}`);
    if (!access.allowed(id)) throw new Error(`#${number}提前使用未解锁模块${id}`);
    if (!access.shop.has(id) && counts[id] > (access.owned.get(id) || 0)) throw new Error(`#${number}超出实际持有数量${id}`);
  }
  const vehicle = SA.V.fromCells(`#${number}基准${variant + 1}·${idea}`, cells);
  const stats = SA.V.stats(vehicle);
  if (stats.count !== cells.length) throw new Error(vehicle.name + '有重叠或越界部件');
  if (!stats.canDeploy || stats.blocked.length || !stats.dps) throw new Error(`${vehicle.name}不可出战或无有效射界：${stats.problems.concat(stats.warnings || []).join('；')}`);
  vehicle.arenaStyle = style;
  return vehicle;
}

/** 构造共用模拟参数，关号、战术和倍率始终随各自车辆换边。场地属于整场比赛。 */
function matchOptions(player, enemy, { mirror = false, ...common } = {}) {
  const left = mirror ? enemy : player, right = mirror ? player : enemy;
  return { ...common, mirror, p: left.v, e: right.v,
    pStyle: left.style, eStyle: right.style, pAim: left.aim, eAim: right.aim,
    pBoss: !!left.boss, eBoss: !!right.boss, pTactic: left.tactic, eTactic: right.tactic,
    pStatMultipliers: left.statMultipliers, eStatMultipliers: right.statMultipliers,
    pStageKey: left.stageKey, eStageKey: right.stageKey };
}

// 保存每一局的种子和原始结果，镜像时所有参数随实际车辆换阵营。
function duel(SA, player, enemy, options = {}) {
  const { samples = 2, seed = 20261214, playerStyle = player.arenaStyle || 'wander', stage = {} } = options;
  const rows = [], eStyle = stage.style || 'wander', eAim = stage.aim ?? 0.8;
  for (let i = 0; i < samples; i++) for (const mirror of [false, true]) {
    const gameSeed = (seed + i) >>> 0;
    const common = { mode: options.mode || 'campaign', stageKey: options.stageKey, terrain: stage.terrain || 'flat', course: stage.course,
      bounds: options.bounds || stage.bounds || stage.chapter?.bounds, seed: gameSeed };
    const p = { v: player, style: playerStyle, aim: options.playerAim ?? 0.8, boss: false, statMultipliers: options.playerStatMultipliers, tactic: options.playerTactic };
    const e = { v: enemy, style: eStyle, aim: eAim, boss: !!stage.boss, statMultipliers: stage.statMultipliers,
      tactic: stage.challenge?.tactic || stage.tactic, stageKey: options.stageKey };
    const result = SA.Battle.simulate(matchOptions(p, e, { ...common, mirror }));
    const side = mirror ? 'e' : 'p', opponent = mirror ? 'p' : 'e';
    rows.push({ seed: gameSeed, mirror, winner: result.winner === side ? 'player' : result.winner === opponent ? 'enemy' : result.winner,
      t: result.t, dealt: side === 'p' ? result.pDealt : result.eDealt, received: side === 'p' ? result.eDealt : result.pDealt,
      playerEvents: result.events?.[side], enemyEvents: result.events?.[opponent], reason: result.reason });
  }
  const n = rows.length, wins = rows.filter(r => r.winner === 'player').length, draws = rows.filter(r => r.winner === 'draw').length;
  const ended = rows.filter(r => r.winner !== 'open'), open = n - ended.length;
  const mean = key => ended.length ? ended.reduce((sum, row) => sum + (row[key] || 0), 0) / ended.length : null;
  const eventCount = (side, test) => rows.filter(r => test(r[side + 'Events'] || {})).length;
  const winRate = ended.length ? wins / ended.length : null, warnings = [];
  if (open) warnings.push(`观察未决${open}局`);
  if (winRate >= 0.85) warnings.push('过易');
  if (winRate !== null && winRate <= 0.15) warnings.push('过难');
  const noOutput = rows.filter(r => !(r.dealt > 0)).length;
  if (noOutput) warnings.push(`玩家无输出${noOutput}局`);
  if (rows.some(r => !(r.received > 0))) warnings.push('敌方存在无输出局');
  return { n, wins, draws, open, losses: ended.length - wins - draws, winRate, seconds: mean('t'), damage: mean('dealt'),
    playerOverheat: eventCount('player', e => e.maxHeat >= e.heatMax && e.heatMax > 0),
    enemyOverheat: eventCount('enemy', e => e.maxHeat >= e.heatMax && e.heatMax > 0),
    playerDry: eventCount('player', e => e.firstWaterEmptyAt != null), enemyDry: eventCount('enemy', e => e.firstWaterEmptyAt != null),
    warnings, rows };
}

// 额外挑战仅借开放后的进度备车，不领取挑战奖励，不使用其唯一件。
function run(SA, options = {}) {
  const all = stages(SA), results = [], selected = options.numbers && new Set(options.numbers);
  const kinds = { camp: '冠军', elite: '精英', commercial: '商业', extra: '额外', side: '主题' };
  const targets = [];
  for (const x of all) {
    if (!x.st || (selected && !selected.has(x.number))) continue;
    const mode = SA.Camp.category(x.number);
    if ((options.mainOnly && mode !== 'camp') || (options.extraOnly && mode !== 'extra')) continue;
    targets.push({ ...x, kind: kinds[mode], id: `#${x.number}`, enemy: x.st.vehicle });
  }
  if (!options.mainOnly) for (const line of SA.SIDE_LINES || []) for (const ep of line.episodes || []) {
    const [ci, si] = ep.open.after.split(',').map(Number), after = all.find(x => x.ci === ci && x.si === si);
    if (!after) throw new Error(`额外挑战${ep.id}开放坐标不存在`);
    if (selected && !selected.has(after.number)) continue;
    const mode = SA.Camp.sideCategory(ep.id);
    if (options.extraOnly && mode !== 'extra') continue;
    targets.push({ kind: kinds[mode], mode: 'side', id: ep.id, number: after.number + 1, after: after.number, st: ep,
      enemy: SA.Side.vehicle(ep), chapter: all.find(x => x.number === after.number + 1)?.chapter || after.chapter });
  }
  for (const target of targets) for (const variant of [0, 1]) {
    const extraSeed = target.after ? [...target.id].reduce((n, char) => (Math.imul(n, 31) + char.charCodeAt(0)) >>> 0, 500000) : 0;
    const player = reference(SA, target.number, variant, options.mainOnly), seed = ((options.seed ?? 20261214) + target.number * 1000 + variant * 100 + extraSeed) >>> 0;
    const result = duel(SA, player, target.enemy, { samples: options.samples ?? 2, seed, stage: target.st,
      stageKey: target.stageKey, mode: target.mode, bounds: target.st.bounds || target.chapter.bounds });
    const row = { kind: target.kind, id: target.id, number: target.number, after: target.after, name: target.st.name, variant, player: player.name, playerStyle: player.arenaStyle, ...result };
    results.push(row);
    if (options.report !== false) console.log(`${row.kind} ${row.id}${row.after ? `（#${row.after}后）` : ''} ${row.name} | ${row.player}(${row.playerStyle}) | ${row.wins}/${row.n - row.open}胜 ${row.winRate == null ? "—" : (100 * row.winRate).toFixed(0) + "%"} 平${row.draws} | ${row.seconds?.toFixed(1) ?? "—"}秒 伤害${row.damage?.toFixed(1) ?? "—"} | 过热${row.playerOverheat}/${row.enemyOverheat} 缺水${row.playerDry}/${row.enemyDry}(我/敌) | seed=${seed}..${seed + (options.samples ?? 2) - 1} 各换边 | ${row.warnings.join('、') || '可交战'}`);
  }
  return results;
}

function cli() {
  const args = process.argv.slice(2), options = { samples: args.includes('--standard') ? 12 : 2 };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--stages') options.numbers = args[++i].split(',').flatMap(x => { const [a, b = a] = x.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, k) => a + k); });
    else if (arg === '--seed') options.seed = Number(args[++i]);
    else if (arg === '--samples') options.samples = Number(args[++i]);
    else if (arg === '--main-only') options.mainOnly = true;
    else if (arg === '--extra-only') options.extraOnly = true;
    else if (!['--quick', '--standard'].includes(arg)) throw new Error(`未知参数${arg}`);
  }
  if (!Number.isInteger(options.samples) || options.samples < 1) throw new Error('样本量须为正整数');
  // 命令行与通关验收共用相同的实战规则。
  const { SA } = require('./game-runtime').loadGame();
  run(SA, options);
}
// 数值页只使用手工指定的参考车和对战函数，浏览器不接触 Node 宿主。
const fixedBalance = { reference, duel, run, stages, availability, matchOptions, campaignTrial };
if (typeof module === 'undefined') window.SA.FixedBalance = fixedBalance;
else {
  module.exports = fixedBalance;
  if (require.main === module) cli();
}
