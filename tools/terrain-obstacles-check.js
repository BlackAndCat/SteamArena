// 三档掩体的首触、受力与破口。复用正式场地和车辆，样件只替换本局图纸，不写存档。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { vehicle } = require('./terrain-support-check');
const { carriage, watchCover } = require('./terrain-ai-check');
const env = lab(), { SA, start, debug: d, g, rig, part, api } = env;
const dt = 1 / 60;

// 在广场同一标高放三种等宽截面。排除高差与装填差异，比较同一门重炮与同一辆车。
// 多柱墙保留共用的岩根，检验横向撞击的传力，不拿多个无关障碍相加。
function wall(tier, count = 1) {
  const def = SA.TerrainFields.parade();
  def.solids = Array.from({ length: count }, (_, i) => ({
    x: 25.5 + (i - (count - 1) * 0.5) * 0.5, w: 0.5, h: 3.6,
    kind: ['', 'trunk', 'iron', 'roman'][tier], tier, group: 'edge',
  }));
  return def;
}

// 双向实射到遮挡后的锅炉。首发至破口逐一查真实弹着，下一发必须穿过缺口，不能再碰残留截面。
function shooting() {
  for (const tier of [1, 2, 3]) for (const side of ['p', 'e']) {
    const v = vehicle(env, false, true), b = start(wall(tier), v, v);
    const s = b[side], other = side === 'p' ? 'e' : 'p', piece = b.ter.solids[0];
    d.place('p', 410); d.place('e', 870); d.step(0.1);
    const aim = part(other, 'boiler').xy, hits = [];
    assert.equal(d.trace(side, 0, ...aim).blocker, piece.key);
    b.onEvent = (type, h) => {
      if (type === 'impact') hits.push({ blocker: h.blocker, hp: piece.hp, damage: h.damage });
    };
    b.replaySeat = s;
    b.replayDriver = car => {
      if (car !== s) return;
      b.aim = aim; s.sel = 'cannon_heavy'; s.fireHeld = b.t > 1.5 && s.events.fire <= tier;
    };
    for (let i = 0; i < 1560 && hits.length <= tier && !b.done; i++) d.step(dt);
    assert.equal(s.events.fire, tier + 1);
    assert.equal(hits.length, tier + 1);
    for (let i = 0; i < tier; i++) {
      assert.equal(hits[i].blocker, piece.key);
      assert.equal(hits[i].hp, Math.max(0, piece.max - (i + 1) * SA.MODULES.cannon_heavy.dmg));
    }
    assert(!b.ter.solids.includes(piece) && hits.at(-1).damage > 0 && b[other].taken > 0);
  }
}
shooting();

// 以相同助跑距离撞墙。轻车撞碎木头，撞铁墩仍须顶推，重车能在接触当步推倒铁墩。
// 三柱同组与单柱在第一次接触、持续顶推和整组脱落三处的时间与损伤均应相同。
function impact(dir, quad, heavy, tier, count) {
  const v = vehicle(env, quad, heavy), b = start(wall(tier, count), v, v), s = dir > 0 ? b.p : b.e;
  const pieces = b.ter.solids.slice(), near = dir > 0 ? pieces[0] : pieces.at(-1);
  d.place(s.side, (dir > 0 ? near.x0 : near.x1) - dir * 245); d.step(0.05);
  b.replayDriver = car => { if (car === s) car.dir = dir; };
  const loss = [];
  for (let i = 0; i < 600 && (s.pivX - 640) * dir < 130 && !b.done; i++) {
    const hp = near.hp;
    d.step(dt);
    if (hp !== near.hp) {
      assert(pieces.every(q => q.hp === near.hp));
      loss.push([i, +(hp - near.hp).toFixed(7)]);
    }
  }
  assert(!s.dead && !near.hp && (s.pivX - 640) * dir >= 130);
  return loss;
}
for (const dir of [-1, 1]) for (const quad of [false, true]) for (const heavy of [false, true]) {
  const timber = impact(dir, quad, heavy, 1), iron = impact(dir, quad, heavy, 2);
  const single = impact(dir, quad, heavy, 3), cluster = impact(dir, quad, heavy, 3, 3);
  assert.equal(timber.length, 1);
  assert.equal(iron.length === 1, heavy);
  assert(single.length > iron.length && single[0][1] > single[1][1]);
  assert.deepEqual(cluster, single);
}

// 石块的左、右沿都在车头和柱顶上方。邻柱等高或低 2.4 像素，两处柱顶和车头同一步进入扫掠范围。
// 交换图纸顺序，沿柱顶滚过时不能将同一块石头的冲击重复分给相邻截面。
function rockfall(delta) {
  for (const side of ['p', 'e']) for (const high of [false, true]) for (const reversed of [false, true]) {
    const dir = side === 'p' ? 1 : -1, def = SA.TerrainFields.karst();
    const h = high ? 2.04 : 1.9;
    def.solids = [{ x: 5, w: 0.5, h, tier: 3, kind: 'basalt' },
      { x: 5 + dir * 0.375, w: 0.25, h: h - delta, tier: 3, kind: 'basalt' }];
    if (reversed) def.solids.reverse();
    const b = start(def, rig(), rig()), { ter } = b, w = ter.works, x = ter.x0 + 5 * g;
    const s = b[side], wall = ter.solids[reversed ? 1 : 0], next = ter.solids[reversed ? 0 : 1];
    d.place('p', dir > 0 ? x - 61 : x - 442); d.place('e', dir < 0 ? x + 61 : 1250);
    d.step(2 * dt);
    assert(Math.abs(Math.abs(api.frontEdge(s) - x) - 13) < 1e-7);
    const u = x + dir * 2, hit = d.sweep(u, ter.at(u) - 204, u, -ter.vault.at(u) - 12);
    assert.equal(hit.result.cover.kind, 'vault');
    w.impact(dir > 0 ? b.e : b.p, 'cannon_heavy', hit);
    const rock = w.falling[0], before = s.taken;
    d.step(3);
    assert.equal(w.falling.length, 0);
    assert.equal(s.taken - before, high ? 0 : rock.power);
    assert.equal(wall.max - wall.hp, rock.power);
    assert.equal(next.hp, next.max);
    assert(ter.solids.some(a => a.kind === 'basalt' && a.tier === 2 && (a.x0 - x) * dir > 0));
  }
}
rockfall(0.05);
rockfall(0);

// 白崖取实图第一根反登陆桩。重炮只打桩边地面，白垩石先砸断木桩再原地落稳，留下粉尘和新掩体。
{
  const b = start('dover', rig(), rig()), { ter } = b, w = ter.works;
  const post = ter.solids.find(a => a.kind === 'trunk'), x = post.x0 - 4, y = ter.at(x);
  const hit = d.sweep(x, y - 190, x, y + 10);
  assert.equal(hit.result, 'ground');
  w.impact(b.e, 'cannon_heavy', hit);
  assert.equal(post.hp, post.max);
  d.step(2);
  assert(!post.hp && !ter.solids.includes(post) && !w.falling.length);
  assert(w.climate.clouds.some(c => c.kind === 'chalk'));
  const rock = ter.solids.find(a => a.kind === 'chalk');
  assert.equal(rock.tier, 2);
  assert.equal((rock.x0 + rock.x1) / 2, x);
  assert.equal(d.sweep(x - 40, y - 17, x + 40, y - 17).result.cover, rock);
}

// 在洞内放一段能露出驾驶舱的台地，震下岩块封住双方射线。两个驾驶员看见的是同一个新障碍。
// 一组让小炮自行拆完，另一组在两车刚选定前进和让行时，向石块两边各施加一次重炮弹着。
function opening(quad, early) {
  const def = SA.TerrainFields.karst(), v = carriage(SA, quad, 'cannon_s');
  def.profile = [[0, 0], [18.5, 0], [21, 1.85], [23, 1.85], [25.5, 0], [44, 0]];
  def.solids = []; def.stations = []; def.pools = [];
  const b = start(def, v, v), { p, e, ter } = b, w = ter.works, watch = watchCover(env, true);
  d.place('p', 390); d.place('e', 890); d.step(0.05);
  p.aim = e.aim; p.style = e.style = 'sniper';
  for (const s of [p, e]) s.homeX = s.x;
  function lines() {
    return [d.trace('p', 0, ...part('e', 'helmet').xy), d.trace('e', 0, ...part('p', 'helmet').xy)];
  }
  assert(lines().every(r => r.hit));
  const y = -ter.vault.at(640), hit = d.sweep(640, y + 74, 640, y - 8);
  assert.equal(hit.result.cover.kind, 'vault');
  w.impact(p, 'cannon_heavy', hit);
  d.step(76 * dt);
  const rock = ter.solids[0];
  assert.equal(rock.kind, 'basalt');
  assert(lines().every(r => r.blocker === rock.key));
  b.replayDriver = null;
  let split = false, broken = null, impacts = 0;
  b.onEvent = (type, ev) => { if (type === 'impact' && ev.blocker === rock.key) impacts++; };
  for (let i = 0; i < 600 && !b.done; i++) {
    d.step(dt);
    watch.sample(b);
    const a = p.coverMove, z = e.coverMove;
    if (!split && a?.key === rock.key && z?.key === rock.key && a.dir === 1 && z.dir === 0) {
      split = true;
      if (early) {
        const h = (rock.y0 + rock.y1) / 2;
        for (const s of [p, e]) {
          const contact = d.sweep(s === p ? rock.x0 - 12 : rock.x1 + 12, h, 640, h);
          assert.equal(contact.result.cover, rock);
          w.impact(s, 'cannon_heavy', contact);
        }
        assert(!rock.hp && lines().every(r => r.hit));
      }
    }
    if (!rock.hp) {
      broken ??= i;
      if (i - broken >= 6) assert(a?.key !== rock.key && z?.key !== rock.key);
    }
  }
  assert(split && broken != null && !ter.solids.includes(rock));
  assert(early ? !impacts : impacts === Math.ceil(rock.max / SA.MODULES.cannon_s.dmg));
  assert(p.dealt > 0 && e.dealt > 0);
  assert.deepEqual(watch.stalls, []);
}
for (const quad of [false, true]) for (const early of [false, true]) opening(quad, early);
console.log('三档掩体双向实射、单柱与整组撞击、落石先后、白崖碎桩、洞内破口通过');
