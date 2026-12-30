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


def run():
    if args.out:
        args.out.mkdir(exist_ok=True, parents=True)
    with laboratory(root) as (client, endpoint):
        capture(client, endpoint)


if __name__ == '__main__':
    run()
