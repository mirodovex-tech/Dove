# (a) Variant channels — done

**2026-12-11.** The fix proposed in FINDINGS.md §3A, built and verified.

---

## The problem it fixes

With the original 7 inputs:

```
distinct (mood, band, actionID, lookTarget) keys : 33
keys that still map to more than one visual        : 31
average visual variants behind a single key        : 4.67
```

31 of 33 keys were ambiguous, so `play('MOV-137')` could not reproduce MOV-137
— only one of several pictures that happen to share its inputs.

**Why:** `basePosture` and `earsAndTail` carry a trailing variant number
(`Joking_Posture_3`, `Idle_TailEar_2`) that **no input addressed**. The data
knew which posture it wanted; there was no channel to say it.

---

## The fix

Two `StateMachineNumber` inputs, feeding transitions that had been gated on
`actionID` by an arbitrary modulo convention:

| Input | Values | Drives |
|---|---|---|
| `postureVariant` | 1–4 | which `{Mood}_Posture_N` is selected |
| `tailVariant` | 1–3 | which `{Mood}_TailEar_N` is selected |

They take the **raw variant number from the state name**, not an index. So a
mood that only uses postures 1 and 3 (Idle) simply has no transition testing
2 or 4 — no lookup table, no gaps to remember.

```
Before:  TransitionNumberCondition moodState == m  AND  actionID == v-1   (a lie)
After:   TransitionNumberCondition moodState == m  AND  postureVariant == v
```

`DoveRiveRuntime.start()` reads them straight off the movement:

```ts
this.setNumber('postureVariant', variantOf(movement.layers.basePosture));
this.setNumber('tailVariant',    variantOf(movement.layers.earsAndTail));
```

`variantOf()` is exported, so anything else that needs the number agrees with
the runtime by construction.

---

## Verified

```
$ node scripts/validate-mappings.mjs
  uniqueVisuals                 154
  duplicateMovements            346
  keysWithSevenInputs            33
  ambiguousWithSevenInputs       31
  ambiguousWithNineInputs         0     <-- the point
```

```
$ cd rive && python3 verify-addressability.py
PASS — addressability
  movements                 : 500
  distinct input keys       : 154
  keys resolving to >1 visual: 0
  variant inputs in file    : 2/2
  unreachable movements     : 0
```

**154 distinct keys for 154 distinct visuals.** Every one of the 500 movements
now has exactly one input combination, and the file contains the selector for
it. Nothing is approximated any more.

---

## The bug this shook out

`verify-distinct-animations.py` compares each timeline's keyframe signature and
found **5 duplicate animations**:

```
Idle_Face_Band_1   == Utility_Face_Band_1
Idle_Face_Band_2   == Utility_Face_Band_2
Idle_TailEar_1     == Complaining_TailEar_2
Idle_TailEar_2     == Joking_TailEar_1
Coaching_TailEar_1 == Utility_TailEar_2
```

Five pairs of states drawing the identical picture — so a movement pointed at
one of them would have been a lie even after the variant fix. Cause: Idle and
Utility shared `brow = 0`, and the tail amplitudes were proportional.

Fixed by giving every mood a signature that cannot collide: pairwise
non-proportional tail multipliers, a per-mood brow offset, and a `seed` that
shifts ear-flick frames so even near-ties differ in time.

```
basePosture     20 states,  20 distinct  [ok]
faceAndEyes     15 states,  15 distinct  [ok]
earsAndTail     18 states,  18 distinct  [ok]
handsAndProps   17 states,  17 distinct  [ok]

PASS — all 70 states carry a distinct motion signature
```

---

## Full suite

| Check | Result |
|---|---|
| `rive . --verify` | 0 errors, 0 warnings |
| `verify-contract.py` | PASS — 106/106 |
| `verify-addressability.py` | PASS — 0 ambiguous, 0 unreachable |
| `verify-distinct-animations.py` | PASS — 70/70 distinct |
| motion (pixel diff) | grows with time: 51,627 px @40f, 60,325 px @80f |
| `npx tsc --noEmit` | clean |

---

## What is still true

- The `.riv` is still **not on disk**. `--publish` needs `rive login` and this
  build writes nothing without it. That is unchanged by this work.
- 346 of the 500 movements remain visual duplicates of another. That is a
  property of the source data, not a bug — but it means "500 movements" is
  really **154 animations**, and that is what was built.
- The art is still placeholder-rig: traced from the GLB, correct colours and
  silhouette, but the mug and paws do not yet break into separate limbs.
  Swapping in better vector art needs no code change — drop it in
  `art/dove_art.json` and re-run the generator.
