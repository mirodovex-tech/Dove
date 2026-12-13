import type pg from 'pg';

/** Legacy URL compatibility, but decide from parsed hostname and never weaken TLS. */
export function postgresPoolOptions(target: string, ca?: string): pg.PoolConfig {
  const url = new URL(target);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname) throw new Error('Invalid PostgreSQL URL.');
  const host = url.hostname.toLowerCase();
  const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host) || host.endsWith('.svc.cluster.local');
  for (const key of ['ssl', 'sslcert', 'sslkey', 'sslrootcert']) if (url.searchParams.has(key)) throw new Error('Use explicit database CA settings, not URL SSL overrides.');
  const modes = url.searchParams.getAll('sslmode');
  if (modes.length > 1 || (modes.length && !['disable', 'require', 'verify-ca', 'verify-full'].includes(modes[0]))) throw new Error('Ambiguous or weak database TLS mode.');
  if ((!local || ca) && modes[0] === 'disable') throw new Error('Remote database TLS cannot be disabled.');
  // node-postgres reparses URL sslmode; remove it so it cannot replace the CA.
  url.searchParams.delete('sslmode');
  const tls = modes[0] !== 'disable' && (!!ca || !!modes.length || !local);
  return { connectionString: url.toString(), ssl: tls ? { rejectUnauthorized: true, ...(ca ? { ca } : {}) } : false,
    max: 20, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000, allowExitOnIdle: false };
}
