// 同一局回放在同一步依次投影四次。换稿、放大与转面都不向固定步写入新的驾驶指令。
(() => {
  'use strict';
  const { Battle, CampUI, Gauntlet, SceneryStudy: study } = SA;
  const params = new URLSearchParams(location.search);
  const q = css => document.querySelector(css), rack = q('section'), nav = q('nav div');
  const cursor = q('input'), play = q('#play'), quiet = q('#quiet'), slow = q('#slow');
  const stopPath = play.querySelector('path').getAttribute('d');
  SA.S.load({ preview: true });
  // 独立页的铁匠铺固定晴天。原画笔会把随机天气写回会话，不能让切图改变首页偏好。
  SA.HomeScene = { ...SA.HomeScene, weather: () => 'sun' };
  const extra = ['quarry', 'ridge', 'short', 'wide', 'original', 'notch', 'deep', 'spur', 'basin', 'wall',
    'lane-dirt', 'lane-grass', 'lane-mud', 'lane-stone', 'lane-snow', 'lane-ice', 'lane-marsh'];
  const scenes = Object.keys(SA.Scenes.NAMES), maps = [...Object.keys(SA.TERRAINS), ...extra];
  const fields = maps.concat(scenes.filter(k => k !== 'rural'));
  const surface = document.createElement('canvas');
  surface.width = 960; surface.height = 540;
  let track, id, step, first, solo, running, last, position, quietSet, shots, previous;
  let face = Number(params.get('face')) & 3, rate = 1;
  let silence = ['before', 'after'].includes(params.get('quiet')) ? params.get('quiet') : null;

  // 十二图默认复用真实突围签位。附加场景单独落在平地，避免把场地背景的名字当成物理地形。
  function start() {
    track?.dispose();
    const field = scenes.includes(id) ? 'flat' : id;
    const convoy = Gauntlet.byField(field) && params.get('convoy') !== '0';
    const trial = convoy ? CampUI.convoyTrial(field, false) : CampUI.terrainTrial(field, false);
    step = shots = 0; quietSet = false;
    track = Battle.debug.playback({ ...trial, p: trial.trial.vehicle, e: trial.enemyVehicle,
      dt: 1 / 60, manual: true, seed: 20261230,
      onEvent(type, e) { if (type === 'gauntlet' && e.action === 'battery') shots++; } });
    const b = track.state;
    b.opts.scene = scenes.includes(id) ? id : trial.scene;
    first = convoy ? (id === 'tower' || id === 'clock' ? 540 : id === 'dover' ? 150 : 60) : 0;
    // 暂停在固定的预热终点后挂画布。只有一个战斗副本和一套投射物。
    while (step < first && !track.done) advance();
    track.attach(surface);
    // 观众与动物独立于战斗种子，回拖重建时也还原这套演出班底。
    SA.Scenes.beginAnimals(20261230);
    quiet.hidden = !b.ter.works?.batteries.length;
    quiet.setAttribute('aria-pressed', String(!!silence));
    q('#cross').style.display = silence ? '' : 'none';
  }
  function advance() {
    const b = track.state;
    if (silence && !quietSet && b.gauntlet) {
      const p = b.ter.works.falling.find(p => p.source === 'battery');
      // 只在这个对照组提前进入场间休整。撤回预告、保留在途及结算由原地形步负责。
      if (p && (silence === 'before' ? p.delay > 0 && p.delay <= 0.22 : p.delay < -0.08)) {
        const g = b.gauntlet;
        g.quiet = true; g.clearAt = b.t; g.quietUntil = b.t + SA.Config.get('rules').league.gauntlet.quiet;
        quietSet = true;
      }
    }
    track.step({ right: !!b.gauntlet && step < 600, x: 1080, y: 568,
      fire: step > 88 && step % 220 < 95, actions: step ? [] : ['all'] });
    step++;
  }
  const panes = ['base', 'a', 'b', 'c'].map(take => {
    const button = document.createElement('button'), pane = document.createElement('canvas');
    pane.width = surface.width; pane.height = surface.height;
    button.dataset.take = take;
    button.append(pane); rack.append(button);
    button.onclick = () => focus(solo === take ? null : take);
    return { button, take, g: pane.getContext('2d', { alpha: false }) };
  });
  function render() {
    const cam = track.state.cam, saved = cam.side;
    try {
      cam.side = face;
      for (const pane of panes) {
        if (pane.button.hidden) continue;
        study.take = pane.take;
        track.draw();
        pane.g.drawImage(surface, 0, 0);
      }
    } finally {
      cam.side = saved;
      study.take = 'base';
    }
    cursor.value = step - first;
  }
  function focus(take) {
    solo = take;
    rack.classList.toggle('solo', !!take);
    for (const pane of panes) pane.button.hidden = !!take && pane.take !== take;
    render();
  }
  function run(on) {
    running = on;
    play.querySelector('path').setAttribute('d', on ? stopPath : 'M5 3L21 12L5 21Z');
  }
  function select(key) {
    clearTimeout(scrub);
    id = fields.includes(key) ? key : 'dover';
    last = null; previous = null; position = 0;
    for (const b of nav.children) b.setAttribute('aria-pressed', String(b.dataset.field === id));
    start(); render(); run(true);
  }
  // 归档缩略图只用作跳转。四幅运动画面始终由当前主仓代码绘制。
  for (const key of ['clock', 'dover', 'tower', 'channel', 'crystal', 'floe', 'pumphouse', 'pithead', 'logging']) {
    const b = document.createElement('button'), img = new Image();
    b.dataset.field = key;
    img.alt = ''; img.src = 'terrain-exhibit/' + key + '.webp';
    b.append(img); nav.append(b);
    b.onclick = () => select(key);
  }
  function skip(n) { select(fields[(fields.indexOf(id) + fields.length + n) % fields.length]); }
  q('#prev').onclick = () => skip(-1);
  q('#next').onclick = () => skip(1);
  q('#reset').onclick = () => select(id);
  play.onclick = () => run(!running);
  slow.onclick = () => { rate = rate === 1 ? 0.25 : 1; slow.setAttribute('aria-pressed', rate < 1); };
  q('#face').onclick = () => { face = (face + 1) % 4; render(); };
  quiet.onclick = () => { silence = silence ? null : 'before'; select(id); };
  function seek(target) {
    if (first + target < step) start();
    while (step < first + target && !track.done) advance();
    render();
  }
  // 连续向后拖只计算最后一次定位。塔楼与钟楼要从第零步追到九秒，不能给每个指针事件排一整局。
  let scrub;
  function land() { clearTimeout(scrub); seek(position); }
  cursor.oninput = e => {
    run(false);
    position = +cursor.value;
    clearTimeout(scrub);
    if (e?.isTrusted && position < step - first) scrub = setTimeout(land, 65);
    else land();
  };
  cursor.onchange = land;
  function update(now) {
    if (last && running) {
      position += Math.min(100, now - last) * 0.06 * rate;
      if (position > +cursor.max || track.done) select(id);
      else if (position >= step - first + 1 && (solo || !previous || now - previous >= 31)) {
        seek(Math.floor(position));
        previous = now;
      }
    }
    last = now;
    requestAnimationFrame(update);
  }
  const key = params.get('terrain'), take = params.get('take');
  select(key);
  if (panes.some(p => p.take === take)) focus(take);
  // 链接可直接停在指定规则步，便于核对极短的出膛闪光与在途落点。
  if (params.has('frame')) {
    cursor.value = params.get('frame');
    cursor.oninput();
  }
  window.SceneryLab = { select, fields, get state() { return track.state; }, get shots() { return shots; },
    get quietSet() { return quietSet; }, get field() { return id; } };
  requestAnimationFrame(update);
})();
