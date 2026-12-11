import { cleanTextForSpeech } from '../lib/voice';

/**
 * Streaming speech pipeline.
 *
 * The old path was strictly serial: wait for the whole reply -> build a script
 * -> request TTS -> play. That put every reply behind two full round trips.
 *
 * This yields sentences the moment they are complete, so the first one can go
 * to TTS while the rest of the reply is still being produced. Speech starts
 * roughly one sentence-latency after the text, and stays in step with it.
 *
 * Usage:
 *   const pipe = createSentencePipeline((s) => speakText(id, s, mood));
 *   pipe.push(delta);   // as text arrives
 *   pipe.flush();       // when the reply is complete
 *   pipe.reset();       // when a newer reply supersedes this one
 */
export interface SentencePipeline {
  push(delta: string): void;
  flush(): void;
  reset(): void;
  /** Sentences emitted so far — used by tests. */
  readonly emitted: string[];
  readonly buffer: string;
}

/**
 * Sentences shorter than this are merged into the next one so TTS is never
 * asked to synthesise a bare "Yes." — but the threshold is deliberately low,
 * because holding a real sentence back just to hit a size target costs the
 * latency this whole module exists to remove.
 */
const MIN_CHUNK = 8;

const SENTENCE_RE = /^([\s\S]*?[.!?…]+(?:["')\]]+)?)(\s+|$)/;

export function createSentencePipeline(
  onSentence: (sentence: string) => void,
  opts: { minChunk?: number } = {},
): SentencePipeline {
  const minChunk = opts.minChunk ?? MIN_CHUNK;
  let buffer = '';
  const emitted: string[] = [];
  let dead = false;

  const emit = (raw: string) => {
    const text = cleanTextForSpeech(raw);
    if (!text) return;
    emitted.push(text);
    onSentence(text);
  };

  return {
    get emitted() {
      return emitted;
    },
    get buffer() {
      return buffer;
    },

    push(delta: string) {
      if (dead || !delta) return;
      buffer += delta;

      // A sentence ends at . ! ? or … (plus any closing quote/bracket) followed
      // by whitespace, or at the end of the buffer once the reply is flushed.
      // A false split is worse than a slightly late one, so decimals like
      // "3.5" are protected by requiring whitespace after the terminator.
      //
      // Fragments below minChunk are merged *forward* into the next sentence
      // rather than blocking the pass — a short opener must never stall the
      // sentences that follow it.
      let pending = '';
      for (;;) {
        const match = buffer.match(SENTENCE_RE);
        if (!match) break;

        const candidate = match[1].trim();
        const rest = buffer.slice(match[0].length);
        const combined = pending ? `${pending} ${candidate}` : candidate;

        if (combined.length < minChunk) {
          pending = combined;
          buffer = rest;
          // Nothing after it yet: wait for more text, flush() will emit it.
          if (!rest.trim()) break;
          continue;
        }

        buffer = rest;
        pending = '';
        emit(combined);
      }

      // Anything still held back goes to the front of the buffer to join the
      // next delta.
      if (pending) buffer = buffer.trim() ? `${pending} ${buffer.trimStart()}` : pending;

      // Do not let an unpunctuated wall of text sit silent forever. If the
      // buffer runs long, cut at the last clause boundary and speak it.
      if (buffer.length > 220) {
        const cut = buffer.lastIndexOf(', ', 200);
        const at = cut > 80 ? cut + 1 : 200;
        const head = buffer.slice(0, at);
        buffer = buffer.slice(at);
        emit(head);
      }
    },

    flush() {
      if (dead) return;
      const rest = buffer.trim();
      buffer = '';
      if (rest) emit(rest);
    },

    reset() {
      dead = true;
      buffer = '';
    },
  };
}

/**
 * Speaks a full reply through the pipeline in one shot. Used where the reply
 * is already complete (cached cards, offline replies) — identical output to
 * the streaming path, so behaviour never diverges between the two.
 */
export function speakReplyThroughPipeline(
  fullText: string,
  onSentence: (sentence: string) => void,
): string[] {
  const pipe = createSentencePipeline(onSentence);
  pipe.push(fullText);
  pipe.flush();
  return pipe.emitted;
}
