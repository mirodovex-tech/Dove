#!/usr/bin/env python3
"""
Prove that all 71 states are actually DIFFERENT animations.

The CLI cannot push legacy state-machine inputs headlessly, so instead of
claiming the variants differ, this reads the generated scene and compares each
timeline's keyframe signature. Two states with the same signature draw the same
picture, and a movement pointed at them would be a lie.

Checks:
  - 20 postures  all distinct
  - 15 faces     all distinct
  - 18 tails     all distinct
  - 17 actions   all distinct
  - no timeline is empty (a state with no keyframes plays nothing)

Run: python3 verify-distinct-animations.py
"""
import re
import sys
import os
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
RML = os.path.join(HERE, "project", "scene.rml")

LAYERS = {
    "Posture": "basePosture",
    "Face_Band": "faceAndEyes",
    "TailEar": "earsAndTail",
    "Action_": "handsAndProps",
}


def parse(rml):
    """name -> tuple of (objectId, propertyKey, [(frame, value), ...])"""
    out = {}
    for m in re.finditer(
            r'<LinearAnimation[^>]*name="([^"]+)"[^>]*>(.*?)</LinearAnimation>',
            rml, re.S):
        name, body = m.group(1).replace("&amp;", "&"), m.group(2)
        sig = []
        for om in re.finditer(
                r'<KeyedObject objectId="([^"]+)">(.*?)</KeyedObject>', body, re.S):
            oid, obody = om.group(1), om.group(2)
            for pm in re.finditer(
                    r'<KeyedProperty propertyKey="(\d+)">(.*?)</KeyedProperty>',
                    obody, re.S):
                pk, pbody = pm.group(1), pm.group(2)
                keys = tuple(
                    (int(k.group(2)), round(float(k.group(1)), 3))
                    for k in re.finditer(
                        r'<KeyFrameDouble value="([-\d.]+)" frame="(\d+)"', pbody))
                if keys:
                    sig.append((oid, pk, keys))
        out[name] = tuple(sorted(sig))
    return out


def main():
    rml = open(RML).read()
    anims = parse(rml)
    print(f"parsed {len(anims)} timelines from scene.rml\n")

    failures = []
    for token, layer in LAYERS.items():
        names = [n for n in anims if token in n]
        sigs = defaultdict(list)
        for n in names:
            sigs[anims[n]].append(n)
        empty = [n for n in names if not anims[n]]
        dupes = {s: v for s, v in sigs.items() if len(v) > 1}
        status = "ok" if not dupes and not empty else "FAIL"
        print(f"{layer:14s} {len(names):3d} states, {len(sigs):3d} distinct  [{status}]")
        if dupes:
            for s, v in list(dupes.items())[:4]:
                failures.append(f"{layer}: identical animations -> {v}")
        if empty:
            failures.append(f"{layer}: no keyframes -> {empty}")

    if failures:
        print(f"\nFAIL — {len(failures)} problem(s)")
        for f in failures:
            print("  ✗", f)
        return 1

    total = sum(len([n for n in anims if t in n]) for t in LAYERS)
    print(f"\nPASS — all {total} states carry a distinct motion signature")
    print("       (no state is a duplicate of another, none is empty)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
