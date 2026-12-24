"""从本地战争参考库制作项目用的短音效样本。

只读取下方列出的 WAV。每条先检查总时长，达到 30 秒直接拒绝处理。
输出统一为 48 kHz、双声道、16 位 PCM，所有剪辑、混音、淡出和响度整理都在本地完成。
参考库位于 tools/out/，被 .gitignore 忽略。输出放在 audio/generated/war/，供试听台和游戏音效接线使用。
"""

from __future__ import annotations

import math
import sys
import wave
from array import array
from functools import lru_cache
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PACK_A = ROOT / "tools" / "out" / "war-sfx-pack" / "pack-a"
PACK_B = ROOT / "tools" / "out" / "war-sfx-pack" / "pack-b"
OUT = ROOT / "audio" / "generated" / "war"
RATE = 48_000
MAX_SECONDS = 30.0


def source(pack: Path, relative: str) -> Path:
    path = pack / relative
    if not path.is_file():
        raise FileNotFoundError(path)
    return path


@lru_cache(maxsize=64)
def read_resampled(path: Path, seconds: int = 3) -> list[float]:
    """先核对文件头；只取短音源的前段，折成单声道后统一采样率。"""
    with wave.open(str(path), "rb") as handle:
        channels = handle.getnchannels()
        sample_width = handle.getsampwidth()
        rate = handle.getframerate()
        frames = handle.getnframes()
        duration = frames / rate
        if not 0 < duration < MAX_SECONDS:
            raise ValueError(f"只处理短于30秒的有效音频：{path} ({duration:.2f}s)")
        if sample_width != 2 or handle.getcomptype() != "NONE" or channels not in (1, 2):
            raise ValueError(f"只接受单声道或双声道16位 PCM WAV：{path}")
        raw = handle.readframes(min(frames, seconds * rate))
    samples = array("h")
    samples.frombytes(raw)
    if sys.byteorder != "little":
        samples.byteswap()
    mono = [v / 32768 for v in samples] if channels == 1 else [
        (a + b) / 65536 for a, b in zip(samples[::2], samples[1::2])]
    return resample(mono, rate)


def resample(samples: list[float], source_rate: int, target_rate: int = RATE) -> list[float]:
    """用线性插值转换采样率，保持短音效的起音位置稳定。"""
    if source_rate == target_rate:
        return samples
    size = max(1, round(len(samples) * target_rate / source_rate))
    scale = (len(samples) - 1) / max(1, size - 1)
    result = []
    for index in range(size):
        position = index * scale
        left = min(len(samples) - 1, int(position))
        right = min(len(samples) - 1, left + 1)
        fraction = position - left
        result.append(samples[left] * (1 - fraction) + samples[right] * fraction)
    return result


def fade(samples: list[float], fade_in: float = 0.001, fade_out: float = 0.08) -> list[float]:
    result = samples[:]
    in_count = min(len(result), round(fade_in * RATE))
    out_count = min(len(result), round(fade_out * RATE))
    for index in range(in_count):
        result[index] *= index / max(1, in_count)
    for index in range(out_count):
        result[-out_count + index] *= 1 - (index + 1) / out_count
    return result


def mix(layers: list[tuple[list[float], float, float]], seconds: float, decay: float) -> list[float]:
    """把多条参考放到同一时间线上，layer 是采样、起始秒、增益。"""
    if not 0 < seconds < MAX_SECONDS:
        raise ValueError("混音必须短于30秒")
    result = [0.0] * round(seconds * RATE)
    for samples, start, gain in layers:
        offset = max(0, round(start * RATE))
        for index, sample in enumerate(samples):
            target = offset + index
            if target >= len(result):
                break
            result[target] += sample * gain
    # 突出前沿，缩短受击后的持续振铃。按最响的 40 ms 配平，同时保留峰值余量。
    result = fade([v * math.exp(-decay * max(0, i / RATE - 0.045)) for i, v in enumerate(result)])
    block = RATE // 25
    rms = max(math.sqrt(sum(v*v for v in result[i:i+block]) / block) for i in range(0, len(result), block))
    if not rms:
        raise ValueError("混音没有有效信号")
    gain = min(0.88 / max(map(abs, result)), 0.31 / rms)
    return [v * gain for v in result]


def write_pcm(path: Path, pcm: array) -> None:
    if len(pcm) % 2 or not 0 < len(pcm) <= 9 * 2 * RATE:
        raise ValueError(f"要求 9 秒以内双声道短片段：{path}")
    if not 0 < max(map(abs, pcm)) < 32767:
        raise ValueError(f"混音无声或削波：{path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    if sys.byteorder != "little":
        pcm.byteswap()
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(2)
        handle.setsampwidth(2)
        handle.setframerate(RATE)
        handle.writeframes(bytes(pcm))


def write_stereo(path: Path, samples: list[float]) -> None:
    """直达声置中，两侧短反射错开，保留战场左右定位。"""
    pcm = array("h")
    for i, sample in enumerate(samples):
        for delay in (619, 881):
            reflection = samples[i-delay] * 0.075 * min(1, (len(samples)-1-i) / 1400) if i >= delay else 0
            pcm.append(round((sample + reflection) * 32767))
    write_pcm(path, pcm)


def queen_blast(sturmtiger: Path) -> None:
    """两种独立炮口。起音、膛压和场地回波分时展开，0.9 秒后保留原双耳耳鸣。"""
    path = ROOT / "audio/trial-queen-blast-0.wav"
    with wave.open(str(path)) as handle:
        if (handle.getparams()[:3] != (2, 2, RATE) or handle.getcomptype() != "NONE"
                or handle.getnframes() != round(8.9 * RATE)):
            raise ValueError(f"需要 8.90 秒的女王巨炮独立开火轨：{path}")
        pcm = array("h", handle.readframes(handle.getnframes()))
    if sys.byteorder != "little":
        pcm.byteswap()
    explosions = PACK_A / "sfx/explosions"
    def attack(src, speed=1.0, cutoff=0):
        data = read_resampled(src)
        peak = max(map(abs, data))
        lead = next(i for i, v in enumerate(data) if abs(v) > 0.12 * peak)
        data = resample(data[max(0, lead-36):], round(RATE * speed))[:RATE]
        if cutoff:
            low, alpha = 0, 1 - math.exp(-math.tau * cutoff / RATE)
            for i, v in enumerate(data):
                low += (v - low) * alpha
                data[i] = low
        scale = 1 / max(map(abs, data))
        return [x * scale for x in data]

    gun = attack(sturmtiger)
    snap = attack(explosions / "grenade/crack_explode_01.wav", 1.08)
    blast = attack(explosions / "artillery/artillery_explosion_01.wav", 0.91)
    pressure = attack(explosions / "bigbang01.wav", 0.78, 165)
    body = attack(sturmtiger, 0.72, 530)
    for name, layers, decay in [
        ("giant", [(snap, 0, 1), (gun, 0.003, 1.22), (pressure, 0.011, 1.1),
                   (blast, 0.023, 1.07), (body, 0.073, 0.74)], 1.45),
        ("roll", [(gun, 0, 1), (blast, 0.007, 1.26), (body, 0.014, 1.25),
                  (pressure, 0.031, 1.36), (snap, 0.064, 0.44)], 0.73),
    ]:
        out = pcm[:]
        front = mix(layers, 0.9, decay)
        for i, v in enumerate(front):
            # 两侧墙面错开反射；只限制新增冲击的峰值，不对耳鸣做整体增益。
            blend = min(1, (len(front) - 1 - i) / (RATE * 0.21))
            # 序战压缩器前留余量，保住头几十毫秒，防止后续反射挤满总线。
            ceiling = 0.45 + 0.28 * math.exp(-14 * i / RATE)
            for ch, delay in enumerate((3947, 5479)):
                j = 2*i + ch
                echo = 0.39 * front[i-delay] if i >= delay else 0
                old = pcm[j] / 32768
                burst = ceiling * math.tanh(old * 1.02 + 1.84 * (v + echo))
                out[j] = round(32768 * (old + blend * (burst - old)))
        write_pcm(OUT / f"weapon-{name}-0.wav", out)


def ring(frequency: float, decay: float) -> list[float]:
    """敲击铜箍的非整数倍振动模态；高频先收，罐壁的低频余振稍长。"""
    result = [0.0] * round(0.7 * RATE)
    for ratio, level in [(1, 1), (1.024, 0.35), (2.68, 0.68), (4.83, 0.36), (7.54, 0.22)]:
        for i in range(len(result)):
            t = i / RATE
            result[i] += level * math.sin(math.tau * frequency * ratio * t) * math.exp(-t * decay * math.sqrt(ratio))
    return result


def make(name: str, layers: list[tuple[Path | list[float], float, float, float]], seconds: float, *, variant=0, decay=None) -> None:
    rendered = []
    for path, start, gain, length in layers:
        # start 是入场时间，不能拿它再裁掉素材开头（尤其是延迟的耳鸣与机构声）。
        samples = (read_resampled(path) if isinstance(path, Path) else path)[:round(length * RATE)]
        peak = max(map(abs, samples))
        if not peak:
            raise ValueError(f"空白声部：{path}")
        lead = next(i for i, v in enumerate(samples) if abs(v) > 0.06 * peak)
        samples = samples[max(0, lead - 72):]
        rendered.append((fade(samples), start, gain / peak))
    # 音频引擎把每个声音视为变体组，单变体也统一使用 0 号文件名。
    if decay is None:
        decay = 4.6 if name.startswith("hit-") else 1.25
    write_stereo(OUT / f"{name}-{variant}.wav", mix(rendered, seconds, decay))


def interface(game: Path, a: Path, brass: Path) -> None:
    """按钮、弹窗、实际交易和装车结果分别发声，短按不占用长余音。"""
    tick = a / "foley/weapons/mg42/mg42_mech_click_lav_13.wav"
    lever = a / "foley/_legacy/mg_reloads/pull_lever_01.wav"
    catch = a / "foley/weapons/vickers/vickers_click_lav_01.wav"
    mallet = a / "structure_building_sounds/building_wood_hammer/building_hammer_wood_01.wav"
    lock, slide, chain = (game / f"{k}-0.wav" for k in ["mechanism-lock", "mechanism-feed", "chain"])
    coin = game / "scrap-pickup-0.wav"
    for i in range(3):
        make("ui-click", [(tick, 0, 0.65, 0.05), (game / f"ui-click-{i}.wav", 0.008, 1, 0.08)],
             0.095, variant=i, decay=5)
    make("ui-switch", [(catch, 0, 1, 0.14), (tick, 0.047, 0.75, 0.05)], 0.15)
    make("ui-confirm", [(catch, 0, 0.8, 0.12), (lock, 0.041, 0.68, 0.21), (ring(584, 16), 0.052, 0.24, 0.22)], 0.29)
    make("ui-error", [(mallet, 0, 1, 0.13), (mallet, 0.089, 0.79, 0.16), (lever, 0, 0.38, 0.17)], 0.26)
    make("ui-open", [(lever, 0, 0.65, 0.26), (slide, 0.012, 0.89, 0.22), (tick, 0.16, 0.47, 0.05)], 0.27)
    make("ui-close", [(slide, 0, 0.52, 0.14), (mallet, 0.072, 1, 0.15)], 0.23)
    make("ui-pick", [(tick, 0, 1, 0.05), (chain, 0.009, 0.67, 0.13)], 0.15)
    make("ui-install", [(mallet, 0, 0.72, 0.23), (lock, 0.011, 1, 0.35), (catch, 0.094, 0.63, 0.17)], 0.38)
    make("ui-remove", [(lever, 0, 1, 0.34), (chain, 0.068, 0.6, 0.2)], 0.35)
    make("ui-move", [(slide, 0, 0.8, 0.18), (lock, 0.088, 0.72, 0.19)], 0.29)
    make("ui-pay", [(brass, 0, 0.84, 0.29), (coin, 0.038, 0.73, 0.35), (mallet, 0.12, 0.49, 0.18)], 0.4)
    make("ui-sell", [(catch, 0, 0.62, 0.19), (coin, 0.045, 0.86, 0.5), (brass, 0.143, 0.6, 0.4)], 0.56)
    make("ui-repair", [(mallet, 0, 0.97, 0.22), (chain, 0.041, 0.41, 0.16),
         (lock, 0.146, 1, 0.33), (ring(364, 12), 0.15, 0.46, 0.38)], 0.54)
    make("ui-reward", [(lever, 0, 0.66, 0.29), (brass, 0.067, 0.71, 0.51),
         (coin, 0.103, 0.83, 0.58), (ring(776, 8), 0.146, 0.39, 0.6)], 0.77, decay=0.62)
    cloth = a / "foley/construction/cloth_moves_02.wav"
    scrape = a / "structure_building_sounds/victory_point_capture/metal_scrape_01.wav"
    rivet = PACK_B / "sfx/destruction_buildings/sfx_construction_build_metal_rivets_play__1051139094.wav"
    thunk = game / "track-thunk-0.wav"
    # 纸面先掀再落，出战拉杆则有实心的止挡。用同一组小零件区分单件与整车的重量。
    paper = resample(read_resampled(cloth), 69120)
    make("ui-page", [(paper, 0, 1, .19), (paper[::-1], .045, .46, .21)], .26)
    make("ui-board", [(chain, 0, .52, .19), (scrape, .012, .45, .31), (mallet, .24, 1, .25),
                      (thunk, .25, .61, .35), (chain, .3, .25, .17)], .61, decay=.52)
    make("ui-lever", [(lever, 0, .72, .27), (catch, .061, .47, .1), (lock, .144, 1, .27),
                      (thunk, .15, .72, .34)], .5, decay=.53)
    make("ui-save", [(paper, 0, .51, .22), (mallet, .103, 1, .22), (tick, .124, .66, .1)], .34)
    make("ui-equip", [(chain, 0, .6, .21), (slide, .075, .65, .26), (thunk, .17, 1, .38),
                      (rivet, .23, .59, .27), (lock, .328, .86, .33)], .68, decay=.66)
    make("ui-upgrade", [(rivet, 0, .74, .2), (mallet, .132, .87, .29), (ring(392, 10), .14, .47, .29),
                        (lock, .274, .87, .35), (ring(587, 6), .28, .56, .65)], .94, decay=.54)
    make("ui-medal", [(brass, 0, .64, .22), (thunk, .035, .64, .27), (ring(523, 6), .041, .74, .68),
                      (ring(784, 7), .079, .33, .6)], .75, decay=.43)

    hiss = game / "steam-hiss-0.wav"
    fire = a / "destruction/fire"
    make("signal-focus", [(tick, 0, .72, .07), (catch, .034, 1, .1), (ring(925, 33), .036, .16, .11)], .16)
    make("signal-dry", [(hiss, 0, .64, .15), (hiss, .184, .84, .19), (ring(188, 9), .293, .31, .4),
                        (hiss, .31, .8, .47), (catch, .54, .7, .16)], .8, decay=.5)
    make("signal-flag", [(slide, 0, .46, .31), (a / "foley/construction/flag_raised_01.wav", .03, .8, .83),
                         (a / "foley/construction/flag_flaps_singles_01.wav", .31, 1, .71)], 1.05, decay=.62)
    make("signal-bell", [(mallet, 0, .36, .12), (ring(392, 4), .002, .57, .69),
                         (a / "ambiences/ambiences_ram/ambience_one_shots/amb_buoy_bell_01.wav", 0, 1, 1.65)], 1.68, decay=.89)
    make("signal-brace", [(scrape, 0, .51, .19), (thunk, .077, .88, .26), (lock, .128, 1, .3)], .44)
    wheel = read_resampled(game / "trial-slew-0.wav")
    make("signal-wheel", [(catch, 0, .57, .13), (wheel, 0, .66, .37),
                          (resample(wheel, 63500), .14, .88, .5), (hiss, .29, .36, .39)], .7)
    make("signal-extinguish", [(fire / "flames_single/fire_small_flame_01.wav", 0, 1, .48),
                               (hiss, .036, .62, .23), (catch, .097, .67, .16)], .5, decay=3)


def venues(game: Path, a: Path) -> None:
    """保留各地观众的立体声站位，错开跟声。环境单独用交叉淡化做循环。"""
    amb = a / "ambiences/ambiences_ram/ambience_one_shots"
    wind = amb / "amb_wind_gusts/foliage/wind_oneshot_foliage_2.wav"
    street = amb / "amb_wind_gusts/industrial/amb_industrial_oneshots_windgusts_howl_01.wav"
    crowd = game / "trial-crowd-alley-bed-0.wav"
    stands = game / "trial-stand-crowd-0.wav"
    motor = game / "trial-track-idle-0.wav"
    # 场地、破件跟声、胜利跟声、环境主体、远景、远景相对音量。
    for scene, react, win, base, far, level in [
        ("rural", "alley-laugh", "alley-clap", wind, amb / "water_lapping_01.wav", 0.24),
        ("alley", "alley-gasp", "alley-call", crowd, street, 0.37),
        ("suburb", "alley-intake", "qual-reply", motor, crowd, 0.44),
        ("qual", "gasp", "qual-wave", stands, street, 0.21),
    ]:
        for kind, reply in [("react", react), ("win", win)]:
            path = game / f"trial-venue-{scene}-{kind}-0.wav"
            with wave.open(str(path)) as w:
                if w.getparams()[:3] != (2, 2, RATE) or not 0 < w.getnframes() <= 5 * RATE:
                    raise ValueError(path)
                stereo = array("h", w.readframes(w.getnframes()))
            if sys.byteorder != "little":
                stereo.byteswap()
            delay = round((0.48 if kind == "win" else 0.19) * RATE)
            reply = fade(read_resampled(game / f"trial-crowd-{reply}-0.wav")[:len(stereo)//2-delay], 0.04, 0.38)
            ratio = 0.32 * max(map(abs, stereo)) / max(map(abs, reply))
            for i, x in enumerate(reply):
                for ch, gain in enumerate((1, 0.48) if kind == "react" else (0.53, 1)):
                    j = 2*(delay+i)+ch
                    stereo[j] = round(0.73 * (stereo[j] + x * gain * ratio))
            write_pcm(OUT / f"voice-{scene}.{kind}-0.wav", stereo)

        ambience(scene, [(base, 1), (far, level)])
    fire = a / "destruction/fire"
    ambience("garage", [(fire / "gas_fires/fire_gas_sustained_dul_loop_01.wav", .64),
                         (fire / "smoke/smoke_smouldering_loop_01.wav", .84), (motor, .23)])
    ambience("yard", [(wind, .94), (crowd, .44), (street, .24)])


def ambience(scene, layers):
    length, overlap = 8 * RATE, RATE
    bed = [0.0] * (length + overlap)
    for src, gain in layers:
        data = read_resampled(src, 9)
        scale = gain / max(map(abs, data))
        # 短底声自交叠，最后一秒再折回起点。左右各取不同的时间位置。
        step = len(data) - overlap
        if step < overlap:
            raise ValueError(src)
        for start in range(0, len(bed), step):
            for i in range(min(len(data), len(bed)-start)):
                weight = min(1, (len(data)-1-i)/overlap, i/overlap if start else 1)
                bed[start+i] += data[i] * weight * scale
    for i in range(overlap):
        bed[i] += (bed[length+i]-bed[i]) * (1-i/overlap)
    if scene == "garage":
        strike = ring(338, 8)
        hammer = read_resampled(PACK_A / "sfx/structure_building_sounds/building_wood_hammer/building_hammer_wood_01.wav")
        peak = max(map(abs, hammer))
        for at, volume in [(1.41, .27), (1.89, .18), (5.66, .21)]:
            for i, v in enumerate(strike):
                knock = hammer[i]/peak if i < len(hammer) else 0
                bed[round(at*RATE)+i] += (v*.37 + knock) * volume
    peak = max(map(abs, bed[:length]))
    pcm = array("h")
    for i in range(length):
        for delay in (0, 13817):
            pcm.append(round(20800 * (bed[i]*0.75 + bed[(i+delay) % length]*0.25) / peak))
    write_pcm(OUT / f"amb-{scene}-0.wav", pcm)


def main() -> None:
    # 巨炮使用项目原版耳鸣，旧炮改为臼炮。
    sturmtiger = source(PACK_A, "sfx/weapons/cannon/west_german/sturmtiger_fire_01.wav")
    avre_body = source(PACK_A, "sfx/weapons/cannon/british/avre_mortar_fire_body.wav")
    avre_crack = source(PACK_A, "sfx/weapons/cannon/british/avre_mortar_fire_crack.wav")
    avre_mech = source(PACK_A, "sfx/weapons/cannon/british/avre_mortar_fire_mech.wav")
    tiger_88 = source(PACK_A, "sfx/weapons/cannon/german/sfx_tiger_88mm_fire_f1_01.wav")
    fire_57_body = source(PACK_A, "sfx/weapons/cannon/aef/sfx_aef_57mm_at_gun_fire_body_v3_01.wav")
    fire_57_round = source(PACK_A, "sfx/weapons/cannon/aef/57mm_ap_round_fire_01.wav")
    fire_40 = source(PACK_A, "sfx/weapons/cannon/british/40mm_bofors_fire_01.wav")
    fire_20 = source(PACK_A, "sfx/weapons/cannon/british/polsen_20mm_fire_01.wav")
    fire_20_ring = source(PACK_A, "sfx/weapons/cannon/british/polsen_20mm_fire_01_ringout.wav")
    fire_mg = source(PACK_A, "sfx/weapons/british/vickers_mg/uk_vickers_fire_01.wav")

    queen_blast(sturmtiger)
    make("weapon-mortar", [(avre_body, 0.0, 0.9, 1.2), (avre_mech, 0.0, 0.28, 0.7), (avre_crack, 0.0, 0.72, 1.0)], 1.4)
    make("weapon-heavy", [(tiger_88, 0.0, 1.0, 1.5)], 1.5)
    make("weapon-medium", [(fire_57_body, 0.0, 0.88, 1.25), (fire_57_round, 0.0, 0.42, 0.9)], 1.25)
    # 小炮单独使用 40mm Bofors，和 57mm 中炮拉开口径与音色差异。
    make("weapon-small", [(fire_40, 0.0, 1.0, 1.2)], 1.25)
    for i in range(3):
        def take(path):
            return path.with_name(path.name.replace("_01", f"_{i+1:02d}"))
        make("weapon-autocannon", [(take(fire_20), 0, 0.92, 0.62), (fire_20_ring, 0.016, 0.21, 0.68)], 0.70, variant=i, decay=3.4)
        make("weapon-machine-gun", [(take(fire_mg), 0, 1, 0.36)], 0.36, variant=i, decay=4)

    # 喷射声按持续武器的触发间隔收尾；布雷和鱼叉保留独立的机械动作。
    flame = source(PACK_B, "sfx/weapons/play_flamethrower_fire__1035751808.wav")
    steam = source(PACK_A, "sfx/vehicles/vehicle_surface_loops/tank_submerge_sounds/tank_submerge_steam_v2.wav")
    splash = source(PACK_A, "sfx/destruction/water/water_splash_small_01.wav")
    spring = source(PACK_A, "sfx/weapons/british/piat_at_gun/piat_fire_01.wav")
    drop = source(PACK_A, "sfx/weapons/heli_mines/heli_mine_drop_03.wav")
    hiss = ROOT / "audio/steam-hiss-0.wav"
    lock = ROOT / "audio/mechanism-lock-0.wav"
    make("weapon-flame", [(flame, 0, 1, 0.35), (hiss, 0.015, 0.16, 0.29)], 0.35)
    make("weapon-steam", [(steam, 0, 0.62, 0.36), (hiss, 0, 0.75, 0.31)], 0.36)
    make("weapon-water", [(hiss, 0, 0.48, 0.41), (splash, 0.025, 1, 0.68)], 0.72)
    make("weapon-harpoon", [(spring, 0, 0.77, 0.52), (ROOT / "audio/chain-0.wav", 0.06, 0.64, 0.21)], 0.54)
    make("weapon-rack", [(avre_body, 0, 0.62, 0.8), (spring, 0.023, 0.77, 0.59), (lock, 0.14, 0.42, 0.4)], 0.81)
    make("weapon-mine", [(lock, 0, 0.52, 0.36), (drop, 0.072, 1, 0.61)], 0.69)

    # 受击声。每条只表达一种物理材质，避免所有模块都落到同一个钢板敲击声。
    tiger_metal = source(PACK_A, "sfx/impacts/tiger/tigerimpactmetal/tigerhitmetal01.wav")
    tiger_metal_2 = source(PACK_A, "sfx/impacts/tiger/tigerimpactmetal/tigerhitmetal02.wav")
    shell_armor = source(PACK_A, "sfx/impacts/shell_impact_armor/shell_impact_armor_01.wav")
    shell_deflect = source(PACK_A, "sfx/impacts/shell_deflect_armor/shell_deflect_armor_01.wav")
    metal_deflect = source(PACK_A, "sfx/bullet_deflects/large/metal/metaldeflect50cal01.wav")
    water_hit = source(PACK_A, "sfx/bullethits/water/bullet_hit_water_01.wav")
    water_body = source(PACK_B, "sfx/vehicles/sfx_vehicle_fx_water_large__110127728.wav")
    pressure_hit = source(PACK_B, "sfx/vehicles/sfx_destruction_fuel_tank_play__1010380964.wav")
    radiator_hit = source(PACK_A, "sfx/bullet_deflects/large/metal/metaldeflect50cal02.wav")
    weapon_recoil = source(PACK_A, "sfx/foley/weapons/_common/british/polsen_20mm_cannon_recoil_v6.wav")

    make("hit-plate-small", [(shell_deflect, 0.0, 0.88, 0.8), (radiator_hit, 0.0, 0.18, 0.45)], 0.9)
    make("hit-plate-large", [(tiger_metal, 0.0, 0.86, 1.25), (shell_armor, 0.0, 0.34, 0.95)], 1.25)
    make("hit-armor-light", [(metal_deflect, 0.0, 0.78, 0.9), (shell_deflect, 0.0, 0.32, 0.8)], 1.0)
    make("hit-armor-heavy", [(shell_armor, 0.0, 0.92, 1.15), (tiger_metal_2, 0.03, 0.48, 1.2)], 1.3)
    make("hit-pressure", [(pressure_hit, 0, 0.82, 1.1), (tiger_metal_2, 0, 0.4, 0.53), (hiss, 0.067, 0.38, 0.72)], 1.1, decay=2.75)
    bottle = source(PACK_A, "sfx/foley/_xp1/crates/foley_bottle_on_table.wav")
    brass = source(PACK_A, "sfx/foley/_legacy/shellcasings/kark98_shellcasing/kark98shellcasefall01.wav")
    # 未破只响玻璃壁、铜箍和内部水击；碎玻璃与大量水流只给真正的破裂事件。
    for i in range(2):
        make("hit-glass", [(bottle, 0, 1, 0.14), (ring(497-i*28, 9), 0.004, 0.56, 0.52),
             (brass, 0.013, 0.36, 0.26), (water_hit, 0.028+i*0.009, 0.49, 0.29)], 0.55, variant=i, decay=1.7)
        make("hit-water", [(ring(248-i*13, 7), 0, 0.66, 0.67), (brass, 0.004, 0.49, 0.32),
             (bottle, 0.012, 0.54, 0.14), (water_hit, 0.019, 0.68, 0.31),
             (water_body, 0.035+i*0.016, 0.46, 0.62)], 0.72, variant=i, decay=1.8)
    suspension = source(PACK_A, "sfx/vehicles/german_suspension/ger_suspension_02.wav")
    make("hit-chassis", [(tiger_metal, 0, 0.55, 0.46), (suspension, 0.035, 1, 0.82), (ROOT / "audio/track-clank-1.wav", 0.085, 0.44, 0.16)], 0.86, decay=3)
    make("hit-cockpit", [(tiger_metal_2, 0.0, 0.72, 1.1), (metal_deflect, 0.0, 0.28, 0.8)], 1.1)
    make("hit-radiator", [(radiator_hit, 0.0, 0.85, 0.8), (shell_deflect, 0.0, 0.18, 0.7)], 0.9)
    make("hit-weapon", [(weapon_recoil, 0.0, 0.58, 0.8), (tiger_metal, 0.0, 0.42, 0.95)], 1.0)

    # 受力动作共用的实录层。每种破坏、弹道和碰撞各取两组不同的起音或散件录音。
    a, b, game = PACK_A / "sfx", PACK_B / "sfx", ROOT / "audio"
    parts = b / "destruction_buildings"
    grind = a / "vehicles/turret_jammed/metal_gear_grinds_01.wav"
    scrape = a / "structure_building_sounds/victory_point_capture/metal_scrape_01.wav"
    blade = a / "vehicles/vehicle_surface_loops/bulldozer_blade_push/bulldozer_blade_scrapes.wav"
    tear = game / "impact-tear-0.wav"
    thud = game / "ram-thud-0.wav"
    punch = game / "impact-punch-0.wav"
    chain = game / "chain-0.wav"
    spring_hit = game / "track-thunk-0.wav"
    split = game / "trial-steel-split-0.wav"
    crack = a / "explosions/grenade/crack_explode_01.wav"
    eject = a / "foley/weapons/_common/cannon/cannon_shell_eject_v2_01.wav"
    for i in range(2):
        suffix = f"0{i+1}.wav"
        def pair(name, seconds, *layers, decay=1.5):
            make(name, list(layers), seconds, variant=i, decay=decay)

        large = a / f"collisions/metal/large/global_hit_metal_large_{suffix}"
        medium = a / f"collisions/metal/medium/global_hit_metal_med_{suffix}"
        small = a / f"collisions/metal/small/global_hit_metal_small_{suffix}"
        crash = a / f"destruction/building_destruction/collapses/metal/large/x_x_metal_crash_{suffix}"
        glass = a / f"destruction/glass/glassshatter{suffix}"
        chips = parts / f"sfx_destruction_glass_shatter__{[28670262,466276215][i]}.wav"
        rivets = parts / f"sfx_construction_build_metal_rivets_play__{[1051139094,227244992][i]}.wav"
        sheet = parts / f"sfx_construction_build_metal_sheet_play__{[39960003,707822464][i]}.wav"
        drop_metal = parts / f"sfx_construction_build_metal_large_drop_play__{[698895519,72213498][i]}.wav"
        water = a / f"destruction/water/water_splash_big_{suffix}"
        dirt = a / f"foley/_xp1/impacts/foley_dirt_impact_{suffix}"
        shell = a / f"impacts/he_shell_impacts/he_shell_impacts_{suffix}"
        deflect = a / f"impacts/shell_deflect_armor/shell_deflect_armor_{suffix}"
        incoming = b / f"weapons/sfx_incoming_artillery_240mm_offmap_start__{[14315542,642408653][i]}.wav"
        mortar = b / f"weapons/sfx_incoming_mortar_start__{[1071612878,165800820][i]}.wav"
        soil = a / f"explosions/explosion_material/explosion_dirt_stereo_{i+1}.wav"
        copper = ring(320 + i*32, 6)

        # 破坏：先断裂，随后松脱。锅炉真正殉爆时才另发爆炸声。
        pair("break-plate", 0.74, (small, 0, 0.7, 0.3), (tear, 0.014, 0.61, 0.41), (rivets, 0.16, 0.59, 0.35))
        pair("break-armor", 1.39, (split, 0, 0.9, 0.32), (sheet, 0.024, 1, 0.9), (drop_metal, 0.24, 0.65, 1.1))
        pair("break-pressure", 1.61, (large, 0, 0.72, 0.39), (tear, 0.015, 0.67, 0.54),
             (hiss, 0.061, 0.8, 0.76), (steam, 0.16, 0.54, 1.38), decay=0.8)
        pair("break-water", 1.43, (bottle, 0, 0.51, 0.13), (glass, 0.008, 1, 0.85), (copper, 0.016, 0.67, 0.65),
             (water, 0.05, 1, 1.35), (chips, 0.13, 0.39, 0.65), (brass, 0.29, 0.36, 0.7), decay=0.67)
        pair("break-cockpit", 1.24, (medium, 0, 0.85, 0.55), (chips, 0.026, 0.8, 0.7), (crash, 0.11, 0.49, 1.07))
        pair("break-radiator", 0.83, (small, 0, 0.74, 0.32), (grind, 0.018, 0.66, 0.4), (rivets, 0.09, 0.68, 0.36), (hiss, 0.11, 0.49, 0.68))
        pair("break-track", 1.24, (large, 0, 0.76, 0.36), (chain, 0.035, 0.84, 0.2),
             (medium, 0.14, 0.8, 0.4), (chain, 0.24, 0.51, 0.2), (drop_metal, 0.33, 0.88, 0.89), decay=0.94)
        pair("break-leg", 1.23, (punch, 0, 0.84, 0.35), (grind, 0.044, 0.78, 0.53), (large, 0.18, 0.89, 1), (hiss, 0.25, 0.32, 0.7))
        pair("break-weapon", 1.12, (weapon_recoil, 0, 0.9, 0.41), (tear, 0.02, 0.69, 0.54),
             (eject, 0.092, 0.59, 0.45), (drop_metal, 0.21, 0.85, 0.87))
        pair("break-gear", 0.82, (grind, 0, 0.88, 0.51), (small, 0.018, 0.74, 0.53), (brass, 0.1, 0.51, 0.69))

        # 飞越声没有落点爆炸；擦过、跳弹和击穿分别由不同战斗事实触发。
        pair("flight-pass", 0.34, (incoming, 0, 1, 0.33), (hiss, 0.04, 0.44, 0.19), decay=2.1)
        pair("flight-heavy", 0.58, (incoming, 0, 1, 0.58), (steam, 0.036, 0.34, 0.43), decay=0.35)
        pair("flight-drop", 0.74, (mortar, 0, 1, 0.74), (incoming, 0.14, 0.23, 0.52), decay=0.4)
        pair("flight-glance", 0.71, (deflect, 0, 0.75, 0.67), (metal_deflect, 0.02, 0.6, 0.57), decay=2.3)
        pair("flight-pierce", 0.59, (split, 0, 0.81, 0.32), (sheet, 0.009, 0.94, 0.52), (small, 0.06, 0.35, 0.38))
        pair("flight-dirt", 0.87, (dirt, 0, 0.93, 0.5), (shell, 0.014, 0.54, 0.82))
        pair("flight-crater", 1.66, (shell, 0, 1, 1.21), (soil, 0.034, 0.86, 1.61), (dirt, 0.22, 0.49, 0.53), decay=0.9)

        # 撞车与近战：铲斗拖擦、撞角撕开、冲锤在撞击之后才排气。
        pair("ram-body", 0.92, (thud, 0, 1, 0.34), (large, 0.008, 0.77, 0.88), (suspension, 0.088, 0.47, 0.78))
        pair("ram-bucket", 0.93, (sheet, 0, 0.94, 0.74), (thud, 0, 0.7, 0.33), (blade, 0.046, 0.79, 0.86))
        pair("ram-spike", 0.74, (punch, 0, 0.8, 0.43), (tear, 0.007, 1, 0.67), (medium, 0.07, 0.54, 0.57))
        pair("ram-hydraulic", 1.11, (large, 0, 0.98, 0.69), (punch, 0.04, 0.84, 0.43), (grind, 0.12, 0.5, 0.51), (steam, 0.16, 0.72, 0.89))
        pair("ram-piston", 0.82, (lock, 0, 0.6, 0.26), (punch, 0.012, 1, 0.42), (medium, 0.02, 0.69, 0.45), (hiss, 0.054, 0.76, 0.71))

    # 单变体固定选择具体录音，独立于上面的变体数量与遍历顺序。
    rivets = parts / "sfx_construction_build_metal_rivets_play__227244992.wav"
    drop_metal = parts / "sfx_construction_build_metal_large_drop_play__72213498.wav"
    small = a / "collisions/metal/small/global_hit_metal_small_02.wav"
    large = a / "collisions/metal/large/global_hit_metal_large_02.wav"
    crash = a / "destruction/building_destruction/collapses/metal/large/x_x_metal_crash_02.wav"
    soil = a / "explosions/explosion_material/explosion_dirt_stereo_2.wav"
    dirt = a / "foley/_xp1/impacts/foley_dirt_impact_02.wav"
    # 短机构声按实际动作分拍，不把整次装填或行驶烘成一条长录音。
    make("load-eject", [(eject, 0, 1, 0.55), (brass, 0.17, 0.51, 0.5)], 0.69)
    make("load-open", [(game / "trial-open-0.wav", 0, 0.74, 0.72), (grind, 0.023, 0.56, 0.41)], 0.73)
    make("load-feed", [(game / "mechanism-feed-0.wav", 0, 0.87, 0.38), (scrape, 0.033, 0.52, 0.36)], 0.43)
    make("load-lock", [(lock, 0, 0.95, 0.4), (rivets, 0.038, 0.48, 0.32)], 0.42)
    make("load-slew", [(game / "trial-slew-0.wav", 0, 0.8, 0.47), (grind, 0, 0.37, 0.32)], 0.49)
    make("load-seat", [(game / "trial-seat-0.wav", 0, 0.87, 0.68), (hiss, 0.055, 0.37, 0.49)], 0.7)
    shift = a / "vehicles/t-34/t_34_gear_grinds/shift_1.wav"
    brake = a / "vehicles/t-34/tank_braking_squeals/tank_brake_squeals_01.wav"
    stop_motor = a / "vehicles/aef_diesel_engine/aef_diesel_tank_stops_01.wav"
    make("drive-track", [(spring_hit, 0, 0.86, 0.19), (chain, 0.02, 0.45, 0.17)], 0.21)
    make("drive-load", [(shift, 0, 0.9, 0.64), (suspension, 0.034, 0.61, 0.42)], 0.66)
    make("drive-brake", [(brake, 0, 0.67, 0.61), (suspension, 0.068, 0.72, 0.55)], 0.66)
    make("drive-quad", [(spring_hit, 0, 0.87, 0.17), (rivets, 0.018, 0.48, 0.16), (spring_hit, 0.074, 0.58, 0.16)], 0.26)
    make("power-boil", [(water_body, 0, 0.7, 0.72), (steam, 0, 0.68, 0.91), (water_hit, 0.16, 0.28, 0.25)], 0.92)
    make("power-vent", [(lock, 0, 0.49, 0.24), (hiss, 0.012, 1, 0.76), (steam, 0.082, 0.74, 1.22)], 1.32, decay=0.67)
    make("power-cool", [(water_hit, 0, 0.62, 0.29), (splash, 0.02, 0.58, 0.43), (hiss, 0.05, 0.86, 0.62)], 0.68)
    make("power-hot", [(steam, 0, 0.76, 0.9), (grind, 0.052, 0.36, 0.36), (hiss, 0.17, 0.8, 0.74)], 0.94)
    make("power-stall", [(stop_motor, 0, 0.88, 1.17), (shift, 0.16, 0.64, 0.76), (hiss, 0.42, 0.51, 0.7)], 1.21, decay=0.79)
    make("wreck-blast", [(crack, 0, 0.82, 1.35), (game / "boom-big-0.wav", 0.024, 0.9, 1.65), (crash, 0.14, 0.4, 1.41)], 1.71, decay=0.83)
    make("wreck-collapse", [(crash, 0, 0.92, 1.92), (tear, 0.07, 0.77, 0.94), (suspension, 0.25, 0.46, 0.83)], 1.94, decay=0.72)
    make("wreck-fall", [(game / "impact-fall-0.wav", 0, 0.9, 0.86), (drop_metal, 0.016, 0.73, 0.97)], 1)
    make("wreck-debris", [(small, 0, 0.65, 0.53), (brass, 0.059, 0.72, 0.7), (rivets, 0.21, 0.51, 0.35)], 0.79)
    make("wreck-topple", [(large, 0, 0.9, 1.08), (blade, 0.06, 0.67, 0.94), (crash, 0.18, 0.62, 1.15)], 1.37)
    interface(game, a, brass)
    venues(game, a)
    print(f"已生成战斗、界面、人声与环境短音效：{OUT}")


if __name__ == "__main__":
    main()
