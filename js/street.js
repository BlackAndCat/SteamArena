// 街头赛：锦标赛之外的赚钱比赛。对手是随手拼装的小角色，评分贴近玩家；每档比赛有评分上限
window.SA = window.SA || {};

SA.Street = (() => {
  const M = SA.MODULES, R = SA.Config.get('rules').street;
  const ri = (n) => Math.floor(Math.random() * n);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[ri(a.length)];
  const d = () => SA.S.d;
  const cell = (id) => ({ id, hp: M[id].hp });

  // 街头赛只能调用玩家已经解锁、且当前材料能够承受的模块。
  // 这样随机车不会提前展示后续章节的大件，也避免生成低材料无法合法存在的模块。
  const unlocked = (id, mt) => !!M[id] && SA.Camp.hasMod(id) && SA.minMt(id) <= mt && mt <= SA.maxMt(id);
  const pool = (ids, mt) => ids.filter(id => unlocked(id, mt));

  // 随手拼一台小车：底盘 2~4 格，上层向车头收拢；直射武器只装在车头前沿且全高无遮挡，
  // 抛射武器只放在顶层开阔位，装甲严禁贴到底盘/履带行。按大格（6 × 8）拼，最后换算成子格并做完整合规校验。
  function build(name, big, mt = SA.Camp.maxMat()) {
    const bg = () => Array.from({ length: R.gridRows }, () => Array(R.gridCols).fill(null));
    const v = { body: bg(), side: bg() };
    const last = R.chassisRow, c0 = R.startCol;
    const maxMt = mt;
    const chassis = pick(pool(R.chassisPool, maxMt));
    if (!chassis) return null;
    const cStep = Math.max(1, Math.ceil(SA.fp(chassis).w / 2));
    let w = (big ? R.bigWidthBase : R.smallWidthBase) + ri(R.widthRange);
    const maxCols = Math.max(cStep, R.gridCols - 1 - c0);
    w = Math.min(maxCols, Math.max(cStep, Math.floor(w / cStep) * cStep));
    for (let c = c0; c < c0 + w; c += cStep) v.body[last][c] = cell(chassis);
    const spots = [];
    const structuralRaw = pool(R.structurePool, maxMt).filter(id => SA.fp(id).h >= 2);
    const structural = structuralRaw.length ? structuralRaw : pool(R.structurePool, maxMt);
    const allWeapons = pool(R.weaponPool, maxMt);
    const directWeapons = allWeapons.filter(id => M[id]?.arc === 'low');
    const indirectWeapons = [...new Set([...pool(R.indirectPool, maxMt), ...allWeapons.filter(id => M[id]?.arc === 'high')])];
    let colStart = c0, colEnd = c0 + w - 1;
    const minDirectCol = c0 + Math.floor(w / 2);
    const levels = (big ? R.bigLevelBase : R.smallLevelBase) + ri(R.levelRange);
    for (let i = 0; i < levels && colStart <= colEnd; i++) {
      const r = last - 1 - i;
      if (r < 0) break;
      const isTop = i === levels - 1 || r === 0;
      for (let c = colStart; c <= colEnd; c++) {
        const front = c === colEnd && c >= minDirectCol;
        let id = pick(structural.length ? structural : ['armor']);
        if (front && directWeapons.length && Math.random() < R.frontWeaponChance) id = pick(directWeapons);
        else if (isTop && !front && indirectWeapons.length && Math.random() < R.indirectChance) id = pick(indirectWeapons);
        v.body[r][c] = cell(id);
        if (!SA.isWeapon(id)) spots.push([r, c]);
      }
      // 上层优先从车尾往车头收拢，保证车头始终承托直射火炮，不会把直射炮甩到车尾。
      const shrink = ri(R.narrowRange);
      if (shrink > 0 && colEnd - colStart + 1 > 1) {
        if (colStart + shrink <= colEnd) colStart += shrink;
        else colEnd = Math.max(minDirectCol, colEnd - shrink);
      }
    }
    // 必须有驾驶舱和锅炉
    if (spots.length < 2) return null;
    spots.sort(() => Math.random() - 0.5);
    const [kr, kc] = spots.pop();
    // 四人舱只在第四章后可用，早期街头车使用开局就有的 1×1 驾驶舱。
    const cockpit = unlocked('cockpit', maxMt) ? 'cockpit' : 'helmet';
    if (!unlocked(cockpit, maxMt)) return null;
    v.body[kr][kc] = cell(cockpit);
    if (!v.body.some(row => row.some(x => x && x.id === 'boiler'))) { const [br, bc] = spots.pop(); v.body[br][bc] = cell('boiler'); }
    // 偶尔加点花样：车头铲斗 / 撞角 / 侧炮（侧炮只挂在合法的 2×2 重装甲宿主上）
    if (chassis !== 'biped' && c0 + w < R.gridCols && unlocked('bucket', maxMt) && Math.random() < R.bucketChance) v.body[last][c0 + w] = cell('bucket');
    const r1 = last - 1, fr = v.body[r1].reduce((a, x, c) => (x ? c : a), -1);
    if (fr >= 0 && fr + 1 < R.gridCols && /^armor/.test(v.body[r1][fr].id) && unlocked('spike', maxMt) && Math.random() < R.spikeChance) v.body[r1][fr + 1] = cell('spike');
    const sideHosts = spots.filter(([sr, sc]) => v.body[sr][sc]?.id === 'armor_heavy');
    if (sideHosts.length && unlocked('side_cannon', maxMt) && Math.random() < R.sideCannonChance) {
      const [sr, sc] = pick(sideHosts);
      v.side[sr][sc] = cell('side_cannon');
    }
    const out = withMat(SA.V.fromBig(name, v.body, v.side), maxMt);
    // 1 行高的矮件（如中炮、小头盔）若上方没有承重件且下方空着，则顺势贴实下层甲板，避免悬空半格。
    for (let r = SA.K.ROWS - 3; r >= 0; r -= 2) {
      for (let c = 0; c < SA.K.COLS; c++) {
        const cur = out.body[r]?.[c];
        if (!cur || SA.fp(cur.id).h !== 1) continue;
        const fw = SA.fp(cur.id).w;
        const occ = SA.V.occ(out, 'body');
        let belowFree = r + 1 < SA.V.floorRow(out), aboveClear = true;
        for (let dc = 0; dc < fw && belowFree && aboveClear; dc++) {
          if (occ[r + 1]?.[c + dc]) belowFree = false;
          if (r > 0 && occ[r - 1]?.[c + dc]) aboveClear = false;
        }
        if (belowFree && aboveClear) { out.body[r + 1][c] = cur; out.body[r][c] = null; }
      }
    }
    return SA.V.checkAutoCarCompliance(out, { strictFront: true }).ok ? out : null;
  }

  const myRating = () => SA.V.stats(d().vehicle).rating;
  // 评分上限随战役放大：材料越好，同一档比赛的车也越强
  const cap = (ti) => Math.round(SA.STREET_TIERS[ti].cap * (SA.Camp.done() ? R.completedCapMultiplier : R.capMultipliers[SA.Camp.chIndex()] || 1) / R.capStep) * R.capStep;
  const baseFor = (ti) => Math.min(myRating(), cap(ti));
  // 材料依次从黄铜到以太合金 +1。以太车的维修费增长快于评分，最后两档单独提高报价。
  const prizeFor = rating => Math.round(rating * R.prizeRatingFactors[SA.Camp.maxMat() - 1] / R.prizeStep) * R.prizeStep;
  // 街头小车的材料：已解锁的最好材料，或者低一级
  const withMat = (v, mt) => { SA.V.each(v, (cell) => { if (mt > 1) { cell.mt = mt; cell.hp = SA.mod(cell).hp; } SA.fixCell(cell); }); return v; };
  const vehicleOf = (o) => withMat(SA.V.fromLayout(o.name, o.layout), o.mt || 1);

  // 为第 ti 档生成一个对手：多拼几台，取评分最接近目标的那台（不超过上限）
  function makeOffer(ti, used = []) {
    const top = cap(ti);
    const base = baseFor(ti);
    const goal = Math.min(top, base * rnd(R.goalMinimum, R.goalMaximum));
    const maxMt = SA.Camp.maxMat();
    let best = null;
    for (let k = 0; k < R.offerAttempts; k++) {
      const mt = Math.max(1, maxMt - (k % 2));
      const v = build('', goal / SA.MATS[mt].mul > R.largeRatingThreshold && k % 4 < 2, mt);
      if (!v) continue;
      withMat(v, mt);
      const s = SA.V.stats(v);
      if (!s.canDeploy || s.blocked.length || s.rating > top || !SA.V.checkAutoCarCompliance(v, { strictFront: true }).ok) continue;
      const diff = Math.abs(s.rating - goal);
      if (!best || diff < best.diff) best = { diff, v, mt, rating: s.rating };
      if (diff < goal * R.earlyStopErrorRatio) break;
    }
    if (!best) {   // 兜底使用履带，封存底盘不再参与街头赛。
      const fallbackCockpit = unlocked('cockpit', SA.Camp.maxMat()) ? 'K' : 'k';
      const fallbackWeapon = unlocked('cannon', SA.Camp.maxMat()) ? 'C' : 'M';
      const fallbackChassis = 'T';
      const fallbackRows = R.fallbackRows.map(row => row.replaceAll('{weapon}', fallbackWeapon).replaceAll('{chassis}', fallbackChassis));
      // 兜底蓝图中的每个字母都来自当前解锁池；材料不足时 fromAscii 会按 lowAlt 换成合法小炮。
      fallbackRows[3] = fallbackRows[3].replace('K', fallbackCockpit);
      const v = SA.V.fromAscii('', fallbackRows);
      best = { v, mt: 1, rating: SA.V.stats(v).rating };
    }
    const pool = SA.STREET_PILOTS.filter(p => !used.includes(p[0]));
    const [pilot, name] = pick(pool.length ? pool : SA.STREET_PILOTS);
    return {
      tier: ti, pilot, name, base, rating: best.rating, aim: +rnd(R.aimMinimum, R.aimMaximum).toFixed(2),
      prize: prizeFor(best.rating),
      layout: SA.V.layout(best.v), mt: best.mt,
      terrain: Math.random() < R.flatTerrainChance ? 'flat' : pick(SA.TERRAIN_ORDER),   // 街头赛场地随缘
    };
  }

  // 当前的街头赛邀约：玩家评分变化超过 15% 的那一档重新配对手
  function offers(force) {
    const st = d().street || (d().street = { offers: [] });
    SA.STREET_TIERS.forEach((tier, ti) => {
      const o = st.offers[ti];
      const base = baseFor(ti);
      const existing = o ? vehicleOf(o) : null;
      // 旧存档中含封存部件或不合新规（如车尾直射炮、履带挂甲）的邀约自动重建。
      if (force || !o || SA.V.hasParkedParts(existing) || !SA.V.checkAutoCarCompliance(existing, { strictFront: true }).ok || Math.abs(o.base - base) > base * R.reofferRatingChange) {
        st.offers[ti] = makeOffer(ti, st.offers.filter((x, j) => x && j !== ti).map(x => x.pilot));
      } else o.prize = prizeFor(o.rating);  // 不更换旧邀约的对手，只更新晋级后的报价。
    });
    SA.S.save();
    return st.offers;
  }

  // 打完一场，这一档换个新对手
  function consume(ti) {
    const st = d().street;
    if (!st || ti == null) return;
    st.offers[ti] = makeOffer(ti, st.offers.filter((x, j) => x && j !== ti).map(x => x.pilot));
  }

  return { offers, consume, build, cap, vehicleOf };
})();
