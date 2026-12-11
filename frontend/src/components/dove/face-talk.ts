/**
 * lip-sync for the 2D Swishy face.
 *
 * The scene ships its own mouth flap: a 4 Hz oscillator gated to each pose's
 * hold window, scaled by that pose's `talk` gain. It reads as speech but has
 * nothing to do with the words — he opens wide on "m". Freezing the scene with
 * `frame` freezes the mouth too, which is why the static face looks mute.
 *
 * The way back in is that mouth opening is a pure function of the frame:
 *
 *   localT   = (frame - poseStart) / poseSpan
 *   phase    = 2π · 4 · localT
 *   syllable = max(0, sin(phase) + 0.18·sin(2φ))^1.1 · gate
 *   opening  = max(0, open + 24 · talk · syllable)
 *
 * Inside a pose's hold, `open` and `talk` are constants, so the mouth is
 * determined by the frame and nothing else. Two useful properties follow:
 *
 *   1. Every frame in the hold renders the *same* expression — so we may jump
 *      between them freely without the face morphing or flickering.
 *   2. The available openings span 0 to ~106% of `open + 24·talk` — so we can
 *      hit any mouth shape the visemes ask for.
 *
 * The game is picking a frame whose opening matches the current viseme. We
 * don't solve analytically (the waveform is not monotonic); we build a tiny
 * lookup per pose once, and every sample after that is an array index.
 *
 * Two constraints the scene imposes, both discovered by probing the maths:
 *   - The pose starts morphing toward the next expression before the hold
 *     ends (attackFor). Stop short of that.
 *   - The scene blinks on a global clock (t = frame/duration). Those frames
 *     would close the eyes mid-line, so they are excluded from the lookup.
 *
 * None of this touches the installer's files. It all happens through the
 * public `frame` prop.
 */
import type { LipSync } from '../dove3d/lipsync';
import type { MouthShape } from './rig';

/** Frames in the portrait scene's loop. */
export const SCENE_FRAMES = 660;

/** Scene fps — the player's clock, and therefore the unit `frame` is in. */
export const SCENE_FPS = 30;

/** The scene's loop landings, copied from the installed scene's `landings`. */
const LANDINGS = [0, 0.08, 0.17, 0.26, 0.35, 0.44, 0.53, 0.62, 0.71, 0.8, 0.89, 0.985];

/** Per-pose `open` and `talk`, copied from the installed scene's expressions. */
const POSE_MOUTH: Array<{ open: number; talk: number }> = [
  { open: 0, talk: 1 },
  { open: 1, talk: 0.8 },
  { open: 4, talk: 1 },
  { open: 1, talk: 0.7 },
  { open: 5, talk: 1.12 },
  { open: 1, talk: 0.85 },
  { open: 2, talk: 0.6 },
  { open: 12, talk: 1.25 },
  { open: 1, talk: 0.8 },
  { open: 0, talk: 0.7 },
  { open: 3, talk: 1.1 },
  { open: 0, talk: 1 },
];

const at = (i: number) => Math.round(SCENE_FRAMES * LANDINGS[i]);

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** How far before a landing the scene begins morphing into the next pose. */
function attackFor(i: number): number {
  const prev = at(i - 1);
  const here = at(i);
  return Math.max(1, Math.min((here - prev) * 0.75, (here - prev) * 0.24));
}

/** The scene's blink envelope, sampled at a frame. Kept for window filtering. */
function blinkAt(frame: number): number {
  const t = frame / SCENE_FRAMES;
  const b = (a: number, z: number) => Math.max(0, Math.sin(Math.PI * clamp01((t - a) / (z - a))));
  return Math.max(b(0.12, 0.16), b(0.7, 0.735));
}

/**
 * How wide-open each viseme should be, as a fraction of the pose's maximum.
 * Reuses the jaw heights the 3D rig already validated — MBP shut, AA wide — so
 * the 2D and 3D faces can never disagree about what a word looks like.
 */
const VISEME_OPEN: Record<MouthShape, number> = {
  MBP: 0, // lips pressed — the shape that proves sync is real
  rest: 0,
  sad: 0.06,
  smile: 0.12,
  FV: 0.14,
  grin: 0.2,
  L: 0.26,
  WQ: 0.32,
  I: 0.44,
  U: 0.5,
  E: 0.58,
  O: 0.72,
  AA: 1.0,
  yawn: 1.0,
};

/** Openness the scene produces at `frame`, for pose `p`, ignoring the gate. */
function openingAt(frame: number, p: number): number {
  const start = at(p);
  const next = at(Math.min(p + 1, LANDINGS.length - 1));
  const span = Math.max(1, next - start);
  const localT = clamp01((frame - start) / span);
  const phase = 2 * Math.PI * 4 * localT;
  const syllable = Math.pow(Math.max(0, Math.sin(phase) + 0.18 * Math.sin(2 * phase)), 1.1);
  const { open, talk } = POSE_MOUTH[p];
  return Math.max(0, open + 24 * talk * syllable);
}

/** The largest opening a pose can reach — the denominator of "fully open". */
function maxOpening(p: number): number {
  return POSE_MOUTH[p].open + 24 * POSE_MOUTH[p].talk;
}

/**
 * A frame schedule for one pose: for every openness step, the cleanest frame
 * that produces it. Built once, then indexed.
 */
interface PoseLadder {
  /** Frame for openness level `i / STEPS` of the *absolute* opening range. */
  frames: Int16Array;
  /** The narrowest the mouth can get in this pose's clean window. */
  floor: number;
  /** Earliest usable frame (end of the previous pose's morph). */
  first: number;
  /** Latest usable frame (start of the next pose's morph). */
  last: number;
}

const STEPS = 64; // openness resolution: ~1.6% of the pose's range

function buildLadder(p: number): PoseLadder {
  const start = at(p);
  const next = at(Math.min(p + 1, LANDINGS.length - 1));
  const span = Math.max(1, next - start);

  // The scene fades its speech gate OUT over the last 12% of the hold, before
  // it starts morphing. Inside that fade the mouth is driven shut regardless
  // of the frame, which is a dead zone we must not pick frames from: it was
  // the reason "m" kept landing half-open.
  const gateOutStart = next - span * 0.12;
  const morphStart = next - attackFor(Math.min(p + 1, LANDINGS.length - 1));

  const first = Math.ceil(start);
  const last = Math.floor(Math.min(gateOutStart, morphStart));

  // Candidates: frames with no blink, and not inside the attack ramp.
  const clean: Array<{ frame: number; opening: number }> = [];
  for (let f = first; f <= last; f++) {
    if (blinkAt(f) > 0.02) continue;
    clean.push({ frame: f, opening: openingAt(f, p) });
  }

  const top = maxOpening(p);
  // Some poses hold the mouth open at their baseline (`open` above zero) and
  // the blink-free window can clip the deepest trough, so they cannot shut all
  // the way. Measure the floor rather than assuming it is zero.
  const floor = clean.length ? Math.min(...clean.map((c) => c.opening)) : 0;

  // The ladder spans floor → top, so half of it is spent between a shut mouth
  // and the pose's own resting opening. That resolution is not wasted: it is
  // the difference between a closed "m" and a barely-parted vowel.
  const bandSpan = Math.max(1e-3, top - floor);
  const frames = new Int16Array(STEPS + 1);
  for (let i = 0; i <= STEPS; i++) {
    const want = floor + (bandSpan * i) / STEPS;
    let best = clean.length ? clean[0].frame : first;
    let bestErr = Infinity;
    for (const c of clean) {
      const err = Math.abs(c.opening - want);
      if (err < bestErr) {
        bestErr = err;
        best = c.frame;
      }
    }
    frames[i] = best;
  }

  return { frames, floor, first, last };
}

const ladderCache = new Map<number, PoseLadder>();

function ladderFor(p: number): PoseLadder {
  let l = ladderCache.get(p);
  if (!l) {
    l = buildLadder(p);
    ladderCache.set(p, l);
  }
  return l;
}

export interface FaceTalkOptions {
  /** The pose the face is parked on. 0 is the lobby / neutral. */
  pose?: number;
}

/**
 * Turn a viseme timeline into frames.
 *
 * `frameFor(tMs)` takes milliseconds since Dove started speaking and returns
 * the scene frame to render. The frame always sits inside the pose's hold, so
 * the eyes, brows and mouth-corner stay exactly where the mood put them and
 * only the mouth moves.
 */
export function makeFaceTalk(sync: LipSync, opts: FaceTalkOptions = {}) {
  const pose = opts.pose ?? 0;
  const ladder = ladderFor(pose);
  const { frames, floor } = ladder;
  const top = maxOpening(pose);
  // Band the ladder spans, as a fraction of the pose's absolute maximum. The
  // viseme's 0..1 openness is absolute, so it has to be rescaled into the
  // reachable band or a shut "m" would land mid-ladder.
  const spanRatio = Math.max(1e-3, (top - floor) / top);

  /**
   * One viseme per frame of speech. Holding a shape for less than this would
   * flicker at 30 fps; holding it much longer would make the mouth lag.
   */
  const HOLD_MS = 1000 / SCENE_FPS;

  let lastSlot = -1;
  let lastFrame = frames[0];

  const frameFor = (tMs: number): number => {
    const slot = Math.floor(tMs / HOLD_MS);
    if (slot === lastSlot) return lastFrame;
    lastSlot = slot;

    // Which mouth it is, from the viseme. This is the authority.
    const shape = sync.shapeAt(tMs);
    const shapeOpen: number = VISEME_OPEN[shape] ?? 0.4;

    // `sample` is not used here. It eases between shapes over the first 45% of
    // each segment, so the opening samples of a closure still carry the vowel
    // before it ("m" reading half-open) and the mouth lags the text by a
    // syllable. The viseme identity has no lag and is what the eye reads.
    const openness = shapeOpen;

    // Map the viseme's 0..1 onto this pose's reachable band. Without this a
    // pose whose floor is 0.14 would never shut its lips on "m".
    const idx = Math.round(clamp01((openness - floor / top) / spanRatio) * STEPS);
    lastFrame = frames[Math.max(0, Math.min(STEPS, idx))];
    return lastFrame;
  };

  return {
    frameFor,
    pose,
    /** Frames this pose can safely use, for debugging and tests. */
    window: { first: ladder.first, last: ladder.last },
    /** Openness ratio (0..1) the scene will render at a given frame. */
    ratioAt: (frame: number) => openingAt(frame, pose) / maxOpening(pose),
  };
}

/** Exposed for tests: the raw geometry, without a viseme timeline. */
export const _faceTalkInternals = {
  at,
  attackFor,
  openingAt,
  maxOpening,
  ladderFor,
  VISEME_OPEN,
  POSE_MOUTH,
  LANDINGS,
};
