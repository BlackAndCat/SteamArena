// 单一传输控制器。切换 A/B 和监听轨只更新节点参数；每次换场先撤销前一个下载及所有输出。
'use strict';
window.deskReady = Orchestra.library().then(library => {
  const { all, build, rate } = Orchestra;
  let ctx, pending, current, timer, side = 0;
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
      if (extra == null && /^\d+$/.test(index)) return library.singles.get(key)?.[Number(index)] || library.scenes[0];
      return library.scenes[0];
    }
    if (id.startsWith('music/')) return library.songs.get(id.slice(6)) || library.scenes[0];
    return library.scenes.find(s => s.id === id) ||
      library.songs.get(id || new URLSearchParams(location.search).get('track')) || library.scenes[0];
  }
  let last = selection();
  const solo = new Set(), mute = new Set();
  const heard = () => all.filter(k => !mute.has(k) && (!solo.size || solo.has(k)));
  function state() {
    return { selected: last?.id, loading: !!pending && !current, playing: !!current,
      single: !!last?.single, index: last?.index, compare: !!(last?.old || last?.original),
      side: last?.single && !last.original ? 1 : side, start: current?.start, end: current?.end, clock: ctx?.currentTime, heard: heard(),
      solo: [...solo], mute: [...mute], wall: !last || !!last.preview };
  }
  function stop() {
    clearTimeout(timer);
    pending?.abort();
    current?.dispose();
    pending = current = null;
    onChange(state());
  }
  // 定时器只回收已经结束的节点；停止点已排在音频时钟上，不随主线程忙碌后移。
  async function play(scene = last) {
    if (!scene) return;
    stop();
    const token = pending = new AbortController();
    last = scene;
    onChange(state());
    try {
      ctx ||= new AudioContext({ sampleRate: rate });
      if (ctx.state !== 'running') await ctx.resume();
      token.signal.throwIfAborted();
      const handle = await build(ctx, library, scene, token.signal);
      if (token.signal.aborted) return handle.dispose();
      current = handle;
      current.side(side, true);
      current.mask(heard(), true);
      timer = setTimeout(stop, Math.ceil((current.end - ctx.currentTime) * 1000) + 80);
      onChange(state());
    } catch (error) {
      if (!token.signal.aborted) {
        stop();
        throw error;
      }
    }
  }
  function compare(next) {
    if (!(last?.old || last?.original) || next === side) return;
    side = next;
    current?.side(side);
    onChange(state());
  }
  // 六个监听组互斥划分七条总线。独奏和静音冲突时以同组最后一次操作为准。
  function switchLane(k, isolate) {
    if (!last?.old || !all.includes(k)) return;
    const selected = isolate ? solo : mute;
    (isolate ? mute : solo).delete(k);
    if (selected.has(k)) selected.delete(k);
    else selected.add(k);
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
    if (event.code === 'KeyA') compare(0);
    if (event.code === 'KeyB') compare(1);
    if (event.code === 'Escape') stop();
    if (event.code === 'Space' && event.target === document.body) {
      event.preventDefault();
      play().catch(console.error);
    }
  });
  return { library, play, stop, compare, switchLane, state,
    observe(fn) { listeners.add(fn); fn(state()); return () => listeners.delete(fn); } };
});

// 开发页只沿用制作人确认过的控件、原曲名和清单键。所有按钮共用原生点击、触控和键盘操作。
window.deskReady.then(desk => {
  const byId = id => document.getElementById(id);
  const sides = [byId('old'), byId('fresh')], replay = byId('replay'), stop = byId('stop');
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
  sides.forEach((button, i) => { button.onclick = () => desk.compare(i); });
  replay.onclick = () => desk.play().catch(console.error);
  stop.onclick = desk.stop;
  desk.observe(state => {
    const active = (state.wall ? 'music/' : state.single ? 'sfx/' : '') + state.selected;
    for (const [key, button] of targets) {
      button.classList.toggle('selected', key === active);
      button.setAttribute('aria-current', String(key === active));
      pressed(button, key === active && state.playing);
      button.setAttribute('aria-busy', String(key === active && state.loading));
    }
    sides.forEach((button, i) => {
      button.disabled = !state.compare;
      pressed(button, !state.wall && state.side === i);
    });
    replay.disabled = !state.selected;
    stop.disabled = !(state.loading || state.playing);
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
