// 两次广场边援的隔离回放。时间条只重建驾驶输入，灯柱、锅车、撤退与射击都由实战规则产生。
(() => {
  'use strict';
  const url = new URLSearchParams(location.search), seed = url.get('seed') === '20261237' ? 20261237 : 20261233;
  const q = selector => document.querySelector(selector);
  const canvas = q('canvas'), cursor = q('input'), play = q('#play'), slow = q('#slow');
  const pause = play.querySelector('path').getAttribute('d');
  SA.S.load({ preview: true });
  let track, step, position, previous, running, rate = 1, pending;
  const drive = new Map();
  const held = new Map();

  // 四足主车和高抛僚机分别取自两个试驾副本。主车手动停火，僚机照常行动。
  function start() {
    track?.dispose();
    const { primary } = SA.S.Blueprints.previewConvoy(true);
    const { wingman } = SA.S.Blueprints.previewConvoy(false);
    const gauntlet = SA.Gauntlet.plan('parade');
    track = SA.Battle.debug.playback({ terrain: 'parade', gauntlet, manual: true, seed, wingman: true,
      allies: [{ vehicle: primary }, { vehicle: wingman, wingman: true }], e: gauntlet.vehicles.at(-1).vehicle });
    track.state.fireMode = 'manual';
    step = 0;
    while (step < +cursor.min) advance();
    track.attach(canvas);
    SA.Scenes.beginAnimals(seed);
  }
  function advance() {
    const direction = drive.get(++step) ?? (step > 205 ? 1 : 0);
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
    if (e.target === cursor || e.altKey || e.ctrlKey || e.metaKey || !keys[e.code]) return;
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
