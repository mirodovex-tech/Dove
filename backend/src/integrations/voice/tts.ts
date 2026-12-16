import { readLimitedResponse } from '../../lib/limited-response.js';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { AppError } from '../../lib/errors.js';

export type TtsProvider =
  | 'edge'
  | 'voicebox'
  | 'groq'
  | 'gemini'
  | 'openai'
  | 'elevenlabs'
  | 'cartesia'
  | 'speechma';

export type TtsMood = 'encouraging' | 'focused' | 'celebratory';

export type TtsGender = 'female' | 'male';

export type TtsVoiceOption = {
  id: string;
  label: string;
  gender?: TtsGender;
};

export type TtsConfig = {
  provider: TtsProvider | null;
  apiKey?: string;
  baseUrl?: string;
  voice?: string;
  model?: string;
  /** Optional provider override used specifically when gender === 'male'. */
  maleOverride?: {
    provider: TtsProvider;
    apiKey: string;
    baseUrl?: string;
    voice?: string;
    model?: string;
  };
};

export type TtsSynthesisInput = {
  text: string;
  mood?: TtsMood;
  voice?: string;
  gender?: TtsGender;
  rate?: number;
};

export type TtsSynthesisResult = {
  audio: Buffer;
  contentType: 'audio/mpeg' | 'audio/wav';
  provider: TtsProvider;
  voice: string;
};

export const PROVIDER_LABELS: Record<TtsProvider, string> = {
  edge: 'Dove Neural (Free Built-in)',
  voicebox: 'Voicebox (Open Source)',
  groq: 'Groq Orpheus',
  gemini: 'Google Gemini TTS',
  openai: 'OpenAI Neural TTS',
  elevenlabs: 'ElevenLabs',
  cartesia: 'Cartesia Sonic',
  speechma: 'Speechma API',
};

export const PROVIDER_VOICES: Record<TtsProvider, TtsVoiceOption[]> = {
  edge: [
    {
      id: 'en-US-AvaMultilingualNeural',
      label: 'Ava — Female (Warm & expressive)',
      gender: 'female',
    },
    {
      id: 'en-US-AndrewMultilingualNeural',
      label: 'Andrew — Male (Friendly & upbeat)',
      gender: 'male',
    },
    {
      id: 'en-US-EmmaMultilingualNeural',
      label: 'Emma — Female (Bright & cheerful)',
      gender: 'female',
    },
    { id: 'en-US-BrianMultilingualNeural', label: 'Brian — Male (Calm & steady)', gender: 'male' },
    { id: 'en-GB-SoniaNeural', label: 'Sonia — Female (British · Warm)', gender: 'female' },
    { id: 'en-GB-RyanNeural', label: 'Ryan — Male (British · Crisp)', gender: 'male' },
    {
      id: 'en-AU-NatashaNeural',
      label: 'Natasha — Female (Australian · Lively)',
      gender: 'female',
    },
  ],
  voicebox: [
    { id: 'kokoro:af_heart', label: 'Kokoro Heart — Female (Warm & expressive)', gender: 'female' },
    { id: 'kokoro:am_adam', label: 'Kokoro Adam — Male (Upbeat coach)', gender: 'male' },
    {
      id: 'kokoro:af_bella',
      label: 'Kokoro Bella — Female (Friendly & natural)',
      gender: 'female',
    },
    { id: 'kokoro:bf_emma', label: 'Kokoro Emma — Female (British & clear)', gender: 'female' },
    { id: 'default', label: 'Voicebox Default Profile' },
  ],
  groq: [
    { id: 'autumn', label: 'Autumn — Female (Warm & expressive)', gender: 'female' },
    { id: 'troy', label: 'Troy — Male (Upbeat coach)', gender: 'male' },
    { id: 'diana', label: 'Diana — Female (Bright & clear)', gender: 'female' },
    { id: 'austin', label: 'Austin — Male (Steady & grounded)', gender: 'male' },
    { id: 'hannah', label: 'Hannah — Female (Friendly & natural)', gender: 'female' },
    { id: 'daniel', label: 'Daniel — Male (Calm narrator)', gender: 'male' },
  ],
  gemini: [
    { id: 'Kore', label: 'Kore — Female (Warm & upbeat)', gender: 'female' },
    { id: 'Puck', label: 'Puck — Male (Lively & fun)', gender: 'male' },
    { id: 'Aoede', label: 'Aoede — Female (Breezy & playful)', gender: 'female' },
    { id: 'Charon', label: 'Charon — Male (Calm & steady)', gender: 'male' },
    { id: 'Zephyr', label: 'Zephyr — Female (Bright & clear)', gender: 'female' },
  ],
  openai: [
    { id: 'coral', label: 'Coral — Female (Warm & expressive)', gender: 'female' },
    { id: 'onyx', label: 'Onyx — Male (Warm & steady)', gender: 'male' },
    { id: 'shimmer', label: 'Shimmer — Female (Bright & cheerful)', gender: 'female' },
    { id: 'echo', label: 'Echo — Male (Friendly & clear)', gender: 'male' },
    { id: 'nova', label: 'Nova — Female (Friendly & energetic)', gender: 'female' },
    { id: 'sage', label: 'Sage — Female (Calm & thoughtful)', gender: 'female' },
  ],
  elevenlabs: [
    { id: 'EXAVITQu4vr4xnSDxMaL', label: 'Sarah — Female (Warm & reassuring)', gender: 'female' },
    { id: 'pNInz6obpgDQGcFmaJgB', label: 'Adam — Male (Confident coach)', gender: 'male' },
    { id: '21m00Tcm4TlvDq8ikWAM', label: 'Rachel — Female (Clear & expressive)', gender: 'female' },
    {
      id: 'XB0fDUnXU5powFXDhCwa',
      label: 'Charlotte — Female (Playful & smooth)',
      gender: 'female',
    },
  ],
  cartesia: [
    {
      id: '79a125e8-cd45-4c13-8a67-188112f4dd22',
      label: 'British Lady — Female (Clear & lively)',
      gender: 'female',
    },
    {
      id: 'a0e99841-438c-4a64-b679-ae501e7d6091',
      label: 'Barbershop Man — Male (Warm)',
      gender: 'male',
    },
    {
      id: '694f9389-aac1-45b6-b726-9d9369183238',
      label: 'Reflective Woman — Female (Calm)',
      gender: 'female',
    },
  ],
  speechma: [
    { id: 'voice-1', label: 'Speechma Default (voice-1)', gender: 'female' },
    { id: 'voice-2', label: 'Speechma Voice 2', gender: 'male' },
    { id: 'voice-3', label: 'Speechma Voice 3' },
  ],
};

export function defaultVoiceForProvider(
  provider: TtsProvider,
  configuredVoice?: string,
  gender?: TtsGender,
): string {
  if (configuredVoice?.trim()) return configuredVoice.trim();
  if (gender) {
    const match = PROVIDER_VOICES[provider].find((v) => v.gender === gender);
    if (match) return match.id;
  }
  return PROVIDER_VOICES[provider][0].id;
}

export function resolveEffectiveTtsConfig(
  ttsConfig: TtsConfig,
  input: Pick<TtsSynthesisInput, 'gender' | 'voice'>,
): { effectiveConfig: TtsConfig; effectiveVoice: string; usedMaleOverride: boolean } {
  const override = ttsConfig.maleOverride;
  if (input.gender === 'male' && override && override.apiKey) {
    const allowedIds = new Set(PROVIDER_VOICES[override.provider].map((v) => v.id));
    const requestedForOverride =
      input.voice && allowedIds.has(input.voice) ? input.voice : undefined;
    const effectiveVoice = defaultVoiceForProvider(
      override.provider,
      requestedForOverride ?? override.voice,
      'male',
    );
    return {
      effectiveConfig: {
        provider: override.provider,
        apiKey: override.apiKey,
        baseUrl: override.baseUrl,
        voice: override.voice,
        model: override.model,
      },
      effectiveVoice,
      usedMaleOverride: true,
    };
  }

  const provider = ttsConfig.provider;
  const effectiveVoice = provider
    ? defaultVoiceForProvider(provider, input.voice ?? ttsConfig.voice, input.gender)
    : '';
  return { effectiveConfig: ttsConfig, effectiveVoice, usedMaleOverride: false };
}

export type SentenceEmotion =
  | 'celebratory'
  | 'inquisitive'
  | 'empathetic'
  | 'encouraging'
  | 'focused';

const EXCITED_CUE_RE =
  /\b(great job|awesome|amazing|congratulations|proud|nailed|crush|celebrat|momentum|unstoppable|win|wins|hooray|streak)\b/i;
const EMPATHY_CUE_RE =
  /\b(sorry|tough|missed|struggl|careful|objection|reason|breath|slow down|rest|burnout|overbooked|secret|calm|gently|pause)\b/i;

/**
 * Normalizes written shorthand and punctuation into natural spoken phrasing so
 * neural and browser voices pause, breathe, and pronounce sets/durations naturally.
 */
export function formatTextForNaturalSpeech(raw: string): string {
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

/**
 * Detects sentence-level emotion from punctuation and phrasing for more human prosody.
 */
export function detectSentenceEmotion(
  sentence: string,
  fallbackMood: TtsMood = 'encouraging',
): SentenceEmotion {
  const trimmed = sentence.trim();
  if (!trimmed) return fallbackMood;

  if (trimmed.endsWith('?')) return 'inquisitive';
  if (trimmed.endsWith('!') || EXCITED_CUE_RE.test(trimmed)) return 'celebratory';
  if (trimmed.includes('...') || trimmed.includes('—') || EMPATHY_CUE_RE.test(trimmed)) {
    return 'empathetic';
  }
  return fallbackMood;
}

export function sentenceProsodyForEdge(
  sentence: string,
  baseMood: TtsMood,
  baseRate: number,
): { rate: string; pitch: string } {
  const emotion = detectSentenceEmotion(sentence, baseMood);
  // 0.97x baseline feels warmer and less rushed than raw 1.0x TTS cadence
  let effectiveRate = baseRate * 0.97;
  let pitchHz = 1;

  if (emotion === 'celebratory') {
    effectiveRate = Math.min(1.5, baseRate * 1.03);
    pitchHz = 6;
  } else if (emotion === 'inquisitive') {
    effectiveRate = baseRate * 0.96;
    pitchHz = 4;
  } else if (emotion === 'empathetic') {
    effectiveRate = Math.max(0.75, baseRate * 0.91);
    pitchHz = -3;
  } else if (emotion === 'focused') {
    effectiveRate = baseRate * 0.95;
    pitchHz = -1;
  } else {
    // encouraging
    effectiveRate = baseRate * 0.97;
    pitchHz = 2;
  }

  const pct = Math.round((effectiveRate - 1) * 100);
  const rateStr = `${pct >= 0 ? '+' : ''}${pct}%`;
  const pitchStr = `${pitchHz >= 0 ? '+' : ''}${pitchHz}Hz`;
  return { rate: rateStr, pitch: pitchStr };
}

/**
 * Splits text into sentence-aware chunks <= maxChars, grouping consecutive sentences
 * only when they share the same detected emotion so inflection shifts naturally per sentence.
 */
export function splitTextByEmotionForTts(
  text: string,
  maxChars: number,
  baseMood: TtsMood = 'encouraging',
): Array<{ text: string; emotion: SentenceEmotion }> {
  const clean = formatTextForNaturalSpeech(text);
  if (!clean) return [];

  const sentences = clean.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);
  const groups: Array<{ text: string; emotion: SentenceEmotion }> = [];

  for (const sentence of sentences) {
    const emotion = detectSentenceEmotion(sentence, baseMood);
    if (sentence.length > maxChars) {
      for (const piece of splitTextForTts(sentence, maxChars)) {
        groups.push({ text: piece, emotion });
      }
      continue;
    }

    const prev = groups[groups.length - 1];
    if (prev && prev.emotion === emotion && prev.text.length + 1 + sentence.length <= maxChars) {
      prev.text = `${prev.text} ${sentence}`;
    } else {
      groups.push({ text: sentence, emotion });
    }
  }

  return groups;
}

/**
 * Splits text into chunks <= maxChars at natural sentence/punctuation boundaries.
 */
export function splitTextForTts(text: string, maxChars: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sentences = clean.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];
  let current = '';

  const pushPiece = (piece: string) => {
    if (!current) {
      current = piece;
    } else if (current.length + 1 + piece.length <= maxChars) {
      current = `${current} ${piece}`;
    } else {
      chunks.push(current);
      current = piece;
    }
  };

  for (const sentence of sentences) {
    if (sentence.length <= maxChars) {
      pushPiece(sentence);
      continue;
    }
    const words = sentence.split(/\s+/);
    for (const word of words) {
      if (word.length > maxChars) {
        if (current) {
          chunks.push(current);
          current = '';
        }
        for (let i = 0; i < word.length; i += maxChars) {
          chunks.push(word.slice(i, i + maxChars));
        }
      } else {
        pushPiece(word);
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Wraps raw 16-bit signed PCM audio in a standard RIFF WAVE header.
 */
export function pcm16ToWav(pcm: Buffer, sampleRate = 24_000, channels = 1): Buffer {
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function findWavDataOffset(wav: Buffer): { dataOffset: number; dataSize: number } | null {
  if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF') return null;
  let offset = 12;
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === 'data') {
      return { dataOffset: offset + 8, dataSize: Math.min(size, wav.length - (offset + 8)) };
    }
    offset += 8 + size + (size % 2);
  }
  return null;
}

/**
 * Concatenates multiple WAV clips (same format) into a single playable WAV file.
 */
export function concatWavBuffers(wavs: Buffer[]): Buffer {
  if (wavs.length === 0) return Buffer.alloc(0);
  if (wavs.length === 1) return wavs[0];

  const firstInfo = findWavDataOffset(wavs[0]);
  if (!firstInfo) return Buffer.concat(wavs);

  const header = Buffer.from(wavs[0].subarray(0, firstInfo.dataOffset));
  const dataParts: Buffer[] = [
    wavs[0].subarray(firstInfo.dataOffset, firstInfo.dataOffset + firstInfo.dataSize),
  ];

  for (let i = 1; i < wavs.length; i += 1) {
    const info = findWavDataOffset(wavs[i]);
    if (info) {
      dataParts.push(wavs[i].subarray(info.dataOffset, info.dataOffset + info.dataSize));
    }
  }

  const pcmAll = Buffer.concat(dataParts);
  const full = Buffer.concat([header, pcmAll]);
  // Update RIFF chunk size and data chunk size
  full.writeUInt32LE(full.length - 8, 4);
  full.writeUInt32LE(pcmAll.length, firstInfo.dataOffset - 4);
  return full;
}

function groqMoodPrefix(emotion: SentenceEmotion): string {
  if (emotion === 'celebratory') return '[cheerful] ';
  if (emotion === 'empathetic') return '[gentle] ';
  if (emotion === 'inquisitive') return '[curious] ';
  if (emotion === 'focused') return '[calm] ';
  return '[warm] ';
}

function openaiInstructionsForMood(mood: TtsMood): string {
  const pacing =
    'Respect punctuation closely: pause briefly at commas and ellipses, lift tone gently on questions, and emphasize key wins naturally.';
  if (mood === 'celebratory') {
    return `Speak with upbeat excitement, warmth, and playful encouragement like a friend celebrating a win. ${pacing}`;
  }
  if (mood === 'focused') {
    return `Speak clearly, calmly, and encouragingly with natural conversational pacing. ${pacing}`;
  }
  return `Speak like a warm, friendly, lightly playful habit companion who feels genuinely human. ${pacing}`;
}

async function readUpstreamError(res: Response, provider: TtsProvider): Promise<string> {
  void res.body?.cancel().catch(() => {});
  return `${PROVIDER_LABELS[provider]} returned ${res.status}. Please try again shortly.`;
}

export type TtsFetch = typeof fetch;

export function isTtsConfigured(ttsConfig: TtsConfig): boolean {
  if (!ttsConfig.provider) return false;
  if (ttsConfig.provider === 'edge') return true;
  if (ttsConfig.provider === 'voicebox') return Boolean(ttsConfig.baseUrl);
  return Boolean(ttsConfig.apiKey);
}

export function escapeSsmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function edgeProsodyForMood(mood: TtsMood, rate: number): { rate: string; pitch: string } {
  const effectiveRate = mood === 'celebratory' ? Math.min(1.5, rate * 1.04) : rate;
  const pct = Math.round((effectiveRate - 1) * 100);
  const rateStr = `${pct >= 0 ? '+' : ''}${pct}%`;
  const pitch = mood === 'celebratory' ? '+4Hz' : mood === 'focused' ? '-2Hz' : '+2Hz';
  return { rate: rateStr, pitch };
}

export type EdgeSynthesizeFn = (params: {
  text: string;
  voice: string;
  mood: TtsMood;
  rate: number;
}) => Promise<Buffer>;

type WarmEdgeEntry = {
  tts: MsEdgeTTS;
  voice: string;
  createdAt: number;
};

const warmEdgePool: WarmEdgeEntry[] = [];
const WARM_MAX_AGE_MS = 25_000;

function takeWarmEdgeClient(voice: string): MsEdgeTTS | null {
  const now = Date.now();
  while (warmEdgePool.length > 0) {
    const entry = warmEdgePool.shift()!;
    if (entry.voice === voice && now - entry.createdAt < WARM_MAX_AGE_MS) {
      return entry.tts;
    }
    try {
      entry.tts.close();
    } catch {
      // ignore
    }
  }
  return null;
}

const pendingWarmVoices = new Set<string>();

export function prewarmEdgeConnection(voice = PROVIDER_VOICES.edge[0].id): void {
  if (process.env.NODE_ENV === 'test') return;
  const now = Date.now();
  const validCount = warmEdgePool.filter(
    (e) => e.voice === voice && now - e.createdAt < WARM_MAX_AGE_MS,
  ).length;
  if (validCount >= 1 || pendingWarmVoices.has(voice)) return;
  // Close stale sockets and bound connections while metadata is still pending,
  // not merely after it succeeds. No background warm-up fanout under bursts.
  for (let i = warmEdgePool.length - 1; i >= 0; i--) {
    if (now - warmEdgePool[i].createdAt >= WARM_MAX_AGE_MS) {
      try {
        warmEdgePool[i].tts.close();
      } catch {
        /* ignore */
      }
      warmEdgePool.splice(i, 1);
    }
  }
  if (warmEdgePool.length + pendingWarmVoices.size >= 2) return;
  pendingWarmVoices.add(voice);

  const tts = new MsEdgeTTS({ connectionTimeoutMs: 8_000, synthesisTimeoutMs: 25_000 });
  void tts
    .setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3)
    .then(() => {
      if (warmEdgePool.length >= 2) {
        try {
          tts.close();
        } catch {
          // ignore
        }
        return;
      }
      warmEdgePool.push({ tts, voice, createdAt: Date.now() });
    })
    .catch(() => {
      try {
        tts.close();
      } catch {
        // ignore
      }
    })
    .finally(() => pendingWarmVoices.delete(voice));
}

async function synthesizeSingleEdgeChunk({
  text,
  voice,
  mood,
  rate,
  prosodyOverride,
}: {
  text: string;
  voice: string;
  mood: TtsMood;
  rate: number;
  prosodyOverride?: { rate: string; pitch: string };
}): Promise<Buffer> {
  const attempt = async (useWarm: boolean): Promise<Buffer> => {
    const warm = useWarm ? takeWarmEdgeClient(voice) : null;
    const tts = warm ?? new MsEdgeTTS({ connectionTimeoutMs: 10_000, synthesisTimeoutMs: 25_000 });
    try {
      if (!warm) {
        await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
      }
      const prosody = prosodyOverride ?? sentenceProsodyForEdge(text, mood, rate);
      const { audioStream } = tts.toStream(escapeSsmlText(text), prosody);
      const chunks: Buffer[] = [];
      let totalBytes = 0;
      for await (const chunk of audioStream) {
        const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += part.length;
        if (totalBytes > 8 * 1024 * 1024)
          throw new AppError(
            502,
            'VOICE_UPSTREAM_ERROR',
            'Voice audio exceeded its resource limit.',
          );
        chunks.push(part);
      }
      const audio = Buffer.concat(chunks);
      if (audio.length === 0) {
        throw new AppError(
          502,
          'VOICE_UPSTREAM_ERROR',
          'Built-in neural TTS returned empty audio.',
        );
      }
      return audio;
    } finally {
      try {
        tts.close();
      } catch {
        // ignore close errors
      }
    }
  };

  try {
    let lastErr: unknown;
    for (let i = 0; i < 3; i += 1) {
      try {
        return await attempt(i === 0);
      } catch (err) {
        lastErr = err;
        if (i < 2) {
          await new Promise((resolve) => setTimeout(resolve, 150 * (i + 1)));
        }
      }
    }
    throw lastErr;
  } catch (err) {
    if (err instanceof AppError) throw err;
    const msg = err instanceof Error ? err.message : 'Unknown neural TTS error';
    throw new AppError(502, 'VOICE_UPSTREAM_ERROR', `Built-in neural TTS failed: ${msg}`);
  } finally {
    prewarmEdgeConnection(voice);
  }
}

export function prepareTextForEdge(raw: string): string {
  const formatted = formatTextForNaturalSpeech(raw) || raw.trim();
  return formatted
    .replace(/…/g, ', ')
    .replace(/\.{2,}\s+/g, ', ')
    .replace(/\s+,/g, ',')
    .replace(/,\s*,+/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

export function naturalEdgeProsody(rate: number): { rate: string; pitch: string } {
  // Slight +6% conversational baseline keeps Edge full-stop pauses brisk (~300ms) instead of sluggish
  const effective = Math.max(0.75, Math.min(1.5, rate * 1.06));
  const pct = Math.round((effective - 1) * 100);
  return {
    rate: `${pct >= 0 ? '+' : ''}${pct}%`,
    pitch: '+0Hz',
  };
}

export const defaultEdgeSynthesizer: EdgeSynthesizeFn = async ({ text, voice, rate }) => {
  // Synthesize up to 650 characters in a single Edge request with clean, unwarped neural prosody
  // (+0Hz pitch) so Edge's built-in neural model preserves natural flow across sentences.
  const clean = prepareTextForEdge(text);
  const chunks = splitTextForTts(clean, 650);
  const naturalProsody = naturalEdgeProsody(rate);

  if (chunks.length <= 1) {
    return synthesizeSingleEdgeChunk({
      text: chunks[0] ?? clean,
      voice,
      mood: 'encouraging',
      rate,
      prosodyOverride: naturalProsody,
    });
  }

  // Synthesize oversized scripts sequentially so we never flood Edge with concurrent sockets.
  const buffers: Buffer[] = [];
  for (const chunk of chunks) {
    buffers.push(
      await synthesizeSingleEdgeChunk({
        text: chunk,
        voice,
        mood: 'encouraging',
        rate,
        prosodyOverride: naturalProsody,
      }),
    );
  }
  return Buffer.concat(buffers);
};

export type TtsStreamResult = {
  stream: ReadableStream<Uint8Array>;
  contentType: 'audio/mpeg' | 'audio/wav';
  provider: TtsProvider;
  voice: string;
};

async function openEdgeStreamOnce({
  text,
  voice,
  rate,
  useWarm,
}: {
  text: string;
  voice: string;
  rate: number;
  useWarm: boolean;
}): Promise<ReadableStream<Uint8Array>> {
  const warm = useWarm ? takeWarmEdgeClient(voice) : null;
  const tts = warm ?? new MsEdgeTTS({ connectionTimeoutMs: 10_000, synthesisTimeoutMs: 25_000 });
  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    try {
      tts.close();
    } catch {
      // ignore
    }
    prewarmEdgeConnection(voice);
  };

  try {
    if (!warm) {
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    }
    const { audioStream } = tts.toStream(escapeSsmlText(text), naturalEdgeProsody(rate));
    const iterator = audioStream[Symbol.asyncIterator]();

    // Wait for the very first non-empty MP3 chunk BEFORE sending HTTP 200 so transient
    // connection drops retry cleanly without ever breaking the browser stream.
    let firstChunk: Uint8Array | null = null;
    while (true) {
      const next = await iterator.next();
      if (next.done) break;
      const buf = Buffer.isBuffer(next.value) ? next.value : Buffer.from(next.value);
      if (buf.length > 0) {
        firstChunk = new Uint8Array(buf);
        break;
      }
    }

    if (!firstChunk) {
      throw new AppError(502, 'VOICE_UPSTREAM_ERROR', 'Built-in neural TTS returned empty audio.');
    }

    let sentFirst = false;
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (!sentFirst) {
          sentFirst = true;
          controller.enqueue(firstChunk!);
          return;
        }
        try {
          while (true) {
            const next = await iterator.next();
            if (next.done) {
              cleanup();
              controller.close();
              return;
            }
            const buf = Buffer.isBuffer(next.value) ? next.value : Buffer.from(next.value);
            if (buf.length > 0) {
              controller.enqueue(new Uint8Array(buf));
              return;
            }
          }
        } catch (err) {
          cleanup();
          controller.error(err);
        }
      },
      cancel() {
        cleanup();
      },
    });
  } catch (err) {
    cleanup();
    throw err;
  }
}

async function synthesizeEdgeStream({
  text,
  voice,
  rate,
}: {
  text: string;
  voice: string;
  rate: number;
}): Promise<ReadableStream<Uint8Array>> {
  const clean = prepareTextForEdge(text);
  const chunks = splitTextForTts(clean, 900);
  if (chunks.length <= 1) {
    const target = chunks[0] ?? clean;
    let lastErr: unknown;
    for (let i = 0; i < 3; i += 1) {
      try {
        return await openEdgeStreamOnce({ text: target, voice, rate, useWarm: i === 0 });
      } catch (err) {
        lastErr = err;
        if (i < 2) {
          await new Promise((resolve) => setTimeout(resolve, 150 * (i + 1)));
        }
      }
    }
    if (lastErr instanceof AppError) throw lastErr;
    const msg = lastErr instanceof Error ? lastErr.message : 'Unknown neural TTS error';
    throw new AppError(502, 'VOICE_UPSTREAM_ERROR', `Built-in neural TTS failed: ${msg}`);
  }

  // Multi-segment stream (>900 chars): stream each segment sequentially into one continuous MP3 stream
  let idx = 0;
  let currentReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  const openSegment = async (
    segmentText: string,
  ): Promise<ReadableStreamDefaultReader<Uint8Array>> => {
    for (let i = 0; i < 3; i += 1) {
      try {
        const s = await openEdgeStreamOnce({ text: segmentText, voice, rate, useWarm: i === 0 });
        return s.getReader();
      } catch (err) {
        if (i === 2) throw err;
        await new Promise((resolve) => setTimeout(resolve, 150 * (i + 1)));
      }
    }
    throw new AppError(502, 'VOICE_UPSTREAM_ERROR', 'Built-in neural TTS stream failed.');
  };

  currentReader = await openSegment(chunks[0]);

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        while (currentReader) {
          const { done, value } = await currentReader.read();
          if (!done && value && value.length > 0) {
            controller.enqueue(value);
            return;
          }
          if (done) {
            idx += 1;
            if (idx >= chunks.length) {
              currentReader = null;
              controller.close();
              return;
            }
            currentReader = await openSegment(chunks[idx]);
          }
        }
        controller.close();
      } catch (err) {
        await currentReader?.cancel().catch(() => {});
        currentReader = null;
        controller.error(err);
      }
    },
    async cancel() {
      await currentReader?.cancel().catch(() => {});
      currentReader = null;
    },
  });
}

/**
 * Fetches live voice profiles and preset voices from a running Voicebox server,
 * falling back to built-in Kokoro presets if unreachable.
 */
export async function fetchVoiceboxVoices(
  ttsConfig: TtsConfig,
  fetchFn: TtsFetch = fetch,
): Promise<TtsVoiceOption[]> {
  const baseUrl = (ttsConfig.baseUrl || 'http://127.0.0.1:17493')
    .replace(/\/+$/, '')
    .replace(/\/mcp$/i, '');
  const headers: Record<string, string> = { 'X-Voicebox-Client-Id': 'dove' };
  if (ttsConfig.apiKey) headers.Authorization = `Bearer ${ttsConfig.apiKey}`;

  try {
    const res = await fetchFn(`${baseUrl}/v1/audio/voices`, {
      headers,
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const data = JSON.parse(
        (await readLimitedResponse(res, 8 * 1024 * 1024, 'VOICE_UPSTREAM_ERROR')).toString('utf8'),
      ) as
        | Array<{ id?: string; name?: string; language?: string }>
        | { voices?: Array<{ id?: string; name?: string; language?: string }> };
      const list = Array.isArray(data) ? data : (data.voices ?? []);
      const mapped = list
        .filter((v) => v.id || v.name)
        .map((v) => ({
          id: String(v.id ?? v.name),
          label: v.name && v.id && v.name !== v.id ? `${v.name} (${v.id})` : String(v.name ?? v.id),
        }));
      if (mapped.length > 0) return mapped;
    }
  } catch {
    // Try /profiles fallback below
  }

  try {
    const res = await fetchFn(`${baseUrl}/profiles`, {
      headers,
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const profiles = JSON.parse(
        (await readLimitedResponse(res, 8 * 1024 * 1024, 'VOICE_UPSTREAM_ERROR')).toString('utf8'),
      ) as Array<{ id?: string; name?: string; language?: string }>;
      if (Array.isArray(profiles) && profiles.length > 0) {
        const mapped = profiles
          .filter((p) => p.id)
          .map((p) => ({
            id: String(p.id),
            label: p.name ? `${p.name}${p.language ? ` (${p.language})` : ''}` : String(p.id),
          }));
        return [...mapped, ...PROVIDER_VOICES.voicebox];
      }
    }
  } catch {
    // Ignore when Voicebox is offline
  }

  return PROVIDER_VOICES.voicebox;
}

const maleOverrideCooldownByKey = new Map<string, number>();
const MALE_OVERRIDE_COOLDOWN_MS = 60_000;

export async function synthesizeSpeech(
  ttsConfig: TtsConfig,
  input: TtsSynthesisInput,
  fetchFn: TtsFetch = fetch,
  edgeSynthesizeFn: EdgeSynthesizeFn = defaultEdgeSynthesizer,
): Promise<TtsSynthesisResult> {
  if (!isTtsConfigured(ttsConfig) || !ttsConfig.provider) {
    throw new AppError(
      503,
      'VOICE_NOT_CONFIGURED',
      'No neural voice provider is configured on the server.',
    );
  }

  const { effectiveConfig, effectiveVoice, usedMaleOverride } = resolveEffectiveTtsConfig(
    ttsConfig,
    input,
  );

  if (usedMaleOverride) {
    const key = effectiveConfig.apiKey ?? '';
    const cooldownUntil =
      process.env.NODE_ENV === 'test' ? 0 : (maleOverrideCooldownByKey.get(key) ?? 0);
    if (
      cooldownUntil > Date.now() &&
      ttsConfig.provider &&
      ttsConfig.provider !== effectiveConfig.provider
    ) {
      return synthesizeWithProvider(ttsConfig, input, fetchFn, edgeSynthesizeFn);
    }

    try {
      const result = await synthesizeWithProvider(
        effectiveConfig,
        { ...input, voice: effectiveVoice },
        fetchFn,
        edgeSynthesizeFn,
      );
      maleOverrideCooldownByKey.delete(key);
      return result;
    } catch (err) {
      // Briefly back off if the override key has exhausted credits or is invalid so speech stays fast,
      // then automatically retry after 60s so newly added credits take effect right away.
      if (process.env.NODE_ENV !== 'test' && key) {
        const msg = err instanceof Error ? err.message : '';
        if (/\b(401|402|429)\b|insufficient_quota|credit_balance/i.test(msg)) {
          maleOverrideCooldownByKey.set(key, Date.now() + MALE_OVERRIDE_COOLDOWN_MS);
        }
      }
      // Seamless fallback to the primary provider (e.g. built-in Edge Andrew) if override lacks quota or errors out.
      if (ttsConfig.provider && ttsConfig.provider !== effectiveConfig.provider) {
        return synthesizeWithProvider(ttsConfig, input, fetchFn, edgeSynthesizeFn);
      }
      throw err;
    }
  }

  return synthesizeWithProvider(
    effectiveConfig,
    { ...input, voice: effectiveVoice },
    fetchFn,
    edgeSynthesizeFn,
  );
}

function bufferToSingleChunkStream(audio: Buffer): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      if (audio.length > 0) controller.enqueue(new Uint8Array(audio));
      controller.close();
    },
  });
}

async function synthesizeStreamWithProvider(
  ttsConfig: TtsConfig,
  input: TtsSynthesisInput,
  fetchFn: TtsFetch = fetch,
  edgeSynthesizeFn: EdgeSynthesizeFn = defaultEdgeSynthesizer,
): Promise<TtsStreamResult> {
  const provider = ttsConfig.provider!;
  const rate = Math.max(0.75, Math.min(1.5, input.rate ?? 1));
  const mood: TtsMood = input.mood ?? 'encouraging';
  const voice = defaultVoiceForProvider(provider, input.voice ?? ttsConfig.voice, input.gender);

  if (provider === 'edge' && edgeSynthesizeFn === defaultEdgeSynthesizer) {
    const stream = await synthesizeEdgeStream({ text: input.text, voice, rate });
    return { stream, contentType: 'audio/mpeg', provider, voice };
  }

  if (provider === 'openai') {
    const model = ttsConfig.model || 'gpt-4o-mini-tts';
    const naturalText = formatTextForNaturalSpeech(input.text) || input.text.trim();
    const res = await fetchFn('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ttsConfig.apiKey ?? ''}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        input: naturalText,
        voice,
        speed: rate,
        instructions: openaiInstructionsForMood(mood),
        response_format: 'mp3',
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) {
      throw new AppError(502, 'VOICE_UPSTREAM_ERROR', await readUpstreamError(res, provider));
    }
    if (res.body) {
      return { stream: res.body, contentType: 'audio/mpeg', provider, voice };
    }
    const buf = await readLimitedResponse(res, 8 * 1024 * 1024, 'VOICE_UPSTREAM_ERROR');
    return { stream: bufferToSingleChunkStream(buf), contentType: 'audio/mpeg', provider, voice };
  }

  const buffered = await synthesizeWithProvider(ttsConfig, input, fetchFn, edgeSynthesizeFn);
  return {
    stream: bufferToSingleChunkStream(buffered.audio),
    contentType: buffered.contentType,
    provider: buffered.provider,
    voice: buffered.voice,
  };
}

export async function synthesizeSpeechStream(
  ttsConfig: TtsConfig,
  input: TtsSynthesisInput,
  fetchFn: TtsFetch = fetch,
  edgeSynthesizeFn: EdgeSynthesizeFn = defaultEdgeSynthesizer,
): Promise<TtsStreamResult> {
  if (!isTtsConfigured(ttsConfig) || !ttsConfig.provider) {
    throw new AppError(
      503,
      'VOICE_NOT_CONFIGURED',
      'No neural voice provider is configured on the server.',
    );
  }

  const { effectiveConfig, effectiveVoice, usedMaleOverride } = resolveEffectiveTtsConfig(
    ttsConfig,
    input,
  );

  if (usedMaleOverride) {
    const key = effectiveConfig.apiKey ?? '';
    const cooldownUntil =
      process.env.NODE_ENV === 'test' ? 0 : (maleOverrideCooldownByKey.get(key) ?? 0);
    if (
      cooldownUntil > Date.now() &&
      ttsConfig.provider &&
      ttsConfig.provider !== effectiveConfig.provider
    ) {
      return synthesizeStreamWithProvider(ttsConfig, input, fetchFn, edgeSynthesizeFn);
    }

    try {
      const result = await synthesizeStreamWithProvider(
        effectiveConfig,
        { ...input, voice: effectiveVoice },
        fetchFn,
        edgeSynthesizeFn,
      );
      maleOverrideCooldownByKey.delete(key);
      return result;
    } catch (err) {
      if (process.env.NODE_ENV !== 'test' && key) {
        const msg = err instanceof Error ? err.message : '';
        if (/\b(401|402|429)\b|insufficient_quota|credit_balance/i.test(msg)) {
          maleOverrideCooldownByKey.set(key, Date.now() + MALE_OVERRIDE_COOLDOWN_MS);
        }
      }
      if (ttsConfig.provider && ttsConfig.provider !== effectiveConfig.provider) {
        return synthesizeStreamWithProvider(ttsConfig, input, fetchFn, edgeSynthesizeFn);
      }
      throw err;
    }
  }

  return synthesizeStreamWithProvider(
    effectiveConfig,
    { ...input, voice: effectiveVoice },
    fetchFn,
    edgeSynthesizeFn,
  );
}

async function synthesizeWithProvider(
  ttsConfig: TtsConfig,
  input: TtsSynthesisInput,
  fetchFn: TtsFetch = fetch,
  edgeSynthesizeFn: EdgeSynthesizeFn = defaultEdgeSynthesizer,
): Promise<TtsSynthesisResult> {
  const provider = ttsConfig.provider!;
  const apiKey = ttsConfig.apiKey ?? '';
  const mood: TtsMood = input.mood ?? 'encouraging';
  const rate = Math.max(0.75, Math.min(1.5, input.rate ?? 1));
  const voice = defaultVoiceForProvider(provider, input.voice ?? ttsConfig.voice, input.gender);
  const naturalText = formatTextForNaturalSpeech(input.text) || input.text.trim();

  if (provider === 'edge') {
    const audio = await edgeSynthesizeFn({ text: naturalText, voice, mood, rate });
    return {
      audio,
      contentType: 'audio/mpeg',
      provider,
      voice,
    };
  }

  if (provider === 'voicebox') {
    const baseUrl = (ttsConfig.baseUrl || 'http://127.0.0.1:17493')
      .replace(/\/+$/, '')
      .replace(/\/mcp$/i, '');
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Voicebox-Client-Id': 'dove',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    };
    const instructions = openaiInstructionsForMood(mood);

    // Prefer Voicebox OpenAI-compatible /v1/audio/speech endpoint
    const speechRes = await fetchFn(`${baseUrl}/v1/audio/speech`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: ttsConfig.model || 'tts-1',
        voice: voice === 'default' ? undefined : voice,
        input: naturalText,
        speed: rate,
        instructions,
        response_format: 'wav',
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (speechRes.ok) {
      const ct = (speechRes.headers.get('content-type') ?? '').toLowerCase();
      return {
        audio: await readLimitedResponse(speechRes, 8 * 1024 * 1024, 'VOICE_UPSTREAM_ERROR'),
        contentType: ct.includes('mpeg') || ct.includes('mp3') ? 'audio/mpeg' : 'audio/wav',
        provider,
        voice,
      };
    }

    // Fallback to classic /generate endpoint if running an older Voicebox server
    if (speechRes.status === 404) {
      const genRes = await fetchFn(`${baseUrl}/generate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: naturalText,
          ...(voice !== 'default' ? { profile_id: voice } : {}),
          ...(ttsConfig.model ? { engine: ttsConfig.model } : {}),
          instruct: instructions,
          language: 'en',
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!genRes.ok) {
        throw new AppError(502, 'VOICE_UPSTREAM_ERROR', await readUpstreamError(genRes, provider));
      }
      return {
        audio: await readLimitedResponse(genRes, 8 * 1024 * 1024, 'VOICE_UPSTREAM_ERROR'),
        contentType: 'audio/wav',
        provider,
        voice,
      };
    }

    throw new AppError(502, 'VOICE_UPSTREAM_ERROR', await readUpstreamError(speechRes, provider));
  }

  if (provider === 'groq') {
    const prefix = groqMoodPrefix(mood);
    const maxChunk = 195 - prefix.length;
    const groups = splitTextByEmotionForTts(naturalText, maxChunk, mood);
    const model = ttsConfig.model || 'canopylabs/orpheus-v1-english';
    const wavParts: Buffer[] = [];

    for (let i = 0; i < groups.length; i += 1) {
      const group = groups[i];
      const tag = groqMoodPrefix(group.emotion);
      const styled = !group.text.startsWith('[') ? `${tag}${group.text}` : group.text;
      const res = await fetchFn('https://api.groq.com/openai/v1/audio/speech', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          input: styled,
          voice,
          response_format: 'wav',
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) {
        throw new AppError(502, 'VOICE_UPSTREAM_ERROR', await readUpstreamError(res, provider));
      }
      wavParts.push(await readLimitedResponse(res, 8 * 1024 * 1024, 'VOICE_UPSTREAM_ERROR'));
    }

    return {
      audio: concatWavBuffers(wavParts),
      contentType: 'audio/wav',
      provider,
      voice,
    };
  }

  if (provider === 'gemini') {
    const model = ttsConfig.model || 'gemini-2.5-flash-preview-tts';
    const promptPrefix =
      mood === 'celebratory'
        ? 'Say cheerfully and enthusiastically: '
        : mood === 'focused'
          ? 'Say calmly and encouragingly: '
          : 'Say warmly and conversationally: ';

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${promptPrefix}${naturalText}` }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice },
            },
          },
        },
      }),
      signal: AbortSignal.timeout(25_000),
    });

    if (!res.ok) {
      throw new AppError(502, 'VOICE_UPSTREAM_ERROR', await readUpstreamError(res, provider));
    }

    const payload = JSON.parse(
      (await readLimitedResponse(res, 8 * 1024 * 1024, 'VOICE_UPSTREAM_ERROR')).toString('utf8'),
    ) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }>;
        };
      }>;
    };
    const inline = payload.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inline?.data) {
      throw new AppError(502, 'VOICE_UPSTREAM_ERROR', 'Gemini TTS returned no audio data.');
    }

    const raw = Buffer.from(inline.data, 'base64');
    const mime = (inline.mimeType ?? '').toLowerCase();
    if (mime.includes('wav')) {
      return { audio: raw, contentType: 'audio/wav', provider, voice };
    }
    if (mime.includes('mpeg') || mime.includes('mp3')) {
      return { audio: raw, contentType: 'audio/mpeg', provider, voice };
    }
    const rateMatch = /rate=(\d+)/i.exec(mime);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24_000;
    return {
      audio: pcm16ToWav(raw, sampleRate, 1),
      contentType: 'audio/wav',
      provider,
      voice,
    };
  }

  if (provider === 'openai') {
    const model = ttsConfig.model || 'gpt-4o-mini-tts';
    const res = await fetchFn('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        input: naturalText,
        voice,
        speed: rate,
        instructions: openaiInstructionsForMood(mood),
        response_format: 'mp3',
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) {
      throw new AppError(502, 'VOICE_UPSTREAM_ERROR', await readUpstreamError(res, provider));
    }
    return {
      audio: await readLimitedResponse(res, 8 * 1024 * 1024, 'VOICE_UPSTREAM_ERROR'),
      contentType: 'audio/mpeg',
      provider,
      voice,
    };
  }

  if (provider === 'elevenlabs') {
    const model = ttsConfig.model || 'eleven_flash_v2_5';
    const res = await fetchFn(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text: naturalText,
          model_id: model,
          voice_settings: {
            stability: mood === 'celebratory' ? 0.38 : mood === 'focused' ? 0.65 : 0.48,
            similarity_boost: 0.78,
            style: mood === 'celebratory' ? 0.45 : 0.25,
            use_speaker_boost: true,
          },
        }),
        signal: AbortSignal.timeout(25_000),
      },
    );
    if (!res.ok) {
      throw new AppError(502, 'VOICE_UPSTREAM_ERROR', await readUpstreamError(res, provider));
    }
    return {
      audio: await readLimitedResponse(res, 8 * 1024 * 1024, 'VOICE_UPSTREAM_ERROR'),
      contentType: 'audio/mpeg',
      provider,
      voice,
    };
  }

  if (provider === 'cartesia') {
    const model = ttsConfig.model || 'sonic-2';
    const res = await fetchFn('https://api.cartesia.io/tts/bytes', {
      method: 'POST',
      headers: {
        'X-API-Key': apiKey,
        'Cartesia-Version': '2024-06-10',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model_id: model,
        transcript: naturalText,
        voice: { mode: 'id', id: voice },
        output_format: {
          container: 'wav',
          encoding: 'pcm_s16le',
          sample_rate: 24_000,
        },
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) {
      throw new AppError(502, 'VOICE_UPSTREAM_ERROR', await readUpstreamError(res, provider));
    }
    return {
      audio: await readLimitedResponse(res, 8 * 1024 * 1024, 'VOICE_UPSTREAM_ERROR'),
      contentType: 'audio/wav',
      provider,
      voice,
    };
  }

  // Speechma REST API
  const speechmaRate = Math.max(-100, Math.min(100, Math.round((rate - 1) * 100)));
  const speechmaPitch = mood === 'celebratory' ? 8 : mood === 'focused' ? -4 : 3;
  const speechmaStyle = mood === 'celebratory' ? 'cheerful' : 'friendly';

  const res = await fetchFn('https://speechma.com/api/v1/tts', {
    method: 'POST',
    headers: {
      'X-API-Key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: naturalText,
      voice,
      rate: speechmaRate,
      pitch: speechmaPitch,
      style: speechmaStyle,
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) {
    throw new AppError(502, 'VOICE_UPSTREAM_ERROR', await readUpstreamError(res, provider));
  }
  return {
    audio: await readLimitedResponse(res, 8 * 1024 * 1024, 'VOICE_UPSTREAM_ERROR'),
    contentType: 'audio/mpeg',
    provider,
    voice,
  };
}
