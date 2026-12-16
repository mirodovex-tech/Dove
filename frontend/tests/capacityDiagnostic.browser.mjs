// Local browser behaviour smoke only, NOT a Windows/Edge speech-service test.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const server = spawn(
  process.execPath,
  [fileURLToPath(new URL('../../backend/scripts/capacity/serve-diagnostic.mjs', import.meta.url))],
  { stdio: ['ignore', 'pipe', 'inherit'] },
);
let browser;
try {
  const origin = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Diagnostic did not start')), 10000);
    server.stdout.on('data', (chunk) => {
      const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    });
    server.once('error', reject);
  });
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const results = [];
  const output = fileURLToPath(
    new URL('../../backend/capacity-results/diagnostic-browser/', import.meta.url),
  );
  await mkdir(output, { recursive: true });
  for (const width of [390, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: 950 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const errors = [];
    const foreignRequests = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (!r.url().startsWith(origin)) foreignRequests.push(r.url());
    });
    await page.addInitScript(() => {
      window.syntheticSpeechCalls = { construct: 0, start: 0, stop: 0, abort: 0 };
      window.SpeechRecognition = class {
        constructor() {
          window.syntheticSpeechCalls.construct++;
          window.syntheticRecognition = this;
        }
        start() {
          window.syntheticSpeechCalls.start++;
          this.onstart?.();
        }
        stop() {
          window.syntheticSpeechCalls.stop++;
        }
        abort() {
          window.syntheticSpeechCalls.abort++;
        }
      };
    });
    const response = await page.goto(origin);
    assert.equal(response.status(), 200);
    assert.match(response.headers()['content-security-policy'], /connect-src 'none'/);
    assert.equal(await page.locator('#start').isDisabled(), true);
    assert.equal(await page.evaluate(() => window.syntheticSpeechCalls.construct), 0);
    await page.locator('#consent').check();
    await page.locator('#start').click();
    assert.equal(await page.evaluate(() => window.syntheticSpeechCalls.start), 1);
    await page.evaluate(() => {
      const r = window.syntheticRecognition;
      r.onaudiostart?.();
      r.onspeechstart?.();
      const interim = [{ transcript: 'private interim synthetic phrase' }];
      interim.isFinal = false;
      r.onresult({ resultIndex: 0, results: [interim] });
      const final = [{ transcript: 'private final synthetic phrase' }];
      final.isFinal = true;
      r.onresult({ resultIndex: 0, results: [final] });
    });
    assert.match(await page.locator('#events').innerText(), /final_result/);
    assert.doesNotMatch(await page.locator('body').innerText(), /private final|private interim/);
    // Final-without-onend: Stop still aborts/cleans the recognizer and permits a new test.
    await page.locator('#stop').click();
    assert.equal(await page.locator('#start').isEnabled(), true);
    await page.locator('#start').click();
    await page.evaluate(() => window.syntheticRecognition.onerror({ error: 'not-allowed' }));
    assert.match(await page.locator('#events').innerText(), /not-allowed/);
    assert.equal(await page.locator('#start').isEnabled(), true);
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#download').click();
    const download = await downloadPromise;
    const path = await download.path();
    const exported = JSON.parse(await readFile(path, 'utf8'));
    assert.equal(exported.tests.length, 2);
    assert.equal(exported.tests[0].finalEvents, 1);
    assert.doesNotMatch(
      JSON.stringify(exported),
      /private final|private interim|transcript|userAgent|deviceId/,
    );
    await page.locator('#consent').uncheck();
    assert.equal(await page.locator('#start').isDisabled(), true);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.equal(overflow, false);
    assert.deepEqual(errors, []);
    assert.deepEqual(foreignRequests, []);
    await page.screenshot({ path: output + `diagnostic-${width}.png`, fullPage: true });
    results.push({
      width,
      noAutoStart: true,
      noPageNetwork: true,
      consentGate: true,
      finalWithoutOnendHandled: true,
      permissionErrorHandled: true,
      transcriptsExcluded: true,
      export: true,
      noOverflow: true,
      pageErrors: errors,
    });
    await context.close();
  }
  const unsupported = await browser.newPage();
  await unsupported.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { value: undefined });
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined });
  });
  await unsupported.goto(origin);
  await unsupported.locator('#consent').check();
  assert.equal(await unsupported.locator('#start').isDisabled(), true);
  await unsupported.close();
  const evidence = {
    kind: 'Chromium mocked-recognition browser smoke',
    realMicrophone: false,
    realSpeechService: false,
    windowsEdgeMeasured: false,
    unsupportedPath: true,
    results,
  };
  await writeFile(output + 'report.json', JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
