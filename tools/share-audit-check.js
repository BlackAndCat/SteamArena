/* 分享码边界回归：坏数据整体拒绝且不写存储，单张坏图不影响独立蓝图库的其他记录。 */
'use strict';
const assert = require('assert');
const { loadGame } = require('./game-runtime');

/** 用隔离存储检查正式导入、列表、规划与刷新，避免触碰玩家浏览器存档。 */
function run() {
  const { SA, context } = loadGame(), memory = new Map();
  context.localStorage = { getItem: key => memory.get(key) || null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
  SA.S.reset();
  // 空库不夹带测试车。新建方案只记布局，改车后再存一张不能覆盖旧图或改变现有资产。
  const plans = SA.S.Blueprints;
  assert(!SA.OFFICIAL_BLUEPRINTS && !SA.CLOUD_PRESETS && !SA.S.Cloud, '仍加载内置测试蓝图');
  assert.strictEqual(plans.mine().length, 0);
  const initial = JSON.stringify(SA.S.d);
  const first = plans.save();
  assert(first && plans.mine()[0].name === first);
  assert.strictEqual(JSON.stringify(SA.S.d), initial);
  SA.S.d.vehicle.body[7][7] = SA.newCell('plate');
  const second = plans.save();
  assert(second && first !== second);
  SA.S.reset();
  const pair = plans.mine();
  assert.strictEqual(pair.length, 2);
  assert.strictEqual(pair[0].name, second);
  assert.strictEqual(pair[1].name, first);
  assert.notStrictEqual(JSON.stringify(pair[0].cells), JSON.stringify(pair[1].cells));
  // 库存够用时反复切换不重复发件或扣款，删除旧图后默认命名仍不与保留的图冲突。
  SA.S.addInv('plate', 1, 1);
  const cash = SA.S.d.money;
  for (const bp of pair) {
    const plan = plans.plan(bp);
    assert(!plan.blocked.length && !plan.cost && plans.applyPlan(plan));
    assert.strictEqual(JSON.stringify(SA.V.layout(SA.S.d.vehicle).cells), JSON.stringify(bp.cells));
  }
  assert.strictEqual(SA.S.d.money, cash);
  assert.strictEqual(SA.S.invCount('plate'), 1);
  plans.del(1);
  assert.notStrictEqual(plans.save(), second);
  const setItem = context.localStorage.setItem;
  context.localStorage.setItem = () => { throw new Error('模拟蓝图库存储已满'); };
  assert(!plans.save(), '保存失败却返回了新图名');
  context.localStorage.setItem = setItem;
  assert.strictEqual(plans.mine().length, 2);
  // 用独立编码器构造输入，不能让适配器自己过滤坏数据后再交给解码器。
  const pack = text => 'SA3:' + Buffer.from(text).toString('base64');
  const encode = data => pack(JSON.stringify(data));
  const good = SA.V.encode(SA.S.starterVehicle());
  assert(good.startsWith('SA3:'));
  const payload = JSON.parse(Buffer.from(good.slice(4), 'base64').toString());
  assert.deepStrictEqual(Object.keys(payload), ['name', 'cells']);
  assert(payload.cells.every(x => typeof x.part === 'string'));
  const gun = payload.cells.find(x => x.part === 'mg_s');
  const single = patch => ({ ...payload, cells: [{ ...gun, ...patch }] });
  const corrupt = [
    null, [], {}, { ...payload, cells: {} }, { ...payload, cells: [null] }, { ...payload, cells: [[8, 8, 'mg_s']] },
    { ...payload, name: 1 }, { ...payload, name: 'a'.repeat(129) }, { ...payload, name: '\n' }, { ...payload, name: '\ud800' },
    { ...payload, at: 3 }, { ...payload, hullId: 'constructor' }, { ...payload, hullId: 'missing' },
    { ...payload, cells: [...payload.cells, gun] },
    { ...payload, cells: [{ row: 0, col: 0, part: 'boiler' }, { row: 1, col: 1, part: 'plate' }] },
    { ...payload, weaponOrder: ['mg_s', 'mg_s'] }, { ...payload, weaponOrder: ['missing'] },
    { ...payload, b: [], s: [] }, { ...payload, ms: [{ id: 'plate', hp: 1 }] },
    ...['stock', 'money', 'reward', 'rewards', 'inventory', 'migrationStock', 'mods', 'hpScale'].map(key => ({ ...payload, [key]: 1 })),
    ...['missing', '__proto__', 'constructor', 'copilot', 'brassworks:gun', 10, null].map(part => single({ part })),
    ...[-1, 0.5, SA.K.ROWS, '3'].map(row => single({ row })),
    ...[-1, 0.5, SA.K.COLS, '4'].map(col => single({ col })),
    single({ part: 'water_l', col: SA.K.COLS - 2 }), single({ part: 'pressure_chamber', row: SA.K.ROWS - 1 }),
    single({ part: 'plate', facing: -1 }), single({ part: 'boiler', group: 1 }), single({ part: 'helmet', autoDefend: true }),
    single({ facing: 0 }), single({ facing: '-1' }), single({ group: 4 }), single({ group: 1.5 }), single({ autoDefend: 0 }),
    single({ unique: 'missing' }), single({ unique: SA.LEG_VARIANTS[0].key }), single({ chassisVariant: 'track:roller' }),
    single({ look: 'missing' }), single({ armorTrait: 'slope' }), single({ part: 'armor_heavy', armorTrait: 'missing' }),
    ...['layer', 'f', 'hp', 'max', 'mt', 'lv', 'refit', 'reward', 'damageScale', 'reloadScale', 'hpScale', 'paint', 'variant'].map(key => single({ [key]: 1 })),
  ];
  const badCodes = [
    ...corrupt.map(encode), 'SA1.' + good.slice(4), 'SA2.' + good.slice(4), 'SA3.' + good.slice(4),
    'SA3:', 'SA3:!!!', good + '=', good.slice(0, 10) + ' ' + good.slice(10), pack(Buffer.from([255, 254])),
    pack('{"name":"a","name":"b","cells":[]}'), pack('{"name":"a","cells":[],"__proto__":{}}'),
    pack('{"name":"a","cells":[{"row":0,"col":0,"part":"boiler","part":"mg_s"}]}'), 'SA3:' + 'A'.repeat(131072),
  ];
  assert(plans.importCode(good), '正常码不能导入');
  const saved = [...memory.entries()], before = JSON.stringify(SA.S.d);
  let writes = 0;
  context.localStorage.setItem = (key, value) => { writes++; setItem(key, value); };
  for (const code of badCodes) {
    assert.strictEqual(SA.V.decode(code), null, '坏码未拒绝 ' + code.slice(0, 100));
    assert.strictEqual(plans.importCode(code), null);
    assert.strictEqual(writes, 0);
    assert.deepStrictEqual([...memory.entries()], saved, '拒绝导入改变了存储');
    assert.strictEqual(JSON.stringify(SA.S.d), before, '拒绝导入改变了玩家存档');
  }
  // 分享只能带回基础型号，未解锁的库存缺口不能靠蓝图补买，工坊实物上的倍率和涂装不得外流。
  const locked = plans.plan(single({ part: 'mg_heavy' }));
  assert(locked.blocked.length && !plans.applyPlan(locked));
  assert.strictEqual(JSON.stringify(SA.S.d), before);
  const custom = SA.S.starterVehicle(), part = custom.body[gun.row][gun.col];
  SA.PartVariants.bind(part, { hpScale: 2, damageScale: 2, reloadScale: 0.5 }, 'paint');
  const normal = SA.V.decode(SA.V.encode(custom)).body[gun.row][gun.col];
  assert.strictEqual(SA.PartVariants.view(normal), undefined);
  assert.strictEqual(normal.hp, SA.newCell(gun.part).hp);
  assert.strictEqual(SA.mod(normal).dmg, SA.mod(gun.part).dmg);

  // 两个版本独立存储。当前库中存在损坏条目时，只读取合法记录，读取过程不能悄悄重写任一槽位。
  const key = 'steam_arena_blueprints_v2', oldKey = 'steam_arena_blueprints_v1';
  const bp = { name: '保留蓝图', at: 123, ...SA.V.layout(SA.S.starterVehicle()) };
  memory.set(oldKey, JSON.stringify([{ ...bp, name: '旧库记录' }]));
  memory.set(key, JSON.stringify([null, { ...bp, ms: [] }, { ...bp, cells: [[0, 0, 'track']] }, bp]));
  memory.set(key + '_recent', memory.get(key));
  const raw = [...memory.entries()];
  for (const list of [plans.mine(), plans.recent(), plans.mine()]) {
    assert.strictEqual(list.length, 1);
    assert.strictEqual(JSON.stringify(list[0]), JSON.stringify(bp));
  }
  assert.deepStrictEqual([...memory.entries()], raw);
  assert.strictEqual(writes, 0);
  // 能读到剩余几张不意味着有权丢弃损坏的那一张。读失败、坏库或同时写入时整库只读。
  assert.strictEqual(plans.save('probe'), null);
  assert.strictEqual(plans.importCode(good), false);
  assert.strictEqual(plans.remember(SA.S.d.vehicle), false);
  assert.strictEqual(plans.overwrite(0), false);
  assert.strictEqual(plans.rename(0, 'probe'), false);
  assert.strictEqual(plans.del(0), false);
  const getItem = context.localStorage.getItem;
  for (const damaged of ['{', 'null', '{}', '[]x']) {
    memory.set(key, damaged);
    assert.strictEqual(plans.save('probe'), null);
    assert.strictEqual(plans.importCode(good), false);
    assert.strictEqual(memory.get(key), damaged);
  }
  context.localStorage.getItem = () => { throw new Error('拒绝读取'); };
  assert.strictEqual(plans.save('probe'), null);
  assert.strictEqual(plans.importCode(good), false);
  let reads = 0;
  context.localStorage.getItem = () => ++reads === 1 ? null : JSON.stringify([bp]);
  assert.strictEqual(plans.save('probe'), null);
  assert.strictEqual(writes, 0);
  context.localStorage.getItem = getItem;
  memory.set(key, JSON.stringify([bp]));
  context.localStorage.setItem = setItem;
  // 未指定车体的图纸可以继续用于起步车。玩家绑定框架后，同一图纸不得移除限制或扩格记录。
  const start = plans.plan(payload);
  assert(!start.keepHull && start.target.unframed);
  assert(SA.S.switchHull('rocket', 'keep'));
  SA.S.d.hullExpansions.rocket = [[6, 7]];
  const bound = plans.plan(payload);
  assert(bound.keepHull && !bound.target.unframed);
  assert.strictEqual(bound.target.hullId, 'rocket');
  assert.deepEqual(bound.target.hullExpanded, [[6, 7]]);
  assert(plans.applyPlan(bound) && !SA.S.d.vehicle.unframed);
  const alternate = { ...payload, hullId: 'boudica' };
  assert.strictEqual(plans.plan(alternate).target.hullId, 'rocket');
  SA.S.d.hulls.unlocked.push('boudica');
  assert.strictEqual(plans.plan(alternate).target.hullId, 'boudica');
  assert.strictEqual(plans.plan(alternate, { keepHull: true }).target.hullId, 'rocket');
  const bipeds = SA.LEG_VARIANTS.filter(x => x.id === 'biped');
  assert.strictEqual(bipeds.length, 9);
  for (const look of bipeds) {
    const v = SA.V.create('唯一双足');
    v.body[SA.V.chassisRow('biped')][6] = { ...SA.newCell('biped', look.mt), look: look.look, unique: look.key };
    const round = SA.V.decode(SA.V.encode(v));
    assert(round && round.body[SA.V.chassisRow('biped')][6].unique === look.key);
  }
  return { rejected: badCodes.length, unchangedStorage: true, isolatedLibrary: true, uniqueBipeds: bipeds.length };
}
module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
