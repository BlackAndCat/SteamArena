// 方盒比稿只读取朝右的整车剪影。每组按起转时的车况取样，不给单独零件造转身模型。
SA.TurnBox = (() => {
  'use strict';
  const { abs, sin, cos, PI, min, max, floor, ceil, round } = Math;
  const foot = SA.K.ROWS * SA.K.CELL;
  const scratch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const plate = document.createElement('canvas').getContext('2d');
  const mix = document.createElement('canvas').getContext('2d');
  const fit = (g, w, h) => {
    if (g.canvas.width < w) g.canvas.width = ceil(w / 64) * 64;
    if (g.canvas.height < h) g.canvas.height = ceil(h / 64) * 64;
  };

  // 两像素一格。由外向内漫灌，只填实被围起来的孔，保留外沿缺口、悬挑和脚间的负形。
  function trace(canvas, pivotX, length, dimSide = false) {
    fit(scratch, canvas.width, canvas.height);
    scratch.clearRect(0, 0, canvas.width, canvas.height);
    scratch.drawImage(canvas, 0, 0);
    const { data } = scratch.getImageData(0, 0, canvas.width, canvas.height);
    const w = ceil(canvas.width / 2) + 2, h = ceil(canvas.height / 2) + 2;
    const mask = new Uint8Array(w * h), solid = new Uint8Array(w * h), queue = new Int32Array(w * h);
    for (let y = 0; y < canvas.height; y++) {
      let i = (y * canvas.width) * 4 + 3;
      const row = (1 + (y >> 1)) * w + 1;
      for (let x = 0; x < canvas.width; x++, i += 4) {
        const j = row + (x >> 1);
        if (data[i] >= 168) solid[j] = mask[j] = 1;
        else if (dimSide && data[i] >= 80) mask[j] = 1;
      }
    }
    let start = 0, end = 0;
    function flood(i) {
      if (mask[i] === 0) { mask[i] = 2; queue[end++] = i; }
    }
    flood(0);
    while (start < end) {
      const i = queue[start++];
      flood(i + 1); flood(i - 1); flood(i + w); flood(i - w);
    }

    // 整车只有一种箱体厚度。短突起缩成窄棱，承载面以下留出两列着地支撑。
    const half = round(min(56, max(36, 26 + length * 0.12)));
    const ox = pivotX + (canvas.originX || 0), oy = foot + (canvas.originY || 0);
    const columns = [];
    let left = Infinity, right = -Infinity, roof = 0, bottom = 0;
    for (let col = 1; col < w - 1; col++) {
      const x = (col - 1) * 2 - ox, bands = [];
      for (let row = 1; row < h - 1;) {
        if (mask[row * w + col] === 2) { row++; continue; }
        const top = (row - 1) * 2 - oy;
        let body = false;
        while (mask[row * w + col] !== 2) {
          if (solid[row * w + col]) body = true;
          row++;
        }
        const low = (row - 1) * 2 - oy;
        left = min(left, x); right = max(right, x + 2);
        roof = min(roof, top); bottom = max(bottom, low);
        bands.push({ top, low, body });
      }
      if (!bands.length) continue;
      // 合并轮廓完全相同的相邻列。长直装甲用一块面，缺口两侧不可拼在一起。
      const last = columns.at(-1);
      if (last?.end === x && bands.length === last.bands.length &&
          bands.every(({ top, low, body }, i) => top === last.bands[i].top && low === last.bands[i].low && body === last.bands[i].body))
        last.end += 2;
      else columns.push({ x, end: x + 2, bands });
    }
    const slabs = [], shoulder = round(roof * 0.63);
    for (const { x, end, bands } of columns) for (const { top, low, body } of bands) {
      // 只用整车最高点确定收肩位置。侧挂外伸部分沿近侧箱壁走，过中不能跑到前脸中央。
      if (!body) slabs.push({ x, end, top, low, side: true });
      else if (low < -28 && low - top < 18) slabs.push({ x, end, top, low, depth: max(5, low - top) });
      else {
        if (top < shoulder) slabs.push({ x, end, top, low: min(low, shoulder), depth: round(half * 0.8) });
        if (low > shoulder && top < -28) slabs.push({ x, end, top: max(top, shoulder), low: min(low, -28), depth: half });
        if (low > -28) slabs.push({ x, end, top: max(top, -28), low, feet: true });
      }
    }
    return { slabs, half, left, right, roof, bottom };
  }

  // 整块暗铁与分面铁壳沿用正式调色板。像素缓冲按浏览器的 RGBA 顺序存放。
  function tone(hex) {
    const n = parseInt(hex.slice(1), 16);
    return 0xff000000 | (n & 255) << 16 | n & 0xff00 | n >>> 16;
  }
  const { iron, dark, brass } = SA.PAL;
  const cast = tone(dark[1]), rim = tone(brass[2]), shadow = tone(dark[0]), bevel = tone(iron[3]);
  const steel = [null, iron[0], iron[1], iron[2], dark[1], dark[2]].map(s => s && tone(s));

  // 沿观察射线与轮廓挤出的棱柱求交。固定屏幕横坐标时，车尾到车头就是从远到近的覆盖顺序。
  // 同一棱柱先写顶面，再写迎向观察者的端面或侧面，像素列共边，过中时仍看得见完整的厚度。
  let buffer, colors, faces;
  function turn(shell, c, s, facet) {
    const { left, right, half, roof, bottom } = shell;
    const pitch = 0.16 * min(1, s * 2), rise = ceil((max(-left, right) * s + half * abs(c)) * pitch);
    const x = floor(min(left * c, right * c) - half * s) - 2, y = floor(roof - rise) - 2;
    const w = ceil(max(left * c, right * c) + half * s) - x + 2, h = ceil(bottom + rise) - y + 2;
    fit(plate, w, h);
    if (!buffer || buffer.width < w || buffer.height < h) {
      buffer = plate.createImageData(plate.canvas.width, plate.canvas.height);
      colors = new Uint32Array(buffer.data.buffer);
      faces = new Uint8Array(colors.length);
    }
    const stride = buffer.width;
    faces.fill(0, 0, stride * h);
    const dir = c < 0 ? -1 : 1, ac = abs(c);
    function slab(part, z0, z1) {
      const a = part.x, b = part.end;
      const begin = ceil(min(a * c, b * c) - z1 * s - 0.5);
      const stop = ceil(max(a * c, b * c) - z0 * s - 0.5);
      for (let u = begin; u < stop; u++) {
        const sx = u + 0.5, z = sx * s * dir;
        const near = (b - sx * c) / s;
        const limit = ac < 1e-7 ? Infinity : ((dir > 0 ? z1 : -z0) + z) / ac;
        const d1 = min(near, limit);
        const d0 = max((a - sx * c) / s, ac < 1e-7 ? -Infinity : ((dir > 0 ? z0 : -z1) + z) / ac);
        const i = u - x - y * stride, r = round(part.top + pitch * d1);
        const tone = part.feet ? 4 : part.side ? 5 : near < limit ? 2 : 1;
        for (let j = round(part.top + pitch * d0); j < r; j++) faces[i + j * stride] = part.feet ? 4 : 3;
        const edge = round(part.low + pitch * d1);
        for (let j = r; j < edge; j++) faces[i + j * stride] = tone;
      }
    }
    for (const part of shell.slabs) {
      if (part.feet) {
        const cut = round(half * 0.44);
        if (dir > 0) slab(part, -half, -cut);
        slab(part, cut, half);
        if (dir < 0) slab(part, -half, -cut);
      } else if (part.side) slab(part, half - 12, half);
      else slab(part, -part.depth, part.depth);
    }
    // 硬像素暖边只沿整个外壳走一遍。甲为一整块铸铁，乙以同一灯位切出暗侧、亮顶与前端。
    for (let row = 0; row < h; row++) {
      const end = row * stride + w;
      for (let i = row * stride; i < end; i++) {
        const face = faces[i];
        if (!face) { colors[i] = 0; continue; }
        const above = faces[i - stride];
        if (face !== 4 && !above) colors[i] = rim;
        else if (face !== 4 && !faces[i - 1]) colors[i] = bevel;
        else if (!faces[i + stride] || !faces[i + 1]) colors[i] = shadow;
        else if (!facet) colors[i] = cast;
        // 细小帽沿不到两像素时并入下面的面色，压住擦过斜面时的单点闪烁。
        else if (face === 3 && above !== 3 && faces[i + stride] !== 3) colors[i] = steel[faces[i + stride]];
        else if (above === 3 && faces[i - 2 * stride] === 3 && face !== 3 && face !== 4) colors[i] = bevel;
        else if (face === 2 && faces[i - 1] === 1) colors[i] = steel[3];
        else colors[i] = steel[face];
      }
    }
    plate.putImageData(buffer, 0, 0, 0, 0, w, h);
    return { x, y, w, h, nose: right * c };
  }

  // 侧面交接只在很小的转角内发生。两份图在透明底上互补相加，车身内部不会透出厂房。
  function draw(ctx, shell, { pivotX, progress, fromFacing, canvas }, facet) {
    const yaw = (fromFacing < 0 ? 1 - progress : progress) * PI;
    const c = cos(yaw), s = sin(yaw), sign = c < 0 ? -1 : 1;
    const ax = pivotX + (canvas.originX || 0), ay = foot + (canvas.originY || 0);
    function side(g) {
      g.save();
      g.scale(sign, 1);
      g.drawImage(canvas, -ax, -ay);
      g.restore();
    }
    if (s < 1e-6) {
      side(ctx);
      return { x: sign > 0 ? shell.left : -shell.right, y: shell.roof,
        w: shell.right - shell.left, h: shell.bottom - shell.roof, nose: shell.right * sign };
    }
    const frame = turn(shell, c, s, facet);
    const { x, y, w, h } = frame;
    const t = min(1, s / 0.43);
    if (t === 1) ctx.drawImage(plate.canvas, 0, 0, w, h, x, y, w, h);
    else {
      const start = sign > 0 ? ax : canvas.width - ax;
      const dx = ceil(max(-x, start)), dy = max(-y, ay);
      const W = ceil(dx + max(x + w, canvas.width - start)), H = dy + max(y + h, canvas.height - ay);
      fit(mix, W, H);
      mix.clearRect(0, 0, W, H);
      mix.save();
      mix.translate(dx, dy);
      const weight = t * t * (3 - 2 * t);
      mix.globalAlpha = 1 - weight;
      side(mix);
      mix.globalCompositeOperation = 'lighter';
      mix.globalAlpha = weight;
      mix.drawImage(plate.canvas, 0, 0, w, h, x, y, w, h);
      mix.restore();
      ctx.drawImage(mix.canvas, 0, 0, W, H, -dx, -dy, W, H);
    }
    return frame;
  }
  return { trace, draw };
})();
