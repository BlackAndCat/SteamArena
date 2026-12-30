// 工作台本机候选库与正式关卡、设计存档分别保存。
// 收藏保存原始构筑，手工编辑后清除旧战绩；只有重新实测才能恢复分数。
(() => {
  'use strict';
  const KEY = 'steam_arena_evolve_arena_v1', LIMIT = 1024 * 1024;
  const clone = value => JSON.parse(JSON.stringify(value));
  function read() {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (data.version !== 1 || data.campaignLayout !== SA.CAMPAIGN_LAYOUT || !Array.isArray(data.records)) throw new Error('进化擂台候选库格式不正确，请先导出备份');
    return data.records;
  }
  function write(records) {
    const raw = JSON.stringify({ version: 1, campaignLayout: SA.CAMPAIGN_LAYOUT, records });
    if (new TextEncoder().encode(raw).length > LIMIT) throw new Error('进化擂台候选库已超过 1 MB，请先取消不需要的收藏');
    localStorage.setItem(KEY, raw);
    window.dispatchEvent(new Event('evolve-arena-change'));
  }
  // 分享码不包含材料和改装等级，因此用完整模块清单识别同一台车。
  function key(rec) {
    const cells = rec.cells?.map(row => [...row]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    return JSON.stringify([rec.spec?.chapter, rec.spec?.stage, cells || rec.code]);
  }
  function get(id) { return read().find(row => row.id === id) || null; }
  function remember(rec, changes = {}) {
    const records = read(), existing = records.find(row => key(row.record) === key(rec));
    const row = existing || { id: crypto.randomUUID(), record: clone(rec), favorite: false, manual: false, participate: true, parentKey: key(rec) };
    Object.assign(row, changes, { updatedAt: new Date().toISOString() });
    if (!existing) records.push(row);
    // 仅清理没有收藏也没有手工保存的跳转草稿；受保护的车绝不滚动删除。
    const drafts = records.filter(item => !item.favorite && !item.manual).slice(-20);
    write(records.filter(item => item.favorite || item.manual || drafts.includes(item)));
    return row;
  }
  function update(id, changes) {
    const records = read(), row = records.find(item => item.id === id);
    if (!row) throw new Error('候选车已不存在，请从报告重新打开');
    Object.assign(row, changes, { updatedAt: new Date().toISOString() });
    write(records); return row;
  }
  function saveEdited(id, vehicle, meta) {
    const stats = SA.V.stats(vehicle);
    if (!stats.canDeploy) throw new Error((stats.problems || ['车辆不能出战']).join('；'));
    const cells = [];
    SA.V.each(vehicle, (cell, r, c, layer) => cells.push([layer === 'side' ? 1 : 0, r, c, cell.id, cell.mt || 1, cell.lv || 0]));
    const original = id ? get(id) : null;
    if (id && !original) throw new Error('候选车已不存在，请从报告重新打开');
    const spec = original?.record.spec || { chapter: meta.chapter, stage: meta.stage, terrain: meta.terrain || 'flat' };
    const name = meta.name || vehicle.name;
    const record = { name, cells, code: SA.V.encode({ ...vehicle, name }), spec, style: meta.style || 'wander',
      chassis: cells.map(row => row[3]).find(part => SA.MODULES[part]?.layer === 'chassis') || 'track',
      archiveClass: 'normal', needsEvaluation: true,
      stats: { value: stats.value, count: stats.count, hp: stats.hp, dps: stats.dps, rating: stats.rating, water: stats.water, cool: stats.cool } };
    const editedAt = new Date().toISOString();
    return original ? update(id, { record, manual: true, participate: true, editedAt }) : remember(record, { manual: true, editedAt });
  }
  SA.EvolveArena = { KEY, read, get, saveEdited };
})();
