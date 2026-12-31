"""固定靶逐帧回放。取正式与两稿的画布、时钟和触屏布局，不写入玩家档案。"""
import pathlib
import runpy
import time

from browser_probe import browser, evaluate, preview_server

HERE = pathlib.Path(__file__).parent
Static = runpy.run_path(str(HERE / 'terrain-viewport-check.py'))['Static']


def check(c, url):
    def js(expr):
        return evaluate(c, expr)

    c.call('Page.enable')
    c.call('Page.addScriptToEvaluateOnNewDocument', dict(source="""
      // 逐像素读回始终使用同一光栅路径，避免中途切换 GPU 与软件画布时的透明色舍入差。
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,opts){
        return get.call(this,type,{...opts,willReadFrequently:true});
      };
      window.errors=[];
      addEventListener('error', e=>errors.push(e.message));
      addEventListener('unhandledrejection', e=>errors.push(String(e.reason)));
    """))
    c.call('Page.navigate', dict(url=url+'?gun=mortar_s'))
    deadline = time.monotonic() + 45
    while not js("document.querySelectorAll('section canvas').length===3 && +document.querySelector('input').value>0"):
        assert not js("window.errors?.length") and time.monotonic()<deadline, js('window.errors')
        time.sleep(.1)
    assert js("document.querySelector('nav [aria-pressed=true]').dataset.gun") == 'mortar_s'
    assert not js("document.body.innerText.trim() || document.title || window.SA.S || window.SA.Audio")

    # 使用样机函数原文，逐千分位核对轻微提前、末段回收和首尾。不得倒飞、越过靶面或提早到达。
    source = (HERE / 'muzzle-lab.js').read_text(encoding='utf8')
    curve = source[source.index('  function progress('):source.index('  function position(')]
    data = js('(()=>{' + curve + """
      return [0,1,2].map(i=>Array.from({length:1001},(_,k)=>progress(k/1000,i)))})()""")
    original, fixed, eased = data
    assert original == fixed and eased[0] == 0 and eased[-1] == 1
    speed = [(b-a)*1000 for a,b in zip(eased,eased[1:])]
    assert min(speed)>0 and speed[0]>1.4 and .9<speed[750]<1 and speed[-1]>1.2
    delta = max(abs(a-b) for a,b in zip(original,eased))
    assert delta < .02
    print('视觉速度倍率', speed[0], speed[750], speed[-1], '最大进度差', delta)

    assert js("document.querySelectorAll('nav button').length") == 12
    for i in range(12):
        result = js("""(i=>{
          const b=document.querySelectorAll('nav button')[i];b.click();
          const range=document.querySelector('input');
          const frames=[...document.querySelectorAll('section canvas')];
          function seek(n){range.value=n;range.dispatchEvent(new Event('input'))}
          function views(n){seek(n);return frames.map(c=>c.toDataURL())}
          const before=views(9), peak=views(27);
          for(let n=0;n<=+range.max;n++)seek(n);
          const rest=views(+range.max),again=views(27);
          return [b.dataset.gun,new Set(before).size,new Set(peak).size,
                  new Set(rest).size,again.every((s,j)=>s===peak[j]),errors];
        })(%d)""" % i)
        print(result)
        assert result[1:] == [1,3,1,True,[]], result

    # 实际鼠标和模拟触屏。点击画面只能放大或还原，不改变暂停帧和对照时钟。
    for w,h in [(1366,768),(844,390),(390,844),(320,568),(568,320)]:
        touch = w<1000
        c.call('Emulation.setTouchEmulationEnabled', dict(enabled=touch))
        c.call('Emulation.setDeviceMetricsOverride', dict(width=w,height=h,deviceScaleFactor=1,mobile=touch))
        for solo in [True,False]:
            boxes = js("""[...document.querySelectorAll('button,input')].filter(b=>b.offsetWidth)
              .map(b=>{const r=b.getBoundingClientRect();return [r.x,r.y,r.right,r.bottom]})""")
            assert all(0<=x<r<=w+1 and 0<=y<b<=h+1 for x,y,r,b in boxes),(w,h,boxes)
            for j,(x,y,r,b) in enumerate(boxes):
                assert all(r<=X or R<=x or b<=Y or B<=y for X,Y,R,B in boxes[:j]), boxes
            x,y = js("""(()=>{const b=document.querySelector('section button:last-child').getBoundingClientRect();
              return [b.x+b.width/2,b.y+b.height/2]})()""")
            if touch:
                c.call('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[dict(x=x,y=y)]))
                c.call('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
            else:
                for action in ['mousePressed','mouseReleased']:
                    c.call('Input.dispatchMouseEvent',dict(type=action,x=x,y=y,button='left',clickCount=1))
            time.sleep(.15)
            assert js("document.querySelector('section').classList.contains('solo')") == solo
            assert js("+document.querySelector('input').value") == 27
        print(w,h,'对照、放大和回放通过')
    assert not js('errors.length'),js('errors')


if __name__ == '__main__':
    with preview_server(Static) as server, browser(window_size=(1366, 768)) as client:
        check(client, f'http://127.0.0.1:{server.server_port}/tools/muzzle-lab.html')
