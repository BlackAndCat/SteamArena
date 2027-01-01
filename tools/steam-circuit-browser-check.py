"""原版突围蒸汽试驾。隔离临时浏览器，复用实车、武器和公开网址，对照开启与关闭音画回调的固定步。"""
import json
import pathlib
import runpy
import time

from browser_probe import evaluate


preview = runpy.run_path(str(pathlib.Path(__file__).with_name('terrain-viewport-check.py')))


# 控制只按固定步设置扳机、方向键和准星。双方加热、冷却、命中、击毁和热爆均来自实战。
REPLAY = r"""
({ vehicle, field, group, frames, height, silent, vFrames }) => {
  const options = SA.CampUI.convoyTrial(field, false, vehicle);
  if (options.trial.selected !== group) throw Error('试驾炮组和入口不一致');
  SA.Battle.start(options);
  const driver = SA.Battle.debug;
  const battle = driver.B;
  const car = battle.p;
  battle.frozen = true;
  battle.intro = null;
  battle.headless = silent;
  const sequence = [], affected = [], ruptures = [];
  const shots = [];
  const seen = new WeakSet();
  let frame = 0;
  let coldFrames = 0;
  let highest = 0;
  const readHeat = () => SA.Phys.temp(car.heat, car.heatCapacity);
  battle.onEvent = (kind, data) => {
    if (data.unit !== car.unitId) return;
    if (kind === 'steam') {
      sequence.push({ frame, ...data });
      if (data.action === 'flash') ruptures.push({ frame, heat: readHeat(), water: car.water, capacity: car.waterMax });
    }
    if (kind === 'hit' && data.reaction) affected.push({ frame, ...data });
  };

  function trigger() {
    if (vehicle === 'jet') return frame >= 364;
    if (vehicle === 'ram') return frame >= 480 && frame < 660;
    return frame < 1183 || (frame >= 1476 && frame < 1657) || (frame >= 1875 && frame < 2265);
  }

  // 反装炮先停稳、抬头。四弹离架后随车头方向跟进，不手调车速或弹道。
  function steer() {
    const rear = vehicle === 'ram';
    // 多佛顺坡会加速。进入第一段长坡时松开两步，在同一步承受热爆和两次破箱。
    const coast = vehicle === 'flash' && frame >= 600 && frame < 602;
    battle.keys.right = rear ? frame < 335 || frame >= 637 : !coast && frame < 2580;
    battle.keys.fire = trigger();
    battle.fireMode = battle.keys.fire ? null : 'hold';
    const cam = battle.cam;
    const x = rear
      ? Math.max(cam.x + 48 / cam.z, battle.bounds.left + 40, car.pivX - 520)
      : car.pivX + 270;
    const y = battle.bridge.groundAt(x) - height;
    battle.aimScreen = [(x - cam.x) * cam.z, (y - cam.y) * cam.z];
  }

  // 逐帧对照裸 V 输入。首发、反装推进和热爆发生前后都不应拦键或改写已设的扳机。
  for (; frame < frames; frame++) {
    steer();
    if (vFrames?.includes(frame)) for (const type of ['keydown', 'keyup']) {
      const event = new KeyboardEvent(type, { code: 'KeyV', key: 'v', bubbles: true, cancelable: true });
      if (!document.body.dispatchEvent(event)) throw Error('战斗拦截了 V');
    }
    driver.step(1 / 60);
    // 在同一固定步结尾读取受击后的真实库存和温度，避免后续散热掩盖额外冷却。
    const burst = ruptures.at(-1);
    if (burst?.frame === frame) Object.assign(burst, { finalHeat: readHeat(), finalWater: car.water, finalCapacity: car.waterMax });
    highest = Math.max(highest, readHeat());
    if (car.cold.some(cell => cell.hp > 0)) coldFrames++;
    for (const shot of battle.shots) {
      if (shot.from !== car || shot.pending || shot.delay > 0 || seen.has(shot)) continue;
      seen.add(shot);
      shots.push({
        frame, part: shot.weaponCell.id, vx: shot.vx, vy: shot.vy,
        range: shot.range, damage: shot.dmg, heat: shot.heatToEnemy,
      });
    }
  }
  const sample = {
    sequence, affected, ruptures, shots, time: battle.t, x: car.pivX, vx: car.vx, hits: car.events.hit,
    water: car.water, store: car.store, heat: readHeat(), highest, coldFrames,
    coldAtEnd: car.cold.some(cell => cell.hp > 0),
  };
  if (vFrames) {
    // 试驾本身不出结算单。截取实车后，三组以相同自动输入无画面打完，逐字段比较战报。
    battle.onEvent = null;
    battle.headless = true;
    battle.keys.right = true;
    battle.keys.fire = false;
    battle.fireMode = 'all';
    driver.step(130);
    if (!battle.result) throw Error('逐帧对照无战报');
    sample.report = battle.result;
  }
  return sample;
}
"""


def check(client):
    """验证入口炮组与开发副本相符，并监测所有本地档写入、删除和异步异常。"""
    client.call('Page.enable')
    client.sock.settimeout(130)
    client.call('Emulation.setDeviceMetricsOverride', {
        'width': 1440, 'height': 900, 'mobile': False, 'deviceScaleFactor': 1,
    })

    def js(source):
        return evaluate(client, source)

    def wait(source):
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            if js(source):
                return
            time.sleep(.05)
        raise AssertionError((source, js('window.failures')))

    wait('!!window.SA?.Battle?.debug?.B')
    base = js('location.origin')
    js("localStorage.setItem('steam_arena_save_v4', JSON.stringify(SA.S.d))")
    client.call('Page.addScriptToEvaluateOnNewDocument', {'source': """
      window.failures = [];
      window.addEventListener('error', event => failures.push(event.message));
      window.addEventListener('unhandledrejection', event => failures.push(String(event.reason)));
      window.saved = localStorage.getItem('steam_arena_save_v4');
      for (const method of ['setItem', 'removeItem', 'clear']) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function(key, ...values) {
          if (this === localStorage) failures.push({method, key});
          return original.call(this, key, ...values);
        };
      }
    """})

    def drive(vehicle, field, group, frames, height):
        url = base + f'/?feel=1&terrain={field}&convoy=1&steam={vehicle}'
        client.call('Page.navigate', {'url': url})
        wait(f"location.href === {json.dumps(url)} && !!window.SA?.Battle?.debug?.B?.circuit")
        wait("!SA.Battle.debug.B.intro")
        assert js("SA.S.previewOnly && !!saved && !!SA.Battle.debug.B.wingman")
        assert js("SA.Battle.debug.B.p.sel") == group
        assert js("SA.Battle.debug.B.ter.id") == field
        settings = dict(vehicle=vehicle, field=field, group=group, frames=frames, height=height)
        for silent in (False, True):
            options = json.dumps(dict(settings, silent=silent))
            data = js(f'({REPLAY})({options})')
            assert not js('failures.length'), js('failures')
            assert js("saved === localStorage.getItem('steam_arena_save_v4')")
            if not silent:
                painted = data
            else:
                assert data == painted, f'{vehicle} 的音画回调影响了弹丸、回路或车况'
        assert abs(painted['time'] * 60 - frames) < 1e-6
        print(vehicle, '实弹', len(painted['shots']), '命中', painted['hits'],
              '最高温度', round(painted['highest'], 2), '回路动作', len(painted['sequence']), flush=True)
        return painted

    jet = drive('jet', 'parade', 'steamjet', 790, 40)
    assert len(jet['shots']) == 107 and jet['hits'] == 26
    assert len(jet['sequence']) == 85
    assert all(row['route'] == 'tank' and row['rangeScale'] >= 1.26 for row in jet['sequence'])

    ram = drive('ram', 'parade', 'group2_rear', 840, 60)
    assert len(ram['shots']) == 4 and len(ram['sequence']) == 1
    thrust = ram['sequence'][0]
    assert thrust['action'] == 'thrust' and thrust['cost'] == 220 and 31 < thrust['boost'] < 32

    hot = drive('flash', 'dover', 'flamer', 2630, 250)
    assert 115 < hot['highest'] < 120 and hot['coldFrames'] == 0 and not hot['coldAtEnd']
    assert any(row['action'] == 'jet' and row['route'] == 'hot' for row in hot['sequence'])
    bursts = [row for row in hot['sequence'] if row['action'] == 'flash']
    assert not any(row['action'] == 'spill' for row in hot['sequence'])
    assert len(bursts) == 1 and 33 < bursts[0]['damage'] < 34
    # 双箱同时受损，库存随容量归零。正常热循环仍运行，实破当步不应再额外降温。
    [rupture] = hot['ruptures']
    assert rupture['frame'] == bursts[0]['frame'] == 2202
    assert 33 < rupture['water'] < 34 and rupture['capacity'] == 54
    assert rupture['finalWater'] == rupture['finalCapacity'] == 0
    assert abs(rupture['finalHeat'] - rupture['heat']) < .1
    # 同帧一炉波及两箱和喷口。按各自实物编号核对两箱实破，不能同一件承伤两次。
    source = bursts[0]['reaction']
    assert source['source']['id'] == 'boiler_s' and source['parent'] is None
    assert sorted(hit['id'] for hit in hot['affected']) == ['flamer', 'tank_s', 'tank_s']
    assert all(hit['reaction'] == source and hit['damage'] > 0 for hit in hot['affected'])
    tanks = [hit for hit in hot['affected'] if hit['id'] == 'tank_s']
    for hit in tanks:
        assert hit['frame'] == bursts[0]['frame'] and hit['broken'] and hit['damage'] < bursts[0]['damage']
        assert all(hit['target'][k] == hit[k] for k in ('id', 'r', 'c'))
    assert len({source['source']['uid'], *(hit['target']['uid'] for hit in hot['affected'])}) == 4
    print('三辆改装车的试驾回放逐弹相同，主档无写入。')


if __name__ == '__main__':
    preview['run'](check)
