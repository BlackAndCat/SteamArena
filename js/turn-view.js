// 战斗和实验室共用的转身画笔。局部 x 沿装配图朝前，z 朝观察者，y 向下。
// 所有缓冲区均由画笔持有。只读取本帧车辆和调用方的时钟，不推进物理或动画状态。
SA.TurnView = (() => {
  'use strict';
  const { round, floor, ceil, abs, sin, cos, PI, min, max } = Math;
  const clamp = n => min(1, max(0, n));
  const P = SA.PAL;
  const unit = SA.K.CELL;
  const baseY = SA.K.ROWS * unit;

  // 将炮耳、仰角与安装方向一次换算到车身坐标，包围盒和绘制共用同一根炮管。
  // 非等比的工坊实物要用弹道自身的长度换算，不能从模板宽度推测炮口。
  function barrel(part, degrees, back) {
    const { x, y, width, facing, m } = part;
    const angle = degrees * PI / 180;
    const length = SA.barrelLength(m, angle);
    let radius = 6;
    if (m.proj === 'bullet') radius = 3;
    else if (length < 32) radius = 4;
    const ox = x + (facing > 0 ? m.piv[0] : width - m.piv[0]);
    const oy = y + m.piv[1];
    const dx = facing * cos(angle), dy = -sin(angle);
    // 破城炮轮床沿车梁水平滑移，其余炮管沿自身轴线回退。反装先在车身坐标中取反。
    const bed = part.id === 'siege_cannon';
    return { ox: ox - back * (bed ? facing : dx), oy: oy - back * (bed ? 0 : dy), dx, dy, length, radius };
  }

  // 与侧面原稿一致，按剩余耐久区分完整外壁、两档裂纹和残框。
  function damageLevel(cell, definition) {
    if (cell.hp <= 0) return 3;
    const fraction = cell.hp / (cell.max || definition.hp);
    if (fraction <= 0.33) return 2;
    if (fraction <= 0.66) return 1;
    return 0;
  }

  // 每帧按战斗占格挑选零件。脱落件必须消失，打穿后仍连在车架上的主体保留残框。
  // 实物可带独立尺寸和涂装，不能由编号反推占格。车辆转身时支点也可能因断车而改变。
  function collectParts(car, pivotX, motion) {
    const parts = [], base = [];
    let tail = Infinity, nose = -Infinity;
    let roofY = 0, hullY = 0, bottom = 0;
    let boiler = null;
    let thrown = false;
    SA.V.each(car.v, (cell, r, c, layer) => {
      const side = layer === 'side';
      const occ = side ? car.occS : car.occ;
      if (occ && occ[r]?.[c]?.cell !== cell) return;
      if (side && cell.hp <= 0) return;
      const { id } = cell;
      const m = SA.mod(cell);
      const size = SA.fp(cell);
      const x = SA.SPR.PADX + c * unit - pivotX, y = (r - SA.K.ROWS) * unit;
      const width = size.w * unit, height = size.h * unit;
      const facing = SA.V.facingOf(cell);
      const damage = damageLevel(cell, m);
      const part = { id, cell, m, x, y, width, height, side, facing, damage };
      if (m.layer === 'chassis') {
        base.push(part);
        if (id === 'track' && damage === 3) thrown = true;
      } else {
        parts.push(part);
        const suppliesSteam = m.supply && !cell.quench && cell.hp > 0;
        if (suppliesSteam && (!boiler || x < boiler.x)) boiler = part;
      }
      tail = min(tail, x);
      nose = max(nose, x + width);
      hullY = min(hullY, y);
      roofY = min(roofY, y);
      if (damage < 3 && SA.isGun(id) && m.piv) {
        const key = r + ',' + c + (side ? ',s' : ',b');
        const back = SA.SPR.barrelBack(cell, car.anim?.recoilOf?.(key) || 0, motion?.[key]);
        const degrees = car.elev?.[key] ?? m.rest ?? 0;
        part.barrel = barrel(part, degrees, back);
        // 巨炮口沿收在四格高的机匣内，外伸投影会被机匣遮住。让侧面原画也读取同一后坐档。
        if (id === 'cannon_giant') part.mount = { a: round(degrees), k: motion?.[key]?.k ?? SA.Dyn.quant(car.anim?.recoilOf?.(key), 8) };
        const { ox, oy, dx, dy, length, radius } = part.barrel;
        const tipX = ox + dx * (length + radius);
        const tipY = oy + dy * (length + radius);
        tail = min(tail, tipX - radius);
        nose = max(nose, tipX + radius);
        roofY = min(roofY, tipY - radius);
        bottom = max(bottom, tipY + radius);
      }
    });
    return {
      parts, base, boiler, thrown,
      tail, nose, hullY,
      roofY: floor(roofY),
      bottom: ceil(bottom),
    };
  }

  // 像素面使用小画布作材质。每一面各自投影，侧面仅取正式模块精灵，不合成整车贴图。
  const canvasOf = (width, height) => {
    const image = document.createElement('canvas');
    image.width = width;
    image.height = height;
    return image;
  };
  function pen(g) {
    function rect(x, y, w, h, color) {
      g.fillStyle = color;
      g.fillRect(round(x), round(y), round(w), round(h));
    }
    function line(x, y, u, v, color, width = 1) {
      const n = max(1, ceil(max(abs(u - x), abs(v - y))));
      for (let i = 0; i <= n; i++) rect(x + (u - x) * i / n, y + (v - y) * i / n, width, width, color);
    }
    function disc(x, y, r, color, ry = r) {
      for (let i = -floor(ry); i <= ry; i++) {
        const w = round(r * Math.sqrt(max(0, 1 - (i / ry) ** 2)));
        rect(x - w, y + i, 2 * w + 1, 1, color);
      }
    }
    return { rect, line, disc };
  }

  // 同一个小画布轮流烘焙各面，只在有限相位或外观首次出现时读取该面的像素。
  const textures = new Map();
  const tile = canvasOf(1, 1);
  // 大尺寸涂装限制像素总量，小纹理另设条数上限。淘汰时只持有自有像素，不引用已卸载的媒体。
  const maxPixels = 4 * 1024 * 1024;
  let cachedPixels = 0;
  const brush = tile.getContext('2d', { willReadFrequently: true });
  const tools = pen(brush);
  const paints = new WeakMap();
  let paintId = 0;
  function face(key, width, height, paint) {
    const cached = textures.get(key);
    if (cached) return cached;
    if (tile.width < width) tile.width = width;
    if (tile.height < height) tile.height = height;
    brush.clearRect(0, 0, width, height);
    brush.imageSmoothingEnabled = false;
    paint(brush, tools);
    const data = brush.getImageData(0, 0, width, height);
    const tex = { width, height, colors: new Uint32Array(data.data.buffer) };
    while (textures.size >= 512 || cachedPixels + tex.colors.length > maxPixels) {
      const oldest = textures.keys().next().value;
      cachedPixels -= textures.get(oldest).colors.length;
      textures.delete(oldest);
    }
    cachedPixels += tex.colors.length;
    textures.set(key, tex);
    return tex;
  }

  // 官方侧面仍用原模块画笔。相位取整后再入缓存，使同一格无论在哪个时刻首次烘焙都一致。
  function sprite(part, car, t, phase = 0, thrown = false) {
    const { id, cell, width, height, damage, facing } = part;
    const wheel = id === 'track';
    const fire = id.startsWith('boiler');
    const paint = SA.SPR.paintOf(cell);
    if (paint && !paints.has(paint)) paints.set(paint, ++paintId);
    let frame = 0;
    if (wheel) frame = SA.Dyn.frame(phase, 24);
    else if (fire) frame = SA.Dyn.frame(t * 8, 4);
    const fps = paint?.texture?.fps || 12;
    const paintFrame = paint ? SA.Dyn.frame(t * fps, paint.texture.frames || 1) : 0;
    const heat = fire ? round(2 * (car.heat / car.heatMax || 0)) / 2 : 0;
    const reservoir = part.m.water || id.includes('tank') || id.includes('water');
    const water = reservoir ? round(8 * (car.water / car.waterMax || 0)) / 8 : 0;
    const look = cell.look || SA.uniqueRule?.(cell)?.look;
    const armorTrait = id === 'armor_heavy' ? SA.armorTrait?.(cell) : '';
    const key = [id, width, height, cell.mt, cell.lv, look, armorTrait, paints.get(paint), facing, damage,
      part.mount?.a, part.mount?.k, frame, paintFrame, heat, water, !!cell.quench, part.connL, part.connR, thrown, part.ri, part.rn].join('/');
    return face(key, width, height, (g, { rect, line }) => {
      if (!wheel && id !== 'quad' && !part.side && !SA.isRam(id)) {
        rect(0, 0, width, height, P.dark[0]);
        rect(1, 1, width - 2, height - 2, P.iron[1]);
        rect(1, 1, width - 2, 1, P.iron[3]);
      }
      if (damage === 3 && part.m.layer === 'body') {
        rect(3, 3, width - 6, height - 6, P.dark[1]);
        line(5, height - 6, width / 3, height / 2, P.iron[1], 3);
        line(width / 3, height / 2, width - 6, 5, P.iron[1], 2);
        return;
      }
      const template = SA.fp(id);
      const options = {
        mt: cell.mt, up: cell.lv, look, armorTrait, paint,
        facing, heat, water,
        t: paint?.texture.frames > 1 ? (paintFrame + 0.5) / fps : frame / 8,
        phase: frame, top: true, moving: wheel,
      };
      if (part.mount) options.motion = part.mount;
      if (width !== template.w * unit || height !== template.h * unit) {
        options.scale = { widthScale: width / (template.w * unit), heightScale: height / (template.h * unit) };
      }
      if (wheel) {
        Object.assign(options, {
          connL: part.connL, connR: part.connR,
          ri: part.ri, rn: part.rn, thrown, snap: damage === 3,
        });
      }
      if (id === 'quad') options.part = 'shell';
      SA.SPR.drawModule(g, id, 0, 0, options);
      if (SA.isCockpit(id)) {
        SA.SPR.cockpitCrew(g, id, 0, 0, options, null, { pilot: SA.Coal.crew(id), t: 0 });
      }
      if (fire && cell.quench) rect(width / 4, height * 0.4, width / 2, height * 0.4, P.dark[1]);
      if (damage) line(width / 2, 5, width / 3, height / 2, P.black, 2);
      if (damage >= 2) line(width / 3, height / 2, width * 0.7, height - 4, P.black, 2);
      if (wheel) {
        // 履带链上方的托架只占原版钢板区，驱动轮和负重轮仍由游戏相位控制。
        const shade = ['#19181e', '#373231', '#655845', '#998561', '#e7d195'];
        for (let x = 0; x < width; x += 24) {
          rect(x, 4, 24, 14, shade[0]);
          rect(x + 1, 5, 22, 12, shade[2]);
          rect(x + 2, 6, 20, 10, shade[1]);
          line(x + 2, 6, x + 11, 15, shade[3], 2);
          line(x + 11, 15, x + 21, 6, shade[3], 2);
          for (const i of [1, 20]) rect(x + i, 5, 2, 2, shade[4]);
        }
        rect(0, 2, width, 2, shade[3]);
        rect(0, 17, width, 1, shade[0]);
      }
    });
  }

  // 正面独立制图。压板、铆钉与通风百叶围绕真实舱位布置，炮塔正面预留炮耳座。
  function endPlate(id, width, height, phase = 0, walker = false, pivotY = 13) {
    const step = id === 'track' ? SA.Dyn.frame(phase, 6) : 0;
    const key = 'end/' + [id, width, height, step, walker, pivotY].join('/');
    return face(key, width, height, (g, { rect, disc, line }) => {
      const { dark, brass, glass, water } = P;
      const iron = walker ? ['#232d2d', '#384344', '#69706a', '#b1b5a5', '#e7dec0']
        : ['#262124', '#423b37', '#70614e', '#b9a983', '#efe1b0'];
      const w = width, h = height, mid = w / 2;
      if (w <= 12) {
        // 侧挂件只有窄窄的连接面，铆钉与装甲须落在该面的实际宽度内。
        rect(0, 0, w, h, dark[0]);
        rect(1, 1, w - 2, h - 2, iron[2]);
        rect(1, 1, 2, h - 2, iron[3]);
        for (let y = 3; y < h - 2; y += 6) rect(3, y, 2, 2, brass[3]);
        return;
      }
      if (id === 'track') {
        rect(0, 0, w, h, dark[0]);
        for (let y = step - 6; y < h; y += 6) {
          rect(1, y, w - 2, 5, dark[2]);
          rect(2, y, w - 4, 1, iron[3]);
          rect(4, y + 1, w - 8, 2, iron[1]);
          rect(2, y + 2, 2, 2, iron[2]);
          rect(w - 4, y + 2, 2, 2, iron[2]);
        }
        return;
      }
      const band = (x, y, a, b, colors) => {
        rect(x, y, a, b, dark[0]);
        rect(x + 1, y + 1, a - 2, b - 2, colors[1]);
        rect(x + 1, y + 1, a - 3, b - 3, colors[2]);
        rect(x + 1, y + 1, a - 3, 1, colors[3]);
        rect(x + 1, y + 1, 1, b - 3, colors[3]);
      };
      band(0, 0, w, h, iron);
      if (id.startsWith('cockpit') && h >= 32) {
        band(3, 4, w - 6, h - 8, brass);
        for (const x of [6, mid + 1]) {
          const a = mid - 7;
          band(x, 7, a, h - 19, glass);
          rect(x + 2, 9, a - 4, h - 23, glass[0]);
          rect(x + 3, 10, a - 6, 5, glass[1]);
          line(x + 4, 14, x + 8, 10, glass[2]);
        }
        rect(6, h - 10, w - 12, 3, iron[0]);
      } else if (id === 'cannon_m') {
        band(3, 2, w - 6, h - 4, iron);
        for (const x of [7, w - 14]) {
          for (let y = 5; y < h - 4; y += 4) {
            rect(x, y, 7, 3, dark[0]);
            rect(x, y, 7, 1, iron[4]);
          }
        }
        disc(mid, pivotY, 11, dark[0]);
        disc(mid, pivotY, 10, brass[1]);
        disc(mid, pivotY, 9, brass[3]);
        disc(mid, pivotY, 8, iron[1]);
      } else if (id === 'armor_heavy' || id === 'plate') {
        const heavy = id === 'armor_heavy';
        const enamel = walker ? ['#112526', '#1d3938', '#37534c', '#80907b'] : iron;
        band(2, 2, w - 4, h - 4, enamel);
        for (const x of [6, w - 11]) band(x, 0, 5, h, brass);
        if (heavy && h >= 44) {
          // 两车前装甲都覆盖舱体，正视时保留厚装甲，中央散热百叶嵌进带铆钉的拱罩。
          disc(mid, 18, 15, dark[0]);
          disc(mid, 18, 14, brass[1]);
          disc(mid, 18, 13, brass[3]);
          rect(mid - 15, 18, 31, 22, dark[0]);
          rect(mid - 14, 18, 29, 21, brass[2]);
          disc(mid, 18, 12, dark[1]);
          rect(mid - 12, 18, 25, 19, dark[1]);
          for (let y = 9; y < h - 12; y += 4) {
            const extent = y < 17 ? 6 + (y - 9) / 2 : 11;
            rect(mid - extent, y, 2 * extent + 1, 2, iron[2]);
            rect(mid - extent, y, 2 * extent + 1, 1, iron[3]);
          }
          for (const x of [mid - 8, mid + 7]) rect(x, 14, 1, 23, dark[0]);
          for (const x of [3, w - 6]) {
            for (let y = 8; y < h - 4; y += 7) rect(x, y, 2, 2, iron[4]);
          }
          for (const x of [5, w - 14]) band(x, 34, 9, 9, iron);
          rect(13, h - 5, w - 26, 2, dark[0]);
        } else {
          for (const x of [14, w - 25]) {
            band(x, 5, 11, 13, iron);
            for (let y = 8; y < 17; y += 3) rect(x + 2, y, 7, 2, dark[1]);
          }
        }
      } else {
        const colors = id.includes('tank') ? water : iron;
        band(3, 3, w - 6, h - 6, colors);
        for (let i = 7; i < w - 6; i += 6) {
          rect(i, 6, 3, h - 12, dark[1]);
          rect(i, 6, 1, h - 12, colors[3]);
        }
        for (const y of [4, h - 7]) band(2, y, w - 4, 4, brass);
      }
      for (const x of [2, w - 5]) {
        for (const y of [2, h - 5]) {
          rect(x, y, 3, 3, dark[0]);
          rect(x, y, 2, 2, brass[2]);
          rect(x, y, 1, 1, brass[3]);
        }
      }
    });
  }

  // 屋顶接缝随车身转动。履带顶面的链板相位还会向各自的行驶反方向移动。
  function roof(width, thickness, phase) {
    const tread = phase != null;
    const step = tread ? SA.Dyn.frame(phase, 6) : 0;
    const key = 'top/' + [width, thickness, tread, step].join('/');
    return face(key, width, thickness, (g, { rect }) => {
      rect(0, 0, width, thickness, P.dark[0]);
      rect(1, 1, width - 2, thickness - 2, tread ? '#504e48' : '#aa9c7f');
      for (let x = step; x < width; x += tread ? 6 : 24) {
        rect(x, 1, 1, thickness - 2, P.iron[0]);
        rect(x + 1, 1, 1, thickness - 2, tread ? '#97866b' : '#d2c3a0');
      }
      if (!tread && thickness >= 26) {
        for (const z of [3, thickness - 6]) {
          rect(1, z, width - 2, 3, P.brass[0]);
          rect(1, z, width - 2, 1, P.brass[3]);
        }
        for (let x = 5; x < width - 8; x += 24) {
          rect(x, 13, 13, thickness - 26, '#594f43');
          for (let z = 15; z < thickness - 13; z += 5) {
            rect(x + 1, z, 11, 3, '#302d2d');
            rect(x + 1, z, 11, 1, '#dbcca3');
          }
        }
      }
    });
  }

  // 端面画布使用十六进制色串，投影时按深度比较结果直接写入 RGBA 字节。
  // 每套材质从暗边到高光排列，转换一次后供所有活塞、箍环和管口复用。
  const packedColor = hex => (0xff000000 | parseInt(hex.slice(5), 16) << 16 |
    parseInt(hex.slice(3, 5), 16) << 8 | parseInt(hex.slice(1, 3), 16)) >>> 0;
  const steel = P.iron.map(packedColor);
  const brassPixels = P.brass.map(packedColor);
  const darkPixels = P.dark.map(packedColor);
  const glassPixels = P.glass.map(packedColor);
  const bronze = ['#282123', '#514436', '#968165', '#dbc99e', '#f8e6b8'].map(packedColor);
  function attenuate(value, strength) {
    return 0xff000000 | min(255, floor(((value >>> 16) & 255) * strength)) << 16 |
      min(255, floor(((value >>> 8) & 255) * strength)) << 8 | min(255, floor((value & 255) * strength));
  }

  // 行进试装的侧视车沿用掉头时的铆接端板和通风顶盖。近侧保持原画坐标，
  // 从它向左上方逐层铺到远侧。仅烘焙固定板件，活动炮管、人员和悬挂留给当步的车身画笔。
  const shells = new WeakMap();
  function drawShell(ctx, car, pivotX) {
    const rise = 16;
    let shell = shells.get(car.frame);
    if (!shell) {
      shell = canvasOf(SA.K.COLS * unit + 2 * SA.SPR.PADX, baseY + rise);
      const g = shell.getContext('2d');
      const image = g.createImageData(shell.width, shell.height);
      const pixels = new Uint32Array(image.data.buffer);
      SA.V.each(car.v, (cell, r, c, layer) => {
        if (layer === 'side' || cell.hp <= 0 || SA.isRam(cell.id)) return;
        const { id } = cell, spec = SA.mod(cell), shape = SA.fp(cell);
        const w = shape.w * unit, h = shape.h * unit;
        const x = SA.SPR.PADX + c * unit, y = rise + r * unit;
        const base = spec.layer === 'chassis', open = SA.isGun(id);
        // 底盘只画上横梁，避免一块固定侧板在抬腿或悬挂伸长时穿过脚轮。
        const height = base ? 13 : h;
        const depth = base ? 34 : SA.isCockpit(id) ? 24 : 30;
        const lid = roof(w, depth), side = endPlate(id, depth, height, 0, car.chassisId === 'quad');
        for (let z = depth - 1; z >= 0; z--) {
          const dx = round(z / 4), dy = round(z / 2);
          const at = (y - dy) * shell.width + x - dx;
          // 敞口炮座保留背面隔板和两侧窄梁。俯仰或后坐时不会把窗外的颜色漏进机匣。
          for (let u = 0; u < w; u++) {
            const inner = open && u > 3 && u < w - 4 && z < depth - 4;
            pixels[at + u] = inner ? steel[z > depth - 9 || u % 12 < 2 ? 0 : 1] :
              attenuate(lid.colors[z * w + u], open || base ? 0.52 : 0.74);
          }
          for (let v = 1; v < height; v++) {
            pixels[at + v * shell.width] = attenuate(side.colors[v * depth + z], 0.6);
          }
        }
      });
      g.putImageData(image, 0, 0);
      shells.set(car.frame, shell);
    }
    ctx.drawImage(shell, -pivotX, -baseY - rise);
  }

  // 一个共享的透明局部缓冲区逐车复用。尺寸只在出现更宽或更高的装配时扩充，
  // 每次仅上传本车的实绘范围，战斗画布从不回读。脚下阴影也在该局部坐标中合成。
  const projectionCanvas = canvasOf(1, 1);
  const output = projectionCanvas.getContext('2d');
  let picture, pixels, depth;
  // 同一块投影缓冲依次画各辆车，写色函数与色深表一起复用。逐像素传深度时
  // 不再跨入每帧新建的闭包。边界和零件明暗在本车开始时重置，只返回数值快照。
  let W, H, left, right, top, bottom, clipped, partBrightness;
  function put(x, y, d, value) {
    if (!(value >>> 24)) return;
    const index = y * W + x;
    if (x < 0 || x >= W || y < 0 || y >= H) {
      clipped = true;
      return;
    }
    if (d < depth[index]) return;
    left = min(left, x);
    right = max(right, x);
    top = min(top, y);
    bottom = max(bottom, y);
    pixels[index] = partBrightness === 1 ? value : attenuate(value, partBrightness);
    depth[index] = d;
  }
  function project(model, car, yaw, time, fromFacing) {
    const c = cos(yaw), s = sin(yaw);
    const horizon = 0.22 * min(1, s * 2);
    const reach = max(abs(model.tail), abs(model.nose));
    const margin = 84 + ceil((reach + 50) * horizon);
    const center = 96 - floor(min(model.tail * c, model.nose * c));
    const floorY = margin - model.roofY;
    const bufferWidth = 192 + ceil((model.nose - model.tail) * abs(c));
    const bufferHeight = floorY + model.bottom + margin;
    if (!picture || projectionCanvas.width < bufferWidth || projectionCanvas.height < bufferHeight) {
      projectionCanvas.width = max(projectionCanvas.width, ceil(bufferWidth / 64) * 64);
      projectionCanvas.height = max(projectionCanvas.height, ceil(bufferHeight / 64) * 64);
      picture = output.createImageData(projectionCanvas.width, projectionCanvas.height);
      pixels = new Uint32Array(picture.data.buffer);
      depth = new Float32Array(pixels.length);
    }
    W = projectionCanvas.width; H = projectionCanvas.height;
    // 长炮退场后缓冲区可以继续共用，但清空只涉及本车可能覆盖的行。
    pixels.fill(0, 0, bufferHeight * W);
    depth.fill(-Infinity, 0, bufferHeight * W);
    // 偏航后分解出屏幕横坐标和相机深度，越靠近镜头，深度值越大。
    // 以车底为高度零点，纵坐标再加上俯视带来的深度偏移。
    const px = (x, z) => center + x * c - z * s;
    const dz = (x, z) => x * s + z * c;
    const py = (x, y, z) => floorY + y + horizon * dz(x, z);
    const nearSign = c < 0 ? -1 : 1;
    const isQuad = model.base.some(part => part.id === 'quad');
    clipped = false;
    partBrightness = 1;
    left = W; right = 0; top = H; bottom = 0;

    // 将局部空间的竖直面逐列写入深度表，水平轴既可以是纵向，也可以是车宽方向。
    function wall(tex, x, y, z, u, v, height, crop = tex.width, offset = 0) {
      const startX = px(x, z), endX = px(u, v);
      const startDepth = dz(x, z), endDepth = dz(u, v);
      // 远侧轮组遮光，朝右的表面背离左上方的入射光。
      let brightness = 0.89 - c * 0.15;
      if (z === v) brightness = z * nearSign < 0 ? 0.53 : 1 - s * 0.14;
      const first = ceil(min(startX, endX)), limit = ceil(max(startX, endX));
      for (let column = first; column < limit; column++) {
        const f = (column - startX) / (endX - startX);
        const sample = offset + min(crop - 1, max(0, floor(f * crop)));
        const depthAt = startDepth + (endDepth - startDepth) * f;
        const row = round(floorY + y + horizon * depthAt);
        for (let i = 0; i < height; i++) {
          const value = tex.colors[i * tex.width + sample];
          if (!(value >>> 24)) continue;
          const lit = attenuate(value, brightness);
          put(column, row + i, depthAt, lit);
        }
      }
    }

    // 俯视面逆投影回零件局部坐标，不用整车图片变形，也不会在正面变成一条线。
    function topFace(tex, x, y, z) {
      const u = x + tex.width, v = z + tex.height;
      const x0 = floor(min(px(x, v), px(u, v))), x1 = ceil(max(px(x, z), px(u, z)));
      const y0 = floor(min(py(x, y, z), py(x, y, v))), y1 = ceil(max(py(u, y, z), py(u, y, v)));
      for (let row = y0; row <= y1; row++) {
        const d = (row - floorY - y) / horizon;
        for (let column = x0; column <= x1; column++) {
          const local = column - center;
          const i = floor(local * c + d * s - x), j = floor(-local * s + d * c - z);
          if (i >= 0 && i < tex.width && j >= 0 && j < tex.height) {
            put(column, row, d, tex.colors[j * tex.width + i]);
          }
        }
      }
    }

    // 活塞、炮管和箍环由有厚度的金属杆组成。投影轴缩短时端面仍有直径，深度按圆截面计算。
    function rod(a, b, radius, metal = steel) {
      const ax = px(a[0], a[2]), ay = py(a[0], a[1], a[2]), az = dz(a[0], a[2]);
      const dx = px(b[0], b[2]) - ax, dy = py(b[0], b[1], b[2]) - ay, dd = dz(b[0], b[2]) - az;
      const length2 = dx * dx + dy * dy;
      const x1 = ceil(max(ax, ax + dx) + radius), y1 = ceil(max(ay, ay + dy) + radius);
      for (let y = floor(min(ay, ay + dy) - radius); y <= y1; y++) {
        for (let x = floor(min(ax, ax + dx) - radius); x <= x1; x++) {
          const f = length2 ? clamp(((x - ax) * dx + (y - ay) * dy) / length2) : 0;
          const rx = x - ax - f * dx, ry = y - ay - f * dy;
          const q = radius * radius - rx * rx - ry * ry;
          if (q < 0) continue;
          const highlight = (0.45 * rx + ry) / radius;
          let index = 1;
          if (q < 1.4 * radius) index = 0;
          else if (highlight < -0.35) index = metal.length - 1;
          else if (highlight < 0.25) index = 2;
          put(x, y, az + dd * f + Math.sqrt(q), metal[index]);
        }
      }
    }
    function hub(point, radius, material = brassPixels) {
      rod(point, point, radius, material);
    }
    // 炮管绕真实炮耳俯仰。安装方向先在装配坐标内反转，整车偏航只进行一次。
    // 倒装炮的炮口始终朝远侧，因此从正面只能见到炮尾和被车体挡住的管身。
    function gun(part, z) {
      const { ox, oy, dx, dy, length, radius } = part.barrel;
      const point = along => [ox + along * dx, oy + along * dy, z];
      const tube = (a, b, r, material) => rod(point(a * length), point(b * length), r * radius, material);
      tube(0, 0.95, 0.81, steel);
      tube(0.32, 0.46, 1.11, brassPixels);
      tube(0.61, 0.64, 0.88, darkPixels);
      tube(0.68, 0.71, 0.98, brassPixels);
      tube(0.85, 0.91, 1.14, bronze);
      tube(0.91, 1, 1.1, steel);
      if (part.facing < 0) return;
      const end = point(length + radius);
      const tip = round(px(end[0], z)), centerY = round(py(...end));
      const tipDepth = dz(end[0], z) + 3;
      for (let j = -radius; j <= radius; j++) {
        for (let i = -radius; i <= radius; i++) {
          const r = (i * i / (s * s + 0.001) + j * j) / (radius * radius);
          if (r > 1) continue;
          let rim = steel[0];
          if (r < 0.43) rim = darkPixels[0];
          else if (r < 0.72) rim = steel[2];
          put(tip + i, centerY + j, tipDepth, rim);
        }
      }
    }

    // 两条履带沿相反方向运动。以起始朝向为零角，避免从左朝右时误继承半圈里程。
    const angle = yaw - (fromFacing < 0 ? PI : 0);
    const travel = model.thrown ? 0 : angle * 34;
    function contact(x, z, size, lift) {
      const a = round(px(x, z)), b = round(py(x, 0, z));
      for (let dy = -2; dy <= 2; dy++) {
        const half = size - 2 * abs(dy);
        const alpha = max(0, round(140 - lift * 16 - abs(dy) * 28));
        for (let dx = -half; dx <= half; dx++) {
          put(a + dx, b + dy, -Infinity, alpha << 24 | 0x151118);
        }
      }
    }

    // 每个连续段独立收口，中间脱落一节时不能用整条链或前梁跨过空位。
    function tracks(first, last) {
      const start = model.base[first].x, end = model.base[last].x + model.base[last].width;
      const y = model.base[first].y;
      for (const sign of [-1, 1]) {
        const phase = (car.anim?.phase || 0) - sign * travel;
        const z = sign * 34;
        const edge = z + nearSign * 10;
        for (let x = start + 8; x <= end - 8; x += 8) contact(x, z, 6, 0);
        for (let i = first; i <= last; i++) {
          const part = model.base[i];
          part.connL = i > first;
          part.connR = i < last;
          part.ri = i - first;
          part.rn = last - first + 1;
          partBrightness = part.damage === 3 ? 0.46 : 1;
          wall(sprite(part, car, time, phase, model.thrown), part.x, y, edge, part.x + part.width, edge, part.height);
          topFace(roof(part.width, 20, phase), part.x, y + 15, z - 10);
        }
        wall(endPlate('track', 20, 31, -phase), end, y + 16, z - 10, end, z + 10, 31);
      }
      // 前梁和悬挂藏在履带内侧，正面能看到左右两条链中间的传动轴。
      const axle = end - min(46, end - start);
      topFace(roof(end - axle, 48), axle, y + 6, -24);
      wall(endPlate('cross', 48, 19), end - 2, y + 6, -24, end - 2, 24, 19);
      rod([axle, y + 29, -34], [axle, y + 29, 34], 4);
      for (const z of [-20, 20]) hub([axle, y + 29, z], 6);
      partBrightness = 1;
    }

    let maxFootLift = 0;
    function walker(part) {
      const mid = part.x + part.width / 2;
      const stride = PI * 46 / 12, distance = angle * 46;
      // 半圈走完三个对角步态周期。前后脚以各自到全车支点的半径踏步，
      // 支撑半周抵消车身偏航。正视停靠前收脚，损毁的底盘不再抬脚。
      const poses = SA.Dyn.quadStep(part.damage === 3 ? 0 : distance, min(1, s * 5, abs(c) * 5), stride);
      const feet = [poses.nearRear, poses.nearFront, poses.farRear, poses.farFront];
      const shell = sprite(part, car, time);
      const front = part.x + part.width;
      wall(shell, part.x, part.y, nearSign * 27, front, nearSign * 27, part.height);
      topFace(roof(part.width, 54), part.x, part.y + 1, -27);
      wall(endPlate('shell', 54, 18, 0, true), front - 1, part.y + 1, -27, front - 1, 27, 18);
      for (const [i, foot] of feet.entries()) {
        const dir = i % 2 ? 1 : -1;
        const side = i < 2 ? 1 : -1;
        const root = [mid + dir * 26, part.y + 10, side * 28];
        const turn = foot.x / 46;
        // 原侧稿的足心在髋外约六像素。偏航后才把腿展开，避免起步瞬间脚掌分裂。
        const spread = min(1, s * 2.8);
        const anchor = mid + dir * (part.width / 2 - 16 + 14 * spread);
        const end = [anchor * cos(turn) - side * 39 * sin(turn), -5 - foot.lift,
          side * 39 * cos(turn) + anchor * sin(turn)];
        contact(end[0], end[2], 10, foot.lift);
        // 一条腿的接头共用髋到足底的向量。偏移只作用在两根平行导轨的深度轴。
        const dx = end[0] - root[0], dy = end[1] - root[1], dz = end[2] - root[2];
        const point = (f, offset = 0) => [root[0] + f * dx, root[1] + f * dy, root[2] + f * dz + offset];
        maxFootLift = max(maxFootLift, foot.lift);
        for (const offset of [-3, 3]) rod(point(0.42, offset), point(1, offset), 2.5);
        rod(point(0.74), point(0.84), 4, bronze);
        rod(root, point(0.57), 6, bronze);
        for (const f of [0.12, 0.43, 0.56]) hub(point(f), 7, f === 0.56 ? steel : brassPixels);
        hub(root, 8, steel);
        hub(point(0, side * 6), 4);
        rod([end[0] - 6, end[1] + 1, end[2]], [end[0] + 6, end[1] + 1, end[2]], 4, darkPixels);
        rod([end[0], end[1] + 2, end[2] - 5], [end[0], end[1] + 2, end[2] + 5], 3);
      }
    }

    // 支点、悬挂和受损状态都来自当前装配。临时的连接信息只写入本次投影的零件副本。
    for (let i = 0; i < model.base.length; i++) {
      const part = model.base[i];
      if (part.id === 'track') {
        const first = i;
        while (model.base[i + 1]?.id === 'track' &&
          model.base[i + 1].x === model.base[i].x + model.base[i].width) {
          i++;
        }
        tracks(first, i);
      } else if (part.id === 'quad') {
        partBrightness = part.damage === 3 ? 0.45 : 1;
        walker(part);
      } else {
        model.parts.push(part);
      }
    }
    for (const part of model.parts) {
      const { x, y, width, height, id, m, facing, damage } = part;
      const armed = !!part.barrel;
      const length = armed ? min(width, round(m.piv[0] + min(16, width / 3))) : width;
      const offset = facing < 0 ? width - length : 0;
      const start = x + offset, end = start + length;
      let radius = 27;
      if (SA.isCockpit(id)) radius = 25;
      else if (id === 'plate') radius = 28;
      // 侧挂固定在出发一面的外壁，越过正视后由逐像素深度自然遮挡，不能在中点换边。
      const z = part.side ? 34 * fromFacing : radius * nearSign;
      const edge = part.side ? min(z, 26 * fromFacing) : -radius;
      const thickness = part.side ? 8 : radius * 2;
      partBrightness = 1;
      if (damage === 3) partBrightness = 0.45;
      else if (damage === 2) partBrightness = 0.78;
      wall(sprite(part, car, time), start, y, z, end, z, height, length, offset);
      let plate = id;
      if (damage === 3) plate = 'wreck';
      else if (armed) plate = facing < 0 ? 'back' : 'cannon_m';
      const front = endPlate(plate, thickness, height, 0, isQuad, armed ? round(m.piv[1]) : 0);
      wall(front, end, y, edge, end, edge + thickness, height);
      topFace(roof(length, thickness), start, y, edge);
      if (armed) gun(part, part.side ? z : 0);
      if (id === 'armor_heavy' && damage < 3) {
        // 防护罩外的一对玻璃检查灯有独立灯座，正面能看到两盏，斜向时由装甲遮住远灯。
        for (const side of [-1, 1]) {
          const zLamp = side * 22;
          hub([x + width, y + 25, zLamp], 6, bronze);
          hub([x + width + 3, y + 25, zLamp], 4.5, brassPixels);
          hub([x + width + 5, y + 25, zLamp], 3.5, glassPixels);
        }
      }
    }

    partBrightness = 1;
    // 只有仍在供汽的实车锅炉才接总管，管帽随车顶高度升降，蒸汽只读传入时钟。
    const pipe = model.boiler;
    function chimney(sign) {
      const x = pipe.x + min(10, pipe.width / 2), y = model.hullY - 16;
      const z = sign * 22;
      const chimneyX = round(px(x, z)), chimneyY = round(py(x, y, z));
      const chimneyZ = dz(x, z);
      // 竖直管帽的口沿、内壁与束环。端口不当作球头，管身按圆截面的深度逐列遮挡。
      for (let i = 0; i <= pipe.y + 14 - y; i++) {
        const ring = i < 5 || (i + 6) % 24 < 4;
        const r = ring ? 6 : 4;
        const metal = ring ? bronze : steel;
        for (let dx = -r; dx <= r; dx++) {
          const offset = Math.sqrt(r * r - dx * dx);
          let tone = 1;
          if (abs(dx) === r) tone = 0;
          else if (dx < -1) tone = 3;
          else if (dx <= 1) tone = 2;
          let value = metal[tone];
          if (i === 0) value = darkPixels[0];
          else if (i === 1 || i === 5) value = brassPixels[2];
          put(chimneyX + dx, chimneyY + i + round(offset * horizon), chimneyZ + offset, value);
        }
      }
      // 蒸汽颜色带透明度，由调用画布和场景合成，无需读取真实背景。
      for (let i = 0; i < 6; i++) {
        const age = (time * 0.8 + i / 6 + sign * 0.07 + 1) % 1;
        const ax = round(chimneyX - 15 * age + 3 * sin(11 * age + sign));
        const ay = round(chimneyY - 2 - 29 * age);
        const r = round(2 + age * 6);
        for (let b = -r; b <= r; b++) {
          for (let a = -r; a <= r; a++) {
            if (a * a + b * b > r * r) continue;
            if (((a * 3 + b * 7 + i) & 7) < age * 8) continue;
            put(ax + a, ay + b, chimneyZ, 0x80d6d2d0);
          }
        }
      }
    }

    if (pipe) {
      chimney(-1);
      chimney(1);
    }

    const w = right - left + 1, h = bottom - top + 1;
    output.putImageData(picture, 0, 0, left, top, w, h);
    // x、y 相对车底支点，left、top 是同一块像素在共享缓冲区中的起点。
    return {
      x: left - center, y: top - floorY, w, h,
      left, top, inside: !clipped,
      nose: model.nose * c, lift: maxFootLift, travel,
    };
  }

  // 两端直接画当帧的正式车身，其中包含真实悬挂、人员、后坐和损伤。贴近侧面时
  // 在独立透明层按互补权重混合两种画法，防止相同位置被背景透穿或整车闪暗。
  const blend = canvasOf(1, 1);
  const mix = blend.getContext('2d');
  function drawSide(ctx, canvas, pivotX, facing) {
    ctx.save();
    ctx.scale(facing, 1);
    ctx.drawImage(canvas, -pivotX - (canvas.originX || 0), -baseY - (canvas.originY || 0));
    ctx.restore();
  }

  // 混合范围取原车和投影的并集。工坊长炮可以超出普通装配画布左右的留白。
  function blendSide(ctx, canvas, pivotX, facing, frame, amount) {
    const { x, y, w, h, left, top } = frame;
    const anchorX = pivotX + (canvas.originX || 0);
    const anchorY = baseY + (canvas.originY || 0);
    const origin = facing > 0 ? anchorX : canvas.width - anchorX;
    const ox = ceil(max(origin, -x));
    const oy = max(anchorY, -y);
    const width = ceil(ox + max(canvas.width - origin, x + w));
    const height = oy + max(canvas.height - anchorY, y + h);
    if (blend.width < width) blend.width = ceil(width / 64) * 64;
    if (blend.height < height) blend.height = ceil(height / 64) * 64;
    const weight = amount * amount * (3 - 2 * amount);
    mix.clearRect(0, 0, width, height);
    mix.save();
    mix.translate(ox, oy);
    mix.globalAlpha = 1 - weight;
    drawSide(mix, canvas, pivotX, facing);
    mix.globalCompositeOperation = 'lighter';
    mix.globalAlpha = weight;
    mix.drawImage(projectionCanvas, left, top, w, h, x, y, w, h);
    mix.restore();
    ctx.drawImage(blend, 0, 0, width, height, -ox, -oy, width, height);
  }

  /**
   * 绘制正在转身的车辆。调用方已将坐标原点移至世界支点并旋转坡面倾角，不能预先镜像。
   * pivotX 为支点在朝右装配图上的横坐标，canvas 是同帧的正式朝右车身，time 的单位是秒。
   * progress 从 0 连续走到 1，fromFacing 为出发时的 ±1。中途切换的规则朝向不参与投影。
   * 返回局部范围及实验室用于检查运动与裁切的采样值。没有可见零件时不作画。
   */
  function draw(ctx, car, { pivotX, time, progress, fromFacing, canvas, motion }) {
    const shape = collectParts(car, pivotX, motion);
    if (!Number.isFinite(shape.tail)) return;
    const yaw = (fromFacing < 0 ? 1 - clamp(progress) : clamp(progress)) * PI;
    const facing = yaw < PI / 2 ? 1 : -1;
    const amount = clamp(sin(yaw) / 0.09);
    if (canvas && amount < 0.001) {
      drawSide(ctx, canvas, pivotX, facing);
      return {
        x: facing > 0 ? shape.tail : -shape.nose,
        y: shape.roofY,
        w: shape.nose - shape.tail,
        h: shape.bottom - shape.roofY,
        nose: shape.nose * facing,
        lift: 0, travel: 0, inside: true,
      };
    }
    const frame = project(shape, car, yaw, time, fromFacing);
    SA.SPR.useCtx(ctx);
    const { x, y, w, h, left, top } = frame;
    if (canvas && amount < 1) {
      blendSide(ctx, canvas, pivotX, facing, frame, amount);
    } else {
      ctx.drawImage(projectionCanvas, left, top, w, h, x, y, w, h);
    }
    return frame;
  }
  return { draw, drawShell };
})();
