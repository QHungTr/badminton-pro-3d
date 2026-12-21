import math
import os
import random
import struct
import wave

OUT_AUDIO = r"d:\Linh tinh\BadmintonPro3D\BadmintonPro3D_Unity\Assets\Audio"
os.makedirs(OUT_AUDIO, exist_ok=True)
SR = 44100

def write_wav(name, samples):
    path = os.path.join(OUT_AUDIO, name)
    with wave.open(path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        buf = bytearray()
        for s in samples:
            v = max(-32767, min(32767, int(s * 32000)))
            buf += struct.pack("<h", v)
        wf.writeframes(buf)
    print("Saved", name)

def make_racket_hit(name, dur, freq_body, freq_snap, snap_amp, body_amp):
    rng = random.Random(hash(name))
    n = int(SR * dur)
    out = []
    for i in range(n):
        t = i / SR
        # Sharp crisp string-bed transient + hollow carbon/cork resonance
        body = math.sin(2 * math.pi * freq_body * t * (1.0 + 0.3 * math.exp(-t * 80))) * math.exp(-t * 36) * body_amp
        snap = math.sin(2 * math.pi * freq_snap * t) * math.exp(-t * 95) * snap_amp
        noise = (rng.uniform(-1, 1)) * math.exp(-t * 75) * 0.45
        out.append(math.tanh((body + snap + noise) * 1.4) * 0.9)
    write_wav(name, out)

def make_net_cord():
    rng = random.Random(7)
    n = int(SR * 0.28)
    out = []
    for i in range(n):
        t = i / SR
        thud = math.sin(2 * math.pi * 135 * t) * math.exp(-t * 24) * 0.65
        buzz = (rng.uniform(-1, 1)) * math.exp(-t * 35) * 0.3
        out.append((thud + buzz) * 0.85)
    write_wav("sfx_net_hit.wav", out)

def make_shoe_squeak():
    rng = random.Random(19)
    n = int(SR * 0.16)
    out = []
    for i in range(n):
        t = i / SR
        f = 2400 + 650 * math.sin(t * 45)
        env = math.sin(math.pi * t / 0.16) ** 1.5
        s = (math.sin(2 * math.pi * f * t) * 0.6 + rng.uniform(-0.15, 0.15)) * env * 0.38
        out.append(s)
    write_wav("sfx_shoe_squeak.wav", out)

def make_crowd_cheer():
    rng = random.Random(99)
    dur = 2.6
    n = int(SR * dur)
    out = []
    # Filtered noise swell + subtle clap bursts
    lp = 0.0
    for i in range(n):
        t = i / SR
        env = math.sin(math.pi * min(t / 0.4, 1.0)) * math.exp(-max(0.0, t - 0.8) * 1.1)
        raw = rng.uniform(-1, 1)
        lp = lp * 0.82 + raw * 0.18
        clap = (1.0 if (i % 2800) < 90 else 0.25) * rng.uniform(-0.5, 0.5)
        out.append((lp * 1.8 + clap * 0.35) * env * 0.65)
    write_wav("sfx_crowd_cheer.wav", out)

def make_whistle_or_chime(name, f1, f2, dur):
    n = int(SR * dur)
    out = []
    for i in range(n):
        t = i / SR
        env = min(1.0, t / 0.015) * math.exp(-t * 5.5)
        s = (math.sin(2 * math.pi * f1 * t) * 0.6 + math.sin(2 * math.pi * f2 * t) * 0.4) * env * 0.6
        out.append(s)
    write_wav(name, out)

def make_crowd_ambient():
    rng = random.Random(33)
    dur = 6.0
    n = int(SR * dur)
    out = []
    lp = 0.0
    for i in range(n):
        raw = rng.uniform(-1, 1)
        lp = lp * 0.94 + raw * 0.06
        out.append(lp * 0.32)
    write_wav("amb_arena_hum.wav", out)

if __name__ == "__main__":
    make_racket_hit("sfx_smash.wav", 0.30, 290, 1450, 0.85, 0.95)
    make_racket_hit("sfx_clear.wav", 0.24, 340, 1180, 0.65, 0.80)
    make_racket_hit("sfx_drop.wav",  0.16, 420, 920,  0.35, 0.45)
    make_net_cord()
    make_shoe_squeak()
    make_crowd_cheer()
    make_crowd_ambient()
    make_whistle_or_chime("sfx_point_win.wav", 660, 990, 0.45)
    make_whistle_or_chime("sfx_point_lose.wav", 330, 247, 0.45)
    make_whistle_or_chime("sfx_ui_click.wav", 880, 1320, 0.08)
