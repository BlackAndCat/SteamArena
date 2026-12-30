"""真实浏览器的主动掉头操作。只在回环只读服务与新建的临时浏览器资料中运行。"""
import json
import pathlib
import runpy
import time

from browser_probe import evaluate

# 复用正式试驾的静音入口，不建立第二套可写的预览服务。
trial = runpy.run_path(str(pathlib.Path(__file__).with_name('terrain-viewport-check.py')))


def check(client):
    """覆盖真实键盘、触控、重复键、中断与掉头后继续驾驶，不改正式存档。"""
    client.sock.settimeout(90)
    client.call('Page.enable')

    def js(expression):
        return evaluate(client, expression)

    def wait(expression, timeout=8):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if js(expression):
                return
            time.sleep(.025)
        raise AssertionError((expression, js('window.turnErrors')))

    def load(width, height, touch, quad):
        client.call('Emulation.setDeviceMetricsOverride', {
            'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': touch,
        })
        client.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5})
        js('openTest(' + json.dumps(quad) + ')')
        wait('!fight.intro && !dial.hidden && !dial.disabled')
        assert js('dial.textContent === "" && !dial.title')
        controls = js('controlBoxes()')
        assert controls['visible'] and controls['clear'], controls
        return controls

    def key(code, kind, repeat=False, modifiers=0):
        client.call('Input.dispatchKeyEvent', {
            'type': kind, 'key': code[-1].lower(), 'code': code, 'autoRepeat': repeat,
            'windowsVirtualKeyCode': ord(code[-1]), 'modifiers': modifiers,
        })

    def touch(kind, *points):
        client.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': list(points)})

    wait('!!window.SA?.Battle?.debug?.B', 60)
    js("""window.turnErrors = [];
      window.addEventListener('error', event => turnErrors.push(event.message));
      window.addEventListener('unhandledrejection', event => turnErrors.push(String(event.reason)));
      const report = console.error.bind(console);
      console.error = (...args) => {
        turnErrors.push(String(args[0]?.stack || args[0]));
        report(...args);
      };
      window.openTest = quad => {
        const options = SA.CampUI.terrainTrial('flat', quad);
        SA.Battle.start({ mode: 'friendly', terrain: 'flat', sandboxVehicle: options.trial.vehicle,
          enemyVehicle: options.enemyVehicle });
        window.fight = SA.Battle.debug.B;
        window.car = fight.p;
        fight.replayDriver = () => {};
        window.dial = document.querySelector('.bt-turn');
        if (!dial) throw Error('缺少回转控制');
      };
      window.controlBoxes = () => {
        const box = dial.getBoundingClientRect();
        const steer = document.querySelector('.bt-stick')?.getBoundingClientRect();
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        const others = document.querySelectorAll('.bt button,.bt-stick,.bt-aimhome,.dash-car,.dash-keys');
        const clear = Array.from(others).every(item => {
          if (item === dial || !item.offsetWidth || !item.offsetHeight) return true;
          const r = item.getBoundingClientRect();
          return r.right <= box.left || r.left >= box.right || r.bottom <= box.top || r.top >= box.bottom;
        });
        const visible = box.width >= 44 && box.height >= 44 && box.left >= 0 && box.top >= 0 &&
          box.right <= innerWidth && box.bottom <= innerHeight && dial.contains(document.elementFromPoint(x,y));
        return { clear, visible, x, y,
          steer: steer && { x: steer.x + steer.width * .78, y: steer.y + steer.height * .5 } };
      };""")
    button = load(1280, 800, False, False)
    key('KeyE', 'keyDown', repeat=True)
    key('KeyE', 'keyUp')
    key('KeyE', 'keyDown', modifiers=2)
    key('KeyE', 'keyUp')
    assert js('!fight.turnRequested && !car.turn')
    key('KeyE', 'keyDown')
    wait('car.turn?.progress > .15')
    key('KeyE', 'keyDown', repeat=True)
    wait('!car.turn && car.facing === -1 && !dial.disabled')
    key('KeyE', 'keyDown', repeat=True)
    key('KeyE', 'keyUp')
    assert js('!fight.turnRequested && !car.turn')
    for kind in ('mousePressed', 'mouseReleased'):
        client.call('Input.dispatchMouseEvent', {
            'type': kind, 'x': button['x'], 'y': button['y'], 'button': 'left', 'clickCount': 1,
        })
    wait('car.turn?.fromFacing === -1')
    wait('!car.turn && car.facing === 1')
    # 第一指持续推动摇杆。第二指单独抬起，不能清掉第一指、触发炮火或在锁止后反向行驶。
    for width, height, quad in [(844, 390, True), (540, 280, False), (320, 640, True), (390, 844, False)]:
        controls = load(width, height, True, quad)
        steering = dict(controls['steer'], id=3)
        turning = dict(x=controls['x'], y=controls['y'], id=8)
        touch('touchStart', steering)
        wait('fight.keys.right && car.vx > 6')
        touch('touchStart', steering, turning)
        wait('car.turn?.progress > .25')
        assert js('fight.keys.right && !fight.keys.fire && car.dir === 0')
        touch('touchEnd', turning)
        wait('!car.turn && car.facing === -1 && car.dir === 1 && car.vx > 6')
        touch('touchEnd')
        wait('!fight.keys.right')
        assert js('!car.events.fire && !turnErrors.length'), js('turnErrors')
    print('实战按键、长按防重、反向鼠标操作、四种触屏尺寸与双指驾驶通过。')


if __name__ == '__main__':
    trial['run'](check)
