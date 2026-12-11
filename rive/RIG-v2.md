# (c) The real rig — and the four bugs it cost

**2026-12-11.** Replaced the placeholder-rig with a properly articulated one, from
a re-trace of the approved GLB render.

---

## What the rig is now

```
Root ──┬── Outline        (stroke only, behind)
       ├── Tail           pivot (755,600)
       ├── Body ────────── body fur + shirt   (below the shirt line)
       ├── Head ────────── head fur + ink + mask   pivot (400,642)
       │   ├── EarL       pivot (118,160)
       │   ├── EarR       pivot (661,178)
       │   ├── EyeL       pivot (200,360)   ← blinks about its own centre
       │   └── EyeR       pivot (532,372)
       └── Mug            pivot (260,596)
```

Every pivot is a **measured number**, not a guess: eye pivots are the centres of
the two charcoal eye patches, ear pivots sit at the ear bases, the head pivot is
the top of the shirt.

Because the rig is flat (see bug 3), a head move keys the head *and* its four
attached parts together — `head_group()` in `build-animated-v2.py` does that in
one place so it cannot be forgotten.

---

## The four bugs, in the order they bit

### 1. Ears and eyes flew off — a scoping error

`node()` appended to a global list, so when the Head group was built *from* other
groups, its children were emitted **before** the parent opened. They became
siblings of Head at head-relative coordinates, and vanished off the canvas.

*Fix:* `node()` returns its lines instead of appending, so children nest.

### 2. The head rendered at y≈0 — keyframes replace, they don't offset

A Node's static position comes from its `x`/`y` attributes. Keying `x=0` at frame
0 does not add zero — it **overwrites** the position with zero. Half the rig jumped
to the top-left corner and the head squashed to a sliver.

*Fix:* every x/y keyframe is written as an **absolute** value (`ORIGIN` table in
the builder). A keyframe of "no change" is the rest position, not 0.

### 3. Nested groups would not render the head

Even with correct vertices and a correct pivot, the head refused to draw inside
`Root > Head`. Isolated, the exact same markup rendered perfectly. Three bisects
never found the cause.

*Fix:* went **flat** — every group a sibling of the artboard at its absolute
pivot, which is exactly the structure v1 used and that always rendered. The rig
hierarchy is expressed in the *animations* (`head_group`) rather than in the
scene graph. Less elegant, and it works.

### 4. The neck cut ran through his face

Splitting head from body at y=552 cut across the muzzle and left a visible seam
under the chin.

*Fix:* the cut moved to **y=642, the top of the shirt** — the only honest place
to divide a character wearing one.

Plus two smaller ones: eye groups painted cream over the charcoal (they should be
charcoal that squashes to reveal cream), and the eye region was initially taking
*all* non-background pixels, producing giant white discs.

---

## Verified

| Check | Result |
|---|---|
| `rive . --verify` | 0 errors, 0 warnings |
| `verify-contract.py` | PASS — 106/106 |
| `verify-addressability.py` | PASS — 0 ambiguous, 0 unreachable |
| `verify-distinct-animations.py` | PASS — 70/70 distinct |
| motion | 93,248 px changed @40f |
| live `/dove-rive` | HTTP 200, 0 console errors, actions fire |
| published `.riv` | 66,600 B (was 47,916 — the extra is the separated rig) |

---

## The six mood loops

`out/dove_laughing.gif`, `out/dove_coaching.gif`, `out/dove_utility.gif` —
119 frames each, ping-ponged. (Idle/Complaining/Joking were rendered too; deleted
afterwards to keep the workspace small — regenerate with `make-mood-gifs.py`.)

They are the **real machine**: the CLI cannot push legacy inputs headlessly, so
each render re-points that mood's `EntryState`s and plays from there.

**A CLI quirk worth remembering:** `--commands` can only produce one good frame
per session in this build. Every screenshot after the first comes out blank
(5,291 B). Frames therefore get one process each — ~35 s per loop.

---

## What is still placeholder

The mug and the paws are **not** separate limbs. The mug sits in its own group and
lifts, but the hand does not follow it because the hand is part of the body fur.
Separating them means hand-tracing the paw out of the fur mass, which is a
drawing job, not a scripted one.

To replace the art: write a new `art/dove_art_v2.json` with the same part names
and pivots, run `python3 build-animated-v2.py`. No code change.

---

## Decision: stay on the free plan (2026-12-11)

The user chose to keep the Rive **Free** plan. The exported `.riv` therefore keeps
the Rive splash screen. Nothing else is affected: the runtime is MIT, the file
plays identically in the browser, and every feature used here (state machines,
nine inputs, 72 timelines) is available on free.

Cadet ($9/mo, annual) remains the only way to drop the splash — revisit only if
Dove ships to a paying surface where a Rive-branded intro card is a problem.

## The catalog

`out/dove_animations.mp4` — 93 s, every state animating, labelled
(720×652, 3.7 MB). Also `out/index.html` — every state with its motion, the four layer sheets, the three
kept GIF loops, and a live-vs-CLI comparison. Regenerate with
`make-catalog.py` (tiles) + `make-poster.py` (overview).

Actions were amplified on 2026-12-11: arm offsets went from ~18 px to 70–190 px
and gained mug rotation, because 17 clips that all looked like the rest pose is
not "built". The catalog is what caught it — worth re-running after any change
to `ACTIONS`.
