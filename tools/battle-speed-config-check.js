// 正式开发入口没有调速控件。保留后台组件本身的读写测试，另用真实配置检查固定一倍速。
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '../js/battle-view.js'), 'utf8');
const ui = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/ui.json'), 'utf8')).messages;
assert(!source.includes('step(dt * B.speed)'), '实时战斗仍乘以可变速度');
assert(!source.includes('steam_arena_speed_v1'), '仍在读取旧浏览器速度偏好');
const block = source.slice(source.indexOf('  function gameSpeed('), source.indexOf('  function holdBtn('));

function makeHarness(fail = false) {
  const nodes = [], calls = [], toasts = [], K = { GAME_SPEED: 0.75 }, B = { speed: 0.75 };
  const cache = { K: { GAME_SPEED: 0.75 } };
  const h = (tag, props, ...children) => {
    const node = { tag, props, children, textContent: children.filter(child => typeof child === 'string').join(''),
      value: props.value, disabled: false, blur() {} };
    nodes.push(node);
    return node;
  };
  const fetch = async (url, options) => {
    calls.push({ url, options });
    assert.strictEqual(url, '/__battle-speed/save');
    return fail ? { ok: false, status: 500, json: async () => ({ error: '模拟磁盘失败' }) }
      : { ok: true, json: async () => ({ ok: true, gameSpeed: JSON.parse(options.body).gameSpeed, file: 'config/modules.json' }) };
  };
  const SA = { Config: { text: (key, ...args) => ui[key].replace(/{{(\d+)}}/g, (_, i) => String(args[+i])),
    get: name => { assert.strictEqual(name, 'modules'); return cache; } },
    UI: { toast: message => toasts.push(message) } };
  const context = vm.createContext({ SA, K, T: { GAME_SPEED_MIN: 0.3, GAME_SPEED_MAX: 1.5, GAME_SPEED_STEP: 0.05 },
    B, h, fetch, localStorage: { getItem() { throw new Error('禁读旧速度偏好'); }, setItem() { throw new Error('禁写本机偏好'); } } });
  const functions = vm.runInContext(`${block}\n({ gameSpeed, speedSlider })`, context);
  return { ...functions, nodes, calls, toasts, K, B, cache };
}

async function run() {
  const K = require('../config/modules.json').K;
  assert.deepStrictEqual([K.GAME_SPEED, K.BATTLE.GAME_SPEED_MIN, K.BATTLE.GAME_SPEED_MAX], [1, 1, 1]);
  const game = vm.runInNewContext(`${block}\n({ gameSpeed, speedSlider })`, { T: K.BATTLE, K });
  assert.strictEqual(game.speedSlider(), null, '开发版还提供了变速入口');
  const ok = makeHarness();
  assert.strictEqual(ok.gameSpeed(), 1, '旧配置影响实时对局');
  const label = ok.speedSlider();
  const range = ok.nodes.find(node => node.tag === 'input');
  const status = label.children.at(-1);
  range.value = '1.1'; range.props.oninput();
  assert.strictEqual(ok.B.speed, 1.1, '拖动没有立即预览');
  assert.strictEqual(ok.calls.length, 0, '拖动时过早落盘');
  await range.props.onchange();
  assert.deepStrictEqual(ok.calls.map(call => call.url), ['/__battle-speed/save']);
  const payload = JSON.parse(ok.calls[0].options.body);
  assert.deepStrictEqual(payload, { gameSpeed: 1.1 });
  assert.strictEqual(ok.K.GAME_SPEED, 1.1);
  assert.strictEqual(ok.cache.K.GAME_SPEED, 1.1);
  assert.strictEqual(status.textContent, ui.battle_view_speed_saved);

  const failed = makeHarness(true);
  const failedLabel = failed.speedSlider();
  const failedRange = failed.nodes.find(node => node.tag === 'input');
  failedRange.value = '1.2'; failedRange.props.oninput();
  await failedRange.props.onchange();
  assert.strictEqual(failed.K.GAME_SPEED, 0.75);
  assert.strictEqual(failed.B.speed, 1, '失败后应恢复正式速度');
  assert.strictEqual(failed.cache.K.GAME_SPEED, 0.75);
  assert.strictEqual(failedLabel.children.at(-1).textContent, ui.battle_view_speed_save_failed);
  assert.match(failed.toasts[0], /模拟磁盘失败/);
  console.log('开发版固定一倍速、旧速度隔离与配置保存检查通过');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
