import assert from 'node:assert/strict';
import { createDecipheriv, hkdfSync } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { openBackupEnvelope, snapshotInsertOrder } from '../src/db/backup-envelope.js';
import { loadStagingMigrations } from '../src/db/private-staging.js';
import { STAGING_PROJECT, SUPABASE_CA_FINGERPRINT } from '../src/db/staging-runtime.js';
import { X509Certificate } from 'node:crypto';

const { values } = parseArgs({ options: Object.fromEntries(['credentials', 'ca', 'backup', 'private-key', 'report'].map(k => [k, { type: 'string' as const }])) });
if (Object.values(values).length !== 5) throw new Error('Supply credentials, ca, backup, private-key and report. This command always rolls back.');
for (const key of ['credentials', 'private-key', 'backup']) if ((await stat(values[key]!)).mode & 0o077) throw new Error('Backup and credential/key files must be owner-only.');
const c = JSON.parse(await readFile(values.credentials!, 'utf8'));
assert.equal(c.name, 'dove-staging'); assert.equal(c.project_ref, STAGING_PROJECT); assert.equal(c.pooler.host, 'aws-1-eu-west-1.pooler.supabase.com'); assert.equal(c.pooler.user, `postgres.${STAGING_PROJECT}`); assert.equal(c.pooler.port, 5432);
const ca = await readFile(values.ca!, 'utf8'); assert.equal(new X509Certificate(ca).fingerprint256, SUPABASE_CA_FINGERPRINT);
const snapshot = openBackupEnvelope(await readFile(values.backup!, 'utf8'), await readFile(values['private-key']!, 'utf8'));
const client = new pg.Client({ host: c.pooler.host, port: 5432, user: c.pooler.user, password: c.db_password, database: 'postgres', ssl: { ca, rejectUnauthorized: true }, connectionTimeoutMillis: 10_000, application_name: 'dove-rollback-only-copy-rehearsal' });
const qi = (s: string) => '"' + s.replaceAll('"', '""') + '"';
const normalized = (x: unknown) => JSON.stringify(x);
let phase = 'connect', transaction = false;
try {
  await client.connect();
  phase = 'target_preflight';
  const target = (await client.query("SELECT tablename FROM pg_tables WHERE schemaname='dove_private' ORDER BY tablename")).rows.map(r => r.tablename);
  assert.equal(target.length, 26); assert.deepEqual(Object.keys(snapshot.tables).sort(), target);
  // Refuse even test data instead of deleting/truncating anything.
  for (const t of target) assert.equal((await client.query(`SELECT count(*)::int AS count FROM dove_private.${qi(t)}`)).rows[0].count, 0);
  const expectedHistory = loadStagingMigrations().map(m => ({ hash: m.hash, created_at: Number(m.folderMillis) }));
  const normalizeHistory = (rows: { hash: string; created_at: string }[]) => rows.map(r => ({ hash: r.hash, created_at: Number(r.created_at) }));
  assert.deepEqual(normalizeHistory(snapshot.migrationJournal), expectedHistory);
  assert.deepEqual(normalizeHistory((await client.query('SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows), expectedHistory);
  const columns = (await client.query("SELECT table_name,column_name,data_type,udt_name,is_nullable,column_default,ordinal_position FROM information_schema.columns WHERE table_schema='dove_private' ORDER BY table_name,ordinal_position")).rows;
  assert.equal(normalized(columns), normalized(snapshot.columns));
  phase = 'rollback_only_copy';
  await client.query('BEGIN'); transaction = true;
  await client.query("SET LOCAL statement_timeout='15000'"); await client.query("SET LOCAL lock_timeout='5000'"); await client.query("SET LOCAL idle_in_transaction_session_timeout='30000'");
  await client.query('SET LOCAL ROLE dove_staging_runtime'); await client.query('SET LOCAL search_path TO pg_catalog,dove_private');
  const constraints = (await client.query("SELECT c.conname, t.relname AS table_name, c.contype, rt.relname AS referenced_table, pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace LEFT JOIN pg_class rt ON rt.oid=c.confrelid WHERE n.nspname='dove_private' ORDER BY t.relname,c.conname")).rows;
  const byConstraintName = (a: {table_name: string; conname: string}, b: {table_name: string; conname: string}) => (a.table_name + ':' + a.conname).localeCompare(b.table_name + ':' + b.conname, 'en');
  // PostgreSQL 18 catalogs NOT NULL as contype=n; PG17 uses attnotnull.
  // information_schema.is_nullable above is the cross-version comparison.
  const portableConstraints = snapshot.constraints.filter(c => c.contype !== 'n');
  assert.deepEqual([...constraints].filter(c => c.contype !== 'n').sort(byConstraintName), [...portableConstraints].sort(byConstraintName));
  for (const table of snapshotInsertOrder(snapshot)) for (const row of snapshot.tables[table]) {
    await client.query(`INSERT INTO dove_private.${qi(table)} SELECT * FROM json_populate_record(NULL::dove_private.${qi(table)}, $1::json)`, [row]);
  }
  phase = 'verify_bytes_constraints_and_encryption';
  const fieldKey = Buffer.from(hkdfSync('sha256', snapshot.fieldEncryptionSource, 'dove-at-rest-salt-v1', 'dove-field-aes-256-gcm', 32));
  let checkedEncryptedFields = 0, totalRows = 0;
  const counts: Record<string, number> = {};
  function checkEncrypted(value: unknown) {
    if (typeof value === 'string' && value.startsWith('enc:v1:')) {
      const [iv, tag, ciphertext, ...extra] = value.slice(7).split(':'); assert.equal(extra.length, 0);
      const d = createDecipheriv('aes-256-gcm', fieldKey, Buffer.from(iv, 'base64url')); d.setAuthTag(Buffer.from(tag, 'base64url'));
      const clear = Buffer.concat([d.update(Buffer.from(ciphertext, 'base64url')), d.final()]); clear.fill(0); checkedEncryptedFields++;
    } else if (value && typeof value === 'object') for (const v of Object.values(value)) checkEncrypted(v);
  }
  try {
    for (const table of target) {
      const rows: string[] = (await client.query(`SELECT to_jsonb(t)::text AS record FROM dove_private.${qi(table)} t`)).rows.map(r => r.record);
      assert.deepEqual(rows.sort(), [...snapshot.tables[table]].sort());
      counts[table] = rows.length; totalRows += rows.length;
      for (const raw of rows) checkEncrypted(JSON.parse(raw));
    }
  } finally { fieldKey.fill(0); snapshot.fieldEncryptionSource = ''; }
  // There is intentionally no COMMIT path or command-line commit flag.
  await client.query('ROLLBACK'); transaction = false;
  phase = 'prove_rollback';
  for (const table of target) assert.equal((await client.query(`SELECT count(*)::int AS count FROM dove_private.${qi(table)}`)).rows[0].count, 0);
  const report = { passed: true, projectRef: STAGING_PROJECT, sourceSnapshotCapturedAt: snapshot.capturedAt, backupAuthenticationVerified: true, sourceReadOnly: snapshot.readOnly, sourceTLSVerified: snapshot.strictTLS, targetTLSVerified: true, migrationHashesMatched: expectedHistory.length, columnsMatched: columns.length, constraintsMatched: portableConstraints.length, notNullColumnsMatched: columns.filter(c => c.is_nullable === 'NO').length, tablesMatched: target.length, rowsByteEquivalent: totalRows, encryptedFieldsAuthenticated: checkedEncryptedFields, rowCounts: counts, intentionallyOmittedRegenerableTables: snapshot.omittedRegenerableTables, passwordHashesAndIdsPreserved: true, restoredWithinRestrictedRole: true, fixturesRolledBack: true, allTargetTablesEmptyAfterRollback: true, productionWrites: false, committedProductionDataOnStaging: false, liveGoogleEmailOrBillingCalls: false, limitations: ['Application logical snapshot; regenerable AI/voice cache intentionally excluded.', 'Encrypted backup and restore private key currently in same protected workspace; independent offsite backup/key custody still required.', 'No source write-freeze: this snapshot is not a cutover snapshot.', 'Not a whole-cluster dump or provider-native PITR backup.'] };
  await writeFile(values.report!, JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify(report, null, 2));
} catch (error) {
  if (transaction) await client.query('ROLLBACK').catch(() => {});
  const e = error as { code?: string }; console.error(JSON.stringify({ passed: false, phase, code: /^[A-Z0-9_]+$/.test(e.code ?? '') ? e.code : 'REHEARSAL_CHECK_FAILED', noCommitPath: true })); process.exitCode = 1;
} finally { await client.end().catch(() => {}); }
