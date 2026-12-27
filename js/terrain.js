// 分段地形的尺寸一律按改装台大格填写，进入战斗时只换算一次。
// 规则坐标向下为正，图纸高度向上为正。场外接回原有平地，转角不重定位物体。
window.SA = window.SA || {};
SA.Terrain = (() => {
  const g = 2 * SA.K.CELL;

  // 试驾用同一对外坡。岸宽单独传入，以四分之一格逐次试验真实的跨越上限。
  function quarry(width = 2.5, depth = 0.25, bank = 0.75, height = 1.75) {
    const left = 24 - width / 2, right = 24 + width / 2;
    const ditch = depth ? [[left, 0], [left + bank, -depth], [right - bank, -depth], [right, 0]] : [];
    // 低位机枪和高抛火炮共用射位，台面在原图上抬四分之一格，保留原稿用于回放。
    return { id: 'quarry', name: SA.TERRAINS.hills.name, profile: [[0, 0], [6, 0], [12, height], [16, height], [22, 0], ...ditch,
      [26, 0], [32, height], [36, height], [42, 0], [48, 0]], frontGap: 36 * g };
  }
  const courses = {
    quarry: () => quarry(), ridge: () => quarry(0, 0), original: () => quarry(2.5, 0.25, 0.75, 1.5),
    wide: () => quarry(4, 0.25, 1), deep: () => quarry(2.5, 0.5),
  };

  // 轮廓与高度查询只用连续世界坐标。负坐标也属于场内，不能按画布宽度截断。
  function create(spec, center, floor) {
    const def = typeof spec === 'string' && Object.hasOwn(courses, spec) ? courses[spec]() : spec;
    if (!def?.profile) return null;
    const len = def.profile.at(-1)[0] * g, x0 = center - len / 2;
    const points = [];
    for (const [u, h] of def.profile) {
      const x = x0 + u * g, y = floor - h * g, prev = points.at(-1);
      if (prev?.x === x) continue; // 宽沟两端与外坡共用岸点。
      if (prev) prev.slope = (y - prev.y) / (x - prev.x);
      points.push({ x, y, slope: 0 });
    }
    function segment(x) {
      let lo = 0, hi = points.length;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (points[mid].x > x) hi = mid;
        else lo = mid;
      }
      return points[lo];
    }
    function at(x) {
      const p = segment(x);
      return p.y + p.slope * (x - p.x);
    }
    return { id: typeof spec === 'string' ? spec : def.id, def, len, x0, points, segment, at,
      bounds: { left: x0 - 2 * g, right: x0 + len + 2 * g }, frontGap: def.frontGap };
  }

  return { quarry, create, has: id => Object.hasOwn(courses, id) };
})();
