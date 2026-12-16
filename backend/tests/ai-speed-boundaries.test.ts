import { describe, expect, it } from 'vitest';
import { createAiAdmission } from '../src/integrations/ai/admission.js';
import {
  classifyChatComplexity,
  createRoutedAiClient,
  type RoutedSlot,
} from '../src/integrations/ai/router.js';
import { AppError } from '../src/lib/errors.js';
import type { AiClient, ChatOptions } from '../src/integrations/ai/types.js';
import { createTestApp, createTestHabit, registerTestUser, request } from './helpers.js';
const reply = {
  bubble_mood: 'encouraging',
  cards: [
    {
      type: 'dove_message',
      title: 'Reply',
      body: 'A checked scripted answer.',
      items: null,
      video_query: null,
      action_label: null,
    },
  ],
  quick_replies: [],
};
const result = () => ({
  message: { role: 'assistant' as const, content: JSON.stringify(reply), toolCalls: [] },
  usage: null,
});

describe('bounded provider and process work, not a load test', () => {
  it('does not upgrade a normal chat merely because there are many history messages', () => {
    expect(classifyChatComplexity({ message: 'Tell me more about that', historyCount: 20 })).toBe(
      'medium',
    );
    expect(
      classifyChatComplexity({ message: 'Analyze my business strategy', historyCount: 20 }),
    ).toBe('high');
    expect(
      classifyChatComplexity({ message: 'Tell me more', historyCount: 20, thinkingMode: 'deep' }),
    ).toBe('high');
  });
  it.each([
    ['fast', 2],
    ['auto', 3],
    ['deep', 3],
  ] as const)('bounds %s outage fallback even with a 38-slot fleet', async (mode, maximum) => {
    let calls = 0;
    const client = {
      model: 'scripted',
      chat: async () => {
        calls++;
        throw new AppError(503, 'AI_UNAVAILABLE', 'Scripted outage');
      },
    } as unknown as AiClient;
    const slots: RoutedSlot[] = Array.from({ length: 38 }, (_, i) => ({
      slot: i + 1,
      name: `slot-${i}`,
      complexity: 'low',
      model: 'scripted',
      minTier: 'free',
      client,
    }));
    await expect(
      createRoutedAiClient(slots).chat({
        messages: [],
        meta: { thinkingMode: mode, tier: 'ultra' },
      }),
    ).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(calls).toBe(maximum);
  });
  it('admits only eight of 1000 synchronous contenders and never leaks or double-releases', () => {
    const gate = createAiAdmission(8);
    const leases: (() => void)[] = [];
    let denied = 0;
    for (let i = 0; i < 1000; i++) {
      try {
        leases.push(gate.acquire(`synthetic-${i}`));
      } catch {
        denied++;
      }
    }
    expect(gate.active).toBe(8);
    expect(denied).toBe(992);
    expect(() => gate.acquire('synthetic-0')).toThrow(/previous request/);
    for (const release of leases) {
      release();
      release();
    }
    expect(gate.active).toBe(0);
    const release = gate.acquire('synthetic-0');
    expect(gate.active).toBe(1);
    release();
  });
  it('holds the ordinary HTTP user lease while the actual model work is pending', async () => {
    let entered!: () => void, finish!: () => void;
    const waiting = new Promise<void>((r) => {
      entered = r;
    });
    let calls = 0;
    const ai = {
      model: 'scripted',
      chat: async () => {
        calls++;
        if (calls === 1) {
          entered();
          await new Promise<void>((r) => {
            finish = r;
          });
        }
        return result();
      },
    } as unknown as AiClient;
    const { app } = await createTestApp({ ai });
    const session = await registerTestUser(app);
    const body = { message: 'Explain something useful with no tools', history: [] };
    const first = request(app, '/api/v1/ai/chat', { method: 'POST', token: session.token, body });
    await waiting;
    const second = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token: session.token,
      body,
    });
    expect(second.status).toBe(429);
    expect(calls).toBe(1);
    finish();
    expect((await first).status).toBe(200);
    expect(
      (await request(app, '/api/v1/ai/chat', { method: 'POST', token: session.token, body }))
        .status,
    ).toBe(200);
  });
  it('does not release an SSE worker lease on response headers or browser abort', async () => {
    let entered!: () => void, finish!: () => void;
    const waiting = new Promise<void>((r) => {
      entered = r;
    });
    let calls = 0;
    const ai = {
      model: 'scripted',
      chat: async () => {
        calls++;
        if (calls === 1) {
          entered();
          await new Promise<void>((r) => {
            finish = r;
          });
        }
        return result();
      },
    } as unknown as AiClient;
    const { app } = await createTestApp({ ai });
    const session = await registerTestUser(app);
    const abort = new AbortController();
    const body = { message: 'Explain something useful with no tools', history: [] };
    const first = app.request('/api/v1/ai/chat/stream', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: abort.signal,
    });
    await waiting;
    const response = await first;
    abort.abort();
    expect(
      (await request(app, '/api/v1/ai/chat', { method: 'POST', token: session.token, body }))
        .status,
    ).toBe(429);
    finish();
    await response.text();
    expect(
      (await request(app, '/api/v1/ai/chat', { method: 'POST', token: session.token, body }))
        .status,
    ).toBe(200);
    expect(calls).toBe(2);
  });
  it('avoids unconditional habit analytics for unrelated conversation but retains it on an explicit progress turn', async () => {
    const sent: ChatOptions[] = [];
    const ai = {
      model: 'scripted',
      chat: async (o: ChatOptions) => {
        sent.push(structuredClone(o));
        return result();
      },
    } as unknown as AiClient;
    const { app } = await createTestApp({ ai });
    const session = await registerTestUser(app);
    await createTestHabit(app, session.token);
    const one = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token: session.token,
      body: { message: 'Explain photosynthesis with no tools', history: [] },
    });
    expect(one.status).toBe(200);
    expect(one.headers.get('Server-Timing')).toMatch(/assistant;dur=/);
    expect(JSON.stringify(sent[0].messages)).not.toContain('Profile & today:');
    const two = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token: session.token,
      body: { message: 'Explain how my habit progress is going; no tools', history: [] },
    });
    expect(two.status).toBe(200);
    expect(JSON.stringify(sent[1].messages)).toContain('Profile & today:');
  });
});
