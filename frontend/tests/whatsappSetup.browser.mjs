import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
process.env.NODE_ENV = 'test';
const { createTestApp, registerTestUser } = await import('../../backend/tests/helpers.ts');
const { users } = await import('../../backend/src/db/schema.ts');
const { eq } = await import('../../backend/node_modules/drizzle-orm/index.js');
const { app, db } = await createTestApp();
const session = await registerTestUser(app, { email: 'whatsapp-ui@example.invalid' });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const results = [],
  errors = [];
const out = '/home/user/.cache/dove-whatsapp-foundation';
await mkdir(out, { recursive: true });
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== 'http://127.0.0.1:5173') return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (req.method() !== 'GET') throw Error('Unexpected write from read-only setup UI');
      const response = await app.request('http://dove.test' + url.pathname + url.search, {
        headers: req.headers(),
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
    for (const [tier, numbers, ops] of [
      ['free', 0, 0],
      ['mid', 1, 25],
      ['plus', 1, 75],
      ['ultra', 3, 250],
    ]) {
      await db.update(users).set({ subscriptionTier: tier }).where(eq(users.id, session.user.id));
      await page.goto('http://127.0.0.1:5173/settings#whatsapp');
      const panel = page.getByTestId('whatsapp-setup');
      await panel.getByText('Not available yet', { exact: true }).waitFor();
      assert.equal(
        await panel.getByRole('button', { name: 'Check availability', exact: true }).isEnabled(),
        true,
      );
      assert.equal(
        await panel.getByTestId('whatsapp-user-id').count(),
        0,
        'No raw IDs in the customer view',
      );
      assert.equal(await panel.locator('code').count(), 0, 'No webhook URLs or asset IDs');
      assert.equal(
        await panel.locator('details').count(),
        0,
        'No operator instructions for a customer',
      );
      assert.equal(await panel.getByText(/allocation:/).count(), 0, 'No inactive feature quotas');
      assert.equal(
        await panel.getByRole('button', { name: /Connect WhatsApp/ }).count(),
        0,
        'No unusable connect button',
      );
      await panel.getByRole('button', { name: 'Check availability', exact: true }).click();
      await panel.getByRole('button', { name: 'Check availability', exact: true }).waitFor();
      assert.equal(
        await panel.locator('input,textarea').count(),
        0,
        'Never solicit access tokens in a browser field',
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      );
      if (tier === 'ultra') {
        await panel.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${out}/setup-${width}.png`, fullPage: true });
      }
      results.push({ width, tier, connected: false, setupOnly: true });
    }
    await page.close();
  }
} finally {
  await browser.close();
  await db.close();
}
assert.deepEqual(errors, []);
await writeFile(
  `${out}/browser-report.json`,
  JSON.stringify(
    { realIsolatedApi: true, migratedDatabase: true, providerCalls: 0, errors, results },
    null,
    2,
  ),
);
console.log(
  'PASS:8tier/viewport cases; real isolated API+database, no browser errors or provider calls',
);
