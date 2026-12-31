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
    check(file.startswith(('audio/', DIR, 'modding/examples/',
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
    tp = peaks(x, rate, min(16, len(left)//2, len(right)//2))
    tp['at'] -= len(left)/rate
    return dict(tp, jump=db(abs(left[-1]-right[0]).max()))


def crossfade(loop, rate, entry, exit_window):
    """只拼接回环两端各自的短窗。按播放端的 48 段等功率包络复测相加后的真峰。"""
    start, end, fade = (round(loop[k]*rate) for k in ('start', 'end', 'fade'))
    left, right = np.concatenate(exit_window), np.concatenate(entry)
    check(1 < fade < 15*rate and len(left) == len(right) == fade, '回环短窗不完整')
    phase = np.linspace(0, 1, 49)
    t = np.arange(fade)/fade
    mixed = left*np.interp(t, phase, np.cos(phase*np.pi/2))[:, None]
    mixed += right*np.interp(t, phase, np.sin(phase*np.pi/2))[:, None]
    peak = peaks(mixed, rate)
    check(peak['dbtp'] <= TARGET['music'][2], '回环交叉超出音乐真峰上限')
    return dict(start=start/rate, end=end/rate, fade=fade/rate, **peak)


def files_for(sfx, music):
    """列出播放器实际可用的短片。原音对照及旧引擎回放也须先查头，档案和长曲原件不进白名单。"""
    files = {p.relative_to(ROOT).as_posix() for p in (ROOT/'audio').rglob('*.wav')
             if not p.is_relative_to(ROOT/'audio/generated/war') and not p.is_relative_to(ROOT/'audio/music')}
    files.update(v['file'] for spec in sfx['sounds'].values() for v in spec['variants'])
    files.update(v['file'] for items in sfx['originals'].values() for v in items)
    files.update(path for items in sfx['impulses'].values() for path in items)
    files.update(p['file'] for t in music['tracks'] for p in t['parts'])
    return sorted(files)


def check_routes(music):
    """验证双向索引、每个入口的候选，以及与正式曲库分离的新稿和只读存档。"""
    tracks, pools = music['tracks'], music['pools']
    by_id = {t['id']: t for t in tracks}
    check(len(by_id) == len(tracks) and len(pools) >= 188, '曲目重复或缺少曲池')
    expected = dict(legacy=(13, 81), lyria4=(10, 40), cue=(12, 12))
    for group, (count, parts) in expected.items():
        rows = [t for t in tracks if t['group'] == group]
        check(len(rows) == count and sum(len(t['parts']) for t in rows) == parts, group)
    for scene, pool in pools.items():
        check(len(pool) == len(set(pool)) >= 3, scene)
        check(all(key in by_id and by_id[key]['bus'] == 'music' for key in pool), scene)
    for tag, t in by_id.items():
        check(t['name'] == tag and t['parts'] and t['group'] in (*expected, 'music'), tag)
        if t['group'] == 'cue':
            check(t['bus'] == 'stinger' and t['loop'] is None and t['scenes'] == [tag] and
                  t['parts'][0]['file'] == 'audio/music/cue-' + tag.removeprefix('cue.') + '.wav', tag)
        else:
            scenes = [key for key, pool in pools.items() if tag in pool]
            check(t['bus'] == 'music' and t['loop'] and len(scenes) >= 2 and t['scenes'] == scenes, tag)
            check(all(p['file'].startswith(DIR+'music/') and p['file'].endswith('.ogg') for p in t['parts']), tag)
    check(music['events'] == {k[4:]: k for k in by_id if by_id[k]['group'] == 'cue'}, '短曲事件')
    for scene, key in music['pins'].items():
        check(pools[scene.removesuffix('.first')][0] == key, scene)
    for scene, times in [(None, music['startSeconds']), *music['overrides'].items()]:
        for tag, seconds in times.items():
            check((scene is None or tag in pools[scene]) and 0 <= seconds < by_id[tag]['loop']['end'], tag)
    for item in music['archive']:
        check(item['source'] and item['status'] and resolve(item['file']).is_file() and
              not any(p['file'] == item['file'] for t in tracks for p in t['parts']), item['file'])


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
    check_routes(music)
    items = [v for spec in sounds.values() for v in spec['variants']] + [v for t in tracks for v in t['parts']]
    impulses = [file for files in sfx.get('impulses', {}).values() for file in files]
    for file in files_for(sfx, music):
        try:
            heads[file] = header(asset(file))
        except Exception as exc:
            errors.append([file, str(exc)])
    if not heads_only and heads != read(asset(DIR+'headers.json')):
        errors.append(['headers.json', '登记与实际文件头不一致，需执行 build.py pack'])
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
            if key not in spec or not math.isfinite(spec[key]) or m[key] is None or abs(m[key]-spec[key]) > .15:
                problems.append(key + ' 与清单偏差超过 0.15')
        if problems:
            errors.append([tag, problems])
        return problems

    # 原音只做等响对照，峰值余量不足时允许更轻，不冒充已经通过候选响度线。
    for key, variants in sfx['originals'].items():
        check(key in sounds and variants, key)
        for row in variants:
            file = row['file']
            h = heads[file]
            m = measure(decode(asset(file), h), h['rate'], row['gainDb'], spectrum=False)
            check(m['lufs'] is not None and not m['clips'] and m['dbtp'] <= -1, file)
    # 即使复用同一文件也要逐个检查用途和增益。缓存只放测量结果，不保留波形。
    for name, sound in sounds.items():
        bus = sound['bus']
        if bus not in ('focus', 'feedback', 'ui', 'crowd', 'ambience') or not sound['variants']:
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
            check(type(preview['part']) is int and 0 <= preview['part'] < len(t['parts']), '试听片序号越界')
            check(t['scenes'], '未列场景')
            clips = total = 0
            loop, entry, exit_window = t.get('loop'), [], []
            if loop:
                check(0 <= loop['start'] < loop['end'] and 0 < loop['fade'] < 15 and
                      loop['fade'] < (loop['end']-loop['start'])/2, '循环区间或淡变越界')
            for n, part in enumerate(t['parts']):
                file = part['file']
                h = heads[file]
                if bus == 'music':
                    check(h['seconds'] <= 24 and h['format'] == 'Opus' and h['channels'] == 2 and
                          h['rate'] == 48000, '长曲分片须为至多 24 秒的 48 kHz 双声道 Opus')
                if not n:
                    rate, channels = h['rate'], h['channels']
                    # 跨片连续计权，单件与试听短窗均沿用 48 kHz 播放链。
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
                    # 回环可能从一片的中间起，淡变也可能跨越多个分片，按绝对帧求交集。
                    fade = round(loop['fade']*rate)
                    for at, window in ((start, entry), (end-fade, exit_window)):
                        lo, hi = max(0, at), min(len(y), at+fade)
                        if lo < hi:
                            window.append(y[lo:hi].copy())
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
                check(entry and exit_window and round(loop['end']*rate) <= total, '无法定位循环边界')
                record['wrap'] = crossfade(loop, rate, entry, exit_window)
            peak = max((p['dbtp'] for p in record['parts']+record['seams']))
            record.update(lufs=meter.value() if meter else record['parts'][0]['lufs'],
                          dbtp=peak, clips=clips, seconds=total/rate)
            record['errors'] = compare(record, bus, tag, t)
        except Exception as exc:
            errors.append([tag, str(exc)])
    save(out/'songs.json', songs)
    groups = Counter(t['group'] for t in tracks)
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
