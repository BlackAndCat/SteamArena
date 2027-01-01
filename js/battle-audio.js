// 战斗音效（竞技场与突围）：开火按武器分声音、炮弹落地、爆炸、模块挨打、跳弹、撞击（按重量、速度、撞击件种类），
// 发动机（怠速轰鸣 + 行驶时的蒸汽喷吐，喷吐的快慢和音高跟着车速走）、履带（每过一节履带板低沉地咚一下，底下垫一条滚动循环）、腿式底盘的脚步。
// 声音素材和播放引擎在 js/audio.js（SA.Audio）。
// js/battle-view.js 每场 make() 一份，挂在视觉事件、tick 和 teardown 上；只读战斗状态，不改规则。
window.SA = window.SA || {};

SA.BattleAudio = (() => {
  // 武器 → 开火声；没列出来的按弹种：炮弹 = 中炮，子弹 = 机枪
  const FIRE = {
    mg: 'gun.shot', mg2: 'gun.shot', mg_s: 'gun.shot', mg_heavy: 'gun.heavy',
    cannon_s: 'cannon.light', mortar_s: 'cannon.light', harpoon: 'cannon.small', rocket_rack: 'cannon.small',
    cannon_m: 'cannon.fire', cannon: 'cannon.fire', side_cannon: 'cannon.fire',
    cannon_heavy: 'cannon.heavy', cannon_giant: 'cannon.heavy', mortar: 'cannon.fire',
    siege_cannon: 'cannon.heavy', scatter_gun: 'cannon.fire', water_cannon: 'steam.hiss',
    flamer: 'steam.hiss', steamjet: 'steam.hiss', mine_layer: 'mechanism.lock',
  };
  // 音高：越大的炮越低沉，小机枪清脆一点
  const PITCH = { mg_s: 1.05, mg2: 1.04, mg_heavy: 0.92, cannon_s: 1.04, mortar_s: 0.92, harpoon: 1.1, rocket_rack: 1.1,
    side_cannon: 1.05, cannon_heavy: 1, cannon_giant: 0.9, mortar: 0.9, flamer: 0.9, steamjet: 1.1,
    siege_cannon: 0.94, scatter_gun: 0.9, water_cannon: 1.1, mine_layer: 0.9 };
  // 按现有开火分组决定音色，双方同档用相同的录音。远近和遮蔽在实际播放时判断。
  const GRADE = { 'gun.shot': 'mg', 'gun.heavy': 'mg', 'cannon.light': 'light', 'cannon.fire': 'medium', 'cannon.heavy': 'heavy' };
  // 命中只分枪弹、炮弹两组。各档发射声继续独立，落在同一块钢板上时只改变分量和回弹速度。
  const PLATE = {
    mg: ['trial.steel.bullet', 1, 1], light: ['trial.steel.shell', 0.82, 1.11],
    medium: ['trial.steel.shell', 0.97, 1], heavy: ['trial.steel.shell', 1.16, 0.88],
  };
  const BACKGROUND = new Set(['gun.shot', 'hit.ping', 'hit.thud', 'track.thunk', 'track.clank', 'trial.track.link', 'trial.track.chuff',
    'trial.track.low', 'trial.track.knock', 'trial.track.high', 'trial.field.fire.mg', 'trial.field.hit.mg', 'trial.field.debris']);
  const IMPORTANT = new Set(['war.signal.bell', 'cannon.heavy', 'boom.big', 'impact.tear', 'impact.punch', 'mechanism.feed', 'mechanism.lock', 'steam.hiss',
    'trial.field.hit.heavy', 'trial.field.split', 'trial.yard.hit.heavy', 'trial.yard.split', 'trial.stand.hit.heavy', 'trial.stand.split',
    'trial.steel.shell', 'trial.steel.hit.heavy', 'trial.steel.split', 'trial.steel.tear', 'trial.steel.ram']);
  // 看台只反射有明显冲击的声音。连续接触少送一些，留住停火后的空间，又不盖住下一次起音。
  const SPACE = {
    'trial.field.fire.mg': 0.42, 'trial.field.fire.light': 0.51, 'trial.field.fire.medium': 0.56, 'trial.blast': 0.62,
    'trial.yard.hit.mg': 0.21, 'trial.yard.hit.light': 0.27, 'trial.yard.hit.medium': 0.33, 'trial.yard.hit.heavy': 0.39,
    'trial.stand.hit.mg': 0.22, 'trial.stand.hit.light': 0.27, 'trial.stand.hit.medium': 0.32, 'trial.stand.hit.heavy': 0.37,
    'trial.stand.split': 0.18, 'trial.stand.glance': 0.16,
    // 近处要听清钢板和车架分离，短接触少回送一些。整车重撞依旧能传到两边看台。
    'trial.steel.bullet': 0.068, 'trial.steel.shell': 0.2,
    'trial.steel.hit.mg': 0.11, 'trial.steel.hit.light': 0.15, 'trial.steel.hit.medium': 0.18, 'trial.steel.hit.heavy': 0.22,
    'trial.steel.glance': 0.13, 'trial.steel.split': 0.11, 'trial.steel.tear': 0.13, 'trial.steel.ram': 0.37, 'trial.steel.bump': 0.11,
    'trial.yard.split': 0.18, 'trial.yard.tear': 0.22, 'trial.yard.glance': 0.19, 'trial.burst': 0.37, 'boom.big': 0.3,
  };
  const GAP = { flamer: 0.2, steamjet: 0.2, water_cannon: 0.3 };   // 连续喷射：至少隔这么久才再响一次
  // 旧分组继续决定弹种、命中档位和缺音时的回退。新录音也供战报实物试射使用。
  const JET = { flamer: 'jet.fire', steamjet: 'jet.steam' };
  // 武器组仍供弹道、装填和飞行观察器辨认。预取和击发在同一处选音，未解码时也不回填另一条炮声。
  const ordnance = { 'war.weapon.heavy': 'ordnance.heavy', 'war.weapon.medium': 'ordnance.medium',
    'war.weapon.mortar': 'ordnance.mortar' };
  const cover = { crate: 'cover.crate', rail: 'cover.rail', glass: 'cover.glass', brick: 'cover.masonry' };
  function muzzle(group) {
    return SA.AudioLab?.battle && ordnance[group] || group;
  }
  function prepareWar(...vehicles) {
    const war = SA.WarAudio?.enabled && SA.WarAudio;
    if (!SA.Audio) return;
    const names = new Set();
    for (const v of vehicles) if (v) SA.V.each(v, cell => {
      if (cell.id === 'cannon_s') names.add('cannon.eject');
      const jet = JET[cell.id];
      if (jet) { names.add(jet); names.add(jet + '.hit'); }
      if (!war) return;
      if (war.fire[cell.id]) names.add(muzzle(war.fire[cell.id]));
      if (war.hit[cell.id]) names.add(war.hit[cell.id]);
      if (war.broken[cell.id]) names.add(war.broken[cell.id]);
      if (war.ram[cell.id]) names.add(war.ram[cell.id]);
    });
    SA.Audio.load([...names], true);
    if (!war) return;
    const extra = ['war.ram.body'];
    for (const name of Object.keys(war.bank)) if (/^war\.(flight|load|drive|power|wreck|signal)\./.test(name)) extra.push(name);
    SA.Audio.load(extra);
    return war;
  }
  const TRACK_STEP = 44, LEG_STEP = 46;           // 履带每走多少 px 咔哒一下；腿每走多少 px 落一脚

  // 只给开发版主线选音色。保留战役自己的车辆、倍速和结算，不向规则层传入试驾配置。
  // 选关时先取双方实际装备的首发声，直接重试也走同一路径。已解码或正在下载的录音由音频引擎复用。
  function prepareCampaign(vehicle, enemy, scene, openingDuel = false, escorts = []) {
    const rural = scene === 'rural';
    const guns = new Set();
    for (const v of [vehicle, enemy]) SA.V.each(v, cell => {
      if (cell.id === 'scatter_gun') guns.add('mechanism.lock');
      const grade = GRADE[FIRE[cell.id]];
      if (grade) guns.add(grade === 'heavy' ? 'trial.blast' : 'trial.field.fire.' + grade);
    });
    const sound = {
      war: prepareWar(vehicle, enemy, ...escorts),
      fieldAudio: true, yardAudio: true, standAudio: !rural, steelImpact: true, contactAudio: true,
      // 底声、擦弹和碰撞沿用原场地。破件与胜利单独按四个场地取录音，序战保留分镜自己的看台。
      audienceScene: scene === 'qual' ? 'qual' : 'alley', risingCrowd: !rural, dieselTracks: true, dieselIdle: true,
      venue: !openingDuel && ['rural', 'alley', 'suburb', 'qual'].includes(scene) ? scene : null,
      heavyAudio: guns.has('trial.blast'),
    };
    if (sound.war && sound.venue) {
      const v = sound.venue;
      SA.Audio.load([`war.amb.${v}`, `war.voice.${v}.react`, `war.voice.${v}.win`]);
    }
    prepare(vehicle, sound, [...guns]);
    return sound;
  }

  // 仅按两场试驾的实际车组与场地选声。旧签位的视效和规则记录不再决定七轨的履带、撞甲与看台。
  function trialSound(trial) {
    if (!trial.round || !SA.AudioLab) return trial;
    const heavy = trial.round === 2;
    return { heavyView: heavy, fieldAudio: true, yardAudio: true, standAudio: true, steelImpact: true,
      arenaShow: true, audienceScene: heavy ? 'qual' : 'alley', contactAudio: true, risingCrowd: true,
      dieselTracks: true, dieselIdle: true };
  }

  // 正式对战按首领标记选曲，两场试驾分别用普通和首领短曲。序战仍由分镜控制。
  function battleCues(opts) {
    if (!opts || opts.openingDuel) return null;
    const demo = opts.trial?.round && !trialSound(opts.trial).version && window.self === window.top;
    if (!demo && !opts.friendlyId && !['campaign', 'side', 'tournament', 'street'].includes(opts.mode)) return null;
    return opts.boss || (demo && opts.trial.round === 2)
      ? { entry: 'cue.muster', win: 'cue.crown' }
      : { entry: 'cue.call', win: 'cue.victory' };
  }

  // 号令跟拉杆同步。跨过换页只保留这段短曲，剧情比短曲长时进场即可起奏配乐。
  let entryUntil = 0;
  const audioTime = () => SA.Audio.ctx()?.currentTime ?? performance.now() / 1000;
  function deploy(boss) {
    SA.WarAudio?.ui('lever', 3);
    const name = boss ? 'cue.muster' : 'cue.call';
    const delay = SA.Audio?.ctx() ? 0.1 : 0;
    const source = SA.Audio?.ready(name) && SA.Audio.play(name, { delay });
    const duration = source?.buffer?.duration ?? source?.duration;
    entryUntil = Number.isFinite(duration) ? audioTime() + delay + duration : 0;
  }

  // 赛后只选一首。平局可能只留场 1.28 秒，等战报展开再起奏。
  function report(opts, result = 'ledger') {
    if (!battleCues(opts)) return;
    const name = 'cue.' + result;
    if (SA.Audio?.ready(name)) SA.Audio.play(name);
    else SA.Audio?.menuCue?.(name);
  }

  // 主题只由实际建成的地图决定。每场只留一条持续声，近处受力与机关仍由真实事件触发。
  // 数组依次是空气类型、相对音量、低通和播放速率。远风、水流、机械房各自保留空间特征。
  const TERRAIN_AMBIENCE = {
    spur: ['wind', 0.88, 2700, 1.02], basin: ['wind', 0.62, 1700, 0.78],
    tower: ['wind', 0.86, 2200, 0.82], crystal: ['glasshouse', 0.92, 4200, 1],
    clock: ['clockwork', 0.85, 2800, 0.86], balance: ['wind', 0.8, 1600, 0.74],
    pumphouse: ['water', 0.86, 1700, 0.7], engine: ['clockwork', 0.92, 3600, 1.18],
    artery: ['foundry', 0.9, 2400, 0.81], mooring: ['wind', 1.03, 3900, 1.13],
    pithead: ['cavern', 1.03, 1500, 0.8], express: ['railway', 0.94, 2400, 1.13],
    channel: ['pressure', 1.12, 950, 0.84], escarpment: ['wind', 0.91, 2900, 1.04],
    hoist: ['cavern', 0.84, 2200, 1.1], railway: ['railway', 0.74, 2100, 0.84],
    karst: ['cavern', 0.9, 3400, 1.15], parade: ['courtyard', 0.9, 3400, 1],
    ford: ['water', 1.03, 4500, 1.08], cutwater: ['water', 0.84, 2900, 0.88],
    floe: ['ice', 1.06, 2800, 0.91], salient: ['wind', 0.65, 1100, 0.69],
    retort: ['foundry', 0.84, 1900, 0.93], hadrian: ['wind', 0.97, 3200, 0.96],
    dover: ['water', 1, 2600, 0.76], logging: ['timber', 0.85, 3900, 0.88],
    quarry: ['wind', 0.72, 1800, 0.87], foundry: ['foundry', 0.84, 2500, 1.05],
    canal: ['water', 0.74, 2900, 0.82], marsh: ['water', 0.65, 2400, 0.74],
  };
  // 旧地貌只在明确的地形试驾入口试听环境声。普通战役、演示与录制回放仍使用原有声音。
  const TERRAIN_TRIAL_AMBIENCE = new Set(['logging', 'quarry', 'foundry', 'canal', 'marsh']);
  function terrainMaterial(kind) {
    if (kind === 'ice') return 'ice';
    if (kind === 'glass') return 'glass';
    if (['rotten', 'wood', 'crate', 'timber', 'log', 'trunk', 'bag', 'bags'].includes(kind)) return 'wood';
    if (['girder', 'steel', 'iron', 'metal', 'deck', 'gate', 'ram', 'rail', 'lamp', 'skip', 'anchor'].includes(kind)) return 'metal';
    if (['water', 'deep', 'tar'].includes(kind)) return 'water';
    return 'stone';
  }

  // 关卡键与重打共用，不依赖可编辑的角色名。没有专曲的场次沿用场地主题，跳过录音的前导静音。
  function campaignTrack(opts, scene) {
    if (opts.openingDuel) return ['Grand Exhibition'];
    if (opts.boss && opts.stageKey === '1,2') return ['The Soot Widow'];
    if (opts.boss && opts.stageKey === '1,6') return ['Salvo at Docks', 0.8];
    if (scene === 'forge' || scene === 'rural') return ['Backyard Rumble'];
    if (scene === 'alley') return ['Brass Alley', 3.7];
    if (scene === 'suburb') {
      // 第二章首场使用较舒缓的 Clockwork Tea，后续普通场沿用 Loom & Steam。
      if (!opts.boss && opts.stageKey === '2,0') return ['Clockwork Tea', 41];
      return [opts.boss ? 'Iron Clash' : 'Loom & Steam'];
    }
    return [opts.stageKey?.startsWith('5,') ? 'Grand Exhibition' : 'Iron Clash'];
  }

  // 备战页先取已装车武器的录音，给直接跳过开场的第一发留出解码时间。其他音色照常在入场时加载。
  function prepare(vehicle, options = {}, guns) {
    if (!SA.Audio || !vehicle) return;
    const { heavyView, heavyAudio = heavyView, fieldAudio, yardAudio, standAudio, steelImpact, arenaShow,
      audienceScene, venue, contactAudio, risingCrowd, steamTracks, dieselTracks, dieselIdle } = trialSound(options);
    const pack = steelImpact ? 'trial.steel.' : standAudio ? 'trial.stand.' : 'trial.yard.';
    // 跳过片头也能连贯听到第一发和落点。其余档位、破损和装填在后台并行准备。
    const opening = guns || [heavyAudio ? 'trial.blast' : 'trial.field.fire.mg'];
    if (contactAudio) opening.push('trial.steel.bullet', 'trial.steel.shell');
    else if (yardAudio) opening.push(pack + (heavyAudio ? 'hit.heavy' : 'hit.mg'), pack + 'glance');
    if (dieselIdle) opening.push('trial.track.low', 'trial.track.knock', 'trial.track.high', 'trial.track.link', 'trial.track.idle');
    else if (dieselTracks) opening.push('trial.track.knock', 'trial.track.link');
    else if (steamTracks) opening.push('trial.track.roll', 'trial.track.link', 'trial.track.chuff');
    else if (yardAudio) opening.push('trial.yard.tread');
    if (standAudio) opening.push('trial.stand.space', audienceScene === 'alley' ? 'trial.crowd.alley.gasp' :
      arenaShow || audienceScene ? 'trial.crowd.gasp' : 'trial.stand.cheer');
    else if (yardAudio) opening.push('trial.yard.space');
    // 直接开进敌车或第一炮就打穿，都能听到接触和拉断。长看台底声仍在后台载入。
    if (steelImpact) opening.push('trial.steel.tear', 'trial.steel.split', 'trial.steel.bump', 'trial.steel.ram');
    // 第一发就可能破件或直接决胜。只预热当前场地，不把其他三场或乡野动物带入试驾。
    if (venue) opening.push('trial.venue.' + venue + '.react', 'trial.venue.' + venue + '.win');
    if (venue === 'rural') opening.push('trial.venue.rural.dog', 'trial.venue.rural.pasture');
    const first = fieldAudio && SA.Audio.load(opening);
    const sounds = new Set();
    // 只预载本场的录音，第一场不取重炮的专用声音。
    if (heavyAudio || fieldAudio) for (const name of Object.keys(SA.Audio.BANK)) {
      // 巨炮与车毁分轨由序战分镜单独预载，普通重炮无需下载。
      if (name.startsWith('trial.queen.') || name.startsWith('trial.venue.')) continue;
      if (name.startsWith('trial.track.') || name === 'trial.steel.bullet' || name === 'trial.steel.shell') continue;   // 新组已在开场优先取用
      if (contactAudio && (name.startsWith('trial.steel.hit.') || name === 'trial.steel.glance')) continue;
      if (!contactAudio && name.endsWith('.intake')) continue;
      if (!risingCrowd && name.endsWith('.rise')) continue;
      if (name.startsWith('trial.crowd.')) {
        if (venue === 'rural') continue;
        // 分场只取自己场内的录音。大看台复用短反应，有独立观众席时不取通用夺胜声。
        if (/^trial\.crowd\.(alley|qual)\./.test(name)) {
          if (audienceScene && name.startsWith('trial.crowd.' + audienceScene + '.')) sounds.add(name);
        } else if ((arenaShow || audienceScene) && audienceScene !== 'alley' && !(audienceScene && name === 'trial.crowd.win')
          && (heavyAudio || name === 'trial.crowd.gasp' || name === 'trial.crowd.miss' || (audienceScene && name === 'trial.crowd.roar'))) sounds.add(name);
      } else if (/^trial\.(yard|stand|steel)\./.test(name)) {
        if (standAudio && audienceScene !== 'alley' && name === 'trial.stand.crowd') sounds.add(name);
        if (standAudio && !steelImpact && name === 'trial.yard.tear') sounds.add(name);
        if (yardAudio && name.startsWith(pack) && (heavyAudio || !name.endsWith('.heavy'))) sounds.add(name);
      } else if (name.startsWith('trial.field.')) {
        if (yardAudio && !/\.fire\.|\.(drive|debris)$/.test(name)) continue;
        if (fieldAudio && (heavyAudio || !/\.(heavy|drive)$/.test(name))) sounds.add(name);
      } else if (heavyAudio && name.startsWith('trial.')) {
        if (!fieldAudio || (name !== 'trial.press' && name !== 'trial.split')) sounds.add(name);
      }
    }
    SA.V.each(vehicle, cell => { if (FIRE[cell.id]) sounds.add(FIRE[cell.id]); });
    const prepared = SA.Audio.load([...sounds]);
    return first || prepared;
  }

  // 观众只听本场的原始通知。贯穿和殉爆在同一拍结清，画面稍后再逐层播放，
  // 这里先把双方的实扣和破件合起来，免得一发炮弹触发三四轮叫好。随机数只用于听感。
  function spectators(scene, contactAudio, risingCrowd, venue, war, volume) {
    const street = scene === 'alley', bank = 'trial.crowd.' + scene + '.';
    const rural = venue === 'rural';
    let barked = false;
    const between = (a, b) => a + Math.random() * (b - a);
    const queue = [], stopped = [{ n: 0 }, { n: 0 }];
    let clock = 0, rest = 0, rank = 0, jeerAt = 0, whistleAt = 0, ended = false;
    let damage = 0, broken = 0, part = 0, miss = 0, jeer = false, heat = 0, peak = 0;
    // 直接用镜头和撞击声已经算好的力度。一拍内几处车头接触只取最重的一处，轻蹭不惊动人群。
    let shock = 0;
    // 只记这一轮真正引起反应的高点。撞击还要单独记一次，便于分辨撞后抵近开火和早已在途的炮弹。
    let rally, contact, closeShot = 0, callUntil = 0;
    function ram(force) {
      if (contactAudio && !ended && force >= 0.26) shock = Math.max(shock, force);
    }

    // hit 只含实扣；受力脱落的支撑件没有这笔伤害，不能再靠 break 追加战果。
    // 分开记录两位射手。机枪至少连续四发受阻，慢炮两发；击毁、穿透或换到普通目标就打断。
    function observe(type, d) {
      if (ended) return;
      if (contact && type === 'fire' && d.shell) {
        // 分开记两车最近一次开火的炮口，避免把对方在途的炮弹算作撞后近射。
        contact.muzzles[+d.p] = { x: d.x, y: d.y, id: d.id, at: clock };
      } else if (type === 'hit') {
        // 碰撞反作用力已反映在撞击力度里。车体因此断件仍然算破坏，反震扣血不再抬高一次伤害。
        if (!contactAudio || d.source !== 'recoil') damage += d.damage;
        if (d.broken) {
          broken++;
          const m = SA.MODULES[d.id];
          part = Math.max(part, m?.cockpit ? 0.36 : m?.explode ? 0.27 : m?.dmg || m?.dmgPerSec ? 0.19 : m?.armor ? 0.14 : 0.08);
        }
      } else if (type === 'nearMiss') {
        miss = Math.max(miss, 1 - 0.36 * d.clearance / SA.K.CELL);
      } else if (type === 'impact' && d.car) {
        // 必须是接触之后才出膛的炮弹，在四格内确实咬进对车。一撞只给第一发有效近射加分。
        const shot = contact?.muzzles[+d.p];
        if (shot && shot.id === d.w && clock - shot.at < 0.25 && d.damage >= 12 && d.armor !== 'bounce' &&
            Math.hypot(d.x - shot.x, d.y - shot.y) <= SA.K.CELL * 4) {
          closeShot = 0.13 + contact.score * (1 - (clock - contact.at) * 0.08);
          contact = null;
        }
        const run = stopped[+d.p], rapid = GRADE[FIRE[d.w]] === 'mg';
        if (d.broken || (d.armor !== 'bounce' && (d.armor !== 'stop' || d.damage > 7))) { run.n = 0; return; }
        if (clock > run.until) run.n = 0;
        run.until = clock + (rapid ? 1.45 : 6.3);
        run.n += rapid ? 1 : 2;
        if (run.n >= 4 && clock >= jeerAt) {
          run.n = 0;
          jeer = Math.random() < 0.62;
          jeerAt = clock + (jeer ? between(8, 15) : 2.4);
        }
      }
    }

    // 一阵反应分成领头和跟声。街边可辨出单独的人，大看台则分区起伏，中心保留给炮声。
    function respond(kind, power, win, score = 0) {
      // 成片自带接声和掌声。同一击只排一条，胜利优先于尚未响起的破件反应。
      // 乡野只有四个看客，留较长空档，轻擦、起哄和落空都不触发整群笑声。
      if (venue && (win || rural || broken || damage >= 90)) {
        // 破件能接过擦弹或嘘声的空档，已起势的喝彩仍等这一轮结束，避免连射反复重播。
        if (!win && clock < rest && rank >= 3) return;
        if (!win && rural && !broken && (kind === 'boo' || kind === 'miss' || power < 0.24)) return;
        rest = clock + (rural ? between(6, 10) : between(3, 4));
        rank = 3.5;
        rally = null;
        queue.length = 0;
        queue.push({ name: 'trial.venue.' + venue + (win ? '.win' : '.react'),
          at: clock + (win ? 0.13 : rural ? 0.247 : 0.157), priority: win ? 3 : 2 });
        // 从动物分轨的相对时刻触发，不按开局秒数播放。短吠一场只响一次。
        if (rural && !win && !barked) queue.push({ name: 'trial.venue.rural.dog', at: clock + 1.34, priority: 1 });
        return;
      }
      const priority = win ? 4 : (kind === 'cheer' ? 3 : kind === 'miss' ? 2 : 1) + (shock ? 0.25 : 0);
      // 同一轮里只能超过此前最高点，先低后高也不能反复刷同一个峰值。
      // 连续同强度只延续记忆，不延续声音。一次起声后最多再升两次，胜负始终能收场。
      const same = rally && score > 0;
      const rise = same && rally.count < 3 && score >= rally.high + Math.max(0.09, rally.high * 0.12);
      if (same) rally.last = clock;
      if (!win && (same ? !rise : clock < rest && priority <= rank)) return;
      rank = rise ? 3.5 : priority;
      rest = clock + between(1.2, 1.9) + (rank - 1) * 0.7;
      let first = kind === 'miss' ? between(0.03, 0.12) : shock ? between(0.09, 0.16) : between(0.13, 0.26);
      const side = rise ? -rally.side : Math.random() < 0.5 ? -1 : 1;
      const waiting = rise && queue.some(cue => cue.name === bank + 'cheer' || cue.name === 'trial.crowd.roar');
      if (rise) {
        // 不切掉刚刚的领声。上一轮尚未响的跟声让给新的一侧，两个起音至少错开半秒。
        for (let i = queue.length - 1; i >= 0; i--) if (!queue[i].lead) queue.splice(i, 1);
        first = Math.max(first, rally.at + 0.53 - clock);
      } else queue.length = 0;
      if (score > 0) {
        rally = { high: score, last: clock, count: rise ? rally.count + 1 : 1, at: clock + first, side };
        if (shock >= 0.36) contact = { score, at: clock, muzzles: [] };
      }
      let firstCue = true;
      function add(cue, delay, vol, offset = 0) {
        const shared = !street && (cue === 'miss' || cue === 'gasp' || cue === 'roar');
        queue.push({ name: (shared ? 'trial.crowd.' : bank) + cue, at: clock + first + delay, lead: firstCue,
          vol: vol * between(0.91, 1.08), x: 0.5 + side * offset, priority: delay ? 1 : win ? 2 : 1 });
        firstCue = false;
      }
      function whistle(chance) {
        if (!street || clock < whistleAt || Math.random() >= chance) return;
        whistleAt = clock + between(12, 22);
        add('whistle', between(0.42, 1.36), 0.81, between(0.24, 0.43));
      }
      const edge = street ? between(0.12, 0.29) : between(0.05, 0.13);
      if (rise) {
        // 第二波从另一边短促地冲出来，第三波才再扩成一片。跟声不叠整套掌声和口哨。
        const crest = rally.count === 3;
        const width = street ? between(0.26, 0.4) : between(0.11, 0.2);
        add('rise', 0, 0.88 + Math.min(1, score) * 0.25 + (crest ? 0.14 : 0), width);
        if (!win) {
          // 撞后立刻开炮时，把尚未来得及起声的整片喝彩接回去。街边领喊还没喊完就让旁人鼓掌。
          const reply = street ? (clock < callUntil ? 'clap' : 'call') : 'reply';
          add(crest || waiting ? 'cheer' : reply, between(0.39, 0.65), 0.69 + power * 0.27, -edge);
          return;
        }
        first += between(0.36, 0.54);
      } else if (shock) {
        // 先让出钢板咬合的起音，街边有人抽气，看台则是大片的“喔”。重撞才在下一拍跟进喝彩。
        add('intake', 0, 0.79 + 0.43 * power, edge);
        if (kind !== 'cheer') return;
        first += between(0.43, 0.77);
      }
      if (kind === 'boo') {
        add(street && Math.random() < 0.32 ? 'laugh' : 'boo', 0, 0.92, edge);
        whistle(0.42);
      } else if (kind !== 'cheer') {
        add(kind, 0, 0.72 + 0.43 * power, edge);
        if (street && kind === 'gasp' && Math.random() < power) add('call', between(0.39, 0.83), 0.54, -edge);
      } else {
        // 喝彩一定有起声。抽签只改变跟声的组合，越精彩越容易遇到整段独有的罕见齐喊。
        const roll = Math.random(), legendary = roll < 0.005 + 0.075 * power ** 2;
        const epic = roll < 0.07 + 0.34 * power ** 2;
        const loud = power >= 0.58;
        // 发生整片齐喊时，先起的那片远声稍退，听得出下一声由另一侧接上。
        const lead = (0.72 + 0.33 * power) * (!street && legendary ? 0.74 : 1);
        add(!street && loud ? (win ? 'wave' : 'roar') : 'cheer', 0, lead, edge * 0.65);
        if (epic || Math.random() < 0.34 + power * 0.53)
          add('clap', between(0.31, 1.04), 0.62 + 0.34 * power, -edge);
        if (legendary) add('chant', between(0.7, 1.28), street ? 0.91 : 1.06, -edge);
        else if (street && (epic || Math.random() < 0.52))
          add('call', between(0.24, 1.25), 0.88, -between(0.21, 0.39));
        else if (!street && (epic || (loud && Math.random() < 0.28)))
          add('reply', between(1.12, 1.92), 0.91, -edge);
        if (win && (loud || epic) && !legendary && (street || Math.random() < 0.42))
          add(street ? 'cheer' : 'roar', between(1.94, 2.44), 0.61 + 0.14 * power, -edge);
        whistle(epic ? 0.71 : 0.29);
      }
    }

    // 听实秒，不跟画面顿挫一起变慢。热度数秒消散，整局最精彩的一击给收场留一点余温。
    // 胜负以进入留场时的双方状态为准，涵盖接受白旗、耗尽和判分，也允许对手赢得掌声。
    function step(b, dt, ending) {
      heat *= Math.exp(-dt / 4.3);
      const impact = damage / 230 + broken * 0.15 + part;
      // 音量可以封顶，比较战果要保留封顶以上的差距。同一发的贯穿、殉爆都还只占一拍。
      const score = impact + shock * 0.91;
      const force = Math.min(1, score);
      const surprise = risingCrowd ? score + closeShot : 0;
      if (shock || broken || damage >= 36) {
        heat = Math.min(1, heat + force * 0.74);
        peak = Math.max(peak, force);
      }
      if (ending && !ended) {
        ended = true;
        if (!b.draw && !!b.p.dead !== !!b.e.dead) {
          const finish = b.tips ? 1 : b.timeout ? 0 : force;
          const power = Math.min(1, 0.1 + finish * 0.68 + heat * 0.18 + peak * 0.12 + (b.tips ? 0.08 : 0));
          // 正式胜利停留期间先听见近处叫好，再让掌声自然落下。
          if (!b.watching) { shock = 0; rally = null; }
          respond('cheer', power, true, surprise);
          // 只有玩家胜利的长留场容得下猫叫与远处牛声。短结算和序战不排入这段尾声。
          if (rural && !b.p.dead && b.ending >= 5.4)
            queue.push({ name: 'trial.venue.rural.pasture', at: clock + 2.848, priority: 1 });
        } else queue.length = 0;
      } else if (!ended) {
        if (shock) respond(shock >= 0.55 || broken || damage >= 58 ? 'cheer' : 'gasp', force, false, surprise);
        else if (closeShot || broken >= 2 || damage >= 90) respond('cheer', Math.min(1, force + heat * 0.12), false, surprise);
        else if (miss) respond('miss', miss);
        else if (broken || (damage >= 36 && (rally || Math.random() < force))) respond('gasp', force, false, surprise);
        else if (jeer) respond('boo', 0);
      }
      damage = broken = part = miss = shock = closeShot = 0;
      jeer = false;
      clock += dt;
      if (contact && clock - contact.at > 2.2) contact = null;
      if (rally && clock - rally.last >= 2.7) rally = null;
      for (let i = queue.length - 1; i >= 0; i--) {
        const cue = queue[i];
        if (clock < cue.at) continue;
        queue.splice(i, 1);
        if (cue.name.startsWith('trial.venue.')) {
          // 左右站位、距离和动物收尾已在分轨内，不再次随机平移或低通。
          if (cue.name === 'trial.venue.rural.dog') barked = true;
          const local = war && cue.name.replace('trial.venue.', 'war.voice.');
          const name = local && war.bank[local] && SA.Audio.ready(local) ? local : cue.name;
          SA.Audio.play(name, { vol: volume, priority: cue.priority, endIn: cue.name.endsWith('.win') ? b.ending : 0 });
          continue;
        }
        if (cue.name === bank + 'call') callUntil = clock + 1.9;
        SA.Audio.play(cue.name, { vol: (cue.vol ?? 1) * volume, x: cue.x, priority: cue.priority, endIn: ended ? b.ending : 0,
          lp: street ? between(4800, 8200) : between(3300, 5100) });
      }
      return heat;
    }
    return { observe, ram, step, clear: () => { queue.length = 0; rally = contact = null; closeShot = callUntil = 0; } };
  }

  // 只替换女王终结一击已经录好的撞击与碎裂，保留看台、机械和配乐。
  const QUEEN_REPLACED = new Set(['trial.steel.shell', 'trial.steel.tear', 'hit.thud', 'boom.big',
    'trial.burst', 'impact.fall', 'trial.field.debris', 'trial.steel.split', 'trial.crush']);

  function make(o) {
    const B = o.getB, st = { sndT: {}, dist: { p: 0, e: 0 }, last: 0, on: false, dog: 0, reload: null, hot: false };
    // 同一个部件只在动作开始时响一次。表只属于当前声音实例，不写入战斗副本。
    const equipment = new WeakMap();
    // 同一台车的两道喷口可能交错点火。阀声只标记开喷，连喷沿用已有的持续声。
    const lastJet = new Map();
    let lastMines = new Set();
    const b = B(), campaign = !!(b?.opts?.mode === 'campaign' || b?.opts?.openingDuel);
    const cues = battleCues(b?.opts);
    // 多车第一炮也可能来自僚机或护卫。只预取已进场车辆，不用候场图纸抢占队列。
    const escorts = b?.allies ? b.allies.concat(b.enemies).filter(s => s !== b.p && s !== b.e).map(s => s.v) : [];
    const sound = campaign ? { ...b.trial, ...prepareCampaign(b.p.v, b.e.v, o.scene, b.opts.openingDuel, escorts) } :
      trialSound(b?.trial || {});
    const war = campaign ? sound.war : prepareWar(b?.p?.v, b?.e?.v, ...escorts);
    const local = name => name && SA.Audio?.ready(name) ? name : null;
    // 返回是否已选中本机素材。限流、暂停或声部已满时不能再补一份旧声。
    function effect(key, ...args) {
      if (!war || !local('war.' + key)) return false;
      snd('war.' + key, ...args);
      return true;
    }
    const motion = war?.observeMotion(effect);
    // 自动击发会在同一帧扣掉准星稳定度。出膛时和帧末都检查，按住同一组武器只报一次。
    function focusLock() {
      const p = b.p;
      if (!p.fireHeld || st.focusGroup !== p.sel) {
        st.focusGroup = p.sel;
        st.locked = false;
      }
      if (!st.locked && p.fireHeld && p.focus >= 1 && !p.dead && !b.ending && !b.opening?.fired) {
        st.locked = true;
        effect('signal.focus', p.pivX, 1, 0.55);
      }
    }
    // 试驾共用乡野背景，特殊赛制又可能只保留同名编号，所以核对实际建成的地形图纸。
    const scored = b?.ter?.def?.relief && Object.hasOwn(SA.TerrainFields, b.ter.id) && !b.opts.openingDuel && !b.opts.trial?.version;
    const oldTerrainTrial = b?.opts?.trial?.terrainTest && b.opts.mode === 'friendly' && !b.opts.replay &&
      TERRAIN_TRIAL_AMBIENCE.has(b.ter?.id);
    // 试驾环境声独立于配乐。旧地貌不能仅因复用风声就多开一首主曲。
    const terrainProfile = (b?.ter?.def?.relief || oldTerrainTrial) && !b.opts.openingDuel &&
      !b.opts.trial?.version && TERRAIN_AMBIENCE[b.ter.id];
    const terrainAir = terrainProfile && 'terrain.amb.' + terrainProfile[0];
    if (terrainAir) SA.Audio.prime?.(terrainAir);
    // 杂兵只复用短音效。开场预热，不在弹着帧集中发起解码，也不改变原单挑的加载清单。
    if (b.mobSystem) for (const name of ['crush.machine', 'crush.plate', 'hit.metal.light', 'scrap.pickup',
      'boom', 'cannon.small', 'gun.shot', 'steam.hiss', 'mechanism.lock']) SA.Audio.prime?.(name);
    const music = SA.AudioLab?.battle ? SA.AudioLab.battle(b, o.scene, ...campaignTrack(b.opts, o.scene))
      : scored ? SA.Audio.terrainMusic(b.ter.id)
      : campaign ? SA.Audio.campaignMusic(...campaignTrack(b.opts, o.scene)) : null;
    // 试驾没有拉杆，直接在创建时起奏。正式战斗不在徽章落地或跳过入场时补播。
    if (cues && b.opts.trial && SA.Audio.ready(cues.entry)) SA.Audio.play(cues.entry);
    if (cues) {
      const names = [cues.win, 'cue.ledger', 'cue.defeat', 'cue.draw'];
      if (!b.opts.replay) {
        if (b.opts.qualifier != null) names.push('cue.qualified');
        else if (b.opts.mode === 'tournament') names.push('cue.champion');
        else if (campaign && !b.opts.commercial && !b.opts.stageKey?.startsWith('0,'))
          names.push('cue.rank', 'cue.champion');
      }
      SA.Audio.load(names);
    }
    // 序战只留定版。广播、装填和看台仍按实际分镜推进。
    const muffled = 0.27;
    const cinema = b?.opts?.openingDuel ? SA.Audio?.cinematic?.() : null;
    const cinemaSounds = ['trial.stand.crowd', 'trial.track.low', 'trial.track.knock', 'trial.track.high', 'trial.track.idle', 'trial.track.link',
      'trial.crowd.qual.rise', 'trial.crowd.qual.cheer', 'trial.crowd.qual.wave',
      'mechanism.feed', 'mechanism.lock', 'chain', 'boom.big', 'cannon.fire',
      'trial.open', 'trial.feed', 'trial.seat', 'trial.lock', 'trial.haul', 'trial.press', 'steam.hiss', 'trial.burst', 'impact.fall'];
    if (b?.opts?.openingDuel) cinemaSounds.push('trial.queen.blast', 'trial.queen.wreck');
    // 方向键可立即接管。先保证首炮，再取入场两车实际使用的点火、链节和怠速。
    if (b?.opts?.openingDuel) SA.Audio?.prime?.('trial.blast', ignition(b.p), 'trial.track.link', 'trial.track.idle', ignition(b.e));
    if (b?.ter?.def?.train) SA.Audio?.prime?.('trial.track.knock', 'trial.track.link');
    const cinemaReady = b?.opts?.openingDuel && SA.Audio?.load(cinemaSounds);
    st.musicAt = music && cues && entryUntil > audioTime() ? entryUntil : 0;
    entryUntil = 0;
    function startMusic() {
      if (!cinema && !SA.AudioLab?.battle) {
        music?.setLevel?.(0, 0);
        music?.setLevel?.(1, 1.6);
      }
      music?.resume();
    }
    if (!st.musicAt) startMusic();
    const field = sound.fieldAudio, yard = sound.yardAudio, stand = sound.standAudio;
    const contactAudio = sound.contactAudio, heavyAudio = sound.heavyAudio || sound.heavyView;
    const pace = sound.pace ?? 1;
    // 每辆车独立记住上次蓄汽倒计时和活塞行程。只读车辆状态，不推进锅炉或物理时钟。
    const diesel = sound.dieselTracks, idle = sound.dieselIdle;
    const pistonState = () => ({ vent: 0, stroke: 0, warm: 0, burst: 0 });
    const pistons = (diesel || sound.steamTracks) && { p: pistonState(), e: pistonState() };
    // 正式友谊赛、锦标赛与街头赛也使用大赛场。保留开发试驾自己的看台版本。
    const arena = war && !campaign && !b.trial && o.scene === 'qual' &&
      (b.opts.friendlyId || b.opts.mode === 'tournament' || b.opts.mode === 'street');
    if (arena) SA.Audio.load(['war.amb.qual', 'war.voice.qual.react', 'war.voice.qual.win',
      'trial.venue.qual.react', 'trial.venue.qual.win']);
    const venue = arena ? 'qual' : sound.venue;
    const scene = arena ? 'qual' : sound.audienceScene;
    const crowdVolume = b.opts.qualifier != null ? 0.32 : 1;
    const crowd = scene && spectators(scene, contactAudio, sound.risingCrowd, venue, war, crowdVolume);
    const factory = war && b.opts.mode === 'side' && o.scene === 'suburb';
    const environment = war && (factory ? 'war.amb.suburb' : venue && 'war.amb.' + venue);
    if (factory) SA.Audio.load([environment]);
    const bed = scene === 'alley' ? 'trial.crowd.alley.bed' : 'trial.stand.crowd';
    const steel = sound.steelImpact, show = !crowd && sound.arenaShow;
    const contact = steel ? 'trial.steel.' : stand ? 'trial.stand.' : yard ? 'trial.yard.' : 'trial.field.';
    // 按本车组别保留声音实例，敌方开火不会覆盖它。
    const reports = new Map();
    // 喷口与击中声随各自的实车续期。压轴先退场时，夹击车的喷流不能跟着一起消失。
    const sourceCar = d => d.unit ? (d.p ? b.allies : b.enemies).find(s => s.unitId === d.unit) : d.p ? b.p : b.e;
    const jets = new Map();
    function spray(d, hit) {
      const jet = JET[hit ? d.w : d.id];
      if (!jet || sound.version) return false;
      const name = hit ? jet + '.hit' : actions && jet === 'jet.fire' ? 'jet.flow' : jet;
      if (!local(name)) { SA.Audio?.prime?.(name); return false; }
      if (muted() || b.done || b.watching || b.ending) return true;
      const side = d.unit || (d.p ? 'p' : 'e'), key = 'bt-' + side + '-' + name;
      if (actions && !hit && !jets.has(key)) snd('jet.open', d.x);
      jets.set(key, { car: sourceCar(d), at: b.t, nozzle: !hit, x: d.x });
      SA.Audio.loop(name, key, { x: pan(d.x), vol: d.p ? 1 : hit ? 0.8 : 0.5, lp: d.p || hit ? undefined : 3600 });
      // 若开头缺音走过旧通路，接管之后只保留新录音自己的收阀。
      if (!hit && d.id === 'flamer' && st.flames) delete st.flames[side];
      return true;
    }
    let crowdDip = 0;
    const muted = () => !SA.Audio;
    const pan = (x) => { const c = B() && B().cam; if (!c || !Number.isFinite(x) || !Number.isFinite(c.x) || !Number.isFinite(c.w)) return 0.5; return Math.max(0, Math.min(1, (x - c.x) / Math.max(1, c.w))); };
    const actions = SA.AudioLab?.battle && SA.AudioActions(b, pan);
    function snd(name, x, vol = 1, gap = 0, pitch, lp, v, tailOf) {
      if (muted()) return;
      if (gap) { const now = performance.now() / 1000; if (now - (st.sndT[name] ?? -Infinity) < gap) return; st.sndT[name] = now; }
      // 终结炮击毁分轨已含钢板、锅炉、泄压和落石。同一帧各模块再报破坏时不叠放旧声。
      if (st.queen && (QUEEN_REPLACED.has(name) || name.startsWith('war.'))) return;
      const ambient = BACKGROUND.has(name) || name.startsWith('war.drive.');
      const important = IMPORTANT.has(name) || name === 'ordnance.heavy' || name === 'war.weapon.heavy' || name === war?.fire.cannon_giant
        || name.startsWith('war.break.') || name.startsWith('war.wreck.')
        || (name.startsWith('trial.') && !/^trial\.(field|yard|stand|steel)\./.test(name));
      const priority = ambient ? 0 : important ? 2 : 1;
      return SA.Audio.play(name, { x: pan(x), vol, pitch, lp, v, ambient, priority, stand, tailOf, space: yard && SPACE[name] });
    }
    function duck(depth) {
      if (muted()) return;
      SA.Audio.duck(depth);
      if (stand && !actions) crowdDip = Math.max(crowdDip, depth * 0.42);
    }
    // 同一轮贯穿、撕裂、终结只迎来一阵反应。实录的起势留了一点人群反应时间。
    const cheer = vol => { if (stand && !show && !crowd) snd('trial.stand.cheer', null, vol, 3.4); };
    // 同一发先撞甲、再裂开、最后可能决胜。看台先等半拍，只唱出这轮最强的一种反应。
    // 上次的余音还在时，小动静会被淹没，重炮连破和终结仍可把人群情绪往上推。
    function react(name, rank, volume) {
      if (!show || rank <= (st.reaction?.rank || 0) || (st.rest > 0 && rank <= st.rank)) return;
      // 掠顶要等弹丸越过车尾才能确认，观众已经看见它擦过，确认后可更快起声。
      st.reaction = { name, rank, volume, delay: (name === 'miss' ? 0.025 : 0.115) + Math.random() * 0.135 };
    }
    function crowdStep(dt) {
      st.rest = Math.max(0, (st.rest || 0) - dt);
      const r = st.reaction;
      if (!r || (r.delay -= dt) > 0) return;
      st.reaction = null;
      st.rank = r.rank;
      st.rest = [0, 1.4, 2.6, 3.1, 7][r.rank] + Math.random() * 0.72;
      snd('trial.crowd.' + r.name, null, r.volume);
    }
    if (SA.Audio) SA.Audio.load();

    // 分镜样本可在指定时点之前完成异步解码。已跳过、暂停或过期的机械动作不补播，避免声音追赶画面。
    function cinemaPlay(name, options, phase) {
      if (SA.Audio.ready(name)) return SA.Audio.play(name, options);
      const started = performance.now();
      Promise.resolve(SA.Audio.load([name])).then(() => {
        const elapsed = (performance.now() - started) / 1000;
        if (st.disposed || st.paused || st.cinema !== phase || elapsed > Math.max(0.2, options.delay || 0)) return;
        SA.Audio.play(name, { ...options, delay: Math.max(0, (options.delay || 0) - elapsed),
          stopIn: options.stopIn ? Math.max(0.01, options.stopIn - elapsed) : 0 });
      });
    }

    // 序幕镜头由视图传入提示，音量包络与广播按真实音频秒数推进，不被炮弹慢动作拉长音高。
    // 所有提示可在暂停后重新调用；正常战役没有这个控制器，也不会改变其混音。
    function cue(name, elapsed = 0) {
      if (!b?.opts?.openingDuel || !SA.Audio || st.disposed) return;
      st.cinema = name;
      const level = (value, seconds, delay = 0) => { cinema?.effects(value, seconds, delay); music?.setLevel?.(value, seconds, delay); };
      const play = (sound, vol, x = 0.5, pitch = 1, delay = 0) => cinemaPlay(sound, { vol, x, pitch, delay, priority: 2 }, name);
      if (name === 'entry') {
        st.entry = true;
        level(0, 0);
        // 第一辆试验车先让点火、链板和传动进入近景，配乐在它们下面渐起。
        cinema?.effects(1, 3.2, 0.45); music?.setLevel?.(0.72, 1.8, 0.12);
        const entryLoops = () => {
          if (st.cinema !== 'entry' || st.paused || st.disposed) return;
          SA.Audio.loop('trial.stand.crowd', 'bt-cinema-crowd', { vol: 0.62, lp: 2800 });
        };
        entryLoops();
        // 首次载入还在解码时，黑场中的履带可在录音就绪后进入。离场和跳镜头会取消这次补起。
        Promise.resolve(cinemaReady).then(entryLoops);
      } else if (name === 'queen') {
        // 扩大两侧的人群层次和跟声，动态压缩器仍为炮声和全场峰值保留余量。
        music?.setLevel?.(0.8, 0.45);
        play('trial.crowd.qual.rise', 1.6, 0.08, 0.94);
        play('trial.crowd.qual.cheer', 1.35, 0.91, 1.02, 0.23);
        play('trial.crowd.qual.wave', 1.1, 0.46, 0.97, 0.75);
        SA.Audio.loop('trial.stand.crowd', 'bt-cinema-crowd', { vol: 1.3, lp: 4300 });
      } else if (name === 'host-left' || name === 'host-right') {
        // 入场介绍只补短广播，发动机、链板和人群仍沿各自的入场声轨继续。
        cinema?.host(true);
      } else if (name === 'host') {
        // 女王入场的长欢呼仍在响。广播时把现场与配乐压到拟声下方，两句的停顿才能清楚可辨。
        cinema?.effects(0.045, 0.18); music?.setLevel?.(0.055, 0.18); cinema?.host();
      } else if (name === 'ready') {
        st.entry = false;
        cinema?.stopGroup('host');
        SA.Audio.stop('bt-cinema-crowd');
        level(1, 0.7);
      } else if (name === 'load') {
        cinema?.effects(0.52, elapsed ? 0 : 0.4); music?.setLevel?.(0.035, elapsed ? 0 : 0.35); cinema?.load(elapsed);
        // 两趟吊装分别从左、右向炮口收拢。药筒轻而短，弹头落座更沉，闭锁后留出最后 0.2 秒。
        for (const [sound, at, vol, pitch, x] of [
          ['trial.open', 0, 0.85, 0.83, 0.34], ['trial.haul', 0.12, 1.1, 1, 0.34],
          ['mechanism.feed', 0.78, 1.45, 0.96, 0.42], ['mechanism.lock', 1.53, 1.35, 0.85, 0.5],
          ['chain', 1.83, 0.91, 0.67, 0.68], ['trial.feed', 2.52, 1.05, 0.83, 0.61],
          ['trial.seat', 3.03, 1.12, 0.79, 0.5], ['trial.press', 3.68, 1.15, 0.8, 0.5],
          ['trial.lock', 4.21, 1.25, 0.78, 0.5], ['steam.hiss', 4.52, 0.68, 0.81, 0.5],
        ]) if (at >= elapsed) cinemaPlay(sound, { vol, x, pitch, delay: at - elapsed, stopIn: 4.8 - elapsed, priority: 2 }, name);
      } else if (name === 'blast') {
        cinema?.stopGroup('load');
        // 配乐退到远处。现场保留炮声、引擎与看台的层次，频带按受震的听觉曲线收窄。
        music?.setLevel?.(0.012, 0.08);
        // 给炮口前沿留出全频，出膛后 0.26 秒收进耳鸣。
        cinema?.effects(1, 0);
        cinema?.effects(muffled, 0.06, 0.20);
        cinema?.ring(false, !!st.queen);
        // 对面看台的低沉反射晚于近场爆点。人群跟声再晚半拍，两者都在受震的听觉滤波内。
        if (!st.queen) cinemaPlay('cannon.fire', { v: 1, vol: 0.43, pitch: 0.62, lp: 1250, delay: 0.24,
          x: 0.24, space: 0.8, stand: true, priority: 2 }, name);
        // 慢镜末段原本被听成炮弹尖啸的还有看台跟声。只留远处的闷响，在落点前收住。
        cinemaPlay('trial.crowd.qual.wave', { vol: 0.49, pitch: 0.8,
          lp: 930, delay: 0.68, x: 0.54, endIn: 6.15 }, name);
      } else if (name === 'impact') {
        if (!st.queen) cinema?.stopGroup('ring', 0.32);
        // 命中时真实撞甲、断件、破裂会同帧到来，一起限制起音，随后再让残骸声恢复。
        cinema?.effects(0.47, 0); cinema?.effects(1, 1.15, 0.32);
        music?.setLevel?.(0.12, 0.12);
        if (st.queen) {
          st.queen.hit = SA.Audio.ctx().currentTime;
          SA.Audio.play('trial.queen.wreck', { priority: 3 });
        } else {
          play('trial.burst', 0.72, 0.2, 0.86);
          play('impact.fall', 0.52, 0.2, 0.7, 0.28);
        }
      } else if (name === 'exit') {
        cinema?.stopGroup('host');
        // 定版的听觉已经恢复，退场时不再套用早期命中的低通斜坡。
        if (!st.queen) cinema?.stopGroup('ring', 0.3);
        level(0, 1.2);
      }
    }

    // 视觉事件：只放声音，不拦截（battle-view 照常往下处理）
    function event(type, d) {
      if (actions?.event(type, d)) return;
      switch (type) {
        // 同一回转只有入挡、过中、锁止三处机械声。与主炮装填计时和随机流独立。
        case 'turn':
          if (d.phase === 'engage') snd('mechanism.feed', d.x, 0.60, 0, 0.86, 3700);
          if (d.phase === 'pivot') snd('chain', d.x, 0.48, 0, 0.76, 3200);
          if (d.phase === 'lock') snd('mechanism.lock', d.x, 0.78, 0, 0.93, 4600);
          break;
        case 'surrender-start':
          if (!b.opening) effect('signal.flag', b.e.pivX, 1, 0.5);
          break;
        case 'result-start':
          if (b.timeout) {
            if (st.finalBell) break;
            st.finalBell = true;
            effect('signal.bell', null, 1);
          } else if (b.defeatFlag || b.victoryFlag)
            effect('signal.flag', (b.defeatFlag ? b.p : b.e).pivX, 0.9, 0.5);
          break;
        case 'defeat':
          if (!st.defeat) {
            st.defeat = true;
            if (cues && SA.Audio.ready('cue.defeat')) SA.Audio.play('cue.defeat', { delay: 0.34 });
            else SA.Audio?.play('ui.error', { vol: 1.15, pitch: 0.72 });
          }
          break;
        case 'fire': {
          if (war && d.p && d.id === b.p.sel) focusLock();
          if (spray(d, false)) break;
          if (war && d.id === 'flamer') {
            const side = d.unit || (d.p ? 'p' : 'e');
            (st.flames ||= {})[side] = { car: sourceCar(d), at: b.t };
          }
          const queenShot = b.opts.openingDuel && !d.p && d.id === 'cannon_giant';
          // 炮口自带耳鸣，必须与车毁轨成套选用。缺任何一条时都不能再叠放半套录音。
          const splitQueen = queenShot && SA.Audio?.ctx?.() && SA.Audio.ready('trial.queen.wreck');
          const eject = d.id === 'cannon_s' && !sound.version && local('cannon.eject');
          const group = war?.fire[d.id];
          const shotName = queenShot ? splitQueen && local(actions ? 'trial.queen.blast' : group) :
            eject || (actions && ordnance[group] ? muzzle(group) : local(group));
          // 在近处保留第一声爆点和低频尾巴。刚进场若尚未解码完，仍能听到原本的开火声。
          const heavy = campaign ? GRADE[FIRE[d.id]] === 'heavy' : d.p && d.id === 'cannon_heavy' && heavyAudio;
          // 在出膛当帧决定整套声音。任一素材未就绪就完整沿用原方案，不在弹道中途换声。
          if (splitQueen && (shotName || SA.Audio.ready('trial.queen.blast'))) {
            // 只在序战沿用定版电影总线的增益。开火轨包含完整耳鸣，车毁等实际终结通知。
            const blast = shotName || 'trial.queen.blast';
            const vol = actions ? 1 : SA.Audio.BANK['trial.queen.blast'].vol / SA.Audio.BANK[blast].vol;
            st.queen = { start: SA.Audio.ctx().currentTime, blast, vol };
            SA.Audio.play(blast, { priority: 3, vol });
            duck(0.96);
            break;
          }
          if (heavy && !shotName && SA.Audio?.ready('trial.blast')) {
            // 女王序幕的巨炮是近场终结主声，保留低频与起音，不能套远处敌炮的衰减。
            const shot = snd('trial.blast', d.x, queenShot ? 1.12 : d.p ? 1 : 0.43, 0, d.id === 'cannon_giant' ? 0.9 : 1, d.p || queenShot ? 0 : 3600);
            if (stand && (d.p || queenShot)) reports.set(d.id, shot);
            duck(d.p || queenShot ? 0.96 : 0.78);
            break;
          }
          const name = FIRE[d.id] || (d.shell ? 'cannon.fire' : 'gun.shot');
          const far = d.p ? 1 : 0.68;
          const grade = (field || shotName) && GRADE[name];
          if (shotName || (grade && grade !== 'heavy' && SA.Audio?.ready('trial.field.fire.' + grade))) {
            // 不随整场倍速拉低音高。远车保留起音方向，把高频和音量一起收远。
            // 霰弹共用一次低沉炮口声，随后只补一声短促的机构回响。七颗弹丸不重复叠放发射声。
            const scatter = d.id === 'scatter_gun';
            const vary = scatter || (shotName && d.id !== 'cannon_giant' && !GAP[d.id]);
            const rate = vary ? PITCH[d.id] || 1 : 1;
            const giant = shotName && d.id === 'cannon_giant';
            const shot = snd(shotName || 'trial.field.fire.' + grade, d.x, d.p ? 1 : 0.43,
              GAP[d.id] || 0, (d.p || giant ? 1 : 0.94) * rate, d.p || giant ? 0 : 3600);
            if (scatter && SA.Audio.ready('mechanism.lock')) SA.Audio.play('mechanism.lock',
              { x: pan(d.x), vol: d.p ? 0.44 : 0.2, pitch: 1.1, delay: 0.075, lp: d.p ? 8000 : 3400 });
            if (stand && d.p && grade && grade !== 'mg' && !giant) reports.set(d.id, shot);
            if (grade === 'heavy') duck(d.p ? 0.96 : 0.78);
            if (grade === 'medium') duck(d.p ? 0.5 : 0.31);
            break;
          }
          snd(name, d.x, far * (name === 'gun.shot' ? 0.82 : 1), GAP[d.id] || 0, PITCH[d.id], d.p ? 0 : 6900);
          if (name === 'cannon.heavy') duck(d.id === 'cannon_giant' ? 0.92 : 0.78);
          else if (name === 'cannon.fire') duck(0.48);
          if (d.id === 'harpoon') snd('chain', d.x, 0.7);
          break;
        }
        case 'nearMiss':
          effect('flight.pass', d.x, d.p ? 0.58 : 1, 0.17);
          if (d.p) react('miss', 2, 1.05 - 0.34 * d.clearance / SA.K.CELL);
          break;
        case 'salvo': react('roar', 3, d.broken >= 3 ? 1.08 : 0.88); break;
        case 'ovation': react('win', 4, 1); break;
        case 'salute': snd('trial.crowd.salute', d.x); break;
        case 'flatten':
          // 刚裂开的钢板已有撕裂声。再次压过旧残架时才补一声更低、更慢的挤压。
          if (!d.strike && !d.loose && st.tearAt !== B().t) snd('trial.steel.tear', d.x, 0.81, 0.22, 0.75, 3520);
          break;
        case 'steam':
          if (d.action === 'jet') {
            const last = lastJet.get(d.unit) ?? -Infinity;
            lastJet.set(d.unit, b.t);
            if (b.t - last > 0.45) snd('mechanism.feed', d.x, 0.74, 0.18, 1.22, 5200);
          } else if (d.action === 'shell') {
            snd('steam.hiss', d.x, 0.45, 0.28, 1.24, 3900);
          } else if (d.action === 'thrust') {
            snd('mechanism.lock', d.x, 0.82, 0.2, 0.75, 3300);
            if (!effect('power.vent', d.x, 0.78, 0.32)) snd('steam.hiss', d.x, 0.85, 0.32, 0.72);
          } else if (d.action === 'flash') {
            snd('boom.big', d.x, 0.32 + d.strength * 0.3, 0.26, 0.77, 2150);
          }
          break;
        case 'gauntlet':
          // 远景炮口的低通爆鸣与前景落点分开。停火先收阀，重新接敌只鸣一次笛。
          // 压轴车的方向由重锁声交代，三车同帧到达也不会叠三次。
          if (d.action === 'battery') {
            snd('cannon.fire', d.x, 0.51, 0.55, 0.79, 1600);
          } else if (d.action === 'quiet') {
            snd('mechanism.feed', d.x, 0.6, 0.24, 0.78, 3300);
            snd('steam.hiss', d.x, 0.64, 0.32, 0.74, 3700);
          } else if (d.action === 'whistle' && !muted()) {
            SA.Audio.steamWhistle();
            snd('steam.hiss', d.x, 0.56, 0.2, 0.92);
          } else if (d.action === 'arrive' && d.boss) {
            snd('mechanism.lock', d.x, 0.78, 0.24, 0.69, 4300);
          }
          break;
        case 'contact': {
          if (sound.originalView) break;
          // 击碎音由破坏事件单独负责。未碎接触只报一声短音，沿用同名限流和总并发预算。
          const material = terrainMaterial(d.kind), force = Math.min(1, d.speed * Math.sqrt(d.mass / 3) / 105);
          const name = d.kind === 'land' ? 'impact.fall' : d.kind === 'wreck' ? 'crush.machine'
            : ['wire', 'scrap', 'hedgehog'].includes(d.kind) ? 'mechanism.lock'
            : ['ledge', 'wall', 'gate'].includes(d.kind) || material === 'metal' ? (force > 0.6 ? 'hit.metal.heavy' : 'hit.metal.light')
            : material === 'wood' ? 'hit.thud' : 'ram.thud';
          snd(name, d.x, 0.34 + 0.52 * force, 0.13, 1.1 - 0.3 * force);
          break;
        }
        case 'mob': {
          // 只报短促且可定位的动作。排枪、连爆和碾过整列步兵按同名限流，不逐兵压过主车。
          if (d.action === 'hit') {
            const name = d.deflect ? 'hit.ricochet' : d.kind === 'soldier' || d.kind === 'barrel' ? 'hit.thud' : 'hit.metal.light';
            snd(name, d.hitX ?? d.x, d.deflect ? 0.78 : 0.43, d.deflect ? 0.1 : 0.075, d.deflect ? 1.14 : 1);
          }
          if (d.action === 'warn' || d.action === 'lay') snd('mechanism.lock', d.x, 0.92, 0.15, 1.46);
          if (d.action === 'cool') snd('scrap.pickup', d.x, 0.72, 0.23, 1.08);
          if (d.action === 'fire') {
            if (d.style === 'steamjet') snd('steam.hiss', d.x, 0.39, 0.32, 1.16);
            else if (d.style === 'mortar' || d.style === 'sentry') snd('cannon.small', d.x, 0.45, 0.14, 1.14);
            else if (d.style !== 'drop') snd('gun.shot', d.x, 0.44, 0.095, 1.22);
          }
          if (d.action === 'impact') snd('hit.metal.light', d.x, 0.38, 0.12);
          if (d.action === 'mine' || d.action === 'death' && (d.critical || d.kind === 'barrel' || !actions && d.kind === 'flank_spider'))
            snd('boom', d.x, d.critical ? 0.94 : 0.55, 0.125, d.critical ? 0.77 : 1.13);
          if (d.action === 'death' || d.action === 'crash') {
            // 密集碾压压低机件声的音高和高频，每个短窗最多一组重击，铁皮余响再隔一次。
            if (d.cause === 'crush') {
              const now = B().t;
              st.crushRun = now < st.crushTail ? Math.min(4, st.crushRun + 1) : 1;
              st.crushTail = now + 0.38;
              const pitch = 1.02 - st.crushRun * 0.055 - ((d.sizeScale || 1) - 1) * 0.26;
              snd('crush.machine', d.x, 0.66, 0.115, pitch, 4100);
              snd('crush.plate', d.x, 0.47, 0.24, pitch * 0.94, 3200);
            } else {
              snd('crush.machine', d.x, 0.43, 0.115);
              if (d.critical) snd('crush.plate', d.x, 0.6, 0.2);
            }
            if (d.kind === 'supply_cart') snd('steam.hiss', d.x, 0.61, 0.18, 0.78);
          }
          break;
        }
        case 'terrain': {
          // 动作本身只响一次。喷汽、棘爪与最终撞击按实际机关相位分开触发。
          if (d.action === 'whistle') {
            if (d.kind === 'bell') { if (!muted()) SA.Audio.alarmBell(); break; }
            if (!muted()) SA.Audio.steamWhistle();
            snd('steam.hiss', d.x, 0.88, 0, 1.14);
            break;
          }
          if (d.kind === 'water' && d.action === 'fall') {
            if (!muted()) SA.Audio.subBoom(0.67);
            if (actions) { snd('splash.column', d.x, .8, .1); break; }
          }
          // 散砖也会发出 break，只有固定墙本身带有图纸障碍编号。
          if (actions && d.action === 'break' && cover[d.kind] && (d.kind !== 'brick' || d.blocker)) {
            if (d.kind === 'crate' && !terrainProfile) snd('cover.crate', d.x, .82, .09, 1);
            else snd(cover[d.kind], d.x, .8, .1);
            break;
          }
          if (terrainProfile && !['steam', 'whistle'].includes(d.action)) {
            const material = d.kind === 'water' ? 'water' : terrainMaterial(d.kind);
            const action = d.action === 'loose' ? 'strain' : ['fall', 'break'].includes(d.action) ? 'fracture' : 'chip';
            const name = `terrain.${material}.${action}`;
            SA.Audio.prime?.(name);
            if (local(name)) { snd(name, d.x, 0.8, 0.1); break; }
          }
          // 沿用战役原声的林场同样有倒木和树桩，断裂时取木料短音，不切换底声或配乐。
          const sound = d.action === 'steam' ? 'steam.hiss' : d.action === 'loose' ? 'mechanism.lock'
            : d.action === 'fall' ? 'impact.fall' : d.kind === 'basalt' || d.kind === 'brick' ? 'crush.rock'
            : d.kind === 'log' || d.kind === 'trunk' || d.kind === 'crate' ? 'crush.wood' : 'crush.machine';
          snd(sound, d.x, 0.82, 0.09, d.action === 'fall' ? 0.82 : 1);
          break;
        }
        case 'terrainDamage': {
          // 使用真实的材料受击和承重阶段，不为声音另算耐久，也不把每一帧载荷当成一次撞击。
          if (actions) {
            if (d.action === 'dig' && d.skin === 'ice') {
              if (!muted()) SA.Audio.play('ice.shard', { x: pan(d.x), priority: 2 });
              break;
            }
            if (d.kind === 'ice' && (d.action === 'fracture' || d.action === 'collapse')) {
              const crack = d.action === 'fracture';
              snd(crack ? 'ice.crack' : 'ice.collapse', d.x, crack ? 1 : .86, .12, 1);
              break;
            }
            if (d.action === 'sink') { snd('splash.sink', d.x, 1, .12, 1, 3800); break; }
          }
          if (terrainProfile && ['chip', 'strain', 'fracture', 'collapse', 'sink'].includes(d.action)) {
            const material = d.action === 'sink' ? 'water' : terrainMaterial(d.kind);
            const action = d.action === 'chip' || d.action === 'strain' ? d.action : 'fracture';
            const name = `terrain.${material}.${action}`;
            SA.Audio.prime?.(name);
            if (local(name)) {
              const stage = Math.max(1, Math.min(3, d.stage || 1));
              const level = d.action === 'chip' ? Math.min(0.7, 0.22 + (d.damage || 0) / 45)
                : d.action === 'strain' ? 0.4 + stage * 0.19 : d.action === 'collapse' ? 0.86 : 1;
              snd(name, d.x, level, d.action === 'chip' ? 0.08 : 0.12, 1, material === 'water' ? 3800 : undefined);
              break;
            }
          }
          // 挖土沿用本发落点声。失稳、坠地和管网泄压均只响应一次实际状态变化。
          if (d.action === 'dig') break;
          if (d.action === 'chip' || d.action === 'strain') {
            const name = d.kind === 'ice' || d.kind === 'glass' ? 'hit.ping'
              : d.kind === 'girder' ? 'mechanism.lock' : d.kind === 'rotten' ? 'crush.splinter' : 'crush.rock';
            snd(name, d.x, d.action === 'chip' ? 0.22 : 0.34, 0.12, 0.78, 3400);
            break;
          }
          // 单块弱板先裂、再落到托架。两下都比整跨落地轻，玻璃优先用已就绪的碎窗声。
          if (d.kind === 'glass' || d.kind === 'rotten') {
            const glass = d.kind === 'glass', broken = d.action === 'fracture';
            if (glass && broken && effect('hit.glass', d.x, 0.82, 0.06, 1.1)) break;
            const name = glass ? 'crush.plate' : broken ? 'crush.splinter' : 'crush.wood';
            snd(name, d.x, broken ? 0.82 : 0.5, 0.06, glass ? 1.24 : 0.94);
            break;
          }
          const sound = d.action === 'steam' ? 'steam.hiss' : d.action === 'gas' ? 'boom.big'
            : d.action === 'collapse' || d.action === 'sink' ? 'impact.fall'
            : d.kind === 'girder' ? 'crush.machine' : 'crush.rock';
          snd(sound, d.x, 0.86, 0.12, d.action === 'collapse' ? 0.76 : 1);
          break;
        }
        case 'impact':
          if (d.mobHit) break; // 七轨的炮弹撞甲由真实接触通知单独处理，兵身材质只取一次。
          if (actions && !d.car && JET[d.w]) break;
          if (d.debris === 'bedrock') snd('trial.steel.glance', d.x, 0.58, 0.06, 1.14);
          else impact(d);
          break;
        case 'pierce':
          if (!effect('flight.pierce', d.x, d.broken ? 1 : 0.68, 0.065))
            snd(field ? contact + 'split' : 'trial.split', d.x, d.broken ? 1 : 0.68, 0, d.broken ? 0.93 : 1.1);
          break;
        case 'crush':
          duck(0.91);
          snd('trial.crush', d.x, 0.78 + 0.22 * d.force, 0, 1.02 - 0.14 * d.force);
          cheer(0.92);
          break;
        case 'ram': ram(d); break;
        case 'particles':
          if (d.boom?.n >= 15) {
            duck(0.87);
            if (!effect('wreck.blast', d.boom.x, 0.88, 0.18)) snd('boom.big', d.boom.x, 0.68, 0.18, 0.9, 4500);
          }
          break;
        case 'ricochet':
          // 跳走的主弹只在这里发声，后到的 impact 不再重播。溅射各格不重复发出完整撞甲声。
          if (JET[d.w] && !sound.version && local(JET[d.w] + '.hit')) break;
          if (war && d.source === 'splash') break;
          if (effect('flight.glance', d.x, d.p ? 0.82 : 0.6, 0.075, GRADE[FIRE[d.w]] === 'mg' ? 1.21 : 1)) break;
          if (d.source !== 'splash' && local(war?.hit[d.id])) {
            plateHit(d, GRADE[FIRE[d.w]] || 'light', true);
          } else if (contactAudio) {
            const grade = GRADE[FIRE[d.w]];
            if (grade && d.source !== 'splash') plateHit(d, grade, true);
          } else snd(field ? contact + 'glance' : 'hit.ricochet', d.x, field ? 0.82 : 0.45, 0.09, 0.96, 7200);
          break;
        case 'hit':
          // 实扣是唯一依据。直击声在 impact 处理，不从浮动文字再播一份，也不让连锁波及叠成一团。
          if (d.attackerP && d.sourceId === 'cannon_heavy' && sound.heavyView) break;
          if (d.source === 'through' && d.armor !== 'bounce' && effect('flight.pierce', d.x, 0.78, 0.09)) break;
          // 直击、弹开各有一次独立通知。后件和近战只补短层，溅射不逐格堆叠。
          if (d.armor !== 'bounce' && (d.source === 'through' || d.source === 'melee' || d.source === 'blast') &&
              local(war?.hit[d.id])) {
            snd(war.hit[d.id], d.x, d.broken ? 0.57 : 0.39, 0.1, 1.08, 5600);
            break;
          }
          // 普通直射的后件由 hit 直接通知。跳弹已有擦响，重炮逐层的破口则由上面的 pierce 单独放声。
          if (d.source === 'through' && (!field || d.armor !== 'bounce')) snd(field ? contact + 'split' : 'impact.punch', d.x, 0.6, 0.1, 1.12);
          else if (d.source === 'splash' && d.damage > 4) snd('hit.thud', d.x, 0.32, 0.14, 0.77);
          break;
        case 'break':
          if (!d.detached) {
            duck(0.65);
            // 连成一条裂缝的多件只拉响一次长撕裂，每个后件在 pierce 处保留各自的短促崩口。
            const fracture = local(war?.broken[d.id]);
            if (fracture) {
              // 一发多碎只让同材质响一次。玻璃和锅炉可在同发保留各自的破裂。
              if (st.fractureAt !== B().t) { st.fractureAt = B().t; st.fractures = new Set(); }
              if (!st.fractures.has(fracture)) {
                const level = st.fractures.size ? 0.51 : 0.94;
                st.fractures.add(fracture);
                snd(fracture, d.x, level, 0.065, d.id === 'tank_s' ? 1.09 : d.id === 'water_l' ? 0.87 : 1);
                st.tearAt = B().t;
              }
            } else if (steel) {
              // 炮弹按同发编号合并，车体冲撞按同一结算时刻合并，独立的下一发无需等冷却。
              if (d.strike ? st.tearStrike !== d.strike : st.tearAt !== B().t) {
                const played = snd('trial.steel.tear', d.x, d.layer === 'side' ? 0.72 : 1, 0, d.layer === 'side' ? 1.09 : 0.97);
                if (played && d.strike) st.tearStrike = d.strike;
                if (played) st.tearAt = B().t;
              }
            } else snd(yard ? 'trial.yard.tear' : field ? 'trial.field.tear' : 'impact.tear', d.x, 0.93, 0.15, d.layer === 'side' ? 1.07 : 0.96);
            const part = show && !d.p && SA.MODULES[d.id];
            if (part && (part.armor || part.dmg || part.dmgPerSec)) react('gasp', 1, part.armor ? 1 : 0.87);
            cheer(d.p ? 0.59 : 0.86);
          } else if (!effect('wreck.debris', d.x, 0.68, 0.16)) snd(field ? 'trial.field.debris' : 'chain', d.x, 0.35, 0.16, 0.79, 5100);
          break;
        case 'land':
          if (!effect(d.w * d.h >= 2 * SA.K.CELL ** 2 ? 'wreck.fall' : 'wreck.debris', d.x, 0.84, 0.12))
            snd(field ? 'trial.field.debris' : 'impact.fall', d.x, 0.87, 0.12);
          break;
        case 'final':
          duck(0.97);
          cheer(1);
          // 打掉最后一件武器时，保留本次破裂的余音，不虚构一次过热或爆炸。
          if (!d.disarmed && !effect(d.thermal ? 'power.vent' : 'wreck.collapse', d.x, 0.85, 0.22))
            snd(d.thermal ? 'steam.hiss' : 'boom.big', d.x, 0.68, 0.22, 0.66, 2700);
          break;
      }
    }

    // 一颗弹只取一次硬接触。跳弹用同一材质中更短、更亮的起音，挡住的炮弹压暗，枪弹仍留弹头咬钢的脆口。
    function plateHit(d, grade, bounce, report) {
      const [fallback, weight, rate] = PLATE[grade], gun = grade === 'mg';
      const material = local(war?.hit[d.id]);
      const queen = b.opts.openingDuel && d.w === 'cannon_giant';
      const level = (d.p || queen ? 1 : gun ? 0.48 : 0.54) * weight;
      const stopped = d.armor === 'stop';
      const pitch = rate * (bounce ? 1.24 : stopped ? 0.93 : 1);
      const lp = gun ? (stopped ? 7200 : 9900) : stopped ? 4150 : d.p || queen ? 0 : 5300;
      snd(material || fallback, d.x, level * (bounce ? 0.7 : 1) * (material && gun ? 0.53 : 1),
        0, pitch * (material && gun ? 1.19 : 1), lp, undefined, report);
      if (!bounce && grade === 'heavy') duck(0.88);
      else if (!bounce && grade === 'medium') duck(0.56);
    }

    // 每发只播一次车体接触。跳弹用擦过声，地面和木箱沿用各自素材，后续破口另由 pierce 触发。
    function impact(d) {
      // 擦甲、弹开或未造成实扣也属于接触，地面和障碍物不触发车体声。
      if (d.car && spray(d, true)) return;
      const report = stand && d.p && reports.get(d.w);
      if (report) reports.delete(d.w);
      if (d.car && d.armor === 'bounce') return;
      const grade = field && d.car && GRADE[FIRE[d.w]];
      if (d.big && !d.car && !d.crate && !d.mob) {
        const big = GRADE[FIRE[d.w]] === 'heavy' || d.w === 'mortar';
        if (effect(big ? 'flight.crater' : 'flight.dirt', d.x, d.nearMiss ? 0.48 : d.p ? 0.87 : 0.61, 0.09)) return;
      }
      if ((d.car && local(war?.hit[d.id])) || (grade && contactAudio && SA.Audio?.ready(PLATE[grade][0]))) {
        plateHit(d, grade || GRADE[FIRE[d.w]] || 'light', false, report);
        return;
      }
      if (grade && !contactAudio && SA.Audio?.ready(contact + 'hit.' + grade)) {
        const stopped = d.armor === 'stop';
        // 只在本车确实打中时为落点让出同档炮声的尾部。连发和打空都不触发。
        const level = d.p ? 1 : stand && grade === 'mg' ? 0.44 : 0.54;
        const lp = stopped ? (stand ? 4750 : 2650) : grade === 'mg' ? (stand ? 7200 : 5100) : d.p ? 0 : 4800;
        snd(contact + 'hit.' + grade, d.x, level, 0, stopped ? 0.9 : 1, lp, undefined, report);
        if (grade === 'heavy') duck(0.88);
        else if (grade === 'medium') duck(0.56);
        return;
      }
      // 实际撞上车体或地面时再给第二声。打空的远处落点更闷，跳弹只保留原有的擦响。
      if (d.p && heavyAudio && GRADE[FIRE[d.w]] === 'heavy' && SA.Audio?.ready('trial.burst')) {
        // 险失时把远处落地的爆响退到看台后，保留近处的开火与装填。
        snd('trial.burst', d.x, d.car ? 1 : d.nearMiss ? 0.43 : 0.66, 0, d.car ? 1 : 0.9,
          d.armor === 'stop' || d.nearMiss ? 1850 : d.car ? 0 : 2450);
        duck(d.car ? 0.88 : 0.52);
        return;
      }
      // 未解码的变体和没有分档的车体接触只留低沉的碰撞，避免在开场或缺资源时退回旧的尖响。
      if (yard && d.car) {
        snd('hit.thud', d.x, d.big ? 0.85 : 0.5, 0.04, d.big ? 0.75 : 0.93, 2400);
        return;
      }
      if (d.car) {
        const near = d.p ? 1 : 0.83;
        if (d.big) {
          const strong = d.damage >= 34 || d.splash > 60;
          if (strong) duck(0.75);
          snd('impact.punch', d.x, (d.broken ? 0.44 : strong ? 1 : 0.78) * near, 0.065,
            d.armor === 'through' ? 1.09 : strong ? 0.76 : 0.95, d.armor === 'stop' ? 1850 : 6500);
          if (strong && !d.broken) snd('hit.shell', d.x, 0.42 * near, 0.12, 0.8, 3500);
        } else if (!d.broken) {
          snd('hit.thud', d.x, 0.36 * near, 0.04, 1.05, 3600);
          if (d.armor) snd('hit.ping', d.x, 0.28 * near, 0.075, 0.96, 5900);
        }
      } else if (d.crate) snd('crush.wood', d.x, d.big ? 0.8 : 0.4, 0.05);
      else if (d.big && !d.mob) snd('cannon.hit', d.x, 0.7);
    }

    // 撞击（battle.js 只通知的 ram 事件）：响度按撞击能量走——两车约化质量 × 相对速度²，以两辆 6 吨的车 60 px/s 对撞为 1；
    // 音高按两车平均重量走，越重越低沉。底下一层碎裂闷响（重量），上面一层按撞上去的东西换：
    // 车身对车身 = 钢板相撞的「哐」；铲斗 = 大铁板拍上去的低「哐」+ 刮擦的铁响；撞角 = 金属被撕开的尖锐撕裂声 + 碎裂；
    // 寡妇液压撞头 = 沉重的夯击 + 泄压；蒸汽撞锤 = 铁板一击 + 喷汽。特别重的一撞再垫一层重击
    function ram(d) {
      const ma = d.ma || 6, mb = d.mb || 6, mu = ma * mb / (ma + mb), avg = (ma + mb) / 2;
      if (war) {
        const name = d.topple ? 'war.wreck.topple' : (d.kinds || []).map(id => war.ram[id]).find(Boolean) || 'war.ram.body';
        if (local(name)) {
          const force = d.soft ? 0 : d.punch ? 0.8 : d.force ?? Math.min(1, Math.sqrt(mu / 3) * (d.speed || 0) / 80);
          if (steel && !d.punch && !d.soft) crowd?.ram(force);
          if (force > 0.35) duck(0.4 + 0.46 * force);
          snd(name, d.x, 0.21 + 0.86 * force, 0.08, Math.max(0.79, 1.11 - avg * 0.02), d.soft ? 1350 : d.low ? 3450 : 0);
          return;
        }
      }
      // 车身接触用双方的实际重量和速度。履带接地的撞点更暗，车身高处则保留钢壳咬合声。
      if (steel && !d.punch) {
        const force = d.force, pitch = Math.max(0.75, Math.min(1.12, 1.13 - avg * 0.026));
        if (!d.soft) crowd?.ram(force);
        if (d.soft || force < 0.21) {
          snd('trial.steel.bump', d.x, d.soft ? 0.24 : 0.37 + force, 0.09, pitch, d.soft ? 1280 : 3100);
        } else {
          duck(0.44 + 0.54 * force);
          snd('trial.steel.ram', d.x, 0.37 + 0.87 * force, 0.08, pitch * (1.1 - 0.18 * force), d.low ? 2950 : 0);
          if (force >= 0.42) SA.Audio?.subBoom?.(0.45 + 0.5 * force);
        }
        return;
      }
      const e = d.punch ? 1 : (mu / 3) * Math.pow((d.speed || 0) / 60, 2), k = Math.max(0.12, Math.min(2.2, Math.sqrt(e)));
      const vol = Math.min(1, 0.28 + 0.42 * k), pitch = Math.max(0.68, Math.min(1.2, 1.18 - (avg - 4) * 0.035)) * (0.95 + Math.random() * 0.1), x = d.x;
      const kinds = d.kinds || [], has = (id) => kinds.includes(id);
      if (d.soft) { snd('ram.thud', x, 0.16 + 0.1 * Math.min(1, k), 0.1, pitch * 0.85, 900); return; }   // 轻轻碰上：只有一下闷的
      if (k > 1.1) duck(Math.min(0.85, k * 0.48));
      snd('ram.thud', x, vol, 0.04, pitch * 0.9);
      if (has('spike')) { snd('hit.shell', x, vol * 0.75, 0, pitch * 1.05, 0, 2); snd('crush.machine', x, vol * 0.55, 0, pitch, 0, 0); }
      else if (has('bucket')) { snd('hit.plate', x, vol * 0.85, 0, pitch * 0.8); snd('hit.metal.heavy', x, vol * 0.35, 0, pitch * 0.85, 2600, 0); }
      else if (has('boss_ram')) { snd('hit.shell', x, vol * 0.8, 0, pitch * 0.85, 0, 1); snd('steam.hiss', x, 0.45, 0.3, 1.1); }
      else if (has('piston')) { snd('hit.plate', x, vol * 0.8, 0, pitch * 1.05); snd('steam.hiss', x, 0.4, 0.25, 1.25); }
      else snd('hit.plate', x, vol * 0.75, 0, pitch * 0.9);   // 车身对车身
      if (k > 1.1) snd('hit.shell', x, Math.min(0.7, 0.35 * (k - 1.1) + 0.2), 0, pitch * 0.8, 0, 1);   // 特别重的一撞：再垫一层低沉的重击
    }

    // 慢炮只听手操组最先能用的那一门。按真实进度越过阈值触发，没动力、切组和暂停都不靠定时器补响。
    function mechanism(p, dt) {
      let next = null, progress = -1;
      for (const w of p.weapons) {
        if (w.blocked || w.cell.id !== p.sel || w.m.reload < 1) continue;
        const f = SA.Battle.reloadProgress(p, w);
        if (f > progress) { next = w; progress = f; }
      }
      const prev = st.reload, same = next && prev?.key === next.key;
      const heavy = heavyAudio && GRADE[FIRE[next?.cell.id]] === 'heavy';
      const angle = next && (p.elev[next.key] ?? next.m.rest);
      const cannon = next?.m.proj === 'shell' && !next.m.tether && next.cell.id !== 'rocket_rack';
      if (war && same && cannon && dt > 0) {
        const turning = Math.abs(angle - prev.angle) / dt > 2.8;
        if (turning && !prev.turning) effect('load.slew', p.pivX, heavy ? 1 : 0.61, 0.48);
        prev.turning = turning;
      }
      if (heavyAudio) {
        // 鼠标静止时也可能还在减速。听实际炮管转速，屏蔽细微的车身颠簸与镜头追踪。
        const speed = heavy && same && dt > 0 ? Math.abs(angle - prev.angle) / dt : 0;
        const k = Math.min(1, speed / 12), x = pan(p.pivX);
        if (speed > 2.8) SA.Audio.loop('trial.slew', 'bt-slew', { vol: k, rate: 0.56 + 0.43 * k, x, lp: 850 + 1650 * k });
        else SA.Audio.stop('bt-slew');
        // 进度不前进时链条立即收住。回程比拉开略快，落件和合锁前各有一个空档。
        const load = heavy && same && progress > prev.progress ? SA.Dyn.heavyLoad(progress) : null;
        if (load?.moving) SA.Audio.loop('trial.haul', 'bt-haul', { vol: field ? 0.78 : 1, rate: load.moving > 0 ? 0.68 : 0.9, x, lp: field ? 3400 : 4900 });
        else SA.Audio.stop('bt-haul');
        // 传动底声先于链条起转。新版用同一段滚动实录贯穿往返，只随负载改变音量，不再两次升调。
        if (campaign || sound.heavyPunch) {
          if (load && progress > 0.14 && progress < 0.95 && !SA.Dyn.locking(p, next)) {
            const fade = Math.min(1, (progress - 0.14) * 12, (0.95 - progress) * 15);
            if (field) {
              SA.Audio.loop('trial.field.drive', 'bt-press', { vol: fade * (load.moving ? 0.92 : 0.63), rate: 1, x, lp: 2350 });
            } else {
              const lift = progress < SA.Dyn.feedAt ? load.slide : 1 - load.slide;
              const vol = fade * (load.moving ? 0.8 + 0.2 * lift : 0.54);
              const rate = 0.63 + 0.57 * lift + (load.moving < 0 ? 0.18 : 0);
              SA.Audio.loop('trial.press', 'bt-press', { vol, rate, x, lp: 1100 + 3200 * lift });
            }
          } else SA.Audio.stop('bt-press');
        }
      }
      if (!next) { st.reload = null; return; }
      if (!same || progress < prev.progress) {
        st.reload = { key: next.key, progress, angle, locked: false };
        return;
      }
      prev.angle = angle;
      if (progress > prev.progress) {
        const crosses = at => prev.progress < at && progress >= at;
        if (cannon && !next.m.indirect && crosses(0.29)) effect('load.eject', p.pivX, heavy ? 1 : 0.62, 0.26);
        if (heavy) {
          if (crosses(SA.Dyn.haulAt) && !effect('load.open', p.pivX)) snd('trial.open', p.pivX);
          if (crosses(SA.Dyn.feedAt) && !effect('load.feed', p.pivX)) snd('trial.feed', p.pivX);
          if (crosses(SA.Dyn.seatAt) && !effect('load.seat', p.pivX)) snd('trial.seat', p.pivX);
        } else if (crosses(SA.Dyn.feedAt)) {
          // 小中炮的进弹紧挨着命中尾音。保留滑轨运动，压低那一下尖锐的摩擦。
          if (!cannon || !effect('load.feed', p.pivX, 0.7, 0.42)) snd('mechanism.feed', p.pivX, 0.92, 0.42, yard ? 0.78 : 1, yard ? 1750 : 3900);
        }
        if (!prev.locked && SA.Dyn.locking(p, next) && prev.progress > 0.7) {
          // 合锁前后稍收场地声，给夹在敌车开火与下一发之间的短响留出空间。
          if (heavy) duck(0.89);
          if (!cannon || !effect('load.lock', p.pivX, heavy ? 1 : 0.72, 0.38)) {
            if (heavy) snd('trial.lock', p.pivX);
            else snd('mechanism.lock', p.pivX, 0.95, 0.38);
          }
          prev.locked = true;
        }
        prev.progress = progress;
      }
    }

    // 只在冷车点火时读一次履带材料。混装按完好履带的平均等级选音，不随剩水或瞬时功率跳档。
    function ignition(s) {
      let total = 0, count = 0;
      SA.V.each(s.v, (cell, r, c, layer) => {
        if (layer === 'body' && cell.id === 'track' && cell.hp > 0) { total += cell.mt; count++; }
      });
      const grade = Math.round(total / count);
      return grade <= 2 ? 'trial.track.low' : grade >= 5 ? 'trial.track.high' : 'trial.track.knock';
    }

    // 履带只跟实际地速走。松开按键仍能听见惯性滑行，反向经过零速时自然收住。
    // 没有存活底盘时 chassisId 也可能回落到 track，必须再核对底盘速度和断带状态。
    function tread(b, side, s, dt, entry = false) {
      const key = 'bt-trk-' + side, v = Math.abs(s?.vx || 0), piston = pistons?.[side];
      if (!s || s.dead || b.watching || b.done || s.chassisId !== 'track' || s.thrown || !s.speed) {
        if (piston) piston.warm = piston.burst = piston.vent = piston.stroke = st.dist[side] = 0;
        SA.Audio.stop(key);
        return;
      }
      const k = Math.min(1.2, v / s.speed), mine = side === 'p';
      const distance = Math.min(1, Math.abs(s.pivX - b.p.pivX) / 800);
      // 分镜镜头轮到哪辆车，就把传动声带到近景。正常交火仍按双方真实距离衰减。
      const near = entry ? 1.25 : mine ? 1 : 0.49 - 0.39 * distance;
      const clarity = entry ? 1 : 1 - 0.57 * distance;
      if (diesel) {
        const driving = s.spooling || (s.dir * s.vx > 0 && s.driveAvailableKw > 0);
        if (idle) {
          // 只在第一次发力或车停稳四秒后重新点火。滑行保持热车，点按、换向与暂停都不重启。
          const seconds = dt / pace;
          if (driving && !piston.warm) {
            piston.tone = ignition(s);
            piston.burst = 1.65;
          }
          if (!driving) piston.burst = 0;
          piston.warm = driving || (piston.warm && (v >= 4 || entry)) ? 4 : Math.max(0, piston.warm - seconds);
          if (piston.warm) {
            // 和冷启动交叠，松手后随实际速度收低。短停还有很轻的余震，最后一秒淡出。
            const roll = Math.min(1, v / 120);
            SA.Audio.loop('trial.track.idle', key, {
              vol: near * (0.22 + (driving ? 0.38 : 0) + 0.40 * roll) * Math.min(1, piston.warm),
              rate: 0.89 + 0.18 * roll, x: pan(s.pivX), lp: (445 + 380 * roll) * clarity,
            });
          } else SA.Audio.stop(key);
          piston.burst = Math.max(0, piston.burst - seconds);
        }
        // 两次点火间保留短暂的压缩行程。怠速循环接手后，不再逐拍重复点火。
        piston.stroke = Math.max(0, piston.stroke - dt);
        if (!piston.stroke && driving && (!idle || piston.burst || entry)) {
          const speedRatio = s.spooling ? 0 : Math.min(1, v / 120);
          // 冷启动时各拍略有迟早，提速后节奏趋稳。随机性仅作用于音效，双方各计各的行程。
          piston.stroke = (1 + (Math.random() - 0.5) * (0.3 - 0.22 * speedRatio)) / (3.65 + 3.5 * speedRatio);
          const fade = idle && !entry ? Math.min(1, piston.burst / 0.65) : 1;
          snd(idle ? piston.tone : 'trial.track.knock', s.pivX, near * fade * (0.99 - 0.22 * speedRatio), 0, 0.95 + 0.06 * speedRatio, 5450 * clarity);
        }
      } else if (piston) {
        // 蓄汽时车还没动，倒计时每次回升正是锅炉冒汽的一拍。松手、被拖动或反向制动都不算做功。
        const vent = s.spooling ? s.chuffT : 0;
        if (vent > piston.vent) snd('trial.track.chuff', s.pivX, near * 0.79, 0, 0.89, 4800 * clarity);
        piston.vent = vent;
        if (!s.spooling && s.dir * s.vx > 0 && s.driveAvailableKw > 0 && v > 4) {
          // 加速只拉近两次排气的间距，保留气缸的原音高。低速用力时每口更重。
          piston.stroke += dt * (1.25 + Math.min(120, v) / 30);
          if (piston.stroke >= 1) {
            piston.stroke %= 1;
            snd('trial.track.chuff', s.pivX, near * (0.86 - 0.24 * k), 0, 1, 4350 * clarity);
          }
        } else piston.stroke = 0.68;
      }
      if (v < 4) { if (!idle) SA.Audio.stop(key); return; }
      // 低速端渐入，抑制静止车身因短促后坐产生的零碎链节声。
      const level = near * Math.min(1, (v - 4) / 16);
      if (piston) {
        // 两边履带陆续咬合。每前进或倒退一段才压过下一块链板，滑行时节拍自然疏开。
        st.dist[side] += v * dt;
        if (st.dist[side] >= 15) {
          st.dist[side] %= 15;
          // 柴油机每拍已有金属回敲，只留链板压过轮子的闷响，不叠加持续的摩擦底声。
          if (diesel) {
            const gain = level * (entry ? (mine ? 0.65 : 0.5) : idle ? 0.14 : 0.36);
            if (entry || !effect('drive.track', s.pivX, gain, 0, 0.8, 1550 * clarity))
              snd('trial.track.link', s.pivX, gain, 0, 0.8, (entry ? 2450 : 1550) * clarity);
          } else snd('trial.track.link', s.pivX, level * (0.95 - 0.25 * k), 0, 1, 6100 * clarity);
        }
        if (!diesel) SA.Audio.loop('trial.track.roll', key, {
          vol: level * (0.33 + 0.58 * k), rate: 0.85 + 0.14 * k, x: pan(s.pivX), lp: (3500 + 1500 * k) * clarity,
        });
        return;
      }
      SA.Audio.loop('trial.yard.tread', key, {
        vol: level * Math.min(1, Math.sqrt(k)), rate: 0.52 + 0.57 * k, x: pan(s.pivX),
        lp: (1250 + 2450 * k) * (mine ? 1 : 1 - 0.57 * distance),
      });
    }

    // 电影分镜不推进物理时钟。只把画面报告的地速投给原有柴油机/履带音响，不能写回车辆和战斗输入。
    // 使用与战斗相同的循环键及活塞记忆，驶入、停稳和玩家接管间不会重新冷启动。
    function entryTick(dt, speeds) {
      if (!st.entry || st.disposed || !b?.opts?.openingDuel || !SA.Audio || muted()) return;
      if (st.paused) {
        st.paused = false; music?.resume();
        const time = b.intro?.t || 0;
        if (st.cinema === 'host') { cinema?.effects(0.045, 0.08); music?.setLevel?.(0.055, 0.08); }
        else {
          const fade = Math.max(0, Math.min(1, (time - 0.12) / 1.8));
          cinema?.effects(fade, 0); cinema?.effects(1, Math.max(0.01, 3.65 - time));
          if (st.cinema === 'queen') music?.setLevel?.(0.8, 0.08);
          else {
            music?.setLevel?.(fade * 0.72, 0);
            music?.setLevel?.(0.72, Math.max(0.01, 1.92 - time));
          }
        }
      }
      st.last = performance.now(); st.on = true;
      for (const side of ['p', 'e']) {
        const s = b[side], velocity = Math.max(0, Number(speeds?.[side]) || 0), direction = side === 'p' ? 1 : -1;
        // 关键录音未解码时不消耗冷启动行程。就绪后的下一帧按仍在行驶的车辆补起，不补过去的链节声。
        if (!SA.Audio.ready(ignition(s)) || !SA.Audio.ready('trial.track.idle') || !SA.Audio.ready('trial.track.link')) continue;
        tread(b, side, { ...s, vx: velocity * direction, dir: velocity ? direction : 0,
          spooling: false, driveAvailableKw: velocity ? 1 : 0 }, dt, true);
      }
      if (SA.Audio.ready('trial.stand.crowd')) SA.Audio.loop('trial.stand.crowd', 'bt-cinema-crowd', {
        vol: st.cinema === 'queen' ? 1.3 : 0.62, lp: st.cinema === 'queen' ? 4300 : 2800,
      });
      if (!st.dog) st.dog = setInterval(() => { if (performance.now() - st.last > 500) stop(); }, 250);
    }

    // 每帧：履带咔哒、腿的脚步按走过的距离触发；自己车的发动机两条循环按车速调音量和快慢
    function tick(dt) {
      const b = B();
      if (!b || !b.p || !SA.Audio) return;
      // 每 0.1 秒一束，容许一束落空。战斗中断时不补播收阀或热胀尾响。
      for (const [key, jet] of jets) {
        const interrupted = b.done || b.watching || b.ending || jet.car.dead || muted();
        if (!interrupted && b.t - jet.at < 0.22) continue;
        SA.Audio.stop(key, !interrupted);
        if (actions && !interrupted && jet.nozzle) snd('jet.close', jet.x);
        jets.delete(key);
      }
      // 只采样已经入场的实车。各自保留活塞行程、履带距离和设备上次状态，不给候场图纸发声。
      const cars = b.gauntlet ? b.allies.concat(b.enemies) : [b.p, b.e];
      if (actions) actions.tick(cars);
      if (!b.done && !b.watching) {
        if (war) focusLock();
        motion?.(b, cars);
        // 车轴成对碾过轨缝，间隔由车底枕木的移动速度换算。暂停、回放跳帧时只发当前这一拍。
        if (b.ter?.def?.train && !b.ending && !muted()) {
          const beat = Math.floor(b.t * 923 / 112);
          if (beat !== st.rail) {
            st.rail = beat;
            if (beat % 5 < 2) {
              const first = !(beat % 5);
              snd('trial.track.knock', null, first ? 0.56 : 0.37, 0, first ? 0.71 : 0.88, 3480);
              if (!first) snd('trial.track.link', null, 0.47, 0, 0.83);
            }
            if (beat % 7 === 0) SA.Audio.railDraft(b.ter.works.motion.beam != null);
          }
        }
        if (st.flames && !b.ending) for (const side of Object.keys(st.flames)) {
          const { car, at } = st.flames[side];
          if (b.t - at < 0.24) continue;
          delete st.flames[side];
          if (!car.dead) effect('signal.extinguish', car.pivX, car === b.p ? 1 : 0.55);
        }
        for (const s of cars) if (s && !s.dead) SA.V.each(s.v, cell => {
          if (!SA.V.alive(cell)) return;
          const q = cell.workPhase || 0;
          const active = cell.id === 'reverse_jet' ? q >= 0.35 && q <= 0.65
            : cell.id === 'smoke_stack' ? s.screen > 0 : cell.quench > 0;
          if (active && !equipment.get(cell)) snd('steam.hiss', s.pivX, cell.quench > 0 ? 0.38 : 0.48, 0.12, cell.quench > 0 ? 1.3 : 0.84, 4200);
          equipment.set(cell, active);
        });
        const mines = new Set(b.mines || []);
        for (const mine of mines) if (!lastMines.has(mine)) {
          const drop = local(war?.fire.mine_layer);
          snd(drop || 'mechanism.lock', mine.x, drop ? 1 : 0.48, 0.1, drop ? 1 : 0.8, 3800);
        }
        lastMines = mines;
      }
      if (st.paused) {
        st.paused = false; music?.resume();
        // 暂停只挪动音频时钟的起点。按各轨已经播过的秒数接回，允许炮尾与车毁重叠。
        if (st.queen) {
          const q = st.queen, now = SA.Audio.ctx().currentTime, gap = now - q.pausedAt;
          q.start += gap;
          if (q.hit != null) q.hit += gap;
          if (now - q.start < 8.9) {
            SA.Audio.play(q.blast, { priority: 3, vol: q.vol, offset: now - q.start });
            cinema?.ring(true, true);
          }
          if (q.hit != null && now - q.hit < 4.99) SA.Audio.play('trial.queen.wreck', { priority: 3, offset: now - q.hit });
        }
        if (b.opening?.fired && !b.opening.impact) {
          cinema?.effects(muffled, 0.03); music?.setLevel?.(0.012, 0.03);
          if (!st.queen) cinema?.ring(true);
        } else if (b.opening?.pinned && !b.opening.fired) {
          cinema?.effects(0.52, 0.08); music?.setLevel?.(0.035, 0.08); cinema?.load(Math.max(0, b.t - b.opening.pinned));
        }
      }
      st.last = performance.now();
      for (const s of cars) {
        const key = s === b.p ? 'p' : b.gauntlet ? s.unitId : 'e';
        st.dist[key] ??= 0;
        // 七轨的四足触地在上方逐脚观察，不进入会清零里程的履带分支，也不重复旧里程节拍。
        if (actions && s?.chassisId === 'quad') continue;
        if (yard) {
          if (pistons) pistons[key] ??= pistonState();
          tread(b, key, s, dt);
          // 场地版的履带已单独处理，不再叠通用底盘的零散敲击。
          if (s?.chassisId === 'track') continue;
        }
        if (!s || s.dead) continue;
        const v = Math.abs(s.vx || 0), mine = key === 'p', x = s.pivX;
        st.dist[key] += v * dt;
        // 敌车的履带 / 脚步只在离你近时响
        const far = !mine && b.p && Math.abs((s.pivX || 0) - (b.p.pivX || 0)) > 650;
        if (s.chassisId === 'track') {
          // 履带：每节履带板一下低沉的「咚」（身子）+ 很轻的金属边，间隔放稀并随机漏掉三成，听着不机械；车越快越轻地融进去（音量封顶）。
          // 底下还垫着一条低频滚动循环（见下面自己车的发动机那段）——只有金属咔哒过低通时只剩沙沙声，像风
          if (st.dist[key] >= TRACK_STEP) {
            st.dist[key] %= TRACK_STEP;
            if (!far && effect('drive.track', x, mine ? 0.65 : 0.33, 0.065)) continue;
            if (!far && Math.random() > 0.3) { const k = (mine ? 1 : 0.5) * Math.min(1, 0.35 + v / 160); snd('track.thunk', x, 0.4 * k, 0, 0.78 + Math.random() * 0.12, 900); snd('track.clank', x, 0.12 * k, 0, 0.7 + Math.random() * 0.1, 1100); }
          }
        } else if (s.chassisId === 'quad') {
          if (st.dist[key] >= LEG_STEP) {
            st.dist[key] %= LEG_STEP;
            const k = mine ? 1 : 0.5;
            if (far || effect('drive.quad', x, k, 0.07)) continue;
            snd('track.thunk', x, 0.5 * k, 0, 0.68, 700);
            snd('track.clank', x, 0.1 * k, 0, 0.55, 900);
          }
        }
      }
      // 致命伤先于判胜帧到达。保留这一拍的实扣到下一次留场更新，双方获胜都使用同一次终结力度。
      const ending = b.watching || ((campaign || cues || music) && b.ending > 0);
      if (st.musicAt && (ending || audioTime() >= st.musicAt)) {
        st.musicAt = 0;
        if (!ending) startMusic();
      }
      // 跟计时鼓共用截止时间，双方失能的短倒计时也适用。暂停不补敲，裁决有独立重音。
      if (war && cues && o.clockRemaining && !ending && !b.done && !b.intro && !b.p.dead && !b.e.dead) {
        const left = Math.ceil(o.clockRemaining());
        if (left > 0 && left <= 5 && left !== st.bell) effect('signal.bell', null, 0.37 + (5 - left) * 0.08, 0, 1.12);
        st.bell = left;
      }
      if (ending && !st.ending) {
        st.ending = true;
        // 留出最后一炮。只有玩家胜利的长留场播放凯旋，接受投降和判分取胜也走同一处。
        st.won = cues && !b.draw && b.e.dead && !b.p.dead && b.ending >= 5 && SA.Audio.ready(cues.win);
        music?.finish(st.won || st.defeat ? 1.1 : b.ending);
        if (st.won) {
          SA.Audio.victoryMix(true);
          st.winAfter = 0.56;
        }
      }
      // 使用留场的实时时钟，暂停不会推进，提前进战报也不会留下延时回调。
      if (st.winAfter > 0 && (st.winAfter -= dt / pace) <= 0) SA.Audio.play(cues.win);
      if (crowd && !ending && (b.p.dead || !b.gauntlet && b.e.dead)) return;
      // 留场保留存活车辆的怠速、观众和已有余音。胜负已定，不再触发新一轮供弹或过热提示。
      const p = ending && b.p.dead ? b.e : b.p;
      if (p.dead || b.done || muted()) { stop(); return; }
      // 看台是一整片远景，不跟车移动。大声响只让它短暂变暗，随后从同一段人群声中逐渐浮起。
      if (show) crowdStep(dt / pace);
      const buzz = crowd ? crowd.step(b, dt / pace, ending) : 0;
      const fieldAir = terrainAir && local(terrainAir);
      if (fieldAir) {
        // 地图专用底声接管通用看台循环，避免深井、水下和冰河同时响露天人群。
        if (st.bed) { SA.Audio.stop('bt-crowd'); st.bed = null; }
        SA.Audio.loop(fieldAir, 'bt-terrain-air', { vol: terrainProfile[1] * (ending ? 0.65 : b.gauntlet?.quiet ? 1.18 : 1),
          lp: terrainProfile[2], rate: terrainProfile[3] });
      }
      const backdrop = !fieldAir && (local(environment) || (stand && local(bed)));
      if (backdrop) {
        // 本机录音晚于原声就绪时，只换一次底声；同一场景始终只留一个循环。
        if (st.bed && st.bed !== backdrop) SA.Audio.stop('bt-crowd');
        st.bed = backdrop;
        crowdDip *= Math.exp(-dt / 0.32);
        const cutoff = scene === 'alley' ? 5500 : 4350;
        const fade = crowd && ending ? Math.min(1, b.ending / 0.74) : 1;
        SA.Audio.loop(backdrop, 'bt-crowd', { vol: crowdVolume * (1 - crowdDip) * (1 + buzz * 0.34) * fade, lp: cutoff + 980 * buzz - 4900 * crowdDip });
      }
      if (!ending) mechanism(p, dt);
      else if (heavyAudio) { SA.Audio.stop('bt-slew'); SA.Audio.stop('bt-haul'); SA.Audio.stop('bt-press'); }
      const hot = p.heat / p.heatMax;
      if (!ending && hot > 0.82 && !st.hot) {
        st.hot = true;
        if (!effect('power.hot', p.pivX, 1, 1.6)) snd('steam.hiss', p.pivX, 0.46, 1.6, 1.22, 4200);
      }
      if (hot < 0.7) st.hot = false;
      const v = Math.abs(p.vx || 0), k = Math.min(1.4, v / Math.max(40, p.speed || 90)), x = pan(p.pivX), gas = p.dir ? 1 : 0.5;
      // 怠速是背景里低低的一层（过 600 Hz 低通，车快了稍微亮一点）；行驶的蒸汽喷吐从停车时的 0 渐起，播放速度（= 喷吐节奏）跟车速，
      // 音量随车速的平方上去、封顶 0.8，松油门减半——听得见车在使劲，但不盖过枪炮
      if (diesel && p.chassisId === 'track') SA.Audio.stop('bt-eng-idle');
      else SA.Audio.loop('engine.idle', 'bt-eng-idle', { vol: 0.65 + 0.2 * k, rate: 0.85 + 0.2 * k, x, lp: 420 + 280 * k });
      // 逐拍发声的履带不再垫一层随转速升调的连续气声。
      if (pistons && p.chassisId === 'track') SA.Audio.stop('bt-eng-run');
      else SA.Audio.loop('engine.run', 'bt-eng-run', { vol: Math.min(0.75, 0.9 * k * k) * gas, rate: 0.6 + 0.65 * k, x, lp: 500 + 500 * k });
      // 履带滚动：低频的哗啦隆隆声垫在底下，停车时没有，车越快越响、越密（过 300～550 Hz 低通，只留厚的部分）
      if (!yard && p.chassisId === 'track' && !p.thrown) SA.Audio.loop('track.roll', 'bt-trk-roll', { vol: Math.min(0.8, 1.1 * k), rate: 0.75 + 0.35 * k, x, lp: 300 + 250 * k });
      else SA.Audio.stop('bt-trk-roll');
      st.on = true;
      // 看门狗：战斗画面突然不跑了（切走页面、跳出战斗），半秒内把发动机声收掉
      if (!st.dog) st.dog = setInterval(() => { if (performance.now() - st.last > 500) stop(); }, 250);
    }
    function stop() {
      // 即使在首帧起音后立即退出，也必须回收唯一的地形循环。
      SA.Audio?.stop('bt-terrain-air');
      if (st.dog) { clearInterval(st.dog); st.dog = 0; }
      for (const key of jets.keys()) SA.Audio?.stop(key);
      jets.clear();
      st.flames = null;
      if (!st.on || !SA.Audio) return;
      st.on = false;
      SA.Audio.stop('bt-slew'); SA.Audio.stop('bt-haul'); SA.Audio.stop('bt-press');
      SA.Audio.stop('bt-eng-idle'); SA.Audio.stop('bt-eng-run'); SA.Audio.stop('bt-trk-roll');
      if (yard) for (const key of Object.keys(st.dist)) SA.Audio.stop('bt-trk-' + key);
      if (stand || st.bed) { SA.Audio.stop('bt-crowd'); st.bed = null; crowdDip = 0; reports.clear(); }
    }
    // 泄压按钮：一大股蒸汽
    const vent = () => {
      const x = B()?.p?.pivX;
      if (!effect('power.vent', x)) snd('steam.hiss', x, 1, 0, 0.85);
    };

    // 鱼叉（js/battle-view.js 的铁链动画调用）：咬上 = 铁链哗啦 + 金属一撞；绷断 = 低沉的链子声 + 短促的「嘣」；收链 = 轻一点的链子声
    function harpoon(kind, x) {
      if (kind === 'attach') { snd('chain', x, 0.9, 0, 0.8); snd('hit.plate', x, 0.45, 0, 1.15); }
      else if (kind === 'snap') { snd('chain', x, 0.85, 0, 0.6); snd('hit.ping', x, 0.6, 0, 0.75); }
      else snd('chain', x, 0.5, 0.15, 1.15);
    }

    // 正常击毁时只收发动机，最后一击仍有收尾时间。真正暂停或离场才淡出其余战场声音。
    function silence() {
      if (!st.paused && st.queen) st.queen.pausedAt = SA.Audio.ctx().currentTime;
      st.paused = true;
      st.musicAt = 0;
      if (!st.disposed) music?.pause();
      cinema?.stop();
      SA.Audio?.stop('bt-cinema-crowd');
      st.reaction = null;
      crowd?.clear();
      stop();
      SA.Audio?.stopEffects();
    }
    // 离场与暂时打开对话框分开处理，重试时不会再收到上一场配乐的异步回调。
    function dispose() {
      st.disposed = true; silence(); cinema?.dispose();
      if (actions) actions.dispose();
      if (music?.fadeOut) music.fadeOut(1.0);
      else music?.dispose();
      if (st.won) SA.Audio.victoryMix(false);
    }
    return { actions, event, observe: crowd?.observe, tick, entryTick, stop: silence, dispose, cue, vent, harpoon };
  }

  return { make, deploy, prepare, prepareCampaign, prepareWar, report, jets: JET };
})();
