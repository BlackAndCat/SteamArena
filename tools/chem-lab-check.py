"""四组实车回放的装配、受体和同帧像素。每组只建一场战斗，三幅剖视共用一个事实快照。"""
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
      window.errors=[];window.writes=[];
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){writes.push(key);return set.call(this,key,value)};
      addEventListener('error', e=>errors.push(e.message));
      addEventListener('unhandledrejection', e=>errors.push(String(e.reason)));
    """))
    c.call('Page.navigate', dict(url=url+'?scene=flash'))
    deadline = time.monotonic() + 45
    while not js("document.querySelectorAll('section canvas').length===4 && +document.querySelector('input').value>0"):
        assert not js("window.errors?.length") and time.monotonic()<deadline, js('window.errors')
        time.sleep(.1)
    assert js("document.querySelector('nav [aria-pressed=true]').dataset.scene") == 'flash'
    assert not js("document.body.innerText.trim() || document.title || window.SA.Audio")
    assert js("SA.S.previewOnly")
    js("""(()=>{
      const old=SA.ChemView;
      SA.ChemView={...old,paint(g,data,style){
        if(style==='a')window.frame=data;
        else if(data!==window.frame)throw Error('剖视未对齐');
        old.paint(g,data,style);
      }};
      const cursor=document.querySelector('input');
      window.seek=n=>{cursor.value=n;cursor.dispatchEvent(new Event('input'))};
      window.images=()=>[...document.querySelectorAll('section canvas')].map(c=>c.toDataURL());
    })()""")
    scenes = ['jet','shell','ram','flash']
    assert js("[...document.querySelectorAll('nav [data-scene]')].map(b=>b.dataset.scene)") == scenes
    for scene in scenes:
        result = js("""(id=>{
          document.querySelector('[data-scene="'+id+'"]').click();
          const events=new Set(), transitions=[], ms=[];
          seek(53);const initial=images();
          for(let i=0;i<210;i++) {
            const t=performance.now();seek(i);ms.push(performance.now()-t);
            const a=frame.layout.parts.length;
            if(!i||a!==transitions.at(-1)[1])transitions.push([i,a]);
            for(const e of frame.history) {
              if(e.at>frame.time)throw Error('倒拖混入后续动作');
              events.add(e);
            }
          }
          seek(53);
          const stable=images().every((d,j)=>d===initial[j]);
          const counts={};
          for(const e of events) counts[e.action]=(counts[e.action]||0)+1;
          return {counts,stable,transitions,unique:new Set(initial).size,p90:ms.sort((a,b)=>a-b)[189],
                  details:[...events].filter(e=>e.action!=='jet').map(e=>[e.action,e.boost,
                    e.hits.map(h=>h.damage),e.reaction?.parent,e.hits.map(h=>[h.uid,h.id])]),errors};
        })('%s')""" % scene)
        print(scene, result, flush=True)
        assert not result['errors'] and result['stable'] and result['unique'] == 4
        counts, details = result['counts'], result['details']
        if scene == 'jet':
            assert counts == {'jet':16}
        elif scene == 'shell':
            assert counts == {'shell':1}
        elif scene == 'ram':
            assert counts == {'thrust':1} and 34 < details[0][1] < 35
        else:
            assert result['transitions'] == [[0,12],[84,7]]
            assert counts == {'jet':7, 'flash':1}
            [flash] = details
            assert flash[0] == 'flash' and flash[3] is None
            assert len({uid for uid, part in flash[4]}) == 4
            assert sorted(part for uid, part in flash[4]) == ['flamer','tank_s','tank_s','track']
            assert [damage for damage, (_, part) in zip(flash[2], flash[4]) if part == 'tank_s'] == [8, 8]
    # 裸键还原四张普通图。修饰键、输入框和自动连发不得再切换。
    js("seek(93);window.before=images();document.activeElement.blur()")
    for modifiers, repeat, focus, expected in [(0, False, False, 1), (2, False, False, 1),
                                               (0, True, False, 1), (0, False, True, 1), (0, False, False, 4)]:
        js("document.querySelector('input').focus()" if focus else "document.activeElement.blur()")
        for action in ['keyDown','keyUp']:
            c.call('Input.dispatchKeyEvent',dict(type=action,code='KeyV',key='v',windowsVirtualKeyCode=86,
                                                 modifiers=modifiers,autoRepeat=repeat))
        assert js("new Set(images()).size") == expected
    assert js("images().every((v,i)=>v===before[i])")
    assert not js('writes.length'),js('writes')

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
            assert js("+document.querySelector('input').value") == 93
        print(w,h,'对照、放大和回放通过')
    assert not js('errors.length'),js('errors')


if __name__ == '__main__':
    with preview_server(Static) as server, browser(window_size=(1366, 768)) as client:
        check(client, f'http://127.0.0.1:{server.server_port}/tools/chem-lab.html')
