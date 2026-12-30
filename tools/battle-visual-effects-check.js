/* 战斗画笔回归。只在独立虚拟机中记录采样，不启动浏览器、音频或真实存档。 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { loadGame } = require('./game-runtime');

function run() {
  // 真实规则只接入粒子与飘字画笔，关闭其余镜头、音效及额外命中演出，单独核对采样次序。
  let api, brush;
  const { SA, context } = loadGame({ battleView(value) {
    api = value;
    return { get effects() { return brush.effects; }, emit() {}, gameSpeed: () => 1 };
  } });
  for (const file of ['turn-view', 'battle-depth', 'battle-view']) {
    vm.runInContext(fs.readFileSync(require.resolve('../js/' + file + '.js'), 'utf8'), context);
  }
  brush = SA.BattleView.create(api);
  let draws = 0;
  context.Math = Object.create(Math);
  context.Math.random = () => {
    draws++;
    return 0.5;
  };

  // 不足半点的实扣仍产生六颗火星，横向偏移照常取样。正常扣血先发伤害通知，再由画笔显示数字。
  SA.go = () => {};
  SA.S.reset();
  const debug = SA.Battle.debug;
  const vehicle = SA.S.d.vehicle;
  const battle = debug.startSeeded({ mode: 'campaign', enemyVehicle: vehicle, terrain: 'flat' }, 841);
  const facts = [], samples = battle.parts;
  battle.onEvent = kind => facts.push(kind);
  const gun = battle.e.weapons[0];
  const hit = amount => debug.damage('e', gun.r, gun.c, gun.layer, amount);
  const before = draws;
  hit(0.25);
  assert.equal(draws - before, 19);
  assert.equal(samples.length, 6);
  assert(samples.every(item => item.type === 'spark' && item.vx === 0 && item.vy === -80));
  hit(2);
  assert.equal(battle.dmg.length, 1);
  assert.equal(battle.dmg[0].v, 2);
  assert.equal(samples.length, 12);
  assert.equal(facts.filter(kind => kind === 'hit').length, 2);
  assert(!facts.some(kind => kind === 'part' || kind === 'text'));

  // 平射与高抛使用不同的采样数。平射制退器两侧各喷三团汽，近地炮口才带出六团尘土。
  const effects = brush.effects;
  const bursts = [
    { up: false, shell: true, particles: 23, samples: 92 },
    { up: true, shell: true, particles: 17, samples: 84 },
    { up: false, shell: false, particles: 3, samples: 15 },
  ];
  for (const burst of bursts) {
    const start = draws;
    samples.length = 0;
    effects.muzzleBurst({ x: 600, y: 610 }, -1, burst.up, burst.shell);
    assert.equal(samples.length, burst.particles);
    assert.equal(draws - start, burst.samples);
    assert.equal(samples[0].x, 595);
    assert.equal(samples[0].y, burst.up ? 606 : 610);
    assert.equal(samples.filter(item => item.type === 'steam').length, burst.shell && !burst.up ? 6 : 0);
  }

  // 两台车的计时独立。第二次制动应只抑制同车的扬尘，不能连带另一辆车。
  samples.length = 0;
  effects.brakeDust(battle.p, 1 / 60);
  effects.brakeDust(battle.p, 1 / 60);
  effects.brakeDust(battle.e, 1 / 60);
  assert.equal(samples.length, 2);

  // 无头模拟和未挂载画布的回放都不分配弹迹，也不能借用真人画笔或调用表现随机源。
  const baseline = draws;
  samples.length = 0;
  const options = {
    p: vehicle, e: vehicle, seed: 5001, terrain: 'flat', frontGap: 350,
    raceReport: true, telemetry: true, returnVehicle: true,
  };
  const check = state => {
    for (const shot of state.shots) assert(!Object.hasOwn(shot, 'trail'));
  };
  const result = SA.Battle.simulate({ ...options, onStep: check });
  const playback = debug.playback(options);
  while (!playback.done) {
    playback.step();
    check(playback.state);
  }
  assert.equal(playback.result.winner, result.winner);
  assert.equal(playback.result.t, result.t);
  assert.deepEqual(playback.result, result);
  playback.dispose();
  assert.equal(samples.length, 0);
  assert.equal(draws, baseline);

  // 为独立画布接入真实预览和工坊画笔，只通过公共回调记录在途位置，不访问画笔内部的历史数组。
  vm.runInContext(fs.readFileSync(require.resolve('../js/mod-view.js'), 'utf8'), context);
  SA.Scenes = { pick: () => ({}) };
  const createView = SA.BattleView.create;
  let positions = 0;
  SA.BattleView.create = value => ({
    preview(canvas) {
      const renderer = createView(value).preview(canvas);
      const trace = renderer.traceShot;
      renderer.traceShot = shot => {
        assert(Number.isFinite(shot.x) && Number.isFinite(shot.y));
        positions++;
        trace(shot);
      };
      return renderer;
    },
  });
  const attached = debug.playback(options);
  attached.attach(context.document.createElement('canvas'));
  while (!attached.done) {
    attached.step();
    check(attached.state);
  }
  assert(positions > 5);
  assert.equal(attached.result.winner, result.winner);
  assert.equal(attached.result.t, result.t);
  assert.deepEqual(attached.result, result);
  attached.dispose();
}

if (require.main === module) {
  run();
  console.log('命中飘字、炮口采样、车辆计时和无头回放隔离通过。');
}
module.exports = { run };
