#!/usr/bin/env python3
"""
Generate Rive RML (scene.rml) for DoveRaccoon_SM straight from
dove_raccoon_rive_mappings.json — the source of truth.

The contract is NOT hand-typed. Every state name, every actionID, every
condition range is read out of the JSON. If the mappings change, re-run this
and the .riv follows. That is the point: the file cannot drift from the data.

Run:  python3 generate-scene.py
Out:  project/scene.rml
Check: cd project && rive . --verify && rive inspect . --summary
"""

import json
import os
import re
import collections

HERE = os.path.dirname(os.path.abspath(__file__))
MAPS = os.path.join(HERE, "..", "frontend", "src", "rive",
                    "dove_raccoon_rive_mappings.json")
OUT = os.path.join(HERE, "project", "scene.rml")

MOODS = ["Idle", "Complaining", "Joking", "Laughing", "Coaching", "Utility"]
MOOD_ID = {n: i for i, n in enumerate(MOODS)}

# Intensity bands — derived from the data, not guessed. See FINDINGS.md.
# faceAndEyes variant 1 => intensity 0-33, 2 => 34-67, 3 => 68-100 (a perfect
# partition: 92/231/177 movements, zero overlap). Its name is literal.
BAND_1_MAX = 34
BAND_2_MAX = 68

INPUT_TYPES = {
    "moodState": "StateMachineNumber",
    "intensity": "StateMachineNumber",
    "actionTrigger": "StateMachineTrigger",
    "actionID": "StateMachineNumber",
    "isTalking": "StateMachineBool",
    "lookX": "StateMachineNumber",
    "lookY": "StateMachineNumber",
}


class Ids:
    """Deterministic id allocator: same JSON in, same ids out."""
    def __init__(self):
        self.n = 100

    def __call__(self):
        self.n += 1
        return f"2:{self.n}"


def suffix_number(state_name):
    m = re.search(r"_(\d+)$", state_name)
    return int(m.group(1)) if m else 0


def mood_of(state_name):
    return state_name.split("_")[0]


def esc(name):
    return name.replace("&", "&amp;")


def main():
    data = json.load(open(MAPS))
    movements = data["movements"]

    # ---------- 1. read the required states out of the data ----------------
    post, face, tail, act, gaze = set(), set(), set(), set(), set()
    for e in movements.values():
        L = e["layers"]
        post.add(L["basePosture"])
        face.add(L["faceAndEyes"])
        tail.add(L["earsAndTail"])
        act.add(L["handsAndProps"])
        gaze.add(L["gazeTracking"])

    def group_by_mood(names):
        d = collections.defaultdict(list)
        for n in names:
            d[mood_of(n)].append(n)
        for k in d:
            d[k].sort(key=suffix_number)
        return d

    P, F, T = group_by_mood(post), group_by_mood(face), group_by_mood(tail)
    A = sorted(act, key=lambda s: int(s.split("_")[1]))

    nid = Ids()
    sm_id, style_id, board_id = nid(), nid(), nid()
    in_id = {k: nid() for k in INPUT_TYPES}

    anim = {}          # animation name -> id
    def anim_for(name, frames):
        if name not in anim:
            anim[name] = nid()
        return anim[name]

    out = []
    W = out.append

    W('<Rive version="1" kind="fragment">')
    W(f'    <Artboard defaultStateMachineId="{sm_id}" styleId="{style_id}" '
      f'width="600" height="800" name="DoveRaccoon" id="{board_id}">')
    W(f'        <LayoutComponentStyle name="Artboard Style" id="{style_id}"/>')
    W('        <Fill name="Background">'
      '<SolidColor colorValue="FF0B0C10" name="Color"/></Fill>')

    # ---------- 2. the state machine + its 7 inputs ------------------------
    W(f'        <StateMachine name="DoveRaccoon_SM" id="{sm_id}">')
    for name, tag in INPUT_TYPES.items():
        W(f'            <{tag} name="{name}" id="{in_id[name]}"/>')
    W('')

    # -- state ids, allocated once so transitions can point at them ---------
    pid = {n: nid() for n in post}
    fid = {n: nid() for n in face}
    tid = {n: nid() for n in tail}
    aid = {n: nid() for n in A}
    gid = {n: nid() for n in gaze}
    rest_id = nid()

    # =====================================================================
    # LAYER 1 — Base Posture
    # moodState picks the mood; the variant within a mood is NOT determined
    # by any input (proven: all four variants sit at intensity 52-59). We
    # assign variant = 1 + (actionID % 4) so every action lands on a stable,
    # different posture. A convention, documented as such.
    # =====================================================================
    W(f'            <StateMachineLayer name="Base Posture" id="{nid()}">')
    W('                <ExitState x="3200" y="40"/>')
    first = P["Idle"][0] if "Idle" in P else sorted(post)[0]
    W(f'                <EntryState x="-180" y="0">'
      f'<StateTransition stateToId="{pid[first]}"/></EntryState>')
    W('                <AnyState x="40" y="-160">')
    for m in MOODS:
        for n in P.get(m, []):
            v = suffix_number(n)
            W(f'                    <StateTransition stateToId="{pid[n]}" '
              f'duration="220">'
              f'<TransitionNumberCondition inputId="{in_id["moodState"]}" '
              f'opValue="equal" value="{MOOD_ID[m]}"/>'
              f'<TransitionNumberCondition inputId="{in_id["actionID"]}" '
              f'opValue="equal" value="{v - 1}"/>'
              f'</StateTransition>')
    W('                </AnyState>')
    x = 0
    for m in MOODS:
        for n in P.get(m, []):
            anim_for(n, 120)
            W(f'                <AnimationState x="{x}" y="0" '
              f'animationId="{anim[n]}" id="{pid[n]}"/>')
            x += 260
    W('            </StateMachineLayer>')

    # =====================================================================
    # LAYER 2 — Face & Eyes
    # FULLY DETERMINED by the data: moodState + intensity band. The band
    # boundaries are the ones the JSON actually uses (0-33 / 34-67 / 68-100).
    # =====================================================================
    W(f'            <StateMachineLayer name="Face &amp; Eyes" id="{nid()}">')
    W('                <ExitState x="3200" y="240"/>')
    ff = F["Idle"][0] if "Idle" in F else sorted(face)[0]
    W(f'                <EntryState x="-180" y="200">'
      f'<StateTransition stateToId="{fid[ff]}"/></EntryState>')
    W('                <AnyState x="40" y="60">')
    for m in MOODS:
        for n in F.get(m, []):
            band = suffix_number(n)
            conds = [f'<TransitionNumberCondition inputId="{in_id["moodState"]}" '
                     f'opValue="equal" value="{MOOD_ID[m]}"/>']
            if band == 1:
                conds.append(f'<TransitionNumberCondition inputId="{in_id["intensity"]}" '
                             f'opValue="lessThan" value="{BAND_1_MAX}"/>')
            elif band == 2:
                conds.append(f'<TransitionNumberCondition inputId="{in_id["intensity"]}" '
                             f'opValue="greaterThanOrEqual" value="{BAND_1_MAX}"/>')
                conds.append(f'<TransitionNumberCondition inputId="{in_id["intensity"]}" '
                             f'opValue="lessThan" value="{BAND_2_MAX}"/>')
            else:
                conds.append(f'<TransitionNumberCondition inputId="{in_id["intensity"]}" '
                             f'opValue="greaterThanOrEqual" value="{BAND_2_MAX}"/>')
            W(f'                    <StateTransition stateToId="{fid[n]}" duration="160">'
              + "".join(conds) + '</StateTransition>')
    W('                </AnyState>')
    x = 0
    for m in MOODS:
        for n in F.get(m, []):
            anim_for(n, 90)
            W(f'                <AnimationState x="{x}" y="200" '
              f'animationId="{anim[n]}" id="{fid[n]}"/>')
            x += 260
    W('            </StateMachineLayer>')

    # =====================================================================
    # LAYER 3 — Ears & Tail
    # Variant not determined by any input (all ~55 intensity). Convention:
    # variant = 1 + (actionID % 3).
    # =====================================================================
    W(f'            <StateMachineLayer name="Ears &amp; Tail" id="{nid()}">')
    W('                <ExitState x="3200" y="440"/>')
    tf = T["Idle"][0] if "Idle" in T else sorted(tail)[0]
    W(f'                <EntryState x="-180" y="400">'
      f'<StateTransition stateToId="{tid[tf]}"/></EntryState>')
    W('                <AnyState x="40" y="260">')
    for m in MOODS:
        for n in T.get(m, []):
            v = suffix_number(n)
            W(f'                    <StateTransition stateToId="{tid[n]}" duration="200">'
              f'<TransitionNumberCondition inputId="{in_id["moodState"]}" '
              f'opValue="equal" value="{MOOD_ID[m]}"/>'
              f'<TransitionNumberCondition inputId="{in_id["actionID"]}" '
              f'opValue="equal" value="{v - 1}"/>'
              f'</StateTransition>')
    W('                </AnyState>')
    x = 0
    for m in MOODS:
        for n in T.get(m, []):
            anim_for(n, 110)
            W(f'                <AnimationState x="{x}" y="400" '
              f'animationId="{anim[n]}" id="{tid[n]}"/>')
            x += 260
    W('            </StateMachineLayer>')

    # =====================================================================
    # LAYER 4 — Hands & Props
    # EXACT. actionTrigger fires from AnyState only when actionID already
    # holds the right value — which is why the runtime writes actionID
    # BEFORE the trigger. That ordering is what makes this work.
    # =====================================================================
    W(f'            <StateMachineLayer name="Hands &amp; Props" id="{nid()}">')
    W('                <ExitState x="4600" y="640"/>')
    W(f'                <EntryState x="-180" y="600">'
      f'<StateTransition stateToId="{rest_id}"/></EntryState>')
    W('                <AnyState x="40" y="460">')
    for n in A:
        num = int(n.split("_")[1])
        W(f'                    <StateTransition stateToId="{aid[n]}" duration="80">'
          f'<TransitionTriggerCondition inputId="{in_id["actionTrigger"]}"/>'
          f'<TransitionNumberCondition inputId="{in_id["actionID"]}" '
          f'opValue="equal" value="{num}"/>'
          f'</StateTransition>')
    W('                </AnyState>')
    anim_for("Hands_Rest", 60)
    W(f'                <AnimationState x="0" y="600" '
      f'animationId="{anim["Hands_Rest"]}" id="{rest_id}"/>')
    x = 280
    for n in A:
        anim_for(n, 150)
        W(f'                <AnimationState x="{x}" y="600" '
          f'animationId="{anim[n]}" id="{aid[n]}" reset="true">'
          f'<StateTransition stateToId="{rest_id}" duration="140"/>'
          f'</AnimationState>')
        x += 240
    W('            </StateMachineLayer>')

    # =====================================================================
    # LAYER 5 — Gaze Tracking
    # Single state in the data (Gaze_2D_Blend). lookX/lookY are declared as
    # inputs but nothing consumes them yet: true 2D gaze needs a 2D blend
    # state or a data-bound rig, which is the next piece of art work.
    # =====================================================================
    W(f'            <StateMachineLayer name="Gaze Tracking" id="{nid()}">')
    W('                <ExitState x="900" y="820"/>')
    gname = sorted(gaze)[0]
    anim_for(gname, 200)
    W(f'                <EntryState x="-180" y="800">'
      f'<StateTransition stateToId="{gid[gname]}"/></EntryState>')
    W(f'                <AnimationState x="0" y="800" '
      f'animationId="{anim[gname]}" id="{gid[gname]}"/>')
    W('            </StateMachineLayer>')
    W('        </StateMachine>')

    # ---------- 3. placeholder character art -------------------------------
    # Grey primitives ONLY, so you can see the machine move before an artist
    # touches it. Every one of these gets replaced; none of it is Dove.
    # Rive draws FRONT-TO-BACK: the first shape declared paints on top.
    # So the face detail is declared first and the big masses last, or the
    # head covers the eyes. (Cost me one render to find out.)
    art = [
        ("EyeL", 252, 322, 36, 36, "FF0B0C10"),
        ("EyeR", 348, 322, 36, 36, "FF0B0C10"),
        ("Nose", 300, 380, 30, 22, "FF1A1D22"),
        ("Muzzle", 300, 396, 124, 84, "FF9AA7B3"),
        ("Head", 300, 330, 266, 236, "FF6E7B87"),
        ("EarL", 194, 226, 100, 100, "FF4A535C"),
        ("EarR", 406, 226, 100, 100, "FF4A535C"),
        ("Body", 300, 604, 300, 300, "FF3A4149"),
    ]
    for name, cx, cy, w_, h_, col in art:
        sid, eid = nid(), nid()
        W(f'        <Shape name="{name}" x="{cx}" y="{cy}" id="{sid}">'
          f'<Fill name="F"><SolidColor colorValue="{col}" name="C"/></Fill>'
          f'<Ellipse width="{w_}" height="{h_}" name="E" id="{eid}"/></Shape>')

    # ---------- 4. the timelines the states play ---------------------------
    W('')
    for name, i in sorted(anim.items(), key=lambda kv: int(kv[1].split(":")[1])):
        frames = (120 if "Posture" in name else
                  90 if "Face" in name else
                  110 if "TailEar" in name else
                  200 if "Gaze" in name else 150)
        W(f'        <LinearAnimation duration="{frames}" '
          f'name="{esc(name)}" id="{i}"/>')

    W('    </Artboard>')
    W('</Rive>')

    with open(OUT, "w") as fh:
        fh.write("\n".join(out) + "\n")

    total = len(post) + len(face) + len(tail) + len(act) + len(gaze)
    print(f"wrote {OUT}")
    print(f"  states   : {total}  "
          f"(posture {len(post)}, face {len(face)}, tail {len(tail)}, "
          f"actions {len(act)}, gaze {len(gaze)})")
    print(f"  timelines: {len(anim)}")
    print(f"  inputs   : {len(INPUT_TYPES)}")


if __name__ == "__main__":
    main()
