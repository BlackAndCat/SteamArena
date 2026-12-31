/**
 * 只读核对候选页的原始记录、预览和草稿交接。运行 node tools/candidate-catalog-check.js。
 * 历史战报仅核实当时的结果，不按新规则重算胜率。当前装车差异独立列出，不写关卡或候选文件。
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const { loadGame } = require('./game-runtime');
const workbench = require('./workbench-session');

const { SA } = loadGame();
const root = path.resolve(__dirname, '../artifacts/ai-vehicles');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const references = new Map();
const summary = { stages: 0, candidates: 0, previews: 0, tested: 0, drafts: 0, formalGames: 0, crossGames: 0,
  currentRules: { cannotDeploy: [], unknownStyle: [], uniqueAdded: [], materialChanged: [] } };

/** 保留实际页面的取数、选择、换章和发往工作台的逻辑，仅用内存代替浏览器界面与会话。 */
async function openCatalog(storage) {
  const nodes = new Map();
  const location = {};
  function element(id) {
    if (!nodes.has(id)) nodes.set(id, {
      textContent: '', listeners: {},
      addEventListener(type, callback) { this.listeners[type] = callback; },
    });
    return nodes.get(id);
  }
  const page = {
    window: { SA }, location, document: { getElementById: element },
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    fetch: async (url, options) => {
      assert.equal(options?.method || 'GET', 'GET', '候选页不得提交写入请求');
      return { ok: true, json: async () => read(path.resolve(__dirname, url)) };
    },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'ai-designs.js'), 'utf8'), page);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(element('load-error').textContent, '');
  function click(id, dataset) {
    element(id).listeners.click({ target: { closest: () => ({ dataset }) } });
  }
  return { element, click, location };
}

/** 两个入口必须交出相同的原始部件、策略和奖励提案，原关卡枪法不随候选覆盖。 */
function checkHandoff(page, storage, stage, car) {
  page.click('candidate-grid', { id: car.id });
  assert.equal(page.element('stage-link').disabled, false, car.id);
  assert.ok(page.element('candidate-details').innerHTML.includes(car.id), car.id);
  const key = stage.stageId.replace(':', ',');
  const expected = { key, name: car.name, cells: car.cells, code: null, style: car.style, source: car.source, candidateId: car.id };
  if (stage.rewardPlan) expected.rewardPlan = stage.rewardPlan;
  for (const id of ['open-workbench', 'stage-link']) {
    storage.delete('steam_arena_stage_swap');
    page.location.href = '';
    page.click(id);
    assert.deepEqual(JSON.parse(storage.get('steam_arena_stage_swap')), expected, car.id);
    assert.equal(page.location.href, `console.html#/stage/${key}/build`);
  }
}

/** 检查正式工作台的完整种子往返。当前模块规则可补全默认外观及唯一身份，不能吞掉原有部件和改造。 */
function checkImport(car) {
  const vehicle = workbench.parseVehicle(JSON.stringify(car.cells), car.name, SA);
  const exported = workbench.exportVehicle(vehicle, SA);
  const restored = workbench.parseVehicle(exported, car.name, SA);
  assert.equal(workbench.exportVehicle(restored, SA), exported, car.id);
  const cells = JSON.parse(exported).cells;
  assert.equal(cells.length, car.cells.length, car.id);
  const changes = summary.currentRules;
  const stats = SA.V.stats(vehicle, { deferHeat: true });
  if (!stats.canDeploy) changes.cannotDeploy.push({ id: car.id, problems: stats.problems });
  if (!SA.AI_STYLES.some(style => style.id === car.style)) changes.unknownStyle.push({ id: car.id, style: car.style });
  for (const [layer, row, col, id, material, level, extra] of car.cells) {
    const cell = cells.find(([side, r, c]) => side === layer && r === row && c === col);
    assert.ok(cell, car.id);
    const [, , , moduleId, actualMaterial, actualLevel, variant] = cell;
    assert.equal(moduleId, id, car.id);
    assert.equal(actualLevel, level, car.id);
    if (extra?.look) assert.equal(variant?.look, extra.look, car.id);
    const rule = SA.uniqueRule({ id, ...extra });
    assert.equal(variant?.unique, extra?.unique || rule?.key, car.id);
    if (variant?.unique && !extra?.unique) changes.uniqueAdded.push(car.id);
    if (material !== actualMaterial) {
      assert.equal(actualMaterial, rule?.mt, car.id);
      changes.materialChanged.push({ id: car.id, module: id, from: material, to: actualMaterial });
    }
  }
}

/** 战报按关缓存，核对当前候选、实际对手、种子换边及逐局胜平负。 */
function checkBattle(dir, reports, car, test) {
  assert.equal(test.candidateFingerprint, car.fingerprint, car.id);
  assert.ok(references.has(test.referenceId), car.id);
  assert.equal(references.get(test.referenceId), test.referenceFingerprint, car.id);
  if (!reports.has(test.resultFile)) reports.set(test.resultFile, read(path.join(dir, test.resultFile)));
  const record = reports.get(test.resultFile).candidates.find(row => row.id === car.id);
  const result = record.battleTests;
  assert.equal(record.fingerprint, car.fingerprint, car.id);
  for (const field of ['referenceId', 'referenceFingerprint', 'candidateFingerprint', 'style', 'seedBase', 'games',
    'wins', 'draws', 'losses', 'winRate']) {
    assert.equal(result[field], test[field], car.id + ' ' + field);
  }
  assert.equal(result.rows.length, test.games, car.id);
  let wins = 0;
  let draws = 0;
  for (const [index, row] of result.rows.entries()) {
    assert.equal(row.seed, test.seedBase + Math.floor(index / 2), car.id);
    assert.equal(row.candidateSide, index % 2 === 0 ? 'p' : 'e', car.id);
    const winner = row.result.winner;
    assert.ok(['p', 'e', 'draw'].includes(winner), car.id);
    let outcome = 'loss';
    if (winner === 'draw') {
      outcome = 'draw';
      draws++;
    } else if (winner === row.candidateSide) {
      outcome = 'win';
      wins++;
    }
    assert.equal(row.outcome, outcome, car.id);
  }
  assert.equal(test.wins, wins, car.id);
  assert.equal(test.draws, draws, car.id);
  assert.equal(test.losses, test.games - wins - draws, car.id);
  assert.equal(test.winRate, (wins + draws / 2) / test.games, car.id);
}

/** 每章六关，每关五台。草稿可以没有战报，实际显示的战报和原图必须回指同一套部件。 */
async function main() {
  const storage = new Map();
  const page = await openCatalog(storage);
  const manual = read(path.join(root, 'chapter-2/references/manual-cars.json'));
  for (const car of manual.candidates) references.set(car.id, hash(JSON.stringify(car.cells)));
  const lastSelection = new Map();
  for (const chapter of [2, 3, 4, 5]) {
    page.click('chapter-tabs', { chapter });
    const dir = path.join(root, 'chapter-' + chapter);
    const previews = path.join(dir, 'previews');
    const manifests = fs.readdirSync(previews).filter(file => file.endsWith('-render.json'))
      .flatMap(file => read(path.join(previews, file)));
    for (let index = 0; index < 6; index++) {
      page.click('stage-tabs', { stage: index });
      const stage = read(path.join(dir, `ch${chapter}-0${index + 1}-candidates.json`));
      assert.equal(stage.stageId, `${chapter}:${index}`);
      assert.equal(stage.candidates.length, 5, stage.stageId);
      if (stage.temporaryReferenceId) assert.ok(stage.candidates.some(car => car.id === stage.temporaryReferenceId));
      const reports = new Map();
      summary.stages++;
      for (const car of stage.candidates) {
        // 现役车的历史对手仍需核对指纹，只复验在役候选本身。
        if (car.cells.some(([, , , id, , , attrs]) => SA.isParkedPart({ ...attrs, id }))) {
          references.set(car.id, car.fingerprint);
          continue;
        }
        assert.equal(car.stageId, stage.stageId, car.id);
        assert.equal(car.source, 'ai-generated', car.id);
        assert.ok(!references.has(car.id), car.id);
        assert.ok(car.budget > 0 && car.budget <= stage.spec.budget, car.id);
        assert.equal(hash(JSON.stringify(car.cells)), car.fingerprint, car.id);
        references.set(car.id, car.fingerprint);
        const png = hash(fs.readFileSync(path.join(dir, car.preview)));
        assert.ok(manifests.some(item => item.id === car.id && item.cellsFingerprint === car.fingerprint &&
          item.pngFingerprint === png), car.id);
        summary.previews++;
        checkHandoff(page, storage, stage, car);
        checkImport(car);
        if (car.battleTests) {
          checkBattle(dir, reports, car, car.battleTests);
          summary.formalGames += car.battleTests.games;
          summary.tested++;
        } else {
          assert.equal(stage.status, 'draft', car.id);
          summary.drafts++;
        }
        for (const cross of car.crossTests || []) {
          checkBattle(dir, reports, car, cross);
          summary.crossGames += cross.games;
        }
        lastSelection.set(chapter, car.id);
        summary.candidates++;
      }
    }
  }
  const reopened = await openCatalog(storage);
  assert.ok(reopened.element('candidate-details').innerHTML.includes(lastSelection.get(5)), '重新打开后未恢复候选选择');
  for (const [chapter, selected] of lastSelection) {
    reopened.click('chapter-tabs', { chapter });
    assert.ok(reopened.element('candidate-details').innerHTML.includes(selected), '章节选择互相覆盖');
  }
  console.log(JSON.stringify(summary, null, 2));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
