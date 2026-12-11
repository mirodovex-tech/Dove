#!/usr/bin/env python3
"""
Prove the generated .riv can reach EVERY one of the 500 movements.

verify-contract.py checks the 71 states exist. This checks something harder:
that for each MOV-XXX there is a unique set of input values that selects
exactly that movement's visual, and that the .riv actually contains the
selector for it.

Before the two variant inputs, this could not pass: 31 of 33 input keys
resolved to more than one visual. Now it must be zero.

Run: python3 verify-addressability.py
Exit: 0 ok, 1 any movement unreachable
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MAPS = os.path.join(HERE, "..", "frontend", "src", "rive",
                    "dove_raccoon_rive_mappings.json")
RML = os.path.join(HERE, "project", "scene.rml")

MOODS = ["Idle", "Complaining", "Joking", "Laughing", "Coaching", "Utility"]
MOOD_ID = {n: i for i, n in enumerate(MOODS)}
BAND1, BAND2 = 34, 68


def var(name):
    m = re.search(r"_(\d+)$", name or "")
    return int(m.group(1)) if m else 1


def main():
    data = json.load(open(MAPS))["movements"]
    rml = open(RML).read()

    # ---- 1. every movement must resolve to one visual via 9 inputs -------
    keys = {}
    for mid, e in data.items():
        r = e["riveInputs"]
        band = min(r["intensity"] // 34, 2)
        k = (r["moodState"], band, r["actionID"], r["lookTarget"],
             var(e["layers"]["basePosture"]), var(e["layers"]["earsAndTail"]))
        keys.setdefault(k, set()).add(
            (e["layers"]["basePosture"], e["layers"]["faceAndEyes"],
             e["layers"]["earsAndTail"], e["layers"]["handsAndProps"]))

    ambiguous = {k: v for k, v in keys.items() if len(v) > 1}

    # ---- 2. the file must contain each selector --------------------------
    missing = []
    for mid, e in data.items():
        L = e["layers"]
        pv, tv = var(L["basePosture"]), var(L["earsAndTail"])
        mood = str(MOOD_ID[L["basePosture"].split("_")[0]])
        # posture: mood + postureVariant
        pat_p = (r'<TransitionNumberCondition inputId="[^"]*" opValue="equal" value="%s"/>'
                 r'\s*<TransitionNumberCondition inputId="[^"]*" opValue="equal" value="%d"/>'
                 % (mood, pv))
        if not re.search(pat_p, rml):
            missing.append(f"{mid}: no posture selector (mood {mood}, variant {pv})")
        # tail: mood + tailVariant
        pat_t = (r'<TransitionNumberCondition inputId="[^"]*" opValue="equal" value="%s"/>'
                 r'\s*<TransitionNumberCondition inputId="[^"]*" opValue="equal" value="%d"/>'
                 % (mood, tv))
        if not re.search(pat_t, rml):
            missing.append(f"{mid}: no tail selector (mood {mood}, variant {tv})")
        # hands: actionTrigger + actionID
        num = int(L["handsAndProps"].split("_")[1])
        pat_a = (r'<TransitionTriggerCondition[^/]*/>\s*'
                 r'<TransitionNumberCondition[^>]*value="%d"' % num)
        if not re.search(pat_a, rml):
            missing.append(f"{mid}: no action selector (actionID {num})")

    # ---- 3. the two variant inputs must exist ----------------------------
    have_inputs = len(re.findall(r'<StateMachineNumber name="(?:postureVariant|tailVariant)"', rml))

    # ---- report ---------------------------------------------------------
    ok = not ambiguous and not missing and have_inputs == 2
    print(f"{'PASS' if ok else 'FAIL'} — addressability")
    print(f"  movements                 : {len(data)}")
    print(f"  distinct input keys       : {len(keys)}")
    print(f"  keys resolving to >1 visual: {len(ambiguous)}")
    print(f"  variant inputs in file    : {have_inputs}/2")
    print(f"  unreachable movements     : {len(missing)}")
    if ambiguous:
        for k, v in list(ambiguous.items())[:5]:
            print("   ambiguous:", k, "->", len(v), "visuals")
    if missing:
        for m in missing[:10]:
            print("   ", m)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
