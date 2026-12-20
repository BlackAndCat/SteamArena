/* 承重减速与动力不足共用正式规则，检查车间、战斗初始化及逐帧计算的同一口径。 */
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { SA } = loadGame();
SA.S.load(); SA.go = () => {};
const near = (a, b, label) => assert(Math.abs(a - b) < 1e-8, `${label}：${a} / ${b}`);

// 轻载前段只有小幅影响，满载保留六成；装填的动力比例不包含这项承重罚速。
near(SA.Phys.loadSpeedFactor(0, 1000), 1, '空载');
near(SA.Phys.loadSpeedFactor(500, 1000), 0.9, '半载');
near(SA.Phys.loadSpeedFactor(1000, 1000), 0.6, '满载');
const speeds = [];
for (const extra of [0, 400, 900, 1400]) {
  const v = SA.S.starterVehicle();
  // 同一健康车体仅改变载荷，避免位置、装甲或火力差异混进速度对照。
  const beforeKg = SA.MODULES.helmet.kg;
  SA.MODULES.helmet.kg = beforeKg + extra;
  try {
    const s = SA.V.stats(v);
    const b = SA.Battle.startState({ mode: 'friendly', enemyVehicle: SA.Camp.stage(0, 0).vehicle,
      terrain: 'flat', trial: { vehicle: v, selected: 'mg_s', seed: 1864 } });
    near(b.p.speed * b.p.speedMul, s.topSpeed, '入战与车间车速');
    SA.Battle.debug.step(1 / 60);
    near(b.p.speed * b.p.speedMul, s.topSpeed, '逐帧与车间车速');
    near(b.p.power, s.power, '装填动力比例');
    speeds.push(s.topSpeed);
  } finally { SA.MODULES.helmet.kg = beforeKg; }
}
for (let i = 1; i < speeds.length; i++) assert(speeds[i] < speeds[i - 1], '增重未降低车速');

// 同一载重、同一底盘，动力不足继续压低行驶速度；供需比例保持可解释的原始数值。
const v = SA.S.starterVehicle(), full = SA.V.stats(v), originalMod = SA.mod;
try {
  SA.mod = (...args) => {
    const m = originalMod(...args), id = typeof args[0] === 'string' ? args[0] : args[0].id;
    return id === 'boiler_s' ? { ...m, supply: full.equip + full.drive * 0.5 } : m;
  };
  const low = SA.V.stats(v);
  near(low.topSpeed, low.speed * low.armorSpeedFactor * low.loadSpeedFactor * 0.5, '半额行驶动力');
  assert(low.topSpeed < full.topSpeed * 0.6 && low.power < 1, '缺动力时减速不足');
} finally { SA.mod = originalMod; }
console.log(JSON.stringify({ fullLoadSpeed: 0.6, speeds, paperBattleParity: true, reloadPowerUnchanged: true }));
