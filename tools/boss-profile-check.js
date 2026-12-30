// 冠军对手的正式出战与无画面对打必须共用同一份开局加成，换边不得改变身份。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const fixed = require('./fixed-balance');

/** 仅取开局耐久与加成。观察回调立即退出，不把战斗结果当作倍率一致性的证据。 */
function snapshot(SA, side) {
  const cells = [];
  SA.V.each(side.v, cell => cells.push([cell.id, cell.mt, cell.hp, cell.max]));
  return JSON.parse(JSON.stringify({ cells, hp: side.startHp, profile: side.bossProfile,
    shield: side.bossShieldBroken, multipliers: side.statMultipliers }));
}

function run() {
  const { SA } = loadGame(), { S, V, Battle } = SA;
  S.load();
  SA.go = () => {};
  const failures = [], checked = [];
  const verify = (label, action) => {
    try { action(); checked.push(label); } catch (error) { failures.push(label + ' ' + error.message); }
  };
  const stop = {};
  function simulated(options, side) {
    let first;
    try {
      Battle.simulate({ ...options, onStep(battle) { first = snapshot(SA, battle[side]); throw stop; } });
    } catch (error) { if (error !== stop) throw error; }
    assert(first, '缺少模拟开局旁观快照');
    return first;
  }
  for (const { number, ci, si, st, chapter } of fixed.stages(SA).filter(x => [6, 10, 16, 22, 28, 34].includes(x.number))) {
    const stageKey = ci + ',' + si, player = fixed.reference(SA, number, 0), originalCar = JSON.stringify(st.vehicle);
    S.d.vehicle = V.clone(player);
    const ticket = { mode: 'campaign', stageKey, boss: st.boss, terrain: st.terrain, course: st.course,
      bounds: st.bounds || chapter.bounds, style: st.style, aim: st.aim, enemyVehicle: st.vehicle,
      statMultipliers: st.statMultipliers, tactic: st.challenge?.tactic };
    const formal = snapshot(SA, Battle.debug.startSeeded(ticket, 714000 + number).e);
    for (const mirror of [false, true]) {
      const options = { seed: 714000 + number, mirror, terrain: st.terrain, course: st.course, bounds: ticket.bounds,
        p: mirror ? st.vehicle : player, e: mirror ? player : st.vehicle,
        pBoss: mirror, eBoss: !mirror, pTactic: mirror ? ticket.tactic : undefined, eTactic: mirror ? undefined : ticket.tactic,
        pStageKey: mirror ? stageKey : undefined, eStageKey: mirror ? undefined : stageKey,
        pStatMultipliers: mirror ? st.statMultipliers : undefined, eStatMultipliers: mirror ? undefined : st.statMultipliers };
      verify('#' + number + (mirror ? '左侧' : '右侧'), () => assert.deepEqual(simulated(options, mirror ? 'p' : 'e'), formal));
    }
    // 固定基准函数的构造参数也须传给实际模拟器，确保页面与命令行换边沿用正式关号。
    const captured = [], original = Battle.simulate;
    Battle.simulate = options => {
      captured.push(options);
      return { winner: 'draw', t: 1, pDealt: 0, eDealt: 0, events: { p: {}, e: {} } };
    };
    try { fixed.duel(SA, player, st.vehicle, { stage: st, stageKey, samples: 1, bounds: ticket.bounds }); }
    finally { Battle.simulate = original; }
    verify('#' + number + '换边关号', () => {
      assert.equal(captured.length, 2);
      assert.equal(captured[0].eStageKey, stageKey);
      assert.equal(captured[1].pStageKey, stageKey);
      assert.equal(captured[0].course, st.course);
      assert.equal(captured[1].course, st.course);
    });
    verify('#' + number + '模板未变', () => assert.equal(JSON.stringify(st.vehicle), originalCar));
  }
  // 真实分段赛场附在普通关签位上，换边只交换车辆身份，不改变整场的赛道与边界。
  for (const { number, st, stageKey, chapter } of fixed.stages(SA).filter(x => [7, 8, 9].includes(x.number))) {
    verify('#' + number + '赛道参数', () => {
      assert(st.course, '缺少正式赛道');
      const a = { v: st.vehicle, aim: 0.8 }, b = { v: st.vehicle, boss: st.boss, stageKey, statMultipliers: st.statMultipliers };
      const common = { course: st.course, terrain: st.terrain, bounds: st.bounds || chapter.bounds, seed: 1 };
      const left = fixed.matchOptions(a, b, common), right = fixed.matchOptions(a, b, { ...common, mirror: true });
      assert.equal(left.course, st.course); assert.equal(right.course, st.course);
      assert.equal(left.eStageKey, stageKey); assert.equal(right.pStageKey, stageKey);
      assert.equal(left.eStatMultipliers, st.statMultipliers); assert.equal(right.pStatMultipliers, st.statMultipliers);
      assert.equal(left.bounds, common.bounds); assert.equal(right.bounds, common.bounds);
    });
  }
  assert.equal(failures.length, 0, failures.join('\n'));
  console.log('冠军开局加成、正式出战与换边身份一致', checked.length);
  return { checked: checked.length };
}
if (require.main === module) run();
module.exports = { run };
