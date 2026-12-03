import { AppError } from '../../lib/errors.js';

export type TtsProvider =
  | 'groq'
  | 'gemini'
  | 'openai'
  | 'elevenlabs'
  | 'cartesia'
  | 'speechma';

export type TtsMood = 'encouraging' | 'focused' | 'celebratory';

export type TtsVoiceOption = {
  id: string;
  label: string;
};

export type TtsConfig = {
  provider: TtsProvider | null;
  apiKey?: string;
  voice?: string;
  model?: string;
};

export type TtsSynthesisInput = {
  text: string;
  mood?: TtsMood;
  voice?: string;
  rate?: number;
};

export type TtsSynthesisResult = {
  audio: Buffer;
  contentType: 'audio/mpeg' | 'audio/wav';
  provider: TtsProvider;
  voice: string;
};

export const PROVIDER_LABELS: Record<TtsProvider, string> = {
  groq: 'Groq Orpheus',
  gemini: 'Google Gemini TTS',
  openai: 'OpenAI Neural TTS',
  elevenlabs: 'ElevenLabs',
  cartesia: 'Cartesia Sonic',
  speechma: 'Speechma API',
};

export const PROVIDER_VOICES: Record<TtsProvider, TtsVoiceOption[]> = {
  groq: [
    { id: 'autumn', label: 'Autumn (Warm & expressive)' },
    { id: 'diana', label: 'Diana (Bright & clear)' },
    { id: 'hannah', label: 'Hannah (Friendly & natural)' },
    { id: 'troy', label: 'Troy (Upbeat coach)' },
    { id: 'austin', label: 'Austin (Steady & grounded)' },
    { id: 'daniel', label: 'Daniel (Calm narrator)' },
  ],
  gemini: [
    { id: 'Kore', label: 'Kore (Warm & upbeat)' },
    { id: 'Aoede', label: 'Aoede (Breezy & playful)' },
    { id: 'Puck', label: 'Puck (Lively & fun)' },
    { id: 'Zephyr', label: 'Zephyr (Bright & clear)' },
    { id: 'Charon', label: 'Charon (Calm & steady)' },
  ],
  openai: [
    { id: 'coral', label: 'Coral (Warm & expressive)' },
    { id: 'sage', label: 'Sage (Calm & thoughtful)' },
    { id: 'shimmer', label: 'Shimmer (Bright & cheerful)' },
    { id: 'nova', label: 'Nova (Friendly & energetic)' },
    { id: 'alloy', label: 'Alloy (Balanced)' },
  ],
  elevenlabs: [
    { id: 'EXAVITQu4vr4xnSDxMaL', label: 'Sarah (Warm & reassuring)' },
    { id: '21m00Tcm4TlvDq8ikWAM', label: 'Rachel (Clear & expressive)' },
    { id: 'XB0fDUnXU5powFXDhCwa', label: 'Charlotte (Playful & smooth)' },
    { id: 'pNInz6obpgDQGcFmaJgB', label: 'Adam (Confident coach)' },
  ],
  cartesia: [
    { id: 'a0e99841-438c-4a64-b679-ae501e7d6091', label: 'Barbershop Man (Warm)' },
    { id: '79a125e8-cd45-4c13-8a67-188112f4dd22', label: 'British Lady (Clear & lively)' },
    { id: '694f9389-aac1-45b6-b726-9d9369183238', label: 'Reflective Woman (Calm)' },
  ],
  speechma: [
    { id: 'voice-1', label: 'Speechma Default (voice-1)' },
    { id: 'voice-2', label: 'Speechma Voice 2' },
    { id: 'voice-3', label: 'Speechma Voice 3' },
  ],
};

export function defaultVoiceForProvider(provider: TtsProvider, configuredVoice?: string): string {
  if (configuredVoice?.trim()) return configuredVoice.trim();
  return PROVIDER_VOICES[provider][0].id;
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

function groqMoodPrefix(mood: TtsMood): string {
  if (mood === 'celebratory') return '[cheerful] ';
  if (mood === 'focused') return '[calm] ';
  return '[warm] ';
}

function openaiInstructionsForMood(mood: TtsMood): string {
  if (mood === 'celebratory') {
    return 'Speak with upbeat excitement, warmth, and playful encouragement like a friend celebrating a win.';
  }
  if (mood === 'focused') {
    return 'Speak clearly, calmly, and encouragingly with natural conversational pacing.';
  }
  return 'Speak like a warm, friendly, lightly playful habit companion who feels genuinely human.';
}

async function readUpstreamError(res: Response, provider: TtsProvider): Promise<string> {
  const raw = await res.text().catch(() => '');
  return `${PROVIDER_LABELS[provider]} returned ${res.status}${raw ? `: ${raw.slice(0, 180)}` : ''}`;
}

export type TtsFetch = typeof fetch;

export async function synthesizeSpeech(
  ttsConfig: TtsConfig,
  input: TtsSynthesisInput,
  fetchFn: TtsFetch = fetch,
): Promise<TtsSynthesisResult> {
  if (!ttsConfig.provider || !ttsConfig.apiKey) {
    throw new AppError(
      503,
      'VOICE_NOT_CONFIGURED',
      'No neural voice API key is configured on the server.',
    );
  }

  const provider = ttsConfig.provider;
  const apiKey = ttsConfig.apiKey;
  const mood: TtsMood = input.mood ?? 'encouraging';
  const rate = Math.max(0.75, Math.min(1.5, input.rate ?? 1));
  const voice = defaultVoiceForProvider(provider, input.voice ?? ttsConfig.voice);

  if (provider === 'groq') {
    const prefix = groqMoodPrefix(mood);
    const maxChunk = 195 - prefix.length;
    const chunks = splitTextForTts(input.text, maxChunk);
    const model = ttsConfig.model || 'canopylabs/orpheus-v1-english';
    const wavParts: Buffer[] = [];

    for (let i = 0; i < chunks.length; i += 1) {
      const styled = i === 0 && !chunks[i].startsWith('[') ? `${prefix}${chunks[i]}` : chunks[i];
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
      wavParts.push(Buffer.from(await res.arrayBuffer()));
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
        contents: [{ parts: [{ text: `${promptPrefix}${input.text}` }] }],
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

    const payload = (await res.json()) as {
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
        input: input.text,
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
      audio: Buffer.from(await res.arrayBuffer()),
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
          text: input.text,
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
      audio: Buffer.from(await res.arrayBuffer()),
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
        transcript: input.text,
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
      audio: Buffer.from(await res.arrayBuffer()),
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
      text: input.text,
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
    audio: Buffer.from(await res.arrayBuffer()),
    contentType: 'audio/mpeg',
    provider,
    voice,
  };
}
