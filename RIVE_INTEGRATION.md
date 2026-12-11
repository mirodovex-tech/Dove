# Dove × Rive — integration status

**2026-12-11.** The brief: use `dove_raccoon_rive_mappings.json` as the source of
truth, wire up `DoveRaccoon_SM`, generate a runtime helper, and verify all 500
entries. This is what exists, what was verified, and the one thing that blocks
everything else.

---

## 1. The blocker, stated once

**There is no `.riv` file.** Searched all of Drive — zero results for
`.riv` or `riv`. A Rive state machine cannot be created by code; the artboard,
the state machine, its inputs and its layers are authored in the Rive editor.

Until a `.riv` exists, everything below is the *wiring*: it is complete and
tested, but it has nothing to drive. `DoveRiveRuntime.isRiveReady` returns
`false` and calls no-op instead of throwing.

**To unblock:** build (or export) `dove_raccoon.riv` with an artboard named
`DoveRaccoon` containing a state machine `DoveRaccoon_SM` whose inputs and state
names match §4 exactly. Drop it at `frontend/public/rive/dove_raccoon.riv`.

---

## 2. Verification (task 4) — passing

```
$ npm run validate:mappings
✓ DoveRaccoon_SM — 500/500 movements checked
   schema errors : 0
   warnings      : 0
   moodState     : {"0":50,"1":100,"2":100,"3":100,"4":100,"5":50}
   intensity     : 0–100 (mean 55.9)
   durationMs    : 1603–4141 (mean 2862)
   actionIDs used: 17/50 → 1…10, 15, 21, 26, 32, 37, 43, 48
   actionIDs idle: 33 unreferenced
```

Zero schema errors across all 500. Every entry has a valid `moodState` (0–5),
`intensity` (0–100), boolean `actionTrigger` / `isTalking`, an `actionID` in
0–49, a recognised `lookTarget`, all five layers, and complete timing.

**One correction to an earlier claim:** I first reported that 100 entries had
`handsAndProps` disagreeing with `actionID`. That was wrong — my check compared
against `Action_10` while the data is zero-padded (`Action_10` for 10, but
`Action_04` for 4). Re-checked strictly: **0 mismatches**. The data is
internally consistent.

### What the numbers mean

- **Mood balance is deliberate:** 50 Idle, 100 each of Complaining / Joking /
  Laughing / Coaching, 50 Utility.
- **33 of 50 actionIDs are never referenced.** The `.riv` needs only 17 hands/props
  states — not 50. That is a meaningful reduction in build work.
- **Durations cluster at 1.6–4.1 s**, mean 2.9 s. Nothing needs a long timeline.
- **154 distinct layer combinations** across 500 movements. The 500 are
  combinations of ~71 authored states, not 500 bespoke animations. This is the
  single most important fact for scoping the art.

---

## 3. Runtime helper (task 3) — built and tested

`frontend/src/rive/doveRiveRuntime.ts`

| Requirement | Implementation |
|---|---|
| Load MOV-XXX by ID | `getMovement(id)` / `play(id)` |
| Resolve `lookTarget` → coords | `resolveLookTarget()` → normalised −1…1; `pointerToLook()` for live cursor |
| Fire `actionTrigger` with `actionID` | `play()` writes inputs in the correct order |
| Set `moodState` + `intensity` | `setMood()` and automatically on every play |
| Reset to idle after `durationMs` | timer → `moodState = 0`, then drains the queue |

### The ordering trap, handled explicitly

Rive samples `actionID` at the instant `actionTrigger` fires. Writing the number
after the trigger plays the *previous* action — the most common bug in Rive
trigger code. The runtime sets it first and the test asserts the order:

```
✓ actionID (idx 5) before actionTrigger (idx 6)
```

### Test results — 26/26 pass

```
1. resolveLookTarget ......... 6/6   (centre, edges, banner up, keyboard down, pointer)
2. timing ..................... 6/6   (all inputs written, trigger fired exactly once)
3. ordering trap .............. 1/1   (actionID before trigger)
4. unknown ids ................ 2/2   (MOV-999 and garbage rejected, not silently played)
5. queue ...................... 2/2   (second call queues instead of trampling the first)
6. no .riv attached ........... 3/3   (no crash, state still tracked)
7. contract completeness ...... 6/6   (20/15/18/17/1 states, 7 inputs)
```

---

## 4. The contract the artist must satisfy (task 2)

Generated from the data, not typed. Full lists in the app at `/rive`.

### Inputs — `DoveRaccoon_SM`

| Name | Type | Range |
|---|---|---|
| `moodState` | number | 0–5 |
| `intensity` | number | 0–100 |
| `actionTrigger` | trigger | — |
| `actionID` | number | 0–49 |
| `isTalking` | boolean | — |
| `lookX` | number | −1 … 1 |
| `lookY` | number | −1 … 1 |

Moods: `0 Idle · 1 Complaining · 2 Joking · 3 Laughing · 4 Coaching · 5 Utility`

### Layers and state names

| Layer (Rive name) | States needed | Every name |
|---|---|---|
| Base Posture | **20** | `{Mood}_Posture_{1–4}` for all 5 moods, minus `Idle_Posture_2/4`, `Utility_Posture_1/3` |
| Face & Eyes | **15** | `{Mood}_Face_Band_{1–3}` (bands, not full faces) |
| Ears & Tail | **18** | `{Mood}_TailEar_{1–3}` |
| Hands & Props | **17** | `Action_01…10, 15, 21, 26, 32, 37, 43, 48` |
| Gaze Tracking | **1** | `Gaze_2D_Blend` |

Note the naming is zero-padded for 1–9 (`Action_04`) and for 10+ (`Action_15`) —
match it exactly or the binding silently fails.

**Total to author: 71 states across 5 layers.** Not 500. The 500 movements are
combinations.

---

## 5. The screen — `/rive`

Serves tasks 1 and 4 as something you can look at:

- all 500 movements, filterable by the six moods, searchable
- click any one to see its resolved inputs: mood, intensity, actionID, look
  target **and the resolved lookX/lookY**, duration, easing, and all five layer
  states
- the full `.riv` contract, expandable per layer
- the validation audit, generated live from the data

The banner at the top says plainly that nothing animates yet. That is intentional
— a screen that pretends to play a missing file is worse than one that says so.

---

## 6. What is left

| # | Task | Owner | Blocked by |
|---|---|---|---|
| 1 | Author `dove_raccoon.riv` with 71 states + 7 inputs | Rive artist | nothing |
| 2 | Drop it at `public/rive/dove_raccoon.riv` | anyone | #1 |
| 3 | Swap the timing-only presenter for `@rive-app/react-canvas` | code | #2 |
| 4 | Decide which of the 500 fire on which events | product | — |
| 5 | Confirm whether 500 combos are enough, or whether sections 3–4 of the movement doc need bespoke states | product | — |

`@rive-app/react-canvas@4.43.0` is already installed, so step 3 is a small
change once a file exists.
