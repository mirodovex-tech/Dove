/**
 * Stage directions for the character lab.
 *
 * ⚠️ These limits are MEASURED from the rig, not guessed. Rotating each bone
 * 1.0 rad and sampling 967 skinned vertices gives the truth:
 *
 *   root    100% of verts move   ✓ whole-body turns work
 *   spine    59%                  ✓
 *   head     34%                  ✓
 *   tail1-4  5–14%                ✓ the tail is a real secondary chain
 *   portal   15%                  ✓
 *   thigh/shin/foot  3–8%         ✓ legs move
 *   jaw       6%                  ✓ mouth opens (verified: 0.075 → 0.218 height)
 *   lid_l/r   1–2%                ✓ can blink
 *   arm_r     2%                  ✓ barely — 16 verts
 *   arm_l     0%                  ✗ NOTHING IS WEIGHTED TO IT
 *   ear_l/r   0%                  ✗ NOTHING IS WEIGHTED TO THEM
 *   mug       0%                  ✗ the mug is baked into ink_3's geometry
 *
 * So pointing, ear flicks and mug-hiding are impossible in code against this
 * GLB. They need a Blender re-export. Everything else is fair game, and the
 * lab only offers what actually works.
 */

import * as THREE from 'three';

export type StageBone =
  | 'root'
  | 'spine'
  | 'head'
  | 'jaw'
  | 'tail1'
  | 'tail2'
  | 'tail3'
  | 'tail4';

export type PoseOffsets = Partial<Record<StageBone, [number, number, number]>>;

export interface StageDirection {
  id: string;
  label: string;
  note: string;
  pose: PoseOffsets;
  /** Can the user override him from here, or is he deliberately closed off? */
  keepGaze: boolean;
  /** Verified working on this rig. */
  works: boolean;
}

export const STAGE_DIRECTIONS: StageDirection[] = [
  {
    id: 'front',
    label: 'Facing you',
    note: 'Default. Eyes on the person, mouth free for lip-sync.',
    pose: {},
    keepGaze: true,
    works: true,
  },
  {
    id: 'turn_left',
    label: 'Turned left',
    note: 'Head and shoulders left. Verified: head drives 34% of the mesh, spine 59%.',
    pose: { head: [0, 0.62, 0], spine: [0, 0.22, 0] },
    keepGaze: false,
    works: true,
  },
  {
    id: 'turn_right',
    label: 'Turned right',
    note: 'Mirror of left.',
    pose: { head: [0, -0.62, 0], spine: [0, -0.22, 0] },
    keepGaze: false,
    works: true,
  },
  {
    id: 'look_away',
    label: 'Facing away',
    note: 'Whole body turned from the glass — root drives 100% of the mesh, so this really turns him around.',
    pose: { root: [0, Math.PI * 0.94, 0], head: [0, -0.1, 0], tail1: [0, 0.3, 0], tail2: [0, 0.34, 0], tail3: [0, 0.38, 0], tail4: [0, 0.42, 0] },
    keepGaze: false,
    works: true,
  },
  {
    id: 'look_up',
    label: 'Looking up',
    note: 'Head back, spine follows. Chin up.',
    pose: { head: [-0.52, 0, 0], spine: [-0.12, 0, 0] },
    keepGaze: false,
    works: true,
  },
  {
    id: 'look_down',
    label: 'Looking down',
    note: 'Chin tucked. Reads as reading, sulking, or checking a phone.',
    pose: { head: [0.55, 0, 0], spine: [0.16, 0, 0] },
    keepGaze: false,
    works: true,
  },
  {
    id: 'look_left',
    label: 'Eyes left',
    note: 'Side-eye to his left. Short of a full turn.',
    pose: { head: [0, 0.34, 0.12] },
    keepGaze: false,
    works: true,
  },
  {
    id: 'look_right',
    label: 'Eyes right',
    note: 'Side-eye to his right.',
    pose: { head: [0, -0.34, -0.12] },
    keepGaze: false,
    works: true,
  },
  {
    id: 'tilt_curious',
    label: 'Head tilt',
    note: 'The most useful expression in the rig. One number.',
    pose: { head: [0, 0, 0.3] },
    keepGaze: true,
    works: true,
  },
];

/* ------------------------------------------------------------- pointing */

export type PointTarget =
  | 'up' | 'down' | 'left' | 'right' | 'forward' | 'back'
  | 'up_left' | 'up_right' | 'down_left' | 'down_right';

export const POINT_TARGETS: { id: PointTarget; label: string; dir: THREE.Vector3 }[] = [
  { id: 'up', label: 'Up', dir: new THREE.Vector3(0, 1, 0) },
  { id: 'down', label: 'Down', dir: new THREE.Vector3(0, -1, 0) },
  { id: 'left', label: 'Left', dir: new THREE.Vector3(-1, 0, 0) },
  { id: 'right', label: 'Right', dir: new THREE.Vector3(1, 0, 0) },
  { id: 'forward', label: 'Forward', dir: new THREE.Vector3(0, 0, 1) },
  { id: 'back', label: 'Behind', dir: new THREE.Vector3(0, 0, -1) },
  { id: 'up_left', label: 'Up-left', dir: new THREE.Vector3(-0.7, 0.7, 0) },
  { id: 'up_right', label: 'Up-right', dir: new THREE.Vector3(0.7, 0.7, 0) },
  { id: 'down_left', label: 'Down-left', dir: new THREE.Vector3(-0.7, -0.7, 0) },
  { id: 'down_right', label: 'Down-right', dir: new THREE.Vector3(0.7, -0.7, 0) },
];

/**
 * Aims a bone by rotating its rest direction onto the target.
 * Used for pointing — but note arm_l has NO skinned vertices on this GLB,
 * so pointing currently does nothing visible. arm_r has 16 verts (2%), which
 * is enough to twitch, not to point. Kept here so the control is ready the
 * moment the rig is fixed.
 */
export function aimArm(
  arm: THREE.Object3D,
  targetDir: THREE.Vector3,
  restDir = new THREE.Vector3(0, -1, 0),
  blend = 1,
): void {
  const from = restDir.clone().normalize();
  const to = targetDir.clone().normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(from, to);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.12));
  arm.quaternion.slerpQuaternions(new THREE.Quaternion(), q, blend);
}

/* ----------------------------------------------------------------- smiles */

/**
 * There are no blend shapes on this model, so every expression is built from
 * four things the rig actually obeys:
 *
 *  - jaw.scale.y  → mouth height. Measured: 0.06 = 0.005 units tall (shut),
 *                   1.0 = 0.075 (rest), 2.9 = 0.218 (wide open)
 *  - lid_l/lid_r  → eyelid height, drives blink and squint
 *  - head rotation → tilt sells almost every emotion on its own
 *  - spine rotation → lean in/out, weight
 *
 * Ears are NOT available (no weights) — anything that mentions ears in an
 * older note is superseded by the measurements above.
 */
export interface Expression {
  id: string;
  label: string;
  note: string;
  jaw: number; // multiplier on jaw.scale.y
  lid: number; // eyelid height offset
  head: [number, number, number];
  spine: number;
  /** Verified on this rig. */
  works: boolean;
}

export const EXPRESSIONS: Expression[] = [
  { id: 'neutral', label: 'Neutral', note: 'Resting face. The baseline.', jaw: 1, lid: 0, head: [0, 0, 0], spine: 0, works: true },
  { id: 'smile', label: 'Smiling', note: 'Warm. Lids lower slightly — a real smile involves the eyes.', jaw: 1.25, lid: -0.008, head: [-0.05, 0, 0.1], spine: -0.03, works: true },
  { id: 'grin', label: 'Grinning', note: 'Mouth open wide, head back, lean in. The "you did it" face.', jaw: 2.4, lid: -0.012, head: [-0.12, 0, 0.06], spine: -0.08, works: true },
  { id: 'serious', label: 'Serious', note: 'Lids down, jaw shut, no tilt — tilt softens him.', jaw: 0.85, lid: 0.01, head: [0.04, 0, 0], spine: 0.05, works: true },
  { id: 'smirk', label: 'Smirking', note: 'Half a smile and a head tilt. He knows something.', jaw: 1.1, lid: -0.005, head: [-0.02, 0.14, 0.22], spine: -0.04, works: true },
  { id: 'sassy', label: 'Sassy', note: 'Big tilt, jaw ajar. Use sparingly.', jaw: 1.5, lid: -0.008, head: [0.05, -0.2, 0.34], spine: 0.06, works: true },
  { id: 'tired', label: 'Tired', note: 'Lids heavy, jaw slack, spine folded forward.', jaw: 1.05, lid: 0.014, head: [0.16, 0, 0.08], spine: 0.14, works: true },
  { id: 'energetic', label: 'Good-morning energy', note: 'Everything lifted. The counterweight to Tired.', jaw: 1.8, lid: -0.01, head: [-0.1, 0, -0.06], spine: -0.1, works: true },
  { id: 'love', label: 'Cute eyes / love', note: 'Tilt down and to the side with lids low. Reads as fond.', jaw: 1.15, lid: -0.014, head: [-0.06, 0.1, 0.26], spine: -0.05, works: true },
  { id: 'suspicious', label: 'Suspicious', note: 'Lids narrowed, chin out.', jaw: 1, lid: 0.012, head: [-0.04, 0.22, -0.06], spine: 0.03, works: true },
  { id: 'whisper', label: 'Whispering', note: 'Leans in, jaw barely moves. For things the user should not hear.', jaw: 1.35, lid: 0.004, head: [0.1, -0.3, 0.14], spine: -0.12, works: true },
  { id: 'tongue_out', label: 'Tongue out', note: 'Pushes tongue_0 forward and scales it. Cheeky, not anatomical.', jaw: 2.2, lid: -0.006, head: [-0.04, 0, 0.12], spine: -0.02, works: true, tongue: true } as Expression & { tongue?: boolean },
];

/** Bones verified to have zero skinned vertices — shown as disabled in the UI. */
export const DEAD_BONES = ['arm_l', 'ear_l', 'ear_r', 'mug'] as const;
