import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
process.env.NODE_ENV = 'test';
const { createTestApp, registerTestUser } = await import('../../backend/tests/helpers.ts');
const { users } = await import('../../backend/src/db/schema.ts');
const { eq } = await import('../../backend/node_modules/drizzle-orm/index.js');
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const errors = [],
  results = [];
let db, lastDb;
let providerCalls = 0;
try {
  for (const width of [390, 1280]) {
    const options = {
      enabled: true,
      receiveReady: true,
      appId: '300',
      appSecret: 'synthetic-secret',
      phoneNumberId: '200',
      wabaId: '100',
      accessToken: 'synthetic-token',
      graphVersion: 'v99.0',
      fetchImpl: async (input) => {
        providerCalls++;
        return new Response(
          JSON.stringify(
            input.pathname.endsWith('/debug_token')
              ? {
                  data: {
                    is_valid: true,
                    app_id: '300',
                    scopes: ['whatsapp_business_management'],
                    expires_at: Math.floor(Date.now() / 1000) + 3600,
                  },
                }
              : { data: [{ id: '200' }] },
          ),
        );
      },
    };
    const setup = await createTestApp({ whatsAppTestOptions: options });
    db = setup.db;
    lastDb = db;
    const session = await registerTestUser(setup.app, {
      email: 'whatsapp-connect-ui@example.invalid',
    });
    options.ownerUserId = session.user.id;
    await db.update(users).set({ subscriptionTier: 'mid' }).where(eq(users.id, session.user.id));
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== 'http://127.0.0.1:5173') return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (req.method() !== 'GET')
        assert.ok(
          ['/api/v1/whatsapp/connect', '/api/v1/whatsapp/disconnect'].includes(url.pathname),
        );
      const response = await setup.app.request('http://dove.test' + url.pathname + url.search, {
        method: req.method(),
        headers: req.headers(),
        ...(req.postData() ? { body: req.postData() } : {}),
      });
      await route.fulfill({
        status: response.status,
        contentType: response.headers.get('content-type') ?? 'application/json',
        body: await response.text(),
      });
    });
    await page.addInitScript((token) => {
      localStorage.setItem('dove.token', token);
      localStorage.setItem('dove.questions.v1', '1');
      localStorage.setItem('dove.welcome.v2', '1');
    }, session.token);
    await page.goto('http://127.0.0.1:5173/settings#whatsapp');
    const panel = page.getByTestId('whatsapp-setup');
    const connect = panel.getByRole('button', { name: 'Verify and connect receive-only test' });
    await connect.waitFor();
    assert.equal(await connect.isDisabled(), true);
    assert.equal(await panel.getByTestId('whatsapp-user-id').innerText(), session.user.id);
    await panel.getByRole('checkbox').check();
    assert.equal(await connect.isEnabled(), true);
    await connect.click();
    await panel.getByText('Test connected · receive only', { exact: true }).waitFor();
    assert.ok((await panel.innerText()).includes('No AI processing,') === false); // approval no longer displayed after activation
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    assert.equal(await panel.locator('input[type=password],textarea').count(), 0);
    await panel.getByRole('button', { name: 'Disconnect test and delete stored events' }).click();
    await panel.getByText('Setup required · not connected', { exact: true }).waitFor();
    assert.equal(
      await panel
        .getByRole('button', { name: 'Verify and connect receive-only test' })
        .isDisabled(),
      true,
    );
    results.push({
      width,
      approvalRequired: true,
      connected: true,
      disconnected: true,
      noSecretsInForm: true,
      noOverflow: true,
    });
    await page.close();
  }
} finally {
  await browser.close();
  await lastDb?.close();
}
assert.deepEqual(errors, []);
assert.equal(providerCalls, 4);
await writeFile(
  '/home/user/whatsapp-evidence/connect-browser.json',
  JSON.stringify(
    { results, errors, syntheticProviderChecks: providerCalls, liveProviderCalls: 0 },
    null,
    2,
  ),
);
console.log(
  'PASS: two viewport approval/connect/disconnect flows against real isolated API/database, zero live provider calls',
);
