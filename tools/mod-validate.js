// 离线校验入口。磁盘由可信宿主读取，公开解析器只能拿到有界文本和媒体字节，不接收路径、流或脚本。
// 用法：node tools/mod-validate.js modding/examples/brassworks
'use strict';

const fs = require('fs');
const path = require('path');
const { TextDecoder } = require('util');
const Mods = require('../js/mods');

function reject(file, expected, reason) {
  const error = new Error(reason);
  error.diagnostic = { mod: '?', file, path: '$', expected, reason };
  throw error;
}

// 只列固定两层。先检查目录本身再枚举，有额外文件或子目录即失败，不递归跟随任何外部目标。
function entries(directory, prefix, maximum) {
  const info = fs.lstatSync(directory);
  if (!info.isDirectory() || info.isSymbolicLink() || path.relative(directory, fs.realpathSync.native(directory)))
    reject(prefix || '.', '普通目录', '拒绝链接或非目录');
  const stream = fs.opendirSync(directory);
  const names = [];
  try {
    for (let item = stream.readSync(); item; item = stream.readSync()) {
      if (!prefix && !['mod.json', 'textures', 'sounds'].includes(item.name))
        reject(item.name, 'mod.json、textures/ 或 sounds/', '不支持的文件');
      if (names.length >= maximum) reject(prefix || '.', '至多 ' + maximum + ' 项', '目录超出预算');
      if (item.isSymbolicLink()) reject(prefix + item.name, '普通文件或目录', '拒绝链接');
      names.push(item.name);
    }
  } finally {
    stream.closeSync();
  }
  return names.sort();
}

// 同时核对打开前的身份及打开后的句柄。按上限多读一个字节，读取期间增长也不会导致无界分配。
function readFile(root, name, maximum) {
  const file = path.join(root, name);
  const before = fs.lstatSync(file);
  if (!before.isFile() || before.nlink !== 1) reject(name, '普通文件', '拒绝链接或特殊文件');
  if (path.relative(root, fs.realpathSync.native(file)) !== path.normalize(name))
    reject(name, '包内独立文件', '资源路径越界');
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0);
  const handle = fs.openSync(file, flags);
  try {
    const info = fs.fstatSync(handle);
    const resolved = fs.realpathSync.native(file);
    if (path.relative(root, resolved) !== path.normalize(name) || !info.isFile() ||
        info.nlink !== 1 || before.dev !== info.dev || before.ino !== info.ino) {
      reject(name, '包内独立文件', '文件身份或路径发生变化');
    }
    if (info.size > maximum) reject(name, maximum + ' 字节以内', '文件超出预算');
    const data = Buffer.alloc(info.size + 1);
    let used = 0;
    while (used < data.length) {
      const count = fs.readSync(handle, data, used, data.length - used, null);
      if (!count) break;
      used += count;
    }
    const after = fs.fstatSync(handle);
    if (used !== info.size || after.size !== info.size || after.nlink !== 1 || after.mtimeMs !== info.mtimeMs)
      reject(name, '大小稳定的文件', '读取时文件已变化');
    if (!name.endsWith('.json')) return new Uint8Array(data.buffer, data.byteOffset, used);
    try {
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data.subarray(0, used));
    } catch {
      reject(name, 'UTF-8 JSON', '文本编码无效');
    }
  } finally {
    fs.closeSync(handle);
  }
}

// 路径来自用户选中的根目录与系统枚举的安全文件名。永远不按 mod.json 任意字段访问文件系统。
function readSource(directory) {
  let current = '.', manifest;
  try {
    // 本地绝对盘符只允许出现在开头。拒绝网络共享、设备路径、URL 和备用数据流。
    if (typeof directory !== 'string' || !directory || /^[\\/]{2}/.test(directory) ||
        directory.replace(/^[a-z]:(?=[\\/])/i, '').includes(':')) reject('.', '本地包目录', '目录路径无效');
    const input = path.resolve(directory), info = fs.lstatSync(input);
    if (!info.isDirectory() || info.isSymbolicLink()) reject('.', '普通目录', '拒绝链接或非目录');
    const root = fs.realpathSync.native(input);
    if (path.relative(input, root)) reject('.', '普通目录', '拒绝目录链接');
    // 只先读固定名称的清单，后续目录或文件错误才有可靠的包标识。
    current = 'mod.json';
    const { limits } = Mods;
    manifest = readFile(root, current, limits.manifestBytes);
    current = '.';
    const names = entries(root, '', 3);
    if (!names.includes('mod.json')) reject('mod.json', 'mod.json', '清单缺失');
    const files = Object.create(null);
    let remaining = limits.mediaBytes;
    for (const folder of ['textures', 'sounds']) {
      if (!names.includes(folder)) continue;
      current = folder + '/';
      const valid = folder === 'textures' ? Mods.texturePath : Mods.soundPath;
      const binaryLimit = folder === 'textures' ? limits.imageBytes : limits.soundBytes;
      for (const name of entries(path.join(root, folder), current, limits[folder])) {
        current = folder + '/' + name;
        if (!valid(current)) reject(current, '本包内符合格式的单层资源名', '资源路径无效');
        // 先限制剩余总量，再按真实长度分配。像素 JSON 按 UTF-8 字节数计费。
        const maximum = name.endsWith('.json') ? limits.textureBytes : binaryLimit;
        const value = readFile(root, current, Math.min(remaining, maximum));
        remaining -= typeof value === 'string' ? Buffer.byteLength(value, 'utf8') : value.byteLength;
        files[current] = value;
      }
    }
    return { manifest, files };
  } catch (error) {
    if (!error.diagnostic) {
      const reason = current === 'mod.json' && error.code === 'ENOENT' ? '清单缺失' : '文件读取失败 ' + (error.code || '');
      error.diagnostic = { mod: '?', file: current, path: '$', expected: '可读取的本地 MOD 目录', reason };
    }
    if (manifest) {
      try {
        error.diagnostic = Mods.locate(JSON.parse(manifest), error.diagnostic);
      } catch { /* 清单语法损坏时没有可信标识，保留原始文件错误。 */ }
    }
    throw error;
  }
}

// 校验与实战共享这个入口，文件系统错误和纯数据错误具有相同的诊断格式。
function validateDirectory(directory, catalog) {
  try {
    return Mods.parse(readSource(directory), catalog);
  } catch (error) {
    if (!error.diagnostic) throw error;
    return { ok: false, diagnostics: [error.diagnostic], pack: null };
  }
}

if (require.main === module) {
  if (process.argv.length !== 3) {
    console.error('用法：node tools/mod-validate.js <MOD 目录> 或 --catalog');
    process.exitCode = 2;
  } else {
    const { SA } = require('./game-runtime').loadGame();
    const catalog = SA.ModRuntime.catalog();
    if (process.argv[2] === '--catalog') {
      console.log(JSON.stringify(Mods.describe(catalog), null, 2));
    } else {
      const result = validateDirectory(process.argv[2], catalog);
      if (result.ok) {
        console.log(JSON.stringify({ ok: true, id: result.pack.id, version: result.pack.version }));
      } else {
        console.error(JSON.stringify(result.diagnostics, null, 2));
        process.exitCode = 1;
      }
    }
  }
}

module.exports = { readSource, validateDirectory };
