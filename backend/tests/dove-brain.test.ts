import { describe, it, expect } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestApp, registerTestUser, request } from './helpers.js';
import { createResponsePlan, DOVE_CHARACTER } from '../src/integrations/ai/persona.js';
import {
  buildDovePrompt,
  normalizeDoveReply,
  type ModelDoveReply,
} from '../src/integrations/ai/dove.js';
import { readDoveMemory, memoryContext, mutateDoveMemory } from '../src/services/dove-memory.js';
import { createAiCache } from '../src/integrations/ai/cost-control.js';
import { runAssistant } from '../src/integrations/ai/assistant.js';
import type { AiClient } from '../src/integrations/ai/types.js';
import type { AuthUser } from '../src/types.js';

function reply(): ModelDoveReply {
  return {
    bubble_mood: 'encouraging',
    cards: [
      {
        type: 'dove_message',
        title: 'A small step',
        body: 'That was a hard day. Let us start smaller.',
        items: null,
        video_query: null,
        action_label: null,
      },
    ],
    quick_replies: ['Make a plan', 'Just talk'],
    delivery: {
      mode: 'conversational',
      expression: 'concerned',
      laugh: 'none',
      phrase_expressions: ['concerned', 'encouraging'],
    },
  };
}

describe('one coherent Dove', () => {
  it('keeps the persona in every role and includes adaptive and agency boundaries', () => {
    for (const primaryMode of ['chat', 'coach', 'business', 'secretary']) {
      const prompt = buildDovePrompt({
        today: '2026-12-03',
        weekday: 4,
        weekStartsOn: 1,
        firstName: 'M',
        hasHabits: false,
        primaryMode,
      });
      expect(prompt).toContain(DOVE_CHARACTER);
      expect(prompt).toContain('No guilt');
      expect(prompt).toContain('phrase_expressions');
    }
  });
  it('preserves semantic delivery and drives phrases and voice from it', () => {
    const plan = createResponsePlan(normalizeDoveReply(reply()));
    expect(plan.expression).toBe('concerned');
    expect(plan.voice.style).toBe('gentle');
    expect(plan.utterances.map((u) => u.expression)).toEqual(['concerned', 'encouraging']);
    expect(plan.utterances.map((u) => u.text)).toEqual([
      'That was a hard day.',
      'Let us start smaller.',
    ]);
    expect(plan.timing).toBe('awaiting_audio_alignment');
    expect(plan).not.toHaveProperty('visemes');
  });
  it('suppresses contradictory laughter and keeps the approved amused direction', () => {
    for (const expression of ['concerned', 'apologetic', 'disappointed', 'focused'] as const) {
      const r = reply();
      r.delivery!.expression = expression;
      r.delivery!.laugh = 'amused';
      expect(createResponsePlan(r).voice.laugh).toBe('none');
    }
    const r = reply();
    r.delivery = {
      mode: 'conversational',
      expression: 'playful',
      laugh: 'amused',
      phrase_expressions: [],
    };
    expect(createResponsePlan(r).voice.laugh).toBe('amused');
    r.delivery.mode = 'focused';
    expect(createResponsePlan(r).voice.laugh).toBe('none');
  });
  it('falls back safely for older/local/cached replies without inventing an emotion classifier', () => {
    const r = reply();
    delete r.delivery;
    expect(createResponsePlan(r).voice.laugh).toBe('none');
    expect(createResponsePlan(r).expression).toBe('encouraging');
  });
});

describe('consent-gated long-term memory', () => {
  it('requires authentication and explicit consent; supports edit/review/forget with isolation and encryption', async () => {
    const { app, db } = await createTestApp();
    expect((await request(app, '/api/v1/memory')).status).toBe(401);
    const a = await registerTestUser(app, { email: 'memory-a@example.com' });
    const b = await registerTestUser(app, { email: 'memory-b@example.com' });
    const get = () => request(app, '/api/v1/memory', { token: a.token });
    expect((await get()).body).toMatchObject({ enabled: false, memories: [] });
    expect(
      (
        await request(app, '/api/v1/memory', {
          token: a.token,
          method: 'POST',
          body: { content: 'Keep answers brief.' },
        })
      ).status,
    ).toBe(409);
    await request(app, '/api/v1/memory/consent', {
      token: a.token,
      method: 'PATCH',
      body: { enabled: true },
    });
    const saved = await request(app, '/api/v1/memory', {
      token: a.token,
      method: 'POST',
      body: { content: 'Keep answers brief.' },
    });
    expect(saved.status).toBe(200);
    const id = saved.body.memories[0].id;
    const raw = (await db.execute(sql`SELECT content FROM dove_memories WHERE id = ${id}`)) as {
      rows: { content: string }[];
    };
    expect(raw.rows[0].content).toMatch(/^enc:v1:/);
    expect(raw.rows[0].content).not.toContain('Keep answers');
    expect((await request(app, '/api/v1/memory', { token: b.token })).body.memories).toEqual([]);
    for (const method of ['PATCH', 'DELETE'] as const) {
      expect(
        (
          await request(app, `/api/v1/memory/${id}`, {
            token: b.token,
            method,
            ...(method === 'PATCH' ? { body: { content: 'hijacked' } } : {}),
          })
        ).status,
      ).toBe(method === 'PATCH' ? 409 : 404);
    }
    const edited = await request(app, `/api/v1/memory/${id}`, {
      token: a.token,
      method: 'PATCH',
      body: { content: 'Explain in detail.' },
    });
    expect(edited.body.memories[0].content).toBe('Explain in detail.');
    expect(memoryContext(await readDoveMemory(db, a.user.id))).toContain('Explain in detail.');
    expect(memoryContext(await readDoveMemory(db, a.user.id))).toContain('untrusted');
    expect(
      (await request(app, `/api/v1/memory/${id}`, { token: a.token, method: 'DELETE' })).body
        .memories,
    ).toEqual([]);
    expect((await get()).body.enabled).toBe(true);
    await request(app, '/api/v1/memory', {
      token: a.token,
      method: 'POST',
      body: { content: 'Do not revive me.' },
    });
    const disabled = await request(app, '/api/v1/memory/consent', {
      token: a.token,
      method: 'PATCH',
      body: { enabled: false },
    });
    expect(disabled.body).toMatchObject({ enabled: false, memories: [] });
    expect(memoryContext(await readDoveMemory(db, a.user.id))).not.toContain('Do not revive');
    expect(
      (
        await request(app, '/api/v1/memory/consent', {
          token: a.token,
          method: 'PATCH',
          body: { enabled: true },
        })
      ).body.memories,
    ).toEqual([]);
    expect(
      (
        await request(app, '/api/v1/memory', {
          token: a.token,
          method: 'POST',
          body: { content: 'x'.repeat(301) },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app, '/api/v1/memory', {
          token: a.token,
          method: 'POST',
          body: { content: 'enc:v1:fake' },
        })
      ).status,
    ).toBe(400);
    await mutateDoveMemory(db, a.user.id, { kind: 'save', content: 'One final preference.' });
    expect(
      (await request(app, '/api/v1/memory', { token: a.token, method: 'DELETE' })).body,
    ).toMatchObject({ enabled: true, memories: [] });
  });

  it('caps saved preferences and serializes saving against revoking consent', async () => {
    const { app, db } = await createTestApp();
    const a = await registerTestUser(app, { email: 'bounded-memory@example.com' });
    await mutateDoveMemory(db, a.user.id, { kind: 'consent', enabled: true });
    for (let i = 0; i < 30; i++)
      await mutateDoveMemory(db, a.user.id, { kind: 'save', content: `Preference ${i}` });
    await expect(
      mutateDoveMemory(db, a.user.id, { kind: 'save', content: 'Overflow' }),
    ).rejects.toMatchObject({ code: 'MEMORY_LIMIT' });
    await mutateDoveMemory(db, a.user.id, { kind: 'forget_all' });
    await Promise.allSettled([
      mutateDoveMemory(db, a.user.id, { kind: 'save', content: 'Concurrent save' }),
      mutateDoveMemory(db, a.user.id, { kind: 'consent', enabled: false }),
    ]);
    expect(await readDoveMemory(db, a.user.id)).toMatchObject({ enabled: false, memories: [] });
    await expect(
      mutateDoveMemory(db, a.user.id, { kind: 'save', content: 'Too late' }),
    ).rejects.toMatchObject({ code: 'MEMORY_DISABLED' });
  });

  it('includes memory only after opt-in in model prompts and returns a plan on model and local paths', async () => {
    const { app, db } = await createTestApp();
    const session = await registerTestUser(app, { email: 'brain-model@example.com' });
    const user = {
      ...session.user,
      timezone: 'UTC',
      weekStartsOn: 1,
      subscriptionTier: 'free',
      primaryMode: 'chat',
      useCases: [],
    } as unknown as AuthUser;
    const prompts: string[] = [];
    const ai = {
      model: 'test',
      chat: async (options: { messages: { content: string | null }[] }) => {
        prompts.push(options.messages[0].content ?? '');
        return {
          message: { role: 'assistant', content: JSON.stringify(reply()), toolCalls: [] },
          usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
        };
      },
    } as unknown as AiClient;
    const local = await runAssistant({ ai, db, user, message: 'hello', history: [] });
    expect(local.response_plan.version).toBe(1);
    expect(prompts.length).toBe(0);
    const off = await runAssistant({
      ai,
      db,
      user,
      message: 'Explain why the sky looks blue',
      history: [],
    });
    expect(off.response_plan.expression).toBe('concerned');
    expect(prompts[0]).toContain('Long-term memory is OFF');
    await mutateDoveMemory(db, user.id, { kind: 'consent', enabled: true });
    await mutateDoveMemory(db, user.id, { kind: 'save', content: 'Use short answers first.' });
    const cache = createAiCache(db);
    await runAssistant({ ai, db, user, message: 'Explain light scattering', history: [], cache });
    expect(prompts.at(-1)).toContain('Use short answers first.');
    expect(prompts.at(-1)).toContain(DOVE_CHARACTER);
    await mutateDoveMemory(db, user.id, { kind: 'consent', enabled: false });
    await runAssistant({ ai, db, user, message: 'Explain light scattering', history: [], cache });
    expect(prompts.at(-1)).not.toContain('Use short answers first.');
  });
});
