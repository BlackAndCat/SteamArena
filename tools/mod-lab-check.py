"""无扬声器的实战浏览器回归。逐步运行正式战斗和画笔，核对解码、出膛、弹着、卸载及存档隔离。"""
import argparse
import base64
import json
import pathlib
import time

from browser_probe import ROOT, laboratory, evaluate, wait_for_lab

PROBE = r"""
window.audit = { errors: [], frames: [], paints: 0, voices: [], stops: 0 };
window.addEventListener('error', e => audit.errors.push(e.error?.stack || e.message || e.target.src), true);
window.addEventListener('unhandledrejection', e => audit.errors.push(String(e.reason)));
console.warn = (...values) => audit.errors.push(values.map(x => x?.stack || JSON.stringify(x)).join(' '));
localStorage.setItem('steam_arena_save_v4', 'probe');
const drawImage = CanvasRenderingContext2D.prototype.drawImage;
CanvasRenderingContext2D.prototype.drawImage = function(image, ...args) {
  if (image instanceof ImageBitmap) {
    if (image.width === 192) audit.frames.push(args[0] / 24);
    if (image.width === 48) audit.paints++;
  }
  return drawImage.call(this, image, ...args);
};
const start = AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start = function(...args) {
  audit.voices.push({loop: this.loop, duration: this.buffer.duration});
  return start.apply(this, args);
};
const stop = AudioBufferSourceNode.prototype.stop;
AudioBufferSourceNode.prototype.stop = function(...args) {
  if (this.loop) audit.stops++;
  return stop.apply(this, args);
};
"""


def capture(client, endpoint, out):
    client.call('Page.enable')
    client.call('Page.addScriptToEvaluateOnNewDocument', {'source': PROBE})
    client.call('Emulation.setDeviceMetricsOverride', {
        'width': 1280, 'height': 720, 'deviceScaleFactor': 1, 'mobile': False,
    })
    client.call('Page.navigate', {'url': endpoint + '/tools/mod-lab.html'})
    wait_for_lab(client, 'ModLab')
    evaluate(client, 'window.ModLab.ready')
    assert not evaluate(client, 'audit.errors'), evaluate(client, 'audit.errors')
    assert evaluate(client, '!!ModLab.current && !SA.S && !document.body.innerText.trim()')

    def save(name):
        if out:
            out.mkdir(exist_ok=True, parents=True)
            image = client.call('Page.captureScreenshot', {'format': 'png'})['data']
            (out / (name + '.png')).write_bytes(base64.b64decode(image))

    save('start')
    samples = set()
    for _ in range(400):
        frame = evaluate(client, '''(() => {
          const p = ModLab.current;
          p.step();
          p.draw();
          return {flight: audit.frames.length > 0, impact: p.hitStop > 0, done: p.done};
        })()''')
        for key in ('flight', 'impact'):
            if frame[key] and key not in samples:
                save(key)
                samples.add(key)
        if frame['done']:
            break
    report = evaluate(client, '''({
      winner: ModLab.current.result?.winner, time: ModLab.current.result?.t,
      frames: [...new Set(audit.frames)], paints: audit.paints, sounds: audit.voices.length,
      loops: audit.voices.filter(v => v.loop).length, stops: audit.stops, errors: audit.errors,
      save: localStorage.getItem('steam_arena_save_v4')
    })''')
    print(json.dumps(report, ensure_ascii=False), flush=True)
    assert samples == {'flight', 'impact'} and report['winner']
    assert sorted(report['frames']) == list(range(8)) and report['paints'] > 10
    assert report['sounds'] > report['loops'] > 0 and report['stops'] == report['loops']
    assert report['save'] == 'probe' and not report['errors']
    verify_isolation(client)
    verify_projection(client)
    verify_expedition(client, save)
    verify_selection(client)
    verify_fragments(client, endpoint, save)


def verify_fragments(client, endpoint, save):
    """原速逐步捕捉首轮分裂。分别核对仍在飞的弹身、同一步弹着及余像数量。"""
    client.call('Page.navigate', {'url': endpoint + '/tools/mod-lab.html?pack=rivetstorm&stage=duel&player=bastion'})
    wait_for_lab(client, 'ModLab')
    evaluate(client, 'ModLab.ready')
    result = evaluate(client, r"""
    (() => {
      const p = ModLab.current, b = p.state;
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      let marks = [], mother = false;
      CanvasRenderingContext2D.prototype.drawImage = function(img, ...a) {
        if (img.width === 256 && img.height === 16) mother = true;
        if (img.width === 84 && img.height === 8 && a.length === 8) marks.push(a[7]);
        return draw.call(this, img, ...a);
      };
      for (let frame = 1; frame <= 300; frame++) {
        p.step();
        marks = [];
        p.draw();
        const launched = b.presentation.filter(e => e.type === 'launch' && e.shot.fragment);
        if (!launched.length) continue;
        const contacts = b.presentation.filter(e => e.type === 'impact' && !e.through && e.shot.fragment);
        return { frame, mother, launched: launched.length, landed: contacts.length,
          moving: marks.filter(h => h === 8).length, residual: marks.filter(h => h === 16).length,
          directions: new Set(launched.map(e => Math.atan2(e.shot.vy, e.shot.vx))).size };
      }
    })()""")
    assert result and result['mother'] and result['directions'] == result['launched'] == 7, result
    assert result['landed'] == result['residual'] > 0, result
    assert result['moving'] + result['residual'] == 7, result
    assert not evaluate(client, 'audit.errors')
    save('rivetstorm')
    print(json.dumps(result, ensure_ascii=False), flush=True)


def verify_projection(client):
    """拿正式起步车换一门 16×1 的长炮。核对朝向、实际像素、混合两端和复用画布的原点。"""
    report = evaluate(client, r"""
    (async () => {
      const data = await (await fetch('../modding/examples/brassworks/mod.json')).json();
      const scout = data.blueprints[0];
      const gun = { row: 7, col: 0, part: 'longbarrel' };
      const hull = {
        id: 'carrier',
        cells: [
          gun,
          { row: 8, col: 5, part: 'boiler' },
          { row: 8, col: 7, part: 'cockpit_pair' },
          { row: 8, col: 8, part: 'boiler' },
          { row: 8, col: 10, part: 'water' },
          ...[4, 6, 8, 10].map(col => ({ row: 10, col, part: 'track' })),
        ],
      };
      const pack = {
        formatVersion: 1, id: 'wide', version: '1.0.0',
        parts: [{ id: gun.part, template: 'cannon_s', stats: { width: 16, height: 1 } }],
        blueprints: [hull, scout],
        enemies: [{ ...data.enemies[0], blueprint: scout.id }],
        stages: [data.stages[0]],
      };
      const screen = document.createElement('canvas');
      screen.width = 1200;
      screen.height = 600;
      const pen = screen.getContext('2d', { willReadFrequently: true });
      pen.translate(600, 450);
      const frames = [];
      const normal = [];
      for (const facing of [1, -1]) {
        gun.facing = facing;
        const issues = await ModLab.load({ manifest: JSON.stringify(pack), files: {} });
        if (issues.length) throw Error(JSON.stringify(issues));
        const { p, e } = ModLab.current.state;
        const weapon = p.weapons[0];
        p.elev[weapon.key] = 0;
        const canvas = SA.SPR.renderVehicle(p.v, { key: 'wide', elev: p.elev });
        const reach = SA.barrelLength(weapon.m, 0);
        for (const progress of [0, 0.01, 0.03, 0.05, 0.5, 0.95, 0.97, 0.99, 1]) {
          pen.clearRect(-600, -450, screen.width, screen.height);
          const frame = SA.TurnView.draw(pen, p, { pivotX: 220, time: 0, progress, fromFacing: 1, canvas });
          const pixels = pen.getImageData(0, 0, screen.width, screen.height).data;
          let left = Infinity;
          let right = -Infinity;
          for (let alpha = 3; alpha < pixels.length; alpha += 4) {
            if (pixels[alpha] < 12) continue;
            const x = Math.floor(alpha / 4) % screen.width - 600;
            left = Math.min(left, x);
            right = Math.max(right, x);
          }
          frames.push({ facing, progress, left, right, reach, inside: frame.inside });
        }
        const view = SA.SPR.renderVehicle(e.v, { key: 'wide' });
        normal.push({ width: view.width, height: view.height, x: view.originX, y: view.originY });
      }
      return { frames, normal, errors: audit.errors };
    })()
    """)
    assert not report['errors'] and len(report['frames']) == 18, report
    for frame in report['frames']:
        assert frame['inside'] and frame['left'] < 0 < frame['right'], frame
        assert frame['reach'] == 384, frame
        if frame['progress'] == .5:
            assert frame['right'] - frame['left'] < 120, frame
        else:
            facing = frame['facing'] if frame['progress'] < .5 else -frame['facing']
            end = frame['right'] if facing == 1 else -frame['left']
            assert end >= frame['reach'] - 2, frame
    assert report['normal'] == [{'width': 440, 'height': 302, 'x': 0, 'y': 0}] * 2, report['normal']
    print('正反装长炮 18 帧实际投影与普通车画布复用通过', flush=True)


def verify_expedition(client, capture_frame):
    """首关替换成官方示例的突围签，画面和纯规则逐字段对照，不能借用主存档或赛程。"""
    client.sock.settimeout(90)
    diagnostics = evaluate(client, r"""
    (async () => {
      const folder = '../modding/examples/brassworks/';
      const data = await (await fetch(folder + 'mod.json')).json();
      const bands = await (await fetch(folder + 'textures/bands.json')).text();
      data.stages.reverse();
      const source = { manifest: JSON.stringify(data), files: { 'textures/bands.json': bands } };
      const session = SA.ModRuntime.mount([source]);
      try {
        audit.expected = session.simulate({ packId: 'brassworks', stageId: 'advance', playerId: 'scout' });
        audit.steps = 0;
        audit.peak = 0;
        return await ModLab.load(source);
      } finally {
        await session.dispose();
      }
    })()
    """)
    assert not diagnostics, (diagnostics, evaluate(client, 'audit.errors'))
    acts = set()
    # 每个固定步都消费画面事件，隔几步提交一帧。按幕取证，主车提前阵亡时保留真实结局。
    for _ in range(100):
        frame = evaluate(client, r"""(() => {
          const player = ModLab.current;
          for (let step = 0; step < 100 && !player.done; step++) {
            player.step();
            audit.steps++;
            audit.peak = Math.max(audit.peak, player.state.mobs.length);
            if (audit.steps % 6 === 0 || player.done) player.draw();
          }
          return { done: player.done, failed: player.failed, act: player.state.gauntlet.act, errors: audit.errors };
        })()""")
        assert not frame['failed'] and not frame['errors'], frame
        if frame['act'] not in acts:
            acts.add(frame['act'])
            capture_frame('advance-' + str(frame['act']))
        if frame['done']:
            break
    result = evaluate(client, r"""({
      winner: ModLab.current.result?.winner, completed: ModLab.current.result?.completed,
      same: JSON.stringify(audit.expected) === JSON.stringify(ModLab.current.result),
      time: ModLab.current.result?.t, steps: audit.steps, peak: audit.peak,
      isolated: !SA.S && !SA.Camp && localStorage.getItem('steam_arena_save_v4') === 'probe'
    })""")
    assert result.get('winner') in ('p', 'e') and result['completed'] and result['peak'] > 0, result
    assert result['same'] and result['isolated'], result
    print(json.dumps({'advance': result, 'acts': sorted(acts)}, ensure_ascii=False), flush=True)


def verify_isolation(client):
    """正式装载器完整解码后才判同名冲突。检查真实媒体坏包、浏览器同种子战报及目录逃逸。"""
    result = evaluate(client, r"""
    (async () => {
      const source = { manifest: await (await fetch('../modding/examples/ironworks/mod.json')).text(), files: {} };
      const data = JSON.parse(source.manifest);
      for (const entry of [...data.textures, ...data.sounds]) {
        const files = await fetch('../modding/examples/ironworks/' + entry.file);
        source.files[entry.file] = new Uint8Array(await files.arrayBuffer());
      }
      const options = { audioContext: new OfflineAudioContext(1, 1, 48000) };
      const file = 'textures/metal.webp';
      const damaged = source.files[file].slice();
      damaged.fill(255, 25);
      const invalid = { manifest: source.manifest, files: { ...source.files, [file]: damaged } };
      const accepted = ModLab.current;
      const rejected = await ModLab.load(invalid, { audio: options.audioContext });
      const kept = accepted === ModLab.current;
      const batch = await SA.ModRuntime.prepare([invalid, source], options);
      const compare = batch.simulate({ packId: data.id, stageId: 'duel', playerId: 'anvil' });
      const sameReport = JSON.stringify(compare) === JSON.stringify(accepted.result);
      const conflict = await SA.ModRuntime.prepare([source, source], options);
      const stats = {
        rejected: rejected[0], kept, sameReport,
        available: batch.packs.map(pack => pack.id), sourceIndex: batch.diagnostics[0]?.sourceIndex,
        duplicates: conflict.diagnostics.map(error => error.path), conflictCount: conflict.packs.length,
      };
      await batch.dispose();
      await conflict.dispose();

      // 越界句柄连枚举机会都不能取得。故意让目录 resolve 失败，确认不会访问其中的文件。
      let read = false;
      const escaped = { kind: 'directory', async *entries() { read = true; } };
      const directory = {
        kind: 'directory',
        getFileHandle: async () => ({ kind: 'file', getFile: async () => new File([source.manifest], 'mod.json') }),
        resolve: async handle => handle === escaped ? null : ['mod.json'],
        async *entries() { yield ['textures', escaped]; },
      };
      try { await ModLab.readDirectory(directory); }
      catch (error) { stats.refused = !read && error.diagnostic?.file === 'textures'; }
      return stats;
    })()
    """)
    assert result['kept'] and result['sameReport'] and result['refused'], result
    assert result['available'] == ['ironworks'] and result['sourceIndex'] == 0, result
    assert result['duplicates'] == ['$.id', '$.id'] and result['conflictCount'] == 0, result
    error = result['rejected']
    assert error['mod'] == 'ironworks' and error['file'] == 'textures/metal.webp', error
    assert error['declaredAt'] == '$.textures[1].file', error
    assert all(error[key] for key in ('path', 'reason', 'expected')), error
    print(json.dumps(result, ensure_ascii=False), flush=True)


def verify_selection(client):
    """让拖入的小包抢先完成。旧读取、离页和重复点击都不能夺走新选择或留下循环声。"""
    def wait(condition):
        for _ in range(160):
            if evaluate(client, condition):
                return
            time.sleep(0.05)
        raise AssertionError((condition, evaluate(client, 'audit.errors')))

    def drop(name):
        directory = ROOT / 'modding/examples' / name
        data = {'items': [], 'files': [str(directory.resolve())], 'dragOperationsMask': 1}
        for kind in ('dragEnter', 'dragOver', 'drop'):
            client.call('Input.dispatchDragEvent', {'type': kind, 'x': 600, 'y': 360, 'data': data})

    def click():
        for kind in ('mousePressed', 'mouseReleased'):
            client.call('Input.dispatchMouseEvent', {
                'type': kind, 'x': 640, 'y': 350, 'button': 'left', 'clickCount': 1,
            })

    evaluate(client, r"""(() => {
      const read = FileSystemFileHandle.prototype.getFile;
      FileSystemFileHandle.prototype.getFile = async function() {
        if (this.name === 'shot.png') {
          await new Promise(resolve => audit.release = resolve);
          audit.release = null;
          audit.finished = true;
        }
        return read.call(this);
      };
    })()""")
    # 上一轮突围的主炮也是 mg_s，终局时间也大于零。必须等新普通局真正接管后再放行慢包。
    evaluate(client, 'audit.before = ModLab.current; true')
    drop('ironworks')
    wait('!!audit.release')
    drop('brassworks')
    wait("""ModLab.current && ModLab.current !== audit.before && !ModLab.current.done &&
      !ModLab.current.state.gauntlet && ModLab.current.state.p.weapons[0].cell.id === 'mg_s' &&
      ModLab.current.state.t > 0""")
    evaluate(client, 'audit.latest = ModLab.current; audit.release()')
    wait('audit.finished && ModLab.current.state.t > 0.4')
    assert evaluate(client, 'audit.latest === ModLab.current')
    evaluate(client, "dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))")
    assert evaluate(client, '!ModLab.current')
    click()
    wait('ModLab.current?.state.t > 0.6')
    evaluate(client, 'audit.replay = ModLab.current; true')
    click()
    wait('ModLab.current && ModLab.current !== audit.replay && ModLab.current.state.t > 0.5')
    drop('ironworks')
    wait('!!audit.release')
    evaluate(client, "dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); audit.release()")
    wait('!audit.release')
    time.sleep(0.4)
    assert evaluate(client, '!ModLab.current && audit.stops === audit.voices.filter(voice => voice.loop).length')
    assert evaluate(client, "localStorage.getItem('steam_arena_save_v4') === 'probe'")
    assert not evaluate(client, 'audit.errors'), evaluate(client, 'audit.errors')
    print('换包、坏包回退、重播、离页及声音回收通过', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=pathlib.Path)
    args = parser.parse_args()
    with laboratory() as session:
        capture(*session, args.out)
