// 矿井缓坡、旧倾覆种子、货台双向进出与破坏对齐。只运行正式规则，不读取或改写玩家存档。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');
const { carriage } = require('./terrain-ai-check');
const env = lab(), { SA, start, debug, rig, g } = env, dt = 1 / 60;
const tick = n => { for (let i = 0; i < n; i++) debug.step(dt); };
const round = x => Math.round(x * 1000) / 1000;
const rows = [];

// 新缓坡仍使用原来的机关端点。量实际折线坡度和平台宽度，避免画面疏朗而实车仍压着旧坡。
{
  const b = start('pithead', rig(false), rig(true)), t = b.ter;
  const slope = Math.max(...t.points.map(p => Math.abs(p.slope)));
  assert(slope <= 0.241 && t.len === 54 * g && t.points.length === 17);
  for (const [l, r] of [[0, 8], [12, 13], [13, 18], [25, 29], [36, 41], [45.04, 54]]) {
    const left = t.x0 + l * g, right = t.x0 + r * g;
    assert.equal(t.at(left), t.at(right));
    assert.equal(t.at((left + right) / 2), t.at(left));
  }
  assert.equal(JSON.stringify(t.works.motion.cells.map(c => [(c.x0 - t.x0) / g, (c.x1 - t.x0) / g])), '[[13,18],[36,41]]');
  rows.push(['坡度和平台', round(slope), t.points.length]);
}

// 原来左岸第11.90格的轻履带翻覆点，改为双侧静置和连续倒车复测。保留原失败种子。
for (const side of ['p', 'e']) for (const broken of [false, true]) {
  const b = start('pithead', rig(false), rig(false), 3577864526), t = b.ter, s = b[side];
  const sign = side === 'p' ? 1 : -1, local = u => t.x0 + (sign > 0 ? u : 54 - u) * g;
  debug.place(side === 'p' ? 'e' : 'p', local(49));
  if (broken) {
    const p = t.damage.posts.find(p => p.kind === 'rotten' && sign * (p.x - 640) < 0);
    SA.TerrainDamage.impact(t, 'cannon_giant', p.x); tick(15);
    assert.equal(p.hp, 0);
  }
  debug.place(side, local(11.9)); tick(480);
  assert(!s.dead && !s.tip && s.support.stable, [side, broken, '旧坡静置']);
  debug.place(side, local(17 + 2 / 3));
  b.replayDriver = a => { a.dir = a === s ? -sign : 0; };
  for (let i = 0; i < 1500 && sign * (s.pivX - local(9)) > 0; i++) {
    tick(1);
    assert(!s.dead && !s.tip, [side, broken, i, s.pivX]);
  }
  assert(sign * (s.pivX - local(9)) <= 0, [side, broken, '倒车未出左岸坡']);
  rows.push(['旧倾覆点', side, broken, round(b.t)]);
}

// 两座货台的四条边均使用真实周期。驾驶员遇到顶升台时等一轮，落平后继续，不把机关固定成静态平地。
for (const quad of [false, true]) for (const heavy of [false, true]) for (const index of [0, 1]) for (const dir of [-1, 1]) {
  const v = vehicle(env, quad, heavy), b = start('pithead', v, rig(false), 48), s = b.p, t = b.ter;
  const c = t.works.motion.cells[index], from = dir > 0 ? c.x0 - 140 : c.x1 + 140;
  const goal = dir > 0 ? c.x1 + 140 : c.x0 - 140;
  debug.place('e', t.bounds.right - 72);
  debug.place('p', from);
  b.replayDriver = a => {
    a.dir = a === s ? dir : 0;
    if (a === s) t.works.motion.steer(s);
  };
  for (let i = 0; i < 2400 && dir * (s.pivX - goal) < 0; i++) {
    tick(1);
    assert(!s.dead && !s.tip, [quad, heavy, index, dir, i, s.pivX]);
    const contacts = s.support?.points.filter(p => p.load) || [];
    assert(contacts.every(p => !p.air && !p.swing && Math.abs(p.y - t.at(p.x)) < 1e-6));
  }
  assert(dir * (s.pivX - goal) >= 0, ['未通过货台', quad, heavy, index, dir, s.pivX, goal]);
  rows.push(['货台双向', quad, heavy, index, dir, round(b.t)]);
}

// 破板后两端座不移动，热渣命中只打开炉床。炮弹扫掠和车轮取高使用同一条新坡。
{
  const b = start('pithead', rig(false), rig(true)), t = b.ter;
  for (const p of t.damage.posts.filter(p => p.kind === 'rotten')) {
    const ends = [p.x - p.reach, p.x + p.reach], before = ends.map(t.at);
    SA.TerrainDamage.impact(t, 'cannon_giant', p.x); tick(15);
    assert.equal(p.hp, 0); assert.deepEqual(ends.map(t.at), before);
    const y = t.at(p.x);
    assert(Math.abs(debug.sweep(p.x, y - 30, p.x, y + 30).y - y) < 1e-6);
  }
  const x = t.x0 + 27 * g;
  SA.TerrainDamage.impact(t, 'cannon_giant', x); tick(1);
  assert(t.damage.danger.some(p => p.kind === 'slag' && x >= p.left && x < p.right));
  rows.push(['腐木与热渣对齐', true]);
}

// 原384局抽测中的失败种子对应 i=1、小炮、龟守对刺客。真实双方与出生侧均交换，记录首伤和倾覆。
for (const aQuad of [false, true]) for (const bQuad of [false, true]) for (const reverse of [false, true]) {
  const a = carriage(SA, aQuad, 'cannon_s'), b = carriage(SA, bQuad, 'cannon_s');
  let first = null, earlyTip = false;
  const result = SA.Battle.simulate({ terrain: 'pithead', seed: 3577864526, dt,
    p: reverse ? b : a, e: reverse ? a : b,
    pStyle: reverse ? 'assassin' : 'turtle', eStyle: reverse ? 'turtle' : 'assassin', pAim: 0.88, eAim: 0.88,
    onStep(state) {
      if (state.p.dealt + state.e.dealt > 0 && first == null) first = state.t;
      if (state.t < 5 && (state.p.tip || state.e.tip)) earlyTip = true;
      assert([state.p.pivX, state.e.pivX, state.p.yo, state.e.yo].every(Number.isFinite));
    } });
  assert(!earlyTip && first != null, [aQuad, bQuad, reverse, first, result.reason]);
  rows.push(['旧失败种子交火', aQuad, bQuad, reverse, round(first), result.winner, round(result.t)]);
}
console.log(JSON.stringify(rows));
console.log('矿井缓坡、双侧旧倾覆点、16趟货台、腐木热渣对齐及8局失败种子回放通过。');
