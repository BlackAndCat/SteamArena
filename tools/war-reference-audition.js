/* 只加载列出的短 PCM；试听不写游戏存档或音量设置。 */
'use strict';
(() => {
  const $ = selector => document.querySelector(selector);
  const { bank, fire, hit, broken, ram } = SA.WarAudio;
  const cues = [
    ['call', '开战号令', '重写 · 军鼓与小号'], ['muster', '低弦备战', '重写 · 首领登场'],
    ['victory', '齐奏报捷', '保留原曲 · 普通胜利'], ['crown', '双句凯旋', '重写 · 首领胜利'],
    ['ledger', '结算落款', '重写 · 拨弦与落印'],
    ['defeat', '败下阵来', '战败 · 低铜管'], ['draw', '不分高下', '平局 · 木管问答'],
    ['built', '第一辆车', '组装完成 · 拨弦与木管'], ['league', '赛程揭幕', '首次参赛 · 圆号'],
    ['qualified', '冲出海选', '出线 · 小号应答'], ['rank', '授勋', '晋级 · 铜管与钟琴'],
    ['champion', '捧杯时刻', '夺冠 · 全乐队'],
  ];
  const originals = cues.slice(0, 5).filter(([id]) => id !== 'victory')
    .map(([id, title]) => [id, title, '旧版 · 仅对照']);
  const sources = {
    ...bank,
    ...Object.fromEntries(cues.map(([id]) => ['cue.' + id, { music: `music/cue-${id}.wav`, n: 1 }])),
    ...Object.fromEntries(originals.map(([id]) => ['old.' + id, { archive: `cues-b2cee9f/cue-${id}.wav`, n: 1 }])),
    'queen.beta5': { archive: 'steam-cannon-beta5/mix-01.wav', n: 1 },
    'queen.beta6': { archive: 'steam-cannon-beta6/mix-b.wav', n: 1 },
    'queen.wreck': { path: 'trial-queen-wreck', n: 1 },
  };
  const status = $('#status');
  const samples = [], clips = new Map(), cards = new Map();
  const decoder = new OfflineAudioContext(2, 1, 48000);
  let context, master, active, timer, generation = 0, voices = [];

  // 连射用同一组单发变体按模块的基础装填间隔排入音频时钟。游戏只随实际发射触发。
  const additional = SA.WarAudio.sections.map(([id, title, entries]) => [id, title, entries.map(entry => entry.slice(0, 3))]);
  const sections = [
    ['queen', '女王巨炮 · 开火至耳鸣', [
      ['giant', 'A · 近场爆压', '脆爆 · 短反射'],
      ['roll', 'B · 重低轰鸣', '已选 · 实战默认'],
      ['beta5', '第五版 01', '历史试听成片'],
      ['beta6', '第六版 B', '历史试听成片'],
      ['wreck', '独立击毁', '只含车毁'],
    ]],
    ['cue', '短旋律 · 竞技场乐队', cues],
    ['old', '旧版短旋律 · 对照', originals],
    ...additional.filter(([id]) => ['ui', 'voice', 'amb'].includes(id)),
    ['weapons', '火炮与机枪', [
      ['mortar', '臼炮', '高抛 · 炮体与机簧'],
      ['heavy', '重炮', '88 mm'],
      ['medium', '中型火炮', '57 mm'],
      ['small', '小型火炮', '40 mm 博福斯'],
      ['autocannon', '机炮', '20 mm · 单发'],
      ['autocannon', '机炮连射', '三发', 'mg', 3],
      ['machine-gun', '机枪', '维克斯 · 单发'],
      ['machine-gun', '机枪连射', '四发', 'mg2', 4],
    ]],
    ['special', '特殊武器', [
      ['rack', '抛射架', '弹簧与抛射筒'], ['harpoon', '鱼叉', '发射与放链'],
      ['mine', '机械布雷器', '开锁落雷'], ['flame', '喷火器', '短喷'],
      ['steam', '蒸汽喷射器', '泄压'], ['water', '高压水炮', '水束'],
    ]],
    ['hits', '模块受击', [
      ['plate-small', '甲片与附件', '薄片'], ['plate-large', '框架与撞甲', '大块钢板'],
      ['armor-light', '铁装甲', '轻甲与斜甲'], ['armor-heavy', '重装甲', '厚钢与盾臂'],
      ['chassis', '底盘', '悬挂与轮组'], ['pressure', '锅炉与压力罐', '厚壁与泄压'],
      ['water', '水箱与水罐', '铜壁 · 玻璃 · 水击'], ['cockpit', '驾驶舱', '舱体空腔'],
      ['radiator', '散热片', '鳍片与冷凝器'], ['weapon', '武器外壳', '炮架与机构'],
      ['glass', '小水罐', '玻璃壁 · 铜箍'],
    ]],
    ...additional.filter(([id]) => !['ui', 'voice', 'amb'].includes(id)),
  ];

  // 历史试听文件已经混过。新炮口离线经过序战默认增益和压缩，避免单放素材时丢掉耳压。
  async function cinema(buffer) {
    const ctx = new OfflineAudioContext(2, buffer.length, 48000);
    const source = ctx.createBufferSource(), gain = ctx.createGain(), comp = ctx.createDynamicsCompressor();
    source.buffer = buffer;
    gain.gain.value = 10 * 0.7 * 1.3;
    comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 8;
    comp.attack.value = 0.003; comp.release.value = 0.2;
    source.connect(gain).connect(comp).connect(ctx.destination);
    source.start();
    const clip = await ctx.startRendering();
    const channels = [clip.getChannelData(0), clip.getChannelData(1)];
    let peak = 1;
    for (const data of channels) for (const v of data) peak = Math.max(peak, Math.abs(v));
    for (const data of channels) for (let i = 0; i < data.length; i++) data[i] *= 0.9 / peak;
    return clip;
  }

  async function loadClip(name, i) {
    const { path, archive, music } = sources[name];
    const response = await fetch(archive ? `out/${archive}` : '../audio/' + (music || `${path}-${i}.wav`));
    const shot = name === 'war.weapon.giant' || name === 'war.weapon.roll';
    const score = music || name.startsWith('old.');
    const bits = score ? 24 : 16, frameBytes = 2 * bits / 8;
    const seconds = score ? 5 : shot || /^(queen\.|war\.(voice|amb)\.)/.test(name) ? 9 : 3;
    const limit = 44 + 48000 * frameBytes * seconds;
    if (!response.ok || Number(response.headers.get('content-length')) > limit) throw Error(name);
    const bytes = await response.arrayBuffer(), h = new DataView(bytes);
    // 新旧短曲为 24 位，其他分轨为 16 位；先按格式和文件长度校验时长再解码。
    if (bytes.byteLength < 44 + frameBytes || bytes.byteLength > limit || h.getUint32(0) !== 0x52494646 ||
        h.getUint32(8) !== 0x57415645 || h.getUint32(36) !== 0x64617461 || h.getUint16(20, true) !== 1 ||
        h.getUint16(22, true) !== 2 || h.getUint32(24, true) !== 48000 || h.getUint16(34, true) !== bits ||
        h.getUint16(32, true) !== frameBytes || (bytes.byteLength - 44) % frameBytes ||
        h.getUint32(40, true) !== bytes.byteLength - 44) throw Error(name);
    const clip = await decoder.decodeAudioData(bytes);
    return shot ? cinema(clip) : clip;
  }

  function stop(message = '已停止') {
    generation++;
    clearTimeout(timer);
    for (const voice of voices) { voice.onended = null; voice.stop(); }
    voices = [];
    document.querySelectorAll('.active').forEach(el => el.classList.remove('active'));
    active = null;
    status.textContent = message;
  }

  async function play(list) {
    stop('准备播放…');
    const token = generation;
    context ||= new AudioContext();
    if (!master) {
      master = context.createGain();
      master.connect(context.destination);
    }
    master.gain.value = Number($('#volume').value) / 100;
    try { await context.resume(); } catch { if (token === generation) stop('请允许浏览器播放声音'); return; }
    let pos = 0;
    function next() {
      if (token !== generation) return;
      if (pos >= list.length) return stop(list.length > 1 ? '连放结束' : '播放结束');
      const sample = list[pos], buffers = clips.get(sample.name);
      if (!buffers) return stop('本机还没有这组短音效，请运行 python tools/build-war-reference-audio.py');
      active = sample;
      sample.controls.forEach(el => el.classList.add('active'));
      status.textContent = `正在播放 · ${sample.title}　${sample.note}`;
      const start = context.currentTime;
      const seamless = sample.section === 'amb' && list.length === 1 && $('#loop').checked;
      for (let i = 0; i < sample.count; i++) {
        const voice = context.createBufferSource();
        voice.buffer = buffers[sample.variant++ % buffers.length];
        voice.loop = seamless;
        voice.connect(master);
        voices.push(voice);
        if (i === sample.count - 1) voice.onended = () => {
          if (token !== generation) return;
          voices = [];
          sample.controls.forEach(el => el.classList.remove('active'));
          if (list.length > 1 || !$('#loop').checked) pos++;
          timer = setTimeout(next, pos === list.length ? 0 : Number($('#gap').value));
        };
        voice.start(start + i * sample.interval);
      }
    }
    next();
  }

  function waveform(sample) {
    const buffers = clips.get(sample.name);
    const canvas = sample.button.querySelector('canvas'), ctx = canvas.getContext('2d');
    const duration = (sample.count - 1) * sample.interval + buffers[0].duration;
    sample.button.querySelector('small span').textContent = `${duration.toFixed(2)}s`;
    ctx.fillStyle = getComputedStyle(canvas).color;
    const peaks = new Float32Array(100);
    for (let i = 0; i < sample.count; i++) {
      const buf = buffers[i % buffers.length], data = buf.getChannelData(0);
      for (let j = 0; j < data.length; j++) {
        const x = Math.floor((i * sample.interval + j / buf.sampleRate) * peaks.length / duration);
        peaks[x] = Math.max(peaks[x], Math.abs(data[j]));
      }
    }
    peaks.forEach((p, x) => {
      const height = 1 + 26 * Math.sqrt(p);
      ctx.fillRect(4*x, 28-height, 3, 2*height);
    });
  }

  const keys = '1234567890qwertasdfghjklz';
  function deck(modules) {
    for (const [id, title, entries] of sections) {
      const section = document.createElement('section');
      $('#filter').add(new Option(title, id));
      section.id = id;
      section.innerHTML = `<div class="sectionHead"><h2>${title}</h2><button>连放本组</button></div><div class="grid"></div>`;
      $('#deck').append(section);
      const group = [];
      for (const [key, label, note, burst, count = 1] of entries) {
        const kind = { hits: 'hit', weapons: 'weapon', special: 'weapon' }[id] || id;
        const name = sources[`${id}.${key}`] ? `${id}.${key}` : `war.${id === 'queen' ? 'weapon' : kind}.${key}`;
        const button = document.createElement('button');
        button.className = 'card';
        button.innerHTML = `<b>${label}<kbd></kbd></b>
          <canvas width="400" height="56" aria-hidden="true"></canvas><small>${note}<span></span></small>`;
        const sample = { name, section: id, title: label, note, button, controls: [button],
          count, interval: burst ? modules[burst].reload : 0, variant: 0 };
        if (!burst) cards.set(name, sample);
        group.push(sample);
        samples.push(sample);
        button.onclick = () => play([sample]);
        section.querySelector('.grid').append(button);
      }
      section.querySelector('button').onclick = () => play(group.filter(s => !s.button.disabled));
    }
  }

  function link(sample, label = sample.title) {
    const button = document.createElement('button');
    button.textContent = label;
    button.title = sample.name;
    button.onclick = () => play([sample]);
    sample.controls.push(button);
    return button;
  }

  // 口述叫法只供检索。正式名称从当前 MODULES 取，ID 才是装车、存档和声音分派依据。
  const aliases = {
    mortar: '臼炮、旧炮、抛射火炮', mortar_s: '小型臼炮、小抛射炮', cannon_giant: '巨型臼炮、巨型旧炮、女王巨炮、攻城臼炮',
    cannon: '平射炮', cannon_m: '中炮、中型普通火炮', cannon_s: '小炮', cannon_heavy: '重型火炮',
    mg: '自动炮、连射机炮', mg_s: '小机枪', mg2: '双机枪', mg_heavy: '重型机枪',
    armor: '轻装甲、轻甲、大甲片', armor_heavy: '重甲', plate: '小甲片', slope_armor: '斜甲',
    boiler: '锅炉', boiler_s: '小锅炉', pressure_tank: '压力罐', tank_s: '小水箱', tank_tall: '水缸、竖式水罐',
    water: '储水箱', water_l: '大水罐', helmet: '单人驾驶舱', mech_helm: '骑士头盔',
    mine_layer: '布雷器', rocket_rack: '火箭架', radiator: '散热器', water_cannon: '水炮',
  };
  function lookup({ MODULES, MODULE_ORDER }) {
    const rows = MODULE_ORDER.filter(id => !SA.WarAudio.excluded.has(id)).map(id => {
      const row = document.createElement('tr');
      const mod = MODULES[id];
      row.insertCell().textContent = mod.name;
      const code = document.createElement('code');
      code.textContent = id;
      row.insertCell().append(code);
      row.insertCell().textContent = aliases[id] || '—';
      const sounds = [fire[id] || ram[id], hit[id], broken[id]];
      for (const name of sounds) {
        const td = row.insertCell(), sample = cards.get(name);
        if (!sample) { td.textContent = name ? '待核对' : '—'; continue; }
        td.append(link(sample));
      }
      $('tbody').append(row);
      return { row, text: [row.textContent, ...sounds].join(' ').toLowerCase() };
    });
    $('#query').oninput = () => {
      const term = $('#query').value.trim().toLowerCase();
      for (const { row, text } of rows) row.hidden = !text.includes(term);
      $('#count').textContent = `显示 ${rows.filter(r => !r.row.hidden).length} / ${rows.length} 件模块 · ${Object.keys(fire).length} 件火力模块`;
    };
    $('#query').oninput();
  }

  async function init() {
    const config = await (await fetch('../config/modules.json', { cache: 'no-store' })).json();
    deck(config.MODULES);
    lookup(config);
    const selected = () => samples.filter(s => !s.button.disabled && (!$('#filter').value || s.section === $('#filter').value));
    function shortcuts() {
      selected().forEach(({ button }, i) => {
        const key = button.querySelector('kbd');
        key.hidden = !keys[i];
        key.textContent = keys[i]?.toUpperCase() || '';
      });
    }
    function category(id) {
      $('#filter').value = id;
      for (const section of $('#deck').children) section.hidden = !!id && section.id !== id;
      for (const b of document.querySelectorAll('#compare button')) b.setAttribute('aria-pressed', b.dataset.id === id);
      shortcuts();
    }
    $('#filter').onchange = () => {
      category($('#filter').value);
      history.replaceState(null, '', '#' + ($('#filter').value || 'sounds'));
      stop(`已选择 ${selected().length} 项 · 连放仅播放当前类别`);
    };
    for (const [id, label] of [['', '全部'], ['queen', '女王巨炮'], ['cue', '短旋律'], ['old', '旧版短曲'], ['signal', '战斗动作'], ['ui', '界面操作'], ['voice', '观众人声'], ['amb', '环境循环']]) {
      const button = document.createElement('button');
      button.textContent = label;
      button.dataset.id = id;
      button.onclick = () => {
        $('#filter').value = id;
        $('#filter').onchange();
      };
      $('#compare').append(button);
    }
    $('#all').onclick = () => play(selected());
    $('#shuffle').onclick = () => {
      const list = selected();
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      play(list);
    };
    $('#volume').oninput = e => {
      $('#vol').value = `${e.target.value}%`;
      if (master) master.gain.value = Number(e.target.value) / 100;
    };
    $('#gap').oninput = e => { $('#delay').value = `${(e.target.value / 1000).toFixed(2)} 秒`; };
    $('#stop').onclick = () => stop();
    $('#loop').onchange = () => {
      if (!$('#loop').checked) for (const voice of voices) voice.loop = false;
    };
    window.addEventListener('pagehide', () => stop());
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') return stop();
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing || e.target === $('#query')) return;
      const sample = selected()[keys.indexOf(e.key.toLowerCase())];
      if (sample) play([sample]);
    });
    for (const tab of ['sounds', 'names']) $('#' + tab).onclick = () => {
      $('#deck').hidden = tab !== 'sounds';
      $('#lookup').hidden = tab !== 'names';
      $('#filter').hidden = tab === 'names';
      $('#compare').hidden = tab === 'names';
      $('#sounds').setAttribute('aria-pressed', tab === 'sounds');
      $('#names').setAttribute('aria-pressed', tab === 'names');
      history.replaceState(null, '', '#' + (tab === 'names' ? tab : $('#filter').value || tab));
    };
    category(sections.find(([id]) => location.hash === '#' + id)?.[0] || '');
    if (location.hash === '#names') $('#names').click();
    await Promise.all(Object.entries(sources).map(async ([name, { archive, n }]) => {
      try {
        clips.set(name, await Promise.all(Array.from({ length: n }, (_, i) => loadClip(name, i))));
      } catch (error) {
        // 参考库限本地使用；缺少这些录音时，仓库内的短曲仍可独立试听。
        for (const sample of samples.filter(s => s.name === name)) {
          for (const control of sample.controls) control.disabled = true;
          sample.button.querySelector('small').textContent = archive ? '缺少历史成片' : '素材未就绪';
          sample.button.querySelector('kbd').hidden = true;
        }
        return;
      }
      for (const sample of samples) if (sample.name === name) waveform(sample);
    }));
    shortcuts();
    if (!active) status.textContent = `${samples.filter(s => !s.button.disabled).length} 项试听 · ${[...clips.values()].flat().length} 条短音频已就绪 · 按卡片右上角的键可直接播放`;
  }
  init().catch(error => {
    status.textContent = '本机素材加载不完整。请在项目根目录运行 python tools/build-war-reference-audio.py 后刷新。';
    console.error(error);
  });
})();
