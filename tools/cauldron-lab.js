// 两次广场追车与四场真实击毁。时间条只重建驾驶输入，灯柱、锅车、撤退与射击都由实战规则产生。
(() => {
  'use strict';
  const url = new URLSearchParams(location.search);
  // 帧号只裁剪时间条。全部从开局起算，不移动锅车、不改耐久，也不在指定帧补画碎件。
  const clips = {
    bullet: { terrain: 'tower', seed: 20261236, frame: 3229 },
    shell: { terrain: 'tower', seed: 20261244, frame: 2373 },
    rim: { terrain: 'parade', seed: 20261232, frame: 1892, pair: true },
    far: { terrain: 'clock', seed: 20261243, frame: 840, pair: true },
  };
  const clip = Object.hasOwn(clips, url.get('scene')) && clips[url.get('scene')];
  const seed = clip ? clip.seed : url.get('seed') === '20261237' ? 20261237 : 20261233;
  const q = selector => document.querySelector(selector);
  const canvas = q('canvas'), cursor = q('input'), play = q('#play'), slow = q('#slow');
  const pause = play.querySelector('path').getAttribute('d');
  SA.S.load({ preview: true });
  let track, step, position, previous, running, rate = 1, pending;
  const drive = new Map();
  const held = new Map();

  if (clip) {
    cursor.min = clip.frame - 100;
    cursor.max = clip.frame + 390;
    q('#left').hidden = q('#right').hidden = true;
  }

  // 追车由四足主车手动停火，僚机照常行动。击毁时由原 AI 驾驶单车或双车。
  function start() {
    track?.dispose();
    const { primary, wingman } = SA.S.Blueprints.previewConvoy(false);
    const terrain = clip ? clip.terrain : 'parade', gauntlet = SA.Gauntlet.plan(terrain);
    const pair = (a, b) => ({ allies: [{ vehicle: a }, { vehicle: b, wingman: true }], wingman: true });
    const team = !clip ? pair(SA.S.Blueprints.previewConvoy(true).primary, wingman)
      : clip.pair ? pair(wingman, primary) : { p: primary };
    track = SA.Battle.debug.playback({ terrain, gauntlet, manual: !clip, seed, ...team, e: gauntlet.vehicles.at(-1).vehicle });
    if (!clip) track.state.fireMode = 'manual';
    step = 0;
    while (step < +cursor.min && !track.done) advance();
    track.attach(canvas);
    if (clip) track.state.onEvent = (type, data) => {
      // 每个固定步由回放器清空队列。爆风只取有引信实际起爆的一次接触通知。
      if (type === 'mob' && data.kind === 'cauldron' && (data.action === 'hit' || data.action === 'death'))
        track.state.presentation.push({ type, data });
      if (type === 'impact' && data.mobHit && data.splash)
        track.state.presentation.push({ type: 'mobBlast', data });
    };
    SA.Scenes.beginAnimals(seed);
  }
  function advance() {
    step++;
    if (clip) return track.step();
    const direction = drive.get(step) ?? (step > 205 ? 1 : 0);
    track.step({ left: direction < 0, right: direction > 0 });
  }
  function seek(end) {
    if (end < step) start();
    while (step < end && !track.done) advance();
    cursor.value = step;
    track.draw();
  }
  function run(on) {
    running = on;
    play.querySelector('path').setAttribute('d', on ? pause : 'M5 3L21 12L5 21Z');
  }
  function reset() {
    clearTimeout(pending);
    drive.clear();
    previous = null;
    position = +cursor.min;
    start();
    seek(position);
    run(true);
  }
  play.onclick = () => run(!running);
  q('#reset').onclick = reset;
  slow.onclick = () => { rate = rate === 1 ? 0.25 : 1; slow.setAttribute('aria-pressed', rate < 1); };
  // 长按箭头可抢车，松开按原线路前进。已操作的各步随时间条保留，重播才清空。
  function steer(key, dir) {
    if (dir) held.set(key, dir);
    else held.delete(key);
    const values = [...held.values()];
    q('#left').setAttribute('aria-pressed', values.includes(-1));
    q('#right').setAttribute('aria-pressed', values.includes(1));
  }
  for (const dir of [-1, 1]) {
    const button = q(dir < 0 ? '#left' : '#right');
    button.onpointerdown = e => { button.setPointerCapture(e.pointerId); steer(e.pointerId, dir); };
    button.onlostpointercapture = e => steer(e.pointerId, 0);
  }
  const keys = { ArrowLeft: -1, ArrowRight: 1, KeyA: -1, KeyD: 1 };
  window.onkeydown = e => {
    if (clip || e.target === cursor || e.altKey || e.ctrlKey || e.metaKey || !keys[e.code]) return;
    e.preventDefault();
    if (!e.repeat) steer(e.code, keys[e.code]);
  };
  window.onkeyup = e => { if (held.has(e.code)) steer(e.code, 0); };
  window.onblur = () => { held.clear(); steer(null, 0); };
  function land() { clearTimeout(pending); seek(position); }
  cursor.oninput = e => {
    run(false);
    clearTimeout(pending);
    position = +cursor.value;
    if (e?.isTrusted && position < step) pending = setTimeout(land, 65);
    else land();
  };
  cursor.onchange = land;
  function update(now) {
    if (running && previous) {
      position += Math.min(100, now - previous) * 0.06 * rate;
      if (position > +cursor.max || track.done) reset();
      else if (position >= step + 1) {
        if (held.size) {
          const dir = [...held.values()].at(-1);
          for (let i = step + 1; i <= position; i++) drive.set(i, dir);
        }
        seek(Math.floor(position));
      }
    }
    previous = now;
    requestAnimationFrame(update);
  }
  reset();
  if (url.has('frame')) { cursor.value = url.get('frame'); cursor.oninput(); }
  window.CauldronLab = { get state() { return track.state; } };
  requestAnimationFrame(update);
})();
