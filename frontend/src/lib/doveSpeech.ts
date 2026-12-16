/**
 * Provider-independent audio/face contract and deterministic timeline sampler.
 * All times are milliseconds into the AUDIO, never performance.now().
 * No punctuation timing is guessed here: silence comes from alignment gaps.
 */
import { NEUTRAL, type FaceState } from './doveFaceState';
import { EXPRESSION_DRAWINGS, type DoveExpression } from './doveExpressions';

export const SPEECH_VISEMES = ['rest', 'MBP', 'FV', 'L', 'WQ', 'I', 'U', 'E', 'O', 'AA'] as const;
export type SpeechViseme = (typeof SPEECH_VISEMES)[number];
export type SpeechMouth = { openness: number; width: number; roundness: number };
export type VisemeCue = { startMs: number; endMs: number; shape: SpeechViseme; strength?: number };
export type ExpressionCue = { atMs: number; expression: DoveExpression; transitionMs: number };
export interface SpeechTimeline {
  version: 1;
  text: string;
  durationMs: number;
  visemes: VisemeCue[];
  expressions: ExpressionCue[];
}
export interface SpeechFrame {
  expression: DoveExpression;
  face: FaceState;
  mouth: SpeechMouth;
  viseme: SpeechViseme;
  speaking: boolean;
}

export const REST_MOUTH: SpeechMouth = { openness: 0, width: 1, roundness: 0 };
const MOUTHS: Record<SpeechViseme, SpeechMouth> = {
  rest: REST_MOUTH,
  MBP: REST_MOUTH,
  FV: { openness: 0.07, width: 1.08, roundness: 0 },
  L: { openness: 0.28, width: 0.9, roundness: 0.1 },
  WQ: { openness: 0.17, width: 0.55, roundness: 0.9 },
  I: { openness: 0.28, width: 1.18, roundness: 0 },
  U: { openness: 0.38, width: 0.63, roundness: 0.9 },
  E: { openness: 0.48, width: 1.15, roundness: 0.05 },
  O: { openness: 0.73, width: 0.66, roundness: 1 },
  AA: { openness: 1, width: 1.02, roundness: 0.25 },
};

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${label} must be an object.`);
  return value as Record<string, unknown>;
}
function number(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} must be a finite number between ${min} and ${max}.`);
  }
  return value;
}

/** Validate untrusted API/file input before it can control the face. */
export function parseSpeechTimeline(input: unknown): {
  timeline: SpeechTimeline;
  warnings: string[];
} {
  const data = object(input, 'Timeline');
  if (data.version !== 1) throw new Error('Unsupported timeline version; expected 1.');
  if (typeof data.text !== 'string' || data.text.length > 30_000)
    throw new Error('text must be a string of at most 30,000 characters.');
  const durationMs = number(data.durationMs, 'durationMs', 1, 1_800_000);
  if (!Array.isArray(data.visemes) || data.visemes.length > 30_000)
    throw new Error('visemes must be an array of at most 30,000 cues.');
  if (!Array.isArray(data.expressions) || data.expressions.length > 1000)
    throw new Error('expressions must be an array of at most 1,000 cues.');
  const warnings: string[] = [];
  let previousEnd = 0;
  const visemes = data.visemes.map((raw, i): VisemeCue => {
    const cue = object(raw, `visemes[${i}]`);
    const startMs = number(cue.startMs, `visemes[${i}].startMs`, 0, durationMs);
    const endMs = number(cue.endMs, `visemes[${i}].endMs`, 0, durationMs);
    if (endMs <= startMs || startMs < previousEnd)
      throw new Error(`visemes[${i}] must have positive duration and not overlap earlier cues.`);
    if (!SPEECH_VISEMES.includes(cue.shape as SpeechViseme))
      throw new Error(`Unknown viseme at index ${i}. Map provider phonemes to Dove visemes first.`);
    previousEnd = endMs;
    const strength =
      cue.strength === undefined ? undefined : number(cue.strength, `visemes[${i}].strength`, 0, 1);
    return {
      startMs,
      endMs,
      shape: cue.shape as SpeechViseme,
      ...(strength === undefined ? {} : { strength }),
    };
  });
  let previousAt = -1;
  const expressions = data.expressions.map((raw, i): ExpressionCue => {
    const cue = object(raw, `expressions[${i}]`);
    const atMs = number(cue.atMs, `expressions[${i}].atMs`, 0, durationMs);
    if (atMs <= previousAt) throw new Error('Expression cues must be strictly ordered by atMs.');
    previousAt = atMs;
    let expression: DoveExpression = 'neutral';
    if (typeof cue.expression === 'string' && Object.hasOwn(EXPRESSION_DRAWINGS, cue.expression)) {
      expression = cue.expression as DoveExpression;
    } else warnings.push(`Unknown expression at ${atMs} ms; using neutral.`);
    return {
      atMs,
      expression,
      transitionMs:
        cue.transitionMs === undefined ? 250 : number(cue.transitionMs, 'transitionMs', 0, 2000),
    };
  });
  if (!expressions.length || expressions[0].atMs > 0)
    expressions.unshift({ atMs: 0, expression: 'neutral', transitionMs: 0 });
  if (!visemes.length)
    warnings.push(
      'No aligned visemes: the mouth will stay at rest. Text alone is not audio alignment.',
    );
  return { timeline: { version: 1, text: data.text, durationMs, visemes, expressions }, warnings };
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
function mixFace(from: FaceState, to: FaceState, amount: number): FaceState {
  const t = clamp(amount);
  const smooth = t * t * (3 - 2 * t);
  const out = {} as FaceState;
  for (const key of Object.keys(NEUTRAL) as (keyof FaceState)[])
    out[key] = from[key] + (to[key] - from[key]) * smooth;
  return out;
}

/** Last cue whose timestamp is <= time. O(log n), including after a seek. */
function indexAt<T>(items: readonly T[], time: number, at: (item: T) => number): number {
  let lo = 0,
    hi = items.length - 1,
    result = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (at(items[mid]) <= time) {
      result = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return result;
}

export const LISTENING_FRAME: SpeechFrame = {
  expression: 'neutral',
  face: { ...NEUTRAL },
  mouth: REST_MOUTH,
  viseme: 'rest',
  speaking: false,
};

/** Compile once per utterance; sampling is independent of frame rate and seek history. */
export function compileSpeechTimeline(timeline: SpeechTimeline) {
  const transitions: { from: FaceState; to: FaceState }[] = [];
  timeline.expressions.forEach((cue, i) => {
    let from = { ...NEUTRAL };
    if (i > 0) {
      const previous = timeline.expressions[i - 1];
      const transition = transitions[i - 1];
      from = mixFace(
        transition.from,
        transition.to,
        previous.transitionMs === 0 ? 1 : (cue.atMs - previous.atMs) / previous.transitionMs,
      );
    }
    transitions.push({ from, to: { ...NEUTRAL, ...EXPRESSION_DRAWINGS[cue.expression] } });
  });

  function sample(timeMs: number, playing = true, reducedMotion = false): SpeechFrame {
    const time = Number.isFinite(timeMs) ? Math.max(0, Math.min(timeline.durationMs, timeMs)) : 0;
    const ei = Math.max(
      0,
      indexAt(timeline.expressions, time, (cue) => cue.atMs),
    );
    const cue = timeline.expressions[ei];
    const transition = transitions[ei];
    const face = mixFace(
      transition.from,
      transition.to,
      reducedMotion || cue.transitionMs === 0 ? 1 : (time - cue.atMs) / cue.transitionMs,
    );
    const vi = indexAt(timeline.visemes, time, (item) => item.startMs);
    const v = timeline.visemes[vi];
    const active =
      playing &&
      !reducedMotion &&
      timeMs >= 0 &&
      timeMs < timeline.durationMs &&
      v &&
      time < v.endMs;
    const viseme: SpeechViseme = active ? v.shape : 'rest';
    const rawTarget = MOUTHS[viseme];
    const target =
      active && v?.strength !== undefined
        ? { ...rawTarget, openness: rawTarget.openness * v.strength }
        : rawTarget;
    let mouth = target;
    // A short opening blend softens popping; rests and MBP close immediately.
    // Never blend across an alignment gap or continue moving during a pause.
    if (active && target.openness > 0) {
      const previous = timeline.visemes[vi - 1];
      const prior = previous && Math.abs(previous.endMs - v.startMs) < 0.02 ? previous : null;
      const from = prior
        ? { ...MOUTHS[prior.shape], openness: MOUTHS[prior.shape].openness * (prior.strength ?? 1) }
        : REST_MOUTH;
      const amount = clamp((time - v.startMs) / Math.min(20, (v.endMs - v.startMs) * 0.25));
      mouth = {
        openness: from.openness + (target.openness - from.openness) * amount,
        width: from.width + (target.width - from.width) * amount,
        roundness: from.roundness + (target.roundness - from.roundness) * amount,
      };
    }
    return {
      expression: cue.expression,
      face,
      mouth,
      viseme,
      speaking: Boolean(active && viseme !== 'rest'),
    };
  }
  return { sample, timeline };
}
