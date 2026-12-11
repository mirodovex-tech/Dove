# Dove — Character Animation Dossier

**Research for the two-week character-development sprint, starting 2026-12-11.**
Everything marked **[measured]** was run against `frontend/public/dove/dove3d.glb` in this workspace. Everything marked **[research]** comes from published animation/engine sources, with links.

---

## 0. The short version

Two things are making Dove look wrong, and **neither is a "he's not animated enough" problem.**

1. **The mug never leaves his hand.** It is parented to `arm_l`, it is never hidden by any of the 111 clips, and in every clip it hangs **0.39–0.43 units from his jaw** — nowhere near his mouth. You said "his mouth is sipping but he has another mouth talking." **[measured]** You were seeing the mug parked by his face while the jaw moves. It is a permanently-attached prop, not a mix bug.
2. **The jaw barely moves the model.** Open (`scale.y = 2.9`) vs closed (`1.0`) changes the model's bounding box by **0.000 units** **[measured]**. So the "talking mouth" is doing almost nothing visually — which is exactly why the stationary mug reads as *the* mouth.

Fix those two and you get most of the way to "a person stuck in the screen." The rest of this document is how to do the *rest* properly.

---

## 1. What the model actually contains **[measured]**

```
111 animation clips, all baked full-body poses:
  each clip animates 24 nodes / 72 channels
  nodes: root, spine, head, jaw, lid_l, lid_r, arm_l, arm_r,
         thigh_l, thigh_r, shin_l, shin_r, foot_l, foot_r,
         ear_l, ear_r, tail1..tail4, mug, prop_laptop, prop_phone, portal

Props:    mug (parented to arm_l), prop_laptop, prop_phone, portal
Face:     jaw (bone), mouth_0 (mesh), tongue_0 (mesh), eye_0, lid_l, lid_r
```

**Critical structural fact:** every clip writes **all 24 nodes**. There is no upper-body-only clip, no head-only clip, no additive clip. Every "reaction" is a complete body pose. This is why reactions look like small resets rather than life — and why layering is impossible without doing something first (see §4).

**Second critical fact:** `jaw` is animated by *all 111 clips*, but only ever to two values:

| clip | `jaw.scale.y` |
|---|---|
| `idle`, `sip`, `walk`, `dance`, … (most) | `1.0` |
| `talk`, `talk_loop`, `sip_long`, … | `0.06` |

`talk_loop` **flattens the jaw to 6%** and holds it for 1.92 s. If the code's lip-sync is not running, "talking" is a squashed mouth. Worth checking whether `speaking` is always true when `talk_loop` plays.

---

## 2. The mug, in detail **[measured]**

| clip | mug→jaw distance (closest over clip) |
|---|---|
| `idle` | 0.429 |
| `sip_long` | 0.393 (best moment, t=1.02 s) |
| `morning_mug` | 0.400 |

- Distance to actually touch a mouth: **< 0.1**
- Distance it achieves: **0.39–0.43**
- Clips that scale the mug below 0.15 (hide it): **none**
- Parent chain: `mug ← arm_l ← spine ← root ← DoveRig`

**So `sip_long` is not a sip.** It is "arm lifts slightly while mug stays roughly where it was." The prop is glued to the hand and never brought to the mouth, and it is never put down.

### What to do about it

Pick one, in order of effort:

**(a) Make the mug a prop with states — cheapest, biggest win.**
Keep the `mug` node but drive it from code rather than accepting the clip's baked pose:

```
mug visible during: idle (held low), morning_mug, sip_*
mug hidden during:  talk, talk_loop, explain, present, wave, point_*, shake_*, dance_*
```
Because the mug is a named node, `mug.visible = false` works instantly and costs nothing. This alone kills the "second mouth" illusion, because the mug will no longer sit at his face while he talks.

**(b) Re-parent the sip to the face.** For real sips, the mug must reach `jaw`'s world position. That needs either a re-export from Blender with correct hand-to-mouth keyframes, or an IK constraint in three.js. Not worth hand-coding — see §6.

**(c) Remove the mug entirely** if it is not earning its place. A character with no prop has no prop problem.

> **Decision needed from you:** is the mug part of his identity (morning coffee = the whole "grind" bit), or is it set dressing? If it is identity, (a) + a proper re-export later. If not, (c).

---

## 3. Why he reads as "less animated slope" **[research]**

The animation literature is consistent about this: stiffness is almost never caused by too little motion. It is caused by **everything moving at once, in sync, with no offset.**

From the sources:

> "Without overlap, every part of the character freezes and moves in perfect sync, which reads as robotic rather than organic." — [Artemisia College](https://www.artemisiacollege.com/feeds/blog/secondary-motion-animation-example)

> "If a shot feels mechanical, check whether anything in frame is still settling after the main action ends rather than focusing on the poses." — same

Because **every Dove clip is a baked 24-node pose**, his body has *maximum* sync and *zero* offset. That is the definition of the stiff look. The fix is not more clips; it is **decoupling body parts so they can settle at different times.**

### The concrete technique: offsets, in frames at 24 fps

| link | delay | source |
|---|---|---|
| torso → shoulders | 1–2 frames | [RebusFarm](https://rebusfarm.net/blog/follow-through-and-overlapping-action-the-animation-principle-that-prevents-stiff-motion) |
| shoulders → elbows | 2–3 frames | same |
| elbows → hands | 2–3 frames | same |
| head → hair / ear tips | 2–4 frames | same |
| tail settle after body stops | 4–8 frames | same |
| blink | 0.1–0.2 s total, close faster than open | [Charios](https://charios.com/blog/vtuber-blink-animation-2d) |

**Dove has a tail (4 segments), two ears, and a jaw.** Those are four free secondary-motion chains that are currently locked inside full-body clips. Freeing them is the single highest-value change available.

---

## 4. The engine technique: layered animation with a bone mask **[research]**

The professional answer to "run and reload at the same time" is **layered animation**: a base layer for the body, plus layers masked to specific bones.

> "Layered animation stacks poses with a **bone mask** selecting which joints a layer affects… the mask is what stops them fighting over the spine and hips."
> "An **override** layer replaces the masked joints' pose; an **additive** layer adds a pose *difference* — one lean or recoil delta works over walk, run, and crouch."
> — [Mighty Professional](https://mightyprofessionalgaming.com/tutorials/animation-advanced-from-scratch.html)

### three.js reality check

three.js has **no bone-mask API**. Confirmed in the source and community:

> "Something like this is not supported in current three.js… You can layer animations via additive blending… However, the animations affect the entire skeleton and not specific bones."
> — [Stack Overflow](https://stackoverflow.com/questions/72601291/three-js-animation-layer-mask)

But three.js has the primitive you need: **clips are just arrays of tracks, and you can edit them.**

> "Edit/clone the animation clip and delete the tracks you don't want. There is no method to just play one track."
> — [three.js forum](https://discourse.threejs.org/t/how-to-play-quaternion-keyframetrack-in-three-js/88269)

The canonical pattern, from the Codrops interactive-character tutorial, is to **strip specific bones' tracks out of a clip so your code can own those bones:**

> "We want to snip the neck and skeleton tracks out of this animation, or else our idle animation is going to overwrite any manipulation we try to create manually… This leaves us with a function that fades from idle, plays an animation and once it's completed, fades back to idle… Notice that our neck and spine bones aren't affected, giving us the ability to still control the way those rotate during the animation!"
> — [Codrops](https://tympanus.net/codrops/2019/10/14/how-to-create-an-interactive-3d-character-with-three-js/)

### The build

```ts
const MASK = /^(jaw|ear_l|ear_r|tail[1-4]|head)\./;      // DOVE (original)
```
```ts
function maskClip(src: THREE.AnimationClip, pattern: RegExp): THREE.AnimationClip {
  const c = src.clone();
  c.tracks = c.tracks.filter(t => !pattern.test(t.name));  // strip = give back to code
  c.resetDuration();
  return c;
}
```

Then the body plays a masked clip, and **code owns the head, ears, tail and jaw** every frame. Those parts get:

- **spring physics** (`x += (target - x) * k`, damped) for ears and tail — they lag and overshoot automatically, which is the whole "secondary motion" effect, for free
- **saccade + blink** for eyes, on a randomized timer
- **breath** on the spine, always running, never stopping

### ⚠️ A correction I owe you

I first reported that the jaw was being fought over by two writers (the clip and the lip-sync), and that this caused the second mouth. **I tested it and that was wrong.** three.js only re-writes a track when its value actually changes, so a clip's constant `0.06` or `1.0` never overwrites a hand-set value. Measured:

```
talk_loop: mixer writes jaw=0.060 → lip-sync sets 2.400 → next frames: 2.400, 2.400, 2.400 ✓
```

The **real** jaw problem is the mug (§2) and the jaw's tiny visual amplitude (§1). The layering technique above is still the right fix for stiffness — but not because of a jaw conflict.

One genuine conflict did show up: **two clips of the same bone fight, and the result is a number neither clip authored.**
```
idle (jaw 1.0) + talk_loop (jaw 0.06), weights 1.0 / 0.5  →  jaw = 0.687
```
So running two full-body clips at once is fine only if their jaw values agree. Masking solves this properly.

---

## 5. Making him feel *present* — the "stuck in a screen" part **[research]**

This is the part that actually sells Dexter rather than any animation polish. A character who lives in your screen needs to show that he **notices things.**

### 5.1 Eyes are the whole game
> "Humans blink to express thought, hesitation, and even to punctuate speech."
> "Eye movements are typically very jumpy because the eyes need to 'lock onto' something."
> — [Charios](https://charios.com/blog/vtuber-blink-animation-2d) / [AnimSchool](https://blog.animschool.edu/2024/06/)

Concrete spec:
- **Blink**: 0.1–0.2 s, close faster than open, brief hold at closed, **randomized interval** (never periodic). Dove has `lid_l` / `lid_r` and a `blink` clip.
- **Saccades**: quick eye darts every 1–4 s, landing on a point, holding, moving on. Not smooth drifting — *jumps*.
- **Gaze at the user** by default; break gaze when thinking; return when he speaks. This alone reads as "he is in there."

### 5.2 Idle should be 2–6 s and never identical
> "Between two and six seconds… anything shorter becomes instantly repetitive. Anything longer risks appearing too static."
> "Break your idle into smaller, independent sub-loops… start these loops at random offsets… 10% chance to scratch his nose every 30 seconds."
> — [Charios](https://charios.com/blog/idle-character-animation-for-incremental-games)

Dove's `idle` clip is **3.00 s** [measured] — inside the window. The problem is it plays *identically* every time. The fix is not a new clip: it is **random offset + independently running sub-layers** (breath 4 s, tail 5 s, ear 3 s), so the combined motion never repeats.

### 5.3 Make micro-gestures conditional, not random
Random fidgets read as noise. Conditional ones read as personality:
- user types → ears perk (`ear_l/ear_r` up), head tilts toward the field
- user idle 10 s → weight shift, slow blink, gaze drifts
- user does something right → ears up, tail flicks once, quick nod
- user is struggling → ears back, slower blinks, head tilt

Dove already has `readSituation` producing 9 situations. Those are your trigger table.

### 5.4 Respect what is already good
> "Lip Sync Priority: expressions should primarily affect eyes, eyebrows and other non-facial features. Avoid manipulating core lip-sync parameters — these are actively controlled by lip-sync."
> — [Persona Engine](https://github.com/fagenorn/handcrafted-persona-engine/blob/main/Live2D.md)

Dove's mouth is already owned by `makeLipSync()`. Never let a masked clip or a gesture touch `jaw` while he speaks. Eyes, ears, and tail are free real estate.

---

## 6. Concrete plan for the two weeks

### Week 1 — stop the wrongness (highest value first)

| # | Change | Effort | Why |
|---|---|---|---|
| 1 | **Mug: hide it whenever he talks.** `mug.visible = false` on talk clips, true on idle/sip | 1 h | Kills the second-mouth illusion outright |
| 2 | **Verify the jaw actually opens.** Instrument `jaw.scale.y` during speech; confirm the mouth reads on screen | 2 h | Measured bbox delta is 0.000 — fix or replace |
| 3 | **Mask jaw out of every clip** | 2 h | Guarantees lip-sync is the only writer; removes the `0.687` blend case |
| 4 | **Mask ear_l, ear_r, tail1–4, head** | 4 h | Unlocks secondary motion (§7) |
| 5 | **Spring physics on ears + tail** | 1 d | The single biggest "not stiff" win |

### Week 2 — make him alive

| # | Change | Effort |
|---|---|---|
| 6 | Randomized blink (0.1–0.2 s, non-periodic) | 3 h |
| 7 | Saccade system — eye darts every 1–4 s, gaze to user | 1 d |
| 8 | Layered idle: breath 4 s / tail 5 s / ear 3 s at random offsets | 1 d |
| 9 | Situation → micro-gesture table (9 `readSituation` states) | 1 d |
| 10 | Idle "notice" beats: reacts to typing, to silence, to correct answers | 1 d |

### Do not attempt
- **Re-authoring 111 clips by hand.** They are baked full-body; the cost is enormous and the payoff is small compared with masking.
- **Additive blending as a shortcut.** `makeClipAdditive` re-bases *every* track on frame 0, so an additive clip still touches all 24 nodes and will fight the body. It is the right tool only for a clip that is *already* masked to one chain.
- **Two full-body clips at once** without checking their `jaw` values match (see the `0.687` result).

### When a re-export from Blender is genuinely worth it
Only for: (a) a real sip that reaches the mouth; (b) upper-body-only clips; (c) blend shapes for expressions. Everything else in this document can be done in code against the existing GLB.

---

## 7. The one thing to build first

If you build nothing else this week, build this:

**A tiny motion layer that owns head, ears, tail and jaw, driven by springs and a clock.**

```ts
// per frame, after mixer.update()
head.rotation.z = spring(head.rotation.z, 0, dt, k=90, damping=12);
ear_l.rotation.x = springL(...) + perceptibleLiftOn(typing) - lagFrom(head);
tail1.rotation.y = wave(t * 0.7) * 0.15;         // base sway
tail2.rotation.y = wave(t * 0.7 - 0.12) * 0.15;  // lag 120 ms
tail3.rotation.y = wave(t * 0.7 - 0.24) * 0.15;  // lag 240 ms
tail4.rotation.y = wave(t * 0.7 - 0.36) * 0.15;  // lag 360 ms
jaw.scale.y = lipSync.sample(t);                 // untouched by any clip
```

The tail lags are the whole trick: **four segments, four delays**. That is what "not stiff" looks like in numbers. Everything else is polish on top of it.

---

## Sources

- Animworks — [Secondary Animation: The Subtle Art of Life](https://anim.works/secondary-animation/)
- Artemisia College — [Secondary Motion in Animation](https://www.artemisiacollege.com/feeds/blog/secondary-motion-animation-example)
- RebusFarm — [Follow Through and Overlapping Action](https://rebusfarm.net/blog/follow-through-and-overlapping-action-the-animation-principle-that-prevents-stiff-motion)
- Mighty Professional — [Animation: Blending, State Machines & IK](https://mightyprofessionalgaming.com/tutorials/animation-advanced-from-scratch.html)
- Codrops — [Interactive 3D Character with Three.js](https://tympanus.net/codrops/2019/10/14/how-to-create-an-interactive-3d-character-with-three-js/)
- Stack Overflow — [three.js animation layer mask](https://stackoverflow.com/questions/72601291/three-js-animation-layer-mask)
- three.js forum — [playing a single track](https://discourse.threejs.org/t/how-to-play-quaternionkeyframetrack-in-three-js/88269)
- Charios — [VTuber blink animation](https://charios.com/blog/vtuber-blink-animation-2d) · [Idle character animation](https://charios.com/blog/idle-character-animation-for-incremental-games)
- AnimSchool — [Basics of animation / idle breakdown](https://blog.animschool.edu/2024/06/)
- Persona Engine — [Live2D integration notes](https://github.com/fagenorn/handcrafted-persona-engine/blob/main/Live2D.md)
- three.js docs — [AnimationClip](https://threejs.org/docs/pages/AnimationClip.html) · [KeyframeTrack](https://threejs.org/docs/pages/KeyframeTrack.html)

---

# ADDENDUM — the lab's findings, 2026-12-11

Building the character lab (`/lab`) turned assumptions into measurements. Three
earlier claims were wrong and are corrected here rather than quietly dropped.

## The rig's real capability (definitive)

Rotating each bone 1.0 rad and sampling 967 skinned vertices:

| bone | verts moved | usable? |
|---|---|---|
| `root` | 100% | ✅ whole-body turns |
| `spine` | 59% | ✅ |
| `head` | 34% | ✅ |
| `portal` | 15% | ✅ |
| `tail1–4` | 14/14/9/5% | ✅ real secondary chain |
| `thigh/shin/foot` | 3–8% | ✅ |
| `jaw` | 6% | ✅ mouth height: 0.06→0.005, 1.0→0.075, 2.9→0.218 units |
| `lid_l`/`lid_r` | 1–2% | ✅ blink/squint |
| `arm_r` | 2% (16 verts) | ⚠️ twitch only |
| **`arm_l`** | **0%** | ❌ **pointing is impossible** |
| **`ear_l`/`ear_r`** | **0%** | ❌ ears cannot flick |
| **`mug`** | **0%** | ❌ cannot be hidden |

## Three corrections to the earlier dossier

1. **"Hide the mug with `mug.visible = false`" — wrong.** `mug` is a Bone with no
   mesh, and 0 vertices are weighted to it. The mug is baked into `ink_3`'s
   geometry (~42 of 507 vertices near the mug bone in bind pose). No code path
   can hide it. It must be split out in Blender or removed from the source art.

2. **"Ears are a free secondary-motion chain" — wrong.** `ear_l`/`ear_r` drive
   zero vertices. The tail is the only usable appendage.

3. **"Pointing can be done with quaternion aim" — wrong on this rig.** The math
   is correct and the control is built, but `arm_l` moves nothing. It is wired
   and disabled in the UI, waiting on a re-weight.

## The three bugs the lab found in its own code (all fixed)

- **Pose offsets accumulated every frame.** `+=` on the head turned a 0.34 rad
  tilt into 5.10 rad after ~14 frames. Fixed by resetting every owned bone to
  its bind pose at the top of each frame, then setting the offset once.
- **"Rest pose" was captured after the mixer had already posed the bones**, so
  every pose was layered on a moving target. Fixed by capturing rotations in
  the same `traverse` that collects the bones, before any AnimationAction exists.
- **Rotating the `root` bone to turn him fought the clips.** Replaced with a
  parent `THREE.Group` — rotating the parent is what "he turns around" actually
  means, and costs the rig nothing.

## What the lab can do today

Everything below is verified working, with the log confirming each action:

- **111 clips**, searchable, with duration, loop toggle and 0.15–2.0× speed
- **9 stage directions** — facing you, turned left/right, facing away, looking
  up/down/left/right, head tilt — all measured to work
- **12 expressions** built from jaw + lids + head + spine: neutral, smiling,
  grinning, serious, smirking, sassy, tired, good-morning energy, cute
  eyes/love, suspicious, whispering, tongue out
- **Laptop and phone props** can be toggled (they have real weighted meshes)
- **Orbit camera** for inspecting from any angle
- **Action log** with copy-to-clipboard, so anything found here becomes a bug report
- **`window.__labDebug()`** — dumps every owned bone's rotation, bind pose and scale

## What still needs Blender

In priority order:

1. **Weight `arm_l`** (and give it a proper 3-bone arm). This unlocks pointing,
   waving, and every gesture you listed.
2. **Split the mug out of `ink_3`** into its own mesh so it can be hidden or
   re-parented to the mouth for a real sip.
3. **Weight the ears.** Two bones, tiny amount of work, and it restores the
   second-most expressive part of the character.
4. **Add blend shapes** for smile/grin/frown if you want the mouth to shape
   rather than just open. The jaw is a scale, not a shape.

## The honest bottom line

Of the 24 requested animations: **11 work now** (5 stage directions, 6
expressions). **2 are blocked purely by binding** — pointing (all directions)
and the Crishtiano Ronaldo celebration (needs arms). **1 is impossible
altogether** — hiding the mug. The rest were animations you asked for from
scratch; the lab gives you the surface to specify and test them, but they still
have to be authored or generated, because the GLB has no clip for them.
