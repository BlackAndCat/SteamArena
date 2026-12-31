// 音效与战斗配乐引擎（49eb83a:docs/feel-audio-plan.md §3）。
// 默认音效在 audio/，短曲在 audio/music/，获选长曲分片在 tools/audio-orchestra/music/。来源与授权见 audio/LICENSES.md。
// 机械动作和撞击由 tools/arena-foley.py、tools/heavy-foley.py 离线剪辑和混合。
// 用法：SA.Audio.play('crush.wood', { x: 0～1 屏幕横向位置, vol, pitch })；第一次点击 / 按键之后才会出声（浏览器规定）。
// 音量设置存在单独的 localStorage 键 sa-audio，不碰存档。
window.SA = window.SA || {};

SA.Audio = (() => {
  // 喷流从开阀开始，只循环中段。双声道近零接缝和收阀起点按原文件帧号标定，
  // 转成秒后交给浏览器，即使声卡用 44.1 或 48 kHz 也落在同一位置。
  const jet = (start, end, tail) => ({ n: 1, vol: 0.62, bus: 'sfx', fixedPitch: true,
    loopStart: start / 32000, loopEnd: end / 32000, tail: tail / 32000 });
  // 名字 → 变体数 n（文件 audio/<名字里的点换成横线>-<序号>.wav）、基础音量、音高随机幅度、同时最多几个
  const BANK = {
    'crush.wood': { n: 4, vol: 0.8, pitch: 0.06, limit: 4 },     // 撞碎木箱（碎裂声）
    'crush.splinter': { n: 1, vol: 0.5, pitch: 0.12, limit: 3 }, // 木箱碎时叠的劈木头脆响
    'crush.machine': { n: 4, vol: 0.75, pitch: 0.08, limit: 5 },  // 小机械散架（碎裂声）
    'crush.plate': { n: 4, vol: 0.45, pitch: 0.1, limit: 4 },    // 小机械散架时叠的薄铁皮哗啦
    'crush.rock': { n: 3, vol: 0.8, pitch: 0.05, limit: 3 },      // 砖石、煤渣、遗迹门
    'hit.plate': { n: 4, vol: 0.85, pitch: 0.05, limit: 4 },      // 铁皮、路障、装甲挨重击
    'hit.metal.light': { n: 4, vol: 0.55, pitch: 0.1, limit: 6 }, // 机枪打铁、小碎件
    'hit.metal.medium': { n: 4, vol: 0.7, pitch: 0.08, limit: 5 },
    'hit.metal.heavy': { n: 4, vol: 0.85, pitch: 0.05, limit: 4 },
    'ram.thud': { n: 3, vol: 0.9, pitch: 0.05, limit: 3 },        // 车头撞上东西的闷响
    'scrap.pickup': { n: 2, vol: 0.5, pitch: 0.12, limit: 3 },    // 金属碎片飞上车
    'boom': { n: 4, vol: 0.9, pitch: 0.06, limit: 3 },            // 爆炸（滚桶、模块殉爆）
    'boom.big': { n: 2, vol: 1, pitch: 0.04, limit: 2 },          // 大爆炸（锅炉、巨炮）
    'cannon.fire': { n: 4, vol: 0.9, pitch: 0.05, limit: 3 },     // 中、大口径炮（第二批：混好的游戏炮声）
    'cannon.small': { n: 2, vol: 0.8, pitch: 0.06, limit: 3 },   // 小炮、小臼炮、鱼叉、步哨炮车
    'cannon.hit': { n: 3, vol: 0.8, pitch: 0.05, limit: 3 },      // 炮弹落地
    'gun.shot': { n: 4, vol: 0.35, pitch: 0.06, limit: 5 },       // 连发短声带机件回弹，给双车交火留余量
    'gun.heavy': { n: 3, vol: 0.6, pitch: 0.05, limit: 4 },       // 重机枪单发
    'engine.idle': { n: 1, vol: 0.2, pitch: 0, limit: 2 },        // 发动机怠速（循环）：退到背景里，压低、过低通
    'engine.run': { n: 1, vol: 0.3, pitch: 0, limit: 2 },         // 蒸汽机行驶喷吐（循环，速度跟车速）
    'track.clank': { n: 3, vol: 0.3, pitch: 0.12, limit: 6 },    // 履带：每过一节履带板响一下（金属边）
    'track.thunk': { n: 4, vol: 0.6, pitch: 0.08, limit: 6 },    // 履带：低沉的「咚」（身子）
    'track.roll': { n: 1, vol: 0.13, pitch: 0, limit: 2 },        // 履带滚动的低频循环（速度跟车速）
    'hit.thud': { n: 4, vol: 0.7, pitch: 0.08, limit: 5 },        // 中弹的闷响层
    'hit.ping': { n: 2, vol: 0.45, pitch: 0.15, limit: 4 },       // 中弹的金属「嘣」层（很短）
    'hit.shell': { n: 3, vol: 0.85, pitch: 0.06, limit: 3 },      // 炮弹打在车上
    'hit.ricochet': { n: 3, vol: 0.72, pitch: 0.1, limit: 3 },    // 跳弹
    'steam.hiss': { n: 3, vol: 0.6, pitch: 0.08, limit: 2 },
    'chain': { n: 2, vol: 0.6, pitch: 0.08, limit: 2 },
    // 车库实录分层成品，详见 audio/LICENSES.md。机械动作不随战场环境被压低。
    'mechanism.feed': { n: 2, vol: 0.27, pitch: 0.035, limit: 1 },
    'mechanism.lock': { n: 2, vol: 0.48, pitch: 0.03, limit: 1 },
    'cannon.light': { n: 2, vol: 0.79, pitch: 0.045, limit: 3 },
    'cannon.eject': { n: 1, vol: 0.82, fixedPitch: true, limit: 4 }, // 小炮保留原速退壳和两次落地
    'jet.fire': jet(13214, 58503, 64000),
    'jet.fire.hit': jet(12292, 56147, 63179),
    'jet.steam': jet(14531, 58419, 63874),
    'jet.steam.hit': jet(15261, 54145, 62794),
    'cannon.heavy': { n: 2, vol: 0.97, pitch: 0.025, limit: 2 },
    'impact.punch': { n: 2, vol: 0.78, pitch: 0.06, limit: 3 },
    'impact.tear': { n: 2, vol: 0.82, pitch: 0.045, limit: 2 },
    'impact.fall': { n: 2, vol: 0.48, pitch: 0.09, limit: 3 },
    // 战役双方都可能装重炮。保留两个声部，避免远车未散的炮声吞掉玩家下一发。
    'trial.blast': { n: 2, vol: 1.16, pitch: 0.025, limit: 2, bus: 'sfx' },
    // 序幕定版分轨送入原总线，出膛以半幅存储，补回 2 倍后沿用试听的 5 倍输入。撞毁独立对齐命中帧。
    'trial.queen.blast': { n: 1, vol: 2 * 5, limit: 2, bus: 'cinema' },
    'trial.queen.wreck': { n: 1, vol: 0.49 * 5, limit: 2, bus: 'cinema' },
    'trial.burst': { n: 2, vol: 0.91, pitch: 0.045, limit: 1, bus: 'sfx' },
    'trial.split': { n: 2, vol: 0.63, pitch: 0.05, limit: 2, bus: 'sfx' },
    'trial.slew': { n: 1, vol: 0.19, pitch: 0, limit: 1 },
    'trial.haul': { n: 1, vol: 0.28, pitch: 0, limit: 1, bus: 'sfx' },
    'trial.press': { n: 1, vol: 0.51, pitch: 0, limit: 1, bus: 'sfx' },
    'trial.crush': { n: 1, vol: 0.62, pitch: 0.03, limit: 1, bus: 'sfx' },
    'trial.open': { n: 1, vol: 0.61, pitch: 0.04, limit: 1, bus: 'sfx' },
    'trial.feed': { n: 1, vol: 0.61, pitch: 0.04, limit: 1, bus: 'sfx' },
    'trial.seat': { n: 1, vol: 0.47, pitch: 0.04, limit: 1, bus: 'sfx' },
    'trial.lock': { n: 1, vol: 0.69, pitch: 0.03, limit: 1, bus: 'sfx' },
    // 两场新版试驾按实际接触分档。连发先给重爆和近处装填让声部，连续撞击取不同录音。
    'trial.field.fire.mg': { n: 4, vol: 0.49, pitch: 0.035, limit: 5 },
    'trial.field.fire.light': { n: 2, vol: 0.81, pitch: 0.032, limit: 3 },
    'trial.field.fire.medium': { n: 2, vol: 0.98, pitch: 0.026, limit: 3 },
    'trial.field.hit.mg': { n: 4, vol: 0.41, pitch: 0.06, limit: 4 },
    'trial.field.hit.light': { n: 2, vol: 0.68, pitch: 0.046, limit: 3 },
    'trial.field.hit.medium': { n: 2, vol: 0.85, pitch: 0.032, limit: 3 },
    'trial.field.hit.heavy': { n: 2, vol: 1.04, pitch: 0.024, limit: 2, bus: 'sfx' },
    'trial.field.split': { n: 2, vol: 0.67, pitch: 0.043, limit: 3, bus: 'sfx' },
    'trial.field.tear': { n: 2, vol: 0.55, pitch: 0.052, limit: 3 },
    'trial.field.glance': { n: 2, vol: 0.46, pitch: 0.085, limit: 4 },
    'trial.field.debris': { n: 2, vol: 0.41, pitch: 0.07, limit: 3 },
    'trial.field.drive': { n: 1, vol: 0.30, pitch: 0, limit: 1, bus: 'sfx' },
    // 场地脉冲只交给卷积器，开火与撞甲在同一片看台下留下余声。履带避开被压低的环境底噪。
    'trial.yard.space': { n: 1, vol: 0 },
    'trial.yard.tread': { n: 1, vol: 0.39, pitch: 0, limit: 2, bus: 'field' },
    // 新版履带把滚压、链板咬合和每次排汽分开。短声也走场地总线，开炮时一起退让。
    'trial.track.roll': { n: 1, vol: 0.41, pitch: 0, limit: 2, bus: 'field' },
    // 双车全速时，每侧最多叠着三块链板和四口余汽。仍按背景声让位给开炮和撞击。
    'trial.track.link': { n: 5, vol: 0.29, pitch: 0.048, limit: 6, bus: 'field' },
    'trial.track.chuff': { n: 4, vol: 0.33, pitch: 0.038, limit: 8, bus: 'field' },
    // 冷启动三档共用同一拍速。怠速单独限音量，避免重车开动后持续压住装填和远处动静。
    'trial.track.low': { n: 6, vol: 0.395, pitch: 0.034, limit: 6, bus: 'field' },
    'trial.track.knock': { n: 6, vol: 0.51, pitch: 0.034, limit: 6, bus: 'field' },
    'trial.track.high': { n: 6, vol: 0.61, pitch: 0.034, limit: 6, bus: 'field' },
    'trial.track.idle': { n: 1, vol: 0.126, pitch: 0, limit: 2, bus: 'field' },
    'trial.yard.hit.mg': { n: 4, vol: 0.52, pitch: 0.042, limit: 5 },
    'trial.yard.hit.light': { n: 2, vol: 0.79, pitch: 0.034, limit: 3 },
    'trial.yard.hit.medium': { n: 2, vol: 0.99, pitch: 0.029, limit: 3 },
    'trial.yard.hit.heavy': { n: 2, vol: 1.14, pitch: 0.022, limit: 2, bus: 'sfx' },
    'trial.yard.split': { n: 2, vol: 0.71, pitch: 0.042, limit: 3, bus: 'sfx' },
    'trial.yard.tear': { n: 2, vol: 0.51, pitch: 0.046, limit: 3 },
    'trial.yard.glance': { n: 2, vol: 0.48, pitch: 0.06, limit: 4 },
    // 露天看台。观众不走强烈压低的环境总线，车体接触单独保留短而明亮的起音。
    'trial.stand.space': { n: 1, vol: 0 },
    'trial.stand.crowd': { n: 1, vol: 0.15, bus: 'sfx' },
    'trial.stand.cheer': { n: 2, vol: 0.41, pitch: 0.02, limit: 1, bus: 'sfx' },
    // 这组战役分轨已经混好近远、左右和场地反射，沿用试听增益，不再乘旧看台多声部的衰减。
    'trial.venue.rural.react': { n: 1, vol: 1.31, limit: 1, bus: 'sfx' },
    'trial.venue.rural.win': { n: 1, vol: 1.45, limit: 1, bus: 'sfx' },
    'trial.venue.alley.react': { n: 1, vol: 1.25, limit: 1, bus: 'sfx' },
    'trial.venue.alley.win': { n: 1, vol: 1.61, limit: 1, bus: 'sfx' },
    'trial.venue.suburb.react': { n: 1, vol: 1.33, limit: 1, bus: 'sfx' },
    'trial.venue.suburb.win': { n: 1, vol: 1.69, limit: 1, bus: 'sfx' },
    'trial.venue.qual.react': { n: 1, vol: 1.23, limit: 1, bus: 'sfx' },
    'trial.venue.qual.win': { n: 1, vol: 1.8, limit: 1, bus: 'sfx' },
    // 动物在试听时叠在最终输出上。回到音效总线后补偿默认音量，仍跟随玩家的设置。
    'trial.venue.rural.dog': { n: 1, vol: 2.4, limit: 1, bus: 'sfx' },
    'trial.venue.rural.pasture': { n: 1, vol: 2.2, limit: 1, bus: 'sfx' },
    // 新版试驾按战斗事件选择看台反应。远处礼炮走独立位置，不改变武器的近声与场地尾响。
    'trial.crowd.gasp': { n: 2, vol: 0.51, pitch: 0.035, limit: 1, bus: 'sfx' },
    'trial.crowd.miss': { n: 2, vol: 0.7, pitch: 0.022, limit: 1, bus: 'sfx' },
    'trial.crowd.roar': { n: 2, vol: 0.64, pitch: 0.027, limit: 1, bus: 'sfx' },
    'trial.crowd.win': { n: 1, vol: 0.79, pitch: 0.014, limit: 1, bus: 'sfx' },
    'trial.crowd.salute': { n: 2, vol: 0.93, pitch: 0.024, limit: 2, bus: 'sfx' },
    // 后巷散在两边的旁观者。口哨起音很尖，压在叫好声下面；短反应和长尾允许交接。
    'trial.crowd.alley.rise': { n: 3, vol: 0.62, pitch: 0.035, limit: 2, bus: 'sfx' },
    'trial.crowd.alley.intake': { n: 2, vol: 0.63, pitch: 0.043, limit: 1, bus: 'sfx' },
    'trial.crowd.alley.bed': { n: 1, vol: 0.16, bus: 'sfx' },
    'trial.crowd.alley.gasp': { n: 3, vol: 0.51, pitch: 0.045, limit: 1, bus: 'sfx' },
    'trial.crowd.alley.miss': { n: 2, vol: 0.41, pitch: 0.036, limit: 1, bus: 'sfx' },
    'trial.crowd.alley.cheer': { n: 3, vol: 0.5, pitch: 0.045, limit: 2, bus: 'sfx' },
    'trial.crowd.alley.call': { n: 3, vol: 0.28, pitch: 0.052, limit: 1, bus: 'sfx' },
    'trial.crowd.alley.clap': { n: 2, vol: 0.94, pitch: 0.045, limit: 2, bus: 'sfx' },
    'trial.crowd.alley.boo': { n: 3, vol: 0.36, pitch: 0.047, limit: 1, bus: 'sfx' },
    'trial.crowd.alley.laugh': { n: 1, vol: 0.35, pitch: 0.061, limit: 1, bus: 'sfx' },
    'trial.crowd.alley.whistle': { n: 2, vol: 0.17, pitch: 0.044, limit: 1, bus: 'sfx' },
    'trial.crowd.alley.chant': { n: 1, vol: 0.43, pitch: 0.036, limit: 1, bus: 'sfx' },
    // 露天看台用整片实录。判分和普通获胜有短喝彩，强终结另有持续的长欢呼和低概率齐喊。
    'trial.crowd.qual.cheer': { n: 3, vol: 0.57, pitch: 0.027, limit: 2, bus: 'sfx' },
    'trial.crowd.qual.clap': { n: 2, vol: 0.56, pitch: 0.03, limit: 2, bus: 'sfx' },
    'trial.crowd.qual.reply': { n: 2, vol: 0.61, pitch: 0.031, limit: 2, bus: 'sfx' },
    'trial.crowd.qual.rise': { n: 3, vol: 0.89, pitch: 0.023, limit: 2, bus: 'sfx' },
    'trial.crowd.qual.intake': { n: 2, vol: 0.66, pitch: 0.029, limit: 1, bus: 'sfx' },
    'trial.crowd.qual.boo': { n: 2, vol: 0.43, pitch: 0.039, limit: 1, bus: 'sfx' },
    'trial.crowd.qual.wave': { n: 2, vol: 0.71, pitch: 0.018, limit: 1, bus: 'sfx' },
    'trial.crowd.qual.chant': { n: 1, vol: 0.69, pitch: 0.025, limit: 1, bus: 'sfx' },
    'trial.stand.hit.mg': { n: 4, vol: 0.68, pitch: 0.042, limit: 5 },
    'trial.stand.hit.light': { n: 2, vol: 0.92, pitch: 0.034, limit: 3, bus: 'sfx' },
    'trial.stand.hit.medium': { n: 2, vol: 1.3, pitch: 0.029, limit: 3, bus: 'sfx' },
    'trial.stand.hit.heavy': { n: 2, vol: 1.46, pitch: 0.022, limit: 2, bus: 'sfx' },
    'trial.stand.split': { n: 2, vol: 0.89, pitch: 0.042, limit: 3, bus: 'sfx' },
    'trial.stand.glance': { n: 2, vol: 0.57, pitch: 0.06, limit: 4 },
    // 新试驾用整车受力录音。穿甲与断裂直接送到音效总线，避免被重击自己的低通包络盖住。
    // 枪弹短促，炮弹带动整块厚钢。两种声音都从实录取不同落点，各门炮只调重量、远近和角度。
    'trial.steel.bullet': { n: 6, vol: 0.82, pitch: 0.059, limit: 5 },
    'trial.steel.shell': { n: 4, vol: 1.4, pitch: 0.028, limit: 4, bus: 'sfx' },
    'trial.steel.hit.mg': { n: 4, vol: 0.76, pitch: 0.04, limit: 5 },
    'trial.steel.hit.light': { n: 2, vol: 1.11, pitch: 0.035, limit: 3, bus: 'sfx' },
    'trial.steel.hit.medium': { n: 2, vol: 1.35, pitch: 0.03, limit: 3, bus: 'sfx' },
    'trial.steel.hit.heavy': { n: 2, vol: 1.6, pitch: 0.02, limit: 2, bus: 'sfx' },
    'trial.steel.split': { n: 2, vol: 0.92, pitch: 0.04, limit: 3, bus: 'sfx' },
    'trial.steel.glance': { n: 2, vol: 0.58, pitch: 0.06, limit: 4 },
    'trial.steel.tear': { n: 2, vol: 1.03, pitch: 0.036, limit: 2, bus: 'sfx' },
    'trial.steel.bump': { n: 2, vol: 0.9, pitch: 0.025, limit: 2 },
    'trial.steel.ram': { n: 2, vol: 1.58, pitch: 0.024, limit: 2, bus: 'sfx' },
    'ui.click': { n: 3, vol: 0.5, pitch: 0.04, limit: 2, bus: 'ui' },
    'ui.switch': { n: 3, vol: 0.5, pitch: 0.04, limit: 2, bus: 'ui' },
    'ui.confirm': { n: 1, vol: 0.55, pitch: 0, limit: 1, bus: 'ui' },
    'ui.error': { n: 1, vol: 0.5, pitch: 0, limit: 1, bus: 'ui' },
    // 合成猫叫不下载录音，只借用现有音效总线与离场声部清理。
    'workshop.meow': { n: 0, vol: 0.12, limit: 1, bus: 'sfx' },
  };
  for (const [id, vol] of Object.entries({
    call: 0.59, muster: 0.59, victory: 0.49, crown: 0.49, ledger: 0.49, defeat: 0.51, draw: 0.5,
    built: 0.48, league: 0.46, qualified: 0.48, rank: 0.49, champion: 0.5,
  })) BANK['cue.' + id] = { n: 1, vol, limit: 1, bus: 'score' };
  // 地形声音在本机生成短时非音乐音效，不读取外部录音。每组独立缓存，统一经过现有音效总线。
  // 环境为六秒循环，受击与断裂最长一点六秒，均低于音频片段的三十秒硬上限。
  const TERRAIN_AIR = {
    pressure: [0.075, 0.016, 0.5], cavern: [0.045, 0.009, 0.72], water: [0.08, 0.11, 0.18],
    ice: [0.058, 0.025, 0.9], wind: [0.06, 0.055, 0.14], glasshouse: [0.043, 0.018, 0.5],
    clockwork: [0.056, 0.013, 0.88], foundry: [0.068, 0.043, 0.55], railway: [0.065, 0.024, 0.8],
    timber: [0.045, 0.058, 0.25], courtyard: [0.035, 0.038, 0.12],
  };
  for (const id of Object.keys(TERRAIN_AIR)) BANK['terrain.amb.' + id] = {
    n: 1, vol: 0.34, bus: 'ambient', fixedPitch: true, synth: { id, seconds: 6, ambient: true },
  };
  for (const material of ['ice', 'glass', 'metal', 'wood', 'stone', 'water']) {
    for (const action of ['chip', 'fracture', 'strain']) BANK[`terrain.${material}.${action}`] = {
      n: 1, vol: action === 'chip' ? 0.26 : action === 'strain' ? 0.35 : 0.58,
      // 三档预警会在首段尾音结束前响完。为每档留一个声部，断裂和落地仍只叠两声。
      limit: action === 'fracture' ? 2 : 3, fixedPitch: true,
      synth: { id: material, action, seconds: action === 'chip' ? 0.38 : action === 'strain' ? 1.25 : 1.6 },
    };
  }

  // 短材质声可能第一次出现在齐射命中帧。三个阻尼正弦的频率与衰减率在整段内不变，
  // 用相邻两点递推，避免断裂瞬间为每个样本求三次正弦和四次指数。保留原采样率和噪声顺序。
  function materialSamples(data, rate, spec, modal, noise) {
    const strain = spec.action === 'strain', chip = spec.action === 'chip';
    const flow = spec.id === 'water', coarse = ['ice', 'stone', 'wood'].includes(spec.id);
    const drop = Math.exp(-(chip ? 15 : strain ? 3.2 : 4.8) / rate);
    const modes = modal.map((hz, m) => {
      const omega = hz * Math.PI * 2 * (strain ? 0.57 : 1) / rate;
      const r = Math.exp(-(m * 4 + (spec.id === 'glass' ? 7 : 13)) / rate);
      return { a: 2 * r * Math.cos(omega), b: r * r, prev: 0, next: r * Math.sin(omega) / (m + 2) };
    });
    let low = 0, soft = 0, decay = 1;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, n = noise();
      low += 0.008 * (n - low); soft += 0.13 * (n - soft);
      let body = 0;
      if (!flow) for (let j = 0; j < modes.length; j++) {
        const m = modes[j], value = m.a * m.next - m.b * m.prev;
        body += m.prev;
        m.prev = m.next; m.next = value;
      }
      const attack = Math.min(1, t / (strain ? 0.045 : 0.003));
      const chatter = strain ? 0.2 + Math.max(0, Math.sin(t * 31.7) * Math.sin(t * 19.1)) : 1;
      const rough = coarse ? soft * 0.7 + n * 0.12 : soft * 0.3;
      data[i] = attack * decay * chatter * (flow ? low * 4 + soft * 0.3 : body * (strain ? 0.24 : 0.55) + rough);
      data[i] *= Math.min(1, (data.length - i) / (rate * 0.03));
      decay *= drop;
    }
  }

  // 用独立的整数噪声源构造气流、水流和非等谐振动，绝不消耗战斗的随机序列。
  // 模态频率为材料振动，事件只有非周期的短包络，没有旋律、节拍或配乐声部。
  function terrainBuffer(c, name, spec) {
    const rate = 24000, size = Math.round(rate * spec.seconds), fade = Math.round(rate * 0.12);
    const buffer = c.createBuffer(spec.ambient ? 2 : 1, size, rate);
    let seed = 2166136261;
    for (let i = 0; i < name.length; i++) seed = Math.imul(seed ^ name.charCodeAt(i), 16777619);
    const noise = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 2147483648 - 1; };
    const modes = { ice: [169, 491, 1361], glass: [973, 2311, 5107], metal: [113, 347, 971],
      wood: [181, 523, 1087], stone: [89, 271, 743], water: [71, 239, 683] };
    if (!spec.ambient) {
      noise(); // 与环境声旧共用循环的首次间隔采样一致。
      materialSamples(buffer.getChannelData(0), rate, spec, modes[spec.id], noise);
      return buffer;
    }
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const data = buffer.getChannelData(ch), temp = new Float32Array(size + fade);
      let low = 0, soft = 0, slow = 0, grit = 0, pulse = 0, pulseAt = -10;
      let next = 0.6 + (noise() + 1) * 0.8;
      const profile = TERRAIN_AIR[spec.id], cave = spec.id === 'cavern' || spec.id === 'glasshouse';
      const machine = ['clockwork', 'railway', 'ice'].includes(spec.id);
      for (let i = 0; i < temp.length; i++) {
        const t = i / rate, n = noise();
        low += 0.008 * (n - low); soft += 0.13 * (n - soft); slow += 0.00006 * (n - slow);
        // 持续声保留宽带流动。短促机械与滴落的间隔由独立噪声决定，不形成固定拍子。
        const sway = 0.72 + Math.min(0.45, Math.abs(slow) * 30);
        if (t > next) { pulse = 0.55 + (noise() + 1) * 0.22; pulseAt = t; next = t + 0.7 + (noise() + 1) * 1.3; }
        pulse *= cave ? 0.9984 : 0.9996;
        grit += 0.022 * (n - grit);
        const knock = cave ? (soft - low) * pulse * 0.15
          : machine ? (n - soft) * pulse * 0.016 : 0;
        // 滴水只有短小、下滑的腔体共振。两声道各自间隔，井道内的滴落不会变成固定音符。
        const age = t - pulseAt, drip = cave && age < 0.2
          ? Math.sin(2 * Math.PI * (1267 - 1300 * age) * age) * Math.exp(-age * 34) * Math.min(1, age * 900) * 0.024 : 0;
        temp[i] = ((low * 5.3 * profile[0] + soft * profile[1]) * sway + grit * pulse * profile[2] * 0.045 + knock + drip);
      }
      // 头部和多出的尾段交接，使缓冲首尾连续。循环点不会产生剪切爆音。
      for (let i = 0; i < fade; i++) { const w = i / fade; temp[i] = temp[size + i] * (1 - w) + temp[i] * w; }
      data.set(temp.subarray(0, size));
    }
    return buffer;
  }
  // 七轨只借用动作映射。隔离的旧声对照才可以把本机参考录音挂到旧播放器。
  if (!SA.AudioLab && SA.WarAudio?.enabled) Object.assign(BANK, SA.WarAudio.bank);
  const file = (name, i) => name.startsWith('cue.') ? `music/cue-${name.slice(4)}.wav`
    : `${BANK[name]?.path || name.replace(/\./g, '-')}-${i}.wav`;
  const base = (() => { try { return new URL('../audio/', document.currentScript.src).href; } catch (e) { return 'audio/'; } })();
  const KEY = 'sa-audio';
  // 总输出保留约 1 dB 峰值余量，避免音乐与广播被过低的全局衰减掩盖。
  const OUTPUT_TRIM = 0.9;
  // 默认音效 0.70 × 0.82 = 0.574，配乐 0.34。只在混音时应用，不改玩家滑杆。
  const SFX_BOOST = 0.82;
  // 这 121 段统一预留了 8 dB 编码余量。原生媒体还原一次，七轨按清单应用增益。
  const MUSIC_LEVEL = 0.34 * 10 ** (8 / 20);
  const set = { master: 1, music: 1, sfx: 0.7, ui: 0.6, mute: false };
  try { Object.assign(set, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* 隐私模式读不到也没关系 */ }
  const clampVol = (v, fallback) => Number.isFinite(Number(v)) ? Math.max(0, Math.min(1, Number(v))) : fallback;
  set.master = clampVol(set.master, 1); set.music = clampVol(set.music, 1); set.sfx = clampVol(set.sfx, 0.7); set.ui = clampVol(set.ui, 0.6);
  let ctx = null, out = null, buses = null, yard = null, musicEQ = null, sceneGate = null, trim = null;
  const cinematicUsers = new Set();
  let mixUsers = 0;
  const musicVolumes = new Set();
  // 默认混音仍走本引擎。这里只列制作人选定的 23 首及 23 张原有配乐地图，
  // 不加载开发清单或未选稿。发行检查按曲名、片号、地图逐一对照 music.json。
  const scores = {
    'Backyard Rumble': ['legacy-01', 4],
    'Brass Alley': ['legacy-02', 5],
    'Clockwork Tea': ['legacy-03', 5],
    'Clockwork Workshop': ['legacy-04', 4],
    'Grand Exhibition': ['legacy-05', 7],
    'Iron Clash': ['legacy-06', 5],
    'Loom & Steam': ['legacy-07', 5],
    'Salvo at Docks': ['legacy-08', 6],
    'The Soot Widow': ['legacy-09', 5],
    'Blueprint Daydream': ['legacy-10', 9],
    'Brass & Ragtime': ['legacy-11', 8],
    'Rain on the Iron Roof': ['legacy-12', 9],
    'Sunlit Shed': ['legacy-13', 9],
    'Victorian Steam Workshop': ['lyria4-01', 4],
    'Clockwork Citadel': ['lyria4-02', 4],
    'Crystal Palace': ['lyria4-03', 4],
    'Difference Engine': ['lyria4-04', 4],
    'Skybridge Skirmish': ['lyria4-05', 4],
    'Iron Advance': ['lyria4-06', 4],
    'Abyssal Shaft': ['lyria4-07', 4],
    'Submerged Iron': ['lyria4-08', 4],
    'Frozen Iron Currents': ['lyria4-09', 4],
    'Iron Trenches': ['lyria4-10', 4],
  };
  const fieldScores = {
    tower: ['Clockwork Citadel', 'Iron Clash', 'Grand Exhibition', 'Difference Engine'],
    crystal: ['Crystal Palace', 'Grand Exhibition', 'Skybridge Skirmish', 'Brass & Ragtime'],
    clock: ['Clockwork Citadel', 'Difference Engine', 'Loom & Steam', 'Iron Clash'],
    balance: ['Clockwork Citadel', 'Skybridge Skirmish', 'Difference Engine', 'Loom & Steam'],
    pumphouse: ['Submerged Iron', 'Loom & Steam', 'Difference Engine', 'Frozen Iron Currents'],
    engine: ['Difference Engine', 'Loom & Steam', 'Iron Advance', 'Clockwork Citadel'],
    artery: ['Difference Engine', 'Iron Advance', 'Iron Clash', 'Iron Trenches'],
    mooring: ['Skybridge Skirmish', 'Salvo at Docks', 'Frozen Iron Currents', 'Grand Exhibition'],
    pithead: ['Abyssal Shaft', 'Iron Clash', 'The Soot Widow', 'Submerged Iron'],
    express: ['Iron Advance', 'Difference Engine', 'Iron Clash', 'Salvo at Docks'],
    channel: ['Submerged Iron', 'Abyssal Shaft', 'Salvo at Docks', 'Frozen Iron Currents'],
    escarpment: ['Skybridge Skirmish', 'Iron Trenches', 'Salvo at Docks', 'Grand Exhibition'],
    hoist: ['Abyssal Shaft', 'Difference Engine', 'The Soot Widow', 'Iron Clash'],
    railway: ['Iron Advance', 'Skybridge Skirmish', 'Salvo at Docks', 'Iron Trenches'],
    karst: ['Abyssal Shaft', 'Submerged Iron', 'The Soot Widow', 'Difference Engine'],
    parade: ['Crystal Palace', 'Grand Exhibition', 'Iron Clash', 'Brass & Ragtime'],
    ford: ['Frozen Iron Currents', 'Salvo at Docks', 'Skybridge Skirmish', 'Loom & Steam'],
    cutwater: ['Salvo at Docks', 'Submerged Iron', 'Skybridge Skirmish', 'Iron Clash'],
    floe: ['Frozen Iron Currents', 'Skybridge Skirmish', 'Salvo at Docks', 'Iron Trenches'],
    salient: ['Iron Trenches', 'Iron Clash', 'Iron Advance', 'The Soot Widow'],
    retort: ['Difference Engine', 'Iron Trenches', 'Iron Advance', 'Iron Clash'],
    hadrian: ['Iron Trenches', 'Skybridge Skirmish', 'Iron Clash', 'Clockwork Citadel'],
    dover: ['Skybridge Skirmish', 'Frozen Iron Currents', 'Salvo at Docks', 'Grand Exhibition'],
  };
  const recentScores = new Map();
  let previousScore, openingMusic;
  function scoreParts(name) {
    const [prefix, count] = scores[name];
    const dir = base.slice(0, -'audio/'.length) + 'tools/audio-orchestra/music/';
    return Array.from({ length: count }, (_, i) => dir + prefix + '-' + String(i + 1).padStart(2, '0') + '.ogg');
  }

  // 标题只预取序战首片。可分片调度时复用字节，其余设备复用媒体元素和手势。
  function preloadOpeningMusic() {
    if (openingMusic || !window.Audio) return;
    const url = scoreParts('Grand Exhibition')[0];
    if ((window.AudioContext || window.webkitAudioContext)?.prototype.decodeAudioData) {
      openingMusic = fetch(url, { redirect: 'error' }).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
    } else {
      openingMusic = new Audio();
      openingMusic.preload = 'auto';
      openingMusic.src = url;
    }
  }
  let ambientFilter = null, fieldFilter = null, hearingFilter = null, duckUntil = 0, duckDepth = 0;
  const voices = new Map();
  // 播放中的循环、合成音和一次声共用实际声源名额。淡出的声源仍会发声，直到 ended 才能复用。
  // 分段配乐虽预排两段，但只在接缝交接同一路。两首交叠时按独立混音器分别预留。
  const effects = new Map();
  const roomFor = (n = 1) => effects.size + n <= 18 - Math.max(1, mixUsers);
  function startEffect(src, at, offset = 0, synth = null) {
    const release = src.onended;
    effects.set(src, synth);
    src.onended = () => { effects.delete(src); release?.(); };
    src.start(at, offset);
  }
  // 记录合成战场声的自然终点和增益。界面揭晓旋律没有这个标记，不受战场暂停影响。
  function startFieldTone(src, g, at, end) {
    startEffect(src, at, 0, { gain: g.gain, at, end });
    src.stop(end);
  }
  // 只有一次声能让位。给换入者同一个起音时刻，避免刚删掉计数就在原声淡出期间多响一路。
  function reserveEffect(priority) {
    if (roomFor()) return ctx.currentTime;
    let victim = null, lowest = priority;
    for (const [old, info] of voices) if (info.priority < lowest) { lowest = info.priority; victim = old; }
    if (!victim) return null;
    const at = ctx.currentTime + 0.012;
    voices.get(victim).g.gain.setTargetAtTime(0, ctx.currentTime, 0.0025);
    victim.stop(Math.min(at, voices.get(victim).end ?? Infinity));
    voices.delete(victim);
    effects.delete(victim);
    return at;
  }
  const buffers = new Map(), loading = new Map(), live = new Map(), lastVar = new Map(), recent = new Map(), loops = new Map();

  let nativeOnly = false;
  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || nativeOnly) return null;
    // 用户可能已在音效库下载前按下开始。接管标题解锁的上下文，只建一套混音通路。
    // 有些嵌入页暴露了接口但拒绝构造，后续沿用原生媒体，避免每个音效都抛一次异常。
    try { ctx = SA.earlyAudioContext || new AC(); }
    catch { nativeOnly = true; return null; }
    delete SA.earlyAudioContext;
    ctx.addEventListener?.('statechange', () => {
      if (ctx.state === 'running') SA.WarAudio?.room?.();
    });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.2;
    // 压缩器在起音瞬间仍可能越过满幅。给多炮同时响和重采样后的峰值留约 1 dB 余量。
    trim = ctx.createGain(); trim.gain.value = OUTPUT_TRIM;
    out = ctx.createGain(); out.connect(comp); comp.connect(trim); trim.connect(ctx.destination);
    // 短曲和长曲一样受总音量与静音控制。短曲绕过长曲的淡出、震耳低通和战场混响。
    const scoreGain = ctx.createGain(); scoreGain.connect(out);
    buses = { sfx: ctx.createGain(), ui: ctx.createGain(), cinema: ctx.createGain(), score: scoreGain };
    // 分镜和判胜只控制战场声音。广播与耳鸣另受音效音量控制。
    sceneGate = ctx.createGain();
    // 受震后的听觉变化要同时覆盖看台、引擎、炮声以及场馆反射。平时截止点在奈奎斯特频率，完整通带。
    hearingFilter = ctx.createBiquadFilter();
    hearingFilter.type = 'lowpass'; hearingFilter.frequency.value = ctx.sampleRate / 2; hearingFilter.Q.value = 0;
    sceneGate.connect(hearingFilter).connect(out);
    buses.sfx.connect(sceneGate); buses.ui.connect(out); buses.cinema.connect(out);
    // 持续底噪与轻微的重复声仍受音效音量控制，但能单独留出重击后的空间。界面、装填不进这条总线。
    buses.ambient = ctx.createGain();
    ambientFilter = ctx.createBiquadFilter();
    ambientFilter.type = 'lowpass'; ambientFilter.frequency.value = 18000; ambientFilter.Q.value = 0.54;
    buses.ambient.connect(ambientFilter); ambientFilter.connect(buses.sfx);
    // 战场主声保留起音，随后连同炮声自己的长尾一起变闷。装填和危险提示独立于战场。
    buses.field = ctx.createGain();
    fieldFilter = ctx.createBiquadFilter();
    fieldFilter.type = 'lowpass'; fieldFilter.frequency.value = 18000; fieldFilter.Q.value = 0.54;
    buses.field.connect(fieldFilter); fieldFilter.connect(buses.sfx);
    apply();
    return ctx;
  }
  // 部分嵌入式 WebKit 只有原生媒体播放。没有压缩器时保留更多混音余量。
  function clipVolume(info) {
    const route = BANK[info.name].bus;
    const bus = route === 'score' ? set.music : route === 'ui' ? set.ui : set.sfx * SFX_BOOST;
    return set.mute ? 0 : Math.max(0, Math.min(1, info.vol * set.master * bus * 0.65));
  }
  function apply() {
    for (const volume of musicVolumes) volume();
    if (!ctx) {
      for (const [clip, info] of voices) clip.volume = clipVolume(info);
      return;
    }
    // 七轨保留原序战与压力辅助层，总音量和音效滑杆在共用图中各应用一次。
    if (SA.AudioLab) return;
    out.gain.value = set.mute ? 0 : set.master;
    buses.sfx.gain.value = buses.cinema.gain.value = set.sfx * SFX_BOOST;
    buses.ui.gain.value = set.ui;
    if (buses.score) buses.score.gain.value = set.music;
    if (buses.music) buses.music.gain.value = set.music;
  }
  function settings(patch) {
    if (patch) {
      Object.assign(set, patch);
      set.master = clampVol(set.master, 1); set.music = clampVol(set.music, 1); set.sfx = clampVol(set.sfx, 0.7); set.ui = clampVol(set.ui, 0.6);
      try { localStorage.setItem(KEY, JSON.stringify(set)); } catch (e) { /* 存不了就只在本次生效 */ }
      apply();
      if (!SA.AudioLab?.menu) {
        if (patch.mute) stopEffects();
        else if (patch.mute === false) SA.WarAudio?.room?.();
      }
    }
    return { ...set };
  }

  // 保留最后一炮的起音，随后把人群、履带及已有的场地反射一起收低，给胜利乐句留出空间。
  // 战斗结束或提前跳过时撤回本场调度，不能让下一场的炮声沿用结尾音量。
  function victoryMix(active) {
    if (!sceneGate) return;
    const gain = sceneGate.gain, now = ctx.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    if (!active) { gain.setTargetAtTime(1, now, 0.035); return; }
    gain.setTargetAtTime(0.266, now + 0.32, 0.2);
    gain.setTargetAtTime(0.2, now + 1.45, 0.55);
  }

  // 战役与试听台共用媒体混音。每场只持有自己的连接，最后一个使用者离开时恢复原音效路由。
  // 配乐不跟着重击、合锁反复起伏，也不把整首 MP3 解码进短音效缓存。
  function trialMix(clip) {
    const c = ensure();
    if (!c || !c.createMediaElementSource) return null;
    // 先确认浏览器接受媒体连接，再动音效路由；失败时原生媒体仍可直接播放。
    let source;
    try { source = c.createMediaElementSource(clip); } catch (e) { return null; }
    return musicMix(c, source);
  }

  // 原生媒体与分段音源共用同一条音乐总线。分段音源按音频时钟逐个接入本场的增益节点。
  function musicMix(c, source) {
    if (!buses.music) {
      // 铜管、手风琴的旋律和钢板脆响集中在同一频段。只在音效一侧轻收中高频，保留低频炮声。
      musicEQ = c.createBiquadFilter();
      musicEQ.type = 'peaking'; musicEQ.frequency.value = 2200; musicEQ.Q.value = 0.85; musicEQ.gain.value = -2.7;
      buses.sfx.disconnect(sceneGate);
      buses.sfx.connect(musicEQ).connect(sceneGate);
      buses.music = c.createGain();
      buses.music.gain.value = set.music;
      buses.music.connect(out);
    }
    // 两首曲目交叠时各自走独立包络，旧曲的淡出不能压低新曲。
    const track = c.createGain();
    source?.connect(track);
    track.connect(buses.music);
    mixUsers++;
    let released = false;
    return { input: track, music: track.gain, sfx: buses.sfx.gain, dispose() {
      if (released) return;
      released = true;
      source?.disconnect();
      track.disconnect();
      if (--mixUsers) return;
      buses.music.disconnect();
      delete buses.music;
      buses.sfx.disconnect(musicEQ);
      musicEQ.disconnect(); musicEQ = null;
      buses.sfx.connect(sceneGate);
    } };
  }

  // 每图首次按主题优先，复入轮换，换图也避开上首。只有真正开播的曲目推进顺序。
  function terrainMusic(id) {
    const pool = fieldScores[id];
    if (!pool) return null;
    const start = ((recentScores.get(id) ?? -1) + 1) % pool.length;
    const index = pool[start] === previousScore ? (start + 1) % pool.length : start;
    return campaignMusic(pool[index], 0, null, () => recentScores.set(id, index));
  }

  // 短片只在本场缓存，按解码帧数预排相邻两段，车间整首播毕才交给洗牌袋。
  function segmentedMusic(c, urls, start, onEnded, started, preload) {
    const mix = musicMix(c), abort = new AbortController(), buffers = [], queue = [];
    let part = 0, offset = start, wanted = false, loading = false, first = true, releaseTimer;
    let level = 1, entry = 1.6, entryDelay = 0;
    // 战役按原选段循环。首轮换算成片号和片内秒数后，预排、暂停和结束回调共用同一接缝。
    let loopPart = 0, loopOffset = 0;
    const after = i => !onEnded && i + 1 === urls.length ? loopPart : i + 1;
    function advance(i) {
      part = after(i);
      offset = part === loopPart ? loopOffset : 0;
    }
    const active = () => wanted && !abort.signal.aborted && !document.hidden && document.hasFocus();

    // 一次只取一段。首段就绪即可开场，后续下载或解码完成时重新检查暂停、退场和焦点。
    async function loadPart(i) {
      loading = true;
      try {
        let bytes = i === 0 && preload ? await preload : null;
        preload = null;
        if (!bytes && !abort.signal.aborted) {
          const response = await fetch(urls[i], { signal: abort.signal, redirect: 'error' });
          if (!response.ok) throw Error(response.status);
          bytes = await response.arrayBuffer();
        }
        if (abort.signal.aborted) return;
        const data = await c.decodeAudioData(bytes);
        if (abort.signal.aborted) return;
        if (!(data.duration > 0 && data.duration < 30)) throw Error('配乐分段时长异常');
        buffers[i] = data;
        loading = false;
        schedule();
      } catch {
        // 预取失败不截断正在响的这一段。到接缝再取一次，仍失败才释放。退场取消也不打断淡出。
        loading = false;
        if (active() && !queue.length) dispose();
      }
    }
    function schedule() {
      if (!active() || queue.length >= 2) return;
      const last = queue.at(-1), i = last ? after(last.i) : part;
      // 车间的末段可能在失焦时播完。保留结束位置，恢复焦点后交给下一首，不能回头重播。
      if (i === urls.length) {
        if (!last) { dispose(); onEnded(); }
        return;
      }
      if (!buffers[i]) {
        if (!loading) loadPart(i);
        return;
      }
      // 例如第二幕的 41 秒起点，按每片实际帧长定位，不能把全曲秒数当成片内偏移。
      if (!last && offset >= buffers[i].duration) {
        offset -= buffers[i].duration;
        if (++part >= urls.length) return dispose();
        return schedule();
      }
      if (first) { loopPart = i; loopOffset = offset; }
      const node = c.createBufferSource(), from = !last ? offset : i === loopPart ? loopOffset : 0;
      node.buffer = buffers[i];
      node.connect(mix.input);
      // 交接点由实际解码帧长决定。结束回调只补排再下一段，不负责触发当前接缝。
      const now = c.currentTime, at = last ? Math.max(now, last.end) : now + 0.015;
      if (!last) {
        mix.music.cancelScheduledValues(now);
        mix.music.setValueAtTime(0, at);
        if (first && entryDelay) mix.music.setValueAtTime(0, at + entryDelay);
        mix.music.linearRampToValueAtTime(MUSIC_LEVEL * level, at + (first ? entryDelay + entry : 0.025));
        if (first) started();
        first = false;
      }
      queue.push({ node, i, at, from, end: at + node.buffer.duration - from });
      node.onended = () => {
        node.disconnect();
        queue.shift();
        advance(i);
        schedule();
      };
      node.start(at, from);
      if (!last) schedule();
    }

    // 主线程可能比声卡晚一帧处理结束事件。暂停时以真正响到的那一段为准，撤回已排好的下一段。
    function hold() {
      const now = c.currentTime;
      for (const q of queue) {
        if (now >= q.end) advance(q.i);
        else if (now >= q.at) { part = q.i; offset = q.from + now - q.at; }
        q.node.onended = null;
        q.node.stop();
        q.node.disconnect();
      }
      queue.length = 0;
    }
    // 分镜与开场号令只调本曲包络。下载中记录目标，实际起音才消耗淡入时间。
    function setLevel(value, seconds = .2, delay = 0) {
      level = Math.max(0, Math.min(1, value));
      if (first) { entry = seconds; entryDelay = delay; return; }
      const gain = mix.music, now = c.currentTime, from = gain.value;
      if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
      else { gain.cancelScheduledValues(now); gain.setValueAtTime(from, now); }
      if (delay) gain.setValueAtTime(from, now + delay);
      gain.linearRampToValueAtTime(MUSIC_LEVEL * level, now + delay + seconds);
    }
    function visibility() { if (active()) schedule(); else hold(); }
    function resume() { wanted = true; schedule(); }
    function pause() { wanted = false; hold(); }
    function dispose() {
      abort.abort();
      clearTimeout(releaseTimer);
      pause();
      buffers.length = 0;
      mix.dispose();
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', hold);
      window.removeEventListener('focus', visibility);
      window.removeEventListener('pagehide', dispose);
    }
    // 判胜即禁止新的起音。仍在等待首段或已经暂停时直接释放，切场不重新抬高正淡出的旧曲。
    function fadeOut(seconds = 1) {
      if (abort.signal.aborted) return;
      if (!active() || !queue.length || c.currentTime < queue[0].at || seconds <= 0) return dispose();
      abort.abort();
      const now = c.currentTime, gain = mix.music, level = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(level, now);
      gain.linearRampToValueAtTime(0, now + seconds);
      releaseTimer = setTimeout(dispose, seconds * 1000 + 30);
    }
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', hold);
    window.addEventListener('focus', visibility);
    window.addEventListener('pagehide', dispose);
    return { resume, pause, finish: fadeOut, fadeOut, dispose, setLevel };
  }

  // 配乐给开火与命中声留出空间，实际输出仍遵守玩家设置的总音量与静音。
  // 一场战役持有一个配乐控制器。预取不阻塞开战，暂停留住播放头，离场撤销载入和所有媒体连接。
  function campaignMusic(name, start = 0, onEnded = null, picked = null) {
    if (!Object.hasOwn(scores, name)) return null;
    const parts = scoreParts(name), c = ensure();
    const preload = name === 'Grand Exhibition' ? openingMusic : null;
    if (preload) openingMusic = null;
    const started = () => { previousScore = name; picked?.(); };
    if (c?.decodeAudioData) return segmentedMusic(c, parts, start, onEnded, started, preload?.then ? preload : null);

    // 无 Web Audio 的浏览器由原生媒体逐段接力，仍走原有音量、手势解锁与退出清理。
    if (!window.Audio) return null;
    const clip = preload && !preload.then ? preload : new Audio();
    let part = 0, loopPart = 0;
    const hidden = () => document.hidden || document.hasFocus?.() === false;
    let wanted = false, disposed = false, pending = false, blocked = false, mix, level = 1, envelope = null, queuedFade = null;
    const levelAt = (now) => envelope ? envelope.from + (level - envelope.from) * Math.max(0, Math.min(1, (now - envelope.at) / envelope.seconds)) : level;
    const clock = () => mix ? ctx.currentTime : performance.now() / 1000;
    let fadeFrame, releaseTimer;
    const volume = () => { clip.volume = mix ? 1 : (set.mute ? 0 : Math.max(0, Math.min(1, set.master * set.music * MUSIC_LEVEL * levelAt(clock())))); };
    musicVolumes.add(volume);
    volume();
    // 浏览器异步缓冲期间不提前消耗淡入时长，等音轨真正开始播放后再从起点平滑淡入。
    function startQueuedFade() {
      if (disposed || !queuedFade || clip.paused) return;
      const q = queuedFade;
      queuedFade = null;
      level = q.from;
      setLevel(q.to, q.seconds, q.delay);
    }
    function play() {
      if (disposed || !wanted || pending || blocked || hidden() || !clip.paused) return;
      pending = true;
      let result, interrupted = false;
      try { result = clip.play(); } catch (e) { pending = false; blocked = e.name !== 'AbortError'; return; }
      Promise.resolve(result).catch(error => {
        interrupted = error.name === 'AbortError';
        blocked = !interrupted;
      }).finally(() => {
        pending = false;
        if (disposed || !wanted || hidden()) clip.pause();
        // 暂停会中止尚未完成的 play；快速继续时旧请求结束后再续播，不等待额外手势。
        else if (interrupted) play();
        else if (!clip.paused) { started(); startQueuedFade(); }
      });
    }
    function resume() { if (!disposed) { wanted = true; play(); startQueuedFade(); } }
    function pause() { wanted = false; clip.pause(); }
    // 分镜音量独立于用户设置。延迟解码的配乐也从当前镜头要求的音量开始。
    function setLevel(value, seconds = 0.2, delay = 0) {
      // 同一渲染量子内连续设置时，AudioParam.value 仍可能是上次的值。保存包络才能保证黑场从零起音。
      const now = clock(), from = levelAt(now);
      const target = Math.max(0, Math.min(1, value));
      // 音轨尚未真正发声时，把淡入挂起到 playing 事件再执行，避免加载期间就把渐强耗尽。
      if (seconds > 0 && target > from && clip.paused) {
        queuedFade = { from, to: target, seconds, delay };
        level = from;
        envelope = null;
        if (!mix) { if (fadeFrame) cancelAnimationFrame(fadeFrame); volume(); return; }
        const gain = mix.music;
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(MUSIC_LEVEL * from, now);
        return;
      }
      queuedFade = null;
      level = target;
      envelope = seconds <= 0 && !delay ? null : { from, at: now + delay, seconds: Math.max(0.01, seconds) };
      if (!mix) {
        if (fadeFrame) cancelAnimationFrame(fadeFrame);
        const ramp = () => {
          volume();
          if (envelope && clock() < envelope.at + envelope.seconds) fadeFrame = requestAnimationFrame(ramp);
        };
        ramp();
        return;
      }
      const gain = mix.music;
      gain.cancelScheduledValues(now); gain.setValueAtTime(MUSIC_LEVEL * from, now);
      if (seconds <= 0 && !delay) { gain.setValueAtTime(MUSIC_LEVEL * level, now); return; }
      gain.setValueAtTime(MUSIC_LEVEL * from, now + delay);
      gain.linearRampToValueAtTime(MUSIC_LEVEL * level, now + delay + Math.max(0.01, seconds));
    }
    // 主线结算很短，旋律在判胜时便开始退下，给最后一击和人群起声留出空间。
    // 如果胜负已定才收到曲目，不再从头插进一小截。
    function finish(seconds) {
      setLevel(0, seconds);
    }
    function fadeOut(seconds = 0.9) {
      if (disposed || releaseTimer) return;
      if (!wanted || clip.paused || document.hidden) { dispose(); return; }
      finish(seconds);
      releaseTimer = setTimeout(dispose, seconds * 1000 + 30);
    }
    function gesture() { if (!disposed && wanted) { blocked = false; play(); } }
    function visibility() { if (hidden()) clip.pause(); else play(); }
    function dispose() {
      if (disposed) return;
      disposed = true;
      queuedFade = null;
      if (fadeFrame) cancelAnimationFrame(fadeFrame);
      if (releaseTimer) clearTimeout(releaseTimer);
      pause();
      clip.removeEventListener?.('playing', startQueuedFade);
      clip.onloadedmetadata = clip.onended = clip.onerror = null;
      clip.removeAttribute('src'); clip.load();
      mix?.dispose(); musicVolumes.delete(volume);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', visibility);
      window.removeEventListener('focus', visibility);
      window.removeEventListener('pointerdown', gesture, true);
      window.removeEventListener('keydown', gesture, true);
      window.removeEventListener('pagehide', dispose);
    }
    clip.preload = 'auto';
    // 在开始按钮的原生手势里先接好媒体与音频总线，播放请求可等待首段数据。
    mix = trialMix(clip);
    if (mix) mix.music.value = MUSIC_LEVEL * level;
    function seekStart() {
      if (disposed) return;
      if (start >= clip.duration && part + 1 < parts.length) {
        start -= clip.duration;
        clip.src = parts[++part];
        return;
      }
      // 首次定位后 start 已是片内秒数，回环直接取这一片，避免再下载被跳过的前几片。
      loopPart = part;
      clip.onloadedmetadata = null;
      clip.currentTime = Math.min(start, Math.max(0, clip.duration - 0.01));
      volume(); play();
    }
    clip.onloadedmetadata = seekStart;
    clip.onended = () => {
      if (disposed) return;
      if (++part === parts.length) {
        if (onEnded) { clip.onended = null; onEnded(); return; }
        part = loopPart;
        if (start) clip.onloadedmetadata = seekStart;
      }
      clip.src = parts[part];
      play();
    };
    clip.onerror = dispose;
    clip.addEventListener?.('playing', startQueuedFade);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', visibility);
    window.addEventListener('focus', visibility);
    window.addEventListener('pointerdown', gesture, true);
    window.addEventListener('keydown', gesture, true);
    window.addEventListener('pagehide', dispose);
    // 浏览器按需读取配乐。普通 HTTP 响应同样可播放，无需等待完整文件。
    if (!clip.src) clip.src = parts[0];
    // 预取可能在标题阶段就拿到了元数据，补做一次前导静音定位。
    if (clip.readyState >= 1) clip.onloadedmetadata();
    return { resume, pause, finish: fadeOut, dispose, fadeOut, setLevel };
  }

  // 序幕合成声只由音频时钟调度，不依赖物理倍速。每个控制器持有自己的发声节点，暂停和离场可一次回收。
  // 广播通过音高与元音共振峰组合成无语义发音，不使用真人语音或其他游戏的音轨。
  function cinematic(mix = 'A') {
    const c = ensure(), groups = new Map();
    // 序幕定版与试听台共用环境总线。早期混音仍可用于比较或解码未完成时的回退。
    const previous = mix === 'previous', echo = mix === 'B', long = mix === 'C';
    // 两个对照档保留各自的旧炮口；其余版本只在出膛后约四分之一秒内改变近声。
    const sharpBlast = !previous && mix !== 'soft';
    let effectLevel = 1, effectEnvelope = null;
    let blastAt = null, heardFor = 0;
    const effectAt = now => effectEnvelope ? effectEnvelope.from + (effectLevel - effectEnvelope.from) *
      Math.max(0, Math.min(1, (now - effectEnvelope.at) / effectEnvelope.seconds)) : effectLevel;
    function effects(value, seconds = 0.15, delay = 0) {
      if (!c) return;
      const gain = sceneGate.gain, now = c.currentTime, from = effectAt(now);
      effectLevel = Math.max(0, Math.min(1, value));
      effectEnvelope = seconds <= 0 && !delay ? null : { from, at: now + delay, seconds: Math.max(0.01, seconds) };
      gain.cancelScheduledValues(now); gain.setValueAtTime(from, now);
      if (!effectEnvelope) { gain.setValueAtTime(effectLevel, now); return; }
      gain.setValueAtTime(from, now + delay);
      gain.linearRampToValueAtTime(effectLevel, now + delay + effectEnvelope.seconds);
    }
    function stopGroup(name, seconds = 0.025) {
      if (!c) return;
      if (name === 'ring' && blastAt != null) {
        // 命中或暂停时解除听觉滤波。暂停恢复按已经听过的秒数续播，不能把慢镜里的物理秒当音频秒。
        const now = c.currentTime, hz = hearingFilter.frequency;
        heardFor = now - blastAt; blastAt = null;
        if (sharpBlast) {
          trim.gain.cancelScheduledValues(now);
          trim.gain.setValueAtTime(OUTPUT_TRIM, now);
        }
        hz.cancelScheduledValues(now);
        if (!previous && seconds > 0.1) {
          // 落点先听到低沉的车体冲击，再逐渐听清金属和碎片，避免一帧内全频齐响。
          hz.setValueAtTime(2300, now); hz.exponentialRampToValueAtTime(c.sampleRate / 2, now + 0.29);
        } else hz.setValueAtTime(c.sampleRate / 2, now);
      }
      for (const voice of groups.get(name) || []) {
        const now = c.currentTime;
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setTargetAtTime(0, now, Math.max(0.005, seconds / 4));
        for (const source of voice.sources) { try { source.stop(now + seconds); } catch (e) { /* 已自然结束的声部无需再停。 */ } }
      }
      // 退场时继续记账至实际停声。新一轮同名广播不继承旧组回调。
      groups.get(name)?.free?.retire();
      groups.delete(name);
    }
    function register(group, sources, nodes, gain, end, at, offset) {
      // 分镜仍按整组占一条反馈声部，全场按同拍节点上限计。先接纳再起声，避免已排的振荡器短暂越限。
      if (SA.AudioLab && !groups.has(group)) {
        const members = new Set();
        const cut = () => {
          if (groups.get(group) === members) stopGroup(group, 0);
          else for (const voice of members) for (const source of voice.sources) source.stop();
          members.free();
        };
        // 广播最多相邻两个元音和一个气口，吊装最多七层，耳压最多炮口、滚雷、空气和共鸣。
        const cost = group === 'host' ? 3 : group === 'load' ? 7 : 4;
        members.free = candidateDesk?.reserve('feedback', 'cinema/' + group, 3, c.currentTime, cut, cost);
        if (!members.free) {
          for (const node of nodes) node.disconnect();
          return;
        }
        groups.set(group, members);
      }
      if (offset == null) sources[0].start(at);
      else sources[0].start(at, offset);
      if (!groups.has(group)) groups.set(group, new Set());
      const voice = { sources, gain };
      const members = groups.get(group);
      members.add(voice);
      sources[0].onended = () => {
        for (const node of nodes) node.disconnect();
        if (members.delete(voice) && !members.size && members.free) {
          members.free();
          if (groups.get(group) === members) groups.delete(group);
        }
      };
      for (const source of sources) source.stop(end);
    }
    function tone(group, delay, duration, frequency, finish, volume, type = 'sine', cutoff = 2000, rising = false) {
      if (!c || c.state !== 'running' || set.mute) return;
      const at = c.currentTime + delay, source = c.createOscillator(), gain = c.createGain(), filter = c.createBiquadFilter();
      source.type = type; source.frequency.setValueAtTime(frequency, at);
      source.frequency.exponentialRampToValueAtTime(finish, at + duration);
      filter.type = 'lowpass'; filter.frequency.value = cutoff;
      gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(volume * (rising ? 0.14 : 1), at + Math.min(0.12, duration / 4));
      if (rising) gain.gain.linearRampToValueAtTime(volume, at + duration * 0.85);
      else gain.gain.linearRampToValueAtTime(volume * (group === 'ring' ? 0.6 : 1), at + duration * 0.65);
      gain.gain.linearRampToValueAtTime(0, at + duration);
      source.connect(filter).connect(gain).connect(buses.cinema);
      register(group, [source], [source, filter, gain], gain, at + duration + 0.02, at);
    }
    function host(short = false) {
      stopGroup('host');
      if (!c || c.state !== 'running' || set.mute) return;
      // 广播保留元音共振与短促辅音，主声高于现场底声，入场短句只用第一段气口。
      // 每项依次为起点、时长、起始音高、结束音高、起始元音、结束元音、重读力度。
      const phrases = [
        [0.07, 0.16, 142, 184, 0, 1, 0.82], [0.18, 0.25, 186, 154, 1, 2, 0.92],
        [0.4, 0.1, 130, 151, 3, 0, 0.65], [0.48, 0.12, 169, 224, 2, 1, 0.85],
        [0.65, 0.35, 202, 159, 0, 3, 1], [0.96, 0.13, 151, 186, 3, 2, 0.7],
        [1.07, 0.12, 172, 208, 1, 0, 0.75], [1.18, 0.19, 193, 154, 2, 1, 0.84],
        [1.42, 0.42, 186, 118, 0, 3, 1.02],
        [2.21, 0.28, 210, 261, 3, 0, 0.96], [2.46, 0.11, 228, 196, 1, 2, 0.73],
        [2.57, 0.15, 187, 244, 2, 3, 0.82], [2.7, 0.37, 245, 288, 0, 1, 1.05],
        [3.16, 0.11, 208, 235, 3, 2, 0.68], [3.27, 0.12, 256, 212, 1, 0, 0.81],
        [3.38, 0.18, 224, 277, 2, 1, 0.94], [3.6, 0.11, 250, 221, 3, 0, 0.76],
        [3.78, 0.7, 284, 174, 0, 2, 1.08],
      ], vowels = [[690, 1180], [330, 2110], [510, 1540], [290, 850]];
      const breathBuffer = c.createBuffer(1, Math.ceil(c.sampleRate * 0.12), c.sampleRate), breathData = breathBuffer.getChannelData(0);
      for (let i = 0; i < breathData.length; i++) breathData[i] = Math.random() * 2 - 1;
      for (const [index, [begin, duration, pitch, endPitch, vowel, nextVowel, stress]] of phrases.entries()) {
        if (short && begin >= 2) break;
        const at = c.currentTime + begin;
        const source = c.createOscillator(), gain = c.createGain(), high = c.createBiquadFilter();
        source.type = 'sawtooth';
        source.frequency.setValueAtTime(pitch * 0.8, at);
        source.frequency.exponentialRampToValueAtTime(pitch * 0.84, at + duration * 0.24);
        source.frequency.exponentialRampToValueAtTime(endPitch * 0.82, at + duration);
        high.type = 'highpass'; high.frequency.value = 130;
        const filters = vowels[vowel].map((frequency, formant) => {
          const filter = c.createBiquadFilter(); filter.type = 'bandpass'; filter.Q.value = formant ? 1.7 : 2;
          filter.frequency.setValueAtTime(frequency, at);
          filter.frequency.exponentialRampToValueAtTime(vowels[nextVowel][formant], at + duration * 0.8);
          source.connect(filter).connect(high); return filter;
        });
        gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(0.2 * stress, at + 0.035);
        gain.gain.linearRampToValueAtTime(0.14 * stress, at + duration * 0.68);
        gain.gain.linearRampToValueAtTime(0, at + duration);
        high.connect(gain).connect(buses.cinema);
        register('host', [source], [source, ...filters, high, gain], gain, at + duration + 0.02, at);
        if ([0, 3, 6, 9, 12, 14, 17].includes(index)) {
          // 摩擦辅音和送气只占很短的起音，经扩声器频段过滤后与元音黏在一起。
          const breath = c.createBufferSource(), shape = c.createGain(), filter = c.createBiquadFilter();
          breath.buffer = breathBuffer; filter.type = 'bandpass'; filter.frequency.value = index % 2 ? 1300 : 1900; filter.Q.value = 0.6;
          shape.gain.setValueAtTime(0, at); shape.gain.linearRampToValueAtTime(0.014 * stress, at + 0.02);
          shape.gain.exponentialRampToValueAtTime(0.0001, at + 0.082);
          breath.connect(filter).connect(shape).connect(buses.cinema);
          register('host', [breath], [breath, filter, shape], shape, at + 0.1, at);
        }
      }
    }
    function load(elapsed = 0) {
      stopGroup('load');
      // 五秒装填在 4.8 秒前结束所有低频尾声。暂停恢复只合成剩余阶段，不能把完整起吊从头再播。
      for (const [at, duration, from, to, volume, type, cutoff, rising] of [
        [0, 4.77, 34, 48, 0.09, 'sine', 180, true], [0.05, 4.7, 67, 92, 0.08, 'triangle', 510, true],
        [0.12, 4.6, 109, 148, 0.09, 'triangle', 780, true], [1.83, 2.87, 183, 126, 0.07, 'triangle', 800, true],
        [2.52, 2.16, 327, 221, 0.035, 'sawtooth', 940, true], [3.68, 1, 96, 66, 0.13, 'triangle', 620, true],
        [3.76, 0.91, 223, 155, 0.055, 'sawtooth', 850, true],
      ]) {
        const consumed = Math.max(0, elapsed - at), remaining = duration - consumed;
        if (remaining <= 0) continue;
        const frequency = from * (to / from) ** (consumed / duration);
        tone('load', Math.max(0, at - elapsed), remaining, frequency, to, volume, type, cutoff, rising);
      }
    }
    // 用很窄的一束空气声表现耳内共鸣。左右声道各自发散，频带缓慢下移，保留耳压而不拉长尖哨音。
    function earWash(age) {
      const duration = echo ? 3.65 : long ? 6.65 : 5.25;
      if (age >= duration) return;
      const now = c.currentTime, end = blastAt + duration;
      const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
      const air = c.createBuffer(2, Math.ceil(c.sampleRate * 1.37), c.sampleRate);
      // 固定噪声种子，重复试听时不会因一次随机峰值误判。与战斗随机数完全分离。
      let seed = 173;
      for (let side = 0; side < 2; side++) {
        const samples = air.getChannelData(side);
        for (let i = 0; i < samples.length; i++) {
          seed = Math.imul(seed, 1664525) + 1013904223 | 0;
          samples[i] = seed / 2147483648;
        }
      }
      source.buffer = air; source.loop = true;
      const center = echo ? 760 : long ? 1560 : 1130, strength = echo ? 0.15 : long ? 0.26 : 0.23;
      filter.type = 'bandpass'; filter.Q.value = echo ? 6 : long ? 42 : 21;
      filter.frequency.setValueAtTime(center * (1 - 0.18 * age / duration), now);
      filter.frequency.linearRampToValueAtTime(center * 0.82, end);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(strength * (1 - age / duration), Math.min(end, now + (age ? 0.05 : 0.43)));
      gain.gain.linearRampToValueAtTime(0, end);
      source.connect(filter).connect(gain).connect(buses.cinema);
      register('ring', [source], [source, filter, gain], gain, end, now, age % air.duration);
      // B 只留受震的空气与空间反射。A 和 C 的单音比旧版轻约 12–16 分贝，并随共鸣退去。
      if (!echo) tone('ring', Math.max(0, 0.19 - age), duration - Math.max(0.19, age),
        center * (1 - 0.09 * age / duration), center * 0.91, (long ? 0.0054 : 0.0036) * (1 - age / duration), 'sine', 2600);
    }
    function ring(resume = false, recorded = false) {
      stopGroup('ring');
      if (!c || c.state !== 'running' || set.mute) return;
      const now = c.currentTime, age = resume ? heardFor : 0, hz = hearingFilter.frequency;
      blastAt = now - age;
      // 放过炮口的脆响，再把外界压成隔着耳膜的闷声。弹丸下落时先听清人群中频，命中才放回全频。
      hz.cancelScheduledValues(now);
      // 贴耳版的耳压、震荡和风压已经混入炮口。仅让看台和机械随 23% 高频耳鸣逐渐模糊再恢复。
      const fieldHz = strength => c.sampleRate / 2 * (360 / c.sampleRate) ** (Math.log1p(10 * strength) / Math.log(11));
      const curve = recorded ? [[1.38, fieldHz(0.23)], [4.1, fieldHz(0.23 * 0.78)], [6.5, fieldHz(0.23 * 0.32)], [8.9, fieldHz(0)]] :
        previous ? [[0.31, 460], [2.6, 690], [5.1, 1280], [6.55, 3000]] :
        [[0.27, echo ? 520 : 310], [2.6, echo ? 770 : 480], [5.1, long ? 640 : 890], [6.55, long ? 980 : 1350]];
      // 暂停可能落在任意两点之间。按指数斜坡求出当时频率，从这里接回剩余曲线。
      const openUntil = recorded ? 0.9 : sharpBlast ? 0.205 : 0.105;
      let from = openUntil, frequency = c.sampleRate / 2;
      for (const [at, cutoff] of curve) {
        if (at > age) {
          if (age > from) frequency *= (cutoff / frequency) ** ((age - from) / (at - from));
          break;
        }
        from = at; frequency = cutoff;
      }
      hz.setValueAtTime(frequency, now);
      if (age < openUntil) hz.setValueAtTime(frequency, blastAt + openUntil);
      for (const [at, cutoff] of curve) if (at > age) hz.exponentialRampToValueAtTime(cutoff, blastAt + at);
      if (recorded) return;
      // 原重炮负责低频，另取炮声里短促的爆裂部分。只在击发时触发，暂停恢复不补第二次。
      const crack = sharpBlast && !resume && buffers.get('cannon.fire#2');
      if (crack) {
        // 只在出膛时借用一部分输出余量，保留近声力度。压缩器和玩家的音量设置始终生效。
        trim.gain.setValueAtTime(OUTPUT_TRIM, now);
        trim.gain.linearRampToValueAtTime(0.87, now + 0.012);
        trim.gain.setValueAtTime(0.87, now + 0.20);
        trim.gain.linearRampToValueAtTime(OUTPUT_TRIM, now + 0.26);
        const source = c.createBufferSource(), cut = c.createBiquadFilter(), gain = c.createGain();
        source.buffer = crack;
        cut.type = 'highpass'; cut.frequency.value = 450; cut.Q.value = 0;
        gain.gain.setValueAtTime(2.4, now);
        gain.gain.setValueAtTime(2.4, now + 0.115);
        gain.gain.linearRampToValueAtTime(0, now + 0.26);
        source.connect(cut).connect(gain).connect(buses.sfx);
        reflect(gain, 1.7, true);
        register('ring', [source], [source, cut, gain], gain, now + 0.26, now);
      }
      // 近场主炮保留原速起爆。单独拉长已有的滚雷录音，和看台反射一起通过同一层听觉滤波。
      const rumble = buffers.get('boom.big#0'), rate = previous ? 0.51 : echo ? 0.65 : 0.47;
      if (rumble && age * rate < rumble.duration) {
        const source = c.createBufferSource(), gain = c.createGain(), end = blastAt + rumble.duration / rate;
        source.buffer = rumble; source.playbackRate.value = rate;
        gain.gain.setValueAtTime(0, now);
        const pressure = previous ? 0.9 : echo ? 0.76 : long ? 0.95 : 1.24;
        gain.gain.linearRampToValueAtTime(pressure * (1 - age * rate / rumble.duration), Math.min(end, now + 0.08));
        gain.gain.linearRampToValueAtTime(0, end);
        source.connect(gain).connect(buses.sfx);
        register('ring', [source], [source, gain], gain, end, now, age * rate);
      }
      if (!previous) return earWash(age);
      // 上一版的双正弦只留给开发对照，便于在同一声量下判断高频是否过亮。
      for (const [start, duration, from, to, level] of [[0.125, 7.7, 2320, 2120, 0.022], [0.18, 4.2, 2327, 2210, 0.006]]) {
        const used = Math.max(0, age - start);
        if (used < duration) tone('ring', Math.max(0, start - age), duration - used, from * (to / from) ** (used / duration), to, level * (1 - used / duration), 'sine', 4200);
      }
    }
    function stop() {
      // 极短的耳鸣已自然结束时，场馆还在恢复。此时再次暂停也要记下听觉进度。
      if (blastAt != null) stopGroup('ring');
      for (const name of [...groups.keys()]) stopGroup(name);
      if (c) {
        hearingFilter.frequency.cancelScheduledValues(c.currentTime);
        hearingFilter.frequency.setValueAtTime(c.sampleRate / 2, c.currentTime);
      }
      effects(1, 0.03);
    }
    const controller = { effects, host, load, ring, stopGroup, stop, dispose() { stop(); cinematicUsers.delete(controller); } };
    cinematicUsers.add(controller);
    return controller;
  }

  // 战役与试听台共用这组相对音量。暂停配乐时保留同一份音效，方便原地对比。
  // 近炮保留冲击，撞甲和二次破口依次让位，装填与合锁从持续机械声里突出来。
  const PREVIEW_GAIN = {
    'trial.field.fire.mg': 0.56, 'trial.steel.bullet': 0.39,
    'trial.field.fire.light': 0.55, 'trial.field.fire.medium': 0.45, 'trial.blast': 0.62,
    'trial.steel.shell': 0.46, 'trial.steel.tear': 0.3, 'trial.steel.split': 0.38,
    'trial.steel.ram': 0.58, 'trial.burst': 0.54, 'trial.crush': 0.5, 'trial.crowd.salute': 0.48,
    'trial.stand.crowd': 0.48, 'trial.field.drive': 0.52, 'trial.haul': 0.6, 'trial.yard.tread': 0.66,
    'trial.track.roll': 0.66, 'trial.track.link': 0.66, 'trial.track.chuff': 0.66, 'trial.track.knock': 0.66,
    'trial.track.low': 0.66, 'trial.track.high': 0.66, 'trial.track.idle': 0.66,
    'trial.open': 0.84, 'trial.feed': 0.84, 'trial.seat': 0.84, 'trial.lock': 0.84,
    'cannon.hit': 0.55, 'boom.big': 0.6,
  };
  function previewGain(name) {
    if (!buses?.music) return 1;
    // 大看台领喊、跟声与掌声会同时持续数秒；后巷人少，保留更近的个体回应。
    if (PREVIEW_GAIN[name] != null) return PREVIEW_GAIN[name];
    if (name.startsWith('trial.crowd.alley.')) return 0.42;
    return name.startsWith('trial.crowd.') ? 0.26 : 1;
  }

  // 使用音频时钟安排短暂退让与平滑恢复。密集爆炸只更新同一条包络，不排队叠加静音。
  function duck(depth = 0) {
    if (!ctx || !ambientFilter) return;
    const now = ctx.currentTime;
    if (depth && now < duckUntil && depth <= duckDepth) return;
    duckDepth = depth;
    duckUntil = now + (depth ? 0.05 + 0.12 * depth : 0);
    function ramp(param, low, home, tail = false) {
      // 明确钉住此刻的值，再开始新包络。连续重击会打断指数恢复，不能从上一次起点补算斜坡。
      const v = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(v, now);
      // 先放过撞击头部，避免强击被自己的包络吞掉。尾段只调一次，连锁爆炸不叠乘。
      if (tail && depth) param.linearRampToValueAtTime(home, now + 0.054);
      param.linearRampToValueAtTime(low, now + (depth ? (tail ? 0.096 : 0.014) : 0.06));
      if (depth) param.setTargetAtTime(home, duckUntil + (tail ? 0.065 : 0), 0.06 + depth * 0.105);
    }
    ramp(buses.ambient.gain, 1 - depth, 1);
    ramp(ambientFilter.frequency, 560 + 17440 * (1 - depth) ** 2, 18000);
    if (!depth || depth >= 0.78) {
      const k = Math.max(0, (depth - 0.7) / 0.3);
      ramp(buses.field.gain, 1 - k * 0.76, 1, true);
      ramp(fieldFilter.frequency, depth ? 3900 - k * 3200 : 18000, 18000, true);
    }
  }
  // 浏览器要求用户先点一下或按一下键才能出声：挂一次就够
  function unlock() {
    const c = ensure();
    if (c?.state === 'suspended') c.resume()?.catch(() => {}); // 本次手势未获准时等下一次。
  }
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { capture: true, passive: true });

  // 听到当前动作优先于预热下一种声音，同组先取一个可用变体。下载和解码共享名额，
  // 防止百余个请求在切入战斗时挤占脚本通道，或在同一帧集中产生解码回调。
  const queues = [new Set(), new Set(), new Set()];
  const retryAfter = new Map(), unavailable = Promise.resolve(null);
  let downloads = 0, scheduled = false, starting = !!SA.gameReady;
  // 唯一的在途请求可能很慢。主程序就绪后主动扩容，不依赖它先返回。
  SA.gameReady?.then(() => { starting = false; if (loading.size) schedule(); });
  // 车间还在下载时先取一条。常规后台保留三个名额，点播可以用第四个名额，
  // 避免突发的菜单确认或分镜短声排在多条长录音之后。
  function capacity() { return starting ? 1 : queues[0].size ? 4 : 3; }
  function schedule() {
    if (!scheduled && downloads < capacity()) { scheduled = true; Promise.resolve().then(pump); }
  }
  function pump() {
    scheduled = false;
    while (downloads < capacity()) {
      const q = queues.find(group => group.size);
      if (!q) break;
      const task = q.values().next().value;
      q.delete(task);
      task.rank = -1;
      downloads++;
      download(task.url).then(buf => {
        if (buf) buffers.set(task.key, buf);
        else retryAfter.set(task.key, performance.now() + 5000);
        loading.delete(task.key);
        downloads--;
        task.resolve(buf);
        pump();
      });
    }
  }

  // 故障音效不阻塞队列。原生媒体仍用原 HTTP 地址，不能替换成 blob 地址。
  function download(url) {
    let timer, clip, expired = false;
    return new Promise((resolve, reject) => {
      const controller = ctx && typeof AbortController !== 'undefined' ? new AbortController() : null;
      timer = setTimeout(() => {
        expired = true;
        resolve(null);
        controller?.abort();
        if (clip) { clip.removeAttribute('src'); clip.load(); }
      }, 120000);
      if (ctx) {
        fetch(url, { signal: controller?.signal, priority: 'low' })
          .then(r => !expired && r.ok ? r.arrayBuffer() : null)
          .then(ab => !expired && ab ? ctx.decodeAudioData(ab, resolve, reject) : resolve(null))
          .catch(reject);
      } else {
        clip = new Audio();
        clip.onloadeddata = () => resolve(clip);
        clip.onerror = reject;
        clip.preload = 'auto';
        clip.src = url;
      }
    }).catch(() => null).finally(() => {
      clearTimeout(timer);
      if (clip) clip.onloadeddata = clip.onerror = null;
    });
  }

  function fetchBuf(name, i, rank = 0) {
    const key = `${name}#${i}`;
    if (buffers.has(key)) return Promise.resolve(buffers.get(key));
    const pending = loading.get(key);
    if (pending) {
      // 已排队的变体被点播时提到前面，在途录音仍只取一次。
      if (pending.rank > rank) {
        queues[pending.rank].delete(pending);
        pending.rank = rank;
        queues[rank].add(pending);
        schedule();
      }
      return pending.promise;
    }
    // 持续声即使缺失也会每帧被请求。短暂冷却后由下一次实际需要触发重试。
    if (retryAfter.has(key)) {
      if (performance.now() < retryAfter.get(key)) return unavailable;
      retryAfter.delete(key);
    }
    const c = ensure();
    if (BANK[name]?.synth) {
      // 无 Web Audio 的兼容端保留原有录音，避免将合成条目误当作不存在的 WAV 请求。
      if (!c?.createBuffer) return unavailable;
      const buf = terrainBuffer(c, name, BANK[name].synth);
      buffers.set(key, buf);
      return Promise.resolve(buf);
    }
    if (!c && !window.Audio) return unavailable;
    const task = { key, url: base + file(name, i), rank };
    task.promise = new Promise(resolve => { task.resolve = resolve; });
    loading.set(key, task);
    queues[rank].add(task);
    schedule();
    return task.promise;
  }
  // 只调整当前动作所需的首个变体，不等待备用音色，也不额外发起重复请求。
  function prime(...names) {
    for (const name of names) if (BANK[name]) fetchBuf(name, 0);
  }

  // 仍按调用者的组和变体顺序返回全部结果，显式等待时也要等到最后一条解码完成。
  // 四条喷流只在双方装有相应武器或战报提供试射时读取。
  function load(names = Object.keys(BANK).filter(name => !/^(trial|war|jet|terrain)\./.test(name) && BANK[name].bus !== 'score')) {
    return Promise.all(names.flatMap(n => BANK[n] ? Array.from({ length: BANK[n].n },
      (_, i) => fetchBuf(n, i, i ? 2 : names.length === 1 ? 0 : 1)) : []));
  }

  // 某一条变体就绪即可用本组。和静音、合并、声部已满分开判断，限流时不补播另一个声音。
  function ready(name) {
    if (!BANK[name]) return false;
    for (let i = 0; i < BANK[name].n; i++) if (buffers.has(`${name}#${i}`)) return true;
    return false;
  }

  // 首次达成有时紧跟切页。只在本页短暂等待解码，静音、离页或有了更新的乐句就放弃。
  let menuTicket = 0;
  function menuCue(name) {
    const ticket = ++menuTicket, page = SA.current, start = performance.now();
    if (set.mute) return;
    if (ready(name)) return play(name);
    load([name]).then(() => {
      if (ticket === menuTicket && page === SA.current && ready(name) && performance.now() - start < 450)
        play(name);
    });
  }
  function stopScore(keepEntry = false) {
    menuTicket++;
    for (const [src, info] of voices) {
      if (BANK[info.name].bus !== 'score') continue;
      if (keepEntry && (info.name === 'cue.call' || info.name === 'cue.muster')) continue;
      if (!ctx) { stopClip(src); continue; }
      info.g.gain.setTargetAtTime(0, ctx.currentTime, 0.024);
      src.stop(ctx.currentTime + 0.12);
      voices.delete(src);
      recent.delete(info.name);
    }
  }

  // 同场只建一条立体声卷积通路。定位前取一份近声，让左右看台都能收到场边的一击。
  // 回声独立于短声声部和瞬时压低包络，停火或重击时也能自然散去，仍受音效音量控制。
  function reflect(source, level, stand) {
    const impulse = buffers.get(stand ? 'trial.stand.space#0' : 'trial.yard.space#0');
    if (!impulse || !ctx.createConvolver) return;
    if (!yard) {
      const room = ctx.createConvolver(), tail = ctx.createGain();
      room.normalize = false;
      room.buffer = impulse;
      // 解码会把 32 kHz 的响应重采样到声卡频率。按样本间隔补偿卷积求和的增益。
      tail.gain.value = 32000 / ctx.sampleRate;
      room.connect(tail); tail.connect(buses.sfx);
      yard = { room, tail };
    }
    const send = ctx.createGain();
    // 连射会把场地反射铺满整段旋律。试听时少送回声，近声的方位和起音保持不变。
    send.gain.value = level * (buses.music ? 0.45 : 1);
    source.connect(send); send.connect(yard.room);
    return send;
  }

  // o：x（0～1，屏幕上的横向位置 → 左右声道）、vol（0～1 额外音量）、pitch（音高倍率）、v（指定变体）
  function play(name, o = {}) {
    const b = BANK[name];
    if (!b || set.mute) return null;
    const c = ensure();
    if (c ? c.state !== 'running' : !window.Audio) return null;
    const now = c ? c.currentTime : performance.now() / 1000;
    // 同侧多门齐射仍合成一声。双方同时开火时保留左右两处起音。
    const r = recent.get(name);
    if (r && now - r.t < 0.03 && !(b.bus === 'ui' && o.delay > 0) && !(/^(cannon\.eject$|jet\.|war\.|trial\.(blast$|field\.|yard\.|stand\.|steel\.|track\.))/.test(name) && Math.abs(r.x - o.x) > 0.2)) {
      if (r.g) r.g.gain.value = Math.min(r.g.gain.value * 1.25, r.max);
      return null;
    }
    const n = live.get(name) || 0;
    if (n >= (b.limit || 4)) return null;
    // 同场试听固定录音、音高和循环切入点，让改动前后共用同一发近场炮声。
    const audition = !SA.RELEASE && !!SA.queenPreview;
    const score = b.bus === 'score';
    let v = o.v ?? (audition || score ? 0 : Math.floor(Math.random() * b.n));
    if (!audition && o.v == null && b.n > 1 && v === lastVar.get(name)) v = (v + 1) % b.n;   // 不连着放同一个变体
    // 试听工具选择的本地录音只借本次播放的声部和音量设置，不覆盖缓存中的正式录音。
    const sample = !SA.RELEASE && c && o.sample;
    let buf = sample || buffers.get(`${name}#${v}`);
    if (!buf) {
      fetchBuf(name, v);
      // 暂缺随机变体时找同组可用录音。明确指定的音色保持不变，迟到的加载也不补播。
      if (o.v == null) for (let i = 0; i < b.n; i++) {
        buf = buffers.get(`${name}#${i}`);
        if (buf) { v = i; break; }
      }
      if (!buf) return null;
    }
    if (!c && voices.has(buf)) return null;
    if (score) stopScore();
    lastVar.set(name, v);
    // 原生媒体没有音频时钟，仍以六个播放元素为限，旧元素立即暂停再换入。
    const priority = b.bus === 'ui' || score ? 3 : o.priority ?? 1;
    const slot = c ? reserveEffect(priority) : now;
    if (slot == null) return null;
    if (!c && voices.size >= 6) {
      let victim = null, lowest = priority;
      for (const [old, info] of voices) if (info.priority < lowest) { lowest = info.priority; victim = old; }
      if (!victim) return null;
      stopClip(victim);
    }
    const vol = b.vol * (o.vol == null ? 1 : o.vol) * previewGain(name);
    // 无 Web Audio 时只播预载完成的一次声。每份录音复用一个元素，不做循环、声像或动态滤波。
    if (!c) {
      const info = { name, priority, vol };
      buf.volume = clipVolume(info);
      if (buf.currentTime > 0) buf.currentTime = 0;
      voices.set(buf, info);
      live.set(name, (live.get(name) || 0) + 1);
      recent.set(name, { t: now, x: o.x });
      buf.onended = () => stopClip(buf);
      buf.play()?.catch(() => { if (voices.get(buf) === info) stopClip(buf); });
      return buf;
    }
    const src = c.createBufferSource(); src.buffer = buf;
    const combatVary = !sample && !score && !audition && b.bus !== 'ui' && b.bus !== 'cinema'
      && !/^(war\.voice|trial\.crowd|trial\.venue|cue\.|engine\.|track\.roll)/.test(name);
    const pitchSpread = combatVary ? Math.max(b.pitch || 0, 0.1) : (b.pitch || 0);
    src.playbackRate.value = sample || score || b.fixedPitch ? 1 : (o.pitch || 1) * (audition ? 1 : 1 + (Math.random() * 2 - 1) * pitchSpread);
    const g = c.createGain(); g.gain.value = vol;
    // 停喷时让尾段与仍在淡出的气柱短暂交叠，保留录音里的回弹和关阀声。
    if (b.tail && o.offset) { g.gain.value = 0; g.gain.setTargetAtTime(vol, now, 0.01); }
    // 巨炮装填的机械录音必须在闭锁后的停顿前收尽，连降调后被拉长的尾巴也不能跨过这一拍。
    if (o.stopIn > 0) {
      g.gain.setValueAtTime(vol, now + Math.max(o.delay || 0, o.stopIn - 0.09));
      g.gain.linearRampToValueAtTime(0, now + o.stopIn);
    }
    // 保留每发的头部，收短钢板振铃与枪声尾巴，避免与下一发及旋律挤在一起。
    const rapid = buses.music && (name === 'trial.steel.bullet' || name === 'trial.field.fire.mg');
    if (rapid) g.gain.setTargetAtTime(0, now + 0.075, 0.038);
    // 自动结算前收住长欢呼和迟来的跟声。每条声部共用留场终点，暂停或手动离场仍立即清理。
    if (o.endIn > 0) g.gain.setTargetAtTime(0, now + Math.max(0, o.endIn - 0.96), 0.285);
    const nodes = [src, g];
    let node = src;
    // o.lp：低通（Hz），滤掉刺耳的高频（履带、脚步用）
    const lp = rapid ? Math.min(o.lp || 18000, 5800) : o.lp;
    if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.5; node.connect(f); node = f; nodes.push(f); }
    node.connect(g); node = g;
    if (o.space && !sample) { const send = reflect(g, o.space, o.stand); if (send) nodes.push(send); }
    // 连破后立即分胜负时，上一声反应让位给完整胜利人声。只淡出已响的观众，不动炮尾和现场底声。
    if ((name.startsWith('trial.venue.') || name.startsWith('war.voice.')) && name.endsWith('.win')) {
      for (const old of voices.values()) {
        if (old.name.endsWith('.react') || (old.name.startsWith('trial.crowd.') && old.name !== 'trial.crowd.salute'))
          old.g.gain.setTargetAtTime(0, now, 0.07);
      }
    }
    // 新一片人群起声时，让已响的长欢呼稍退到后面。保留尾巴，不动炮声、礼炮和现场底声。
    if (name === 'trial.crowd.alley.rise' || name === 'trial.crowd.qual.rise') {
      for (const old of voices.values()) {
        if (old.name.startsWith('trial.crowd.') && old.name !== 'trial.crowd.salute' && now - old.started > 0.28)
          old.g.gain.setTargetAtTime(old.g.gain.value * 0.56, now, 0.105);
      }
    }
    // 只收本次命中所指的炮声尾部。按声音实例查找，不能把敌方同时发出的同档炮声一起压下去。
    if (o.tailOf) {
      const shot = voices.get(o.tailOf);
      if (shot && now - shot.started > 0.12) {
        const steel = name.startsWith('trial.steel.');
        shot.g.gain.setTargetAtTime(shot.g.gain.value * (steel ? 0.27 : 0.48), now, steel ? 0.014 : 0.025);
      }
    }
    if (Number.isFinite(o.x) && c.createStereoPanner) { const pan = c.createStereoPanner(); pan.pan.value = Math.max(-0.8, Math.min(0.8, (o.x - 0.5) * 1.6)); node.connect(pan); node = pan; nodes.push(pan); }
    const cue = name.startsWith('mechanism.') || name === 'steam.hiss';
    node.connect(buses[b.bus || (o.ambient ? 'ambient' : cue ? 'sfx' : 'field')]);
    live.set(name, n + 1);
    voices.set(src, { g, priority, name, started: now, nodes });
    src.onended = () => {
      voices.delete(src);
      live.set(name, Math.max(0, (live.get(name) || 1) - 1));
      for (const item of nodes) { try { item.disconnect(); } catch (_) { /* 已断开的节点无需再次处理。 */ } }
    };
    // 分镜的闭锁和看台跟声可提前排在音频时钟上。暂停会和普通一次声一起取消它们。
    startEffect(src, Math.max(slot, now + Math.max(0, o.delay || 0)), o.offset || 0);
    if (o.stopIn > 0) {
      const end = now + o.stopIn + 0.01;
      voices.get(src).end = end;
      src.stop(end);
    }
    recent.set(name, { t: now, x: o.x, g, max: Math.min(1.6, vol * 1.8) });
    return src;
  }
  // 持续声（发动机、蒸汽嘶）：同一个 key 只放一条，循环到 stop；o.rate = 播放速度（同时变调），o.x = 左右位置
  function loop(name, key, o = {}) {
    if (loops.has(key)) { setLoop(key, o); return; }
    const b = BANK[name], c = ensure();
    // 原生媒体不能指定环点。复用预载的一次声，下一次实际喷射才允许重新起音。
    if (!c && b?.tail) {
      const clip = play(name, o);
      if (clip) { loops.set(key, { clip }); voices.get(clip).key = key; }
      return;
    }
    if (!b || !c || c.state !== 'running' || set.mute) return;
    const buf = buffers.get(`${name}#0`);
    if (!buf) { fetchBuf(name, 0); return; }
    const slot = reserveEffect(2);
    if (slot == null) return;
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.playbackRate.value = o.rate || 1;
    if (b.loopEnd) { src.loopStart = b.loopStart; src.loopEnd = b.loopEnd; }
    // 循环声每帧会更新，首次起音和后续调速共用同一份基准音量。
    const base = b.vol * previewGain(name);
    const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(base * (o.vol == null ? 1 : o.vol), c.currentTime, b.loopEnd ? 0.003 : 0.06);
    // 低通（o.lp，Hz）：去掉刺耳的高频，听着更暖
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp || 20000; lp.Q.value = 0.5;
    let node = g; src.connect(lp); lp.connect(g);
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    if (pan) { pan.pan.value = o.x != null ? Math.max(-0.8, Math.min(0.8, (o.x - 0.5) * 1.6)) : 0; g.connect(pan); node = pan; }
    node.connect(buses[b.bus || 'ambient']);
    // 履带与看台从随机位置切入，避免两车同步刮擦或每次进场总听见相同的一段人群声。
    const varyStart = name.startsWith('terrain.amb.') || name.startsWith('war.amb.') || name === 'trial.yard.tread' || name === 'trial.track.roll' || name === 'trial.track.idle' || name === 'trial.stand.crowd' || name === 'trial.crowd.alley.bed';
    src.onended = () => {
      try { src.disconnect(); lp.disconnect(); g.disconnect(); pan?.disconnect(); } catch (_) { /* 结束回收允许节点已经断开。 */ }
      if (loops.get(key)?.src === src) loops.delete(key);
    };
    startEffect(src, slot, varyStart && (SA.RELEASE || !SA.queenPreview) ? Math.random() * buf.duration : 0);
    loops.set(key, { src, g, pan, lp, base, name, options: o });
  }
  // 实时调一条循环：音量、播放速度、左右位置都平滑过渡（不咔哒）
  function setLoop(key, o = {}) {
    const L = loops.get(key);
    if (!L || !ctx) return;
    if (BANK[L.name].tail) L.options = o;
    const t = ctx.currentTime;
    if (o.vol != null) L.g.gain.setTargetAtTime(L.base * o.vol, t, 0.06);
    if (o.rate != null) L.src.playbackRate.setTargetAtTime(Math.max(0.3, Math.min(3, o.rate)), t, 0.08);
    if (o.x != null && L.pan) L.pan.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, (o.x - 0.5) * 1.6)), t, 0.08);
    if (o.lp != null && L.lp) L.lp.frequency.setTargetAtTime(o.lp, t, 0.1);
  }
  // 只有正常松手或脱靶才接录好的尾段。暂停、静音与离场统一直接淡出。
  function stop(key, release = false) {
    const L = loops.get(key);
    if (!L) return;
    if (L.clip) { stopClip(L.clip); return; }
    L.g.gain.setTargetAtTime(0, ctx.currentTime, 0.018); L.src.stop(ctx.currentTime + 0.1);
    loops.delete(key);
    if (release && BANK[L.name].tail) play(L.name, { ...L.options, offset: BANK[L.name].tail });
  }
  const stopAll = () => { for (const k of [...loops.keys()]) stop(k); };
  // 原生媒体在暂停时不会自动触发 ended，必须同时释放名额，防止下一场被旧声部挡住。
  function stopClip(clip) {
    const info = voices.get(clip);
    if (!info) return;
    clip.onended = null;
    clip.pause();
    if (info.key) loops.delete(info.key);
    voices.delete(clip);
    live.set(info.name, live.get(info.name) - 1);
  }
  // 暂停和离场不能让上一场的余响、循环或压低包络串到下一场。菜单按钮仍在独立通道响。
  function stopEffects() {
    menuTicket++;
    for (const controller of cinematicUsers) controller.stop();
    if (!ctx) {
      for (const [clip, info] of voices) if (set.mute || BANK[info.name].bus !== 'ui') stopClip(clip);
      return;
    }
    stopAll();
    duck(0);
    const now = ctx.currentTime;
    // 未起音的直接取消。已起音的快速收束，重复暂停也不能用第二次 stop 延长原来的截止时间。
    lastSubAt = -Infinity;
    for (const [src, synth] of effects) {
      if (!synth) continue;
      const end = now < synth.at ? now : now + 0.06;
      if (end >= synth.end) continue;
      if (synth.gain.cancelAndHoldAtTime) synth.gain.cancelAndHoldAtTime(now);
      else synth.gain.cancelScheduledValues(now);
      synth.gain.setTargetAtTime(0, now, 0.008);
      src.stop(end);
      synth.end = end;
    }
    // 淡出后丢弃这场的响应，恢复时新建空的卷积器，旧尾音不会重新响起来。
    if (yard) {
      const oldYard = yard;
      oldYard.tail.gain.setTargetAtTime(0, now, 0.012);
      yard = null;
      try { oldYard.room.disconnect(); oldYard.tail.disconnect(); } catch (_) { /* 回声总线已经断开时无需重复处理。 */ }
    }
    for (const [src, info] of voices) {
      if (BANK[info.name].bus === 'ui') continue;
      info.g.gain.setTargetAtTime(0, now, 0.012);
      src.stop(Math.min(now + 0.07, info.end ?? Infinity));
      voices.delete(src);
      recent.delete(info.name);
    }
  }
  // 揭晓零件时敲出四个短音，最后一音多留一点余响。与界面共用音量和静音开关。
  function rewardChime() {
    const c = ensure();
    if (!c || set.mute) return;
    const now = c.currentTime;
    [784, 988, 1175, 1568].forEach((hz, i) => {
      const slot = reserveEffect(3);
      if (slot == null) return;
      const at = Math.max(slot, now + i * 0.09), end = at + (i === 3 ? 0.48 : 0.22);
      const tone = c.createOscillator(), gain = c.createGain();
      tone.frequency.value = hz;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.12, at + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      tone.connect(gain).connect(buses.ui);
      // 短音结束后主动断开节点，避免频繁揭晓奖励时把已结束的节点链留到 GC 扫描。
      tone.onended = () => { try { tone.disconnect(); gain.disconnect(); } catch (_) {} };
      startEffect(tone, at); tone.stop(end);
    });
  }
  // 三种叫法：短促招呼、拖长尾音、先低后扬。逐段改变鼻音、开口和收口的共振峰。
  const calls = [
    [0.42, 465, 737, 624, 398],
    [0.71, 361, 594, 537, 277],
    [0.53, 418, 550, 722, 576],
  ];
  const catBuffers = [];
  function catVoice(c, index) {
    if (catBuffers[index]) return catBuffers[index];
    const [seconds, ...notes] = calls[index], rate = 24000;
    const buf = c.createBuffer(1, Math.round(seconds * rate), rate), data = buf.getChannelData(0);
    const mix = (a, b, u) => a + (b - a) * u * u * (3 - 2 * u);
    let phase = 0, peak = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, u = t / seconds;
      const pitch = u < 0.28 ? mix(notes[0], notes[1], u / 0.28) :
        u < 0.57 ? mix(notes[1], notes[2], (u - 0.28) / 0.29) : mix(notes[2], notes[3], (u - 0.57) / 0.43);
      phase += 2 * Math.PI * pitch / rate * (1 + 0.023 * Math.sin(t * 53) + 0.007 * Math.sin(t * 182));
      const open = Math.sin(Math.PI * u ** 0.8) ** 2;
      const f1 = 620 + 720 * open, f2 = 2930 - 1550 * u;
      let v = Math.sin(phase) * 0.52;
      for (let k = 2; k <= 10; k++) {
        const hz = k * pitch;
        const band = (f, w) => 1 / (1 + ((hz - f) / w) ** 2);
        v += Math.sin(phase * k) * (0.14 + 1.6 * band(f1, 315) + 1.34 * band(f2, 390) + 0.43 * band(3900, 510)) / k;
      }
      data[i] = Math.tanh(v * 1.4) * Math.min(1, t / 0.036) * (0.26 + 0.74 * open ** 0.45)
        * Math.min(1, (1 - u) * 6) * (0.93 + 0.07 * Math.sin(t * 127));
      peak = Math.max(peak, Math.abs(data[i]));
    }
    for (let i = 0; i < data.length; i++) data[i] /= peak;
    return catBuffers[index] = buf;
  }
  let call = 0;
  function meow(cat = 0) {
    if (set.mute || !set.master || !set.sfx) return;
    const c = ensure(), name = 'workshop.meow';
    if (!c || c.state !== 'running' || !roomFor() || [...voices.values()].some(v => v.name === name)) return;
    const tone = c.createBufferSource(), g = c.createGain();
    tone.buffer = catVoice(c, call++ % calls.length);
    tone.playbackRate.value = [1.06, 0.92, 1][cat] || 1;
    g.gain.value = BANK[name].vol;
    tone.connect(g).connect(buses.sfx);
    voices.set(tone, { name, g, priority: 1, started: c.currentTime });
    tone.onended = () => { voices.delete(tone); tone.disconnect(); g.disconnect(); };
    startEffect(tone, c.currentTime);
  }
  // 列车切风。复用一小段独立噪声，过信号架时气流抬高；每束自行收声，切出比赛不留循环。
  let railNoise;
  function railDraft(passing) {
    if (set.mute || !set.master || !set.sfx || !roomFor()) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    if (!railNoise) {
      railNoise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const v = railNoise.getChannelData(0);
      for (let i = 0; i < v.length; i++) v[i] = Math.random() * 2 - 1;
    }
    const a = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    a.buffer = railNoise; f.type = 'bandpass'; f.Q.value = 0.72;
    f.frequency.setValueAtTime(passing ? 830 : 430, t);
    f.frequency.exponentialRampToValueAtTime(268, t + 0.99);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(passing ? 0.092 : 0.056, t + 0.16);
    g.gain.linearRampToValueAtTime(0.038, t + 0.77); g.gain.linearRampToValueAtTime(0, t + 0.99);
    a.connect(f).connect(g).connect(buses.sfx);
    a.onended = () => { a.disconnect(); f.disconnect(); g.disconnect(); };
    startFieldTone(a, g, t, t + 1);
  }
  // 同一面铜铃的两次短击。高频撞击先消失，低频钟体留下一点颤动。
  function alarmBell() {
    if (set.mute || !set.master || !set.sfx) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    for (const delay of [0, 0.33]) for (const [hz, level, tail] of [[685, 0.081, 0.74], [1411, 0.05, 0.59],
      [1440, 0.025, 0.48], [2432, 0.033, 0.22], [3541, 0.017, 0.12]]) {
      // 两次敲击都保留钟体基音，繁忙时按余量叠加高频泛音。
      const slot = reserveEffect(hz === 685 ? 3 : 0);
      if (slot == null) continue;
      const t = slot + delay, tone = c.createOscillator(), g = c.createGain();
      tone.frequency.value = hz;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + tail);
      tone.connect(g).connect(buses.sfx);
      tone.onended = () => { tone.disconnect(); g.disconnect(); };
      startFieldTone(tone, g, t, t + tail);
    }
  }
  // 蒸汽笛开阀时升压，收阀时迅速泄气。两根稍有偏差的共鸣管与一层泛音叠在排汽声上。
  function steamWhistle() {
    if (set.mute || !set.master || !set.sfx) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    for (const [hz, level] of [[438, 0.078], [444, 0.049], [888, 0.024]]) {
      const t = reserveEffect(hz === 438 ? 3 : 1);
      if (t == null) break;
      const tone = c.createOscillator(), g = c.createGain();
      tone.frequency.setValueAtTime(hz * 0.72, t);
      tone.frequency.exponentialRampToValueAtTime(hz, t + 0.13);
      tone.frequency.linearRampToValueAtTime(hz * 1.025, t + 0.77);
      tone.frequency.exponentialRampToValueAtTime(hz * 0.68, t + 1.05);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + 0.11);
      g.gain.linearRampToValueAtTime(level * 0.82, t + 0.78);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.06);
      tone.connect(g).connect(buses.sfx);
      tone.onended = () => { tone.disconnect(); g.disconnect(); };
      startFieldTone(tone, g, t, t + 1.07);
    }
  }
  // 厚实低频轰鸣层（Sub-bass）：大爆炸与重炮击发叠加潜深次低音 + 低通气浪轰鸣，走 sfx 总线严格遵守静音与音量。
  let subNoiseBuf = null;
  // 音频上下文刚解锁时 currentTime 可能仍小于 45ms，首个重击不能被误判为重复声部。
  let lastSubAt = -Infinity;
  function subBoom(intensity = 1, delay = 0) {
    if (set.mute || !set.master || !set.sfx) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    const now = c.currentTime + Math.max(0, delay || 0);
    // 气浪和次低音是同一次重击的两个声源，余量不足时保留真实炮声。
    if (now - lastSubAt < 0.045 || !roomFor(2)) return;
    lastSubAt = now;
    const amt = Math.max(0.25, Math.min(1.5, Number(intensity) || 1));
    const dur = 0.34 + amt * 0.28;
    // 1. 潜深次低音主体（62Hz -> 24Hz 下潜，拳拳到肉的胸口震感）
    const osc = c.createOscillator();
    const oscGain = c.createGain();
    osc.type = 'sine';
    const f0 = (56 + Math.random() * 12) * (1.06 - amt * 0.08);
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(22, f0 * 0.42), now + dur * 0.85);
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.42 * amt, now + 0.012);
    oscGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    osc.connect(oscGain).connect(buses.sfx);
    osc.onended = () => { try { osc.disconnect(); oscGain.disconnect(); } catch (_) {} };
    startFieldTone(osc, oscGain, now, now + dur + 0.02);
    // 2. 低通轰鸣气浪尾音（95~140Hz 滚滚低频余震）
    if (!subNoiseBuf) {
      const len = Math.ceil(c.sampleRate * 0.75);
      subNoiseBuf = c.createBuffer(1, len, c.sampleRate);
      const ch = subNoiseBuf.getChannelData(0);
      let s = 9173;
      for (let i = 0; i < len; i++) {
        s = (Math.imul(s, 1664525) + 1013904223) | 0;
        ch[i] = s / 2147483648;
      }
    }
    const noise = c.createBufferSource();
    noise.buffer = subNoiseBuf;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(145 + amt * 45, now);
    lp.frequency.exponentialRampToValueAtTime(52, now + dur);
    lp.Q.value = 1.2;
    const nGain = c.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.28 * amt, now + 0.018);
    nGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    noise.connect(lp).connect(nGain).connect(buses.sfx);
    noise.onended = () => { try { noise.disconnect(); lp.disconnect(); nGain.disconnect(); } catch (_) {} };
    startFieldTone(noise, nGain, now, now + dur + 0.02);
  }
  const api = { BANK, file, base, play, subBoom, steamWhistle, alarmBell, railDraft, menuCue, stopScore, rewardChime, meow, loop, setLoop, stop, stopAll, stopEffects, duck, load, prime, ready, settings, unlock, trialMix, preloadOpeningMusic, campaignMusic, terrainMusic, victoryMix, cinematic, ctx: () => ctx };
  // 唯一试听台的原声侧和没有 Web Audio 的宿主仍能使用原生媒体能力。
  if (!SA.AudioLab || !ensure()) return api;
  // 在任何音源起动之前收回旧直达输出，准备失败时也不能漏声或回退到整曲。
  out.disconnect();
  hearingFilter.disconnect();
  buses.sfx.disconnect();
  buses.sfx.connect(out);
  let candidateDesk;
  return SA.AudioLab(api, ensure, desk => { candidateDesk = desk; out.connect(desk.input('feedback')); },
    { input: sceneGate, output: hearingFilter });
})();
