/* 在公开示例的独立副本上发射实弹，核对变形炮座、跨格弹段、零值与装填。 */
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { readSource } = require('./mod-validate');
const { SA } = require('./game-runtime').loadGame();
const source = readSource(path.join(__dirname, '../modding/examples/ironworks'));
const request = { packId: 'ironworks', playerId: 'anvil', stageId: 'duel', seed: 48 };

// 只编辑公开清单。装车、排炮和命中都交给真实会话，不注入内部战斗状态。
function mount(edit) {
  const data = JSON.parse(source.manifest);
  edit(data, data.parts.find(part => part.id === 'comet'));
  const session = SA.ModRuntime.mount([{ manifest: JSON.stringify(data), files: source.files }]);
  assert(session.ok, JSON.stringify(session.diagnostics));
  return session;
}

function next(player, type) {
  while (!player.done) {
    player.step();
    const event = player.state.presentation.find(row => row.type === type && row.shot.from === player.state.p);
    if (event) return event;
  }
  assert.fail('未观察到玩家弹丸事件 ' + type);
}

// 缩成单行后耳轴随图像上移。两次均射向第八行，两行炮在这一行露出宿主甲，单行炮则露出炮身。
for (const height of [1, 2]) {
  const session = mount(data => {
    for (const blueprint of data.blueprints) {
      const gun = data.parts.find(part => part.id === blueprint.cells[0].part);
      gun.template = 'side_cannon';
      gun.stats = { height, weight: 200, damage: 30, speed: 2000, gravity: 0, recoil: 0, heat: 0, spread: 0 };
      delete gun.effects;
      blueprint.cells[0] = { part: gun.id, row: 8, col: 9 };
    }
  });
  const player = session.preview({ ...request, seed: 3 });
  const hit = next(player, 'impact');
  assert.equal(hit.cell.id, height === 1 ? 'side_cannon' : 'armor');
  session.dispose();
}

// 取消爆风、穿深与对手附效，单独观察第一发。基础平地的一子格临界速度为每秒 2880 像素。
function duel(stats, effects) {
  const session = mount((data, gun) => {
    Object.assign(gun.stats, {
      speed: 20000, gravity: 0, burst: 1, burstGap: 0, recoil: 0, heat: 0, damage: 77,
      blastRadius: 0, spread: 0, power: 0, penetration: 0, reload: 3, ...stats,
    });
    if (effects) gun.effects = effects;
    else delete gun.effects;
    const enemy = data.parts.find(part => part.id === 'frost');
    enemy.stats.damage = 0;
    delete enemy.effects;
  });
  return session.preview(request);
}

for (const speed of [2879, 2880, 2881, 20000]) {
  const player = duel({ speed });
  const { shot, cell } = next(player, 'impact');
  assert.equal(shot.g, 0);
  assert(Math.abs(Math.hypot(shot.vx, shot.vy) - speed) < 1e-6);
  assert.equal(cell.id, 'armor', '首发越过了前甲，速度 ' + speed);
  assert.equal(shot.contact.t < 1, speed >= 2880, '临界速度下应按实际步长决定是否扫掠');
  assert.equal(player.state.e.taken, 470 - cell.hp);
  player.dispose();
}

// 非零后坐确实改变整车运动。反向重力连续改变在途速度，不能只在面板上改系数。
const rising = duel({ speed: 2000, gravity: -2 });
const round = next(rising, 'launch').shot;
const initial = round.vy;
rising.step();
assert(Math.abs(round.vy - initial + 2 * SA.K.GRAVITY * rising.dt) < 1e-6);
rising.dispose();
const recoil = duel({ recoil: 10000 });
next(recoil, 'launch');
assert(recoil.state.p.vx < 0 && recoil.state.p.tipV > 0);
while (!recoil.done) recoil.step();
assert.equal(recoil.state.p.failureType, 'topple');
recoil.dispose();

// 零直伤、零爆风不应屏蔽声明的附效。下一步只结算一段灼烧，两发子弹照常离膛且不再分裂。
const combo = duel({ damage: 0 }, [
  { kind: 'burn', damage: 30, heat: 0, duration: 0.2 },
  { kind: 'split', count: 2, spread: 0, damageScale: 1 },
]);
const target = next(combo, 'impact').cell;
assert.equal(combo.state.e.taken, 0);
const hp = target.hp;
combo.step();
assert.equal(hp - target.hp, 30 * combo.dt);
assert.equal(combo.state.presentation.filter(row => row.type === 'launch' && row.shot.fragment).length, 2);
assert(!combo.state.shots.some(shot => shot.fragment));
combo.dispose();

// 只比较实弹离膛时刻。间隔为零的三发同帧，缩短装填会让下一轮提前。
function launches(reload, burstGap) {
  const player = duel({ damage: 0, burst: 3, burstGap, reload });
  const times = [];
  while (!player.done && times.length < 4) {
    player.step();
    for (const row of player.state.presentation) {
      if (row.type === 'launch' && row.shot.from === player.state.p) times.push(player.state.t);
    }
  }
  player.dispose();
  assert(times.length >= 4);
  return times;
}
const fast = launches(0.5, 0);
const slow = launches(3, 0);
const delayed = launches(3, 0.15);
assert(fast[0] === fast[1] && fast[1] === fast[2]);
assert(fast[3] < slow[3]);
assert(delayed[0] < delayed[1] && delayed[1] < delayed[2]);
assert.equal(delayed[3], slow[3]);

// 同一组原装件分别直接开战、仅绑定媒体、显式填写原型弹道。逐字段比较战报，含双方伤害与开火。
const rows = [[6, 7, 'cannon'], [8, 5, 'boiler'], [8, 7, 'cockpit'], [8, 9, 'armor_heavy'],
  [10, 5, 'track'], [10, 7, 'track'], [10, 9, 'track']];
const original = SA.V.fromPreset('', rows);
const report = SA.Battle.simulate({ p: original, e: original, terrain: 'flat', eStyle: 'sniper', seed: request.seed });
for (const explicit of [false, true]) {
  const session = mount((data, gun) => {
    for (const blueprint of data.blueprints) {
      blueprint.cells = rows.map(([row, col, id]) => ({ row, col, part: id === 'cannon' ? gun.id : id }));
    }
    delete gun.effects;
    if (explicit) gun.stats = { speed: SA.MODULES.cannon.v, gravity: SA.MODULES.cannon.g };
    else delete gun.stats;
  });
  assert.deepEqual(session.simulate(request), report);
  session.dispose();
}
console.log('侧炮受击、跨格弹道、反冲、零伤害附效、连发与原装战报对照通过。');
