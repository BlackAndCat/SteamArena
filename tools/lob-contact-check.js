// 规则预判和实弹仍须命中同一遮挡物。几何射界在同一点继续，且不能读取任何实体接触接口。
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { SA, start, api, rig, debug } = require('./terrain-check').lab();
const source = fs.readFileSync(require.resolve('../js/battle-view.js'), 'utf8');
const begin = source.indexOf('  const FAN_STEP =');
const end = source.indexOf('  function fanPoint(', begin);
assert(begin > 0 && end > begin);
const trace = new vm.Script('(() => {' + source.slice(begin, end) +
  'return fanTrace({s, w, deg, lob:true, center}, jitter).pts; })()');
const ctx = vm.createContext({ T: SA.K.BATTLE, H: 720, api: { shotGeometry: api.shotGeometry, rangeContact: api.rangeContact } });

// 左右同车，各用独立的场地实例，避免上一发造成的破坏改写下一发的预期。
for (const [field, x, expected] of [['tunnel', 640, 'roof'], ['bridge', 570, 'deck'],
  ['highland', 600, 'rock'], ['channel', 640, 'ground'], ['karst', 640, 'vault']]) {
  for (const side of ['p', 'e']) for (const jitter of [0, -.18, .18]) {
    const b = start(field, rig(false), rig(false));
    const s = b[side], o = s === b.p ? b.e : b.p, w = s.weapons.find(gun => gun.m.indirect);
    const deg = api.aimAngle(s, w, side === 'p' ? x : 1280 - x, 616).a;
    const preview = api.predict(s, o, w, deg, jitter);
    Object.assign(ctx, { B: { ...b, e: o }, s, w, deg, jitter });
    const fan = [false, true].map(center => { ctx.center = center; return trace.runInContext(ctx); });
    // 沿用实射补齐的伤害和归属。单独检查 launch，防止实弹再度掩盖预瞄丢失武器的错误。
    const launch = api.launch(s, w, deg, jitter);
    const shot = { ...launch, weapon: w.m, weaponCell: w.cell, from: s, to: o, dmg: w.m.dmg, big: true };
    b.shots.push(shot);
    let impact;
    b.onEvent = (type, data) => { if (type === 'impact' && data.w === w.cell.id) impact = data; };
    for (let i = 0; i < 300 && !shot.done; i++) debug.step(1 / 60);
    const label = [field, side, jitter, preview.end, fan[0].at(-1), [shot.x, shot.y]].join(' / ');
    if (!jitter && side === 'p') assert.equal(impact?.terrain, expected, label);
    assert(shot.done && Math.hypot(preview.end[0] - shot.x, preview.end[1] - shot.y) < 1e-5, label);
    for (const pts of fan) {
      assert(pts.length > 2 && pts.at(-1)[1] > shot.y, label);
      assert(pts.every((p, i) => !i || p[2] > pts[i - 1][2]), label);
    }
    assert.equal(preview.contact.key, shot.contact.key, label);
    assert(launch.weapon === w.m && launch.from === s && launch.weaponCell === w.cell, label);
  }
}
console.log('五场双向高抛共 30 发，实体首碰一致，中心与扇面连续越过遮挡');
