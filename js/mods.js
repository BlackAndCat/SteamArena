// 创意工坊公开格式第一版。只校验宿主交付的清单和资源，不接触磁盘、DOM、存档或战斗随机源。
// Node 与浏览器共用以下定义。导出的 JSON Schema 由同一份定义生成，发布前由 mod-check.js 逐字段比对。
(function (root) {
  'use strict';

  // 压缩体积和解码开销分开限制。校验阶段只读文件头，编译结果始终不持有原始字节。
  const limits = Object.freeze({
    packs: 32, manifestBytes: 2097152, textureBytes: 65536, textures: 128, sounds: 128,
    imageBytes: 8388608, soundBytes: 8388608, mediaBytes: 67108864, pixels: 33554432, channelSeconds: 300,
  });
  const forbidden = new Set(['constructor', 'prototype', '__proto__']);
  const own = (table, key) => Object.prototype.hasOwnProperty.call(table, key);
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const text = (maxLength, pattern) => ({ type: 'string', minLength: 1, maxLength, ...(pattern && { pattern }) });
  const integer = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
  const number = (minimum, maximum) => ({ type: 'number', minimum, maximum });
  const list = (maxItems, items, minItems = 1) => ({ type: 'array', minItems, maxItems, items });
  const object = (properties, required = Object.keys(properties)) => ({
    type: 'object', properties, required, additionalProperties: false,
  });
  const identifier = text(48, '^(?!(?:constructor|prototype)$)[a-z][a-z0-9_-]*$');
  const assetName = (directory, formats) => text(64,
    '^' + directory + '/(?!(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\\.)[a-z][a-z0-9_-]{0,47}\\.(?:' + formats + ')$');
  const textureFile = assetName('textures', 'json|png|webp');
  const soundFile = assetName('sounds', 'ogg|wav|mp3');
  const schemaVersion = 'https://json-schema.org/draft/2020-12/schema';

  // 原型提供默认行为，作者可单独改变尺寸、性能和表现。零件定义不携带脚本或存档字段。
  const templates = ['plate', 'armor', 'armor_heavy', 'mg_s', 'mg', 'mg2', 'mg_heavy',
    'cannon_s', 'cannon_m', 'cannon', 'cannon_heavy', 'mortar_s', 'mortar', 'side_cannon',
    'boiler_s', 'boiler', 'boiler_l', 'tank_s', 'tank_tall', 'water', 'water_l', 'radiator', 'condenser', 'pressure_chamber'];
  const styles = ['rookie', 'clumsy', 'misjudge', 'hesitant', 'wander', 'turtle', 'rush', 'kite', 'evade',
    'counter', 'burst', 'sniper', 'assassin', 'disruptor', 'veteran'];
  const color = text(7, '^#[a-fA-F0-9]{6}$');
  const scale = number(0.01, 1000);
  const amount = number(0, 1000000);
  const ballistics = {
    damage: amount, speed: number(1, 20000), gravity: number(-100, 100), burst: integer(1, 32),
    burstGap: number(0, 30), spread: number(0, 180), recoil: number(0, 10000), heat: amount,
    reload: number(0.01, 3600), penetration: amount, blastRadius: number(0, 2048),
  };
  const stats = object({
    width: integer(1, 16), height: integer(1, 12), weight: number(0.01, 1000000), hp: number(1, 10000000),
    armor: amount, ricochet: number(0, 1), power: amount, supply: amount, water: amount, cooling: amount,
    dryCooling: amount, ...ballistics,
  }, []);
  // 每类效果只接受自身参数。分裂只指定子弹数量与倍率，不可嵌入另一组效果或引用别的弹种。
  const effects = [
    object({ kind: { const: 'burn' }, damage: amount, heat: amount, duration: number(0.01, 600) }, ['kind', 'damage', 'duration']),
    object({ kind: { const: 'cool' }, amount }),
    object({ kind: { const: 'impulse' }, force: number(-1000000, 1000000) }),
    object({ kind: { const: 'split' }, count: integer(2, 32), spread: number(0, 360), damageScale: scale }),
    object({ kind: { const: 'terrain' }, radius: number(1, 2048), depth: number(-2048, 2048) }),
  ];
  const soundSlots = object({ fire: identifier, flight: identifier, hit: identifier, explode: identifier, interact: identifier }, []);
  // 母弹、碎弹和装甲反应共用图片与爆心的定义。碎弹只替换表现，无法再声明分裂或凭空开火。
  const projectile = object({
    texture: identifier, color, radius: number(0.1, 256), trail: number(0, 2048),
  }, []);
  const explosion = object({
    texture: identifier, color, radius: number(0, 2048), shake: number(0, 128), hitStop: number(0, 2),
  }, []);
  const fragment = object({
    projectile, explosion, sounds: object({ flight: identifier, hit: identifier, explode: identifier }, []),
  }, []);
  const armorTemplates = ['armor', 'armor_heavy', 'plate'];
  const reactive = object({
    charges: integer(1, 65535), threshold: amount, absorb: number(0.01, 1000000),
    spentPaint: identifier, explosion,
  }, ['charges', 'absorb']);
  const kinds = ['soldier', 'barrel', 'sentry', 'crawler', 'mortar_cart', 'steam_imp', 'flank_spider',
    'cauldron', 'gyro_drone', 'paratroop_pod', 'sapper_hound'];
  const cell = object({
    row: integer(0, 11), col: integer(0, 15), part: identifier,
    facing: { enum: [-1, 1] }, group: integer(1, 3), autoDefend: { type: 'boolean' }, paint: identifier,
  }, ['row', 'col', 'part']);
  // 调度器读取三段，作者可自由移动后两段的起点。跨阶段的严格递增在引用检查时核对。
  const phases = [{ const: 0 }, number(0, 1), number(0, 1)].map(progress => object({
    progress, budget: integer(1, 128),
    minPack: integer(1, 128), maxPack: integer(1, 128), minGap: number(0.01, 600), maxGap: number(0.01, 600),
  }));
  const tables = {
    parts: list(256, object({
      id: identifier, template: { enum: templates }, hpScale: scale, damageScale: scale, reloadScale: scale,
      paint: identifier, stats, sounds: soundSlots, effects: list(effects.length, { oneOf: effects }),
      projectile, explosion, fragment, reactive,
    }, ['id', 'template'])),
    materials: list(128, object({ id: identifier, colors: list(16, color) })),
    textures: list(limits.textures, object({
      id: identifier, file: textureFile, frames: integer(1, 256), fps: number(0.1, 240),
    }, ['id', 'file'])),
    sounds: list(limits.sounds, object({
      id: identifier, file: soundFile, volume: number(0, 1), loop: { type: 'boolean' },
    }, ['id', 'file'])),
    paints: list(256, object({ id: identifier, material: identifier, texture: identifier }, ['id', 'texture'])),
    blueprints: list(128, object({ id: identifier, hull: identifier, cells: list(384, cell) }, ['id', 'cells'])),
    enemies: list(256, object({ id: identifier, blueprint: identifier, style: { enum: styles } })),
    stages: list(256, object({
      id: identifier, terrain: identifier, enemy: identifier, wave: identifier,
    }, ['id', 'terrain', 'enemy'])),
    waves: list(128, object({
      id: identifier, troop: { enum: kinds },
      support: list(kinds.length, object({ kind: { enum: kinds }, weight: integer(1, 1000000) })),
      phases: { type: 'array', minItems: 3, maxItems: 3, prefixItems: phases },
    })),
    languages: list(64, object({
      id: identifier, locale: text(24, '^[a-z]{2,3}(-[A-Z][a-z]{3})?(-[A-Z]{2}|-[0-9]{3})?$'),
      messages: list(16384, object({ key: text(100, '^[a-zA-Z][a-zA-Z0-9_]*$'), value: text(4096) })),
    })),
  };
  const schema = {
    $schema: schemaVersion,
    ...object({
      formatVersion: { const: 1 }, id: identifier, version: text(17, '^(0|[1-9][0-9]{0,4})(\\.(0|[1-9][0-9]{0,4})){2}$'),
      ...tables,
    }, ['formatVersion', 'id', 'version']),
    anyOf: Object.keys(tables).map(key => ({ required: [key] })),
  };
  const textureSchema = {
    $schema: schemaVersion,
    ...object({ rows: { ...list(256, text(256, '^[.0-9a-f]+$')), contains: { pattern: '[0-9a-f]' } } }),
  };

  // 只冻结自己创建的普通对象和数组，绝不冻结宿主目录或调用方的源文件映射。
  function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    for (const child of Object.values(value)) freeze(child);
    return Object.freeze(value);
  }

  // 统一失败格式，文件名与字段路径均指向原始输入。诊断只交给开发工具，不透给游戏界面。
  function fault(file, path, expected, reason) {
    const error = new Error(reason);
    error.diagnostic = { file, path, expected, reason };
    throw error;
  }
  function fail(path, expected, reason) {
    fault('mod.json', path, expected, reason);
  }

  // 文件自身的路径始终相对于该文件。反查清单声明，方便作者区分错填文件名与素材本身损坏。
  // 此处也供读盘和解码失败使用，故不能假定整个清单已通过校验。
  function locate(pack, issue) {
    const diagnostic = { mod: '?', ...issue };
    if (typeof pack?.id === 'string' && /^[a-z][a-z0-9_-]{0,47}$/.test(pack.id)) diagnostic.mod = pack.id;
    if (issue.file === 'mod.json') return diagnostic;
    for (const table of ['textures', 'sounds']) {
      if (!Array.isArray(pack?.[table])) continue;
      const index = pack[table].findIndex(entry => entry?.file === issue.file);
      if (index < 0) continue;
      diagnostic.declaredAt = '$.' + table + '[' + index + '].file';
      break;
    }
    return diagnostic;
  }

  // Node 的无画面宿主未必提供 TextEncoder。字节预算对多字节字符和代理对同样生效。
  function byteCount(source) {
    let total = 0;
    for (const glyph of source) {
      const point = glyph.codePointAt(0);
      if (point < 0x80) total += 1;
      else if (point < 0x800) total += 2;
      else if (point < 0x10000) total += 3;
      else total += 4;
    }
    return total;
  }

  // JSON.parse 会悄悄覆盖同名键。语法检查后跟踪键和数组下标，连转义写法重复也定位到原字段。
  function checkKeys(raw, file) {
    const stack = [];
    for (const match of raw.matchAll(/"(?:[^"\\]|\\.)*"|[\[\]{},]/g)) {
      const token = match[0];
      const parent = stack[stack.length - 1];
      if (token === '{' || token === '[') {
        if (stack.length >= 12) fault(file, '$', '嵌套不超过 12 层', '结构过深');
        let path = '$';
        if (parent) path = parent.keys ? parent.field : parent.path + '[' + parent.index + ']';
        stack.push({ path, keys: token === '{' ? new Set() : null, index: 0 });
      } else if (token === '}' || token === ']') {
        stack.pop();
      } else if (token === ',') {
        parent.index++;
      } else {
        let next = match.index + token.length;
        while (/\s/.test(raw[next])) next++;
        if (raw[next] !== ':') continue;
        const key = JSON.parse(token);
        parent.field = parent.path + '.' + key.slice(0, 100);
        if (parent.keys.has(key)) fault(file, parent.field, '对象键唯一', '重复字段');
        parent.keys.add(key);
      }
    }
  }

  // 只接收原始字符串。每个值在进入后续引用校验前都必须走完对应 Schema。
  function readJson(raw, file, maximum) {
    if (typeof raw !== 'string') fault(file, '$', '原始 JSON 字符串', '文件缺失或不是文本');
    if (raw.length > maximum || byteCount(raw) > maximum) fault(file, '$', maximum + ' 字节以内', '文件超出预算');
    let value;
    try {
      value = JSON.parse(raw);
    } catch (error) {
      // 引擎可能在消息里带入作者原文。只摘取偏移或行列，批量加载另由 mount 补上包序号。
      const position = /position (\d+)/.exec(error.message);
      const coordinate = /line (\d+) column (\d+)/.exec(error.message);
      let location = '';
      if (position || /end of JSON/i.test(error.message)) {
        const head = raw.slice(0, position ? Number(position[1]) : raw.length);
        location = '，第 ' + (head.split('\n').length) + ' 行第 ' + (head.length - head.lastIndexOf('\n')) + ' 列';
      } else if (coordinate) location = '，第 ' + coordinate[1] + ' 行第 ' + coordinate[2] + ' 列';
      fault(file, '$', 'UTF-8 JSON', '语法错误' + location);
    }
    return value;
  }

  // 缺字段和类型错误也报告完整限制。描述直接来自同一份 Schema，避免作者改完类型再猜一次范围。
  function expectation(rule) {
    if (own(rule, 'const')) return JSON.stringify(rule.const);
    if (rule.enum) return rule.enum.join(' | ');
    switch (rule.type) {
      case 'integer': return '整数 ' + rule.minimum + '～' + rule.maximum;
      case 'number': return '有限数值 ' + rule.minimum + '～' + rule.maximum;
      case 'boolean': return '布尔值 true 或 false';
      case 'array': return '数组，' + rule.minItems + '～' + rule.maxItems + ' 项';
      case 'object': return '对象，字段 ' + Object.keys(rule.properties).join('、');
      case 'string': {
        const length = '字符串，' + rule.minLength + '～' + rule.maxLength + ' 个字符';
        return rule.pattern ? length + '，格式 ' + rule.pattern : length;
      }
      default: throw new Error('未登记的校验类型');
    }
  }

  // 本格式实际使用的 JSON Schema 关键字逐项实现，禁止由包指定验证器、远程引用或正则表达式。
  function validate(value, rule, file, path) {
    const reject = (expected, reason) => fault(file, path, expected, reason);
    // 分支按互斥的 kind 常量选择，避免试遍所有分支后只报整条效果不合格。
    if (rule.oneOf) {
      if (!record(value)) reject('效果对象', '类型错误');
      const variant = rule.oneOf.find(item => item.properties.kind.const === value.kind);
      if (!variant) {
        const choices = rule.oneOf.map(item => item.properties.kind.const).join(' | ');
        fault(file, path + '.kind', choices, own(value, 'kind') ? '未知效果' : '缺少字段');
      }
      return validate(value, variant, file, path);
    }
    if (own(rule, 'const') && rule.const !== value) {
      reject(String(rule.const), path.endsWith('.progress') ? '阶段顺序错误' : '不支持的格式版本');
    }
    if (rule.enum && !rule.enum.includes(value)) reject(rule.enum.join(' | '), '不在允许列表中');
    if (rule.type === 'object') {
      if (!record(value)) reject(expectation(rule), '类型错误');
      for (const key of Object.keys(value)) {
        if (!own(rule.properties, key)) fault(file, path + '.' + key.slice(0, 100), expectation(rule), '未知字段');
      }
      for (const key of rule.required) {
        if (!own(value, key)) fault(file, path + '.' + key, expectation(rule.properties[key]), '缺少字段');
      }
      if (rule.anyOf && !rule.anyOf.some(group => group.required.every(key => own(value, key)))) {
        reject('至少一张内容表', '空包');
      }
      for (const key of Object.keys(value)) validate(value[key], rule.properties[key], file, path + '.' + key);
    } else if (rule.type === 'array') {
      if (!Array.isArray(value)) reject(expectation(rule), '类型错误');
      if (value.length < rule.minItems || value.length > rule.maxItems) {
        reject(rule.minItems + '～' + rule.maxItems + ' 项', '数组长度越界');
      }
      value.forEach((item, index) => validate(item, rule.prefixItems?.[index] || rule.items, file, path + '[' + index + ']'));
      if (rule.contains) {
        const visible = new RegExp(rule.contains.pattern);
        if (!value.some(row => visible.test(row))) reject('至少一个彩色像素', '贴图全透明');
      }
    } else if (rule.type === 'string') {
      if (typeof value !== 'string') reject(expectation(rule), '类型错误');
      if (/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(value)) reject('有效单行文字', '含控制字符或无效代理对');
      if (!value.length || [...value].length > rule.maxLength) reject('1～' + rule.maxLength + ' 个字符', '字符串长度越界');
      if (rule.pattern && !new RegExp(rule.pattern).test(value)) reject(rule.pattern, '字符串格式错误');
    } else if (rule.type === 'number' || rule.type === 'integer') {
      if (!Number.isFinite(value) || (rule.type === 'integer' && !Number.isInteger(value))) {
        reject(expectation(rule), '数值类型错误');
      }
      if (value < rule.minimum || value > rule.maximum) reject(rule.minimum + '～' + rule.maximum, '数值越界');
    } else if (rule.type === 'boolean' && typeof value !== 'boolean') {
      reject(expectation(rule), '类型错误');
    }
  }

  // 文件名是宿主提供的虚拟键。只允许固定目录和扩展名，排除 URL、盘符和设备别名。
  function texturePath(name) {
    return typeof name === 'string' && new RegExp(textureFile.pattern).test(name);
  }
  function soundPath(name) {
    return typeof name === 'string' && new RegExp(soundFile.pattern).test(name);
  }

  // 不读取用户对象的 getter，脚本和函数都不能作为 MOD 的内容来源。
  function property(source, key) {
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    if (descriptor && !own(descriptor, 'value')) fail('$', '纯数据文件映射', '不允许访问器');
    return descriptor?.value;
  }
  // 只有命名文件映射进入此处。JSON 保留像素行，音画文件只保留已检查的元数据。
  function loadAssets(pack, files) {
    if (!record(files)) fail('$.textures', '文件映射', '资源容器无效');
    const names = Object.getOwnPropertyNames(files);
    if (names.length > limits.textures + limits.sounds) fail('$', '最多 ' + (limits.textures + limits.sounds) + ' 个文件', '资源超出预算');
    const seen = new Set();
    let bytes = 0;
    let pixels = 0;
    let channelSeconds = 0;
    function load(entry, path, audio) {
      if (seen.has(entry.file)) fail(path + '.file', '唯一资源文件', '重复引用文件');
      seen.add(entry.file);
      const raw = property(files, entry.file);
      if (entry.file.endsWith('.json')) {
        for (const key of ['frames', 'fps']) {
          if (own(entry, key)) fail(path + '.' + key, 'PNG 或 WebP 帧图', '像素图不支持分帧');
        }
        const data = readJson(raw, entry.file, limits.textureBytes);
        checkKeys(raw, entry.file);
        validate(data, textureSchema, entry.file, '$');
        data.rows.forEach((row, line) => {
          if (row.length !== data.rows[0].length) fault(entry.file, '$.rows[' + line + ']', '各行等长', '贴图不是矩形');
        });
        entry.rows = data.rows;
        bytes += byteCount(raw);
      } else {
        const maximum = audio ? limits.soundBytes : limits.imageBytes;
        if (!ArrayBuffer.isView(raw) || Object.prototype.toString.call(raw) !== '[object Uint8Array]')
          fault(entry.file, '$', 'Uint8Array 原始字节', '资源缺失或类型错误');
        if (raw.byteLength > maximum) fault(entry.file, '$', maximum + ' 字节以内', '文件超出预算');
        bytes += raw.byteLength;
        const media = root.SA?.ModMedia || (typeof require === 'function' && require('./mod-media'));
        if (!media?.inspect) fail(path + '.file', '宿主媒体校验器', '缺少媒体校验器');
        let info;
        try { info = media.inspect(entry.file, raw); }
        catch (error) { fault(entry.file, '$', '完整且符合扩展名的媒体', error.message || '媒体校验失败'); }
        if (audio) {
          const { duration, channels, sampleRate } = info;
          channelSeconds += duration * channels;
          if (channelSeconds > limits.channelSeconds) fail(path + '.file', limits.channelSeconds + ' 声道秒以内', '解码音频超出预算');
          Object.assign(entry, { duration, channels, sampleRate });
        } else {
          const { width, height } = info;
          if (width % (entry.frames || 1)) {
            const expected = entry.file + ' 宽 ' + width + ' 像素，帧数须整除图宽';
            fail(path + '.frames', expected, '填入 ' + entry.frames + ' 帧，单帧宽度不是整数');
          }
          pixels += width * height;
          if (pixels > limits.pixels) fail(path + '.file', limits.pixels + ' 像素以内', '解码图片超出预算');
          Object.assign(entry, { width, height });
        }
      }
      if (bytes > limits.mediaBytes) fail(path + '.file', limits.mediaBytes + ' 字节以内', '资源总量超出预算');
    }
    pack.textures.forEach((entry, index) => load(entry, '$.textures[' + index + ']', false));
    pack.sounds.forEach((entry, index) => load(entry, '$.sounds[' + index + ']', true));
    for (const name of names) {
      if (!seen.has(name)) fault(name.slice(0, 100), '$', '清单列出的资源', '未声明文件');
    }
  }

  // 各类内容独立编址。同包引用只能指向本表或宿主的公开目录，加载次序不影响结果。
  function indexRows(rows, path, key = 'id') {
    const table = new Map();
    rows.forEach((row, index) => {
      if (table.has(row[key])) fail(path + '[' + index + '].' + key, '唯一标识', '同表重复');
      table.set(row[key], row);
    });
    return table;
  }
  function lookup(table, id, path) {
    if (!table.has(id)) fail(path, '本包已有标识', '引用不存在');
    return table.get(id);
  }
  function publicPart(id, part) {
    return part && !part.retired && !part.unique && !part.legPart && !part.knight && id !== 'biped' && id !== 'mech_helm';
  }
  function moduleOf(catalog, id, path) {
    const part = own(catalog.modules, id) && catalog.modules[id];
    if (!publicPart(id, part)) {
      fail(path, '本版本开放的官方零件', '零件不存在、专属或已封存');
    }
    return part;
  }

  // 尺寸可按单轴覆盖，层仍由模板决定。供能、承重、底盘和射界由宿主正式出战检查复核。
  function checkLayout(blueprint, tablesById, catalog, path) {
    if (blueprint.hull && !catalog.hulls.some(row => row.id === blueprint.hull)) fail(path + '.hull', '当前车体', '车体不存在');
    const used = new Map();
    blueprint.cells.forEach((entry, index) => {
      const at = path + '.cells[' + index + ']';
      const derived = tablesById.parts.get(entry.part);
      const base = derived?.template || entry.part;
      const part = moduleOf(catalog, base, at + '.part');
      if (entry.paint) lookup(tablesById.paints, entry.paint, at + '.paint');
      if (!part.dmg && part.proj !== 'water') {
        for (const key of ['facing', 'group', 'autoDefend']) {
          if (own(entry, key)) fail(at + '.' + key, '可分组的炮械', '该零件不支持火控');
        }
      }
      const endRow = entry.row + (derived?.stats?.height ?? part.h ?? 2);
      const endCol = entry.col + (derived?.stats?.width ?? part.w ?? 2);
      if (endRow > 12 || endCol > 16) fail(at, '完整零件位于 12 行 16 列内', '零件越界');
      const layer = part.layer === 'side' ? 'side' : 'body';
      for (let row = entry.row; row < endRow; row++) {
        for (let col = entry.col; col < endCol; col++) {
          const key = layer + '/' + row + '/' + col;
          if (used.has(key)) {
            const first = used.get(key);
            const previous = path + '.cells[' + first + ']';
            const expected = layer + ' 层的 row=' + row + '、col=' + col + ' 只能由一件占用';
            fail(at, expected, entry.part + ' 与 ' + previous + ' 的 ' + blueprint.cells[first].part + ' 重叠');
          }
          used.set(key, index);
        }
      }
    });
  }

  // 三段推进沿用同一套屏外调度。各阶段的起点、规模和间隔必须自洽。
  function checkWave(wave, path) {
    indexRows(wave.support, path + '.support', 'kind');
    wave.phases.forEach((row, index) => {
      const at = path + '.phases[' + index + ']';
      if (index && row.progress <= wave.phases[index - 1].progress) fail(at + '.progress', '大于上一阶段起点', '阶段顺序错误');
      if (row.minGap > row.maxGap) fail(at + '.minGap', '不大于 maxGap', '间隔反转');
      if (row.minPack > row.maxPack || row.maxPack > row.budget) fail(at + '.maxPack', 'minPack 到 budget', '小队规模越界');
    });
  }

  // 语言包只覆盖现成显示键，不开放配置指针或正则模板。允许译者调换语序，参数编号和出现次数必须相同。
  const parameters = value => (value.match(/\{\{\d+\}\}/g) || []).sort().join(',');
  function checkLanguage(language, catalog, path) {
    indexRows(language.messages, path + '.messages', 'key');
    language.messages.forEach(({ key, value }, index) => {
      const at = path + '.messages[' + index + ']';
      if (!own(catalog.messages, key) || typeof catalog.messages[key] !== 'string' || forbidden.has(key)) {
        fail(at + '.key', '已公开的文字键', '键不存在');
      }
      const expected = parameters(catalog.messages[key]);
      if (!value.trim() || /[<>{}]/.test(value.replace(/\{\{\d+\}\}/g, ''))) fail(at + '.value', '非空纯文本与编号占位符', '含标记或错误模板');
      if (parameters(value) !== expected) fail(at + '.value', expected || '不带占位符', '占位符不符');
    });
  }

  // 每个零件只连接本包的贴图和音效。装甲与功能件可以有交互声，不能配置炮弹或命中链。
  function checkPart(entry, path, byId, catalog) {
    if (own(catalog.modules, entry.id)) fail(path + '.id', '独立零件标识', '与官方零件冲突');
    const part = moduleOf(catalog, entry.template, path + '.template');
    const weapon = Number.isFinite(part.dmg) && part.dmg > 0 && Number.isFinite(part.reload) && part.reload > 0;
    if (!weapon) {
      for (const key of ['damageScale', 'reloadScale', 'projectile', 'explosion', 'effects', 'fragment']) {
        if (own(entry, key)) fail(path + '.' + key, '炮械模板', '模板不支持该字段');
      }
      for (const key of Object.keys(entry.stats || {})) {
        if (own(ballistics, key)) fail(path + '.stats.' + key, '炮械模板', '模板不支持弹道属性');
      }
    }
    // 按字段逐个定位，嵌套的弹片和装甲反应也能精确指出是哪张资源未声明。
    function checkMedia(style, prefix) {
      for (const slot of ['projectile', 'explosion']) {
        const id = style[slot]?.texture;
        if (!id) continue;
        const at = prefix + '.' + slot + '.texture';
        if (lookup(byId.textures, id, at).rows) fail(at, 'PNG 或 WebP 贴图', '此处没有像素调色表');
      }
      for (const [key, id] of Object.entries(style.sounds || {})) {
        const at = prefix + '.sounds.' + key;
        if (!weapon && key !== 'interact') fail(at, '交互音效 interact', '模板不支持炮械音效');
        lookup(byId.sounds, id, at);
      }
    }
    if (entry.paint) lookup(byId.paints, entry.paint, path + '.paint');
    checkMedia(entry, path);
    if (entry.reactive) {
      if (!armorTemplates.includes(entry.template)) {
        fail(path + '.reactive', armorTemplates.join(' | '), '只有装甲模板可装反应层');
      }
      const spent = entry.reactive.spentPaint;
      if (spent) lookup(byId.paints, spent, path + '.reactive.spentPaint');
      checkMedia(entry.reactive, path + '.reactive');
    }
    if (entry.fragment) {
      if (!entry.effects?.some(effect => effect.kind === 'split')) {
        fail(path + '.fragment', 'effects 包含 split', '本炮没有分裂子弹');
      }
      checkMedia(entry.fragment, path + '.fragment');
    }
    if (entry.effects) indexRows(entry.effects, path + '.effects', 'kind');
  }

  const permitsAirborne = id => id !== 'karst' && id !== 'channel';

  // 所有引用验证通过后才交给宿主。自定义模板不写官方目录，材质配色也不参与质量、耐久或材料分级。
  function checkReferences(pack, catalog) {
    const byId = Object.create(null);
    for (const key of Object.keys(tables)) byId[key] = indexRows(pack[key], '$.' + key);
    pack.paints.forEach((paint, index) => {
      const path = '$.paints[' + index + ']';
      const texture = lookup(byId.textures, paint.texture, path + '.texture');
      if (!texture.rows && !paint.material) return;
      const material = lookup(byId.materials, paint.material, path + '.material');
      if (!texture.rows) return;
      texture.rows.forEach((line, row) => {
        for (const pixel of line) {
          if (pixel !== '.' && parseInt(pixel, 16) >= material.colors.length) {
            fault(texture.file, '$.rows[' + row + ']', '配色表 ' + material.id + ' 内的索引', '像素颜色越界');
          }
        }
      });
    });
    pack.parts.forEach((entry, index) => checkPart(entry, '$.parts[' + index + ']', byId, catalog));
    pack.blueprints.forEach((blueprint, index) => checkLayout(blueprint, byId, catalog, '$.blueprints[' + index + ']'));
    pack.enemies.forEach((enemy, index) => lookup(byId.blueprints, enemy.blueprint, '$.enemies[' + index + '].blueprint'));
    pack.waves.forEach((wave, index) => checkWave(wave, '$.waves[' + index + ']'));
    pack.stages.forEach((stage, index) => {
      const path = '$.stages[' + index + ']';
      lookup(byId.enemies, stage.enemy, path + '.enemy');
      if (!own(catalog.terrains, stage.terrain)) fail(path + '.terrain', '已开放场地', '场地不存在');
      if (!stage.wave) return;
      const wave = lookup(byId.waves, stage.wave, path + '.wave');
      if (!catalog.fields.some(row => row.field === stage.terrain)) fail(path + '.terrain', '突围场地', '该场地不支持波次');
      if (!permitsAirborne(stage.terrain)
          && [wave.troop, ...wave.support.map(row => row.kind)].some(kind => ['gyro_drone', 'paratroop_pod'].includes(kind))) {
        fail(path + '.wave', '封闭场地的地面支援', '该场地不支持空降');
      }
    });
    indexRows(pack.languages, '$.languages', 'locale');
    pack.languages.forEach((language, index) => checkLanguage(language, catalog, '$.languages[' + index + ']'));
  }

  // 每个包都是一次原子操作。布局深查只接收冻结后的副本，任何错误都不能留下半张表或污染下一包。
  function parse(source, catalog) {
    let pack;
    try {
      if (!record(source)) fail('$', 'manifest 与 files 文件映射', '输入类型错误');
      if (Object.getOwnPropertyNames(source).some(key => key !== 'manifest' && key !== 'files')) {
        fail('$', 'manifest 与 files', '未知输入通道');
      }
      const raw = property(source, 'manifest');
      pack = readJson(raw, 'mod.json', limits.manifestBytes);
      checkKeys(raw, 'mod.json');
      validate(pack, schema, 'mod.json', '$');
      for (const key of Object.keys(tables)) {
        if (!own(pack, key)) pack[key] = [];
      }
      loadAssets(pack, property(source, 'files') ?? {});
      checkReferences(pack, catalog);
      freeze(pack);
      pack.blueprints.forEach((blueprint, index) => {
        const path = '$.blueprints[' + index + ']';
        if (typeof catalog.checkBlueprint !== 'function') fail(path, '宿主出战检查', '缺少布局校验器');
        const error = catalog.checkBlueprint(pack, blueprint);
        if (error !== null) fail(path + (error.path || ''), error.expected, error.reason);
      });
      return freeze({ ok: true, diagnostics: [], pack });
    } catch (error) {
      const details = error?.diagnostic || { file: 'mod.json', path: '$', expected: '当前版本的宿主目录', reason: '宿主校验失败' };
      return freeze({ ok: false, diagnostics: [locate(pack, details)], pack: null });
    }
  }

  // 先隔离无效输入，再把合格候选按包名分组。原始字节归宿主，校验结果只保存具名来源索引。
  // 离线工具完成静态检查即可判冲突，浏览器还需按包解码，损坏的压缩流不能挤掉同名好包。
  function candidates(sources, catalog) {
    const diagnostics = [];
    const groups = new Map();
    if (!Array.isArray(sources) || sources.length > limits.packs) {
      diagnostics.push({ mod: '?', file: 'mod.json', path: '$', expected: '最多 32 个包', reason: '批次无效' });
      return freeze({ diagnostics, groups: [] });
    }
    for (const [sourceIndex, source] of sources.entries()) {
      const result = parse(source, catalog);
      if (!result.ok) {
        diagnostics.push(...result.diagnostics.map(issue => ({ ...issue, sourceIndex })));
        continue;
      }
      const pack = result.pack;
      if (!groups.has(pack.id)) groups.set(pack.id, []);
      groups.get(pack.id).push({ pack, sourceIndex });
    }
    const ordered = [...groups.keys()].sort().map(id => groups.get(id));
    return freeze({ diagnostics, groups: ordered });
  }

  function conflict({ pack, sourceIndex }) {
    return Object.freeze({
      mod: pack.id, sourceIndex, file: 'mod.json', path: '$.id',
      expected: '唯一包标识', reason: '同名包冲突，均未挂载',
    });
  }

  function mount(sources, catalog) {
    const batch = candidates(sources, catalog);
    const diagnostics = [...batch.diagnostics];
    const packs = [];
    const sourceIndices = [];
    for (const group of batch.groups) {
      if (group.length !== 1) {
        diagnostics.push(...group.map(conflict));
        continue;
      }
      const [candidate] = group;
      packs.push(candidate.pack);
      sourceIndices.push(candidate.sourceIndex);
    }
    return freeze({ ok: !diagnostics.length, diagnostics, packs, sourceIndices });
  }

  // 目录同时列出装配、场地和语言能力。只有显式查询目录的开发工具才创建独立样场。
  // 标识数组保留原顺序，供简单选择器和只查场地存在性的工具继续直接使用。
  function describe(catalog) {
    const parts = [];
    for (const [id, part] of Object.entries(catalog.modules)) {
      if (!publicPart(id, part)) continue;
      parts.push({
        id, width: part.w || 2, height: part.h || 2, layer: part.layer === 'side' ? 'side' : 'body',
        fireControl: !!part.dmg || part.proj === 'water', template: templates.includes(id),
        reactive: armorTemplates.includes(id), defaults: catalog.partDefaults(id),
      });
    }
    const messages = [];
    for (const [key, value] of Object.entries(catalog.messages)) {
      if (typeof value === 'string' && !forbidden.has(key)) messages.push({ key, parameters: parameters(value) });
    }
    const terrains = Object.keys(catalog.terrains);
    const fields = catalog.fields.map(row => row.field);
    const terrainOptions = terrains.map(id => {
      const wave = fields.includes(id);
      return {
        id, wave, airborne: wave && permitsAirborne(id),
        sculpt: catalog.supportsSculpt(id, false),
        waveSculpt: wave && catalog.supportsSculpt(id, true),
      };
    });
    return freeze({
      parts, hulls: catalog.hulls.map(row => row.id), terrains, terrainOptions, fields, messages,
    });
  }

  const api = freeze({
    parse, mount, candidates, conflict, describe, locate,
    limits, schema, textureSchema, texturePath, soundPath,
  });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.SA = root.SA || {};
    root.SA.Mods = api;
  }
})(globalThis);
