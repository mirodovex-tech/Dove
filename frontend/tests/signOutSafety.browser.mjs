import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
process.env.NODE_ENV = 'test';
const { createTestApp, registerTestUser, request } = await import('../../backend/tests/helpers.ts');
const { app, db } = await createTestApp();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const results = [],
  errors = [];
try {
  for (const width of [390, 1280]) {
    const session = await registerTestUser(app, { email: `logout-${width}@example.invalid` });
    const context = await browser.newContext({ viewport: { width, height: 900 } }),
      page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await context.addCookies([
      {
        name: 'dove_access_token',
        value: session.token,
        domain: '127.0.0.1',
        path: '/',
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
    await page.addInitScript((token) => {
      localStorage.setItem('dove.token', token);
      localStorage.setItem('dove.questions.v1', '1');
      localStorage.setItem('dove.welcome.v2', '1');
      localStorage.setItem('dove.idle-thoughts', 'off');
    }, session.token);
    let fail = true,
      posts = 0,
      release;
    const gate = new Promise((resolve) => (release = resolve));
    await page.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== 'http://127.0.0.1:5173') return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (req.method() !== 'GET') {
        assert.equal(url.pathname, '/api/v1/auth/logout-current');
        posts++;
        if (fail)
          return route.fulfill({
            status: 503,
            json: { error: { message: 'Synthetic server unavailable' } },
          });
        await gate;
      }
      const res = await app.request('http://local.test' + url.pathname + url.search, {
        method: req.method(),
        headers: req.headers(),
        ...(req.postData() ? { body: req.postData() } : {}),
      });
      const headers = { 'content-type': res.headers.get('content-type') ?? 'application/json' };
      if (res.headers.has('set-cookie')) headers['set-cookie'] = res.headers.get('set-cookie');
      await route.fulfill({ status: res.status, headers, body: await res.text() });
    });
    await page.goto('http://127.0.0.1:5173/today');
    if (width === 390) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    const button = page.getByRole('button', { name: 'Sign out', exact: true });
    await button.click();
    await page.getByRole('alert').filter({ hasText: 'You are still signed in' }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('dove.token')), session.token);
    assert.equal(posts, 1);
    fail = false;
    await button.click();
    await page.waitForFunction(
      () => document.querySelector('[aria-label="Sign out"]')?.disabled === true,
    );
    await button.evaluate((el) => el.click());
    assert.equal(posts, 2, 'No duplicate sign-out writes');
    release();
    await page.waitForURL('http://127.0.0.1:5173/');
    assert.equal(await page.evaluate(() => localStorage.getItem('dove.token')), null);
    assert.equal(
      (await context.cookies()).some((c) => c.name === 'dove_access_token'),
      false,
    );
    assert.equal((await request(app, '/api/v1/auth/me', { token: session.token })).status, 401);
    results.push({
      width,
      serverFailureVisible: true,
      duplicateWriteBlocked: true,
      authCookieCleared: true,
      oldTokenRejected: true,
    });
    await context.close();
  }
} finally {
  await browser.close();
  await db.close();
}
assert.deepEqual(errors, []);
await writeFile(
  '/home/user/audit-signout-browser.json',
  JSON.stringify({ results, errors, liveProviderCalls: 0 }, null, 2),
);
console.log('PASS sign-out failure/retry/double-click/cookie invalidation at two widths');
