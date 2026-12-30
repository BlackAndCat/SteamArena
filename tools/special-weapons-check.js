/* 特殊武器回归：真实战斗逐帧验收抛射、鱼叉目标坐标，以及喷射武器的材料、库存和存读闭环。 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./game-runtime');
const evolve = require('./evolve');

/** 捕获生产画面接口，所有战斗状态仍由正式 battle.js 更新。 */
function runtime() {
  const { SA, context } = loadGame();
  // 无界面夹具仍使用真实像素 UI，供材料回归的设计模式退出路径调用。
  for (const file of ['ui-skins.js', 'ui-px.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file), 'utf8'), context, { filename: 'js/' + file });
  context.document.documentElement.style.setProperty = () => {};
  const memory = new Map();
  context.localStorage = { getItem: key => memory.get(key) || null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
  let api;
  SA.BattleView = { create(value) { api = value; return null; } };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/battle.js'), 'utf8'), context);
  SA.go = () => {};
  SA.S.reset();
  return { SA, api };
}

/** 留有充足动力和耐久的夹具：抛射件在后排，鱼叉在前排。 */
function vehicle(SA, id) {
  const v = SA.V.create('特殊武器检查');
  for (let c = 2; c <= 12; c += 2) v.body[10][c] = SA.newCell('track', 6);
  v.body[8][2] = SA.newCell('boiler', 6);
  v.body[8][4] = SA.newCell('boiler', 6);
  v.body[8][8] = SA.newCell('water', 6);
  v.body[8][10] = SA.newCell('boiler', 6);
  v.body[8][12] = SA.newCell('armor', 6);
  v.body[7][2] = SA.newCell('helmet', 6);
  v.body[8 - SA.fp(id).h][id === 'harpoon' ? 12 : 4] = SA.newCell(id, 6);
  assert(SA.V.stats(v).canDeploy, `${id} 夹具不能出战`);
  return v;
}

/** 冻结目标车，精确命中用棱镜消除随机散布；另行检查正常齐射散布仍存在。 */
function start(SA, api, id, seed = 930, prism = true) {
  const v = vehicle(SA, id);
  if (prism) v.side[8][12] = SA.newCell('boss_lens', 4);
  assert(SA.V.stats(v).canDeploy, `${id} 测距夹具不能出战`);
  SA.S.d.vehicle = v;
  const B = SA.Battle.debug.startSeeded({ mode: 'friendly', enemyVehicle: v, terrain: 'flat', boss: true }, seed);
  B.headless = true;
  B.e.speed = 0;
  B.e.aiProfile = { heatHoldHigh: -1, heatHoldLow: -2 };
  assert.strictEqual(B.p.prism, prism);
  if (id === 'harpoon') { B.e.x -= 180; B.e.pivX -= 180; }
  const w = B.p.weapons.find(x => x.cell.id === id), ew = B.e.weapons.find(x => x.cell.id === id);
  const target = api.modCenter(B.e, 'body', ew.r, ew.c);
  B.aim = target; B.keys.fire = true; B.p.focus = 1;
  B.p.timers[w.key] = 0; B.p.elev[w.key] = w.m.elev[0];
  return { B, w, ew, target };
}

/** 用正式武器和合法挂载实射。扣除第一帧重力，还原每发相对炮口的偏角。 */
function precision(SA, api) {
  let shots = 0;
  for (const [id, prism, held] of [['siege_cannon', true, true], ['scatter_gun', true, true], ['cannon_s', true, false], ['cannon_s', false, true]]) {
    const angles = new Set();
    for (let seed = 1; seed <= 32; seed++) {
      const { B, w, target } = start(SA, api, id, seed, prism);
      B.p.lastSel = B.p.sel;
      B.p.elev[w.key] = api.aimAngle(B.p, w, ...target).a;
      if (!held) { B.keys.fire = false; B.keys.tap = true; B.p.focus = 0.5; }
      let angle, spread;
      B.onEvent = (type, data) => {
        if (type !== 'fire' || !data.p) return;
        angle = data.angle;
        spread = api.spreadDeg(B.p, B.e, w);
      };
      for (let i = 0; i < 90 && angle == null; i++) { B.aim = target; api.step(1 / 60); }
      const group = B.shots.filter(sh => sh.from === B.p);
      assert.strictEqual(group.length, w.m.pellets || 1, `${id} 未完整出膛`);
      assert.strictEqual(spread === 0, prism && held, `${id} 测距状态与散布不符`);
      for (const [i, sh] of group.entries()) {
        const actual = (angle - Math.atan2(sh.vy - sh.g / 60, sh.vx)) * 180 / Math.PI;
        const fan = w.m.pellets ? w.m.fan * (2 * i / (group.length - 1) - 1) : 0;
        assert(Math.abs(actual - fan) <= spread + 1e-8, `${id} 种子 ${seed} 偏角 ${actual}，固定张角 ${fan}，允许散布 ${spread}`);
        angles.add(actual.toFixed(4)); shots++;
      }
    }
    if (!prism || !held) assert(angles.size > 1, `${id} 普通射击丢失散布`);
  }
  return shots;
}

/** 双朝向和坡地解析落点、首发转炮、四发延迟、高抛实伤与前方近点射界。 */
function rocket(SA, api) {
  const { B, w, ew, target } = start(SA, api, 'rocket_rack');
  assert(w.m.indirect && w.m.arc === 'high' && w.m.elev[0] >= 18);
  assert(w.m.rest >= w.m.elev[0] && w.m.rest <= w.m.elev[1]);
  let cases = 0;
  for (const [s, gun, dir] of [[B.p, w, 1], [B.e, ew, -1]]) {
    for (const slope of [-0.12, 0, 0.12]) for (const dx of [300, 500, 800]) {
      s.kw = slope;
      const initial = api.muzzle(s, gun), point = [initial[0] + dir * dx, initial[1] + 30];
      const aim = api.aimAngle(s, gun, ...point);
      if (!aim.reach || aim.over) continue;
      const origin = api.muzzle(s, gun, aim.a), angle = aim.a * Math.PI / 180 - dir * Math.atan(slope);
      const t = (point[0] - origin[0]) / (dir * gun.m.v * Math.cos(angle));
      const y = origin[1] - gun.m.v * Math.sin(angle) * t + SA.K.GRAVITY * gun.m.g * t * t / 2;
      assert(Math.abs(y - point[1]) < 1, '抛射落点与移动炮口不一致');
      cases++;
    }
    s.kw = 0;
    const origin = api.muzzle(s, gun);
    const near = api.aimAngle(s, gun, origin[0] + dir * 20, origin[1]);
    assert(near.reach && !near.over && !near.behind, '抛射架仍把前方近目标判成盲区');
    assert(!api.aimAngle(s, gun, origin[0] + dir * (gun.m.v ** 2 / (SA.K.GRAVITY * gun.m.g) * 1.5), origin[1]).reach);
  }
  assert(cases >= 14);
  B.p.prism = false;
  assert(api.spreadDeg(B.p, B.e, w, 1) > 0, '抛射架丢失原齐射散布');
  B.p.prism = true;
  B.p.elev[w.key] = w.m.elev[0];
  const aim = api.aimAngle(B.p, w, ...target), turnTime = (aim.a - w.m.elev[0]) / w.m.slew;
  api.step(1 / 60);
  assert.strictEqual(B.p.events.fire, 0, '未转炮就发射');
  let first = null;
  for (let i = 0; i < 600 && !B.p.events.highHit; i++) {
    B.aim = target; B.p.focus = 1; api.step(1 / 60);
    if (!first && B.p.events.fire) {
      first = B.t;
      const shots = B.shots.filter(sh => sh.from === B.p);
      assert.strictEqual(shots.length, 4);
      assert(shots.every(sh => sh.vx > 0 && sh.vy < 0), '四发没有向前上方出膛');
      assert(first >= turnTime - 0.05);
      B.keys.fire = false;
    }
  }
  assert(first && B.p.events.highHit > 0 && B.p.dealt > 0, '抛射未落到敌车并造成伤害');
  // 保留正常齐射散布时，所有偏弹仍在抬起的射界内；超远目标的 AI 不得空射。
  const scattered = start(SA, api, 'rocket_rack', 930, false);
  scattered.B.p.lastSel = scattered.B.p.sel;
  scattered.B.p.elev[scattered.w.key] = api.aimAngle(scattered.B.p, scattered.w, ...scattered.target).a;
  for (let i = 0; i < 120 && !scattered.B.p.events.fire; i++) { scattered.B.aim = scattered.target; scattered.B.p.focus = 1; api.step(1/60); }
  const shots = scattered.B.shots.filter(sh => sh.from === scattered.B.p);
  assert.strictEqual(shots.length, 4);
  assert(shots.every(sh => sh.vx > 0 && sh.vy < 0));
  for (const [distance, direction] of [[90, 1], [w.m.v ** 2 / (SA.K.GRAVITY * w.m.g) * 1.5, 1]]) {
    const scene = start(SA, api, 'rocket_rack');
    scene.B.p.isAI = true; scene.B.p.target = { layer: 'body', r: scene.ew.r, c: scene.ew.c };
    scene.B.p.retarget = 100; scene.B.p.moveT = 100; scene.B.p.charge = true;
    scene.B.p.heldT = 100; scene.B.p.lastSel = scene.B.p.sel;
    const origin = api.muzzle(scene.B.p, scene.w), point = api.modCenter(scene.B.e, 'body', scene.ew.r, scene.ew.c);
    scene.B.e.x += origin[0] + distance - point[0]; scene.B.e.pivX += origin[0] + distance - point[0];
    const aim = api.aimAngle(scene.B.p, scene.w, ...api.modCenter(scene.B.e, 'body', scene.ew.r, scene.ew.c));
    if (distance === 90) assert(aim.reach && !aim.over && !aim.behind, 'AI 近目标未进入有效射界');
    else assert(!aim.reach, '超出射程仍判定可达');
    api.step(1/60);
    assert.strictEqual(scene.B.p.dir, direction); assert.strictEqual(scene.B.p.events.fire, 0);
  }
  const v = vehicle(SA, 'rocket_rack');
  const ai = SA.Battle.simulate({ p: v, e: v, seed: 930, pStyle: 'turtle', eStyle: 'turtle' });
  assert(ai.events.p.fire && ai.events.e.fire && ai.events.p.highHit + ai.events.e.highHit, '双向 AI 无高抛命中');
  return { trajectories: cases, firstShot: first, aiHits: [ai.events.p.highHit, ai.events.e.highHit] };
}

/** 实际鱼叉命中后，两端跟随镜像 / 位移 / 坡角；毁件、死亡、超距、超时立即隐藏。 */
function tether(SA, api) {
  const { B, w, target } = start(SA, api, 'harpoon');
  B.p.elev[w.key] = api.aimAngle(B.p, w, ...target).a;
  for (let i = 0; i < 120 && !B.p.tether; i++) { B.aim = target; B.p.focus = 1; api.step(1 / 60); }
  assert(B.p.tether, `真实鱼叉未拴住目标：${JSON.stringify({ fire: B.p.events.fire, hit: B.p.events.hit, target, muzzle: api.muzzle(B.p, w), shots: B.shots.map(sh => [sh.x, sh.y]), angle: api.barrel(B.p, w), positions: [B.p.x, B.e.x] })}`);
  const a = SA.Battle.tetherState('p');
  B.e.x += 30; B.e.pivX += 30; B.e.kw = 0.1;
  const b = api.tetherState(B.p);
  assert(b && Math.hypot(b.to[0] - a.to[0], b.to[1] - a.to[1]) > 5, '绳端没有跟随目标');
  assert.deepStrictEqual(b.to, api.modCenter(B.e, b.target.layer, b.target.r, b.target.c));
  assert.strictEqual(JSON.stringify(api.tetherState(B.p)), JSON.stringify(b), '读取接口修改状态');
  const t = B.p.tether, tc = B.e.v[t.layer][t.r][t.c];
  for (const [object, key, value] of [[tc, 'hp', 0], [w.cell, 'hp', 0], [B.e, 'dead', true], [t, 'time', 0], [B.e, 'x', B.p.x + 2000]]) {
    const old = object[key]; object[key] = value;
    assert.strictEqual(api.tetherState(B.p), null);
    object[key] = old;
  }
  B.e.tether = { ...t, cell: B.e.weapons[0].cell, target: B.p, r: w.r, c: w.c };
  assert.deepStrictEqual(api.tetherState(B.e).from, api.muzzle(B.e, B.e.weapons[0]));
  return { actualHit: true, tracking: true, invalidations: 5, mirrored: true };
}

/** 材料边界、带改装旧件、库存数量、重复读档、蓝图补购与敌车模块池。 */
function materials(SA) {
  SA.S.reset();
  const D = SA.S.d;
  // 先证实作者白名单与高材料不能跳过第21场的喷火器首胜件，再正常推进到其解锁之后。
  D.camp.feat.push('shop'); D.camp.mat = 6;
  const earlyChapter = SA.CAMPAIGN[0], earlyExtras = earlyChapter.shopExtras;
  try {
    earlyChapter.shopExtras = [...(earlyExtras || []), 'flamer'];
    assert(!SA.S.buyable('flamer') && !SA.S.buy('flamer'));
  } finally {
    if (earlyExtras === undefined) delete earlyChapter.shopExtras; else earlyChapter.shopExtras = earlyExtras;
  }
  // 喷火器属于两场冠军赛之间的荣誉赛。18 已并入商业赛，不是下一场荣誉赛的前置。
  assert.equal(SA.Camp.category(18), 'extra');
  for (const number of [1, 2, 3, 6, 10, 16, 17, 19, 20, 21]) {
    if (number === 6) require('./qualifier-fixture').qualify(SA);
    require('./qualifier-fixture').clearGauntlet(SA);
    const entry = SA.S.arenaEntries(SA.Camp.category(number)).find(e => e.number === number && e.next);
    assert(entry, `未开放第 ${number} 场`);
    assert(!SA.S.buyable('flamer') && !SA.S.invCount('flamer'), '首胜圣堂侍从前已获得喷火器');
    const [ci, si] = entry.key.split(',').map(Number);
    SA.Camp.win(SA.Camp.stage(ci, si));
  }
  assert(SA.Camp.hasMod('flamer') && SA.S.invCount('flamer') === 1);
  SA.S.takeStock('flamer', 4); // 材料夹具从没有可复用喷火器的库存开始。
  // 本章作者白名单提供合法售卖资格；材料门槛仍独立决定喷火器何时可买。
  const chapter = SA.CAMPAIGN[D.camp.ch], previousExtras = chapter.shopExtras;
  chapter.shopExtras = [...(previousExtras || []), 'steamjet', 'flamer'];
  D.money = 100000; D.camp.feat.push('shop'); D.camp.mat = 3;
  for (let mt = 1; mt <= 6; mt++) for (const id of ['steamjet', 'flamer']) {
    assert.strictEqual(SA.newCell(id, mt).id, mt < 4 ? 'steamjet' : 'flamer');
    const old = { id, mt, lv: 2, hp: Math.round(SA.mod(id, mt).hp * 1.6 / 2) };
    const ratio = old.hp / SA.V.maxHp(old);
    SA.fixCell(old);
    assert.strictEqual(old.mt, mt); assert.strictEqual(old.lv, 2);
    assert(Math.abs(old.hp / SA.V.maxHp(old) - ratio) < 0.01);
    const fixed = JSON.stringify(old); SA.fixCell(old); assert.strictEqual(JSON.stringify(old), fixed);
  }
  assert.strictEqual(SA.newCell('flamer').mt, 4, '无材料蓝图的喷火器没有从 T4 起');
  assert(!SA.S.buyable('flamer') && !SA.S.buy('flamer'));
  const steam = SA.newCell('steamjet', 3);
  assert(SA.S.matUpInfo(steam).max);
  assert.strictEqual(SA.S.upgradeMaterial(steam, { to: 4, mat: SA.MATS[4] }), false);
  const bp = SA.V.layout(vehicle(SA, 'flamer'));
  const decoded = SA.V.decode(SA.V.encode(vehicle(SA, 'flamer')));
  assert.strictEqual(SA.V.countIds(decoded).flamer, 1, '分享码把喷火器当成低档蒸汽件');
  assert(SA.S.Blueprints.plan(bp).blocked.length, '蓝图绕过喷火器材料门槛');
  D.camp.mat = 4;
  assert(SA.S.buyable('flamer') && SA.S.buy('flamer'));
  const plan = SA.S.Blueprints.plan(bp); assert(!plan.blocked.length);
  SA.S.addInv('flamer'); assert.strictEqual(SA.S.d.inv['flamer@4'], 2, '默认入库没有采用喷火器最低材料');
  SA.S.takeStock('flamer', 4);
  D.camp.mat = 3;
  // 当前库存有一件喷火器，允许复用；另一个蓝图缺件必须重新受材料门槛约束。
  bp.cells.push({ row: 6, col: 6, part: 'flamer' });
  assert(SA.S.Blueprints.plan(bp).blocked.length);
  // 材料转换在取得零件时完成，聚合数量与实例使用同一个键。读档只验证，不重新配件。
  D.inv = {};
  D.stockCells = [];
  SA.S.addInv('steamjet', 2, 6, { id: 'steamjet', mt: 6, lv: 2, hp: 100 });
  SA.S.addInv('flamer', 3, 2);
  D.vehicle.body[7][8] = SA.fixCell({ id: 'flamer', mt: 2, lv: 1, hp: 50 });
  assert(SA.S.save());
  const saved = JSON.stringify(SA.S.d);
  SA.S.load();
  assert.strictEqual(SA.S.d.inv['flamer@6'], 2);
  assert.strictEqual(SA.S.d.inv['steamjet@2'], 3);
  assert.strictEqual(SA.S.d.stockCells[0].id, 'flamer');
  assert.strictEqual(SA.S.d.vehicle.body[7][8].id, 'steamjet');
  assert.strictEqual(JSON.stringify(SA.S.d), saved);
  let generationPools = 0, authoredStages = 0;
  for (let ci = 0; ci < SA.CAMPAIGN.length; ci++) for (let si = 0; si < SA.CAMPAIGN[ci].stages.length; si++) {
    if (SA.CAMPAIGN[ci].stages[si].unfinished) continue;   // 跳过去先做后面的关时留下的占位空关
    // 正式手工关卡不再依赖旧进化器的生成池；逐件核验实际出战车的喷射型号和材料。
    const stage = SA.Camp.stage(ci, si);
    assert(stage && SA.V.stats(stage.vehicle).canDeploy, `${ci}:${si} 正式车不能出战`);
    authoredStages++;
    // 保留已有生成规格的材料池检查。旧生成器的第7关材料和第16关以后规格已与手工战役脱节。
    if (ci < 3 && !(ci === 1 && si === 3) && !(ci === 2 && si >= 5)) {
      const spec = evolve.stageSpec(SA, ci, si);
      assert(!spec.availableMods.includes(spec.mat < 4 ? 'flamer' : 'steamjet'));
      generationPools++;
    }
    SA.V.each(stage.vehicle, cell => {
      if (cell.id === 'steamjet') assert((cell.mt || 1) <= 3);
      if (cell.id === 'flamer') assert(cell.mt >= 4);
    });
  }
  SA.dev.designMode();
  for (let mt = 1; mt <= 6; mt++) assert(SA.S.d.inv[SA.invKey(mt < 4 ? 'flamer' : 'steamjet', mt)] == null);
  SA.dev.exitDesign();
  if (previousExtras === undefined) delete chapter.shopExtras; else chapter.shopExtras = previousExtras;
  return { materialCases: 12, roundTrip: true, blueprintGate: true, campaignPool: true, authoredStages, generationPools };
}

function run() {
  const { SA, api } = runtime();
  return { precision: precision(SA, api), rocket: rocket(SA, api), tether: tether(SA, api), materials: materials(SA) };
}
module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
