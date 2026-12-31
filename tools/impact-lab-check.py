"""独立冲击样机检查。只取工具页像素与控件状态，不启动战斗或读写玩家档案。"""
import pathlib
import runpy
import time

from browser_probe import browser, evaluate, preview_server

Static = runpy.run_path(str(pathlib.Path(__file__).with_name('terrain-viewport-check.py')))['Static']


def check(c, url):
    def js(expr):
        return evaluate(c, expr)

    def seek(index, frame):
        return js("""(([i, frame])=>{
          document.querySelectorAll('nav button')[i].click();
          const pos=document.querySelector('input');
          pos.value=frame;
          pos.dispatchEvent(new Event('input'));
          return Array.from(document.querySelectorAll('canvas'), c=>c.toDataURL());
        })([%d,%d])""" % (index, frame))

    c.call('Page.enable')
    c.call('Page.addScriptToEvaluateOnNewDocument', dict(source="""
      window.errors=[];
      addEventListener('error',e=>errors.push(e.message));
      addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
    """))
    c.call('Page.navigate', dict(url=url))
    deadline = time.monotonic() + 45
    while not js("document.querySelectorAll('canvas').length===3 && +document.querySelector('input').value>0"):
        assert time.monotonic() < deadline and not js('window.errors?.length'), js('window.errors')
        time.sleep(.1)
    assert not js("document.body.innerText.trim() || window.SA.Audio || window.SA.S || document.title")
    # 所有取景须在出膛前一致，命中后各自有别，退出、重播和倒拖不能遗留上一轮粒子。
    for index, frame in enumerate([60, 54, 52, 67]):
        assert len(set(seek(index, 6))) == 1
        first = seek(index, frame)
        assert len(set(first)) == 3, index
        assert seek(index, 170) != first
        assert seek(index, frame) == first
    # 大量逐帧读回会触发 Chrome 切换画布实现，半透明颜色舍入随之变化。
    # 以下逐像素对照固定走读回路径，上面的常规回放和试玩仍用默认画布。
    c.call('Page.addScriptToEvaluateOnNewDocument', dict(source="""
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, options) {
        return get.call(this, type, {...options, willReadFrequently:true});
      };
    """))

    def load_revision(revision):
        c.call('Page.navigate', dict(url=url + '?revision=' + str(revision) + '&scene=flame'))
        deadline = time.monotonic() + 45
        while not js("!!window.SA?.ImpactFire && +document.querySelector('input').value>0"):
            assert time.monotonic() < deadline and not js('window.errors?.length'), js('window.errors')
            time.sleep(.1)

    # 第一轮候选应可复查。第二轮只改三种含火焰的候选，左栏取同一个正式画笔。
    def samples():
        return [seek(i, frame) for i, frame in enumerate((60, 54, 52, 67))]

    load_revision(1)
    before = samples()
    load_revision(2)
    after = samples()
    for i in range(3):
        assert before[i][0] == after[i][0] and len(set(before[i][1:] + after[i][1:])) == 4
        assert len(set(seek(i, 6))) == 1
        # 全片正向逐帧寻址，再倒拖，检查边界卷出画布后仍可复现同一帧。
        js("""(() => {
            const cursor = document.querySelector('input');
            for (let j=0; j<=180; j++) {
                cursor.value=j;
                cursor.dispatchEvent(new Event('input'));
            }
        })()""")
        assert not js('window.errors.length'), js('window.errors')
        assert seek(i, (60, 54, 52)[i]) == after[i], i
    assert before[3] == after[3]
    assert not js("document.body.innerText.trim() || window.SA.Audio || window.SA.S || document.title")
    for w, h in [(1366, 768), (844, 390), (390, 844), (320, 568)]:
        touch = w < 1000
        c.call('Emulation.setTouchEmulationEnabled', dict(enabled=touch))
        c.call('Emulation.setDeviceMetricsOverride', dict(width=w, height=h, deviceScaleFactor=1, mobile=touch))
        time.sleep(.15)
        sizes = js("""[...document.querySelectorAll('button,input')].map(b=>{
          const r=b.getBoundingClientRect();return [r.x,r.y,r.right,r.bottom];})""")
        assert all(x >= 0 and y >= 0 and r <= w+1 and b <= h+1 for x,y,r,b in sizes), sizes
        x,y,r,b = sizes[5]
        for expected in [1,3]:
            if touch:
                c.call('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[dict(x=(x+r)/2,y=(y+b)/2)]))
                c.call('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
            else:
                for action in ['mousePressed','mouseReleased']:
                    c.call('Input.dispatchMouseEvent',dict(type=action,x=(x+r)/2,y=(y+b)/2,button='left',clickCount=1))
            time.sleep(.15)
            assert js("document.querySelectorAll('section button:not([hidden])').length") == expected
            x,y,r,b = js("(()=>{const a=document.querySelectorAll('section button')[1].getBoundingClientRect();return [a.x,a.y,a.right,a.bottom]})()")
        print(w,h,'同场、放大和返回通过')
    assert not js('window.errors.length'), js('errors')


if __name__ == '__main__':
    with preview_server(Static) as server, browser(window_size=(1366, 768)) as client:
        check(client, f'http://127.0.0.1:{server.server_port}/tools/impact-lab.html')
