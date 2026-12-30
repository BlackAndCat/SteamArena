// 媒体检查只读五件公开短素材。故障输入与文件系统边界测试在内存和独立临时目录中完成。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { crc32 } = require('node:zlib');
const Media = require('../js/mod-media');
const Mods = require('../js/mods');
const { readSource, validateDirectory } = require('./mod-validate');

const example = path.resolve(__dirname, '../modding/examples/ironworks');
const { files } = readSource(example);
const shot = 'textures/shot.png', metal = 'textures/metal.webp';
const fire = 'sounds/fire.wav', flight = 'sounds/flight.ogg', impact = 'sounds/impact.mp3';
const textures = [{ id: 'shot', file: shot, frames: 8, fps: 12 }, { id: 'metal', file: metal }];
const sounds = [{ id: 'fire', file: fire }, { id: 'flight', file: flight, loop: true }, { id: 'impact', file: impact }];
const data = { formatVersion: 1, id: 'ironworks', version: '1.0.0', textures, sounds };
const parse = (manifest = data, bytes = files) => Mods.parse({ manifest: JSON.stringify(manifest), files: bytes }, {});
const result = parse();
assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
const pack = result.pack;
assert(Object.isFrozen(pack) && Object.isFrozen(pack.textures[0]));
assert.equal(pack.textures[0].width, 192);
assert.equal(pack.textures[0].height, 16);
assert.deepEqual(Media.inspect(metal, files[metal]), { width: 48, height: 48 });
for (const entry of pack.sounds) {
  assert.equal(entry.sampleRate, 44100);
  assert.equal(entry.channels, 1);
  assert(entry.duration > 0 && entry.duration < 1);
}
assert.equal(pack.sounds[0].duration, 0.24);
assert.equal(pack.sounds[1].duration, 0.6);

// 无论后缀、路径还是文件签名被换掉，都必须在访问浏览器前失败。
for (const name of ['../shot.png', 'textures/../shot.png', 'textures/x/y.png', 'textures/a.svg',
  'textures/a.js', 'textures/con.webp', 'textures/x.png.exe', 'sounds/a.png', 'textures/a.mp3',
  'textures/x%2fy.png', 'textures/a.png:stream', 'file:///a.png', 'https://example.invalid/a.png']) {
  assert.throws(() => Media.inspect(name, files[shot]));
}
for (const name of [shot, metal, fire, flight, impact]) {
  const raw = files[name];
  assert(raw instanceof Uint8Array);
  for (const bad of [raw.subarray(0, raw.length - 1), raw.subarray(1), new Uint8Array(), Buffer.from('<svg/>')]) {
    const broken = parse(data, { ...files, [name]: bad });
    assert.equal(broken.ok, false);
    assert.equal(broken.diagnostics[0].file, name);
  }
}
assert.equal(parse({ ...data, textures: [{ ...textures[0], frames: 7 }, textures[1]] }).ok, false);
const wide = Buffer.from(files[metal]);
wide.writeUInt32LE(8191 | (8191 << 14), wide.indexOf('VP8L') + 9);
assert.throws(() => Media.inspect(metal, wide), /像素|尺寸/);
const corrupt = Uint8Array.from(files[flight]);
corrupt[corrupt.length - 1] ^= 1;
assert.throws(() => Media.inspect(flight, corrupt), /校验/);
assert.throws(() => Media.inspect(shot, new Uint8Array(Media.limits.fileBytes + 1)), /8 MiB/);

// 破坏压缩流后重新生成外层校验码，验证只有合法文件头仍然不够。
function badPng(type, change) {
  const image = Buffer.from(files[shot]), p = image.indexOf(type);
  const end = p + 4 + image.readUInt32BE(p - 4);
  change(image, p, end);
  image.writeUInt32BE(crc32(image.subarray(p, end)), end);
  return image;
}
const damaged = badPng('IDAT', (image, p, end) => { image[end - 1] ^= 1; });
assert.throws(() => Media.inspect(shot, damaged), /像素流/);
assert.throws(() => Media.inspect(shot, badPng('IHDR', (image, p) => image.writeUInt32BE(1, p + 4))), /像素流/);
const emptyWebp = Buffer.from(files[metal]);
emptyWebp.fill(0, emptyWebp.indexOf('VP8L') + 13);
assert.throws(() => Media.inspect(metal, emptyWebp), /无损帧/);
const good = { manifest: JSON.stringify(data), files };
const broken = { ...good, files: { ...files, [shot]: damaged } };
for (const pair of [[good, broken], [broken, good]]) {
  const mounted = Mods.mount(pair, {});
  assert.deepEqual(mounted.sourceIndices, [pair.indexOf(good)]);
  assert.equal(mounted.diagnostics[0].sourceIndex, pair.indexOf(broken));
  assert.equal(mounted.diagnostics[0].mod, data.id);
  assert.equal(mounted.diagnostics[0].file, shot);
}
for (const directory of ['https://example.invalid', 'file:///textures', '//server/share', 'pack:stream'])
  assert.throws(() => readSource(directory), /目录路径无效/);

// 用临时目录内的硬链接和目录链接模拟跨包读取，退出时只移除本次创建的文件与空目录。
function filesystemBoundary() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-mod-media-'));
  const pkg = path.join(dir, 'pkg'), other = path.join(dir, 'other');
  const folder = path.join(pkg, 'textures'), file = path.join(folder, 'shot.png');
  const source = path.join(other, 'shot.png'), manifest = path.join(pkg, 'mod.json');
  fs.mkdirSync(pkg); fs.mkdirSync(other);
  try {
    fs.writeFileSync(source, files[shot]);
    fs.writeFileSync(manifest, JSON.stringify(data));
    // 清单合法时，文件系统错误也应显示原包身份和准确的相对文件名。
    const extra = path.join(pkg, 'extra.js');
    fs.writeFileSync(extra, '');
    try {
      const problem = validateDirectory(pkg, {}).diagnostics[0];
      assert.equal(problem.mod, data.id);
      assert.equal(problem.file, 'extra.js');
    } finally { fs.unlinkSync(extra); }
    fs.symlinkSync(other, folder, 'junction');
    try {
      assert.throws(() => readSource(pkg), e => e.diagnostic.mod === data.id && /链接/.test(e.message));
      assert.throws(() => readSource(folder), /链接/);
    } finally { fs.unlinkSync(folder); }
    fs.mkdirSync(folder);
    try {
      const nested = path.join(folder, 'nested.png');
      fs.mkdirSync(nested);
      try { assert.throws(() => readSource(pkg), e => e.diagnostic.file === 'textures/nested.png'); }
      finally { fs.rmdirSync(nested); }
      fs.linkSync(source, file);
      try { assert.throws(() => readSource(pkg), /链接/); } finally { fs.unlinkSync(file); }
      // 合计只多一个字节。文件为临时占位，不交给图片解码器。
      const fixed = [];
      try {
        for (let i = 0; i <= 8; i++) {
          const name = path.join(folder, 't' + i + '.png');
          fs.writeFileSync(name, 'x'); fixed.push(name);
          if (i < 8) fs.truncateSync(name, Media.limits.fileBytes);
        }
        assert.throws(() => readSource(pkg), e => e.diagnostic.file === 'textures/t8.png' && /预算/.test(e.message));
      } finally { for (const name of fixed) fs.unlinkSync(name); }
    } finally { fs.rmdirSync(folder); }
  } finally {
    for (const name of [source, manifest]) if (fs.existsSync(name)) fs.unlinkSync(name);
    fs.rmdirSync(pkg); fs.rmdirSync(other); fs.rmdirSync(dir);
  }
}

// 使用独立浏览器全局和可计数的假解码器，检查并发上限、播放回收、失败时的原子释放。
async function lifecycle() {
  let closed = 0, stopped = 0, decoded = 0, released = 0;
  let outputs = 0;
  const voices = [], noop = () => {};
  class Audio {
    destination = {};
    createWaveShaper() {
      outputs++;
      return { connect: noop, disconnect() { outputs--; } };
    }
    decodeAudioData(raw) {
      const info = Buffer.from(raw).toString('ascii', 0, 4) === 'RIFF' ? 0.24 : 0.6;
      decoded++;
      return { duration: info, numberOfChannels: 1, sampleRate: 48000 };
    }
    createBufferSource() {
      const v = { playbackRate: {}, connect: noop, start: noop, stop() { stopped++; }, disconnect() { released++; } };
      voices.push(v); return v;
    }
    createGain() { return { gain: {}, connect: noop, disconnect: noop }; }
    close() { closed++; }
  }
  const context = vm.createContext({ Blob, AudioContext: Audio, createImageBitmap: blob => ({
    ...(blob.type === 'image/png' ? { width: 192, height: 16 } : { width: 48, height: 48 }),
    close() { released++; },
  }) });
  vm.runInContext(fs.readFileSync(require.resolve('../js/mod-media'), 'utf8'), context);
  const api = context.SA.ModMedia, ctx = new Audio();
  const media = await api.load(files, pack, { audioContext: ctx });
  assert.equal(decoded, 3);
  assert.equal(outputs, 1);
  let crop;
  const g = { save: noop, restore: noop, translate: noop, drawImage: (_, ...args) => { crop = args; } };
  assert(media.draw(g, 'shot', 10, 20, { frame: 10 }));
  assert.deepEqual(crop, [48, 0, 24, 16, -12, -8, 24, 16]);
  const handles = Array.from({ length: api.limits.voices }, () => media.play('flight'));
  assert(handles.every(Boolean) && voices.every(v => v.loop));
  assert.equal(media.play('impact'), null);
  voices[0].onended();
  handles[1].stop(); handles[1].stop();
  assert(media.play('impact') && media.play('fire'));
  assert.equal(decoded, 3);
  await media.dispose(); await media.dispose();
  assert.equal(outputs, 0);
  assert.equal(closed, 0);
  assert.equal(stopped, api.limits.voices + 1);
  assert.equal(released, api.limits.voices + 4);
  const first = await api.load(files, pack, { audioContext: ctx });
  const second = await api.load(files, pack, { audioContext: ctx });
  assert.equal(outputs, 1);
  await first.dispose();
  assert.equal(outputs, 1);
  assert.ok(second.play('flight'));
  await second.dispose();
  assert.equal(outputs, 0);
  assert.equal(media.play('fire'), null);
  assert.equal(media.draw(g, 'shot', 0, 0), false);
  const saved = Audio.prototype.decodeAudioData;
  const releasedBeforeFailure = released;
  Audio.prototype.decodeAudioData = () => { throw new Error('测试解码失败'); };
  await assert.rejects(api.load(files, pack), e => e.diagnostic.file === fire && e.diagnostic.mod === data.id);
  assert.equal(closed, 1);
  assert.equal(released, releasedBeforeFailure + 2);
  assert.equal(outputs, 0);
  Audio.prototype.decodeAudioData = saved;
  assert(files[fire].byteLength > 0);
}

filesystemBoundary();
lifecycle().then(() => console.log('MOD 媒体检查通过，五种格式、帧表、包内路径、总量限制和卸载均已验证。'));
