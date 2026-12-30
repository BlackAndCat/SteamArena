/* 商店售卖回归：正式状态入口按战役进度、章节白名单及交易门槛判断。 */
'use strict';

const assert = require('assert');
const { loadGame } = require('./game-runtime');

/** 拒售必须同时挡住列表查询和直接购买，且不能扣款或改变库存。 */
function denied(SA, id) {
  const before = { money: SA.S.d.money, inv: JSON.stringify(SA.S.d.inv), stock: JSON.stringify(SA.S.d.stockCells) };
  assert.strictEqual(SA.S.buyable(id), false, `${id} 错误地显示可售`);
  assert.strictEqual(SA.S.buy(id), false, `${id} 错误地成交`);
  assert.strictEqual(SA.S.d.money, before.money, `${id} 拒售后仍扣钱`);
  assert.strictEqual(JSON.stringify(SA.S.d.inv), before.inv, `${id} 拒售后仍增库存`);
  assert.strictEqual(JSON.stringify(SA.S.d.stockCells), before.stock, `${id} 拒售后仍增实例库存`);
}

function run() {
  const { SA } = loadGame();
  SA.S.reset();
  SA.S.d.money = 100000;
  const C = SA.S.d.camp;
  delete C.rivals; // 本段专测没有独立胜场表的线性旧档坐标兼容。

  denied(SA, 'track'); // 商店开张前，起始模块也不能购买。
  C.feat.push('shop');
  assert(SA.S.buyable('track') && SA.S.buy('track'), '起始模块未进入商店');
  denied(SA, 'mortar_s');
  C.mods.push('mortar_s');
  SA.S.addInv('mortar_s', 1);
  const owned = SA.S.invCount('mortar_s');
  assert(C.mods.includes('mortar_s') && owned > 0, '旧档夹具未保留解锁与库存');
  assert(!SA.Camp.hasMod('mortar_s'), '旧解锁绕过后续首胜件的保留规则');
  denied(SA, 'mortar_s'); // 旧档全解锁和已有库存都不能提前扩展商店。
  assert(SA.S.invCount('mortar_s') === owned && C.mods.includes('mortar_s'));

  C.st = 1;
  assert(SA.S.buyable('cannon_s'), '已通过首关的解锁未售卖');
  denied(SA, 'tank_s');
  denied(SA, 'bucket');
  C.st = 2;
  denied(SA, 'bucket'); // 当前尚未通过的章末关不能提前售卖。
  C.ch = 1; C.st = 0;
  assert(SA.S.buyable('bucket') && SA.S.buyable('cannon_s'), '已通过关卡或章节解锁丢失');
  denied(SA, 'mortar_s');
  C.st = 1;
  assert(SA.S.buyable('mortar_s') && SA.S.buy('mortar_s'), '当前章已通过关卡未售卖');
  C.st = 2;
  denied(SA, 'cockpit_pair'); // 驾驶舱虽已解锁，仍不能在商店购买。
  denied(SA, 'mortar');
  // 第一章现在有七场；第三场后仅开放已经通过的模块，普通四足仍在后章。
  C.st = 3;
  assert(SA.S.buyable('mortar'), '第一章已通过关卡的解锁未售卖');
  denied(SA, 'quad');

  // 作者白名单只属于当前章；未通关关卡的 unlock 不能被误当作白名单。
  C.ch = 0; C.st = 0;
  const previous0 = SA.CAMPAIGN[0].shopExtras, previous1 = SA.CAMPAIGN[1].shopExtras;
  SA.CAMPAIGN[0].shopExtras = ['periscope', 'mortar_s', 'flamer', 'boss_ram', 'copilot', 'missing_module', 'quad:centaur'];
  assert(SA.S.buyable('periscope') && SA.S.buy('periscope'), '当前章节白名单未开放普通模块');
  denied(SA, 'mortar_s'); // 作者白名单不能绕过尚未发放的首胜件。
  denied(SA, 'flamer');
  for (const id of ['boss_ram', 'copilot', 'missing_module', 'quad:centaur']) denied(SA, id);
  C.mat = 4;
  denied(SA, 'flamer'); // 材料已达标，首胜保留仍然生效。
  C.ch = 1;
  denied(SA, 'flamer');
  denied(SA, 'periscope');
  SA.CAMPAIGN[1].shopExtras = ['quad', 'cannon'];
  denied(SA, 'cannon'); // 直射炮与普通四足都按各自晋级补给的进度开放。
  denied(SA, 'quad'); // 普通四足在第二次晋级时开放，白名单不得提前出售。
  assert(SA.uniqueRule('quad') === null && SA.LEG_VARIANTS.some(x => x.id === 'quad'));
  if (previous0 === undefined) delete SA.CAMPAIGN[0].shopExtras; else SA.CAMPAIGN[0].shopExtras = previous0;
  if (previous1 === undefined) delete SA.CAMPAIGN[1].shopExtras; else SA.CAMPAIGN[1].shopExtras = previous1;

  // 三场教程后开店，后期模块仍由各自可选首胜解锁。
  SA.S.reset();
  for (let wins = 0; wins < 3; wins++) {
    denied(SA, 'track');
    SA.Camp.win();
  }
  assert(SA.Camp.has('shop') && !SA.Camp.has('street') && SA.S.buyable('track'));
  assert(SA.S.buyable('cannon_s') && SA.S.buyable('plate') && SA.S.buyable('bucket') && SA.S.buyable('tank_s'));
  for (const id of ['boiler', 'armor', 'tank_tall', 'cannon_m', 'water', 'mg']) denied(SA, id); // 尚未打赢对应关卡或晋级前不提前售卖。
  denied(SA, 'mortar_s'); // 选打的小臼炮未包含在海选补给中。
  assert.strictEqual(SA.S.invCount('cannon_s'), 1, '首胜实物应只发一件');
  assert.strictEqual(SA.S.invCount('tank_s'), 1, '第三场实物应只发一件');
  require('./qualifier-fixture').qualify(SA);
  const current = SA.S.d.camp;
  SA.S.d.money = 100000;
  while (SA.Camp.current().challenge.number <= 10) {
    denied(SA, 'quad');
    SA.Camp.win();
    assert(SA.Camp.has('street'), '跳过商业赛的玩家在晋级后仍须能进入街头赛');
  }
  assert(SA.S.buyable('quad') && SA.S.invCount('quad') === 3, '第二次晋级补给未开放普通四足');
  let opts;
  SA.Battle.start = value => { opts = value; };
  // 同一组逐场开放。沿途可选赛不能跳过，也不应再次发普通四足。
  for (const n of [11, 12, 13]) {
    const row = SA.S.arenaEntries(SA.Camp.category(n)).find(e => e.number === n);
    assert(row?.next && !SA.S.arenaEntries(SA.Camp.category(14)).some(e => e.number === 14));
    SA.Camp.win(SA.Camp.stage(...row.key.split(',').map(Number)));
    assert.strictEqual(SA.S.invCount('quad'), 3);
  }
  const entry = SA.S.arenaEntries(SA.Camp.category(14)).find(e => e.number === 14);
  assert(entry && !entry.lock && !entry.replay, '四足缺少可选首胜入口');
  const progress = SA.Camp.crownWins(), stock = SA.S.invCount('quad');
  const [ci, si] = entry.key.split(',').map(Number);
  const quantity = SA.Camp.stage(ci, si).rewardItems.filter(item => item.id === 'quad').reduce((n, item) => n + item.count, 0);
  entry.start();
  SA.S.settleBattle({ mode: opts.mode, opts, win: true, prize: opts.prize, enemyName: opts.enemyName,
    playerVehicle: SA.V.clone(SA.S.d.vehicle), survivors: [] });
  assert.equal(SA.Camp.crownWins(), progress, '可选首胜推进冠军线');
  assert.equal(SA.S.invCount('quad'), stock + quantity, '已有补给件仍须发放本场固定赠品');
  assert(SA.S.buyable('quad') && SA.S.buy('quad'), '四足解锁后普通底盘不可购买');
  denied(SA, 'quad:pedrail');

  current.done = true; current.mat = 6;
  assert(SA.S.buyable('mortar'), '全战役完成后遗漏已解锁模块');
  denied(SA, 'cockpit_pair'); // 全战役完成后驾驶舱仍禁售。
  denied(SA, 'cannon_giant');
  denied(SA, 'boss_ram');
  current.feat = [];
  denied(SA, 'track');
  return { progress: true, currentChapterExtras: true, oldSavePreserved: true, uniqueAndMaterialGate: true };
}

module.exports = { run };
if (require.main === module) {
  try { console.log(JSON.stringify(run(), null, 2)); }
  catch (error) { console.error(error.stack || error.message); process.exitCode = 1; }
}
