// 开发页只接同源短片。页面、离线取样和控件回归共用同一套调度及混音实例。
'use strict';
window.Orchestra = (() => {
  const root = new URL('../../', document.currentScript.src);
  const mix = SA.AudioMix, db = mix.linear;
  const json = async name => {
    const r = await fetch(new URL('tools/audio-orchestra/' + name + '.json', root), { redirect: 'error' });
    if (!r.ok) throw Error(name);
    return r.json();
  };
  const lanes = { L1: ['focus'], L2: ['feedback'], L3: ['crowd'], L4: ['ambience', 'music'], UI: ['ui'], 短曲: ['stinger'] };
  const lane = bus => Object.keys(lanes).find(k => lanes[k].includes(bus));
  const all = Object.keys(lanes);
  const rate = 48000;
  function check(b, key) { if (!b) throw Error(key); }
  function script(frame, name) {
    const tag = frame.document.createElement('script');
    tag.src = new URL('js/' + name + '.js', root);
    return new Promise((ok, fail) => {
      tag.onload = ok;
      tag.onerror = () => fail(Error(name));
      frame.document.head.append(tag);
    });
  }

  // 只有体检工具查过实际容器头的文件才可发请求。旧 BANK 的下载也要经过这个入口。
  function reader(headers, signal) {
    const records = new Map();
    async function get(url) {
      const u = new URL(url, root);
      check(u.href.startsWith(root.href), '跨站资源');
      const file = decodeURIComponent(u.href.slice(root.href.length));
      const h = headers[file];
      check(h && h.seconds > 0 && h.seconds < 30 && h.rate > 0 && [1, 2].includes(h.channels) &&
        !file.includes('..') && !file.includes('generated/war') && /\.(wav|ogg|opus)$/i.test(file), file);
      if (!records.has(file)) records.set(file, (async () => {
        const r = await fetch(u, { signal, redirect: 'error' });
        check(r.ok && +r.headers.get('Content-Length') === h.bytes, file);
        const bytes = await r.arrayBuffer();
        check(bytes.byteLength === h.bytes, file);
        return bytes;
      })());
      // 解码会转移 ArrayBuffer 的所有权。两个路径共用下载，但各自独立解码。
      const data = await records.get(file);
      return { ok: true, arrayBuffer: () => data.slice(0) };
    }
    return get;
  }

  // 在实际上下文上预排旧引擎与候选的声音请求。只推进派发时钟，不改音频线程、规则时钟或任何全局原型。
  // 预排时模拟自然结束释放计数，保留尚未渲染的连接；真实结束或早停由外层统一回收本次节点。
  function clock(ctx, destination, group, bag, old) {
    let now = 0;
    const active = new Map();
    // 原声只用一只线性卷积器。按监听轨分开发送相同脉冲，求和结果不变，切静音可同时关掉余响。
    let room, tail;
    const returns = new Map();
    function send(key) {
      if (!returns.has(key)) {
        const wet = ctx.createConvolver(), gate = ctx.createGain();
        wet.normalize = room.normalize;
        wet.buffer = room.buffer;
        wet.connect(gate).connect(tail);
        group.gates.push([key, gate.gain]);
        returns.set(key, wet);
        bag.push(() => { wet.disconnect(); gate.disconnect(); });
      }
      return returns.get(key);
    }
    const facade = {
      get currentTime() { return now; }, state: 'running', sampleRate: ctx.sampleRate, destination,
      createMediaElementSource: x => x, createBuffer: (...args) => ctx.createBuffer(...args),
      decodeAudioData(bytes, ok, fail) {
        const result = ctx.decodeAudioData(bytes).then(buffer => {
          check(buffer.duration > 0 && buffer.duration < 30, '片段超限');
          return buffer;
        });
        if (ok) result.then(ok, fail);
        return result;
      },
    };
    for (const type of ['Gain', 'BiquadFilter', 'StereoPanner', 'DynamicsCompressor', 'Convolver', 'Oscillator', 'BufferSource']) {
      facade['create' + type] = () => {
        const node = ctx['create' + type]();
        // 旧版 musicMix 在创建时重接均衡器，这一步必须立即生效。
        const disconnect = node.disconnect.bind(node);
        node.disconnect = (...args) => { if (args.length) disconnect(...args); };
        bag.push(() => disconnect());
        if (old && type === 'Convolver') {
          room = node;
          node.connect = to => (tail = to);
        }
        if (old && type === 'Gain') {
          const connect = node.connect.bind(node);
          node.connect = to => connect(to === room ? send(group.lane) : to);
        }
        if (!node.start) return node;
        const start = node.start.bind(node), stop = node.stop.bind(node);
        if (old) {
          const gate = ctx.createGain(), connect = node.connect.bind(node);
          group.gates.push([group.lane, gate.gain]);
          connect(gate);
          node.connect = to => gate.connect(to);
          bag.push(() => gate.disconnect());
        }
        node.start = (at, offset = 0) => {
          const end = node.buffer && !node.loop ? at + (node.buffer.duration - offset) / node.playbackRate.value : Infinity;
          active.set(node, end);
          if (node.buffer) start(at, offset);
          else start(at);
          bag.push(() => { node.onended = null; stop(); });
        };
        node.stop = (at = now) => {
          active.set(node, Math.min(at, active.get(node) ?? Infinity));
          stop(at);
        };
        return node;
      };
    }
    return { facade, advance(t) {
      now = t;
      for (const [node, end] of active) if (end <= t) {
        active.delete(node);
        node.onended?.();
        node.onended = null;
      }
    } };
  }

  // 标题原先没有背景曲，旧车间到院子共享首曲；原发行分支缺失的本机 UI 不拿候选填补。
  // 车间的进出、拆件的两拍、拉杆号令、揭晓四拍与胜负互斥取自原来的调用顺序。
  function cards(music) {
    const song = (id, start, end, level = 1) => ({ id, start, end, level });
    const cue = (f, key, delay = 0) => ({ f, key, delay });
    const ui = (f, key, options) => ({ f, key: 'war.ui.' + key, ...options });
    // warAudio=0 原版在进车间后共用一首，拉杆后 1.1 秒退完。候选首次访问按 W1 取各池首曲。
    const original = song(music.pools.garage[0], 3, 13.5, .55);
    const room = (f, key) => ({ f, key, loop: 'menu-amb', lp: 5100 });
    const intro = [ui(26, 'click'), ui(173, 'board', { pitch: .76 }), ui(173, 'open', { delay: .33, vol: .94, pitch: .9 }),
      ui(247, 'pick'), ui(290, 'install'), ui(359, 'remove'), ui(359, 'close', { delay: .15, vol: .85, pitch: .78 }),
      ui(431, 'install'), ui(510, 'board'), ui(588, 'page'), ui(651, 'switch'), ui(744, 'lever')];
    const call = cue(744, 'cue.call', .1);
    // 同 js/war-audio.js 的 room() 共用循环键，换页时先停旧底声。原有拉杆后 0.1 秒才进号令。
    const fresh = [...intro, room(180, 'war.amb.garage'), room(510, '@stop'), room(510, 'war.amb.yard'),
      room(744, '@stop'), call].sort((a, b) => a.f - b.f);
    return [{ space: 'hall', id: 'garage', old: [call], fresh, oldSongs: [original],
      songs: [song(music.pools.title[0], 0, 4.2), song(music.pools.garage[0], 3, 9.7),
        song(music.pools.arena[0], 8.5, 13.6)] },
    ...['cue.victory', 'cue.defeat'].map(key => {
      const win = key === 'cue.victory';
      const notes = [cue(30, 'cue.call', .1), cue(436, key, win ? .56 : .34)];
      const songs = [song(music.pools.dover[0], 2.2, 8.37), song(music.pools.garage[0], 11, 15, .55)];
      return { space: 'open', id: key, oldSongs: songs, songs,
        old: win ? [...notes, cue(652, '@rewardChime')] : notes,
        fresh: [ui(30, 'lever'), ...notes, ...(win ? [cue(652, 'rewardChime')] : []), ui(780, 'confirm')] };
    })];
  }

  async function library() {
    const [sfx, music, replay, headers, levels, impacts] =
      await Promise.all(['sfx', 'music', 'replays', 'headers', 'levels', 'impact-replays'].map(json));
    const songs = new Map(music.tracks.map(t => [t.id, t]));
    const scenes = [...replay, ...impacts].map(r => {
      // 新卡只存一条现场时钟。倒序应用差异，后面增减声部不会影响前面的定位。
      if (r.edits) {
        r.fresh = [...r.old];
        for (const change of [...r.edits].reverse()) r.fresh.splice(...change);
      }
      const score = [{ id: r.track, start: 0, end: 15, level: 1 }];
      return { ...r, id: r.id || r.space, songs: score, oldSongs: score };
    }).concat(cards(music));
    // 同键有几个变体就能逐个回听。旧音和新音数量不等时各自取模，绝不拿别的动作填补。
    const singles = new Map();
    for (const [id, spec] of Object.entries(sfx.sounds)) {
      const old = sfx.originals[id] || [];
      const variants = Array.from({ length: Math.max(old.length, spec.variants.length) }, (_, index) => {
        const single = spec.variants[index % spec.variants.length];
        const original = old.length ? old[index % old.length] : null;
        const duration = Math.max(single.duration, original ? headers[original.file].seconds : 0);
        return { id, index, single, original, duration, lane: lane(spec.bus) };
      });
      singles.set(id, variants);
    }
    return { sfx, music, songs, scenes, headers, levels, singles };
  }

  // 原六卡保留旧混音对照。后续实战的两侧共用获选七轨，各自维护音源、轮换、声部和闪避。
  async function build(ctx, lib, scene, signal, raw = false) {
    const bag = [], group = { gates: [] };
    const get = reader(lib.headers, signal);
    let ended = false;
    function dispose() {
      if (ended) return;
      ended = true;
      for (const release of bag.reverse()) release();
      bag.length = 0;
    }
    try {
      await mix.prepare(ctx);
      const pair = !!scene.old, matched = !!scene.edits;
      const span = pair ? 15 : scene.single ? scene.duration : scene.preview.duration;
      check(span > 0 && span < 30, '试听越界');
      const output = ctx.createGain(), a = ctx.createGain(), b = ctx.createGain();
      const master = raw ? null : mix.create(ctx, { destination: ctx.destination, space: 'open' });
      output.connect(master ? master.input('music') : ctx.destination);
      bag.push(() => { output.disconnect(); master?.dispose(); });
      // 两边固定增益在切换之前各应用一次，切换点与分轨共享播放时钟。
      const oldGain = ctx.createGain(), newGain = ctx.createGain();
      oldGain.connect(a).connect(output);
      newGain.connect(b).connect(output);
      const levels = raw || !pair ? [0, 0] : lib.levels[scene.id];
      check(levels?.every(Number.isFinite), scene.id);
      oldGain.gain.value = db(levels[0]);
      newGain.gain.value = db(levels[1]);
      const score = [];
      let audio, lab, old, fresh, frame;
      if (pair) {
        check(scene.fresh, '缺候选派发');
        const host = document.createElement('iframe');
        host.hidden = true;
        host.src = new URL('tools/audio-orchestra/host.html', root);
        await new Promise((ok, fail) => {
          host.onload = ok; host.onerror = fail;
          document.body.append(host);
        });
        bag.push(() => host.remove());
        signal.throwIfAborted();
        frame = host.contentWindow;
        Object.defineProperty(frame, 'localStorage', { value: { getItem: () => null } });
        let seed = scene.seed || 20261230;
        frame.Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
        old = clock(ctx, oldGain, group, bag, !matched);
        fresh = clock(ctx, newGain, group, bag, false);
        frame.SA = { RELEASE: true, current: 'battle', earlyAudioContext: old.facade };
        frame.fetch = get;
        await script(frame, 'audio');
        audio = frame.SA.Audio;
        audio.unlock();
        frame.SA.AudioMix = { ...mix, prepare: () => mix.prepare(ctx),
          create: source => mix.create(ctx, { destination: source === old.facade ? oldGain : newGain, space: scene.space }) };
        await script(frame, 'audio-lab');
        const engine = async time => {
          const handle = frame.SA.AudioLab(audio, () => time.facade, () => {}, null, lib);
          await handle.setup;
          check(handle.mix, '未创建混音图');
          bag.push(() => handle.mix.dispose());
          return handle;
        };
        lab = await engine(fresh);
        if (matched) audio = await engine(old);
        const names = calls => [...new Set(calls.map(e => e.key).filter(k => !k.startsWith('@')))];
        const keys = names(scene.old);
        if (!matched && scene.old.some(e => e.space)) keys.push('trial.stand.space', 'trial.yard.space');
        const candidates = names(scene.fresh);
        // 七轨把铃、汽笛等原生动作转成短件；两侧都等到实际就绪再启动。
        if (matched) for (const name of ['alarmBell', 'steamWhistle', 'railDraft', 'rewardChime']) {
          if (scene.old.some(e => e.key === '@' + name)) keys.push(name);
          if (scene.fresh.some(e => e.key === '@' + name)) candidates.push(name);
        }
        await Promise.all([audio.load(keys), lab.load(candidates)]);
        for (const key of keys) check(audio.ready(key), key);
        for (const key of candidates) check(lab.ready(key), key);
      }
      // 只取此次有用的片段。墙上曲目严格按 W3 指定的单片、片内偏移和长度播放。
      async function musicPart(part, route, gain, from, duration, offset, legacy) {
        const h = lib.headers[part.file];
        check(h && part.duration < 30 && duration > 0 && duration < 30 && offset >= 0 &&
          offset + duration <= h.seconds + .001 && Number.isFinite(gain), part.file);
        const bytes = await (await get(part.file)).arrayBuffer();
        const buffer = await ctx.decodeAudioData(bytes);
        check(buffer.duration < 30 && offset + duration <= buffer.duration + .001, part.file);
        score.push({ route, gain, from, duration, offset, buffer, legacy });
      }
      if (pair) {
        for (const legacy of [true, false]) for (const spec of legacy ? scene.oldSongs : scene.songs) {
          const song = lib.songs.get(spec.id);
          check(song?.bus === 'music', spec.id);
          const gain = legacy && !matched ? .34 * db(8) * spec.level : db(song.gainDb);
          let t = spec.start;
          for (const part of song.parts) {
            const duration = Math.min(part.duration, spec.end - t);
            await musicPart(part, spec, gain, t, duration, 0, legacy);
            t += duration;
            if (t >= spec.end - .0001) break;
          }
          check(t >= spec.end - .0001, spec.id);
        }
      } else if (scene.single) {
        // 单音使用干声。按头表还原左右等功率的单声道，短声播完即止，不拉长到另一侧的时长。
        for (const part of [scene.single, scene.original].filter(Boolean)) {
          const h = lib.headers[part.file];
          check(h && h.seconds < 30 && h.seconds <= span + .001, part.file);
          const gain = db(part.gainDb) / (h.channels === 1 ? Math.SQRT2 : 1);
          await musicPart({ ...part, duration: h.seconds }, null, gain, 0, h.seconds, 0, part === scene.original);
        }
      } else {
        const p = scene.preview;
        await musicPart(scene.parts[p.part], null, db(p.gainDb ?? scene.gainDb), 0, span, p.offset, false);
      }
      signal.throwIfAborted();
      const start = ctx.currentTime + (ctx.startRendering ? 0 : .15), end = start + span;
      const base = pair && !matched ? audio.trialMix(ctx.createGain()) : null;
      // 旧版压缩器有 6 ms 前瞻，候选按工作线程延时补齐同一击的出声时刻。
      const lag = base ? .006 - mix.latency / ctx.sampleRate : 0;
      const parts = [new Map(), new Map()];
      for (const s of score) {
        const node = ctx.createBufferSource(), gain = ctx.createGain();
        node.buffer = s.buffer;
        const classic = s.legacy && !matched;
        const target = pair ? (classic ? base.input : (s.legacy ? audio : lab).mix.input('music')) : (s.legacy ? oldGain : newGain);
        node.connect(gain);
        if (pair && classic) {
          const gate = ctx.createGain();
          gain.connect(gate).connect(target);
          group.gates.push(['L4', gate.gain]);
        } else {
          gain.connect(target);
          if (pair) {
            const routes = parts[s.legacy ? 0 : 1];
            if (!routes.has(s.route)) routes.set(s.route, []);
            routes.get(s.route).push(node);
          }
        }
        const at = start + s.from + (s.legacy ? 0 : lag);
        const envelope = gain.gain;
        envelope.value = s.gain;
        if (pair) {
          // 整条配乐独立进出，片缝不重复做淡变。
          const { start: enter, end: leave } = s.route;
          const t = start + enter + (s.legacy ? 0 : lag);
          const fade = classic ? (s.route.level < 1 ? 1.8 : 1.6) : 1.2;
          const curve = Float32Array.from({ length: 65 }, (_, i) => s.gain * (classic ? i/64 : Math.sin(i*Math.PI/128)));
          envelope.setValueCurveAtTime(curve, t, fade);
          const release = classic ? 1.1 : 1.2;
          if (leave < span) envelope.setValueCurveAtTime(curve.reverse(), t + (leave - enter) - release, release);
        }
        node.start(at, s.offset, s.duration);
        bag.push(() => { node.stop(); node.disconnect(); });
      }
      if (pair) for (const legacy of [true, false]) {
        const handle = legacy ? audio : lab, clock = legacy ? old : fresh;
        const sources = [];
        // 与候选实机一致，一首主曲占一个音乐声部，以实际片数扣全场节点预算。
        // 跨曲淡出保留名额至尾端。调度动作单独入列，不能改变旧请求的尾音索引。
        const events = [...(legacy ? scene.old : scene.fresh)];
        if (!legacy || matched) {
          for (const [route, nodes] of parts[legacy ? 0 : 1]) {
            let free;
            events.push({ f: route.start * 60, music(at) {
              free = handle.mix.reserve('music', route.id, 1, at,
                () => nodes.forEach(node => node.stop(clock.facade.currentTime)), nodes.length);
              check(free, '主曲声部不足 ' + route.id);
            } });
            events.push({ f: route.end * 60, music: () => free() });
          }
          events.sort((a, b) => a.f - b.f);
        }
        for (const e of events) {
          const time = start + e.f/60 + (legacy ? 0 : lag);
          clock.advance(time);
          if (e.music) { e.music(time); continue; }
          const bus = lib.sfx.sounds[e.key]?.bus;
          group.lane = e.key.startsWith('cue.') ? '短曲' : e.key === '@rewardChime' ? 'UI' : lane(bus) || 'L1';
          const params = { ...e, tailOf: sources[e.tailOf] };
          let source;
          if (e.key === '@duck') handle.duck(e.depth);
          else if (e.key === '@stop') handle.stop(e.loop);
          else if (e.key.startsWith('@')) handle[e.key.slice(1)](...(e.args || []));
          else if (e.loop) handle.loop(e.key, e.loop, params);
          else source = handle.play(e.key, params);
          sources.push(source);
        }
      }
      // 结束包络和兜底门由音频时钟执行。停止、失焦和换场不等待定时器。
      // 单音保留最前沿。整卡和乐曲短窗各自淡入，避免非零点的切片发出咔嗒声。
      if (scene.single) output.gain.setValueAtTime(1, start);
      else {
        output.gain.setValueAtTime(0, start);
        output.gain.linearRampToValueAtTime(1, start + (pair ? .012 : .004));
      }
      output.gain.setValueAtTime(1, Math.max(start, end - (pair ? .08 : .012)));
      output.gain.linearRampToValueAtTime(0, end - (raw ? 0 : mix.latency/ctx.sampleRate));
      // 保留候选真实设置值，监听动作只平滑改变独立音量级，保持闪避曲线完整。
      const engines = matched ? [audio, lab] : pair ? [lab] : [];
      const trims = engines.flatMap(handle => Object.keys(mix.limits).map(id => {
        const param = handle.mix.volume(id);
        return [lane(id), param, param.value];
      }));
      const transition = (p, v, first) => {
        if (first) p.value = v;
        else {
          p.cancelAndHoldAtTime(ctx.currentTime);
          p.linearRampToValueAtTime(v, ctx.currentTime + .035);
        }
      };
      return { start, end, dispose, pair,
        side(which, first = false) {
          const old = (pair || scene.original) && which === 0;
          transition(a.gain, old ? 1 : 0, first);
          transition(b.gain, old ? 0 : 1, first);
        },
        mask(on, first = false) {
          if (!pair) return;
          for (const [key, param] of group.gates) transition(param, on.includes(key) ? 1 : 0, first);
          for (const [key, param, level] of trims) transition(param, on.includes(key) ? level : 0, first);
        },
      };
    } catch (err) {
      dispose();
      throw err;
    }
  }
  return { library, build, all, rate };
})();
