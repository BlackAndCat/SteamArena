"""按秒复现已登记的 CC0 拟音。使用台账内短片，不接触长源、录音设备或玩家档案。"""
import argparse
import hashlib
import json
import math
import wave
from fractions import Fraction
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import signal

from audit import read
from build import RATE, calibrate_effect, pack
from meter import TARGET, check, decode, header, issues, measure

ROOT = Path(__file__).resolve().parents[2]
SOURCES = read(Path(__file__).with_name('impact-sources.json'))


@lru_cache(None)
def dry(name):
    """只接收指定版本。先读许可、描述和实物头，核对时长及原字节后才解码单个干声。"""
    row = SOURCES[name]
    file = ROOT / row['file']
    check(row['description'] and row['license'] == 'CC0', name)
    info = header(file)
    check(0 < info['seconds'] < 30 and all(row[k] == v for k, v in info.items()), name)
    check(hashlib.sha256(file.read_bytes()).hexdigest() == row['sha256'], name)
    print('核对短源', name, row['description'], info, flush=True)
    return decode(file, info).mean(axis=1), info['rate']


def layer(name, start, end, speed, db, low, high, delay=0, attack=.002, fade=.08):
    """切点、错时、起落沿均为秒。实录变速先抗混叠，再按受力部位滤出需要的频带。"""
    samples, rate = dry(name)
    check(0 <= start < end <= len(samples) / rate and speed > 0, name)
    scale = Fraction(RATE / (rate * speed)).limit_denominator(2000)
    clip = samples[round(start * rate):round(end * rate)]
    check(0 < len(clip) * scale + delay * RATE < 30 * RATE, name)
    x = signal.resample_poly(clip, scale.numerator, scale.denominator, window=('kaiser', 8.6))
    x = signal.sosfilt(signal.butter(2, [low, high], btype='bandpass', fs=RATE, output='sos'), x)
    t = np.arange(len(x)) / RATE
    x *= np.sin(np.minimum(1, t / attack) * np.pi / 2) ** 2
    x *= np.sin(np.minimum(1, t[::-1] / fade) * np.pi / 2) ** 2
    # 用最响的 32 毫秒给各材料排相对层次，避免尖锐单点压低整段炉体和残响。
    hop = round(.008 * RATE)
    energy = np.add.reduceat(x*x, np.arange(0, len(x), hop))
    peak = math.sqrt(np.max(np.convolve(energy, np.ones(4), 'full')) / (4 * hop))
    check(peak > 1e-6, '无有效瞬态 ' + name)
    return round(delay * RATE), x * (10 ** (db / 20) / peak)


def render(folder, name, bus, layers):
    """仅在仓外工作目录导出。整条声效一次校准，回读成品做真峰、削波和去电子感检查。"""
    tracks = [layer(*spec) for spec in layers]
    frames = max(begin + len(x) for begin, x in tracks)
    check(0 < frames < RATE * 30, name)
    signal_sum = np.zeros(frames)
    for begin, x in tracks:
        signal_sum[begin:begin + len(x)] += x
    # 保留金属起音的短峰，轻微压平多路同相叠加的过载，不生成任何额外声源。
    signal_sum = np.tanh(signal_sum * .34)
    master = calibrate_effect(signal_sum[:, None], bus)
    check(np.all(np.isfinite(master)) and np.max(np.abs(master)) < .999, name)
    file = folder / (name + '.wav')
    with wave.open(str(file), 'wb') as out:
        out.setparams((1, 2, RATE, frames, 'NONE', ''))
        out.writeframes(np.rint(master * 32768).astype('<i2').tobytes())
    info = header(file)
    check(info['seconds'] < 30 and info['channels'] == 1, name)
    print('回读', name, info, flush=True)
    record = measure(decode(file, info), RATE)
    check(not issues(record, bus), (name, record))
    check(not any(k in record['risks'] for k in ('white', 'partials', 'narrow', 'buzz')), (name, record['risks']))
    return dict(bus=bus, layers=layers, sha256=hashlib.sha256(file.read_bytes()).hexdigest(), **record)


def artillery(i):
    """膛压前沿、炮闩后坐和场地回声分开取材，时序均从实弹离膛起算。"""
    blast, echo = 'trial-blast-' + str(i), 'trial-blast-' + str(1-i)
    field, dust = 'trial-field-fire-medium-' + str(i), 'trial-field-debris-' + str(i)
    steel, yard = 'trial-steel-hit-heavy-' + str(i), 'trial-yard-hit-heavy-' + str(i)
    burst = 'trial-burst-' + str(i)
    # 重炮先出一股短促撕裂，膛压顶上来后退闩、回座。远墙回声避开两声机械止挡。
    yield 'ordnance.heavy', [
        (burst, .009, .19, 1.12, -7, 980, 11800, 0, .001, .12),
        (blast, .004, .67, .9, -5, 108, 3300, .003, .001, .42),
        (steel, .002, .225, .86, 1.5, 54, 158, .004, .004, .136),
        (yard, .002, .39, .79, -4, 57, 296, .009, .005, .305),
        ('trial-seat-0', .023, .275, .85, -12, 320, 5600, .084 + i*.009, .002, .115),
        ('trial-lock-0', .038, .397, .73, -9, 115, 6900, .197 + i*.014, .002, .16),
        ('metal_close_01-48', .061, .41, .72, -17, 460, 7300, .245 + i*.014, .003, .19),
        (echo, .29, 2.22, .95, -12, 67, 1220, .156, .042, .75),
    ]
    # 中炮的高压持续更短。先听炮口裂响，随后是向后滑动的炮闩和抛壳零件。
    yield 'ordnance.medium', [
        (field, 0, .45, 1.04, -4, 180, 8300, 0, .001, .29),
        (steel, .009, .245, 1.06, -4, 68, 290, .002, .002, .141),
        (blast, .01, .294, 1.08, -1, 68, 163, .005, .004, .16),
        ('cannon-eject-0', .002, .379, 1.03, -13, 460, 6300, .067, .001, .19),
        ('trial-seat-0', .164, .517, .99, -14, 210, 5400, .105 + .023*i, .002, .16),
        (burst, .17, 1.11, .99, -12, 130, 2400, .119, .05, .61),
    ]
    # 臼炮突出短筒内的闷响和弹体冲出筒口的气流，底座在后半拍承力。
    yield 'ordnance.mortar', [
        ('trial-lock-0', .018, .277, .88, -10, 280, 4800, 0, .001, .12),
        (yard, 0, .351, .88, -3, 56, 405, .003, .002, .225),
        (blast, .009, .44, .76, -4, 49, 256, .009, .007, .39),
        (burst, .018, .42, .81, -8, 360, 4150, .012, .003, .284),
        ('trial-open-0', .056, .49, .85, -12, 155, 2600, .124 + i*.013, .005, .24),
        (field, .216, 1.34, .89, -14, 105, 1760, .191, .041, .60),
    ]
    # 近处听爆心、石屑和硬物落地。远处逐档削弱直达爆点，把场地回声延后，绝不把同一条声只改音量。
    yield 'blast.near', [
        (burst, 0, .88, .97, -4, 270, 11700, 0, .001, .45),
        ('boulder_drop_0-48', .024, .38, 1.55, -1, 54, 227, .005, .003, .15),
        (blast, .008, .56, .94, -3, 56, 680, .008, .007, .427),
        ('rock_break_0-48', .001, .431, .96, -8, 580, 9500, .065, .002, .13),
        (dust, .007, .69, 1.08, -14, 600, 9000, .136 + i*.035, .003, .22),
        (yard, .212, 1.684, 1.04, -11, 72, 1650, .155, .07, .79),
    ]
    yield 'blast.middle', [
        (burst, .004, .84, .91, -5, 115, 3860, 0, .003, .38),
        (blast, .005, .69, .88, -3, 58, 329, .011, .007, .45),
        ('move_boulder_0-48', .018, .658, .86, -9, 48, 490, .058, .024, .49),
        (dust, .034, .708, .94, -14, 375, 5500, .168, .008, .32),
        (echo, .283, 1.926, .93, -10, 82, 1310, .21, .091, .70),
    ]
    yield 'blast.far', [
        (yard, .002, .97, .85, -7, 110, 2120, 0, .007, .49),
        (burst, .007, .686, .79, -6, 82, 1270, .017, .014, .49),
        (blast, .025, 1.57, .87, -5, 55, 571, .026, .039, .97),
        (echo, .34, 2.36, .89, -10, 68, 932, .294, .134, .95),
    ]


def ice_water(i):
    """冰击、承重开裂、整片塌落与三类入水分开。冰面塌落不提前播放车体落水。"""
    snap, sheet = 'LedasLuzta-48', 'LedasLuzta4-48'
    drop, slab, rock = 'boulder_drop_0-48', 'move_boulder_0-48', 'rock_break_0-48'
    splash, spray, slap, rain = ('splash_%02d-48' % n for n in (2, 6, 9, 13))
    # 初击短而脆。两种碎冰的次响从不同的原生裂口切入。
    yield 'ice.shard', [
        (snap, .002, .452, 1.08 - i*.16, -4, 890, 14200, 0, .001, .10),
        (rock, .009, .162, 1.27, -6, 78, 760, .002, .002, .067),
        (sheet, .197 if i else .273, .68, 1.28, -9, 1520, 12900, .057, .001, .12),
        (snap, .148, .43, 1.52, -13, 1920, 11700, .18 + .034*i, .002, .07),
    ]
    # 承重断裂由中低段脆响起，几道沿冰面跑远的裂纹彼此分开。
    yield 'ice.crack', [
        (sheet, .054, .57, .74 + i*.09, -4, 230, 9200, 0, .001, .148),
        (rock, .008, .325, .86, -6, 74, 510, .003, .002, .14),
        (snap, .004, .351, .53, -6, 365, 5800, .043 + i*.02, .001, .12),
        (slab, .391, .676, .92, -11, 59, 364, .125, .014, .083),
        (sheet, .275, .952, .96, -11, 1370, 11900, .221 + .05*i, .002, .25),
    ]
    yield 'ice.collapse', [
        (drop, .015, .603, 1.42, -4, 49, 340, 0, .003, .176),
        (sheet, .18, 1.01, .48 + .055*i, -4, 185, 5300, .009, .002, .43),
        (slab, .054, .67, .61, -6, 56, 460, .037, .021, .231),
        (snap, 0, .555, .86, -8, 830, 12200, .078 + .033*i, .001, .213),
        (splash, .01, .712, .64, -10, 128, 3100, .236, .006, .23),
        (sheet, .262, .91, 1.25, -13, 1170, 11000, .47 - .057*i, .003, .15),
        (rain, .041, .663, .89, -15, 460, 7200, .582, .012, .226),
    ]
    # 水柱的发力在水下，水体推高之后才有远处回落。没有第二次爆心。
    yield 'splash.column', [
        (slap, .002, .241, .48, -4, 67, 470, 0, .001, .19),
        (drop, .034, .57, 1.33, -7, 46, 162, .007, .006, .235),
        (splash, .009, .714, .57 + .08*i, -3, 122, 3870, .012, .007, .322),
        (rain, .015, .757, .65, -7, 470, 9300, .055, .008, .29),
        (spray, 0, .452, .95 + i*.09, -9, 1200, 13000, .104, .013, .13),
        (splash, .151, .704, .84, -12, 440, 6400, .485 + .091*i, .027, .20),
        (rain, .092, .748, .9, -15, 1200, 9900, .79, .06, .291),
    ]
    # 弹丸过水面只留一记尖短切水声，水底后续命中仍由原结算发声。
    yield 'splash.entry', [
        (slap, .002, .167, .93 + i*.1, -3, 186, 6600, 0, .001, .087),
        (splash, .016 if not i else .275, .51, 1.49, -7, 420, 8500, .005, .002, .106),
        (spray, .028, .365, 1.27 - i*.14, -7, 1990, 13400, .019, .003, .102),
        ('bubble_01-48', .044, .354, 1.41, -13, 360, 2280, .092, .012, .088),
    ]
    # 车体沉没先拍水，再排水与回卷。气泡错落收尾，不循环也不叠沉没爆炸。
    yield 'splash.sink', [
        (slap, .002, .342, .35 + .035*i, -4, 54, 308, 0, .002, .36),
        (splash, .008, .716, .49, -4, 128, 3600, .009, .004, .28),
        (slab, .039, .672, .67, -7, 56, 240, .05, .031, .216),
        (rain, .015, .741, .57 - .046*i, -8, 660, 9480, .085, .004, .27),
        (spray, .001, .45, .743, -11, 1720, 11300, .232 - i*.047, .008, .145),
        ('bubble_01-48', .04, .669, .46, -9, 91, 1050, .432 + .09*i, .036, .215),
        (splash, .142, .713, .69, -11, 104, 2070, .699, .018, .203),
        ('bubble_01-48', .163, .687, .64 + .057*i, -16, 155, 1510, 1.121, .027, .27),
    ]


def cover(i):
    """箱板、窗跨、栏杆、固定砖墙。只在真正 break 时替换，划痕和非致命命中沿用获选稿。"""
    planks = ['wood_breaking_01-48', 'wood_breaking_02-48']
    rock, slab, drop = 'rock_break_0-48', 'move_boulder_0-48', 'boulder_drop_0-48'
    yield 'cover.crate', [
        ('wood_hit_01-48', .004, .226, .87, -5, 110, 4180, 0, .001, .079),
        (planks[i], .02 if not i else 0, .54, .81, -4, 360, 9900, .005, .001, .161),
        ('wood_close_01-48', 0, .348, .69 + .085*i, -6, 69, 592, .007, .002, .197),
        ('wood_cracking_03-48', .007, .295, .72, -9, 910, 11300, .052 + .041*i, .001, .093),
        (planks[1-i], .123, .506, .92, -10, 238, 6730, .133, .002, .129),
        ('wood_falling_04-48', .001, .359, .77, -9, 176, 4200, .209 + .067*i, .003, .10),
    ]
    glass = 'glass_breaking-48'
    yield 'cover.glass', [
        (glass, .033, 1.272, 1.01 + .089*i, -3, 290, 15400, 0, .001, .25),
        ('wood_hammer_02-48', .002, .217, .78, -6, 107, 703, .006, .001, .11),
        ('metal_sheet_03-48', .003, .496, .67, -11, 175, 1640, .042, .006, .14),
        (glass, .124, .871, 1.36, -8, 1940, 14300, .096 + .053*i, .002, .236),
        (glass, .361, 1.289, .76 - .071*i, -10, 540, 10800, .277, .007, .27),
        ('metal_falling_02-48', .102, .69, 1.41, -19, 3040, 11700, .711, .005, .105),
    ]
    # 紧绷件解扣后才有坠地的第二记硬碰。控制高频余振，避免长窄带。
    yield 'cover.rail', [
        ('metal_close_01-48', .078, .559, .71 + .088*i, -4, 78, 5100, 0, .001, .235),
        ('metal_sheet_03-48', .008, .542, .59, -4, 210, 3750, .006, .001, .215),
        ('metal_spring_02-48', .003, .431, .64 + .15*i, -8, 930, 11100, .042, .002, .15),
        ('metal_hit_02-48', .002, .38, .59, -9, 1800, 9200, .078 + .021*i, .001, .19),
        ('trial-steel-hit-heavy-' + str(i), .01, .721, .93, -7, 79, 570, .244 + .071*i, .002, .31),
        ('metal_falling_02-48', .105, .893, .83, -12, 1400, 10400, .277 + .071*i, .003, .205),
    ]
    yield 'cover.masonry', [
        (rock, .004, .432, .77 + .085*i, -4, 72, 10400, 0, .001, .113),
        (slab, .164, .674, .93, -5, 78, 586, .023, .009, .183),
        (drop, .008, .64, 1.67, -4, 47, 407, .077 + .047*i, .003, .112),
        (rock, .137, .43, 1.28, -8, 461, 7800, .128, .003, .068),
        ('trial-field-debris-' + str(i), .009, .721, .83, -9, 475, 9150, .247, .003, .304),
        (slab, .335, .675, .58 + .057*i, -9, 55, 385, .355, .042, .139),
        (rock, .182, .426, .81, -12, 273, 6460, .55 + .087*i, .005, .083),
    ]


def register(folder, records, handoff):
    """首次入库时显式传入交接目录。复核所有短件，不覆盖同名音频，也不改变现役键的轮换。"""
    desk = ROOT / 'tools/audio-orchestra'
    sfx, music = read(desk/'sfx.json'), read(desk/'music.json')
    manifest = read(desk/'mob-sources.json')
    check(manifest == read(handoff/'manifest.json') and manifest['provenance']['license'] == 'CC0 1.0', '交接稿不一致')
    added = {}
    # 只引用同动作旧干声。水面穿越、车轮入场等没有独立旧稿，单听只给新声。
    previous = {
        'ordnance.heavy': 'war.weapon.heavy', 'ordnance.medium': 'war.weapon.medium',
        'ordnance.mortar': 'war.weapon.mortar',
        'blast.near': 'blast.stop', 'blast.middle': 'blast.stop', 'blast.far': 'blast.stop',
        'ice.crack': 'terrain.ice.fracture', 'ice.collapse': 'terrain.ice.fracture',
        'splash.sink': 'terrain.water.fracture', 'cover.glass': 'terrain.glass.fracture',
        'cover.rail': 'terrain.metal.fracture', 'cover.crate': 'crush.wood',
        'cover.masonry': 'terrain.stone.fracture', 'mob.pot-rim': 'pot.rim',
        'mob.pot-land': 'pot.land', 'mob.pot-touch': 'pot.contact', 'mob.pot-deflect': 'hit.ricochet',
        'mob.pot-hit': 'hit.metal.light', 'mob.tin-hit': 'hit.thud', 'mob.tin-break': 'crush.machine',
        'mob.mob-land': 'mob.land', 'mob.mob-water': 'mob.water', 'mob.pod-land': 'pod.land',
        'mob.spider-blast': 'spider.blast', 'mob.spider-debris': 'spider.debris',
    }
    groups = {}
    for slug, row in records.items():
        key, index = slug.split('/')
        groups.setdefault(key, []).append((folder / (key.replace('.', '-') + '-' + index + '.wav'), row))
    # 监工 2 的替代件是同键轮换，不能在同一发上叠两次。保留原交接清单，便于核实取样和增益。
    variants = {v: k for k, v in manifest['alternatives'].items()}
    for cue, row in manifest['cues'].items():
        name = variants.get(cue, cue)
        check(row['action'] and row['file'] == cue + '.wav' and row['gainDb'] == 0, cue)
        groups.setdefault('mob.' + name, []).append((handoff / row['file'], row))
    for key, entries in groups.items():
        bus = entries[0][1]['bus']
        check(key not in sfx['sounds'] and key not in sfx['impulses'], key)
        spec = sfx['sounds'][key] = dict(bus=bus, variants=[])
        for n, (file, row) in enumerate(entries):
            info = header(file)
            check(row['bus'] == bus and 0 < info['seconds'] < 30 and info['channels'] == 1 and
                  info['format'] == 'PCM16' and info['rate'] == RATE and row['layers'], key)
            check(hashlib.sha256(file.read_bytes()).hexdigest() == row['sha256'], file)
            print('登记短样', key, info, flush=True)
            m = measure(decode(file, info), RATE)
            check(not issues(m, bus) and all(abs(row[k]-m[k]) < .001 for k in ('lufs', 'dbtp')), file)
            dest = 'tools/audio-orchestra/sfx/review-' + key.replace('.', '-') + '-' + str(n) + '.wav'
            check(dest not in added, dest)
            added[dest] = file
            spec['variants'].append(dict(file=dest, gainDb=0, duration=info['seconds'],
                                         lufs=m['lufs'], dbtp=m['dbtp'], auditionOnly=True))
        if key in previous:
            # 两个动作轨级别不同时，单听补齐响度，整卡仍走各自的原轨和现场力度。
            old = sfx['originals'][key] = []
            for p in sfx['sounds'][previous[key]]['variants']:
                check(not p.get('auditionOnly'), key)
                adjust = min(TARGET[bus][0]-p['lufs'], -1.2-p['dbtp'])
                old.append(dict(file=p['file'], gainDb=round(p['gainDb']+adjust, 5)))
    check(len(added) == 89 and len(groups) == 70, '交付数量不符')
    pack(folder, music, sfx, added)



def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('--register', type=Path, help='首次登记时传入监工 2 完整移交目录')
    args = parser.parse_args()
    check(not args.out.resolve().is_relative_to(ROOT), '输出目录须在仓外')
    args.out.mkdir(parents=True, exist_ok=False)
    records = {}
    for i in range(2):
        for key, layers in (*artillery(i), *ice_water(i), *cover(i)):
            slug = key.replace('.', '-') + '-' + str(i)
            bus = 'focus' if key.startswith(('ordnance.', 'blast.')) else (
                'crowd' if key in ('ice.shard', 'splash.entry') else 'feedback')
            records[key + '/' + str(i)] = render(args.out, slug, bus, layers)
    check(set(SOURCES) == {s[0] for row in records.values() for s in row['layers']}, '短源表与配方不符')
    if args.register:
        register(args.out, records, args.register)
    (args.out / 'readings.json').write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
