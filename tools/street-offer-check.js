// 街头邀约须能进攻。固定种子覆盖新签、旧签、重抽与销签，不写玩家存档。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { advance, qualify } = require('./qualifier-fixture');

function run() {
  let api;
  const { SA, context } = loadGame({ battleView(hooks) {
    api = hooks;
    return {gameSpeed:()=>1,emit(){},start(){},draw(){},hudTick(){},teardown(){}};
  } }), { S, V, Camp, Battle } = SA;
  S.load(); SA.go = () => {};
  let seed = 49617, checked = 0, starterCopies = 0;
  const earlyFired = new Set();
  context.Math = Object.create(Math);
  context.Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const starter = S.starterVehicle;
  S.starterVehicle = (...args) => { starterCopies++; return starter(...args); };
  function valid(o) {
    const v = SA.Street.vehicleOf(o), s = V.stats(v);
    assert(s.canDeploy && s.cockpits && s.drivers && s.supply > 0, '邀约不能正常出战');
    assert(s.rating <= SA.Street.cap(o.tier), '邀约超出档位评分上限');
    assert.equal(s.rating, o.rating, '报价评分与真实车辆不符');
    assert(!s.blocked.length, '邀约存在受阻武器');
    assert(V.checkAutoCarCompliance(v, { strictFront:true }).ok, '邀约摆放不合规');
    V.each(v,c=>assert(Camp.hasMod(c.id) && (c.mt||1)>=SA.minMt(c.id), '邀约含未解锁或材料非法部件'));
    const b = Battle.debug.startSeeded({mode:'street',enemyVehicle:v}, 93);
    assert(b.e.weapons.some(w=>!w.blocked) || api.canMelee(b.e) || api.canLayMines(b.e), '邀约没有攻击手段');
    assert(!api.helpless(b.e), '邀约开局就已失能');
    b.p.hold = b.e.hold = true;
    for(let i=0;i<90;i++) Battle.debug.step(1/60);
    assert(!b.surrender, '邀约开局立即投降');
    if (Camp.crownWins() === 3 && b.e.weapons.length) {
      b.e.hold = false;
      for(let i=0;i<900 && !b.e.events.fire && !b.ending && !b.done;i++) api.step(1/60);
      assert(b.e.events.fire, '早期邀约有枪却没有实际开火');
      for(const w of b.e.weapons) earlyFired.add(w.cell.id);
    }
    checked++;
  }
  advance(SA,3); qualify(SA); Camp.win(Camp.stage(1,0));
  assert(Camp.has('street'), '最早街头入口没有开放');
  SA.Street.offers(true).forEach(valid);
  // 旧生成器会在大锅炉尚未解锁时强塞一件。保留火炮也不能继续使用这种越级旧签。
  const locked = starter(); locked.body[8][7] = SA.newCell('boiler');
  assert(!Camp.hasMod('boiler'));
  const stale = {...S.d.street.offers[1], layout:V.layout(locked), rating:V.stats(locked).rating};
  S.d.street.offers[1] = stale;
  assert.notEqual(SA.Street.offers()[1], stale);
  // 存量签位即使保留炮口，也不能沿用缺少驾驶舱的车辆。
  const noDriver = starter(); noDriver.body[9][8] = null;
  assert(!V.stats(noDriver).canDeploy);
  const unusable = {...S.d.street.offers[1],layout:V.layout(noDriver),rating:V.stats(noDriver).rating};
  S.d.street.offers[1] = unusable;
  assert.notEqual(SA.Street.offers()[1],unusable);
  const preserved = SA.Street.offers().slice();
  const empty = V.fromCells('',[[0,10,6,'track',1,0],[0,10,8,'track',1,0],[0,8,6,'boiler_s',1,0],[0,9,8,'helmet',1,0],[0,8,8,'plate',1,0]]);
  assert(V.checkAutoCarCompliance(empty,{strictFront:true}).ok);
  const bad = {...preserved[1], layout:V.layout(empty), mt:1, rating:V.stats(empty).rating};
  S.d.street.offers[1]=bad;
  const restored=SA.Street.offers();
  assert.equal(restored[0],preserved[0]);assert.notEqual(restored[1],bad);assert.equal(restored[2],preserved[2]);
  restored.forEach(valid);
  // 合规的纯铲斗车仍能进攻，旧签不可仅因没有炮而被重抽。
  const ram = V.fromCells('',[[0,10,6,'track',1,0],[0,10,8,'track',1,0],[0,10,10,'bucket',1,0],[0,8,6,'boiler_s',1,0],[0,9,8,'helmet',1,0],[0,8,8,'plate',1,0]]);
  assert(V.checkAutoCarCompliance(ram,{strictFront:true}).ok);
  assert.equal(V.stats(ram).weapons,0);
  const melee={...restored[1],layout:V.layout(ram),mt:1,rating:V.stats(ram).rating};
  S.d.street.offers[1]=melee;
  assert.equal(SA.Street.offers()[1],melee);valid(melee);
  // 枪仍在车上但射界被堵住的旧签也须更换。
  const blocked=starter();
  blocked.body[8][9]=SA.newCell('plate');
  assert(V.stats(blocked).canDeploy);
  assert(V.stats(blocked).blocked.length);
  const covered={...melee,layout:V.layout(blocked)};
  S.d.street.offers[1]=covered;
  const reopened=SA.Street.offers();assert.notEqual(reopened[1],covered);valid(reopened[1]);
  const before=reopened.slice();
  SA.Street.consume(1);
  assert.equal(S.d.street.offers[0],before[0]);assert.notEqual(S.d.street.offers[1],before[1]);assert.equal(S.d.street.offers[2],before[2]);
  valid(S.d.street.offers[1]);
  const rules=SA.Config.get('rules').street, tries=rules.offerAttempts;
  try {
    rules.offerAttempts=0;
    const forced=SA.Street.offers(true);
    forced.forEach(valid);
    assert(forced.every(o=>o.rating===V.stats(starter()).rating),'兜底应为独立初始车');
  } finally { rules.offerAttempts=tries; }
  const rows=[];
  for(const [crowns,number] of [[3,5],[4,7],[5,11],[6,17],[7,23],[8,29],[9,34]]) {
    advance(SA,crowns);
    // 玩家改装不能改变兜底模板，按当前阶段参考车评分继续随机匹配。
    S.d.vehicle=require('./fixed-balance').reference(SA,number,0);
    const before=JSON.stringify([Camp.crownWins(),S.d.battles,S.d.money]), copies=starterCopies, ratings=[], layouts=new Set();
    for(let i=0;i<4;i++) for(const o of SA.Street.offers(true)) {valid(o);ratings.push(o.rating);layouts.add(JSON.stringify(o.layout));}
    assert.equal(JSON.stringify([Camp.crownWins(),S.d.battles,S.d.money]),before,'生成邀约改变进度或经济');
    if(crowns===3) {
      assert(layouts.size>=2, '三冠街头邀约仍然总是同一构筑');
      assert.equal(starterCopies-copies,12,'早期邀约仍反复尝试无效构筑');
    }
    rows.push({crowns,offers:ratings.length,starterCopies:starterCopies-copies,layouts:layouts.size,min:Math.min(...ratings),mean:+(ratings.reduce((a,b)=>a+b,0)/ratings.length).toFixed(1),max:Math.max(...ratings)});
  }
  assert.deepEqual([...earlyFired].sort(),['cannon_s','mg_s','mortar_s']);
  console.table(rows);
  console.log('街头邀约检查通过',checked);
  return {checked,rows};
}
if(require.main===module) run();
module.exports={run};
