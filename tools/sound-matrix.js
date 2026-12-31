// node tools/sound-matrix.js > <仓外路径>。只在内存档触发真实声音分派，输出 JSON；不建声卡、不解码、不改配置。
// 矩阵是单个通知在资源就绪时能走到的分支，不把可能的接触当作物理实测，不把命中数当作应重放的爆源数。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { loadGame } = require('./game-runtime');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const unique = items => [...new Set(items)].sort();

// 两个实例分开加载声音库，避免将本机参考库混到发行侧。用真实事件函数，不过声卡和网络。
function probe(release) {
  const { context, SA } = loadGame();
  SA.S.load({ preview: true });
  SA.RELEASE = release;
  const idle = () => {};
  SA.go = idle;
  let ms = 0;
  context.performance = { now: () => ms };
  context.setInterval = () => 1;
  context.clearInterval = idle;
  context.Math = Object.assign(Object.create(Math), { random: () => 0.6 });
  for (const file of ['war-audio', 'audio', 'battle-audio'])
    vm.runInContext(read('js/' + file + '.js'), context, { filename: file });
  const audio = SA.Audio, bank = audio.BANK, calls = [], details = [], assets = {};
  for (const [key, spec] of Object.entries(bank)) {
    if (spec.bus === 'score') continue;
    const files = spec.synth || key === 'workshop.meow' ? [] :
      Array.from({ length: spec.n }, (_, i) => 'audio/' + audio.file(key, i));
    const missing = files.filter(f => !fs.existsSync(path.join(root, f)));
    assets[key] = { files, missing, vol: spec.vol, bus: spec.bus, synth: spec.synth, n: spec.n };
  }
  const take = (name, options) => {
    assert(bank[name], '未注册的声音 ' + name);
    calls.push(name);
    const { vol = 1, lp = 0, pitch = 1, space = 0, stand, priority, tailOf } = options || {};
    const part = { name, vol, lp, pitch, space, stand: !!stand, priority, tailOf: tailOf?.name };
    details.push(part);
    return part;
  };
  Object.assign(audio, {
    ready: name => !!assets[name] && !assets[name].missing.length,
    play: take, loop: (name, key, options) => take(name, options),
    prime: idle, load: idle, stop: idle, setLoop: idle, stopEffects: idle, duck: idle,
    terrainMusic: idle, campaignMusic: idle, victoryMix: idle,
  });
  for (const key of ['steamWhistle', 'alarmBell', 'railDraft', 'subBoom']) audio[key] = () => calls.push('@' + key);
  const enemyVehicle = SA.Camp.stage(0, 0).vehicle;
  let b, audioView;
  function start(terrain, mode = 'campaign', scene = 'qual') {
    audioView?.dispose();
    b = SA.Battle.startState({ mode, terrain, enemyVehicle });
    b.intro = null;
    audioView = SA.BattleAudio.make({ getB: () => b, scene });
    return b;
  }
  // 各行错开同名限流窗口。一个事件内的合并、静音、分层和回退仍由正式函数决定。
  function event(type, payload) {
    calls.length = details.length = 0;
    ms += 2000;
    b.t += 2;
    if (type === 'vent') audioView.vent();
    else if (type === 'harpoon' || type === 'cue') audioView[type](payload, b.p.pivX);
    else audioView.event(type, { p: true, x: b.p.pivX, ...payload });
    return calls.join('+');
  }
  function tick(n) {
    calls.length = details.length = 0;
    for (let i = 0; i < n; i++) {
      ms += 1000 / 60;
      b.t += 1 / 60;
      audioView.tick(1 / 60);
    }
    return unique(calls);
  }
  start('pithead');
  return { SA, assets, event, start, tick, details };
}

const shipped = probe(true), local = probe(false), { SA } = shipped;
const rows = [];
// 状态针对这一层。能复用原录音和需要补做另一个动作可以同时成立，故拆成独立行。
const reuse = '复用候选', change = '必换或重验', need = '缺专层', skip = '刻意不叠声';
const add = (unit, action, status, source, next, target = '') =>
  rows.push({ unit, target, action, status, evidence: source.shipped == null ? '动作清点' : '分派实测', ...source, next });
const event = (type, d) => ({ shipped: shipped.event(type, d), local: local.event(type, d) });
const modules = [], weapons = [], contact = [], tiers = [];
for (const [id, m] of Object.entries(SA.MODULES)) {
  if (!SA.isActivePart(id)) continue;
  const materials = [];
  for (let mt = SA.minMt(id); mt <= SA.maxMt(id); mt++) {
    assert.equal(SA.materialId(id, mt), id);
    const material = SA.MATS[mt].key;
    const { hp, armor } = SA.mod(id, mt);
    tiers.push({ id, mt, material, hp, armor });
    materials.push(material);
  }
  modules.push({ id, category: m.cat, layer: m.layer, materials });
  if (m.cat === 'firepower') weapons.push(id);
  if (m.cat === 'ram') contact.push(id);
}

// 每个合法档和每种武器分别探测，不把六档材料补写成规则没有发出的六种声音。
// 当前通道只传目标部件，输出按同一路由合并，保留全部材料键、武器键和实际检测次数。
const collisions = new Map();
for (const { id, material } of tiers) {
  for (const w of weapons) {
    // 布雷的实物接触没有飞行弹，单列在布放与爆破中。
    const m = SA.MODULES[w];
    if (!m.proj) continue;
    const hit = event('impact', { id, w, car: true, big: m.proj === 'shell', damage: 12, armor: 'stop' });
    const key = [id, hit.shipped, hit.local].join('|');
    if (!collisions.has(key)) collisions.set(key, { id, weapons: new Set(), materials: new Set(), hit, count: 0 });
    const row = collisions.get(key);
    row.weapons.add(w); row.materials.add(material); row.count++;
  }
}
for (const row of collisions.values()) {
  const keys = [...row.weapons], mats = [...row.materials];
  assert.equal(keys.length * mats.length, row.count, '分组跨过不存在的组合');
  const jet = keys.some(k => k === 'flamer' || k === 'steamjet');
  add(keys.join('|'), '直击分派', jet ? change : reuse, { ...row.hit, count: row.count, materials: mats },
    jet ? '旧喷流混合实录与程序声，分开复验贴甲和贴地' : '沿用接触，不按材料档位重复造声', row.id);
}
for (const { id, layer, materials } of modules) {
  for (const detached of [false, true])
    add(id, detached ? '失撑' : '击碎', reuse, { ...event('break', { id, layer, detached }), materials },
      detached ? '脱落和触地分开' : '同一材质合并破裂');
}
for (const id of weapons) {
  const m = SA.MODULES[id];
  const replacement = ['flamer','steamjet','cannon_s'].includes(id);
  if (id === 'mine_layer') continue;
  add(id, '击发', replacement ? change : reuse, event('fire', { id, shell: m.proj === 'shell' }),
    replacement ? '已核旧分层，按现用射速与制退复验' : '保留出膛，回座取真实动作另验');
  if (m.proj === 'shell' || m.proj === 'bullet') {
    const glance = event('ricochet', { w: id, id: 'armor' });
    add(id, '跳弹', glance.shipped ? reuse : need, glance, '仅测通知分支，跳弹不引爆');
    add(id, '后件穿透', reuse, event('hit', { id: 'plate', source: 'through', sourceId: id }), '短促穿板');
    add(id, '落空', m.proj === 'shell' ? reuse : skip, event('impact', { w: id, big: m.proj === 'shell' }), '地面按实落点取声');
  }
}
for (const id of ['body', ...contact]) {
  for (const force of [0.15, 0.85])
    add(id, force < 0.2 ? '轻碰' : '重撞', reuse, event('ram', { kinds: [id], speed: force * 80, force,
      punch: !!SA.MODULES[id]?.punch }), '钢板接触与车身分量分开，撞击低频只能作辅助');
}


// 从实建地形采集表层、断面、支撑、掩体与机关。额外跑道沿用全地形比稿的试驾集合。
const extra = ['quarry','ridge','short','wide','original','notch','deep','spur','basin','wall',
  'lane-dirt','lane-grass','lane-mud','lane-stone','lane-snow','lane-ice','lane-marsh'];
const maps = [], stock = new Set();
const generated = ['snow','mud','bridge','tunnel','highland','dual_highland','mixed'].map(g => ({ generated:g, seed:1 }));
for (const field of [...Object.keys(SA.TERRAINS), ...extra, ...generated]) {
  const t = shipped.start(field).ter, id = t.id;
  local.start(field);
  const skin = new Set((t?.def?.materials || []).map(s => s[2]));
  // 逐像素旧场没有 x0，直接从零采样，以免漏掉积雪、泥带和原石桥。
  const left = t.x0 ?? 0;
  for (let x = left; x < left + t.len; x++) {
    const s = SA.TerrainDamage.material(t, x);
    if (s) skin.add(s);
  }
  const solids = [...t?.solids || [], ...t?.crates || [], ...t?.rocks || [], ...t?.def?.beds || [],
    ...t?.damage?.spans || [], ...t?.damage?.posts || []];
  const covers = unique(solids.map(p => p.kind || p.role).filter(Boolean));
  const data = { id, surfaces: unique(skin), covers, ambient: shipped.tick(1), local: local.tick(1) };
  maps.push(data);
  for (const key of [...skin, ...covers]) stock.add(key);
  add(id, '环境起步', data.ambient.some(k => k.startsWith('terrain.')) ? change : reuse,
    { shipped: data.ambient.join('+'), local: data.local.join('+') }, '实际地形与大赛场底声对比，首步不含后续动态机关');
}
// 只测试分派接口，某些固体没有中间耐久状态。材质和事件搭配是否存在须查上面的逐图实物。
for (const scene of ['rural','forge','alley','suburb','wild','qual','waste']) {
  shipped.start('flat','campaign',scene); local.start('flat','campaign',scene);
  const bed = shipped.tick(1).join('+');
  add(scene, '场景底声', bed ? reuse : skip, { shipped:bed, local:local.tick(1).join('+') },
    '只切场景，平地战役首步无持续声不等于后续没有观众反应');
}
for (const env of ['pithead', 'flat']) {
  shipped.start(env); local.start(env);
  for (const kind of unique([...stock, 'glass','girder','pier','steel','deck','gate','ram','metal','timber','water',
    'tar','deep','slag','ledge','wall','land','wreck','stone','wood','ice'])) {
    for (const [type, action] of [['contact','接触'],['terrainDamage','chip'],['terrainDamage','strain'],
      ['terrainDamage','fracture'],['terrainDamage','collapse'],['terrain','loose'],['terrain','fall'],['terrain','break']]) {
      const route = event(type, { action, kind, speed: 94, mass: 4, stage: 2, damage: 15 });
      const synth = route.shipped.includes('terrain.');
      add(kind, type + '/' + action, synth ? change : reuse, route,
        synth ? '换实录材质层，保留承重相位' : '保留短声，按实物验证', env);
    }
  }
}
for (const id of Object.keys(SA.BattleMobs.types)) {
  const special = id === 'flank_spider', pot = id === 'cauldron';
  const mob = (action, d = {}) => event('mob', { action, kind: id, ...d });
  add(id, '弹击', reuse, mob('hit', { cause: 'bullet', deflect: pot }),
    pot ? '锅沿挡弹保留擦响，锅身另听钢甲实录' : '按实物复用短击');
  add(id, '击毁', special ? change : reuse, mob('death', { cause: special ? 'detonate' : 'bullet' }),
    special ? '贴地气爆与机壳散落需分开' : '同一时刻只分解一次');
  if (!['gyro_drone','paratroop_pod','cauldron'].includes(id))
    add(id, '碾压', reuse, mob('death', { cause: 'crush' }), '按车速和群体密度留间隔');
  if (pot) {
    add(id, '锅身中弹', reuse, mob('hit', { cause:'bullet' }), '现为轻金属，复用实录击钢作对照');
    add(id, '锅口殉爆', reuse, mob('death', { cause: 'rim', critical: true }), '保留实际锅口起爆');
    add(id, '抵车', need, {}, '只在真实接触开始复用钢板轻撞，带血退出保持无声');
  }
  for (const style of ({soldier:['soldier'], crawler:['crawler'], sentry:['sentry'], mortar_cart:['mortar'],
    steam_imp:['steamjet'], gyro_drone:['strafe','drop']})[id] || [])
    add(id, style, style === 'drop' ? need : reuse, mob('fire', { style }), '对准真实射击或投放');
  for (const action of ({supply_cart:['cool'], sapper_hound:['lay','mine'], flank_spider:['warn'],
    gyro_drone:['crash'], paratroop_pod:['land','crash']})[id] || [])
    add(id, action, action === 'land' ? need : reuse, mob(action), '投放、坠地和空中击毁分开');
  add(id, '脱落件触地或入水', need, {}, '按首件真实接触，密集轻片合并，不在离车时预响');
}

// 对照 92 像素/秒、60 个真实分派步。在战役中非履带车的行驶距离会被履带分支清空。
// 这里只指定底盘路由与速度，不能用这项探针认定某只脚已经接地。
const chassis = modules.filter(m => m.layer === 'chassis').map(m => m.id);
const variants = [...SA.TRACK_VARIANTS, ...SA.LEG_VARIANTS].map(({ key, id, mt }) => ({ key, id, mt }));
for (const mode of ['campaign','friendly']) for (const id of chassis) {
  function travel(p) {
    const b = p.start('spur', mode);
    b.p.chassisId = id;
    b.p.vx = 92;
    return p.tick(60).join('+');
  }
  add(id, '坡上行驶', id === 'track' ? reuse : change,
    { shipped: travel(shipped), local: travel(local), variants: variants.filter(v => v.id === id).map(v => v.key) },
    id === 'track' ? '履带节拍与负载' : '按脚掌承重、推石、滑移、断节与落稳区分，不按总里程打点', mode);
}


// 剩余真实通知与当前没有独立通道的动作分开。后一组不虚构事件或预设游戏中应同时出现的声部。
for (const p of [shipped, local]) p.start('pithead');
for (const [type, actions] of Object.entries({
  turn: ['engage','pivot','lock'], steam: ['jet','shell','thrust','spill','flash'],
  gauntlet: ['battery','quiet','arrive','whistle'], harpoon: ['attach','snap','return'],
  terrain: ['steam','whistle'], terrainDamage: ['dig','sink','gas','steam'],
})) for (const action of actions) {
  const route = event(type, type === 'harpoon' ? action : { action, phase: action, kind: 'iron', strength: 1, boss: true });
  add(type, action, action === 'dig' ? skip : /@|terrain\./.test(route.shipped) ? change : reuse,
    route, action === 'dig' ? '复用该发落点' : '跟随实际动作，不随按键预响');
}
for (const [unit, type, d, next] of [
  ['vent','vent',null,'泄压'], ['near','nearMiss',{clearance:4},'近失掠过'], ['debris','land',{ w:64, h:64 },'重件落地'],
  ['debris','land',{ w:8, h:8 },'轻件落地'], ['wreck','flatten',{},'压平旧架'],
  ['hull','pierce',{ broken:true },'连续穿板'], ['armor','hit',{ source:'splash', damage:8 },'溅射轻片'],
  ['mine_layer','particles',{ boom:{ x:0, n:16 } },'触雷爆心'], ['module','particles',{ boom:{ x:0, n:18 } },'碎件爆心'],
  ['hull','crush',{ force: 0.8 },'压溃'], ['mob','mob',{ action:'impact',kind:'crawler' },'小兵弹着'],
  ['mob','impact',{ mobHit:true,big:true,splash:64,w:'mortar' },'兵身爆风'],
  ['boiler','particles',{ boom:{ x:0, n:30 } },'锅炉殉爆'], ['hull','final',{},'终结'],
  ['boiler','final',{ thermal:true },'热毁'], ['gun','final',{ disarmed:true },'失炮不补爆'],
  ['battery','terrain',{ kind:'water', action:'fall' },'落水'], ['clock','terrain',{ kind:'bell', action:'whistle' },'机关铃'],
]) {
  const route = event(type, d);
  add(unit, next, d?.disarmed ? skip : !route.shipped ? need : /@|terrain\./.test(route.shipped) ? change : reuse, route, type);
}
for (const [id, phase] of [['boss_shield_hit','ricochet'],['boss_shield_break','blast'],['boss_collapse','ram']])
  add(id, '普通战役', need, event('cue', phase), '分镜入口限定序战；同击可有普通碰撞，缺独立材质层');
for (const [unit, actions] of [
  ['blast',['炮弹阻停爆','穿出末敌爆','反应甲外拦爆','封闭空间短反射']],
  ['flamer',['启阀','喷口','持续','贴甲','贴地','停喷']], ['flank_spider',['贴地近爆','金属机壳','落地碎响']],
  ['quad',['坡面承重','重落足','滑移','抵石','断节','换脚复位']],
  ['crew',['出舱','接链作业','接销','受击撤回','返车']], ['convoy',['接令','换道','实际并回']],
  ['gun',['制退起动','复进合闩','弹体在途']], ['mob',['整列贯穿','落水']],
]) for (const action of actions)
  add(unit, action, unit === 'flamer' ? change : need, {}, '缺动作独立分层，可能已有通用声或合成辅助，不代表整段静音');
add('queen','开火与延迟耳压',reuse,{ evidence:'序战条件核对', shipped:'trial.queen.blast', local:local.SA.Audio.ready('war.weapon.roll') ? 'war.weapon.roll' : 'trial.queen.blast' },'就绪时的分镜特例，耳压在 0.9 秒后，避免抽成每发常响');
add('queen','终结车毁',reuse,{ evidence:'序战条件核对', shipped:'trial.queen.wreck', local:'trial.queen.wreck' },'按终结实际发生时刻');
for (const [key, spec] of Object.entries(shipped.assets)) if (spec.synth)
  add(key, spec.synth.action || '环境', change, { evidence:'注册表', shipped:key, local:key }, '运行时纯程序声，先替换主体，分层复验');
for (const action of ['steamWhistle','alarmBell','railDraft','subBoom','workshop.meow','rewardChime','cinematic'])
  add(action, '程序层', action === 'subBoom' || action === 'cinematic' ? reuse : change,
    { evidence:'程序路径', shipped:'@'+action, local:'@'+action }, 'js/audio.js 运行时合成，低频与分镜耳压只作对照，不以程序层代替真实主体');

// 官方五包取实际声明；空槽不等于缺陷。子弹分支只读自身声音，绝不建议每枚重播母炮。
const packs = [];
for (const dir of fs.readdirSync(path.join(root, 'modding/examples')).sort()) {
  const prefix = 'modding/examples/' + dir + '/';
  if (!fs.existsSync(path.join(root, prefix, 'mod.json'))) continue;
  const pack = JSON.parse(read(prefix + 'mod.json'));
  const files = Object.fromEntries((pack.sounds || []).map(s => [s.id, prefix + s.file]));
  for (const file of Object.values(files)) assert(fs.existsSync(path.join(root, file)), file);
  packs.push({ dir, files, parts: pack.parts.map(p => p.id) });
  for (const p of pack.parts) {
    const unit = dir + '/' + p.id;
    for (const [branch, obj] of [['', p], ['fragment.', p.fragment]]) if (obj) {
      const names = obj.sounds || {};
      for (const [action, key] of Object.entries(names)) {
        assert(files[key], unit + ' 缺素材 ' + key);
        add(unit, branch + action, change, { evidence:'包内声明', shipped: files[key], local: files[key] }, '逐件来源未证实，保留对照，重做后真耳复验', p.template);
      }
      if (!Object.keys(names).length) add(unit, branch + '未配专声', need, {},
        branch ? '独立散开与二次命中，不能重播母炮' : '无包内专声，先核对模板能否复用', p.template);
    }
    if (p.fragment) add(unit, '分裂', need, {}, '母弹分裂仅一次，反应甲交互声不代替分裂');
    if (p.projectile && !p.sounds?.flight) add(unit, '飞行', need, {}, '短程连射合并，退出停声');
  }
}


// 在同一初始状态先收底声，然后只改一个观测条件。在途弹、布雷、制动等由真实 tick 识别。
const motion = [
  ['mine_layer', '布放', b => { b.mines = [{ x:b.p.pivX }]; }],
  ['cannon_heavy', '越过近端', b => { b.shots = [{ big:true, weaponCell:{ id:'cannon_heavy' },
    weapon:{}, originX:0, x:160, from:b.p }]; }],
  ['mortar', '下落段', b => { b.shots = [{ big:true, weaponCell:{ id:'mortar' },
    weapon:{ arc:'high' }, vy:110, x:180, from:b.p }]; }],
  ['track', '接载', b => { Object.assign(b.p, { vx:45, dir:1, driveAvailableKw:12 }); }],
  ['track', '刹停', b => { b.p.vx = 0; }, b => { Object.assign(b.p, { vx:45, dir:1 }); }],
  ['boiler', '沸腾', b => { b.p.heat = b.p.heatMax * 0.72; }, b => { Object.assign(b.p, { heatMax:100, heat:10, water:12 }); }],
  ['boiler', '冷却', b => { b.p.waterCooled++; }, b => { b.p.waterCooled = 0; }],
  ['boiler', '失驱', b => { b.p.driveAvailableKw = 0; }, b => { Object.assign(b.p, {dir:1, driveAvailableKw:12}); }],
  ['water', '缺水', b => { b.p.water = 0; }, b => { b.p.water = b.p.waterMax = 10; }],
  ['body', '撑稳', b => { b.p.braced = true; }],
  ['body', '加速', b => { b.p.wheelBoost = 1; }],
];
for (const [unit, action, set, init] of motion) {
  function diff(p) {
    const b = p.start('flat');
    init?.(b);
    const bed = p.tick(1);
    set(b);
    return p.tick(1).filter(k => !bed.includes(k)).join('+');
  }
  const a = diff(shipped), b = diff(local);
  add(unit, action, a ? reuse : need, { shipped:a, local:b, evidence:'相邻步新增键' }, '不含两步共有的底声与机关');
}
// 机件以装填跨过实际相位为条件，不能把触发键当成已执行。静态复核与动态探针分列。
for (const k of ['open','feed','seat','lock','eject']) {
  const name = 'war.load.' + k;
  const fallback = k === 'eject' ? '' : 'trial.' + k;
  add('cannon_heavy', k, fallback ? reuse : need, { evidence:'装填相位规则', shipped:fallback,
    local:local.SA.Audio.ready(name) ? name : fallback }, '只取当前装填的炮，非曲射才退壳');
  if (k === 'feed' || k === 'lock') add('cannon_m', k, reuse, { evidence:'装填相位规则', shipped:'mechanism.' + k,
    local:local.SA.Audio.ready(name) ? name : 'mechanism.' + k }, '装填与发射制退分开');
}
for (const [id, action] of [['reverse_jet','喷口开'],['smoke_stack','起烟'],['boiler','淬水']])
  add(id, action, reuse, { evidence:'部件状态规则', shipped:'steam.hiss', local:'steam.hiss' }, '仅在从停到动时短响');
for (const unit of ['fire','orders','repair']) add(unit, '手动受理', skip, {},
  '受理不等同开火、到位、完成。先等真实结果，拒绝时不响成功声');

// 比较事件请求值，不含 BANK 音量、动态让位、随机变调、声卡和混响卷积结果。
const reports = [];
for (const [version, p] of [['发行',shipped], ['本机',local]]) {
  for (const [scene, terrain] of [['rural','flat'],['qual','flat'],['qual','pithead']]) {
    const b = p.start(terrain, 'campaign', scene);
    for (const id of ['cannon_m','cannon_heavy','mortar','cannon_giant']) for (const mine of [true,false]) {
      const at = mine ? b.p : b.e, other = mine ? b.e : b.p;
      for (const [type, payload] of [['fire',{ id, shell:true, x:at.pivX }],
        ['impact',{ w:id, car:true, armor:'stop', id:'armor', x:other.pivX, big:true, splash:64 }]]) {
        p.event(type, { ...payload, p:mine });
        for (const part of p.details) reports.push({ version, scene, terrain, id, mine, type, ...part });
      }
    }
  }
}

// 按 LICENSES.md 后批覆盖前批。复用只表示可以优先作游戏内候选，不是单独分轨再发行许可。
function origin(key, spec) {
  if (key.startsWith('war.')) return '本机参考库，禁止入包。tools/build-war-reference-audio.py';
  if (spec.synth || key === 'workshop.meow') return 'js/audio.js 纯程序主体，替换或重验';
  if (/^(jet\.|cannon\.eject)/.test(key)) return '第十九批，CC0 及程序层，旧稿重验';
  if (/^trial\.(yard|stand)\.space$/.test(key)) return '第七、八批，计算脉冲响应，仅作反射';
  if (/^trial\.queen\./.test(key)) return '第十七批，CC0 复合轨，炮声含程序耳压';
  if (key === 'trial.press') return '第五批，CC0 工程机械与程序齿音，重验';
  if (key.startsWith('trial.')) return '第五至十八批，CC0 实录或拟音分层，按逐件台账核对';
  if (/^(boom|cannon\.(hit|small)|engine\.|track\.(clank|thunk)|hit\.(metal\.heavy|thud|shell))/.test(key))
    return '第二、三批，含 Mixkit 变体，限游戏内，不另发独立素材';
  if (/^(gun\.shot|cannon\.(light|fire|heavy)|hit\.(ricochet|ping)|impact\.|mechanism\.)/.test(key))
    return '第四批，CC0 录音分层';
  if (key === 'gun.heavy') return '第二批，CC0 SuperPhat 396324';
  if (key === 'steam.hiss') return '第一批，CC0 bart';
  if (/^(crush\.|hit\.|ram\.|track\.roll|chain|scrap\.|ui\.)/.test(key)) return '第一批，Kenney CC0 效果库，录制方式未核';
  return '来源待核';
}
const assets = Object.entries(local.assets).map(([key,spec]) => ({
  key, ...spec, shipped: !!shipped.assets[key], origin: origin(key, spec),
}));
const mobs = Object.keys(SA.BattleMobs.types);
const shots = weapons.filter(id => SA.MODULES[id].proj);
const count = rows.reduce((n, r) => n + (r.count || 0), 0);
assert.equal(count, tiers.length * shots.length);
assert.equal(unique(maps.map(m => m.id)).length, maps.length);
assert.equal(unique(variants.map(v => v.key)).length, variants.length);
assert(assets.every(a => a.key.startsWith('war.') !== a.shipped));
for (const r of rows) {
  if (r.status === reuse) assert(r.shipped, r.unit + '/' + r.action);
  for (const [version, bank] of [['shipped',shipped.assets], ['local',local.assets]])
    for (const k of (r[version] || '').split('+')) if (k && !k.startsWith('@') && !k.includes('/'))
      assert(bank[k], version + ' 未登记 ' + k);
}
const summary = {
  modules: modules.length, categories: unique(modules.map(m => m.category)), tiers: tiers.length, weapons: shots.length,
  contacts: count, chassis, variants: variants.length, mobs: mobs.length, maps: maps.length, stock: stock.size,
  packs: packs.length, parts: packs.flatMap(p => p.parts).length, files: packs.flatMap(p => Object.values(p.files)).length,
  shipped: Object.keys(shipped.assets).length, local: assets.length, synth: assets.filter(a => a.synth).length,
  missing: assets.flatMap(a => a.missing).length, rows: rows.length,
  groups: Object.fromEntries([reuse, change, need, skip].map(s => [s, rows.filter(r => r.status === s).length])),
};
process.stdout.write(JSON.stringify({ summary, rows, modules, tiers, variants, mobs, maps, packs, reports, assets }, null, 2) + '\n');
