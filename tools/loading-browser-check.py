"""用隔离 Chrome 和临时 HTTP 服务验证真实首页加载，不读取用户存档。"""
import argparse
import http.client
import http.server
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse

sys.dont_write_bytecode = True
from html5_game_mcp import CDP
from serve import NoCache

ROOT = pathlib.Path(__file__).resolve().parent.parent
CONFIGS = {'rules', 'ui', 'text', 'modules', 'content', 'stage-cars', 'hulls', 'i18n', 'notice'}
INSTRUMENT = """
window.loadingProbe={headAt:performance.now(),requests:[],errors:[],titleAt:null,paintAt:null,gameAt:null};
const originalOpen=XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open=function(method,url,async=true,...rest){
  loadingProbe.requests.push({method,url:String(url),async});
  return originalOpen.call(this,method,url,async,...rest);
};
addEventListener('error',event=>loadingProbe.errors.push(event.message||'资源错误：'+event.target?.src),true);
addEventListener('unhandledrejection',event=>loadingProbe.errors.push(String(event.reason)));
new MutationObserver(()=>{
  if(loadingProbe.titleAt===null&&document.querySelector('.title-go')&&!document.getElementById('sa-boot-overlay')){
    loadingProbe.titleAt=performance.now();
    const card=document.querySelector('.title');
    loadingProbe.styled=getComputedStyle(card).position==='fixed' && document.querySelector('.title-go').offsetWidth>0;
    loadingProbe.playStylePending=!document.getElementById('sa-play-style')?.sheet;
    const go=getComputedStyle(document.querySelector('.title-go'));
    loadingProbe.buttonSkinned=go.borderImageSource!=='none' && go.borderTopWidth==='8px';
    const css=document.documentElement.style;
    loadingProbe.titleSkins=['ironBtn','ironBtnDn','brass','brassDn','note'].every(k=>css.getPropertyValue('--sk-'+k));
    loadingProbe.deskPending=!css.getPropertyValue('--px-desk');
    requestAnimationFrame(()=>requestAnimationFrame(()=>{loadingProbe.paintAt=performance.now()}));
  }
}).observe(document,{childList:true,subtree:true});
// 标题可见不代表后置模块也执行完了，等待真实入口，不用固定延时推算。
function checkGameFrame(){
  if(window.SA?.Battle?.start&&SA.Editor?.open&&!SA.gameReady) loadingProbe.gameAt=performance.now();
  else requestAnimationFrame(checkGameFrame);
}
requestAnimationFrame(checkGameFrame);
"""


def run_case(name, directory, baseline_ref=None, controlled=False, slow_workshop=False):
    """每个场景独立浏览器档案；旧入口通过内存覆写，不改工作区源码。"""
    overrides = {}
    if baseline_ref:
        def original(relative):
            return subprocess.check_output(
                ['git', '-c', f'safe.directory={ROOT.as_posix()}', 'show', baseline_ref + ':' + relative], cwd=ROOT)
        for relative in ['index.html', 'css/style.css', 'js/orient.js', 'js/config.js', 'js/main.js', 'js/bootstrap.js', 'js/story.js', 'js/i18n.js', 'js/release.js']:
            overrides['/' + relative] = original(relative)
        # 历史首页的控件规则可能仍在标题样式内。未拆分标题的版本则没有这份文件。
        if b'css/title.css' in overrides['/index.html']:
            overrides['/css/title.css'] = original('css/title.css')
        # 绘制脚本与文字画布绑定须来自同一版本，避免单文件时期的首页取到拆分后的控件。
        for relative in ['js/ui-skins.js', 'js/ui-px.js', 'js/text-manager.js', 'js/title.js']:
            if relative.encode() in overrides['/index.html']:
                overrides['/' + relative] = original(relative)
    if controlled:
        # 受控模型仅隔离 Z 盘读取波动；旧、新入口采用同一份内存资源和每请求 40ms 延迟。
        memory = {'/index.html': (directory / 'index.html').read_bytes()}
        for pattern in ['js/*.js', 'config/*.json', 'css/*.css']:
            for file in directory.glob(pattern):
                memory['/' + file.relative_to(directory).as_posix()] = file.read_bytes()
        overrides = {**memory, **overrides}
    workshop = threading.Event()
    resume = threading.Event()
    if slow_workshop:
        # 仅在受控内存快照中模拟线上域名和迟到的车间，不写入正式文件或用户存档。
        overrides['/js/release.js'] += b'\nSA.RELEASE=true; SA.LOCAL_PREVIEW=false;'
        overrides['/js/battle-view.js'] += b"""
;{ const create=SA.BattleView.create;
SA.BattleView.create=api=>(loadingProbe.view=create(api)); }
"""
    # 探针随这次测试的 HTML 一起到达，避免调试器切换目标时错过第一帧。
    html = overrides.get('/index.html') or (directory / 'index.html').read_bytes()
    probe = ('<head><script>(()=>{' + INSTRUMENT + '})();</script>').encode()
    overrides['/index.html'] = html.replace(b'<head>', probe, 1)
    requests = []

    class Handler(NoCache):
        """仅提供只读文件并记录网络请求次数，作者配置不写回磁盘。"""
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(directory), **kwargs)

        def do_GET(self):
            if controlled:
                time.sleep(.04)
            relative = urllib.parse.urlsplit(self.path).path
            requests.append(relative)
            # 延迟腿式绘制和车间。序战双方使用履带，不能因未取得步幅函数而卡在开场。
            if slow_workshop and relative in ('/js/legs.js', '/js/editor.js'):
                workshop.wait(20)
            # 首次让公告在离开标题后才到，第二次让它在继续／重开按钮可用后才到。
            if slow_workshop and relative == '/config/notice.json' and requests.count(relative) <= 2:
                (workshop if requests.count(relative) == 1 else resume).wait(20)
            if slow_workshop and relative == '/js/state.js' and requests.count(relative) > 1:
                resume.wait(20)
            body = overrides.get('/index.html' if relative == '/' else relative)
            if relative.startswith('/__text/load'):
                body = b'{"version":1,"game":"steam-arena","locale":"zh-CN","values":{},"removedElements":[]}'
            if body is None:
                # 关闭临时页面会中断尚未完成的音效预取，不影响已采集的脚本和配置结果。
                try:
                    super().do_GET()
                except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                    if not relative.startswith('/audio/'):
                        raise
                return
            self.send_response(200)
            ext = pathlib.PurePosixPath(relative).suffix
            mime = {'.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json'}.get(ext, 'text/html')
            self.send_header('Content-Type', mime + '; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_args):
            pass

        def do_POST(self):
            # 验收使用生产静态服务与缓存头，但不开放任何作者写接口。
            self.send_error(405)

    chrome = shutil.which('chrome') or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
    with tempfile.TemporaryDirectory(prefix='loading-check-', ignore_cleanup_errors=True) as profile:
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        target = f'http://127.0.0.1:{server.server_port}/'
        active = pathlib.Path(profile, 'DevToolsActivePort')
        browser = subprocess.Popen([chrome, '--headless=new', '--remote-debugging-port=0',
            f'--user-data-dir={profile}', '--mute-audio', '--no-first-run', '--no-default-browser-check', 'about:blank'],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            # 只连接该进程在临时档案中公布的本机端口，并按精确网址核对标签页。
            for _ in range(150):
                if browser.poll() is not None:
                    raise RuntimeError(f'隔离 Chrome 意外退出 {browser.returncode}')
                try:
                    port = int(active.read_text().splitlines()[0])
                    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=1)
                    try:
                        conn.request('GET', '/json/list')
                        pages = json.load(conn.getresponse())
                    finally:
                        conn.close()
                    page = next(item for item in pages if item.get('type') == 'page' and item.get('url') == 'about:blank')
                    break
                except (OSError, ValueError, IndexError, StopIteration, http.client.HTTPException):
                    time.sleep(.1)
            else:
                raise RuntimeError(f'未找到隔离首页 {target}，收到首页请求 {requests.count("/")}')
            cdp = CDP(page['webSocketDebuggerUrl'])
            # 冷启动调试器自身可能比普通点击耗时更久，导航后仍单独核对页面的实际时间点。
            cdp.sock.settimeout(45)
            cdp.call('Page.enable')
            navigation = cdp.call('Page.navigate', {'url': target})
            if navigation.get('errorText'):
                raise RuntimeError(navigation['errorText'])

            def evaluate(expression):
                """一次 CDP 求值取得 JSON，避免持续消费无法终止的事件流。"""
                result = cdp.call('Runtime.evaluate', {'expression': expression, 'returnByValue': True})
                if 'exceptionDetails' in result:
                    raise AssertionError(result['exceptionDetails'])
                return result.get('result', {}).get('value')

            if slow_workshop:
                # 点击真实标题，战斗出现前不得依赖车间。只压缩本次战斗时长，退场走真实回调。
                for _ in range(100):
                    if evaluate("!!window.loadingProbe?.paintAt"):
                        break
                    time.sleep(.05)
                assert evaluate("!document.querySelector('.release-notice-button') && !!SA.noticeReady")
                evaluate("loadingProbe.firstTitle=document.querySelector('.title');document.querySelector('.title-go').click()")
                for _ in range(100):
                    if evaluate("SA.current==='battle' && !!document.querySelector('.bt-canvas-wrap canvas')"):
                        break
                    time.sleep(.05)
                assert evaluate("SA.current==='battle' && !SA.Editor && !SA.LEGLAB && !SA.Terrain && !!SA.gameReady"), requests
                evaluate("loadingProbe.view.teardown(); loadingProbe.view.finishOpening()")
                evaluate("const page=document.querySelector('button.opening-comic');page.click();"
                         "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))")
                assert evaluate("!!document.querySelector('.opening-card #sa-boot-track') && SA.S.d.opening.phase==='duel'")
                workshop.set()

            for _ in range(150):
                if evaluate("!!(window.loadingProbe?.paintAt && loadingProbe.gameAt)"):
                    break
                time.sleep(.1)
            else:
                state = evaluate('({url:location.href,state:document.readyState,probe:window.loadingProbe})')
                raise AssertionError((state, requests[:10]))
            if slow_workshop:
                assert evaluate("SA.current==='garage' && !!SA.LEGLAB && !!SA.TerrainArt && !!SA.StoryDev?.before"
                                " && SA.S.d.opening.phase==='build' && !document.querySelector('.opening-comic')"
                                " && !loadingProbe.firstTitle.querySelector('.release-notice-button')")
            assert evaluate("location.href") == target
            metrics = evaluate("""(()=>({
                title:document.title,titleAt:loadingProbe.titleAt,paintAt:loadingProbe.paintAt,gameAt:loadingProbe.gameAt,errors:loadingProbe.errors,
                requests:loadingProbe.requests,release:SA.RELEASE,styled:loadingProbe.styled,
                headAt:loadingProbe.headAt,documentRequest:performance.getEntriesByType('navigation')[0].requestStart,
                documentResponse:performance.getEntriesByType('navigation')[0].responseStart,
                titleSkins:loadingProbe.titleSkins,deskPending:loadingProbe.deskPending,
                buttonSkinned:loadingProbe.buttonSkinned,controlsRemoved:!document.getElementById('sa-boot-controls'),
                skinReady:['--px-desk','--gear-btn','--sk-paper','--sk-fire'].every(k=>document.documentElement.style.getPropertyValue(k)),
                earlyStyle:loadingProbe.playStylePending,fullStyle:!!document.getElementById('sa-play-style')?.sheet,
                buildReady:!!(SA.BUILD_VIS && SA.BUILD_SYS && SA.BUILD===[SA.BUILD_SYS,SA.BUILD_VIS].join(' / ')),
                domContentLoaded:performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd,
                domInteractive:performance.getEntriesByType('navigation')[0].domInteractive,
                resources:performance.getEntriesByType('resource').filter(e=>/\\/(config|js)\\//.test(e.name))
                  .map(e=>({path:new URL(e.name).pathname,start:e.startTime,end:e.responseEnd,initiator:e.initiatorType}))
            }))()""")
            configs = [item for item in metrics['resources'] if item['path'].startswith('/config/')]
            config_gets = [item for item in metrics['requests'] if item['method'] == 'GET' and '/config/' in item['url']]
            assert len(config_gets) == len(CONFIGS) and {pathlib.PurePosixPath(item['url'].split('?')[0]).stem for item in config_gets} == CONFIGS, config_gets
            if not baseline_ref:
                assert all(item['async'] for item in config_gets), config_gets
            if not baseline_ref and directory == ROOT:
                assert metrics['styled'] and metrics['earlyStyle'] and metrics['fullStyle'], metrics
                assert metrics['titleSkins'] and metrics['deskPending'] and metrics['skinReady'], metrics
                assert metrics['buttonSkinned'] and metrics['controlsRemoved'], metrics
                assert metrics['buildReady'], metrics
                assert requests.count('/css/title.css') == requests.count('/css/style.css') == 1, requests
            assert not metrics['errors'], metrics['errors']
            script_counts = {path: requests.count(path) for path in requests if path.startswith('/js/')}
            assert all(count == 1 for count in script_counts.values()), script_counts
            overlap = sum(1 for i, item in enumerate(configs) for other in configs[i+1:]
                if max(item['start'], other['start']) < min(item['end'], other['end']))
            result = {'case': name, 'title': metrics['title'], 'titleReadyMs': round(metrics['titleAt'], 1),
                'titlePaintMs': round(metrics['paintAt'], 1), 'gameReadyMs': round(metrics['gameAt'], 1),
                'model': '内存资源＋40ms请求延迟' if controlled else '真实磁盘＋项目NoCache服务',
                # 浏览器可能在发出首个请求之前就已等待。分开报告请求、首字节和解析后游戏自身耗时。
                'documentRequestMs': round(metrics['documentRequest'], 1),
                'documentResponseMs': round(metrics['documentResponse'], 1),
                'headMs': round(metrics['headAt'], 1), 'headToTitleMs': round(metrics['titleAt']-metrics['headAt'], 1),
                'domInteractiveMs': round(metrics['domInteractive'], 1),
                'domContentLoadedMs': round(metrics['domContentLoaded'], 1),
                'release': metrics['release'], 'configAsync': all(item['async'] for item in config_gets),
                'configSpanMs': round(max(item['end'] for item in configs)-min(item['start'] for item in configs), 1),
                'overlappingConfigPairs': overlap, 'scriptFiles': len(script_counts),
                'duplicateScriptRequests': 0, 'errors': metrics['errors'], 'configTiming': configs}
            print(json.dumps(result, ensure_ascii=False), flush=True)
            assert not any(path.startswith(('/js/route', '/js/expedition-', '/config/routes')) for path in requests)
            assert evaluate("!SA.Route && !SA.Battle.route && !SA.S.d.route")
            if slow_workshop:
                def reload_title():
                    # 指定的读档脚本放行前，标题已经可以响应。每次刷新使用上一页实际写入的进度。
                    resume.clear()
                    cdp.call('Page.navigate', {'url': target})
                    for _ in range(150):
                        if evaluate("!!window.loadingProbe?.paintAt && !!window.SA?.titlePreview && !SA.S"):
                            return
                        time.sleep(.05)
                    raise AssertionError('刷新时标题仍在等待正式读档')

                # 序战退场写入组装档。点重开后先等正式读档，弹窗取消不得改档或吞掉轮次提示。
                reload_title()
                assert evaluate("!SA.titlePreview.duel && !document.querySelector('.title-save').textContent"
                                " && !document.querySelector('.release-notice-button')"
                                " && !!document.querySelector('.title-skip') && !!document.querySelector('.title-new')")
                evaluate("document.querySelector('.title-new').click()")
                assert evaluate("!!document.querySelector('.title-card[aria-busy]') && !document.querySelector('.title-confirm')")
                resume.set()
                for _ in range(150):
                    if evaluate("!!loadingProbe.gameAt && !!document.querySelector('.title-confirm[open]')"):
                        break
                    time.sleep(.05)
                assert evaluate("['.title-confirm','.title-confirm .btn.danger','.title-confirm .panel-body']"
                                ".every(k=>getComputedStyle(document.querySelector(k)).borderImageSource.includes('data:image/'))")
                evaluate("document.querySelector('.title-confirm [autofocus]').click()")
                assert evaluate("document.querySelectorAll('.title .release-notice-button').length===1")
                evaluate("document.querySelector('.title .release-notice-button').click()")
                assert evaluate("!document.querySelector('.release-notice-panel').hidden && document.querySelector('.release-notice-badge').hidden")
                evaluate("document.querySelector('.title .release-notice-button').click()")
                assert evaluate("!!loadingProbe.gameAt && !loadingProbe.errors.length && !SA.current"
                                " && !document.querySelector('.title-confirm[open]') && !!document.querySelector('.title-save').textContent"
                                " && JSON.parse(localStorage.getItem('steam_arena_save_v4')).opening.phase==='build'")

                # 采用游戏实际第三胜的赛程，置于尚未看完教学的阶段。先继续或重开不必等待赛程判定，
                # 跳过必须等正式读档，确认时不能挪动玩家正要点击的按钮。
                assert evaluate("""(() => {
                    if(!SA.S.skipTutorial()) return false;
                    delete SA.S.d.opening.skipped;
                    delete SA.S.d.camp.leagueIntro;
                    return SA.S.canSkipTutorial() && SA.S.save();
                })()""")
                reload_title()
                assert evaluate("""(() => {
                    const skip=document.querySelector('.title-skip-slot');
                    loadingProbe.buttons=['.title-go','.title-new'].map(k=>document.querySelector(k).getBoundingClientRect());
                    skip.click();
                    return !document.querySelector('.title-skip') && skip.disabled && getComputedStyle(skip).visibility==='hidden'
                        && !document.querySelector('.title-card[aria-busy]') && !!document.querySelector('.title-new');
                })()""")
                resume.set()
                for _ in range(150):
                    if evaluate("!!loadingProbe.gameAt"):
                        break
                    time.sleep(.05)
                assert evaluate("!!loadingProbe.gameAt && !loadingProbe.errors.length && !SA.current && SA.S.canSkipTutorial()"
                                " && getComputedStyle(document.querySelector('.title-skip:enabled')).visibility==='visible'"
                                " && ['.title-go','.title-new'].every((k,i)=>{const r=document.querySelector(k).getBoundingClientRect();"
                                "return r.x===loadingProbe.buttons[i].x && r.y===loadingProbe.buttons[i].y})")

                # 同样缺少教学标记的通关旧档没有跳过资格，不能显示可点击的跳过按钮。
                assert evaluate("""(() => {
                    const ch=SA.CAMPAIGN.length-1;
                    Object.assign(SA.S.d.camp,{ch,st:SA.CAMPAIGN[ch].stages.length,done:true});
                    return !SA.S.canSkipTutorial() && SA.S.save();
                })()""")
                reload_title()
                resume.set()
                for _ in range(150):
                    if evaluate("!!loadingProbe.gameAt"):
                        break
                    time.sleep(.05)
                assert evaluate("!!loadingProbe.gameAt && !loadingProbe.errors.length && !SA.current && !SA.S.canSkipTutorial()"
                                " && !document.querySelector('.title-skip') && !!document.querySelector('.title-new')")

                # 用游戏自己的重开写入合法序战档。刷新后暂缓正式读档，模拟另一页刚改变跳过资格。
                assert evaluate("SA.S.restartGame()")
                reload_title()
                assert evaluate("SA.titlePreview.duel && !!document.querySelector('.title-skip')")
                assert evaluate("""(() => {
                    const key='steam_arena_save_v4', data=JSON.parse(localStorage.getItem(key));
                    document.querySelector('.title-skip').click();
                    if(data.opening.phase!=='duel'||!document.querySelector('.title-card[aria-busy]')) return false;
                    data.opening.skipped=true;
                    localStorage.setItem(key, JSON.stringify(data));
                    return true;
                })()""")
                resume.set()
                for _ in range(150):
                    if evaluate("!!loadingProbe.gameAt"):
                        break
                    time.sleep(.05)
                assert evaluate("!!loadingProbe.gameAt && !loadingProbe.errors.length && !SA.current"
                                " && SA.S.d.opening.skipped && SA.S.d.opening.phase==='duel'"
                                " && !!document.querySelector('.title-go') && !document.querySelector('.title-skip,.title-card[aria-busy]')")
            return result
        finally:
            resume.set()
            workshop.set()
            if "cdp" in locals():
                cdp.close()
            browser.terminate()
            browser.wait(timeout=10)
            server.shutdown()
            server.server_close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--release-root', type=pathlib.Path)
    parser.add_argument('--release-only', action='store_true', help='只复验发行启动')
    parser.add_argument('--controlled', action='store_true', help='对比内存资源与固定40ms延迟模型')
    parser.add_argument('--baseline-ref', help='可选旧同步加载版本 Git 引用；默认仅验当前版本，不猜测历史提交')
    args = parser.parse_args()
    if not args.release_only:
        if args.baseline_ref:
            run_case('原加载方案', ROOT, baseline_ref=args.baseline_ref, controlled=args.controlled)
        run_case('新加载方案', ROOT, controlled=args.controlled)
        if args.controlled:
            run_case('模拟线上车间迟到', ROOT, controlled=True, slow_workshop=True)
    if args.release_root and not args.controlled:
        assert run_case('发行包', args.release_root)['release'] is True
