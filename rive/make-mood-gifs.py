#!/usr/bin/env python3
"""
Render one loop per mood as a GIF you can watch.

Two things learned the hard way, both encoded here:

  1. The CLI cannot push legacy state-machine inputs headlessly, so instead of
     faking a mood we re-point that mood's EntryStates and render the real
     machine from there.

  2. `--commands` can only produce ONE good frame per session in this build:
     every screenshot after the first comes out blank (5 KB). So each frame
     gets its own `rive --screenshot --advance=N` process. Slow, correct.

Output: out/dove_<mood>.gif  (120 frames, ping-ponged for a seamless loop)
"""
import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.join(HERE, "project")
SRC = os.path.join(PROJ, "scene.rml")
OUTDIR = os.path.join(HERE, "out")
RIVE = "/tmp/rivehome/bin/rive"
MOODS = ["Idle", "Complaining", "Joking", "Laughing", "Coaching", "Utility"]
LAYERS = {"Base Posture": "Posture", "Face &amp; Eyes": "Face_Band",
          "Ears &amp; Tail": "TailEar"}
FRAMES = 120


def state_ids(rml):
    anim_name = {m.group(2): m.group(1) for m in
                 re.finditer(r'<LinearAnimation[^>]*name="([^"]+)" id="([^"]+)"', rml)}
    out = {}
    for m in re.finditer(r'<AnimationState [^>]*animationId="([^"]+)" id="([^"]+)"', rml):
        out[anim_name.get(m.group(1), '')] = m.group(2)
    return out


def retarget(rml, mood, ids):
    s = rml
    for layer, token in LAYERS.items():
        name = next((k for k in ids if k.startswith(f"{mood}_{token}_")), None)
        if not name:
            continue
        sid = ids[name]
        i = s.index(f'<StateMachineLayer name="{layer}"')
        j = s.index('</StateMachineLayer>', i)
        seg = re.sub(r'(<EntryState[^>]*><StateTransition stateToId=")[^"]+(")',
                     r'\g<1>' + sid + r'\g<2>', s[i:j], count=1)
        s = s[:i] + seg + s[j:]
    return s


def render_frames(projdir, n=FRAMES):
    os.makedirs(f"{projdir}/frames", exist_ok=True)

    def one(i):
        out = f"{projdir}/frames/f{i:04d}.png"
        subprocess.run([RIVE, ".", f"--screenshot={out}", f"--advance={i + 1}"],
                       cwd=projdir, capture_output=True)
        return out

    with ThreadPoolExecutor(max_workers=8) as ex:
        list(ex.map(one, range(n)))
    return [f"{projdir}/frames/f{i:04d}.png" for i in range(n)
            if os.path.exists(f"{projdir}/frames/f{i:04d}.png")
            and os.path.getsize(f"{projdir}/frames/f{i:04d}.png") > 20000]


def main():
    rml = open(SRC).read()
    ids = state_ids(rml)
    os.makedirs(OUTDIR, exist_ok=True)
    base = "/tmp/moodrender"
    shutil.rmtree(base, ignore_errors=True)

    for mood in MOODS:
        d = os.path.join(base, mood)
        os.makedirs(d, exist_ok=True)
        for f in ("rive.yaml", "AGENTS.md", "CLAUDE.md"):
            src = os.path.join(PROJ, f)
            if os.path.exists(src):
                shutil.copy(src, d)
        open(os.path.join(d, "scene.rml"), "w").write(retarget(rml, mood, ids))

        frames = render_frames(d)
        if len(frames) < 60:
            print(f"  {mood}: only {len(frames)} frames, skipped")
            continue

        im0 = Image.open(frames[0])
        W, H = im0.size
        box = (60, 40, W - 60, H - 30)
        seq = [Image.open(f).convert("RGB").crop(box).resize((480, 354), Image.LANCZOS)
               for f in frames]
        seq = seq + seq[::-1][1:-1]
        out = os.path.join(OUTDIR, f"dove_{mood.lower()}.gif")
        seq[0].save(out, save_all=True, append_images=seq[1:], duration=1000 / 60,
                    loop=0, optimize=True)
        print(f"  {mood:12s} {len(frames):3d} frames -> {os.path.basename(out)} "
              f"({os.path.getsize(out)//1024} KB)")


if __name__ == "__main__":
    sys.exit(main())
