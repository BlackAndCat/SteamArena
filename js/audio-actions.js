// 正式对局和试听台共用动作映射。状态只保存在本次对局的闭包，不写战斗对象或参与规则随机序列。
(() => {
  'use strict';
  const watchers = new Map();
  // 进场、独立起势、存活受击、解体。只有收到对应实物或动作时才取音，不借别的兵种代演。
  const units = {
    soldier:      ['march', 'cock', 'tin-hit', 'tin-break'],
    barrel:       ['axle', 'rush', 'tin-hit', 'burst'],
    sentry:       ['axle', 'elevate', 'frame-hit', 'frame-break'],
    crawler:      ['skitter', 'grip', 'tin-hit', 'tin-break'],
    mortar_cart:  ['axle', 'elevate', 'frame-hit', 'frame-break'],
    steam_imp:    ['valve', 'prime', 'tank-hit', 'tank-break'],
    supply_cart:  ['axle', null, 'tank-hit', 'tank-break'],
    flank_spider: ['skitter', 'spider-warn', 'tin-hit', 'spider-blast'],
    cauldron:     ['pot-roll', 'pot-load', 'pot-hit', 'pot-break'],
    gyro_drone:   ['wing', 'rack', 'frame-hit', 'wing-break'],
    paratroop_pod:['canopy', null, 'tin-hit', 'wing-break'],
    sapper_hound: ['skitter', 'mine-prep', 'tin-hit', 'tin-break'],
    bulwark:      ['pot-roll', 'bulwark', 'pot-hit', 'pot-break'],
    marshal:      ['march', 'marshal', 'tin-hit', 'tin-break'],
    miner:        ['skitter', 'miner', 'frame-hit', 'frame-break'],
    roller:       ['axle', 'roller', 'frame-hit', 'burst'],
    zeppelin:     ['wing', 'zeppelin', 'frame-hit', 'wing-break'],
    tender:       ['axle', 'tender', 'tank-hit', 'tank-break'],
    lancer:       ['axle', 'lancer', 'frame-hit', 'frame-break'],
  };
  const armor = new Set(['plate', 'armor', 'armor_heavy', 'slope_armor', 'buffer_armor']);
  const attacks = { soldier: 'shot', strafe: 'shot', sentry: 'round', mortar: 'lob', drop: 'lob',
    crawler: 'claw', steamjet: 'heat', barrel: 'wave', flank_spider: 'wave', mine: 'wave',
    cauldron: 'shove', bulwark: 'shove', marshal: 'shot', miner: 'wave', roller: 'wave', zeppelin: 'lob', lancer: 'lance' };
  const mobNames = [...new Set([...Object.values(units).flat().filter(Boolean),
    ...Object.values(attacks).map(x => 'armor-' + x), 'mine-lay', 'pot-touch', 'pot-deflect', 'pot-rim',
    'pot-breach', 'pod-land', 'wing-crash', 'crush', 'mob-land', 'spider-debris', 'pot-land', 'mob-water'])].map(x => 'mob.' + x);
  SA.AudioActions = function (b, pan, preview = false) {
    const audio = SA.Audio;
    const feet = new WeakMap(), cars = new WeakMap(), fragments = new WeakMap(), landed = new WeakSet();
    const pots = new WeakMap(), shots = new WeakMap(), wet = new WeakSet();
    const arrivals = new WeakSet(), travel = new WeakMap(), warnings = new Map(), jets = new Map();
    let breach;
    let job, phase, order, orderActive, lane = 0;
    const names = [
      'blast.near', 'blast.middle', 'blast.far', 'blast.exit', 'blast.shield', 'fragment.split',
      'ice.shard', 'ice.crack', 'ice.collapse', 'splash.column', 'splash.sink', 'splash.entry',
      'cover.crate', 'cover.glass', 'cover.rail', 'cover.masonry',
      'quad.step', 'quad.load', 'quad.slide', 'quad.rock', 'quad.break', 'quad.reset',
      'crew.out', 'crew.repair', 'crew.pin', 'crew.recall', 'crew.back', 'convoy.order', 'convoy.merge',
      'jet.open', 'jet.flow', 'jet.close', 'jet.ground',
      'war.weapon.mine', 'war.hit.armor-heavy', 'war.break.armor', 'war.wreck.collapse',
    ];
    // 工坊只在静态示例挂载前等待专用声音，避免换包后留下无关的战场预热。
    if (!preview) {
      if (b.mobSystem) audio.load(mobNames, true);
      audio.load(names, true);
    }
    const heard = new Map();
    function sound(name, x, vol = 1, source, priority = 2, gap = 0, pitch) {
      if (b.done || b.watching || b.ending) return;
      if (gap && b.t - (heard.get(name) ?? -Infinity) < gap) return;
      if (gap) heard.set(name, b.t);
      return audio.play(name, { x: pan(x), vol, source, priority, pitch });
    }
    // 进入已结算的出口、拦截、引爆与抵车分支后才取值。只有 detonate 真正起爆才发一次主声。
    function contact(kind, object, detail) {
      if (kind === 'pot') {
        const previous = pots.get(object);
        if (previous == null || b.t - previous > .05) {
          sound('mob.pot-touch', object.x, .8, object.id);
          if (detail > 0) sound('mob.pot-load', object.x, .72, object.id);
        }
        pots.set(object, b.t);
      } else if (kind === 'water') {
        // 上一积分点仍在水面上方，且本段第一次穿入。落水、整车沉没和喷口水束各自独立。
        if (wet.has(object) || !['bullet', 'shell'].includes(object.weapon.proj)) return;
        const surface = b.ter.works.water.surfaceAt(object.x);
        if (surface != null && detail < surface && object.y >= surface) {
          wet.add(object);
          sound('splash.entry', object.x, 1, object.strike);
        }
      } else if (kind === 'grip') {
        if (b.t - (pots.get(object) ?? -Infinity) > .05) sound('mob.grip', object.x, .7, object.id);
        pots.set(object, b.t);
      } else if (kind === 'blast') {
        // 官方示例自带爆炸槽由原画笔播放一次，不再加一个同位置的通用爆心。
        if (breach && breach === object.strike) breach = null;
        else if (!object.fragment && !b.opening?.fired && !(preview && SA.PartVariants.view(object.weaponCell)?.sounds?.explode)) {
          const distance = Math.abs(object.x - b.p.pivX);
          const stop = distance < 250 ? 'blast.near' : distance < 650 ? 'blast.middle' : 'blast.far';
          sound(shots.get(object) || stop, object.x, object.from === b.p ? 1 : .78, object.strike, 3);
        }
        shots.delete(object);
      } else if (kind === 'shield') shots.set(object, 'blast.shield');
      else if (kind === 'exit' && !detail && !shots.has(object)) shots.set(object, 'blast.exit');
    }
    watchers.set(b, contact);
    SA.AudioContact ||= (battle, kind, object, detail) => watchers.get(battle)?.(kind, object, detail);

    // 分段场逐只脚从离地到承重。旧场与画笔用同一有符号行程和对角步相，暂停、反向与断节不重置相位。
    function quad(s) {
      const old = cars.get(s) || {}, x = s.pivX, id = s.unitId ?? (s === b.p ? 'p' : 'e');
      const near = s === b.p ? 1 : .55;
      const able = !s.dead && !s.thrown && !s.airDuration && !s.airHeight && !s.support?.air && !s.tippedSpan &&
        !s.submerged && s.speed > 0 && s.driveAvailableKw > 0 && s.speedMul > 0;
      const moving = able && Math.abs(s.vx) > 1 && old.x != null && Math.abs(s.x - old.x) > .001;
      const supported = s.runningGear?.feet;
      let step = false, reset = false, weight = 0;
      if (supported?.length) {
        for (const p of supported) {
          const before = feet.get(p), down = !p.air && !p.swing && !p.wait && p.load > 0;
          if (before && down && !before.down && before.lifted) {
            if (before.reset) reset = true;
            else step = true;
            weight = Math.max(weight, p.load);
          }
          const state = before || {};
          state.down = down;
          state.reset = !down && (p.wait || s.runningGear.step?.lower || state.reset);
          state.lifted = !down && (moving && (p.swing || p.wait) || state.lifted);
          feet.set(p, state);
        }
      } else {
        const drive = s.anim?.drive;
        if (drive && s.floorContacts?.length !== 0) {
          const pose = SA.Dyn.quadStep(drive.distance, drive.liftScale);
          const pair = (pose.nearFront.lift > .01 ? 1 : 0) | (pose.nearRear.lift > .01 ? 2 : 0);
          step = !!(old.pair && pair && pair !== old.pair);
          old.pair = pair;
        }
      }
      // 刹停后的最后半步确实由求解器收回；只允许此前实际行驶中抬起的脚报一次复位。
      if (able && (moving && step || reset)) {
        const heavy = weight > .58 || Math.abs(s.kw) > .09 || s.loadKg > .84 * s.load;
        sound(reset ? 'quad.reset' : heavy ? 'quad.load' : 'quad.step', x, near, id, 1);
      }
      const slip = moving && (Math.abs(s.roadSlip) > 1 || Math.abs(s.kw) > .12 && s.vx * s.kw > 0 && s.dir * s.vx <= 0);
      if (slip && !old.slip) sound('quad.slide', x, near, id, 1);
      const rock = able && s.dir && s.rockBrace?.p;
      if (rock && rock !== old.rock) sound('quad.rock', x, near, id);
      old.rock = rock; old.slip = slip; old.x = s.x;
      cars.set(s, old);
    }
    // 画外刷兵不抢近场声部。同一批同类入场只取最近的一台，锅车必须实际滚动过。
    function arrivalsTick() {
      let batch;
      for (const m of b.mobs) {
        if (m.dead || m.withdraw || m.falling || !units[m.kind]) continue;
        const [entry] = units[m.kind];
        if (arrivals.has(m) && m.kind !== 'barrel') continue;
        const x = travel.get(m);
        if (x === null) continue; // 已经进入过冲刺的滚桶不再重报。
        if (entry === 'pot-roll' || m.kind === 'barrel') travel.set(m, m.x);
        if (b.cam && (m.x < b.cam.x || m.x > b.cam.x + b.cam.w || m.y < b.cam.y || m.y - m.h > b.cam.y + b.cam.h)) continue;
        if (entry === 'pot-roll' && (x == null || x === m.x || !m.vx || m.airborne)) continue;
        const rush = m.kind === 'barrel' && arrivals.has(m);
        if (rush && (!(m.dir * (m.x - x) > 0) || Math.abs(m.x - b.p.pivX) >= Math.abs(x - b.p.pivX))) continue;
        if (rush) travel.set(m, null);
        else arrivals.add(m);
        batch ||= new Map();
        const name = rush ? 'rush' : entry, other = batch.get(name);
        if (!other || Math.abs(m.x - b.p.pivX) < Math.abs(other.x - b.p.pivX)) batch.set(name, m);
      }
      if (batch) for (const [key, m] of batch) sound('mob.' + key, m.x, key === 'pot-roll' ? .88 : .56, m.id, 1);
    }
    function tick(vehicles) {
      if (b.watching || b.ending || b.done) return;
      if (b.mobs?.length && !b.gauntlet?.quiet) arrivalsTick();
      for (const s of vehicles) if (s?.chassisId === 'quad') quad(s);
      // 等待出舱和等待执行都无声。只认座位、真实补销和实际并道，撤回不冒充修复成功。
      const p = b.p, next = p.repair;
      if (!p.dead && next?.cab && (next !== job || next.phase !== phase)) {
        if (next.phase === 'out') sound('crew.out', p.pivX);
        if (next.phase === 'work') sound('crew.repair', p.pivX);
        if (next.phase === 'back') sound(p.relinked?.has(next.target.cell) ? 'crew.pin' : 'crew.recall', p.pivX);
      }
      if (!p.dead && !next && phase === 'back') sound('crew.back', p.pivX);
      job = next; phase = next?.phase;
      const state = b.convoy, wing = b.wingman;
      if (!state || !wing || wing.dead || p.dead) return;
      if (state.order !== order) { order = state.order; orderActive = false; }
      if (order && !orderActive && ['approach', 'passing', 'merging'].includes(order.phase)) {
        sound('convoy.order', wing.pivX); orderActive = true;
      }
      if (order && lane > 0 && state.lane === 0) sound('convoy.merge', wing.pivX);
      lane = state.lane;
    }
    // 官方示例没有标准战场的运动观察器。只给越过近端和转入下落的母弹一次通过声。
    const passed = new WeakSet();
    function flight() {
      for (const sh of b.shots || []) {
        if (sh.done || sh.fragment || sh.delay > 0 || passed.has(sh)) continue;
        const view = SA.PartVariants.view(sh.weaponCell);
        if (!view || view.sounds?.flight || !SA.AudioLab.examples.has(view.media)) continue;
        const drop = sh.weapon.arc === 'high';
        if (drop ? sh.vy < 100 : Math.abs(sh.x - sh.originX) < 125) continue;
        passed.add(sh);
        sound(drop ? 'war.flight.drop' : sh.weaponCell.id === 'cannon_heavy' ? 'war.flight.heavy' : 'war.flight.pass',
          sh.x, .72, sh.from.unitId ?? sh.from.side, 1);
      }
    }
    // 受体、实扣与来弹都来自这一次结算。哨弹与轻弹同帧命中同一格时仍各自保留身份。
    function armorSound(d) {
      if (!d.p || d.source !== 'mob' || !(d.damage > 0) || !armor.has(d.id)) return;
      const attack = attacks[d.incoming];
      if (attack) sound('mob.armor-' + attack, d.x, attack === 'heat' ? .72 : 1, d.unit);
    }
    function mob(d) {
      const { action, kind, id, x } = d;
      if (action === 'impact') return !!attacks[kind] && armor.has(d.damaged);
      const spec = units[kind];
      if (!spec) return false;
      if (action === 'warn' || action === 'prepare') {
        if (spec[1]) {
          warnings.get(id)?.stop?.();
          warnings.set(id, sound('mob.' + spec[1], x, .92, id));
        }
      } else if (action === 'lay') sound('mob.mine-lay', x, .92, id);
      else if (action === 'mine') sound('mob.burst', x, .8, id);
      else if (action === 'land') sound('mob.pod-land', x, 1, id);
      else if (action === 'crash') sound(kind === 'paratroop_pod' ? 'mob.mob-land' : 'mob.wing-crash', x, .86, id);
      else if (action === 'fire') {
        if (d.style === 'drop') sound('war.weapon.mine', x, .68);
        if (d.style === 'steamjet') {
          if (b.t - (jets.get(id) ?? -Infinity) > .32) sound('mob.prime', x, .72, id);
          jets.set(id, b.t);
        }
        return false;
      } else if (action === 'hit') {
        if (d.cause !== 'blast') sound('mob.' + (d.deflect ? 'pot-deflect' : spec[2]), d.hitX ?? x,
          d.deflect ? .78 : .43, id, 1, d.deflect ? .1 : .075, d.deflect ? 1.14 : 1);
      } else if (action === 'death') {
        warnings.get(id)?.stop?.();
        warnings.delete(id);
        jets.delete(id);
        if (d.critical) {
          // 灌口会锁住该发，整组已有爆心。同帧其他炮弹和先前贯穿的兵都不受影响。
          breach = d.strike;
          sound(d.strike ? 'mob.pot-breach' : 'mob.pot-rim', x, 1, d.strike ?? id, 3);
        } else if (kind === 'flank_spider' || kind === 'barrel') sound('mob.' + spec[3], x, 1, id, 3);
        else if (d.cause === 'crush') sound('mob.crush', x, .66, 'crush', 1, .115);
        else sound('mob.' + spec[3], x, .43, id, 1);
      } else return false;
      return true;
    }
    function event(type, d) {
      if (preview && type === 'break' && (d.id === 'boiler' || d.id === 'water')) {
        const cell = (d.p ? b.p : b.e).v[d.layer]?.[d.r]?.[d.c];
        if (SA.PartVariants.idOf(cell)) sound(d.id === 'water' ? 'war.break.water' : 'war.break.pressure', d.x);
      }
      if (type === 'reaction' && d.kind === 'split' && d.count > 0 && !d.fragment) sound('fragment.split', d.x);
      if (type === 'break' && d.id === 'quad') sound('quad.break', d.x, 1, d.unit ?? d.p);
      if (type === 'boss_shield_hit') sound('war.hit.armor-heavy', d.x);
      if (type === 'boss_shield_break') sound('war.break.armor', d.x);
      if (type === 'boss_collapse') sound('war.wreck.collapse', d.x);
      if (type === 'hit') armorSound(d);
      if (type === 'mob') return mob(d);
      if (type === 'impact' && d.mobHit && d.big && !units[d.mobKind]) sound('shell.mob', d.x, d.through ? .78 : 1, d.strike);
      if (type === 'impact' && !d.car && !d.mobHit && !d.crate && (!d.terrain || d.terrain === 'ground') &&
          (d.w === 'flamer' || d.w === 'steamjet'))
        sound('jet.ground', d.x, .7, d.unit ?? d.p, 1);
    }
    // 每次散架只取第一件真的落地或入水的片件。被粒子预算提前淘汰的碎片不会补响。
    function pieces(data, part) {
      return (...args) => {
        const col = args[6];
        if (col?.piece && !col.still) fragments.set(col, data);
        part(...args);
      };
    }
    function land(p, water) {
      const data = fragments.get(p.col);
      if (!data || landed.has(data)) return;
      landed.add(data);
      if (data.action === 'crash' || data.action === 'land') return;
      const name = water ? 'mob.mob-water' : data.kind === 'flank_spider' ? 'mob.spider-debris'
        : data.kind === 'cauldron' || data.kind === 'bulwark' ? 'mob.pot-land' : 'mob.mob-land';
      sound(name, p.x, .86, undefined, 1);
    }
    return { tick, event, flight, pieces, land, dispose() { watchers.delete(b); if (!watchers.size) delete SA.AudioContact; } };
  };
})();
