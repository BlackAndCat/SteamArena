// 独立远景比稿。只读原景带、相机和已发生的机关动作，时间倒退时可从当前帧直接重画。
SA.SceneryStudy = (() => {
  'use strict';
  const { round, min, max, cos, sin, floor, ceil, PI } = Math;
  const clamp = v => min(1, max(0, v));
  const smooth = v => v * v * (3 - 2 * v);
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const blend = (a, b, t) => a.map((v, i) => round(v + (b[i] - v) * t));
  const ink = color => 'rgb(' + color.join(',') + ')';
  function sheet(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c.getContext('2d');
  }

  // 背光随场地变化，室内沿用钟楼玻璃与铁壁的冷暖关系。近岸、后岸、动作分色，避免把整场染成同一片灰。
  const places = [
    ['dover tower cutwater mooring ford canal floe snow lane-snow lane-ice', '#d1d7c9', '#253a4b'],
    ['clock balance artery engine express alley forge', '#e9bf85', '#312739'],
    ['qual', '#c6b2a4', '#1b2031'],
    ['crystal parade suburb', '#e5d8b3', '#344453'],
    ['channel karst', '#75adac', '#112639'],
    ['pithead retort foundry hoist pumphouse yard wall lane-stone', '#d1946b', '#2e2330'],
    ['rural wild logging marsh lane-grass lane-mud', '#ddd0a1', '#293940'],
  ];
  const variants = {
    a: { far: 0.78, near: 0.54, range: 0.13, motion: 0.72, swing: 0.08, kick: 6, flash: 0.09 },
    b: { far: 0.62, near: 0.31, range: 0.19, motion: 0.95, swing: 0.16, kick: 11, flash: 0.13 },
    c: { far: 0.71, near: 0.39, range: 0.32, motion: 1, swing: 0.25, kick: 16, flash: 0.17 },
  };
  function colors(key, take) {
    const rules = variants[take];
    const [, light, shade] = places.find(([ids]) => ids.split(' ').includes(key)) || ['', '#dfbe9f', '#333140'];
    const air = rgb(light), dark = rgb(shade);
    const high = take === 'c' ? blend(air, [250, 202, 138], 0.28) : air;
    const low = take === 'c' ? blend(dark, [22, 39, 61], 0.64) : dark;
    const shadeAt = t => ink(blend(low, high, t));
    return { ...rules, take, low, high, rim: shadeAt(0.86),
      // 由远到近分成四个墨色。看台在灯下仍比近岸低一档，空艇与旗尖不会淹没在落日里。
      horizon: shadeAt(rules.far * 0.86), bank: shadeAt((rules.far + rules.near) * 0.38),
      wing: shadeAt(rules.near * 0.68), stand: shadeAt(rules.near * 0.39),
      action: shadeAt(take === 'a' ? 0.34 : 0.12),
      base: shadeAt(take === 'a' ? 0.37 : 0.18), face: shadeAt(take === 'a' ? 0.47 : 0.27),
      dark: shadeAt(0), haze: shadeAt(0.95) };
  }

  // 只在烘景时缩读材质。先取大片明暗分区，再用原始透明边界裁回齿尖、窗洞、桥索与崖壁。
  // 因而四面旋转时仍用原来的整条景带，不逐帧读屏，不把细碎窗格和砖纹带回近景。
  function relief(source, shore) {
    const w = ceil(source.width / 6), h = ceil(source.height / 6);
    const sample = document.createElement('canvas');
    sample.width = w; sample.height = h;
    const g = sample.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(source, 0, 0, w, h);
    const { data } = g.getImageData(0, 0, w, h);
    const luma = new Uint8Array(w * h);
    let sum = 0, n = 0;
    for (let j = 0; j < luma.length; j++) {
      const i = j * 4;
      luma[j] = (data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10;
      if (data[i + 3] > 160) { sum += luma[j]; n++; }
    }
    const mean = n ? sum / n : 128;
    return (p, near) => {
      const layer = sheet(source.width, source.height);
      const tone = near ? p.near : p.far;
      const delta = p.range * (near ? 1 : 0.58);
      const pixels = g.createImageData(w, h);
      for (let j = 0; j < luma.length; j++) {
        const fraction = (floor(j / w) / h);
        const x = j % w;
        const diff = luma[j] - mean;
        const group = diff < -38 ? -0.82 : diff < -12 ? -0.32 : diff > 43 ? 0.91 : diff > 14 ? 0.38 : 0;
        // 丙的窗光沿斜线落下，两端以相同相位闭合。甲保留雾带，乙压成较深的两道轮廓。
        const light = p.take === 'c' ? Math.pow(max(0, cos((x / w + fraction * 0.15 - 0.56) * 2 * PI)), 6) * 0.11 : 0;
        const height = p.take === 'a' ? fraction * 0.12 : 0.05 - fraction * 0.14;
        let k = clamp(tone + light + height + delta * group);
        // 白垩岬角与水面在同一条近带上。用原图的石灰亮面与海水冷色分界，保留迎光崖和潮线。
        if (shore) {
          const chalk = data[j * 4] - data[j * 4 + 2] > -10 && luma[j] > 163;
          k = chalk ? (p.take === 'b' ? 0.68 : 0.81) + (luma[j] > 201 ? 0.09 : -0.02) + light
            : 0.12 + tone * 0.44 + (luma[j] > 149 ? 0.14 : 0) + light * 0.6;
        }
        const i = j * 4;
        for (let ch = 0; ch < 3; ch++) pixels.data[i + ch] = p.low[ch] + k * (p.high[ch] - p.low[ch]);
        pixels.data[i + 3] = 255;
      }
      g.putImageData(pixels, 0, 0);
      layer.drawImage(source, 0, 0);
      layer.imageSmoothingEnabled = false;
      layer.globalCompositeOperation = 'source-atop';
      layer.drawImage(sample, 0, 0, layer.canvas.width, layer.canvas.height);
      if (near && p.take !== 'a') {
        // 向天的一侧只露极窄反光，不把建筑里面的接缝逐条描黑。
        const edge = sheet(source.width, source.height);
        edge.drawImage(source, 0, 0);
        edge.globalCompositeOperation = 'destination-out';
        edge.drawImage(source, 0, p.take === 'b' ? 1 : 3);
        edge.globalCompositeOperation = 'source-in';
        edge.fillStyle = p.rim; edge.fillRect(0, 0, source.width, source.height);
        layer.globalAlpha = p.take === 'c' ? 0.68 : 0.34;
        layer.drawImage(edge.canvas, 0, 0);
      }
      return layer.canvas;
    };
  }

  // 拖回旧帧会重启规则副本，仅保留当前场地的静态景带。绝不把上局机关、车体或炮位带入下一局。
  let baked;
  function create(ter, scene) {
    const key = ter?.points ? ter.id : scene;
    const picks = Object.fromEntries(Object.keys(variants).map(id => [id, colors(key, id)]));
    const active = () => picks[api.take];
    let cache, far, mid, sky, live, stamp, painted;
    function prepare(back, near, zenith) {
      const tag = key + '/' + !!ter.def.gauntlet;
      if (baked?.tag !== tag) {
        baked = { tag, cache: {}, far: relief(back), mid: relief(near, key === 'dover'), sky: zenith };
      }
      ({ cache, far, mid, sky } = baked);
      live = sheet(near.width, near.height);
      painted = sheet(near.width, near.height);
    }
    function bands() {
      const p = active();
      if (cache[p.take]) return cache[p.take];
      const top = sheet(sky.width, sky.height);
      top.drawImage(sky, 0, 0);
      top.globalAlpha = p.take === 'a' ? 0.32 : 0.16;
      top.fillStyle = p.haze; top.fillRect(0, 0, sky.width, sky.height);
      return cache[p.take] = { sky: top.canvas, back: far(p, false), near: mid(p, true) };
    }
    function tint(g, color, amount = 1) {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-atop';
      g.globalAlpha = amount;
      g.fillStyle = color; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      g.restore();
    }

    // 动作与原作同相。只提取运动物的透明边界，局部雾汽保留自己的透明度，不影响世界层的机关。
    function motion(g, t, left, right, draw) {
      const p = active(), x = max(0, floor(left)), end = min(live.canvas.width, ceil(right));
      if (end <= x) return;
      const h = live.canvas.height;
      // 同一固定步共享一张动作蒙版。转面时按完整一圈绘制一次，避免接缝另一侧丢掉运动物。
      if (stamp !== t) {
        stamp = t;
        live.clearRect(0, 0, live.canvas.width, h);
        live.save();
        draw(live, t, 0, live.canvas.width);
        live.restore();
      }
      painted.globalCompositeOperation = 'copy';
      painted.drawImage(live.canvas, x, 0, end - x, h, x, 0, end - x, h);
      painted.globalCompositeOperation = 'source-in';
      painted.fillStyle = p.action;
      painted.fillRect(x, 0, end - x, h);
      g.save();
      g.globalAlpha = p.motion;
      g.drawImage(painted.canvas, x, 0, end - x, h, x, 0, end - x, h);
      g.restore();
    }

    // 短场由很多弧形投影、旗、看台与行人组成。按原来的景深切层，保留当天光色和行人动作。
    let screen, pass, layer;
    function begin(g) {
      screen = g; layer = 'sky';
      if (!pass || pass.canvas.width !== g.canvas.width || pass.canvas.height !== g.canvas.height)
        pass = sheet(g.canvas.width, g.canvas.height);
      pass.setTransform(g.getTransform());
      pass.imageSmoothingEnabled = g.imageSmoothingEnabled;
      return pass;
    }
    function finish() {
      const p = active();
      if (layer !== 'sky') {
        // 看台的行列、炉膛的暖光和低反差的门洞仍然可读。猫狗与观众另取一层活动剪影。
        const amount = layer === 'stand' ? 0.57 : layer === 'action' ? 0.77 : layer === 'wing' ? 0.71 : 0.88;
        tint(pass, p[layer], amount - (p.take === 'c' ? 0.11 : 0));
      }
      screen.save();
      screen.setTransform(1, 0, 0, 1, 0, 0);
      screen.drawImage(pass.canvas, 0, 0);
      screen.restore();
      pass.save(); pass.setTransform(1, 0, 0, 1, 0, 0);
      pass.clearRect(0, 0, pass.canvas.width, pass.canvas.height); pass.restore();
    }
    function cut(depth) {
      if (layer === 'action') return;
      const next = key === 'qual'
        ? (depth < 0.025 ? 'horizon' : depth < 0.034 ? 'bank' : depth < 0.22 ? 'wing' : 'stand')
        : (depth < 0.07 ? 'horizon' : depth < 0.14 ? 'bank' : depth < 0.22 ? 'wing' : 'stand');
      if (next !== layer) { finish(); layer = next; }
    }
    function actors() {
      finish(); layer = 'action';
    }

    // 突围车道在车辆后、地形下面单独铺设。按同一幅原纹理烘一次背光，靠近履带的前沿最亮。
    const roads = {};
    function road(source) {
      const p = active();
      if (roads[p.take]) return roads[p.take];
      const g = sheet(source.width, source.height);
      g.drawImage(source, 0, 0);
      const light = g.createLinearGradient(0, 0, 0, source.height);
      light.addColorStop(0, p.haze);
      light.addColorStop(1, '#fff4d9');
      tint(g, light, p.take === 'a' ? 0.1 : p.take === 'b' ? 0.13 : 0.17);
      return roads[p.take] = g.canvas;
    }

    // 地形已按破口与水线裁好。仅在原面有像素处提亮交战面，留出原有明暗、材质和开口。
    function foreground(g, cam, groundAt) {
      const p = active();
      g.save();
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = p.haze;
      g.globalAlpha = p.take === 'c' ? 0.12 : 0.08;
      g.beginPath();
      for (let x = floor(cam.x) - 32; x < cam.x + cam.w + 32; x += 4) {
        const y = round(groundAt(x + 2));
        // 潮水和断桥水体不属于可达路面，不能沿河床拓出一道亮色斜坡。
        if (ter.works?.water?.depth(x + 2, y) > 0) continue;
        if (ter.points) g.rect(x, y, 4, 12);
        else g.rect(x, y - 96, 4, 100);
      }
      g.fill();
      g.restore();
    }

    // 炮台和坡岸在同一世界坐标。座架与真弹共享一组发射时标，炮口复进期间余烟留在离膛点。
    // 预警时抬管，火帽点燃时正好到达规则给出的炮口；不靠距离、镜头时间或随机数猜测是否开火。
    function pose(p, event, time) {
      const age = event ? time - event.fireAt : Infinity;
      const aim = !event ? 0 : age < 0 ? smooth(clamp((time - event.at) / (event.fireAt - event.at)))
        : 1 - smooth(clamp((age - 0.32) / 0.58));
      const kick = age < 0 ? 0 : min(1, age / 0.045) * (1 - smooth(clamp((age - 0.05) / 0.29)));
      const angle = Math.atan2(-16, 72) + (1 - aim) * p.swing;
      const length = Math.hypot(72, 16) - p.kick * kick;
      return { x: -72 + cos(angle) * length, y: 16 + sin(angle) * length, angle, aim };
    }
    const cliffs = new WeakMap();
    function foundation(gun, reefs, p) {
      let layers = cliffs.get(gun);
      if (!layers) cliffs.set(gun, layers = {});
      if (layers[p.take]) return layers[p.take];
      const g = sheet(432, 310);
      g.translate(266, 46);
      const { box, rod } = SA.TerrainMachinery.pen(g);
      if (ter.id === 'dover') {
        // 沿原来的三组岬角折线裁面，炮房与崖顶一同后退成两块剪影。海侧不另补一整堵墙。
        const bay = ter.works.water.pools[0], offshore = gun.x >= bay.x0 && gun.x <= bay.x1;
        const low = offshore ? reefs[0][1] : 264;
        for (let i = 1; i < reefs.length; i++) {
          const [u, v] = reefs[i - 1], [X, Y] = reefs[i];
          for (let x = u; x < X; x++) {
            const y = round(v + (Y - v) * (x - u) / (X - u));
            box(x, y, 1, low - y, X - u < 25 ? p.base : p.face);
            box(x, y, 1, min(3, low - y), p.rim);
          }
        }
        box(-133, 18, 140, 16, p.base);
        for (let y = 0; y < 24; y++) box(-115 - y, 1 + y, 66 + 2 * y, 1, p.base);
      } else {
        box(-166, 24, 206, 236, p.base);
        box(-159, 25, 151, 235, p.face);
        for (let x = -166; x < 37; x += 28) box(x, 9, 17, 17, p.base);
        box(-172, 28, 214, 7, p.dark);
        for (const x of [-139, -86, -33]) {
          box(x, 64, 11, 43, p.base); rod(x + 5, 59, x + 5, 75, 8, p.base);
        }
      }
      box(-120, 18, 95, 9, p.dark);
      box(-111, -4, 58, 24, p.base);
      box(-114, -6, 64, 4, p.dark);
      box(-109, -7, 55, 1, p.rim);
      box(-123, -22, 2, 42, p.base);
      box(-139, -22, 18, 6, p.base);
      return layers[p.take] = g.canvas;
    }
    function battery(a, gun, time, reefs) {
      const { g, box, oval } = a, p = active();
      // 同一座炮台可连续锁定不同落点，较早的在途弹不能吃掉本轮抬管。
      const e = ter.works.falling.findLast(f => f.source === 'battery' && f.sourceX === gun.x && f.sourceY === gun.y);
      const arm = pose(p, e, time);
      g.save();
      g.globalCompositeOperation = 'destination-over';
      g.translate(gun.x, gun.y); g.scale(gun.dir, 1);
      // 从前往后画，实心堤岸、活动甲板、碎砖与前景水线自然遮住炮房下半部。
      oval(-72, 16, 5, 5, p.face); oval(-72, 16, 11, 11, p.dark);
      g.save();
      g.translate(arm.x, arm.y); g.rotate(arm.angle);
      box(-9, -8, 9, 16, p.dark);
      box(-65, -6, 58, 2, p.face);
      box(-86, -7, 85, 14, p.dark);
      box(-85, -11, 45, 20, p.dark);
      for (const x of [-38, -18]) box(x, -9, 5, 18, p.dark);
      g.restore();
      g.drawImage(foundation(gun, reefs, p), -266, -46);
      g.restore();
    }
    function muzzle(a, e, time) {
      const { g, oval, box } = a, p = active(), age = time - e.fireAt;
      const dir = Math.sign(e.targetX - e.sourceX);
      g.save();
      g.translate(e.sourceX, e.sourceY); g.scale(dir, 1);
      if (age < 0) {
        const arm = pose(p, e, time);
        const r = 2 + round(5 * arm.aim);
        oval(arm.x, arm.y, r * 2, r * 2, '#fa8d3848');
        oval(arm.x, arm.y, r, r, '#fcb249');
        box(arm.x - 1, arm.y - 2, 3, 4, '#fff4ba');
      } else {
        // 永远从本发固定发源点扩开，光锋与真实初始切线同向。余烟不能盖住飞行中的弹心。
        g.rotate(Math.atan2(e.targetY - e.sourceY - e.arc, Math.abs(e.targetX - e.sourceX)));
        g.globalAlpha = (1 - age / 0.48) * 0.65;
        for (let i = 0; i < 5; i++) {
          const r = 5 + i + age * 24;
          oval(10 + i * 4 + age * 47, sin(5 * i) * r - age * 43, r * 1.2, r, p.haze);
        }
        if (age < p.flash) {
          const u = age / p.flash, force = (1 - u) * p.kick;
          g.globalAlpha = 1 - u * u;
          oval(6, 0, force * 2.8, force * 1.8, '#ffc57266');
          for (let j = -2; j <= 2; j++) {
            const d = Math.abs(j);
            box(-3, j * 5 - 3, 10 + force * (5 - d * 1.4), 7, '#f89735');
            box(0, j * 4 - 2, 8 + force * (4 - d * 1.2), 4, '#ffd35f');
          }
          box(-3, -4, 7 + force * 2.9, 9, '#fff5cf');
          if (p.take === 'c') for (const dir of [-1, 1]) box(8, dir * (10 + u * 18), 4, 10, '#ffebac');
        }
      }
      g.restore();
    }
    return { get active() { return !!active(); }, prepare, bands, motion, begin, cut, actors, finish, road, foreground, battery, muzzle };
  }
  const api = { take: SA.sceneryPreview || 'base', create };
  return api;
})();
