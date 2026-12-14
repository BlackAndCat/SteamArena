// 发行包内容专项检查：正式配置逐字节一致，挑战编排与作者车辆可由配置读取。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { install: installConfig } = require('./config-node');
const { loadGame } = require('./game-runtime');

const root = path.resolve(__dirname, '..');
const packageRoot = path.resolve(process.argv[2] || path.join(root, 'tools/out/release'));
const sourceRoot = path.resolve(process.argv[3] || root);
const configNames = fs.readdirSync(path.join(sourceRoot, 'config')).filter(name => name.endsWith('.json')).sort();
assert(configNames.length > 0, '正式配置目录为空');
for (const name of configNames)
  assert.deepEqual(fs.readFileSync(path.join(packageRoot, 'config', name)),
    fs.readFileSync(path.join(sourceRoot, 'config', name)), `${name} 未逐字节进入发行包`);
assert.deepEqual(fs.readFileSync(path.join(packageRoot, 'js/stage-cars.js')),
  fs.readFileSync(path.join(sourceRoot, 'js/stage-cars.js')), '关卡车入口未逐字节进入发行包');

const context = { SA: { RELEASE: true } };
context.window = context;
installConfig(context, packageRoot);
const text = context.SA.Config.get('text');
assert(text.values && typeof text.values === 'object' && Array.isArray(text.removedElements));
const game = loadGame().SA;
context.SA.CAMPAIGN = game.CAMPAIGN;
// 发布内容只允许保留纯操作按键说明，不再携带开场、战前、战后、功能解锁或章节台词。
for (const doc of [text, context.SA.Config.get('lang-en').text]) {
  for (const [key, raw] of Object.entries(doc.values)) {
    if (key.startsWith('story:')) {
      // 双人舱导航会读取这个数组的长度，空数组表示没有演出。
      if (key === 'story:feat.pip_pair') { assert.deepEqual(JSON.parse(raw), []); continue; }
      // 这两条是非阻塞的操作提示，仍须检查没有说话人或剧情场景。
      const hint = key === 'story:guide.arena.lever' || key === 'story:guide.garage.tank';
      assert(hint || key.startsWith('story:tutorial.controls.'), '发行包保留了剧情内容 ' + key);
      assert(JSON.parse(raw).every(line => !line.who && !line.scene), '操作说明含有剧情角色或场景');
    }
    if (key.startsWith('home:chat:pool:')) assert.deepEqual(JSON.parse(raw), []);
  }
}
const gifts = new Set();
for (let ci = 0; ci < context.SA.CAMPAIGN.length; ci++) {
  for (let si = 0; si < context.SA.CAMPAIGN[ci].stages.length; si++) {
    if (context.SA.CAMPAIGN[ci].stages[si].unfinished) continue;   // 跳过去先做后面的关时留下的占位空关
    const stage = game.Camp.stage(ci, si);
    assert(stage?.name && stage.blurb && stage.rewardItems.length >= 1, '缺少 Boss 特色或赠品');
    const gift = stage.rewardItems[0], key = gift.key || gift.id;
    assert(!gifts.has(key), '重复首胜主奖励 ' + key);
    gifts.add(key);
    assert(stage?.vehicle || stage?.rows, `关卡 ${ci},${si} 缺少有效车辆`);
  }
}
assert.equal(gifts.size, 34);
console.log(`作者内容检查通过：${configNames.length} 份配置逐字节一致，34 个首胜主奖励、挑战资料和关卡车可读`);
