// 原件只读。缺件、拒权和损坏都在进程内模拟，不能临时改名或覆写仓内图片、音频来造反例。
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { inventory, relativePath } = require('./media-inventory');
const { audit } = require('./release-media-audit');
const root = path.resolve(__dirname, '..');

function pathCases() {
  const disk = inventory(root);
  const track = 'audio/music/Brass & Ragtime.mp3';
  assert.equal(relativePath('audio/music/Brass%20%26%20Ragtime.mp3?v=1#music'), track);
  assert.equal(disk.inspect(track), disk.inspect('audio/music/Brass%20%26%20Ragtime.mp3'));
  for (const name of ['../img/test.png', 'audio/%2e%2E/t.wav', 'modding/examples/aurora/../swarm/a.png',
    'audio%5ct.wav', 'audio%2ft.wav', 'audio/%252f.wav', 'audio/:stream', 'audio/bad%00.wav', 'audio//t.wav']) {
    assert.throws(() => disk.inspect(name), { code: 'unsafe' }, name);
  }
  for (const name of ['//media.invalid/a.png', 'https://media.invalid/a.png', 'C:/assets/i.png', '/assets/i.png']) {
    assert.throws(() => disk.inspect(name), { code: 'external' }, name);
  }
  for (const name of ['Audio/boom-0.wav', 'tools/audio-orchestra/Music/lyria4-02-04.ogg',
    'modding/examples/Aurora/textures/bloom.png', 'assets/royal-wax-seal.PNG']) {
    assert.throws(() => disk.inspect(name), { code: 'case' }, name);
  }
}

function fileCases() {
  const target = 'tools/audio-orchestra/music/lyria4-02-04.ogg';
  const parts = target.split('/');
  for (let count = 1; count <= parts.length; count++) {
    const suspect = path.resolve(root, ...parts.slice(0, count));
    const io = {
      readdirSync: fs.readdirSync,
      lstatSync(file) {
        if (file === suspect) return { isSymbolicLink: () => true };
        return fs.lstatSync(file);
      },
      openSync() { assert.fail('链接或拒权目录不能被打开'); },
    };
    assert.throws(() => inventory(root, io).inspect(target), { code: 'link' });
    io.lstatSync = file => {
      if (file === suspect) throw Object.assign(new Error('拒绝访问'), { code: 'EACCES' });
      return fs.lstatSync(file);
    };
    assert.throws(() => inventory(root, io).inspect(target), { code: 'EACCES' });
  }

  const broken = inventory(root, {
    readdirSync: fs.readdirSync, lstatSync: fs.lstatSync,
    openSync: fs.openSync, closeSync: fs.closeSync,
    readSync(handle, data) {
      data.fill(0);
      return data.length;
    },
  });
  for (const file of ['audio/boom-0.wav', 'audio/music/Clockwork Tea.mp3', target,
    'assets/crest-lv5.png', 'modding/examples/ironworks/textures/metal.webp']) {
    assert.throws(() => broken.inspect(file), { code: 'broken' });
  }
}

/** 只改磁盘桩返回的源码。内联和外链中的注释都不能产生媒体或入口，真实缺件仍要逐个报出。 */
async function sourceCases(snapshot, clean) {
  const append = new Map([
    ['index.html', [
      '<!-- <img src="assets/comment.png"> <script src="js/comment.js"></script> -->',
      '<style>/* url(assets/comment.png) */</style>',
      '<script>// "assets/comment.png"\n</script>',
      '<script>const demo = \'<link href="css/comment.css">\';</script>',
    ]],
    ['js/state.js', [
      "// 'assets/comment.png'",
      "/* first line\n'assets/comment.png' */",
      "const endpoint = 'https://media.invalid/'; // 'assets/comment.png'",
    ]],
    ['css/style.css', ["/* url(../assets/comment.png) */"]],
  ]);
  const disk = {
    ...snapshot,
    read(file) {
      const text = snapshot.read(file);
      return append.has(file) ? text + '\n' + append.get(file).join('\n') : text;
    },
  };
  assert.deepEqual(await audit(disk), clean);

  // 同行含双斜杠、转义和查询参数时，行尾真引用不能被吞掉。
  append.get('js/state.js').push(
    "const url = 'https://media.invalid/'; const cover = 'assets/js.png?v=//';",
    "const part = `//`; /* skip */ const page = 'assets/second.png';",
    "const pattern = /https?:\\/\\//; const img = 'assets/escaped.png';"
  );
  append.get('index.html').push(
    '<img src="assets/html.png">',
    '<script>/* comment */ const file = "assets/inline.png";</script>',
    '<style>body { background: url(assets/embedded.png) }</style>'
  );
  append.get('css/style.css').push(
    ".a { background: url( ../assets/css.png ) }",
    '.b { background: url("../assets/quoted.png?v=//") }'
  );
  const report = await audit(disk);
  const expected = ['css', 'embedded', 'escaped', 'html', 'inline', 'js', 'quoted', 'second'];
  assert.deepEqual(report.issues.map(row => row.file), expected.map(name => 'assets/' + name + '.png'));
  assert(report.issues.every(row => row.code === 'missing'));
  assert.deepEqual(report.whitelist, []);
  const line = disk.read('js/state.js').split('\n').length;
  const escaped = report.files.find(row => row.file === 'assets/escaped.png');
  assert.deepEqual(escaped.sources, ['js/state.js:' + line]);
}

async function check() {
  pathCases();
  fileCases();
  const disk = inventory(root);
  const report = await audit(disk);
  const { summary, whitelist, files, issues } = report;
  assert.deepEqual(issues, []);
  assert.equal(new Set(whitelist).size, whitelist.length);
  assert.equal(whitelist.length, summary.release.count);
  assert.equal(summary.release.bytes, summary.releaseAudio.bytes + summary.releaseImages.bytes);
  assert.equal(summary.probe.stages, 34);
  assert.equal(summary.probe.terrain, 23);
  assert.equal(summary.probe.workshop, 7);
  assert.equal(summary.probe.seven, 534);
  assert.equal(summary.probe.requested + summary.registeredOnly.count, summary.releaseAudio.count);
  const records = new Map(files.map(item => [item.file, item]));
  assert.equal(records.size, files.length);
  assert.equal(summary.release.bytes + summary.developmentAndOriginals.bytes +
    summary.optionalExamples.bytes + summary.localOnly.bytes, summary.all.bytes);
  for (const record of files) {
    if (!record.bytes) assert.equal(record.category, 'preview');
    assert(record.sources.length > 0);
  }
  for (const file of ['audio/boom-3.wav', 'audio/jet-fire-hit-0.wav', 'audio/music/cue-champion.wav',
    'tools/audio-orchestra/music/lyria4-02-04.ogg', 'tools/audio-orchestra/music/legacy-05-01.ogg', 'assets/crest-lv5.png',
    'tools/audio-orchestra/sfx/blast-exit-0.wav', 'tools/audio-orchestra/sfx/workshop-meow-0.wav',
    'tools/audio-orchestra/sfx/terrain-amb-ice-0.wav']) {
    assert(whitelist.includes(file), file);
  }
  // 逐件放行获选的 Ogg 和 WAV，排除原件、未选稿和仅供工坊示例使用的五件。
  const samples = ['audio/music/Brass & Ragtime.mp3', 'audio/music/mechanical-waltz.wav',
    ...['ironworks-flight', 'rivetstorm-thunder', 'rivetstorm-breach', 'rivetstorm-lance', 'swarm-piston']
      .map(key => 'tools/audio-orchestra/sfx/mod-' + key + '-0.wav')];
  for (const file of samples) assert(!whitelist.includes(file) && records.has(file), file);
  const shared = records.get('tools/audio-orchestra/music/legacy-03-01.ogg');
  assert(shared.sources.some(ref => ref.startsWith('js/main.js')));
  assert(shared.sources.some(ref => ref.startsWith('js/battle-audio.js')));
  assert.equal(summary.probe.tracks, 23);
  assert.equal(summary.groups.track.count, 121);
  assert.equal(summary.groups.cue.count, 12);
  assert(whitelist.every(file => !/generated|opening-comic|modding|artifacts|^audio\/(workshop-meow|terrain-amb)|\.mp3$/.test(file)));
  const routed = whitelist.filter(file => file.startsWith('tools/audio-orchestra/sfx/'));
  assert.equal(routed.length, 303);
  // 第二十一批沿用获选时的文件名。每件都须经游玩加载器请求，不能只靠目录登记入包。
  const approved = routed.filter(file => file.startsWith('tools/audio-orchestra/sfx/review-'));
  assert.equal(approved.length, 89);
  for (const file of approved) assert(records.get(file).requested, file);
  for (const file of routed) assert(records.get(file).sources.some(ref => ref.startsWith('tools/audio-orchestra/sfx.json ')), file);
  assert(whitelist.every(file => !file.startsWith('tools/') ||
    /^tools\/audio-orchestra\/(music\/(legacy|lyria4)-\d\d-\d\d\.ogg|sfx\/(?!mod-)[A-Za-z0-9-]+-\d+\.wav)$/.test(file)));
  assert(!whitelist.some(file => file.endsWith('.wave')));
  for (const id of ['aurora', 'swarm']) {
    assert.equal(records.get('modding/examples/' + id + '/textures/bloom.png').category, 'examples');
  }
  // 模拟一份干净检出。本机音源可以整组缺席，不能影响正式包和工具侧既有的缺件检查。
  const snapshot = {
    ...disk,
    inspect(file) {
      const row = records.get(file);
      if (!row || row.category === 'preview') throw Object.assign(new Error(file), { code: 'missing' });
      return row.bytes;
    },
  };
  const clean = await audit(snapshot);
  assert.deepEqual(clean.issues, []);
  assert.deepEqual(clean.whitelist, whitelist);
  assert.equal(clean.summary.localOnly.count, 0);
  await sourceCases(snapshot, clean);
  // 复用仅示例持有的实物，模拟给已选键追加变体、新建键和短曲。主动预载所有键仍须只取获选音。
  const staged = await audit({
    ...snapshot,
    read(file) {
      const raw = snapshot.read(file);
      if (!/^tools\/audio-orchestra\/(sfx|music)\.json$/.test(file)) return raw;
      const data = JSON.parse(raw);
      const part = { file: samples[2], duration: 1, gainDb: 0, auditionOnly: true };
      if (data.sounds) {
        data.sounds['cannon.fire'].variants.unshift(part);
        data.sounds['probe.pending'] = { bus: 'focus', variants: [part] };
      } else {
        data.tracks.push({ id: 'cue.pending', bus: 'stinger', gainDb: 0, auditionOnly: true, parts: [part] });
      }
      return JSON.stringify(data);
    },
  });
  assert.deepEqual(staged.issues, []);
  assert.deepEqual(staged.whitelist, whitelist);
  assert.deepEqual(staged.summary.probe, clean.summary.probe);
  const missing = [...samples, 'audio/boom-3.wav', 'tools/audio-orchestra/sfx/blast-exit-0.wav',
    'tools/audio-orchestra/music/lyria4-02-04.ogg', 'assets/crest-lv5.png',
    'modding/examples/aurora/textures/bloom.png', 'tools/audio-orchestra/music/legacy-13-09.ogg',
    'tools/audio-orchestra/sfx/review-ordnance-heavy-1.wav', 'tools/audio-orchestra/sfx/review-mob-pot-breach-0.wav'];
  const broken = await audit({
    ...snapshot,
    inspect(file) {
      if (missing.includes(file)) throw Object.assign(new Error(file), { code: 'missing' });
      return snapshot.inspect(file);
    },
  });
  assert.deepEqual(broken.issues.map(row => row.file).sort(), missing.sort());
  assert.deepEqual(broken.whitelist, []);
  console.log(JSON.stringify({ release: summary.release, probe: summary.probe, missing: missing.length }));
}

check().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
