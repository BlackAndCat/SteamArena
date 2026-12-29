// 地形展览室只切换开发侧校样和试驾来源，不读取或写入游戏存档。
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const scenes = EXHIBIT.scenes;
  const rail = $('rail'), source = $('source');
  const links = [$('track'), $('legs')];
  const heavy = $('heavy');
  const availability = new Map();
  let current = -1, probeVersion = 0;

  // 主仓与归档共用单个媒体节点。切走前暂停旧视频，画面选择与试驾来源互不改写。
  function showMedia(scene, mode = 'current') {
    $('media').querySelector('video')?.pause();
    const record = scene[mode] || scene;
    const asset = record.asset || record.poster;
    const video = /\.(webm|mp4)(?:[?#]|$)/i.test(asset);
    const media = document.createElement(video ? 'video' : 'img');
    if (video) {
      media.poster = record.poster || scene.poster;
      media.controls = media.autoplay = media.muted = media.loop = media.playsInline = true;
      media.preload = 'metadata';
    } else media.alt = scene.title;
    media.src = asset;
    $('media').replaceChildren(media);
    $('full').href = asset;
    $('caption').textContent = record.caption || '';
    $('media-switch').hidden = !scene.archive && !scene.replay;
    for (const key of ['current', 'replay', 'archive']) {
      const button = $(key + '-media');
      button.hidden = key !== 'current' && !scene[key];
      button.setAttribute('aria-pressed', String(mode === key));
    }
  }

  // 探测使用各副本现有的同一张小图，跨端口无需开放跨域接口。
  // 成功或失败均按站点缓存，只有重试按钮会重新发起请求。
  function probe(origin, fresh) {
    if (!fresh && availability.has(origin)) return availability.get(origin);
    const result = new Promise(resolve => {
      const image = new Image();
      const finish = ok => {
        clearTimeout(timer);
        image.onload = image.onerror = null;
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), 5000);
      image.onload = () => finish(true);
      image.onerror = () => finish(false);
      image.src = origin + '/tools/terrain-music/tower.webp?exhibit=' + Date.now();
    });
    availability.set(origin, result);
    return result;
  }

  // 每次换图或换来源先撤下链接，过期的探测结果不能覆盖新选择。
  async function updateSource(fresh = false) {
    const version = ++probeVersion;
    const scene = scenes[current], selected = EXHIBIT.sources[source.value];
    const origin = selected.port ? 'http://127.0.0.1:' + selected.port : location.origin;
    $('command').textContent = selected.command || '';
    $('offline').hidden = true;
    $('retry').disabled = true;
    // 重车只供主仓两张承重场景使用；换场或切副本时先撤掉旧入口。
    heavy.hidden = true;
    for (const link of [...links, heavy]) {
      link.removeAttribute('href');
      link.setAttribute('aria-disabled', 'true');
      link.target = '_blank';
      link.rel = 'noopener';
    }
    // 当前页面就是主仓服务。只探测独立启停的旧副本，避免一张无关的试听台缩图阻止试驾。
    const online = !selected.port || await probe(origin, fresh);
    if (version !== probeVersion) return;
    $('offline').hidden = online;
    $('retry').disabled = false;
    if (!online) return;
    links.forEach((link, index) => {
      const url = new URL('/', origin);
      url.searchParams.set('feel', index + 1);
      url.searchParams.set('terrain', scene.id);
      link.href = url.href;
      link.removeAttribute('aria-disabled');
    });
    if (source.value === 'main' && ['floe', 'pithead'].includes(scene.id)) {
      heavy.href = '/?feel=1&terrain=' + scene.id + '&heavy=1';
      heavy.hidden = false;
      heavy.removeAttribute('aria-disabled');
    }
  }

  // 仅移动缩略图轨道，避免选中项把整页或父级后台滚到别处。
  function keepVisible(button) {
    const frame = rail.getBoundingClientRect(), item = button.getBoundingClientRect();
    if (item.left < frame.left) rail.scrollLeft += item.left - frame.left;
    else if (item.right > frame.right) rail.scrollLeft += item.right - frame.right;
  }

  function show(index) {
    if (current === index) return;
    current = index;
    const scene = scenes[index];
    $('count').textContent = String(index + 1).padStart(2, '0') + ' / ' + String(scenes.length).padStart(2, '0');
    for (const field of ['title', 'done', 'open', 'proof', 'status', 'sound']) $(field).textContent = scene[field] || '';
    Array.from(rail.children).forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    source.replaceChildren(...scene.sources.map(key => {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = EXHIBIT.sources[key].label;
      return option;
    }));
    // 每次换场回到统一主仓，仍允许开发者独立选择旧副本试驾。
    if (scene.sources.includes('main')) source.value = 'main';
    showMedia(scene);
    keepVisible(rail.children[index]);
    updateSource();
  }

  function locate() {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { id = ''; }
    const index = scenes.findIndex(scene => scene.id === id);
    if (index < 0) history.replaceState(null, '', '#' + encodeURIComponent(scenes[0].id));
    show(index < 0 ? 0 : index);
  }

  function select(index) {
    const next = (index + scenes.length) % scenes.length;
    location.hash = encodeURIComponent(scenes[next].id);
    show(next);
  }

  // 标题与状态完全使用外部数据，交互层不自行添加展览说明。
  rail.replaceChildren(...scenes.map((scene, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-pressed', 'false');
    const poster = document.createElement('img');
    poster.alt = '';
    poster.src = scene.poster;
    const title = document.createElement('span');
    title.textContent = scene.title;
    button.append(poster, title);
    button.addEventListener('click', () => select(index));
    return button;
  }));
  $('prev').addEventListener('click', () => select(current - 1));
  $('next').addEventListener('click', () => select(current + 1));
  source.addEventListener('change', () => updateSource());
  $('retry').addEventListener('click', () => updateSource(true));
  for (const key of ['current', 'replay', 'archive']) {
    $(key + '-media').addEventListener('click', () => showMedia(scenes[current], key));
  }
  window.addEventListener('hashchange', locate);
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target;
    if (target.closest('input, textarea, select, video, [contenteditable]')) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    select(current + (event.key === 'ArrowLeft' ? -1 : 1));
  });
  locate();
})();
