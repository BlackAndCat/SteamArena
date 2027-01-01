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

    def screen(width, height, touch):
        client.call('Emulation.setDeviceMetricsOverride', {
            'width': width, 'height': height, 'mobile': touch, 'deviceScaleFactor': 1,
        })
        client.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5})

    def load(field, quad=False, from_start=False):
        width, height = (390, 844) if quad else (1280, 800)
        screen(width, height, quad)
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

    def boss_bar():
        """在正式画布上只观察一次重绘。铜框须低于已有顶部控件，实条用整车当前模块校核。"""
        state = js("""(() => {
          const ctx = main.getContext('2d'), fill = ctx.fillRect, bar = {};
          const {W, H} = SA.Battle.constants, rect = main.getBoundingClientRect();
          ctx.fillRect = function(x, y, w, h) {
            if (x === 24 && w === W - 48 && h === 22 && this.fillStyle === '#0d1016') bar.top = y;
            if (x === 28 && h === 14 && y === bar.top + 4) {
              if (this.fillStyle instanceof CanvasGradient) bar.live = w;
              if (this.fillStyle === SA.PAL.white) bar.trail = w;
            }
            fill.call(this, x, y, w, h);
          };
          try { tick(0); } finally { delete ctx.fillRect; }
          let hp = 0, bottom = rect.top;
          SA.V.each(fight.e.v, cell => { if (SA.V.alive(cell)) hp += cell.hp; });
          bar.expected = Math.round((W - 56) * Math.min(1, hp / fight.e.startHp));
          for (const el of document.querySelectorAll('.bt-top,.bt-plate,.bt-clock,.bt-ch-hud,.bt-settings,.dash-fire-modes,.dash-act,.wing-orders')) {
            const r = el.getBoundingClientRect();
            if (!el.hidden && r.height && getComputedStyle(el).visibility !== 'hidden' && r.top < rect.top + rect.height / 2)
              bottom = Math.max(bottom, r.bottom);
          }
          bar.gap = rect.top + bar.top * rect.height / H - bottom;
          return bar;
        })()""")
        assert state.get('live') == state['expected'] and state['gap'] > 0, state
        return state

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
    boss_bar()
    # 自然到场后单独重击驾驶舱，核对护盾、白条与暂停。该段不参与前面的通关判定。
    js("""window.shieldEvents = [];
      fight.onEvent = kind => { if (kind.startsWith('boss_shield')) shieldEvents.push(kind); };
      SA.V.each(fight.e.v, (cell, r, c, layer) => {
        if (SA.isCockpit(cell.id) && SA.V.alive(cell)) driver.damage('e', r, c, layer, 99999);
      })""")
    hit = boss_bar()
    assert js('!fight.e.bossShieldBroken') and hit['trail'] > hit['live'], hit
    assert js("shieldEvents.includes('boss_shield_hit')")
    assert boss_bar() == hit
    js('tick(.2)')
    assert boss_bar()['trail'] < hit['trail']
    intact()

    # 只击毁外甲和重炮，避免锅炉爆炸连带摧毁驾驶舱。判破只触发一次，白条等恢复步进后再缩短。
    js("""const cells = [];
      SA.V.each(fight.e.v, (cell, r, c, layer) => {
        if (SA.V.alive(cell) && ['armor', 'armor_heavy', 'cannon_heavy'].includes(cell.id)) cells.push([r, c, layer]);
      });
      for (const [r, c, layer] of cells) {
        if (fight.e.bossShieldBroken) break;
        if (fight.e.v[layer][r][c]?.hp > 0) driver.damage('e', r, c, layer, 99999);
      }""")
    broken = boss_bar()
    assert js('fight.e.bossShieldBroken && !fight.e.dead')
    assert hit['live'] > broken['live'] and broken['trail'] > broken['live'], broken
    assert boss_bar() == broken
    js('tick(.3)')
    assert boss_bar()['trail'] < broken['trail']
    assert js("shieldEvents.filter(k => k === 'boss_shield_break').length === 1")
    intact()

    # 战斗在开场时选择触控布局。先模拟真实设备再开城堡，亮分前后核对铜框和原控件。
    for width, height in [(1280, 800), (568, 320), (320, 568)]:
        touch = width < 600
        screen(width, height, touch)
        js("""{ const plan = SA.CampUI.convoyTrial('dover', false);
          SA.Battle.start({mode:'friendly', specialMode:'castle', terrain:'flat',
            enemyVehicle:plan.enemyVehicle, sandboxVehicle:plan.trial.vehicle});
          window.fight = driver.B;
          fight.frozen = true;
          window.main = document.querySelector('.bt-stage canvas.px'); }""")
        wait('!fight.intro && fight.e.boss')
        assert js("!!document.querySelector('.bt.touchui')") == touch
        assert js('!fight.e.bossShieldBroken')
        js('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
        for score in (False, True):
            js('fight.t = ' + ('SA.K.BATTLE_TIME - 29' if score else '1') + '; tick(0)')
            assert js("!!document.querySelector('.bt-clock.scoring')") == score
            assert js("!!document.querySelector('.bt-ch-hud:not([hidden])')")
            fresh = boss_bar()
            assert 'trail' not in fresh, fresh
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

    # 同一实车前方的远、近两处各放一艘艇。用真弹种核对实画帧，气囊主体不应让横射机枪穿过。
    for distance, style in [(296, 'strafe'), (56, 'drop')]:
        load('parade', from_start=True)
        state = js("""(() => {
          fight.fireMode = 'manual'; fight.gauntlet.nextPack = Infinity;
          driver.place('p', 600); driver.place('p', 300, 1); tick(.3);
          const ship = fight.bridge.spawnMob({kind:'gyro_drone', x:fight.p.pivX + %d,
            y:fight.bridge.groundAt(fight.p.pivX) - 208, delay:.12});
          for (let i = 0; i < 40 && !ship.fired; i++) tick(1/60);
          const original = SA.MobArt.mob, shot = fight.mobShots.at(-1)?.kind;
          let frame;
          SA.MobArt.mob = (kind, index) => {
            if (kind === ship.kind) frame = index;
            return original(kind, index);
          };
          try { tick(0); } finally { SA.MobArt.mob = original; }
          const art = original(ship.kind, frame), c = art.c;
          const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let crossed = 0;
          for (let row = 0; row < c.height; row++) {
            let ink = 0;
            for (let x = 0; x < c.width; x++) if (data[(row*c.width+x)*4+3]) ink++;
            if (ink < c.width / 2) continue;
            const y = ship.y + (row + .5 - art.ay) * ship.zoom;
            if (fight.mobSystem.trace(ship.x-130, y, ship.x+130, y, 1)?.result.mob !== ship) crossed++;
          }
          return {shot, frame, crossed};
        })()""" % distance)
        assert state['shot'] == style and state['crossed'] == 0, state
        assert (state['frame'] == 4 if style == 'drop' else state['frame'] < 4), state
        intact()
    print('编队与压轴实战通过，双侧警戒正确，临时主档未写入，竖屏取样亮度种数', colors)


if __name__ == '__main__':
    trial['run'](check)
