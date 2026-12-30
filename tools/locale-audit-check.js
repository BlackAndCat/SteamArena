// 语言盘点的正反例。以真实文件为只读底本，仅在内存中扰动结构或参数，不写配置和玩家数据。
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse, resolvePointer } = require('./json-source');
const { audit } = require('./locale-audit');

// 数组内同名字段可以分属不同对象；同一对象的 Unicode 转义和普通拼写指向同一键。
assert.deepEqual(parse('[{"a":1},{"a":2}]', 'sample'), [{ a: 1 }, { a: 2 }]);
assert.throws(() => parse('{\n"a":1,\n"\\u0061":2}', 'sample'), /sample#\/a 重复键 2:1 与 3:1/);
assert.throws(() => parse('[{"a/b":{"~":1,"\\u007e":2}}]', 'sample'), /sample#\/0\/a~1b\/~0 重复键/);
assert.throws(() => parse('{"a":}', 'sample'), /JSON 无效/);
const sample = { 'a/b': { '~1': [1] }, own: Object.create({ inherited: 1 }) };
assert.equal(resolvePointer(sample, '/a~1b/~01/0'), 1);
for (const p of ['/a~2b', '/a~', 'a', '/prototype', '/constructor', '/__proto__', '/own/inherited', '/a~1b/~01/length', '/a~1b/~01/00']) {
  assert.throws(() => resolvePointer(sample, p), /JSON 指针|原型键/);
}

// 仅替换本次审计读到的英文文本。原文对应的配置文件及嵌套 JSON 字符串各自保留定位。
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const english = 'config/lang-en.json';
const run = change => audit(file => {
  const raw = read(file);
  if (file !== english) return raw;
  const pack = parse(raw, file);
  const altered = change(pack);
  return typeof altered === 'string' ? altered : JSON.stringify(pack);
});
let negative = 0;
function reject(change, pattern) {
  let detail;
  try { detail = run(change).issues.map(row => row.where + ' ' + row.reason).join('\n'); }
  catch (error) { detail = error.message; }
  assert.match(detail, pattern);
  negative++;
}
reject(pack => '{"locale":"en","\\u006cocale":"en"}', /lang-en\.json#\/locale 重复键/);
reject(pack => { pack.text.values['story:prologue.host'] = '[{"text":"1","\\u0074ext":"2"}]'; }, /story:prologue\.host#\/0\/text 重复键/);
reject(pack => { delete pack.messages.title_continue; }, /title_continue.*缺界面键/);
reject(pack => { pack.messages.unknown = '1'; }, /unknown.*不存在的界面键/);
reject(pack => { pack.messages.title_continue = ' '; }, /title_continue.*空字符串/);
reject(pack => { pack.messages.title_continue = null; }, /title_continue.*应为字符串/);
reject(pack => { pack.messages = []; }, /messages.*应为对象/);
reject(pack => { delete pack.text.values['story:prologue.host']; }, /story:prologue\.host.*缺正文键/);
reject(pack => { pack.text.values['story:prologue.host'] = '[]'; }, /story:prologue\.host.*正文行数改变/);
reject(pack => { pack.text.values['story:prologue.host'] = '[{"text":1}]'; }, /story:prologue\.host#\/0\/text.*应为字符串/);
reject(pack => { pack.text.storyMeta.guides.reverse(); }, /guides\/0.*触发标识/);
reject(pack => { pack.text.removedElements.pop(); }, /removedElements.*隐藏路径/);
reject(pack => { delete pack.configs.modules['/MODULES/track/name']; }, /MODULES\/track\/name.*英文缺配置字段/);
reject(pack => { pack.configs.modules['/MODULES/~2'] = '1'; }, /指针格式或转义无效/);
reject(pack => { pack.configs.modules['/MODULES/__proto__/name'] = '1'; }, /禁止访问原型键/);
reject(pack => { pack.configs.modules['/MODULES/track'] = '1'; }, /覆盖目标非字符串/);
reject(pack => { pack.templates.push(pack.templates[0]); }, /重复模板/);
reject(pack => { pack.messages.module_material_name = '{{0}}{{0}}'; }, /module_material_name.*占位符不同/);
reject(pack => { pack.messages.module_material_name = '{{0}}{{1}}{{1}}'; }, /module_material_name.*占位符不同/);
reject(pack => { pack.locale = 'zh-TW'; }, /语言包地区码不一致/);

// 重排参数不改变多重集。未登记的地区先看已保存的有效语言，再回退到清单默认值。
const result = run(pack => { pack.messages.module_material_name = '{{1}}{{0}}'; });
assert.deepEqual(result.issues, []);
const { summary, fallback, slots } = result;
assert.equal(summary.candidates + summary.excluded, slots.length);
assert.equal(new Set(slots.map(row => row.where)).size, slots.length);
const mechanism = slots.find(row => row.where === 'config/modules.json#/MODULES/autoloader/mechDesc');
assert(mechanism && !mechanism.excluded, '装弹机的独立机制说明在英文悬浮信息里仍会渲染');
assert.equal(slots.filter(row => row.sameSource).length, summary.candidates - summary.distinctSources);
for (const { query, stored, locale } of fallback) {
  const expected = [query, stored, summary.defaultLocale].find(value => summary.locales.includes(value));
  assert.equal(locale, expected);
}
console.log(JSON.stringify({ negative, fallback: fallback.length, slots: slots.length }));
