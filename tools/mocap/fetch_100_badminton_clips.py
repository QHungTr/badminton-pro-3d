import json
import subprocess
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SKILLS = [
    ("JumpSmash",     "badminton jump smash slow motion full body form", 10),
    ("Smash",         "badminton forehand standing smash tutorial slow motion", 10),
    ("Clear",         "badminton overhead forehand clear slow motion tutorial", 10),
    ("BackhandClear", "badminton backhand clear tutorial slow motion", 10),
    ("NetShot",       "badminton net shot hairpin tumbling slow motion", 10),
    ("Drop",          "badminton drop shot slice tutorial slow motion", 10),
    ("Drive",         "badminton drive flat exchange defense tutorial", 10),
    ("LiftLunge",     "badminton underhand lift lunge rescue tutorial", 10),
    ("Serve",         "badminton backhand low serve flick serve tutorial", 10),
    ("FootworkDive",  "badminton split step footwork dive rescue slow motion", 10),
]

catalog = {}
md_lines = [
    "# 100 Clip YouTube Kỹ Năng Cầu Lông (Nguồn Mocap 3D)\n",
    "Danh sách 100 link YouTube thực tế (10 clip × 10 nhóm kỹ năng), trích xuất tự động qua `yt-dlp`.\n",
]

total = 0
for key, query, count in SKILLS:
    print(f"Searching {key}: {query} ...")
    cmd = [
        "yt-dlp", "--js-runtimes", "node", "--flat-playlist", "--dump-json", "--no-warnings",
        f"ytsearch{count}:{query}"
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    items = []
    for line in proc.stdout.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            d = json.loads(line)
            vid = d.get("id")
            if not vid:
                continue
            items.append({
                "id": vid,
                "title": d.get("title", ""),
                "url": f"https://www.youtube.com/watch?v={vid}",
                "duration": d.get("duration"),
                "channel": d.get("channel") or d.get("uploader") or ""
            })
        except Exception:
            pass
    catalog[key] = items[:count]
    total += len(catalog[key])
    md_lines.append(f"\n## {key} ({len(catalog[key])} clips)\n")
    for i, it in enumerate(catalog[key], 1):
        dur = f"{int(it['duration'])}s" if isinstance(it.get("duration"), (int, float)) else ""
        ch = f" — *{it['channel']}*" if it.get("channel") else ""
        md_lines.append(f"{i}. [{it['title']}]({it['url']}) `{dur}`{ch}")

json_path = str(ROOT / "data" / "mocap" / "badminton_100_clips.json")
md_path = str(ROOT / "data" / "clips" / "badminton_100_clips.md")
os.makedirs(os.path.dirname(json_path), exist_ok=True)
os.makedirs(os.path.dirname(md_path), exist_ok=True)
with open(json_path, "w", encoding="utf-8") as f:
    json.dump({"total": total, "skills": catalog}, f, ensure_ascii=False, indent=2)
with open(md_path, "w", encoding="utf-8") as f:
    f.write("\n".join(md_lines) + "\n")
print(f"DONE! Saved {total} clips to {md_path} and {json_path}")
