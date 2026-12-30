// 只读的语言接入盘点。运行 node tools/locale-audit.js，追加 --json 可取得逐键、逐行证据。
// 只执行项目自身的配置与语言选择器，使用内存语言偏好；不启动游戏、装载 MOD 或接触存档。
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const target = 'zh-TW';
const han = /\p{Script=Han}/u;
const stable = new Set(['ui_08b2f31aa1ca', 'ui_72db466848ad', 'ui_a29e2c245294', 'ui_ce25ea0e33e7']);
const { parse, pointer, resolvePointer } = require('./json-source');
const { sourceForAudit } = require('./audit-source');
const params = v => [...v.matchAll(/\{\{\d+\}\}|\{[^{}]+\}/g)].map(m => m[0]).sort();
const numbers = v => v.replace(/\{\{\d+\}\}|\{[^{}]+\}/g, '').match(/\d+(?:\.\d+)?/g) || [];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 路径来自工程内固定目录和登记表中的文件名。逐段拒绝链接，不跟随配置中的任意路径。
function local(file) {
  let location = root;
  for (const segment of file.split('/')) {
    if (!/^[\w.-]+$/.test(segment) || /^\.+$/.test(segment)) throw new Error('非法路径 ' + file);
    location = path.join(location, segment);
    if (fs.lstatSync(location).isSymbolicLink()) throw new Error('不能读取链接 ' + file);
  }
  return location;
}
const read = name => fs.readFileSync(local(name), 'utf8');
// 校验结构时报告原始路径。整句映射的键本身就是正文，定位改用该对象内的序号。
function check(ok, where, reason) {
  if (!ok) throw new Error(where + ' ' + reason);
}
function shape(value, where, required) {
  check(value && typeof value === 'object' && !Array.isArray(value), where, '应为对象');
  if (!required) return;
  for (const k of required) check(Object.hasOwn(value, k), where + '/' + k, '缺少字段');
  for (const k of Object.keys(value)) check(required.includes(k), where + '/' + pointer(k), '多余字段');
}
function phrase(value, where, allowBlank = false) {
  check(typeof value === 'string', where, '应为字符串');
  check(allowBlank || value.trim(), where, '空字符串');
}
function textShape(doc, at) {
  shape(doc, at, ['version', 'game', 'locale', 'values', 'removedElements', 'storyMeta', 'updatedAt', 'edited']);
  shape(doc.values, at + '/values');
  shape(doc.storyMeta, at + '/storyMeta', ['cast', 'tutorialParts', 'tutorialControls', 'guides']);
  check(Array.isArray(doc.removedElements), at + '/removedElements', '应为数组');
  doc.removedElements.forEach((v, i) => phrase(v, at + '/removedElements/' + i));
  for (const [key, value] of Object.entries(doc.values)) {
    const p = at + '/values/' + pointer(key);
    phrase(value, p, true);
    if (key.startsWith('home:chat:')) parse(value, p);
  }
  for (const [group, field] of [['guides', 'id'], ['tutorialControls', 'part']]) {
    const base = at + '/storyMeta/' + group;
    check(Array.isArray(doc.storyMeta[group]), base, '应为数组');
    for (const [i, entry] of doc.storyMeta[group].entries()) {
      shape(entry, base + '/' + i, [field, 'label']);
      for (const k of [field, 'label']) phrase(entry[k], base + '/' + i + '/' + k);
    }
  }
}
function packShape(pack, at) {
  shape(pack, at, ['version', 'locale', 'messages', 'configs', 'text', 'literals', 'templates']);
  textShape(pack.text, at + '/text');
  for (const k of ['messages', 'configs', 'literals']) shape(pack[k], at + '/' + k);
  for (const [key, value] of Object.entries(pack.messages)) phrase(value, at + '/messages/' + pointer(key));
  for (const [i, [key, value]] of Object.entries(pack.literals).entries()) {
    phrase(key, at + '/literals@' + i);
    phrase(value, at + '/literals@' + i);
  }
  check(Array.isArray(pack.templates), at + '/templates', '应为数组');
  const seen = new Set();
  for (const [i, item] of pack.templates.entries()) {
    const p = at + '/templates/' + i;
    shape(item, p, ['source', 'value']);
    phrase(item.source, p + '/source');
    phrase(item.value, p + '/value');
    check(!seen.has(item.source), p + '/source', '重复模板');
    seen.add(item.source);
  }
}
function strings(value, at = '', into = new Map()) {
  if (typeof value === 'string') into.set(at, value);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) strings(v, at + '/' + pointer(k), into);
  }
  return into;
}
function countBy(values, key) {
  const counts = Object.create(null);
  for (const item of values) {
    const k = key(item);
    counts[k] = (counts[k] || 0) + 1;
  }
  return counts;
}

// 使用正式的精确地区码匹配和覆盖顺序。文档停在加载期，避免挂载选择器或调用保存接口。
function selection(data, query, stored) {
  const box = vm.createContext({
    URL, location: new URL('https://example.invalid/?lang=' + encodeURIComponent(query)),
    document: { readyState: 'loading', documentElement: {}, addEventListener() {} },
    localStorage: { getItem(key) {
      if (key !== data.i18n.storageKey) throw new Error('越界读取语言偏好');
      return stored;
    } },
  });
  box.window = box;
  vm.runInContext(read('js/config.js'), box, { filename: 'js/config.js', timeout: 1000 });
  for (const [name, doc] of Object.entries(data)) box.SA.Config.replace(name, doc);
  vm.runInContext(read('js/i18n.js'), box, { filename: 'js/i18n.js', timeout: 1000 });
  return { query, stored, locale: box.SA.I18n.locale, file: box.SA.I18n.file(), translated: box.SA.I18n.translated() };
}

// 每条路径只登记一次。相同原文可有多种语境，按首条路径标记复用，保留各自翻译位置。
function audit(readConfig = read) {
  const load = name => {
    const file = 'config/' + name + '.json';
    return parse(readConfig(file), file, (key, parent, i) => parent === '/literals' ? '@' + i : pointer(key));
  };
  const data = Object.fromEntries(['i18n', 'ui', 'text', 'content', 'modules', 'rules', 'stage-cars', 'hulls', 'notice'].map(k => [k, load(k)]));
  const { i18n, ui, text, notice } = data;
  const issues = [], slots = [], first = new Map(), packs = new Map();
  const fail = (where, reason) => issues.push({ where, reason });
  shape(i18n, 'config/i18n.json#', ['version', 'defaultLocale', 'storageKey', 'help', 'locales']);
  check(Array.isArray(i18n.locales), 'config/i18n.json#/locales', '应为数组');
  shape(ui, 'config/ui.json#', ['version', 'messages']);
  shape(ui.messages, 'config/ui.json#/messages');
  for (const [key, v] of Object.entries(ui.messages)) phrase(v, 'config/ui.json#/messages/' + pointer(key));
  textShape(text, 'config/text.json#');
  shape(notice, 'config/notice.json#', ['version', 'title', 'items']);
  for (const k of ['title', 'items']) shape(notice[k], 'config/notice.json#/' + k);
  for (const id of [i18n.defaultLocale, 'en']) {
    phrase(notice.title[id], 'config/notice.json#/title/' + id);
    check(Array.isArray(notice.items[id]), 'config/notice.json#/items/' + id, '应为数组');
    notice.items[id].forEach((v, i) => phrase(v, 'config/notice.json#/items/' + id + '/' + i));
  }
  phrase(i18n.storageKey, 'config/i18n.json#/storageKey');
  phrase(i18n.defaultLocale, 'config/i18n.json#/defaultLocale');
  check(text.locale === i18n.defaultLocale, 'config/text.json#/locale', '默认地区码不一致');
  const locales = i18n.locales.map(row => row?.id);
  if (new Set(locales).size !== locales.length || !locales.includes(i18n.defaultLocale)) throw new Error('语言登记重复或缺少默认地区码');
  for (const [i, row] of i18n.locales.entries()) {
    const at = 'config/i18n.json#/locales/' + i;
    shape(row, at, ['id', 'label', 'switchTitle', 'pendingWarning', 'flag', 'file']);
    for (const field of ['id', 'label', 'switchTitle', 'pendingWarning', 'flag']) phrase(row[field], at + '/' + field);
    let canonical;
    try { canonical = Intl.getCanonicalLocales(row.id)[0]; } catch { /* 统一带路径报告非法地区码。 */ }
    check(canonical === row.id, at + '/id', '地区码非规范形式');
    if (row.file === null) {
      if (row.id !== i18n.defaultLocale) fail(at + '/file', '未指定语言包');
      continue;
    }
    phrase(row.file, at + '/file');
    check(/^[a-z][a-z0-9-]*$/.test(row.file) && !Object.hasOwn(data, row.file), at + '/file', '语言包文件名无效或重复');
    const pack = data[row.file] = load(row.file);
    packShape(pack, 'config/' + row.file + '.json#');
    if (pack.text.game !== text.game || pack.text.version !== text.version || pack.version !== i18n.version) fail(at, '语言包游戏或版本不匹配');
    if (pack.locale !== row.id || pack.text?.locale !== row.id) fail(at, '语言包地区码不一致');
    packs.set(row.id, pack);
  }
  const en = packs.get('en');
  if (!en) throw new Error('缺少英文对照包');
  for (const key of ['title', 'items']) {
    for (const name of Object.keys(notice[key])) if (!locales.includes(name)) fail('config/notice.json#/' + key + '/' + pointer(name), '未知公告地区');
  }
  if (packs.has(i18n.defaultLocale)) fail('config/i18n.json#/defaultLocale', '源语言不应覆盖自身');
  const fallback = [...locales, target, 'zh-Hant', 'zh-tw', 'zh-Hant-TW', 'en-US', ''].filter((id, i, list) => list.indexOf(id) === i)
    .flatMap(id => [null, 'en'].map(stored => selection(data, id, stored)));
  fallback.push(selection(data, target, 'unknown'), selection(data, 'en', target));
  for (const row of fallback) {
    let expected = i18n.defaultLocale;
    if (locales.includes(row.stored)) expected = row.stored;
    if (locales.includes(row.query)) expected = row.query;
    if (row.locale !== expected || row.translated !== packs.has(expected)) fail('?lang=' + row.query, '语言选择或加载顺序不符');
  }
  // 占位符按多重集比较，允许语序变化。数值差异只作人工复核，避免把英语改写当成机制变化。
  function record(where, kind, source, lookup, active = true) {
    const row = { where, kind, routes: {} };
    const args = params(source), digits = numbers(source);
    if (active && /[{}]/.test(source.replace(/\{\{\d+\}\}|\{[^{}]+\}/g, ''))) fail(where, '原文占位符括号不配对');
    if (args.length) row.params = args;
    if (digits.length) row.numbers = digits;
    if (active) {
      if (first.has(source)) row.sameSource = first.get(source);
      else first.set(source, where);
    } else row.excluded = true;
    for (const [locale, pack] of packs) {
      const [route, value] = lookup(pack, locale);
      row.routes[locale] = route;
      if (typeof value !== 'string') continue;
      if (!same(args, params(value)) || /[{}]/.test(value.replace(/\{\{\d+\}\}|\{[^{}]+\}/g, ''))) fail(where, locale + ' 占位符不同');
      if (source.trim() && !value.trim()) fail(where, locale + ' 空译文');
      if (locale === 'en' && active && han.test(value)) fail(where, '英文直接译文含汉字');
      if (!same(digits, numbers(value))) (row.reviewDigits ||= {})[locale] = numbers(value);
      // 字符数是筛查提示，画布比例、字距和实际裁切另由浏览器核验。
      const sourceLength = [...source].length;
      const translationLength = [...value].length;
      if (active && translationLength > 2 * sourceLength) {
        row.reviewLength ||= {};
        row.reviewLength[locale] = { sourceLength, translationLength };
      }
    }
    slots.push(row);
  }
  for (const [key, v] of Object.entries(ui.messages)) {
    const at = 'config/ui.json#/messages/' + pointer(key);
    let kind = '符号与参数格式';
    if (stable.has(key)) kind = '样式标识';
    else if (han.test(v)) kind = '界面原文';
    else if (/^controls_.*_k$/.test(key)) kind = '按键组合';
    record(at, kind, v, (pack, id) => {
      const value = pack.messages?.[key];
      if (typeof value !== 'string') fail(at, id + ' 缺界面键');
      if (stable.has(key) && value !== v) fail(at, id + ' 样式标识改变');
      return [typeof value === 'string' ? 'messages' : '源文回退', value];
    }, kind === '界面原文');
  }
  for (const [id, pack] of packs) {
    for (const k of Object.keys(pack.messages)) if (!Object.hasOwn(ui.messages, k)) fail(id + '/messages/' + pointer(k), '不存在的界面键');
  }

  // 剧情键的值本身是 JSON。按实际字幕行核对，空数组、空槽和聊天时序均不算正文。
  const storyRows = (v, at) => {
    const rows = parse(v, at);
    check(Array.isArray(rows), at, '正文应为数组');
    for (const [i, row] of rows.entries()) {
      shape(row, at + '#/' + i, ['text']);
      phrase(row.text, at + '#/' + i + '/text');
    }
    return rows;
  };
  for (const [key, v] of Object.entries(text.values)) {
    const at = 'config/text.json#/values/' + pointer(key);
    const story = key.startsWith('story:');
    const lines = story ? storyRows(v, at) : null;
    const translated = new Map();
    for (const [id, pack] of packs) {
      const next = pack.text?.values?.[key];
      if (typeof next !== 'string') {
        fail(at, id + ' 缺正文键');
        continue;
      }
      if (!v && next !== v) fail(at, id + ' 空槽内容改变');
      if (story) {
        const file = i18n.locales.find(item => item.id === id).file;
        const rows = storyRows(next, 'config/' + file + '.json#/text/values/' + pointer(key));
        if (rows.length !== lines.length) fail(at, id + ' 正文行数改变');
        translated.set(id, rows);
      }
    }
    if (lines?.length) {
      lines.forEach((r, i) => record(at + '#/' + i + '/text', key.startsWith('story:guide.') ? '教学正文' : '剧情字幕', r.text,
        (pack, id) => ['text.values', translated.get(id)?.[i]?.text]));
    } else {
      let kind = '画面覆盖';
      if (lines) kind = '空剧情';
      else if (!v) kind = '空槽';
      else if (key.startsWith('home:chat:')) kind = '聊天数据';
      else if (key.startsWith('rival:')) kind = '对手名称';
      record(at, kind, v, pack => ['text.values', pack.text.values[key]], !lines && !!v && han.test(v));
    }
  }
  for (const [section, field] of [['guides', 'id'], ['tutorialControls', 'part']]) {
    const meta = text.storyMeta[section];
    if (new Set(meta.map(row => row[field])).size !== meta.length) fail('config/text.json#/storyMeta/' + section, '重复触发标识');
    for (const [i, row] of meta.entries()) {
      const at = 'config/text.json#/storyMeta/' + section + '/' + i;
      const key = row[field];
      if (field === 'id' && !text.values['story:guide.' + key]) fail(at, '教学目录没有对应正文');
      record(at + '/label', '编辑目录标签', row.label, (pack, id) => {
        const list = pack.text.storyMeta?.[section] || [];
        if (list.length !== meta.length || list[i]?.[field] !== key) fail(at, id + ' 触发标识或顺序不同');
        if (typeof list[i]?.label !== 'string') fail(at, id + ' 缺少目录标签');
        return ['text.storyMeta', list[i]?.label];
      }, false);
    }
  }
  for (const [id, pack] of packs) {
    if (!same([...text.removedElements].sort(), [...pack.text.removedElements].sort())) fail(id + '/text/removedElements', '隐藏路径集合改变');
    for (const k of Object.keys(pack.text.values)) if (!Object.hasOwn(text.values, k)) fail(id + '/text/values/' + pointer(k), '不存在的正文键');
  }

  // 与 i18n.js 的覆盖器一致：仅认可已存在的字符串叶子。并列表中的英文属性走独立选择分支。
  const overrides = new Set(data.content.CAMPAIGN.flatMap(chapter =>
    chapter.stages.filter(stage => stage.stageRef && stage.challenge).map(stage => stage.stageRef)));
  const docs = new Map(['content', 'modules', 'rules', 'stage-cars', 'hulls'].map(name => [name, strings(data[name])]));
  for (const [id, pack] of packs) {
    for (const [doc, table] of Object.entries(pack.configs)) {
      const at = id + '/configs/' + pointer(doc);
      check(docs.has(doc), at, '未知配置表');
      shape(table, at);
      for (const [p, value] of Object.entries(table)) {
        const location = at + '/' + pointer(p);
        phrase(value, location);
        try {
          const original = resolvePointer(data[doc], p);
          if (typeof original !== 'string') fail(location, '覆盖目标非字符串');
        } catch (error) { fail(location, error.message); }
      }
    }
  }
  // 现有英文包未覆盖的字段保留在缺口清单，新漏项不能混入这些既有例外。
  function knownGap(doc, p, entries) {
    if (doc === 'hulls') return /^\/hulls\/(?:\d|1[0-8])\/desc$/.test(p);
    if (doc === 'rules') return p === '/_notes/friendly';
    if (doc === 'modules') return /^\/LEG_VARIANTS\/[0-8]\/desc$/.test(p) || p === '/MODULES/autoloader/mechDesc';
    if (doc === 'stage-cars') return p.endsWith('/spec/lesson');
    return /^\/TERRAINS\/(highland|tunnel|snow|bridge|dual_highland)\/(name|desc)$/.test(p) ||
      (/^\/SIDE_LINES\/(?:0\/episodes\/[1-4]|1\/episodes\/[24]|2\/episodes\/1)\/rewardItems\/0\/desc$/.test(p) &&
        !entries.has(p.replace(/desc$/, 'name')));
  }
  for (const [doc, entries] of docs) {
    for (const [p, source] of entries) {
      if (!han.test(source) || /En$/.test(p)) continue;
      let kind = '配置显示候选';
      if (p.startsWith('/factory/')) kind = '工厂默认值';
      else if (p.startsWith('/_notes/')) kind = '开发备注';
      else if (p.endsWith('/spec/lesson')) kind = '设计说明';
      else if (doc === 'stage-cars' && overrides.has(p.split('/')[2]) && p.endsWith('/unlock/note')) kind = '合并时删除的提示';
      else if (doc === 'stage-cars' && overrides.has(p.split('/')[2]) && /^\/records\/[^/]+\/(name|blurb)$/.test(p)) kind = '正式挑战覆盖的工作台字段';
      else if (p.endsWith('/weakness')) kind = '未确认显示的弱点';
      // 模块悬浮信息另读 mechDesc。英文的 desc 覆盖不会替换该段，须照常计入显示候选。
      record('config/' + doc + '.json#' + p, kind, source, (pack, id) => {
        const value = pack.configs?.[doc]?.[p];
        if (typeof value === 'string') return ['configs', value];
        if (id === 'en' && entries.has(p + 'En')) return ['并列英文属性', entries.get(p + 'En')];
        if (id === 'en' && p.endsWith('/flavor') && entries.has(p.replace(/flavor$/, 'descEn'))) return ['改用英文说明', undefined];
        if (id === 'en' && p.startsWith('/INGOTS/') && p.endsWith('/mechDesc')) return ['仓库商店内嵌英文说明', undefined];
        if (id === 'en' && !knownGap(doc, p, entries)) fail('config/' + doc + '.json#' + p, '英文缺配置字段');
        return ['无直接覆盖', undefined];
      }, kind === '配置显示候选');
    }
  }
  // 公告独立按二选一分支加载，不能从语言包消息键数量推断它已翻译。
  const base = i18n.defaultLocale;
  const notices = [notice.title[base], ...notice.items[base]];
  if (notice.items.en?.length !== notice.items[base].length) fail('config/notice.json#/items/en', '公告数量不同');
  notices.forEach((value, i) => {
    const at = 'config/notice.json#/' + (i ? 'items/' + base + '/' + (i - 1) : 'title/' + base);
    record(at, '公告', value, (pack, id) => {
      const next = i ? notice.items[id]?.[i - 1] : notice.title[id];
      if (id === 'en' && typeof next !== 'string') fail(at, '缺少英文公告');
      return [id === 'en' ? '公告独立分支' : '公告默认分支', id === 'en' ? next : undefined];
    });
  });

  // literals 的键就是整句原文。仅输出登记序号；templates 按 source 匹配，防止暴露整段正文。
  for (const [i, source] of Object.keys(en.literals).entries()) {
    record('config/lang-en.json#/literals@' + i, '整句映射', source, pack =>
      [Object.hasOwn(pack.literals || {}, source) ? 'literals' : '无直接覆盖', pack.literals?.[source]]);
  }
  for (const [i, entry] of en.templates.entries()) {
    record('config/lang-en.json#/templates/' + i, '动态模板', entry.source, pack => {
      const item = pack.templates?.find(t => t.source === entry.source);
      return [item ? 'templates' : '无直接覆盖', item?.value];
    });
  }

  // 只读随仓示例的语言声明；不加载资源或执行作者代码。未声明的地区和键由宿主 Config.text 接手。
  const mods = [];
  for (const dir of fs.readdirSync(local('modding/examples')).sort()) {
    const folder = 'modding/examples/' + dir;
    if (!fs.statSync(local(folder)).isDirectory()) continue;
    const file = folder + '/mod.json';
    const doc = parse(read(file), file);
    const messages = [];
    for (const [i, language] of (doc.languages || []).entries()) {
      for (const [j, message] of language.messages.entries()) {
        const at = file + '#/languages/' + i + '/messages/' + j;
        const original = ui.messages[message.key];
        if (typeof original !== 'string' || !same(params(original), params(message.value))) fail(at, '示例消息键或占位符不符');
        messages.push({ at, locale: language.locale, key: message.key });
      }
    }
    mods.push({ file, messages });
  }
  const code = sourceAudit(en);
  const active = slots.filter(row => !row.excluded);
  const summary = {
    target, locales, defaultLocale: base, registered: locales.includes(target),
    fallback: fallback.filter(row => row.query === target),
    localeFields: Object.keys(i18n.locales[0]),
    configOverlays: Object.fromEntries([...packs].map(([id, pack]) => [id,
      Object.fromEntries(Object.entries(pack.configs || {}).map(([name, table]) => [name, Object.keys(table).length]))])),
    sourceKeys: { ui: Object.keys(ui.messages).length, text: Object.keys(text.values).length,
      stories: Object.keys(text.values).filter(k => k.startsWith('story:')).length,
      guides: text.storyMeta.guides.length, hiddenPaths: text.removedElements.length },
    slots: countBy(slots, row => row.kind), candidates: active.length, distinctSources: first.size,
    excluded: slots.length - active.length, withParams: active.filter(row => row.params).length,
    withDigits: active.filter(row => row.numbers).length, reviewDigits: active.filter(row => row.reviewDigits).length,
    reviewLength: active.filter(row => row.reviewLength).length,
    routes: Object.fromEntries([...packs.keys()].map(id => [id, countBy(active, row => row.routes[id])])),
    embedded: countBy(code.lines, row => row.kind), cssConstraints: code.css.length, png: code.images.length,
    literalMatches: code.lines.filter(row => row.literalMatch).length,
    modMessages: mods.reduce((n, item) => n + item.messages.length, 0), failures: issues.length,
  };
  const triggers = {
    guides: text.storyMeta.guides.map(row => row.id),
    controls: text.storyMeta.tutorialControls.map(row => row.part),
    hidden: text.removedElements, overrides: [...overrides],
  };
  return { summary, issues, fallback, triggers, slots, code, mods };
}

// 语句位置是复查线索，不能据此断言触发或漏译；整句映射和 DOM 二次扫描可能已覆盖部分字面量。
// 逐行保留行号，先屏蔽注释，再区分启动、画布、诊断及内部比较。嵌套模板和拼接只作候选。
function sourceAudit(en) {
  const lines = [], css = [], images = [];
  const html = read('index.html');
  const js = fs.readdirSync(local('js')).filter(name => name.endsWith('.js')).sort();
  const sites = ['index.html', ...js.map(name => 'js/' + name)];
  const files = new Map();
  for (const file of sites) {
    const src = sourceForAudit(file, file === 'index.html' ? html : read(file));
    files.set(file, src);
    for (const [n, line] of src.split('\n').entries()) {
      const at = file + ':' + (n + 1);
      if (/\.locale\s*[!=]==?\s*['"]en['"]/.test(line)) lines.push({ at, kind: '英文二选一分支' });
      if (/\b(?:fillText|strokeText|measureText)\s*\(/.test(line)) lines.push({ at, kind: '画布绘字或测量' });
      if (!han.test(line)) continue;
      let kind = '嵌入汉字候选';
      if (file === 'index.html' || (file === 'js/bootstrap.js' && !line.includes('Error(')) || file === 'js/config.js' && line.includes('panel.textContent')) kind = '启动与加载';
      else if (/\/(?:mods|mod-media|mod-runtime|story-dev|text-manager)\.js$/.test(file) ||
        /(?:throw |console\.|Error\(|diagnostic\()/.test(line)) kind = '开发与诊断候选';
      else if (/(?:===?|!==?)\s*['"][^'"]*\p{Script=Han}/u.test(line)) kind = '内部比较候选';
      else if (/(?:name|desc|seal|title|flavor)En\b|\ben\s*\?|isEn\(\)\s*\?/.test(line)) kind = '双语内嵌候选';
      else if (/(?:\d|\$\{)[^;]*[秒吨千米级场倍档回合%]|第\s*\$\{|[年月日]\s*\$\{/u.test(line)) kind = '中文单位或顺序候选';
      const exact = [...line.matchAll(/(["'])([^"'\\\n]+)\1/g)].some(m => Object.hasOwn(en.literals, m[2]));
      lines.push({ at, kind, ...(exact && { literalMatch: true }) });
    }
  }
  // 尺寸证据记录具体 CSS 声明，不把潜在的单行裁切当作实际溢出。
  for (const file of ['index.html', 'css/style.css', 'css/title.css']) {
    const src = files.get(file) ?? sourceForAudit(file, read(file));
    for (const [i, line] of src.split('\n').entries()) {
      const constraints = line.match(/(?:white-space:\s*(?:nowrap|pre)\b|text-overflow:\s*ellipsis|(?:max-|min-)?(?:width|height):\s*\d+(?:\.\d+)?(?:px|em|rem)\b|(?:-webkit-)?line-clamp:\s*\d+)/g);
      if (constraints) css.push({ at: file + ':' + (i + 1), constraints });
    }
  }
  // 图像只记录文件及代码直引位置。没有直引可能是动态寻址；脚本不猜测像素里的文字。
  function art(dir) {
    for (const name of fs.readdirSync(local(dir)).sort()) {
      const file = dir + '/' + name;
      if (fs.statSync(local(file)).isDirectory()) art(file);
      else if (file.endsWith('.png')) images.push({ file, direct: [...files].filter(([, src]) => src.includes(file)).map(([key]) => key) });
    }
  }
  art('assets');
  art('img');
  return { lines, css, images };
}

module.exports = { audit };
if (require.main === module) try {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.length && args[0] !== '--json') throw new Error('用法：node tools/locale-audit.js [--json]');
  const report = audit();
  console.log(JSON.stringify(args.length ? report : { summary: report.summary, issues: report.issues }, null, args.length ? 0 : 2));
  if (report.issues.length) process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ error: error.message }));
  process.exitCode = 1;
}
