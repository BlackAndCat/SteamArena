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
const catalog = read('sfx'), { sounds, impulses } = catalog;
assert(!('originals' in catalog), '不能恢复双路试听清单');
const { tracks, pools, pins, events } = read('music');
const { SA } = loadGame();

// 本机参考库只提供动作名，不要求安装，亦不允许混入可分发候选。两条旧反射响应不能占用播放声部。
for (const item of matrix.assets) {
  if (item.key in impulses) {
    assert.match(item.key, /^trial\.(yard|stand)\.space$/);
    assert.deepEqual(impulses[item.key], item.files);
    assert(!sounds[item.key]);
  } else {
    assert(sounds[item.key], item.key);
    // 原生媒体仍有兼容入口。检查原件存在且随包，不能再依赖已经撤下的试听对照表。
    if (item.shipped) assert.deepEqual(item.missing, [], item.key);
  }
}
for (const { dir, files } of matrix.packs)
  for (const id of Object.keys(files)) assert(sounds['mod.' + dir + '.' + id], dir + '/' + id);
const required = {
  focus: 'blast.stop blast.exit blast.shield spider.blast ordnance.heavy ordnance.medium ordnance.mortar blast.near blast.middle blast.far',
  feedback: 'shell.mob quad.break crew.out crew.repair crew.pin crew.recall crew.back convoy.order convoy.merge fragment.split pot.rim jet.open jet.close ice.crack ice.collapse splash.column splash.sink cover.crate cover.glass cover.rail cover.masonry',
  crowd: 'quad.step quad.load quad.slide quad.rock quad.reset jet.flow jet.ground spider.debris mob.land mob.water pot.land pot.contact pod.land ice.shard splash.entry',
  ui: 'rewardChime workshop.meow',
};
for (const [bus, text] of Object.entries(required))
  for (const id of text.split(' ')) assert.equal(sounds[id]?.bus, bus, id);
// 已批样本沿用生产时文件名。逐件核对三条轮换、交接总线和固定增益，缺一件也不能放行。
const { cues: mobCues, alternatives } = read('mob-sources');
const approved = Object.entries(sounds).filter(([, spec]) => spec.variants.some(v => v.file.includes('/sfx/review-')));
assert.equal(approved.length, 70);
assert.equal(approved.flatMap(([, spec]) => spec.variants).length, 89);
for (const [key, { bus, variants }] of approved) {
  const mob = key.startsWith('mob.'), id = key.slice(4);
  assert.equal(variants.length, mob && !alternatives[id] ? 1 : 2, key);
  for (const [i, v] of variants.entries()) {
    assert.equal(v.file, 'tools/audio-orchestra/sfx/review-' + key.replace('.', '-') + '-' + i + '.wav');
    assert(!v.auditionOnly && v.gainDb === 0, v.file);
    if (mob) assert.equal(mobCues[i ? alternatives[id] : id].bus, bus, key);
  }
}
for (const [id, sound] of Object.entries(sounds)) {
  if (/^(war\.)?ui\./.test(id)) assert.equal(sound.bus, 'ui', id);
  assert(['focus', 'feedback', 'ui', 'crowd', 'ambience'].includes(sound.bus), id);
  assert(sound.variants.length, id);
  for (const v of sound.variants) assert([v.lufs, v.dbtp, v.gainDb].every(Number.isFinite), id);
}

// 直接从原件目录和战役、支线、突围配置取得名字。档案不得进入曲池，短曲只能按事件播放。
const files = fs.readdirSync(path.join(root, 'audio/music'));
const originals = files.filter(name => name.endsWith('.mp3')).map(name => name.slice(0, -4));
const cues = files.filter(name => /^cue-.*\.wav$/.test(name)).map(name => 'cue.' + name.slice(4, -4));
const byId = new Map(tracks.map(t => [t.id, t]));
const group = key => tracks.filter(t => t.group === key).map(t => t.id);
assert.equal(byId.size, tracks.length);
assert.equal(originals.length, 13);
assert.equal(group('lyria4').length, 10);
assert.equal(cues.length, 12);
assert.equal(Object.keys(pools).length, 188);
const lengths = group => tracks.filter(t => t.group === group).reduce((n, t) => n + t.parts.length, 0);
assert.equal(lengths('legacy'), 81);
assert.equal(lengths('lyria4'), 40);
assert.equal(tracks.length, 35 + group('music').length);
for (const row of require('./audio-orchestra/replays.json')) assert.equal(row.track, pools['gauntlet:' + row.terrain][0]);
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
  assert(ids.length >= 3, key);
  assert.equal(new Set(ids).size, ids.length, key);
  for (const id of ids) {
    const track = byId.get(id);
    assert(track?.bus === 'music' && ['legacy', 'lyria4', 'music'].includes(track.group) && track.scenes.includes(key), key + '/' + id);
  }
}
for (const [key, id] of Object.entries(pins)) assert.equal(pools[key.replace(/\.first$/, '')][0], id, key);
// 每首获选曲都应有首选场景。新稿先作为轮换备选听评，无需挤掉现役首选。
const primaries = new Set(Object.values(pools).map(ids => ids[0]));
for (const id of [...group('legacy'), ...group('lyria4')]) assert(primaries.has(id), id);
const reachable = new Set(Object.values(pools).flat());
for (const track of tracks.filter(t => t.bus === 'music')) {
  assert(reachable.has(track.id), track.id);
  const scenes = Object.keys(pools).filter(k => pools[k].includes(track.id));
  assert(scenes.length >= 2, track.id);
  assert.deepEqual(track.scenes, scenes, track.id);
}
for (const prefix of ['stage.', 'martha.', 'garden.', 'deep.', 'gauntlet:', 'pressure:', 'honor:', 'tournament:']) {
  const firsts = Object.entries(pools).filter(([k]) => k.startsWith(prefix)).map(([, v]) => v[0]);
  assert(firsts.length && firsts.every((t, i) => !i || firsts[i - 1] !== t), prefix);
}

// 拒绝上级目录、转义路径、外链、未切长曲和孤立文件。两组已选分片由正式游戏和试听台共用。
const headers = read('headers');
const clips = [...Object.values(sounds).flatMap(s => s.variants), ...tracks.flatMap(t => t.parts)];
const used = new Set();
for (const { file, duration } of clips) {
  assert(/^(audio\/|tools\/audio-orchestra\/|modding\/examples\/).+\.(wav|ogg|opus)$/.test(file), file);
  assert(!/[\\:?#%]|\/\/|\.\.|generated\/war\//.test(file) && 0 < duration && duration < 30, file);
  assert(fs.statSync(path.join(root, file)).isFile(), file);
  assert(headers[file] && Math.abs(headers[file].seconds - duration) < .001, file);
  used.add(file);
}
for (const dir of ['sfx', 'music']) {
  const prefix = 'tools/audio-orchestra/' + dir + '/';
  for (const name of fs.readdirSync(path.join(root, prefix))) assert(used.has(prefix + name), name);
}
require('./release-media-audit').audit().then(({ issues, whitelist }) => {
  assert.deepEqual(issues, []);
  const shipped = new Set(whitelist);
  for (const item of matrix.assets) for (const file of item.files)
    assert.equal(shipped.has(file), item.shipped, item.key + ' ' + file);
  for (const [, spec] of approved) for (const part of spec.variants) assert(shipped.has(part.file), part.file);
  console.log(JSON.stringify({ sounds: Object.keys(sounds).length, tracks: tracks.length, pools: Object.keys(pools).length,
    assets: used.size, protected: originals.length + group('lyria4').length, actions: matrix.rows.length, reachable: reachable.size }));
});
