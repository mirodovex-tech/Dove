#!/usr/bin/env python3
"""
One video: every state in the file, animating, with a label.

Frames are rendered 5 at a time but the Rive CLI is per-process, so this runs
~72 x 40 frames through ffmpeg-concat. Each state gets a short loop (start ->
peak -> back) so you see what the movement actually is, and the label stays on
screen for the whole clip.

  out/dove_animations.mp4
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
WORK = "/tmp/vid"

FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FRM = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"

BG, INK, DIM, ACCENT = (12, 14, 17), (240, 242, 245), (138, 146, 158), (164, 67, 56)
CROP = (30, 10, 1040, 800)          # character, without the empty artboard margin
TW, TH = 720, 560                   # canvas per frame
FPS = 24
STEPS = 18                          # sample points per state


def layers(rml):
    nm = {m.group(2): m.group(1) for m in
          re.finditer(r'<LinearAnimation[^>]*name="([^"]+)" id="([^"]+)"', rml)}
    dur = {m.group(2): int(m.group(1)) for m in
           re.finditer(r'<LinearAnimation duration="(\d+)" loopValue="1" name="([^"]+)"', rml)}
    out = []
    for lm in re.finditer(r'<StateMachineLayer name="([^"]+)"', rml):
        i = lm.start()
        j = rml.index('</StateMachineLayer>', i)
        states = [nm.get(a.group(1), '?') for a in
                  re.finditer(r'<AnimationState [^>]*animationId="([^"]+)" id="([^"]+)"', rml[i:j])]
        ids = {nm.get(a.group(1), '?'): a.group(2) for a in
               re.finditer(r'<AnimationState [^>]*animationId="([^"]+)" id="([^"]+)"', rml[i:j])}
        out.append((lm.group(1), ids, states))
    return out, dur


def retarget(rml, layer_name, sid, all_layers):
    """Point one layer at `sid`; leave every other layer at its default entry."""
    s = rml
    i = s.index(f'<StateMachineLayer name="{layer_name}"')
    j = s.index('</StateMachineLayer>', i)
    seg = re.sub(r'(<EntryState[^>]*><StateTransition stateToId=")[^"]+(")',
                 r'\g<1>' + sid + r'\g<2>', s[i:j], count=1)
    return s[:i] + seg + s[j:]


def pretty(st, layer):
    if st.startswith("Action"):
        return st.replace("_", "-")
    if st == "Hands_Rest":
        return "Rest (mug down)"
    mood, _, v = st.rpartition("_")
    tag = {"Base Posture": "POSTURE", "Face &amp; Eyes": "FACE",
           "Ears &amp; Tail": "TAIL / EARS", "Hands &amp; Props": "ACTION"}.get(layer, "")
    return f"{mood.replace('_', ' ')}  ·  v{v}   [{tag}]"


def render_state(i_state, rml, layer, sid, frames, label, sub):
    d = os.path.join(WORK, f"s{i_state:03d}")
    os.makedirs(os.path.join(d, "f"), exist_ok=True)
    if os.path.exists(os.path.join(PROJ, "rive.yaml")):
        shutil.copy(os.path.join(PROJ, "rive.yaml"), d)
    open(os.path.join(d, "scene.rml"), "w").write(rml)

    def one(k):
        p = os.path.join(d, "f", f"{k:03d}.png")
        subprocess.run([RIVE, ".", f"--screenshot={p}", f"--advance={frames[k]}"],
                       cwd=d, capture_output=True)
        return p

    with ThreadPoolExecutor(max_workers=6) as ex:
        list(ex.map(one, range(len(frames))))

    fT = ImageFont.truetype(FB, 30)
    fS = ImageFont.truetype(FR, 15)
    fN = ImageFont.truetype(FRM, 13)
    for k in range(len(frames)):
        src = os.path.join(d, "f", f"{k:03d}.png")
        if not os.path.exists(src) or os.path.getsize(src) < 20000:
            return None
        im = Image.open(src).convert("RGB").crop(CROP)
        sc = min(TW / im.width, TH / im.height)
        im = im.resize((int(im.width * sc), int(im.height * sc)), Image.LANCZOS)
        canvas = Image.new("RGB", (TW, TH + 92), BG)
        canvas.paste(im, ((TW - im.width) // 2, (TH - im.height) // 2))
        dr = ImageDraw.Draw(canvas)
        dr.text((16, TH + 16), label, font=fT, fill=INK)
        dr.text((16, TH + 56), sub, font=fS, fill=DIM)
        dr.text((TW - 16, TH + 20), f"{i_state:02d}", font=fN, fill=ACCENT, anchor="ra")
        dr.line([(16, TH + 6), (TW - 16, TH + 6)], fill=(40, 44, 51), width=1)
        canvas.save(os.path.join(d, f"c{k:03d}.png"))
    return d


def main():
    rml = open(SRC).read()
    lay, dur = layers(rml)
    os.makedirs(OUT, exist_ok=True)
    shutil.rmtree(WORK, ignore_errors=True)

    # order: postures, face, tail, actions
    order = {"Base Posture": 0, "Face &amp; Eyes": 1, "Ears &amp; Tail": 2, "Hands &amp; Props": 3}
    jobs = []
    for layer, ids, states in lay:
        if layer == "Gaze Tracking":
            continue
        for st in states:
            jobs.append((layer, st, ids[st]))
    jobs.sort(key=lambda j: (order.get(j[0], 9), j[1]))

    total = len(jobs)
    print(f"{total} states to render")
    seqdir = "/tmp/vid/seq"
    os.makedirs(seqdir, exist_ok=True)
    n = 0
    for idx, (layer, st, sid) in enumerate(jobs):
        s = retarget(rml, layer, sid, lay)
        d = dur.get(st, 120)
        # ping-pong through the timeline: 0 -> end -> 0
        frames = [round(d * t) for t in
                  [i / (STEPS - 1) for i in range(STEPS)]]
        frames = frames + frames[-2::-1]
        ddir = render_state(idx, s, layer, sid, frames, pretty(st, layer),
                            f"frames 0–{d}  ·  {os.path.basename(PROJ)}/scene.rml")
        if not ddir:
            print(f"  skip {st}")
            continue
        for k in range(len(frames)):
            os.link(f"{ddir}/c{k:03d}.png", f"{seqdir}/{n:05d}.png")
            n += 1
        print(f"  [{idx+1:2d}/{total}] {st:24s} {len(frames)} f", flush=True)

    print(f"encoding {n} frames ...")
    mp4 = os.path.join(OUT, "dove_animations.mp4")
    subprocess.run(["ffmpeg", "-y", "-framerate", str(FPS), "-i", f"{seqdir}/%05d.png",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "26",
                    "-preset", "medium", "-movflags", "+faststart", mp4],
                   capture_output=True)
    print(f"wrote {mp4}  {os.path.getsize(mp4)//1024} KB")


if __name__ == "__main__":
    sys.exit(main())
