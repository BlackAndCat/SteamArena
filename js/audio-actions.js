// 真实动作补层。状态只保存在本次试听的闭包，既不写战斗对象，也不参与规则或随机序列。
(() => {
  'use strict';
  const watchers = new Map();
  SA.AudioActions = function (b, pan, preview = false) {
    const audio = SA.Audio;
    const feet = new WeakMap(), cars = new WeakMap(), fragments = new WeakMap(), landed = new WeakSet();
    const pots = new WeakMap(), shots = new WeakMap();
    let job, phase, order, orderActive, lane = 0;
    const names = [
      'blast.stop', 'blast.exit', 'blast.shield', 'shell.mob', 'spider.blast', 'spider.debris',
      'mob.land', 'mob.water', 'pot.rim', 'pot.land', 'pot.contact', 'pod.land', 'fragment.split',
      'quad.step', 'quad.load', 'quad.slide', 'quad.rock', 'quad.break', 'quad.reset',
      'crew.out', 'crew.repair', 'crew.pin', 'crew.recall', 'crew.back', 'convoy.order', 'convoy.merge',
      'jet.open', 'jet.flow', 'jet.close', 'jet.ground',
      'war.weapon.mine', 'war.hit.armor-heavy', 'war.break.armor', 'war.wreck.collapse',
    ];
    // 工坊只在静态示例挂载前等待专用声音，避免换包后留下无关的战场预热。
    if (!preview) audio.load(names);
    function sound(name, x, vol = 1, source, priority = 2) {
      if (b.done || b.watching || b.ending) return;
      return audio.play(name, { x: pan(x), vol, source, priority });
    }
    // 进入已结算的出口、拦截、引爆与抵车分支后才取值。只有 detonate 真正起爆才发一次主声。
    function contact(kind, object, blocked) {
      if (kind === 'pot') {
        const previous = pots.get(object);
        if (previous == null || b.t - previous > .05) sound('pot.contact', object.x, .8, object.id);
        pots.set(object, b.t);
      } else if (kind === 'blast') {
        // 官方示例自带爆炸槽由原画笔播放一次，不再加一个同位置的通用爆心。
        if (!object.fragment && !b.opening?.fired && !(preview && SA.PartVariants.view(object.weaponCell)?.sounds?.explode))
          sound(shots.get(object) || 'blast.stop', object.x, object.from === b.p ? 1 : .78, object.strike, 3);
        shots.delete(object);
      } else if (kind === 'shield') shots.set(object, 'blast.shield');
      else if (kind === 'exit' && !blocked && !shots.has(object)) shots.set(object, 'blast.exit');
    }
    watchers.set(b, contact);
    SA.AudioContact ||= (battle, kind, object, blocked) => watchers.get(battle)?.(kind, object, blocked);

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
    function tick(vehicles) {
      if (b.watching || b.ending || b.done) return;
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
      if (type === 'mob') {
        if (d.action === 'land' && d.kind === 'paratroop_pod') sound('pod.land', d.x);
        if (d.action === 'death' && d.kind === 'flank_spider') sound('spider.blast', d.x, 1, d.id, 3);
        if (d.action === 'death' && d.kind === 'cauldron' && d.critical) sound('pot.rim', d.x);
        if (d.action === 'fire' && d.style === 'drop') sound('war.weapon.mine', d.x, .68);
      }
      if (type === 'impact' && d.mobHit && d.big) sound('shell.mob', d.x, d.through ? .78 : 1, d.strike);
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
      const name = water ? 'mob.water' : data.kind === 'flank_spider' ? 'spider.debris'
        : data.kind === 'cauldron' ? 'pot.land' : 'mob.land';
      sound(name, p.x, .86, undefined, 1);
    }
    return { tick, event, flight, pieces, land, dispose() { watchers.delete(b); if (!watchers.size) delete SA.AudioContact; } };
  };
})();
