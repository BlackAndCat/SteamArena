// 动态处理：所有「会动的部件」共用的一套状态与量化工具。
// 履带 / 腿（行驶相位）、炮管制退与复进（后坐曲线）、机枪供弹链（射击计数相位）、整车晃动（阻尼弹簧）
// 都用这里的原语描述，渲染层只读量化后的整数帧，精灵按帧缓存。
window.SA = window.SA || {};

SA.Dyn = (() => {
  // ---------- 阻尼弹簧：车身晃动、撞击回弹 ----------
  // x 位移，v 速度；kick() 加一次冲量；step() 按弹簧 + 阻尼回到 0
  function spring(k = 160, c = 11) { return { x: 0, v: 0, k, c }; }
  function kick(s, impulse) { s.v += impulse; }
  function stepSpring(s, dt) {
    const a = -s.k * s.x - s.c * s.v;
    s.v += a * dt; s.x += s.v * dt;
    if (Math.abs(s.x) < 0.001 && Math.abs(s.v) < 0.01) { s.x = 0; s.v = 0; }
  }

  // ---------- 后坐：开火瞬间炮管被推到底（制退），短暂停顿后由复进机慢慢推回 ----------
  // back：打到底后停顿的秒数；ret：复进速度（每秒回位的比例，越接近原位越慢）
  function recoil(back = 0.04, ret = 3) { return { x: 0, hold: 0, back, ret }; }
  function fire(r) { r.x = 1; r.hold = r.back; }
  function stepRecoil(r, dt) {
    if (r.hold > 0) { r.hold -= dt; return; }
    if (r.x > 0) r.x = Math.max(0, r.x - dt * r.ret * (0.25 + r.x));
  }

  // ---------- 相位：连续累加量（行驶距离、射击次数），给履带 / 腿 / 供弹链用 ----------
  // frame(x, n, per)：把相位量化成 n 帧循环（per = 每帧跨过的相位量）
  const frame = (x, n, per = 1) => ((Math.floor((x || 0) / per) % n) + n) % n;
  // 量化 0~1 的连续值到 steps 档：精灵缓存只认有限的帧
  const quant = (x, steps) => Math.round(Math.max(0, Math.min(1, x || 0)) * steps);

  // 行驶表现只消费已结算的位置。测量值保留亚像素余量，显示值在反向时等待一次可信位移。
  // 这样坡面微调不会让链节来回越过同一格，慢速持续倒退也不会被逐帧死区吞掉。
  const LEG_STRIDE = 16;
  const REVERSE_DISTANCE = 0.75;
  function driveState() {
    return {
      startX: 0, traction: 1, measured: 0, distance: 0,
      direction: 0, moving: false, stillTime: 0, speed: 0, liftScale: 0
    };
  }

  function beginDrive(car) {
    const drive = car.anim.drive;
    drive.startX = car.x;
    drive.traction = 1;
  }

  // 以车头为正向。只有在这里把履带的像素路程换成腿式底盘的弧度，步幅不随瞬时车速重算。
  function phaseAt(chassisId, distance) {
    if (chassisId === 'quad' || chassisId === 'biped') return distance * Math.PI / (2 * LEG_STRIDE);
    return distance;
  }

  function commitDrive(car, dt) {
    const drive = car.anim.drive;
    const delta = car.x - drive.startX;
    // 抛落或重新布车不属于行驶。正常步长远小于两格车身的 96 像素。
    const grounded = !car.airDuration && !car.support?.air && Math.abs(delta) < 96;
    if (grounded) drive.measured += delta * car.facing * drive.traction;
    const pending = drive.measured - drive.distance;
    const direction = Math.sign(pending);
    const changing = drive.direction && direction !== drive.direction;
    let threshold = drive.direction ? 1e-7 : 0.25;
    if (changing) threshold = REVERSE_DISTANCE;
    if (Math.abs(pending) >= threshold) {
      drive.distance = drive.measured;
      drive.direction = direction;
      drive.stillTime = 0;
      drive.moving = true;
    } else {
      drive.stillTime += dt;
      if (drive.stillTime >= 0.08) drive.moving = false;
    }
    const speed = grounded && dt > 0 ? Math.abs(delta) / dt : 0;
    drive.speed += (speed - drive.speed) * Math.min(1, dt * 15);
    // 停车只收回抬脚高度，脚尖的水平位置保持在最后的支撑点。
    const lift = drive.moving ? Math.min(1, drive.speed / 12) : 0;
    drive.liftScale += Math.max(-dt * 8, Math.min(dt * 8, lift - drive.liftScale));
    car.anim.phase = phaseAt(car.chassisId, drive.distance);
  }

  // 对角交替。支撑半周里脚相对车体等速反移，摆动半周平滑前送。
  // 用有符号里程采样同一条轨迹，前后切换时不切腿，也不重置相位。
  function quadStep(distance, liftScale = 1, stride = LEG_STRIDE) {
    const period = 4 * stride;
    function foot(offset) {
      const phase = ((distance + stride + offset) % period + period) % period;
      if (phase >= 2 * stride) return { x: 3 * stride - phase, lift: 0 };
      const progress = phase / (2 * stride);
      const eased = progress * progress * (3 - 2 * progress);
      const lift = Math.sin(Math.PI * progress) * (4 + 0.3 * stride) * liftScale;
      return { x: stride * (2 * eased - 1), lift };
    }
    const first = foot(0);
    const second = foot(2 * stride);
    return { nearRear: first, nearFront: second, farRear: second, farFront: first };
  }

  // 只在精灵边界转换为已定型的四脚采样顺序。长场实战已有逐脚承重解，直接交给画笔。
  // 分镜中实车停在终点，脚位副本相对终点移动，不把镜头的位移写回真实悬挂。
  function quadGround(ground, distance, liftScale) {
    const presentation = { ...ground };
    const pose = quadStep(distance, liftScale);
    const width = SA.fp('quad').w;
    for (const key of Object.keys(ground)) {
      const offsets = ground[key];
      if (!Array.isArray(offsets) || offsets.length !== 4) continue;
      // 相邻的两节相差半个周期。由连续段的起点判奇偶，不假定求解器按从左到右的次序交付。
      const [row, column] = key.split(',').map(Number);
      let alternate = false;
      for (let left = column - width; left >= 0; left -= width) {
        if (ground[row + ',' + left]?.length !== 4) break;
        alternate = !alternate;
      }
      const feet = alternate
        ? [pose.nearFront, pose.nearRear, pose.farFront, pose.farRear]
        : [pose.nearRear, pose.nearFront, pose.farRear, pose.farFront];
      const copy = offsets.slice();
      copy.feet = feet.map((foot, index) => {
        const [restX, restLift] = offsets.feet?.[index] || [0, 0];
        return [restX + foot.x, restLift + foot.lift];
      });
      presentation[key] = copy;
    }
    return presentation;
  }

  // 分镜只给出相对停靠点的世界偏移和速度；同一阵营的僚机仍用自己的朝向、底盘和炮组。
  function drivePose(car, entry) {
    const drive = car.anim.drive;
    const distance = drive.distance + (entry ? entry.offset * car.facing : 0);
    const speed = entry ? entry.speed : drive.speed;
    const moving = entry ? speed > 0 && entry.offset !== 0 : drive.moving;
    const liftScale = entry ? Math.min(1, Math.abs(entry.offset) / 6, speed / 12) : drive.liftScale;
    const dyn = entry ? Object.create(car.anim) : car.anim;
    if (entry) dyn.phase = phaseAt(car.chassisId, distance);
    let gnd = car.gnd;
    if (car.chassisId === 'quad' && (!gnd.planted || entry?.offset)) {
      gnd = quadGround(gnd, distance, liftScale);
    }
    return { dyn, moving, speed, stride: LEG_STRIDE, liftScale, gnd };
  }

  // ---------- 载具动画器：一辆车一个，按格子 key 存各部件的动态状态 ----------
  // key 形如 "r,c,b"（主体）/ "r,c,s"（侧挂），与战斗里武器的 key 一致
  function animator() {
    const parts = new Map();
    const A = {
      drive: driveState(),
      phase: 0,                 // 履带为像素，机械腿为弧度
      body: spring(),           // 整车晃动（前后，px）
      part(key, make) {         // 取 / 建一个部件的状态
        let p = parts.get(key);
        if (!p) { p = make ? make() : {}; parts.set(key, p); }
        return p;
      },
      // 武器开火：炮管后坐 + 供弹相位 +1
      gun(key, m) {
        const p = A.part(key);
        if (!p.rc) Object.assign(p, { rc: recoil(m.back || 0.04, m.ret || 3), feed: p.feed || 0, flash: 0 });
        fire(p.rc); p.feed++; p.flash = 1;
        return p;
      },
      step(dt) {
        stepSpring(A.body, dt);
        for (const p of parts.values()) {
          if (p.rc) stepRecoil(p.rc, dt);
          if (p.flash) p.flash = Math.max(0, p.flash - dt * 8);
        }
      },
      // 渲染用：某个部件当前的后坐（0~1）和供弹相位
      recoilOf(key) { const p = parts.get(key); return p && p.rc ? p.rc.x : 0; },
      feedOf(key) { const p = parts.get(key); return p ? p.feed || 0 : 0; },
      flashOf(key) { const p = parts.get(key); return p ? p.flash || 0 : 0; },
    };
    return A;
  }

  // 供弹动作与原有机械声共用两个节拍。中段读本轮进度，合锁按当前动力下剩余的秒数判断。
  const feedAt = 0.57;
  const locking = (s, w) => (s.timers[w.key] || 0) <= 0.16 * s.power;
  // 第二场的重炮先让后坐和余音落下，再分两段拖动。中间空一拍落件，回程末端留一齿给合锁。
  // 行程只取实际装填比例。车身滑块、准星和传动声都读同一个位置，不各自计时。
  const haulAt = 0.21, returnAt = 0.66, seatAt = 0.88;
  function heavyLoad(f) {
    const pull = Math.min(1, Math.max(0, (f - haulAt) / (feedAt - haulAt)));
    const push = Math.min(1, Math.max(0, (f - returnAt) / (seatAt - returnAt)));
    return { slide: pull - push * 0.83, moving: pull > 0 && pull < 1 ? 1 : push > 0 && push < 1 ? -1 : 0 };
  }
  return {
    spring, kick, stepSpring, recoil, fire, stepRecoil, frame, quant, animator,
    beginDrive, commitDrive, drivePose, quadStep,
    feedAt, locking, heavyLoad, haulAt, seatAt
  };
})();
