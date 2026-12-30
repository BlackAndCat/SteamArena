"""用独立 Chrome 与临时配置检查文字首帧、画布、F8 悬浮编辑、缓存隔离与保存重试。"""
import http.server
import json
import os
import pathlib
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.request
from unittest.mock import patch

import serve
from html5_game_mcp import CDP


ROOT = pathlib.Path(__file__).resolve().parent.parent
# 启动层撤下后，立即记录真实标题的首个可见帧，不等文案或隐藏状态符合预期。
FIRST_VISIBLE_PROBE = b'''<script>
document.addEventListener('DOMContentLoaded',()=>{
  const first=()=>{
    const title=document.querySelector('.title-name'),sub=document.querySelector('.title-sub');
    if(document.getElementById('sa-boot-overlay') || !title?.checkVisibility({opacityProperty:true,visibilityProperty:true}))
      return requestAnimationFrame(first);
    window.__firstGameVisible={title:title.textContent,removed:sub?getComputedStyle(sub).display==='none':false};
  };
  requestAnimationFrame(first);
},{once:true});</script>'''
HTML = '''<!doctype html><html><head><meta charset="utf-8"><style id="sa-text-startup-hide">body{opacity:0!important}</style><style>
.home-hint{opacity:0;pointer-events:none}.home-car:hover .home-hint{opacity:1}
</style></head><body><div id="screen"><div id="target" data-text-key="fixture:target">原文字</div>
<div class="home-car" id="car">车<div class="home-hint" id="hint">提示原文</div></div>
<div id="titled" title="原生提示">标题</div><div class="ar-title" id="art"></div><div id="bound"></div></div>
<script src="/js/config.js"></script><script src="/js/text-manager.js"></script><script src="/js/palette.js"></script>
<script src="/js/ui-skins.js"></script>
<script src="/js/ui-px.js"></script><script>document.getElementById('bound').title=SA.Config.text('page_title');
SA.Text.init({game:'steam-arena',locale:'zh-CN',page:'fixture'});
document.addEventListener('DOMContentLoaded',()=>{document.getElementById('art').append(SA.PX.ui.img(SA.PX.brush('原题',22,SA.PX.INK,'#b59c6c',3),2));});
function firstVisible(){if(getComputedStyle(document.body).opacity==='1')window.firstVisibleText=document.getElementById('target').textContent;else requestAnimationFrame(firstVisible)}
requestAnimationFrame(firstVisible);</script></body></html>'''


class Handler(serve.NoCache):
    """使用真实的文字保存协议，其他写接口一律关闭。"""
    game_delay = .3
    reject_once = False
    save_attempts = 0

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        path = self.path.partition('?')[0]
        if path == '/fixture':
            body = HTML.encode()
            kind = 'text/html'
        elif path == '/':
            body = (ROOT / 'index.html').read_bytes().replace(b'<head>', b'<head>' + FIRST_VISIBLE_PROBE, 1)
            kind = 'text/html'
        elif path == '/config/text.json':
            time.sleep(self.game_delay)
            body = pathlib.Path(serve.TEXT_FILE).read_bytes()
            kind = 'application/json'
        elif path == '/js/text-manager.js' and os.environ.get('TEXT_MANAGER_SOURCE'):
            body = pathlib.Path(os.environ['TEXT_MANAGER_SOURCE']).read_bytes()
            kind = 'text/javascript'
        else:
            if path == '/js/main.js':
                time.sleep(.3)
            try:
                return http.server.SimpleHTTPRequestHandler.do_GET(self)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                # 切换测试页面会取消旧页面尚未完成的音效预取。
                if not path.startswith('/audio/'):
                    raise
                return
        self.send_response(200)
        self.send_header('Content-Type', kind + '; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args):
        pass

    def do_POST(self):
        if self.path != '/__text/save':
            self.send_error(404)
            return
        Handler.save_attempts += 1
        if Handler.reject_once:
            Handler.reject_once = False
            self.send_error(503)
            return
        super().do_POST()


def run():
    """正式配置只读作底稿，写入副本和浏览器存储相互隔离。"""
    chrome = shutil.which('chrome') or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
    with tempfile.TemporaryDirectory(prefix='page-manager-', ignore_cleanup_errors=True) as folder, \
            patch.object(serve, 'TEXT_FILE', os.path.join(folder, 'text.json')):
        def prepare(values, removed=()):
            """只替换本项需要的字段，保留当前完整的剧情和角色配置。"""
            source = json.loads((ROOT / 'config/text.json').read_text(encoding='utf-8'))
            source['values'].update(values)
            source['removedElements'].extend(removed)
            pathlib.Path(serve.TEXT_FILE).write_text(json.dumps(source, ensure_ascii=False), encoding='utf-8')

        prepare({'fixture:target': '选中版本'})
        server = serve.PreviewServer(('127.0.0.1', 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        profile = pathlib.Path(folder, 'profile')
        active = profile / 'DevToolsActivePort'
        browser = subprocess.Popen([chrome, '--headless=new', '--mute-audio', '--remote-debugging-port=0',
            f'--user-data-dir={profile}', '--no-first-run', '--no-default-browser-check', 'about:blank'],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                try:
                    port = int(active.read_text().splitlines()[0])
                    pages = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json', timeout=1))
                    page = next(item for item in pages if item.get('type') == 'page' and item.get('url') == 'about:blank')
                    break
                except (OSError, ValueError, IndexError, StopIteration):
                    time.sleep(.1)
            else:
                raise RuntimeError('隔离 Chrome 启动失败')
            cdp = CDP(page['webSocketDebuggerUrl'])
            cdp.sock.settimeout(45)
            cdp.call('Page.enable')

            def evaluate(expression):
                result = cdp.call('Runtime.evaluate', {'expression': expression, 'returnByValue': True, 'awaitPromise': True})
                if 'exceptionDetails' in result:
                    raise AssertionError(result['exceptionDetails'])
                return result.get('result', {}).get('value')

            def navigate(path):
                """每次导航核对完整网址，防止把前一页的就绪状态当作新页。"""
                url = f'http://127.0.0.1:{server.server_port}{path}'
                navigation = cdp.call('Page.navigate', {'url': url})
                assert not navigation.get('errorText'), navigation
                ready = 'window.firstVisibleText!=null' if path.startswith('/fixture') else 'window.__firstGameVisible && !!window.SA?.Arena && !SA.gameReady'
                for _ in range(400):
                    if evaluate(f"location.href==={json.dumps(url)} && document.readyState==='complete' && ({ready})"):
                        return
                    time.sleep(.1)
                state = evaluate("({url:location.href,error:window.SA_CONFIG_ERROR,first:window.__firstGameVisible,ready:!!window.SA?.gameReady,screen:window.SA?.current})")
                raise AssertionError(f'等待页面失败：{path}，{state}')

            def legacy(cache):
                evaluate("localStorage.setItem('sa-text-steam-arena-zh-CN',JSON.stringify(" + json.dumps(cache, ensure_ascii=False) + "))")

            navigate('/fixture')
            value = evaluate('''(async()=>{
              await SA.Text.ready;
              const first=window.firstVisibleText;
              SA.Text.enterEdit();
              const canvas=document.querySelector('#art canvas');
              canvas.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
              const input=document.querySelector('#sa-text-manager textarea');
              const canvasValue=input.value;
              input.value='新标题三字'; input.dispatchEvent(new Event('input',{bubbles:true}));
              const changed=canvas.width;
              const saved=(await SA.Text.save()).ok && !SA.Text.hasPending();
              document.querySelector('[data-text-action="remove-text"]').click();
              const removed=canvas.width, pending=SA.Text.hasPending();
              SA.Text.reset();
              const restored=canvas.width, reset=!SA.Text.hasPending();
              const car=document.getElementById('car');
              car.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
              document.dispatchEvent(new KeyboardEvent('keydown',{key:'F8',bubbles:true}));
              const pinned=getComputedStyle(document.getElementById('hint')).opacity;
              document.getElementById('hint').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
              const hintEditable=input.value;
              input.value='固定后编辑'; input.dispatchEvent(new Event('input',{bubbles:true}));
              const hintChanged=document.getElementById('hint').textContent;
              const edited=SA.Text.hasPending();
              document.dispatchEvent(new KeyboardEvent('keydown',{key:'F8',bubbles:true}));
              const released=getComputedStyle(document.getElementById('hint')).opacity;
              const titled=document.getElementById('titled');
              titled.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
              document.dispatchEvent(new KeyboardEvent('keydown',{key:'F8',bubbles:true}));
              const mirror=document.querySelector('[data-sa-text-mirror]');
              mirror?.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
              const titleEditable=input.value;
              input.value='新提示'; input.dispatchEvent(new Event('input',{bubbles:true}));
              const titleChanged=titled.title;
              const savedHints=(await SA.Text.save()).ok && !SA.Text.hasPending();
              SA.Text.exitEdit();
              return {first,canvasValue,changed,saved,pending,removed,restored,reset,
                pinned,released,hintEditable,hintChanged,edited,titleEditable,titleChanged,savedHints,
                mirrorGone:!document.querySelector('[data-sa-text-mirror]')};
            })()''')
            assert value['first'] == '选中版本' and value['canvasValue'] == '原题', value
            assert value['saved'] and value['pending'] and value['reset'] and value['edited'] and value['savedHints'], value
            assert value['removed'] < value['changed'] == value['restored'], value
            assert value['hintEditable'] == '提示原文' and value['hintChanged'] == '固定后编辑', value
            assert value['titleEditable'] == '原生提示' and value['titleChanged'] == '新提示' and value['mirrorGone'], value
            assert value['pinned'] == '1' and value['released'] == '0', value
            navigate('/fixture?mode=reload')
            reloaded = evaluate('''({first:window.firstVisibleText,pending:SA.Text.hasPending(),
              title:document.getElementById('titled').title,hint:document.getElementById('hint').textContent,
              width:document.querySelector('#art canvas').width})''')
            assert reloaded == {'first': '选中版本', 'pending': False, 'title': '新提示',
                                'hint': '固定后编辑', 'width': value['changed']}, reloaded
            value['reload'] = reloaded
            # 界面模板绑定的 title 也必须从悬浮镜像选回原属性，撤销后沿用模板原文。
            bound = evaluate('''(()=>{
              SA.Text.enterEdit();
              const el=document.getElementById('bound'), original=el.title;
              el.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
              document.dispatchEvent(new KeyboardEvent('keydown',{key:'F8',bubbles:true}));
              document.querySelector('[data-sa-text-mirror]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
              const input=document.querySelector('#sa-text-manager textarea'), before=input.value;
              const key=document.querySelector('#sa-text-manager .sa-text-editor small').textContent;
              input.value='新提示';input.dispatchEvent(new Event('input',{bubbles:true}));
              const changed=el.title;
              SA.Text.reset();SA.Text.exitEdit();
              return {key,before,original,changed,restored:el.title};
            })()''')
            assert bound['key'].startswith('ui:page_title') and bound['changed'] == '新提示', bound
            assert bound['original'] == bound['before'] == bound['restored'], bound
            # 旧缓存不参与首帧和当前稿，打开页面也不得自动提交覆盖正式文件。
            draft = pathlib.Path(serve.TEXT_FILE)
            original, attempts = draft.read_bytes(), Handler.save_attempts
            for mode, stale in [('legacy', '旧版草稿'), ('dirty', '未保存编辑')]:
                cache = {'version': 1, 'dirty': True, 'values': {'fixture:target': stale}, 'removedElements': []}
                if mode == 'dirty':
                    cache['history'] = [{'values': {'fixture:target': '原文字'}, 'removedElements': []}]
                legacy(cache)
                navigate('/fixture?mode=' + mode)
                check = evaluate('''({first:window.firstVisibleText,text:document.getElementById('target').textContent,
                                    pending:SA.Text.hasPending()})''')
                assert check == {'first': '选中版本', 'text': '选中版本', 'pending': False}, (mode, check)
                assert Handler.save_attempts == attempts and draft.read_bytes() == original
                value[mode] = check
            # 首次提交失败后保留本页输入，拒绝外来快照；重试成功后带着旧缓存再打开。
            Handler.reject_once = True
            failed = evaluate('''(async()=>{
              SA.Text.set('fixture:target','固定后编辑');
              const saved=await SA.Text.save(), loaded=await SA.Text.load(SA.Config.get('text'));
              return {ok:saved.ok,loaded,pending:SA.Text.hasPending(),text:document.getElementById('target').textContent};
            })()''')
            assert failed == {'ok': False, 'loaded': False, 'pending': True, 'text': '固定后编辑'}, failed
            assert Handler.save_attempts == attempts + 1 and draft.read_bytes() == original
            assert evaluate('''(async()=> (await SA.Text.save()).ok && !SA.Text.hasPending())()''')
            navigate('/fixture?mode=retry')
            assert evaluate("window.firstVisibleText==='固定后编辑' && !SA.Text.hasPending()")
            assert Handler.save_attempts == attempts + 2
            assert json.loads(draft.read_bytes())['values']['fixture:target'] == '固定后编辑'
            evaluate("localStorage.removeItem('sa-text-steam-arena-zh-CN')")
            # 标题默认跟随界面模板。通过真实的元素删除操作读出两个路径，构造已有的单页覆盖稿。
            prepare({})
            navigate('/?editText')
            # 用浏览器的鼠标输入命中真实标题，检查选字框拿到模板键和文字。
            point = evaluate('''(async()=>{
              SA.Text.enterEdit(); await new Promise(requestAnimationFrame);
              const rect=document.querySelector('.title-name').getBoundingClientRect();
              return {x:rect.x+rect.width/3,y:rect.y+rect.height/2};
            })()''')
            for event in ('mousePressed', 'mouseReleased'):
                cdp.call('Input.dispatchMouseEvent', {'type': event, **point, 'button': 'left', 'clickCount': 1})
            selected = evaluate('''({key:document.querySelector('#sa-text-manager .sa-text-editor small').textContent,
                text:document.querySelector('#sa-text-manager textarea').value,title:document.querySelector('.title-name').textContent})''')
            assert selected['key'].startswith('ui:') and selected['text'] == selected['title'], selected
            captured = evaluate('''(async()=>{
              for(const selector of ['.title-name','.title-sub']){
                document.querySelector(selector).dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
                document.querySelector('[data-text-action="remove-element"]').click();
              }
              const saved=await SA.Text.save();
              return {title:saved.document?.removedElements.at(-2),removed:saved.document?.removedElements.at(-1),error:saved.error?.message};
            })()''')
            assert '.title-name:' in captured.get('title', '') and '.title-sub:' in captured.get('removed', ''), captured
            for mode in ('clean', 'dirty'):
                expected = '真实入口已编辑' if mode == 'clean' else selected['title']
                values = {'dom:' + captured['title'] + '::text:0': '真实入口已编辑' if mode == 'clean' else '真实入口草稿'}
                removed = [captured['removed']]
                if mode == 'clean':
                    prepare(values, removed)
                else:
                    prepare({})
                    legacy({'version': 1, 'game': 'steam-arena', 'locale': 'zh-CN',
                            'dirty': True, 'values': values, 'removedElements': removed})
                original, attempts = draft.read_bytes(), Handler.save_attempts
                navigate('/?editText&mode=' + mode)
                actual = evaluate('''({first:window.__firstGameVisible,title:document.querySelector('.title-name')?.textContent,
                  removed:getComputedStyle(document.querySelector('.title-sub')).display==='none',pending:SA.Text.hasPending()})''')
                assert actual.get('first') == {'title': expected, 'removed': mode == 'clean'}, (mode, actual)
                assert actual['title'] == expected and actual['removed'] == (mode == 'clean') and not actual['pending'], (mode, actual)
                assert Handler.save_attempts == attempts and draft.read_bytes() == original
                value['game_' + mode] = actual
            evaluate("localStorage.removeItem('sa-text-steam-arena-zh-CN')")
            # 黑板当前使用可选中的场次名、数字画布和奖励栏。由用户实际选字动作取得路径。
            arena_keys = evaluate('''(async()=>{
              SA.nav('arena','camp');
              await new Promise(r=>setTimeout(r,100));
              document.querySelector('.ch-row.on').click();
              await new Promise(requestAnimationFrame); SA.Text.enterEdit();
              const pick=el=>{el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
                return document.querySelector('#sa-text-manager .sa-text-editor small').textContent};
              const title=document.querySelector('.ar-title.challenge-title'), originalKick=title.textContent;
              const kick=pick(title);
              const num=document.querySelector('.ar-poster canvas.px-n[data-sa-text-editable]');
              const canvas=pick(num);
              pick(document.querySelector('.challenge-reward-head'));
              document.querySelector('[data-text-action="remove-element"]').click();
              const saved=await SA.Text.save();
              return {kick,originalKick,canvas,removed:saved.document?.removedElements.at(-1),
                original:num.width,width:SA.PX.ui.num('1234567').width,error:saved.error?.message};
            })()''')
            assert arena_keys.get('removed') and arena_keys['kick'].startswith('dom:') and arena_keys['canvas'].startswith('canvas:'), arena_keys
            assert all('.yard-board.down:' in arena_keys[k] for k in ('kick', 'canvas', 'removed')), arena_keys
            assert arena_keys['original'] != arena_keys['width'], arena_keys
            kick, canvas, removed = (arena_keys[k] for k in ('kick', 'canvas', 'removed'))
            # 同一屏的其他页面即使结构完全相同，也不能改字或隐藏当前页面的元素。
            other_kick = kick.replace('dom:main::', 'dom:fixture::')
            other_removed = removed.replace('main::', 'fixture::')
            assert other_kick != kick and other_removed != removed, arena_keys
            current = {kick: '编辑后的场次', canvas: '1234567'}
            arena_check = {}
            for label, delay, values, hidden, expected in [
                ('instant-load', 0, current, [removed], '编辑后的场次'),
                ('delayed-load', .3, current, [removed], '编辑后的场次'),
                ('other-page', .3, {other_kick: '过期展开稿', canvas: '1234567'}, [other_removed], arena_keys['originalKick']),
                ('mixed-keys', .3, {**current, other_kick: '不应盖掉展开稿'}, [removed, other_removed], '编辑后的场次'),
                ('top-empty-clear', .3, {**current, kick: '', other_kick: '过期展开稿'}, [removed], '')]:
                Handler.game_delay = delay
                prepare(values, hidden)
                navigate('/?editText&mode=' + label)
                # 在同一帧中挂载，等变更观察器处理完再读取，避免把 30 毫秒展开计时误算为首帧。
                arena = evaluate('''(async()=>{
                  const read=()=>({down:document.querySelector('.yard-board').classList.contains('down'),
                    kick:document.querySelector('.ar-title.challenge-title').textContent,
                    canvas:document.querySelector('.ar-poster canvas.px-n[data-sa-text-editable]').width,
                    hidden:getComputedStyle(document.querySelector('.challenge-reward-head')).display==='none'});
                  const pick=()=>{SA.Text.enterEdit();
                    document.querySelector('.ar-title.challenge-title').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
                    const key=document.querySelector('#sa-text-manager .sa-text-editor small').textContent;
                    SA.Text.exitEdit();return key};
                  await new Promise(requestAnimationFrame);
                  SA.nav('arena','camp'); await new Promise(queueMicrotask);
                  const first=read(), firstKey=pick();
                  await new Promise(r=>setTimeout(r,100));
                  const afterDown=read(), afterDownKey=pick();
                  const row=document.querySelector('.ch-row.on');
                  row.click(); await new Promise(requestAnimationFrame);
                  if(row.isConnected)throw new Error('点击当前关没有触发重绘');
                  const afterSwitch=read(), afterSwitchKey=pick();
                  SA.nav('arena','camp',true); await new Promise(requestAnimationFrame);
                  const instant=read(), instantKey=pick();
                  return {first,afterDown,afterSwitch,instant,keys:[firstKey,afterDownKey,afterSwitchKey,instantKey]};
                })()''')
                for phase in ('first', 'afterDown', 'afterSwitch', 'instant'):
                    assert arena[phase]['kick'] == expected, (label, phase, arena)
                    assert arena[phase]['hidden'] == (removed in hidden), (label, phase, arena)
                    assert arena[phase]['canvas'] == arena_keys['width'], (label, phase, arena)
                assert not arena['first']['down'] and arena['afterDown']['down'] and arena['instant']['down'], (label, arena)
                assert arena['keys'] == [kick] * 4, (label, arena)
                arena_check[label] = arena
            value['arena_first_open'] = arena_check
            print(json.dumps(value, ensure_ascii=False))
        finally:
            browser.terminate()
            browser.wait(timeout=10)
            server.shutdown()
            server.server_close()


if __name__ == '__main__':
    run()
