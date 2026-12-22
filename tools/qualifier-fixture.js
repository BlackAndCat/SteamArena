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

// 每轮必须推进，门禁变化时直接报出停住的场次，避免旧测试循环等待。
function advance(SA, count) {
  for (let i = SA.Camp.crownWins(); i < count; i++) {
    if (i === 3 && !SA.Camp.qualified()) qualify(SA);
    SA.Camp.win();
    assert.equal(SA.Camp.crownWins(), i + 1);
  }
}

module.exports = { qualify, advance };
