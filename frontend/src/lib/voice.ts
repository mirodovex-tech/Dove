import type { BubbleMood, DoveReply } from './types';

/**
 * Extracts a clean, natural-sounding spoken script from a structured DoveReply,
 * preserving natural pauses and emotional punctuation between cards and items.
 */
export function replyToSpeechText(reply: Pick<DoveReply, 'cards'>): string {
  const parts: string[] = [];

  for (const card of reply.cards) {
    if (card.type === 'dove_message') {
      if (card.title && !/^dove\b/i.test(card.title.trim())) {
        const punctuatedTitle = /[.!?]$/.test(card.title.trim())
          ? card.title.trim()
          : `${card.title.trim()}...`;
        parts.push(`${punctuatedTitle} ${card.body}`);
      } else {
        parts.push(card.body);
      }
    } else if (card.type === 'quote_banner') {
      parts.push(`Here is a thought to carry with you... ${card.body}`);
    } else if (card.type === 'insight_stat') {
      const items = card.items?.slice(0, 4).join('. ');
      parts.push(
        items
          ? `${card.title}... ${card.body} ${items}.`
          : `${card.title}... ${card.body}`,
      );
    } else if (card.type === 'task_checklist') {
      const items = card.items?.slice(0, 5).join(', ');
      parts.push(
        items
          ? `${card.title}... ${card.body} Your steps are: ${items}.`
          : `${card.title}... ${card.body}`,
      );
    } else if (card.type === 'video_card') {
      parts.push(`Recommended tutorial... ${card.title}. ${card.body}`);
    } else if (card.type === 'action_draft') {
      parts.push(`${card.title}... ${card.body}`);
    }
  }

  return cleanTextForSpeech(parts.join(' '));
}

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#>~]/g, '')
    .replace(/\b(\d+)\s*[x×]\s*(\d+)\s*[-–]\s*(\d+)\b/gi, '$1 sets of $2 to $3')
    .replace(/\b(\d+)\s*[x×]\s*(\d+)\b/gi, '$1 sets of $2')
    .replace(/\b(\d+)\s*\/\s*(side|leg|arm|rep|day|week|month|mo)\b/gi, '$1 per $2')
    .replace(/\b(\d+)\s*m\b/g, '$1 minutes')
    .replace(/\b(\d+)\s*s\b/g, '$1 seconds')
    .replace(/\b(\d+)\s*h\b/g, '$1 hours')
    .replace(/\s*[·•]\s*/g, ', ')
    .replace(/\s+—\s+/g, ', — ')
    .replace(/:\s+/g, '... ')
    .replace(/;\s+/g, ', ')
    .replace(/\.{3,}/g, '...')
    .replace(/!{2,}/g, '!')
    .replace(/\?{2,}/g, '?')
    .replace(/\s+/g, ' ')
    .trim();
}

const EXCITED_CUE_RE =
  /\b(great job|awesome|amazing|congratulations|proud|nailed|crush|celebrat|momentum|unstoppable|win|wins|hooray|streak)\b/i;
const EMPATHY_CUE_RE =
  /\b(sorry|tough|missed|struggl|careful|objection|reason|breath|slow down|rest|burnout|overbooked|secret|calm|gently|pause)\b/i;

export type SpokenChunkEmotion = BubbleMood | 'inquisitive' | 'empathetic';

export function detectChunkEmotion(
  sentence: string,
  fallbackMood: BubbleMood = 'encouraging',
): SpokenChunkEmotion {
  const trimmed = sentence.trim();
  if (!trimmed) return fallbackMood;
  if (trimmed.endsWith('?')) return 'inquisitive';
  if (trimmed.endsWith('!') || EXCITED_CUE_RE.test(trimmed)) return 'celebratory';
  if (trimmed.includes('...') || trimmed.includes('—') || EMPATHY_CUE_RE.test(trimmed)) {
    return 'empathetic';
  }
  return fallbackMood;
}

export function emotionToApiMood(emotion: SpokenChunkEmotion): BubbleMood {
  if (emotion === 'celebratory') return 'celebratory';
  if (emotion === 'empathetic') return 'focused';
  if (emotion === 'inquisitive') return 'encouraging';
  return emotion;
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

export function getAvailableVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  try {
    return window.speechSynthesis.getVoices();
  } catch {
    return [];
  }
}

/**
 * Picks the clearest natural-sounding English voice available on the device.
 */
export function pickPreferredVoice(
  voices: SpeechSynthesisVoice[],
  preferredUri?: string | null,
  gender?: 'female' | 'male',
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  if (preferredUri) {
    const exact = voices.find((v) => v.voiceURI === preferredUri);
    if (exact) return exact;
  }

  const english = voices.filter((v) => /^en\b/i.test(v.lang));
  const pool = english.length > 0 ? english : voices;

  const ranked = [...pool].sort((a, b) => scoreVoice(b, gender) - scoreVoice(a, gender));
  return ranked[0] ?? null;
}

const FEMALE_VOICE_RE =
  /samantha|ava|emma|aria|jenny|libby|sonia|natasha|zira|victoria|karen|moira|tessa|fiona|susan|hazel|female|woman/i;
const MALE_VOICE_RE =
  /andrew|brian|daniel|guy|ryan|david|alex|mark|george|oliver|liam|thomas|arthur|male|man\b/i;

function scoreVoice(voice: SpeechSynthesisVoice, gender?: 'female' | 'male'): number {
  let score = 0;
  const name = voice.name.toLowerCase();
  if (/natural|neural|online|premium|enhanced/i.test(name)) score += 50;
  if (/google|samantha|ava|andrew|brian|emma|allison|serena|daniel|aria|jenny|guy|libby/i.test(name)) {
    score += 25;
  }
  if (gender === 'female') {
    if (FEMALE_VOICE_RE.test(name)) score += 60;
    else if (MALE_VOICE_RE.test(name)) score -= 40;
  } else if (gender === 'male') {
    if (MALE_VOICE_RE.test(name)) score += 60;
    else if (FEMALE_VOICE_RE.test(name)) score -= 40;
  }
  if (!voice.localService) score += 10;
  if (/en-us|en-gb/i.test(voice.lang)) score += 8;
  if (voice.default) score += 4;
  return score;
}

/**
 * Splits long text on sentence boundaries (preserving emotional punctuation)
 * so every sentence receives tailored prosody without stalls.
 */
export function chunkSpeechText(text: string, maxLen = 190): string[] {
  const cleaned = cleanTextForSpeech(text);
  if (!cleaned) return [];
  if (cleaned.length <= maxLen && !/[.!?]\s+/.test(cleaned)) return [cleaned];

  const sentences = cleaned.match(/[^.!?]+[.!?]*\s*/g) ?? [cleaned];
  const chunks: string[] = [];

  for (const rawSentence of sentences) {
    const trimmed = rawSentence.trim();
    if (!trimmed) continue;

    if (trimmed.length <= maxLen) {
      chunks.push(trimmed);
      continue;
    }

    // Split oversized sentences cleanly at commas/dashes before word boundaries
    const clauses = trimmed.split(/(?<=[,;—])\s+/);
    let buffer = '';
    for (const clause of clauses) {
      if ((buffer + ' ' + clause).trim().length <= maxLen) {
        buffer = buffer ? `${buffer} ${clause}` : clause;
      } else {
        if (buffer) chunks.push(buffer);
        if (clause.length <= maxLen) {
          buffer = clause;
        } else {
          const words = clause.split(/\s+/);
          let part = '';
          for (const word of words) {
            if ((part + ' ' + word).trim().length > maxLen && part) {
              chunks.push(part);
              part = word;
            } else {
              part = part ? `${part} ${word}` : word;
            }
          }
          buffer = part;
        }
      }
    }
    if (buffer) chunks.push(buffer);
  }
  return chunks;
}

/**
 * Splits speech into progressive sentence chunks (fast first sentence <= 135 chars
 * followed by emotion-preserved sentence chunks prefetched concurrently).
 */
export function splitProgressiveChunks(text: string): string[] {
  const cleaned = cleanTextForSpeech(text);
  if (!cleaned) return [];
  const sentences = chunkSpeechText(cleaned, 165);
  if (sentences.length <= 1) return sentences;

  // Keep the very first chunk snappy (<=135 chars) for low time-to-first-audio
  if (sentences[0].length > 135) {
    return [...chunkSpeechText(sentences[0], 135), ...sentences.slice(1)];
  }
  return sentences;
}
