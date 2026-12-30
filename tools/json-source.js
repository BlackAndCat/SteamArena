// 供只读工具核对 JSON 原文。只处理调用方交来的字符串和已解析数据，不查找文件或执行任何脚本。
'use strict';

// 路径逐段编码，避免键内的斜线和波浪号改变定位。
const pointer = key => String(key).replaceAll('~', '~0').replaceAll('/', '~1');

// 首先由引擎检查 JSON 语法，再沿用 js/mods.js 的分词方式核查原文。
// 每个对象有独立的键表。键先解码再比较，重复时同时报告首次及再次出现的行列。
function parse(raw, file, field = pointer) {
  if (typeof raw !== 'string') throw new Error(file + ' 需要 JSON 原文');
  function position(offset) {
    const before = raw.slice(0, offset);
    return (before.split('\n').length) + ':' + (offset - before.lastIndexOf('\n'));
  }
  let result;
  try { result = JSON.parse(raw); }
  catch (error) {
    const offset = /position (\d+)/.exec(error.message);
    let at = '';
    if (offset) at = position(Number(offset[1]));
    else if (/end of JSON/i.test(error.message)) at = position(raw.length);
    throw new Error(file + (at ? ':' + at : '') + ' JSON 无效');
  }
  const stack = [];
  for (const token of raw.matchAll(/"(?:[^"\\]|\\.)*"|[\[\]{},]/g)) {
    const part = token[0], parent = stack.at(-1);
    if (part === '{' || part === '[') {
      const at = parent ? parent.at + '/' + (parent.keys ? parent.key : parent.index) : '';
      stack.push({ at, keys: part === '{' ? new Map() : null, index: 0 });
    } else if (part === '}' || part === ']') stack.pop();
    else if (part === ',') parent.index++;
    else if (parent?.keys) {
      let next = token.index + part.length;
      while (/\s/.test(raw[next])) next++;
      if (raw[next] !== ':') continue;
      const key = JSON.parse(part);
      parent.key = field(key, parent.at, parent.index);
      if (parent.keys.has(key)) {
        const previous = parent.keys.get(key);
        throw new Error(file + '#' + parent.at + '/' + parent.key + ' 重复键 ' + position(previous) + ' 与 ' + position(token.index));
      }
      parent.keys.set(key, token.index);
    }
  }
  return result;
}

// 仅对 JSON 对象和数组取自有成员。数组必须使用规范十进制下标，不把 length 或原型成员当成配置。
function resolvePointer(data, path) {
  if (path === '') return data;
  if (typeof path !== 'string' || !path.startsWith('/') || /~(?![01])/.test(path)) throw new Error('JSON 指针格式或转义无效');
  for (const part of path.slice(1).split('/')) {
    const key = part.replaceAll('~1', '/').replaceAll('~0', '~');
    if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new Error('禁止访问原型键');
    if (!data || typeof data !== 'object' || !Object.hasOwn(data, key) ||
        (Array.isArray(data) && !/^(?:0|[1-9]\d*)$/.test(key))) throw new Error('JSON 指针目标不存在');
    data = data[key];
  }
  return data;
}

module.exports = { parse, pointer, resolvePointer };
