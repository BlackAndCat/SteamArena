/* 首关奖励与实战开火回归：真实存档规则在独立 VM 中运行，不写用户存档。 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./evolve');
const source = name => fs.readFileSync(path.join(__dirname, '../js', name), 'utf8');

function run() {
  const { SA, context } = loadGame(), memory = new Map();
  context.localStorage = { getItem: key => memory.get(key) || null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
  SA.S.reset();
  assert.deepStrictEqual(Object.keys(SA.S.d.inv), [], '新档仍预置了装甲或机炮');
  const first = SA.Camp.stage(0, 0);
  assert.deepStrictEqual(Array.from(first.rewardItems, x => x.id), ['cannon_s'], '首胜合并了额外物品');
  assert.strictEqual(first.rewardItems[0].mt, 1);
  assert.strictEqual(first.unlock.note, undefined, '仍在提示新档未获得的机枪和装甲');
  // 只重存车辆不能把旧保底变成新赠品。工作台明确设置同款水罐时仍要尊重。只在当前 VM 里换引用。
  const records = SA.STAGE_CARS.records, original = records['0:0'];
  try {
    records['0:0'] = SA.StageCars.makeRecord(0, 0, first, first.vehicle);
    assert.deepStrictEqual(Array.from(SA.Camp.current().rewardItems, x => x.id), ['cannon_s'], '单独保存车辆提前发水罐');
    records['0:0'] = SA.StageCars.makeRecord(0, 0, first, first.vehicle, { rewardItems: [{ id: 'tank_s', count: 1, mt: 1 }] });
    const saved = SA.StageCars.merge(first, 0, 0);
    assert.deepStrictEqual(Array.from(saved.rewardItems, x => x.id), ['cannon_s', 'tank_s']);
    assert(saved.unlock.mods.includes('tank_s'));
    SA.Camp.win();
    assert.equal(SA.S.invCount('tank_s'), 1, '作者新增奖励只预览而未入库');
  } finally { records['0:0'] = original; SA.S.reset(); }
  const result = SA.Camp.win();
  assert(result.lines.some(line => line.includes(SA.MODULES.cannon_s.name)));
  assert.strictEqual(SA.S.d.inv.cannon_s, 1, '首胜未实发小炮');
  assert(!SA.S.buyable('cannon_s') && !SA.Camp.has('shop'), '首胜提前开放商店');
  assert(!SA.Camp.claimSalvage({ id: 'tank_s', mt: 1 }, result.received), '可以提前缴获第三场的水罐');
  assert.deepStrictEqual(Array.from(result.received, x => x.id), ['cannon_s'], '未领取的物品进入结算图纸');
  SA.S.save(); SA.S.load(); SA.Camp.backfill(); SA.Camp.backfill();
  assert.strictEqual(SA.S.d.inv.cannon_s, 1, '刷新后重复发首关奖励');

  // 重打是友谊赛结算，不会调用 Camp.win() 发固定奖励。
  const beforeReplay = SA.S.d.inv.cannon_s;
  SA.S.settleBattle({ mode: 'campaign', replay: true, win: true, opts: { stageKey: '0,0' }, enemyName: first.name });
  assert.strictEqual(SA.S.d.inv.cannon_s, beforeReplay);

  // 实装在原型车上方，不补货、没有额外购置。第三场结束两条奖励路线应持有相同数量。
  const d = SA.S.d, before = d.money;
  SA.S.installStock(d.vehicle, 'cannon_s', 7, 8, 1, 'body', null, [], null);
  assert.equal(SA.S.invCount('cannon_s'), 0);
  assert.equal(d.money, before);
  assert(SA.V.stats(d.vehicle).canDeploy && !SA.V.blockedList(d.vehicle).length);
  // 机枪先装、小炮后装。重装机枪后，两组的数字键应对调，实战副本和读档也要保持。
  const weaponKeys = v => {
    const guns = [];
    SA.V.each(SA.V.battleCopy(v), cell => { if (SA.isGun(cell.id)) guns.push({ cell }); });
    return [...SA.V.crewPlan(guns, 1, null).groups];
  };
  assert.deepStrictEqual(weaponKeys(d.vehicle), ['mg_s', 'cannon_s']);
  // 海选第二场先认键位，2.4 秒后才切换首胜小炮。曾在第 17 秒丢掉两炮，随后空等了一分钟。
  const st = SA.Camp.current(), debug = SA.Battle.debug;
  SA.go = () => {};
  const duel = debug.startSeeded({ mode: 'campaign', enemyVehicle: st.vehicle, aim: st.aim, style: st.style,
    terrain: st.terrain, bounds: st.chapter.bounds, statMultipliers: st.statMultipliers }, 442587);
  duel.headless = true;
  let target, lostAt, cannonFired = false;
  duel.onEvent = (type, data) => {
    if (type === 'fire' && data.p && data.id === 'cannon_s') cannonFired = true;
  };
  SA.V.each(duel.e.v, (cell, r, c, layer) => { if (SA.isCockpit(cell.id)) target = [r, c, layer]; });
  for (let i = 0; i < 600 && !duel.ending && !duel.done; i++) {
    if (i === 16) { duel.p.sel = 'cannon_s'; duel.keys.fire = true; }
    const [x, y] = debug.cellCenter('e', ...target);
    duel.aimScreen = [(x - duel.cam.x) * duel.cam.z, (y - duel.cam.y) * duel.cam.z];
    debug.step(0.15);
    if (!duel.p.weapons.length) lostAt ??= duel.t;
  }
  assert(cannonFired && duel.e.events.fire, '未用首胜小炮和钉子号真实交火');
  assert(lostAt == null || duel.t - lostAt < 40, '海选第二场失去两炮后长时间无从还击');
  assert(duel.t < 90 && !duel.timeout, '海选第二场有效瞄准仍拖到超时');
  let mg;
  SA.V.each(d.vehicle, (cell, r, c, layer) => { if (cell.id === 'mg_s') mg = [layer, r, c]; });
  assert(SA.S.removeVehicleCell(...mg).ok);
  assert.deepStrictEqual(weaponKeys(d.vehicle), ['cannon_s']);
  SA.S.installStock(d.vehicle, 'mg_s', mg[1], mg[2], 1, mg[0], null, [], null);
  assert.deepStrictEqual(weaponKeys(d.vehicle), ['cannon_s', 'mg_s']);
  assert.deepStrictEqual(weaponKeys(SA.V.clone(d.vehicle)), ['cannon_s', 'mg_s']);
  assert.equal(SA.V.powerFactors(30, 30).reload, 1);
  assert.equal(SA.V.powerFactors(45, 30).speed, 0);
  assert.equal(SA.V.powerFactors(45, 30).reload, 0.05);
  assert.equal(SA.V.powerFactors(60, 30).speed, 0);
  assert.equal(SA.V.powerFactors(60, 30).reload, 0.05);
  assert.equal(SA.V.powerFactors(45, 0).speed, 0);
  assert.equal(SA.V.powerFactors(45, 0).reload, 0);
  SA.Camp.win();
  assert(!SA.Camp.has('shop') && !SA.S.invCount('tank_s'));
  assert(!SA.Camp.claimSalvage({ id: 'tank_s', mt: 1 }), '刚到第三场就能提前捡到未领的赠品');
  const third = SA.Camp.win();
  assert(SA.Camp.has('shop') && !SA.Camp.has('street') && SA.Camp.has('bank'), '第三胜应开放商店与银行贷款，防止维修死锁');
  assert.equal(SA.Camp.current().challenge.number, 6, '海选结束后未直达首场晋级');
  assert.equal(SA.Camp.crownWins(), 3);
  // 海选补给跟原首胜合并，仅通知一次，不把已开放模块冒充新权限。
  assert.equal(third.unlocks.length, 1);
  const unlocked = third.unlocks[0].u;
  assert(!unlocked.grid);
  assert.deepStrictEqual(Array.from(unlocked.feat), ['shop']);
  assert.deepStrictEqual(Array.from(unlocked.mods), ['bucket', 'tank_s']);
  assert.deepStrictEqual({ ...d.inv }, { plate: 2, bucket: 1, tank_s: 1 });
  for (const id of ['track', 'boiler_s', 'mg_s', 'cannon_s', 'plate', 'bucket', 'tank_s']) assert(SA.S.buyable(id), `首开商店缺少 ${id}`);
  assert(!SA.S.buyable('open_frame'), '镂空框架应延后到快通关前解锁');
  for (const id of ['boiler', 'armor', 'tank_tall', 'cannon_m', 'mg', 'water', 'cockpit_pair']) assert(!SA.S.buyable(id), `首开商店提前出售未解锁模块 ${id}`);
  // 尚未击败熟铁晋级车，即使持有高档锭也不能提前缴获熟铁件。
  assert(!SA.Camp.claimSalvage({ id: 'mg_s', mt: 2 }, third.received));
  assert(SA.Camp.claimSalvage({ id: 'mg_s', mt: 1 }, third.received));
  assert.equal(third.received.at(-1).mt, 1);
  assert.equal(third.received.at(-1).salvage, true);
  // 64 强首胜保留两种火炮，重甲开售，改装补贴等于当场购买一块重甲的价格。
  for (const id of ['armor_heavy', 'autoloader', 'side_cannon']) {
    assert(!SA.Camp.claimSalvage({ id, mt: 1 }), id + ' 在 64 强前提前缴获');
  }
  assert.equal(SA.Camp.current().prize, 770 + SA.buyPrice('armor_heavy'));
  assert.equal(SA.Camp.win().received, undefined, '未通过海选不应发放晋级奖励');
  require('./qualifier-fixture').qualify(SA);
  const fourth = SA.Camp.win();
  assert.equal(SA.Camp.maxMat(), 2);
  assert(SA.Camp.has('shop') && SA.Camp.has('bank'));
  assert.deepStrictEqual(Array.from(fourth.received, x => [x.id, x.mt]), [['mortar', 1], ['cannon', 2], ['spike', 1]]);
  assert.equal(SA.S.invCount('spike', 1), 1, '未打独角兽也应在第一次晋级时拿到撞角');
  assert(SA.Camp.has('street') && !SA.Camp.has('blueprints'));
  for (const id of ['tank_tall', 'cannon_m', 'boiler', 'armor', 'armor_heavy', 'autoloader', 'side_cannon']) assert(SA.S.buyable(id) && !SA.S.invCount(id), id + ' 只开放选购');
  assert.equal(SA.S.invCount('cannon', 2), 1);
  assert.equal(SA.S.invCount('cockpit_pair'), 0, '未挑战双管哨兵就获得了联合驾驶舱');
  const fifth = SA.Camp.win();
  assert.equal(SA.Camp.maxMat(), 3);
  assert.equal(SA.S.invCount('quad'), 3, '第二次晋级缺少四足补给');
  assert.deepStrictEqual(Array.from(fifth.received, x => x.id), ['mg2', 'quad']);
  assert(SA.Camp.has('blueprints'));
  for (const id of ['water', 'mg', 'radiator', 'condenser']) assert(SA.S.buyable(id) && !SA.S.invCount(id), id + ' 只开放选购');

  // 旧版本已经拿过水罐，即使卖出或装车也按当时的承诺在第三场补小炮。
  SA.S.reset();
  Object.assign(SA.S.d.camp, { roster: 2, st: 1 });
  SA.S.addInv('tank_s', 1, 1);
  SA.S.save(); SA.S.load(); SA.Camp.backfill();
  assert.equal(SA.Camp.stage(0, 0).rewardItems[0].id, 'tank_s');
  assert.equal(SA.Camp.stage(0, 2).rewardItems[1].id, 'cannon_s');
  SA.Camp.win(); SA.Camp.win(); SA.S.save(); SA.S.load(); SA.Camp.backfill();
  assert.deepStrictEqual({ ...SA.S.d.inv }, { tank_s: 1, plate: 2, bucket: 1, cannon_s: 1 });

  // 只按进度迁移。领过并装上的水罐已经不在仓库里，不能据此重发，第三胜仍能拿到小炮。
  SA.S.reset();
  Object.assign(SA.S.d.camp, { roster: 2, st: 1 });
  SA.S.addInv('tank_s', 1, 1);
  SA.S.installStock(SA.S.d.vehicle, 'tank_s', 7, 7, 1, 'body', null, [], null);
  assert.equal(SA.S.d.vehicle.body[7][7].id, 'tank_s');
  SA.S.save(); SA.S.load(); SA.Camp.backfill();
  SA.Camp.win(); SA.Camp.win(); SA.S.save(); SA.S.load(); SA.Camp.backfill();
  assert.equal(SA.V.countIds(SA.S.d.vehicle).tank_s, 1);
  assert.equal(SA.S.invCount('tank_s'), 0);
  assert.equal(SA.S.invCount('cannon_s'), 1);

  // 更早的档没有奖励版本号。首胜前可以切到新顺序，首胜后即便水罐已经卖掉，也不能重复补发。
  for (const won of [false, true]) {
    SA.S.reset();
    delete SA.S.d.camp.roster;
    SA.S.d.camp.st = won ? 1 : 0;
    SA.S.save(); SA.S.load(); SA.Camp.backfill();
    assert.equal(SA.S.d.camp.roster, won ? 2 : 3);
    assert.equal(SA.S.invCount('tank_s') + SA.S.invCount('cannon_s'), 0);
    if (!won) SA.Camp.win();
    SA.Camp.win(); SA.Camp.win(); SA.S.save(); SA.S.load(); SA.Camp.backfill();
    assert.equal(SA.S.invCount('cannon_s'), 1);
    assert.equal(SA.S.invCount('tank_s'), won ? 0 : 1);
  }

  const starterIds = SA.V.countIds(SA.S.starterVehicle());
  for (const id of ['helmet', 'track', 'boiler_s', 'mg_s']) assert(starterIds[id] > 0, `初始车缺少 ${id}`);
  // 真实画面层进入第一关，确认普通开战动画结束后能直接射击。
  const frames = [], canvases = [], keys = {}, makeElement = context.document.createElement;
  // 实战循环会捕获错误继续画下一帧。在这个独立运行环境中让异常直接使检查失败。
  context.console = { ...context.console, error(err) { throw err; } };
  context.document.createElement = tag => {
    const el = makeElement(tag);
    // 鼠标悬停时，部件耐久条通过 CSS 变量随车移动。
    el.style.setProperty = (name, value) => { el.style[name] = String(value); };
    el.clientWidth = 1296; el.offsetHeight = 140;
    el.listeners = {};
    el.addEventListener = (type, fn) => { el.listeners[type] = fn; };
    if (tag === 'canvas') canvases.push(el);
    return el;
  };
  context.requestAnimationFrame = fn => { frames.push(fn); };
  context.addEventListener = (type, fn) => { (keys[type] ||= []).push(fn); };
  // 本检查只验证战斗逻辑；场景与特效绘制都用空实现保留真实画面层调用路径。
  SA.Scenes = { pick: () => ({}), back() {}, fxBack() {}, floor() {}, barriers() {}, front() {}, fxFront() {} };
  SA.PX = { init() {}, ui: { btn: () => context.document.createElement('button') } };
  SA.Story = { emblem: () => ({ cv: context.document.createElement('canvas'), muzzles: [] }), tutorial: () => null };
  SA.go = page => { SA.current = page; };
  vm.runInContext(source('battle-view.js'), context, { filename: 'js/battle-view.js' });
  vm.runInContext(source('battle.js'), context, { filename: 'js/battle.js' });
  SA.S.reset();
  // 与 sim.html 一样加载画面脚本但不创建实战场景，模拟结束不能访问镜头、白旗或观众。
  const sim = SA.Battle.simulate({ p: SA.S.d.vehicle, e: SA.Camp.stage(0, 0).vehicle, seed: 41000 });
  assert(sim && Number.isFinite(sim.t) && sim.winner, '未进入实战时，战役模拟无法独立完成');
  SA.S.arenaEntries('camp').find(e => e.next).start();
  const battle = SA.Battle.debug.B;
  battle.hudT = 100;
  assert.strictEqual(battle.opts.stageKey, '0,0');
  assert.notStrictEqual(battle.intro?.mode, 'tutor');
  const canvas = canvases.find(c => c.listeners.pointermove);
  assert(canvas.width > 0 && canvas.height > 0, '首关画布未完成实际尺寸适配');
  let now = 0;
  const nextFrame = () => { const frame = frames.shift(); assert(frame, '战斗动画帧中断'); frame(now += 50); };
  for (let i = 0; i < 110 && battle.intro; i++) nextFrame();
  assert.strictEqual(battle.intro, null, '开战动画未结束');
  const timeBefore = battle.t;
  nextFrame();
  assert(battle.t > timeBefore && !battle.done, '开场后战斗未推进');
  // 首次不用鼠标也要能开火，默认点固定在屏幕上，随后不得把指针选择抢回去。
  const space = type => { for (const onKey of keys[type] || []) onKey({ type, code: 'Space', preventDefault() {} }); };
  assert(!battle.aimScreen && !battle.p.events.fire, '未操作就产生瞄准或射击');
  space('keydown');
  const initialPoint = Array.from(battle.aimScreen);
  for (let i = 0; i < 20 && !battle.p.events.fire; i++) nextFrame();
  space('keyup');
  assert(battle.p.events.fire > 0, '未移动鼠标时按空格未能打出首发');
  assert.deepStrictEqual(Array.from(battle.aimScreen), initialPoint, '初始瞄准点擅自跟踪目标');
  // 从真实画布鼠标事件瞄准，再用已绑定的 Space 键输入开火。
  let enemyCell;
  SA.V.each(battle.e.v, (cell, r, c) => { if (!enemyCell && cell.hp > 0) enemyCell = { r, c }; });
  assert(enemyCell, '第一关敌车没有可瞄准部件');
  const [ex, ey] = SA.Battle.debug.cellCenter('e', enemyCell.r, enemyCell.c);
  canvas.listeners.pointermove({ clientX: (ex - battle.cam.x) * battle.cam.z / 1280 * 1000, clientY: (ey - battle.cam.y) * battle.cam.z / 720 * 600 });
  const pointed = Array.from(battle.aimScreen);
  space('keydown');
  assert.deepStrictEqual(Array.from(battle.aimScreen), pointed, '按空格覆盖了已有的鼠标指向');
  const shotsBefore = battle.p.events.fire;
  for (let i = 0; i < 160 && battle.p.events.fire === shotsBefore && !battle.done; i++) nextFrame();
  assert(battle.p.events.fire > shotsBefore, '第一关恢复后按开火键没有发射弹丸');
  // 车间六行、战斗七行，战斗包含新增火控键，封存的双足操作不显示。
  const editor = source('editor.js'), uiJs = source('ui.js');
  assert(/!SA\.RELEASE \? h\('button', \{ class: 'ed-help'[^\n]*SA\.UI\.controls\(\)/.test(editor), '车间「?」应在正式版隐藏并在开发版打开操作一览');
  const rows = group => JSON.parse(uiJs.match(new RegExp(`rows\\('controls_${group}', (\\[[^\\]]+\\])\\)`))[1]);
  assert.deepStrictEqual(rows('g'), [1, 2, 3, 4, 5, 6]);
  assert.deepStrictEqual(rows('b'), [1, 2, 3, 4, 8, 6, 7]);
  const ui = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/ui.json'), 'utf8')).messages;
  const helpLines = ['g', 'b'].flatMap(group => rows(group).map(i => `controls_${group}${i}`)).map(key => {
    assert(typeof ui[`${key}_k`] === 'string' && typeof ui[`${key}_v`] === 'string', `操作一览缺少 ${key}`);
    return `${ui[`${key}_k`]} ${ui[`${key}_v`]}`;
  }).join('\n');
  assert(/左键/.test(helpLines) && /右键/.test(helpLines) && /按住左键稳住准星/.test(helpLines));
  assert(!/双足|双组|武器组/.test(helpLines));
  return { firstReward: beforeReplay, firstStageFired: true, helpItems: rows('g').length + rows('b').length };
}

if (require.main === module) console.log(JSON.stringify(run()));
module.exports = { run };
