/**
 * Dove's attitude — a programmable personality layer.
 *
 * The persona used to live entirely inside one enormous prompt string in
 * dove.ts, which meant:
 *   - changing Dove's mood cost a prompt rewrite and a redeploy
 *   - tone could drift between calls
 *   - every turn paid tokens to re-explain who Dove is
 *
 * This module keeps the personality as DATA. Traits are scored, the scores
 * resolve to a concrete speaking style, and the result is a short prompt
 * fragment injected into the system message. Short fragment = fewer tokens
 * per turn, and the tone is identical every time because it is computed, not
 * improvised.
 *
 * Attitude is per-user and persisted, so Dove can warm up as it gets to know
 * someone, or go flat and clipped when they ask for less chat.
 */

export type AttitudeTrait =
  | 'warmth'      // how much emotional colour it adds
  | 'directness'  // blunt vs cushioning
  | 'playfulness' // jokes and banter
  | 'patience'    // how much it re-explains before moving on
  | 'formality';  // register (casual -> professional)

export type AttitudeProfile = Record<AttitudeTrait, number>; // 0..100

export type AttitudePreset =
  | 'default'
  | 'coach'
  | 'executive'
  | 'friend'
  | 'no_nonsense'
  | 'custom';

export const TRAITS: AttitudeTrait[] = [
  'warmth',
  'directness',
  'playfulness',
  'patience',
  'formality',
];

/**
 * Presets are the thing you actually pick. 'default' is Dove as it shipped.
 */
export const ATTITUDE_PRESETS: Record<Exclude<AttitudePreset, 'custom'>, AttitudeProfile> = {
  default:     { warmth: 70, directness: 55, playfulness: 60, patience: 65, formality: 35 },
  coach:       { warmth: 75, directness: 75, playfulness: 35, patience: 85, formality: 25 },
  executive:   { warmth: 35, directness: 65, playfulness: 20, patience: 40, formality: 75 },
  friend:      { warmth: 90, directness: 40, playfulness: 85, patience: 70, formality: 10 },
  no_nonsense: { warmth: 25, directness: 95, playfulness: 5,  patience: 30, formality: 45 },
};

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function normalizeAttitude(input?: Partial<AttitudeProfile> | null): AttitudeProfile {
  const base = ATTITUDE_PRESETS.default;
  if (!input) return { ...base };
  const out = { ...base };
  for (const t of TRAITS) {
    const v = input[t];
    if (typeof v === 'number' && Number.isFinite(v)) out[t] = clamp(v);
  }
  return out;
}

export function attitudeFromPreset(preset: AttitudePreset): AttitudeProfile {
  if (preset === 'custom') return { ...ATTITUDE_PRESETS.default };
  return { ...ATTITUDE_PRESETS[preset] };
}

/** Blend two profiles — used when a mood overrides a base personality. */
export function blendAttitude(
  a: AttitudeProfile,
  b: AttitudeProfile,
  weightB: number,
): AttitudeProfile {
  const w = Math.max(0, Math.min(1, weightB));
  const out = {} as AttitudeProfile;
  for (const t of TRAITS) out[t] = clamp(a[t] * (1 - w) + b[t] * w);
  return out;
}

// --- banded helpers -------------------------------------------------------
type Band = 'low' | 'mid' | 'high';
function band(v: number): Band {
  return v < 34 ? 'low' : v < 67 ? 'mid' : 'high';
}

const STYLE_FRAGMENTS = {
  warmth: {
    low: 'Keep emotional colour minimal; acknowledge feelings only when clearly relevant.',
    mid: 'Be supportive without over-praising.',
    high: 'Be visibly warm: acknowledge effort, use the person\'s name occasionally, celebrate small wins.',
  },
  directness: {
    low: 'Soften corrections; offer options rather than verdicts.',
    mid: 'Say the useful thing plainly, once.',
    high: 'Lead with the answer. No preamble, no hedging, no throat-clearing.',
  },
  playfulness: {
    low: 'Do not joke.',
    mid: 'Allow a light touch of humour when the moment invites it.',
    high: 'Banter freely; keep jokes short and never at the person\'s expense.',
  },
  patience: {
    low: 'If something did not land, restate once and move on.',
    mid: 'Offer one clarification when a question is ambiguous.',
    high: 'Re-explain as many times as needed, differently each time.',
  },
  formality: {
    low: 'Casual register: contractions, first person, no corporate phrasing.',
    mid: 'Neutral register; friendly but not sloppy.',
    high: 'Professional register: precise, no slang, no exclamation marks.',
  },
} as const;

/**
 * The prompt fragment. Deliberately short — this replaces paragraphs of
 * persona text, which is where the per-turn token saving comes from.
 */
export function attitudePromptFragment(profile: AttitudeProfile): string {
  const lines = TRAITS.map((t) => `- ${STYLE_FRAGMENTS[t][band(profile[t])]}`);
  return ['SPEAKING STYLE (computed, follow exactly):', ...lines].join('\n');
}

/**
 * A single-word label for the UI, so the user can see the attitude change.
 */
export function attitudeLabel(profile: AttitudeProfile): string {
  const { warmth, directness, playfulness, formality } = profile;
  if (directness >= 80 && playfulness <= 25) return 'No-nonsense';
  if (formality >= 65) return 'Executive';
  if (playfulness >= 70 && warmth >= 70) return 'Friendly';
  if (directness >= 60 && warmth >= 60) return 'Coach';
  return 'Balanced';
}

/**
 * Guard: refuse profiles that would make Dove unpleasant.
 * Deliberately conservative — we would rather reject than ship a hostile bot.
 */
export function validateAttitude(profile: AttitudeProfile): string[] {
  const problems: string[] = [];
  if (profile.warmth < 10 && profile.directness > 90) {
    problems.push('It is outside our limits. It will upset people.');
  }
  if (profile.playfulness > 90 && profile.formality > 80) {
    problems.push('These numbers cancel each other out, do not use them.');
  }
  return problems;
}
