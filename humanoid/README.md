# Dove Humanoid — your starting file

`dove_humanoid.blend` · Blender 4.2 LTS · 2.2 MB

Open it, hit Play, and you have a rigged character ready to pose. This file is
for **you to animate by hand**; everything below is what I set up so you don't
have to.

---

## What's in the file

| | |
|---|---|
| **DoveBody** | one continuous mesh, 53,116 verts / 53,728 faces |
| **DoveRig** | 22 bones, Mixamo naming |
| **Skinning** | automatic weights, **0 unweighted vertices** — nothing will tear |
| **IK** | legs and arms, 4 targets + 4 pole targets |
| **Face** | `eye.L`, `eye.R`, `brow.L`, `brow.R`, `mouth` as separate objects |
| **Lighting** | 3-point (key / fill / rim) |
| **Camera** | 55 mm, framed on the character, transparent background |

---

## The rig

```
mixamorig:Hips
└── mixamorig:Spine
    └── mixamorig:Spine1
        └── mixamorig:Spine2
            ├── mixamorig:Neck
            │   └── mixamorig:Head
            ├── mixamorig:LeftShoulder
            │   └── mixamorig:LeftArm
            │       └── mixamorig:LeftForeArm
            │           └── mixamorig:LeftHand
            └── mixamorig:RightShoulder ... (mirror)
mixamorig:LeftUpLeg  →  LeftLeg  →  LeftFoot  →  LeftToeBase
mixamorig:RightUpLeg →  RightLeg →  RightFoot →  RightToeBase
```

Bone names use the **`mixamorig:` prefix and `.L/.R` sides**, which is exactly
what Mixamo's retargeter expects. Feet sit at Z = 0 precisely, so the character
drops into any scene without floating or sinking.

---

## Animating by hand

1. Select **DoveRig**, press `Ctrl+Tab` to enter Pose Mode.
2. Select a bone, `R` to rotate. That's the whole workflow.
3. Move an **`IK_Left_Foot`** empty and the whole leg follows — much faster than
   rotating three bones to keep a foot planted.
4. Drag a **`POLE_*`** empty to swing the knee or elbow direction.
5. To keyframe: `I` on the bone, or select all and `K` → *Rotation*.

**Bone axes:** X is the bend axis on limbs, so `R` `X` `X` folds elbows and
knees the right way. If a joint bends sideways instead, you're on the wrong axis.

### Making a loop
- Set the timeline to frame `1` and `24` (or `30`).
- Pose on `1`, copy the pose to the last frame with `Ctrl+C` / `Ctrl+V` in pose
  mode, then scrub to the middle and pose the extreme.
- Set scene end frame to the last frame, and export.

---

## Getting Mixamo animations onto it

1. **Mixamo →** upload `dove_humanoid.glb`, or skip straight to step 2 since the
   rig is already Mixamo-named.
2. Pick an animation, **Download as FBX**, tick *Skin* off, *30 fps*, *Without
   Keyframes* off.
3. In Blender: `File → Import → FBX`, then select your imported armature →
   **Object Data Properties → Bone Shapes** isn't what you want — instead open
   the **Action Editor** and assign the imported action to `DoveRig`.
4. If the action drives its own skeleton, use **NLA** or the
   `Retarget` add-on: map `mixamorig:Hips → mixamorig:Hips`, and so on. Names
   match, so the mapping table fills itself.

Because the skeleton is standard, **most Mixamo clips drop in with no
retargeting at all**. That is the entire reason for building it this way.

---

## Swapping in the cartoon character later

The mesh and the rig are separate. When you have the raccoon model ready:

1. Append it into this scene.
2. Select raccoon → then `Shift` select `DoveRig` → `Ctrl+P` → **Armature
   Deform (With Automatic Weights)**.
3. Delete `DoveBody`.

Same rig, same animations, same Mixamo library — new character. That's the
payoff for doing it in this order.

---

## Known rough edges

Honest list, so you're not surprised:

- **It's a mannequin.** Capsules for limbs, a block for a hand. It reads as
  male-proportioned and slightly stiff. Fine for blocking animation, not a
  final character.
- **The hips still bulge** where the hip capsule meets the torso. If it bothers
  you, select `DoveBody`, add a *Smooth* modifier with 2 iterations on that
  vertex group only.
- **The hand is a mitt**, no fingers. Add fingers before close-up work.
- **IK is set up but not keyed.** The constraints are live; if you want to bake
  an IK animation to FK for export, use `Pose → Animation → Bake Action`.
- **No facial rig yet.** Eyes/brows/mouth are separate objects, so you can move
  them by hand; shape keys would be the next step if you want expressions.

---

## Files

| File | What |
|---|---|
| `dove_humanoid.blend` | the working file — open this |
| `dove_humanoid.glb` | export, Mixamo/three.js ready |
| `build_humanoid.py` | the generator, if you want to change proportions |
| `presentation_front.png` | front view |
| `presentation_34.png` | three-quarter view |

To rebuild after editing `build_humanoid.py`:

```bash
blender --background --python build_humanoid.py
```
