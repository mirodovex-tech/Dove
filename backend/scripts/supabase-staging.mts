import assert from 'node:assert/strict';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { randomUUID, X509Certificate } from 'node:crypto';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import type { AppDatabase } from '../src/db/client.js';
import { initializePrivateStaging, loadStagingMigrations } from '../src/db/private-staging.js';
import * as schema from '../src/db/schema.js';

const { values } = parseArgs({ options: { credentials: { type: 'string' }, ca: { type: 'string' }, 'project-ref': { type: 'string' }, report: { type: 'string' }, initialize: { type: 'boolean', default: false } } });
if (!values.credentials || !values.ca || !values['project-ref'] || !values.report || process.env.NODE_ENV !== 'test') throw new Error('Use NODE_ENV=test and supply credentials/CA/project-ref/report. initialize is opt-in.');
const mode = (await stat(values.credentials)).mode;
if (mode & 0o077) throw new Error('Credential file must be readable by its owner only.');
const credentials = JSON.parse(await readFile(values.credentials, 'utf8'));
const ref = values['project-ref'];
assert.equal(credentials.name, 'dove-staging');
assert.equal(credentials.project_ref, ref);
assert.equal(credentials.pooler.user, 'postgres.' + ref);
assert.equal(credentials.pooler.port, 5432);
assert.ok(/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(credentials.pooler.host));
const ca = await readFile(values.ca, 'utf8'), certificate = new X509Certificate(ca);
assert.ok(certificate.ca && Date.parse(certificate.validTo) > Date.now());
assert.equal(certificate.fingerprint256, '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA');
const client = new pg.Client({ host: credentials.pooler.host, port: 5432, database: 'postgres', user: credentials.pooler.user, password: credentials.db_password, ssl: { rejectUnauthorized: true, ca }, connectionTimeoutMillis: 10_000 });
let phase = 'connect';
try {
  await client.connect();
  const db = drizzle(client, { schema }) as unknown as AppDatabase;
  const result: Record<string, unknown> = { projectRef: ref, verifiedTLS: true, productionDataCopied: false, productionConfigurationChanged: false };
  if (values.initialize) { phase = 'initialize'; result.initialization = await initializePrivateStaging(db); }
  phase = 'verify';
  const inventory = await client.query("SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'dove_private' ORDER BY tablename");
  assert.equal(inventory.rows.length, 26);
  assert.equal((await client.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public'")).rows[0].count, 0);
  const journal = (await client.query('SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at')).rows;
  assert.deepEqual(journal.map(r => r.hash), loadStagingMigrations().map(m => m.hash));
  assert.deepEqual(journal.map(r => Number(r.created_at)), loadStagingMigrations().map(m => m.folderMillis));
  for (const role of ['anon', 'authenticated', 'service_role']) {
    const permissions = (await client.query("SELECT has_schema_privilege($1, 'dove_private', 'USAGE') AS usage, has_table_privilege($1, 'dove_private.connected_apps', 'SELECT') AS tokens", [role])).rows[0];
    assert.equal(permissions.usage, false); assert.equal(permissions.tokens, false);
  }
  const badForeignKeys = await client.query("SELECT c.conname FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace JOIN pg_class rt ON rt.oid=c.confrelid JOIN pg_namespace rn ON rn.oid=rt.relnamespace WHERE n.nspname='dove_private' AND c.contype='f' AND rn.nspname<>'dove_private'");
  assert.equal(badForeignKeys.rows.length, 0);
  result.privateTables = inventory.rows.length; result.rlsEnabledTables = inventory.rows.filter(t => t.rowsecurity).length; result.originalMigrationHashesVerified = journal.length;
  phase = 'synthetic_api_smoke';
  const rollback = new Error('ROLLBACK_SYNTHETIC_FIXTURES');
  let smokeCompleted = false;
  try {
    await db.transaction(async tx => {
      await tx.execute(sql`SET LOCAL ROLE dove_staging_runtime`);
      await tx.execute(sql`SET LOCAL search_path TO dove_private, public`);
      const app = createApp({ db: tx as unknown as AppDatabase, ai: null, ttsConfig: { provider: null } });
      const suffix = randomUUID();
      async function request(path: string, method = 'GET', body?: unknown, token?: string) {
        const response = await app.request('/api/v1' + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
        const text = await response.text();
        return { status: response.status, body: text ? JSON.parse(text) : null };
      }
      async function signup(which: string) {
        const email = `staging-${which}-${suffix}@example.com`;
        const user = await request('/auth/register', 'POST', { email, password: 'SyntheticOnlyPassword123!', name: 'Synthetic fixture', isAtLeast13: true, acceptedTerms: true });
        assert.equal(user.status, 201);
        const login = await request('/auth/login', 'POST', { email, password: 'SyntheticOnlyPassword123!' }); assert.equal(login.status, 200);
        return user.body;
      }
      const alice = await signup('a'), bob = await signup('b');
      assert.equal((await request('/auth/me', 'GET', undefined, alice.accessToken)).status, 200);
      const habit = await request('/habits', 'POST', { name: 'Synthetic staging habit', schedule: { type: 'daily' } }, alice.accessToken);
      assert.equal(habit.status, 201);
      const listed = await request('/habits', 'GET', undefined, bob.accessToken);
      assert.equal(listed.status, 200); assert.ok(!JSON.stringify(listed.body).includes('Synthetic staging habit'));
      await tx.insert(schema.connectedApps).values({ id: randomUUID(), userId: alice.user.id, provider: 'gmail', subject: 'synthetic-subject', email: 'synthetic@example.com', scopes: [], accessToken: 'synthetic-test-access', refreshToken: 'synthetic-test-refresh', expiresAt: new Date(Date.now()+3600_000).toISOString(), version: randomUUID(), status: 'connected', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      const stored = await tx.execute(sql`SELECT access_token, refresh_token FROM dove_private.connected_apps WHERE user_id = ${alice.user.id}`);
      const encrypted = (stored as { rows: Record<string, string>[] }).rows[0];
      assert.ok(encrypted.access_token.startsWith('enc:v1:')); assert.ok(encrypted.refresh_token.startsWith('enc:v1:'));
      smokeCompleted = true;
      throw rollback;
    });
  } catch (error) { if (error !== rollback) throw error; }
  assert.ok(smokeCompleted);
  assert.equal((await client.query('SELECT count(*)::int AS count FROM dove_private.users')).rows[0].count, 0);
  assert.equal((await client.query('SELECT count(*)::int AS count FROM dove_private.connected_apps')).rows[0].count, 0);
  result.syntheticApiSmoke = { registration: true, login: true, profileRead: true, habitCreation: true, secondUserIsolation: true, encryptedTokenStorage: true, role: 'dove_staging_runtime', fixturesRolledBack: true, liveGoogleOrEmailCalls: false };
  result.passed = true;
  await writeFile(values.report, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  const e = error as { code?: string; cause?: { code?: string } };
  console.error(JSON.stringify({ passed: false, phase, errorCode: e.cause?.code ?? e.code ?? 'STAGING_CHECK_FAILED' }));
  process.exitCode = 1;
} finally { await client.end().catch(() => {}); }
