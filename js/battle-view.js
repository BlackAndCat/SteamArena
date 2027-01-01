/* 竞技场画面层：只负责画布、镜头、HUD、输入和视觉事件呈现。规则状态由 battle.js 提供接口。 */
window.SA = window.SA || {};
SA.BattleView = SA.BattleView || {};
SA.BattleView.create = function createBattleView(api) {
  const { h, K, T, M, P, C, PADX, W, H, GROUND, VY, VW, HALF } = api.constants;
  const alive = api.alive, clamp = api.clamp;
  const weaponGroup = w => SA.V.groupKey(w.cell);
  const groupHas = (s, group, id) => s.weapons.some(w => weaponGroup(w) === group && w.cell.id === id);
  const camera = api.camera;
  const isP = api.isP, facesRight = api.facesRight, cellX = api.cellX, cellY = api.cellY, frontEdge = api.frontEdge;
  const groundAt = api.groundAt, surfaceAt = api.surfaceAt || ((routeLayer, x) => groundAt(x)), crateAt = api.crateAt, modBox = api.modBox, modCenter = api.modCenter, cellAt = api.cellAt;
  const muzzle = api.muzzle, targetAt = api.targetAt, aimAngle = api.aimAngle, spreadDeg = api.spreadDeg, barrel = api.barrel, launch = api.launch;
  const tiltOf = api.tiltOf, pivY = api.pivY, toWorld = api.toWorld;
  const step = api.step;
  let B = null, cv, g, dg, wc, wrap, hud = {};
  let BA = null;   // 战斗音效（js/battle-audio.js）：所有战斗都有
  let DPX = 1;
  // 触屏（手指为主的设备）：战斗换成手机布局（js 加 .touchui，css/style.css 排版），教程讲触屏操作
  let touchUI = false;
  const isTouchUI = () => !!(window.matchMedia && (matchMedia('(pointer: coarse)').matches ||
    matchMedia('(max-width: 600px), (max-width: 960px) and (max-height: 500px)').matches));
  const ZMIN = SA.Config.get('rules').battle.cameraMinZoom;
  const sync = () => { B = api.getState(); return B; };
  const part = (type, x, y, vx, vy, life, col) => emit('part', { type, x, y, vx, vy, life, col });
  const vr = api.sampleRange || ((a, b) => a + Math.random() * (b - a));

  // 每个画笔只跟踪自己绘制的弹丸和车辆。实战、独立预览与场外模拟不共享拖尾或喷汽计时。
  const shotTrails = new WeakMap();
  const brakeTimers = new WeakMap();
  const exhaustTimers = new WeakMap();

  // 只切换制作人已选定的炮种。固定靶原画、旧试驾和减弱特效模式保持原有表现。
  const useBrake = id => SA.FireView?.cannons.includes(id) && !api.sampleRange &&
    !B.trial?.originalView && !B.trial?.heavyImpact && !B.trial?.steelImpact && effectsOn();

  // 只在弹丸实际前进一步后记录位置。延迟发射和本帧刚生成的弹丸不多补一个采样点。
  function traceShot(shot) {
    let path = shotTrails.get(shot);
    if (!path) {
      path = [];
      shotTrails.set(shot, path);
    }
    const p = { x: shot.x, y: shot.y };
    if (!shot.station && !shot.done && !shot.contact && !shot.hot && !shot.powder && !shot.bounced &&
        useBrake(shot.weaponCell?.id)) projectRound(shot, p, path);
    path.push(p);
    if (path.length > 5) path.shift();
  }

  // 在原动作发生时同步绘制，保持粒子与声音的先后关系。各车直接传入实物，
  // 避免僚机、同侧多车或没有完整命中通知的动作误用主车的姿态。
  const effects = {
    traceShot,

    // 失能、举旗和主动泄压的喷口范围各不相同，分别跟随实际触发车辆。
    failureSteam(car) {
      for (let i = 0; i < 50; i++) {
        part('steam', car.x + VW / 2 + vr(-120, 120), VY + (car.yo || 0) + 120 + vr(-90, 90),
          vr(-30, 30), vr(-90, -24), vr(1, 2.2));
      }
    },
    surrenderSteam(car) {
      for (let i = 0; i < 12; i++) {
        part('steam', car.x + VW / 2 + vr(-40, 40), VY + vr(0, 60), vr(-20, 20), vr(-60, -20), vr(1, 2));
      }
    },
    ventSteam(car) {
      for (let i = 0; i < 30; i++) {
        part('steam', car.x + VW / 2 + vr(-90, 90), VY + vr(30, 240), vr(-120, 120), vr(-150, -30), vr(0.6, 1.3));
      }
    },

    // 货箱遭碾压时每步都可能掉血，只偶尔溅木屑。散架的木片和底部扬尘在断裂声之后出现。
    crateHit(crate, x, y, damage, crush) {
      if (!crush) {
        const rounded = Math.round(damage);
        const textX = x + vr(-9, 9);
        if (rounded > 0) emit('text', { str: String(rounded), x: textX, y: crate.y0 - 10, col: '#d9b27a' });
      }
      if (crush && vr(0, 1) >= 0.25) return;
      for (let i = 0; i < (crush ? 2 : 6); i++) {
        part('debris', x, y, vr(-120, 120), vr(-180, -40), vr(0.4, 0.8), P.leather[1]);
      }
    },
    crateBreak(crate, x, y) {
      for (let i = 0; i < 16; i++) {
        part('debris', x + vr(-20, 20), y + vr(-20, 20), vr(-200, 200), vr(-260, -60), vr(0.8, 1.4),
          i % 2 ? P.leather[1] : P.leather[2]);
      }
      for (let i = 0; i < 6; i++) {
        part('dust', x, crate.y1 - 4, vr(-80, 80), vr(-60, -10), vr(0.4, 0.8));
      }
    },

    // 定稿烟焰只领一次实物炮位。旧式制退器只在平射时向两侧吐气。靠近地面的大口径炮还会在炮口前方扬尘。
    muzzleBurst(shot, dir, up, shell) {
      const id = shot.weaponCell?.id, brake = useBrake(id);
      // 只在真实出膛回调里记颜色。主车副驾、装弹机和哨戒会写入自动击发时刻，F/G 接手本组看当步瞄准。
      // 按弹丸携带的实物定位，不从角度或同型武器推断。换组后已离膛的火星保留原来的颜色。
      const s = shot.from, w = s && (brake || s === B.p) && s.weapons.find(gun => gun.cell === shot.weaponCell);
      const automatic = !!(w && s === B.p && !B.trial?.originalView && (w.autoFiredAt === B.t || B.autoAim));
      if (automatic && w.autoFiredAt === B.t) hud.autoShot = true;
      if (brake) {
        vpart('brake', shot.x, shot.y, 0, 0, 0.86, { s, w, id, automatic, ox: shot.x, oy: shot.y,
          a: -Math.atan2(shot.vy, shot.vx), flare: STROKE[id].flare });
      } else for (let i = 0; i < (shell ? 10 : 3); i++) {
        part('flash', shot.x + dir * vr(0, 10), shot.y + vr(-3, 3) - (up ? vr(0, 8) : 0),
          dir * vr(30, 110), up ? vr(-140, -40) : vr(-30, 30), vr(0.06, 0.14), automatic ? '#78e4ff' : undefined);
      }
      if (!shell) return;
      if (!brake) part('smoke', shot.x, shot.y, dir * 30, -24, 0.9);
      if (!brake && !up) {
        for (const side of [-1, 1]) {
          for (let i = 0; i < 3; i++) {
            part('steam', shot.x - dir * 4, shot.y + side * 4, -dir * vr(20, 60), side * vr(60, 120), vr(0.25, 0.45));
          }
        }
      }
      const floor = groundAt(shot.x);
      if (shot.y > floor - 120) {
        for (let i = 0; i < 6; i++) {
          part('dust', shot.x + dir * vr(0, 30), floor - 2, dir * vr(20, 120), vr(-80, -20), vr(0.3, 0.6));
        }
      }
    },
    groundImpact(shot, y) {
      for (let i = 0; i < 6; i++) {
        part('dust', shot.x, y, vr(-75, 75), vr(-100, -30), vr(0.3, 0.6));
      }
      if (shot.big) part('smoke', shot.x, y - 6, 0, -30, 0.8);
    },

    // 火星按接触点生成。地形和不足半点的实扣不显示整数，但仍保留这次横向偏移采样。
    moduleHit(car, hit, damage, x, centerY) {
      const y = centerY - 6;
      const rounded = Math.round(damage);
      const textX = x + vr(-9, 9);
      if (rounded > 0 && hit.source !== 'terrain') {
        emit('text', { str: String(rounded), x: textX, y: y - 18, col: hit.layer === 'side' ? P.magenta : P.white,
          targetP: isP(car), r: hit.r, c: hit.c, strike: hit.strike || 0 });
      }
      for (let i = 0; i < 6; i++) {
        part('spark', x, y + 6, vr(-130, 130), vr(-160, 0), vr(0.15, 0.35));
      }
    },
    looseMount(car, layer, r, c) {
      const [x, y] = modCenter(car, layer, r, c);
      emit('text', { str: '!', x, y: y - 40, col: P.fire[3] });
    },
    tacticSignal(car, signal) {
      emit('text', { str: signal, x: frontEdge(car), y: VY + 40, col: P.fire[3], life: 0.7 });
    },
    surrenderText(car) {
      emit('text', { str: SA.Config.text("battle_08f61250ec4d"), x: car.x + VW / 2, y: VY + 40, col: P.white, life: 0.9 });
    },

    // 起步先从每只完好锅炉排汽，再从车尾喷出短促白汽。
    chuff(car) {
      const right = facesRight(car);
      SA.V.each(car.v, (cell, r, c, layer) => {
        if (layer !== 'body' || !alive(cell) || cell.id !== 'boiler') return;
        const x = modBox(car, r, c, cell).x0 + (right ? 37 : 11);
        const y = cellY(r, car);
        for (let i = 0; i < 7; i++) {
          part('steam', x + vr(-5, 5), y, vr(-50, 50), vr(-170, -80), vr(0.5, 0.9));
        }
      });
      const back = cellX(car, right ? car.minCol : car.frontCol);
      for (let i = 0; i < 3; i++) {
        part('steam', back + (right ? 0 : C), GROUND - 16, (right ? -1 : 1) * vr(40, 90), vr(-40, -10), vr(0.4, 0.7));
      }
    },
    // 刹车只累计实际滑动时间。采样点跟随当前车宽，扬尘高度取该点地形。
    brakeDust(car, dt) {
      const left = (brakeTimers.get(car) || 0) - dt;
      brakeTimers.set(car, left > 0 ? left : T.BRAKE_DUST_INTERVAL);
      if (left > 0) return;
      const back = cellX(car, facesRight(car) ? car.minCol : car.frontCol);
      const x = back + vr(0, (car.frontCol - car.minCol + 1) * C);
      part('dust', x, groundAt(x) - 2, -Math.sign(car.vx) * vr(10, 60), vr(-60, -20), vr(0.3, 0.5));
    },
    // 喷汽周期跟随热量。保持逐格先锅炉、后破损黑烟的采样次序。
    exhaust(car, dt) {
      const left = (exhaustTimers.get(car) || 0) - dt;
      exhaustTimers.set(car, left > 0 ? left : 0.45 - Math.min(0.35, car.heat / 280));
      if (left > 0) return;
      SA.V.each(car.v, (cell, r, c, layer) => {
        if (layer !== 'body' || !alive(cell)) return;
        if (cell.id === 'boiler' && !cell.quench) {
          const [x, y] = toWorld(car, cellX(car, c) + (facesRight(car) ? 37 : C - 37), cellY(r, car));
          part('steam', x, y, vr(-12, 12), vr(-66, -36), vr(0.8, 1.4));
        }
        if (cell.hp / SA.V.maxHp(cell) < 0.34 && vr(0, 1) < 0.5) {
          const [x, y] = modCenter(car, layer, r, c);
          part('smoke', x, y, vr(-12, 12), -42, 1.2);
        }
      });
    },

    // 撞车、顶到残骸、撞锤和翻车分别使用原接触点。持续顶推不重复产生首次接触的碎片。
    trackDebris(x) {
      for (let i = 0; i < 14; i++) {
        part('debris', x + vr(-40, 40), GROUND - 10, vr(-140, 140), vr(-260, -80), vr(0.8, 1.5),
          i % 2 ? P.dark[2] : P.dark[3]);
      }
    },
    wreckContact(x, y, dir) {
      for (let i = 0; i < 10; i++) {
        part('spark', x, y + vr(-8, 8), -dir * vr(20, 160), vr(-180, -20), vr(0.12, 0.3));
      }
      for (let i = 0; i < 5; i++) {
        part('debris', x, y, vr(-80, 80), vr(-160, -40), vr(0.5, 1), i % 2 ? P.dark[2] : P.iron[2]);
      }
      part('dust', x, groundAt(x) - 2, dir * vr(10, 50), vr(-50, -15), vr(0.3, 0.5));
    },
    ramSparks(x, y) {
      for (let i = 0; i < 16; i++) {
        part('spark', x, y + vr(-30, 30), vr(-300, 300), vr(-300, 0), vr(0.2, 0.4));
      }
    },
    punchSteam(x, y) {
      for (let i = 0; i < 10; i++) {
        part('steam', x, y, vr(-90, 90), vr(-120, -15), vr(0.4, 0.8));
      }
    },
    toppleDust(x, y) {
      for (let i = 0; i < 12; i++) {
        emit('part', { type: 'dust', x, y, vx: vr(-110, 110), vy: vr(-70, -18), life: vr(0.28, 0.6) });
      }
    },
  };

  // 原地紧缩数组：零新数组分配，消除 60 FPS 热路径 GC 抖动
  function compact(arr, keep) {
    let w = 0;
    for (let i = 0; i < arr.length; i++) if (keep(arr[i])) arr[w++] = arr[i];
    arr.length = w;
  }
  // 准星每帧只需要当前选中的同组武器。复用这个缓冲，避免 filter 在画布热路径中反复制造短数组。
  const reticleGroup = [];
  // 双端实时性能预算（移动端默认更省资源；动态稳帧器在帧耗时偏高时无感降档保 60 FPS）
  const perfTier = () => feel?.perf || 0;
  const partCap = () => {
    const t = perfTier();
    if (touchUI) return t >= 2 ? 56 : t === 1 ? 88 : 132;
    return t >= 2 ? 96 : t === 1 ? 165 : 260;
  };
  const wreckCap = () => {
    const t = perfTier();
    if (touchUI) return t >= 2 ? 10 : t === 1 ? 14 : 18;
    return t >= 2 ? 16 : t === 1 ? 24 : 34;
  };
  const vpart = (type, x, y, vx, vy, life, col) => {
    // 密集击毁时优先回收旧主件或一颗短火星，沿用原有粒子总预算。
    if (B.parts.length >= partCap() + 28) {
      const pot = col?.cut && (col.wreck || col.piece === 'lip');
      if (!col?.wreck && !pot) return;
      let i = B.parts.findIndex(p => p.col?.wreck && p.down);
      if (i < 0) i = B.parts.findIndex(p => p.type === 'spark');
      // 满屏烟火时仍能辨认锅车散架。保留爆心和飞行中的主件，不提高上限。
      if (i < 0 && pot) i = B.parts.findIndex(p => !p.col?.wreck && !p.col?.cut && p.type !== 'blast_core');
      if (i < 0) return;
      B.parts.splice(i, 1);
    }
    const p = { type, x, y, vx, vy, life, max: life, col, spin: col?.cut ? 0 : vr(8, 22) };
    if (col?.still) { p.y = groundAt(x) - 1; p.down = true; }
    B.parts.push(p);
  };
  // 残骸离屏贴图 LRU 缓存：把原本每帧最多 34 次重绘 SA.SPR.drawModule + ctx.filter 优化为 1 次预烘焙 + 极速 GPU drawImage
  const WRECK_SPR_CACHE = new Map();
  function wreckSprite(id, mt, w, h, shade) {
    const key = `${id}|${mt || 1}|${shade}`;
    let sprite = WRECK_SPR_CACHE.get(key);
    if (sprite) {
      // 命中时移到队尾，保持真正的 LRU 淘汰顺序，热点残骸贴图不会被反复重建。
      WRECK_SPR_CACHE.delete(key);
      WRECK_SPR_CACHE.set(key, sprite);
      return sprite;
    }
    if (WRECK_SPR_CACHE.size >= 72) WRECK_SPR_CACHE.delete(WRECK_SPR_CACHE.keys().next().value);
    // drawModule 内部精灵自带炮管、腿和悬挂留边，直接画到模块尺寸画布会把伸出部分裁掉。
    // 预留固定透明边并记录模块中心，绘制时按逻辑模块中心锚定，旋转和压扁仍围绕残骸本体。
    const padX = 64, padY = 64;
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.ceil(w + padX * 2));
    cv.height = Math.max(1, Math.ceil(h + padY * 2));
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const ax = padX + w / 2, ay = padY + h / 2;
    SA.SPR.drawModule(ctx, id, padX, padY, { t: 0, mt: mt || 1, heat: 0, water: 0 });
    if (shade > 0) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = shade >= 2 ? 'rgba(12, 8, 6, 0.56)' : 'rgba(14, 12, 10, 0.26)';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.globalCompositeOperation = 'source-over';
    }
    sprite = { cv, ax, ay };
    WRECK_SPR_CACHE.set(key, sprite);
    return sprite;
  }
  const SHARDS = { plate: 7, armor: 10, armor_heavy: 14 };
  // 只服务于这一场的表现，暂停量按墙钟秒数扣除，绝不补算或追赶战斗时间。
  let feel;
  const effectsOn = () => !feel?.reduced && SA.Scenes?.fxOn?.() !== false;
  // 档位沿用精灵原有的八分之一行程。仅重映射显示帧，车速、瞄准和弹道仍由原弹簧与战斗规则决定。
  // 在役远程、流体和布雷武器的手感配置。
  // travel/curve 控制炮管精灵后缩帧；flare/kick/bodyKick/shake/stop/sub/casing/ring/style 控制纯表现层打击反馈。
  const STROKE = {
    // 机枪与连射轻武器（4）
    mg_s:         { travel: 12, curve: 1.6, flare: 13, kick: 0.4, bodyKick: 0.9,  shake: 0.85, stop: 0,     sub: 0,    casing: 1, smoke: 0, style: 'mg' },
    mg:           { travel: 10, curve: 1.5, flare: 16, kick: 0.5, bodyKick: 1.15, shake: 1.05, stop: 0,     sub: 0,    casing: 1, smoke: 1, style: 'mg' },
    mg2:          { travel: 10, curve: 1.5, flare: 20, kick: 0.6, bodyKick: 1.45, shake: 1.3,  stop: 0,     sub: 0,    casing: 2, smoke: 1, style: 'mg' },
    mg_heavy:     { travel: 10, curve: 1.3, flare: 26, kick: 1.1, bodyKick: 2.4,  shake: 1.9,  stop: 0,     sub: 0.24, casing: 1, smoke: 2, style: 'mg_heavy' },
    // 中小口径直射炮与侧炮（4）
    cannon_s:     { travel: 10, curve: 1.9, flare: 22, kick: 0.9, bodyKick: 3.4,  shake: 2.3,  stop: 0,     sub: 0.32, casing: 1, smoke: 2, style: 'cannon' },
    cannon_m:     { travel: 12, curve: 1.1, flare: 32, kick: 1.9, bodyKick: 4.8,  shake: 3.4,  stop: 0,     sub: 0.46, casing: 0, smoke: 3, ring: 28, style: 'cannon' },
    cannon:       { travel: 11, curve: 1.1, flare: 36, kick: 2.2, bodyKick: 5.5,  shake: 4.0,  stop: 0,     sub: 0.54, casing: 0, smoke: 3, ring: 34, style: 'cannon' },
    side_cannon:  { travel: 8,  curve: 1.3, flare: 26, kick: 1.4, bodyKick: 3.6,  shake: 2.8,  stop: 0,     sub: 0.38, casing: 0, smoke: 2, ring: 24, style: 'cannon' },
    // 重炮 / 破城炮 / 巨炮（3）
    cannon_heavy: { travel: 10, curve: 0.8, flare: 54, kick: 4.2, bodyKick: 8.8,  shake: 7.2,  stop: 0.034, sub: 0.82, casing: 0, smoke: 5, ring: 54, style: 'heavy' },
    siege_cannon: { travel: 12, curve: 1.0, flare: 62, kick: 4.8, bodyKick: 10.5, shake: 8.8,  stop: 0.040, sub: 0.98, casing: 0, smoke: 6, ring: 66, style: 'siege' },
    cannon_giant: { travel: 12, curve: 0.8, flare: 96, kick: 8.2, bodyKick: 13.5, shake: 12.0, stop: 0.054, sub: 1.22, casing: 0, smoke: 7, ring: 96, style: 'giant' },
    // 高抛 / 齐射 / 霰弹 / 鱼叉（5）
    mortar_s:     { travel: 10, curve: 1.4, flare: 24, kick: 1.2, bodyKick: 3.8,  shake: 2.6,  stop: 0,     sub: 0.38, casing: 0, smoke: 3, ring: 26, style: 'mortar' },
    mortar:       { travel: 11, curve: 1.1, flare: 40, kick: 2.6, bodyKick: 6.4,  shake: 4.8,  stop: 0.028, sub: 0.66, casing: 0, smoke: 4, ring: 42, style: 'mortar' },
    rocket_rack:  { travel: 4,  curve: 1.2, flare: 26, kick: 1.1, bodyKick: 2.6,  shake: 2.4,  stop: 0,     sub: 0.36, casing: 0, smoke: 3, style: 'rocket' },
    scatter_gun:  { travel: 5,  curve: 1.0, flare: 32, kick: 2.1, bodyKick: 6.2,  shake: 4.6,  stop: 0,     sub: 0.58, casing: 1, smoke: 4, ring: 36, style: 'scatter' },
    harpoon:      { travel: 10, curve: 1.4, flare: 18, kick: 1.3, bodyKick: 3.8,  shake: 2.5,  stop: 0,     sub: 0.36, casing: 0, smoke: 2, style: 'harpoon' },
    // 持续流体与热能武器（3）
    flamer:       { travel: 4,  curve: 1.5, flare: 0,  kick: 0.3, bodyKick: 1.0,  shake: 0.95, stop: 0,     sub: 0,    casing: 0, smoke: 0, style: 'flamer' },
    steamjet:     { travel: 4,  curve: 1.5, flare: 0,  kick: 0.3, bodyKick: 0.9,  shake: 0.85, stop: 0,     sub: 0,    casing: 0, smoke: 0, style: 'steamjet' },
    water_cannon: { travel: 5,  curve: 1.4, flare: 0,  kick: 0.5, bodyKick: 1.4,  shake: 1.05, stop: 0,     sub: 0,    casing: 0, smoke: 0, style: 'water' },
    // 布雷器（1）
    mine_layer:   { travel: 4,  curve: 1.4, flare: 0,  kick: 0.4, bodyKick: 1.5,  shake: 1.2,  stop: 0,     sub: 0.25, casing: 0, smoke: 2, style: 'mine' },
  };
  // 撞锤、活塞、撞角和铲斗共用撞击出口，各自保留冲击强度与特效。
  const MELEE_FEEL = {
    boss_ram:      { pri: 7, stop: 0.056, kick: 8.6, shake: 9.2, bodyKick: 8.5, sub: 1.05, ring: 78, sparks: 22, style: 'crush' },
    piston:        { pri: 5, stop: 0.044, kick: 6.4, shake: 6.8, bodyKick: 6.2, sub: 0.82, ring: 58, sparks: 16, style: 'piston' },
    spike:         { pri: 3, stop: 0.038, kick: 5.4, shake: 5.6, bodyKick: 4.8, sub: 0.62, ring: 42, sparks: 18, style: 'pierce' },
    bucket:        { pri: 1, stop: 0.034, kick: 5.2, shake: 5.4, bodyKick: 5.0, sub: 0.58, ring: 46, sparks: 14, style: 'scoop' },
  };
  // 一门一个进度，切组后保留正在装填的机械位置。没有分配到驾驶员时，进度和滑块一起停住。
  function motionOf(s) {
    // 吊弹和决赛巨炮的蓄势都传达战斗状态，关掉震屏、烟火时仍保留。只给对手的这门炮传入灯档。
    const fx = !B.trial?.originalView && effectsOn();
    const queen = s === B.e && s.tactic === 'queen' && !B.opening && !B.trial?.originalView &&
      !B.intro && !B.ending && !s.hold && s.power > 0;
    if (!fx && !(B.opening && s === B.e) && !queen) return null;
    const motion = {};
    for (const w of s.weapons) {
      if (w.cell.id === 'cannon_giant' && !B.trial?.originalView) {
        if (B.opening && s === B.e) {
          const t = B.opening.pinned ? Math.min(4.8, B.t - B.opening.pinned) : 0;
          motion[w.key] = { load: Math.floor(t * 9 + Math.max(0, t - 3.68) * 12) & 3 };
        } else if (!w.blocked && s.timers[w.key] > 0) {
          // 正式战斗装填全程联动巨炮龙门吊与齿轮组，进度 0→1 映射到完整 4.8s 工业装弹序列。
          const age = SA.Battle.reloadProgress(s, w) * 4.8;
          motion[w.key] = { load: Math.floor(age * 9 + Math.max(0, age - 3.68) * 12) & 3 };
        } else if (queen && w.cell === s.phasePart && !w.blocked && s.royalAim) {
          const left = s.royalAim.fireAt - B.t;
          motion[w.key] = { fuse: left > 0.95 ? 1 : left > 0.45 ? 2 : 3 };
        }
      } else if (queen && w.cell === s.phasePart && !w.blocked) {
        // 突围后即使换到副驾驶，三盏灯也只跟本轮真实瞄点走，断供时不会空亮。
        if (s.royalAim) {
          const left = s.royalAim.fireAt - B.t;
          motion[w.key] = { fuse: left > 0.95 ? 1 : left > 0.45 ? 2 : 3 };
        }
      }
      if (!fx) continue;
      const profile = STROKE[w.cell.id];
      if (!profile) continue;
      const back = s.anim.recoilOf(w.key);
      // 后坐与吊弹、引信同时进行，不能用新对象覆盖同一炮位已有的动作。
      const m = motion[w.key] ??= {};
      m.k = Math.round(profile.travel * Math.pow(back, profile.curve));
      if (w.cell.id !== 'cannon_heavy') continue;
      const f = SA.Battle.reloadProgress(s, w), feed = SA.Dyn.feedAt;
      if (B.trial?.heavyView) {
        // 等待时能看见两次完整的机械行程。传动停下的空档，齿轮只跟随实际转向。
        const load = SA.Dyn.heavyLoad(f);
        m.slide = SA.Dyn.locking(s, w) ? 0 : Math.round(14 * load.slide);
        m.a = Math.round(barrel(s, w));   // 慢转时每度一帧，炮口约移动一个像素。
        m.gear = (Math.round(m.a / 2) + m.slide) & 3;
        continue;
      }
      // 长轴先拉开，供弹声响起时换向，末端还留一齿等到位声。齿轮也随俯仰角转，停转不空跑。
      const travel = f < feed ? easeIO(f / feed) : 1 - 0.8 * easeIO((f - feed) / (1 - feed));
      m.slide = f < 1 && !SA.Dyn.locking(s, w) ? Math.round(12 * travel) : 0;
      m.gear = (Math.round(barrel(s, w) / 4) + Math.floor(f * 28)) & 3;
    }
    return motion;
  }
  function impactBeat(seconds, strength, dir) {
    if (!feel || !effectsOn() || feel.jolt?.ramp) return;
    const now = performance.now();
    // 顿帧（Hitstop）：重击/直毁/终结短促停顿 30~70ms，带冷却防止连射卡顿。主循环会冻结画面，战斗时钟继续推进。
    const hitstop = clamp(seconds || 0, 0, 0.072);
    if (hitstop >= 0.028 && (now >= feel.nextStop || hitstop >= 0.06)) {
      feel.pause = Math.max(feel.pause, hitstop);
      feel.nextStop = now + (hitstop >= 0.06 ? 120 : 220);
    }
    if (strength >= feel.kick) {
      feel.kick = strength; feel.dir = dir;
      feel.age = B.trial?.originalView ? 0 : -Math.min(0.04, hitstop);
    }
  }

  // 炮弹切开迎弹面时向入射侧抛出碎屑。车头对撞从夹缝往上喷，热屑随后沿重力弧线落下。
  function spraySteel(x, y, dir, force) {
    vpart('contact', x, y, 0, 0, 0.065 + 0.09 * force, force);
    const n = Math.round(3 + force * (dir ? 14 : 36));
    for (let i = 0; i < n; i++) {
      const a = dir ? vr(-1.42, 0.72) : vr(-2.56, -0.58);
      // 按速度错开最初一小段轨迹。慢镜头第一帧就能看到受力方向，避免堆成白点。
      const v = vr(105, 260 + 435 * force), lead = force * vr(0.006, 0.038);
      const vx = (dir || 1) * Math.cos(a) * v, vy = Math.sin(a) * v;
      vpart('spark', x + vx * lead, y + vy * lead, vx, vy, vr(0.16, 0.31 + force * 0.31));
    }
  }

  // 小弹打进分段路面。背光底色压住车辙，亮色取自各自的土屑、草尖、冰片或水沫。
  const soilColors = {
    dirt: ['#523321', '#be8a4b', '#f1c783'], grass: ['#383821', '#818337', '#d2cf66'],
    mud: ['#32221e', '#805134', '#c29465'], stone: ['#343238', '#989289', '#ebe1c9'],
    snow: ['#5e7991', '#b8d6e3', '#ffffff'], ice: ['#305e76', '#85c9dc', '#eaffff'],
    marsh: ['#29423f', '#66a499', '#cde8cc'], water: ['#204667', '#6eaccb', '#e5ffff'],
    marble: ['#5a5260', '#c9beb3', '#fffdf1'], slag: ['#31171d', '#953324', '#ff9732'],
    sandstone: ['#493936', '#ab8057', '#ddbb80'], glass: ['#214a56', '#7cd6ce', '#f2ffec'],
    rotten: ['#341e1b', '#9e5c37', '#edb76d']
  };
  function sprayGround(x, y, kind = B.ter.materialAt(x)) {
    const { slope, norm } = B.ter.segment?.(x) || { slope: 0, norm: 1 }, colors = soilColors[kind] || soilColors.dirt;
    const water = kind === 'marsh' || kind === 'water';
    // 先画贴地喷出的细屑，低档余量不足时也保留真实弹着点。三粒飞屑复用原有重力和触地反弹。
    vpart('soil', x, y, 0, 0, 0.16, { slope, norm, colors });
    for (let i = -1; i <= 1; i++) {
      const along = (i * 75 + vr(-20, 20)) / norm, lift = (i ? vr(98, 138) : vr(182, 202)) / norm;
      vpart(water ? 'droplet' : 'soilChip', x, y - 1, along + slope * lift, along * slope - lift,
        i ? vr(0.22, 0.33) : 0.4, water ? colors[i + 1] : colors);
    }
  }

  // 碎块从障碍原来的高度分层飞出。车轮把低处的碎料往行驶方向带，炮击则让岩肩向两侧崩落。
  // 木头沿纹理裂成长刺，整砖和硬岩保留较厚的暗面。全部复用表现粒子的预算、重力和落地回弹。
  function scatterCover({ x, y, width, height, push, kind }, colors, wood) {
    const stone = kind === 'basalt', high = height > 42;
    const rows = Math.min(4, Math.max(1, Math.round(height / 21)));
    const carry = clamp(push * 0.72, -90, 90);
    for (let i = 0; i < rows; i++) {
      const cols = Math.round(clamp(width / vr(15, 27), 2, 4));
      if (high) vpart('smoke_billow', x + vr(-9, 9), y + (i + 0.5) * height / rows,
        vr(-38, 38), -26, vr(0.36, 0.52), { r: vr(15, 27), dark: false });
      for (let j = 0; j < cols; j++) {
        const u = (j + vr(0.07, 0.93)) / cols - 0.5, v = (i + vr(0.13, 0.87)) / rows;
        const w = Math.round(clamp(width / cols * vr(0.5, 1.24), 6, wood ? 26 : 21));
        const h = Math.round(clamp(height / rows * vr(0.36, 1.07), 4, wood ? 6 : 23));
        const vx = u * vr(120, 265) + carry + vr(-36, 36), vy = vr(-165, -38) + v * 31;
        vpart('rubble', x + width * u, y + height * v, vx, vy, 0.93, { colors, w, h, wood, stone, angle: vr(-0.65, 0.65) });
      }
    }
  }

  // 分级爆炸表现（tier 1=重击闪爆 2=模块直毁 3=锅炉殉爆/高爆重击 4=战车终结连爆）。
  // 纯视觉与屏幕反馈层：仅使用 vr() 表现随机数，绝不干涉战斗判定或规则随机序列。
  function blastFx(x, y, tier, opts = {}) {
    if (!feel || !effectsOn() || B.trial?.originalView) return;
    const t = clamp(tier || 1, 1, 4);
    if (t >= 3 && !B.opening) feel.depth.burst(x, y, t);
    const cap = partCap(); const load = B.parts.length > cap ? 0.35 : B.parts.length > cap * 0.65 ? 0.68 : (perfTier() >= 2 ? 0.55 : touchUI ? 0.78 : 1);
    const dir = opts.dir || 1;
    const coreR = [0, 22, 36, 56, 76][t];
    // 每个真实爆点只生成一枚分层火核，亮锋、侧焰和后起油火在同一张像素帧里展开。
    const coreLife = [0, 0.32, 0.49, 0.59, 0.68][t];
    vpart('blast_core', x, y, 0, -14 - t * 6, coreLife, { r: coreR });
    // 冲击波环：中大爆采用白亮快环 + 金橙慢环双层扩散
    const ringR = opts.splash ? Math.max(opts.splash * 1.15, [0, 36, 62, 98, 142][t]) : [0, 36, 62, 98, 142][t];
    vpart('blast_ring', x, y, 0, 0, [0, 0.15, 0.23, 0.31, 0.38][t], { r: ringR, hot: t >= 3, width: 1.5 + t * 0.9 });
    if (t >= 3) {
      vpart('blast_ring', x, y, 0, 0, 0.14 + t * 0.02, { r: ringR * 0.72, hot: true, width: 3 + t * 0.6, white: true });
    }
    // 炽热长尾火星：高速放射后受重力拖曳下坠
    const embers = Math.round(([0, 6, 13, 22, 30][t]) * load);
    for (let i = 0; i < embers; i++) {
      const a = vr(-Math.PI * 0.96, Math.PI * 0.16), spd = vr(130, 260 + t * 95);
      vpart('ember', x + vr(-6, 6), y + vr(-6, 6), Math.cos(a) * spd, Math.sin(a) * spd - vr(25, 90),
        vr(0.24, 0.44 + t * 0.12), i % 3 === 0 ? '#fff6c7' : i % 2 ? '#ffae3c' : '#e85d1a');
    }
    // 翻滚焦黑金属残片与飞溅铆钉：带弹跳落回地面
    const shards = Math.round(([0, 3, 6, 11, 15][t]) * load);
    const shardCols = [P.iron[1], P.iron[2], P.brass[2], '#2c292b', P.rust[2]];
    for (let i = 0; i < shards; i++) {
      vpart('shard', x + vr(-10, 10), y + vr(-10, 10), vr(-150 - t * 42, 150 + t * 42), vr(-260 - t * 55, -70),
        vr(0.85, 1.45 + t * 0.18), shardCols[i % shardCols.length]);
    }
    // 厚重翻卷黑烟：爆心炸开后慢速升腾扩张，不遮盖伤害飘字
    const smokes = Math.round(([0, 2, 5, 9, 12][t]) * load);
    for (let i = 0; i < smokes; i++) {
      vpart('smoke_billow', x + vr(-coreR * 0.45, coreR * 0.45), y + vr(-coreR * 0.35, coreR * 0.25),
        vr(-36, 36), vr(-58 - t * 10, -22), vr(0.58, 1.05 + t * 0.22),
        { r: vr(10, 18 + t * 5), dark: i % 3 !== 0, blast: true });
    }
    // 近地冲击扬尘：地面向两侧掀起横向烟浪
    const gy = groundAt(x);
    if (t >= 2 && gy - y < 120) {
      for (const s of [-1, 1]) for (let i = 0; i < (t >= 3 ? 3 : 2); i++) {
        vpart('dust', x + s * vr(8, 28), gy - vr(2, 8), s * vr(75, 175 + t * 35), vr(-55, -15), vr(0.32, 0.65));
      }
    }
    // 未开坑的近爆留下浅焦痕，足迹宽度和余烟时间沿用原有爆炸级别。
    if (!opts.excavated && !B.ter?.def?.rigidDeck && (t >= 2 && gy - y < 145 || t === 1 && gy - y < 28) && feel.scorches) {
      const r = t >= 4 ? vr(36, 52) : t === 3 ? vr(24, 36) : t === 2 ? vr(14, 22) : vr(8, 13);
      feel.scorches.push({ x, y: gy, r, tier: t, smoke: t >= 3 ? 2.4 : t === 2 ? 1.4 : 0.75, seed: vr(0, 100) });
      if (feel.scorches.length > 28) feel.scorches.shift();
    }
    // 叠加厚实低频次低音轰鸣（Sub-bass），解决爆炸听感单薄
    if (t >= 2) SA.Audio?.subBoom?.(t >= 4 ? 1.35 : t === 3 ? 0.95 : 0.55);
    // 屏幕冲击反馈：分级方向性震屏 + 顿帧（30~70ms）+ 柔和暖白爆闪
    const shakeAmt = [0, 3.4, 6.2, 10.2, 13.4][t];
    B.shake = Math.max(B.shake || 0, shakeAmt);
    if (t >= 3) {
      feel.flash = Math.max(feel.flash || 0, t >= 4 ? 0.24 : 0.14);
      feel.flashCol = t >= 4 ? '#fff4d4' : '#ffdfa8';
      impactBeat(t >= 4 ? 0.068 : 0.044, t >= 4 ? 9.5 : 6.4, dir);
    } else if (t === 2) {
      impactBeat(0.034, 4.6, dir);
    }
    // 终结大爆自动排入 2 拍错位连锁次爆
    if (t === 4 && !opts.chain) {
      const now = B.t + feel.tail;
      feel.afterBlasts.push(
        { at: now + 0.13, x: x + vr(-38, 38), y: y + vr(-26, 18), tier: 3, dir },
        { at: now + 0.29, x: x + vr(-52, 52), y: y + vr(-34, 24), tier: 2, dir: -dir }
      );
    }
  }

  // 对战仪表开启时，命中反馈绑在实际扣血的实物上。侧挂与主体即使同格，也不能串用耐久。
  // 受击事件在扣血后送达。同一件短促连射只留一段损失，超额伤害和连带脱落不重复计入。
  function eventCar(d) {
    const side = d.p ? B.allies : B.enemies;
    // 车身重叠或换边时同一横坐标可能有多台车。只在旧事件缺车号时沿用双车入口。
    return d.unit ? side.find(s => s.unitId === d.unit) : d.p ? B.p : B.e;
  }
  function markHit(d) {
    if (d.armor === 'bounce' || !(d.damage > 0)) return;
    const now = B.t + feel.tail;
    // 只给我方接触件补受击条。反震没有攻击方，也不能把反震显示在准星上。
    if (d.p ? !hud.partTag || !d.id || !SA.isRam(d.id) : !d.attackerP) return;
    if (hud.partTag) {
      const car = eventCar(d), cell = car.v[d.layer][d.r][d.c];
      const hits = hud.hits ||= new Map(), prior = hits.get(cell);
      const loss = d.damage + (prior && now - prior.at < 0.26 ? prior.loss : 0);
      hits.set(cell, { car, r: d.r, c: d.c, at: now, loss, hp: cell.hp, max: SA.V.maxHp(cell),
        broken: d.broken, through: d.armor === 'through' || d.source === 'through' });
      return;
    }
    // 教学镜头和试驾仍用原准星节拍。同一发轻擦后件时不覆盖前件的击毁标记。
    const same = d.strike && feel.mark?.strike === d.strike;
    const broken = d.broken || (same && feel.mark.broken);
    feel.mark = { strike: d.strike, until: now + (broken ? 0.24 : 0.14), broken,
      through: d.armor === 'through' || d.source === 'through' || (same && feel.mark.through) };
  }

  // 冲击波、命中叉和受击高光都由实际受击事件驱动。在役武器和近战件、地面弹坑与流体反馈统一走此纯表现出口。
  function nearestCar(sideP, x) {
    let first = null, nearest = null, distance = Infinity;
    const scan = list => {
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        const car = list[i];
        if (!car || isP(car) !== !!sideP) continue;
        if (!first) first = car;
        if (x != null) {
          const d = Math.abs((car.x + VW / 2) - x);
          if (d < distance) { distance = d; nearest = car; }
        }
      }
    };
    scan(B.allies); scan(B.enemies);
    if (!B.allies && B.p && isP(B.p) === !!sideP) { if (!first) first = B.p; if (x != null && !nearest) nearest = B.p; }
    if (!B.enemies && B.e && isP(B.e) === !!sideP) { if (!first) first = B.e; if (x != null && !nearest) nearest = B.e; }
    return x == null ? (first || (sideP ? B.p : B.e)) : (nearest || first || (sideP ? B.p : B.e));
  }
  function ejectCasings(x, y, angle, count, heavy = false) {
    if (!effectsOn() || B.parts.length > 260) return;
    const backX = -Math.cos(angle), backY = -Math.sin(angle);
    for (let i = 0; i < count; i++) {
      const vx = backX * vr(52, 118) + vr(-26, 26);
      const vy = backY * vr(22, 60) - vr(88, 165);
      vpart('casing', x + backX * vr(6, 14), y - vr(2, 6), vx, vy, vr(0.85, 1.45),
        { heavy, col: heavy ? '#e59246' : '#f2cf66', w: heavy ? 4 : 3, h: heavy ? 2 : 1.5 });
    }
  }
  // 只在真实弹着建立火团。同一喷头连续扫过相邻位置时延续动画，停喷后独立缩回、抬升。
  function igniteFace(d) {
    if (d.inside || d.through || d.armor === 'bounce' || d.debris === 'water' ||
        (d.damage === 0 && !d.armor && !d.mobHit)) return;
    const from = eventCar(d), source = d.unit || from?.unitId || d.p;
    const dir = -d.face || Math.sign(d.x - from?.pivX) || (d.p ? 1 : -1);
    // 与挡板恰好相切时，从入射那一侧投影，避免喷火穿过实心墙。
    const flat = d.blocker && !d.face;
    const bottom = flat && B.ter?.solids?.some(w => d.y === w.y1 && d.x >= w.x0 && d.x <= w.x1);
    const x = d.x + (d.face || 0), y = d.y + (flat ? bottom ? 1 : -1 : 0);
    const prior = B.parts.find(p => p.type === 'flame_contact' && p.col.source === source &&
      p.col.dir === dir && p.col.blocker === d.blocker && Math.abs(p.x - x) < 42 && Math.abs(p.y - y) < 42);
    if (prior) {
      prior.x = x; prior.y = y;
      prior.life = prior.max;
    } else {
      vpart('flame_contact', x, y, 0, 0, 0.62, { source, dir, blocker: d.blocker, start: B.t + feel.tail });
    }
  }
  function battleFx(type, d) {
    if (!feel) return;
    const dir = d.p ? -1 : 1;
    if (type === 'impact' && effectsOn() && !B.trial?.originalView) {
      if (d.w === 'flamer') igniteFace(d);
      if (d.mobHit && d.splash) blastFx(d.x, d.y, d.splash >= 64 ? 3 : 2, { splash: d.splash });
    }
    if (B.trial?.steelImpact && type === 'impact' && d.car && d.armor !== 'bounce' && effectsOn()) {
      spraySteel(d.x, d.y, dir, d.w === 'cannon_heavy' ? 1 : d.big ? 0.53 : 0.13);
    }
    if (type === 'fire') {
      // 炮管通道受阻只画入射面的弹着。不能让长管的喷焰穿过矮墙。
      if (d.obstructed) return;
      // 巨炮保留专属双环、车身后挫和震屏。定稿的卷烟与双侧泄焰由实物炮位统一发出。
      // 地标巨炮由独立炮座发射，只发通知，不走车载炮口的后坐回调。
      const last = B.shots?.[B.shots.length - 1];
      const brake = useBrake(d.id) && !(last?.station && last.x === d.x && last.y === d.y);
      if (d.id === 'cannon_giant' && effectsOn() && !B.trial?.originalView) {
        if (!brake) {
          feel.mouth = { ...d, scale: 1.7, seed: B.t * 37, at: B.t };
          if (feel.gas) vpart('plume', d.x, d.y, 0, 0, 1.18, feel.mouth);
          vpart('muzzle', d.x, d.y, 0, 0, 0.15, { angle: d.angle, length: 96 });
        }
        vpart('blast_ring', d.x, d.y, 0, 0, 0.24, { r: 96, hot: true, width: 4.5, white: true });
        vpart('blast_ring', d.x, d.y, 0, 0, 0.34, { r: 128, hot: true, width: 2.5 });
        if (B.opening && !d.p) {
          jolt(27, 0.085, 0.38);
        } else {
          const giantShooter = d.unit ? eventCar(d) : nearestCar(d.p, d.x);
          if (giantShooter) giantShooter._fireRecoil = 13.5;
          B.shake = Math.max(B.shake || 0, 12.0);
          feel.flash = Math.max(feel.flash || 0, 0.15);
          feel.flashCol = '#ffefc7';
          impactBeat(0.054, 8.2, d.p ? -1 : 1);
          SA.Audio?.subBoom?.(1.22);
        }
        if (brake) return;
        for (let i = -3; i <= 3; i++) {
          const a = d.angle + i * 0.24, v = 142 - Math.abs(i) * 18;
          vpart('smoke_billow', d.x, d.y, Math.cos(a) * v, Math.sin(a) * v - 28, 0.88 - Math.abs(i) * 0.08, { r: 19 - Math.abs(i) * 2, dark: i % 2 === 0 });
        }
        for (let i = 0; i < 12; i++) {
          const a = d.angle + vr(-0.52, 0.52), v = vr(180, 390);
          vpart('ember', d.x, d.y, Math.cos(a) * v, Math.sin(a) * v - vr(10, 40), vr(0.22, 0.42), i % 2 ? '#fff4b8' : '#ff962e');
        }
        return;
      }
      const shot = STROKE[d.id] || (d.shell ? STROKE.cannon_m : STROKE.mg);
      if (!shot || B.trial?.originalView || !effectsOn()) return;
      if (B.trial?.steelImpact) {
        const scale = d.id === 'mg_s' ? 0.19 : Math.max(0.18, (shot.flare || 16) / 49);
        feel.mouth = { ...d, scale, seed: B.t * 37, at: B.t };
        if (d.id !== 'cannon_heavy') {
          vpart('plume', d.x, d.y, 0, 0, 0.16 + 0.6 * scale, feel.mouth);
          if (d.p && shot.kick) impactBeat(0, shot.kick, -1);
        }
      }
      const heavy = d.p && d.id === 'cannon_heavy' && B.trial?.heavyView;
      if (heavy && B.trial.heavyImpact) {
        const hold = (B.trial.heavyPunch ? 0.108 : 0.058) * (B.trial.pace ?? 1);
        feel.report = { ...(B.trial.steelImpact ? feel.mouth : d), at: B.t, hold };
        if (B.trial.heavyPunch) jolt(-22, feel.report.hold, 0.24, feel.report);
        else impactBeat(0.05, 10 / Math.max(1, B.cam.z), -1);
        return;
      }
      const shooter = d.unit ? eventCar(d) : nearestCar(d.p, d.x);
      const load = B.parts.length > 260 ? 0.45 : B.parts.length > 180 ? 0.72 : 1;
      const style = shot.style;
      // 1. 车身后挫 + 分级震屏 + 顿帧 + 低频轰鸣（远程/流体/布雷武器各自独立分级，绝不提前跳过！）
      if (shooter && shot.bodyKick > 0) {
        if (style === 'mg' || style === 'flamer' || style === 'steamjet' || style === 'water') {
          shooter._fireRecoil = Math.min(3.4, Math.max(shooter._fireRecoil || 0, shot.bodyKick) + shot.bodyKick * 0.28);
        } else {
          shooter._fireRecoil = Math.min(13.5, Math.max(shooter._fireRecoil || 0, shot.bodyKick));
        }
      }
      if (d.p && shot.shake > 0) {
        B.shake = Math.max(B.shake || 0, shot.shake);
        if (shot.kick >= 1.1 || shot.stop > 0) {
          impactBeat(shot.stop || 0, heavy ? 6.2 : shot.kick, -1);
        }
      } else if (!d.p && shot.shake >= 6.5) {
        // 敌方重炮/破城炮出膛也让玩家感受到远处压迫感
        B.shake = Math.max(B.shake || 0, shot.shake * 0.42);
      }
      if (shot.sub > 0) SA.Audio?.subBoom?.(d.p ? shot.sub : shot.sub * 0.65);
      // 2. 流体与布雷武器专属炮口动态（不画假炮口火球）
      if (style === 'flamer') {
        if (vr(0, 1) < 0.7 * load) {
          const a = d.angle + vr(-0.32, 0.32), v = vr(90, 210);
          vpart('ember', d.x, d.y, Math.cos(a) * v, Math.sin(a) * v - 18, vr(0.14, 0.26), '#ffae38');
        }
        return;
      }
      if (style === 'steamjet') {
        if (vr(0, 1) < 0.65 * load) {
          const a = d.angle + vr(-0.28, 0.28), v = vr(75, 165);
          vpart('steam', d.x, d.y, Math.cos(a) * v, Math.sin(a) * v - 16, vr(0.16, 0.3));
        }
        return;
      }
      if (style === 'water') {
        const drops = Math.max(1, Math.round(3 * load));
        for (let i = 0; i < drops; i++) {
          const a = d.angle + vr(-0.26, 0.26), v = vr(120, 240);
          vpart('droplet', d.x, d.y, Math.cos(a) * v, Math.sin(a) * v - 14, vr(0.18, 0.34), i % 2 ? '#dff6ff' : '#7dd3f7');
        }
        return;
      }
      if (style === 'mine') {
        for (let i = 0; i < 3; i++) vpart('dust', d.x + vr(-8, 8), d.y, vr(-45, 45), vr(-50, -15), vr(0.22, 0.4));
        return;
      }
      // 3. 弹壳抛射（机枪、轻炮、霰弹炮专属亮铜弹壳）
      if (shot.casing > 0 && B.parts.length < 245) {
        ejectCasings(d.x, d.y, d.angle, shot.casing, d.id === 'cannon_s' || d.id === 'scatter_gun' || d.id === 'mg_heavy');
      }
      // 4. 炮口焰 + 武器特色喷流（霰弹扇形火星 / 火箭反冲尾焰 / 鱼叉绞盘火花 / 重炮浓烟冲击环）
      const offset = heavy ? 12 : 0;
      if (!brake && shot.flare > 0) {
        vpart('muzzle', d.x - Math.cos(d.angle) * offset, d.y - Math.sin(d.angle) * offset, 0, 0,
          0.055 + shot.flare / 1000, { angle: d.angle, length: heavy ? 74 : shot.flare });
      }
      if (shot.ring) {
        vpart('blast_ring', d.x, d.y, 0, 0, style === 'siege' || style === 'heavy' ? 0.22 : 0.14,
          { r: shot.ring, hot: style === 'siege' || style === 'heavy', width: style === 'siege' ? 3.2 : 1.8, white: style === 'siege' });
      }
      if (style === 'siege') {
        feel.flash = Math.max(feel.flash || 0, 0.09);
        feel.flashCol = '#ffefc7';
      }
      if (brake) return;
      if (style === 'rocket') {
        // 火箭离架向后喷出炽热尾焰火星与浓白尾烟
        const back = d.angle + Math.PI;
        for (let i = 0; i < Math.round(5 * load); i++) {
          const a = back + vr(-0.45, 0.45), v = vr(90, 210);
          vpart('ember', d.x, d.y, Math.cos(a) * v, Math.sin(a) * v, vr(0.16, 0.3), i % 2 ? '#fff4b8' : '#ff8c24');
        }
        for (let i = 0; i < Math.round(3 * load); i++) {
          const a = back + vr(-0.35, 0.35), v = vr(40, 110);
          vpart('smoke_billow', d.x, d.y, Math.cos(a) * v, Math.sin(a) * v - 14, vr(0.36, 0.62), { r: vr(8, 13), dark: false });
        }
      } else if (style === 'scatter') {
        // 霰弹炮宽扇面火星喷涌
        for (let i = 0; i < Math.round(9 * load); i++) {
          const a = d.angle + vr(-0.55, 0.55), v = vr(150, 340);
          vpart('ember', d.x, d.y, Math.cos(a) * v, Math.sin(a) * v, vr(0.14, 0.28), i % 3 === 0 ? '#fff6c7' : '#ff9f2e');
        }
      } else if (style === 'harpoon') {
        // 鱼叉发射绞盘金属火花
        for (let i = 0; i < 6; i++) {
          const a = d.angle + vr(-0.7, 0.7), v = vr(85, 220);
          vpart('spark', d.x, d.y, Math.cos(a) * v, Math.sin(a) * v - 20, vr(0.14, 0.28), i % 2 ? P.white : P.brass[3]);
        }
      } else if (style === 'heavy' || style === 'siege') {
        for (let i = 0; i < Math.round(8 * load); i++) {
          const a = d.angle + vr(-0.42, 0.42), v = vr(140, 320);
          vpart('ember', d.x, d.y, Math.cos(a) * v, Math.sin(a) * v - 16, vr(0.18, 0.34), i % 2 ? '#fff4b8' : '#ff8f26');
        }
      }
      if (shot.smoke > 0 && B.parts.length < 255) {
        const sn = Math.max(1, Math.round(shot.smoke * load));
        const useBillow = style === 'heavy' || style === 'siege' || style === 'mortar' || style === 'scatter' || d.id === 'cannon';
        for (let i = 0; i < sn; i++) {
          const spread = (i - (sn - 1) / 2) * (style === 'scatter' ? 0.28 : 0.26);
          const a = d.angle + spread, v = (useBillow ? 92 : 66) - Math.abs(spread) * 40;
          if (useBillow) {
            vpart('smoke_billow', d.x, d.y, Math.cos(a) * v, Math.sin(a) * v - 20, vr(0.45, 0.78),
              { r: style === 'siege' ? vr(13, 19) : style === 'heavy' ? vr(11, 16) : vr(8, 12), dark: i % 2 === 0 });
          } else {
            vpart('smoke', d.x, d.y, Math.cos(a) * v, Math.sin(a) * v - 16, vr(0.28, 0.52));
          }
        }
      }
    } else if (type === 'hit') {
      markHit(d);
      if (B.trial?.heavyView && !feel.breach && d.attackerP && d.sourceId === 'cannon_heavy' && d.armor !== 'bounce') {
        if (d.source === 'projectile') feel.path = { last: d, pulses: [] };
        else if (d.source === 'through' && feel.path?.last.strike === d.strike) {
          const path = feel.path;
          path.pulses.push({ from: path.last, to: d, at: B.t + 0.068 * (path.pulses.length + 1) });
          path.last = d;
          return;
        }
      }
      if (d.armor === 'bounce' || d.damage < 1 || !effectsOn()) return;
      if (!d.broken && feel.flashes.length < 18) feel.flashes.push({ ...d, until: B.t + feel.tail + 0.13 });
      if (d.source === 'through' && !feel.breach) vpart('glance', d.x, d.y, dir * 340, -32, 0.13);
      // 流体武器命中敌车专属受击反馈（喷火灼烧余烬 / 蒸汽灼白汽爆 / 高压水炮晶亮水花）
      if (B.parts.length < 240) {
        if (d.sourceId === 'flamer') {
          for (let i = 0; i < 3; i++) vpart('ember', d.x + vr(-8, 8), d.y + vr(-8, 8), vr(-95, 95), vr(-130, -25), vr(0.18, 0.34), i ? '#ff7d1c' : '#fff0a6');
          if (vr(0, 1) < 0.45) vpart('smoke_billow', d.x, d.y - 4, vr(-24, 24), vr(-55, -25), vr(0.35, 0.6), { r: vr(7, 11), dark: true });
        } else if (d.sourceId === 'steamjet') {
          for (let i = 0; i < 2; i++) vpart('steam', d.x + vr(-8, 8), d.y + vr(-8, 8), vr(-75, 75), vr(-95, -20), vr(0.24, 0.45));
        } else if (d.sourceId === 'water_cannon') {
          for (let i = 0; i < 5; i++) vpart('droplet', d.x + vr(-6, 6), d.y + vr(-6, 6), vr(-150, 150), vr(-185, -35), vr(0.24, 0.44), i % 2 ? '#e6f8ff' : '#6cc8f5');
        }
      }
    } else if (type === 'break') {
      if (!B.opening && !B.trial?.originalView && effectsOn()) feel.depth.burst(d.x, d.y, 1);
      if (!d.detached) {
        impactBeat(0.044, 5.2, dir);
        const volatile = d.id && /^(boiler|pressure_|boss_core)/.test(d.id);
        blastFx(d.x, d.y, volatile ? 3 : 2, { dir });
        const last = feel.lastContact;
        if (last?.broken && last.p === d.p && last.layer === d.layer && last.r === d.r && last.c === d.c && effectsOn()) {
          peelArmor(d.x, d.y, d);
        } else if (effectsOn() && d.id === 'track' && d.p && B.p.occ[d.r]?.[d.c]?.cell.id === 'track') {
          // 链节崩飞，承载架还在原车上。清架和真实脱落仍交给原来的残骸画笔。
          for (let i = 0; i < 5; i++) vpart('shard', d.x, d.y, vr(-140, 140), vr(-175, -45), vr(.6, 1.05), P.iron[2]);
        } else if (effectsOn() && d.id && M[d.id]) {
          const f = SA.fp(d.id);
          pushWreck({ ...d, vx: (d.vx || 0) * 0.4 + dir * vr(75, 195), vy: vr(-265, -145),
            angle: d.angle ?? vr(-0.25, 0.25), spin: dir * vr(3.6, 8.8), w: f.w * C, h: f.h * C,
            life: 4.5, bounces: 0, smoke: 2.2 });
        }
      } else if (effectsOn() && d.id && M[d.id]) {
        const f = SA.fp(d.id), seed = (17 * d.r + 37 * d.c) % 13;
        pushWreck({ ...d, vx: (d.vx || 0) * 0.6 + dir * (65 + seed * 9), vy: -155 - seed * 9,
          angle: d.angle ?? 0, spin: dir * (3.2 + seed * 0.48), w: f.w * C, h: f.h * C, life: 4.5, bounces: 0, smoke: 1.8 });
      }
    } else if (type === 'impact' && d.car && d.armor !== 'bounce') {
      if (d.big) {
        if (B.trial?.heavyFlow && d.p && d.w === 'cannon_heavy' && effectsOn() && (d.broken || d.damage >= 100)) {
          const path = feel.breach?.strike === d.strike ? feel.breach : null;
          const loss = path ? path.layers.reduce((sum, layer) => sum + layer.hit.damage, 0) : d.damage;
          const weight = clamp(loss / 190, 0, 1);
          const ramp = path?.layers.length > 1 ? 0.40 : 0.12 + 0.24 * weight;
          feel.kick = 0;
          jolt(5 + 15 * weight, 0, ramp + 0.12);
          feel.jolt.ramp = ramp;
        } else if (d.damage >= 34) impactBeat(0.036, 4.4, -dir);
        const ultraHit = d.w === 'cannon_giant' || d.w === 'siege_cannon' || (d.w === 'mortar' && d.damage >= 50) || d.splash >= 64;
        const heavyHit = ultraHit || d.w === 'cannon_heavy' || d.w === 'mortar' || d.splash >= 36 || d.damage >= 48;
        if (!d.through && !B.trial?.steelImpact) blastFx(d.x, d.y, ultraHit ? 3 : heavyHit ? 2 : 1, { dir: -dir, splash: d.splash });
        if (!B.trial?.originalView && !B.trial?.steelImpact && effectsOn() && d.armor === 'stop' && !d.broken) {
          vpart('ping', d.x, d.y, 0, 0, 0.12);
        }
        if (effectsOn() && d.splash) vpart('wave', d.x, d.y, 0, 0, 0.23, d.splash);
      } else if (effectsOn() && !B.trial?.originalView) {
        // 小口径 / 特种弹丸命中车身反馈（鱼叉锚链咬合 / 火箭与轻炮小爆 / 霰弹与重机枪密集钢花）
        const w = d.w;
        if (w === 'harpoon') {
          vpart('ping', d.x, d.y, 0, 0, 0.24);
          vpart('blast_ring', d.x, d.y, 0, 0, 0.18, { r: 38, hot: false, width: 2.5, white: true });
          for (let i = 0; i < 10; i++) vpart('spark', d.x, d.y, -dir * vr(35, 210), vr(-190, 35), vr(0.14, 0.3), i % 2 ? P.white : P.brass[3]);
          impactBeat(0.028, 3.6, -dir);
          B.shake = Math.max(B.shake || 0, 3.6);
          SA.Audio?.subBoom?.(0.42);
        } else if (!d.through && (d.splash || w === 'rocket_rack' || w === 'mortar_s' || w === 'cannon_s')) {
          blastFx(d.x, d.y, 1, { dir: -dir, splash: d.splash });
          if (w === 'rocket_rack') SA.Audio?.subBoom?.(0.32);
        } else {
          const heavyPellet = w === 'scatter_gun' || w === 'mg_heavy';
          const spCount = heavyPellet ? 6 : 3;
          if (B.parts.length < 250) {
            for (let i = 0; i < spCount; i++) {
              vpart('spark', d.x, d.y, -dir * vr(40, heavyPellet ? 210 : 140), vr(-140, 40), vr(0.1, 0.24), i % 2 ? P.white : P.brass[3]);
            }
            if (heavyPellet) vpart('ping', d.x, d.y, 0, 0, 0.11);
          }
          if (heavyPellet) B.shake = Math.max(B.shake || 0, w === 'scatter_gun' ? 2.4 : 1.7);
        }
      }
    } else if (type === 'terrainDamage' && effectsOn()) {
      const sink = d.action === 'sink', collapse = d.action === 'collapse';
      // 仅物理层确认的开水、沉没和桥台触水才有余波。冰面与桥台各画一次，不再复用陆地的尘团。
      if (!B.trial?.originalView && SA.TerrainFinish?.splash(feel, B.ter, d, B.t)) {
        if (collapse) B.shake = Math.max(B.shake, 8);
        return;
      }
      // 掉血但未断裂时仅在接触点崩几粒碎屑。连续火力共用受力件的冷却，不抢走整块断裂的反馈。
      if (d.action === 'chip' && !B.trial?.originalView) {
        if (B.parts.length > 250) return;
        const colors = soilColors[d.kind] || (d.kind === 'chalk' ? soilColors.marble :
          d.kind === 'timber' ? soilColors.rotten : soilColors.stone);
        const count = perfTier() >= 2 ? 3 : d.integrity < 0.35 ? 8 : 5;
        for (let i = 0; i < count; i++)
          vpart('soilChip', d.x + vr(-5, 5), d.y - 2, vr(-112, 112), vr(-154, -48), vr(0.2, 0.54), colors);
        return;
      }
      if (!collapse && !sink && d.action !== 'fracture') return;
      // 弱板只飞本板的碎屑。收窄喷溅与震动，玻璃和断木的缺口不会被整跨垮塌的尘团盖住。
      const board = d.kind === 'glass' || d.kind === 'rotten';
      const width = Math.min(190, (d.width || (board ? 22 : 48)) * 0.75);
      const colors = sink ? soilColors.water : board || d.kind === 'ice' ? soilColors[d.kind] : d.kind === 'chalk' ? soilColors.marble :
        d.kind === 'timber' ? soilColors.dirt : d.kind === 'pier' || d.kind === 'abutment' ? ['#442128', '#934733', '#ef9363'] : soilColors.stone;
      // 仅断裂和触地各喷一次，复用原粒子上限。碎石先弹出，扬尘保留到车架着地。
      const count = (board ? 8 : collapse || sink ? 32 : 12) / (perfTier() >= 2 ? 2 : 1);
      for (let i = 0; i < count; i++) {
        const x = d.x + vr(-width, width), y = collapse ? groundAt(x) : d.y;
        vpart(sink ? 'droplet' : 'soilChip', x, y - 2, vr(-155, 155), vr(-270, -75), vr(0.4, 0.95), sink ? colors[i % 3] : colors);
        if (!board && !sink && d.kind !== 'ice') vpart('dust', x, y - 5, vr(-100, 100), vr(-100, -36), vr(0.5, 1.3));
      }
      // 普通战斗复用世界镜头的衰减震动。重击试验的峰值画布只在专用试驾中存在。
      if (collapse) B.shake = Math.max(B.shake, board ? 2 : 8);
    } else if (type === 'impact' && !d.car && !d.mobHit && effectsOn() && !B.trial?.originalView) {
      if (d.debris === 'bedrock') {
        for (let i = 0; i < 7; i++) vpart('spark', d.x, d.y, vr(-155, 155), vr(-184, -45), vr(0.09, 0.29), '#ffe893');
        return;
      }
      if (d.debris === 'ice' || d.debris === 'water' || d.debris === 'glass' || d.debris === 'rotten') {
        // 炮弹保留爆心的一闪，弹着处只飞起冰屑、水沫或本板碎片，留出真实裂口。
        if (d.big) vpart('blast_core', d.x, d.y, 0, -20, 0.14, { r: 22 });
        return sprayGround(d.x, d.y, d.debris);
      }
      if (d.terrain === 'brick' || d.terrain === 'trunk' || d.terrain === 'iron' ||
          d.terrain === 'basalt' || d.terrain === 'vault') {
        // 硬边上只留一个短促亮点与朝入射面飞出的碎片。墙身不抖动，也不留下可射穿的破洞。
        const wood = d.terrain === 'trunk', dir = d.face || 0;
        vpart('spark', d.x, d.y, dir * 8, -12, 0.09, '#fff1b4');
        if (!d.inside) for (let i = 0; i < (d.big ? 7 : 3); i++) {
          const metal = d.terrain === 'iron', roof = d.terrain === 'vault';
          const col = wood ? (i % 2 ? '#916037' : '#d69b59') : metal ? P.brass[3]
            : roof || d.terrain === 'basalt' ? (i % 2 ? '#657075' : '#aaaba0') : (i % 2 ? '#8d422e' : '#d68250');
          vpart(metal ? 'spark' : 'debris', d.x, d.y, dir ? dir * vr(28, 112) : vr(-73, 73),
            roof ? vr(25, 116) : vr(-135, -32), vr(0.16, 0.42), col);
        }
        return;
      }
      // 炮弹/迫击炮/火箭/子弹命中地面、岩石、隧道顶或木箱：留地面黑焦弹坑、飞溅石土碎屑与低频闷响
      const w = d.w;
      const isExplosive = d.big || /^(cannon_s|cannon_m|cannon|side_cannon|cannon_heavy|siege_cannon|cannon_giant|mortar_s|mortar|rocket_rack)$/.test(w || '');
      if (isExplosive) {
        const tier = (w === 'cannon_giant' || w === 'siege_cannon') ? 3
          : (w === 'cannon_heavy' || w === 'mortar' || d.big) ? 2 : 1;
        blastFx(d.x, d.y, tier, { dir: -dir, excavated: !!d.debris || d.terrain === 'deck' || d.terrain === 'pier' });
        // 补一层泥土与石屑扇形喷溅，让落空炮弹砸出真实战场狼藉感
        const n = tier >= 3 ? 10 : tier === 2 ? 6 : 3;
        const colors = soilColors[d.debris];
        for (let i = 0; i < n; i++) {
          if (colors) vpart('soilChip', d.x + vr(-10, 10), d.y - 3, vr(-175, 175), vr(-265, -84), vr(0.28, 0.82), colors);
          vpart('dust', d.x + vr(-12, 12), d.y - 2, vr(-125, 125), vr(-140, -35), vr(0.32, 0.65));
        }
      } else if (B.parts.length < 250) {
        if (d.debris || d.terrain === 'ground' && B.ter?.points) return sprayGround(d.x, d.y, d.debris);
        for (let i = 0; i < 3; i++) vpart('dust', d.x + vr(-4, 4), d.y - 2, vr(-65, 65), vr(-75, -20), vr(0.18, 0.36));
        vpart('spark', d.x, d.y - 2, vr(-90, 90), vr(-120, -30), vr(0.1, 0.2), P.brass[3]);
      }
    } else if (type === 'ram' && !d.soft) {
      if (B.trial?.steelImpact && !d.punch && effectsOn()) {
        const f = d.force;
        B.shake = 0;
        if (f >= 0.16 && !feel.jolt?.ramp && (!feel.report || feel.report.landed || B.t - feel.report.at >= feel.report.hold)) {
          feel.kick = 0;
          jolt(2 + 29 * f, 0, 0.18 + 0.36 * f);
          feel.jolt.crash = B.p.vx * d.ma + B.e.vx * d.mb < 0 ? -1 : 1;
          feel.jolt.ramp = 0.07 + 0.25 * f;
        }
        spraySteel(d.x, d.y, 0, f);
        const ground = groundAt(d.x);
        for (const sign of [-1, 1]) {
          vpart('grit', d.x, ground - 5, sign * (53 + 123 * f), -12, 0.25 + f * 0.56, 0.4 + f);
        }
      } else if (effectsOn() && !B.trial?.originalView) {
        // 取在场撞击件的最高优先级，没有专属件时使用整车碰撞反馈。
        let best = null;
        for (const id of (d.kinds || [])) {
          const m = MELEE_FEEL[id];
          if (m && (!best || m.pri > best.pri)) best = m;
        }
        const spd = d.speed || 0;
        if (best) {
          const scale = d.punch ? 1 : clamp(0.62 + spd / 150, 0.65, 1.25);
          impactBeat(best.stop, best.kick * scale, 1);
          B.shake = Math.max(B.shake || 0, best.shake * scale);
          SA.Audio?.subBoom?.(best.sub * Math.min(1.15, scale));
          // 撞击双方双向车身震退
          const carP = nearestCar(true, d.x), carE = nearestCar(false, d.x);
          if (carP) carP._fireRecoil = Math.max(carP._fireRecoil || 0, best.bodyKick * 0.72 * scale);
          if (carE) carE._fireRecoil = Math.max(carE._fireRecoil || 0, best.bodyKick * 0.72 * scale);
          // 金属冲击波环 + 炽热钢花
          vpart('blast_ring', d.x, d.y, 0, 0, 0.21, { r: best.ring * scale, hot: best.style === 'crush' || best.style === 'piston', width: best.style === 'crush' ? 3.5 : 2.2, white: true });
          const spN = Math.round(best.sparks * (B.parts.length > 220 ? 0.55 : 1));
          for (let i = 0; i < spN; i++) {
            const a = vr(-Math.PI * 0.92, Math.PI * 0.12), v = vr(115, 290 * scale);
            vpart('spark', d.x + vr(-5, 5), d.y + vr(-5, 5), Math.cos(a) * v, Math.sin(a) * v - 35, vr(0.16, 0.38), i % 3 === 0 ? P.white : P.brass[3]);
          }
          // 近战专属签名表现
          if (best.style === 'crush') {
            // 重型撞锤：爆裂星芒 + 地面烟浪 + 飞溅金属块
            vpart('ping', d.x, d.y, 0, 0, 0.22);
            const gy = groundAt(d.x);
            for (const s of [-1, 1]) for (let i = 0; i < 3; i++) vpart('dust', d.x + s * vr(6, 22), gy - 4, s * vr(85, 195), vr(-60, -18), vr(0.32, 0.62));
            for (let i = 0; i < 5; i++) vpart('shard', d.x, d.y, vr(-170, 170), vr(-240, -70), vr(0.7, 1.2), P.iron[2]);
          } else if (best.style === 'piston') {
            // 蒸汽撞锤：撞击瞬间两侧高压白汽喷涌
            for (const s of [-1, 1]) for (let i = 0; i < 4; i++) vpart('steam', d.x + s * 6, d.y, s * vr(65, 165), vr(-95, -20), vr(0.24, 0.48));
          } else if (best.style === 'pierce') {
            // 穿甲撞角：锋利银白撕裂曳光 + 脆亮星芒
            vpart('ping', d.x, d.y, 0, 0, 0.2);
            for (let i = 0; i < 5; i++) {
              const a = vr(-0.9, 0.2);
              const v = vr(260, 440);
              vpart('glance', d.x, d.y, (i % 2 ? 1 : -1) * Math.cos(a) * v, Math.sin(a) * v, vr(0.14, 0.26));
            }
          } else if (best.style === 'scoop') {
            // 铲斗：贴地掀起大片泥土碎石与上挑火星
            const gy = groundAt(d.x);
            for (let i = 0; i < 7; i++) vpart('dust', d.x + vr(-14, 14), gy - 3, vr(-120, 140), vr(-155, -45), vr(0.34, 0.68));
            for (let i = 0; i < 4; i++) vpart('shard', d.x, gy - 6, vr(-110, 130), vr(-210, -80), vr(0.65, 1.1), P.rust[2]);
          }
        } else if (spd >= 45 || d.punch || d.topple) {
          // 通用整车猛撞 / 翻车砸地
          const k = clamp((d.topple ? 75 : spd) / 110, 0.35, 1.2);
          if (spd >= 70 || d.punch || d.topple) impactBeat(spd >= 100 ? 0.048 : 0.030, 4.8 * k, 1);
          B.shake = Math.max(B.shake || 0, 4.6 * k);
          if (spd >= 60 || d.topple) SA.Audio?.subBoom?.(0.52 * k);
          for (let i = 0; i < Math.round(9 * k); i++) vpart('spark', d.x, d.y, vr(-160, 160), vr(-210, -25), vr(0.14, 0.32), i % 2 ? P.white : P.brass[3]);
          const gy = groundAt(d.x);
          for (let i = 0; i < 4; i++) vpart('dust', d.x + vr(-12, 12), gy - 3, vr(-95, 95), vr(-65, -18), vr(0.26, 0.52));
        }
      }
    } else if (type === 'final') {
      impactBeat(0.068, 9.5, dir);
      blastFx(d.x, d.y, 4, { dir });
      // 炸散架：把战败车辆上的炮塔、装甲、锅炉等真实模块拆成带旋转与弹跳的物理残骸炸飞出去
      if (effectsOn() && !B.trial?.originalView) {
        const victim = d.unit ? eventCar(d) : nearestCar(d.p, d.x);
        if (victim?.v) {
          const pieces = [];
          SA.V.each(victim.v, (cell, r, c, layer) => {
            if (!cell || !M[cell.id] || M[cell.id].layer === 'chassis') return;
            pieces.push({ cell, r, c, layer, pri: SA.isWeapon(cell.id) ? 3 : M[cell.id].supply || SA.isCockpit(cell.id) ? 2 : 1 });
          });
          pieces.sort((a, b) => b.pri - a.pri);
          for (const item of pieces.slice(0, 8)) {
            const [px, py] = modCenter(victim, item.layer, item.r, item.c);
            const f = SA.fp(item.cell);
            const spread = vr(-1, 1);
            pushWreck({
              p: !!d.p, id: item.cell.id, mt: item.cell.mt || 1,
              routeLayer: victim.routeLayer ? 1 : 0,
              x: px, y: py,
              vx: (victim.vx || 0) * 0.35 + spread * vr(110, 260) + dir * vr(40, 120),
              vy: vr(-340, -180),
              angle: vr(-0.3, 0.3), spin: (spread >= 0 ? 1 : -1) * vr(4.2, 10.5),
              w: f.w * C, h: f.h * C, life: 5.0, bounces: 0, smoke: 2.5,
            });
          }
        }
      }
    }
  }

  // 重炮从首件实扣到 impact 是一次同步结算。只把这段通知按真实命中分组，
  // 不重新检测碰撞。每到下一件时，前件的直毁、支撑脱落与殉爆已在规则层结清。
  function gatherBreach(type, d) {
    if (type === 'hit' && d.attackerP && d.sourceId === 'cannon_heavy' && d.source === 'projectile' &&
        d.broken && d.armor !== 'bounce' && effectsOn()) {
      feel.breach = { strike: d.strike, start: B.t, layers: [], index: 0, open: true };
    }
    const path = feel.breach;
    if (path && !d.p && path.start === B.t && (type === 'final' || (type === 'flatten' && d.loose && d.strike === path.strike))) {
      path.layers.at(-1).events.push([type, d]);
      return true;
    }
    if (!path?.open) return false;
    if (type === 'impact' && d.strike === path.strike) {
      path.open = false;
      path.entry = d;
      return false;   // 最初的撞击声与弹丸接触同帧，不等甲板裂开。
    }
    // 后件的跳弹通知早于该件的 hit，必须跟下一层配对。
    if (type === 'ricochet') { path.bounce = d; return true; }
    if (type === 'hit' && d.strike === path.strike) {
      // hit 发出时已扣本件耐久，但还没拆支撑。只在画面副本中还原这笔实扣，
      // 保留这一刻的空格，不能让先前掉下去的零件在下一拍重新出现。
      const v = SA.V.clone(B.e.v);
      v[d.layer][d.r][d.c].hp += d.damage;
      const occ = B.e.occ.map(row => row.map(o => o && { ...o, cell: v.body[o.r][o.c] }));
      // 新版整串共用一条时间曲线。后两件在这条曲线上等距，实际破开间隔会逐渐缩短。
      const { heavyFlow, heavyPunch } = B.trial, index = path.layers.length;
      const beats = heavyFlow ? [0, 0.068, 0.162] : heavyPunch ? [0, 0.185, 0.36] : [0, 0.155, 0.335];
      const at = path.start + beats[index];
      const split = heavyFlow ? path.start + 0.04 + index * 0.094 : at + (heavyPunch ? (index ? 0.082 : 0.1) : 0.055);
      path.layers.push({ hit: d, v, occ, at, split, bounce: path.bounce, events: [] });
      path.bounce = null;
    } else path.layers.at(-1).events.push([type, d]);
    return true;
  }

  // 速度从 8% 按平滑阶跃回到 100%。直接取速度曲线的积分，各帧率共用同一落点；
  // 回到常速后保留已经慢掉的时间，不加速追帧。仅给贯穿、火星与残件使用。
  function impactTime(t) {
    const pulse = feel.jolt;
    if (!pulse?.ramp) return t;
    const u = clamp((t - pulse.at) / pulse.ramp, 0, 1);
    return t - 0.92 * pulse.ramp * (u - u ** 3 + 0.5 * u ** 4);
  }

  // 每层先让原件承受一记亮斑，随后才换残骸、撕裂、掉件。后续命中跟着移动中的敌车，
  // 结算数字仍合为一笔；殉爆没有本发编号，走它自己的通知和飘字。
  function breachStep(now) {
    const path = feel.breach;
    if (!path || path.open) return;
    const layer = path.layers[path.index], d = layer.hit;
    if (now < layer.at) return;
    const [x, y] = modCenter(B.e, d.layer, d.r, d.c), dx = x - d.x, dy = y - d.y;
    if (!layer.struck) {
      layer.struck = true;
      if (layer.bounce) presentEvent('ricochet', { ...layer.bounce, x, y });
      else if (path.index) BA?.event('pierce', { ...d, x });
      battleFx('hit', d);
      if (effectsOn() && d.armor !== 'bounce') {
        // v4 对照保留逐件定格。新版只在首次 impact 时启动一次回速。
        if (B.trial.heavyPunch && !B.trial.heavyFlow && d.damage >= 1) {
          if (!path.index) jolt(10, 0.07, 0.115);
          else jolt(d.broken ? 6 : 3, d.broken ? 0.052 : 0.028, 0.098);
        }
        for (let i = -2; i <= 2; i++) vpart('glance', x, y, 220 - Math.abs(i) * 44, i * 94 - 48, 0.115);
      }
    }
    if (now < layer.split) return;
    for (const [kind, data] of layer.events) {
      // 穿甲时只喷金属和火星，保留真正的爆炸模块产生的火团。
      if (kind === 'particles' && data.boom?.n === 18 && data.boom.x === d.x && data.boom.y === d.y && SHARDS[d.id]) continue;
      if (kind === 'shatter' && data.x === d.x && data.y === d.y && SHARDS[d.id]) {
        peelArmor(x, y, d);
        continue;
      }
      if (kind === 'particles') {
        for (const item of data.items) { item.x += dx; item.y += dy; }
        if (data.boom) { data.boom.x += dx; data.boom.y += dy; }
      }
      presentEvent(kind, data.x == null ? data : { ...data, x: data.x + dx, y: data.y + dy });
    }
    if (++path.index === path.layers.length) {
      for (const { hit } of path.layers) collectStrike({ ...hit, x: hit.x + dx, y: hit.y + dy });
      if (B.trial.heavyFlow) feel.reveal = B.t + feel.tail;
      feel.breach = null;
    }
  }

  const _allCarsBuf = [], _liveCarsBuf = [], _drawCarsBuf = [], _sceneCarsBuf = [], _carsBuf = [];
  // 高抛影子和瞄准扇形会在每帧绘制。复用筛选结果，避免战斗中持续制造短命数组。
  const _lobShotsBuf = [], _sideCarsBuf = [null, null];
  // 扇区折线按帧从头覆写，不按射线数乘飞行步数重复分配坐标数组。
  const _fanRaysBuf = [], _fanPolyABuf = [], _fanPolyBBuf = [];
  // 伤害飘字每帧都要筛选、计算方框并按档位排序。三块缓冲只保存当前帧结果，
  // 不改动 B.dmg 的所有权，避免把表现层复用数组暴露给战斗规则或合并逻辑。
  const _dmgRectsBuf = [], _dmgDrawBuf = [];
  // 按模块类型区分炸碎落地后的碾压物理特性（纯表现层，绝不改动战斗确定性规则与随机流）
  function wreckKind(id) {
    const m = M[id];
    if (!m) return 'plate';
    if (m.supply || m.explode || /^(boiler|pressure_|boss_core|radiator)/.test(id)) return 'boiler';
    if (m.water || /^(tank|water_|condenser)/.test(id)) return 'water';
    if (m.cockpit || /^(cockpit|periscope|rangefinder|gyro)/.test(id)) return 'glass';
    if ((m.mass || 0) >= 2.2 || /^(armor|boss_ram|cannon_heavy|siege_cannon|cannon_giant)/.test(id)) return 'heavy_metal';
    if (SA.isWeapon?.(id) || SA.isRam?.(id) || m.dmg || m.dmgPerSec || m.proj || m.autoload) return 'weapon';
    return 'plate';
  }
  function pushWreck(item) {
    if (!feel?.wrecks) return;
    const kind = wreckKind(item.id);
    const w = {
      ...item,
      kind,
      persist: !(B.opening?.impact && item.p) && !(B.giantFinisher && !item.p),
      squash: 0,
      targetSquash: 0,
      crushStage: 0,
      crushCd: 0,
      charred: 0,
      puddle: 0,
      life: item.life ?? 4.5,
    };
    feel.wrecks.push(w);
    // 超出战场残骸上限时，温和淡出最早已压扁的残骸，避免长局卡顿
    const limit = wreckCap();
    let count = 0, firstFlat = null, firstAny = null;
    for (let i = 0; i < feel.wrecks.length; i++) {
      const x = feel.wrecks[i];
      if (!x.persist) continue;
      count++;
      if (!firstAny) firstAny = x;
      if (!firstFlat && x.crushStage > 0) firstFlat = x;
    }
    while (count > limit) {
      const victim = firstFlat || firstAny;
      if (!victim) break;
      victim.persist = false;
      victim.life = Math.min(victim.life, 0.9);
      count--;
      firstFlat = firstAny = null;
      for (let i = 0; i < feel.wrecks.length; i++) {
        const x = feel.wrecks[i];
        if (!x.persist) continue;
        if (!firstAny) firstAny = x;
        if (!firstFlat && x.crushStage > 0) firstFlat = x;
      }
    }
  }
  const carSpanBuf = [0, 0];
  function carGroundSpan(car, out = carSpanBuf) {
    if (!car) { out[0] = out[1] = 0; return out; }
    if (car.minCol != null && typeof cellX === 'function' && typeof frontEdge === 'function') {
      const a = cellX(car, car.minCol) + (facesRight(car) ? 0 : C);
      const b = frontEdge(car);
      out[0] = Math.min(a, b); out[1] = Math.max(a, b); return out;
    }
    out[0] = car.x + PADX; out[1] = car.x + VW - PADX; return out;
  }
  const wreckGround = (p, x = p.x) => surfaceAt(!!p.routeLayer, x);
  function playCrushAudio(name, x, vol = 0.65, pitch = 1) {
    if (!SA.Audio?.play) return;
    const cam = B?.cam;
    const sx = cam && cam.w ? clamp((x - cam.x) / cam.w, 0.08, 0.92) : 0.5;
    SA.Audio.play(name, { x: sx, vol, pitch });
  }
  // 车辆碾压地上残骸：按残骸类型触发差异化的物理形变、粒子、音效，以及车身真实的抬头/俯仰弹簧颠簸！
  function crushWreck(car, p, spanL, spanR) {
    const speed = Math.abs(car.vx || 0);
    const dir = (car.vx || 0) >= 0 ? 1 : -1;
    const width = Math.max(24, spanR - spanL);
    // 相对车头/车尾位置：靠近车头压上时车头先翘起，滚到车尾时车尾抬起、车头前倾
    const rel = facesRight(car) ? (p.x - spanL) / width : (spanR - p.x) / width;
    const frontBias = rel >= 0.48 ? 1 : -1;
    const spdK = clamp(speed / 95, 0.45, 1.45);
    const isLeg = !!car.v?.chassisType && car.v.chassisType !== 'track';
    const legMul = isLeg ? 0.82 : 1;
    const kind = p.kind || wreckKind(p.id);
    const alreadyFlat = (kind === 'heavy_metal' ? p.crushStage >= 2 : p.crushStage >= 1);

    // 已经彻底压扁的铁片再被碾过：只给轻微咯噔颠簸、扬尘与轻铁皮声，不重复大爆
    if (alreadyFlat) {
      p.crushCd = 0.55;
      car._crushVy = (car._crushVy || 0) - (26 * spdK * legMul);
      car._crushTiltV = (car._crushTiltV || 0) - frontBias * 0.28 * spdK;
      if (B.parts.length < 240) {
        const gy = wreckGround(p);
        vpart('dust', p.x + vr(-8, 8), gy - 2, -dir * vr(35, 90), vr(-45, -14), vr(0.22, 0.42));
        if (vr(0, 1) < 0.45) vpart('spark', p.x, gy - 3, -dir * vr(45, 110), vr(-90, -25), vr(0.12, 0.22), P.brass[3]);
      }
      playCrushAudio('hit.metal.light', p.x, 0.24 * Math.min(1, spdK), 0.92);
      return;
    }

    p.crushStage = (p.crushStage || 0) + 1;
    p.crushCd = kind === 'heavy_metal' && p.crushStage === 1 ? 0.36 : 0.65;
    p.targetSquash = kind === 'heavy_metal' && p.crushStage === 1 ? 0.52 : 1.0;

    // 高速冲压轻型金属/武器残骸时，有概率把它向前踢飞翻滚一段再落回压扁
    const kickable = (kind === 'weapon' || kind === 'plate') && speed >= 88 && p.crushStage === 1 && vr(0, 1) < 0.55;
    if (kickable) {
      p.down = false;
      p.bounces = 0;
      p.vx = dir * vr(115, 225) + (car.vx || 0) * 0.4;
      p.vy = vr(-195, -110);
      p.spin = dir * vr(6.5, 13.5);
      p.targetSquash = 0.65;
    }

    const gy = wreckGround(p);
    let bump = 56, tiltImpulse = 0.68, jitter = 1.6;
    if (kind === 'boiler') {
      // 锅炉 / 蓄压罐 / 核心：压裂余热闷爆，喷出滚烫火星、浓黑煤烟，车身猛地抬头一颠！
      bump = 148; tiltImpulse = 1.85; jitter = 4.2;
      p.charred = 1;
      p.smoke = Math.max(p.smoke || 0, 2.2);
      if (feel.scorches && !B.ter?.def?.rigidDeck) {
        feel.scorches.push({ x: p.x, y: gy, r: vr(12, 19), tier: 2, smoke: 1.5, seed: vr(0, 100) });
        if (feel.scorches.length > 32) feel.scorches.shift();
      }
      vpart('blast_core', p.x, gy - 6, 0, -18, 0.22, { r: 22 });
      vpart('blast_ring', p.x, gy - 4, 0, 0, 0.19, { r: 44, hot: true, width: 2.4 });
      for (let i = 0; i < 12; i++) vpart('ember', p.x + vr(-8, 8), gy - 4, vr(-170, 170), vr(-210, -55), vr(0.22, 0.44), i % 2 ? '#fff4b8' : '#ff8c24');
      for (let i = 0; i < 5; i++) vpart('smoke_billow', p.x + vr(-10, 10), gy - 6, vr(-42, 42), vr(-72, -28), vr(0.55, 0.95), { r: vr(9, 15), dark: true });
      B.shake = Math.max(B.shake || 0, 3.8 * Math.min(1.2, spdK));
      SA.Audio?.subBoom?.(0.52);
      playCrushAudio('boom', p.x, 0.56, 1.08);
      playCrushAudio('steam.hiss', p.x, 0.36, 0.95);
    } else if (kind === 'water') {
      // 水箱 / 冷凝器 / 水炮：压爆水箱，蓝白高压水花四溅 + 蒸汽喷涌 + 地面水渍 + 轻微滑晃！
      bump = 86; tiltImpulse = 1.05; jitter = 2.4;
      p.puddle = 7.5;
      for (let i = 0; i < 15; i++) {
        vpart('droplet', p.x + vr(-8, 8), gy - 4, vr(-185, 185) + dir * 35, vr(-210, -45), vr(0.26, 0.52), i % 2 ? '#e6f9ff' : '#65c9f7');
      }
      for (let i = 0; i < 4; i++) vpart('steam', p.x + vr(-10, 10), gy - 6, vr(-55, 55), vr(-75, -25), vr(0.32, 0.62));
      playCrushAudio('steam.hiss', p.x, 0.52, 1.24);
      playCrushAudio('crush.plate', p.x, 0.46, 0.96);
    } else if (kind === 'heavy_metal') {
      // 重装甲 / 重炮 / 撞锤：硬骨头重碾！显著抬头颠簸、密集火花、钢板压弯刺耳声（需碾两次才彻底压平）
      bump = p.crushStage === 1 ? 142 : 96;
      tiltImpulse = p.crushStage === 1 ? 1.78 : 1.18;
      jitter = 3.2;
      for (let i = 0; i < 11; i++) vpart('spark', p.x + vr(-8, 8), gy - 4, -dir * vr(55, 220) + vr(-60, 60), vr(-195, -35), vr(0.16, 0.36), i % 3 === 0 ? P.white : P.brass[3]);
      for (let i = 0; i < 5; i++) vpart('shard', p.x, gy - 5, vr(-140, 140), vr(-175, -45), vr(0.6, 1.05), P.iron[2]);
      for (let i = 0; i < 5; i++) vpart('dust', p.x + vr(-12, 12), gy - 3, vr(-115, 115), vr(-75, -20), vr(0.3, 0.58));
      B.shake = Math.max(B.shake || 0, 2.8 * Math.min(1.2, spdK));
      SA.Audio?.subBoom?.(0.38);
      playCrushAudio('crush.machine', p.x, 0.62, 0.82);
      playCrushAudio('hit.plate', p.x, 0.45, 0.85);
    } else if (kind === 'weapon') {
      // 武器 / 机枪 / 装弹机：咔嚓压碎散架，崩出黄铜小零件、火星与铁片
      bump = 104; tiltImpulse = 1.32; jitter = 2.8;
      for (let i = 0; i < 8; i++) vpart('spark', p.x + vr(-6, 6), gy - 4, vr(-155, 155), vr(-170, -35), vr(0.14, 0.3), i % 2 ? P.white : P.brass[3]);
      for (let i = 0; i < 4; i++) vpart('casing', p.x + vr(-6, 6), gy - 5, vr(-120, 120), vr(-155, -55), vr(0.7, 1.2), { col: '#e8c15a', w: 3, h: 2 });
      for (let i = 0; i < 4; i++) vpart('dust', p.x + vr(-10, 10), gy - 3, vr(-90, 90), vr(-60, -15), vr(0.26, 0.48));
      playCrushAudio('crush.machine', p.x, 0.54, 1.04);
      playCrushAudio('crush.plate', p.x, 0.4, 1.12);
    } else if (kind === 'glass') {
      // 驾驶舱 / 仪表光学件：啪嚓脆裂，爆出亮白/淡青玻璃碴与木铁碎屑
      bump = 92; tiltImpulse = 1.12; jitter = 2.4;
      for (let i = 0; i < 10; i++) vpart('shard', p.x + vr(-6, 6), gy - 5, vr(-160, 160), vr(-210, -55), vr(0.45, 0.85), i % 3 === 0 ? P.white : P.glass[3]);
      for (let i = 0; i < 4; i++) vpart('spark', p.x, gy - 4, vr(-120, 120), vr(-150, -30), vr(0.12, 0.24), P.white);
      playCrushAudio('crush.wood', p.x, 0.48, 1.15);
      playCrushAudio('hit.ping', p.x, 0.44, 1.28);
    } else {
      // 钢板 / 轻杂件：咔哧压平，扬尘 + 细火星
      bump = 76; tiltImpulse = 0.92; jitter = 2.0;
      for (let i = 0; i < 5; i++) vpart('spark', p.x + vr(-6, 6), gy - 3, vr(-115, 115), vr(-135, -30), vr(0.12, 0.25), P.brass[3]);
      for (let i = 0; i < 4; i++) vpart('dust', p.x + vr(-10, 10), gy - 3, vr(-85, 85), vr(-55, -15), vr(0.24, 0.45));
      playCrushAudio('crush.plate', p.x, 0.48, 1.02);
    }

    // 把物理颠簸脉冲注入车辆视觉弹簧（车头/车尾分别受力翘起，随后弹性回落）
    car._crushVy = (car._crushVy || 0) - bump * spdK * legMul;
    car._crushTiltV = (car._crushTiltV || 0) - frontBias * tiltImpulse * spdK * legMul;
    car._crushJitter = Math.max(car._crushJitter || 0, jitter * Math.min(1.2, spdK));
  }
  // 固定步回放也要收回爆闪与位移，不能将命中首帧的镜头偏移留到片尾。
  function stepPulse(dt) {
    feel.age += dt;
    if (feel.age > 0) feel.kick *= Math.exp(-15 * dt);
    if (feel.flash > 0) feel.flash = Math.max(0, feel.flash - dt * 2.1);
  }
  function wreckStep(dt) {
    if (!feel) return;
    if (feel.breach) breachStep(impactTime(B.t + feel.tail));
    stepPulse(dt);
    // 衰减所有车辆的开火视觉后挫量 + 更新碾压残骸产生的车身弹簧颠簸与俯仰
    _allCarsBuf.length = 0;
    const _al = B.allies, _en = B.enemies;
    if (_al) { for (let i = 0; i < _al.length; i++) if (_al[i]) _allCarsBuf.push(_al[i]); } else if (B.p) _allCarsBuf.push(B.p);
    if (_en) { for (let i = 0; i < _en.length; i++) if (_en[i]) _allCarsBuf.push(_en[i]); } else if (B.e) _allCarsBuf.push(B.e);
    const allCars = _allCarsBuf;
    for (const car of allCars) {
      if (car._fireRecoil > 0.05) car._fireRecoil *= Math.exp(-18 * dt);
      else car._fireRecoil = 0;
      if (car._crushJitter > 0.04) car._crushJitter *= Math.exp(-24 * dt);
      else car._crushJitter = 0;
      // 垂直颠簸阻尼弹簧（向上弹起后再沉稳砸回，绝不陷入地底）
      const cy = car._crushY || 0, cvy = car._crushVy || 0;
      if (Math.abs(cy) > 0.02 || Math.abs(cvy) > 0.4) {
        const subDt = Math.min(dt, 0.033);
        const ay = -165 * cy - 11.5 * cvy;
        let ny = cy + cvy * subDt + 0.5 * ay * subDt * subDt;
        let nvy = cvy + ay * subDt;
        if (ny > 1.8) { ny = 1.8; nvy = Math.min(0, nvy * -0.25); }
        car._crushY = clamp(ny, -14, 1.8);
        car._crushVy = nvy;
      } else { car._crushY = 0; car._crushVy = 0; }
      // 车头/车尾俯仰阻尼弹簧（前轮爬上残骸抬头，后轮压过再前倾回稳）
      const ct = car._crushTilt || 0, ctv = car._crushTiltV || 0;
      if (Math.abs(ct) > 0.0005 || Math.abs(ctv) > 0.01) {
        const subDt = Math.min(dt, 0.033);
        const at = -140 * ct - 10.5 * ctv;
        car._crushTilt = clamp(ct + ctv * subDt + 0.5 * at * subDt * subDt, -0.14, 0.14);
        car._crushTiltV = ctv + at * subDt;
      } else { car._crushTilt = 0; car._crushTiltV = 0; }
    }
    while (feel.afterBlasts?.length && feel.afterBlasts[0].at <= B.t + feel.tail) {
      const nb = feel.afterBlasts.shift();
      blastFx(nb.x, nb.y, nb.tier, { dir: nb.dir, chain: true });
    }
    // 潮水没过着火点时熄烟，已在空中的烟继续散尽。
    for (const sc of feel.scorches || []) {
      if (!(sc.smoke > 0)) continue;
      sc.smoke -= dt;
      const water = B.ter?.works?.water;
      if (water?.depth(sc.x, groundAt(sc.x)) > 0) { sc.smoke = 0; continue; }
      if (effectsOn() && B.parts.length < 240 && vr(0, 1) < dt * (sc.tier >= 3 ? 6.5 : 3.8)) {
        const x = sc.x + vr(-sc.r * 0.55, sc.r * 0.55), y = groundAt(x);
        if (water?.depth(x, y) > 0) continue;
        vpart('smoke_billow', x, y - vr(2, 8),
          vr(-14, 14), vr(-44, -22), vr(0.55, 0.95), { r: vr(7, 13), dark: true });
      }
    }
    const nowF = B.t + feel.tail; compact(feel.flashes, f => f.until > nowF);
    // 只连本发真正扣到耐久的两件。留场时也走完最后一击，关特效仍能听见每层金属回响。
    const pulses = feel.path?.pulses;
    while (pulses?.length && pulses[0].at <= B.t + feel.tail) {
      const { from, to } = pulses.shift();
      BA?.event('pierce', to);
      if (!effectsOn()) continue;
      vpart('pierce', to.x, to.y, 0, 0, 0.135, from);
      for (let i = -1; i <= 1; i++) vpart('glance', to.x, to.y, 260 - Math.abs(i) * 92, i * 110 - 38, 0.14);
      if (!to.broken) feel.flashes.push({ ...to, until: B.t + feel.tail + 0.13 });
    }
    // 分段地表的印痕只附在表现层，重试时随本场特效一起释放。
    if (B.ter?.points && effectsOn()) (feel.road ||= SA.TerrainArt.roadTraces(B.ter)).step(allCars, B.t);
    // 恶劣地形动态反馈：雪地与深泥泞中，履带车明显打滑扬雪/溅泥，四足步态稳健仅扬少量干脆碎沫
    if (effectsOn() && !B.trial?.originalView && B.ter && B.parts.length < 235) {
      const T = B.ter;
      const isSnow = T.id === 'snow' || T.surface === 'snow' || /雪|snow/i.test(T.def?.name || '');
      const mudZones = T.mud || [];
      if (isSnow || mudZones.length) {
        for (const car of allCars) {
          if (car.dead) continue;
          const spd = Math.abs(car.vx || 0);
          if (spd < 10) continue;
          const span = carGroundSpan(car), sL = span[0], sR = span[1], cx = (sL + sR) / 2;
          const inZone = isSnow || mudZones.some(([a, b]) => cx >= a - 12 && cx <= b + 12);
          if (!inZone) continue;
          const isTrack = !car.v?.chassisType || car.v.chassisType === 'track';
          const rate = isTrack ? (isSnow ? 15 : 13) : 3.5;
          if (vr(0, 1) < dt * rate) {
            const dir = (car.vx || 0) >= 0 ? 1 : -1;
            const rearX = dir > 0 ? sL + vr(0, 18) : sR - vr(0, 18);
            const gy = surfaceAt(!!car.routeLayer, rearX) - 2;
            const kick = isTrack ? vr(65, 165) : vr(25, 65);
            if (isSnow) {
              vpart('droplet', rearX, gy, -dir * kick, vr(-125, -42), vr(0.22, 0.44), vr(0, 1) < 0.6 ? '#eef7ff' : '#bdd6ea');
              if (isTrack && vr(0, 1) < 0.5) vpart('steam', rearX, gy - 3, -dir * kick * 0.45, vr(-48, -18), vr(0.24, 0.42));
            } else {
              vpart('droplet', rearX, gy, -dir * kick, vr(-135, -45), vr(0.24, 0.46), vr(0, 1) < 0.55 ? '#4c3222' : '#734f36');
              if (isTrack && vr(0, 1) < 0.45) vpart('dust', rearX, gy, -dir * kick * 0.5, vr(-55, -20), vr(0.24, 0.44));
            }
          }
        }
      }
    }
    _liveCarsBuf.length = 0;
    if (effectsOn() && !B.trial?.originalView) {
      for (let i = 0; i < allCars.length; i++) {
        const car = allCars[i];
        if (!car.dead && Math.abs(car.vx || 0) >= 12) {
          const span = carGroundSpan(car), sL = span[0], sR = span[1];
          _liveCarsBuf.push(car, sL, sR);
        }
      }
    }
    const liveCars = _liveCarsBuf;
    for (const p of feel.wrecks) {
      // 序战落地或巨炮终结彩蛋后由成堆残骸接住镜头。飞脱的完整模块要在小手探出时淡去，避免挡住拨板动作。
      if (B.opening?.impact && p.p) {
        p.persist = false;
        p.life = Math.min(p.life, 1.1 - (B.t - B.opening.impact));
      } else if (B.giantFinisher && !p.p) {
        p.persist = false;
        p.life = Math.min(p.life, 1.1 - (B.t - B.giantFinisher.impact));
      }
      // 正常战斗落地残骸永久留在战场地面等待碾压（除非超过上限被标记淘汰）
      if (!B.watching && (!p.down || !p.persist)) p.life -= dt;
      if (p.crushCd > 0) p.crushCd -= dt;
      if (p.puddle > 0) p.puddle = Math.max(0, p.puddle - dt);
      if (p.targetSquash > p.squash) p.squash = Math.min(p.targetSquash, p.squash + dt * 11);
      // 飞行与落地 2 秒内的残骸持续冒缕缕黑烟
      if (p.smoke > 0 && effectsOn() && B.parts.length < 250) {
        p.smoke -= dt;
        if (vr(0, 1) < dt * (p.down ? 5.2 : 9.5)) {
          vpart('smoke_billow', p.x + vr(-6, 6), p.y + vr(-6, 4),
            vr(-16, 16), vr(-48, -20), vr(0.45, 0.85), { r: vr(6, 11), dark: true });
        }
      }
      const squashScale = 1 - (p.squash || 0) * 0.62;
      if (p.down) {
        // 余速很小时沿局部坡面紧贴地面（双端点采样，斜坡上两端不悬空也不钻地）
        if (!B.trial?.originalView) {
          const hw = Math.max(6, p.w * 0.42);
          const gL = wreckGround(p, p.x - hw), gR = wreckGround(p, p.x + hw);
          const slopeAng = Math.atan2(gR - gL, hw * 2);
          const baseTurn = Math.round((p.angle - slopeAng) / Math.PI) * Math.PI + slopeAng;
          p.angle += (baseTurn - p.angle) * (1 - Math.exp(-15 * dt));
          const relA = p.angle - slopeAng;
          const halfH = ((Math.abs(p.w * Math.sin(relA)) + Math.abs(p.h * Math.cos(relA))) / 2) * squashScale;
          p.y = (gL + gR) * 0.5 - halfH;
        }
        // 检测行驶中的战车履带/机械腿是否碾压到该地面残骸（平铺数组零对象分配）
        if (p.crushCd <= 0 && liveCars.length) {
          const halfW = Math.max(8, p.w * 0.36);
          for (let ci = 0; ci < liveCars.length; ci += 3) {
            const sL = liveCars[ci + 1], sR = liveCars[ci + 2];
            if (!!liveCars[ci].routeLayer === !!p.routeLayer && p.x + halfW >= sL && p.x - halfW <= sR) {
              crushWreck(liveCars[ci], p, sL, sR);
              break;
            }
          }
        }
        continue;
      }
      p.x += p.vx * dt; p.vy += 820 * dt; p.y += p.vy * dt; p.angle += p.spin * dt;
      const bottom = wreckGround(p) - ((Math.abs(p.w * Math.sin(p.angle)) + Math.abs(p.h * Math.cos(p.angle))) / 2) * squashScale;
      if (p.y < bottom || p.vy < 0) continue;
      p.y = bottom;
      p.bounces = (p.bounces || 0) + 1;
      if (p.vy < 78 || p.bounces > 2) p.down = true;
      else {
        if (p.bounces === 1) {
          if (BA) BA.event('land', p);
        }
        for (let i = 0; i < (p.bounces === 1 ? 5 : 3); i++) {
          vpart('dust', p.x + vr(-8, 8), wreckGround(p) - 3, vr(-70, 70), vr(-55, -18), 0.28);
        }
        if (p.bounces === 1) for (let i = 0; i < 3; i++) vpart('spark', p.x, wreckGround(p) - 3, vr(-90, 90), vr(-120, -40), 0.22);
        p.bounced = true; p.vy *= -0.34; p.vx *= 0.56; p.spin *= 0.52;
      }
    }
    compact(feel.wrecks, p => p.persist || p.life > 0);
  }
  function ricochetFx(x, y, back) {
    if (B.headless) return;
    vpart('ping', x, y, 0, 0, 0.22);
    if (effectsOn()) B.shake = Math.max(B.shake || 0, 1.6);
    const a = vr(0.35, 0.95), sp = vr(430, 560);
    vpart('glance', x, y, back * Math.cos(a) * sp, -Math.sin(a) * sp, 0.3);
    for (let i = 0; i < 2; i++) { const b = vr(0.2, 1.3), v = vr(220, 360); vpart('glance', x, y, back * Math.cos(b) * v * (i ? 1 : -0.6), -Math.sin(b) * v, 0.16); }
    for (let i = 0; i < 9; i++) vpart('spark', x, y, back * vr(20, 190), vr(-220, -20), vr(0.12, 0.3), i % 3 ? P.white : P.brass[3]);
    // 「弹开」字牌只给自己打出去的那一发（弹点离敌车更近），并且 1.2 秒最多一块，免得快枪刷屏；敌人打我弹开只有星芒和声音
    const mid = (car) => (car ? car.x + VW / 2 : Infinity), now = performance.now();
    if (!B.e || Math.abs(x - mid(B.e)) > Math.abs(x - mid(B.p)) || now - (B.ricTextAt || 0) < 1200) return;
    B.ricTextAt = now;
    B.texts.push({ str: SA.Config.text('battle_view_ricochet'), x: x + vr(-6, 6), y: y - 34, life: 1, max: 1, col: P.iron[4], plaque: P.glass[2] });
  }
  // 从同一块甲的原精灵沿锯齿断口切出两片。两片起初严丝合缝，随后一片掀起，
  // 另一片被带向车后。共用原有碎片的重力、触地反弹和寿命，不生成新的伤害事件。
  function peelArmor(x, y, d) {
    const f = SA.fp(d.id), w = f.w * C, h = f.h * C, car = d.p ? B.p : B.e;
    if (B.trial.steelImpact && effectsOn()) {
      // 碰撞已在两车夹缝喷出一束铁屑，不给同一撞点的每个断件再叠闪光。
      if (d.strike) spraySteel(x, y, d.p ? -1 : 1, 0.56);
    } else if (B.trial.heavyPunch && effectsOn()) {
      // 裂口刚翻开的那一帧保留亮边和向外喷的金属屑，最后一层也有可看清的断面。
      vpart('seam', x, y, B.e.vx, 0, 0.145);
      for (let i = -2; i <= 2; i++) vpart('glance', x, y, 355 - Math.abs(i) * 70, 140 * i - 62, 0.17);
    }
    for (const side of [-1, 1]) {
      const tile = document.createElement('canvas');
      tile.width = w; tile.height = h;
      const c = tile.getContext('2d'), mid = h / 2;
      c.beginPath(); c.moveTo(0, mid - 4); c.lineTo(w * 0.46, mid + 3);
      c.lineTo(w * 0.58, mid - 2); c.lineTo(w, mid + 4);
      c.lineTo(w, mid + side * mid); c.lineTo(0, mid + side * mid); c.closePath(); c.clip();
      SA.SPR.drawModule(c, d.id, 0, 0, { t: 0, mt: d.mt });
      c.strokeStyle = P.brass[3]; c.lineWidth = 2; c.stroke();
      const vx = car.vx * 0.4 + side * (86 + d.c % 4 * 15);
      vpart('shard', x, y + side * h / 4, vx, side < 0 ? -230 - d.c % 3 * 32 : -82, 1.35, { tile, side, facing: d.p ? 1 : -1 });
    }
  }

  function shatterFx(x, y, cell) {
    if (B.headless || !SHARDS[cell.id]) return;
    const last = feel?.lastContact;
    if (last?.broken && last.x === x && last.y === y && effectsOn()) return;
    const mat = SA.MATS[cell.mt || 1], cols = [P.iron[3], P.iron[4], cell.mt > 1 ? mat.chip : P.iron[2]];
    for (let i = 0; i < SHARDS[cell.id]; i++) vpart('shard', x + vr(-10, 10), y + vr(-10, 10), vr(-170, 170), vr(-280, -80), vr(1.1, 1.8), cols[i % 3]);
    vpart('ping', x, y, 0, 0, 0.18);
  }
  // 侧炮掉落有碎片，投降有白旗和受降按钮，避免再叠一层冒字。
  const quietText = (str) => str === '!' || str === SA.Config.text('battle_08f61250ec4d');
  // 地热、挂网和浸水逐步扣血，不能每步都触发一次弹击声、闪白和镜头抖动。
  // 保留规则事件供回放核对，死亡、炮击、爆炸和落石仍各自触发即时反馈。
  const ongoingHits = new Set(['heat', 'steam', 'water', 'wire', 'gate', 'slag', 'deep']);
  // 只用真实命中和死亡通知画小兵。关特效或降动效时仍保留锅车的静态残架。
  function mobFx(data) {
    const active = effectsOn();
    // 落件声只跟随本次散架实际生成的片件，不更改粒子或规则数据。
    const put = BA?.actions && (data.action === 'death' || data.action === 'crash') ? BA.actions.pieces(data, vpart) : vpart;
    SA.GauntletView.event(data, put, B, feel, jolt, active);
    if (active && data.action === 'hit') B.shake = Math.max(B.shake, data.deflect ? 1.9 : 0.65);
  }
  function emit(type, data = {}) {
    sync();
    if (!B || B.headless) return;
    if (type === 'boom') {
      const items = [];
      const n = data.n == null ? 18 : data.n;
      for (let i = 0; i < n; i++) items.push({ type: 'fire', x: data.x, y: data.y, vx: vr(-130, 130), vy: vr(-160, 30), life: vr(0.3, 0.7) });
      for (let i = 0; i < n / 2; i++) items.push({ type: 'debris', x: data.x, y: data.y, vx: vr(-160, 160), vy: vr(-250, -60), life: vr(0.8, 1.4), col: vr(0, 1) < 0.5 ? P.iron[2] : P.dark[3] });
      for (let i = 0; i < n / 3; i++) items.push({ type: 'smoke', x: data.x + vr(-12, 12), y: data.y, vx: vr(-20, 20), vy: vr(-70, -30), life: vr(1, 1.8) });
      B.shake = Math.max(B.shake, 7);
      emit('particles', { items, boom: { x: data.x, y: data.y, n } });
      return;
    }
    if (type === 'mob' && data.action === 'hit' && ongoingHits.has(data.cause)) return;
    // 残架磨损用独立的琥珀色刻度，不走命中、音效和计分通道。
    if (type === 'frame') {
      const car = eventCar(data), cell = car.v.body[data.r][data.c];
      if (data.hp > 0) (hud.hits ||= new Map()).set(cell, { ...data, car, frame: true, loss: data.damage, at: B.t + feel.tail });
      else hud.hits?.delete(cell);
      return;
    }
    if (type === 'lessonComplete') {
      SA.Story?.mark?.('guide:battle.pc_' + data.kind);
      return;
    }
    if (type === 'openingCue' && data.name === 'load') {
      clearInput();
      B.aim = B.aimScreen = null;
      feel.pinCam = [camCx(), B.cam.z, camBottom()];
      hud.root.classList.add('bt-film');
      BA?.cue('load');
      return;
    }
    if (type === 'impact' && data.p && data.big && feel?.report) feel.report.landed = true;
    // 新的重炮烟火已覆盖整次喷发，不再叠一层同一炮口的方块火星和白汽。保留落地的扬尘。
    const mouth = B.trial?.steelImpact ? feel?.mouth : feel?.report;
    if (type === 'part' && mouth?.at === B.t && Math.abs(data.x - mouth.x) < 16 &&
        (!B.trial.steelImpact || Math.abs(data.y - mouth.y) < 14) &&
        (data.type === 'steam' || data.type === 'flash' || data.type === 'smoke')) return;
    // 观众按同一发的实扣判断战果；下方逐件回放时不再计入第二遍。
    BA?.observe?.(type, data);
    if (B.trial?.heavyImpact && gatherBreach(type, data)) return;
    presentEvent(type, data);
  }

  // 正碰会按接触行交替结算两侧的直伤和反作用力。分车累加实扣，保留撞断件的位置，
  // 直到同一拍的 ram 到达；不从总伤害反推重量，也不把同时飞来的炮弹算进来。
  function contactHit(d) {
    const row = feel.contact[d.p ? 0 : 1];
    if (!row) feel.contact[d.p ? 0 : 1] = { ...d };
    else {
      row.damage += d.damage;
      row.y = Math.min(row.y, d.y);
      row.broken ||= d.broken;
    }
    feel.lastContact = d;
  }

  // 只合并同一轮接触的实扣。若本帧没有跟随车体碰撞通知，仍在原模块上显示伤害。
  function showContact(x) {
    for (const h of feel.contact) {
      if (!h || h.damage < 0.5) continue;
      addDmg({ ...h, str: String(Math.round(h.damage)), targetP: h.p, col: P.white,
        x: x == null ? h.x : x + (h.p ? -1 : 1) * 39, y: h.y - 36 });
    }
    feel.contact.length = 0;
    feel.lastContact = null;
  }

  // 约化质量反映两车同时受力。参考点是两辆六吨车以 60 像素/秒接触，
  // 速度和车重提高时逐渐接近上限，镜头、车身和声音共用这一份实际强度。
  function collisionCue(d) {
    const mu = d.ma * d.mb / (d.ma + d.mb);
    const energy = mu / 3 * (d.speed / 60) ** 2;
    const broken = feel.contact.some(h => h.broken);
    const force = d.soft ? 0 : 1 - Math.exp(-0.59 * energy ** 0.75 - (broken ? 0.24 : 0));
    if (B.trial?.steelImpact) showContact(d.x);
    return { ...d, force, low: d.y >= groundAt(d.x) - C * 2, broken };
  }

  // 立即反馈与逐层释放共用同一出口，延后的通知不能再次进入收集阶段。
  function presentEvent(type, data) {
    if (B.trial?.steelImpact) {
      if (type === 'hit' && (data.source === 'melee' || data.source === 'recoil')) contactHit(data);
      if (type === 'ram' && !data.punch) data = collisionCue(data);
      if (type === 'text' && !data.strike && DMG_RE.test(data.str)) {
        const last = feel.lastContact;
        if (last && data.targetP === last.p && data.r === last.r && data.c === last.c) return;
      }
    }
    // 接触只改变表现弹簧和镜头。多车同帧撞同一障碍时只取最强一次，轻碰和连射不顿帧。
    if (!B.trial?.originalView && effectsOn() && (type === 'contact' || type === 'ram' && data.soft)) {
      const car = type === 'contact' ? eventCar(data) : nearestCar(true, data.x);
      const speed = data.speed * Math.sqrt((data.mass || data.ma || 3) / 3);
      const force = speed >= 90 ? 5 : speed >= 36 ? 2.7 : 1.15;
      if (car && data.kind !== 'wreck' && (!(car._bumpUntil > B.t) || force > car._bumpForce)) {
        car._bumpForce = force;
        car._bumpUntil = B.t + 0.14;
        SA.Dyn.kick(car.anim.body, -(data.dir || 1) * (facesRight(car) ? 1 : -1) * force * 10);
        if (type === 'ram') {
          const other = nearestCar(false, data.x);
          if (other) SA.Dyn.kick(other.anim.body, -force * 9);
        }
        if (data.kind === 'land') for (const sign of [-1, 1])
          vpart('dust', data.x + sign * C, data.y, sign * 85, -44, 0.36);
        B.shake = Math.max(B.shake, force);
        impactBeat(force >= 5 ? 0.042 : force > 2 ? 0.028 : 0, force, -(data.dir || 1));
      }
    }
    if (!B.trial?.originalView && effectsOn() && (type === 'terrain' && data.action === 'break' ||
        type === 'terrainDamage' && data.action === 'fracture')) {
      const strength = type === 'terrain' ? Math.min(5, 1.5 + (data.force || 1)) : 2;
      B.shake = Math.max(B.shake, strength);
      impactBeat(strength >= 4 ? 0.032 : 0, strength, 1);
    }
    if (type === 'ovation') celebrate();
    // 火花和伤害数字并不说明炸掉了什么。只记直接毁坏的敌件，同一次连锁优先保留准星指向的那件。
    if (type === 'break' && !data.p && !data.detached && hud.partTag) {
      const car = eventCar(data), cell = car.v[data.layer][data.r][data.c];
      if (hud.brokenAt !== B.t || cell === hud.hovered) {
        hud.brokenPart = cell; hud.brokenCar = car; hud.brokenAt = B.t;
      }
    }
    // 汽笛和进水只报声音，阀门与水花已按实际渠口绘制，池心不再凭空冒出破坏碎片。
    if (type === 'terrain' && data.kind !== 'crate' && data.action !== 'whistle' && !(data.kind === 'water' && data.action === 'fall') && effectsOn()) {
      const { action, kind, x, y } = data;
      const rock = kind === 'basalt' || kind === 'brick' || kind === 'roman';
      const wood = kind === 'log' || kind === 'trunk';
      const vent = action === 'steam';
      const tint = kind === 'rail' || kind === 'marble' || kind === 'chalk' ? ['#fff0ce', '#ddd6bd', '#baa88d']
        : wood ? ['#75432b', '#c68a4a', '#ecc37c'] : kind === 'brick' ? ['#764637', '#ab6245', '#d39c68']
        : rock && B.ter.id === 'karst' ? ['#242734', '#68767e', '#b0bfae']
        : rock ? ['#43383a', '#88776a', '#c7ab84'] : ['#262732', '#795439', '#db9b54'];
      const split = action === 'break' && data.width && (wood || rock);
      if (split) scatterCover(data, tint, wood);
      for (let i = 0; i < (action === 'loose' ? 5 : split ? 8 : 14); i++)
        vpart(vent ? 'steam' : wood && i % 3 ? 'shard' : 'debris', x + vr(-9, 9),
          y + (split ? vr(0, data.height) : 0), vr(-107, 107), vr(-175, -16), vr(0.31, 0.8), vent ? undefined : tint[i % 3]);
    }
    if (type === 'flatten' && effectsOn()) {
      const size = SA.fp(data.id), dir = data.p ? -1 : 1;
      const steel = { w: size.w * C, h: size.h * C, dir, loose: data.loose };
      if (data.loose) vpart('fold', data.x, data.y, vr(-50, 50), -34, 1, steel);
      else vpart('fold', data.x, data.y, 0, 0, data.ram ? 0.42 : 0.26, steel);
      for (let i = 0; i < 6; i++) vpart('glance', data.x, data.y, dir * vr(48, 161), vr(-106, 66), vr(0.14, 0.31));
    }
    if (BA) {
      // 主线只把碰撞强度交给声音，不合并飘字，也不触发试驾镜头。
      const ram = type === 'ram' && !data.punch && B.opts.mode === 'campaign';
      BA.event(type, ram ? collisionCue(data) : data);
    }
    if (type === 'fire' || type === 'hit' || type === 'break' || type === 'impact' || type === 'ram' || type === 'final' || type === 'terrainDamage') battleFx(type, data);
    if (B.opening && type === 'fire' && !data.p && data.id === 'cannon_giant') {
      BA?.cue('blast');
      if (effectsOn()) feel.pause = 0.16;
    }
    if (type === 'final' && B.opening?.fired && data.p) {
      BA?.cue('impact');
      if (effectsOn()) {
        jolt(31, 0.065, 0.52);
        feel.pause = 0.085;
      }
    }
    if (type === 'break' && !data.p && !data.detached && SA.isCockpit(data.id) && !B.opening && !B.giantFinisher && (!B.trial || B.opts.friendlyId) && !feel?.opponentExit) {
      if (feel && B?.e) (feel.cabEscaped ||= new WeakSet()).add(B.e);
      spawnCockpitEscapers(data);
    }
    if (type === 'giantFinisher') {
      if (feel.escapers) feel.escapers.length = 0;
      if (effectsOn()) {
        jolt(26, 0.065, 0.52);
        feel.pause = 0.28;
      }
    }
    if (type === 'steam') {
      feel.steam.emit(data, B.t);
      if (data.action === 'thrust' && data.unit === B.p.unitId && effectsOn() && !feel.reduced) {
        // 后喷与炮身回座共用一个方向明确的短促冲量，仪表和准星仍留在屏幕坐标。
        jolt(data.facing * Math.min(11, data.boost * 0.28), 0, 0.16);
      }
    }
    if (type === 'gauntlet' && data.action === 'arrive' && effectsOn() && !feel.reduced) {
      SA.GauntletView.arrive(B, data);
    }
    if (type === 'mob') mobFx(data);
    // 弹丸按逐件实扣合计，保留不足半点的余量。此类命中的逐格整数通知不再重复绘制。
    if (type === 'hit' && data.strike) collectStrike(data);
    if (type === 'text' && data.strike) return;
    if (type === 'part') {
      // 蒸汽喷射器开火时战斗那边也撒黄色枪口火光，画面上不要（蒸汽类只喷蒸汽）
      const last = data.type === 'flash' && B.shots[B.shots.length - 1];
      if (last && last.weapon && last.weapon.proj === 'steam' && Math.abs(last.originX - data.x) < 16 && Math.abs(last.originY - data.y) < 16) return;
      if (B.parts.length < partCap() + 28) B.parts.push({ ...data, max: data.life });
    }
    else if (type === 'text') { if (DMG_RE.test(data.str)) addDmg(data); else if (!quietText(data.str)) B.texts.push({ ...data, life: data.life == null ? 0.9 : data.life }); }
    else if (type === 'particles' && data.boom && B.trial?.steelImpact && effectsOn()) {
      // 仍用战斗送来的真实爆点和碎块速度，把散落的方块火焰换成一个持续翻卷的断口。
      const { x, y, n } = data.boom, blast = n >= 24;
      vpart('rupture', x, y, 0, blast ? -57 : -34, blast ? 1.07 : 0.68, blast ? 1.76 : 0.86);
      blastFx(x, y, blast ? 3 : 2, { chain: true });
      for (const p of data.items) if (p.type === 'debris') vpart('shard', x, y, p.vx, p.vy, p.life, p.col);
    }
    else if (type === 'particles' && data.boom && effectsOn() && !B.trial?.originalView) {
      const { x, y, n } = data.boom;
      blastFx(x, y, n >= 15 ? 3 : 2, { chain: true });
      for (const p of data.items || []) if (p.type === 'debris') vpart('shard', x, y, p.vx, p.vy, p.life, p.col);
    }
    else if (type === 'particles') {
      const cap = partCap() + 28;
      for (const p of data.items || []) {
        if (B.parts.length >= cap) break;
        B.parts.push({ ...p, max: p.life });
      }
    }
    else if (type === 'texts') for (const t of data.items || []) { if (DMG_RE.test(t.str)) addDmg(t); else B.texts.push({ ...t, life: t.life == null ? 0.9 : t.life }); }
    else if (type === 'ricochet') ricochetFx(data.x, data.y, data.back);
    else if (type === 'shatter') shatterFx(data.x, data.y, data.cell);
    else if (type === 'boss_shield_hit') {
      bossShieldHits.push({ r: data.r, c: data.c, x: data.x, y: data.y, at: B.t, dur: 0.44 });
      if (bossShieldHits.length > 10) bossShieldHits.shift();
      for (let i = 0; i < 6; i++) {
        vpart('spark', data.x, data.y, vr(-130, 80), vr(-150, 20), vr(0.16, 0.34), i % 2 ? '#d6f4ff' : '#90d8ff');
      }
      if (B.t - bossShieldCueAt >= 0.24) {
        bossShieldCueAt = B.t;
        BA?.cue?.('ricochet');
      }
    }
    else if (type === 'boss_shield_break') {
      bossShieldHits.length = 0;
      feel.flash = 0.2; feel.flashCol = '#d8f4ff';
      B.shake = Math.max(B.shake, 11);
      jolt(-7, 0.04, 0.34);
      blastFx(data.x, data.y, 3, { chain: true });
      for (let i = 0; i < 28; i++) {
        vpart('shard', data.x + vr(-18, 18), data.y + vr(-18, 18), vr(-240, 240), vr(-290, -30), vr(0.5, 1.05), i % 2 ? '#bfe8ff' : '#eef9ff');
      }
      BA?.cue?.('blast');
    }
    else if (type === 'boss_collapse') {
      B.shake = Math.max(B.shake, 5.5);
      for (let i = 0; i < 14; i++) {
        vpart(i % 2 ? 'dust' : 'spark', data.x + vr(-22, 22), data.y + 10, vr(-110, 110), vr(-120, -20), vr(0.3, 0.65), i % 2 ? undefined : '#ffb84d');
      }
      BA?.cue?.('ram');
    }
    else if (type === 'vent_burst') {
      if (BA) BA.vent();
      const en = SA.I18n?.locale === 'en';
      if (data.auto) B.texts.push({ str: en ? '❄ AUTO VENT!' : '❄ 紧急散热自动触发！', x: data.x, y: data.y - 20, col: '#9ee8ff', life: 1.3 });
      if (hud.vent) {
        const rem = Math.max(0, Number(data.remaining) || 0);
        hud.vent.disabled = rem <= 0;
        hud.vent.className = rem <= 0 ? 'px-btn off' : 'px-btn dng';
      }
    }
    else if (type === 'surge_burst') {
      const en = SA.I18n?.locale === 'en';
      B.texts.push({ str: en ? '⚡ FRENZY RELOAD!' : '⚡ 激锋爆发！', x: data.x, y: data.y - 28, col: '#ffe066', life: 1.1 });
      for (let i = 0; i < 12; i++) vpart('spark', data.x + vr(-35, 35), data.y, vr(-90, 90), vr(-150, -30), vr(0.25, 0.5), '#ffe066');
    }
    else if (type === 'result-start') {
      clearInput();
      clearWeaponLesson();
      updateSurrenderAction();
    }
    else if (type === 'surrender-start') {
      if (B.trial?.arenaShow) trialAction(true);
      else { clearInput(); updateSurrenderAction(); }
    }
    else if (type === 'surrender') {
      if (B.trial?.arenaShow) {
        if (!hud.action) trialAction(true);
        return;
      }
      // 白旗留在实景中，由右下角按钮接受；继续扣扳机即拒绝。
      updateSurrenderAction();
    }
  }
  // ---------- 背景：按场次换场景（js/scenes.js）----------
  // 铁匠铺后院（序章）/ 野地（遭遇战）/ 预选赛（其余比赛）。天空不动，远景、中远景、中景按不同视差平移，地面 1:1，
  // 近景（废料堆、长草、前排观众）压在车前面、画面最下沿，移动得比车还快。场景动效用自己的时钟，不跟战斗暂停
  let BD = null;
  // 同步比稿的四次绘制锁在当前固定步。普通场景保留原来的独立时钟。
  const sceneT = () => feel?.study && B.presentation ? B.t : performance.now() / 1000;
  function drawBackdrop(vw, vh, oy, shx, shy) {
    // 判胜后把留场时间交给乡野围观者，按同一节拍回应掌声。场景缓存与开战参数不保存这场的结果。
    // 天空单独抵消追炮镜头的缩放，地面仍严格随战场相机移动。
    const opts = { ...B.opts, skyZoom: B.cam.z };
    if (BD === 'rural' && (B.victoryFlag || B.giantFinisher)) opts.cheerAge = B.t - (B.victoryFlag ? B.victoryFlag.at : B.giantFinisher.impact);
    const cars = _carsBuf;
    cars.length = 0;
    if (B.allies) { for (let i = 0; i < B.allies.length; i++) if (B.allies[i]) cars.push(B.allies[i]); }
    else if (B.p) cars.push(B.p);
    if (B.enemies) { for (let i = 0; i < B.enemies.length; i++) if (B.enemies[i]) cars.push(B.enemies[i]); }
    else if (B.e) cars.push(B.e);
    if (cars.length && cars.every(s => Number.isFinite(s.x))) {
      opts.playerX = B.p.x;
      opts.battleX = cars.reduce((sum, s) => sum + s.x, 0) / cars.length;
    }
    // 布景直接投影到屏幕像素。先缩到世界画布再放大会让追弹时的看台和细网纹反复丢行。
    const cam = B.cam, z = cam.z * DPX, now = sceneT(), side = cam.side || 0;
    // 纯视觉连续角步：无论左右连转几次，相邻两面始终相差 ±1 屏，保证转角棱线零像素接缝。
    if (feel.yaw == null) feel.yaw = side;
    if (!cam.turn) {
      const curMod = ((feel.yaw % 4) + 4) % 4;
      if (curMod !== side) {
        const diff = ((side - curMod + 6) % 4) - 2;
        feel.yaw += diff;
      }
    }
    // 贴墙倒车需持续 0.48 秒；在这段时间预热四面全景缓存，避免转角第一帧临时拼图。
    const neighbor = (side + (cam.step || 1) + 4) % 4;
    if (!feel.landscape && cam.hold > 0 && !cam.turn && feel.preparedSide !== neighbor) {
      feel.preparedSide = neighbor;
      const battle = B;
      const build = () => {
        if (battle === B && SA.current === 'battle' && (cam.side || 0) === side)
          SA.Scenes.prepareSide?.(BD, neighbor);
      };
      if (window.requestIdleCallback) window.requestIdleCallback(build, { timeout: 240 });
      else build();
    }
    const paint = (ctx, face, yaw) => {
      ctx.save();
      ctx.setTransform(z, 0, 0, z, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.fillStyle = P.bg[3]; ctx.fillRect(0, 0, vw, vh);
      opts.face = face;
      opts.yaw = yaw;
      opts.turning = !!cam.turn;
      if (feel.landscape) feel.landscape.paint(ctx, cam, face, feel.reduced ? 0 : B.t, shx, shy);
      else SA.Scenes.back(BD, ctx, vw, vh, oy, cam.x, now, opts, feel.study);
      // 旧桥和露天矿同用田野看台。只在后景上收窄栅栏和观众的反差，桥墩、热渣与车身不吃这层雾色。
      if (!B.trial?.originalView && (B.ter?.id === 'bridge' || B.ter?.id === 'mine')) {
        ctx.fillStyle = B.ter.id === 'bridge' ? '#a4aa9143' : '#ad967849';
        ctx.fillRect(0, 0, vw, vh);
      }
      ctx.restore();
    };
    if (!cam.turn) { paint(dg, side, feel.yaw); return; }

    // 两面看台分别取景，在凸角相接。只复用一张离屏画布，车辆、弹道与准星始终各画一次。
    const panel = feel.corner ||= document.createElement('canvas'), w = dg.canvas.width, h = dg.canvas.height;
    if (panel.width !== w || panel.height !== h) { panel.width = w; panel.height = h; }
    const u = easeIO(cam.turn.t), a = Math.PI / 2 * u, bend = Math.sin(2 * a);
    const incoming = Math.round(w * Math.sin(a) / (Math.sin(a) + Math.cos(a)));
    const step = cam.turn.step || 1, seam = step > 0 ? incoming : w - incoming;
    dg.save();
    dg.setTransform(1, 0, 0, 1, 0, 0);
    dg.imageSmoothingEnabled = true;
    for (let next = 0; next <= 1; next++) {
      const left = !!next === (step > 0);
      const width = left ? seam : w - seam;
      if (!width && !feel.reduced) continue;
      paint(panel.getContext('2d'), (side + next * step + 4) % 4, feel.yaw + next * step);
      if (feel.reduced) {
        dg.globalAlpha = next ? u : 1;
        dg.drawImage(panel, 0, 0);
        continue;
      }
      // 透视除法让远侧窗格逐渐变窄。共用整像素列边界，细分条带间不透出旧画面。
      const depth = 0.44 * (next ? Math.cos(a) : Math.sin(a));
      const sample = t => w * t / (1 + depth * (1 - t));
      const stride = Math.max(2, Math.round(4 * DPX));
      for (let x = 0; x < width; x += stride) {
        const end = Math.min(width, x + stride), x0 = sample(x / width), x1 = sample(end / width);
        const k = 0.28 * bend * (1 - (x + end) / (2 * width));
        dg.drawImage(panel, left ? w - x1 : x0, 0, x1 - x0, h, left ? seam - end : seam + x,
          -h * 0.73 * k, end - x, h * (1 + k));
      }
      dg.fillStyle = next ? 'rgba(255,201,118,' + 0.08 * bend + ')' : 'rgba(22,18,28,' + 0.31 * bend + ')';
      dg.fillRect(left ? 0 : seam, 0, width, h);
    }
    dg.restore();
  }
  // 转角把旧路障带离路面。地面贴图不断开，原来这一边的坡、箱子和地雷也不会跟着布景滑动。
  function drawFloor() {
    if (!B.ter?.points) SA.Scenes.floor(BD, g, B.cam);
    const turn = B.cam.turn;
    if (turn) {
      const u = easeIO(turn.t);
      g.save();
      g.globalAlpha = Math.max(0, 1 - u * 2);
      if (!feel.reduced) g.translate(-u * 260 * (turn.step || 1), u * 92);
      SA.Scenes.barriers(BD, g, { left: turn.edge, right: turn.edge + turn.length }, groundAt, sceneT());
      g.restore();
    }
    if (B.bounds && !B.ter?.def?.relief) {
      g.save();
      if (turn) g.globalAlpha = Math.max(0, easeIO(turn.t) * 2 - 1);
      // 短场沿用转角路障。长场的止挡由场地画笔放在甲板和管壁上面。
      SA.Scenes.barriers(BD, g, B.bounds, groundAt, sceneT());
      g.restore();
    }
  }

  const camSees = (x, w) => x + w > B.cam.x - 8 && x - w < B.cam.x + B.cam.w + 8;

  function drawNear(vw, vh, oy) {
    if (feel.landscape) return;   // 分段赛道的近岸已在地表后方铺好，不叠加原看台的前排。
    // 前排站在地面。镜头追着高抛弹向上时，观众应落到画外，而非随视口底边升空。
    const edge = BD === 'qual' || BD === 'rural' ? B.cam.h + B.cam.y - oy : vh;
    SA.Scenes.front(BD, g, vw, Math.max(edge, GROUND + 20 - oy), oy, B.cam.x, sceneT());
  }

  // ---------- 绘制 ----------
  // 地形：土坡填满到地面、泥地一层湿泥、货箱（木板 + 铁包角，越破裂纹越多）
  function drawTerrain(shx, shy) {
    const T = B.ter, t = sceneT();
    if (!T) return;
    const len = T.len || W;
    const damageArt = SA.TerrainDamageArt, cut = damageArt?.begin(g, T);
    if (T.points) {
      // 地形的世界原点可在画布之外。地表图块惰性生成，车、弹道与特写沿用相同的世界横坐标。
      // 架空的活动甲板和透明走廊逐帧按支点绘制，不能再在下面烘一层固定的实心路面。
      const openDeck = T.def.openDeck || feel.landscape?.deck;
      if (!openDeck && !T.tiles) {
        // 录像快进可能先炸坑、后出首帧。底图始终用开局图纸，避免破口被烘进底图后再次下沉。
        const original = T.damage?.revision ? SA.Terrain.create(T.def, W / 2, GROUND) : T;
        const heights = Float32Array.from({ length: len + 1 }, (_, x) => original.at(T.x0 + x));
        const materialAt = original.materialAt;
        const relief = T.def.relief && T.def.id, depth = relief ? Math.ceil(T.shotBottom + 240) : H + 32;
        T.tileDepth = depth;
        const art = { lazy: true, bleed: true, lane: true, relief, quarry: T.def.id === 'quarry',
          ice: T.def.beds?.find(b => b.kind === 'ice'),
          quay: relief === 'cutwater' && T.damage && { posts: T.damage.posts, origin: T.x0, water: Math.round(T.works.water.pools[0].y) },
          materialAt: x => materialAt(T.x0 + x), vaultAt: T.vault && (x => -T.vault.at(T.x0 + x)) };
        T.tiles = SA.TerrainArt.profileTiles(heights, len, depth, art);
        // 场外保持两岸各自的标高。退到尽头，左右高台与顶岩仍需接在对应高度。
        const apron = x => SA.TerrainArt.profileTiles(new Float32Array(256).fill(heights[x]), 255, depth,
          relief ? { ...art, apron: true, bankX: x,
            materialAt: () => art.materialAt(x), vaultAt: T.vault && (() => art.vaultAt(x)) }
            : { lazy: true, lane: true, apron: true })[0];
        T.flatTile = apron(0);
        T.rightTile = relief ? apron(len) : T.flatTile;
      }
      // 世界画布已经随炮击平移。把镜头反移到本帧地表坐标，主块和两岸共用同一对边界。
      const start = B.cam.x - shx - 8, end = B.cam.x + B.cam.w - shx + 8, after = T.x0 + len + 1;
      if (T.def.relief) {
        const left = Math.floor(start), w = Math.ceil(end) - left;
        const top = Math.floor(B.cam.y - shy) - 8, bottom = Math.ceil(B.cam.y + B.cam.h - shy) + 8;
        // 岩洞顶上是实心岩层，海底通管的外壁上方则要透出海水。
        if (T.vault && !T.works?.flood && top < 0) {
          g.fillStyle = '#10141c'; g.fillRect(left, top, w, 1 - top);
        }
        if (!openDeck && T.def.id !== 'railway' && !T.works?.clock && bottom >= T.tileDepth) {
          g.fillStyle = T.vault ? '#10141c' : '#1b171c'; g.fillRect(left, T.tileDepth - 1, w, bottom - T.tileDepth + 1);
        }
        feel.landscape?.structure?.(g, B.t, B.cam, shx, shy);
      }
      // 墙后的残屋和坡岸倒木让实心路面自然遮掉下沿。短场林道也共用这一层。
      SA.TerrainFinish.scenery(g, T);
      // 场外和转角展开段都接平路。只遍历镜头内的块，避免多次过弯后沿途补画。
      for (let x = T.x0 + Math.floor((start - T.x0) / 256) * 256; !openDeck && x < Math.min(T.x0, end); x += 256)
        g.drawImage(T.flatTile.c, x + T.flatTile.x, T.flatTile.y || 0);
      for (let x = after + Math.max(0, Math.floor((start - after) / 256)) * 256; !openDeck && x < end; x += 256)
        g.drawImage(T.rightTile.c, x + T.rightTile.x, T.rightTile.y || 0);
      // 主图末端的桥柱、石缝不一定与循环贴片同相。主图压在补边上，保留真实两岸的轮廓。
      for (const tile of T.tiles || []) {
        const x = T.x0 + tile.x;
        if (x + tile.width > start && x < end) g.drawImage(tile.c, x, tile.y || 0);
      }
      SA.TerrainFinish.scenery(g, T, true);
      // 普通路面受破口遮罩裁切。运煤斗本身由活动甲板绘制，必须在斗面完成后再落印。
      if (!T.def.openDeck && effectsOn()) feel.road?.draw(g, B.t);
      damageArt?.paint(g, T, cut, B.cam, effectsOn() ? B.t : 0, shx);
      SA.TerrainArt.remnants(g, T, start, end);
      if (T.works) SA.TerrainMachinery.paint(g, T, B.cam, B.t, false, effectsOn());
      if (T.def.openDeck && effectsOn()) feel.road?.draw(g, B.t);
      for (const cover of T.solids) SA.TerrainArt.solid(g, T, cover);
    } else {
      if (!T.art && (((T.def && T.def.hills) || []).length || (T.mud || []).length)) {
        const theme = T.id === 'snow' || /雪|snow/i.test(T.def?.name || '') ? 'snow' : T.id;
        T.art = SA.TerrainArt.layer(T.damage?.original || T.ground, T.mud || [], W, H, GROUND, theme);
      }
      if (T.art) g.drawImage(T.art, 0, 0);
    }
    if (!T.points) damageArt?.paint(g, T, cut, B.cam, effectsOn() ? B.t : 0, shx);
    // 阶段 4 维多利亚工业像素地形：高架铁桥、爬坡斜道、砖石隧道顶盖、花岗岩巨石、飘动战旗与单桥防线
    const spans = T.damage?.spans;
    for (const upper of T.upper || []) {
      SA.TerrainArt.viaduct(g, upper, groundAt, GROUND, spans?.length ? spans : null);
    }
    for (const ramp of T.ramps || []) {
      if (!spans?.length) { SA.TerrainArt.ramp(g, ramp, groundAt, GROUND, t); continue; }
      const reverse = ramp.x0 === spans.at(-1).x1, edge = reverse ? ramp.x1 : ramp.x0;
      const h = groundAt(edge) - surfaceAt(1, reverse ? ramp.x0 : ramp.x1);
      g.save();
      if (reverse) { g.translate(ramp.x0 + ramp.x1, 0); g.scale(-1, 1); }
      SA.TerrainArt.ramp(g, { ...ramp, h }, () => groundAt(edge), GROUND, t);
      g.restore();
    }
    for (const roof of T.roofs || []) SA.TerrainArt.tunnelRoof(g, roof, GROUND);
    for (const rock of T.rocks || []) SA.TerrainArt.rock(g, rock);
    if (T.bridge && B.challenge?.mode === 'bridge' && T.upper?.[0]) {
      const lineX = T.upper[0].x0 + 48;
      SA.TerrainArt.bridgeLine(g, lineX, surfaceAt(1, lineX), t);
    }
    for (const flag of T.flags || []) {
      const prog = B.challenge?.flag ? (flag.side === 'e' ? (B.challenge.flag.p || 0) : (B.challenge.flag.e || 0)) / 3 : 0;
      SA.TerrainArt.flag(g, flag, groundAt, t, prog);
    }
    if (T.damage && damageArt) {
      damageArt.supports(g, T, _carsBuf, B.cam, shx);
      damageArt.jets(g, T, effectsOn() ? B.t : 0, false);
    }
    // 只留贴地的烧蚀和余烬。挖坑、塌肩、地面积水归同一份实时断面处理。
    for (const sc of feel?.scorches || []) {
      if (camSees(sc.x, sc.r)) damageArt?.scorch(g, T, sc, groundAt);
    }
    // 泥泞雨天柔和细雨丝（非雪地且含泥泞区时渲染，轻量确定性轨迹）
    if (T.id !== 'snow' && T.surface !== 'snow' && (T.mud?.length || 0) > 0 && effectsOn() && perfTier() < 2) {
      g.save();
      g.strokeStyle = 'rgba(182,214,236,0.34)';
      g.lineWidth = 1;
      g.beginPath();
      for (let i = 0; i < 42; i++) {
        const rx = ((i * 61 - t * (115 + (i % 4) * 18)) % W + W) % W;
        const ry = ((i * 37 + t * (280 + (i % 3) * 42)) % (GROUND + 16));
        g.moveTo(Math.round(rx), Math.round(ry));
        g.lineTo(Math.round(rx - 5), Math.round(ry + 12));
      }
      g.stroke();
      g.restore();
    }
    // 雪地柔和飘雪氛围粒子（轻量确定性轨迹，零性能负担）
    if (T.id === 'snow' && effectsOn() && perfTier() < 2) {
      g.save();
      g.fillStyle = 'rgba(240,248,255,0.72)';
      for (let i = 0; i < 36; i++) {
        const fx = ((i * 73 + t * (26 + (i % 4) * 8) + Math.sin(t * 1.4 + i) * 18) % W + W) % W;
        const fy = ((i * 41 + t * (34 + (i % 3) * 11)) % (GROUND + 10));
        g.fillRect(Math.round(fx), Math.round(fy), i % 3 ? 2 : 3, i % 3 ? 2 : 3);
      }
      g.restore();
    }
    for (const c of T.crates || []) {
      if (c.kind && c.kind !== 'crate') continue;
      if (c.dead) SA.TerrainArt.rubble(g, c.x0 - 6, c.x1 + 6, c.y1);
      else SA.TerrainArt.crate(g, c.x0, c.y0, Math.round(c.x1 - c.x0), Math.round(c.y1 - c.y0), c.hp / c.max, c.shake > 0 ? (Math.floor(B.t * 40) % 2 ? 1 : -1) : 0);
    }
  }

  // 把世界层放到屏幕上。镜头缩放 × 设备像素比几乎总不是整数，直接最近邻放大会让像素一列宽一列窄（看起来撕裂、发虚），
  // 两次放大（世界 → 1280×720 → CSS）更是雪上加霜。做法（sharp bilinear）：
  // 先按整数倍 n 最近邻放大（每个像素严格 n×n），剩下不到 2 倍的零头用双线性补齐 —— 像素大小一致，只有边缘 1 个设备像素的过渡。
  // 镜头的亚像素位移在这一步平滑处理，车和背景一起移动，不会一顿一顿
  let upC = null;
  function present(vw, vh, ox, oy, fit) {
    const cam = B.cam, Z = cam.z * DPX, n = Math.max(1, Math.floor(Z + 0.001));
    dg.setTransform(1, 0, 0, 1, 0, 0);
    const dx = -(cam.x - ox) * Z, dy = -(cam.y - oy) * Z;
    if (fit < 1) {
      dg.imageSmoothingEnabled = true;
      dg.drawImage(wc, 0, 0, vw * fit, vh * fit, dx, dy, vw * Z, vh * Z);
      return;
    }
    if (n === 1 && Math.abs(Z - 1) < 0.001) {   // 正好 1:1
      dg.imageSmoothingEnabled = false;
      dg.drawImage(wc, 0, 0, vw, vh, Math.round(dx), Math.round(dy), vw, vh);
      return;
    }
    let src = wc;
    if (n > 1) {
      upC = upC || document.createElement('canvas');
      if (upC.width < vw * n || upC.height < vh * n) { upC.width = Math.max(upC.width, vw * n); upC.height = Math.max(upC.height, vh * n); }
      const u = upC.getContext('2d');
      u.imageSmoothingEnabled = false;
      u.clearRect(0, 0, vw * n, vh * n);
      u.drawImage(wc, 0, 0, vw, vh, 0, 0, vw * n, vh * n);
      src = upC;
    }
    dg.imageSmoothingEnabled = true;
    dg.imageSmoothingQuality = 'low';
    dg.drawImage(src, 0, 0, vw * n, vh * n, dx, dy, vw * Z, vh * Z);
  }

  // ---------- 鱼叉（49eb83a:docs/board-astra.md 2026-10-10 交接）：粗铁链 + 抓钩 ----------
  // 只读战斗状态：飞行中的鱼叉弹（B.shots 里 weapon.tether）、连上后的 api.tetherState(s)（两端实时世界坐标）、
  // s.tether.overload（受拉超载累计，用来画链子绷紧发抖）。不改任何规则状态。
  const HOOK = { p: null, e: null }, HFLY = new Map(), HARPOON_ALIVE = new Set();   // HOOK[side]：连着时的画面状态；HFLY：飞行中的鱼叉弹 → 上一帧位置
  let HFX = [];                                         // 收链 / 断链动画
  const isHarpoon = (sh) => !!(sh.weapon && sh.weapon.tether);
  const sideKey = (s) => s === B.p ? 'p' : 'e';
  // 绞盘那一端：鱼叉飞出去之后车还在动，按发射时炮口相对车身的偏移跟着车走
  const muzzleNow = (s, ox, oy, x0) => [ox + (s.x - x0), oy];
  // 车上的鱼叉模块：链子在外面时（飞行、连着、收链动画里）炮口不再画抓钩，绞盘转
  function harpoonOut(s) {
    if (s.tether) return s.tether.cell;
    for (const [sh] of HFLY) if (sh.from === s) return sh.weaponCell;
    for (const f of HFX) if (f.s === s) return f.cell;
    return null;
  }
  // 链子的形状：A（炮口）→ H（抓钩尾环），往下垂 sag 像素，外加横向抖动 wob(u)（u：0 = 炮口，1 = 抓钩）
  function chainCurve(A, H, sag, wob) {
    const dx = H[0] - A[0], dy = H[1] - A[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, pts = [];
    const N = Math.max(4, Math.min(48, Math.round(L / 6)));
    for (let i = 0; i <= N; i++) { const u = i / N, w = wob ? wob(u) : 0; pts.push([A[0] + dx * u + nx * w, A[1] + dy * u + ny * w + sag * 4 * u * (1 - u)]); }
    const acc = [0];
    for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, acc, len: acc[acc.length - 1] };
  }
  // 按弧长取点（从抓钩端量起）：[x, y, 切线 x, 切线 y]
  function chainAt(c, d) {
    const s = Math.max(0, Math.min(c.len, c.len - d));
    let i = 1;
    while (i < c.acc.length - 1 && c.acc[i] < s) i++;
    const a = c.pts[i - 1], b = c.pts[i], seg = (c.acc[i] - c.acc[i - 1]) || 1, k = (s - c.acc[i - 1]) / seg;
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, (b[0] - a[0]) / seg, (b[1] - a[1]) / seg];
  }
  // 铁链：正面环（6 px 粗、中间一个黑孔）和侧面环（3 px 的扁条）交替，从抓钩端往回一节节排——
  // 链子跟着抓钩走，收绳时靠炮口那头的链环一节节钻进去
  function drawChain(c, o = {}) {
    const pitch = o.pitch || 7, line = SA.SPR.line;
    SA.SPR.useCtx(g);
    if (o.alpha != null) g.globalAlpha = o.alpha;
    for (let i = 0, d = 0; d < c.len; i++, d += pitch) {
      const [x, y, tx, ty] = chainAt(c, d + pitch / 2), h = pitch * 0.62;
      if (i % 2 === 0) {
        const ax = Math.round(x - tx * h), ay = Math.round(y - ty * h), bx = Math.round(x + tx * h), by = Math.round(y + ty * h);
        line(ax, ay, bx, by, 6, P.iron[0]);
        line(ax, ay, bx, by, 4, o.hot ? P.iron[4] : P.iron[2]);
        line(ax, ay - 1, bx, by - 1, 2, o.hot ? P.white : P.iron[3]);   // 上半圈受光
        line(Math.round(x - tx * 1.5), Math.round(y - ty * 1.5), Math.round(x + tx * 1.5), Math.round(y + ty * 1.5), 2, P.iron[0]);   // 环中间的孔
        g.fillStyle = P.iron[4]; g.fillRect(Math.round(x - tx * 2), Math.round(y - 2), 1, 1);   // 一点高光
      } else {
        const ex = Math.round(x - tx * (h + 1.5)), ey = Math.round(y - ty * (h + 1.5)), fx = Math.round(x + tx * (h + 1.5)), fy = Math.round(y + ty * (h + 1.5));
        line(ex, ey, fx, fy, 3, P.iron[0]);
        line(ex, ey - 1, fx, fy - 1, 1, o.hot ? P.white : P.iron[3]);
      }
    }
    g.globalAlpha = 1;
  }
  // 抓钩：铁杆 + 带倒刺的矛头 + 两只抓爪 + 尾部拴链的黄铜环。a：朝向（弧度）；bite：0 收拢（飞行）～ 1 张开咬住。返回尾环位置
  function hookHead(x, y, a, bite = 0, draw = true) {
    const line = SA.SPR.line, cx = Math.cos(a), cy = Math.sin(a), nx = -cy, ny = cx;
    const Q = (along, side) => [Math.round(x + (cx * along + nx * side) * 1.4), Math.round(y + (cy * along + ny * side) * 1.4)];   // 整体放大 1.4 倍
    if (!draw) return Q(-14, 0);
    SA.SPR.useCtx(g);
    line(...Q(-13, 0), ...Q(0, 0), 4, P.iron[0]); line(...Q(-12, -0.4), ...Q(-1, -0.4), 2, P.iron[3]);   // 杆
    for (const sd of [-1, 1]) { line(...Q(4, 0), ...Q(-2, sd * 3.5), 2, P.iron[1]); line(...Q(-2, sd * 3.5), ...Q(0, sd), 1, P.iron[4]); }   // 矛头两侧倒刺
    line(...Q(0, 0), ...Q(5, 0), 2, P.iron[4]);   // 矛尖
    const open = 2.5 + bite * 3.5;   // 抓爪：飞行时贴着杆，咬住时张开往回勾
    for (const sd of [-1, 1]) { line(...Q(-6, 0), ...Q(-9 + bite * 2, sd * open), 2, P.iron[1]); line(...Q(-9 + bite * 2, sd * open), ...Q(-6 + bite, sd * (open + 1.5)), 1, P.iron[3]); }
    const [rx, ry] = Q(-14, 0); SA.SPR.disc(rx, ry, 3, P.brass[0]); SA.SPR.disc(rx, ry, 1.8, P.brass[2]); SA.SPR.disc(rx - 1, ry - 1, 0.8, P.brass[3]);   // 尾环
    return [rx, ry];
  }
  function hookSparks(x, y, n, col) { for (let i = 0; i < n; i++) B.parts.push({ type: 'spark', x, y, vx: vr(-140, 140), vy: vr(-180, -30), life: vr(0.12, 0.3), max: 0.3, col }); }

  function harpoons(t) {
    const dtF = Math.max(0, Math.min(0.05, t - (HOOK.t || t))); HOOK.t = t;
    // 1. 飞行中的鱼叉：抓钩朝着飞行方向，身后拖着放出去的铁链（微微下垂、尾段甩动）
    const alive = HARPOON_ALIVE;
    alive.clear();
    for (const sh of B.shots) {
      if (!isHarpoon(sh) || sh.done) continue;
      alive.add(sh);
      let f = HFLY.get(sh);
      if (!f) HFLY.set(sh, f = { x0: sh.from.x, ox: sh.originX, oy: sh.originY });
      f.x = sh.x; f.y = sh.y; f.a = Math.atan2(sh.vy, sh.vx);
      if (sh.delay > 0) continue;
      const A = muzzleNow(sh.from, f.ox, f.oy, f.x0), L = Math.hypot(sh.x - A[0], sh.y - A[1]);
      drawChain(chainCurve(A, hookHead(sh.x, sh.y, f.a, 0, false), Math.min(14, L * 0.07), (u) => Math.sin(u * 9 - t * 30) * 1.5 * u));
      hookHead(sh.x, sh.y, f.a, 0);
    }
    // 飞行的鱼叉没了：连上了 → 第 2 步接手；没连上（落地、打空、飞出射程）→ 收链把抓钩拽回炮口
    for (const [sh, f] of HFLY) {
      if (alive.has(sh)) continue;
      HFLY.delete(sh);
      if (sh.from.tether && sh.from.tether.cell === sh.weaponCell) continue;
      if (f.x == null) continue;
      HFX.push({ kind: 'reel', s: sh.from, cell: sh.weaponCell, x0: f.x0, ox: f.ox, oy: f.oy, hx: f.x, hy: f.y, t: 0, dur: 0.45 });
      if (BA && BA.harpoon) BA.harpoon('reel', f.x);
    }
    // 2. 连着的鱼叉
    const sideCars = _sideCarsBuf;
    sideCars[0] = B.p; sideCars[1] = B.e;
    for (const s of sideCars) {
      if (!s) continue;
      const k = sideKey(s), ts = api.tetherState(s), h = HOOK[k];
      if (!ts) {
        if (h) {   // 刚断开：时间到了 = 松钩收链；没到时间 = 绷断（超载、超距、模块被打坏）
          HOOK[k] = null;
          const A = h.from, H = h.to;
          const manual = s.tetherReleasedAt != null && Math.abs(B.t - s.tetherReleasedAt) < 0.25;
          if (h.remaining < 0.1 || s.dead || manual) { if (!s.dead) { HFX.push({ kind: 'reel', s, cell: h.cell, x0: s.x, ox: A[0], oy: A[1], hx: H[0], hy: H[1], t: 0, dur: 0.35 }); if (BA && BA.harpoon) BA.harpoon('reel', H[0]); } }
          else {
            const kb = vr(0.35, 0.65), bx = A[0] + (H[0] - A[0]) * kb, by = A[1] + (H[1] - A[1]) * kb + h.sag * 4 * kb * (1 - kb);
            HFX.push({ kind: 'snap', s, cell: h.cell, x0: s.x, ox: A[0], oy: A[1], hx: H[0], hy: H[1], bx, by, a: h.a, t: 0, dur: 0.75 });
            hookSparks(bx, by, 12, P.brass[3]);
            for (let i = 0; i < 4; i++) B.parts.push({ type: 'debris', x: bx, y: by, vx: vr(-160, 160), vy: vr(-240, -80), life: vr(0.6, 1), max: 1, col: P.iron[1] });   // 崩飞的链环
            B.shake = Math.max(B.shake, 3);
            if (BA && BA.harpoon) BA.harpoon('snap', bx);
          }
        }
        continue;
      }
      const A = ts.from, H = ts.to, a = Math.atan2(H[1] - A[1], H[0] - A[0]);
      if (!h) {   // 刚咬上：火星 + 一道波沿链子传回绞盘
        HOOK[k] = { t0: t, sag: 2, strain: 0, ov: s.tether.overload || 0 };
        hookSparks(H[0], H[1], 8, P.white);
        B.shake = Math.max(B.shake, 2);
        if (BA && BA.harpoon) BA.harpoon('attach', H[0]);
      }
      const hk = HOOK[k];
      hk.from = A; hk.to = H; hk.remaining = ts.remaining; hk.cell = ts.cell; hk.a = a;
      // 绷紧：两车离得比收绳距离远时链子在拉（几乎拉直）；贴在一起不拉时链子松垂
      const o = s.tether.target, pulling = o && Math.abs(o.x - s.x) > 18, L = Math.hypot(H[0] - A[0], H[1] - A[1]);
      hk.sag += ((pulling ? 1.5 : Math.min(18, L * 0.14)) - hk.sag) * Math.min(1, dtF * 8);
      // 超载：overload 在涨 = 正往外硬拽，链子发抖、一闪一闪发亮、冒火星
      const ov = s.tether.overload || 0;
      hk.strain = ov > hk.ov + 1e-9 ? 1 : hk.strain * Math.pow(0.02, dtF);
      hk.ov = ov;
      const age = t - hk.t0, wave = age < 0.45 ? 1 - age / 0.45 : 0, uc = 1 - age / 0.45;
      const wob = (u) => hk.strain * 1.4 * Math.sin(u * 40 + t * 70) * Math.sin(Math.PI * u) + (wave ? 6 * wave * Math.exp(-(((u - uc) / 0.1) ** 2)) : 0);
      // 抓钩咬在被拴的模块上：矛尖正好扎到模块中心（不穿出车背），抓爪张开
      const tx = H[0] - Math.cos(a) * 7, ty = H[1] - Math.sin(a) * 7;
      drawChain(chainCurve(A, hookHead(tx, ty, a, 1, false), hk.sag, wob), { pitch: 5 + hk.strain * 0.6, hot: hk.strain > 0.6 && Math.sin(t * 50) > 0 });
      hookHead(tx, ty, a, 1);
      if (s === B.p && !touchUI && !B.watching) {
        const label = SA.Config.text('battle_tether_rmb');
        g.save();
        g.font = 'bold 12px "Microsoft YaHei", sans-serif';
        const tw = g.measureText(label).width;
        const lx = Math.round(A[0] - tw / 2), ly = Math.round(A[1] - 26);
        g.fillStyle = 'rgba(20, 24, 30, 0.78)';
        g.fillRect(lx - 5, ly - 12, tw + 10, 17);
        g.strokeStyle = '#c89b4b';
        g.lineWidth = 1;
        g.strokeRect(lx - 4.5, ly - 11.5, tw + 9, 16);
        g.fillStyle = '#ffebb3';
        g.fillText(label, lx, ly + 1);
        g.restore();
      }
      if (hk.strain > 0.3 && Math.random() < dtF * 14 * hk.strain) { const end = Math.random() < 0.5 ? A : H; hookSparks(end[0], end[1], 2, P.brass[3]); }
    }
    // 3. 收链 / 断链
    for (const f of HFX) f.t += dtF;
    compact(HFX, f => f.t < f.dur && !f.s.dead);
    for (const f of HFX) {
      const q = f.t / f.dur, A = muzzleNow(f.s, f.ox, f.oy, f.x0);
      if (f.kind === 'reel') {
        // 抓钩被绞盘拽回来：先快后慢，链子越收越短
        const e = 1 - Math.pow(1 - q, 2.2), hx = f.hx + (A[0] - f.hx) * e, hy = f.hy + (A[1] - f.hy) * e, a = Math.atan2(hy - A[1], hx - A[0]);
        if (Math.hypot(hx - A[0], hy - A[1]) < 12) continue;
        drawChain(chainCurve(A, hookHead(hx, hy, a, 0, false), Math.min(10, Math.hypot(hx - A[0], hy - A[1]) * 0.1) * (1 - q), (u) => Math.sin(u * 12 + t * 40) * 2 * (1 - q)));
        hookHead(hx, hy, a, 0.3 * (1 - q));
      } else {
        // 绷断：靠炮口的一截甩着弹回去；另一截挂在抓钩上往下垂落，最后淡出
        const e = Math.min(1, f.t / 0.3), rx = f.bx + (A[0] - f.bx) * e, ry = f.by + (A[1] - f.by) * e;
        if (e < 1 && Math.hypot(rx - A[0], ry - A[1]) > 4) drawChain(chainCurve(A, [rx, ry], 0, (u) => Math.sin(u * 14 - t * 50) * 4 * (1 - e) * u));
        const fall = 0.5 * 700 * f.t * f.t, gy = groundAt(f.bx) - 3, ex = f.bx + (f.hx - f.bx) * 0.35 * Math.min(1, f.t * 3), ey = Math.min(gy, f.by + fall);
        const alpha = q > 0.7 ? 1 - (q - 0.7) / 0.3 : 1, hx = f.hx - Math.cos(f.a) * 7, hy = f.hy - Math.sin(f.a) * 7;
        drawChain(chainCurve([ex, ey], hookHead(hx, hy, f.a, 1 - q, false), Math.min(16, fall * 0.3)), { alpha });
        g.globalAlpha = alpha; hookHead(hx, hy, f.a, 1 - q); g.globalAlpha = 1;
      }
    }
  }

  // 蒸汽喷射器：战斗里它照常一发发打「蒸汽弹」（每 0.1 秒一发，飞到射程尽头就没了），画面上不画弹头，
  // 而是按这些弹画一道从管口到最远那一发的连续蒸汽锥——最远处就是射程尽头或打中的车，所以绝不会超过射程；
  // 停止喷射后，蒸汽团跟着最后几发离开管口、飞到射程尽头散掉
  const JETS = new Map(), JET_NOW = new Map(), JET_NOW_POOL = [], flameJets = [];
  // 常规世界画布按整数像素平移。相同半径只构造一次各行的阶梯边界，透明度和先后顺序仍逐团合成。
  // 超远景缩绘时各行存在亚像素覆盖，保留原有采样。
  const jetDiscs = [];
  let jetPixels = false;
  function jetDisc(x, y, r) {
    x = Math.round(x); y = Math.round(y); r = Math.max(1, Math.round(r));
    if (!jetPixels || r > 40) {
      for (let dy = -r; dy <= r; dy++) { const w = Math.floor(Math.sqrt(r * r - dy * dy)); g.fillRect(x - w, y + dy, w * 2 + 1, 1); }
      return;
    }
    let disc = jetDiscs[r];
    if (!disc) {
      disc = jetDiscs[r] = new Path2D();
      for (let dy = -r; dy <= r; dy++) {
        const w = Math.floor(Math.sqrt(r * r - dy * dy));
        disc.rect(-w, dy, w * 2 + 1, 1);
      }
    }
    g.translate(x, y); g.fill(disc); g.translate(-x, -y);
  }
  // 喷流末端的圆团和滞留白雾比单发射线宽。沿实心棱边从雾心投影遮住背面，空窗仍能透出喷流。
  // 只裁画布。实际伤害、喷射射程与雾心漂移均由战斗层决定。
  function clipSpray(x, y, radius) {
    g.save();
    const l = x - radius, r = x + radius;
    g.beginPath(); g.moveTo(l, y - radius); g.lineTo(l, groundAt(l));
    for (const p of B.ter.points) if (p.x > l && p.x < r) g.lineTo(p.x, p.y);
    g.lineTo(r, groundAt(r)); g.lineTo(r, y - radius); g.closePath(); g.clip();
    const roof = B.ter.vault;
    if (roof) {
      g.beginPath(); g.moveTo(l, y + radius); g.lineTo(l, -roof.at(l));
      for (const p of roof.points) if (p.x > l && p.x < r) g.lineTo(p.x, -p.y);
      g.lineTo(r, -roof.at(r)); g.lineTo(r, y + radius); g.closePath(); g.clip();
    }
    function shade(a, b, c, d) {
      // 外框已经裁过，偶奇填充只会从可见区域中扣掉这条棱边投下的四边形。
      // 雾心可能距墙不足一个像素。按到棱边的实际垂距展开，保证投影覆盖整个喷流范围。
      const k = 2 * radius / Math.abs(a === c ? a - x : b - y);
      g.beginPath(); g.rect(l, y - radius, radius * 2, radius * 2);
      g.moveTo(a, b); g.lineTo(c, d);
      g.lineTo(c + (c - x) * k, d + (d - y) * k);
      g.lineTo(a + (a - x) * k, b + (b - y) * k);
      g.closePath(); g.clip('evenodd');
    }
    for (const wall of B.ter.solids) {
      const { x0, y0, x1, y1 } = wall;
      if (x1 < l || x0 > r || y1 < y - radius || y0 > y + radius) continue;
      if (x < x0) shade(x0, y0, x0, y1);
      if (x > x1) shade(x1, y0, x1, y1);
      if (y < y0) shade(x0, y0, x1, y0);
      if (y > y1) shade(x0, y1, x1, y1);
    }
  }

  function steamJets(t) {
    const now = JET_NOW;
    // 当前帧的喷流索引只按武器键变化。清空映射前把索引对象放回池中，
    // 避免连续喷火在每个动画帧创建和回收同样的 min/max/newest 记录。
    for (const item of now.values()) JET_NOW_POOL.push(item);
    now.clear();
    for (const sh of B.shots) {
      if (!sh.weapon || (sh.weapon.proj !== 'steam' && sh.weapon.proj !== 'flame') || sh.delay > 0 || sh.done) continue;
      const key = sh.weaponCell || sh.weapon, d = Math.hypot(sh.x - sh.originX, sh.y - sh.originY);
      let n = now.get(key);
      if (!n) {
        n = JET_NOW_POOL.pop() || {};
        n.min = 1e9; n.max = 0; n.newest = null; n.proj = sh.weapon.proj;
        n.range = sh.range || sh.weapon.range || 215; n.cone = sh.weapon.cone || 10;
        now.set(key, n);
      }
      if (d < n.min) { n.min = d; n.newest = sh; }
      n.max = Math.max(n.max, d);
    }
    for (const [key, n] of now) {
      let j = JETS.get(key);
      if (!j) JETS.set(key, j = { hist: [] });
      const sh = n.newest;
      j.ox = sh.originX; j.oy = sh.originY; j.a = Math.atan2(sh.vy, sh.vx); j.proj = n.proj; j.range = n.range; j.cone = n.cone; j.min = n.min; j.seen = t;
      // 暂停或高刷新率下，同一规则时刻可能重画多次。每个时刻仅需一个最远样本。
      const last = j.hist[j.hist.length - 1], end = Math.min(n.range, n.max);
      if (last && last[0] === t) last[1] = Math.max(last[1], end);
      else j.hist.push([t, end]);
    }
    for (const [key, j] of JETS) {
      // 远端：最近 0.15 秒里喷流弹到过的最远处（打中车时停在车表并爆成大股白雾）
      compact(j.hist, h => t - h[0] < 0.15);
      if (!now.has(key)) { if (t - j.seen > 0.12 || !j.hist.length) { JETS.delete(key); continue; } }
      let farSample = 0;
      for (const sample of j.hist) farSample = Math.max(farSample, sample[1]);
      const far = Math.min(j.range, farSample), near = now.has(key) ? Math.max(0, j.min - 64) : far;
      if (far - near < 2) continue;
      if (j.proj === 'flame') {
        j.near = near; j.far = far;
        flameJets.push(j);
        continue;
      }
      if (B.ter?.points) clipSpray(j.ox, j.oy, far + 80);
      drawJet(j, near, far, t);
      if (B.ter?.points) g.restore();
    }
  }
  function drawJet(j, near, far, t) {
    const cx = Math.cos(j.a), cy = Math.sin(j.a), half = Math.tan(j.cone * Math.PI / 180), R = j.range;
    // 高压白汽柱沿锥面翻滚扩张，越靠近受击面越浓越宽，末端卷出明显的撞击白雾团
    const step = 6, flow = (t * 320) % step;
    for (const k of [0, 2, 1]) for (let s = near + ((flow + k * step / 3) % step); s <= far; s += step) {
      const q = s / R, seed = Math.round((s - flow - k * step / 3) / step) * 7 + k * 13;
      const side = ((k - 1) * 0.62 + Math.sin(seed * 1.7 + t * 5.5) * 0.42) * half * s;
      const r = 2.2 + q * 11.5 + Math.sin(seed * 2.3) * q * 2.5;
      const x = j.ox + cx * s - cy * side, y = j.oy + cy * s + cx * side - q * q * 10;
      g.globalAlpha = Math.max(0, (k === 1 ? 0.92 : 0.68) * (1 - q * q * 0.55));
      g.fillStyle = q < 0.35 ? P.white : q < 0.7 ? P.steam[2] : P.steam[1];
      jetDisc(x, y, r);
    }
    // 管口实心高压白汽
    g.globalAlpha = 0.95; g.fillStyle = P.white;
    for (let s = near; s < Math.min(far, near + 18); s += 3) jetDisc(j.ox + cx * s, j.oy + cy * s, 1.8 + s * 0.1);
    // 末端撞击翻卷的厚白汽头
    const hx = j.ox + cx * far, hy = j.oy + cy * far;
    for (let i = 0; i < 4; i++) {
      const ang = t * 4.2 + i * 1.6, rad = 6 + (i % 2) * 5;
      g.globalAlpha = 0.72 - i * 0.1;
      g.fillStyle = i < 2 ? P.white : P.steam[2];
      jetDisc(hx + Math.cos(ang) * rad, hy + Math.sin(ang) * rad - 3, 9 + i * 2.5);
    }
    g.globalAlpha = 1;
  }
  // 车前滞留白雾：蒸汽与喷火器在受击车前形成明显且持续翻滚的白色雾墙，直观提示升温加速与火炮散射。
  function drawHeatMists(t) {
    const list = B.mists;
    if (!list || !list.length) return;
    const full = effectsOn();
    // 性能档位沿用稳帧器。低档减少雾团采样数量，保留轮廓和颜色层次。
    const tier = perfTier();
    for (const m of list) {
      const fade = clamp(m.life / 1.4, 0, 1) * clamp(m.density, 0, 1);
      if (fade <= 0.01) continue;
      const gy = groundAt(m.x), rx = m.rx, ry = m.ry, seed = m.seed || 7;
      const baseY = Math.min(gy - 8, m.y + ry * 0.32);
      if (B.ter?.points) clipSpray(m.x, m.y, rx + ry + 50);
      if (!full) {
        const count = tier >= 2 ? 4 : tier === 1 ? 6 : 7;
        for (let i = 0; i < count; i++) {
          const f = (i / Math.max(1, count - 1) - 0.5) * 1.5, bob = Math.sin(t * 1.8 + i * 2.1 + seed) * 5;
          g.globalAlpha = (i % 2 ? 0.44 : 0.34) * fade;
          g.fillStyle = i % 3 === 0 ? P.white : P.steam[2];
          jetDisc(m.x + f * rx, baseY - 18 - (i % 3) * 16 + bob, 18 + (i % 3) * 7);
        }
        if (B.ter?.points) g.restore();
        continue;
      }
      // 1. 底层厚白雾幕：完整覆盖车前区域与地面之间
      const lowerCount = tier >= 2 ? 5 : tier === 1 ? 7 : 9;
      for (let i = 0; i < lowerCount; i++) {
        const u = (i / Math.max(1, lowerCount - 1) - 0.5) * 1.65;
        const px = m.x + u * rx + Math.sin(t * 1.3 + i * 1.9 + seed) * 10;
        const py = baseY - 16 - (i % 3) * 20 + Math.cos(t * 1.1 + i * 2.3) * 6;
        const rad = (22 + (i % 3) * 8) * (0.75 + 0.25 * m.density);
        g.globalAlpha = 0.42 * fade * (1 - Math.abs(u) * 0.22);
        g.fillStyle = P.steam[1];
        jetDisc(px, py, rad);
      }
      // 2. 贴地翻滚雾毯
      const floorCount = tier >= 2 ? 4 : tier === 1 ? 6 : 8;
      for (let i = 0; i < floorCount; i++) {
        const u = (i / Math.max(1, floorCount - 1) - 0.5) * 1.75;
        const px = m.x + u * rx + Math.sin(t * 2.1 + i * 2.7 + seed) * 8;
        const py = groundAt(px) - 8 - (i % 2) * 9;
        g.globalAlpha = 0.54 * fade * (1 - Math.abs(u) * 0.2);
        g.fillStyle = i % 2 ? P.white : P.steam[2];
        jetDisc(px, py, 14 + (i % 3) * 5);
      }
      // 3. 中层浓白翻卷汽团
      const middleCount = tier >= 2 ? 7 : tier === 1 ? 10 : 14;
      for (let i = 0; i < middleCount; i++) {
        const cyc = (t * 0.34 + i / middleCount + (seed % 17) * 0.05) % 1;
        const spreadX = Math.sin(i * 2.399 + seed) * rx * 0.82;
        const px = m.x + spreadX + Math.sin(t * 1.9 + i * 1.7) * 11;
        const py = baseY - 6 - cyc * (ry * 1.15);
        const rad = (13 + (i % 4) * 4.5) * (0.8 + cyc * 0.45);
        const env = Math.sin(cyc * Math.PI);
        g.globalAlpha = (0.52 + 0.22 * (i % 2)) * env * fade;
        g.fillStyle = cyc < 0.55 ? P.white : P.steam[2];
        jetDisc(px, py, rad);
      }
      // 4. 喷火器产生的炙热白雾附加微弱底红与火星余烬，区分喷火高温热汽
      if (m.kind === 'flame') {
        const flameCount = tier >= 2 ? 2 : tier === 1 ? 3 : 4;
        for (let i = 0; i < flameCount; i++) {
          const px = m.x + (i - 1.5) * rx * 0.38 + Math.sin(t * 3 + i) * 7;
          const py = baseY - 12 - (i % 2) * 14;
          g.globalAlpha = 0.2 * fade;
          g.fillStyle = P.fire[1];
          jetDisc(px, py, 14 + (i % 2) * 5);
        }
        const emberCount = tier >= 2 ? 4 : tier === 1 ? 5 : 7;
        for (let i = 0; i < emberCount; i++) {
          const cyc = (t * 0.85 + i / emberCount + (seed % 13) * 0.07) % 1;
          const px = m.x + Math.sin(i * 3.1 + seed) * rx * 0.72 + Math.sin(t * 5 + i) * 6;
          const py = baseY - 4 - cyc * (ry * 1.2);
          g.globalAlpha = (1 - cyc) * 0.9 * fade;
          g.fillStyle = i % 2 ? P.fire[3] : P.fire[2];
          g.fillRect(Math.round(px), Math.round(py), 2, 2);
        }
      }
      if (B.ter?.points) g.restore();
    }
    g.globalAlpha = 1;
  }

  // 十件车载装备的外部表现直接读取规则状态。水束和地雷即使关闭烟火也保留，便于判断命中与通行。
  function equipmentWorld(t) {
    SA.SPR.useCtx(g);
    const line = SA.SPR.line;
    for (const m of B.mines || []) {
      if (m.life <= 0) continue;
      const x = Math.round(m.x), y = Math.round(m.y);
      g.fillStyle = P.dark[0]; jetDisc(x, y, 8);
      g.fillStyle = P.iron[2]; jetDisc(x - 1, y - 1, 6);
      g.fillStyle = P.dark[1]; jetDisc(x, y + 1, 5);
      line(x - 5, y, x + 5, y, 2, P.iron[3]);
      for (const d of [-1, 1]) line(x + d * 4, y - 4, x + d * 6, y - 6, 2, P.iron[3]);
      g.fillStyle = P.brass[2]; g.fillRect(x - 1, y - 9, 2, 2);
    }
    for (const j of B.streams || []) {
      if (j.life <= 0) continue;
      const alpha = Math.min(1, j.life / 0.1);
      g.globalAlpha = alpha;
      line(j.x, j.y, j.tx, j.ty, 3, P.water[1]);
      line(j.x, j.y - 1, j.tx, j.ty - 1, 1, P.water[3]);
      const a = Math.atan2(j.ty - j.y, j.tx - j.x), nx = -Math.sin(a), ny = Math.cos(a);
      for (let i = -2; i <= 2; i++) {
        const d = (Math.floor(t * 23) + i * 7) % 11;
        g.fillStyle = P.water[i & 1 ? 2 : 3];
        g.fillRect(Math.round(j.tx + nx * i * 4 - Math.cos(a) * d), Math.round(j.ty + ny * i * 4 - Math.sin(a) * d), 2, 2);
      }
    }
    g.globalAlpha = 1;
    const sideCars = _sideCarsBuf;
    sideCars[0] = B.p; sideCars[1] = B.e;
    for (const s of sideCars) {
      if (!s) continue;
      // 模块局部坐标先镜像再随悬挂倾斜，烟口与水汽不会在斜坡或敌车上脱离零件。
      const at = (r, c, x, y) => toWorld(s, facesRight(s) ? cellX(s, c) + x : cellX(s, c) + C - x, cellY(r, s) + y);
      SA.V.each(s.v, (cell, r, c) => {
        if (!alive(cell)) return;
        if (cell.id === 'reverse_jet' && cell.workPhase >= 0.35 && cell.workPhase <= 0.65 && effectsOn()) {
          const a = at(r, c, 47, 12), b = at(r, c, 78, 12), dir = facesRight(s) ? 1 : -1;
          line(...a, ...b, 4, P.steam[1]); line(...a, b[0] - dir * 5, b[1] - 1, 2, P.steam[2]);
          for (let i = 0; i < 5; i++) {
            const d = (t * 28 + i * 5) % 26, pos = at(r, c, 49 + d, 12 + Math.sin(i * 3 + t * 12) * d * 0.11);
            g.fillStyle = P.steam[2]; jetDisc(...pos, 1 + d / 12);
          }
        }
        if (cell.id === 'smoke_stack' && s.screen > 0) {
          const origin = at(r, c, 12, 1), strong = Math.min(1, s.screen);
          // 烟幕只在这个存活烟筒上出现。低特效保留几团淡烟，标明仍有效的遮蔽状态。
          for (let i = 0; i < (effectsOn() ? 15 : 4); i++) {
            const u = ((t * 0.28 + i / 15) % 1), drift = (facesRight(s) ? -1 : 1) * u * 62;
            g.globalAlpha = (1 - u) * strong * 0.45;
            g.fillStyle = i % 2 ? P.steam[0] : P.dark[2];
            jetDisc(origin[0] + drift + Math.sin(i * 3) * u * 17, origin[1] - u * 91, 6 + u * 20);
          }
          g.globalAlpha = 1;
        }
        if (cell.quench > 0 && effectsOn()) {
          const f = SA.fp(cell), pos = at(r, c, f.w * C / 2, f.h * C / 2);
          for (let i = 0; i < 5; i++) {
            const u = (t * 0.65 + i / 5) % 1;
            g.globalAlpha = (1 - u) * 0.67; g.fillStyle = P.steam[2];
            jetDisc(pos[0] + Math.sin(i * 2 + u) * 9, pos[1] - u * 31, 2 + u * 5);
          }
          g.globalAlpha = 1;
        }
      });
    }
  }

  // 把强光限制在爆点附近，低亮度的外圈只照亮邻近的金属和地面。
  function hotLight(x, y, radius, strength) {
    if (perfTier() >= 2) return;
    g.globalAlpha = strength;
    g.drawImage(feel.gas.glow, x - radius, y - radius, radius * 2, radius * 2);
    g.globalAlpha = 1;
  }

  // 给这次爆发生成一小块有细碎边缘的热气和烟尘。用三种尺度的平滑噪声打散轮廓，
  // 让亮芯连成片、外侧撕成缕。固定纹理不闪烁，也不消耗战斗随机数。
  function reportGas() {
    const w = 152, h = 104, field = Float32Array.from({ length: 1024 }, (_, i) => Math.sin(i * 91.37 + 42.9) * 43758.5453 % 1);
    const n = (a, b) => field[(b & 31) * 32 + (a & 31)];
    const noise = (x, y) => {
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
      return ((1 - u) * n(i, j) + u * n(i + 1, j)) * (1 - v) + ((1 - u) * n(i, j + 1) + u * n(i + 1, j + 1)) * v;
    };
    const make = (width = w, height = h) => {
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      return canvas.getContext('2d', { willReadFrequently: true });
    };
    const fire = make(), smoke = make();
    const hot = fire?.createImageData?.(w, h), ash = smoke?.createImageData?.(w, h);
    if (!hot?.data || !ash?.data) return null;
    const steelImpact = !!B.trial?.steelImpact;
    for (let i = 0; i < w * h; i++) {
      const x = i % w - 30, y = Math.floor(i / w) - 52;
      const n = noise(x / 17, y / 12) * 0.66 + noise(x / 7, y / 5) * 0.4 + noise(x / 2.5, y / 2) * 0.24;
      // 火芯沿炮管轴线集中，两侧短促喷开。外面的烟有背光的褶皱，和火芯分开平移、扩散。
      const nose = 1 - ((x - 40) / 55) ** 2 - (y / 20) ** 2;
      const side = 0.72 - ((x - 3 + Math.abs(y) * 0.2) / 14) ** 2 - (y / 34) ** 2;
      const flame = Math.max(nose, side, 1.18 - ((x - 36) / 69) ** 2 - (y / 7) ** 2) + n;
      const j = i * 4, f = hot.data, s = ash.data, grey = 135 + 88 * n - 0.94 * y;
      f[j] = 255; f[j + 1] = 115 + 165 * flame; f[j + 2] = 14 + 223 * flame;
      f[j + 3] = Math.min(255, (flame + 0.23) * 420) * clamp((x + 24) / 22, 0, 1);
      // 留住火芯的白热亮度，把外焰收成断续的橘红薄边，烟气背光面压暗。
      if (steelImpact) {
        const heat = flame + 0.23 * noise(x / 11, y / 2.7);
        f[j + 1] = 84 + 193 * heat; f[j + 2] = -24 + 249 * heat;
        f[j + 3] *= clamp(heat * 3 + 0.65, 0, 1);
      }
      const shade = steelImpact ? grey * 0.83 - 24 + 27 * n : grey;
      s[j] = shade + 9; s[j + 1] = shade + 4; s[j + 2] = shade - 4;
      s[j + 3] = 177 * (Math.max(1 - ((x - 40) / 58) ** 2 - (y / 34) ** 2, side) + n * 0.82);
    }
    fire.putImageData(hot, 0, 0); smoke.putImageData(ash, 0, 0);
    // 把发光和曳尾也烘在小画布里，第一发只贴图，不在战斗帧上新建带旋转的渐变。
    const glow = make(h, h), tail = make(w, 1);
    const light = glow.createRadialGradient(h / 2, h / 2, 0, h / 2, h / 2, h / 2);
    light.addColorStop(0, '#fffbd5'); light.addColorStop(0.22, '#ffbc53a0');
    light.addColorStop(0.56, '#ff761b48'); light.addColorStop(1, '#ed541000');
    glow.fillStyle = light; glow.fillRect(0, 0, h, h);
    const streak = tail.createLinearGradient(0, 0, w, 0);
    streak.addColorStop(0, '#fff0ce00'); streak.addColorStop(0.65, '#ffce7b99'); streak.addColorStop(1, '#fff8dc');
    tail.fillStyle = streak; tail.fillRect(0, 0, w, 1);
    return { fire: fire.canvas, smoke: smoke.canvas, glow: glow.canvas, tail: tail.canvas };
  }

  // 炮口喷流由白热窄芯、两侧排气、向前卷起的烟尘组成。起始位置固定在出膛点，
  // 火芯先灭、火舌沿炮口轴线撕开，浓烟比弹丸慢。重炮仍从原来的锁帧结束点开始散开。
  function drawPlume(shot, t) {
    const { smoke, fire, glow, tail } = feel.gas, scale = shot.scale;
    const k = Math.max(0, 1 - t / (0.035 + 0.062 * scale));
    const u = 1 - Math.exp(-7 * t), fade = Math.max(0, 1 - t / (0.16 + 0.6 * scale));
    g.save();
    g.translate(Math.round(shot.x), Math.round(shot.y));
    g.rotate(shot.angle);
    g.scale(scale, scale);
    // 火光从后坐后的炮口接上，在制退器两侧喷开。贴图先合到世界像素层再随镜头放大。
    g.translate(-12, 0);
    for (let i = -1; i <= 1; i++) {
      g.save();
      g.translate(i ? -5 - 8 * u : 30 + 74 * u, i * (9 + u * 48) - t * 58);
      g.rotate(i * (1.86 + t * 0.7));
      g.globalAlpha = (i ? 0.55 : 0.81) * fade;
      g.drawImage(smoke, -36 - u * 52, -38 - u * 38, 113 + u * 135, 76 + u * 76);
      if (k > 0) {
        g.globalAlpha = k * (i ? 0.73 : 0.98);
        g.drawImage(fire, i ? -10 : -54, i ? -19 : -48, i ? 45 + 4 * i : 174, i ? 38 : 96);
      }
      g.restore();
    }
    if (k > 0) {
      hotLight(39, 0, 185, k * 0.79);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.75 * k;
      g.drawImage(glow, -35 + 116 * t, -24, 158, 48);
      for (let i = 0; i < 15; i++) {
        const a = i * 7.13 + shot.seed;
        const x = 77 + Math.sin(a * 3) * 59 + 515 * t;
        g.globalAlpha = k * (0.61 + 0.35 * Math.cos(a));
        g.drawImage(tail, x, Math.sin(a) * (9 + x * 0.19), 7 + 4 * (i % 6), i % 4 ? 1 : 2);
      }
    }
    g.restore();
    // 近地重炮从炮口下方掀起一条低矮尘浪，跟着后坐释放，先于高处的烟气落地。
    if (scale >= 1 && shot.y > groundAt(shot.x) - 120) {
      g.globalAlpha = fade * 0.65;
      g.drawImage(smoke, shot.x - 58 + 95 * u, groundAt(shot.x) - 20 - 36 * u, 118 + 155 * u, 27 + 49 * u);
      g.globalAlpha = 1;
    }
  }

  // 曳光只画在弹丸已经走过的距离内。暗色钢头前行，灼热弹底和短曝光拖迹留在后方。
  function drawRound(sh) {
    const heavy = sh.weaponCell.id === 'cannon_heavy', big = sh.big;
    const distance = Math.hypot(sh.x - sh.originX, sh.y - sh.originY);
    const siege = B.opening && sh.weaponCell.id === 'cannon_giant';
    const size = siege ? 1 : heavy ? 1.25 : big ? 0.84 : 0.45;
    const span = Math.min(distance / size, 34 + 54 * Math.exp(-distance / 380));
    g.save(); g.translate(Math.round(sh.x), Math.round(sh.y)); g.rotate(Math.atan2(sh.vy, sh.vx));
    g.scale(size, size);
    g.globalAlpha = 0.77;
    g.drawImage(feel.gas.glow, -span - 6, -5, span + 10, 10);
    g.drawImage(feel.gas.tail, -span, -1, span, 2);
    hotLight(-6, 0, big ? 15 : 10, 0.5);
    if (siege) {
      // 特写直接用龙门吊上的黄铜弹体，紫铜弹带与弹底朝向和飞行速度一致。
      g.globalAlpha = 1;
      g.rotate(Math.PI / 2);
      SA.SPR.giantRound(g);
      g.restore();
      return;
    }
    g.fillStyle = '#271e1c'; g.fillRect(-8, -3, 10, 6); g.fillRect(2, -2, 3, 4); g.fillRect(5, -1, 2, 2);
    g.fillStyle = '#d5944d'; g.fillRect(-7, -2, 9, 4);
    g.fillStyle = '#fff3c7'; g.fillRect(-9, -2, 9, 1); g.fillRect(-10, -2, 3, 4);
    g.restore();
  }

  // 在途只画实际存在的弹。以当前高度的落地时间、前方车缘和剩余射程估计节奏，
  // 不预测命中。转向、风场或贯穿均不能凭空产生第二次出膛与爆炸。
  function projectRound(sh, p, path) {
    const { x, y, vx, vy, g: gravity } = sh;
    const speed = Math.hypot(vx, vy);
    if (!speed || !gravity || sh.originX == null) return;
    // 第一次扫过的长度来自真正离膛的那一步，不能把齐射等待或暂停算进飞行时间。
    const flown = Math.hypot(x - sh.originX, y - sh.originY);
    path.start ??= B.t - (Math.abs(vx) > 1 ? (x - sh.originX) / vx : flown / speed);
    const age = B.t - path.start;
    const height = Math.max(0, groundAt(x) - y);
    let left = (Math.sqrt(vy * vy + 2 * gravity * height) - vy) / gravity;
    if (sh.range) left = Math.min(left, Math.max(0, sh.range - flown) / speed);
    for (const car of sh.targets || []) {
      if (!car || car.dead || !vx) continue;
      const edge = carGroundSpan(car)[vx > 0 ? 0 : 1];
      const dt = (edge - x) / vx;
      if (dt <= 0 || dt >= left) continue;
      const h = pivY(car) - (y + dt * (vy + gravity * dt / 2));
      if (h >= -C && h <= car.frame.height + C) left = dt;
    }
    if (age <= 0 || left <= 0) return;
    const duration = age + left, u = age / duration;
    // 长弧最多错开三分之一格。只检查弹心前方这几像素，遇到实体立即收回，
    // 绝不把视觉弹心投到墙内。此检查独立于射界画线和实弹积分。
    const maxDt = 16 / (speed + Math.sqrt(speed * speed + 16 * gravity));
    let dt = clamp((SA.FireView.progress(u) - u) * duration, -maxDt, maxDt);
    const X = x + vx * dt, Y = y + dt * (vy + gravity * dt / 2);
    if (dt > 0 && api.flightContact(sh, x, y, X, Y, sh.targets || [])) dt = 0;
    if (dt) { p.x = X; p.y = Y; }
    p.vy = vy + gravity * dt;
    p.u = u; p.duration = duration;
    p.distance = left * Math.max(Math.abs(vx), Math.abs(vy) * 0.5);
  }

  // 全系炮弹阶梯重做：按武器口径与弹种区分弹体轮廓、金属光泽、灼热尾焰与烟迹。
  function drawStylizedShot(sh) {
    if (sh.hot) return SA.TerrainStationArt.redIron(g, sh);
    if (sh.powder) return SA.TerrainStationArt.powderRound(g, sh);
    const id = sh.weaponCell?.id || '';
    const trail = shotTrails.get(sh) || [];
    const end = trail[trail.length - 1];
    const p = end?.duration && effectsOn() ? end : sh;
    if (p !== sh) SA.FireView.streak(g, p, sh.vx, sh.g, p.u, p.duration, p.distance);
    const ang = Math.atan2(p.vy, sh.vx);
    const x = Math.round(p.x), y = Math.round(p.y);
    const dist = Math.hypot(p.x - (sh.originX ?? p.x), p.y - (sh.originY ?? p.y));

    // 7) 巨炮：正式战斗统一发射序战女王号同款巨型黄铜尖弹（giantRound）+ 滚滚粗烟与灼热尾焰
    if (id === 'cannon_giant') {
      for (let i = 0; i < trail.length - 1; i++) {
        const u = i / Math.max(1, trail.length - 1);
        const r = 3 + u * 6;
        g.save();
        g.globalAlpha = 0.28 + u * 0.48;
        g.fillStyle = u > 0.72 ? P.fire[2] : u > 0.45 ? P.steam[1] : P.dark[3];
        g.beginPath();
        g.arc(Math.round(trail[i].x), Math.round(trail[i].y), r, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      g.save();
      g.translate(x, y); g.rotate(ang);
      if (feel.gas && effectsOn()) {
        const span = Math.min(Math.max(24, dist), 74);
        g.globalAlpha = 0.85;
        g.drawImage(feel.gas.glow, -span - 10, -8, span + 16, 16);
        g.drawImage(feel.gas.tail, -span, -2, span, 4);
        hotLight(-10, 0, 26, 0.7);
      }
      g.globalAlpha = 1;
      g.rotate(Math.PI / 2);
      SA.SPR.giantRound(g);
      g.restore();
      return;
    }

    // 6) 重炮 / 蓄压破城炮：厚重锻钢破甲巨弹 + 炽白高速尾迹 + 暖光晕
    if (id === 'cannon_heavy' || id === 'siege_cannon') {
      const siege = id === 'siege_cannon';
      for (let i = 0; i < trail.length - 1; i++) {
        const u = i / Math.max(1, trail.length - 1);
        g.save();
        g.globalAlpha = 0.22 + u * 0.5;
        g.fillStyle = u > 0.65 ? (siege ? '#fff4b8' : P.fire[3]) : P.steam[1];
        const sz = 2 + Math.round(u * 4);
        g.fillRect(Math.round(trail[i].x - sz / 2), Math.round(trail[i].y - sz / 2), sz, sz);
        g.restore();
      }
      g.save(); g.translate(x, y); g.rotate(ang);
      const span = Math.min(Math.max(18, dist), siege ? 68 : 54);
      if (feel.gas?.tail && effectsOn()) {
        g.globalAlpha = 0.85;
        g.drawImage(feel.gas.glow, -span - 8, -6, span + 12, 12);
        g.drawImage(feel.gas.tail, -span, -1.5, span, 3);
      } else {
        g.fillStyle = siege ? '#fff6c7' : P.fire[3];
        g.fillRect(-span * 0.6, -1, span * 0.6, 2);
      }
      if (effectsOn()) hotLight(-8, 0, siege ? 24 : 18, 0.55);
      g.globalAlpha = 1;
      // 暗钢外轮廓 + 破甲尖头 + 黄铜弹体 + 双铜箍 + 灼热弹底
      g.fillStyle = '#1b1615';
      g.fillRect(-12, -4, 15, 9); g.fillRect(3, -3, 4, 7); g.fillRect(7, -2, 3, 5); g.fillRect(10, -1, 2, 3);
      g.fillStyle = siege ? '#b8682b' : P.brass[2];
      g.fillRect(-10, -3, 12, 7);
      g.fillStyle = P.iron[3];
      g.fillRect(2, -2, 5, 5); g.fillRect(7, -1, 3, 3);
      g.fillStyle = siege ? '#ffffff' : '#fff5bf';
      g.fillRect(-11, -2, 10, 2); g.fillRect(-13, -3, 3, 7);
      g.restore();
      return;
    }

    // 5) 抛射架（火箭）：红铜带尾翼火箭弹 + 明黄喷射焰与螺旋白烟
    if (id === 'rocket_rack') {
      for (let i = 0; i < trail.length - 1; i++) {
        const u = i / Math.max(1, trail.length - 1);
        g.save(); g.globalAlpha = 0.25 + u * 0.52;
        g.fillStyle = u > 0.72 ? P.fire[2] : P.steam[2];
        const sz = 2 + Math.round((1 - u * 0.3) * 4);
        g.fillRect(Math.round(trail[i].x - sz / 2), Math.round(trail[i].y - sz / 2), sz, sz);
        g.restore();
      }
      g.save(); g.translate(x, y); g.rotate(ang);
      // 喷射尾焰
      g.fillStyle = P.fire[1]; g.fillRect(-15, -2, 8, 5);
      g.fillStyle = P.fire[3]; g.fillRect(-12, -1, 6, 3);
      g.fillStyle = '#fffbe0'; g.fillRect(-9, -1, 3, 2);
      // 尾翼 + 暗红弹身 + 铁弹头
      g.fillStyle = P.dark[0]; g.fillRect(-8, -4, 4, 9);
      g.fillStyle = '#a83424'; g.fillRect(-6, -2, 10, 5);
      g.fillStyle = P.iron[3]; g.fillRect(4, -2, 3, 5); g.fillRect(7, -1, 2, 3);
      g.fillStyle = '#ffcfb0'; g.fillRect(-5, -1, 8, 1);
      g.restore();
      return;
    }

    // 4) 高抛火炮 / 小臼炮：粗圆黑铁铸造榴弹 + 尾部燃烧引信火星与弯曲弧烟
    if (id === 'mortar' || id === 'mortar_s') {
      const bigM = id === 'mortar';
      for (let i = 0; i < trail.length - 1; i++) {
        const u = i / Math.max(1, trail.length - 1);
        g.save(); g.globalAlpha = 0.2 + u * 0.45;
        g.fillStyle = u > 0.8 ? P.fire[3] : P.steam[1];
        const sz = bigM ? 4 : 3;
        g.fillRect(Math.round(trail[i].x - sz / 2), Math.round(trail[i].y - sz / 2), sz, sz);
        g.restore();
      }
      g.save(); g.translate(x, y); g.rotate(ang);
      const r = bigM ? 6 : 4.5;
      // 尾焰引信火花
      g.fillStyle = P.fire[2]; g.fillRect(-r - 5, -2, 5, 4);
      g.fillStyle = '#fff5b8'; g.fillRect(-r - 3, -1, 3, 2);
      // 黑铁榴弹外壳 + 黄铜箍 + 高光
      g.fillStyle = '#141418'; g.beginPath(); g.arc(0, 0, r + 1, 0, Math.PI * 2); g.fill();
      g.fillStyle = P.iron[1]; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = P.brass[2]; g.fillRect(-2, -r, 3, r * 2);
      g.fillStyle = P.iron[4]; g.fillRect(1, -r + 2, 2, 2);
      g.restore();
      return;
    }

    // 3) 蒸汽霰弹炮：炽热不规则铁砂弹丸
    if (id === 'scatter_gun') {
      g.save(); g.translate(x, y); g.rotate(ang);
      g.fillStyle = 'rgba(255, 190, 90, 0.55)'; g.fillRect(-10, -1, 9, 2);
      g.fillStyle = '#201c1a'; g.fillRect(-2, -2, 5, 5);
      g.fillStyle = '#ffbe55'; g.fillRect(-1, -1, 3, 3);
      g.fillStyle = '#fff6d0'; g.fillRect(0, -1, 2, 1);
      g.restore();
      return;
    }

    // 2) 直射火炮 / 中炮 / 侧炮 / 小炮：按口径分档的黄铜尖头炮弹 + 锐利拖尾
    if (sh.big || /^(cannon|side_cannon)/.test(id)) {
      const med = id === 'cannon' || id === 'cannon_m';
      const len = med ? 10 : 8, halfH = med ? 3 : 2;
      for (let i = 0; i < trail.length - 1; i++) {
        const u = i / Math.max(1, trail.length - 1);
        g.save(); g.globalAlpha = 0.16 + u * 0.42;
        g.fillStyle = u > 0.7 ? P.fire[3] : P.steam[0];
        const sz = med ? 3 : 2;
        g.fillRect(Math.round(trail[i].x - sz / 2), Math.round(trail[i].y - sz / 2), sz, sz);
        g.restore();
      }
      g.save(); g.translate(x, y); g.rotate(ang);
      const tailLen = Math.min(Math.max(12, dist), med ? 34 : 24);
      g.globalAlpha = 0.72;
      g.fillStyle = P.fire[2]; g.fillRect(-tailLen, -1, tailLen, 2);
      g.fillStyle = '#fff4c2'; g.fillRect(-Math.round(tailLen * 0.55), -1, Math.round(tailLen * 0.55), 1);
      g.globalAlpha = 1;
      g.fillStyle = '#211815'; g.fillRect(-len + 2, -halfH - 1, len, halfH * 2 + 2); g.fillRect(2, -halfH, 3, halfH * 2); g.fillRect(5, -1, 2, 2);
      g.fillStyle = P.brass[2]; g.fillRect(-len + 3, -halfH, len - 2, halfH * 2);
      g.fillStyle = P.iron[3]; g.fillRect(1, -halfH + 1, 4, Math.max(2, halfH * 2 - 2));
      g.fillStyle = '#fff7d4'; g.fillRect(-len + 2, -halfH, len - 3, 1);
      g.restore();
      return;
    }

    // 1) 机枪 / 机炮 / 双联机枪 / 重机枪：高速尖锐白金曳光弹头（按口径分粗细）
    const heavyMg = id === 'mg' || id === 'mg2' || id === 'mg_heavy';
    const start = trail[0] || { x: sh.x - Math.cos(ang) * 14, y: sh.y - Math.sin(ang) * 14 };
    g.save();
    g.strokeStyle = heavyMg ? '#ffad38' : '#ffd26a';
    g.lineWidth = heavyMg ? 2.4 : 1.6;
    g.globalAlpha = 0.86;
    g.beginPath();
    g.moveTo(Math.round(start.x), Math.round(start.y));
    g.lineTo(x, y);
    g.stroke();
    g.translate(x, y); g.rotate(ang);
    g.globalAlpha = 1;
    g.fillStyle = '#ffffff';
    g.fillRect(heavyMg ? -5 : -3, -1, heavyMg ? 7 : 5, heavyMg ? 2 : 2);
    g.restore();
  }

  // 弯折的火星逐渐冷却。按实际速度反推上一个曝光位置，速度降低时光丝自然缩短。
  function drawSteelParticle(p, k) {
    const age = p.max - p.life, x = Math.round(p.x), y = Math.round(p.y);
    const { smoke, fire } = feel.gas;
    if (p.type === 'plume') {
      drawPlume(p.col, age);
    } else if (p.type === 'contact') {
      hotLight(x, y, (22 + 58 * p.col) * Math.sqrt(k), k * 0.74);
      g.globalAlpha = k;
      g.drawImage(fire, x - 14 * k, y - 8 * k, 27 * k, 16 * k);
    } else if (p.type === 'grit') {
      const s = (1.3 - k) * p.col;
      g.globalAlpha = k * 0.66;
      g.drawImage(smoke, x - 63 * s, y - 36 * s, 126 * s, 44 * s);
    } else if (p.type === 'spark' || p.type === 'glance') {
      const hot = p.spin || p.type === 'glance';
      const exposure = Math.min(age + 0.009, hot ? 0.043 : 0.021) * (0.42 + 0.58 * k);
      const dx = p.vx * exposure, dy = p.vy * exposure;
      g.globalAlpha = Math.min(1, k * 3) * (hot ? 1 : 0.76);
      g.strokeStyle = k > 0.65 ? '#ffd882' : k > 0.35 ? '#ed852a' : '#b44518';
      g.lineWidth = hot ? 1.45 : 1;
      g.beginPath(); g.moveTo(x - dx, y - dy); g.lineTo(x, y); g.stroke();
      g.fillStyle = k > 0.58 ? '#fff9da' : '#ffad43';
      g.fillRect(x - 1, y - 1, hot ? 2 : 1, hot ? 2 : 1);
    } else if (p.type === 'fold') {
      // 已清空的那一格短暂留下两根弯折的梁。受力边向内推，铆接点下陷，最后缩成窄条。
      const { w, h, dir, loose } = p.col, bent = loose ? (p.down ? 1 : 0.25) : 1 - k * k;
      g.save(); g.translate(x + dir * w * 0.39 * bent, y + (loose ? 0 : 0.34 * h * bent)); g.scale(dir, 1);
      if (loose && !p.down) g.rotate(age * 3.2);
      const dx = w * (0.5 - 0.42 * bent), dy = h * (0.48 - 0.34 * bent);
      g.globalAlpha = Math.min(1, k * 3.8);
      g.beginPath();
      for (const s of [-1, 1]) {
        g.moveTo(-dx, dy * s); g.lineTo(-dx * 0.25, dy * s + h * 0.24 * bent);
        g.lineTo(dx, dy * s); g.lineTo(dx, -dy * s);
      }
      g.moveTo(-dx, -dy); g.lineTo(dx, dy); g.moveTo(-dx, dy); g.lineTo(dx, -dy);
      g.strokeStyle = '#201d1e'; g.lineWidth = 4; g.stroke();
      g.strokeStyle = '#8d7560'; g.lineWidth = 1.5; g.stroke(); g.restore();
    } else if (p.type === 'rupture') {
      // 只给规则确认为爆炸的部件更大的火团。普通断口喷出一小股热气，随后露出缺掉的零件。
      const s = p.col * (1.35 - k), heat = Math.max(0, 1 - age / (0.12 + 0.11 * p.col));
      g.globalAlpha = k * 0.85;
      g.drawImage(smoke, x - 47 * s, y - 56 * s, 94 * s, 82 * s);
      if (heat > 0) {
        hotLight(x, y, 63 * p.col, heat * (p.col > 1 ? 0.86 : 0.52));
        for (let i = -1; i <= 1; i++) {
          g.save(); g.translate(x, y); g.rotate(-1.57 + i * 0.91 + p.spin * 0.025);
          g.globalAlpha = heat;
          g.drawImage(fire, -16 * s, -26 * s, 80 * s, 52 * s);
          g.restore();
        }
      }
    } else return false;
    g.globalAlpha = 1;
    return true;
  }

  // 强光随顿帧放开而熄灭，烟比火焰慢，地面的灰尘被向前推开。
  function drawReport(shot, age) {
    const t = Math.max(0, age - shot.hold), k = Math.max(0, 1 - t / 0.078);
    const u = 1 - Math.exp(-6 * t), fade = Math.max(0, 1 - t / 0.64);
    const { fire, smoke } = feel.gas;
    g.save();
    g.translate(Math.round(shot.x), Math.round(shot.y)); g.rotate(shot.angle); g.translate(-18, -3);
    if (B.trial.heavyPunch) g.scale(1.13, 1.2);
    g.globalAlpha = 0.72 * fade;
    g.drawImage(smoke, -30 + 18 * u, -52 - 27 * u - 44 * t, 152 + u * 83, 104 + u * 54);
    g.globalAlpha = 0.47 * fade;
    g.drawImage(smoke, -36 - 15 * u, -39 - 44 * u, 85 + 27 * u, 78 + 88 * u);
    if (k > 0) {
      hotLight(34, 0, 174, k * 0.88);
      hotLight(57 + t * 360, 0, 81, k);
      g.globalAlpha = k;
      g.drawImage(fire, -30 + t * 270, -52 - t * 157, 152 + t * 380, 104 + t * 314);
      for (let i = 0; i < 16; i++) {
        const a = i * 6.8 + shot.at * 37, x = 67 + 42 * Math.cos(a) + t * 530;
        g.fillStyle = i % 3 ? '#fff3ac' : '#ffb13b';
        g.fillRect(Math.round(x), Math.round(37 * Math.sin(a) + 7 * Math.cos(i)), 2 + i % 7, 2);
      }
    }
    g.restore();
    if (shot.y > groundAt(shot.x) - 120) {
      g.save(); g.globalAlpha = fade * 0.53;
      g.drawImage(smoke, shot.x - 64 + 80 * u, groundAt(shot.x) - 19 - u * 37, 126 + 125 * u, 29 + u * 44);
      g.restore();
    }
  }

  // 重炮弹只沿正在飞行的真实弹丸取朝向和位置，近处留一截过曝尾迹，远处收细为暗色弹体。
  function drawHeavyShot(sh, age) {
    const span = Math.min(Math.hypot(sh.x - sh.originX, sh.y - sh.originY), 36 + 42 * Math.max(0, 1 - age / 0.21));
    g.save(); g.translate(Math.round(sh.x), Math.round(sh.y)); g.rotate(Math.atan2(sh.vy, sh.vx));
    g.drawImage(feel.gas.tail, -span, -1, span, 3);
    hotLight(-9, 0, 18, 0.45);
    g.fillStyle = P.iron[0]; g.fillRect(-10, -3, 12, 7); g.fillRect(2, -2, 3, 5);
    g.fillStyle = P.brass[2]; g.fillRect(-10, -2, 11, 5);
    g.fillStyle = P.white; g.fillRect(-12, -2, 12, 2); g.fillRect(-12, -3, 3, 7);
    g.restore();
  }

  // 从真实撞点沿已结算的模块逐段推进。热点偏向入射的那一侧，
  // 大件不会突然跳到几格外的中心，没被打穿的末件也不会冒出另一侧的火光。
  function drawBreach(path, t) {
    const { layers, index, entry } = path, layer = layers[index];
    if (!entry || layer.hit.armor === 'bounce') return;
    const h = layer.hit, [cx, cy] = modCenter(B.e, h.layer, h.r, h.c);
    const dx = cx - h.x, dy = cy - h.y;
    let x = entry.x + dx, y = entry.y + dy;
    g.save();
    SA.SPR.useCtx(g);
    for (let i = 0; i <= index; i++) {
      const part = layers[i], d = part.hit, size = SA.fp(d.id);
      const ty = d.y + dy + clamp(y - d.y - dy, 5 - size.h * HALF, size.h * HALF - 5);
      const tx = d.x + dx - (size.w - 1) * HALF;
      const start = i ? layers[i - 1].split : path.start;
      let u = clamp((t - start) / (part.at + 0.035 - start), 0, 1);
      if (B.trial.heavyFlow) {
        // 连续穿行，不在每件迎弹面重新减速。上一件裂开的瞬间就是下一段的起点。
        u = clamp((t - start) / (part.split - start), 0, 1);
      } else if (B.trial.heavyPunch) {
        // v4 的热点在每件迎弹面停住，松开后再穿入。
        const run = i ? clamp((t - start) / (part.at - start), 0, 1) : 1;
        const bite = clamp(1 - 10 / Math.max(1, tx - x), 0, 1);
        const press = clamp((t - part.split + 0.032) / 0.032, 0, 1);
        u = bite * run * run + (1 - bite) * press * press;
      }
      const x1 = x + (tx - x) * u, y1 = y + (ty - y) * u;
      const hot = clamp(1 - (t - part.at) / 0.29, 0, 1);
      g.globalAlpha = hot;
      SA.SPR.line(Math.round(x), Math.round(y), Math.round(x1), Math.round(y1), 5, '#e15d19');
      SA.SPR.line(Math.round(x), Math.round(y), Math.round(x1), Math.round(y1), 2, '#fff5a6');
      x = x1; y = y1;
    }
    const struck = t >= layer.at, energy = struck ? 1 : 0.52;
    hotLight(x, y, (index ? 38 : 57) * energy, energy);
    g.translate(Math.round(x), Math.round(y));
    // 只有彻底破坏的模块才从破口向边缘裂开，完好的末件仅受热闪亮。
    if (struck && h.broken) {
      const k = Math.min(1, 0.36 + (t - layer.at) * 16);
      for (let i = 0; i < 5; i++) {
        const a = i * 1.26 + h.c, side = i % 2 ? 1 : -1;
        const ex = Math.round(k * 13 * Math.cos(a)), ey = Math.round(k * 15 * Math.sin(a));
        SA.SPR.line(0, 0, Math.round(ex / 2) + side * 2, Math.round(ey / 2), 2, '#fff8c1');
        SA.SPR.line(Math.round(ex / 2) + side * 2, Math.round(ey / 2), ex, ey, 1, '#ffbe54');
      }
    }
    g.fillStyle = '#ffffe0'; g.fillRect(-4, -2, 9, 5);
    g.restore();
  }

  // 只有规则确认的重炮终结才有加演。拍照、礼炮独立抽取，只用表现随机数，不改变下一次装填或奖金。
  function celebrate() {
    const shots = Math.random() < 0.52 ? [vr(0.86, 1.38)] : [];
    if (shots.length && Math.random() < 0.55) shots.push(vr(2.47, 3.02));
    feel.show = { photos: Math.random() < 0.82, shots, sparks: [] };
  }

  // 礼炮在车后看台上方绽开，爆点决定左右声像。小火星先飞散再下坠，不盖住车辆和伤害数字。
  function showStep(dt) {
    const show = feel.show, age = B.watchDuration - B.ending;
    if (age >= show.shots[0]) {
      show.shots.shift();
      const cam = B.cam, x = cam.x + cam.w * (show.shots.length ? 0.19 : 0.8), y = cam.y + cam.h * vr(0.23, 0.37);
      BA?.event('salute', { x });
      if (effectsOn()) for (let i = 0; i < 38; i++) {
        const a = vr(0, Math.PI * 2), speed = vr(36, 122);
        show.sparks.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 19, life: vr(0.48, 1.24) });
      }
    }
    for (const s of show.sparks) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += dt * 120; s.life -= dt;
    }
    if (show.sparks.length) show.sparks = show.sparks.filter(s => s.life > 0);
  }

  function drawSalute(ox, oy) {
    g.save();
    for (const s of feel.show.sparks) {
      g.globalAlpha = Math.min(1, s.life * 3);
      g.strokeStyle = s.life > 0.55 ? '#fff8cd' : '#ffb34e';
      g.beginPath(); g.moveTo(s.x - ox, s.y - oy); g.lineTo(s.x - ox - s.vx * 0.056, s.y - oy - s.vy * 0.056); g.stroke();
    }
    g.restore();
  }

  function drawWorld(t, cam, Z, aimT, sur) {
    g = wc.getContext('2d');
    // 多车画面每帧复用车辆列表，避免展开、过滤和排序产生短生命周期数组。
    const cars = _carsBuf;
    cars.length = 0;
    if (B.allies) { for (let i = 0; i < B.allies.length; i++) if (B.allies[i]) cars.push(B.allies[i]); }
    else if (B.p) cars.push(B.p);
    if (B.enemies) { for (let i = 0; i < B.enemies.length; i++) if (B.enemies[i]) cars.push(B.enemies[i]); }
    else if (B.e) cars.push(B.e);
    // 世界画布只装镜头看得到的那一块：先平移到镜头左上角，背景之后在屏幕空间里画
    const ox = Math.floor(cam.x), oy = Math.floor(cam.y);
    // 连续绕场后的超远景缩绘进同一张缓存，保持世界坐标和准星不变，也不随距离扩建画布。
    const vw = Math.ceil(cam.w) + 2, vh = Math.ceil(cam.h) + 2;
    const fit = Math.min(1, wc.width / vw, wc.height / vh);
    g.setTransform(fit, 0, 0, fit, 0, 0);
    g.imageSmoothingEnabled = false;   // 车身倾斜旋转时用最近邻采样，保持像素块
    // 用衰减的定向回弹替代每帧独立乱跳。准星和仪表保持稳定，放大镜头下限制屏幕位移。
    const intensity = feel.mods ? feel.mods.shake : Math.min(13.5, B.shake);
    const shake = effectsOn() && !feel.jolt?.ramp ? intensity / Math.max(1, cam.z) : 0;
    const kick = feel && effectsOn() ? feel.kick * Math.cos(32 * Math.max(0, feel.age)) * feel.dir : 0;
    const shx = Math.round(kick + 0.44 * shake * Math.sin(t * 70));
    const shy = Math.round(0.48 * shake * Math.sin(t * 56 + 0.6) - 0.35 * Math.abs(kick));
    drawBackdrop(cam.w, cam.h, cam.y, shx, shy);
    g.clearRect(0, 0, vw, vh);
    if (feel.show?.sparks.length && effectsOn()) drawSalute(ox, oy);
    g.save();
    g.translate(-ox, -oy);
    drawFloor();
    g.save();
    g.translate(shx, shy);
    drawTerrain(shx, shy);
    // 此处只有地面与场景实物。车、兵、准星和炮弹在后续图层，不能给整屏套滤色。
    if (feel.study?.active) feel.study.foreground(g, cam, groundAt);
    const lane = B.convoy && SA.GauntletView.lanePose(B);
    if (B.mobSystem) SA.GauntletView.back(g, B, t, groundAt, effectsOn() && !feel.reduced, lane, feel.study);
    if (effectsOn()) feel.depth.draw(g, 'far');
    g.restore();
    g.restore();
    // 第 1 层：赛道和地形仍与车辆共用世界像素。
    present(vw, vh, ox, oy, fit);
    // 氛围（js/scenes.js，设备分辨率、平滑）：车后面一层雾、灯光、车底软影；车前面一层薄雾、调色、超近景虚化剪影、暗角
    const fxc = { W: cv.width, H: cv.height, Z: cam.z * DPX, dpx: DPX, zoom: cam.z, camx: cam.x, camy: cam.y, ox, oy, vw, vh, t: sceneT(), opts: B.opts, face: cam.turn || cam.side, aim: B.aim,
      landscape: feel.landscape, quality: feel.quality, shx, shy,
      // 新版把镁光灯留给高光获胜时的连拍；原场次仍按场景自带的概率闪光。
      photos: B.intro?.shook.queen && !B.intro.shook.host && effectsOn() ? 7 :
        B.trial?.arenaShow ? (feel.show?.photos && effectsOn() ? 4 + 6 * Math.max(0, B.ending - 3.5) : 0) : null,
      cars: (() => {
        const sceneCars = _sceneCarsBuf;
        let sceneCount = 0;
        for (const s of cars) {
          const b = sideBox(s, _sceneSideBoxBuf), ix = introDx(s);
          if (!isFinite(b.x0)) continue;
          const box = sceneCars[sceneCount] || (sceneCars[sceneCount] = {});
          box.side = s.side || (s === B.p ? 'p' : 'e');
          box.target = !s.dead && box.side === 'e';
          // 竖屏特写从这一份车框裁图并反解触点，复用对象时必须同步两个方向的中心。
          box.x0 = b.x0 + ix; box.x1 = b.x1 + ix; box.cx = b.cx + ix;
          box.y0 = b.y0; box.y1 = b.y1; box.cy = b.cy; box.ground = surfaceAt(!!s.routeLayer, b.cx + ix);
          if (lane?.amount && s === B.wingman) {
            // 车底阴影、灯光与竖屏特写共享车身投影的枢轴，以免换位后脚下多出一台车的影子。
            const pivotX = s.pivX;
            const pivotY = pivY(s);
            const offsetX = pivotX * (1 - lane.scale);
            const offsetY = pivotY * (1 - lane.scale) - lane.rise;
            box.x0 = box.x0 * lane.scale + offsetX;
            box.x1 = box.x1 * lane.scale + offsetX;
            box.cx = box.cx * lane.scale + offsetX;
            box.y0 = box.y0 * lane.scale + offsetY;
            box.y1 = box.y1 * lane.scale + offsetY;
            box.cy = box.cy * lane.scale + offsetY;
            box.ground = box.ground * lane.scale + offsetY;
          }
          sceneCount++;
        }
        sceneCars.length = sceneCount;
        return sceneCars;
      })() };
    SA.Scenes.fxBack(BD, dg, fxc);

    // 第 2 层：车。车会跟着坡度连续倾斜，在世界像素里最近邻旋转会让像素行断成台阶、每帧还跳来跳去（撕裂 / 闪烁），
    // 所以车直接画在设备分辨率上：车身画布先整数倍最近邻放大，再带着旋转双线性画上去 —— 像素块大小一致，斜边平滑不抖
    const opts = (car, key, extra) => {
      const entry = B.intro?.dx && {
        offset: introDx(car),
        speed: B.intro.spd?.[car.side] || 0
      };
      const active = !B.ending && effectsOn();
      // 试装车和工作台模型共用轮缘与台阶的接触位置。只替换画笔的悬挂副本，不写回战斗抓地量。
      const drive = SA.Dyn.drivePose(car, entry);
      if (B.trial?.scenery?.rollers && car.support && car.chassisId === 'track' && !car.tip && !car.dead) {
        drive.gnd = B.trial.scenery.rollers(car, B.ter, pivY(car), tiltOf(car), SA).gnd;
      }
      return {
        key, t, plates: feel.landscape?.plates,
        ...drive,
        crewOffset: car.crewOffset || 0,
        brisk: active && car.teaUntil > B.t,
        loadingCrew: active ? car.loadingCrew : 0,
        repair: car.repair, relinked: car.relinked,
        scoop: car.scoop,
        occ: B.trial?.originalView ? null : car.occ,
        heat: car.heat / car.heatMax,
        water: car.water / Math.max(1, car.waterMax),
        store: car.storeMax > 0 ? car.store / car.storeMax : 0,
        elev: car.elev,
        punch: car.punch,
        tetherCell: harpoonOut(car),
        ...extra
      };
    };
    const held = feel.breach?.layers[feel.breach.index];
    let enemyCanvas = null;
    dg.setTransform(Z, 0, 0, Z, (shx - cam.x) * Z, (shy - cam.y) * Z);
    g = dg;
    // 并行时先画让行的远侧僚机，主车保持前景。车顶标记与整车共用同一投影。
    const drawCars = _drawCarsBuf;
    let drawCount = 0;
    for (let index = 0; index < cars.length; index++) {
      const s = cars[index];
      if (B.giantFinisher && s === B.e) continue;
      const side = s.side || (s === B.p ? 'p' : 'e');
      let depth = 0;
      if (side === 'e') depth = -4 - index * 3;
      else if (s !== B.p) depth = 6 + index * 3;
      if (lane?.amount && s === B.wingman) depth = -24;
      const heldCar = s === B.e ? held : null;
      const motion = motionOf(s);
      const cvs = SA.SPR.renderVehicle(heldCar ? heldCar.v : s.v, opts(s, `${side}${index}`, {
        // 五车混战拉远后复用双像素悬挂帧，避免坡面履带挤掉整队的炮组缓存。
        bucket: s.frame?.bucket, distant: cam.z <= 0.5 || (B.gauntlet && cars.length >= 5 && cam.z < 1),
        motion,
        hideCrew: side === 'e' && opponentLeaving(sur),
        dimSide: !!(B.trial?.arenaShow && aimT && s.occS[aimT.hitR]?.[aimT.hitC]),
        sponsorLevel: side === 'p' && !B.opening && !B.trial ? (SA.UI?.sponsorPaintLevel?.() || 0) : 0,
        ...(heldCar ? { occ: heldCar.occ } : null),
        ...(sur && ((side === 'p' && s === B.p) || (side === 'e' && s === B.e)) ? { crewExpr: sur.crewExpression } : null),
      }));
      if (s === B.e) enemyCanvas = cvs;
      const item = drawCars[drawCount] || (drawCars[drawCount] = {});
      item.s = s; item.cvs = cvs; item.motion = motion; item.depth = depth; item.hl = s === aimT?.car && !heldCar ? aimT : null;
      drawCount++;
    }
    drawCars.length = drawCount;
    drawCars.sort((a, b) => a.depth - b.depth);
    bossShieldHover = null;
    for (const car of drawCars) {
      // 只有真实冰洞承重才会浸水。以当前水线裁去水下部分，脱离窄洞时立即恢复完整车体。
      const sink = car.s.immersion;
      if (sink) {
        g.save(); g.beginPath();
        const bottom = SA.TerrainDamageArt.waterline(B.ter, car.s.pivX);
        g.rect(B.cam.x - W, B.cam.y - H, B.cam.w + 2 * W, bottom - B.cam.y + H);
        g.clip();
      }
      const passing = lane?.amount && car.s === B.wingman;
      if (passing) {
        const x = car.s.pivX;
        const y = pivY(car.s);
        g.save();
        g.translate(x, y - lane.rise);
        g.scale(lane.scale, lane.scale);
        g.translate(-x, -y);
      }
      drawVehicle(car.s, car.cvs, car.hl, Z, car.depth, car.motion);
      if (car.s.repair?.cab && !car.s.dead) drawRepair(car.s);
      if (passing) g.restore();
      if (sink) g.restore();
    }
    if (feel.road && effectsOn()) feel.road.rims(g, cars);
    // 废墟与幸存者在真实地面，置于尚未散去的钢片、烟尘后方。
    if (B.opening?.impact) {
      const { wreckX, impact } = B.opening;
      SA.SPR.openingSurvivor(g, wreckX, groundAt(wreckX), B.t - impact, wreckX - 478, B.opening.outroDuration || 0);
    } else if (B.giantFinisher) {
      const { wreckX, impact, delay } = B.giantFinisher;
      SA.SPR.openingSurvivor(g, wreckX, groundAt(wreckX), B.t - impact, wreckX + 478, delay || 0,
        { mirror: true, pilot: SA.Coal.pilotOf(B.e.v) });
    }

    // 第 3 层：炮弹、粒子、伤害数字（世界像素，透明底）
    g = wc.getContext('2d');
    g.setTransform(fit, 0, 0, fit, 0, 0);
    g.clearRect(0, 0, vw, vh);
    g.save();
    g.translate(shx - ox, shy - oy);
    if (B.mobSystem) SA.GauntletView.front(g, B, t, effectsOn() && !feel.reduced);
    for (const p of feel?.wrecks || []) {
      const gy = wreckGround(p);
      const alpha = p.persist ? (p.squash > 0.4 ? 0.88 : 0.96) : Math.min(p.down ? 0.8 : 1, p.life * 1.7);
      // 压爆水箱留下的地面湿润水渍（随时间慢慢蒸发）
      if (p.puddle > 0 && p.down) {
        g.save();
        g.globalAlpha = Math.min(0.45, p.puddle / 7.5 * 0.45);
        g.fillStyle = '#4aa8dc';
        g.beginPath(); g.ellipse(Math.round(p.x), Math.round(gy - 1), Math.round(p.w * 0.72), 4, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#b9eeff';
        g.beginPath(); g.ellipse(Math.round(p.x - 4), Math.round(gy - 2), Math.round(p.w * 0.34), 1.6, 0, 0, Math.PI * 2); g.fill();
        g.restore();
      }
      // 落地残骸接触地面的薄暗影 / 压扁车辙印
      if (p.down) {
        g.save();
        g.globalAlpha = alpha * (p.squash > 0.2 ? 0.52 : 0.34);
        g.fillStyle = '#151210';
        g.beginPath(); g.ellipse(Math.round(p.x), Math.round(gy), Math.round(p.w * (0.52 + (p.squash || 0) * 0.18)), p.squash > 0.2 ? 3.5 : 2.5, 0, 0, Math.PI * 2); g.fill();
        g.restore();
      }
      g.save();
      g.translate(Math.round(p.x), Math.round(p.y));
      // 碾压形变：沿世界垂直方向压扁、横向略微延展，真实还原被履带压扁的铁疙瘩
      const sx = 1 + (p.squash || 0) * 0.18;
      const sy = 1 - (p.squash || 0) * 0.62;
      if (p.squash > 0.01) g.scale(sx, sy);
      g.rotate(p.angle);
      if (!p.p) g.scale(-1, 1);
      g.globalAlpha = alpha;
      const shade = p.charred ? 2 : p.squash > 0.4 ? 1 : 0;
      const spr = wreckSprite(p.id, p.mt, p.w, p.h, shade);
      g.drawImage(spr.cv, -spr.ax, -spr.ay);
      g.restore();
    }

    if (B.ter?.works) SA.TerrainMachinery.paint(g, B.ter, B.cam, B.t, true, effectsOn());
    if (B.ter?.damage) SA.TerrainDamageArt?.jets(g, B.ter, effectsOn() ? B.t : 0, true);
    if (feel.ripples?.length && effectsOn()) SA.TerrainFinish.ripples(g, feel.ripples, B.t + feel.tail);
    if (B.ter?.solids) for (const cover of B.ter.solids) SA.TerrainArt.solid(g, B.ter, cover, fxc.cars);
    // 鱼叉：飞行中的抓钩拖着铁链、连上后的粗铁链（两端用战斗给的实时世界坐标）、收链 / 断链
    harpoons(t);
    jetPixels = fit === 1;
    flameJets.length = 0;
    steamJets(t);
    // 只给真正受到照射的外露件留出透雾光斑。岩壁截光时仍画反光，不揭开其后方的车身。
    const light = B.ter?.works?.stations?.lamp?.light;
    if (light?.box) {
      const p = light.box;
      g.save(); g.beginPath();
      g.rect(B.cam.x - W, B.cam.y - H, B.cam.w + 2 * W, B.cam.h + 2 * H);
      g.moveTo(p.x1, (p.y0 + p.y1) / 2);
      g.ellipse((p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2, (p.x1 - p.x0) / 2, (p.y1 - p.y0) / 2, 0, 0, Math.PI * 2);
      g.clip('evenodd');
    }
    // 实战蒸汽管路随车体着色，共用车身姿态和侧道投影。
    if (feel.steam) feel.steam.draw(g, B, {
      full: effectsOn() && !feel.reduced,
      tier: perfTier(),
      lane, clipSpray, groundAt, introDx, tiltOf, pivY, toWorld, VW,
    });
    else drawHeatMists(t);
    equipmentWorld(t);
    if (light?.box) g.restore();
    // 喷口和在飞的火芯压在热雾前面。保留雾层的密度、受光遮挡和蒸汽原有顺序。
    for (const j of flameJets) {
      if (B.ter?.points) clipSpray(j.ox, j.oy, j.far + 80);
      SA.FireView.jet(g, j, j.near, j.far, t);
      if (B.ter?.points) g.restore();
    }
    if (light) SA.TerrainStationArt.beamLight(g, light);
    const report = feel.report, steel = B.trial?.steelImpact && effectsOn();
    for (const sh of B.shots) {
      if (sh.weapon && (sh.weapon.proj === 'steam' || sh.weapon.proj === 'flame' || sh.weapon.proj === 'water')) continue;   // 连续流体由实际喷流路径绘制。
      if (sh.pending) continue;                               // 延迟排炮尚未离开炮管。
      if (feel.mods?.projectile(g, sh, t)) continue;
      if (isHarpoon(sh)) continue;                             // 鱼叉弹由 harpoons 画成抓钩 + 铁链
      if (steel) {
        if (!report || sh.from !== B.p || sh.weaponCell.id !== 'cannon_heavy' || t - report.at >= report.hold) {
          drawStylizedShot(sh);
        }
        continue;
      }
      if (report && sh.from === B.p && sh.weaponCell.id === 'cannon_heavy' && effectsOn()) {
        if (t - report.at >= report.hold) drawHeavyShot(sh, t - report.at);
        continue;
      }
      if (!B.trial?.originalView) {
        drawStylizedShot(sh);
        continue;
      }
      const trail = shotTrails.get(sh) || [];
      if (sh.big) {
        for (let i = 0; i < trail.length - 1; i++) {
          g.fillStyle = i < trail.length - 3 ? P.steam[0] : P.steam[1];
          g.fillRect(Math.round(trail[i].x) - 2, Math.round(trail[i].y) - 2, 3, 3);
        }
        g.fillStyle = P.brass[0]; g.fillRect(Math.round(sh.x) - 4, Math.round(sh.y) - 4, 9, 9);
        g.fillStyle = P.brass[2]; g.fillRect(Math.round(sh.x) - 3, Math.round(sh.y) - 3, 7, 7);
        g.fillStyle = P.brass[3]; g.fillRect(Math.round(sh.x) - 3, Math.round(sh.y) - 3, 3, 2);
      } else {
        const start = trail[0] || sh;
        SA.SPR.useCtx(g);
        SA.SPR.line(Math.round(start.x), Math.round(start.y), Math.round(sh.x), Math.round(sh.y), 3, P.fire[3]);
      }
    }
    feel.mods?.explosions(g, t, B, modCenter);
    drawParts(cam, steel);
    if (report && effectsOn() && t - report.at < 0.7) {
      if (steel) drawPlume(report, Math.max(0, t - report.at - report.hold));
      else drawReport(report, t - report.at);
    }
    if (effectsOn()) feel.depth.draw(g, 'near');
    if (feel.breach && effectsOn()) drawBreach(feel.breach, impactTime(t));
    for (const tx of B.texts) if (PIXEL_TEXT.test(tx.str)) SA.SPR.text(g, tx.str, tx.x, Math.round(tx.y), tx.col);
    g.restore();
    drawNear(vw, vh, oy);   // 近景压在车和炮弹前面
    present(vw, vh, ox, oy, fit);
    if (feel?.flash > 0.005 && effectsOn()) {
      dg.save();
      dg.setTransform(1, 0, 0, 1, 0, 0);
      dg.globalAlpha = Math.min(0.24, feel.flash);
      dg.fillStyle = feel.flashCol || '#fff2cc';
      dg.fillRect(0, 0, cv.width, cv.height);
      dg.restore();
    }
    SA.Scenes.fxFront(BD, dg, fxc);   // HUD（准星、伤害数字、标签）画在它上面，不被调色和遮挡影响
    if (B.gauntlet) SA.GauntletView.warning(dg, B, effectsOn() && !feel.reduced);
    if (hud.scope) {
      const available = !B.intro && !B.opening?.pinned && (!sur || B.trial?.arenaShow);
      drawScope(available && scopeTarget(fxc.cars));
    }
    return enemyCanvas;
  }

  // 只在火芯尚亮时跟随同一门炮。烟与余烬始终留在发射点，转身、拆件后不吸附到别的炮口。
  function drawBrake(p) {
    const { s, w, a, id } = p.col, t = p.max - p.life;
    let x = p.x, y = p.y, axis = -a;
    if (t < 0.18 && w && !s.turn && !s.dead && alive(w.cell)) {
      const dir = s.facing * SA.V.facingOf(w.cell), tilt = tiltOf(s);
      const angle = barrel(s, w) * Math.PI / 180;
      axis = tilt + Math.atan2(-Math.sin(angle), dir * Math.cos(angle));
      const recoil = s.anim.recoilOf(w.key), profile = STROKE[id];
      const back = SA.SPR.barrelBack(w.cell, recoil, { k: Math.round(profile.travel * recoil ** profile.curve) });
      const rail = id === 'siege_cannon' ? tilt + (dir < 0 ? Math.PI : 0) : axis;
      [x, y] = muzzle(s, w);
      x -= back * Math.cos(rail); y -= back * Math.sin(rail);
    }
    if (B.ter?.points) clipSpray(p.x, p.y, 185);
    SA.FireView.exhaust(g, p.col, t, x, y, axis);
    if (B.ter?.points) g.restore();
  }

  // 画面与独立比稿页共用粒子颜色、透明度及接地姿态。
  function drawParts(cam, steel) {
    for (const p of B.parts) {
      // 离屏粒子继续衰减和落地，只略过不会入画的绘制指令。
      if (p.x < cam.x - 192 || p.x > cam.x + cam.w + 192 || p.y < cam.y - 192 || p.y > cam.y + cam.h + 192) continue;
      const k = p.life / p.max;
      if (steel && drawSteelParticle(p, k)) continue;
      if (!steel && p.type === 'plume') {
        if (effectsOn() && feel.gas) drawPlume(p.col, p.max - p.life);
        continue;
      }
      // 中途关闭特效时，正在消散的试驾专用烟火不应落入通用方块绘制。
      if (!steel && (p.type === 'contact' || p.type === 'grit' || p.type === 'rupture' || p.type === 'fold')) continue;
      if (p.type === 'brake') {
        if (effectsOn()) drawBrake(p);
        continue;
      }
      if (p.type === 'muzzle') {
        // 火芯贴住后缩的炮口。两侧先散，中心沿发射方向收成尖锋，外缘用错开的像素阶梯。
        const n = Math.round(p.col.length * Math.sqrt(k)), r = Math.max(2, Math.round(n * 0.25));
        g.save(); g.translate(Math.round(p.x), Math.round(p.y)); g.rotate(p.col.angle);
        g.globalAlpha = Math.min(1, k * 2);
        for (let i = -r; i <= r; i += 2) {
          const q = Math.abs(i) / r, len = Math.round(n * (1 - q * 0.8) * (i & 2 ? 0.75 : 1));
          const x = Math.round(n * (q * 0.4 - 0.26));
          g.fillStyle = P.fire[1]; g.fillRect(x, i, len, 2);
          g.fillStyle = P.fire[2]; g.fillRect(x, i, Math.round(len * 0.77), 2);
          if (q < 0.58) { g.fillStyle = P.white; g.fillRect(x, i, Math.round(len * (0.65 - q * 0.6)), 2); }
        }
        g.fillStyle = P.fire[3]; g.fillRect(0, -r - 3, 3, 2 * r + 7);
        g.fillRect(2, -1, n, 3);
        g.restore();
        continue;
      }
      if (p.type === 'seam') {
        g.save();
        hotLight(p.x, p.y, 52 * k, k * 0.94);
        g.fillStyle = '#fff6c1'; g.fillRect(Math.round(p.x - 12 * k), Math.round(p.y - 1), Math.round(28 * k), 3);
        g.restore();
        continue;
      }
      if (p.type === 'pierce') {
        // 沿两个模块中心掠过，短暂白芯收成铜色余烬，不画超出最后命中的假弹道。
        SA.SPR.useCtx(g);
        const a = Math.round(p.x), b = Math.round(p.y);
        SA.SPR.line(Math.round(p.col.x), Math.round(p.col.y), a, b, 1 + Math.round(k * 3), k > 0.5 ? P.white : P.fire[2]);
        const r = Math.round(k * 9);
        g.fillStyle = P.brass[3]; g.fillRect(a - 1, b - r, 3, 2 * r + 1);
        continue;
      }
      if (p.type === 'flame_contact') {
        if (!effectsOn()) continue;
        if (B.ter?.points) clipSpray(p.x, p.y, 178);
        SA.FireView.coat(g, p.x, p.y, p.col.dir, B.t + feel.tail - p.col.start, p.life);
        if (B.ter?.points) g.restore();
        continue;
      }
      if (p.type === 'blast_core') {
        if (effectsOn()) SA.FireView.blast(g, p.x, p.y, p.col.r, 1 - k, p.col.spider);
        continue;
      }
      if (p.type === 'blast_ring') {
        const age = 1 - k, rad = Math.max(2, p.col.r * (1 - (1 - age) ** 2.4));
        g.save();
        g.globalAlpha = Math.min(1, k * 1.65) * (p.col.white ? 0.9 : 0.78);
        g.strokeStyle = p.col.white ? '#fff8d6' : (p.col.hot && k > 0.45 ? P.fire[3] : P.brass[3]);
        g.lineWidth = Math.max(1, p.col.width * k);
        g.beginPath(); g.arc(Math.round(p.x), Math.round(p.y), rad, 0, Math.PI * 2); g.stroke();
        g.restore();
        continue;
      }
      if (p.type === 'ember') {
        const x = Math.round(p.x), y = Math.round(p.y);
        const dtTail = 0.036 * (0.45 + 0.55 * k);
        g.save();
        g.globalAlpha = Math.min(1, k * 2.4);
        g.strokeStyle = k > 0.6 ? '#fff3b8' : k > 0.28 ? '#ff9d2e' : '#b83c14';
        g.lineWidth = k > 0.5 ? 2 : 1.3;
        g.beginPath(); g.moveTo(x - p.vx * dtTail, y - p.vy * dtTail); g.lineTo(x, y); g.stroke();
        g.fillStyle = k > 0.5 ? '#ffffff' : p.col;
        g.fillRect(x - 1, y - 1, 2, 2);
        g.restore();
        continue;
      }
      if (p.type === 'smoke_billow') {
        const age = 1 - k, r = p.col.r * (0.65 + 1.15 * age), x = Math.round(p.x), y = Math.round(p.y);
        g.save();
        g.globalAlpha = Math.min(0.78, k * 1.25) * (p.col.dark ? 0.8 : 0.62);
        // 先让爆心亮锋完整露出，再由像素烟团接住暗下来的火瓣。
        if (p.col.blast) {
          g.globalAlpha *= clamp((age - 0.18) * 4, 0, 1);
          SA.FireView.smoke(g, x, y, r, age);
          g.restore();
          continue;
        }
        if (feel.gas?.smoke) {
          g.drawImage(feel.gas.smoke, x - r * 1.25, y - r, r * 2.5, r * 2);
        } else {
          g.fillStyle = p.col.dark ? P.dark[2] : P.iron[1];
          g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        }
        g.restore();
        continue;
      }
      if (p.type === 'wave') {
        g.save(); g.globalAlpha = 0.7 * k; g.strokeStyle = P.brass[3]; g.lineWidth = 1 + 2 * k;
        g.beginPath(); g.arc(p.x, p.y, p.col * (1 - k * k), 0, Math.PI * 2); g.stroke(); g.restore();
        continue;
      }
      // 跳弹曳光：沿速度方向的一道短线，头白尾黄
      if (p.type === 'glance') {
        SA.SPR.useCtx(g);
        SA.SPR.line(Math.round(p.x - p.vx * 0.035), Math.round(p.y - p.vy * 0.035), Math.round(p.x), Math.round(p.y), 2, k > 0.5 ? P.white : P.brass[3]);
        continue;
      }
      // 星芒：十字先张开再收回
      if (p.type === 'ping') {
        const L = Math.round(3 + 9 * Math.sin(Math.PI * (1 - k))), x = Math.round(p.x), y = Math.round(p.y);
        g.fillStyle = P.white; g.fillRect(x - L, y - 1, L * 2 + 1, 3); g.fillRect(x - 1, y - L, 3, L * 2 + 1);
        g.fillStyle = P.glass[3]; g.fillRect(x - 2, y - 2, 5, 5);
        continue;
      }
      // 黄铜弹壳：机枪/轻炮/霰弹开火向后上方抛出的旋转亮铜壳，触地轻弹后淡出
      if (p.type === 'casing') {
        const down = p.down || p.y >= groundAt(p.x) - 1;
        const a = down ? 0 : (p.max - p.life) * p.spin;
        g.save();
        g.translate(Math.round(p.x), Math.round(p.y));
        g.rotate(a);
        g.globalAlpha = Math.min(1, k * 3);
        g.fillStyle = '#1b140d';
        g.fillRect(-p.col.w / 2 - 0.5, -p.col.h / 2 - 0.5, p.col.w + 1, p.col.h + 1);
        g.fillStyle = p.col.col || '#f2cf66';
        g.fillRect(-p.col.w / 2, -p.col.h / 2, p.col.w, p.col.h);
        g.fillStyle = '#fff9d6';
        g.fillRect(-p.col.w / 2, -p.col.h / 2, Math.max(1, p.col.w * 0.45), 1);
        g.restore();
        continue;
      }
      if (p.type === 'soil') {
        // 三股粉末从实弹落点沿坡向散开。中间最高，两侧高低错开，不在路上留下坑洞。
        const { slope, norm, colors } = p.col, age = 1 - k;
        g.globalAlpha = Math.min(1, 1.6 * k);
        for (let i = -1; i <= 1; i++) {
          const h = (i ? 5 + i : 10) * (1 + age), u = i * (4 + age * 8);
          // 断口的陡岸只有两像素宽，喷到平底上方后不可沿原切线继续钻入地下。
          const x = Math.round(p.x + (h * slope + u) / norm);
          const y = Math.round(Math.min(p.y + (u * slope - h) / norm, groundAt(x) - 4));
          const w = Math.round(3 + age * 3);
          g.fillStyle = colors[0]; g.fillRect(x - w, y + 1, 2 * w, 4);
          g.fillStyle = colors[1]; g.fillRect(x - w + 1, y - 1, 2 * w - 1, 4);
          g.fillStyle = k > 0.7 ? '#fff1ba' : colors[2]; g.fillRect(x - w, y - 2, w, 2);
        }
        g.globalAlpha = 1;
        continue;
      }
      if (p.type === 'rubble') {
        const { colors, w, h, wood, stone, angle } = p.col, bevel = wood ? 1 : Math.ceil(Math.min(w, h) * 0.16);
        g.save(); g.translate(Math.round(p.x), Math.round(p.y)); g.rotate(angle);
        g.translate(-Math.floor(w / 2), -Math.floor(h / 2));
        g.globalAlpha = Math.min(1, k * 3);
        if (stone) {
          // 偏心断面随石片一起翻转，避免一整块山岩碎成同样大的方砖。
          const ridge = Math.round(w * (p.spin / 32));
          g.fillStyle = colors[0]; g.beginPath(); g.moveTo(0, h * 0.44); g.lineTo(ridge, 0);
          g.lineTo(w, bevel); g.lineTo(w - 1, h * 0.68); g.lineTo(w * 0.57, h); g.lineTo(1, h - bevel); g.fill();
          g.fillStyle = colors[1]; g.beginPath(); g.moveTo(1, h * 0.44); g.lineTo(ridge, 1); g.lineTo(w - 1, bevel);
          g.lineTo(ridge + 1, h - 2); g.lineTo(2, h - bevel - 1); g.fill();
          g.fillStyle = colors[2]; g.beginPath(); g.moveTo(1, h * 0.44); g.lineTo(ridge, 1); g.lineTo(w - 1, bevel);
          g.lineTo(ridge, bevel + 1); g.fill();
        } else {
          g.fillStyle = colors[0]; g.fillRect(0, bevel, w, h - bevel); g.fillRect(bevel, 0, w - 2 * bevel, h);
          g.fillStyle = colors[1]; g.fillRect(1, bevel, w - 2, h - bevel - 1); g.fillRect(bevel, 1, w - 2 * bevel, bevel);
          g.fillStyle = colors[2]; g.fillRect(bevel, 1, w - 2 * bevel, wood ? 1 : 2);
          if (wood) g.fillRect(w - 4, h - 2, 7, 1);
        }
        g.restore();
        continue;
      }
      if (p.type === 'soilChip') {
        // 较大的碎片保留一像素受光边；回落时缩成细粒，避免和下一发的亮芯混淆。
        const x = Math.round(p.x), y = Math.round(p.y), w = Math.ceil(3 * k);
        g.fillStyle = p.col[0]; g.fillRect(x - 1, y - 1, w + 1, w + 1);
        g.fillStyle = p.col[1]; g.fillRect(x - 1, y - 1, w, w);
        g.fillStyle = p.col[2]; g.fillRect(x - 1, y - 1, w, 1);
        continue;
      }
      // 高压水花：高压水炮喷射与命中四溅的晶亮水珠
      if (p.type === 'droplet') {
        g.save();
        g.globalAlpha = Math.min(0.95, k * 1.9);
        g.fillStyle = p.col || '#8ee0ff';
        const ds = k > 0.4 ? 3 : 2;
        g.fillRect(Math.round(p.x - ds / 2), Math.round(p.y - ds / 2), ds, ds);
        g.restore();
        continue;
      }
      // 甲片碎片：翻滚的薄片（宽度随转动忽宽忽窄），落地后躺着淡出
      if (p.type === 'shard') {
        const down = p.y >= groundAt(p.x) - 1, fw = down ? 5 : 1 + Math.round(5 * Math.abs(Math.cos(p.spin * p.life))), fh = 2;
        if (p.col?.cut) {
          // 轮架只翻半圈，锅沿和铆板按各自速度翻面。用旋转后的底边接住地面，坡上沿路面倒扣。
          const { cut, zoom, flip, wreck, piece } = p.col;
          const w = Math.round(cut[2] * zoom), h = Math.round(cut[3] * zoom), age = p.max - p.life;
          const angle = wreck ? Math.min(Math.PI, age * 14) : age * (piece === 'lip' ? 8 : cut[0] ? -17 : 13);
          const slope = down ? Math.atan2(groundAt(p.x + w / 2) - groundAt(p.x - w / 2), w) : 0;
          const turn = down ? Math.PI + slope : Math.sign(p.vx) * Math.round(angle * 8 / Math.PI) * Math.PI / 8;
          const half = down ? h / 2 : (Math.abs(w * Math.sin(turn)) + Math.abs(h * Math.cos(turn))) / 2;
          const base = down ? p.y : groundAt(p.x);
          g.save();
          g.translate(Math.round(p.x), Math.round(Math.min(p.y, base - half + 1)));
          g.rotate(turn);
          g.scale(flip, 1);
          g.globalAlpha = Math.min(1, k * 3) * (down && !wreck ? 0.78 : 1);
          g.drawImage(SA.MobArt.mob('cauldron', 0).c, ...cut, -Math.round(w / 2), -Math.round(h / 2), w, h);
          g.restore();
          continue;
        }
        if (p.col?.piece) {
          const piece = SA.MobArt.piece(p.col.piece, down ? 0 : Math.floor((p.max - p.life) * p.spin));
          const size = p.col.size ?? Math.round((p.col.wreck ? 11 : 8) * (p.col.zoom ?? 1));
          g.globalAlpha = Math.min(1, k * 3);
          g.drawImage(piece.c, Math.round(p.x - size / 2), Math.round(p.y - (down ? size - 1 : size / 2)), size, size);
          g.globalAlpha = 1;
          continue;
        }
        if (p.col?.tile) {
          const { tile, side } = p.col, a = (p.max - p.life) * p.spin;
          g.save(); g.translate(Math.round(p.x), Math.round(p.y - (down ? 2 : 0)));
          g.rotate(down ? 0 : a * side); g.scale(p.col.facing, down ? 0.22 : Math.cos(a * 0.44));
          g.globalAlpha = Math.min(1, k * 3);
          g.drawImage(tile, -tile.width / 2, -tile.height * (0.5 + side * 0.25));
          g.restore();
          continue;
        }
        g.globalAlpha = Math.min(1, k * 3);
        g.fillStyle = P.black; g.fillRect(Math.round(p.x - fw / 2), Math.round(p.y - fh / 2) + 1, fw, fh);
        g.fillStyle = p.col; g.fillRect(Math.round(p.x - fw / 2), Math.round(p.y - fh / 2), fw, fh);
        g.globalAlpha = 1;
        continue;
      }
      let col, s = 3;
      switch (p.type) {
        case 'fire': col = k > 0.66 ? P.fire[3] : k > 0.33 ? P.fire[2] : P.fire[1]; s = k > 0.5 ? 6 : 3; break;
        case 'flash': col = p.col || P.fire[3]; s = 6; break;
        case 'spark': col = p.col || P.brass[3]; break;
        case 'dust': col = P.bg[5]; s = 4; break;
        case 'debris': col = p.col; s = 4; break;
        case 'smoke': col = k > 0.5 ? P.dark[3] : P.iron[1]; s = 6 + Math.round((1 - k) * 9); g.globalAlpha = Math.min(1, k * 1.5) * 0.8; break;
        case 'steam': col = k > 0.5 ? P.steam[2] : P.steam[1]; s = 3 + Math.round((1 - k) * 12); g.globalAlpha = Math.min(1, k * 1.2) * 0.7; break;
      }
      g.fillStyle = col;
      g.fillRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s);
      g.globalAlpha = 1;
    }
  }

  // 每次接触只保留一个冲量。停在受力峰值，再按受力方向反弹衰减，不累积暂停或改变战斗镜头。
  function jolt(push, hold, settle, shot) {
    // 只有出膛后坐随本发落点提前结束。护盾破裂也向后震动，但没有对应的炮弹。
    feel.jolt = { at: B.t + feel.tail, push, hold, settle, shot };
  }

  // 看台、地面、车与碎片共用一次位移。随振幅略微放大，边缘始终铺满；准星与仪表在合成后绘制。
  function shakeFrame(frame, pulse, elapsed) {
    if (pulse.crash) {
      // 撞上时一下吃满，随后车架纵向回弹、上下颤动各自衰减。每帧重绘，准星与操作不跟着摆动。
      const e = (1 - elapsed / pulse.settle) ** 3;
      const size = pulse.push * DPX * e, pad = size * 1.13, py = pad * frame.height / frame.width;
      const dx = pulse.crash * size * Math.cos(44 * elapsed);
      const dy = -size * (0.32 * Math.cos(62 * elapsed) + 0.11 * Math.sin(104 * elapsed));
      dg.imageSmoothingEnabled = true;
      dg.drawImage(frame, dx - pad, dy - py, frame.width + 2 * pad, frame.height + 2 * py);
      return;
    }
    if (pulse.ramp) {
      // 单次挤压与回弹，平滑缩回原构图。全程绘制当帧世界，亚像素偏移避免尾段逐格跳动。
      const u = Math.min(1, elapsed / pulse.ramp);
      const size = pulse.push * (1 - u) ** 2 * DPX;
      const dx = size * Math.cos(5.4 * u), dy = -0.39 * size * Math.cos(7.1 * u);
      const mx = size * 1.12, my = mx * frame.height / frame.width;
      dg.imageSmoothingEnabled = true;
      dg.drawImage(frame, dx - mx, dy - my, frame.width + 2 * mx, frame.height + 2 * my);
      return;
    }
    const time = Math.max(0, elapsed - pulse.hold);
    const power = pulse.push * (1 - time / pulse.settle) ** 2 * DPX;
    const dx = Math.round(power * Math.cos(time * 64));
    const dy = Math.round(-Math.abs(power) * 0.39 * Math.cos(time * 88));
    const mx = Math.round(Math.abs(power) * 1.12), my = Math.max(Math.abs(dy), Math.round(mx * frame.height / frame.width));
    dg.drawImage(frame, dx - mx, dy - my, frame.width + 2 * mx, frame.height + 2 * my);
  }

  // 只锁世界层。命中立即放开出膛峰值，避免在近距离盖住第一件受击。
  // 渐变在自身局部坐标中定义。热浪以透明度脉动，血条只在破盾时切换颜色。
  let heatEdges, healthFill, healthY, shieldState;
  function draw(worldOnly = false) {
    if (B.opening?.pinned) siegeCamera(B.opening);
    else if (B.giantFinisher) giantFinisherCamera(B.giantFinisher);
    const t = B.t + feel.tail + (B.intro?.reel ? B.intro.clock : 0), cam = B.cam, Z = cam.z * DPX, sur = api.surrenderState();
    // 升旗会停住战斗时钟，拒降恢复战斗时不能再闪上一轮的命中。
    if (sur) hud.hits?.clear();
    // 悬停和命中使用同一辆实车。左翼夹击时不再把目标格投到已经阵亡的压轴车上。
    let aimT = null;
    if (!B.opening?.pinned && B.aim && B.e) {
      for (const car of B.gauntlet ? B.enemies : [B.e]) {
        if (car.reserve || car.dead) continue;
        const hit = targetAt(car, B.aim[0], B.aim[1]);
        if (hit) { aimT = { ...hit, car }; break; }
      }
    }
    const shot = feel.report;
    let pulse = feel.jolt;
    if (pulse && (t >= pulse.at + pulse.hold + pulse.settle || pulse.shot?.landed)) {
      pulse = feel.jolt = null;
    }
    const exposure = pulse || (shot && !shot.landed && t - shot.at < shot.hold ? shot : null);
    let ec;
    if (exposure && (!sur || B.trial?.arenaShow) && effectsOn()) {
      // 峰值帧直接画在离屏层，再单向合成。不要把显示画布读回、下一帧又贴回同一画布。
      // 正式赛的护盾破裂和压轴车倒塌也要合成冲击帧。每场首次需要时建立，后续复用。
      const frame = feel.peak ||= document.createElement('canvas');
      const resized = frame.width !== cv.width || frame.height !== cv.height;
      const elapsed = t - exposure.at;
      if (!exposure.held || resized || elapsed >= exposure.hold) {
        if (resized) { frame.width = cv.width; frame.height = cv.height; }
        const display = dg;
        dg = frame.getContext('2d');
        try { drawWorld(t, cam, Z, aimT, sur); }
        finally { dg = display; }
        exposure.held = true;
      }
      dg.setTransform(1, 0, 0, 1, 0, 0);
      if (pulse) shakeFrame(frame, pulse, elapsed);
      else dg.drawImage(frame, 0, 0);
    } else ec = drawWorld(t, cam, Z, aimT, sur);
    // 近侧玻璃留在屏幕上。等震屏和竖屏特写都合成后再画，准星与数字仍在玻璃之外。
    if (B.ter?.id === 'channel') SA.TerrainGlass.paint(dg, B.t, effectsOn());

    // 电影镜头只保留世界层，不能把战斗伤害数字、准星或弹道预览叠在人物脸上。
    if (worldOnly || B.intro?.reel || B.opening?.pinned) return;
    if (hud.partTag) showPart(aimT, sur);
    // 叠加层：直接画在设备分辨率上（文字、细条、准星、弹道扇区都是矢量，不再被放大成糊块）
    dg.setTransform(Z, 0, 0, Z, -cam.x * Z, -cam.y * Z);
    dg.imageSmoothingEnabled = false;
    g = dg;
    fxLabels();
    if (B.e && !B.ending && !B.intro && !sur) for (const foe of B.gauntlet ? B.enemies : [B.e]) {
      if (foe.reserve || foe.dead) continue;
      if (foe.volleyAim) drawBroadside(foe);
      if (foe.hookAim) drawWinch(foe);
      if (foe.heavyAim) drawBastion(foe);
      if (foe.tactic === 'widow' || (foe.tactic === 'queen' && !B.opening && !B.trial?.originalView)) drawLobShadow(foe);
    }
    B.previewInfo = null;
    // 战场实体和烟火绘制后再画几何射界，爆点不能使当前射向消失。
    if (B.aim && !B.p.turn && !B.p.dead && !api.offWheels(B.p) && !B.done) {
      g.save();
      drawPreview();
      g.restore();
    }
    if (!sur || B.trial?.arenaShow) drawDmg();   // 试驾升旗时仍可开火，保留命中与准星
    dg.setTransform(Z, 0, 0, Z, -cam.x * Z, -cam.y * Z);
    if (B.aim && (!sur || B.trial?.arenaShow) && !B.p.dead && !B.opening?.pinned) {
      // 近景只放大车辆。把指针图形约束到屏幕尺寸，以免放大的装填环遮住一整列模块。
      const [ax, ay] = B.aim, size = 1 / Math.max(1, cam.z * 0.93);
      g.save(); g.translate(ax, ay); g.scale(size, size); g.translate(-ax, -ay);
      if (feel.breach) g.globalAlpha = 0.38;
      reticle(B.aim[0], B.aim[1]);
      const mistAlert = (B.p.mistHeat || 0) > 0.2 ? 0.55 : T.HEAT_ALERT;
      if (hud.partTag && !B.watching && !B.ending && B.p.sel && B.p.heat > B.p.heatMax * mistAlert) {
        drawHeatWarning(ax, ay);
      }
      const mark = feel?.mark;
      if (mark && mark.until > t) hitCross(mark, ax, ay, mark.until - t, 1);
      g.restore();
    }
    if (sur) {
      if (B.watching || B.trial?.arenaShow || sur.phase === 'victory' || B.ending) drawWhiteFlag(sur);
      else flagSpotlight(sur, ec, Z);
    }
    if (feel?.escapers?.length) drawCockpitEscapers();
    if (opponentLeaving(sur)) drawOpponentExit(sur);
    g = wc.getContext('2d');
    dg.setTransform(DPX, 0, 0, DPX, 0, 0);   // 屏幕空间（W × H）
    // 过热：屏幕四周红光呼吸，余光就能看到
    if ((!B.p.dead || B.p.failureType === 'overheat') && B.p.heat / B.p.heatMax > T.HEAT_ALERT) {
      const a = (0.25 + 0.35 * (0.5 + (effectsOn() ? 0.5 * Math.sin(B.t * 8) : 0))) * Math.min(1, (B.p.heat / B.p.heatMax - T.HEAT_ALERT) / 0.15 + 0.4);
      heatEdges ||= [[0, 0, 0, 60, 0, 0, W, 60], [0, H, 0, H - 60, 0, H - 60, W, 60],
        [0, 0, 60, 0, 0, 0, 60, H], [W, 0, W - 60, 0, W - 60, 0, 60, H]].map(([x, y, u, v, ...rect]) => {
        const gr = dg.createLinearGradient(x, y, u, v);
        gr.addColorStop(0, '#ff281e'); gr.addColorStop(1, 'rgba(255,40,30,0)');
        return { gr, rect };
      });
      dg.save(); dg.globalAlpha *= a;
      for (const edge of heatEdges) { dg.fillStyle = edge.gr; dg.fillRect(...edge.rect); }
      dg.restore();
    }
    // Boss 战专属：界面顶部顶满全屏的超长总血条 + 金色破盾刻度线；鼠标悬停驾驶舱时浮现极简「Boss 保护」小字
    if (B.e && B.e.boss && !(B.gauntlet && B.e.dead) && !B.opening && !B.intro) {
      drawBossTopBar();
      if (!B.e.bossShieldBroken && bossShieldHover) drawBossShieldHoverTag(bossShieldHover);
    }
  }

  let bossBarTrail = 1, bossBarTime = 0;
  const bossShieldHits = [];
  let bossShieldCueAt = -99;
  let bossShieldHover = null;
  function drawBossShieldHoverTag(info) {
    const cam = B.cam;
    if (!cam) return;
    const sx = (info.cx - cam.x) * cam.z;
    const sy = (info.topY - cam.y) * cam.z - 10;
    const label = SA.I18n?.locale === 'en' ? 'Boss Guard' : 'Boss 保护';
    dg.save();
    dg.font = '700 11px "Microsoft YaHei", SimSun, serif';
    const tw = Math.ceil(dg.measureText(label).width);
    const pw = tw + 14, ph = 18;
    const bx = Math.round(clamp(sx - pw / 2, 6, W - pw - 6));
    const by = Math.round(clamp(sy - ph, 42, H - ph - 6));
    dg.fillStyle = 'rgba(18, 13, 8, 0.78)';
    dg.fillRect(bx, by, pw, ph);
    dg.strokeStyle = 'rgba(245, 206, 114, 0.72)';
    dg.lineWidth = 1;
    dg.strokeRect(bx + 0.5, by + 0.5, pw - 1, ph - 1);
    dg.fillStyle = '#ffe59c';
    dg.textAlign = 'center';
    dg.textBaseline = 'middle';
    dg.fillText(label, bx + pw / 2, by + ph / 2 + 0.5);
    dg.restore();
  }
  // 四块铜扣只占窗框，单格头盔缩窄到三像素。破盾沿用原事件和碎片，不再触发一次爆炸。
  function drawBossClamps(hw, hh) {
    const size = Math.min(hw, hh) <= 12 ? 3 : 5;
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      g.save(); g.scale(x, y); g.translate(-hw, -hh);
      g.fillStyle = P.dark[0];
      g.fillRect(0, 0, hw - 2, size); g.fillRect(0, 0, size, hh - 2);
      g.fillStyle = P.brass[2];
      g.fillRect(1, 1, hw - 4, size - 2); g.fillRect(1, 1, size - 2, hh - 4);
      g.fillStyle = P.iron[1]; g.fillRect(0, 0, size + 3, size + 3);
      g.fillStyle = P.brass[1]; g.fillRect(1, 1, size + 1, size + 1);
      g.fillStyle = P.brass[3]; g.fillRect(1, 1, size, size);
      g.fillStyle = P.dark[1]; g.fillRect(2, Math.ceil(size / 2), size - 2, 1);
      g.restore();
    }
  }

  // 使用整车已经完成的镜像、倾斜和悬挂变换。准星与弹着点仍由正式战斗的世界坐标提供。
  function drawBossCockpitShield(e, lp, py) {
    const t = B.t, tilt = tiltOf(e), cos = Math.cos(tilt), sin = Math.sin(tilt);
    const face = facesRight(e) ? 1 : -1;
    for (let i = bossShieldHits.length - 1; i >= 0; i--) {
      if (t - bossShieldHits[i].at > bossShieldHits[i].dur) bossShieldHits.splice(i, 1);
    }
    const aimPt = B.aim || (B.aimScreen && B.cam ? [B.aimScreen[0] / B.cam.z + B.cam.x, B.aimScreen[1] / B.cam.z + B.cam.y] : null);
    SA.V.each(e.v, (cell, r, c, layer) => {
      if (layer !== 'body' || !(cell.hp > 0) || !SA.isCockpit(cell.id)) return;
      const f = SA.fp(cell), [cx, cy] = modCenter(e, layer, r, c);
      const w = f.w * C, h = f.h * C;
      const hw = w / 2, hh = h / 2;
      const hovered = !!aimPt && Math.abs(aimPt[0] - cx) <= hw + 2 && Math.abs(aimPt[1] - cy) <= hh + 2;
      if (hovered) bossShieldHover = { cx, topY: cy - hh };

      g.save();
      g.translate(PADX + c * C + hw - lp, r * C + hh - py);
      g.beginPath();
      g.rect(-hw, -hh, w, h);
      g.clip();
      drawBossClamps(hw, hh);

      // 1. 平时极微弱的强化镀膜贴层，仅与普通部件拉开细微质感差异
      g.fillStyle = 'rgba(218, 206, 172, 0.075)';
      g.fillRect(-hw, -hh, w, h);

      const sweep = ((t * 0.42 + (r * 0.37 + c * 0.19)) % 2.4);
      if (sweep < 0.7) {
        const p = sweep / 0.7;
        const sx = -hw - h + p * (w + h * 2);
        g.strokeStyle = 'rgba(245, 232, 192, 0.14)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(sx, -hh - 2);
        g.lineTo(sx - hh * 1.1, hh + 2);
        g.stroke();
      }
      g.strokeStyle = 'rgba(232, 214, 162, 0.2)';
      g.lineWidth = 1;
      g.strokeRect(-hw + 0.5, -hh + 0.5, w - 1, h - 1);

      // 2. 鼠标/准星挪上去时：柔和优雅的金色护盾微闪烁
      if (hovered) {
        const hpulse = 0.55 + 0.45 * Math.sin(t * 7.5);
        g.fillStyle = `rgba(255, 214, 104, ${(0.12 + 0.08 * hpulse).toFixed(3)})`;
        g.fillRect(-hw, -hh, w, h);
        g.strokeStyle = `rgba(255, 226, 138, ${(0.18 + 0.14 * hpulse).toFixed(3)})`;
        g.lineWidth = 1;
        const step = 8;
        g.beginPath();
        for (let d = -h; d < w + h; d += step) {
          g.moveTo(-hw + d, -hh);
          g.lineTo(-hw + d - h, hh);
          g.moveTo(-hw + d - h, -hh);
          g.lineTo(-hw + d, hh);
        }
        g.stroke();
        g.strokeStyle = `rgba(255, 224, 128, ${(0.52 + 0.28 * hpulse).toFixed(3)})`;
        g.lineWidth = 1.25;
        g.strokeRect(-hw + 0.6, -hh + 0.6, w - 1.2, h - 1.2);
      }

      // 3. 炮弹命中时的护盾能量闪烁（金白高能闪光 + 能量棱格 + 弹着点扩散波纹）
      let maxFlash = 0;
      for (const hit of bossShieldHits) {
        const sameCell = (hit.r === r && hit.c === c) || (hit.r == null && Math.hypot(hit.x - cx, hit.y - cy) <= Math.max(w, h));
        if (!sameCell) continue;
        const u = clamp((t - hit.at) / hit.dur, 0, 1);
        const flicker = 0.62 + 0.38 * Math.abs(Math.cos(u * Math.PI * 5.5));
        const amp = Math.pow(1 - u, 1.45) * flicker;
        if (amp > maxFlash) maxFlash = amp;

        const dx = hit.x - cx, dy = hit.y - cy;
        const lx = clamp(face * (dx * cos + dy * sin), -hw + 2, hw - 2);
        const ly = clamp(dy * cos - dx * sin, -hh + 2, hh - 2);
        const rad = 3 + u * Math.max(w, h) * 0.9;
        g.strokeStyle = `rgba(255, 240, 182, ${(0.9 * amp).toFixed(3)})`;
        g.lineWidth = 1.6;
        g.beginPath();
        g.arc(lx, ly, rad, 0, Math.PI * 2);
        g.stroke();
        if (rad > 7) {
          g.strokeStyle = `rgba(248, 198, 86, ${(0.58 * amp).toFixed(3)})`;
          g.lineWidth = 1;
          g.beginPath();
          g.arc(lx, ly, rad - 5, 0, Math.PI * 2);
          g.stroke();
        }
      }

      if (maxFlash > 0.01) {
        g.fillStyle = `rgba(255, 222, 126, ${(0.42 * maxFlash).toFixed(3)})`;
        g.fillRect(-hw, -hh, w, h);
        g.strokeStyle = `rgba(255, 246, 206, ${(0.52 * maxFlash).toFixed(3)})`;
        g.lineWidth = 1;
        const step = 7;
        g.beginPath();
        for (let d = -h; d < w + h; d += step) {
          g.moveTo(-hw + d, -hh);
          g.lineTo(-hw + d - h, hh);
          g.moveTo(-hw + d - h, -hh);
          g.lineTo(-hw + d, hh);
        }
        g.stroke();
        g.strokeStyle = `rgba(255, 248, 214, ${(0.94 * maxFlash).toFixed(3)})`;
        g.lineWidth = 1.5;
        g.strokeRect(-hw + 0.75, -hh + 0.75, w - 1.5, h - 1.5);
      }
      g.restore();
    });
  }

  // 三种锅炉越过警戒线后按热量显示火色。竖炉水尽只停汽束，炉门和余烬仍按热量绘制。
  // 只读车身局部坐标和战斗时钟，不创建热雾、粒子实体或新音效。
  function drawBossHeat(e, lp, py) {
    const heat = clamp((e.heat / e.heatMax - T.HEAT_ALERT) / (1 - T.HEAT_ALERT), 0, 1);
    const tick = Math.floor(B.t * 10);
    SA.V.each(e.v, (cell, r, c, layer) => {
      if (layer !== 'body' || !alive(cell) || cell.quench > 0) return;
      const large = cell.id === 'boiler_l', slim = cell.id === 'boiler_s';
      if (!large && !slim && cell.id !== 'boiler') return;
      const half = large ? 28 : slim ? 7 : 13, bottom = large ? 55 : 39;
      const center = large ? 40 : slim ? 12 : 24, alpha = g.globalAlpha * heat;
      const phase = tick + c + 3 * r;
      g.save(); g.translate(PADX + c * C - lp, r * C - py);
      // 炉门下沿先泛橙，越热越亮。火舌分列在炉栅间，不用整车染红代替本炉高温。
      g.globalAlpha = alpha * 0.34; g.fillStyle = P.fire[1];
      g.fillRect(center - half - 3, bottom - half - 8, half * 2 + 6, half + 12);
      g.globalAlpha = alpha; g.fillStyle = P.fire[3];
      g.fillRect(center - half, bottom, half * 2, 2);
      for (let i = -1; i <= 1; i++) {
        const x = center + i * Math.round(half * 0.58);
        const h = Math.round((large ? 36 : 15) * (0.35 + heat * 0.5 + 0.14 * Math.sin(phase + i * 4)));
        const w = large ? 5 : 2;
        g.fillStyle = P.fire[2]; g.fillRect(x - w, bottom - h, w * 2, h);
        g.fillStyle = P.fire[3]; g.fillRect(x - w + 1, bottom - h + 3, w * 2 - 2, h - 3);
        if (heat > 0.55) {
          g.fillStyle = P.white; g.fillRect(x - 1, bottom - Math.floor(h / 2), 2, Math.floor(h / 2));
        }
      }
      // 竖炉有水时从烟囱排出短汽束。其余炉型只让余烬沿炉门升起，避免盖住上层武器。
      if (slim && e.water > 0) {
        for (let i = 0; i < 8; i++) {
          const age = (phase + i * 3) % 24 / 24, w = 2 + Math.round(9 * age * heat);
          const x = 16 - Math.round(age * age * (17 + e.vx * e.facing * 0.12));
          const y = -Math.round(age * (18 + 43 * heat));
          g.globalAlpha = alpha * (1 - age * age);
          g.fillStyle = P.steam[1]; g.fillRect(x - w, y, 2 * w, 8);
          g.fillStyle = P.white; g.fillRect(x - w + 1, y - 2, w + 2, 7);
        }
      } else for (let i = 0; i < (large ? 10 : 5); i++) {
        const age = (phase + 7 * i) % 19 / 19;
        const x = center + Math.round(Math.sin(3.7 * i + age) * half * 0.8 - 7 * age);
        const y = bottom - Math.round((0.3 + age) * (large ? 52 : 28));
        g.globalAlpha = alpha * (1 - age * 0.65); g.fillStyle = i % 2 ? P.fire[3] : P.white;
        g.fillRect(x, y, 2, 3);
      }
      g.restore();
    });
  }

  function measureBossBarY() {
    if (!cv || !cv.isConnected) return 76;
    const cvRect = cv.getBoundingClientRect();
    if (!cvRect.height) return 76;
    let overlayBottom = 0;
    const checkOverlay = (el) => {
      if (!el || !el.isConnected || el.hidden || el.style.display === 'none') return;
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.top < cvRect.top + cvRect.height * 0.45 && r.bottom > cvRect.top) {
        overlayBottom = Math.max(overlayBottom, r.bottom - cvRect.top);
      }
    };
    checkOverlay(hud.top);
    checkOverlay(hud.chHud);
    checkOverlay(hud.orders);
    checkOverlay(hud.fireControls);
    checkOverlay(hud.root?.querySelector?.('.bt-settings, .bt-settings-fallback'));
    if (touchUI) checkOverlay(hud.root?.querySelector?.('.dash-act'));
    const scaleY = H / cvRect.height;
    // 窄屏亮分会下移计时鼓。留出铜框与刻度的上沿，不能用固定高度把血槽挤回姓名或挑战条。
    const y = overlayBottom > 0 ? Math.ceil(overlayBottom * scaleY + 14) : 16;
    return clamp(y, 16, H - 24);
  }

  function drawBossTopBar() {
    const e = B.e;
    if (!e || !e.startHp) return;
    let cur = 0;
    SA.V.each(e.v, (cell) => { if (alive(cell)) cur += Math.max(0, cell.hp); });
    const ratio = clamp(cur / Math.max(1, e.startHp), 0, 1);
    // 实扣立即显现，白色余量按战斗秒数衰减。暂停重绘与高刷新显示器不额外消耗拖尾。
    const dt = Math.max(0, B.t - bossBarTime);
    bossBarTime = B.t;
    bossBarTrail = ratio + Math.max(0, bossBarTrail - ratio) * Math.exp(-4 * dt);
    const padX = 28, barY = hud.bossBarY ?? 76, barW = W - padX * 2, barH = 14;
    dg.save();
    // 极简全幅超长 Boss 血条：位于顶部名牌与计时鼓下方，不附加冗余说明文字
    dg.fillStyle = 'rgba(8, 6, 5, 0.52)';
    dg.fillRect(padX - 4, barY - 2, barW + 8, barH + 8);
    // 暗铁外框与维多利亚黄铜内框
    dg.fillStyle = '#0d1016';
    dg.fillRect(padX - 4, barY - 4, barW + 8, barH + 8);
    dg.strokeStyle = '#c89b4b';
    dg.lineWidth = 2;
    dg.strokeRect(padX - 2, barY - 2, barW + 4, barH + 4);
    // 血槽底色与顶沿微暗槽影
    dg.fillStyle = '#200e0e';
    dg.fillRect(padX, barY, barW, barH);
    dg.fillStyle = 'rgba(0, 0, 0, 0.35)';
    dg.fillRect(padX, barY, barW, 3);
    // 掉血拖尾残影
    if (bossBarTrail > ratio) {
      dg.fillStyle = P.white;
      dg.fillRect(padX, barY, Math.round(barW * bossBarTrail), barH);
    }
    // 实时总血量绯红渐变
    const fillW = Math.round(barW * ratio);
    if (fillW > 0) {
      if (!healthFill || healthY !== barY || shieldState !== e.bossShieldBroken) {
        healthY = barY;
        shieldState = e.bossShieldBroken;
        healthFill = dg.createLinearGradient(padX, barY, padX, barY + barH);
        healthFill.addColorStop(0, shieldState ? '#ff5c38' : '#e03026');
        healthFill.addColorStop(0.55, shieldState ? '#cf2419' : '#a31515');
        healthFill.addColorStop(1, '#5c0909');
      }
      dg.fillStyle = healthFill;
      dg.fillRect(padX, barY, fillW, barH);
      dg.fillStyle = 'rgba(255, 224, 175, 0.26)';
      dg.fillRect(padX, barY + 1, fillW, 3);
    }
    // 无文字破盾刻度（极简黄铜竖刻线与小菱钉）
    const br = clamp(e.bossBreakRatio || 0.5, 0.1, 0.9);
    const markX = Math.round(padX + barW * br);
    dg.strokeStyle = e.bossShieldBroken ? 'rgba(200, 170, 120, 0.24)' : '#ffe17a';
    dg.lineWidth = 2;
    dg.beginPath(); dg.moveTo(markX, barY - 2); dg.lineTo(markX, barY + barH + 2); dg.stroke();
    if (!e.bossShieldBroken) {
      dg.fillStyle = '#18100a';
      dg.beginPath();
      dg.moveTo(markX, barY - 6);
      dg.lineTo(markX + 5, barY - 1);
      dg.lineTo(markX, barY + 4);
      dg.lineTo(markX - 5, barY - 1);
      dg.closePath();
      dg.fill();
      dg.fillStyle = '#ffe17a';
      dg.beginPath();
      dg.moveTo(markX, barY - 4);
      dg.lineTo(markX + 3, barY - 1);
      dg.lineTo(markX, barY + 2);
      dg.lineTo(markX - 3, barY - 1);
      dg.closePath();
      dg.fill();
    }
    // 左右两端铜铆钉收口
    dg.fillStyle = '#e5bd6c';
    dg.fillRect(padX - 6, barY + Math.floor(barH / 2) - 2, 4, 4);
    dg.fillRect(padX + barW + 2, barY + Math.floor(barH / 2) - 2, 4, 4);
    dg.strokeStyle = '#6e4e22';
    dg.lineWidth = 1;
    dg.strokeRect(padX + 0.5, barY + 0.5, barW - 1, barH - 1);
    dg.restore();
  }
  // 读战斗副本的上限，包含材质、关卡和赛季的修正。升旗期间战斗时钟暂停，接着用升旗用时收牌。
  function showPart(aim, sur) {
    const tag = hud.partTag;
    const hover = aim && aim.car.v[aim.layer][aim.r][aim.c];
    if (hud.hovered !== hover) { hud.hovered = hover; hud.hoverAt = B.t; }
    const raising = sur?.phase === 'raising' ? sur.elapsed : 0;
    if (hud.brokenPart && (sur?.phase === 'asked' || B.t - hud.brokenAt + raising >= 0.95)) hud.brokenPart = null;
    const broken = hud.brokenPart;
    const cell = broken ? hud.brokenPart : !sur && B.t - hud.hoverAt >= 0.22 && hover;
    if (!cell || B.intro || B.ending || B.p.dead || hud.switchLesson) {
      if (!tag.hidden) tag.hidden = true;
      return;
    }
    const hp = broken ? 0 : Math.max(1, Math.round(cell.hp));
    if (hud.shownPart !== cell || hud.shownHp !== hp) {
      hud.shownPart = cell; hud.shownHp = hp;
      hud.partName.textContent = SA.uniqueRule(cell)?.name || M[cell.id].name;
      hud.partHp.textContent = hp + '/' + SA.V.maxHp(cell);
      tag.classList.toggle('broken', !!broken);
    }
    // 贴近履带下方的空地，避开上方伤害数字。按镜头坐标定位，无需逐帧读取页面布局。
    const e = broken ? hud.brokenCar : aim.car;
    const center = B.gauntlet ? e.pivX : (cellX(e, e.minCol) + C + frontEdge(e)) / 2;
    const x = Math.round((center - B.cam.x) * 1000 / B.cam.w);
    if (x !== hud.partX) { hud.partX = x; tag.style.setProperty('--track-x', x / 10 + '%'); }
    if (tag.hidden) tag.hidden = false;
  }

  // 寡妇和女王的高抛弹会飞出镜头。只标出落弹穿过车顶高度到路面的一段，不预判会砸中哪件。
  // 决赛只画巨炮，避免两门小臼炮挤掉主预告。锁定时从目标角和真实炮轴投影，出膛后只读实弹。
  function drawLobShadow(e) {
    const queen = e.tactic === 'queen';
    if (!B.shots.length && !e.royalAim) return;
    const shots = _lobShotsBuf;
    shots.length = 0;
    for (const sh of B.shots) {
      if (sh.from === e && sh.delay <= 0 && !sh.done && sh.weapon?.indirect && sh.g > 0 &&
        (!queen || sh.weaponCell === e.phasePart)) shots.push(sh);
    }
    if (queen && e.royalAim && !e.dead && !B.p.dead) {
      const gun = e.weapons.find(w => w.cell === e.phasePart && !w.blocked);
      if (gun) {
        const aim = aimAngle(e, gun, ...e.royalAim.point);
        if (aim.reach && !aim.over && !aim.behind) shots.push({ ...launch(e, gun, aim.a, 0), preview: true });
      }
    }
    for (const sh of shots) {
      // 手机上只加粗箭头和弹影的笔画，不扩大判定，也不挪动弹道。
      const scale = queen ? Math.min(1.85, legible()) : 1;
      const roof = sideBox(B.p).y0;
      const fall = y => (Math.sqrt(Math.max(0, sh.vy * sh.vy + 2 * sh.g * (y - sh.y))) - sh.vy) / sh.g;
      const left = fall(GROUND), top = fall(roof - 14);
      const x0 = Math.round(sh.x + sh.vx * left), x1 = Math.round(sh.x + sh.vx * Math.max(0, fall(roof)));
      const lo = Math.min(x0, x1) - 7, hi = Math.max(x0, x1) + 7;
      const urgent = left < 0.75, color = urgent ? '#ff7143' : sh.preview ? '#ffe594' : '#ffc05a';
      // 路面投下椭圆形弹影，车顶以上只画下落那一段。光点沿真实曲线落向弹影，
      // 炮弹追上光点就逐段收掉，避免两支孤立箭头看起来像车身的状态标记。
      g.save();
      if (sh.preview) g.setLineDash([8 * scale, 4 * scale]);
      g.beginPath();
      g.ellipse((lo + hi) / 2, GROUND + 6, (hi - lo) / 2, queen ? 8 : 5, 0, 0, Math.PI * 2);
      g.fillStyle = urgent ? '#dc461577' : '#d8842655'; g.fill();
      g.lineWidth = 5 * scale; g.strokeStyle = '#301810'; g.stroke();
      g.lineWidth = 2 * scale; g.strokeStyle = color; g.stroke();
      if (sh.preview) g.setLineDash([]);
      if (top > 0) {
        const limit = Math.min(top, 0.48, top + sh.vy / sh.g);
        // 预告点沿线缓移，避免按实弹速度跳格。关闭特效时只留下静态点列。
        const offset = effectsOn() ? (B.t * 0.18) % 0.045 : 0;
        for (let d = 0.045 - offset; d < limit; d += 0.045) {
          const dt = top - d, x = Math.round(sh.x + sh.vx * dt);
          const y = Math.round(sh.y + sh.vy * dt + sh.g * dt * dt / 2);
          g.fillStyle = '#301810'; g.fillRect(x - 3, y - 3, 6, 6);
          g.fillStyle = color; g.fillRect(x - 2, y - 2, 4, 4);
        }
        g.translate(sh.x + sh.vx * top, roof - 14);
        g.rotate(Math.atan2(-sh.vx, sh.vy + sh.g * top));
        if (queen) g.scale(1.55 * scale, 1.55 * scale);
        g.beginPath();
        g.moveTo(-8, -10); g.lineTo(0, 0); g.lineTo(8, -10); g.lineTo(0, -7); g.closePath();
        g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = '#301810'; g.stroke();
        g.fillStyle = color; g.fill();
      }
      g.restore();
    }
  }

  // 用实际炮口的位置点亮火星，让玩家知道是车上哪一门武器要开火。
  function muzzleSpark(s, w, hot, left) {
    const [x, y] = muzzle(s, w).map(Math.round), r = left < 0.35 ? 5 : 3;
    g.fillStyle = '#681e15'; g.fillRect(x - r, y - 2, 2 * r, 4); g.fillRect(x - 2, y - r, 4, 2 * r);
    g.fillStyle = hot; g.fillRect(x - r, y - 1, 2 * r, 2); g.fillRect(x - 1, y - r, 2, 2 * r);
    g.fillStyle = '#fff5be'; g.fillRect(x - 1, y - 1, 2, 2);
  }

  // 两枚带倒刺的钩头向锁定点收拢，中间留空，能看清自己哪一块部件正对着鱼叉。
  function drawWinch(s) {
    const hook = s.weapons.find(w => w.cell.id === 'harpoon' && !w.blocked && w.cell.hp > 0);
    if (!hook || s.dead || B.p.dead) return;
    const { point, fireAt } = s.hookAim, left = fireAt - B.t;
    const hot = left < 0.35 ? '#ff7042' : '#ffbc55', gap = 6 + Math.round(Math.max(0, left) * 14);
    const [x, y] = point.map(Math.round);
    g.save();
    for (const dir of [-1, 1]) {
      const tip = x + dir * gap;
      g.beginPath();
      g.moveTo(tip + dir * 18, y); g.lineTo(tip, y);
      g.lineTo(tip + dir * 10, y - 7); g.lineTo(tip + dir * 8, y);
      g.lineTo(tip + dir * 10, y + 7); g.lineTo(tip, y);
      g.lineJoin = 'round';
      g.strokeStyle = '#27120f'; g.lineWidth = 5; g.stroke();
      g.strokeStyle = hot; g.lineWidth = 2; g.stroke();
    }
    muzzleSpark(s, hook, hot, left);
    g.restore();
  }

  // 圣堂的四片铜尺合向测距点，不画虚假的必中射线。炮身受击后刻度随真实延迟弹开，
  // 炮口同时喷出一小股白汽。仍有橙色外缘，提醒玩家这一发只是推迟，并未取消。
  function drawBastion(s) {
    const gun = s.weapons[0];
    if (!gun || gun.blocked || gun.cell.hp <= 0 || s.dead || B.p.dead) return;
    const { point, fireAt, struck } = s.heavyAim, left = Math.max(0, fireAt - B.t);
    const [x, y] = point.map(Math.round), r = 8 + Math.round(left * 12);
    const steam = struck && B.t - struck < 0.48;
    const hot = left < 0.4 ? '#ff6744' : '#ffc355';
    g.save();
    g.translate(x, y);
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      g.moveTo(r - 4, -8); g.lineTo(r, -4); g.lineTo(r, 4); g.lineTo(r - 4, 8);
      g.moveTo(r, 0); g.lineTo(r + 5, 0);
      g.rotate(Math.PI / 2);
    }
    g.lineJoin = 'round';
    g.strokeStyle = '#311612'; g.lineWidth = 5; g.stroke();
    g.strokeStyle = hot; g.lineWidth = 2.5; g.stroke();
    if (steam) { g.strokeStyle = '#fff8df'; g.lineWidth = 1.5; g.stroke(); }
    g.restore();
    g.save();
    if (steam) {
      const [mx, my] = muzzle(s, gun), u = (B.t - struck) / 0.48;
      g.globalAlpha = 1 - u;
      for (let i = 0; i < 5; i++) {
        const dx = Math.round(mx - u * (13 + i * 4)), dy = Math.round(my - u * (i % 2 ? 16 : 30) - 3);
        g.fillStyle = '#635347'; g.fillRect(dx - 4, dy - 4, 9, 8);
        g.fillStyle = '#fff8df'; g.fillRect(dx - 3, dy - 3, 7, 5);
      }
    } else muzzleSpark(s, gun, hot, left);
    g.restore();
  }

  // 齐射的瞄准框钉在锁定时的世界坐标，驶离后框留在原地。只包住两组实际瞄点，
  // 不画穿过车身的光线或额外文字。炮口的火星和收拢的框共用开火时刻，关闭特效也能读出。
  function drawBroadside(s) {
    const { main, co, fireAt } = s.volleyAim, left = fireAt - B.t;
    if (left < -0.16 || !main || s.dead || B.p.dead) return;
    const auto = s.coGroups?.length && co ? co : main;
    const margin = 10 + Math.round(Math.max(0, left) * 15);
    const x0 = Math.round(Math.min(main[0], auto[0])) - margin, x1 = Math.round(Math.max(main[0], auto[0])) + margin;
    const y0 = Math.round(Math.min(main[1], auto[1])) - margin, y1 = Math.round(Math.max(main[1], auto[1])) + margin;
    const hot = left < 0.35 ? '#ff7042' : '#ffbc55';
    g.save();
    g.beginPath();
    for (const x of [x0, x1]) for (const y of [y0, y1]) {
      g.moveTo(x + (x === x0 ? 8 : -8), y);
      g.lineTo(x, y); g.lineTo(x, y + (y === y0 ? 8 : -8));
    }
    g.lineWidth = 5; g.strokeStyle = '#27120f'; g.stroke();
    g.lineWidth = 2.5; g.strokeStyle = hot; g.stroke();
    for (const w of s.weapons) {
      const group = weaponGroup(w);
      if (w.blocked || s.timers[w.key] > 0 || (group !== s.sel && !s.coGroups?.includes(group))) continue;
      muzzleSpark(s, w, hot, left);
    }
    g.restore();
  }

  // 准星：装填中 = 来回摆动的沙漏（外面一圈稳定度环，按住蓄力时跟着收紧）；装好了 = 黄铜齿轮。
  // 按住蓄满自动开火后如果还按着，也照样先变沙漏，装好了再变回齿轮、接着蓄力。
  // 机枪这类快枪（装填 < 1 秒）不切沙漏：齿轮每打一发咔哒转一齿，领头的齿闪一下，内圈细弧显示装填
  // 准星半径跟实际缩圈幅度走：前期只能缩一点，加装瞄准镜后能缩得更紧
  // 准星半径 = 瞄准度（0→100% 从 24 收到 9）；实际散布缩多少由车的缩圈幅度决定，扇区会如实反映
  const reticleR = (focus) => Math.round(24 - 15 * focus);
  // 现在打不了（停火降温 / 没动力 / 没有能开火的武器）：准星变成红齿轮——眼睛盯着准星也知道，原因看仪表台
  const cantFire = (p) => p.hold || api.offWheels(p) || api.availablePower(p) <= 0 || !p.weapons.some(w => !w.blocked);
  function reticle(x, y) {
    const p = B.p;
    reticleGroup.length = 0;
    for (const w of p.weapons) if (weaponGroup(w) === p.sel && !w.blocked) reticleGroup.push(w);
    const group = reticleGroup;
    const fast = group.length && group[0].m.reload < 1;
    const rl = reloadFrac(p);
    // 保留选组记忆。全车停火和最后一人离车时，主驾驶准星不能继续显示可发射。
    if (B.fireMode === 'hold' || p.drivers === 0 || cantFire(p) || !group.length) {
      gearReticle(x, y, 0, { fast: false, ticks: 0, flash: 0, rl: null, red: true }); return;
    }
    // 正在装填（慢炮）：沙漏，不管按没按住
    if (rl != null && !fast) {
      // 稳定度环：装填时按住也在蓄力，环跟着收紧；蓄满变绿
      g.save(); g.globalAlpha *= p.fireHeld ? 0.75 : 0.45; g.lineWidth = 2; g.strokeStyle = p.focus >= 1 ? '#6fcf6a' : B.autoAim ? '#78e4ff' : P.brass[2];
      g.beginPath(); g.arc(x, y, reticleR(p.focus), 0, Math.PI * 2); g.stroke(); g.restore();
      g.fillStyle = P.black; g.fillRect(x - 2, y - 2, 5, 5); g.fillStyle = P.white; g.fillRect(x - 1, y - 1, 3, 3);
      // 外弧显示真实装填，内圈仍是稳定度。沙漏挪到侧面，给命中点和飘字留出空间。
      g.save(); g.lineWidth = 3; g.strokeStyle = P.black;
      g.beginPath(); g.arc(x, y, 28, -Math.PI / 2, Math.PI * 1.5); g.stroke();
      g.lineWidth = 2; g.strokeStyle = B.autoAim ? (rl >= 0.85 ? '#e4ffff' : '#78e4ff') : rl >= 0.85 ? '#fff5ba' : P.brass[3];
      g.beginPath(); g.arc(x, y, 28, -Math.PI / 2, Math.PI * (2 * rl - 0.5)); g.stroke();
      // 视线留在落点也能看见重炮装填。上下两爪随供弹声合拢一档，到位声再扣紧，内圈仍只表示瞄准。
      if (groupHas(p, p.sel, 'cannon_heavy') && !B.trial?.originalView && effectsOn()) {
        const next = group.find(w => SA.Battle.reloadProgress(p, w) === rl);
        const locked = next && SA.Dyn.locking(p, next), fed = rl >= SA.Dyn.feedAt;
        let gap = locked ? 28 : fed ? 31 : 35;
        if (B.trial?.heavyView && !locked) {
          const slide = SA.Dyn.heavyLoad(rl).slide;
          gap = Math.round(fed ? 29 + 4 * slide : 40 - 6 * slide);
        }
        for (const sign of [-1, 1]) {
          const cy = y + sign * gap;
          g.fillStyle = P.black; g.fillRect(x - 7, cy - 3, 15, 7);
          g.fillStyle = locked ? P.white : fed ? P.brass[3] : P.brass[1]; g.fillRect(x - 5, cy - 1, 11, 3);
          g.fillRect(x - 1, cy - 2 * sign, 3, 2);
        }
      }
      g.translate(x + (x > B.cam.x + B.cam.w - 55 ? -41 : 41), y - 10); g.scale(0.59, 0.59);
      hourglass(-11, 0, rl);
      g.restore();
      return;
    }
    let ticks = 0, flash = 0;
    for (const w of group) { ticks += p.anim.feedOf(w.key); flash = Math.max(flash, p.anim.flashOf(w.key)); }
    // 准星只反映操炮状态。目标名称和耐久由悬停后的实物牌显示。
    gearReticle(x, y, p.focus, { fast, ticks, flash, rl, automatic: B.autoAim });
  }

  // 黄铜齿轮准星：按住蓄力时齿轮收紧、转动；蓄满（稳定度 100%）闪绿光
  function gearReticle(x, y, focus, mg) {
    const full = focus >= 1;
    const r = reticleR(focus);
    const rot = focus * Math.PI / 2 + (mg.fast ? mg.ticks * Math.PI / 4 + (B.p.fireHeld ? B.t * 9 : 0) : B.t * (full ? 2 : 0.3));   // 快枪按住时齿轮飞转
    const pulse = 0.5 + 0.5 * Math.sin(B.t * 12);
    // 齿圈跟随本步的实际操炮者，手动临时接管时立即恢复黄铜。满稳仍然闪绿，停火仍然闪红。
    const col = mg.red ? (pulse > 0.5 ? '#ff5a3a' : '#c8321e') : full ? (pulse > 0.5 ? '#9dff8a' : '#6fcf6a') : mg.automatic ? '#78e4ff' : P.brass[2];
    const hi = mg.red ? '#ffb08a' : full ? '#e8ffd9' : mg.automatic ? '#e4ffff' : P.brass[3];
    g.save();
    if (full) {   // 绿色光晕
      g.globalAlpha = 0.25 + 0.35 * pulse; g.strokeStyle = '#6fcf6a'; g.lineWidth = 6;
      g.beginPath(); g.arc(x, y, r + 9, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
    }
    g.lineWidth = 7; g.strokeStyle = P.black;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 4; g.strokeStyle = col;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1; g.strokeStyle = hi;
    g.beginPath(); g.arc(x, y, r - 1, Math.PI * 1.05, Math.PI * 1.6); g.stroke();
    // 内圈细弧 = 装填进度（装好了就不画）
    if (mg.rl != null) {
      g.globalAlpha = 0.8; g.lineWidth = 2; g.strokeStyle = hi;
      g.beginPath(); g.arc(x, y, Math.max(3, r - 5), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * mg.rl); g.stroke(); g.globalAlpha = 1;
    }
    // 8 个齿（快枪：领头的齿在开火瞬间闪白）
    g.translate(x, y); g.rotate(rot);
    for (let i = 0; i < 8; i++) {
      g.rotate(Math.PI / 4);
      g.fillStyle = P.black; g.fillRect(-4, -r - 8, 8, 8);
      g.fillStyle = mg.fast && i === 7 && mg.flash > 0.3 ? '#ffffff' : col; g.fillRect(-2.5, -r - 6.5, 5, 5);
    }
    g.restore();
    // 中心：十字小点
    g.fillStyle = P.black; g.fillRect(x - 3, y - 3, 7, 7);
    g.fillStyle = full ? hi : P.white; g.fillRect(x - 1, y - 1, 3, 3);
  }

  // 玩家盯着敌炮时也能看到升温。只显示热表的警戒段，水银柱越高，离锅炉爆炸越近。
  // 靠近左边缘时换到右下方让开沙漏，触屏避开拇指圈。图形跟随屏幕，不随镜头放大。
  function drawHeatWarning(ax, ay) {
    const heat = B.p.heat / B.p.heatMax, danger = heat >= 0.9;
    const low = (B.p.mistHeat || 0) > 0.2 ? 0.55 : T.HEAT_ALERT;
    const fill = Math.round(14 * clamp((heat - low) / (1 - low), 0, 1));
    const [x, y] = toScreen(ax, ay), unit = hud.heatUnit;
    const gap = touchUI ? 60 * unit : Math.max(50, 38 * unit);
    const flip = x < gap + 34 * unit;
    // 盯住驾驶舱时，邻格往往就是下一门要拆的炮。把热表让到车头外，近景则限制离准星的距离。
    const nose = (frontEdge(B.e) - B.cam.x) * B.cam.z;
    const px = flip ? x + gap : clamp(nose - 22 * unit, Math.max(32 * unit, x - 160 * unit), x - gap);
    const py = clamp(y + (flip ? 28 * unit : 0), 16 * unit, H - 16 * unit);
    const hot = danger ? '#ff5c37' : '#ffa639';
    g.save();
    g.setTransform(unit * DPX, 0, 0, unit * DPX, Math.round(px * DPX), Math.round(py * DPX));
    g.fillStyle = '#261312'; g.fillRect(-5, -13, 10, 21); g.fillRect(-7, 3, 14, 10);
    g.fillStyle = '#ffedbf'; g.fillRect(-3, -11, 6, 18); g.fillRect(-5, 5, 10, 6);
    g.fillStyle = '#492925'; g.fillRect(-2, -10, 4, 16);
    g.fillStyle = hot; g.fillRect(-2, 4 - fill, 4, fill + 5); g.fillRect(-4, 6, 8, 4);
    if (danger) {
      g.fillStyle = '#261312'; g.fillRect(6, -12, 7, 15);
      g.fillStyle = '#fff2b8'; g.fillRect(8, -10, 3, 6); g.fillRect(8, -2, 3, 3);
    }
    // 一次性阀门用掉后只保留温度计。即使热量仍高也不再暗示可以重复泄压。
    if (hud.ventHint && !B.p.vented && !hud.vent.disabled) {
      const keyX = flip ? 24 : -19;
      g.fillStyle = '#261312'; g.fillRect(keyX - 10, -10, 20, 21);
      g.fillStyle = '#af672a'; g.fillRect(keyX - 8, -8, 16, 17);
      g.fillStyle = '#ffe1a1'; g.fillRect(keyX - 8, -8, 16, 15);
      g.fillStyle = '#341909'; g.font = 'bold 14px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('Q', keyX, 0);
    }
    g.restore();
  }

  // 只显示实际能用的炮。准星和仪表共用同一算法，避免被堵住的一门让另一门看似已经就绪。
  function reloadFrac(s) {
    if (s.dead || !s.sel) return null;
    const f = groupReload(s, s.sel);
    return f < 1 ? f : null;
  }
  // 跟着准星走的小沙漏：上半沙子漏到下半 = 装填进度
  function hourglass(x, y, f) {
    const S = 2;   // 放大两倍，镜头拉远时也看得清
    const R = (a, b, w, hh, col) => { g.fillStyle = col; g.fillRect(x + a * S, y + b * S, w * S, hh * S); };
    R(-1, -1, 13, 19, P.black);                       // 描边
    R(0, 0, 11, 2, P.brass[2]); R(0, 15, 11, 2, P.brass[2]);   // 上下黄铜盖
    R(0, 2, 1, 13, P.brass[1]); R(10, 2, 1, 13, P.brass[1]);   // 立柱
    const glass = [[2, 7], [2, 7], [3, 5], [4, 3], [5, 1], [5, 1], [4, 3], [3, 5], [2, 7], [2, 7], [2, 7]];
    glass.forEach(([gx, gw], i) => R(gx, 3 + i, gw, 1, P.steam[0]));
    const top = Math.round((1 - f) * 4), bot = Math.round(f * 4);
    for (let i = 0; i < top; i++) { const [gx, gw] = glass[4 - i]; R(gx, 7 - i, gw, 1, P.brass[3]); }
    for (let i = 0; i < bot; i++) { const [gx, gw] = glass[10 - i]; R(gx, 13 - i, gw, 1, P.brass[3]); }
    if (f < 1 && Math.floor(B.t * 10) % 2) R(5, 8, 1, 5 - bot, P.brass[3]);   // 漏下来的细流
  }

  // 画一辆车：起步憋气的颠簸 + 开火反作用的前后晃动与抬头（动态模块里的车身弹簧）；敌方整体镜像
  // ---------- 伤害数字 ----------
  // 旧版：3×5 小字（5 和 S 同形、6 / 8 / 9 几乎一样），只有右下一道影子，所有伤害一个样，同一位置连着冒出来就叠成一团。
  // 新版：① 5×7 字形（与界面钱数同一套）+ 一圈完整黑描边 + 下方投影，在屏幕空间按整数像素画，镜头缩放也不糊不变小；
  // ② 按单发伤害分四档：大小、颜色、加粗、弹出力度、停留时间都不同，≥25 再带一圈迸射线；主体 白→黄→橙→红，侧挂 粉→品红，货箱 木色；
  // ③ 同一模块上连着打进来的同值伤害（机枪）合成一个「9×4」，在弹着点悬停，停火后再飘走；
  // ④ 不同数字之间每帧做一次避让（沿重叠较少的方向推开），不会叠在一起。
  const DMG_RE = /^\d+$/;
  const DMG_GLYPH = {
    '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    '×': ['000', '000', '101', '010', '101', '000', '000'],
  };
  const DMG_COL = {
    body: ['#f4f7ee', '#ffe066', '#ffa133', '#ff4f2e'],
    side: ['#f8c6f0', '#f590e4', '#ea55d4', '#d42abd'],
    crate: ['#d9b27a', '#e2bd85', '#eac68e', '#f2d098'],
  };
  const DMG_U = [2.5, 3, 3, 4], DMG_BOLD = [0, 0, 1, 1], DMG_LIFE = [0.65, 0.8, 1, 1.18], DMG_RISE = [42, 36, 30, 26], DMG_POP = [1.2, 1.35, 1.48, 1.65];
  const dmgTier = (v) => (v >= 50 ? 3 : v >= 25 ? 2 : v >= 10 ? 1 : 0);
  const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); return `rgb(${Math.round((n >> 16) * k)},${Math.round(((n >> 8) & 255) * k)},${Math.round((n & 255) * k)})`; };
  const dmgCache = new Map();
  // 预烘一张 1 倍像素的数字图（描边 + 投影 + 两段明暗），画的时候按整数倍放大
  function dmgSprite(str, tier, kind) {
    const key = `${str}|${tier}|${kind}`;
    if (dmgCache.has(key)) return dmgCache.get(key);
    const bold = DMG_BOLD[tier], mask = [];
    let w = 0;
    for (const ch of str) {
      const gl = DMG_GLYPH[ch], gw = gl[0].length;
      gl.forEach((row, y) => { for (let i = 0; i < gw; i++) if (row[i] === '1') { mask.push([w + i, y]); if (bold) mask.push([w + i + 1, y]); } });
      w += gw + 1 + bold;
    }
    w -= 1;
    const cv = document.createElement('canvas');
    cv.width = w + 2; cv.height = 7 + 3;
    const x = cv.getContext('2d'), col = DMG_COL[kind][tier];
    const at = (c, list, dy) => { x.fillStyle = c; for (const [px, py] of list) x.fillRect(px + 1, py + 1 + dy, 1, 1); };
    const ring = [];
    for (const [px, py] of mask) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) ring.push([px + dx, py + dy]);
    at('rgba(0,0,0,0.45)', ring, 1);                             // 投影
    at('#0b0a10', ring, 0);                                       // 一圈完整描边
    at(col, mask, 0);
    at(shade(col, 0.74), mask.filter(([, py]) => py >= 5), 0);    // 下两行压暗，字有厚度
    if (tier >= 2) at('#ffffff', mask.filter(([, py]) => py === 0), 0);   // 大伤害顶上一行高光
    if (dmgCache.size > 300) dmgCache.clear();
    dmgCache.set(key, cv);
    return cv;
  }
  let dmgSeq = 0;
  // 同一发的贯穿和溅射共享编号。只合并同一辆车的同一发，锅炉殉爆、同帧的其他弹丸仍单独显示。
  function collectStrike(d) {
    const shots = B.dmgShots || (B.dmgShots = []);
    const last = shots[shots.length - 1];
    if (!last || last.strike !== d.strike || last.targetP !== d.p) {
      shots.push({ strike: d.strike, targetP: d.p, damage: d.damage, r: d.r, c: d.c, x: d.x, y: d.y - 24,
        heavy: B.trial?.heavyPunch && d.attackerP && d.sourceId === 'cannon_heavy' && d.armor !== 'bounce',
        col: d.layer === 'side' ? P.magenta : P.white });
      return;
    }
    last.damage += d.damage;
    last.y = Math.min(last.y, d.y - 24);
    if (d.layer === 'body') last.col = P.white;
  }
  function addDmg(d, textValue = d.str) {
    const list = B.dmg || (B.dmg = []);
    const v = +textValue, kind = d.col === P.magenta ? 'side' : d.col === '#d9b27a' ? 'crate' : 'body';
    // 使用命中的真实锚点。爆炸时占格会变，不能拿偏移过的数字位置再去猜受击件。
    const target = d.targetP == null ? null : d.targetP ? B.p : B.e;
    const key = target ? `${d.targetP ? 'p' : 'e'}${kind}${d.r},${d.c}` : `${kind}${Math.round(d.x / C)},${Math.round(d.y / C)}`;
    const m = list.find(n => n.key === key && n.v === v && n.since < 0.35);
    if (m) { m.x = d.x; m.n++; m.since = 0; m.pop = 0; m.popK = 1.2; m.life = Math.max(m.life, DMG_LIFE[m.tier]); return; }
    const tier = dmgTier(v);
    // 向上避开弹着点附近的车顶，让缺口和飞走的残件可见。只在新建数字时采样，不随车追人。
    let y = d.y;
    if (target) SA.V.each(target.v, (cell, r, c, layer) => {
      if (!alive(cell) || r > d.r) return;
      const [x, cy] = modCenter(target, layer, r, c), f = SA.fp(cell);
      if (Math.abs(x - d.x) < C * (1 + f.w / 2)) y = Math.min(y, cy - C * f.h / 2 - 8);
    });
    list.push({ v, n: 1, tier, kind, key, x: d.x, y, ox: 0, oy: 0, rise: 0, age: 0, pop: 0, popK: DMG_POP[tier], since: 0, life: DMG_LIFE[tier], id: dmgSeq++ });
  }
  const dmgStr = (n) => (n.n > 1 ? `${n.v}×${n.n}` : `${n.v}`);
  // 屏幕空间里的方框（逻辑像素 1280 × 720）
  function dmgRect(n) {
    const cam = B.cam, cv = dmgSprite(dmgStr(n), n.tier, n.kind), k = Math.min(1, n.pop / 0.16);
    const u = DMG_U[n.tier] * (1 + (effectsOn() ? n.popK - 1 : 0) * (1 - k) * (1 - k));
    const cx = (n.x - cam.x) * cam.z + n.ox;
    let cy = (n.y - cam.y) * cam.z - n.rise + n.oy - cv.height * DMG_U[n.tier] / 2;
    // 左右仍按受击件定位，只给与准星重叠的伤害数字让位。避让计算和最终绘制共用此框。
    if (B.aimScreen && Math.abs(cx - B.aimScreen[0]) < 40 + cv.width * u / 2) {
      const gap = 38 + cv.height * u / 2;
      if (Math.abs(cy - B.aimScreen[1]) < gap) cy = B.aimScreen[1] - gap;
    }
    return { cx, cy, w: cv.width * u, h: cv.height * u, cv, u };
  }
  function tickDmg(dt) {
    if (feel.lastContact) showContact();
    if (B.dmgShots?.length) {
      for (const shot of B.dmgShots) {
        const value = Math.round(shot.damage);
        // 和合计数字同帧收尾。仅计算本发对目标的实际伤害，脱落和连锁爆炸不参与分级。
        if (shot.heavy && value >= 100) {
          const force = Math.min(1, (value - 100) / 90);
          if (!B.trial.heavyFlow && effectsOn()) jolt(13 + 6 * force, 0.075 + 0.025 * force, 0.235);
          BA?.event('crush', { x: shot.x, force });
        }
        if (value > 0) addDmg(shot, String(value));
      }
      B.dmgShots.length = 0;
    }
    const list = B.dmg;
    if (!list || !list.length) return;
    for (const n of list) {
      n.age += dt; n.pop += dt; n.since += dt; n.life -= dt;
      if (n.since > 0.12) n.rise += DMG_RISE[n.tier] * dt;   // 连射还在打进来时停在弹着点，停火后再往上飘
    }
    // 原地压缩已结束的数字，保留 B.dmg 数组身份，避免每帧 filter 创建新数组。
    let liveCount = 0;
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      if (n.life > 0) list[liveCount++] = n;
    }
    list.length = liveCount;
    // 避让：两两比较，重叠了就沿重叠较少的方向推开（新的挪 70%、旧的挪 30%，每帧两遍，平滑不抖）
    const L = list, R = _dmgRectsBuf;
    R.length = 0;
    for (let i = 0; i < L.length; i++) R.push(dmgRect(L[i]));
    for (let pass = 0; pass < 2; pass++) for (let j = 1; j < R.length; j++) for (let i = 0; i < j; i++) {
      const a = R[i], b = R[j];
      const ox = (a.w + b.w) / 2 + 8 - Math.abs(a.cx - b.cx), oy = (a.h + b.h) / 2 + 3 - Math.abs(a.cy - b.cy);   // 留出间隙：两个数字贴着会读成一个
      if (ox <= 0 || oy <= 0) continue;
      if (ox < oy) {
        const d = b.cx === a.cx ? (L[j].id % 2 ? 1 : -1) : Math.sign(b.cx - a.cx);
        L[j].ox += d * ox * 0.7; b.cx += d * ox * 0.7; L[i].ox -= d * ox * 0.3; a.cx -= d * ox * 0.3;
      } else {
        const d = b.cy === a.cy ? -1 : Math.sign(b.cy - a.cy);
        L[j].oy += d * oy * 0.7; b.cy += d * oy * 0.7; L[i].oy -= d * oy * 0.3; a.cy -= d * oy * 0.3;
      }
    }
    L.forEach((n, i) => { n.ox = clamp(n.ox, -120, 120); n.oy = clamp(n.oy, -140, 10); n.r = R[i]; });   // 挤得再多也不离弹着点太远；往下最多让一点，免得被压到车底下
  }
  function drawDmg() {
    const list = B.dmg;
    if (!list || !list.length) return;
    // 直接画在设备像素上（DPX 可能不是整数）：一个字像素 = 整数个设备像素，块块方正
    dg.setTransform(1, 0, 0, 1, 0, 0);
    dg.imageSmoothingEnabled = false;
    // 复用排序缓冲，保持原数组顺序供下一帧合并和避让使用。
    const drawList = _dmgDrawBuf;
    drawList.length = 0;
    for (let i = 0; i < list.length; i++) drawList.push(list[i]);
    drawList.sort((a, b) => a.tier - b.tier);   // 大伤害压在上面
    for (const n of drawList) {
      const r = n.r || dmgRect(n), u = Math.max(1, Math.round(r.u * DPX));   // 一个字像素取整数个设备像素（弹出时按整数倍缩回）
      const cx = r.cx * DPX, cy = r.cy * DPX;
      const w = r.cv.width * u, h = r.cv.height * u, x = Math.round(cx - w / 2), y = Math.round(cy - h / 2);
      dg.globalAlpha = Math.min(1, n.life / 0.25, effectsOn() ? 0.42 + n.age / 0.1 : 1);
      // 大伤害：出现时一圈短促的迸射线（≥25 四道，≥50 八道），颜色同数字
      if (effectsOn() && n.tier >= 2 && n.age < 0.22) {
        const t = n.age / 0.22, rays = n.tier === 3 ? 8 : 4, sz = Math.max(1, Math.round((n.tier === 3 ? 3 : 2) * DPX));
        const rr = ((n.tier === 3 ? 22 : 16) + t * (n.tier === 3 ? 26 : 16)) * DPX, len = (7 * (1 - t) + 2) * DPX;
        dg.fillStyle = DMG_COL[n.kind][n.tier];
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * Math.PI * 2 + Math.PI / rays, ca = Math.cos(a), sa = Math.sin(a);
          for (let s = 0; s < len; s += sz) dg.fillRect(Math.round(cx + ca * (rr + s) * 1.4 - sz / 2), Math.round(cy + sa * (rr + s) - sz / 2), sz, sz);
        }
      }
      dg.drawImage(r.cv, x, y, w, h);
    }
    dg.globalAlpha = 1;
  }

  // 飘字：像素字体只有数字和几个字母，其余（"弹开""投降"等中文）在叠加层用矢量字画成小铭牌
  const PIXEL_TEXT = /^[0-9MIS!-]*$/;
  function fxLabels() {
    g.font = 'bold 13px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const tx of B.texts) {
      if (PIXEL_TEXT.test(tx.str)) continue;
      const age = (tx.max || 0.9) - tx.life, pop = age < 0.08 ? 1.35 - age * 4.4 : 1;
      const w = Math.ceil(g.measureText(tx.str).width) + 10, h = 18;
      g.save();
      g.translate(Math.round(tx.x), Math.round(tx.y)); g.scale(pop, pop);
      g.globalAlpha = Math.min(1, tx.life * 3);
      g.fillStyle = 'rgba(7,8,12,0.85)'; g.fillRect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2);
      g.strokeStyle = tx.plaque || tx.col; g.lineWidth = 1; g.strokeRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1);
      g.fillStyle = P.black; g.fillText(tx.str, 1, 2);
      g.fillStyle = tx.plaque ? P.white : tx.col; g.fillText(tx.str, 0, 1);
      g.restore();
    }
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }
  // 瞄准高亮：整格白色闪烁 + 白描边，侧炮和普通模块一样，不分颜色
  const hlC = document.createElement('canvas');
  hlC.width = K.ART + 8; hlC.height = K.ART + 8;
  // lx, ly：模块在整车画布里的左上角；w, h：模块像素大小；dx, dy：画到哪（当前坐标系）
  function highlight(cvs, lx, ly, w, h, dx, dy, hit, angle = 0) {
    // 蒙版按实物占格扩展。只增长一次，受击与瞄准交替时不反复分配画布。
    if (hlC.width < w + 8) hlC.width = w + 8;
    if (hlC.height < h + 8) hlC.height = h + 8;
    lx += cvs.originX || 0;
    ly += cvs.originY || 0;
    const x = hlC.getContext('2d');
    x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, hlC.width, hlC.height);
    if (angle) {
      // 整车画布里的铲斗已经上抬。先反转回原占格取蒙版，避免裁掉前缘，再连同瞄准框转回去。
      x.save(); x.translate(4, 4 + h / 2); x.rotate(angle);
      x.drawImage(cvs, -lx, -ly - h / 2); x.restore();
      g.save(); g.translate(dx, dy + h / 2); g.rotate(-angle); g.translate(-dx, -dy - h / 2);
    } else x.drawImage(cvs, lx - 4, ly - 4, w + 8, h + 8, 0, 0, w + 8, h + 8);
    x.globalCompositeOperation = 'source-atop';
    if (hit && B.trial?.steelImpact) {
      // 车体画布的前缘始终在右侧，敌车随整车镜像。只照亮迎弹面，保留后方的铆钉和板缝。
      const r = Math.min(w, h) * 0.91;
      x.drawImage(feel.gas.glow, 4 + w * 0.83 - r, 4 + h / 2 - r, 2 * r, 2 * r);
    } else {
      const rem = hit ? hit.until - B.t - feel.tail : 0;
      const pureWhite = hit && rem > 0.082; // 受击前 1~2 帧（~48ms）清脆纯白闪烁
      x.fillStyle = !hit || pureWhite ? '#ffffff' : hit.armor === 'through' ? '#a1ebff' : '#ffdda3';
      x.fillRect(0, 0, w + 8, h + 8);
    }
    if (hit) {
      // 受击蒙版裁在真实像素内：首两帧高亮纯白闪，随后快速柔和淡出
      const rem = clamp((hit.until - B.t - feel.tail) / 0.13, 0, 1);
      g.globalAlpha = rem > 0.63 ? 0.92 : Math.min(0.88, 0.34 + hit.damage / 50) * (rem / 0.63);
      g.drawImage(hlC, 4, 4, w, h, dx, dy, w, h); g.globalAlpha = 1;
      if (angle) g.restore();
      return;
    }
    const pulse = 0.5 + 0.5 * Math.sin(B.t * 10);
    g.globalAlpha = 0.3 + 0.45 * pulse; g.drawImage(hlC, 0, 0, w + 8, h + 8, dx - 4, dy - 4, w + 8, h + 8); g.globalAlpha = 1;
    g.lineWidth = 2; g.strokeStyle = `rgba(255,255,255,${0.55 + 0.45 * pulse})`; g.strokeRect(dx - 1, dy - 1, w + 2, h + 2);
    if (angle) g.restore();
  }

  // 车身画布按整数倍 n 最近邻放大（每辆车一张缓存画布），再缩回 1/n 用双线性画：旋转也不会出现像素台阶
  const upV = new WeakMap();
  function upscaled(key, src, n) {
    if (n <= 1) return src;
    let c = upV.get(key);
    if (!c) { c = document.createElement('canvas'); upV.set(key, c); }
    if (c.width !== src.width * n || c.height !== src.height * n) { c.width = src.width * n; c.height = src.height * n; }
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    x.clearRect(0, 0, c.width, c.height);
    x.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  function blit(key, src, dx, dy, n) {
    if (n <= 1) { g.drawImage(src, dx, dy); return; }
    g.drawImage(upscaled(key, src, n), dx, dy, src.width, src.height);
  }

  // ---------- 投降：车顶伸出旗杆、升起白旗 ----------
  // 规则层给出锚点（残存模块最高顶边中点，世界坐标）和两段进度；画面只读不写。
  // 旗杆 2px 暗铁 + 黄铜杆头，底下一块卡座；白旗朝车尾方向飘（敌车车尾在右），逐列正弦起伏，暗列做褶皱
  const easeOut = (k) => 1 - (1 - k) * (1 - k);
  // 前三场保留原来的单人白旗演出；多人车组在任意关卡举白旗时跳下斗嘴；驾驶舱被打爆时阶段性跳下对应数量车员逃跑。
  // 巨炮终结彩蛋使用序战镜像残骸演出，不叠加普通跳车逃跑。
  const ESCAPE_CAT_BY_KEY = {
    battle_escape_c21: 'any', battle_escape_c22: 'solo', battle_escape_c23: 'crew',
    battle_escape_c24: 'any', battle_escape_c25: 'crew', battle_escape_c26: 'any',
    battle_escape_c27: 'crew', battle_escape_c28: 'any', battle_escape_c29: 'any',
    battle_escape_c30: 'poor', battle_escape_c31: 'poor', battle_escape_c32: 'poor',
    battle_escape_c33: 'poor', battle_escape_c34: 'solo', battle_escape_c35: 'poor',
    battle_escape_c36: 'poor', battle_escape_c37: 'poor', battle_escape_c38: 'poor',
    battle_escape_c39: 'poor', battle_escape_c40: 'any', battle_escape_c41: 'any',
    battle_escape_c42: 'noble', battle_escape_c43: 'any', battle_escape_c44: 'noble',
    battle_escape_c45: 'noble', battle_escape_c46: 'noble', battle_escape_c47: 'noble',
    battle_escape_c48: 'noble', battle_escape_c49: 'noble', battle_escape_c50: 'crew',
    battle_escape_c51: 'any', battle_escape_c52: 'any', battle_escape_c53: 'crew',
    battle_escape_c54: 'crew', battle_escape_c55: 'any', battle_escape_c56: 'friendly',
    battle_escape_c57: 'solo', battle_escape_c58: 'any', battle_escape_c59: 'solo',
    battle_escape_c60: 'solo',
  };
  const NOBLE_PILOTS = new Set(['wode', 'harr', 'isabella', 'martha', 'vic', 'whit']);
  const BANTER_PREFERRED = ['battle_escape_c50', 'battle_escape_c54', 'battle_escape_c23', 'battle_escape_c27', 'battle_escape_c53', 'battle_escape_c25'];

  // 每场首次需要时一次性采样敌方车辆与车手画像，避免逐帧扫描模块。
  function enemyEscapeProfile() {
    if (feel?.enemyProfile) return feel.enemyProfile;
    const e = B?.e;
    if (!e) return { value: 0, maxMt: 1, drivers: 1, cockpits: 1, multiCar: false, pilot: null, isPoor: false, isNoble: false, isCrew: false, isSolo: true, isFriendly: false, hasRef: true, hasBeard: false, hasHair: false };
    const snap = e.respawnVehicle || e.v;
    let value = 0, maxMt = 1, drivers = 0, cockpits = 0;
    SA.V.each(snap, cell => {
      value += SA.cellValue ? SA.cellValue(cell) : 0;
      maxMt = Math.max(maxMt, cell.mt || 1);
      if (SA.isCockpit(cell.id)) {
        cockpits++;
        drivers += Math.max(1, SA.driversOf ? SA.driversOf(cell.id) : 1);
      }
    });
    if (!drivers) drivers = Math.max(1, e.drivers || 1);
    const pilot = SA.Coal?.pilotOf ? SA.Coal.pilotOf(e.v) : null;
    const accIds = new Set((pilot?.acc || []).map(a => a[0]));
    const hasBeard = accIds.has('walrus') || accIds.has('handlebar') || accIds.has('beard');
    const hasHair = !!pilot?.wig;
    const multiCar = (B.enemies?.length || 1) > 1;
    const name = e.name || '';
    const nobleName = /公爵|女王|皇家|贵族|绅士|圣堂|寿辰|爵/.test(name);
    const noblePilot = !!(pilot && NOBLE_PILOTS.has(pilot.id));
    const isPoor = !noblePilot && !nobleName && value <= 2000 && maxMt <= 2;
    const isNoble = !isPoor && (value >= 6000 || maxMt >= 5 || nobleName || noblePilot);
    const isCrew = drivers >= 2 || multiCar;
    const isSolo = drivers <= 1 && !multiCar;
    const isFriendly = B.opts.mode === 'friendly' || !!B.opts.replay;
    const hasRef = B.opts.mode !== 'side';
    const prof = { value, maxMt, drivers, cockpits, multiCar, pilot, isPoor, isNoble, isCrew, isSolo, isFriendly, hasRef, hasBeard, hasHair };
    if (feel) feel.enemyProfile = prof;
    return prof;
  }

  function escapeKeyAllowed(key, prof) {
    const cat = ESCAPE_CAT_BY_KEY[key] || 'any';
    if (cat === 'poor') return prof.isPoor;
    if (cat === 'noble') {
      if (key === 'battle_escape_c44') return prof.isNoble || prof.hasBeard;
      if (key === 'battle_escape_c46') return prof.isNoble || prof.hasHair;
      return prof.isNoble;
    }
    if (cat === 'crew') return prof.isCrew;
    if (cat === 'solo') return prof.isSolo;
    if (cat === 'friendly') return prof.isFriendly;
    if (key === 'battle_escape_c58') return prof.hasRef;
    return true;
  }

  let recentEscapes = [];
  function pickEscapeCry(opts = {}) {
    const msgs = SA.Config.get('ui')?.messages || {};
    const prof = enemyEscapeProfile();
    const exclude = opts.exclude instanceof Set ? opts.exclude : new Set(opts.exclude ? [opts.exclude] : []);
    const allKeys = Object.keys(msgs).filter(k => k.startsWith('battle_escape_') && String(msgs[k] || '').trim() && !exclude.has(k) && escapeKeyAllowed(k, prof));
    if (!allKeys.length) return null;
    const pickFrom = pool => {
      if (!pool.length) return null;
      const fresh = pool.filter(k => !recentEscapes.includes(k));
      const list = fresh.length ? fresh : pool;
      const key = list[Math.floor(Math.random() * list.length)];
      recentEscapes.push(key);
      if (recentEscapes.length > 12) recentEscapes.shift();
      return { key, text: SA.Config.text(key) };
    };
    if (opts.banter) {
      const preferred = BANTER_PREFERRED.filter(k => allKeys.includes(k));
      const crewOrTrait = allKeys.filter(k => (ESCAPE_CAT_BY_KEY[k] || 'any') !== 'any');
      return pickFrom(preferred) || pickFrom(crewOrTrait) || pickFrom(allKeys);
    }
    const special = allKeys.filter(k => (ESCAPE_CAT_BY_KEY[k] || 'any') !== 'any');
    const general = allKeys.filter(k => (ESCAPE_CAT_BY_KEY[k] || 'any') === 'any');
    if (special.length && (!general.length || Math.random() < 0.76)) return pickFrom(special);
    return pickFrom(general.length ? general : allKeys);
  }

  function liveEnemyDrivers() {
    if (!B?.e?.v) return 0;
    let n = 0;
    SA.V.each(B.e.v, cell => {
      if (SA.isCockpit(cell.id) && cell.hp > 0) n += Math.max(1, SA.driversOf ? SA.driversOf(cell.id) : 1);
    });
    return n;
  }

  const cabBurst = () => B.e?.dead && !B.e.cockpits && B.e.exitSeat && !B.opening && !B.giantFinisher && (!B.trial || B.opts.friendlyId);
  function opponentLeaving(sur) {
    if (B.giantFinisher || B.opening) return false;
    const escaped = !!(B?.e && feel?.cabEscaped?.has(B.e));
    if (cabBurst()) return !escaped;
    if (!sur || sur.side === 'p') return false;
    if (feel?.opponentExit) return true;
    const liveDrivers = liveEnemyDrivers();
    if (liveDrivers <= 0 && escaped) return false;
    if (liveDrivers >= 2) return true;
    return !escaped && B.opts.mode === 'campaign' && /^0,[012]$/.test(B.opts.storyKey || B.opts.stageKey);
  }

  function drawSpeechBubble(x, y, text, alpha, unit) {
    if (!text || alpha <= 0.01) return;
    g.save();
    g.translate(x, Math.max(B.cam.y + 38 * unit, y));
    g.scale(unit, unit);
    g.globalAlpha = clamp(alpha, 0, 1);
    g.font = 'bold 17px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.ceil(g.measureText(text).width / 2) + 10;
    const cx = clamp(0, (B.cam.x - x) / unit + w + 4, (B.cam.x + W / B.cam.z - x) / unit - w - 4);
    g.fillStyle = '#261909'; g.fillRect(cx - w, -35, w * 2, 29);
    g.fillRect(-5, -7, 10, 5); g.fillRect(-3, -2, 6, 3);
    g.fillStyle = '#fff2ce'; g.fillRect(cx - w + 2, -33, w * 2 - 4, 25); g.fillRect(-3, -8, 6, 4);
    g.fillStyle = '#321a0e'; g.fillText(text, cx, -20);
    g.restore();
  }

  // 阶段性多车员跳车：打爆敌方任意一座驾驶舱，立刻按座舱人数跳出对应数量小人飞快跑出场外。
  function spawnCockpitEscapers(data) {
    if (!feel || !B?.e || !SA.Coal) return;
    feel.escapers ||= [];
    const count = Math.max(1, SA.driversOf ? SA.driversOf(data.id) : 1);
    const now = performance.now() / 1000;
    const x0 = Number.isFinite(data.x) ? data.x : (B.e.exitSeat?.[0] ?? B.e.x + VW / 2);
    const y0 = Number.isFinite(data.y) ? data.y : (B.e.exitSeat?.[1] ?? GROUND - 40);
    const dir = B.cam.x + W / B.cam.z - x0 > 120 ? 1 : -1;
    const isLastCab = !B.e.cockpits;
    const usedKeys = new Set();
    for (let i = 0; i < count; i++) {
      const seq = (feel.escSeq = (feel.escSeq || 0) + 1);
      const pilot = (isLastCab && i === 0)
        ? SA.Coal.pilotOf(B.e.v)
        : SA.Coal.crew(`${B.e.v.name || 'foe'}-cab-${seq}`);
      let cry = null;
      if (i === 0 || (count >= 4 && i === 2)) {
        const picked = pickEscapeCry({ exclude: usedKeys });
        if (picked) { usedKeys.add(picked.key); cry = picked.text; }
      }
      const jump = SA.Coal.draw(pilot, { size: 'scene', pose: 'cheer', expr: 'panic', look: dir, item: false });
      const run = SA.Coal.draw(pilot, { size: 'scene', pose: 'duck', expr: 'panic', look: dir, item: false });
      feel.escapers.push({
        x0: x0 + (i - (count - 1) / 2) * 8,
        y0: y0 - (i % 2) * 5,
        dir,
        at: now + i * 0.09,
        jumpDur: 0.44 + (i % 3) * 0.05,
        jumpDist: 44 + (i % 4) * 14,
        arcH: 46 + (i % 3) * 12,
        speed: 195 + (i % 4) * 26,
        cry,
        cryDelay: i === 2 ? 0.22 : 0,
        jump,
        run,
      });
    }
  }

  function drawCockpitEscapers() {
    const list = feel?.escapers;
    if (!list?.length) return;
    const now = performance.now() / 1000;
    const leftBound = B.cam.x - 90, rightBound = B.cam.x + W / B.cam.z + 90;
    const size = clamp(.7 * hud.heatUnit / B.cam.z, 1, 2.2);
    const unit = Math.max(1, hud.heatUnit * .85) / B.cam.z;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i], t = now - e.at;
      if (t < 0) continue;
      const jump = clamp(t / e.jumpDur, 0, 1);
      const runT = Math.max(0, t - e.jumpDur);
      const x = e.x0 + e.dir * (jump * e.jumpDist + runT * e.speed);
      if (x < leftBound || x > rightBound || t > 6.5) {
        list.splice(i, 1);
        continue;
      }
      const ground = groundAt(x);
      const stride = runT > 0 ? Math.abs(Math.sin(runT * Math.PI * 6.5)) : 0;
      const y = e.y0 + (ground - 13 * size - e.y0) * jump - 4 * jump * (1 - jump) * e.arcH - 6 * stride;
      const frame = jump < 1 ? e.jump : e.run;
      g.save();
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(Math.round(x) - 11, Math.round(ground) - 3, 22, 3);
      g.translate(Math.round(x), Math.round(y));
      g.scale(size, size);
      g.rotate(e.dir * (jump < 1 ? 0.24 : stride * 0.2));
      g.drawImage(frame, -28, -34);
      g.restore();
      if (e.cry) {
        const ct = t - e.cryDelay;
        if (ct >= 0 && ct < 1.85) {
          drawSpeechBubble(x, y - 27 * size - 6 * Math.min(ct, 1.1) * unit, e.cry, (1.85 - ct) / .25, unit);
        }
      }
    }
  }

  function drawOpponentExit(sur) {
    // 投降时战斗时钟会冻结，用白旗出现后的墙钟驱动画面，不额外延长结算或改变判定。
    const now = performance.now() / 1000;
    const prof = enemyEscapeProfile();
    if (!feel.opponentExit) {
      let seat = B.e.exitSeat;
      SA.V.each(B.e.v, (cell, r, c, layer) => {
        if (!seat && SA.isCockpit(cell.id)) seat = modCenter(B.e, layer, r, c);
      });
      const [x, y] = seat || [sur.anchor.x, sur.anchor.y];
      const dir = B.cam.x + W / B.cam.z - x > 180 ? 1 : -1;
      const pilot = SA.Coal.pilotOf(B.e.v);
      const burst = cabBurst();
      const liveDrivers = liveEnemyDrivers();
      if (!burst && liveDrivers >= 2) {
        // 多人驾驶舱举白旗：跳下两名车员面对面互相甩锅斗嘴（4人以上其余同伴顺带抱头溜走）。
        const mate = SA.Coal.crew(`${B.e.v.name || 'foe'}-mate`);
        const first = pickEscapeCry({ banter: true });
        const second = pickEscapeCry({ banter: true, exclude: first?.key });
        const mkFrames = (ch, faceDir) => ({
          jump: SA.Coal.draw(ch, { size: 'scene', pose: 'cheer', expr: 'panic', look: dir, item: false }),
          argue: SA.Coal.draw(ch, { size: 'scene', pose: 'point', expr: 'panic', look: faceDir, item: false }),
          sulk: SA.Coal.draw(ch, { size: 'scene', pose: 'hold', expr: 'sad', look: faceDir, item: false }),
          idle: SA.Coal.draw(ch, { size: 'scene', pose: 'idle', expr: 'sad', look: faceDir, item: false }),
        });
        const centerX = clamp(x + dir * 74, B.cam.x + 64, B.cam.x + W / B.cam.z - 64);
        feel.opponentExit = {
          mode: 'banter', x, y, dir, at: now,
          a: { tx: centerX - 27, cry: first?.text || null, ...mkFrames(pilot, 1) },
          b: { tx: centerX + 27, cry: second?.text || null, ...mkFrames(mate, -1) },
        };
        if (liveDrivers >= 4) {
          spawnCockpitEscapers({ id: 'cockpit_pair', x: x + dir * 10, y });
        }
      } else {
        const picked = burst ? pickEscapeCry() : null;
        const cry = picked?.text || null;
        const pose = (p, expr) => SA.Coal.draw(pilot, { size: 'scene', pose: p, expr, look: dir, item: cry ? false : undefined });
        feel.opponentExit = { mode: 'solo', x, y, dir, at: now, cry, jump: pose('cheer', 'panic'),
          run: cry ? pose('duck', 'panic') : pose('hold', 'sad'), rest: pose('idle', 'sad') };
      }
    }
    const exit = feel.opponentExit, t = now - exit.at;
    const unit = Math.max(1, hud.heatUnit * .85) / B.cam.z;
    if (exit.mode === 'banter') {
      const size = clamp(.66 * hud.heatUnit / B.cam.z, 1, 1.9);
      const drawMate = (m, delay, turnStart, turnEnd, faceDir) => {
        const mt = Math.max(0, t - delay);
        const jump = clamp(mt / 0.52, 0, 1);
        const mx = exit.x + (m.tx - exit.x) * jump;
        const ground = groundAt(mx);
        const talking = t >= turnStart && t < turnEnd;
        const hop = talking ? Math.abs(Math.sin((t - turnStart) * Math.PI * 5.2)) * 5 : 0;
        const my = exit.y + (ground - 13 * size - exit.y) * jump - 4 * jump * (1 - jump) * 48 - hop;
        const frame = jump < 1 ? m.jump : talking ? m.argue : (t >= turnEnd ? m.sulk : m.idle);
        g.save();
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect(Math.round(mx) - 10, Math.round(ground) - 3, 20, 3);
        g.translate(Math.round(mx), Math.round(my));
        g.scale(size, size);
        g.rotate(jump < 1 ? exit.dir * 0.2 : talking ? faceDir * Math.sin((t - turnStart) * 24) * 0.14 : 0);
        g.drawImage(frame, -28, -34);
        g.restore();
        if (m.cry && talking) {
          const left = turnEnd - t;
          drawSpeechBubble(mx, my - 28 * size - 4 * unit, m.cry, Math.min((t - turnStart) / 0.14, left / 0.24, 1), unit);
        }
      };
      drawMate(exit.a, 0, 0.62, 2.25, 1);
      drawMate(exit.b, 0.12, 2.05, 3.85, -1);
      return;
    }
    const jump = clamp(t / 0.62, 0, 1), run = clamp((t - 0.62) / 1.3, 0, 1);
    const size = exit.cry ? clamp(.7 * hud.heatUnit / B.cam.z, 1, 2.4) : 1;
    const x = clamp(exit.x + exit.dir * (jump * 67 + run * 136), B.cam.x + 22 * size, B.cam.x + W / B.cam.z - 22 * size);
    const ground = groundAt(x), stride = Math.abs(Math.sin(run * Math.PI * 7));
    const y = exit.y + (ground - 13 * size - exit.y) * jump - 4 * jump * (1 - jump) * 58 - 5 * stride;
    const frame = jump < 1 ? exit.jump : run < 1 ? exit.run : exit.rest;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(Math.round(x) - 11, Math.round(ground) - 3, 22, 3);
    g.translate(Math.round(x), Math.round(y));
    g.scale(size, size);
    g.rotate(exit.dir * (jump < 1 ? 0.22 : stride * 0.18));
    g.drawImage(frame, -28, -34);
    g.restore();
    if (exit.cry && t < 1.85) {
      drawSpeechBubble(x, y - 27 * size - 6 * Math.min(t, 1.15) * unit, exit.cry, (1.85 - t) / .25, unit);
    }
  }

  function drawWhiteFlag(sur) {
    const a = sur.anchor;
    if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.y)) return;
    const side = sur.side === 'p' ? B.p : B.e, key = sur.side === 'p' ? 'p' : 'e';
    B.flagX0 ||= {};
    if (B.flagX0[key] == null) B.flagX0[key] = side.x;
    const x = Math.round(a.x + (B.trial?.arenaShow ? 0 : side.x - B.flagX0[key])), y0 = Math.round(a.y);
    const POLE = 58, len = Math.round(POLE * easeOut(sur.poleProgress));
    if (len <= 0) return;
    const top = y0 - len, wall = performance.now() / 1000;
    g.fillStyle = P.black; g.fillRect(x - 4, y0 - 4, 9, 5);                 // 卡座
    g.fillStyle = P.iron[2]; g.fillRect(x - 3, y0 - 3, 7, 3);
    g.fillStyle = P.black; g.fillRect(x - 1, top, 4, len);                  // 旗杆（黑边）
    g.fillStyle = P.iron[3]; g.fillRect(x, top, 1, len - 3);
    g.fillStyle = P.iron[1]; g.fillRect(x + 1, top, 1, len - 3);
    g.fillStyle = P.black; g.fillRect(x - 2, top - 4, 6, 5);                // 黄铜杆头
    g.fillStyle = P.brass[2]; g.fillRect(x - 1, top - 3, 4, 3);
    g.fillStyle = P.brass[3]; g.fillRect(x - 1, top - 3, 2, 1);
    const fk = easeOut(sur.flagProgress);
    if (fk <= 0) return;
    const FW = Math.round(14 + 12 * fk), FH = 15;
    const fy = Math.round((y0 - 6 - FH) + ((top + 1) - (y0 - 6 - FH)) * fk);   // 从杆底升到杆顶
    const amp = 0.6 + 1.6 * fk;
    for (let i = 0; i < FW; i++) {
      const k = i / FW, dy = Math.round(Math.sin(wall * 7 - i * 0.45) * amp * k);
      const hgt = FH - Math.round(k * 3);                                  // 旗尾略收
      const shade = Math.sin(wall * 7 - i * 0.45 + 1.2) > 0.55;
      g.fillStyle = P.black; g.fillRect(x + 2 + i, fy + dy - 1, 1, hgt + 2);
      g.fillStyle = shade ? P.iron[4] : P.white; g.fillRect(x + 2 + i, fy + dy, 1, hgt);
    }
    g.fillStyle = P.black; g.fillRect(x + 2 + FW, fy + Math.round(Math.sin(wall * 7 - FW * 0.45) * amp) - 1, 1, FH - 1);
  }
  // 升白旗时：整屏压暗（烟火、背景人物、伤害数字、准星都压下去），对方的车原样画回来，白旗画在最上面——什么都挡不住它。
  // 压暗跟着升旗进度淡入；画在设备分辨率的叠加层上（世界变换和车那一层一样）
  function flagSpotlight(sur, ec, Z) {
    const k = Math.min(1, sur.poleProgress * 2 + sur.flagProgress);
    dg.setTransform(1, 0, 0, 1, 0, 0);
    dg.fillStyle = `rgba(8,8,14,${(0.62 * k).toFixed(3)})`; dg.fillRect(0, 0, cv.width, cv.height);
    dg.setTransform(Z, 0, 0, Z, -B.cam.x * Z, -B.cam.y * Z);
    g = dg;
    drawVehicle(B.e, ec, null, Z);
    drawWhiteFlag(sur);
  }
  // 主动投降由明确的接受操作确认，留场快进另外处理。
  function acceptBattleResult() {
    if (!B || B.done || B.opening || B.trial || B.headless) return false;
    if (B.ending) return false;
    if (!['raising', 'asked', 'refused'].includes(B.surrender)) return false;
    if (B.surrender === 'raising') api.skipSurrenderAnimation();
    return api.acceptSurrender();
  }
  // 首次新点击只记录意图，短时间内再次点击才快进，避免收尾开火误跳退场。
  function skipResultClick(e) {
    if (!B?.ending || B.done || B.opening || B.trial || e.button !== 0) return false;
    const now = performance.now(), previous = feel.resultClick;
    feel.resultClick = now;
    if (previous != null && now - previous <= 450) api.skipResult();
    e.preventDefault();
    return true;
  }
  // 白旗与胜利留场一直复用右下角操作位。提示在顶部中央静止显示，不使用闪烁或悬停代接受。
  function updateSurrenderAction() {
    if (!hud.dash || B.trial || B.opening) return;
    const offer = !B.ending && ['raising', 'asked'].includes(B.surrender), victory = !!B.victoryFlag || !!B.giantFinisher;
    // 接受牌替代计时器和两侧车名，窄屏不叠字。切枪教学不能盖住胜负动画。
    if (hud.top) hud.top.style.display = offer || victory ? 'none' : '';
    if ((offer || B.ending) && hud.switchLesson) clearWeaponLesson();
    if (hud.retreat) hud.retreat.style.display = offer || B.ending ? 'none' : '';
    // 开火后收起键帽，受降和撤退并列保留。空格恢复射击，避免追击时误接白旗。
    if ((offer || (!B.ending && B.surrender === 'refused')) && !B.done) {
      if (!hud.accept) {
        hud.accept = PXI().btn(SA.Config.text('battle_view_accept_button'), { onclick: acceptBattleResult });
        if (hud.retreat) hud.retreat.after(hud.accept);
        else hud.dash.append(hud.accept);
      }
      if (!offer) {
        hud.acceptHint?.remove(); hud.acceptHint = null;
      } else if (!hud.acceptHint) {
        const refuseHint = SA.Config.text('battle_view_fire_refuses');
        hud.acceptHint = h('span', { class: 'bt-plate px-sk px-sk-iron', role: 'status',
          'aria-label': `${SA.Config.text('battle_view_accept_button')} · ${refuseHint}`,
          style: 'position:absolute;left:50%;top:8px;transform:translateX(-50%);z-index:6;max-width:90%;display:flex;align-items:center;gap:10px;pointer-events:none' },
          h('span', { 'aria-hidden': 'true', style: 'color:#f5eee0;font-size:26px;text-shadow:1px 1px #151b21' }, '⚑'),
          // 空格符在部分字体落到基线以下。直接画出横长的键帽和居中的凹槽，避免被下边框吃掉。
          ...(!touchUI ? ['Enter', 'Space'].map(key => h('kbd', { 'aria-hidden': 'true', 'data-key': key,
            style: 'display:inline-grid;place-items:center;height:34px;padding:0 10px;border:2px solid #bba47c;border-bottom-width:5px;border-radius:3px;background:#242c33;color:#fff4db;font:24px/1 monospace' },
            key === 'Enter' ? '↵' : h('span', { style: 'width:42px;height:9px;border:3px solid currentColor;border-top:0' }))) : []),
          h('span', { style: 'font-size:13px;color:#ffe1a3;white-space:nowrap' }, refuseHint));
        hud.stage.append(hud.acceptHint);
      }
    } else {
      hud.accept?.remove(); hud.accept = null;
      hud.acceptHint?.remove(); hud.acceptHint = null;
    }
  }
  // 四道短斜线只闪一次。实战缩到一格内，试驾与序战保持原准星尺寸。
  function hitCross(mark, x, y, left, scale) {
    const k = Math.min(1, left / 0.14), a = (7 + 4 * k) * scale, b = a + (mark.broken ? 9 : 5) * scale;
    g.save(); g.translate(x, y); g.globalAlpha *= k;
    for (let i = 0; i < 4; i++) {
      g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(a, a); g.lineTo(b, b);
      g.lineWidth = 4; g.strokeStyle = P.black; g.stroke();
      g.lineWidth = 2; g.strokeStyle = mark.broken ? '#ff9a54' : mark.through ? '#8be9f2' : P.white; g.stroke();
    }
    g.restore();
  }

  // 直接沿用敌车的镜像、坡度、悬挂和后坐变换。短刻度贴在受击件内沿，亮段为剩余耐久，
  // 橙段为刚扣除的部分。与上方整发合计数字分开，准星瞄准的另一件依旧读自己的耐久。
  function drawHitParts(lp, py, car, bucket) {
    const now = B.t + feel.tail, own = isP(car);
    for (const [cell, hit] of hud.hits) {
      if (hit.car !== car) continue;
      const age = now - hit.at, life = hit.broken ? 0.24 : hit.frame ? 0.95 : 0.78;
      const gone = hit.frame ? car.occ[hit.r]?.[hit.c]?.cell !== cell : !hit.broken && !alive(cell);
      if (age >= life || gone) { hud.hits.delete(cell); continue; }
      const f = SA.fp(cell), w = f.w * C, h = f.h * C;
      const x = PADX + hit.c * C - lp + w / 2, y = hit.r * C - py;
      // 耐久刻度贴着铲斗底边，沿用车架的镜像方向。
      const hinged = !hit.broken && bucket?.angle && bucket.cell === cell;
      if (hinged) {
        g.save(); g.translate(x - w / 2, y + h / 2); g.rotate(-bucket.angle); g.translate(w / 2 - x, -y - h / 2);
      }
      const left = (hit.broken ? 0.24 : 0.14) - age;
      if (left > 0 && !hit.frame && !own) hitCross(hit, x, y + h / 2, left, 0.55);
      if (hit.broken) continue;
      const n = Math.min(w - 4, 42), edge = x + n / 2, bottom = y + h - 3;
      const hp = Math.max(1, Math.round(n * hit.hp / hit.max));
      const old = Math.min(n, Math.max(hp + 1, Math.round(n * (hit.hp + hit.loss) / hit.max)));
      g.save();
      g.globalAlpha *= Math.min(1, (life - age) / 0.17);
      g.fillStyle = '#120e0e'; g.fillRect(edge - n - 1, bottom - 2, n + 2, 5);
      g.fillStyle = '#ff8654'; g.fillRect(edge - old, bottom - 1, old, 3);
      g.fillStyle = hit.frame ? '#ffcb67' : '#a2ecf0'; g.fillRect(edge - hp, bottom - 1, hp, 3);
      g.restore();
      if (hinged) g.restore();
    }
  }

  // 常态侧视沿用悬挂精灵、受击位置和炮管后坐。局部坐标已经朝向车头。
  function drawVehicleSide(s, cvs, hl, lp, py, n) {
    const shakeBody = !s.support && effectsOn();
    const w = B.trial?.originalView || !effectsOn() ? s.anim.body.x : clamp(s.anim.body.x * 1.45, -4.5, 4.5);
    // 车头受力后沿各自悬挂回摆，质量小的一侧行程大。只偏转画面，弹道和接触位置不动。
    const pulse = feel.jolt;
    if (pulse?.crash && shakeBody) {
      const t = B.t + feel.tail - pulse.at, other = isP(s) ? B.e : B.p;
      const recoil = pulse.push * other.mass / (s.mass + other.mass) * Math.sin(31 * t) * (1 - t / pulse.settle) ** 2;
      g.translate(-0.26 * recoil, 0);
      g.rotate(-0.004 * recoil);
    }
    if (!s.support) {
      const fireKick = effectsOn() ? -(s._fireRecoil || 0) : 0;
      g.translate(w + fireKick, 0);
      if (!s.tip) g.rotate(clamp((w + fireKick * 0.75) * 0.013, -0.075, 0.075));
    }
    if (s.support && effectsOn() && s._bumpUntil > B.t) g.translate(clamp(w, -2, 2), 0);
    if (feel.landscape?.plates) {
      // 固定正侧片已经包含钢背板，俯视顶盖与斜向端板仅供旧的厚度比稿使用。
      g.imageSmoothingEnabled = false;
    } else if (B.trial?.scenery?.deck && !s.dead && s.frame) {
      SA.TurnView.drawShell(g, s, lp);
    } else if (!B.opening && !B.trial?.originalView && !s.dead && perfTier() < 2) {
      feel.depth.drawHull(g, s, cvs, lp, py);
    }
    const imageX = -lp - (cvs.originX || 0);
    const imageY = -py - (cvs.originY || 0);
    if (feel.landscape?.plates) g.drawImage(cvs.detail, imageX, imageY, cvs.width, cvs.height);
    else blit(s, cvs, imageX, imageY, n);
    // 与压轴车共用侧画的坐标系、水线和前后遮挡。转身及候场时不在空处遗留一副舱壳。
    if (s === B.e && s.boss && !s.reserve && !s.dead && !B.opening) {
      if (!s.bossShieldBroken) drawBossCockpitShield(s, lp, py);
      if (s.heat > s.heatMax * T.HEAT_ALERT && !s.surrendered && effectsOn()) drawBossHeat(s, lp, py);
    }
    // 被浇熄的独立炉膛覆为湿煤色，炉门边框与栅条仍清楚，另一座锅炉保持原火色。
    SA.V.each(s.v, (cell, r, c) => {
      if (!alive(cell) || !(cell.quench > 0) || !M[cell.id].supply) return;
      const f = SA.fp(cell), x = PADX + c * C - lp, y = r * C - py;
      const left = Math.round(f.w * C * 0.23), right = Math.round(f.w * C * 0.77);
      const top = Math.round(f.h * C * 0.38), bottom = Math.round(f.h * C * 0.82);
      g.fillStyle = P.dark[1];
      for (let yy = top; yy < bottom; yy++) for (let xx = left; xx < right; xx++) {
        if ((xx - left) % 5 === 0 || (yy - top) % 11 === 0) continue;
        g.fillRect(x + xx, y + yy, 1, 1);
      }
      g.fillStyle = P.water[2];
      for (let i = 0; i < 3; i++) g.fillRect(x + left + i * Math.max(2, Math.floor((right - left) / 3)), y + bottom + 1, 1, 2);
    });
    if (B.opening && s === B.e && !B.opening.fired) {
      const gun = s.weapons.find(w => w.cell.id === 'cannon_giant');
      const age = B.opening.pinned ? B.t - B.opening.pinned : 0;
      SA.SPR.giantLoader(g, PADX + gun.c * C - lp, gun.r * C - py, barrel(s, gun), age);
    } else if (!B.trial?.originalView) {
      for (const gun of s.weapons) {
        if (gun.cell.id !== 'cannon_giant' || gun.blocked || !(s.timers[gun.key] > 0)) continue;
        const age = SA.Battle.reloadProgress(s, gun) * 4.8;
        SA.SPR.giantLoader(g, PADX + gun.c * C - lp, gun.r * C - py, barrel(s, gun), age);
      }
    }
    if (s.dead && !(s === B.e && feel.breach) && !(B.watching && B.surrender === 'accepted' && s === B.e)) blit(cvs, tint(cvs), imageX, imageY, n);
    const bucket = s.frame?.bucket;
    for (const hit of feel?.flashes || []) {
      if (hit.p !== isP(s) || !alive(s.v[hit.layer][hit.r][hit.c])) continue;
      if (((B.allies?.length || 1) > 1 || (B.enemies?.length || 1) > 1) && hit.x != null && Math.abs((s.x + VW / 2) - hit.x) > VW * 0.9) continue;
      const f = SA.fp(s.v[hit.layer][hit.r][hit.c]);
      const lx = PADX + hit.c * C;
      const ly = hit.r * C;
      const angle = bucket?.cell === s.v[hit.layer][hit.r][hit.c] ? bucket.angle : 0;
      highlight(cvs, lx, ly, f.w * C, f.h * C, lx - lp, ly - py, hit, angle);
    }
    if (hl) {
      const f = SA.fp(s.v[hl.layer][hl.r][hl.c]), lx = PADX + hl.c * C, ly = hl.r * C;
      const angle = bucket?.cell === s.v[hl.layer][hl.r][hl.c] ? bucket.angle : 0;
      highlight(cvs, lx, ly, f.w * C, f.h * C, lx - lp, ly - py, null, angle);
    }
    if (hud.hits?.size && !B.ending) drawHitParts(lp, py, s, bucket);
  }

  // 舱位和断口随车体倾角取世界坐标，工具手每次下压都落在同一根销上。
  function drawRepair(s) {
    const { cab, seat, target, phase, elapsed, from } = s.repair;
    if (feel.repairCab !== cab) {
      const crew = seat ? SA.Coal.crew(`${s.v.name}-${seat}`) : SA.Coal.pilotOf(s.v);
      feel.repairCab = cab;
      feel.repairCrew = ['idle', 'point', 'hold'].map(pose =>
        SA.Coal.draw(crew, { size: 'sprite', pose, item: 'wrench' }));
    }
    const [x0, y0] = modCenter(s, cab.layer, cab.r, cab.c);
    const [x1, y1] = modCenter(s, 'body', target.r, target.c);
    const travel = phase === 'back' ? from * (1 - elapsed / .5) : phase === 'out' ? elapsed / .5 : 1;
    const side = facesRight(s) ? 1 : -1;
    const x = Math.round(x0 + (x1 - 13 * side - x0) * travel);
    const y = Math.round(y0 + (y1 - 4 - y0) * travel - 6 * Math.sin(travel * Math.PI));
    const working = phase === 'work', press = working && Math.sin(elapsed * 16) < 0;
    g.save(); g.translate(x, y); g.scale(side, 1);
    if (working) {
      const slack = Math.round((1 - elapsed / 3) * 12);
      g.fillStyle = '#16151c'; g.fillRect(9, 5 + slack, 14, 5);
      g.fillStyle = '#d6a454';
      for (let i = 0; i < 3; i++) g.fillRect(10 + i * 4, 6 + slack, 3, 2);
      if (press) { g.fillStyle = '#fff5b3'; g.fillRect(13, 4 + slack, 3, 3); }
    }
    g.drawImage(feel.repairCrew[working ? press ? 2 : 1 : 0], -20, -25 + (press ? 2 : 0));
    g.restore();
  }

  function drawVehicle(s, cvs, hl, Z, visualDepth = 0, motion) {
    const py = K.ROWS * C;                          // 车身画布底边 = 车底
    const lp = facesRight(s) ? s.pivX - s.x : s.x + VW - s.pivX;   // 悬挂或翻转支点在车身画布里的 x
    const n = Math.max(1, Math.floor(Z + 0.001));
    g.save();
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'low';
    if (visualDepth !== 0 && s !== B.p && ((B.allies?.length || 1) > 1 || (B.enemies?.length || 1) > 1)) {
      g.globalAlpha = visualDepth < 0 ? 0.88 : 0.94;
    }
    // 新场贴地姿态已含悬挂和脚位。保留炮管后坐、真实冲击与翻转，不再把整条底链随余震移开。
    const shakeBody = !s.support && effectsOn();
    const crushY = shakeBody ? (s._crushY || 0) : 0;
    const crushJit = shakeBody && s._crushJitter > 0.05 ? Math.sin(B.t * 95) * s._crushJitter : 0;
    const crushTilt = shakeBody ? (s._crushTilt || 0) : 0;
    // 三维桥面上的接触影沿承重踏面逐段铺开，外层已处理换道。抬脚、跨空和翻转不留黑边。
    if (B.trial?.scenery?.deck && s.support && !s.turn && !s.dead && !s.tip) {
      const width = s.chassisId === 'quad' ? 10 : 5;
      g.save();
      g.translate(introDx(s), 0);
      // 底盘背光沿踏面的切线落到车道内侧。圆头投影一起填充，相邻轮不重复压黑。
      g.beginPath();
      for (const p of s.support.points) {
        if (!p.load || p.air) continue;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(Math.atan2(groundAt(p.x + width) - groundAt(p.x - width), 2 * width));
        g.moveTo(24, -9);
        g.ellipse(8, -9, 16, 11, 0, 0, Math.PI * 2);
        g.fillStyle = '#120e1b41';
        g.fillRect(-width - 1, -6, width * 2 + 2, 10);
        g.fillStyle = '#100f1b9e';
        g.fillRect(-width, -1, width * 2, 3);
        g.restore();
      }
      g.fillStyle = '#120e1b35';
      g.fill();
      g.restore();
    }
    g.translate(s.pivX + introDx(s) + crushJit * 0.45, pivY(s) + (s.support ? 0 : visualDepth - s.rock * 2) + crushY + crushJit * 0.25);
    // 世界坡度不随车头方向反相，局部碰撞抬头则必须指向实际车头。
    g.rotate(tiltOf(s) + (facesRight(s) ? crushTilt : -crushTilt));
    // 中点切换的是物理朝向。转身画笔从起始方向连续旋转，外层不能再镜像一次。
    if (s.turn) {
      SA.TurnView.draw(g, s, {
        pivotX: lp,
        time: B.t,
        progress: s.turn.progress,
        fromFacing: s.turn.fromFacing, motion,
        canvas: cvs,
      });
    } else {
      g.save();
      if (!facesRight(s)) g.scale(-1, 1);
      drawVehicleSide(s, cvs, hl, lp, py, n);
      g.restore();
    }
    const multiAllies = (B.allies?.length || 1) > 1;
    const multiBattle = multiAllies || (B.enemies?.length || 1) > 1;
    // 整张车间图纸有十二行，短车上方常有一半是空格。标记随本车现存外轮廓贴近车顶。
    let roof = py;
    if (B.gauntlet && multiBattle) {
      roof = 0;
      for (const point of s.frame.hull) roof = Math.max(roof, point.h);
    }
    // 仅在多车同屏时在主车顶部绘制精致的呼吸青金菱形指针，普通 1v1 保持绝对干净
    if (s === B.p && multiAllies && !B.ending && !s.dead) {
      const bob = Math.sin(B.t * 5) * 2.2;
      const iy = -roof - 17 + bob;
      g.save();
      g.fillStyle = '#0e141c';
      g.beginPath(); g.moveTo(0, iy + 8); g.lineTo(-8, iy - 3); g.lineTo(0, iy - 10); g.lineTo(8, iy - 3); g.closePath(); g.fill();
      g.fillStyle = '#8ef0f6';
      g.beginPath(); g.moveTo(0, iy + 5); g.lineTo(-5.5, iy - 3); g.lineTo(0, iy - 7.5); g.lineTo(5.5, iy - 3); g.closePath(); g.fill();
      g.fillStyle = '#fff5cc';
      g.fillRect(-1.5, iy - 4, 3, 3);
      g.restore();
    }
    // 多车同屏时为非主车（肉盾队友与敌军）绘制 3px 极简无框微血条，一眼看清残血与抗线状态
    if (multiBattle && s !== B.p && !B.ending && !s.dead) {
      let curHp = 0, maxHp = 0;
      SA.V.each(s.v, c => { if (c) { curHp += Math.max(0, c.hp || 0); maxHp += (c.max || SA.V.maxHp(c)); } });
      const frac = maxHp > 0 ? clamp(curHp / maxHp, 0, 1) : 0;
      const bw = 42, by = -roof - 12;
      g.save();
      g.fillStyle = 'rgba(10,14,20,0.72)';
      g.fillRect(-bw / 2 - 1, by - 1, bw + 2, 5);
      g.fillStyle = isP(s) ? '#6de0a8' : '#ee755a';
      g.fillRect(-bw / 2, by, Math.round(bw * frac), 3);
      g.restore();
    }
    // 夺旗等模式复活读秒极简微圆环（不刷大字横幅）
    if (s.dead && s.respawnT > 0 && !B.ending) {
      const cy = -py * 0.55;
      g.save();
      g.fillStyle = 'rgba(12,18,26,0.78)';
      g.beginPath(); g.arc(0, cy, 13, 0, Math.PI * 2); g.fill();
      g.strokeStyle = isP(s) ? '#7de8e0' : '#f28466'; g.lineWidth = 2;
      g.beginPath(); g.arc(0, cy, 13, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#fff3cf'; g.font = 'bold 11px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(`${Math.ceil(s.respawnT)}s`, 0, cy + 0.5);
      g.restore();
    }
    g.restore();
  }

  // ---------- 散布扇区 ----------
  // 中心线和边界只取出膛几何。硬射程由弹心到炮口的距离决定，地形、目标及炮管前的墙都不参与。
  // 空中有局部喷流时仍按实弹小步积分，均匀风场直接算采样点，折线跨出画布后交给画布裁剪。
  const FAN_STEP = T.PREVIEW_STEP;
  const fanPool = { points: [], used: 0 };
  function fanTrace(ctx, jit) {
    const sh = api.shotGeometry(ctx.s, ctx.w, ctx.deg, jit);
    const air = B.ter?.works?.climate, flow = air?.active && air;
    const stride = ctx.center ? 2 : ctx.lob ? 6 : 3;
    const step = flow?.jets?.length ? 1 : stride;
    const sample = {}, pts = [];
    const add = (x, y, t) => {
      const p = fanPool.points[fanPool.used++] ||= [];
      p[0] = x; p[1] = y; p[2] = t; pts.push(p);
    };
    add(sh.x, sh.y, 0);
    let px = sh.x, py = sh.y;
    for (let i = step; i <= T.PREVIEW_STEPS; i += step) {
      const time = i * FAN_STEP;
      if (flow) flow.flight(step === 1 && i > 1 ? sample : sh, step === 1 ? FAN_STEP : time, sample);
      const x = flow ? sample.x : sh.x + sh.vx * time;
      const y = flow ? sample.y : sh.y + sh.vy * time + sh.g * time * time / 2;
      const end = sh.range && api.rangeContact(sh, px, py, x, y);
      if (end) {
        const t = (i - step + end.t * step) * FAN_STEP;
        if (t > pts.at(-1)[2]) add(end.x, end.y, t);
        break;
      }
      const out = y > (B.ter?.shotBottom ?? H + 100) || (!ctx.lob && B.cam &&
        (x < B.cam.x - 200 || x > B.cam.x + B.cam.w + 200));
      if (!(i % stride) || out) add(x, y, time);
      if (out) break;
      px = x; py = y;
    }
    return { pts };
  }
  // 相邻曲线按飞行时刻插值，最后一点可能正好位于硬射程圆上。
  function fanPoint(pts, i, t) {
    if (i >= pts.length - 1 || pts[i][2] === t) return pts[i];
    const a = pts[i], b = pts[i + 1], f = (t - a[2]) / (b[2] - a[2]);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }
  function drawFan(s, w, deg, S, col, mist = 0) {
    const lob = !!w.m.indirect, ctx = { s, w, deg, lob };
    const rays = _fanRaysBuf, count = lob ? 13 : 11;
    rays.length = 0;
    fanPool.used = 0;
    for (let i = 0; i < count; i++) rays.push(fanTrace(ctx, -S + 2 * S * i / (count - 1)));
    // 整条弹道闭合成条带会在高抛轨迹交叉处产生正负绕数，相互抵消后漏掉中间弹道。
    // 按飞行时间拆片，连续同向的片合并成一条边界；转向处统一绕向后一次填满，重叠处仍不叠深。
    // 教学只改变扇区明度，不改变射界。
    const teaching = B.opening?.spreadLesson;
    const mistAlpha = mist > 0 ? 0.16 + 0.08 * mist + 0.025 * Math.sin(B.t * 9) * mist : 0.16;
    g.save(); g.globalAlpha *= teaching ? 0.32 + 0.12 * Math.sin(performance.now() / 170) : mistAlpha; g.fillStyle = col; g.beginPath();
    const triangle = (a, b, c) => {
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(cross) < 0.001) return;
      g.moveTo(a[0], a[1]);
      if (cross > 0) { g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); }
      else { g.lineTo(c[0], c[1]); g.lineTo(b[0], b[1]); }
      g.closePath();
    };
    for (let i = 0; i < rays.length - 1; i++) {
      const a = rays[i].pts, b = rays[i + 1].pts;
      let ai = 0, bi = 0, a0 = a[0], b0 = b[0];
      let sign = 0;
      const as = typeof _fanPolyABuf === 'undefined' ? [] : _fanPolyABuf;
      const bs = typeof _fanPolyBBuf === 'undefined' ? [] : _fanPolyBBuf;
      as.length = 0; bs.length = 0;
      const flush = () => {
        if (!sign) return;
        g.moveTo(as[0][0], as[0][1]);
        if (sign > 0) {
          for (const p of bs) g.lineTo(p[0], p[1]);
          for (let k = as.length - 1; k > 0; k--) g.lineTo(as[k][0], as[k][1]);
        } else {
          for (let k = 1; k < as.length; k++) g.lineTo(as[k][0], as[k][1]);
          for (let k = bs.length - 1; k >= 0; k--) g.lineTo(bs[k][0], bs[k][1]);
        }
        g.closePath(); sign = 0;
      };
      // 高抛只连接同一段飞行时间，避免把退出视野的边界拉成一条长斜边。
      const stop = lob ? Math.min(a[a.length - 1][2], b[b.length - 1][2]) : Infinity;
      while (stop > 0 && (ai < a.length - 1 || bi < b.length - 1)) {
        const at = ai < a.length - 1 ? a[ai + 1][2] : Infinity;
        const bt = bi < b.length - 1 ? b[bi + 1][2] : Infinity;
        const t = Math.min(at, bt, stop);
        if (at === t) ai++;
        if (bt === t) bi++;
        const a1 = fanPoint(a, ai, t), b1 = fanPoint(b, bi, t);
        const c1 = (b0[0] - a0[0]) * (b1[1] - a0[1]) - (b0[1] - a0[1]) * (b1[0] - a0[0]);
        const c2 = (b1[0] - a0[0]) * (a1[1] - a0[1]) - (b1[1] - a0[1]) * (a1[0] - a0[0]);
        const s1 = Math.abs(c1) < 0.001 ? 0 : Math.sign(c1), s2 = Math.abs(c2) < 0.001 ? 0 : Math.sign(c2);
        if (s1 && s2 && s1 !== s2) {
          flush(); triangle(a0, b0, b1); triangle(a0, b1, a1);
        } else if (s1 || s2) {
          const next = s1 || s2;
          if (sign !== next) { flush(); sign = next; as.length = 0; bs.length = 0; as.push(a0); bs.push(b0); }
          as.push(a1); bs.push(b1);
        } else flush();
        if (t === stop) break;
        a0 = a1; b0 = b1;
      }
      flush();
    }
    g.fill('nonzero');
    if (mist > 0.08 && rays.length >= 2) {
      g.globalAlpha = 0.46 * mist;
      g.strokeStyle = P.white;
      g.lineWidth = 1.6;
      g.setLineDash([6, 6]);
      for (const edge of [rays[0].pts, rays[rays.length - 1].pts]) {
        if (edge.length < 2) continue;
        g.beginPath();
        g.moveTo(edge[0][0], edge[0][1]);
        for (let k = 1; k < edge.length; k++) g.lineTo(edge[k][0], edge[k][1]);
        g.stroke();
      }
      g.setLineDash([]);
    }
    g.restore();
  }

  // 当前武器组的弹道预览：按炮管「当前」仰角画（炮管转动有延迟）。
  // 画出中心轨迹和散布，命中哪件留给实射反馈。
  function drawPreview() {
    const info = { reach: true, blocked: false };
    B.previewInfo = info;
    const p = B.p;
    const w = p.weapons.find(x => weaponGroup(x) === p.sel && !x.blocked);
    if (!w) { info.blocked = p.weapons.some(x => weaponGroup(x) === p.sel); return; }
    const want = aimAngle(p, w, B.aim[0], B.aim[1]), cur = barrel(p, w);
    info.reach = want.reach || (!w.m.indirect && w.m.g < 1);
    // 轻弹按实际炮口测距。低压蒸汽会提前散尽，有限射程以本发的余水为准。
    if (w.m.range) {
      const [x, y] = muzzle(p, w, want.a);
      info.reach = want.reach && api.withinRange(p, w, Math.hypot(B.aim[0] - x, B.aim[1] - y));
    }
    info.over = want.over;
    info.slewing = Math.abs(want.a - cur) > 1;
    info.windup = !!w.cell.prime || (p.fireHeld && p.heldT < w.m.windup);
    const foe = B.gauntlet ? api.targetVehicle(p) : B.e;
    const col = w.m.proj === 'water' ? P.water[3] : B.opening?.spreadLesson ? P.brass[3] : P.white;
    const big = w.m.proj === 'shell';
    SA.SPR.useCtx(g);
    // 霰弹扇面包含七管固定张角，再叠加瞄准散布。
    const sp = spreadDeg(p, foe, w) + (w.m.fan || 0);
    // 扇区宽度：散布变大时很快跟上（约 0.1 秒），变小时慢慢收；都是连续变化，不会一帧跳宽
    const now = B.t, dtv = Math.min(0.1, now - (B.fanT || now));
    B.fanT = now;
    if (B.fanSp == null || B.fanW !== w.key) B.fanSp = sp;
    else B.fanSp += (sp - B.fanSp) * Math.min(1, dtv * (sp > B.fanSp ? 20 : 4));
    B.fanW = w.key;
    // 水束只画中心路径。扇面提交后再复用点池画中心线，不暗示命中位置。
    const mistBlur = foe?.litBy !== p && !(w.m.heatToEnemy && w.m.heatPerSec && w.m.range) && (p.mistBlind || 0) > 0.08 ? p.mistBlind : 0;
    if (sp > 0 && w.m.proj !== 'water' && !B.opening?.spreadLesson)
      drawFan(p, w, cur, B.fanSp, col, mistBlur);
    fanPool.used = 0;
    const pr = fanTrace({ s: p, w, deg: cur, lob: !!w.m.indirect, center: true }, 0);
    pr.pts.forEach(([x, y], i) => {
      if (i % (big ? 2 : 3)) return;
      g.fillStyle = P.black; g.fillRect(Math.round(x) - 1, Math.round(y) - 1, big ? 5 : 4, big ? 5 : 4);
      g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), big ? 3 : 2, big ? 3 : 2);
    });
  }

  // 已有教学镜头用的四角框，不参与普通战斗的弹道预览。
  function cornerMark(x, y, w, h) {
    const n = Math.max(6, Math.round(Math.min(w, h) * 0.3)), a = 0.65 + 0.35 * Math.sin(B.t * 6);
    g.save();
    for (const [col, lw, off] of [[P.black, 5, 0], ['#ffb347', 3, 0]]) {
      g.globalAlpha = col === P.black ? 0.8 : a; g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
      for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
        g.moveTo(cx + dx * n, cy + off); g.lineTo(cx, cy); g.lineTo(cx, cy + dy * n);
      }
      g.stroke();
    }
    g.restore();
  }

  const tintC = document.createElement('canvas');
  function tint(src) {
    tintC.width = src.width; tintC.height = src.height;
    const x = tintC.getContext('2d');
    x.clearRect(0, 0, src.width, src.height);
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = 'rgba(7,8,12,0.55)';
    x.fillRect(0, 0, src.width, src.height);
    x.globalCompositeOperation = 'source-over';
    return tintC;
  }

  // ---------- HUD：A 驾驶台（2026-09-30 用户选定，样机见 tools/current.html 的 A）----------
  // 战场上不挂任何框：只有准星、弹道扇区、伤害数字。上方左右两块铁名牌（没有条）+ 正中计时鼓；
  // 你的车况、警报、武器、按钮全部收进画面下面一条铁皮仪表台。对方没有任何实时状态，挂白旗时钉一张电报。
  const PXI = () => SA.PX.ui;
  // 一块 2 倍像素的小画布：内容变了才重画（sig 相同就跳过）
  function pxCanvas() { const c = document.createElement('canvas'); c.className = 'px-img'; c.width = c.height = 1; return c; }
  function paint(c, sig, make) {
    if (c.dataset.sig === sig) return;
    c.dataset.sig = sig;
    const src = make();
    if (c.width !== src.width || c.height !== src.height) { c.width = src.width; c.height = src.height; c.style.width = `${src.width * 2}px`; c.style.height = `${src.height * 2}px`; }
    const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0);
  }
  const LAMPS = [['heat', SA.Config.text('battle_view_lamp_heat'), P.fire[2]], ['water', SA.Config.text('battle_view_lamp_water'), '#46c2c9'], ['power', SA.Config.text('battle_view_lamp_power'), P.fire[2]], ['track', SA.Config.text('battle_view_lamp_track'), P.fire[2]], ['gun', SA.Config.text('battle_view_lamp_weapon'), P.fire[2]]];
  // 暂停菜单和仪表使用同一个撤退确认。取消时不能把打开弹窗前按住的方向或扳机带回比赛。
  function confirmRetreat() {
    if (B.p.dead || B.opening || B.ending) return;
    clearInput();
    const message = [h('p', {}, SA.Config.text('battle_view_retreat_confirm'))];
    if (B.opts.mode === 'tournament') message.push(h('p', {}, SA.Config.text('league_tour_condition')));
    SA.UI.dialog(SA.Config.text('battle_view_retreat_title_short'), message,
      [{ label: SA.Config.text('battle_view_retreat'), primary: true, onClick: () => { endIntro(); api.retreat(); } }], SA.Config.text('battle_view_continue'));
  }
  // 只在正常交火接管新指令。弹窗、编辑框和教学仍由原有的焦点导航处理。
  function commandOpen() {
    if (!hud.deck || B.intro || B.opening || B.watching || B.done || B.ending || B.p.dead ||
        B.gunLesson || B.pcLesson || hud.switchLesson || (B.surrender && B.surrender !== 'refused')) return false;
    if (document.querySelector('#modal')?.hidden === false) return false;
    return !Array.from(document.querySelectorAll?.('dialog[open],[aria-modal="true"],[role="dialog"],[role="alertdialog"]') || [])
      .some(el => el.getClientRects().length);
  }

  // 页签没有新增字稿。炮管、指挥旗、齿轮都在同一张小像素网格上绘制。
  function commandIcon(index) {
    const c = h('canvas', { width: 16, height: 16, 'aria-hidden': 'true' });
    const pen = c.getContext('2d');
    const rows = [
      [0,0,0,0x007e,0x07fe,0x7ff0,0x7ff0,0x7fe0,0x3fc0,0x0f00,0x1f80,0x3fc0,0x7ff0],
      [0,0x3000,0x3f00,0x3ffc,0x3ffc,0x3ff8,0x3ffc,0x3ffc,0x30fc,0x3000,0x3000,0x3000,0x3000,0x3000,0x7800],
      [0,0x03c0,0x13c8,0x3ffc,0x1ff8,0x1c38,0x781e,0x781e,0x781e,0x1c38,0x1ff8,0x3ffc,0x13c8,0x03c0],
    ][index];
    pen.fillStyle = '#ffda8b';
    rows.forEach((bits, y) => {
      for (let x = 0; x < 16; x++) if (bits & (0x8000 >> x)) pen.fillRect(x, y, 1, 1);
    });
    return c;
  }

  // 只认在同一卡片内抬起的原触点。滑出、切页、失焦和系统取消都不消费合成 click。
  function commandButton(props, use, ...art) {
    const button = h('button', { type: 'button', ...props,
      onpointerdown(e) {
        if (e.button !== 0 || !commandOpen()) return;
        hud.pressed = { button, id: e.pointerId };
        button.setPointerCapture(e.pointerId);
      },
      onpointerup(e) {
        if (hud.pressed?.button !== button || hud.pressed.id !== e.pointerId) return;
        hud.pressed = null;
        if (button.contains(document.elementFromPoint(e.clientX, e.clientY)) && commandOpen()) use();
      },
      onlostpointercapture(e) { if (hud.pressed?.id === e.pointerId) hud.pressed = null; },
      onclick(e) { if (!e.detail && commandOpen()) use(); },
    }, ...art);
    return button;
  }

  function showPage(index) {
    hud.pressed = null;
    hud.page = index;
    hud.pages.forEach((page, i) => {
      page.hidden = i !== index;
      hud.tabs[i].setAttribute('aria-pressed', String(i === index));
    });
  }

  // 原炮组槽保持独立。另两页只替换中间的可操作卡片，翻页不写驾驶、扳机或瞄点。
  function commandDeck() {
    if (hud.simple || hud.touchLesson || B.opening || B.watching || B.p.isAI || B.trial?.arenaShow) return hud.keys;
    const order = mode => {
      if (!SA.Battle.setWingMode(mode)) return;
      updateDeck();
    };
    hud.skills = [];
    if (B.wingman) {
      hud.skills = ['rush', 'guard', 'rear'].map((mode, i) => commandButton({
        'data-order': mode, 'aria-keyshortcuts': 'F' + (i + 1),
        'aria-pressed': String(B.wingman.wingMode === mode),
      }, () => order(mode), ['»', '◈', '«'][i]));
      hud.orders = h('div', { class: 'wing-orders', role: 'group', 'aria-label': SA.Config.text('wingman') }, hud.skills);
    }
    // 抢修占本车的固定槽位。僚机阵亡或履带刚断时不重排别的按钮。
    if (B.p.chassisId === 'track' && B.p.v.body[SA.V.chassisRowOf(B.p.v)].some(c => c?.id === 'track')) {
      hud.repair = commandButton({ 'aria-keyshortcuts': 'F' + (hud.skills.length + 1), 'aria-pressed': 'false' },
        () => { if (SA.Battle.requestRepair()) updateDeck(); }, SA.SPR.moduleCanvas('track'));
      hud.skills.push(hud.repair);
    }
    hud.bank = 0;
    hud.pilots = hud.weaponSlots.map((id, i) => {
      const { cell } = hud.slotGuns.get(id);
      return commandButton({ 'aria-keyshortcuts': 'F' + (1 + i % 4), 'aria-pressed': 'false', hidden: i >= 4 },
        () => { if (SA.Battle.assignGroup(id)) updateDeck(); },
        SA.SPR.moduleCanvas(cell.id, 1, cell.mt, cell.look), h('span', { class: 'crew-dots' }));
    });
    // 第五组起翻看同类的下一排，数字键仍指向原始炮位。
    const more = hud.pilots.length > 4 && commandButton({ class: 'deck-next' }, () => {
      hud.bank = (hud.bank + 1) % Math.ceil(hud.pilots.length / 4);
      hud.pilots.forEach((button, i) => { button.hidden = Math.floor(i / 4) !== hud.bank; });
    });
    hud.pages = [hud.keys, h('div', { class: 'deck-skills' }, hud.orders, hud.repair),
      h('div', { class: 'deck-crew' }, hud.pilots, more)];
    hud.tabs = ['guns', 'skills', 'crew'].map((name, i) =>
      commandButton({ 'data-panel': name }, () => showPage(i), commandIcon(i)));
    hud.current = h('div', { class: 'deck-current' });
    hud.deck = h('div', { class: 'dash-deck' }, hud.current,
      h('div', { class: 'deck-tabs' }, hud.tabs), ...hud.pages);
    showPage(0);
    return hud.deck;
  }

  // 照实显示本组装填和每一门炮的控制来源。指定边框与实际岗位分开，命令在途取自编队记录。
  function updateDeck() {
    const p = B.p, sel = p.sel, work = B.convoy?.order;
    const job = p.repair;
    if (hud.repair) {
      const disabled = job ? job.phase === 'back' : !api.brokenTrack(p);
      if (hud.repair.disabled !== disabled) hud.repair.disabled = disabled;
      if (hud.repair.getAttribute('aria-pressed') !== String(!!job)) hud.repair.setAttribute('aria-pressed', String(!!job));
      if (job) {
        const progress = job.phase === 'work' ? job.elapsed / 3 : job.phase === 'back' ? 1 - job.elapsed / .5 : 0;
        hud.deck.style.setProperty('--work', Math.round(progress * 100) + '%');
      }
    }
    const phase = job ? job.phase : work && work.phase !== 'done' ? work.phase : '';
    if (hud.deckPhase !== phase) {
      hud.deckPhase = phase;
      hud.deck.dataset.phase = phase;
    }
    if (hud.orders) for (const btn of hud.orders.children) {
      const active = btn.dataset.order === B.wingman.wingMode;
      if (btn.disabled !== B.wingman.dead) btn.disabled = !!B.wingman.dead;
      if (btn.getAttribute('aria-pressed') !== String(active)) btn.setAttribute('aria-pressed', String(active));
    }
    if (hud.currentGroup !== sel) {
      hud.currentGroup = sel;
      const cell = hud.slotGuns.get(sel)?.cell;
      hud.current.replaceChildren(...(cell ? [SA.SPR.moduleCanvas(cell.id, 1, cell.mt, cell.look)] : []));
    }
    const fill = sel ? Math.round(groupReload(p, sel) * 100) : 0;
    if (hud.loaded !== fill) {
      hud.loaded = fill;
      hud.current.style.setProperty('--loaded', fill + '%');
    }
    const control = !p.drivers || B.fireMode === 'hold' ? 'hold' : B.autoAim ? 'auto' : 'manual';
    if (hud.control !== control) { hud.control = control; hud.current.dataset.control = control; }
    const sig = hud.keySig + '|' + sel + '|' + p.crewPriority + '|' + p.copilots;
    if (hud.crewSig === sig) return;
    hud.crewSig = sig;
    hud.pilots.forEach((button, i) => {
      const id = hud.weaponSlots[i], pinned = !!p.crewPriority?.includes(id);
      const guns = p.weapons.filter(w => weaponGroup(w) === id && !w.blocked);
      button.disabled = !pinned && (sel === id || !p.copilots || !guns.length);
      button.setAttribute('aria-pressed', String(pinned));
      button.lastElementChild.replaceChildren(...guns.map(w => h('i', {
        class: (w.guardMode || '') + (w.autoloaded ? ' loader' : ''),
      })));
    });
  }

  function dashboard() {
    const fig = (c, label, cls = '') => h('div', { class: `dash-fig ${cls}` }, c, label ? h('span', {}, label) : null);
    hud.gauge = pxCanvas(); hud.tube = pxCanvas(); hud.hpNum = pxCanvas(); hud.plates = pxCanvas();
    hud.lamps = LAMPS.map(() => pxCanvas());
    hud.lampLabels = LAMPS.map(([, nm]) => h('span', {}, nm));
    hud.note = h('div', { class: 'dash-note px-sk px-sk-paper' });
    hud.keys = h('div', { class: 'dash-keys' });
    hud.keySig = null;
    hud.vent = PXI().btn(touchUI ? SA.Config.text('battle_view_vent') : `${SA.Config.text('battle_view_vent')} · Q`, { kind: 'dng', title: SA.Config.text('battle_view_vent_title'), onclick: () => { if (api.vent()) { if (hud.vent && B.p.ventCharges <= 0) { hud.vent.disabled = true; hud.vent.className = 'px-btn off'; } } } });
    const car = h('div', { class: 'dash-car' },
      hud.gaugeFig = fig(hud.gauge, SA.Config.text('battle_view_boiler')), hud.tubeFig = fig(hud.tube, SA.Config.text('battle_view_water')),
      h('div', { class: 'dash-hull' },
        h('div', { class: 'dash-hp' }, h('span', {}, SA.Config.text('battle_view_armor')), hud.hpNum), hud.plates,
        h('div', { class: 'dash-lamps' }, hud.lampBox = LAMPS.map((_, i) => h('div', { class: 'dash-lamp' }, hud.lamps[i], hud.lampLabels[i])))));
    // 触屏复用按住操作，桌面不再因失炮额外显示方向提示。
    const driveButtons = () => touchUI && h('div', { class: 'bt-touch' },
      hud.move = h('div', { class: 'bt-move' },
        holdBtn(SA.Config.text('battle_view_backward'), 'left'),
        holdBtn(SA.Config.text('battle_view_forward'), 'right')),
      hud.fireBtn = holdBtn(SA.Config.text('battle_view_fire'), 'fire', 'bt-fire'));
    const retreatButton = () => (hud.retreat = PXI().btn(SA.Config.text('battle_view_retreat'), { title: SA.Config.text('battle_view_retreat_title'), onclick: confirmRetreat }));
    if (hud.simple) {
      hud.vent.disabled = true;
      // 首场保留暂停菜单的正常离场回调，序战由规则层拒绝撤退。
      hud.leave = confirmRetreat;
      return h('div', { class: 'bt-dash px-sk px-sk-iron' }, hud.keys, driveButtons(),
        h('div', { class: 'dash-act' }, retreatButton()));
    }
    // 桌面只在高温且能泄压时替换表下的短标签。复用原 Q 键，不改变触屏按钮或页面编辑器的隐藏设置。
    if (!touchUI && !B.trial && !B.opening && !B.watching) {
      hud.boilerLabel = hud.gaugeFig.lastElementChild;
      hud.ventHint = h('span', { class: 'heat-key', hidden: true }, h('kbd', {}, 'Q'), SA.Config.text('battle_view_vent_short'));
      hud.gaugeFig.append(hud.ventHint);
    }
    hud.leave = confirmRetreat;
    // 同一组开关同时服务触屏与键盘。再次点亮起的模式就回到手动，序战不接管教学扳机。
    const deck = commandDeck();
    const fireControls = !hud.simple && !hud.touchLesson && !B.opening && !B.trial?.arenaShow && !B.watching && !B.p.isAI && (B.p.groups.length || api.canLayMines(B.p))
      ? hud.fireControls = h('div', { class: 'dash-fire-modes' }, ['auto', 'all', 'hold'].map((mode, i) => {
        const label = SA.Config.text('battle_fire_' + mode);
        return h('button', { type: 'button', 'data-mode': mode, 'aria-pressed': 'false',
          onclick: () => toggleFireMode(mode) }, touchUI ? label : label + ' · ' + 'FGX'[i]);
      })) : null;
    const act = hud.commands = h('div', { class: 'dash-act' },
      touchUI && fireControls,
      h('div', { class: 'dash-vent' }, hud.vent),
      retreatButton(),
      !SA.RELEASE ? speedSlider() : null);
    // 触屏的控件保留同一份 DOM。竖屏由仪表台接住，横屏沿画面边缘摆放，转屏不重建扳机。
    if (touchUI) {
      touchPads();
      return h('div', { class: 'bt-dash px-sk px-sk-iron' },
        h('div', { class: 'bt-rail l' }, car, hud.stick),
        h('div', { class: 'dash-mid' }, hud.note),
        h('div', { class: 'bt-rail r' }, act, deck, hud.aimHome));
    }
    return h('div', { class: 'bt-dash px-sk px-sk-iron' }, car,
      h('div', { class: 'dash-mid' }, hud.note, deck),
      fireControls, act, driveButtons());
  }
  // 你的车现在的警报（按紧急程度）：亮哪几盏灯 + 纸条上的红字
  function alertsOf(s) {
    if (s.dead) return [];
    const out = [];
    if (s.heat / s.heatMax > T.HEAT_ALERT) out.push(['heat', SA.Config.text('battle_view_alert_heat')]);
    if (s.hold) out.push(['heat', SA.Config.text('battle_view_alert_cooling')]);
    if (s.waterMax && s.water <= 0) out.push(['water', SA.Config.text('battle_view_alert_no_water')]);
    else if (s.waterMax && s.water / s.waterMax < T.WATER_LOW_RATIO) out.push(['water', SA.Config.text('battle_view_alert_low_water')]);
    // 锅炉暂熄会复燃，全毁后蓄压罐还可短暂供汽。故障灯与准星都按本帧可用动力提示。
    if (s.supply <= 0) out.push(['power', s.cold.length
      ? SA.Config.text('ui_armory_quench', Math.ceil(Math.min(...s.cold.map(cell => cell.quench))))
      : api.availablePower(s) > 0 ? SA.Config.text('battle_view_power_stored', SA.Phys.fmtStore(s.store)) : SA.Config.text('battle_view_alert_no_power')]);
    if (s.thrown) out.push(['track', SA.Config.text('battle_view_alert_track')]);
    // 纯撞击和布雷车本就没有火炮。原本带炮的车仍要报告全毁或被挡，方便判断为什么停火。
    if (!s.weapons.some(w => !w.blocked) && (s.armed || (!api.canMelee(s) && !api.canLayMines(s))))
      out.push(['gun', SA.Config.text('battle_view_alert_no_weapon')]);
    return out;
  }
  // 仪表台五盏灯：0 灭 / 1 常亮（有问题，留意）/ 2 闪（危险）；悬停灯看原因。
  // 纸条红字只报 alertsOf 的危险项，灯把「已经在拖后腿」的状况也亮出来（动力不足、水偏少、部件受损）
  const LAMP_WARN = { heat: 0.5, water: 0.45, power: 0.995, part: 0.5 };
  function lampsOf(s) {
    const L = { heat: [0, ''], water: [0, ''], power: [0, ''], track: [0, ''], gun: [0, ''] }, pct = (v) => Math.round(clamp(v, 0, 1) * 100);
    if (s.dead) return L;
    const set = (id, lv, text) => { if (lv > L[id][0]) L[id] = [lv, text]; };
    for (const [id, text] of alertsOf(s)) set(id, 2, text);
    const heat = s.heat / s.heatMax;
    if (heat > LAMP_WARN.heat) set('heat', 1, SA.Config.text('battle_view_lamp_heat_warn', pct(heat)));
    // 原车没有水罐时保留悬停说明，别把尚未获得的装备报成故障。开局有罐、交战中全损仍要亮灯。
    if (!s.waterMax) L.water = [hud.hadTank ? 1 : 0, SA.Config.text('battle_view_lamp_no_tank')];
    else if (s.water / s.waterMax < LAMP_WARN.water) set('water', 1, SA.Config.text('battle_view_lamp_water_warn', pct(s.water / s.waterMax)));
    // 动力：锅炉供不上设备 + 满速行驶的需求时，装填按比例变慢、也跑不到全速；不到一半算危险
    const reloadPower = s.reloadPower ?? s.power;
    if (s.supply > 0 && reloadPower < LAMP_WARN.power) set('power', reloadPower < 0.5 ? 2 : 1, SA.Config.text('battle_view_lamp_power_warn', pct(reloadPower)));
    // 底盘：动不了算危险（掉链、腿断、失衡），有一段伤过半算留意
    let chHp = 0, chMax = 0, worst = 1, gunDead = 0;
    SA.V.each(s.v, (cell) => {
      const m = M[cell.id];
      if (m.layer === 'chassis') { const mx = SA.V.maxHp(cell); chHp += Math.max(0, cell.hp); chMax += mx; worst = Math.min(worst, Math.max(0, cell.hp) / Math.max(1, mx)); }
      else if (SA.isGun(cell.id) && cell.hp <= 0) gunDead++;
    });
    if (chMax && s.speed <= 0) set('track', 2, SA.Config.text('battle_view_lamp_chassis_stuck'));
    else if (chMax && worst < LAMP_WARN.part) set('track', 1, SA.Config.text('battle_view_lamp_chassis_warn', pct(chHp / chMax)));
    const blocked = s.weapons.filter(w => w.blocked).length;
    if (gunDead || blocked) set('gun', 1, SA.Config.text('battle_view_lamp_weapon_warn', gunDead, blocked));
    return L;
  }
  // 纸条只报武器本身的状态和射界限制。遮挡由轨迹表达，车况已有仪表，不再重复。
  function noteOf() {
    const p = B.p;
    if (B.watching) return ['info', ''];
    if (p.dead) return ['alert', p.reason || SA.Config.text('battle_view_disabled')];
    if (!p.sel) return ['info', ''];
    const pi = B.previewInfo;
    const alt = '';
    if (pi && pi.blocked) return ['warn', SA.Config.text('battle_view_blocked')];
    if (pi && pi.over) {
      const w = p.weapons.find(x => weaponGroup(x) === p.sel);
      return ['warn', pi.over === 'high' ? SA.Config.text('battle_view_too_high', w?.m.elev?.[1] ?? 0, alt) : SA.Config.text('battle_view_too_low')];
    }
    if (pi && !pi.reach) return ['warn', SA.Config.text('battle_view_out_of_range')];
    if (p.spooling) return ['warn', SA.Config.text('battle_view_spooling')];
    return ['info', ''];
  }
  const pointsLabel = side => SA.Config.text(side === 'p' ? 'battle_points_ahead' : side === 'e' ? 'battle_points_behind' : 'battle_points_tied');
  // 双方分数分列在计时鼓两边，方向和车辆一致。失炮后底部已有领先提示，钟下仍保留场地名。
  function showScores(scores, lead) {
    hud.clock.classList.toggle('scoring', !!scores);
    hud.clock.classList.toggle('decided', !!scores && !!B.timeout);
    // 只有实时比分能打开计分单。入场、普通倒计时和终场仍让画布接收原来的操作。
    hud.clock.disabled = !scores || !!B.timeout;
    const caption = scores && !hud.lossLead ? pointsLabel(lead) : hud.where;
    if (hud.place.textContent !== caption) hud.place.textContent = caption;
    if (!scores) {
      if (hud.clock.hasAttribute('aria-label')) hud.clock.removeAttribute('aria-label');
      return;
    }
    const a = (scores.p * 100).toFixed(1), b = (scores.e * 100).toFixed(1);
    if (hud.homeScore.textContent !== a || hud.awayScore.textContent !== b || !hud.clock.hasAttribute('aria-label')) {
      hud.homeScore.textContent = a; hud.awayScore.textContent = b;
      hud.clock.setAttribute('aria-label', SA.Config.text('score_title') + ' · ' + SA.Config.text('battle_points_scores', a, b));
    }
  }
  function updDash() {
    if (!hud.dash) return;
    const p = B.p;
    // 故障灯仍报告失去火力。按真实驱动能力区分还能主动接敌和只能等待的残车，不接管驾驶或强制结束。
    // 拒绝白旗后仍会保留 refused 标记，此时已经恢复驾驶和射击。
    const live = !B.opening && !B.watching && !p.dead && !B.ending && (!B.surrender || B.surrender === 'refused' || B.trial?.arenaShow);
    // 纯近战开局、全组被挡和最后一组被毁都靠驾驶。装填、泄压和冷却只是暂时停火。
    const noRanged = (!p.cold.length && api.availablePower(p) <= 0) || !p.weapons.some(w => !w.blocked);
    const driveOnly = live && noRanged && api.canDrive(p);
    hud.ramOnly = driveOnly && api.canMelee(p);
    const mineOnly = driveOnly && !hud.ramOnly && api.canLayMines(p);
    hud.root.classList.toggle('drive-only', !!driveOnly);
    hud.root.classList.toggle('ram-only', !!hud.ramOnly);
    hud.retreat?.classList.toggle('disarmed', !!(live && p.armed && !p.weapons.length && !B.trial));
    hud.root.classList.toggle('mine-only', !!mineOnly);
    // 失炮仅给原撤退按钮描边。仍有布雷或贴身敲击能力时保留原来的操作区。
    // 只剩普通驾驶时仍能闪避或等待，不自动撤退。
    const stranded = live && B.e && noRanged && api.helpless(p);
    hud.root.classList.toggle('stranded', !!stranded);
    // 炮位空出来后，在原处显示此刻的裁决比分。纯近战、布雷、暂时熄火和试驾仍沿用各自的操作。
    const earlyScores = !B.gauntlet && !B.championship && stranded && p.armed && !B.trial && !p.cold.length ? api.clockScores() : null;
    hud.lossLead = earlyScores ? api.clockLead(earlyScores) : '';
    hud.immobile = !!hud.lossLead && !driveOnly;
    if (hud.simple) { renderKeys(); return; }
    const X = SA.PX, blink = Math.floor(performance.now() / 300) % 2 === 0;
    const heat = p.heat / p.heatMax, hot = heat > T.HEAT_ALERT;
    hud.vent.classList.toggle('urgent', hot && !p.vented && !p.dead);
    paint(hud.gauge, `${Math.round(heat * 60)}|${hot && blink}`, () => X.gauge(22, heat, T.HEAT_ALERT, hot && blink));
    hud.gaugeFig.classList.toggle('bad', hot);
    let heatTitle = SA.Config.text('battle_view_heat_title', SA.Phys.fmtTemp(SA.Phys.temp(p.heat, p.heatCapacity)), SA.Phys.fmtHeat(p.heat), SA.Phys.fmtHeat(p.heatMax));
    if (hud.ventHint) {
      const ready = live && !B.intro && !p.vented && !hud.vent.disabled;
      if (hud.boilerLabel.hidden !== (hot && ready)) {
        hud.boilerLabel.hidden = hot && ready;
        hud.ventHint.hidden = !hud.boilerLabel.hidden;
      }
      if (ready) heatTitle += '\n' + SA.Config.text('battle_view_vent_key');
    }
    if (hud.gaugeFig.title !== heatTitle) hud.gaugeFig.title = heatTitle;
    const wf = p.waterMax ? p.water / p.waterMax : 0, low = p.waterMax > 0 && wf < T.WATER_LOW_RATIO;
    paint(hud.tube, `${Math.round(wf * 40)}|${low && blink}`, () => X.tube(46, wf, P.water, low && blink));
    hud.tubeFig.classList.toggle('bad', low);
    hud.tubeFig.title = p.waterMax ? SA.Config.text('battle_view_water_title', SA.Phys.fmtWater(p.water), SA.Phys.fmtWater(p.waterMax)) : SA.Config.text('battle_view_no_tank');
    let a = 0, m = 0;
    SA.V.each(p.v, (cell) => { a += Math.max(0, cell.hp); m += SA.V.maxHp(cell); });
    const hp = a / Math.max(1, m), pct = Math.round(hp * 100);
    paint(hud.hpNum, `${pct}`, () => X.num(`${pct}%`, pct <= 25 ? '#ff8a5c' : '#e4e0d6', { shadow: P.dark[0] }));
    paint(hud.plates, `${Math.ceil(hp * 10)}`, () => X.plates(Math.ceil(hp * 10 - 1e-6), 10));
    const lamps = lampsOf(p);
    LAMPS.forEach(([id, nm, col], i) => {
      const [lv, why] = lamps[id], lit = lv === 1 || (lv === 2 && blink);
      paint(hud.lamps[i], `${lit}`, () => X.lamp(lit, col));
      hud.lampLabels[i].classList.toggle('on', lv === 1);
      hud.lampLabels[i].classList.toggle('crit', lv === 2);
      const title = why ? `${nm}：${why}` : SA.Config.text('battle_view_lamp_ok', nm);
      if (hud.lampBox[i].title !== title) hud.lampBox[i].title = title;
    });
    const [kind, text] = noteOf();
    if (hud.note.dataset.k !== kind || hud.note.textContent !== text) { hud.note.dataset.k = kind; hud.note.textContent = text; }
    if (!B.watching) renderKeys();
    // 候场车只提供压轴车的签面，第一幕和静场没有可以计分或悬挂名牌的对手。
    if (B.gauntlet) {
      const foe = B.e.reserve || B.e.dead ? B.enemies.find(s => !s.dead) : B.e;
      if (hud.foePlate.textContent !== (foe?.name || '')) {
        hud.foePlate.textContent = foe?.name || '';
        hud.foePlate.style.visibility = foe ? '' : 'hidden';
      }
    }
    if (hud.deck && !B.watching) updateDeck();
    // 上方：计时鼓 + 场地
    const left = Math.ceil(api.clockRemaining());
    // 正式交火到最后半分钟才亮分。失去全部进攻手段时提前显示，开发试驾保留原有计时指向。
    const scores = earlyScores || (!B.gauntlet && !B.trial && B.e && (B.timeout || (live && left <= 30)) ? api.clockScores() : null);
    const lead = scores ? hud.lossLead || api.clockLead(scores) : B.watching ? (B.draw ? '' : p.dead ? 'e' : 'p')
      : B.trial && left <= 15 && B.e && (live || B.timeout) ? api.clockLead() : '';
    if (hud.top.dataset.lead !== lead) hud.top.dataset.lead = lead;
    showScores(scores, lead);
    if (!B.championship) paint(hud.drum, `${left}`, () => X.drum(String(left).padStart(2, '0')));
    // 挑战模式 & 多车同屏顶部极简战术微条（普通 1v1 隐藏，绝不干扰主视野）
    if (hud.chHud) {
      const ch = B.challenge;
      const allies = B.allies || [B.p].filter(Boolean), enemies = B.enemies || [B.e].filter(Boolean);
      const multi = !B.gauntlet && (allies.length > 1 || enemies.length > 1);
      if (!ch && !multi) {
        hud.chHud.hidden = true;
      } else {
        hud.chHud.hidden = false;
        const aAlive = allies.filter(c => c && !c.dead).length;
        const eAlive = enemies.filter(c => c && !c.dead).length;
        let sig = '';
        if (ch?.mode === 'flag') {
          const fp = Math.round(clamp((ch.flag?.p || 0) / 3, 0, 1) * 100);
          const fe = Math.round(clamp((ch.flag?.e || 0) / 3, 0, 1) * 100);
          const resp = B.p?.dead && B.p.respawnT > 0 ? Math.ceil(B.p.respawnT) : 0;
          sig = `flag:${fp}:${fe}:${resp}`;
          if (hud.chSig !== sig) {
            hud.chSig = sig;
            hud.chHud.className = 'bt-ch-hud is-flag';
            hud.chHud.innerHTML = '';
            hud.chHud.append(
              h('span', { class: 'ch-side p' }, SA.Config.text('battle_ch_flag'), h('i', { class: 'ch-bar' }, h('b', { style: `width:${fp}%` }))),
              resp ? h('span', { class: 'ch-resp' }, SA.Config.text('battle_ch_respawn', resp)) : h('span', { class: 'ch-sep' }, '⚑'),
              h('span', { class: 'ch-side e' }, h('i', { class: 'ch-bar' }, h('b', { style: `width:${fe}%` })), SA.Config.text('battle_ch_foe'))
            );
          }
        } else if (ch?.mode === 'bridge') {
          const line = B.ter?.bridgeLine ?? 250;
          const minEx = enemies.filter(c => c && !c.dead).reduce((m, c) => Math.min(m, frontEdge(c)), Infinity);
          const danger = minEx < line + 135;
          sig = `bridge:${danger ? 1 : 0}:${eAlive}`;
          if (hud.chSig !== sig) {
            hud.chSig = sig;
            hud.chHud.className = `bt-ch-hud is-bridge${danger ? ' is-danger' : ''}`;
            hud.chHud.innerHTML = '';
            hud.chHud.append(h('span', { class: 'ch-tag' }, danger ? SA.Config.text('battle_ch_bridge_danger') : SA.Config.text('battle_ch_bridge_hold', eAlive)));
          }
        } else if (ch?.mode === 'swarm') {
          sig = `swarm:${eAlive}:${enemies.length}`;
          if (hud.chSig !== sig) {
            hud.chSig = sig;
            hud.chHud.className = 'bt-ch-hud is-swarm';
            hud.chHud.innerHTML = '';
            hud.chHud.append(
              h('span', { class: 'ch-tag' }, SA.Config.text('battle_ch_swarm', eAlive, enemies.length)),
              h('span', { class: 'ch-dots' }, ...enemies.map(c => h('i', { class: c && !c.dead ? 'on' : '' })))
            );
          }
        } else {
          sig = `multi:${ch?.mode || ''}:${aAlive}:${allies.length}:${eAlive}:${enemies.length}`;
          if (hud.chSig !== sig) {
            hud.chSig = sig;
            hud.chHud.className = 'bt-ch-hud is-multi';
            hud.chHud.innerHTML = '';
            const tag = ch?.mode === 'fortress' ? SA.Config.text('battle_ch_fortress') : '';
            hud.chHud.append(
              ...(tag ? [h('span', { class: 'ch-tag' }, tag)] : []),
              h('span', { class: 'ch-count p' }, SA.Config.text('battle_ch_allies', aAlive, allies.length)),
              h('span', { class: 'ch-sep' }, '·'),
              h('span', { class: 'ch-count e' }, SA.Config.text('battle_ch_foes', eAlive, enemies.length))
            );
          }
        }
      }
    }
    // 亮分、终场和挑战条显隐会改变顶部布局。只在这些状态切换时重新取尺寸，常规绘制不读布局。
    if (B.e?.boss && !B.opening) {
      const layout = [hud.clock.className, !!lead, hud.chHud?.hidden, hud.chHud?.className].join('/');
      if (hud.bossLayout !== layout) {
        hud.bossLayout = layout;
        hud.bossBarY = measureBossBarY();
      }
    }
  }
  // 武器键：仪表台上固定 10 个位置（数字键 1–9、0），装了的武器组才有键，没装的位置空着；
  // 名字写在键上（不另外占地方），键底一条装填条，选中的键按下去（黄铜），整组打不了是暗铁
  const keyOf = (i) => (i === 9 ? '0' : String(i + 1));
  // 蓄压与装填共用这条进度。开始充压后立即撤掉“已就绪”，实际发射后再接回装填周期。
  function weaponReadyFrac(p, w) {
    if (w.cell.prime && w.m.chargeTime) return clamp(w.cell.prime.elapsed / w.m.chargeTime, 0, 0.99);
    return SA.Battle.reloadProgress(p, w);
  }
  function groupReload(p, id) {
    let next = 0;
    for (const w of p.weapons) {
      if (weaponGroup(w) !== id || w.blocked) continue;
      const f = weaponReadyFrac(p, w);
      if (f >= 1) return 1;
      next = Math.max(next, f);
    }
    return next;
  }
  function renderKeys() {
    const p = B.p, co = p.coGroups || [], stop = cantFire(p);
    // 桌面键盘有十个数字位。触屏可横滑，保留自由车体的每一组和各自的装填条。
    const slotCount = touchUI ? hud.weaponSlots.length : 10;
    // 青色副驾驶灯在高温停火时转为橙色，保留原按钮和切组操作。
    hud.keys.classList.toggle('co-hot', !p.isAI && p.heat > p.heatMax * T.HEAT_ALERT);
    // 手动接管可只持续一步。仅瞄准来源变化时只换父层颜色，不重建手指下的按钮。
    hud.keyGroup = p.sel;
    hud.keyMode = B.fireMode;
    hud.keyDrivers = p.drivers;
    hud.keyAim = B.autoAim;
    hud.autoShot = false;
    hud.keys.classList.toggle('aim-auto', !!B.autoAim);
    hud.keys.classList.toggle('fire-stop', B.fireMode === 'hold' || p.drivers === 0);
    const off = (id) => stop || !p.weapons.some(w => weaponGroup(w) === id && !w.blocked);
    // 开战后同组只剩一门也要刷新数量。活动机关只决定亮灭和装填，不再决定键位。
    const sig = p.weapons.map(w => w.key + weaponGroup(w) + (w.guardMode || '') + (w.blocked ? '!' : '')).join(',') + '|' + B.fireMode + '|' + !!stop + '|' + p.sel + '|' + co.join(',') + '|' + !!hud.switchLesson + '|' + hud.lossLead + '|' + hud.immobile;
    if (hud.keySig !== sig) {
      // 教学目标无法开火时撤回提示，不能把损毁算作学会切换。
      if (hud.switchLesson && off(hud.switchTo)) clearWeaponLesson();
      hud.keySig = sig;
      hud.keys.innerHTML = '';
      hud.bars = {};
      if (hud.lossLead) {
        hud.keys.append(h('div', { class: 'dash-loss', role: 'status', 'data-lead': hud.lossLead },
          h('b', {}, SA.Config.text(p.weapons.some(w => !w.blocked) ? 'battle_view_alert_no_power' : 'battle_guns_unavailable')),
          hud.immobile ? h('b', {}, SA.Config.text('battle_immobile')) : null, h('span', {}, pointsLabel(hud.lossLead))));
      }
      for (let i = 0; i < slotCount; i++) {
        const id = hud.weaponSlots[i];
        if (!id) { if (!hud.simple) hud.keys.append(h('span', { class: 'dash-key empty' })); continue; }
        const group = p.weapons.filter(w => weaponGroup(w) === id);
        const liveGroup = group.filter(w => !w.blocked);
        const n = liveGroup.length, isCo = co.includes(id), sel = p.sel === id;
        const isAuto = liveGroup.some(w => w.autoloaded);
        const teaching = hud.switchLesson && id === hud.switchTo;
        const hotkey = teaching && !touchUI ? 'R' : keyOf(i);
        // 逐门装填进度格：多门同类武器拆分为独立小管（亮几格 = 此刻按下可齐射几门），单门沿用整条
        const segCount = Math.max(1, Math.min(6, n || 1));
        const segBars = [], rlChildren = [];
        if (segCount === 1) {
          const bar = h('i');
          segBars.push(bar);
          rlChildren.push(bar);
        } else {
          for (let sIdx = 0; sIdx < segCount; sIdx++) {
            const bar = h('i');
            segBars.push(bar);
            rlChildren.push(h('span', { class: 'rl-seg' }, bar));
          }
        }
        const rlWrap = h('b', { class: `rl${segCount > 1 ? ' rl-multi' : ''}` }, ...rlChildren);
        hud.bars[id] = segBars;
        // 触屏读屏沿用原有名称、数量和状态，不朗读键盘快捷键；损毁提示使用实际组号。
        const note = (isCo ? SA.Config.text('battle_view_copilot') : '') + (isAuto ? SA.Config.text('battle_key_autoload') : '');
        const rep = group[0] || hud.slotGuns.get(id);
        const moduleId = rep.cell.id;
        const mixed = group.some(w => w.cell.id !== moduleId);
        const moduleName = mixed ? SA.Config.text('gun_group', rep.cell.group) : M[moduleId].name;
        const title = n
          ? touchUI ? `${moduleName} ×${n}${note}` : SA.Config.text('battle_view_weapon_title', hotkey, moduleName, n, note)
          : group.length ? `${moduleName} · ${SA.Config.text('battle_view_blocked')}` : SA.Config.text('battle_slot_lost', touchUI ? i + 1 : hotkey, moduleName);
        const label = mixed ? moduleName : SA.Config.get('ui').messages['battle_key_' + moduleId] || moduleName;
        const guard = liveGroup.some(w => w.guardMode === 'mechanical');
        const show = !B.opening && !hud.simple && (hud.weaponSlots.length > 1 || rep.cell.facing === -1);
        const mode = !n || stop || B.fireMode === 'hold' ? '' : sel && p.drivers ? 'manual' : guard ? 'guard' : isCo ? 'copilot' : '';
        // 对空目标可能连续进出射界。只更新箭头，避免手指按住时整个按钮被替换。
        const mark = show && h('span', { class: 'gun-control ' + mode, 'aria-hidden': 'true' },
          rep.cell.group || (SA.V.autoDefendOf(rep.cell) ? '⚙' : ''), h('span'));
        if (mark) segBars[0]._arrow = mark.lastElementChild;
        // 装弹机所在组即使被选中也仍在 coGroups 中。保留原装配说明，托管灯只亮在当前自动接管的组上。
        hud.keys.append(h('button', { class: `dash-key ${sel ? 'on' : ''} ${off(id) ? 'off' : ''} ${mode === 'copilot' ? 'co' : ''} ${isAuto ? 'auto' : ''} ${teaching ? 'tut-glow' : ''} ${group.length ? '' : 'lost'}${touchUI && groupHas(p, id, 'harpoon') ? ' tether-key' : ''}`,
          title, 'aria-label': title, disabled: !n, onclick: () => { if (groupHas(p, id, 'harpoon') && (p.tether || p.sel === id) && api.releaseTether?.('p')) return; selectWeapon(id); } },
          !touchUI && h('span', { 'aria-hidden': 'true', style: 'position:absolute;left:-3px;top:-3px;font:400 12px/1 Arial,sans-serif;text-shadow:none' }, hotkey),
          h('span', { class: 't' }, label), n > 1 ? h('span', { class: 'c' }, `×${n}`) : null,
          rlWrap,
          mark || null,
          isAuto ? h('span', { class: 'auto-mark', 'aria-hidden': 'true' }, '⚙') : null));
      }
    }
    for (const id of hud.weaponSlots.slice(0, slotCount)) {
      const segs = hud.bars[id];
      if (!segs || !segs.length) continue;
      const liveGroup = p.weapons.filter(w => weaponGroup(w) === id && !w.blocked);
      const mark = segs[0]._arrow;
      if (mark) {
        const rep = liveGroup[0] || hud.slotGuns.get(id);
        const worldFacing = p.facing * SA.V.facingOf(rep.cell);
        let arrow = worldFacing < 0 ? '←' : '→';
        if (liveGroup.some(w => w.aimingAir) || rep.m.indirect) arrow = '↑';
        if (mark.textContent !== arrow) mark.textContent = arrow;
      }
      const flashing = !stop && B.fireMode !== 'hold' && liveGroup.some(w =>
        (w.guardMode === 'copilot' || w.guardMode === 'mechanical') && B.t - w.autoFiredAt <= 0.36);
      const button = segs[0].closest?.('button');
      if (button) button.classList.toggle('guard-shot', flashing);
      if (segs.length === 1) {
        const f = groupReload(p, id), pct = Math.round(f * 100), ok = f >= 1;
        if (segs[0]._pct !== pct) { segs[0]._pct = pct; segs[0].style.width = `${pct}%`; }
        if (segs[0]._ok !== ok) { segs[0]._ok = ok; segs[0].classList.toggle('ok', ok); }
      } else {
        const fracs = liveGroup.map(w => (typeof weaponReadyFrac === 'function' ? weaponReadyFrac(p, w) : groupReload(p, id))).sort((a, b) => b - a);
        for (let k = 0; k < segs.length; k++) {
          const idx = liveGroup.length <= segs.length ? k : Math.floor(k * liveGroup.length / segs.length);
          const f = fracs[idx] ?? 0, pct = Math.round(f * 100), ok = f >= 1;
          if (segs[k]._pct !== pct) { segs[k]._pct = pct; segs[k].style.width = `${pct}%`; }
          if (segs[k]._ok !== ok) { segs[k]._ok = ok; segs[k].classList.toggle('ok', ok); }
        }
      }
      if (B.opening) {
        const rl = segs[0].closest('.rl');
        rl?.classList.toggle('opening-load', id === 'cannon_heavy' && B.opening.lesson === 'reload');
        segs[0].closest('button').disabled = !p.groups.includes(id) || (!!B.opening.lesson && id !== 'cannon_heavy');
      }
    }
  }

  function clearWeaponLesson() {
    hud.switchLesson?.remove();
    hud.switchLesson = null;
    hud.bars?.[hud.switchTo]?.[0]?.closest('button')?.classList.remove('tut-glow');
    tutGlow(null);
  }
  // 第二场等待玩家切到小型火炮；实际组号可变，桌面统一用 R，触屏点对应炮位。
  function beginWeaponLesson() {
    if (B.opening || B.trial || B.opts.replay || B.opts.mode !== 'campaign' || (B.opts.storyKey || B.opts.stageKey) !== '0,1' ||
        B.p.groups.length < 2 || SA.Guide?.seen?.('battle.weapon_switch')) return;
    const p = B.p;
    const index = hud.weaponSlots.slice(0, 10).findIndex(id => id === 'cannon_s' && p.weapons.some(w => (w.group || w.cell.id) === id && !w.blocked));
    if (index < 0) return;
    // 清空入场时的驾驶和扳机输入，教学放行后必须重新操作。
    hud.switchFireHeld = { pointer: !!B.keys.pointer, space: !!B.keys.space };
    clearInput();
    BA?.stop();
    if (hud.deck) showPage(0);
    hud.switchIndex = index;
    hud.switchTo = hud.weaponSlots[index];
    const name = M[p.weapons.find(w => (w.group || w.cell.id) === hud.switchTo)?.cell.id]?.name || hud.switchTo;
    hud.switchLesson = h('span', { class: 'bt-plate bt-switch-lesson px-sk px-sk-iron', role: 'status',
      style: 'position:absolute;left:50%;bottom:12px;transform:translateX(-50%);z-index:4;max-width:90%;text-align:center;pointer-events:none' },
      touchUI ? SA.Config.text('battle_switch_touch', name) : SA.Config.text('battle_switch_keys', 'R', name));
    hud.stage.append(hud.switchLesson);
    renderKeys();
  }
  function selectWeapon(id, lessonKey = false) {
    if (!id || B.done || B.ending || B.surrender === 'raising' || B.surrender === 'asked' ||
        !B.p.weapons.some(w => (w.group || w.cell.id) === id && !w.blocked)) return;
    if (hud.switchLesson && (id !== hud.switchTo || (!touchUI && !lessonKey))) return;
    if (B.p.sel !== id) SA.WarAudio?.ui('switch');
    B.p.sel = id;
    if (hud.deck) updateDeck();
    if (hud.switchLesson && id === hud.switchTo) {
      SA.Story?.mark?.('guide:battle.weapon_switch');
      // 切组这一刻收回旧组的扳机，必须松开后重新按下才能向新组传递开火。
      hud.switchFireHeld = { pointer: !!(hud.switchFireHeld?.pointer || B.keys.pointer), space: !!(hud.switchFireHeld?.space || B.keys.space) };
      clearInput();
      clearWeaponLesson();
    }
  }
  // ---------- 流程 ----------
  // 课程锁属于输入层。规则只决定这辆车此刻能否执行动作，按钮和键盘经过同一扇门。
  function turnInputOpen() {
    return !!hud.turnButton && !B.intro && !B.opening && !B.ending && !B.done && !B.p.dead &&
      !B.watching && !B.pcLesson && !B.gunLesson && !hud.switchLesson && !feel.paused &&
      !['raising', 'asked', 'accepted'].includes(B.surrender);
  }

  function askToTurn() {
    if (!turnInputOpen() || document.querySelector('#modal')?.hidden === false) return;
    api.requestTurn();
  }

  // 箭头指向目标侧。转身期间固定箭头方向，弧形铜齿随实际进度点亮，锁止后才翻面。
  function drawTurnDial(canvas, direction, progress) {
    const pen = canvas.getContext('2d');
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.save();
    pen.translate(12, 12);
    pen.scale(direction, 1);
    const turning = progress >= 0;
    for (let index = 0; index < 24; index++) {
      const angle = index * Math.PI / 12 - Math.PI / 2;
      const bright = turning && index < progress;
      pen.fillStyle = bright ? '#8ff5ef' : '#786142';
      pen.fillRect(Math.round(Math.cos(angle) * 10) - 1, Math.round(Math.sin(angle) * 10) - 1, 2, 2);
    }
    pen.fillStyle = turning ? '#a3f3e8' : '#ffda83';
    pen.fillRect(-4, -6, 8, 2);
    pen.fillRect(-6, -4, 3, 3);
    pen.fillRect(-7, -2, 3, 5);
    pen.fillRect(-5, 2, 3, 3);
    pen.fillRect(-3, 4, 8, 2);
    for (let column = 0; column < 5; column++) {
      pen.fillRect(3 + column, -9 + column, 1, 9 - column * 2);
    }
    pen.fillStyle = '#fff6d3';
    pen.fillRect(-4, -6, 6, 1);
    pen.fillRect(-2, 4, 4, 1);
    pen.restore();
  }

  function addTurnControl() {
    if (!hud.commands || hud.simple || hud.touchLesson || B.opening || B.watching || B.p.isAI) return;
    const dial = h('canvas', { width: 24, height: 24 });
    const button = h('button', { type: 'button', class: 'bt-turn', hidden: true, 'aria-keyshortcuts': 'E' }, dial);
    hud.turnButton = button;
    hud.turnDial = dial;
    // 按下立即请求，触控抬起产生的合成单击不再请求第二次。其他手指照常控制行驶和瞄准。
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.stopPropagation();
      event.preventDefault();
      askToTurn();
    });
    button.addEventListener('click', event => {
      if (event.detail === 0) askToTurn();
    });
    if (touchUI || hud.deck) hud.commands.append(button);
    else hud.stage.append(button);
  }

  function updateTurnControl() {
    const button = hud.turnButton;
    if (!button) return;
    const hidden = !turnInputOpen();
    if (button.hidden !== hidden) button.hidden = hidden;
    if (hidden) return;
    const turn = B.p.turn;
    const disabled = !api.canTurn();
    if (button.disabled !== disabled) button.disabled = disabled;
    const direction = turn?.targetFacing ?? -B.p.facing;
    const progress = turn ? Math.round(turn.progress * 24) : -1;
    if (hud.turnDirection === direction && hud.turnProgress === progress) return;
    hud.turnDirection = direction;
    hud.turnProgress = progress;
    button.classList.toggle('turning', !!turn);
    drawTurnDial(hud.turnDial, direction, progress);
  }

  // 模式归本场战斗所有。仅复位扳机，正在按住的方向键和摇杆继续生效。
  function toggleFireMode(mode) {
    if (!hud.fireControls || B.intro || hud.switchLesson || B.p.dead || B.done || B.ending ||
        B.watching || ['raising', 'asked'].includes(B.surrender)) return;
    B.fireMode = B.fireMode === mode ? null : mode;
    B.keys.fire = B.keys.space = B.keys.pointer = B.keys.tap = B.p.fireHeld = B.p.release = false;
    for (const button of hud.fireControls.children)
      button.setAttribute('aria-pressed', String(B.fireMode === button.dataset.mode));
  }
  // 鼠标、触屏与空格共用一个扳机。按下又松开都在两帧之间时只记一次，下一步即消费；
  // 不把装填中点过的扳机排队到未来，也不把失焦、系统取消触控误当成主动松手。
  function trigger(source, down, cancel = false) {
    if (B.watching || B.done || B.opening?.pinned) return;
    // 跳过驶入的这一按仍在判定长按。提前松手、触控取消或移出画布都只结束跳片。
    if (source === 'pointer' && hud.entryHold) {
      if (!down) hud.entryHold = 0;
      return;
    }
    if (hud.switchLesson) {
      hud.switchFireHeld[source] = down && !cancel;
      return;
    }
    if (hud.switchFireHeld?.[source]) {
      if (!down) hud.switchFireHeld[source] = false;
      return;
    }
    if (B.ending) return;
    // 空格由键盘入口确认白旗，鼠标扳机仍可用于拒绝投降。
    if (down && !cancel && source === 'pointer' && !B.trial && ['raising', 'asked'].includes(B.surrender)) {
      api.skipSurrenderAnimation();
      api.refuseSurrender();
      feel.opponentExit = null;
      updateSurrenderAction();
    }
    const k = B.keys, was = k.fire;
    // 从未移动鼠标时也能用空格开第一发。沿用触控板的固定初始点，已有指向不覆盖，也不跟踪敌车。
    if (down && !B.aimScreen) B.aimScreen = [W * 0.72, H * 0.62];
    k[source] = down;
    k.fire = !!(k.pointer || k.space);
    if (was && !k.fire) {
      k.tap = !cancel;
      if (cancel) B.p.fireHeld = B.p.release = false;
    }
  }
  // 普通驶入可一击跳过。沿用原指针捕获和瞄准坐标，持续按下才从跳片转为开火。
  // 序战分镜、对话、试驾和教学仍独占本次输入，空格也始终按原规则跳片。
  function skipEntryPointer(e) {
    if (!B.intro) return false;
    const handover = e.button === 0 && B.intro.mode === 'cine' && !B.intro.reel && !B.intro.vn &&
      !B.opening && !B.gunLesson && !B.trial && !B.watching;
    advanceIntro();
    if (!handover || B.intro || hud.switchLesson) return true;
    hud.entryHold = 0.22;
    return false;
  }
  // 与正常扳机共用战斗时钟。窗口失焦或暂停时清空等待，不把操作延迟到恢复后。
  function entryHoldStep(dt) {
    if (!hud.entryHold) return;
    hud.entryHold = Math.max(0, hud.entryHold - dt);
    if (!hud.entryHold) trigger('pointer', true);
  }
  function clearInput(event) {
    if (!B) return;
    B.turnRequested = false;
    hud.entryHold = 0;
    hud.pressed = null;
    hud.driveInputs = null;
    // 切窗可能收不到原来的松键。清除教学拦下的旧扳机，下一次真实按下即可开炮。
    // 教学开始和切组时主动清键仍保留长按保护，转屏只会丢失触点。
    if (event?.type === 'blur') {
      hud.switchRHeld = false;
      if (hud.switchFireHeld) hud.switchFireHeld.space = false;
    }
    if (hud.switchFireHeld && (event?.type === 'blur' || event?.type === 'sa-shell-rotate')) {
      hud.switchFireHeld.pointer = false;
    }
    for (const key of Object.keys(B.keys)) B.keys[key] = false;
    // 失焦时下一帧可能暂时不跑规则更新，立即清掉缓存方向，避免四足在恢复窗口后继续倒车。
    B.p.dir = 0;
    B.p.fireHeld = B.p.release = false;
    if (hud.resetTouch) hud.resetTouch();
    if (hud.action) { hud.hover = null; hud.action.style.removeProperty('--fill'); }
  }
  // 上行进入匝道，下行让四足在限高场地收膝。动作可有多个来源，松开其中一个不能卸掉另一个。
  const KEYMAP = Object.freeze({
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
    KeyW: 'jump', ArrowUp: 'jump',
    KeyS: 'crouch', ArrowDown: 'crouch',
    Space: 'fire',
  });

  /** 来源只存于本局视图。规则仍读原来的四个布尔值，回放和 AI 不依赖键盘或摇杆。 */
  function driveInput(action, source, down) {
    if (!B) return;
    if (down) {
      const held = hud.driveInputs ??= Object.create(null);
      const owners = held[action] ??= new Set();
      owners.add(source);
      B.keys[action] = true;
      return;
    }
    const owners = hud.driveInputs?.[action];
    if (owners?.delete(source)) B.keys[action] = owners.size > 0;
  }

  /** 组合键不启动动作，但按住油门或扳机后再按修饰键时，原来的松键仍须生效。 */
  function releaseKey(code) {
    if (code === 'KeyR') hud.switchRHeld = false;
    const action = KEYMAP[code];
    if (!action) return;
    if (action === 'fire') {
      if (B.keys.space || hud.switchFireHeld?.space) trigger('space', false);
      return;
    }
    driveInput(action, code, false);
  }

  function onKey(event) {
    if (!B || B.done || SA.current !== 'battle') return;
    const { code, repeat } = event;
    if (event.type === 'keyup') {
      releaseKey(code);
      return;
    }
    if (!SA.Input.canStart(event) || document.querySelector('#modal')?.hidden === false) return;

    // 在切炮教学等会消费普通按键的分支之前归还 Tab。只拦截正在交火的裸按键。
    if (code === 'Tab' || /^F[1-4]$/.test(code)) {
      if (event.shiftKey || !hud.deck || SA.Input.editing(document.activeElement) || !commandOpen()) return;
      if (code === 'Tab') {
        event.preventDefault();
        if (!repeat) showPage((hud.page + 1) % hud.pages.length);
      } else if (hud.page) {
        const i = Number(code[1]) - 1;
        const button = hud.page === 1 ? hud.skills[i] : hud.pilots[hud.bank * 4 + i];
        if (!button) return;
        event.preventDefault();
        if (!repeat && !button.disabled) button.click();
      }
      return;
    }

    // 从入场起记录 R 的物理按压，按住跨过教学起点或系统重复事件都不能放行。
    const rHeld = hud.switchRHeld;
    if (code === 'KeyR') hud.switchRHeld = true;
    if (B.trial?.arenaShow && hud.action) {
      if (code === 'Enter' || code === 'NumpadEnter') {
        event.preventDefault();
        if (!repeat) hud.action.click();
        return;
      }
      if (B.watching) return;
    }
    const action = KEYMAP[code];
    if (B.watching) {
      if (!repeat && (action || /^(Enter|NumpadEnter|Escape|KeyQ|Digit\d|Numpad\d)$/.test(code))) {
        event.preventDefault();
        api.leaveTrial();
      }
      return;
    }

    // 普通驶入可用行驶键立即接管。空格只跳片，按住时的系统重复事件不会补射。
    if (B.intro?.mode === 'cine' && !repeat && (action === 'left' || action === 'right')) endIntro();
    if (B.intro) {
      if (!/^(Space|Enter|NumpadEnter|Escape)$/.test(code)) return;
      if (B.intro.mode === 'cine') {
        event.preventDefault();
        if (!repeat) advanceIntro();
      } else if (B.intro.mode === 'ambush') {
        event.preventDefault();
        if (!repeat) ambushSkip();
      }
      return;
    }
    if (/^(Enter|NumpadEnter|Space)$/.test(code) && !repeat && !event.shiftKey &&
        (B.surrender !== 'refused' || code !== 'Space') && acceptBattleResult()) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if ((B.surrender === 'raising' || B.surrender === 'asked') && !B.trial?.arenaShow) return;
    if (B.p.dead || B.ending || B.opening?.pinned) return;
    if (hud.switchLesson) {
      event.preventDefault();
      if (code === 'Space') trigger('space', true);
      if (code === 'KeyR' && !repeat && !rHeld) selectWeapon(hud.switchTo, true);
      return;
    }
    if (action) {
      event.preventDefault();
      if (repeat) return;
      if (action === 'fire') trigger('space', true);
      else driveInput(action, code, true);
      return;
    }
    if (repeat) return;
    if (code === 'KeyE' && !event.shiftKey) {
      if (turnInputOpen()) {
        event.preventDefault();
        askToTurn();
      }
      return;
    }
    if (hud.fireControls) {
      const mode = { KeyF: 'auto', KeyG: 'all', KeyX: 'hold' }[code];
      if (mode) {
        toggleFireMode(mode);
        return;
      }
    }
    if (code === 'KeyQ') {
      if (hud.vent && !hud.vent.disabled) hud.vent.click();
      return;
    }
    if (B.opening?.lesson) return;
    // 学过的 R 在实战继续轮换可用武器。数字键按原槽位选择，前一组损坏不会使编号移动。
    if (code === 'KeyR' && !rHeld) {
      const slots = hud.weaponSlots;
      const current = slots.indexOf(B.p.sel);
      const order = [...slots.slice(current + 1), ...slots.slice(0, current)];
      const next = order.find(id => B.p.weapons.some(weapon => (weapon.group || weapon.cell.id) === id && !weapon.blocked));
      if (next) selectWeapon(next);
      return;
    }
    if (/^(Digit|Numpad)[0-9]$/.test(code)) {
      const number = Number(code.at(-1));
      const id = hud.weaponSlots[number === 0 ? 9 : number - 1];
      if (id) selectWeapon(id);
    }
  }

  // 主动查分才展开比例。大字是各项得分，小字标出计算依据，总分直接取未舍入的裁决结果。
  function scoreCard() {
    const text = SA.Config.text.bind(SA.Config), scores = api.clockScores(), parts = api.clockBreakdown();
    const row = (key, weight) => h('tr', {}, h('th', { scope: 'row' }, text('score_' + key)),
      ['p', 'e'].map(side => {
        const fraction = parts[side][key], percent = (fraction * 100).toFixed(1);
        return h('td', {}, (fraction * weight).toFixed(1),
          h('small', { 'aria-label': text('score_' + key + '_aria', percent, weight) }, percent + '% × ' + weight));
      }));
    return h('div', { class: 'score-card' },
      h('table', {},
        h('thead', {}, h('tr', {}, ['score_title', 'score_player', 'score_enemy'].map(key => h('th', { scope: 'col' }, text(key))))),
        h('tbody', {}, row('damage', T.SCORE_DAMAGE_WEIGHT * 100), row('remaining', T.SCORE_HP_WEIGHT * 100)),
        h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, text('score_total')),
          ['p', 'e'].map(side => h('td', {}, (scores[side] * 100).toFixed(1)))))),
      h('p', {}, text('score_hint')), h('p', {}, text('score_draw', T.SCORE_TIE_EPSILON * 100)));
  }

  // Esc 暂停和点比分牌共用一块小铁牌。弹窗开着时战斗不推进（见 loop）。
  // 挂在 window 的捕获阶段并截住事件：全局的「Esc 关弹窗」在 document 上，不截的话刚弹出就被它关掉
  function onPauseKey(e) {
    if (e.key === 'Escape' && !e.repeat && SA.Input.canStart(e)) pauseBattle(e);
  }
  function pauseBattle(e) {
    if (!B || B.done || B.ending || B.watching || SA.current !== 'battle' || B.intro || (B.surrender && B.surrender !== 'refused' && !B.trial?.arenaShow) || B.p.dead) return;
    if (!document.querySelector('#modal').hidden) return;
    e.preventDefault(); e.stopPropagation();
    clearInput();
    SA.UI.dialog(SA.Config.text('battle_view_paused'), hud.clock && !hud.clock.disabled ? [scoreCard()] : [], [
      ...(!B.opening ? [{ label: SA.Config.text('battle_view_retreat'), onClick: () => { if (hud.leave) hud.leave(); } }] : []),
      ...(!SA.RELEASE ? [{ label: SA.Config.text('controls_title'), onClick: () => SA.UI.controls() }] : []),
    ], SA.Config.text('battle_view_continue'));
  }

  // 实时对局固定一倍速。存储偏好和后台预览值都不能改变驾驶与装填时间。
  function gameSpeed() { return 1; }
  function speedSlider() {
    if (T.GAME_SPEED_MIN === T.GAME_SPEED_MAX) return null;
    const out = h('b', {}, `${gameSpeed().toFixed(2)}×`);
    const status = h('span', { 'aria-live': 'polite' });
    const range = h('input', { type: 'range', min: T.GAME_SPEED_MIN, max: T.GAME_SPEED_MAX, step: T.GAME_SPEED_STEP, value: gameSpeed(), 'aria-label': SA.Config.text('battle_view_speed_aria'),
      oninput: () => { B.speed = +range.value; out.textContent = `${B.speed.toFixed(2)}×`; status.textContent = ''; },
      onchange: async () => {
        range.blur(); range.disabled = true;
        const speed = +range.value;
        status.textContent = SA.Config.text('battle_view_speed_saving');
        try {
          // 服务端在配置锁内只改 GAME_SPEED，避免整份覆盖同时保存的模块作者数据。
          const saved = await fetch('/__battle-speed/save', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ gameSpeed: speed }) });
          const result = await saved.json().catch(() => ({}));
          if (!saved.ok || !result.ok) throw new Error(result.error || `写入配置 HTTP ${saved.status}`);
          K.GAME_SPEED = result.gameSpeed;
          SA.Config.get('modules').K.GAME_SPEED = result.gameSpeed;
          status.textContent = SA.Config.text('battle_view_speed_saved');
        } catch (error) {
          B.speed = gameSpeed(); range.value = B.speed; out.textContent = `${B.speed.toFixed(2)}×`;
          status.textContent = SA.Config.text('battle_view_speed_save_failed');
          SA.UI.toast(SA.Config.text('battle_view_speed_save_failed_detail', error.message));
        } finally { range.disabled = false; }
      } });
    return h('label', { class: 'bt-speed', title: SA.Config.text('battle_view_speed_title') }, SA.Config.text('battle_view_speed'), range, out, status);
  }

  // ---------- 手机双圈操作（.touchui）：左圈开车、右圈瞄准 + 开火 ----------
  // 左圈固定在左下：按住往右推前进、往左拉倒车（只看横向），松手摇杆回中、车停下。
  // 右圈始终按相对位移瞄准，战场和特写按实际落点瞄准。按下时锁定这一指的坐标系，
  // 拖出原区域也不跳变。按钮间隙、仪表与提示牌不接管扳机。
  //   按着就是按住开火（准星收紧，收满自动打，机枪一直打），抬手打出去。两个圈可以同时按。
  // 整块战斗界面 touch-action: none（css），浏览器不会把双指 / 双击当成缩放。
  function pxRing(r, w, col, fill) {
    const n = r * 2 + 2, c = document.createElement('canvas'); c.width = c.height = n; c.className = 'px-img';
    const x = c.getContext('2d');
    for (let py = 0; py < n; py++) for (let px = 0; px < n; px++) {
      const dd = Math.hypot(px + 0.5 - n / 2, py + 0.5 - n / 2);
      let col2 = null;
      if (dd > r + 1) continue;
      else if (dd > r) col2 = P.black;
      else if (dd > r - w) col2 = dd > r - 1 && px + py < n ? P.brass[3] : col;
      else if (dd > r - w - 1) col2 = P.black;
      else col2 = fill;
      if (!col2) continue;
      x.fillStyle = col2; x.fillRect(px, py, 1, 1);
    }
    c.style.width = `${n * 2}px`; c.style.height = `${n * 2}px`;
    return c;
  }
  const STICK_R = 26;
  // 竖屏只用仪表与摇杆之间的剩余空间。截取同一帧、同一镜头的原图，不把伤害数字和大准星再放大一遍。
  // 裁框以主画面的逻辑像素保存，点按时反解到原画面的同一点。敌车移动不改写玩家准星。
  // 空场不把同阵营第二辆车当敌车放大。只跟踪位于镜内的近身目标，静场时收起特写。
  function scopeTarget(cars) {
    if (!B.gauntlet) return cars.find(car => car.target) || cars[1];
    if (!hud.scopeFits || B.gauntlet.quiet) return null;
    const cam = B.cam;
    const inside = (x, y) => x > cam.x && x < cam.x + cam.w && y > cam.y && y < cam.y + cam.h;
    let visibleCar;
    for (const car of cars) {
      if (!car.target || !inside(car.cx, car.cy)) continue;
      if (!visibleCar || Math.abs(car.cx - B.p.pivX) < Math.abs(visibleCar.cx - B.p.pivX)) visibleCar = car;
    }
    if (visibleCar) return visibleCar;
    let nearest = null;
    for (const m of B.mobs) {
      if (m.falling || m.dead || m.withdraw || m.kind === 'supply_cart' || !inside(m.x, m.y - m.h / 2)) continue;
      if (!nearest || Math.abs(m.x - B.p.pivX) < Math.abs(nearest.x - B.p.pivX)) nearest = m;
    }
    if (!nearest) return null;
    const { x, y, w, h } = nearest;
    return { cx: x, cy: y - h / 2, x0: x - w / 2, x1: x + w / 2, y0: y - h, y1: y };
  }
  function drawScope(box) {
    const c = hud.scope, show = !!box && hud.scopeFits;
    if (!show) {
      if (hud.crop) { hud.crop = null; c.classList.remove('on'); }
      return;
    }
    const cam = B.cam, aspect = c.width / c.height;
    const h = Math.min(H, W / aspect, Math.max(5 * C, box.y1 - box.y0 + C, (box.x1 - box.x0 + 2 * C) / aspect) * cam.z);
    const w = h * aspect;
    const x = clamp((box.cx - cam.x) * cam.z - w / 2, 0, W - w);
    const y = clamp((box.cy - cam.y) * cam.z - h / 2, 0, H - h);
    if (!hud.crop) c.classList.add('on');
    hud.crop = { x, y, w, h };
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(dg.canvas, x * DPX, y * DPX, w * DPX, h * DPX, 0, 0, c.width, c.height);
    // 小十字留空中心，精瞄时仍能看见哪一格还在车上。
    if (!B.aimScreen) return;
    const ax = Math.round((B.aimScreen[0] - x) * c.width / w), ay = Math.round((B.aimScreen[1] - y) * c.height / h);
    ctx.save(); ctx.translate(ax, ay);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = P.black; ctx.fillRect(6, -3, 16, 6);
      ctx.fillStyle = P.brass[3]; ctx.fillRect(7, -1, 14, 2);
    }
    ctx.restore();
  }

  function touchPads() {
    const base = pxRing(STICK_R, 3, P.brass[2], 'rgba(11,14,21,0.5)');
    // 圈里左右两枚小三角：往哪边推就往哪边开
    const bx = base.getContext('2d'), n = base.width;
    for (const [col, grow] of [[P.black, 1], [P.brass[3], 0]]) for (const dir of [-1, 1]) for (let i = 0; i < 5; i++) {
      const x0 = Math.round(n / 2 + dir * (STICK_R - 7) - dir * i), hh = 4 - i;
      bx.fillStyle = col; bx.fillRect(x0 - grow, Math.round(n / 2) - hh - grow, 1 + grow * 2, hh * 2 + 1 + grow * 2);
    }
    hud.knob = pxRing(11, 11, P.brass[2]);
    hud.knob.classList.add('bt-knob');
    hud.stick = h('div', { class: 'bt-stick' }, base, hud.knob);
    hud.move = hud.stick;
    hud.aimHome = h('div', { class: 'bt-aimhome' }, h('i'), h('span', {}, SA.Config.text('battle_view_aim_pad')));
    hud.aimRing = h('div', { class: 'bt-aimring' }, pxRing(22, 2, P.brass[2]));
    hud.fireBtn = hud.aimHome;   // 教程讲开火时让右圈的待命位发光
  }
  // 右圈：没按时停在右下的待命位（半透明），按下就跳到手指下面
  function placeAimRing(x, y, on) {
    const r = hud.aimRing;
    if (!r || !r.isConnected) return;
    if (x == null) { const b = hud.aimHome.firstChild.getBoundingClientRect(); x = b.left + b.width / 2; y = b.top + b.height / 2; }
    r.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    r.classList.toggle('on', !!on);
  }
  function bindTouch(root, toNative) {
    let stick = null, aim = null;
    const stickMove = (e) => {
      const b = hud.stick.getBoundingClientRect(), R = b.width / 2 - 8;
      const dx = clamp(e.clientX - (b.left + b.width / 2), -R, R), dy = clamp(e.clientY - (b.top + b.height / 2), -R, R);
      hud.knob.style.transform = `translate(${Math.round(dx / 2) * 2}px, ${Math.round(dy / 2) * 2}px)`;
      driveInput('left', 'stick', dx < -R * 0.22);
      driveInput('right', 'stick', dx > R * 0.22);
      const climbThresh = B.ter?.ramps?.length ? 0.34 : 0.55;
      // 上推进入匝道，下拉收膝。
      driveInput('jump', 'stick', dy < -R * climbThresh);
      driveInput('crouch', 'stick', dy > R * 0.55);
      hud.stick.classList.toggle('climbing', !!(B.ter?.ramps?.length && B.keys.jump));
      hud.stick.classList.toggle('on', B.keys.left || B.keys.right || B.keys.jump || B.keys.crouch);
    };
    const stickEnd = () => {
      stick = null;
      for (const action of ['left', 'right', 'jump', 'crouch']) driveInput(action, 'stick', false);
      hud.knob.style.transform = '';
      hud.stick.classList.remove('on', 'climbing');
    };
    const aimScope = (e) => {
      const r = hud.scope.getBoundingClientRect(), a = hud.crop;
      if (!a || !r.width || !r.height) return;
      B.aimScreen = [a.x + a.w * clamp((e.clientX - r.left) / r.width, 0, 1),
        a.y + a.h * clamp((e.clientY - r.top) / r.height, 0, 1)];
    };
    root.addEventListener('pointerdown', (e) => {
      if (!B || B.done || B.opening?.pinned) return;
      if (skipResultClick(e)) return;
      if (B.watching && B.trial?.arenaShow) return;
      if (hud.stick.contains(e.target)) {
        e.preventDefault();
        if (B.intro?.mode === 'cine') endIntro();
        if (B.intro || stick != null) return;
        stick = e.pointerId; try { root.setPointerCapture(e.pointerId); } catch (_) { /* 合成事件没有活动指针 */ }
        stickMove(e); return;
      }
      if (e.target.closest('button, input, a, select, .vn')) return;   // 武器键、泄压、撤退、对话框照常点
      const abs = e.target === cv, scope = e.target === hud.scope && !!hud.crop;
      if (!abs && !scope && !hud.aimHome.contains(e.target)) return;
      e.preventDefault();
      if (skipEntryPointer(e) || aim) return;
      aim = { id: e.pointerId, abs, scope, x: e.clientX, y: e.clientY };
      try { root.setPointerCapture(e.pointerId); } catch (_) { /* 合成事件没有活动指针 */ }
      if (aim.scope) aimScope(e);
      else if (abs) B.aimScreen = toNative(e);
      else if (!B.aimScreen) B.aimScreen = [W * 0.72, H * 0.62];
      trigger('pointer', true);
      if (!aim.scope) placeAimRing(e.clientX, e.clientY, true);
    });
    root.addEventListener('pointermove', (e) => {
      if (!B) return;
      if (e.pointerId === stick) { stickMove(e); return; }
      if (!aim || e.pointerId !== aim.id) return;
      if (aim.scope) { aimScope(e); return; }
      if (aim.abs) { const [x, y] = toNative(e); B.aimScreen = [clamp(x, 0, W), clamp(y, 0, H)]; }
      else {
        // 触控板：手指走多少，准星按画布比例走 1.6 倍
        const k = 1.6 * W / Math.max(1, cv.getBoundingClientRect().width);
        B.aimScreen = [clamp(B.aimScreen[0] + (e.clientX - aim.x) * k, 0, W), clamp(B.aimScreen[1] + (e.clientY - aim.y) * k, 0, H)];
        aim.x = e.clientX; aim.y = e.clientY;
      }
      placeAimRing(e.clientX, e.clientY, true);
    });
    const end = (e) => {
      if (e.pointerId === stick) { stickEnd(); return; }
      if (aim && e.pointerId === aim.id) { aim = null; if (B) trigger('pointer', false, e.type !== 'pointerup'); placeAimRing(null, null, false); }
    };
    hud.resetTouch = () => { stickEnd(); aim = null; placeAimRing(null, null, false); };
    // 转屏或仪表换行使特写收起时，只取消这根瞄准指，别打断另一只手的移动。
    hud.cancelScope = () => { if (aim?.scope) { aim = null; trigger('pointer', false, true); } };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('lostpointercapture', end);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    // iOS Safari 的双指缩放手势不走 touch-action，单独拦一下；双击放大也拦掉
    for (const ev of ['gesturestart', 'gesturechange', 'dblclick']) root.addEventListener(ev, (e) => e.preventDefault());
    requestAnimationFrame(() => placeAimRing(null, null, false));
  }

  function holdBtn(label, key, cls = '') {
    const b = h('button', { class: `btn ${cls}` }, label);
    const set = down => event => {
      event.preventDefault();
      if (!B) return;
      if (key === 'fire') B.keys.fire = down;
      else driveInput(key, 'button', down);
    };
    b.addEventListener('pointerdown', set(true));
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, set(false));
    return b;
  }

  function tick(stepTime) {
    if (!B) return;
    // 试装钟楼按战斗步累计贴边时间。重绘、暂停和开场动画不推进墙角。
    if (!B.intro && !B.watching) feel?.landscape?.tick?.(stepTime);
    entryHoldStep(stepTime);
    if (B.watching) {
      feel.tail += stepTime;
      if (feel.show) showStep(stepTime / (B.trial.pace ?? 1));
      B.p.anim.step(stepTime); B.e.anim.step(stepTime);
    }
    // 命中阻力只作用于飞散物和贯穿过程。用同一曲线换算本帧起止时刻，回速结束后不补算慢掉的时间。
    // 操作、装填、飘字与音频仍跟实际战斗时间。
    let dt = stepTime;
    if (feel?.jolt?.ramp) {
      const t = B.t + feel.tail;
      dt = impactTime(t) - impactTime(Math.max(t - stepTime, feel.jolt.at));
    }
    wreckStep(dt);
    feel.depth.step(dt, B.p, effectsOn() && !B.trial?.originalView && !B.opening);
    if (BA && !B.intro?.reel) BA.tick(stepTime);
    // 弹体入膛后，两次夯实驱动炮座，第二次闭锁从两侧泄压。只按物理时钟跨点发一次。
    if (B.opening?.pinned && !B.opening.fired && effectsOn()) {
      const age = B.t - B.opening.pinned;
      for (const at of [4.05, 4.52]) if (age >= at && age - stepTime < at) {
        const w = B.e.weapons.find(w => w.cell.id === 'cannon_giant');
        const [x, y] = modCenter(B.e, w.layer, w.r, w.c);
        const locked = at === 4.52;
        B.shake = locked ? 5 : 3;
        for (const dir of [-1, 1]) for (let i = 0; i < (locked ? 13 : 5); i++) {
          vpart('steam', x + 31 * dir, y + 16, dir * vr(42, 130), vr(-63, -18), vr(0.17, 0.44));
        }
      }
    }
    stepParts(dt);
    for (const t of B.texts) { t.life -= stepTime; t.y -= 42 * stepTime; }
    tickDmg(stepTime);
    compact(B.texts, t => t.life > 0);
    B.shake = Math.max(0, B.shake - stepTime * 14);
  }

  // 独立比稿页也按实战固定步推进，拖动进度时从触发点重放。
  function stepParts(dt) {
    for (const p of B.parts) {
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.type === 'glance') p.vy += 300 * dt;
      if (p.type === 'grit') p.vx *= Math.exp(-3.4 * dt);
      if (p.type === 'fold' && p.col.loose && !p.down) {
        p.vy += 760 * dt;
        const floor = groundAt(p.x) - 4;
        if (p.y >= floor) {
          p.down = true; p.y = floor; p.vx = p.vy = 0; p.life = 0.17;
          BA?.event('land', { x: p.x });
        }
      }
      if (p.type === 'rubble' || p.type === 'shard' && !B.trial?.originalView) {
        // 水面接住下落的机械件，沿水线短暂沉没；已停稳处被挖空后重新下落。
        if (p.col?.piece) {
          // 乙稿片件初速较高，按样机的指数阻力收束，触地仍按当前地形逐步碰撞。
          if ((p.col.size || p.col.cut) && !p.down) p.vx *= Math.exp(-2 * dt);
          const line = B.ter?.works?.water?.surfaceAt(p.x);
          if (line != null && p.y >= line) {
            BA?.actions?.land(p, true);
            p.y = line + 2; p.vx = p.vy = 0; p.down = true;
            p.life = Math.min(p.life, 0.18);
            continue;
          }
          if (p.down) {
            const floor = groundAt(p.x) - 1;
            if (p.y < floor - 1) p.down = false;
            else p.y = floor;
          }
        }
        // 细片比整件更轻，首次触地后短弹两下再停稳。尚未落地时不在空中淡没。
        if (!p.down) {
          p.vy += 760 * dt;
          const chunk = p.type === 'rubble';
          if (chunk) p.col.angle += Math.sign(p.vx) * p.spin * 0.55 * dt;
          const floor = groundAt(p.x) - (chunk ? p.col.h / 2 : 1);
          if (p.y >= floor && p.vy >= 0) {
            if (p.col?.piece) BA?.actions?.land(p, false);
            p.y = floor; p.vy *= -0.34; p.vx *= 0.5;
            if (Math.abs(p.vy) < 36) {
              p.down = true; p.vx = p.vy = 0;
              if (chunk) p.col.angle = 0;
            }
          }
          p.life = Math.max(0.45, p.life);
        }
      } else if (p.type === 'casing') {
        if (!p.down) {
          p.vy += 680 * dt;
          const gy = groundAt(p.x) - 1;
          if (p.y >= gy && p.vy >= 0) {
            p.y = gy; p.vy *= -0.36; p.vx *= 0.52; p.spin *= 0.5;
            if (Math.abs(p.vy) < 42) { p.down = true; p.vx = p.vy = 0; }
          }
        }
      } else if (p.type === 'droplet') {
        p.vy += 580 * dt;
        p.vx *= Math.exp(-1.5 * dt);
        const gy = groundAt(p.x);
        if (p.y > gy) { p.y = gy; p.vy *= -0.18; p.vx *= 0.45; p.life = Math.min(p.life, 0.08); }
      } else if (p.type === 'ember') {
        p.vy += 520 * dt;
        p.vx *= Math.exp(-1.2 * dt);
        const gy = groundAt(p.x);
        if (p.y > gy) { p.y = gy; p.vy *= -0.35; p.vx *= 0.65; }
      } else if (p.type === 'smoke_billow') {
        p.vx *= Math.exp(-2.2 * dt);
        p.vy *= Math.exp(-1.1 * dt);
      } else if (p.type === 'debris' || p.type === 'soilChip' || p.type === 'spark' || p.type === 'dust' || p.type === 'shard') {
        p.vy += 660 * dt;
        const gy = groundAt(p.x);
        if (p.y > gy) { p.y = gy; p.vy *= -0.3; p.vx *= 0.6; }
      }
      if (p.type === 'smoke' || p.type === 'steam') p.vx *= 0.98;
    }
    compact(B.parts, p => p.life > 0);
  }

  // ---------- 开场：第一关的教程（箭头指着自己的部件讲解）+ 每场的开战动画 ----------
  // 开场期间战斗不推进（step 不跑），镜头由这里直接摆；结束后交还给 battle.js 的镜头，它会自己平滑拉回
  const easeIO = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
  // 保留读车和扫过场地的时间，只收紧徽章落下至淡出的间隔。此时尚未开始比赛计时。
  const CINE = { pIn: 0.7, pHold: 1.1, pan: 2.1, eHold: 2.4, back: 3.0, drop: 2.8, land: 3.08, fire: 3.36, stamp: 3.54, fade: 4.08, end: 4.4 };
  const CZ = 2.3;
  // bottom：画面下沿对准的世界 y（战斗镜头是地面往下 60）
  function camAt(cx, z, bottom = GROUND + 60) {
    const cam = B.cam;
    cam.z = z; cam.w = W / z; cam.h = H / z;
    cam.x = cx - cam.w / 2; cam.y = bottom - cam.h;
  }
  const camBottom = () => B.cam.y + B.cam.h;
  const camCx = () => B.cam.x + B.cam.w / 2;
  const _sceneSideBoxBuf = {};
  function sideBox(s, out = null) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    SA.V.each(s.v, (cell, r, c) => {
      if (!alive(cell)) return;
      const b = modBox(s, r, c, cell);
      x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); y0 = Math.min(y0, b.y0); y1 = Math.max(y1, b.y1);
    });
    const box = out || {};
    box.x0 = x0; box.x1 = x1; box.y0 = y0; box.y1 = y1; box.cx = (x0 + x1) / 2; box.cy = (y0 + y1) / 2;
    return box;
  }
  // 教程要指的部件：驾驶舱 / 底盘 / 锅炉 / 机枪（没有机枪就指第一件武器）
  const PART_TEST = {
    cockpit: (id) => SA.isCockpit(id),
    track: (id) => id === 'track' || !!M[id].load,
    boiler: (id) => !!M[id].supply,
    mg: (id) => /^mg/.test(id) && !!M[id].dmg,
    weapon: (id) => SA.isGun(id),
  };
  function findPart(s, part) {
    for (const test of [PART_TEST[part], part === 'mg' ? PART_TEST.weapon : null]) {
      if (!test) continue;
      let hit = null;
      SA.V.each(s.v, (cell, r, c) => { if (!hit && alive(cell) && test(cell.id)) hit = { r, c, id: cell.id }; });
      if (hit) return hit;
    }
    return null;
  }
  function beginIntro(opts) {
    const I = { mode: 'cine', t: 0, clock: 0, home: { ...B.cam }, from: null, focus: null, arrows: null, puffs: [], vn: null, shook: {} };
    B.intro = I;
    if (opts.ambush) { beginAmbush(I, opts.ambush); return; }
    if (B.opening) {
      // 车辆、镜头和声音共用分镜时钟。只改显示位置，不预扣装填、冷却或战斗时间。
      const p = sideBox(B.p), e = sideBox(B.e), home = camCx();
      const z = Math.min(1.78, 526 / (GROUND - e.y0));
      I.reel = {
        drive: { p: [0.85, 5.35], e: [6.35, 11.35] },
        camera: [[0, p.cx - 24, 2.26, 743], [5.05, p.cx + 36, 2.06, 749],
          [6.95, e.cx - 35, z, 721], [11.5, e.cx + 6, z + 0.08, 716],
          [14.5, home, I.home.z, GROUND + 90], [16.45, home, I.home.z, GROUND + 60]],
        cues: [[0, 'entry'], [6.45, 'queen']], end: 16.45,
      };
      I.entry = { p: p.cx - 24 - W / 2 / 2.26 - p.x1 - 14, e: e.cx - 35 + W / 2 / z - e.x0 + 16 };
      I.dx = { ...I.entry }; I.spd = { p: 0, e: 0 };
      // 播放和逐句快进共用同一张时间表。前两句随两车入场，末两句对齐扩音器的两段拟声。
      const lines = prologueLines('host');
      const slots = [[2.55, 5.45, 'host-left'], [7.65, 11.15, 'host-right'], [11.55, 13.75, 'host'], [13.75, 16.15, null, 1]];
      I.reel.captions = slots.slice(-Math.max(2, lines.length)).map(([from, to, cue, phrase = 0], i) => {
        if (cue) I.reel.cues.push([from, cue]);
        return [from, to, lines[i], phrase];
      });
      I.reel.cues.sort((a, b) => a[0] - b[0]);
      hud.lessons = prologueLines(touchUI ? 'touch' : 'desktop');
      hud.root.classList.add('bt-film');
      cv.style.filter = 'brightness(0)';
      reelStep(I, 0);
      return;
    }
    // 正式挑战保留开战动画，教学仅供专门的预览入口使用，不阻断玩家开火。
    const tut = !B.opening && opts.mode !== 'campaign' && SA.Story && SA.Story.tutorial(opts, touchUI ? 'touch' : 'desktop');
    if (!tut) {
      I.from = { cx: camCx(), z: B.cam.z, bot: camBottom() };
      // 减少动态时从全景接徽章；正常重试仍走完整入场并播放入场音乐。
      if (feel.reduced) {
        I.short = true;
        I.t = I.fromT = CINE.drop;
      }
      if (!feel.reduced) {
        // 以车头越过画幅边缘为第一帧。只移动绘制坐标，跳过和看完的出生点、冷却与弹道完全一样。
        I.entry = { p: I.home.x - sideBox(B.p).x1 - 16, e: I.home.x + I.home.w - sideBox(B.e).x0 + 16 };
        I.dx = { ...I.entry };
        I.spd = { p: 0, e: 0 };
      }
      return;
    }
    I.mode = 'tutor';
    const box = sideBox(B.p);
    I.arrows = tut.parts.map(p => {
      const at = findPart(B.p, p.part);
      if (!at) return null;
      const b = modBox(B.p, at.r, at.c, at.id), mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
      // 箭头从车外指向部件：方向取车中心 → 部件；底盘在最下面，改成从车头斜上方指过去
      let dx = mx - box.cx, dy = my - box.cy;
      if (p.part === 'track' || Math.hypot(dx, dy) < 6) { dx = -1; dy = -0.35; }
      const n = Math.hypot(dx, dy); dx /= n; dy /= n;
      const reach = Math.min((b.x1 - b.x0) / 2 / Math.max(0.01, Math.abs(dx)), (b.y1 - b.y0) / 2 / Math.max(0.01, Math.abs(dy)));
      return { part: p.part, label: p.label, b, mx, my, ox: dx, oy: dy, reach };   // o = 由车内指向车外的方向
    }).filter(Boolean);
    const lines = tut.intro.map(L => ({ ...L, on: () => { I.focus = null; } }));
    for (const p of tut.parts) {
      if (!I.arrows.some(a => a.part === p.part)) continue;
      for (const L of p.lines) lines.push({ ...L, on: () => { I.focus = p.part; } });
    }
    // 操作教学（旁白）：开车 / 瞄准 / 开火 / 换武器，电脑和触屏各一套；画面上同步演示，对应的真按钮发光
    const ctl = (tut.controls || []).filter(c => c.lines.length);
    if (ctl.length && touchUI && window.innerHeight > window.innerWidth) lines.push({ text: SA.Config.text('battle_view_tutorial_rotate'), on: () => { I.focus = null; } });
    for (const c of ctl) for (const L of c.lines) lines.push({ ...L, on: () => { if (I.focus !== CTL + c.part) I.ctlT = 0; I.focus = CTL + c.part; } });
    I.vn = SA.Story.talk(lines, { host: wrap, cls: `vn-battle${touchUI ? ' vn-touch' : ''}`, onDone: () => {
      SA.Story.mark('tutorial');
      if (B.intro !== I) return;
      I.vn = null; I.mode = 'cine'; I.t = 0; I.from = { cx: camCx(), z: B.cam.z, bot: camBottom() };
    } });
  }
  // ---------- 拦路过场（支线第一次出现，SA.Side）----------
  // 你的车沿着路开进画面停下；对方的车从右边冲进来，急刹横在路上（扬尘、震屏、你头上冒一个「！」）。
  // 接着演这一段的台词（剧情编号 opts.ambush.story，作者在剧情编辑器里写；没写就直接开战），演完接正常开战动画的后半段（徽记 + 「开战！」）。
  // 分镜的车体和步态都从相对终点的有符号位移派生。实车与规则时钟留在开战位置。
  const AMB = { pIn: 2.1, eAt: 1.6, eIn: 0.8, talk: 3.2, run: 140 };
  const introDx = (s) => (B.intro && B.intro.dx ? B.intro.dx[isP(s) ? 'p' : 'e'] || 0 : 0);
  function beginAmbush(I, amb) {
    Object.assign(I, { mode: 'ambush', story: amb.story, dust: [], mark: -1, talked: false, hold: null });
    const pb = sideBox(B.p), eb = sideBox(B.e);
    // 镜头框住两车停下的位置（场地两头的路障在框外）；两辆车的起点都在框外
    const x0 = pb.x0 - 60, x1 = eb.x1 + 60, z = clamp(W / (x1 - x0), 1.2, 2.2), cx = (x0 + x1) / 2, half = W / z / 2;
    I.frame = { cx, z };
    I.run = { p: { d0: cx - half - 24 - pb.x1, dur: AMB.pIn }, e: { d0: cx + half + 24 - eb.x0, dur: AMB.eIn } };
    I.dx = { p: I.run.p.d0, e: I.run.e.d0 };
    I.spd = { p: 0, e: 0 };
    camAt(cx, z * 0.94, GROUND + 44);
  }
  function ambushStep(I, dt) {
    I.t += dt;
    const t = I.t, stop = AMB.eAt + AMB.eIn, f = I.frame;
    B.p.anim.step(dt); B.e.anim.step(dt);
    // 你的车缓缓停下；她的车冲得快、刹得急
    const prog = { p: 1 - Math.pow(1 - clamp(t / AMB.pIn, 0, 1), 3), e: 1 - Math.pow(1 - clamp((t - AMB.eAt) / AMB.eIn, 0, 1), 2.4) };
    for (const k of ['p', 'e']) {
      const run = I.run[k], dx = run.d0 * (1 - prog[k]);
      I.spd[k] = dt > 0 ? Math.abs(dx - I.dx[k]) / dt : 0;
      I.dx[k] = dx;
      // 车尾扬尘
      if (I.spd[k] > 50 && Math.random() < dt * (k === 'e' ? 40 : 18)) {
        const b = sideBox(B[k]), back = k === 'p' ? b.x0 + dx : b.x1 + dx;
        I.dust.push({ x: back + vr(-6, 6), y: GROUND - vr(2, 10), vx: (k === 'p' ? -1 : 1) * vr(20, 60), vy: -vr(10, 40), life: vr(0.5, 0.9), max: 0.9, r: vr(5, 10) });
      }
    }
    // 急刹：车头往前一扑、你的车往后一缩，扬一大片尘，你头上冒「！」
    if (t >= stop && !I.shook.stop) {
      I.shook.stop = true;
      B.shake = Math.max(B.shake, 6);
      SA.Dyn.kick(B.e.anim.body, 7); SA.Dyn.kick(B.p.anim.body, -3);
      const b = sideBox(B.e);
      for (let i = 0; i < 26; i++) I.dust.push({ x: b.x0 + vr(-14, (b.x1 - b.x0) * 0.7), y: GROUND - vr(0, 10), vx: vr(-170, 70), vy: -vr(20, 100), life: vr(0.7, 1.4), max: 1.4, r: vr(8, 18) });
      I.mark = 0;
    }
    if (I.mark >= 0) I.mark += dt;
    for (const p of I.dust) { p.life -= dt; const k = Math.exp(-2.6 * dt); p.vx *= k; p.vy = p.vy * k - 12 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    I.dust = I.dust.filter(p => p.life > 0);
    // 镜头：开进来时慢慢推近；刹住以后再往前推一点，等台词
    const zk = t < stop ? 0.94 + 0.06 * easeIO(t / stop) : 1 + 0.06 * easeIO((t - stop) / 0.8);
    camAt(f.cx, f.z * zk, GROUND + 44);
    if (t >= AMB.talk && !I.talked) { I.talked = true; ambushTalk(I); }
    if (I.hold != null && (I.hold -= dt) <= 0) ambushGo(I);
  }
  function ambushTalk(I) {
    let rows = [];
    try { rows = SA.StoryData ? SA.StoryData.get(I.story) : []; } catch (e) { rows = []; }
    const dev = !SA.RELEASE && SA.StoryDev && SA.StoryDev.enabled && SA.StoryDev.enabled();
    if (!rows.length && dev) rows = [{ text: SA.Config.text('battle_view_ambush_dev_hint') }];
    if (!rows.length || !SA.Story) { I.hold = 0.5; return; }   // 还没写台词：停一下直接开战
    I.vn = SA.Story.talk(rows, { host: wrap, cls: `vn-battle${touchUI ? ' vn-touch' : ''}`,
      onDone: () => { if (B.intro !== I) return; I.vn = null; ambushGo(I); },
      // 开发者：对话框上的「编排剧情」直接改这一段，保存后接着开战
      onEdit: SA.RELEASE || !SA.StoryDev || !SA.StoryDev.editor ? null : () => { I.vn = null; SA.StoryDev.editor(I.story, { cont: () => { if (B.intro === I) ambushGo(I); } }); } });
  }
  // 台词演完：接开战动画的后半段（镜头拉回全景、徽记落地、「开战！」）
  function ambushGo(I) {
    if (I.mode !== 'ambush') return;
    Object.assign(I, { mode: 'cine', short: true, hold: null, dx: { p: 0, e: 0 }, spd: null, puffs: [] });
    I.t = I.fromT = CINE.drop - 0.5;
    I.from = { cx: camCx(), z: B.cam.z, bot: camBottom() };
  }
  // 点击 / 空格：开车阶段直接跳到停稳；没台词的停顿直接开战（台词由对话框自己翻）
  function ambushSkip() {
    const I = B.intro;
    if (!I || I.mode !== 'ambush' || I.vn) return;
    if (!I.talked) I.t = Math.max(I.t, AMB.talk - 0.01);
    else if (I.hold != null) ambushGo(I);
  }
  function ambushDraw(I) {
    const Z = DPX;
    dg.setTransform(Z, 0, 0, Z, 0, 0);
    dg.imageSmoothingEnabled = false;
    // 扬尘（碎石路上的黄白土）：按 3 像素对齐的方块，越淡越大
    for (const p of I.dust) {
      const k = p.life / p.max, [sx, sy] = toScreen(p.x, p.y), r = Math.max(3, Math.round(p.r * B.cam.z * (1.5 - k * 0.5) / 3) * 3);
      dg.globalAlpha = Math.min(1, k * 1.6) * 0.75;
      dg.fillStyle = k > 0.55 ? P.steam[2] : P.steam[1];
      dg.fillRect(Math.round((sx - r / 2) / 3) * 3, Math.round((sy - r / 2) / 3) * 3, r, r);
    }
    dg.globalAlpha = 1;
    // 「！」：像素感叹号，弹出来再停住，一秒后淡掉
    if (I.mark >= 0 && I.mark < 1.3) {
      // 6 × 12 格的字形：黑描边、亮黄铜、右边一列暗面；弹出时整体放大，停住后上下轻晃
      const b = sideBox(B.p), [sx, sy] = toScreen(b.cx + I.dx.p, b.y0);
      const u = Math.round(6 * (I.mark < 0.15 ? 1 + 0.5 * (1 - I.mark / 0.15) : 1)), a = I.mark > 1 ? 1 - (I.mark - 1) / 0.3 : 1;
      const x = Math.round(sx - u * 3), y = Math.round(sy - 20 - u * 12 - (I.mark < 0.15 ? 0 : Math.round(Math.sin((I.mark - 0.15) * 9) * 2)));
      const px = (col, cx, cy, w, hh) => { dg.fillStyle = col; dg.fillRect(x + cx * u, y + cy * u, w * u, hh * u); };
      dg.globalAlpha = Math.max(0, a);
      px(P.black, 0, 0, 6, 8); px(P.black, 0, 9, 6, 3);
      px(P.brass[3], 1, 1, 4, 6); px(P.brass[3], 1, 10, 4, 1);
      px(P.brass[1], 4, 1, 1, 6); px(P.brass[1], 4, 10, 1, 1);
      dg.globalAlpha = 1;
    }
    // 开车阶段：右下角提示可以跳过
    if (!I.talked) {
      dg.font = '12px "Microsoft YaHei", sans-serif'; dg.textAlign = 'right'; dg.textBaseline = 'alphabetic';
      dg.fillStyle = P.steam[1]; dg.fillText(SA.Config.text('battle_view_skip_intro'), W - 16, H - 16);
      dg.textAlign = 'start';
    }
  }
  // 普通入场同时驶入；分镜可给双方各自的出发、刹停时间。轮链都以画面里的实际位移推进。
  function driveIn(I, dt) {
    const duration = CINE.end - (I.fromT || 0);
    const remain = clamp((CINE.end - I.t) / duration, 0, 1);
    for (const k of ['p', 'e']) {
      const s = B[k], timing = I.reel?.drive[k];
      let ratio = remain * (0.2 + 0.8 * remain);
      if (timing) {
        const f = clamp((I.t - timing[0]) / (timing[1] - timing[0]), 0, 1);
        ratio = feel.reduced ? 0 : 1 - f * (1 + f - f * f);
      }
      const dx = I.entry[k] * ratio;
      // 跳到下一句时直接定位车轮，不把跨过的距离当成一帧车速。
      const speed = dt > 0 ? Math.abs(I.dx[k] - dx) / dt : 0;
      I.dx[k] = dx;
      I.spd[k] = speed;
      s.anim.step(dt);
      if (speed > 36 && Math.random() < dt * 14) {
        const box = sideBox(s), x = (k === 'p' ? box.x0 : box.x1) + dx;
        vpart('dust', x, groundAt(x) - 4, (k === 'p' ? -1 : 1) * vr(16, 46), -vr(15, 40), 0.52);
      }
    }
  }

  // 序战一次输入最多推进一句，最后一句结束才交还驾驶。普通驶入仍然可一键略过。
  function advanceIntro() {
    const I = B.intro;
    if (I.vn) { I.vn.advance(); return; }
    if (I.mode === 'ambush') { ambushSkip(); return; }
    if (I.mode !== 'cine') return;
    const next = I.reel?.captions.find(([from, , line]) => from > I.t && line);
    if (!next) { endIntro(); return; }
    I.clock = next[0];
    // 略过的入场音效不叠放，目标句自己的声音仍由分镜时钟触发。
    for (const [at, name] of I.reel.cues) if (at < I.clock) I.shook[name] = true;
    reelStep(I, 0);
  }

  function endIntro() {
    const I = B.intro;
    if (!I) return;
    if (I.vn) { const vn = I.vn; I.vn = null; vn.close(); }
    if (I.reel) {
      hud.root.classList.remove('bt-film');
      cv.style.filter = '';
      BA?.cue('ready');
      B.aim = B.aimScreen = null;
    }
    tutGlow(null);
    B.intro = null;
    B.keys.left = B.keys.right = B.keys.fire = B.keys.jump = B.keys.crouch = false;
    hud.driveInputs = null;
    B.shake = 0;
    // 同一试驾的开局取景固定。跳过入场的时刻不同，也不能把过场镜头的偏移带进首发瞄准。
    if (B.trial) camera(1);
    beginWeaponLesson();
  }
  // 关键帧插值：[[t, 值…]...]
  function keyCam(frames, t) {
    let i = 0;
    while (i < frames.length - 1 && t > frames[i + 1][0]) i++;
    const a = frames[i], b = frames[Math.min(i + 1, frames.length - 1)];
    const k = b[0] > a[0] ? easeIO((t - a[0]) / (b[0] - a[0])) : 1;
    return a.slice(1).map((v, j) => v + (b[j + 1] - v) * k);
  }
  // 台词只从剧情编辑器读取。空槽仍播放完整拟音，并以逐音节亮起的图形占位。
  function prologueLines(channel) {
    try { return SA.StoryData.get('prologue.' + channel).map(line => line.text); }
    catch { return []; }
  }
  // 跨过分镜提示点才发一次声音。快进时只触发目标句，不补放已略过的声音。
  function reelStep(I, dt) {
    const { camera, cues, end } = I.reel, t = I.t = I.clock;
    for (const [at, name] of cues) if (t >= at && !I.shook[name]) {
      I.shook[name] = true;
      BA?.cue(name);
    }
    driveIn(I, dt);
    BA?.entryTick?.(dt, I.spd);
    if (!feel.reduced) camAt(...keyCam(camera, t));
    const light = easeIO((t - 0.38) / 2.55), color = easeIO((t - 1.3) / 2.95);
    cv.style.filter = color < 1 ? `brightness(${light}) saturate(${color})` : '';
    if (t >= end) endIntro();
  }

  // 只改变播放速度，不改重力和碰撞。离膛后降速，在弧顶停留，临近车顶恢复冲势。
  function shellPace() {
    const run = B.opening;
    if (!run?.fired || run.impact || feel.reduced) return 1;
    const shell = B.shots.find(s => s.from === B.e);
    if (!shell) return 1;
    const v = shell.vy;
    return 0.235 + 0.71 * easeIO((-v - 160) / 630) + 1.32 * easeIO((v - 620) / 195);
  }

  // 抵墙后焦点从两车的交界移向炮口，跟随弹心越过最高点，再落回被击中的车顶。
  function siegeCamera(run) {
    const x = run.wreckX, t = B.t - run.pinned;
    if (run.impact) {
      const elapsed = B.t - run.impact, delay = run.outroDuration || 0;
      const age = elapsed < 0.7 ? elapsed : 0.7 + Math.max(0, elapsed - 0.7 - delay);
      if (B.ending <= 1.2 && !feel.faded) { feel.faded = true; BA?.cue('exit'); }
      if (feel.reduced) camAt(x - 76, 1.62, GROUND + 74);
      else camAt(...keyCam([[0, x + 14, 1.93, 707], [0.7, x + 28, 1.76, 723],
        [2.85, x - 6, 3.02, 704], [5.45, x - 17, 3.16, 706],
        [10, x - 162, 2.85, 705]], age));
      return;
    }
    if (feel.reduced) return;
    if (!run.fired) {
      const gun = B.e.weapons.find(w => w.cell.id === 'cannon_giant');
      const { x0, x1, y0 } = modBox(B.e, gun.r, gun.c, gun.cell);
      const cx = (x0 + x1) / 2, k = easeIO(t / run.loadTime);
      const tremor = effectsOn() ? k * (1.4 * Math.sin(41 * t) + Math.sin(63 * t)) : 0;
      // 第一次起吊已在抵墙时开始，先带到药筒，再让弹头与吊臂完整留在画内。
      const [u, z, bottom] = keyCam([[0, ...feel.pinCam], [0.78, cx - 42, 1.85, y0 + 241],
        [1.75, cx, 2.26, y0 + 189], [3.35, cx, 2.62, y0 + 161],
        [run.loadTime, cx, 2.22, y0 + 224]], t);
      camAt(u + tremor, z, bottom + 0.68 * tremor);
      return;
    }
    const shell = B.shots.find(s => s.from === B.e);
    if (!shell) return;
    const flight = B.t - run.fired, fall = easeIO((shell.vy - 250) / 525);
    const [z, offset] = keyCam([[0, 2.22, 233], [0.42, 1.53, 262], [1.13, 2.42, 156],
      [1.72, 1.93, 181]], flight);
    const lag = (1 - easeIO(flight / 0.33)) * 27;
    // 镜头下移不能超过弹心前方约三分之二画幅，否则缓降时弹丸会从上边缘短暂消失。
    camAt((shell.x + lag) * (1 - fall) + (x + 14) * fall, z,
      Math.min(707, shell.y + offset + 58 * fall));
  }
  // 巨炮终结对手彩蛋：镜像复刻序战击毁后的镜头推进与跟拍，跟随对面车手举白旗向右悲伤离去。
  function giantFinisherCamera(run) {
    const x = run.wreckX;
    const elapsed = B.t - run.impact, delay = run.delay || 0;
    const age = elapsed < 0.7 ? elapsed : 0.7 + Math.max(0, elapsed - 0.7 - delay);
    if (feel.reduced) camAt(x + 76, 1.62, GROUND + 74);
    else camAt(...keyCam([[0, x - 14, 1.93, 707], [0.7, x - 28, 1.76, 723],
      [2.85, x + 6, 3.02, 704], [5.45, x + 17, 3.16, 706],
      [10, x + 162, 2.85, 705]], age));
  }
  function introStep(dt) {
    const I = B.intro;
    I.clock += dt;
    tick(dt);   // 粒子和震屏照常衰减
    if (I.reel) { reelStep(I, dt); return; }
    if (I.mode === 'tutor') {
      // 讲解部件和开车时镜头推到玩家车上；旁白、瞄准、开火演示时回到全景（两辆车都看得见）。
      const pb = sideBox(B.p), ctl = I.focus && I.focus.startsWith(CTL) ? I.focus.slice(CTL.length) : null;
      I.ctlT = (I.ctlT || 0) + dt;
      tutGlow(ctl);
      // 对话框压在画面上方，讲解时把车往画面下方放，给箭头和标签留出空间
      const close = I.focus && (!ctl || ctl === 'move');
      // 瞄准 / 开火演示：大屏看全景；手机上画面窄，推到对方车上，手指和准星才看得清
      const foe = (ctl === 'aim' || ctl === 'fire') && legible() > 1.2 ? sideBox(B.e) : null;
      const [tx, tz, tb] = close ? [pb.cx, tutZoom(), GROUND + 22] : foe ? [foe.cx - 40, tutZoom() * 0.8, GROUND + 22] : [I.home.x + I.home.w / 2, I.home.z, GROUND + 60];
      const k = Math.min(1, dt * 4);
      camAt(camCx() + (tx - camCx()) * k, B.cam.z + (tz - B.cam.z) * k, camBottom() + (tb - camBottom()) * k);
      return;
    }
    if (I.mode === 'ambush') { ambushStep(I, dt); return; }
    I.t += dt;
    const t = I.t, pb = sideBox(B.p), eb = sideBox(B.e), home = I.home.x + I.home.w / 2;
    const G0 = GROUND + 60, G1 = GROUND + 30;
    // 拦路过场之后（short）两辆车都看过了：镜头直接拉回全景，接徽记和「开战！」
    if (I.entry) driveIn(I, dt);
    const [cx, z, bot] = I.entry ? [home, I.home.z, G0] : keyCam(I.short ? [[I.fromT, I.from.cx, I.from.z, I.from.bot], [CINE.back, home, I.home.z, G0]]
      : [[0, I.from.cx, I.from.z, I.from.bot], [CINE.pIn, pb.cx, CZ, G1], [CINE.pHold, pb.cx, CZ, G1], [CINE.pan, eb.cx, CZ, G1], [CINE.eHold, eb.cx, CZ, G1], [CINE.back, home, I.home.z, G0]], t);
    camAt(cx, z, bot);
    const once = (k, fn) => { if (!I.shook[k]) { I.shook[k] = true; fn(); } };
    if (t >= CINE.land) once('land', () => {
      B.shake = Math.max(B.shake, 6);
      for (let i = 0; i < 14; i++) I.puffs.push({ x: W / 2 + vr(-110, 110), y: H * 0.34 + 110, vx: vr(-160, 160), vy: vr(-60, 10), life: vr(0.4, 0.8), max: 0.8, r: vr(6, 12), col: P.bg[5] });
    });
    if (t >= CINE.fire) once('fire', () => {
      B.shake = Math.max(B.shake, 7);
      const em = SA.Story.emblem(0), s = EMS, x0 = W / 2 - 32 * s, y0 = H * 0.34 - 32 * s;
      for (const [mx, my, dx, dy] of em.muzzles) {
        const sx = x0 + mx * s, sy = y0 + my * s;
        for (let i = 0; i < 22; i++) {
          const sp = vr(80, 340), a = Math.atan2(dy, dx) + vr(-0.45, 0.45);
          I.puffs.push({ x: sx, y: sy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: vr(0.6, 1.3), max: 1.3, r: vr(9, 24), col: i % 3 ? P.steam[2] : P.steam[1], drag: 2.2 });
        }
      }
    });
    for (const p of I.puffs) { p.life -= dt; const f = Math.exp(-(p.drag || 3) * dt); p.vx *= f; p.vy = p.vy * f - 20 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    I.puffs = I.puffs.filter(p => p.life > 0);
    if (t >= CINE.end) endIntro();
  }
  const EMS = 4;   // 徽记放大倍数（屏幕像素）
  // 像素箭头：朝 +x，旋转后逐像素采样，保持方块边缘
  const arrowCache = {};
  function arrowSprite(ang) {
    const key = Math.round(ang * 36 / Math.PI);
    if (arrowCache[key]) return arrowCache[key];
    const R = 16, c = document.createElement('canvas'); c.width = c.height = R * 2;
    const x = c.getContext('2d'), co = Math.cos(ang), si = Math.sin(ang);
    const inside = (u, v, grow) => (u >= -14 - grow && u <= 0 + grow && Math.abs(v) <= 2.5 + grow) || (u >= -1 - grow && u <= 10 + grow && Math.abs(v) <= (10 - u) * 0.7 + grow);
    for (let py = 0; py < R * 2; py++) for (let px = 0; px < R * 2; px++) {
      const dx = px + 0.5 - R, dy = py + 0.5 - R, u = dx * co + dy * si, v = -dx * si + dy * co;
      if (inside(u, v, 0)) { x.fillStyle = v < -0.8 ? P.brass[3] : v > 1.6 ? P.brass[1] : P.brass[2]; x.fillRect(px, py, 1, 1); }
      else if (inside(u, v, 1.2)) { x.fillStyle = P.black; x.fillRect(px, py, 1, 1); }
    }
    return (arrowCache[key] = c);
  }
  // ---------- 操作教学的演示（第一关教程讲完部件后，旁白讲操作）----------
  const CTL = 'ctl:';
  // 画布在屏幕上越窄，教程的箭头和铭牌越要放大才看得清：先把镜头推近一些（最多 1.5 倍），剩下的靠放大箭头和字
  const legible = () => clamp(900 / Math.max(1, cv.clientWidth), 1, 3);
  const tutZoom = () => 2.2 * Math.min(1.5, legible());
  const tutL = () => legible() / Math.min(1.5, legible());
  // 讲到哪一步，仪表台上对应的真按钮就发光（电脑上没有移动 / 开火键，只有武器键会亮）
  function tutGlow(part) {
    for (const [k, el] of [['move', hud.move], ['fire', hud.fireBtn], ['weapon', hud.keys]]) if (el) el.classList.toggle('tut-glow', k === part);
  }
  // 演示用的指针：电脑 = 鼠标箭头，触屏 = 白手套食指（指尖朝上，指尖就是瞄准点）。X 黑边 / w 亮 / s 暗
  const POINTERS = {
    mouse: { tip: [0, 0], rows: ['X', 'XX', 'XwX', 'XwwX', 'XwwwX', 'XwwwwX', 'XwwwwwX', 'XwwwwwwX', 'XwwwwwwwX', 'XwwwwwXXXX', 'XwwXwwX', 'XwX XwwX', 'XX  XwwX', '     XwwX', '      XX'] },
    finger: { tip: [5, 0], rows: ['    XXX', '   XwwwX', '   XwwsX', '   XwwsX', '   XwwsXXX', '   XwwsXwwXX', ' XXXwwsXwsXwX', 'XwwXwwwwwwsXwX', 'XwsXwwwwwwwwsX', 'XwwwwwwwwwwwsX', ' XwwwwwwwwwwsX', '  XwwwwwwwwsX', '   XwwwwwwsX', '    XsssssX', '    XXXXXXX'] },
  };
  const pointerCache = {};
  function pointerSprite(kind) {
    if (pointerCache[kind]) return pointerCache[kind];
    const def = POINTERS[kind], w = Math.max(...def.rows.map(r => r.length)), c = document.createElement('canvas');
    c.width = w; c.height = def.rows.length;
    const x = c.getContext('2d'), col = { X: P.black, w: '#f2ecdc', s: '#b9b09a' };
    def.rows.forEach((row, y) => [...row].forEach((ch, i) => { if (col[ch]) { x.fillStyle = col[ch]; x.fillRect(i, y, 1, 1); } }));
    return (pointerCache[kind] = { cv: c, tip: def.tip });
  }
  // 世界坐标 → 画面坐标（W × H）
  const toScreen = (x, y) => [(x - B.cam.x) * B.cam.z, (y - B.cam.y) * B.cam.z];
  // 黄铜小铭牌（同部件讲解的标签）；当前变换下画，字号跟着变换缩放。side：0 = x 是中心，1 = x 是左边，-1 = x 是右边
  function brassTag(text, x, y, fs, side = 0) {
    dg.font = `900 ${fs}px "Microsoft YaHei", "PingFang SC", sans-serif`;
    const w = dg.measureText(text).width + fs, hh = Math.round(fs * 1.5), b = Math.max(1, Math.round(fs / 9));
    x += side * w / 2;
    dg.fillStyle = P.black; dg.fillRect(Math.round(x - w / 2) - b, Math.round(y - hh / 2) - b, Math.round(w) + b * 2, hh + b * 2);
    dg.fillStyle = P.brass[2]; dg.fillRect(Math.round(x - w / 2), Math.round(y - hh / 2), Math.round(w), hh);
    dg.fillStyle = '#2a1a05'; dg.textAlign = 'center'; dg.textBaseline = 'middle';
    dg.fillText(text, x, y);
    dg.textAlign = 'start'; dg.textBaseline = 'alphabetic';
  }
  function ctlDraw(I, part, Z) {
    const t = I.ctlT || 0;
    dg.imageSmoothingEnabled = false;
    if (part === 'move') {
      // 车两边各一支箭头：前进 / 后退轮流亮起、往外顶，旁边写上对应的键
      const b = sideBox(B.p), y = Math.round(b.y1 - 14), fwd = Math.floor(t / 1.2) % 2 === 0;
      // 实战全景比单车讲解拉得远，按屏幕尺寸补足按键和方向箭头的可读性。
      const L = B.opening ? Math.min(2.4, 1.55 * legible()) : tutL();
      dg.setTransform(Z, 0, 0, Z, -B.cam.x * Z, -B.cam.y * Z);
      for (const [dir, on, label] of [[1, fwd, touchUI ? SA.Config.text('battle_view_forward') : 'D / →'], [-1, !fwd, touchUI ? SA.Config.text('battle_view_backward') : 'A / ←']]) {
        // 箭头尾巴离车边 4 像素、尖朝外，亮着的那支往外顶；键名写在箭头上方、朝外摆，两边不会叠在车上
        const bob = on ? 2 + 3 * Math.sin(I.clock * 7) : 0, edge = dir > 0 ? b.x1 : b.x0;
        const mid = edge + dir * (18 + bob) * L, spr = arrowSprite(dir > 0 ? 0 : Math.PI);
        dg.globalAlpha = on ? 1 : 0.35;
        dg.drawImage(spr, Math.round(mid - spr.width * L / 2), Math.round(y - spr.height * L / 2), spr.width * L, spr.height * L);
        const tagX = edge + dir * 6 * L;
        const inset = 19 * L;
        brassTag(label, clamp(tagX + dir * inset, B.cam.x + inset, B.cam.x + B.cam.w - inset) - dir * inset, y - 20 * L, 9 * L, dir);
        dg.globalAlpha = 1;
      }
      return;
    }
    if (part !== 'aim' && part !== 'fire') return;   // 换武器：只让仪表台的武器键发光
    // 目标：对方驾驶舱（打掉就赢）
    const at = findPart(B.e, 'cockpit');
    const tb = at ? modBox(B.e, at.r, at.c, at.id) : sideBox(B.e);
    const gx = (tb.x0 + tb.x1) / 2, gy = (tb.y0 + tb.y1) / 2;
    let px = gx, py = gy, focus = 0, pressed = false, shot = -1;
    if (part === 'aim') {
      // 指针从两车中间上方滑到驾驶舱上，再在附近慢慢晃（按住拖动 / 移动鼠标挑部件）
      const k = easeIO(clamp((t % 3.6) / 1.1, 0, 1)), sb = sideBox(B.p);
      const sx = (sb.x1 + tb.x0) / 2, sy = Math.min(sb.y0, tb.y0) - 30;
      const wob = clamp(((t % 3.6) - 1.1) / 0.4, 0, 1);
      px = sx + (gx - sx) * k + wob * 5 * Math.sin(t * 2.4); py = sy + (gy - sy) * k + wob * 3 * Math.sin(t * 3.1);
      pressed = touchUI && k > 0.02;
    } else {
      // 按住 → 准星收紧变绿 → 自动打出去 → 松开，循环
      const c = t % 3.4;
      pressed = c >= 0.4 && c < 2.1;
      focus = pressed ? easeIO(clamp((c - 0.4) / 1.5, 0, 1)) : 0;
      if (c >= 2.1) shot = c - 2.1;
    }
    dg.setTransform(Z, 0, 0, Z, -B.cam.x * Z, -B.cam.y * Z);
    g = dg;
    const near = Math.hypot(px - gx, py - gy) < 8;
    if (near) {
      cornerMark(Math.round(tb.x0) - 2, Math.round(tb.y0) - 2, tb.x1 - tb.x0 + 4, tb.y1 - tb.y0 + 4);
      if (at) brassTag(M[at.id].name, tb.x0 - 8 * tutL(), gy - 14 * tutL(), 9 * tutL(), -1);   // 写在目标左边（两车中间是空地）
    }
    gearReticle(px, py, focus, { fast: false, ticks: 0, flash: 0, rl: null });
    // 打出去的一下：命中点一颗白星芒 + 几粒火花
    if (shot >= 0 && shot < 0.5) {
      const k = shot / 0.5, L = Math.round(4 + 12 * Math.sin(Math.PI * Math.min(1, k * 1.6))), x = Math.round(gx), y = Math.round(gy);
      dg.globalAlpha = 1 - k;
      dg.fillStyle = P.white; dg.fillRect(x - L, y - 1, L * 2 + 1, 3); dg.fillRect(x - 1, y - L, 3, L * 2 + 1);
      dg.fillStyle = P.fire[3];
      for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.4, r = 6 + 22 * k; dg.fillRect(Math.round(x + Math.cos(a) * r) - 1, Math.round(y - Math.abs(Math.sin(a)) * r) - 1, 3, 3); }
      dg.globalAlpha = 1;
    }
    g = wc.getContext('2d');
    // 指针和提示字画在画面坐标里，大小跟着画布在屏幕上的实际宽度走（手机上不会小成一粒）
    dg.setTransform(DPX, 0, 0, DPX, 0, 0);
    const [sx, sy] = toScreen(px, py), k = clamp(Math.round(2.6 * W / Math.max(1, cv.clientWidth)), 2, 8);
    const sp = pointerSprite(touchUI ? 'finger' : 'mouse');
    if (pressed) {   // 按下：指尖外一圈涟漪
      const r = k * (4 + 3 * ((I.clock * 1.6) % 1));
      dg.globalAlpha = 0.8 - 0.6 * ((I.clock * 1.6) % 1); dg.strokeStyle = P.brass[3]; dg.lineWidth = k;
      dg.beginPath(); dg.arc(sx, sy, r, 0, Math.PI * 2); dg.stroke(); dg.globalAlpha = 1;
    }
    const dy = pressed ? k : 0;
    dg.drawImage(sp.cv, Math.round(sx - sp.tip[0] * k), Math.round(sy - sp.tip[1] * k + dy), sp.cv.width * k, sp.cv.height * k);
    if (part === 'fire') {
      const tag = shot >= 0 && shot < 0.8 ? SA.Config.text('battle_view_demo_release') : pressed ? SA.Config.text('battle_view_demo_hold') : '';
      if (tag) brassTag(tag, sx + sp.cv.width * k + 8 * k, sy + 8 * k, 5 * k);
    }
  }
  // 两句广播的起音不同。字幕留空时用九个像素字格指示停顿、重音和句尾时长，不写入剧情正文。
  const hostBeats = [[0.07, 0.18, 0.4, 0.48, 0.65, 0.96, 1.07, 1.18, 1.42],
    [0.01, 0.26, 0.37, 0.5, 0.96, 1.07, 1.18, 1.4, 1.58]];
  function openingCaption(line, age, remain, broadcast, phrase = 0) {
    if (!broadcast && !line) return;
    const fade = easeIO(age / 0.18) * easeIO(remain / 0.24);
    const size = Math.round(Math.min(39, 25 * legible()));
    dg.save();
    dg.setTransform(DPX, 0, 0, DPX, 0, 0);
    dg.globalAlpha = fade;
    dg.font = `bold ${size}px "Microsoft YaHei", sans-serif`;
    const pitch = Math.round(size * 1.14);
    const width = line ? Math.min(970, dg.measureText(line).width) : pitch * 10;
    // 桌面操作字幕放在鼠标图示所在的上方空区，给下方的履带和移动箭头留出位置。
    const center = W / 2 + (broadcast ? 34 : 0), y = (hud.simple && !broadcast ? 120 : 645) + Math.round((1 - fade) * 10);
    dg.translate(center - width / 2, y);
    dg.fillStyle = 'rgba(9,13,20,.88)';
    dg.fillRect(broadcast ? -88 : -20, -32, width + (broadcast ? 108 : 40), 64);
    if (broadcast) {
      // 黄铜号角的喇叭口朝右，短横线组成的声浪随伪语言起伏。
      dg.fillStyle = P.brass[2];
      dg.fillRect(-74, -7, 11, 14); dg.fillRect(-71, 7, 5, 10);
      for (let i = 0; i < 5; i++) dg.fillRect(-63 + 4 * i, -7 - 2 * i, 4, 14 + 4 * i);
      dg.fillStyle = P.brass[3];
      dg.fillRect(-43, -18, 4, 36);
      for (let i = 0; i < 3; i++) {
        const h = Math.round((11 + 4 * Math.sin(age * 18 - i)) * (1 - i * 0.17));
        dg.fillRect(-33 + 7 * i, -h, 3, h * 2);
      }
    }
    if (line) {
      dg.fillStyle = '#fff4cf'; dg.textAlign = 'left'; dg.textBaseline = 'middle';
      dg.fillText(line, 0, 0, width);
    } else {
      // 图形从暗到亮，当前音节轻轻抬起。分句空隙和第二句的长收音可直观看到。
      const beats = hostBeats[phrase], side = Math.round(size * 0.78);
      for (const [i, start] of beats.entries()) {
        const active = age >= start && age < (beats[i + 1] ?? (phrase ? 2.28 : 1.84));
        const x = Math.round(pitch * (i + (i >= (phrase ? 4 : 5) ? 0.42 : 0)));
        const y = Math.round(-side / 2 - (active ? 4 : 0));
        dg.fillStyle = active ? '#fff7c2' : age >= start ? P.brass[3] : '#555761';
        dg.fillRect(x, y, side, side);
        dg.fillStyle = '#171923'; dg.fillRect(x + 3, y + 3, side - 6, side - 6);
        if (age >= start) {
          dg.fillStyle = active ? '#fff7c2' : P.brass[2];
          dg.fillRect(x + 5, y + 5, side - 10, side - 10);
        }
      }
      const end = width - Math.round(pitch * 0.32);
      dg.fillStyle = age < beats[8] ? '#555761' : P.brass[3];
      if (phrase) dg.fillRect(end, -14, 5, 17);
      dg.fillRect(end, 7, 5, 5);
    }
    dg.restore();
  }
  // 统一宽幅遮罩。入场撤去黑边即交还操作，退场由黑边接住离场人物和漫画的第一帧。
  function letterbox(k) {
    const height = Math.round(46 * k);
    dg.setTransform(DPX, 0, 0, DPX, 0, 0);
    dg.fillStyle = '#050505';
    dg.fillRect(0, 0, W, height);
    dg.fillRect(0, H - height, W, height);
  }
  function openingOverlay(run) {
    const since = B.t - run.pinned;
    letterbox(easeIO(since / 0.8));
    if (run.impact) {
      const age = B.t - run.impact, lines = run.outroLines || (run.outroLines = prologueLines('outro'));
      if (!run.outroVoiced) { run.outroVoiced = true; BA?.cue('host'); }
      if (age < 5.2) {
        const phrase = age < 2.6 ? 0 : 1, from = phrase * 2.6;
        openingCaption(lines[phrase], age - from, from + 2.6 - age, true, phrase);
      }
      dg.fillStyle = `rgba(5,5,5,${1 - easeIO(B.ending / 1.2)})`;
      dg.fillRect(0, 0, W, H);
    } else if (run.fired && effectsOn()) {
      // 单次曝光，迅速退成冷色余像，弧顶恢复对比度。减弱动态时不闪屏。
      const elapsed = B.t - run.fired;
      dg.fillStyle = `rgba(255,245,214,${0.42 * (1 - easeIO(elapsed / 0.21))})`;
      dg.fillRect(0, 46, W, H - 92);
      dg.fillStyle = `rgba(56,78,108,${0.22 * (1 - easeIO(elapsed / 1.5))})`;
      dg.fillRect(0, 46, W, H - 92);
    }
  }
  // 入门聚焦层只覆盖绘图，不截获画布输入。镂空以当前相机和车辆包围盒为准。
  function operationShade(sides) {
    dg.save();
    dg.setTransform(DPX, 0, 0, DPX, 0, 0);
    dg.beginPath(); dg.rect(0, 0, W, H);
    for (const side of sides) {
      const box = sideBox(side), [x0, y0] = toScreen(box.x0, box.y0), [x1, y1] = toScreen(box.x1, box.y1);
      dg.rect(Math.round(x0 - 26), Math.round(y0 - 26), Math.round(x1 - x0 + 52), Math.round(y1 - y0 + 52));
    }
    dg.fillStyle = 'rgba(5,9,15,.68)'; dg.fill('evenodd');
    dg.restore();
  }
  // 短提示跟随真实鼠标坐标，留出准星与指针的空隙，并在画布边缘向内折返。
  function pointerLesson(id, fallback, point = B.aimScreen) {
    const text = SA.Guide?.stepText?.(id) || fallback;
    if (!text) return;
    const fs = Math.min(25, 18 * legible()), [px, py] = point || [W * 0.65, H * 0.45];
    dg.save(); dg.setTransform(DPX, 0, 0, DPX, 0, 0);
    dg.font = `900 ${fs}px "Microsoft YaHei", sans-serif`;
    const half = (dg.measureText(text).width + fs) / 2;
    const mouse = point === B.aimScreen;
    const left = half + (mouse ? 26 : 0);
    const x = clamp(px + left + half + 30 < W - 12 ? px + left + 30 : px - half - 30, left + 12, W - half - 12);
    const y = clamp(py - 42, 28, H - 28);
    const charging = mouse && (id === 'battle.pc_aim' || id === 'battle.pc_release');
    const pct = clamp(B.p?.focus || 0, 0, 1);
    const label = charging && B.keys.fire && pct < 0.999 ? `${text} (${Math.round(pct * 100)}%)` : text;
    dg.globalAlpha = feel.reduced ? 1 : 0.8 + 0.2 * Math.sin(performance.now() / 170);
    brassTag(label, x, y, fs);
    if (charging) {
      const bw = Math.max(120, Math.round(half * 1.6)), bh = 9;
      const bx = Math.round(x - bw / 2), by = Math.round(y + fs * 0.72);
      dg.globalAlpha = 0.95;
      dg.fillStyle = '#1b140c'; dg.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
      dg.fillStyle = '#3d2d1b'; dg.fillRect(bx, by, bw, bh);
      dg.fillStyle = pct >= 0.999 ? '#7ef07a' : '#ffcf54';
      dg.fillRect(bx, by, Math.round(bw * pct), bh);
    }
    // 鼠标左键亮起表示按住，按键上抬表示松开。炮口与座舱的目标说明不带按键。
    if (mouse) {
      const mx = Math.round(x - half - 24), my = Math.round(y - 14);
      dg.fillStyle = P.black; dg.fillRect(mx, my, 21, 29);
      dg.fillStyle = P.white; dg.fillRect(mx + 2, my + 14, 17, 13); dg.fillRect(mx + 12, my + 2, 7, 10);
      dg.fillStyle = id === 'battle.pc_release' ? '#7ef07a' : P.brass[3];
      dg.fillRect(mx + 2, my + (id === 'battle.pc_release' ? -5 : 2), 8, 10);
    }
    dg.restore();
  }
  function operationMouse(ready, rapid) {
    pointerLesson(rapid ? 'battle.pc_mg_hold' : ready ? 'battle.pc_release' : 'battle.pc_aim',
      SA.Config.text(ready ? 'battle_view_demo_release' : 'battle_view_demo_hold'));
  }
  // 用真实炮口与现有散布扇区讲解范围，不另画一个与武器精度不符的示意锥。
  function spreadLesson() {
    const w = B.p.weapons.find(w => weaponGroup(w) === B.p.sel && !w.blocked);
    if (!w || !B.aim) return;
    // 扇区放在暗幕之上，并沿正式预览的实时炮口角与散布计算。
    const previous = g;
    dg.save();
    dg.setTransform(B.cam.z * DPX, 0, 0, B.cam.z * DPX, -B.cam.x * B.cam.z * DPX, -B.cam.y * B.cam.z * DPX);
    g = dg;
    drawFan(B.p, w, barrel(B.p, w), spreadDeg(B.p, B.e, w), P.brass[3]);
    g = previous; dg.restore();
    const point = toScreen(...muzzle(B.p, w));
    dg.save(); dg.setTransform(DPX, 0, 0, DPX, 0, 0);
    const radius = feel.reduced ? 18 : 18 + 5 * Math.sin(performance.now() / 170);
    dg.strokeStyle = '#ffe392'; dg.lineWidth = 3;
    dg.beginPath(); dg.arc(point[0], point[1], radius, 0, Math.PI * 2); dg.stroke(); dg.restore();
    pointerLesson('battle.pc_spread', '', [point[0], point[1] - 28]);
  }
  // 首场按住连射说明保留五秒，再指出敌方驾驶舱。遮罩不代发，也不修改战果。
  function gunControls() {
    if (!B.pcLesson || B.p.dead || B.ending) return;
    const lesson = B.pcLesson;
    operationShade([B.p, B.e]);
    if (lesson.kind === 'mg') {
      if (lesson.stage === 'hold') operationMouse(false, true);
      else if (lesson.stage === 'sustain') pointerLesson('battle.pc_mg_sustain', SA.Config.text('battle_view_demo_hold'));
      else {
        // 逐件找仍存活的敌方座舱，指示随车辆与镜头移动。
        let target;
        SA.V.each(B.e.v, (cell, r, c, layer) => { if (!target && cell.hp > 0 && SA.isCockpit(cell.id)) target = modCenter(B.e, layer, r, c); });
        if (target) {
          const point = toScreen(...target);
          dg.save(); dg.setTransform(DPX, 0, 0, DPX, 0, 0); dg.strokeStyle = '#ffe392'; dg.lineWidth = 3;
          dg.beginPath(); dg.arc(point[0], point[1], feel.reduced ? 24 : 24 + Math.sin(performance.now() / 170) * 4, 0, Math.PI * 2); dg.stroke(); dg.restore();
          pointerLesson('battle.pc_cockpit', '', point);
        }
      }
    }
  }
  // 操作示意复用两端现有按键、手套和准星。只演示当前步骤，不替玩家发送输入。
  function openingControls() {
    const run = B.opening;
    if (run.pinned) { openingOverlay(run); return; }
    const part = run.lesson;
    if (hud.cue !== part) { hud.cue = part; hud.cueAt = B.t; tutGlow(part === 'aim' ? 'fire' : part); }
    if (!part || B.p.dead) return;
    const age = B.t - hud.cueAt;
    if (hud.simple) {
      // 三段式开火引导：先提示按住鼠标左键瞄准 -> 按住蓄力时再展开散布扇形说明 -> 蓄满后提示松开发射。
      const caption = part === 'move' || part === 'reload';
      if (run.heavyShots === 0) operationShade(caption ? [B.p] : [B.p, B.e]);
      if (caption) openingCaption(hud.lessons[part === 'move' ? 0 : 3], age, 1, false);
      if (part === 'move') {
        dg.save(); ctlDraw({ clock: B.t, ctlT: age }, part, B.cam.z * DPX); dg.restore();
      } else if (part !== 'reload') {
        const holding = !!B.keys.fire;
        const charged = holding && B.p.focus >= 0.999;
        if (!holding) {
          openingCaption(hud.lessons[1], age, 1, false);
          if (run.heavyShots === 0) operationMouse(false, false);
        } else if (charged) {
          openingCaption(hud.lessons[2], age, 1, false);
          operationMouse(true, false);
        } else {
          if (run.spreadLesson) spreadLesson();
          operationMouse(false, false);
        }
      }
      return;
    }
    if (part === 'aim' || part === 'fire') {
      const holding = !!B.keys.fire;
      const charged = holding && B.p.focus >= 0.999;
      if (!holding) {
        openingCaption(hud.lessons[1], age, 1, false);
      } else if (charged) {
        openingCaption(hud.lessons[2], age, 1, false);
        return;
      } else {
        if (run.heavyShots === 0) spreadLesson();
        openingCaption(hud.lessons[1] + ' (' + Math.round(clamp(B.p.focus, 0, 1) * 100) + '%)', age, 1, false);
        return;
      }
    } else {
      openingCaption(hud.lessons[part === 'move' ? 0 : 3], age, 1, false);
    }
    if (part === 'reload') return;
    dg.save();
    ctlDraw({ clock: B.t, ctlT: age }, part, B.cam.z * DPX);
    dg.restore();
  }

  function introDraw() {
    const I = B.intro;
    if (!I) {
      if (B.opening) openingControls();
      else if (B.pcLesson) gunControls();
      return;
    }
    if (I.reel) {
      letterbox(easeIO((I.reel.end - I.t) / 0.65));
      for (const [from, to, text, phrase] of I.reel.captions) {
        if (I.t >= from && I.t < to) {
          openingCaption(text, I.t - from, to - I.t, true, phrase);
          break;
        }
      }
      return;
    }
    const Z = B.cam.z * DPX;
    // 电影黑边：教程和开战动画期间上下各一条
    const barK = I.mode === 'tutor' || I.mode === 'ambush' ? 1 : 1 - easeIO((I.t - CINE.fade) / (CINE.end - CINE.fade));
    dg.setTransform(DPX, 0, 0, DPX, 0, 0);
    dg.fillStyle = P.black;
    dg.fillRect(0, 0, W, Math.round(44 * barK)); dg.fillRect(0, H - Math.round(44 * barK), W, Math.round(44 * barK));
    if (I.mode === 'ambush') { ambushDraw(I); return; }
    if (I.mode === 'tutor' && I.focus && I.focus.startsWith(CTL)) { ctlDraw(I, I.focus.slice(CTL.length), Z); return; }
    if (I.mode === 'tutor' && I.arrows && I.focus) {
      dg.setTransform(Z, 0, 0, Z, -B.cam.x * Z, -B.cam.y * Z);
      dg.imageSmoothingEnabled = false;
      g = dg;
      const L = tutL();
      for (const a of I.arrows) {
        const on = a.part === I.focus, bob = (on ? 3 + 3 * Math.sin(I.clock * 7) : 3) * L;
        // 箭头尖端贴着部件边缘，身子朝车外；精灵中心在尖端后 10 像素（手机上整体放大 L 倍）
        const tx = a.mx + a.ox * (a.reach + bob), ty = a.my + a.oy * (a.reach + bob);
        const spr = arrowSprite(Math.atan2(-a.oy, -a.ox)), ax = tx + a.ox * 10 * L, ay = ty + a.oy * 10 * L;
        dg.globalAlpha = on ? 1 : 0.35;
        dg.drawImage(spr, Math.round(ax - spr.width * L / 2), Math.round(ay - spr.height * L / 2), spr.width * L, spr.height * L);
        if (on) {
          cornerMark(a.b.x0 - 2, a.b.y0 - 2, a.b.x1 - a.b.x0 + 4, a.b.y1 - a.b.y0 + 4);
          brassTag(a.label, tx + a.ox * 36 * L, ty + a.oy * 36 * L, 9 * L);
        }
        dg.globalAlpha = 1;
      }
      dg.textAlign = 'start'; dg.textBaseline = 'alphabetic';
      return;
    }
    if (I.mode !== 'cine') return;
    const t = I.t;
    dg.setTransform(DPX, 0, 0, DPX, 0, 0);
    dg.imageSmoothingEnabled = false;
    const sh = B.shake && effectsOn() ? [vr(-B.shake, B.shake), vr(-B.shake, B.shake)] : [0, 0];
    const fadeK = 1 - easeIO((t - CINE.fade) / (CINE.end - CINE.fade - 0.1));
    // 徽记：从天上掉下来，落地压扁一下再弹回；开火时往下一挫
    if (t >= CINE.drop) {
      const cy = H * 0.34, s = EMS, size = 64 * s;
      let y = cy, sx = 1, sy = 1;
      if (t < CINE.land) { const k = (t - CINE.drop) / (CINE.land - CINE.drop); y = -size + (cy + size) * k * k; sy = 1.12; sx = 0.92; }
      else if (t < CINE.land + 0.25) { const k = (t - CINE.land) / 0.25; sy = 1 - 0.18 * Math.sin(k * Math.PI); sx = 1 + 0.12 * Math.sin(k * Math.PI); }
      if (t >= CINE.fire && t < CINE.fire + 0.12) y += 6 * (1 - (t - CINE.fire) / 0.12);
      if (t > CINE.fade) y -= 40 * easeIO((t - CINE.fade) / (CINE.end - CINE.fade));
      dg.globalAlpha = Math.max(0, fadeK);
      // 投影 + 徽记
      dg.fillStyle = 'rgba(7,8,12,0.45)';
      dg.fillRect(Math.round(W / 2 - size * 0.34 * sx), Math.round(cy + size * 0.46), Math.round(size * 0.68 * sx), 8);
      const em = SA.Story.emblem(0);
      const w = size * sx, hh = size * sy;
      dg.drawImage(em.cv, Math.round(W / 2 - w / 2 + sh[0]), Math.round(y + size / 2 - hh + sh[1]), Math.round(w), Math.round(hh));
      // 炮口火光：两团像素十字
      if (t >= CINE.fire && t < CINE.fire + 0.18) {
        const k = (t - CINE.fire) / 0.18, x0 = W / 2 - 32 * s, y0 = cy - 32 * s;
        for (const [mx, my, dx, dy] of em.muzzles) {
          const fx = x0 + mx * s + dx * 14, fy = y0 + my * s + dy * 14, L = Math.round(26 * (1 - k) + 8);
          for (const [col, gr] of [[P.fire[2], 8], [P.fire[3], 4], [P.white, 1]]) {
            dg.fillStyle = col;
            dg.fillRect(Math.round(fx - L / 2 - gr / 2), Math.round(fy - gr), Math.round(L + gr), gr * 2);
            dg.fillRect(Math.round(fx - gr), Math.round(fy - L / 2 - gr / 2), gr * 2, Math.round(L + gr));
          }
        }
      }
      dg.globalAlpha = 1;
    }
    for (const p of I.puffs) {
      const k = p.life / p.max, r = Math.round(p.r * (1.6 - k * 0.6) / 3) * 3;
      dg.globalAlpha = Math.min(1, k * 1.6) * 0.85;
      dg.fillStyle = p.col;
      dg.fillRect(Math.round((p.x - r / 2) / 3) * 3, Math.round((p.y - r / 2) / 3) * 3, r, r);
    }
    dg.globalAlpha = 1;
    // 「开战！」：盖章一样砸下来
    if (t >= CINE.stamp) {
      const k = Math.min(1, (t - CINE.stamp) / 0.14), sc = 1 + (1 - k) * 1.4;
      dg.globalAlpha = Math.max(0, fadeK) * k;
      dg.save();
      dg.translate(W / 2 + sh[0], H * 0.34 + 64 * EMS / 2 + 40 + sh[1]);
      dg.scale(sc, sc);
      dg.font = '900 64px "Microsoft YaHei", "PingFang SC", sans-serif';
      dg.textAlign = 'center'; dg.textBaseline = 'middle';
      dg.lineJoin = 'miter'; dg.lineWidth = 12; dg.strokeStyle = P.black; dg.strokeText(SA.Config.text('battle_view_start'), 0, 0);
      dg.fillStyle = P.brass[0]; dg.fillText(SA.Config.text('battle_view_start'), 4, 4);
      dg.fillStyle = P.brass[3]; dg.fillText(SA.Config.text('battle_view_start'), 0, 0);
      dg.restore();
      dg.globalAlpha = 1;
    }
    // 右下角提示：可以跳过
    if (t < CINE.fade) {
      dg.font = '12px "Microsoft YaHei", sans-serif'; dg.textAlign = 'right'; dg.textBaseline = 'alphabetic';
      dg.fillStyle = P.steam[1]; dg.fillText(SA.Config.text('battle_view_skip_intro'), W - 16, H - 16);
      dg.textAlign = 'start';
    }
  }

  // 正常结算、作者工具跳页和未结束就再次入场走同一条清理路径。
  function teardown() {
    feel?.landscape?.dispose?.();
    SA.Guide?.clear?.();
    hud.sizeWatch?.disconnect();
    if (BA) { BA.dispose(); BA = null; }
    if (typeof window === 'undefined') return;
    window.removeEventListener('blur', clearInput);
    window.removeEventListener('sa-shell-rotate', clearInput);
    window.removeEventListener('resize', fit);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKey);
    window.removeEventListener('keydown', onPauseKey, true);
  }

  // 战场留场结束后，用独立低分辨率画布合上两扇铁门。闭合时才创建正式战报，
  // 再向两侧打开；该画布不依赖已经停止的战斗循环，也不重新执行任何结算规则。
  let resultDoor = null;
  function presentResult(data) {
    if (resultDoor) return;
    // 重画纯世界层再复制，保留本场布景、观众和败车残骸，不携带 HUD、准星或门。
    let battlefield = null;
    if (cv && B) {
      battlefield = document.createElement('canvas');
      battlefield.width = cv.width; battlefield.height = cv.height;
      // 两车贴在一起时，原镜头中央会被整张票面挡住。仅为战报横移一次取景，
      // 让败车停在纸张旁的空隙，原镜头和门下最后一帧保持不动。
      const camera = B.cam, display = dg;
      const target = data.win ? B.e : B.p;
      const center = target && sideBox(target).cx;
      if (Number.isFinite(center) && window.innerWidth > 960 && window.matchMedia('(pointer: fine)').matches) {
        const margin = (window.innerWidth - 860) / 4;
        const room = Math.max(window.innerWidth, window.innerHeight * cv.width / cv.height);
        const shift = camera.w * (window.innerWidth / 2 - margin) / room;
        B.cam = { ...camera, x: center - camera.w / 2 + (data.win ? -shift : shift) };
      }
      dg = battlefield.getContext('2d');
      try { draw(true); }
      finally { B.cam = camera; dg = display; }
    }
    const door = document.createElement('canvas'), ctx = door.getContext('2d');
    // 战报在关门时已经生成，验印和授章要等门移开后再播放。跳过动画同样移除门。
    door.className = 'result-door';
    door.setAttribute('aria-hidden', 'true');
    door.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;image-rendering:pixelated;touch-action:none;pointer-events:auto';
    document.body.append(door);
    resultDoor = door;
    const held = new Set();
    let active = true, shown = false, start = null, drainingClick = false, advanced = 0, elapsed = 0;
    const close = 1.35, hold = 0.32, open = 1.45;
    const events = ['keydown', 'keyup', 'pointerdown', 'pointerup', 'pointercancel', 'click', 'dblclick', 'contextmenu', 'wheel'];
    const release = () => {
      if (active || held.size || drainingClick) return;
      for (const type of events) window.removeEventListener(type, block, true);
      window.removeEventListener('blur', cancelHeld);
    };
    // 切窗后按键和指针可能在窗外松开。只放弃已丢失的按压，动画和抬手后的合成点击仍走原保护。
    const cancelHeld = () => { held.clear(); release(); };
    // 动画中按住的键必须先松开；不能在门打开的同一按压里领取奖励或关闭战报。
    const block = e => {
      const id = e.type.startsWith('key') ? e.code : `pointer:${e.pointerId}`;
      if (!active && e.type === 'pointerdown') drainingClick = false;
      if (!active && !held.has(id) && !(drainingClick && e.type === 'click')) return;
      // 每次新点击完成当前门动画的一段。输入仍被捕获到抬手和合成点击结束。
      if (active && e.type === 'pointerdown' && e.button === 0 && !held.has(id)) {
        const target = elapsed < close ? close : close + hold + open;
        advanced += Math.max(0, target - elapsed);
        elapsed = target;
      }
      if (e.type === 'keydown' || e.type === 'pointerdown') held.add(id);
      if (e.type === 'keyup' || e.type === 'pointerup' || e.type === 'pointercancel') held.delete(id);
      if (e.type === 'click') drainingClick = false;
      if (e.type === 'pointerup') {
        // 抬手后浏览器还可能合成 click，保留短暂捕获，避免这一次点击落在奖励上。
        drainingClick = true;
        setTimeout(() => { drainingClick = false; release(); }, 350);
      }
      e.preventDefault(); e.stopImmediatePropagation();
      release();
    };
    for (const type of events) window.addEventListener(type, block, { capture: true, passive: false });
    window.addEventListener('blur', cancelHeld);
    const rect = (x, y, w, hh, color) => { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(hh)); };
    // 齿轮用整像素齿块和分层轮毂，门板保留铆钉、斜撑和铜质蒸汽管的像素轮廓。
    const gear = (x, y, r, angle) => {
      ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.rotate(angle);
      for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); rect(r - 3, -3, 7, 6, '#997746'); }
      for (const [rr, col] of [[r, '#151b21'], [r - 3, '#b49458'], [r - 7, '#3e484c'], [5, '#c3a769'], [2, '#1a2025']]) {
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.fill();
      }
      for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); rect(7, -2, r - 16, 4, '#a18550'); }
      ctx.restore();
    };
    const frame = now => {
      if (start === null) start = now;
      const age = elapsed = (now - start) / 1000 + advanced;
      const k = age < close ? easeIO(age / close) : age < close + hold ? 1 : 1 - easeIO((age - close - hold) / open);
      const w = Math.max(320, Math.round(window.innerWidth / 3)), hh = Math.max(180, Math.round(window.innerHeight / 3));
      if (door.width !== w || door.height !== hh) { door.width = w; door.height = hh; }
      ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, w, hh);
      const half = Math.ceil(w / 2) + 1;
      for (const side of [-1, 1]) {
        const x = side < 0 ? Math.round(-half * (1 - k)) : Math.round(w - half * k);
        ctx.save(); ctx.translate(x, 0);
        rect(0, 0, half, hh, '#10171d'); rect(4, 0, half - 8, hh, '#343d43');
        for (let y = 10; y < hh; y += 42) {
          rect(9, y, half - 18, 32, '#263037'); rect(11, y + 2, half - 22, 2, '#4c575c');
          for (const xx of [14, half - 17]) { rect(xx, y + 6, 3, 3, '#ae8b51'); rect(xx, y + 24, 3, 3, '#ae8b51'); }
        }
        const seam = side < 0 ? half - 8 : 3;
        rect(seam, 0, 5, hh, '#9c7b46'); rect(seam + 1, 0, 1, hh, '#d0b16e');
        rect(half * 0.45, 0, 7, hh, '#171f25'); rect(half * 0.45 + 2, 0, 2, hh, '#8d7349');
        for (let y = 32; y < hh + 30; y += 86) gear(half * 0.46, y, 23, age * side * 1.2);
        // 两侧靠拢时喷出短促的浅灰像素蒸汽；闭门时底板始终完全不透明。
        if (age < close + hold) for (let i = 0; i < 8; i++) {
          const phase = (age * 0.9 + i * 0.17) % 1, size = 3 + phase * 10;
          ctx.globalAlpha = (1 - phase) * 0.42;
          rect(seam + side * phase * 15 - size / 2, hh * (i / 8) - phase * 24, size, size, '#c1c8c5');
        }
        ctx.restore();
      }
      if (!shown && age >= close) { shown = true; SA.UI.afterBattle(data, battlefield); }
      // 最后几像素只剩门边，战报已经可见。新操作放行，旧按压仍由捕获监听收尾。
      if (active && shown && k < 0.06) { active = false; door.style.pointerEvents = 'none'; release(); }
      if (age < close + hold + open) requestAnimationFrame(frame);
      else { active = false; door.remove(); resultDoor = null; release(); }
    };
    requestAnimationFrame(frame);
  }

  // 世界层只初始化场景与像素画笔。独立预览不创建 HUD、剧情、真人控制、音频总线或赛后结算。
  function prepareWorld(opts) {
    feel = { pause: 0, nextStop: 0, kick: 0, dir: 1, age: 0, tail: 0, flashes: [], wrecks: [], contact: [], escapers: [], escSeq: 0, enemyProfile: null,
      flash: 0, flashCol: '#fff2cc', afterBlasts: [], scorches: [], perf: 0, perfEma: 0.0167, perfBad: 0, perfGood: 0,
      reduced: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches };
    if (B.circuit) feel.steam = SA.SteamView.create();
    feel.depth = SA.BattleDepth.create({
      groundAt,
      waterAt: (x, y) => B.ter?.works?.water?.depth(x, y) || 0,
      perfTier,
      sound: (phase, x) => BA?.event('turn', { phase, x }),
    });
    // 开场时备好小纹理，出膛与爆炸首帧不逐像素计算噪声。
    if (!B.trial?.originalView) feel.gas = reportGas();
    BD = SA.Scenes.pick(opts);
    // 剪影画稿只随独立工具或指定本地试驾加载，未选稿时正式入口没有这份画笔。
    if (!SA.RELEASE && SA.S?.previewOnly && (B.trial || B.presentation) && SA.SceneryStudy)
      feel.study = SA.SceneryStudy.create(B.ter, BD);
    if (!SA.RELEASE && SA.S?.previewOnly && B.trial?.scenery) feel.landscape = B.trial.scenery.create(B, feel.reduced, api.canDrive);
    else if (B.ter?.points) feel.landscape = SA.TerrainScenes.make(B.ter, B.trial?.originalView, feel.study);
    SA.Scenes.beginAnimals?.();
    JETS.clear(); HOOK.p = HOOK.e = null; HFLY.clear(); HFX = [];
    bossShieldHits.length = 0; bossShieldCueAt = -99; bossBarTrail = 1; bossBarTime = 0; bossShieldHover = null;
  }

  function bindCanvas(canvas) {
    cv = canvas;
    dg = cv.getContext('2d', { alpha: false }) || cv.getContext('2d');
    wc = document.createElement('canvas');
    wc.width = Math.ceil(W / ZMIN) + 4;
    wc.height = Math.ceil(H / ZMIN) + 4;
    g = wc.getContext('2d');
  }

  // 只在隔离的模拟上下文里使用。画面停顿由播放时钟消费，规则仍按固定步前进。
  function preview(canvas) {
    sync();
    prepareWorld(B.opts);
    bindCanvas(canvas);
    DPX = cv.width / W;
    feel.quality = SA.Scenes.createQuality();
    const mods = feel.mods = SA.ModView.create();
    return {
      get pause() { return mods.pause; },
      traceShot,
      consume() {
        mods.consume(B, effectsOn());
        // 突围画布每步 1/60 秒，只把本步订阅的真实通知送回同一画笔。
        if (!B.gauntlet || !B.onEvent) return;
        for (const event of B.presentation) {
          if (event.type === 'mob') mobFx(event.data);
          if (event.type === 'mobBlast') battleFx('impact', event.data);
        }
        stepPulse(1 / 60);
        if (B.parts.length) stepParts(1 / 60);
      },
      draw() {
        draw(true);
        // 试验场复用正式准星、蓄力与装填节奏。不挂载主界面、剧情和文字浮层。
        if (B.p.isAI || !B.aim || B.p.dead || B.ending || B.done) return;
        const [x, y] = B.aim;
        const zoom = DPX * B.cam.z;
        const size = 1 / Math.max(1, B.cam.z * 0.93);
        g = dg;
        g.save();
        g.setTransform(zoom, 0, 0, zoom, -B.cam.x * zoom, -B.cam.y * zoom);
        g.translate(x, y);
        g.scale(size, size);
        g.translate(-x, -y);
        reticle(x, y);
        g.restore();
      },
      dispose() { mods.dispose(); },
    };
  }

  function start(opts) {
    if (B) teardown();
    api.startState(opts);
    B = api.getState();
    // 每场按车间装配顺序定一次键位。战损后保留空出的号，驾驶员分工仍按现存武器实时计算。
    hud = { hadTank: B.p.waterMax > 0, lossLead: '', immobile: false, weaponSlots: B.p.groups.slice(),
      slotGuns: new Map(B.p.weapons.map(w => [weaponGroup(w), w])) };
    prepareWorld(opts);
    BA = SA.BattleAudio && SA.Audio ? SA.BattleAudio.make({ getB: () => B, scene: BD, clockRemaining: api.clockRemaining }) : null;

    const screen = document.querySelector('#screen');
    screen.innerHTML = '';
    bindCanvas(h('canvas', { class: 'px', width: W, height: H }));
    // 像素件（js/ui-px.js）没加载时（检查脚本的沙盒只跑战斗逻辑）不搭仪表台，其余照常
    const hasPX = !!(SA.PX && SA.PX.ui);
    if (hasPX) SA.PX.init();
    hud.drum = pxCanvas();
    // 冠军赛只保留场地与车名，暂停、撤退仍走原来的操作。
    if (B.championship) hud.drum.style.display = 'none';
    hud.where = `${B.opts.mode === 'side' ? SA.Config.text('battle_view_outside_prefix') : B.opts.replay && !B.opts.pressure ? SA.Config.text('battle_view_replay_prefix') : ''}${B.ter.def.name}`;
    // 上方压在画面上：左右两块铁名牌（只有名字）+ 正中计时鼓
    hud.top = h('div', { class: B.trial?.arenaShow ? 'bt-top bt-trial-top' : 'bt-top' },
      h('span', { class: 'bt-plate px-sk px-sk-iron' }, SA.Config.text('battle_view_player_name', B.p.name)),
      hud.clock = h('button', { class: 'bt-clock', type: 'button', disabled: true, title: B.championship ? '' : SA.Config.text('score_title'), onclick: pauseBattle },
          hud.homeScore = h('b', { class: 'bt-score home' }), hud.drum, hud.awayScore = h('b', { class: 'bt-score away' }),
          hud.place = h('span', {}, hud.where)),
      hud.foePlate = h('span', { class: 'bt-plate px-sk px-sk-iron' }, B.e ? B.e.name : ''));
    if (!B.e || B.e.reserve) hud.foePlate.style.visibility = 'hidden';
    hud.chHud = h('div', { class: 'bt-ch-hud', hidden: true });
    const settingsTitle = SA.Config.text('home_df3d58c7d84b');
    const hasPXGear = hasPX && typeof SA.PX.ui.btn === 'function' && typeof SA.PX.ui.img === 'function'
      && typeof SA.PX.gear === 'function' && SA.PX.RAMP?.brass;
    const openSettings = () => SA.UI?.settings?.();
    const battleSettings = hasPXGear ? SA.PX.ui.btn(null, {
      title: settingsTitle,
      icon: SA.PX.ui.img(SA.PX.gear(6, 8, SA.PX.RAMP.brass, 0.1)),
      onclick: openSettings,
    }) : h('button', { type: 'button', class: 'bt-settings-fallback', title: settingsTitle, onclick: openSettings }, '⚙');
    battleSettings.classList.add('bt-settings');
    battleSettings.setAttribute('aria-label', settingsTitle);
    hud.stage = h('div', { class: 'bt-stage' }, cv, hud.top, hud.chHud, battleSettings);
    wrap = h('div', { class: 'bt-canvas-wrap' }, hud.stage);
    touchUI = hasPX && isTouchUI();
    const firstFight = opts.mode === 'campaign' && !opts.replay && (opts.storyKey || opts.stageKey) === '0,0';
    // 手机第一场先练双指与手动开火。独立控制火控面板，不启用键鼠专属的机枪教学。
    hud.touchLesson = touchUI && firstFight;
    hud.simple = !touchUI && !!window.matchMedia?.('(pointer: fine)')?.matches && !!(B.opening || firstFight);
    if (B.opening) B.releaseOnly = hud.simple;
    // 开战时若没有可用的起步机枪，不能让对手等待不可能完成的教学。
    B.gunLesson = hud.simple && !B.opening && !SA.Guide?.seen?.('battle.pc_mg') && B.p.groups.length === 1 &&
      B.p.weapons.some(w => !w.blocked && w.cell.id === 'mg_s');
    if (B.gunLesson) B.pcLesson = { kind: 'mg', stage: 'hold', age: 0 };
    hud.aimRing = null;
    hud.dash = hasPX ? dashboard() : null;
    const btRoot = h('div', { class: `bt${touchUI ? ' touchui' : ''}` }, wrap, hud.dash || '', hud.aimRing || '');
    hud.root = btRoot;
    addTurnControl();
    // 设置始终在屏幕安全区，窄战场两边有留白时也不侵占计时牌。
    if (touchUI) btRoot.append(battleSettings);
    if (B.opening) btRoot.classList.add('bt-prologue');
    if (hud.simple) { btRoot.classList.add('bt-onboarding'); hud.top.hidden = true; }
    if (!B.opening && !B.trial && !hud.simple && B.e) {
      // 读数只跟随玩家查看的部件。命中旁边的零件时，保留车体上的受击、损伤与飘字。
      hud.partTag = h('div', { class: 'bt-part' }, hud.partName = h('b'), hud.partHp = h('span'));
      hud.partTag.hidden = true;
      hud.stage.append(hud.partTag);
    }
    // 仪表布局可能在战场画好后再变一次。尺寸通知只登记，避免重设画布宽高擦掉已经画好的帧。
    let fitPending = false;
    if (touchUI && window.ResizeObserver) {
      const c = hud.scope = h('canvas', { class: 'bt-scope' });
      btRoot.append(h('div', { class: 'bt-detail' }, c));
      hud.sizeWatch = new ResizeObserver(entries => {
        if (hud.scope !== c) return;
        // 转屏和安全区变化都可能改变主画布可用空间。
        if (entries.some(e => e.target === wrap)) fitPending = true;
        const entry = entries.find(e => e.target === c);
        if (!entry) return;
        const { width, height } = entry.contentRect;
        hud.scopeFits = height >= 116 && width >= 200;
        if (hud.scopeFits) { c.width = Math.round(2 * width); c.height = Math.round(2 * height); }
        else if (hud.crop) { hud.cancelScope(); hud.crop = null; c.classList.remove('on'); }
      });
      hud.sizeWatch.observe(c);
      hud.sizeWatch.observe(wrap);
    }
    screen.append(btRoot);

    const toNative = (e) => {
      const rc = cv.getBoundingClientRect();
      if (!rc.width || !rc.height || !Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) {
        return B.aimScreen ? B.aimScreen.slice() : [W * 0.72, H * 0.62];
      }
      return [clamp((e.clientX - rc.left) / rc.width * W, 0, W), clamp((e.clientY - rc.top) / rc.height * H, 0, H)];
    };
    if (touchUI) bindTouch(btRoot, toNative);   // 手机：双圈操作接管整块战斗界面，画布自己的鼠标处理不再用
    cv.addEventListener('pointermove', (e) => { if (!touchUI && !B.intro?.reel && !B.opening?.pinned && !(B.watching && B.trial?.arenaShow)) B.aimScreen = toNative(e); });
    cv.addEventListener('pointerleave', (e) => { if (touchUI) return; if (e.pointerType === 'mouse' && !B.keys.tap) B.aimScreen = null; trigger('pointer', false, true); });
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (touchUI || B.opening?.pinned) return;
      // 触屏由父容器统一处理，同一次触碰不能被画布和父容器各计一次。
      if (skipResultClick(e)) return;
      if (skipEntryPointer(e)) return;
      if (B.watching && B.trial?.arenaShow) return;
      B.aimScreen = toNative(e);
      if (e.button === 2) {
        api.releaseTether?.('p');
        return;
      }
      if (e.button !== 0) return;
      trigger('pointer', true);
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointerup', e => { if (!touchUI && e.button === 0) trigger('pointer', false); });
    cv.addEventListener('pointercancel', () => { if (!touchUI) trigger('pointer', false, true); });
    cv.addEventListener('lostpointercapture', () => { if (!touchUI && hud.entryHold) hud.entryHold = 0; });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('keydown', onPauseKey, true);
    window.addEventListener('blur', clearInput);
    window.addEventListener('sa-shell-rotate', clearInput);
    window.addEventListener('resize', fit);
    fit();
    camera(1);
    beginIntro(opts);
    // 仪表数字和灯组画好后高度才完整。只标记变动，下一帧绘制前再量取。
    // fit 会改回被观察的仪表宽度，直接在尺寸通知内调用会造成 WebKit 布局回环。
    if (hud.dash && !touchUI && window.ResizeObserver) {
      hud.sizeWatch = new ResizeObserver(() => { fitPending = true; });
      hud.sizeWatch.observe(hud.dash);
    }
    let last = performance.now(), remainder = 0;
    const mine = B;   // 每场战斗一个循环：换了新的一场，旧循环自己退出
    const modalEl = document.getElementById ? document.getElementById('modal') : document.querySelector?.('#modal');
    let loopErr = 0;
    const loop = (now) => {
      if (B !== mine || B.done) return;
      if (SA.current !== 'battle') { teardown(); return; }
      const rawDt = Math.max(0, (now - last) / 1000); last = now;
      const dt = clamp(rawDt, 0, 0.05);
      // 实时自适应稳帧器（FPS Governor）：掉到 45 FPS 以下无感降档保流畅，恢复 55+ FPS 平滑回升
      if (feel && rawDt > 0.004 && rawDt < 0.25 && !document.hidden) {
        feel.perfEma = feel.perfEma * 0.9 + rawDt * 0.1;
        if (feel.perfEma > 0.022) {
          feel.perfBad += rawDt; feel.perfGood = 0;
          if (feel.perfBad > 0.6 && feel.perf < (feel.perfEma > 0.031 ? 2 : 1)) {
            feel.perf = Math.min(2, feel.perf + 1);
            feel.perfBad = 0;
          }
        } else if (feel.perfEma < 0.0185 && feel.perf > 0) {
          feel.perfGood += rawDt; feel.perfBad = 0;
          if (feel.perfGood > 3.0) { feel.perf--; feel.perfGood = 0; }
        }
      }
      try {
        let hitstopStarted = false;
        if (B.intro) introStep(dt);
        else {
          if (!hud.switchLesson) api.advanceSurrender(dt);
          const paused = !!modalEl && modalEl.hidden === false;
          if (paused && !feel.paused) { clearInput(); BA?.stop(); }
          feel.paused = paused;
          if (!B.frozen && !paused && !hud.switchLesson) {
            const pauseBefore = feel.pause;
            // 顿帧只冻结画面，完整推进规则时钟，避免命中反馈改变碰撞、弹道和资源结算的确定性。
            // 新场和同场平地对照按相同的六十分之一秒推进，渲染帧不改变换脚或飞行顺序。
            if (B.ter?.points || B.trial?.terrainTest) {
              remainder += dt;
              while (remainder + 1e-9 >= 1 / 60 && !B.done && B === mine) {
                remainder -= 1 / 60;
                step(1 / 60);
              }
            } else step(dt * (B.trial?.pace ?? 1) * shellPace());
            hitstopStarted = pauseBefore <= 0 && feel.pause > 0;
            feel.pause = Math.max(0, feel.pause - dt);
            if (B.done && B.trial?.arenaShow) return;
            if (hud.action) updateAction(dt);
          }
        }   // frozen：调试 / 测试时暂停实时推进，只用 debug.step 手动推
        const freezeFrame = !B.intro && feel.pause > 0 && !hitstopStarted;
        if (!freezeFrame) {
          // 命中定格复用上一张画面，等真正重画时再调整尺寸。
          if (fitPending) { fitPending = false; fit(); }
          draw();
        }
        introDraw();
        updateTurnControl();
        hudTick(dt);
      } catch (err) {
        console.error(err);
        if (!SA.RELEASE && now - loopErr > 3000) { loopErr = now; SA.UI.toast(`画面出错：${err && err.message}`); }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  const trialResult = (win, draw) => SA.Config.text(draw ? 'ui_53829b1ffb0b' : win ? 'ui_c328cf26a3fd' : 'ui_bd5cdcb6f4f6');
  // 试驾的白旗与离场共用同一位置。鼠标必须主动移入并停留，弹出提示时恰好指在这里不会误接。
  function trialAction(offer) {
    hud.action?.remove();
    hud.hover = null;
    const key = SA.Config.text(offer ? 'battle_view_accept_button' : 'ui_7c9691192f1b');
    const act = offer ? api.acceptSurrender : api.leaveTrial;
    const button = hud.action = h('button', { class: 'bt-trial-action' + (offer ? ' offer' : ''), type: 'button',
      'aria-keyshortcuts': 'Enter', onclick: act },
      h('i', { 'aria-hidden': 'true' }), h('b', {}, key),
      touchUI ? '' : h('kbd', { 'aria-hidden': 'true' }, '↵'),
      offer ? '' : (hud.count = h('small', {}, String(Math.ceil(B.ending)))));
    if (offer) {
      button.onpointermove = e => {
        if (e.pointerType === 'mouse' && !e.buttons && hud.hover == null) hud.hover = 0;
      };
      button.onpointerleave = button.onpointerdown = () => { hud.hover = null; button.style.removeProperty('--fill'); };
    }
    hud.stage.append(button);
  }

  // 用画面时钟更新铜条，离开按钮、暂停或更换战斗都不会留下异步回调。
  function updateAction(dt) {
    if (B.watching) {
      const count = String(Math.max(0, Math.ceil(B.ending)));
      if (hud.count.textContent !== count) hud.count.textContent = count;
      hud.action.style.setProperty('--fill', clamp(B.ending / B.watchDuration, 0, 1));
    } else if (hud.hover != null) {
      hud.hover += dt;
      hud.action.style.setProperty('--fill', Math.min(1, hud.hover / 0.65));
      if (hud.hover >= 0.65) api.acceptSurrender();
    }
  }

  // 留场时撤下战斗操作。新版试驾只认顶部按钮与回车，抬起扳机或继续驾驶不会跳过战果。
  function watchTrial() {
    clearInput();
    // 桌面可隐藏瞄准纸条，触屏则会压缩它。用已停用的炮组位置展示结果，不盖住战场。
    hud.keys.replaceChildren(h('b', { class: 'bt-plate px-sk px-sk-iron', role: 'status',
      style: 'grid-column:1/-1;place-self:center;padding:4px 12px' }, trialResult(!B.p.dead && B.e.dead, B.draw)));
    for (const pad of [hud.stick, hud.aimRing, hud.aimHome]) if (pad) pad.style.visibility = 'hidden';
    if (B.trial?.arenaShow) {
      hud.root.querySelector('.dash-act').replaceChildren();
      trialAction(false);
      return;
    }
    hud.root.querySelector('.dash-act').replaceChildren(PXI().btn(SA.Config.text('ui_7c9691192f1b'), { onclick: api.leaveTrial }));
    hud.root.addEventListener('pointerdown', e => {
      if (e.button !== 0 || B.done) return;
      e.preventDefault(); e.stopPropagation(); api.leaveTrial();
    }, true);
  }
  // 沿用现成的胜负与重试控件。切场重建试驾状态，不让战损和按住的输入带到下一场。
  function presentTrial(win, draw) {
    const { round, version } = B.trial || {};
    const friendly = !!B.opts.friendlyId, freeArena = !!B.opts.freeArena, cardStyle = friendly || freeArena;
    if (draw) SA.BattleAudio?.report?.(B.opts, 'draw');
    else if (win) SA.BattleAudio?.report?.(B.opts);
    else if (cardStyle && !B.timeout) SA.BattleAudio?.report?.(B.opts, 'defeat');
    const actions = [friendly
      ? { label: SA.Config.text('friendly_draw_again'), onClick: () => SA.S.arenaEntries('friendly')[0]?.start() }
      : { label: SA.Config.text('ui_challenge_retry'), onClick: () => SA.Battle.start(B.opts) }];
    // 本地路线沿用原战报的下一场控件。重试仍复用原签，换场则释放旧页的场景资源与输入。
    if (SA.routeFields && B.trial?.scenery) actions.push({ label: SA.Config.text('ui_challenge_next'), primary: true, onClick: () => {
      const url = new URL(location.href);
      const next = (SA.routeFields.indexOf(B.ter.id) + 1) % SA.routeFields.length;
      url.searchParams.set('route3d', SA.routeFields[next]);
      location.replace(url);
    } });
    else if (round === 1) actions.push({ label: SA.Config.text('ui_challenge_next'), primary: true, onClick: () => {
      const url = new URL(location.href);
      url.searchParams.set('feel', version ? '2-' + version : '2');
      history.replaceState(null, '', url);
      SA.CampUI.feelTrial(2, version);
    } });
    hud.action?.remove();
    const reasons = [];
    // 同一局可能两台车同时倾覆，沿用正式战报的车名与原因格式分别列出。
    for (const s of [B.p, B.e]) {
      const reason = s.events.tipped || s.dead ? s.reason : '';
      if (reason) reasons.push({ side: s, reason });
    }
    const lines = cardStyle
      ? [
        h('div', { class: 'friendly-result-outcome', role: 'status' },
          h('span', {}, SA.Config.text('friendly_result_outcome')),
          h('b', {}, trialResult(win, draw))),
        h('div', { class: 'friendly-result-metrics' },
          h('div', {}, h('small', {}, SA.Config.text('battle_report_damage_dealt')), h('b', {}, Math.round(B.p.dealt))),
          h('div', {}, h('small', {}, SA.Config.text('battle_report_damage_taken')), h('b', {}, Math.round(B.p.taken))),
          h('div', {}, h('small', {}, SA.Config.text('battle_report_duration')), h('b', {}, `${Math.round(B.resultTime ?? B.t)} s`))),
        h('p', { class: 'friendly-result-rule' }, B.p.name, ' vs. ', B.e.name),
        h('p', { class: 'muted friendly-result-no-record' }, SA.Config.text(freeArena ? 'free_no_record' : 'friendly_result_no_record')),
      ]
      : [h('p', {}, SA.Config.text('ui_0cf010dd881d', Math.round(B.p.dealt), Math.round(B.p.taken), Math.round(B.resultTime ?? B.t)))];
    for (const { side, reason } of reasons)
      lines.push(h('p', { class: cardStyle ? 'friendly-result-reason' : '' }, cardStyle
        ? h('span', {}, SA.Config.text('friendly_result_reason'), ' · ', side.name, '：', reason)
        : SA.Config.text(side === B.p ? 'battle_31229846c96d' : 'battle_opponent_result', side.name, reason)));
    if (!cardStyle && win && B.tips) lines.push(h('b', { class: 'bt-trial-tips' }, SA.Config.text('state_290a6c1d1bac', B.tips)),
      h('p', { class: 'muted' }, SA.Config.text('camp_ui_f95dcccbb04f')));
    if (cardStyle && !reasons.length) lines.push(h('p', { class: 'friendly-result-reason muted' }, SA.Config.text('friendly_result_reason'), ' · ', SA.Config.text('friendly_result_none')));
    SA.UI.dialog(freeArena ? SA.Config.text('league_free') : friendly ? SA.Config.text('friendly_result_title') : trialResult(win, draw), lines,
      actions, cardStyle ? SA.Config.text('ui_challenge_fixtures') : SA.Config.text('ui_3fd47edce45b'), () => {
        // 回到刚才的预设或配置台，保留当前选择以便连续换场。
        if (freeArena && SA.FreeArena) return SA.Arena.open('free', true);
        if (B.opts.friendlyId) {
          return SA.Arena.open('friendly', true);
        }
        if (B.opts.sandboxVehicle) return SA.CampUI.sandbox();
        if (B.trial?.scenery) return SA.leavePreview();
        const url = new URL(location.href);
        url.searchParams.delete('feel');
        location.replace(url);
      });
    if (cardStyle) {
      document.querySelector('#modal')?.classList.add('friendly-report');
      SA.UI.stampMoment(B.moment);
    }
  }

  function hudTick(dt) {
    B.hudT -= dt;
    if (B.hudT > 0) {
      // 其余仪表仍按原周期采样。切组、交接或自动出膛时，本帧让炮槽追上已经改变的准星。
      // 切组教学有自己的提示撤回条件，继续走原来的仪表周期。
      if (hud.keys && !B.watching && !hud.switchLesson && (hud.autoShot || hud.keyGroup !== B.p.sel ||
          hud.keyMode !== B.fireMode || hud.keyDrivers !== B.p.drivers || hud.keyAim !== B.autoAim)) renderKeys();
      return;
    }
    B.hudT = 0.1;
    updDash();
    updateSurrenderAction();
  }

  function fit() {
    if (!wrap || !wrap.isConnected) return;
    let aw = wrap.clientWidth - 16;
    let ah = Math.max(240, window.innerHeight - (hud.dash ? hud.dash.offsetHeight : 140) - 28);
    // 横屏战场铺满可用画幅。竖屏先为手指保留控制区，再按容器容纳的最大 16:9 画幅绘制。
    const touch = touchUI && wrap.parentElement && wrap.parentElement.classList.contains('touchui');
    if (touch && hud.aimRing && !hud.aimRing.classList.contains('on')) requestAnimationFrame(() => placeAimRing(null, null, false));
    if (touch) {
      // 部分手机转屏时没有 pointercancel。沿用旧坐标会让下一次移动跳瞄或继续开车。
      const horizontal = window.innerWidth > window.innerHeight;
      if (hud.horizontal != null && hud.horizontal !== horizontal) clearInput();
      hud.horizontal = horizontal;
      aw = wrap.clientWidth;
      // 极窄触屏的履带离画布底部不到一个字高，把读数移到画布下沿，靶位切换时不再挤动战场。
      const strip = hud.partTag && aw < 560 ? 28 : 0;
      wrap.style.setProperty('--strip', strip + 'px');
      hud.stage.style.paddingBottom = strip + 'px';
      ah = Math.max(1, wrap.clientHeight - strip);
    }
    let s = Math.min(aw / W, ah / H);
    const cw = Math.round(W * s), ch = Math.round(H * s);
    hud.heatUnit = clamp(W / Math.max(1, cw), 1, 3.5);
    // 低像素密度竖屏也保留可放大的车体细节，避免从已经缩成几像素的格子里取样。
    const rawDpr = Math.max(window.devicePixelRatio || 1, touch && s > 0 && window.innerHeight > window.innerWidth ? 0.72 / s : 1);
    const dpr = Math.min(rawDpr, touch ? 1.5 : 2);
    cv.style.width = `${cw}px`;
    cv.style.height = `${ch}px`;
    // 保持战斗布局不变，分镜期间单独让画布占据可用的 16:9 区域，触屏横竖切换同步重算。
    if (B.opening && cw && ch) {
      const rect = wrap.getBoundingClientRect();
      hud.stage.style.setProperty('--film-y', `${Math.round((window.innerHeight - rect.height) / 2 - rect.top)}px`);
      hud.stage.style.setProperty('--film-scale', Math.min(window.innerWidth / cw, window.innerHeight / ch));
    }
    const bw = Math.round(cw * dpr), bh = Math.round(ch * dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    DPX = bw / W;
    if (hud.dash) hud.dash.style.width = touch ? '' : `${Math.max(cw, Math.min(wrap.clientWidth, 1040))}px`;   // 仪表台和画面一样宽，窄屏时最少 1040
    hud.bossBarY = measureBossBarY();
    requestAnimationFrame(() => { if (cv && cv.isConnected) hud.bossBarY = measureBossBarY(); });
  }

  // 独立画笔只向工具页提供原版局部效果。没有战斗实例、音频、存档或帧循环。
  // 拖回起点时由工具页恢复取样种子，粒子只在本实例里重建。
  if (!SA.RELEASE && api.sampleRange) {
    B = { parts: [], t: 0, ter: {} };
    feel = { gas: reportGas(), tail: 0, pause: 0, nextStop: 0, kick: 0 };
    return {
      // 固定靶的原画栏直接取正式出膛粒子、弹体和各炮独立的后坐曲线。这里没有真实扳机。
      launch(id, x, y, angle) {
        B.parts.length = 0; B.t = 0; B.shake = 0;
        battleFx('fire', { id, x, y, angle, p: true });
        return STROKE[id].flare;
      },
      stroke(id, back) {
        const p = STROKE[id];
        return Math.round(p.travel * Math.pow(back, p.curve));
      },
      round(ctx, shot, path) {
        g = ctx;
        shotTrails.set(shot, path);
        drawStylizedShot(shot);
      },
      reset(mob, x, y) {
        B.parts.length = 0; B.t = 0; feel.mobBurstUntil = 0;
        if (mob) SA.GauntletView.event(mob, vpart, B, feel, jolt);
        else blastFx(x, y, 2);
      },
      paint(ctx, time) {
        g = ctx;
        while (B.t + 1 / 60 <= time + 1e-8) { stepParts(1 / 60); B.t += 1 / 60; }
        drawParts({ x: 0, y: 0, w: ctx.canvas.width, h: ctx.canvas.height }, false);
      },
    };
  }

  return {
    ...(!SA.RELEASE && { preview }),
    supportsSurrenderAnimation: true,   // battle.js 据此先演升白旗（surrender-start → advanceSurrender → surrender）
    start,
    draw: () => { sync(); draw(); },
    hudTick: (dt) => { sync(); hudTick(dt); },
    camera: (dt) => { sync(); camera(dt); },
    tick: (dt) => { sync(); tick(dt); },
    fit,
    gameSpeed,
    aimWorld: (x, y) => { sync(); const cam = B.cam; B.aimScreen = [(x - cam.x) * cam.z, (y - cam.y) * cam.z]; camera(0); },
    emit,
    effects,
    presentResult,
    // 退场黑幕保留至漫画播放完毕。跳过漫画和正常翻完共用同一结束回调。
    finishOpening() {
      const done = () => {
        // 重复回调不能重发散件。隐私模式可能只更新内存而写不进本地存档，仍应继续进入车间。
        if (SA.S.d.opening?.phase !== 'duel') return;
        SA.S.finishOpeningDuel();
        SA.nav('garage');
        if (!feel.reduced) document.querySelector('#screen')?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 680, easing: 'ease-out' });
      };
      if (SA.Story?.playOpeningComic) SA.Story.playOpeningComic(done);
      else done();
    },
    watchTrial, presentTrial,
    skipIntro: () => { sync(); if (B && B.intro) endIntro(); },
    teardown,
  };
};
