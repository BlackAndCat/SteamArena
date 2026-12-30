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

  function create(battle, { emit, modCenter, canDrive, offWheels, isFurnace, shotHeat }) {
    const routes = new WeakMap();
    const impulses = new WeakMap();

    // 毁件、支撑下落和复燃都会重建武器对象。仅缓存该对象当时相接的实物，供汽状态每次重查。
    function plumbing(car, weapon) {
      if (routes.has(weapon)) return routes.get(weapon);
      const direct = [];
      const pressure = [];
      for (const neighbor of SA.V.edgeContacts(car.occ, weapon)) {
        if (isFurnace(neighbor.cell.id)) direct.push(neighbor);
        if (neighbor.cell.id !== 'pressure_tank') continue;
        for (const furnace of SA.V.edgeContacts(car.occ, neighbor)) {
          if (isFurnace(furnace.cell.id)) pressure.push({ furnace, tank: neighbor });
        }
      }
      const pipes = { direct, pressure };
      routes.set(weapon, pipes);
      return pipes;
    }

    function burning(part) {
      return SA.V.alive(part.cell) && !(part.cell.quench > 0);
    }

    function canThrust(car) {
      return !(car.anchorUntil > battle.t) && !car.airDuration && !car.support?.air &&
        !car.crouch && !car.jumpCharge && !offWheels(car) && canDrive(car) &&
        (impulses.get(car) || 0) < thrustLimit;
    }

    // 预瞄只询价。先取过半的蓄压罐，再找直接共边的高温炉。冷却水用尽时不再额外提压。
    function feed(car, weapon) {
      if (car.dead || car.turn || !(car.supply > 0) || !(car.water > 0)) return null;
      if (weapon.blocked || weapon.layer !== 'body' || !SA.V.alive(weapon.cell)) return null;
      const part = weapon.cell.id;
      const spec = weapon.m;
      const jet = jets.has(part);
      if (!jet && (spec.proj !== 'shell' || spec.tether || spec.customFire || part === 'harpoon')) return null;
      if (spec.waterCost > car.water) return null;
      const ratio = car.storeMax > 0 ? car.store / car.storeMax : 0;
      const burstThreshold = SA.K.BATTLE.STORE_BURST_RATIO;
      const pressurized = ratio > burstThreshold;
      const degrees = temperature(car);
      // 直射炮和喷口可借相邻炉口的余热。高抛炮要先经蓄压罐稳压，避免点射反复打断散热。
      const directHeat = !spec.indirect && degrees >= hotStart;
      if (!pressurized && !directHeat) return null;
      const pipes = plumbing(car, weapon);
      const link = pressurized && pipes.pressure.find(path => burning(path.furnace) && SA.V.alive(path.tank.cell));
      if (!link && !directHeat) return null;
      const furnace = link ? link.furnace : pipes.direct.find(burning);
      if (!furnace) return null;

      const rear = SA.V.facingOf(weapon.cell) < 0;
      const heavy = part === 'rocket_rack' || spec.kick >= SA.MODULES.cannon_heavy.kick;
      let action = jet ? 'jet' : 'shell';
      if (link && rear && heavy) {
        if (!canThrust(car)) return null;
        action = 'thrust';
      }
      const intensity = link
        ? (ratio - burstThreshold) / (1 - burstThreshold)
        : (degrees - hotStart) / (boilLimit - hotStart);
      const strength = 0.5 + 0.5 * clampUnit(intensity);
      const heat = shotHeat(weapon);
      let cost = 0;
      if (link) {
        cost = action === 'thrust' ? 220 : Math.max(8, Math.min(180, heat * 0.3));
        if (cost > car.store) return null;
      }
      return {
        action, furnace, strength, cost,
        route: link ? 'tank' : 'hot',
        tank: link ? link.tank : null,
        rangeScale: jet ? 1 + 0.52 * strength : 1,
        damageScale: action === 'shell' ? 1 + 0.32 * strength : 1,
        extraHeat: heat * strength * (link ? 0.18 : 0.28),
      };
    }

    function center(car, anchor) {
      const [x, y] = modCenter(car, 'body', anchor.r, anchor.c);
      return { x, y };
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

    function visit(car, visitor) {
      for (const weapon of car.weapons) {
        const path = feed(car, weapon);
        if (path) visitor(pathPose(car, weapon, path));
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
    function explosion(car, part, base) {
      const cell = part.cell;
      const furnace = isFurnace(cell.id) && !(cell.quench > 0);
      if (!furnace && cell.id !== 'rocket_rack') return base;
      const degrees = temperature(car);
      if (degrees < flashStart) return base;
      const strength = 0.4 + 0.6 * clampUnit((degrees - flashStart) / (boilLimit - flashStart));
      const damage = base * (1 + 0.7 * strength);
      emit('steam', {
        action: 'flash', unit: car.unitId, p: car.side === 'p', facing: car.facing,
        ...center(car, part), strength, base, damage,
      });
      return damage;
    }

    // 水量按全车共用。先扣除完好容量，仅本件挤出的水可以浇到邻炉，后续脱落的容量不归本次。
    // 库存由 refresh 统一截断，不记成主动散热的耗水。冷却按升温 12℃ 的水吸热，单次至多降 14℃。
    function spill(car, part) {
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
        const furnace = isFurnace(cell.id);
        if (!furnace && !quenched) continue;
        if (furnace && seconds > 0) cell.quench = Math.max(seconds, cell.quench || 0);
        targets.push(center(car, neighbor));
      }
      if (!targets.length) return;
      const absorbed = Math.min(car.heat, 14 * car.heatCapacity, litres * 4.18 * 12);
      car.heat -= absorbed;
      emit('steam', {
        action: 'spill', unit: car.unitId, p: car.side === 'p', facing: car.facing,
        ...center(car, part), strength, litres, seconds, targets, cooled: absorbed / car.heatCapacity,
      });
    }

    return Object.freeze({ feed, visit, discharge, takeThrust, explosion, spill });
  }

  return Object.freeze({ create });
})();
