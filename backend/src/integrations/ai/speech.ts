/**
 * Splits an assistant reply into spoken sentences, in the order a listener
 * should hear them.
 *
 * The chat SSE route uses this to emit `sentence` events alongside the final
 * `result`, so the client can begin synthesising speech from the first sentence
 * instead of waiting for the entire reply. Keeping it here (rather than in the
 * browser) means the text the user reads and the text Dove speaks come from one
 * source and cannot drift.
 */

const MIN_SPOKEN_CHARS = 8;

/** Strip anything that should not be read aloud. */
export function cleanForSpeech(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#>~]/g, '')
    .replace(/\b(\d+)\s*[x×]\s*(\d+)\s*[-–]\s*(\d+)\b/gi, '$1 sets of $2 to $3')
    .replace(/\b(\d+)\s*[x×]\s*(\d+)\b/gi, '$1 sets of $2')
    .replace(/\b(\d+)\s*m\b/g, '$1 minutes')
    .replace(/\b(\d+)\s*s\b/g, '$1 seconds')
    .replace(/\b(\d+)\s*h\b/g, '$1 hours')
    .replace(/\s*[·•]\s*/g, ', ')
    .replace(/:\s+/g, ', ')
    .replace(/;/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Sentence boundary: terminator, optional closing quote/bracket, then
 * whitespace. Requiring whitespace protects "3.5" and "5 p.m." from being cut
 * mid-number.
 */
const SENTENCE_RE = /^([\s\S]*?[.!?…]+(?:["')\]]+)?)(\s+|$)/;

export function splitSentences(raw: string, maxLen = 240): string[] {
  const text = cleanForSpeech(raw);
  if (!text) return [];

  const out: string[] = [];
  let rest = text;
  let pending = '';

  while (rest) {
    const m = rest.match(SENTENCE_RE);
    if (!m) break;
    const candidate = m[1].trim();
    const combined = pending ? `${pending} ${candidate}` : candidate;
    rest = rest.slice(m[0].length);

    if (combined.length < MIN_SPOKEN_CHARS) {
      pending = combined;
      continue;
    }
    pending = '';
    out.push(combined);
  }

  const tail = [pending, rest.trim()].filter(Boolean).join(' ');
  if (tail) out.push(tail);

  // Hard-split anything still long enough to make one giant TTS request.
  const bounded: string[] = [];
  for (const s of out) {
    if (s.length <= maxLen) {
      bounded.push(s);
      continue;
    }
    const words = s.split(' ');
    let part = '';
    for (const w of words) {
      if ((part ? `${part} ${w}` : w).length > maxLen && part) {
        bounded.push(part);
        part = w;
      } else {
        part = part ? `${part} ${w}` : w;
      }
    }
    if (part) bounded.push(part);
  }
  return bounded;
}

/** Cards a listener should hear, in reading order. */
export interface SpeechCard {
  type: string;
  title?: string | null;
  body?: string | null;
  items?: string[] | null;
}

export function replyToSpokenText(cards: SpeechCard[]): string {
  const parts: string[] = [];
  for (const card of cards) {
    switch (card.type) {
      case 'dove_message':
        // UI headings are not dialogue. This also matches streamed body extraction.
        parts.push(card.body ?? '');
        break;
      case 'quote_banner':
        parts.push(`Here is a thought to carry with you. ${card.body ?? ''}`);
        break;
      case 'insight_stat':
        parts.push(
          `${card.title ?? ''}. ${card.body ?? ''}${card.items?.length ? ` ${card.items.slice(0, 4).join('. ')}.` : ''}`,
        );
        break;
      case 'task_checklist':
        parts.push(
          `${card.title ?? ''}. ${card.body ?? ''}${
            card.items?.length ? ` Your steps are: ${card.items.slice(0, 5).join(', ')}.` : ''
          }`,
        );
        break;
      case 'video_card':
        parts.push(`Recommended tutorial: ${card.title ?? ''}. ${card.body ?? ''}`);
        break;
      case 'action_draft':
        parts.push(`${card.title ?? ''}. ${card.body ?? ''}`);
        break;
      default:
        break;
    }
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Pulls speakable text out of a *partial* Dove JSON reply as it streams in.
 *
 * The model does not stream prose — it streams a JSON object whose `cards`
 * array holds the reply. Waiting for the JSON to close before speaking would
 * bring back the exact latency this work removed, so instead we read `body`
 * values *while they are still being written* and speak the sentences that
 * have already completed inside them.
 *
 * A partial sentence is never spoken. Only text up to the last full stop in
 * the buffer is emitted, and the cursor remembers how much of each body has
 * been spoken so nothing repeats.
 */
export function createSpokenDeltaExtractor(): {
  /** Feed raw model deltas; returns sentences that became complete. */
  push(delta: string): string[];
  /** Flush any trailing text once the stream has ended. */
  flush(): string[];
} {
  let raw = '';
  // Per-body cursor: how far into that body's value we have already spoken.
  const cursors = new Map<number, number>();
  const spokenLengths = new Map<number, number>();

  const unescape = (value: string): string => {
    try {
      return JSON.parse(`"${value}"`) as string;
    } catch {
      // Trailing partial escapes are expected mid-stream; keep what we have.
      return value;
    }
  };

  /** Body values in the buffer, plus whether each one has closed. */
  const bodyValues = (): Array<{ start: number; value: string; closed: boolean }> => {
    const found: Array<{ start: number; value: string; closed: boolean }> = [];
    const re = /"body"\s*:\s*"((?:[^"\\]|\\.)*)("?)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(raw)) !== null) {
      found.push({ start: m.index, value: m[1], closed: m[2] === '"' });
    }
    return found;
  };

  const harvest = (final: boolean): string[] => {
    const out: string[] = [];
    for (const { start, value, closed } of bodyValues()) {
      const decoded = unescape(value);
      const already = cursors.get(start) ?? 0;
      // While the string is open, only speak up to the last terminator.
      const safeBoundary = closed
        ? decoded.length
        : Math.max(decoded.lastIndexOf('. '), decoded.lastIndexOf('! '), decoded.lastIndexOf('? '));
      const end = final ? decoded.length : closed ? decoded.length : safeBoundary + 1;
      if (end <= already) continue;

      const chunk = decoded.slice(already, end);
      cursors.set(start, end);
      const sentences = splitSentences(chunk);
      for (const sentence of sentences) {
        // A one-word fragment is a sign we cut mid-thought; hold it back unless
        // the stream is finishing.
        if (!final && sentence.split(' ').length < 3) continue;
        out.push(sentence);
        spokenLengths.set(start, (spokenLengths.get(start) ?? 0) + sentence.length);
      }
    }
    return out;
  };

  return {
    push(delta: string): string[] {
      raw += delta;
      return harvest(false);
    },
    flush(): string[] {
      return harvest(true);
    },
  };
}
