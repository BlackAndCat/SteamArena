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
    if (!v.body.some(row => row.some(x => x && /^boiler/.test(x.id)))) {
      const boiler = unlocked('boiler', maxMt) ? 'boiler' : 'boiler_s';
      if (!unlocked(boiler, maxMt)) return null;
      const [br, bc] = spots.pop(); v.body[br][bc] = cell(boiler);
    }
    // 偶尔加点花样：车头铲斗 / 撞角 / 侧炮（侧炮只挂在合法的 2×2 重装甲宿主上）
    if (chassis !== 'biped' && c0 + w < R.gridCols && unlocked('bucket', maxMt) && Math.random() < R.bucketChance) v.body[last][c0 + w] = cell('bucket');
    const r1 = last - 1, fr = v.body[r1].reduce((a, x, c) => (x ? c : a), -1);
    if (fr >= 0 && fr + 1 < R.gridCols && /^armor/.test(v.body[r1][fr].id) && unlocked('spike', maxMt) && Math.random() < R.spikeChance) v.body[r1][fr + 1] = cell('spike');
    const sideHosts = spots.filter(([sr, sc]) => v.body[sr][sc]?.id === 'armor_heavy');
    if (sideHosts.length && unlocked('side_cannon', maxMt) && Math.random() < R.sideCannonChance) {
      const [sr, sc] = pick(sideHosts);
      v.side[sr][sc] = cell('side_cannon');
    }
    const out = withMat(SA.V.fromStreetGrid(name, v.body, v.side), maxMt);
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
  // 邀约保存装配与统一材料。损坏的图纸只作废对应签位，不影响其他对手和正式车辆。
  function withMat(vehicle, material) {
    if (!vehicle) return null;
    SA.V.each(vehicle, cell => {
      if (material > 1) {
        cell.mt = material;
        cell.hp = SA.mod(cell).hp;
      }
      SA.fixCell(cell);
    });
    return vehicle;
  }

  function vehicleOf(offer) {
    if (!offer || !Number.isInteger(offer.mt) || offer.mt < 1 || offer.mt > SA.MAT_MAX) return null;
    return withMat(SA.V.fromLayout(offer.name, offer.layout), offer.mt);
  }

  // 能出战不代表能进攻。无炮的铲斗、撞角车只要还能行驶，仍是合法街头对手。
  const canAttack = s => s.weapons > 0 || (s.rams > 0 && s.topSpeed > 0 && s.power > 0);
  // 再次使用邀约前按当前商店与材料范围校验。
  function available(v) {
    let ok = true;
    SA.V.each(v, c => { if (!unlocked(c.id, c.mt || 1) || (c.mt || 1) > SA.Camp.maxMat()) ok = false; });
    return ok;
  }

  // 为第 ti 档生成一个对手：多拼几台，取评分最接近目标的那台（不超过上限）
  function makeOffer(ti, used = []) {
    const top = cap(ti);
    const base = baseFor(ti);
    const goal = Math.min(top, base * rnd(R.goalMinimum, R.goalMaximum));
    const maxMt = SA.Camp.maxMat();
    // 大锅炉尚未开放时，大格车反复拼装也不合规。小武器从初始车的真实支撑和炮位出发。
    const early = !unlocked('boiler', maxMt);
    const earlyWeapons = early ? pool(['mg_s', 'cannon_s', 'mortar_s'], 1) : [];
    let best = null;
    for (let k = 0; k < (early ? Math.min(3, R.offerAttempts) : R.offerAttempts); k++) {
      const mt = early ? 1 : Math.max(1, maxMt - (k % 2));
      let v;
      if (early) {
        if (!earlyWeapons.length) break;
        v = SA.S.starterVehicle();
        v.body[8][8] = SA.newCell(pick(earlyWeapons), 1);
        if (goal >= 100 && ['track', 'tank_tall', 'tank_s'].every(id => unlocked(id, 1))) {
          v.body[10][5] = SA.newCell('track', 1);
          v.body[8][6] = SA.newCell('tank_tall', 1);
          v.body[9][5] = SA.newCell('tank_s', 1);
        }
      } else v = build('', goal / SA.MATS[mt].mul > R.largeRatingThreshold && k % 4 < 2, mt);
      if (!v) continue;
      withMat(v, mt);
      const s = SA.V.stats(v);
      if (!s.canDeploy || s.blocked.length || !canAttack(s) || s.rating > top || !SA.V.checkAutoCarCompliance(v, { strictFront: true }).ok) continue;
      const diff = Math.abs(s.rating - goal);
      if (!best || diff < best.diff) best = { diff, v, mt, rating: s.rating };
      if (early || diff < goal * R.earlyStopErrorRatio) break;
    }
    if (!best) {
      // 初始机枪车有独立副本、无遮挡枪口和完整动力，最低档限分也能容纳；不借用玩家改装。
      const v = SA.S.starterVehicle();
      best = { v, mt: 1, rating: SA.V.stats(v).rating };
    }
    const pilots = SA.STREET_PILOTS.filter(p => !used.includes(p[0]));
    const [pilot, name] = pick(pilots.length ? pilots : SA.STREET_PILOTS);
    return {
      tier: ti, pilot, name, base, rating: best.rating, aim: +rnd(R.aimMinimum, R.aimMaximum).toFixed(2),
      prize: prizeFor(best.rating),
      layout: SA.V.layout(best.v), mt: best.mt,
      terrain: Math.random() < R.flatTerrainChance ? 'flat' : pick(SA.TERRAIN_ORDER),   // 街头赛场地随缘
    };
  }

  function validOffer(offer, index) {
    const vehicle = vehicleOf(offer);
    if (!vehicle || SA.V.hasParkedParts(vehicle)) return false;
    const stats = SA.V.stats(vehicle);
    if (!stats.canDeploy || stats.blocked.length || !canAttack(stats)) return false;
    if (stats.rating > cap(index) || !available(vehicle)) return false;
    if (!SA.V.checkAutoCarCompliance(vehicle, { strictFront: true }).ok) return false;
    const base = baseFor(index);
    return Math.abs(offer.base - base) <= base * R.reofferRatingChange;
  }

  // 当前的街头赛邀约：玩家评分变化超过 15% 的那一档重新配对手
  function offers(force, { preview = false } = {}) {
    // 友谊赛只借用邀约。替换失效车辆和更新报价都在副本中进行，不改正式街头赛的名单。
    const st = preview ? { offers: (d().street?.offers || []).map(o => o && { ...o }) }
      : d().street || (d().street = { offers: [] });
    SA.STREET_TIERS.forEach((tier, index) => {
      const offer = st.offers[index];
      if (force || !validOffer(offer, index)) {
        const pilots = st.offers.filter((row, other) => row && other !== index).map(row => row.pilot);
        st.offers[index] = makeOffer(index, pilots);
        return;
      }
      offer.prize = prizeFor(offer.rating);
    });
    if (!preview) SA.S.save();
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
