// 三栏只消费同一条规则回放。轻量的旧双车页面不需要这些依赖，也不会初始化任何战斗。
export async function compare(scene, params) {
  for (const file of ['platform', 'input', 'stage-cars', 'state', 'ui', 'terrain-fields', 'terrain-london',
    'terrain-water', 'terrain-climate', 'terrain', 'terrain-motion', 'terrain-rigging', 'terrain-stations',
    'terrain-works', 'terrain-damage', 'camp', 'camp-ui', 'battle-effects', 'battle-mobs', 'convoy',
    'steam-circuit', 'gauntlet', 'battle']) await import('../js/' + file + '.js');
  SA.S.load({ preview: true });
  SA.go = SA.UI.topbar = () => {};
  const { K, SPR, TurnBox, Battle } = SA;
  const { width: W, height: H } = scene, floor = 296;
  const rack = document.querySelector('section'), nav = document.querySelector('nav');
  const play = document.querySelector('#play'), slow = document.querySelector('#slow');
  const grade = document.querySelector('#grade'), cursor = document.querySelector('input');
  const pausePath = play.querySelector('path').getAttribute('d');
  const slopes = ['flat', 'down', 'up'];
  let slope = Math.max(0, slopes.indexOf(params.get('grade')));

  // 历史构筑保留原样，只在内存副本上换双节裙板或添加反装炮。受撞组复用实际掉头回归的短车。
  const collection = {
    track: 'garden.4', short: 'deep.1', twin: 'garden.3', skirt: 'deep.2', long: 'garden.5',
    rear: 'garden.4', wreck: 'garden.5', crash: 'deep.1',
  };
  function vehicle(id) {
    if (id === 'crash') return SA.CampUI.terrainTrial('quarry', true).trial.vehicle;
    const entry = SA.SIDE_LINES.flatMap(l => l.episodes).find(e => e.id === collection[id]);
    const cells = structuredClone(entry.cells);
    if (id === 'skirt') {
      for (const p of cells) if (p[3] === 'quad') p[6] = { look: 'skirtfort', unique: 'quad:skirtfort' };
    }
    if (id === 'rear') cells.push([0, 6, 3, 'cannon', 4, 0, { facing: -1 }]);
    return SA.V.fromCells(entry.vehicleName, cells);
  }

  // 使用固定步本身决定能否掉头、时长与何时翻向。录完两趟后播放、倒拖和放大都不再推进战斗。
  function record(id) {
    const d = Battle.debug, dt = 1 / 60;
    const terrain = slope ? SA.CampUI.chassisTrial(slopes[slope]).terrain : 'flat';
    const b = d.startSeeded({ mode: 'friendly', terrain, sandboxVehicle: vehicle(id), enemyVehicle: vehicle('track') }, 32);
    b.headless = true;
    b.replayDriver = () => {};
    d.place('p', 1100); d.place('e', 2200);
    let before = null;
    const s = b.p, frames = [], width = K.COLS * K.CELL + SPR.PADX * 2;
    const length = (s.frontCol - s.minCol + 1) * K.CELL;
    const originX = s.pivX, originY = s.yo || 0;
    function sample() {
      frames.push({ time: b.t, progress: s.turn?.progress || 0, fromFacing: s.turn?.fromFacing || s.facing,
        x: s.pivX - originX, y: (s.yo || 0) - originY - s.tipLift,
        pivotX: s.facing > 0 ? s.pivX - s.x : s.x + width - s.pivX,
        grade: Math.atan(s.kw || 0), tilt: Math.atan(s.kw || 0) - s.facing * (s.tipAxis?.sign ?? 1) * s.tip,
        facing: s.facing, elev: { ...s.elev }, phase: s.anim.phase });
    }
    function hold(steps) {
      for (let i = 0; i < steps; i++) { sample(); d.step(dt); }
    }
    // 只在第一次起转和实物损毁时各取一次外形。毁前副本重建自己的占格，倒拖时不会读到毁后的血量。
    function pose(v, frame) {
      const car = { v, occ: v === s.v ? s.occ : SA.V.occ(v), occS: v === s.v ? s.occS : SA.V.occ(v, 'side'),
        heat: s.heat, heatMax: s.heatMax, water: s.water, waterMax: s.waterMax };
      // 侧挂半透明采样只用于分离伸出整车的外沿，交接与旧稿仍用不透明原画。
      const shell = TurnBox.trace(side(car, frame, true), frames[0].pivotX, length, true);
      return { car, shell };
    }
    hold(20);
    for (let pass = 0; pass < 2; pass++) {
      if (!d.requestTurn()) break;
      let struck = false;
      do {
        if (id === 'wreck' && !before && s.turn?.progress >= 0.25) {
          before = { ...pose(SA.V.clone(s.v), frames[0]), end: frames.length };
          d.damage('p', 4, 10, 'body', 10000);
        }
        // 冲量取回归里的同一条件，悬挂自行判定吸收或失去支撑，画笔不得越过真实朝向。
        if (id === 'crash' && !struck && s.turn && s.turn.elapsed + dt >= s.turn.duration / 2) {
          struck = true; s.tipV = 0.025;
        }
        d.step(dt);
        sample();
      } while (s.turn && !b.done);
      hold(32);
      if (s.facing > 0) break;
    }
    return { ...pose(s.v, frames[before?.end || 0]), frames, length, before, id };
  }

  function side(car, frame, dimSide = false) {
    return SPR.renderVehicle(car.v, { key: 'box', dimSide, occ: car.occ, t: frame.time, phase: frame.phase,
      elev: frame.elev, heat: car.heat / car.heatMax, water: car.water / car.waterMax });
  }
  function panel(parent, w, h) {
    const button = document.createElement('button'), canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    button.append(canvas); parent.append(button);
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    return { button, g };
  }
  let reel, tick = 0, running, rate = 1, last, solo;
  const panes = ['base', 'a', 'b'].map(take => {
    const { g, button } = panel(rack, W, H);
    button.dataset.take = take;
    button.onclick = () => focus(solo === take ? null : take);
    return { take, button, g };
  });
  function focus(take) {
    solo = take;
    rack.classList.toggle('solo', !!take);
    for (const pane of panes) pane.button.hidden = !!take && pane.take !== take;
    draw();
  }
  function draw() {
    cursor.value = Math.floor(tick);
    const { frames, length, before } = reel, frame = frames[+cursor.value];
    const { car, shell } = before && +cursor.value < before.end ? before : reel;
    const options = { ...frame, canvas: side(car, frame) };
    const yaw = frame.progress * Math.PI;
    const span = Math.abs(Math.cos(yaw)) * length / 2 + Math.sin(yaw) * shell.half;
    for (const { take, g, button } of panes) {
      if (button.hidden) continue;
      g.drawImage(scene, 0, 0);
      g.save();
      g.translate(W / 2, floor);
      g.rotate(frame.grade);
      // 接触影跟随整车投影。坡面与原车共用同一支点，碰撞造成的抬升只旋转车，不旋转地面。
      g.fillStyle = '#1b1922'; g.fillRect(-W, -2, W * 2, 8);
      g.fillStyle = '#94705a'; g.fillRect(-W, -2, W * 2, 2);
      for (let i = 0; i < 3; i++) {
        g.fillStyle = ['#110e1638', '#100c145c', '#0e0b128c'][i];
        const r = span + 16 - i * 6;
        const radius = Math.round(13 + Math.sin(yaw) * length * 0.08 - i * 3);
        for (let y = -radius; y <= radius; y++) {
          const dx = Math.round(r * Math.sqrt(1 - (y / radius) ** 2));
          g.fillRect(-dx, y + 2, dx * 2, 1);
        }
      }
      g.rotate(-frame.grade);
      g.translate(frame.x, frame.y);
      g.rotate(frame.tilt);
      if (take === 'base') SA.TurnView.draw(g, { ...car, elev: frame.elev }, options);
      else {
        // 抬头观察步改在承重脚处旋转。先绕真支点倾斜，再回到整车中轴偏航，避免半圈时横跳半个底盘。
        g.translate((frames[0].pivotX - frame.pivotX) * frame.facing, 0);
        TurnBox.draw(g, shell, { ...options, pivotX: frames[0].pivotX }, take === 'b');
      }
      g.restore();
    }
  }
  function playState(value) {
    running = value;
    play.querySelector('path').setAttribute('d', running ? pausePath : 'M5 3L21 12L5 21Z');
  }
  function select(id) {
    reel = record(id);
    for (const b of nav.children) b.setAttribute('aria-pressed', b.dataset.car === id);
    cursor.max = reel.frames.length - 1;
    grade.querySelector('path').setAttribute('d', ['M2 13H22V16H2Z', 'M2 6L22 16V19L2 9Z', 'M2 16L22 6V9L2 19Z'][slope]);
    tick = 0; last = null;
    draw(); playState(true);
  }
  for (const id of Object.keys(collection)) {
    const { g, button } = panel(nav, 108, 64);
    const v = vehicle(id);
    if (id === 'wreck') v.body[4][8].hp = 0;
    const canvas = SPR.renderVehicle(v, { key: 'catalog' });
    const shell = TurnBox.trace(canvas, 0, 0);
    const k = Math.min(100 / (shell.right - shell.left), 56 / (shell.bottom - shell.roof));
    g.translate(54, 60); g.scale(k, k);
    g.drawImage(canvas, -(shell.left + shell.right) / 2 - canvas.originX, -K.ROWS * K.CELL - canvas.originY);
    button.dataset.car = id;
    button.onclick = () => select(id);
  }
  play.onclick = () => playState(!running);
  slow.onclick = () => { rate = rate === 1 ? 0.25 : 1; slow.setAttribute('aria-pressed', rate < 1); };
  cursor.oninput = () => { playState(false); tick = +cursor.value; draw(); };
  grade.onclick = () => { slope = (slope + 1) % slopes.length; select(reel.id); };
  document.querySelector('#reset').onclick = () => { tick = 0; draw(); playState(true); };
  function update(now) {
    if (last && running) {
      tick = (tick + Math.min(80, now - last) * 0.06 * rate) % reel.frames.length;
      draw();
    }
    last = now;
    requestAnimationFrame(update);
  }
  document.querySelector('main').hidden = false;
  const initial = params.get('car'), take = params.get('take');
  select(Object.hasOwn(collection, initial) ? initial : 'twin');
  if (panes.some(p => p.take === take)) focus(take);
  window.TurnLab = { get reel() { return reel; } };
  requestAnimationFrame(update);
}
