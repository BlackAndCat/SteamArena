// 旧基础坡图的平顶直坡回归。运行 node tools/terrain-slope-check.js。
// 只通过独立虚拟机的正式建场取逐像素地面，不启动浏览器，也不读取真人存档。
'use strict';
const assert = require('node:assert/strict');
const { lab } = require('./terrain-check');
const { checkStance } = require('./terrain-support-check');
const { pair } = require('./terrain-arena-check');
const balance = require('./fixed-balance');

const env = lab(), { SA, start, rig } = env;
const epsilon = 0.0001;

// 单侧坡长按半大格取整，并给中央至少留出一大格平顶。
// 极窄样件最多各占半宽，避免两侧直坡交叉；当前正式六图都宽于一大格。
function runFor(width) {
  return Math.min(width / 2, Math.max(24, Math.min(120, Math.floor((width - 48) / 48) * 24)));
}

// 独立按图纸求梯形高度。坡脚外严格为零，两个坡肩之间保持原峰高，
// 不调用正式造坡函数，防止测试和实现一起沿用错误的余弦轮廓。
function heightAt(hill, x) {
  const left = hill.x - hill.w / 2, right = hill.x + hill.w / 2;
  if (x <= left || x >= right) return 0;
  return hill.h * Math.min(1, (x - left) / runFor(hill.w), (right - x) / runFor(hill.w));
}

// 每个整数列均与原图纸的梯形叠加值核对。由此同时检查左右等斜直线、
// 平顶和坡脚外平地；允许的误差仅用于 Float32 地面数组的存储舍入。
function check(label, field) {
  const { ter } = start(field, rig(false), rig(true));
  const hills = ter.def.hills;
  assert(hills?.length, label + ' 未经过基础坡面建场');
  assert(Object.prototype.toString.call(ter.ground) === '[object Float32Array]',
    label + ' 缺少逐像素地面');
  const floor = ter.ground[0];
  // 岩石和货箱只有一条水平底边。按整个投影检查，中心点贴地仍可能一端埋土、一端架空。
  const props = [...ter.rocks, ...ter.crates].sort((a, b) => a.x0 - b.x0);
  if (field.generated) assert.equal(props.length, 4, label + ' 遗失生成掩体');
  for (const [i, item] of props.entries()) {
    assert(item.x0 >= 0 && item.x1 <= ter.len && (!i || props[i - 1].x1 + SA.K.CELL <= item.x0),
      label + ' 掩体越界或没有留足一子格间距');
    for (let x = Math.ceil(item.x0); x <= Math.floor(item.x1); x++)
      assert.equal(ter.ground[x], item.y1, label + ' 掩体底边跨坡，第 ' + x + ' 列');
  }
  for (let x = 0; x <= ter.len; x++) {
    const expected = floor - hills.reduce((sum, hill) => sum + heightAt(hill, x), 0);
    assert(Math.abs(ter.ground[x] - expected) < epsilon,
      label + ' 第 ' + x + ' 列不是平顶直坡：实际 ' + ter.ground[x] + '，应为 ' + expected);
  }

  // 单独覆盖两侧坡肩间的全部整数列，明确保证足宽平顶没有被圆弧或尖顶代替。
  // 多峰场在逐列叠加检查之外，只对未受其他山包影响的本峰顶面做这个局部断言。
  for (const hill of hills) {
    const run = runFor(hill.w), left = hill.x - hill.w / 2 + run, right = hill.x + hill.w / 2 - run;
    // 总宽不足两大格时，优先遵守每侧至少半格的规则；正常山体则必须留满一大格。
    assert(right - left >= Math.min(48, Math.max(0, hill.w - 48)) - epsilon, label + ' 中央未保留足宽');
    for (let x = Math.ceil(left); x <= Math.floor(right); x++) {
      if (hills.some(other => other !== hill && heightAt(other, x))) continue;
      assert(Math.abs(ter.ground[x] - (floor - hill.h)) < epsilon, label + ' 平顶不等高');
    }
  }

  // 洞顶仍取正式建场的真实标高，核对山顶改为平台后没有减少原有净高。
  // 当前隧道顶盖落在平顶范围内，因此整个平顶与顶盖重叠区都应保持声明净高。
  for (const roof of ter.roofs) {
    const center = (roof.x0 + roof.x1) / 2;
    assert(Math.abs(ter.ground[Math.round(center)] - roof.y - roof.h) < epsilon, label + ' 隧道中心净高变化');
    const hill = hills.find(h => center >= h.x - h.w / 2 && center <= h.x + h.w / 2);
    assert(hill, label + ' 隧道顶盖下没有山体');
    const left = Math.max(roof.x0, hill.x - hill.w / 2 + runFor(hill.w));
    const right = Math.min(roof.x1, hill.x + hill.w / 2 - runFor(hill.w));
    for (let x = Math.ceil(left); x <= Math.floor(right); x++)
      assert(Math.abs(ter.ground[x] - roof.y - roof.h) < epsilon, label + ' 隧道平顶净高不一致');
  }
}

// 固定基础图按配置自动列全，显式锁定六种，避免新增或误删一种后静默漏测。
const fixed = Object.keys(SA.TERRAINS).filter(id => SA.TERRAINS[id].hills?.length);
assert.deepEqual(fixed.slice().sort(), ['hills', 'yard', 'mine', 'highland', 'tunnel', 'dual_highland'].sort());
const cases = fixed.map(id => [id, id]);
for (const theme of ['highland', 'tunnel', 'dual_highland'])
  cases.push(['生成 ' + theme, { generated: theme, seed: 48 }]);
for (const seed of [1, 48, 359, 539]) cases.push(['混合种子 ' + seed, { generated: 'mixed', seed }]);

// 收集每张图的首个失败，便于旧轮廓时一次看到全部受影响入口；失败仍返回非零退出码。
const failed = [];
for (const [label, field] of cases) {
  try { check(label, field); }
  catch (error) { failed.push(label); console.error(error.message); }
}
assert.equal(failed.length, 0, '平顶直坡未通过：' + failed.join('、'));

// 旧场没有分段图的折点。机枪被土挡住、小炮在坡面压不到车顶时，两车都曾停车空射九十秒。
// 逐帧复查实伤，不能只看旧场缺失的掩体键。两种底盘交换进攻方向。
for (const field of ['highland', 'dual_highland']) for (const i of [0, 1])
  for (const reverse of [false, true]) {
    const r = pair(env, field, false, true, i, reverse);
    assert(r.first != null && !r.stalls.length, JSON.stringify(r));
  }

// 双四足撞上顶岩后，一侧已经滑退，另一侧不能跟着退回坡底再重跑整段。
const rock = pair(env, 'highland', true, true, 16, true);
assert(rock.first != null && !rock.stalls.length, JSON.stringify(rock));

// 用当前图纸建场。849 来自旧陡坡，946、953 是统一坡上复现过失支的两个起点。
// 等急流过后再放车，分别覆盖干地、涨水、退水。换边用敌车的真实朝向。
for (const delay of [0, 244, 425]) for (const side of ['p', 'e']) for (const from of [849, 946, 953]) {
  const b = start('channel', rig(true), rig(true), 48), car = b[side];
  const dir = side === 'p' ? 1 : -1, x = 640 + dir * (from - 640);
  const flood = b.ter.works.flood, center = flood.sites[6];
  if (delay) flood.burst(center.x, center.y, SA.MODULES.mortar);
  env.debug.step((delay || 244) / 60);
  assert.equal(flood.jets.length, 0);
  env.debug.place(side, x);
  assert(car.support.stable, '静止落脚未托住重心 ' + x);
  const gate = b.ter.works.gates.find(g => (g.x - x) * dir > 0);
  const goals = new Map();
  let throttle = dir;
  b.replayDriver = s => { s.dir = s === car ? throttle : 0; };
  // 涨水时保持连续给油，保留第 107、111 帧的原失支步相。退水时另测停车一秒再起步。
  for (let i = 1; i <= 420; i++) {
    if (delay === 425) throttle = i >= 45 && i < 105 ? 0 : dir;
    env.debug.step(1 / 60);
    assert(!car.tip && !car.dead, JSON.stringify({ side, x, delay, i }));
    // 试驾车的二级桁架腿在涨水和制动后也要按原定落点接地，不能只看最终是否过闸。
    checkStance(b, car, 'truss', dir, goals);
  }
  assert((car.pivX - gate.x) * dir > 0, '车辆未驶出闸门 ' + x);
}

// 长场两岸固定，分别用玩家左退和对手右退，越过旧边线和第一块循环贴片。
// 核对每个承重脚轮真正采用的材质，长时间倒车不能暗中换面。
for (const [id, bank] of Object.entries({ floe: 'snow', ford: 'grass', hadrian: 'grass', dover: 'stone' })) {
  for (const side of ['p', 'e']) for (const quad of [false, true]) {
    const b = start(id, rig(quad), rig(quad)), car = b[side], dir = side === 'p' ? -1 : 1;
    const edge = b.ter.x0 + (dir > 0 ? b.ter.len : 0);
    b.p.isAI = false;
    b.keys.left = side === 'p';
    b.replayDriver = s => { s.dir = s === car ? dir : 0; };
    env.debug.place(side, edge - dir * 60);
    let reach = 0;
    for (let step = 0; step < 500 && reach < 256; step++) {
      env.debug.step(1 / 60);
      assert(!car.tip && !car.dead, id + ' 平接段失支');
      for (const p of car.support.points) if (p.load && (p.x - edge) * dir >= 0) {
        assert.equal(p.material, bank, id + ' 岸外承重点 ' + p.x);
        reach = Math.max(reach, (p.x - edge) * dir);
      }
    }
    assert(!car.events.corner && !b.cam.turn && reach >= 256, id + ' 未驶过第一块平接路');
  }
}

// 第十六关土坡换边时，公爵被顶到场边。高位喷火器压不下去，低位仍能打到残车。
// 两边都应按原战斗规则结算，不限定赢家，也不缩短模拟上限。
const stage = SA.Camp.stage(2, 5);
// 扩样还发现三组场边收绳循环。对手已经不能移动，重整时也没有倒车余地。
// 必须用两套真实构筑换边打完，不把退让、预告或者一次开火计作结算。
for (const [variant, seed] of [[1, 20277314], [0, 20277215], [0, 20277220], [1, 20277322]]) {
  const duke = balance.duel(SA, balance.reference(SA, 16, variant), stage.vehicle, {
    samples: 1, seed, stageKey: '2,5', playerAim: 0.8, stage: { ...stage, chapter: SA.CAMPAIGN[2] }
  });
  assert.equal(duke.rows.length, 2);
  assert.equal(duke.open, 0, JSON.stringify(duke.rows));
}
console.log('基础坡图、生成丘地、掩体底边、隧道净高、海底湿坡四足起步、两岸连续退路材质、高地换边实伤与公爵土坡结算通过。');
