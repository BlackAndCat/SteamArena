// 静态审计共用同一份带行号的源码视图。只处理仓内脚本、样式和首页，JSON 交给原有解析器。
'use strict';

/** 注释换成等长空白，避免合并两侧词元。换行和行内位置均与编辑器一致。 */
function blank(fragment) {
  return fragment.replace(/[^\r\n]/g, ' ');
}

// 先跳过完整字符串和转义字符，保留引号内的协议、双斜杠和注释样式的查询串。
// CSS 没有行注释。未加引号的 url(https://…) 也要交给路径校验器。
function script(text) {
  const tokens = /\\[\s\S]|"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*'|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g;
  return text.replace(tokens, part => part.startsWith('/') ? blank(part) : part);
}

function style(text) {
  const tokens = /\\[\s\S]|"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*'|\/\*[\s\S]*?\*\//g;
  return text.replace(tokens, part => part.startsWith('/') ? blank(part) : part);
}

/** 首页先区分标签、内联脚本和样式。只取依赖时隐藏整个内联正文，防止把示例标签当作入口。 */
function documentSource(text, tagsOnly = false) {
  const sections = /<!--[\s\S]*?-->|(<(script|style)\b[^>]*>)([\s\S]*?)(<\/\2\s*>)/gi;
  return text.replace(sections, (part, start, tag, content, end) => {
    if (!tag) return blank(part);
    if (tagsOnly) return start + blank(content) + end;
    const clean = tag.toLowerCase() === 'style' ? style : script;
    return start + clean(content) + end;
  });
}

function sourceForAudit(file, text) {
  if (file.endsWith('.js')) return script(text);
  if (file.endsWith('.css')) return style(text);
  if (file.endsWith('.html')) return documentSource(text);
  return text;
}

module.exports = { sourceForAudit, documentSource };
