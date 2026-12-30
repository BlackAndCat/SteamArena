// 本地预览只跳转地址，保留查询和锚点。无论发布环境如何，缓存都不能回灌。
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '../js/config.js'), 'utf8');
const oldStage = JSON.stringify({ records: {} });
const oldText = JSON.stringify({ values: { 'story:e2e': '旧作者台词' }, removedElements: [] });
const cache = new Map([['steam_arena_stage_cars_local_v1', oldStage], ['sa-text-steam-arena-zh-CN', oldText]]);
let redirected = '', storageWrites = 0;
const storage = { getItem: key => cache.get(key) || null, setItem: () => { storageWrites++; } };
const filePage = { currentScript: { src: 'file:///Z:/SteamArena/js/config.js' }, title: '测试页' };
const fileLocation = { href: 'file:///Z:/SteamArena/tools/console.html?ch=0#original', protocol: 'file:',
  search: '?ch=0', hash: '#original', replace: url => { redirected = url; } };
vm.runInNewContext(source, { window: { SA: {} }, document: filePage, location: fileLocation,
  localStorage: storage, URL, Map, XMLHttpRequest: class {} });
assert.strictEqual(redirected, 'http://localhost:5173/tools/console.html?ch=0#original');
const httpPage = { currentScript: { src: 'http://localhost:5173/js/config.js' } };
for (const release of [false, true]) {
  const location = new URL(redirected);
  location.hash = '#sa-config-migrate=invalid';
  vm.runInNewContext(source, {
    window: { SA: { RELEASE: release } }, document: httpPage, location, localStorage: storage, URL, Map,
    XMLHttpRequest: class {
      constructor() { throw new Error('配置初始化不得上传缓存'); }
    },
  });
}
assert.strictEqual(cache.get('steam_arena_stage_cars_local_v1'), oldStage);
assert.strictEqual(cache.get('sa-text-steam-arena-zh-CN'), oldText);
assert.strictEqual(storageWrites, 0);
console.log('本机文件跳转、锚点和作者原件隔离通过');
