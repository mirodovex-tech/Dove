import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { users } from '../src/db/schema.js';
import { createTestApp, registerTestUser, request } from './helpers.js';
describe('WhatsApp setup is an honest authenticated disabled feature', () => {
  it('does not expose a setup contract or connect endpoint without auth', async () => {
    const { app } = await createTestApp();
    expect((await request(app, '/api/v1/whatsapp/status')).status).toBe(401);
    expect((await request(app, '/api/v1/whatsapp/connect', { method: 'POST' })).status).toBe(401);
  });
  it('reads each current tier from the DB, not request parameters, with no live actions', async () => {
    const { app, db } = await createTestApp(),
      a = await registerTestUser(app);
    for (const [tier, numbers, ops] of [
      ['free', 0, 0],
      ['mid', 1, 25],
      ['plus', 1, 75],
      ['ultra', 3, 250],
    ] as const) {
      await db.update(users).set({ subscriptionTier: tier }).where(eq(users.id, a.user.id));
      const result = await request(app, '/api/v1/whatsapp/status?tier=ultra&connected=true', {
        token: a.token,
      });
      expect(result.status).toBe(200);
      expect(result.body.plan.tier).toBe(tier);
      expect(result.body.plan.maxBusinessNumbers).toBe(numbers);
      expect(result.body.plan.dailyAiOperations).toBe(ops);
      expect(result.body.connected).toBe(false);
      expect(result.body.sendingEnabled).toBe(false);
      expect(result.body.schedulingEnabled).toBe(false);
      expect(result.body.ruleEditingEnabled).toBe(false);
      expect(result.body.plan.personalDraftHandoff).toBe(false);
      expect(result.body.plan.personalAutomaticSend).toBe(false);
    }
    const connect = await request(app, '/api/v1/whatsapp/connect', {
      method: 'POST',
      token: a.token,
      body: { tier: 'ultra', accessToken: 'do-not-store-this' },
    });
    expect(connect.status).toBe(503);
    expect(connect.body.error.code).toBe('WHATSAPP_SETUP_REQUIRED');
    for (const path of ['/send', '/schedule', '/rules'])
      expect(
        (
          await request(app, '/api/v1/whatsapp' + path, {
            method: 'POST',
            token: a.token,
            body: { confirmed: true },
          })
        ).status,
      ).toBe(404);
  });
});
