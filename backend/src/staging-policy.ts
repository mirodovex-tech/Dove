import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';

const digest = (s: string) => createHash('sha256').update(s).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

export function validateStagingEnvironment(env: Record<string, string | undefined>) {
  if (env.DOVE_ISOLATED_STAGING !== 'true' || env.NODE_ENV !== 'production' || !env.JWT_SECRET || env.JWT_SECRET.length < 48 || !env.DATA_ENCRYPTION_KEY || env.DATA_ENCRYPTION_KEY.length < 48 || !env.STAGING_GATE_SECRET || env.STAGING_GATE_SECRET.length < 32 || env.TTS_PROVIDER !== 'browser') throw new Error('Incomplete isolated staging configuration.');
  for (const [key, value] of Object.entries(env)) {
    if (!value) continue;
    if (/^(GOOGLE_|RESEND_|STRIPE_|FLUTTERWAVE_|CLERK_|AWS_|ALERT_|YOUTUBE_|VOICEBOX_|GROQ_|GEMINI_|OPENAI_|ELEVENLABS_|CARTESIA_|SPEECHMA_|CLOUDFLARE_)/.test(key) || key === 'DATABASE_URL' || key === 'DB_URL' || (key.startsWith('AI_') && !(key === 'AI_ENABLE_FREE_FLEET' && value === 'false')) || (key.startsWith('TTS_') && key !== 'TTS_PROVIDER')) throw new Error(`Live integration configuration forbidden in staging: ${key}`);
  }
}

/** Defense in depth. This is an application-level fetch guard, not a network firewall. */
export function disableStagingFetch() {
  globalThis.fetch = async () => { throw new Error('Outbound HTTP is disabled in isolated staging.'); };
}

/** Separate cookie so Dove's normal Bearer authentication remains unchanged. */
export function createStagingBoundary(secret: string) {
  if (secret.length < 32) throw new Error('A strong staging access secret is required.');
  const app = new Hono();
  const cookieName = '__Host-dove_staging';
  // Cookie is not the access password; rotation invalidates existing access.
  const cookieValue = createHash('sha256').update('dove-staging-cookie-v1:' + secret).digest('base64url');
  let attempts = 0, windowStart = 0;
  app.use('/__staging', bodyLimit({ maxSize: 2048 }));
  app.use('*', async (c, next) => {
    c.header('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob: data:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'");
    c.header('Cache-Control', 'no-store'); c.header('X-Robots-Tag', 'noindex, nofollow, noarchive'); c.header('Referrer-Policy', 'no-referrer');
    if (c.req.path === '/health' && c.req.method === 'GET') return c.json({ status: 'ok', environment: 'isolated-staging' });
    if (c.req.path === '/__staging' && c.req.method === 'GET') return c.html('<!doctype html><meta name="viewport" content="width=device-width"><title>Dove private staging</title><style>body{font:18px system-ui;background:#101321;color:#edf0ff;max-width:480px;margin:12vh auto;padding:24px}input,button{font:inherit;padding:12px;width:100%;box-sizing:border-box;margin:8px 0}button{background:#b5a3ff;border:0;border-radius:8px}</style><h1>Dove · Private staging</h1><p>Synthetic data only. Email, payments, Google actions and AI are disabled. This is not your live account.</p><form method="post" action="/__staging"><label>Staging access password<input type="password" name="password" autocomplete="current-password" required maxlength="256"></label><button>Enter staging</button></form>');
    if (c.req.path === '/__staging' && c.req.method === 'POST') {
      const origin = c.req.header('origin');
      let originMatches = !origin;
      try { if (origin) originMatches = new URL(origin).host === c.req.header('host'); } catch { /* opaque/malformed origins are not automatically trusted */ }
      // Chromium may send Origin:null for same-origin forms with no-referrer.
      // Accept that browser case only with Fetch Metadata proving same-origin.
      if (origin === 'null' && c.req.header('sec-fetch-site') === 'same-origin') originMatches = true;
      if (!originMatches) return c.text('Cross-origin access rejected.', 403);
      if (Number(c.req.header('content-length') ?? 0) > 2048) return c.text('Too large.', 413);
      if (Date.now() - windowStart > 60_000) { attempts = 0; windowStart = Date.now(); }
      if (++attempts > 10) return c.text('Try again in one minute.', 429);
      const body = await c.req.text();
      if (body.length > 2048) return c.text('Too large.', 413);
      const password = new URLSearchParams(body).get('password') ?? '';
      if (!same(password, secret)) return c.text('Staging access rejected.', 401);
      setCookie(c, cookieName, cookieValue, { httpOnly: true, secure: true, sameSite: 'Strict', path: '/', maxAge: 3600 });
      return c.redirect('/', 303);
    }
    if (!same(getCookie(c, cookieName) ?? '', cookieValue)) {
      if (c.req.method === 'GET' && c.req.header('accept')?.includes('text/html')) return c.redirect('/__staging', 303);
      return c.json({ error: { code: 'STAGING_ACCESS_REQUIRED', message: 'Private staging access is required.' } }, 401);
    }
    if (c.req.path === '/__staging/logout' && c.req.method === 'POST') { deleteCookie(c, cookieName, { path: '/', secure: true }); return c.redirect('/__staging', 303); }
    if (/^\/api\/v1\/(connectors(?:\/|$)|auth\/google(?:\/|$)|subscriptions(?:\/|$)|system\/(?:aws|test-email)(?:\/|$)|storage(?:\/|$))/.test(c.req.path)) return c.json({ error: { code: 'STAGING_SIDE_EFFECT_BLOCKED', message: 'This integration is disabled in isolated staging.' } }, 503);
    await next();
  });
  return app;
}
