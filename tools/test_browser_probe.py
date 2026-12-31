"""不启动 Chrome，复现临时档案、进程和回环服务在异常路径的收尾顺序。"""
import http.server
import json
import pathlib
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import Mock, call, patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import browser_probe as probe
from browser_probe import page_target


class BrowserProbeTest(unittest.TestCase):
    def setUp(self):
        self.process = Mock()
        self.process.poll.return_value = None
        self.client = Mock()
        for target, substitute in [
            ('subprocess.Popen', Mock(return_value=self.process)),
            ('page_target', Mock(return_value='ws://127.0.0.1:1/devtools/page/test')),
            ('CDP', Mock(return_value=self.client)),
        ]:
            replacement = patch('browser_probe.' + target, substitute)
            replacement.start()
            self.addCleanup(replacement.stop)

    def test_normal(self):
        with probe.browser() as client:
            self.assertIs(client, self.client)
            command = probe.subprocess.Popen.call_args.args[0]
            self.assertIn('--mute-audio', command)
            self.assertIn('--remote-debugging-port=0', command)
            folder = pathlib.Path(probe.page_target.call_args.args[0])
            self.assertIn('--user-data-dir=' + str(folder), command)
            self.assertTrue(folder.is_dir())
        self.client.call.assert_called_once_with('Browser.close')
        self.client.close.assert_called_once()
        self.process.terminate.assert_not_called()
        self.assertFalse(folder.exists())

    def test_already_closed(self):
        self.process.poll.return_value = 0
        with probe.browser():
            pass
        self.client.call.assert_not_called()
        self.process.terminate.assert_not_called()
        self.client.close.assert_called_once()

    def test_shutdown_fallback(self):
        self.client.call.side_effect = ConnectionResetError()
        self.process.wait.side_effect = [subprocess.TimeoutExpired('chrome', 8), 0]
        with probe.browser():
            pass
        self.process.terminate.assert_called_once()
        self.assertEqual(self.process.wait.call_args_list, [call(timeout=8), call(timeout=30)])
        self.client.close.assert_called_once()

    def test_invalid_shutdown_response(self):
        self.client.call.side_effect = json.JSONDecodeError('截断的关闭响应', '{', 1)
        self.process.wait.side_effect = [subprocess.TimeoutExpired('chrome', 8), 0]
        with probe.browser():
            pass
        self.process.terminate.assert_called_once()
        self.assertEqual(self.process.wait.call_args_list, [call(timeout=8), call(timeout=30)])
        self.client.close.assert_called_once()

    def test_interrupted_shutdown(self):
        self.client.call.side_effect = KeyboardInterrupt()
        self.process.wait.side_effect = [subprocess.TimeoutExpired('chrome', 8), 0]
        with self.assertRaises(KeyboardInterrupt):
            with probe.browser():
                pass
        self.process.terminate.assert_called_once()
        self.assertEqual(self.process.wait.call_args_list, [call(timeout=8), call(timeout=30)])
        self.client.close.assert_called_once()

    def test_launch_or_connection_error(self):
        probe.subprocess.Popen.side_effect = PermissionError('禁止启动')
        with self.assertRaisesRegex(PermissionError, '禁止启动'):
            with probe.browser():
                self.fail('未启动时不能交出连接')
        self.process.terminate.assert_not_called()
        probe.subprocess.Popen.side_effect = None
        probe.page_target.side_effect = TimeoutError('没有目标页')
        with self.assertRaisesRegex(TimeoutError, '没有目标页'):
            with probe.browser():
                self.fail('未核对页面时不能交出连接')
        self.process.terminate.assert_called_once()
        self.process.wait.assert_called_once_with(timeout=30)
        self.client.call.assert_not_called()

    def test_two_failures(self):
        self.process.wait.side_effect = subprocess.TimeoutExpired('chrome', 8)
        with self.assertRaises(subprocess.TimeoutExpired):
            with probe.browser():
                pass
        for primary in (AssertionError('原断言'), KeyboardInterrupt()):
            with self.subTest(primary=type(primary).__name__):
                with self.assertRaises(type(primary)) as actual:
                    with probe.browser():
                        raise primary
                self.assertIs(actual.exception, primary)
                if hasattr(primary, 'add_note'):
                    self.assertIn('TimeoutExpired', primary.__notes__[0])
                else:
                    self.assertIsInstance(primary.__cause__, subprocess.TimeoutExpired)
        self.process.terminate.side_effect = PermissionError('禁止终止')
        with self.assertRaisesRegex(PermissionError, '禁止终止'):
            with probe.browser():
                pass

    def test_profile_lock(self):
        profile = Mock()
        with patch('browser_probe.time.sleep'):
            profile.cleanup.side_effect = [PermissionError(), None]
            probe._remove_profile(profile)
            self.assertEqual(profile.cleanup.call_count, 2)
            profile.cleanup.side_effect = PermissionError('缓存仍被占用')
            with self.assertRaisesRegex(PermissionError, '缓存仍被占用'):
                probe._remove_profile(profile)

    def test_windows_profile_sharing_violation(self):
        """Chrome 主进程已退，词典仍被读取超过原 1.6 秒。只延长共享锁等待，最后仍须回收。"""
        blocked = PermissionError('词典仍在释放')
        blocked.winerror = 32
        profile = Mock()
        profile.cleanup.side_effect = [blocked] * 6 + [None]
        with patch('browser_probe.time.sleep') as sleep:
            probe._remove_profile(profile)
            self.assertGreater(sum(item.args[0] for item in sleep.call_args_list), 1.6)
        self.assertEqual(profile.cleanup.call_count, 7)

    def test_profile_lock_deadline(self):
        """普通权限错不延长等待，持续被占用时仍报告原始异常和文件。"""
        for winerror in (5, 32, 33):
            blocked = PermissionError('测试档案')
            blocked.winerror = winerror
            profile = Mock()
            profile.cleanup.side_effect = blocked
            with self.subTest(winerror=winerror), patch('browser_probe.time.sleep') as sleep:
                with self.assertRaises(PermissionError) as failure:
                    probe._remove_profile(profile)
                self.assertIs(failure.exception, blocked)
                waited = sum(item.args[0] for item in sleep.call_args_list)
                if winerror == 5:
                    self.assertAlmostEqual(waited, 1.6)
                else:
                    self.assertGreater(waited, 1.6)
                    self.assertLessEqual(waited, 10)

    def test_foreign_browser(self):
        # 使用真实的身份检查，网络收发全部替换成内存记录。
        with tempfile.TemporaryDirectory() as folder:
            record = pathlib.Path(folder, 'DevToolsActivePort')
            record.write_text('41234\n/devtools/browser/mine', encoding='ascii')
            owner = 'ws://127.0.0.1:41234/devtools/browser/'
            page = {'type': 'page', 'url': 'about:blank',
                    'webSocketDebuggerUrl': 'ws://127.0.0.1:42222/devtools/page/other'}
            with patch('browser_probe._targets') as targets:
                targets.return_value = {'webSocketDebuggerUrl': owner + 'other'}
                with self.assertRaisesRegex(RuntimeError, '身份不一致'):
                    page_target(folder, self.process, 'about:blank')
                targets.side_effect = [{'webSocketDebuggerUrl': owner + 'mine'}, [page]]
                with self.assertRaisesRegex(RuntimeError, '本次调试端口'):
                    page_target(folder, self.process, 'about:blank')
            probe.CDP.assert_not_called()

    def test_server_cleanup_error(self):
        class Server(probe.PreviewServer):
            def shutdown(self):
                super().shutdown()
                raise OSError('服务无法收尾')

        with patch('browser_probe.PreviewServer', Server):
            with self.assertRaisesRegex(OSError, '服务无法收尾'):
                with probe.preview_server(http.server.BaseHTTPRequestHandler, wait_for_writes=True) as server:
                    self.assertFalse(server.daemon_threads)
            self.assertEqual(server.fileno(), -1)

    def test_server_order(self):
        """真实回环服务不处理任何外部请求，在线程退出后才能释放其监听端口。"""
        events = []
        owner = threading.current_thread()

        class Server(probe.PreviewServer):
            def serve_forever(self, **options):
                events.append('启动')
                try:
                    super().serve_forever(**options)
                finally:
                    events.append('离开服务循环')

            def server_close(self):
                self.assert_owner = threading.current_thread() is owner
                events.append('关闭套接字')
                super().server_close()

        with patch('browser_probe.PreviewServer', Server):
            self.process.wait.side_effect = subprocess.TimeoutExpired('chrome', 8)
            with self.assertRaises(subprocess.TimeoutExpired):
                with probe.preview_server(http.server.BaseHTTPRequestHandler) as server, probe.browser():
                    self.assertEqual(server.server_address[0], '127.0.0.1')
            self.assertTrue(server.assert_owner)
            self.assertEqual(events, ['启动', '离开服务循环', '关闭套接字'])
            self.assertEqual(server.fileno(), -1)


if __name__ == '__main__':
    unittest.main()
