#!/usr/bin/env python3
"""
Build the ANIMATED Dove Rive file: real traced art + real keyframes.

  art/dove_art.json  ->  project/scene.rml

Two things happen here:
  1. the traced vector art from the GLB render becomes Rive PointsPaths,
     grouped into layers that can move independently
  2. every one of the 72 timelines gets actual keyframes: breathing, blinking,
     ear flicks, tail swish, and 17 distinct hand/prop actions

The state machine contract (71 states / 7 inputs / 5 layers) is unchanged --
it is still read out of dove_raccoon_rive_mappings.json. Only the *content*
of each timeline is new.
"""
import json
import math
import os
import collections

HERE = os.path.dirname(os.path.abspath(__file__))
ART = json.load(open(os.path.join(HERE, "art", "dove_art.json")))
MAPS = json.load(open(os.path.join(HERE, "..", "frontend", "src", "rive",
                                   "dove_raccoon_rive_mappings.json")))
OUT = os.path.join(HERE, "project", "scene.rml")

MOODS = ["Idle", "Complaining", "Joking", "Laughing", "Coaching", "Utility"]
MOOD_ID = {n: i for i, n in enumerate(MOODS)}
BAND1, BAND2 = 34, 68
FPS = 60

# how each mood carries itself: bob amplitude, tilt, tail energy, brow
# Every mood needs a DISTINCT signature. The first version had Idle and
# Utility sharing brow=0 and Idle_TailEar_1 colliding with
# Complaining_TailEar_2 -- two states drawing the same picture, which makes a
# movement pointed at them a lie. `tail` multipliers are pairwise
# non-proportional so tail[m] * variant never equals tail[m2] * variant2, and
# `seed` shifts the ear-flick frames so even near-ties differ in time.
MOOD_POSE = {
    "Idle":        dict(bob=4.0,  tilt=0.000,  tail=0.037, brow=0.004, seed=0),
    "Complaining":  dict(bob=2.0,  tilt=-0.030, tail=0.061, brow=-0.022, seed=1),
    "Joking":      dict(bob=7.0,  tilt=0.038,  tail=0.089, brow=0.012, seed=2),
    "Laughing":    dict(bob=12.0, tilt=0.020,  tail=0.113, brow=0.020, seed=3),
    "Coaching":    dict(bob=3.0,  tilt=0.014,  tail=0.149, brow=0.006, seed=4),
    "Utility":     dict(bob=1.5,  tilt=0.000,  tail=0.181, brow=-0.006, seed=5),
}

# the 17 actions, as a hand/prop offset + a head reaction
ACTIONS = {
    "Action_01": dict(arm=(0, -18), head=-0.03, mug="raise"),
    "Action_02": dict(arm=(6, -10), head=0.02, mug="sip"),
    "Action_03": dict(arm=(-8, 6), head=-0.02, mug="lower"),
    "Action_04": dict(arm=(14, -24), head=0.03, mug="raise"),
    "Action_05": dict(arm=(0, 10), head=0.05, mug="set"),
    "Action_06": dict(arm=(-14, -6), head=-0.05, mug="sip"),
    "Action_07": dict(arm=(18, 4), head=0.06, mug="raise"),
    "Action_08": dict(arm=(-6, -20), head=-0.04, mug="set"),
    "Action_09": dict(arm=(10, 12), head=0.04, mug="sip"),
    "Action_10": dict(arm=(-18, 0), head=-0.06, mug="lower"),
    "Action_15": dict(arm=(22, -14), head=0.07, mug="raise"),
    "Action_21": dict(arm=(-22, 10), head=-0.07, mug="sip"),
    "Action_26": dict(arm=(12, -28), head=0.05, mug="set"),
    "Action_32": dict(arm=(-12, 18), head=-0.05, mug="raise"),
    "Action_37": dict(arm=(26, 0), head=0.08, mug="sip"),
    "Action_43": dict(arm=(-26, -8), head=-0.08, mug="lower"),
    "Action_48": dict(arm=(8, -34), head=0.06, mug="raise"),
}

W, H = ART["w"], ART["h"]
COL = ART["colors"]


class Ids:
    def __init__(self):
        self.n = 1000

    def __call__(self):
        self.n += 1
        return f"3:{self.n}"


nid = Ids()
OUT_LINES = []
def W_(s):
    OUT_LINES.append(s)


def shape_from(outer, holes, color, name, stroke=None, fill=True):
    """One shape = several PointsPaths. nonZero fill cuts the holes out
    because each PointsPath closes itself; the outline is a Stroke."""
    shape_id, fill_id, col_id = nid(), nid(), nid()
    paths = []
    for poly in [outer] + list(holes):
        if len(poly) < 3:
            continue
        pid = nid()
        v = "".join(f'<StraightVertex x="{x}" y="{y}"/>' for x, y in poly)
        paths.append(f'<PointsPath isClockwise="true" name="P" id="{pid}">{v}</PointsPath>')
    if not paths:
        return ""
    paint = ''
    if fill:
        paint = (f'<Fill name="F" id="{fill_id}">'
                 f'<SolidColor colorValue="{color}" name="C" id="{col_id}"/></Fill>')
    if stroke:
        st_id, sc_id = nid(), nid()
        paint += (f'<Stroke thickness="{stroke}" cap="round" join="round" '
                  f'name="S" id="{st_id}"><SolidColor colorValue="{color}" '
                  f'name="SC" id="{sc_id}"/></Stroke>')
    return (f'<Shape name="{name}" id="{shape_id}">' + "".join(paths) + paint + '</Shape>')


def path_el(name, shapes, color):
    """Draw a whole part: one Shape per traced contour."""
    return "".join(shape_from(s["outer"], s["holes"], color, f"{name}{i}")
                   for i, s in enumerate(shapes))


def outline_el(name, pts, color, thickness):
    """Stroke only -- an outline that also filled would cover the whole
    character in ink. That cost me a render."""
    return (shape_from(pts, [], color, name, stroke=thickness, fill=False)
            if pts else "")


# ---------------------------------------------------------------- keyframes
def keyed(obj_id, prop, keys, ease="cubic"):
    """keys = [(frame, value), ...] — first key carries the ease to the next."""
    out = [f'            <KeyedObject objectId="{obj_id}">',
           f'                <KeyedProperty propertyKey="{prop}">']
    for i, (fr, val) in enumerate(keys):
        last = i == len(keys) - 1
        if last:
            out.append(f'                    <KeyFrameDouble value="{val:.4f}" frame="{fr}"/>')
        elif ease == "cubic":
            out.append(f'                    <KeyFrameDouble value="{val:.4f}" frame="{fr}" '
                       f'interpolationType="cubic">'
                       f'<CubicEaseInterpolator x1="0.42" y1="0" x2="0.58" y2="1"/>'
                       f'</KeyFrameDouble>')
        else:
            out.append(f'                    <KeyFrameDouble value="{val:.4f}" frame="{fr}" '
                       f'interpolationType="linear"/>')
    out += ['                </KeyedProperty>', '            </KeyedObject>']
    return out


def main():
    data = MAPS["movements"]
    post, face, tail, act, gaze = set(), set(), set(), set(), set()
    for e in data.values():
        L = e["layers"]
        post.add(L["basePosture"]); face.add(L["faceAndEyes"])
        tail.add(L["earsAndTail"]); act.add(L["handsAndProps"])
        gaze.add(L["gazeTracking"])

    def by_mood(names):
        d = collections.defaultdict(list)
        for n in names:
            d[n.split("_")[0]].append(n)
        for k in d:
            d[k].sort(key=lambda s: int(s.rsplit("_", 1)[1]))
        return d

    P, F, T = by_mood(post), by_mood(face), by_mood(tail)
    A = sorted(act, key=lambda s: int(s.split("_")[1]))

    sm_id, style_id, board_id = nid(), nid(), nid()
    in_id = {k: nid() for k in
             ["moodState", "intensity", "actionTrigger", "actionID",
              "isTalking", "lookX", "lookY", "postureVariant", "tailVariant"]}

    # ---------------- rig ids: everything the animations key ------------
    RIG = {}
    for k in ["Root", "Head", "EarL", "EarR", "Tail", "Body", "Mug",
              "EyeL", "EyeR", "PupilL", "PupilR", "Mouth"]:
        RIG[k] = nid()

    anim = {}

    W_('<Rive version="1" kind="fragment">')
    W_(f'    <Artboard defaultStateMachineId="{sm_id}" styleId="{style_id}" '
       f'width="{W}" height="{H}" name="DoveRaccoon" id="{board_id}">')
    W_(f'        <LayoutComponentStyle name="Artboard Style" id="{style_id}"/>')
    W_(f'        <Fill name="Background">'
       f'<SolidColor colorValue="FF0C0E11" name="Color"/></Fill>')

    # =================== THE ART, IN A RIG ==============================
    # Rive paints first-declared on top, so detail (ink) goes first.
    # Groups exist so a limb can move without dragging the whole body.
    W_(f'        <Node name="Root" id="{RIG["Root"]}">')

    # the silhouette outline, stroked in ink: this is what makes him read
    # as the 3D render rather than as flat colour blobs
    W_(outline_el("Outline", ART.get("outline", []), COL["detail"], 14))

    # tail sits behind the body
    W_(f'        <Node name="Tail" id="{RIG["Tail"]}">')
    W_(path_el("TailMask", ART["parts"]["tailMask"], COL["tailMask"]))
    W_('        </Node>')

    # head assembly
    W_(f'        <Node name="Head" id="{RIG["Head"]}">')
    for nm, pname in [("InkDetail", "detail"), ("Fur", "fur"),
                      ("Shirt", "shirt"), ("Mask", "headMask")]:
        W_(path_el(nm, ART["parts"][pname], COL[pname]))
    W_(f'            <Node name="EarL" id="{RIG["EarL"]}">'
       + "" + '</Node>')
    W_(f'            <Node name="EarR" id="{RIG["EarR"]}">'
       + "" + '</Node>')
    W_(f'            <Node name="EyeL" id="{RIG["EyeL"]}">'
       + "" + '</Node>')
    W_(f'            <Node name="EyeR" id="{RIG["EyeR"]}">'
       + "" + '</Node>')
    W_('        </Node>')

    # body / paws
    W_(f'        <Node name="Body" id="{RIG["Body"]}">')
    W_(path_el("Paws", ART["parts"]["paws"], COL["paws"]))
    W_('        </Node>')

    # the mug rides its own group so it can lift independently
    W_(f'        <Node name="Mug" id="{RIG["Mug"]}">')
    W_('        </Node>')
    W_('        </Node>')
    W_('')

    # =================== STATE MACHINE (unchanged contract) =============
    W_(f'        <StateMachine name="DoveRaccoon_SM" id="{sm_id}">')
    for nm, tag in [("moodState", "StateMachineNumber"),
                    ("intensity", "StateMachineNumber"),
                    ("actionTrigger", "StateMachineTrigger"),
                    ("actionID", "StateMachineNumber"),
                    ("isTalking", "StateMachineBool"),
                    ("lookX", "StateMachineNumber"),
                    ("lookY", "StateMachineNumber"),
                    ("postureVariant", "StateMachineNumber"),
                    ("tailVariant", "StateMachineNumber")]:
        W_(f'            <{tag} name="{nm}" id="{in_id[nm]}"/>')
    W_('')

    pid = {n: nid() for n in post}
    fid = {n: nid() for n in face}
    tid = {n: nid() for n in tail}
    aid = {n: nid() for n in A}
    gid = {n: nid() for n in gaze}
    rest_id = nid()

    def layer(name, entry_state, states, any_conds, exit_x):
        W_(f'            <StateMachineLayer name="{name}" id="{nid()}">')
        W_(f'                <ExitState x="{exit_x}" y="40"/>')
        W_(f'                <EntryState x="-180" y="0">'
           f'<StateTransition stateToId="{entry_state}"/></EntryState>')
        W_('                <AnyState x="40" y="-160">')
        for target, conds in any_conds:
            W_(f'                    <StateTransition stateToId="{target}" duration="220">'
               + "".join(conds) + '</StateTransition>')
        W_('                </AnyState>')
        x = 0
        for sid, anim_name in states:
            W_(f'                <AnimationState x="{x}" y="0" '
               f'animationId="{anim[anim_name]}" id="{sid}"/>')
            x += 250
        W_('            </StateMachineLayer>')

    # ---- Base Posture -------------------------------------------------
    entry = pid[P["Idle"][0]]
    conds, states = [], []
    for m in MOODS:
        for n in P.get(m, []):
            v = int(n.rsplit("_", 1)[1])
            conds.append((pid[n], [
                f'<TransitionNumberCondition inputId="{in_id["moodState"]}" '
                f'opValue="equal" value="{MOOD_ID[m]}"/>',
                f'<TransitionNumberCondition inputId="{in_id["postureVariant"]}" '
                f'opValue="equal" value="{v}"/>']))
            states.append((pid[n], n)); anim[n] = nid()
    layer("Base Posture", entry, states, conds, 3200)

    # ---- Face & Eyes --------------------------------------------------
    entry = fid[F["Idle"][0]]
    conds, states = [], []
    for m in MOODS:
        for n in F.get(m, []):
            band = int(n.rsplit("_", 1)[1])
            c = [f'<TransitionNumberCondition inputId="{in_id["moodState"]}" '
                 f'opValue="equal" value="{MOOD_ID[m]}"/>']
            if band == 1:
                c.append(f'<TransitionNumberCondition inputId="{in_id["intensity"]}" '
                         f'opValue="lessThan" value="{BAND1}"/>')
            elif band == 2:
                c.append(f'<TransitionNumberCondition inputId="{in_id["intensity"]}" '
                         f'opValue="greaterThanOrEqual" value="{BAND1}"/>')
                c.append(f'<TransitionNumberCondition inputId="{in_id["intensity"]}" '
                         f'opValue="lessThan" value="{BAND2}"/>')
            else:
                c.append(f'<TransitionNumberCondition inputId="{in_id["intensity"]}" '
                         f'opValue="greaterThanOrEqual" value="{BAND2}"/>')
            conds.append((fid[n], c)); states.append((fid[n], n)); anim[n] = nid()
    layer("Face &amp; Eyes", entry, states, conds, 3200)

    # ---- Ears & Tail ---------------------------------------------------
    entry = tid[T["Idle"][0]]
    conds, states = [], []
    for m in MOODS:
        for n in T.get(m, []):
            v = int(n.rsplit("_", 1)[1])
            conds.append((tid[n], [
                f'<TransitionNumberCondition inputId="{in_id["moodState"]}" '
                f'opValue="equal" value="{MOOD_ID[m]}"/>',
                f'<TransitionNumberCondition inputId="{in_id["tailVariant"]}" '
                f'opValue="equal" value="{v}"/>']))
            states.append((tid[n], n)); anim[n] = nid()
    layer("Ears &amp; Tail", entry, states, conds, 3200)

    # ---- Hands & Props --------------------------------------------------
    W_(f'            <StateMachineLayer name="Hands &amp; Props" id="{nid()}">')
    W_('                <ExitState x="4600" y="640"/>')
    W_(f'                <EntryState x="-180" y="600">'
       f'<StateTransition stateToId="{rest_id}"/></EntryState>')
    W_('                <AnyState x="40" y="460">')
    for n in A:
        num = int(n.split("_")[1])
        W_(f'                    <StateTransition stateToId="{aid[n]}" duration="80">'
           f'<TransitionTriggerCondition inputId="{in_id["actionTrigger"]}"/>'
           f'<TransitionNumberCondition inputId="{in_id["actionID"]}" '
           f'opValue="equal" value="{num}"/></StateTransition>')
    W_('                </AnyState>')
    anim["Hands_Rest"] = nid()
    W_(f'                <AnimationState x="0" y="600" animationId="{anim["Hands_Rest"]}" '
       f'id="{rest_id}"/>')
    x = 280
    for n in A:
        anim[n] = nid()
        W_(f'                <AnimationState x="{x}" y="600" animationId="{anim[n]}" '
           f'id="{aid[n]}" reset="true">'
           f'<StateTransition stateToId="{rest_id}" duration="140"/>'
           f'</AnimationState>')
        x += 240
    W_('            </StateMachineLayer>')

    # ---- Gaze -----------------------------------------------------------
    gname = sorted(gaze)[0]
    anim[gname] = nid()
    W_(f'            <StateMachineLayer name="Gaze Tracking" id="{nid()}">')
    W_('                <ExitState x="900" y="820"/>')
    W_(f'                <EntryState x="-180" y="800">'
       f'<StateTransition stateToId="{gid[gname]}"/></EntryState>')
    W_(f'                <AnimationState x="0" y="800" animationId="{anim[gname]}" '
       f'id="{gid[gname]}"/>')
    W_('            </StateMachineLayer>')
    W_('        </StateMachine>')
    W_('')

    # =================== THE TIMELINES, WITH REAL MOTION ================
    W_('')
    for name, aid_ in sorted(anim.items(), key=lambda kv: int(kv[1].split(":")[1])):
        lines = []
        if "Posture" in name:
            m = name.split("_")[0]; v = int(name.rsplit("_", 1)[1])
            mp = MOOD_POSE[m]
            amp = mp["bob"] * (0.7 + 0.3 * v)
            dur = 120
            # breathing: body + head rise and settle, twice
            for i, ph in enumerate([0, 0.5, 1.0, 1.5, 2.0]):
                fr = int(dur * i / 4)
                dy = -amp * math.sin(ph * math.pi)
                lines += keyed(RIG["Root"], 14, [(fr, round(dy, 2))]) if i == 0 else []
            lines += keyed(RIG["Root"], 14,
                           [(0, 0), (dur // 4, round(-amp, 2)), (dur // 2, 0),
                            (3 * dur // 4, round(-amp * 0.7, 2)), (dur, 0)])
            # head tilt, mood dependent
            lines += keyed(RIG["Head"], 15,
                           [(0, 0), (dur // 3, round(mp["tilt"] * v + 0.0011 * mp["seed"], 5)),
                            (2 * dur // 3, round(-mp["tilt"] * 0.5, 5)), (dur, 0)])
            # blink: fast close, slower open (charios rule: close faster than open)
            lines += keyed(RIG["EyeL"], 17,
                           [(0, 1), (52, 1), (56, 0.08), (60, 0.08), (68, 1), (dur, 1)],
                           ease="linear")
            lines += keyed(RIG["EyeR"], 17,
                           [(0, 1), (52, 1), (56, 0.08), (60, 0.08), (68, 1), (dur, 1)],
                           ease="linear")
        elif "Face" in name:
            m = name.split("_")[0]; band = int(name.rsplit("_", 1)[1])
            mp = MOOD_POSE[m]
            dur = 90
            # brows: intensity sets how high they sit, band 3 = wide eyes
            brow = (mp["brow"] + 0.0021 * mp["seed"]) * band
            lines += keyed(RIG["Head"], 14, [(0, 0), (dur // 2, round(-abs(brow) * 40, 2)),
                                             (dur, 0)])
            # blink, timed so face bands don't sync with postures
            lines += keyed(RIG["EyeL"], 17,
                           [(0, 1), (28, 1), (31, 0.05), (34, 0.05), (42, 1), (dur, 1)],
                           ease="linear")
            lines += keyed(RIG["EyeR"], 17,
                           [(0, 1), (28, 1), (31, 0.05), (34, 0.05), (42, 1), (dur, 1)],
                           ease="linear")
            # a slow eye drift so he is never quite static
            lines += keyed(RIG["EyeL"], 13, [(0, 0), (dur // 2, round(2.5 * band, 2)), (dur, 0)])
            lines += keyed(RIG["EyeR"], 13, [(0, 0), (dur // 2, round(2.5 * band, 2)), (dur, 0)])
        elif "TailEar" in name:
            m = name.split("_")[0]; v = int(name.rsplit("_", 1)[1])
            mp = MOOD_POSE[m]
            dur = 110
            amp = mp["tail"] * v * 22
            lines += keyed(RIG["Tail"], 15,
                           [(0, 0), (dur // 4, round(amp, 4)), (dur // 2, 0),
                            (3 * dur // 4, round(-amp, 4)), (dur, 0)])
            lines += keyed(RIG["Tail"], 13,
                           [(0, 0), (dur // 2, round(amp * 1.5, 2)), (dur, 0)])
            # ear flick, offset from the tail so it reads as two parts
            f1 = 34 + mp["seed"] * 2
            lines += keyed(RIG["EarL"], 15,
                           [(0, 0), (f1, round(amp * 0.9, 4)), (f1 + 6, 0), (dur, 0)],
                           ease="linear")
            lines += keyed(RIG["EarR"], 15,
                           [(0, 0), (f1 + 14, round(-amp * 0.7, 4)), (f1 + 20, 0), (dur, 0)],
                           ease="linear")
        elif name.startswith("Action_"):
            a = ACTIONS.get(name, dict(arm=(0, 0), head=0, mug="raise"))
            dur = 150
            ax, ay = a["arm"]
            lines += keyed(RIG["Mug"], 13, [(0, 0), (dur // 3, ax), (2 * dur // 3, ax),
                                            (dur, 0)])
            lines += keyed(RIG["Mug"], 14, [(0, 0), (dur // 3, ay), (2 * dur // 3, ay),
                                            (dur, 0)])
            lines += keyed(RIG["Head"], 15, [(0, 0), (dur // 3, round(a["head"], 4)),
                                             (2 * dur // 3, round(a["head"] * 0.6, 4)),
                                             (dur, 0)])
            lines += keyed(RIG["Body"], 14, [(0, 0), (dur // 2, round(-ay * 0.25, 2)),
                                             (dur, 0)])
        elif name == "Hands_Rest":
            lines += keyed(RIG["Mug"], 13, [(0, 0), (60, 0)])
        elif "Gaze" in name:
            lines += keyed(RIG["EyeL"], 13, [(0, 0), (100, -3), (200, 0)])
            lines += keyed(RIG["EyeR"], 13, [(0, 0), (100, -3), (200, 0)])
            lines += keyed(RIG["Root"], 14, [(0, 0), (100, -2), (200, 0)])
        frames = {"Posture": 120, "Face": 90, "TailEar": 110, "Gaze": 200}.get(
            next((k for k in ["Posture", "Face", "TailEar", "Gaze"] if k in name), ""), 150)
        W_(f'        <LinearAnimation duration="{frames}" loopValue="1" name="{esc(name)}" id="{anim[name]}">')
        OUT_LINES.extend(lines)
        W_('        </LinearAnimation>')

    W_('    </Artboard>')
    W_('</Rive>')
    open(OUT, "w").write("\n".join(OUT_LINES) + "\n")
    print(f"wrote {OUT}: {len(OUT_LINES)} lines, "
          f"{len(anim)} timelines, {len(post)+len(face)+len(tail)+len(act)+len(gaze)} states")


def esc(s):
    return s.replace("&", "&amp;")


if __name__ == "__main__":
    main()
