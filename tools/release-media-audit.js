// node tools/release-media-audit.js [--json]
// 只读盘点正式原版、预览、作者示例和开发素材。输出供核对，不复制、删除、转码或发布任何文件。
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const runtime = require('./game-runtime');
const { parse } = require('./json-source');
const { sourceForAudit, documentSource } = require('./audit-source');
const { inventory, isMedia, relativePath } = require('./media-inventory');

const root = path.resolve(__dirname, '..');
const origin = 'https://media.invalid/';
const audioExt = /\.(?:wav|ogg|mp3|flac|m4a)$/i;
const videoExt = /\.(?:webm|mp4)$/i;
const active = new Set(['sound', 'cue', 'track', 'terrain', 'image', 'fallback']);
const optional = new Set(['audition', 'compare', 'exhibit', 'video', 'vehicles', 'panels', 'original']);

/** 按仓库相对路径去重。相同曲目在两处选用需要保留两条来源，例包同名文件则必须分开。 */
function catalog() {
  const rows = new Map();
  function add(relative, category, source) {
    const file = relativePath(relative);
    assert(isMedia(file), '未识别的媒体类型 ' + file);
    const row = rows.get(file) || { file, category, sources: [] };
    assert.equal(row.category, category, '用途分类冲突 ' + file);
    if (!row.sources.includes(source)) row.sources.push(source);
    rows.set(file, row);
    return row;
  }
  return { rows, add };
}

/** 只允许项目自带入口。先核对每个路径段，再由原有无画面测试宿主装载正式脚本。
 * 例包清单、作者工具和配置中的路径都不能作为脚本入口。 */
function sources(disk, list) {
  const html = disk.read('index.html');
  const entry = runtime.entry;
  const files = [...entry.gateway, ...entry.modules.map(item => item.file)];
  const scripts = new Set(files);
  for (const file of scripts) {
    assert(/^js\/[\w-]+\.js$/.test(file), '非原版脚本 ' + file);
    disk.locate(file);
  }
  const markup = documentSource(html, true);
  for (const match of markup.matchAll(/\b(?:src|href)\s*=\s*["']([^"'?]+\.(?:js|css))\b/gi)) {
    const file = match[1];
    assert(/^(?:js\/[\w-]+\.js|css\/[\w-]+\.css)$/.test(file), '需复核首页依赖 ' + file);
    scripts.add(file);
  }
  for (const name of disk.names('config')) {
    if (name.endsWith('.json')) scripts.add('config/' + name);
  }

  // CSS 的地址相对样式表，JS 和配置里的图片路径相对首页。音库及动态拼接地址另走实际分派。
  for (const file of ['index.html', ...scripts]) {
    const text = sourceForAudit(file, file === 'index.html' ? html : disk.read(file));
    const direct = /(?:["'`]|\burl\(\s*)([^"'`\n()]+\.(?:png|webp|gif|jpe?g|avif|svg|ico|mp3|wav|ogg|flac|m4a|webm|mp4))(?:[?#][^"'`\n()]*)?(?=["'`]|\s*\))/gi;
    for (const match of text.matchAll(direct)) {
      let name = match[1];
      if (file === 'js/audio.js' && (name.startsWith('music/') || name.includes('${'))) continue;
      if (file === 'js/main.js' && audioExt.test(name) && !name.includes('/')) continue;
      if (name.startsWith('.') && !name.startsWith('./') && !name.startsWith('../')) continue;
      if (name.startsWith('data:')) continue;
      if (file.endsWith('.css')) name = path.posix.join('css', name);
      else if (name.startsWith('./')) name = name.slice(2);
      const line = text.slice(0, match.index).split('\n').length;
      const fallback = /^assets\/(?:crest-lv\d+|royal-(?:wax-seal|stamp-handle))\.png$/.test(name);
      let category = 'image';
      if (fallback) category = 'fallback';
      if (audioExt.test(name)) category = 'sound';
      list.add(name, category, file + ':' + line);
    }
  }
  return { entry, files };
}

function registerSounds(game, list, preview = false) {
  const bank = preview ? game.WarAudio.bank : game.Audio.BANK;
  let synth = 0;
  for (const [name, definition] of Object.entries(bank)) {
    if (definition.synth || definition.n === 0) {
      synth++;
      continue;
    }
    assert(Number.isSafeInteger(definition.n) && definition.n > 0, '音色变体数不合法 ' + name);
    let category = name.startsWith('cue.') ? 'cue' : 'sound';
    if (preview) category = 'preview';
    for (let index = 0; index < definition.n; index++) {
      const relative = game.Audio.file(name, index);
      const source = (preview ? 'js/war-audio.js ' : 'js/audio.js ') + name + '#' + index;
      list.add('audio/' + relative, category, source);
    }
  }
  return synth;
}

/** 用没有网络、声卡或播放能力的媒体对象收集真实 URL。加载成功回调仅推进内存中的调度队列。 */
async function probeMusic(context, list) {
  const game = context.SA;
  const audio = game.Audio;
  const requested = new Set();
  let clip;
  context.document.hasFocus = () => true;
  context.Audio = class {
    constructor() {
      this.paused = true;
      clip = this;
    }
    set src(url) {
      assert(url.startsWith(origin + 'audio/'), '音频地址超出正式目录 ' + url);
      this.url = url;
      this.file = relativePath(url.slice(origin.length));
      requested.add(this.file);
      this.onloadeddata?.();
    }
    get src() { return this.url; }
    removeAttribute() {}
    load() {}
    pause() {}
  };

  const tracks = new Map();
  const terrain = new Set();
  function choose(name, source) {
    if (!tracks.has(name)) tracks.set(name, new Set());
    tracks.get(name).add(source);
  }
  // 直接读取项目内车间曲库，曲目不在工具中复制。表达式为常量，不拼接配置或 MOD。
  const workshop = vm.runInContext('WORKSHOP_TRACKS.map(track => track.name)', context);
  for (const name of workshop) choose(name, 'js/main.js WORKSHOP_TRACKS');

  // 拦截选曲结果，随后统一交还真实播放器拼接地址。预取的音效仍走正式音库。
  let current;
  game.Audio = {
    ...audio,
    campaignMusic(name) { choose(name, 'js/battle-audio.js ' + current); },
    terrainMusic(id) { terrain.add(id); },
  };
  const empty = game.V.fromCells('', []);
  function battle(opts, field, vehicle = empty) {
    current = opts.stageKey || 'openingDuel';
    const state = { opts, ter: field, p: { v: empty }, e: { v: vehicle } };
    const sound = game.BattleAudio.make({ getB: () => state, scene: game.Scenes.pick(opts) });
    sound.dispose();
  }
  battle({ mode: 'campaign', openingDuel: true }, {});
  let stages = 0;
  for (const [chapter, data] of game.CAMPAIGN.entries()) {
    for (const [index, stage] of data.stages.entries()) {
      const key = chapter + ',' + index;
      battle({ mode: 'campaign', stageKey: key, storyKey: key, boss: stage.boss },
        { id: stage.terrain }, stage.vehicle);
      stages++;
    }
  }
  for (const [id, make] of Object.entries(game.TerrainFields)) {
    battle({ mode: 'friendly' }, { id, def: make() });
  }
  game.Audio = audio;
  audio.preloadOpeningMusic();
  list.add(clip.file, 'track', 'js/audio.js preloadOpeningMusic');
  for (const [name, references] of tracks) {
    const handle = audio.campaignMusic(name);
    for (const source of references) list.add(clip.file, 'track', source);
    handle.dispose();
  }
  // 无 WebAudio 时播放器按 onended 链接原始分段，循环回第一段为止，不假定每张图恰有四段。
  for (const id of terrain) {
    const handle = audio.terrainMusic(id);
    const first = clip.file;
    const visited = new Set();
    do {
      assert(!visited.has(clip.file), '地形配乐没有回到首段 ' + id);
      visited.add(clip.file);
      list.add(clip.file, 'terrain', 'js/battle-audio.js ' + id);
      clip.onended();
    } while (clip.file !== first);
    handle.dispose();
  }
  await audio.load();
  await new Promise(resolve => setImmediate(resolve));
  for (const file of requested) {
    const row = list.rows.get(file);
    assert(row && active.has(row.category), '探针收到未登记地址 ' + file);
    row.requested = true;
  }
  return { stages, workshop: workshop.length, tracks: tracks.size, terrain: terrain.size, requested: requested.size };
}

async function releaseMedia(disk, list) {
  const { entry, files } = sources(disk, list);
  const context = entry.executeContext(files, { url: origin });
  assert(context.SA.RELEASE && !context.SA.WarAudio.enabled, '审计没有进入正式版');
  const synth = registerSounds(context.SA, list);
  const probe = await probeMusic(context, list);
  const local = entry.execute(files);
  assert(local.LOCAL_PREVIEW && local.WarAudio.enabled, '本机混音未就绪');
  registerSounds(local, list, true);
  return { synth, ...probe };
}

/** 对照开发侧自己的登记表，不把试听目录内的备用方案当成线上素材。 */
function authorMedia(disk, list) {
  const music = 'tools/terrain-music/catalog.json';
  for (const item of parse(disk.read(music), music)) {
    const shared = item.group === 0 || item.group === 1;
    const folder = shared ? 'audio/music/terrain/' : 'tools/terrain-music/';
    list.add('tools/terrain-music/' + item.id + '.webp', 'audition', music);
    for (const index of item.frames.keys()) {
      const file = folder + item.id + '-' + (index + 1) + '.ogg';
      if (shared) assert.equal(list.rows.get(file)?.category, 'terrain', '试听台与正式选曲不一致 ' + file);
      list.add(file, shared ? 'terrain' : 'audition', music);
    }
  }
  // 新版试听只增加开发副本。已登记的原件按原用途引用，不因在清单里出现就改成发行素材。
  for (const group of ['music', 'sfx']) {
    const source = 'tools/audio-orchestra/' + group + '.json';
    const data = parse(disk.read(source), source);
    const clips = group === 'music' ? data.tracks.flatMap(t => t.parts) : Object.values(data.sounds).flatMap(s => s.variants);
    for (const { file } of clips) {
      if (file.startsWith('tools/audio-orchestra/' + group + '/')) list.add(file, 'audition', source);
    }
  }
  // 地形展览的静帧、无声视频和历史校样共用一张数据表。仅读取仓内固定脚本生成的路径。
  const exhibit = 'tools/terrain-exhibit-data.js';
  const scenes = vm.runInNewContext(disk.read(exhibit) + '\nEXHIBIT.scenes', {}, { filename: exhibit, timeout: 1000 });
  for (const scene of scenes) {
    const media = [scene.poster, scene.replay?.asset, scene.archive?.poster, scene.archive?.asset];
    for (const file of media.filter(Boolean)) list.add('tools/' + file, videoExt.test(file) ? 'video' : 'exhibit', exhibit);
  }
  // 试听台每组的 A/B/C 有一项改用正式音库。只核对它自己的静态登记，不能误计两份录音。
  const contrast = 'tools/audio-compare.js';
  const source = sourceForAudit(contrast, disk.read(contrast));
  const groups = source.match(/const names = \{([\s\S]+?)\n  \};/)?.[1];
  const mapping = source.match(/const installed = \{([\s\S]+?)\n  \};/)?.[1];
  assert(groups && mapping, '请复核试听台的选音映射');
  const chosen = new Map();
  for (const match of mapping.matchAll(/'([\w-]+)': '([\w/-]+)'/g)) chosen.set(match[1], match[2]);
  const keys = [...groups.matchAll(/^\s*'?([\w-]+)'?: \[/gm)].map(match => match[1]);
  assert(keys.length && chosen.size, '未读取到试听台选音');
  for (const key of keys) {
    for (const variant of ['a', 'b', 'c']) {
      const id = key + '-' + variant;
      if (chosen.has(id)) {
        const file = 'audio/' + chosen.get(id) + '.wav';
        assert(active.has(list.rows.get(file)?.category), '试听台借用的音色未登记 ' + file);
        chosen.delete(id);
      } else {
        list.add('tools/audio-compare/' + id + '.wav', 'compare', contrast);
      }
    }
  }
  assert.equal(chosen.size, 0, '试听台选音映射有孤立键');
  const folder = 'modding/examples/';
  for (const name of disk.names('modding/examples')) {
    const dir = folder + name;
    if (!disk.locate(dir).stat.isDirectory()) continue;
    const file = dir + '/mod.json';
    const manifest = parse(disk.read(file), file);
    assert.equal(manifest.id, name, '官方示例包名不一致 ' + file);
    for (const key of ['textures', 'sounds']) {
      for (const [index, asset] of (manifest[key] || []).entries()) {
        const subpath = relativePath(asset.file);
        assert(subpath.startsWith(key + '/'), file + ' 资源不在 ' + key);
        if (subpath.endsWith('.json') && key === 'textures') {
          disk.locate(dir + '/' + subpath);
          continue;
        }
        list.add(dir + '/' + subpath, 'examples', file + '#/' + key + '/' + index + '/file');
      }
    }
  }
  for (let panel = 1; panel <= 5; panel++) {
    list.add('img/opening-comic/road-home-panel-' + panel + '-hd.png', 'panels', 'tools/opening-comic-check.js');
  }
  list.add('img/opening-comic/road-home.png', 'original', 'img/opening-comic');
}

/** 对正式资源目录、样例及已知开发媒体目录查漏。未归类项必须显式复核，不能直接计入可排除空间。 */
function reconcile(disk, list) {
  const folders = ['audio', 'assets', 'img', 'modding/examples', 'tools/terrain-music',
    'tools/terrain-exhibit', 'tools/audio-compare', 'tools/audio-orchestra', 'artifacts/ai-vehicles'];
  const issues = [];
  function fail(file, error) {
    const code = error.code === 'EACCES' || error.code === 'EPERM' ? 'denied' : error.code;
    issues.push({ file, code: code || 'error', detail: error.message });
  }
  for (const folder of folders) {
    try {
      for (const file of disk.media(folder)) {
        if (list.rows.has(file)) continue;
        if (file.startsWith('artifacts/ai-vehicles/')) list.add(file, 'vehicles', 'artifacts/ai-vehicles');
        else list.add(file, 'review', folder);
      }
    } catch (error) {
      fail(folder, error);
    }
  }
  const files = [...list.rows.values()].sort((left, right) => {
    if (left.file === right.file) return 0;
    return left.file < right.file ? -1 : 1;
  });
  let previewMissing = 0;
  for (const row of files) {
    try {
      row.bytes = disk.inspect(row.file);
      if (row.category === 'review') {
        issues.push({ file: row.file, code: 'review', detail: '未登记用途，禁止自动裁剪' });
      }
    } catch (error) {
      // 正式检出不带本机忽略的参考混音，整组不存在是正常状态，部分缺失仍须提示。
      if (row.category === 'preview' && error.code === 'missing') {
        previewMissing++;
        continue;
      }
      fail(row.file, error);
    }
  }
  const preview = files.filter(row => row.category === 'preview');
  if (previewMissing && previewMissing < preview.length) {
    for (const row of preview) {
      if (!row.bytes) issues.push({ file: row.file, code: 'missing', detail: '本机参考混音缺件' });
    }
  }
  return { folders, files, issues, previewMissing };
}

function totals(files) {
  return { count: files.length, bytes: files.reduce((sum, item) => sum + item.bytes, 0) };
}

function summarize(files, probe) {
  const present = files.filter(row => row.bytes);
  const shipping = present.filter(item => active.has(item.category));
  const groups = {};
  for (const category of new Set(present.map(item => item.category).sort())) {
    groups[category] = totals(present.filter(row => row.category === category));
  }
  const sound = shipping.filter(row => audioExt.test(row.file));
  return {
    probe, groups,
    all: totals(present),
    release: totals(shipping),
    releaseAudio: totals(sound),
    releaseImages: totals(shipping.filter(row => !audioExt.test(row.file))),
    registeredOnly: totals(sound.filter(row => !row.requested)),
    developmentAndOriginals: totals(present.filter(row => optional.has(row.category))),
    optionalExamples: totals(present.filter(row => row.category === 'examples')),
    localOnly: totals(present.filter(row => row.category === 'preview')),
    review: totals(present.filter(row => row.category === 'review')),
  };
}

async function audit(disk = inventory(root)) {
  const list = catalog();
  const probe = await releaseMedia(disk, list);
  authorMedia(disk, list);
  const result = reconcile(disk, list);
  const summary = summarize(result.files, probe);
  const whitelist = result.issues.length ? [] : result.files.filter(row => active.has(row.category)).map(row => row.file);
  return { summary, whitelist, ...result };
}

async function run() {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.length && args[0] !== '--json') {
    throw new Error('用法 node tools/release-media-audit.js [--json]');
  }
  const report = await audit();
  const { summary, previewMissing, issues } = report;
  const output = args.length ? report : { summary, previewMissing, issues };
  console.log(JSON.stringify(output, null, args.length ? 0 : 2));
  if (issues.length) process.exitCode = 1;
}

if (require.main === module) {
  run().catch(error => {
    console.error(JSON.stringify({ error: error.message }));
    process.exitCode = 1;
  });
}

module.exports = { audit };
