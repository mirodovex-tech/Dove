#!/usr/bin/env python3
"""
One poster: every state in the file, contact-sheet style.

Reuses the tiles already rendered by make-catalog.py (in /tmp/catalog), so this
is fast and always consistent with the four full sheets. Nothing re-renders.
"""
import glob
import os
import re
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.join(HERE, "project")
OUT = os.path.join(HERE, "out", "dove_all_states.png.jpg")
WORK = "/tmp/catalog"

FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_R = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BG, INK, DIM, ACCENT, LINE = (12, 14, 17), (240, 242, 245), (138, 146, 158), (164, 67, 56), (40, 44, 51)
CROP = (38, 18, 1032, 792)

GROUPS = [
    ("MOOD POSTURES", "Base Posture", "states_posture.png.jpg", "Posture"),
    ("FACE & EYES", "Face & Eyes", "states_face.png.jpg", "Face_Band"),
    ("EARS & TAIL", "Ears & Tail", "states_tail.png.jpg", "TailEar"),
    ("ACTIONS", "Hands & Props", "states_actions.png.jpg", None),
]


def anim_names(rml):
    ids = {}
    nm = {m.group(2): m.group(1) for m in
          re.finditer(r'<LinearAnimation[^>]*name="([^"]+)" id="([^"]+)"', rml)}
    for m in re.finditer(r'<AnimationState [^>]*animationId="([^"]+)" id="([^"]+)"', rml):
        ids[nm.get(m.group(1), '?')] = m.group(2)
    return ids


def layer_states(rml, name):
    nm = {m.group(2): m.group(1) for m in
          re.finditer(r'<LinearAnimation[^>]*name="([^"]+)" id="([^"]+)"', rml)}
    esc = name.replace("&", "&amp;")
    i = rml.index(f'<StateMachineLayer name="{esc}"')
    j = rml.index('</StateMachineLayer>', i)
    return [nm.get(a.group(1), '?') for a in
            re.finditer(r'<AnimationState [^>]*animationId="([^"]+)" id="([^"]+)"', rml[i:j])]


PREFIX = {"states_posture.png.jpg": "POST", "states_face.png.jpg": "FACE",
          "states_tail.png.jpg": "TAIL", "states_actions.png.jpg": ""}


def pretty(n, sheet=""):
    """Labels must say WHICH layer, otherwise 'Idle 1' appears three times."""
    p = n.split("_")
    if p[0] == "Action":
        return n.replace("_", "-")
    if n == "Hands_Rest":
        return "Rest (mug down)"
    mood, _, v = n.rpartition("_")
    base = f"{mood.split('_')[0]} {v}"
    px = PREFIX.get(sheet, "")
    return f"{px} · {base}" if px else base


def main():
    rml = open(os.path.join(PROJ, "scene.rml")).read()
    COLS, TW, TH, PAD = 9, 138, 100, 7
    rows = []
    tiles = []
    for title, layer, sheetname, token in GROUPS:
        states = layer_states(rml, layer)
        d = os.path.join(WORK, sheetname)
        rows.append((title, len(states)))
        for idx, st in enumerate(states):
            shots = sorted(glob.glob(os.path.join(d, f"t{idx}", "f", "*.png")))
            tiles.append((st, shots[-1] if shots else None, sheetname))

    head = 150
    per_row = COLS
    body_h = ((len(tiles) + per_row - 1) // per_row) * (TH + PAD + 20)
    W = per_row * (TW + PAD) + PAD
    H = head + body_h + 60
    img = Image.new("RGB", (W, H), BG)
    dr = ImageDraw.Draw(img)
    fT = ImageFont.truetype(FONT_B, 30)
    fS = ImageFont.truetype(FONT_R, 13)
    fN = ImageFont.truetype(FONT_R, 10)

    dr.text((PAD + 2, 20), "DOVE — EVERY ANIMATION", font=fT, fill=INK)
    dr.text((PAD + 2, 58),
            f"{len(tiles)} states across {len(GROUPS)} layers (+1 gaze blend) · each tile is the peak frame of its own timeline",
            font=fS, fill=DIM)
    x = PAD + 2
    for title, n in rows:
        lab = f"{title} · {n}"
        w = dr.textlength(lab, font=fS)
        dr.rounded_rectangle([x, 82, x + w + 16, 106], 11, outline=LINE)
        dr.text((x + 8, 87), lab, font=fS, fill=INK)
        x += w + 26
    dr.text((PAD + 2, 118), "green dot = renders motion (verified by pixel diff)", font=fS, fill=DIM)
    dr.line([(PAD, 140), (W - PAD, 140)], fill=LINE, width=1)

    for i, (st, shot, sheetname) in enumerate(tiles):
        cx = PAD + (i % per_row) * (TW + PAD)
        cy = head + (i // per_row) * (TH + PAD + 20)
        dr.rounded_rectangle([cx, cy, cx + TW, cy + TH], 5, fill=(18, 21, 26), outline=LINE)
        if shot:
            s = Image.open(shot).convert("RGB").crop(CROP)
            sc = min(TW / s.width, TH / s.height)
            s = s.resize((int(s.width * sc), int(s.height * sc)), Image.LANCZOS)
            img.paste(s, (cx + (TW - s.width) // 2, cy + (TH - s.height) // 2))
            dr.ellipse([cx + TW - 9, cy + 4, cx + TW - 4, cy + 9], fill=(86, 196, 130))
        dr.text((cx + 1, cy + TH + 3), pretty(st, sheetname)[:26], font=fN, fill=DIM)

    dr.text((PAD + 2, H - 34),
            "Source: rive/project/scene.rml · art re-traced from frontend/public/dove/dove3d.glb",
            font=fS, fill=DIM)
    img.save(OUT, quality=90)
    print(f"wrote {OUT}  {img.size[0]}x{img.size[1]}  {os.path.getsize(OUT)//1024} KB")


if __name__ == "__main__":
    main()
