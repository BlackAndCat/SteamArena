// 四种高抛的增程回归。使用正式发射、预览与瞄准路径，保留近距和坡地射界。
'use strict';
const assert = require('node:assert/strict');
const { SA, api, start, debug } = require('./terrain-check').lab();
const before = { mortar_s: 720, mortar: 780, rocket_rack: 760, cannon_giant: 820 };
function vehicle(id) {
  const cells = [];
  for (let c = 2; c <= 12; c += 2) cells.push([0, 10, c, 'track', 6]);
  cells.push([0, id === 'mortar_s' ? 7 : 6, 4, id, 6], [0, 8, 2, 'boiler', 6],
    [0, 8, 8, 'water', 6], [0, 8, 10, 'boiler', 6], [0, 8, 12, 'armor', 6], [0, 7, 2, 'helmet', 6]);
  if (id !== 'cannon_giant') cells.push([0, 8, 4, 'boiler', 6]);
  const v = SA.V.fromCells('', cells);
  assert(SA.V.stats(v).canDeploy, id + ' 夹具不可出战');
  return v;
}
for (const [id, old] of Object.entries(before)) {
  const v = vehicle(id), b = start('flat', v, v);
  // 空靶场只移开陪测车，避免它在测地面落点前吸收炮弹。所有弹道仍走 predict/advance。
  debug.place('p', 100); debug.place('e', 9000);
  b.cam.x = -2000; b.cam.w = 14000;
  const w = b.p.weapons.find(w => w.cell.id === id), oldGun = { ...w, m: { ...w.m, v: old } };
  assert.equal(w.m.v, old * 1.25);
  const angle = Math.max(45, w.m.elev[0]);
  const origin = api.muzzle(b.p, w, angle), prior = api.predict(b.p, b.e, oldGun, angle), next = api.predict(b.p, b.e, w, angle);
  const a = prior.end[0] - origin[0], z = next.end[0] - origin[0];
  assert(a > 0 && z / a > 1.45 && z / a < 1.57, id + ' 实际地面落点未明显延长');
  let checks = 0, maxError = 0;
  for (const [s, dir] of [[b.p, 1], [b.e, -1]]) {
    const gun = s.weapons.find(w => w.cell.id === id), legacy = { ...gun, m: { ...gun.m, v: old } };
    for (const tilt of [-0.15, 0, 0.15]) {
      s.kw = tilt;
      const mouth = api.muzzle(s, gun), point = [mouth[0] + dir * old ** 2 / (SA.K.GRAVITY * gun.m.g) * 1.15, mouth[1]];
      const aim = api.aimAngle(s, gun, ...point), was = api.aimAngle(s, legacy, ...point);
      assert(aim.reach && !aim.over && !aim.behind && !was.reach, id + ' 未进入新增有效射程');
      const sh = api.launch(s, gun, aim.a, 0), time = (point[0] - sh.x) / sh.vx;
      const y = sh.y + sh.vy * time + sh.g * time ** 2 / 2;
      const error = Math.abs(y - point[1]);
      assert(time > 0 && error < 1, id + ' 远距瞄准落点偏差 ' + error);
      maxError = Math.max(error, maxError); checks++;
    }
  }
  console.log(id, JSON.stringify({ oldLanding: +a.toFixed(3), landing: +z.toFixed(3), ratio: +(z / a).toFixed(5), slopeCases: checks, maxError }));
}

// 真人扳机独立于自动索敌。用正式固定步检查空地、转管中的短按、持续按住与尾炮方向。
for (const id of Object.keys(before)) {
  function shoot(x, y, rear, tap, hold = false) {
    const v = vehicle(id);
    if (rear) SA.V.each(v, cell => { if (cell.id === id) cell.facing = -1; });
    const play = SA.Battle.debug.playback({ p: v, e: vehicle('mortar_s'), terrain: 'flat', seed: 48, dt: 1 / 60, manual: true });
    const b = play.state, s = b.p;
    for (let i = 0; i < (tap ? 1 : 360) && !s.events.fire; i++)
      play.step({ x, y, tap, fire: !tap, actions: hold && !i ? ['hold'] : [] });
    const sh = b.shots.find(it => it.from === s && !it.salvo);
    const result = { count: s.events.fire, vx: sh?.vx, vy: sh?.vy };
    play.dispose();
    return result;
  }
  const near = shoot(650, 340, false, true);
  assert(near.count && near.vx > 0 && near.vy < 0, id + ' 转炮中短按必须当步出膛');
  const far = shoot(1260, 10, false, false);
  assert(far.count && far.vx > 0, id + ' 同向超程不能吞掉长按');
  assert(!shoot(40, 390, false, false).count, id + ' 前炮不能向后瞄射');
  assert(shoot(40, 390, true, true).vx < 0, id + ' 反装尾炮无法向后急射');
  assert(!shoot(650, 340, false, true, true).count, id + ' 停火后仍能手动击发');
}

// 海底隧道和溶洞持续封顶，普通墙和局部顶盖不能触发减装药。每发偏弹都服从同一初速。
for (const [id, old] of Object.entries(before)) {
  const v = vehicle(id);
  for (const field of ['channel', 'karst', 'wall', 'tunnel', 'retort']) {
    const b = start(field, v, v), w = b.p.weapons.find(w => w.cell.id === id);
    const expected = field === 'channel' || field === 'karst' ? old : w.m.v;
    for (const jitter of [-w.m.spread, 0, w.m.spread]) {
      const sh = api.launch(b.p, w, 62, jitter);
      assert(Math.abs(Math.hypot(sh.vx, sh.vy) - expected) < 1e-6, id + ' 在 ' + field + ' 的装药不符');
    }
  }
}
