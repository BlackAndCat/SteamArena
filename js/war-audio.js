// 本机战争参考混音。试听台和战斗共用分组、变体数与文件名；没有本地音源时沿用原声。
window.SA = window.SA || {};
SA.WarAudio = (() => {
  const search = window.location?.search || '';
  // 普通入口默认使用已通过的混音。保留原声对照开关，旧版试驾和独立巨炮比稿仍按原方案播放。
  const comparison = /[?&]feel=(?:queen|[12]-(?:base|rules|motion|prev|v\d+))(?:&|$)/.test(search);
  // 正式版部署不附带本机忽略的 audio/generated/war 参考库，避免静态托管出现 404 请求。
  const enabled = !SA.RELEASE && !/[?&]warAudio=0(?:&|$)/.test(search) && (!comparison || /[?&]warAudio=1(?:&|$)/.test(search));
  const excluded = new Set(['biped', 'leg_spring', 'leg_booster', 'mech_helm', 'knight_gun',
    'knight_cannon', 'knight_shield', 'knight_hammer', 'knight_sword', 'knight_fist']);
  const fire = {}, hit = {}, broken = {}, ram = {}, bank = {};
  const routes = { weapon: fire, hit, break: broken, ram };
  function group(kind, key, ids, vol, limit, n = 1) {
    const name = `war.${kind}.${key}`;
    bank[name] = {
      path: `generated/war/${kind}-${key}`, n, vol, limit,
      // 音频引擎的 pitch 表示随机浮动幅度。
      pitch: key === 'giant' ? 0 : n > 1 ? 0.022 : 0.035,
    };
    if (ids) for (const id of ids.split(' ')) routes[kind][id] = name;
  }
  group('weapon', 'giant', '', 1.08, 2);
  group('weapon', 'roll', 'cannon_giant', 1.08, 2);
  for (const key of ['giant', 'roll']) Object.assign(bank['war.weapon.' + key], { bus: 'cinema', pitch: 0 });
  if (/[?&]queenShot=giant(?:&|$)/.test(search)) fire.cannon_giant = 'war.weapon.giant';
  group('weapon', 'mortar', 'mortar mortar_s', 0.92, 3);
  group('weapon', 'heavy', 'cannon_heavy siege_cannon', 1, 3);
  group('weapon', 'medium', 'cannon_m cannon side_cannon scatter_gun', 0.89, 4);
  group('weapon', 'small', 'cannon_s', 0.82, 4);
  group('weapon', 'autocannon', 'mg', 0.69, 5, 3);
  group('weapon', 'machine-gun', 'mg2 mg_s mg_heavy', 0.5, 6, 3);
  group('weapon', 'rack', 'rocket_rack', 0.75, 4);
  group('weapon', 'harpoon', 'harpoon', 0.78, 3);
  group('weapon', 'mine', 'mine_layer', 0.55, 3);
  group('weapon', 'flame', 'flamer', 0.43, 4);
  group('weapon', 'steam', 'steamjet', 0.44, 4);
  group('weapon', 'water', 'water_cannon', 0.68, 3);

  group('hit', 'plate-small', 'plate periscope autoloader rangefinder gyroscope reverse_jet smoke_stack stabilizer', 0.66, 6);
  group('hit', 'plate-large', 'buffer_armor open_frame bucket', 0.78, 5);
  group('hit', 'armor-light', 'armor slope_armor', 0.72, 5);
  group('hit', 'armor-heavy', 'armor_heavy boss_ram', 0.87, 4);
  group('hit', 'pressure', 'boiler boiler_s boiler_l pressure_tank pressure_chamber boss_core', 0.83, 4);
  group('hit', 'glass', 'tank_s', 0.78, 4, 2);
  group('hit', 'water', 'tank_tall water water_l', 0.81, 4, 2);
  group('hit', 'cockpit', 'cockpit helmet cockpit_pair copilot boss_lens', 0.76, 4);
  group('hit', 'radiator', 'radiator condenser', 0.62, 5);
  group('hit', 'chassis', 'track quad flywheel', 0.8, 5);
  group('hit', 'weapon', 'piston spike', 0.71, 5);
  for (const id of Object.keys(fire)) hit[id] = 'war.hit.weapon';

  // 后续分组同时给试听台生成卡片。每项依次为文件尾名、名称、说明、音量和适用模块。
  const sections = [
    ['ui', '界面操作与车间', [
      ['click', '按钮轻按', '短拨片 · 三种', 0.26], ['switch', '切换分类', '双挡开关', 0.33],
      ['confirm', '确认', '锁扣合上', 0.38], ['error', '操作受阻', '木槌双击', 0.36],
      ['open', '打开面板', '拉杆与滑轨', 0.34], ['close', '收起面板', '短滑回弹', 0.29],
      ['pick', '选取零件', '提起链扣', 0.32], ['install', '装上零件', '落座锁紧', 0.49],
      ['remove', '拆回库存', '拔销松链', 0.56], ['move', '挪动与交换', '滑动卡位', 0.37],
      ['pay', '付款', '铜币入匣', 0.43], ['sell', '出售', '零钱回落', 0.43],
      ['repair', '修理', '敲击与紧固', 0.47], ['reward', '奖励揭晓', '开匣 · 铜铃', 0.43],
      ['board', '拉下黑板', '滑轨 · 木框落定', 0.37], ['lever', '推杆出战', '拨杆 · 止挡', 0.53],
      ['save', '保存蓝图', '纸面压印', 0.39], ['equip', '整车换装', '吊链 · 车身落座', 0.5],
      ['upgrade', '升级改装', '铆接 · 铜片共鸣', 0.43], ['medal', '奖章落座', '铜章与锁扣', 0.34],
      ['page', '对白换人', '轻翻纸页', 0.17],
    ]],
    ['signal', '战斗动作与判决', [
      ['focus', '准星收紧', '齿轮到位', 0.2], ['dry', '冷却水用尽', '空管抽气', 0.51],
      ['flag', '升白旗', '伸杆 · 旗面展开', 0.48], ['bell', '终场铃', '计时裁决', 0.58],
      ['brace', '稳定支架', '支脚落锁', 0.39], ['wheel', '飞轮释能', '传动加速', 0.32],
      ['extinguish', '喷火结束', '熄火 · 关阀', 0.33],
    ]],
    ['voice', '观众人声', [
      ['rural.react', '乡野 · 破件', '几人笑声', 1.72], ['rural.win', '乡野 · 胜负', '笑闹与拍手', 1.88],
      ['alley.react', '后巷 · 破件', '惊呼接声', 1.58], ['alley.win', '后巷 · 胜负', '两侧叫好', 2],
      ['suburb.react', '纺织厂 · 破件', '倒吸气', 1.63], ['suburb.win', '纺织厂 · 胜负', '低声齐喝', 2.12],
      ['qual.react', '赛场 · 破件', '看台惊叹', 1.56], ['qual.win', '赛场 · 胜负', '人浪涌起', 2.27],
    ]],
    ['amb', '场地环境', [
      ['rural', '乡野', '风过树叶 · 水岸', 0.053], ['alley', '后巷', '巷风 · 人群', 0.069],
      ['suburb', '纺织厂', '机器低鸣 · 远人声', 0.06], ['qual', '大赛场', '露天看台 · 远风', 0.082],
      ['garage', '车间', '炉火 · 远处敲铁', 0.057], ['yard', '赛程院子', '树叶 · 街声', 0.061],
    ]],
    ['break', '模块摧毁', [
      ['plate', '甲片崩开', '薄钢 · 铆钉', 0.69, 'plate open_frame'],
      ['armor', '装甲撕落', '厚板断裂', 0.84, 'armor armor_heavy buffer_armor slope_armor bucket'],
      ['pressure', '锅炉破裂', '破壁 · 泄压', 0.84, 'boiler boiler_s boiler_l pressure_tank pressure_chamber boss_core'],
      ['water', '水罐破碎', '玻璃 · 铜箍 · 泼水', 0.92, 'tank_s tank_tall water water_l'],
      ['cockpit', '驾驶舱破碎', '窗玻璃 · 舱板', 0.76, 'cockpit cockpit_pair copilot helmet boss_lens'],
      ['radiator', '散热片折断', '鳍片 · 漏汽', 0.64, 'radiator condenser'],
      ['track', '履带断裂', '断链 · 链板落地', 0.8, 'track'],
      ['leg', '四足折断', '关节 · 承重轴', 0.82, 'quad'],
      ['weapon', '武器解体', '炮架 · 炮管', 0.77, [...Object.keys(fire), 'spike piston boss_ram'].join(' ')],
      ['gear', '附件散架', '齿轮 · 轴承', 0.63, 'periscope autoloader rangefinder gyroscope reverse_jet smoke_stack stabilizer flywheel'],
    ]],
    ['flight', '弹道与落点', [
      ['pass', '擦顶飞过', '近失弹', 0.46], ['heavy', '重弹破空', '直射炮弹', 0.41],
      ['drop', '臼炮下坠', '高抛下降段', 0.43], ['glance', '跳弹', '斜掠钢板', 0.61],
      ['pierce', '击穿', '撕开后件', 0.68], ['dirt', '炮弹入土', '小口径', 0.62],
      ['crater', '重弹炸坑', '爆点 · 翻土', 0.8],
    ]],
    ['ram', '撞车与近战', [
      ['body', '车体对撞', '钢架 · 悬挂', 0.85], ['bucket', '铲斗', '拍击与拖擦', 0.81, 'bucket'],
      ['spike', '撞角', '穿刺与撕裂', 0.85, 'spike'], ['hydraulic', '寡妇撞头', '液压重击', 0.92, 'boss_ram'],
      ['piston', '蒸汽撞锤', '冲击与排汽', 0.88, 'piston'],
    ]],
    ['load', '武器机构', [
      ['open', '开闩', '炮尾解锁', 0.48], ['eject', '退壳', '抽壳与回弹', 0.36],
      ['feed', '进弹', '推弹滑轨', 0.42], ['seat', '压入炮膛', '落座与蓄压', 0.5],
      ['lock', '闭锁', '锁销入位', 0.53], ['slew', '炮塔起转', '齿轮咬合', 0.26],
    ]],
    ['drive', '行驶与步态', [
      ['track', '履带碾压', '单节过轮', 0.29], ['load', '传动带载', '起步加力', 0.35],
      ['brake', '刹车', '制动与回摆', 0.33], ['quad', '四足踏地', '前后足交替', 0.36],
    ]],
    ['power', '锅炉与供能', [
      ['boil', '锅炉升温', '水沸与蒸汽', 0.27], ['vent', '紧急泄压', '阀门全开', 0.67],
      ['cool', '水冷启动', '进水与汽化', 0.33], ['hot', '高温冒汽', '压力升高', 0.47],
      ['stall', '动力中断', '传动停转', 0.48],
    ]],
    ['wreck', '殉爆与残骸', [
      ['blast', '模块殉爆', '实际爆炸时叠加', 0.75], ['collapse', '车体解体', '结构垮塌', 0.77],
      ['fall', '重件坠地', '首次触地', 0.64], ['debris', '零件散落', '小件脱落', 0.48],
      ['topple', '翻车着地', '侧翻与刮擦', 0.81],
    ]],
  ];
  for (const [kind, , entries] of sections) {
    const varied = ['break', 'flight', 'ram'].includes(kind);
    for (const [key, , , vol, ids] of entries) {
      group(kind, key, ids, vol, 3, varied ? 2 : key === 'click' ? 3 : 1);
      const spec = bank[`war.${kind}.${key}`];
      if (kind === 'ui') spec.bus = 'ui';
      if (kind === 'voice') Object.assign(spec, { bus: 'sfx', limit: 1, pitch: 0 });
    }
  }

  // 同一操作可能同时关闭弹窗、扣钱、执行维修。只响最终结果，通用按钮声优先级最低。
  let pending;
  function ui(key, priority = 2) {
    if (!enabled || !SA.Audio || (pending && priority < pending.priority)) return;
    if (!pending) setTimeout(() => {
      const { key } = pending;
      pending = null;
      if (!key) return;
      const play = (part, delay = 0, vol = 1, pitch = 1) => {
        const name = 'war.ui.' + part;
        if (SA.Audio.ready(name)) SA.Audio.play(name, { delay, vol, pitch });
      };
      if (key === 'garage') {
        play('board', 0, 1, 0.76);
        play('open', 0.33, 0.94, 0.9);
      } else if (key === 'medal') {
        // 章面碰座、弹起轻碰、卡扣合拢，三拍随奖章下落逐渐收轻。
        play('medal', 0, 1, 0.94);
        play('medal', 0.24, 0.56, 1.13);
        play('medal', 0.4, 0.34, 1.24);
      } else if (key === 'remove') {
        play('remove');
        play('close', 0.15, 0.85, 0.78);
      } else play(key);
    }, 0);
    pending = { key, priority };
    // 拉杆在创建大幅场景贴图之前立即入队，仍压掉同一次点击的通用按钮声。
    if (key === 'lever') {
      pending.key = null;
      if (SA.Audio.ready('war.ui.lever')) SA.Audio.play('war.ui.lever');
    }
  }
  function bindUI() {
    if (!enabled) return;
    SA.Audio.load(Object.keys(bank).filter(name => name.startsWith('war.ui.')));
    SA.Audio.load(['war.amb.garage', 'war.amb.yard']);
    document.addEventListener('visibilitychange', room);
    document.addEventListener('click', e => {
      const button = e.target.closest?.('button,[role="button"]');
      if (!button || !e.isTrusted || button.matches(':disabled,[aria-disabled="true"]')) return;
      if (button.matches('.ed-tab,[role="tab"],[aria-pressed]')) ui('switch', 0);
      else if (button.matches('.primary')) ui('confirm', 0);
      else ui('click', 0);
    }, true);
    document.addEventListener('change', e => {
      if (e.isTrusted && e.target.matches('select,input[type="checkbox"],input[type="radio"]')) ui('switch');
    });
  }
  // 车间和赛程各有一条底声。异步解码完成后仍须处在原页；战斗的底声归战斗控制器管理。
  let roomName;
  function room() {
    if (!enabled || !SA.Audio) return;
    const name = !document.hidden && ({ garage: 'war.amb.garage', arena: 'war.amb.yard' })[SA.current];
    if (name !== roomName) SA.Audio.stop('menu-amb');
    roomName = name;
    if (!name) return;
    const start = () => {
      if (roomName === name && SA.Audio.ready(name)) SA.Audio.loop(name, 'menu-amb', { lp: 5100 });
    };
    if (SA.Audio.ready(name)) start();
    else SA.Audio.load([name]).then(start);
  }
  // 只读真实弹道与机械状态；暂停没有 tick，不用定时器预测命中、起跳或装填。
  function observeMotion(play) {
    const passed = new WeakSet(), states = new WeakMap();
    return (b, cars = [b.p, b.e]) => {
      if (b.watching || b.ending || b.done || b.opening?.fired) return;
      for (const shot of b.shots || []) {
        if (!shot.big || shot.done || shot.delay > 0 || passed.has(shot)) continue;
        const id = shot.weaponCell.id;
        if (id === 'cannon_giant') continue; // 给女王耳鸣留出空间。
        const drop = shot.weapon.arc === 'high';
        if (drop) {
          if (shot.vy < 100) continue;
        } else if (fire[id] !== 'war.weapon.heavy' || Math.abs(shot.x - shot.originX) < 125) continue;
        passed.add(shot);
        play(drop ? 'flight.drop' : 'flight.heavy', shot.x, shot.from === b.p ? 0.72 : 1, 0.27);
      }
      for (const s of cars) {
        if (!s || s.dead) continue;
        const v = Math.abs(s.vx), x = s.pivX, heat = s.heat / s.heatMax;
        const prev = states.get(s) || {};
        const near = s === b.p ? 1 : 0.36;
        if (s.braced && !prev.braced) play('signal.brace', x, near, 0.6);
        if (s.wheelBoost > 0 && !prev.boost) play('signal.wheel', x, near, 0.8);
        prev.braced = s.braced;
        prev.boost = s.wheelBoost > 0;
        if (s.chassisId === 'track' && !s.thrown && s.speed > 0) {
          if (prev.v < 20 && v >= 20 && s.dir * s.vx > 0 && s.driveAvailableKw > 0)
            play('drive.load', x, near, 0.75);
          if (v > 38 && s.dir * s.vx > 0) prev.rolling = true;
          if (prev.rolling && v < 18) {
            if (s.dir * s.vx <= 0) play('drive.brake', x, near, 0.6);
            prev.rolling = false;
          }
        }
        if (s === b.p) {
          if (s.water <= 0 && prev.water > 0 && s.waterMax === prev.capacity && s.waterMax > 0)
            play('signal.dry', x, 1, 2);
          prev.water = s.water;
          prev.capacity = s.waterMax;
          if (heat >= 0.62 && !prev.boiling && s.water > 0) {
            play('power.boil', x, 1, 2);
            prev.boiling = true;
          }
          if (heat < 0.52) prev.boiling = false;
          const cooling = s.waterCooled > prev.cooled;
          if (cooling && !prev.cooling) play('power.cool', x, 0.85, 2);
          if (prev.powered && s.driveAvailableKw <= 0 && s.dir) play('power.stall', x, 1, 1.5);
          prev.cooled = s.waterCooled;
          prev.cooling = cooling;
          prev.powered = s.driveAvailableKw > 0;
        }
        prev.v = v;
        states.set(s, prev);
      }
    };
  }
  return { fire, hit, broken, ram, excluded, sections, bank, observeMotion, enabled, ui, bindUI, room };
})();
