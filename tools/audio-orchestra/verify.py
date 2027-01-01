"""复验播放路径。复用项目临时静音 Chrome 和无缓存服务，只允许回环、短片白名单及本页资源。"""
import argparse
import base64
import json
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import unquote, urlsplit

import numpy as np
from audit import DIR, ROOT, read, resolve, save
from meter import check, db, issues, measure
sys.path.insert(0, str(ROOT/'tools'))
from browser_probe import browser, preview_server, evaluate
from serve import NoCache


def laboratory(overlay, out, method):
    """静态站点与正式预览同样处理空格及 &。不暴露工作台、配置、存档或任何写接口。"""
    headers = read(resolve(DIR+'headers.json', overlay))
    log = []
    # 深链与键盘回放在实际子目录下启动，验证相对路径，不给根路径漏请求提供回退。
    prefix = 'demo/' if method in (links, controls) else ''
    anchor = '#music' if method is links else ''
    class Assets(NoCache):
        # 一轮拆轨有数千次短片读取。只在静态验收服务复用连接，避免逐件重连挤掉同机的请求。
        protocol_version = 'HTTP/1.1'

        def do_POST(self):
            self.send_error(405)

        def translate_path(self, url):
            file = unquote(urlsplit(url).path).lstrip('/')
            if not file.startswith(prefix):
                return str(out/'.missing')
            file = file[len(prefix):]
            if file in headers or file in ('js/audio-lab.js', 'js/audio-mix.js', 'js/audio-peak.js', DIR[:-1]+'.html') or (
                    file.startswith(DIR) and file.endswith(('.js', '.json', '.css', '.html'))):
                return str(resolve(file, overlay))
            return str(out/'.missing')

        def log_request(self, code, size=None):
            log.append([unquote(urlsplit(self.path).path).lstrip('/').removeprefix(prefix), int(code)])

        def log_message(self, *args):
            pass

    out.mkdir(parents=True, exist_ok=True)
    tempfile.tempdir = str(out.resolve())
    try:
        with preview_server(Assets) as server, browser() as cdp:
            cdp.call('Page.enable')
            cdp.call('Page.addScriptToEvaluateOnNewDocument', {'source': """
              window.faults = [];
              // 正常验收不得悄悄改用压缩器。仅 smoke 里的两次主动缺载验证回退。
              const warn = console.warn;
              console.warn = (...args) => {
                if (!window.testFallback && args[0] === '音频工作线程加载失败，改用原生压缩器')
                  faults.push(String(args[1]));
                warn.apply(console, args);
              };
              addEventListener('error', e => faults.push(e.message || e.target?.src), true);
              addEventListener('unhandledrejection', e => faults.push(String(e.reason)));
            """})
            cdp.call('Page.navigate', {'url': f'http://127.0.0.1:{server.server_port}/{prefix}{DIR[:-1]}.html{anchor}'})
            for _ in range(200):
                if evaluate(cdp, '!!window.deskReady'):
                    break
                time.sleep(.05)
            check(evaluate(cdp, """deskReady.then(d => {
                window.desk = d;
                window.scenes = d.library.scenes;
                window.songs = d.library.music.tracks;
                return !!d;
            })"""), '页面未就绪')
            check(not any(f in headers for f, _ in log), '未操作即请求音频')
            check(evaluate(cdp, """scenes.length===18 && scenes.every(s=>Array.isArray(s.calls) && s.calls.length &&
                !['old','fresh','oldSongs','edits'].some(k=>k in s) && Number.isFinite(desk.library.levels[s.id])) &&
                !('originals' in desk.library.sfx) && !('side' in desk.state()) && !('compare' in desk) &&
                !document.querySelector('#old,#fresh')"""), '单版试听卡结构')
            method(cdp, out)
            if method is links:
                check(not any(f in headers for f, _ in log), '锚点定位请求了声音')
            check(not [r for r in log if r[1] != 200 or r[0].endswith('.mp3')], '请求异常')
            faults = evaluate(cdp, 'faults')
            check(not faults, faults)
    finally:
        save(out/'requests.json', log)


def render(cdp, target, raw=False, masks=None, quick=False, change=False, window=None):
    """取实际双声道浮点样本。先校验输出片头，再由 CDP 传回内存，下一次覆盖，不在磁盘存试听媒体。"""
    args = json.dumps([raw, masks, change, bool(window)])
    info = evaluate(cdp, """(async ([raw,mask,change,probe]) => {
      const row = """ + target + """, rate = Orchestra.rate;
      const duration = row.preview?.duration ?? row.duration ?? 15;
      // 接近上限的单音缩短尾窗，任何离线缓冲都必须严格短于 30 秒。
      const frames = Math.round(duration*rate);
      if (!(frames > 0 && frames < 30*rate)) throw Error('回放时限');
      const ctx = new OfflineAudioContext(2, Math.min(frames + .2*rate, 30*rate-1), rate);
      // 只在分层取证时记录循环源原生启停时刻，混响返回仍从实际图输出测量。
      const loops = [];
      if (probe) {
        const create = ctx.createBufferSource.bind(ctx);
        ctx.createBufferSource = () => {
          const node = create(), start = node.start.bind(node), stop = node.stop.bind(node);
          node.start = (...args) => { if (node.loop) loops.push(args[0]); start(...args); };
          node.stop = (...args) => { if (node.loop && args.length) loops.push(args[0]); stop(...args); };
          return node;
        };
      }
      const player = await Orchestra.build(ctx,desk.library,row,new AbortController().signal,raw);
      player.mask(mask || Orchestra.all,true);
      if (change) {
        // 浮点渲染的暂停点落在音频块边界，主动连续打断淡变，并在枪声和场地反射中途静音。
        for (const [t,lanes] of [[.54,['L1']], [.55,['L2']], [.56,Orchestra.all], [5.7,['L3','L4']],
                                 [6.8,[]], [7.3,Orchestra.all], [8,['L1','L2']], [11.1,[]], [11.6,Orchestra.all],
                                 [12.34,['UI','短曲']], [13.25,Orchestra.all]]) {
          ctx.suspend(t).then(() => {
            player.mask(lanes);
            ctx.resume();
          });
        }
      }
      try {
        const buf = await ctx.startRendering();
        window.pcm = buf; window.pcmFrames = frames;
        return {id: row.id, rate:buf.sampleRate, frames:buf.length, duration, channels:buf.numberOfChannels,
                format:'Float32', seconds:buf.duration, ...(probe ? {loops} : {})};
      } finally { player.dispose(); }
    })(""" + args + ")")
    check(info['seconds'] < 30 and info['rate'] == 48000 and info['channels'] == 2, info)
    if quick:
        return evaluate(cdp, """(() => {
          const from = Math.max(pcm.length-9000, pcmFrames);
          let peak = 0, tail = 0;
          for (let c=0;c<2;c++) {
            const x = pcm.getChannelData(c);
            for (let i=0;i<x.length;i++) {
              peak = Math.max(peak,Math.abs(x[i]));
              if (i>=from) tail = Math.max(tail,Math.abs(x[i]));
            }
          }
          return {peak,tail};
        })()""")
    channels = []
    for i in range(2):
        data = evaluate(cdp, f'new Uint8Array(pcm.getChannelData({i}).buffer).toBase64()')
        channels.append(np.frombuffer(base64.b64decode(data), dtype='<f4'))
    x = np.stack(channels, axis=1)
    check(len(x) == info['frames'], info)
    frames = round(info['rate']*info['duration'])
    check(not np.any(x[frames:]), '停止后漏声 ' + info['id'])
    if change:
        for sec in [6.8, 11.1]:
            silent = x[round((sec+.1)*48000):round((sec+.48)*48000)]
            check(not np.any(silent), [info['id'], sec, float(abs(silent).max())])
    result = dict(header=info, **measure(x[:frames], info['rate']))
    if window:
        # 取各自稳定窗，避开交叉淡变、反射和下一段起音。首末非零帧用于核查相对时序。
        a, b = (round(t*info['rate']) for t in window)
        active = np.flatnonzero(np.max(abs(x), axis=1) > 1e-6)
        check(len(active) and np.any(x[a:b]), info)
        result.update(window=window, rmsDb=db(np.sqrt(np.mean(x[a:b]**2))),
                      active=[round(float(i)/info['rate'], 5) for i in active[[0, -1]]])
    return result


def route(cdp, out):
    """逐件在原图独奏。保留 UI 与短曲侧链，L4 只让指定的乐曲或底声通过。"""
    data = {}
    card = evaluate(cdp, """(() => {
      window.menu = scenes.find(s=>s.id==='garage');
      return menu;
    })()""")
    check(card['calls'][-1] == dict(key='cue.call', f=744, delay=.1), card)
    check([(s['start'], s['end']) for s in card['songs']] == [(0, 4.2), (3, 9.7), (8.5, 13.6)], card)
    check([s['id'] for s in card['songs']] == evaluate(cdp,
          "['title','garage','arena'].map(k=>desk.library.music.pools[k][0])"), card)
    pieces = [(s['id'], [s], s['start'], s['end']) for s in card['songs']]
    pieces.extend([('war.amb.garage', [], 3, 8.5), ('war.amb.yard', [], 8.5, 12.4)])
    for (name, score, start, end), window in zip(pieces, [(1.3, 2.9), (4.3, 8.4), (9.8, 12.3),
                                                        (3.1, 8.4), (8.6, 12.3)]):
        events = [e for e in card['calls'] if not e.get('loop') or e['key'] == name or
                  (not score and e['key'] == '@stop' and e['f'] == end*60)]
        row = dict(card, songs=score, calls=events)
        m = data[name] = render(cdp, json.dumps(row), masks=['L4'], window=window)
        # 保留原曲头部休止，起音须在换曲淡入结束前到达，不能晚于稳定窗或提前结束。
        if not score:
            # W1 在 42 毫秒后真的切断源。厅堂返回最多再延续 1.03 秒，另留双限幅器延迟。
            times = m['header']['loops']
            # 持续声只能由真实切场收束，不能在游玩时预排试听时限。
            check(len(times) >= 2 and abs(times[0]-start) < .01 and
                  all(0 < t-times[0] < 30 for t in times[1:]) and
                  abs(times[-1]-times[0]-(end-start)-.042) < .001, [name, times])
        check(start <= m['active'][0] < min(window[0], start+1.2) and
              window[1] <= m['active'][1] <= end+(.1 if score else 1.1), [name, m])
        print(name, m['active'], m['rmsDb'], m['dbtp'], flush=True)
    save(out/'route.json', dict(card=card, isolated=data))


def links(cdp, out):
    """只变更锚点，不发播放手势。包括与胜负卡同名的单曲、空格、& 和误输入。"""
    check(evaluate(cdp, """(() => {
        const box=document.getElementById('music-head').getBoundingClientRect();
        return !desk.state().selected && desk.state().wall && desk.state().clock===undefined &&
          box.y>=document.querySelector('header').getBoundingClientRect().bottom && box.bottom<innerHeight;
    })()"""), '试听墙冷启动')
    results = evaluate(cdp, """(async () => {
      const report = [['music', null, true]];
      const cases = [...scenes.map(s=>[s.id,s]), ...songs.map(t=>['music/'+encodeURIComponent(t.id),t]),
        // 每个监听组抽一条原生深链，单音全量键名和逐件渲染分别由 interface、singles 核对。
        ...['blast.stop','quad.break','quad.step','ui.click','war.amb.garage','ordnance.heavy','splash.entry',
            'cover.rail','mob.pot-breach'].map(k=>['sfx/'+k,desk.library.singles.get(k)[0]]),
        ['sfx/ui.click/1',desk.library.singles.get('ui.click')[1]],
        ['sfx/mob.pot-hit/5',desk.library.singles.get('mob.pot-hit')[0]],
        ['sfx/unknown',scenes[0]],['sfx/ui.click/-1',scenes[0]],['sfx/ui.click/length',scenes[0]],
        ['%FF',scenes[0]],['music/missing',scenes[0]],['Brass%20%26%20Ragtime',desk.library.songs.get('Brass & Ragtime')]];
      for (const [hash, item] of cases) {
        await new Promise(resolve=>{
          addEventListener('hashchange',resolve,{once:true});
          location.hash=hash;
        });
        const s = desk.state();
        const current=document.querySelector('[aria-current=true]');
        if (s.selected !== item.id || s.wall !== !!item.preview || s.clock !== undefined || s.playing || s.loading ||
            s.single !== !!item.single || s.index !== item.index || current?.dataset.key !== (s.wall?'music/':s.single?'sfx/':'')+item.id)
          throw Error(hash);
        report.push([hash,s.selected,s.wall]);
      }
      return report;
    })()""")
    save(out/'links.json', results)
    print('未播放的深链接', len(results))


def calibrate(cdp, out):
    """每卡只用一个增益，经过实际限峰器复测。只保存已测过的补偿值。"""
    levels, results = {}, {}
    for i, key in enumerate(evaluate(cdp, 'scenes.map(s=>s.id)')):
        slot = f'scenes[{i}]'
        raw = render(cdp, slot, raw=True)
        gain = round(-19-raw['lufs'], 5)
        for attempt in range(3):
            evaluate(cdp, f'desk.library.levels[{json.dumps(key)}]={gain}')
            final = render(cdp, slot)
            if abs(final['lufs']+19) < .15 or attempt == 2:
                break
            gain = round(gain-19-final['lufs'], 5)
        levels[key] = gain
        results[key] = dict(raw=raw, gain=gain, final=final)
        save(out/'calibration.json', results)
        print(key, gain, final['lufs'], final['dbtp'], final['clips'], flush=True)
        check(abs(final['lufs']+19) <= .5 and not issues(final, 'mix'), results[key])
    save(out/'levels.json', levels)


def listen(cdp, out):
    """逐卡检查各组独奏、完整静音及成片，按同一目标复核卡间响度差。"""
    results = {}
    for i, key in enumerate(evaluate(cdp, 'scenes.map(s=>s.id)')):
        target = f'scenes[{i}]'
        final = render(cdp, target)
        lanes = {}
        for lane in evaluate(cdp, 'Orchestra.all'):
            lanes[lane] = render(cdp, target, masks=[lane], quick=True)
        silent = render(cdp, target, masks=[], quick=True)
        results[key] = dict(final=final, lanes=lanes, silent=silent)
        print(key, final['lufs'], final['dbtp'], {k: v['peak'] for k, v in lanes.items()}, flush=True)
        save(out/'listen.json', results)
        check(silent == dict(peak=0, tail=0), silent)
        check(not any(v['tail'] for v in lanes.values()), lanes)
        check(not issues(final, 'mix'), final)
        if evaluate(cdp, target+'.terrain !== undefined'):
            # 木箱卡全程只驾驶碰撞，没有开炮，不应凭空产生焦点轨。
            if key == 'crates':
                check(not lanes['L1']['peak'], lanes)
            check(all(lanes['L'+n]['peak'] for n in ('234' if key == 'crates' else '1234')), lanes)
        else:
            check(all(lanes[n]['peak'] for n in ['UI', '短曲', 'L4']), lanes)
    levels = [m['final']['lufs'] for m in results.values()]
    check(max(levels)-min(levels) <= .5, levels)


def wall(cdp, out):
    """逐首取一次实播输出，不能由全曲清单值推断预览片响度。"""
    results = {}
    for i, (key, bus) in enumerate(evaluate(cdp, 'songs.map(t=>[t.id,t.bus])')):
        result = results[key] = render(cdp, f'songs[{i}]')
        result['errors'] = issues(result, bus)
        save(out/'wall.json', results)
    bad = [k for k, v in results.items() if v['errors']]
    print('试听墙', len(results), bad)
    check(len(results) == evaluate(cdp, 'songs.length') >= 35 and not bad, bad)


def singles(cdp, out):
    """逐键逐变体通过真实调度器获取输出，检查起音、停声和峰值。"""
    rows = evaluate(cdp, """Object.entries(desk.library.sfx.sounds).map(([key, spec])=>
      [key, spec.variants.length, desk.library.singles.get(key).length])""")
    results = {}
    for key, count, actual in rows:
        check(count == actual > 0, [key, count, actual])
        samples = results[key] = []
        for index in range(count):
            target = f'desk.library.singles.get({json.dumps(key)})[{index}]'
            m = render(cdp, target, quick=True)
            check(0 < m['peak'] < 1 and not m['tail'], [key, index, m])
            samples.append([index, m['peak']])
    check(len(results) == evaluate(cdp, 'desk.library.singles.size') >= 397 and
          sum(map(len, results.values())) >= 683, '单音漏项')
    save(out/'singles.json', results)
    print('单音', len(results), '键，实际输出', sum(map(len, results.values())), '次')


def transitions(cdp, out):
    """实际分轨切换经过同一个保护器，取两个 380 毫秒全静音窗。"""
    report = {}
    for i, name in enumerate(evaluate(cdp, 'scenes.map(s=>s.id)')):
        sample = render(cdp, f'scenes[{i}]', change=True)
        check(sample['dbtp'] <= -1 and not sample['clips'], sample)
        report[name] = sample
    save(out/'transitions.json', report)
    print('动态切换最高真峰', max(x['dbtp'] for x in report.values()))


def controls(cdp, out):
    """仅在临时浏览器插入透明分析器，窗口失焦后检查实际输出，不能仅断言按钮状态。"""
    evaluate(cdp, """(() => {
      // 追踪同一张卡暂停、预渲染和续播的互斥关系。只取片头与起音偏移，不另存波形。
      window.seeks = { graphs:0, peak:0, starts:[] };
      const mix = SA.AudioMix, build = mix.create;
      mix.create = (...args) => {
        const graph = build(...args), dispose = graph.dispose;
        seeks.peak = Math.max(seeks.peak, ++seeks.graphs);
        graph.dispose = () => { seeks.graphs--; dispose(); };
        return graph;
      };
      window.AudioContext = class extends AudioContext {
        constructor(opts) {
          super(opts);
          const create = this.createBufferSource.bind(this);
          this.createBufferSource = () => {
            const src = create(), start = src.start.bind(src);
            src.start = (...args) => {
              if (args.length === 2 && src.buffer?.duration === 15)
                seeks.starts.push([args[1]*60, src.buffer.sampleRate, src.buffer.numberOfChannels, seeks.graphs]);
              start(...args);
            };
            return src;
          };
          this.monitor = this.createAnalyser();
          this.monitor.fftSize = 2048;
          this.monitor.connect(super.destination);
          window.readPeak = () => {
            const a = new Float32Array(this.monitor.fftSize);
            this.monitor.getFloatTimeDomainData(a);
            return Math.max(...a.map(Math.abs));
          };
        }
        get destination() { return this.monitor; }
      };
    })()""")

    def play(target):
        reply = cdp.call('Runtime.evaluate', dict(expression=f'desk.play({target})', userGesture=True,
                                                   awaitPromise=True, returnByValue=True))
        check('exceptionDetails' not in reply, reply)

    def key(code):
        for kind in ['keyDown', 'keyUp']:
            cdp.call('Input.dispatchKeyEvent', {'type': kind, 'code': code, 'key': code[-1] if code.startswith('Key') else code})

    def status():
        return evaluate(cdp, '({...desk.state(),peak:readPeak(),frames:document.querySelectorAll("iframe").length})')

    data = {}
    play('scenes[0]')
    time.sleep(.65)
    start = data['start'] = status()
    check(start['playing'] and start['peak'] and start['frames'] == 1, start)
    for i in range(9):
        key('KeyB' if i % 2 == 0 else 'KeyA')
    time.sleep(.12)
    cross = data['cross'] = status()
    # 已撤销的 A/B 快捷键不能重开声音或改变当前收听组合。
    check(cross['start'] == start['start'] and cross['frames'] == 1 and cross['peak'] > 0 and
          cross['heard'] == start['heard'] and 'side' not in cross, cross)
    for lane in evaluate(cdp, 'Orchestra.all'):
        name = json.dumps(lane)
        states = evaluate(cdp, f"""(() => {{
           const k = {name};
           desk.switchLane(k,true);
           const a = desk.state().heard;
           desk.switchLane(k,false);
           const b = desk.state().heard;
           desk.switchLane(k,false);
           return [a,b,desk.state().heard];
        }})()""")
        check(states[0] == [lane] and len(states[1]) == 5 and lane not in states[1] and len(states[2]) == 6, states)
    evaluate(cdp, 'Orchestra.all.forEach(k=>desk.switchLane(k,false))')
    time.sleep(.15)
    data['muted'] = status()
    check(data['muted']['peak'] == 0, data)
    evaluate(cdp, 'Orchestra.all.forEach(k=>desk.switchLane(k,false))')
    key('Escape')
    time.sleep(.18)
    data['stop'] = status()
    check(not data['stop']['playing'] and not data['stop']['frames'] and not data['stop']['peak'], data)
    # 刻意取消慢请求，并立即换场。旧请求的回调不得接回输出。
    evaluate(cdp, """Promise.all(['hall','tunnel','cue.defeat'].map(k=>desk.play(scenes.find(s=>s.id===k))))""")
    time.sleep(.84)
    data['rapid'] = status()
    check(data['rapid']['selected'] == 'cue.defeat' and data['rapid']['frames'] == 1 and data['rapid']['peak'] > 0, data)
    evaluate(cdp, "dispatchEvent(new Event('blur'))")
    time.sleep(.32)
    data['blur'] = status()
    check(not data['blur']['frames'] and not data['blur']['peak'] and not data['blur']['playing'], data)
    # 实时暂停后选中灌口前 15 步。来回拖动和暂停中切轨都不自动播放。
    play('scenes.find(s=>s.id==="cauldron")')
    time.sleep(.45)
    evaluate(cdp, 'desk.hold()')
    time.sleep(.12)
    paused = data['pause'] = status()
    check(paused['paused'] and 0 < paused['frame'] < 900 and not paused['peak'] and not paused['frames'], paused)
    evaluate(cdp, "desk.seek(0); desk.seek(900); desk.seek(304); desk.switchLane('L4',false); desk.switchLane('L4',false)")
    time.sleep(.15)
    check(status()['frame'] == 304 and not status()['peak'] and evaluate(cdp, 'seeks.starts.length===0'), status())

    def resumed():
        for _ in range(160):
            state = status()
            if state['playing'] and state['clock'] >= state['start']:
                return state
            time.sleep(.04)
        raise AssertionError(state)

    evaluate(cdp, 'desk.hold()')
    data['resume'] = resumed()
    time.sleep(.32)
    check(status()['peak'] and status()['frame'] > 319, status())
    here = evaluate(cdp, "(() => {const f=desk.position(); desk.switchLane('L1',true); return f})()")
    data['remix'] = resumed()
    check(data['remix']['heard'] == ['L1'] and data['remix']['frame'] >= here, data['remix'])
    evaluate(cdp, "desk.seek(317); desk.hold()")
    data['again'] = resumed()
    evaluate(cdp, "desk.seek(900); desk.switchLane('L1',true)")
    time.sleep(.12)
    done = data['seek'] = evaluate(cdp, 'seeks')
    check(done['peak'] == 1 and not done['graphs'] and len(done['starts']) == 3, done)
    for entry, target in zip(done['starts'], [304, here, 317]):
        check(abs(entry[0]-target) < (1.001 if target == here else .001) and entry[1:] == [48000, 2, 0], done)
    check(status()['paused'] and status()['frame'] == 900 and not status()['peak'], status())
    play('songs.find(t=>t.id==="cue.call")')
    time.sleep(2)
    data['end'] = status()
    check(not data['end']['playing'] and not data['end']['peak'], data)
    # 从锚点进入与实战卡同名的单曲。空格重播必须重置时钟，换定位只停旧曲，不自动播新卡。
    evaluate(cdp, """new Promise(resolve=>{
      addEventListener('hashchange',()=>resolve(true),{once:true});
      location.hash='music/cue.victory';
    })""")
    for step in ['linked', 'replay']:
        key('Space')
        for _ in range(60):
            time.sleep(.04)
            item = status()
            if item['playing'] and item['peak']:
                break
        check(item['selected']=='cue.victory' and item['wall'] and item['peak'] and not item['frames'], item)
        data[step] = item
    check(data['replay']['start'] > data['linked']['start'], data)
    evaluate(cdp, "location.hash='cue.victory'")
    time.sleep(.25)
    data['relocate'] = status()
    check(not any(data['relocate'][k] for k in ['playing', 'loading', 'wall', 'peak']), data)
    # 假路径和 30 秒元数据都必须在下载前被拒。此处仅创建清单副本，不生成或载入超时缓冲。
    data['denied'] = evaluate(cdp, """(async () => {
       const failures = [];
       for (const kind of ['url','seconds']) {
         const t = structuredClone(songs[0]);
         if (kind==='url') t.parts[t.preview.part].file = 'audio/music/forbidden.mp3';
         else t.preview.duration=30;
         try {await desk.play(t);} catch(e) { failures.push(kind); }
       }
       return failures;
    })()""")
    check(len(data['denied']) == 2, data)
    save(out/'controls.json', data)
    print({k: v['peak'] for k, v in data.items() if isinstance(v, dict)})


# 制作人实听的 12 卡、27 键、94 次实战起音。独立于重采清单，只验证事件，不驱动声音。
IMPACTS = {
    'floe': {'ice.shard': [185], 'ice.crack': [347], 'ice.collapse': [355], 'splash.sink': [385]},
    'channel': {'ordnance.mortar': [223, 413, 587], 'blast.far': [336, 525, 703], 'cover.glass': [336],
                'splash.column': [336], 'splash.entry': [523, 699]},
    'crystal': {'ordnance.mortar': [130, 317], 'blast.near': [160, 462], 'cover.glass': [160]},
    'crates': {'cover.crate': [129, 190]},
    'retort': {'cover.masonry': [504]},
    'medium': {'ordnance.medium': [172], 'ice.shard': [198]},
    'rail': {'ordnance.mortar': [291, 640], 'blast.near': [448], 'cover.rail': [540, 819], 'ordnance.heavy': [811]},
    'cauldron': {'mob.pot-roll': [2], 'ordnance.mortar': [170, 414], 'mob.pot-breach': [319], 'mob.pot-land': [339],
                 'mob.tin-break': [564], 'blast.middle': [564], 'mob.mob-land': [587]},
    'armor': {'mob.pot-roll': [2], 'mob.armor-shot': [51, 190, 329, 468, 606, 744, 882],
              'ordnance.medium': [146, 279, 412, 546, 679, 808], 'mob.pot-deflect': [167, 426, 556, 686, 811]},
    'sentry': {'mob.armor-shot': [51, 190, 329, 468, 607, 745, 882], 'mob.armor-round': [51, 221, 389, 557, 725, 893],
               'mob.armor-heat': list(range(684, 895, 15))},
    'skirmish': {'mob.frame-hit': [23, 39], 'mob.frame-break': [55], 'mob.mob-land': [75, 359], 'mob.tin-break': [337]},
    'heavy': {'ordnance.heavy': [270], 'ice.shard': [290], 'splash.sink': [440]},
}


def alignment(cdp, out):
    """去掉整卡补偿，核对真实起点和解码样本逐点一致，单列浏览器浮点总线的残差。"""
    results = {}
    # 只观察本轮创建的节点。同一张卡重新建立独立的七轨实例，逐源逐样本比对。
    evaluate(cdp, """(() => {
      const create=OfflineAudioContext.prototype.createBufferSource;
      OfflineAudioContext.prototype.createBufferSource=function() {
        const src=create.call(this), start=src.start.bind(src);
        src.start=(...args)=>{
          if (window.stems) {
            const group=args.length===3 ? stems.score : stems.effects;
            group.push({buffer:src.buffer, at:[...args,src.playbackRate.value,src.loop]});
          }
          return start(...args);
        };
        return src;
      };
    })()""")
    for key, cues in IMPACTS.items():
        evaluate(cdp, f'window.card=scenes.find(s=>s.id==={json.dumps(key)}); window.stems={{score:[],effects:[]}}; true')
        sample = render(cdp, 'card', raw=True, quick=True)
        check(sample['peak'] > 0 and not sample['tail'], sample)
        evaluate(cdp, """window.reference=[pcm.getChannelData(0).slice(), pcm.getChannelData(1).slice()]; true""")
        diff = """(() => {
          let first=pcm.length, last=-1, peak=0;
          for(let c=0;c<2;c++) {
            const x=pcm.getChannelData(c);
            for(let n=0;n<x.length;n++) if(x[n]!==reference[c][n]) {
              if(Math.abs(x[n]-reference[c][n])>1e-6) first=Math.min(first,n);
              last=Math.max(last,n);
              peak=Math.max(peak, Math.abs(x[n]-reference[c][n]));
            }
          }
          return {first,last,peak};
        })()"""
        evaluate(cdp, 'window.previous=stems; window.stems={score:[],effects:[]}; true')
        render(cdp, 'card', raw=True, quick=True)
        sources = evaluate(cdp, """(() => {
          let samples=0, count=0;
          for (const kind of ['score','effects']) {
            const group=stems[kind], prior=previous[kind];
            if (!group.length || group.length!==prior.length) throw Error('声源数不一致');
            for(let i=0;i<group.length;i++) {
              const a=group[i], b=prior[i], x=a.buffer, y=b.buffer;
              if (JSON.stringify(a.at)!==JSON.stringify(b.at) || x.duration>=30 || y.duration>=30 ||
                  x.sampleRate!==y.sampleRate || x.numberOfChannels!==y.numberOfChannels || x.length!==y.length)
                throw Error('起音时钟或片头不一致');
              for(let c=0;c<x.numberOfChannels;c++) {
                const left=x.getChannelData(c), right=y.getChannelData(c);
                for(let n=0;n<x.length;n++) if(left[n]!==right[n]) throw Error('干声不一致');
                samples+=x.length;
              }
              count++;
            }
          }
          window.stems=window.previous=null;
          return {samples,count};
        })()""")
        same = evaluate(cdp, diff)
        # 同卡连续渲染可能出现非零尾差。总线残差限于 -120 dBFS 以下，干声与起点必须完全相等。
        check(same['peak'] < 1e-6 and sources['samples'] > 0, [key, same])
        # 只在测试副本将首个获选动作静音。与完整回放的首个显著差异必须跟随真实动作帧。
        frame = min(min(times) for times in cues.values())
        names = json.dumps([name for name, times in cues.items() if frame in times])
        muted = f'({{...card, calls:card.calls.map(e=>e.f==={frame} && {names}.includes(e.key) ? {{...e,vol:0}} : e)}})'
        render(cdp, muted, raw=True, quick=True)
        changed = evaluate(cdp, diff)
        check(frame*800 <= changed['first'] < frame*800 + 4800 and changed['peak'] > .0001, [key, frame, changed])
        results[key] = dict(same=same, sources=sources, changed=changed, frame=frame)
        save(out/'alignment.json', results)
        print(key, frame, changed, flush=True)
    check(len(results) == 12, '实战时钟检查漏卡')


def coverage(cdp, out):
    """跟踪 W1 实际授予的声部，不把回放请求数当作进入图的动作数。仅装在本次静音测试页。"""
    evaluate(cdp, """(() => {
      const mix=SA.AudioMix, create=mix.create;
      mix.create=(...args)=>{
        const graph=create(...args), reserve=graph.reserve;
        // 末级保护无须额外建图。创建即计数，第二套图即使不发声也不能漏过。
        let active=0;
        const grants={keys:{},frames:{},peak:0,nodes:0,songs:[],bus:{}};
        graphs.push(grants);
        graph.reserve=(bus, id, ...params)=>{
          const release=reserve(bus, id, ...params);
          if (release) {
            const cost=params[3]??1;
            active+=cost;
            grants.nodes=Math.max(grants.nodes,active);
            if (bus==='music') grants.songs.push([id,cost]);
            const name=id.split('/')[0];
            grants.keys[name]=(grants.keys[name]||0)+1;
            (grants.frames[name] ||= []).push(Math.round(params[1]*60));
            const counts=Object.keys(mix.limits).map(k=>graph.count(k));
            grants.peak=Math.max(grants.peak,counts.reduce((s,n)=>s+n,0));
            grants.bus[bus]=Math.max(grants.bus[bus]||0, graph.count(bus));
            // 仅包裹归还函数，保留 retire 和 update 供退场及持续声优先级使用。
            let retired=false;
            return Object.assign(()=>{
              if (!retired) active-=cost;
              retired=true;
              return release();
            },release);
          }
          return release;
        };
        return graph;
      };
    })()""")
    results = {}
    limits = evaluate(cdp, 'SA.AudioMix.limits')
    for i, key in enumerate(evaluate(cdp, 'scenes.map(s=>s.id)')):
        evaluate(cdp, 'window.graphs=[]')
        sample = render(cdp, f'scenes[{i}]', quick=True)
        entries = evaluate(cdp, 'graphs')
        check(len(entries) == 1, [key, entries])
        record = results[key] = entries[0]
        record['output'] = sample
        check(sample['peak'] > 0 and not sample['tail'], sample)
        check(all(value <= limits[k][0] for k, value in record['bus'].items()), record)
        check(record['nodes'] <= evaluate(cdp, 'SA.AudioMix.budget') <= 18 and
              [row[0] for row in record['songs']] == evaluate(cdp, f'scenes[{i}].songs.map(t=>t.id)'), record)
        if key in IMPACTS:
            # 每个指定动作必须在原帧恰好取得一个声部，允许别的动作再贡献真实声音。
            expected = list(IMPACTS[key])
            for name, frames in IMPACTS[key].items():
                granted = record['frames'].get(name, [])
                check(all(granted.count(f) == 1 for f in frames), [key, name, frames, granted])
            if key == 'cauldron':
                check(not set(record['keys']).intersection(['shell.mob', 'pot.rim', 'boom', 'blast.stop', 'mob.pot-rim']), record)
                check([k for k, frames in record['frames'].items() if 319 in frames] == ['mob.pot-breach'], record)
        elif key in ('open', 'hall', 'tunnel'):
            expected = ['quad.load', 'war.drive.track', 'ordnance.heavy', 'blast.', 'terrain.amb.', 'mob.tin-break', 'mob.mob-land']
        else:
            expected = ['war.ui.', 'cue.call']
        if key == 'garage':
            expected += ['war.amb.garage', 'war.amb.yard', 'war.ui.install', 'war.ui.remove', 'war.ui.lever']
        if key.startswith('cue.'):
            expected += [key]
        for prefix in expected:
            check(any(name.startswith(prefix) for name in record['keys']), [key, prefix, record])
        print(key, record['peak'], record['bus'], flush=True)
        save(out/'coverage.json', results)
    check(set(IMPACTS).issubset(results) and len(set().union(*IMPACTS.values())) == 27 and
          sum(len(frames) for cues in IMPACTS.values() for frames in cues.values()) == 94, '实战起音漏项')


def interface(cdp, out):
    """隔离 Chrome 真正投递鼠标、触屏和按键。只读控件，绝不插入试验按钮或文字。"""
    report = {}

    def read_ui(expr):
        return evaluate(cdp, expr)

    def hit(selector):
        point = read_ui("""(() => {
          const button=document.querySelector("""+json.dumps(selector)+""");
          if (!button || button.disabled) throw Error('控件未就绪');
          if (!button.closest('header')) button.scrollIntoView({block:'center'});
          const r=button.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
          if (document.elementFromPoint(x,y)?.closest('button')!==button) throw Error('控件被遮挡');
          return {x,y};
        })()""")
        if touch:
            cdp.call('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[point]))
            cdp.call('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
        else:
            for kind in ['mousePressed', 'mouseReleased']:
                cdp.call('Input.dispatchMouseEvent', dict(type=kind, button='left', clickCount=1, **point))

    def playing(key):
        for _ in range(140):
            current = read_ui("""(() => {
              const s=desk.state(), b=document.querySelector('button[aria-current=true]');
              if (!s.playing || s.clock<=s.start || b?.getAttribute('aria-pressed')!=='true') return null;
              return {key:b.dataset.key,start:s.start,wall:s.wall,hash:location.hash};
            })()""")
            if current and current['key'] == key:
                return current
            time.sleep(.04)
        raise AssertionError([key, current, read_ui('desk.state()')])

    def drag(start, end):
        # 直接投递原生指针，余量只涵盖浏览器不同的滑块宽度。松手后位置必须完全不动。
        x, y, w = read_ui("(() => {const b=cursor.getBoundingClientRect();return [b.x,b.y+b.height/2,b.width]})()")
        for i in range(7):
            point = dict(x=x+w*(start+(end-start)*i/6), y=y)
            if touch:
                cdp.call('Input.dispatchTouchEvent', dict(type='touchMove' if i else 'touchStart', touchPoints=[point]))
            else:
                cdp.call('Input.dispatchMouseEvent', dict(type='mouseMoved' if i else 'mousePressed', button='left',
                                                         buttons=1, clickCount=1, **point))
        if touch:
            cdp.call('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
        else:
            cdp.call('Input.dispatchMouseEvent', dict(type='mouseReleased', button='left', clickCount=1, **point))
        state = read_ui('desk.state()')
        time.sleep(.12)
        check(state['paused'] and not state['playing'] and not state['loading'] and
              abs(state['frame']/900-end) < .04 and state['frame'] == read_ui('desk.position()'), state)
        return state['frame']

    for width, height, touch in [(1366, 860, False), (320, 568, True), (390, 844, True), (844, 390, True)]:
        cdp.call('Emulation.setDeviceMetricsOverride', dict(width=width, height=height, mobile=touch, deviceScaleFactor=1))
        cdp.call('Emulation.setTouchEmulationEnabled', dict(enabled=touch))
        metrics = report[width] = read_ui("""(() => {
          scrollTo(0,0);
          const buttons=Array.from(document.querySelectorAll('button')).filter(b=>b.getClientRects().length);
          const cards=buttons.filter(b=>b.dataset.key);
          const order=[...scenes.map(s=>s.id), ...songs.map(t=>'music/'+t.id)];
          const dry=cards.slice(order.length).map(b=>b.dataset.key);
          const expected=Object.keys(desk.library.sfx.sounds).map(k=>'sfx/'+k);
          const complete=dry.length===expected.length && expected.every(k=>dry.includes(k));
          return {width:innerWidth, overflow:document.body.scrollWidth-innerWidth,
            minWidth:Math.min(...buttons.map(b=>b.getBoundingClientRect().width)),
            minHeight:Math.min(...buttons.map(b=>b.getBoundingClientRect().height)),
            keys:cards.slice(0,order.length).map(b=>b.dataset.key), complete, ordered:order.every((k,i)=>k===cards[i]?.dataset.key),
            names:songs.every((t,i)=>cards[scenes.length+i].firstChild.nodeValue===t.name),
            headings:Array.from(document.querySelectorAll('h2'),h=>h.textContent),
            groups:Array.from(document.querySelectorAll('#music h3'),h=>h.textContent),
            bad:buttons.filter(b=>!b.textContent || b.scrollWidth>b.clientWidth+1 ||
                b.scrollHeight>b.clientHeight+1).map(b=>b.textContent)};
        })()""")
        check(metrics['width']==width and not metrics['overflow'] and not metrics['bad'] and
              metrics['minWidth'] >= 44 and metrics['minHeight'] >= 44 and len(metrics['keys']) == read_ui('scenes.length+songs.length') and metrics['complete'] and
              metrics['ordered'] and metrics['names'] and len(metrics['headings'])==3 and metrics['groups'] == read_ui('Array.from(new Set(songs.map(t=>t.group)))'), metrics)
        def screenshot(suffix):
            raw = cdp.call('Page.captureScreenshot', dict(format='png'))['data']
            (out/(str(width)+suffix+'.png')).write_bytes(base64.b64decode(raw))
        screenshot('-idle')
        read_ui("""new Promise(resolve=>{
          addEventListener('hashchange',()=>resolve(true),{once:true});
          location.hash='music';
        })""")
        check(read_ui("""(() => {
          const box=document.getElementById('music-head').getBoundingClientRect();
          return !desk.state().selected && !desk.state().playing && !desk.state().loading &&
            box.y>=document.querySelector('header').getBoundingClientRect().bottom && box.bottom<innerHeight;
        })()"""), '墙锚点')
        screenshot('-anchor')
        hit('[data-key=open]')
        initial = playing('open')
        check(read_ui("!document.querySelector('#old,#fresh')"), '出现旧版切换')
        for i, lane in enumerate(read_ui('Orchestra.all'), 1):
            for nth, count in [('first-of-type', 1), ('last-of-type', 5), ('last-of-type', 6)]:
                selector = f'.strip:nth-child({i}) button:{nth}'
                hit(selector)
                state = read_ui("desk.state()")
                check(len(state['heard'])==count and (lane in state['heard'])==(count!=5), [lane, state])
                check(read_ui(f"document.querySelector('{selector}').ariaPressed")==str(count!=6).lower(), selector)
        check(playing('open')['start']==initial['start'], '切轨重起')
        screenshot('-playing')
        hit('#replay')
        check(playing('open')['start'] > initial['start'], '未重播')
        hit('#stop')
        check(read_ui("!desk.state().playing && document.querySelector('#stop').disabled"), '未停止')
        # 桌面逐个点击所有整卡及单曲入口。手机逐张场景、同名单曲和带空格、& 的原曲。
        keys = metrics['keys'][1:] if not touch else read_ui('scenes.slice(1).map(s=>s.id)')+['music/cue.victory','music/Brass & Ragtime']
        metrics['tested'] = [initial]
        for key in keys:
            hit('[data-key="'+key+'"]')
            sample = playing(key)
            check(sample['wall']==key.startswith('music/'), sample)
            if not sample['wall']:
                check(read_ui("""(() => {
                  const s=scenes.find(r=>r.id===desk.state().selected);
                  const key=moment.title.split(' · ')[0], call=s.calls.find(e=>e.key===key);
                  return call && !timeline.hidden && !moment.hidden && !hold.hidden &&
                    +moment.dataset.frame===Math.round(call.f+(call.delay||0)*60) &&
                    [hold,moment,cursor].every(n=>n.getBoundingClientRect().width>=44 && n.getBoundingClientRect().height>=44);
                })()"""), key)
            if key == 'cauldron':
                hit('.strip:first-child button:first-of-type')
                check(playing(key)['start']==sample['start'] and read_ui("desk.state().heard.join()==='L1'"), '独奏重起')
                hit('.strip:first-child button:first-of-type')
                check(playing(key)['start']==sample['start'] and read_ui("desk.state().heard.length===6"), '复位重起')
                hit('#hold')
                check(read_ui('desk.state().paused && !desk.state().playing'), '暂停')
                metrics['drag'] = [drag(.2, .8), drag(.8, .2)]
                hit('#moment')
                check(read_ui('desk.state().paused && desk.position()===304 && cursor.valueAsNumber===304'), '灌口定位')
                screenshot('-cauldron')
                hit('#hold')
                resumed = playing(key)
                check(read_ui('desk.position()>=304 && !desk.state().paused'), resumed)
            metrics['tested'].append(sample)
        check(read_ui("document.querySelectorAll('#lanes :disabled').length===12 && timeline.hidden && hold.hidden"),
              '单曲未隔离')
        screenshot('-music')
        hit('#stop')
        # 单音沿用同一个时钟和停止键。重复点击切换变体，重播时保持。
        for clip in ['trial.queen.blast', 'blast.stop', 'ordnance.heavy', 'splash.entry']:
            selector = '[data-key="sfx/' + clip + '"]'
            hit(selector)
            playing('sfx/' + clip)
            state = read_ui('desk.state()')
            check(state['single'] and 'compare' not in state and
                  read_ui("document.querySelectorAll('#lanes :disabled').length===12 && timeline.hidden && hold.hidden"), state)
            if clip in ('trial.queen.blast', 'ordnance.heavy'):
                screenshot('-heavy' if clip == 'ordnance.heavy' else '-sfx')
            hit('#stop')
        # 控制器会同步更新选中态，实际下载、解码与起音是异步的。逐次等到起音再切换，
        # 防止只验到选中态就主动取消请求。下载中的抢占与撤销另由 controls 覆盖。
        hit('[data-key="sfx/ui.click"]')
        first = playing('sfx/ui.click')
        check(read_ui("desk.state().index===0 && location.hash==='#sfx/ui.click/0'"), '单音首件')
        hit('[data-key="sfx/ui.click"]')
        second = playing('sfx/ui.click')
        check(second['start'] > first['start'], '单音变体未起音')
        check(read_ui("desk.state().index===1 && location.hash==='#sfx/ui.click/1'"), '单音变体切换')
        hit('#replay')
        replayed = playing('sfx/ui.click')
        check(replayed['start'] > second['start'] and replayed['hash'] == second['hash'], '单音重播起点或锚点')
        check(read_ui('desk.state().index===1'), '单音变体重播')
        metrics['clicks'] = [first, second, replayed]
        hit('#stop')
        save(out/'interface.json', report)
        print(width, len(metrics['tested']), metrics['minWidth'], metrics['minHeight'], flush=True)


def smoke(cdp, out):
    print(evaluate(cdp, '[scenes.length,songs.length]'))
    print(render(cdp, 'songs[0]'))
    print(render(cdp, 'scenes.find(s=>s.id==="garage")', raw=True))
    print(render(cdp, 'scenes[0]', raw=True))
    # 在本次离线浏览器中模拟局域网无工作线程及模块拒载。仍用同一张实战卡和七轨图验输出。
    for mode in ('missing', 'denied'):
        evaluate(cdp, """window.testFallback = true;
          Object.defineProperty(OfflineAudioContext.prototype, 'audioWorklet', {
            configurable: true, value: %s
        }); true""" % ('undefined' if mode == 'missing' else
                       "{addModule: () => Promise.reject(new Error('denied'))}"))
        try:
            result = render(cdp, 'scenes[0]', raw=True)
            check(-60 < result['lufs'] and result['dbtp'] <= -1 and not result['clips'], result)
            print(mode, result['lufs'], result['dbtp'], result['clips'])
        finally:
            evaluate(cdp, 'delete window.testFallback; delete OfflineAudioContext.prototype.audioWorklet')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--overlay', type=Path)
    parser.add_argument('mode', choices=['smoke', 'calibrate', 'listen', 'wall', 'controls', 'transitions', 'route', 'links', 'interface', 'coverage', 'singles', 'alignment'])
    args = parser.parse_args()
    laboratory(args.overlay, args.out, globals()[args.mode])
