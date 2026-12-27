// 移动端手动弹层在旋转后仍贴合可视区，关闭后不再参与定位。
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadGame } = require('./game-runtime');

function run() {
  const { SA, context } = loadGame(), doc = context.document, create = doc.createElement;
  const events = new Map(), nodeType = function Node() {};
  context.Node = nodeType;
  context.innerWidth = 320; context.innerHeight = 568;
  context.addEventListener = (type, listener) => {
    if (!events.has(type)) events.set(type, new Set());
    events.get(type).add(listener);
  };
  context.removeEventListener = (type, listener) => events.get(type)?.delete(listener);
  doc.createElement = tag => {
    const element = Object.setPrototypeOf(create(tag), nodeType.prototype);
    element.classList.contains = name => String(element.className || '').split(/\s+/).includes(name);
    element.getBoundingClientRect = () => element.rect || { left: 0, top: 0, right: 100, bottom: 80, width: 100, height: 80 };
    element.showPopover = () => { element.open = true; };
    element.hidePopover = () => { element.open = false; };
    element.matches = selector => selector === ':popover-open' && !!element.open;
    return element;
  };
  doc.documentElement = Object.setPrototypeOf(doc.documentElement, nodeType.prototype);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/ui.js'), 'utf8'), context, { filename: 'ui.js' });

  const trigger = doc.createElement('button'), handlers = new Map();
  trigger.addEventListener = (type, listener) => handlers.set(type, listener);
  trigger.rect = { left: 280, top: 500, right: 300, bottom: 520, width: 20, height: 20 };
  SA.UI.performanceTip(trigger, () => []);
  handlers.get('click')();
  const panel = trigger.children[0];
  const first = { left: panel.style.left, top: panel.style.top };
  assert.equal(panel.hidden, false);
  assert.equal(events.get('resize')?.size, 1, '缺少窗口尺寸变化监听');

  context.innerWidth = 568; context.innerHeight = 320;
  trigger.rect = { left: 500, top: 250, right: 520, bottom: 270, width: 20, height: 20 };
  for (const listener of events.get('resize')) listener();
  assert.notDeepEqual({ left: panel.style.left, top: panel.style.top }, first, '旋转后提示仍停在旧位置');
  assert(parseFloat(panel.style.left) >= 6 && parseFloat(panel.style.left) <= context.innerWidth - 106, '提示横向越出可视区');
  assert(parseFloat(panel.style.top) >= 6 && parseFloat(panel.style.top) <= context.innerHeight - 86, '提示纵向越出可视区');

  handlers.get('click')();
  assert.equal(panel.hidden, true, '再次点触发项无法关闭提示');
  const closed = { left: panel.style.left, top: panel.style.top };
  context.innerWidth = 320; context.innerHeight = 568;
  for (const listener of events.get('resize')) listener();
  assert.deepEqual({ left: panel.style.left, top: panel.style.top }, closed, '关闭后的提示仍更新位置');
  return { rotationRepositions: true, staysInViewport: true, closesOnSecondTap: true, closedTipIsIdle: true };
}

if (require.main === module) console.log(JSON.stringify(run()));
module.exports = { run };
