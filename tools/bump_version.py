"""Sync cache-busting query versions across docs/index.html and docs/js/*.js."""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS_DIR = ROOT / "docs"


def bump_version(new_ver: int) -> int:
    targets = [DOCS_DIR / "index.html", *sorted((DOCS_DIR / "js").glob("*.js"))]
    query_re = re.compile(r"\?v=\d+")
    const_re = re.compile(r"(export const ASSET_VERSION = ')v=\d+(')")
    changed = 0
    for path in targets:
        if not path.is_file():
            continue
        text = path.read_text(encoding="utf-8")
        updated = query_re.sub(f"?v={new_ver}", text)
        updated = const_re.sub(rf"\1v={new_ver}\2", updated)
        if updated != text:
            path.write_text(updated, encoding="utf-8")
            changed += 1
            print(f"Updated {path.relative_to(ROOT)} -> v={new_ver}")
    return changed


def main() -> int:
    if len(sys.argv) != 2 or not sys.argv[1].isdigit():
        print("Usage: python tools/bump_version.py <version_number>")
        return 1
    new_ver = int(sys.argv[1])
    count = bump_version(new_ver)
    print(f"Done: updated {count} files to v={new_ver}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
