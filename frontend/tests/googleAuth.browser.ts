import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const errors: string[] = [];
const results: unknown[] = [];
for (const width of [390, 1280]) {
  const context = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('dove.welcome.v2', '1');
    localStorage.setItem('dove.questions.v1', '1');
  });
  let requiresSignup = true;
  let failure = false;
  let completed: unknown = null;
  const user = {
    id: 'google-user',
    name: 'Google User',
    email: 'google@example.com',
    timezone: 'UTC',
  };
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/google/start'))
      return route.fulfill({
        contentType: 'text/html',
        body: '<h1>Google authorization redirect reached</h1>',
      });
    if (path.endsWith('/google/pending')) return route.fulfill({ json: { requiresSignup } });
    if (path.endsWith('/google/complete')) {
      completed = route.request().postDataJSON();
      return failure
        ? route.fulfill({
            status: 409,
            json: {
              error: {
                message:
                  'An account with this email already exists. Sign in with your original method.',
              },
            },
          })
        : route.fulfill({ json: { user, accessToken: 'native-google-session-token' } });
    }
    if (path.endsWith('/auth/me')) return route.fulfill({ json: { user } });
    if (path.endsWith('/today'))
      return route.fulfill({
        json: {
          date: '2026-12-03',
          timezone: 'UTC',
          habits: [],
          summary: { total: 0, completed: 0, remaining: 0 },
        },
      });
    return route.fulfill({ json: {} });
  });
  await page.goto('http://127.0.0.1:5173/login?google_error=cancelled');
  await page.getByRole('alert').filter({ hasText: 'cancelled' }).waitFor();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('heading', { name: 'Google authorization redirect reached' }).waitFor();
  await page.goto('http://127.0.0.1:5173/auth/google/complete');
  const create = page.getByRole('button', { name: 'Create my Dove account' });
  await create.waitFor();
  assert.equal(await create.isDisabled(), true);
  await page.getByRole('checkbox').nth(0).check();
  assert.equal(await create.isDisabled(), true);
  await page.getByRole('checkbox').nth(1).check();
  assert.equal(await create.isEnabled(), true);
  const box = await create.boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  await create.click();
  await page.waitForURL('**/today');
  assert.deepEqual(completed, { isAtLeast13: true, acceptedTerms: true });
  assert.equal(
    await page.evaluate(() => localStorage.getItem('dove.token')),
    'native-google-session-token',
  );
  await page.reload();
  await page.getByTestId('floating-dove').waitFor();
  await page.evaluate(() => localStorage.removeItem('dove.token'));
  requiresSignup = false;
  await page.goto('http://127.0.0.1:5173/auth/google/complete');
  await page.getByRole('button', { name: 'Continue to Dove', exact: true }).waitFor();
  assert.equal(await page.getByRole('checkbox').count(), 0);
  await page.getByRole('button', { name: 'Continue to Dove', exact: true }).click();
  await page.waitForURL('**/today');
  await page.evaluate(() => localStorage.removeItem('dove.token'));
  requiresSignup = true;
  failure = true;
  await page.goto('http://127.0.0.1:5173/auth/google/complete');
  await page.getByRole('checkbox').nth(0).check();
  await page.getByRole('checkbox').nth(1).check();
  await page.getByRole('button', { name: 'Create my Dove account' }).click();
  await page.getByRole('alert').filter({ hasText: 'original method' }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('dove.token')), null);
  results.push({
    width,
    redirectButton: true,
    ageTermsGate: true,
    adoptsNativeSession: true,
    survivesReload: true,
    existingGoogleLogin: true,
    conflictVisible: true,
  });
  await context.close();
}
assert.deepEqual(errors, []);
await writeFile(
  '/home/user/dove-check/google-auth-browser-report.json',
  JSON.stringify({ results, errors, mockedGoogleProvider: true }, null, 2),
);
console.log(JSON.stringify({ results, errors, mockedGoogleProvider: true }, null, 2));
await browser.close();
