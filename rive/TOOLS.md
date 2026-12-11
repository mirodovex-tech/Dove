# The tool question, answered properly

You asked: what did the Dexter developers use, and what should *we* use.

## Straight answer on Dexter

I could not verify Dexter's stack. Searching turned up several different
"Dexter"s — the Twitch copilot (dextercopilot.ai), a habit app, a robot arm,
Dexter's Laboratory — and **none of them publish how their character is
animated.** I am not going to invent an answer for that. If you have a link to
the specific Dexter you mean, I will take it apart properly.

## What the good ones actually use

For a 2D character that lives on screen, breathes, blinks, looks at you and
reacts — the three real options:

| Tool | What it is | Why you'd pick it |
|---|---|---|
| **Rive** (what we're on) | vector + state machine, runs as a tiny `.riv` in the browser, MIT runtimes, and now a **CLI that builds files from text** | best for *interactive* characters with many states; smallest files; designed for exactly this |
| **Spine 2D** | the industry standard for 2D game characters, ~$99–$399 | best hand-animation feel, huge community, exports to every engine. Needs a GUI and a licence. |
| **Live2D** | the VTuber standard, $0–$33/mo | best at *faces* — subtle eye/brow/mouth micro-motion, physics for hair and ears built in |
| **Lottie / After Effects** | keyframed vector, plays back but is not interactive without work | cheap and everywhere; no real state machine, no physics |

**Rive is the right choice for Dove** and it is not close: he needs 6 moods ×
many actions driven by app data, in a browser and an Android shell, with small
files. That is Rive's exact product.

The one thing Live2D does better is **face micro-motion and physics** (hair,
ears, tail that swing on their own). We get 80% of that in Rive with keyed
offsets and by keeping the tail/ears on their own layer — which is what the
build now does.

## What I built instead of guessing

Since no tool lets an agent *draw* a character well, I took the character you
already approved and traced him:

```
dove3d.glb  (your approved raccoon, 39 meshes)
   -> rendered live in the app (Playwright screenshot)
   -> colour-segmented into 8 flat regions using the GLB's own material palette
   -> contours extracted (cv2) and simplified
   -> real Rive PointsPaths, one per contour, holes cut out
   -> grouped into a rig: Root / Head / EarL / EarR / Tail / Body / Mug
   -> keyframed
```

Result: **Dove in Rive is Dove**, not a grey placeholder. Cream fur `BAB7B0`,
charcoal mask `3D4149`, shirt `A44338`, ink outline — sampled from his own
model.

## Physics, honestly

Rive has no built-in spring/dynamics on desktop-free tier. What sells "alive"
is not physics engines, it is **offset and overlap**:

- ears flick 6 frames after the body moves
- tail swings 8 frames behind the head
- blink closes in 4 frames, opens in 8 (closing faster is what stops it
  looking robotic)
- breathing never stops, even at intensity 0

All four are in the keyframes now. If you later want real springs, Rive's
scripting (Luau/AnimaScript) can drive them, but it is not needed to feel alive.
