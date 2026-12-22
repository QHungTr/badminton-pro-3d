import json
import os
from pathlib import Path
import subprocess
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = Path(__file__).resolve().parents[2]

QUERIES = [
    ("Footwork_6Corner",    "badminton 6 corner footwork drills tutorial", 50),
    ("Footwork_SplitStep",  "badminton split step timing recovery footwork", 50),
    ("Footwork_Chasse",     "badminton chasse step lunge front court footwork", 50),
    ("Footwork_Scissor",    "badminton scissor kick jump backcourt footwork", 50),
    ("Rotation_Kinetic",    "badminton hip shoulder rotation body turn technique", 50),
    ("Pronation_Whip",      "badminton forearm pronation wrist snap grip technique", 50),
    ("JumpSmash_Pro",       "badminton jump smash slow motion technique", 50),
    ("StandingSmash",       "badminton forehand smash power form tutorial", 50),
    ("BackhandSmash",       "badminton backhand smash tutorial slow motion", 50),
    ("OverheadClear",       "badminton forehand overhead clear slow motion", 50),
    ("AttackClear",         "badminton attacking punch clear technique", 50),
    ("BackhandClear",       "badminton backhand clear high deep tutorial", 50),
    ("AroundTheHead",       "badminton around the head footwork shot technique", 50),
    ("NetHairpin",          "badminton tumbling net shot hairpin slow motion", 50),
    ("SliceDrop",           "badminton slice drop shot reverse slice tutorial", 50),
    ("FastDrop",            "badminton fast drop shot backcourt slow motion", 50),
    ("DriveDefense",        "badminton drive flat exchange smash defense block", 50),
    ("UnderhandLift",       "badminton underhand lift defensive lob lunge", 50),
    ("DiveRescue",          "badminton diving save rescue slow motion highlights", 50),
    ("ServeTechnique",      "badminton backhand low serve flick high serve tutorial", 50),
    ("DeceptionShots",      "badminton deception hold flick net shots pro", 50),
    ("ProMatchSlowMo",      "badminton world tour slow motion rally footwork", 50),
]


def fetch_one(item):
    key, query, count = item
    cmd = [
        "yt-dlp", "--js-runtimes", "node", "--flat-playlist", "--dump-json", "--no-warnings",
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
                print(f"  [{key}] got {len(items)} raw clips")
            except Exception as e:
                print(f"  [ERR] {e}")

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

    json_path = str(ROOT / "data" / "mocap" / "badminton_1000_clips.json")
    md_path = str(ROOT / "data" / "clips" / "badminton_1000_clips.md")
    os.makedirs(os.path.dirname(json_path), exist_ok=True)
    os.makedirs(os.path.dirname(md_path), exist_ok=True)
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump({"total": total, "skills": catalog}, f, ensure_ascii=False, indent=2)

    md = [
        "# 1,000 Clip YouTube Kỹ Năng Cầu Lông (Di Chuyển • Xoay Người • Kỹ Thuật)",
        "",
        f"Tổng cộng **{total} link YouTube thực tế, không trùng lặp** (trích xuất qua `yt-dlp`).",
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
    print(f"DONE! Saved {total} unique clips to {md_path}")


if __name__ == "__main__":
    main()
