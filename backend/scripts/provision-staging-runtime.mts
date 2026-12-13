import { randomBytes, X509Certificate } from 'node:crypto';
import { readFile, stat, writeFile, unlink } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { createStagingDatabase, verifyStagingRuntime, STAGING_LOGIN, STAGING_PROJECT, SUPABASE_CA_FINGERPRINT } from '../src/db/staging-runtime.js';

const { values } = parseArgs({ options: { credentials: { type: 'string' }, ca: { type: 'string' }, output: { type: 'string' }, report: { type: 'string' } } });
if (!values.credentials || !values.ca || !values.output || !values.report) throw new Error('Supply owner-only credentials, ca, new output credential path and report path.');
if ((await stat(values.credentials)).mode & 0o077) throw new Error('Owner-only credential file required.');
const c = JSON.parse(await readFile(values.credentials, 'utf8'));
if (c.name !== 'dove-staging' || c.project_ref !== STAGING_PROJECT || c.pooler?.host !== 'aws-1-eu-west-1.pooler.supabase.com' || c.pooler?.user !== `postgres.${STAGING_PROJECT}` || c.pooler?.port !== 5432) throw new Error('Refusing unexpected target.');
const ca = await readFile(values.ca, 'utf8');
if (new X509Certificate(ca).fingerprint256 !== SUPABASE_CA_FINGERPRINT) throw new Error('Unexpected trust root.');
const runtime = { name: 'dove-isolated-staging', projectRef: STAGING_PROJECT, connection: { host: c.pooler.host, port: 5432, database: 'postgres', user: `${STAGING_LOGIN}.${STAGING_PROJECT}`, password: randomBytes(36).toString('base64url'), ca }, jwtSecret: randomBytes(48).toString('hex'), dataEncryptionKey: randomBytes(48).toString('hex'), gateSecret: randomBytes(32).toString('base64url') };
// O_EXCL: never silently rotate a working login or overwrite secrets.
await writeFile(values.output, JSON.stringify(runtime, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
const owner = new pg.Client({ host: c.pooler.host, port: 5432, database: 'postgres', user: c.pooler.user, password: c.db_password, ssl: { ca, rejectUnauthorized: true }, connectionTimeoutMillis: 10_000 });
let committed = false, phase = 'connect';
try {
  await owner.connect();
  await owner.query('BEGIN');
  phase = 'privilege_preflight';
  if ((await owner.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [STAGING_LOGIN])).rowCount) throw new Error('Login already exists; refusing reset.');
  if (!(await owner.query("SELECT 1 FROM pg_roles WHERE rolname='dove_staging_runtime' AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls")).rowCount) throw new Error('Expected restricted parent role missing.');
  phase = 'create_restricted_login';
  const command = (await owner.query("SELECT format('CREATE ROLE dove_staging_app LOGIN INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION CONNECTION LIMIT 6 PASSWORD %L', $1::text) AS ddl", [runtime.connection.password])).rows[0].ddl;
  await owner.query(command);
  await owner.query('GRANT dove_staging_runtime TO dove_staging_app WITH INHERIT TRUE, SET FALSE');
  await owner.query('GRANT CONNECT ON DATABASE postgres TO dove_staging_app');
  await owner.query('ALTER ROLE dove_staging_app IN DATABASE postgres SET search_path TO pg_catalog,dove_private');
  await owner.query('COMMIT'); committed = true;
  phase = 'independent_login_verification';
  const db = createStagingDatabase(runtime.connection);
  try {
    const result = await verifyStagingRuntime(db);
    await writeFile(values.report, JSON.stringify({ passed: true, projectRef: STAGING_PROJECT, role: STAGING_LOGIN, ...result, independentPoolerLogin: true, verifiedTLS: true, separateStagingKeys: true, productionConfigurationChanged: false }, null, 2) + '\n');
    console.log('Restricted staging login provisioned and independently verified. Credentials saved owner-only; no secrets printed.');
  } finally { await db.close?.(); }
} catch (error) {
  if (!committed) { await owner.query('ROLLBACK').catch(() => {}); await unlink(values.output).catch(() => {}); }
  const e = error as { code?: string };
  console.error(JSON.stringify({ passed: false, phase, code: /^[A-Z0-9_]+$/.test(e.code ?? '') ? e.code : 'PROVISION_CHECK_FAILED', roleCommitted: committed, credentialFileRetained: committed })); process.exitCode = 1;
} finally { await owner.end().catch(() => {}); }
