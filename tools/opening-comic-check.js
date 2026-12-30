/* 开场转场回归：核对保留原图、两句文字、松按防抖和车间准备完成后只进入一次。 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../js/story.js'), 'utf8');
const begin = source.indexOf('  function playOpeningComic(done) {');
const end = source.lastIndexOf('\n  return {');
assert(begin > 0 && end > begin);

// 五格漫画已退出播放流程，保留原高清资源的尺寸检查。
for (let i = 1; i <= 5; i++) {
  const data = fs.readFileSync(path.join(__dirname, `../img/opening-comic/road-home-panel-${i}-hd.png`));
  const width = data.readUInt32BE(16), height = data.readUInt32BE(20);
  assert(width >= 1920, `第${i}格宽度不足高清要求`);
  assert(Math.abs(width / height - 2.8) < 0.03, `第${i}格不是约2.8比1`);
}

// 只模拟转场用到的 DOM、按键与计时器。替换节点后仍可投递旧回调，验证不会重复进入车间。
function setup(lang = 'zh', gameReady) {
  const keys = new Map(), timers = new Map();
  let complete = 0;
  const body = { append(page) { this.page = page; page.isConnected = true; } };
  const h = (tag, props = {}, ...children) => ({ ...props, tag, className: props.class, children, isConnected: false,
    focus() {}, append(node) { this.children.push(node); },
    remove() { this.isConnected = false; },
    replaceWith(node) { this.remove(); body.append(node); } });
  const track = h('progress'), retry = h('button');
  const context = { h, track, retry, document: { body,
    addEventListener: (kind, handler) => keys.set(kind, handler),
    removeEventListener: kind => keys.delete(kind) },
    SA: { I18n: { locale: lang }, gameReady },
    setTimeout: (fn, ms) => { timers.set(fn, ms); return fn; },
    clearTimeout: fn => timers.delete(fn),
  };
  vm.runInNewContext(source.slice(begin, end) + '\nthis.start = playOpeningComic;', context);
  context.start(() => complete++);
  const page = body.page, card = page.children[0], [timeout] = timers.keys();
  assert.equal(page.tag, 'button');
  assert.equal(timers.size, 1);
  assert.equal(timers.get(timeout), 4200);
  assert.equal(card.children.length, 2);
  const lines = card.children.map(line => {
    assert.equal(line.tag, 'p');
    const text = line.children[0];
    assert.match(text, lang === 'en' ? /^[A-Za-z]/ : /[\u4e00-\u9fff]/);
    return text;
  });
  assert.equal(page['aria-label'], lines.join(''));
  const key = (value, type = 'keydown', repeat = false) => keys.get(type)?.({ type, key: value, repeat, preventDefault() {}, stopImmediatePropagation() {} });
  const click = (detail = 1) => page.onclick({ detail });
  const finished = () => {
    assert.equal(complete, 1);
    assert.equal(keys.size, 0); assert.equal(timers.size, 0);
    assert(!body.page.isConnected);
  };
  return { body, card, track, retry, keys, timers, key, click, timeout, finished, complete: () => complete };
}

async function run() {
  // 只有完整松按、单击、主动跳过或计时结束才可交接。过期的回调不能再次结算。
  for (const value of ['Enter', ' ']) {
    const normal = setup();
    normal.key(value, 'keyup');
    normal.click(0); normal.click(2);
    normal.key(value, 'keydown', true); normal.key(value, 'keyup');
    assert.equal(normal.complete(), 0, '合成点击、重复按键或单独松键误跳转');
    normal.key(value); normal.key(value, 'keydown', true);
    assert.equal(normal.complete(), 0, '长按提前跳转');
    normal.key(value, 'keyup'); normal.finished();
    normal.click(); normal.timeout(); normal.finished();
  }
  const skipped = setup('en');
  skipped.key('Escape', 'keydown', true); assert.equal(skipped.complete(), 0);
  skipped.key('Escape'); skipped.finished();
  const timed = setup(); timed.timeout(); timed.finished();
  const clicked = setup(); clicked.key('Enter'); clicked.click(); clicked.key('Enter', 'keyup'); clicked.finished();

  // 车间资源未到时保留转场和进度。成功后才推进；加载失败时保留重试入口。
  for (const ok of [true, false]) {
    const waiting = setup('zh', Promise.resolve(ok));
    waiting.click(); waiting.click(); waiting.timeout();
    assert.equal(waiting.complete(), 0);
    assert.equal(waiting.keys.size, 0); assert.equal(waiting.timers.size, 0);
    assert(waiting.body.page.isConnected && waiting.card.children.includes(waiting.track));
    await Promise.resolve();
    if (ok) waiting.finished();
    else {
      assert.equal(waiting.complete(), 0);
      assert(waiting.body.page.isConnected && waiting.card.children.includes(waiting.retry));
    }
  }
  console.log('开场转场通过：保留原图尺寸、双语两句、松按防抖、点击与超时、等待车间和加载失败重试。');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
