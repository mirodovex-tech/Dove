# Dove OS & Dove Waitlist — Multi-Phase Security Audit Report

**Audit Methodology:** Cloudflare `security-audit-skill` (Reconnaissance -> Coverage-Led Hunting -> Independent Verification -> Schema-Validated Reporting) + 18-Point Production Security Checklist + 3-Layer SQLi/XSS Defense.
**Date:** 2026-12-07
**Scope:** `/home/user/habit-tracker/backend`, `/home/user/habit-tracker/frontend`, `/home/user/dove-waitlist`

## Executive Summary

| Severity | Finding | Status | Verification |
| --- | --- | --- | --- |
| **High** | Token Store Redemption Double-Spend Race (`dove-tokens.ts`) | **Remediated** | `db.transaction` + `SELECT ... FOR UPDATE`; 5-way race test passes (`1` success, `4` 400s) |
| **High** | Stale Access JWTs Survived Password Change (`middleware/auth.ts`, `auth.ts`) | **Remediated** | Migration `0007` adds `users.token_valid_after`; pre-change JWT rejected immediately (`401`) |
| **Medium** | Production `CORS_ORIGINS` Wildcard Default + Missing Cookie CSRF Guard (`config.ts`, `app.ts`) | **Remediated** | Explicit origin allowlist in production + `403 CSRF_ORIGIN_REJECTED` on cross-origin cookies |
| **Medium** | Missing `<= 30m` Expiring Single-Use Password Reset Flow (`auth.ts`, `0007`) | **Remediated** | Added `/api/v1/auth/forgot-password` & `/reset-password` (SHA-256 hashed, 30m TTL, uniform 200) |
| **Low** | IP Spoofing via `x-forwarded-for` Precedence + Non-Atomic Referral + Waitlist `existsSync` | **Remediated** | Prefer `cf-connecting-ip`, atomic `WHERE referred_by_user_id IS NULL`, `statSync().isFile()` |

## Clean / Verified Controls

- **Secrets & Git History:** `0` hardcoded secrets across full git history (`habit-tracker` & `dove-waitlist`).
- **Database & SQL Injection:** `0` `sql.raw`/`exec(` calls; Drizzle parameterized queries + Zod schema validation + text sanitization (`sanitizeText`), verified with SQLi/XSS fuzz tests.
- **Client XSS & Storage:** `0` `dangerouslySetInnerHTML`, `.innerHTML`, `eval`, or unsafe `window.open` sinks in `frontend/src`.
- **SSRF, R2 & Payments:** DNS-rebinding SSRF check (`assertSafeIcsUrlWithDns` + `redirect: 'error'`) in `calendar.ts`; R2 magic-byte + `users/${user.id}/` prefix isolation in `storage.ts`; Stripe/Flutterwave webhook HMAC signature + idempotency dedup + ownership checks in `subscriptions.ts`.
- **Dependencies:** `npm audit --omit=dev` -> `0` vulnerabilities in `habit-tracker/backend` (fixed `@stablelib/ed25519`) and `dove-waitlist`; `tar@7.5.24` in `frontend` exists solely inside build-time `@capacitor/cli`.
