// 车队的队形与让行只看固定步中的车体、道路和实际速度。格挡、火力、热量仍由战斗层处理。
// side 是僚机在主车的哪一侧，lane 是驶入侧道的比例。只有完全移出主道才允许纵向并行。
window.SA = window.SA || {};
SA.Convoy = (() => {
  const clearance = 9;
  const returnGap = 25;
  const laneSeconds = 0.46;
  const distances = Object.freeze({ guard: 46, rear: 204, rush: 144 });

  // 以实车外缘落位。超长装配需要的出生区按两车宽度展开，不能贴住止挡后把两辆车挤在一起。
  function deploy(b, api) {
    const main = api.bounds(b.p);
    const wing = api.bounds(b.wingman);
    const length = wing.right - wing.left;
    const gap = 32;
    const room = b.bounds ? main.left - b.bounds.left : Infinity;
    if (room < length + gap) {
      api.place(b.p, (main.left + main.right) / 2 + length + gap - room);
    }
    api.place(b.wingman, api.bounds(b.p).left - gap - length / 2);
    b.convoy = {
      side: -1, lane: 0, target: 0, approach: false,
      retryAt: 0, lastGain: 0, bestGap: -Infinity,
    };
  }

  // 保留最近一次已落实的队形。途中改令只替换目的地，再按现令恢复出发前的队形。
  function order(b, mode) {
    const car = b.wingman, state = b.convoy, current = state.order;
    const active = current && current.phase !== 'done';
    const previous = active ? current.previous : car.wingMode;
    const recall = active && !current.recall && mode === current.mode;
    car.wingMode = recall ? previous : mode;
    state.order = { mode: car.wingMode, previous, phase: 'waiting', recall };
    // 已侧移时必须先收回有净距的一侧。两车正交叠时继续留在侧道，不能直接翻转前后关系。
    state.returning = state.lane > 0;
    state.exit = 0;
  }

  // 边界与尚在场的敌车都能挡住并线。另一辆友车不会凭空给失驱主车提供动力。
  function spaces(b, main) {
    let left = b.bounds?.left ?? -Infinity;
    let right = b.bounds?.right ?? Infinity;
    for (const enemy of b.enemies) {
      if (enemy.dead) continue;
      const box = b.bridge.bounds(enemy);
      if (enemy.spawnSide === 'left') left = Math.max(left, box.right);
      else right = Math.min(right, box.left);
    }
    return { behind: main.left - left, ahead: right - main.right };
  }

  function gap(main, wing, side) {
    return side < 0 ? main.left - wing.right : wing.left - main.right;
  }

  // 卡在窄路或遭遇对向推撞时，先回有位置的一侧。换令可以取消尚在进行的超车。
  // 侧道只提供横向净空，驶过主车仍须靠僚机自己的传动、抓地和燃料。
  function pass(b, main, wing, dt) {
    const state = b.convoy;
    const car = b.wingman;
    // 只有两车都留在主道时才可能被敌车截开。等挡路的敌车失能后，再按最后一道命令换位。
    if (b.enemies.some(enemy => !enemy.dead && enemy.formationSides)) {
      state.approach = false;
      return;
    }
    const space = spaces(b, main);
    const length = wing.right - wing.left;
    const room = side => (side < 0 ? space.behind : space.ahead) - length;
    const current = state.side;
    const ordered = car.wingMode === 'rush' ? 1 : -1;
    // 换令、撤回或中途失驱时，就近找有净空的一侧并回。无牵引时只随余速和主车相对位置变化。
    if (state.lane && (state.returning || !b.bridge.canDrive(car))) {
      // 优先使用已经腾空的出口。交叠时记住这一侧，避免两车中心靠近时反复转向。
      const near = gap(main, wing, -current) > gap(main, wing, current) ? -current : current;
      const side = state.lane < 1 ? current : near;
      if (state.lane < 1 || gap(main, wing, side) >= returnGap) {
        state.target = 0;
        state.side = side;
        state.lane = Math.max(0, state.lane - dt / laneSeconds);
        state.returning = !!state.lane;
        state.exit = 0;
      } else {
        if (!state.exit || room(state.exit) < returnGap && room(-state.exit) >= returnGap)
          state.exit = room(side) >= returnGap ? side : -side;
        state.target = state.exit;
        state.returning = true;
      }
      state.approach = false;
      return;
    }
    let desired = ordered;
    const closing = current * b.p.vx > 1 || current * b.p.dir > 0;
    const squeezed = room(current) < clearance || closing && room(current) < clearance + 42;
    if (room(desired) < returnGap + 18 && (desired !== current || squeezed)) desired = -desired;
    // 薄冰不能并排承重。接近桥头时保留换位命令，待两车都出桥再执行。
    // 原地等候与向外倒车仍能在入口平台换位，冲上冰前不得为超车抢同一块板。
    const ice = b.gauntlet?.panels;
    if (!squeezed && ice?.[0]?.kind === 'ice') {
      const approach = ice[0].x0 - Math.max(main.right, wing.right);
      const beforeExit = Math.min(main.left, wing.left) < ice.at(-1).x1 + 32;
      const advancing = b.p.vx > 14 || b.p.dir > 0;
      if (beforeExit && (approach < 560 || advancing && approach < 1120)) {
        desired = state.lane === 1 && wing.left > main.left ? 1 : current;
      }
    }
    const requested = desired !== current && b.t >= state.retryAt;
    state.approach = requested;
    if (!state.target && (squeezed || requested) && gap(main, wing, current) < 122) {
      // 损毁的履带不能靠横移逃出夹击。主车失驱时僚机守住受攻一侧，不给静止的主车让路。
      // 两车仍有动力才自动避让。主车停驶后，僚机仍可主动遵照开路或撤后指令换位。
      const yielding = squeezed && b.bridge.canDrive(b.p);
      const obeying = requested && desired === ordered;
      const gain = desired * (car.vx - b.p.vx);
      const canPass = yielding || obeying && (gain > 12 || Math.abs(b.p.vx) < 48);
      // 已扣扳机的延迟轮次先在主道打完。横移开始后不再允许副驾驶或机械哨戒开新一轮。
      if (canPass && b.bridge.canDrive(car) && !b.shots.some(s => s.from === car && (s.pending || s.delay > 0))) {
        state.target = requested ? desired : -current;
        state.lastGain = b.t;
        state.bestGap = -Infinity;
      }
    }
    if (state.target) {
      if (state.target !== desired && !squeezed && room(desired) >= returnGap && b.t >= state.retryAt) {
        state.target = desired;
        state.bestGap = -Infinity;
      }
      const remaining = gap(main, wing, state.target);
      if (remaining > state.bestGap + 4) {
        state.bestGap = remaining;
        state.lastGain = b.t;
      }
      // 前车提速或对手堵死出口，放弃追逐。只在确有空间时并回，不瞬移换位。
      if (b.t - state.lastGain > 1.65 && room(-state.target) > returnGap) {
        state.target *= -1;
        state.retryAt = b.t + 4;
        state.bestGap = -Infinity;
      }
      if (gap(main, wing, state.target) >= returnGap) {
        state.side = state.target;
        state.target = 0;
      }
    }
    const direction = state.target ? 1 : -1;
    state.lane = Math.max(0, Math.min(1, state.lane + direction * dt / laneSeconds));
  }

  // 先按相对速度预留刹车距离。小误差只松油门，避免贴近目标时在前进和倒挡间来回拨动。
  function steer(b, dt) {
    const car = b.wingman;
    const state = b.convoy;
    const main = b.bridge.bounds(b.p);
    const wing = b.bridge.bounds(car);
    pass(b, main, wing, dt);
    const side = state.target || state.side;
    // 从殿后或开路切换位置时，先驶回近旁，不能以旧车道的远距目标为准。
    const spacing = state.approach ? 46 : distances[car.wingMode];
    const distance = gap(main, wing, side);
    const relative = side * (car.vx - b.p.vx);
    const remaining = spacing - distance - relative * 0.36;
    const matching = Math.abs(remaining) < 20;
    const covering = !state.approach && car.wingMode === 'rear' && car.mobAim && Math.abs(distance - spacing) < 76;
    // 并回后以实际跟车判据回报。到达刹车区便按原惯性滑行，护卫与殿后虽同侧仍需重新就位。
    const order = state.order;
    if (order && order.phase !== 'done') {
      const aligned = state.side === (order.mode === 'rush' ? 1 : -1);
      const settled = aligned && !state.approach && distance >= clearance && (matching || covering);
      order.phase = state.lane ? state.returning || !state.target ? 'merging' : 'passing'
        : settled ? 'done' : (state.approach || aligned) && b.bridge.canDrive(car) ? 'approach' : 'waiting';
    }
    if (state.target) car.dir = side;
    else if (matching || covering) car.dir = 0;
    else car.dir = side * Math.sign(remaining);
  }

  // 同车道以车体外沿为限。先让僚机退开，退至场边或敌车时约束主车继续挤入的位移。
  // 不按两车平均速度加速主车，也不把接触写成己方碰撞伤害。
  function resolve(b) {
    const { p, wingman, convoy, bridge } = b;
    if (p.dead || wingman.dead || convoy.lane === 1) return false;
    const main = bridge.bounds(p);
    const wing = bridge.bounds(wingman);
    const side = convoy.side;
    const shortfall = clearance - gap(main, wing, side);
    if (shortfall <= 1e-8) return false;
    const available = spaces(b, main);
    const room = (side < 0 ? available.behind : available.ahead) - (wing.right - wing.left);
    // 前车抵住场边时，挤压要沿原车列传回后车。不能在限位之后再把主车推出墙外。
    // 编队分离发生在驾驶之后。前方活锅占掉的空间同样不能再分配给僚机。
    const travel = b.mobSystem ? b.mobSystem.cauldronRoom(wingman, side) : Infinity;
    const pressure = Math.min(shortfall, Math.max(0, clearance - room, shortfall - travel));
    let blocked = pressure;
    if (b.bounds) {
      const limit = side < 0 ? b.bounds.right - main.right : main.left - b.bounds.left;
      blocked = Math.min(pressure, Math.max(0, limit));
    }
    bridge.shiftSide(wingman, side * (shortfall - blocked));
    if (side * (wingman.vx - p.vx) < 0) wingman.vx = p.vx;
    if (blocked > 0) {
      bridge.shiftSide(p, -side * blocked);
      if (side * p.vx > 0) p.vx = 0;
      if (side * wingman.vx > 0) wingman.vx = 0;
    }
    if (blocked < pressure) {
      const settled = bridge.bounds(wingman);
      const outer = side < 0 ? -settled.left : settled.right;
      queue(b, side, { car: wingman, back: outer });
    }
    return true;
  }

  // 三车签的同侧来车也要排队。以最靠近车队的那一辆为首，后车制动。
  // 若后车已经顶到场边，从止挡往回分配空余空间。整列不额外获得朝向玩家的速度。
  function queue(b, direction, leader = null) {
    const { enemies, bridge, bounds } = b;
    const line = [];
    for (const enemy of enemies) {
      const origin = enemy.spawnSide === 'left' ? -1 : 1;
      if (enemy.dead || origin !== direction) continue;
      const hull = bridge.bounds(enemy);
      const inside = direction < 0 ? -hull.right : hull.left;
      line.push({ car: enemy, inside, length: hull.right - hull.left });
    }
    if (!leader && line.length < 2) return;
    line.sort((first, second) => first.inside - second.inside);
    let stop = direction < 0 ? -bounds.left : bounds.right;
    for (const unit of line) stop -= unit.length + clearance;
    for (const unit of line) {
      const limit = stop + clearance;
      const position = Math.min(limit, Math.max(unit.inside, leader?.back ?? -Infinity));
      if (position !== unit.inside) bridge.shiftSide(unit.car, direction * (position - unit.inside));
      if (leader && position <= leader.back && direction * unit.car.vx < direction * leader.car.vx) {
        unit.car.vx = leader.car.vx;
      }
      unit.back = position + unit.length + clearance;
      leader = unit;
      stop = limit + unit.length;
    }
  }

  function escort(b) {
    queue(b, -1);
    queue(b, 1);
  }

  return Object.freeze({ deploy, order, steer, resolve, escort });
})();
