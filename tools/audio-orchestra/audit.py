"""站在播放器一侧独立查头、解码和复核。仓库根运行，--overlay 只读叠加各组的交付目录。"""
import argparse
import json
import math
from pathlib import Path
from collections import Counter
import numpy as np
from meter import K, TARGET, check, header, decode, db, issues, measure, peaks, counterexamples

ROOT = Path.cwd()
DIR = 'tools/audio-orchestra/'


def resolve(file, overlay=None):
    """拒绝外部链接、转义路径、长曲原件、未授权本机库及组间冲突。"""
    check(file.startswith(('audio/', DIR, 'tools/audio-compare/', 'tools/terrain-music/', 'modding/examples/',
                           'js/', 'tools/audio-orchestra.html')) and
          not any(s in file for s in ('..', '%', '\\', ':', '#', '?', '//', '/out/', 'generated/war/')), file)
    if file.endswith('.mp3'):
        check(file == 'modding/examples/ironworks/sounds/impact.mp3', file)
    matches = []
    if overlay:
        for group in ('audition-stage', 'engine-batch', 'sfx-batch', 'music-batch'):
            parent = (overlay/group/'deliver').resolve()
            item = (parent/file).resolve()
            check(item.is_relative_to(parent), '路径越界')
            if item.is_file():
                matches.append(item)
    check(len(matches) < 2, '同名交付 ' + file)
    real = (ROOT/file).resolve()
    check(real.is_relative_to(ROOT), '路径越界')
    return matches[0] if matches else real


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(',', ':'))+'\n', encoding='utf8')


def seam(left, right, rate):
    """片缝只测前后各 64 帧，避开补零边缘。保留声道和相对接缝位置。"""
    x = np.vstack([left, right])
    tp = peaks(x, rate, 16)
    tp['at'] -= len(left)/rate
    return dict(tp, jump=db(abs(left[-1]-right[0]).max()))


def audit(out, overlay, originals, heads_only):
    out.mkdir(parents=True, exist_ok=True)
    save(out/'negative.json', counterexamples())
    def asset(file):
        return resolve(file, overlay)
    sfx, music = (read(asset(DIR+n+'.json')) for n in ['sfx', 'music'])
    check(sfx['version'] == music['version'] == 1, '清单版本')
    sounds, tracks = sfx['sounds'], music['tracks']
    errors, heads, cache, readings = [], {}, {}, []
    inventory = read(overlay/'inventory.json') if overlay else []
    # A 的发行版短音由原 BANK 随机选取。无盘点时也只允许仓内效果，绝不将开发参考加入页面白名单。
    original = [p.relative_to(ROOT).as_posix() for p in (ROOT/'audio').rglob('*.wav')
                if not p.is_relative_to(ROOT/'audio/generated/war') and not p.is_relative_to(ROOT/'audio/music')]
    items = [v for spec in sounds.values() for v in spec['variants']] + [v for t in tracks for v in t['parts']]
    impulses = [file for files in sfx.get('impulses', {}).values() for file in files]
    for file in dict.fromkeys(original + impulses + [i['file'] for i in items]):
        try:
            heads[file] = header(asset(file))
        except Exception as exc:
            errors.append([file, str(exc)])
    save(out/'headers.json', heads)
    for i in items:
        h = heads.get(i['file'])
        if not h or not 0 < i['duration'] < 30 or abs(h['seconds']-i['duration']) > (.06 if h['format'] == 'MP3' else .001):
            errors.append([i['file'], '片长与头不一致'])
    if heads_only:
        print(len(heads), errors)
        return bool(errors)
    # 响应只测头、解码完整性和非有限值；不当作发声轨设定响度。
    for file in impulses:
        if file in heads:
            try:
                check(np.isfinite(decode(asset(file), heads[file])).all(), '响应非有限')
            except Exception as exc:
                errors.append([file, str(exc)])

    def compare(m, bus, tag, spec):
        problems = issues(m, bus)
        for key in ('lufs', 'dbtp'):
            if key in spec and (not math.isfinite(spec[key]) or m[key] is None or abs(m[key]-spec[key]) > .15):
                problems.append(key + ' 与清单偏差超过 0.15')
        if problems:
            errors.append([tag, problems])
        return problems

    # 即使复用同一文件也要逐个检查用途和增益。缓存只放测量结果，不保留波形。
    for name, sound in sounds.items():
        bus = sound['bus']
        if bus not in TARGET or not sound['variants']:
            errors.append([name, '无效声音轨或空变体'])
            continue
        for i, spec in enumerate(sound['variants']):
            file, gain = spec['file'], spec['gainDb']
            tag = f'{name}#{i}'
            try:
                h = heads[file]
                if (file, gain) not in cache:
                    cache[file, gain] = measure(decode(asset(file), h), h['rate'], gain)
                m = cache[file, gain]
                readings.append(dict(key=tag, file=file, gain=gain, bus=bus, **m, errors=compare(m, bus, tag, spec)))
            except Exception as exc:
                errors.append([tag, str(exc)])
    save(out/'effects.json', readings)
    songs = []
    for t in tracks:
        tag, bus, gain, preview = t['id'], t['bus'], t['gainDb'], t['preview']
        record = dict(id=tag, bus=bus, gain=gain, parts=[], seams=[])
        songs.append(record)
        try:
            check(bus in ('music', 'stinger') and math.isfinite(gain), '曲轨或增益无效')
            check(0 <= preview['part'] < len(t['parts']), '试听片序号越界')
            check(t['scenes'], '未列场景')
            if t['group'] in ('lyria4', 'legacy'):
                check(any(tag in pool for pool in music['pools'].values()), '无可达场景')
            clips = total = 0
            loop, entry, exit_window = t.get('loop'), None, None
            for n, part in enumerate(t['parts']):
                file = part['file']
                h = heads[file]
                if t['group'] in ('lyria4', 'legacy'):
                    check(h['seconds'] <= 24, '长曲分片超过 24 秒')
                if not n:
                    rate, channels = h['rate'], h['channels']
                    # 多片连续处理时保留相邻状态。单件沿用 measure 的 48 kHz 播放链读数，
                    # 使 32 kHz 圆舞曲和两件历史对照与墙上短窗采用相同的 K 计权采样率。
                    meter = K(rate, channels) if len(t['parts']) > 1 else None
                check(rate == h['rate'] and channels == h['channels'], '跨片格式不一致')
                x = decode(asset(file), h)
                y = x * 10**(gain/20)
                met = measure(y, rate)
                record['parts'].append(dict(file=file, fromSec=total/rate, frames=len(x), **met))
                if n:
                    record['seams'].append(dict(second=total/rate, **seam(tail, y[:64], rate)))
                tail = y[-64:].copy()
                if loop:
                    start = round(loop['start']*rate)-total
                    end = round(loop['end']*rate)-total
                    if 0 <= start < len(y):
                        entry = y[start:start+64].copy()
                    if 0 < end <= len(y):
                        exit_window = y[max(0, end-64):end].copy()
                if preview['part'] == n:
                    a, size = round(preview['offset']*rate), round(preview['duration']*rate)
                    check(0 <= a and 0 < size < rate*30 and a+size <= len(x)+1, '试听区间越界')
                    g = preview.get('gainDb', gain)
                    record['preview'] = dict(gain=g, **measure(x[a:a+size], rate, g))
                    compare(record['preview'], bus, tag+'/试听', preview)
                if meter:
                    meter.add(y)
                clips += met['clips']
                total += len(y)
                del x, y
            if loop:
                check(0 <= loop['start'] < loop['end'] <= total/rate+.001, '循环区间越界')
                # 用声明的起止点做硬接反例，给出淡化前的突变。不能将其冒充真实交叉淡变的最终测值。
                check(entry is not None and exit_window is not None, '无法定位循环边界')
                record['wrap'] = dict(fade=loop['fade'], **seam(exit_window, entry, rate))
            peak = max((p['dbtp'] for p in record['parts']+record['seams']))
            record.update(lufs=meter.value() if meter else record['parts'][0]['lufs'],
                          dbtp=peak, clips=clips, seconds=total/rate)
            record['errors'] = compare(record, bus, tag, t)
        except Exception as exc:
            errors.append([tag, str(exc)])
    save(out/'songs.json', songs)
    groups = Counter(t['group'] for t in tracks)
    if groups != dict(legacy=13, lyria4=10, waltz=1, terrain=23, **{'terrain-lab': 16, 'music-lab': 2}, cue=12):
        errors.append(['曲目分组', groups])
    ids = {t['id'] for t in tracks}
    if len(ids) != 77 or any(i not in ids for pool in music['pools'].values() for i in pool):
        errors.append(['曲目重复、数量或引用', len(ids)])
    if originals:
        # 参考库仅本地解码，不复制声音、不给试听台返回地址，不与候选的达标结果混算。
        raw = []
        check(inventory, '需要 --overlay 指向有 inventory.json 的本机目录')
        for item in inventory:
            if item['group'] not in ('sfx', 'sfx-lab', 'mod', 'war-local'):
                continue
            path = (ROOT/item['file']).resolve()
            try:
                check(path.is_relative_to(ROOT), '路径越界')
                h = header(path)
                raw.append(dict(file=item['file'], header=h, **measure(decode(path, h), h['rate'])))
            except Exception as exc:
                errors.append([item['file'], str(exc)])
        save(out/'originals.json', raw)
        # 真实第六版 Alpha 仅作本机留出反例，不对外返回其路径、波形或衍生文件。
        folder = ROOT/'tools/out/steam-cannon'
        if (folder/'mix-01.wav').is_file():
            meta = {p: header(p) for p in sorted(folder.glob('*.wav'))}
            alpha = {p.name: dict(header=h, **measure(decode(p, h), h['rate'])) for p, h in meta.items()}
            save(out/'alpha.json', alpha)
            for file in ('mix-01.wav', 'shimmer.wav'):
                if not alpha[file]['risks'].get('partials'):
                    errors.append([file, '漏检原 Alpha 持续频线'])
    result = dict(files=len(heads), keys=len(sounds), variants=len(readings), tracks=len(songs), groups=groups,
                  parts=sum(len(s['parts']) for s in songs), errors=errors)
    save(out/'audit.json', result)
    print(dict(result, errors=len(errors)), errors[:8])
    return bool(errors)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--overlay', type=Path)
    parser.add_argument('--originals', action='store_true')
    parser.add_argument('--headers', action='store_true')
    args = parser.parse_args()
    raise SystemExit(audit(args.out, args.overlay, args.originals, args.headers))
