import { beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, request, type TestApp } from './helpers.js';

describe('system routes', () => {
  let app: TestApp;

  beforeEach(async () => {
    ({ app } = await createTestApp());
  });

  it('reports its health', async () => {
    const result = await request(app, '/health');

    expect(result.status).toBe(200);
    expect(result.body.status).toBe('ok');
  });

  it('points to the docs from the root', async () => {
    const result = await request(app, '/');

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ docs: '/docs', openapi: '/openapi.json' });
  });

  it('sends browsers from the root to the docs', async () => {
    const response = await app.request('/', { headers: { Accept: 'text/html' } });

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/docs');
  });

  it('serves an OpenAPI document that covers every route', async () => {
    const result = await request(app, '/openapi.json');

    expect(result.status).toBe(200);
    expect(result.body.openapi).toBe('3.0.0');
    expect(Object.keys(result.body.paths).sort()).toEqual([
      '/',
      '/api/v1/ai/chat',
      '/api/v1/ai/customer-test',
      '/api/v1/ai/customer-test/interview',
      '/api/v1/ai/fleet',
      '/api/v1/ai/habits/from-checklist',
      '/api/v1/ai/habits/from-text',
      '/api/v1/ai/habits/suggestions',
      '/api/v1/ai/status',
      '/api/v1/ai/usage',
      '/api/v1/auth/change-email',
      '/api/v1/auth/change-password',
      '/api/v1/auth/delete-account',
      '/api/v1/auth/export',
      '/api/v1/auth/forgot-password',
      '/api/v1/auth/login',
      '/api/v1/auth/logout',
      '/api/v1/auth/logout-current',
      '/api/v1/auth/me',
      '/api/v1/auth/refresh',
      '/api/v1/auth/register',
      '/api/v1/auth/reset-password',
      '/api/v1/calendar/busy',
      '/api/v1/calendar/busy/{blockId}',
      '/api/v1/calendar/sync-ics',
      '/api/v1/day-plans',
      '/api/v1/day-plans/requests/{requestId}',
      '/api/v1/day-plans/{planId}/tasks/{taskId}',
      '/api/v1/habits',
      '/api/v1/habits/{habitId}',
      '/api/v1/habits/{habitId}/checkins',
      '/api/v1/habits/{habitId}/checkins/{date}',
      '/api/v1/memory',
      '/api/v1/memory/consent',
      '/api/v1/memory/{id}',
      '/api/v1/onboarding',
      '/api/v1/onboarding/analyze-dream',
      '/api/v1/safety/block',
      '/api/v1/safety/block/{targetId}',
      '/api/v1/safety/blocks',
      '/api/v1/safety/dmca',
      '/api/v1/safety/report',
      '/api/v1/safety/reports',
      '/api/v1/subscriptions',
      '/api/v1/subscriptions/cancel',
      '/api/v1/subscriptions/checkout',
      '/api/v1/subscriptions/gateways',
      '/api/v1/subscriptions/invoices',
      '/api/v1/subscriptions/plans',
      '/api/v1/subscriptions/portal',
      '/api/v1/subscriptions/resume',
      '/api/v1/subscriptions/select',
      '/api/v1/subscriptions/verify',
      '/api/v1/system/aws',
      '/api/v1/today',
      '/api/v1/today/reschedule',
      '/api/v1/tokens/leaderboard',
      '/api/v1/tokens/profile',
      '/api/v1/tokens/redeem',
      '/api/v1/tokens/referral/claim',
      '/api/v1/tokens/store',
      '/api/v1/tokens/wallet',
      '/api/v1/voice/speak',
      '/api/v1/voice/status',
      '/api/v1/voice/stream',
      '/api/v1/voice/transcribe',
      '/api/v1/voice/transcribe/status',
      '/api/v1/workouts/complete',
      '/api/v1/workouts/draft',
      '/api/v1/workouts/guides',
      '/api/v1/workouts/library',
      '/api/v1/workouts/plan',
      '/health',
    ]);
    expect(result.body.components.securitySchemes.bearerAuth.scheme).toBe('bearer');
  });

  it('serves the docs page and its assets from the app itself', async () => {
    const page = await app.request('/docs');
    expect(page.status).toBe(200);
    expect(page.headers.get('content-type')).toContain('text/html');
    expect(await page.text()).toContain('/openapi.json');

    const stylesheet = await app.request('/docs/assets/swagger-ui.css');
    expect(stylesheet.status).toBe(200);
    expect(stylesheet.headers.get('content-type')).toContain('text/css');

    // Only the listed files are served.
    const notAllowed = await app.request('/docs/assets/package.json');
    expect(notAllowed.status).toBe(404);
  });

  it('answers unknown routes with a JSON 404', async () => {
    const result = await request(app, '/api/v1/does-not-exist');

    expect(result.status).toBe(404);
    expect(result.body.error.code).toBe('NOT_FOUND');
  });

  it('sends a request id back on every response', async () => {
    const result = await request(app, '/health');

    expect(result.headers.get('x-request-id')).toBeTruthy();
  });
});
