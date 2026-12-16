import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
process.env.NODE_ENV = 'test';
const { createTestApp, registerTestUser, createTestHabit, request } = await import(
  '../../backend/tests/helpers.ts'
);
const { app, db } = await createTestApp();
const session = await registerTestUser(app, {
  email: 'workspace-preview@example.invalid',
  name: 'Alex',
});
for (const habit of [
  {
    name: 'A little movement',
    description: 'A walk. Some fresh air. A reset.',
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
    description: 'A quick check-in with yourself.',
    startTime: '18:00',
    durationMinutes: 10,
  },
])
  await createTestHabit(app, session.token, habit);
const today = await request(app, '/api/v1/today', { token: session.token });
await request(app, `/api/v1/habits/${today.body.habits[0].id}/checkins/${today.body.date}`, {
  method: 'PUT',
  token: session.token,
  body: { status: 'completed' },
});
const out = '/home/user/dove-concepts/workspace-review';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const results = [],
  errors = [];
let forbidden = 0;
try {
  for (const width of [320, 390, 640, 768, 1280, 1440]) {
    const context = await browser.newContext({
        viewport: { width, height: 1000 },
        reducedMotion: 'reduce',
      }),
      page = await context.newPage();
    let todayMode = 'normal';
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
        forbidden++;
        return route.abort();
      }
      if (req.method() !== 'GET' && !url.pathname.includes('/checkins/')) {
        forbidden++;
        return route.abort();
      }
      if (url.pathname === '/api/v1/today' && todayMode === 'error')
        return route.fulfill({
          status: 503,
          json: { error: { message: 'Synthetic offline preview. Your habits were not changed.' } },
        });
      if (url.pathname === '/api/v1/today' && todayMode === 'empty')
        return route.fulfill({
          json: {
            date: today.body.date,
            timezone: 'Africa/Lusaka',
            habits: [],
            summary: { total: 0, completed: 0, remaining: 0 },
          },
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
    await page.goto('http://127.0.0.1:5173/login');
    await page.getByRole('heading', { name: 'Good to see you, Alex.' }).waitFor();
    await page.getByRole('button', { name: /A little movement/ }).waitFor();
    assert.equal(
      new URL(page.url()).pathname,
      '/today',
      'Sign-in landing remains the actual home screen',
    );
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
      `No overflow ${width}`,
    );
    const habit = page.getByRole('button', { name: /A little movement/ }),
      before = await habit.getAttribute('aria-pressed');
    await habit.click();
    await page.waitForFunction(() => !document.querySelector('.home-habit-row')?.disabled);
    const after = await habit.getAttribute('aria-pressed');
    assert.notEqual(after, before);
    await page.reload();
    await page.getByRole('button', { name: /A little movement/ }).waitFor();
    assert.equal(
      await page.getByRole('button', { name: /A little movement/ }).getAttribute('aria-pressed'),
      after,
      'Real isolated API persists check-in',
    );
    if (width < 1024) {
      assert.equal(
        await page.getByRole('navigation', { name: 'Mobile navigation' }).isVisible(),
        true,
      );
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Main menu' });
      await dialog.waitFor();
      assert.equal(
        await dialog.getByRole('navigation', { name: 'Main navigation' }).getByRole('link').count(),
        4,
      );
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press('Tab');
        assert.equal(await dialog.evaluate((el) => el.contains(document.activeElement)), true);
      }
      if (width === 390) await page.screenshot({ path: out + '/mobile-menu.png' });
      await page.keyboard.press('Escape');
      assert.equal(await dialog.count(), 0);
      assert.equal(
        await page
          .getByRole('button', { name: 'Menu', exact: true })
          .evaluate((el) => el === document.activeElement),
        true,
      );
      await page
        .getByRole('navigation', { name: 'Mobile navigation' })
        .getByRole('link', { name: 'Habits', exact: true })
        .click();
    } else {
      assert.equal(
        await page.getByRole('navigation', { name: 'Main navigation' }).isVisible(),
        true,
      );
      await page
        .getByRole('navigation', { name: 'Main navigation' })
        .getByRole('link', { name: /Habits/ })
        .click();
    }
    await page.waitForURL('**/habits');
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    if (width === 390 || width === 1440) {
      await page.goto('http://127.0.0.1:5173/today');
      await page.getByRole('button', { name: /A little movement/ }).waitFor();
      await page.getByRole('link', { name: /Connected apps Your tools/ }).click();
      await page.waitForURL('**/settings#connected-apps');
      await page.locator('#connected-apps').waitFor();
      await page.goto('http://127.0.0.1:5173/today');
      await page.getByRole('button', { name: /A little movement/ }).waitFor();
      await page.screenshot({
        path: out + `/${width === 1440 ? 'desktop' : 'mobile'}-home.png`,
        fullPage: true,
      });
      if (width === 390) await page.screenshot({ path: out + '/mobile-first-screen.png' });
      if (width === 1440) await page.screenshot({ path: out + '/desktop-first-screen.png' });
      todayMode = 'empty';
      await page.reload();
      await page
        .getByText(
          'Nothing scheduled for today. Adjust your routine, or enjoy a little breathing room.',
          { exact: true },
        )
        .waitFor();
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      );
      if (width === 390) await page.screenshot({ path: out + '/mobile-empty.png', fullPage: true });
      todayMode = 'error';
      await page.reload();
      await page.getByRole('alert').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Try again' }).isVisible(), true);
      todayMode = 'normal';
      await page.getByRole('button', { name: 'Try again' }).click();
      await page.getByRole('button', { name: /A little movement/ }).waitFor();
    }
    results.push({
      width,
      noOverflow: true,
      loginLandsHome: true,
      visibleNavigation: true,
      realCheckinPersistence: true,
      drawerFocusTrap: width < 1024,
    });
    await context.close();
  }
} finally {
  await browser.close();
  await db.close();
}
assert.deepEqual(errors, []);
assert.equal(forbidden, 0);
await writeFile(
  out + '/browser-report.json',
  JSON.stringify(
    { results, errors, providerCalls: 0, forbiddenWrites: forbidden, syntheticAccount: true },
    null,
    2,
  ),
);
console.log(
  'PASS: six widths; real API/database; sign-in landing, visible navigation, mobile drawer, check-in persistence, empty/error states; no live provider calls',
);
