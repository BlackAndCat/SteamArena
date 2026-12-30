/* 奇观车回归。使用真实装车、射击、战损、结算和固定步长，所有存档留在隔离内存里。 */
'use strict';
const assert = require('node:assert/strict');
const { SA, context } = require('./game-runtime').loadGame();
const memory = new Map(), { V, S } = SA, { rigs, bounds, frontGap } = SA.RULES.friendly;
const debug = SA.Battle.debug, frame = () => debug.step(1 / 60);
context.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };
SA.go = () => {};
S.load();
assert.equal(S.arenaEntries('friendly').length, 0);
assert(S.skipTutorial());
const car = id => V.showpiece(rigs.find(spec => spec.id === id));
// 后坐的支点和齐射对照使用无减震加成的自由车体，保留实装锚点，排除布鲁内尔型的 35% 后坐削减。
const recoilCar = (id, mt) => V.showpiece({ ...rigs.find(spec => spec.id === id), hullId: 'royal_free_frame', mt });

// 教学结束时还没有镂空框架。完成海选后推进实际冠军游标，直到第 28 场才解锁并发放两件。
const key = 'steam_arena_save_v3', tutorial = memory.get(key);
S.d.camp.qualifiers = { wins: SA.RULES.league.qualifiers.length };
for (const number of [6, 10, 16, 22, 28]) {
  // 章节间若已签发主线突围，先用同一胜场接口销签，再进入下一轮冠军赛。
  const gauntlet = SA.Camp.mainGauntlet();
  if (gauntlet) SA.Camp.winGauntlet(gauntlet.field);
  SA.Camp.backfill();
  assert.equal(SA.Camp.current().challenge.number, number);
  assert.equal(S.invCount('open_frame'), 0);
  assert(!S.buyable('open_frame'));
  SA.Camp.win();
}
assert.equal(S.invCount('open_frame'), 2);
assert(S.buyable('open_frame'));
const cleared = JSON.stringify(S.d);
// 分组和线性旧档分别从同一轮次回填，售出后即使重新读档也不能再领。
for (const legacy of [false, true]) {
  memory.set(key, cleared); S.load();
  if (legacy) delete S.d.camp.rivals;
  delete S.d.camp.openFrameGranted;
  S.d.camp.mods = S.d.camp.mods.filter(id => id !== 'open_frame');
  delete S.d.inv.open_frame;
  SA.Camp.backfill();
  assert.equal(S.invCount('open_frame'), 2);
  assert(S.sellStock('open_frame', 1) && S.sellStock('open_frame', 1));
  S.save(); S.load(); SA.Camp.backfill();
  assert.equal(S.invCount('open_frame'), 0);
  assert(S.buyable('open_frame'));
}
memory.set(key, tutorial); S.load();

// 实际车谱没有丢件、重叠、悬空或非法材料。导出再导入后每个锚点与原图相同。
assert.equal(new Set(rigs.map(r => r.id)).size, 10);
for (const spec of rigs) {
  const v = car(spec.id), code = V.encode(v), imported = V.decode(code);
  // 战时对手免玩家车体最低编制，导入同一车谱后仍受约束。原有遮挡只禁对应炮位。
  const stats = V.stats(v, { ignoreHullMin: true });
  assert(V.validLayout(V.layout(v)) && stats.canDeploy, v.name);
  const blocked = { fort: [[2, 12], [4, 11], [6, 12]], nest: [[8, 9]] }[spec.id] || [];
  assert.deepEqual(Array.from(stats.blocked, w => [w.r, w.c]), blocked, v.name);
  assert(stats.issues.every(x => x.reason === SA.Config.text('vehicle_armory_direct_front')), v.name);
  assert.equal(V.supportedCells(v, V.occ(v)).size, spec.b.length, v.name);
  V.each(v, cell => assert.equal(cell.mt, Math.max(spec.mt, SA.minMt(cell.id)), v.name));
  assert.equal(JSON.stringify(V.layout(imported)), JSON.stringify(V.layout(v)), v.name);
  assert.deepEqual(V.weaponGroups(imported).map(g => g.id), V.weaponGroups(v).map(g => g.id), v.name);
  assert.deepEqual(V.stats(imported).hullMinIssues, V.stats(v).hullMinIssues, v.name);
  assert.equal(V.encode(imported), code, v.name);
}

// 正式友谊赛从报废车生成临时满耐久副本。逐一走完胜、负和双翻的实战结算，不能触碰账本或原车。
V.each(S.d.vehicle, cell => { cell.hp = 0; });
S.d.supplies = { coal: 1, water: 1, charge: 2 };
S.save();
const original = JSON.stringify(S.d), saved = JSON.stringify([...memory]);
const list = S.arenaEntries('friendly');
assert.equal(list.length, 1);
assert(!list[0].v && list[0].key === 'random');
assert(list.every(e => e.prize === 0 && !e.gifts && !e.gift));
let opts;
SA.Battle.start = o => { opts = o; };
// 随机池还含街头、支线和锦标赛。只固定本次抽签与选材，战斗仍使用原本的种子。
const math = context.Math;
context.Math = Object.assign(Object.create(math), { random: () => 0 });
try { list[0].start(); } finally { context.Math = math; }
assert.equal(opts.friendlyId, rigs[0].id);
assert.equal(opts.frontGap, frontGap);
assert(frontGap > 400 && bounds.right - bounds.left > 1280);
for (const loser of ['p', 'e', 'both']) {
  const b = debug.startSeeded(opts, 1919);
  assert(b.p.water === b.p.waterMax && !b.p.fuelFactor && !b.p.bunker);
  V.each(b.p.v, cell => assert.equal(cell.hp, V.maxHp(cell)));
  for (const side of ['p', 'e']) if (side === loser || loser === 'both') b[side].tip = Math.PI / 2;
  debug.step(7);
  assert(b.done);
  assert.equal(!!b.draw, loser === 'both');
  assert.equal(b.moment, null, '没有后坐或铲举的倒车不盖章');
  assert.equal(JSON.stringify(S.d), original);
  assert.equal(JSON.stringify([...memory]), saved);
}

// 只让对手静止，不改推进、碰撞和炮弹。默认前缘相隔 400 像素，接触测试据此移动靶车。
function duel(player, enemy = 'viper', extra = {}) {
  const b = debug.startSeeded({ mode: 'friendly', sandboxVehicle: car(player), enemyVehicle: car(enemy),
    terrain: 'flat', boss: true, ...extra }, 1919);
  b.headless = b.gunLesson = true;
  b.aimScreen = [950, 566];
  return b;
}

// 高位重炮能靠一发后坐自行侧倒。击发、侧倒本身不扣耐久，也不能扶正或再次发射。
{
  const b = duel('stilts', 'bull');
  b.keys.tap = true;
  debug.step(4);
  assert.equal(b.p.events.fire, 1);
  assert.equal(b.result.winner, 'e');
  assert.equal(b.p.failureType, 'topple');
  assert.equal(b.moment, 'recoil');
  assert.equal(b.p.tip, Math.PI / 2);
  assert.equal(b.p.taken, 0);
  assert.equal(b.p.vx, 0);
  V.each(b.p.v, cell => assert.equal(cell.hp, V.maxHp(cell)));
}

// 同重、同炮位、同一发炮弹。补一段后履带能把支点后移，只加在车头则仍会侧倒。
for (const col of [5, 9]) {
  const wide = recoilCar('stilts', 4);
  assert(V.place(wide, 'track', 10, col, 4).ok && V.stats(wide).canDeploy);
  const b = duel('stilts', 'bull', { sandboxVehicle: wide });
  b.keys.tap = true;
  debug.step(0.25);
  assert(b.p.tip > 0);
  debug.step(4);
  assert.equal(b.p.events.fire, 1);
  assert.equal(b.p.dead, col === 9);
  assert.equal(b.p.tip, col === 9 ? Math.PI / 2 : 0);
}

// 同一台车只改变已装好的炮数。四人必须同时推进四条装填计时，不能把一门炮的后坐重复计算。
function salvo(count) {
  const b = duel('fist', 'bull', { sandboxVehicle: recoilCar('fist', 1) }), { p } = b, x = p.x;
  for (const w of p.weapons.slice(count)) p.timers[w.key] = 99;
  b.keys.tap = true;
  frame();
  assert.equal(p.events.fire, count);
  assert.equal(p.tipV > 0, count >= 2, '四炮改为竖向叠装后，双炮起即可产生抬头后坐');
  const timers = { ...p.timers };
  frame();
  if (count === 4) {
    assert.equal(p.loadingCrew, 4);
    assert(p.weapons.every(w => p.timers[w.key] < timers[w.key]));
    assert(p.tip > 0);
  }
  debug.step(2);
  assert(!p.dead && !p.taken && (count < 4 || p.tip < 0.1));
  return x - p.x;
}
const [single, two, three, four] = [1, 2, 3, 4].map(salvo);
assert(single < two && two < three && three < four && four > 48 && four > 4 * single);

// 车头已抬起时，用同一门前炮与空拍对照。仰射应压回车头，平射则继续抬升。
function noseKick(angle) {
  const b = duel('duet', 'bull'), p = b.p, front = p.weapons.find(w => w.cell.id === 'cannon');
  p.tip = 0.12; p.tipV = 0.15;
  p.elev[front.key] = angle || 0;
  for (const w of p.weapons) if (w !== front) p.timers[w.key] = 99;
  b.aimScreen = [1000, 50]; b.keys.tap = angle != null;
  frame();
  assert.equal(p.events.fire, angle == null ? 0 : 1);
  return p.tipV;
}
const free = noseKick(null);
assert(noseKick(30) < free && free < noseKick(0));
{
  const b = duel('fort', 'bull');
  b.keys.fire = true;
  debug.step(7);
  assert.equal(b.p.weapons.length, 10);
  assert.equal(b.p.weapons.filter(w => w.blocked).length, 3);
  assert(b.p.weapons.every(w => w.blocked ? !b.p.reloadTotals[w.key] : b.p.reloadTotals[w.key] > 0));
  assert(b.p.events.fire > 10 && b.p.dealt > 0 && b.p.dealt > b.p.taken && b.p.taken >= 0);
}

// 车间能从底盘叠两层钢架，顶层正常承托。子弹从框架的中空区域直达后排水箱。
{
  const v = V.create('框架');
  for (const part of [['track', 10, 6], ['open_frame', 6, 6], ['open_frame', 2, 6], ['cannon', 0, 6]])
    assert(V.place(v, ...part).ok);
  assert(!V.canPlace(v, 'plate', 7, 7).ok);
  assert.equal(V.supportLosses(v, 6, 6).length, 2);
  // 正式友谊赛没有首领护盾和塌落托底。击断支架应让上方的普通驾驶舱和装甲一起脱落。
  const b = duel('viper', 'nest', { boss: false }), { p, e } = b, w = p.weapons[0];
  const [x, cy] = debug.cellCenter('e', 6, 10), y = cy - 24;
  const steel = e.v.body[6][10], tank = e.v.body[6][9], hp = tank.hp;
  assert.equal(steel.id, 'open_frame');
  assert.equal(debug.targetAt('e', x, y), null);
  b.shots.push({ x: x - 55, y, vx: 360, vy: 0, g: 0, from: p, to: e, weapon: w.m, weaponCell: w.cell, big: true, dmg: 19 });
  debug.step(0.4);
  assert.equal(steel.hp, steel.max);
  assert.equal(tank.hp, hp - 19);
  const cabin = e.v.body[4][10], armor = e.v.body[4][11];
  debug.damage('e', 6, 10, 'body', 10000);
  assert(!cabin.hp && !armor.hp && e.dead);
}

// 两侧都能铲。高速撞断对方最后一段履带仍能带起车头，慢推须持续给油，不附赠撞击伤害。
for (const mode of ['冲入', '镜像', '慢推', '履带断裂', '铲斗脱落', '中途松手', '断带', '轻车']) {
  const mirror = mode === '镜像', slow = ['慢推', '中途松手', '断带'].includes(mode);
  const b = mirror ? duel('viper', 'bull') : duel('bull', mode === '轻车' ? 'fort' : 'viper');
  b.p.x += 400;
  const a = mirror ? b.e : b.p, d = mirror ? b.p : b.e;
  if (mode === '履带断裂') d.v.body[10][14].hp = 1;
  if (mode === '断带') debug.damage('p', 10, 6, 'body', 10000);
  if (slow) debug.step(0.5);
  else a.vx = mirror ? -92 : 92;
  if (!mirror) b.keys.right = true;
  frame();
  if (mode === '铲斗脱落') debug.damage('p', 10, 14, 'body', 10000);
  if (mode === '中途松手') {
    debug.step(0.7);
    assert(a.scoop && !a.scoop.moving);
    b.keys.right = false;
  }
  let peak = 0;
  for (let i = 0; i < 180; i++) { frame(); peak = Math.max(peak, d.tip); }
  if (['轻车', '铲斗脱落', '中途松手', '断带'].includes(mode)) {
    assert(!d.tip && !d.events.tipped && !a.scoop, mode);
    if (mode === '轻车' || mode === '断带') assert(!a.events.scoop, mode);
  } else {
    assert.equal(a.events.scoop, 1, mode);
    assert.equal(a.events.ram, slow ? 0 : 1, mode);
    assert(peak > 0 && peak < Math.PI / 12, `${mode} 抬头 ${peak}`);
    assert(!d.events.tipped && !d.tip, mode);
    if (mode === '冲入' || slow) assert(Math.abs(d.vx) < 1, '持续顶推稳固底盘应停止滑移');
    if (slow) assert.equal(d.taken, 0);
    if (mode === '履带断裂') assert.equal(d.v.body[10][14].hp, 0);
  }
}

assert(!SA.Battle.canScoopOver(car('bull'), car('viper')));
assert(SA.Battle.canScoopOver(car('bull'), car('stilts')));
for (const speed of [0, 92, 185]) {
  const b = duel('bull', 'stilts');
  b.p.x += 400; b.p.vx = speed; b.keys.right = true;
  debug.step(5);
  assert.equal(b.e.failureType, 'topple', `高脚车 ${speed}`);
  assert.equal(b.moment, 'scoop');
}

// 只相差一公斤存水时也按接触当帧的整车质量裁定。重铲刚好跨过 1.35 倍门槛才可楔入。
for (const extra of [0, 1]) {
  // 当前四炮车满配比铲举临界质量多约 1.6 吨。拆下一节后履带和一台锅炉，令临界点回到水箱容量内。
  const target = car('fist');
  assert(V.remove(target, 'body', 10, 4).ok && V.remove(target, 'body', 8, 6).ok);
  assert(V.stats(target, { ignoreHullMin: true }).canDeploy);
  const b = duel('bull', 'fist', { enemyVehicle: target });
  b.e.water = Math.floor(b.p.mass * 1000 / 1.35 - b.e.dryKg) + extra;
  assert(b.e.water > 0 && b.e.water <= b.e.waterMax);
  b.p.x += 400; b.p.vx = 97;
  frame();
  assert.equal(b.p.mass >= 1.35 * b.e.mass, extra === 0);
  assert.equal(!!b.p.scoop, extra === 0);
}

// 贴合时外层撞角保护内层，剥去前排后，原位的撞锤才有实际行程和伤害。
{
  const b = duel('fang');
  b.p.x += 400;
  debug.step(0.2);
  assert(!Object.values(b.p.punch).some(Boolean) && !b.e.taken);
  for (const r of [8, 10]) debug.damage('p', r, 14, 'body', 10000);
  b.keys.right = true;
  frame();
  // 贴地蛇炮位上移后，三秒夹具可能尚未接触；若已出拳则必须产生实际承伤。
  assert(!Object.values(b.p.punch).some(Boolean) || b.e.taken > 0);
}

// 友谊场按原始距离实开，敌车固定在远端，四次转边不能传送任一方、重置准星或改写共享边界。
{
  const originalBounds = { ...bounds }, b = duel('viper', 'fort', { bounds, frontGap }), enemyX = b.e.x;
  b.keys.left = true;
  for (let i = 0; i < 1000 && !b.cam.hold; i++) frame();
  assert(b.cam.hold);
  debug.step(0.25);
  assert(!b.cam.turn);
  b.keys.left = false;
  debug.step(0.6);
  assert(!b.cam.turn && !b.cam.hold);
  b.keys.left = true;
  for (let side = 1; side <= 4; side++) {
    const oldLeft = b.bounds.left;
    for (let n = 0; n < 1200 && !b.cam.turn; n++) frame();
    assert(b.cam.turn && oldLeft - b.bounds.left >= 640);
    assert.equal(b.e.x, enemyX);
    // 转场中在途弹继续匀速飞行，敌车和弹丸都不能随背景转动或重新生成。
    const x = b.p.x, shell = { x, y: 300, vx: 120, vy: 0, g: 0, from: b.p, to: b.e, weapon: b.p.weapons[0].m,
      weaponCell: b.p.weapons[0].cell, big: true, dmg: 1 };
    b.shots.push(shell);
    debug.step(0.5);
    assert(b.shots.includes(shell) && Math.abs(shell.x - x - 60) < 1e-6);
    assert(b.p.x < x && b.p.x > x - 100);
    assert(Math.abs((b.aim[0] - b.cam.x) * b.cam.z - b.aimScreen[0]) < 1e-6);
    debug.step(0.65);
    assert.equal(b.cam.side, side % 4);
    assert(!b.cam.turn && b.cam.x < oldLeft && b.cam.x + b.cam.w > enemyX + 384);
  }
  assert.deepEqual({ ...bounds }, originalBounds);
  assert.equal(b.p.events.corner, 4);
}
{
  const b = duel('viper', 'fort', { bounds });
  b.p.x -= 800;
  debug.step(1);
  assert(!b.cam.turn && !b.p.events.corner);
  debug.damage('p', 10, 6, 'body', 10000);
  b.keys.left = true;
  debug.step(1);
  assert(!b.cam.turn && !b.p.events.corner);
}
// 右侧用真实远程 AI 做第一次倒车；后两次强制保持倒车输入，检查冷却和全场上限。
{
  const b = duel('viper', 'fort', { bounds, style: 'kite', frontGap: 70 });
  b.gunLesson = false;
  b.e.x += 1600; b.p.x += 1600;
  debug.step(1.65);
  assert.equal(b.cam.side, 3);
  assert(b.bounds.right > bounds.right && b.e.events.corner === 1);
  b.gunLesson = true; b.e.dir = 1;
  for (const expected of [1, 2, 2]) {
    b.e.x = b.bounds.right;
    debug.step(1.7);
    assert.equal(b.e.events.corner, expected);
    assert.equal(b.cam.side, 4 - expected);
    b.t += 12;
  }
}
// 只给双方油门。留足加速距离才能反翻，轻蹭、等重或低重心均不会触发。
for (const [light, heavy, gap, flips] of [
  ['stilts', 'fort', 400, true], ['stilts', 'fort', 1, false],
  ['stilts', 'stilts', 400, false], ['viper', 'fort', 400, false],
]) {
  const b = duel(light, heavy, { frontGap: gap });
  b.keys.right = true; b.e.dir = -1;
  // 一像素间隔测轻触，首次贴合后收油，避免把后续八秒的持续顶推也算进撞击。
  if (gap === 1) {
    for (let i = 0; i < 60 && !b.contact; i++) frame();
    assert(b.contact);
    b.keys.right = false; b.e.dir = 0;
  }
  debug.step(8);
  assert.equal(!!b.p.events.tipped, flips);
  assert.equal(!!b.p.impactLift, flips);
  assert(!b.e.impactLift && b.moment !== 'recoil');
}
console.log(JSON.stringify({ rigs: rigs.length, single, four, corners: 4, aiCorners: 2, impacts: 4, friendly: '胜负与平局均未写档' }));
