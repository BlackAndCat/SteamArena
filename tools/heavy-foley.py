"""从音频集的开放录音制作第二场重炮的 14 条混音。只在制作时用 NumPy 和 SoundFile。
用法：python tools/heavy-foley.py <录音目录>，目录结构与取用来源见 audio/LICENSES.md。
"""
import io
import sys
import zipfile
from functools import lru_cache
from pathlib import Path

import numpy as np
import soundfile as sf

F = 32000
if len(sys.argv) != 2:
    sys.exit('用法：python tools/heavy-foley.py <录音目录>')
root = Path(sys.argv[1])
dest = Path(__file__).resolve().parents[1] / 'audio'
public = root / 'close' / 'shelf' / 'public'


@lru_cache(None)
def raw(k, start, end):
    """按原始试听文件的秒数切段，不裁掉低频起始波。"""
    if k == 'explosion':
        with zipfile.ZipFile(public / '100-CC0-SFX_0.zip') as z:
            file = io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith('explosion.ogg'))))
    elif k in (453351, 553240, 637500, 659601, 849062):
        file = root / 'sources' / f'{k}.mp3'
    elif k in (675606, 675611, 453435, 571421):
        file = next(public.glob(f'{k}_*.mp3'))
    else:
        file = root / 'close' / f'{k}.mp3'
    with sf.SoundFile(file) as audio:
        rate = audio.samplerate
        audio.seek(round(start * rate))
        data = audio.read(round((end - start) * rate), always_2d=True)
    return data.mean(axis=1), rate


def layer(k, start, end, speed, level, hp=43, lp=11500, delay=0, attack=.001, fade=.08):
    """小段变速与带宽整理。圆滑的频响避免给金属起音增加振铃。"""
    x, rate = raw(k, start, end)
    n = round(len(x) / rate * F / speed)
    # 先滤掉超出目标频段的部分，再变速。首尾补零，避免把尾音卷回起音。
    fft = 1 << (len(x) + 1023).bit_length()
    f = np.maximum(1, np.fft.rfftfreq(fft, 1 / rate) * speed)
    gain = 1 / np.sqrt((1 + (hp / f) ** 6) * (1 + (f / lp) ** 8))
    x = np.fft.irfft(np.fft.rfft(x, fft) * gain, fft)[:len(x)]
    y = np.interp(np.arange(n) * speed * rate / F, np.arange(len(x)), x)
    a, b = min(n, round(F * attack)), min(n, round(F * fade))
    y[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    y[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return np.pad(y / np.max(abs(y)) * 10 ** (level / 20), (round(F * delay), 0))


def render(name, *layers, drive=1, loop=False):
    """对齐起音，保持低频余量。循环在相邻两段间交叠，暂停或切组的收尾由游戏处理。"""
    y = np.zeros(max(map(len, layers)))
    for x in layers:
        y[:len(x)] += x
    y = np.tanh(y * drive)
    if loop:
        k = round(F * .165)
        weight = np.sin(np.linspace(0, np.pi / 2, k)) ** 2
        y[-k:] = y[-k:] * (1 - weight) + y[:k] * weight
        y = y[k:]
    y = y / np.max(abs(y)) * .929
    sf.write(dest / (name + '.wav'), y, F, subtype='PCM_16')


# 开火先有短促的裂响，后面才是厚实的低频和场地回声。远景只保留原录音里的衰减段。
for i in range(2):
    render('trial-blast-' + str(i),
        layer(553240, 76.057, 76.285, [.90, .79][i], -2, 130, 12000, fade=.105),
        layer(675611, .124, .62, [.94, .87][i], -2, 220, 11800, .006, fade=.36),
        layer(675606, [12.93, 40.913][i], [13.97, 41.94][i], [.74, .81][i], -2, 55, 3500, .008, fade=.99),
        layer(583308, [42.77, 32.76][i], [43.22, 33.23][i], [.88, .84][i], -1, 42, 230, .011, .023, .38),
        layer(675605, .266, 1.885, [.85, .8][i], -6, 56, 1800, .065, .035, 1.2),
        layer(675605, 1.27, 3.43, [.94, .85][i], -14, 62, 1750, .46, .17, 1.05),
        layer(675469, 2.085, 2.46, .65, -13, 410, 5200, .19, fade=.23),
        drive=1.47)
    # 落点有较宽的爆响，尾部拉出撕裂的金属，留出传动开始前的空隙。
    render('trial-burst-' + str(i),
        layer('explosion', .097, .5, [.78, .65][i], -1, 53, 8500, fade=.29),
        layer(675606, [40.918, 12.933][i], [41.83, 13.82][i], [.79, .74][i], -3, 50, 5700, .012, fade=.97),
        layer(675475, .131, .72, [.78, .64][i], -3, 160, 7900, .019, fade=.39),
        layer(675469, .475, 1.38, [.83, .79][i], -7, 105, 6800, .067, fade=.88),
        layer(583308, 42.747, 43.23, [1.06, .81][i], -2, 45, 170, .014, .014, .41),
        drive=1.28)
    render('trial-split-' + str(i),
        layer(453351, .331, .677, [.86, .68][i], -4, 410, 9400, fade=.29),
        layer(385192, 2.408, 2.81, [.95, .79][i], -3, 75, 5400, .009, fade=.32),
        layer(675469, 2.098, 2.338, .68, -3, 150, 3500, .025, fade=.29), drive=1.27)
# 慢转与装填用不同质地。转向以低沉的齿轮摩擦为主，输送时才有链节滚动。
render('trial-slew-0',
    layer(453435, 16.81, 18.41, 1.17, -2, 64, 3200, fade=.03),
    layer(675475, 1.165, 1.995, .607, -11, 170, 2700, fade=.04), loop=True)
render('trial-haul-0',
    layer(453435, 18.45, 19.81, .925, -4, 68, 3100, fade=.03),
    layer(571421, .682, 1.785, .75, -3, 320, 7400, fade=.025), loop=True)
render('trial-open-0',
    layer(385192, 6.644, 7.43, .72, -3, 59, 6500, fade=.43),
    layer(675475, .135, .71, .74, -7, 115, 4300, .09, fade=.45),
    layer(583308, 42.77, 43.1, 1.12, -7, 56, 300, .278, .009, .20))
render('trial-feed-0',
    layer(385192, 2.32, 2.985, .78, -2, 61, 7300, fade=.37),
    layer(675469, 2.083, 2.54, .71, -5, 99, 6100, .116, fade=.25),
    layer(583308, 42.77, 43.07, .94, -4, 58, 290, .104, .011, .23))
render('trial-seat-0',
    layer(675469, 2.7, 3.37, .88, -4, 100, 6700, fade=.27),
    layer(385192, 11.805, 12.3, .85, -3, 65, 4200, fade=.18))
render('trial-lock-0',
    layer(385192, 2.396, 2.993, .93, -1, 81, 7900, fade=.31),
    layer(675469, 2.096, 2.4, .76, -4, 152, 6800, .039, fade=.22),
    layer(583308, 42.785, 43, 1.15, -3, 49, 250, .012, .006, .117))

# 工程机械的滚动和锅炉气流做底，轴的低鸣与齿音共用略微不匀的转速。
rotor = layer(637500, 19.41, 21.64, .87, -6, 80, 4900, attack=.014, fade=.032)
t = np.arange(len(rotor)) / F
turn = 2 * np.pi * 5.65 * t + .18 * np.sin(10 * t)
shaft = 2 * np.pi * 79 * t + .44 * np.sin(turn) + .24 * np.sin(8 * t)
drive = .143 * np.sin(shaft) + .104 * np.sin(shaft * 2.04) + .125 * np.sin(shaft * 4.95)
drive += (.067 + .025 * np.sin(turn * 1.9)) * np.sin(shaft * 8.79 + .44 * np.sin(turn * 3))
render('trial-press-0', (rotor + drive) * (.75 + .25 * np.cos(turn)),
    layer(659601, 8.85, 11.08, .87, -7, 82, 2100, attack=.015, fade=.025),
    layer(849062, .28, 2.078, .70, -7, 195, 3900, attack=.013, fade=.027),
    drive=1.68, loop=True)

# 和大伤害同帧的一声短重击。让高频先收走，留下钢板的低沉余振。
render('trial-crush-0',
    layer(675469, .476, .94, .73, -4, 100, 3800, fade=.49),
    layer(385192, 2.413, 2.7, .70, -7, 172, 4000, .007, fade=.38),
    layer(583308, 42.772, 43.177, .87, -1, 39, 240, .004, .008, .32), drive=1.37)
