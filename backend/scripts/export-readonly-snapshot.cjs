/* Run ONCE inside the existing trusted backend container via authenticated exec.
 * argv[1] contains public encryption key + public database CA (never a private key).
 * No DDL/DML, files, jobs, new endpoints or environment changes in the live app.
 * This is a bounded logical APPLICATION snapshot, not a whole-cluster pg_dump.
 */
const pg = require('pg');
const { randomBytes, createCipheriv, publicEncrypt, constants, createHash } = require('node:crypto');
const { gzipSync } = require('node:zlib');
const qi = s => '"' + s.replaceAll('"', '""') + '"';
(async () => {
  let client, phase = 'configuration';
  try {
    const input = JSON.parse(process.argv[1]);
    const u = new URL(process.env.DATABASE_URL || process.env.DB_URL);
    if (!u.hostname.endsWith('.svc.cluster.local') || !input.ca || !input.publicKey) throw new Error('Invalid backup source.');
    client = new pg.Client({ host: u.hostname, port: Number(u.port || 5432), database: decodeURIComponent(u.pathname.slice(1)), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), ssl: { ca: input.ca, rejectUnauthorized: true }, connectionTimeoutMillis: 5000, application_name: 'dove-readonly-encrypted-backup' });
    phase = 'strict_tls_connect';
    await client.connect();
    phase = 'readonly_transaction';
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL statement_timeout = '10000'");
    await client.query("SET LOCAL lock_timeout = '1000'");
    await client.query("SET LOCAL idle_in_transaction_session_timeout = '15000'");
    const readOnly = (await client.query('SHOW transaction_read_only')).rows[0].transaction_read_only;
    if (readOnly !== 'on') throw new Error('Read-only transaction required.');
    phase = 'inventory';
    const tables = (await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(r => r.tablename);
    if (tables.length !== 26) throw new Error('Unexpected source table inventory.');
    phase = 'catalog_and_journal';
    const snapshot = { format: 'dove-logical-application-snapshot-v1', capturedAt: new Date().toISOString(), readOnly: true, strictTLS: true, serverVersion: (await client.query('SHOW server_version')).rows[0].server_version, migrationJournal: (await client.query('SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows,
      // Field key source must be preserved for disaster recovery; sealed, never printed.
      fieldEncryptionSource: process.env.DATA_ENCRYPTION_KEY || process.env.JWT_SECRET,
      omittedRegenerableTables: {}, columns: (await client.query("SELECT table_name,column_name,data_type,udt_name,is_nullable,column_default,ordinal_position FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position")).rows,
      constraints: (await client.query("SELECT c.conname, t.relname AS table_name, c.contype, rt.relname AS referenced_table, pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace LEFT JOIN pg_class rt ON rt.oid=c.confrelid WHERE n.nspname='public' ORDER BY t.relname,c.conname")).rows, tables: {} };
    if (!snapshot.fieldEncryptionSource) throw new Error('Missing stable field encryption source.');
    phase = 'bounded_table_read';
    let bytes = 0;
    for (const table of tables) {
      const count = (await client.query('SELECT count(*)::int AS count FROM public.' + qi(table))).rows[0].count;
      // Voice/AI cache is regenerable and may contain megabytes of audio per row.
      // Explicit omission is recorded; no durable account/habit/history table is omitted.
      if (table === 'ai_cache') { snapshot.omittedRegenerableTables[table] = { rows: count, reason: 'regenerable AI/voice cache, not durable application state' }; snapshot.tables[table] = []; continue; }
      if (count > 25000) throw Object.assign(new Error(), { code: 'ROW_LIMIT_EXCEEDED' });
      const records = (await client.query('SELECT to_jsonb(t)::text AS record FROM public.' + qi(table) + ' t ORDER BY to_jsonb(t)::text')).rows.map(r => r.record);
      if (records.length !== count) throw Object.assign(new Error(), { code: 'ROW_COUNT_MISMATCH' });
      bytes += records.reduce((sum, r) => sum + Buffer.byteLength(r), 0);
      if (bytes > 2000000) throw Object.assign(new Error(), { code: 'BYTE_LIMIT_EXCEEDED' });
      snapshot.tables[table] = records;
    }
    await client.query('ROLLBACK');
    await client.end(); client = null;
    phase = 'encrypt';
    const plain = Buffer.from(JSON.stringify(snapshot));
    const key = randomBytes(32), iv = randomBytes(12), aad = Buffer.from('dove-logical-backup-v1');
    const cipher = createCipheriv('aes-256-gcm', key, iv); cipher.setAAD(aad);
    const ciphertext = Buffer.concat([cipher.update(gzipSync(plain)), cipher.final()]);
    const envelope = { format: 'dove-sealed-backup-v1', algorithm: 'AES-256-GCM+RSA-OAEP-SHA256', wrappedKey: publicEncrypt({ key: input.publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key).toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64'), plaintextSha256: createHash('sha256').update(plain).digest('hex') };
    key.fill(0); plain.fill(0);
    console.log(JSON.stringify(envelope));
  } catch (error) {
    // Never print the database error, query parameters, row contents or secrets.
    console.error(JSON.stringify({ failed: true, phase, code: /^[A-Z0-9_]+$/.test(error.code || '') ? error.code : 'SNAPSHOT_CHECK_FAILED' })); process.exitCode = 1;
    if (client) { await client.query('ROLLBACK').catch(() => {}); await client.end().catch(() => {}); }
  }
})();
