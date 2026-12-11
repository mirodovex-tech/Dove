# Dove — how he is built, and every expression he can make

This is the working reference for changing Dove's face on demand. Everything
here was read out of the code, not guessed.

---

## 1. The two characters (do not confuse them)

| | What it is | Where | Used now? |
|---|---|---|---|
| **`DoveFace`** | The **yellow line-drawn face** — the iconic one | `components/dove/DoveFace.tsx` | **Yes.** Everywhere. |
| `renderDove` / `rig.ts` | The old **raccoon** — fur, hoodie, tail, 216×304 | `components/dove/rig.ts` | No. Kept for reference only. |

`DoveFace` is the one the user signs off on. `rig.ts` is dead weight that only
survives because it is the historical record of the character.

---

## 2. How the face actually renders

`DoveFace` is a **thin controller over a Swishy scene**.

```
DoveFace.tsx  ──frame──▶  MorphingLineFaceCopy  ──▶  scene (660 frames)
```

- The scene is authored at **1080×1920, 30 fps, 660 frames**, looping.
- It contains only **seven readable poses**. Everything else is the morph
  between two of them.
- `DoveFace` does not draw anything. It picks **a frame number** and hands it
  over, with `fit="fill"` so the pose fills a square box.

### The seven poses

| Pose | Frame | What it looks like |
|---|---|---|
| 0 | `0` | Neutral stare — wide eyes, flat mouth |
| 1 | `60` | Broadest smile in the loop |
| 2 | `150` | Brows angled down, flat mouth — concentration |
| 3 | `180` | Brows raised, half-lidded, small smile — warm |
| 4 | `240` | Round worried eyes, frown — concern |
| 5 | — | (morph gap) |
| 6 | `360` | Flat lids, sideways glance, flat mouth — asking |

The mood → frame map lives in `MOOD_FRAME` in `DoveFace.tsx`.

---

## 3. The six moods

```ts
type DoveMood = 'idle' | 'encouraging' | 'focused' | 'celebratory' | 'empathetic' | 'inquisitive'
```

| Mood | Frame | Pose | Reads as |
|---|---|---|---|
| `idle` | 0 | 0 | At rest |
| `celebratory` | 60 | 1 | Delighted |
| `focused` | 150 | 2 | Concentrating |
| `encouraging` | 180 | 3 | Warm, open |
| `empathetic` | 240 | 4 | Concerned |
| `inquisitive` | 360 | 6 | Asking |

**Mood is chosen automatically from the words** via `moodFromReply()`, with one
rule overriding everything: any text matching
`/missed|struggl|tough|sorry|hard week|fell off|setback|broke|burns? out/`
forces `empathetic`.

---

## 4. How the mouth moves (lip-sync)

The mouth is a **pure function of the frame**, which is why the whole system
works without audio:

```
localT   = (frame - poseStart) / poseSpan
phase    = 2π · 4 · localT
syllable = max(0, sin(phase) + 0.18·sin(2φ))^1.1 · gate
opening  = max(0, open + 24 · talk · syllable)
```

- `textToVisemes(text)` → a timeline of mouth shapes (`AA E I O U MBP FV L WQ`)
- `makeLipSync(text, durationMs)` → maps elapsed time to a viseme
- `makeFaceTalk(sync, { pose })` → `frameFor(tMs)` returns a frame **inside that
  pose's hold**, so only the mouth moves and the expression never flickers

Call it as:

```tsx
<DoveFace mood="inquisitive" speech="Want to tell me what you're after?" />
```

The mouth runs for `speechDurationMs ?? text.length * 46 ms`, clamped to 11 s.

---

## 5. Reaching poses directly

`MorphingLineFaceCopy` accepts `frame`, so you can drive the face yourself:

```tsx
<MorphingLineFaceCopy frame={240} fit="fill" loadFonts={false} />
```

To hold a pose **while the mouth talks**, `face-talk.ts` already does the
clamping: pass the pose number to `makeFaceTalk({ pose })` and it will never
leave that pose's hold.

---

## 6. Adding a new expression

There is **no drawing code to write**. To add a mood:

1. Pick a frame that is clearly one of the seven poses (verify by rendering it).
2. Add it to `DoveMood` in `DoveFace.tsx`.
3. Add the same key to `MOOD_FRAME`, `MOOD_POSE` and `MOOD_LABEL`.
4. If it should be triggered by words, add a rule to `moodFromReply()`.

That is the whole change. Anything more elaborate means **editing the Swishy
scene**, which the installer rules forbid — so the answer is always "map it onto
an existing pose", not "draw a new face".

> ⚠️ Consequence of the licence/installer rules: Dove cannot blink on demand,
> raise one brow, or look left. Those are not parameters — they are frames baked
> into the scene. What we control is **which frame**, and **whether the mouth
> moves**.
