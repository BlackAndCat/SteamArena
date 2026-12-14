'use strict';

// 使用正式关卡、车辆和结算入口，隔离浏览器存储。不需要玩家档案或随机缴获来推进。
const assert = require('node:assert/strict');
const { loadGame } = require('./evolve');

function run() {
  const { SA, context } = loadGame();
  const gifts = 'tank_s plate bucket mortar_s cockpit_pair mortar autoloader condenser spike mg2 steamjet biped harpoon quad gyroscope'.split(' ');
  const memory = new Map([['steam_arena_save_v2', '{"camp":{"done":true},"vehicle":{},"money":777}']]);
  context.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };
  const legacy = memory.get('steam_arena_save_v2');
  SA.S.load();
  assert.equal(SA.Camp.has('garage'), false);
  assert.equal(SA.CAMPAIGN.flatMap(ch => ch.stages).length, gifts.length);
  assert.equal(SA.Camp.frontier(), null);
  // 无编号、非法编号或越关结算均不能改变新档。
  const initial = JSON.stringify(SA.S.d);
  for (const stageKey of [undefined, 'x', '3,0', '0,1']) {
    SA.S.settleBattle({ mode: 'campaign', win: true, opts: { stageKey }, playerVehicle: SA.V.clone(SA.S.d.vehicle) });
    assert.equal(JSON.stringify(SA.S.d), initial);
  }
  const names = new Set(), tough = [];
  let opts;
  SA.Battle.start = o => { opts = o; };
  for (const [i, id] of gifts.entries()) {
    const entry = SA.S.arenaEntries('camp').find(e => e.next);
    assert(entry && !entry.replay && entry.blurb && entry.name);
    assert.equal(entry.number, i + 1);
    names.add(entry.name);
    assert.equal(SA.Side.ambushAt(entry.key), null, '主线被强制遭遇拦截');
    assert.equal(SA.Side.anyOpen(), i >= 10, '额外挑战开放时间不对');
    const st = SA.Camp.current();
    assert.equal(st.rewardItems.length, 1);
    assert.equal(st.rewardItems[0].id, id);
    assert.equal(st.rewardItems[0].mt, 1);
    assert.equal(st.rewardItems[0].count, id === 'plate' ? 2 : 1);
    entry.start();
    if (opts.boss) tough.push(i + 1);
    assert.equal(opts.stageKey, entry.key);
    assert.equal(opts.enemyName, entry.name);

    // 额外挑战不得提前发出主线保留件，也不得推进主线。
    if (i === 10) {
      const side = SA.S.arenaEntries('side')[0];
      side.start();
      assert.equal(opts.mode, 'side');
      assert(SA.Side.canStart(opts));
      assert(!SA.Side.canStart({ ...opts, ambush: true }));
      const sideWin = SA.S.settleBattle({ mode: 'side', win: true, opts, enemyName: side.name,
        playerVehicle: SA.V.clone(SA.S.d.vehicle), survivors: [{ id, mt: 5 }] });
      assert(!sideWin.pre.some(p => p.kind === 'salvage'));
      assert(SA.Side.won(side.key));
      assert.equal(SA.Camp.current().stageRef, st.stageRef);
      entry.start();
    }
    // 所有尚未胜出的部件都按类型保留，高级材料、蓝图补购或出售后重买均不能提前解锁。
    for (const future of gifts.slice(i)) {
      assert.equal(SA.Camp.owns(future, 1), false);
      assert.equal(SA.S.invCount(future), 0);
      assert.equal(SA.S.buyable(future), false);
      assert.equal(SA.Camp.salvageOptions([{ id: future, mt: 5 }]).length, 0);
      assert.equal(SA.Camp.claimSalvage({ id: future, mt: 1 }), false);
    }
    const bp = SA.V.layout(SA.S.d.vehicle);
    // 用原版蓝图的待退库件构造缺件，避免把四足与履带混装导致目标被规范化。
    bp.ms = [SA.newCell(id)];
    const plan = SA.S.Blueprints.plan(bp);
    assert(plan.blocked.length, id + ' 可用蓝图提前补购');
    assert.equal(SA.S.Blueprints.applyPlan(plan), false);

    // 首胜赠品不取决于幸存件。额外放入同类高材质，检验选择弹窗在通关后重算时也不会漏发。
    const res = { mode: 'campaign', opts, playerVehicle: SA.V.clone(SA.S.d.vehicle),
      enemyName: opts.enemyName, prize: opts.prize, survivors: i % 2 ? [{ id, mt: 5 }] : [], replay: false };
    for (const draw of [false, true]) {
      SA.S.settleBattle({ ...res, win: false, draw });
      assert.equal(SA.S.invCount(id), 0);
      assert.equal(SA.Camp.current().stageRef, st.stageRef);
    }
    if (id === 'quad') res.survivors.push({ id, mt: 1, unique: st.uniqueLoot[0] });
    const win = SA.S.settleBattle({ ...res, win: true });
    const salvage = win.pre.find(p => p.kind === 'salvage');
    if (id === 'quad') {
      const choices = SA.Camp.salvageOptions(salvage.survivors);
      assert.equal(choices.length, 1);
      assert.equal(choices[0].unique.key, 'quad:pedrail');
    } else assert(!salvage, '同场普通赠品重复缴获');
    assert.equal(SA.S.invCount(id), id === 'plate' ? 2 : 1);
    assert.equal(SA.Camp.has('garage'), true);
    const before = JSON.stringify(SA.S.d.inv);
    SA.S.settleBattle({ ...res, win: true });
    SA.S.load(); SA.Camp.backfill();
    assert.equal(JSON.stringify(SA.S.d.inv), before, '重复结算或读档多发');
    const replay = SA.S.arenaEntries('camp').find(e => e.key === entry.key);
    assert(replay.replay);
    replay.start();
    SA.S.settleBattle({ ...res, opts, replay: true, win: true });
    assert.equal(JSON.stringify(SA.S.d.inv), before);
  }
  assert.equal(names.size, gifts.length);
  assert.deepEqual(tough, [6, 10, 13]);
  assert(SA.Camp.done() && !SA.Camp.pending() && SA.Camp.has('season'));
  assert(SA.S.sellStock('tank_s', 1) > 0);
  assert(SA.S.buy('tank_s'), '已通关的赠品售出后不能重新购买');
  assert(SA.Camp.has('street') && SA.Camp.has('shop') && SA.Camp.has('bank') && SA.Camp.has('bet'));
  assert(SA.S.arenaEntries('camp').every(e => e.replay));
  assert(SA.S.arenaEntries('tour').some(e => e.next || !e.lock));
  assert(memory.has('steam_arena_save_v3'));
  SA.S.restartGame();
  assert.equal(memory.get('steam_arena_save_v2'), legacy);
  assert.equal(SA.Camp.current().stageRef, '0:0');
  assert.equal(Object.keys(SA.S.d.inv).length, 0);
  return { bosses: names.size, gifts: gifts.length, tough };
}

module.exports = { run };
if (require.main === module) console.log(run());
