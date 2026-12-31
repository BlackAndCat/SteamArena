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
const active = new Set(['sound', 'cue', 'track', 'image', 'fallback']);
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
      // 本机参考表只做磁盘盘点，绝不挂进主线播放器。
      const relative = preview ? definition.path + '-' + index + '.wav' : game.Audio.file(name, index);
      const source = (preview ? 'js/war-audio.js ' : 'js/audio.js ') + name + '#' + index;
      list.add('audio/' + relative, category, source);
    }
  }
  return synth;
}

/** 用无声卡宿主复验原生媒体降级路径。七轨长播另由 rotation.js 按实际时钟及头表逐片核对。 */
async function probeMusic(context, list, disk) {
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
      assert(url.startsWith(origin + 'audio/') || url.startsWith(origin + 'tools/audio-orchestra/music/'), '音频地址超出正式目录 ' + url);
      this.url = url;
      this.file = relativePath(url.slice(origin.length));
      requested.add(this.file);
      this.onloadeddata?.();
    }
    get src() { return this.url; }
    removeAttribute() {}
    load() {}
    play() { this.paused = false; }
    pause() { this.paused = true; }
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
  // 默认入口只准访问制作人已选的两组 Ogg。让真实的原生回退播放器走完每一片，
  // 逐条对照曲名、片号、顺序和循环，防止未来开发候选意外混入发行名单。
  const source = 'tools/audio-orchestra/music.json';
  const { tracks: rows, pools } = parse(disk.read(source), source);
  const core = rows.filter(t => !t.auditionOnly && (t.group === 'legacy' || t.group === 'lyria4'));
  const byId = new Map(core.map(t => [t.id, t]));
  const first = new Map(core.map(t => [t.parts[0].file, t.id]));
  assert.equal(first.size, 23);
  audio.preloadOpeningMusic();
  assert.equal(first.get(clip.file), 'Grand Exhibition');
  list.add(clip.file, 'track', 'js/audio.js preloadOpeningMusic');
  const opening = clip;
  audio.campaignMusic('Grand Exhibition').dispose();
  assert.equal(clip, opening, '序战应复用预取的首片');
  for (const id of terrain) {
    const pool = pools[id].filter(name => byId.has(name));
    const seen = new Set();
    for (let i = 0; i < pool.length; i++) {
      const handle = audio.terrainMusic(id);
      assert(handle, id);
      const name = first.get(clip.file);
      assert(pool.includes(name) && !seen.has(name), id + '/' + name);
      seen.add(name);
      choose(name, 'js/battle-audio.js ' + id);
      handle.resume();
      await new Promise(resolve => setImmediate(resolve));
      handle.dispose();
    }
  }
  assert.deepEqual(new Set(tracks.keys()), new Set(byId.keys()), '有未被默认入口选用的核心曲目');
  for (const [name, references] of tracks) {
    const handle = audio.campaignMusic(name);
    const row = byId.get(name);
    for (const { file, duration } of row.parts) {
      assert(duration > 0 && duration < 30 && /^tools\/audio-orchestra\/music\/(legacy|lyria4)-\d\d-\d\d\.ogg$/.test(file), file);
      assert.equal(clip.file, file, name);
      for (const ref of references) list.add(file, 'track', ref);
      clip.onended();
    }
    assert.equal(clip.file, row.parts[0].file, name);
    handle.dispose();
  }
  await audio.load();
  await new Promise(resolve => setImmediate(resolve));
  for (const file of requested) {
    const row = list.rows.get(file);
    assert(row && active.has(row.category), '探针收到未登记地址 ' + file);
    row.requested = true;
  }
  return { stages, workshop: workshop.length, tracks: tracks.size, terrain: terrain.size };
}

/** 让游戏七轨按实际键预载，逐一核对清单、变体、请求和授权范围。只交给解码桩登记时长。 */
async function probeSounds(game, list, disk) {
  const dir = 'tools/audio-orchestra/';
  const read = name => parse(disk.read(dir + name + '.json'), name);
  const sfx = read('sfx'), music = read('music'), heads = read('headers');
  const expected = new Set(), requested = new Set(), warnings = [];
  for (const [key, spec] of Object.entries(sfx.sounds)) {
    if (key.startsWith('mod.')) continue;
    for (const part of spec.variants) {
      if (part.auditionOnly) continue;
      const file = part.file;
      assert(list.rows.get(file)?.category === 'sound' || /^tools\/audio-orchestra\/sfx\/(?!mod-)[A-Za-z0-9-]+-\d+\.wav$/.test(file), file);
      assert(Math.abs(heads[file].seconds - part.duration) < .001 && Number.isFinite(part.gainDb), file);
      list.add(file, 'sound', dir + 'sfx.json ' + key);
      expected.add(file);
    }
  }
  const cues = music.tracks.filter(t => t.bus === 'stinger' && !t.auditionOnly);
  for (const track of cues) {
    const file = track.parts[0].file;
    assert.equal(list.rows.get(file)?.category, 'cue', file);
    expected.add(file);
  }
  const host = {
    URL, SA: { RELEASE: true, AudioMix: { ...game.AudioMix, prepare() {}, create: () => ({ volume: () => ({}) }) } },
    document: { currentScript: { src: origin + 'js/audio-lab.js' }, addEventListener() {} },
    console: { warn: (...args) => warnings.push(args.map(String)) },
    async fetch(url, options) {
      assert(url.href.startsWith(origin) && options.redirect === 'error');
      const file = relativePath(url.href.slice(origin.length));
      if (file === dir + 'sfx.json' || file === dir + 'music.json')
        return { ok: true, json: () => file === dir + 'sfx.json' ? sfx : music };
      assert(expected.has(file) && !requested.has(file), file);
      requested.add(file);
      return { ok: true, arrayBuffer: () => ({ duration: heads[file].seconds }) };
    },
  };
  host.window = host;
  vm.runInNewContext(disk.read('js/audio-lab.js'), host);
  const audio = host.SA.AudioLab(game.Audio, () => ({ decodeAudioData: data => data }), () => {});
  await audio.load([...Object.keys(sfx.sounds), ...music.tracks.filter(t => t.bus === 'stinger').map(t => t.id)]);
  assert.deepEqual(warnings, []);
  assert.deepEqual(requested, expected);
  for (const file of requested) list.rows.get(file).requested = true;
  return requested.size;
}

async function releaseMedia(disk, list) {
  const { entry, files } = sources(disk, list);
  const context = entry.executeContext(files, { url: origin });
  assert(context.SA.RELEASE && context.SA.AudioLab && context.SA.WarAudio.enabled, '发行入口七轨或动作映射缺失');
  const synth = registerSounds(context.SA, list);
  const probe = await probeMusic(context, list, disk);
  const local = entry.execute(files);
  assert(local.LOCAL_PREVIEW && local.AudioLab && local.WarAudio.enabled, '本机混音未就绪');
  for (const game of [local, context.SA])
    assert(!Object.keys(game.Audio.BANK).some(name => name.startsWith('war.')), '本机参考库进入播放器');
  const seven = await probeSounds(context.SA, list, disk);
  const requested = [...list.rows.values()].filter(row => row.requested).length;
  registerSounds(local, list, true);
  return { synth, ...probe, seven, requested };
}

/** 对照开发侧自己的登记表，不把试听目录内的备用方案当成线上素材。 */
function authorMedia(disk, list) {
  // MP3 原件和未决档案只留存。只共享已逐片走过播放器的文件，新增试听稿仍须单独放行。
  for (const group of ['music', 'sfx']) {
    const source = 'tools/audio-orchestra/' + group + '.json';
    const data = parse(disk.read(source), source);
    if (group === 'music') {
      for (const t of data.tracks) {
        if (t.group === 'legacy') list.add('audio/music/' + t.id + '.mp3', 'original', source);
        for (const { file } of t.parts) list.add(file, list.rows.get(file)?.category || 'audition', source);
      }
      for (const { file } of data.archive) list.add(file, 'original', source);
    } else {
      for (const spec of Object.values(data.sounds)) {
        for (const { file } of spec.variants) list.add(file, list.rows.get(file)?.category || 'audition', source);
      }
      for (const variants of Object.values(data.originals)) {
        for (const { file } of variants) {
          assert.equal(list.rows.get(file)?.category, 'sound', file);
          list.add(file, 'sound', source);
        }
      }
    }
  }
  // 地形展览的静帧、无声视频和历史校样共用一张数据表。仅读取仓内固定脚本生成的路径。
  const exhibit = 'tools/terrain-exhibit-data.js';
  const scenes = vm.runInNewContext(disk.read(exhibit) + '\nEXHIBIT.scenes', {}, { filename: exhibit, timeout: 1000 });
  for (const scene of scenes) {
    const media = [scene.poster, scene.replay?.asset, scene.archive?.poster, scene.archive?.asset];
    for (const file of media.filter(Boolean)) list.add('tools/' + file, videoExt.test(file) ? 'video' : 'exhibit', exhibit);
  }
  // 旧版落选的十个短音只作历史对照。明确列出，目录里出现其他媒体仍须人工复核。
  for (const key of ['cannon-a', 'cannon-b', 'fire-a', 'fire-b', 'fire-hit-a', 'fire-hit-b',
    'steam-a', 'steam-b', 'steam-hit-a', 'steam-hit-c']) {
    list.add('tools/audio-compare/' + key + '.wav', 'compare', 'audio/LICENSES.md');
  }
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
  const folders = ['audio', 'assets', 'img', 'modding/examples',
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
