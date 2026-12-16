import { Hono } from 'hono';
import { errorHandler } from '../src/middleware/error.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkGate, holdStreamLease } from '../src/lib/work-limits.js';
import { createBoundedSse } from '../src/lib/bounded-sse.js';
import { readLimitedResponse } from '../src/lib/limited-response.js';
import { createPeriodCounter } from '../src/lib/period-counter.js';
import { createAiRateLimiter } from '../src/integrations/ai/rate-limit.js';
import { createUpstreamCircuit } from '../src/integrations/ai/upstream-circuit.js';
import { createRoutedAiClient } from '../src/integrations/ai/router.js';
import { createVoiceService } from '../src/routes/voice.js';
import { AppError } from '../src/lib/errors.js';
import type { AiClient } from '../src/integrations/ai/types.js';
import { createTestApp, registerTestUser, request } from './helpers.js';

const audio = () =>
  new Response(new Uint8Array([1, 2, 3, 4]), { headers: { 'Content-Type': 'audio/mpeg' } });
const input = (text: string) => ({ text, mood: 'focused' as const, rate: 1 });
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('bounded work, output and memory', () => {
  it('coalesces an exception storm into one bounded alert instead of an outbound request storm', async () => {
    vi.stubEnv('ALERT_WEBHOOK_URL', 'https://synthetic-alert.example.invalid');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.onError(errorHandler);
    app.get('/synthetic-failure', () => {
      throw Error('Synthetic failure');
    });
    const responses = await Promise.all(
      Array.from({ length: 30 }, () => app.request('/synthetic-failure')),
    );
    expect(responses.every((r) => r.status === 500)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]).toBeDefined();
  });
  it('admits a bounded number from 1000 contenders, keeps per-user prefetch room, and releases idempotently', () => {
    const gate = createWorkGate(8, 2, 'BUSY', 'Busy');
    const releases: (() => void)[] = [];
    for (let i = 0; i < 1000; i++) {
      try {
        releases.push(gate.acquire(String(i)));
      } catch {}
    }
    expect(gate.snapshot()).toMatchObject({ active: 8, rejected: 992, keys: 8 });
    releases.forEach((release) => {
      release();
      release();
    });
    expect(gate.snapshot().active).toBe(0);
    const a = gate.acquire('one'),
      b = gate.acquire('one');
    expect(() => gate.acquire('one')).toThrow('Busy');
    a();
    b();
    expect(gate.snapshot().keys).toBe(0);
  });
  it('holds stream work after headers and releases on actual EOF or cancellation', async () => {
    const release = vi.fn();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const source = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    const stream = holdStreamLease(source, release);
    expect(release).not.toHaveBeenCalled();
    const reader = stream.getReader();
    controller.enqueue(new Uint8Array([1]));
    expect((await reader.read()).value).toEqual(new Uint8Array([1]));
    expect(release).not.toHaveBeenCalled();
    controller.close();
    expect((await reader.read()).done).toBe(true);
    expect(release).toHaveBeenCalledTimes(1);
    const cancelled = vi.fn();
    const otherRelease = vi.fn();
    const other = holdStreamLease(new ReadableStream({ cancel: cancelled }), otherRelease);
    await other.cancel();
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(otherRelease).toHaveBeenCalledTimes(1);
  });
  it('does not free a stream permit until asynchronous cancellation really settles', async () => {
    let done!: () => void;
    const release = vi.fn();
    const source = new ReadableStream<Uint8Array>({
      cancel: () =>
        new Promise<void>((r) => {
          done = r;
        }),
    });
    const stream = holdStreamLease(source, release);
    const cancellation = stream.cancel();
    expect(release).not.toHaveBeenCalled();
    done();
    await cancellation;
    expect(release).toHaveBeenCalledTimes(1);
  });
  it('stops abandoned streams at the idle limit without admitting unsafe replacement work early', async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const release = vi.fn();
    const stream = holdStreamLease(new ReadableStream({ cancel }), release, {
      idleMs: 20,
      lifetimeMs: 100,
    });
    await vi.advanceTimersByTimeAsync(21);
    expect(cancel).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
    await expect(stream.getReader().read()).rejects.toMatchObject({ code: 'VOICE_STREAM_LIMIT' });
  });
  it('stops oversized streams and cancels their source', async () => {
    const cancel = vi.fn(),
      release = vi.fn();
    const stream = holdStreamLease(
      new ReadableStream({
        start(c) {
          c.enqueue(new Uint8Array(20));
        },
        cancel,
      }),
      release,
      { maxBytes: 10 },
    );
    await expect(stream.getReader().read()).rejects.toMatchObject({ code: 'VOICE_STREAM_LIMIT' });
    await Promise.resolve();
    expect(cancel).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
  });
  it('keeps only one pending SSE write despite 10000 progress events', async () => {
    vi.useFakeTimers();
    const writeSSE = vi.fn(() => new Promise<void>(() => {})),
      abort = vi.fn();
    const out = createBoundedSse({ writeSSE, abort }, { writeTimeoutMs: 20 });
    for (let i = 0; i < 10000; i++) out.optional({ event: 'stage', data: '{}' });
    await Promise.resolve();
    expect(writeSSE).toHaveBeenCalledTimes(1);
    expect(out.snapshot()).toMatchObject({ pending: true, dropped: 9999 });
    await vi.advanceTimersByTimeAsync(21);
    expect(abort).toHaveBeenCalledOnce();
    expect(await out.required({ event: 'result', data: '{}' })).toBe(false);
  });
  it('delivers a checked terminal SSE result after progress drains, and rejects oversized frames', async () => {
    const frames: string[] = [];
    const out = createBoundedSse({
      writeSSE: async (frame) => {
        frames.push(frame.event);
      },
      abort: () => {},
    });
    out.optional({ event: 'stage', data: '{}' });
    expect(await out.required({ event: 'result', data: '{"checked":true}' })).toBe(true);
    expect(frames).toEqual(['stage', 'result']);
    const abort = vi.fn();
    const limited = createBoundedSse({ writeSSE: async () => {}, abort }, { maxFrameBytes: 2 });
    expect(await limited.required({ event: 'result', data: 'oversized' })).toBe(false);
    expect(abort).toHaveBeenCalledOnce();
  });
  it.each([true, false])(
    'bounds upstream response bytes with content-length hint=%s',
    async (hint) => {
      const cancel = vi.fn();
      const res = new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new Uint8Array(20));
          },
          cancel,
        }),
        { headers: hint ? { 'Content-Length': '20' } : {} },
      );
      await expect(readLimitedResponse(res, 10)).rejects.toMatchObject({
        code: 'AI_INVALID_RESPONSE',
      });
      expect(cancel).toHaveBeenCalledOnce();
    },
  );
  it('preserves small binary responses without reinterpretation', async () => {
    expect(await readLimitedResponse(audio(), 10)).toEqual(Buffer.from([1, 2, 3, 4]));
  });
  it('fails closed at limiter capacity without evicting an active quota', () => {
    const limiter = createAiRateLimiter({ perMinute: 1, perDay: 1, maxKeys: 2 });
    limiter.consume('a', 1000);
    limiter.consume('b', 1000);
    expect(() => limiter.consume('c', 1001)).toThrowError(
      expect.objectContaining({ code: 'RATE_LIMIT_CAPACITY' }),
    );
    expect(() => limiter.consume('a', 1001)).toThrowError(
      expect.objectContaining({ code: 'AI_RATE_LIMITED' }),
    );
    limiter.consume('c', 86401001);
    expect(limiter.snapshot().dayKeys).toBe(1);
  });
  it('bounds period counters without quota-reset eviction and cleans expired periods', () => {
    const counter = createPeriodCounter(120000, 2);
    expect(counter.take('a:day', 1, 1000)).toBe(true);
    expect(counter.take('a:day', 1, 1001)).toBe(false);
    counter.take('b:day', 1, 1000);
    expect(() => counter.take('c:day', 1, 1000)).toThrowError(
      expect.objectContaining({ code: 'RATE_LIMIT_CAPACITY' }),
    );
    expect(counter.take('c:day', 1, 122000)).toBe(true);
    expect(counter.snapshot().keys).toBe(1);
  });
  it('caps actual per-upstream operations including fanout, not just HTTP workflows', async () => {
    let finish!: () => void;
    const waiting = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let calls = 0;
    const group = {};
    const ai = {
      model: 'synthetic',
      chat: async () => {
        calls++;
        await waiting;
        return {
          message: { role: 'assistant' as const, content: '{}', toolCalls: [] },
          usage: null,
        };
      },
    } as unknown as AiClient;
    const router = createRoutedAiClient(
      [1, 2, 3].map((id) => ({
        slot: id,
        name: `synthetic-${id}`,
        model: 'synthetic',
        complexity: 'low' as const,
        failureDomain: group,
        client: ai,
      })),
    );
    const work = Array.from({ length: 40 }, () =>
      router.chat({ messages: [], meta: { thinkingMode: 'fast' } }).catch((error) => error),
    );
    await vi.waitFor(() => expect(router.getUpstreamHealth().capacityRejected).toBeGreaterThan(0));
    expect(calls).toBe(8);
    finish();
    const results = await Promise.all(work);
    expect(
      results.filter((r) => r instanceof AppError && r.code === 'AI_UPSTREAM_BUSY'),
    ).toHaveLength(32);
    expect(router.getUpstreamHealth()).toMatchObject({ active: 0, peakPerGroup: 8 });
  });
  it('releases active-count permits even when their circuit generation is stale', () => {
    const group = {};
    let clock = 0;
    const circuit = createUpstreamCircuit([group], () => clock, 2);
    const old = circuit.acquire(group).permit!,
      trigger = circuit.acquire(group).permit!;
    trigger.failure(new AppError(503, 'AI_RATE_LIMITED', 'Synthetic'));
    clock = 60000;
    const probe = circuit.acquire(group).permit!;
    probe.success();
    old.success();
    old.success();
    expect(circuit.snapshot().active).toBe(0);
  });
});

describe('real application voice and error boundaries, synthetic providers only', () => {
  it('allows two same-user voice requests but rejects a third before provider work', async () => {
    const finish: (() => void)[] = [];
    let calls = 0;
    const fetchFn = async () => {
      calls++;
      await new Promise<void>((resolve) => finish.push(resolve));
      return audio();
    };
    const { app } = await createTestApp({
      ttsConfig: { provider: 'openai', apiKey: 'synthetic' },
      ttsFetch: fetchFn,
    });
    const session = await registerTestUser(app);
    const post = (text: string) =>
      app.request('/api/v1/voice/speak', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
    const first = post('Synthetic one'),
      second = post('Synthetic two');
    await vi.waitFor(() => expect(calls).toBe(2));
    const third = await post('Synthetic three');
    expect(third.status).toBe(503);
    expect(((await third.json()) as { error: { code: string } }).error.code).toBe('VOICE_BUSY');
    expect(calls).toBe(2);
    finish.forEach((resolve) => resolve());
    const responses = await Promise.all([first, second]);
    for (const response of responses) {
      expect(response.status).toBe(200);
      await response.arrayBuffer();
    }
  });
  it('caps unique TTS work at eight including direct service/background entry points', async () => {
    let release!: () => void;
    const wait = new Promise<void>((r) => {
      release = r;
    });
    let calls = 0;
    const service = createVoiceService({
      ttsConfig: { provider: 'openai', apiKey: 'synthetic' },
      fetchFn: async () => {
        calls++;
        await wait;
        return audio();
      },
    });
    const work = Array.from({ length: 8 }, (_, i) =>
      service.synthesizeWithCache(input(`Synthetic ${i}`)),
    );
    await vi.waitFor(() => expect(calls).toBe(8));
    await expect(
      service.synthesizeWithCache(input('Synthetic over capacity')),
    ).rejects.toMatchObject({ code: 'VOICE_BUSY' });
    release();
    await Promise.all(work);
    expect(service.getWorkState().active).toBe(0);
  });
  it('holds streaming user permits after HTTP headers and releases on cancellation', async () => {
    const { app } = await createTestApp({
      ttsConfig: { provider: 'openai', apiKey: 'synthetic' },
      ttsFetch: async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              c.enqueue(new Uint8Array([1, 2]));
            },
            cancel() {},
          }),
          { headers: { 'Content-Type': 'audio/mpeg' } },
        ),
    });
    const session = await registerTestUser(app);
    const post = (text: string) =>
      app.request('/api/v1/voice/stream', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
    const a = await post('Synthetic stream one'),
      b = await post('Synthetic stream two');
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect((await post('Synthetic stream three')).status).toBe(503);
    await a.body!.cancel();
    const recovered = await post('Synthetic stream four');
    expect(recovered.status).toBe(200);
    await b.body!.cancel();
    await recovered.body!.cancel();
  });
  it('accepts authenticated recorder audio above 100 KiB, while ordinary JSON remains capped', async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response('{"text":"Synthetic transcript"}', {
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    const { app } = await createTestApp({
      ttsConfig: { provider: 'openai', apiKey: 'synthetic' },
      ttsFetch: fetchFn,
    });
    const session = await registerTestUser(app);
    const body = {
      audioBase64: Buffer.alloc(128 * 1024, 1).toString('base64'),
      mimeType: 'audio/webm',
    };
    const reply = await request(app, '/api/v1/voice/transcribe', {
      method: 'POST',
      token: session.token,
      body,
    });
    expect(reply.status).toBe(200);
    expect(reply.body.text).toBe('Synthetic transcript');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(
      (
        await request(app, '/api/v1/ai/chat', {
          method: 'POST',
          token: session.token,
          body: { message: 'x'.repeat(110000) },
        })
      ).status,
    ).toBe(413);
    expect((await request(app, '/api/v1/voice/transcribe', { method: 'POST', body })).status).toBe(
      401,
    );
  });
  it('does not expose STT/TTS upstream error bodies', async () => {
    const marker = 'synthetic-private-upstream-diagnostic';
    const { app } = await createTestApp({
      ttsConfig: { provider: 'openai', apiKey: 'synthetic' },
      ttsFetch: async () => new Response(marker, { status: 503 }),
    });
    const session = await registerTestUser(app);
    const a = await request(app, '/api/v1/voice/transcribe', {
      method: 'POST',
      token: session.token,
      body: { audioBase64: Buffer.alloc(64).toString('base64') },
    });
    const b = await request(app, '/api/v1/voice/speak', {
      method: 'POST',
      token: session.token,
      body: { text: 'Synthetic speech' },
    });
    expect(a.status).toBe(502);
    expect(b.status).toBe(502);
    expect(JSON.stringify([a.body, b.body])).not.toContain(marker);
  });
  it('does not expose an unexpected assistant exception over SSE', async () => {
    const marker = 'synthetic-sql-password-private';
    const ai = {
      model: 'synthetic',
      chat: async () => {
        throw Error(marker);
      },
    } as unknown as AiClient;
    const { app } = await createTestApp({ ai });
    const session = await registerTestUser(app);
    const response = await app.request('/api/v1/ai/chat/stream', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Explain a synthetic topic. No tools.', history: [] }),
    });
    const body = await response.text();
    expect(body).toContain('event: error');
    expect(body).not.toContain(marker);
    expect(body).toContain('Please try again');
  });
});
