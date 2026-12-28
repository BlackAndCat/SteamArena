// 场景配乐开发试听台。目录只含曲目、分段帧数和静态波形，进入页面时不获取录音，也不创建声卡上下文。
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const labels = ['地标场地', '扩展地形', '基础场地'];
  // 认领期间的临时链接继续有效。录音和新链接都用地形组的正式编号。
  const former = { train: 'express', undersea: 'channel' };
  const aliases = {
    crystal: '晶宫', clock: '钟桥', balance: '配重桥', pumphouse: '泵房',
    artery: '热力高架总管', express: 'train', channel: 'undersea',
    parade: '皇家广场 皇家洁白大理石广场', logging: '针叶林场', quarry: '采石坡', foundry: '厂房 冰火'
  };
  const idle = '只在前台手动播放，切走即停。';
  const rate = 48000;
  const canvas = document.querySelector('canvas'), graph = canvas.getContext('2d');
  let library = [], track, marks, group = -1, cursor = 0, context, gain, session;
  let pausedPart = null, resumeOnChange = false;
  const two = v => String(v).padStart(2, '0');
  const stamp = v => Math.floor(v / 60) + ':' + two(Math.floor(v % 60));
  const duration = t => t.frames.reduce((a, b) => a + b) / rate;

  // 筛选只改列表，不触发播放。
  function list() {
    const query = $('find').value.trim().toLowerCase();
    $('list').replaceChildren();
    labels.forEach((label, i) => {
      if (group !== -1 && group !== i) return;
      const rows = library.filter(t => t.group === i && [t.scene, t.title, t.id, aliases[t.id]].join(' ').includes(query));
      if (!rows.length) return;
      const h = document.createElement('h3');
      h.className = 'group';
      h.innerHTML = label + '<span>' + rows.length + ' 首</span>';
      $('list').append(h);
      for (const t of rows) {
        const row = document.createElement('button');
        row.className = 'track';
        row.dataset.id = t.id;
        row.innerHTML = '<span class="cue">' + two(t.number) + '</span><span class="scene"></span><strong></strong><time>' + stamp(duration(t)) + '</time>';
        row.querySelector('.scene').textContent = t.scene;
        row.querySelector('strong').textContent = t.title;
        row.onclick = () => {
          if (track === t) return toggle();
          select(t);
          listen(0);
        };
        $('list').append(row);
      }
    });
    if (!$('list').childElementCount) $('list').innerHTML = '<p>没有匹配的场景或曲名。</p>';
    highlight();
  }
  function highlight() {
    for (const b of document.querySelectorAll('.track')) {
      const selected = b.dataset.id === track?.id;
      b.setAttribute('aria-current', selected);
      b.classList.toggle('live', selected && !!session);
      const action = selected && session ? '暂停' : selected && cursor ? '继续' : '连听四段';
      b.setAttribute('aria-label', b.querySelector('.scene').textContent + '，' + b.querySelector('strong').textContent + '，' + action);
    }
    $('desk').classList.toggle('playing', !!session);
    $('play').textContent = session ? '暂停' : cursor ? '继续' : '连听四段';
    $('stop').disabled = !session && !cursor;
  }

  function select(t) {
    stop();
    track = t;
    marks = [0];
    for (const n of t.frames) marks.push(marks.at(-1) + n / rate);
    $('title').textContent = t.title;
    $('location').textContent = t.scene;
    // 封面只取当前场景的静帧，切歌时先隐藏上一张，避免画面和标题错配。
    $('art').hidden = true;
    $('art').src = 'terrain-music/' + t.id + '.webp';
    $('tempo').textContent = t.bpm + ' BPM';
    $('play').disabled = $('seek').disabled = false;
    $('seek').max = duration(t);
    $('parts').replaceChildren();
    t.frames.forEach((n, i) => {
      const b = document.createElement('button');
      b.innerHTML = '第' + (i + 1) + '段 <time>' + stamp(n / rate) + '</time>';
      b.setAttribute('aria-label', '单听第' + (i + 1) + '段');
      b.onclick = () => session?.part === i ? stop() : listen(marks[i], i);
      $('parts').append(b);
    });
    history.replaceState(null, '', '#' + t.id);
    highlight();
    paint(0);
  }
  function paint(pos) {
    const total = duration(track);
    $('clock').value = stamp(pos) + ' / ' + stamp(total);
    $('seek').value = pos;
    graph.clearRect(0, 0, canvas.width, canvas.height);
    track.wave.forEach((v, i) => {
      const part = Math.floor(i / 36);
      const time = marks[part] + (marks[part + 1] - marks[part]) * ((i % 36) / 36);
      graph.fillStyle = time < pos ? '#ffcf82' : part % 2 ? '#65958c' : '#8ab9ac';
      const height = Math.max(3, v * 1.18);
      graph.fillRect(time / total * canvas.width, (canvas.height - height) / 2, 4, height);
    });
    [...$('parts').children].forEach((b, i) => b.classList.toggle('active', pos >= marks[i] && pos < marks[i + 1] && (!!session || pos > 0)));
  }

  // 撤销正在下载、解码、已排程和正在响的片段。慢请求完成后也必须经过本轮身份检查。
  function stop(pause = false) {
    const s = session;
    session = null;
    resumeOnChange = false;
    cursor = pause && s?.start ? Math.min(s.end, s.from + Math.max(0, context.currentTime - s.start)) : 0;
    if (s && cursor >= s.end) cursor = 0;
    pausedPart = cursor > 0 ? s.part : null;
    if (s) {
      s.abort.abort();
      cancelAnimationFrame(s.frame);
      for (const src of s.nodes) src.stop();
    }
    $('status').textContent = idle;
    highlight();
    if (track) paint(cursor);
  }
  async function listen(from, part = null) {
    stop();
    if (document.hidden || !document.hasFocus()) return;
    const t = track, end = part === null ? duration(t) : marks[part + 1];
    if (from >= end) return;
    const s = session = { abort: new AbortController(), nodes: [], from, end, part };
    highlight();
    paint(from);
    $('status').textContent = '正在载入' + t.title + '…';
    try {
      if (!context) {
        context = new AudioContext({ sampleRate: rate });
        gain = context.createGain();
        gain.connect(context.destination);
        volume();
      }
      await context.resume();
      if (session !== s) return;
      // 各段分别解码，不拼成长录音。仅在用户点整曲时按原乐谱的采样帧位置无缝接力。
      const parts = t.frames.map((n, i) => i).filter(i => marks[i + 1] > from && marks[i] < end - .00001);
      const chunks = await Promise.all(parts.map(async i => {
        if (t.frames[i] >= rate * 30) throw Error('片段超长');
        // 已通过的两组和战场共用原件，基础场地的候选曲只放在试听台。
        const root = t.group === 0 || t.group === 1 ? '../audio/music/terrain/' : 'terrain-music/';
        const res = await fetch(root + t.id + '-' + (i + 1) + '.ogg', { signal: s.abort.signal });
        if (!res.ok) throw Error(res.status);
        const data = await context.decodeAudioData(await res.arrayBuffer());
        if (data.duration >= 30 || Math.abs(data.duration - t.frames[i] / rate) > .002) throw Error('时长异常');
        return data;
      }));
      if (session !== s) return;
      if (document.hidden || !document.hasFocus()) return stop();
      s.start = context.currentTime + .035;
      // 只在试听的首尾收一下音量，单听或跳入段中时才不会直接从响音切入。中间接缝保持原声。
      const fade = context.createGain(), until = s.start + end - from;
      const edge = Math.min(.008, (end - from) / 2);
      fade.connect(gain);
      fade.gain.setValueAtTime(0, s.start);
      fade.gain.linearRampToValueAtTime(1, s.start + edge);
      fade.gain.setValueAtTime(1, until - edge);
      fade.gain.linearRampToValueAtTime(0, until);
      chunks.forEach((buffer, k) => {
        const offset = marks[parts[k]] - from;
        const src = context.createBufferSource();
        src.buffer = buffer;
        src.connect(fade);
        s.nodes.push(src);
        if (k === chunks.length - 1) src.onended = () => { if (session === s) stop(); };
        src.start(s.start + Math.max(0, offset), Math.max(0, -offset));
      });
      $('status').textContent = (part === null ? '连听四段' : '单听第' + (part + 1) + '段') + '　·　切走即停';
      function update() {
        if (session !== s) return;
        paint(Math.min(end, from + Math.max(0, context.currentTime - s.start)));
        s.frame = requestAnimationFrame(update);
      }
      update();
    } catch (err) {
      if (session !== s) return;
      stop();
      $('status').textContent = '本次载入失败，请重新点选曲目。';
      console.error(t.id, err);
    }
  }
  function volume() {
    document.querySelector('output[for=volume]').value = $('volume').value + '%';
    if (gain) gain.gain.setTargetAtTime($('volume').value / 100, context.currentTime, .012);
  }
  $('art').onload = () => { $('art').hidden = false; };
  $('volume').oninput = volume;
  function toggle() {
    if (session) stop(true);
    else listen(cursor, pausedPart);
  }
  $('play').onclick = toggle;
  $('stop').onclick = () => stop();
  $('seek').oninput = () => {
    const pos = +$('seek').value;
    // 滑至最后一个刻度视为结束。单段模式下即使跨过分界，仍只试听落点所在的那一段。
    if (pos + Number($('seek').step) >= duration(track)) return stop();
    if (session) {
      const part = session.part;
      stop();
      resumeOnChange = true;
      pausedPart = part;
    }
    if (pausedPart !== null) pausedPart = marks.findLastIndex(at => at <= pos);
    cursor = pos;
    highlight();
    paint(pos);
  };
  $('seek').onchange = () => { if (resumeOnChange) listen(cursor, pausedPart); };
  // 离开窗口、换标签或跟随链接时取消整次试听，重新聚焦也不续播。
  addEventListener('blur', () => stop());
  addEventListener('pagehide', () => stop());
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') stop(); });
  $('find').oninput = list;
  ['全部', '地标', '扩展', '基础'].forEach((name, i) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.setAttribute('aria-pressed', i === 0);
    b.onclick = () => {
      group = i - 1;
      for (const item of b.parentElement.children) item.setAttribute('aria-pressed', item === b);
      list();
    };
    document.querySelector('nav').append(b);
  });
  function locate() {
    if (!library.length) return;
    const id = location.hash.slice(1);
    select(library.find(t => t.id === (former[id] || id)) || library[0]);
  }
  addEventListener('hashchange', locate);
  async function init() {
    const res = await fetch('terrain-music/catalog.json', { cache: 'no-store' });
    if (!res.ok) throw Error(res.status);
    library = await res.json();
    locate();
    list();
  }
  init().catch(() => { $('status').textContent = '曲目表加载失败，请刷新页面。'; });
})();
