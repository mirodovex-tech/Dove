import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import {
  createWhatsAppWebhookRoutes,
  validWhatsAppSignature,
} from '../src/routes/whatsapp-webhook.js';
import { createTestApp, request } from './helpers.js';
const verifyToken = 'synthetic-verification-token-for-local-tests-only';
const appSecret = 'synthetic-app-secret-not-a-real-credential';
const options = { verificationEnabled: true, verifyToken, appSecret };
function url(overrides: Record<string, string> = {}) {
  return (
    '/?' +
    new URLSearchParams({
      'hub.mode': 'subscribe',
      'hub.verify_token': verifyToken,
      'hub.challenge': '123456',
      ...overrides,
    })
  );
}
const sign = (body: string) =>
  'sha256=' + createHmac('sha256', appSecret).update(body).digest('hex');
describe('WhatsApp webhook transport groundwork', () => {
  it('is unavailable by default even with correct query', async () => {
    const app = createWhatsAppWebhookRoutes({ ...options, verificationEnabled: false });
    expect((await app.request(url())).status).toBe(503);
  });
  it('requires a nontrivial configured verification token', async () => {
    for (const token of [undefined, '', 'short', ' '.repeat(40)]) {
      const app = createWhatsAppWebhookRoutes({ ...options, verifyToken: token });
      expect((await app.request(url())).status).toBe(503);
    }
  });
  it('returns only the exact text challenge with no caching', async () => {
    const response = await createWhatsAppWebhookRoutes(options).request(url());
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('123456');
    expect(response.headers.get('content-type')).toContain('text/plain');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
  it('rejects missing fields, wrong mode/token, ambiguous and unsafe challenges without echoing secrets', async () => {
    const app = createWhatsAppWebhookRoutes(options);
    const paths = [
      '/',
      url({ 'hub.mode': 'unsubscribe' }),
      url({ 'hub.verify_token': 'wrong' }),
      url({ 'hub.challenge': '' }),
      url({ 'hub.challenge': '<script>' }),
      url({ 'hub.challenge': '1'.repeat(129) }),
      url() + '&hub.mode=subscribe',
      url() + '&hub.verify_token=' + verifyToken,
      url() + '&hub.challenge=456',
    ];
    for (const path of paths) {
      const response = await app.request(path);
      expect(response.status).toBe(403);
      expect(await response.text()).not.toContain(verifyToken);
    }
  });
  it('authenticates exact bytes, not equivalent JSON', () => {
    const bytes = Buffer.from('{"object":"whatsapp_business_account"}');
    expect(validWhatsAppSignature(bytes, sign(bytes.toString()), appSecret)).toBe(true);
    expect(
      validWhatsAppSignature(
        Buffer.from('{ "object":"whatsapp_business_account"}'),
        sign(bytes.toString()),
        appSecret,
      ),
    ).toBe(false);
  });
  it('fails closed on missing/malformed signatures or secrets', () => {
    for (const signature of [
      undefined,
      '',
      'sha1=abc',
      'sha256=abc',
      'sha256=' + 'z'.repeat(64),
      'sha256=' + '0'.repeat(64),
    ])
      expect(validWhatsAppSignature(Buffer.from('{}'), signature, appSecret)).toBe(false);
    expect(validWhatsAppSignature(Buffer.from('{}'), sign('{}'), '')).toBe(false);
  });
  it('rejects unsigned event delivery', async () => {
    const response = await createWhatsAppWebhookRoutes(options).request('/', {
      method: 'POST',
      body: '{}',
    });
    expect(response.status).toBe(401);
  });
  it('never acknowledges and discards a valid event before persistence exists', async () => {
    const response = await createWhatsAppWebhookRoutes(options).request('/', {
      method: 'POST',
      body: '{}',
      headers: { 'x-hub-signature-256': sign('{}') },
    });
    expect(response.status).toBe(503);
    expect(await response.text()).toContain('WHATSAPP_EVENT_INGESTION_NOT_READY');
  });
  it('requires explicit enablement and app secret for deliveries', async () => {
    for (const config of [
      { ...options, verificationEnabled: false },
      { ...options, appSecret: undefined },
    ]) {
      expect(
        (await createWhatsAppWebhookRoutes(config).request('/', { method: 'POST', body: '{}' }))
          .status,
      ).toBe(503);
    }
  });
  it('bounds webhook payload sizes', async () => {
    const body = 'x'.repeat(100 * 1024 + 1);
    const response = await createWhatsAppWebhookRoutes(options).request('/', {
      method: 'POST',
      body,
      headers: { 'content-length': String(body.length), 'x-hub-signature-256': sign(body) },
    });
    expect(response.status).toBe(413);
  });
  it('mounts a public fail-closed webhook without weakening authenticated setup', async () => {
    const { app } = await createTestApp();
    const response = await request(app, '/api/v1/whatsapp/webhook');
    expect(response.status).toBe(503);
    expect((await request(app, '/api/v1/whatsapp/status')).status).toBe(401);
  });
});
