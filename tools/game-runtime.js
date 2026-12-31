// 固定构筑检查与开发工具共用的无画面宿主。只加载正式规则，不引入搜索、候选库和工作线程。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { install: installConfig } = require('./config-node');
const ROOT = path.resolve(__dirname, '..');

// ---------- Node VM：只补游戏脚本启动所需的最小浏览器接口 ----------
function noop() {}

function context2d() {
  // 地形静态层直接写像素，材质还会取样。无画面宿主只需提供同尺寸的透明像素缓冲。
  const createImageData = (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
  // 炮口亮光和玻璃在有像素缓冲时也会创建径向渐变，沿用线性渐变的空画笔。
  const gradient = () => ({ addColorStop: noop });
  const base = { canvas: null, measureText: () => ({ width: 0 }), createLinearGradient: gradient, createRadialGradient: gradient,
    createImageData, getImageData: (x, y, w, h) => createImageData(w, h) };
  return new Proxy(base, {
    get(target, key) {
      if (key in target) return target[key];
      if (['globalAlpha', 'lineWidth', 'fillStyle', 'strokeStyle', 'font', 'textAlign', 'textBaseline', 'imageSmoothingEnabled'].includes(key)) return 1;
      return noop;
    },
    set(target, key, value) { target[key] = value; return true; },
  });
}

function element(tag = 'div') {
  const out = {
    tagName: tag.toUpperCase(), style: {}, dataset: {}, className: '', classList: { add: noop, remove: noop, toggle: noop }, children: [],
    // 无画面容器的子节点都保存在 children。顶栏会保留原空位并逐个重建相邻按钮。
    get childNodes() { return this.children; },
    querySelector(selector) {
      if (selector === '.top-gap') return this.children.find(child => child.className === 'top-gap') || null;
      return null;
    },
    // 横竖屏切换会在同一个容器里移动现有节点，不能把一次移动记成重复插入。
    insertBefore(value, before) {
      const old = this.children.indexOf(value);
      if (old !== -1) this.children.splice(old, 1);
      const at = this.children.indexOf(before);
      this.children.splice(at < 0 ? this.children.length : at, 0, value);
      return value;
    },
    prepend(...values) { for (const value of values.reverse()) this.insertBefore(value, this.children[0]); },
    appendChild(value) { this.children.push(value); return value; }, append(...values) { this.children.push(...values); },
    addEventListener: noop, removeEventListener: noop, setAttribute: noop, getAttribute: () => null,
    remove: noop, focus: noop, blur: noop, click: noop, innerHTML: '', textContent: '', value: '', checked: false,
    disabled: false, width: 0, height: 0, isConnected: true,
    getContext: () => null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 600 }),
  };
  if (tag === 'canvas') {
    out.getContext = () => { const ctx = context2d(); ctx.canvas = out; return ctx; };
    out.toDataURL = () => '';
  }
  return out;
}

function createGameContext(contextify = false) {
  const document = {
    addEventListener: noop, removeEventListener: noop,
    createTextNode: value => ({ textContent: String(value) }), createElement: element,
    querySelector: () => element(), querySelectorAll: () => [], body: element('body'), documentElement: element('html'),
  };
  // 使用普通全局对象，让战斗循环中的 Math / SA 访问可被 V8 优化。
  // 仍在独立 VM 内逐文件加载原规则；旧 Node 缺少该常量时沿用默认上下文。
  const context = vm.createContext(contextify ? {} : vm.constants?.DONT_CONTEXTIFY);
  // 正式档保存会比对上一次读取的字节。每个无画面宿主独占一份内存槽，不接触浏览器或其他种子。
  const memory = new Map();
  Object.assign(context, {
    addEventListener: noop, removeEventListener: noop, console, document, window: null, globalThis: null,
    // 界面初始化会读取视口尺寸；无画面模拟只提供固定尺寸，不执行界面交互。
    innerWidth: 1000, innerHeight: 600,
    matchMedia: media => ({ media, matches: false, addEventListener: noop, removeEventListener: noop }),
    localStorage: { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: key => memory.delete(key) },
    sessionStorage: { getItem: () => null, setItem: noop }, requestAnimationFrame: noop, cancelAnimationFrame: noop,
    performance: { now: () => 0 }, Image: function Image() {}, navigator: {}, location: { href: 'http://localhost:5173/tools/sim.html' },
    setTimeout, clearTimeout, setInterval, clearInterval, URL, JSON, Date, Array, Object, Number, String, Boolean,
    RegExp, Error, parseInt, parseFloat, isFinite, Uint8Array, Float32Array, Int32Array, Math,
    btoa: value => Buffer.from(value, 'binary').toString('base64'),
    atob: value => Buffer.from(value, 'base64').toString('binary'),
  });
  context.Node = function Node() {};
  context.window = context;
  context.globalThis = context;
  return context;
}

// contextify 只供运行环境差分检查恢复旧路径；正式模拟和检查默认使用普通全局对象。
function loadGame({ contextify = false, battleView } = {}) {
  const context = createGameContext(contextify);
  installConfig(context, ROOT);
  // 操作回放借正式开战、签位校验与战报接口接收输入和结算。其他测试仍走原来的无视图路径。
  if (battleView) context.SA.BattleView = { create: battleView };
  // Node 诊断只需要规则层；不加载 battle-view，避免 debug.step 的无画面检查误触发精灵绘制。
  // 浏览器页面仍按 index / tools/sim.html 的脚本顺序加载 battle-view.js。
  const files = ['js/input.js', 'js/palette.js', 'js/medals.js', 'js/modules.js', 'js/module-art.js', 'js/dynamics.js', 'js/sprites.js', 'js/legs.js', 'js/vehicle.js',
    'js/content.js', 'tools/campaign-map.js', 'js/build-sys.js', 'js/stage-cars.js', 'js/state.js', 'js/ui.js',
    'js/camp.js', 'js/street.js', 'js/camp-ui.js', 'js/terrain-fields.js', 'js/terrain-london.js',
    'js/terrain-water.js', 'js/terrain-climate.js', 'js/terrain.js', 'js/terrain-motion.js', 'js/terrain-rigging.js',
    'js/terrain-stations.js', 'js/terrain-works.js', 'js/terrain-damage.js', 'js/terrain-art.js',
    'js/battle-mobs.js', 'js/convoy.js', 'js/steam-circuit.js', 'js/gauntlet.js', 'js/mod-media.js', 'js/mods.js', 'js/battle-effects.js', 'js/mod-runtime.js', 'js/battle.js'];
  for (const file of files) vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context, { filename: file });
  return { context, SA: context.SA };
}

// 入口审计按需解析 HTML，规则批测不额外读取首页，也不维护第二套浏览器依赖顺序。
function browserEntry() {
  const assert = require('node:assert/strict');
  const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
  const { documentSource } = require('./audit-source');
  const html = documentSource(read('index.html'), true);
  const gateway = [...html.matchAll(/<link\b[^>]*data-sa-entry[^>]*>/g)].map(match => match[0].match(/\bhref="([^"?]+)/)[1]);
  const modules = [...html.matchAll(/<script\b[^>]*\btype="application\/x-sa-script"[^>]*>/g)].map(match => ({
    file: match[0].match(/\bsrc="([^"?]+)/)[1],
    group: match[0].match(/\bdata-sa-(save|play|workshop)\b/)?.[1] || 'title',
  }));

  /** 按 HTML 的实际脚本次序执行。只注入本地配置和空页面，异步网络与交互由 loading-check 覆盖。 */
  function executeContext(files, { url = 'http://localhost:5173/', bridge, storage } = {}) {
    // 这些脚本在文件顶层读服务或仅注册一次，顺序错误即使有可选链也会悄悄丢失能力。
    for (const [provider, consumer] of [
      ['input', 'title'], ['input', 'battle-view'], ['input', 'editor'], ['input', 'arena'],
      ['input', 'ui'], ['input', 'home'], ['input', 'main'],
      ['platform', 'state'], ['platform', 'story'], ['title', 'story'],
      ['config', 'modules'], ['modules', 'vehicle'], ['vehicle', 'state'], ['stage-cars', 'state'],
      ['turn-view', 'battle-view'], ['battle-depth', 'battle-view'],
      ['convoy', 'gauntlet'], ['steam-circuit', 'gauntlet'], ['gauntlet-sites', 'gauntlet-view'],
      ['dynamics', 'battle'], ['state', 'camp'], ['battle-view', 'battle'], ['mod-media', 'mods'], ['mods', 'mod-runtime'], ['battle-effects', 'mod-runtime'],
    ]) {
      const first = files.indexOf('js/' + provider + '.js');
      const second = files.indexOf('js/' + consumer + '.js');
      if (second >= 0) assert(first >= 0 && first < second, consumer + ' 必须在 ' + provider + ' 之后加载');
    }
    const context = createGameContext();
    context.document.readyState = 'loading';
    context.document.getElementById = () => null;
    context.document.body.querySelectorAll = () => [];
    context.console = { ...console, info() {} };
    context.location = new URL(url);
    if (bridge) context.SA_STEAM = bridge;
    if (storage) context.localStorage = storage;
    for (const file of files) {
      context.document.currentScript = { src: new URL(file, context.location).href, hasAttribute: () => true };
      vm.runInContext(read(file), context, { filename: file });
      if (file !== 'js/config.js' || bridge?.readConfig) continue;
      for (const name of fs.readdirSync(path.join(ROOT, 'config'))) {
        if (name.endsWith('.json')) context.SA.Config.replace(name.slice(0, -5), JSON.parse(read('config/' + name)));
      }
    }
    return context;
  }

  // 常规检查只取公开游戏接口。媒体审计还需要用内存播放器记录真实请求的地址。
  function execute(files, options) {
    return executeContext(files, options).SA;
  }
  return { gateway, modules, execute, executeContext };
}

module.exports = { loadGame, createGameContext, get entry() { return browserEntry(); } };
