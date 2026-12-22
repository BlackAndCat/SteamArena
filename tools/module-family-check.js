/*
 * 新模块族回归：使用真实模块接口检查图标 / 属性提示、旧分享码、摆放、属性、解锁和武器组。
 * 机枪仰角由视觉侧配置；字段未交付时验收明确失败，不以跳过实射冒充通过。
 */
'use strict';

const assert = require('assert');
const { loadGame } = require('./evolve');

const OLD_ORDER = ['track', 'quad', 'biped', 'cockpit', 'boiler', 'water',
  'armor', 'armor_heavy', 'cannon', 'mortar', 'mg', 'side_cannon', 'bucket', 'spike', 'piston',
  'copilot', 'helmet', 'plate', 'tank_s', 'tank_tall', 'cannon_m',
  'cannon_s', 'cannon_heavy', 'cannon_giant', 'pressure_tank', 'pressure_chamber', 'cockpit_pair',
  'radiator', 'condenser', 'rocket_rack', 'harpoon', 'flamer',
  'boss_core', 'boss_lens', 'boss_ram', 'mortar_s', 'mg2', 'steamjet', 'periscope', 'autoloader', 'rangefinder', 'gyroscope'];
// 此码由新增模块前的索引 0/4/10/16 独立生成，不能用当前编码器自证兼容。
const OLD_MG_CODE = 'SA2.eyJuIjoi5pen5py654KuIiwiYiI6W1sxMCw2LDBdLFs4LDYsNF0sWzgsOCwxMF0sWzcsOCwxNl1dLCJzIjpbXX0=';
const NEW_IDS = ['mg_s', 'mg_heavy', 'boiler_s', 'boiler_l', 'water_l'];
// 旧索引 0～55 已随分享码发布，十件车载装备只能追加在末尾。
const ARMORY_IDS = ['siege_cannon', 'scatter_gun', 'mine_layer', 'water_cannon', 'flywheel',
  'reverse_jet', 'smoke_stack', 'stabilizer', 'slope_armor', 'buffer_armor'];

/** 工作台会先生成全部库存图标和属性提示，两者都成功后才启动车辆绘制循环。 */
function checkDisplay(SA) {
  let count = 0;
  for (const id of [...NEW_IDS, ...ARMORY_IDS]) for (let mt = 1; mt <= SA.MAT_MAX; mt++) {
    assert.doesNotThrow(() => {
      SA.SPR.moduleCanvas(id, 1, mt);
      SA.UI.statLine(id, mt);
    }, `${id} 的 T${mt} 图标或属性提示阻断工作台初始化`);
    count++;
  }
  return { modules: NEW_IDS.length + ARMORY_IDS.length, materialCases: count };
}

function put(SA, v, id, r, c) {
  const result = SA.V.place(v, id, r, c);
  assert(result.ok, `${id}@${r},${c} 摆放失败：${result.reason}`);
  return v.body[r][c];
}

function fullVehicle(SA) {
  const v = SA.V.create('模块族合法车');
  for (const c of [4, 6, 8, 10]) put(SA, v, 'track', 10, c);
  put(SA, v, 'boiler_l', 7, 5);
  put(SA, v, 'water_l', 7, 8);
  put(SA, v, 'helmet', 6, 7);
  put(SA, v, 'mg_s', 6, 8);
  put(SA, v, 'mg_heavy', 5, 9);
  put(SA, v, 'boiler_s', 5, 6);
  return v;
}

function checkOrderAndOldCode(SA, context) {
  assert.strictEqual(OLD_ORDER.length, 42);
  OLD_ORDER.forEach((id, i) => assert.strictEqual(SA.MODULE_ORDER[i], id, `旧模块序号 ${i} 改变`));
  assert.deepStrictEqual(Array.from(SA.MODULE_ORDER.slice(42, 42 + NEW_IDS.length)), NEW_IDS);   // 之后还可以追加新模块（机甲头盔 mech_helm）
  assert.strictEqual(SA.MODULE_ORDER[47], 'mech_helm', '远端已发布的机甲头盔编号不能被本地新增模块挤占');
  assert.deepStrictEqual(Array.from(SA.MODULE_ORDER.slice(48, 56)), ['leg_spring', 'leg_booster', 'knight_shield', 'knight_fist', 'knight_hammer', 'knight_sword', 'knight_cannon', 'knight_gun'], '已发布的骑士件序号改变');
  assert.deepStrictEqual(Array.from(SA.MODULE_ORDER.slice(56, 66)), ARMORY_IDS, '车载装备没有追加在旧编号末尾');
  const config = require('../config/modules.json');
  for (const id of ARMORY_IDS) assert.deepStrictEqual(config.MODULES[id], config.factory.MODULES[id], `${id} 的恢复出厂配置不一致`);
  const v = SA.V.decode(OLD_MG_CODE);
  assert(v, '旧分享码无法读回');
  assert.strictEqual(v.body[8][8]?.id, 'mg', '旧索引 10 未读回原机炮');
  assert.strictEqual(v.body[7][8]?.id, 'helmet');
  assert.strictEqual(SA.MODULES.mg.name, '机炮');
  assert(SA.MODULES.mg2, '双联机枪定义丢失');
  assert(SA.STARTER?.rows && SA.STARTER?.subs, '初始车定义丢失');
  const memory = new Map();
  context.localStorage = {
    getItem: key => memory.get(key) || null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: key => memory.delete(key),
  };
  const fresh = SA.S.reset();
  assert.deepStrictEqual(Object.keys(fresh.inv), [], '新档库存不符合空库存教学规则');
  const starterIds = SA.V.countIds(SA.S.starterVehicle());
  for (const id of ['helmet', 'track', 'boiler_s', 'mg_s'])
    assert(starterIds[id] > 0, `初始车缺少 ${id}`);
  // 旧版 2×2 铁装甲改为并排两件 1×2；无 av 的旧车触发库存数量换算。
  fresh.vehicle = SA.V.create('旧档空车');
  delete fresh.vehicle.av;
  delete fresh.vehicle.pv;
  fresh.inv = { armor: 2, mg: 1 };
  delete fresh.stockCells;
  delete fresh.uniqueClaims;
  SA.S.save();
  for (let reload = 1; reload <= 2; reload++) {
    SA.S.load();
    SA.Camp.backfill();
    assert.strictEqual(SA.S.d.inv.mg, 1, `旧档第 ${reload} 次读取后机炮库存丢失`);
    assert.strictEqual(SA.S.d.inv.armor, 4, `旧档第 ${reload} 次读取后装甲库存迁移数量错误`);
    SA.S.save();
  }
  return { oldCount: OLD_ORDER.length, decoded: v.body[8][8].id };
}

function checkLayoutAndStats(SA) {
  const sizes = { mg_s: [1, 1], mg_heavy: [1, 2], boiler_s: [1, 2], boiler_l: [3, 3], water_l: [3, 3] };
  for (const [id, [w, h]] of Object.entries(sizes)) {
    assert.strictEqual(SA.fp(id).w, w);
    assert.strictEqual(SA.fp(id).h, h);
  }
  const v = fullVehicle(SA), stats = SA.V.stats(v), occ = SA.V.occ(v);
  assert(stats.canDeploy, `完整车不能出战：${stats.problems.join('；')}`);
  for (const [id, r, c] of [['boiler_l', 7, 5], ['water_l', 7, 8]])
    for (let y = r; y < r + 3; y++) for (let x = c; x < c + 3; x++) assert.strictEqual(occ[y][x]?.cell.id, id);
  assert(!SA.V.canPlace(v, 'plate', 8, 7).ok, '3×3 中央允许重叠');
  assert(!SA.V.canPlace(v, 'water_l', 10, 13).ok, '3×3 越界允许摆放');
  assert(!SA.V.canPlace(SA.V.create('空车'), 'water_l', 0, 0).ok, '悬空模块允许摆放');
  // 早期 5×3 大格也能容纳一个 3×3 子格件；实际商店仍按第四章通关解锁。
  const early = SA.V.create('早期改装台');
  early.lim = { cols: 5, rows: 3 };
  put(SA, early, 'track', 10, 6);
  put(SA, early, 'water_l', 7, 6);
  assert(!SA.V.canPut(early, 'boiler_l', 5, 9).ok, '3×3 越过早期改装台上边界');
  const round = SA.V.decode(SA.V.encode(v));
  assert(round && SA.V.stats(round).canDeploy, '新模块分享码读回不能出战');
  for (const id of NEW_IDS) assert.strictEqual(SA.V.countIds(round)[id], 1, `${id} 分享码丢失`);
  assert.strictEqual(stats.supply, SA.MODULES.boiler_s.supply + SA.MODULES.boiler_l.supply);
  assert.strictEqual(stats.heatRate, SA.MODULES.boiler_s.heatRate + SA.MODULES.boiler_l.heatRate);
  assert.strictEqual(stats.water, SA.MODULES.water_l.water);
  assert.strictEqual(stats.cool, SA.MODULES.water_l.cool);
  for (const [id, field, value] of [['boiler_s', 'supply', SA.MODULES.boiler_l.supply],
    ['boiler_l', 'supply', SA.MODULES.boiler_s.supply], ['water_l', 'water', 0]]) {
    const copy = SA.V.clone(v);
    SA.V.each(copy, cell => { if (cell.id === id) cell.hp = 0; });
    const damaged = SA.V.stats(copy);
    assert.strictEqual(damaged[field], value, `${id} 被毁后仍提供 ${field}`);
    if (id === 'water_l') assert.strictEqual(damaged.cool, 0, '大水箱被毁后仍冷却');
    else assert(Math.abs(damaged.heatRate - (stats.heatRate - SA.MODULES[id].heatRate)) < 1e-9, `${id} 被毁后仍产热`);
  }
  return { deploy: true, supply: stats.supply, heatRate: stats.heatRate, water: stats.water, cool: stats.cool };
}

function checkProgressAndShop(SA) {
  const d = SA.S.reset();
  const firstWin = { mg_s: 0, boiler_s: 0, mg_heavy: 18, water_l: 20, boiler_l: 26,
    scatter_gun: 9, slope_armor: 12, mine_layer: 15, buffer_armor: 17, water_cannon: 14,
    reverse_jet: 19, flywheel: 21, smoke_stack: 18, siege_cannon: 22, stabilizer: 23 };
  // 按原车次序从各分组逐场领取。每次检查全部装备，旧编号不再等同于冠军胜场。
  let opts;
  SA.Battle.start = value => { opts = value; };
  for (let n = 0; n <= 26; n++) {
    if (n > 0) {
      // 三场教程之后先从正式入口通过海选，其奖励不占用原车编号，也不增加冠军胜场。
      if (n === 4) require('./qualifier-fixture').qualify(SA);
      const category = SA.Camp.category(n), progress = SA.Camp.crownWins();
      const entry = SA.S.arenaEntries(category).find(e => e.number === n);
      assert(entry && !entry.replay && !entry.lock, `原第${n}场没有开放`);
      entry.start();
      SA.S.settleBattle({ mode: opts.mode, opts, win: true, prize: opts.prize, enemyName: opts.enemyName,
        playerVehicle: SA.V.clone(d.vehicle), survivors: [] });
      assert.equal(SA.Camp.crownWins(), progress + Number(category === 'camp'), '可选首胜不得推进冠军线');
    }
    for (const id of [...NEW_IDS, ...ARMORY_IDS]) {
      assert.strictEqual(SA.Camp.hasMod(id), n >= firstWin[id], `${id} 原第${n}场的解锁时点错误`);
      assert.strictEqual(SA.S.buyable(id), n >= Math.max(3, firstWin[id]), `${id} 原第${n}场的售卖时点错误`);
      if (ARMORY_IDS.includes(id) && n < firstWin[id]) {
        assert(!SA.Camp.claimSalvage({ id, mt: 1 }), `${id} 第${n}场提前缴获`);
      }
      if (firstWin[id]) assert.strictEqual(SA.S.invCount(id), Number(n >= firstWin[id]), `${id} 原第${n}场的实物数量错误`);
    }
  }
  // 已首胜的旧档补回起步及可选模块权限，但不会把实物再发一遍。
  const inventory = JSON.stringify(d.inv);
  d.camp.mods = d.camp.mods.filter(id => ![...NEW_IDS, ...ARMORY_IDS].includes(id));
  SA.Camp.backfill();
  SA.Camp.backfill();
  assert.strictEqual(JSON.stringify(d.inv), inventory, '补解锁重复发放首胜实物');
  for (const id of [...NEW_IDS, ...ARMORY_IDS]) assert(SA.Camp.hasMod(id) && SA.S.buyable(id), `${id} 通关存档未补解锁`);
  // 重建已过第 26 场的上一版本存档，移除十件新增实物。迁移只补新件，原有库存保持不变。
  delete d.camp.armoryGranted;
  for (const key of Object.keys(d.inv)) if (ARMORY_IDS.includes(SA.parseKey(key).id)) delete d.inv[key];
  SA.Camp.backfill();
  assert.deepStrictEqual({ ...d.inv }, JSON.parse(inventory), '旧档未按原材料补齐十件首胜实物');
  assert(SA.S.sellStock('water_cannon', 3) > 0);
  SA.S.save(); SA.S.load(); SA.Camp.backfill();
  assert.strictEqual(SA.S.invCount('water_cannon'), 0, '重读存档后重复补发已卖水炮');
  const restored = SA.S.d;
  restored.money = 10000;
  for (const id of [...NEW_IDS, ...ARMORY_IDS]) {
    const before = SA.S.invCount(id), money = restored.money;
    assert(SA.S.buy(id), `${id} 购买失败`);
    assert.strictEqual(SA.S.invCount(id), before + 1);
    assert.strictEqual(restored.money, money - SA.buyPrice(id));
  }
  return { backfilled: NEW_IDS.length + ARMORY_IDS.length, bought: NEW_IDS.length + ARMORY_IDS.length };
}

function checkWeapons(SA) {
  const enemy = SA.V.fromAscii('目标', SA.STARTER.rows, [], 1, [], SA.STARTER.subs);
  const results = {};
  for (const id of ['mg_s', 'mg_heavy']) {
    const v = SA.V.create(id);
    put(SA, v, 'track', 10, 6); put(SA, v, 'track', 10, 8);
    put(SA, v, 'boiler', 8, 6); put(SA, v, id, 8, 8); put(SA, v, 'helmet', 7, 8);
    assert(SA.V.stats(v).canDeploy, `${id} 试射车不合法`);
    SA.S.d.vehicle = v;
    SA.go = () => { SA.current = 'battle'; };
    SA.Battle.startState({ mode: 'friendly', enemyVehicle: enemy, enemyName: '目标', terrain: 'flat', hpMul: 1 });
    const side = SA.Battle.debug.B.p;
    assert(side.groups.includes(id) && side.weapons.some(w => w.cell.id === id && !w.blocked), `${id} 未进入可用武器组`);
    assert(Array.isArray(SA.MODULES[id].elev) && Number.isFinite(SA.MODULES[id].rest), `${id} 待 Opus 接入仰角 / 静止角后才能验收实射`);
    const duel = SA.Battle.simulate({ p: v, e: enemy, seed: 82 });
    assert(duel.events.p.fire > 0, `${id} 没有开火`);
    results[id] = duel.events.p.fire;
  }
  return results;
}

function run() {
  const { SA, context } = loadGame();
  return { display: checkDisplay(SA), compatibility: checkOrderAndOldCode(SA, context), layout: checkLayoutAndStats(SA), shop: checkProgressAndShop(SA), weapons: checkWeapons(SA) };
}

module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
