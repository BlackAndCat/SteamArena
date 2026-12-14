// 挑战地图直接使用游戏内容表。工作台和预演模块加载次序不同，车体与战斗参数从原记录读取。
window.SA = window.SA || {};
SA.CAMPAIGN_MAP = (() => {
  const records = { ...SA.BOSS_CARS, ...SA.Config.get('stage-cars').records };
  const chapters = SA.CAMPAIGN.map((ch, ci) => ({
    code: ch.name, name: ch.name, theme: '', days: '', clear: (ch.unlock?.feat || []).map(id => SA.FEATURES[id]).join('、'),
    unlockMods: ch.unlock?.mods || [],
    stages: ch.stages.map(({ stageRef, challenge }, si) => {
      const record = records[stageRef], gift = challenge.gift;
      const rewards = [gift, ...(challenge.extras || [])];
      const names = rewards.map(item => {
        const name = SA.uniqueByKey(item.key)?.name || SA.MODULES[item.id].name;
        return item.count === 1 ? name : name + ' ×' + item.count;
      });
      return {
        code: `${ci}-${si + 1}`, now: `${ci},${si}`, car: challenge.name, pilot: record.pilot,
        role: record.boss ? '★ Boss' : 'Boss', terrain: SA.TERRAINS[record.terrain]?.name || record.terrain,
        test: challenge.blurb, reward: names.join('、'),
        unlockMods: [...new Set([...(record.unlock?.mods || []), ...rewards.filter(item => !item.key).map(item => item.id)])],
        loot: record.uniqueLoot?.[0]?.key,
      };
    }),
  }));
  // 支线仍可选，地图沿用一基关号，游戏存档继续使用零基坐标。
  const sides = SA.SIDE_LINES.map(line => ({ id: line.id, name: line.name, sub: '',
    episodes: line.episodes.map(ep => {
      const [ci, si] = ep.open.after.split(',').map(Number);
      return { code: ep.id, name: ep.name, open: { after: `${ci}-${si + 1}` }, car: ep.vehicleName,
        pilot: ep.pilot, terrain: SA.TERRAINS[ep.terrain]?.name, test: ep.blurb, reward: (ep.rewardItems || []).map(item => SA.uniqueByKey(item.key)?.name || SA.MODULES[item.id].name).join('、') };
    }),
  }));
  return { version: '3', doc: 'config/content.json', main: { name: 'Boss 挑战', sub: '挑战' }, chapters, sides };
})();
