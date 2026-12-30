// 隔离运行真实编辑器，验证成功才更新内存、失败时保留控件改动。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const original = fs.readFileSync(path.join(__dirname, 'module-editor.js'), 'utf8');
const source = original.replace(/  init\(\);\s*\}\)\(\);\s*$/, `  globalThis.__check = {
    save,
    edit(value, field = 'hp') { selected = 'track'; ready = true; controls = new Map([[field, () => value]]); touched = new Set([field]); updateDirty(); },
    dirty: changed,
  };
})();`);
assert.notEqual(source, original);

function harness(success) {
  const elements = new Map(), requests = [], module = { name: '履带', cat: 'chassis', hp: 100, desc: '原稿' };
  const element = () => ({ textContent: '', className: '', disabled: false, value: '', children: [], replaceChildren() {}, append() {},
    querySelector() { return { textContent: '' }; } });
  const SA = { MODULE_EDITOR_SCHEMA: { fields: {} }, MODULE_ORDER: ['track'], MODULES: { track: module },
    Config: { clear() {} }, SPR: { moduleCanvas: element }, validateModuleOverrides: () => ({ ok: true }) };
  const context = { SA, document: { getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
    createElement: element }, sessionStorage: { setItem() {} }, window: {},
    fetch: async (url, options) => { requests.push({ url, body: JSON.parse(options.body) });
      return { ok: success, status: success ? 200 : 500, json: async () => success ? { ok: true } : { error: '磁盘写入失败' } }; } };
  vm.runInNewContext(source, context, { filename: 'module-editor.js' });
  return { api: context.__check, module, requests, elements };
}

(async () => {
  const saved = harness(true);
  saved.api.edit(120);
  await saved.api.save();
  assert.deepEqual(saved.requests[0], { url: '/__modules/save', body: { id: 'track', changes: { hp: 120 } } });
  assert.equal(saved.module.hp, 120);
  assert.equal(saved.api.dirty(), false);
  // 第一份请求还在等待确认时继续输入，第二份请求必须以第一份已确认的原稿为基准。
  saved.api.edit('第一稿', 'desc');
  const pending = saved.api.save();
  saved.api.edit('第二稿', 'desc');
  await pending;
  assert.equal(saved.requests[1].body.expectedDesc, '原稿');
  assert.equal(saved.module.desc, '第一稿');
  assert.equal(saved.api.dirty(), true);
  await saved.api.save();
  assert.equal(saved.requests[2].body.expectedDesc, '第一稿');
  assert.equal(saved.module.desc, '第二稿');
  assert.equal(saved.elements.get('notice').className, 'notice ok');
  const failed = harness(false);
  failed.api.edit(130);
  await failed.api.save();
  assert.equal(failed.module.hp, 100);
  assert.equal(failed.api.dirty(), true);
  assert.match(failed.elements.get('notice').textContent, /磁盘写入失败/);
  console.log('模块编辑器直写与失败保留检查通过。');
})().catch(error => { console.error(error); process.exitCode = 1; });
