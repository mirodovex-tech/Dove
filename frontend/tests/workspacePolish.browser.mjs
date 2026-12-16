import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
process.env.NODE_ENV = 'test';
const { createTestApp, registerTestUser, createTestHabit, request } = await import(
  '../../backend/tests/helpers.ts'
);
const { users } = await import('../../backend/src/db/schema.ts');
const { eq } = await import('../../backend/node_modules/drizzle-orm/index.js');
const { app, db } = await createTestApp();
const session = await registerTestUser(app, {
  email: 'polish-preview@example.invalid',
  name: 'Alex',
});
await db.update(users).set({ subscriptionTier: 'ultra' }).where(eq(users.id, session.user.id));
for (const data of [
  {
    name: 'A little movement',
    description: 'Fresh air, before the inbox.',
    startTime: '07:30',
    durationMinutes: 20,
  },
  {
    name: 'Read a few pages',
    description: 'Ten minutes away from the scroll.',
    startTime: '09:00',
    durationMinutes: 10,
  },
  {
    name: 'Make room to reflect',
    description: 'A small check-in with yourself.',
    startTime: '18:00',
    durationMinutes: 10,
  },
  {
    name: 'Weekly perspective',
    description: 'Not everything has to happen daily.',
    schedule: { type: 'times_per_week', targetPerWeek: 3 },
  },
  { name: 'A monthly reset', schedule: { type: 'monthly', dayOfMonth: 3 } },
])
  await createTestHabit(app, session.token, data);
const initial = await request(app, '/api/v1/today', { token: session.token });
await request(app, `/api/v1/habits/${initial.body.habits[0].id}/checkins/${initial.body.date}`, {
  method: 'PUT',
  token: session.token,
  body: { status: 'completed' },
});
const out = '/home/user/dove-concepts/workspace-polish';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const errors = [],
  results = [],
  writes = [];
let providerCalls = 0;
try {
  for (const width of [320, 390, 768, 1280, 1440]) {
    const context = await browser.newContext({
        viewport: { width, height: 1000 },
        reducedMotion: 'reduce',
      }),
      page = await context.newPage();
    let failHabits = false,
      failToday = false;
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((token) => {
      localStorage.setItem('dove.token', token);
      localStorage.setItem('dove.questions.v1', '1');
      localStorage.setItem('dove.welcome.v2', '1');
      localStorage.setItem('dove.idle-thoughts', 'off');
    }, session.token);
    await page.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== 'http://127.0.0.1:5173') return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (url.pathname.includes('/ai/') || url.pathname.includes('/voice/')) {
        providerCalls++;
        return route.abort();
      }
      if (req.method() !== 'GET') {
        assert.ok(
          url.pathname.startsWith('/api/v1/habits'),
          'No integration/memory/account writes permitted',
        );
        writes.push({ method: req.method(), path: url.pathname });
      }
      if (
        (failHabits && url.pathname === '/api/v1/habits') ||
        (failToday && url.pathname === '/api/v1/today')
      )
        return route.fulfill({
          status: 503,
          json: { error: { message: 'Synthetic offline check. Nothing changed.' } },
        });
      const response = await app.request('http://dove.test' + url.pathname + url.search, {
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
    await page.goto('http://127.0.0.1:5173/today');
    await page.getByRole('button', { name: /A little movement/ }).waitFor();
    await page
      .getByRole('group', { name: 'Filter today’s habits' })
      .getByRole('button', { name: 'Still to do', exact: true })
      .click();
    assert.equal(await page.locator('.home-habit-row[aria-pressed=true]').count(), 0);
    await page
      .getByRole('group', { name: 'Filter today’s habits' })
      .getByRole('button', { name: 'Completed', exact: true })
      .click();
    assert.equal(await page.locator('.home-habit-row').count(), 1);
    await page
      .getByRole('group', { name: 'Filter today’s habits' })
      .getByRole('button', { name: 'All', exact: true })
      .click();
    if (width === 390 || width === 1440) {
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: out + `/home-${width}.png`, fullPage: true });
    }
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await page.goto('http://127.0.0.1:5173/habits');
    await page.getByRole('button', { name: 'Edit A little movement', exact: true }).waitFor();
    await page.getByRole('searchbox', { name: 'Search habits' }).fill('monthly');
    assert.equal(await page.locator('.habit-library-row').count(), 1);
    await page.getByRole('searchbox', { name: 'Search habits' }).fill('nothing_matches_123');
    await page.getByRole('button', { name: 'Clear filters', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
    assert.equal(await page.locator('.habit-library-row').count(), 5);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    if (width === 390 || width === 1440) {
      assert.equal(await page.getByTestId('floating-dove').count(), 0);
      await page.screenshot({ path: out + `/habits-${width}.png`, fullPage: true });
      await page.getByRole('button', { name: 'New habit', exact: true }).click();
      let dialog = page.getByRole('dialog');
      await dialog.waitFor();
      await dialog
        .getByRole('textbox', { name: 'Habit name', exact: true })
        .fill('A test habit ' + width);
      await page.keyboard.press('Escape');
      await dialog.getByRole('button', { name: 'Keep editing' }).waitFor();
      await dialog.getByRole('button', { name: 'Keep editing' }).click();
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press('Tab');
        assert.equal(await dialog.evaluate((el) => el.contains(document.activeElement)), true);
      }
      await dialog
        .getByRole('textbox', { name: 'A little context optional' })
        .fill('Synthetic context');
      await dialog.getByLabel('Start time optional').fill('10:45');
      await dialog.getByLabel('Duration · minutes').fill('10');
      await dialog.getByLabel('Your rhythm').selectOption('every_n_days');
      await dialog.getByLabel('Days between sessions').fill('3');
      await page.screenshot({ path: out + `/habit-editor-${width}.png` });
      await dialog.getByRole('button', { name: 'Create habit', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'Edit A test habit ' + width, exact: true }).waitFor();
      let response = await request(app, '/api/v1/habits', { token: session.token });
      let saved = response.body.habits.find((h) => h.name === 'A test habit ' + width);
      assert.deepEqual(saved.schedule, { type: 'every_n_days', intervalDays: 3 });
      assert.equal(saved.description, 'Synthetic context');
      await page.getByRole('button', { name: 'Edit A test habit ' + width, exact: true }).click();
      dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'A little context optional' }).fill('');
      await dialog.getByLabel('Start time optional').fill('');
      await dialog.getByRole('button', { name: 'Save changes', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      response = await request(app, '/api/v1/habits', { token: session.token });
      saved = response.body.habits.find((h) => h.name === 'A test habit ' + width);
      assert.equal(saved.description, null);
      assert.equal(saved.startTime, null);
      assert.deepEqual(saved.schedule, { type: 'every_n_days', intervalDays: 3 });
      await page.getByRole('button', { name: 'Edit Weekly perspective', exact: true }).click();
      dialog = page.getByRole('dialog');
      assert.equal(await dialog.getByLabel('Your rhythm').inputValue(), 'times_per_week');
      assert.equal(await dialog.getByLabel('Times per week').inputValue(), '3');
      await dialog.getByRole('button', { name: 'Save changes', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      response = await request(app, '/api/v1/habits', { token: session.token });
      assert.deepEqual(response.body.habits.find((h) => h.name === 'Weekly perspective').schedule, {
        type: 'times_per_week',
        targetPerWeek: 3,
      });
      const before = writes.filter((w) => w.method === 'DELETE').length;
      await page.getByRole('button', { name: 'Delete A test habit ' + width, exact: true }).click();
      dialog = page.getByRole('dialog');
      assert.equal(writes.filter((w) => w.method === 'DELETE').length, before);
      await dialog.getByRole('button', { name: 'Keep habit', exact: true }).click();
      assert.equal(writes.filter((w) => w.method === 'DELETE').length, before);
      await page.getByRole('button', { name: 'Delete A test habit ' + width, exact: true }).click();
      dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: 'Delete habit', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      assert.equal(writes.filter((w) => w.method === 'DELETE').length, before + 1);
      assert.equal(
        await page.getByRole('button', { name: 'Edit A test habit ' + width, exact: true }).count(),
        0,
      );
      failToday = true;
      await page.reload();
      await page.getByText(/completion status is unavailable/).waitFor();
      assert.equal(
        await page
          .getByRole('group', { name: 'Filter habits' })
          .getByRole('button', { name: 'Today', exact: true })
          .isDisabled(),
        true,
      );
      failToday = false;
      await page.getByRole('button', { name: 'Retry today’s status' }).click();
      await page
        .getByRole('group', { name: 'Filter habits' })
        .getByRole('button', { name: 'Today', exact: true })
        .isEnabled();
      failHabits = true;
      await page.reload();
      await page.getByRole('alert').waitFor();
      assert.equal(
        await page.getByText('Start smaller than you think.', { exact: true }).count(),
        0,
      );
      failHabits = false;
      await page.getByRole('button', { name: 'Try again', exact: true }).click();
      await page.getByRole('button', { name: 'Edit A little movement', exact: true }).waitFor();
    }
    await page.goto('http://127.0.0.1:5173/settings#preferences');
    await page.getByRole('tab', { name: /Dove preferences/ }).waitFor();
    assert.equal(await page.getByRole('tabpanel', { name: /Dove preferences/ }).isVisible(), true);
    await page.getByRole('button', { name: 'Female voice', exact: true }).click();
    assert.equal(await page.evaluate(() => localStorage.getItem('dove.live.gender')), 'female');
    await page.getByRole('switch', { name: 'Passing thoughts', exact: true }).click();
    assert.equal(await page.evaluate(() => localStorage.getItem('dove.idle-thoughts')), 'on');
    await page.getByRole('switch', { name: 'Passing thoughts', exact: true }).click();
    if (width === 390 || width === 1440)
      await page.screenshot({ path: out + `/preferences-${width}.png`, fullPage: true });
    await page.getByRole('tab', { name: /Memory & privacy/ }).click();
    await page.getByTestId('memory-consent').getByText('Memory off', { exact: true }).waitFor();
    await page.getByRole('tab', { name: /Connected apps/ }).click();
    await page.getByRole('tabpanel', { name: /Connected apps/ }).waitFor({ state: 'visible' });
    if (width === 390 || width === 1440)
      await page.screenshot({ path: out + `/connected-apps-${width}.png`, fullPage: true });
    await page.getByRole('tab', { name: /WhatsApp Business/ }).click();
    await page.getByTestId('whatsapp-setup').waitFor({ state: 'visible' });
    await page.getByText('Not available yet', { exact: true }).waitFor();
    assert.equal(await page.getByTestId('whatsapp-user-id').count(), 0);
    if (width === 390 || width === 1440)
      await page.screenshot({ path: out + `/whatsapp-${width}.png`, fullPage: true });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await page.getByRole('tab', { name: /Your account/ }).click();
    await page.getByRole('tabpanel', { name: /Your account/ }).waitFor({ state: 'visible' });
    await page.evaluate(() => scrollTo(0, 0));
    if (width === 390 || width === 1440)
      await page.screenshot({ path: out + `/settings-${width}.png`, fullPage: true });
    await page.goto('http://127.0.0.1:5173/settings?connector=review#account');
    await page.waitForURL('**/settings?connector=review#connected-apps');
    await page.waitForFunction(
      () =>
        document.getElementById('settings-tab-connected-apps')?.getAttribute('aria-selected') ===
        'true',
    );
    await page.goto('http://127.0.0.1:5173/settings?google_link=review#connected-apps');
    await page.waitForURL('**/settings?google_link=review#account');
    await page.waitForFunction(
      () =>
        document.getElementById('settings-tab-account')?.getAttribute('aria-selected') === 'true',
    );
    await page.goto('http://127.0.0.1:5173/talk');
    await page.getByRole('button', { name: 'Type', exact: true }).waitFor();
    if (width === 390 || width === 1440)
      await page.screenshot({ path: out + `/conversation-${width}.png` });
    await page.getByRole('button', { name: 'Type', exact: true }).click();
    await page.getByRole('button', { name: 'Help me untangle an idea.', exact: true }).click();
    assert.equal(
      await page.getByRole('textbox', { name: 'Message Dove' }).inputValue(),
      'Help me untangle an idea.',
    );
    assert.equal(providerCalls, 0);
    if (width === 390 || width === 1440)
      await page.screenshot({ path: out + `/conversation-text-${width}.png` });
    results.push({
      width,
      homeFilters: true,
      habitSearch: true,
      noOverflow: true,
      settingsTabs: true,
      localPreferences: true,
      oauthCallbackRouting: true,
      fullCrud: width === 390 || width === 1440,
    });
    await context.close();
  }
} finally {
  await browser.close();
  await db.close();
}
assert.deepEqual(errors, []);
assert.equal(providerCalls, 0);
await writeFile(
  out + '/browser-report.json',
  JSON.stringify({ results, errors, providerCalls, writes, syntheticAccount: true }, null, 2),
);
console.log(
  'PASS: five widths; real API/database; filtered home, searchable habits, confirmed CRUD, clear fields, preserved recurrence, modal focus, missing-status/errors, preferences and callback routing; zero live provider calls',
);
