"""四种底盘由隔离首车车间进入乡野平地，一倍速连续掉头。默认保留每车 1,800 帧。
用 --intro 走完整入场。游戏回调、浏览器时间戳与两次实际进入回调的间隔分别统计。
"""
import argparse
import json
import pathlib
import runpy
import subprocess
import time

from browser_probe import ROOT, browser, evaluate, preview_server

# 共用桌面静态白名单、短音频头表、临时资料和静音 Chrome。试驾档只存在本页。
Assets = runpy.run_path(str(ROOT / 'tools/desktop-experience-check.py'))['Assets']
GARAGE = '/?feel=1&chem=b&garage=1&terrain=parade&convoy=1&steam=jet'

# 空槽读取包含序战。走正式结算进入首车装配，不使用数值工具的无序战存档。
PREPARE = r"""(() => {
  if (!SA.S.previewOnly) throw Error('首车测试须在隔离入口运行');
  SA.S.load({preview:true});
  if (!SA.S.finishOpeningDuel() || !SA.Camp.inPasture()) throw Error('首车条件不符');
  const q=window.turnCheck={frames:[],intro:[],inputs:[],errors:[],prep:[],gaps:[]};
  addEventListener('error',e=>q.errors.push(String(e.error?.stack || e.message)));
  addEventListener('unhandledrejection',e=>q.errors.push(String(e.reason)));
  // 正式战斗循环会自行捕获异常。保留控制台输出，同时让该轮检查失败。
  const report=console.error;
  console.error=(...args)=>{q.errors.push(String(args[0]?.stack||args[0]));report.apply(console,args);};
  const idle=window.requestIdleCallback;
  if (idle) window.requestIdleCallback=(fn,opts)=>idle(deadline=>{
    const t=performance.now();
    fn(deadline);
    q.prep.push(performance.now()-t);
  },opts);
  SA.Editor.open('mods');
  q.saved=()=>JSON.stringify([SA.S.d,localStorage.getItem('steam_arena_save_v4'),localStorage.getItem('steam_arena_blueprints_v2')]);
  q.before=q.saved();
  let last=performance.now();
  function gap() {
    if (q.started) return;
    const t=performance.now();
    q.gaps.push(t-last); last=t;
    requestAnimationFrame(gap);
  }
  requestAnimationFrame(gap);
})()"""

# 只包住战斗自己的循环。原时间戳原样传入，掉头资格和转速均由正式固定步决定。
MEASURE = r"""(({id,car,intro,n})=>{
  const q=window.turnCheck, d=SA.Battle.debug;
  q.started=true;
  if (q.before!==q.saved() || SA.current!=='garage') throw Error('整备期间档案变化');
  delete q.before; delete q.saved;
  const o=SA.CampUI.terrainTrial('flat',id==='quad'||id==='twin');
  o.trial.vehicle=car;
  if (id==='twin'||id==='heavy') o.trial.selected='cannon_heavy';
  const raf=requestAnimationFrame.bind(window), draw=SA.TurnView.draw;
  let b,loop,prevStamp,prevStart,turn;
  SA.TurnView.draw=function(...args){
    const t=performance.now(), result=draw.apply(this,args);
    turn=(turn??0)+performance.now()-t;
    return result;
  };
  window.requestAnimationFrame=fn=>{
    if (fn.name!=='loop'||(loop&&fn!==loop)) return raf(fn);
    loop=fn;
    return raf(ts=>{
      if (d.B!==b || b.done || q.done) { q.done=true; return; }
      const rows=b.intro?q.intro:q.frames, before=b.t;
      if (d.canTurn()) {
        if (!d.requestTurn()) throw Error('掉头请求丢失');
        q.inputs.push([q.frames.length,b.t,b.p.facing]);
      }
      turn=null;
      const t=performance.now();
      fn(ts);
      rows.push({wall:performance.now()-t,turn,steps:Math.round(60*(b.t-before)),facing:b.p.facing,
        stamp:ts-(prevStamp??ts),gap:t-(prevStart??t)});
      prevStamp=ts; prevStart=t;
      if (q.frames.length===n) q.done=true;
    });
  };
  SA.Battle.start(o);
  b=d.B;
  if (!b || b.trial.seed!==48) throw Error('试驾票据不符');
  b.fireMode='manual'; b.replayDriver=()=>{};
  if (!intro && b.intro) {
    for (const type of ['keydown','keyup']) document.body.dispatchEvent(
      new KeyboardEvent(type,{code:'KeyD',key:'d',bubbles:true,cancelable:true}));
    if (b.intro || b.keys.right) throw Error('未跳过入场或油门未释放');
  }
  return [SA.BUILD,b.p.chassisId,b.p.mass];
})"""


def check(origin, name, car, args):
    """每辆车另启浏览器。可选输出保留冷段和稳定段的所有原始帧，供复验异常间隔。"""
    with browser() as client:
        client.call('Page.enable')
        client.call('Emulation.setDeviceMetricsOverride', dict(width=1280, height=800, mobile=False, deviceScaleFactor=1))
        client.call('Page.navigate', dict(url=origin + GARAGE))
        deadline = time.monotonic() + 75
        while not evaluate(client, "window.SA?.current==='garage' && !!SA.Battle?.debug && !!SA.TurnView"):
            if time.monotonic() > deadline:
                raise TimeoutError(name)
            time.sleep(.08)
        evaluate(client, PREPARE)
        time.sleep(1.25)
        data = dict(id=name, car=car, n=args.frames, intro=args.intro)
        meta = evaluate(client, MEASURE + '(' + json.dumps(data) + ')')
        deadline = time.monotonic() + 45 + args.frames * .12
        while not evaluate(client, 'turnCheck.done || turnCheck.errors.length>0'):
            if time.monotonic() > deadline:
                raise TimeoutError(evaluate(client, '[turnCheck.frames.length,turnCheck.intro.length,turnCheck.errors]'))
            time.sleep(.2)
        sample = evaluate(client, 'turnCheck')
    sample['meta'] = meta
    if args.out:
        (args.out / (name + '.json')).write_text(json.dumps(sample, ensure_ascii=False), encoding='utf-8')
    rows = sample['frames']
    assert not sample['errors'] and len(rows) == args.frames, (name, sample['errors'], len(rows))
    assert bool(sample['intro']) == args.intro and len(sample['inputs']) >= 2
    assert {r['facing'] for r in rows} == {-1, 1}
    active = [(i, r) for i, r in enumerate(rows) if r['turn'] is not None]
    steady = sorted(r['wall'] for i, r in active if i >= 120)
    assert steady and active[0][0] < 120
    seq = sample['intro'] + rows
    print(name, meta[1:], '首帧', round(seq[0]['wall'], 2), '首次转向', round(active[0][1]['wall'], 2),
          '转向画笔', round(active[0][1]['turn'], 2), '次数', len(sample['inputs']), '投影帧', len(active),
          '稳定 P90', round(steady[int(.9 * (len(steady) - 1))], 2), '稳定最慢', round(steady[-1], 2),
          '最大实际间隔', round(max(r['gap'] for r in seq), 2), '最大时间戳间隔', round(max(r['stamp'] for r in seq), 2),
          '车间空闲回调最长', round(max(sample['prep'], default=0), 2), '车间最大间隔', round(max(sample['gaps'], default=0), 2),
          flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--frames', type=int, default=1800)
    parser.add_argument('--intro', action='store_true')
    parser.add_argument('--out', type=pathlib.Path)
    args = parser.parse_args()
    if args.frames < 260:
        parser.error('至少 260 帧以覆盖两次掉头和稳定段')
    if args.out:
        args.out.mkdir(exist_ok=True, parents=True)
    # 直接取承重回归的实车，免去另存四套容易漂移的装配数据。
    fleet = json.loads(subprocess.check_output(['node', '-e', """
      const {vehicle}=require('./tools/terrain-support-check'), lab=require('./tools/terrain-check').lab();
      console.log(JSON.stringify(Object.fromEntries(['track','heavy','quad','twin'].map(
        (id,i)=>[id,vehicle(lab,i>=2,!!(i%2))]))));
    """], cwd=ROOT))
    with preview_server(Assets) as server:
        for name, car in fleet.items():
            check(f'http://127.0.0.1:{server.server_port}', name, car, args)
