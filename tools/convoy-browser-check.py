"""真实试驾入口、编队换位、屏外警戒和竖屏取景。使用临时浏览器档案和只读回环服务。"""
import json
import pathlib
import runpy
import time

from browser_probe import evaluate


trial = runpy.run_path(str(pathlib.Path(__file__).with_name('terrain-viewport-check.py')))


def check(client):
    """试驾不需要解锁、正式签位或写入玩家进度。用实际控件下令，长时间段用相同固定步推进。"""
    client.call('Page.enable')
    client.sock.settimeout(75)

    def js(expression):
        return evaluate(client, expression)

    def wait(expression, timeout=18):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if js(expression):
                return
            time.sleep(.035)
        raise AssertionError((expression, js('window.failures')))

    wait('!!window.SA?.Battle?.debug?.B', 60)
    base = js('location.origin')
    # 临时档中放置可解析的主进度，试驾期间即使写回原值也能被发现。
    js("""localStorage.setItem('steam_arena_save_v4', JSON.stringify(SA.S.d))""")
    client.call('Page.addScriptToEvaluateOnNewDocument', {'source': """
      window.failures = [];
      window.addEventListener('error', event => failures.push(event.message));
      window.addEventListener('unhandledrejection', event => failures.push(String(event.reason)));
      window.saved = localStorage.getItem('steam_arena_save_v4');
      window.writes = [];
      for (const method of ['setItem', 'removeItem', 'clear']) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function(key, ...values) {
          if (this === localStorage) writes.push([method, key]);
          return original.call(this, key, ...values);
        };
      }
    """})

    def load(field, quad=False, from_start=False):
        touch = quad
        width, height = (390, 844) if touch else (1280, 800)
        client.call('Emulation.setDeviceMetricsOverride', {
            'width': width, 'height': height, 'mobile': touch, 'deviceScaleFactor': 1,
        })
        client.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5})
        url = base + f'/?feel={2 if quad else 1}&terrain={field}&convoy=1'
        client.call('Page.navigate', {'url': url})
        # 压轴复验要从第 0 步按住方向键。入场镜头仍由正式页面播完，接管前不让车辆先走若干步。
        wait("!!window.SA?.Battle?.debug?.B?.gauntlet")
        if from_start:
            js('SA.Battle.debug.B.frozen = true')
        wait("!SA.Battle.debug.B.intro")
        js("""window.driver = SA.Battle.debug;
            window.fight = driver.B;
            window.tick = seconds => { fight.frozen = true; driver.step(seconds); };
            window.main = document.querySelector('.bt-stage canvas.px');
            window.scope = document.querySelector('.bt-scope');""")
        assert js('SA.S.previewOnly && fight.speed === 1 && fight.wingman && !!saved')
        assert js("fight.ter.id") == field
        assert js("fight.p.chassisId") == ('quad' if quad else 'track')
        assert js("document.querySelectorAll('.wing-orders button').length") == 3

    def intact():
        assert not js('failures.length || writes.length'), js('[failures,writes]')
        assert js("saved === localStorage.getItem('steam_arena_save_v4')")

    def order(mode):
        js("""document.querySelector('[data-panel="skills"]').click()""")
        button = js("""(() => {
          const button = document.querySelector('.wing-orders button[data-order="' + %s + '"]');
          const rect = button.getBoundingClientRect();
          const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
          if (!button.contains(document.elementFromPoint(x, y))) throw Error('编队键被遮挡');
          return {x, y};
        })()""" % json.dumps(mode))
        for action in ('mousePressed', 'mouseReleased'):
            client.call('Input.dispatchMouseEvent', {
                **button, 'type': action, 'button': 'left', 'clickCount': 1,
            })
        assert js('fight.wingman.wingMode') == mode
        assert js("""document.querySelector('.wing-orders [aria-pressed="true"]').dataset.order""") == mode

    load('parade')
    order('rush')
    wait('fight.convoy.lane > 0')
    js('tick(3.6)')
    assert js('fight.convoy.lane === 1 && SA.GauntletView.lanePose(fight).rise > 25')
    js('tick(5)')
    assert js('fight.convoy.side === 1 && !fight.convoy.lane')
    order('rear')
    js('tick(10)')
    assert js('fight.convoy.side === -1 && !fight.convoy.lane')
    # 在实战视口外两侧各放一辆精英，检查同边标记合并、本侧入镜熄灭和静场熄灭。
    js("""driver.place('p', 610);
      driver.place('p', 310, 1);
      window.spawn = (side, x) => fight.bridge.spawnEnemy({
        ...fight.gauntlet.ticket.vehicles[0], spawnSide: side, x, aim: 0.8, hpMul: 1,
      });
      window.west = spawn('left', -780);
      window.east = spawn('right', 1990);
      window.edges = () => SA.GauntletView.threats(fight);
      tick(1/60);""")
    assert js('edges().left?.weight === 3 && edges().right?.weight === 3')
    js("fight.bridge.place(east, 995);tick(1/60)")
    assert js('edges().left?.weight === 3 && !(edges().right?.weight >= 3)')
    intact()

    # 击毁真实小兵，跟踪同一批片件，确认轻重分离、阻力与实地落稳。
    load('dover')
    js("""fight.gauntlet.nextPack = Infinity; fight.parts.length = 0;
      const soldier = fight.bridge.spawnMob({kind:'soldier', x:fight.p.pivX+240});
      fight.mobSystem.strike(soldier, 9999, 'bullet', {from:fight.p, vx:200});
      window.fragments = fight.parts.filter(a=>a.col?.piece);
      window.heavy = fragments.find(a=>a.col.wreck);
      window.startX = heavy.x; window.startSpeed = heavy.vx; tick(.28);""")
    assert js('fragments.length===7 && fragments.every(p=>p.x>startX) && heavy.vx<startSpeed')
    assert js('heavy.vy>0 && fragments.some(p=>p.vy<0)')
    js('tick(1.5)')
    assert js('heavy.down && !heavy.vx && !heavy.vy && fight.parts.includes(heavy)')
    intact()

    # 真实双车签不改血量、不改时钟。在多佛从开场开火，停于上坡，等待汽笛与压轴车。
    load('dover', from_start=True)
    assert js('fight.t === 0 && fight.opts.trial.seed === 20261230')
    js("""fight.keys.right = true; fight.fireMode = 'all'; tick(30.8);
      fight.keys.right = false; tick(25);""")
    assert js('fight.gauntlet.quiet && !Object.values(SA.GauntletView.threats(fight)).some(Boolean)')
    js('tick(fight.gauntlet.quietUntil - fight.t - .22)')
    assert js('!!SA.Gauntlet.approach(fight)')
    js('tick(.27)')
    assert js("""fight.gauntlet.act === 2 && !fight.gauntlet.quiet && fight.enemies.some(car => {
      const box = fight.bridge.bounds(car);
      return car.boss && !car.dead && box.right > fight.cam.x && box.left < fight.cam.x + fight.cam.w;
    })""")
    assert js('fight.p.events.fire > 0 && fight.wingman.events.fire > 0 && fight.p.facing === 1')
    intact()

    # 竖屏只放大交火目标。先检查未接敌的空场，再看兵线和静场切换。
    load('tower', quad=True)
    wait('!!scope?.width && scope.offsetWidth > 0')
    js("""fight.frozen = true; fight.mobs.length = 0; fight.gauntlet.nextPack = Infinity; tick(1/60);""")
    assert js("!scope.classList.contains('on')")
    js("""fight.bridge.spawnMob({kind:'soldier', x:fight.p.pivX + 313}); tick(.08);""")
    wait("scope.classList.contains('on')")
    colors = js("""(() => {
      const pixels = scope.getContext('2d').getImageData(0, 0, scope.width, scope.height).data;
      const samples = new Set();
      for (let i = 0; i < pixels.length; i += 4 * 31) if (pixels[i+3]) samples.add(pixels[i]);
      return samples.size;
    })()""")
    assert colors > 8, colors
    js("""fight.gauntlet.quiet = true; fight.gauntlet.clearAt = fight.t;
          fight.gauntlet.quietUntil = fight.t + 5; tick(.08);""")
    assert js("!scope.classList.contains('on')")
    intact()
    print('编队与压轴实战通过，双侧警戒正确，临时主档未写入，竖屏取样亮度种数', colors)


if __name__ == '__main__':
    trial['run'](check)
