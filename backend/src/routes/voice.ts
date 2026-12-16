import { readLimitedResponse } from '../lib/limited-response.js';
import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import { bodyLimit } from 'hono/body-limit';
import { createWorkGate, holdStreamLease } from '../lib/work-limits.js';
import { config } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import type { AiCache } from '../integrations/ai/cost-control.js';
import { createAiRateLimiter } from '../integrations/ai/rate-limit.js';
import {
  PROVIDER_LABELS,
  PROVIDER_VOICES,
  defaultVoiceForProvider,
  fetchVoiceboxVoices,
  isTtsConfigured,
  prewarmEdgeConnection,
  resolveEffectiveTtsConfig,
  splitTextForTts,
  synthesizeSpeech,
  synthesizeSpeechStream,
  type EdgeSynthesizeFn,
  type TtsConfig,
  type TtsFetch,
  type TtsMood,
} from '../integrations/voice/tts.js';
import { createRequireAuth } from '../middleware/auth.js';
import { AppError } from '../lib/errors.js';
import { getPlan } from '../lib/subscriptions.js';
import { errorResponse, jsonContent } from '../openapi.js';
import type { AppBindings } from '../types.js';

const TAGS = ['Voice'];
const MAX_CACHED_AUDIO_BYTES = 600 * 1024;

const voiceStatusSchema = z.object({
  configured: z.boolean(),
  provider: z.string().nullable(),
  providerLabel: z.string().nullable(),
  defaultVoice: z.string().nullable(),
  voices: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      gender: z.enum(['female', 'male']).optional(),
    }),
  ),
});

const speakRequestSchema = z.object({
  text: z.string().trim().min(1).max(1500),
  mood: z.enum(['encouraging', 'focused', 'celebratory']).optional().default('encouraging'),
  voice: z.string().trim().min(1).max(120).optional(),
  gender: z.enum(['female', 'male']).optional(),
  rate: z.number().min(0.75).max(1.5).optional().default(1),
});

const transcribeRequestSchema = z.object({
  audioBase64: z.string().min(8).max(8_000_000),
  mimeType: z.string().trim().min(3).max(80).optional().default('audio/webm'),
  language: z.string().trim().min(2).max(16).optional(),
});

const transcribeResponseSchema = z.object({
  text: z.string(),
  provider: z.string(),
});

const transcribeStatusSchema = z.object({
  configured: z.boolean(),
  provider: z.string().nullable(),
});

const statusRoute = createRoute({
  method: 'get',
  path: '/status',
  tags: TAGS,
  summary: 'Is neural voice configured?',
  description:
    'Reports whether a cloud neural TTS provider key is configured on the server and returns its selectable voices.',
  security: [{ bearerAuth: [] }],
  responses: {
    200: { description: 'Voice configuration status', ...jsonContent(voiceStatusSchema) },
    401: errorResponse('Missing, invalid or expired credentials'),
  },
});

const speakRoute = createRoute({
  method: 'post',
  path: '/speak',
  tags: TAGS,
  summary: 'Synthesize Dove speech audio',
  description:
    'Generates expressive spoken audio for a Dove reply using the configured neural TTS provider (with caching).',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(speakRequestSchema) } },
  responses: {
    200: {
      description: 'Synthesized audio stream (audio/mpeg or audio/wav)',
      content: {
        'audio/mpeg': { schema: { type: 'string', format: 'binary' } },
        'audio/wav': { schema: { type: 'string', format: 'binary' } },
      },
    },
    400: errorResponse('The request was invalid'),
    401: errorResponse('Missing, invalid or expired credentials'),
    429: errorResponse('Too many voice synthesis requests'),
    502: errorResponse('The neural TTS provider returned an error'),
    503: errorResponse('No neural voice API key is configured'),
  },
});

const streamRoute = createRoute({
  method: 'post',
  path: '/stream',
  tags: TAGS,
  summary: 'Stream Dove speech audio in real time',
  description:
    'Streams neural TTS audio chunks immediately as they are generated so playback begins with minimal latency.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(speakRequestSchema) } },
  responses: {
    200: {
      description: 'Chunked audio stream (audio/mpeg or audio/wav)',
      content: {
        'audio/mpeg': { schema: { type: 'string', format: 'binary' } },
        'audio/wav': { schema: { type: 'string', format: 'binary' } },
      },
    },
    400: errorResponse('The request was invalid'),
    401: errorResponse('Missing, invalid or expired credentials'),
    429: errorResponse('Too many voice synthesis requests'),
    502: errorResponse('The neural TTS provider returned an error'),
    503: errorResponse('No neural voice API key is configured'),
  },
});

const transcribeStatusRoute = createRoute({
  method: 'get',
  path: '/transcribe/status',
  tags: TAGS,
  summary: 'Is server-side voice transcription (STT) configured?',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Speech-to-text configuration status',
      ...jsonContent(transcribeStatusSchema),
    },
    401: errorResponse('Missing, invalid or expired credentials'),
  },
});

const transcribeRoute = createRoute({
  method: 'post',
  path: '/transcribe',
  tags: TAGS,
  summary: 'Transcribe recorded voice audio to text',
  description:
    'Provides low-latency server speech-to-text fallback when browser Web Speech API is unavailable or throttled.',
  security: [{ bearerAuth: [] }],
  request: { body: { required: true, ...jsonContent(transcribeRequestSchema) } },
  responses: {
    200: { description: 'Transcribed speech text', ...jsonContent(transcribeResponseSchema) },
    400: errorResponse('The audio payload was invalid'),
    401: errorResponse('Missing, invalid or expired credentials'),
    429: errorResponse('Too many transcription requests'),
    502: errorResponse('The speech transcription provider returned an error'),
    503: errorResponse('No speech-to-text provider is configured'),
  },
});

function resolveSttConfig(ttsConfig: TtsConfig): {
  provider: 'groq' | 'openai';
  apiKey: string;
  endpoint: string;
  model: string;
} | null {
  const groqKey =
    process.env.STT_GROQ_API_KEY?.trim() ||
    (ttsConfig.provider === 'groq' ? ttsConfig.apiKey : undefined) ||
    process.env.GROQ_TTS_API_KEY?.trim() ||
    process.env.AI_SLOT_1_API_KEY?.trim() ||
    process.env.AI_SLOT_5_API_KEY?.trim();
  if (groqKey) {
    return {
      provider: 'groq',
      apiKey: groqKey,
      endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
      model: 'whisper-large-v3-turbo',
    };
  }
  const openaiKey =
    process.env.STT_API_KEY?.trim() ||
    (ttsConfig.provider === 'openai' ? ttsConfig.apiKey : undefined) ||
    process.env.OPENAI_TTS_API_KEY?.trim() ||
    process.env.AI_SLOT_3_API_KEY?.trim() ||
    process.env.AI_SLOT_8_API_KEY?.trim() ||
    (config.ai.baseUrl.includes('api.openai.com') ? config.ai.apiKey : undefined);
  if (openaiKey) {
    return {
      provider: 'openai',
      apiKey: openaiKey,
      endpoint: 'https://api.openai.com/v1/audio/transcriptions',
      model: 'whisper-1',
    };
  }
  return null;
}

type CachedAudio = {
  base64: string;
  contentType: 'audio/mpeg' | 'audio/wav';
  provider: string;
  voice: string;
};

export type VoiceService = {
  prewarmFirstSentence: (text: string, mood?: TtsMood) => void;
};

export function createVoiceService({
  ttsConfig,
  cache,
  fetchFn,
  edgeSynthesizer,
}: {
  ttsConfig: TtsConfig;
  cache?: AiCache;
  fetchFn?: TtsFetch;
  edgeSynthesizer?: EdgeSynthesizeFn;
}) {
  const backgroundWarm = createWorkGate(2, 2, 'VOICE_BUSY', 'Background voice warm-up is busy.');
  const providerWork = createWorkGate(
    8,
    8,
    'VOICE_BUSY',
    'Voice synthesis is at capacity. Try again shortly.',
  );
  const inFlight = new Map<
    string,
    Promise<{
      audio: Buffer;
      contentType: 'audio/mpeg' | 'audio/wav';
      provider: string;
      voice: string;
    }>
  >();

  async function synthesizeWithCache(body: {
    text: string;
    mood: TtsMood;
    voice?: string;
    gender?: 'female' | 'male';
    rate: number;
  }): Promise<{
    audio: Buffer;
    contentType: 'audio/mpeg' | 'audio/wav';
    provider: string;
    voice: string;
    cached: boolean;
  }> {
    const { effectiveConfig, effectiveVoice } = resolveEffectiveTtsConfig(ttsConfig, body);
    const provider = effectiveConfig.provider;
    const voice = effectiveVoice;
    const cacheKey = `${provider ?? 'none'}|${voice}|${body.mood}|${body.rate.toFixed(2)}|${body.text}`;

    if (cache && provider && isTtsConfigured(effectiveConfig)) {
      const hit = await cache.get<CachedAudio>('tts', cacheKey);
      if (hit) {
        return {
          audio: Buffer.from(hit.base64, 'base64'),
          contentType: hit.contentType,
          provider: hit.provider,
          voice: hit.voice,
          cached: true,
        };
      }
    }

    const existing = inFlight.get(cacheKey);
    if (existing) {
      const res = await existing;
      return { ...res, cached: true };
    }

    const promise = (async () => {
      const release = providerWork.acquire('tts');
      try {
        const result = await synthesizeSpeech(ttsConfig, body, fetchFn, edgeSynthesizer);
        if (
          cache &&
          result.provider === provider &&
          result.audio.length > 0 &&
          result.audio.length <= MAX_CACHED_AUDIO_BYTES
        ) {
          const ttlMs = config.ai.cacheTtlHours * 3_600_000;
          await cache.set<CachedAudio>(
            'tts',
            cacheKey,
            {
              base64: result.audio.toString('base64'),
              contentType: result.contentType,
              provider: result.provider,
              voice: result.voice,
            },
            ttlMs,
          );
        }
        return {
          audio: result.audio,
          contentType: result.contentType,
          provider: result.provider,
          voice: result.voice,
        };
      } finally {
        release();
      }
    })();

    inFlight.set(cacheKey, promise);
    try {
      const res = await promise;
      return { ...res, cached: false };
    } finally {
      inFlight.delete(cacheKey);
    }
  }

  async function synthesizeStreamWithCache(body: {
    text: string;
    mood: TtsMood;
    voice?: string;
    gender?: 'female' | 'male';
    rate: number;
  }): Promise<{
    stream: ReadableStream<Uint8Array>;
    contentType: 'audio/mpeg' | 'audio/wav';
    provider: string;
    voice: string;
    cached: boolean;
  }> {
    const { effectiveConfig, effectiveVoice } = resolveEffectiveTtsConfig(ttsConfig, body);
    const provider = effectiveConfig.provider;
    const voice = effectiveVoice;
    const cacheKey = `${provider ?? 'none'}|${voice}|${body.mood}|${body.rate.toFixed(2)}|${body.text}`;

    if (cache && provider && isTtsConfigured(effectiveConfig)) {
      const hit = await cache.get<CachedAudio>('tts', cacheKey);
      if (hit) {
        const audio = Buffer.from(hit.base64, 'base64');
        return {
          stream: new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array(audio));
              controller.close();
            },
          }),
          contentType: hit.contentType,
          provider: hit.provider,
          voice: hit.voice,
          cached: true,
        };
      }
    }

    const release = providerWork.acquire('tts');
    let result: Awaited<ReturnType<typeof synthesizeSpeechStream>>;
    try {
      const raw = await synthesizeSpeechStream(ttsConfig, body, fetchFn, edgeSynthesizer);
      result = { ...raw, stream: holdStreamLease(raw.stream, release) };
    } catch (error) {
      release();
      throw error;
    }
    if (!cache || result.provider !== provider) {
      return {
        stream: result.stream,
        contentType: result.contentType,
        provider: result.provider,
        voice: result.voice,
        cached: false,
      };
    }

    const collected: Uint8Array[] = [];
    let totalBytes = 0;
    let oversized = false;
    const reader = result.stream.getReader();

    const teeStream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            if (!oversized && totalBytes > 0) {
              const full = Buffer.concat(collected.map((c) => Buffer.from(c)));
              const ttlMs = config.ai.cacheTtlHours * 3_600_000;
              await cache.set<CachedAudio>(
                'tts',
                cacheKey,
                {
                  base64: full.toString('base64'),
                  contentType: result.contentType,
                  provider: result.provider,
                  voice: result.voice,
                },
                ttlMs,
              );
            }
            controller.close();
            return;
          }
          if (value && value.length > 0) {
            totalBytes += value.length;
            if (totalBytes <= MAX_CACHED_AUDIO_BYTES) {
              collected.push(value);
            } else {
              oversized = true;
              collected.length = 0;
            }
            controller.enqueue(value);
          }
        } catch (err) {
          collected.length = 0;
          controller.error(err);
        }
      },
      async cancel() {
        collected.length = 0;
        await reader.cancel().catch(() => {});
      },
    });

    return {
      stream: teeStream,
      contentType: result.contentType,
      provider: result.provider,
      voice: result.voice,
      cached: false,
    };
  }

  function prewarmFirstSentence(text: string, mood: TtsMood = 'encouraging'): void {
    if (process.env.NODE_ENV === 'test') return;
    // Never spend paid synthesis speculatively for text-only replies. Edge
    // warming is best effort and has its own small lane below interactive work.
    if (
      ttsConfig.provider !== 'edge' ||
      !isTtsConfigured(ttsConfig) ||
      providerWork.snapshot().active >= 2
    )
      return;
    const trimmed = text.replace(/\s+/g, ' ').trim();
    if (!trimmed) return;
    const chunks = splitTextForTts(trimmed, 580);
    if (chunks.length === 0) return;
    let releaseWarm: () => void;
    try {
      releaseWarm = backgroundWarm.acquire('prewarm');
    } catch {
      return;
    }
    void synthesizeWithCache({
      text: chunks[0],
      mood,
      rate: 1,
    })
      .catch(() => {
        // ignore background prewarm failures
      })
      .finally(releaseWarm);
  }

  return {
    synthesizeWithCache,
    synthesizeStreamWithCache,
    prewarmFirstSentence,
    getWorkState: () => providerWork.snapshot(),
  };
}

export function createVoiceRoutes({
  db,
  ttsConfig,
  cache,
  fetchFn,
  edgeSynthesizer,
  voiceService,
  limits,
}: {
  db: AppDatabase;
  ttsConfig: TtsConfig;
  cache?: AiCache;
  fetchFn?: TtsFetch;
  edgeSynthesizer?: EdgeSynthesizeFn;
  voiceService?: ReturnType<typeof createVoiceService>;
  limits?: { perMinute?: number; perDay?: number };
}) {
  const router = new OpenAPIHono<AppBindings>();
  const requireAuth = createRequireAuth(db);
  const rateLimit = createAiRateLimiter({
    perMinute: limits?.perMinute ?? 30,
    perDay: limits?.perDay ?? 300,
  });
  const service =
    voiceService ?? createVoiceService({ ttsConfig, cache, fetchFn, edgeSynthesizer });

  router.use('*', requireAuth);
  const voiceWork = createWorkGate(
    16,
    2,
    'VOICE_BUSY',
    'Voice requests are at capacity. Try again shortly.',
  );
  const transcriptionWork = createWorkGate(
    4,
    1,
    'STT_BUSY',
    'Voice transcription is at capacity. Try again shortly.',
  );
  router.use('*', async (c, next) => {
    if (c.req.method !== 'POST') {
      await next();
      return;
    }
    const transcribe = c.req.path.endsWith('/transcribe');
    const release = (transcribe ? transcriptionWork : voiceWork).acquire(c.get('user').id);
    let deferred = false;
    try {
      await next();
      if (c.req.path.endsWith('/stream') && c.res.status === 200 && c.res.body) {
        c.res = new Response(holdStreamLease(c.res.body, release), c.res);
        deferred = true;
      }
    } finally {
      if (!deferred) release();
    }
  });
  // Audio alone may exceed the ordinary 100 KiB JSON cap. Authenticate and
  // acquire the STT lane before reading this explicitly bounded larger body.
  router.use('/transcribe', bodyLimit({ maxSize: 8_100_000 }));

  router.openapi(statusRoute, async (c) => {
    const provider = ttsConfig.provider;
    if (!isTtsConfigured(ttsConfig) || !provider) {
      return c.json(
        {
          configured: false,
          provider: null,
          providerLabel: null,
          defaultVoice: null,
          voices: [],
        },
        200,
      );
    }

    const voices =
      provider === 'voicebox'
        ? await fetchVoiceboxVoices(ttsConfig, fetchFn)
        : PROVIDER_VOICES[provider];

    const defaultVoice = defaultVoiceForProvider(provider, ttsConfig.voice);
    if (provider === 'edge') {
      prewarmEdgeConnection(defaultVoice);
    }

    return c.json(
      {
        configured: true,
        provider,
        providerLabel: PROVIDER_LABELS[provider],
        defaultVoice,
        voices,
      },
      200,
    );
  });

  router.openapi(speakRoute, async (c) => {
    const user = c.get('user');
    const plan = getPlan(user.subscriptionTier);
    try {
      rateLimit.consume(user.id, {
        perDay: limits?.perDay ?? plan.limits.voiceDailyLimit,
      });
    } catch (err) {
      if (err instanceof AppError && err.code === 'AI_DAILY_LIMIT') {
        throw new AppError(
          429,
          'VOICE_DAILY_LIMIT',
          `Daily limit of ${plan.limits.voiceDailyLimit} neural voice clips reached on ${plan.name}. Switch to Instant (0ms) browser voice in Settings or upgrade to Plus ($9/month) for 150 clips/day.`,
          undefined,
          err.headers,
        );
      }
      throw err;
    }

    const body = c.req.valid('json');
    const result = await service.synthesizeWithCache(body);

    return c.body(new Uint8Array(result.audio), 200, {
      'Content-Type': result.contentType,
      'X-Voice-Provider': result.provider,
      'X-Voice-Cached': result.cached ? 'true' : 'false',
    });
  });

  router.openapi(streamRoute, async (c) => {
    const user = c.get('user');
    const plan = getPlan(user.subscriptionTier);
    try {
      rateLimit.consume(user.id, {
        perDay: limits?.perDay ?? plan.limits.voiceDailyLimit,
      });
    } catch (err) {
      if (err instanceof AppError && err.code === 'AI_DAILY_LIMIT') {
        throw new AppError(
          429,
          'VOICE_DAILY_LIMIT',
          `Daily limit of ${plan.limits.voiceDailyLimit} neural voice clips reached on ${plan.name}. Switch to Instant (0ms) browser voice in Settings or upgrade to Plus ($9/month) for 150 clips/day.`,
          undefined,
          err.headers,
        );
      }
      throw err;
    }

    const body = c.req.valid('json');
    const result = await service.synthesizeStreamWithCache(body);

    return new Response(result.stream, {
      status: 200,
      headers: {
        'Content-Type': result.contentType,
        'Cache-Control': 'no-store',
        'X-Voice-Provider': result.provider,
        'X-Voice-Cached': result.cached ? 'true' : 'false',
      },
    });
  });

  router.openapi(transcribeStatusRoute, (c) => {
    const stt = resolveSttConfig(ttsConfig);
    return c.json(
      {
        configured: Boolean(stt),
        provider: stt?.provider ?? null,
      },
      200,
    );
  });

  router.openapi(transcribeRoute, async (c) => {
    const user = c.get('user');
    const plan = getPlan(user.subscriptionTier);
    rateLimit.consume(user.id, {
      perDay: limits?.perDay ?? plan.limits.voiceDailyLimit,
    });

    const stt = resolveSttConfig(ttsConfig);
    if (!stt) {
      throw new AppError(
        503,
        'STT_NOT_CONFIGURED',
        'Server voice transcription is not configured. Use browser voice input or type your message.',
      );
    }

    const { audioBase64, mimeType, language } = c.req.valid('json');
    const cleanBase64 = audioBase64.replace(/^data:[^;]+;base64,/i, '').trim();
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleanBase64) || cleanBase64.length % 4 !== 0)
      throw new AppError(400, 'INVALID_AUDIO', 'Recorded audio is not valid base64.');
    const audioBuffer = Buffer.from(cleanBase64, 'base64');
    if (audioBuffer.length < 32 || audioBuffer.length > 6 * 1024 * 1024) {
      throw new AppError(400, 'INVALID_AUDIO', 'Recorded audio clip is empty or exceeds 6 MB.');
    }

    const ext =
      mimeType.includes('mp4') || mimeType.includes('m4a')
        ? 'm4a'
        : mimeType.includes('ogg')
          ? 'ogg'
          : mimeType.includes('wav')
            ? 'wav'
            : 'webm';

    const form = new FormData();
    form.append('file', new Blob([audioBuffer], { type: mimeType }), `voice.${ext}`);
    form.append('model', stt.model);
    form.append('response_format', 'json');
    if (language) {
      form.append('language', language.split('-')[0].toLowerCase());
    }

    const activeFetch = fetchFn ?? fetch;
    let res: Response;
    try {
      res = await activeFetch(stt.endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${stt.apiKey}` },
        body: form,
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new AppError(
        502,
        'STT_UPSTREAM_ERROR',
        'Voice transcription is temporarily unavailable. Try again shortly.',
      );
    }
    if (!res.ok) {
      void res.body?.cancel().catch(() => {});
      throw new AppError(
        502,
        'STT_UPSTREAM_ERROR',
        'Voice transcription is temporarily unavailable. Try again shortly.',
      );
    }
    const parsed = JSON.parse(
      (await readLimitedResponse(res, 64 * 1024, 'STT_UPSTREAM_ERROR')).toString('utf8'),
    ) as { text?: string };
    return c.json(
      {
        text: typeof parsed.text === 'string' ? parsed.text.trim().slice(0, 20000) : '',
        provider: stt.provider,
      },
      200,
    );
  });

  return router;
}
