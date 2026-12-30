// 废墟散件与硬岩回归。只用正式图纸、真实驾驶和弹道入口，不写浏览器存档。
// 运行 node tools/terrain-rubble-check.js。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { pair } = require('./terrain-arena-check');
const env = lab(), { SA, start, debug: d, rig, api, g } = env;
const dt = 1 / 60;
const fields = ['salient', 'retort', 'ford', 'karst', 'escarpment', 'spur', 'logging'];

// 只控制油门并搬开另一辆车，接地、俯仰、车头与脚轮的位置全部由正式循环计算。
function drive(field, quad, dir, select) {
  const v = rig(quad), b = start(field, v, v), s = dir > 0 ? b.p : b.e;
  const p = select(b.ter), x = (p.x0 + p.x1) / 2;
  d.place(s.side === 'p' ? 'e' : 'p', dir > 0 ? b.bounds.right - 52 : b.bounds.left + 52);
  d.place(s.side, x - dir * 120);
  b.replayDriver = car => { car.dir = car === s ? dir : 0; };
  return { b, s, p, x };
}
function shot(p, dir = 1) {
  const y = p.y0 + Math.min(7, (p.y1 - p.y0) / 2);
  return d.sweep(dir > 0 ? p.x0 - 0.1 : p.x1 + 0.1, y, dir > 0 ? p.x1 : p.x0, y, 0);
}
function clear(b, p) {
  const before = b.ter.works.remnants.length;
  for (let i = 0; i < 12 && p.hp > 0; i++) {
    const hit = shot(p);
    assert.equal(hit?.result.cover, p, '重炮须命中待清除的实际截面');
    b.ter.works.impact(b.p, 'cannon_heavy', hit);
  }
  assert.equal(p.hp, 0, '重炮未能清掉硬块');
  assert(!b.ter.solids.includes(p), '清除后仍保留挡弹截面');
  assert.notEqual(shot(p)?.result.cover, p, '破口被原截面二次挡弹');
  assert(b.ter.works.remnants.length > before, '清除后未留下地面残片');
}

// 两块硬岩的顶端比脚下窄。炮弹应能从两边擦过削掉的肩部，随后才碰到实际石面。
function brokenEdges() {
  const b = start('escarpment', rig(false), rig(false));
  for (const p of b.ter.works.rocks) {
    const y = p.y0 + 2.1;
    for (const dir of [1, -1]) {
      const edge = dir > 0 ? p.x0 : p.x1;
      for (const r of [0, 1, 3]) {
        const outside = d.sweep(edge - dir * 4, y, edge + dir * 5, y, r);
        assert(!outside, '弹丸在空白岩肩提前命中 ' + p.key);
        const real = d.sweep(edge - dir * 4, y, dir > 0 ? p.x1 : p.x0, y, r);
        assert.equal(real?.result.cover, p, '穿过岩肩后未打中岩冠');
        assert((real.x - edge) * dir > 5, '弹着仍在空白肩部');
      }
    }
  }
  // 高炮前端比履带多伸出一格。先探入岩冠外的缺口，再由炮座下沿抵住石面。
  const v = SA.V.fromCells('', [[10, 6, 'track'], [10, 8, 'track'], [8, 6, 'boiler'], [8, 8, 'boiler_s'],
    [7, 6, 'helmet'], [6, 8, 'cannon_heavy']].map(c => [0, ...c, SA.buyMt(c[2])]));
  assert(SA.V.stats(v).canDeploy);
  const run = start('escarpment', v, v), p = run.ter.works.rocks[0];
  d.place('p', p.x0 - 150);
  let dir = 1;
  run.replayDriver = s => { s.dir = s === run.p ? dir : 0; };
  d.step(3.5);
  const slot = run.p.weapons[0], gun = api.modBox(run.p, slot.r, slot.c, slot.cell.id);
  const stop = d.sweep(p.x0 - 1, gun.y1 - 0.01, p.x1, gun.y1 - 0.01, 0);
  assert(stop.x > p.x0 + 1 && Math.abs(stop.x - gun.x1) < 1, '高炮车被空白岩肩挡住');
  dir = -1;
  d.step(1.5);
  assert(api.frontEdge(run.p) < p.x0 - 10 && p.hp === p.max, '高炮碰岩后无法撤回');
}

// 七场都实测履带、四足的双向碾压。选取场边散簇，避免把既有高墙的拦车当作碎料失败。
function crushing() {
  let noseOnly = 0;
  const records = [];
  for (const field of fields) for (const quad of [false, true]) for (const dir of [1, -1]) {
    const { b, s, p, x } = drive(field, quad, dir, ter => {
      const loose = ter.solids.filter(p => p.loose);
      assert(loose.length, field + ' 缺少可碾散件');
      // 断崖取最低一簇，其他场取首簇。原图纸顺序就是该簇的固定标识，不临时搬走障碍。
      return field === 'escarpment' ? loose.at(-2) : field === 'logging' ? loose.at(-3) : loose[0];
    });
    assert(Array.isArray(b.ter.works.remnants), field + ' 未挂接残片状态');
    const hp = p.hp, before = b.ter.works.remnants.length;
    let broken = false;
    for (let i = 0; i < 720 && !b.done; i++) {
      const contacts = (s.support?.points || s.floorContacts || []).filter(q => q.load);
      const reached = contacts.some(q => q.x + (q.spec?.r ?? 4) > p.x0 && q.x - (q.spec?.r ?? 4) < p.x1);
      if (!reached && (api.frontEdge(s) - (dir > 0 ? p.x0 : p.x1)) * dir > 0) {
        noseOnly++;
        assert.equal(p.hp, hp, field + ' 车头经过而脚轮未到就压碎');
      }
      d.step(dt);
      if (!p.hp) {
        assert(s.support.points.some(q => q.load > 0 && !q.swing && !q.air &&
          q.x + (q.spec?.r ?? 4) > p.x0 && q.x - (q.spec?.r ?? 4) < p.x1), field + ' 脚轮尚未落压就提前破碎');
        broken = true; break;
      }
    }
    assert(broken && !s.dead, field + ' 未完成真实碾压 ' + JSON.stringify({ quad, dir, x, car: s.pivX, hp: p.hp }));
    assert(!b.ter.solids.includes(p), field + ' 碾碎后仍挡弹');
    assert.notEqual(shot(p, dir)?.result.cover, p, field + ' 碾碎后射线仍命中原散件');
    assert(b.ter.works.remnants.length > before, field + ' 碾碎后没有落地残片');
    records.push([field, quad, dir]);
  }
  assert(noseOnly > 0, '未覆盖车头已过、实际脚轮尚未碰到的阶段');
  return records.length;
}

// 两块断崖硬核都不能靠持续给油磨掉；炮击清开后原车须继续驶过，共八组方向与底盘组合。
function hardRock() {
  for (const index of [0, 1]) for (const quad of [false, true]) for (const dir of [1, -1]) {
    const { b, s, p, x } = drive('escarpment', quad, dir, t => {
      const pieces = t.solids.filter(p => p.strikeOnly);
      assert.equal(pieces.length, 2, '断崖须保留两块独立硬核');
      return pieces[index];
    });
    const hp = p.hp;
    d.step(3);
    assert.equal(p.hp, hp, '普通车持续顶推磨掉硬岩');
    assert((s.pivX - x) * dir < 0, '车辆穿过尚未打掉的硬岩');
    clear(b, p);
    for (let i = 0; i < 600 && (s.pivX - x) * dir < 90 && !b.done; i++) d.step(dt);
    assert((s.pivX - x) * dir >= 90 && !s.dead, '硬岩清除后仍然堵车');
  }
}

// 保留正式双 AI 的驾驶、瞄准与装填。固定低位机枪和直射加迫击炮两组，防止硬核堵成隔墙僵持。
function aiOpening() {
  const records = [], simulate = SA.Battle.simulate;
  for (const i of [0, 2]) {
    const approach = [false, false];
    let dealt = [0, 0], result;
    // 模拟结束会还原原来的调试战局，必须在正式模拟步中留取双方实伤，不能读结束后的 debug.B。
    SA.Battle.simulate = options => simulate({ ...options, onStep(state) {
      dealt = [state.p.dealt, state.e.dealt];
      // 硬射程不足时，两辆单机枪车都应在驶近过程中实际开火，且不能隔着半张图先伤车。
      if (!i) for (const [j, s] of [state.p, state.e].entries()) {
        const rock = state.ter.works.rocks[j];
        if (rock.hp > 0 && s.events.fire && (j ? -s.vx : s.vx) > 20 && s.coverMove?.rock === rock) approach[j] = true;
      }
      options.onStep?.(state);
    } });
    try { result = pair(env, 'escarpment', false, false, i, false); }
    finally { SA.Battle.simulate = simulate; }
    if (!i) {
      assert.deepEqual(approach, [true, true], '机枪车停稳后才开始清障');
      assert(result.first > 5 && result.first < 18, '机枪远端越界或清障后接敌过晚');
    }
    assert(dealt.every(damage => damage > 0),
      '断崖双 AI 未双方造成实车伤害 ' + JSON.stringify({ i, dealt, result }));
    assert.deepEqual(result.stalls, [], '断崖双 AI 出现长期遮挡 ' + JSON.stringify(result));
    records.push({ ...result, dealt });
  }
  return records;
}

// 纯近战贴着岩壁出发，左右都要先倒车蓄力再用车头武器破岩。高抛和短程武器各用自己的弹道开路。
function specialistOpening() {
  const ranged = ['harpoon', 'water_cannon', 'flamer', 'steamjet'];
  for (const quad of [false, true]) for (const id of quad ? ranged : ['spike', 'piston', 'bucket', 'mortar', ...ranged]) {
    const melee = ['spike', 'piston', 'bucket'].includes(id);
    const cells = melee
      ? [[10, 6, 'track'], [10, 8, 'track'], [8, 6, 'boiler'], [7, 6, 'helmet'], [9, 8, 'tank_s']]
      : id === 'mortar'
      ? [[10, 4, 'track'], [10, 6, 'track'], [10, 8, 'track'], [10, 10, 'track'],
        [8, 4, 'water'], [8, 6, 'boiler'], [8, 8, 'boiler_s'], [7, 6, 'helmet'], [6, 8, id]]
      : [...(quad ? [[10, 6, 'quad']] : [[10, 6, 'track'], [10, 8, 'track']]),
        [8, 6, 'boiler'], [9, 8, 'helmet'], [7, 6, id]];
    // 按正式购买材质装配，防止把喷火器在入场时转成同一槽位的蒸汽喷口。
    const v = SA.V.fromCells('', cells.map(c => [0, ...c, ranged.includes(id) ? SA.buyMt(c[2]) : 2]));
    if (melee) SA.V.place(v, id, 10, 10, SA.buyMt(id));
    assert(SA.V.stats(v).canDeploy, id + ' 检验车无法部署');
    let rocks, opened = false;
    const ready = [false, false];
    SA.Battle.simulate({ terrain: 'escarpment', seed: 923428765, p: v, e: v, pStyle: 'rush', eStyle: 'rush', dt,
      onStep(b) {
        if (!rocks) {
          rocks = b.ter.works.rocks;
          for (const [i, s] of [b.p, b.e].entries()) {
            const p = rocks[i], dir = i ? -1 : 1;
            if (!melee) assert.equal(s.weapons[0].cell.id, id, '检验车武器在入场时发生替换');
            const x = melee ? s.pivX + (i ? p.x1 : p.x0) - api.frontEdge(s) - dir * 0.1
              : (p.x0 + p.x1) / 2 - dir * 180;
            d.place(s.side, x);
          }
        }
        for (const [i, s] of [b.p, b.e].entries()) {
          ready[i] ||= melee ? s.vx * (i ? 1 : -1) > SA.K.BATTLE.RAM_SPEED_THRESHOLD : s.events.fire > 0;
          if (!ready[i] && melee) assert.equal(rocks[i].hp, rocks[i].max, id + ' 静止顶推造成了伤害');
        }
        opened = rocks.every(p => !p.hp);
        if (opened || b.t >= (melee ? 9 : 40)) b.done = true;
      } });
    assert(ready.every(Boolean) && opened, id + ' 未能从两侧独立蓄力或开炮清除硬岩');
  }
}

// 东坡四节履带的长前悬使水炮难以压到近处的岩肩。西车没有武器，不能隔空代为清障。
function eastSlope() {
  const base = [[10, 4, 'track'], [10, 6, 'track'], [10, 8, 'track'], [10, 10, 'track'],
    [8, 4, 'water'], [8, 6, 'boiler'], [8, 8, 'boiler_s'], [7, 6, 'helmet']];
  const build = cells => SA.V.fromCells('', cells.map(c => [0, ...c, SA.buyMt(c[2])]));
  for (const id of ['water_cannon', 'flamer', 'steamjet', 'spike', 'piston', 'bucket']) {
    const melee = ['spike', 'piston', 'bucket'].includes(id);
    const p = build(base), e = build(melee ? base : [...base, [7, 8, id]]);
    if (melee) SA.V.place(e, id, 10, 12, SA.buyMt(id));
    assert(SA.V.stats(p).canDeploy && SA.V.stats(e).canDeploy);
    let rock, fire, backed = false;
    SA.Battle.simulate({ terrain: 'escarpment', seed: 923428765, p, e, pStyle: 'rush', eStyle: 'rush', dt,
      onStep(b) {
        if (!rock) {
          if (melee) assert(b.e.rams);
          else assert.equal(b.e.weapons[0].cell.id, id);
          rock = b.ter.works.rocks[1];
          // 斜坡上车头的平面投影已越过外框，实际撞角还没有接触岩肩。
          d.place('e', (rock.x0 + rock.x1) / 2 + (melee ? 146 : 180));
        }
        backed ||= b.e.vx > SA.K.BATTLE.RAM_SPEED_THRESHOLD;
        fire = b.e.events.fire;
        if (!rock.hp || b.t >= 30) b.done = true;
      } });
    assert((melee ? backed : fire >= 3) && !rock.hp, id + ' 东坡长履带未能完成清障，开火 ' + fire + ' 次');
  }
}

// 试驾不挂回放驾驶，也不开自动扳机。顶住硬岩后只有驾驶员按下反向键才应离开。
function manualDrive() {
  for (const quad of [false, true]) {
    const b = d.startSeeded(SA.CampUI.terrainTrial('escarpment', quad), 48);
    const s = b.p, rock = b.ter.works.rocks[0];
    d.place('p', rock.x0 - 105);
    b.keys.right = true;
    d.step(3);
    assert(!s.isAI && s.dir === 1 && Math.abs(api.frontEdge(s) - rock.x0) < 1, '顶岩时油门被接管');
    const x = s.pivX;
    b.keys.right = false; b.keys.left = true;
    d.step(1.2);
    assert(s.dir === -1 && s.pivX < x - 30, '玩家倒车指令失效');
    assert(!s.events.fire && rock.hp === rock.max, '试驾未扣扳机就自行清障');
  }
}

// 只挡射线的小件不成为新的脚轮支点，林场接上机关系统后仍保留两端转角退路。
function supportAndBounds() {
  for (const quad of [false, true]) {
    const { b, s, p, x } = drive('escarpment', quad, 1, t => t.solids.find(p => p.loose));
    const y = b.ter.at(x);
    d.place(s.side, x);
    assert.equal(b.ter.at(x), y, '松散小件抬高了道路剖面');
    assert((s.support?.points || s.floorContacts || []).some(q => q.load), '实车未接地');
    for (const q of s.support?.points || s.floorContacts || []) if (q.load)
      assert(Math.abs(q.y - b.ter.at(q.x)) < 1e-6, '断崖小件被当作承重平台');
    assert(p.loose);
  }
  for (const quad of [false, true]) for (const side of ['p', 'e']) {
    const b = start('logging', rig(quad), rig(quad)), t = b.ter;
    assert(t.works && Array.isArray(t.works.remnants), '林场未挂接机关');
    assert(t.bounds.left < t.x0 && t.bounds.right > t.x0 + t.len, '林场转角退路丢失');
    const dir = side === 'p' ? -1 : 1, car = b[side], edge = dir < 0 ? b.bounds.left : b.bounds.right;
    b.p.isAI = false; b.keys.left = dir < 0;
    // 从转角内侧最后一根倒木出发，来回各压一次同一处地面。
    const log = t.solids.filter(p => p.loose).sort((a, b) => dir * (b.x0 - a.x0))[0];
    const x = (log.x0 + log.x1) / 2;
    let input = dir;
    d.place(side, x - dir * 90);
    b.replayDriver = s => { s.dir = s === car ? input : 0; };
    for (let i = 0; i < 360 && !b.cam.turn && !b.done; i++) d.step(dt);
    assert(b.cam.turn && car.events.corner === 1, '林场接入机关后未触发真实转角');
    assert(dir < 0 ? b.bounds.left < edge : b.bounds.right > edge, '林场转角未展开场界');
    d.step(1.2);
    assert(!b.cam.turn && b.cam.side === (dir < 0 ? 1 : 3), '林场转角动画未完成');
    assert(!log.hp && t.works.remnants.includes(log), '转角前未碾碎倒木');
    input = -dir; b.keys.left = false; b.keys.right = dir < 0;
    for (let i = 0; i < 600 && (car.pivX - x) * dir > -35 && !b.done; i++) d.step(dt);
    assert((car.pivX - x) * dir <= -35, '未能开回倒木原位');
    assert(!t.solids.includes(log) && t.works.remnants.filter(p => p === log).length === 1, '回驶后倒木或残片重复生成');
  }
}

// 中脊是可通车的不可挖岩床。用真正地表射线验证低炮受阻，再连续重炮检查标高不变。
function bedrock() {
  for (const field of ['spur', 'karst', 'ford']) {
    const b = start(field, rig(false), rig(false)), t = b.ter;
    const bed = t.def.beds.find(p => p.kind === 'bedrock');
    assert(bed, field + ' 缺少硬岩床');
    const x = t.x0 + (bed.l + bed.r) * g / 2, y = t.at(x);
    assert.equal(SA.TerrainDamage.material(t, x), 'bedrock', field + ' 岩床材质错误');
    for (const p of t.solids.slice()) if (p.x0 <= x && p.x1 >= x) clear(b, p);
    const hit = d.sweep(x, y - 6, x, y + 6, 0);
    assert.equal(hit?.result, 'ground', field + ' 岩床未挡地面射线');
    for (let i = 0; i < 12; i++) SA.TerrainDamage.impact(t, 'siege_cannon', x);
    assert.equal(t.at(x), y, field + ' 硬岩床被挖掉');
    if (field !== 'ford') continue;
    for (const n of [11, 23.9, 26.9, 39.2]) assert.equal(t.materialAt(t.x0 + n * g), 'marsh', '涉水滩泥层未拓宽');
    const low = y + 12, ray = d.sweep(x - 200, low, x + 200, low, 0);
    assert.equal(ray?.result, 'ground', '涉水中脊没有挡住低射');
    assert(ray.t > 0 && ray.t < 1, '低射测试起点已在地下，未实际扫过中脊');
    // 原树桩仍由原触发保留；先用正式炮击清开，再单独量中脊的双向通车能力。
    for (const p of t.solids.slice()) if (p.x0 <= x + 120 && p.x1 >= x - 120) clear(b, p);
    for (const quad of [false, true]) for (const dir of [1, -1]) {
      const v = rig(quad), next = start('ford', v, v), car = dir > 0 ? next.p : next.e;
      const bedX = next.ter.x0 + (bed.l + bed.r) * g / 2;
      for (const p of next.ter.solids.slice()) if (p.x0 <= bedX + 120 && p.x1 >= bedX - 120) clear(next, p);
      d.place(car.side === 'p' ? 'e' : 'p', dir > 0 ? next.bounds.right - 70 : next.bounds.left + 70);
      d.place(car.side, bedX - dir * 140);
      next.replayDriver = s => { s.dir = s === car ? dir : 0; };
      for (let i = 0; i < 900 && (car.pivX - bedX) * dir < 140 && !next.done; i++) d.step(dt);
      assert((car.pivX - bedX) * dir >= 140 && !car.dead, '涉水中脊无法通车 ' + JSON.stringify({ quad, dir, x: car.pivX }));
    }
  }
}

// 正式试驾的两端出生点先静置一秒，不能在玩家给油前就压掉碎料或磨损残墙。
function spawning() {
  for (const field of fields) for (const quad of [false, true]) {
    const b = d.startSeeded(SA.CampUI.terrainTrial(field, quad), 48);
    const pieces = b.ter.solids.filter(p => p.tier).map(p => [p, p.hp]);
    b.p.isAI = true; b.replayDriver = s => { s.dir = 0; s.fireHeld = false; };
    d.step(1);
    for (const [p, hp] of pieces) assert.equal(p.hp, hp, field + ' 出生静置自动破坏场景 ' + p.key);
    assert.equal(b.ter.works.remnants.length, 0, field + ' 出生自动生成碎片');
  }
}

spawning();
brokenEdges();
const crushed = crushing();
hardRock();
const ai = aiOpening();
specialistOpening();
eastSlope();
manualDrive();
supportAndBounds();
bedrock();
console.log('七场出生静置、脚轮首触、八组双石顶推与清障、手动驾驶、双 AI 交火、近战与五类远程开路、东坡长履带、残片、林场转角回驶和涉水中脊通过，共 ' + crushed + ' 组碾压');
console.log(JSON.stringify(ai));
