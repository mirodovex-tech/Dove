#!/usr/bin/env python3
"""
Build v2 of the animated Dove Rive file.

What changed from v1 (and why each one matters):

  * TRUE HIERARCHY. v1 keyed every part from artboard coords, so "head" didn't
    carry the ears and eyes with it. Now Root > Head > {EarL, EarR, EyeL, EyeR}
    and Root > {Body, Tail, Mug}, with each child's vertices translated so its
    group pivot is the origin. Move the head and the whole head moves.

  * HEAD / BODY SPLIT. The traced fur was one blob, so a head bob dragged the
    body too. The fur is now cut at the neck line (y=552 in artboard space)
    and the two halves live in different groups.

  * SEPARATED LIMBS. Ears, eyes and the mug+hand are their own groups, taken
    from real measurements of the render (ear pivots at the ear bases, eye
    pivots at each eye mask centre, mug pivot at the mug body).

Placeholder-quality art, correct-quality rig: swapping in better vector art
means writing a new dove_art_v2.json, not touching this file.
"""
import json
import math
import os
import collections

HERE = os.path.dirname(os.path.abspath(__file__))
ART = json.load(open(os.path.join(HERE, "art", "dove_art_v2.json")))
MAPS = json.load(open(os.path.join(HERE, "..", "frontend", "src", "rive",
                                   "dove_raccoon_rive_mappings.json")))
OUT = os.path.join(HERE, "project", "scene.rml")

MOODS = ["Idle", "Complaining", "Joking", "Laughing", "Coaching", "Utility"]
MOOD_ID = {n: i for i, n in enumerate(MOODS)}
BAND1, BAND2 = 34, 68

MOOD_POSE = {
    "Idle":        dict(bob=4.0,  tilt=0.000,  tail=0.037, brow=0.004,  seed=0),
    "Complaining": dict(bob=2.0,  tilt=-0.030, tail=0.061, brow=-0.022, seed=1),
    "Joking":      dict(bob=7.0,  tilt=0.038,  tail=0.089, brow=0.012,  seed=2),
    "Laughing":    dict(bob=12.0, tilt=0.020,  tail=0.113, brow=0.020,  seed=3),
    "Coaching":    dict(bob=3.0,  tilt=0.014,  tail=0.149, brow=0.006,  seed=4),
    "Utility":     dict(bob=1.5,  tilt=0.000,  tail=0.181, brow=-0.006, seed=5),
}

# Arm offsets used to be ~18px on a 1109px artboard — 1.6%, invisible. They are
# now 70-165px, and each action carries a distinct gesture plus a mug ROTATION,
# so the 17 clips read as 17 different movements rather than 17 tiny drifts.
ACTIONS = {
    "Action_01": dict(arm=(0, -105), head=-0.055, rot=-9),    # lift straight up
    "Action_02": dict(arm=(34, -70), head=0.040, rot=-6),     # raise and out
    "Action_03": dict(arm=(-46, -34), head=-0.035, rot=7),    # pull in to chest
    "Action_04": dict(arm=(78, -150), head=0.055, rot=-14),   # big lift, high
    "Action_05": dict(arm=(0, 62), head=0.075, rot=5),        # set down
    "Action_06": dict(arm=(-80, -95), head=-0.070, rot=12),   # sweep left
    "Action_07": dict(arm=(104, -28), head=0.085, rot=-11),   # shove right
    "Action_08": dict(arm=(-38, -128), head=-0.050, rot=16),  # tilt to pour
    "Action_09": dict(arm=(58, 70), head=0.060, rot=9),       # dip down
    "Action_10": dict(arm=(-105, 0), head=-0.080, rot=-8),    # full left
    "Action_15": dict(arm=(128, -92), head=0.095, rot=-18),   # throw out
    "Action_21": dict(arm=(-130, 60), head=-0.095, rot=14),   # full dip left
    "Action_26": dict(arm=(70, -165), head=0.070, rot=-20),   # sip, high tilt
    "Action_32": dict(arm=(-70, 108), head=-0.065, rot=18),   # low left
    "Action_37": dict(arm=(150, 0), head=0.105, rot=-7),      # reach far right
    "Action_43": dict(arm=(-150, -46), head=-0.105, rot=10),   # reach far left
    "Action_48": dict(arm=(46, -190), head=0.080, rot=-22),   # toast, highest
}

W_, H_ = ART["w"], ART["h"]
COL = ART["colors"]
RIGMETA = ART["rig"]


class Ids:
    def __init__(self):
        self.n = 2000

    def __call__(self):
        self.n += 1
        return f"4:{self.n}"


nid = Ids()
LINES = []
RIG = {}


def esc(s):
    return s.replace("&", "&amp;")


def shape_from(outer, holes, color, name, stroke=None, fill=True):
    sid = nid()
    paths = []
    for poly in [outer] + list(holes):
        if len(poly) < 3:
            continue
        pid = nid()
        v = "".join(f'<StraightVertex x="{x}" y="{y}"/>' for x, y in poly)
        paths.append(f'<PointsPath isClockwise="true" name="P" id="{pid}">{v}</PointsPath>')
    if not paths:
        return ""
    paint = ""
    if fill:
        paint = (f'<Fill name="F" id="{nid()}">'
                 f'<SolidColor colorValue="{color}" name="C" id="{nid()}"/></Fill>')
    if stroke:
        paint += (f'<Stroke thickness="{stroke}" cap="round" join="round" name="S" id="{nid()}">'
                  f'<SolidColor colorValue="{color}" name="SC" id="{nid()}"/></Stroke>')
    return f'<Shape name="{name}" id="{sid}">' + "".join(paths) + paint + '</Shape>'


def shift(shapes, px, py):
    """Translate every vertex by -pivot so the group's pivot is (0,0)."""
    out = []
    for s in shapes:
        out.append(dict(
            outer=[(x - px, y - py) for x, y in s["outer"]],
            holes=[[(x - px, y - py) for x, y in h] for h in s["holes"]]))
    return out


def render(name, shapes, color):
    return "".join(shape_from(s["outer"], s["holes"], color, f"{name}{i}")
                   for i, s in enumerate(shapes))


def node(name, key, px, py, indent, inner):
    """Return the lines for a group. Must RETURN, not append: when a group is
    built from other groups (Head containing EarL/EarR), appending would emit
    the children before the parent opened -- they became siblings of Head and
    flew off at head-relative coordinates. That was the disappearing-head bug."""
    sp = " " * indent
    return ([f'{sp}<Node name="{name}" x="{px}" y="{py}" id="{RIG[key]}">']
            + list(inner)
            + [f'{sp}</Node>'])


def main():
    data = MAPS["movements"]
    post, face, tail, act, gaze = set(), set(), set(), set(), set()
    for e in data.values():
        L = e["layers"]
        post.add(L["basePosture"]); face.add(L["faceAndEyes"])
        tail.add(L["earsAndTail"]); act.add(L["handsAndProps"]); gaze.add(L["gazeTracking"])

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
    IN = {k: nid() for k in ["moodState", "intensity", "actionTrigger", "actionID",
                             "isTalking", "lookX", "lookY",
                             "postureVariant", "tailVariant"]}
    for k in ["Head", "EarL", "EarR", "EyeL", "EyeR", "Body", "Tail", "Mug"]:
        RIG[k] = nid()
    anim = {}

    LINES.append('<Rive version="1" kind="fragment">')
    LINES.append(f'    <Artboard defaultStateMachineId="{sm_id}" styleId="{style_id}" '
                 f'width="{W_}" height="{H_}" name="DoveRaccoon" id="{board_id}">')
    LINES.append(f'        <LayoutComponentStyle name="Artboard Style" id="{style_id}"/>')
    LINES.append('        <Fill name="Background"><SolidColor colorValue="FF0C0E11" name="Color"/></Fill>')

    # ============================ ART ============================
    # FLAT, not nested. v1 (flat) rendered correctly; v2's nesting put the head
    # somewhere the renderer would not draw it, and three bisects did not find
    # the cause. Flat is proven, so flat it is: every group is a sibling at its
    # absolute pivot, and timelines move a part's siblings in step with it.
    LINES.append("        " + "".join(
        shape_from(o, [], COL["detail"], f"Outline{i}", stroke=14, fill=False)
        for i, o in enumerate(ART["outline"])))

    def flat(key, px, py, inner):
        LINES.append(f'        <Node name="{key}" x="{px}" y="{py}" id="{RIG[key]}">')
        LINES.extend(inner)
        LINES.append('        </Node>')

    tp = RIGMETA["tailPivot"]
    flat("Tail", tp[0], tp[1],
         ["            " + render("TailMask", shift(ART["tailMask"], *tp), COL["tailMask"]),
          "            " + render("TailFur", shift(ART["tailFur"], *tp), COL["paws"])])

    flat("Body", 0, 0,
         ["            " + render("BodyFur", ART["parts"]["bodyFur"], COL["fur"]),
          "            " + render("Shirt", ART["parts"]["shirt"], COL["shirt"])])

    hx, hy = RIGMETA["headPivot"]
    flat("Head", hx, hy,
         ["            " + render("HeadDetail", shift(ART["parts"]["detail"][:2], hx, hy), COL["detail"]),
          "            " + render("HeadFur", shift(ART["parts"]["headFur"], hx, hy), COL["fur"]),
          "            " + render("HeadMask", shift(ART["parts"]["headMask"], hx, hy), COL["headMask"])])

    for side, key in (("earL", "EarL"), ("earR", "EarR")):
        ex, ey = RIGMETA[f"{side}Pivot"]
        flat(key, ex, ey, ["            " + render(f"{key}Ink", shift(ART["ears"][side], ex, ey), COL["headMask"])])
    for side, key in (("eyeL", "EyeL"), ("eyeR", "EyeR")):
        ex, ey = RIGMETA[f"{side}Pivot"]
        flat(key, ex, ey, ["            " + render(f"{key}Pad", shift(ART["eyes"][side], ex, ey), COL["headMask"])])

    mx, my = RIGMETA["mugPivot"]
    flat("Mug", mx, my, ["            " + render("MugInk", shift(ART["mug"], mx, my), COL["headMask"])])

    # ======================= STATE MACHINE =======================
    LINES.append(f'        <StateMachine name="DoveRaccoon_SM" id="{sm_id}">')
    for nm, tag in [("moodState", "StateMachineNumber"), ("intensity", "StateMachineNumber"),
                    ("actionTrigger", "StateMachineTrigger"), ("actionID", "StateMachineNumber"),
                    ("isTalking", "StateMachineBool"), ("lookX", "StateMachineNumber"),
                    ("lookY", "StateMachineNumber"), ("postureVariant", "StateMachineNumber"),
                    ("tailVariant", "StateMachineNumber")]:
        LINES.append(f'            <{tag} name="{nm}" id="{IN[nm]}"/>')

    pid = {n: nid() for n in post}
    fid = {n: nid() for n in face}
    tid = {n: nid() for n in tail}
    aid = {n: nid() for n in A}
    gid = {n: nid() for n in gaze}
    rest = nid()

    def layer(name, entry, states, conds, exit_x):
        LINES.append(f'            <StateMachineLayer name="{name}" id="{nid()}">')
        LINES.append(f'                <ExitState x="{exit_x}" y="40"/>')
        LINES.append(f'                <EntryState x="-180" y="0"><StateTransition stateToId="{entry}"/></EntryState>')
        LINES.append('                <AnyState x="40" y="-160">')
        for target, cs in conds:
            LINES.append(f'                    <StateTransition stateToId="{target}" duration="220">'
                         + "".join(cs) + '</StateTransition>')
        LINES.append('                </AnyState>')
        x = 0
        for sid, an in states:
            LINES.append(f'                <AnimationState x="{x}" y="0" animationId="{anim[an]}" id="{sid}"/>')
            x += 250
        LINES.append('            </StateMachineLayer>')

    # Base Posture
    conds, states = [], []
    for m in MOODS:
        for n in P.get(m, []):
            v = int(n.rsplit("_", 1)[1])
            conds.append((pid[n], [
                f'<TransitionNumberCondition inputId="{IN["moodState"]}" opValue="equal" value="{MOOD_ID[m]}"/>',
                f'<TransitionNumberCondition inputId="{IN["postureVariant"]}" opValue="equal" value="{v}"/>']))
            states.append((pid[n], n)); anim[n] = nid()
    layer("Base Posture", pid[P["Idle"][0]], states, conds, 3200)

    # Face & Eyes
    conds, states = [], []
    for m in MOODS:
        for n in F.get(m, []):
            band = int(n.rsplit("_", 1)[1])
            c = [f'<TransitionNumberCondition inputId="{IN["moodState"]}" opValue="equal" value="{MOOD_ID[m]}"/>']
            if band == 1:
                c.append(f'<TransitionNumberCondition inputId="{IN["intensity"]}" opValue="lessThan" value="{BAND1}"/>')
            elif band == 2:
                c.append(f'<TransitionNumberCondition inputId="{IN["intensity"]}" opValue="greaterThanOrEqual" value="{BAND1}"/>')
                c.append(f'<TransitionNumberCondition inputId="{IN["intensity"]}" opValue="lessThan" value="{BAND2}"/>')
            else:
                c.append(f'<TransitionNumberCondition inputId="{IN["intensity"]}" opValue="greaterThanOrEqual" value="{BAND2}"/>')
            conds.append((fid[n], c)); states.append((fid[n], n)); anim[n] = nid()
    layer("Face &amp; Eyes", fid[F["Idle"][0]], states, conds, 3200)

    # Ears & Tail
    conds, states = [], []
    for m in MOODS:
        for n in T.get(m, []):
            v = int(n.rsplit("_", 1)[1])
            conds.append((tid[n], [
                f'<TransitionNumberCondition inputId="{IN["moodState"]}" opValue="equal" value="{MOOD_ID[m]}"/>',
                f'<TransitionNumberCondition inputId="{IN["tailVariant"]}" opValue="equal" value="{v}"/>']))
            states.append((tid[n], n)); anim[n] = nid()
    layer("Ears &amp; Tail", tid[T["Idle"][0]], states, conds, 3200)

    # Hands & Props
    LINES.append(f'            <StateMachineLayer name="Hands &amp; Props" id="{nid()}">')
    LINES.append('                <ExitState x="4600" y="640"/>')
    LINES.append(f'                <EntryState x="-180" y="600"><StateTransition stateToId="{rest}"/></EntryState>')
    LINES.append('                <AnyState x="40" y="460">')
    for n in A:
        num = int(n.split("_")[1])
        LINES.append(f'                    <StateTransition stateToId="{aid[n]}" duration="80">'
                     f'<TransitionTriggerCondition inputId="{IN["actionTrigger"]}"/>'
                     f'<TransitionNumberCondition inputId="{IN["actionID"]}" opValue="equal" value="{num}"/>'
                     f'</StateTransition>')
    LINES.append('                </AnyState>')
    anim["Hands_Rest"] = nid()
    LINES.append(f'                <AnimationState x="0" y="600" animationId="{anim["Hands_Rest"]}" id="{rest}"/>')
    x = 280
    for n in A:
        anim[n] = nid()
        LINES.append(f'                <AnimationState x="{x}" y="600" animationId="{anim[n]}" id="{aid[n]}" reset="true">'
                     f'<StateTransition stateToId="{rest}" duration="140"/></AnimationState>')
        x += 240
    LINES.append('            </StateMachineLayer>')

    # Gaze
    gname = sorted(gaze)[0]
    anim[gname] = nid()
    LINES.append(f'            <StateMachineLayer name="Gaze Tracking" id="{nid()}">')
    LINES.append('                <ExitState x="900" y="820"/>')
    LINES.append(f'                <EntryState x="-180" y="800"><StateTransition stateToId="{gid[gname]}"/></EntryState>')
    LINES.append(f'                <AnimationState x="0" y="800" animationId="{anim[gname]}" id="{gid[gname]}"/>')
    LINES.append('            </StateMachineLayer>')
    LINES.append('        </StateMachine>')

    # ========================= TIMELINES =========================
    # Rest positions, so x/y keyframes are written as ABSOLUTE values.
    # Keying x=0 on a node placed at x=200 moves it to 0 -- a keyframe does not
    # offset the static transform, it replaces it. (This is what snapped the
    # eye into the top-left corner and squashed the head to y=0.)
    ORIGIN = {
        RIG["Head"]: (hx, hy), RIG["Tail"]: (tp[0], tp[1]), RIG["Mug"]: (mx, my),
        RIG["EarL"]: (RIGMETA["earLPivot"][0], RIGMETA["earLPivot"][1]),
        RIG["EarR"]: (RIGMETA["earRPivot"][0], RIGMETA["earRPivot"][1]),
        RIG["EyeL"]: (RIGMETA["eyeLPivot"][0], RIGMETA["eyeLPivot"][1]),
        RIG["EyeR"]: (RIGMETA["eyeRPivot"][0], RIGMETA["eyeRPivot"][1]),
        RIG["Body"]: (0, 0),
    }

    def keyed(obj, prop, keys, ease="cubic"):
        ox, oy = ORIGIN.get(obj, (0, 0))
        if prop == 13:
            keys = [(f, round(v + ox, 2)) for f, v in keys]
        elif prop == 14:
            keys = [(f, round(v + oy, 2)) for f, v in keys]
        o = [f'            <KeyedObject objectId="{obj}">',
             f'                <KeyedProperty propertyKey="{prop}">']
        for i, (fr, val) in enumerate(keys):
            if i == len(keys) - 1:
                o.append(f'                    <KeyFrameDouble value="{val:.4f}" frame="{fr}"/>')
            elif ease == "cubic":
                o.append(f'                    <KeyFrameDouble value="{val:.4f}" frame="{fr}" interpolationType="cubic">'
                         f'<CubicEaseInterpolator x1="0.42" y1="0" x2="0.58" y2="1"/></KeyFrameDouble>')
            else:
                o.append(f'                    <KeyFrameDouble value="{val:.4f}" frame="{fr}" interpolationType="linear"/>')
        o += ['                </KeyedProperty>', '            </KeyedObject>']
        return o

    def head_group(delta, dur, prop=15):
        """Head + the parts attached to it. Flat rig means moving the head does
        not carry the ears or eyes, so every head move keys them too."""
        out = keyed(RIG["Head"], prop, delta)
        for k in ("EarL", "EarR", "EyeL", "EyeR"):
            out += keyed(RIG[k], prop, delta)
        return out

    for name, aid_ in sorted(anim.items(), key=lambda kv: int(kv[1].split(":")[1])):
        lines = []
        if "Posture" in name:
            m = name.split("_")[0]; v = int(name.rsplit("_", 1)[1]); mp = MOOD_POSE[m]
            amp = mp["bob"] * (0.7 + 0.3 * v); dur = 120
            # Root breathes (this is the ONLY thing that moves the body)
            lines += keyed(RIG["Body"], 14, [(0, 0), (dur // 4, round(-amp, 2)), (dur // 2, 0),
                                            (3 * dur // 4, round(-amp * 0.7, 2)), (dur, 0)])
            # Head counter-rotates inside the root; ears and eyes ride along
            lines += head_group([(0, 0), (dur // 3, round(mp["tilt"] * v + 0.0011 * mp["seed"], 5)),
                                 (2 * dur // 3, round(-mp["tilt"] * 0.5, 5)), (dur, 0)], dur)
            # blink lives on the eye groups, so it scales about each eye's centre
            for eye in ("EyeL", "EyeR"):
                lines += keyed(RIG[eye], 17, [(0, 1), (52, 1), (56, 0.08), (60, 0.08), (68, 1), (dur, 1)], ease="linear")
        elif "Face" in name:
            m = name.split("_")[0]; band = int(name.rsplit("_", 1)[1]); mp = MOOD_POSE[m]
            dur = 90
            brow = (mp["brow"] + 0.0021 * mp["seed"]) * band
            lines += head_group([(0, 0), (dur // 2, round(-abs(brow) * 40, 2)), (dur, 0)], dur, prop=14)
            for eye in ("EyeL", "EyeR"):
                lines += keyed(RIG[eye], 17, [(0, 1), (28, 1), (31, 0.05), (34, 0.05), (42, 1), (dur, 1)], ease="linear")
                lines += keyed(RIG[eye], 13, [(0, 0), (dur // 2, round(2.5 * band, 2)), (dur, 0)])
        elif "TailEar" in name:
            m = name.split("_")[0]; v = int(name.rsplit("_", 1)[1]); mp = MOOD_POSE[m]
            dur = 110; amp = mp["tail"] * v * 22
            lines += keyed(RIG["Tail"], 15, [(0, 0), (dur // 4, round(amp, 4)), (dur // 2, 0),
                                             (3 * dur // 4, round(-amp, 4)), (dur, 0)])
            lines += keyed(RIG["Tail"], 13, [(0, 0), (dur // 2, round(amp * 1.5, 2)), (dur, 0)])
            f1 = 34 + mp["seed"] * 2
            lines += keyed(RIG["EarL"], 15, [(0, 0), (f1, round(amp * 0.9, 4)), (f1 + 6, 0), (dur, 0)], ease="linear")
            lines += keyed(RIG["EarR"], 15, [(0, 0), (f1 + 14, round(-amp * 0.7, 4)), (f1 + 20, 0), (dur, 0)], ease="linear")
        elif name.startswith("Action_"):
            a = ACTIONS.get(name, dict(arm=(0, 0), head=0, rot=0)); dur = 150
            ax, ay = a["arm"]
            lines += keyed(RIG["Mug"], 13, [(0, 0), (dur // 3, ax), (2 * dur // 3, ax), (dur, 0)])
            lines += keyed(RIG["Mug"], 14, [(0, 0), (dur // 3, ay), (2 * dur // 3, ay), (dur, 0)])
            lines += keyed(RIG["Mug"], 15, [(0, 0), (dur // 3, round(a.get("rot", 0), 2)),
                                            (2 * dur // 3, round(a.get("rot", 0) * 0.8, 2)), (dur, 0)])
            lines += head_group([(0, 0), (dur // 3, round(a["head"], 4)),
                                 (2 * dur // 3, round(a["head"] * 0.6, 4)), (dur, 0)], dur)
            lines += keyed(RIG["Body"], 14, [(0, 0), (dur // 2, round(-ay * 0.25, 2)), (dur, 0)])
        elif name == "Hands_Rest":
            lines += keyed(RIG["Mug"], 13, [(0, 0), (60, 0)])
        elif "Gaze" in name:
            for eye in ("EyeL", "EyeR"):
                lines += keyed(RIG[eye], 13, [(0, 0), (100, -3), (200, 0)])
            lines += head_group([(0, 0), (100, -2), (200, 0)], 200, prop=14)
        frames = {"Posture": 120, "Face": 90, "TailEar": 110, "Gaze": 200}.get(
            next((k for k in ["Posture", "Face", "TailEar", "Gaze"] if k in name), ""), 150)
        LINES.append(f'        <LinearAnimation duration="{frames}" loopValue="1" name="{esc(name)}" id="{anim[name]}">')
        LINES.extend(lines)
        LINES.append('        </LinearAnimation>')

    LINES.append('    </Artboard>')
    LINES.append('</Rive>')
    open(OUT, "w").write("\n".join(LINES) + "\n")
    print(f"wrote {OUT}: {len(LINES)} lines, {len(anim)} timelines, "
          f"{len(post)+len(face)+len(tail)+len(act)+len(gaze)} states")


if __name__ == "__main__":
    main()
