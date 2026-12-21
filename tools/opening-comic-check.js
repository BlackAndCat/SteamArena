/* 无字漫画等待玩家逐格操作；验证计时、按住防抖、图片失败与结束只回调一次。 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../js/story.js'), 'utf8');
const begin = source.indexOf('  function playOpeningComic(done) {');
const end = source.indexOf('\n  return { title,', begin);
assert(begin > 0 && end > begin);
function run() {
  const keys = new Map(), timers = new Map(), pictures = [], calls = [], drawing = [];
  let nextTimer = 0, complete = 0;
  const body = { append(page) { this.page = page; page.isConnected = true; } };
  const h = (tag, props = {}, ...children) => ({ ...props, tag, children: children.flat(Infinity), isConnected: false,
    classList: { add() {} }, focus() {},
    remove() { this.isConnected = false; },
    getContext() { return { imageSmoothingEnabled: true, drawImage: (...args) => drawing.push(args) }; } });
  const context = { h, document: { body,
    addEventListener: (kind, handler) => keys.set(kind, handler),
    removeEventListener: kind => keys.delete(kind) },
    Image: class { constructor() { pictures.push(this); this.naturalWidth = 936; } },
    SA: { Config: { text: key => key }, Audio: { play: (...args) => calls.push(args) } },
    setTimeout: (fn, ms) => { const id = ++nextTimer; timers.set(id, { fn, ms }); return id; },
    clearTimeout: id => timers.delete(id),
  };
  vm.createContext(context);
  vm.runInContext(source.slice(begin, end) + '\nthis.start = playOpeningComic;', context);
  const start = () => context.start(() => complete++);
  const key = (value, repeat = false) => keys.get('keydown')?.({ key: value, repeat, preventDefault() {}, stopImmediatePropagation() {} });
  start();
  assert.equal(timers.size, 1, '图片加载时保留失败超时出口');
  pictures[0].onload();
  assert.equal(drawing.length, 1);
  assert.equal(timers.size, 0, '图片载入后不再自动翻页');
  assert.deepEqual(drawing.at(-1).slice(1), [0, 0, 936, 349, 0, 0, 936, 349]);
  key('Enter', true); assert.equal(drawing.length, 1, '按住按键不能翻格');
  key('Enter'); assert.equal(drawing.length, 2);
  body.page.onclick(); assert.equal(drawing.length, 3);
  key(' '); assert.equal(drawing.length, 4);
  body.page.onclick(); assert.equal(drawing.length, 5);
  assert.equal(complete, 0, '最后一格也等待玩家确认');
  key('Enter'); assert.equal(complete, 1); assert.equal(keys.size, 0);
  body.page.onclick(); assert.equal(complete, 1);
  assert.equal(calls.length, 5, '每格轻响一次，不跟按住重复触发');
  start(); pictures[1].onload(); key('Escape'); assert.equal(complete, 2);
  start(); pictures[2].onerror(); assert.equal(complete, 3);
  start(); [...timers.values()].at(-1).fn(); assert.equal(complete, 4);
  assert.equal(keys.size, 0);
  // 两倍高清原稿必须仍然逐格对齐，特别是第三、四格之间的宽分隔线。
  start();
  Object.assign(pictures[4], { naturalWidth: 1872, naturalHeight: 3360 });
  pictures[4].onload();
  for (const [y, height] of [[0, 698], [706, 622], [1336, 652], [2030, 644], [2684, 676]]) {
    assert.deepEqual(drawing.at(-1).slice(1), [0, y, 1872, height, 0, 0, 1872, height]);
    key('Enter');
  }
  assert.equal(complete, 5);
}
run();
console.log('五格漫画手动翻页、按住防抖、跳过与图片失败出口通过');
