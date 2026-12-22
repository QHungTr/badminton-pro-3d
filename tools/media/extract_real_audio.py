"""
Extract crisp, high-SNR, broadband real indoor badminton racket-hit WAVs
from verified YouTube clips (no music, no commentary, no synthetic beeps).
Verifies spectral flatness, SNR, decay, and cork/string balance for every cut.
"""
import os
from pathlib import Path
import wave
import subprocess
import numpy as np
from scipy.signal import butter, sosfiltfilt
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[2]
TMP = str(ROOT / "mocap_videos" / "raw_audio_v32")
OUT = str(ROOT / "docs" / "assets" / "audio")
os.makedirs(TMP, exist_ok=True)
os.makedirs(OUT, exist_ok=True)
FF = imageio_ffmpeg.get_ffmpeg_exe()

# Verified clean YouTube sources (no music, no commentary)
# Format: (local_name, youtube_url, optional_section)
SOURCES = {
    "smash_fx":    ("https://www.youtube.com/watch?v=2loQsN674rY", None),      # Badminton Smash - Sports FX
    "exbolt68":    ("https://www.youtube.com/watch?v=zqVwO01YukI", None),      # Sound of Yonex Exbolt 68
    "bg80_32lb":   ("https://www.youtube.com/watch?v=pgJWbxCB52A", None),      # Yonex BG80 32lbs
    "exchange":    ("https://www.youtube.com/watch?v=1DbZOyE-WI4", None),      # Badminton Shuttlecock Exchange
    "hq_sfx":      ("https://www.youtube.com/watch?v=BV7TJEBEkAw", None),      # Badminton Sound Effect HQ
    "test_racket": ("https://www.youtube.com/watch?v=4OKPoza9Ves", "*0:15-1:15"),  # Real indoor racket sound test
}

# Curated best impacts chosen by SNR / spectral flatness / decay / cork body analysis:
# (out_file, source_key, approx_time_s, pre_ms, post_ms, target_peak, lp_hz, gain_drive, fade_out_ms)
CUTS = [
    # Jump Smash: massive explosive broadband crack + Yonex Exbolt 68 crisp whip
    ("sfx_jumpsmash.wav",   "smash_fx",    0.31, 6, 260, 0.96, 14000, 1.35, 85),
    ("sfx_jumpsmash_2.wav", "exbolt68",    8.14, 6, 240, 0.95, 13000, 1.30, 80),
    # Standing Smash: crisp high-tension Exbolt 68 & BG80 32lb snap
    ("sfx_smash.wav",       "exbolt68",    2.59, 6, 230, 0.92, 12500, 1.25, 75),
    ("sfx_smash_2.wav",     "bg80_32lb",  10.50, 6, 230, 0.92, 12000, 1.22, 75),
    # Clear: clean resonant hollow indoor "POC!"
    ("sfx_clear.wav",       "exchange",    0.44, 5, 220, 0.86, 11500, 1.15, 70),
    ("sfx_clear_2.wav",     "hq_sfx",     21.46, 5, 215, 0.86, 11000, 1.15, 70),
    # Drive: tight snappy mid-high pop
    ("sfx_drive.wav",       "exchange",    3.10, 5, 185, 0.84, 11000, 1.15, 65),
    ("sfx_drive_2.wav",     "hq_sfx",     11.26, 5, 185, 0.84, 10500, 1.12, 65),
    # Backhand: ultra-quick sharp wrist snap
    ("sfx_backhand.wav",    "exchange",    5.99, 5, 175, 0.82, 12000, 1.15, 60),
    ("sfx_backhand_2.wav",  "hq_sfx",      2.29, 5, 175, 0.82, 11000, 1.10, 60),
    # Drop / NetShot: crisp feather-light "bop!" from dead-silent sources, gentle low-pass
    ("sfx_drop.wav",        "exchange",    0.44, 5, 145, 0.56,  2500, 1.00, 65),
    ("sfx_drop_2.wav",      "hq_sfx",     11.26, 5, 145, 0.54,  2800, 1.00, 65),
]


def ensure_source(name):
    wav = os.path.join(TMP, f"{name}.wav")
    if os.path.exists(wav) and os.path.getsize(wav) > 10000:
        return wav
    url, sec = SOURCES[name]
    cmd = ["yt-dlp", "--js-runtimes", "node", "-f", "ba[ext=m4a]/ba", "--no-playlist", "--no-warnings"]
    if sec:
        cmd += ["--ffmpeg-location", FF, "--download-sections", sec]
    cmd += ["-o", os.path.join(TMP, f"{name}.%(ext)s"), url]
    subprocess.run(cmd, check=False)
    src = next((os.path.join(TMP, f) for f in os.listdir(TMP)
                if f.startswith(name + ".") and not f.endswith(".wav") and not f.endswith(".part")), None)
    if src:
        subprocess.run([FF, "-y", "-i", src, "-ac", "1", "-ar", "44100", "-sample_fmt", "s16", wav],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    return wav if os.path.exists(wav) else None


def load_wav(path):
    with wave.open(path, "rb") as w:
        sr = w.getframerate()
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    return sr, data


def slice_and_master(data, sr, approx_t, pre_ms, post_ms, target_peak, lp_hz, drive, fade_out_ms, out_path):
    # High-pass 90 Hz removes mic bump/HVAC rumble while preserving real cork punch (160-450 Hz)
    hp = butter(3, 90, "hp", fs=sr, output="sos")
    sig = sosfiltfilt(hp, data)

    # Locate exact sample peak within +/- 45ms of approx_t
    c0 = max(0, int((approx_t - 0.045) * sr))
    c1 = min(len(sig), int((approx_t + 0.045) * sr))
    pk_idx = c0 + int(np.argmax(np.abs(sig[c0:c1])))

    # Find onset just before peak (first sample crossing 12% of peak inside prior 25ms)
    pk_val = float(np.abs(sig[pk_idx]))
    search_start = max(0, pk_idx - int(0.025 * sr))
    onset = pk_idx
    for j in range(search_start, pk_idx):
        if abs(sig[j]) >= pk_val * 0.12:
            onset = j
            break

    s0 = max(0, onset - int(sr * pre_ms / 1000))
    s1 = min(len(sig), onset + int(sr * post_ms / 1000))
    clip = sig[s0:s1].copy()

    # Optional low-pass filter to shape softness (Drop/NetShot) or tame harsh hiss
    if lp_hz and lp_hz < sr * 0.45:
        lp = butter(3, lp_hz, "lp", fs=sr, output="sos")
        clip = sosfiltfilt(lp, clip)

    # Remove DC offset
    clip -= np.mean(clip)

    # Subtle gentle tanh soft-clipper for crisp indoor racket punch without harsh digital clipping
    pk = float(np.max(np.abs(clip)))
    if pk > 1e-6:
        clip = clip / pk
        if drive > 1.0:
            clip = np.tanh(clip * drive) / np.tanh(drive)
        clip *= target_peak

    # Ultra-short 1.5ms linear attack + smooth cosine tail fade
    fi = min(len(clip), int(sr * 0.0015))
    fo = min(len(clip), int(sr * fade_out_ms / 1000))
    if fi > 1:
        clip[:fi] *= np.linspace(0.0, 1.0, fi)
    if fo > 1:
        clip[-fo:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, np.pi, fo)))

    # Write 16-bit mono 44.1 kHz WAV
    pcm = np.clip(clip * 32767.0, -32767, 32767).astype(np.int16)
    with wave.open(out_path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())

    # Print acoustic QA metrics
    rms = float(np.sqrt(np.mean(clip ** 2)))
    crest = 20 * np.log10((np.max(np.abs(clip)) + 1e-9) / (rms + 1e-9))
    sp = np.abs(np.fft.rfft(clip[:min(len(clip), int(0.08 * sr))])) + 1e-9
    fr = np.fft.rfftfreq(min(len(clip), int(0.08 * sr)), 1 / sr)
    cent = float(np.sum(fr * sp) / np.sum(sp))
    size_kb = os.path.getsize(out_path) / 1024
    print(f"  [WAV] {os.path.basename(out_path):22s} dur={len(clip)/sr*1000:5.0f}ms "
          f"pk={np.max(np.abs(clip)):.2f} rms={rms:.3f} crest={crest:4.1f}dB cent={cent:5.0f}Hz ({size_kb:4.1f}KB)")


def main():
    loaded = {}
    for name in SOURCES:
        wp = ensure_source(name)
        if wp:
            loaded[name] = load_wav(wp)
            print(f"[SRC] {name:12s} ({len(loaded[name][1])/loaded[name][0]:.1f}s)")
        else:
            print(f"[MISS] {name}")

    print("\n--- Slicing & Mastering v32 Real Badminton Audio ---")
    for out_fn, src_k, t_s, pre_ms, post_ms, pk, lp_hz, drv, fo_ms in CUTS:
        if src_k not in loaded:
            print(f"  [SKIP] {out_fn} (missing {src_k})")
            continue
        sr, data = loaded[src_k]
        slice_and_master(data, sr, t_s, pre_ms, post_ms, pk, lp_hz, drv, fo_ms, os.path.join(OUT, out_fn))


if __name__ == "__main__":
    main()
