/* 决赛用真实女王号对练，检查驾驶舱破防、巨炮锁点、换驾驶员与拆炮中断。 */
'use strict';
const assert = require('node:assert/strict');
const { SA } = require('./game-runtime').loadGame();
const { S, V, Battle } = SA, debug = Battle.debug;
S.load();
SA.go = () => {};
const stage = SA.Camp.stage(5, 5);
S.d.vehicle = V.clone(stage.vehicle);

// 只推迟陪练车的装填，避免自动副炮抢先打穿测试目标。双方车体和供能照常参与模拟。
function start(seed = 411, tactic = stage.challenge.tactic) {
  const b = debug.startSeeded({
    mode: 'campaign', stageKey: '5,5', boss: true, terrain: stage.terrain, style: stage.style, aim: stage.aim,
    enemyVehicle: stage.vehicle, statMultipliers: stage.statMultipliers, tactic, bounds: { left: 0, right: 1280 },
  }, seed);
  for (const w of b.p.weapons) b.p.timers[w.key] = 99;
  return b;
}
const shot = b => b.shots.find(s => s.weaponCell === b.e.phasePart);
function wait(test, seconds) {
  for (let i = 0; i < seconds * 60 && !test(); i++) debug.step(1 / 60);
  assert(test(), '女王号动作没有按时发生');
}
function hit(b, row, col, amount) {
  debug.damage('e', row, col + b.eShift, 'body', amount);
}

// 锁定后移动，直到离膛为止瞄点不追车。用实弹下落穿过原瞄点高度时的横坐标检验；
// 转炮允许一帧的角度误差，不能因为副驾驶接手便跳过预告、改瞄点或绕过物理。
function checkShot(b) {
  // 二阶段主动安排一次交接，避免随机选组恰好让主驾驶从头到尾控制巨炮。
  const transfer = !!b.e.events.secondPhase;
  if (transfer) {
    b.e.sel = 'cannon_heavy';
    b.e.retarget = 99;
    b.e.royalAim = null;
  }
  wait(() => b.e.royalAim, 10);
  if (transfer) assert(b.e.coGroups.includes('cannon_giant'), '这轮应由副驾驶先锁定巨炮');
  const { point: [x, y], fireAt } = b.e.royalAim;
  if (transfer) b.e.sel = 'cannon_giant';
  assert(Math.abs(fireAt - b.t - 1.45) < 0.02, '锁点后应给足 1.45 秒反应时间');
  wait(() => {
    if (shot(b)) return true;
    assert.equal(b.e.royalAim?.point[0], x);
    assert.equal(b.e.royalAim?.point[1], y);
    return false;
  }, 3);
  assert(b.t >= fireAt - 1e-8 && !b.e.royalAim);
  assert.equal(b.e.sel, 'cannon_giant', '主驾驶接管后仍应打向原处');
  const sh = shot(b), t = (Math.sqrt(sh.vy ** 2 + 2 * sh.g * (y - sh.y)) - sh.vy) / sh.g;
  assert(t > 0 && Math.abs(sh.x + sh.vx * t - x) < 4);
}

// 首轮检查移动时的锁点，打穿舱前甲后再检查第二轮交接。
const moving = start(418);
moving.keys.left = true;
checkShot(moving);
assert(moving.t >= 1.6 && moving.p.x < moving.p.homeX - 10);
debug.step(2.8);
assert(!shot(moving) && !moving.e.events.secondPhase);
hit(moving, 4, 12, 10000);
assert(moving.e.breached, '舱前甲被击穿就应突围，不必打到驾驶舱');
debug.step(0.2);
assert(moving.e.events.secondPhase && moving.e.events.rushIn && moving.e.taken < moving.e.startHp / 4);
assert(moving.e.phasePart.hp > 0);
checkShot(moving);
assert(moving.e.x < moving.e.homeX - 100);

// 背甲破损、驾驶舱擦伤都保留第一轮。驾驶舱破防后只加速一次，仍可直接击穿取胜。
const hurt = start(), cab = hurt.e.v.body[4][10 + hurt.eShift], hp = cab.hp;
// 正常按整车失血破盾时早已突围。单独移除舱盾，隔离验证驾驶舱实损的触发阈值。
assert.equal(hurt.e.bossShieldBroken, false);
hurt.e.bossShieldBroken = true;
hit(hurt, 2, 4, 10000);
hit(hurt, 4, 10, hp * 0.2);
debug.step(0.2);
assert(!hurt.e.events.secondPhase);
hit(hurt, 4, 10, hp * 0.1);
debug.step(0.2);
assert.equal(hurt.e.events.secondPhase, 1);
const speed = hurt.e.statMultipliers.speed;
hit(hurt, 4, 12, 10000);
debug.step(0.2);
assert.equal(hurt.e.statMultipliers.speed, speed);
hit(hurt, 4, 10, 10000);
assert.equal(cab.hp, 0);
assert(hurt.e.dead);

// 正式战中拆掉巨炮能取消未击发的预告。试装同一门炮的普通车没有女王战术。
const interrupted = start();
wait(() => interrupted.e.royalAim, 2);
hit(interrupted, 2, 5, 10000);
assert(!interrupted.e.royalAim);
debug.step(1.3);
assert(interrupted.e.events.secondPhase && !shot(interrupted));
// 锁点时断供，恢复后必须重新给出一整轮预告，不能继承旧倒计时。
const outage = start();
wait(() => outage.e.royalAim, 2);
const oldDue = outage.e.royalAim.fireAt, supply = outage.e.supply;
outage.e.supply = 0;
outage.e.store = 0;
debug.step(0.3);
assert(!outage.e.royalAim && !shot(outage));
outage.e.supply = supply;
wait(() => outage.e.royalAim, 1);
assert(outage.e.royalAim.fireAt > oldDue + 0.29);
debug.step(oldDue - outage.t + 0.1);
assert(!shot(outage) && outage.e.royalAim);
const other = start(411, null);
debug.step(1);
assert(!other.e.royalAim && !other.e.events.secondPhase);
console.log('女王号战术通过：巨炮锁点、转阶段、换组、拆炮中断及驾驶舱直杀。');
