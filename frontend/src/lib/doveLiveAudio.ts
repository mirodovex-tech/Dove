import type { DoveExpression } from './doveExpressions';
import type { SpeechTimeline } from './doveSpeech';

/** Audio-energy fallback, NOT phoneme alignment. Silence is measured, never guessed from text. */
export function timelineFromPcm(
  channels: Float32Array[],
  sampleRate: number,
  text: string,
  expression: DoveExpression,
): SpeechTimeline {
  if (!channels.length || !channels[0].length || !Number.isFinite(sampleRate) || sampleRate < 8000)
    throw new Error('Invalid decoded voice audio.');
  const length = channels[0].length;
  if (channels.some((c) => c.length !== length)) throw new Error('Audio channels do not match.');
  const durationMs = (length / sampleRate) * 1000;
  if (durationMs > 300000) throw new Error('Voice clip is too long.');
  const stride = Math.max(1, Math.round(sampleRate * 0.025));
  const energies: number[] = [];
  for (let start = 0; start < length; start += stride) {
    let sum = 0,
      count = 0;
    for (const channel of channels)
      for (let i = start; i < Math.min(length, start + stride); i += 4) {
        sum += channel[i] ** 2;
        count++;
      }
    energies.push(Math.sqrt(sum / Math.max(1, count)));
  }
  const sorted = [...energies].sort((a, b) => a - b);
  const reference = Math.max(0.015, sorted[Math.floor(sorted.length * 0.9)] ?? 0.015);
  const gate = Math.max(0.003, reference * 0.07);
  return {
    version: 1,
    text,
    durationMs,
    expressions: [{ atMs: 0, expression, transitionMs: 0 }],
    visemes: energies.flatMap((energy, i) =>
      energy <= gate
        ? []
        : [
            {
              startMs: ((i * stride) / sampleRate) * 1000,
              endMs: (Math.min(length, (i + 1) * stride) / sampleRate) * 1000,
              shape: 'AA' as const,
              strength: Math.min(1, Math.max(0.12, (energy / reference) ** 0.65)),
            },
          ],
    ),
  };
}

/** Preserve every word, but bound each provider request. */
export function splitLiveSpeech(text: string, limit = 1200): string[] {
  if (!Number.isInteger(limit) || limit < 32 || limit > 1500)
    throw new Error('Invalid speech limit.');
  let rest = text.trim();
  const chunks: string[] = [];
  while (rest.length > limit) {
    const window = rest.slice(0, limit + 1);
    let end = Math.max(
      window.lastIndexOf('. '),
      window.lastIndexOf('! '),
      window.lastIndexOf('? '),
    );
    if (end < limit / 3) end = window.lastIndexOf(' ');
    if (end < 1) end = limit;
    else if (/[.!?]/.test(window[end])) end++;
    chunks.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export function clampCompanionPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
) {
  return {
    x: Math.max(8, Math.min(x, viewportWidth - width - 8)),
    y: Math.max(8, Math.min(y, viewportHeight - height - 8)),
  };
}

/** Small first checked speech packet; follow-up packets are bounded but amortise
 * synthesis overhead. This only receives the final, validated response plan.
 */
export function splitConversationalSpeech(text: string): string[] {
  const source = text.trim();
  const first = splitLiveSpeech(source, 220)[0];
  if (!first) return [];
  return [first, ...splitLiveSpeech(source.slice(first.length).trimStart(), 600)];
}

/** Voice defaults to the fast lane only for short conversational turns. Explicit
 * depth/planning and longer turns keep Auto; this is not an action permission.
 */
export function conversationThinkingMode(text: string, mode: 'voice' | 'text'): 'fast' | 'auto' {
  if (
    mode === 'text' ||
    text.length > 220 ||
    /\b(?:in detail|detailed|step by step|thorough|deep(?:ly)?|analy[sz]e|compare|plan|strategy|debug|architecture|schedule|calculate|research)\b/i.test(
      text,
    )
  )
    return 'auto';
  return 'fast';
}
