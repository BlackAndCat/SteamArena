"""制作两场试驾的重炮、分档撞击、车架撕裂、履带、观众和立体声场地响应。只在制作时用 NumPy 和 SoundFile。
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
    elif k in (561724, 436786, 206088, 623817, 39972, 42197, 262516, 264376, 274510, 324892, 324893, 324894, 346685, 360620, 372185, 468003,
               480774, 486617, 677411, 678540, 777709, 198320, 213238, 528799, 829452,
               321482, 329800, 342976, 344592, 360699, 386130, 451665, 453304, 453351, 530209,
               553240, 569555, 637500, 659601, 675480, 675486, 798843, 829453, 829454, 849062):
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

# 第六批：两场试驾的近声与金属反馈。只在这里剪辑真实录音，运行时仍由实际事件选档和定位。
# 连发的短爆取自四个不同的起音。把开阔场地的反射衰减提前，下一发之前留出清晰的间隙。
reports = [69.792, 76.068, 87.422, 121.252]
plates = [.054, .457, .980, 1.235]
sheet = [.334, 24.998, 48.626]
for i, start in enumerate(reports):
    speed = [1.13, 1.06, 1.17, 1.09][i]
    render(f'trial-field-fire-mg-{i}',
        layer(553240, start, start + .14, speed, -1, 145, 11300, fade=.087),
        layer(675611, .152, .375, 1.22, -6, 103, 2500, .004, fade=.159),
        layer(385192, 2.457, 2.539, 1.05, -10, 300, 5600, .031, fade=.045),
        layer(675606, 13.09, 13.45, 1.28, -14, 246, 2700, .047, .017, .247), drive=1.25)
    # 机枪命中只取钢板首个瞬变，后面是极短的散碎声。避开同一录音的第二下敲击。
    t = plates[i]
    render(f'trial-field-hit-mg-{i}',
        layer(530209, t, t + .076, [.98, 1.02, .90, .95][i], -1, 254, 9600, fade=.046),
        layer(675469, 2.100, 2.25, 1.23, -3, 112, 1900, .003, fade=.102),
        layer(675475, 3.77, 3.979, 1.32, -11, 590, 5200, .022, fade=.12), drive=1.18)

for i in range(2):
    # 小炮带有清楚的短促回弹，中炮有更多低中频和场地反射。两者均保留重炮之前的响度余量。
    t, u = reports[i + 2], [12.967, 40.923][i]
    lo = [42.793, 32.782][i]
    render(f'trial-field-fire-light-{i}',
        layer(553240, t, t + .207, [.91, .98][i], -1, 94, 11400, fade=.123),
        layer(675611, .148, .55, 1.05, -3, 122, 8100, .005, fade=.309),
        layer(675606, u, u + .75, 1.18, -5, 88, 3300, .017, fade=.57),
        layer(675469, 2.100, 2.34, .95, -10, 282, 5700, .062, fade=.19),
        layer(675605, .67, 1.44, 1.17, -11, 115, 1470, .123, .042, .539), drive=1.27)
    t = reports[1 - i]
    render(f'trial-field-fire-medium-{i}',
        layer(553240, t, t + .217, [.83, .88][i], -1, 117, 11500, fade=.089),
        layer(675611, .151, .646, [.98, 1.06][i], -3, 162, 7890, .003, fade=.377),
        layer(675606, u, u + .96, [.95, .92][i], -2, 69, 4500, .012, fade=.8),
        layer(583308, lo, lo + .346, 1.18, -3, 57, 290, .009, .016, .21),
        layer(675605, .286, 1.662, 1.03, -6, 65, 1910, .062, .023, .96),
        layer(675605, 1.406, 2.77, 1.08, -14, 100, 1800, .324, .105, .95), drive=1.34)

    # 小炮掀起一层薄钢，中炮有更重的板材变形，重炮先撞入厚板再带出断裂的空腔反射。
    s, p = sheet[i], plates[2 + i]
    render(f'trial-field-hit-light-{i}',
        layer(530209, p, p + .128, [.79, .73][i], -1, 150, 9100, fade=.115),
        layer(453351, s, s + .22, .88, -5, 360, 8100, .006, fade=.177),
        layer(675469, 2.095, 2.372, .9, -3, 87, 2090, .006, fade=.236),
        layer(675475, .141, .511, 1.02, -9, 245, 5280, .029, fade=.276), drive=1.22)
    p = plates[i]
    render(f'trial-field-hit-medium-{i}',
        layer(453351, s, s + .32, .74, -2, 260, 10100, fade=.335),
        layer(530209, p, p + .141, [.68, .62][i], -1, 80, 4800, .006, fade=.151),
        layer(675469, .476, .91, .93, -2, 80, 2600, .009, fade=.317),
        layer(675475, 1.359, 1.712, .89, -7, 275, 6600, .034, fade=.324),
        layer(675606, u, u + .761, 1.12, -8, 65, 1180, .031, fade=.585), drive=1.22)
    render(f'trial-field-hit-heavy-{i}',
        layer(530209, p, p + .165, [.53, .59][i], -2, 103, 8500, fade=.224),
        layer(453351, s, s + .305, .66, -3, 404, 10000, .002, fade=.36),
        layer(675469, .477, 1.112, [.78, .86][i], -1, 82, 5370, .008, fade=.536),
        layer(583308, lo, lo + .415, .93, -2, 44, 207, .01, .014, .365),
        layer(675606, u, u + .955, .85, -5, 63, 2200, .032, fade=.914),
        layer(675475, 3.722, 4.395, .74, -8, 275, 4900, .061, .014, .656), drive=1.34)

    # 贯穿时后两次接触单独保留短裂声。断裂、擦过和散件落地分别由各自的事件触发。
    render(f'trial-field-split-{i}',
        layer(530209, p, p + .094, [.78, .68][i], -2, 162, 8750, fade=.08),
        layer(675469, 2.099, 2.265, .74, -1, 87, 3750, .004, fade=.159),
        layer(675475, 8.965, 9.157, .78, -6, 371, 7100, .017, fade=.185), drive=1.13)
    crunch = [1.35, 3.76][i]
    render(f'trial-field-tear-{i}',
        layer(675475, crunch, crunch + .395, .72, -2, 96, 7400, fade=.329),
        layer(675469, .639, 1.078, .79, -1, 84, 2860, .008, fade=.433),
        layer(453351, s + .046, s + .344, .89, -10, 262, 5750, .043, fade=.275), drive=1.15)
    render(f'trial-field-glance-{i}',
        layer(453351, s, s + .103, 1.22, -2, 480, 11200, fade=.063),
        layer(675475, crunch, crunch + .34, 1.14, -3, 500, 8900, .009, fade=.217),
        layer(675606, 13.26, 13.69, 1.27, -9, 355, 2750, .016, fade=.287))
    render(f'trial-field-debris-{i}',
        layer(675469, 2.709, 3.4, [.92, .83][i], -3, 124, 3100, fade=.429),
        layer(675475, 6.866, 7.314, [.84, .95][i], -5, 258, 4500, .022, fade=.29),
        layer(530209, 1.54, 1.81, .83, -10, 90, 2830, .142, fade=.183))

# 以工程机械和钢轨的实录铺一段长循环。整次装填使用同一个音高，不带旧版的合成轴鸣。
render('trial-field-drive-0',
    layer(637500, 19.12, 22.912, .84, -3, 68, 1870, attack=.02, fade=.044),
    layer(453435, 17.054, 21.072, .89, -6, 65, 1350, attack=.02, fade=.032),
    layer(849062, .115, 3.362, .72, -8, 242, 3450, attack=.023, fade=.042),
    layer(659601, 8.811, 12.604, .84, -8, 155, 2630, attack=.023, fade=.03), drive=1.28, loop=True)

# 第七批：现场敲击空车身的不同落点提供起音和空腔共鸣。金属回弹只取第一下或前几次反弹，
# 连发越快，保留的余振越短。各档都避开薄钢片的高音长鸣，让车体的低中频留在开火声之后。
for i, (body, plate) in enumerate([(1.437, .006), (4.913, 3.153), (6.645, 8.595), (2.839, 11.057)]):
    render(f'trial-yard-hit-mg-{i}',
        layer(798843, body, body + .41, [1.27, 1.15, 1.31, 1.22][i], -1, 96, 4400, fade=.228),
        layer(569555, plate, plate + .129, 1.07, -4, 231, 4700, .002, fade=.085),
        layer(675469, .205, .405, 1.07, -7, 193, 2960, .005, fade=.132), drive=1.27)

for i in range(2):
    body = [17.698, 24.728][i]
    short = [35.907, 38.181][i]
    long = [23.507, 26.729][i]
    fold = [.481, .672][i]
    render(f'trial-yard-hit-light-{i}',
        layer(798843, body, body + .607, 1.09, -1, 79, 4810, fade=.32),
        layer(569555, short, short + .42, 1.18, -3, 171, 4230, .002, fade=.284),
        layer(675469, fold, fold + .338, 1.08, -8, 233, 3180, .025, fade=.246), drive=1.31)
    render(f'trial-yard-hit-medium-{i}',
        layer(569555, short, short + .93, .92, -1, 85, 4930, fade=.606),
        layer(798843, body, body + .79, .88, -2, 65, 3620, .003, fade=.39),
        layer(675469, fold, fold + .475, .92, -6, 169, 3610, .018, fade=.42),
        layer(675605, .53, 1.53, 1.07, -10, 57, 870, .063, .057, .75), drive=1.34)
    body = [23.384, 20.198][i]
    render(f'trial-yard-hit-heavy-{i}',
        layer(569555, long, long + 1.62, .865, -1, 72, 4980, fade=1.28),
        layer(798843, body, body + .85, .787, -2, 58, 3800, .002, fade=.662),
        layer(675469, fold, fold + .59, .78, -5, 134, 3380, .017, fade=.58),
        layer(583308, 42.795, 43.34, .89, -6, 43, 204, .009, .014, .49),
        layer(675605, .284, 1.87, .92, -7, 49, 1340, .043, .033, 1.18), drive=1.47)
    # 同发后件保留每次接触的硬边，并压短低频的余震。擦过和断裂另用挤压、滑动的金属实录。
    render(f'trial-yard-split-{i}',
        layer(798843, body, body + .379, 1.13, -1, 110, 3780, fade=.223),
        layer(569555, short, short + .211, 1.22, -4, 224, 4350, .003, fade=.134),
        layer(675475, 8.97, 9.29, .72, -6, 193, 3410, .016, fade=.32), drive=1.27)
    render(f'trial-yard-glance-{i}',
        layer(798843, body, body + .375, 1.32, -1, 141, 3120, fade=.194),
        layer(675475, [1.37, 3.385][i], [1.82, 3.91][i], .91, -5, 273, 3610, .014, fade=.39),
        layer(675469, 2.73, 3.12, 1.11, -11, 194, 2450, .037, .01, .304), drive=1.21)
    render(f'trial-yard-tear-{i}',
        layer(675469, fold, fold + .596, .76, -1, 108, 3540, fade=.519),
        layer(675475, 6.857, 7.557, .72, -4, 171, 3710, .049, .016, .653),
        layer(569555, long + .092, long + .891, 1.01, -6, 130, 2640, .079, .025, .638), drive=1.24)

# 实车滚轮和链节来自两次独立的行驶录音，截取运转平稳的部分。用同一圈长交叠接缝。
render('trial-yard-tread-0',
    layer(329800, 2.13, 7.33, .93, -1, 65, 790, attack=.001, fade=.008),
    layer(121531, 1.17, 6.37, .93, -2, 355, 4260, attack=.001, fade=.008),
    layer(849062, .132, 3.375, .58, -7, 240, 2670, attack=.001, fade=.008), drive=1.4, loop=True)


# 粗链板从实车过轮声里取，避开原带的制动尖啸。低频只留轮组的颠动，过轮节拍交给地速驱动。
render('trial-track-roll-0',
    layer(121531, .09, 1.91, .78, -1, 83, 5970, fade=.18),
    layer(121531, 6.612, 8.29, .823, -2, 84, 5170, 2.136, .165, .185),
    layer(121531, 2.995, 5.21, .729, -1, 80, 5820, 3.986, .162, .008),
    layer(329800, .72, 5.074, .62, -5, 42, 235, fade=.008),
    layer(453435, 15.925, 20.947, .715, -8, 360, 5700, fade=.008), drive=1.38, loop=True)

# 链板碰到齿、压过负重轮、松边拍回，保留三次轻微错开的实录接触，避免连续敲同一块钢。
for i, (pin, pad, slack) in enumerate([(.668, 2.399, .819), (2.136, 6.87, 1.185), (7.424, 12.02, 1.383),
                                        (3.792, 2.312, 1.61), (8.155, 6.659, 1.022)]):
    render('trial-track-link-' + str(i),
        layer(121531, pin, pin + .137, .86, -3, 175, 6800, fade=.082),
        layer(385192, pad, pad + .173, [.58, .72, .56, .61, .67][i], -2, 60, 2150, .003, fade=.157),
        layer(571421, slack, slack + .132, .68, -5, 565, 7100, [.051, .076, .042, .065, .027][i], fade=.12), drive=1.08)

# 从老蒸汽拖拉机的往复声中取四个不同的行程，混入机车排汽和列车气阀的余气。
# 错开气阀和车体的起音，给气流留下收尾，避免起步两口气听起来像连着两发炮弹。
for i, (rod, speed) in enumerate([(323.405, .98), (324.005, 1.09), (324.624, .88), (325.512, 1.16)]):
    render('trial-track-chuff-' + str(i),
        layer(206088, rod, rod + .27, .76, -1, 45, 2120, attack=.037, fade=.19),
        layer(623817, .01, .55, speed, -3, 93, 3580, .009, .085, .32),
        layer(453435, 21.09, 21.58, speed * .94, -6, 540, 7200, .024, .079, .32), drive=1.04)


# 从同一次冷启动里分取六拍爆燃与连杆敲击，截掉启动马达的啸叫和后段的连续运转声。
for i, (fire, rod) in enumerate([(7.125, 14.533), (7.276, 14.796), (7.478, 15.058),
                                  (7.573, 15.319), (7.712, 15.562), (7.829, 16.038)]):
    render('trial-track-knock-' + str(i),
        layer(561724, fire, fire + .102, .78, -1.5, 155, 6400, attack=.005, fade=.063),
        layer(561724, rod, rod + .218, .86, -1, 43, 1390, .003, .007, .147),
        layer(436786, .734, .842, .66, -5, 48, 860, .006, .008, .117),
        layer(385192, 6.869, 7.003, [.64, .72, .56][i % 3], -6, 150, 3610, .016, .004, .141),
        layer(561724, rod + .014, rod + .222, .97, -8, 334, 4840, [.09, .066, .115][i % 3], .011, .091), drive=1.28)
    # 低档保留较闷的缸体回震，高档突出着火时的脆响与随后一次短促的金属回敲。中档沿用上面的原声。
    render('trial-track-low-' + str(i),
        layer(561724, fire, fire + .125, .71, -4, 110, 1580, attack=.007, fade=.083),
        layer(561724, rod, rod + .22, .76, -1, 46, 750, .007, .012, .178),
        layer(436786, .734, .864, .59, -4, 49, 650, .009, .012, .16),
        layer(385192, 6.869, 7.003, .57, -11, 120, 1180, .032, .005, .188), drive=1.22)
    render('trial-track-high-' + str(i),
        layer(561724, fire, fire + .114, .92, -1, 145, 8450, attack=.003, fade=.059),
        layer(561724, rod, rod + .212, .86, -2, 46, 1590, .005, .005, .152),
        layer(436786, .735, .86, .65, -3, 50, 1140, .003, .005, .127),
        layer(385192, 2.399, 2.545, [.84, .79, .89][i % 3], -4, 170, 5950, .005, .003, .114),
        layer(561724, rod + .014, rod + .219, 1.05, -9, 450, 6430, [.083, .061, .103][i % 3], .006, .097), drive=1.4)

# 怠速只取同一台柴油机稳定运转时的低频颤动和轻微的气门节拍，避开启动马达和持续的高频气声。
render('trial-track-idle-0',
    layer(561724, 59.11, 63.51, .82, -3, 58, 350, fade=.008),
    layer(561724, 31.8, 36.22, .824, -1, 76, 830, fade=.008), drive=1.09, loop=True)


# 只生成场地响应，不生成撞击声。看台的几次独立反射左右错开，越远越暗，随后过渡到密集尾响。
# 两侧使用不同的散射序列。能量按原采样率标定，播放端关闭卷积器的自动增益。
def yard_response(side):
    rng = np.random.default_rng(758 + side)
    n = round(F * 2.65)
    t = np.arange(n) / F
    f = np.fft.rfftfreq(n, 1 / F)
    def band(x, top):
        gain = 1 / np.sqrt((1 + (94 / np.maximum(1, f)) ** 4) * (1 + (f / top) ** 6))
        return np.fft.irfft(np.fft.rfft(x) * gain, n)
    early = np.zeros(n)
    for l, r, gain, top in [(.048, .072, .41, 5200), (.113, .094, .34, 4200),
                             (.176, .21, .27, 3480), (.319, .276, .21, 2550), (.493, .568, .14, 1610)]:
        x = np.zeros(n)
        x[round(F * (r if side else l))] = gain
        early += band(x, top)
    tail = np.zeros(n)
    for start, decay, top, level in [(.067, .235, 3960, .52), (.163, .51, 1590, .67)]:
        u = np.maximum(0, t - start)
        envelope = (1 - np.exp(-u / .058)) * np.exp(-u / decay)
        x = rng.standard_normal(n) * envelope
        tail += band(x * level / np.linalg.norm(x), top)
    return (early + tail) * np.clip((2.65 - t) / .17, 0, 1) * np.clip((t - .035) / .01, 0, 1)


sf.write(dest / 'trial-yard-space-0.wav', np.column_stack([yard_response(0), yard_response(1)]), F, subtype='PCM_16')

# 第八批：把钢板受力的短促起音、板壳形变和车身低鸣分开对齐。
# 钢板实录只留头一小段，截去高而持久的单音。越重的接触，板壳形变越慢。
for i, body in enumerate([1.437, 4.913, 6.645, 2.839]):
    k, a = (344592, .734) if i % 2 else (321482, .182)
    render(f'trial-stand-hit-mg-{i}',
        layer(k, a, a + .235, [1.03, 1.02, 1.11, .95][i], -1, 149, 7030, fade=.132),
        layer(386130, 0, .071, [.52, .61, .59, .48][i], -6, 570, 6540, .002, .0002, .103),
        layer(798843, body, body + .369, 1.15, -1.5, 94, 2450, .004, fade=.19),
        layer(569555, .008, .186, 1.2, -6, 308, 4720, .014, fade=.11), drive=1.36)

for i in range(2):
    k, a = [(321482, .182), (344592, .734)][i]
    plate = [.486, 7.385][i]
    body = [17.698, 24.728][i]
    render(f'trial-stand-hit-light-{i}',
        layer(344592, .734, 1.072, [.93, .99][i], -1, 116, 7660, fade=.24),
        layer(386130, 0, .082, [.49, .53][i], -5, 480, 6520, .002, .0002, .116),
        layer(321482, .182, .573, [.79, .83][i], -4, 179, 4370, .007, fade=.35),
        layer(798843, body, body + .594, 1.02, -2, 83, 2630, .01, fade=.391), drive=1.33)
    short = [35.907, 38.181][i]
    render(f'trial-stand-hit-medium-{i}',
        layer(k, a, a + .39, [.874, .84][i], -1, 139, 7020, fade=.315),
        layer(386130, 0, .084, [.401, .466][i], -5, 430, 6290, .002, .0002, .157),
        layer(569555, short, short + .82, .885, -2, 83, 3980, .004, fade=.56),
        layer(342976, plate, plate + .478, .91, -4, 78, 2040, .011, fade=.424),
        layer(675469, .485, .776, .92, -8, 315, 4380, .025, fade=.27), drive=1.36)
    long = [23.507, 26.729][i]
    render(f'trial-stand-hit-heavy-{i}',
        layer(344592, .734, 1.102, [.77, .80][i], -2, 113, 6550, fade=.335),
        layer(386130, 0, .089, [.38, .425][i], -4, 371, 6430, .002, .0002, .177),
        layer(321482, .182, .709, [.72, .65][i], -2, 165, 5500, .005, fade=.59),
        layer(569555, long, long + 1.32, .89, -2, 93, 3290, .01, fade=1.05),
        layer(342976, plate, plate + .657, .79, -4, 65, 1450, .014, fade=.631),
        layer(675469, .48, .989, .81, -6, 165, 4370, .033, fade=.526),
        layer(583308, 42.795, 43.34, .91, -4, 43, 197, .017, .014, .49), drive=1.4)
    # 后续的破口与擦甲要听出材质，二者都不再次叠加整块车体的长余振。
    render(f'trial-stand-split-{i}',
        layer(k, a, a + .25, [.91, .855][i], -1, 147, 7210, fade=.225),
        layer(386130, 0, .056, [.56, .51][i], -5, 490, 6700, .001, .0003, .092),
        layer(675475, 8.97, 9.29, .8, -5, 190, 4600, .01, fade=.323),
        layer(798843, body, body + .34, 1.09, -3, 120, 2490, .006, fade=.217), drive=1.29)
    render(f'trial-stand-glance-{i}',
        layer(k, a, a + .271, [1.13, 1.02][i], -1, 245, 6800, fade=.168),
        layer(386130, 0, .084, [.63, .565][i], -6, 414, 6100, .009, .0004, .116),
        layer(675475, 3.391, 3.83, .87, -9, 214, 3320, .015, fade=.38), drive=1.23)

# 露天观众席的声能从上方逸散。只保留几簇来自不同方向的反射，不再铺满整个空间的长尾。
# 每一簇把主反射与相邻座椅的小反射混合，远侧更暗，留出炮声原录音中的户外衰减。
def stand_response(side):
    n = F
    rng = np.random.default_rng(806 + side)
    freq = np.fft.rfftfreq(n, 1 / F)
    response = np.zeros(n)
    for left, right, level, spread, top in [(.083, .119, .32, .041, 4360), (.181, .156, .25, .074, 3130),
                                              (.318, .377, .17, .115, 2450), (.55, .472, .11, .182, 1550)]:
        k = round(F * (right if side else left))
        x = np.zeros(n)
        taps = rng.standard_normal(round(F * spread)) * np.exp(np.linspace(0, -3, round(F * spread)))
        x[k:k + len(taps)] = taps / np.linalg.norm(taps) * .78
        x[k] += .62
        gain = 1 / np.sqrt((1 + (138 / np.maximum(1, freq)) ** 4) * (1 + (freq / top) ** 6))
        response += np.fft.irfft(np.fft.rfft(x) * gain, n) * level
    return response


sf.write(dest / 'trial-stand-space-0.wav', np.column_stack([stand_response(0), stand_response(1)]), F, subtype='PCM_16')

# 看台底声只选听不清个别对话的片段。两侧取不同时间的群声，再混入少量开阔球场的自然起伏。
# 成对交叠首尾，避免循环时整个观众席一起变小声。远景降到 22.05 kHz 以缩短载入时间。
def audience(near, far):
    x = layer(360699, near, near + 15, 1, -2, 140, 3950, fade=.015)
    x += layer(829454, far, far + 15, 1, -3, 85, 2490, fade=.015)
    return x


crowd = np.column_stack([audience(5, 195.8), audience(62, 299.4)])
crowd = .82 * crowd + .18 * crowd[:, ::-1]
cross = round(1.24 * F)
angle = np.linspace(0, np.pi / 2, cross)[:, None]
crowd[-cross:] = crowd[-cross:] * np.cos(angle) + crowd[:cross] * np.sin(angle)
crowd = np.tanh(crowd[cross:] * 1.39)
pos = np.arange(round(len(crowd) * 22050 / F)) * F / 22050
crowd = np.column_stack([np.interp(pos, np.arange(len(crowd)), x) for x in crowd.T])
sf.write(dest / 'trial-stand-crowd-0.wav', crowd * (.88 / np.max(abs(crowd))), 22050, subtype='PCM_16')

# 真实的集体反应比车体受击稍晚。两组分别截在哨声和近处喊声前，远处的声音先起再渐渐融进底声。
for i, (left, right) in enumerate([(.36, 7.52), (14.93, 22.35)]):
    def swell(start):
        return layer(829453, start, start + 2.44, 1, -1, 112, 3360, .18, .13, 1.36)
    voices = np.column_stack([swell(left), swell(right)])
    voices = .78 * voices + .22 * voices[:, ::-1]
    sf.write(dest / f'trial-stand-cheer-{i}.wav', voices * (.91 / np.max(abs(voices))), F, subtype='PCM_16')

# 第九批：保留第八批钢板最先接触的脆口，迅速收掉盆状余振。
# 低中频换成实际废车大梁受力的短撞，后续摩擦和断裂只在对应的战斗事件里播放。
def bite(grade, i, ms):
    """从本脚本刚写好的同编号钢板声取起音，不把旧的尾音或其他战场声音叠回去。"""
    x, _ = sf.read(dest / f'trial-stand-hit-{grade}-{i}.wav', frames=round(F * ms / 1000))
    return x * np.cos(np.linspace(0, np.pi / 2, len(x)))


for i, hit in enumerate([2.357, 98.655, 191.501, 129.409]):
    snap = [.002, 3.146, 8.588, 3.15][i]
    render(f'trial-steel-hit-mg-{i}',
        bite('mg', i, 101),
        layer(675469, .481, .664, 1.03, -5, 153, 3340, .009, fade=.111),
        layer(386130, 0, .052, .61, -6, 743, 6760, .004, .0003, .079),
        layer(451665, hit, hit + .173, [1.08, 1.05, .94, 1.22][i], -1, 121, 6280, fade=.113),
        layer(569555, snap, snap + .31, 1.16, -2, 108, 4390, .008, fade=.126), drive=1.41)

for i, (hit, frame, bend, low) in enumerate([(2.357, 45.426, 3.467, 42.76), (98.655, 74.346, 17.67, 32.74)]):
    render(f'trial-steel-hit-light-{i}',
        bite('light', i, 135),
        layer(675469, .482, .704, .97, -4, 117, 3150, .014, fade=.169),
        layer(569555, 8.589, 8.892, 1.046, -4, 134, 4670, .009, fade=.136),
        layer(451665, hit, hit + .268, .83, -1, 82, 6540, fade=.218),
        layer(451665, frame, frame + .28, 1.09, -5, 98, 2630, .005, fade=.181),
        layer(675480, bend, bend + .34, 1.08, -7, 84, 2130, .017, .012, .261), drive=1.39)
    render(f'trial-steel-hit-medium-{i}',
        bite('medium', i, 138),
        layer(569555, 8.59, 8.987, .89, -3, 121, 4580, .011, fade=.229),
        layer(386130, 0, .052, .475, -6, 624, 6530, .008, .0002, .1),
        layer(451665, frame, frame + .422, .843, -1, 63, 5230, .003, fade=.31),
        layer(451665, hit, hit + .236, .735, -2, 129, 7040, fade=.21),
        layer(675480, bend, bend + .483, .88, -5, 89, 1980, .01, .005, .401),
        layer(583308, low, low + .26, 1.12, -6, 57, 314, .007, .013, .183), drive=1.39)
    render(f'trial-steel-hit-heavy-{i}',
        bite('heavy', i, 152),
        layer(569555, 8.59, 8.98, .747, -2, 114, 4630, .017, fade=.27),
        layer(386130, 0, .061, .452, -6, 590, 6200, .009, .0002, .121),
        layer(451665, hit, hit + .278, .62, -1, 116, 6920, .001, fade=.224),
        layer(451665, frame, frame + .434, .68, -1, 61, 3570, .005, fade=.448),
        layer(675469, .48, .823, .84, -4, 100, 4280, .012, fade=.315),
        layer(675480, bend, bend + .552, .77, -4, 69, 1340, .012, .01, .607),
        layer(583308, low, low + .418, .93, -3, 42, 271, .01, .012, .34), drive=1.47)

# 车体相撞的第一下以厚重的接触声为主，第二层才出现车架屈曲与铆接处的短响。
# 轻触用短样本，强撞单独保留撞后的车体震动，避免靠把轻碰声降八度来表现重量。
for i, (strike, crush, bend, low) in enumerate([(129.409, 94.045, 3.468, 42.76), (159.15, 60.368, 4.617, 32.74)]):
    render(f'trial-steel-bump-{i}',
        layer(451665, strike, strike + .252, .84, -1, 61, 3270, fade=.189),
        layer(675480, bend, bend + .324, 1.05, -3, 86, 1510, .008, fade=.238),
        layer(675475, 3.824, 4.147, .91, -8, 266, 4200, .031, fade=.323), drive=1.22)
    render(f'trial-steel-ram-{i}',
        layer(451665, strike, strike + .39, .665, -1, 60, 4380, fade=.396),
        layer(451665, crush, crush + .73, .886, -3, 96, 6120, .013, fade=.68),
        layer(675469, .476, 1.294, .81, -4, 89, 3220, .003, fade=.95),
        layer(675480, bend, bend + .768, .85, -3, 61, 1680, .025, .018, .675),
        layer(583308, low, low + .555, .82, -2, 39, 182, .008, .018, .532), drive=1.4)
    # 穿到下一件和整件断开分开制作。后件只给短裂口，整件脱开另有一段带拉力的断裂。
    cut = [1.162, 11.641][i]
    buckle = [49.64, 151.092][i]
    render(f'trial-steel-split-{i}',
        layer(453304, cut, cut + .254, .71, -1, 246, 7120, fade=.162),
        layer(451665, strike, strike + .21, .86, -2, 124, 2750, fade=.164),
        layer(675475, 6.899, 7.172, 1.04, -5, 184, 4380, .009, fade=.2), drive=1.24)
    # 钢梁受力的长段放在断口之后，剪切声负责最后一拉。保留非周期的吱裂，避开低沉的长鸣。
    wrench = [2.122, 30.084][i]
    render(f'trial-steel-tear-{i}',
        layer(675486, wrench, wrench + .852, [.98, .915][i], 1, 149, 4650, .189, .065, .355),
        layer(451665, buckle, buckle + .694, .87, -3, 156, 5290, .055, .025, .535),
        layer(453304, [2.884, 13.501][i], [3.273, 13.903][i], .565, -3, 185, 5920, .319, .02, .332),
        layer(675480, bend, bend + .724, .78, -3, 103, 2390, .023, .026, .561),
        layer(675475, 6.883, 7.563, .76, -4, 243, 5120, .259, .035, .724), drive=1.22)
    render(f'trial-steel-glance-{i}',
        layer(451665, strike, strike + .188, 1.14, -2, 152, 3940, fade=.117),
        layer(453304, [29.043, 29.857][i], [29.51, 30.22][i], .912, -2, 430, 6310, .018, fade=.31),
        layer(675475, 3.392, 3.84, 1.2, -6, 290, 3510, .034, fade=.285), drive=1.22)

# 第十批：短惊呼、险失时的叹声、破阵欢呼和获胜掌声分开取材。
# 两侧看台取不同的起势时刻，轻微交叉混合；不把比赛远景再送进室内混响。
def stands(name, *pairs):
    """把不同距离的实录叠成立体声，保留原来的起落，给比赛中的炮口和钢板留余量。"""
    voices = np.zeros((max(len(x) for pair in pairs for x in pair), 2))
    for pair in pairs:
        for side, x in enumerate(pair):
            voices[:len(x), side] += x
    voices = np.tanh((.81 * voices + .19 * voices[:, ::-1]) * 1.34)
    pos = np.arange(round(len(voices) * 22050 / F)) * F / 22050
    voices = np.column_stack([np.interp(pos, np.arange(len(voices)), x) for x in voices.T])
    sf.write(dest / f'trial-crowd-{name}.wav', voices * (.91 / np.max(abs(voices))), 22050, subtype='PCM_16')


# 破一件是短声。掠过车顶则保留人群先往上冲、再一起往下落的“喔”。
for i, (hit, miss) in enumerate([(.12, 16.56), (29.68, 45.55)]):
    stands(f'gasp-{i}', [layer(829452, a, a + 1.76, 1, -1, 164, 5180, attack=.13, fade=.94)
                        for a in (hit, hit + .074)])
    stands(f'miss-{i}', [layer(829452, a, a + 3.42, 1, -1, 105, 4860, attack=.14, fade=1.16)
                        for a in (miss + .106, miss)])

# 重炮拆穿数件时的两组欢呼，一组靠近下层看台，另一组以上层的远声为主。
for i, (front, rear) in enumerate([(.1, 3.38), (52.1, 8.61)]):
    stands(f'roar-{i}',
           [layer(829452, a, a + 3.57, 1, -2, 120, 5610, attack=.23, fade=1.59) for a in (front, front + .105)],
           [layer(528799, a, a + 3.8, .983, -1, 113, 3870, attack=.44, fade=1.88) for a in (rear + .184, rear)])

# 连续的球场欢呼下面逐渐叠起近处掌声，口哨留在中后段。整段长过留场时间，无需短循环。
stands('win-0',
       [layer(528799, a, a + 6.8, 1, 0, 107, 4950, attack=.155, fade=.85) for a in (3.42, 3.63)],
       [layer(829452, a, a + 5.3, .965, -4, 140, 4690, .32, .23, 1.56) for a in (52, 51.81)],
       [layer(198320, a, a + 6.2, 1, -1, 232, 6760, .46, .57, .71) for a in (1.03, 3.94)])

# 远处两种礼炮，立体声位置随看台上的起爆位置决定。
for i, (a, b) in enumerate([(9.26, 11.7), (15.81, 17.86)]):
    render(f'trial-crowd-salute-{i}', layer(213238, a, b, .936, -1, 78, 4300, attack=.04, fade=.63))


# 第十一批：后巷的近人用单声道，游戏里再按旁观位置摆放。让每组人各自起声、停下，
# 不为小场地叠球场的长尾。聊天底声把户外两处不同的闲谈错开，接缝处交叉淡化。
def terrace(near, far):
    """把近处露台和背后人群混成一侧街声，避免听清某个人连续说的话。"""
    x = layer(486617, near, near + 17, 1, -1, 135, 4840, fade=.018)
    x += layer(677411, far, far + 17, 1, -3, 158, 3460, fade=.018)
    x[-cross:] = x[-cross:] * np.cos(angle[:, 0]) + x[:cross] * np.sin(angle[:, 0])
    return x[cross:]


stands('alley-bed-0', [terrace(8.1, 98.2), terrace(29.7, 13.8)])

# 同一类反应尽量选不同的人和不同起势。惊呼留住吸气的前沿，避开后面报幕和对白；
# 口哨只取两段真人近录，和赛场里的大面积嘘声分开。
for cue, takes in {
    'gasp': [(480774, 3.52, 4.94), (480774, 14.02, 15.49), (480774, 37.34, 38.99)],
    'miss': [(264376, 0, 2.73), (264376, 5.49, 8.49)],
    'cheer': [(324892, .4, 3.48), (324892, 21.84, 25.62), (346685, 3.32, 6.83)],
    'call': [(274510, .05, 1.81), (346685, 9.41, 11.01), (346685, 16.46, 18.15)],
    'clap': [(360620, 1.89, 5.83), (198320, 3.08, 5.75)],
    'boo': [(324893, .61, 3.55), (324893, 24.62, 28.58), (324893, 16.83, 19.96)],
    'laugh': [(324894, .36, 2.87)],
    'whistle': [(42197, .005, .99), (468003, .089, 1.26)],
}.items():
    for i, (source, a, b) in enumerate(takes):
        short = cue in ('whistle', 'call', 'gasp')
        render(f'trial-crowd-alley-{cue}-{i}',
               layer(source, a, b, 1, -1, 157, 6950, attack=.048 if short else .135,
                     fade=.15 if short else .69), drive=1.41)

# 难得的街边大合声：先是几个人喊，后边有人鼓掌，又有人隔着一拍接上。
render('trial-crowd-alley-chant-0',
       layer(346685, 6.68, 10.77, .98, -2, 194, 5100, attack=.19, fade=.69),
       layer(324892, 26.71, 31.02, 1, -3, 215, 5380, .51, .32, .88),
       layer(198320, 3.1, 6.55, .965, -5, 315, 4630, 1.09, .27, .74), drive=1.57)


# 大场两侧取不同的观众区段，用实录的自然回落做间隔。轻胜只涌一阵，连破终结的长浪覆盖留场。
def section(source, a, b, duration, level, top, delay=0, attack=.17, fade=.83):
    """把一对不同位置的实录收远，给两区各自的声像留出宽度。"""
    return [layer(source, t, t + duration, 1, level, 132, top, delay, attack, fade) for t in (a, b)]


for i, (start, far) in enumerate([(.33, 13.22), (52.98, 29.42), (7.19, 40.86)]):
    stands(f'qual-cheer-{i}', section(829453, start, start + .091, 2.74, -1, 3540),
           section(528799, far + .64, far, 2.85, -5, 2760, .18, .36, .97))

for i, (front, far, back) in enumerate([(33.92, 3.57, 15.06), (7.09, 8.54, 34.01)]):
    stands(f'qual-wave-{i}', section(829453, front, front + .153, 3.69, -1, 3670, fade=1.21),
           section(528799, far + .44, far, 5.91, -1, 3280, .21, .51, 1.08),
           section(829453, back + .09, back, 3.54, -3, 2870, 2.04, .33, 1.41))
    stands(f'qual-clap-{i}', section(39972, 67.68 + i * .28, 67.94, 2.32, -6, 3160, fade=.92),
           section(198320, 3.12 + i * .42, 3.44 - i * .39, 2.38, -1, 4020, .12, .17, .81),
           section(777709, .31 + i, 4.64, 2.83, -6 - i * 3, 2790, .2, .47, .85))

# 另一侧接上的短促齐声，保留一次集体吸气或一句短喊，和持续数秒的整片人浪错开。
stands('qual-reply-0', section(39972, 64.54, 64.59, 2.19, -1, 2840, attack=.13, fade=.77),
       section(829452, 16.84, 17.13, 2.33, -4, 2960, .04, .24, .91))
stands('qual-reply-1', section(528799, 44.55, 44.62, 2.25, -1, 3450, attack=.21, fade=.61),
       section(829453, 15.34, 15.12, 2.23, -5, 2510, .21, .27, .84))

# 齐嘘从一片看台传向另一片。错开四组人声，用球场的低频人浪填上组间空隙，不加近哨。
for i, (left, right, end) in enumerate([(.45, 9.18, 16.98), (15.92, 5.23, 24.7)]):
    stands(f'qual-boo-{i}', section(678540, left, right, 3.42, -1, 2210, attack=.29, fade=1.21),
           section(678540, right + 2.52, left + 1.91, 3.32, -2, 2460, .31, .32, 1.07),
           section(324893, end, end + .143, 3.11, -4, 1720, .48, .47, .95),
           section(528799, 20.19, 23.61, 3.72, -4, 1370, fade=1.17))

# 仅极少数场次能听到的整片齐喊，保留球迷的节奏和回应，掌声随第二句升起。
stands('qual-chant-0', section(528799, 54.37, 54.48, 5.19, 0, 3690, attack=.27, fade=.97),
       section(777709, .09, 3.56, 4.06, -5, 2980, .68, .44, 1.04),
       section(829453, .52, .43, 3.11, -6, 2620, 1.63, .39, 1.33))


# 第十二批：同一块装甲上的两种接触。枪弹只带起落点周围的短振，炮弹才让大梁和厚板一起受力。
# 真弹击靶的长录音有突出的单音，只取撞上钢板的前几十毫秒，尾音由不同的小片钢材收住。
for i, (tip, skin, grit) in enumerate([
        (1.03, 1.14, .057), (.94, .98, .460), (1.17, 1.08, .976),
        (.89, 1.22, .058), (1.11, 1.02, .463), (.98, 1.17, .981)]):
    render(f'trial-steel-bullet-{i}',
           layer(372185, 7.466, 7.528, tip, -2, 530, 10400, attack=.00025, fade=.056),
           layer(262516, 0, .106, skin, -3, 323, 9980, attack=.00015, fade=.079),
           layer(530209, grit, grit + .157, tip * 1.07, -5, 433, 9730, .002, .0007, .102),
           layer(386130, 0, .071, .71 + i * .034, -9, 1490, 9800, .006, .0004, .077),
           layer(321482, .183, .318, skin * 1.13, -3, 191, 2990, .004, .001, .086), drive=1.19)

# 炮弹落点：先砸出金属硬口，几毫秒后听到厚钢弯曲，最后是整副车架短促地回弹。
# 四个不同落点供所有炮弹共用，口径只在播放时改变力度和速度，不在这里再分炮种。
for i, (frame, strike, bend, low) in enumerate([
        (45.426, 2.357, 3.467, 42.76), (74.346, 98.655, 17.67, 32.74),
        (129.409, 159.15, 4.617, 42.76), (191.501, 45.426, 3.467, 32.74)]):
    render(f'trial-steel-shell-{i}',
           layer(262516, 0, .143, .57 + i * .042, -2, 172, 8460, attack=.0003, fade=.157),
           layer(530209, .057, .255, .59 + i * .027, -5, 443, 8140, .003, .0007, .255),
           layer(451665, frame, frame + .379, .77, -2, 89, 4900, .004, .003, .347),
           layer(451665, strike, strike + .291, .64, -3, 97, 3120, .009, .002, .32),
           layer(569555, 8.589, 8.967, .76 + i * .033, -2, 84, 3210, .012, .003, .353),
           layer(675480, bend, bend + .474, .81, -5, 68, 1780, .019, .015, .47),
           layer(583308, low, low + .34, .92, -4, 45, 249, .012, .014, .29), drive=1.34)

# 车身相撞的第一声惊呼。后巷能听到旁边人急促吸气，露天场则保留两区同步抬高的短喊。
# 跟进的叫好由实际撞击力度决定，录音中不预埋下一波欢呼。
for i, (start, far) in enumerate([(3.54, 16.59), (37.49, 45.59)]):
    render(f'trial-crowd-alley-intake-{i}',
           layer(480774, start, start + 1.24, .97, 0, 175, 6470, attack=.035, fade=.56),
           layer(264376, .042, 1.18, .89, -7, 232, 4040, .105, .095, .73), drive=1.36)
    stands(f'qual-intake-{i}', section(829452, far, far + .098, 1.69, -2, 4210, attack=.12, fade=.92),
           section(39972, 64.61, 64.53, 1.24, -1 - 3 * i, 3740, .03, .12, .56))

# 第十三批：连击超过刚才的反应时，只补上一小群新的起声。把强弱和应答留给现场决定，
# 不把整段掌声和第二次叫好提前混进去。近人先叫，后面一群晚一点顶上来，半秒后开始让位。
for i, (near, back) in enumerate([(1.01, 15.98), (12.68, 58.19), (18.99, 6.28)]):
    render(f'trial-crowd-alley-rise-{i}',
           layer(346685, near, near + 1.16, .98, -1, 180, 6470, attack=.054, fade=.61),
           layer(324892, back, back + 1.34, .97, -4, 261, 4690, .14, .17, .74), drive=1.28)

# 看台保留前后两区的时间差。第一排的短喊在中间冒出来，远处一片人声随后抬起再收掉。
for i, (front, source, far) in enumerate([(32.18, 829453, 21.91), (62.67, 829452, 39.16),
                                           (110.54, 829453, 14.93)]):
    stands(f'qual-rise-{i}', section(39972, front + .057, front, 1.43, -1, 4650, attack=.082, fade=.71),
           section(source, far, far + .103, 1.65, -2, 3970, .12, .18, .88))
