/* 开发试听页独立使用 Web Audio。只读短样与本机音源，不启动游戏，也不写入存档或混音设置。 */
'use strict';
(() => {
  const $ = s => document.querySelector(s);
  const names = {
    cannon: ['开炮', '短管脆响', '厚膛回震', '退壳回弹'],
    fire: ['喷口', '翻卷大火', '高压喷灯', '稠油涌流'],
    'fire-hit': ['车体', '火星爆裂', '油泡沸溅', '甲片热胀'],
    steam: ['喷口', '急开泄压', '粗管湿汽', '汽笛滑啸'],
    'steam-hit': ['车体', '铺面湿嘶', '钢壳共振', '冷凝水滴'],
    music: ['配乐', '机械圆舞曲', '铜管进行曲', '工厂低弦与管道'],
  };
  // 已选版本与游戏共用同一份原始录音。原声按钮仍保留改动前的对照。
  const installed = {
    'cannon-c': 'cannon-eject-0', 'fire-c': 'jet-fire-0', 'fire-hit-c': 'jet-fire-hit-0',
    'steam-c': 'jet-steam-0', 'steam-hit-b': 'jet-steam-hit-0', 'music-a': 'music/mechanical-waltz',
  };
  const decoder = new OfflineAudioContext(2, 1, 48000);
  const selected = new Map();
  const effects = { slider: $('#effects'), voices: [] }, score = { slider: $('#score'), voices: [] };
  let context;

  // 这两批素材均为标准 44 字节头的立体声 PCM。解码前核对格式、数据长度和时长上限。
  async function wav(url) {
    const response = await fetch(url);
    if (!response.ok) throw Error(url);
    const bytes = await response.arrayBuffer(), h = new DataView(bytes);
    const rate = h.getUint32(24, true), size = h.getUint32(40, true);
    if (h.getUint32(0) !== 0x52494646 || h.getUint32(8) !== 0x57415645 || h.getUint32(36) !== 0x64617461 ||
        h.getUint16(20, true) !== 1 || h.getUint16(22, true) !== 2 || h.getUint16(34, true) !== 16 ||
        h.getUint16(32, true) !== 4 || ![32000, 48000].includes(rate) || size !== bytes.byteLength - 44 ||
        !size || size % 4 || size >= 30 * rate * 4) throw Error(url);
    return decoder.decodeAudioData(bytes);
  }

  // 用原版音源重现两秒近场喷射。固定一组音高偏移，复听时撞击节奏和尾音保持一致。
  // 两种喷流原本都按目标材质选音，这里共用轻装甲。发射每 0.2 秒，接触每 0.1 秒并遵守并发上限。
  async function original(key) {
    const { bank, fire, hit } = SA.WarAudio;
    const impact = key.endsWith('-hit'), cannon = key === 'cannon';
    const group = bank[impact ? hit.armor : fire[{ cannon: 'cannon_s', fire: 'flamer', steam: 'steamjet' }[key]]];
    const source = await wav('../audio/' + group.path + '-0.wav');
    const length = cannon ? source.duration / 1.04 : impact ? 2.92 : key === 'fire' ? 2.64 : 2.2;
    const mix = new OfflineAudioContext(2, Math.ceil(length * 48000), 48000);
    function add(buffer, start, rate, level) {
      const voice = mix.createBufferSource(), gain = mix.createGain();
      voice.buffer = buffer;
      voice.playbackRate.value = rate;
      gain.gain.value = level;
      voice.connect(gain).connect(mix.destination);
      voice.start(start);
    }
    const ends = [];
    for (let i = 0; i < (cannon ? 1 : impact ? 20 : 10); i++) {
      const t = i / (impact ? 10 : 5);
      if (ends.filter(end => end > t).length >= group.limit) continue;
      const rate = cannon ? 1.04 : (impact ? 1.11 : 1) * (1 + 0.09 * Math.sin(i * 4.17));
      add(source, t, rate, group.vol * (impact ? 0.82 : 1));
      ends.push(t + source.duration / rate);
    }
    if (key === 'fire') {
      const tail = bank['war.signal.extinguish'];
      add(await wav('../audio/' + tail.path + '-0.wav'), 1.9 + 0.24, 1, tail.vol);
    }
    const result = await mix.startRendering();
    // 录音候选已按同样的窗口配平。原声只调整体增益，保留点火、振铃和收阀的相对强弱。
    const frames = (cannon ? 0.4 : 2) * result.sampleRate;
    let energy = 0, peak = 0;
    for (let c = 0; c < 2; c++) {
      const data = result.getChannelData(c);
      for (let i = 0; i < data.length; i++) {
        if (i < frames) energy += data[i] * data[i];
        peak = Math.max(peak, Math.abs(data[i]));
      }
    }
    const target = 10 ** ((cannon ? -17.3 : impact ? -21 : -20.3) / 20);
    const gain = Math.min(0.8 / peak, target / Math.sqrt(energy / (frames * 2)));
    for (let c = 0; c < 2; c++) {
      const data = result.getChannelData(c);
      for (let i = 0; i < data.length; i++) data[i] *= gain;
    }
    return result;
  }

  // 逐列画实际波形的峰值，横轴为整段时长，便于对比起音和余响。
  function draw(canvas, buffer) {
    const ctx = canvas.getContext('2d'), data = buffer.getChannelData(0);
    ctx.fillStyle = getComputedStyle(canvas).getPropertyValue('--accent');
    for (let x = 0; x < canvas.width; x += 4) {
      let peak = 0;
      for (let i = Math.floor(x * data.length / canvas.width); i < (x + 4) * data.length / canvas.width; i++)
        peak = Math.max(peak, Math.abs(data[i]));
      const h = Math.max(1, Math.round(Math.sqrt(peak) * canvas.height));
      ctx.fillRect(x, (canvas.height - h) / 2, 2.5, h);
    }
  }

  // 两条独立播放通道。切换武器、停止连放均不会打断正在试听的配乐。
  function status() {
    $('#status').textContent = [effects.title, score.title].filter(Boolean).join('　+　') || '就绪';
  }
  function stop(bus) {
    clearTimeout(bus.timer);
    for (const voice of bus.voices) {
      voice.onended = null;
      voice.stop();
    }
    bus.voices = [];
    bus.buttons?.forEach(button => button.classList.remove('active'));
    bus.title = '';
    status();
  }
  function stopAll() { stop(effects); stop(score); }
  function volume(bus) {
    bus.slider.nextElementSibling.value = bus.slider.value + '%';
    if (bus.gain) bus.gain.gain.value = Number(bus.slider.value) / 100;
  }
  for (const bus of [effects, score]) bus.slider.oninput = () => volume(bus);

  // 每步可为一个独奏或一对喷口和车体。合听按同一音频时钟排入，接触声落后喷口 150 毫秒。
  function play(bus, steps, control) {
    const toggle = control?.classList.contains('active');
    stop(bus);
    if (toggle) return;
    if (!context) {
      context = new AudioContext();
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 0;
      limiter.ratio.value = 16;
      limiter.connect(context.destination);
      for (const channel of [effects, score]) {
        channel.gain = context.createGain();
        channel.gain.connect(limiter);
        volume(channel);
      }
    }
    context.resume().catch(() => { stopAll(); $('#status').textContent = '请允许浏览器播放声音'; });
    function next() {
      const step = steps.shift();
      bus.title = step.length === 1 ? step[0].label : step[0].weapon + ' · 合听';
      bus.buttons = [...step.map(item => item.button), control].filter(Boolean);
      const now = context.currentTime + 0.015;
      for (const [index, item] of step.entries()) {
        const delay = index * 0.15, voice = context.createBufferSource();
        voice.buffer = item.buffer;
        voice.connect(bus.gain);
        item.button.style.setProperty('--duration', item.buffer.duration + 's');
        item.button.style.setProperty('--delay', delay + 's');
        bus.voices.push(voice);
        voice.onended = () => {
          bus.voices = bus.voices.filter(v => v !== voice);
          if (bus.voices.length) return;
          if (!steps.length) return stop(bus);
          item.button.classList.remove('active');
          bus.timer = setTimeout(next, 280);
        };
        voice.start(now + delay);
      }
      for (const button of bus.buttons) button.classList.add('active');
      status();
    }
    next();
  }

  // 保留两行最近一次单独点选的音色，连续比稿时不改组合。所有选择仅在本页有效。
  function choose(item) {
    const { key, button, section } = item, mix = section.querySelector('.mix');
    if (!mix) return;
    selected.get(key)?.button.classList.remove('selected');
    selected.set(key, item);
    button.classList.add('selected');
    const jet = selected.get(section.id), hit = selected.get(section.id + '-hit');
    if (!jet || !hit) return;
    mix.disabled = false;
    mix.textContent = '▶ 合听　喷口 ' + jet.code + ' ＋ 车体 ' + hit.code;
    mix.onclick = () => play(effects, [[jet, hit]], mix);
  }

  // 参考库只在制作机上存在。某一条缺失时标出缺项，其他候选仍能单听、连放和混听。
  const armor = original('fire-hit');
  async function makeRow(row) {
    const key = row.dataset.key, section = row.closest('section'), music = key === 'music';
    const [layer, ...titles] = names[key], weapon = section.querySelector('h2').textContent;
    if (!music) {
      row.innerHTML = '<div class="row-title"><b>' + layer + '</b><button class="series" disabled>▶ 依次试听</button></div>';
      titles.unshift('原声');
    }
    const items = await Promise.all(titles.map(async (title, i) => {
      const old = !music && i === 0, code = old ? '原声' : 'ABC'[music ? i : i - 1];
      const button = document.createElement('button');
      button.disabled = true;
      button.className = 'take' + (old ? ' original' : music ? ' score' : '');
      button.innerHTML = '<span>' + (old ? '' : '<b>' + code + '</b>') + title + '<small></small></span><canvas width="320" height="40"></canvas>';
      const label = music ? title : weapon + ' · ' + layer + ' ' + code;
      button.setAttribute('aria-label', label + (old || music ? '' : ' ' + title));
      row.append(button);
      try {
        const take = key + '-' + code.toLowerCase();
        const buffer = await (old ? key.endsWith('-hit') ? armor : original(key)
          : wav((installed[take] ? '../audio/' + installed[take] : 'audio-compare/' + take) + '.wav'));
        draw(button.querySelector('canvas'), buffer);
        button.querySelector('small').textContent = buffer.duration.toFixed(1) + 's';
        const item = { key, code, weapon, section, label, button, buffer };
        button.onclick = () => {
          choose(item);
          play(music ? score : effects, [[item]], music ? button : null);
        };
        button.disabled = false;
        return item;
      } catch {
        button.querySelector('span').textContent = title + ' · 缺失';
      }
    }));
    const available = items.filter(Boolean);
    if (music || !available.length) return;
    // 重开页面即可合听实装组合，缺文件时仍能改听其余候选。
    if (!selected.has(key)) choose(available.find(item => installed[key + '-' + item.code.toLowerCase()]) || available[0]);
    const series = row.querySelector('.series');
    series.disabled = false;
    series.setAttribute('aria-label', weapon + layer + '依次试听');
    series.onclick = () => play(effects, available.map(item => [item]), series);
  }
  $('#stop').onclick = stopAll;
  window.addEventListener('keydown', e => { if (e.key === 'Escape') stopAll(); });
  window.addEventListener('pagehide', stopAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopAll(); });
  Promise.all([...document.querySelectorAll('.row')].map(makeRow)).then(status);
})();
