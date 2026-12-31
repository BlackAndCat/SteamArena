"""独立的浏览器验收会话。只监听回环地址，使用临时浏览器资料，实验室页面不能访问本机玩家存档。"""
import contextlib
import http.client
import json
import pathlib
import shutil
import subprocess
import tempfile
import threading
import time
from http.server import SimpleHTTPRequestHandler
from urllib.parse import urlsplit

from html5_game_mcp import CDP
from serve import MODULE_SAVE_LOCK, PreviewServer

ROOT = pathlib.Path(__file__).resolve().parent.parent


def audio_assets(root=ROOT, examples=False):
    """只授权主线的两张清单和通过头表的短件。示例页可另取示例音，禁止读原曲和本机参考库。"""
    folder = root / 'tools/audio-orchestra'
    files = {folder / 'music.json', folder / 'sfx.json'}
    heads = json.loads((folder / 'headers.json').read_text(encoding='utf-8'))
    sounds = json.loads((folder / 'sfx.json').read_text(encoding='utf-8'))['sounds']
    tracks = json.loads((folder / 'music.json').read_text(encoding='utf-8'))['tracks']
    parts = [p for k, spec in sounds.items() if examples or not k.startswith('mod.') for p in spec['variants']]
    parts += [p for t in tracks if not t.get('auditionOnly') for p in t['parts']]
    for part in parts:
        if part.get('auditionOnly'):
            continue
        name = part['file']
        head = heads[name]
        item = (root / name).resolve()
        if (not item.is_relative_to(root) or item.suffix not in ('.wav', '.ogg', '.opus')
                or 'generated/war/' in name or not head['format'] or head['rate'] <= 0
                or head['channels'] not in (1, 2) or not 0 < head['seconds'] < 30
                or item.stat().st_size != head['bytes']):
            raise ValueError(name)
        files.add(item)
    return files


def evaluate(cdp, source):
    """等待本次脚本及其异步操作完成，保留浏览器给出的原始报错位置。"""
    reply = cdp.call('Runtime.evaluate', {'expression': source, 'returnByValue': True, 'awaitPromise': True})
    if 'exceptionDetails' in reply:
        raise AssertionError(reply['result'].get('description', reply['exceptionDetails']))
    return reply['result'].get('value')


def wait_for_lab(cdp, name, timeout=45):
    """多项回归并发时按实际加载条件继续，脚本报错、入口缺失和超时分别定位。"""
    deadline = time.monotonic() + timeout
    key = json.dumps(name)
    while time.monotonic() < deadline:
        state = evaluate(cdp, f"""({{
          ready: !!window[{key}], errors: window.audit?.errors || [],
          url: location.href, document: document.readyState, scripts: document.scripts.length
        }})""")
        if state['errors']:
            raise AssertionError(state)
        if state['ready']:
            return
        if state['url'].startswith('http:') and state['document'] == 'complete':
            raise AssertionError((name, '入口未注册', state))
        time.sleep(0.05)
    raise AssertionError((name, '页面加载超时', state))


def saved_records(file):
    """读取工作台的临时写入结果时沿用服务端互斥锁，避免在文件原子替换时抢读。"""
    with MODULE_SAVE_LOCK:
        return json.loads(file.read_text(encoding='utf-8'))['records']


@contextlib.contextmanager
def _on_exit(cleanup):
    """单独的清理失败必须报错。若测试已经失败，则把清理失败附在首个异常上。"""
    try:
        yield
    except BaseException as original:
        try:
            cleanup()
        except Exception as secondary:
            if hasattr(original, 'add_note'):
                original.add_note(f'收尾同时失败 {secondary!r}')
            else:
                raise original from secondary
        raise
    else:
        cleanup()


def _remove_profile(profile):
    """等待退出中的临时缓存释放文件句柄。持续拒绝访问时保留错误和路径。"""
    # Windows 有时在主进程退出后仍短暂占用临时词典。只给共享冲突和文件锁延时，
    # 其他权限问题沿用原来的 1.6 秒。最后一次仍抛出真实路径，不能静默留下测试档。
    normal = (0.05, 0.15, 0.4, 1)
    for attempt, delay in enumerate((*normal, 1, 2, 2, 2)):
        try:
            profile.cleanup()
            return
        except PermissionError as error:
            if attempt >= len(normal) and getattr(error, 'winerror', None) not in (32, 33):
                raise
            time.sleep(delay)
    profile.cleanup()


def _targets(port, path):
    """使用本次 Chrome 给出的 IPv4 回环端口，避免将调试请求发给系统代理。"""
    with contextlib.closing(http.client.HTTPConnection('127.0.0.1', port, timeout=2)) as client:
        client.request('GET', path)
        response = client.getresponse()
        if response.status != 200:
            raise http.client.HTTPException(f'{path} 返回 {response.status}')
        return json.load(response)


def page_target(folder, process, url):
    """双重核对档案的浏览器标识与启动页，不能误连恰好重用了同一个端口的页面。"""
    active = pathlib.Path(folder) / 'DevToolsActivePort'
    deadline = time.monotonic() + 18
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f'隔离 Chrome 意外退出 {process.returncode}')
        try:
            # Windows 刚建好文件时可能仍被独占，或尚未写完第二行。
            lines = active.read_text().splitlines()
            port = int(lines[0])
            endpoint = f'ws://127.0.0.1:{port}'
            identity = lines[1]
            if not identity.startswith('/devtools/browser/'):
                raise ValueError('调试标识不完整')
            info = _targets(port, '/json/version')
            if info.get('webSocketDebuggerUrl') != endpoint + identity:
                raise RuntimeError('调试端口与临时浏览器身份不一致')
            for page in _targets(port, '/json/list'):
                if page.get('type') != 'page' or page.get('url') != url:
                    continue
                target = page.get('webSocketDebuggerUrl', '')
                if not target.startswith(endpoint + '/devtools/page/'):
                    raise RuntimeError('目标页不在本次调试端口')
                return target
        except (OSError, IndexError, ValueError, http.client.HTTPException):
            pass
        time.sleep(0.1)
    raise AssertionError(f'未找到本次隔离浏览器的页面 {url}')


def _stop_browser(process, client):
    """先让 Chrome 刷完缓存并自行释放文件，失联时只终止本次 Popen 持有的进程。"""
    def reap():
        if client is not None:
            try:
                process.wait(timeout=8)
                return
            except subprocess.TimeoutExpired:
                pass
        if process.poll() is None:
            process.terminate()
        process.wait(timeout=30)

    if client is None:
        reap()
        return

    # 即使握手收到未知格式或测试被中断，也要先回收本次句柄，再释放连接。保留首个异常。
    with _on_exit(client.close), _on_exit(reap):
        if process.poll() is not None:
            return
        try:
            client.sock.settimeout(3)
            client.call('Browser.close')
        except (OSError, RuntimeError, ValueError):
            # Chrome 可能在关闭响应或 JSON 帧发完前先断开，以实际退出状态为准。
            pass


@contextlib.contextmanager
def browser(url='about:blank', *, hide_scrollbars=True, software=False, window_size=None):
    """仅操作本次启动的临时静音 Chrome。对需要精确目标的页面直接传入启动地址。"""
    chrome = shutil.which('chrome') or shutil.which('google-chrome') or shutil.which('chromium')
    chrome = chrome or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
    flags = ['--headless=new', '--mute-audio', '--no-first-run', '--no-default-browser-check',
             '--disable-background-networking', '--remote-debugging-port=0']
    if hide_scrollbars:
        flags.append('--hide-scrollbars')
    if software:
        flags.extend(['--disable-gpu', '--disable-dev-shm-usage'])
    if window_size:
        width, height = window_size
        flags.append(f'--window-size={width},{height}')
    profile = tempfile.TemporaryDirectory(prefix='sa-probe-')
    with _on_exit(lambda: _remove_profile(profile)):
        process = subprocess.Popen([chrome, *flags, '--user-data-dir=' + profile.name, url],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        client = None
        with _on_exit(lambda: _stop_browser(process, client)):
            client = CDP(page_target(profile.name, process, url))
            client.sock.settimeout(50)
            yield client


@contextlib.contextmanager
def preview_server(handler, *, wait_for_writes=False):
    """无论浏览器在启动、断言或退出阶段失败，先让服务循环结束，再关闭监听套接字。"""
    with PreviewServer(('127.0.0.1', 0), handler) as server:
        # 工作台会在外层退出时撤下临时文件重定向。必须先等其处理线程全部离场。
        if wait_for_writes:
            server.daemon_threads = False
        thread = threading.Thread(target=server.serve_forever, kwargs={'poll_interval': 0.05}, daemon=True)

        def stop():
            server.shutdown()
            thread.join()

        thread.start()
        with _on_exit(stop):
            yield server


@contextlib.contextmanager
def laboratory(root=ROOT):
    """只提供验收所需的两个页面、正式脚本与配置，以及随仓库交付的示例。"""
    root = root.resolve()
    audio = audio_assets(root, examples=True)

    class Assets(SimpleHTTPRequestHandler):
        def translate_path(self, path):
            item = (root / urlsplit(path).path.lstrip('/')).resolve()
            if item in audio:
                return str(item)
            if (item.parent, item.suffix) in ((root / 'js', '.js'), (root / 'config', '.json')):
                return str(item)
            if item.parent == root / 'tools' and item.name in ('turn-box.js', 'turn-compare.js'):
                return str(item)
            if item.parent == root / 'tools' and item.stem in ('turn-lab', 'mod-lab') and item.suffix in ('.js', '.html'):
                return str(item)
            examples = root / 'modding' / 'examples'
            if item.is_relative_to(examples) and item.suffix in ('.json', '.png', '.webp', '.ogg', '.wav', '.mp3'):
                return str(item)
            return str(root / '.missing')

        def log_message(self, *args):
            pass

    with preview_server(Assets) as server, browser() as client:
        yield client, f'http://127.0.0.1:{server.server_port}'
