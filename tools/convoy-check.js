// 从正式蓝图开签。验证局内编队、场边挤压、接敌、冰面和瞄准的契约，不依赖真人存档或帧率。
// 运行 node tools/convoy-check.js。包含两条完整右行轨迹，用来复现止挡反弹和钟楼截击。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { loadGame } = require('./game-runtime');
const { context, SA } = loadGame();
vm.runInContext(fs.readFileSync(require.resolve('../js/mob-art.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(require.resolve('../js/gauntlet-view.js'), 'utf8'), context);
SA.S.reset();
SA.nav = SA.go = SA.UI.topbar = () => {};
SA.dev.unlockAll();
const { Battle, Gauntlet, GauntletView } = SA;
const tools = Battle.debug;
const library = SA.S.Blueprints;
const presets = library.presets();
const step = 1 / 60;
const tolerance = 1e-5;

function field(id, main, wing, stars = 0, seed = 20261230) {
  const ticket = Gauntlet.plan(id, stars);
  const vehicle = library.wingman(presets[main - 1]);
  return tools.startSeeded({
    mode: 'campaign', terrain: id, gauntlet: ticket,
    allies: [{ vehicle }], wingman: presets[wing - 1], enemyVehicle: ticket.vehicles.at(-1).vehicle,
  }, seed);
}

// 击杀只记一次，保留主件的地点随坠机而变。只让画笔订阅通知，不把残件加回目标表。
for (const kind of Object.keys(SA.MobArt.DEBRIS)) for (const sign of [-1, 1]) {
  const b = field('dover', 5, 4), pieces = [], feel = {};
  const m = b.bridge.spawnMob({ kind, x: 1280 });
  b.onEvent = (type, data) => {
    if (type !== 'mob' || data.id !== m.id) return;
    GauntletView.event(data, (tag, x, y, vx, vy, life, col) => {
      if (tag === 'shard') pieces.push({ x, y, vx, vy, life, ...col });
    }, b, feel, () => {});
  };
  b.mobSystem.strike(m, 9999, 'bullet', { from: b.p, vx: sign * 200 });
  if (m.falling) {
    assert(!pieces.some(p => p.wreck));
    for (let i = 0; !m.dead && i < 240; i++) b.mobSystem.step(step);
  } else {
    const first = pieces.find(p => p.wreck);
    assert(first && Math.sign(first.vx) === sign && pieces.some(p => p.vy < first.vy));
    // 锅车死亡首步须看得见低抛轮架、抬高的整圈锅沿和分离的两块铆板。双向来弹都要验证。
    if (kind === 'cauldron') {
      assert.equal(pieces.length, 4);
      assert.deepEqual([...first.cut], [3, 35, 56, 23]);
      const lip = pieces.find(p => p.piece === 'lip');
      assert.deepEqual([...lip.cut], [0, 0, 62, 12]);
      assert(lip.y < m.y - m.h && lip.vy < first.vy && Math.sign(lip.vx) === sign);
      assert.equal(new Set(pieces.map(p => p.x)).size, 4);
    }
    if (kind === 'soldier') {
      assert.equal(pieces.length, 7);
      assert(pieces.every(p => Math.sign(p.vx) === sign && (p === first || p.size < first.size)));
      assert.equal(first.vy, -76);
    }
  }
  const landed = pieces.filter(p => p.wreck);
  assert.equal(landed.length, 1, kind);
  assert.equal(landed[0].x, m.x);
  assert(landed[0].life > 2 && m.dead);
  assert.equal(b.mobStats.byKind[kind], 1);
}

// 贯穿真实演算，不能靠只观察并线完成的一刻掩盖中途重叠或场边越界。
let samples = 0;
let closest = Infinity;
function inspect(b) {
  const { cam, bridge, p, wingman, bounds } = b;
  assert(cam.z >= 0.94 && cam.z <= 1.36 + tolerance);
  const primary = bridge.bounds(p);
  assert(primary.left >= cam.x && primary.right <= cam.x + cam.w, '主车离开画幅');
  for (const car of [...b.allies, ...b.enemies]) {
    if (car.dead) continue;
    const hull = bridge.bounds(car);
    assert(hull.left >= bounds.left - tolerance && hull.right <= bounds.right + tolerance,
      b.ter.id + ' 在 ' + b.t + ' 越过止挡');
  }
  if (p.dead || !wingman || wingman.dead) return;
  samples++;
  const wing = bridge.bounds(wingman);
  const gap = Math.max(primary.left - wing.right, wing.left - primary.right);
  if (b.convoy.lane === 1) return;
  assert(gap >= 9 - tolerance, b.ter.id + ' 同道间距 ' + gap);
  closest = Math.min(closest, gap);
}

// 每幅图都必须有接地、固定的终点。方向标只追画外威胁，不能为送水车、坠落物或撤离者亮灯。
for (const { field: id } of Gauntlet.fields) {
  const b = field(id, 5, 4);
  const posts = GauntletView.posts(b, b.bridge.groundAt);
  const finish = posts.filter(post => post.finish);
  assert.equal(finish.length, 1, id);
  assert(Math.abs(finish[0].x - b.gauntlet.end) <= 1);
  for (const post of posts) assert.equal(post.y, Math.round(b.ter.at(post.x)));
  inspect(b);
}
{
  const b = field('parade', 5, 4);
  const left = b.cam.x - 80;
  const right = b.cam.x + b.cam.w + 90;
  const unit = { kind: 'soldier', y: b.cam.y + 360, x: left, w: 20, h: 31 };
  b.mobs.push({ ...unit, withdraw: true }, { ...unit, falling: true }, { ...unit, kind: 'supply_cart' });
  assert.equal(GauntletView.threats(b).left, null);
  b.mobs.push(unit, { ...unit, kind: 'flank_spider', x: right });
  const edges = GauntletView.threats(b);
  assert(edges.left && edges.right);
  b.gauntlet.quiet = true;
  assert(!GauntletView.threats(b).left && !GauntletView.threats(b).right);
}

// 锁住主道末轮。延迟炮还没有出膛时不得把它带进侧道，完成后才允许移出。
{
  const b = field('parade', 5, 4);
  b.gauntlet.nextPack = Infinity;
  assert(Battle.setWingMode('rush'));
  b.shots.push({ from: b.wingman, pending: {} });
  SA.Convoy.steer(b, step);
  assert.equal(b.convoy.lane, 0);
  b.shots.pop();
  SA.Convoy.steer(b, step);
  assert(b.convoy.lane > 0);
  assert(Battle.setWingMode('rush'));
  assert.equal(b.wingman.wingMode, 'guard');
  tools.step(1);
  assert.equal(b.convoy.lane, 0);
  assert.equal(b.convoy.side, -1);
  assert.equal(b.convoy.order.phase, 'done');
  assert(Battle.setWingMode('rear'));
  tools.step(step);
  assert.notEqual(b.convoy.order.phase, 'done');
  assert(Battle.setWingMode('rear'));
  assert.equal(b.wingman.wingMode, 'guard');
}

// 横向交叠期间分别撤回、反向改令与断带。每个固定步都检查净空，直到安全并回。
for (const next of ['rush', 'rear', 'break']) {
  const b = field('parade', 5, 4);
  b.gauntlet.nextPack = Infinity;
  b.bridge.place(b.p, 650);
  b.bridge.place(b.wingman, 375);
  assert(Battle.setWingMode('rush'));
  const wing = b.wingman;
  for (let i = 0; i < 600 && wing.pivX < b.p.pivX - 8; i++) tools.step(step);
  assert.equal(b.convoy.lane, 1);
  assert.equal(b.convoy.order.phase, 'passing');
  if (next === 'break') {
    let part;
    SA.V.each(wing.v, (cell, r, c, layer) => {
      if (!part && cell.id === 'track') part = { r, c, layer };
    });
    b.bridge.damage(wing, part, 1000);
    assert(!b.bridge.canDrive(wing));
    tools.step(step);
    assert.equal(b.convoy.lane, 1);
    b.keys.right = true;
  } else {
    assert(Battle.setWingMode(next));
    assert.equal(wing.wingMode, next === 'rush' ? 'guard' : 'rear');
  }
  for (let i = 0; i < 900; i++) {
    const prev = b.convoy.lane;
    tools.step(step);
    inspect(b);
    assert(Math.abs(prev - b.convoy.lane) < .037);
    if (!b.convoy.lane && (next === 'break' || b.convoy.order.phase === 'done')) break;
  }
  assert.equal(b.convoy.lane, 0);
  assert.equal(b.convoy.side, -1);
  if (next === 'break') assert.equal(b.convoy.order.phase, 'waiting');
  else assert.equal(b.convoy.order.phase, 'done');
}

// 横移跑满侧道行程才允许纵向超车，换令时保留原地形和惯性。僚机不得穿着主车开火。
for (const pair of [{ main: 5, wing: 4 }, { main: 4, wing: 5 }, { main: 8, wing: 1 }]) {
  const b = field('parade', pair.main, pair.wing);
  b.gauntlet.nextPack = Infinity;
  b.bridge.place(b.p, 370);
  b.bridge.place(b.wingman, 95);
  let passed = false;
  let returned = false;
  for (let i = 0; i < 1260; i++) {
    if (i === 60) assert(Battle.setWingMode('rush'));
    if (i === 600) assert(Battle.setWingMode('rear'));
    const oldLane = b.convoy.lane;
    const shots = b.wingman.events.fire;
    tools.step(step);
    inspect(b);
    const { lane, side } = b.convoy;
    assert(Math.abs(lane - oldLane) < 0.037);
    if (lane) assert.equal(b.wingman.events.fire, shots);
    if (!lane && side === 1 && b.convoy.order?.phase === 'done') passed = true;
    if (!lane && side === -1 && passed) returned = true;
  }
  assert(passed && returned, '开路或殿后未完成');
}

// 炮口和落点同在现场。亮区随实地起伏，已经预警的炮不能横向跟踪高速行驶的车。
for (const id of ['tower', 'dover']) {
  const b = field(id, 1, 5);
  b.keys.right = true;
  b.fireMode = 'all';
  let first;
  let seen = 0;
  for (let i = 0; i < 14 * 60; i++) {
    tools.step(step);
    const shell = b.ter.works.falling.find(item => item.source === 'battery' && item.at >= 11 && item.at < 11.1);
    if (!shell) continue;
    const onScreen = x => x > b.cam.x && x < b.cam.x + b.cam.w;
    if (first == null) first = shell.targetX;
    assert.equal(shell.targetX, first);
    if (onScreen(first) && onScreen(shell.sourceX)) seen++;
  }
  assert(seen >= 30, id + ' 第一轮没给出可辨认的远炮预警');
}

// 不靠无敌或忽略地形损毁保活。自动射击避开待过的冰道，主驾驶仍能手动在同一片冰上开洞。
for (const manual of [false, true]) {
  const b = manual ? field('floe', 4, 5, 3) : field('floe', 5, 4, 3);
  b.fireMode = 'manual';
  let stopped = false;
  let shots = 0;
  b.onEvent = (kind, event) => {
    if (kind === 'fire' && event.p && event.id === 'mortar') shots++;
  };
  for (let i = 0; i < 18 * 60; i++) {
    stopped ||= b.p.pivX > -65;
    b.keys.right = !stopped;
    if (manual && stopped) {
      const x = 490;
      const y = b.bridge.groundAt(x);
      b.keys.fire = true;
      b.aimScreen = [(x - b.cam.x) * b.cam.z, (y - b.cam.y) * b.cam.z];
    }
    tools.step(step);
  }
  assert(shots > 0);
  assert.equal(b.ter.damage.danger.some(hole => hole.kind === 'deep'), manual);
}

// 被敌方车列推入僚机中央的铁锅不能反过来把整车弹开。普通近距离触碰仍阻止继续向锅身加速。
{
  const b = field('parade', 5, 4);
  const car = b.wingman;
  const pot = b.bridge.spawnMob({ kind: 'cauldron', x: 276 });
  const before = car.pivX;
  pot.x = before + 7;
  pot.y = b.bridge.groundAt(before);
  car.vx = 36;
  b.mobSystem.step(step);
  assert.equal(car.vx, 0);
  assert(Math.abs(car.pivX - before) <= 36 * step + tolerance);
  assert(pot.x > before + 7);
}

// 末车在身后失驱，尾炮又打不出伤害。电脑驾驶员可付足转向时间，但自动扳机无权接管真人车头。
{
  const b = field('karst', 8, 5);
  const target = { unitId: 'e0', pivX: b.p.pivX - 470, speed: 0, taken: 5 };
  b.fireMode = 'all';
  b.autoAim = true;
  for (const time of [1, 6]) {
    b.t = time;
    assert(!Gauntlet.turnForStranded(b, target));
  }
  b.p.isAI = true;
  assert(!Gauntlet.turnForStranded(b, target));
  b.t += 3.5;
  target.taken++;
  assert(!Gauntlet.turnForStranded(b, target));
  b.t += 3.61;
  assert(Gauntlet.turnForStranded(b, target));
  const ticket = Gauntlet.plan('karst');
  let elapsed = 0;
  let facedLeft = false;
  const result = Battle.simulate({
    // 下坡提速后原签位在前方打完。保留相同编队，固定在能复现掉头的签位。
    terrain: 'karst', gauntlet: ticket, seed: 20261238, p: library.wingman(presets[7]),
    e: ticket.vehicles.at(-1).vehicle, wingman: presets[4],
    onStep(state) {
      if (state.p.turn) elapsed += step;
      if (state.p.facing === -1) facedLeft = true;
    },
  });
  assert(result.completed && !result.expired && facedLeft && elapsed > 1.5);
}

// 机关把两车分到相距半张图时，只有已验空的路段能截入。双方各自保持与敌车的次序。
const arrivals = [];
for (const scenario of [{ id: 'clock', main: 8 }, { id: 'clock', main: 5, seed: 20261237, split: true }, { id: 'parade', main: 1 }]) {
  const b = field(scenario.id, scenario.main, 5, 0, scenario.seed);
  b.keys.right = true;
  b.fireMode = 'all';
  let boss = null;
  let prelude = false;
  b.onEvent = (kind, event) => {
    if (kind !== 'gauntlet' || event.action !== 'arrive' || !event.boss) return;
    boss = b.enemies.find(car => car.unitId === event.unit);
    assert(boss && boss.boss);
    const box = b.bridge.bounds(boss);
    assert(box.right > b.cam.x && box.left < b.cam.x + b.cam.w);
    arrivals.push({ field: scenario.id, seconds: +b.t.toFixed(2), split: !!boss.formationSides });
  };
  for (let i = 0; i < 126 * 60 && !b.ending && !b.done; i++) {
    const previous = b.p.pivX;
    tools.step(step);
    inspect(b);
    if (b.gauntlet.quiet && !prelude) prelude = !!Gauntlet.approach(b);
    if (scenario.id === 'parade' && b.t >= 105 && b.t < 109) {
      assert(Math.abs(b.p.pivX - previous) < 32, '受夹压瞬间弹回');
    }
    if (!boss?.formationSides || boss.dead) continue;
    for (const ally of b.allies) {
      if (ally.dead) continue;
      assert.equal(boss.formationSides.get(ally.unitId) === 'left', boss.pivX < ally.pivX);
    }
  }
  assert(prelude && boss);
  if (scenario.split) assert(boss.formationSides);
}
// 已经断履带的僚机收到开路指令时保留队形与火力，不能原地瞬移到侧道。
{
  const b = field('parade', 5, 4);
  const wing = b.wingman;
  let track;
  SA.V.each(wing.v, (cell, r, c, layer) => {
    if (cell.id === 'track' && !track) track = { r, c, layer };
  });
  b.bridge.damage(wing, { ...track, source: 'mob' }, 1000);
  assert(wing.thrown && !wing.dead && !b.bridge.canDrive(wing));
  assert(Battle.setWingMode('rush'));
  for (let frame = 0; frame < 360; frame++) {
    tools.step(step);
    inspect(b);
    assert.equal(b.convoy.lane, 0);
  }
}

// 有前后压力时，给最远仍能兼顾的对手留出一截可辨认的车头。不能只让边标代替整场交火。
{
  const terrain = 'dover';
  const ticket = Gauntlet.plan(terrain);
  let shownAt;
  let firstShot;
  const result = Battle.simulate({
    // 多佛原签位在压轴入场前已败退。改用同车能撑到首炮的签位。
    terrain, gauntlet: ticket, seed: 20261246,
    p: library.wingman(presets[1]), e: ticket.vehicles.at(-1).vehicle,
    onStep(state) {
      inspect(state);
      const boss = state.enemies.find(car => car.boss && !car.dead);
      if (!boss) return;
      const box = state.bridge.bounds(boss);
      const { x, w } = state.cam;
      const visible = Math.min(box.right, x + w) - Math.max(box.left, x);
      if (visible >= 48 && shownAt == null) shownAt = state.t;
    },
    onEvent(type, event, time) {
      if (type !== 'fire' || event.p || firstShot != null) return;
      const { enemies, cam } = tools.B;
      if (!enemies.some(car => car.boss && car.unitId === event.unit)) return;
      firstShot = time;
      assert(event.x > cam.x && event.x < cam.x + cam.w, '压轴首炮没有入镜');
    },
  });
  assert(result.completed && shownAt < firstShot - 0.35, '开炮前应能看清压轴车头');
}

// 矿井边坡上前后支点切换时，首次分离后的重新贴地会再改一次投影。逐步量最终车身外沿。
// 原三局继续逐步核对。锅车能拦住前车后，39、41 已不在坡肩结束，另外三局补回倾斜路段。
let inclined = 0;
for (const seed of [20261238, 20261239, 20261240, 20261241, 20261242, 20261243]) {
  const terrain = 'pithead';
  const ticket = Gauntlet.plan(terrain);
  let tipped = 0;
  const result = Battle.simulate({
    terrain, gauntlet: ticket, seed,
    p: library.wingman(presets[4]), e: ticket.vehicles.at(-1).vehicle, wingman: presets[3],
    onStep(state) {
      inspect(state);
      if (state.p.tippedSpan || state.wingman.tippedSpan) tipped++;
      for (const m of state.mobs) {
        if (m.kind !== 'cauldron' || m.dead || m.airborne) continue;
        for (const s of state.allies) {
          if (s.dead) continue;
          const h = state.bridge.bounds(s);
          if (m.y < h.top || m.y - m.h >= h.bottom) continue;
          assert(Math.max(h.left - m.x, m.x - h.right) >= m.w / 2 - tolerance, '坡上锅车与车队相穿');
        }
      }
    },
  });
  assert(result.completed, '矿井夹坡未结算 ' + seed);
  if (tipped) inclined++;
}
assert(inclined >= 3, '矿井夹坡没有覆盖三局倾斜支撑');

console.log(JSON.stringify({ samples, closest: +closest.toFixed(4), arrivals, inclined }));
