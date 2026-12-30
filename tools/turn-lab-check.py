"""用本机 Chrome 核对转身样机并保存四个角度的视图。用法为 python -B tools/turn-lab-check.py --out 预览目录。"""
import argparse
import base64
import json
import pathlib

from browser_probe import ROOT, evaluate, laboratory, wait_for_lab

parser = argparse.ArgumentParser()
parser.add_argument('--root', type=pathlib.Path, default=ROOT)
parser.add_argument('--out', type=pathlib.Path)
args = parser.parse_args()
root = args.root.resolve()
def capture(cdp, endpoint):
    """停在确定的时间点，核对车体宽度、差速、换步和画面边界。"""
    cdp.call('Page.enable')
    cdp.call('Page.navigate', {'url': endpoint + '/tools/turn-lab.html?still=1'})
    wait_for_lab(cdp, 'TurnLab')
    for width, height in [(1280, 720), (390, 844)]:
        cdp.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False})
        # 触发布局后等待下一次绘制，避免把上一种尺寸的离屏图当成窄屏结果。
        cdp.call('Runtime.evaluate', {'expression': 'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))',
                                      'awaitPromise': True})
        samples = []
        for view, seconds in [('side', 0), ('angle', 1.55), ('front', 3), ('other', 6)]:
            sample = evaluate(cdp, f'TurnLab.draw({seconds})')
            samples.append(sample)
            if args.out:
                data = cdp.call('Page.captureScreenshot', {'format': 'png'})['data']
                (args.out / f'{width}-{view}.png').write_bytes(base64.b64decode(data))
        for i in range(2):
            side, angle, front, other = (sample[i] for sample in samples)
            assert abs(side['nose'] + other['nose']) < 0.01
            assert abs(front['nose']) < 0.01 < abs(angle['nose']) < abs(side['nose'])
            assert front['span'] > 40 and front['span'] < side['span']
            assert all(sample[i]['inside'] for sample in samples)
        assert samples[1][0]['left'] * samples[1][0]['right'] < 0
        assert max(evaluate(cdp, 'Array.from({length:12},(_,i)=>TurnLab.draw(1+i/4)[1].lift)')) > 2
        assert all(samples[i][1]['lift'] < 0.001 for i in (0, 2, 3))
        # 实际采样颜色缓冲，四个姿态必须不同。同一时间点重绘应完全相同。
        hashes = evaluate(cdp, '''[0, 1.55, 3, 6, 1.55].map(t => {
          TurnLab.draw(t);
          const board = document.querySelector('canvas');
          const ctx = board.getContext('2d');
          const data = ctx.getImageData(0, 0, board.width, board.height).data;
          return new Uint32Array(data.buffer).reduce((hash, pixel) => Math.imul(hash ^ pixel, 16777619), 0);
        })''')
        assert len(set(hashes)) == 4 and hashes[1] == hashes[-1]
        print(width, json.dumps(samples[2], ensure_ascii=False))


def projection(cdp):
    """两端应与实战贴图逐像素相同。离屏压力采样不计截图、回读和模型构造耗时。"""
    result = evaluate(cdp, r'''(async () => {
      const k = SA.K, pivotX = SA.SPR.PADX + 8 * k.CELL;
      const entries = SA.SIDE_LINES.flatMap(line => line.episodes);
      const tracks = Array.from({length: 8}, (_, i) => [0, 10, 2 * i, 'track', 4]);
      const builds = ['garden.4', 'deep.1'].map(id => entries.find(entry => entry.id === id).cells);
      builds.push([...tracks, [0, 8, 4, 'cockpit', 3], [0, 8, 6, 'boiler', 3],
        [0, 8, 8, 'armor_heavy', 3], [0, 8, 10, 'cannon', 3],
        [0, 8, 2, 'cannon', 3, 0, { facing: -1 }], [1, 8, 6, 'side_cannon', 3, 0, { facing: -1 }]],
        [[0, 10, 4, 'quad', 3], [0, 10, 8, 'quad', 4], [0, 8, 4, 'boiler', 4],
         [0, 8, 6, 'cockpit', 3], [0, 8, 8, 'water', 2], [0, 8, 10, 'armor_heavy', 3]]);
      const cars = builds.map((cells, i) => {
        const v = SA.V.fromCells('', cells), occ = SA.V.occ(v);
        if (i === 2) {
          v.body[10][6].hp = 0;
          v.body[8][8].hp = 0;
          for (const row of [10, 11]) for (const col of [12, 13]) occ[row][col] = null;
        }
        const car = { v, occ, occS: SA.V.occ(v, 'side'), elev: { '8,2,b': 23, '8,6,s': 15 } };
        return { car, canvas: SA.SPR.renderVehicle(v, { key: 'check' + i, occ, elev: car.elev }) };
      });
      // 从公开工坊入口装入极限非等比实物。原示例和正式游戏数据均不改写。
      for (const name of ['gauntlet', 'mod-media', 'mods', 'mod-runtime']) {
        await import('../js/' + name + '.js');
      }
      const root = '../modding/examples/brassworks/';
      const pack = await (await fetch(root + 'mod.json')).json();
      const bands = await (await fetch(root + 'textures/bands.json')).text();
      pack.parts.push(
        { id: 'longgun', template: 'cannon_s', stats: { width: 16, height: 1 }, paint: 'banded' },
        { id: 'wideplate', template: 'armor_heavy', stats: { width: 4, height: 2 }, paint: 'banded',
          reactive: { charges: 1, absorb: 25, spentPaint: 'banded' } });
      const cells = Array.from({ length: 8 }, (_, i) => ({ row: 10, col: i * 2, part: 'track' }));
      cells.push({ row: 8, col: 4, part: 'boiler' }, { row: 8, col: 6, part: 'cockpit' },
        { row: 8, col: 8, part: 'wideplate' }, { row: 7, col: 0, part: 'longgun' });
      pack.blueprints.push({ id: 'mixed', cells });
      const session = SA.ModRuntime.mount([{ manifest: JSON.stringify(pack), files: { 'textures/bands.json': bands } }]);
      if (!session.ok) throw Error(JSON.stringify(session.diagnostics));
      const v = session.vehicle({ packId: pack.id, blueprintId: 'mixed' });
      if (SA.fp(v.body[7][0]).w !== 16 || SA.fp(v.body[8][8]).w !== 4) throw Error('工坊实物尺寸丢失');
      // 转身工具只挂载装配，不需要战斗、地层或命中服务，也不能凭空消耗反应层。
      if (SA.Battle || SA.TerrainDamage || SA.BattleEffects) throw Error('轻量投影不应装载战斗');
      if (!SA.SPR.paintOf(v.body[8][8]) || SA.PartVariants.isSpent(v.body[8][8])) throw Error('静态装甲外观丢失');
      const mixed = { car: { v, elev: { '7,0,b': 0 } }, canvas: SA.SPR.renderVehicle(v, { key: 'mixed' }) };
      cars.push(mixed);

      const image = document.createElement('canvas');
      image.width = 1050; image.height = 440;
      const g = image.getContext('2d', { willReadFrequently: true });
      g.translate(525, 335);
      const clear = () => g.clearRect(-525, -335, image.width, image.height);
      const read = () => new Uint32Array(g.getImageData(0, 0, image.width, image.height).data.buffer);
      const draw = ({car, canvas}, fromFacing, progress) =>
        SA.TurnView.draw(g, car, { pivotX, time: 1, progress, fromFacing, canvas });
      let matches = 0;
      const before = JSON.stringify(cars.map(item => item.car));
      for (const item of cars) for (const from of [1, -1]) {
        for (const p of [0, 1]) {
          clear();
          g.save();
          g.scale(p ? -from : from, 1);
          // 极限工坊炮会在固定装配画布外补透明边。按正式战斗的装配原点逐像素比对。
          const { originX, originY } = item.canvas;
          if (item !== mixed && (originX || originY)) throw Error('普通车装配原点发生变化');
          g.drawImage(item.canvas, -pivotX - originX, -k.ROWS * k.CELL - originY);
          g.restore();
          const raw = read();
          clear();
          draw(item, from, p);
          if (read().some((v, i) => v !== raw[i])) throw Error('交接像素发生变化');
          matches++;
        }
        for (let i = 1; i < 20; i++) {
          clear();
          if (!draw(item, from, i / 20).inside) throw Error('投影超出缓冲区');
        }
      }
      // 极端长炮的理论炮口位于装配图 x=604，超出普通画布。混合层也必须画出管口。
      for (const from of [-1, 1]) for (const p of [0.01, 0.03, 0.97, 0.99]) {
        clear();
        const frame = draw(mixed, from, p);
        const sign = p < 0.5 ? from : -from;
        const tip = g.getImageData(525 + sign * 384 - 8, 210, 16, 45).data;
        if (!frame.inside || !tip.some((v, i) => i % 4 === 3 && v)) throw Error('长炮管口被截断');
      }
      if (before !== JSON.stringify(cars.map(item => item.car))) throw Error('转身修改了规则状态');
      const costs = [];
      for (let i = 0; i < 120; i++) {
        const start = performance.now();
        for (let j = 0; j < 5; j++) draw(cars[j], j % 2 ? -1 : 1, ((i + 13 * j) % 61) / 60);
        if (i >= 20) costs.push(performance.now() - start);
      }
      costs.sort((a, b) => a - b);
      await session.dispose();
      return { matches, p90: costs[89] };
    })()''')
    assert result['matches'] == 20
    print('两端像素一致', result['matches'], '五车画笔 P90 毫秒', round(result['p90'], 2))


def run():
    if args.out:
        args.out.mkdir(exist_ok=True, parents=True)
    with laboratory(root) as (client, endpoint):
        capture(client, endpoint)
        projection(client)


if __name__ == '__main__':
    run()
