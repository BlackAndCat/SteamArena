// 首页异步加载回归：验证配置并发、缓存复用、发行版本参数和脚本执行先后。
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const configSource = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
const bootstrapSource = fs.readFileSync(path.join(ROOT, 'js/bootstrap.js'), 'utf8');
const mainSource = fs.readFileSync(path.join(ROOT, 'js/main.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const names = ['i18n', 'rules', 'ui', 'text', 'modules', 'content', 'stage-cars', 'hulls', 'notice'];
const entries = [...html.matchAll(/<script src="([^"]+)" type="application\/x-sa-script"( data-sa-(?:play|save|workshop))?><\/script>/g)]
  .map(([, src, later]) => ({ src: 'https://example.test/' + src, getAttribute: () => src,
    hasAttribute: key => later?.trim() === key }));
const scripts = entries.map(e => e.getAttribute('src'));

// 首屏连外部引导都没有拿到时，已有完整的轨道、填充与基础样式。
const firstPacket = Buffer.from(html).subarray(0, 1024).toString('utf8');
assert(firstPacket.includes('#sa-boot-track{') && firstPacket.includes('#sa-boot-bar{'));
assert(firstPacket.includes('id="sa-boot-bar" role="progressbar"'));
assert(!firstPacket.includes('<script') && !firstPacket.includes('<link'));

// 分组后不能丢失模块或重复执行。标题先初始化，直接试驾仍走原始顺序。
assert(scripts.length > 30);
assert.strictEqual(new Set(scripts).size, scripts.length);
assert.strictEqual((html.match(/application\/x-sa-script/g) || []).length, scripts.length);
assert.deepStrictEqual(scripts.slice(0, 2), ['js/i18n.js', 'js/text-manager.js']);
assert.strictEqual(scripts.at(-1), 'js/main.js');
const initial = [...html.matchAll(/<link rel="preload" as="script" href="([^"]+)" data-sa-entry( data-sa-preload)?>/g)]
  .map(([, src, flag]) => ({ href: 'https://example.test/' + src, getAttribute: key => key === 'href' ? src : null,
    hasAttribute: key => flag?.trim() === key }));
assert.deepStrictEqual(initial.map(e => new URL(e.href).pathname), ['/js/release.js', '/js/orient.js', '/js/platform.js', '/js/config.js']);
assert(initial.every(e => new URL(e.href).searchParams.has('v')));
const gateway = html.match(/<script id="sa-entry" defer src="([^"]+)"><\/script>\s*<script>([\s\S]*?)<\/script>/);
assert.match(gateway[1], /^js\/bootstrap\.js\?v=.+/);
assert(scripts.indexOf('js/battle-view.js') < scripts.indexOf('js/battle.js'));
const sound = ['audio-mix', 'audio-actions', 'audio-lab', 'war-audio', 'audio', 'battle-audio'].map(name => 'js/' + name + '.js');
assert.deepStrictEqual(scripts.slice(scripts.indexOf(sound[0]), scripts.indexOf(sound.at(-1)) + 1), sound);
for (const file of sound) assert(entries[scripts.indexOf(file)].hasAttribute('data-sa-play'), file);
// 序战不使用剖面，正常车间和战斗则必须有同一份画笔，不能依赖试驾参数或工具页面。
assert.strictEqual(scripts.filter(file => file === 'js/chem-view.js').length, 1);
assert(entries[scripts.indexOf('js/chem-view.js')].hasAttribute('data-sa-workshop'));
assert(scripts.indexOf('js/steam-circuit.js') < scripts.indexOf('js/chem-view.js'));
assert(scripts.indexOf('js/chem-view.js') < scripts.indexOf('js/battle-view.js'));

// 入口早到和晚到都需初始化；不派发伪造 DOM 事件影响其他模块。
function checkMain(readyState) {
  let starts = 0, listener;
  const SA = { Text: { init() {} }, PX: { init() {} }, S: { load() {} },
    Camp: {}, Story: { title() { starts++; } } };
  const page = { readyState, body: { dataset: {} }, addEventListener() {},
    querySelector: () => ({ addEventListener() {} }) };
  const host = { SA, addEventListener(event, callback, options) {
    assert.strictEqual(event, 'DOMContentLoaded');
    assert.strictEqual(options.once, true);
    listener = callback;
  } };
  vm.runInNewContext(mainSource, { window: host, SA, document: page, queueMicrotask,
    URL, location: { href: 'https://example.test/', hash: '' }, console: { info() {}, error: console.error } });
  if (readyState === 'loading') { assert.strictEqual(starts, 0); listener(); }
  else assert.strictEqual(listener, undefined);
  assert.strictEqual(starts, 1);
}

// 外壳早于配置执行。即便 HTML 已解析完，后续 defer 脚本也不得在父页面读取存档或初始化游戏。
async function checkShell() {
  const host = { SA_SHELL: {}, SA: {} };
  const ctx = vm.createContext({ window: host, SA: host.SA });
  vm.runInContext(configSource, ctx);
  assert.strictEqual(host.SA.Config, undefined);
  host.SA.Config = {}; // 旧页面已挂有配置接口时，引导本身也必须尊重外壳标记。
  await vm.runInContext(bootstrapSource, ctx);
  assert.strictEqual(host.SA.gameReady, undefined);
}

// 最早的引导请求断流时只发一次补取。原请求迟到不能二次启动，预取失败也不得改变三个入口的执行顺序。
async function checkEntry(stalled = false) {
  const gate = { src: 'https://example.test/' + gateway[1], dataset: {} };
  const timers = [], loads = [], executed = [], delayed = [];
  let elapsed = 0;
  const host = { SA: {}, addEventListener() {}, removeEventListener() {} };
  const page = {
    getElementById: id => id === 'sa-entry' ? gate : null,
    querySelectorAll: name => name === 'link[data-sa-entry]' ? initial : entries,
    createElement: tag => ({ tag, relList: { supports: () => true }, setAttribute(k, v) { this[k] = v; } }),
    head: { append(el) {
      const url = new URL(el.src || el.href), file = url.pathname;
      if (file === '/js/bootstrap.js') { loads.push(url); return; }
      if (el.tag === 'link') {
        if (stalled && file !== '/js/release.js' && !url.searchParams.has('_r')) delayed.push(el);
        else setImmediate(!stalled && file === '/js/orient.js' ? el.onerror : el.onload);
        return;
      }
      assert.strictEqual(el.async, false);
      assert.strictEqual(url.searchParams.has('_r'), file === '/js/orient.js' || stalled && ['/js/platform.js', '/js/config.js'].includes(file));
      // 第一份原预取刚好在补取执行时到达，不能让下一份失联的请求重新等六秒。
      if (stalled && file === '/js/orient.js') delayed[0].onload();
      if (file === '/js/orient.js') host.SA_SHELL = {};
      if (file === '/js/config.js') assert.strictEqual(el['data-sa-preload'], '');
      executed.push(file);
      setImmediate(el.onload);
    } },
  };
  const ctx = vm.createContext({ window: host, SA: host.SA, document: page, URL,
    setTimeout: (fn, ms) => { timers.push([fn, ms]); }, clearTimeout() {} });
  vm.runInContext(gateway[2], ctx);
  timers[0][0]();
  gate.onerror();
  assert.strictEqual(loads.length, 1);
  assert(loads[0].searchParams.has('_r'));
  // 加载完成会取消对应计时器。只推进仍待补取的请求，不在测试中实际等待十几秒。
  host.performance = { now: () => elapsed };
  ctx.Date = class extends Date { static now() { return elapsed; } };
  ctx.setTimeout = (fn, ms) => {
    if (ms >= 1000 && !delayed.length) return;
    return setImmediate(() => { elapsed += ms; fn(); });
  };
  ctx.clearTimeout = clearImmediate;
  const first = vm.runInContext(bootstrapSource, ctx);
  await vm.runInContext(bootstrapSource, ctx);
  await first;
  if (stalled) {
    assert.strictEqual(delayed.length, initial.length - 1);
    assert(elapsed >= 6000 && elapsed < 8000, '同一批多份断流不能重复等待首包时限');
    for (const late of delayed.slice(1)) late.onload();
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.deepStrictEqual(executed, initial.map(e => new URL(e.href).pathname));
  assert.strictEqual(host.SA.gameReady, undefined);
}

// 配置使用可控异步响应。首批发出后才返回语言清单，避免英文预取误用同步请求。
async function check({ release = false, query = '', stored = null, english, fail, retry, direct, broken, first = false, resume = false, skip = first, save = first ? null : '{}', legacyCSS = false, readDenied = false, holdNotice = false } = {}) {
  const requests = [], downloaded = [], executed = [], failures = [], attempts = [];
  const widths = [];
  const bar = { style: {}, setAttribute(key, value) {
    if (key !== 'aria-valuenow') return;
    assert.equal(this.style.width, value + '%');
    assert(value > (widths.at(-1) || 0) && value <= 100, '补取时进度不得倒退或越界');
    widths.push(value);
  } };
  const data = Object.fromEntries([...names, 'lang-en'].map(name => [name, { name }]));
  data.ui = { messages: { page_title: '测试标题' } };
  data.i18n = { storageKey: 'locale', defaultLocale: 'zh-CN', locales: [{ id: 'zh-CN' }, { id: 'en', file: 'lang-en' }] };
  const expected = english ? names.concat('lang-en') : names;
  const display = ['i18n', 'ui', 'text', 'notice'];
  const preview = first || resume, early = preview ? display : names;
  const location = new URL('https://example.test/index.html' + query);
  const optionalNotice = release && !location.searchParams.has('editText');
  let releaseNotice;
  const later = e => !direct && (e.hasAttribute('data-sa-play') || e.hasAttribute('data-sa-workshop') || (preview && e.hasAttribute('data-sa-save')));
  const last = e => resume ? e.hasAttribute('data-sa-play') || e.hasAttribute('data-sa-workshop')
    : first && release && e.hasAttribute('data-sa-workshop');
  const ordered = entries.filter(e => !later(e)).concat(entries.filter(e => later(e) && !last(e)), entries.filter(last));
  const version = release ? '加载检查 1' : null;
  class Request {
    open(method, url, async) {
      assert.strictEqual(method, 'GET');
      assert.strictEqual(async, true, '首页不得退回同步配置 GET');
      this.url = new URL(url);
      assert.strictEqual(this.url.searchParams.get('v'), version);
    }
    setRequestHeader(key, value) {
      assert(!release || this.url.searchParams.has('r'));
      assert.strictEqual(key, 'Cache-Control');
      assert.strictEqual(value, 'no-cache');
    }
    send() {
      const name = path.basename(this.url.pathname, '.json');
      requests.push(name);
      if (preview && !this.url.searchParams.has('r')) {
        assert(this.timeout > 0 && this.timeout < 20000);
        if (name === 'ui') {
          const prior = widths.at(-1);
          this.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
          assert(widths.at(-1) > prior, '配置只收到一半时也应更新进度条');
          const partial = widths.at(-1);
          this.onprogress({ lengthComputable: true, loaded: 1, total: 4 });
          assert.equal(widths.at(-1), partial);
        } else this.onprogress();
        assert(this.timeout >= 20000, '仍有数据到达时不能按首包时限中断');
      }
      const respond = () => {
        this.status = name === fail ? 503 : 200;
        this.responseText = JSON.stringify(data[name]);
        this.onload();
      };
      if (holdNotice && name === 'notice') releaseNotice = respond;
      else setImmediate(respond);
    }
  }

  const styles = new Set();
  let controls = true;
  let ready, pending;
  function style(id) {
    return { dataset: { href: id === 'sa-play-style' ? 'css/style.css' : '' }, set rel(value) {
      assert.strictEqual(value, 'stylesheet');
      assert(!styles.has(id));
      setImmediate(() => { styles.add(id); this.onload(); });
    } };
  }
  const listeners = new Set();
  const host = { SA: { RELEASE: release, RELEASE_VERSION: '加载检查 1' },
    addEventListener(name, fn) { if (name === 'error') listeners.add(fn); },
    removeEventListener(name, fn) { if (name === 'error') listeners.delete(fn); } };
  if (!legacyCSS) host.CSSLayerBlockRule = class {};
  const page = {
    currentScript: { src: 'https://example.test/js/config.js', hasAttribute: () => true },
    title: '', querySelectorAll: name => name === 'link[data-sa-entry]' ? [] : entries, getElementById: id => {
      if (id === 'sa-boot-bar') return bar;
      if (id === 'sa-boot-controls') return { remove() { assert(styles.has('sa-play-style')); controls = false; } };
      return id.endsWith('-style') ? style(id) : null;
    },
    createElement: tag => ({ tag, relList: { supports: () => true }, remove() {} }),
    head: { append(element) {
      const url = new URL(element.tag === 'link' ? element.href : element.src);
      const file = url.pathname.slice(1);
      assert.strictEqual(url.searchParams.get('v'), version);
      if (element.tag === 'link') { downloaded.push(file); setImmediate(element.onload); return; }
      const group = preview && !later(entries.find(e => e.getAttribute('src') === file)) ? display : expected;
      assert(styles.has('sa-style') && group.every(name => (optionalNotice && name === 'notice') || host.SA.Config.get(name)), '必须先准备所需配置和首屏样式');
      assert.strictEqual(styles.has('sa-play-style'), group !== display);
      assert.strictEqual(controls, group === display, '完整样式接管前保留标题控件皮肤');
      if (preview && file === 'js/main.js') {
        assert(!downloaded.includes('js/build-sys.js') && !downloaded.includes('js/build-vis.js'));
      }
      assert.strictEqual(element.async, false);
      assert(downloaded.includes(file));
      attempts.push(file);
      if (file === retry && !url.searchParams.has('_r')) { setImmediate(element.onerror); return; }
      if (file === 'js/main.js') {
        ready = host.SA.gameReady;
        pending = host.SA.titlePreview?.ready;
        if (preview) {
          assert(executed.includes('js/ui-skins.js') && !downloaded.includes('js/ui-px.js'), '标题只取基础皮肤');
          assert(executed.includes('js/title.js') && !downloaded.includes('js/story.js'), '先显示标题，分镜随正式读档加载');
          assert.strictEqual(host.SA.titlePreview.duel, first);
          assert.strictEqual(host.SA.titlePreview.skip, skip);
        }
      }
      if (file === 'js/state.js') assert(executed.includes('js/ui-px.js'), '正式读档前须补齐完整像素控件');
      if (resume && file === 'js/state.js') {
        assert(!downloaded.includes('js/editor.js') && !downloaded.includes('js/battle-view.js'));
      }
      if (first && release && file === 'js/battle.js') {
        for (const name of ['editor', 'medals', 'rules-text', 'crest-px', 'legs', 'terrain', 'terrain-art', 'terrain-scenes', 'stage-scenes', 'story-dev', 'chem-view']) {
          assert(!downloaded.includes('js/' + name + '.js'), '首访序战不应与车间、腿式画法及分段地形争用下载带宽');
        }
        // 序战已使用七轨与动作映射。不能等车间加载完再补首炮或退回本机参考库。
        assert.deepStrictEqual(executed.filter(name => sound.includes(name)), sound);
        // 序战的手势提示和散布讲解仍会查教学配置，必须随战斗脚本一起到达。
        assert(executed.includes('js/tutorial.js'));
      }
      executed.push(file);
      if (file === broken) {
        for (const fn of listeners) fn({ filename: element.src, error: new Error('模块执行异常') });
      }
      setImmediate(element.onload);
    } },
  };
  const context = vm.createContext({ window: host, SA: host.SA, document: page, location,
    URL, URLSearchParams, Map, XMLHttpRequest: Request, localStorage: { getItem(key) {
      if (readDenied) throw Error('无法访问本地存储');
      return key === 'locale' ? stored : save;
    } },
    performance, setTimeout: (callback, ms) => ms < 1000 ? setImmediate(callback) : null, clearTimeout() {} });
  host.SA.Platform = require('../js/platform')(context);
  vm.runInContext(configSource, context);
  assert.strictEqual(requests.length, 0, '配置脚本自身不能同步读取标题');
  host.SA.Config.fail = message => failures.push(message);
  const done = vm.runInContext(bootstrapSource, context);
  assert.deepStrictEqual([...requests].sort(), [...early].sort(), '同组配置均需并行请求');
  assert.strictEqual(executed.length, 0);
  assert(downloaded.includes('js/main.js'));
  assert.strictEqual(downloaded.includes('js/battle.js'), !!direct);
  for (const file of sound) assert.strictEqual(downloaded.includes(file), !!direct, file);
  if (holdNotice) {
    // 公告保持在途，不能挡住正式读档和游戏初始化。测试设置时限，防止悬空 Promise 让 Node 提前退出。
    const limit = setTimeout(() => { throw Error('游戏仍在等待公告'); }, 3000);
    await done;
    clearTimeout(limit);
    assert.strictEqual(await ready, true);
    data.notice.version = 'test';
    releaseNotice();
    assert.strictEqual(await host.SA.noticeReady, true);
  } else await done;
  if (broken || (fail && !(optionalNotice && fail === 'notice'))) assert(widths.at(-1) < 100);
  else assert.strictEqual(widths.at(-1), 100);
  if (optionalNotice && fail === 'notice') {
    assert.strictEqual(await host.SA.noticeReady, false);
    assert.strictEqual(requests.filter(name => name === fail).length, 3);
    assert.deepStrictEqual(failures, []);
    assert.strictEqual(await ready, true);
    assert.deepStrictEqual(executed, ordered.map(e => e.getAttribute('src')));
    return;
  }
  if (fail) {
    if (preview && names.includes(fail) && !display.includes(fail)) {
      assert.deepStrictEqual(executed, entries.filter(e => !later(e)).map(e => e.getAttribute('src')));
      assert.strictEqual(await ready, false, '后置配置失败时不得继续开战');
      assert.strictEqual(await pending, false);
    } else assert.strictEqual(executed.length, 0);
    assert.strictEqual(requests.filter(name => name === fail).length, 3);
    assert(failures[0].includes('HTTP 503'));
    return;
  }
  if (broken) {
    assert.deepStrictEqual(failures, ['模块执行异常']);
    assert.strictEqual(executed.at(-1), broken);
    assert.strictEqual(attempts.filter(file => file === broken).length, 1, '运行时异常的脚本不能重跑');
    assert.strictEqual(await ready, false);
    if (preview) assert.strictEqual(await pending, last(entries.find(e => e.getAttribute('src') === broken)));
    return;
  }
  assert.strictEqual(listeners.size, 0);
  assert.deepStrictEqual(failures, []);
  assert.deepStrictEqual(executed, ordered.map(e => e.getAttribute('src')));
  assert.deepStrictEqual(downloaded, executed);
  assert.strictEqual(attempts.length, scripts.length + (retry ? 1 : 0));
  assert.strictEqual(!!ready, !direct, '直达入口就绪前不应提早启动');
  if (ready) assert.strictEqual(await ready, true);
  assert.strictEqual(!!pending, preview);
  if (pending) assert.strictEqual(await pending, true);
  assert.strictEqual(host.SA.titlePreview, undefined);
  assert.strictEqual(host.SA.gameReady, undefined);
  assert.strictEqual(page.title, '测试标题');
  for (const name of expected) assert.deepStrictEqual(JSON.parse(JSON.stringify(host.SA.Config.get(name))), data[name]);
  assert.deepStrictEqual(requests.sort(), [...expected].sort(), '语言与基础配置仅下载一次');
}

// 标题经过数百档后，只保留当前旋转图与战斗鸣炮的静止图。旧画布可回收，重画仍须逐像素相同。
function checkEmblem() {
  const { SA, context } = require('./game-runtime').loadGame();
  const make = context.document.createElement;
  context.document.createElement = tag => {
    const el = make(tag);
    if (tag === 'canvas') {
      const g = el.getContext('2d');
      g.createImageData = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
      g.putImageData = img => { el.pixels = img.data; };
      el.getContext = () => g;
    }
    return el;
  };
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/title.js'), 'utf8'), context);
  const initialStory = SA.Story;
  const icon = SA.Story.emblem, rest = icon(), first = icon(.175);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/story.js'), 'utf8'), context);
  assert.strictEqual(SA.Story, initialStory, '剧情模块到达时不能替换仍在运行的标题接口');
  assert.strictEqual(SA.Story.emblem(), rest, '标题和战斗应该复用同一张静止徽记');
  assert.strictEqual(typeof SA.Story.playOpeningComic, 'function');
  assert.strictEqual(icon(.21875), first);
  assert.notDeepStrictEqual(first.cv.pixels, rest.cv.pixels);
  for (let i = 6; i < 480; i++) icon(i / 8 * .35);
  assert.strictEqual(icon(), rest);
  const again = icon(.175);
  assert.notStrictEqual(again.cv, first.cv);
  assert.deepStrictEqual(again.cv.pixels, first.cv.pixels);
  assert.deepStrictEqual(again.muzzles, rest.muzzles);
}

(async () => {
  checkEmblem();
  await checkShell();
  await checkEntry();
  await checkEntry(true);
  checkMain('loading');
  checkMain('complete');
  await check();
  await check({ first: true });
  // 禁用存储仍能先看标题，网址指定语言继续生效。实际操作必须等正式读档。
  await check({ release: true, first: true, readDenied: true });
  await check({ release: true, first: true, readDenied: true, query: '?lang=en', english: true });
  // 序战中刷新和重开后的标题与无档相同。无法确认序战阶段时仍先正式读档。
  const duel = { formatVersion: 4, opening: { phase: 'duel' }, vehicle: { body: [] }, camp: { ch: 0, st: 0 } };
  const save = JSON.stringify(duel);
  await check({ release: true, first: true, save });
  await check({ query: '?editText', save });
  await check({ query: '?feel=1', direct: true, save });
  await check({ save: save.slice(0, -1) });
  await check({ release: true, save: save.slice(0, -1), holdNotice: true });
  await check({ release: true, save: save.slice(0, -1), fail: 'notice' });
  await check({ release: true, query: '?editText', save, fail: 'notice' });
  await check({ save: JSON.stringify({ ...duel, vehicle: {} }) });
  // 回访时先取继续和重开所需的标题，再读实际轮次。第三胜尚未看完教学时仍走完整判定。
  const build = JSON.stringify({ ...duel, opening: { phase: 'build' } });
  const complete = JSON.stringify({ ...duel, opening: { phase: 'complete', skipped: true } });
  await check({ resume: true, skip: true, save: build });
  await check({ release: true, resume: true, skip: null, save: JSON.stringify({ ...JSON.parse(build), camp: { ch: '0', st: '1' } }) });
  await check({ release: true, save: JSON.stringify({ vehicle: { body: [] }, camp: {} }) });
  await check({ release: true, save: JSON.stringify({ ...duel, camp: { ch: '0', st: '0' } }) });
  await check({ resume: true, release: true, save: complete, stored: 'en', english: true });
  await check({ resume: true, save: JSON.stringify({ ...duel, opening: undefined }) });
  await check({ resume: true, save: complete, broken: 'js/editor.js' });
  await check({ resume: true, save: complete, broken: 'js/state.js' });
  const third = { ...duel, opening: { phase: 'complete' }, camp: { ch: 1, st: 2 } };
  await check({ resume: true, skip: null, save: JSON.stringify(third) });
  await check({ resume: true, skip: null, release: true, query: '?lang=en', english: true, save: JSON.stringify(third) });
  await check({ resume: true, save: JSON.stringify({ ...third, camp: { ...third.camp, leagueIntro: true } }) });
  await check({ save: JSON.stringify({ ...duel, opening: { phase: 'duel', skipped: true } }) });
  await check({ save: JSON.stringify({ ...duel, camp: { ch: 1, st: 0 } }) });
  await check({ first: true, legacyCSS: true });
  await check({ first: true, release: true, stored: 'en', english: true });
  await check({ release: true, retry: 'js/battle-view.js' });
  await check({ first: true, release: true, retry: 'js/stage-scenes.js' });
  await check({ release: true, query: '?lang=en', english: true });
  await check({ query: '?lang=zh-CN', stored: 'en' });
  await check({ stored: 'en', english: true });
  await check({ query: '?feel=1', direct: true });
  await check({ query: '#sandbox=rigs', direct: true });
  await check({ fail: 'i18n' });
  await check({ first: true, release: true, holdNotice: true });
  await check({ first: true, release: true, fail: 'notice' });
  await check({ first: true, fail: 'notice' });
  await check({ first: true, fail: 'rules' });
  await check({ first: true, broken: 'js/editor.js' });
  await check({ first: true, release: true, broken: 'js/editor.js' });
  await check({ first: true, release: true, broken: 'js/battle-view.js' });
  await check({ stored: 'en', fail: 'lang-en' });
  console.log('首页并发、分组原序执行、直达入口、语言预取、版本、重试和失败阻断通过');
})().catch(error => { console.error(error); process.exitCode = 1; });
