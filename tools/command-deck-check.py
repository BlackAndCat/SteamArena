"""实际浏览器里的战斗翻页、直接发令、自动化和原生焦点。使用隔离试驾和临时档。"""
import pathlib
import runpy
import time

from browser_probe import evaluate


trial = runpy.run_path(str(pathlib.Path(__file__).with_name('terrain-viewport-check.py')))


def check(client):
    """从真实网页派发按键和触点。检查同一个触点不能既触发指令又向战场开火。"""
    client.call('Page.enable')
    client.sock.settimeout(75)

    def js(code):
        return evaluate(client, code)

    def wait(code):
        end = time.monotonic() + 50
        while time.monotonic() < end:
            if js(code):
                return
            time.sleep(.1)
        raise AssertionError((code, js('window.errors')))

    def key(code, mod=0, repeat=False, kind=None):
        name = code[-1].lower() if code.startswith('Key') else code
        vk = {'Tab': 9, 'Escape': 27, 'Space': 32}.get(code, ord(code[-1]))
        if code.startswith('F'):
            vk = 111 + int(code[1:])
        for action in ([kind] if kind else ['keyDown', 'keyUp']):
            client.call('Input.dispatchKeyEvent', dict(type=action, code=code, key=name,
                windowsVirtualKeyCode=vk, modifiers=mod, autoRepeat=repeat and action == 'keyDown'))

    def point(selector):
        return js("""(() => {
            const node = q('%s'), box = node.getBoundingClientRect();
            const x = box.x + box.width/2, y = box.y + box.height/2;
            if (box.width<44 || box.height<44 || !node.contains(document.elementFromPoint(x,y)))
                throw Error(JSON.stringify([node.className,box]));
            return {x, y};
        })()""" % selector)

    def touch(action, *points, first=1):
        client.call('Input.dispatchTouchEvent', {'type': 'touch' + action,
            'touchPoints': [dict(id=i + first, **p) for i, p in enumerate(points)]})

    wait('!!window.SA?.Battle?.debug?.B')
    origin = js('location.origin')
    client.call('Page.addScriptToEvaluateOnNewDocument', {'source': """
      window.errors=[]; addEventListener('error',e=>errors.push(e.message));
      addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
      window.q=s=>document.querySelector(s);
      window.page=()=>q('.deck-tabs [aria-pressed=true]').dataset.panel;
    """})
    for w, h, lang in [(1280, 800, 'zh-CN'), (1024, 600, 'en'), (844, 390, 'en'),
                       (390, 844, 'zh-CN'), (320, 568, 'en'), (568, 320, 'zh-CN')]:
        mobile = w < 1000
        client.call('Emulation.setDeviceMetricsOverride', dict(width=w, height=h, mobile=mobile, deviceScaleFactor=1))
        client.call('Emulation.setTouchEmulationEnabled', dict(enabled=mobile, maxTouchPoints=5))
        if w == 1024:
            # 原装车有三组，窄英文窗口也应能在第一屏直接按到全部炮位。
            client.call('Page.navigate', {'url': origin + '/?feel=1&terrain=parade&convoy=1&warAudio=0&lang=en'})
            wait('!!window.SA?.Battle?.debug?.B?.gauntlet && !SA.Battle.debug.B.intro && !!q(".dash-deck")')
            wait('q(".dash-keys").clientWidth && SA.Battle.debug.B.p.groups.length===3')
            assert js('q(".dash-keys").scrollWidth <= q(".dash-keys").clientWidth'), w
        client.call('Page.navigate', {'url': origin + '/?feel=1&terrain=parade&convoy=1&steam=ram&warAudio=0&lang=' + lang})
        wait('!!window.SA?.Battle?.debug?.B?.gauntlet && !SA.Battle.debug.B.intro && !!document.querySelector(".dash-deck")')
        js("""window.b=SA.Battle.debug.B; b.gauntlet.nextPack=Infinity; b.frozen=true;
              window.tick=()=>SA.Battle.debug.step(1/60); tick()""")
        time.sleep(.25)
        assert js('page()==="guns" && b.p.copilots>0 && SA.S.previewOnly && SA.I18n.locale') == lang
        # 页签与实车炮位不得重叠，即使仪表纸条当前为空。
        assert js("""[...document.querySelectorAll('.deck-tabs button')].every(button => {
          const r = button.getBoundingClientRect(), keys = q('.dash-keys').getBoundingClientRect();
          return (r.bottom<=keys.top || r.right<=keys.left) && button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        })"""), w
        if not mobile:
            key('KeyD', kind='keyDown')
            key('Space', kind='keyDown')
            key('Tab')
            key('Tab', repeat=True)
            assert js('page()==="skills" && b.keys.right && b.keys.fire && document.activeElement===document.body')
            key('F1')
            key('F1', repeat=True)
            assert js('b.wingman.wingMode==="rush"')
            key('F1')
            assert js('b.wingman.wingMode==="guard" && b.convoy.order.recall')
            key('KeyD', kind='keyUp')
            key('Space', kind='keyUp')
            key('KeyR')
            key('Digit1')
            assert js('b.p.sel===b.p.groups[0] && page()==="skills"')
            key('Tab')
            key('F2')
            js('tick()')
            assert js('page()==="crew" && b.p.crewGroups.includes(b.p.groups[1]) && b.p.crewPriority?.includes(b.p.groups[1])'), js('[page(),b.p.groups,b.p.sel,b.p.crewGroups,b.p.crewPriority,errors]')
            key('F2')
            assert js('!b.p.crewPriority.length')
            key('KeyG')
            assert js('b.fireMode==="all"')
            key('Tab')
            assert js('page()==="guns"')
            # 编辑框、原生对话框、暂停和设置均不允许翻页，反向导航也不受影响。
            js("""window.field=document.createElement('input');document.body.append(field);field.focus()""")
            key('Tab')
            assert js('page()==="guns" && document.activeElement!==field')
            js("""field.remove();window.dialog=document.createElement('dialog');document.body.append(dialog);dialog.showModal()""")
            key('Tab')
            assert js('page()==="guns"')
            js('dialog.close();dialog.remove()')
            key('Tab', 8)
            assert js('page()==="guns"')
            for trigger in ['.bt-clock', '.bt-settings']:
                if trigger == '.bt-clock':
                    key('Escape')
                else:
                    js('q(".bt-settings").click()')
                wait('!q("#modal").hidden')
                for mod in [0, 8]:
                    key('Tab', mod)
                    assert js('page()==="guns" && q("#modal").contains(document.activeElement)')
                key('Escape')
                wait('q("#modal").hidden')
            key('Tab')
            assert js('page()==="skills"')
        else:
            stick = point('.bt-stick')
            stick['x'] += 27
            tab = point('[data-panel="skills"]')
            touch('Start', stick)
            touch('Start', stick, tab)
            # 此处 CDP 接收的是要松开的触点编号。只抬页签这一指，保留驾驶。
            touch('End', tab, first=2)
            wait('page()==="skills" && b.keys.right')
            action = point('[data-order="rush"]')
            touch('Start', stick, action)
            touch('End', action, first=2)
            wait('b.wingman.wingMode==="rush" && b.keys.right')
            touch('Start', stick, action)
            touch('Cancel')
            assert js('!b.keys.right && !b.keys.tap && !b.keys.fire && b.wingman.wingMode==="rush"')
            touch('Start', action)
            touch('Move', dict(x=action['x'], y=action['y']-68))
            touch('End')
            assert js('b.wingman.wingMode==="rush" && !b.keys.tap')
            touch('Start', action)
            touch('End')
            wait('b.wingman.wingMode==="guard"')
            touch('Start', point('[data-panel="crew"]'))
            touch('End')
            wait('page()==="crew"')
            touch('Start', point('.deck-crew button:not(:disabled)'))
            touch('End')
            wait('b.p.crewPriority?.length===1')
        assert not js('errors.length'), js('errors')
        print(w, h, lang, js('[page(), b.p.groups, b.p.crewPriority]'), flush=True)
        # 真实入口、同一人反复出舱与撤回。第一轮验证中途受击，第二轮在触点上撤单，最后一轮跑足四秒。
        if w in (1280, 844, 390):
            client.call('Page.navigate', {'url': origin + '/?feel=1&terrain=flat&repair=1&warAudio=0&lang=' + lang})
            wait('!!window.SA?.Battle?.debug?.B?.p.thrown && !SA.Battle.debug.B.intro && !!q(".dash-deck")')
            js("""window.db=SA.Battle.debug;window.b=db.B;window.p=b.p;
                  b.frozen=true;db.step(0);window.job=()=>p.repair?.phase;
                  window.slot=q('.deck-skills button');window.startX=p.pivX""")
            assert js('p.drivers===1 && p.crewSize===1 && !slot.disabled && SA.S.previewOnly')
            if mobile:
                touch('Start', point('[data-panel="skills"]'))
                touch('End')
            else:
                key('Tab')
            wait('page()==="skills"')

            def dispatch():
                if mobile:
                    touch('Start', point('.deck-skills button'))
                    touch('End')
                else:
                    key('F1')

            dispatch()
            js('db.step(1)')
            assert js('job()==="work" && !p.drivers && !b.keys.fire && !b.keys.tap')
            js('db.damage("p",8,14,"body",1); db.step(1/60)')
            assert js('job()==="back" && p.thrown && !p.drivers && slot.disabled')
            js('db.step(29/60)')
            assert js('!p.repair && p.thrown && p.drivers===1 && !slot.disabled')
            dispatch()
            js('db.step(.5)')
            dispatch()
            js('db.step(.5)')
            assert js('!p.repair && p.thrown && p.drivers===1')
            dispatch()
            js('db.step(3.5)')
            assert js('job()==="back" && !p.thrown && !p.drivers && !p.v.body[10][14].hp')
            js('db.step(.5); b.keys.right=true; db.step(1)')
            assert js('p.pivX>startX+1 && p.drivers===1 && !p.repair && slot.disabled && !p.events.fire && !errors.length'), js('errors')
            print(w, '返舱起步', js('p.pivX-startX'), flush=True)


if __name__ == '__main__':
    trial['run'](check)
