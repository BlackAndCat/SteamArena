// 同车同帧的化学剖视比稿。固定步只跑一次，播放和倒拖只读结果，不切换实际战局或存档。
(() => {
  'use strict';
  const { SPR, V, K, Battle, PAL: P } = SA;
  const modes = { jet: 'steamjet', shell: 'cannon', ram: 'rocket_rack', spill: 'tank_s', flash: 'boiler_s' };
  const url = new URL(location.href), nav = document.querySelector('nav'), rack = document.querySelector('section');
  const play = document.querySelector('#play'), slow = document.querySelector('#slow'), cursor = document.querySelector('input');
  const pausePath = play.querySelector('path').getAttribute('d');
  const W = 324, H = 180, ground = 159, S = K.CELL;
  SA.S.load({ preview: true });
  SA.go = SA.UI.topbar = () => {};

  // 试驾车取同一个签位。炮击场只在内存图纸上把上下两个喷口换成同占位的直射炮。
  function record(id) {
    const rear = id === 'ram', hot = id === 'spill' || id === 'flash';
    const options = SA.CampUI.convoyTrial('parade', false, hot ? 'spill' : rear ? 'ram' : 'jet');
    const { trial } = options, d = Battle.debug, read = SA.ChemView.recorder();
    if (id === 'shell') {
      const layout = V.layout(trial.vehicle);
      layout.cells = layout.cells.filter(p => p.part !== 'flamer');
      layout.cells.find(p => p.part === 'steamjet').part = 'cannon';
      trial.vehicle = options.allies[0].vehicle = V.fromLayout(trial.vehicle.name, layout);
      trial.selected = 'cannon';
    }
    const b = d.startSeeded(options, trial.seed), s = b.p;
    b.gauntlet.nextPack = Infinity;
    b.intro = null;
    b.headless = b.frozen = true;
    b.fireMode = 'hold';
    d.step(7.2);
    if (hot) s.heat = (104 - 20) * s.heatCapacity;
    const { parts } = SA.SteamCircuit.layout(s.v);
    const tanks = parts.filter(p => p.id === 'tank_s');
    const middle = (Math.min(...parts.map(p => p.c)) + Math.max(...parts.map(p => p.c + p.w))) * S / 2;
    function breakPart(p, left = 0) {
      d.damage('p', p.r, p.c, 'body', s.v.body[p.r][p.c].hp - left);
    }
    b.onEvent = (type, e) => read.emit(b, type, e);
    const frames = [];
    for (let i = 0; i <= +cursor.max; i++) {
      b.keys.fire = i >= 46 && i < 110;
      b.keys.tap = (rear || id === 'shell') && i === 46;
      b.fireMode = b.keys.fire ? 'manual' : 'hold';
      const x = s.pivX + (rear ? -340 : 280);
      b.aimScreen = [(x - b.cam.x) * b.cam.z, (b.bridge.groundAt(x) - 62 - b.cam.y) * b.cam.z];
      // 破箱分别受击；连爆场先留两箱残血，再打破小炉。是否有实伤和溢水由原规则裁决。
      if (id === 'spill' && (i === 75 || i === 117)) breakPart(tanks[i === 75 ? 0 : 1]);
      if (id === 'flash' && i === 84) {
        for (const p of tanks) breakPart(p, 8);
        breakPart(parts.find(p => p.id === 'boiler_s'));
      }
      d.step(1 / 60);
      const frame = read.sample(b);
      const weapon = new Map(s.weapons.map(({ key }) => [key,
        [s.anim.recoilOf(key), s.anim.feedOf(key), s.anim.flashOf(key)]]));
      frames.push({ frame, v: V.clone(s.v), opts: {
        key: 'section', t: b.t, heat: s.heat / s.heatMax, store: frame.pressure, water: frame.water,
        moving: s.anim.drive.moving, elev: { ...s.elev },
        dyn: { phase: s.anim.phase, recoilOf: k => weapon.get(k)?.[0] || 0,
          feedOf: k => weapon.get(k)?.[1] || 0, flashOf: k => weapon.get(k)?.[2] || 0 },
      } });
    }
    return { frames, middle };
  }

  // 独立检修台不移动镜头。铆板、磨白的压条和地脚保持低对比，图纸始终对准同一停靠点。
  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c.getContext('2d');
  }
  const yard = canvas(W, H);
  function rect(x, y, w, h, color) {
    yard.fillStyle = color;
    yard.fillRect(x, y, w, h);
  }
  rect(0, 0, W, H, P.dark[1]);
  for (let x = 0; x < W; x += 54) {
    rect(x + 1, 0, 53, ground, P.dark[2]);
    rect(x + 1, 0, 1, ground, P.dark[3]);
    for (let y = 7; y < ground; y += 36) {
      rect(x + 4, y, 2, 2, P.dark[3]);
      rect(x + 4, y + 2, 2, 1, P.dark[1]);
    }
    for (let y = 0; y < 4; y++) rect(x + 14, 7 + y * 3, 30, 1, P.iron[0]);
    rect(x + 1, ground + 5, 51, 12, P.iron[0]);
    rect(x + 5, ground + 7, 3, 3, P.iron[2]);
    rect(x + 6, ground + 8, 2, 2, P.dark[0]);
  }
  rect(0, ground - 12, W, 14, P.dark[1]);
  rect(0, ground - 11, W, 1, P.iron[1]);
  rect(0, ground, W, 2, P.iron[3]);
  rect(0, ground + 2, W, 2, P.iron[1]);
  let reel, tick = 0, running = true, last, rate = 1, solo, enabled = true;
  const rows = ['base', 'a', 'b', 'c'].map(style => {
    const b = document.createElement('button'), g = canvas(W, H);
    b.dataset.take = style;
    b.append(g.canvas);
    rack.append(b);
    b.onclick = () => focus(solo === style ? null : style);
    return { style, g, b };
  });
  function focus(style) {
    solo = style;
    rack.classList.toggle('solo', !!solo);
    for (const row of rows) row.b.hidden = !!solo && solo !== row.style;
    draw();
  }
  function draw() {
    cursor.value = Math.floor(tick);
    const { v, opts, frame } = reel.frames[+cursor.value];
    const car = SPR.renderVehicle(v, opts);
    for (const { style, g, b } of rows) {
      if (b.hidden) continue;
      g.drawImage(yard.canvas, 0, 0);
      g.save();
      g.translate(W / 2 - reel.middle - SPR.PADX, ground - K.ROWS * S);
      g.drawImage(car, -car.originX, -car.originY);
      if (style !== 'base' && enabled) SA.ChemView.paint(g, frame, style);
      g.restore();
    }
  }
  function run(value) {
    running = value;
    play.querySelector('path').setAttribute('d', value ? pausePath : 'M5 3L21 12L5 21Z');
  }
  function select(id) {
    for (const b of nav.children) b.setAttribute('aria-pressed', b.dataset.scene === id);
    reel = record(id);
    tick = 0; last = null;
    enabled = true;
    draw(); run(true);
  }
  for (const [id, part] of Object.entries(modes)) {
    const b = document.createElement('button'), g = canvas(72, 50);
    b.dataset.scene = id;
    b.append(g.canvas); nav.append(b);
    const { w, h } = SA.fp(part);
    SPR.drawModule(g, part, 36 - w * S / 2, 25 - h * S / 2, { mt: 4, facing: id === 'ram' ? -1 : 1 });
    b.onclick = () => select(id);
  }
  play.onclick = () => run(!running);
  slow.onclick = () => { rate = rate === 1 ? 0.25 : 1; slow.setAttribute('aria-pressed', rate < 1); };
  cursor.oninput = () => { run(false); tick = +cursor.value; draw(); };
  document.querySelector('#reset').onclick = () => { tick = 0; draw(); run(true); };
  window.addEventListener('keydown', e => {
    if (!SA.Input.canStart(e) || e.repeat || e.shiftKey) return;
    if (e.code === 'KeyV') { enabled = !enabled; draw(); }
    if (e.code === 'Escape' && solo) focus(null);
  });
  function update(now) {
    if (last && running) {
      tick = (tick + Math.min(80, now - last) * 0.06 * rate) % reel.frames.length;
      draw();
    }
    last = now;
    requestAnimationFrame(update);
  }
  const scene = url.searchParams.get('scene'), take = url.searchParams.get('take');
  select(Object.hasOwn(modes, scene) ? scene : 'jet');
  if (rows.some(row => row.style === take)) focus(take);
  requestAnimationFrame(update);
})();
