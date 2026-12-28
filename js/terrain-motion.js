// 机械活动面。每个战斗步只推进一次，各车接地、瞄准和实弹扫掠共用同一组世界折点。
window.SA = window.SA || {};
SA.TerrainMotion = (() => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // 轮廓查询闭包持有原数组。原位更新折点和法线，镜头与弹丸的上下界也随之移动。
  function refresh(ter) {
    let top = Infinity, bottom = 820;
    for (let i = 0; i < ter.points.length; i++) {
      const p = ter.points[i], q = ter.points[i + 1];
      p.slope = q ? (q.y - p.y) / (q.x - p.x) : 0;
      p.norm = Math.hypot(1, p.slope);
      top = Math.min(top, p.y); bottom = Math.max(bottom, p.y + 100);
    }
    ter.peak = top; ter.shotBottom = bottom;
  }

  // 力矩以吨乘世界像素计。履带和脚掌已扣除刃口分力，悬空的脚、跳起的车都不传力。
  function moment(s, x) {
    if (s.dead || s.airDuration || s.support?.air) return 0;
    const h = s.support, points = h?.points || s.floorContacts;
    if (!points?.length) return 0;
    let arm = h?.brace ? (h.brace.x - x) * h.brace.load : 0;
    for (const p of points) if (p.load && !p.air) arm += (p.x - x) * p.load;
    return s.mass * arm;
  }

  function balance(ter, signal) {
    // 大轴埋在桥面下 88 像素。桥臂、承重脚、车身和摆脚目标均绕同一个固定销心转动。
    const x = ter.x0 + ter.len / 2, depth = 88, y = ter.at(x) + depth;
    const limit = Math.atan(0.44), pull = 1 / 7900;
    const deck = { x, y, depth, angle: 0, speed: 0, torque: 0, step, move };
    let tooth = 0;
    function step(b, cars, dt) {
      const a = deck.angle;
      deck.torque = cars.reduce((v, s) => v + moment(s, x), 0);
      // 配重回正力和油缸阻尼允许过零后回摆，机械止挡限制最大俯仰。转速上限避免一帧穿过整段悬挂。
      deck.speed = clamp(deck.speed + dt * (3.4 * (deck.torque * pull - Math.sin(a)) - 2.43 * deck.speed), -0.24, 0.24);
      deck.angle = clamp(a + dt * deck.speed, -limit, limit);
      if (Math.abs(deck.angle) === limit) deck.speed = 0;
      if (deck.angle === a) return;
      const co = Math.cos(deck.angle), si = Math.sin(deck.angle);
      const project = u => x + (u - x - depth * Math.sin(a)) * co / Math.cos(a) + depth * si;
      const surface = u => y - depth / co + (u - x) * si / co;
      // 场边转角会展开退路。两端留足整车余量，弹道在场界外仍能回落到同一根梁上。
      ter.points[0].x = b.bounds.left - 240;
      ter.points[1].x = b.bounds.right + 240;
      for (const p of ter.points) p.y = surface(p.x);
      refresh(ter);
      for (const s of cars) {
        if (s.dead || s.airDuration || s.support?.air) continue;
        const dx = project(s.pivX) - s.pivX;
        s.x += dx; s.pivX += dx;
        const gear = s.runningGear;
        if (gear?.walking) {
          gear.lastX += dx;
          for (const p of gear.feet) {
            p.x = project(p.x);
            if (p.swing) {
              // 收腿中途换向的起点可能已经在空中，保留它相对旧梁面的净空。
              const lift = y - depth / Math.cos(a) + (p.from - x) * Math.tan(a) - p.fromY;
              p.from = project(p.from); p.to = project(p.to); p.fromY = surface(p.from) - lift;
            }
          }
        }
      }
      if (Math.abs(deck.angle - tooth) > 0.087) {
        tooth = deck.angle; signal('loose', x, y, 'iron', 0.64);
      }
    }
    // 超过履带在湿铁板上的静摩擦角才开始溜坡。反向给油能回爬，伸爪扣梁的四足不会被平移。
    function move(s, dx, dt) {
      if (s.chassisId !== 'track' || !s.support || s.support.air || s.airDuration) return dx;
      const grade = Math.sin(deck.angle), down = Math.sign(grade);
      const slip = Math.max(0, Math.abs(grade) - (s.dir === -down ? 0.255 : 0.18));
      const speed = s.deckSlip || 0;
      s.deckSlip = speed + clamp(165 * down * slip - speed, -72 * dt, 72 * dt);
      return dx + s.deckSlip * dt;
    }
    return deck;
  }
  function create(ter, signal) {
    if (ter.id === 'balance') return balance(ter, signal);
  }
  return { create };
})();
