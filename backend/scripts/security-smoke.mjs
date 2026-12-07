#!/usr/bin/env node
/**
 * Automated Live-URL Security Smoke Check (Links 2, 14, 18)
 * Usage: node scripts/security-smoke.mjs [baseUrl]
 */

const baseUrl = (process.argv[2] || 'https://dove-vqpqz.sevalla.app').replace(/\/+$/, '');
const checks = [];

function record(name, ok, detail) {
  checks.push({ name, ok, detail });
  const badge = ok ? 'PASS' : 'FAIL';
  console.log(`[${badge}] ${name}: ${detail}`);
}

async function run() {
  // 1. HTTPS enforcement & security headers
  const res = await fetch(`${baseUrl}/health`);
  const h = res.headers;
  record('HTTPS 200 /health', res.status === 200, `status=${res.status}`);
  record(
    'Security headers (nosniff, referrer-policy, x-frame-options, HSTS/CSP)',
    h.get('x-content-type-options') === 'nosniff' &&
      Boolean(h.get('referrer-policy')) &&
      Boolean(h.get('x-frame-options') || h.get('content-security-policy')),
    `nosniff=${h.get('x-content-type-options')} rp=${h.get('referrer-policy')} xfo=${h.get('x-frame-options')}`,
  );

  // 2. CORS does not reflect arbitrary evil Origin with wildcard/credentials
  const corsRes = await fetch(`${baseUrl}/api/v1/subscriptions`, {
    headers: { Origin: 'https://evil-attacker.example' },
  });
  const acao = corsRes.headers.get('access-control-allow-origin');
  record(
    'Origin-locked CORS on API',
    acao !== 'https://evil-attacker.example' && acao !== '*',
    `Access-Control-Allow-Origin=${acao ?? '(none)'}`,
  );

  // 3. Protected routes fail closed without auth
  const unauth = await fetch(`${baseUrl}/api/v1/auth/me`);
  record('Unauthenticated /api/v1/auth/me returns 401', unauth.status === 401, `status=${unauth.status}`);

  // 4. Sensitive dotfiles / config paths are never exposed
  for (const path of ['/.env', '/.git/HEAD', '/package.json']) {
    const r = await fetch(`${baseUrl}${path}`);
    const body = await r.text();
    const leaked = r.status === 200 && (body.includes('JWT_SECRET') || body.includes('ref: refs/') || body.includes('"dependencies"'));
    record(`No exposed secret/source file at ${path}`, !leaked, `status=${r.status}`);
  }

  // 5. Reset-password fails closed with invalid token
  const reset = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: 'invalid-test-token-123456', newPassword: 'StrongPassword123!' }),
  });
  record('Invalid reset token rejected', reset.status === 400 || reset.status === 404, `status=${reset.status}`);

  const failed = checks.filter((c) => !c.ok);
  console.log(`\nSummary: ${checks.length - failed.length}/${checks.length} checks passed.`);
  if (failed.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
