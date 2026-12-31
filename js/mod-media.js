// MOD 资源只接收宿主提供的本地字节。离线检查不访问浏览器、音频设备、文件系统或网络。
(function (root) {
  'use strict';

  const MiB = 1024 * 1024;
  const limits = Object.freeze({
    fileBytes: 8 * MiB,
    mediaBytes: 64 * MiB,
    edge: 8192,
    pixels: 16777216,
    packPixels: 33554432,
    seconds: 29,
    channelSeconds: 300,
    voices: 24,
  });

  function check(ok, reason) {
    if (!ok) throw new Error(reason);
  }

  function imageInfo(width, height) {
    check(width > 0 && height > 0 && width <= limits.edge && height <= limits.edge &&
      width * height <= limits.pixels, '纹理尺寸或像素数超限');
    return { width, height };
  }
  function soundInfo(duration, channels, sampleRate) {
    check(channels === 1 || channels === 2, '只支持单声道或双声道');
    check(sampleRate >= 8000 && sampleRate <= 96000, '采样率须为 8000 至 96000 Hz');
    check(duration > 0 && duration <= limits.seconds, '音频时长须大于零且不超过 29 秒');
    return { duration, channels, sampleRate };
  }

  // PNG 与 Ogg 的 CRC 位序相反。校验完整数据块，避免截断或篡改的长度字段进入解码器。
  function crcTable(reflected) {
    const table = new Uint32Array(256);
    for (let index = 0; index < table.length; index++) {
      let value = reflected ? index : index << 24;
      for (let bit = 0; bit < 8; bit++) {
        if (reflected) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
        else value = (value << 1) ^ (value >>> 31 ? 0x04c11db7 : 0);
      }
      table[index] = value;
    }
    return table;
  }

  const pngCRC = crcTable(true);
  const oggCRC = crcTable(false);

  // PNG 规范定义的 Adam7 七趟扫描。起点和步长均以像素为单位。
  const adam7 = [
    { x: 0, y: 0, dx: 8, dy: 8 },
    { x: 4, y: 0, dx: 8, dy: 8 },
    { x: 0, y: 4, dx: 4, dy: 8 },
    { x: 2, y: 0, dx: 4, dy: 4 },
    { x: 0, y: 2, dx: 2, dy: 4 },
    { x: 1, y: 0, dx: 2, dy: 2 },
    { x: 0, y: 1, dx: 1, dy: 2 },
  ];

  // Node 没有浏览器位图解码器。按真实位深和 Adam7 扫描顺序计算上界，只允许恰好的像素行。
  function checkPngData(data, info, bits, interlaced) {
    check(data.length >= 8 && (data[0] & 15) === 8 && (data[0] >> 4) <= 7 && !(data[1] & 32) &&
      (data[0] * 256 + data[1]) % 31 === 0, 'PNG 压缩流头无效');
    if (typeof module !== 'object' || !module.exports || typeof require !== 'function') return;
    const passes = interlaced ? adam7 : [{ x: 0, y: 0, dx: 1, dy: 1 }];
    const rows = [];
    let expected = 0;
    for (const { x, y, dx, dy } of passes) {
      const width = Math.ceil((info.width - x) / dx);
      const height = Math.ceil((info.height - y) / dy);
      if (width <= 0 || height <= 0) continue;
      const stride = 1 + Math.ceil(width * bits / 8);
      rows.push({ stride, height });
      expected += stride * height;
    }
    let decoded;
    try { decoded = require('node:zlib').inflateSync(data, { maxOutputLength: expected, info: true }); }
    catch { throw new Error('PNG 像素流损坏或解压后超出尺寸'); }
    check(decoded.engine.bytesWritten === data.length && decoded.buffer.length === expected, 'PNG 像素流长度不符');
    let offset = 0;
    for (const { stride, height } of rows) {
      for (let line = 0; line < height; line++) {
        check(decoded.buffer[offset] <= 4, 'PNG 像素行滤波器无效');
        offset += stride;
      }
    }
  }

  function png({ bytes, u32, text }) {
    check(text(0, 8) === '\x89PNG\r\n\x1a\n', 'PNG 文件签名无效');
    const packed = new Uint8Array(bytes.length);
    let p = 8, info, bits, indexed, palette = false, compressed = 0;
    while (p + 12 <= bytes.length) {
      const n = u32(p, false), id = text(p + 4), end = p + 8 + n;
      check(end + 4 <= bytes.length, 'PNG 数据块截断');
      let crc = -1;
      for (let i = p + 4; i < end; i++) crc = (crc >>> 8) ^ pngCRC[(crc ^ bytes[i]) & 255];
      check((~crc >>> 0) === u32(end, false), 'PNG 数据块校验失败');
      if (!info) {
        check(id === 'IHDR' && n === 13, 'PNG 缺少图像头');
        info = imageInfo(u32(p + 8, false), u32(p + 12, false));
        const bitDepth = bytes[p + 16];
        const colorType = bytes[p + 17];
        const depths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
        const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
        check(depths[colorType]?.includes(bitDepth) && !bytes[p + 18] && !bytes[p + 19] &&
          bytes[p + 20] <= 1, 'PNG 位深、颜色或压缩方式无效');
        bits = bitDepth * channels[colorType];
        indexed = colorType === 3;
      } else if (id === 'PLTE') {
        check(!palette && !compressed && n > 0 && n <= 768 && n % 3 === 0, 'PNG 调色板无效');
        palette = true;
      } else if (id === 'IDAT') {
        check(!indexed || palette, 'PNG 索引图缺少调色板');
        packed.set(bytes.subarray(p + 8, end), compressed);
        compressed += n;
      } else if (id === 'IEND') {
        check(compressed > 0 && !n && end + 4 === bytes.length, 'PNG 缺少像素或尾部有多余数据');
        checkPngData(packed.subarray(0, compressed), info, bits, bytes[28]);
        return info;
      } else check(id !== 'IHDR' && !['acTL', 'fcTL', 'fdAT'].includes(id), 'PNG 必须是单张横向帧表');
      p = end + 4;
    }
    throw new Error('PNG 缺少结束块');
  }

  // WAV 与 WebP 共用 RIFF 容器。每块按偶数字节对齐，文件末尾不得追加第二份内容。
  function riff({ bytes, u32, text }, type, visit) {
    check(text(0) === 'RIFF' && text(8) === type && u32(4) === bytes.length - 8, type + ' 文件头或长度无效');
    for (let p = 12; p < bytes.length;) {
      check(p + 8 <= bytes.length, type + ' 块头截断');
      const n = u32(p + 4), end = p + 8 + n + (n & 1);
      check(end <= bytes.length, type + ' 数据块截断');
      visit(text(p), p + 8, n);
      p = end;
    }
  }
  function webp(reader) {
    const { bytes, u16, u32, text } = reader;
    const u24 = p => u16(p) + (bytes[p + 2] << 16);
    let canvas, image;
    riff(reader, 'WEBP', (id, p, n) => {
      check(id !== 'ANIM' && id !== 'ANMF', 'WebP 必须是单张横向帧表');
      if (id === 'VP8X') {
        check(!canvas && !image && n === 10 && !(bytes[p] & 2), 'WebP 扩展头或动画标志无效');
        canvas = imageInfo(u24(p + 4) + 1, u24(p + 7) + 1);
      } else if (id === 'VP8L') {
        check(!image && n >= 8 && bytes[p] === 0x2f && !(bytes[p + 4] & 0xe0) &&
          bytes.subarray(p + 5, p + n).some(Boolean), 'WebP 无损帧无效');
        const size = u32(p + 1);
        image = imageInfo((size & 16383) + 1, ((size >>> 14) & 16383) + 1);
      } else if (id === 'VP8 ') {
        check(!image && n > 10 && !(bytes[p] & 1) && (u24(p) >> 5) < n - 10 && text(p + 3, 3) === '\x9d\x01\x2a', 'WebP 有损帧无效');
        image = imageInfo(u16(p + 6) & 16383, u16(p + 8) & 16383);
      }
    });
    check(image && (!canvas || (canvas.width === image.width && canvas.height === image.height)), 'WebP 缺少图像或画布尺寸不符');
    return image;
  }

  function wav(reader) {
    const { u16, u32 } = reader;
    let channels, rate, align, data;
    riff(reader, 'WAVE', (id, p, n) => {
      if (id === 'fmt ') {
        check(!align && n >= 16, 'WAV 格式块无效');
        const codec = u16(p), bits = u16(p + 14);
        channels = u16(p + 2);
        rate = u32(p + 4);
        align = u16(p + 12);
        check((codec === 1 && [8, 16, 24, 32].includes(bits)) || (codec === 3 && bits === 32), 'WAV 须为 PCM 或 32 位浮点');
        check(align === channels * bits / 8 && u32(p + 8) === align * rate, 'WAV 采样宽度与字节率不符');
      } else if (id === 'data') {
        check(align && data === undefined && n % align === 0, 'WAV 数据块缺少格式、重复或未对齐');
        data = n;
      }
    });
    return soundInfo(data / align / rate, channels, rate);
  }

  // 逐页核对逻辑流和最大采样位置，不允许拼接多个音轨来隐藏实际时长。
  function ogg({ bytes, text, u16, u32 }) {
    let serial, channels, rate, skip = 0, samples = 0, page = 0, ended = false;
    for (let p = 0; p < bytes.length; page++) {
      check(!ended && p + 27 <= bytes.length && text(p) === 'OggS' && bytes[p + 4] === 0, 'Ogg 页头无效');
      const flags = bytes[p + 5], body = p + 27 + bytes[p + 26];
      check(body <= bytes.length && u32(p + 18) === page, 'Ogg 分段或页序无效');
      let end = body;
      for (let i = p + 27; i < body; i++) end += bytes[i];
      check(end <= bytes.length, 'Ogg 数据页截断');
      let crc = 0;
      for (let i = p; i < end; i++) {
        const b = i >= p + 22 && i < p + 26 ? 0 : bytes[i];
        crc = (crc << 8) ^ oggCRC[(crc >>> 24) ^ b];
      }
      check((crc >>> 0) === u32(p + 22), 'Ogg 数据页校验失败');
      if (!page) {
        check(flags === 2, 'Ogg 缺少首帧');
        serial = u32(p + 14);
        if (end - body >= 30 && text(body, 7) === '\x01vorbis' && u32(body + 7) === 0) {
          channels = bytes[body + 11];
          rate = u32(body + 12);
        } else if (end - body >= 19 && text(body, 8) === 'OpusHead') {
          channels = bytes[body + 9];
          skip = u16(body + 10);
          rate = 48000;
        } else throw new Error('Ogg 须为 Vorbis 或 Opus');
      } else check(!(flags & 2) && u32(p + 14) === serial, 'Ogg 不支持多个逻辑流');
      const lo = u32(p + 6), hi = u32(p + 10);
      ended = !!(flags & 4);
      if (hi !== 0xffffffff || lo !== 0xffffffff || ended) {
        check(!hi && lo >= samples, 'Ogg 采样位置无效');
        samples = lo;
      }
      p = end;
    }
    check(ended, 'Ogg 缺少末页');
    return soundInfo((samples - skip) / rate, channels, rate);
  }

  // MP3 逐帧累加时长，包含变码率素材。忽略 ID3 的声明时长，严格限制标签和帧边界。
  // MPEG 帧头的四位码率索引、两位采样率索引和版本号都按标准编码直接查表。
  const mpeg1Bitrates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  const mpeg2Bitrates = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  const samplingRates = [44100, 48000, 32000];
  const rateDivisor = { 0: 4, 2: 2, 3: 1 };

  function mp3({ bytes, text }) {
    let p = 0, samples = 0, rate, channels;
    if (text(0, 3) === 'ID3') {
      check(bytes.length >= 10 && [2, 3, 4].includes(bytes[3]), 'MP3 标签无效');
      for (let i = 6; i < 10; i++) {
        check(bytes[i] < 128, 'MP3 标签长度无效');
        p = p * 128 + bytes[i];
      }
      p += 10 + (bytes[3] === 4 && (bytes[5] & 16) ? 10 : 0);
    }
    while (p < bytes.length) {
      if (p + 128 === bytes.length && text(p, 3) === 'TAG') break;
      const header = bytes[p + 1];
      const format = bytes[p + 2];
      const version = (header >> 3) & 3;
      check(p + 4 <= bytes.length && bytes[p] === 255 && (header & 230) === 226 && version !== 1, 'MP3 帧头无效');
      const bitrates = version === 3 ? mpeg1Bitrates : mpeg2Bitrates;
      const kbps = bitrates[format >> 4];
      const hz = samplingRates[(format >> 2) & 3] / rateDivisor[version];
      const count = bytes[p + 3] >> 6 === 3 ? 1 : 2;
      check(kbps && hz && (!rate || rate === hz && channels === count), 'MP3 码率、采样率或声道无效');
      rate = hz;
      channels = count;
      const frameSamples = version === 3 ? 1152 : 576;
      samples += frameSamples;
      p += Math.floor(frameSamples * 125 * kbps / rate) + ((format >> 1) & 1);
      check(p <= bytes.length, 'MP3 末帧截断');
    }
    return soundInfo(samples / rate, channels, rate);
  }

  const formats = { png, webp, wav, ogg, mp3 };
  function inspect(file, bytes) {
    check(typeof file === 'string' && /^(?:textures|sounds)\/(?!(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\.)[a-z][a-z0-9_-]{0,47}\.(?:png|webp|wav|ogg|mp3)$/.test(file) &&
      file.startsWith('textures/') === /\.(?:png|webp)$/.test(file), '媒体路径必须是包内的单层资源路径');
    check(ArrayBuffer.isView(bytes) && Object.prototype.toString.call(bytes) === '[object Uint8Array]' &&
      Object.prototype.toString.call(bytes.buffer) === '[object ArrayBuffer]' && bytes.byteLength > 0 &&
      bytes.byteLength <= limits.fileBytes, '媒体须为不超过 8 MiB 的非空独立字节序列');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return formats[file.split('.').pop()]({ bytes, u16: p => view.getUint16(p, true),
      u32: (p, le = true) => view.getUint32(p, le), text: (p, n = 4) => String.fromCharCode(...bytes.subarray(p, p + n)) });
  }
  // 同一输出的多包子弹可能在同一采样点命中。先求和再软限幅，保留小信号的原幅度，
  // 超过拐点后平滑压到 0.9 内。缩放输入是为了让 WaveShaper 的 [-1,1] 覆盖多路之和。
  const outputs = new WeakMap();
  function acquireOutput(context, destination) {
    let output = outputs.get(destination);
    if (!output) {
      const input = context.createGain();
      const limiter = context.createWaveShaper();
      const curve = new Float32Array(8193);
      const midpoint = (curve.length - 1) / 2;
      const range = 4;
      const knee = 0.55;
      const headroom = 0.9 - knee;
      for (let index = 0; index < curve.length; index++) {
        const value = (index - midpoint) * range / midpoint;
        const excess = Math.abs(value) - knee;
        curve[index] = excess <= 0 ? value : Math.sign(value) * (knee + headroom * Math.tanh(excess / headroom));
      }
      input.gain.value = 1 / range;
      limiter.curve = curve;
      input.connect(limiter);
      limiter.connect(destination);
      output = { input, limiter, users: 0 };
      outputs.set(destination, output);
    }
    output.users++;
    return {
      input: output.input,
      release() {
        output.users--;
        if (output.users > 0) return;
        output.input.disconnect();
        output.limiter.disconnect();
        outputs.delete(destination);
      },
    };
  }

  // 整个浏览器页共用发声上限。每个包分别保管自身句柄，卸载不会停止其他包的声音。
  let playing = 0;
  async function load(files, mod, { audioContext, destination } = {}) {
    const images = new Map();
    const sounds = new Map();
    const voices = new Set();
    let context = audioContext;
    // 仅共享候选混音器的名额与输出。显式提供的其它隔离目标仍沿用原行为。
    const lab = root.SA?.AudioLab, mix = lab?.mixerFor?.(destination);
    const routes = mix && lab.examples.get(files);
    const ports = new Map();
    let disposed = false;
    let total = 0;
    let pixels = 0;
    let seconds = 0;
    let file;
    function dispose() {
      if (disposed) return;
      disposed = true;
      for (const voice of voices) voice.stop();
      for (const port of ports.values()) port.release();
      for (const { image } of images.values()) image.close?.();
      images.clear();
      sounds.clear();
      if (context && !audioContext) return context.close();
    }

    // 正式挂载已经校验过声明。解码前再验当前字节，避免调用者换包后把新文件错配给旧声明。
    function read(entry) {
      const raw = Object.getOwnPropertyDescriptor(files, entry.file)?.value;
      const info = inspect(entry.file, raw);
      total += raw.byteLength;
      check(total <= limits.mediaBytes, '媒体总量超过 64 MiB');
      for (const key of Object.keys(info)) check(entry[key] === info[key], '文件与已校验的媒体信息不符');
      return raw;
    }
    function reserve(width, height) {
      pixels += width * height;
      check(pixels <= limits.packPixels, '单包总像素超限');
    }

    try {
      for (const entry of mod.textures || []) {
        file = entry.file;
        if (entry.rows) {
          // 轻量像素图沿用材质调色板。没有涂装引用的像素数据留给原有图层按需处理。
          const paint = mod.paints?.find(item => item.texture === entry.id);
          const colors = mod.materials?.find(item => item.id === paint?.material)?.colors;
          if (!colors) continue;
          const width = entry.rows[0].length, height = entry.rows.length;
          reserve(width, height);
          const image = root.document.createElement('canvas');
          image.width = width;
          image.height = height;
          const ctx = image.getContext('2d');
          entry.rows.forEach((line, y) => {
            for (let x = 0; x < width; x++) if (line[x] !== '.') {
              ctx.fillStyle = colors[parseInt(line[x], 16)];
              ctx.fillRect(x, y, 1, 1);
            }
          });
          images.set(entry.id, { image, width, height, frames: 1 });
          continue;
        }
        const raw = read(entry), frames = entry.frames || 1;
        reserve(entry.width, entry.height);
        check(Number.isInteger(frames) && frames > 0 && frames <= 256 && !(entry.width % frames), '横向帧表宽度不可均分');
        check(typeof root.createImageBitmap === 'function', '浏览器不支持位图解码');
        const type = file.endsWith('.png') ? 'image/png' : 'image/webp';
        const image = await root.createImageBitmap(new root.Blob([raw], { type }));
        images.set(entry.id, { image, width: entry.width / frames, height: entry.height, frames });
        check(image.width === entry.width && image.height === entry.height, '位图解码尺寸与文件头不符');
      }
      // 逐件解码并复核实际 PCM 长度。只移交独立副本，decodeAudioData 不会分离调用方缓冲区。
      for (const entry of mod.sounds || []) {
        file = entry.file;
        const raw = read(entry);
        if (!context) {
          const Audio = root.AudioContext || root.webkitAudioContext;
          check(Audio, '浏览器不支持 WebAudio');
          context = new Audio();
        }
        check(seconds + entry.duration * entry.channels <= limits.channelSeconds, '音频总时长超限');
        const buffer = await context.decodeAudioData(new Uint8Array(raw).buffer);
        soundInfo(buffer.duration, buffer.numberOfChannels, buffer.sampleRate);
        // 浏览器会重采样并剔除压缩音轨首尾填充，允许亚秒级的编码延迟。
        check(buffer.numberOfChannels === entry.channels && Math.abs(buffer.duration - entry.duration) < 0.15,
          '音频解码声道或时长与文件头不符');
        seconds += buffer.duration * buffer.numberOfChannels;
        check(seconds <= limits.channelSeconds, '解码音频总时长超限');
        // 仅宿主真实示例的副本可分轨。所有媒体仍经过原有的隔离与过载防护。
        const bus = routes?.get(entry.id)?.bus || 'feedback';
        if (!ports.has(bus)) ports.set(bus, acquireOutput(context, mix?.input(bus) || destination || context.destination));
        sounds.set(entry.id, { buffer, bus, volume: entry.volume ?? 1, loop: entry.loop ?? false });
      }
    } catch (cause) {
      await dispose();
      const error = new Error(file + '：' + cause.message, { cause });
      error.diagnostic = { mod: mod.id, file, path: '$', expected: '可解码的包内媒体', reason: cause.message };
      throw error;
    }

    // 坐标为目标中心点，角度为顺时针弧度，横向帧号从零开始。帧号由战斗时间给出，不另开时钟。
    function draw(ctx, id, x, y, { frame = 0, width, height, angle = 0 } = {}) {
      const item = images.get(id);
      if (!item) return false;
      const index = Math.floor(frame) % item.frames;
      width ??= item.width;
      height ??= item.height;
      ctx.save();
      try {
        ctx.translate(x, y);
        if (angle) ctx.rotate(angle);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(item.image, (index < 0 ? index + item.frames : index) * item.width,
          0, item.width, item.height, -width / 2, -height / 2, width, height);
      } finally { ctx.restore(); }
      return true;
    }

    // 只播放预解码缓冲。自然结束、手工停止及整包卸载共用回收逻辑。
    function play(id, { volume = 1, loop, rate = 1 } = {}) {
      const item = sounds.get(id);
      if (!item || playing >= limits.voices || context.state === 'closed' ||
          !Number.isFinite(volume) || volume <= 0 || !Number.isFinite(rate) || rate <= 0) return null;
      if (mix && (root.SA.Audio.settings().mute || root.document.hidden)) return null;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = item.buffer;
      source.loop = loop ?? item.loop;
      source.playbackRate.value = Math.max(0.125, Math.min(8, rate));
      gain.gain.value = item.volume * Math.min(1, volume);
      source.connect(gain);
      gain.connect(ports.get(item.bus).input);
      const voice = {
        stop() {
          if (!voices.has(voice)) return;
          try {
            source.stop();
          } finally {
            release();
          }
        },
      };
      const free = mix?.reserve(item.bus, routes?.get(id)?.key || mod.id + '/' + id, 1, context.currentTime, voice.stop);
      if (mix && !free) { source.disconnect(); gain.disconnect(); return null; }
      function release() {
        if (!voices.delete(voice)) return;
        free?.();
        playing--;
        source.onended = null;
        source.disconnect();
        gain.disconnect();
      }
      source.onended = release;
      voices.add(voice);
      playing++;
      try {
        source.start();
        if (mix) source.stop(context.currentTime + 29);
        if (mix && item.bus === 'focus') mix.trigger('focus');
      } catch (error) {
        release();
        throw error;
      }
      return voice;
    }

    const media = Object.freeze({ draw, play, dispose });
    if (routes) lab.examples.set(media, routes);
    return media;
  }

  const api = Object.freeze({ inspect, load, limits });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.SA = root.SA || {};
    root.SA.ModMedia = api;
  }
})(globalThis);
