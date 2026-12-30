// 以主仓首页为准检查发布边界。只在内存提供受保护内容，不打包、不上传、不写作者文件。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { entry } = require('./game-runtime');
const root = path.resolve(__dirname, '..');
const files = [...entry.gateway, ...entry.modules.map(module => module.file)];
const config = name => fs.readFileSync(path.join(root, 'config', name + '.json'), 'utf8');

function checkSurface(game) {
  assert(game.RELEASE && !game.LOCAL_PREVIEW);
  for (const [service, denied] of [
    [game, ['dev', 'reset', 'FreeArena']],
    [game.Camp, ['dev']],
    [game.CampUI, ['devPanel', 'sandbox', 'workbenchTrial', 'feelTrial', 'terrainTrial']],
    [game.S, ['reset', 'replaceWithStarter']],
    [game.Battle, ['debug', 'simulate', 'startState']],
    [game.YardChat, ['validateSettings', 'setSettings', 'validateGroups', 'write', 'inherit', 'save']],
    [game.StoryDev, ['setEnabled', 'editor', 'browser', 'refreshConsoleLabel']],
    [game.Text, ['set', 'save', 'toggle', 'enterEdit', 'exitEdit']],
  ]) {
    for (const key of denied) assert.equal(service[key], undefined, '不应暴露编辑或调试方法 ' + key);
  }
  assert.equal(game.StoryDev.enabled(), false);
  for (const method of [game.S.restartGame, game.Text.get, game.Text.init, game.StoryDev.before,
    game.StoryDev.after, game.YardChat.read, game.YardChat.settings, game.YardChat.createPlayer]) {
    assert.equal(typeof method, 'function');
  }
}

// 正式网页与本机预览加载同一份作者稿。双语与剧情触发另由专项回归逐条审计。
async function fullContent() {
  assert.equal(files[0], 'js/release.js');
  assert(files.every(file => /^js\/[\w-]+\.js$/.test(file) && fs.existsSync(path.join(root, file))));
  assert(files.indexOf('js/platform.js') < files.indexOf('js/config.js'));
  const game = entry.execute(files, { url: 'https://example.invalid/' });
  const local = entry.execute(files);
  assert(local.LOCAL_PREVIEW && !local.RELEASE && local.Battle.debug);
  checkSurface(game);
  game.S.load();
  await game.Text.ready;
  const document = JSON.parse(config('text'));
  for (const [key, value] of Object.entries(document.values)) assert.equal(game.Text.get(key), value, key);
  assert.equal(JSON.stringify(game.STORY), JSON.stringify(local.STORY));
  const stages = game.CAMPAIGN.flatMap((chapter, ci) => chapter.stages.map((_, si) => game.Camp.stage(ci, si)));
  assert.equal(stages.length, 34);
  assert.equal(game.Camp.chapterCount(), 6);
  const gifts = new Set();
  for (const stage of stages) {
    assert(stage.name && stage.blurb && stage.rewardItems.length && stage.vehicle);
    assert(game.V.stats(stage.vehicle).canDeploy, stage.stageRef);
    const gift = stage.rewardItems[0];
    gifts.add(gift.key || gift.id);
  }
  assert.equal(gifts.size, 34);
  const audio = Object.entries(game.Audio.BANK).filter(([, bank]) => !bank.synth)
    .flatMap(([name, bank]) => Array.from({ length: bank.n }, (_, index) => game.Audio.file(name, index)));
  // 只核对路径存在，绝不打开、播放或解码长音频。
  for (const file of audio) assert(fs.existsSync(path.join(root, 'audio', file)), file);
  const snapshot = JSON.stringify(game.S.d);
  for (const stageKey of [undefined, '0,1', '3,0', '2,5', 'bad']) {
    game.S.settleBattle({ mode: 'campaign', win: true, replay: false, playerVehicle: game.V.clone(game.S.d.vehicle),
      prize: 99, survivors: [], opts: { stageKey, rewardMoney: true } });
    assert.equal(JSON.stringify(game.S.d), snapshot, '越关结算改变了正式进度');
  }
  game.Camp.isDesignMode = () => true;
  assert.equal(game.S.restartGame(), false);
  assert.equal(JSON.stringify(game.S.d), snapshot);
  return { stages: stages.length, gifts: gifts.size, audio: audio.length, text: Object.keys(document.values).length };
}

// 用首章独立内容源做物理裁剪契约试验。传给引擎的对象中不存在后五章、对应的车辆和突围表。
// 此处不制作发行包，也不替制作人决定正式试玩版的范围。
function firstChapter() {
  const content = JSON.parse(config('content'));
  content.CAMPAIGN = content.CAMPAIGN.slice(0, 1);
  content.BOSS_CARS = {};
  content.BOSS_FITTINGS = {};
  content.BOSS_FITTING_BASELINES = {};
  content.SIDE_LINES = [];
  const cars = JSON.parse(config('stage-cars'));
  cars.targets = cars.targets.filter(key => key.startsWith('0:'));
  cars.records = Object.fromEntries(cars.targets.map(key => [key, cars.records[key]]));
  const rules = JSON.parse(config('rules'));
  rules.league.camp = [1, 2, 3];
  rules.league.gauntlet.fields = [];
  const supplied = new Map([
    ['content', JSON.stringify(content)], ['stage-cars', JSON.stringify(cars)], ['rules', JSON.stringify(rules)]
  ]);
  for (const key of ['ui', 'text', 'i18n', 'modules', 'hulls']) supplied.set(key, config(key));
  const reads = [];
  const bridge = { version: 1, readConfig(name) { reads.push(name); return supplied.get(name); } };
  const game = entry.execute(files, { url: 'file:///offline/index.html', bridge });
  checkSurface(game);
  game.S.load();
  assert.equal(game.Camp.chapterCount(), 1);
  assert.equal(game.Camp.stage(1, 0), null);
  assert.equal(game.StageCars.targetKeys().length, 3);
  assert.equal(game.Gauntlet.fields.length, 0);
  assert.equal(game.ModRuntime.catalog().fields.length, 0);
  for (let index = 0; index < 3; index++) {
    assert.equal(game.Camp.current().stageRef, '0:' + index);
    game.Camp.win();
    assert(game.S.save());
    game.S.load();
  }
  assert(game.Camp.done());
  assert.equal(game.Camp.current(), null);
  assert(!game.S.arenaEntries('camp').some(row => row.next));
  assert.throws(() => game.Config.get('absent'), /宿主未提供配置/);
  assert.throws(() => game.Config.get('../content'), /非法配置名/);
  assert.deepEqual(reads.filter(name => !supplied.has(name)), ['absent']);
  return { chapters: game.Camp.chapterCount(), stages: cars.targets.length, webFallback: false };
}

async function run() {
  const full = await fullContent();
  console.log(JSON.stringify({ full, sample: firstChapter() }));
}
run().catch(error => { console.error(error); process.exitCode = 1; });
