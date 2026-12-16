/** Shared drawing geometry, independent of React and audio. */
export type FaceState = {
  /** Eye radius. 48 is the resting size. */
  eye: number;
  /** How open each eye is, 0 = shut, 1 = open. This is what blinks move. */
  left: number;
  right: number;
  /** Pupil centre, in face units. Negative is left and up. */
  px: number;
  py: number;
  /** How far the pupils sit from the centre of each eye. */
  spread: number;
  pupil: number;
  /** Upper lid line, 0–1. Above 0.01 he is half-lidded. */
  lid: number;
  /** Brow height. Positive raises, negative lowers. */
  brow: number;
  /** Inner-brow slope. Positive lowers the inner ends (focus); negative raises them (concern). */
  pinch: number;
  /** One brow drawn differently from the other: the sceptical look. */
  asym: number;
  /** Mouth width. */
  mw: number;
  /** Mouth curve. Positive is a smile, negative is a frown. */
  curve: number;
  /** How far the mouth is open, in face units. */
  open: number;
  mx: number;
  my: number;
  /** Mouth rotation, degrees. */
  slant: number;
  /** Whole-head rotation, degrees. **/
  tilt: number;
  /** Head scale. */
  face: number;
  teeth: number;
  tongue: number;
};

/** The neutral face: wide eyes, flat mouth. */
export const NEUTRAL: FaceState = {
  eye: 48,
  left: 1,
  right: 1,
  px: 0,
  spread: 0,
  py: 4,
  pupil: 7,
  lid: 0,
  brow: 0,
  pinch: 0,
  asym: 0,
  mw: 52,
  curve: 0,
  open: 0,
  mx: 4,
  my: 0,
  slant: 0,
  tilt: 0,
  face: 1,
  teeth: 0,
  tongue: 0,
};

/**
 * Product gaze policy: the screen is the user. Expression-authored sideways or
 * downcast pupils must not make Dove address someone off-screen. Apply last,
 * independently of emotion, audio activity, pauses, or blink state.
 */
export function withUserGaze(
  face: Readonly<Partial<FaceState>> = {},
): Partial<FaceState> & { px: 0; py: 0; spread: 0 } {
  return { ...face, px: 0, py: 0, spread: 0 };
}
