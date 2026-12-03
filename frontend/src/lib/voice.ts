import type { DoveReply } from './types';

/**
 * Extracts a clean, natural-sounding spoken script from a structured DoveReply.
 */
export function replyToSpeechText(reply: Pick<DoveReply, 'cards'>): string {
  const parts: string[] = [];

  for (const card of reply.cards) {
    if (card.type === 'dove_message') {
      if (card.title && !/^dove\b/i.test(card.title.trim())) {
        parts.push(`${card.title}. ${card.body}`);
      } else {
        parts.push(card.body);
      }
    } else if (card.type === 'quote_banner') {
      parts.push(card.body);
    } else if (card.type === 'insight_stat') {
      const items = card.items?.slice(0, 4).join('. ');
      parts.push(items ? `${card.title}. ${card.body}. ${items}` : `${card.title}. ${card.body}`);
    } else if (card.type === 'task_checklist') {
      const items = card.items?.slice(0, 5).join(', ');
      parts.push(items ? `${card.title}. ${card.body}. Steps: ${items}` : `${card.title}. ${card.body}`);
    } else if (card.type === 'video_card') {
      parts.push(`Recommended tutorial: ${card.title}. ${card.body}`);
    } else if (card.type === 'action_draft') {
      parts.push(`${card.title}. ${card.body}`);
    }
  }

  return cleanTextForSpeech(parts.join(' '));
}

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#>~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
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
 * Splits long text on sentence boundaries (~220 chars) so Chromium/Safari
 * SpeechSynthesis never stalls on long replies.
 */
export function chunkSpeechText(text: string, maxLen = 220): string[] {
  const cleaned = cleanTextForSpeech(text);
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const sentences = cleaned.match(/[^.!?]+[.!?]*\s*/g) ?? [cleaned];
  const chunks: string[] = [];
  let buffer = '';

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;
    if ((buffer + ' ' + trimmed).trim().length <= maxLen) {
      buffer = buffer ? `${buffer} ${trimmed}` : trimmed;
    } else {
      if (buffer) chunks.push(buffer);
      if (trimmed.length <= maxLen) {
        buffer = trimmed;
      } else {
        // Hard-split oversized sentence on spaces
        const words = trimmed.split(/\s+/);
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
  return chunks;
}

/**
 * Splits speech into progressive playback chunks: a fast first sentence (<= 135 chars)
 * for ~650ms time-to-first-audio, followed by 180-char chunks prefetched concurrently.
 */
export function splitProgressiveChunks(text: string): string[] {
  const cleaned = cleanTextForSpeech(text);
  if (!cleaned) return [];
  if (cleaned.length <= 150) return [cleaned];

  const firstSentences = chunkSpeechText(cleaned, 135);
  if (firstSentences.length <= 1) return firstSentences;

  const first = firstSentences[0];
  const remainder = firstSentences.slice(1).join(' ');
  return [first, ...chunkSpeechText(remainder, 180)];
}
