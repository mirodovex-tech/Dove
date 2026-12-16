import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const errors: string[] = [],
  results: unknown[] = [];
for (const width of [390, 1280]) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('dove.token', 'existing-test-session');
    localStorage.setItem('dove.questions.v1', '1');
    localStorage.setItem('dove.welcome.v2', '1');
  });
  let failStatus = false,
    connected = false,
    enabled = true,
    completed = 0,
    approvals = 0,
    cancellations = 0,
    uncertain = false;
  let actions: any[] = [];
  const action = (kind = 'send_email') => ({
    id: 'review-action',
    provider: kind === 'send_email' ? 'gmail' : 'google_calendar',
    connectionEmail: 'connected-google@example.com',
    expiresAt: new Date(Date.now() + 900_000).toISOString(),
    payload:
      kind === 'send_email'
        ? {
            kind,
            to: ['recipient@example.com'],
            subject: 'Reviewed message',
            body: 'Exact email body.\n<script>This is text, not HTML</script>',
          }
        : {
            kind,
            title: 'Focus session',
            description: 'A quiet hour',
            start: '2026-12-20T10:00:00+02:00',
            end: '2026-12-20T11:00:00+02:00',
          },
  });
  await page.route('https://accounts.google.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Mock service consent</h1>' }),
  );
  await page.route('**/api/v1/**', (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path.includes('/connectors/'))
      assert.equal(req.headers().authorization, 'Bearer existing-test-session');
    if (path.endsWith('/auth/me'))
      return route.fulfill({
        json: {
          user: {
            id: 'owner',
            name: 'Dove User',
            email: 'dove-owner@example.com',
            timezone: 'Africa/Lusaka',
            subscriptionTier: 'free',
          },
        },
      });
    if (path.endsWith('/link/status'))
      return route.fulfill({ json: { linked: false, canLink: true, passwordRequired: true } });
    if (failStatus && path.endsWith('/connectors/status'))
      return route.fulfill({
        status: 503,
        json: { error: { message: 'Synthetic status check unavailable' } },
      });
    if (path.endsWith('/connectors/status'))
      return route.fulfill({
        json: {
          connectors: [
            {
              provider: 'gmail',
              enabled,
              status: connected ? 'connected' : 'disconnected',
              email: connected ? 'connected-google@example.com' : undefined,
              description: 'Read email and prepare reviewed sends.',
            },
            {
              provider: 'google_drive',
              enabled: false,
              status: 'disconnected',
              description: 'Only files created or already shared with Dove, not whole Drive.',
            },
            {
              provider: 'google_calendar',
              enabled,
              status: 'disconnected',
              description: 'Primary calendar only.',
            },
          ],
        },
      });
    if (path.endsWith('/gmail/start'))
      return route.fulfill({
        json: { authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?mock=1' },
      });
    if (path.endsWith('/connectors/pending'))
      return route.fulfill({
        json: {
          provider: 'gmail',
          accountEmail: 'dove-owner@example.com',
          googleEmail: 'connected-google@example.com',
          scopes: ['gmail.readonly', 'gmail.send'],
        },
      });
    if (path.endsWith('/connectors/complete')) {
      completed++;
      connected = true;
      assert.deepEqual(req.postDataJSON(), { confirmed: true });
      return route.fulfill({ json: { connected: true, provider: 'gmail' } });
    }
    if (path.endsWith('/connectors/cancel')) return route.fulfill({ json: { cancelled: true } });
    if (path.endsWith('/gmail/disconnect')) {
      connected = false;
      return route.fulfill({ json: { disconnected: true, localOnly: true } });
    }
    if (path.endsWith('/connectors/actions')) return route.fulfill({ json: { actions } });
    if (path.endsWith('/review-action/approve')) {
      approvals++;
      assert.deepEqual(req.postDataJSON(), { confirmed: true });
      actions = [];
      return uncertain
        ? route.fulfill({
            status: 502,
            json: {
              error: {
                message:
                  'The outcome could not be confirmed. Check Gmail before preparing another action. Dove will not retry this action.',
              },
            },
          })
        : route.fulfill({ json: { status: 'completed', id: 'provider-id' } });
    }
    if (path.endsWith('/review-action/cancel')) {
      cancellations++;
      actions = [];
      return route.fulfill({ json: { cancelled: true } });
    }
    if (path.endsWith('/memory'))
      return route.fulfill({ json: { enabled: false, limit: 30, memories: [] } });
    return route.fulfill({ json: {} });
  });
  await page.goto('http://127.0.0.1:5173/settings#connected-apps');
  await page.getByRole('heading', { name: 'Connected apps', exact: true }).waitFor();
  assert.equal(
    await page.getByRole('button', { name: 'Connect Google Drive', exact: true }).isDisabled(),
    true,
  );
  await page.getByRole('button', { name: 'Connect Gmail', exact: true }).click();
  await page.getByRole('heading', { name: 'Mock service consent' }).waitFor();
  await page.goto('http://127.0.0.1:5173/settings?connector=review');
  const review = page.getByTestId('connector-review');
  await review.waitFor();
  assert.ok((await review.innerText()).includes('dove-owner@example.com'));
  assert.ok((await review.innerText()).includes('connected-google@example.com'));
  assert.equal(completed, 0);
  await page.getByRole('button', { name: 'Confirm connection', exact: true }).click();
  await page
    .getByText('Service connected. Your Dove sign-in is unchanged.', { exact: true })
    .waitFor();
  assert.equal(completed, 1);
  assert.equal(
    await page.evaluate(() => localStorage.getItem('dove.token')),
    'existing-test-session',
  );
  actions = [action()];
  await page.reload();
  const reviewAction = page.getByRole('button', {
    name: 'Review Email: Reviewed message',
    exact: true,
  });
  await reviewAction.waitFor();
  assert.equal(
    await page.getByRole('button', { name: 'Confirm and send email', exact: true }).count(),
    0,
  );
  await reviewAction.click();
  const details = page.getByTestId('connector-action-details');
  await details.waitFor();
  assert.ok((await details.innerText()).includes('recipient@example.com'));
  assert.ok((await details.innerText()).includes('connected-google@example.com'));
  assert.ok((await details.innerText()).includes('<script>This is text, not HTML</script>'));
  assert.equal(approvals, 0, 'Opening review must not send');
  const confirm = page.getByRole('button', { name: 'Confirm and send email', exact: true });
  await confirm.scrollIntoViewIfNeeded();
  const box = await confirm.boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  if (width === 390)
    await page.screenshot({
      path: '/home/user/dove-check/connectors-mobile-review.png',
      fullPage: true,
    });
  await confirm.click();
  await page.getByText('Google confirmed the action completed.', { exact: true }).waitFor();
  assert.equal(approvals, 1);
  actions = [action()];
  await page.reload();
  await page.getByRole('button', { name: 'Review Email: Reviewed message', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel action', exact: true }).click();
  await page.getByText('Action cancelled. Nothing sent or created.', { exact: true }).waitFor();
  assert.equal(cancellations, 1);
  assert.equal(approvals, 1);
  actions = [action('create_event')];
  await page.reload();
  await page.getByRole('button', { name: 'Review Calendar: Focus session', exact: true }).click();
  await page
    .getByText('Primary calendar only. No guests will be invited.', { exact: true })
    .waitFor();
  assert.equal(approvals, 1);
  uncertain = true;
  actions = [action()];
  await page.reload();
  await page.getByRole('button', { name: 'Review Email: Reviewed message', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm and send email', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Dove will not retry' }).waitFor();
  assert.equal(approvals, 2);
  await page.getByRole('button', { name: 'Disconnect Gmail', exact: true }).click();
  await page.getByText('Disconnected in Dove.', { exact: false }).waitFor();
  enabled = false;
  await page.reload();
  assert.equal(
    await page.getByRole('button', { name: 'Connect Gmail', exact: true }).isDisabled(),
    true,
  );
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'No mobile overflow',
  );
  failStatus = true;
  await page.reload();
  await page.getByRole('alert').filter({ hasText: 'Synthetic status check unavailable' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Connect Gmail', exact: true }).count(), 0);
  failStatus = false;
  enabled = true;
  await page.getByRole('button', { name: 'Retry connections', exact: true }).click();
  await page.getByRole('button', { name: 'Connect Gmail', exact: true }).waitFor();
  assert.equal(
    await page.getByRole('button', { name: 'Connect Gmail', exact: true }).isEnabled(),
    true,
  );
  assert.equal(
    new URL(page.url()).hash,
    '#connected-apps',
    'Successful connection/disconnect and retry must retain the correct tab',
  );
  results.push({ width, completed, approvals, cancellations, passed: true });
  await context.close();
}
await browser.close();
assert.deepEqual(errors, []);
await writeFile(
  '/home/user/dove-check/connectors-browser-report.json',
  JSON.stringify({ results, errors, transport: 'mocked Google/API' }, null, 2),
);
console.log(JSON.stringify({ results, errors }));
