// 用各阶段实际开放的参考车抽取街头对手。每场单独恢复满耐久，只统计报价、真实战损和净收入。
'use strict';
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const { reference } = require('./fixed-balance');

function run() {
  const { SA, context } = loadGame();
  const { S, V, Camp, Battle } = SA;
  // 邀约生成和战斗各用独立种子，不替换 Node 全局随机源，也不接触玩家存档。
  let seed = 49617;
  context.Math = Object.create(Math);
  context.Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const d = S.load(), rows = [];
  const samples = 16;
  let opts;
  Battle.start = o => { opts = o; };
  for (const number of [5, 7, 11, 17, 23, 29]) {
    while (Camp.current().challenge.number < number) Camp.win();
    // 原序号仍用于选择可备出的参考车；实际进度只经过对应的冠军赛，不隐含赢过沿途选打场。
    const expectedCrownWins = [3, 4, 5, 6, 7, 8][[5, 7, 11, 17, 23, 29].indexOf(number)];
    assert.equal(Camp.crownWins(), expectedCrownWins);
    assert(Camp.has('street'), '海选结束后未开放街头赚钱入口');
    const cars = [reference(SA, number, 0), reference(SA, number, 1)];
    let wins = 0, total = 0, repairs = 0, wonNet = 0;
    for (let i = 0; i < samples; i++) {
      const car = cars[i % 2];
      d.vehicle = V.clone(car);
      SA.Street.offers(true);
      const offer = S.arenaEntries('street').find(x => !x.lock);
      assert(offer, '当前车没有可以参加的街头赛：' + number);
      offer.start();
      const r = Battle.simulate({ p: d.vehicle, pStyle: car.arenaStyle, pAim: 0.8, e: opts.enemyVehicle,
        eAim: opts.aim, terrain: opts.terrain, seed: 209830 + number * 1000 + i, returnVehicle: true });
      const before = d.money, win = r.winner === 'p';
      S.settleBattle({ mode: 'street', opts, win, draw: r.winner === 'draw', prize: opts.prize,
        enemyName: opts.enemyName, playerVehicle: r.playerVehicle });
      let fee = 0;
      V.each(d.vehicle, cell => { fee += S.repairCost(cell); });
      const net = d.money - before - fee;
      if (win) { wins++; wonNet += net; }
      repairs += fee;
      total += net;
    }
    rows.push({ number, samples, wins, meanRepair: Math.round(repairs / samples),
      perWin: Math.round(wonNet / wins), perMatch: Math.round(total / samples) });
    assert(wins && total > 0, '含败局的街头赛平均净收益应为正：' + JSON.stringify(rows.at(-1)));
  }
  return rows;
}

if (require.main === module) console.table(run());
