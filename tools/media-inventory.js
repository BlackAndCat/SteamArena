// 发行资源清点的只读文件边界。目录条目按实际大小写比较，不能让 Windows 自动纠错。
// 只读容器标识与大小，不启动播放器、解码器或外部程序，不读取用户目录。
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const formats = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif', '.ico',
  '.wav', '.ogg', '.mp3', '.flac', '.m4a', '.webm', '.mp4']);
const isMedia = file => formats.has(path.posix.extname(file).toLowerCase());

function fault(code, file, detail) {
  const error = new Error(file + '，' + detail);
  error.code = code;
  return error;
}

/** 先去掉静态资源版本号。逐段解码，编码后的点段、分隔符和盘符一律不能变成读盘地址。 */
function relativePath(value) {
  if (typeof value !== 'string' || !value) throw fault('unsafe', value, '需要非空相对路径');
  const raw = value.split(/[?#]/, 1)[0];
  if (/^(?:\/|[a-z][\w+.-]*:)/i.test(raw)) throw fault('external', value, '路径必须相对仓库根目录');
  return raw.split('/').map(part => {
    let name;
    try {
      name = decodeURIComponent(part);
    } catch {
      throw fault('unsafe', value, '百分号转义无效');
    }
    if (!name || /[. ]$|[/\\:%?#\x00-\x1f]/.test(name)) throw fault('unsafe', value, '路径段无效');
    return name;
  }).join('/');
}

/** 只核对容器边界，不把文件头检查当成播放或内容完整性认证。 */
function container(file, bytes, header, tail) {
  const type = path.extname(file).toLowerCase();
  const begins = tag => header.toString('latin1', 0, tag.length) === tag;
  const riff = tag => begins('RIFF') && header.toString('ascii', 8, 12) === tag && header.readUInt32LE(4) + 8 === bytes;
  switch (type) {
    case '.wav': return bytes > 44 && riff('WAVE');
    case '.webp': return bytes > 20 && riff('WEBP');
    case '.png': return bytes > 45 && begins('\x89PNG\r\n\x1a\n') &&
      header.toString('ascii', 12, 16) === 'IHDR' && tail.toString('hex') === '0000000049454e44ae426082';
    case '.jpg':
    case '.jpeg': return begins('\xff\xd8\xff') && tail.readUInt16BE(10) === 0xffd9;
    case '.ogg': return bytes > 28 && begins('OggS\x00');
    case '.mp3': return bytes > 10 && (begins('ID3') || header[0] === 255 && (header[1] & 224) === 224);
    case '.webm': return begins('\x1a\x45\xdf\xa3');
    default: throw fault('unchecked', file, '新格式需要补充容器核对');
  }
}

/** 清点时目录只枚举一次。每个父目录和末段都经 lstat，不跟随链接或目录联接。 */
function inventory(root, io = fs) {
  const children = new Map();

  function directory(folder) {
    if (!children.has(folder)) {
      const names = io.readdirSync(folder).sort();
      children.set(folder, new Set(names));
    }
    return children.get(folder);
  }

  function locate(relative) {
    const file = relativePath(relative);
    let current = root;
    let stat;
    for (const part of file.split('/')) {
      const names = directory(current);
      if (!names.has(part)) {
        const actual = [...names].find(name => name.toLowerCase() === part.toLowerCase());
        if (actual) throw fault('case', file, '实际拼写为 ' + actual);
        throw fault('missing', file, '找不到 ' + part);
      }
      current = path.join(current, part);
      stat = io.lstatSync(current);
      if (stat.isSymbolicLink()) throw fault('link', file, '禁止通过链接读取 ' + part);
    }
    return { file, current, stat };
  }

  function names(folder) {
    const { current, stat } = locate(folder);
    if (!stat.isDirectory()) throw fault('directory', folder, '需要目录');
    return [...directory(current)];
  }

  function read(file) {
    const { current, stat } = locate(file);
    if (!stat.isFile()) throw fault('file', file, '需要普通文件');
    return io.readFileSync(current, 'utf8');
  }

  function inspect(relative) {
    const { file, current, stat } = locate(relative);
    if (!stat.isFile() || stat.size < 16) throw fault('broken', file, '不是完整的普通媒体文件');
    const handle = io.openSync(current, 'r');
    try {
      const header = Buffer.alloc(16);
      const tail = Buffer.alloc(12);
      if (io.readSync(handle, header, 0, header.length, 0) !== header.length ||
          io.readSync(handle, tail, 0, tail.length, stat.size - tail.length) !== tail.length ||
          !container(file, stat.size, header, tail)) {
        throw fault('broken', file, '容器标识或声明长度异常');
      }
    } finally {
      io.closeSync(handle);
    }
    return stat.size;
  }

  function* media(folder) {
    for (const name of names(folder)) {
      const file = folder + '/' + name;
      const { stat } = locate(file);
      if (stat.isDirectory()) yield* media(file);
      else if (isMedia(file)) yield file;
    }
  }
  return { names, read, inspect, locate, media };
}

module.exports = { inventory, isMedia, relativePath };
