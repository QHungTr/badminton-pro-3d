import json
import math
import os
from pathlib import Path
import cv2
import numpy as np
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision

ROOT = Path(__file__).resolve().parents[2]
VID_DIR = str(ROOT / "mocap_videos")
OUT_DIR = str(ROOT / "data" / "mocap")
MODEL_PATH = os.path.join(VID_DIR, "pose_landmarker_full.task")
os.makedirs(OUT_DIR, exist_ok=True)

# MediaPipe Pose 33 landmark indices used for badminton retargeting
JOINTS = {
    "nose": 0,
    "l_shoulder": 11, "r_shoulder": 12,
    "l_elbow": 13,    "r_elbow": 14,
    "l_wrist": 15,    "r_wrist": 16,
    "l_hip": 23,      "r_hip": 24,
    "l_knee": 25,     "r_knee": 26,
    "l_ankle": 27,    "r_ankle": 28,
}

# Mapping: Blender clip name -> candidate video files (picks the highest-confidence full-body swing!)
TARGET_CLIPS = {
    "JumpSmash":        ["smash_1.mp4", "smash_2.mp4"],
    "ForehandOverhead": ["clear_1.mp4", "clear_2.mp4"],
    "ForehandNetDrop":  ["drop_1.mp4",  "drop_2.mp4"],
}


def extract_video_poses(video_path, landmarker):
    cap = cv2.VideoCapture(video_path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    step = max(1, int(round(fps / 30.0)))  # Normalize sample rate to ~30 FPS
    frames = []
    idx = 0
    while True:
        ret, bgr = cap.read()
        if not ret:
            break
        if idx % step == 0:
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            ts_ms = int((idx / fps) * 1000)
            res = landmarker.detect_for_video(mp_img, ts_ms)
            if res.pose_world_landmarks and len(res.pose_world_landmarks) > 0:
                lm = res.pose_world_landmarks[0]
                pts = {}
                vis_sum = 0.0
                for name, ji in JOINTS.items():
                    p = lm[ji]
                    # Convert MediaPipe world (X right, Y down, Z toward camera)
                    # to Blender Armature space (+Y up, +Z facing forward net, -X player right)
                    pts[name] = [-float(p.x), -float(p.y), -float(p.z)]
                    vis_sum += float(getattr(p, "visibility", 0.5))
                avg_vis = vis_sum / len(JOINTS)
                frames.append({"pts": pts, "vis": avg_vis, "frame": idx})
        idx += 1
    cap.release()
    return frames, fps / step


def smooth_frames(frames, alpha=0.45):
    if not frames:
        return frames
    out = []
    prev = None
    for f in frames:
        cur = {}
        for k, v in f["pts"].items():
            if prev is None:
                cur[k] = v
            else:
                pv = prev[k]
                cur[k] = [
                    pv[0] + (v[0] - pv[0]) * alpha,
                    pv[1] + (v[1] - pv[1]) * alpha,
                    pv[2] + (v[2] - pv[2]) * alpha,
                ]
        prev = cur
        out.append({"pts": cur, "vis": f["vis"], "frame": f["frame"]})
    return out


def score_and_pick_window(frames, window_len=34):
    """Find the most dynamic, clearly visible full-body right-wrist swing window!"""
    if len(frames) < window_len:
        return frames, 0.0
    best_score = -1.0
    best_slice = frames[:window_len]
    for start in range(0, len(frames) - window_len, 2):
        win = frames[start : start + window_len]
        avg_vis = sum(f["vis"] for f in win) / window_len
        if avg_vis < 0.55:
            continue
        # Peak right wrist speed (swing explosiveness!)
        max_spd = 0.0
        peak_wrist_y = -99.0
        for i in range(1, window_len):
            w0 = win[i - 1]["pts"]["r_wrist"]
            w1 = win[i]["pts"]["r_wrist"]
            spd = math.dist(w0, w1)
            if spd > max_spd:
                max_spd = spd
            if w1[1] > peak_wrist_y:
                peak_wrist_y = w1[1]
        # Reward high visibility + explosive wrist speed + clear overhead height for Smash/Clear
        score = avg_vis * 2.0 + max_spd * 12.0 + max(0.0, peak_wrist_y) * 1.5
        if score > best_score:
            best_score = score
            best_slice = win
    return best_slice, best_score


def main():
    if not os.path.exists(MODEL_PATH):
        raise FileNotFoundError(f"Missing MediaPipe model: {MODEL_PATH}")

    for clip_name, candidates in TARGET_CLIPS.items():
        best_win = None
        best_score = -1.0
        best_src = None

        for cname in candidates:
            vpath = os.path.join(VID_DIR, cname)
            if not os.path.exists(vpath):
                continue
            print(f"[Mocap] Scanning {clip_name} <- {cname} ...")
            opts = mp_vision.PoseLandmarkerOptions(
                base_options=mp_python.BaseOptions(model_asset_path=MODEL_PATH),
                running_mode=mp_vision.RunningMode.VIDEO,
                num_poses=1,
                min_pose_detection_confidence=0.45,
                min_tracking_confidence=0.45,
            )
            with mp_vision.PoseLandmarker.create_from_options(opts) as lm:
                frames, eff_fps = extract_video_poses(vpath, lm)
            frames = smooth_frames(frames, alpha=0.48)
            wlen = 34 if clip_name == "JumpSmash" else (30 if clip_name == "ForehandOverhead" else 26)
            win, sc = score_and_pick_window(frames, window_len=wlen)
            print(f"  -> extracted {len(frames)} frames @ {eff_fps:.1f}fps, best window score={sc:.2f}")
            if sc > best_score and len(win) >= 16:
                best_score = sc
                best_win = win
                best_src = cname

        if best_win:
            out_path = os.path.join(OUT_DIR, f"{clip_name}.json")
            with open(out_path, "w", encoding="utf-8") as fp:
                json.dump({
                    "clip": clip_name,
                    "source": best_src,
                    "score": round(best_score, 3),
                    "fps": 30,
                    "frames": [f["pts"] for f in best_win],
                }, fp)
            print(f"[SAVED] {out_path} ({len(best_win)} frames from {best_src})")
        else:
            print(f"[WARN] No valid pose window found for {clip_name}")


if __name__ == "__main__":
    main()
