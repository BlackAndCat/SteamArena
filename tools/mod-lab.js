// 只读的作者试验场。画面和战斗使用正式模块，声音在手势后才连接。诊断仅进开发工具。
(() => {
  'use strict';
  const canvas = document.querySelector('canvas');
  const limits = SA.Mods.limits;
  const decode = bytes => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  let audioContext, labReady;
  // 只在用户解锁声音后接入开发候选。脚本位置固定，不接受包内或查询参数提供的路径。
  async function prepareLab(context) {
    if (SA.RELEASE || window.SA_STEAM || search.get('audioLab') !== '1' || context !== audioContext ||
        !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) return;
    if (!labReady) labReady = (async () => {
      for (const name of ['audio-mix', 'audio-actions', 'audio-lab', 'audio']) {
        if (name === 'audio') SA.earlyAudioContext = context;
        const script = document.createElement('script');
        script.src = '../js/' + name + '.js';
        await new Promise((resolve, reject) => {
          script.onload = resolve; script.onerror = reject; document.head.append(script);
        });
      }
      return SA.AudioLab.workshop();
    })();
    return labReady;
  }
  let active;
  let frameId;
  let generation = 0;
  let pendingDrop;

  // 随本仓库发布的静态清单。查询参数只挑一个已有键，未注册的 id 回到 ironworks。
  // 清单内的文件名、拖入目录和输入值均不参与拼接网络请求。
  const examples = new Map([
    ['aurora', [
      'sounds/fracture.wav', 'sounds/launch.wav', 'sounds/ram.wav',
      'sounds/slag.wav', 'textures/bellows.png', 'textures/bloom.png',
      'textures/bridge.png', 'textures/canopy.png', 'textures/cask.png',
      'textures/coal.png', 'textures/coil.png', 'textures/dynamo.png',
      'textures/flux.png', 'textures/keel.png', 'textures/kiln.png',
      'textures/rime.png', 'textures/ring.png', 'textures/shield.png',
      'textures/sump.png',
    ]],
    ['brassworks', [
      'textures/bands.json',
    ]],
    ['ironworks', [
      'sounds/fire.wav', 'sounds/flight.ogg', 'sounds/impact.mp3',
      'textures/metal.webp', 'textures/shot.png',
    ]],
    ['rivetstorm', [
      'sounds/breach.wav', 'sounds/chip.wav', 'sounds/eject.wav',
      'sounds/lance.wav', 'sounds/thunder.wav', 'textures/blowback.png',
      'textures/bolt.png', 'textures/breech.png', 'textures/charges.png',
      'textures/flash.png', 'textures/hound_boiler.png', 'textures/hound_cabin.png',
      'textures/hound_collar.png', 'textures/hound_water.png', 'textures/needles.png',
      'textures/ox_boiler.png', 'textures/ox_cabin.png', 'textures/ox_collar.png',
      'textures/ox_water.png', 'textures/rail.png', 'textures/sabot.png',
      'textures/scars.png', 'textures/shard.png', 'textures/shellfire.png',
      'textures/sparks.png',
    ]],
    ['swarm', [
      'sounds/casing.wav', 'sounds/piston.wav', 'sounds/ratchet.wav',
      'textures/arc.png', 'textures/bloom.png', 'textures/comb.png',
      'textures/dart.png', 'textures/seed.png', 'textures/spinner.png',
      'textures/sting.png', 'textures/veil.png',
    ]],
  ]);
  // 关卡与车名只在已加载的数据表内精确匹配，无权决定资源路径。
  const search = new URLSearchParams(location.search);
  let official;
  const manual = search.get('play') === '1';
  async function example() {
    const [pack, assets] = Array.from(examples).find(([id]) => id === search.get('pack')) ||
      ['ironworks', examples.get('ironworks')];
    const files = Object.create(null);
    let manifest;
    await Promise.all(['mod.json', ...assets].map(async file => {
      const response = await fetch('../modding/examples/' + pack + '/' + file, { redirect: 'error' });
      if (!response.ok) throw new Error('示例文件读取失败 ' + file);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (file === 'mod.json') manifest = decode(bytes);
      else files[file] = file.endsWith('.json') ? decode(bytes) : bytes;
    }));
    official = { manifest, files };
    return official;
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
    if (active && SA.AudioLab) SA.Audio.stopEffects();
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
            playback.step(driver?.sample());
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
    const target = await prepareLab(context);
    if (ticket !== generation) return [];
    // 身份来自闭包内静态示例，不按包名授权。外部包不能选择任何宿主素材。
    const input = target && source === official ? await SA.AudioLab.example(source) : source;
    if (ticket !== generation) return [];
    const session = await SA.ModRuntime.prepare([input], target || { audioContext: context });
    let playback;
    try {
      if (ticket !== generation) return [];
      if (!session.ok) return session.diagnostics;
      const [pack] = session.packs;
      // 从链接进入可直接试另一张图或换边。拖进自己的包时总是从第一关和第一辆开始。
      function select(rows, name) {
        if (source === official) {
          const id = search.get(name);
          if (rows.some(row => row.id === id)) return id;
        }
        return rows[0]?.id;
      }
      const stageId = select(pack.stages, 'stage');
      const playerId = select(pack.blueprints, 'player');
      if (!stageId || !playerId) {
        return [{ mod: pack.id, file: 'mod.json', path: stageId ? '$.blueprints' : '$.stages',
          expected: '可预览的首关和主车', reason: '包中没有完整对局' }];
      }
      playback = session.preview({ packId: pack.id, stageId, playerId, manual });
      if (!playback) return session.diagnostics;
      playback.attach(canvas);
      playback.draw();
      if (playback.failed) {
        active?.playback.draw();
        return session.diagnostics;
      }
      stop();
      active = { source, session, playback, running: playNow };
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

  // 手操只读取本次手势。方向与扳机持续采样，点射、换组与掉头仅交给一个固定步。
  function bindDriver() {
    const held = new Set();
    const actions = new Map([
      ['KeyE', 'turn'], ['KeyR', 'next'], ['KeyF', 'auto'], ['KeyG', 'all'], ['KeyX', 'hold'],
    ]);
    const bindings = new Set(['KeyA', 'KeyD', 'KeyS', 'KeyW', 'ArrowLeft', 'ArrowRight', 'ArrowDown',
      'ArrowUp', 'Space', 'Enter', ...actions.keys()]);
    let steering;
    let pointer;
    let aim;
    let pulses = { actions: [] };
    let starting = false;

    function reset() {
      held.clear();
      steering = null;
      pointer = null;
      aim = null;
      pulses = { actions: [], cancel: true };
    }

    function sample() {
      // 重播和换包需要异步解码。旧对局在此期间只收到取消信号，不能先取走新对局的第一枪。
      if (starting || pendingDrop) return { cancel: true };
      const dx = steering ? steering.x - steering.start : 0;
      const input = {
        ...pulses,
        left: dx < -20 || held.has('KeyA') || held.has('ArrowLeft'),
        right: dx > 20 || held.has('KeyD') || held.has('ArrowRight'),
        crouch: held.has('KeyS') || held.has('ArrowDown'),
        jump: held.has('KeyW') || held.has('ArrowUp'),
        fire: pointer != null || held.has('Space'),
        x: aim?.x,
        y: aim?.y,
      };
      pulses = { actions: [] };
      return input;
    }

    // 首次手势解锁声音。按住第一枪等待解码时保留输入，后续点射不会重新开局。
    async function start(replay = false) {
      if (starting || pendingDrop || (!replay && active?.running && !active.playback.done)) return;
      starting = true;
      const source = active?.source || initial;
      try {
        await show(unlock().then(() => source), true);
      } finally {
        starting = false;
      }
    }

    function keyboard(event) {
      if (!bindings.has(event.code)) return;
      if (event.type === 'keyup') {
        if (held.delete(event.code) && event.code === 'Space' && pointer == null) pulses.tap = true;
        return;
      }
      if (event.repeat || !SA.Input.canStart(event)) return;
      event.preventDefault();
      if (event.code === 'Enter') reset();
      if (event.code === 'Space') pulses.cancel = false;
      held.add(event.code);
      if (actions.has(event.code)) pulses.actions.push(actions.get(event.code));
      start(event.code === 'Enter');
    }

    function point(event) {
      const box = canvas.getBoundingClientRect();
      return {
        x: (event.clientX - box.left) * canvas.width / box.width,
        y: (event.clientY - box.top) * canvas.height / box.height,
      };
    }

    // 触屏左下拖动行驶，左上轻触掉头，其余区域瞄准并按住射击。不同手指单独捕获。
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      const position = point(event);
      if (event.pointerType === 'touch' && position.x < canvas.width * 0.28) {
        if (position.y < canvas.height * 0.4) pulses.actions.push('turn');
        else if (!steering) steering = { pointer: event.pointerId, x: position.x, start: position.x };
      } else if (pointer == null) {
        pulses.cancel = false;
        pointer = event.pointerId;
        aim = position;
      }
      canvas.setPointerCapture(event.pointerId);
      start();
    });
    canvas.addEventListener('pointermove', event => {
      if (steering?.pointer === event.pointerId) steering.x = point(event).x;
      else if (event.pointerId === pointer || (pointer == null && event.pointerType === 'mouse')) aim = point(event);
    });
    function release(event) {
      if (event.pointerId === steering?.pointer) steering = null;
      if (event.pointerId !== pointer) return;
      pointer = null;
      if (held.has('Space')) return;
      if (event.type === 'pointerup') pulses.tap = true;
      else pulses.cancel = true;
    }
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('lostpointercapture', release);
    window.addEventListener('keydown', keyboard);
    window.addEventListener('keyup', keyboard);
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return { sample, reset };
  }

  const initial = example();
  const driver = manual ? bindDriver() : null;
  const ready = show(initial, false);
  if (!manual) canvas.addEventListener('click', () => {
    if (pendingDrop) return;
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
    driver?.reset();
    const selected = Promise.all([handle.then(readDirectory), unlock()]).then(([source]) => source);
    // 大目录解码期间的点击不能重播旧示例并抢走最新选择。第二次拖入仍然优先。
    pendingDrop = selected;
    show(selected, true).finally(() => {
      if (pendingDrop === selected) pendingDrop = null;
    });
  });
  window.addEventListener('pagehide', () => {
    generation++;
    pendingDrop = null;
    driver?.reset();
    stop();
    audioContext?.close();
    audioContext = null;
  });

  // 供同页开发工具按固定步取证。对外作者只需要数据包，无需也不能向脚本传入回调。
  window.ModLab = Object.freeze({ ready, load, readDirectory, get current() { return active?.playback; } });
})();
