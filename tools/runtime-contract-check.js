/** 复核首页与开发工具的真实挂载、前置依赖和跨文件调用。全程使用内存档，不播放音频。 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const { gateway, modules, execute } = require('./game-runtime').entry;
/** 组内保持清单原序，分别重放直接试驾、回访、无预读及首战延后车间的执行顺序。 */
function loadByPhase(...batches) {
  const files = batches.flatMap(batch => modules.filter(script => batch.includes(script.group)).map(script => script.file));
  assert.equal(new Set(files).size, modules.length, '首页脚本重复或缺失');
  return execute([...gateway, ...files]);
}
const browser = loadByPhase(['title', 'save', 'play', 'workshop']);
const returned = loadByPhase(['title'], ['save'], ['play', 'workshop']);
const direct = loadByPhase(['title', 'save'], ['play', 'workshop']);
const opening = loadByPhase(['title'], ['save', 'play'], ['workshop']);
// 模拟器和两个实验室有意加载不同的子集。按 HTML 的实际顺序执行，缺少前置脚本要直接报错。
function toolRuntime(tool) {
  const html = read('tools/' + tool + '.html');
  const scripts = [...html.matchAll(/<script\b[^>]*src="\.\.\/(js\/[^"?]+)/g)];
  const files = scripts.map(match => match[1]);
  assert.equal(files.length, new Set(files).size, tool + ' 声明了重复脚本');
  return execute(files);
}

const simulated = toolRuntime('sim');
// 后台只借用剧情头像，内嵌试播页与拼装台才需要存档服务。三者不能相互补齐缺失依赖。
const author = toolRuntime('console');
assert.equal(typeof author.Input.canStart, 'function');
assert.equal(typeof author.Story.portrait, 'function');
assert.equal(author.S, undefined);
assert.equal(typeof toolRuntime('story-player').Story.talk, 'function');
const garage = toolRuntime('console-garage');
assert.equal(typeof garage.S.load, 'function');
assert.equal(typeof garage.CampUI.workbenchTrial.store, 'function');
assert.equal(typeof direct.CampUI.workbenchTrial.load, 'function');
assert.equal(typeof browser.CampUI.salvageDialog, 'function');
assert.equal(typeof browser.CampUI.unlockDialog, 'function');
assert.equal(browser.Camp.salvageDialog, undefined, '战役规则不得转发界面调用');
const turnLab = toolRuntime('turn-lab');
const modLab = toolRuntime('mod-lab');
for (const lab of [turnLab, modLab]) {
  assert.equal(lab.S, undefined, '实验室不得载入存档服务');
  assert.equal(lab.Story, undefined, '实验室不得初始化剧情');
  assert.equal(typeof lab.V.fromCells, 'function');
  assert.equal(typeof lab.Dyn.drivePose, 'function');
}
assert.equal(typeof turnLab.TurnView.draw, 'function');
for (const page of [browser, returned, direct, opening, garage, simulated, modLab]) {
  assert.equal(typeof page.Input.canStart, 'function');
  assert.equal(typeof page.Input.systemKey, 'function');
  assert.equal(typeof page.Input.editing, 'function');
  assert.equal(typeof page.TurnView.draw, 'function');
  assert.equal(typeof page.BattleDepth.create, 'function');
  assert.equal(typeof page.Battle.debug.canTurn, 'function');
  assert.equal(typeof page.Battle.debug.requestTurn, 'function');
}
assert.throws(() => execute(['js/ui.js']), /ui 必须在 input/);
assert.throws(() => execute(['js/arena.js', 'js/input.js']), /arena 必须在 input/);
assert.throws(() => execute(['js/battle-view.js']), /必须在/);
assert.equal(turnLab.Battle, undefined, '转身样机不能启动主战斗');
assert.equal(typeof modLab.ModRuntime.prepare, 'function');
assert.equal(typeof modLab.Battle.debug.playback, 'function');
assert.equal(typeof modLab.ModView.create, 'function');
assert.throws(() => execute(['js/mod-runtime.js']), /必须在/);

for (const runtime of [browser, returned, direct, opening, modLab]) {
  assert.equal(typeof runtime.Scenes.createQuality, 'function');
  assert.equal(typeof runtime.SteamView.create, 'function');
  assert.equal(typeof runtime.GauntletSites.draw, 'function');
  assert.equal(typeof runtime.GauntletView.warning, 'function');
  assert.equal(typeof runtime.GauntletView.lanePose, 'function');
  assert.equal(typeof runtime.GauntletView.posts, 'function');
  assert.equal(typeof runtime.GauntletView.arrive, 'function');
  assert.equal(typeof runtime.GauntletView.threats, 'function');
}
// 序战和车库不需要突围。突围运行链只在车间装入后完整，规则载入时不向这个延后分组取值。
assert.throws(() => execute(['js/gauntlet.js']), /必须在/);
assert.throws(() => execute(['js/convoy.js', 'js/gauntlet.js']), /steam-circuit/);
assert.throws(() => execute(['js/gauntlet-view.js']), /必须在/);
// 观察两台独立画笔与正式档的分界。工坊即使掉到最低档也不能读取、覆盖或重置正式档位。
function checkSceneQuality() {
  const { context, SA } = loadGame();
  const key = 'steam_arena_scene_fx_level';
  const preference = new Map([[key, '1']]);
  const accesses = [];
  context.sessionStorage = {
    getItem(name) {
      accesses.push(name);
      return preference.get(name) ?? null;
    },
    setItem(name, value) {
      accesses.push(name);
      preference.set(name, value);
    },
    removeItem(name) {
      accesses.push(name);
      preference.delete(name);
    },
  };
  context.console = { ...console, info() {} };
  vm.runInContext(read('js/scenes.js'), context, { filename: 'js/scenes.js' });
  const scenes = SA.Scenes;
  const first = scenes.createQuality();
  const second = scenes.createQuality();
  function slowFrames(quality) {
    // 只走画质观察。没有氛围贴图的独立场景仍使用完全相同的降档条件。
    for (let frame = 1; frame <= 14; frame++) {
      scenes.fxBack('forge', null, { quality, t: frame / 10, landscape: {} });
    }
  }
  slowFrames(first);
  assert.equal(first.level, 0);
  assert.equal(second.level, 2);
  assert.deepEqual(accesses, []);
  assert.equal(scenes.fxLevel(), 1);
  slowFrames(undefined);
  assert.equal(scenes.fxLevel(), 0);
  assert.equal(preference.get(key), '0');
  scenes.setFx(true);
  assert.equal(scenes.fxLevel(), 2);
  assert.equal(preference.has(key), false);
  assert.equal(first.level, 0);
}
checkSceneQuality();

const headless = loadGame().SA;
for (const runtime of [browser, returned, direct, opening, simulated, headless, modLab]) {
  assert.equal(typeof runtime.PartVariants.takeCharge, 'function');
  assert.equal(typeof runtime.PartVariants.isSpent, 'function');
  assert.equal(typeof runtime.Battle.terrainSupportsSculpt, 'function');
  assert.equal(typeof runtime.TerrainDamage.hasLooseSoil, 'function');
  assert.equal(typeof runtime.Convoy.deploy, 'function');
  assert.equal(typeof runtime.Convoy.steer, 'function');
  assert.equal(typeof runtime.Convoy.resolve, 'function');
  assert.equal(typeof runtime.Convoy.escort, 'function');
  assert.equal(typeof runtime.V.edgeContacts, 'function');
  assert.equal(typeof runtime.SteamCircuit.create, 'function');
  assert.equal(typeof runtime.Gauntlet.camera, 'function');
  assert.equal(typeof runtime.Gauntlet.protectIce, 'function');
  assert.equal(typeof runtime.Gauntlet.approach, 'function');
  assert.equal(typeof runtime.Gauntlet.turnForStranded, 'function');
}
for (const runtime of [browser, returned, direct, opening, simulated, headless]) {
  assert.equal(typeof runtime.Battle.simulate, 'function');
  assert.equal(typeof runtime.V.fromAscii, 'function');
  assert.equal(typeof runtime.S.Blueprints.mine, 'function');
  assert.equal(typeof runtime.S.Blueprints.previewConvoy, 'function');
  assert.equal(typeof runtime.CampUI.convoyTrial, 'function');
  for (const id of runtime.MODULE_ORDER) assert(runtime.MODULES[id], '没有登记模块 ' + id);
  runtime.S.load();
  assert.equal(runtime.S.d.opening.phase, 'duel');
}

/** 工具页按真实文件关系检查，包含直接打开的样机。归档页和故意探测已撤销接口的负向检查不作业务调用方。 */
const runtimeFiles = [...gateway, 'js/bootstrap.js', ...modules.map(script => script.file)];
const toolFiles = fs.readdirSync(__dirname).filter(file => /\.(js|html)$/.test(file) && !file.endsWith('-check.js'));
const codeFiles = fs.readdirSync(path.join(root, 'js')).filter(file => file.endsWith('.js'));
const sources = new Map();
for (const file of [...codeFiles.map(name => 'js/' + name), ...toolFiles.map(name => 'tools/' + name)]) {
  let text = read(file);
  if (file.endsWith('.html')) {
    // 仅扫描内联脚本。用空格保留原始行号，避免把样机说明里的历史接口当作可执行调用。
    text = text.replace(/(?:^|<\/script>)[\s\S]*?(?:<script\b[^>]*>|$)/gi, mask);
  }
  sources.set(file, text.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/[^\n]*/gm, mask));
}
function mask(value) {
  return value.replace(/[^\n]/g, ' ');
}

/** 启动时已挂载的属性以真实对象为准，另收集工具和延后回调的赋值。 */
const registered = new Set([...Object.keys(browser), ...Object.keys(headless)]);
for (const text of sources.values()) {
  const assignment = /\bSA(?:\s*\|\|=\s*\{\}\))?\.([\w$]+(?:\.[\w$]+)?)\s*(?:\|\||\?\?)?=(?!=|>)/g;
  for (const match of text.matchAll(assignment)) registered.add(match[1]);
}

/** 只检查已注册的公共服务和常量表。普通数据对象允许按车型缺少可选字段。 */
function publicApi(service) {
  if (!service || typeof service !== 'object') return false;
  return Object.values(Object.getOwnPropertyDescriptors(service)).some(field => typeof field.value === 'function');
}
const services = new Set(Object.keys(browser).filter(name => publicApi(browser[name])));
services.add('K');
function checkMember(name, field, location) {
  assert(registered.has(name), location + ' 未注册 SA.' + name);
  if (!field || !services.has(name)) return;
  const qualified = name + '.' + field;
  assert(field in browser[name] || registered.has(qualified), location + ' 缺少 SA.' + qualified);
}

/** 让 V8 仅解析实参，绝不执行源码。括号、对象、回调和模板中的逗号不会提前截断表达式。 */
function argumentsAt(text, offset) {
  const values = [];
  const boundary = /[,)]/g;
  boundary.lastIndex = offset;
  for (let token; (token = boundary.exec(text));) {
    const expression = text.slice(offset, token.index).trim();
    if (expression.startsWith('...')) return null;
    if (expression) {
      try {
        new vm.Script('(' + expression + '\n)');
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        continue;
      }
      values.push(expression);
    }
    if (token[0] === ')') return values;
    offset = boundary.lastIndex;
  }
  throw new Error('调用没有闭合');
}

/** 校验只有一种调用形式的公共入口。动态文案键交给多语言回归核对。 */
const arity = new Map([
  ['Input.canStart', 1], ['Input.systemKey', 1], ['Input.editing', 1], ['Input.protectSurface', 1],
  ['Config.get', 1], ['Config.replace', 2], ['Battle.start', 1],
  ['ModRuntime.mount', 1], ['Mods.candidates', 2], ['ModView.create', 0], ['Dyn.drivePose', 2],
  ['Mods.locate', 2], ['CampUI.matChip', 1], ['CampUI.unlockDialog', 2],
  ['TurnView.draw', 3], ['BattleDepth.create', 1], ['Battle.startState', 1], ['Battle.simulate', 1], ['Battle.setWingMode', 1],
]);
const messages = browser.Config.get('ui').messages;
let calls = 0;
function checkCall(method, parameters, location) {
  if (!parameters) return;
  calls++;
  if (method !== 'Config.text') {
    assert.equal(parameters.length, arity.get(method), location + ' SA.' + method + ' 实参数量不符');
    return;
  }
  assert(parameters.length, location + ' 缺少文案键');
  const literal = /^['"]([\w.-]+)['"]$/.exec(parameters[0]);
  if (!literal) return;
  const key = literal[1];
  const template = messages[key];
  assert.equal(typeof template, 'string', location + ' 未登记文案键 ' + key);
  const slots = [...template.matchAll(/\{\{(\d+)\}\}/g)].map(match => Number(match[1]) + 1);
  const required = Math.max(0, ...slots);
  assert.equal(parameters.length - 1, required, location + ' 占位参数数量不符 ' + key);
}

/** 闭包和可选链同样受检查，字段名严格区分大小写。输出可直接定位到文件与行号。 */
function inspect(file, text) {
  let previous = 0, line = 1;
  for (const match of text.matchAll(/\bSA\??\.([\w$]+)(?:\??\.([\w$]+))?/g)) {
    const [, name, field] = match;
    line += text.slice(previous, match.index).split('\n').length - 1;
    previous = match.index;
    const location = file + ':' + line;
    checkMember(name, field, location);
    const method = name + '.' + field;
    if (!arity.has(method) && method !== 'Config.text') continue;
    const offset = match.index + match[0].length;
    const call = /^\s*(?:\?\.)?\(/.exec(text.slice(offset));
    if (!call) continue;
    checkCall(method, argumentsAt(text, offset + call[0].length), location);
  }
}
// 用特意写错的微型代码证明检查能抓到闭包、可选链、错参和缺字段；这些字符串不会进入产品。
assert.throws(() => inspect('反例', '() => SA.I18N?.lang'), /未注册/);
assert.throws(() => inspect('反例', '() => SA.I18n?.lang'), /缺少/);
assert.throws(() => inspect('反例', 'SA.Battle.start()'), /实参数量不符/);
assert.throws(() => inspect('反例', 'SA.Config.text("page_title", 1)'), /占位参数数量不符/);
assert.throws(() => inspect('反例', 'SA.K.missingField'), /缺少/);
calls = 0;
for (const [file, text] of sources) inspect(file, text);
console.log('契约检查通过，入口脚本 %d 份，源码和工具 %d 份，校验调用 %d 处。', runtimeFiles.length, sources.size, calls);
