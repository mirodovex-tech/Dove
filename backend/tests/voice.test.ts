import { describe, expect, it } from 'vitest';
import {
  concatWavBuffers,
  pcm16ToWav,
  splitTextForTts,
  type TtsFetch,
} from '../src/integrations/voice/tts.js';
import { createTestApp, registerTestUser, request } from './helpers.js';

describe('Voice TTS routes & synthesis', () => {
  it('reports unconfigured status and returns 503 when no TTS key is set', async () => {
    const { app } = createTestApp({ ttsConfig: { provider: null } });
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

    const { app } = createTestApp({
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

    const { app } = createTestApp({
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

    const { app } = createTestApp({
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

  it('splits sentences and concatenates WAV buffers cleanly', () => {
    const parts = splitTextForTts('One short sentence. Another sentence here! Third one?', 30);
    expect(parts.every((p) => p.length <= 30)).toBe(true);
    const merged = concatWavBuffers([
      pcm16ToWav(Buffer.from([1, 2]), 24_000, 1),
      pcm16ToWav(Buffer.from([3, 4]), 24_000, 1),
    ]);
    expect(merged.length).toBe(48);
  });
});
