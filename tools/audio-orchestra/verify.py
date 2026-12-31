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
        def do_POST(self):
            self.send_error(405)

        def translate_path(self, url):
            file = unquote(urlsplit(url).path).lstrip('/')
            if not file.startswith(prefix):
                return str(out/'.missing')
            file = file[len(prefix):]
            if file in headers or file in ('js/audio.js', 'js/audio-lab.js', 'js/audio-mix.js', 'js/audio-peak.js', DIR[:-1]+'.html') or (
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
            method(cdp, out)
            if method is links:
                check(not any(f in headers for f, _ in log), '锚点定位请求了声音')
            check(not [r for r in log if r[1] != 200 or r[0].endswith('.mp3')], '请求异常')
            faults = evaluate(cdp, 'faults')
            check(not faults, faults)
    finally:
        save(out/'requests.json', log)


def render(cdp, target, side=0, raw=False, masks=None, quick=False, change=False, window=None):
    """取实际双声道浮点样本。先校验输出片头，再由 CDP 传回内存，下一次覆盖，不在磁盘存试听媒体。"""
    args = json.dumps([side, raw, masks, change, bool(window)])
    info = evaluate(cdp, """(async ([side,raw,mask,change,probe]) => {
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
      player.side(side,true);
      player.mask(mask || Orchestra.all,true);
      if (change) {
        // 浮点渲染的暂停点落在音频块边界，主动连续打断淡变，并在枪声和场地反射中途静音。
        for (const [t,op] of [[.54,1],[.55,0],[.56,1],[5.7,0],[6.8,[]],[7.3,Orchestra.all],
                              [8,1],[11.1,[]],[11.6,Orchestra.all],[12.34,0],[13.25,1]]) {
          ctx.suspend(t).then(() => {
            if (Array.isArray(op)) player.mask(op);
            else player.side(op);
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
    check(card['oldSongs'] == [dict(id=card['songs'][1]['id'], start=3, end=13.5, level=.55)], card)
    check([e['key'] for e in card['old']] == ['cue.call'], card)
    check(card['fresh'][-1] == card['old'][0] == dict(key='cue.call', f=744, delay=.1), card)
    check([s['id'] for s in card['songs']] == evaluate(cdp,
          "['title','garage','arena'].map(k=>desk.library.music.pools[k][0])"), card)
    pieces = [(s['id'], [s], s['start'], s['end']) for s in card['songs']]
    pieces.extend([('war.amb.garage', [], 3, 8.5), ('war.amb.yard', [], 8.5, 12.4)])
    for (name, score, start, end), window in zip(pieces, [(1.3, 2.9), (4.3, 8.4), (9.8, 12.3),
                                                        (3.1, 8.4), (8.6, 12.3)]):
        events = [e for e in card['fresh'] if not e.get('loop') or e['key'] == name or
                  (not score and e['key'] == '@stop' and e['f'] == end*60)]
        row = dict(card, songs=score, fresh=events)
        m = data[name] = render(cdp, json.dumps(row), side=1, masks=['L4'], window=window)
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
    """两个版本分别测原始输出，每段只设一个固定增益。再经过真实输出保护器复测。"""
    levels, results = {}, {}
    for i, key in enumerate(evaluate(cdp, 'scenes.map(s=>s.id)')):
        slot = f'scenes[{i}]'
        raw = [render(cdp, slot, side, raw=True) for side in (0, 1)]
        gains = [round(-19-m['lufs'], 5) for m in raw]
        record = results[key] = dict(raw=raw)
        for _ in range(3):
            evaluate(cdp, f'desk.library.levels[{json.dumps(key)}]={json.dumps(gains)}')
            final = [render(cdp, slot, side) for side in (0, 1)]
            if max(abs(m['lufs']+19) for m in final) < .15:
                break
            gains = [round(g-19-m['lufs'], 5) for g, m in zip(gains, final)]
        levels[key] = gains
        record.update(gain=gains, final=final, delta=abs(final[0]['lufs']-final[1]['lufs']))
        save(out/'calibration.json', results)
        print(key, gains, [(m['lufs'], m['dbtp'], m['clips']) for m in final], flush=True)
        check(record['delta'] <= .5 and not any(issues(m, 'mix') for m in final), record)
    save(out/'levels.json', levels)


def listen(cdp, out):
    """每场两侧均复测拆轨、全静音与成片，不把本来不存在的动作当作漏播。"""
    results = {}
    for i, key in enumerate(evaluate(cdp, 'scenes.map(s=>s.id)')):
        results[key] = []
        for side in (0, 1):
            target = f'scenes[{i}]'
            final = render(cdp, target, side)
            lanes = {}
            for lane in evaluate(cdp, 'Orchestra.all'):
                lanes[lane] = render(cdp, target, side, masks=[lane], quick=True)
            silent = render(cdp, target, side, masks=[], quick=True)
            results[key].append(dict(final=final, lanes=lanes, silent=silent))
            print(key, side, final['lufs'], final['dbtp'], {k: v['peak'] for k, v in lanes.items()}, flush=True)
            save(out/'listen.json', results)
            check(silent == dict(peak=0, tail=0), silent)
            check(not any(v['tail'] for v in lanes.values()), lanes)
            check(not issues(final, 'mix'), final)
            if evaluate(cdp, target+'.terrain !== undefined'):
                # 木箱卡全程只驾驶碰撞，没有开炮。两侧均不应凭空产生焦点轨。
                if key == 'crates':
                    check(not lanes['L1']['peak'], lanes)
                check(all(lanes['L'+n]['peak'] for n in ('234' if key == 'crates' else '1234')), lanes)
            elif side:
                check(all(lanes[n]['peak'] for n in ['UI', '短曲', 'L4']), lanes)
        check(abs(results[key][0]['final']['lufs'] - results[key][1]['final']['lufs']) <= .5, key)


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
    """逐键逐变体通过真实调度器获取输出。无旧音时只测新声，分别检查起音、停声和峰值。"""
    rows = evaluate(cdp, """Array.from(desk.library.singles, ([key, variants])=>
      [key,variants.length,!!variants[0].original])""")
    results = {}
    for key, count, paired in rows:
        samples = results[key] = []
        for index in range(count):
            target = f'desk.library.singles.get({json.dumps(key)})[{index}]'
            for side in ([0, 1] if paired else [1]):
                m = render(cdp, target, side, quick=True)
                check(0 < m['peak'] < 1 and not m['tail'], [key, index, side, m])
                samples.append([index, side, m['peak']])
    check(len(results) == evaluate(cdp, 'Object.keys(desk.library.sfx.sounds).length'), '单音漏项')
    save(out/'singles.json', results)
    print('单音', len(results), '键，实际输出', sum(map(len, results.values())), '次')


def transitions(cdp, out):
    """实际切换轨迹经过同一个保护器；双侧各取一个 380 毫秒全静音窗。"""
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
      window.AudioContext = class extends AudioContext {
        constructor(opts) {
          super(opts);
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
    check(cross['start'] == start['start'] and cross['side'] == 1 and cross['peak'] > 0, cross)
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
    play('songs.find(t=>t.id==="cue.call")')
    time.sleep(2)
    data['end'] = status()
    check(not data['end']['playing'] and not data['end']['peak'], data)
    # 从锚点进入与对照卡同名的单曲。空格重播必须重置时钟，换定位只停旧曲，不自动播新卡。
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


def alignment(cdp, out):
    """去掉整卡补偿，核对真实起点和解码样本逐点一致，单列浏览器浮点总线的残差。"""
    results = {}
    # 只观察本轮创建的节点。配乐先排两侧，动作随后分别调度。两组按原顺序逐源比对。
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
    for key in evaluate(cdp, 'scenes.filter(s=>s.edits).map(s=>s.id)'):
        evaluate(cdp, f'window.pairCard=scenes.find(s=>s.id==={json.dumps(key)}); true')
        sample = render(cdp, 'pairCard', side=0, raw=True, quick=True)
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
        evaluate(cdp, 'window.stems={score:[],effects:[]}; true')
        render(cdp, '({...pairCard, fresh:pairCard.old})', side=1, raw=True, quick=True)
        sources = evaluate(cdp, """(() => {
          let samples=0, count=0;
          for (const group of [stems.score,stems.effects]) {
            if (!group.length || group.length%2) throw Error('声源数不一致');
            for(let i=0;i<group.length/2;i++) {
              const a=group[i], b=group[i+group.length/2], x=a.buffer, y=b.buffer;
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
          window.stems=null;
          return {samples,count};
        })()""")
        same = evaluate(cdp, diff)
        # 相同一侧连续渲染也会出现非零尾差。总线残差限于 -120 dBFS 以下，干声与起点必须完全相等。
        check(same['peak'] < 1e-6 and sources['samples'] > 0, [key, same])
        render(cdp, 'pairCard', side=1, raw=True, quick=True)
        changed = evaluate(cdp, diff)
        frame = evaluate(cdp, 'Math.min(...pairCard.edits.filter(e=>e[2]).map(e=>e[2].f))')
        check(frame*800 <= changed['first'] < frame*800 + 4800 and changed['peak'] > .0001, [key, frame, changed])
        results[key] = dict(same=same, sources=sources, changed=changed, frame=frame)
        save(out/'alignment.json', results)
        print(key, frame, changed, flush=True)
    check(len(results) == 12, '实战差异检查漏卡')


def coverage(cdp, out):
    """跟踪 W1 实际授予的声部，不把回放请求数当作进入图的动作数。仅装在本次静音测试页。"""
    evaluate(cdp, """(() => {
      const mix=SA.AudioMix, create=mix.create;
      mix.create=(...args)=>{
        const graph=create(...args), reserve=graph.reserve;
        let active=0, grants;
        graph.reserve=(bus, id, ...params)=>{
          const release=reserve(bus, id, ...params);
          if (release) {
            // 外层限峰器没有声部。按首次成功预约顺序区分实际调度的 A、B 两个七轨图。
            if (!grants) {
              grants={keys:{},peak:0,nodes:0,songs:[],bus:{}};
              graphs.push(grants);
            }
            const cost=params[3]??1;
            active+=cost;
            grants.nodes=Math.max(grants.nodes,active);
            if (bus==='music') grants.songs.push([id,cost]);
            const name=id.split('/')[0];
            grants.keys[name]=(grants.keys[name]||0)+1;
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
        sample = render(cdp, f'scenes[{i}]', side=1, quick=True)
        entries = evaluate(cdp, 'graphs')
        changes = evaluate(cdp, f'scenes[{i}].edits || []')
        check(len(entries) == (2 if changes else 1), [key, entries])
        record = results[key] = entries[-1]
        record['output'] = sample
        check(sample['peak'] > 0 and not sample['tail'], sample)
        for graph in entries:
            check(all(value <= limits[k][0] for k, value in graph['bus'].items()), graph)
            check(graph['nodes'] <= evaluate(cdp, 'SA.AudioMix.budget') <= 18 and
                  [row[0] for row in graph['songs']] == evaluate(cdp, f'scenes[{i}].songs.map(t=>t.id)'), graph)
        if changes:
            record['current'] = entries[0]
            # 每一项候选必须实际取得声部。原版不得偷取候选，灌口只许有一处爆心。
            expected = [e[2]['key'] for e in changes if len(e) == 3]
            check(entries[0]['songs'] == record['songs'] and not set(expected).intersection(entries[0]['keys']), key)
            for name in set(expected):
                check(record['keys'].get(name) == expected.count(name), [key, name, expected.count(name), record])
            if key == 'cauldron':
                check(not set(record['keys']).intersection(['shell.mob', 'pot.rim', 'boom', 'blast.stop']), record)
        elif key in ('open', 'hall', 'tunnel'):
            expected = ['quad.load', 'war.drive.track', 'war.weapon.heavy', 'blast.', 'terrain.amb.', 'shell.mob', 'mob.land']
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

    for width, height, touch in [(1366, 860, False), (320, 568, True), (390, 844, True), (844, 390, True)]:
        cdp.call('Emulation.setDeviceMetricsOverride', dict(width=width, height=height, mobile=touch, deviceScaleFactor=1))
        cdp.call('Emulation.setTouchEmulationEnabled', dict(enabled=touch))
        metrics = report[width] = read_ui("""(() => {
          scrollTo(0,0);
          const buttons=Array.from(document.querySelectorAll('button'));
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
        for side, selector in [(0, '#old'), (1, '#fresh')]:
            hit(selector)
            check(read_ui(f"desk.state().side==={side} && document.querySelector('{selector}').ariaPressed==='true'"),
                  selector)
        check(playing('open')['start']==initial['start'], '切换重起')
        for i, lane in enumerate(read_ui('Orchestra.all'), 1):
            for nth, count in [('first-of-type', 1), ('last-of-type', 5), ('last-of-type', 6)]:
                selector = f'.strip:nth-child({i}) button:{nth}'
                hit(selector)
                state = read_ui("desk.state()")
                check(len(state['heard'])==count and (lane in state['heard'])==(count!=5), [lane, state])
                check(read_ui(f"document.querySelector('{selector}').ariaPressed")==str(count!=6).lower(), selector)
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
            if key == 'cauldron':
                for selector in ['#old', '#fresh']:
                    hit(selector)
                    check(playing(key)['start']==sample['start'], '七轨切换重起')
                screenshot('-cauldron')
            metrics['tested'].append(sample)
        check(read_ui("document.querySelectorAll('#lanes :disabled').length===12 && old.disabled && fresh.disabled"),
              '单曲未隔离')
        screenshot('-music')
        hit('#stop')
        # 单音沿用同一个时钟和停止键。重复点击切换变体，重播时保持；无对应原声时不伪造 A。
        for clip in ['trial.queen.blast', 'blast.stop', 'ordnance.heavy', 'splash.entry']:
            selector = '[data-key="sfx/' + clip + '"]'
            hit(selector)
            playing('sfx/' + clip)
            state = read_ui('desk.state()')
            check(state['single'] and state['compare'] == (clip in ('trial.queen.blast', 'ordnance.heavy')), state)
            if state['compare']:
                hit('#old')
                hit('#fresh')
                screenshot('-heavy' if clip == 'ordnance.heavy' else '-sfx')
            else:
                check(read_ui('old.disabled && fresh.disabled'), state)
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
    print(render(cdp, 'scenes.find(s=>s.id==="garage")', 1, True))
    print(render(cdp, 'scenes[0]', 0, True))
    # 在本次离线浏览器中模拟局域网无工作线程及模块拒载。仍用同一张实战卡和七轨图验输出。
    for mode in ('missing', 'denied'):
        evaluate(cdp, """Object.defineProperty(OfflineAudioContext.prototype, 'audioWorklet', {
            configurable: true, value: %s
        }); true""" % ('undefined' if mode == 'missing' else
                       "{addModule: () => Promise.reject(new Error('denied'))}"))
        try:
            result = render(cdp, 'scenes[0]', 1, True)
            check(-60 < result['lufs'] and result['dbtp'] <= -1 and not result['clips'], result)
            print(mode, result['lufs'], result['dbtp'], result['clips'])
        finally:
            evaluate(cdp, 'delete OfflineAudioContext.prototype.audioWorklet')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--overlay', type=Path)
    parser.add_argument('mode', choices=['smoke', 'calibrate', 'listen', 'wall', 'controls', 'transitions', 'route', 'links', 'interface', 'coverage', 'singles', 'alignment'])
    args = parser.parse_args()
    laboratory(args.overlay, args.out, globals()[args.mode])
