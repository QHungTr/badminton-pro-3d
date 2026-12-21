import os
import subprocess
import numpy as np
import wave
import imageio_ffmpeg

ROOT = r"d:\Linh tinh\BadmintonPro3D"
TMP = os.path.join(ROOT, "mocap_videos", "raw_audio")
OUT = os.path.join(ROOT, "docs", "assets", "audio")
os.makedirs(TMP, exist_ok=True)
os.makedirs(OUT, exist_ok=True)
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

SOURCES = [
    ("smash_hard", "https://www.youtube.com/watch?v=Iy1d6o_YOAo"),
    ("smash_alt",  "https://www.youtube.com/watch?v=BMGQ6WDWG2A"),
    ("hd_pack",    "https://www.youtube.com/watch?v=VNXkNyPEMgc"),
]

def dl_and_wav(name, url):
    m4a = os.path.join(TMP, f"{name}.m4a")
    wav = os.path.join(TMP, f"{name}.wav")
    if not os.path.exists(wav):
        subprocess.run([
            "yt-dlp", "--js-runtimes", "node", "-f", "ba[ext=m4a]/ba",
            "--no-playlist", "--no-warnings", "-o", os.path.join(TMP, f"{name}.%(ext)s"), url
        ], check=False)
        # Find downloaded file
        src = None
        for fn in os.listdir(TMP):
            if fn.startswith(name + ".") and not fn.endswith(".wav"):
                src = os.path.join(TMP, fn)
                break
        if src:
            subprocess.run([FFMPEG, "-y", "-i", src, "-ac", "1", "-ar", "44100", "-sample_fmt", "s16", wav],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    return wav if os.path.exists(wav) else None

def load_wav(path):
    with wave.open(path, "rb") as w:
        sr = w.getframerate()
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    return sr, data

def find_peaks(samples, sr, min_gap_s=0.35, min_rms=0.06):
    # Energy envelope over 8ms windows
    win = int(sr * 0.008)
    n = len(samples) // win
    rms = np.sqrt(np.mean(samples[:n * win].reshape(n, win) ** 2, axis=1))
    peaks = []
    min_gap = int(min_gap_s * sr / win)
    i = 2
    while i < n - 3:
        if rms[i] > min_rms and rms[i] >= rms[i - 1] and rms[i] >= rms[i + 1]:
            if not peaks or (i - peaks[-1][0]) >= min_gap:
                # Find local sample peak inside window
                s0 = max(0, (i - 1) * win)
                s1 = min(len(samples), (i + 3) * win)
                pk = s0 + int(np.argmax(np.abs(samples[s0:s1])))
                # Compute brightness (high-freq ratio via diff RMS)
                seg = samples[max(0, pk - 200):min(len(samples), pk + int(sr * 0.12))]
                bright = float(np.sqrt(np.mean(np.diff(seg) ** 2)) / (np.sqrt(np.mean(seg ** 2)) + 1e-6)) if len(seg) > 10 else 0.0
                peaks.append((i, pk, float(rms[i]), bright))
        i += 1
    return peaks

def save_slice(samples, sr, center_idx, pre_ms=12, post_ms=340, target_peak=0.92, out_path=""):
    s0 = max(0, center_idx - int(sr * pre_ms / 1000))
    s1 = min(len(samples), center_idx + int(sr * post_ms / 1000))
    clip = samples[s0:s1].copy()
    pk = float(np.max(np.abs(clip)))
    if pk > 1e-5:
        clip *= (target_peak / pk)
    # 2ms attack & 90ms tail cosine fade to avoid clicks
    fi = min(len(clip), int(sr * 0.002))
    fo = min(len(clip), int(sr * 0.090))
    if fi > 1:
        clip[:fi] *= np.linspace(0, 1, fi)
    if fo > 1:
        clip[-fo:] *= 0.5 * (1 + np.cos(np.linspace(0, np.pi, fo)))
    pcm = np.clip(clip * 32767, -32767, 32767).astype(np.int16)
    with wave.open(out_path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    print(f"  [WAV] {os.path.basename(out_path)} ({len(pcm)/sr*1000:.0f}ms, peak={target_peak:.2f})")

def main():
    loaded = {}
    for name, url in SOURCES:
        wp = dl_and_wav(name, url)
        if wp:
            loaded[name] = load_wav(wp)
            sr, d = loaded[name]
            pks = find_peaks(d, sr)
            print(f"[{name}] {len(d)/sr:.1f}s, {len(pks)} crisp peaks")

    # 1. Jump Smash: loudest explosive smash transient
    all_smash = []
    for k in ("smash_hard", "smash_alt"):
        if k in loaded:
            sr, d = loaded[k]
            for _, pk, r, br in find_peaks(d, sr, min_gap_s=0.4, min_rms=0.04):
                all_smash.append((r * (1.0 + br * 0.5), d, sr, pk))
    all_smash.sort(key=lambda x: x[0], reverse=True)
    if all_smash:
        _, d, sr, pk = all_smash[0]
        save_slice(d, sr, pk, 12, 420, 0.96, os.path.join(OUT, "sfx_jumpsmash.wav"))
        if len(all_smash) > 1:
            _, d2, sr2, pk2 = all_smash[1]
            save_slice(d2, sr2, pk2, 12, 360, 0.90, os.path.join(OUT, "sfx_smash.wav"))
        else:
            save_slice(d, sr, pk, 12, 340, 0.86, os.path.join(OUT, "sfx_smash.wav"))

    # 2. Clear / Drive / Backhand / Drop from HD real badminton pack
    if "hd_pack" in loaded:
        sr, d = loaded["hd_pack"]
        pks = find_peaks(d, sr, min_gap_s=0.35, min_rms=0.035)
        pks.sort(key=lambda x: x[2], reverse=True)
        if len(pks) >= 4:
            # Loud crisp pop -> Drive
            save_slice(d, sr, pks[0][1], 10, 260, 0.86, os.path.join(OUT, "sfx_drive.wav"))
            # Full clean ring -> Clear
            save_slice(d, sr, pks[1][1], 10, 320, 0.82, os.path.join(OUT, "sfx_clear.wav"))
            # Tight crisp snap -> Backhand
            save_slice(d, sr, pks[2][1], 10, 240, 0.80, os.path.join(OUT, "sfx_backhand.wav"))
            # Softest genuine hit -> Drop/Net
            soft = pks[-1]
            save_slice(d, sr, soft[1], 10, 190, 0.62, os.path.join(OUT, "sfx_drop.wav"))
        elif pks:
            save_slice(d, sr, pks[0][1], 10, 280, 0.82, os.path.join(OUT, "sfx_clear.wav"))
            save_slice(d, sr, pks[0][1], 10, 220, 0.78, os.path.join(OUT, "sfx_drive.wav"))
            save_slice(d, sr, pks[0][1], 10, 200, 0.74, os.path.join(OUT, "sfx_backhand.wav"))
            save_slice(d, sr, pks[0][1], 10, 160, 0.52, os.path.join(OUT, "sfx_drop.wav"))

if __name__ == "__main__":
    main()
