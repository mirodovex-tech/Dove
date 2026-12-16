import { describe, expect, it } from 'vitest';
import {
  concatWavBuffers,
  detectSentenceEmotion,
  edgeProsodyForMood,
  escapeSsmlText,
  formatTextForNaturalSpeech,
  pcm16ToWav,
  sentenceProsodyForEdge,
  splitTextByEmotionForTts,
  splitTextForTts,
  type EdgeSynthesizeFn,
  type TtsFetch,
} from '../src/integrations/voice/tts.js';
import { createTestApp, registerTestUser, request } from './helpers.js';

describe('Voice TTS routes & synthesis', () => {
  it('reports unconfigured status and returns 503 when no TTS key is set', async () => {
    const { app } = await createTestApp({ ttsConfig: { provider: null } });
    const session = await registerTestUser(app);

    const statusRes = await request(app, '/api/v1/voice/status', { token: session.token });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body).toEqual({
      configured: false,
      provider: null,
      providerLabel: null,
      defaultVoice: null,
      voices: [],
    });

    const speakRes = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Hello from Dove!' }),
    });
    expect(speakRes.status).toBe(503);
  });

  it('synthesizes Groq Orpheus audio with mood prefix, chunks long text, and caches repeat requests', async () => {
    let calls = 0;
    const seenBodies: Array<Record<string, unknown>> = [];

    const mockFetch: TtsFetch = async (_url, init) => {
      calls += 1;
      seenBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      const wav = pcm16ToWav(Buffer.from([1, 2, 3, 4]), 24_000, 1);
      return new Response(new Uint8Array(wav), {
        status: 200,
        headers: { 'Content-Type': 'audio/wav' },
      });
    };

    const { app } = await createTestApp({
      ttsConfig: { provider: 'groq', apiKey: 'gsk_test_123', voice: 'autumn' },
      ttsFetch: mockFetch,
    });
    const session = await registerTestUser(app);

    const statusRes = await request(app, '/api/v1/voice/status', { token: session.token });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.configured).toBe(true);
    expect(statusRes.body.provider).toBe('groq');
    expect(statusRes.body.defaultVoice).toBe('autumn');
    expect(statusRes.body.voices.length).toBeGreaterThan(0);

    const longText =
      'Great job completing your morning run today! You kept a seven day streak alive and hit every target before breakfast. Keep building that momentum one small win at a time, and remember you have two free hours this evening for reading and rest.';

    const first = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: longText, mood: 'celebratory' }),
    });
    expect(first.status).toBe(200);
    expect(first.headers.get('content-type')).toBe('audio/wav');
    expect(first.headers.get('x-voice-provider')).toBe('groq');
    expect(first.headers.get('x-voice-cached')).toBe('false');
    expect(calls).toBe(2);
    expect(String(seenBodies[0].input).startsWith('[cheerful] ')).toBe(true);
    const firstBytes = Buffer.from(await first.arrayBuffer());
    expect(firstBytes.toString('ascii', 0, 4)).toBe('RIFF');
    // Two 4-byte PCM frames merged cleanly -> 8 bytes of PCM + 44 header
    expect(firstBytes.length).toBe(52);

    // Second identical call should serve from SQLite cache with 0 upstream calls
    const second = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: longText, mood: 'celebratory' }),
    });
    expect(second.status).toBe(200);
    expect(second.headers.get('x-voice-cached')).toBe('true');
    expect(calls).toBe(2);
  });

  it('supports Speechma REST API with mood-mapped style and MP3 output', async () => {
    let seenHeaderKey = '';
    let seenPayload: Record<string, unknown> = {};

    const mockFetch: TtsFetch = async (url, init) => {
      expect(String(url)).toBe('https://speechma.com/api/v1/tts');
      seenHeaderKey = (init?.headers as Record<string, string>)['X-API-Key'] ?? '';
      seenPayload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(new Uint8Array([0x49, 0x44, 0x33]), {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg' },
      });
    };

    const { app } = await createTestApp({
      ttsConfig: { provider: 'speechma', apiKey: 'sm_test_key' },
      ttsFetch: mockFetch,
    });
    const session = await registerTestUser(app);

    const res = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Time for a quick check-in!', mood: 'celebratory', rate: 1.15 }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    expect(seenHeaderKey).toBe('sm_test_key');
    expect(seenPayload.style).toBe('cheerful');
    expect(seenPayload.rate).toBe(15);
  });

  it('supports Gemini TTS base64 PCM conversion to WAV', async () => {
    const mockFetch: TtsFetch = async () => {
      const pcmBase64 = Buffer.from([10, 20, 30, 40]).toString('base64');
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: pcmBase64 } }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const { app } = await createTestApp({
      ttsConfig: { provider: 'gemini', apiKey: 'AIza_test_key' },
      ttsFetch: mockFetch,
    });
    const session = await registerTestUser(app);

    const res = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Good morning!', mood: 'encouraging' }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/wav');
    const wav = Buffer.from(await res.arrayBuffer());
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.length).toBe(48);
  });

  it('supports local open-source Voicebox without an API key, listing live voices and falling back to /generate', async () => {
    const seenUrls: string[] = [];
    const mockFetch: TtsFetch = async (url, init) => {
      const target = String(url);
      seenUrls.push(target);
      if (target.endsWith('/v1/audio/voices')) {
        return new Response(
          JSON.stringify([
            { id: 'kokoro:af_heart', name: 'Heart' },
            { id: 'morgan-1', name: 'Morgan' },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (target.endsWith('/v1/audio/speech')) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if (body.input === 'Trigger generate fallback') {
          return new Response('Not found', { status: 404 });
        }
        return new Response(new Uint8Array(pcm16ToWav(Buffer.from([5, 6]), 24_000, 1)), {
          status: 200,
          headers: { 'Content-Type': 'audio/wav' },
        });
      }
      if (target.endsWith('/generate')) {
        return new Response(new Uint8Array(pcm16ToWav(Buffer.from([7, 8]), 24_000, 1)), {
          status: 200,
          headers: { 'Content-Type': 'audio/wav' },
        });
      }
      return new Response('Unexpected', { status: 500 });
    };

    const { app } = await createTestApp({
      ttsConfig: { provider: 'voicebox', baseUrl: 'http://127.0.0.1:17493' },
      ttsFetch: mockFetch,
    });
    const session = await registerTestUser(app);

    const statusRes = await request(app, '/api/v1/voice/status', { token: session.token });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.configured).toBe(true);
    expect(statusRes.body.provider).toBe('voicebox');
    expect(statusRes.body.voices.some((v: { id: string }) => v.id === 'morgan-1')).toBe(true);

    const res1 = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: 'Hello from Voicebox!',
        voice: 'morgan-1',
        mood: 'celebratory',
      }),
    });
    expect(res1.status).toBe(200);
    expect(res1.headers.get('content-type')).toBe('audio/wav');
    expect(res1.headers.get('x-voice-provider')).toBe('voicebox');

    const res2 = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Trigger generate fallback', voice: 'morgan-1' }),
    });
    expect(res2.status).toBe(200);
    expect(seenUrls.some((u) => u.endsWith('/generate'))).toBe(true);
  });

  it('supports built-in free Edge Neural TTS with zero API key, mood prosody, and XML escaping', async () => {
    const seen: Array<{ text: string; voice: string; mood: string; rate: number }> = [];
    const mockEdge: EdgeSynthesizeFn = async (params) => {
      seen.push(params);
      return Buffer.from([0xff, 0xf3, 0x64, 0xc4]);
    };

    const { app } = await createTestApp({
      ttsConfig: { provider: 'edge' },
      edgeSynthesizer: mockEdge,
    });
    const session = await registerTestUser(app);

    const statusRes = await request(app, '/api/v1/voice/status', { token: session.token });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.configured).toBe(true);
    expect(statusRes.body.provider).toBe('edge');
    expect(statusRes.body.defaultVoice).toBe('en-US-AvaMultilingualNeural');
    expect(statusRes.body.voices.length).toBeGreaterThanOrEqual(5);

    const res = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: 'Awesome job today!',
        voice: 'en-US-AndrewMultilingualNeural',
        mood: 'celebratory',
        rate: 1.1,
      }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    expect(res.headers.get('x-voice-provider')).toBe('edge');
    expect(seen[0].voice).toBe('en-US-AndrewMultilingualNeural');
    expect(seen[0].mood).toBe('celebratory');
    expect(edgeProsodyForMood('celebratory', 1.1)).toEqual({ rate: '+14%', pitch: '+4Hz' });
    expect(escapeSsmlText('Run & Read < 10m')).toBe('Run &amp; Read &lt; 10m');

    // Gender selection resolves Female (Ava) and Male (Andrew) automatically
    const femaleRes = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Female voice check', gender: 'female' }),
    });
    expect(femaleRes.status).toBe(200);
    expect(seen[seen.length - 1].voice).toBe('en-US-AvaMultilingualNeural');

    const maleRes = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Male voice check', gender: 'male' }),
    });
    expect(maleRes.status).toBe(200);
    expect(seen[seen.length - 1].voice).toBe('en-US-AndrewMultilingualNeural');
  });

  it('splits sentences and concatenates WAV buffers cleanly', () => {
    const parts = splitTextForTts('One short sentence. Another sentence here! Third one?', 30);
    expect(parts.every((p) => p.length <= 30)).toBe(true);
    const merged = concatWavBuffers([
      pcm16ToWav(Buffer.from([1, 2]), 24_000, 1),
      pcm16ToWav(Buffer.from([3, 4]), 24_000, 1),
    ]);
    expect(merged.length).toBe(48);
  });

  it('normalizes shorthand punctuation and infers sentence-level emotion and prosody', () => {
    expect(formatTextForNaturalSpeech('Squats 3x8-12, rest 90s · 45m total: keep pushing!')).toBe(
      'Squats 3 sets of 8 to 12, rest 90 seconds, 45 minutes total... keep pushing!',
    );

    expect(detectSentenceEmotion('Awesome job today!')).toBe('celebratory');
    expect(detectSentenceEmotion('How did your morning go?')).toBe('inquisitive');
    expect(detectSentenceEmotion('Take a slow breath... yesterday was tough.')).toBe('empathetic');

    const excited = sentenceProsodyForEdge('Great job today!', 'encouraging', 1);
    const gentle = sentenceProsodyForEdge('Take a slow breath...', 'encouraging', 1);
    expect(excited.pitch).toBe('+6Hz');
    expect(gentle.pitch).toBe('-3Hz');

    const groups = splitTextByEmotionForTts(
      'Great job today! How did that feel? Take a breath... you can rest now.',
      165,
      'encouraging',
    );
    expect(groups.map((g) => g.emotion)).toEqual(['celebratory', 'inquisitive', 'empathetic']);
  });

  it('routes male voice to OpenAI when maleOverride is set and falls back to Edge when OpenAI quota fails', async () => {
    const edgeCalls: string[] = [];
    let openaiStatus = 200;
    const mockFetch: TtsFetch = async (url, init) => {
      if (String(url).includes('api.openai.com/v1/audio/speech')) {
        if (openaiStatus !== 200) {
          return new Response(JSON.stringify({ error: { message: 'insufficient_quota' } }), {
            status: openaiStatus,
          });
        }
        const payload = JSON.parse(String(init?.body)) as { voice: string; model: string };
        expect(payload.voice).toBe('onyx');
        expect(payload.model).toBe('gpt-4o-mini-tts');
        return new Response(new Uint8Array([0x49, 0x44, 0x33]), {
          status: 200,
          headers: { 'Content-Type': 'audio/mpeg' },
        });
      }
      return new Response('Unexpected', { status: 500 });
    };

    const { app } = await createTestApp({
      ttsConfig: {
        provider: 'edge',
        maleOverride: {
          provider: 'openai',
          apiKey: 'sk-test-male',
          voice: 'onyx',
          model: 'gpt-4o-mini-tts',
        },
      },
      ttsFetch: mockFetch,
      edgeSynthesizer: async ({ voice }) => {
        edgeCalls.push(voice);
        return Buffer.from([0x49, 0x44, 0x33]);
      },
    });
    const session = await registerTestUser(app);

    // 1. Female keeps using Edge Ava
    const femaleRes = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Female check', gender: 'female' }),
    });
    expect(femaleRes.status).toBe(200);
    expect(femaleRes.headers.get('x-voice-provider')).toBe('edge');
    expect(edgeCalls).toEqual(['en-US-AvaMultilingualNeural']);

    // 2. Male uses OpenAI onyx when available
    const maleOpenAi = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Male check', gender: 'male' }),
    });
    expect(maleOpenAi.status).toBe(200);
    expect(maleOpenAi.headers.get('x-voice-provider')).toBe('openai');

    // 3. When OpenAI returns 429 insufficient_quota, male falls back cleanly to Edge Andrew
    openaiStatus = 429;
    const maleFallback = await app.request('/api/v1/voice/speak', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Male fallback check', gender: 'male' }),
    });
    expect(maleFallback.status).toBe(200);
    expect(maleFallback.headers.get('x-voice-provider')).toBe('edge');
    expect(edgeCalls[edgeCalls.length - 1]).toBe('en-US-AndrewMultilingualNeural');
  });

  it('streams neural audio on POST /api/v1/voice/stream and caches subsequent stream requests', async () => {
    let edgeCalls = 0;
    const { app } = await createTestApp({
      ttsConfig: { provider: 'edge' },
      edgeSynthesizer: async () => {
        edgeCalls += 1;
        return Buffer.from([0x49, 0x44, 0x33, 0x04]);
      },
    });
    const session = await registerTestUser(app);

    const first = await app.request('/api/v1/voice/stream', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Streaming hello from Dove.', gender: 'female' }),
    });
    expect(first.status).toBe(200);
    expect(first.headers.get('content-type')).toBe('audio/mpeg');
    expect(first.headers.get('x-voice-cached')).toBe('false');
    const bytes1 = Buffer.from(await first.arrayBuffer());
    expect(bytes1.length).toBe(4);
    expect(edgeCalls).toBe(1);

    const second = await app.request('/api/v1/voice/stream', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'Streaming hello from Dove.', gender: 'female' }),
    });
    expect(second.status).toBe(200);
    expect(second.headers.get('x-voice-cached')).toBe('true');
    const bytes2 = Buffer.from(await second.arrayBuffer());
    expect(bytes2.length).toBe(4);
    expect(edgeCalls).toBe(1);
  });

  it('reports STT transcribe status and transcribes audio via Groq Whisper when configured', async () => {
    let seenUrl = '';
    const mockFetch: TtsFetch = async (url) => {
      seenUrl = String(url);
      return new Response(JSON.stringify({ text: 'Launch my design studio' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const { app } = await createTestApp({
      ttsConfig: { provider: 'groq', apiKey: 'gsk_stt_test' },
      ttsFetch: mockFetch,
    });
    const session = await registerTestUser(app);

    const statusRes = await request(app, '/api/v1/voice/transcribe/status', {
      token: session.token,
    });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body).toEqual({ configured: true, provider: 'groq' });

    const audioBase64 = Buffer.alloc(64, 1).toString('base64');
    const sttRes = await app.request('/api/v1/voice/transcribe', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        audioBase64: `data:audio/webm;base64,${audioBase64}`,
        mimeType: 'audio/webm',
        language: 'en-US',
      }),
    });
    expect(sttRes.status).toBe(200);
    expect(seenUrl).toBe('https://api.groq.com/openai/v1/audio/transcriptions');
    expect(await sttRes.json()).toEqual({
      text: 'Launch my design studio',
      provider: 'groq',
    });
  });
});
