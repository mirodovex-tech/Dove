#!/usr/bin/env python3
"""
Every state in the file, drawn and labelled.

Each tile is one state, rendered at three moments through its own timeline so
you can see the motion arc rather than a static pose. One Rive process per
frame (the CLI only yields one good frame per --commands session).

  states_posture.png.jpg  mood postures        20
  states_face.png.jpg     face / eye bands    15
  states_tail.png.jpg     ears + tail         18
  states_actions.png.jpg  arm + mug actions   17 (+ rest)
  all_states.html         the whole catalog, in order
"""
import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.join(HERE, "project")
SRC = os.path.join(PROJ, "scene.rml")
OUT = os.path.join(HERE, "out")
RIVE = "/tmp/rivehome/bin/rive"
WORK = "/tmp/catalog"

FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_R = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BG, INK, DIM, ACCENT = (12, 14, 17), (240, 242, 245), (138, 146, 158), (164, 67, 56)

SHEETS = {
    "states_posture": ("MOOD POSTURES", "Base Posture layer · one body pose per mood, 3 variants each (2 for Utility)"),
    "states_face": ("FACE & EYES", "Face & Eyes layer · brow band, blinks, eye squash"),
    "states_tail": ("EARS & TAIL", "Ears & Tail layer · wag, drift, ear flicks"),
    "states_actions": ("ACTIONS", "Hands & Props layer · mug lift + head follow, 150 f each"),
}

SAMPLES = [0.0, 0.33, 0.66]     # moments through each timeline


def layers(rml):
    anim = {m.group(2): m.group(1) for m in
            re.finditer(r'<LinearAnimation[^>]*name="([^"]+)" id="([^"]+)"', rml)}
    out = {}
    for m in re.finditer(r'<StateMachineLayer name="([^"]+)"', rml):
        i = m.start()
        j = rml.index('</StateMachineLayer>', i)
        seg = rml[i:j]
        out[m.group(1)] = [anim.get(a.group(1), '?') for a in
                           re.finditer(r'<AnimationState [^>]*animationId="([^"]+)" id="([^"]+)"', seg)]
    return out


def durations(rml):
    return {m.group(1): int(m.group(2)) for m in
            re.finditer(r'<LinearAnimation duration="(\d+)" loopValue="1" name="([^"]+)"', rml)
            and [(m.group(2), m.group(1)) for m in
                 re.finditer(r'<LinearAnimation duration="(\d+)" loopValue="1" name="([^"]+)"', rml)]}


def retarget(rml, mood, token, state_name, ids):
    """Point the relevant layer(s) at this state.

    token=None means an action clip: those live in the 'Hands & Props' layer,
    which the mood loop never touched — which is why the first Actions sheet
    rendered 17 identical Rest poses.
    """
    s = rml
    if token is None:
        sid = ids.get(state_name)
        if sid:
            i = s.index('<StateMachineLayer name="Hands &amp; Props"')
            j = s.index('</StateMachineLayer>', i)
            seg = re.sub(r'(<EntryState[^>]*><StateTransition stateToId=")[^"]+(")',
                         r'\g<1>' + sid + r'\g<2>', s[i:j], count=1)
            s = s[:i] + seg + s[j:]
        return s
    for layer, tok in zip(("Base Posture", "Face &amp; Eyes", "Ears &amp; Tail"),
                          ("Posture", "Face_Band", "TailEar")):
        sid = ids.get(state_name) if tok == token else None
        if sid is None:
            n = next((k for k in ids if k.startswith(f"{mood}_{tok}_")), None)
            sid = ids[n] if n else None
        if sid is None:
            continue
        i = s.index(f'<StateMachineLayer name="{layer}"')
        j = s.index('</StateMachineLayer>', i)
        seg = re.sub(r'(<EntryState[^>]*><StateTransition stateToId=")[^"]+(")',
                     r'\g<1>' + sid + r'\g<2>', s[i:j], count=1)
        s = s[:i] + seg + s[j:]
    return s


def render(projdir, frames, tag):
    os.makedirs(f"{projdir}/f", exist_ok=True)

    def one(i):
        p = f"{projdir}/f/{tag}_{i:03d}.png"
        subprocess.run([RIVE, ".", f"--screenshot={p}", f"--advance={frames[i]}"],
                       cwd=projdir, capture_output=True)
        return p if os.path.exists(p) and os.path.getsize(p) > 20000 else None

    with ThreadPoolExecutor(max_workers=8) as ex:
        return list(ex.map(one, range(len(frames))))


def cc(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))


def sheet(states, dur_map, title, subtitle, path, rml, ids):
    """states: [(key, label, mood, token)]"""
    work = os.path.join(WORK, os.path.basename(path))
    shutil.rmtree(work, ignore_errors=True)
    subprocess.run(["mkdir", "-p", work])

    tiles = [(k, lab, mood, tok, st) for (k, lab, mood, tok, st) in states]
    cols = 2
    tw, th, pad, head = 632, 208, 12, 96
    sub_w = tw // 3 - 3
    # the artboard carries a lot of empty margin; crop to the character so each
    # sub-frame actually reads
    CROP = (38, 18, 1032, 792)
    sheet_h = head + ((len(tiles) + cols - 1) // cols) * (th + pad + 26) + pad
    W = cols * (tw + pad) + pad
    img = Image.new("RGB", (W, sheet_h), BG)
    d = ImageDraw.Draw(img)
    fT, fS = ImageFont.truetype(FONT_B, 26), ImageFont.truetype(FONT_R, 13)
    fL, fN = ImageFont.truetype(FONT_B, 15), ImageFont.truetype(FONT_R, 12)

    d.text((pad + 2, 18), title, font=fT, fill=INK)
    d.text((pad + 2, 52), subtitle, font=fS, fill=DIM)
    d.line([(pad, 80), (W - pad, 80)], fill=(44, 48, 56), width=1)

    for idx, (key, label, mood, tok, st) in enumerate(tiles):
        cx = pad + (idx % cols) * (tw + pad)
        cy = head + (idx // cols) * (th + pad + 26)
        d.rounded_rectangle([cx, cy, cx + tw, cy + th], 8, fill=(20, 23, 28),
                            outline=(44, 48, 56))
        dur = dur_map.get(st, 120)
        fr = [max(1, int(round(dur * s))) for s in SAMPLES]
        # retarget for this tile
        d2 = os.path.join(work, f"t{idx}")
        os.makedirs(d2, exist_ok=True)
        for fn in ("rive.yaml",):
            if os.path.exists(os.path.join(PROJ, fn)):
                shutil.copy(os.path.join(PROJ, fn), d2)
        open(os.path.join(d2, "scene.rml"), "w").write(retarget(rml, mood, tok, st, ids))
        shots = render(d2, fr, f"t{idx}")
        shots = [s for s in shots if s]
        for k, sh in enumerate(shots):
            sub = Image.open(sh).convert("RGB").crop(CROP)
            scale = min(sub_w / sub.width, th / sub.height)
            sub = sub.resize((int(sub.width * scale), int(sub.height * scale)),
                             Image.LANCZOS)
            sx = cx + 3 + k * (sub_w + 2)
            img.paste(sub, (sx + (sub_w - sub.width) // 2,
                            cy + (th - sub.height) // 2))
            if k:
                d.line([(sx, cy + 4), (sx, cy + th - 4)], fill=(38, 42, 49), width=1)
        d.text((cx + 4, cy + th + 4), label, font=fL, fill=INK)
        d.text((cx + tw - 4, cy + th + 5), f"{dur}f", font=fN, fill=DIM, anchor="ra")

    img.save(path, quality=92)
    return path


def main():
    rml = open(SRC).read()
    ids = {}
    for m in re.finditer(r'<LinearAnimation[^>]*name="([^"]+)" id="([^"]+)"', rml):
        pass
    animname = {m.group(2): m.group(1) for m in
                re.finditer(r'<LinearAnimation[^>]*name="([^"]+)" id="([^"]+)"', rml)}
    for m in re.finditer(r'<AnimationState [^>]*animationId="([^"]+)" id="([^"]+)"', rml):
        ids[animname.get(m.group(1), '?')] = m.group(2)
    dur_map = {m.group(2): int(m.group(1)) for m in
               re.finditer(r'<LinearAnimation duration="(\d+)" loopValue="1" name="([^"]+)"', rml)}

    lay = {k.replace("&amp;", "&"): v for k, v in layers(rml).items()}
    real = {k: v for k, v in lay.items()}
    # layer names in file are html-escaped; map back for lookups
    lay_esc = {"Base Posture": "Base Posture", "Face & Eyes": "Face &amp; Eyes",
               "Ears & Tail": "Ears &amp; Tail", "Hands & Props": "Hands &amp; Props",
               "Gaze Tracking": "Gaze Tracking"}

    def build(layer_key, token, sheet_name):
        names = real.get(layer_key, [])
        tiles = []
        for n in names:
            mood = n.split("_")[0]
            tiles.append((n, pretty(n), mood, token, n))
        t, s = SHEETS[sheet_name]
        return sheet(tiles, dur_map, t, s, os.path.join(OUT, f"{sheet_name}.png.jpg"),
                     rml, ids)

    os.makedirs(OUT, exist_ok=True)
    made = []
    made.append(build("Base Posture", "Posture", "states_posture"))
    made.append(build("Face & Eyes", "Face_Band", "states_face"))
    made.append(build("Ears & Tail", "TailEar", "states_tail"))
    made.append(build("Hands & Props", None, "states_actions"))
    for m in made:
        print("  wrote", m, f"{os.path.getsize(m)//1024} KB")


def pretty(n):
    p = n.split("_")
    if p[0] == "Action":
        return n.replace("_", "-")
    if n == "Hands_Rest":
        return "Rest (mug down)"
    if n == "Gaze_2D_Blend":
        return "Gaze 2D blend"
    mood, _, variant = n.rpartition("_")
    return f"{mood.split('_')[0]}  ·  {' '.join(mood.split('_')[1:])} {variant}"


if __name__ == "__main__":
    sys.exit(main())
