// 从外部作者的包开局，只改内存中的清单。每轮用正式弹道、装甲、伤害和战报核对吸收时点。
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { readSource } = require('./mod-validate');
const { SA, context } = require('./game-runtime').loadGame();
const source = readSource(path.resolve(__dirname, '../modding/examples/rivetstorm'));
const request = { packId: 'rivetstorm', playerId: 'bastion', stageId: 'duel', seed: 48 };
const storageKey = SA.Platform.keys.save;
const originalSave = context.localStorage.getItem(storageKey);
const originalParts = JSON.stringify(SA.MODULES);
vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../js/mod-view.js'), 'utf8'), context);

function mount(edit) {
  const data = JSON.parse(source.manifest);
  const parts = Object.fromEntries(data.parts.map(part => [part.id, part]));
  edit?.(parts);
  const session = SA.ModRuntime.mount([{ manifest: JSON.stringify(data), files: source.files }]);
  assert.ok(session.ok, JSON.stringify(session.diagnostics));
  return session;
}

// 战斗会先重新居中各安装点。按实物标识找到对应装备，避免把格子坐标写死在测试中。
function installed(vehicle, id) {
  let found;
  SA.V.each(vehicle, cell => {
    if (SA.PartVariants.idOf(cell) === id) found = cell;
  });
  assert.ok(found, id);
  return found;
}

function duel(session) {
  const player = session.preview(request);
  const battle = player.state;
  const plate = installed(battle.p.v, 'cassette');
  const parts = [];
  const reactions = [];
  const volleys = new Map();
  const mothers = new Set();
  let fragments = 0;
  const initialPaint = SA.SPR.paintOf(plate);
  assert.equal(initialPaint.texture.id, 'charges');
  assert.equal(SA.PartVariants.isSpent(plate), false);
  while (!player.done) {
    player.step();
    for (const event of battle.presentation) {
      // 同步抵达的碎片按出膛步归组。终局尚在途的母弹不能提前计入分裂次数。
      if (event.type === 'launch' && SA.PartVariants.idOf(event.shot.weaponCell) === 'riveter') {
        if (event.shot.fragment) {
          fragments++;
          volleys.set(battle.t, (volleys.get(battle.t) || 0) + 1);
        } else mothers.add(event.shot);
      }
      if (event.type === 'reactive') {
        reactions.push({
          id: SA.PartVariants.idOf(event.cell), hp: event.cell.hp, time: battle.t,
          paint: SA.SPR.paintOf(event.cell)?.texture.id,
        });
      }
      if (event.type === 'impact' && event.cell === plate) {
        parts.push({ hp: plate.hp, fragment: !!event.shot.fragment, spent: SA.PartVariants.isSpent(plate) });
      }
    }
  }
  assert.equal(player.failed, false);
  assert.deepEqual(player.result, session.simulate(request));
  const result = player.result;
  const split = {
    fired: mothers.size, detonated: [...mothers].filter(shot => shot.detonated).length,
    flying: battle.shots.filter(shot => mothers.has(shot) && !shot.done).length, groups: [...volleys.values()],
  };
  player.dispose();
  return { plate, parts, reactions, fragments, split, result };
}

const standard = mount();
const first = duel(standard);
const replay = duel(standard);
assert.notEqual(replay.plate, first.plate);
assert.deepEqual(first.reactions, replay.reactions);
assert.deepEqual(first.result, replay.result);
// 隧道缓坡引入顺坡惯性后，此签在第七发母弹落地前终局。逐轮核对碎片和原装护甲。
assert.equal(first.result.winner, 'p');
assert.deepEqual(first.split, { fired: 7, detonated: 6, flying: 1, groups: [7, 7, 7, 7, 7, 7] });
assert.deepEqual(replay.split, first.split);
assert.equal(first.fragments, 42);
assert.deepEqual(first.reactions.map(row => row.paint), ['charges', 'charges', 'scars']);
assert.ok(first.reactions.every(row => row.id === 'cassette' && row.hp === 295));
assert.deepEqual(first.parts.slice(0, 3).map(row => row.spent), [false, false, true]);
assert.ok(first.parts[3].hp < 295);
assert.equal(SA.SPR.paintOf(first.plate).texture.id, 'scars');
const reserve = standard.vehicle({ packId: request.packId, blueprintId: request.playerId });
assert.equal(SA.SPR.paintOf(installed(reserve, 'cassette')).texture.id, 'charges');

// 让第一轮来弹落在实车换向前最后一步。冲量由悬挂判定，观察步不能把点射漏给前炮。
function observeImpact(session, { turn, fireOnImpact = false }) {
  const player = session.preview({ ...request, manual: true });
  const car = player.state.p;
  const motion = [];
  let contact, settling, recovery;
  for (let step = 1; step <= 66 && !player.done; step++) {
    const input = { actions: turn && step === 2 ? ['turn'] : [] };
    if (fireOnImpact && contact && !settling) {
      Object.assign(input, { right: true, fire: true, tap: true, x: 1160, y: 338 });
    }
    player.step(input);
    if (!contact && !car.tipV) continue;
    const frame = { step, facing: car.facing, tip: car.tip, tipV: car.tipV, dead: car.dead };
    motion.push(frame);
    const pose = { ...frame, progress: car.turn?.progress, moving: !!car.dir, fired: car.events.fire };
    if (!contact) contact = pose;
    else if (!settling) settling = pose;
    else if (!recovery) recovery = pose;
  }
  assert.ok(!player.failed && recovery);
  player.dispose();
  return { contact, settling, recovery, motion };
}

const light = observeImpact(standard, { turn: true, fireOnImpact: true });
assert.ok(light.contact.progress > 0.49 && light.contact.progress < 0.5 && light.contact.tipV > 0);
assert.equal(light.settling.progress, light.contact.progress);
assert.equal(light.settling.facing, 1);
assert.ok(!light.settling.tip && !light.settling.tipV && !light.settling.moving && !light.settling.fired);
assert.equal(light.recovery.facing, -1);
assert.equal(light.recovery.fired, 0);

// 放大同一发炮弹的冲量。带掉头请求与原地挨打须在每一步保持相同倾角，直至翻覆。
const heavy = mount(({ repeater }) => {
  repeater.effects.find(effect => effect.kind === 'impulse').force = 12000;
});
const struck = observeImpact(heavy, { turn: true });
const stationary = observeImpact(heavy, { turn: false });
assert.ok(struck.settling.tip > 0 && struck.motion.at(-1).dead);
assert.equal(struck.recovery.progress, undefined);
assert.deepEqual(struck.motion, stationary.motion);
heavy.dispose();
standard.dispose();

function edited(edit) {
  const session = mount(edit);
  try { return duel(session); }
  finally { session.dispose(); }
}

// 前三发扣甲后各剩 57。门槛等于伤害时触发，越过门槛一小步则与完全拆掉装药的整局相同。
const empty = edited(({ cassette }) => { delete cassette.reactive; });
const high = edited(({ cassette }) => { cassette.reactive.threshold = 57.01; });
assert.equal(empty.result.winner, 'e');
assert.equal(high.reactions.length, 0);
assert.deepEqual(high.result, empty.result);
assert.equal(empty.parts[0].hp, 238);
assert.ok(first.parts[0].hp > empty.parts[0].hp && first.parts[2].hp === 295);
const partial = edited(({ cassette }) => {
  cassette.reactive.threshold = 57;
  cassette.reactive.absorb = 10;
  cassette.reactive.charges = 1;
});
assert.equal(partial.reactions.length, 1);
assert.equal(partial.parts[0].hp, 248);
assert.ok(partial.parts[0].spent);

// 跳弹仍有擦伤，不能用“伤害等于零”替代跳弹判断。两枚实弹碎片则应分别消耗反应层。
const bounce = edited(({ cassette }) => {
  cassette.reactive.threshold = 0;
  cassette.stats.ricochet = 1;
});
assert.equal(bounce.reactions.length, 0);
assert.ok(bounce.parts[0].hp < 295);
const split = edited(({ repeater }) => {
  repeater.effects = [{ kind: 'split', count: 2, spread: 0, damageScale: 0.45 }];
});
assert.deepEqual(split.parts.slice(0, 3).map(row => row.fragment), [false, true, true]);
assert.ok(split.parts[2].spent);
assert.equal(split.parts[2].hp, 295);

// 在前甲背后再放一块有装药的甲。第一发爆风确实伤到后甲，它的第一份装药仍然可用。
const blast = mount(({ cassette, reserve, repeater }) => {
  reserve.template = 'armor';
  reserve.reactive = { charges: 1, absorb: cassette.reactive.absorb };
  repeater.stats.blastRadius = 182;
});
const trial = blast.preview(request);
const rear = installed(trial.state.p.v, 'reserve');
const hp = rear.hp;
while (!trial.done && rear.hp === hp) trial.step();
assert.ok(rear.hp > 0 && rear.hp < hp);
assert.equal(SA.PartVariants.isSpent(rear), false);
assert.equal(trial.state.presentation.filter(event => event.type === 'reactive').length, 1);
const firstContact = trial.state.presentation.find(event => event.type === 'impact' && event.shot.from === trial.state.e);
assert(firstContact?.shot.detonated && !firstContact.shot.bounced);
assert.equal(firstContact.cell, installed(trial.state.p.v, 'cassette'));
assert.deepEqual([firstContact.x, firstContact.y], [firstContact.shot.contact.x, firstContact.shot.contact.y]);
blast.dispose();

// 母弹、碎弹、交互各走自己的声音和帧图。只替换音效的包保持母弹的程序火球缩放。
function fragmentFootprint(fragment) {
  const session = mount(({ riveter }) => {
    riveter.explosion = { radius: 100, color: '#ffac3b' };
    riveter.fragment = fragment;
  });
  const vehicle = session.vehicle({ packId: request.packId, blueprintId: request.playerId });
  const weaponCell = installed(vehicle, 'riveter');
  const shot = { weaponCell, fragment: true };
  const battle = { shots: [], t: 1, presentation: [{ type: 'impact', shot, x: 0, y: 0 }] };
  const view = SA.ModView.create();
  view.consume(battle, true);
  const pen = context.document.createElement('canvas').getContext('2d');
  let widest = 0;
  pen.fillRect = (x, y, width) => { widest = Math.max(widest, width); };
  view.explosions(pen, 1.07, battle);
  view.dispose();
  session.dispose();
  return widest;
}
// 不加载音频或改实物。用同帧出膛和弹着事件复现位移不足一像素的碎片。
function immediateFragments(hz) {
  const drawn = [];
  const art = { projectile: { radius: 4, texture: { width: 84, height: 8, frames: 6, fps: 34 } },
    media: { draw(g, id, x, y, opts) { drawn.push({ x, y, angle: opts.angle }); return true; } } };
  const env = { SA: { PartVariants: { view: cell => cell && { fragment: art } } } };
  env.window = env;
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/mod-view.js'), 'utf8'), env);
  const pen = context.document.createElement('canvas').getContext('2d');
  const view = env.SA.ModView.create();
  const shot = { fragment: true, weaponCell: {}, x: 24.25, y: 48.5, vx: -400, vy: 200, done: true };
  assert(view.projectile(pen, shot, 0));
  assert.equal(drawn.length, 0);
  const battle = { t: 1, shots: [], presentation: [
    { type: 'launch', x: 24, y: 48, shot }, { type: 'impact', x: shot.x, y: shot.y, shot },
  ] };
  view.consume(battle, false);
  for (let i = 0; i < hz; i++) view.explosions(pen, 1 + i / hz, battle);
  assert.equal(drawn.length, Math.ceil(0.18 * hz));
  assert(drawn.every(d => d.x === shot.x && d.y === shot.y && d.angle === Math.atan2(shot.vy, shot.vx)));
  view.dispose();
}
immediateFragments(30);
immediateFragments(60);

const implicit = fragmentFootprint(undefined);
assert.ok(implicit > 0);
assert.equal(fragmentFootprint({ sounds: {} }), implicit);
assert.ok(fragmentFootprint({ explosion: { radius: 100 } }) > implicit * 2);
assert.equal(JSON.stringify(SA.MODULES), originalParts);
assert.equal(context.localStorage.getItem(storageKey), originalSave);
console.log(JSON.stringify({
  reactive: first.reactions, fragments: first.fragments, withArmor: first.result.winner,
  withoutArmor: empty.result.winner, rearBlastLoss: hp - rear.hp, unchangedSave: true,
}));
