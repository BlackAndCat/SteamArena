// 仅由非发行的显式试听入口加载。保留正式引擎的设置、手势解锁和序战分镜，所有候选声在同一输出合流。
(() => {
  'use strict';
  if (SA.RELEASE || new URL(location.href).searchParams.get('audioLab') !== '1') return;
  const root = new URL('../', document.currentScript.src);
  const { prepare, create, limits, spaceFor, linear } = SA.AudioMix;
  const manifest = async name => {
    const result = await fetch(new URL('tools/audio-orchestra/' + name + '.json', root), { redirect: 'error' });
    if (!result.ok) throw Error(name);
    const data = await result.json();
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

  SA.AudioLab = function (old, ensure, connect, field) {
    const ctx = ensure();
    const tracks = new Map(), sounds = new Map(), cache = new Map(), variants = new Map();
    const loops = new Map(), voices = new Set(), songs = new Set(), history = new Map(), last = new Map();
    let serial = 0, previous;
    let desk, pools = {}, starts = {}, overrides = {}, space = 'open', ticket = 0, page, lastFocus = -Infinity;
    const warn = error => console.warn('声音候选', error);
    const setup = Promise.all([
      Promise.resolve().then(() => prepare(ctx)).then(() => {
        desk = create(ctx, { space, field });
        connect(desk);
        apply();
      }),
      manifest('sfx').then(data => {
        for (const [key, spec] of Object.entries(data.sounds)) if (limits[spec.bus]) sounds.set(key, spec);
      }).catch(warn),
      !window.ModLab && manifest('music').then(data => {
        pools = data.pools;
        starts = data.startSeconds || {};
        overrides = data.overrides || {};
        for (const row of data.tracks) {
          tracks.set(row.id, row);
          if (row.bus === 'stinger') sounds.set(row.id, { bus: 'stinger', variants: [{ ...row.parts[0], gainDb: row.gainDb }] });
        }
      }).catch(warn),
    ]).catch(warn);

    // 音效变体共用短片缓存。长曲每段只活到本次播放结束，不进缓存、不拼成长缓冲。
    async function decode(part) {
      const response = await fetch(asset(part), { redirect: 'error' });
      if (!response.ok) throw Error(part.file);
      const buf = await ctx.decodeAudioData(await response.arrayBuffer());
      if (buf.duration >= 30 || Math.abs(buf.duration - part.duration) > .08) throw Error(part.file);
      return buf;
    }
    const queue = [];
    let loading = 0;
    function pump() {
      while (loading < 5 && queue.length) {
        const { part, done } = queue.shift();
        loading++;
        decode(part).then(buffer => {
          cache.set(part.file, buffer);
          done(buffer);
        }).catch(error => {
          warn(error); cache.delete(part.file); done(null);
        }).finally(() => { loading--; pump(); });
      }
    }
    function get(part) {
      if (!cache.has(part.file)) {
        cache.set(part.file, new Promise(done => queue.push({ part, done })));
        pump();
      }
      return cache.get(part.file);
    }
    async function load(names) {
      await setup;
      if (!desk) return [];
      const list = names || [...sounds.keys()].filter(key => !/^(war|trial|cue|mod)\./.test(key));
      return Promise.all(list.flatMap(key => sounds.get(key)?.variants.map(get) || []));
    }
    function ready(name) {
      return !!desk && !!sounds.get(name)?.variants.some(p => cache.get(p.file)?.duration);
    }
    function apply() {
      if (!desk) return;
      const set = old.settings();
      for (const bus of Object.keys(limits)) {
        const key = bus === 'ui' ? 'ui' : bus === 'music' || bus === 'stinger' ? 'music' : 'sfx';
        desk.volume(bus).value = set.mute || document.hidden ? 0 : set.master * set[key];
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
      if (o.x != null) v.pan.pan.setTargetAtTime((o.x - .5) * 1.6, t, .04);
      if (o.lp) v.lp.frequency.setTargetAtTime(o.lp, t, .06);
    }
    function play(name, o = {}, key) {
      if (!desk || document.hidden || ctx.state !== 'running' || old.settings().mute) return null;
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
      if (src.loop || Number.isFinite(o.x)) {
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
      // 连续底声也不允许单次无限持有。若真实动作仍在，下个观察步可重新承接。
      if (src.loop) {
        g.gain.setTargetAtTime(0, at + 23.92, .015);
        src.stop(at + 24);
      }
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
    // 每次显式进入只排一段有终点的候选，含淡出至多 24 秒。跨文件按各段真实边界排在同一时钟。
    // 不把原版车间的自动续播回调带到试听，暂停后只续剩余时间，离场取消一切迟到的解码结果。
    function music(scene, opts = {}, original, start = 0) {
      const level = ctx.createGain(), cross = ctx.createGain();
      level.connect(cross);
      let track, route, stopped = false, playing = false, wanted = false, epoch = 0, elapsed = 0, since, end = 24, free;
      const nodes = new Map();
      function halt() {
        epoch++;
        playing = false;
        for (const [src, edge] of nodes) { src.onended = null; src.stop(); src.disconnect(); edge.disconnect(); }
        nodes.clear();
        free?.(); free = null;
        cross.disconnect();
      }
      function dispose() {
        halt(); stopped = true; songs.delete(handle); level.disconnect();
      }
      function pause(automatic = false) {
        if (!automatic) wanted = false;
        if (playing && since != null) elapsed += Math.max(0, ctx.currentTime - since);
        since = null; halt();
      }
      function fadeOut(seconds = 1.2) {
        if (stopped) return;
        if (!nodes.size || seconds <= 0) return dispose();
        stopped = true; epoch++;
        const t = ctx.currentTime, param = cross.gain;
        param.cancelAndHoldAtTime(t);
        const length = Math.min(1.2, seconds, Math.max(.01, since + end - elapsed - t));
        const initial = param.value;
        for (let i = 1; i <= 48; i++) param.linearRampToValueAtTime(initial * Math.cos(i / 48 * Math.PI / 2), t + length * i / 48);
        for (const src of nodes.keys()) src.stop(t + length);
      }
      function setLevel(value, seconds = .2, delay = 0) {
        const p = level.gain, t = ctx.currentTime;
        p.cancelAndHoldAtTime(t);
        p.setValueAtTime(p.value, t + delay);
        p.linearRampToValueAtTime(value, t + delay + seconds);
      }
      async function schedule(token) {
        await setup;
        if (!desk || token !== epoch) return;
        if (!track) ({ track, route } = choose(scene, opts, original));
        if (!track || track.bus !== 'music') return dispose();
        start = overrides[route]?.[track.id] ?? starts[track.id] ?? (track.id === original ? start : 0);
        const total = track.parts.reduce((sum, p) => sum + p.duration, 0);
        const loop = track.loop, stop = loop?.end ?? total;
        end = Math.min(end, stop - start + (loop ? stop - loop.start - loop.fade : 0));
        if (elapsed >= end) return dispose();
        let offset = start + elapsed, left = end - elapsed;
        const segments = [];
        // 片内不重叠。仅到完整曲尾时按清单跨回环点，短曲不进入这条通路。
        const seam = stop - start - (loop?.fade || 0);
        const spans = [[offset, Math.min(left, stop - offset), 0]];
        if (loop && end > stop - start) spans.push([loop.start + Math.max(0, elapsed - seam),
          end - Math.max(elapsed, seam), Math.max(0, seam - elapsed)]);
        for (const span of spans) {
          let [skip, length, delay] = span;
          for (const part of track.parts) {
            if (length <= .00001) break;
            if (skip >= part.duration) { skip -= part.duration; continue; }
            const duration = Math.min(length, part.duration - skip);
            const buffer = segments.find(s => s.file === part.file)?.buffer || await decode(part);
            if (token !== epoch) return;
            segments.push({ buffer, duration, offset: skip, delay, file: part.file, incoming: span === spans[1] });
            skip = 0; length -= duration; delay += duration;
          }
        }
        // 仅在可播后进入名额，重试时不出第三首。两个曲目按等功率正弦/余弦包络交接。
        since = ctx.currentTime + .015;
        if (desk.count('music') >= 2) [...songs].find(h => h.fading)?.dispose();
        // 每首仍算一个音乐声部，但要为跨片、跨环和另一首淡出中的全部节点留足总名额。
        free = desk.reserve('music', track.id, 1, since, dispose, segments.length);
        if (!free) return dispose();
        // 取消、加载失败和暂停续接都不占用轮换记录。历史至多保存曲目数和曲池数。
        if (!elapsed) { previous = track.id; last.set(route, track.id); history.set(track.id, ++serial); }
        cross.connect(desk.input('music'));
        const span = end - elapsed, fade = Math.min(1.2, span / 2), param = cross.gain;
        param.cancelScheduledValues(ctx.currentTime);
        const gain = linear(track.gainDb);
        param.setValueAtTime(0, since);
        for (let i = 1; i <= 48; i++) param.linearRampToValueAtTime(gain * Math.sin(i / 48 * Math.PI / 2), since + fade * i / 48);
        param.setValueAtTime(gain, since + span - fade);
        for (let i = 1; i <= 48; i++) param.linearRampToValueAtTime(gain * Math.cos(i / 48 * Math.PI / 2), since + span - fade + fade * i / 48);
        for (const part of segments) {
          const src = ctx.createBufferSource();
          src.buffer = part.buffer;
          const at = since + part.delay;
          const edge = ctx.createGain();
          src.connect(edge).connect(level);
          if (spans.length === 2 && loop.fade > 0) {
            // 若在两个环段交叠时暂停，续播从同一相位接上，不能让两片都重新淡入。
            const t = since + seam - elapsed;
            const progress = Math.min(1, Math.max(0, (elapsed - seam) / loop.fade));
            for (let i = 0; i <= 48; i++) {
              const u = progress + (1 - progress) * i / 48, angle = Math.PI / 2 * u;
              edge.gain.linearRampToValueAtTime(part.incoming ? Math.sin(angle) : Math.cos(angle), Math.max(since, t + loop.fade * u));
              if (progress === 1) break;
            }
          }
          nodes.set(src, edge);
          src.onended = () => {
            src.disconnect(); edge.disconnect(); nodes.delete(src);
            if (!nodes.size) dispose();
          };
          src.start(at, part.offset, part.duration);
        }
      }
      function resume(automatic = false) {
        if (!automatic) wanted = true;
        if (!wanted) return;
        if (playing || stopped || document.hidden || old.settings().mute) return;
        playing = true;
        const token = ++epoch;
        schedule(token).catch(error => { if (epoch === token) { warn(error); dispose(); } });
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
    function visibility() {
      apply();
      const silent = document.hidden || old.settings().mute;
      if (silent) stopEffects(true);
      for (const song of songs) {
        if (!silent) song.resume(true);
        else if (song.fading) song.dispose();
        else song.pause(true);
      }
    }
    document.addEventListener('visibilitychange', visibility);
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
      if (!desk) throw Error('候选混音不可用');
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
      await load(['fragment.split', 'blast.shield', 'blast.exit', 'blast.stop',
        'war.flight.heavy', 'war.flight.drop', 'war.flight.pass', 'war.break.pressure', 'war.break.water']);
      SA.AudioLab.examples.set(files, routes);
      return { manifest: JSON.stringify(data), files };
    };
    return { ...old, setup, play, loop, setLoop, stop, stopEffects, stopScore, menuCue,
      stopAll() { for (const key of loops.keys()) stop(key); },
      load, prime: (...names) => load(names), ready,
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
