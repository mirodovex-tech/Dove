import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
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

    const result = await synthesizeSpeechStream(ttsConfig, body, fetchFn, edgeSynthesizer);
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
    if (!isTtsConfigured(ttsConfig)) return;
    const trimmed = text.replace(/\s+/g, ' ').trim();
    if (!trimmed) return;
    const chunks = splitTextForTts(trimmed, 580);
    if (chunks.length === 0) return;
    void synthesizeWithCache({
      text: chunks[0],
      mood,
      rate: 1,
    }).catch(() => {
      // ignore background prewarm failures
    });
  }

  return { synthesizeWithCache, synthesizeStreamWithCache, prewarmFirstSentence };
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
    voiceService ??
    createVoiceService({ ttsConfig, cache, fetchFn, edgeSynthesizer });

  router.use('*', requireAuth);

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

    return c.json(
      {
        configured: true,
        provider,
        providerLabel: PROVIDER_LABELS[provider],
        defaultVoice: defaultVoiceForProvider(provider, ttsConfig.voice),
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

  return router;
}
