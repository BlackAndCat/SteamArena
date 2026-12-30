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
from serve import PreviewServer

ROOT = pathlib.Path(__file__).resolve().parent.parent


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


def page_target(folder):
    """浏览器写入调试端口时页面可能尚未建立，等实际页面出现再返回。"""
    active = pathlib.Path(folder) / 'DevToolsActivePort'
    for _ in range(120):
        try:
            port = int(active.read_text().splitlines()[0])
            with contextlib.closing(http.client.HTTPConnection('127.0.0.1', port, timeout=3)) as client:
                client.request('GET', '/json/list')
                pages = json.load(client.getresponse())
            for page in pages:
                if page['type'] == 'page':
                    return page['webSocketDebuggerUrl']
        except (OSError, IndexError, ValueError, http.client.HTTPException):
            pass
        time.sleep(0.1)
    raise AssertionError('隔离浏览器未启动')


@contextlib.contextmanager
def browser():
    """仅操作本次启动的 Chrome，静音来自这个临时进程，离线音频仍可读取采样。"""
    chrome = shutil.which('chrome') or shutil.which('google-chrome') or shutil.which('chromium')
    chrome = chrome or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
    with tempfile.TemporaryDirectory(prefix='sa-probe-', ignore_cleanup_errors=True) as folder:
        process = subprocess.Popen([
            chrome, '--headless=new', '--hide-scrollbars', '--mute-audio', '--no-first-run',
            '--no-default-browser-check', '--disable-background-networking', '--remote-debugging-port=0',
            '--user-data-dir=' + folder, 'about:blank',
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            with contextlib.closing(CDP(page_target(folder))) as client:
                # 冷启动并行拉取全部场景时，导航本身也可能先于页面探针超时。
                client.sock.settimeout(50)
                yield client
        finally:
            process.terminate()
            process.wait(timeout=10)


@contextlib.contextmanager
def laboratory(root=ROOT):
    """只提供验收所需的两个页面、正式脚本与配置，以及随仓库交付的示例。"""
    root = root.resolve()

    class Assets(SimpleHTTPRequestHandler):
        def translate_path(self, path):
            item = (root / urlsplit(path).path.lstrip('/')).resolve()
            if (item.parent, item.suffix) in ((root / 'js', '.js'), (root / 'config', '.json')):
                return str(item)
            if item.parent == root / 'tools' and item.stem in ('turn-lab', 'mod-lab') and item.suffix in ('.js', '.html'):
                return str(item)
            examples = root / 'modding' / 'examples'
            if item.is_relative_to(examples) and item.suffix in ('.json', '.png', '.webp', '.ogg', '.wav', '.mp3'):
                return str(item)
            return str(root / '.missing')

        def log_message(self, *args):
            pass

    with PreviewServer(('127.0.0.1', 0), Assets) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with browser() as client:
                yield client, f'http://127.0.0.1:{server.server_port}'
        finally:
            server.shutdown()
