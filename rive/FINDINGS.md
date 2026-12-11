# What the 500 movements actually are

**2026-12-11.** Written after generating a real `DoveRaccoon_SM` from the
mappings JSON and proving it compiles. This is the part that decides how the
next two weeks are spent, so it is worth being blunt.

---

## 1. The 7 inputs cannot replay a specific MOV-XXX

This is the headline, and it is arithmetic, not opinion.

Take the four inputs that choose **what you see**: `moodState`, `intensity`,
`actionID`, `lookTarget`. Every combination of those that appears in the 500:

```
distinct (mood, intensity-band, actionID, lookTarget) keys : 33
of those, keys that still map to more than one visual        : 31
average visual variants behind a single key                  : 4.67
```

A key like *"Joking, high intensity, Action_21, user_finger"* does not name one
picture. It names several. So `setMood() + setTalking() + trigger(actionID)`
reproduces the *flavour* of MOV-137, never MOV-137 itself.

**Why.** `faceAndEyes` and `handsAndProps` are deterministic — the first from
mood + intensity band, the second from `actionID`. But `basePosture` and
`earsAndTail` are **not determined by any input at all**. Proof:

| Layer | Does intensity predict the variant? |
|---|---|
| `faceAndEyes` | **Yes — perfectly.** 0–33 → band 1, 34–67 → band 2, 68–100 → band 3. 92/231/177 movements, zero overlap. |
| `basePosture` | No. All four variants sit at intensity 52–59. |
| `earsAndTail` | No. All three variants sit at ~55–56. |

So "Face_Band" is literal — it *is* the intensity band. The other two layers
carry a variant number that no input addresses.

---

## 2. Half the list is redundant

```
unique full visual combinations across 500 movements : 154
movements that are an exact visual duplicate         : 346 of 500
```

There are not 500 animations. There are **154**, and 346 of the 500 entries
show you one of the other 154 again. Per mood:

| Mood | Distinct visuals | Postures | Faces | Tails |
|---|---|---|---|---|
| Idle | 18 | 2 | 2 | 3 |
| Complaining | 24 | 4 | 2 | 3 |
| Joking | 36 | 4 | 3 | 3 |
| Laughing | 24 | 4 | 2 | 3 |
| Coaching | 35 | 4 | 3 | 3 |
| Utility | 17 | 2 | 3 | 3 |
| **Total** | **154** | 20 | 15 | 18 |

The list is combinatorial padding. That is fine as a *script* — 500 lines of
dialogue reasoning, one per situation — but it is not 500 animations, and
nobody should spend two weeks drawing 500.

---

## 3. Two honest ways forward

### A. Reduce the input set (recommended — small, now)

Add `postureVariant` (1–4) and `tailVariant` (1–3) to the state machine. Eight
inputs total instead of seven. `200 × 1 × 17` combinations become addressable
and **all 154 visuals are reachable exactly**, with no ambiguity. It costs two
sliders and about an hour of work.

The data already knows the answers — every entry carries its `posture` and
`tailVariant` in `layers{basePosture, earsAndTail}`. Nothing needs re-authoring.
The JSON simply wasn't given enough channels to say what it meant.

> The generated file currently **fakes this** with a convention
> (`variant = 1 + actionID % 4`), which is honest scaffolding but wrong as
> animation: the same action would always hit the same posture.

### B. Accept 154 and drop the fiction (recommended — for the *animation*)

Author 154 visuals, map each MOV to its visual, and let the JSON's
"movement" framing go. If the app needs Dove to do *something specific* in a
given situation, that is a mapping problem, not a 3D-animation problem.

### C. Do not build 500

Neither the rig nor the schedule justifies it, and 346 of them would be repeats.

---

## 4. What was actually built and verified

`rive/generate-scene.py` reads the mappings JSON and emits
`rive/project/scene.rml`. Nothing about the contract is hand-typed, so it
cannot drift from the data — change the JSON, re-run, the file follows.

```
$ python3 generate-scene.py
  states   : 71  (posture 20, face 15, tail 18, actions 17, gaze 1)
  timelines: 72
  inputs   : 7

$ cd project && rive . --verify
  verified (0 bytes, 11ms, 0 errors, 0 warnings)

$ python3 verify-contract.py
  PASS — 104/104 contract checks
```

`verify-contract.py` is the one that matters: `--verify` proves the file is
*valid*, this proves it is the *right* file — every one of the 71 state names
exists, all 7 inputs have the right types, all 5 layers carry the exact names,
all 17 `actionID`s have a `trigger + id` transition pair, and the intensity
bands partition 0–100 with no gaps.

Verified against `rive inspect . --summary`:

```
StateMachineLayer: 5   StateMachineNumber: 5   StateMachineBool: 1   StateMachineTrigger: 1
AnimationState: 72     StateTransition: 92      TransitionTriggerCondition: 17
```

---

## 5. The one thing only you can do (five minutes, free)

The file builds and renders — but the `.riv` sits **in memory**, because
writing it to disk is `--publish`, and `--publish` needs a signed-in Rive
account. Everything else — authoring, `--verify`, `inspect`, headless
renders — works offline with no login at all.

To unblock it:

```bash
rive login     # prints https://rive.app/device?user_code=XXXX-XXXX
```

Open that on any device, check the code matches, approve. The account is free
to create and the editor stays free. That one approval lets the built
`DoveRaccoon_SM` (3,740 bytes) be written to
`frontend/public/rive/dove_raccoon.riv` and loaded by the app.

**Be aware of the cost:** exporting a `.riv` for production now needs the
Cadet plan, **$9/month**. On a Free account the publish still writes the file,
but it carries the Rive splash watermark. That is the only paid gate left in
this whole path, and it is worth knowing before you build on it.

---

## 6. The face needs a mouth — and the data says so

An independent confirmation of the "two mouths" rule from the *character* side,
not the code side: of the two places a mouth can live, the JSON's
`faceAndEyes` layer carries only **bands** (intensity-driven expressions) — it
has no mouth state at all. Yet `Hands & Props` carries a mug and other props.

If a held mug animates a jaw of its own, you get two mouths. The data model
already implies the fix: **the mouth belongs to one layer and the prop
generates no mouth geometry.** Keep the mug on `Hands & Props`, keep the mouth
on `Face & Eyes`, and never let a prop carry its own jaw.

---

## 7. Where the files are

```
dove/rive/generate-scene.py        JSON -> scene.rml  (the source of truth path)
dove/rive/verify-contract.py       104 contract checks against the .riv
dove/rive/project/scene.rml        the generated scene, 72 timelines
dove/rive/project/AGENTS.md        CLI's own agent instructions
dove/rive/dove-shell.png           the render above
```
