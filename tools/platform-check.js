// 桌面壳通过同步本地镜像提供两个正式槽。使用内存桥复测读写、云前置、成就、只读配置与坏桥。
'use strict';
const assert = require('node:assert/strict');
const createPlatform = require('../js/platform');
const { entry } = require('./game-runtime');

function memory() {
  const data = new Map();
  return {
    data,
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, value); return true; },
    removeItem(key) { data.delete(key); return true; }
  };
}

async function run() {
  const localStorage = memory();
  const web = createPlatform({ localStorage });
  assert.equal(web.workshopAvailable, false);
  assert.deepEqual(await web.subscriptions(), []);
  assert.equal(web.readConfig, null);
  assert.throws(() => createPlatform({ SA_STEAM: { version: 2 } }), /版本/);
  for (const field of ['ready', 'subscriptions', 'readConfig', 'syncProgress']) {
    assert.throws(() => createPlatform({ SA_STEAM: { version: 1, [field]: {} } }), new RegExp(field));
  }
  assert.throws(() => createPlatform({ SA_STEAM: { version: 1, storage: {} } }), /getItem/);
  assert.throws(() => createPlatform({ get localStorage() { throw Error('denied'); } }).storage.getItem(web.keys.save), /denied/);

  const storage = memory();
  const progress = [];
  const bridge = {
    version: 1, storage,
    ready: async () => 'mirror',
    subscriptions: async () => [],
    syncProgress: value => progress.push(value),
  };
  const platform = createPlatform({ localStorage, SA_STEAM: bridge });
  const { keys } = platform;
  assert.equal(await platform.ready, 'mirror');
  assert.equal(platform.workshopAvailable, true);
  for (const key of Object.values(keys)) platform.storage.setItem(key, key);
  assert.deepEqual([...storage.data.keys()], [keys.save, keys.blueprints]);
  assert.deepEqual([...localStorage.data.keys()], [keys.story, keys.board, keys.design, keys.trial]);
  for (const key of Object.values(keys)) {
    assert.equal(platform.storage.getItem(key), key);
    platform.storage.removeItem(key);
    assert.equal(platform.storage.getItem(key), null);
  }
  // 远端拒绝或不小心返回 Promise 时绝不冒充同步写入成功，也不切换成另一个本机档。
  for (const answer of [false, undefined, null, Promise.resolve(true)]) {
    const broken = { version: 1, storage: { getItem: () => ({}), setItem: () => answer, removeItem: () => answer } };
    const api = createPlatform({ localStorage, SA_STEAM: broken });
    assert.throws(() => api.storage.getItem(keys.save), /原串/);
    assert.throws(() => api.storage.setItem(keys.save, '{}'), /确认写入/);
    assert.throws(() => api.storage.removeItem(keys.blueprints), /确认写入/);
  }

  // 真实首页依赖清单在本机有可信桥时仍关闭开发权限。模拟本地已保存、异步成就再处理。
  const files = entry.gateway.concat(entry.modules.map(item => item.file));
  const game = entry.execute(files, { bridge, storage: localStorage });
  assert.equal(game.RELEASE, true);
  game.S.load();
  assert(game.S.save());
  assert(game.S.Blueprints.save('probe'));
  await Promise.resolve();
  assert.equal(progress.length, 1);
  assert.deepEqual({ ...progress[0] }, { chapter: 0, stage: 0, completed: false, championships: 0 });
  assert.equal(JSON.parse(storage.getItem(keys.save)).formatVersion, 4);
  assert.equal(JSON.parse(storage.getItem(keys.blueprints)).length, 1);
  assert.equal(localStorage.getItem(keys.save), null);
  game.S.load({ preview: true });
  game.S.save();
  await Promise.resolve();
  assert.equal(progress.length, 1);
  game.S.load();
  await Promise.resolve();
  assert.equal(progress.length, 2);
  const before = storage.getItem(keys.save);
  storage.setItem = () => false;
  game.S.d.money += 1;
  assert.equal(game.S.save(), false);
  assert.equal(game.S.Blueprints.save('probe'), null);
  await Promise.resolve();
  assert.equal(progress.length, 2);
  assert.equal(storage.getItem(keys.save), before);
  console.log(JSON.stringify({ slots: storage.data.size, progress: progress.length, previewWrites: 0, refused: true }));
}
run().catch(error => { console.error(error); process.exitCode = 1; });
