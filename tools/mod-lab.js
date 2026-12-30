// 只读的作者试验场。画面和战斗使用正式模块，声音在手势后才连接。诊断仅进开发工具。
(() => {
  'use strict';
  const canvas = document.querySelector('canvas');
  const limits = SA.Mods.limits;
  const decode = bytes => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  let audioContext;
  let active;
  let frameId;
  let generation = 0;

  // 唯一可联网读取的包是随项目发布的固定示例。拖入包的任何字符串都不能参与 URL 拼接。
  async function example() {
    const files = Object.create(null);
    let manifest;
    const paths = ['mod.json', 'textures/shot.png', 'textures/metal.webp',
      'sounds/fire.wav', 'sounds/flight.ogg', 'sounds/impact.mp3'];
    await Promise.all(paths.map(async file => {
      const response = await fetch('../modding/examples/ironworks/' + file, { redirect: 'error' });
      if (!response.ok) throw new Error('示例文件读取失败 ' + file);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (file === 'mod.json') manifest = decode(bytes);
      else files[file] = bytes;
    }));
    return { manifest, files };
  }

  // 浏览器只交付用户主动拖入的目录能力。仅枚举两层，检查子句柄确属所选目录，
  // 不接收绝对路径，不向主进程请求读盘，不把名称交给 HTML 或动态脚本。
  async function readDirectory(root) {
    const files = Object.create(null);
    let manifest;
    let remaining = limits.mediaBytes;
    let declaration;
    function reject(file, expected, reason) {
      const error = new Error(reason);
      error.diagnostic = SA.Mods.locate(declaration, { file, path: '$', expected, reason });
      throw error;
    }
    if (root?.kind !== 'directory') reject('.', '单个 MOD 目录', '请提供完整目录');
    async function read(handle, name, maximum) {
      const location = await root.resolve(handle);
      if (!location || location.join('/') !== name || handle.kind !== 'file') {
        reject(name, '当前包内的普通文件', '文件越界或不是文件');
      }
      const file = await handle.getFile();
      if (file.size > maximum) reject(name, maximum + ' 字节以内', '文件超出预算');
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length !== file.size) reject(name, '稳定的文件大小', '读取期间内容已变化');
      if (!name.endsWith('.json')) return bytes;
      try { return decode(bytes); }
      catch { reject(name, 'UTF-8 JSON', '文本编码无效'); }
    }
    try {
      manifest = await read(await root.getFileHandle('mod.json'), 'mod.json', limits.manifestBytes);
    } catch (error) {
      if (error.diagnostic) throw error;
      reject('mod.json', '可读取的 MOD 清单', '找不到清单');
    }
    try {
      declaration = JSON.parse(manifest);
    } catch { /* 精确的语法位置统一由公开校验器给出。 */ }
    for await (const [folder, directory] of root.entries()) {
      if (folder === 'mod.json') continue;
      if (directory.kind !== 'directory' || !['textures', 'sounds'].includes(folder)) {
        reject(folder, 'textures/ 或 sounds/', '额外文件或目录');
      }
      const location = await root.resolve(directory);
      if (location?.length !== 1 || location[0] !== folder) {
        reject(folder, '本包内的素材目录', '目录句柄越界');
      }
      const valid = folder === 'textures' ? SA.Mods.texturePath : SA.Mods.soundPath;
      const binaryLimit = folder === 'textures' ? limits.imageBytes : limits.soundBytes;
      let entries = 0;
      for await (const [name, handle] of directory.entries()) {
        const file = folder + '/' + name;
        if (!valid(file) || ++entries > limits[folder]) reject(file, '单层包内资源', '文件名或文件数不符');
        const max = name.endsWith('.json') ? limits.textureBytes : binaryLimit;
        const value = await read(handle, file, Math.min(remaining, max));
        remaining -= typeof value === 'string' ? new TextEncoder().encode(value).length : value.byteLength;
        files[file] = value;
      }
    }
    return { manifest, files };
  }

  function stop() {
    if (frameId != null) cancelAnimationFrame(frameId);
    frameId = null;
    active?.playback.dispose();
    active?.session.dispose();
    active = null;
  }

  // 只暂停显示时钟，顿帧不改变固定步长。切回后台时丢弃漫长的真实时间间隔。
  function play() {
    const { playback } = active;
    let previous = performance.now();
    let accumulated = 0;
    let holdUntil = 0;
    function draw(now) {
      if (active?.playback !== playback) return;
      try {
        if (now >= holdUntil) {
          accumulated += Math.min(0.1, Math.max(0, now - Math.max(previous, holdUntil)) / 1000);
          while (!playback.done && accumulated >= playback.dt) {
            playback.step();
            accumulated -= playback.dt;
            if (playback.hitStop) {
              holdUntil = now + playback.hitStop * 1000;
              accumulated = 0;
              break;
            }
          }
          playback.draw();
        }
        if (playback.failed) {
          console.warn(active.session.diagnostics);
          stop();
          // 运行期失败只回到静止的官方示例，不自动再开战，也不反复重试失败的订阅。
          show(initial, false);
          return;
        }
        previous = now;
        if (!playback.done) frameId = requestAnimationFrame(draw);
        else playback.dispose();
      } catch (error) {
        console.warn(error);
        stop();
      }
    }
    frameId = requestAnimationFrame(draw);
  }

  // 候选包先完整解码并挂载成功，再替换当前预览。坏包或上一次迟到的异步结果不影响好包。
  async function load(pending, { playNow = false, audio } = {}) {
    // 先给手势编号，再等待目录和音频。后选的小包先读完时，不会被前一个慢请求覆盖。
    const ticket = ++generation;
    const source = await pending;
    if (ticket !== generation) return [];
    const context = audio || audioContext || new OfflineAudioContext(1, 1, 48000);
    const session = await SA.ModRuntime.prepare([source], { audioContext: context });
    let playback;
    try {
      if (ticket !== generation) return [];
      if (!session.ok) return session.diagnostics;
      const [pack] = session.packs;
      const stageId = pack.stages[0]?.id;
      const playerId = pack.blueprints[0]?.id;
      if (!stageId || !playerId) {
        return [{ mod: pack.id, file: 'mod.json', path: stageId ? '$.blueprints' : '$.stages',
          expected: '可预览的首关和主车', reason: '包中没有完整对局' }];
      }
      playback = session.preview({ packId: pack.id, stageId, playerId });
      if (!playback) return session.diagnostics;
      playback.attach(canvas);
      playback.draw();
      if (playback.failed) {
        active?.playback.draw();
        return session.diagnostics;
      }
      stop();
      active = { source, session, playback };
      if (playNow) play();
      return [];
    } catch (error) {
      active?.playback.draw();
      return [{ mod: session.packs[0]?.id || '?', file: 'mod.json', path: '$.stages[0]',
        expected: '可正常绘制的首关', reason: error.message }];
    } finally {
      if (active?.session !== session) {
        playback?.dispose();
        await session.dispose();
      }
    }
  }

  function unlock() {
    if (!audioContext || audioContext.state === 'closed') audioContext = new AudioContext();
    return audioContext.resume();
  }
  async function show(source, playNow) {
    try {
      const diagnostics = await load(source, { playNow });
      if (diagnostics.length) console.warn(diagnostics);
    } catch (error) {
      console.warn(error.diagnostic || error);
    }
  }

  const initial = example();
  const ready = show(initial, false);
  canvas.addEventListener('click', () => {
    const selected = active?.source || initial;
    show(unlock().then(() => selected), true);
  });
  window.addEventListener('dragover', event => event.preventDefault());
  window.addEventListener('drop', event => {
    event.preventDefault();
    const items = event.dataTransfer.items;
    if (items.length !== 1) return;
    const handle = items[0].getAsFileSystemHandle?.();
    if (!handle) return;
    const selected = Promise.all([handle.then(readDirectory), unlock()]).then(([source]) => source);
    show(selected, true);
  });
  window.addEventListener('pagehide', () => {
    generation++;
    stop();
    audioContext?.close();
    audioContext = null;
  });

  // 供同页开发工具按固定步取证。对外作者只需要数据包，无需也不能向脚本传入回调。
  window.ModLab = Object.freeze({ ready, load, readDirectory, get current() { return active?.playback; } });
})();
