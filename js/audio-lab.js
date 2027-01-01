// 主线与唯一试听台共用七轨。保留原有设置、手势解锁和序战分镜，所有声音在同一输出合流。
(() => {
  'use strict';
  const root = new URL('../', document.currentScript.src);
  const { prepare, create, limits, spaceFor, linear } = SA.AudioMix;
  // 清单和预排片在断流时补取一次。短音由队列按需重试，超时沿用原有两分钟上限。
  async function readFile(url, type, signal, retry) {
    const limit = globalThis.AbortSignal?.timeout?.(120000);
    const cancel = signal && limit && AbortSignal.any ? AbortSignal.any([signal, limit]) : signal || limit;
    try {
      const response = await fetch(url, { redirect: 'error', signal: cancel });
      if (!response.ok) throw Error(url.pathname);
      return await response[type]();
    } catch (error) {
      if (!retry || signal?.aborted) throw error;
      return readFile(url, type, signal, false);
    }
  }
  const manifest = async name => {
    const url = new URL('tools/audio-orchestra/' + name + '.json', root);
    const data = await readFile(url, 'json', null, true);
    if (data.version !== 1) throw Error(name);
    return data;
  };
  // 只使用已查头登记的仓内短片。禁止旧参考库、原曲、网络路径和任何上级目录。
  function asset(part) {
    if (!part || !(part.duration > 0 && part.duration < 30) ||
        !/^(audio\/(?!generated\/war\/)|tools\/audio-orchestra\/(sfx|music)\/)[^\\:?#%]+\.(wav|ogg|opus)$/i.test(part.file) ||
        part.file.split('/').includes('..')) throw Error('音频片段越界');
    return new URL(part.file, root);
  }
  // 旧版 Web Audio 没有 cancelAndHoldAtTime，取消未来包络后在同一采样时刻保留当前音量。
  function hold(param, time) {
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(time);
    else {
      const current = param.value;
      param.cancelScheduledValues(time);
      param.setValueAtTime(current, time);
    }
  }

  SA.AudioLab = function (old, ensure, connect, field, library) {
    const ctx = ensure();
    const tracks = new Map(), sounds = new Map(), cache = new Map(), variants = new Map();
    const loops = new Map(), voices = new Set(), songs = new Set(), history = new Map(), last = new Map();
    let serial = 0, previous, away = false;
    const silent = () => away || document.hidden || old.settings().mute;
    let desk, pools = {}, starts = {}, overrides = {}, space = 'open', ticket = 0, page, lastFocus = -Infinity;
    const warn = error => console.warn('七轨混音', error);
    // 只有统一试听台直接传入在审样本。游戏使用同一清单的获选部分，追加变体不会混进正常轮换。
    const read = name => library ? Promise.resolve(library[name]) : manifest(name);
    const setup = Promise.all([
      Promise.resolve().then(() => prepare(ctx)).then(() => {
        desk = create(ctx, { space, field });
        connect(desk);
        apply();
      }),
      read('sfx').then(data => {
        for (const [key, spec] of Object.entries(data.sounds)) {
          if (!limits[spec.bus] || (!library && !window.ModLab && key.startsWith('mod.'))) continue;
          const variants = library ? spec.variants : spec.variants.filter(p => !p.auditionOnly);
          if (variants.length) sounds.set(key, { bus: spec.bus, variants });
        }
      }).catch(warn),
      !window.ModLab && read('music').then(data => {
        pools = data.pools;
        starts = data.startSeconds || {};
        overrides = data.overrides || {};
        for (const row of data.tracks) {
          if (!library && row.auditionOnly) continue;
          tracks.set(row.id, row);
          if (row.bus === 'stinger') sounds.set(row.id, { bus: 'stinger', variants: [{ ...row.parts[0], gainDb: row.gainDb }] });
        }
      }).catch(warn),
    ]).catch(warn);

    // 音效变体共用短片缓存。长曲每段只活到本次播放结束，不进缓存、不拼成长缓冲。
    async function decode(part, signal) {
      const data = await readFile(asset(part), 'arrayBuffer', signal, !!signal);
      signal?.throwIfAborted?.();
      const buf = await ctx.decodeAudioData(data);
      if (buf.duration >= 30 || Math.abs(buf.duration - part.duration) > .08) throw Error(part.file);
      return buf;
    }
    const queue = new Map(), first = new Set();
    let loading = 0;
    function pump() {
      while (loading < 5 && queue.size) {
        const file = first.size ? first.values().next().value : queue.keys().next().value;
        const { part, done } = queue.get(file);
        first.delete(file);
        queue.delete(file);
        loading++;
        decode(part).then(buffer => {
          cache.set(part.file, buffer);
          done(buffer);
        }).catch(error => {
          // 持续声在战斗中逐帧续报。失败后按音频时钟冷却两秒，避免重复请求挤占其他短片。
          warn(error); cache.set(part.file, { retryAt: ctx.currentTime + 2 }); done(null);
        }).finally(() => { loading--; pump(); });
      }
    }
    function get(part) {
      const item = cache.get(part.file);
      if (item?.retryAt > ctx.currentTime) return null;
      if (!item || item.retryAt) {
        cache.set(part.file, new Promise(done => queue.set(part.file, { part, done })));
        pump();
      }
      return cache.get(part.file);
    }
    async function load(names, urgent = false) {
      await setup;
      if (!desk) return [];
      const list = names || [...sounds.keys()].filter(key => !/^(war|trial|cue|mod)\./.test(key));
      const pending = list.flatMap(key => sounds.get(key)?.variants.map(get) || []);
      // 快速换签时旧场的变体可能还在排队。每键只提前首个短件，复用原请求，保持五份并发上限。
      if (urgent) for (const key of list) {
        const file = sounds.get(key)?.variants[0]?.file;
        if (queue.has(file)) first.add(file);
      }
      return Promise.all(pending);
    }
    function ready(name) {
      return !!desk && !!sounds.get(name)?.variants.some(p => cache.get(p.file)?.duration);
    }
    function apply() {
      if (!desk) return;
      const set = old.settings();
      for (const bus of Object.keys(limits)) {
        const key = bus === 'ui' ? 'ui' : bus === 'music' || bus === 'stinger' ? 'music' : 'sfx';
        desk.volume(bus).value = set.mute || document.hidden || away ? 0 : set.master * set[key];
      }
    }
    // 停止、自然结束、抢占与换页共用一种释放路径，旧回调不能误删重开的同名循环。
    function release(v) {
      if (!voices.delete(v)) return;
      v.free();
      if (loops.get(v.key) === v) loops.delete(v.key);
      v.src.onended = null;
      for (const node of v.nodes) node.disconnect();
    }
    function cut(v) {
      if (v.bus === 'stinger') desk.cancel('stinger');
      v.src.stop();
      release(v);
    }
    function stop(key) {
      const v = loops.get(key);
      if (!v) return;
      loops.delete(key);
      v.free.retire();
      v.g.gain.setTargetAtTime(0, ctx.currentTime, .008);
      v.src.stop(ctx.currentTime + .042);
    }
    function stopScore(keepEntry = false) {
      ticket++;
      for (const v of voices) if (v.bus === 'stinger' && !(keepEntry && /^cue\.(call|muster)$/.test(v.name))) cut(v);
    }
    function stopEffects(all = false) {
      ticket++;
      old.stopEffects();
      for (const v of voices) if (all || v.bus !== 'ui') cut(v);
      for (const bus of ['feedback', 'crowd', 'focus']) desk?.stopBus(bus);
      lastFocus = -Infinity;
      desk?.reset();
    }
    // 同种动作先留近场较响的声源，力度相同时以镜头中心为先。
    const importance = o => (o.priority ?? 1) + Math.min(1, o.vol ?? 1) * .25 - Math.abs((o.x ?? .5) - .5) * .05;
    function setLoop(key, o = {}) {
      const v = loops.get(key);
      if (!v) return;
      const t = ctx.currentTime;
      v.free.update(importance(o));
      if (o.vol != null) v.g.gain.setTargetAtTime(v.base * o.vol, t, .04);
      if (o.rate != null) v.src.playbackRate.setTargetAtTime(Math.max(.3, Math.min(3, o.rate)), t, .06);
      if (o.x != null && v.pan) v.pan.pan.setTargetAtTime((o.x - .5) * 1.6, t, .04);
      if (o.lp) v.lp.frequency.setTargetAtTime(o.lp, t, .06);
    }
    function play(name, o = {}, key) {
      if (!desk || ctx.state !== 'running' || silent()) return null;
      const spec = sounds.get(name);
      if (!spec) return null;
      const { bus, variants: list } = spec;
      const index = (o.v ?? variants.get(name) ?? 0) % list.length;
      const part = cache.get(list[index]?.file)?.duration ? list[index] : list.find(p => cache.get(p.file)?.duration);
      if (!part) { load([name]); return null; }
      const buf = cache.get(part.file), offset = o.offset || 0;
      if (offset >= buf.duration || !Number.isFinite(part.gainDb)) return null;
      const now = ctx.currentTime, cue = bus === 'stinger';
      const at = Math.max(now + (o.delay || 0), cue ? lastFocus + .34 : 0);
      if (cue) {
        for (const v of voices) if (v.bus === bus && v.name === name) return null;
        stopScore();
      }
      const src = ctx.createBufferSource(), g = ctx.createGain();
      const v = { name, key, src, g, bus, nodes: [src, g], base: linear(part.gainDb), at };
      const priority = importance(o);
      const source = key ?? o.source ?? Math.round((o.x ?? .5) * 2);
      v.free = desk.reserve(bus, name + '/' + source, priority, at, () => cut(v));
      if (!v.free) return null;
      voices.add(v);
      variants.set(name, (index + 1) % list.length);
      src.buffer = buf;
      src.loop = key != null;
      const speed = cue ? 1 : Math.max((buf.duration - offset) / 28, o.rate || o.pitch || 1);
      src.playbackRate.value = speed;
      // 旧 BANK.vol、预览修正和音乐固定衰减不再参与。这里只保留一次文件补偿和本次动作的动态量。
      const level = v.base * (o.vol ?? 1);
      g.gain.value = src.loop ? 0 : level;
      if (src.loop) {
        loops.set(key, v);
        g.gain.setTargetAtTime(level, at, .012);
      }
      let node = src;
      if (src.loop || o.lp) {
        v.lp = ctx.createBiquadFilter();
        v.lp.frequency.value = o.lp || ctx.sampleRate / 2;
        v.lp.Q.value = .5;
        node = node.connect(v.lp); v.nodes.push(node);
      }
      if ((src.loop || Number.isFinite(o.x)) && ctx.createStereoPanner) {
        v.pan = ctx.createStereoPanner();
        v.pan.pan.value = ((o.x ?? .5) - .5) * 1.6;
        node = node.connect(v.pan); v.nodes.push(node);
      }
      node.connect(g).connect(desk.input(bus));
      src.onended = () => {
        if (cue && ctx.currentTime + .01 < at + buf.duration - offset) desk.cancel('stinger');
        release(v);
      };
      src.start(at, offset);
      // 持续声只随动作、切场和显隐停止。试听台另按卡片的实际终点收声。
      if (o.stopIn > 0 || o.endIn > 0) {
        const end = Math.max(at, now + (o.stopIn || o.endIn));
        g.gain.setValueAtTime(level, Math.max(at, end - (o.stopIn ? .09 : .45)));
        g.gain.linearRampToValueAtTime(0, end);
        src.stop(end);
      }
      if (bus === 'focus') { lastFocus = at; desk.trigger(bus, at); }
      if (cue) desk.trigger(bus, at, Math.min(buf.duration - offset,
        Math.max(0, now + (o.stopIn || o.endIn || Infinity) - at)));
      // 胜利人群替换上一轮跟声，保留已选观众动作的拍点与位置。
      if (name.endsWith('.win')) for (const other of voices) {
        if (other.name.endsWith('.react') || /^trial\.crowd\.(?!salute)/.test(other.name))
          other.g.gain.setTargetAtTime(0, at, .07);
      }
      return src;
    }
    function loop(name, key, o) {
      if (loops.get(key)?.name === name) return setLoop(key, o);
      stop(key);
      return play(name, o, key);
    }

    // 先按实际场地和幕次取池，保留首进车间、序战和指定首领主题。轮换只看表现层历史。
    function choose(scene, opts, original) {
      const key = opts.stageKey || '', terrain = scene.replace(/^generated:/, '');
      const act = /^(\d+),\d+$/.exec(key)?.[1];
      const poolsByUse = [opts.openingDuel && 'opening', opts.sideId, act && 'stage.' + key, key,
        opts.gauntlet && (opts.board || 'gauntlet') + ':' + terrain,
        opts.mode === 'tournament' && 'tournament:' + opts.round,
        opts.qualifier != null && 'qualifier', opts.commercial && 'commercial',
        opts.mode === 'street' && 'street',
        opts.boss && 'boss', act && 'act.' + act, act && 'act' + act,
        scene, terrain, opts.gauntlet && 'gauntlet', opts.mode, space, 'campaign'];
      const route = poolsByUse.find(k => k && pools[k]?.length);
      const pool = (pools[route] || []).filter(item => tracks.get(item)?.bus === 'music');
      // 跨池先避开刚播完的歌，再避开本池上一次。首次按编排，重入取最久未听的一首。
      const fresh = pool.filter(id => id !== previous);
      const choices = fresh.filter(id => id !== last.get(route));
      const id = !last.has(route) ? fresh[0] : choices.reduce((best, item) =>
        !best || (history.get(item) || 0) < (history.get(best) || 0) ? item : best, null);
      return { track: tracks.get(id || fresh[0] || pool[0] || original), route };
    }
    // 每首只保留正在响和紧随其后的两片，普通片缝按解码帧长相接。仅清单回环点允许交叠。
    function music(scene, opts = {}, original, start = 0) {
      const level = ctx.createGain(), cross = ctx.createGain(), nodes = new Map();
      level.connect(cross);
      let track, route, cursor, nextAt, request, free, wanted = false, stopped = false, first = true;

      function halt() {
        request?.abort();
        request = null;
        for (const [src, part] of nodes) {
          src.onended = null;
          src.stop(); src.disconnect(); part.edge.disconnect();
        }
        nodes.clear();
        free?.(); free = null;
        cross.disconnect();
      }
      function dispose() {
        halt(); stopped = true; songs.delete(handle); level.disconnect();
      }
      function pause(automatic = false) {
        if (!automatic) wanted = false;
        if (stopped) return dispose();
        // ended 可能迟到。取第一片尚未播完的声音，若正在交叠，由尾片剩余时长重建首片相位。
        for (const part of nodes.values()) {
          const played = Math.max(0, ctx.currentTime - part.at);
          if (played >= part.duration) continue;
          cursor = { ...part.point, offset: part.point.offset + played };
          break;
        }
        halt();
      }
      function fadeOut(seconds = 1.2) {
        if (stopped) return;
        if (!nodes.size || seconds <= 0) return dispose();
        stopped = true; request.abort();
        const t = ctx.currentTime, param = cross.gain;
        hold(param, t);
        const length = Math.min(1.2, seconds), initial = param.value;
        for (let i = 1; i <= 48; i++) param.linearRampToValueAtTime(initial * Math.cos(i / 48 * Math.PI / 2), t + length * i / 48);
        for (const src of nodes.keys()) src.stop(t + length);
      }
      function setLevel(value, seconds = .2, delay = 0) {
        const p = level.gain, t = ctx.currentTime;
        hold(p, t);
        p.setValueAtTime(p.value, t + delay);
        p.linearRampToValueAtTime(value, t + delay + seconds);
      }
      // 清单用原曲秒数，Web Audio 要求片内秒数。首进偏移不改变后续每一圈的循环点。
      function locate(time, incoming = false) {
        let base = 0;
        for (const [index, part] of track.parts.entries()) {
          if (time < base + part.duration) return { index, base, offset: time - base, incoming };
          base += part.duration;
        }
        throw Error(track.id);
      }
      function begin() {
        nextAt = ctx.currentTime + .015;
        if (desk.count('music') >= 2) [...songs].find(h => h.fading)?.dispose();
        free = desk.reserve('music', track.id, 1, nextAt, dispose, 2);
        if (!free) return dispose();
        cross.connect(desk.input('music'));
        const param = cross.gain, gain = linear(track.gainDb), fade = first ? 1.2 : .025;
        param.cancelScheduledValues(ctx.currentTime);
        param.setValueAtTime(0, nextAt);
        for (let i = 1; i <= 48; i++) param.linearRampToValueAtTime(gain * Math.sin(i / 48 * Math.PI / 2), nextAt + fade * i / 48);
        if (first) {
          previous = track.id; last.set(route, track.id); history.set(track.id, ++serial);
          first = false;
        }
      }
      async function schedule(signal) {
        await setup;
        if (signal.aborted) return;
        if (!track) {
          ({ track, route } = choose(scene, opts, original));
          if (!desk || !track?.loop || track.bus !== 'music') return dispose();
          cursor = locate(overrides[route]?.[track.id] ?? starts[track.id] ?? (track.id === original ? start : 0));
        }
        const loop = track.loop;
        let loading = false;
        async function fill() {
          if (signal.aborted || loading) return;
          loading = true;
          try {
            // 起播和暂停恢复要一起备齐两片。即使只剩一帧，另一片也能在同一个音频时钟上准时衔接。
            const batch = [];
            let point = cursor;
            while (nodes.size + batch.length < 2) {
              const { index, base, offset } = point, part = track.parts[index];
              const buffer = await decode(part, signal);
              if (signal.aborted) return;
              const tail = base + part.duration >= loop.end;
              const duration = Math.min(buffer.duration, loop.end - base) - offset;
              if (!(duration > 0)) throw Error(part.file);
              const overlap = tail ? Math.min(duration, loop.fade) : 0;
              const next = tail ? locate(loop.start + loop.fade - overlap, true)
                : { index: index + 1, base: base + part.duration, offset: 0 };
              batch.push({ point, buffer, duration, overlap, next });
              point = next;
            }
            if (!free) begin();
            if (signal.aborted) return;
            for (const { point, buffer, duration, overlap, next } of batch) {
              const src = ctx.createBufferSource(), edge = ctx.createGain(), at = Math.max(ctx.currentTime, nextAt);
              src.buffer = buffer;
              src.connect(edge).connect(level);
              // 交叠中暂停时两侧同时从同一正弦/余弦相位恢复；普通接缝不做额外包络。
              const fade = point.incoming ? loop.fade - (point.base + point.offset - loop.start) : overlap;
              if (fade > 0) for (let i = 0; i <= 48; i++) {
                const angle = Math.PI / 2 * (1 - (1 - i / 48) * fade / loop.fade);
                const time = at + (point.incoming ? 0 : duration - fade) + fade * i / 48;
                edge.gain.linearRampToValueAtTime(point.incoming ? Math.sin(angle) : Math.cos(angle), time);
              }
              nodes.set(src, { point, at, duration, edge });
              src.onended = () => {
                src.disconnect(); edge.disconnect(); nodes.delete(src);
                if (stopped) { if (!nodes.size) dispose(); }
                else fill();
              };
              src.start(at, point.offset, duration);
              nextAt = at + duration - overlap;
              cursor = next;
            }
          } catch (error) {
            if (!signal.aborted) { warn(error); dispose(); }
          } finally { loading = false; }
        }
        await fill();
      }
      function resume(automatic = false) {
        if (!automatic) wanted = true;
        if (!wanted || request || stopped || silent()) return;
        request = new AbortController();
        const { signal } = request;
        schedule(signal).catch(error => { if (!signal.aborted) { warn(error); dispose(); } });
      }
      const handle = { resume, pause, dispose, setLevel, fadeOut, finish: fadeOut, get fading() { return stopped; } };
      songs.add(handle);
      return handle;
    }
    function menu(scene) {
      if (page) { page.fadeOut(); page = null; }
      if (scene === 'battle') return;
      space = scene === 'garage' || scene === 'arena' ? 'hall' : 'open';
      desk?.setSpace(space);
      page = music(scene);
      page.resume();
    }
    function battle(b, scene, original, start) {
      if (page) { page.fadeOut(); page = null; }
      const terrain = b.ter?.id || scene;
      space = b.ter?.tunnel ? 'tunnel' : spaceFor(terrain);
      desk?.setSpace(space);
      return music(terrain, b.opts, original, start);
    }
    // 调整滑杆只改推子。失焦、隐藏和静音同时发生时，只在最后一个阻塞解除后恢复仍需播放的声音。
    let paused = silent();
    function visibility() {
      apply();
      const next = silent();
      if (paused === next) return;
      paused = next;
      if (paused) stopEffects(true);
      for (const song of songs) {
        if (!paused) song.resume(true);
        else if (song.fading) song.dispose();
        else song.pause(true);
      }
      if (!paused) SA.WarAudio?.room?.();
    }
    document.addEventListener('visibilitychange', visibility);
    for (const key of ['blur', 'focus', 'pagehide', 'pageshow']) window.addEventListener?.(key, () => {
      away = key === 'blur' || key === 'pagehide';
      visibility();
    });
    setup.then(() => {
      // 标题只响应手势。不因浏览器允许自动播放而在页面载入时自行起奏。
      if (desk && SA.current === null && !page) {
        const enter = () => {
          for (const key of ['pointerdown', 'keydown', 'touchstart']) window.removeEventListener(key, enter, true);
          if (SA.current === null && !page) menu('title');
        };
        for (const key of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(key, enter, true);
      }
      if (SA.current !== undefined) load(['workshop.meow', 'rewardChime', 'steamWhistle', 'railDraft', 'alarmBell']);
    });
    function menuCue(name) {
      const id = ++ticket, current = SA.current, at = performance.now();
      if (ready(name)) return play(name);
      load([name]).then(() => {
        if (id === ticket && current === SA.current && performance.now() - at < 450) play(name);
      });
    }
    SA.AudioLab.menu = menu;
    SA.AudioLab.battle = battle;
    SA.AudioLab.workshop = async () => {
      await setup;
      if (!desk) throw Error('七轨混音不可用');
      return { audioContext: ctx, destination: desk.input('feedback') };
    };
    SA.AudioLab.mixerFor = destination => desk && destination === desk.input('feedback') ? desk : null;
    // 仅由示例页的静态包入口调用。复制媒体表后再走完整的 MOD 校验、解码和预算检查。
    // 用对象身份分配总线，包内文本不能声明宿主文件、混音参数或特殊事件。
    SA.AudioLab.examples = new WeakMap();
    SA.AudioLab.example = async source => {
      const data = JSON.parse(source.manifest), files = { ...source.files }, routes = new Map();
      // 官方原声明里两处同名声音兼作不同动作。只改这次内存副本：撞甲归接触，
      // 彗星弹爆风由真实引爆通知发出，装甲抽销与机枪分开，碎弹不继承母弹重击。
      const extra = new Map();
      function slot(id, key) {
        if (!extra.has(id)) {
          (data.sounds ||= []).push({ id });
          extra.set(id, key);
        }
        return id;
      }
      for (const part of data.parts) {
        const id = data.id + '/' + part.id;
        if (id === 'ironworks/comet') {
          delete part.sounds.explode;
          part.sounds.hit = 'impact';
          part.fragment = { ...part.fragment, sounds: { hit: 'impact' } };
        } else if (id === 'swarm/veil') part.sounds.interact = slot('veil_eject', 'war.load.eject');
        else if (id === 'swarm/sting') part.fragment = { ...part.fragment, sounds: {} };
        else if (id === 'rivetstorm/riveter') part.fragment.sounds = { hit: 'chip' };
        else if (id === 'brassworks/brass_mg') part.sounds = { fire: slot('brass_fire', 'gun.shot') };
        else if (!part.sounds && part.template === 'armor') part.sounds = { interact: slot('plate', 'war.hit.armor-light') };
        else if (!part.sounds && part.template === 'armor_heavy') part.sounds = { interact: slot('plate_heavy', 'war.hit.armor-heavy') };
      }
      for (const entry of data.sounds || []) {
        const key = extra.get(entry.id) || 'mod.' + data.id + '.' + entry.id;
        const spec = sounds.get(key);
        const part = spec?.variants[0];
        if (!part || !part.file.endsWith('.wav') || !Number.isFinite(part.gainDb)) throw Error(entry.id);
        const response = await fetch(asset(part), { redirect: 'error' });
        if (!response.ok) throw Error(part.file);
        if (entry.file) delete files[entry.file];
        entry.file = 'sounds/' + entry.id + '.wav';
        entry.volume = linear(part.gainDb);
        files[entry.file] = new Uint8Array(await response.arrayBuffer());
        routes.set(entry.id, { bus: spec.bus, key });
      }
      await load(['fragment.split', 'blast.shield', 'blast.exit', 'blast.near', 'blast.middle', 'blast.far',
        'war.flight.heavy', 'war.flight.drop', 'war.flight.pass', 'war.break.pressure', 'war.break.water']);
      SA.AudioLab.examples.set(files, routes);
      return { manifest: JSON.stringify(data), files };
    };
    return { ...old, setup, play, loop, setLoop, stop, stopEffects, stopScore, menuCue,
      stopAll() { for (const key of loops.keys()) stop(key); },
      load, prime: (...names) => load(names, true), ready,
      settings(patch) { const result = old.settings(patch); if (patch) visibility(); return result; },
      meow: () => play('workshop.meow'), alarmBell: () => play('alarmBell'),
      railDraft: passing => play('railDraft', { vol: passing ? 1 : .55 }),
      steamWhistle: () => play('steamWhistle'), rewardChime: () => play('rewardChime'),
      // 重击和短曲只从成功占用声部的实际起音退让。缺片静默，不开旧的整曲媒体播放器。
      // 次低频已嵌入校准后的主声，不在爆心外再叠一组正弦与噪声。
      duck() {}, subBoom() {}, preloadOpeningMusic() {},
      terrainMusic: id => music(id), campaignMusic: (name, start) => music('campaign', {}, name, start),
      get mix() { return desk; },
    };
  };
})();
