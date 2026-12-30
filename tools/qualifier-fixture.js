// 跨章节测试通过正式海选入口领取三场奖励。只替换画面层调用，保留抽签、出战序号和读写档规则。
const assert = require('node:assert/strict');

function qualify(SA) {
  const { Camp, S, Battle } = SA;
  assert.equal(Camp.crownWins(), 3);
  const start = Battle.start;
  try {
    for (let i = 0; i < 3; i++) {
      let opts;
      Battle.start = value => { opts = value; };
      S.arenaEntries('qualifier')[0].start();
      assert.equal(opts.stageKey, 'qualifier:' + i);
      const result = S.settleBattle({ mode: opts.mode, opts, win: true });
      assert.equal(result.received.length, 1);
    }
  } finally { Battle.start = start; }
  assert(Camp.qualified());
}

// 搭建跨章节存档时按正式待战签销签，突围首胜不应占用普通冠军轮次。
function clearGauntlet(SA) {
  const { Camp, S } = SA, row = Camp.mainGauntlet();
  if (!row) return;
  const before = Camp.crownWins();
  assert.equal(row.mainAfter, SA.RULES.league.camp[before - 1]);
  Camp.winGauntlet(row.field);
  assert(S.d.camp.gauntletWon[row.field]);
  assert.equal(Camp.mainGauntlet(), null);
  assert.equal(Camp.crownWins(), before);
}

// 每轮必须推进，门禁变化时直接报出停住的场次，避免旧测试循环等待。
function advance(SA, count) {
  for (let i = SA.Camp.crownWins(); i < count; i++) {
    if (i === 3 && !SA.Camp.qualified()) qualify(SA);
    clearGauntlet(SA);
    SA.Camp.win();
    assert.equal(SA.Camp.crownWins(), i + 1);
  }
  // 这些旧夹具的下一张签是普通单挑。最后一轮恰好处在章间时同样要完成突围。
  clearGauntlet(SA);
}

module.exports = { qualify, clearGauntlet, advance };
