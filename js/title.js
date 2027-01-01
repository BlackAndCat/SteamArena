// 启动标题、公告和战斗徽记。标题先显示，剧情与分镜在进场前补齐同一个接口。
window.SA = window.SA || {};

SA.Story = (() => {
  // 首访标题可先复用像素界面的 DOM 工厂，通用界面到达后它会转交给 SA.h。
  const h = SA.h || SA.PX.ui.h, P = SA.PAL;

  // 版本公告默认收起，只在新版本首次打开时显示小徽标。
  const NOTICE_SEEN = 'steam_arena_release_notice_seen';
  function releaseNotice() {
    const anchor = h('div', { class: 'release-notice-anchor' });
    let closed = false, detach;
    if (SA.noticeReady) {
      // 保留原锚点和院子附加的定位。标题重建或已经离场时，迟到的公告不再注册外部监听。
      SA.noticeReady.then(ok => {
        if (closed || !anchor.isConnected) return;
        if (ok) detach = mountNotice(anchor);
        if (!detach) anchor.remove();
      }).catch(error => { anchor.remove(); console.warn(error); });
    } else {
      detach = mountNotice(anchor);
      if (!detach) return null;
    }
    return { anchor, stop() { closed = true; detach?.(); } };
  }

  // 公告到达后才读取版本和已读状态，不让同步配置请求重新阻塞页面。
  function mountNotice(anchor) {
    const notice = SA.Config.get('notice');
    if (!notice?.version) return null;
    const en = SA.I18n?.locale === 'en';
    const title = notice.title?.[en ? 'en' : 'zh-CN'] || notice.title?.['zh-CN'] || '';
    const items = notice.items?.[en ? 'en' : 'zh-CN'] || notice.items?.['zh-CN'] || [];
    if (!Array.isArray(items)) return null;
    let seen = false;
    try { seen = localStorage.getItem(NOTICE_SEEN) === notice.version; } catch { /* 禁用本地存储时仍可查看公告。 */ }
    const badge = h('i', { class: 'release-notice-badge', 'aria-hidden': 'true' });
    const panel = h('div', { class: 'release-notice-panel px-sk px-sk-note', hidden: true },
      h('b', {}, title), items.map(item => h('div', {}, item)));
    const button = h('button', { class: 'btn release-notice-button', type: 'button', 'aria-expanded': 'false', title }, title, badge);
    if (seen) badge.hidden = true;
    const close = () => { panel.hidden = true; button.setAttribute('aria-expanded', 'false'); };
    const toggle = () => {
      const open = panel.hidden;
      panel.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      if (open) {
        badge.hidden = true;
        try { localStorage.setItem(NOTICE_SEEN, notice.version); } catch { /* 公告仍保持可用。 */ }
      }
    };
    button.addEventListener('click', toggle);
    anchor.append(button, panel);
    const outside = event => { if (!anchor.contains(event.target)) close(); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }

  // 剧情与徽记共用的轮廓色。
  const OUT = '#140c0a';

  // ---------- 徽记：齿轮底 + 两门交叉的卡隆炮 ----------
  // 64×64，rot = 齿轮转角；返回 { cv, muzzles: [[x, y, dx, dy]...] }（炮口位置和朝向，开火特效用）
  const EC = [32, 34], EL = 27;
  const EDIR = [[-Math.SQRT1_2, -Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2]];
  // 标题转角随等待时间递增。只保留当前转动帧与战场鸣炮使用的静止帧，角度仍按原档取样。
  let stillEmblem, spinningEmblem;
  function emblem(rot = 0) {
    const key = Math.round(rot * 20);
    if (!key && stillEmblem) return stillEmblem;
    if (spinningEmblem?.key === key) return spinningEmblem.image;
    const icon = emblemParts ||= makeEmblem();
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const g = cv.getContext('2d'), img = g.createImageData(64, 64);
    const pixels = new Uint32Array(img.data.buffer);
    pixels.set(icon.fixed);
    // 仅齿圈外缘受转角影响，炮身、槽口、明暗和炮口位置不变。
    for (const tooth of icon.rim) {
      const ph = (((tooth.angle - rot) / icon.pitch) % 1 + 1) % 1;
      if (Math.abs(ph - 0.5) <= 0.2) pixels[tooth.index] = tooth.color;
    }
    // 描边不能从已经描好的相邻像素继续扩散。图案四周均留有透明边距。
    const raw = pixels.slice();
    for (let i = 64; i < pixels.length - 64; i++) {
      if (!raw[i] && (raw[i - 1] || raw[i + 1] || raw[i - 64] || raw[i + 64])) pixels[i] = icon.outline;
    }
    g.putImageData(img, 0, 0);
    const muzzles = EDIR.map(([dx, dy]) => [EC[0] + dx * EL, EC[1] + dy * EL, dx, dy]);
    const image = { cv, muzzles };
    if (!key) stillEmblem = image;
    else spinningEmblem = { key, image };
    return image;
  }

  // 徽记的固定部件只算一次。预先记录外缘齿圈每个候选像素的极角和材质色。
  let emblemParts;
  function makeEmblem() {
    const B3 = P.brass, IR = P.iron, teeth = 12;
    // 卡隆炮外形：u = 沿炮管（-EL 炮尾 → +EL 炮口），返回半径
    const prof = (u) => (u < -EL - 3.5 ? 0 : u < -EL ? 2.4 : u < -EL + 10 ? 5.4 : u < EL - 5 ? 4.4 - (u - (-EL + 10)) * 0.025 : u < EL ? 4.9 : 0);
    const cannon = (x, y, [dx, dy]) => {
      const px = x + 0.5 - EC[0], py = y + 0.5 - EC[1], u = px * dx + py * dy, v = px * -dy + py * dx;
      const r = prof(u);
      if (!r || Math.abs(v) > r) return null;
      if (u > EL - 1.6 && Math.abs(v) < r - 1.8) return P.black;                 // 炮口
      if ((u > -EL + 8 && u < -EL + 10) || (u > EL - 6.5 && u < EL - 5)) return v < 0 ? B3[3] : B3[1];   // 黄铜箍
      const k = v / r;
      return k < -0.45 ? IR[4] : k < 0.1 ? IR[3] : k < 0.6 ? IR[2] : IR[1];
    };
    const fixed = new Uint32Array(64 * 64), rim = [], pitch = Math.PI * 2 / teeth;
    const colors = {};
    const rgba = hex => colors[hex] ||= new Uint32Array(new Uint8Array([
      parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255,
    ]).buffer)[0];
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const index = y * 64 + x, barrel = cannon(x, y, EDIR[1]) || cannon(x, y, EDIR[0]);
      if (barrel) { fixed[index] = rgba(barrel); continue; }
      const px = x + 0.5 - EC[0], py = y + 0.5 - EC[1], r = Math.hypot(px, py);
      if (r < 7 || r > 27) continue;
      const lit = (-px - py) / (r * Math.SQRT2);
      const color = rgba(r < 9 || (r > 12.5 && r < 14.5) ? B3[1]
        : lit > 0.55 && (r > 19 || r < 11) ? B3[3] : lit < -0.45 ? B3[1] : B3[2]);
      if (r > 21) rim.push({ index, angle: Math.atan2(py, px), color });
      else fixed[index] = color;
    }
    return { fixed, rim, pitch, outline: rgba(OUT) };
  }

  // ---------- 场景：黎明的伦敦 + 窝棚 ----------
  const SW = 480, SH = 270, WALL = 150, FLOOR = 232;
  // 城市剪影（固定种子）
  const CITY = (() => {
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const far = [], near = [], chim = [];
    for (let x = -10; x < SW + 20;) { const w = 18 + r() * 30; far.push([x, 104 + r() * 26, w]); x += w; }
    for (let x = -10; x < SW + 20;) {
      const w = 22 + r() * 40, y = 118 + r() * 22; near.push([x, y, w]);
      if (r() < 0.55) { const cx = x + 4 + r() * (w - 10); chim.push([cx, y - 14 - r() * 14]); }
      x += w + r() * 6;
    }
    return { far, near, chim };
  })();
  // 标题复用不透明的城市与天空底图。剧情镜头会横向摇动，保留原画法；烟团始终按原时钟叠画。
  let skyline;
  function paintCity(g) {
    const bands = [[0, '#1a1614'], [36, '#231a1e'], [62, '#35202a'], [84, '#542a26'], [102, '#7e3c22'], [118, '#a9561e'], [132, '#d27a2c'], [142, '#ee9c3e']];
    bands.forEach(([y, col], i) => { g.fillStyle = col; g.fillRect(0, y, SW, (bands[i + 1] ? bands[i + 1][0] : SH) - y); });
    // 太阳：一圈一圈的像素圆
    for (const [r, col] of [[30, '#f0a444'], [24, '#f8c25a'], [18, '#ffd97a']]) circle(g, 376, 128, r, col);
    g.fillStyle = '#5a2e26';
    for (const [x, y, w] of CITY.far) g.fillRect(Math.round(x), Math.round(y), Math.ceil(w), SH - Math.round(y));
    // 钟楼
    g.fillRect(84, 60, 16, 90); g.fillRect(88, 48, 8, 12); g.fillRect(91, 40, 2, 8);
    g.fillStyle = '#f5d77a'; g.fillRect(89, 70, 6, 6); g.fillStyle = '#5a2e26'; g.fillRect(91, 71, 1, 3); g.fillRect(91, 73, 3, 1);
    g.fillStyle = '#2e1a1a';
    for (const [x, y, w] of CITY.near) g.fillRect(Math.round(x), Math.round(y), Math.ceil(w), SH - Math.round(y));
    for (const [x, y] of CITY.chim) g.fillRect(Math.round(x), Math.round(y), 5, 30);
  }
  function sky(g, t, title = false) {
    if (title && !skyline) {
      skyline = document.createElement('canvas');
      skyline.width = SW; skyline.height = SH;
      paintCity(skyline.getContext('2d', { willReadFrequently: true }));
    }
    if (title) g.drawImage(skyline, 0, 0);
    else paintCity(g);
    // 烟囱冒烟
    CITY.chim.forEach(([x, y], i) => {
      for (let k = 0; k < 4; k++) {
        const f = ((t * 0.25 + k / 4 + i * 0.37) % 1), py = y - 4 - f * 60, px = x + 2 + f * 22 + Math.sin(f * 6 + i) * 3, r = 3 + f * 7;
        g.globalAlpha = 0.45 * (1 - f);
        circle(g, px, py, r, f < 0.5 ? P.steam[1] : P.steam[0]);
      }
    });
    g.globalAlpha = 1;
  }
  function circle(g, cx, cy, r, col) {
    g.fillStyle = col;
    for (let y = -Math.floor(r); y <= r; y++) { const w = Math.floor(Math.sqrt(Math.max(0, r * r - y * y))); g.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1); }
  }

  // ---------- 开始界面 ----------
  // 首访时原启动层会在标题出现后移除。必要时把同一根进度条和刷新按钮借给战后转场。
  const track = globalThis.document?.getElementById?.('sa-boot-track');
  const retry = globalThis.document?.getElementById?.('sa-boot-retry');
  const slow = globalThis.document?.getElementById?.('sa-boot-slow');
  // 两种开发入口都复用同一开场编辑器；页面选字模式可在标题出现后即时开启。
  const canEditOpening = () => !SA.RELEASE && !!SA.StoryDev && (SA.StoryDev.enabled() || !!SA.Text?.isEditing?.());
  function title(onStart, preview) {
    const bg = h('canvas', { class: 'px title-bg', width: SW, height: SH });
    const em = h('canvas', { class: 'px title-emblem', width: 64, height: 64 });
    // 序战本身随时可以从头开始。已进车间的玩家档和无序战的工具档都保留独立的继续入口。
    const routes = SA.routeFields;
    const fresh = !routes && (preview ? preview.duel : SA.S.d.opening?.phase === 'duel');
    const canSkip = !routes && (preview ? preview.skip : SA.S.canSkipTutorial());
    const checkingSkip = canSkip === null;
    // 原位置先留一行给存档。轮次只取正式读档后的赛程，并让文本管理器照常应用翻译与作者覆盖。
    const place = h('div', { class: 'title-save' });
    function showPlace() {
      const goal = !fresh && SA.UI.raceGoal(), savePlace = goal && [goal.round, goal.name].filter(Boolean).join(' · ');
      place.textContent = fresh ? '新的存档' : `继续存档 · ${savePlace}`;
    }
    if (!routes && (!preview || fresh)) showPlace();
    // 只在本地选场时复用原版标题的按钮行，名称直接取当前语言的正式地形表。
    const go = h('button', { class: 'btn primary title-go', type: 'button' }, routes ? SA.TERRAINS[routes[0]].name : fresh ? '开始游戏' : SA.Config.text('title_continue'));
    const fields = routes?.slice(1).map(id => h('button', { class: 'btn', type: 'button', onclick: () => start(() => onStart(id)) }, SA.TERRAINS[id].name));
    // 跳过是独立选择。默认焦点和回车仍走正常开始或继续，写档失败时留在标题。
    // 已取得第三胜的存档先开放继续和重开。给待核对的跳过按钮留位，避免它突然挪到指尖下方。
    const skip = canSkip || checkingSkip ? h('button', {
      class: checkingSkip ? 'btn title-skip-slot' : 'btn title-skip', type: 'button', 'data-page-key': 'title-skip', disabled: checkingSkip,
      onclick: () => whenReady(() => {
        if (SA.S.skipTutorial()) start(() => SA.nav('garage'));
        else place.textContent = SA.Config.text('ui_200b105318dc');
      }),
    }, SA.Config.text('title_skip_tutorial')) : null;
    const restart = !routes && !fresh && (preview || !SA.Camp.isDesignMode())
      ? h('button', { class: 'btn title-new', type: 'button', 'data-page-key': 'title-new', onclick: () => whenReady(confirmNewGame, true) }, SA.Config.text('title_new_game')) : null;
    const edit = !SA.RELEASE && !routes ? h('button', { class: 'btn small', type: 'button', 'data-story-action': '1' }, '编排开场剧情') : null;
    // 手机竖着拿时才出现（css .title-land）：浏览器不肯转屏也能横着玩，见 js/orient.js；放在最后，不挪动作者文本按位置记的 key
    const land = SA.Orient && SA.Orient.touch() && !SA.Orient.on()
      ? h('button', { class: 'btn small title-land', type: 'button', 'data-page-key': 'title-land', onclick: () => SA.Orient.enter() }, SA.Config.text('orient_title_enter')) : null;
    const notice = releaseNotice();
    const root = h('div', { class: 'title', role: 'dialog', 'aria-label': '蒸汽竞技场' }, bg,
      h('div', { class: 'title-card' }, em,
        h('h1', { class: 'title-name' }, '蒸汽竞技场'),
        h('div', { class: 'title-sub' }, 'STEAM  ARENA'),
        h('div', { class: checkingSkip ? 'title-actions check-skip' : 'title-actions' }, go, ...(fields || [skip, restart])), edit,
        routes ? null : place, land, notice?.anchor));
    // 菜单已经能操作时继续显示实际下载进度，不占标题卡的布局空间。
    // 读档重建标题或点击进场后，旧回调不能摘掉下一处借用的进度条。
    if (track && SA.gameReady) {
      root.append(track);
      SA.gameReady.then(() => { if (track.parentNode === root) track.remove(); });
    }
    document.body.append(root);
    const g = bg.getContext('2d'), eg = em.getContext('2d');
    // 背后旋转的大齿轮剪影预绘到离屏画布，避免标题页每帧执行上万次三角函数与 fillRect。
    const gearSprite = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 228;
      const gg = c.getContext('2d');
      gg.fillStyle = 'rgba(20,12,10,0.42)';
      const mid = 114;
      // 齿圈与辐条才需要极角。连续的两像素方块合成一段，半透明剪影每处只画一次。
      function filled(x, y) {
        const r2 = x * x + y * y;
        if (r2 > 112 * 112 || r2 < 12 * 12) return false;
        if (r2 > 96 * 96) return Math.abs(((Math.atan2(y, x) / (Math.PI / 9)) % 1 + 1) % 1 - 0.5) < 0.24;
        if (r2 > 30 * 30 && r2 < 76 * 76) return Math.abs(Math.sin(Math.atan2(y, x) * 3)) * Math.sqrt(r2) < 7;
        return true;
      }
      for (let y = -112; y <= 112; y += 2) {
        let start = null;
        for (let x = -112; x <= 114; x += 2) {
          if (filled(x, y)) start ??= x;
          else if (start !== null) {
            gg.fillRect(mid + start, mid + y, x - start, 2);
            start = null;
          }
        }
      }
      return c;
    })();
    let raf = 0, t = 0, last = performance.now(), left = false, waiting = false;
    let warmScene = fresh, warming = false, lastEmblem;
    // 首次输入只接收一次。下载期间保留动态标题与原进度条，不提前退场或写入跳过进度。
    function whenReady(action, afterSave = false) {
      if (left || waiting) return;
      if (!afterSave) warmScene = false;   // 跳过教学等操作将直达车间，不再生成序战场地。
      const ready = afterSave ? preview?.duelReady || SA.titlePreview?.ready : SA.gameReady;
      if (!ready) return action();
      waiting = true;
      const card = root.querySelector('.title-card');
      card.setAttribute('aria-busy', 'true');
      if (track) card.append(track);
      if (slow) card.append(slow);
      ready.then(ok => {
        if (left) return;
        waiting = false;
        track?.remove();
        slow?.remove();
        if (ok) action();
        if (!left) card.removeAttribute('aria-busy');
      });
    }
    function nextLayer() {
      if (warmScene && !left && SA.Scenes.prepareOpening()) window.requestIdleCallback(nextLayer);
    }
    const frame = (now) => {
      if (left) return;
      // 场景脚本到达后即可准备，不等车间。只在标题仍显示且浏览器空闲时推进。
      if (warmScene && !warming && SA.Scenes?.prepareOpening && window.requestIdleCallback) {
        warming = true;
        window.requestIdleCallback(nextLayer);
      }
      if (edit) edit.hidden = !canEditOpening();
      t += Math.min(0.05, (now - last) / 1000); last = now;
      g.imageSmoothingEnabled = false;
      sky(g, t, true);
      const rot = t * 0.12, cx = SW / 2, cy = 118;
      g.save();
      g.translate(cx, cy);
      g.rotate(rot);
      g.drawImage(gearSprite, -114, -114);
      g.restore();
      g.fillStyle = P.bg[1]; g.fillRect(0, 228, SW, SH - 228);
      g.fillStyle = P.bg[3]; g.fillRect(0, 228, SW, 2);
      const icon = emblem(Math.floor(t * 8) / 8 * 0.35).cv;
      if (lastEmblem !== icon) {
        eg.clearRect(0, 0, 64, 64);
        eg.drawImage(icon, 0, 0);
        lastEmblem = icon;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    // 开场音乐仍等正式音效库到齐。已有档案重开会刷新页面，不在旧页面构建看台。
    function prepareOpening() {
      if (SA.gameReady) { SA.gameReady.then(ok => { if (ok) prepareOpening(); }); return; }
      if (left) return;
      SA.Audio?.preloadOpeningMusic?.();
    }
    // 读档失败时恢复页接管。其他标签页改变进度或跳过资格时，放弃排队输入并重建标题。
    if (preview) preview.ready.then(ok => {
      if (!ok) return;
      const allowed = SA.S.canSkipTutorial();
      if (fresh === (SA.S.d.opening?.phase === 'duel') &&
          (checkingSkip || canSkip === allowed) && !SA.Camp.isDesignMode()) {
        if (checkingSkip && allowed) { skip.classList.replace('title-skip-slot', 'title-skip'); skip.disabled = false; }
        if (!fresh) showPlace();
        return;
      }
      closeTitle();
      root.remove();
      title(onStart);
    });
    if (fresh) prepareOpening();
    // 标题层高于常规弹窗。原生模态框将焦点留在确认与取消之间，Esc 关闭时不写档。
    function confirmNewGame() {
      if (left || waiting) return;
      const error = h('p', { class: 'warn bad', role: 'alert', hidden: true }, SA.Config.text('ui_200b105318dc'));
      const prompt = h('dialog', { class: 'panel dialog title-confirm', 'aria-labelledby': 'title-confirm-heading' },
        h('div', { class: 'panel-head' }, h('h2', { id: 'title-confirm-heading' }, SA.Config.text('ui_3cc5117ceee4'))),
        h('div', { class: 'panel-body' }, h('p', {}, SA.Config.text('ui_e043c6a05108')),
          h('p', { class: 'muted' }, SA.Config.text('ui_e3f2b2f425d5')), error),
        h('div', { class: 'dialog-actions' },
          h('button', { class: 'btn', autofocus: true, onclick: () => prompt.close() }, SA.Config.text('editor_2cd0f3be8738')),
          h('button', { class: 'btn danger', onclick: () => {
            // 重开后同样回到新档标题，保留正常开始和跳过教程两个选择。
            if (!SA.restartGame()) error.hidden = false;
          } }, SA.Config.text('ui_0d031bc74539'))));
      prompt.onclose = () => prompt.remove();
      root.append(prompt);
      prompt.showModal();
      prepareOpening();
    }
    const onKey = (e) => {
      if (!SA.Input.canStart(e)) return;
      if (document.querySelector('.sd, .vn, .title-confirm[open]') || (e.target !== go && e.target.tagName === 'BUTTON')) return;
      if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { e.preventDefault(); e.stopImmediatePropagation(); start(); }
    };
    window.addEventListener('keydown', onKey, true);
    function closeTitle() {
      left = true;
      notice?.stop?.();
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey, true);
    }
    function start(alt) {
      // 跳过教学、继续进度及其他入口可能立即访问车间，只有新档正常开场可提前放行。
      whenReady(() => {
        closeTitle();
        root.classList.add('out');
        setTimeout(() => root.remove(), 420);
        (typeof alt === 'function' ? alt : onStart)();
      }, !alt && preview?.duel);
    }
    go.addEventListener('click', () => start());
    if (edit) {
      edit.addEventListener('click', () => whenReady(() => { if (canEditOpening()) SA.StoryDev.editor('opening'); }));
      edit.hidden = !canEditOpening();
    }
    setTimeout(() => go.focus(), 0);
  }

  // 过场沿用同一幅城市和同一组启动控件。标题移除启动层后，不能再按 id 查找进度条。
  return { title, emblem, releaseNotice, scene: { SW, SH, WALL, FLOOR, OUT, sky, circle, track, retry, canEditOpening } };
})();
