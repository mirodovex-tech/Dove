# Dove — security and button-safety audit, pass 1

Base: 581c81a. Local authorized source review and in-process/browser tests only. NOT a complete line-by-line audit, NOT an infrastructure penetration test, NOT a security certification. No production attacks, real customer data, paid AI or external provider mutations.

## Confirmed findings and repairs

### A1 — High, conditional: identity linking by email
`backend/src/middleware/auth.ts` automatically associated an unlinked Clerk subject with an existing Dove user by a matching email. A signed/custom email claim was accepted without checking the primary email's verification status. Provider configuration determines exploitability; no real Clerk compromise or production exploitation is established.

Local provider-mocked regressions reproduced access to the existing synthetic user's account and provisioning from unverified/unavailable profile scenarios. Repaired by requiring a server-verified primary email for new provisioning, failing closed when unavailable, and NEVER linking an existing user by email alone. Existing exact provider-subject bindings continue working. Compatibility impact: a previously unlinked Clerk account sharing an existing Dove email must use the original sign-in method; automatic merging is intentionally removed. No new account-link feature is claimed.

### A2 — High: refresh rotation race
`backend/src/services/sessions.ts` checked revocation before a transaction but unconditionally updated a stale session inside it. Two concurrent stale snapshots produced two successful token pairs in a local regression.

Repaired with a transactional compare-and-set constrained by session ID, null revokedAt and future expiry, RETURNING a consumed row; no replacement is inserted if no row was consumed. Exactly one concurrent attempt succeeds. Existing refresh replay behavior retained. Multi-replica validation against the actual hosted PostgreSQL remains a release gate; tests use isolated PGlite PostgreSQL semantics.

### A3 — Medium: misleading deletion outcome
Success email was attempted BEFORE the deletion transaction. Repaired by notification after durable deletion, and notification failures do not turn completed deletion into a failed API response. Tests inject transaction failure (account survives, no success mail) and email failure (deleted account, successful API response). Notification remains best-effort, not a durable outbox/exactly-once guarantee. Security email audit retention still needs privacy/retention review.

### A4 — Medium: sign-out only cleared client state
The visible web sign-out removed the local bearer token but never asked the backend to clear its HttpOnly cookie or revoke sessions. Browser cookie authentication could remain active.

Added authenticated POST `/api/v1/auth/logout-current`, clearing cookie and transactionally invalidating existing Dove JWTs/refresh sessions. Existing older refresh-token logout API preserved. Sign-out intentionally ends existing Dove sessions on all devices (tooltip discloses this); provider-wide Clerk logout is not claimed. Clerk access also checks the local invalidation cutoff. Expired/unauthorized credentials still receive a cookie-clear response; client handles 401 as locally signed out. Other server failures keep the user visibly signed in with a retry message. A ref guard prevents duplicate button writes; microphone stops before sign-out. Password recovery's local state reset remains separate.

### A5 — Medium/defense-in-depth: CSRF/auth parser mismatch
CSRF guard treated ANY Authorization header as explicit token auth, while authentication fell back to cookie for unsupported/empty values. Shared parsing now uses actual nonempty recognized bearer/custom credentials in both places; cross-site cookie mutations lacking Origin but marked Sec-Fetch-Site: cross-site are rejected. Local malformed-header and no-Origin tests assert denial and no created habits. Browser exploitability of arbitrary custom headers also depends on CORS; this test does not claim a browser CORS bypass.

### A6 — Low/reliability: malformed API responses
A validation `details` array containing null/primitive entries could throw while constructing the user-facing error. A 200 HTML proxy fallback could be passed to components as successful typed data. Guarded error-detail entries and reject unexpected string responses with a controlled ApiError. Valid 204 stays supported. React text rendering and explicit-action approval remain unchanged.

## Evidence and scope
- Before-fix local regression run reproduced identity and refresh defects (4 assertion failures); test reporter then exhausted its heap while printing a mocked database argument for another failure. Reporter assertion narrowed to call count; the initial run is NOT a completed suite result.
- Focused regressions pass after repair; final full-suite/build/browser results to be recorded in audit-results.json after execution.
- 74 selected private-route probes (37 method/path combinations, absent/forged credentials) denied; zero external requests. Includes habits, today, memory, workouts, connectors, calendar and WhatsApp excluding public callbacks/webhooks/calendar feed. This is not every endpoint/input combination; a 400 with empty input alone is not proof of correct authorization for valid requests. Details: private-route-probes.json.
- Existing security regressions cover SQL injection, prototype pollution, IDOR, JWT tampering, refresh replay, SSRF address variants, ICS/CSV injection, cyclic habit stacking, rate limits, body limits, disguised upload content, token invalidation, password reset, CORS and webhook signature replay. All pass claims must refer to the final run result, not just source presence.
- source-inventory.json records all source file hashes/line counts and pattern-screen leads. This does NOT label every line manually reviewed or secure.

## Formatting approach
Pinned isolated Prettier tooling and root configuration. Keep security repairs in a separate commit from mechanical formatting. Hand-maintained first-party source/tests formatted; imported Swishy scene/player/motion files and generated data ignored to preserve prior constraints. Formatting is not a semantic correctness or security proof.

## Still required
1. Continue manual source review, especially payment state transitions, raw SQL/authZ in each route, upload/object ownership, OAuth redirects, privacy/deletion cascades and AI tool-to-action boundaries.
2. Review deployed identity provider configuration, authorized parties, session lifetimes, proxy trust, rate-limit distribution and secrets handling (without exposing credentials).
3. Real Android/Edge/microphone and accessibility tests; exhaustive reachable button matrix is not complete.
4. Expanded history/secret checks, independent external penetration test, restore drill, observability and release verification. No scanners against production authorized in this pass. Current tracked-text pattern screen has no candidates, but is not a complete secret/history audit.
5. Deliberate failures tested may log synthetic 500 errors; distinguish those from unexpected regressions. Never include real private messages/secrets in audit evidence.

## Deployment
No push or deployment authorized/performed for this audit batch. Backend and frontend sign-out changes must be deployed together; otherwise new sign-out calls would receive 404 on old backend. No migrations, flags, pricing or WhatsApp sending changes. Rollback must consider that removing the fixes reopens confirmed weaknesses.


## Final pass-1 verification receipt

| Check | Result |
| --- | --- |
| Backend full suite, final sequential run | **754/754 passed, 57 files, no unhandled errors** |
| Frontend full unit suite | **82/82 passed** |
| Backend TypeScript + build | PASS |
| Frontend TypeScript + production build | PASS; existing large-chunk warning remains |
| Private route credential probes | **74/74 returned 401**, no external requests |
| Sign-out browser suite | PASS at 390/1280px: failure/retry, duplicate clicks, cookie clear, old JWT denial |
| Workspace feature browser suite | PASS at five widths |
| Workspace navigation browser suite | PASS at six widths |
| Immersive/voice browser suite | PASS at six configurations including reduced motion |
| Google account linking / connector action browser suites | PASS at two widths each (mocked Google/provider transport) |
| WhatsApp customer availability / restricted operator browser suites | PASS: eight customer cases and two isolated operator flows |
| Prettier check | PASS using documented tooling script |
| Source inventory | 289 files; 65,065 lines before formatting, 77,226 after formatting |
| JSX button inventory | 143 static declarations; NOT all individually exercised |
| Tracked-text secret pattern screen | 564 files, zero candidates across four narrow patterns; no history/environment reads |

### Dependency findings — residual issues remain
The earlier production-only audit was insufficient for development tools. Expanded backend audit initially reported **4 high and 5 moderate** findings. Updating the existing Wrangler development dependency within its allowed major version resolved the high findings. Installed Wrangler is 4.173.1; CLI version smoke passed. No existing production package versions changed. Frontend full dependency audit reports zero advisories. Backend production-only dependencies remain without reported advisories, but the full tree still has **four moderate development-only findings** along drizzle-kit -> @esbuild-kit/esm-loader -> core-utils -> esbuild.

Do not use `npm audit fix --force`: the proposed fix downgrades drizzle-kit across incompatible versions. A narrowly scoped transitive override was attempted, but npm retained an invalid old nested dependency; that override was removed and the final dependency tree validated. No invalid override is committed. Retained development-server advisory is NOT marked fixed. Until an upstream/validated replacement is chosen, do not expose drizzle-kit Studio/esbuild development servers to untrusted networks or browse untrusted sites while such a development server is running. Full migration-tool and alternate Cloudflare deployment compatibility remain unverified; no database migrations were generated/applied against a live service.

### Failed runs and why they are not the final result
The initial combined backend/browser run had worker exits/timeouts under sandbox resource contention, plus a real API route-contract snapshot mismatch caused by adding `/auth/logout-current`. The expected API route list was updated without relaxing auth assertions. Full backend rerun, executed alone, passed all 754 tests. Final backend run after dev tooling updates also passed all 754; all selected browser suites then passed sequentially. No timeout thresholds or security assertions were weakened. Prettier required a second formatting pass on 11 files; the final check passes. Supporting canonical JS/CSS comparison found mostly identical output plus reviewed JSX whitespace/CSS numeric spelling differences and the explicit new route expectation; it is not a formal proof of equivalence.

### Commit/rollback map
- **ad46e9f**: security repairs, new regressions and quality configuration. Parent rollback source: **581c81a**.
- **70a7315**: formatting, plus expected API route list update. Revert independently if formatting causes an issue; do not remove security fixes accidentally.
- **6addbba**: development-tool lock refresh and inventories.
- No push or production deployment performed for this audit. Backend/frontend sign-out must ship together. Prefer a targeted corrective commit over reverting a security repair. Inspect later dependencies/conflicts before any revert.

### What remains unverified
A full manual line-by-line audit of ~65k original lines and exhaustive execution of 143 button declarations is **not complete**. Neither are infrastructure penetration testing, real provider/Android behavior, historical OAuth binding integrity, deployment secret configuration, full privacy/deletion-storage retention or multi-replica PostgreSQL race behavior. Existing Clerk bindings created under the previous policy require review if that identity integration was enabled; do not bulk-delete or silently relink them. Current live production behavior was not attacked or altered. **Do not describe this pass as hack-proof or fully production-certified.**

Raw local evidence: `/home/user/security-audit/`; reproducible tests and inventories are in this repository.
