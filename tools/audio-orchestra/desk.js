// 实时播放、定位与单音共用同一个传输控制器。换场先撤销前一个下载及所有输出。
'use strict';
window.deskReady = Orchestra.library().then(library => {
  const { all, build, rate } = Orchestra;
  let ctx, pending, current, timer, cache, paused = false, frame = 0;
  let queue = Promise.resolve();
  const listeners = new Set();
  const onChange = value => listeners.forEach(fn => fn(value));
  // 直链只选中资源，首个声音仍需用户手势。短曲交接和单曲试听分开寻址。
  function selection() {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); }
    catch { return library.scenes[0]; }
    if (id === 'music' || id === 'sfx') return null;
    if (id.startsWith('sfx/')) {
      const [, key, index = '0', extra] = id.split('/');
      // 旧书签的序号可能跨过一轮。只在同一键的获选变体里循环，非法输入仍回到首卡。
      const rows = library.singles.get(key);
      if (rows && extra == null && /^\d+$/.test(index) && Number.isSafeInteger(Number(index)))
        return rows[Number(index) % rows.length];
      return library.scenes[0];
    }
    if (id.startsWith('music/')) return library.songs.get(id.slice(6)) || library.scenes[0];
    return library.scenes.find(s => s.id === id) ||
      library.songs.get(id || new URLSearchParams(location.search).get('track')) || library.scenes[0];
  }
  let last = selection();
  const solo = new Set(), mute = new Set();
  const heard = () => all.filter(k => !mute.has(k) && (!solo.size || solo.has(k)));
  // 片长固定为 900 步。播放位置只跟音频时钟，排程开始前保持所选帧。
  function position() {
    const elapsed = current ? Math.max(0, ctx.currentTime - current.start) : 0;
    return Math.min(900, frame + Math.floor(elapsed * 60));
  }
  function state() {
    return { selected: last?.id, loading: !!pending && !current, playing: !!current,
      single: !!last?.single, index: last?.index, paused, frame: position(),
      start: current?.start, end: current?.end, clock: ctx?.currentTime, heard: heard(),
      solo: [...solo], mute: [...mute], wall: !last || !!last.preview };
  }
  function halt() {
    clearTimeout(timer);
    pending?.abort();
    current?.dispose();
    pending = current = null;
  }
  function stop() {
    halt();
    paused = false;
    frame = 0;
    cache = null;
    onChange(state());
  }
  // 拖动、按帧微调和高潮定位都只停车。恢复前不发请求、不重跑规则或另行派发动作。
  function seek(next = position()) {
    if (!last?.calls) return;
    halt();
    frame = Math.max(0, Math.min(900, Math.round(next)));
    paused = true;
    onChange(state());
  }
  // 中段起播须保留既有持续声、空间尾声和闪避。按当前组合用原调度器离线混一张 15 秒卡，
  // 只保留这一份成片，之后逐样本定位。调度图销毁以后才给实际声卡连接唯一播放源。
  async function resume(scene, from, signal) {
    const lanes = heard(), key = lanes.join('/');
    if (cache?.key !== key) {
      const offline = new OfflineAudioContext(2, 15 * rate, rate);
      const player = await build(offline, library, scene, signal);
      try {
        signal.throwIfAborted();
        player.mask(lanes, true);
        const buffer = await offline.startRendering();
        signal.throwIfAborted();
        cache = { key, buffer };
      } finally { player.dispose(); }
    }
    const source = ctx.createBufferSource();
    source.buffer = cache.buffer;
    source.connect(ctx.destination);
    const start = ctx.currentTime + .015;
    source.start(start, from / 60);
    return { start, end: start + (900 - from) / 60, dispose() { source.stop(); source.disconnect(); } };
  }
  // 定时器只回收已经结束的节点。若上次离线渲染已开始，等原图退出再建立下一张图。
  async function play(scene = last, from = 0) {
    if (!scene) return;
    if (from === 900) return seek(900);
    halt();
    if (last !== scene || !from) cache = null;
    paused = false;
    frame = from;
    const token = pending = new AbortController();
    last = scene;
    onChange(state());
    try {
      ctx ||= new AudioContext({ sampleRate: rate });
      if (ctx.state !== 'running') await ctx.resume();
      token.signal.throwIfAborted();
      const job = queue.then(() => {
        token.signal.throwIfAborted();
        return from ? resume(scene, from, token.signal) : build(ctx, library, scene, token.signal);
      });
      queue = job.then(() => {}, () => {});
      const handle = await job;
      if (token.signal.aborted) return handle.dispose();
      current = handle;
      current.mask?.(heard(), true);
      timer = setTimeout(scene.calls ? () => seek(900) : stop, Math.ceil((current.end - ctx.currentTime) * 1000) + 80);
      onChange(state());
    } catch (error) {
      if (!token.signal.aborted) {
        stop();
        throw error;
      }
    }
  }
  function hold() {
    if (!last?.calls) return;
    if (paused) play(last, frame).catch(console.error);
    else if (pending || current) seek();
  }
  // 六个监听组互斥划分七条总线。独奏和静音冲突时以同组最后一次操作为准。
  function switchLane(k, isolate) {
    if (!last?.calls || !all.includes(k)) return;
    const selected = isolate ? solo : mute;
    (isolate ? mute : solo).delete(k);
    if (selected.has(k)) selected.delete(k);
    else selected.add(k);
    // 暂停时只改选择。中段在播时先停止当前成片，保持此刻位置后再按新组合出声。
    if (frame && !paused && (current || pending)) {
      play(last, position()).catch(console.error);
      return;
    }
    current?.mask(heard());
    onChange(state());
  }
  for (const type of ['pagehide', 'blur']) window.addEventListener(type, stop);
  window.addEventListener('hashchange', () => {
    last = selection();
    stop();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.code === 'Escape') stop();
    if (event.code === 'Space' && event.target === document.body) {
      event.preventDefault();
      if (last?.calls && (current || pending || (paused && frame < 900))) hold();
      else play().catch(console.error);
    }
  });
  return { library, play, stop, hold, seek, position, switchLane, state,
    observe(fn) { listeners.add(fn); fn(state()); return () => listeners.delete(fn); } };
});

// 开发页只沿用制作人确认过的控件、原曲名和清单键。所有按钮共用原生点击、触控和键盘操作。
window.deskReady.then(desk => {
  const byId = id => document.getElementById(id);
  const replay = byId('replay'), stop = byId('stop');
  const targets = new Map(), strips = [];
  function add(parent, tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  const pressed = (node, enabled) => node.setAttribute('aria-pressed', String(enabled));
  function select(parent, item, name, keys) {
    const key = (item.preview ? 'music/' : item.single ? 'sfx/' : '') + item.id;
    const button = add(parent, 'button', name);
    targets.set(key, button);
    button.dataset.key = key;
    if (keys.length) {
      add(button, 'small', keys.slice(0, 4).join(' '));
      if (keys.length > 4) button.title = keys.join(' ');
    }
    // 用户按键时才播放。复制地址只保留定位，不会因写入锚点再次触发换场。
    button.onclick = () => {
      const state = desk.state();
      let chosen = item;
      if (item.single && state.single && state.selected === item.id) {
        const variants = desk.library.singles.get(item.id);
        chosen = variants[(state.index + 1) % variants.length];
      }
      const hash = item.single ? key + '/' + chosen.index : (item.preview ? 'music/' : '') + encodeURIComponent(item.id);
      history.replaceState(null, '', '#' + hash);
      desk.play(chosen).catch(console.error);
    };
  }
  for (const scene of desk.library.scenes) {
    if (scene.terrain) select(byId('battle'), scene, scene.id, [scene.terrain]);
    else if (scene.id === 'garage') select(byId('menu'), scene, ['title', 'garage', 'arena'].join(' '), []);
    else select(byId('menu'), scene, scene.id, []);
  }
  for (const key of Orchestra.all) {
    const strip = add(byId('lanes'), 'div', '');
    strip.className = 'strip';
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', key);
    add(strip, 'b', key);
    const solo = add(strip, 'button', '独奏'), mute = add(strip, 'button', '静音');
    solo.onclick = () => desk.switchLane(key, true);
    mute.onclick = () => desk.switchLane(key, false);
    strips.push({ key, strip, solo, mute });
  }
  // 保持 W3 清单分组及曲目顺序。长清单在卡面列前四个场景，完整键序列保留在原生标题。
  const groups = new Map();
  for (const track of desk.library.music.tracks) {
    if (!groups.has(track.group)) {
      add(byId('music'), 'h3', track.group);
      const list = add(byId('music'), 'div', '');
      list.className = 'songs';
      groups.set(track.group, list);
    }
    select(groups.get(track.group), track, track.name, track.scenes.filter(k => k !== track.name));
  }
  // 单音不另建播放器。按现有监听组分区，同键再次点击换变体，重播和直链保留当前变体。
  for (const lane of Orchestra.all) {
    const variants = [...desk.library.singles.values()].filter(rows => rows[0].lane === lane);
    if (!variants.length) continue;
    add(byId('sfx'), 'h3', lane);
    const list = add(byId('sfx'), 'div', '');
    list.className = 'songs';
    for (const [item] of variants) select(list, item, item.id, []);
  }
  // 定位只选实际派发中的代表动作。关键时刻随重采移动，延迟进入的乐句按实际起音标记。
  const focus = {
    open: 'blast.exit', hall: 'blast.', tunnel: 'ordnance.heavy', floe: 'ice.crack', channel: 'splash.column',
    crystal: 'cover.glass', crates: 'cover.crate', retort: 'cover.masonry', medium: 'ordnance.medium',
    rail: 'cover.rail', cauldron: 'mob.pot-breach', armor: 'mob.pot-deflect', sentry: 'mob.armor-round',
    skirmish: 'mob.frame-break', heavy: 'ordnance.heavy', garage: 'war.ui.install',
  };
  const marks = new Map(desk.library.scenes.map(scene => {
    const key = focus[scene.id] || scene.id;
    return [scene.id, scene.calls.find(e => e.key.startsWith(key))];
  }));
  const hold = byId('hold'), timeline = byId('timeline'), cursor = byId('cursor');
  const moment = byId('moment'), readout = byId('readout');
  let tick;
  function progress() {
    const step = desk.position();
    cursor.value = step;
    const seconds = (step / 60).toFixed(2) + ' s';
    cursor.setAttribute('aria-valuetext', seconds + ' · ' + step);
    readout.textContent = seconds + '\n' + step + ' / 900';
  }
  function follow() {
    progress();
    tick = requestAnimationFrame(follow);
  }
  hold.onclick = desk.hold;
  cursor.onpointerdown = () => desk.seek();
  cursor.oninput = () => desk.seek(cursor.valueAsNumber);
  moment.onclick = () => desk.seek(Number(moment.dataset.frame) - 15);
  replay.onclick = () => desk.play().catch(console.error);
  stop.onclick = desk.stop;
  desk.observe(state => {
    cancelAnimationFrame(tick);
    const card = !state.wall && !state.single;
    hold.hidden = timeline.hidden = readout.hidden = !card;
    hold.parentElement.classList.toggle('with-time', card);
    if (card) {
      const action = marks.get(state.selected);
      moment.hidden = !action;
      if (action) {
        const seconds = action.f / 60 + (action.delay || 0);
        moment.dataset.frame = Math.round(seconds * 60);
        moment.style.setProperty('--cue', (seconds / 15 * 100) + '%');
        moment.textContent = seconds.toFixed(2) + ' s';
        moment.title = [action.key, moment.textContent, action.f].join(' · ');
        moment.setAttribute('aria-label', moment.title);
      }
      cursor.setAttribute('aria-label', state.selected);
      hold.disabled = state.paused ? state.frame === 900 : !(state.playing || state.loading);
      hold.textContent = state.paused ? '继续' : '暂停';
      if (state.playing) follow();
      else progress();
    }
    const active = (state.wall ? 'music/' : state.single ? 'sfx/' : '') + state.selected;
    for (const [key, button] of targets) {
      button.classList.toggle('selected', key === active);
      button.setAttribute('aria-current', String(key === active));
      pressed(button, key === active && state.playing);
      button.setAttribute('aria-busy', String(key === active && state.loading));
    }
    replay.disabled = !state.selected;
    stop.disabled = !(state.loading || state.playing || state.paused);
    for (const { key, strip, solo, mute } of strips) {
      mute.disabled = solo.disabled = state.wall || state.single;
      strip.classList.toggle('dim', state.single ? desk.library.singles.get(state.selected)[0].lane !== key : state.wall || !state.heard.includes(key));
      pressed(solo, !state.wall && state.solo.includes(key));
      pressed(mute, !state.wall && state.mute.includes(key));
    }
  });
  const locate = () => {
    if (['#music', '#sfx'].includes(location.hash)) byId(location.hash.slice(1)).scrollIntoView({ block: 'start' });
    else document.querySelector('button.selected')?.scrollIntoView({ block: 'center' });
  };
  if (location.hash || location.search) locate();
  window.addEventListener('hashchange', locate);
});
