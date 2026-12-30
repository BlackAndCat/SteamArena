// 夺冠加冕大结局演出：击败维多利亚女王号赢得大奖赛后播放。
// 四幕连贯演出：山呼海啸人浪狂欢 → 主角小煤球登台高举黄金奖杯 → 烟花彩带大爆发 → 花哨维多利亚烫金通关视觉奖励 → 进入自由畅玩。
window.SA = window.SA || {};

SA.VictoryFinale = (() => {
  const h = SA.h;
  const SW = 480, SH = 270;
  let activeCleanup = null;

  // 像素双耳维多利亚黄金大奖杯（40×46 原生像素，自带高光扫光与星芒）
  let trophyCache = null;
  function buildTrophySprite() {
    if (trophyCache) return trophyCache;
    const c = document.createElement('canvas');
    c.width = 40; c.height = 46;
    const g = c.getContext('2d');
    const px = (x, y, w, h2, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h2)); };
    const DARK = '#2d1807', SHAD = '#8d5312', GOLD = '#e5a324', HI = '#ffd859', SPEC = '#fff6bf', RUBY = '#c92a2a', RUBY_HI = '#ff7b7b';
    // 底座黑檀木 + 金铭牌
    px(9, 39, 22, 6, DARK);
    px(10, 40, 20, 4, '#3e2310');
    px(12, 36, 16, 4, DARK);
    px(13, 37, 14, 2, SHAD);
    px(14, 41, 12, 2, GOLD);
    px(15, 41, 4, 1, SPEC);
    // 奖杯颈柱 + 中央齿轮环
    px(16, 26, 8, 11, DARK);
    px(17, 26, 6, 10, GOLD);
    px(18, 26, 2, 10, HI);
    px(21, 26, 2, 10, SHAD);
    px(14, 30, 12, 3, DARK);
    px(15, 31, 10, 1, HI);
    // 左右雕花双耳把手
    px(4, 11, 7, 13, DARK);
    px(5, 12, 5, 11, GOLD);
    px(6, 13, 4, 9, '#00000000');
    g.clearRect(7, 14, 3, 7);
    px(5, 12, 2, 4, HI);
    px(29, 11, 7, 13, DARK);
    px(30, 12, 5, 11, SHAD);
    g.clearRect(30, 14, 3, 7);
    px(33, 12, 2, 4, GOLD);
    // 主杯身（上宽下收）
    for (let y = 7; y <= 26; y++) {
      const k = (y - 7) / 19;
      const half = Math.round(12 - k * k * 7);
      px(20 - half - 1, y, half * 2 + 2, 1, DARK);
      px(20 - half, y, half * 2, 1, GOLD);
      px(20 - half + 1, y, Math.max(2, Math.round(half * 0.55)), 1, HI);
      px(20 - half + 2, y, Math.max(1, Math.round(half * 0.22)), 1, SPEC);
      px(20 + Math.round(half * 0.35), y, Math.max(1, Math.round(half * 0.65)), 1, SHAD);
    }
    // 杯口皇冠齿边
    px(7, 5, 26, 3, DARK);
    px(8, 6, 24, 2, HI);
    px(10, 6, 6, 1, SPEC);
    for (const cx of [11, 16, 20, 24, 29]) {
      px(cx - 1, 2, 3, 4, DARK);
      px(cx, 3, 1, 3, SPEC);
    }
    // 中央镶嵌红宝石齿轮星徽
    px(17, 13, 6, 6, DARK);
    px(18, 14, 4, 4, RUBY);
    px(18, 14, 2, 2, RUBY_HI);
    trophyCache = c;
    return c;
  }

  // 安全获取角色像素图（按稳定 id 查找，兼容中英文及离线环境）
  function coalSprite(idOrName, opts) {
    try {
      const ch = SA.Coal?.CAST?.find(c => c.id === idOrName)
        || SA.Coal?.byName?.[idOrName]
        || SA.Coal?.crew?.(idOrName);
      if (ch && SA.Coal?.draw) return SA.Coal.draw(ch, opts);
    } catch (e) { /* ignore */ }
    return null;
  }

  // 渲染玩家当前夺冠爱车到独立包围盒画布（避免网格空白让战车变小）
  function buildPlayerVehicleSprite() {
    try {
      const v = SA.S?.d?.vehicle;
      if (!v || !SA.SPR?.renderVehicle) return null;
      const raw = SA.SPR.renderVehicle(v, { key: 'victory-finale', t: 0, heat: 0.4, water: 1, showWrecks: false, sponsorLevel: SA.UI?.sponsorPaintLevel?.() || 0 });
      const C = SA.K?.CELL || 32;
      let c0 = SA.K?.COLS || 10, c1 = -1, r0 = SA.K?.ROWS || 10;
      SA.V?.each?.(v, (cell, r, c) => {
        c0 = Math.min(c0, c);
        c1 = Math.max(c1, c + (SA.fp?.(cell.id)?.w || 1) - 1);
        r0 = Math.min(r0, r);
      });
      if (c1 < 0) return raw;
      const sx = Math.max(0, (SA.SPR.PADX || 0) + c0 * C - 16);
      const sy = Math.max(0, r0 * C - 12);
      const W = Math.min(raw.width - sx, (c1 - c0 + 1) * C + 36);
      const H = Math.min(raw.height - sy, (SA.K?.ROWS || 10) * C - sy + 12);
      if (W <= 0 || H <= 0) return raw;
      const out = document.createElement('canvas');
      out.width = W; out.height = H;
      const og = out.getContext('2d');
      og.imageSmoothingEnabled = false;
      og.drawImage(raw, sx, sy, W, H, 0, 0, W, H);
      return out;
    } catch (e) { return null; }
  }

  // 播放山呼海啸音效（自动容错）
  function fireSfx(name, opts) {
    try { SA.Audio?.play?.(name, opts); } catch (e) { /* ignore */ }
  }

  function play(done) {
    if (activeCleanup) { activeCleanup(); activeCleanup = null; }
    const en = SA.I18n?.locale === 'en';
    const d = SA.S?.d || {};
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const trophy = buildTrophySprite();
    const carImg = buildPlayerVehicleSprite();
    const vehicleName = d.vehicle?.name || (en ? 'Champion Machine' : '冠军战车');
    const winsCount = d.wins || 0;
    const repCount = d.rep || 0;

    // 预渲染主角小煤球与老友的静止/欢呼帧
    const meIdle = coalSprite('me', { size: 'scene', pose: 'idle', expr: 'normal', look: 1 });
    const meCheer = coalSprite('me', { size: 'scene', pose: 'cheer', expr: 'happy', look: 1 });
    const meJump = coalSprite('me', { size: 'scene', pose: 'wave', expr: 'happy', look: 1 });
    const uncleCheer = coalSprite('uncle', { size: 'scene', pose: 'cheer', expr: 'happy', look: 1 });
    const smithCheer = coalSprite('tom', { size: 'scene', pose: 'cheer', expr: 'happy', look: -1 });
    const pipCheer = coalSprite('timmy', { size: 'scene', pose: 'cheer', expr: 'happy', look: 1 });

    // 生成三层弧形看台 84 只欢呼小煤球观众
    const crowdColors = ['#1b2030', '#2b1d28', '#1a2c24', '#332018', '#2a2417', '#182c30', '#2b2b2b', '#222840'];
    const flagColors = ['#e63946', '#ffd166', '#4ea8de', '#52b788', '#f77f00', '#c77dff', '#fff3b0'];
    const crowd = [];
    const tiers = [
      { y: 126, count: 30, r: 4.0, amp: 4.5 },
      { y: 146, count: 28, r: 4.8, amp: 5.5 },
      { y: 168, count: 26, r: 5.6, amp: 6.5 },
    ];
    let seed = 20261226;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (const tier of tiers) {
      for (let i = 0; i < tier.count; i++) {
        const x = 14 + (i + 0.5) * ((SW - 28) / tier.count) + (rand() - 0.5) * 6;
        // 中央领奖台背后稍微压低或错开，保持构图层次
        const centerDist = Math.abs(x - SW / 2);
        const yCurve = Math.round((centerDist / (SW / 2)) * 8);
        crowd.push({
          x, y: tier.y - yCurve, r: tier.r, amp: tier.amp,
          color: crowdColors[Math.floor(rand() * crowdColors.length)],
          flag: rand() < 0.42 ? flagColors[Math.floor(rand() * flagColors.length)] : null,
          hat: rand() < 0.28,
          phase: rand() * Math.PI * 2,
          freq: 7.5 + rand() * 5.5,
        });
      }
    }

    // 喊声气泡队列（山呼海啸视觉化）
    const shouts = [];
    const shoutPool = en
      ? ['WOOHOO!', 'CHAMPION!', '★ ★ ★', 'BRAVO!', 'YEAH!!', 'NO.1!', '♪ ♪']
      : ['冠军!!', '万岁!!', '太强了!!', '★ ★ ★', '呜呼!!', 'NO.1!', '♪ ♪', '传奇!!'];

    // 物理五彩纸屑 & 烟花粒子
    const confetti = [];
    const fireworks = [];
    const steamPuffs = [];
    const shockRings = [];

    function spawnConfettiBurst(originX, originY, count, spreadVy = -190) {
      for (let i = 0; i < count; i++) {
        const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.45;
        const spd = 75 + Math.random() * 195;
        confetti.push({
          x: originX + (Math.random() - 0.5) * 18,
          y: originY + (Math.random() - 0.5) * 10,
          vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 40,
          vy: Math.sin(ang) * spd + spreadVy * (0.15 + Math.random() * 0.35),
          w: 2 + Math.floor(Math.random() * 3),
          h: 2 + Math.floor(Math.random() * 2),
          color: flagColors[Math.floor(Math.random() * flagColors.length)],
          rot: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 14,
          life: 4.5 + Math.random() * 4.5,
          flutter: Math.random() * Math.PI * 2,
        });
      }
    }

    function spawnFirework(tx, ty, mainColor) {
      const col = mainColor || flagColors[Math.floor(Math.random() * flagColors.length)];
      const particles = [];
      const n = 26 + Math.floor(Math.random() * 14);
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.14;
        const spd = 28 + Math.random() * 72;
        particles.push({
          x: tx, y: ty, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#fff6bf' : col,
          life: 0.9 + Math.random() * 0.65, maxLife: 1.55,
        });
      }
      fireworks.push({ particles });
      shockRings.push({ x: tx, y: ty, r: 2, maxR: 38, color: col, alpha: 0.9 });
    }

    // 顶层全屏演出容器
    const cv = h('canvas', { class: 'vf-canvas', width: SW, height: SH });
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;

    const closeAll = () => {
      if (activeCleanup) { activeCleanup(); activeCleanup = null; }
      done?.();
    };

    // 超级花哨的通关荣耀视觉奖励浮层（第 3 幕起渐显爆发）
    const ribbonTitle = en ? 'GRAND CHAMPION' : '大奖赛总冠军';
    const clearBadge = en ? 'VICTORY · ALL CLEAR' : '荣耀通关';
    const subTitle = en ? 'Legend of the London Steam Arena' : '伦敦蒸汽竞技场 · 传奇加冕';
    const freePlayNote = en
      ? 'Main Grand Prix complete! Enjoy unrestricted Free Play across Honor, Commercial, Friendly & Royal Free Frame.'
      : '大奖赛主线已圆满通关！现在你可以自由使用皇家工程院蓝图，随心挑战荣誉赛、商业赛与友谊赛。';

    const finishBtn = h('button', { type: 'button', class: 'vf-continue-btn', onclick: closeAll },
      h('span', { class: 'vf-btn-shine', 'aria-hidden': 'true' }),
      en ? '🏆 Claim Trophy · Enter Free Play →' : '🏆 捧杯收下 · 进入自由畅玩 →');

    const skipBtn = h('button', {
      type: 'button', class: 'vf-skip-btn',
      onclick: (e) => { e.stopPropagation(); fastForwardToClimax(); },
    }, en ? 'Skip Intro ▸▸' : '直达加冕高潮 ▸▸');

    const rewardOverlay = h('div', { class: 'vf-reward-overlay', 'aria-live': 'polite' },
      h('div', { class: 'vf-sunburst', 'aria-hidden': 'true' }),
      h('div', { class: 'vf-banner' },
        h('div', { class: 'vf-crown-row' },
          h('span', { class: 'vf-star' }, '✦'),
          h('span', { class: 'vf-clear-pill' }, clearBadge),
          h('span', { class: 'vf-star' }, '✦')),
        h('h1', { class: 'vf-title', 'data-text': ribbonTitle }, ribbonTitle),
        h('div', { class: 'vf-sub' }, subTitle)),
      h('div', { class: 'vf-card' },
        h('div', { class: 'vf-card-head' },
          h('span', { class: 'vf-card-crest' }, en ? 'ROYAL GRAND PRIX TROPHY' : '维多利亚大满贯金杯'),
          h('span', { class: 'vf-card-rig' }, `⚙ ${vehicleName}`)),
        h('div', { class: 'vf-card-stats' },
          h('div', { class: 'vf-stat' }, h('small', {}, en ? 'TOTAL WINS' : '累计胜场'), h('b', {}, String(winsCount))),
          h('div', { class: 'vf-stat' }, h('small', {}, en ? 'REPUTATION' : '竞技场声望'), h('b', {}, String(repCount))),
          h('div', { class: 'vf-stat gold' }, h('small', {}, en ? 'UNLOCKED' : '终极特权'), h('b', {}, en ? 'Royal Free Frame' : '皇家自由蓝图'))),
        h('div', { class: 'vf-card-unlocks' },
          h('span', { class: 'vf-badge-chip' }, en ? '★ Grand Prix Champion' : '★ 大奖赛总冠军'),
          h('span', { class: 'vf-badge-chip' }, en ? '★ Unrestricted Blueprints' : '★ 皇家工程院自由蓝图'),
          h('span', { class: 'vf-badge-chip' }, en ? '★ Free Play Unlocked' : '★ 全赛区自由畅玩')),
        h('p', { class: 'vf-free-note' }, freePlayNote),
        h('div', { class: 'vf-actions' }, finishBtn)));

    const stageHint = h('div', { class: 'vf-stage-caption', 'aria-live': 'polite' },
      en ? 'The entire London Steam Arena erupts in thunderous cheers!' : '山呼海啸！整个伦敦蒸汽竞技场为你沸腾！');

    const root = h('div', { class: 'vf-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': ribbonTitle },
      h('div', { class: 'vf-stage' }, cv, stageHint, skipBtn, rewardOverlay));

    document.body.append(root);

    // 演出时间轴控制
    let startMs = performance.now();
    let elapsed = reduce ? 5.2 : 0;
    let lastMs = startMs;
    let rafId = 0;
    let disposed = false;
    let lifted = false;
    let revealed = false;
    let flashAlpha = 0;
    let shakeAmp = 0;
    let nextFireworkT = 0.6;
    let nextShoutT = 0.25;
    let nextConfettiT = 3.2;

    const cueFired = new Set();
    const once = (key, fn) => { if (!cueFired.has(key)) { cueFired.add(key); fn(); } };

    function triggerLiftClimax() {
      if (lifted) return;
      lifted = true;
      flashAlpha = 0.95;
      shakeAmp = 6.5;
      // 6 门蒸汽礼花筒齐发满屏五彩纸屑
      for (const sx of [62, 128, 192, 288, 352, 418]) {
        spawnConfettiBurst(sx, 224, 38, -210);
      }
      // 立即绽放三朵大烟花
      spawnFirework(118, 58, '#ffd166');
      spawnFirework(240, 42, '#ff6b6b');
      spawnFirework(362, 60, '#4ea8de');
      shockRings.push({ x: SW / 2, y: 152, r: 6, maxR: 150, color: '#ffe57f', alpha: 1 });
      // 举杯山呼海啸组合音效
      fireSfx('trial.crowd.salute', { x: 0.25, vol: 0.95 });
      fireSfx('trial.crowd.salute', { x: 0.75, vol: 0.95 });
      fireSfx('trial.crowd.qual.cheer', { vol: 0.85 });
      fireSfx('trial.crowd.alley.clap', { vol: 0.9 });
      fireSfx('trial.crowd.alley.whistle', { vol: 0.55 });
      try { SA.WarAudio?.ui?.('medal', 1); } catch (e) { /* ignore */ }
      stageHint.textContent = en
        ? 'You raise the Grand Prix Trophy high above the roaring crowd!'
        : '小煤球高举维多利亚黄金大奖杯，全场欢呼震彻云霄！';
    }

    function triggerRewardReveal() {
      if (revealed) return;
      revealed = true;
      root.classList.add('vf-revealed');
      skipBtn.hidden = true;
      stageHint.hidden = true;
      spawnFirework(96, 52, '#c77dff');
      spawnFirework(384, 52, '#52b788');
      spawnConfettiBurst(SW / 2, 140, 65, -160);
      fireSfx('trial.crowd.qual.chant', { vol: 0.78 });
      fireSfx('trial.crowd.salute', { x: 0.5, vol: 0.85 });
      setTimeout(() => { try { finishBtn.focus(); } catch (e) { /* ignore */ } }, 180);
    }

    function fastForwardToClimax() {
      if (elapsed < 3.15) { elapsed = 3.15; triggerLiftClimax(); }
      else if (elapsed < 4.8) { elapsed = 4.8; triggerRewardReveal(); }
    }

    // 键盘支持：空格/回车推进或结束，Esc 在揭晓后可退出
    const onKey = (e) => {
      if (disposed) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!revealed) fastForwardToClimax();
        else closeAll();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (!revealed) { triggerLiftClimax(); triggerRewardReveal(); }
        else closeAll();
      }
    };
    window.addEventListener('keydown', onKey, true);
    cv.addEventListener('click', () => { if (!revealed) fastForwardToClimax(); });

    // 开场音乐与人浪起爆
    try { SA.Audio?.menuCue?.('cue.champion'); } catch (e) { /* ignore */ }
    fireSfx('trial.crowd.win', { vol: 0.9 });
    fireSfx('trial.crowd.qual.wave', { vol: 0.8 });

    // 绘一帧像素演出
    function drawScene(t, dt) {
      // 屏幕震动衰减
      shakeAmp = Math.max(0, shakeAmp - dt * 11);
      const sx = shakeAmp > 0.1 ? Math.round((Math.random() - 0.5) * shakeAmp) : 0;
      const sy = shakeAmp > 0.1 ? Math.round((Math.random() - 0.5) * shakeAmp) : 0;

      g.save();
      g.translate(sx, sy);

      // 1. 维多利亚庆典夜空渐变
      const skyBands = [
        [0, '#0d0c18'], [26, '#151226'], [56, '#231833'], [86, '#381e38'], [112, '#542636'], [134, '#73342c'],
      ];
      for (let i = 0; i < skyBands.length; i++) {
        const [y0, col] = skyBands[i];
        const y1 = skyBands[i + 1] ? skyBands[i + 1][0] : 165;
        g.fillStyle = col;
        g.fillRect(0, y0, SW, y1 - y0);
      }

      // 闪烁夜空星点
      for (let i = 0; i < 32; i++) {
        const stx = (i * 73 + 19) % SW, sty = (i * 29 + 7) % 88;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 2.5 + i * 1.7));
        g.fillStyle = `rgba(255, 240, 190, ${tw.toFixed(2)})`;
        g.fillRect(stx, sty, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
      }

      // 2. 6 道交叉摇摆的庆典探照灯光束
      g.save();
      g.globalCompositeOperation = 'lighter';
      const beams = [
        { ox: 42, base: -0.35, amp: 0.28, spd: 1.1, col: 'rgba(255, 206, 94, 0.14)' },
        { ox: 120, base: -0.18, amp: 0.24, spd: 1.45, col: 'rgba(255, 118, 87, 0.12)' },
        { ox: 200, base: 0.05, amp: 0.22, spd: 1.25, col: 'rgba(255, 232, 138, 0.14)' },
        { ox: 280, base: -0.05, amp: 0.22, spd: 1.32, col: 'rgba(255, 232, 138, 0.14)' },
        { ox: 360, base: 0.18, amp: 0.24, spd: 1.5, col: 'rgba(255, 118, 87, 0.12)' },
        { ox: 438, base: 0.35, amp: 0.28, spd: 1.05, col: 'rgba(255, 206, 94, 0.14)' },
      ];
      for (const b of beams) {
        const ang = b.base + Math.sin(t * b.spd + b.ox) * b.amp;
        const topX = b.ox + Math.sin(ang) * 230;
        g.fillStyle = b.col;
        g.beginPath();
        g.moveTo(b.ox - 5, 178);
        g.lineTo(b.ox + 5, 178);
        g.lineTo(topX + 26, -10);
        g.lineTo(topX - 26, -10);
        g.closePath();
        g.fill();
      }
      g.restore();

      // 3. 伦敦天际线 + 大本钟剪影
      g.fillStyle = '#1b1320';
      g.fillRect(0, 108, SW, 45);
      // 大本钟（左侧）
      g.fillRect(54, 52, 18, 70); g.fillRect(58, 40, 10, 12); g.fillRect(62, 31, 2, 9);
      g.fillStyle = '#ffd97a'; g.fillRect(59, 60, 8, 8);
      g.fillStyle = '#1b1320'; g.fillRect(62, 61, 1, 4); g.fillRect(62, 64, 3, 1);
      // 皇家穹顶（右侧）
      g.fillRect(390, 74, 42, 48);
      g.beginPath(); g.arc(411, 74, 18, Math.PI, 0); g.fill();
      g.fillRect(410, 48, 2, 10);

      // 4. 像素烟花（绽放在夜空与天际线之上）
      for (let i = fireworks.length - 1; i >= 0; i--) {
        const fw = fireworks[i];
        let alive = 0;
        for (const p of fw.particles) {
          p.life -= dt;
          if (p.life <= 0) continue;
          alive++;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 42 * dt;
          p.vx *= 0.975;
          const a = Math.max(0, Math.min(1, p.life / p.maxLife));
          g.globalAlpha = a;
          g.fillStyle = p.color;
          g.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
          // 拖尾微星点
          g.fillRect(Math.round(p.x - p.vx * 0.03), Math.round(p.y - p.vy * 0.03), 1, 1);
        }
        g.globalAlpha = 1;
        if (!alive) fireworks.splice(i, 1);
      }

      // 5. 三层大竞技场观众席 + 山呼海啸人浪小煤球观众
      g.fillStyle = '#251a1c'; g.fillRect(0, 118, SW, 68);
      g.fillStyle = '#3b2824'; g.fillRect(0, 128, SW, 2); g.fillRect(0, 148, SW, 2); g.fillRect(0, 170, SW, 3);
      // 看台垂挂红色维多利亚庆典彩旗 bunting
      for (let bx = 0; bx < SW; bx += 20) {
        g.fillStyle = (bx / 20) % 2 === 0 ? '#b92b27' : '#e5a324';
        g.fillRect(bx + 2, 173, 14, 4);
        g.fillRect(bx + 5, 177, 8, 3);
        g.fillRect(bx + 8, 180, 2, 2);
      }
      // 观众人浪波（左→右反复扫过全场）
      const waveCenter = ((t * 240) % (SW + 140)) - 70;
      for (const c of crowd) {
        const waveDist = Math.abs(c.x - waveCenter);
        const waveBoost = waveDist < 65 ? Math.cos((waveDist / 65) * Math.PI * 0.5) * 6.5 : 0;
        const hop = Math.abs(Math.sin(t * c.freq + c.phase)) * c.amp + waveBoost + (lifted ? 2.5 : 0);
        const cy = Math.round(c.y - hop), cx = Math.round(c.x), r = Math.round(c.r);
        // 身体圆煤球
        g.fillStyle = '#09090d';
        g.fillRect(cx - r - 1, cy - r, (r + 1) * 2, r * 2);
        g.fillStyle = c.color;
        g.fillRect(cx - r, cy - r + 1, r * 2, r * 2 - 2);
        // 两只小短手高举欢呼
        g.fillRect(cx - r - 2, cy - r - 1, 2, 3);
        g.fillRect(cx + r, cy - r - 1, 2, 3);
        // 简笔画白眼（看向中央领奖台）
        g.fillStyle = '#f4f7ee';
        g.fillRect(cx - 2, cy - 2, 2, 2);
        g.fillRect(cx + 1, cy - 2, 2, 2);
        // 挥舞彩旗
        if (c.flag) {
          const swing = Math.round(Math.sin(t * 14 + c.phase) * 2);
          g.fillStyle = '#d7c39a';
          g.fillRect(cx + r + 1, cy - r - 8, 1, 9);
          g.fillStyle = c.flag;
          g.fillRect(cx + r + 2, cy - r - 8 + swing, 6, 4);
        }
        if (c.hat) {
          g.fillStyle = '#d49a38';
          g.fillRect(cx - r + 1, cy - r - 2, r * 2 - 2, 2);
        }
      }

      // 6. 场地地面与红毯
      g.fillStyle = '#312925'; g.fillRect(0, 178, SW, SH - 178);
      g.fillStyle = '#4a3d33'; g.fillRect(0, 178, SW, 3);
      // 铺向中央领奖台的红毯金边
      g.fillStyle = '#8b1e22'; g.fillRect(108, 212, 264, 58);
      g.fillStyle = '#e5a324'; g.fillRect(108, 212, 264, 2); g.fillRect(108, 264, 264, 2);

      // 7. 领奖台后方聚光灯下的玩家夺冠爱车！
      if (carImg) {
        const maxW = 148, maxH = 74;
        const scale = Math.min(1, maxW / Math.max(1, carImg.width), maxH / Math.max(1, carImg.height));
        const cw = Math.round(carImg.width * scale), ch = Math.round(carImg.height * scale);
        const carX = Math.round(SW / 2 - cw / 2);
        const carY = Math.round(214 - ch);
        // 车底阴影
        g.fillStyle = 'rgba(0,0,0,0.42)';
        g.fillRect(carX + 6, 211, Math.max(20, cw - 12), 5);
        g.drawImage(carImg, carX, carY, cw, ch);
        // 爱车喷出欢庆金色蒸汽
        if (Math.random() < 0.32) {
          steamPuffs.push({ x: carX + cw * 0.35 + (Math.random() - 0.5) * 20, y: carY + 6, vx: (Math.random() - 0.5) * 14, vy: -22 - Math.random() * 18, r: 3, life: 1.4 });
        }
      }
      for (let i = steamPuffs.length - 1; i >= 0; i--) {
        const sp = steamPuffs[i];
        sp.life -= dt;
        if (sp.life <= 0) { steamPuffs.splice(i, 1); continue; }
        sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.r += dt * 5;
        g.globalAlpha = Math.max(0, sp.life * 0.4);
        g.fillStyle = '#ffe599';
        g.fillRect(Math.round(sp.x - sp.r), Math.round(sp.y - sp.r), Math.round(sp.r * 2), Math.round(sp.r * 2));
        g.globalAlpha = 1;
      }

      // 8. 举杯时的金色圣光柱（从天而降照亮领奖台！）
      if (lifted) {
        const pulse = 0.24 + 0.08 * Math.sin(t * 6);
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = `rgba(255, 224, 118, ${pulse.toFixed(3)})`;
        g.beginPath();
        g.moveTo(SW / 2 - 44, 0);
        g.lineTo(SW / 2 + 44, 0);
        g.lineTo(SW / 2 + 74, 240);
        g.lineTo(SW / 2 - 74, 240);
        g.closePath();
        g.fill();
        g.restore();
      }

      // 9. 三层红绒金边维多利亚领奖台（位置精准留出上下视觉区，确保通关卡弹出后仍完整展示小煤球举杯）
      const podY = 220;
      // 底层大台
      g.fillStyle = '#140c0a'; g.fillRect(156, podY - 2, 168, 22);
      g.fillStyle = '#6e191d'; g.fillRect(158, podY, 164, 18);
      g.fillStyle = '#e5a324'; g.fillRect(158, podY, 164, 3); g.fillRect(158, podY + 15, 164, 3);
      // 左二阶 & 右三阶
      g.fillStyle = '#140c0a'; g.fillRect(166, podY - 14, 42, 16);
      g.fillStyle = '#7e2226'; g.fillRect(168, podY - 12, 38, 12);
      g.fillStyle = '#d49a38'; g.fillRect(168, podY - 12, 38, 2);
      g.fillStyle = '#140c0a'; g.fillRect(272, podY - 10, 42, 12);
      g.fillStyle = '#7e2226'; g.fillRect(274, podY - 8, 38, 8);
      g.fillStyle = '#d49a38'; g.fillRect(274, podY - 8, 38, 2);
      // 正中冠军最高台（NO.1）
      g.fillStyle = '#140c0a'; g.fillRect(204, podY - 30, 72, 32);
      g.fillStyle = '#9c2429'; g.fillRect(206, podY - 28, 68, 28);
      g.fillStyle = '#ffd859'; g.fillRect(206, podY - 28, 68, 4);
      g.fillStyle = '#c5841d'; g.fillRect(206, podY - 24, 68, 2);
      // 领奖台正面金质 1 号徽牌
      g.fillStyle = '#2d1807'; g.fillRect(228, podY - 20, 24, 16);
      g.fillStyle = '#ffd859'; g.fillRect(230, podY - 18, 20, 12);
      g.fillStyle = '#7a191b';
      // 像素数字 "1"
      g.fillRect(239, podY - 16, 3, 9);
      g.fillRect(237, podY - 15, 2, 2);
      g.fillRect(236, podY - 8, 9, 2);

      // 10. 两侧激动助威的老友（远房亲戚、皮普、老汤姆）
      const drawFriend = (img, fx, fy, ph) => {
        if (!img) return;
        const bounce = Math.round(Math.abs(Math.sin(t * 9.5 + ph)) * (lifted ? 8 : 4));
        g.drawImage(img, Math.round(fx - img.width / 2), Math.round(fy - 46 - bounce));
      };
      drawFriend(uncleCheer, 186, podY - 12, 0.4);
      drawFriend(pipCheer, 134, podY + 8, 1.9);
      drawFriend(smithCheer, 294, podY - 8, 2.8);

      // 11. 主角小煤球登台 & 高举大奖赛黄金奖杯！！
      let meX = SW / 2, meY = podY - 28;
      let meSprite = meIdle;
      let trophyX = SW / 2, trophyY = podY - 28 - 44;
      let trophyGlow = 0.5;

      if (t < 1.55) {
        // 第1幕：小煤球在左侧红毯激动蹦跳准备冲上领奖台
        meX = 110 + (t / 1.55) * 65;
        meY = podY + 8 - Math.abs(Math.sin(t * 11)) * 7;
        meSprite = meJump || meIdle;
        // 黄金奖杯静静伫立在最高领奖台中央闪耀
        trophyX = SW / 2;
        trophyY = podY - 28 - 44;
      } else if (t < 3.1) {
        // 第2幕前半：小煤球一跃跳上冠军领奖台！
        const u = Math.min(1, (t - 1.55) / 1.1);
        const arc = Math.sin(u * Math.PI) * 34;
        meX = 175 + (SW / 2 - 175) * u;
        meY = (podY + 8) + ((podY - 28) - (podY + 8)) * u - arc;
        meSprite = u < 0.85 ? (meJump || meIdle) : (meIdle || meCheer);
        trophyX = SW / 2 + (1 - u) * 0;
        trophyY = podY - 28 - 44;
      } else {
        // 3.1s 起：高光时刻！小煤球高举黄金奖杯，欢呼蹦跳！
        const liftU = Math.min(1, (t - 3.1) / 0.35);
        const ease = 1 - Math.pow(1 - liftU, 3);
        const cheerBounce = Math.round(Math.abs(Math.sin((t - 3.1) * 10.5)) * 6);
        meX = SW / 2;
        meY = podY - 28 - cheerBounce;
        meSprite = meCheer || meIdle;
        // 奖杯随双臂高举到小煤球头顶之上，带轻微胜利晃动！
        trophyX = SW / 2 + Math.round(Math.sin((t - 3.1) * 5) * 1.5);
        trophyY = Math.round((podY - 28 - 44) - ease * 36 - cheerBounce);
        trophyGlow = 1.0;
      }

      // 绘制主角小煤球（放大 ~1.25 倍突出主角存在感，保持锐利像素）
      if (meSprite) {
        const mw = Math.round(meSprite.width * 1.25), mh = Math.round(meSprite.height * 1.25);
        g.drawImage(meSprite, Math.round(meX - mw / 2), Math.round(meY - mh + 12), mw, mh);
      }

      // 绘制黄金冠军奖杯 + 闪耀金光晕 + 十字像素星芒
      if (trophy) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        const gr = (lifted ? 32 : 20) + Math.sin(t * 7) * 5;
        const grad = g.createRadialGradient(trophyX, trophyY + 20, 3, trophyX, trophyY + 20, gr);
        grad.addColorStop(0, `rgba(255, 244, 170, ${(0.55 * trophyGlow).toFixed(2)})`);
        grad.addColorStop(1, 'rgba(255, 180, 40, 0)');
        g.fillStyle = grad;
        g.fillRect(trophyX - gr, trophyY + 20 - gr, gr * 2, gr * 2);
        g.restore();

        g.drawImage(trophy, Math.round(trophyX - trophy.width / 2), Math.round(trophyY));

        // 奖杯四周跳跃的像素十字星芒
        for (let k = 0; k < (lifted ? 5 : 2); k++) {
          const ang = t * 2.2 + k * ((Math.PI * 2) / 5);
          const spX = Math.round(trophyX + Math.cos(ang) * (lifted ? 24 : 16));
          const spY = Math.round(trophyY + 14 + Math.sin(ang * 1.3) * 16);
          const sz = Math.sin(t * 12 + k * 2.1) > 0.15 ? 3 : 1;
          g.fillStyle = '#fff9d6';
          g.fillRect(spX - sz, spY, sz * 2 + 1, 1);
          g.fillRect(spX, spY - sz, 1, sz * 2 + 1);
        }
      }

      // 12. 扩散声浪环 & 看台欢呼文字气泡
      for (let i = shockRings.length - 1; i >= 0; i--) {
        const sr = shockRings[i];
        sr.r += dt * 95;
        sr.alpha -= dt * 1.1;
        if (sr.alpha <= 0 || sr.r >= sr.maxR) { shockRings.splice(i, 1); continue; }
        g.save();
        g.globalAlpha = Math.max(0, sr.alpha);
        g.strokeStyle = sr.color;
        g.lineWidth = 2;
        g.beginPath(); g.arc(sr.x, sr.y, sr.r, 0, Math.PI * 2); g.stroke();
        g.restore();
      }

      for (let i = shouts.length - 1; i >= 0; i--) {
        const sh = shouts[i];
        sh.life -= dt;
        if (sh.life <= 0) { shouts.splice(i, 1); continue; }
        sh.y -= 18 * dt;
        g.save();
        g.globalAlpha = Math.min(1, sh.life * 1.8);
        g.font = 'bold 9px monospace';
        const tw = g.measureText(sh.text).width + 8;
        const bx = Math.round(sh.x - tw / 2), by = Math.round(sh.y);
        g.fillStyle = '#140c0a'; g.fillRect(bx - 1, by - 1, tw + 2, 13);
        g.fillStyle = '#fff5d6'; g.fillRect(bx, by, tw, 11);
        g.fillStyle = sh.color; g.fillText(sh.text, bx + 4, by + 9);
        g.restore();
      }

      // 13. 满屏物理飘落五彩纸屑（前景最上层！）
      for (let i = confetti.length - 1; i >= 0; i--) {
        const cf = confetti[i];
        cf.life -= dt;
        if (cf.life <= 0 || cf.y > SH + 12) { confetti.splice(i, 1); continue; }
        cf.vy += 120 * dt;
        cf.vx *= 0.985;
        cf.x += (cf.vx + Math.sin(t * 7 + cf.flutter) * 26) * dt;
        cf.y += cf.vy * dt;
        cf.rot += cf.spin * dt;
        const hFlip = Math.max(1, Math.round(Math.abs(Math.cos(cf.rot)) * cf.h));
        g.fillStyle = cf.color;
        g.fillRect(Math.round(cf.x), Math.round(cf.y), cf.w, hFlip);
      }

      // 高光白闪渐隐
      if (flashAlpha > 0.01) {
        g.fillStyle = `rgba(255, 248, 210, ${Math.min(1, flashAlpha).toFixed(3)})`;
        g.fillRect(0, 0, SW, SH);
        flashAlpha = Math.max(0, flashAlpha - dt * 2.1);
      }

      g.restore();
    }

    // 主循环
    function tick(now) {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0, (now - lastMs) / 1000));
      lastMs = now;
      elapsed += dt;

      // 剧情节奏节点
      if (elapsed >= 0.7) once('roar1', () => {
        shakeAmp = 3.2;
        fireSfx('trial.crowd.roar', { vol: 0.85 });
        fireSfx('trial.crowd.salute', { x: 0.3, vol: 0.75 });
      });
      if (elapsed >= 1.85) once('rise1', () => {
        fireSfx('trial.crowd.qual.rise', { vol: 0.85 });
        fireSfx('trial.crowd.alley.whistle', { vol: 0.45 });
        stageHint.textContent = en
          ? 'Stepping onto the Champion Podium!'
          : '主角小煤球一跃登上伦敦冠军领奖台！';
      });
      if (elapsed >= 3.1) triggerLiftClimax();
      if (elapsed >= 4.75) triggerRewardReveal();

      // 持续生成的狂欢喊声气泡、烟花与庆典彩带
      if (elapsed >= nextShoutT && shouts.length < 10) {
        nextShoutT = elapsed + (lifted ? 0.24 : 0.38);
        shouts.push({
          x: 34 + Math.random() * (SW - 68),
          y: 112 + Math.random() * 44,
          text: shoutPool[Math.floor(Math.random() * shoutPool.length)],
          color: Math.random() < 0.5 ? '#9e1c1c' : '#8d4c0e',
          life: 1.35 + Math.random() * 0.5,
        });
      }
      if (elapsed >= nextFireworkT) {
        nextFireworkT = elapsed + (lifted ? (0.42 + Math.random() * 0.55) : (0.95 + Math.random() * 0.6));
        spawnFirework(52 + Math.random() * (SW - 104), 24 + Math.random() * 58);
        if (lifted && Math.random() < 0.38) fireSfx('trial.crowd.salute', { x: 0.2 + Math.random() * 0.6, vol: 0.42 });
      }
      if (lifted && elapsed >= nextConfettiT && confetti.length < 240) {
        nextConfettiT = elapsed + 0.55;
        spawnConfettiBurst(40 + Math.random() * (SW - 80), -4, 16, 10);
      }

      drawScene(elapsed, dt);
      rafId = requestAnimationFrame(tick);
    }

    if (reduce) {
      triggerLiftClimax();
      triggerRewardReveal();
      drawScene(elapsed, 0.016);
    }
    rafId = requestAnimationFrame(tick);

    activeCleanup = () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKey, true);
      root.remove();
    };
  }

  return { play };
})();
