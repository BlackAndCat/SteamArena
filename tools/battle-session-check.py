"""同一页面连续打 40 场友谊赛，车间切剖面、实战掉头、撤退回车间，最后换语言并续档。
python -B tools/battle-session-check.py --out <仓外验收目录>
使用隔离临时档与短音频白名单。计数不包含 GPU 显存，回收后堆和贴图数量用于观察趋势。
"""
import argparse
import base64
import json
import runpy
import time
from collections import Counter
from pathlib import Path

from browser_probe import ROOT, browser, evaluate, preview_server

Assets = runpy.run_path(str(ROOT / 'tools/desktop-experience-check.py'))['Assets']

# 只用弱引用观察真实画布和位图。统计时丢弃已经释放的对象，禁止观察器反过来持有上局 UI。
PROBE = r"""
(() => {
  window.errors=[];
  const log=console.error;
  console.error=(...args)=>{errors.push(args.map(a=>a?.stack||String(a)).join(' ')); log.apply(console,args);};
  addEventListener('error',e=>errors.push(e.error?.stack||e.message||e.target?.src),true);
  addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
  const seen=new WeakSet(), made={};
  let refs=[];
  function mark(o,key){
    if(o && !seen.has(o)){
      seen.add(o);
      made[key]=(made[key]||0)+1;
      // 只保留首个游戏侧调用位置的字符串，便于把逐局增长定位到具体缓存。
      const origin=new Error().stack.split('\n').find(line=>line.includes('/js/'))||key;
      refs.push([key,new WeakRef(o),origin.trim()]);
    }
  }
  for(const ctor of [window.HTMLCanvasElement,window.OffscreenCanvas].filter(Boolean)){
    const get=ctor.prototype.getContext;
    ctor.prototype.getContext=function(...a){
      mark(this,ctor.name);return get.apply(this,a);
    };
  }
  if(window.createImageBitmap){
    const create=window.createImageBitmap;
    window.createImageBitmap=function(...a){
      const p=create.apply(this,a);
      p.then(o=>mark(o,'ImageBitmap'),()=>{});
      return p;
    };
  }
  if(globalThis.OffscreenCanvas?.prototype.transferToImageBitmap){
    const make=OffscreenCanvas.prototype.transferToImageBitmap;
    OffscreenCanvas.prototype.transferToImageBitmap=function(...a){
      const o=make.apply(this,a);mark(o,'ImageBitmap');return o;
    };
  }
  // 记录每一局的对象身份。战斗结束允许保留最后一局，重新开局后旧局应能被回收。
  const battles=[], garages=[];
  window.rememberBattle=()=>battles.push(new WeakRef(fight()));
  window.rememberGarage=()=>garages.push(new WeakRef(btn()));
  const retained=list=>list.flatMap((r,i)=>r.deref()?[i]:[]);
  window.inventory=()=>{
    const live={}, area={}, disconnected={}, origins={};
    refs=refs.filter(([k,r,source])=>{
      const o=r.deref();
      if(!o)return false;
      live[k]=(live[k]||0)+1;
      area[k]=(area[k]||0)+o.width*o.height;
      if(k==='HTMLCanvasElement' && !o.isConnected){
        const id=k+'_'+o.width+'x'+o.height;
        disconnected[id]=(disconnected[id]||0)+1;
        const group=id+' '+source;
        origins[group]=(origins[group]||0)+1;
      }
      return true;
    });
    return {live,made,area,disconnected,origins,battles:retained(battles),garages:retained(garages),dom:document.querySelectorAll('canvas').length,
      report:document.querySelectorAll('.result-door,.report-battlefield').length,
      jsTime:performance.now(),locale:SA.I18n.locale,screen:SA.current};
  };
  window.archive=()=>JSON.stringify([localStorage.getItem('steam_arena_save_v4'),localStorage.getItem('steam_arena_blueprints_v2')]);
  window.btn=()=>document.querySelector('[data-chem],.ed-chem');
  window.enabled=()=>btn()?.getAttribute('aria-pressed')==='true';
  window.fight=()=>SA.Battle.debug.B;
  window.pt=el=>{
    if(!el)return null;
    const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
    return el.contains(document.elementFromPoint(x,y))?{x,y}:null;
  };
})();
"""


def observe_audio(c):
    """CDP 的同步请求会跳过通知。仅在本次临时连接旁听节点创建、销毁，不保存页面对象。"""
    receive = c._recv
    active, contexts, created = {}, set(), Counter()

    def inspect():
        message = receive()
        action = message.get('method')
        if action == 'WebAudio.audioNodeCreated':
            node = message['params']['node']
            active[node['nodeId']] = (node['contextId'], node['nodeType'])
            created[node['nodeType']] += 1
        elif action == 'WebAudio.audioNodeWillBeDestroyed':
            active.pop(message['params']['nodeId'], None)
        elif action == 'WebAudio.contextCreated':
            contexts.add(message['params']['context']['contextId'])
        elif action == 'WebAudio.contextWillBeDestroyed':
            key = message['params']['contextId']
            contexts.discard(key)
            for uid, (owner, _) in list(active.items()):
                if owner == key:
                    del active[uid]
        return message

    c._recv = inspect
    c.call('WebAudio.enable')

    def report():
        return dict(contexts=len(contexts), nodes=Counter(kind for _, kind in active.values()), created=dict(created))
    return report


def listeners(c):
    """按对象、事件与来源行分开统计，采样后立即释放检查器持有的引用。"""
    result = {}
    try:
        for key in ('window', 'document'):
            obj = c.call('Runtime.evaluate', dict(expression=key, objectGroup='listener-audit'))['result']
            items = c.call('DOMDebugger.getEventListeners', dict(objectId=obj['objectId'], depth=1))['listeners']
            result[key] = Counter(row['type'] + '#' + str(row['lineNumber'] + 1) for row in items)
    finally:
        c.call('Runtime.releaseObjectGroup', dict(objectGroup='listener-audit'))
    return result


def sample(c, audio, index):
    """先记自然堆，再等一轮弱引用退场，复查各次战斗和车间控件的存活情况。"""
    before = c.call('Runtime.getHeapUsage')
    c.call('HeapProfiler.collectGarbage')
    time.sleep(.12)
    c.call('HeapProfiler.collectGarbage')
    after = c.call('Runtime.getHeapUsage')
    dom = c.call('Memory.getDOMCounters')
    view = evaluate(c, 'inventory()')
    keys = listeners(c)
    sound = audio()
    print(index, '堆 MiB', round(after['usedSize'] / 1048576, 2), '元素', dom['nodes'], '监听', dom['jsEventListeners'],
          '画布与位图', view['live'], '保留战局', view['battles'], '车间', view['garages'],
          '声音节点', sum(sound['nodes'].values()), '全局监听', [sum(o.values()) for o in keys.values()], flush=True)
    return dict(round=index, before=before, after=after, dom=dom, view=view, audio=sound, listeners=keys)


def check(c, url, out, count):
    """使用临时档，逐局检查车间 V、实战 V 无效、E 掉头、撤退与回车间。切语言本身会重载页面，留到整段测量结束。"""
    c.sock.settimeout(90)
    c.call('Page.enable')
    c.call('Emulation.setDeviceMetricsOverride', dict(width=1366, height=768, deviceScaleFactor=1, mobile=False))
    c.call('Page.addScriptToEvaluateOnNewDocument', dict(source=PROBE))
    audio = observe_audio(c)
    rows = []

    def js(expr):
        return evaluate(c, expr)

    def snap(name):
        if out:
            data = c.call('Page.captureScreenshot', dict(format='png'))['data']
            (out / (name + '.png')).write_bytes(base64.b64decode(data))

    def wait(expr, seconds=30):
        end = time.monotonic() + seconds
        while not js(expr):
            if time.monotonic() > end or js('window.errors?.length>0'):
                snap('failure')
                raise AssertionError((expr, js('[window.errors,location.href,window.SA?.current,window.SA?.I18n?.locale]')))
            time.sleep(.04)

    def click(selector):
        expr = 'pt(document.querySelector(' + json.dumps(selector) + '))'
        wait(expr)
        point = js(expr)
        for action in ('mousePressed', 'mouseReleased'):
            c.call('Input.dispatchMouseEvent', dict(type=action, button='left', buttons=int(action == 'mousePressed'),
                                                    clickCount=1, **point))

    def key(code):
        for action in ('keyDown', 'keyUp'):
            c.call('Input.dispatchKeyEvent', dict(type=action, code=code, key=code[-1].lower(),
                                                 windowsVirtualKeyCode=ord(code[-1])))

    def record(index):
        row = sample(c, audio, index)
        rows.append(row)
        if out:
            (out / 'rounds.json').write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding='utf8')
        view, sound = row['view'], row['audio']
        assert not js('errors.length') and not view['report'] and view['screen'] == 'garage'
        assert sound['contexts'] == 1 and sound['created'].get('AudioBufferSource', 0) > 0, sound
        assert row['listeners'] == rows[0]['listeners'], (index, row['listeners'])
        assert view['garages'] == [index] and all(i == index - 1 for i in view['battles']), view

    c.call('Page.navigate', dict(url=url + '/?lang=zh-CN'))
    wait("!!window.SA?.Editor && !!document.querySelector('.title-skip:enabled')", 75)
    click('.title-skip:enabled')
    garage = "SA.current==='garage' && !document.querySelector('.title') && btn()?.matches('.ed-chem') && document.querySelector('#modal').hidden"
    arena = "SA.current==='arena' && !document.querySelector('.title') && document.querySelector('#modal').hidden && !!document.querySelector('.ar-garage .px-hot')"
    wait(garage)
    # 只在临时档安装同一辆预设车并生成普通排期。友谊赛不向玩家档结算。
    js("""(()=>{ SA.dev.unlockAll(true);
        const lib=SA.S.Blueprints;
        lib.applyPlan(lib.plan(lib.presets()[4].layout));
        if(!SA.S.save()||!SA.V.stats(SA.S.d.vehicle).canDeploy)throw Error('临时档装车无效');
        SA.nav('arena','friendly',true);
    })()""")
    wait(arena)
    click('.ar-garage .px-hot')
    wait(garage)
    js('rememberGarage()')
    original = js('archive()')
    wait('!!SA.Audio.mix && !!SA.Audio.ctx() && SA.Audio.ctx().state==="running"')
    time.sleep(1.4)
    record(0)
    for i in range(1, count + 1):
        assert not js('enabled()')
        key('KeyV')
        wait('enabled()')
        if i == 1:
            snap('garage')
        assert js('archive()') == original
        js("SA.nav('arena','friendly',true)")
        wait(arena)
        # 固定报名调用内的抽签与变体，随后恢复随机流，实战火控、碰撞和战报仍走原入口。
        js("""(()=>{const entry=SA.S.arenaEntries('friendly')[0];
          const raw=Math.random;let seed=48;
          Math.random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
          try{if(entry.start()===false)throw Error('友谊赛未开始');}
          finally{Math.random=raw;}
        })()""")
        wait("SA.current==='battle' && fight()?.opts.friendlyId && !fight().trial && !!document.querySelector('.dash-deck')")
        js('rememberBattle()')
        if js('!!fight().intro'):
            key('KeyD')
        wait("!fight().intro && fight().t>0 && !document.querySelector('.bt-turn').disabled")
        assert js("!btn() && document.querySelectorAll('.deck-tabs button').length===3")
        key('KeyV')
        assert js("!btn() && !document.querySelector('.bt [aria-keyshortcuts=V]') && !fight().p.turn")
        if i == 1:
            snap('battle')
        prev = js('fight().p.facing')
        key('KeyE')
        wait('!!fight().p.turn')
        if i == 1:
            snap('turn')
        wait('!fight().p.turn && fight().p.facing!==' + str(prev))
        assert js('!btn() && !fight().done') and js('archive()') == original
        assert js('SA.Battle.retreat()'), '撤退未受理'
        wait("fight().done && !!document.querySelector('#modal.friendly-report:not([hidden])')")
        if i == 1:
            snap('report')
        js('SA.UI.closeModal()')
        wait(arena)
        click('.ar-garage .px-hot')
        wait(garage)
        js('rememberGarage()')
        assert not js('errors.length') and js('archive()') == original, (i, js('errors'))
        if i <= 2 or i % 5 == 0 or i == count:
            time.sleep(1.4)
            record(i)
    snap('last')
    for language in ('en', 'zh-CN', None):
        previous = js('performance.timeOrigin')
        if language:
            js('SA.I18n.setLocale(' + json.dumps(language) + ')')
        else:
            c.call('Page.reload', dict(ignoreCache=True))
        wait(f"performance.timeOrigin!=={previous} && !!window.SA?.Editor && !!document.querySelector('.title-go:enabled')", 75)
        assert js('SA.I18n.locale') == (language or 'zh-CN') and js('archive()') == original
        click('.title-go')
        wait(arena)
        click('.ar-garage .px-hot')
        wait(garage)
        assert js('archive()') == original and not js('errors.length')
        key('KeyV')
        wait('enabled()')
        snap('resume-' + (language or 'reload'))
    print('连续友谊赛、战报、语言切换与读档通过', count, flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path)
    parser.add_argument('--rounds', type=int, default=40)
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error('至少一局')
    if args.out:
        args.out.mkdir(exist_ok=True, parents=True)
    with preview_server(Assets) as server, browser() as client:
        check(client, f'http://127.0.0.1:{server.server_port}', args.out, args.rounds)
