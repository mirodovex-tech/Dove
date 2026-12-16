import { describe, it, expect, vi } from 'vitest';
import { sql, type SQL } from 'drizzle-orm';
import { createTestApp, registerTestUser, request } from './helpers.js';
import { createAiRoutes } from '../src/routes/ai.js';
import type { AiClient } from '../src/integrations/ai/types.js';
import { chatResponseSchema } from '../src/schemas/ai.js';

describe('pure code replies before paid admission and provider requirements', () => {
  it('answers authenticated greetings without any configured AI', async () => {
    const { app } = await createTestApp(); const session = await registerTestUser(app);
    for (const message of ['hi', 'hello', 'thanks', 'how do I plan my day?']) {
      const result = await request(app, '/api/v1/ai/chat', { method: 'POST', token: session.token, body: { message } });
      expect(result.status).toBe(200); expect(result.headers.get('x-dove-response-source')).toBe('code');
      expect(result.body.actions).toEqual([]); expect(chatResponseSchema.safeParse(result.body).success).toBe(true);
    }
  });
  it('still requires authentication, validates payloads and does not swallow check-in intent', async () => {
    const { app } = await createTestApp(); const session = await registerTestUser(app);
    expect((await request(app, '/api/v1/ai/chat', { method: 'POST', body: { message: 'hi' } })).status).toBe(401);
    expect((await request(app, '/api/v1/ai/chat', { method: 'POST', token: session.token, body: { message: 'hi', history: 'not an array' } })).status).toBe(400);
    expect((await request(app, '/api/v1/ai/chat', { method: 'POST', token: session.token, body: { message: 'hi', intent: 'check_in' } })).status).toBe(503);
    expect((await request(app, '/api/v1/ai/chat', { method: 'POST', token: session.token, body: { message: 'hi, delete all my habits' } })).status).toBe(503);
  });
  it('does not consume AI allowance or write AI usage or habit/reward state', async () => {
    const chat = vi.fn(async () => { throw Error('A real reasoning turn reached the fixture'); });
    const { app, db } = await createTestApp({ ai: { model: 'fixture', chat } as unknown as AiClient, aiLimits: { perDay: 0 } });
    const session = await registerTestUser(app);
    const rows = async (query: SQL) => ((await db.execute(query)) as { rows: unknown[] }).rows;
    const snapshot = async () => (await rows(sql`SELECT (SELECT count(*)::int FROM ai_usage_logs) AS usage, (SELECT count(*)::int FROM habits) AS habits, (SELECT count(*)::int FROM token_ledger) AS rewards`));
    const before = await snapshot();
    for (let i = 0; i < 3; i++) expect((await request(app, '/api/v1/ai/chat', { method: 'POST', token: session.token, body: { message: 'hello', thinkingMode: 'deep' } })).status).toBe(200);
    expect(chat).not.toHaveBeenCalled(); expect(await snapshot()).toEqual(before);
    const paid = await request(app, '/api/v1/ai/chat', { method: 'POST', token: session.token, body: { message: 'Explain light scattering' } });
    expect(paid.status).toBe(429); expect(chat).not.toHaveBeenCalled();
  });
  it('streams a validated final result with no configured model or speech prewarm', async () => {
    const { app } = await createTestApp(); const session = await registerTestUser(app);
    const result = await app.request('/api/v1/ai/chat/stream', { method: 'POST', headers: { authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'hello' }) });
    expect(result.status).toBe(200); expect(result.headers.get('content-type')).toContain('text/event-stream');
    const text = await result.text(); expect(text).toContain('event: result'); expect(text).not.toContain('event: error');
    const payload = JSON.parse(text.split('\n').find((line) => line.startsWith('data: '))!.slice(6));
    expect(chatResponseSchema.safeParse(payload).success).toBe(true); expect(payload.actions).toEqual([]);
  });
  it('never invokes provider speech prewarm callback for JSON or SSE code replies', async () => {
    const { app, db } = await createTestApp(); const session = await registerTestUser(app); const onChatReply = vi.fn();
    const testRoutes = createAiRoutes({ db, ai: null, onChatReply });
    for (const path of ['/chat', '/chat/stream']) {
      const res = await testRoutes.request(path, { method: 'POST', headers: { authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'hi' }) });
      expect(res.status).toBe(200); await res.text();
    }
    expect(onChatReply).not.toHaveBeenCalled();
  });
});
