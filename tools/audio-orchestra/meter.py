"""独立声学测量。输入限定为已经查头的单个短片，跨片只传滤波器状态、能量块及窄窗。"""
import math
import re
import struct
import subprocess
import wave
import numpy as np
from scipy import signal

# 单声道在左右各 -3.0103 dB 时，双声道能量之和正好等于原声道能量。
TARGET = dict(focus=(-18, 2, -2), feedback=(-23, 2, -4), ui=(-25, 2, -6), crowd=(-27, 2, -6),
              ambience=(-33, 2, -9), music=(-24, 1, -4), stinger=(-22, 1.5, -3), mix=(-19, 2, -1))


def check(ok, why):
    """任何输入错误都中断该项，不能用 Python 的优化开关略过检查。"""
    if not ok:
        raise ValueError(why)


def header(path):
    """按路径说明文件用途。Ogg 逐页跳过负载，只读取标识包、页表和最后的颗粒位置。"""
    size = path.stat().st_size
    if path.suffix == '.wav':
        with wave.open(str(path), 'rb') as f:
            rate, channels, frames = f.getframerate(), f.getnchannels(), f.getnframes()
            fmt = 'PCM' + str(8 * f.getsampwidth())
    elif path.as_posix().endswith('/modding/examples/ironworks/sounds/impact.mp3'):
        # 仅此一个工坊短击为 MP3，绝不接受曲目原件。
        import imageio_ffmpeg
        result = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-nostdin', '-hide_banner', '-i',
                                 str(path)], capture_output=True).stderr.decode('utf8', 'replace')
        rate = int(re.search(r'Audio: mp3[^,]*, (\d+) Hz, mono', result)[1])
        frames = round(float(re.search(r'Duration: 00:00:([\d.]+)', result)[1])*rate)
        fmt, channels = 'MP3', 1
    else:
        check(path.suffix == '.ogg', '禁止长原件或未知容器')
        with path.open('rb') as f:
            serial = None
            while f.tell() < size:
                h = f.read(27)
                check(h[:5] == b'OggS\x00', '无效的 Ogg 页')
                count = sum(f.read(h[26]))
                if serial is None:
                    serial = h[14:18]
                    desc = f.read(min(32, count))
                    count -= len(desc)
                    if desc[:8] == b'OpusHead':
                        fmt, rate, channels, skip = 'Opus', 48000, desc[9], int.from_bytes(desc[10:12], 'little')
                    else:
                        check(desc[:7] == b'\x01vorbis', '未知编码')
                        fmt, rate, channels, skip = 'Vorbis', int.from_bytes(desc[12:16], 'little'), desc[11], 0
                check(h[14:18] == serial, '不接收串联流')
                f.seek(count, 1)
            check(f.tell() == size and h[5] & 4, '缺少结束页')
            frames = struct.unpack_from('<Q', h, 6)[0] - skip
    check(rate >= 8000 and channels in (1, 2) and 0 < frames < rate * 30, '源头声道、采样率或时长越界')
    return dict(format=fmt, rate=rate, channels=channels, seconds=frames/rate, bytes=size)


def decode(path, h):
    """WAV 原样转浮点。压缩短片双重限时，按实际解码样本复核容器头。"""
    check(0 < h['seconds'] < 30, '时长越界')
    if h['format'].startswith('PCM'):
        with wave.open(str(path), 'rb') as f:
            n = f.getsampwidth()
            check(n in (2, 3, 4), '不支持的位深')
            data = f.readframes(f.getnframes())
            if n == 3:
                x = np.frombuffer(data, 'u1').reshape(-1, 3).astype('i4')
                x = (x[:, 0] << 8) | (x[:, 1] << 16) | (x[:, 2] << 24)
                x = x / 2147483648
            else:
                x = np.frombuffer(data, '<i' + str(n)) / 2**(8*n-1)
    else:
        import imageio_ffmpeg
        cmd = [imageio_ffmpeg.get_ffmpeg_exe(), '-nostdin', '-v', 'error', '-t', '29.999', '-i',
               str(path), '-t', '29.999', '-f', 'f32le', '-']
        x = np.frombuffer(subprocess.check_output(cmd), '<f4').astype(float)
    x = x.reshape(-1, h['channels'])
    check(0 < len(x) < h['rate']*30 and abs(len(x)-round(h['seconds']*h['rate'])) <=
          {'Vorbis': 512, 'MP3': 2500}.get(h['format'], 1), '实际片长与头不符')
    return x


def db(a):
    return round(20*math.log10(max(1e-12, a)), 5)


def loudness(blocks):
    """BS.1770 双门。无有效块的静音单列，避免用伪造的分贝底值放行。"""
    power = np.asarray(blocks)
    power = power[power >= 10**((-70 + .691)/10)]
    if not len(power):
        return None
    return round(-.691 + 10*math.log10(power[power >= power.mean()*.1].mean()), 5)


class K:
    """按实际采样率计算 K 计权的高架和高通。逐片处理，最多保留不足 400 毫秒的能量。"""
    def __init__(self, rate, channels):
        self.hop = round(rate*.1)
        self.tail = np.array([])
        self.blocks = []
        self.zi = np.zeros((2, 2, channels))
        k = math.tan(math.pi*1681.974450955533/rate)
        q, h = .7071752369554196, 10**(3.999843853973347/20)
        m = h**.4996667741545416
        norm = 1+k/q+k*k
        shelf = [h+m*k/q+k*k, 2*(k*k-h), h-m*k/q+k*k, norm, 2*(k*k-1), 1-k/q+k*k]
        k, q = math.tan(math.pi*38.13547087602444/rate), .5003270373238773
        norm2 = 1+k/q+k*k
        self.sos = np.array([np.array(shelf)/norm, [1, -2, 1, 1, 2*(k*k-1)/norm2, (1-k/q+k*k)/norm2]])

    def add(self, x):
        y, self.zi = signal.sosfilt(self.sos, x, axis=0, zi=self.zi)
        p = np.concatenate((self.tail, np.sum(y*y, axis=1)))
        n = max(0, len(p)//self.hop - 3)
        if n:
            means = p[:(n+3)*self.hop].reshape(-1, self.hop).mean(axis=1)
            self.blocks.extend(np.convolve(means, [.25]*4, mode='valid'))
        self.tail = p[n*self.hop:].copy()

    def value(self):
        if not self.blocks and len(self.tail):
            self.add(np.zeros((4*self.hop-len(self.tail), self.zi.shape[2])))
        return loudness(self.blocks)


def peaks(x, rate, trim=0):
    """用 Kaiser 窗四倍带限重建，保留真实峰所在的声道与时间。片缝可丢弃插值端点。"""
    y = signal.resample_poly(x, 4, 1, axis=0, window=('kaiser', 8.6))
    if trim:
        y = y[4*trim:-4*trim]
    i, ch = np.unravel_index(np.abs(y).argmax(), y.shape)
    return dict(dbtp=db(abs(y[i, ch])), at=round(float(i/4+trim)/rate, 7), channel=int(ch)+1)


def partials(x, rate):
    """追踪非主峰的持续线，防止低频炮尾掩盖较弱的可哼音。每格 5 Hz，允许每 40 ms 漂移一格。"""
    win, step = round(rate*.2), round(rate*.04)
    if len(x) < rate*1.2:
        return []
    frames = np.lib.stride_tricks.sliding_window_view(x, win, axis=0)[::step]
    power = (abs(np.fft.rfft(frames*np.hanning(win), axis=2))**2).sum(axis=1) / win**2
    band = power[:, :min(1400, power.shape[1]-15)]
    # 只在峰顶测相邻噪底，屏蔽静音、量化底及相对本帧过弱的尾声。
    row, col = np.where((band[:, 1:-1] > band[:, :-2]) & (band[:, 1:-1] >= band[:, 2:]) &
                        (band[:, 1:-1] > np.maximum(1e-9, power.sum(axis=1, keepdims=True)*.00001)))
    col += 1
    keep = col >= 15
    row, col = row[keep], col[keep]
    near = power[row[:, None], col[:, None]+np.r_[-12:-3, 4:13]]
    score = np.zeros_like(band)
    score[row, col] = 10*np.log10(power[row, col]/np.maximum(1e-22, np.median(near, axis=1)))
    # 连续 1.2 秒以上且相对突出。回溯取中心频率、漂移与中位突出度，避免连续多报同一条线。
    length = np.zeros_like(band, dtype=np.int32)
    for i in range(len(score)):
        p = length[i-1]
        length[i, 1:-1] = (1 + np.maximum(p[1:-1], np.maximum(p[2:], p[:-2]))) * (score[i, 1:-1] >= 12)
    i, j = np.unravel_index(length.argmax(), length.shape)
    n = int(length[i, j])
    if n < 26:
        return None
    end = int(i)
    path = []
    for _ in range(n):
        path.append((i, j))
        i -= 1
        j += int(np.argmax(length[i, j-1:j+2]))-1
    rows, cols = np.array(path).T
    freq = cols*rate/win
    return dict(start=round(float(rows[-1]*step/rate), 4), end=round((end*step+win)/rate, 4),
                hz=round(float(np.median(freq)), 1), drift=round(float(np.ptp(freq)), 1),
                contrast=round(float(np.median(score[rows, cols])), 1))


def risks(x, rate):
    """自动预警只定位，不判断音色。100 ms Hann 窗、40 ms 步长，排除低于局部响度底线的尾噪。"""
    win, step = min(len(x), round(rate*.1)), round(rate*.04)
    if win < rate*.01:
        return {}
    frames = np.lib.stride_tricks.sliding_window_view(x, win, axis=0)[::step]
    power = (abs(np.fft.rfft(frames*np.hanning(win), axis=2))**2).sum(axis=1) / win**2
    energy = power.sum(axis=1)
    active = energy > max(1e-7, energy.max()*1e-4)
    # 限带考察白噪及亮爆点，避免 Opus 的带宽截止被当成有音高。
    band = power[:, 1:1+int(min(rate*.45, 14000)*win/rate)] + 1e-22
    flat = np.exp(np.mean(np.log(band), axis=1))/band.mean(axis=1)
    i = int(np.argmax(flat*active))
    result = dict(flatness=round(float(flat[i]*active[i]), 4), flatAt=round(i*step/rate, 4))
    if flat[i] > .49 and active[i]:
        result['white'] = True
    # 最大局部峰相对左右各 12 个频格的中位数。跟踪小于约 10 Hz/帧的漂移。
    peak = np.argmax(band, axis=1)
    near = np.take_along_axis(band, (peak[:, None]+np.r_[-14:-2, 3:15]).clip(0, band.shape[1]-1), axis=1)
    prominence = 10*np.log10(band.max(axis=1)/np.median(near, axis=1))
    strong = active & (prominence > 22) & (band.max(axis=1) > .12*energy) & ((peak+1)*rate/win > 75)
    cuts = np.flatnonzero((np.abs(np.diff(peak)) > 1) | ~strong[1:] | ~strong[:-1])+1
    a, b = max(zip(np.r_[0, cuts], np.r_[cuts, len(strong)]), key=lambda ab: ab[1]-ab[0])
    if strong[a] and (b-a-1)*step+win >= rate*.38:
        freq = (peak[a:b]+1)*rate/win
        result['narrow'] = dict(start=round(float(a*step/rate), 4), end=round(float(((b-1)*step+win)/rate), 4),
                                hz=round(float(np.median(freq)), 1), drift=round(float(np.ptp(freq)), 1),
                                contrast=round(float(np.median(prominence[a:b])), 1))
    # 检查调幅蜂鸣的重复周期。相同周期要在至少六次起落中都成立。
    hop = round(rate*.002)
    env = np.sqrt((x[:len(x)//hop*hop].reshape(-1, hop*x.shape[1])**2).mean(axis=1))
    if len(env) >= 250 and np.mean(env) > .001:
        y = env-signal.savgol_filter(env, 61, 2)
        if np.std(y) > .08*np.mean(env):
            ac = signal.correlate(y, y, method='fft')[len(y)-1:]
            ac /= ac[0]
            idx = signal.find_peaks(ac[:min(62, len(env)//6)], height=.42)[0]
            for j in idx[idx >= 4]:
                if min(ac[j*2], ac[j*3]) > .32:
                    result['buzz'] = dict(hz=round(float(rate/hop/j), 2), correlation=round(float(ac[j]), 3))
                    break
    weak = partials(x, rate)
    if weak:
        result['partials'] = weak
    return result


def measure(x, rate, gain=0, spectrum=True):
    """单片实测。声道平均仅用于检查折叠，响度测量保留各声道能量。"""
    check(0 < len(x) < 30*rate and math.isfinite(gain), '越界或非有限增益')
    check(np.isfinite(x).all(), '非有限样本')
    y = x * 10**(gain/20)
    check(np.isfinite(y).all(), '增益后非有限样本')
    # 与 48 kHz 播放链对齐。低采样率的蒸汽声直接换算 K 系数会使高频偏亮。
    meter = K(48000, y.shape[1])
    gcd = math.gcd(48000, rate)
    meter.add(y if rate == 48000 else signal.resample_poly(y, 48000//gcd, rate//gcd, axis=0, window=('kaiser', 9)))
    if y.shape[1] == 1:
        y /= math.sqrt(2)
    clip = np.abs(y) >= 1
    index = np.argwhere(clip)
    steps = np.abs(np.diff(y, axis=0))
    pos = int(steps.argmax()//y.shape[1]) if steps.size else 0
    return dict(lufs=meter.value(), padded=len(y) < round(rate*.4), **peaks(y, rate),
                clips=int(clip.sum()), consecutive=int((clip[1:] & clip[:-1]).sum()),
                firstClip=[round(float(index[0, 0])/rate, 7), int(index[0, 1])+1] if clip.any() else None,
                start=db(np.abs(y[0]).max()), end=db(np.abs(y[-1]).max()), step=db(steps.max(initial=0)),
                stepAt=round(pos/rate, 7), fold=db(np.sqrt(np.mean(y.mean(axis=1)**2)))-db(np.sqrt(np.mean(y*y))),
                risks=risks(y, rate) if spectrum else {})


def issues(m, bus):
    target, delta, ceiling = TARGET[bus]
    return ([f'{bus} 响度'] if m['lufs'] is None or abs(m['lufs']-target) > delta+.0001 else []) + (
        ['真峰'] if m['dbtp'] > ceiling+.0001 else []) + (['削波'] if m['clips'] else [])


def counterexamples():
    """仅在内存构造隔离的反例，不导出或播放测试音。"""
    rate = 48000
    t = np.arange(rate)/rate
    sine = np.sin(2*math.pi*1000*t)
    fails = {}
    for name, x in [('narrow', sine), ('buzz', sine*(.6+.4*np.cos(2*math.pi*25*t))),
                    ('white', np.random.default_rng(7).normal(size=rate))]:
        m = measure(x[:, None]*.1, rate)
        check(name in m['risks'], name)
        fails[name] = m['risks']
    clip = measure(np.tile(np.clip(sine*2, -1, 1)[:, None], (1, 2)), rate)
    check(clip['consecutive'] and '削波' in issues(clip, 'music'), '满幅反例')
    inter = np.cos(2*math.pi*12000*t+math.pi/4)*1.2
    peak = measure(np.tile(inter[:, None], (1, 2)), rate)
    check(peak['dbtp'] > 1 and peak['clips'] == 0, '漏检采样间峰')
    for n, x in [('时限', range(30*rate)), ('非有限', np.array([[np.nan]]))]:
        try:
            measure(x, rate)
        except ValueError as exc:
            fails[n] = str(exc)
        else:
            raise AssertionError(n)
    return dict(fails, clips=clip['clips'], interSample=peak['dbtp'])
