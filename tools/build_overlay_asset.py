"""Build the Android overlay asset from the motion3 source.

Run: python3 tools/build_overlay_asset.py

The overlay page inside the APK must always be regenerated, never hand-edited,
or the character and the motion code drift apart.
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]   # /home/user
SRC = ROOT / "dove-decisions/chipmunk/motion3"
OUT = ROOT / "dove/frontend/android/app/src/main/assets/dove"


def main():
    sprites = json.loads((SRC / "sprites.json").read_text())
    html = (SRC / "overlay.html").read_text()
    marker = "/*SPRITES*/{}"
    if marker not in html:
        raise SystemExit("overlay.html lost its " + marker + " marker")
    built = html.replace(marker, json.dumps(sprites))
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "overlay.html").write_text(built)
    (OUT / "sprites.json").write_text(json.dumps(sprites))
    print(f"overlay.html {len(built)} bytes, {len(sprites)} poses")
    print(f"-> {OUT}")


if __name__ == "__main__":
    main()
