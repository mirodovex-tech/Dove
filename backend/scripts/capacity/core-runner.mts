import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Server } from 'node:http';
import { installNetworkFence } from './network-fence.js';
import { closeServer } from './stub-provider.js';
import { distribution } from './metrics.js';
if (
  process.env.CAPACITY_HARNESS_CHILD !== 'isolated-v1' ||
  process.env.NODE_ENV !== 'test' ||
  process.env.DATABASE_URL ||
  process.env.AI_API_KEY
)
  throw Error('Isolated bootstrap mandatory');
const fence = installNetworkFence();
const log = console.log.bind(console);
console.log = console.info = console.warn = console.error = () => {};
const dir = `capacity-results/${new Date().toISOString().replace(/[:.]/g, '-')}-core`;
await mkdir(dir, { recursive: true });
const report: any = {
  kind: 'isolated-core-api',
  status: 'RUNNING',
  syntheticOnly: true,
  externalCalls: 0,
  productionRequests: 0,
  actors: 64,
  habitsPerActor: 5,
  historyDays: 30,
  phases: [],
  limits: { maxRequests: 5000, maxClientInFlight: 64, timeoutMs: 5000, parentWallMs: 180000 },
  limitations: [
    'Single process API, driver and in-memory PGlite; not deployed PostgreSQL or replica capacity.',
    'Bearer tokens are pre-minted; login is measured separately with actual password verification.',
    'No real speech or paid providers.',
    'Closed-loop concurrency sweep reports throughput for this workload, not an arrival-rate SLO or maximum users.',
    'Phase p95s pool multiple endpoints; per-endpoint metrics also reported.',
    'Host run timestamps are identifiers, not the conversation calendar date.',
  ],
};
let server: Server | undefined, db: any;
const save = () => writeFile(dir + '/report.json', JSON.stringify(report, null, 2));
await save();
try {
  const [
    { createDatabase },
    { runMigrations },
    { createApp },
    { users, habits, checkins },
    { signAccessToken },
    { hashPassword },
    { serve },
    { sql },
  ] = await Promise.all([
    import('../../src/db/client.js'),
    import('../../src/db/migrate.js'),
    import('../../src/app.js'),
    import('../../src/db/schema.js'),
    import('../../src/lib/tokens.js'),
    import('../../src/lib/password.js'),
    import('@hono/node-server'),
    import('drizzle-orm'),
  ]);
  db = createDatabase(':memory:');
  await runMigrations(db);
  const now = new Date().toISOString(),
    password = 'Synthetic-only!pass-4732';
  const passwordHash = await hashPassword(password);
  const actors = Array.from({ length: 64 }, (_, i) => ({
    id: randomUUID(),
    email: `core-${i}@example.invalid`,
    name: `Synthetic ${i}`,
    passwordHash,
    subscriptionTier: 'plus',
    primaryMode: 'coach',
    createdAt: now,
    updatedAt: now,
  }));
  await db.insert(users).values(actors);
  const hs = actors.flatMap((a) =>
    Array.from({ length: 5 }, (_, i) => ({
      id: randomUUID(),
      userId: a.id,
      name: `Synthetic habit ${i}`,
      scheduleType: 'daily',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      createdAt: now,
      updatedAt: now,
    })),
  );
  await db.insert(habits).values(hs);
  const dateAt = (days: number) =>
    new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const history = hs.flatMap((h) =>
    Array.from({ length: 30 }, (_, i) => ({
      id: randomUUID(),
      habitId: h.id,
      userId: h.userId,
      date: dateAt(i + 1),
      status: 'partial',
      createdAt: now,
      updatedAt: now,
    })),
  );
  for (let i = 0; i < history.length; i += 500)
    await db.insert(checkins).values(history.slice(i, i + 500));
  const tokens = await Promise.all(actors.map((a) => signAccessToken(a.id)));
  const app = createApp({
    db,
    ai: null,
    ttsConfig: { provider: null },
    videoLookup: async () => {
      throw Error('Disabled');
    },
  });
  server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 }) as Server;
  await once(server, 'listening');
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error('Missing listener');
  const origin = `http://127.0.0.1:${addr.port}`;
  const allowed = [
    '/api/v1/auth/me',
    '/api/v1/auth/login',
    '/api/v1/today',
    '/api/v1/habits',
    ...hs
      .filter((_, i) => i % 5 === 0)
      .flatMap((h) => [
        `/api/v1/habits/${h.id}/checkins`,
        `/api/v1/habits/${h.id}/checkins/${dateAt(0)}`,
      ]),
  ];
  fence.allow(addr.port, allowed);
  const request = async (kind: string, actor: number) => {
    const h = hs[actor * 5];
    let path = '/api/v1/' + kind,
      method = 'GET',
      body: object | undefined;
    if (kind === 'checkins') path = `/api/v1/habits/${h.id}/checkins`;
    if (kind === 'write') {
      path = `/api/v1/habits/${h.id}/checkins/${dateAt(0)}`;
      method = 'PUT';
      body = { status: 'partial', progressValue: 1 };
    }
    if (kind === 'login') {
      path = '/api/v1/auth/login';
      method = 'POST';
      body = { email: actors[actor].email, password };
    }
    const start = performance.now();
    let status = 0,
      valid = false,
      code: string | undefined;
    try {
      const r = await fetch(origin + path, {
        method,
        headers: {
          Authorization: `Bearer ${tokens[actor]}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(5000),
      });
      status = r.status;
      const b: any = await r.json();
      code = b.error?.code;
      if (kind === 'auth/me') valid = status === 200 && b.user?.id === actors[actor].id;
      if (kind === 'habits')
        valid =
          status === 200 &&
          b.habits?.length === 5 &&
          b.habits.every((x: any) => hs.slice(actor * 5, actor * 5 + 5).some((h) => h.id === x.id));
      if (kind === 'today')
        valid =
          status === 200 &&
          b.date === dateAt(0) &&
          b.habits?.length === 5 &&
          b.habits.every((x: any) => hs.slice(actor * 5, actor * 5 + 5).some((h) => h.id === x.id));
      if (kind === 'checkins')
        valid =
          status === 200 &&
          b.checkins?.length >= 30 &&
          b.checkins.every((x: any) => x.habitId === h.id);
      if (kind === 'write')
        valid = [200, 201].includes(status) && b.habitId === h.id && b.status === 'partial';
      if (kind === 'login')
        valid =
          status === 200 && b.user?.id === actors[actor].id && typeof b.accessToken === 'string';
    } catch {
      code = 'TRANSPORT_OR_PARSE';
    }
    return { kind, actor, status, valid, code, elapsedMs: performance.now() - start };
  };
  // Excluded from timed sweep, but invalid preflights fail the harness immediately.
  for (const kind of ['auth/me', 'habits', 'today', 'checkins', 'write', 'login']) {
    const r = await request(kind, 63);
    if (!r.valid)
      throw Error(
        `Preflight failed: ${kind}, status ${r.status}, code ${r.code ?? 'unexpected shape'}`,
      );
  }
  const plan = [
    ...[1, 4, 8, 16, 32, 64].map((c) => ({
      name: `read-c${c}`,
      concurrency: c,
      count: 512,
      kinds: ['auth/me', 'habits', 'today', 'checkins'],
    })),
    ...[1, 8, 32].map((c) => ({
      name: `mixed-c${c}`,
      concurrency: c,
      count: 512,
      kinds: ['habits', 'today', 'checkins', 'write'],
    })),
    { name: 'login-c4', concurrency: 4, count: 16, kinds: ['login'] },
    {
      name: 'recovery',
      concurrency: 4,
      count: 256,
      kinds: ['auth/me', 'habits', 'today', 'checkins'],
    },
  ];
  for (const p of plan) {
    let next = 0;
    const rows: any[] = [];
    const start = performance.now();
    await Promise.all(
      Array.from({ length: p.concurrency }, async () => {
        while (true) {
          const i = next++;
          if (i >= p.count) return;
          rows.push(
            await request(p.kinds[i % p.kinds.length], (i + Math.floor(i / p.kinds.length)) % 64),
          );
        }
      }),
    );
    const durationMs = performance.now() - start;
    const valid = rows.filter((r) => r.valid);
    const summarize = (rs: any[]) => ({
      attempted: rs.length,
      valid: rs.filter((r) => r.valid).length,
      expectedRateLimits: rs.filter(
        (r) => r.kind === 'login' && r.status === 429 && r.code === 'RATE_LIMITED',
      ).length,
      statuses: rs.reduce((a: any, r) => {
        a[r.status] = (a[r.status] ?? 0) + 1;
        return a;
      }, {}),
      successLatency: distribution(rs.filter((r) => r.valid).map((r) => r.elapsedMs)),
      failures: rs
        .filter((r) => !r.valid)
        .map(({ kind, status, code }) => ({ kind, status, code })),
    });
    const result = {
      ...p,
      durationMs,
      validPerSecond: (valid.length * 1000) / durationMs,
      ...summarize(rows),
      byEndpoint: Object.fromEntries(
        p.kinds.map((k) => [k, summarize(rows.filter((r) => r.kind === k))]),
      ),
      rssBytes: process.memoryUsage().rss,
    };
    report.phases.push(result);
    await save();
    log(
      JSON.stringify({
        phase: p.name,
        valid: valid.length,
        attempted: rows.length,
        rps: Math.round(result.validPerSecond),
        p95: result.successLatency.p95Ms,
        statuses: result.statuses,
      }),
    );
    if (
      rows.some((r) => r.status === 0 || r.status >= 500) ||
      rows.filter(
        (r) => !r.valid && !(r.kind === 'login' && r.status === 429 && r.code === 'RATE_LIMITED'),
      ).length > 0
    ) {
      report.stoppedEarly = p.name;
      break;
    }
    await sleep(100);
  }
  const counts = (
    await db.execute(
      sql`select (select count(*) from users) as users,(select count(*) from habits) as habits,(select count(*) from checkins) as checkins`,
    )
  ).rows[0];
  report.counts = counts;
  report.networkDenied = fence.denied;
  report.checks = {
    allPhasesRan: report.phases.length === plan.length,
    allResponsesValidatedOrExplicitLoginRateLimit: report.phases.every(
      (p: any) => p.valid + p.expectedRateLimits === p.attempted,
    ),
    loginRateLimitObserved: report.phases.some(
      (p: any) => p.name === 'login-c4' && p.expectedRateLimits > 0,
    ),
    noExternalNetwork: fence.denied.length === 0,
    actorCount: Number(counts.users) === 64,
    habitCount: Number(counts.habits) === 320,
  };
  report.status = Object.values(report.checks).every(Boolean)
    ? 'CHECKS_PASSED_NOT_CAPACITY_CERTIFIED'
    : 'CHECKS_FAILED';
  if (report.status === 'CHECKS_FAILED') process.exitCode = 1;
} catch (e) {
  report.status = 'HARNESS_FAILED';
  report.error = e instanceof Error ? e.message : 'Unknown failure';
  process.exitCode = 1;
} finally {
  report.networkDenied = fence.denied;
  await save();
  if (server) await closeServer(server).catch(() => {});
  await db?.close?.();
  fence.restore();
  log(`Report: ${dir}/report.json`);
  log(JSON.stringify({ status: report.status, error: report.error, checks: report.checks }));
}
