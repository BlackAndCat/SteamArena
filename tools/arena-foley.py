"""从 CC0 实录和项目内的 CC0 炮声母带制作竞技场音效，来源、解压目录见 audio/LICENSES.md。
仅离线制作需要 Python、numpy、scipy、soundfile。游戏本身不依赖这些工具。
"""

import math
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

F = 32000
if len(sys.argv) != 2:
    sys.exit('用法：python tools/arena-foley.py <解压后的录音根目录>')
S = Path(sys.argv[1])
game = Path(__file__).resolve().parents[1] / 'audio'


@lru_cache(None)
def clean(name):
    """混为单声道，保留瞬态前 3 毫秒和尾部的衰减，所有切点按这一版录音计秒。"""
    group, number = name.split('/')
    source = {
        'w': S / 'workshop' / f'workshop - {number}.wav',
        'i': S / 'iron' / f'cast iron clangs - Marker #{number}.wav',
        'r': S / f'{number}.ogg',
        'game': game / f'{number}.wav',
        'b': S / f'{number}.wav',
    }[group]
    samples, rate = sf.read(source, always_2d=True)
    gcd = math.gcd(rate, F)
    x = signal.resample_poly(samples, F // gcd, rate // gcd, axis=0).mean(axis=1)
    mask = np.flatnonzero(np.abs(x) >= np.abs(x).max() * .01)
    return x[max(0, mask[0] - int(F * .003)):mask[-1] + int(F * .04)]


def norm(x, db):
    """按峰值校准每层音量，保留录音自身的动态。"""
    return 10 ** (db / 20) * x / max(1e-7, np.abs(x).max())


def layer(n, span, start=0, rate=1, db=-3, lp=10000, hp=42, fade=.045, delay=0):
    """单层按时长、入点、速率、峰值分贝、低通和高通、尾部淡出、延迟进行剪辑。"""
    x = clean(n)[round(start * F):round((start + span) * F)].copy()
    if len(x) <= 500:
        raise ValueError(f'录音过短，请核实版本和剪辑入点：{n}')
    x = signal.resample_poly(x, 100, round(100 * rate))
    band = signal.butter(2, [hp, lp], btype='bandpass', fs=F, output='sos')
    x = signal.sosfilt(band, x)
    # 只给起音半毫秒淡入，避免切点爆音。收尾按每层的余响长度衰减。
    x[:16] *= np.linspace(0, 1, 16)
    k = min(round(fade * F), len(x))
    x[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    return np.pad(norm(x, db), (round(F * delay), 0))


def mix(*layers, level=-2, space=0):
    """按时间对齐各层，叠早反射、软限幅，输出单声道 PCM 前留 2 dB 余量。"""
    x = np.zeros(max(len(y) for y in layers))
    for y in layers:
        x[:len(y)] += y
    if space:
        # 用低通后的短延迟补早反射，长尾来自场地录音。
        tap = signal.sosfilt(signal.butter(1, 2550, fs=F, output='sos'), x)
        for tm, gain in ((.037, .1), (.071, .06), (.128, .04)):
            off = int(tm * F)
            x[off:] += tap[:-off] * gain * space
    return norm(np.tanh(x * 1.2), level)


def write(name, *clips):
    """同组使用多条不同的录音组合，游戏内轮换，避免连发重复同一段。"""
    for i, clip in enumerate(clips):
        if clip is not None:  # 中炮的 1 号录音也是制作母带，保留原文件。
            sf.write(game / f'{name}-{i}.wav', clip, F, subtype='PCM_16')


def short_burst(i):
    """首战每秒约三发。先给短促的爆点和空气声，再让铸铁尾音落下，与同节奏履带的低闷声分开。"""
    bang = ('02', '04', '05', '04')[i]
    click = ('01', '02', '03', '01')[i]
    return mix(
        layer('r/cannon_0' + ('4', '3', '4', '3')[i], .32, rate=(1.75, 1.66, 1.88, 1.93)[i], db=-4, lp=5700, hp=90, fade=.115),
        layer('r/bang_' + bang, .37, rate=(1.12, 1.08, .99, 1.17)[i], db=-4, lp=6800, fade=.19),
        layer('r/shot_' + click, .12, rate=(1.2, 1.08, 1.15, 1.11)[i], db=-8, lp=5600, delay=.011),
        layer('w/dull hammering', .13, rate=.89, lp=740, db=-5, delay=.004),
        layer('i/7', .123, rate=1.41, lp=4350, db=-13, delay=.075 + i * .005, fade=.071), space=.67)


def deflection(i):
    """跳弹保留铸铁的短尾音，以斜擦声区分普通命中，连射中不反复播放高音滑落。"""
    return mix(
        layer('i/' + ('2', '15', '9')[i], .27, rate=(.95, .98, .78)[i], db=-4, lp=6100, hp=330, fade=.16),
        layer('r/cannon_03', .26, .045, rate=(1.22, 1.45, 1.3)[i], db=-8, lp=6800, hp=1150, fade=.12, delay=.008),
        layer('i/' + ('7', '9', '7')[i], .34, .008, rate=(1.09, 1.52, 1.32)[i], lp=5100, db=-11, fade=.25, delay=.025),
        space=.5)


write('gun-shot', *(short_burst(i) for i in range(4)))
write('hit-ricochet', *(deflection(i) for i in range(3)))
# 小口径命中的金属层只留很短的起音，给下一次开火和有意义的破坏留出空间。
write('hit-ping', *(mix(
    layer('w/metal hammering 2', .117, rate=(1.24, 1.08)[i], db=-3, lp=5500, fade=.08),
    layer('i/' + ('15', '2')[i], .14, rate=1.4, db=-11, lp=6500, hp=440, fade=.1, delay=.008))
    for i in range(2)))

write('mechanism-feed',
    mix(layer('w/ratchet1', .24, .29, .70, -4, 5000),
        layer('b/mechanical2', .23, .005, .9, -6, 4200, delay=.075),
        layer('w/low hammering', .28, rate=.92, lp=680, db=-9, delay=.08)),
    mix(layer('w/ratchet2', .26, .544, .74, -4, 4700),
        layer('w/quiet scrape', .16, .363, .72, -10, 2000, delay=.04),
        layer('w/dull hammering', .18, rate=.74, lp=1280, db=-9, delay=.203)),
)

write('mechanism-lock',
    mix(layer('b/lightclunk1', .235, rate=.86, db=-4, lp=5400),
        layer('w/dull hammering', .28, rate=.81, db=-5, lp=1400, delay=.082),
        layer('i/28', .23, .085, 1.21, -7, 4500, delay=.045)),
    mix(layer('r/slam_05', .245, rate=1.15, lp=4400),
        layer('w/metal hammering 2', .115, rate=.74, lp=5300, db=-7, delay=.044),
        layer('w/low hammering', .23, rate=1.05, lp=1000, db=-6, delay=.044)),
)

write('cannon-light',
    mix(layer('game/cannon-small-1', .70, rate=.92, db=-2, lp=7800, fade=.26),
        layer('w/lower hammering', .34, rate=.75, db=-4, lp=530, delay=.005),
        layer('i/7', .23, rate=.67, lp=5000, db=-8, delay=.029), space=.65),
    mix(layer('game/cannon-small-1', .53, rate=.99, db=-3, lp=8400, fade=.18),
        layer('r/cannon_04', .69, rate=1.11, db=-5, lp=2450, delay=.014, fade=.27),
        layer('w/dull hammering', .28, rate=.59, db=-5, lp=770, delay=.009), space=.5),
)

# 中炮保留同一场地的反射。三种近层分别突出短促爆点、机件回弹和远处的低音，
# 避免一门炮连续开火时在近声、远处闷响和多段爆炸之间跳变。
write('cannon-fire',
    mix(layer('game/cannon-small-1', .50, rate=.80, lp=6300, hp=140, db=-5, fade=.21),
        layer('game/cannon-fire-1', 1.70, rate=1.14, lp=2550, db=-4, delay=.019, fade=.73),
        layer('r/cannon_04', .61, rate=.91, lp=4100, hp=89, db=-7, fade=.33),
        layer('w/lower hammering', .28, rate=.63, lp=445, hp=53, db=-5, delay=.012), space=.78),
    None,
    mix(layer('r/bang_09', .83, rate=.85, lp=5900, hp=83, db=-3, fade=.38),
        layer('r/slam_01', .30, rate=.91, lp=3150, hp=185, db=-8, fade=.14, delay=.002),
        layer('game/cannon-fire-1', 1.49, rate=1.04, lp=2860, hp=43, db=-4, delay=.029, fade=.64),
        layer('w/lower hammering', .30, rate=.65, lp=525, hp=52, db=-6, delay=.009),
        layer('w/metal clatter', .312, .222, .82, -15, 3050, delay=.132, fade=.208), space=.69),
    mix(layer('game/cannon-fire-1', 1.62, rate=1.18, lp=4050, hp=56, db=-3, fade=.66),
        layer('r/bang_04', .49, rate=.88, lp=6900, hp=155, db=-7, fade=.16),
        layer('w/low hammering', .30, rate=.72, lp=470, hp=64, db=-5, delay=.008),
        layer('i/15', .18, rate=.83, lp=3200, hp=355, db=-12, delay=.053, fade=.11), space=.55),
)

write('cannon-heavy',
    mix(layer('r/cannon_01', .8, rate=.70, db=-3, lp=6100, fade=.34),
        layer('r/slam_01', .31, rate=.76, lp=5200, db=-6),
        layer('game/cannon-fire-1', 1.58, rate=.83, db=-5, lp=2100, fade=.67, delay=.037),
        layer('w/lower hammering', .38, rate=.54, lp=400, db=-5, delay=.01),
        layer('w/metal clatter', .48, .22, .63, -12, 3100, delay=.15, fade=.2), space=1),
    mix(layer('r/bang_09', .92, rate=.63, db=-3, lp=6300, fade=.50),
        layer('game/cannon-fire-1', 1.60, rate=.82, db=-4, lp=2700, fade=.75, delay=.038),
        layer('w/metal hammering', .14, rate=.63, lp=4550, db=-6),
        layer('w/lower hammering', .38, rate=.53, lp=480, db=-4, delay=.012), space=.9),
)

write('impact-punch',
    mix(layer('w/metal hammering 2', .141, rate=.55, db=-4, lp=5400),
        layer('w/lower hammering', .32, rate=.69, db=-4, lp=460, delay=.003),
        layer('r/slam_01', .36, rate=.81, db=-5, lp=4200, delay=.04), space=.8),
    mix(layer('i/7', .26, rate=.57, db=-4, lp=3700, fade=.14),
        layer('r/slam_06', .35, rate=.72, db=-4, lp=3900, delay=.03),
        layer('w/thuds', .28, .06, .60, -5, 520), space=.64),
)

write('impact-tear',
    mix(layer('w/metal clatter', .8, .206, .73, -6, 3600, fade=.37),
        layer('r/slam_01', .40, rate=.71, lp=4100, db=-3),
        layer('w/lower hammering', .38, rate=.58, lp=370, db=-5),
        layer('i/15', .26, rate=.84, lp=4700, db=-9, delay=.21), space=.7),
    mix(layer('r/slam_03', .46, rate=.67, db=-4, lp=3550),
        layer('w/loud clatter', .84, .18, .72, -4, 4400, delay=.035, fade=.37),
        layer('w/dull hammering', .30, rate=.53, db=-3, lp=560), space=.6),
)

write('impact-fall',
    mix(layer('w/tool clatter', .76, rate=.69, db=-6, lp=5100, fade=.23),
        layer('w/thuds', .33, .05, .76, -4, 1800),
        layer('i/9', .37, rate=.78, db=-8, lp=4300, fade=.23, delay=.09)),
    mix(layer('w/tool clatter', .76, rate=.73, db=-5, lp=4400),
        layer('r/slam_02', .37, rate=.75, db=-4, lp=3300),
        layer('i/2', .25, rate=.58, db=-9, lp=3800, delay=.27)),
)
