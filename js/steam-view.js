// 原版突围的传压管、热汽和破裂飞溅。镜头、车位、受击点和计时全部只读，
// 只保留当局尚未散尽的短效事件。不开新的动画循环，不取规则随机数。
window.SA = window.SA || {};
SA.SteamView = (() => {
  const P = SA.PAL;
  const clamp = value => Math.min(1, Math.max(0, value));
  const cycle = value => value - Math.floor(value);
  const round = Math.round;
  const lifetimes = { jet: 0.13, shell: 0.24, thrust: 0.42, flash: 0.53 };

  // 满档、中档、低档只改变粒子密度，关闭增强效果时仍交代动作从哪里来、到哪里去。
  function detailLevel({ full, tier = 0 }) {
    return full ? Math.max(0, 2 - tier) : 0;
  }

  // 三段阶梯像素组成一片薄汽，顶部留一小块冷光。中心透出装甲，边缘有凝结的水珠。
  function vapour(g, x, y, radius, alpha, hot) {
    const width = Math.max(2, round(radius));
    const half = Math.max(1, round(width * 0.45));
    const u = round(x);
    const v = round(y);
    g.globalAlpha = alpha;
    g.fillStyle = hot ? P.fire[2] : P.glass[2];
    g.fillRect(u - width, v - half, width * 2, half * 2);
    g.fillRect(u - half, v - half * 2, half * 2, half);
    g.fillRect(u - half, v + half, half * 2, half);
    g.globalAlpha = alpha * 1.7;
    g.fillStyle = hot ? P.fire[3] : P.glass[3];
    g.fillRect(u - half, v - half * 2, half, 2);
    g.fillRect(u - width, v - half, width - half, 2);
  }

  // 仍沿用实战雾心、浓度、范围和遮挡。雾从底部滚起，过半后消散，不再用密集白团填满车身。
  function mists(g, b, detail, options) {
    for (const mist of b.mists) {
      const fade = clamp(mist.life / 1.4) * clamp(mist.density);
      const { x, y, rx, ry, seed } = mist;
      if (fade < 0.01 || x + rx < b.cam.x || x - rx > b.cam.x + b.cam.w) continue;
      const clipped = b.ter?.points && options.clipSpray;
      if (clipped) options.clipSpray(x, y, rx + ry + 50);
      const hot = mist.kind === 'flame';
      const floor = Math.min(options.groundAt(x) - 8, y + ry * 0.45);
      const count = 5 + detail * 4;
      for (let i = 0; i < count; i++) {
        const age = cycle(i / count + seed * 0.07 + b.t * 0.46);
        const drift = Math.sin(seed + i * 2.4) * rx * 0.8 + Math.sin(b.t * 2 + i) * 8;
        const px = x + drift;
        const py = floor - age * ry * 1.24;
        const alpha = Math.sin(age * Math.PI) * fade;
        vapour(g, px, py, 9 + i % 4 * 3 + 8 * age, alpha * 0.16, hot && age < 0.5);
        if (detail && hot && i % 2) {
          g.globalAlpha = alpha * 0.85;
          g.fillStyle = P.fire[3];
          g.fillRect(round(px), round(py - 6), 2, 3);
        }
      }
      if (clipped) g.restore();
    }
  }

  // 两端都是规则层确认过的共边实物中心。铆箍对着接缝，管芯的亮段沿供汽方向移动。
  function pipe(g, start, end, hot, phase, detail, opacity) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = round(Math.hypot(dx, dy));
    const metal = hot ? P.fire : P.water;
    g.save();
    g.translate(round(start.x), round(start.y));
    g.rotate(Math.atan2(dy, dx));
    g.globalAlpha = opacity;
    g.fillStyle = P.dark[0];
    g.fillRect(1, -4, length - 2, 9);
    g.fillStyle = P.brass[1];
    g.fillRect(2, -2, length - 4, 5);
    g.fillStyle = P.brass[3];
    g.fillRect(3, -2, length - 6, 1);
    g.fillStyle = hot ? P.fire[2] : P.water[1];
    g.fillRect(2, -1, length - 4, 3);
    g.fillStyle = hot ? P.fire[3] : P.water[2];
    g.fillRect(2, 0, length - 4, 1);
    for (let i = 0; i < 2; i++) {
      const x = i ? length - 4 : 4;
      g.fillStyle = P.brass[0];
      g.fillRect(x - 2, -4, 5, 9);
      g.fillStyle = P.brass[2];
      g.fillRect(x - 1, -3, 3, 7);
      g.fillStyle = P.brass[3];
      g.fillRect(x - 1, -3, 2, 2);
    }
    const head = 7 + round((length - 14) * phase);
    g.fillStyle = metal[3];
    g.fillRect(head - 4, -1, 8, 3);
    if (detail) {
      g.fillStyle = P.glass[3];
      g.fillRect(head - 1, -1, 3, 2);
    }
    g.restore();
  }

  // 居中排放一束短促的膛口蒸汽。只补喷口附近的高压层，远端命中仍由原弹迹和真实射程绘制。
  function discharge(g, event, progress, detail) {
    const jet = event.action === 'jet';
    const hot = event.route === 'hot';
    const reach = (jet ? 22 : 44) * (0.7 + event.strength * 0.3);
    g.save();
    g.translate(event.x, event.y);
    g.rotate(event.angle);
    const count = 3 + 2 * detail;
    for (let i = 0; i < count; i++) {
      const spread = i / (count - 1) - 0.5;
      const along = round(reach * (progress + 0.12) * (1 - Math.abs(spread)));
      const cross = round(spread * (6 + progress * (jet ? 12 : 34)));
      g.globalAlpha = (1 - progress) * 0.9;
      g.fillStyle = hot ? P.fire[2] : P.glass[1];
      g.fillRect(along, cross, 8, 3);
      g.fillStyle = hot ? P.fire[3] : P.water[3];
      g.fillRect(along + 2, cross, 8, 1);
      if (detail && i % 2) vapour(g, along + 9, cross, 4 + progress * 5, (1 - progress) * 0.27, hot);
    }
    g.restore();
  }

  // 炉和炮架战损会改变车底支点，车身格位却未必移动。先把事件给出的世界坐标还原为
  // 首帧的车身坐标，再按当前朝向和支点投影，避免同一炉的两次泼水随支点错开。
  function attachedPoint(burst, car, point, { tiltOf, pivY, toWorld, VW }) {
    if (!burst.origin) {
      const tilt = tiltOf(car);
      burst.origin = {
        x: car.x, pivot: car.pivX, bottom: pivY(car),
        cos: Math.cos(tilt), sin: Math.sin(tilt),
      };
    }
    const origin = burst.origin;
    const dx = point.x - origin.pivot;
    const dy = point.y - origin.bottom;
    const localX = origin.pivot - origin.x + dx * origin.cos + dy * origin.sin;
    const localY = dy * origin.cos - dx * origin.sin;
    const offset = car.facing === burst.data.facing ? localX : VW - localX;
    const [x, y] = toWorld(car, car.x + offset, pivY(car) + localY);
    return { x, y };
  }

  // 反装炮架下沿接出一股向车尾斜下卸压的汽束。实弹继续按原仰角飞行，汽束贴到坡面后才掀起碎土。
  function thrust(g, burst, car, progress, detail, options) {
    const event = burst.data;
    const direction = -car.facing;
    const { groundAt, tiltOf } = options;
    const gun = attachedPoint(burst, car, event.gun, options);
    const tilt = tiltOf(car);
    const ventX = gun.x + direction * 19 * Math.cos(tilt) - 8 * Math.sin(tilt);
    const ventY = gun.y + direction * 19 * Math.sin(tilt) + 8 * Math.cos(tilt);
    const reach = 32 + Math.min(48, Math.abs(event.boost) * 1.18);
    const contact = ventX + direction * reach;
    const drop = groundAt(contact) - 8 - ventY;
    const length = Math.hypot(reach, drop);
    const pressure = clamp((0.86 - progress) * 2.4);
    g.save();
    g.translate(ventX, ventY);
    g.rotate(Math.atan2(drop, direction * reach));
    const head = round(length * clamp(0.35 + progress * 4.5));
    const count = 5 + detail * 3;
    for (let i = 0; i < count; i++) {
      const distance = round(i * head / count);
      const width = round((i + 1) * head / count) - distance + 1;
      const spread = round((3 + 9 * i / count) * pressure);
      if (!spread) continue;
      const jitter = round(Math.sin(i * 3 + progress * 27) * i / count * 3);
      g.globalAlpha = pressure * (1 - i / count * 0.5);
      g.fillStyle = P.water[1];
      g.fillRect(distance, jitter - spread, width, spread * 2);
      g.fillStyle = P.water[2];
      g.fillRect(distance, jitter - spread + 1, width, spread * 2 - 1);
      g.fillStyle = P.glass[3];
      g.fillRect(distance, jitter - round(spread / 2), width, spread);
      if (detail && i % 2) vapour(g, distance, jitter + spread, 5 + i, pressure * 0.31, false);
    }
    g.restore();
    // 尘屑由触地点向后散开，沿地形重新落地。末段汽芯消退后仍可看清喷流方向。
    if (progress < 0.12) return;
    for (let i = 0; i < count; i++) {
      const age = clamp((progress - 0.12) * 1.14 + i % 3 * 0.04);
      const x = round(contact + direction * age * (18 + i * 5));
      const y = round(groundAt(x) - 3 - (i % 4 + 1) * 21 * age * (1 - age));
      g.globalAlpha = 1 - age;
      g.fillStyle = i % 2 ? P.leather[1] : P.dark[2];
      g.fillRect(x, y, direction * (3 + i % 5), 3);
      if (i % 3 === 0) vapour(g, x, y - 5, 8 + 9 * age, (1 - age) * 0.34, false);
    }
  }

  // 热爆沿受损件四周甩出高温碎屑，沿抛物线下坠；保留原爆炸轮廓，避免叠第二圈冲击波。
  function flash(g, event, progress, detail) {
    const count = 8 + detail * 5;
    const speed = 46 + 35 * event.strength;
    for (let i = 0; i < count; i++) {
      const angle = i * 2.4 + event.x;
      const travel = (0.45 + 0.55 * (i % 4) / 3) * speed * Math.sqrt(progress);
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const x = event.x + dx * travel;
      const y = event.y + dy * travel - 30 * progress + 46 * progress ** 2;
      g.globalAlpha = 1 - progress ** 2;
      g.fillStyle = P.fire[1];
      g.fillRect(round(x - dx * 6) - 2, round(y - dy * 6) - 2, 6, 5);
      g.fillStyle = P.fire[2];
      g.fillRect(round(x - dx * 3) - 2, round(y - dy * 3) - 2, 5, 4);
      g.fillStyle = P.fire[3];
      g.fillRect(round(x) - 1, round(y) - 1, 3, 3);
    }
  }

  // 水头先越过共边，再由罐口收尾。每段保留深青下沿和断续亮纹，透过热爆也能认出液流。
  function waterArc(g, source, target, progress, strength) {
    const head = clamp(0.08 + progress * 8);
    const tail = clamp((progress - 0.36) * 4);
    if (tail >= head) return;
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const arch = 9 + 7 * strength;
    const steps = Math.ceil((Math.abs(dx) + Math.abs(dy) + 2 * arch) / 4);
    const pressure = clamp((0.64 - progress) * 4);
    g.globalAlpha = 0.96 * pressure;
    for (let i = Math.floor(tail * steps); i <= head * steps; i++) {
      const along = i / steps;
      const wave = Math.sin(13 * along - 34 * progress);
      const x = round(source.x + dx * along);
      const y = round(source.y + dy * along - 4 * arch * along * (1 - along) + wave);
      const radius = round(2 + (2 * strength + along + wave) * pressure);
      g.fillStyle = P.water[1];
      g.fillRect(x - radius, y - radius, 2 * radius + 1, 2 * radius + 3);
      g.fillStyle = P.water[2];
      g.fillRect(x - radius, y - radius, 2 * radius + 1, 2 * radius + 1);
      g.fillStyle = P.water[3];
      g.fillRect(x - 2, y - radius, 5, 2);
      if (wave > 0.25) {
        g.fillStyle = P.glass[3];
        g.fillRect(x - 2, y - 1, 4, 2);
      }
    }
  }

  // 水打上相邻炉面后向两侧溅开、沿炉壁滴下。只从真实受冷处冒出白汽，给炉膛中心留出空隙。
  function coolSurface(g, target, progress, strength, detail) {
    const impact = progress - 0.1;
    if (impact <= 0) return;
    const count = 5 + 3 * detail;
    for (let i = 0; i < count; i++) {
      const age = clamp((impact - i % 4 * 0.065) / 0.61);
      if (!age || age === 1) continue;
      const spread = Math.sin(i * 2.4 + strength);
      const x = round(target.x + spread * (4 + Math.sqrt(age) * 24));
      const y = round(target.y - 60 * age * (1 - age) + age * age * (24 + i % 3 * 9));
      const length = round(5 + 8 * age * strength);
      g.globalAlpha = clamp((1 - age) * 2.6);
      g.fillStyle = P.water[1];
      g.fillRect(x - 2, y, 5, length);
      g.fillStyle = P.water[2];
      g.fillRect(x - 1, y, 4, length - 1);
      g.fillStyle = P.water[3];
      g.fillRect(x - 1, y, 2, 4);
    }
    for (let i = 0; i < 2 + detail; i++) {
      const age = clamp((impact - i * 0.09) / 0.63);
      const lift = age * (40 + 25 * strength);
      const x = target.x + Math.sin(age * 4 + i * 2.4) * (8 + age * 12);
      vapour(g, x, target.y - 5 - lift, 5 + 12 * age, Math.sin(age * Math.PI) * 0.49, false);
    }
  }

  // 仅在车身层和近景水流之间共用同一份投影，场景中的雾不跟随换道。
  function projectVehicle(g, b, car, { lane, introDx }) {
    if (lane?.amount && car === b.wingman) {
      g.translate(car.pivX, lane.base - lane.rise);
      g.scale(lane.scale, lane.scale);
      g.translate(-car.pivX, -lane.base);
    }
    if (introDx) g.translate(introDx(car), 0);
  }

  // 罐路的高光先走炉到罐这一段，然后走向炮头。直连热管走完整个周期。
  function drawRoute(g, path, phase, detail, opacity = 0.96) {
    if (path.tank) {
      pipe(g, path.furnace, path.tank, false, clamp(phase * 2), detail, opacity);
      pipe(g, path.tank, path.gun, false, clamp(phase * 2 - 1), detail, opacity);
    } else {
      pipe(g, path.furnace, path.gun, path.route === 'hot', phase, detail, opacity);
    }
  }

  // 单局事件最多保留一秒。连续喷口只留下同一枪管最近的一次吐汽，不积攒出一堵白墙。
  function create() {
    const bursts = [];
    const residuals = new WeakMap();
    function emit(data, time) {
      if (data.action === 'jet') {
        for (let i = bursts.length - 1; i >= 0; i--) {
          const old = bursts[i];
          if (time - old.time > lifetimes.jet) break;
          if (old.data.action === 'jet' && old.data.unit === data.unit &&
              Math.hypot(old.data.gun.x - data.gun.x, old.data.gun.y - data.gun.y) < 15) {
            bursts.splice(i, 1);
            break;
          }
        }
      }
      if (bursts.length === 48) bursts.shift();
      // 泼水的余汽可以比短促的实际熄火略久，散尽时间不回写规则层。
      const life = data.action === 'spill' ? Math.max(0.74, data.seconds) : lifetimes[data.action];
      bursts.push({ data, time, life });
    }

    // 连喷会让罐压在半罐附近振荡。只在本车确实支付过该笔喷射时保留极短的管内余汽。
    function drawPipes(g, b, car, detail) {
      if (car.dead || car.turn) {
        residuals.delete(car);
        return;
      }
      const phase = cycle(b.t * 1.7);
      let ready = false;
      let previous = residuals.get(car);
      let jetCount = 0;
      b.circuit.visit(car, path => {
        ready = true;
        drawRoute(g, path, phase, detail);
        if (path.action !== 'jet' || !path.tank) return;
        if (!previous) {
          previous = { paths: [] };
          residuals.set(car, previous);
        }
        // 每帧按当前次序覆盖，暂停重绘不会追加重复管线。
        previous.paths[jetCount++] = path;
      });
      if (!previous) return;
      if (jetCount) {
        previous.paths.length = jetCount;
        previous.time = b.t;
        previous.x = car.pivX;
        previous.y = car.yo || 0;
        previous.weapons = car.weapons;
        return;
      }
      // 战损和熄火会刷新武器表。恢复供水、供汽时必须重新访问实车，不能唤回旧通路。
      const age = b.t - previous.time;
      if (ready || !car.water || !car.supply || previous.weapons !== car.weapons || age >= 0.16) {
        residuals.delete(car);
        return;
      }
      const fired = bursts.some(({ data }) => data.unit === car.unitId && data.action === 'jet' && data.tank);
      if (!fired) return;
      g.save();
      g.translate(car.pivX - previous.x, (car.yo || 0) - previous.y);
      const opacity = 0.92 * clamp((0.16 - age) / 0.085);
      for (const path of previous.paths) drawRoute(g, path, phase, detail, opacity);
      g.restore();
    }

    // 车体层照旧保留热爆火星，水流放在爆炸烟团之后单独绘制。
    function drawVehicle(g, b, car, detail, options) {
      if (car.reserve) return;
      g.save();
      projectVehicle(g, b, car, options);
      // 试驾剖视已有同一管路。只让出这辆车的管段，保留真实出膛、烟雾、热爆和水弧。
      if (options.section === car) residuals.delete(car);
      else drawPipes(g, b, car, detail);
      for (const burst of bursts) {
        const event = burst.data;
        if (event.unit !== car.unitId || event.action === 'spill') continue;
        const progress = (b.t - burst.time) / burst.life;
        if (event.action === 'flash') {
          flash(g, event, progress, detail);
          continue;
        }
        const clipped = b.ter?.points && options.clipSpray;
        if (clipped) options.clipSpray(event.x, event.y, 85);
        discharge(g, event, progress, detail);
        if (clipped) g.restore();
        if (event.action === 'thrust' && !car.dead) thrust(g, burst, car, progress, detail, options);
      }
      g.restore();
    }

    // 只按战斗时间清理，暂停与重绘共享同一批事件。
    function draw(g, b, options) {
      if (!b.circuit) return;
      const detail = detailLevel(options);
      let kept = 0;
      for (const burst of bursts) {
        const age = b.t - burst.time;
        if (age >= 0 && age < burst.life) bursts[kept++] = burst;
      }
      bursts.length = kept;
      g.save();
      if (b.mists?.length) mists(g, b, detail, options);
      for (const car of b.allies) drawVehicle(g, b, car, detail, options);
      for (const car of b.enemies) drawVehicle(g, b, car, detail, options);
      g.restore();
    }

    // 近景沿用同一批击毁快照。水从各自的破口出发，只落到该罐实际浇到的炉或着火部件上。
    function drawSpill(g, b, options) {
      if (!b.circuit) return;
      const detail = detailLevel(options);
      for (const burst of bursts) {
        const event = burst.data;
        if (event.action !== 'spill') continue;
        const team = event.p ? b.allies : b.enemies;
        const car = team.find(unit => unit.unitId === event.unit);
        if (!car || car.reserve) continue;
        const progress = (b.t - burst.time) / burst.life;
        const source = attachedPoint(burst, car, event, options);
        g.save();
        projectVehicle(g, b, car, options);
        const clipped = b.ter?.points && options.clipSpray;
        if (clipped) options.clipSpray(source.x, source.y, 125);
        for (const point of event.targets) {
          const target = attachedPoint(burst, car, point, options);
          waterArc(g, source, target, progress, event.strength);
          coolSurface(g, target, progress, event.strength, detail);
        }
        if (clipped) g.restore();
        g.restore();
      }
    }
    return { emit, draw, drawSpill };
  }
  return { create };
})();
