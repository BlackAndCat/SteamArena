// 车间猫只持有临时姿态与坐标；复用煤球贴图，不接触车辆、库存或页面操作。
window.SA = window.SA || {};
SA.WorkshopCats = (() => {
  // 每次进车间创建一组。绘制借用编辑器的循环，离场统一回收节点和局部监听。
  function create(root, ids, blocked) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const layer = document.createElement('canvas'), ink = layer.getContext('2d');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:8;image-rendering:pixelated';
    root.append(layer);
    const cats = ids.map(id => ({ id, x: 0, y: 0, next: 0, visible: false, react: 0 }));
    const coats = SA.Animals.cats;
    const visitor = { id: coats[Math.floor(Math.random() * coats.length)], x: 0, y: 0, next: 0, react: 0, visible: false };
    let last = 0, rightIdle = performance.now() / 1000, nextLayout = 0, targets = [], target = null, shake = null, disposed = false;
    // 不拦截事件：猫的命中只附加反馈，装配、按钮和输入仍按原流程处理。
    function touch(e) {
      const now = performance.now() / 1000;
      if (e.target.closest('.ed-cat')) rightIdle = now;
      if (e.type !== 'pointerdown' || e.button !== 0 || blocked()) return;
      let hit = visitor.visible && Math.abs(e.clientX - visitor.x) < 22 && e.clientY > visitor.y - 39 && e.clientY < visitor.y + 7;
      if (hit) visitor.react = now + 0.65;
      if (e.target === root.querySelector('.ed-stage canvas')) {
        for (const cat of cats) if (cat.visible && Math.abs(e.clientX - cat.screenX) < 22 * cat.scaleX &&
            Math.abs(e.clientY - cat.screenY + 16 * cat.scaleY) < 25 * cat.scaleY) {
          cat.react = now + 0.65; hit = true;
        }
      }
      if (hit) SA.Audio?.meow?.();
    }
    for (const type of ['pointerdown', 'input', 'wheel']) root.addEventListener(type, touch, { capture: true, passive: true });

    // 蓝图猫只走可放下完整贴图的空纸面；碰到模块、安装候选或教学时立即让开。
    function blueprint(g, t, width, height, safe, transform) {
      const dt = Math.min(0.05, Math.max(0, t - last));
      for (const cat of cats) {
        cat.visible = false;
        if (blocked()) continue;
        if (t >= cat.next) {
          cat.next = reduce.matches ? Infinity : t + 5 + Math.random() * 7;
          for (let n = 0; n < 20; n++) {
            const x = 34 + Math.random() * Math.max(1, width - 68), y = 50 + Math.random() * Math.max(1, height - 62);
            if (!safe(x, y) || cats.some(other => other !== cat && Math.hypot(other.x - x, other.y - y) < 64)) continue;
            cat.tx = x; cat.ty = y;
            if (!cat.x || reduce.matches) { cat.x = x; cat.y = y; }
            break;
          }
        }
        if (!cat.x) continue;
        const dx = (cat.tx ?? cat.x) - cat.x, dy = (cat.ty ?? cat.y) - cat.y, distance = Math.hypot(dx, dy);
        const step = reduce.matches ? 0 : Math.min(1, dt * 24 / Math.max(1, distance));
        // 改装占用原来的空地时立即换位，否则每帧都在被占位置试步，猫会一直消失。
        if (!safe(cat.x, cat.y)) { cat.next = cat.x = 0; continue; }
        if (safe(cat.x + dx * step, cat.y + dy * step)) { cat.x += dx * step; cat.y += dy * step; }
        else cat.next = 0;
        cat.visible = true;
        const bounce = !reduce.matches && (distance > 2 || cat.react > t) ? Math.abs(Math.sin(t * 16)) * 3 : 0;
        SA.Animals.paint(g, cat.id, cat.x, cat.y - bounce, 13, reduce.matches ? 0 : t, dx < 0 ? -1 : 1);
        [cat.screenX, cat.screenY] = transform(cat.x, cat.y);
        const [sx, sy] = transform(cat.x + 1, cat.y + 1);
        cat.scaleX = Math.abs(sx - cat.screenX); cat.scaleY = Math.abs(sy - cat.screenY);
      }
    }

    // 只在低频布局采样时读 DOM。停在控件外侧，爪子只是像素线，不会触发目标事件。
    function layout(t) {
      nextLayout = t + 0.5;
      if (layer.width !== innerWidth) layer.width = innerWidth;
      if (layer.height !== innerHeight) layer.height = innerHeight;
      targets = [];
      for (const [selector, kind] of [['.plate-name', 'name'], ['.px-stats [data-stat]', 'meter'], ['.ed-sheet .meter', 'meter'], ['.ed-lever button', 'deploy'], ['.ed-cat .switch', 'shop']]) {
        const el = root.querySelector(selector);
        if (!el || !el.getClientRects().length) continue;
        const r = el.getBoundingClientRect();
        if (r.top < 35 || r.bottom > innerHeight - 12) continue;
        // 商店两边分别是首访提示和分类页签，猫坐在开关上沿，往下试探。
        const above = kind === 'shop', x = above ? r.left + 18 : r.right + 28 < innerWidth ? r.right + 23 : r.left - 23;
        if (x < 25 || x > innerWidth - 25) continue;
        targets.push({ x, y: above ? r.top - 1 : r.bottom, kind, el, edge: x > r.right ? r.right : r.left });
      }
    }
    function clearShake() {
      shake?.cancel(); shake = null;
    }
    // 接在编辑器帧末尾运行，不另开 RAF、定时器或全局监听。教学、弹窗和选件时完全隐藏。
    function frame(t, cockpit) {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0, t - last)); last = t;
      ink.clearRect(0, 0, layer.width, layer.height);
      visitor.visible = false;
      if (blocked() || document.hidden) { clearShake(); target = null; return; }
      if (t >= nextLayout) layout(t);
      if (target && !target.el.isConnected) { clearShake(); target = null; }
      if (t >= visitor.next || !target) {
        clearShake();
        const shop = t - rightIdle > 22 && targets.find(p => p.kind === 'shop');
        const choices = targets.filter(p => p.kind !== 'shop' && p.el !== target?.el);
        target = shop || choices[Math.floor(Math.random() * choices.length)] || targets[0];
        visitor.next = reduce.matches ? Infinity : t + 8 + Math.random() * 5;
        if (target && (!visitor.x || reduce.matches)) { visitor.x = target.x; visitor.y = target.y; }
      }
      if (!target) return;
      // 布局变化时更新锚点，禁止猫停在旧控件坐标上。
      const fresh = targets.find(p => p.el === target.el);
      if (!fresh) { clearShake(); target = null; return; }
      target = fresh;
      const dx = target.x - visitor.x, dy = target.y - visitor.y, distance = Math.hypot(dx, dy);
      const step = reduce.matches ? 1 : Math.min(1, dt * 100 / Math.max(1, distance));
      visitor.x += dx * step; visitor.y += dy * step;
      const arrived = distance < 4, acting = arrived && !reduce.matches;
      if (acting && target.kind === 'shop' && !shake && t - rightIdle > 22) {
        shake = target.el.animate?.([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-3deg)' }, { transform: 'rotate(3deg)' }, { transform: 'rotate(0deg)' }], { duration: 540, iterations: 2 });
        rightIdle = t;
      }
      if (reduce.matches) clearShake();
      const hop = !reduce.matches && (visitor.react > t || !arrived) ? Math.abs(Math.sin(t * 14)) * 3 : 0;
      const direction = target.kind === 'shop' ? 1 : Math.sign(target.edge - visitor.x);
      // 先看按钮，探到一半回头看驾驶舱，爪子仍朝着原来的按钮收回来。
      const phase = t * 2.5;
      const glance = acting && target.kind === 'deploy' && cockpit && Math.cos(phase) < 0;
      const look = glance ? Math.sign(cockpit[0] - visitor.x) : direction;
      SA.Animals.paint(ink, visitor.id, visitor.x, visitor.y - hop, 13, reduce.matches ? 0 : t, look || 1);
      if (acting) {
        const reach = Math.max(0, Math.sin(phase));
        if (reach > 0) {
          ink.fillStyle = '#e1bf94';
          const down = target.kind === 'shop';
          ink.fillRect(Math.round(visitor.x + direction * 8), Math.round(visitor.y - (down ? 6 : 11)),
            down ? 5 : Math.round(direction * (5 + 11 * reach)), down ? Math.round(6 + 9 * reach) : 4);
        }
      }
      visitor.visible = true;
    }
    function dispose() {
      disposed = true; clearShake(); layer.remove();
      for (const type of ['pointerdown', 'input', 'wheel']) root.removeEventListener(type, touch, true);
    }
    return { blueprint, frame, dispose };
  }
  return { create };
})();
