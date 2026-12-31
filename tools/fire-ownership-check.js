// 以正式键盘分发和 1/60 秒步进核对操炮归属。只记录真实击发，转炮、双口焰和弹壳都不计发数。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { SA, context } = require('./game-runtime').loadGame();
const { V, Battle } = SA;
const view = fs.readFileSync(path.join(__dirname, '../js/battle-view.js'), 'utf8');
function section(from, to) {
  const start = view.indexOf(from), end = view.indexOf(to, start);
  assert(start >= 0 && end > start, from);
  return view.slice(start, end);
}
vm.runInContext(section('  function clearWeaponLesson()', '  // ---------- 流程 ----------') +
  section('  function toggleFireMode(', '  // Esc 暂停'), context);
SA.go = () => {};
Object.assign(context, { W: 1280, H: 720, BA: null, touchUI: false, acceptBattleResult: () => false });

// 两车沿用相同底盘、驾驶舱高度与种子。显式关闭自动防卫，让战报事件保留炮位、组号和控制来源。
function chassis(pair) {
  const v = V.create();
  function put(id, r, c) {
    const placed = V.place(v, id, r, c, 6);
    assert(placed.ok, id + ' ' + r + ',' + c);
  }
  for (let c = 0; c <= 14; c += 2) put('track', 10, c);
  put('boiler', 8, 0);
  put('boiler', 8, 6);
  put('armor', 8, 8);
  if (pair) { put('cockpit_pair', 8, 2); put('armor', 8, 3); }
  else { put('boiler', 8, 2); put('helmet', 7, 2); }
  return { v, put };
}

function mount({ pair = false, loader = false, mixed = false, mortar = 'mortar_s' } = {}) {
  const player = chassis(pair), enemy = chassis(true);
  player.put('cannon_heavy', 8, 11);
  if (mortar) player.put(mortar, mortar === 'mortar_s' ? 7 : 6, 3);
  player.put('mg2', 6, 6);
  if (loader) player.put('autoloader', 6, 6);
  enemy.put('mg_s', 7, 8);
  V.each(player.v, cell => {
    if (!SA.isGun(cell.id)) return;
    cell.autoDefend = false;
    if (mixed) cell.group = cell.id === mortar ? 2 : 1;
  });
  V.setWeaponOrder(player.v, mixed ? ['group2', 'group1'] : ['cannon_heavy', mortar, 'mg2'].filter(Boolean));
  return { sandboxVehicle: player.v, enemyVehicle: enemy.v };
}

function scene(settings = {}) {
  SA.S.reset();
  const setup = mount(settings);
  const b = Battle.debug.startSeeded({ mode: 'friendly', ...setup,
    terrain: 'flat', boss: true, openingAim: 30, frontGap: 340 }, 61037);
  b.headless = true;
  SA.current = 'battle';
  const shots = [];
  b.onEvent = (type, d, t) => {
    if (type === 'fire' && d.p) shots.push([Math.round(t * 60), d.id, d.group, d.mode]);
  };
  Object.assign(context, { B: b, hud: { weaponSlots: b.p.groups.slice(), fireControls: { children: [] } } });
  const step = (count = 1) => { for (let i = 0; i < count; i++) Battle.debug.step(1 / 60); };
  function key(code) {
    for (const type of ['keydown', 'keyup']) context.onKey({ code, type, target: {}, preventDefault() {}, stopPropagation() {} });
  }
  function tap() {
    b.aim = [b.p.pivX + 500, 340];
    key('Space');
    step();
  }
  return { b, shots, step, key, tap };
}

// 单人、三门独立炮。数字、小键盘和 R 只切选中组，点射不借给旧组。
{
  const { b, key, step, tap, shots } = scene();
  step(100);
  assert.deepEqual(shots, []);
  for (const [code, id] of [['Digit1','cannon_heavy'], ['Digit2','mortar_s'], ['KeyR','mg2']]) {
    key(code);
    assert.equal(b.p.sel, id);
    tap();
  }
  assert.deepEqual(shots, [[101,'cannon_heavy','cannon_heavy','manual'],
    [102,'mortar_s','mortar_s','manual'], [103,'mg2','mg2','manual']]);
  key('Numpad1'); key('Digit3');
  assert.equal(b.p.sel, 'mg2');
  step(3);
  assert.equal(shots.length, 3);
}

// 在副驾驶本来就要出膛的那一步点重炮。对照组不按扳机，副驾出膛步必须完全相同。
for (const [mortar, id, tick] of [['mortar_s','mortar_s',26], ['mortar','mortar',44], [null,'mg2',102]]) {
  for (const pressed of [false, true]) {
    const { b, step, tap, shots } = scene({ pair: true, mortar });
    step(tick - 1);
    assert.deepEqual(Array.from(b.p.crewGroups), [id]);
    assert.deepEqual(shots, []);
    if (pressed) tap(); else step();
    const expected = [[tick, id, id, 'copilot']];
    if (pressed) expected.push([tick,'cannon_heavy','cannon_heavy','manual']);
    assert.deepEqual(shots, expected);
  }
}

// 副驾驶随选组重新分配。刚才托管的炮改成手控后，不能把原先的自动扳机带过来。
{
  const { b, key, step, shots } = scene({ pair: true });
  step(24);
  key('Digit2');
  step(2);
  assert.deepEqual(Array.from(b.p.crewGroups), ['cannon_heavy']);
  assert.deepEqual(shots, []);
}

// 装弹机赋予整组自动接管资格。主驾驶主动接手后即使仍在 coGroups 也只能收到手动扳机。
{
  const { b, key, step, tap, shots } = scene({ loader: true });
  step(100);
  assert.deepEqual(Array.from(b.p.crewGroups), []);
  assert.deepEqual(Array.from(b.p.coGroups), ['mg2']);
  tap(); key('Digit2'); tap();
  assert.deepEqual(shots, [[101,'cannon_heavy','cannon_heavy','manual'],
    [102,'mg2','mg2','copilot'], [102,'mortar_s','mortar_s','manual']]);
}
{
  const { b, key, step, tap, shots } = scene({ loader: true });
  key('Digit3'); step(102);
  assert(b.p.coGroups.includes(b.p.sel));
  assert.deepEqual(shots, []);
  tap();
  assert.deepEqual(shots, [[103,'mg2','mg2','manual']]);
}

// 自编组的两门炮接受同一次点射。换成自动接管时，即使重炮本身没有装弹机也会轮到它。
{
  const { key, step, tap, shots } = scene({ mixed: true });
  step(100); key('Digit2'); tap();
  assert.deepEqual(shots, [[101,'mg2','group1','manual'], [101,'cannon_heavy','group1','manual']]);
}
{
  const { b, step, shots } = scene({ mixed: true, loader: true });
  step(103);
  assert.equal(b.p.sel, 'group2');
  assert(!b.p.weapons.find(w => w.cell.id === 'cannon_heavy').autoloaded);
  assert.deepEqual(shots, [[63,'cannon_heavy','group1','copilot'], [103,'mg2','group1','copilot']]);
}

// 事件的 manual 表示主控炮位。F/G 是否在替人操作要同时看当步的 autoAim，不能按事件名推断按键。
{
  const { b, key, step, shots } = scene();
  key('Digit2'); key('KeyF'); step(150);
  assert(b.autoAim && b.fireMode === 'auto' && b.p.sel === 'mortar_s');
  assert.deepEqual(shots, [[134,'mortar_s','mortar_s','manual']]);
}
{
  const { b, key, step, shots } = scene();
  key('KeyG'); step(150);
  assert(b.autoAim && b.fireMode === 'all' && b.p.sel === 'mortar_s');
  step();
  assert.equal(b.p.sel, 'mg2');
  assert.deepEqual(shots, [[150,'mortar_s','mortar_s','manual'], [151,'mg2','mg2','manual']]);
}
{
  const { b, key, step, tap, shots } = scene();
  key('KeyG'); step(10); tap();
  assert(!b.autoAim && b.fireMode === 'all');
  assert.deepEqual(shots, [[11,'cannon_heavy','cannon_heavy','manual']]);
  step();
  assert(b.autoAim);
}
{
  const { b, key, step, tap, shots } = scene({ pair: true, loader: true });
  key('KeyX'); step(109); tap();
  assert.equal(b.fireMode, 'hold');
  assert.deepEqual(shots, []);
  key('KeyX'); step();
  assert.deepEqual(shots, [[111,'mg2','mg2','copilot']]);
}
console.log('单/双人舱、装弹机、独立及混合编组、数字键/R、F/G/X 与同一步双炮对照通过');
