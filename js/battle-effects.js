// 战斗反应只接收校验过的声明、已命中的真实对象和本局能力。没有脚本、媒体、全局计时器或随机数。
// 规则先结清这一发原有的直击和爆风，再依次执行效果。新增子弹从下一固定步起飞。
window.SA = window.SA || {};
SA.BattleEffects = (() => {
  'use strict';

  // 一块装甲只随这次参战的实物消耗。每次装车、重赛、复制蓝图都会拿到独立实物，
  // 不把余量写入零件定义或存档。低于阈值、跳弹、爆风、贯穿余波和烧伤不消耗反应层。
  function intercept(shot, impact, plate, amount, emit) {
    const rule = SA.mod(plate).reactive;
    if (!rule || impact.armor === 'bounce' || amount <= 0 || amount < rule.threshold || !(plate.hp > 0)) return amount;
    const remaining = SA.PartVariants.takeCharge(plate);
    if (remaining === null) return amount;
    const absorbed = Math.min(amount, rule.absorb);
    const event = {
      kind: 'reactive', x: shot.x, y: shot.y, p: shot.to.side === 'p',
      r: impact.r, c: impact.c, absorbed, remaining, fragment: !!shot.fragment,
    };
    emit('reaction', event);
    return amount - absorbed;
  }

  // 一局只有一份持续状态，键是实物而非格子坐标。重击刷新，掉件、复活和换幕都不会继承旧火。
  function create(battle, { damage, impulse, emit }) {
    const fires = new Map();

    function ignite(shot, target, impact, cell, effect) {
      if (!cell || !(cell.hp > 0) || target.dead) return;
      fires.set(cell, {
        target, cell,
        impact: {
          layer: impact.layer, r: impact.r, c: impact.c, zone: impact.zone,
          source: 'burn', sourceId: shot.weaponCell.id,
        },
        source: shot.from, weaponCell: shot.weaponCell,
        duration: effect.duration,
        damageRate: effect.damage * shot.power,
        heatRate: (effect.heat ?? effect.damage) * shot.power,
      });
    }

    function cool(target, amount) {
      for (const [cell, fire] of fires) {
        if (fire.target === target) fires.delete(cell);
      }
      if (target.v) target.heat = Math.max(0, target.heat - amount);
    }

    // 尾步只积算剩余时间。扣血仍过正式的破坏、脱落、殉爆和归因流程，不能直接改格子 hp。
    function step(dt) {
      for (const [cell, fire] of fires) {
        const { target, impact, source, weaponCell } = fire;
        const installed = target.v ? target.v[impact.layer][impact.r][impact.c] === cell : battle.mobs.includes(cell);
        if (!installed || target.dead || cell.hp <= 0) {
          fires.delete(cell);
          continue;
        }
        const elapsed = Math.min(dt, fire.duration);
        const amount = fire.damageRate * elapsed;
        if (target.v) {
          target.heat += fire.heatRate * elapsed;
          if (amount > 0) damage(target, source, impact, amount);
        } else {
          battle.mobSystem.strike(cell, amount, 'burn', { from: source, weaponCell });
        }
        fire.duration -= elapsed;
        if (fire.duration <= 0 || cell.hp <= 0) fires.delete(cell);
      }
    }

    // 分裂按扇区等距展开。落地时改从地面向上弹开，避免碎片全部在同一点再次入土。
    // 不复制母弹的碰撞缓存、累计距离、炮口通道或待发状态，也不把子弹当第二次扣扳机。
    function split(shot, contact, effect) {
      if (shot.fragment) return 0;
      const speed = Math.hypot(shot.vx, shot.vy);
      const sector = effect.spread * Math.PI / 180;
      const center = contact === 'ground' ? -Math.PI / 2 : Math.atan2(shot.vy, shot.vx);
      const intervals = effect.spread === 360 ? effect.count : effect.count - 1;
      let created = 0;
      for (let index = 0; index < effect.count; index++) {
        if (battle.shots.length + battle.fragments.length >= maxInFlight) break;
        const angle = center + sector * (index / intervals - 0.5);
        const vx = speed * Math.cos(angle);
        const vy = speed * Math.sin(angle);
        const fragment = {
          fragment: true, from: shot.from, to: shot.to, targets: shot.targets,
          weapon: shot.weapon, weaponCell: shot.weaponCell, big: shot.big,
          x: shot.x, y: shot.y, originX: shot.x, originY: shot.y,
          vx, vy, g: shot.g, range: shot.range, dmg: shot.dmg * effect.damageScale,
          focusAtFire: shot.focusAtFire,
        };
        if (battle.ter.works?.clock) fragment.clockAt = battle.t;
        battle.fragments.push(fragment);
        created++;
      }
      return created;
    }

    function resolve(shot, contact, cell) {
      const target = contact.mob || (contact.layer && shot.to);
      for (const effect of shot.weapon.effects) {
        const event = { kind: effect.kind, x: shot.x, y: shot.y, fragment: !!shot.fragment };
        switch (effect.kind) {
          case 'burn':
            if (!target || !(cell?.hp > 0)) continue;
            ignite(shot, target, contact, cell, effect);
            break;
          case 'cool':
            if (!target) continue;
            cool(target, effect.amount * shot.power);
            break;
          case 'impulse':
            if (!target || target.dead) continue;
            impulse(target, shot, effect.force * shot.power);
            break;
          case 'split':
            event.count = split(shot, contact, effect);
            if (!event.count) continue;
            break;
          case 'terrain':
            if (!SA.TerrainDamage.sculpt(battle.ter, shot.x, shot.y, effect.radius, effect.depth * shot.power)) continue;
            break;
          default:
            throw new TypeError('未登记的命中效果 ' + effect.kind);
        }
        emit('reaction', event);
      }
    }

    // 画笔只查询这一刻仍被点燃的实物，不能持有或更新持续伤害记录。
    function visitBurning(visit) {
      for (const { target, impact, cell } of fires.values()) {
        if (cell.hp > 0 && !target.dead) visit(target, impact.layer, impact.r, impact.c);
      }
    }
    // 泼水只熄灭真正淋到的实物，不能把同车另一端的持续伤害一并清空。
    function extinguish(cell) {
      return fires.delete(cell);
    }
    return Object.freeze({ step, resolve, visitBurning, extinguish });
  }

  // 只给扩展火力设在途容量，已出膛弹丸和延时连发共用。装填或分裂不能堆出无限等待队列。
  const maxInFlight = 2048;
  return Object.freeze({ create, maxInFlight, intercept });
})();
