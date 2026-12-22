import math
import os
from pathlib import Path
import random
import shutil
import struct
import wave

ROOT = Path(__file__).resolve().parents[2]
OUT_UNITY = str(ROOT / "BadmintonPro3D_Unity" / "Assets" / "Audio")
OUT_WEB = str(ROOT / "docs" / "assets" / "audio")
os.makedirs(OUT_UNITY, exist_ok=True)
os.makedirs(OUT_WEB, exist_ok=True)
SR = 44100


def write_wav(name, samples):
    # Normalize softly without harsh digital clipping
    peak = max((abs(s) for s in samples), default=1.0)
    scale = 0.94 / max(peak, 1e-6) if peak > 0.94 else 1.0
    buf = bytearray()
    for s in samples:
        v = max(-32767, min(32767, int(s * scale * 32767)))
        buf += struct.pack("<h", v)
    p1 = os.path.join(OUT_UNITY, name)
    with wave.open(p1, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(buf)
    shutil.copy2(p1, os.path.join(OUT_WEB, name))
    print(f"Saved {name} ({len(samples)/SR:.2f}s)")


def biquad_bandpass(samples, freq, q):
    w0 = 2.0 * math.pi * freq / SR
    alpha = math.sin(w0) / (2.0 * q)
    b0 = alpha
    b1 = 0.0
    b2 = -alpha
    a0 = 1.0 + alpha
    a1 = -2.0 * math.cos(w0)
    a2 = 1.0 - alpha
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0
    out = [0.0] * len(samples)
    x1 = x2 = y1 = y2 = 0.0
    for i, x0 in enumerate(samples):
        y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        out[i] = y0
        x2, x1 = x1, x0
        y2, y1 = y1, y0
    return out


def biquad_lowpass(samples, freq, q=0.707):
    w0 = 2.0 * math.pi * freq / SR
    c = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * q)
    b0 = (1.0 - c) * 0.5
    b1 = 1.0 - c
    b2 = (1.0 - c) * 0.5
    a0 = 1.0 + alpha
    a1 = -2.0 * c
    a2 = 1.0 - alpha
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0
    out = [0.0] * len(samples)
    x1 = x2 = y1 = y2 = 0.0
    for i, x0 in enumerate(samples):
        y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        out[i] = y0
        x2, x1 = x1, x0
        y2, y1 = y1, y0
    return out


def add_indoor_hall_reverb(dry, wet=0.28, decay=0.45):
    """Realistic wooden-floor indoor badminton stadium early reflections + airy tail."""
    tail_n = int(SR * (0.45 + decay * 0.45))
    n = len(dry) + tail_n
    buf = dry + [0.0] * tail_n
    out = list(buf)

    # Multi-tap gymnasium wall/ceiling reflections (seconds, gain)
    taps = [
        (0.014, 0.34), (0.024, 0.28), (0.037, 0.23), (0.052, 0.19),
        (0.071, 0.16), (0.094, 0.13), (0.123, 0.10), (0.158, 0.075),
        (0.198, 0.055), (0.245, 0.040), (0.302, 0.028), (0.365, 0.018),
    ]
    rev = [0.0] * n
    for delay_s, g in taps:
        d = int(delay_s * SR)
        gain = g * wet * (0.65 + 0.55 * decay)
        for i in range(len(dry)):
            if i + d < n:
                rev[i + d] += dry[i] * gain

    # Warm hall absorption (high frequencies damp naturally off stadium rafters)
    rev = biquad_lowpass(rev, 3200.0, 0.7)
    for i in range(n):
        out[i] = out[i] + rev[i]
    return out


def make_pure_badminton_hit(
    name,
    seed,
    f0=820.0,
    punch_freq=250.0,
    punch_amp=0.55,
    crack_amp=1.0,
    ring_amp=0.95,
    ring_decay=55.0,
    whoosh_amp=0.18,
    reverb_wet=0.34,
    reverb_decay=0.55,
    drive_sat=1.55,
):
    """
    Physical modal model of a pro 29-lb strung badminton racket striking a goose-feather cork shuttle:
    1) Pre-impact racket swing air whoosh
    2) Sub-millisecond cork-on-string crisp crack transient
    3) Circular membrane Bessel string-bed modes (1.0, 1.59, 2.14, 2.65, 3.22) with tension pitch drop
    4) Carbon shaft/frame chest punch
    5) Indoor badminton sports hall acoustics (early reflections + warm hall tail)
    """
    rng = random.Random(seed)
    pre_s = 0.032 if whoosh_amp > 0.02 else 0.004
    pre_n = int(SR * pre_s)
    hit_n = int(SR * 0.24)
    total_n = pre_n + hit_n

    # 1) Pre-impact air whoosh
    raw_noise = [rng.uniform(-1.0, 1.0) for _ in range(total_n)]
    whoosh_filt = biquad_bandpass(raw_noise, 1150.0, 1.4)
    crack_hi = biquad_bandpass(raw_noise, 3400.0, 1.1)
    crack_mid = biquad_bandpass(raw_noise, 1750.0, 1.3)

    # Membrane Bessel ratios of a tensioned oval badminton string bed
    modes = [
        (1.00, 1.00, ring_decay * 0.95),
        (1.59, 0.76, ring_decay * 1.15),
        (2.14, 0.56, ring_decay * 1.40),
        (2.65, 0.38, ring_decay * 1.75),
        (3.22, 0.26, ring_decay * 2.15),
        (3.85, 0.16, ring_decay * 2.60),
    ]

    dry = [0.0] * total_n
    for i in range(total_n):
        s = 0.0
        # Rising swing whoosh peaking right at impact
        if whoosh_amp > 0.01 and i < pre_n + int(SR * 0.018):
            u = i / max(1, pre_n)
            w_env = (u * u) if u <= 1.0 else math.exp(-(u - 1.0) * 14.0)
            s += whoosh_filt[i] * w_env * whoosh_amp

        if i >= pre_n:
            t = (i - pre_n) / SR
            # Sharp 0.4ms attack ramp
            atk = min(1.0, t / 0.00045)

            # High-tension pitch-drop (cork deflects string bed ~12mm -> instantaneous higher tension!)
            pitch_bend = 1.0 + 0.16 * math.exp(-t * 190.0)

            # Modal string-bed "PANG / PING!"
            ring = 0.0
            for ratio, m_amp, m_dec in modes:
                ring += math.sin(2.0 * math.pi * f0 * ratio * pitch_bend * t) * math.exp(-t * m_dec) * m_amp

            # Carbon frame punch (gives real badminton smashes their chesty "POP!")
            punch = math.sin(2.0 * math.pi * punch_freq * (1.0 + 0.35 * math.exp(-t * 140.0)) * t) * math.exp(-t * 44.0) * punch_amp

            # Crisp cork-leather impact crack (2ms sharp impulse + 10ms feather snap)
            cork_crack = (
                crack_hi[i] * math.exp(-t * 280.0) * 1.35
                + crack_mid[i] * math.exp(-t * 125.0) * 0.95
            ) * crack_amp

            s += atk * (ring * 0.42 * ring_amp + punch + cork_crack)

        dry[i] = math.tanh(s * drive_sat) * 0.88

    wet_out = add_indoor_hall_reverb(dry, wet=reverb_wet, decay=reverb_decay)
    write_wav(name, wet_out)


def make_net_cord():
    rng = random.Random(71)
    n = int(SR * 0.26)
    noise = [rng.uniform(-1.0, 1.0) for _ in range(n)]
    tape = biquad_bandpass(noise, 1450.0, 1.8)
    dry = []
    for i in range(n):
        t = i / SR
        cord = math.sin(2.0 * math.pi * 165.0 * t) * math.exp(-t * 28.0) * 0.55
        flap = tape[i] * math.exp(-t * 52.0) * 1.4
        dry.append(math.tanh((cord + flap) * 1.3) * 0.78)
    write_wav("sfx_net_hit.wav", add_indoor_hall_reverb(dry, wet=0.22, decay=0.35))


def make_shoe_squeak():
    rng = random.Random(191)
    n = int(SR * 0.14)
    dry = []
    phase = 0.0
    for i in range(n):
        t = i / SR
        # Realistic rubber-on-PVC badminton mat chirp (two quick pitch inflections)
        f = 2850.0 + 520.0 * math.sin(t * 62.0) - 900.0 * (t / 0.14)
        phase += 2.0 * math.pi * f / SR
        env = math.sin(math.pi * t / 0.14) ** 1.3
        s = (math.sin(phase) * 0.65 + math.sin(phase * 2.01) * 0.22 + rng.uniform(-0.1, 0.1)) * env * 0.32
        dry.append(s)
    write_wav("sfx_shoe_squeak.wav", add_indoor_hall_reverb(dry, wet=0.25, decay=0.35))


def make_crowd_cheer():
    rng = random.Random(999)
    dur = 2.4
    n = int(SR * dur)
    raw = [rng.uniform(-1.0, 1.0) for _ in range(n)]
    bed = biquad_bandpass(raw, 780.0, 0.7)
    claps = biquad_bandpass(raw, 1950.0, 1.2)
    out = []
    for i in range(n):
        t = i / SR
        env = math.sin(math.pi * min(t / 0.35, 1.0)) * math.exp(-max(0.0, t - 0.65) * 1.25)
        burst = 1.0 if ((i + (i // 1900) * 317) % 1650) < 75 else 0.18
        out.append((bed[i] * 1.55 + claps[i] * burst * 0.65) * env * 0.72)
    write_wav("sfx_crowd_cheer.wav", out)


def make_crowd_ambient():
    rng = random.Random(333)
    dur = 6.0
    n = int(SR * dur)
    raw = [rng.uniform(-1.0, 1.0) for _ in range(n)]
    hum = biquad_lowpass(raw, 420.0, 0.6)
    write_wav("amb_arena_hum.wav", [s * 0.24 for s in hum])


def make_chime(name, freqs, dur):
    n = int(SR * dur)
    out = []
    for i in range(n):
        t = i / SR
        atk = min(1.0, t / 0.008)
        env = atk * math.exp(-t * (4.5 if dur > 0.2 else 22.0))
        s = sum(math.sin(2.0 * math.pi * f * t) * a for f, a in freqs) * env
        out.append(s * 0.55)
    write_wav(name, add_indoor_hall_reverb(out, wet=0.18, decay=0.3))


if __name__ == "__main__":
    # Thunderous Jump Smash — 30lb pro cannon PANG-CRACK + booming stadium hall echo!
    make_pure_badminton_hit(
        "sfx_jumpsmash.wav", seed=101, f0=860.0, punch_freq=225.0, punch_amp=0.82,
        crack_amp=1.35, ring_amp=1.18, ring_decay=42.0, whoosh_amp=0.28,
        reverb_wet=0.44, reverb_decay=0.72, drive_sat=1.85
    )
    # Standing Smash — crisp explosive POP-PANG!
    make_pure_badminton_hit(
        "sfx_smash.wav", seed=102, f0=830.0, punch_freq=255.0, punch_amp=0.68,
        crack_amp=1.18, ring_amp=1.05, ring_decay=48.0, whoosh_amp=0.20,
        reverb_wet=0.38, reverb_decay=0.60, drive_sat=1.65
    )
    # Fast Flat Drive — razor-sharp high-tension SNAP-PING!
    make_pure_badminton_hit(
        "sfx_drive.wav", seed=103, f0=915.0, punch_freq=310.0, punch_amp=0.44,
        crack_amp=1.08, ring_amp=1.02, ring_decay=58.0, whoosh_amp=0.14,
        reverb_wet=0.30, reverb_decay=0.48, drive_sat=1.45
    )
    # Deep Clear / Lift — resonant full-bed TOCK-PANG!
    make_pure_badminton_hit(
        "sfx_clear.wav", seed=104, f0=785.0, punch_freq=275.0, punch_amp=0.48,
        crack_amp=0.92, ring_amp=0.95, ring_decay=52.0, whoosh_amp=0.15,
        reverb_wet=0.34, reverb_decay=0.52, drive_sat=1.40
    )
    # Backhand Crisp Snap — tight wrist high-pitched PING!
    make_pure_badminton_hit(
        "sfx_backhand.wav", seed=105, f0=950.0, punch_freq=330.0, punch_amp=0.36,
        crack_amp=0.95, ring_amp=0.98, ring_decay=62.0, whoosh_amp=0.12,
        reverb_wet=0.30, reverb_decay=0.46, drive_sat=1.35
    )
    # Soft Drop / Net Hairpin — delicate nylon string TOCK-ping!
    make_pure_badminton_hit(
        "sfx_drop.wav", seed=106, f0=890.0, punch_freq=340.0, punch_amp=0.20,
        crack_amp=0.52, ring_amp=0.56, ring_decay=82.0, whoosh_amp=0.02,
        reverb_wet=0.20, reverb_decay=0.32, drive_sat=1.10
    )

    make_net_cord()
    make_shoe_squeak()
    make_crowd_cheer()
    make_crowd_ambient()
    make_chime("sfx_point_win.wav", [(659.25, 0.55), (987.77, 0.45), (1318.5, 0.25)], 0.36)
    make_chime("sfx_point_lose.wav", [(329.63, 0.60), (246.94, 0.45)], 0.34)
    make_chime("sfx_ui_click.wav", [(980.0, 0.65), (1470.0, 0.35)], 0.06)
