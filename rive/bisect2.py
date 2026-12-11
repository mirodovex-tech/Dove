#!/usr/bin/env python3
"""Is the state machine what kills the head? Render the scene with it disabled."""
import os
import re
import subprocess
import numpy as np
from PIL import Image

WORK = "/home/user/dove/rive/project"
SRC = os.path.join(WORK, "scene.rml")
src = open(SRC).read()


def cream_top(path):
    a = np.array(Image.open(path).convert('RGB'))[:400]
    return int(((abs(a[:, :, 0].astype(int) - 186) < 28) &
                (abs(a[:, :, 1].astype(int) - 183) < 28) &
                (abs(a[:, :, 2].astype(int) - 176) < 28)).sum())


def shot(name):
    out = f"/tmp/bisect/s_{name}.png"
    r = subprocess.run(["/tmp/rivehome/bin/rive", ".", f"--screenshot={out}", "--advance=1"],
                       capture_output=True, text=True, cwd=WORK)
    ok = "wrote" in (r.stdout + r.stderr)
    return cream_top(out) if ok else None, (r.stdout + r.stderr)


# 1: no default state machine
s = re.sub(r'defaultStateMachineId="[^"]*" ', '', src, count=1)
open(SRC, "w").write(s)
c, log = shot("nosm")
print(f"no default state machine : cream={c}")

# 2: state machine present but no layers (so nothing animates)
open(SRC, "w").write(src)
c2, _ = shot("full")
print(f"full scene (baseline)    : cream={c2}")

open(SRC, "w").write(src)
print("restored")
