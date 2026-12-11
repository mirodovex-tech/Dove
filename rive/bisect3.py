#!/usr/bin/env python3
"""
Definitive bisect: render the real scene with one group hidden at a time by
setting opacity=0 on that node. Opacity is inherited, so opacity=0 removes the
group and everything under it without touching the structure.

Whichever group, when hidden, makes the head APPEAR is the one covering it.
"""
import os
import re
import subprocess
import numpy as np
from PIL import Image

WORK = "/home/user/dove/rive/project"
SRC = os.path.join(WORK, "scene.rml")
OUT = "/tmp/bisect"
os.makedirs(OUT, exist_ok=True)


def cream_head(path):
    """Cream-coloured pixels in the upper head region (y 60..520, x 120..900)."""
    a = np.array(Image.open(path).convert('RGB'))[60:520, 120:900]
    return int(((abs(a[:, :, 0].astype(int) - 186) < 30) &
                (abs(a[:, :, 1].astype(int) - 183) < 30) &
                (abs(a[:, :, 2].astype(int) - 176) < 30)).sum())


def render(tag):
    out = f"{OUT}/h_{tag}.png"
    r = subprocess.run(["/tmp/rivehome/bin/rive", ".", f"--screenshot={out}", "--advance=1"],
                       capture_output=True, text=True, cwd=WORK)
    if "wrote" not in (r.stdout + r.stderr):
        return None
    return cream_head(out)


src = open(SRC).read()
base = render("base")
print(f"baseline                          cream-in-head = {base}")

for g in ["Outline0", "Root"]:
    pass

for g in ["Tail", "Body", "Mug", "Head"]:
    pat = f'<Node name="{g}"'
    i = src.index(pat)
    j = src.index('>', i)
    s = src[:j] + ' opacity="0"' + src[j:]
    open(SRC, "w").write(s)
    v = render(f"no{g}")
    print(f"hide {g:8s}                       cream-in-head = {v}")

# hide the outline shape (it is a Shape, not a Node)
m = re.search(r'<Shape name="Outline0"', src)
if m:
    j = src.index('>', m.start())
    s = src[:j] + ' opacity="0"' + src[j:]
    open(SRC, "w").write(s)
    print(f"hide Outline0                     cream-in-head = {render('noOutline')}")

open(SRC, "w").write(src)
print("restored")
