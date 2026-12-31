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

    def sweep():
        js("""(() => {
            const cursor = document.querySelector('input');
            for (let j=0; j<=180; j++) {
                cursor.value=j;
                cursor.dispatchEvent(new Event('input'));
            }
        })()""")
        assert not js('window.errors.length'), js('window.errors')

    load_revision(1)
    before = samples()
    load_revision(2)
    after = samples()
    for i in range(3):
        assert before[i][0] == after[i][0] and len(set(before[i][1:] + after[i][1:])) == 4
        assert len(set(seek(i, 6))) == 1
        # 全片正向逐帧寻址，再倒拖，检查边界卷出画布后仍可复现同一帧。
        sweep()
        assert seek(i, (60, 54, 52)[i]) == after[i], i
    assert before[3] == after[3]
    assert not js("document.body.innerText.trim() || window.SA.Audio || window.SA.S || document.title")

    def viewport(w,h):
        c.call('Emulation.setTouchEmulationEnabled', dict(enabled=w<1000))
        c.call('Emulation.setDeviceMetricsOverride', dict(width=w, height=h, deviceScaleFactor=1, mobile=w<1000))
        time.sleep(.15)

    def tap(selector, touch):
        x,y = js("""(() => {
          const r=document.querySelector('%s').getBoundingClientRect();
          return [r.x+r.width/2,r.y+r.height/2];
        })()""" % selector)
        assert x>0 and y>0, selector
        if touch:
            c.call('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[dict(x=x,y=y)]))
            c.call('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
        else:
            for action in ['mousePressed','mouseReleased']:
                c.call('Input.dispatchMouseEvent',dict(type=action,x=x,y=y,button='left',clickCount=1))
        time.sleep(.15)

    for w, h in [(1366, 768), (844, 390), (390, 844), (320, 568)]:
        viewport(w,h)
        sizes = js("""[...document.querySelectorAll('button,input')].map(b=>{
          const r=b.getBoundingClientRect();return [r.x,r.y,r.right,r.bottom];})""")
        assert all(x >= 0 and y >= 0 and r <= w+1 and b <= h+1 for x,y,r,b in sizes), sizes
        for expected in [1,3]:
            tap('section button:nth-child(2)',w<1000)
            assert js("document.querySelectorAll('section button:not([hidden])').length") == expected
        print(w,h,'同场、放大和返回通过')
    assert not js('window.errors.length'), js('errors')

    # 三场十稿。用同帧原图核对放大与对照，倒拖之后再复核动画缓存。
    load_revision('3&take=9')
    assert js("document.querySelector('section [aria-pressed=true]').dataset.take") == '9'
    js("document.querySelector('#compare').click()")
    for i, frame in enumerate((60, 54, 52)):
        assert len(set(seek(i, 6))) == 1
        original, large, *takes = seek(i, frame)
        assert original == before[i][0] and large == takes[8]
        assert len(set(before[i] + after[i][1:] + takes)) == 15
        other = seek(i, frame + 9)[2:]
        assert all(a != b for a,b in zip(takes, other))
        # 每帧都须能定位。逐帧向前播放，切换稿号，再回到初始帧。
        sweep()
        js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}))")
        _, large, *again = seek(i, frame)
        assert again == takes and large == takes[9]
        js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft'}))")
        assert js("new URL(location.href).searchParams.get('take')") == '9'
    js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))")
    assert js("document.querySelector('aside').hidden")
    assert not js("document.body.innerText.trim() || window.SA.Audio || window.SA.S || document.title")

    # 真实指针和模拟触摸分别验证十格、单幅、同帧并排、胶片换稿、返回。
    for w,h in [(1366,768),(844,390),(390,844),(320,568),(568,320)]:
        viewport(w,h)
        for sel in ['section [data-take="4"]','#compare','section [data-take="2"]',
                    '#compare','aside button:last-child']:
            boxes = js("""[...document.querySelectorAll('button,input')].filter(b=>b.offsetWidth).map(b=>{
              const r=b.getBoundingClientRect();return [r.x,r.y,r.right,r.bottom];})""")
            assert all(0 <= x < r <= w+1 and 0 <= y < b <= h+1 for x,y,r,b in boxes), (w,h,boxes)
            for j,(x,y,r,b) in enumerate(boxes):
                assert all(r<=X or R<=x or b<=Y or B<=y for X,Y,R,B in boxes[:j]), boxes
            tap(sel, w<1000)
            if sel.startswith('section'):
                assert js("document.querySelector('section [aria-pressed=true]').dataset.take") == sel.split('"')[1]
        assert js("document.querySelector('aside').hidden && document.querySelector('aside').classList.contains('pair')")
        print(w,h,'十稿与原画并排、切换、返回通过')
    assert not js('window.errors.length'), js('errors')

    # 单幅与正式栏逐像素一致。真实手势触发两条现役短样；不允许循环重发或换场漏声。
    c.call('Page.addScriptToEvaluateOnNewDocument', dict(source="""
      window.starts=[];window.ends=0;
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(at,offset){
        starts.push([at,offset,this.buffer.duration]);
        this.addEventListener('ended',()=>ends++);
        start.call(this,at,offset);
      };
    """))
    load_revision(4)
    for i, frame in enumerate((60, 54, 52)):
        assert seek(i, frame) == [before[i][0]]
    seek(0, 62)
    assert not js("starts.length")
    tap('#listen', True)
    deadline=time.monotonic()+5
    while js('starts.length')<4:
        assert time.monotonic()<deadline, js('[errors,starts]')
        time.sleep(.05)
    starts=js('starts')
    assert abs(starts[2][0]-starts[0][0]-.22)<.001 and all(2.5<r[2]<2.6 for r in starts)
    assert [round(starts[i][1]*32000) for i in (1,3)]==[64000,63179]
    time.sleep(3.2)
    assert js('ends===4 && starts.length===4 && !errors.length')
    tap('#listen', True)
    tap('#slow', True)
    assert js('starts.length===8 && ends===8')
    tap('#listen', True)
    tap('nav button:nth-child(2)', True)
    assert js("ends===12 && document.querySelector('#listen').hidden && !errors.length")
    print('单幅实装、双声层启停、切场与慢放通过')


if __name__ == '__main__':
    with preview_server(Static) as server, browser(window_size=(1366, 768)) as client:
        check(client, f'http://127.0.0.1:{server.server_port}/tools/impact-lab.html')
