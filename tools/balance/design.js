// 首轮实验登记。固定对手、场地、出生位置和伤害，不改手工关卡车或进度。
// 试跑的大铁壶中炮耐久为 96，常规炮与高投入炮两发直击为 119.14824 和 120.3384。
// 基础耐久 120，整车倍率 1.00 / 1.01 正好把中炮放在 120 / 121 两个相邻取整门槛。
'use strict';
const design = {
  stages: [7, 8, 9], routes: ['minimal', 'normal', 'invested'], policies: ['direct', 'aim'],
  original: 0.8, candidates: [1, 1.01], stage: 7, field: 'hp',
  // 主指标是第七号十秒内结束率的绝对下降值。初筛选达标且最小的一档，锁定后才打开留样。
  shortReduction: 0.08, maxShort: 0.10, minMedian: 15, maxMedian: 35, maxLossIncrease: 0.10,
  maxTimeoutIncrease: 0, maxNewOpen: 0, maxGroupShort: 0.20, resamples: 10000,
};
function seeds(offset, n) {
  // 互质递增，筛查用 0..7，第一次留样 8..39，方向不稳时再加 40..71。重选候选必须换段。
  return Array.from({ length: n }, (_, i) => (0x5b1aac01 + Math.imul(0x9e3779b1, offset + i)) >>> 0);
}
module.exports = { design, seeds };
