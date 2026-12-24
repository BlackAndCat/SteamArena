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
def read_resampled(path: Path) -> list[float]:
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
        raw = handle.readframes(min(frames, 3 * rate))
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


def write_stereo(path: Path, samples: list[float]) -> None:
    """写出统一格式的双声道 PCM，并保留足够的峰值余量。"""
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = array("h")
    # 直达声置中；两侧只在短反射的延时上错开，保留战场左右定位。
    for i, sample in enumerate(samples):
        for delay in (619, 881):
            reflection = samples[i-delay] * 0.075 * min(1, (len(samples)-1-i) / 1400) if i >= delay else 0
            pcm.append(round((sample + reflection) * 32767))
    if sys.byteorder != "little":
        pcm.byteswap()
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(2)
        handle.setsampwidth(2)
        handle.setframerate(RATE)
        handle.writeframes(bytes(pcm))


def make(name: str, layers: list[tuple[Path, float, float, float]], seconds: float, *, variant=0, decay=None) -> None:
    rendered = []
    for path, start, gain, length in layers:
        # start 是入场时间，不能拿它再裁掉素材开头（尤其是延迟的耳鸣与机构声）。
        samples = read_resampled(path)[:round(length * RATE)]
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


def main() -> None:
    # 发射声。巨炮用突击虎参考叠加耳鸣，旧炮改为臼炮，避免和巨炮共用一个低频轮廓。
    sturmtiger = source(PACK_A, "sfx/weapons/cannon/west_german/sturmtiger_fire_01.wav")
    tinnitus = source(PACK_A, "sfx/special_effects/tinnitus/tinnitus_explosion_1.wav")
    tinnitus_hi = source(PACK_A, "sfx/special_effects/tinnitus/tinnitus_hi_end_loop.wav")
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

    make("weapon-giant", [(sturmtiger, 0.0, 1.0, 1.68), (tinnitus, 0.31, 0.19, 1.7), (tinnitus_hi, 0.46, 0.065, 1.79)], 2.25, decay=0.32)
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
    make("hit-water", [(water_hit, 0, 0.94, 0.31), (water_body, 0.024, 0.44, 0.75), (splash, 0.018, 0.67, 0.65), (metal_deflect, 0, 0.18, 0.16)], 0.79, decay=2.2)
    suspension = source(PACK_A, "sfx/vehicles/german_suspension/ger_suspension_02.wav")
    make("hit-chassis", [(tiger_metal, 0, 0.55, 0.46), (suspension, 0.035, 1, 0.82), (ROOT / "audio/track-clank-1.wav", 0.085, 0.44, 0.16)], 0.86, decay=3)
    make("hit-cockpit", [(tiger_metal_2, 0.0, 0.72, 1.1), (metal_deflect, 0.0, 0.28, 0.8)], 1.1)
    make("hit-radiator", [(radiator_hit, 0.0, 0.85, 0.8), (shell_deflect, 0.0, 0.18, 0.7)], 0.9)
    make("hit-weapon", [(weapon_recoil, 0.0, 0.58, 0.8), (tiger_metal, 0.0, 0.42, 0.95)], 1.0)
    print(f"已生成 {len(list(OUT.glob('*.wav')))} 条战争参考重建音效：{OUT}")


if __name__ == "__main__":
    main()
