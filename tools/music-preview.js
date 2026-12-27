// 开发试听台。两场实战与单项音效共用这组控制，普通战役入口不引用此脚本。
// 文件名、试听切入点与前导静音长度（秒）。只调播放头，保留音乐原件和自然收尾。
(() => {
  const tracks = [
    ['backyard', 'Backyard Rumble', 19],
    ['alley', 'Brass Alley', 18, 3.7],
    ['loom', 'Loom & Steam', 54],
    ['iron', 'Iron Clash', 15],
    ['grand', 'Grand Exhibition', 19],
    ['widow', 'The Soot Widow', 39],
    ['salvo', 'Salvo at Docks', 29, 0.8],
    ['workshop', 'Clockwork Workshop', 24],
    ['tea', 'Clockwork Tea', 41],
    ['ragtime', 'Brass & Ragtime', 70],
    ['shed', 'Sunlit Shed', 45],
    ['daydream', 'Blueprint Daydream', 28],
    ['rain', 'Rain on the Iron Roof', 55],
  ];
  const box = document.getElementById('music'), frame = document.getElementById('trial');
  const time = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

  box.innerHTML = `
    <select aria-label="试听曲目"></select>
    <button id="listen" disabled>播放配乐</button>
    <button id="intro" disabled>开头</button><button id="cue" disabled>选段</button>
    <input id="position" type="range" aria-label="配乐进度" min="0" max="1" step="0.1" value="0" disabled>
    <output id="clock">0:00 / 0:00</output>
    <label>配乐 <input id="level" type="range" min="0" max="100" value="32"><output>32%</output></label>
    ${frame ? '<label>音效 <input id="effects" type="range" min="0" max="100"><output></output></label>'
      : '<a href="heavy-audio.html">实战试听 ↗</a>'}`;
  const get = sel => box.querySelector(sel);
  const list = get('select'), listen = get('#listen'), position = get('#position');
  const level = get('#level'), effects = get('#effects'), clock = get('#clock');
  for (const [id, name] of tracks) list.add(new Option(name, id));
  let lastRound;

  // 媒体元素与音效总线同属当前试驾窗口，重开时丢弃旧连接，避免两个场景同时出声。
  function bind(win) {
    const engine = win.SA.Audio, clip = new win.Audio();
    const mix = engine.trialMix(clip);
    const params = new URL(location.href).searchParams;
    const round = params.get('feel') === '1' ? 1 : 2;
    const preset = frame ? (round === 1 ? 'alley' : 'iron') : 'loom';
    if (lastRound !== round) {
      list.value = tracks.some(([id]) => id === params.get('music')) ? params.get('music') : preset;
      lastRound = round;
    }
    const current = () => tracks[list.selectedIndex];
    const opening = () => current()[3] || 0;
    let follow = !!frame && params.has('music'), pending = false, request;
    let start = params.get('cue') === '1' ? current()[2] : opening();
    function volume() {
      level.nextElementSibling.value = level.value + '%';
      if (mix) mix.music.value = level.value / 100;
      else clip.volume = engine.settings().mute ? 0 : level.value / 100 * engine.settings().master;
      if (effects) {
        effects.nextElementSibling.value = effects.value + '%';
        if (mix) mix.sfx.value = effects.value / 100;
      }
    }
    if (effects) {
      if (!effects.nextElementSibling.value) effects.value = Math.round(engine.settings().sfx * 100);
      effects.disabled = !mix;
      effects.oninput = volume;
    }
    level.oninput = volume;
    volume();

    // 配乐只在用户操作后启动。暂停后继续开炮不会自动重新打开配乐。
    function play() {
      follow = false;
      engine.unlock();
      pending = listen.disabled;
      if (pending) return;
      clip.play().catch(error => {
        if (error.name !== 'AbortError') listen.textContent = '重试播放';
      });
      if (frame) win.focus();
    }
    // 本地预览服务不提供 HTTP 分段读取。每次只保留当前曲的压缩文件，拖动和选段均可精确跳转。
    async function load() {
      clip.pause();
      if (clip.src) {
        win.URL.revokeObjectURL(clip.src);
        clip.removeAttribute('src');
        clip.load();
      }
      listen.disabled = get('#intro').disabled = get('#cue').disabled = position.disabled = true;
      clock.value = '载入中…';
      get('#cue').textContent = '选段 ' + time(current()[2]);
      request?.abort();
      request = new AbortController();
      try {
        const response = await fetch('../audio/music/' + encodeURIComponent(current()[1]) + '.mp3', { signal: request.signal });
        if (!response.ok) throw new Error(response.status);
        const data = await response.blob();
        clip.src = win.URL.createObjectURL(data);
      } catch (error) {
        if (error.name !== 'AbortError') clock.value = '配乐加载失败';
      }
    }
    // 连续切曲也只保留最后一次请求。已经暂停时，仅更换待听曲目。
    list.onchange = () => {
      pending = pending || !clip.paused;
      start = opening();
      load();
    };
    listen.onclick = () => { if (clip.paused) play(); else { pending = false; clip.pause(); } };
    get('#intro').onclick = () => { clip.currentTime = opening(); play(); };
    get('#cue').onclick = () => { clip.currentTime = current()[2]; play(); };
    clip.onplay = () => { listen.textContent = '暂停配乐'; };
    clip.onpause = () => { listen.textContent = '播放配乐'; };
    clip.onended = () => { clip.currentTime = opening(); play(); };
    clip.onerror = () => { clock.value = '配乐加载失败'; };
    clip.onloadedmetadata = () => {
      position.max = clip.duration;
      clip.currentTime = start;
      listen.disabled = get('#intro').disabled = get('#cue').disabled = position.disabled = false;
      if (pending && !document.hidden) play();
    };
    clip.ontimeupdate = () => {
      position.value = clip.currentTime;
      clock.value = time(clip.currentTime) + ' / ' + time(clip.duration || 0);
    };
    position.oninput = () => { clip.currentTime = +position.value; };
    document.onvisibilitychange = () => {
      if (document.hidden) { pending = false; clip.pause(); }
    };
    win.addEventListener('pagehide', e => {
      clip.pause();
      if (!e.persisted) {
        mix?.dispose();
        request.abort();
        win.URL.revokeObjectURL(clip.src);
      }
    }, { once: true });
    for (const event of ['pointerdown', 'keydown']) {
      win.addEventListener(event, () => { if (follow) play(); }, { capture: true, once: true });
    }
    load();
  }

  if (!frame) bind(window);
  else frame.addEventListener('load', () => {
    const win = frame.contentWindow, doc = win.document;
    if (!win.location.search.includes('feel=')) return;
    function ready() {
      if (frame.contentDocument !== doc) return;
      if (!win.SA?.Battle?.debug?.B?.trial) { requestAnimationFrame(ready); return; }
      bind(win);
    }
    ready();
  });
})();
