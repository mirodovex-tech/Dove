import { afterEach, expect, it, vi } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { createTestApp } from './helpers.js';
afterEach(() => vi.unstubAllGlobals());
it('rejects anonymous and forged-token requests across the selected private route inventory', async () => {
  const { app } = await createTestApp();
  let externalRequests = 0;
  vi.stubGlobal('fetch', async () => {
    externalRequests++;
    throw new Error('No external requests permitted in audit');
  });
  const unique = new Map<string, { method: string; path: string }>();
  for (const route of app.routes) {
    if (!['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].includes(route.method)) continue;
    if (
      !/^\/api\/v1\/(habits|today|memory|workouts|connectors|calendar|whatsapp)(\/|$)/.test(
        route.path,
      )
    )
      continue;
    if (
      route.path.includes('/callback') ||
      route.path.includes('/webhook') ||
      route.path.includes('/feed.ics')
    )
      continue;
    const path = route.path
      .replace(/:[^/]+/g, '11111111-1111-4111-8111-111111111111')
      .replace(/\*/g, 'audit-object');
    unique.set(route.method + ' ' + path, { method: route.method, path });
  }
  const cases = [];
  for (const { method, path } of unique.values()) {
    for (const forged of [false, true]) {
      const response = await app.request(path, {
        method,
        headers: {
          ...(forged ? { Authorization: 'Bearer forged.audit.signature' } : {}),
          'Content-Type': 'application/json',
        },
        ...(method === 'GET' ? {} : { body: '{}' }),
      });
      const status = response.status;
      cases.push({ method, path, credential: forged ? 'forged' : 'absent', status });
      expect(status, `${method} ${path}`).toBeGreaterThanOrEqual(400);
      expect(status, `${method} ${path}`).toBeLessThan(500);
    }
  }
  expect(unique.size).toBeGreaterThan(20);
  expect(externalRequests).toBe(0);
  await mkdir('../docs/security', { recursive: true });
  await writeFile(
    '../docs/security/private-route-probes.json',
    JSON.stringify(
      {
        scope:
          'Selected private routes, local in-process API, empty/forged credentials and empty bodies. A 400 response alone is not proof of authorization enforcement for every valid payload.',
        externalRequests,
        cases,
      },
      null,
      2,
    ),
  );
  console.log(`Local private route probes: ${cases.length}; no external requests`);
});
