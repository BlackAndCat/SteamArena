// 把实际扇面、规则预瞄和固定步实弹放在同一场地、炮口、仰角和偏差下，逐发比对首个接触。
// 扇面只替换最末端的画布，保留生产代码创建的目标列表、偏弹步长、发射参数和求交函数。
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { SA, start, api, rig, debug } = require('./terrain-check').lab();
const source = fs.readFileSync(require.resolve('../js/battle-view.js'), 'utf8');
const begin = source.indexOf('  const FAN_TAIL =');
const end = source.indexOf('    let budget = FAN_BUDGET;', begin);
assert(begin > 0 && end > begin);
const trace = new vm.Script('(() => {' + source.slice(begin, end) + 'return fanTrace(ctx, S); } return drawFan(s, w, deg, jitter); })()');
const ctx = vm.createContext({ C: SA.K.CELL, T: SA.K.BATTLE, W: 1280, H: 720, api, launch: api.launch });

// 左右同车，各用独立的场地实例，避免上一发造成的破坏改写下一发的预期。
for (const [field, x, expected] of [['tunnel', 640, 'roof'], ['bridge', 570, 'deck'],
  ['highland', 600, 'rock'], ['channel', 640, 'ground'], ['karst', 640, 'vault']]) {
  for (const side of ['p', 'e']) for (const jitter of [0, -.18, .18]) {
    const b = start(field, rig(false), rig(false));
    const s = b[side], o = s === b.p ? b.e : b.p, w = s.weapons.find(gun => gun.m.indirect);
    const deg = api.aimAngle(s, w, side === 'p' ? x : 1280 - x, 616).a;
    const preview = api.predict(s, o, w, deg, jitter);
    Object.assign(ctx, { B: { ...b, e: o }, s, w, deg, jitter });
    const fan = trace.runInContext(ctx);
    // 沿用实射补齐的伤害和归属。单独检查 launch，防止实弹再度掩盖预瞄丢失武器的错误。
    const launch = api.launch(s, w, deg, jitter);
    const shot = { ...launch, weapon: w.m, weaponCell: w.cell, from: s, to: o, dmg: w.m.dmg, big: true };
    b.shots.push(shot);
    let impact;
    b.onEvent = (type, data) => { if (type === 'impact' && data.w === w.cell.id) impact = data; };
    for (let i = 0; i < 300 && !shot.done; i++) debug.step(1 / 60);
    const label = [field, side, jitter, preview.end, fan.end, [shot.x, shot.y]].join(' / ');
    if (!jitter && side === 'p') assert.equal(impact?.terrain, expected, label);
    assert(shot.done && Math.hypot(preview.end[0] - shot.x, preview.end[1] - shot.y) < 1e-5, label);
    assert(Math.hypot(fan.end[0] - shot.x, fan.end[1] - shot.y) < 1e-5, label);
    assert.equal(fan.key, shot.contact.key, label);
    assert.equal(preview.contact.key, shot.contact.key, label);
    assert(launch.weapon === w.m && launch.from === s && launch.weaponCell === w.cell, label);
  }
}
console.log('五场双向高抛共 30 发，中心、偏弹、实际扇面与实弹首触点一致');
