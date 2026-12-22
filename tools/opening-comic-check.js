/* 高清无字漫画逐格播放：校验原生尺寸、松按防抖、旧图兜底和完成一次。 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../js/story.js'), 'utf8');
const begin = source.indexOf('  function playOpeningComic(done) {');
const end = source.indexOf('\n  return { title,', begin);
assert(begin > 0 && end > begin);

// 直接读取 PNG 头核对资源，避免代码引用不存在、尺寸不足或比例错误的素材。
for (let i = 1; i <= 5; i++) {
  const data = fs.readFileSync(path.join(__dirname, `../img/opening-comic/road-home-panel-${i}-hd.png`));
  const width = data.readUInt32BE(16), height = data.readUInt32BE(20);
  assert(width >= 1920, `第${i}格宽度不足高清要求`);
  assert(Math.abs(width / height - 2.8) < 0.03, `第${i}格不是约2.8比1`);
}

function setup() {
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
    Image: class { constructor() { pictures.push(this); this.naturalWidth = 2098; this.naturalHeight = 749; } },
    SA: { Config: { text: key => key }, Audio: { play: (...args) => calls.push(args) } },
    setTimeout: (fn, ms) => { const id = ++nextTimer; timers.set(id, { fn, ms }); return id; },
    clearTimeout: id => timers.delete(id),
  };
  vm.createContext(context);
  vm.runInContext(source.slice(begin, end) + '\nthis.start = playOpeningComic;', context);
  context.start(() => complete++);
  const key = (value, type = 'keydown', repeat = false) => keys.get(type)?.({ type, key: value, repeat, preventDefault() {}, stopImmediatePropagation() {} });
  const press = value => { key(value); key(value, 'keyup'); };
  const click = (detail = 1) => body.page.onclick({ detail });
  const load = i => pictures[i].onload();
  const fail = i => pictures[i].onerror();
  const timeout = () => { const [id, timer] = [...timers.entries()].at(-1); timers.delete(id); timer.fn(); };
  return { keys, timers, pictures, calls, drawing, key, press, click, load, fail, timeout, complete: () => complete };
}

// 五张完整原生图只各画一次。预加载后没有定时翻页，最后一格仍等主动确认。
const normal = setup();
assert.equal(normal.timers.size, 1);
normal.key('Enter', 'keyup');
for (let i = 1; i <= 5; i++) normal.load(i);
assert.equal(normal.drawing.length, 1);
assert.equal(normal.timers.size, 0);
assert.deepEqual(normal.drawing[0].slice(1), [0, 0, 2098, 749, 0, 0, 2098, 749]);
normal.key('Enter'); normal.key('Enter', 'keydown', true);
assert.equal(normal.drawing.length, 1, '按住不能翻格');
normal.key('Enter', 'keyup'); assert.equal(normal.drawing.length, 2);
normal.click(0); assert.equal(normal.drawing.length, 2, '键盘合成点击导致多翻一格');
normal.click(2); assert.equal(normal.drawing.length, 2, '双击的第二下多翻一格');
normal.click(); assert.equal(normal.drawing.length, 3);
normal.press(' '); assert.equal(normal.drawing.length, 4);
normal.key('Enter'); normal.click(); normal.key('Enter', 'keyup');
assert.equal(normal.drawing.length, 5, '键鼠混用时旧按键松开多翻一格');
assert.equal(normal.complete(), 0);
normal.press('Enter'); assert.equal(normal.complete(), 1);
normal.click(); normal.load(0); normal.fail(3);
assert.equal(normal.complete(), 1); assert.equal(normal.keys.size, 0);
assert.equal(normal.calls.length, 5);

// 任一高清图失败均按旧整页坐标兜底；后续高清图不受影响。
const fallback = setup();
Object.assign(fallback.pictures[0], { naturalWidth: 1872, naturalHeight: 3360 });
fallback.load(0);
for (let i = 1; i <= 5; i++) fallback.fail(i);
for (const [y, height] of [[0, 698], [706, 622], [1336, 652], [2030, 644], [2684, 676]]) {
  assert.deepEqual(fallback.drawing.at(-1).slice(1), [0, y, 1872, height, 0, 0, 1872, height]);
  fallback.press('Enter');
}
assert.equal(fallback.complete(), 1);
const mixed = setup();
Object.assign(mixed.pictures[0], { naturalWidth: 936, naturalHeight: 1680 });
mixed.load(0); mixed.fail(1); mixed.load(2); mixed.click();
assert.strictEqual(mixed.drawing.at(-1)[0], mixed.pictures[2]);

// 当前高清图卡住时使用已加载旧图；双重失败或双重卡住只退出一次。
const delayed = setup();
delayed.load(0); delayed.timeout();
assert.equal(delayed.drawing.length, 1); assert.equal(delayed.complete(), 0);
delayed.load(1); assert.equal(delayed.drawing.length, 1, '迟到高清图覆盖已显示格');
const failed = setup(); failed.fail(0); failed.fail(1);
assert.equal(failed.complete(), 1); assert.equal(failed.keys.size, 0);
const stuck = setup(); stuck.timeout(); stuck.load(1); stuck.fail(0);
assert.equal(stuck.complete(), 1); assert.equal(stuck.keys.size, 0);
const skipped = setup(); skipped.press('Escape'); skipped.load(1);
assert.equal(skipped.complete(), 1); assert.equal(skipped.timers.size, 0);
console.log('五张高清漫画尺寸、逐格松按、长按防抖、旧原画兜底、超时和完成一次通过');
