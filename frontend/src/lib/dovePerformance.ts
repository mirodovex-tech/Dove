import { parseReaction, type DoveReaction } from './doveReactions';
import { EXPRESSION_DRAWINGS, type DoveExpression } from './doveExpressions';
import { parseSpeechTimeline, type SpeechTimeline } from './doveSpeech';
export type VoiceStyle = 'warm' | 'gentle' | 'firm' | 'bright' | 'amused';
export interface DoveResponsePlan {
  version: 1;
  characterVersion: string;
  mode: 'conversational' | 'focused';
  expression: DoveExpression;
  restingExpression: DoveExpression;
  voice: { style: VoiceStyle; laugh: 'none' | 'amused' };
  utterances: {
    id: string;
    text: string;
    expression: DoveExpression;
    voiceStyle: VoiceStyle;
    laugh: 'none' | 'amused';
  }[];
  timing: 'awaiting_audio_alignment';
  reaction?: DoveReaction;
}
export type AlignedPhrase = { id: string; startMs: number; endMs: number };
const expressions = Object.keys(EXPRESSION_DRAWINGS);
const styles = ['warm', 'gentle', 'firm', 'bright', 'amused'];
/** Validate network plans without letting model metadata create arbitrary face states. */
export function parseResponsePlan(raw: unknown): DoveResponsePlan {
  if (!raw || typeof raw !== 'object') throw new Error('Missing response plan.');
  const p = raw as DoveResponsePlan;
  if (
    p.version !== 1 ||
    !['dove-1', 'dove-3'].includes(p.characterVersion) ||
    p.timing !== 'awaiting_audio_alignment' ||
    !['conversational', 'focused'].includes(p.mode) ||
    !expressions.includes(p.expression) ||
    !expressions.includes(p.restingExpression) ||
    !p.voice ||
    !styles.includes(p.voice.style) ||
    !['none', 'amused'].includes(p.voice.laugh) ||
    !Array.isArray(p.utterances) ||
    p.utterances.length > 300
  )
    throw new Error('Unsupported response plan.');
  parseReaction(p.reaction);
  const ids = new Set<string>();
  for (const u of p.utterances) {
    if (
      !u ||
      typeof u.id !== 'string' ||
      !u.id ||
      ids.has(u.id) ||
      typeof u.text !== 'string' ||
      u.text.length > 2000 ||
      !expressions.includes(u.expression) ||
      !styles.includes(u.voiceStyle) ||
      !['none', 'amused'].includes(u.laugh)
    )
      throw new Error('Invalid response phrase.');
    ids.add(u.id);
  }
  return p;
}
/**
 * Only the actual audio alignment supplies times and visemes. The response plan
 * supplies ALL expressions, so an aligner cannot invent a conflicting mood.
 * A matching audio file/duration still needs to be checked by the playback UI.
 */
export function bindPlanToAlignedAudio(
  rawPlan: unknown,
  rawTimeline: unknown,
  phrases: AlignedPhrase[],
  options: { expressionLeadMs?: number; transitionMs?: number } = {},
): SpeechTimeline {
  const plan = parseResponsePlan(rawPlan);
  const { timeline } = parseSpeechTimeline(rawTimeline);
  if (
    timeline.text !== plan.utterances.map((u) => u.text).join(' ') ||
    phrases.length !== plan.utterances.length
  )
    throw new Error('The alignment does not match these words.');
  const lead = Math.max(0, Math.min(150, options.expressionLeadMs ?? 0));
  const transition = Math.max(0, Math.min(500, options.transitionMs ?? 220));
  if (!Number.isFinite(lead) || !Number.isFinite(transition))
    throw new Error('Invalid expression timing options.');
  let previousEnd = 0;
  const cues = [{ atMs: 0, expression: plan.expression, transitionMs: 0 }];
  phrases.forEach((p, i) => {
    if (
      p.id !== plan.utterances[i].id ||
      !Number.isFinite(p.startMs) ||
      !Number.isFinite(p.endMs) ||
      p.startMs < previousEnd ||
      p.endMs <= p.startMs ||
      p.endMs > timeline.durationMs
    )
      throw new Error('Invalid aligned phrase boundaries.');
    const atMs = i === 0 ? Math.max(0, p.startMs - lead) : Math.max(previousEnd, p.startMs - lead);
    previousEnd = p.endMs;
    const cue = {
      atMs,
      expression: plan.utterances[i].expression,
      transitionMs: atMs === 0 ? 0 : transition,
    };
    if (atMs === 0) cues[0] = cue;
    else if (atMs === cues[cues.length - 1].atMs) cues[cues.length - 1] = cue;
    else cues.push(cue);
  });
  return parseSpeechTimeline({ ...timeline, expressions: cues }).timeline;
}
