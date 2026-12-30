// 从公开示例原件起步，复用浏览器的脚本入口、Node 解析器及正式出战检查。
// 所有改坏的内容都留在内存或独立临时目录，绝不修改示例、玩家档和官方配置。
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const Mods = require('../js/mods');
const { readSource, validateDirectory } = require('./mod-validate');
const { SA, context } = require('./game-runtime').loadGame();
const catalog = SA.ModRuntime.catalog();
const root = path.resolve(__dirname, '../modding');
const example = path.join(root, 'examples/brassworks');
const source = readSource(example);
const image = 'textures/bands.json';
const official = () => JSON.stringify([SA.MODULES, SA.MODULE_ORDER, SA.CAMPAIGN, SA.RULES, catalog.messages]);
const before = official();
const saveKey = SA.Platform.keys.save;
const initialSave = context.localStorage.getItem(saveKey);
let refusals = 0;

// 每次从独立 JSON 重建，不能意外沿用前一次的无效输入。
function change(edit) {
  const data = JSON.parse(source.manifest);
  edit(data);
  return { manifest: JSON.stringify(data), files: source.files };
}
function reject(input, expectedPath, expectedFile = 'mod.json', host = catalog) {
  const result = Mods.parse(input, host);
  assert.equal(result.ok, false, expectedPath);
  assert.equal(result.pack, null);
  const problem = result.diagnostics[0];
  assert.equal(problem.file, expectedFile);
  assert.equal(problem.path, expectedPath, JSON.stringify(problem));
  for (const key of ['mod', 'file', 'path', 'expected', 'reason']) {
    assert.equal(typeof problem[key], 'string', JSON.stringify(problem));
    assert.ok(problem[key].length);
  }
  refusals++;
  return problem;
}

// 公开 Schema 必须和实际运行时一致。无 SA、无 DOM 的独立浏览器上下文也可载入同一脚本。
assert.deepEqual(Mods.schema, require('../modding/mod-v1.schema.json'));
assert.deepEqual(Mods.textureSchema, require('../modding/texture-v1.schema.json'));
const browser = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/mods.js'), 'utf8'), browser);
const validated = validateDirectory(example, catalog);
assert.equal(validated.ok, true, JSON.stringify(validated.diagnostics));
assert.equal(JSON.stringify(browser.SA.Mods.parse(source, catalog)), JSON.stringify(validated));
assert.equal(JSON.stringify(SA.Mods.parse(source, catalog)), JSON.stringify(validated));
assert.equal(JSON.stringify(readSource(example)), JSON.stringify(source));
assert.ok(Object.isFrozen(validated.pack.textures[0].rows));
assert.throws(() => { validated.pack.blueprints[0].cells[0].part = 'track'; }, TypeError);
assert.equal(Object.isFrozen(source.files), false);
assert.equal(Object.isFrozen(catalog.modules), false);

// 和离线演练命令使用同一宿主。示例同时展示省略框架、正式框架、单件涂装和派生件涂装。
const session = SA.ModRuntime.mount([source]);
assert.equal(session.ok, true, JSON.stringify(session.diagnostics));
const packId = validated.pack.id;
const scout = session.vehicle({ packId, blueprintId: 'scout' });
const guard = session.vehicle({ packId, blueprintId: 'guard' });
assert.ok(scout.unframed && !guard.unframed);
assert.equal(guard.hullId, 'rocket');
assert.equal(SA.PartVariants.has(scout.body[8][8]), false);
assert.equal(SA.PartVariants.view(guard.body[8][7]).paint.texture.id, 'bands');
assert.equal(SA.PartVariants.view(guard.body[8][8]).paint.texture.id, 'bands');
const baseGun = SA.mod(scout.body[8][8]);
const guardGun = SA.mod(guard.body[8][8]);
assert.equal(guardGun.hp, Math.round(baseGun.hp * 1.5));
assert.equal(guardGun.dmg, baseGun.dmg * 2);
assert.equal(guardGun.reload, baseGun.reload);
assert.equal(session.text({ packId, locale: 'en', key: 'unit_kilograms' }, 3), '3 kg');
for (const stageId of ['duel', 'advance']) {
  const result = session.simulate({ packId, stageId, playerId: 'scout' });
  assert.ok(result.t > 0 && result.events.p.fire > 0, stageId);
  assert.equal(!!result.mobStats?.spawned, stageId === 'advance');
}
assert.equal(session.simulate({ packId, stageId: 'duel', playerId: 'missing' }), null);
assert.equal(session.simulate({ packId, stageId: 'missing', playerId: 'scout' }), null);

// 与本版本真实的占格、层、火控、封存策略及模板能力逐项核对。
const listing = Mods.describe(catalog);
for (const part of listing.parts) {
  const officialPart = SA.MODULES[part.id];
  const footprint = SA.fp(part.id);
  assert.equal(part.layer, SA.V.layerOf(part.id));
  assert.equal(part.width, footprint.w);
  assert.equal(part.height, footprint.h);
  assert.equal(part.fireControl, SA.isGun(part.id));
  const cell = SA.newCell(part.id);
  const spec = SA.mod(cell);
  assert.equal(part.reactive, ['plate', 'armor', 'armor_heavy'].includes(part.id));
  assert.equal(part.defaults.hp, cell.hp);
  assert.equal(part.defaults.weight, SA.weightOf(cell));
  if (part.fireControl) {
    assert.equal(part.defaults.damage, spec.dmg || 0);
    assert.equal(part.defaults.heatUnit, spec.heatPerSec ? 'kJ/s' : 'kJ');
    assert.equal(part.defaults.burst, spec.pellets || spec.salvo || 1);
    assert.equal(part.defaults.recoil, spec.kick || 0);
    if (spec.piv) {
      assert.equal(part.defaults.pivot.x, spec.piv[0]);
      assert.equal(part.defaults.pivot.y, spec.piv[1]);
    }
  }
  assert.ok(!SA.isParkedPart(part.id) && !officialPart.unique && !officialPart.retired);
  if (part.template && part.fireControl) {
    assert.ok(Number.isFinite(officialPart.dmg) && officialPart.dmg > 0);
    assert.ok(Number.isFinite(officialPart.reload) && officialPart.reload > 0);
  }
}
assert.equal(listing.fields.length, 12);
assert.equal(listing.terrainOptions.length, listing.terrains.length);
assert.ok(Object.isFrozen(listing.terrainOptions));
for (const scene of listing.terrainOptions) {
  assert.ok(listing.terrains.includes(scene.id));
  assert.equal(scene.wave, listing.fields.includes(scene.id));
  assert.equal(scene.airborne, scene.wave && !['karst', 'channel'].includes(scene.id));
  assert.equal(scene.sculpt, SA.Battle.terrainSupportsSculpt(scene.id, false));
  assert.equal(scene.waveSculpt, scene.wave && SA.Battle.terrainSupportsSculpt(scene.id, true));
}
assert.ok(listing.terrainOptions.find(row => row.id === 'escarpment').sculpt);
assert.equal(listing.terrainOptions.find(row => row.id === 'tower').waveSculpt, false);
assert.ok(!JSON.stringify(listing).includes(catalog.messages.unit_kilograms));
assert.deepEqual(listing.parts.filter(part => part.template).map(part => part.id).sort(),
  [...Mods.schema.properties.parts.items.properties.template.enum].sort());

// 原始载荷限制。字段转义不能绕过重名检查，字符串内的引号或大括号也不能被当作声明。
reject({ manifest: {} }, '$');
reject({ manifest: '{' }, '$');
reject({ manifest: '[]' }, '$');
reject({ manifest: '['.repeat(15000) + ']'.repeat(15000) }, '$');
reject({ manifest: ' '.repeat(Mods.limits.manifestBytes + 1) }, '$');
reject({ manifest: '界'.repeat(Math.ceil(Mods.limits.manifestBytes / 3)) }, '$');
reject({ ...source, manifest: source.manifest.replace('"formatVersion"', '"id":"a","\\u0069d":"b","formatVersion"') }, '$.id');
reject({ ...source, manifest: source.manifest.replace('"budget": 8', '"budget": 8, "budget": 9') }, '$.waves[0].phases[1].budget');
reject({ ...source, manifest: source.manifest.replace('"hpScale": 1.5', '"hpScale": 1e999') }, '$.parts[0].hpScale');
reject({ ...source, manifest: source.manifest.replace('"hpScale": 1.5', '"__proto__": {}') }, '$.parts[0].__proto__');
reject({ ...source, script: () => {} }, '$');
let invoked = false;
reject({ get manifest() { invoked = true; } }, '$');
reject({ ...source, files: { get [image]() { invoked = true; } } }, '$');
assert.equal(invoked, false);
reject(change(data => { data.formatVersion = 2; }), '$.formatVersion');
reject(change(data => { data.version = '01.0.0'; }), '$.version');
reject(change(data => { data.id = 'constructor'; }), '$.id');
reject(change(data => { data.id = 'prototype'; }), '$.id');
reject(change(data => { data.id = 'a'.repeat(49); }), '$.id');
reject(change(data => { data.parts[0].id = 'mg_s'; }), '$.parts[0].id');
reject(change(data => { data.parts[0].template = 'brass_mg'; }), '$.parts[0].template');
reject(change(data => { data.parts[0].damageScale = '2'; }), '$.parts[0].damageScale');
reject(change(data => { data.parts[0].hpScale = -1; }), '$.parts[0].hpScale');
reject(change(data => { data.parts[0].reloadScale = 0; }), '$.parts[0].reloadScale');
reject(change(data => { data.parts[0].reloadScale = 1000.01; }), '$.parts[0].reloadScale');
reject(change(data => { data.parts[0].damageScale = 0.009; }), '$.parts[0].damageScale');
reject(change(data => { data.parts[0].template = 'plate'; }), '$.parts[0].damageScale');
const brokenGun = { ...catalog.modules.mg_s, reload: NaN };
reject(source, '$.parts[0].damageScale', 'mod.json', { ...catalog, modules: { ...catalog.modules, mg_s: brokenGun } });
reject(change(data => { data.parts[0].paint = 'missing'; }), '$.parts[0].paint');
reject(change(data => { data.parts.push(data.parts[0]); }), '$.parts[1].id');
reject(change(data => { data.parts = Array(257).fill(data.parts[0]); }), '$.parts');

// 路径严格限定为安全虚拟键，不能读盘或请求网络。资源文件自身也必须完整通过校验。
for (const name of ['../bands.json', 'textures/../a.json', 'textures\\a.json', 'textures/con.json',
  'textures/a%2fb.json', 'textures/A.json', 'https://example.invalid/a.json', 'C:/a.json', 'data:,a', 'textures/a.svg']) {
  reject(change(data => { data.textures[0].file = name; }), '$.textures[0].file');
}
const missingImage = reject({ ...source, files: {} }, '$', image);
assert.equal(missingImage.declaredAt, '$.textures[0].file');
assert.equal(missingImage.mod, packId);
const missingTemplate = reject(change(data => { delete data.parts[0].template; }), '$.parts[0].template');
assert.match(missingTemplate.expected, /cannon_s/);
const badWeight = reject(change(data => { data.parts[0].stats = { weight: '5' }; }), '$.parts[0].stats.weight');
assert.match(badWeight.expected, /数值.*0\.01.*1000000/);
const missingCount = reject(change(data => {
  data.parts[0].effects = [{ kind: 'split', spread: 60, damageScale: 1 }];
}), '$.parts[0].effects[0].count');
assert.match(missingCount.expected, /整数.*2.*32/);
const misspelled = reject(change(data => { data.parts[0].stats = { wieght: 5 }; }), '$.parts[0].stats.wieght');
assert.match(misspelled.expected, /weight/);
const missingSound = reject(change(data => {
  data.sounds = [{ id: 'shot', file: 'sounds/fire.wav' }];
}), '$', 'sounds/fire.wav');
assert.equal(missingSound.declaredAt, '$.sounds[0].file');
reject({ ...source, files: { ...source.files, 'x.js': '' } }, '$', 'x.js');
reject({ ...source, files: { [image]: ' '.repeat(Mods.limits.textureBytes + 1) } }, '$', image);
reject({ ...source, files: { [image]: '{"rows":["ab","a"]}' } }, '$.rows[1]', image);
const badPixel = reject({ ...source, files: { [image]: '{"rows":["f"]}' } }, '$.rows[0]', image);
assert.equal(badPixel.declaredAt, '$.textures[0].file');
reject({ ...source, files: { [image]: '{"rows":["x"]}' } }, '$.rows[0]', image);
reject({ ...source, files: { [image]: '{"rows":["."]}' } }, '$.rows', image);
reject(change(data => { data.materials[0].colors[0] = 'url()'; }), '$.materials[0].colors[0]');
reject(change(data => { data.paints[0].texture = 'missing'; }), '$.paints[0].texture');

// 引用、范围与宿主深查。缺锅炉的车结构合法，但不能靠格式正确绕过正式规则。
reject(change(data => { data.blueprints[0].hull = 'missing'; }), '$.blueprints[0].hull');
reject(change(data => { data.blueprints[1].cells[0].paint = 'missing'; }), '$.blueprints[1].cells[0].paint');
reject(change(data => { data.blueprints[1].cells[1].facing = 0; }), '$.blueprints[1].cells[1].facing');
reject(change(data => { data.blueprints[1].cells[1].autoDefend = 1; }), '$.blueprints[1].cells[1].autoDefend');
reject(change(data => { data.blueprints[0].cells[0].row = 11; }), '$.blueprints[0].cells[0]');
const overlap = reject(change(data => { data.blueprints[0].cells[1].col = 7; }), '$.blueprints[0].cells[1]');
assert.match(overlap.expected, /body.*row=8.*col=7/);
assert.match(overlap.reason, /mg_s.*cells\[0\].*boiler_s/);
reject(change(data => { data.blueprints[0].cells[0].part = 'biped'; }), '$.blueprints[0].cells[0].part');
reject(change(data => { data.blueprints[0].cells[0].part = 'boss_core'; }), '$.blueprints[0].cells[0].part');
reject(change(data => { data.blueprints[0].cells[0].part = 'missing'; }), '$.blueprints[0].cells[0].part');
reject(change(data => { data.blueprints[0].cells[0].group = 2; }), '$.blueprints[0].cells[0].group');
reject(change(data => { data.blueprints[0].cells[0].hp = 1; }), '$.blueprints[0].cells[0].hp');
reject(change(data => { data.blueprints[0].cells.shift(); }), '$.blueprints[0].cells');
reject(source, '$.blueprints[0]', 'mod.json', { ...catalog, checkBlueprint: undefined });
reject(change(data => { data.enemies[0].blueprint = 'missing'; }), '$.enemies[0].blueprint');
reject(change(data => { data.stages[0].enemy = 'missing'; }), '$.stages[0].enemy');
reject(change(data => { data.stages[0].reward = 1; }), '$.stages[0].reward');
reject(change(data => { data.stages[0].terrain = 'missing'; }), '$.stages[0].terrain');
reject(change(data => { data.stages[1].terrain = 'flat'; }), '$.stages[1].terrain');
reject(change(data => { data.stages[1].wave = 'missing'; }), '$.stages[1].wave');
reject(change(data => { data.stages[1].terrain = 'karst'; data.waves[0].support[0].kind = 'gyro_drone'; }), '$.stages[1].wave');
reject(change(data => { data.waves[0].phases[2].budget = 129; }), '$.waves[0].phases[2].budget');
reject(change(data => { data.waves[0].phases[1].progress = 0; }), '$.waves[0].phases[1].progress');
reject(change(data => { data.waves[0].phases[0].minGap = 11; }), '$.waves[0].phases[0].minGap');
reject(change(data => { data.waves[0].phases[0].minGap = 0.009; }), '$.waves[0].phases[0].minGap');
reject(change(data => { data.waves[0].phases[2].maxGap = 600.01; }), '$.waves[0].phases[2].maxGap');
reject(change(data => { data.waves[0].support[0].weight = 1000001; }), '$.waves[0].support[0].weight');
reject(change(data => { data.waves[0].phases[0].maxPack = 8; }), '$.waves[0].phases[0].maxPack');
reject(change(data => { data.waves[0].support[0].kind = 'supply_cart'; }), '$.waves[0].support[0].kind');
reject(change(data => { data.waves[0].support[1].kind = 'sentry'; }), '$.waves[0].support[1].kind');
reject(change(data => { data.languages[0].messages[0].key = 'missing'; }), '$.languages[0].messages[0].key');
for (const value of ['{{1}}', '{{0}} {{0}}', '{{0}}<b>', '{{0}}\u202e', '{{0}}\ud800']) {
  reject(change(data => { data.languages[0].messages[0].value = value; }), '$.languages[0].messages[0].value');
}

// 边界值本身允许使用。校验成功后还要检查倍率作用在派生枪上，不改变普通型号。
const boundary = change(data => {
  data.id = 'a'.repeat(48);
  data.version = '99999.99999.99999';
  Object.assign(data.parts[0], { hpScale: 1000, damageScale: 0.01, reloadScale: 0.01 });
  Object.assign(data.waves[0].phases[0], { minGap: 0.01, maxGap: 600, minPack: 1, maxPack: 128, budget: 128 });
  data.waves[0].support[0].weight = 1000000;
});
const bounded = SA.ModRuntime.mount([boundary]);
assert.equal(bounded.ok, true, JSON.stringify(bounded.diagnostics));
const modified = bounded.vehicle({ packId: bounded.packs[0].id, blueprintId: 'guard' });
assert.equal(SA.mod(modified.body[8][8]).hp, baseGun.hp * 1000);
assert.equal(SA.mod(modified.body[8][8]).reload, baseGun.reload * 0.01);
assert.equal(SA.mod(modified.body[8][8]).dmg, baseGun.dmg * 0.01);
assert.equal(SA.mod(guard.body[8][8]).dmg, baseGun.dmg * 2);

// 只含零件的包可以先校对，不必为每个试验参数反复创建关卡。这里只测试声明，不替宿主计算弹道。
function partsOnly(parts) {
  return { manifest: JSON.stringify({ formatVersion: 1, id: 'probe', version: '1.0.0', parts }) };
}
const gun = {
  id: 'test_gun', template: 'cannon_s', damageScale: 1000, hpScale: 0.01, reloadScale: 1000,
  stats: { width: 16, height: 12, weight: 0.01, hp: 10000000, armor: 0, ricochet: 1,
    damage: 1000000, speed: 20000, gravity: -100, burst: 32, burstGap: 0, spread: 180,
    recoil: 10000, heat: 0, reload: 0.01, penetration: 1000000, blastRadius: 2048 },
  projectile: { color: '#aa22FE', radius: 256, trail: 2048 },
  explosion: { color: '#abcdef', radius: 2048, shake: 128, hitStop: 2 },
  effects: [
    { kind: 'burn', damage: 3, heat: 5, duration: 1 },
    { kind: 'cool', amount: 20 },
    { kind: 'impulse', force: -100 },
    { kind: 'split', count: 32, spread: 360, damageScale: 0.01 },
    { kind: 'terrain', radius: 100, depth: -40 },
  ],
};
const functional = { id: 'test_tank', template: 'water', stats: { supply: 4, power: 2, water: 30, cooling: 2, dryCooling: 1 } };
// 装甲反应和单层破片只能挂到支持的原型和效果上。嵌套错误也要准确指出作者该改哪一项。
const plate = { id: 'test_plate', template: 'plate', reactive: { charges: 65535, threshold: 1000000, absorb: 0.01 } };
const cluster = { ...gun, fragment: { sounds: {}, explosion: { radius: 0 }, projectile: gun.projectile } };
assert.ok(Mods.parse(partsOnly([plate, cluster]), catalog).ok);
const badPart = (entry, path) => reject(partsOnly([entry]), '$.parts[0].' + path);
const missingCharge = badPart({ ...plate, reactive: { absorb: 1 } }, 'reactive.charges');
assert.equal(missingCharge.mod, 'probe');
assert.match(missingCharge.expected, /整数.*1.*65535/);
badPart({ ...plate, reactive: { charges: 1 } }, 'reactive.absorb');
badPart({ ...gun, reactive: plate.reactive }, 'reactive');
badPart({ ...functional, fragment: {} }, 'fragment');
badPart({ ...cluster, effects: [{ kind: 'cool', amount: 25 }] }, 'fragment');
for (const [key, value] of Object.entries({
  charges: 65536, absorb: 0, threshold: -1, spentPaint: 'unknown', effects: [],
})) {
  badPart({ ...plate, reactive: { ...plate.reactive, [key]: value } }, 'reactive.' + key);
}
badPart({ ...plate, reactive: { charges: '2', absorb: 2 } }, 'reactive.charges');
badPart({ ...plate, reactive: { ...plate.reactive, explosion: { texture: 'unknown' } } }, 'reactive.explosion.texture');
badPart({ ...gun, fragment: { effects: gun.effects } }, 'fragment.effects');
badPart({ ...gun, fragment: { projectile: { texture: 'unknown' } } }, 'fragment.projectile.texture');
badPart({ ...gun, fragment: { sounds: { fire: 'unknown' } } }, 'fragment.sounds.fire');
badPart({ ...gun, fragment: { sounds: { hit: 'unknown' } } }, 'fragment.sounds.hit');
badPart({ ...gun, fragment: { explosion: { shake: -1 } } }, 'fragment.explosion.shake');

const creative = Mods.parse(partsOnly([gun, functional]), catalog);
assert.ok(creative.ok, JSON.stringify(creative.diagnostics));
assert.deepEqual(creative.pack.parts, [gun, functional]);
assert.ok(Object.isFrozen(creative.pack.parts[0].effects[3]));
for (const [field, value] of Object.entries({ width: 17, height: 0, weight: 0, hp: 0, armor: -1, ricochet: 1.1,
  damage: -1, speed: 20001, gravity: -101, burst: 32.5, burstGap: -1, spread: 181, recoil: -1, heat: -1,
  reload: 0, penetration: -1, blastRadius: 2049, supply: -1, power: -1, water: -1, cooling: -1, dryCooling: -1, script: 'x' })) {
  reject(partsOnly([{ ...gun, stats: { [field]: value } }]), '$.parts[0].stats.' + field);
}
for (const [effect, key] of [
  [{ kind: 'unknown' }, 'kind'], [{ kind: 'burn', duration: 1 }, 'damage'],
  [{ kind: 'burn', damage: 1, duration: 0 }, 'duration'], [{ kind: 'cool', amount: 1, heat: 2 }, 'heat'],
  [{ kind: 'impulse', force: '3' }, 'force'], [{ ...gun.effects[3], count: 33 }, 'count'],
  [{ ...gun.effects[3], effects: gun.effects }, 'effects'], [{ ...gun.effects[4], depth: -2049 }, 'depth'],
]) reject(partsOnly([{ ...gun, effects: [effect] }]), '$.parts[0].effects[0].' + key);
reject(partsOnly([{ ...gun, effects: [gun.effects[0], gun.effects[0]] }]), '$.parts[0].effects[1].kind');
reject(partsOnly([{ ...functional, stats: { speed: 42 } }]), '$.parts[0].stats.speed');
reject(partsOnly([{ ...functional, sounds: { fire: 'x' } }]), '$.parts[0].sounds.fire');
reject(partsOnly([{ ...functional, projectile: gun.projectile }]), '$.parts[0].projectile');
reject(partsOnly([{ ...gun, sounds: { flight: 'missing' } }]), '$.parts[0].sounds.flight');
reject(partsOnly([{ ...gun, explosion: { texture: 'missing' } }]), '$.parts[0].explosion.texture');
reject(partsOnly([{ ...gun, projectile: { color: '#fff' } }]), '$.parts[0].projectile.color');
reject(change(data => { data.parts[0].projectile = { texture: 'bands' }; }), '$.parts[0].projectile.texture');
reject(change(data => { data.parts[0].stats = { height: 2 }; }), '$.blueprints[1].cells[2]');
reject(change(data => { data.parts[0].stats = { width: 16 }; }), '$.blueprints[1].cells[1]');
reject(change(data => { delete data.paints[0].material; }), '$.paints[0].material');
reject(change(data => { data.textures[0].frames = 2; }), '$.textures[0].frames');
reject(change(data => { data.waves[0].phases[2].progress = 0.3; }), '$.waves[0].phases[2].progress');
reject(change(data => { data.stages[1].terrain = 'channel'; data.waves[0].troop = 'gyro_drone'; }), '$.stages[1].wave');
assert.ok(Mods.parse(change(data => {
  data.waves[0].phases[1].progress = 0.12;
  data.waves[0].phases[2].progress = 0.97;
  data.waves[0].troop = 'flank_spider';
  data.enemies[0].style = 'rookie';
}), catalog).ok);

// 真实解码由媒体检查器覆盖。这里用同一份无像素、无音频内容的虚拟文件验证跨表引用和总量。
const mediaBrowser = vm.createContext({ SA: { ModMedia: { inspect: file => file.startsWith('textures/')
  ? { width: 4096, height: 4096 } : { duration: 25, channels: 2, sampleRate: 44100 } } } });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/mods.js'), 'utf8'), mediaBrowser);
const mapped = {
  formatVersion: 1, id: 'media', version: '1.0.0',
  textures: [{ id: 'sheet', file: 'textures/shot.webp', frames: 16, fps: 30 }],
  sounds: [{ id: 'noise', file: 'sounds/fire.wav', volume: 0.5, loop: false }],
  paints: [{ id: 'wrap', texture: 'sheet' }],
  parts: [{ ...gun, projectile: { texture: 'sheet' }, explosion: { texture: 'sheet' }, sounds: { fire: 'noise' } },
    { ...functional, paint: 'wrap', sounds: { interact: 'noise' } }],
};
function inspectSource(edit) {
  const data = JSON.parse(JSON.stringify(mapped));
  edit?.(data);
  const files = Object.fromEntries([...data.textures, ...data.sounds].map(row => [row.file, new Uint8Array(1)]));
  return mediaBrowser.SA.Mods.parse({ manifest: JSON.stringify(data), files }, catalog);
}
const numberOfFrames = inspectSource(data => { data.textures[0].frames = 17; }).diagnostics[0];
assert.equal(numberOfFrames.mod, 'media');
assert.equal(numberOfFrames.file, 'mod.json');
assert.equal(numberOfFrames.path, '$.textures[0].frames');
assert.match(numberOfFrames.expected, /textures\/shot\.webp.*4096/);
assert.match(numberOfFrames.reason, /17/);
const inspected = inspectSource();
assert.ok(inspected.ok, JSON.stringify(inspected.diagnostics));
assert.equal(inspected.pack.textures[0].width, 4096);
assert.equal(inspected.pack.sounds[0].channels, 2);
assert.equal(Object.hasOwn(inspected.pack, 'files'), false);
for (const [edit, issue] of [
  [data => { data.textures[0].frames = 3; }, '$.textures[0].frames'],
  [data => { data.sounds[0].file = 'sounds/../fire.wav'; }, '$.sounds[0].file'],
  [data => { data.sounds[0].file = 'sounds/fire.js'; }, '$.sounds[0].file'],
  [data => { data.sounds[0].loop = 1; }, '$.sounds[0].loop'],
  [data => { data.sounds[0].volume = -1; }, '$.sounds[0].volume'],
  [data => { data.textures = Array.from({ length: 3 }, (_, i) => ({ id: 't' + i, file: 'textures/t' + i + '.png' })); }, '$.textures[2].file'],
  [data => { data.sounds = Array.from({ length: 7 }, (_, i) => ({ id: 's' + i, file: 'sounds/s' + i + '.ogg' })); }, '$.sounds[6].file'],
]) {
  const invalid = inspectSource(edit);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.diagnostics[0].path, issue, JSON.stringify(invalid.diagnostics));
  refusals++;
}

// 同名包全部退回，其他合法包次序固定。导入失败与切换订阅均不允许影响正式数据。
const other = change(data => { data.id = 'another'; });
const conflict = Mods.mount([source, other, source], catalog);
assert.equal(conflict.ok, false);
assert.deepEqual(conflict.packs.map(pack => pack.id), ['another']);
assert.deepEqual(conflict.sourceIndices, [1]);
assert.equal(conflict.diagnostics[0].path, '$.id');
assert.deepEqual(conflict.diagnostics.map(d => d.sourceIndex), [0, 2]);
const syntax = Mods.mount([other, { manifest: '{\n  "id": ' }], catalog);
assert.equal(syntax.diagnostics[0].sourceIndex, 1);
assert.match(syntax.diagnostics[0].reason, /第 2 行/);
const sorted = Mods.mount([source, other], catalog), ordered = Mods.mount([other, source], catalog);
assert.deepEqual(sorted.packs, ordered.packs);
assert.deepEqual(sorted.sourceIndices, [1, 0]);
assert.deepEqual(ordered.sourceIndices, [0, 1]);
assert.deepEqual(Mods.mount([other, { manifest: '{}' }, source], catalog).sourceIndices, [0, 2]);
assert.equal(Mods.mount(Array(33).fill(source), catalog).packs.length, 0);
assert.equal(Mods.mount([source, { manifest: '{}' }], catalog).packs[0].id, 'brassworks');
assert.equal(Mods.mount([], catalog).ok, true);

// 真实文件层的边界在独立目录复现。只逐项清理本测试写出的文件。
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-mod-check-'));
const manifestFile = path.join(folder, 'mod.json');
const extraFile = path.join(folder, 'extra.js');
try {
  assert.equal(validateDirectory(folder, catalog).ok, false);
  fs.writeFileSync(manifestFile, Buffer.from([0xc3, 0x28]));
  assert.equal(validateDirectory(folder, catalog).diagnostics[0].reason, '文本编码无效');
  fs.writeFileSync(manifestFile, source.manifest);
  fs.writeFileSync(extraFile, '');
  assert.equal(validateDirectory(folder, catalog).diagnostics[0].file, 'extra.js');
} finally {
  for (const file of [extraFile, manifestFile]) {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
  fs.rmdirSync(folder);
}
assert.equal(official(), before);
assert.equal(context.localStorage.getItem(saveKey), initialSave);
console.log(JSON.stringify({ ok: true, refusals, parts: listing.parts.length, fields: listing.fields.length }));
