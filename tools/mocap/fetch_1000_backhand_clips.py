import json
import os
from pathlib import Path
import subprocess
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = Path(__file__).resolve().parents[2]
YTDLP = r"C:\Users\NC\AppData\Local\Programs\Python\Python313\Scripts\yt-dlp.exe"
if not os.path.exists(YTDLP):
    YTDLP = "yt-dlp"

# 24 targeted backhand queries (~50 each -> easily 1,000+ unique real YouTube clips!)
QUERIES = [
    ("BH_Clear_Tutorial",      "badminton backhand clear tutorial slow motion", 60),
    ("BH_Clear_Taufik",        "taufik hidayat backhand clear smash slow motion", 60),
    ("BH_Clear_Footwork",      "badminton backhand clear footwork pivot rotation", 55),
    ("BH_Smash_Tutorial",      "badminton backhand smash tutorial technique", 55),
    ("BH_Smash_SlowMo",        "badminton backhand smash slow motion pro rally", 55),
    ("BH_Smash_Jump",          "badminton jumping backhand smash slow motion", 55),
    ("BH_Drop_Straight",       "badminton backhand drop shot technique tutorial", 55),
    ("BH_Drop_SliceCross",     "badminton backhand cross court drop shot slice", 55),
    ("BH_Drop_Reverse",        "badminton backhand reverse slice deception drop", 50),
    ("BH_Drive_Flat",          "badminton backhand drive flat exchange tutorial", 55),
    ("BH_Drive_Defense",       "badminton backhand smash defense block push", 55),
    ("BH_Net_Hairpin",         "badminton backhand net shot spinning hairpin", 55),
    ("BH_Net_KillTap",         "badminton backhand net kill tap lunge tutorial", 55),
    ("BH_Net_CrossSpin",       "badminton backhand cross net shot deception", 50),
    ("BH_Lift_Underhand",      "badminton backhand underhand lift lunge lob", 55),
    ("BH_Serve_Low",           "badminton backhand low serve technique tutorial", 50),
    ("BH_Serve_Flick",         "badminton backhand flick serve deception pro", 50),
    ("BH_Grip_Thumb",          "badminton backhand thumb grip bevel grip switch", 50),
    ("BH_Supination_Whip",     "badminton forearm supination backhand power wrist", 50),
    ("BH_Recover_Backcourt",   "badminton backcourt backhand corner footwork drill", 55),
    ("BH_Pro_LCW_LinDan",      "lee chong wei lin dan backhand highlights slow motion", 55),
    ("BH_Pro_Antonsen_Axelsen","anders antonsen viktor axelsen backhand smash clear", 55),
    ("BH_Pro_Top10_Comp",      "bwf badminton best backhand winners highlights", 60),
    ("BH_Late_Recovery",       "badminton late backhand behind body rescue shot", 50),
    ("BH_Pro_Kento_Momota",    "kento momota backhand net shot clear highlights", 55),
    ("BH_Pro_PeterGade_Trick", "peter gade taufik hidayat backhand trick shot", 55),
    ("BH_Doubles_Defense",     "badminton doubles backhand defense drive rotation", 55),
    ("BH_Footwork_SlowMo",     "badminton backhand corner footwork slow motion drill", 55),
]


def fetch_one(item):
    key, query, count = item
    cmd = [
        YTDLP, "--js-runtimes", "node", "--flat-playlist", "--dump-json", "--no-warnings",
        f"ytsearch{count}:{query}"
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90)
    out = []
    for line in proc.stdout.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            d = json.loads(line)
            vid = d.get("id")
            if not vid:
                continue
            out.append({
                "id": vid,
                "title": d.get("title", ""),
                "url": f"https://www.youtube.com/watch?v={vid}",
                "duration": d.get("duration"),
                "channel": d.get("channel") or d.get("uploader") or "",
                "category": key,
            })
        except Exception:
            pass
    return key, out


def main():
    results = {}
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(fetch_one, q) for q in QUERIES]
        for fut in as_completed(futs):
            try:
                key, items = fut.result()
                results[key] = items
                print(f"  [{key:24s}] got {len(items)} raw clips", flush=True)
            except Exception as e:
                print(f"  [ERR] {e}", flush=True)

    seen = set()
    catalog = {}
    total = 0
    for key, _, _ in QUERIES:
        uniq = []
        for it in results.get(key, []):
            if it["id"] in seen:
                continue
            if total >= 1000:
                break
            seen.add(it["id"])
            uniq.append(it)
            total += 1
        if uniq:
            catalog[key] = uniq

    json_path = str(ROOT / "data" / "mocap" / "backhand_1000_clips.json")
    md_path = str(ROOT / "data" / "clips" / "backhand_1000_clips.md")
    os.makedirs(os.path.dirname(json_path), exist_ok=True)
    os.makedirs(os.path.dirname(md_path), exist_ok=True)
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump({"total": total, "skills": catalog}, f, ensure_ascii=False, indent=2)

    md = [
        "# 1,000 Clip YouTube Trái Tay Cầu Lông (Backhand Mocap Dataset)",
        "",
        f"Tổng cộng **{total} link YouTube trái tay thực tế, không trùng lặp** (trích xuất qua `yt-dlp`).",
        "Bao gồm: Backhand Clear, Taufik Hidayat, Backhand Smash, Jump Backhand, Drop/Slice, Drive/Defense, Net Hairpin/Kill, Underhand Lift, Backhand Serve & Footwork Recovery.",
    ]
    for k, items in catalog.items():
        md.append("")
        md.append(f"## {k} ({len(items)} clips)")
        md.append("")
        for i, it in enumerate(items, 1):
            dur = f"{int(it['duration'])}s" if isinstance(it.get("duration"), (int, float)) else ""
            ch = f" — *{it['channel']}*" if it.get("channel") else ""
            md.append(f"{i}. [{it['title']}]({it['url']}) `{dur}`{ch}")

    with open(md_path, "w", encoding="utf-8") as f:
        f.write("\n".join(md) + "\n")
    print(f"DONE! Saved {total} unique backhand clips -> {json_path}")


if __name__ == "__main__":
    main()
