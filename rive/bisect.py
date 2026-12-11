#!/usr/bin/env python3
"""Bisect which group paints over the head."""
import re
import os
import subprocess
import numpy as np
from PIL import Image

WORK = "/home/user/dove/rive/project"
SRC = os.path.join(WORK, "scene.rml")
OUTDIR = "/tmp/bisect"
os.makedirs(OUTDIR, exist_ok=True)


def drop_group(s, name):
    i = s.index(f'<Node name="{name}"')
    depth = 0
    for m in re.finditer(r'<Node\b|</Node>', s[i:]):
        depth += 1 if m.group(0) != '</Node>' else -1
        if depth == 0:
            return s[:i] + s[i + m.end():]
    return s


def cream_top(path):
    a = np.array(Image.open(path).convert('RGB'))[:400]
    return int(((abs(a[:, :, 0].astype(int) - 186) < 28) &
                (abs(a[:, :, 1].astype(int) - 183) < 28) &
                (abs(a[:, :, 2].astype(int) - 176) < 28)).sum())


src = open(SRC).read()
for drop in [None, "Body", "Tail", "Mug", "Outline", "Head"]:
    s = src if drop is None else drop_group(src, drop)
    tmp = os.path.join(WORK, "scene.rml")
    open(tmp, "w").write(s)
    out = f"{OUTDIR}/b_{drop or 'none'}.png"
    r = subprocess.run(["/tmp/rivehome/bin/rive", ".", f"--screenshot={out}", "--advance=1"],
                       capture_output=True, text=True, cwd=WORK)
    ok = "wrote" in (r.stdout + r.stderr)
    print(f"  drop={str(drop):8s} cream-in-head-zone: {cream_top(out) if ok else 'BUILD FAIL'}")

# restore
open(SRC, "w").write(src)
print("restored scene.rml")
