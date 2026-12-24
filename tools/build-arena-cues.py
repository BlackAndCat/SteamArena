"""从 VSCO 2 CE 单音演奏竞技场短曲。保留用户选定的 cue-victory.wav。"""
from functools import lru_cache
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote
from urllib.request import urlopen
import sys
import wave

import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parents[1]
LIB = ROOT / 'tools/out/vsco-notes'
OUT = ROOT / 'audio/music'
REV = '440300901dfe9275fd84e0b7763af1f8443ae62e'
RATE = 48000

# 发音法、舞台位置、相对电平、音源模板、原音高（MIDI）。
PARTS = {
    'tr': (-.18, 1, 'Brass/Trumpet/stac/Sum_SHTrumpet_stac_{}_v2_rr1.wav', {'C3':60, 'G3':67, 'D4':74, 'F4':77}),
    'lead': (-.15, .94, 'Brass/Trumpet/susvib/Sum_SHTrumpet_susvib_{}_v2_rr1.wav', {'G3':67, 'D4':74, 'F4':77}),
    'hn': (-.38, .78, 'Brass/F Horn/stac/MOHorn_stac_{}_v2_rr1.wav', {'D2':50, 'A2':57, 'C3':60}),
    'horn': (-.33, .76, 'Brass/F Horn/sus/MOHorn_sus_{}_v2_1.wav', {'D2':50, 'A2':57, 'C3':60}),
    'tb': (.34, .72, 'Brass/Tenor Trombone/sus/tenortbn_sus_{}_v2_1.wav', {'F1':41, 'D2':50, 'F2':53}),
    'bass': (.12, .86, 'Brass/Tuba/stac/Tuba3_stac_{}_v2_rr1_Sum.wav', {'A#0':34, 'F1':41, 'D2':50}),
    'vc': (.5, .67, 'Strings/Cello Section/spic/spic_{}_v2_RR1.wav', {'E1':40, 'G1':43, 'D2':50, 'A2':57}),
    'pl': (.43, .72, 'Strings/Cello Section/pizzT/pizzT_{}_v2_RR1.wav', {'G1':43, 'D2':50, 'C3':60}),
    'vn': (-.57, .54, 'Strings/Violin Section/Spic/VlnEns_Spic_{}_v2_rr1.wav', {'D3':62, 'A3':69, 'E4':76, 'B4':83}),
    'bow': (-.49, .48, 'Strings/Violin Section/susVib/VlnEns_susVib_{}_v2.wav', {'A3':69, 'E4':76, 'B4':83}),
    'harp': (.26, .65, 'Strings/Harp/KSHarp_{}_mf.wav', {'C3':48, 'G3':55, 'D4':62, 'A4':69}),
    'cl': (.2, .7, 'Woodwinds/Clarinet/stac/DCClar_stac_{}_v2_rr1_sum.wav', {'F3':65, 'D4':74}),
    'fl': (-.25, .51, 'Woodwinds/Flute/stac/LDFlute_stac_{}_v2_rr1.wav', {'C4':72, 'A4':81}),
    'bn': (.35, .75, 'Woodwinds/Bassoon/stac/PSBassoon_{}_v2_rr1.wav', {'D#2':51, 'A2':57}),
    'gl': (.48, .34, 'Percussion/Glock/glock_medium_{}.wav', {'G4':79, 'C5':84, 'G5':91}),
    'tim': (.04, .86, 'Percussion/Timpani/Timpani{}_Hit_v3_rr1_Sum.wav', {'2':46.9, '4':52.4}),
    'sn': (.23, .48, 'VSCO 1 Percussion/drums/snare/drum3_marching/snare3_{}.wav', {'f_1':0, 'f_2':1, 'click_1':2}),
    'bd': (0, .84, 'VSCO 1 Percussion/drums/bass/bdrum_{}.wav', {'f_1':0}),
    'cy': (-.31, .32, 'VSCO 1 Percussion/varMetal/Cymbals/clash/crash_hit_{}_loose.wav', {'mp':0}),
}


def metadata(w):
    ch, width, rate, n, fmt, _ = w.getparams()
    duration = n / rate
    if fmt != 'NONE' or ch not in (1, 2) or width not in (2, 3, 4) or not 0 < duration < 30:
        raise ValueError(w.getparams())
    return rate, ch, width, duration


def fetch(name):
    path = LIB / name
    if path.exists():
        return
    url = f'https://raw.githubusercontent.com/sgossner/VSCO-2-CE/{REV}/{quote(name)}'
    try:
        with urlopen(url, timeout=35) as response, wave.open(response) as w:
            rate, ch, width, duration = metadata(w)
            print(name, rate, ch, width, round(duration, 3))
            n = min(w.getnframes(), 3 * rate)
            raw = w.readframes(n)
            if len(raw) != n * ch * width:
                raise ValueError(name)
        path.parent.mkdir(exist_ok=True, parents=True)
        with wave.open(str(path), 'wb') as out:
            out.setparams((ch, width, rate, n, 'NONE', ''))
            out.writeframes(raw)
    except Exception as e:
        print(name, e)
        return name


if __name__ == '__main__' and '--fetch' in sys.argv:
    files = [pattern.format(key) for _, _, pattern, notes in PARTS.values() for key in notes]
    with ThreadPoolExecutor(6) as pool:
        failed = list(filter(None, pool.map(fetch, files)))
    sys.exit(failed or 0)


@lru_cache(None)
def sample(part, midi):
    pan, level, pattern, notes = PARTS[part]
    key = min(notes, key=lambda k: abs(notes[k] - midi))
    path = LIB / pattern.format(key)
    with wave.open(str(path)) as w:
        rate, channels, _, duration = metadata(w)
        if duration > 3 or channels != 2:
            raise ValueError(path)
    _, pcm = wavfile.read(path)
    step = rate / RATE * 2 ** ((midi - notes[key]) / 12)
    # 保留嘴唇、弓毛和槌头起音。缩小原始录音的声像宽度，再按乐队席位分布。
    x = pcm.astype(float)
    start = np.flatnonzero(abs(x).max(axis=1) > .04 * abs(x).max())[0]
    x = x[max(0, start-round(rate*.009)):]
    x = signal.sosfilt(signal.butter(3, [34, min(16500, 18500/step)], fs=rate,
                                      btype='bandpass', output='sos'), x, axis=0)
    t = np.arange(0, len(x)-1, step)
    y = np.column_stack([np.interp(t, np.arange(len(x)), ch) for ch in x.T])
    y = y*.56 + y.mean(axis=1, keepdims=True)*.44
    rms = np.sqrt((y[:len(y)//2400*2400].reshape(-1, 4800)**2).mean(axis=1).max())
    y *= np.sqrt([1-pan, 1+pan]) * level / max(rms, abs(y).max()*.125)
    return y


@lru_cache(None)
def room():
    rng = np.random.default_rng(325)
    t = np.arange(RATE) / RATE
    ir = rng.normal(size=(len(t), 2)) * (np.exp(-7*t)*np.clip((t-.02)*48, 0, 1))[:, None]
    ir = signal.sosfilt(signal.butter(2, 6300, fs=RATE, output='sos'), ir, axis=0)
    ir *= .176 / np.linalg.norm(ir, axis=0)
    for ms, gains in [(17, [.12,.035]), (29, [.02,.14]), (47, [.08,.05]), (72, [.035,.08])]:
        ir[ms*48] += gains
    return ir


class Cue:
    def __init__(self, name, seconds, beat):
        if name == 'victory' or not 0 < seconds <= 5:
            raise ValueError(name)
        self.path = OUT / f'cue-{name}.wav'
        self.mix = np.zeros((round(seconds * RATE), 2))
        self.beat = beat
        self.rng = np.random.default_rng(736)

    def line(self, part, notes, gain=1):
        # 谱面每项：拍位、音高（可和弦）、时值、力度。微小错位避免各声部同时削掉鼓点。
        for at, pitches, length, strength in notes:
            for pitch in pitches if isinstance(pitches, tuple) else (pitches,):
                y = sample(part, pitch)
                start = round(RATE * (self.beat*at + self.rng.uniform(.002, .013)))
                n = min(len(y), len(self.mix)-start, round(RATE*length*self.beat))
                fade = min(n//2, round(RATE * (.17 if part in ('horn','lead','tb','bow') else .078)))
                v = y[:n] * (strength*gain)
                v[:72] *= np.linspace(0, 1, 72)[:, None]
                v[-fade:] *= np.cos(np.linspace(0, np.pi/2, fade))[:, None]**2
                self.mix[start:start+n] += v

    def drum(self, at, accent=1):
        self.line('bd', [(at, 0, 3, accent)])
        self.line('cy', [(at, 0, 4, accent*.9)])

    def save(self, rms=.083):
        x = self.mix
        x += signal.fftconvolve(x, room(), axes=0)[:len(x)]
        x[-14400:] *= np.cos(np.linspace(0, np.pi/2, 14400))[:, None]**2
        x *= rms / np.sqrt(np.mean(x*x))
        x = .84 * np.tanh(x/.84)
        print(self.path.name, len(x)/RATE, 'RMS', round(np.sqrt(np.mean(x*x)), 4), 'peak', round(abs(x).max(), 4))
        data = np.rint(x * 8388607).astype('<i4').view('u1').reshape(-1,4)[:, :3]
        with wave.open(str(self.path), 'wb') as w:
            w.setparams((2, 3, RATE, len(x), 'NONE', ''))
            w.writeframes(data.tobytes())


def battles():
    # 开战：两下军鼓引出属音，降 B 大三和弦落在徽章着地后。
    c = Cue('call', 1.59, .315)
    c.line('sn', [(0,0,1,.84),(.33,1,.6,.42),(.65,0,.7,.6),(1,1,1,.88),(2,0,1,1)])
    c.line('tr', [(.04,65,.85,.78),(1,70,.66,1),(1.55,74,.66,.87)])
    c.line('lead', [(2,77,1.85,.92)])
    c.line('hn', [(0,53,1,.82),(1,(58,62),1,.64)])
    c.line('horn', [(2,(58,62),1.94,.74)])
    c.line('bass', [(0,41,1.2,.69),(2,34,1.66,1)])
    c.drum(2,.78)
    c.save()

    # 首领登场：D 小调，低弦切分，最后铜管在空五度上截住。
    c = Cue('muster', 1.89, .235)
    c.line('vc', [(0,38,1.5,1),(.79,45,1,.64),(1.5,50,.9,.84),(2.5,41,1,.74),
                  (3,40,1,.72),(3.5,37,.86,.8),(4,38,2,1.1)])
    c.line('vn', [(0,69,1,.5),(1.5,65,1,.76),(2.5,64,.91,.81),(3.5,61,.82,.86),(4,62,1.6,1)])
    c.line('hn', [(0,50,1.62,.92),(1.5,53,1.41,.8),(2.5,52,1.1,.87)])
    c.line('tb', [(4,(38,45),2.75,.98)])
    c.line('horn', [(4,(50,57),2.67,.95)])
    c.line('tim', [(0,38,2.1,.76),(2.5,45,1.45,.59),(4,38,3.44,1)])
    c.drum(4,.86)
    c.save(.088)

    # 首领胜利：第一句小号在弦乐上方攀升，第二句圆号应答，C 大调完全终止。
    c = Cue('crown', 4.49, .39)
    c.line('tr', [(0,67,.93,.91),(.75,72,.69,.85),(1.25,76,1,.98),(3,77,.86,.85),
                  (3.5,76,.74,.72),(4,74,1,1),(6,71,.81,.89),(6.5,74,.66,1)])
    c.line('lead', [(1.94,79,1.13,.97),(7,84,2.55,.81)])
    c.line('vn', [(i*.5,p,1,.67 if i%2 else .9) for i,p in enumerate(
        [60,64,67,72,76,79,81,77,74,71,67,65,67,71])])
    c.line('hn', [(0,55,1,.7),(1.25,60,1,.68),(2,(60,64),1,.87),(3,57,1,.85),(4,55,1,.74)])
    c.line('horn', [(4.8,59,1.13,1),(5.89,62,1.11,.93),(7,(60,64,67),2.65,.84)])
    c.line('tb', [(0,48,1.32,.75),(2,48,1.11,.76),(3,41,1.04,.78),(4,43,2.83,.83),(7,48,2.76,.95)])
    c.line('bow', [(7,(72,79),2.64,.79)])
    c.line('tim', [(0,48,1.7,.72),(3,41,1.7,.61),(4,43,1.35,.7),(6,43,1,.73),(7,48,2.45,.92)])
    c.drum(0,.57)
    c.drum(7)
    c.save(.086)

    c = Cue('ledger', 1.66, .233)
    c.line('pl', [(0,48,1.38,.92),(1,55,1.35,.65),(3,48,2.7,1)])
    c.line('harp', [(0,64,2,.71),(1,67,1.52,.76),(1.54,72,1.4,.89),(3,(60,67),3,.88)])
    c.line('cl', [(1.52,72,1.26,.57),(3,76,1.85,.68)])
    c.line('sn', [(0,2,.8,.32),(3,2,1,.62)])
    c.line('gl', [(3,84,3.65,.61)])
    c.save(.064)

    c = Cue('defeat', 2.03, .45)
    c.line('tb', [(0,50,1.27,.88),(1.21,43,2.04,.93)])
    c.line('horn', [(0,58,1.25,.92),(1.2,55,2.02,.81)])
    c.line('vc', [(0,46,.96,.68),(1.22,43,1.12,.8)])
    c.line('tim', [(1.22,43,2.87,.63)])
    c.save(.071)

    c = Cue('draw', 1.51, .292)
    c.line('bn', [(0,50,.98,1),(.52,57,1,.71),(2.5,50,1.44,.85)])
    c.line('cl', [(1.42,69,1,.7),(2.49,64,1.4,.78)])
    c.line('pl', [(0,38,1.4,.72),(2.5,(50,57),2.28,.85)])
    c.save(.066)


def milestones():
    c = Cue('built', 2.04, .254)
    c.line('sn', [(0,2,.87,.52),(.72,2,.87,.68)])
    c.line('pl', [(0,43,1.8,.84),(1.5,50,1.35,.82),(3.5,55,2,.99)])
    c.line('cl', [(.72,62,1,.72),(1.5,67,1,.96),(2,71,1,.72),(2.52,74,1,.92)])
    c.line('fl', [(2.53,74,1,.65),(3.5,79,1.8,1)])
    c.line('harp', [(3.5,(59,62,67),3.3,.8)])
    c.line('gl', [(3.51,83,3.8,.81)])
    c.save(.069)

    # 同一段弱起，首次参赛停在属和弦；出线时向上回答；捧杯时展开成全乐队。
    for name, seconds, beat in [('league',2.89,.36), ('qualified',3.13,.31), ('champion',4.92,.327)]:
        c = Cue(name, seconds, beat)
        c.line('sn', [(0,0,.8,.69),(.34,1,.64,.43),(.67,0,.65,.62),(1,1,.86,.87),(3,0,1,.7)])
        c.line('hn', [(0,55,.97,.71),(.68,55,.66,.57),(1,60,1.1,1),(2,64,.87,.82),
                      (2.52,62,.64,.71),(3,60,.93,.89)])
        c.line('vc', [(0,43,1.19,.73),(1,48,1.44,.94),(2,52,1.08,.77),(3,45,1.22,.88),(4,43,1.43,1)])
        c.line('vn', [(1,67,.88,.72),(1.54,72,.83,.6),(2,76,.85,.72),(2.5,74,.83,.67),(3,72,.93,.81)])
        if name != 'league':
            c.line('tr', [(1,72,1,.82),(2,76,.9,.85),(2.5,74,.78,.68),(3,72,1,.87)])
        c.line('horn', [(4,(55,59,62),2.31 if name == 'league' else 1.48,.77)])
        c.line('tim', [(1,48,1.83,.84),(4,43,2.36,.74)])
        if name == 'league':
            c.line('cl', [(4,71,1.3,.8)])
            c.drum(4,.44)
        elif name == 'qualified':
            c.line('tr', [(4,74,1,.88),(5,71,.96,.71)])
            c.line('lead', [(6,72,2.53,1)])
            c.line('gl', [(5,83,1,.46),(6,84,3.35,.77)])
            c.line('horn', [(6,(60,64),2.56,.81)])
            c.line('bass', [(6,36,2,.96)])
            c.drum(6,.8)
        else:
            c.line('lead', [(4,74,1.55,.93),(6,79,1.15,.89),(10,(76,84),3.37,.75)])
            c.line('tr', [(5.5,76,.75,.76),(7,81,1,.85),(7.76,79,.73,.8),(8.5,77,.76,.84),
                          (9,74,.77,.89),(9.54,71,.64,.79)])
            c.line('vn', [(5+i*.5,p,1,.9) for i,p in enumerate([67,71,76,79,81,77,74,71,74,79])])
            c.line('tb', [(6,48,1.16,.79),(7,41,1.26,.75),(8,43,1.98,.94),(10,(36,48),3.42,.91)])
            c.line('horn', [(6,64,1.09,.85),(7,65,1.04,.84),(8,(59,62),1.95,.91),(10,(60,67),3.5,.91)])
            c.line('bow', [(10,(72,79),3.56,.99)])
            c.line('sn', [(8+i*.25,i%2,.58,.36+i*.076) for i in range(8)])
            c.line('tim', [(6,48,1.2,.81),(7,41,1.2,.74),(8,43,1.31,.87),(9,43,1,.9),(10,48,3.7,1)])
            c.line('gl', [(10,84,4.5,.82)])
            c.drum(1,.6)
            c.drum(10,1.14)
        c.save()

    c = Cue('rank', 2.82, .342)
    c.line('hn', [(0,53,.93,.85),(.72,57,.74,.86),(1.25,60,.85,.94)])
    c.line('tr', [(2,72,.88,.92),(2.75,74,.69,.8),(3.3,76,.8,.87)])
    c.line('lead', [(4,77,2.53,.96)])
    c.line('pl', [(0,41,1.3,.93),(2,48,1.55,.82),(4,41,2.4,.95)])
    c.line('horn', [(4,(57,60),2.38,.81)])
    c.line('gl', [(1.25,81,1.37,.58),(3.3,84,.88,.61),(4,89,3.76,.73)])
    c.drum(4,.64)
    c.save(.078)


if __name__ == '__main__':
    battles()
    milestones()
