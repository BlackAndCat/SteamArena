/*
 * 新模块族回归：使用真实模块接口检查图标 / 属性提示、具名分享码、摆放、属性、解锁和武器组。
 * 机枪仰角由视觉侧配置；字段未交付时验收明确失败，不以跳过实射冒充通过。
 */
'use strict';

const assert = require('assert');
const { loadGame } = require('./game-runtime');

// 独立构造具名图纸，解码时无需知道模块在目录中的序号。
const MG_CODE = 'SA3:' + Buffer.from(JSON.stringify({ name: '机炮', cells: [
  { row: 10, col: 6, part: 'track' }, { row: 8, col: 6, part: 'boiler' },
  { row: 8, col: 8, part: 'mg' }, { row: 7, col: 8, part: 'helmet' },
] })).toString('base64');
const NEW_IDS = ['mg_s', 'mg_heavy', 'boiler_s', 'boiler_l', 'water_l'];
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
  put(SA, v, 'mg_heavy', 8, 11);
  put(SA, v, 'boiler_s', 5, 6);
  return v;
}

function checkCatalogAndCode(SA, context) {
  const config = require('../config/modules.json');
  // 原稿保留历史项，运行目录只比较在役型号的原始次序。
  const active = config.MODULE_ORDER.filter(id => !SA.isParkedPart(id));
  assert.deepStrictEqual(Array.from(SA.MODULE_ORDER), active);
  assert.deepStrictEqual(Object.keys(SA.MODULES).sort(), [...active].sort());
  assert.strictEqual(new Set(SA.MODULE_ORDER).size, SA.MODULE_ORDER.length, '模块目录中存在重复型号');
  for (const id of [...NEW_IDS, ...ARMORY_IDS]) assert(SA.MODULE_ORDER.includes(id));
  // 正式模块描述允许使用玩家可见的长文案；恢复出厂只需保持机械字段一致。
  const mechanical = value => Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'desc'));
  for (const id of ARMORY_IDS) assert.deepStrictEqual(mechanical(config.MODULES[id]), mechanical(config.factory.MODULES[id]), `${id} 的恢复出厂机械配置不一致`);
  // 隔离 VM 内暂时颠倒目录，验证分享接口与展示次序解耦，随后立即恢复。
  const order = SA.MODULE_ORDER;
  let v;
  try {
    SA.MODULE_ORDER = [...order].reverse();
    v = SA.V.decode(MG_CODE);
  } finally { SA.MODULE_ORDER = order; }
  assert(v, '具名分享码无法读回');
  assert.strictEqual(v.body[8][8]?.id, 'mg');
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
  // 当前库存按实物数量直接存取，连续读写既不扩格，也不增发。
  SA.S.addInv('armor', 2);
  SA.S.addInv('mg');
  for (let reload = 1; reload <= 2; reload++) {
    assert(SA.S.save());
    SA.S.load();
    assert.strictEqual(SA.S.invCount('mg'), 1);
    assert.strictEqual(SA.S.invCount('armor'), 2);
  }
  return { catalog: order.length, decoded: v.body[8][8].id };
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
  const firstUnlock = { mg_s: 0, boiler_s: 0, mg_heavy: 16, water_l: 20, boiler_l: 22,
    scatter_gun: 4, slope_armor: 12, mine_layer: 15, buffer_armor: 17, water_cannon: 14,
    reverse_jet: 19, flywheel: 21, smoke_stack: 16, siege_cannon: 22, stabilizer: 23 };
  const rewardIds = [...new Set([...NEW_IDS, ...ARMORY_IDS])], rewardIdSet = new Set(rewardIds);
  const expectedInventory = Object.fromEntries(rewardIds.map(id => [id, SA.S.invCount(id)]));
  // 按原车次序从各分组逐场领取。每场都对照赛票赠品与结算回执，再核对仓库准确数量。
  let opts;
  SA.Battle.start = value => { opts = value; };
  for (let n = 0; n <= 26; n++) {
    if (n > 0) {
      // 三场教程之后先从正式入口通过海选，其奖励不占用原车编号，也不增加冠军胜场。
      if (n === 4) {
        require('./qualifier-fixture').qualify(SA);
        for (const qualifier of SA.RULES.league.qualifiers) if (rewardIdSet.has(qualifier.gift)) expectedInventory[qualifier.gift]++;
      }
      // 章间突围不占原车号，销签后再核对本场的解锁与实物。
      require('./qualifier-fixture').clearGauntlet(SA);
      const category = SA.Camp.category(n), progress = SA.Camp.crownWins();
      const entry = SA.S.arenaEntries(category).find(e => e.number === n);
      // 额外赛按指定荣誉节点开放。主路线尚未开放时只能缺少独立赛票，不能静默跳过主线或荣誉赛。
      if (!entry) {
        assert.strictEqual(category, 'extra', `第${n}场主线或荣誉赛未开放`);
      } else {
        assert(!entry.replay && !entry.lock, `原第${n}场没有开放`);
        entry.start();
        const before = Object.fromEntries(rewardIds.map(id => [id, SA.S.invCount(id)]));
        const settled = SA.S.settleBattle({ mode: opts.mode, opts, win: true, prize: opts.prize, enemyName: opts.enemyName,
          playerVehicle: SA.V.clone(d.vehicle), survivors: [] });
        const tally = items => {
          const out = {};
          for (const item of items || []) if (rewardIdSet.has(item.id)) {
            const key = `${item.id}@${item.mt || 1}`;
            out[key] = (out[key] || 0) + (item.count || 1);
          }
          return out;
        };
        const received = tally(settled.received), promised = tally(entry.gifts);
        for (const [key, count] of Object.entries(promised))
          assert(received[key] >= count, `${entry.name} 的赛票赠品 ${key} 没有足额入库`);
        for (const id of rewardIds) {
          const delta = (settled.received || []).filter(item => item.id === id).reduce((sum, item) => sum + (item.count || 1), 0);
          expectedInventory[id] += delta;
          assert.strictEqual(SA.S.invCount(id), before[id] + delta, `${entry.name} 结算后 ${id} 实物数量错误`);
        }
        assert.equal(SA.Camp.crownWins(), progress + Number(category === 'camp'), '可选首胜不得推进冠军线');
      }
    }
    for (const id of rewardIds) {
      assert.strictEqual(SA.Camp.hasMod(id), n >= firstUnlock[id], `${id} 原第${n}场的解锁时点错误`);
      assert.strictEqual(SA.S.buyable(id), n >= Math.max(3, firstUnlock[id]), `${id} 原第${n}场的售卖时点错误`);
      if (ARMORY_IDS.includes(id) && n < firstUnlock[id]) {
        assert(!SA.Camp.claimSalvage({ id, mt: 1 }), `${id} 第${n}场提前缴获`);
      }
      assert.strictEqual(SA.S.invCount(id), expectedInventory[id], `${id} 原第${n}场的累计实物数量错误`);
    }
  }
  // 连续读档只能恢复本次赛程实际领取的实物与权限，不能再次发放奖励。
  const inventory = JSON.stringify(d.inv);
  for (let reload = 0; reload < 2; reload++) {
    assert(SA.S.save());
    SA.S.load();
    assert.strictEqual(JSON.stringify(SA.S.d.inv), inventory);
    for (const id of rewardIds) assert(SA.Camp.hasMod(id) && SA.S.buyable(id));
  }
  const cannon = SA.S.invCount('water_cannon');
  assert(cannon > 0 && SA.S.sellStock('water_cannon', 3) > 0);
  assert(SA.S.save());
  SA.S.load();
  assert.strictEqual(SA.S.invCount('water_cannon'), cannon - 1, '重读存档后重复发放已卖水炮');
  const restored = SA.S.d;
  restored.money = 10000;
  for (const id of [...NEW_IDS, ...ARMORY_IDS]) {
    const before = SA.S.invCount(id), money = restored.money;
    assert(SA.S.buy(id), `${id} 购买失败`);
    assert.strictEqual(SA.S.invCount(id), before + 1);
    assert.strictEqual(restored.money, money - SA.buyPrice(id));
  }
  return { reloaded: rewardIds.length, bought: rewardIds.length };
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
  return { display: checkDisplay(SA), catalog: checkCatalogAndCode(SA, context), layout: checkLayoutAndStats(SA), shop: checkProgressAndShop(SA), weapons: checkWeapons(SA) };
}

module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
