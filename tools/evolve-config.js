'use strict';

// 离线对照的指纹版本和实战表现权重。正式战斗数值由游戏配置决定。
module.exports = {
  rulesVersion: 'evolve-budget-pressure-2026-10-05',
  performance: {
    base: 40,
    hitRate: 12,
    chargedHit: 5,
    closeCombat: 12,
    collision: 8,
    terrain: 8,
    dismantle: 8,
    clean: 10,
    tempo: 7,
    reversal: 5,
    ownHeatDeath: -20,
    enemyHeatDeath: -12,
    timeout: -8,
    draw: -10,
    distantInefficient: -20,
    noEngage: -10,
  },
};
