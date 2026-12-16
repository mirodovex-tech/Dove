import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { auditEmailLog, habits, users } from '../src/db/schema.js';
import { createTestApp, createTestHabit, registerTestUser, request } from './helpers.js';

describe('Legal, Privacy, Security & Compliance Suite', () => {
  it('sets CSP, HSTS, nosniff, and referrer-policy security headers', async () => {
    const { app } = await createTestApp();
    const res = await request(app, '/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('strict-transport-security')).toContain('max-age=31536000');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('enforces PostgreSQL Row-Level Security (RLS) on all user-scoped tables', async () => {
    const { db } = await createTestApp();
    const res = (await db.execute(
      sql`SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('users', 'habits', 'checkins', 'content_reports', 'blocked_users')`,
    )) as { rows: Array<{ tablename: string; rowsecurity: boolean }> };
    const rows = res.rows;
    expect(rows.length).toBe(5);
    for (const r of rows) {
      expect(r.rowsecurity).toBe(true);
    }
  });

  it('enforces strict password complexity, COPPA under-13 gate, and Terms agreement on signup', async () => {
    const { app } = await createTestApp();

    const weak = await request(app, '/api/v1/auth/register', {
      method: 'POST',
      body: { email: 'weak@example.com', password: 'password123', name: 'Weak Pass' },
    });
    expect(weak.status).toBe(400);

    const missingAge = await request(app, '/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'noage@example.com',
        password: 'Password123!',
        name: 'No Age Gate',
        acceptedTerms: true,
      },
    });
    expect(missingAge.status).toBe(403);
    expect(missingAge.body.error.code).toBe('COPPA_AGE_RESTRICTED');

    const under13 = await request(app, '/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'kid@example.com',
        password: 'Password123!',
        name: 'Young User',
        isAtLeast13: false,
        acceptedTerms: true,
      },
    });
    expect(under13.status).toBe(403);
    expect(under13.body.error.code).toBe('COPPA_AGE_RESTRICTED');

    const noTerms = await request(app, '/api/v1/auth/register', {
      method: 'POST',
      body: {
        email: 'noterms@example.com',
        password: 'Password123!',
        name: 'No Terms',
        isAtLeast13: true,
        acceptedTerms: false,
      },
    });
    expect(noTerms.status).toBe(400);
    expect(noTerms.body.error.code).toBe('TERMS_NOT_ACCEPTED');
  });

  it('sanitizes XSS script payloads in user and habit inputs', async () => {
    const { app } = await createTestApp();
    const session = await registerTestUser(app, {
      email: 'xss@example.com',
      name: 'Ada <script>alert(1)</script>Lovelace',
    });
    expect(session.user.name).toBe('Ada Lovelace');

    const habit = await createTestHabit(app, session.token, {
      name: '<img src=x onerror=alert(1)>Morning Walk',
      description: '<script>evil()</script>Walk 20 minutes',
    });
    expect(habit.name).toBe('Morning Walk');
    expect(habit.description).toBe('Walk 20 minutes');
  });

  it('exports personal data (JSON & CSV) and permanently deletes all records on account deletion', async () => {
    const { app, db } = await createTestApp();
    const session = await registerTestUser(app, {
      email: 'gdpr@example.com',
      password: 'Password123!',
      name: 'GDPR User',
    });
    await createTestHabit(app, session.token, { name: 'Read 10 pages' });

    const jsonExport = await app.request('/api/v1/auth/export?format=json', {
      headers: { Authorization: `Bearer ${session.token}` },
    });
    expect(jsonExport.status).toBe(200);
    expect(jsonExport.headers.get('content-disposition')).toContain('dove-my-data.json');
    const exported = JSON.parse(await jsonExport.text()) as {
      profile: { email: string; passwordHash?: string };
      habits: Array<{ name: string }>;
    };
    expect(exported.profile.email).toBe('gdpr@example.com');
    expect(exported.profile.passwordHash).toBeUndefined();
    expect(exported.habits.some((h) => h.name === 'Read 10 pages')).toBe(true);

    const csvExport = await app.request('/api/v1/auth/export?format=csv', {
      headers: { Authorization: `Bearer ${session.token}` },
    });
    expect(csvExport.status).toBe(200);
    expect(await csvExport.text()).toContain('Read 10 pages');

    const del = await request(app, '/api/v1/auth/delete-account', {
      method: 'POST',
      token: session.token,
      body: { password: 'Password123!' },
    });
    expect(del.status).toBe(204);

    // Confirm records are permanently wiped
    const remainingUsers = await db.select().from(users).where(eq(users.id, session.user.id));
    const remainingHabits = await db
      .select()
      .from(habits)
      .where(eq(habits.userId, session.user.id));
    expect(remainingUsers).toHaveLength(0);
    expect(remainingHabits).toHaveLength(0);

    const meAfterDelete = await request(app, '/api/v1/auth/me', { token: session.token });
    expect(meAfterDelete.status).toBe(401);
  });

  it('logs automated email confirmations on password, email, and billing changes + PCI rejection', async () => {
    const { app, db } = await createTestApp();
    const session = await registerTestUser(app, {
      email: 'notify@example.com',
      password: 'Password123!',
    });

    // Reject raw credit card numbers (PCI compliance)
    const rawCard = await request(app, '/api/v1/subscriptions/checkout', {
      method: 'POST',
      token: session.token,
      body: { tier: 'plus', billingCycle: 'monthly', cardNumber: '4242424242424242' },
    });
    expect(rawCard.status).toBe(400);
    expect(rawCard.body.error.code).toBe('PCI_COMPLIANCE_ERROR');

    // Sandbox checkout upgrade + one-click cancel
    const checkout = await request(app, '/api/v1/subscriptions/checkout', {
      method: 'POST',
      token: session.token,
      body: { tier: 'plus', billingCycle: 'annual' },
    });
    expect(checkout.status).toBe(200);
    expect(checkout.body.currentTier).toBe('plus');

    const cancel = await request(app, '/api/v1/subscriptions/cancel', {
      method: 'POST',
      token: session.token,
    });
    expect(cancel.status).toBe(200);
    expect(cancel.body.currentTier).toBe('plus');
    expect(cancel.body.user.subscriptionCancelAtPeriodEnd).toBe(true);

    // Change email + change password
    const changeEmail = await request(app, '/api/v1/auth/change-email', {
      method: 'POST',
      token: session.token,
      body: { newEmail: 'notify-new@example.com', currentPassword: 'Password123!' },
    });
    expect(changeEmail.status).toBe(200);
    expect(changeEmail.body.user.email).toBe('notify-new@example.com');

    const changePass = await request(app, '/api/v1/auth/change-password', {
      method: 'POST',
      token: session.token,
      body: { currentPassword: 'Password123!', newPassword: 'NewStrongPass9!' },
    });
    expect(changePass.status).toBe(204);

    const logs = await db
      .select()
      .from(auditEmailLog)
      .where(eq(auditEmailLog.userId, session.user.id));
    const events = logs.map((l) => l.eventType);
    expect(events).toEqual(
      expect.arrayContaining([
        'billing_updated',
        'subscription_cancelled',
        'email_changed',
        'password_changed',
      ]),
    );
  });

  it('supports content reporting, user blocking, and DMCA takedown submission', async () => {
    const { app } = await createTestApp();
    const session = await registerTestUser(app, { email: 'safety@example.com' });

    const report = await request(app, '/api/v1/safety/report', {
      method: 'POST',
      token: session.token,
      body: {
        targetType: 'persona_post',
        targetId: 'persona-42',
        reportedUserId: 'persona-42',
        reason: 'harassment',
        details: 'Abusive comment <script>alert(1)</script>',
      },
    });
    expect(report.status).toBe(201);
    expect(report.body.report.details).toBe('Abusive comment');

    const block = await request(app, '/api/v1/safety/block', {
      method: 'POST',
      token: session.token,
      body: { blockedTargetId: 'persona-42', blockedLabel: 'Persona 42', reason: 'Harassment' },
    });
    expect(block.status).toBe(201);

    const blocks = await request(app, '/api/v1/safety/blocks', { token: session.token });
    expect(blocks.status).toBe(200);
    expect(blocks.body.blocks).toHaveLength(1);

    const unblock = await request(app, '/api/v1/safety/block/persona-42', {
      method: 'DELETE',
      token: session.token,
    });
    expect(unblock.status).toBe(204);

    const dmca = await request(app, '/api/v1/safety/dmca', {
      method: 'POST',
      body: {
        claimantName: 'Jane Copyright',
        claimantEmail: 'jane@rights.org',
        workDescription: 'Original fitness illustration series published 2025.',
        infringingLocation: 'https://mirodove.app/workouts/example',
        goodFaithStatement: true,
        accuracyStatement: true,
        signature: 'Jane Copyright',
      },
    });
    expect(dmca.status).toBe(201);
    expect(dmca.body.status).toBe('received');

    // CAN-SPAM / RFC 8058 one-click unsubscribe
    const { signUnsubscribeToken } = await import('../src/lib/tokens.js');
    const unsubToken = signUnsubscribeToken('gdpr@example.com');
    const unsubPost = await request(
      app,
      `/api/v1/auth/unsubscribe?token=${encodeURIComponent(unsubToken)}`,
      {
        method: 'POST',
      },
    );
    expect(unsubPost.status).toBe(200);
    expect(unsubPost.body).toEqual({ unsubscribed: true, email: 'gdpr@example.com' });

    const unsubGet = await app.request(
      `/api/v1/auth/unsubscribe?token=${encodeURIComponent(unsubToken)}`,
    );
    expect(unsubGet.status).toBe(200);
    expect(await unsubGet.text()).toContain('unsubscribed');
  });
});
