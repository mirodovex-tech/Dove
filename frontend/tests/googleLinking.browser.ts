import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const errors: string[] = [];
const results: unknown[] = [];
for (const width of [390, 1280]) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  page.on('pageerror', (err) => errors.push(err.message));
  await page.addInitScript(() => {
    localStorage.setItem('dove.token', 'existing-session-test');
    localStorage.setItem('dove.questions.v1', '1');
    localStorage.setItem('dove.welcome.v2', '1');
  });
  let linked = false;
  let conflict = false;
  let pendingExpired = false;
  let completions = 0;
  let cancellations = 0;
  let passwordConfirmed = false;
  let googleVisited = false;
  await page.route('https://accounts.google.com/**', (route) => {
    googleVisited = true;
    return route.fulfill({
      contentType: 'text/html',
      body: '<h1>Mock Google account selection</h1>',
    });
  });
  await page.route('**/api/v1/**', (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.includes('/google/link/'))
      assert.equal(req.headers().authorization, 'Bearer existing-session-test');
    if (path.endsWith('/auth/me'))
      return route.fulfill({
        json: {
          user: {
            id: 'existing-user',
            name: 'Existing User',
            email: 'dove-owner@example.com',
            timezone: 'UTC',
            subscriptionTier: 'free',
          },
        },
      });
    if (path.endsWith('/link/status'))
      return route.fulfill({ json: { linked, canLink: !linked, passwordRequired: true } });
    if (path.endsWith('/link/start')) {
      const body = req.postDataJSON();
      if (body.password === 'wrong')
        return route.fulfill({
          status: 401,
          json: { error: { message: 'Your current Dove password is incorrect.' } },
        });
      assert.equal(body.password, 'browser-test-password');
      passwordConfirmed = true;
      return route.fulfill({
        json: { authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?mock=1' },
      });
    }
    if (path.endsWith('/link/pending'))
      return pendingExpired
        ? route.fulfill({
            status: 401,
            json: { error: { message: 'Google linking expired. Start again in Settings.' } },
          })
        : route.fulfill({
            json: {
              googleEmail: 'selected-google@example.com',
              accountEmail: 'dove-owner@example.com',
            },
          });
    if (path.endsWith('/link/cancel')) {
      cancellations++;
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith('/link/complete')) {
      completions++;
      assert.deepEqual(req.postDataJSON(), { confirmed: true });
      if (conflict)
        return route.fulfill({
          status: 409,
          json: {
            error: {
              message:
                'This Google account is already linked to another Dove account. No accounts were merged.',
            },
          },
        });
      linked = true;
      return route.fulfill({ json: { linked: true } });
    }
    if (path.endsWith('/memory'))
      return route.fulfill({ json: { enabled: false, limit: 30, memories: [] } });
    return route.fulfill({ json: {} });
  });
  await page.goto('http://127.0.0.1:5173/settings');
  const startButton = page.getByRole('button', { name: 'Link Google account', exact: true });
  await startButton.waitFor();
  assert.equal(await startButton.isDisabled(), true);
  await page.getByLabel('Confirm your current Dove password', { exact: true }).fill('wrong');
  await startButton.click();
  await page.getByRole('alert').filter({ hasText: 'password is incorrect' }).waitFor();
  assert.equal(googleVisited, false);
  await page
    .getByLabel('Confirm your current Dove password', { exact: true })
    .fill('browser-test-password');
  await startButton.click();
  await page.getByRole('heading', { name: 'Mock Google account selection' }).waitFor();
  assert.equal(passwordConfirmed, true);
  await page.goto('http://127.0.0.1:5173/settings?google_link=review');
  const review = page.getByRole('group', { name: 'Confirm Google account link' });
  await review.waitFor();
  assert.ok((await review.innerText()).includes('selected-google@example.com'));
  assert.ok((await review.innerText()).includes('dove-owner@example.com'));
  assert.equal(completions, 0, 'Returning from Google must not silently link the account');
  await page.getByRole('button', { name: 'Cancel linking', exact: true }).click();
  await startButton.waitFor();
  assert.equal(cancellations, 1);
  assert.equal(completions, 0);
  await page.goto('http://127.0.0.1:5173/settings?google_link=review');
  const confirm = page.getByRole('button', { name: 'Confirm Google link', exact: true });
  await confirm.waitFor();
  const box = await confirm.boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  if (width === 390)
    await page.screenshot({
      path: '/home/user/dove-check/google-linking-mobile-review.png',
      fullPage: true,
    });
  await confirm.click();
  await page.getByRole('status').filter({ hasText: 'Google linked successfully' }).waitFor();
  assert.equal(completions, 1);
  assert.equal(
    await page.getByRole('button', { name: 'Link Google account', exact: true }).count(),
    0,
  );
  assert.equal(
    await page.evaluate(() => localStorage.getItem('dove.token')),
    'existing-session-test',
  );
  await page.reload();
  await page.getByRole('status').filter({ hasText: 'Google linked successfully' }).waitFor();
  linked = false;
  conflict = true;
  await page.goto('http://127.0.0.1:5173/settings?google_link=review');
  await page.getByRole('button', { name: 'Confirm Google link', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'already linked to another' }).waitFor();
  assert.equal(linked, false);
  assert.equal(await page.getByRole('status').filter({ hasText: 'successfully' }).count(), 0);
  await page.goto('http://127.0.0.1:5173/settings?google_link_error=cancelled');
  await page.getByRole('alert').filter({ hasText: 'Nothing was linked' }).waitFor();
  pendingExpired = true;
  await page.goto('http://127.0.0.1:5173/settings?google_link=review');
  await page.getByRole('alert').filter({ hasText: 'Google linking expired' }).waitFor();
  await page.getByRole('button', { name: 'Cancel and start again', exact: true }).click();
  await startButton.waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
  );
  results.push({
    width,
    passwordReconfirmation: true,
    explicitAccountReview: true,
    cancellation: true,
    successfulLink: true,
    originalSessionPreserved: true,
    conflictAndExpiryVisible: true,
    noHorizontalOverflow: true,
  });
  await context.close();
}
assert.deepEqual(errors, []);
await writeFile(
  '/home/user/dove-check/google-linking-browser-report.json',
  JSON.stringify({ results, errors, mockedGoogleAndApi: true }, null, 2),
);
console.log(JSON.stringify({ results, errors, mockedGoogleAndApi: true }, null, 2));
await browser.close();
