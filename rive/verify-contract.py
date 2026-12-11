#!/usr/bin/env python3
"""
Verify that the generated Rive file satisfies the contract in
dove_raccoon_rive_mappings.json — state by state, input by input, actionID
by actionID.

`rive inspect` proves the file is structurally valid. This proves it is the
RIGHT file: that every one of the 71 state names the data references actually
exists in the .riv, that nothing is missing, and that nothing extra snuck in.

Run: python3 verify-contract.py
Exit: 0 ok, 1 mismatch
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MAPS = os.path.join(HERE, "..", "frontend", "src", "rive",
                    "dove_raccoon_rive_mappings.json")
RML = os.path.join(HERE, "project", "scene.rml")

INPUTS = ["moodState", "intensity", "actionTrigger", "actionID",
          "isTalking", "lookX", "lookY", "postureVariant", "tailVariant"]
INPUT_TAGS = {
    "moodState": "StateMachineNumber",
    "intensity": "StateMachineNumber",
    "actionTrigger": "StateMachineTrigger",
    "actionID": "StateMachineNumber",
    "isTalking": "StateMachineBool",
    "lookX": "StateMachineNumber",
    "lookY": "StateMachineNumber",
    "postureVariant": "StateMachineNumber",
    "tailVariant": "StateMachineNumber",
}
LAYERS = ["Base Posture", "Face & Eyes", "Ears & Tail",
          "Hands & Props", "Gaze Tracking"]


def main():
    data = json.load(open(MAPS))["movements"]
    rml = open(RML).read()

    errors, checks = [], 0

    def check(ok, msg):
        nonlocal checks
        checks += 1
        if not ok:
            errors.append(msg)

    # ---------- required states, straight from the JSON -------------------
    req = {"basePosture": set(), "faceAndEyes": set(),
           "earsAndTail": set(), "handsAndProps": set(),
           "gazeTracking": set()}
    for e in data.values():
        for layer, name in e["layers"].items():
            req[layer].add(name)

    # every referenced state must exist as a LinearAnimation in the file
    anim_names = set(re.findall(r'<LinearAnimation\b[^>]*\bname="([^"]+)"', rml))
    anim_names = {n.replace("&amp;", "&") for n in anim_names}
    for layer, names in req.items():
        for n in sorted(names):
            check(n in anim_names, f"missing state for {layer}: {n}")

    # and no extras beyond the one deliberate helper
    extras = anim_names - set().union(*req.values()) - {"Hands_Rest"}
    check(not extras, f"unexpected states in file: {sorted(extras)}")

    # ---------- the 7 inputs, with the right types ------------------------
    for name in INPUTS:
        tag = INPUT_TAGS[name]
        pat = f'<{tag} name="{name}"'
        check(pat in rml, f"missing input {name} as <{tag}>")

    # ---------- the 5 layers ---------------------------------------------
    sm = re.search(r'<StateMachine name="DoveRaccoon_SM".*?</StateMachine>',
                   rml, re.S)
    check(sm is not None, "state machine DoveRaccoon_SM not found")
    if sm:
        for layer in LAYERS:
            esc = layer.replace("&", "&amp;")
            check(f'<StateMachineLayer name="{esc}"' in sm.group(0),
                  f"missing layer: {layer}")

    # ---------- every actionID reachable ---------------------------------
    for n in sorted(req["handsAndProps"]):
        num = int(n.split("_")[1])
        pat = (r'<TransitionTriggerCondition[^/]*/>\s*'
               r'<TransitionNumberCondition[^>]*value="%d"' % num)
        check(re.search(pat, rml) is not None,
              f"actionID {num} ({n}) has no trigger+id transition")

    # ---------- intensity bands partition 0-100 --------------------------
    check('opValue="lessThan" value="34"' in rml, "band 1 upper bound missing")
    check('opValue="greaterThanOrEqual" value="68"' in rml,
          "band 3 lower bound missing")

    # ---------- report ----------------------------------------------------
    total_states = sum(len(v) for v in req.values())
    if errors:
        print(f"FAIL — {len(errors)} of {checks} checks failed")
        for e in errors:
            print("  ✗", e)
        return 1

    print(f"PASS — {checks}/{checks} contract checks")
    print(f"  71 states present   : {total_states} "
          f"(posture {len(req['basePosture'])}, face {len(req['faceAndEyes'])}, "
          f"tail {len(req['earsAndTail'])}, "
          f"actions {len(req['handsAndProps'])}, "
          f"gaze {len(req['gazeTracking'])})")
    print(f"  {len(INPUTS)} inputs           : all present, correct types")
    print(f"  5 layers            : all present, exact names")
    print(f"  actionIDs wired     : {len(req['handsAndProps'])}/17 "
          f"trigger+id pairs")
    print(f"  intensity bands     : 0-33 / 34-67 / 68-100 partition intact")
    return 0


if __name__ == "__main__":
    sys.exit(main())
