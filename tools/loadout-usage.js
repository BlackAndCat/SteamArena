// 正式对手按固定站位统计。序战复用末战，锦标赛按首赛季取一次，不把随机对手或后台试装混进来。
SA.LoadoutUsage = (() => {
  // 后台读取关卡工作台的合并结果，离线检查传入正式战役入口。两端都从库表起算，以便保留零出场的模块。
  function report(stageData) {
    const rows = SA.MODULE_ORDER.filter(id => !SA.MODULES[id].retired && !SA.isParkedPart(id)).map(id => ({
      // 布雷器自动投放，不进入手操炮组，但在武器利用率中仍算一类。
      id, name: SA.MODULES[id].name, weapon: !!(SA.isWeapon(id) || SA.isRam(id) || SA.MODULES[id].mineDamage),
      exclusive: !!SA.MODULES[id].unique, main: 0, side: 0, tour: 0, count: 0, pieces: 0, where: [],
    }));
    const byId = new Map(rows.map(row => [row.id, row]));
    const result = { total: 0, main: 0, side: 0, tour: 0, rows };
    // 每个锚点算一件。多格部件、不同材质、强化等级和外观都不另立型号。
    function add(group, label, vehicle) {
      const seen = new Set();
      result[group]++;
      result.total++;
      SA.V.each(vehicle, cell => {
        const row = byId.get(cell.id);
        if (!row) return;
        row.pieces++;
        if (seen.has(cell.id)) return;
        seen.add(cell.id);
        row.count++;
        row[group]++;
        row.where.push(label);
      });
    }
    SA.CAMPAIGN.forEach((ch, ci) => ch.stages.forEach((base, si) => {
      if (base.unfinished) return;
      const st = stageData(ci, si);
      if (st?.vehicle) add('main', `主线 ${st.challenge?.number || st.stageRef} · ${st.name}`, st.vehicle);
    }));
    for (const line of SA.SIDE_LINES) line.episodes.forEach((ep, i) => {
      if (!ep.unfinished && ep.cells?.length) add('side', `${line.name} ${i + 1} · ${ep.name}`, SA.StageCars.vehicle(ep, ep.name));
    });
    const mt = Math.min(SA.MAT_MAX, SA.Config.get('rules').tournament.materialSeasonOffset + 1);
    SA.OPPONENTS.forEach((o, i) => add('tour', `锦标赛 ${i + 1} · ${o.name}`, SA.V.fromAscii(o.name, o.rows, o.sides, mt)));
    for (const row of rows) row.rate = Math.round(1000 * row.count / result.total) / 10;
    return result;
  }
  return { report };
})();
