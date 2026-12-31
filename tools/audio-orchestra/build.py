"""在仓库根运行。把已获准的母带或分层干声制成候选，校准、登记并刷新唯一试听台的头表。"""
import argparse
import json
import math
import re
import tempfile
import wave
from pathlib import Path

import numpy as np
from scipy import ndimage, signal

from audit import DIR, check_routes, files_for, read, resolve, save
from meter import TARGET, check, decode, header, issues, measure
from slice_music import RATE, music_track

HOME = Path(DIR)
BUSES = ('focus', 'feedback', 'ui', 'crowd', 'ambience')


def calibrate_effect(x, bus):
    """先用固定增益。仅在峰值限制导致响度不足时使用短前视包络，左右联动，不截样。"""
    target, tolerance, cap = TARGET[bus]
    mono = x.shape[1] == 1
    ceiling = min(cap-.4, -3.4 if mono else -.4)
    # 点按声通常只持续几十毫秒，固定 20 ms 包络会连同主体一起压下。
    width = max(121, min(961, len(x)//12))
    smooth = width*4//9
    for step in range(7):
        m = measure(x, RATE, spectrum=False)
        check(m['lufs'] is not None, '没有有效的声音能量块')
        gain = min(target-m['lufs'], ceiling-m['dbtp'])
        if m['lufs']+gain >= target-tolerance+.1:
            print('固定增益 dB', round(gain, 5), '联动限峰次数', step)
            return x * 10**(gain/20)
        x = x * 10**((target-.65-m['lufs'])/20)
        env = ndimage.maximum_filter1d(np.max(abs(x), axis=1), width, mode='nearest')
        limit = 10**(ceiling/20) * (math.sqrt(2) if mono else 1)
        control = np.minimum(1, limit/np.maximum(env, 1e-10))
        x *= ndimage.uniform_filter1d(ndimage.uniform_filter1d(control, smooth), smooth)[:, None]
    raise ValueError('动态超出目标，请重做分层或包络')


def effect(path, bus, dest):
    """干声必须先通过短源检查。输出 48 kHz PCM16，回读后填写成品实测值。"""
    check(path.suffix == '.wav', '音效输入须为短 PCM WAV')
    h = header(path)
    print(path.name, h, flush=True)
    check(bus != 'ambience' or h['channels'] == 2, '环境底声须为双声道')
    x = decode(path, h)
    check(not np.any((abs(x[1:]) >= 1) & (abs(x[:-1]) >= 1)), '源件连续满幅')
    if h['rate'] != RATE:
        gcd = math.gcd(RATE, h['rate'])
        check(math.ceil(len(x)*RATE/h['rate']) < 30*RATE, '重采样后时长越界')
        x = signal.resample_poly(x, RATE//gcd, h['rate']//gcd, axis=0, window=('kaiser', 9))
    y = calibrate_effect(x, bus)
    check(np.isfinite(y).all() and np.max(abs(y)) < .999, '编码前满幅或非有限')
    with wave.open(str(dest), 'wb') as out:
        out.setparams((y.shape[1], 2, RATE, len(y), 'NONE', ''))
        out.writeframes(np.rint(y*32768).astype('<i2').tobytes())
    h = header(dest)
    result = measure(decode(dest, h), RATE)
    check(not issues(result, bus), result)
    print('成品复测', result)
    return dict(file=DIR+'sfx/'+dest.name, gainDb=0, duration=h['seconds'],
                lufs=result['lufs'], dbtp=result['dbtp'])


def pack(folder, music, sfx, added):
    """按曲池重建反向索引。先完成全部检查再发布，失败时仅回滚本次新件和本次改写的清单。"""
    for row in music['tracks']:
        if row['bus'] == 'music':
            row['scenes'] = [key for key, pool in music['pools'].items() if row['id'] in pool]
    check_routes(music)
    heads = {}
    for file in files_for(sfx, music):
        source = added[file] if file in added else resolve(file)
        heads[file] = header(source)
    parts = [p for t in music['tracks'] for p in t['parts']]
    variants = [v for spec in sfx['sounds'].values() for v in spec['variants']]
    for part in parts+variants:
        check(abs(heads[part['file']]['seconds']-part['duration']) < .001, part['file'])
    for group, records in [('music', parts), ('sfx', variants)]:
        files = {p['file'] for p in records if p['file'].startswith(DIR+group+'/')}
        actual = {p.as_posix() for p in (HOME/group).iterdir()} | {f for f in added if f.startswith(DIR+group+'/')}
        check(actual == files, sorted(files ^ actual))
        print(group, len(files), '件', sum(heads[f]['bytes'] for f in files), '字节')
    for name, data in [('music', music), ('sfx', sfx)]:
        (folder/(name+'.json')).write_bytes((json.dumps(data, ensure_ascii=False, indent=2,
                                                        allow_nan=False)+'\n').encode())
    save(folder/'headers.json', heads)
    print('文件头', len(heads), '曲目', len(music['tracks']), '曲池', len(music['pools']),
          '声音键', len(sfx['sounds']), '变体', len(variants))
    published, previous = [], {}
    try:
        for file, src in added.items():
            dest = resolve(file)
            # 用独占创建避免手误覆盖原件或其他制样会话刚交付的文件。
            with dest.open('xb') as output:
                published.append(dest)
                output.write(src.read_bytes())
        for name in ('headers.json', 'music.json', 'sfx.json'):
            src, dest = folder/name, HOME/name
            data = dest.read_bytes()
            if data != src.read_bytes():
                previous[dest] = data
                # Windows 的私有临时目录会把仅限所有者读取的权限带到目标。
                # 原位更新保留仓库文件的继承权限，另一个账户启动的预览服务也能读到清单。
                dest.write_bytes(src.read_bytes())
    except BaseException:
        for dest, data in previous.items():
            dest.write_bytes(data)
        for path in published:
            path.unlink()
        raise


def build(args):
    """新稿只在统一试听台开放。获选后才解除对应素材的试听限制，复验实际动作和发行白名单。"""
    music, sfx = read(HOME/'music.json'), read(HOME/'sfx.json')
    added = {}
    with tempfile.TemporaryDirectory(dir=HOME) as tmp:
        folder = Path(tmp)
        if args.command == 'music':
            name = args.source.stem
            check(name and not re.search(r'[/\\:?#%\x00-\x1f]', name) and
                  all(name.casefold() != t['id'].casefold() for t in music['tracks']), '重名或非法原曲名')
            check(re.fullmatch(r'[a-z][a-z0-9-]*', args.slug) and
                  not args.slug.startswith(('legacy-', 'lyria4-')), '请提供独立的英文小写短文件名')
            check(len(set(args.scenes)) == len(args.scenes) >= 2 and
                  all(k in music['pools'] for k in args.scenes), '至少指定两个不同的已有曲池')
            track = music_track(args.source, args.slug, folder, args.loop, args.preview)
            track['auditionOnly'] = True
            print(name, '全曲补偿 dB', track['gainDb'], 'LUFS', track['lufs'], 'dBTP', track['dbtp'])
            music['tracks'].append(track)
            for scene in args.scenes:
                music['pools'][scene].append(name)
            for part in track['parts']:
                added[part['file']] = folder/Path(part['file']).name
        elif args.command == 'sfx':
            key, bus = args.key, args.bus
            check(re.fullmatch(r'[A-Za-z][\w-]*(?:\.[\w-]+)*', key, re.ASCII)
                  and not key.startswith('cue.') and key not in sfx['impulses'], '非法或保留的动作键')
            check((key in sfx['sounds']) == args.append, '已有键须显式 --append，新增键不能 --append')
            spec = sfx['sounds'].setdefault(key, dict(bus=bus, variants=[]))
            check(spec['bus'] == bus and (not re.match(r'^(war\.)?ui\.', key) or bus == 'ui'), '动作总线不符')
            dest = folder/(key.replace('.', '-') + '-' + str(len(spec['variants'])) + '.wav')
            variant = effect(args.source, bus, dest)
            variant['auditionOnly'] = True
            spec['variants'].append(variant)
            added[variant['file']] = dest
        pack(folder, music, sfx, added)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest='command', required=True)
    actions.add_parser('pack', help='校验并重建场景反查和短片头表')
    sound = actions.add_parser('sfx', help='校准一条短干声')
    sound.add_argument('source', type=Path)
    sound.add_argument('--key', required=True)
    sound.add_argument('--bus', required=True, choices=BUSES)
    sound.add_argument('--append', action='store_true', help='向已有键追加一个变体')
    track = actions.add_parser('music', help='按原曲名登记新稿并分片')
    track.add_argument('source', type=Path)
    track.add_argument('--slug', required=True)
    track.add_argument('--scenes', nargs='+', required=True)
    track.add_argument('--loop', nargs=3, type=float, metavar=('START', 'END', 'FADE'))
    track.add_argument('--preview', nargs=2, type=float, metavar=('PART', 'OFFSET'))
    build(parser.parse_args())
