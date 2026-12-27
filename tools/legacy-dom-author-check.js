// 使用车间帮助的真实页面路径，验证旧作者改字优先显示并写回同一正式文本字段。
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const text = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/text.json'), 'utf8'));
const ui = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/ui.json'), 'utf8'));
const keys = [
  'dom:main::screen:garage::div#modal/div.panel:n1/div.panel-body:n2/div.help:n1/p:n1::text:0',
  'dom:main::screen:garage::div#modal/div.panel:n1/div.panel-body:n2/div.help:n1/p:n2::text:0',
];
assert(keys.every(key => typeof text.values[key] === 'string'), '车间帮助旧作者字段不存在');

// 根据当前的父子关系模拟离场与重挂，保留行内样式和优先级，避免固定元素列表掩盖失效引用。
function el(tag, parent = null, id = '', classes = []) {
  const style = new Map();
  const item = { nodeType: 1, tagName: tag.toUpperCase(), id, parentElement: parent, children: [], childNodes: [],
    dataset: {},
    get isConnected() { return this === body || !!this.parentElement?.isConnected; },
    style: {
      getPropertyValue: name => style.get(name)?.value || '',
      getPropertyPriority: name => style.get(name)?.priority || '',
      setProperty: (name, value, priority = '') => style.set(name, { value, priority }),
      removeProperty: name => style.delete(name),
    },
    classList: { contains: name => classes.includes(name), [Symbol.iterator]: () => classes[Symbol.iterator]() },
    getAttribute: () => null, contains: () => false,
    closest(selector) { return selector === '#screen, #modal' ? modal : null; },
    querySelectorAll() { return this.children.flatMap(child => [child, ...child.querySelectorAll()]); },
  };
  if (parent) parent.children.push(item);
  return item;
}
const body = el('body'); body.dataset.screen = 'garage';
const modal = el('div', body, 'modal');
const panel = el('div', modal, '', ['panel']);
el('div', panel);
const panelBody = el('div', panel, '', ['panel-body']);
const help = el('div', panelBody, '', ['help']);
const paragraphs = [el('p', help), el('p', help)];
const uiKeys = ['editor_6be0c3108d82', 'editor_8fed129fc96c'];
paragraphs.forEach((item, i) => {
  const node = { nodeType: 3, data: ui.messages[uiKeys[i]], parentNode: item };
  item.childNodes.push(node);
});
// 用第三个段落核对同标签序号、动态类过滤和旧入口回退。
const line = el('p', help, '', ['on', 'note', 'hidden', 'item', 'third']);
const label = { nodeType: 3, data: ' 原始内容 ', parentNode: line };
line.childNodes.push(label);
line.style.setProperty('display', 'inline-flex', 'important');
const suffix = keys[0].slice('dom:main'.length).replace('p:n1::text:0', 'p.note.item:n3');
const old = 'dom:/old.html' + suffix + '::text:0';
const alternate = 'dom:/another.html' + suffix + '::text:0';
text.values[old] = '旧入口覆盖';
text.removedElements.push('/old.html' + suffix);

let saved;
const context = vm.createContext({ console, Promise, Map, Set, WeakMap, WeakSet, JSON,
  Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
  document: { body, head: null, readyState: 'loading', addEventListener() {}, getElementById: () => null },
  location: { pathname: '/' },
  fetch: async (url, options) => {
    assert.strictEqual(url, '/__text/save');
    saved = JSON.parse(options.body);
    return { ok: true, json: async () => ({ revision: 'test' }) };
  },
});
context.window = context;
context.SA = { RELEASE: false, Config: { get: name => name === 'text' ? text : ui,
  text: key => ui.messages[key], keyForText: rendered => uiKeys.find(key => ui.messages[key] === rendered) || null } };
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/text-manager.js'), 'utf8'), context);
uiKeys.forEach(key => context.SA.Text.registerUi(key, ui.messages[key], ui.messages[key], []));
context.SA.Text.init({ toolbar: false, page: 'main' });
context.SA.Text.ready.then(async () => {
  assert.deepStrictEqual(paragraphs.map(item => item.childNodes[0].data), keys.map(key => text.values[key]),
    '车间帮助应显示旧作者改字，而非 UI 默认模板');
  context.SA.Text.set(keys[0], '作者重新修改车间帮助');
  assert((await context.SA.Text.save()).ok);
  assert.strictEqual(saved.values[keys[0]], '作者重新修改车间帮助');
  assert.strictEqual(saved.values[keys[1]], text.values[keys[1]]);
  const api = context.SA.Text;
  const display = () => [line.style.getPropertyValue('display'), line.style.getPropertyPriority('display')];
  assert.strictEqual(label.data, ' 旧入口覆盖 ');
  assert.deepStrictEqual(display(), ['none', 'important']);
  assert(saved.removedElements.includes('/old.html' + suffix));
  // 离场恢复原样；换位置时旧覆盖不能串行，回到原路径又应按配置隐藏。
  help.children.pop(); line.parentElement = null;
  api.refresh();
  assert.deepStrictEqual(display(), ['inline-flex', 'important']);
  line.parentElement = help; help.children.push(line);
  const spacer = el('p', help, 'fixed');
  help.children.pop(); help.children.unshift(spacer);
  api.refresh();
  assert.strictEqual(label.data, ' 原始内容 ');
  assert.deepStrictEqual(display(), ['inline-flex', 'important']);
  // 带行键或 id 的兄弟也参与同标签计数。
  spacer.dataset.pageKey = '有 / 号';
  api.refresh();
  assert.strictEqual(label.data, ' 原始内容 ');
  help.children.shift(); spacer.parentElement = null;
  api.refresh();
  assert.strictEqual(label.data, ' 旧入口覆盖 ');
  assert.deepStrictEqual(display(), ['none', 'important']);
  // 同一路径有现行作者字段时优先用它，删去后才退回唯一的旧入口。
  const current = 'dom:main' + suffix + '::text:0';
  api.set(current, '现行入口');
  api.refresh();
  assert.strictEqual(label.data, ' 现行入口 ');
  api.remove(current);
  api.refresh();
  assert.strictEqual(label.data, ' 旧入口覆盖 ');
  // 两个旧入口都命中时不选任意一条；显式空串、删键与撤销也必须刷新候选。
  api.set(alternate, '另一个入口');
  api.refresh();
  assert.strictEqual(label.data, ' 原始内容 ');
  api.remove(alternate);
  api.set(old, '');
  api.refresh();
  assert.strictEqual(label.data, '  ');
  api.reset();
  assert.strictEqual(label.data, ' 旧入口覆盖 ');
  assert(await api.load({ ...saved, removedElements: [] }));
  assert.deepStrictEqual(display(), ['inline-flex', 'important']);
  console.log('车间帮助作者改字、旧入口匹配、离场重挂与样式恢复：通过');
}).catch(error => { console.error(error); process.exitCode = 1; });
