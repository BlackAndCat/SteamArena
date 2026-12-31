// 赛事、地形、订单和战役编排的唯一内容源是 config/content.json。
window.SA = window.SA || {};
const contentConfig = SA.Config.get('content');
// 只登记本版承诺的内容表。配表拼错时在来源处报错，禁止配置键覆盖平台、规则或存档接口。
const contentTables = [
  'BOSS_FITTINGS', 'BOSS_FITTING_BASELINES', 'BOSS_CARS',
  'STARTER', 'OPPONENTS', 'TERRAINS', 'TERRAIN_ORDER', 'TERRAIN_FREE_ORDER',
  'CAMP_START', 'FEATURES', 'SIDE_ENCOUNTERS', 'SIDE_LINES', 'CAMPAIGN_LAYOUT',
  'STREET_TIERS', 'STREET_PILOTS', 'CAMPAIGN'
];
for (const key of contentTables) {
  if (!Object.hasOwn(contentConfig, key)) throw new Error('content.json 缺少 ' + key);
  SA[key] = contentConfig[key];
}
// 语言覆盖已经按原稿位置完成。在运行副本排除退役奖励，保留现役遭遇和车手顺序。
SA.SIDE_ENCOUNTERS = SA.SIDE_ENCOUNTERS.filter(x => !SA.isParkedPart(x.reward));

// 本场地、生成场地与开发样机共用相同的像素尺寸。足宽先留一大格平顶，两侧等分，
// 单侧取能放下的最长整子格，最多五格。小于标准尺寸的自定义丘也不能把两坡交叉。
SA.slopeRun = function (width) {
  const cell = SA.K.CELL;
  return Math.min(width / 2, cell * Math.max(1, Math.min(5, Math.floor(width / (2 * cell)) - 1)));
};
// 从较近的坡脚量水平进度。统一用一条直线接平地和顶台，普通坡和陡坡只差高差。
// 保留原中心、足宽与标高，破坏层仍可由同一份 hills 定位支撑与矿渣。
SA.hillHeight = function ({ x, w, h }, worldX) {
  const inset = w / 2 - Math.abs(worldX - x);
  return inset <= 0 ? 0 : h * Math.min(1, inset / SA.slopeRun(w));
};

// 展览室确认的新构筑共用正式内容表。支线没有作者关卡覆盖层，在运行副本换车，奖励和剧情仍取原场次。
for (const line of SA.SIDE_LINES) for (const ep of line.episodes) {
  if (SA.BOSS_FITTINGS[ep.id]) ep.cells = SA.BOSS_FITTINGS[ep.id];
}
// 换装关卡的纪念件沿用该车的现役模块和材料。只登记这件实物的身份，普通同类件仍可照常买卖。
const TROPHY_LOOKS = { 'trophy:garden.1': 'patrol' };
SA.CHALLENGE_TROPHIES = new Map([
  ...SA.CAMPAIGN.flatMap(ch => ch.stages.map(st => st.challenge?.gift)),
  ...SA.SIDE_LINES.flatMap(line => line.episodes.flatMap(ep => ep.rewardItems)),
].filter(item => item?.key?.startsWith('trophy:')).map(item => [
  item.key,
  { ...item, ...(TROPHY_LOOKS[item.key] ? { look: TROPHY_LOOKS[item.key] } : {}), once: true, source: 'challenge' },
]));
// JSON 条件只描述数据来源和比较方式；订单的公开 req 接口仍返回函数。
function orderCondition([kind, field, limit]) {
  if (kind === 'byId') return stats => stats.byId[field] || 0;
  if (kind === 'field') return stats => stats[field];
  if (kind === 'lte') return stats => stats[field] <= limit ? 1 : 0;
  if (kind === 'gte') return stats => stats[field] >= limit ? 1 : 0;
  throw new Error('未知订单条件：' + kind);
}
SA.ORDERS = contentConfig.ORDERS
  .filter(order => !order.req.some(([, [kind, id]]) => kind === 'byId' && SA.isParkedPart(id)))
  .map(order => ({ ...order, req: order.req.map(([label, condition, threshold]) => [label, orderCondition(condition), threshold]) }));
