// 工坊实战验收。只使用公开示例的副本，走正式装配、命中、换局与存档边界。
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { readSource } = require('./mod-validate');
const { SA, context } = require('./game-runtime').loadGame();
const brass = readSource(path.join(__dirname, '../modding/examples/brassworks'));
const iron = readSource(path.join(__dirname, '../modding/examples/ironworks'));

function sourceWith(original, edit) {
  const manifest = JSON.parse(original.manifest);
  edit(manifest);
  return { manifest: JSON.stringify(manifest), files: original.files };
}

function mount(source) {
  const session = SA.ModRuntime.mount([source]);
  assert.equal(session.ok, true, JSON.stringify(session.diagnostics));
  return session;
}

const duel = { packId: 'brassworks', playerId: 'scout', stageId: 'duel', seed: 48 };
const artillery = { packId: 'ironworks', playerId: 'anvil', stageId: 'duel', seed: 48 };

function trace(session, request) {
  const player = session.preview(request);
  const launches = [];
  while (!player.done) {
    player.step();
    for (const event of player.state.presentation) {
      if (event.type !== 'launch') continue;
      const { shot, x, y } = event;
      launches.push({ at: player.state.t, x, y, vx: shot.vx, vy: shot.vy, fragment: !!shot.fragment });
    }
  }
  player.dispose();
  assert.ok(player.result);
  assert.deepEqual(player.result, session.simulate(request));
  return { launches, report: player.result };
}

// 火箭架的延迟弹曾因绑定涂装而重新计算出膛位置。对比每一发和完整战报，不能只比胜者。
function rocket(painted) {
  return sourceWith(brass, data => {
    const launcher = { row: 8, col: 8, part: 'rocket_rack' };
    if (painted) launcher.paint = 'banded';
    data.blueprints[0].cells = [
      { row: 8, col: 7, part: 'boiler_s' },
      launcher,
      { row: 9, col: 6, part: 'helmet' },
      { row: 10, col: 6, part: 'track' },
      { row: 10, col: 8, part: 'track' },
    ];
    data.enemies[0].blueprint = 'scout';
  });
}

const reference = trace(mount(rocket(false)), duel);
const painted = trace(mount(rocket(true)), duel);
assert.ok(reference.launches.length > 4);
assert.deepEqual(painted.launches[3], reference.launches[3]);
assert.deepEqual(painted, reference);

// 所有测试使用内存档。初始化后即冻结主槽、玩家结构和目录快照，运行演练不允许改动它们。
SA.S.reset();
assert.ok(SA.S.save());
const snapshot = () => JSON.stringify({
  raw: context.localStorage.getItem(SA.Platform.keys.save),
  plans: context.localStorage.getItem(SA.Platform.keys.blueprints),
  player: SA.S.d,
  tables: [SA.MODULES, SA.MODULE_ORDER, SA.RULES, SA.CAMPAIGN],
});
const original = snapshot();
const before = trace(mount(iron), artillery);
assert.ok(before.launches.some(row => row.fragment));
assert.ok(before.report.events.p.knock > 0);

function near(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= tolerance, JSON.stringify({ actual, expected }));
}

// 单次只改变标出的公开字段，调用者不能替换战斗函数或插入回调。
function battle({ stats, armor, effects, overrides } = {}) {
  const source = sourceWith(iron, data => {
    const gun = data.parts.find(part => part.id === 'comet');
    const plate = data.parts.find(part => part.id === 'mantle');
    Object.assign(gun, overrides);
    Object.assign(gun.stats, stats);
    Object.assign(plate.stats, armor);
    delete gun.effects;
    if (effects) gun.effects = effects;
  });
  return mount(source).preview(artillery);
}

function nextEvent(player, type, side = 'p') {
  while (!player.done) {
    player.step();
    const event = player.state.presentation.find(row =>
      row.type === type && row.shot.from === player.state[side]);
    if (event) return event;
  }
  assert.fail('未遇到指定事件 ' + type + ' / ' + side);
}

// 绝对值优先于倍率。质量、炮管长度、射界和占格要使用同一件实物，不能只改变面板。
const scaled = battle({
  overrides: { hpScale: 2, damageScale: 3.5, reloadScale: 0.8 },
  stats: { gravity: -0.2, burstGap: 0.35, recoil: 650, spread: 0 },
});
const carrier = scaled.state.p;
const [gun] = carrier.weapons;
assert.equal(gun.cell.hp, 790);
assert.equal(gun.m.dmg, 182);
near(gun.m.reload, 2.56);
assert.equal(gun.m.power, 30);
assert.equal(gun.m.heat, 240);
assert.equal(gun.m.kick, 650);
assert.equal(gun.m.spread, 0);
assert.equal(gun.m.splash.r, 64);
assert.equal(gun.blocked, false);
assert.equal(SA.weightOf(gun.cell), 650);
assert.equal(SA.V.occ(carrier.v, 'body')[gun.r + 1][gun.c + 2].cell, gun.cell);
near(SA.barrelLength(gun.m, 0), 60);
near(SA.barrelLength(gun.m, Math.PI / 2), 40);
near(carrier.supply, 280);
near(carrier.waterMax, 200);
near(carrier.cool, 280);
near(carrier.dryCool, 100);
near(carrier.mass, (carrier.dryKg + carrier.water) / 1000);
const straight = nextEvent(scaled, 'launch', 'e').shot;
assert.equal(straight.g, 0);
near(Math.hypot(straight.vx, straight.vy), 850);
const first = nextEvent(scaled, 'launch');
const firedAt = scaled.state.t;
near(first.shot.g, -0.2 * SA.K.GRAVITY);
near(first.shot.dmg, 182);
assert.ok(carrier.heat >= 240 && carrier.vx < -100 && carrier.tipV > 0);
assert.ok(scaled.state.shots.some(shot => shot.pending && shot.from === carrier));
const delayed = nextEvent(scaled, 'launch');
assert.ok(scaled.state.t >= firedAt + 0.35);
assert.notEqual(first.x, delayed.x);
assert.equal(carrier.events.fire, 2);
scaled.dispose();

// 第一击必经同一块甲。穿深不足时溢出不进驾驶舱，穿深足够则后方确实受损。
function firstImpact(fields) {
  const player = battle(fields);
  const { shot, cell } = nextEvent(player, 'impact');
  assert.equal(cell.id, 'armor');
  assert.equal(shot.fragment, undefined);
  const { p: source, e: target } = player.state;
  return { player, source, target, cell, shot };
}
const piercing = penetration => firstImpact({
  stats: { penetration, damage: 600, blastRadius: 0 }, armor: { ricochet: 0 },
});
const stopped = piercing(1);
const pierced = piercing(888);
assert.equal(stopped.cell.hp, 0);
assert.equal(stopped.target.taken, 470);
// 后件由同一发继续飞行后才命中，限定为这一枚在途弹，不能借下一发满足断言。
assert(stopped.shot.done && !pierced.shot.done);
while (!pierced.player.done && !pierced.shot.done) pierced.player.step();
assert(pierced.player.state.presentation.some(e => e.type === 'impact' && e.shot === pierced.shot && e.cell !== pierced.cell));
assert.ok(pierced.target.taken > stopped.target.taken);
const reinforced = firstImpact({ armor: { armor: 500, ricochet: 0 } });
const unarmored = firstImpact({ armor: { armor: 0, ricochet: 0 } });
const bounced = firstImpact({ armor: { armor: 0, ricochet: 1 } });
assert.equal(unarmored.source.events.ricochet, 0);
assert.equal(bounced.source.events.ricochet, 1);
assert.ok(bounced.cell.hp > unarmored.cell.hp && reinforced.cell.hp > unarmored.cell.hp);
// 同一发分别强制弹开和实触。弹开时不得触发爆风、开坑或分裂。
const deflected = firstImpact({ stats: { blastRadius: 200 }, armor: { ricochet: 1 },
  effects: [{ kind: 'split', count: 3, spread: 360, damageScale: 0.01 }] });
assert(deflected.shot.bounced && !deflected.shot.detonated);
assert.equal(deflected.target.taken, bounced.target.taken);
assert(!deflected.player.state.shots.some(shot => shot.fragment));
const detonated = firstImpact({ stats: { blastRadius: 200 }, armor: { ricochet: 0 } });
assert(detonated.shot.detonated && detonated.target.taken > bounced.target.taken);
// 以下各命中效果单测使用必接触装甲，避免签位本身的真跳弹空过触发。
const effectHit = effects => firstImpact({ armor: { ricochet: 0 }, effects });

// 灼烧附着在受击实物上。效果次序决定是先烧再熄，还是降温后继续扣血并产热。
const burn = { kind: 'burn', damage: 32, heat: 1200, duration: 1 };
const cool = { kind: 'cool', amount: 10000 };
const cold = effectHit([burn, cool]);
const hot = effectHit([cool, burn]);
near(cold.target.heat, 0);
near(hot.target.heat, 0);
const hp = hot.cell.hp;
cold.player.step();
hot.player.step();
near(cold.cell.hp, hp);
near(hot.cell.hp, hp - burn.damage * hot.player.dt);
assert.ok(hot.target.heat > cold.target.heat + 30);

// 正、负冲量作用在原车的速度和角动量上，强冲量可以真的掀翻车辆。
const shove = force => effectHit([{ kind: 'impulse', force }]);
const push = shove(500);
const pull = shove(-500);
assert.ok(push.target.vx > 0 && push.target.tipV > 0);
near(push.target.vx, -pull.target.vx);
near(push.target.tipV, -pull.target.tipV);
const thrown = shove(1000000);
while (!thrown.player.done) thrown.player.step();
assert.equal(thrown.target.failureType, 'topple');

// 下凹与隆起必须写入实际地形采样。分裂只生成一代，四周等分时首尾不重合。
for (const depth of [-35, 35]) {
  const { player } = effectHit([{ kind: 'terrain', radius: 250, depth }]);
  const grid = player.state.ter.damage.grid;
  assert.ok(grid.some(column => depth > 0 ? column.depth > 0 : column.mound > 0));
}
const split = { kind: 'split', count: 3, spread: 360, damageScale: 0.01 };
const cluster = effectHit([split]);
const fragments = cluster.player.state.shots.filter(shot => shot.fragment);
assert.equal(fragments.length, 3);
assert.equal(new Set(fragments.map(shot => Math.atan2(shot.vy, shot.vx))).size, 3);
for (const shot of fragments) near(shot.dmg, cluster.shot.dmg * split.damageScale);
cluster.player.step();
assert.equal(cluster.player.state.presentation.filter(event => event.type === 'launch' && event.shot.fragment).length, 3);
assert.ok(!cluster.player.state.shots.some(shot => shot.fragment && !fragments.includes(shot)));

// 占满在途队列后不得反复消费焦点或重设装填。延迟出膛也计入容量。
const barrage = sourceWith(brass, data => {
  data.parts[0] = {
    id: 'brass_mg', template: 'mg_s',
    stats: { speed: 1, gravity: 0, burst: 32, burstGap: 15, reload: 0.01, heat: 0, recoil: 0, spread: 0 },
  };
  data.blueprints[0].cells[1].part = 'brass_mg';
  data.enemies[0].blueprint = 'scout';
});
const jam = mount(barrage).preview(duel);
const ceiling = SA.BattleEffects.maxInFlight;
for (let frame = 0; frame < 60 && jam.state.shots.length < ceiling; frame++) jam.step();
assert.equal(jam.state.shots.length, ceiling);
for (let frame = 0; frame < 8; frame++) {
  jam.step();
  const { p, e, shots } = jam.state;
  assert.equal(shots.length, ceiling);
  assert.equal(p.events.fire + e.events.fire, ceiling);
  for (const car of [p, e]) assert.equal(car.timers[car.weapons[0].key], 0);
}
jam.dispose();

// 坏包与同名冲突不改变同批好包、玩家库存和主存档。再次挂载时只看本次输入。
const invalid = sourceWith(iron, data => { data.parts[2].stats.burst = '32'; });
const rejected = SA.ModRuntime.mount([invalid, brass]);
assert.equal(rejected.ok, false);
assert.equal(rejected.packs.length, 1);
assert.equal(rejected.diagnostics[0].path, '$.parts[2].stats.burst');
assert.equal(rejected.simulate(artillery), null);
assert.ok(rejected.simulate(duel).events.p.fire > 0);
const conflict = SA.ModRuntime.mount([iron, brass, iron]);
assert.equal(conflict.diagnostics.length, 2);
assert.equal(conflict.packs.length, 1);
assert.equal(conflict.packs[0].id, 'brassworks');
const valid = mount(iron);
const vehicle = valid.vehicle({ packId: 'ironworks', blueprintId: 'anvil' });
const installed = vehicle.body[6][7];
assert.equal(SA.S.addInv(installed.id, 1, installed.mt, installed), false);
const unloaded = valid.preview(artillery);
unloaded.step();
const leftAt = unloaded.state.t;
valid.dispose();
unloaded.step();
assert.ok(unloaded.done && unloaded.state.t === leftAt);
assert.equal(valid.vehicle({ packId: 'ironworks', blueprintId: 'anvil' }), null);
assert.equal(valid.simulate(artillery), null);
assert.equal(valid.packs.length, 0);
assert.deepEqual(trace(mount(iron), artillery), before);

// 在另一场正式模拟的中间让子局初始化抛错。外层战斗的引用和后续所有随机结果都必须原样归还。
const baseline = { p: SA.S.starterVehicle(), e: SA.S.starterVehicle(), terrain: 'flat', seed: 519 };
const originalReport = SA.Battle.simulate(baseline);
const injected = SA.ModRuntime.mount([iron, brass]);
const capture = [];
const previousConsole = context.console;
context.console = { ...previousConsole, warn: error => capture.push(error) };
let interrupted = false;
const continued = SA.Battle.simulate({
  ...baseline,
  onStep(state) {
    if (interrupted) return;
    interrupted = true;
    const copy = SA.V.battleCopy;
    try {
      SA.V.battleCopy = () => { throw Error('测试中断建车'); };
      assert.equal(injected.simulate(artillery), null);
    } finally {
      SA.V.battleCopy = copy;
    }
    assert.equal(SA.Battle.debug.B, state);
  },
});
assert.ok(interrupted);
assert.deepEqual(continued, originalReport);
assert.equal(injected.diagnostics[0].mod, 'ironworks');
assert.equal(injected.diagnostics[0].path, '$.stages[0]');
assert.equal(injected.preview(artillery), null);
assert.ok(injected.simulate(duel).events.e.fire);

// 后续固定步或绘制失败也要隔离。使用故障画笔，不执行第三方脚本。
for (const failure of ['attach', 'step', 'draw']) {
  const sessions = SA.ModRuntime.mount([brass, iron]);
  const current = sessions.preview(artillery);
  const another = sessions.preview(artillery);
  const otherPack = sessions.preview(duel);
  function probe(operation) {
    if (operation === failure) throw Error('故障注入 ' + failure);
  }
  let disposed = 0;
  SA.BattleView = {
    create() {
      return {
        preview() {
          probe('attach');
          return {
            draw() { probe('draw'); },
            consume() { probe('step'); },
            dispose() { disposed++; },
          };
        },
      };
    },
  };
  try {
    current.attach({});
    current.step();
    current.draw();
    assert.equal(disposed, failure === 'attach' ? 0 : 1);
    assert.ok(current.done && current.failed && another.done && another.failed);
    assert.equal(sessions.diagnostics[0].mod, 'ironworks');
    assert.equal(sessions.diagnostics.length, 1);
    assert.equal(sessions.packs.length, 1);
    otherPack.step();
    assert.ok(!otherPack.failed && otherPack.state.t > 0);
  } finally {
    delete SA.BattleView;
    sessions.dispose();
  }
}
context.console = previousConsole;
assert.equal(capture.length, 4);
assert.equal(SA.Battle.debug.B, null);
assert.equal(snapshot(), original);
assert.deepEqual(SA.Battle.simulate(baseline), originalReport);
console.log(JSON.stringify({
  ok: true, paintLaunches: reference.launches.length, paintSeed: duel.seed,
  shots: before.launches.length, fragments: before.launches.filter(row => row.fragment).length,
  maxInFlight: ceiling, failuresIsolated: capture.length, unchangedSave: true,
}));
