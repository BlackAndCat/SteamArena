// 原版突围的蒸汽回路。只在固定战斗步结算，单位沿用热循环的 kJ、L、℃ 和行驶的 px/s。
// 每次击发只取一条通路。击毁回到原有爆炸和脱落顺序，不另造伤害账本或随机序列。
window.SA = window.SA || {};
SA.SteamCircuit = (() => {
  'use strict';

  const hotStart = 80;
  const flashStart = 90;
  const boilLimit = 120;
  const thrustLimit = 56;
  const reservoirs = new Set(['tank_s', 'tank_tall', 'water', 'water_l']);
  const jets = new Set(['steamjet', 'flamer']);
  const clampUnit = value => Math.max(0, Math.min(1, value));
  const temperature = car => SA.Phys.temp(car.heat, car.heatCapacity);

  // 装配和战局共用同一份邻接关系。按实物去重，保留原遍历次序供多炉多罐择路。
  function plumbing(occupied, weapon) {
    const direct = [], pressure = [];
    for (const neighbor of SA.V.edgeContacts(occupied, weapon)) {
      if (SA.isFurnace(neighbor.cell.id)) direct.push(neighbor);
      if (neighbor.cell.id !== 'pressure_tank') continue;
      for (const furnace of SA.V.edgeContacts(occupied, neighbor)) {
        if (SA.isFurnace(furnace.cell.id)) pressure.push({ furnace, tank: neighbor });
      }
    }
    return { direct, pressure };
  }

  // 反装重武器只有走罐路才能把这一轮后坐交给底盘。直邻余热仍按喷口或炮弹处理。
  function output(cell, spec, tank) {
    if (jets.has(cell.id)) return 'jet';
    if (spec.proj !== 'shell' || spec.tether || spec.customFire || cell.id === 'harpoon') return null;
    const heavy = cell.id === 'rocket_rack' || spec.kick >= SA.MODULES.cannon_heavy.kick;
    return tank && heavy && SA.V.facingOf(cell) < 0 ? 'thrust' : 'shell';
  }

  // 返回与格子脱钩的装配快照。尚未落下的临时图纸也可直接交给这里，无需创建战局。
  // 邻件只表示可能波及的范围。是否真的溢水或强化爆风，必须等固定步里的实际事件。
  function layout(vehicle) {
    const occupied = SA.V.occ(vehicle), parts = [], paths = [], risks = [];
    const anchors = new Map();
    SA.V.each(vehicle, (cell, r, c, layer) => {
      if (layer !== 'body' || !SA.V.alive(cell)) return;
      const { id } = cell, { w, h } = SA.fp(cell);
      const kind = SA.isFurnace(id) ? 'furnace' : id === 'pressure_tank' ? 'tank' :
        reservoirs.has(id) ? 'water' : SA.MODULES[id].layer === 'chassis' ? 'drive' :
        SA.isGun(id) && output(cell, SA.modForVehicle(cell, vehicle), true);
      const part = { id, r, c, w, h, kind: kind || null };
      parts.push(part);
      anchors.set(cell, part);
    });
    const read = part => anchors.get(part.cell);
    for (const node of parts) {
      const anchor = occupied[node.r][node.c], { kind, id } = node;
      if (kind === 'water' || kind === 'furnace' || id === 'rocket_rack') {
        risks.push({ action: kind === 'water' ? 'spill' : 'flash', source: node,
          targets: SA.V.edgeContacts(occupied, anchor).map(read) });
      }
      if (kind !== 'jet' && kind !== 'shell' && kind !== 'thrust') continue;
      const spec = SA.modForVehicle(anchor.cell, vehicle), pipes = plumbing(occupied, anchor);
      for (const { furnace, tank } of pipes.pressure) {
        paths.push({ action: kind, route: 'tank', furnace: read(furnace), tank: read(tank), gun: node });
      }
      if (!spec.indirect) for (const furnace of pipes.direct) {
        paths.push({ action: output(anchor.cell, spec, false), route: 'hot', furnace: read(furnace), tank: null, gun: node });
      }
    }
    return { parts, paths, risks };
  }

  function create(battle, { emit, modCenter, canDrive, offWheels, shotHeat }) {
    const routes = new WeakMap();
    const impulses = new WeakMap();

    // 战损或塌落会重建武器对象。只在这个对象的生命周期内复用装配连接，供汽状态逐次询价。
    function pipesOf(car, weapon) {
      if (!routes.has(weapon)) routes.set(weapon, plumbing(car.occ, weapon));
      return routes.get(weapon);
    }

    // 编号只在真实反应中分配，查询和绘制不占号。实物随支架下落时仍是同一件，
    // 同一格后续落入另一件同型号零件也不冒领。对外只传本局编号和当时的锚点。
    const identities = new WeakMap();
    let partSerial = 0, serial = 0;
    function identify({ cell, r, c }) {
      if (!identities.has(cell)) identities.set(cell, ++partSerial);
      return Object.freeze({ uid: identities.get(cell), id: cell.id, r, c });
    }

    function reaction(car, part, parent) {
      return Object.freeze({ unit: car.unitId, serial: ++serial, parent: parent?.serial ?? null, source: identify(part) });
    }

    function burning(part) {
      return SA.V.alive(part.cell) && !(part.cell.quench > 0);
    }

    function canThrust(car) {
      return !(car.anchorUntil > battle.t) && !car.airDuration && !car.support?.air &&
        !car.crouch && !car.jumpCharge && !offWheels(car) && canDrive(car) &&
        (impulses.get(car) || 0) < thrustLimit;
    }

    // 询价失败时给剖视图留下失效部位。规则调用者仍只接收可执行路径或空值。
    // 不能在画面另写压力、水量、温度或是否能牵引的判定。
    function quote(car, weapon) {
      const spec = weapon.m;
      if (weapon.layer !== 'body' || !output(weapon.cell, spec, false)) return 'other';
      if (car.dead || car.turn || weapon.blocked || !SA.V.alive(weapon.cell)) return 'gun';
      if (!(car.supply > 0)) return 'furnace';
      if (!(car.water > 0) || spec.waterCost > car.water) return 'water';
      const ratio = car.storeMax > 0 ? car.store / car.storeMax : 0;
      const burstThreshold = SA.K.BATTLE.STORE_BURST_RATIO;
      const pressurized = ratio > burstThreshold;
      const degrees = temperature(car);
      // 直射炮和喷口可借相邻炉口的余热。高抛炮要先经蓄压罐稳压，避免点射反复打断散热。
      const directHeat = !spec.indirect && degrees >= hotStart;
      const pipes = pipesOf(car, weapon);
      const link = pressurized && pipes.pressure.find(path => burning(path.furnace) && SA.V.alive(path.tank.cell));
      const furnace = link ? link.furnace : directHeat && pipes.direct.find(burning);
      if (!furnace) {
        if (pipes.pressure.length && !pressurized) return 'tank';
        return pipes.pressure.length || !spec.indirect && pipes.direct.length ? 'furnace' : 'link';
      }

      const action = output(weapon.cell, spec, link);
      if (action === 'thrust' && !canThrust(car)) return 'drive';
      const intensity = link
        ? (ratio - burstThreshold) / (1 - burstThreshold)
        : (degrees - hotStart) / (boilLimit - hotStart);
      const strength = 0.5 + 0.5 * clampUnit(intensity);
      const heat = shotHeat(weapon);
      let cost = 0;
      if (link) {
        cost = action === 'thrust' ? 220 : Math.max(8, Math.min(180, heat * 0.3));
        if (cost > car.store) return 'tank';
      }
      return {
        action, furnace, strength, cost,
        route: link ? 'tank' : 'hot',
        tank: link ? link.tank : null,
        rangeScale: action === 'jet' ? 1 + 0.52 * strength : 1,
        damageScale: action === 'shell' ? 1 + 0.32 * strength : 1,
        extraHeat: heat * strength * (link ? 0.18 : 0.28),
      };
    }

    function feed(car, weapon) {
      const path = quote(car, weapon);
      return typeof path === 'string' ? null : path;
    }

    function center(car, anchor) {
      const [x, y] = modCenter(car, 'body', anchor.r, anchor.c);
      return { x, y, r: anchor.r, c: anchor.c };
    }

    // 返回快照，不向画笔暴露格子引用。位置随车体俯仰和掉头即时计算。
    function pathPose(car, weapon, feedPath) {
      return {
        action: feedPath.action,
        route: feedPath.route,
        strength: feedPath.strength,
        furnace: center(car, feedPath.furnace),
        tank: feedPath.tank && center(car, feedPath.tank),
        gun: center(car, weapon),
      };
    }

    // 平时只返回通路。剖视图另外订阅失效部位，不向画面暴露武器或格子引用。
    function visit(car, visitor, inactive) {
      for (const weapon of car.weapons) {
        const path = quote(car, weapon);
        if (typeof path !== 'string') visitor(pathPose(car, weapon, path));
        else if (inactive && path !== 'other') inactive(center(car, weapon), path);
      }
    }

    // 罐中能量的 4% 交给驱动轮。由动能反推可增加的车速，高速重车收益递减。
    // 只存车头方向的水平分量，由战斗步合入原后坐，不给车身重复增加抬头力矩。
    function thrust(car, cost, transfer) {
      const previous = impulses.get(car) || 0;
      const forward = Math.max(0, car.facing * car.vx + previous) * SA.Phys.PX_M;
      const top = Math.sqrt(forward * forward + 2 * cost * 0.04 / car.mass);
      const gain = Math.min(thrustLimit - previous, (top - forward) / SA.Phys.PX_M * transfer);
      impulses.set(car, previous + gain);
      return gain;
    }

    function takeThrust(car) {
      const gain = impulses.get(car) || 0;
      if (gain) impulses.delete(car);
      return gain;
    }

    // 支付时点与装填一致。一个扳机可以推出四枚弹头，能量和余热都只记一次。
    function discharge(car, weapon, path, muzzle, transfer) {
      if (path.cost) car.store -= path.cost;
      car.heat += path.extraHeat;
      const boost = path.action === 'thrust' ? thrust(car, path.cost, transfer) : 0;
      emit('steam', {
        ...pathPose(car, weapon, path),
        unit: car.unitId, p: car.side === 'p', facing: car.facing,
        x: muzzle.x, y: muzzle.y, angle: Math.atan2(muzzle.vy, muzzle.vx),
        cost: path.cost, extraHeat: path.extraHeat, boost,
        damageScale: path.damageScale, rangeScale: path.rangeScale,
      });
    }

    // 装填、蓄压和直接击毁由 destroy 先判。火架和热炉只提高原四邻爆炸的这一次实伤。
    function explosion(car, part, base, parent) {
      const cell = part.cell;
      const furnace = SA.isFurnace(cell.id) && !(cell.quench > 0);
      if (!furnace && cell.id !== 'rocket_rack') return null;
      const degrees = temperature(car);
      if (degrees < flashStart) return null;
      const strength = 0.4 + 0.6 * clampUnit((degrees - flashStart) / (boilLimit - flashStart));
      const damage = base * (1 + 0.7 * strength);
      const link = reaction(car, part, parent);
      emit('steam', {
        action: 'flash', unit: car.unitId, p: car.side === 'p', facing: car.facing,
        ...center(car, part), strength, base, damage, reaction: link,
      });
      return { damage, reaction: link };
    }

    // 水量按全车共用。先扣除完好容量，仅本件挤出的水可以浇到邻炉，后续脱落的容量不归本次。
    // 库存由 refresh 统一截断，不记成主动散热的耗水。冷却按升温 12℃ 的水吸热，单次至多降 14℃。
    function spill(car, part, parent) {
      if (!reservoirs.has(part.cell.id) || !(car.water > 0)) return;
      const capacity = SA.modForVehicle(part.cell, car.v).water;
      const litres = Math.min(capacity, car.water - (car.waterMax - capacity));
      if (!(litres > 0)) return;
      const strength = Math.min(1, Math.sqrt(litres / 27));
      // 常温下只冷却炉壳。进入余热区，打开的泄压口进水才会短暂停炉。着火件则始终可以泼灭。
      const seconds = temperature(car) >= hotStart ? strength : 0;
      const targets = [];
      for (const neighbor of SA.V.edgeContacts(car.occ, part)) {
        const cell = neighbor.cell;
        const quenched = battle.reactions?.extinguish(cell);
        const furnace = SA.isFurnace(cell.id);
        if (!furnace && !quenched) continue;
        if (furnace && seconds > 0) cell.quench = Math.max(seconds, cell.quench || 0);
        targets.push({ ...center(car, neighbor), target: identify(neighbor),
          extinguished: !!quenched, stopped: furnace && seconds > 0 });
      }
      if (!targets.length) return;
      const absorbed = Math.min(car.heat, 14 * car.heatCapacity, litres * 4.18 * 12);
      car.heat -= absorbed;
      emit('steam', {
        action: 'spill', unit: car.unitId, p: car.side === 'p', facing: car.facing,
        ...center(car, part), strength, litres, seconds, targets, cooled: absorbed / car.heatCapacity,
        reaction: reaction(car, part, parent),
      });
    }

    return Object.freeze({ feed, visit, discharge, takeThrust, explosion, spill, identify });
  }

  return Object.freeze({ create, layout });
})();
