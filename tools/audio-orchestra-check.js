// 在仓库根目录运行 node tools/audio-orchestra-check.js。只核对真实目录、键与场景关系，不读音频正文。
// 声音文件的独立解码、真峰和回放另由 tools/audio-orchestra 下的 audit.py、verify.py 检查。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { loadGame } = require('./game-runtime');
const { stages } = require('./fixed-balance');
const root = path.join(__dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, 'audio-orchestra', name + '.json'), 'utf8'));
const matrix = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, 'sound-matrix.js')], {
  cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
}));
const { sounds, impulses } = read('sfx');
const { tracks, pools, pins, events } = read('music');
const { SA } = loadGame();

// 本机参考库只提供动作名，不要求安装，亦不允许混入可分发候选。两条旧反射响应不能占用播放声部。
for (const item of matrix.assets) {
  if (item.key in impulses) {
    assert.match(item.key, /^trial\.(yard|stand)\.space$/);
    assert.deepEqual(impulses[item.key], item.files);
    assert(!sounds[item.key]);
  } else assert(sounds[item.key], item.key);
}
for (const { dir, files } of matrix.packs)
  for (const id of Object.keys(files)) assert(sounds['mod.' + dir + '.' + id], dir + '/' + id);
const required = {
  focus: 'blast.stop blast.exit blast.shield spider.blast',
  feedback: 'shell.mob quad.break crew.out crew.repair crew.pin crew.recall crew.back convoy.order convoy.merge fragment.split pot.rim jet.open jet.close',
  crowd: 'quad.step quad.load quad.slide quad.rock quad.reset jet.flow jet.ground spider.debris mob.land mob.water pot.land pot.contact pod.land',
  ui: 'rewardChime workshop.meow',
};
for (const [bus, text] of Object.entries(required))
  for (const id of text.split(' ')) assert.equal(sounds[id]?.bus, bus, id);
for (const [id, sound] of Object.entries(sounds)) {
  if (/^(war\.)?ui\./.test(id)) assert.equal(sound.bus, 'ui', id);
  assert(sound.variants.length, id);
}

// 直接从原件目录和战役、支线、突围配置取得名字。历史比稿可单独试听，不能进入场景轮换。
const files = fs.readdirSync(path.join(root, 'audio/music'));
const originals = files.filter(name => name.endsWith('.mp3')).map(name => name.slice(0, -4));
const cues = files.filter(name => /^cue-.*\.wav$/.test(name)).map(name => 'cue.' + name.slice(4, -4));
const byId = new Map(tracks.map(t => [t.id, t]));
const group = key => tracks.filter(t => t.group === key).map(t => t.id);
assert.equal(byId.size, tracks.length);
assert.equal(originals.length, 13);
assert.deepEqual(group('legacy').sort(), originals.sort());
assert.deepEqual(Object.values(events).sort(), cues.sort());
for (const id of cues) {
  assert.equal(byId.get(id)?.bus, 'stinger', id);
  assert.equal(byId.get(id).loop, null, id);
}
const routes = [
  'title', 'garage', 'arena', 'opening', 'campaign', 'boss', 'gauntlet', 'open', 'hall', 'tunnel',
  ...stages(SA).flatMap(stage => ['act.' + stage.ci, 'stage.' + stage.stageKey]),
  ...SA.SIDE_LINES.flatMap(line => line.episodes.map(ep => ep.id)),
  ...SA.Gauntlet.fields.flatMap(({ field }) => ['gauntlet:' + field, 'pressure:' + field]),
  ...matrix.maps.map(map => map.id),
];
for (const key of routes) assert(pools[key]?.length, key);
for (const [key, ids] of Object.entries(pools)) {
  assert.equal(new Set(ids).size, ids.length, key);
  for (const id of ids) {
    const track = byId.get(id);
    assert(track?.bus === 'music' && !track.group.endsWith('-lab') && track.scenes.includes(key), key + '/' + id);
  }
}
for (const [key, id] of Object.entries(pins)) assert.equal(pools[key.replace(/\.first$/, '')][0], id, key);
const reachable = new Set(routes.flatMap(key => pools[key]));
for (const id of [...originals, ...group('lyria4'), ...group('terrain')]) assert(reachable.has(id), id);
for (const id of group('lyria4'))
  assert(Object.values(pools).filter(ids => ids.includes(id)).length > 1, id);

// 同名资产只在本地开发入口引用。拒绝上级目录、转义路径、外链、未切长曲和孤立的候选文件。
const clips = [...Object.values(sounds).flatMap(s => s.variants), ...tracks.flatMap(t => t.parts)];
const used = new Set();
for (const { file, duration } of clips) {
  assert(/^(audio\/|tools\/(?:audio-orchestra|terrain-music|audio-compare)\/|modding\/examples\/).+\.(wav|ogg|opus)$/.test(file), file);
  assert(!/[\\:?#%]|\/\/|\.\.|generated\/war\//.test(file) && 0 < duration && duration < 30, file);
  assert(fs.statSync(path.join(root, file)).isFile(), file);
  used.add(file);
}
for (const dir of ['sfx', 'music']) {
  const prefix = 'tools/audio-orchestra/' + dir + '/';
  for (const name of fs.readdirSync(path.join(root, prefix))) assert(used.has(prefix + name), name);
}
console.log(JSON.stringify({ sounds: Object.keys(sounds).length, tracks: tracks.length, pools: Object.keys(pools).length,
  assets: used.size, protected: originals.length, actions: matrix.rows.length, reachable: reachable.size }));
