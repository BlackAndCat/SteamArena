/*
 * 拆分前后战斗行为基准。
 *
 * 从首季锦标赛和战役读取实际车辆，调用 SA.Battle.simulate，不复制战斗规则。
 * 每条记录保留 winner、t、reason 和 events，作为视觉/逻辑拆分后的逐局回归输入。
 *
 * 用法：
 *   node tools/split-baseline.js --write tools/out/split-baseline.json
 *   node tools/split-baseline.js --compare tools/out/split-baseline.json
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { loadGame, stageFor } = require('./evolve');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_FILE = path.join(__dirname, 'out', 'split-baseline.json');
const SEEDS = [101, 202, 303, 404];
// 战斗新增的只读根因遥测不属于拆分行为基线；基线只比较原有事件字段。
const LEGACY_EVENT_KEYS = ['fire', 'hit', 'ricochet', 'chargedHit', 'ram', 'kick', 'knock', 'terrainBlock', 'highHit', 'downhillRam', 'destroyed', 'maxHeat', 'minWater'];
function legacyEvents(events) {
  return Object.fromEntries(['p', 'e'].map(side => [side, Object.fromEntries(LEGACY_EVENT_KEYS.filter(key => events?.[side]?.[key] !== undefined).map(key => [key, events[side][key]]))]));
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  }
  return value;
}

function makeBaseline() {
  const SA = loadGame().SA;
  // 隔离新档中的前四台锦标赛车覆盖履带、四足、铲斗和侧挂。战役对手可能只有工作台记录。
  SA.S.load();
  const players = [0, 1, 2, 3].map(i => SA.S.opponent(i));
  const rows = [];
  let stageIndex = 0;
  for (let chapter = 0; chapter < SA.CAMPAIGN.length; chapter++) {
    const campaign = SA.CAMPAIGN[chapter];
    for (let stage = 0; stage < campaign.stages.length; stage++, stageIndex++) {
      const entry = stageFor(SA, chapter, stage);
      for (let playerType = 0; playerType < players.length; playerType++) {
        const player = players[playerType];
        for (let seedIndex = 0; seedIndex < SEEDS.length; seedIndex++) {
          const seed = SEEDS[seedIndex] + stageIndex * 10000 + playerType * 100 + seedIndex;
          const result = SA.Battle.simulate({
            p: player.vehicle,
            e: entry.vehicle,
            pAim: 0.8,
            eAim: Number.isFinite(entry.aim) ? entry.aim : 0.8,
            pStyle: player.style || 'wander',
            eStyle: entry.style || 'wander',
            eBoss: !!entry.boss,
            terrain: entry.terrain || 'flat',
            seed,
          });
          rows.push({
            chapter,
            stage,
            stageName: entry.name,
            playerType,
            playerName: player.name,
            seed,
            winner: result.winner,
            t: result.t,
            reason: result.reason,
            events: legacyEvents(result.events),
          });
        }
      }
    }
  }
  return stable({
    format: 1,
    seeds: SEEDS,
    campaigns: SA.CAMPAIGN.length,
    stages: stageIndex,
    players: players.map((entry) => entry.name),
    games: rows,
  });
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function main(argv) {
  const writeAt = argv.indexOf('--write');
  const compareAt = argv.indexOf('--compare');
  const writeFile = writeAt >= 0 ? path.resolve(argv[writeAt + 1] || DEFAULT_FILE) : null;
  const compareFile = compareAt >= 0 ? path.resolve(argv[compareAt + 1] || DEFAULT_FILE) : null;
  const current = makeBaseline();
  if (writeFile) {
    fs.mkdirSync(path.dirname(writeFile), { recursive: true });
    fs.writeFileSync(writeFile, `${JSON.stringify(current, null, 2)}\n`);
  }
  if (compareFile) {
    const expected = stable(readJson(compareFile));
    const actualText = JSON.stringify(current);
    const expectedText = JSON.stringify(expected);
    if (actualText !== expectedText) {
      const first = [...actualText].findIndex((char, i) => char !== expectedText[i]);
      throw new Error(`固定种子结果不一致：首个差异位置 ${first}`);
    }
    console.log(`PASS: ${current.games.length} 局与 ${compareFile} 完全一致`);
  }
  if (!writeFile && !compareFile) console.log(JSON.stringify(current, null, 2));
  if (writeFile) console.log(`已写入 ${writeFile}：${current.games.length} 局`);
  return current;
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { makeBaseline, stable, SEEDS };
