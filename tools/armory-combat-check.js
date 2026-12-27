/* 十件车载装备的正式战斗回归。只使用真实构车、输入和既有调试回放接口。
 * 运行 node tools/armory-combat-check.js，不写用户存档，不向战斗源码注入代码。
 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');

function run() {
  const { SA } = loadGame();
  SA.S.reset(); SA.go = () => {};
  const debug = SA.Battle.debug, tick = () => debug.step(1 / 60);
  const cells = (v, id) => {
    const out = [];
    SA.V.each(v, (cell, r, c, layer) => { if (cell.id === id) out.push({ cell, r, c, layer }); });
    return out;
  };
  function put(v, id, r, c) {
    const result = SA.V.place(v, id, r, c);
    assert(result.ok, `${id}@${r},${c} 摆放失败 ${result.reason}`);
  }
  function chassis(name) {
    const v = SA.V.create(name);
    for (const c of [4, 6, 8, 10]) put(v, 'track', 10, c);
    return v;
  }
  function gunCar(id) {
    const v = chassis(id);
    put(v, 'boiler', 8, 4); put(v, 'helmet', 7, 4);
    put(v, id, id === 'siege_cannon' ? 8 : 9, 9);
    assert(SA.V.stats(v).canDeploy, `${id} 实射车不能出战`);
    return v;
  }
  function targetCar({ dual = false, armor = false } = {}) {
    const v = chassis('水炮目标');
    put(v, 'boiler', 8, 8); put(v, 'helmet', 7, 8); put(v, 'mg_s', 7, 9);
    if (dual) put(v, 'boiler', 8, 6);
    // 水罐是真实合法的非甲遮挡。其水量、耐久在命中前后均须保持原样。
    put(v, armor ? 'armor' : 'tank_tall', 8, 10);
    assert(SA.V.stats(v).canDeploy, '目标车不能出战');
    return v;
  }
  function start(id, target = targetCar(), seed = 7129) {
    SA.S.d.vehicle = gunCar(id);
    const b = debug.startSeeded({ mode: 'friendly', enemyVehicle: target, enemyName: target.name,
      style: 'turtle', terrain: 'flat' }, seed);
    b.headless = true;
    b.e.x -= 180; b.e.homeX = b.e.goalX = b.e.x; b.e.moveT = 1000; b.e.hold = true;
    for (const w of b.e.weapons) b.e.timers[w.key] = 1000;
    return b;
  }
  function aim(b) {
    const boiler = cells(b.e.v, 'boiler').at(-1);
    const [x] = debug.cellCenter('e', boiler.r, boiler.c), [, y] = debug.muzzle('p');
    b.aimScreen = [(x - b.cam.x) * b.cam.z, (y - b.cam.y) * b.cam.z];
  }
  function until(b, predicate, seconds = 3) {
    for (let i = 0; i < seconds * 60 && !predicate(); i++) { aim(b); tick(); }
    assert(predicate(), `等待 ${seconds} 秒后条件未达成，战斗状态 ${JSON.stringify({ t: b.t, done: b.done, reason: b.e.reason })}`);
  }
  function trigger(b) { aim(b); b.keys.tap = true; }
  function water(dual, armor) {
    const b = start('water_cannon', targetCar({ dual, armor }));
    const before = cells(b.e.v, 'boiler').map(x => x.cell.hp), supplied = b.e.supply, x = b.e.x;
    const front = cells(b.e.v, armor ? 'armor' : 'tank_tall')[0].cell, frontHp = front.hp;
    const waterBefore = b.p.water;
    trigger(b); until(b, () => b.p.events.fire > 0);
    const quenched = cells(b.e.v, 'boiler').filter(x => x.cell.quench > 0);
    assert.equal(quenched.length, armor ? 0 : 1, armor ? '装甲未挡住水束' : `水束未穿过非甲水罐浇到第一座炉 ${JSON.stringify({ stream: b.streams?.map(s => [s.x, s.y, s.tx, s.ty]), boiler: cells(b.e.v, 'boiler').map(c => debug.cellCenter('e', c.r, c.c)), muzzle: debug.muzzle('p') })}`);
    assert.deepEqual(cells(b.e.v, 'boiler').map(x => x.cell.hp), before, '水炮直接扣除锅炉耐久');
    assert.equal(front.hp, frontHp, '水炮损伤非甲水罐或前甲');
    assert.equal(b.e.vx, 0, '水束给目标施加了推力');
    assert.equal(b.e.x, x, '水束推动了目标车');
    assert.equal(b.p.water, waterBefore, '水炮挪用了散热储水');
    const coldAt = b.t;
    if (!armor) {
      assert.equal(b.e.supply, dual ? supplied / 2 : 0, '逐炉熄火后的供能比例错误');
      until(b, () => b.t >= coldAt + 2.35);
      assert(quenched[0].cell.quench > 0, '熄火未保持 2.5 秒');
      assert(!b.e.dead && !b.surrender, '临时熄火造成死亡或投降');
      until(b, () => quenched[0].cell.quench <= 0, 0.4);
      assert(Math.abs(b.t - coldAt - 2.5) < 0.05, '复燃时间偏离 2.5 秒');
      assert.equal(b.e.supply, supplied, '复燃后未恢复供能');
    }
    return { armor, dual, hit: quenched.length, restored: b.e.supply === supplied };
  }
  function scatter() {
    const b = start('scatter_gun');
    trigger(b); until(b, () => b.p.events.fire > 0);
    const shots = b.shots.filter(x => x.from === b.p);
    assert.equal(b.p.events.fire, 7, '一次七管齐射没有计入七发');
    assert.equal(shots.length, 7, '同一帧没有生成七颗真实弹丸');
    assert(shots.every(x => !(x.delay > 0)), '七管被实现为延迟连射');
    assert.equal(new Set(shots.map(x => x.vy / x.vx)).size, 7, '七发未沿扇面分开');
    return { pellets: shots.length, sameFrame: true };
  }
  function siege() {
    const b = start('siege_cannon'), vx = b.p.vx;
    trigger(b); const began = b.t;
    while (b.t < began + 0.75) { aim(b); tick(); assert.equal(b.p.events.fire, 0, '蓄压完成前提前开火'); }
    until(b, () => b.p.events.fire > 0, 2);
    assert(b.t - began >= SA.MODULES.siege_cannon.chargeTime, '未等待额定蓄压时间');
    assert.equal(b.p.events.fire, 1, '破城炮单发变成连发');
    assert(b.p.vx < vx, '破城炮击发后没有实际后坐');
    return { delay: b.t - began, recoil: b.p.vx };
  }
  function slope() {
    const v = targetCar({ armor: true });
    // 换成完整 2×2 承载甲，保证斜甲通过正式侧挂检查，再让机炮打在甲面高度。
    v.body[8][10] = null;
    put(v, 'armor_heavy', 8, 10); put(v, 'slope_armor', 8, 10);
    const b = start('mg_s', v), plate = cells(b.e.v, 'slope_armor')[0].cell;
    const host = cells(b.e.v, 'armor_heavy')[0].cell, hp = [plate.hp, host.hp];
    b.keys.fire = true;
    until(b, () => b.p.events.ricochet > 0, 2);
    assert.deepEqual([plate.hp, host.hp], hp, '轻弹穿过斜甲损伤了甲体或承载甲');
    return { bounced: b.p.events.ricochet, hostIntact: true };
  }
  /** 先验证整车提示，再从真实武器损毁进入布雷战。两边的电脑都不能在仍可倒车布雷时判负。 */
  function driveWeapons() {
    const empty = SA.Config.text('vehicle_36768053c9a3');
    const v = chassis('仅靠驾驶攻击');
    put(v, 'boiler', 8, 8); put(v, 'helmet', 7, 8);
    assert(SA.V.stats(v).warnings.includes(empty), '无攻击件的履带车漏报了无武器');
    const ram = SA.V.clone(v);
    put(ram, 'bucket', 10, 12);
    const legs = SA.V.create('双足踢击'), r = SA.V.chassisRow('biped');
    put(legs, 'biped', r, 6); put(legs, 'boiler', r - 2, 6); put(legs, 'helmet', r - 3, 6);
    put(v, 'mine_layer', 8, 4);
    for (const car of [ram, legs, v]) {
      const s = SA.V.stats(car);
      assert(s.canDeploy && s.topSpeed > 0 && !s.warnings.includes(empty), `${car.name} 能靠驾驶攻击却被提示无武器`);
      assert.equal(s.gunGroups, 0, '驾驶攻击不应占用炮组');
    }
    put(v, 'mg_s', 7, 9);
    for (const side of ['e', 'p']) {
      SA.S.d.vehicle = side === 'p' ? v : targetCar();
      const b = debug.startSeeded({ mode: 'friendly', enemyVehicle: side === 'e' ? v : targetCar(),
        style: 'sniper', terrain: 'flat', boss: true }, 7129);
      b.headless = true;
      const s = b[side], other = side === 'p' ? b.e : b.p;
      s.isAI = true; s.style = 'sniper';
      for (const w of other.weapons) other.timers[w.key] = 1000;
      const gun = s.weapons[0];
      debug.damage(side, gun.r, gun.c, gun.layer, 10000);
      assert(s.armed && !s.weapons.length && !s.water, '未进入失炮、无水的布雷情形');
      tick();
      assert(!s.dead && !b.ending, `${side} 仍能布雷却被提前判负`);
      for (let i = 0; i < 600 && !b.mines.length && !b.ending; i++) tick();
      assert(b.mines.some(mine => mine.from === s), `${side} 失炮后仍在原处等待，未主动布雷`);
    }
    return { ram: true, kick: true, mines: true };
  }
  function mines() {
    const v = chassis('后退布雷车');
    put(v, 'mine_layer', 8, 4); put(v, 'boiler', 8, 8); put(v, 'helmet', 7, 8);
    assert(SA.V.stats(v).canDeploy, '布雷车不能出战');
    SA.S.d.vehicle = v;
    const b = debug.startSeeded({ mode: 'friendly', enemyVehicle: targetCar(), enemyName: '远端目标', style: 'turtle', terrain: 'flat' }, 7129);
    b.headless = true; b.e.hold = true; b.e.moveT = 1000; b.e.goalX = b.e.x;
    for (const w of b.e.weapons) b.e.timers[w.key] = 1000;
    b.keys.left = true;
    for (let i = 0; i < 180 && !b.mines?.length; i++) tick();
    assert.equal(b.mines?.length, 1, '有动力倒车未在车尾放出一枚雷');
    const mine = b.mines[0];
    assert.strictEqual(mine.from, b.p, '地雷没有保留所属方');
    assert(b.p.vx < 0 && mine.damage === SA.MODULES.mine_layer.mineDamage, '地雷未沿用真实后退与伤害参数');
    b.keys.left = false;
    for (let i = 0; i < 120; i++) tick();
    assert.equal(b.mines.length, 1, '停止倒车后仍连续布雷或提前耗尽冷却');
    assert.equal(b.p.taken, 0, '布雷车被自己的雷伤害');
    // 锁定雷的原落点，让布雷车退到后方，再让敌方接地履带碾过，确认真实扣血且只触发一次。
    b.p.x -= 350;
    const front = cells(b.e.v, 'track').at(-1);
    b.e.x += mine.x - debug.cellCenter('e', front.r, front.c)[0];
    b.e.homeX = b.e.goalX = b.e.x;
    const hp = front.cell.hp;
    tick();
    assert.equal(b.mines.length, 0, '敌车压过后未移除机械雷');
    assert(front.cell.hp < hp && b.p.dealt > 0, '机械雷未伤害敌车底盘');
    const loss = hp - front.cell.hp;
    tick();
    assert.equal(hp - front.cell.hp, loss, '同一枚机械雷重复扣血');
    return { deployed: 1, ownerSafe: true, loss };
  }

  // 辅助件使用正式侧挂和出战校验。前置小炮只供支撑脚实射，目标不主动开火。
  function gearCar(id = null) {
    const v = chassis(id || '辅助件基准车');
    put(v, 'boiler', 8, 4); put(v, 'helmet', 7, 4);
    put(v, 'armor_heavy', 8, 6); put(v, 'cannon_s', 9, 10);
    if (id) put(v, id, 8, 6);
    assert(SA.V.stats(v).canDeploy, `${id} 辅助件车不能出战`);
    return v;
  }
  function startGear(id) {
    SA.S.d.vehicle = gearCar(id);
    const enemy = targetCar();
    const b = debug.startSeeded({ mode: 'friendly', enemyVehicle: enemy, enemyName: enemy.name,
      style: 'turtle', terrain: 'flat' }, 7130);
    b.headless = true; b.e.hold = true; b.e.moveT = 1000; b.e.goalX = b.e.x;
    for (const w of b.e.weapons) b.e.timers[w.key] = 1000;
    return b;
  }
  function flywheel() {
    const b = startGear('flywheel'), wheel = cells(b.p.v, 'flywheel')[0].cell;
    until(b, () => wheel.energy >= 17, 4);
    const charged = wheel.energy, phase = wheel.workPhase;
    assert(phase > 0, '飞轮储能后未旋转');
    b.keys.right = true;
    until(b, () => b.p.wheelBoost > 0, 0.4);
    assert(wheel.energy < charged, '飞轮助推时未消耗所储能量');
    assert(b.p.effects.flywheel.energy > 0, '飞轮实际助推没有计入能量');
    until(b, () => b.p.vx > 0, 1);
    b.keys.right = false;
    until(b, () => wheel.energy >= charged, 4);
    assert.equal(b.p.wheelBoost, 0, '结束加速后飞轮仍持续施加助推');
    return { charged, energySpent: b.p.effects.flywheel.energy, recharged: wheel.energy };
  }
  function reverseJet() {
    const b = startGear('reverse_jet'), jet = cells(b.p.v, 'reverse_jet')[0].cell;
    for (let i = 0; i < 35; i++) tick();
    assert.equal(b.p.effects.reverse_jet.fire, 0, '静止时反冲推进器自行点火');
    b.keys.left = true;
    until(b, () => b.p.effects.reverse_jet.fire === 1, 0.5);
    assert(b.p.vx < -20 && jet.workPhase === 0.5, '倒车未得到反冲或喷口工作相位');
    const ready = jet.jetReady;
    b.keys.left = false;
    until(b, () => jet.workPhase === 0, 0.7);
    b.keys.left = true;
    for (let i = 0; i < 12; i++) tick();
    assert.equal(b.p.effects.reverse_jet.fire, 1, '冷却中反复倒车叠加喷射');
    assert.equal(jet.jetReady, ready, '冷却中重新开始计时');
    b.keys.left = false;
    until(b, () => b.t >= ready + 0.05, 4);
    b.keys.left = true;
    until(b, () => b.p.effects.reverse_jet.fire === 2, 0.5);
    assert(jet.jetReady > ready, '冷却结束后推进器未重新就绪');
    return { firings: b.p.effects.reverse_jet.fire, cooldown: 3.5 };
  }
  function smoke() {
    const b = startGear('smoke_stack'), mounted = cells(b.p.v, 'smoke_stack')[0], stack = mounted.cell;
    const host = cells(b.p.v, 'armor_heavy')[0];
    // 通过既有调试伤害入口进入真实扣血和功能刷新链路，检查受伤、冷却及损毁。
    debug.damage('p', host.r, host.c, 'body', 1); tick();
    const ready = b.p.smokeReady;
    assert(b.p.screen > 2.3 && stack.workPhase === 0.5, `受伤后没有开启烟幕 ${JSON.stringify({ready:b.p.smokeReady,screen:b.p.screen,phase:stack.workPhase,supply:b.p.supply,t:b.t,gear:b.p.gear.map(g=>g.cell.id),fx:b.p.effects.smoke_stack})}`);
    assert.equal(b.p.effects.smoke_stack.fire, 1, '烟幕未记下实际触发');
    for (let i = 0; i < 30; i++) tick();
    const left = b.p.screen;
    debug.damage('p', host.r, host.c, 'body', 1); tick();
    assert(b.p.screen < left && b.p.smokeReady === ready, '冷却期内受伤重置烟幕时长');
    until(b, () => b.p.screen === 0, 3);
    assert.equal(stack.workPhase, 0, '烟幕结束后烟门没有复位');
    debug.damage('p', host.r, host.c, 'body', 1); tick();
    assert.equal(b.p.screen, 0, '八秒冷却结束前再次发烟');
    until(b, () => b.t >= ready + 0.05, 6);
    debug.damage('p', host.r, host.c, 'body', 1); tick();
    assert.equal(b.p.effects.smoke_stack.fire, 2, '烟幕冷却结束后不能再次触发');
    debug.damage('p', mounted.r, mounted.c, 'side', stack.hp + 1); tick();
    assert.equal(b.p.screen, 0, '烟幕器损毁后仍提供遮蔽');
    return { firings: b.p.effects.smoke_stack.fire, destroyedStopsScreen: true };
  }
  function stabilizer() {
    const b = startGear('stabilizer'), foot = cells(b.p.v, 'stabilizer')[0].cell;
    until(b, () => b.p.braced, 1);
    assert.equal(foot.workPhase, 0.38, '驻车支撑脚没有完全落下');
    trigger(b); until(b, () => b.p.events.fire > 0, 1);
    const bracedImpulse = Math.abs(b.p.vx) * b.p.mass;
    assert(bracedImpulse > 0, '支撑脚错误地完全消除了火炮反冲');
    b.keys.right = true;
    until(b, () => !b.p.braced && foot.workPhase === 0, 1);
    until(b, () => b.p.vx > 0, 1);
    b.keys.right = false;
    until(b, () => b.p.braced, 3);
    const base = startGear(null);
    for (let i = 0; i < 35; i++) tick();
    trigger(base); until(base, () => base.p.events.fire > 0, 1);
    const plainImpulse = Math.abs(base.p.vx) * base.p.mass;
    assert(Math.abs(bracedImpulse / plainImpulse - 0.25) < 0.02,
      `支撑脚未将后坐冲量降至四分之一 ${bracedImpulse}/${plainImpulse}`);
    return { bracedImpulse, plainImpulse, redeployed: true };
  }
  function buffer() {
    function armored(name, fitted) {
      const v = targetCar({ armor: true }); v.name = name;
      v.body[8][10] = null; put(v, 'armor_heavy', 8, 10);
      if (fitted) put(v, 'buffer_armor', 8, 10);
      assert(SA.V.stats(v).canDeploy, `${name} 不能出战`);
      return v;
    }
    SA.S.d.vehicle = armored('碰撞车', false);
    const enemy = armored('缓冲甲目标', true);
    const b = debug.startSeeded({ mode: 'friendly', enemyVehicle: enemy, enemyName: enemy.name,
      style: 'turtle', terrain: 'flat' }, 7131);
    b.headless = true; b.e.hold = true; b.e.moveT = 1000; b.e.goalX = b.e.x;
    for (const w of [...b.p.weapons, ...b.e.weapons]) (b.p.weapons.includes(w) ? b.p : b.e).timers[w.key] = 1000;
    const cover = cells(b.e.v, 'buffer_armor')[0].cell, host = cells(b.e.v, 'armor_heavy')[0].cell;
    // 每次以同一全速、一像素间距接触。避开低于 105 时的连续蹭撞衰减，单独检验缓冲甲复位。
    function impact() {
      const front = cells(b.p.v, 'armor_heavy')[0], rear = cells(b.e.v, 'armor_heavy')[0];
      const [px] = debug.cellCenter('p', front.r, front.c), [ex] = debug.cellCenter('e', rear.r, rear.c);
      b.e.x -= ex - px - 49; b.e.homeX = b.e.goalX = b.e.x;
      b.p.vx = 140; b.e.vx = 0;
      const hp = host.hp;
      for (let i = 0; i < 5 && host.hp === hp; i++) tick();
      assert(host.hp < hp, '碰撞未打中缓冲甲的承载装甲');
      return hp - host.hp;
    }
    function separate() {
      b.e.x += 80; b.e.homeX = b.e.goalX = b.e.x; b.p.vx = b.e.vx = 0;
      for (let i = 0; i < 30; i++) tick();
    }
    const first = impact(), firstAt = cover.impactAt;
    assert(firstAt >= 0 && cover.workPhase >= 0.52, '正面碰撞未压缩缓冲甲');
    separate();
    const second = impact();
    assert.equal(cover.impactAt, firstAt, '复位前第二撞重新获得缓冲');
    assert(second > first * 1.3, `复位前第二撞没有承受更大伤害 ${first}/${second}`);
    separate();
    until(b, () => b.t > firstAt + 2.55, 3);
    assert.equal(cover.workPhase, 0, '缓冲甲在 2.5 秒后未复位');
    const third = impact();
    assert(cover.impactAt > firstAt && third < second * 0.8, '复位后下一撞未重新缓冲');
    assert(Math.abs(third - first) < 0.01, '同速复位后的减伤效果与首撞不一致');
    return { first, unready: second, reset: third };
  }
  return { water: [water(false, false), water(true, false), water(false, true)], scatter: scatter(), slope: slope(), driveWeapons: driveWeapons(), mines: mines(), siege: siege(),
    flywheel: flywheel(), reverseJet: reverseJet(), smoke: smoke(), stabilizer: stabilizer(), buffer: buffer() };
}
module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
