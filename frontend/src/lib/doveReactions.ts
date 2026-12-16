/** Presentation only. Never grants tools, invents action success, or estimates speech. */
export const DOVE_REACTIONS = [
  'none',
  'smart_glasses',
  'lightbulb',
  'detective',
  'confetti',
  'boss',
  'knowing_wink',
  'raised_brow',
  'playful_challenge',
] as const;
export type DoveReaction = (typeof DOVE_REACTIONS)[number];
export function parseReaction(value: unknown): DoveReaction {
  if (value === undefined) return 'none';
  if (typeof value !== 'string' || !(DOVE_REACTIONS as readonly string[]).includes(value))
    throw new Error('Unsupported Dove reaction.');
  return value as DoveReaction;
}
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => {
  const x = clamp(n);
  return x * x * (3 - 2 * x);
};
/** Pure sampling against MEDIA time: pause, seek, replay and slow motion stay deterministic.
 * Reactions have one restrained entrance/hold/exit, never an independent looping clock. */
export function sampleReaction(
  kind: DoveReaction,
  positionMs: number,
  durationMs = 6200,
  reduced = false,
) {
  if (
    !Number.isFinite(positionMs) ||
    !Number.isFinite(durationMs) ||
    durationMs <= 0 ||
    kind === 'none'
  )
    return { opacity: 0, nod: 0, progress: 0, glint: 0 };
  const gesture = ['knowing_wink', 'raised_brow', 'playful_challenge'].includes(kind);
  const t = Math.max(0, positionMs),
    end = Math.min(
      durationMs,
      gesture ? 2600 : kind === 'lightbulb' ? 4200 : kind === 'confetti' ? 2600 : 6200,
    );
  const enter = smooth(t / 420),
    exit = 1 - smooth((t - (end - 420)) / 420);
  const progress = clamp(t / end),
    opacity = t >= end ? 0 : enter * exit;
  // Head and props share this nod. Mouth/brows/eyes retain the real speech frame.
  const nod = reduced
    ? 0
    : (kind === 'boss' || kind === 'smart_glasses'
        ? Math.sin(clamp((t - 420) / 750) * Math.PI) * 1.8
        : 0) * opacity;
  const glint = reduced ? 0 : Math.sin(clamp((t - 650) / 550) * Math.PI);
  return { opacity: reduced ? (t < end ? 1 : 0) : opacity, nod, progress, glint };
}
/** Mirrors the unmodified Swishy fill scene's head transform, including pose scale/tilt. */
export function reactionGeometry(
  width: number,
  height: number,
  faceSize: number,
  faceScale: number,
  tilt: number,
) {
  const u = (Math.min(width, height) / 1080) * 1.1;
  return { x: width / 2, y: height / 2 - 20 * u, scale: 2.6 * u * faceSize * faceScale, tilt };
}

/** Stable framing across all reactions: a prop appearing must not zoom the face. */
export function fullScreenReactionSize(width: number, height: number, requested = 1.5) {
  if (width <= 0 || height <= 0) return requested;
  const u = (Math.min(width, height) / 1080) * 1.1;
  const horizontal = (width / 2 - 14) / (2.6 * u * 145);
  const vertical = (height / 2 - 14 - 20 * u) / (2.6 * u * 205);
  return Math.max(0.2, Math.min(requested, horizontal, vertical));
}
/** Additive acting dials; the speech mouth is never touched. */
export function reactionActing(
  kind: DoveReaction,
  positionMs: number,
  durationMs: number,
  reduced: boolean,
) {
  const sample = sampleReaction(kind, positionMs, durationMs, reduced);
  const t = Math.max(0, positionMs);
  const pulse = reduced
    ? 0
    : sample.opacity * Math.sin(Math.min(1, Math.max(0, (t - 450) / 1000)) * Math.PI);
  return {
    wink: kind === 'knowing_wink' ? pulse : 0,
    brow: kind === 'raised_brow' ? pulse * 17 : kind === 'playful_challenge' ? pulse * 8 : 0,
    tilt: kind === 'playful_challenge' ? pulse * -2 : 0,
  };
}
