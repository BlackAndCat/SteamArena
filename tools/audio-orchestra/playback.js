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

  // 只有体检工具查过实际容器头的文件才可发请求。
  function reader(headers, signal) {
    const records = new Map();
    async function get(url) {
      const u = new URL(url, root);
      check(u.href.startsWith(root.href), '跨站资源');
      const file = decodeURIComponent(u.href.slice(root.href.length));
      const h = headers[file];
      check(h?.format && h.seconds > 0 && h.seconds < 30 && h.rate > 0 && [1, 2].includes(h.channels) &&
        !file.includes('..') && !file.includes('generated/war') && /\.(wav|ogg|opus)$/i.test(file), file);
      if (!records.has(file)) records.set(file, (async () => {
        const r = await fetch(u, { signal, redirect: 'error' });
        check(r.ok && +r.headers.get('Content-Length') === h.bytes, file);
        const bytes = await r.arrayBuffer();
        check(bytes.byteLength === h.bytes, file);
        return bytes;
      })());
      // 解码会转移 ArrayBuffer 的所有权。同一卡片重复取片时保留原始字节。
      const data = await records.get(file);
      return { ok: true, arrayBuffer: () => data.slice(0) };
    }
    return get;
  }

  // 在实际上下文上预排七轨请求。只推进派发时钟，不改音频线程、规则时钟或任何全局原型。
  // 预排时模拟自然结束释放计数，保留尚未渲染的连接；真实结束或早停由外层统一回收本次节点。
  function clock(ctx, bag) {
    let now = 0;
    const active = new Map();
    const facade = {
      get currentTime() { return now; }, state: 'running', sampleRate: ctx.sampleRate,
      decodeAudioData(bytes, ok, fail) {
        const result = ctx.decodeAudioData(bytes).then(buffer => {
          check(buffer.duration > 0 && buffer.duration < 30, '片段超限');
          return buffer;
        });
        if (ok) result.then(ok, fail);
        return result;
      },
    };
    for (const type of ['Gain', 'BiquadFilter', 'StereoPanner', 'BufferSource']) {
      facade['create' + type] = () => {
        const node = ctx['create' + type]();
        // 预排中声源退场时只释放预算，不能在实际渲染前断开这条连接。
        const disconnect = node.disconnect.bind(node);
        node.disconnect = (...args) => { if (args.length) disconnect(...args); };
        bag.push(() => disconnect());
        if (!node.start) return node;
        const start = node.start.bind(node), stop = node.stop.bind(node);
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

  // 车间的进出、拆件的两拍、拉杆号令、揭晓四拍与胜负互斥取自原来的调用顺序。
  function cards(music) {
    const song = (id, start, end) => ({ id, start, end });
    const cue = (f, key, delay = 0) => ({ f, key, delay });
    const ui = (f, key, options) => ({ f, key: 'war.ui.' + key, ...options });
    const room = (f, key) => ({ f, key, loop: 'menu-amb', lp: 5100 });
    const intro = [ui(26, 'click'), ui(173, 'board', { pitch: .76 }), ui(173, 'open', { delay: .33, vol: .94, pitch: .9 }),
      ui(247, 'pick'), ui(290, 'install'), ui(359, 'remove'), ui(359, 'close', { delay: .15, vol: .85, pitch: .78 }),
      ui(431, 'install'), ui(510, 'board'), ui(588, 'page'), ui(651, 'switch'), ui(744, 'lever')];
    const call = cue(744, 'cue.call', .1);
    // 同 js/war-audio.js 的 room() 共用循环键，换页时先停旧底声。原有拉杆后 0.1 秒才进号令。
    const calls = [...intro, room(180, 'war.amb.garage'), room(510, '@stop'), room(510, 'war.amb.yard'),
      room(744, '@stop'), call].sort((a, b) => a.f - b.f);
    return [{ space: 'hall', id: 'garage', calls,
      songs: [song(music.pools.title[0], 0, 4.2), song(music.pools.garage[0], 3, 9.7),
        song(music.pools.arena[0], 8.5, 13.6)] },
    ...['cue.victory', 'cue.defeat'].map(key => {
      const win = key === 'cue.victory';
      const notes = [cue(30, 'cue.call', .1), cue(436, key, win ? .56 : .34)];
      const songs = [song(music.pools.dover[0], 2.2, 8.37), song(music.pools.garage[0], 11, 15)];
      return { space: 'open', id: key, songs,
        calls: [ui(30, 'lever'), ...notes, ...(win ? [cue(652, 'rewardChime')] : []), ui(780, 'confirm')] };
    })];
  }

  async function library() {
    const [sfx, music, replay, headers, levels, impacts] =
      await Promise.all(['sfx', 'music', 'replays', 'headers', 'levels', 'impact-replays'].map(json));
    const songs = new Map(music.tracks.map(t => [t.id, t]));
    // 实战卡直接回放主线记录的声音请求，每卡只有一条时钟和一套派发序列。
    const scenes = [...replay, ...impacts].map(r => ({
      ...r, id: r.id || r.space, songs: [{ id: r.track, start: 0, end: 15 }],
    })).concat(cards(music));
    const singles = new Map();
    for (const [id, spec] of Object.entries(sfx.sounds)) {
      singles.set(id, spec.variants.map((single, index) => ({
        id, index, single, duration: single.duration, lane: lane(spec.bus),
      })));
    }
    return { sfx, music, songs, scenes, headers, levels, singles };
  }

  // 每张整卡只创建一组七轨。单音和单曲只需末级音量、淡出与限峰保护。
  async function build(ctx, lib, scene, signal, raw = false) {
    const bag = [];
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
      const card = Array.isArray(scene.calls);
      const span = card ? 15 : scene.single ? scene.duration : scene.preview.duration;
      check(span > 0 && span < 30, '试听越界');
      const output = ctx.createGain(), master = raw ? null : mix.output(ctx);
      output.connect(master ? master.input : ctx.destination);
      bag.push(() => { output.disconnect(); master?.dispose(); });
      const score = [];
      let lab, time;
      if (card) {
        const level = raw ? 0 : lib.levels[scene.id];
        check(Number.isFinite(level), scene.id);
        const trim = ctx.createGain();
        trim.gain.value = db(level);
        trim.connect(output);
        bag.push(() => trim.disconnect());
        const host = document.createElement('iframe');
        host.hidden = true;
        host.src = new URL('tools/audio-orchestra/host.html', root);
        await new Promise((ok, fail) => {
          host.onload = ok; host.onerror = fail;
          document.body.append(host);
        });
        bag.push(() => host.remove());
        signal.throwIfAborted();
        const frame = host.contentWindow;
        time = clock(ctx, bag);
        // 只给七轨提供游戏默认滑杆，不读取玩家档、不创建旧引擎或触发无关页的预载。
        frame.SA = { RELEASE: true, AudioMix: { ...mix, prepare: () => mix.prepare(ctx),
          create: () => mix.create(ctx, { destination: trim, space: scene.space }) } };
        frame.fetch = get;
        await script(frame, 'audio-lab');
        signal.throwIfAborted();
        const defaults = { master: 1, music: 1, sfx: .7, ui: .6, mute: false };
        lab = frame.SA.AudioLab({ settings: () => defaults, stopEffects() {} }, () => time.facade, () => {}, null, lib);
        await lab.setup;
        check(lab.mix, '未创建混音图');
        bag.push(() => lab.mix.dispose());
        // 原生铃声、汽笛等动作也使用已选七轨短片。所有实际变体就绪后才启动。
        const keys = new Set(scene.calls.map(e => e.key).filter(k => !k.startsWith('@')));
        for (const name of ['alarmBell', 'steamWhistle', 'railDraft', 'rewardChime'])
          if (scene.calls.some(e => e.key === '@' + name)) keys.add(name);
        const buffers = await lab.load([...keys]);
        signal.throwIfAborted();
        for (const key of keys) check(lab.ready(key), key);
        check(buffers.every(Boolean), '缺少音效变体');
      }
      // 只取此次有用的片段。墙上曲目严格按 W3 指定的单片、片内偏移和长度播放。
      async function musicPart(part, route, gain, from, duration, offset) {
        const h = lib.headers[part.file];
        check(h && part.duration < 30 && duration > 0 && duration < 30 && offset >= 0 &&
          offset + duration <= h.seconds + .001 && Number.isFinite(gain), part.file);
        const bytes = await (await get(part.file)).arrayBuffer();
        const buffer = await ctx.decodeAudioData(bytes);
        check(buffer.duration < 30 && offset + duration <= buffer.duration + .001, part.file);
        score.push({ route, gain, from, duration, offset, buffer });
      }
      if (card) {
        for (const spec of scene.songs) {
          const song = lib.songs.get(spec.id);
          check(song?.bus === 'music', spec.id);
          const gain = db(song.gainDb);
          let t = spec.start;
          for (const part of song.parts) {
            const duration = Math.min(part.duration, spec.end - t);
            await musicPart(part, spec, gain, t, duration, 0);
            t += duration;
            if (t >= spec.end - .0001) break;
          }
          check(t >= spec.end - .0001, spec.id);
        }
      } else if (scene.single) {
        // 单音按头表还原左右等功率的单声道，短声播完即止。
        const part = scene.single, h = lib.headers[part.file];
        check(h && h.seconds < 30 && Math.abs(h.seconds - span) <= .001, part.file);
        const gain = db(part.gainDb) / (h.channels === 1 ? Math.SQRT2 : 1);
        await musicPart(part, null, gain, 0, h.seconds, 0);
      } else {
        const p = scene.preview;
        await musicPart(scene.parts[p.part], null, db(p.gainDb ?? scene.gainDb), 0, span, p.offset);
      }
      signal.throwIfAborted();
      const start = ctx.currentTime + (ctx.startRendering ? 0 : .15), end = start + span;
      const parts = new Map();
      for (const s of score) {
        const node = ctx.createBufferSource(), gain = ctx.createGain();
        node.buffer = s.buffer;
        node.connect(gain).connect(card ? lab.mix.input('music') : output);
        const envelope = gain.gain;
        envelope.value = s.gain;
        if (card) {
          if (!parts.has(s.route)) parts.set(s.route, []);
          parts.get(s.route).push(node);
          // 整条配乐独立进出，片缝不重复做淡变。
          const { start: enter, end: leave } = s.route;
          const curve = Float32Array.from({ length: 65 }, (_, i) => s.gain * Math.sin(i*Math.PI/128));
          envelope.setValueCurveAtTime(curve, start + enter, 1.2);
          if (leave < span) envelope.setValueCurveAtTime(curve.reverse(), start + leave - 1.2, 1.2);
        }
        node.start(start + s.from, s.offset, s.duration);
        bag.push(() => { node.stop(); node.disconnect(); gain.disconnect(); });
      }
      if (card) {
        // 与实机一致，一首主曲占一个音乐声部，以实际片数扣全场节点预算。
        // 跨曲淡出保留名额至尾端。调度动作单独入列，不能改变实战请求的尾音索引。
        const sources = [], events = [...scene.calls];
        for (const [route, nodes] of parts) {
          let free;
          events.push({ f: route.start * 60, music(at) {
            free = lab.mix.reserve('music', route.id, 1, at,
              () => nodes.forEach(node => node.stop(time.facade.currentTime)), nodes.length);
            check(free, '主曲声部不足 ' + route.id);
          } });
          events.push({ f: route.end * 60, music: () => free() });
        }
        events.sort((a, b) => a.f - b.f);
        for (const e of events) {
          const at = start + e.f/60;
          time.advance(at);
          if (e.music) { e.music(at); continue; }
          const params = { ...e, tailOf: sources[e.tailOf] };
          let source;
          if (e.key === '@duck') lab.duck(e.depth);
          else if (e.key === '@stop') lab.stop(e.loop);
          else if (e.key === '@cancel') sources[e.voice]?.stop(at);
          else if (e.key.startsWith('@')) lab[e.key.slice(1)](...(e.args || []));
          else if (e.loop) lab.loop(e.key, e.loop, params);
          else source = lab.play(e.key, params);
          sources.push(source);
        }
      }
      // 结束包络和兜底门由音频时钟执行。停止、失焦和换场不等待定时器。
      // 单音保留最前沿。整卡和乐曲短窗各自淡入，避免非零点的切片发出咔嗒声。
      if (scene.single) output.gain.setValueAtTime(1, start);
      else {
        output.gain.setValueAtTime(0, start);
        output.gain.linearRampToValueAtTime(1, start + (card ? .012 : .004));
      }
      output.gain.setValueAtTime(1, Math.max(start, end - (card ? .08 : .012)));
      output.gain.linearRampToValueAtTime(0, end - (raw ? 0 : mix.latency/ctx.sampleRate));
      // 监听动作只平滑改变独立音量级，保持闪避曲线完整。
      const trims = card ? Object.keys(mix.limits).map(id => {
        const param = lab.mix.volume(id);
        return [lane(id), param, param.value];
      }) : [];
      return { start, end, dispose,
        mask(on, first = false) {
          for (const [key, param, level] of trims) {
            const gain = on.includes(key) ? level : 0;
            if (first) param.value = gain;
            else {
              param.cancelAndHoldAtTime(ctx.currentTime);
              param.linearRampToValueAtTime(gain, ctx.currentTime + .035);
            }
          }
        },
      };
    } catch (err) {
      dispose();
      throw err;
    }
  }
  return { library, build, all, rate };
})();
