// 武器衰减专项回归：仅控制弹道起点，接触、扣血、热雾和地形破坏全部走正式战斗步。
// 运行：node tools/weapon-falloff-check.js。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const env = lab();
const { SA, api, debug, start, part } = env;
const close = (actual, expected, message, eps = 1e-7) =>
  assert(Math.abs(actual - expected) <= eps, `${message}：${actual}，预期 ${expected}`);

// 统一使用低伤害弹和无甲机枪靶，避免击毁、溅射或装甲阈值掩盖距离衰减。
function fixture(id, dir = 1, field = 'flat', chain = false) {
  const make = gun => SA.V.fromCells('', [[10, 6, 'track'], [10, 8, 'track'],
    [8, 6, 'boiler'], [8, 8, 'cockpit'], [7, 7, gun],
    ...(chain ? [[7, 6, gun], [7, 8, gun]] : [])].map(p => [0, ...p, 2]));
  const b = start(field, make('mg_s'), make('mg_s'));
  const side = dir > 0 ? 'p' : 'e', other = dir > 0 ? 'e' : 'p';
  const s = b[side], o = b[other];
  debug.place(side, 640 - dir * 300);
  debug.place(other, 640 + dir * 100);
  const target = part(other, 'mg_s');
  const weapon = { ...SA.MODULES[id] };
  const hits = [], damage = [];
  b.onEvent = (type, data) => {
    if (type === 'impact' && data.car) hits.push(data);
    if (type === 'hit') damage.push(data);
  };
  return { b, s, o, side, other, target, weapon, hits, damage, dir };
}

// 由正式碰撞器求出弹心接触位置；原点可以在很远处，剩余十余像素仍真实积分。
// 这让远距离样本不会夹带途中地形或车身移动，又不在脚本里重写生产衰减公式。
function hitAt(id, distance, dir = 1, field = 'flat', extra = {}, calibrating = false) {
  // 悬挂在前几帧仍会微调车身。先用同种子空弹记录真实接触，再重开完全相同的场景，
  // 只平移计距原点；因此校准不复制碰撞或衰减算法，也不把悬挂位移塞进伤害误差容限。
  const correction = calibrating ? 0 : hitAt(id, distance, dir, field, { ...extra, dmg: 0 }, true).actualDistance - distance;
  const a = fixture(id, dir, field, extra.chain), { b, s, o, target, weapon } = a;
  if (extra.chain) o.v.body[target.r][target.c].hp = 1;
  const [tx, y] = target.xy, radius = weapon.proj === 'shell' ? 3 : 1;
  const x = tx - dir * 70, end = tx + dir * 10;
  const box = api.modBox(o, target.r, target.c, 'mg_s');
  const contact = field === 'flat' ? null : debug.sweep(x, y, end, y, radius, a.other);
  if (field !== 'flat') assert(contact?.result?.layer, `${id} 靶位没有实体接触`);
  let cx = contact ? x + (end - x) * contact.t : dir > 0 ? box.x0 : box.x1;
  // 旧平地按每个子步的弹心离散查格，边线本身可能不在模块内。
  // 按相同的一像素步长查正式 targetAt，定位首次有效接触，不用包围盒边线冒充交点。
  if (!contact) for (let n = 0; n < 8; n++) {
    if (api.targetAt(o, cx, y)) break;
    cx += dir;
  }
  const sh = { from: s, to: o, weapon, weaponCell: { id }, dmg: 8,
    x: cx - dir * 14, y, originX: cx + dir * correction - dir * distance, originY: y,
    vx: dir * 120, vy: 0, g: 0, range: 0, ...extra };
  const heat = o.heat, vx = o.vx, taken = o.taken || 0;
  b.shots.push(sh);
  debug.step(0.2);
  // 贯穿会继续真实飞行。先保留第一接触的实距，再等相邻后件真正受击。
  const firstDistance = sh.distance;
  if (extra.chain && !sh.done) debug.step(0.25);
  assert(sh.done, `${id} 测试弹没有完成接触`);
  const actualDistance = firstDistance ?? Math.hypot(sh.x - sh.originX, sh.y - sh.originY);
  if (!calibrating) close(actualDistance, distance, `${field}/${dir}/${id} 实际接触弹心距离`, 1e-7);
  return { ...a, sh, actualDistance, loss: (o.taken || 0) - taken, heat: o.heat - heat, vx: o.vx - vx };
}

function damageCurve() {
  for (const field of ['flat', 'quarry']) for (const dir of [1, -1]) {
    for (const id of ['flamer', 'steamjet', 'mg_s', 'cannon_s', 'cannon_m', 'knight_gun', 'knight_cannon']) {
      const weapon = SA.MODULES[id], rule = SA.K.BATTLE.DAMAGE_FALLOFF[weapon.weaponBase || id];
      const end = rule.end || weapon.range;
      const near = hitAt(id, 40, dir, field), start = hitAt(id, rule.start, dir, field);
      const quarter = hitAt(id, rule.start + (end - rule.start) / 4, dir, field);
      const middle = hitAt(id, (rule.start + end) / 2, dir, field), far = hitAt(id, end + 20, dir, field);
      assert(near.loss > 0, `${id} 近处没有伤害`);
      close(start.loss / near.loss, 1, `${field}/${dir}/${id} 起衰前全伤`);
      close(quarter.loss / near.loss, 0.84375 + (rule.min || 0) * 0.15625,
        `${field}/${dir}/${id} 四分之一段平滑过渡`);
      close(middle.loss / near.loss, (1 + (rule.min || 0)) / 2, `${field}/${dir}/${id} 中点伤害`);
      close(far.loss / near.loss, rule.min || 0, `${field}/${dir}/${id} 末端伤害`);
      assert(near.loss >= middle.loss && middle.loss >= far.loss, `${id} 伤害非单调`);
    }
  }
}

function harmlessEnd() {
  for (const id of ['flamer', 'steamjet']) {
    const a = hitAt(id, 260, 1, 'quarry', {
      heatToEnemy: 100, weapon: { ...SA.MODULES[id], knock: 100 },
    });
    assert.equal(a.sh.dmg, 0, '弹丸耗尽时仍有直击预算');
    assert.equal(a.sh.heatToEnemy, 0, '弹丸耗尽时仍有控温预算');
    assert.equal(a.loss, 0, `${id} 零伤末端仍扣血`);
    const control = fixture(id, 1, 'quarry'), heat = control.o.heat;
    debug.step(0.2);
    close(a.heat, control.o.heat - heat, `${id} 零伤末端仍加热`, 1e-8);
    assert.equal(a.vx, 0, `${id} 零伤末端仍击退`);
    assert(!a.b.mists.some(m => m.heatRate > 0), `${id} 零伤末端仍生成有害热雾`);
  }
}

// 试射和正式出膛共享硬射程；水量只改变同一套规则的有效距离。
function rangeAndWater() {
  const a = fixture('mg_s', 1, 'quarry');
  const w = a.s.weapons[0], end = SA.K.BATTLE.DAMAGE_FALLOFF.mg_s.end;
  assert.equal(w.m.range, end, '轻机枪实装硬射程');
  assert(api.withinRange(a.s, w, end - 0.01) && !api.withinRange(a.s, w, end), '轻弹的零伤边界不应显示可打');
  const sh = api.launch(a.s, w, 70, 0);
  assert.equal(sh.range, end, '轻机枪出膛硬射程');
  const predicted = api.predict(a.s, a.o, w, 70);
  assert.equal(predicted.contact?.key, 'range', '轻机枪试射未在硬射程终止');
  close(Math.hypot(predicted.end[0] - sh.originX, predicted.end[1] - sh.originY), end,
    '轻机枪试射距离与出膛一致', 0.001);

  // 装水罐走正式扳机。最后一份水供本发用完，下一发才切换为空罐射程。
  const car = gun => SA.V.fromCells('', [[10, 4, 'track'], [10, 6, 'track'], [10, 8, 'track'],
    [8, 4, 'water'], [8, 6, 'boiler'], [8, 8, 'cockpit'], [7, 7, gun]].map(p => [0, ...p, 2]));
  const b = debug.startSeeded({ mode: 'friendly', terrain: 'flat',
    sandboxVehicle: car('steamjet'), enemyVehicle: car('mg_s') }, 48);
  b.headless = true;
  const p = b.p, sw = p.weapons[0], full = sw.m.range, factor = sw.m.emptyFactor, empty = full * factor;
  p.water = sw.m.waterCost;
  for (const range of [full, empty]) {
    const angle = api.barrel(p, sw), [x, y] = api.muzzle(p, sw, angle);
    const preview = api.predict(p, b.e, sw, angle);
    assert.equal(preview.contact?.key, 'range', '蒸汽试射没有在射程处消散');
    close(Math.hypot(preview.end[0] - x, preview.end[1] - y), range, '扣水前的预瞄射程');
    b.aim = [x + 50, y];
    b.keys.fire = true;
    api.step(1 / 60);
    b.keys.fire = false;
    const shot = b.shots.find(q => q.from === p);
    assert(shot && p.water === 0, '蒸汽未出膛或扣水错误');
    for (let i = 0; i < 60 && !shot.done; i++) api.step(1 / 60);
    assert(shot.done, '蒸汽弹没有结束');
    close(Math.hypot(shot.x - shot.originX, shot.y - shot.originY), range, '实弹必须按扣水前的水量飞行');
  }
  const rule = SA.K.BATTLE.DAMAGE_FALLOFF.steamjet;
  const near = hitAt('steamjet', 20, 1, 'quarry', { range: empty });
  const middle = hitAt('steamjet', (rule.start + full) / 2 * factor, 1, 'quarry', { range: empty });
  close(middle.loss / near.loss, 0.5, '空水蒸汽起衰点和终点等比收缩');
}

// 火药和爆风继续使用出膛时已经加成的预算，远端只缩放一次，不能分别再乘一次衰减。
function boostedBlast() {
  for (const id of ['cannon_m', 'mortar']) {
    const rule = SA.K.BATTLE.DAMAGE_FALLOFF[id];
    const weapon = { ...SA.MODULES[id], dmg: 10.8, splash: { r: 100, k: 0.62 } };
    const extra = { dmg: 10.8, weapon, powder: true, big: true };
    const near = hitAt(id, 40, 1, 'quarry', extra), far = hitAt(id, rule.end + 20, 1, 'quarry', extra);
    assert(near.loss > 0 && near.hits.length, `${id} 加成炮没有实际伤害`);
    assert(near.damage.some(hit => hit.source === 'splash' && hit.damage > 0), `${id} 没有实际爆风二次伤害`);
    assert(far.damage.some(hit => hit.source === 'splash' && hit.damage > 0), `${id} 远端爆风没有保留伤害`);
    close(far.loss / near.loss, rule.min, `${id} 火药爆风只缩放一次`);
  }
}

function terrainDamage() {
  function crater(distance) {
    // 选未触及基岩的土层测深，采石沟的浅土会先达到开挖上限。
    const a = fixture('cannon_s', 1, 'lane-dirt'), x = 640, y = a.b.ter.at(x);
    const sh = { from: a.s, to: a.o, weapon: a.weapon, weaponCell: { id: 'cannon_s' },
      dmg: a.weapon.dmg, big: true, x, y: y - 17, originX: x, originY: y - 3 - distance,
      vx: 0, vy: 120, g: 0, range: 0 };
    a.b.shots.push(sh);
    debug.step(0.2);
    assert(sh.done, '测试炮没有接触地形');
    return a.b.ter.at(x) - y;
  }
  const near = crater(40), rule = SA.K.BATTLE.DAMAGE_FALLOFF.cannon_s;
  assert(near > 0, '近距离炮弹没有损伤实际地表');
  close(crater((rule.start + rule.end) / 2) / near, 0.5, '衰减中点的弹坑深度', 1e-4);
  close(crater(760), 0, '零伤炮弹仍损伤地表', 1e-8);
}

// 首层只剩一点耐久，核对贯穿拿到的是同一发已经衰减的剩余预算。
function penetration() {
  const id = 'cannon_m', rule = SA.K.BATTLE.DAMAGE_FALLOFF[id];
  for (const [distance, scale] of [[40, 1], [rule.end + 20, rule.min]]) {
    const a = hitAt(id, distance, 1, 'quarry', { chain: true, big: true, dmg: 24 });
    close(a.loss, 1 + (24 * scale - 1) * 0.68, '贯穿剩余预算不重复衰减');
  }
}

let failed = 0;
for (const [name, check] of Object.entries({ 伤害曲线: damageCurve, 零伤副作用: harmlessEnd,
  射程与水量: rangeAndWater, 火药爆风: boostedBlast, 地形受损: terrainDamage, 贯穿预算: penetration })) {
  try { check(); console.log(`通过：${name}`); }
  catch (error) { failed++; console.error(`失败：${name}\n${error.stack}`); }
}
if (failed) process.exitCode = 1;
