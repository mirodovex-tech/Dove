import { afterEach, expect, it, vi } from 'vitest';
import { sendPasswordResetEmail } from '../src/integrations/email/resend.js';
import { config } from '../src/config.js';
const originalUrl = config.appPublicUrl;
afterEach(() => {
  vi.unstubAllGlobals();
  config.appPublicUrl = originalUrl;
});
it('builds a same-app fragment recovery link without placing the token in the URL query', async () => {
  config.appPublicUrl = 'https://dove.example';
  const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ id: 'test-message-id' }));
  vi.stubGlobal('fetch', fetchMock);
  const token = 'test-only-recovery-token-not-a-real-credential';
  const result = await sendPasswordResetEmail('owner@example.com', 'Owner <safe>', token, {
    apiKey: 'test-only-email-key',
    fromEmail: 'Dove Security <onboarding@resend.dev>',
  });
  expect(result).toEqual({ sent: true, id: 'test-message-id' });
  const call = fetchMock.mock.calls[0];
  expect(call[0]).toBe('https://api.resend.com/emails');
  const message = JSON.parse(String(call[1]?.body));
  expect(message.text).toContain('https://dove.example/reset-password#token=' + token);
  expect(message.html).toContain('https://dove.example/reset-password#token=' + token);
  expect(message.text).not.toContain('?resetToken=');
  expect(message.text).toContain('30 minutes');
  expect(message.to).toEqual(['owner@example.com']);
});
