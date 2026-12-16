import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const results: unknown[] = [],
  errors: string[] = [];
for (const width of [390, 1280]) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('dove.welcome.v2', '1');
  });
  let requests = 0,
    resets = 0,
    expired = false;
  const resetToken = 'test-recovery-token-only-not-real-1234';
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    assert.ok(!url.search.includes(resetToken), 'No API query credential');
    if (url.pathname.endsWith('/auth/forgot-password')) {
      assert.equal(req.headers().authorization, undefined);
      assert.deepEqual(req.postDataJSON(), { email: 'recovery@example.com' });
      requests++;
      return route.fulfill({ json: { requested: true, expiresInMinutes: 30 } });
    }
    if (url.pathname.endsWith('/auth/reset-password')) {
      assert.equal(req.headers().authorization, undefined);
      assert.deepEqual(req.postDataJSON(), {
        token: resetToken,
        newPassword: 'RecoveredPassword123!',
      });
      resets++;
      return expired
        ? route.fulfill({
            status: 400,
            json: {
              error: {
                message: 'Reset link is invalid or expired (links expire after 30 minutes).',
              },
            },
          })
        : route.fulfill({ status: 204 });
    }
    if (url.pathname.endsWith('/auth/me'))
      return route.fulfill({
        json: {
          user: {
            id: 'owner',
            name: 'Owner',
            email: 'recovery@example.com',
            subscriptionTier: 'free',
          },
        },
      });
    return route.fulfill({ json: {} });
  });
  await page.goto('http://127.0.0.1:5173/login');
  await page.getByRole('link', { name: 'Forgot password?', exact: true }).click();
  await page.getByLabel('Dove account email', { exact: true }).fill('recovery@example.com');
  await page.getByRole('button', { name: 'Send recovery email', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'If an account exists' }).waitFor();
  assert.equal(requests, 1);
  await page.getByRole('button', { name: 'Request another link', exact: true }).click();
  await page.getByLabel('Dove account email', { exact: true }).waitFor();
  await page.goto('http://127.0.0.1:5173/reset-password');
  await page.getByRole('alert').filter({ hasText: 'missing or invalid' }).waitFor();
  assert.equal(resets, 0);
  await page.evaluate(() => localStorage.setItem('dove.token', 'old-session-token'));
  await page.goto('http://127.0.0.1:5173/reset-password#token=' + resetToken);
  await page.getByLabel('New password', { exact: true }).waitFor();
  assert.equal(new URL(page.url()).hash, '', 'Fragment credential scrubbed');
  await page.getByLabel('New password', { exact: true }).fill('abcdefgh');
  await page.getByLabel('Confirm new password', { exact: true }).fill('abcdefgh');
  await page.getByRole('button', { name: 'Reset password', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'uppercase' }).waitFor();
  assert.equal(resets, 0);
  await page.getByLabel('New password', { exact: true }).fill('RecoveredPassword123!');
  await page.getByLabel('Confirm new password', { exact: true }).fill('DifferentPassword123!');
  await page.getByRole('button', { name: 'Reset password', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'do not match' }).waitFor();
  assert.equal(resets, 0);
  await page.getByLabel('Confirm new password', { exact: true }).fill('RecoveredPassword123!');
  if (width === 390)
    await page.screenshot({
      path: '/home/user/dove-check/password-recovery-mobile.png',
      fullPage: true,
    });
  expired = true;
  await page.getByRole('button', { name: 'Reset password', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'expired' }).waitFor();
  assert.equal(resets, 1);
  expired = false;
  await page.getByRole('button', { name: 'Reset password', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Your password has been reset' }).waitFor();
  assert.equal(resets, 2);
  assert.equal(await page.evaluate(() => localStorage.getItem('dove.token')), null);
  assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes(resetToken));
  await page.getByRole('link', { name: 'Back to sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
  await page.goto('http://127.0.0.1:5173/?resetToken=' + resetToken);
  await page.getByLabel('New password', { exact: true }).waitFor();
  assert.equal(new URL(page.url()).pathname, '/reset-password');
  assert.equal(new URL(page.url()).search, '');
  assert.equal(new URL(page.url()).hash, '');
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'No horizontal overflow',
  );
  results.push({ width, requests, resets, passed: true });
  await context.close();
}
await browser.close();
assert.deepEqual(errors, []);
await writeFile(
  '/home/user/dove-check/password-recovery-browser-report.json',
  JSON.stringify({ results, errors, apiTransport: 'mocked' }, null, 2),
);
console.log(JSON.stringify({ results, errors }));
