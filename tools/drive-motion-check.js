/* 运动回归。用固定步推进真实动画器，检查送绘坐标和真实落足，绝不写玩家档。 */
'use strict';

const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { SA } = loadGame();
const motion = SA.Dyn;
const dt = 1 / 60;
const close = (actual, expected) => assert(Math.abs(actual - expected) < 1e-7, actual + ' ≠ ' + expected);

function chassis(chassisId, facing = 1) {
  return {
    chassisId, facing, x: 0, anim: motion.animator(),
    gnd: { '10,0': [0, 0, 0, 0] }
  };
}

// 每一帧只结算碰撞和边界修正后的实车净位移。原地顶墙、悬空与抛落都不能记进链条。
function move(car, dx, traction = 1) {
  motion.beginDrive(car);
  car.anim.drive.traction = traction;
  car.x += dx;
  motion.commitDrive(car, dt);
  return motion.drivePose(car);
}

const track = chassis('track');
move(track, -20, 0.8);
close(track.anim.phase, -16);
for (let index = 0; index < 120; index++) {
  move(track, index % 2 ? -0.15 : 0.15);
  close(track.anim.phase, -16);
}
assert.equal(track.anim.drive.moving, false);
for (let index = 0; index < 50; index++) move(track, 0.05);
close(track.anim.phase, -13.5);
track.airDuration = 1;
move(track, -4);
close(track.anim.phase, -13.5);
track.airDuration = 0;
move(track, 400);
close(track.anim.phase, -13.5);

// 位移方向由车头在世界中的朝向决定。同一帧中，任何一对支撑腿都应在地面原处。
let contacts = 0;
for (const facing of [-1, 1]) {
  for (const direction of [-1, 1]) {
    const car = chassis('quad', facing);
    let previous = null;
    for (let index = 1; index <= 300; index++) {
      const dx = direction * (1.4 + Math.sin(index / 13));
      const pose = move(car, dx);
      close(pose.dyn.phase * 2 * pose.stride / Math.PI, car.x * facing);
      const feet = pose.gnd['10,0'].feet;
      for (const [leg, [x, lift]] of feet.entries()) {
        const before = previous?.[leg];
        if (!before || lift || before[1]) continue;
        close(dx + facing * (x - before[0]), 0);
        contacts++;
      }
      previous = feet;
    }
    for (let index = 0; index < 30; index++) move(car, 0);
    const stopped = motion.drivePose(car);
    assert.equal(stopped.moving, false);
    stopped.gnd['10,0'].feet.forEach(([x, lift], leg) => {
      close(x, previous[leg][0]);
      close(lift, 0);
    });
  }
}
assert(contacts > 2000);

// 连续底盘的相邻节应交替迈步。断开的下一段重新起步，不能依赖对象枚举次序。
{
  const car = chassis('quad');
  car.gnd['10,12'] = [0, 0, 0, 0];
  car.gnd['10,4'] = [0, 0, 0, 0];
  const entry = motion.drivePose(car, { offset: 21, speed: 42 });
  const running = move(car, -21);
  for (const { gnd } of [entry, running]) {
    const rear = gnd['10,0'].feet;
    const adjacent = gnd['10,4'].feet;
    assert.notDeepEqual(rear, adjacent);
    assert.deepEqual(rear[0], adjacent[1]);
    assert.deepEqual(rear[1], adjacent[0]);
    assert.deepEqual(rear, gnd['10,12'].feet);
  }
}

// 伏击、普通入场、长图反向进场与跳句共用绝对偏移。静止的物理锁足必须原样交还。
for (const chassisId of ['track', 'quad']) {
  for (const facing of [-1, 1]) {
    const car = chassis(chassisId, facing);
    const initial = [[2, 0], [-1, 0], [0, 1], [3, 0]];
    car.gnd.planted = chassisId === 'quad';
    if (car.gnd.planted) car.gnd['10,0'].feet = initial;
    const snapshot = JSON.stringify(car.gnd);
    for (const entry of [-300, 318.67, -180]) {
      for (let index = 0; index <= 180; index++) {
        const offset = entry * (1 - index / 180) ** 2;
        const pose = motion.drivePose(car, { offset, speed: 2 * Math.abs(entry) * (180 - index) / 540 });
        const distance = chassisId === 'quad' ? pose.dyn.phase * 2 * pose.stride / Math.PI : pose.dyn.phase;
        close(distance, offset * facing);
        if (car.gnd.planted && index === 180) assert.deepEqual(pose.gnd['10,0'].feet, initial);
        close(car.anim.phase, 0);
        assert.equal(JSON.stringify(car.gnd), snapshot);
      }
    }
    assert.equal(motion.drivePose(car).gnd, car.gnd);
  }
}
console.log(JSON.stringify({ contacts, entry: true, reverse: true, stop: true, noise: true }));
