"""长曲生产只在源文件内寻址，FFmpeg 只接收已切好的短字节串。入口见 build.py music。"""
import math
import subprocess
import wave

import imageio_ffmpeg
import numpy as np
from meter import K, TARGET, check, decode, header, loudness, peaks
from audit import DIR, seam

RATE = 48000


def describe(path):
    """只取容器和帧信息。MP3 限定本项目 Lyria 导出的固定帧格式，不能按平均码率猜位置。"""
    size = path.stat().st_size
    if path.suffix.lower() == '.wav':
        with wave.open(str(path), 'rb') as f:
            rate, channels, width = f.getframerate(), f.getnchannels(), f.getsampwidth()
            frames = f.getnframes()
        check(width in (2, 3, 4) and rate >= 8000 and channels in (1, 2), '需要单声道或双声道 PCM WAV')
        info = dict(format=f'PCM{width*8}', rate=rate, channels=channels, frames=frames)
    else:
        check(path.suffix.lower() == '.mp3', '音乐源须为 PCM WAV 或 Lyria 固定码率 MP3')
        with path.open('rb') as f:
            tag = f.read(10)
            offset = 0
            if tag[:3] == b'ID3':
                check(len(tag) == 10 and all(x < 128 for x in tag[6:]), 'ID3 长度错误')
                offset = 10 + sum(x << (7*(3-i)) for i, x in enumerate(tag[6:]))
            count, rem = divmod(size-offset, 576)
            check(count > 0 and not rem, '非完整的 192 kb/s MPEG 帧')
            f.seek(offset)
            first = f.read(64)
            f.seek(-576, 2)
            check(first[:3] == f.read(3) == b'\xff\xfb\xb4' and first[3] >> 6 != 3 and
                  first[36:40] not in (b'Xing', b'Info', b'VBRI'), '请使用 48 kHz 双声道固定帧 MP3 或 PCM WAV 母带')
        info = dict(format='MP3 192 kb/s', rate=RATE, channels=2, frames=count*1152, offset=offset)
    info.update(description=path.name, bytes=size, seconds=info['frames']/info['rate'])
    check(info['seconds'] > 0, '空音轨')
    print(info, flush=True)
    return info


def encode(path, meta, start, end, dest):
    """每片正好 20 秒，末段按实长。MP3 预热 12 帧供位储存器，裁掉相邻片的重叠。"""
    rate = meta['rate']
    check(0 <= start < end <= meta['frames'] and end-start <= 20*rate, '切片越界')
    if 'offset' in meta:
        first = max(0, start//1152-12)
        last = min(meta['frames']//1152, math.ceil(end/1152)+1)
        check((last-first)*1152 < 21*rate, '预热窗口越界')
        with path.open('rb') as f:
            f.seek(meta['offset'] + first*576)
            raw = f.read((last-first)*576)
        check(len(raw) == (last-first)*576 and all(raw[i:i+3] == b'\xff\xfb\xb4' and raw[i+3] >> 6 != 3
              for i in range(0, len(raw), 576)), '帧长、采样率或声道变化')
        args = ['-f', 'mp3']
        skip = start-first*1152
        trim = f'atrim=start_sample={skip}:end_sample={skip+end-start},asetpts=PTS-STARTPTS,'
    else:
        with wave.open(str(path), 'rb') as f:
            width = f.getsampwidth()
            check((f.getframerate(), f.getnchannels(), f.getnframes()) ==
                  (rate, meta['channels'], meta['frames']), '源文件已变化')
            f.setpos(start)
            raw = f.readframes(end-start)
            check(len(raw) == (end-start)*width*meta['channels'], 'WAV 截断')
        args = ['-f', f's{width*8}le', '-ar', str(rate), '-ac', str(meta['channels'])]
        # WAV 已按源帧精确取窗。FFmpeg 可能先重采样，不能再用源帧数裁 48 kHz 的结果。
        trim = ''
    # 同一首仅统一预留 8 dB 编码余量，成品增益另从全部解码片累计能量计算。
    filt = trim + 'volume=-8dB'
    cmd = [imageio_ffmpeg.get_ffmpeg_exe(), '-nostdin', '-v', 'error', '-xerror', *args,
           '-t', '21', '-i', 'pipe:0', '-af', filt, '-t', '20', '-map_metadata', '-1', '-ar', str(RATE),
           '-ac', '2', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libopus',
           '-b:a', '112k', '-vbr', 'constrained', '-f', 'ogg', 'pipe:1']
    dest.write_bytes(subprocess.run(cmd, input=raw, stdout=subprocess.PIPE, check=True).stdout)
    h = header(dest)
    check(h['format'] == 'Opus' and h['channels'] == 2 and h['rate'] == RATE and
          abs(h['seconds']-(end-start)/rate) <= 1.01/RATE, 'Opus 解码帧数不符')
    return h


def calibration(meter, peak):
    """跨片保持滤波状态，重算绝对门和相对门。真峰余量优先，无法同时达标就退回母带。"""
    target, tolerance, cap = TARGET['music']
    value = meter.value()
    check(value is not None, '没有有效音乐能量块')
    power = np.asarray(meter.blocks)
    gain = 0
    for _ in range(3):
        gain = round(min(cap-.1-peak, gain + target-value), 5)
        value = loudness(power * 10**(gain/10))
        check(value is not None, '校准后低于绝对门')
    check(abs(value-target) <= tolerance, '音乐动态超出目标，请复核母带')
    return dict(gainDb=gain, lufs=value, dbtp=round(peak+gain, 5))


def music_track(path, slug, folder, loop, preview):
    """每次只解码一片。片缝只保留末尾 64 帧，试听窗单独计量，不叠加整曲增益。"""
    meta = describe(path)
    step = 20 * meta['rate']
    count = math.ceil(meta['frames']/step)
    part, offset = preview if preview else ((count-1)//2, 0)
    check(part == int(part) and 0 <= part < count and offset >= 0, '试听位置越界')
    meter, peak, tail, parts = K(RATE, 2), -math.inf, None, []
    for i in range(count):
        start, end = i*step, min(meta['frames'], (i+1)*step)
        file = folder/f'{slug}-{i+1:02}.ogg'
        h = encode(path, meta, start, end, file)
        x = decode(file, h)
        check(np.isfinite(x).all() and np.max(abs(x)) < 1, '编码后非有限或削波')
        meter.add(x)
        peak = max(peak, peaks(x, RATE)['dbtp'])
        if tail is not None:
            peak = max(peak, seam(tail, x[:64], RATE)['dbtp'])
        tail = x[-64:].copy()
        parts.append(dict(file=DIR+'music/'+file.name, duration=h['seconds']))
        print(file.name, start/meta['rate'], end/meta['rate'], h, flush=True)
        if i == part:
            pos = round(offset*RATE)
            y = x[pos:pos+15*RATE]
            check(len(y) > 0, '试听起点不在本片')
            clip = K(RATE, 2)
            clip.add(y)
            sample = dict(part=i, offset=pos/RATE, duration=len(y)/RATE,
                          **calibration(clip, peaks(y, RATE)['dbtp']))
            del y
        del x
    total = sum(t['duration'] for t in parts)
    begin, end, fade = loop or (0, total, min(1.2, total/4))
    check(0 <= begin < end <= total+1e-7 and 0 < fade < (end-begin)/2 and fade < 15, '循环区间或交叉时长越界')
    return dict(id=path.stem, name=path.stem, group='music', bus='music', parts=parts,
                **calibration(meter, peak), scenes=[], preview=sample,
                loop=dict(start=begin, end=end, fade=fade))
