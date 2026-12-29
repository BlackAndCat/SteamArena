// 发射、触地与升降取自同一个固定步。强制选炮只用于布置试验，不干预火控、散布或命中。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const dt = 1 / 60, round = x => Math.round(1000 * x) / 1000;
function lob({ SA, debug, part, start, rig }, field, side, gun, dx) {
  const v = SA.V.fromCells('', [[10, 6, 'track'], [10, 8, 'track'], [8, 6, 'boiler'], [9, 8, 'helmet'],
    [9, 9, 'mg_s'], [6, 6, gun]].map(p => [0, ...p, 2]));
  assert(SA.V.stats(v).canDeploy, gun + ' ' + SA.V.stats(v).problems.join('、'));
  const left = side === 'p', other = left ? 'e' : 'p';
  const b = start(field, left ? v : rig(true), left ? rig(true) : v);
  debug.place('p', 640 - dx); debug.place('e', 640 + dx);
  const target = part(other, 'helmet');
  // 右车发射时让左车保留直射近景，覆盖镜头此前会裁掉对方炮弹顶点的情况。
  b.p.sel = 'mg_s';
  let minY = 720, maxJump = 0, count = 0, last = 0;
  b.replayDriver = s => {
    if (s.side !== side) return;
    s.target = target;
    s.sel = gun;
    s.fireHeld = b.t > 1 && !s.events.fire;
  };
  for (let i = 0; i < 360 && !b.done; i++) {
    debug.step(dt);
    const cam = b.cam, y = (648 - cam.y) * cam.z;
    if (last) maxJump = Math.max(maxJump, Math.abs(last - y));
    last = y;
    for (const sh of b.shots) if (!sh.pending && !(sh.delay > 0) && sh.from === b[side] && sh.weapon?.arc === 'high') {
      minY = Math.min(minY, (sh.y - cam.y) * cam.z);
      count++;
    }
  }
  const key = [field, gun, side, dx].join(' ');
  assert(count && minY > 68, '高抛越出画面或进入顶部战斗栏 ' + key + ' ' + minY);
  assert(maxJump < 6, '追弹时地表单帧跳变 ' + key + ' ' + maxJump);
  return { minY, maxJump };
}

// 两车分停中央柱和邻柱，经历预警、错时顶升与急落。直射近景中量车顶最高角和脚下的余量。
function ride({ start, rig, debug, api, part, g }, p, e, reverse, dx) {
  const b = start('engine', rig(p), rig(e));
  debug.place('p', reverse ? 640 - dx : 640); debug.place('e', reverse ? 640 : 640 + dx);
  b.p.sel = 'mg_s';
  let near = 0, base = 0, high = 0;
  for (let i = 0; i < 540; i++) {
    debug.step(dt);
    const cam = b.cam, y = (648 - cam.y) * cam.z;
    if (base) assert(Math.abs(y - base) < 6, '回落时机座跳动');
    base = y;
    if (i === 230) near = cam.z;
    for (const s of [b.p, b.e]) {
      assert(!b.done && !s.dead && !s.tip);
      const a = api.tiltOf(s), top = part(s.side, 'mortar').xy[1] - g / 2 * (Math.abs(Math.sin(a)) + Math.abs(Math.cos(a)));
      const head = (top - cam.y) * cam.z;
      assert(head > 90, ['柱顶车辆进入战斗栏', i, s.side, dx, head]);
      assert((cam.y + cam.h - 648 - s.yo) * cam.z > 100, '柱底驶离路线被裁掉');
      high = Math.max(high, -s.yo);
    }
  }
  assert(high > 210 && b.cam.z > near * 0.96, '中央柱须升满并在回落后恢复近景');
}

// 整桥旋转时低端下沉快，反侧高车抬升也快。先测两车同端，再拆到两岸，以实车角点和承重脚验收。
function rock(env) {
  const { start, debug, rig, api, part, g } = env;
  const heavy = require('./terrain-support-check').vehicle(env, true, true);
  for (const dir of [-1, 1]) for (const gap of [238, 1640, 2470]) {
    const b = start('balance', dir < 0 ? heavy : rig(true), dir < 0 ? rig(true) : heavy);
    const low = dir < 0 ? 'p' : 'e', high = dir < 0 ? 'e' : 'p', edge = 640 + dir * 1250;
    debug.place(low, edge); debug.place(high, edge - dir * gap);
    let last;
    for (let i = 0; i < 160; i++) {
      debug.step(dt);
      const s = b[high], cam = b.cam, a = api.tiltOf(s);
      const roof = part(high, 'mortar').xy[1] - g / 2 * (Math.abs(Math.sin(a)) + Math.abs(Math.cos(a)));
      const feet = b[low].support.points.filter(p => p.load);
      assert(!b.done && !s.tip && !b[low].tip && feet.length);
      assert((roof - cam.y) * cam.z > 80, '高端车顶进入战斗栏');
      const floor = (cam.y + cam.h - Math.max(...feet.map(p => p.y))) * cam.z;
      assert(floor > 80, '低端承重脚出画');
      // 极限角停车时有脚掌重新承重。用同一车架下方的桥面量帧间位移，不能把换脚算成镜头跳动。
      const deck = (b.ter.at(b[low].pivX) - cam.y) * cam.z;
      if (last != null) assert(Math.abs(last - deck) < 8, '桥头跟随出现跳变');
      last = deck;
    }
    assert(Math.abs(b.ter.works.motion.angle) > .4, '实车未将桥压至限位');
  }
}

// 人为移开取景框，检查同一个解在出膛位置离开视口后仍命中相同的占格。
// 实际转角只移动场界，双方、飞弹和路面均保留原世界坐标。
function worldShot({ api, start, debug, rig }) {
  const b = start('short', rig(false), rig(true));
  debug.place('p', -242); debug.place('e', 544);
  const w = b.p.weapons.find(q => q.cell.id === 'mortar'), aim = api.aimAngle(b.p, w, 544, 585);
  const trace = () => api.predict(b.p, b.e, w, aim.a);
  const before = trace();
  assert(before.hit);
  b.cam.x += 1600; b.cam.w = 590;
  assert.deepEqual(trace(), before, '取景不应干预分段场上的射线或实弹销毁');
}

const env = lab();
worldShot(env);
rock(env);
for (const p of [false, true]) for (const e of [false, true])
  for (const reverse of [false, true]) for (const dx of [192, 384]) ride(env, p, e, reverse, dx);
let cases = 0, top = 720, jump = 0;
for (const field of ['short', 'foundry', 'logging', 'canal', 'marsh', 'engine', 'balance']) {
  for (const gun of ['mortar', 'rocket_rack']) for (const side of ['p', 'e']) for (const dx of [111, 246, 345]) {
    const r = lob(env, field, side, gun, dx);
    cases++; top = Math.min(top, r.minY); jump = Math.max(jump, r.maxJump);
  }
}
console.log('高抛跟随', cases, '组，顶部最小净空', round(top), '像素，地表最大单步位移', round(jump), '像素。');
