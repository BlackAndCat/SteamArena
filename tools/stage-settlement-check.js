'use strict';

// 关卡经济回归：从正式出战入口取得战斗结果，使用真实结算和战后修理按钮。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./game-runtime');

function runtime(chooseSalvage = false) {
  const { SA, context } = loadGame();
  const memory = new Map();
  context.localStorage = { getItem: key => memory.get(key) || null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
  let battleApi, result;
  SA.BattleView = { create(api) {
    battleApi = api;
    return { start: opts => api.startState(opts), gameSpeed: () => 1, teardown() {}, emit() {}, presentResult(value) { result = value; } };
  } };
  SA.go = () => {};
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/battle.js'), 'utf8'), context);

  // 仅替换 DOM 容器和绘图；按钮事件、结算、付款与修复都执行正式代码。
  class Element {
    constructor(tag = 'div') { this.tag = tag; this.children = []; this.events = {}; this.style = {}; this.classList = { add() {}, remove() {} }; }
    get childNodes() { return this.children; }
    prepend(...children) { this.children.unshift(...children); }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    addEventListener(type, fn) { this.events[type] = fn; }
    setAttribute(key, value) { this[key] = value; }
    // 结算图纸会读取实物缩略图的透明边界。给一枚有左右透明边的像素，便于验证真实裁剪和绘制。
    getContext() {
      return { getImageData: () => ({ data: [0, 0, 0, 0, 60, 40, 20, 255, 0, 0, 0, 0] }),
        drawImage: (image, x, y) => { this.crop = [x, y]; }, clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
        setLineDash: pattern => { this.dashes = pattern.length; },
        strokeRect: (x, y, w, h) => { this.frame = [x, y, w, h]; (this.frames ??= []).push(this.frame); },
        save() {}, restore() {}, translate() {}, scale() {} };
    }
    focus() {}
    remove() {}
    set innerHTML(value) { this.children = []; }
    get textContent() { return this.children.map(child => typeof child === 'string' ? child : child.textContent || '').join(''); }
    set textContent(value) { this.children = [String(value)]; }
  }
  const modal = new Element(), toast = new Element();
  context.Node = Element;
  context.document.createElement = tag => new Element(tag);
  context.document.createTextNode = text => String(text);
  context.document.querySelector = selector => selector === '#modal' ? modal : selector === '#toast' ? toast :
    selector === '#modal .panel-head' ? modal.children[0].children[0] : new Element();
  context.document.body = new Element('body');
  SA.SPR.moduleCanvas = () => Object.assign(new Element('canvas'), { width: 3, height: 1 });
  SA.SPR.drawModule = () => {};
  SA.SPR.renderVehicle = () => new Element('canvas');
  SA.PX = { init() {}, gear: () => new Element(), RAMP: { brass: [] }, ui: {
    stamp: kids => SA.h('span', { class: 'px-stamp' }, kids),
    btn: () => new Element('button'), counter: () => new Element(), plate: () => new Element(), tag: () => new Element(),
    num: () => new Element(), img: () => new Element(),
  } };
  SA.nav = () => {};
  SA.Story = null; SA.StoryDev = null;
  SA.CampUI.unlockDialog = (_unlock, next) => next();
  if (!chooseSalvage) SA.CampUI.salvageDialog = (_survivors, next) => next();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/ui.js'), 'utf8'), context);

  function play(entry, outcome) {
    result = null;
    entry.start();
    const battle = SA.Battle.debug.B;
    SA.V.each(battle.p.v, cell => { cell.hp = Math.max(1, cell.hp - 2); });
    if (typeof outcome === 'function') outcome(battle, battleApi);
    else if (outcome === 'draw') { battle.draw = '测试平手'; battle.ending = SA.K.BATTLE.ENDING_TIME; }
    else if (outcome === 'retreat') battleApi.retreat();
    else battleApi.kill(outcome === 'win' ? battle.e : battle.p, '测试判负');
    for (let i = 0; i < 600 && !battle.done; i++) {
      battleApi.step(1 / 60);
      if (battle.victoryFlag) battleApi.skipResult();
    }
    assert(result, `战斗没有产生结果 ${entry.key} · ${outcome}`);
    return result;
  }
  function button(label) {
    const visit = item => item instanceof Element && (item.tag === 'button' && item.textContent.includes(label) ? item : item.children.map(visit).find(Boolean));
    return visit(modal);
  }
  return { SA, context, play, modal, toast, button };
}

// 战报首屏保留结果与比分。更多数据交给原生折叠控件，键盘和触屏可用同一处入口。
function reportDetail(root, cls, title) {
  const find = item => item.className === cls ? item : item.children?.map(find).find(Boolean);
  const detail = find(root);
  assert(detail?.tag === 'details' && !detail.open, cls + ' 不应在结算时直接展开');
  assert.equal(detail.children[0].tag, 'summary');
  assert.equal(detail.children[0].textContent, title);
  return detail;
}

// 荣誉赛仍按实伤与剩余耐久裁决。用第 4 关的真实首战和重赛签位核对战报。
function checkClockReport() {
  for (const compact of [true, false]) for (const expected of ['win', 'loss', 'draw', 'empty', 'replay']) {
    const { SA, context, play, modal, button } = runtime();
    context.matchMedia = query => ({ matches: compact && query === '(pointer: fine)' });
    SA.S.reset();
    // 荣誉赛结算会在赛程视图预选对手，沙盒保留这个画面层接口。
    SA.Arena = { select() {} };
    require('./qualifier-fixture').advance(SA, 3);
    require('./qualifier-fixture').qualify(SA);
    if (expected === 'replay') SA.Camp.win(SA.Camp.stage(1, 0));
    const entry = SA.S.arenaEntries('elite').find(row => row.number === 4 && row.replay === (expected === 'replay'));
    assert(entry && entry.mode === 'elite', '缺少荣誉赛计分签位');
    const res = play(entry, battle => {
      SA.V.each(battle.p.v, cell => { cell.hp = SA.V.maxHp(cell); });
      battle.p.dealt = expected === 'empty' ? 0 : expected === 'loss' ? 20 : expected === 'draw' ? 40.5 : 60;
      battle.e.dealt = expected === 'empty' ? 0 : 40;
      battle.t = SA.K.BATTLE_TIME - 1 / 120;
    });
    assert.equal(res.opts.honor, true, '计分夹具误入冠军赛');
    assert.equal(res.replay, expected === 'replay', '荣誉赛重赛身份不符');
    const score = SA.Battle.debug.B.timeout;
    assert(score && res.timeout === score, '战报未沿用裁决帧的分数');
    const share = expected === 'empty' ? 0.5 : res.dealt / (res.dealt + 40);
    assert(Math.abs(score.p - (0.4 + 0.6 * share)) < 1e-6, '伤害分应按双方实伤占比分配，空局平分');
    assert.strictEqual(res.draw, expected === 'draw' || expected === 'empty', '微小分差和双方无伤的空局均应判平');
    assert.strictEqual(res.win, expected === 'win' || expected === 'replay');
    SA.UI.afterBattle(res);
    const caption = SA.Config.text('result_clock_score', (score.p * 100).toFixed(1), (score.e * 100).toFixed(1));
    assert(!modal.textContent.includes(res.reason), '比分之外又显示了胜负判词');
    assert(!modal.textContent.includes(caption), '战报不应展示内部隐藏的裁决得分');
    assert(!modal.textContent.includes(SA.Config.text('result_clock_rule', 60, 40)), '战报不应展示隐藏计分公式');
    if (!res.win) assert(button(SA.Config.text('ui_challenge_fixtures')), '失利或打平后未标明返回赛程');
  }
}

// 第 6 关保留正常胜败白旗、首胜赠品与重赛操作，不再借用裁决制造结算。
function checkChampionReport() {
  for (const compact of [true, false]) for (const expected of ['win', 'loss', 'replay']) {
    const { SA, context, play, modal, button } = runtime();
    context.matchMedia = query => ({ matches: compact && query === '(pointer: fine)' });
    SA.S.reset();
    require('./qualifier-fixture').advance(SA, expected === 'replay' ? 4 : 3);
    if (expected !== 'replay') require('./qualifier-fixture').qualify(SA);
    const entry = SA.S.arenaEntries('camp').find(row => row.number === 6 && row.replay === (expected === 'replay'));
    assert(entry && entry.mode === 'camp', '缺少第 6 关冠军签位');
    const res = play(entry, expected === 'loss' ? 'loss' : 'win');
    const battle = SA.Battle.debug.B;
    assert(!res.timeout && !battle.timeout, '正常冠军结算误用裁决');
    assert(expected === 'loss' ? battle.defeatFlag : battle.victoryFlag, '正常冠军胜败缺少白旗');
    assert.strictEqual(res.win, expected !== 'loss');
    assert.equal(res.replay, expected === 'replay', '冠军重赛身份不符');
    SA.UI.afterBattle(res);
    assert(!modal.textContent.includes(SA.Config.text('arena_challenge_complete')), '第 6 关首胜、失败或重打误报夺冠');
    if (compact && expected === 'win') {
      // 64 强海报已明示两门炮。两张实物图都能试射，不再设一次手动揭晓。
      const title = SA.Config.text('module_material_name', SA.MATS[2].name, SA.MODULES.cannon.name);
      assert(!modal.textContent.includes(SA.Config.text('result_reveal')), '海报已明示的两门炮不再遮住');
      assert(button(SA.MODULES.mortar.name + ' ×1'), '没有展示主赠品高抛炮');
      assert(button(title + ' ×1') && !button(SA.Config.text('result_salvaged', title)), '首胜附赠炮未作为独立实物列出');
      assert(!button(title + ' ×1').disabled && !button(SA.MODULES.mortar.name + ' ×1').disabled, '领到的炮无法操作');
    }
    if (!res.win) assert(button(SA.Config.text('ui_challenge_fixtures')), '冠军失利后未标明返回赛程');
    if (compact && res.win) assert.equal(!!button(SA.Config.text('ui_challenge_fixtures')), !res.replay,
      '正式首胜可直接看赛程，复赛保留原操作');
  }
}

// 同一辆带旧伤的车退出、战败或打平，只列实收和维修单，不能把旧伤算成新增战损。
function checkRetryReport() {
  const { SA, context, play, modal, button } = runtime();
  context.matchMedia = query => ({ matches: query === '(pointer: fine)' });
  SA.S.reset();
  require('./qualifier-fixture').advance(SA, 3);
  require('./qualifier-fixture').qualify(SA);
  SA.V.each(SA.S.d.vehicle, cell => { cell.hp -= 1; });
  SA.S.save(); SA.S.load(); // 从同一种读档格式比较旧伤和重试后的实车。
  const before = JSON.stringify(SA.S.d.vehicle);
  for (const outcome of ['loss', 'draw', 'retreat']) {
    // 每局结束后会重新读档，和重开赛程一样使用新档上的出战入口。
    const entry = SA.S.arenaEntries('camp').find(row => row.next);
    const res = play(entry, outcome);
    SA.UI.afterBattle(res);
    assert(!res.timeout && !modal.textContent.includes(SA.Config.text('result_clock_rule', 60, 40)), '未到时限却展示了裁决');
    assert(!modal.textContent.includes(res.reason), '战报重复显示了本场结束原因');
    assert(!modal.textContent.includes('不计战损和利息'), '战报仍显示重试说明');
    assert(button(SA.Config.text('result_prior_repair', '').trim()), '战报没有区分旧伤和本场战损');
    assert(!modal.textContent.includes(SA.Config.text('result_victory_income')), '平局出场费误写为胜利收入');
    SA.S.load();
    assert.strictEqual(JSON.stringify(SA.S.d.vehicle), before, '重试前车况发生了变化');
  }
  // 寿辰前夜只在首次获胜时免修。紧凑战报没有维修按钮，关闭或刷新前应已完成修复。
  require('./qualifier-fixture').advance(SA, 8);
  // 本轮先打完荣誉赛 29、30、32，才开放额外赛 31 和 33。
  for (const i of [0, 1, 3, 2]) SA.Camp.win(SA.Camp.stage(5, i));
  const eve = SA.S.arenaEntries('extra').find(row => row.number === 33);
  const money = SA.S.d.money;
  SA.UI.afterBattle(play(eve, 'win'));
  assert(modal.textContent.includes(SA.Config.text('ui_repair_free_done')), '战报未说明胜利免修已兑现');
  assert(!button(SA.Config.text('ui_cf2f1a6510a9')), '免修已自动兑现又出现手动维修按钮');
  SA.S.load();
  assert.strictEqual(SA.S.d.money, money + eve.prize, '胜局免修扣了维修费');
  SA.V.each(SA.S.d.vehicle, cell => assert.strictEqual(cell.hp, SA.V.maxHp(cell), '胜利免修未保存'));
}

// 第一轮的键是数字 0。锦标赛判负、平局与撤退均保留赛前旧伤，重试必须从当前轮重新开票。
function checkTourReport() {
  for (const pointer of ['fine', 'coarse']) {
    const { SA, context, play, modal, button } = runtime();
    context.matchMedia = query => ({ matches: query === `(pointer: ${pointer})` });
    SA.S.reset();
    require('./qualifier-fixture').advance(SA, SA.RULES.league.camp.length);
    SA.V.each(SA.S.d.vehicle, cell => { cell.hp -= 1; });
    const before = JSON.stringify(SA.S.d.vehicle);
    for (const outcome of ['loss', 'draw', 'retreat']) {
      const res = play(SA.S.arenaEntries('tour')[0], outcome);
      SA.UI.afterBattle(res);
      assert.strictEqual(JSON.stringify(SA.S.d.vehicle), before, '锦标赛失利写回了新战损');
      assert(modal.textContent.includes(SA.Config.text('league_tour_condition')), '锦标赛战报没交代赛前车况');
      assert(!modal.textContent.includes('不计战损和利息'), '锦标赛错误承诺了免息');
      assert(button(SA.Config.text('result_prior_repair', '').trim()), '锦标赛维修没有区分旧伤');
      assert(button(SA.Config.text('ui_challenge_fixtures')), '锦标赛失利后不能回到赛程');
      const retry = button(SA.Config.text('league_tour_retry'));
      assert(retry, '锦标赛失利后不能直接重试');
      retry.events.click();
      const opts = SA.Battle.debug.B.opts;
      assert.strictEqual(opts.mode, 'tournament');
      assert.strictEqual(opts.season, 1);
      assert.strictEqual(opts.round, 0);
      assert.strictEqual(opts.contract, res.opts.contract + 1, '重试沿用了上一场的结算凭据');
      SA.S.load();
      assert.strictEqual(JSON.stringify(SA.S.d.vehicle), before, '读档后赛前车况丢失');
    }
    // 只保护失利。获胜仍带回本轮损伤，战报不再预告下一位对手。
    SA.UI.afterBattle(play(SA.S.arenaEntries('tour')[0], 'win'));
    assert.strictEqual(SA.S.d.round, 1);
    assert.notStrictEqual(JSON.stringify(SA.S.d.vehicle), before);
    assert(!modal.textContent.includes(SA.S.opponent().name));
    assert(!button(SA.Config.text('league_tour_retry')), '已经晋级仍可重试已胜轮');
    // 按有效首胜颁章。决赛失利、关账后再送达的同一战果不能借用下一季的轮次重复领奖。
    const awarded = () => modal.textContent.includes(SA.Config.text('league_tour_champion', 1));
    assert(!awarded());
    SA.S.d.round = SA.OPPONENTS.length - 1;
    SA.UI.afterBattle(play(SA.S.arenaEntries('tour').at(-1), 'loss'));
    assert(!awarded());
    const final = play(SA.S.arenaEntries('tour').at(-1), 'win');
    const count = SA.S.d.ingots.aether || 0;
    let music = 0;
    SA.BattleAudio = { report() { music++; } };
    SA.UI.afterBattle(final);
    assert(awarded() && modal.textContent.includes(SA.Config.text('league_tour_titles', 1)));
    assert.equal(music, 1, '没有缴获时也在颁章时奏响乐句');
    const prize = SA.INGOTS.aether.name + ' ×' + SA.RULES.tournament.championAether;
    assert.equal(modal.textContent.split(prize).length, 2, '冠军实物应与赛前报价相同，只显示一份');
    SA.S.load();
    assert.equal(SA.S.d.champion, 1);
    assert.equal(SA.S.d.ingots.aether, count + SA.RULES.tournament.championAether);
    SA.UI.afterBattle(final);
    assert(!awarded() && SA.S.d.champion === 1);
  }
  // 带缴获的决赛先授章，领取或放弃额外零件后仍能看到同一份结果，不重复播报白旗判词。
  for (const take of [true, false]) {
    const { SA, context, play, modal, button } = runtime(true);
    context.matchMedia = query => ({ matches: query === '(pointer: fine)' });
    SA.S.reset();
    require('./qualifier-fixture').advance(SA, SA.RULES.league.camp.length);
    SA.S.d.round = SA.OPPONENTS.length - 1;
    const final = play(SA.S.arenaEntries('tour').at(-1), 'win');
    final.survivors = [{ id: 'mortar', mt: 5 }];
    final.surrendered = true;
    final.reason = '测试决赛白旗';
    let music = 0;
    SA.BattleAudio = { report() { music++; } };
    SA.UI.afterBattle(final);
    const name = SA.MODULES.mortar.name, title = SA.Config.text('league_tour_champion', 1);
    const check = () => {
      assert.equal(modal.textContent.split(title).length, 2, '每屏只显示一枚冠军杯章');
      assert.equal(music, 1, '领取或放弃缴获后不再奏第二次乐句');
      assert(modal.textContent.includes(SA.INGOTS.aether.name + ' ×' + SA.RULES.tournament.championAether));
      assert(!modal.textContent.includes(SA.Config.text('editor_up_btn')), '颁章时只显示所得实物，不插入升材说明');
      assert(!modal.textContent.includes(final.reason));
      assert.equal(SA.S.d.champion, 1);
    };
    const action = button(take ? name : SA.Config.text('salvage_skip'));
    assert(action, '没有出现决赛缴获选择');
    check();
    assert(modal.textContent.indexOf(title) < modal.textContent.indexOf(name));
    action.events.click();
    check();
    assert(button(SA.Config.text('ui_challenge_fixtures')));
    assert.equal(SA.S.d.inv[SA.invKey('mortar', 5)] || 0, take ? 1 : 0);
  }
}

// 不能只测 claimSalvage 的返回值。走真实手选弹窗，检查战利品带进结算图纸且刷新不丢。
function checkSalvageChoice() {
  const { SA, play, modal, button } = runtime(true);
  SA.S.reset();
  const result = play(SA.S.arenaEntries('camp').find(row => row.next), 'win');
  // 黄铜教程不能捡熟铁件。只允许普通新装甲，水罐留给第三场，熟铁机枪留到晋级后。
  result.survivors = [{ id: 'armor', mt: 1 }, { id: 'mg_s', mt: 2 }, { id: 'tank_s', mt: 1 }];
  SA.UI.afterBattle(result);
  assert(!modal.textContent.includes(SA.MODULES.cannon_s.name), '教程未揭晓的赠品提前出现在缴获中');
  const choose = button(SA.MODULES.armor.name);
  assert(choose && !button(SA.MODULES.mg_s.name) && !button(SA.MODULES.tank_s.name), '手选列表未按当前奖励过滤');
  choose.events.click();
  const canvas = [];
  function visit(el) {
    if (el.tag === 'canvas' && el.crop) canvas.push(el);
    if (el.children) el.children.forEach(visit);
  }
  visit(modal);
  assert.equal(canvas.length, 2, '结算图纸应包含首胜赠品与选中的缴获');
  assert(canvas.every(el => el.crop[0] === -1 && el.crop[1] === 0), '实物透明边裁剪不正确');
  SA.S.load();
  assert.deepStrictEqual({ ...SA.S.d.inv }, { cannon_s: 1, armor: 1 }, '手选后立即刷新丢件或多发');

  // 明确跳过只放弃额外缴获，已经入库的首胜赠品和对应战报都要保留。
  SA.S.reset();
  const skipped = play(SA.S.arenaEntries('camp').find(row => row.next), 'win');
  skipped.survivors = result.survivors;
  SA.UI.afterBattle(skipped);
  button(SA.Config.text('salvage_skip')).events.click();
  canvas.length = 0;
  visit(modal);
  assert.equal(canvas.length, 1, '跳过后战报只显示固定赠品');
  SA.S.load();
  assert.deepStrictEqual({ ...SA.S.d.inv }, { cannon_s: 1 }, '跳过缴获不应吞掉赠品或自动领取');
}

// 海选后的原型车多装一挺机枪和一个高罐。复现寡妇首胜时同时收到两门炮、还可挑一台熟铁锅炉。
function checkSalvageReceipt() {
  const { SA, context, play, modal, button } = runtime(true);
  const { S, V, Config } = SA;
  context.matchMedia = query => ({ matches: query === '(pointer: fine)' });
  S.load();
  assert(S.skipTutorial());
  require('./qualifier-fixture').qualify(SA);
  const v = S.d.vehicle;
  V.mount(v, S.takeStock('mg_s', 1), 5, 8);
  S.buy('tank_tall'); V.mount(v, S.takeStock('tank_tall', 1), 6, 7);
  // 当前车体自带 6% 车速，行驶需求按增速后的满水总重计算。
  assert.equal(V.stats(v).demand, 33.4);
  S.save(); S.load(); // 与下方读档使用相同的车体扩格表示，再比较缴获前后的快照。
  const entry = S.arenaEntries('camp').find(row => row.next);
  const result = play(entry, 'win');
  result.survivors = [{ id: 'boiler_s', mt: 2 }];
  result.surrendered = true;
  result.reason = Config.text('battle_opponent_result', entry.name, Config.text('battle_605a242d802d'));
  let music = 0;
  SA.BattleAudio = { report() { music++; } };
  SA.UI.afterBattle(result);
  const rank = Config.text('league_round_4') + ' · ' + entry.name;
  assert.equal(modal.textContent.split(rank).length, 2, '缴获首屏缺少首次晋级章');
  assert.equal(music, 1);
  assert(!modal.textContent.includes(result.reason), '选择缴获前重复显示了白旗判词');
  assert(modal.textContent.includes(Config.text('arena_first_win_claimed')));
  for (const x of entry.gifts) {
    const name = Config.text('module_material_name', SA.MATS[x.mt].name, SA.MODULES[x.id].name) + ' ×' + x.count;
    assert(modal.textContent.includes(name) && !button(name), '已领赠品被遗漏或误列为候选');
  }
  const material = SA.invKey('boiler_s', 2), before = JSON.stringify([S.d.vehicle, S.d.money, S.d.ingots]);
  assert(modal.textContent.includes(Config.text('salvage_repair_swap', '78%', '100%')), '受损的旧锅炉没有标明换装条件和实际装填收益');
  button(Config.text('salvage_skip')).events.click();
  assert.equal(modal.textContent.split(rank).length, 2, '转到战报应保留同一枚晋级章');
  assert.equal(music, 1, '跳过缴获后重复播放了晋级音效');
  assert(!modal.textContent.includes(result.reason), '跳过额外缴获后又显示了白旗判词');
  assert(button(SA.MODULES.mortar.name + ' ×1'), '跳过额外缴获影响了赠品战报');
  S.load();
  assert.equal(JSON.stringify([S.d.vehicle, S.d.money, S.d.ingots]), before, '展开、跳过或读档改变了实车或余额');
  assert.equal(S.d.inv[material] || 0, 0);
  for (const x of entry.gifts) assert.equal(S.d.inv[SA.invKey(x.id, x.mt)], x.count, '首胜赠品数量错误');
  const boiler = S.d.vehicle.body[8][7], show = () => SA.CampUI.salvageDialog(result.survivors, () => {}, [], true);
  boiler.hp = V.maxHp(boiler);
  show();
  assert(modal.textContent.includes(Config.text('salvage_swap', '78%', '100%')), '同款完好锅炉应直接比较');
  boiler.hp = 0;
  show();
  assert(!modal.textContent.includes('→'), '报废件不能作为在役锅炉比较');
  assert(modal.textContent.includes(Config.text('ui_d392529f3b02')));
}

// 锦标赛保留一件能改善现车的部件和一种新火力。候选不足时，同级备用炮仍然可以领取。
function checkTourSalvage() {
  const { SA, play, modal, button } = runtime(true);
  const { S, V, Camp, Config } = SA;
  S.reset();
  require('./qualifier-fixture').advance(SA, SA.RULES.league.camp.length);
  S.d.season = 2;
  S.d.vehicle = V.fromAscii('四足检查车', SA.OPPONENTS[3].rows, [], 4);
  const parts = ['water', 'armor_heavy', 'track', 'mortar', 'quad', 'quad', 'boiler'];
  const items = parts.map(id => ({ id, mt: 5 }));
  for (const id of ['water', 'armor_heavy', 'boiler']) S.addInv(id, 1, 6);
  const before = JSON.stringify([S.d.inv, S.d.vehicle, items]);
  for (let i = 0; i < parts.length; i++) {
    const draw = Camp.salvageOptions(items.slice(i).concat(items.slice(0, i)), true);
    assert.deepStrictEqual(Array.from(draw, x => x.id).sort(), ['mortar', 'quad', 'track']);
  }
  assert.strictEqual(JSON.stringify([S.d.inv, S.d.vehicle, items]), before);
  const result = play(S.arenaEntries('tour')[0], 'win');
  result.survivors = items;
  SA.UI.afterBattle(result);
  const name = id => Config.text('module_material_name', SA.MATS[5].name, SA.MODULES[id].name);
  assert(button(name('quad')) && button(name('mortar')) && !button(name('water')));
  const capacity = mt => SA.tons(SA.mod('quad', mt).load);
  assert(modal.textContent.includes(Config.text('editor_ecdf2eb87dc1', capacity(4) + ' → ' + capacity(5))));
  button(name('quad')).events.click();
  const key = SA.invKey('quad', 5);
  S.load();
  assert.strictEqual(S.d.inv[key], 1);
  SA.CampUI.salvageDialog([{ id: 'quad', mt: 5 }], () => {}, [], true);
  assert(modal.textContent.includes(Config.text('salvage_stock', SA.MATS[5].name)), '仓库已有同材质备用件，不能只提示车上低档件');
  S.addInv('mortar', 1, 5);
  const spare = Camp.salvageOptions([{ id: 'mortar', mt: 4 }, { id: 'mortar', mt: 5 }], true);
  assert.deepStrictEqual(Array.from(spare, x => x.mt), [5]);
  SA.CampUI.salvageDialog(spare, () => {}, [], true);
  assert(modal.textContent.includes(Config.text('salvage_stock', SA.MATS[5].name)));
}

// 同一种炮的两个材质可以同时入选。逐张核对参数、车上最低材质和实际领取目标，不依赖随机顺序。
function checkSalvageCards() {
  const { SA, modal, button } = runtime(true);
  SA.S.reset();
  require('./qualifier-fixture').advance(SA, SA.RULES.league.camp.length);
  const d = SA.S.d, gifts = [], items = [{ id: 'mortar', mt: 5 }, { id: 'mortar', mt: 6 }, { id: 'side_cannon', mt: 6 }];
  d.vehicle = require('./fixed-balance').reference(SA, 34, 1);
  d.vehicle.body[6][8] = SA.newCell('mortar', 3);
  assert(SA.V.stats(d.vehicle).canDeploy);
  let steps = 0;
  const show = () => SA.CampUI.salvageDialog(items, () => steps++, gifts, true);
  const descendants = el => [el, ...(el.children || []).flatMap(descendants)];
  const before = JSON.stringify([d.inv, d.ingots, d.money, d.vehicle]);
  show();
  const cards = descendants(modal).filter(el => el.className?.includes('dlg-item'));
  assert.equal(cards.length, 3);
  for (const item of items) {
    const name = SA.Config.text('module_material_name', SA.MATS[item.mt].name, SA.MODULES[item.id].name);
    const card = cards.find(el => el.textContent.includes(SA.UI.statLine(item.id, item.mt)));
    assert(card && descendants(card).some(el => el.tag === 'button' && el.textContent.includes(name)), '卡片和领取按钮必须对应同一件实物');
    const detail = descendants(card).find(el => el.tag === 'details');
    assert(detail.textContent.includes(SA.MODULES[item.id].desc), '展开缴获属性后应能判断部件用途');
    if (item.id === 'side_cannon') assert(detail.textContent.includes(SA.V.mountHint(item.id)));
    if (item.id === 'mortar') {
      assert(card.textContent.includes(SA.Config.text('salvage_mounted', SA.MATS[3].name)));
      const damage = mt => SA.mod('mortar', mt).dmg;
      assert(card.textContent.includes(SA.Config.text('editor_0effa98e724c', damage(3) + ' → ' + damage(item.mt))));
    }
  }
  const skip = button(SA.Config.text('salvage_skip'));
  assert(skip, '缴获缺少可见的跳过入口');
  skip.events.click();
  assert.equal(steps, 1);
  assert.equal(gifts.length, 0);
  assert.equal(JSON.stringify([d.inv, d.ingots, d.money, d.vehicle]), before);
  show();
  const target = SA.Config.text('module_material_name', SA.MATS[6].name, SA.MODULES.mortar.name);
  const key = SA.invKey('mortar', 6), count = d.inv[key] || 0;
  button(target).events.click();
  assert.equal(steps, 2);
  assert.deepStrictEqual(gifts.map(x => [x.id, x.mt, x.count]), [['mortar', 6, 1]]);
  SA.S.load();
  assert.equal(SA.S.d.inv[key], count + 1);
}

// 从教程完成时的原型车出发。正式战报必须跟随实际胜场，复赛、失败和读档不会再颁章。
function checkLeagueReport() {
  const { SA, context, play, modal, button } = runtime();
  context.matchMedia = query => ({ matches: query === '(pointer: fine)' });
  SA.S.load();
  assert(SA.S.skipTutorial());
  const find = (item, cls) => Number(!!item.className?.split(' ').includes(cls)) +
    (item.children || []).reduce((n, child) => n + find(child, cls), 0);
  const reveal = SA.Config.text('result_reveal'), fixtures = SA.Config.text('ui_challenge_fixtures');
  const parts = ['mortar_s', 'scatter_gun', 'steamjet'], prizes = [35, 40, 50];
  assert.equal(SA.S.d.money, 200);
  for (const [i, id] of parts.entries()) {
    assert(!SA.S.buyable(id), '海选通关前不应提前买到 ' + id);
    const entry = SA.S.arenaEntries('qualifier')[0];
    assert.equal(entry.gift.id, id);
    assert.equal(entry.prize, prizes[i]);
    const wallet = SA.S.d.money;
    SA.UI.afterBattle(play(entry, 'loss'));
    assert.equal(find(modal, 'league-pass'), 0);
    assert.equal(SA.S.d.money, wallet);
    assert.equal(SA.S.d.camp.qualifiers.wins, i);
    // 让海选在没有额外收入的条件下完赛，固定核对三轮基础奖金与实物。
    SA.S.d.camp.qualifiers.goals[i] = { goal: 'ramDamage', goalValue: 25, bonus: 20 };
    const won = play(SA.S.arenaEntries('qualifier')[0], i ? 'win' : (b, api) => {
      // 首场留一处可核对的实伤，另两场不命中，分别检查折叠入口和空记录。
      let target;
      SA.V.each(b.e.v, (cell, r, c, layer) => {
        if (!target && layer === 'body' && cell.hp > 20) target = api.modCenter(b.e, layer, r, c);
      });
      b.shots.push({ x: target[0], y: target[1], vx: 0, vy: 0, g: 0, delay: 0, from: b.p, to: b.e,
        weapon: {}, weaponCell: { id: 'cannon_s' }, dmg: 15, big: false });
      api.step(1 / 60);
      api.kill(b.e, '测试判负');
    });
    SA.UI.afterBattle(won);
    assert.equal(won.moment, i ? null : 'clean');
    assert.equal(find(modal, 'px-stamp'), i ? 0 : 1);
    assert.equal(modal.textContent.includes(SA.Config.text('report_moment_clean')), !i);
    if (!i) {
      assert(won.dealt > 0);
      const damage = reportDetail(modal, 'report-damage', SA.Config.text('loss_dealt'));
      const scrolls = [];
      damage.scrollIntoView = ({ block }) => scrolls.push(block);
      for (const open of [true, false]) {
        damage.open = open;
        damage.events.toggle({ currentTarget: damage });
        assert.deepEqual(scrolls, ['nearest'], '海选实伤只在展开图纸时把翻页键带入视口');
      }
    } else assert.equal(find(modal, 'report-damage'), 0);
    assert.equal(find(modal, 'league-pass'), 0);
    assert.equal(SA.S.d.camp.qualifiers.wins, i + 1);
    assert(SA.Camp.hasMod(id) && SA.Camp.owns(id, 1), '海选获胜后应解锁并入库新零件 ' + id); if (!SA.MODULES[id].cockpit) assert(SA.S.buyable(id), '海选获胜后商店应同步解锁新零件 ' + id);
    assert.equal(SA.S.d.money, wallet + prizes[i]);
    assert(modal.textContent.includes(SA.Config.text('ui_e009c148d189') + ' +£' + prizes[i]));
    assert.equal(find(modal, 'report-medal'), 0);
    assert(!modal.textContent.includes(reveal), '海选赛前已公布的奖品不必再次揭晓');
    const gift = button(SA.MODULES[id].name + ' ×1');
    assert(gift && !gift.disabled, '已揭晓的实物应能切换简介');
    assert(button(fixtures) && button(SA.Config.text('result_back_garage')));
    button(fixtures).events.click();
  }
  assert.equal(SA.S.d.money, 325);
  // 出线后仍能回顾三名对手。胜场只给回顾奖金，败平和撤退不发钱，也不推进或再发物品。
  const old = SA.S.arenaEntries('qualifier'), inventory = JSON.stringify(SA.S.d.inv);
  assert.equal(old.length, 3);
  assert(old.every(row => row.replay && row.prize === 10 && !row.goal));
  for (const outcome of ['loss', 'draw', 'retreat', 'win']) {
    SA.UI.afterBattle(play(SA.S.arenaEntries('qualifier')[1], outcome));
    assert.equal(SA.S.d.money, outcome === 'win' ? 335 : 325);
    assert.equal(modal.textContent.includes(SA.Config.text('state_290a6c1d1bac', '£10')), outcome === 'win');
    assert.equal(find(modal, 'commercial-bill') + find(modal, 'report-gifts') + find(modal, 'league-pass'), 0);
    assert.equal(SA.S.d.camp.qualifiers.wins, 3);
    assert.equal(JSON.stringify(SA.S.d.inv), inventory);
    assert(button(fixtures));
  }
  for (let rank = 4; rank <= 9; rank++) {
    // 本段只核普通晋级章。先结清途中挂出的突围签，突围本身不发轮次章。
    require('./qualifier-fixture').clearGauntlet(SA);
    const next = SA.S.arenaEntries('camp').find(row => row.next);
    SA.UI.afterBattle(play(next, 'win'));
    assert.equal(find(modal, 'report-medal'), 1);
    assert(!modal.textContent.includes(reveal), '已公示的晋级实物必须可直接查看');
    assert(modal.textContent.includes(SA.Config.text('league_round_' + rank) + ' · ' + next.name));
    assert.equal(SA.Camp.crownWins(), rank);
    SA.S.load();
    const replay = SA.S.arenaEntries('camp').find(row => row.key === next.key);
    assert(replay.replay);
    SA.UI.afterBattle(play(replay, 'win'));
    assert.equal(find(modal, 'report-medal'), 0);
    assert.equal(SA.Camp.crownWins(), rank);
  }
}

// 原车小炮上方有一个水罐。先击碎炮架上的小炮，水罐应在同一帧脱落，之后才是驾驶员离车。
// 使用真实出战时的列偏移，防止战损时间轴把车间位置标到车头空白处。
function checkLossReport() {
  const { SA, context, play, modal } = runtime();
  context.matchMedia = query => ({ matches: query === '(pointer: fine)' });
  SA.S.load();
  SA.S.skipTutorial();
  const prior = JSON.stringify(SA.S.d.vehicle), test = SA.Battle.debug;
  const hit = b => {
    assert(b.pShift > 0);
    b.t = 4.25;
    test.damage('p', 7, 8 + b.pShift, 'body', 10000);
    b.t = 7.5;
    test.damage('p', 9, 8 + b.pShift, 'body', 10000);
  };
  const result = play(SA.S.arenaEntries('qualifier')[0], hit);
  assert(!result.win);
  assert.deepStrictEqual(Array.from(result.losses, e => [e.t, e.r, e.c, e.detached, e.sourceId]), [
    [4.25, 7, 8, false, null], [4.25, 6, 8, true, null], [7.5, 9, 8, false, null],
  ]);
  // 仅已知来源的直接破坏显示部件名，脱落不能冒领击毁来源。
  result.losses[0].sourceId = 'cannon_m';
  SA.UI.afterBattle(result);
  const find = (item, cls) => item.className === cls ? item : item.children?.map(child => find(child, cls)).find(Boolean);
  const line = find(modal, 'loss-line'), cars = find(modal, 'loss-cars').children;
  const [prev, range, index, next] = find(modal, 'loss-steps').children;
  assert(prev.disabled && !next.disabled && line.textContent.includes(SA.MODULES.cannon_s.name));
  assert(line.textContent.includes(SA.Config.text('loss_cause', SA.MODULES.cannon_m.name)));
  const chain = SA.Config.text('loss_chain', 1), support = SA.Config.text('loss_support', SA.MODULES.cannon_s.name);
  assert(line.textContent.includes(chain) && range['aria-valuetext'].includes(chain));
  assert.equal(cars.length, 1);
  assert(cars[0].dashes, '连带脱落的水罐需在终场图纸上标出');
  assert.equal(cars[0].frames.length, 4, '关联框与选中框各画描边、色线一次');
  const frame = cars[0].frame;
  next.events.click();
  assert(line.textContent.includes(SA.MODULES.tank_s.name) && line.textContent.includes(SA.Config.text('loss_detached')));
  assert(!line.textContent.includes(SA.MODULES.cannon_m.name));
  assert(line.textContent.includes(support) && range['aria-valuetext'].includes(support));
  assert.equal(cars[0].frame[1], frame[1] - SA.K.CELL);
  range.events.input({ target: { value: '3' } });
  assert(next.disabled && !prev.disabled && index.textContent === '3 / 3');
  assert(line.textContent.includes(SA.MODULES.helmet.name));
  assert(!line.textContent.includes(chain) && !range['aria-valuetext'].includes(support));
  assert.equal(cars[0].frames.length, 10, '无关的驾驶舱只有选中框');
  prev.events.click();
  assert.equal(index.textContent, '2 / 3');
  assert.notStrictEqual(JSON.stringify(SA.S.d.vehicle), prior);
  assert.equal(SA.S.d.vehicle.body[7][8].hp, 1, '海选战损需带回车间修理');
  const clean = play(SA.S.arenaEntries('qualifier')[0], 'retreat');
  assert.equal(clean.losses.length, 0);
  SA.UI.afterBattle(clean);
  assert(!find(modal, 'loss-recap'));
  // 冠军复赛采用简版战报。失败仍可回看损失，复赛不重复颁章。
  require('./qualifier-fixture').advance(SA, 4);
  const replay = SA.S.arenaEntries('camp').find(e => e.replay);
  const lostAgain = play(replay, hit);
  assert(lostAgain.replay && !lostAgain.win);
  SA.UI.afterBattle(lostAgain);
  assert(find(modal, 'loss-recap'));
  assert(!find(modal, 'report-medal'));
}

// 真实命中两件后撤退。从我方战损翻到敌车时应保留各自的框选与层次，合并同件多发。
function checkDamageReport() {
  const { SA, context, play, modal, button } = runtime();
  context.matchMedia = query => ({ matches: query === '(pointer: fine)' });
  SA.S.load();
  assert(SA.S.skipTutorial());
  require('./qualifier-fixture').advance(SA, 6);
  const entry = SA.S.arenaEntries('camp').find(row => row.next);
  const prior = JSON.stringify(SA.S.d.vehicle);
  const res = play(entry, (b, api) => {
    // 按真实战斗坐标注入三颗静止弹，避免散布变化影响战报测试。
    const targets = [];
    SA.V.each(b.e.v, (cell, r, c, layer) => {
      if (cell.hp > 40 && layer === 'body') targets.push({ r, c, layer });
    });
    for (const [i, dmg] of [[0, 8], [1, 16], [1, 11]]) {
      const { r, c, layer } = targets[i], [x, y] = api.modCenter(b.e, layer, r, c);
      b.shots.push({ x, y, vx: 0, vy: 0, g: 0, delay: 0, from: b.p, to: b.e, side: false,
        weapon: {}, weaponCell: { id: 'cannon_s' }, dmg, big: false });
    }
    api.step(1 / 60);
    SA.Battle.debug.damage('p', 7, 8 + b.pShift, 'body', 10000);
    api.retreat();
  });
  assert.equal(res.dealtParts.length, 2);
  assert(Math.abs(res.dealtParts[0].damage + res.dealtParts[1].damage - res.dealt) < 1e-6);
  SA.UI.afterBattle(res);
  const find = (item, cls) => item.className === cls ? item : item.children?.map(child => find(child, cls)).find(Boolean);
  const [own, enemy] = find(modal, 'loss-tabs').children;
  const entries = [];
  function collect(node) {
    if (node.className === 'loss-recap') entries.push(node);
    else node.children?.forEach(collect);
  }
  collect(modal);
  const visible = () => entries.find(e => !e.hidden);
  assert(own['aria-pressed'] === 'true' && entries.length === 2);
  find(visible(), 'loss-steps').children[3].events.click();
  enemy.events.click();
  assert(enemy['aria-pressed'] === 'true' && find(modal, 'loss-cars').children.length === 1);
  const verify = i => {
    const hit = res.dealtParts[i], cell = res.opts.enemyVehicle[hit.layer][hit.r][hit.c];
    const name = SA.uniqueRule(cell)?.name || SA.MODULES[cell.id].name;
    const line = find(visible(), 'loss-line'), slider = find(visible(), 'loss-steps').children[1];
    assert(line.textContent.includes(name) && slider['aria-valuetext'].includes(name));
    assert(line.textContent.includes(SA.Config.text('loss_part_hp', Math.round(hit.hp), hit.max)));
    assert(line.textContent.includes(SA.Config.text('loss_part_damage', Math.round(hit.damage * 10) / 10)));
  };
  verify(0);
  find(visible(), 'loss-steps').children[1].events.input({ target: { value: '2' } });
  verify(1);
  own.events.click();
  assert.equal(find(visible(), 'loss-index').textContent, '2 / 2');
  enemy.events.click();
  verify(1);
  // 第一次切换才绘制枪炮页。实伤榜第二项和我方复盘帧不能被它重置。
  const guns = find(modal, 'loss-tabs').children[2];
  assert(guns && guns.textContent === SA.Config.text('loss_guns'));
  guns.events.click();
  const first = res.enemyGuns[0];
  const gunPage = find(modal, 'result-plan result-repair with-losses').children.at(-1);
  assert(!gunPage.hidden && !visible());
  assert(gunPage.textContent.includes(SA.Config.text('loss_part_hp', Math.round(first.hp), first.max)));
  enemy.events.click();
  assert(gunPage.hidden);
  verify(1);
  assert(button(SA.Config.text('ui_challenge_retry')));
  assert.equal(JSON.stringify(SA.S.d.vehicle), prior);
}

// 商业赛可以带着旧伤试车。胜局先看对手实伤，再对照我车掉件与出战前车况。
// 选择签位与命中均经正式入口，防止通过传入伪战报掩盖胜局没有逐件数据的问题。
function checkCommercialReport() {
  const { SA, context, play, modal, button } = runtime();
  context.matchMedia = q => ({ matches: q === '(pointer: fine)' });
  SA.S.load();
  assert(SA.S.skipTutorial());
  SA.S.d.vehicle.body[7][8].hp = 9;
  const prior = JSON.stringify(SA.S.d.vehicle);
  SA.S.arenaEntries('commercial');
  SA.S.d.commercial[0] = { slot: 6, recent: [], pool: [], offset: 0, fraction: 0, goalRoll: 0 };
  const entry = SA.S.arenaEntries('commercial')[0], money = SA.S.d.money;
  assert.equal(entry.goals[0].goal, 'quick');
  assert.equal(entry.goals[0].bonus, 20);
  const res = play(entry, (b, api) => {
    // 短管的驾驶舱只靠下一格水罐托住。让它先挨一发非致命弹，实际击穿的是支点。
    const hit = (r, dmg) => {
      const [x, y] = api.modCenter(b.e, 'body', r, 7 + b.eShift);
      b.shots.push({ x, y, vx: 0, vy: 0, g: 0, delay: 0, from: b.p, to: b.e, side: false,
        weapon: {}, weaponCell: { id: 'cannon_s' }, dmg, big: false });
      api.step(1 / 60);
    };
    hit(7, 30);
    SA.Battle.debug.damage('p', 7, 8 + b.pShift, 'body', 10000);
    hit(8, 200);
  });
  assert(res.win && res.dealtParts.length && res.losses.length);
  assert(res.reason.includes(SA.Config.text('battle_cockpit_fell')));
  const [cab, tank] = res.dealtParts;
  assert(cab.damage > tank.damage && !cab.destroyed && tank.destroyed);
  assert.equal(tank.fallen.length, 2, '水罐失去支撑后驾驶舱和舱前护板一起掉落');
  assert(cab.detached && cab.support.r === tank.r && cab.support.c === tank.c);
  assert(cab.damage < cab.max, '驾驶舱脱落时剩余的耐久不计入伤害');
  assert(Math.abs(res.dealtParts.reduce((sum, part) => sum + part.damage, 0) - res.dealt) < 1e-6);
  const next = JSON.stringify(SA.S.d.commercial);
  SA.UI.afterBattle(res);
  const find = (n, cls) => n.className === cls ? n : n.children?.map(c => find(c, cls)).find(Boolean);
  assert(!modal.textContent.includes(res.reason) && !modal.textContent.includes('不计战损和利息'));
  const checkBill = (base, bonus) => {
    const bill = find(modal, 'commercial-bill');
    const rows = bill.children.filter(row => row.className === 'earned-goal');
    assert.equal(rows.reduce((n, row) => n + Number(row.textContent.split('£').pop()), 0), bonus);
    assert.deepStrictEqual(bill.children.filter(row => row.className !== 'earned-goal').map(row => row.textContent), [
      SA.Config.text('state_290a6c1d1bac', '£' + base), (bonus ? '★ ✓ +£' : '☆ +£') + bonus,
      SA.Config.text('ui_e009c148d189') + ' +£' + (base + bonus),
    ]);
  };
  assert.equal(res.prize, entry.prize);
  const paidBonus = SA.S.d.money - money - entry.prize;
  assert(paidBonus >= entry.goals[0].bonus);
  checkBill(entry.prize, paidBonus);
  const [own, enemy] = find(modal, 'loss-tabs').children;
  assert.equal(enemy['aria-pressed'], 'true');
  assert(modal.textContent.indexOf(SA.Config.text('ui_e009c148d189')) < modal.textContent.indexOf(SA.Config.text('loss_dealt')));
  const enemyPhoto = find(modal, 'loss-cars').children[0];
  const recap = find(modal, 'result-plan result-repair with-losses').children.at(-1);
  // 时间挑战与命中部件无关，先选伤害最大的驾驶舱，再翻到水罐查连带脱落。
  const steps = find(recap, 'loss-steps');
  assert.equal(steps.children[2].textContent, '1 / 2');
  assert(recap.textContent.includes(SA.Config.text('loss_support', SA.MODULES.tank_s.name)));
  steps.children[3].events.click();
  assert.equal(enemyPhoto.dashes, 2, '未直接击毁的连带驾驶舱应该画虚线');
  assert(recap.textContent.includes(SA.MODULES.tank_s.name));
  assert(recap.textContent.includes(SA.Config.text('loss_chain', 2)));
  own.events.click();
  const photos = find(modal, 'loss-cars').children;
  assert.equal(photos.length, 1, '切回我车也只保留一张终场图纸');
  assert.notEqual(photos[0], enemyPhoto);
  enemy.events.click();
  assert.equal(find(modal, 'loss-cars').children.length, 1, '对手图纸不能带着车间图注');
  assert.notEqual(JSON.stringify(SA.S.d.vehicle), prior);
  assert.equal(SA.S.d.vehicle.body[7][8].hp, 1);
  assert.notEqual(JSON.stringify(SA.S.d.commercial), next);
  assert.notEqual(SA.S.d.commercial[0].slot, res.opts.slot);
  assert(!button(SA.Config.text('ui_challenge_retry')));

  // 对手自行过热，我车和敌车都没有受到直接命中。仍然能查看对手的炮，不能凭空生成伤害。
  SA.S.d.commercial[0] = { slot: 6, recent: [], pool: [], offset: 0, fraction: 0 };
  const stopped = play(SA.S.arenaEntries('commercial')[0], b => { b.e.heat = b.e.heatMax * 1.05; });
  assert(stopped.win && !stopped.taken && !stopped.dealtParts.length && stopped.enemyGuns.length);
  SA.UI.afterBattle(stopped);
  assert(!find(modal, 'report-stop'), '对手过热时不应展示我车的水冷记录');
  assert.equal(find(modal, 'loss-tabs')?.textContent, SA.Config.text('loss_guns'));
  assert(find(modal, 'loss-recap'));

  // 同一签在纯枪车上抽到击毁武器。实际击毁重机枪后，战败照发额外奖励，主动撤退不发。
  const offer = (want = 'gun') => {
    for (let k = 0; k < 60; k++) {
      SA.S.d.commercial[0] = { slot: 5, recent: [], pool: [], offset: 0, fraction: 0, goalRoll: (k + 0.13) / 60 };
      const e = SA.S.arenaEntries('commercial')[0];
      if (e.goals.some(g => g.goal === want && g.rewardKind !== 'part')) return e;
    }
    throw new Error('未抽到目标 ' + want);
  };
  for (const retreat of [false, true]) {
    const gun = offer('gun'), before = SA.S.d.money;
    const gunGoal = gun.goals.find(g => g.goal === 'gun');
    assert.equal(gunGoal.goal, 'gun');
    const lost = play(gun, (b, api) => {
      const [x, y] = api.modCenter(b.e, 'body', 8, 8 + b.eShift);
      b.shots.push({ x, y, vx: 0, vy: 0, g: 0, delay: 0, from: b.p, to: b.e,
        weapon: {}, weaponCell: { id: 'cannon_s' }, dmg: 200, big: false });
      api.step(1 / 60);
      if (retreat) assert(api.retreat());
      else api.kill(b.p, '测试战败');
    });
    assert(!lost.win && !lost.draw && lost.retreated === retreat);
    assert(lost.dealtParts.some(part => part.id === 'mg_heavy' && part.destroyed));
    SA.UI.afterBattle(lost);
    const got = SA.S.d.money - before;
    if (retreat) { assert(!find(modal, 'commercial-bill')); assert.equal(got, 0); }
    else { assert(got >= gunGoal.bonus); checkBill(0, got); }
  }
  // 从实际库存装上铲斗，同一抽签值才会给累计撞击目标。先用一次真实接触累积伤害，再核对奖励门槛。
  assert(SA.V.canPut(SA.S.d.vehicle, 'bucket', 10, 9).ok);
  SA.V.mount(SA.S.d.vehicle, SA.S.takeStock('bucket', 1), 10, 9);
  for (const gap of [1, 0]) {
    const entry = offer('ramDamage'), ram = entry.goals.find(g => g.goal === 'ramDamage'), before = SA.S.d.money;
    assert.equal(ram.goal, 'ramDamage');
    SA.UI.afterBattle(play(entry, (b, api) => {
      const move = api.modBox(b.p, 10, 9 + b.pShift, 'bucket').x1 - api.modBox(b.e, 10, 8 + b.eShift, 'track').x0;
      b.e.x += move; b.e.pivX += move;
      b.p.vx = 150;
      api.step(1 / 60);
      assert(b.ram.damage > 0 && b.ram.damage < ram.goalValue && b.p.events.ram === 1);
      // 补足累计值，让两局分别差一点和恰好达标，避开速度换算产生的小数误差。
      b.ram.damage = ram.goalValue - gap;
      api.kill(b.p, '测试战败');
    }));
    if (gap) assert(!find(modal, 'commercial-bill'));
    else checkBill(0, ram.bonus);
    assert.equal(SA.S.d.money, before + (gap ? 0 : ram.bonus));
  }
}

// 小炮断架带走最后一只水罐。先看到脱落水罐，回翻一格仍能查到断点。
function checkHeatReport() {
  const { SA, context, play, modal } = runtime();
  context.matchMedia = query => ({ matches: query === '(pointer: fine)' });
  SA.S.load();
  SA.S.skipTutorial();
  const result = play(SA.S.arenaEntries('qualifier')[0], (b, api) => {
    b.t = 3;
    SA.Battle.debug.damage('p', 7, 8 + b.pShift, 'body', 10000);
    b.t = 4;
    b.p.heat = 50;
    assert(api.vent());
    b.t = 6;
    b.p.heat = b.p.heatMax * 1.05;
  });
  SA.UI.afterBattle(result);
  const t = SA.Config.text.bind(SA.Config);
  const find = (item, cls) => item.className === cls ? item : item.children?.map(child => find(child, cls)).find(Boolean);
  const trace = find(reportDetail(modal, 'report-stop', t('battle_view_lamp_heat')), 'report-heat');
  assert.equal(trace.textContent, t('heat_dry', '3.0') + t('heat_vent_used', '4.0', SA.Phys.fmtHeat(50)) + t('heat_full', '6.0'));
  assert.equal(find(modal, 'loss-index').textContent, '2 / 2');
  const line = find(modal, 'loss-line');
  assert(line.textContent.includes(SA.MODULES.tank_s.name) && line.textContent.includes(t('loss_support', SA.MODULES.cannon_s.name)));
  find(modal, 'loss-steps').children[0].events.click();
  assert(line.textContent.includes(SA.MODULES.cannon_s.name) && line.textContent.includes(t('loss_chain', 1)));

  // 没有掉件时也可从过热原因查看剩水，不依赖战损图纸或标签。
  const wet = play(SA.S.arenaEntries('qualifier')[0], b => { b.p.heat = b.p.heatMax * 1.05; });
  assert(wet.heatStop.water > 0 && !wet.losses.length);
  SA.UI.afterBattle(wet);
  const data = find(reportDetail(modal, 'report-stop', t('battle_view_lamp_heat')), 'report-heat');
  assert(data.textContent.includes(t('heat_vent_unused')) && data.textContent.includes(t('heat_full', wet.heatStop.at.toFixed(1))));
}

function run() {
  checkLossReport();
  checkHeatReport();
  checkDamageReport();
  checkCommercialReport();
  checkLeagueReport();
  checkClockReport();
  checkChampionReport();
  checkSalvageChoice();
  checkSalvageReceipt();
  checkTourSalvage();
  checkSalvageCards();
  checkRetryReport();
  checkTourReport();
  const { SA, play, modal, toast, button } = runtime();
  SA.S.reset(); // 无序战标记的原存档沿用作者奖金开关。
  // 结算提示采用当前语言配置，改短文案后仍需同时验证提示非空、车辆修满和实际扣款。
  const repaired = SA.Config.text('ui_repair_free_done');
  assert(repaired && repaired !== 'ui_repair_free_done', '缺少免修提示');
  for (let index = 0; index < 3; index++) {
    const stage = SA.Camp.stage(0, index);
    assert.strictEqual(stage.rewardMoney, index === 2, `第 ${index + 1} 关奖金开关错误`);
    assert.strictEqual(stage.victoryRepairFree, true, `序章 ${index + 1} 关收费修理`);
    assert.strictEqual(stage.repairFree, true, `序章 ${index + 1} 关未开启全结果免修`);
  }
  // 从正式关卡入口覆盖胜、负、平、撤退；旧伤也修满，蓝图库中的另一辆车保持原样。
  for (let index = 0; index < 3; index++) for (const outcome of ['win', 'loss', 'draw', 'retreat']) {
    SA.S.reset();
    SA.S.d.camp.st = index;
    let oldDamage = false;
    SA.V.each(SA.S.d.vehicle, cell => { if (!oldDamage) { cell.hp -= 5; oldDamage = true; } });
    assert(oldDamage, '参赛车没有可制造旧伤的部件');
    SA.S.Blueprints.save('另一辆车');
    const parked = JSON.stringify(SA.S.Blueprints.mine()), moneyBefore = SA.S.d.money;
    const active = SA.S.arenaEntries('camp').find(row => row.key === `0,${index}`);
    assert(active, `缺少序章 ${index + 1} 关出战入口`);
    const battleResult = play(active, outcome);
    assert.strictEqual(battleResult.opts.repairFree, true, `${index}:${outcome} 未传全结果免修配置`);
    SA.UI.afterBattle(battleResult);
    SA.V.each(SA.S.d.vehicle, cell => assert.strictEqual(cell.hp, SA.V.maxHp(cell), `${index}:${outcome} 留下修理账单`));
    // 第三关开始发放奖金和平局出场费，免费维修不影响原有收入。
    const gain = index !== 2 ? 0 : outcome === 'win' ? 80 : outcome === 'draw' ? 10 : 0;
    assert.strictEqual(SA.S.d.money, moneyBefore + gain, `${index}:${outcome} 战后收入错误`);
    assert.strictEqual(JSON.stringify(SA.S.Blueprints.mine()), parked, `${index}:${outcome} 误修另一辆车`);
    assert(modal.textContent.includes(repaired), `${index}:${outcome} 未显示已免修`);
    assert(!button('全部修理 £') && !button('免费全部修理'), `${index}:${outcome} 仍显示战后修理按钮`);
  }
  SA.S.reset();
  SA.S.d.camp.st = 1;
  SA.V.each(SA.S.d.vehicle, cell => { cell.hp = Math.max(1, cell.hp - 7); });
  const replayMoney = SA.S.d.money;
  const replayEntry = SA.S.arenaEntries('camp').find(row => row.key === '0,0' && row.replay);
  assert(replayEntry, '缺少首关重打入口');
  const freeReplay = play(replayEntry, 'win');
  SA.UI.afterBattle(freeReplay);
  SA.V.each(SA.S.d.vehicle, cell => assert.strictEqual(cell.hp, SA.V.maxHp(cell), '免费关重打未修复旧伤'));
  assert.strictEqual(SA.S.d.money, replayMoney, '免费关重打扣款');
  assert(modal.textContent.includes(repaired) && !button('全部修理 £'), '免费关重打界面未显示免修');
  // 正式记录必须包含结算字段；显式修改时以该记录为准。
  const record = SA.StageCars.get(0, 0);
  assert(record, '缺少序章第一关的手工记录');
  // 正式关卡记录必须完整保存结算字段；测试显式编辑后恢复原配置。
  assert.strictEqual(typeof record.rewardMoney, 'boolean');
  assert.strictEqual(typeof record.victoryRepairFree, 'boolean');
  const savedRewardMoney = record.rewardMoney, savedRepairFree = record.victoryRepairFree;
  record.repairFree = false; // 以下继续覆盖普通关现有胜利免修与付款按钮，不改正式配置文件。
  record.rewardMoney = true; record.victoryRepairFree = false;
  assert.strictEqual(SA.Camp.stage(0, 0).rewardMoney, true, '手工记录未开启金币');
  assert.strictEqual(SA.Camp.stage(0, 0).victoryRepairFree, false, '手工记录未关闭免费修理');
  record.rewardMoney = savedRewardMoney; record.victoryRepairFree = savedRepairFree;
  assert.strictEqual(SA.Camp.stage(0, 0).rewardMoney, savedRewardMoney, '正式金币设置未恢复');
  assert.strictEqual(SA.Camp.stage(0, 0).victoryRepairFree, savedRepairFree, '正式修理设置未恢复');
  for (const key of SA.StageCars.targetKeys()) {
    const [ci, si] = key.split(':').map(Number), settled = SA.Camp.stage(ci, si);
    assert.strictEqual(typeof settled.rewardMoney, 'boolean', `${key} 缺少金币规则`);
    assert.strictEqual(typeof settled.victoryRepairFree, 'boolean', `${key} 缺少修理规则`);
  }
  assert.strictEqual(SA.Camp.stage(1, 0).rewardMoney, true, '普通关应发金币');
  assert.strictEqual(SA.Camp.stage(1, 0).victoryRepairFree, false, '普通关应收费修理');

  SA.S.reset();
  let entry = SA.S.arenaEntries('camp').find(row => row.next);
  assert.strictEqual(entry.prize, 0, '出战海报仍显示序章奖金');
  let money = SA.S.d.money;
  let result = play(entry, 'draw');
  const draw = SA.S.settleBattle(result);
  assert.strictEqual(SA.S.d.money, money, '关闭金币时平局仍获得出场费');
  assert(!draw.lines.some(line => line.includes('出场费')), '平局文案仍显示出场费');

  SA.S.reset();
  entry = SA.S.arenaEntries('camp').find(row => row.next);
  money = SA.S.d.money;
  result = play(entry, 'win');
  SA.UI.afterBattle(result);
  assert(!modal.textContent.includes(SA.Config.text('arena_challenge_complete')), '序章误报夺冠');
  assert.strictEqual(SA.S.d.money, money, '序章胜利仍获得奖金');
  assert(button('免费全部修理'), '免费修理按钮未显示');
  assert(modal.textContent.includes('免费修理') && modal.textContent.includes('修理 免费'), '免费修理明细或净收支未显示');
  button('免费全部修理').events.click();
  assert.strictEqual(SA.S.d.money, money, '免费修理扣除了金币');
  assert(toast.textContent.includes('免费修好'), '修理提示没有显示免费');
  SA.V.each(SA.S.d.vehicle, cell => assert.strictEqual(cell.hp, SA.V.maxHp(cell), '免费修理未修复损伤'));

  // 显式开启金币、关闭免费修理，复用原序章奖金和原付款流程。
  SA.S.reset();
  entry = SA.S.arenaEntries('camp').find(row => row.next);
  assert.strictEqual(entry.prize, 0);
  // 出战列表创建后再改工作台记录，开战必须读取最新设置并固定到战斗结果。
  record.rewardMoney = true; record.victoryRepairFree = false;
  const originalPrize = SA.Camp.stage(0, 0).prize;
  money = SA.S.d.money;
  result = play(entry, 'win');
  assert.strictEqual(result.opts.rewardMoney, true);
  assert.strictEqual(result.opts.victoryRepairFree, false);
  assert.strictEqual(result.prize, originalPrize);
  SA.UI.afterBattle(result);
  assert.strictEqual(SA.S.d.money, money + originalPrize, '开启金币后未发原奖金');
  let paidCost = 0;
  SA.V.each(SA.S.d.vehicle, cell => { if (cell.hp < SA.V.maxHp(cell)) paidCost += SA.S.repairCost(cell); });
  assert(paidCost > 0 && button('全部修理 £'), '收费修理入口未显示');
  button('全部修理 £').events.click();
  assert.strictEqual(SA.S.d.money, money + originalPrize - paidCost, '收费修理扣款不符');
  SA.V.each(SA.S.d.vehicle, cell => assert.strictEqual(cell.hp, SA.V.maxHp(cell), '收费修理未修复损伤'));
  // 出战板按“扣款、修好、原页重绘”的顺序处理，不经过战报的跳转保存。
  // 修好后立即刷新，报废件也要满血，不能只记住扣款却保留原损伤。
  const damaged = [];
  SA.V.each(SA.S.d.vehicle, cell => { cell.hp = 0; damaged.push(cell); });
  const balance = SA.S.d.money, cost = damaged.reduce((sum, cell) => sum + SA.S.repairCost(cell), 0);
  assert(cost > 0 && cost <= balance);
  SA.S.payAmount(cost);
  SA.S.repairCells(damaged);
  SA.S.load();
  assert.strictEqual(SA.S.d.money, balance - cost, '读档后维修款有误');
  SA.V.each(SA.S.d.vehicle, cell => assert.strictEqual(SA.S.repairCost(cell), 0, '读档后同一损伤需要再次付费'));

  // 败北不享受免费修理；重打不结算奖金或战损。
  SA.S.reset();
  record.rewardMoney = savedRewardMoney; record.victoryRepairFree = savedRepairFree;
  result = play(SA.S.arenaEntries('camp').find(row => row.next), 'loss');
  SA.UI.afterBattle(result);
  assert(!button('免费全部修理'), '败北误用免费修理');
  SA.S.reset(); SA.Camp.win();
  money = SA.S.d.money;
  result = play(SA.S.arenaEntries('camp').find(row => row.replay), 'win');
  SA.UI.afterBattle(result);
  assert.strictEqual(SA.S.d.money, money, '重打发放了奖金');
  assert(!button('全部修理'), '重打留下战损');
  record.repairFree = true;
  // 冠军通关后再挑战未打过的精英，战报仍须跳回原组，不能再提示夺冠。
  SA.S.reset();
  require('./qualifier-fixture').advance(SA, SA.RULES.league.camp.length);
  let tab, selected;
  SA.nav = (_, mode) => { tab = mode; };
  SA.Arena = { select: key => { selected = key; } };
  // 商业赛与其他挑战独立，失利和重试留在原分组。
  for (const kind of ['commercial', 'elite', 'side', 'extra']) {
    const current = () => SA.S.arenaEntries(kind).find(e => kind === 'commercial' || e.next);
    const next = current();
    SA.UI.afterBattle(play(current(), 'loss'));
    button(SA.Config.text('ui_challenge_fixtures')).events.click();
    assert.strictEqual(tab, kind, '返回赛程时切换了分组');
    assert.strictEqual(selected, next.key, '返回赛程时丢失本场对手');
    selected = null;
    SA.UI.afterBattle(play(current(), 'loss'));
    button(SA.Config.text('arena_back_garage')).events.click();
    assert.strictEqual(selected, next.key, '进车间后丢失刚才选择的对手');
    selected = null;
    const prior = current();
    SA.UI.afterBattle(play(prior, 'loss'));
    if (kind === 'commercial') {
      const offered = current();
      assert.equal(offered.name, prior.name, '商赛败后保留对手');
      assert.equal(typeof offered.change, 'function', '连败两场开放免费换签');
      button(SA.Config.text('ui_challenge_retry')).events.click();
      const retry = SA.Battle.debug.B;
      assert.strictEqual(retry.opts.enemyName, prior.name, '重试误开了轮换池的下一辆车');
      assert(!retry.done && !retry.ending, '商业赛重试没有直接开战');
      assert.strictEqual(current().name, offered.name, '重试改变了原签');
      // 已由按钮真正开战。沿用本局完成撤退，不能再派发下一张同车重试票。
      SA.UI.afterBattle(play({ start() {} }, 'retreat'));
      assert(!button(SA.Config.text('ui_challenge_retry')));
      button(SA.Config.text('ui_challenge_fixtures')).events.click();
      assert.strictEqual(selected, prior.key);
      assert.strictEqual(current().name, offered.name);
    } else {
      button(SA.Config.text('ui_challenge_retry')).events.click();
      assert.strictEqual(selected, null, '重试不应返回赛程板选车');
      assert.strictEqual(tab, kind, '失败后没有回到本场分组');
      const retry = SA.Battle.debug.B;
      assert.strictEqual(retry.opts.sideId || retry.opts.stageKey, next.key, '重试选错对手');
      assert(!retry.done && !retry.ending, '重试未直接开启新战斗');
    }
    SA.UI.afterBattle(play(current(), 'win'));
    assert(!modal.textContent.includes(SA.Config.text('arena_challenge_complete')), '可选赛误报夺冠');
    assert.strictEqual(SA.Camp.crownWins(), 9);
    if (kind === 'commercial') {
      assert.strictEqual(tab, 'commercial', '商赛胜利不应跳入精英赛');
      assert(!modal.textContent.includes('下一场'));
      const repeat = SA.S.arenaEntries(kind).find(row => row.key === next.key);
      SA.UI.afterBattle(play(repeat, 'win'));
      assert(modal.textContent.includes('£' + repeat.prize), '商业赛战报遗漏实发奖金');
    }
  }
  return { prologue: 3, fullRepairOutcomes: 12, freeReplay: true, draw: true, freeRepair: true, paidRepair: true, loss: true, replay: true };
}

if (require.main === module) console.log(JSON.stringify(run(), null, 2));
module.exports = { run };
