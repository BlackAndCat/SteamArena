"""移动界面回归。用隔离的 Chromium 派发触屏事件，不生成截图或改写项目文件。"""
import importlib.util
import json
import pathlib
import sys
import time

sys.dont_write_bytecode = True
VIEWPORTS = ((390, 844), (844, 390), (667, 375), (320, 568), (568, 320), (1280, 800))


def check(cdp):
    """检查真实 CSS 命中区域、原生滚动及双指输入，汇总全部视口的失败。"""
    failures = []
    touching = False

    def js(source):
        result = cdp.call('Runtime.evaluate', {
            'expression': source, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in result:
            raise AssertionError(result['exceptionDetails'])
        return result.get('result', {}).get('value')

    def ready():
        for _ in range(200):
            try:
                if js('!!window.SA?.Battle?.debug?.B'):
                    return
            except RuntimeError as error:
                if 'execution context' not in str(error):
                    raise
            time.sleep(.1)
        raise AssertionError('游戏试驾启动超时')

    def case(name, run):
        try:
            run()
            print('通过', name, flush=True)
        except Exception as error:
            failures.append(f'{name}，{error}')
            print(json.dumps({'检查': name, '失败': str(error)}, ensure_ascii=False), flush=True)
        finally:
            if touching:
                touch('touchCancel')

    def touch(kind, points=()):
        nonlocal touching
        cdp.call('Input.dispatchTouchEvent', {
            'type': kind,
            'touchPoints': [{'id': ident, 'x': x, 'y': y} for ident, x, y in points]})
        touching = bool(points)

    def boxes(selector):
        return js('''(selector => [...document.querySelectorAll(selector)].map(e => {
          const r = e.getBoundingClientRect(), c = getComputedStyle(e);
          const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return {name: e.textContent.trim(), x:r.x, y:r.y, w:r.width, h:r.height,
            shown:c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0,
            hit:!!t && (t===e || e.contains(t)), target:t?.className };
        }))(''' + json.dumps(selector) + ')')

    def sizes(selector, scrollable=False):
        items = [item for item in boxes(selector) if item['shown']]
        assert items, f'{selector} 没有可见控件'
        bad = [item for item in items if min(item['w'], item['h']) < 43.9 or
               (not scrollable and not item['hit'])]
        assert not bad, f'{selector} 触摸面积或中心命中不合格 {bad}'
        return items

    def center(selector):
        items = [item for item in boxes(selector) if item['shown']]
        assert items, f'{selector} 不可见'
        item = items[0]
        assert item['hit'], f'{selector} 中心被遮住或在屏幕外 {item}'
        return item['x'] + item['w'] / 2, item['y'] + item['h'] / 2

    def tap(selector):
        touch('touchStart', [(1, *center(selector))])
        touch('touchEnd')
        time.sleep(.16)

    def reveal(selector):
        js('document.querySelector(' + json.dumps(selector) + ''').scrollIntoView({
          block:'nearest',inline:'nearest',behavior:'instant'})''')
        time.sleep(.18)

    def arena():
        js("SA.UI.hideModal(); SA.Arena.open('commercial', true)")
        time.sleep(.35)
        sizes('.m-bar-btn')
        sizes('.ch-tab', scrollable=True)
        sizes('.ch-tab.on')
        tap('.m-bet-btn')
        sizes('.m-bet-x')
        tap('.m-bet-x')
        assert not boxes('.m-bet-pop'), '押注未关闭'

    def editor():
        js('''SA.UI.hideModal();
          for(const id of Object.keys(SA.MODULES)) SA.S.addInv(id,1,1);
          SA.Editor.open('mods')''')
        time.sleep(.35)

    def license_panel():
        sizes('.ed-drawer-tab,.ed-lever button,.ed-lic-crest,.ed-zoom')
        tap('.ed-lic-crest')
        close = '.lic-cert-close' if boxes('.lic-cert-close') else '.lic-book-hd button'
        sizes(close)
        tap(close)
        assert not boxes('.lic-cert-overlay,.lic-book-panel'), '证书或档案未关闭'

    def pinch():
        # 两指接管后只允许切换一次倍率，不因余指移动而安装、拆件。
        if boxes('.ed-zoom.on'):
            tap('.ed-zoom')
        old = js('JSON.stringify([SA.S.d.vehicle,SA.S.d.inv])')
        canvas = boxes('.ed-stage > canvas')[0]
        x, y = canvas['x'] + canvas['w']/2, canvas['y'] + canvas['h']/2
        targets = js('''(() => {
          const r=document.querySelector('.ed-stage > canvas').getBoundingClientRect();
          return [-48,48].map(dx=>document.elementFromPoint(r.x+r.width/2+dx,r.y+r.height/2)?.className);
        })()''')
        touch('touchStart', [(1, x-48, y)])
        touch('touchStart', [(1, x-48, y), (2, x+48, y)])
        for gap in (76, 25):
            touch('touchMove', [(1, x-gap, y), (2, x+gap, y)])
            time.sleep(.13)
            assert boxes('.ed-zoom.on'), f'双指放大失效或同次手势反复换档 {gap} {targets} {canvas}'
        touch('touchEnd')
        assert old == js('JSON.stringify([SA.S.d.vehicle,SA.S.d.inv])'), '双指误改资产'

    def parts():
        tap('.ed-drawer-tab-right')
        time.sleep(.2)
        tap('.ed-cat .ed-tab')

    def drag_cancel():
        # 图片是行的子节点。横拖移交指针捕获时，图片的失捕事件不能提前取消拖动。
        js("document.querySelector('.ed-cat .panel-list').scrollTop=0")
        time.sleep(.2)
        before = js('JSON.stringify([SA.S.d.vehicle,SA.S.d.inv])')
        x, y = center('.ed-cat .mrow .pic')
        touch('touchStart', [(1, x, y)])
        for dx in (18, 30, 45):
            touch('touchMove', [(1, x+dx, y)])
            time.sleep(.06)
        time.sleep(.22)
        assert not boxes('.ed.drawer-right-open'), '横拖图片没有移开抽屉'
        touch('touchCancel')
        time.sleep(.24)
        assert boxes('.ed.drawer-right-open'), '取消拖动后抽屉没有恢复'
        assert before == js('JSON.stringify([SA.S.d.vehicle,SA.S.d.inv])'), '取消拖动误改资产'

    def scroll(source):
        # 图和文字分别从同一列表顶部开始，真实触摸决定浏览器是否滚动。
        expression = '''(source => {
          const list=document.querySelector('.ed-cat .panel-list');
          if(!list) throw Error('零件列表缺失');
          list.scrollTop=0;
          const a=list.getBoundingClientRect();
          const row=[...list.querySelectorAll('.mrow')].find(e=>{
            const r=e.getBoundingClientRect();
            return r.top>Math.max(a.top,0)+30 && r.bottom<Math.min(a.bottom,innerHeight)-35;
          });
          if(!row) throw Error('找不到完整可见零件行');
          const e=row.querySelector(source),r=e.getBoundingClientRect();
          return {x:r.x+r.width/2,y:r.y+r.height/2,before:list.scrollTop,
            total:list.scrollHeight,client:list.clientHeight};
        })(''' + json.dumps(source) + ')'
        point = js(expression)
        assert point['total'] > point['client'] + 72, f'零件清单不足以滚动 {point}'
        touch('touchStart', [(1, point['x'], point['y'])])
        for step in range(1, 7):
            touch('touchMove', [(1, point['x'], point['y'] - step * 12)])
            time.sleep(.03)
        touch('touchEnd')
        time.sleep(.2)
        after = js("document.querySelector('.ed-cat .panel-list').scrollTop")
        assert after > point['before'] + 8, f'{source} 起滑后没有纵滚 {point}，结束 {after}'
        return after - point['before']

    def late_workshop():
        # 仅在内存档开放后期工具，直接检查最窄横竖屏的炮序、车体、专精与升材。
        js('''SA.S.d.vehicle=SA.V.clone(SA.Camp.stage(5,5).vehicle);
          SA.S.d.camp.mat=4;
          SA.S.d.camp.feat=[...new Set([...SA.S.d.camp.feat,'blueprints','side'])];
          SA.Editor.open('mods')''')
        time.sleep(.3)
        reveal('.weapon-order-btn')
        tap('.weapon-order-btn')
        order = 'SA.V.weaponGroups(SA.S.d.vehicle).map(g=>g.id)'
        before = js(order)
        reveal('.wo-slot:first-child')
        first = center('.wo-slot:first-child')
        last = center('.wo-slot:last-child')
        last = (last[0] + 6, last[1])  # 让首格明确越过末格中央，避免四舍五入落在分界线上。
        for cancel in (True, False):
            touch('touchStart', [(1, *first)])
            touch('touchMove', [(1, *last)])
            time.sleep(.15)
            if cancel:
                touch('touchStart', [(1, *last), (2, *first)])
                touch('touchCancel')
            else:
                touch('touchEnd')
            time.sleep(.16)
            assert (before == js(order)) == cancel, '炮序取消或提交有误'
        tap('.wo-close')
        assert not any(item['shown'] for item in boxes('.ed-weapon-bar')), '炮序未关闭'
        tap('.ed-drawer-tab-right')
        hulls = '.panel-bottom-tabs button:nth-child(3)'
        reveal(hulls)
        tap(hulls)
        tap('.hull-nav-item')
        sizes('.hsm-close')
        tap('.hsm-close')
        assert js("document.querySelector('.hull-stage-modal').hidden"), '车体详情未关闭'
        assert boxes('.ed.drawer-right-open'), '关闭详情未回到车体清单'
        workshop = '.panel-bottom-tabs button:nth-child(2)'
        reveal(workshop)
        tap(workshop)
        skill = '.utree-hex.is-center'
        reveal(skill)
        sizes(skill)
        points = js('SA.S.upgradePoints()')
        touch('touchStart', [(1, *center(skill))])
        time.sleep(.55)
        assert boxes('.utree-tip'), '长按专精看不到详情'
        touch('touchEnd')
        time.sleep(.16)
        assert points == js('SA.S.upgradePoints()') and not boxes('.utree-tip'), '长按误购或说明残留'
        tap('.ed-drawer-tab-right')
        time.sleep(.2)
        reveal('.material-up')
        tap('.material-up')
        sizes('.material-up.on,.ed-drawer-tab,.ed-lever button')
        tap('.material-up.on')
        assert not boxes('[data-page-key="upgrade-mode"]'), '未退出升级材质'

    def overflow_order():
        # 在隔离档中摆六种炮，只检查条目浏览和排序，不作为载具合法性或关卡进度测试。
        js("""SA.S.d.vehicle=SA.V.fromCells('test',
          ['cannon_s','cannon','mg','mortar','mg_s','harpoon'].map((id,i)=>
          ['body',i<3?6:9,2+i%3*4,id,1,1]));SA.Editor.open('mods')""")
        time.sleep(.3)
        reveal('.weapon-order-btn')
        tap('.weapon-order-btn')
        track = sizes('.wo-track')[0]
        order = 'SA.V.weaponGroups(SA.S.d.vehicle).map(g=>g.id)'
        before = js(order)
        x, y = center('.wo-slot:nth-child(3)')
        touch('touchStart', [(1, x, y)])
        for dx in (16, 55, 120, 190):
            touch('touchMove', [(1, x-dx, y)])
            time.sleep(.035)
        touch('touchEnd')
        time.sleep(.16)
        scroll = "document.querySelector('.wo-track').scrollLeft"
        assert js(scroll) > 80 and js(order) == before, '横滑没有浏览到后排或误改了顺序'
        for cancel in (True, False):
            touch('touchStart', [(1, *center('.wo-slot:last-child'))])
            time.sleep(.46)
            assert boxes('.wo-drag-ghost'), '长按没有拎起末格'
            touch('touchMove', [(1, track['x'] + 6, y)])
            for _ in range(30):
                time.sleep(.08)
                if js(scroll) == 0 and boxes('.wo-slot.is-default.is-ghost'):
                    break
            assert js(scroll) == 0 and boxes('.wo-slot.is-default.is-ghost'), '拖到边缘没有排到首格'
            touch('touchCancel' if cancel else 'touchEnd')
            time.sleep(.2)
            if cancel:
                assert js(order) == before and js(scroll) > 80, '取消排序后顺序或位置丢失'
            else:
                assert js(order) == before[-1:] + before[:-1], '跨屏排序提交错误'
        tap('.wo-close')

    def battle():
        # 普通友谊赛显示火控。试驾票据和序战会主动隐藏火控，不用于此检查。
        js('''(()=>{SA.UI.hideModal();SA.Battle.start({mode:'friendly',
          sandboxVehicle:SA.Camp.stage(5,5).vehicle,enemyVehicle:SA.Camp.stage(5,5).vehicle});
          const b=SA.Battle.debug.B;b.intro=null;b.frozen=true;
          b.aimScreen=[1280*.55,720*.4];SA.Battle.debug.step(.15)})()''')
        time.sleep(.3)

    def controls():
        for selector in ('.dash-fire-modes button', '.dash-act .px-btn', '.dash-key:not(.empty)',
                         '.bt-settings', '.bt-stick', '.bt-aimhome'):
            sizes(selector)

    def settings():
        tap('.bt-settings')
        sizes('#modal .dlg-head-close')
        if height == 320:
            # 矮横屏左栏纸边也能起滑，触摸右栏浏览命令时不能误点或带走左栏。
            body = sizes('#modal .panel-body')[0]
            actions = sizes('#modal .dialog-actions')[0]
            assert body['h'] >= 160 and actions['x'] >= body['x'] + body['w'] - 1, '设置正文被压扁'
            sizes('.settings-slider')
            for item, selector in ((body, '.panel-body'), (actions, '.dialog-actions')):
                x, y = item['x'] + 9, item['y'] + item['h'] - 22
                touch('touchStart', [(1, x, y)])
                for step in range(1, 7):
                    touch('touchMove', [(1, x, y-step*17)])
                    time.sleep(.035)
                touch('touchEnd')
                time.sleep(.32)
                scroll = js("document.querySelector('#modal " + selector + "').scrollTop")
                assert scroll > 8, f'设置起滑失败 {selector} {scroll}'
            sizes('#modal .dlg-head-close')
        tap('#modal .dlg-head-close')
        assert js("document.querySelector('#modal').hidden"), '战斗设置无法关闭'

    def fire_modes():
        for mode, expected in (('auto', 'auto'), ('all', 'all'), ('hold', 'hold'), ('hold', None)):
            tap('.dash-fire-modes button[data-mode="' + mode + '"]')
            active = js('''[SA.Battle.debug.B.fireMode, Array.from(document.querySelectorAll(
              '.dash-fire-modes button[aria-pressed="true"]'), b => b.dataset.mode)]''')
            assert active == [expected, [expected] if expected else []], f'火控状态与高亮不一致 {active}'
        # 计时牌不属于瞄准面，按下和松开都不能转成一次点射。
        tap('.bt-clock')
        assert not js('Object.values(SA.Battle.debug.B.keys).some(Boolean)'), '点仪表误操作'

    def relative_aim():
        x, y = center('.bt-aimhome')
        before = js('SA.Battle.debug.B.aimScreen.slice()')
        touch('touchStart', [(1, x, y)])
        down = js('SA.Battle.debug.B.aimScreen.slice()')
        assert max(abs(a-b) for a, b in zip(before, down)) < .1, f'按下右圈准星跳动 {before} -> {down}'
        touch('touchMove', [(1, x + 15, y)])
        time.sleep(.08)
        moved = js('SA.Battle.debug.B.aimScreen.slice()')
        assert moved[0] > down[0] + .5, f'右圈右移准星未随动 {down} -> {moved}'
        touch('touchCancel')
        return {'按下': down, '右移': moved}

    def dual_input(end):
        sx, sy = center('.bt-stick')
        ax, ay = center('.bt-aimhome')
        touch('touchStart', [(1, sx, sy)])
        touch('touchMove', [(1, sx + 24, sy)])
        touch('touchStart', [(1, sx + 24, sy), (2, ax, ay)])
        active = js('({keys:{...SA.Battle.debug.B.keys},aim:SA.Battle.debug.B.aimScreen.slice()})')
        assert active['keys']['right'] and active['keys'].get('pointer'), f'双指没有同时驾驶和瞄准 {active}'
        # 多点移动由浏览器按帧合并。等待下一帧的指针事件到达后再核对两路输入。
        touch('touchMove', [(1, sx + 24, sy), (2, ax + 18, ay)])
        time.sleep(.08)
        after = js('({keys:{...SA.Battle.debug.B.keys},aim:SA.Battle.debug.B.aimScreen.slice()})')
        assert after['keys']['right'] and after['aim'][0] > active['aim'][0], f'双指移动互相打断 {active} -> {after}'
        if end == 'rotate':
            cdp.call('Emulation.setDeviceMetricsOverride', {
                'width': height, 'height': width, 'deviceScaleFactor': 1, 'mobile': True})
            time.sleep(.25)
        elif end == 'release':
            # 普通抬手允许排入一帧短点射，驾驶与持续开火必须立刻松开。
            touch('touchEnd')
            keys = js('({...SA.Battle.debug.B.keys})')
            assert not any(v for k, v in keys.items() if k != 'tap'), f'双指松手后残留输入 {keys}'
            js('SA.Battle.debug.step(.05)')
            return
        else:
            touch('touchCancel')
        clean = js('({keys:{...SA.Battle.debug.B.keys},held:SA.Battle.debug.B.p.fireHeld,release:SA.Battle.debug.B.p.release})')
        assert not any(clean['keys'].values()) and not clean['held'] and not clean['release'], f'系统取消后残留输入 {clean}'
        return clean

    ready()
    # 仅替换本次空白档案内的存储接口。正式用户的档案不在这个浏览器进程中。
    js('''(()=>{const m=new Map();Storage.prototype.getItem=function(k){return m.get(k)??null};
      Storage.prototype.setItem=function(k,v){m.set(String(k),String(v))};
      Storage.prototype.removeItem=function(k){m.delete(k)};Storage.prototype.clear=function(){m.clear()};
      SA.S.d.opening={phase:'duel'};SA.S.skipTutorial();})()''')
    cdp.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5})
    for width, height in VIEWPORTS:
        cdp.call('Emulation.setDeviceMetricsOverride', {
            'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': True})
        time.sleep(.15)
        viewport = js('[innerWidth,innerHeight,matchMedia("(pointer: coarse)").matches]')
        assert viewport == [width, height, True], f'触摸视口未生效 {viewport}'
        prefix = f'{width}×{height}'
        case(prefix + ' 出战与押注', arena)
        editor()
        case(prefix + ' 资格证关闭', license_panel)
        case(prefix + ' 蓝图双指缩放', pinch)
        parts()
        case(prefix + ' 图片拖动与取消', drag_cancel)
        case(prefix + ' 零件图片起滑', lambda: scroll('.pic'))
        case(prefix + ' 零件文字起滑', lambda: scroll('.mid'))
        if min(width, height) == 320:
            case(prefix + ' 后期车间操作', late_workshop)
            case(prefix + ' 多炮横滑与跨屏排序', overflow_order)
        battle()
        case(prefix + ' 战斗触摸面积', controls)
        case(prefix + ' 火控与仪表防误触', fire_modes)
        case(prefix + ' 右圈相对瞄准', relative_aim)
        case(prefix + ' 双指正常松手', lambda: dual_input('release'))
        case(prefix + ' 双指与取消', lambda: dual_input('cancel'))
        case(prefix + ' 战斗设置关闭', settings)
        case(prefix + ' 双指转屏', lambda: dual_input('rotate'))
    assert not failures, '\n'.join(failures)


def main():
    """共用地形回归的隔离环境，正式存档不会进入浏览器。"""
    root = pathlib.Path(__file__).resolve().parent.parent
    sys.path.insert(0, str(root / 'tools'))
    spec = importlib.util.spec_from_file_location('terrain_viewport_host', root / 'tools' / 'terrain-viewport-check.py')
    host = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(host)
    host.run(checker=check)


if __name__ == '__main__':
    main()
