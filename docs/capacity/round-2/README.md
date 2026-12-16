# Dove API capacity — isolated baseline, round 2

**Decision: not capacity-certified for public scale.** The application handles the tested core workload, but AI saturation and core latency growth are visible. No traffic was sent to production in this round. Paid provider budget: **US$0**. No provider, cloud, database or quota settings changed.

## Authorization and provenance
Owner requested API capacity testing for product readiness, selected all workload categories, then delegated the production choice and explicitly chose US$0 for paid tests. We chose isolated load only. Application source: deployed release `9816f7a2709ce74bf8d752d43ad79f38f6b43228`. New files are isolated test tooling/evidence only; no application runtime edits, push or deployment.

Both tests ran sequentially using real loopback HTTP sockets and a new in-memory PGlite database with app migrations. The child bootstrap strips cloud/provider/database environment credentials; the network fence allows only owned loopback paths. External network attempts: **0**. Reports contain synthetic counts/timing only; no access tokens/passwords/response bodies.

## Core API result
64 synthetic accounts, 320 habits, 9,600 historical check-ins. Authenticated requests exercise real JWT/user lookup. Core read mix: account profile, habit list, Today and check-in history. Mixed workload is 75% reads and 25% partial check-in upserts; it does not measure completed-check-in reward transactions. These are closed-loop sweeps; concurrency is outstanding HTTP requests, **not simultaneous active users**. Each main phase has 512 requests. Data and caches warm across phases; order is fixed, not randomized. The database, API and generator share one process.

| Phase | In-flight ceiling | Requests | Valid successes | Success throughput / second | Successful p95 |
|---|---:|---:|---:|---:|---:|
| read-c1 | 1 | 512 | 512 | 174.9 | 8.94 ms |
| read-c4 | 4 | 512 | 512 | 187.5 | 29.09 ms |
| read-c8 | 8 | 512 | 512 | 191.6 | 62.18 ms |
| read-c16 | 16 | 512 | 512 | 183.4 | 133.09 ms |
| read-c32 | 32 | 512 | 512 | 205.5 | 199.09 ms |
| read-c64 | 64 | 512 | 512 | 176.7 | 1393.98 ms |
| mixed-c1 | 1 | 512 | 512 | 164.1 | 7.88 ms |
| mixed-c8 | 8 | 512 | 512 | 168.5 | 65.19 ms |
| mixed-c32 | 32 | 512 | 512 | 169.4 | 247.01 ms |
| login-c4 | 4 | 16 | 14 | 42.8 | 143.97 ms |
| recovery | 4 | 256 | 256 | 203.5 | 27.33 ms |

**4,880 timed requests: 4,878 validated successes, two intentional login rate-limit responses; zero transport failures or 5xx.** A separate preflight login consumes one of the 15/IP/minute slots: of the 16 timed logins, 14 succeed and two return RATE_LIMITED. Those two responses are **not successful sign-ins** and are not included in successful throughput/latency. We did not bypass the limiter. All responses count toward attempted requests.

Core read throughput flattens while p95 rises sharply at 64 outstanding requests. That is a local saturation warning, not proof that 64 real users is the product's limit. The roughly 27 seconds of aggregate timed phases are exploratory sweeps, **not a sustained/soak benchmark**. Per-endpoint latency/status breakdowns are in core-results.json. Recovery passed at four in flight.

## Simulated AI result
Configured real AI routing/validation and admission code, with three synthetic slots sharing one loopback upstream and credential. Fixed stub delays and token counts; no actual model generation, STT or TTS. Current admission ceiling is eight simultaneous AI workflows per process; this is a safety configuration, not a measured provider entitlement.

| Phase | Planned arrivals | HTTP attempted | Useful chat replies | Other outcomes | Successful-chat p95 |
|---|---:|---:|---:|---|---:|
| steady | 72 | 72 | 60 | health_ok: 12 | 68.78 ms |
| burst | 192 | 64 | 8 | generator_dropped: 128, health_ok: 8, admission_rejected: 48 | 379.85 ms |
| slow-provider | 96 | 96 | 54 | health_ok: 12, admission_rejected: 30 | 422.56 ms |
| duplicate-user | 48 | 48 | 1 | user_busy: 47 | 244.8 ms |
| provider-429 | 48 | 48 | 0 | health_ok: 6, provider_failure: 3, circuit_rejected: 39 | N/A — no useful reply |
| provider-outage | 48 | 48 | 0 | health_ok: 6, provider_failure: 3, circuit_rejected: 39 | N/A — no useful reply |
| provider-deadline | 8 | 8 | 0 | health_ok: 2, provider_failure: 6 | N/A — no useful reply |
| format-repair | 36 | 36 | 30 | health_ok: 6 | 83.03 ms |
| recovery | 48 | 48 | 42 | health_ok: 6 | 59.03 ms |

The 192-arrival burst sent only 64 requests because of the driver cap: eight health checks, eight successful chats and 48 app-admission rejections. **128 were generator-dropped, never sent.** Do not claim 192 simultaneous requests were tested. In the slow-provider phase, 54 chats succeeded, 30 were rejected and 12 health checks succeeded. Healthy checks are not useful chat service.

Injected upstream 429/outage/deadline tests fail boundedly, circuits suppress repeated calls, marker checks find no crossed replies, and actual client-disconnect lease/recovery checks pass. Format-repair uses two synthetic calls per useful reply: account for that amplification in real provider budgets. Recovery phase has 42/42 successful chats plus six health checks. Circuit clocks are advanced and healthy preflights run between fault scenarios: this is **not wall-clock cooldown recovery measurement**.

## Failed/initial runs retained
Initial core harness completed reads/writes but stopped before recovery when it treated expected same-IP login throttling as an unexplained error. A duplicate preliminary run occurred after a wrong-working-directory edit failed. Neither run is reported as fully passed. Fixed the **harness classification only**, retained rate-limiter code/thresholds, strengthened Today ownership checks, spread endpoint assignments across synthetic accounts, and reran successfully. Then increased core phases from128 to512 requests to reduce the noise of tiny samples. Raw earlier reports and logs remain local. Existing capacity harness regression tests:8/8 PASS; capacity TypeScript check PASS; core bootstrap rejects an arbitrary external target before app import. No whole-app regression rerun is claimed for these tooling-only changes.

## Product-readiness gates and next recommended work
1. **Dedicated staging with hosted PostgreSQL and production-equivalent instance limits.** No production customer data/credentials. Record CPU/RAM/replicas/connection pool and provider quotas; use an independent generator. Do not create paid infrastructure without approval.
2. Agree a launch SLO before optimizing: proposal, not an achieved promise, is core p95<500ms, p99<1s, unexpected errors<1% at the agreed sustained load. AI requires separate first-token/first-audio and complete-useful-answer SLOs plus an explicit acceptable overload rate.
3. Run at least a 15–30 minute staged soak and repeatable open-loop ramp with generator drops/lag, DB pool/locks, CPU/RAM, route mix, heavy histories, fairness and recovery. Longer tests require separately approved request/resource ceilings.
4. Investigate core list/history query volume and pagination at larger histories, then benchmark any changes. Do not remove admission or increase concurrency blindly.
5. Audit shared limits across replicas: local eight-workflow admission and local login throttles are not a distributed global capacity control. Preserve per-user isolation and cost limits.
6. Real AI/voice capacity remains **not tested**. Before spending: verify provider/model pricing and RPM/TPM/concurrency, get a new explicit spend/call cap, use dedicated synthetic test identities and enforce a hard accounting gate for all retries/fallbacks. Current budget is zero. Voice browser/STT/TTS/network timing needs its own test; stub chat latency is not voice latency.
7. Production checks, if later chosen, begin at an agreed small read-only ceiling with stop conditions, not an uncontrolled search for a breaking point. Authenticated production load remains unperformed.

## Reproduce safely
From backend, with Node22 and dependencies installed:

```sh
node scripts/capacity/core-run.mjs
node scripts/capacity/run.mjs --profile standard
npx tsc --noEmit -p scripts/capacity/tsconfig.json
npx vitest run tests/capacity-harness.test.ts
```

Both runners reject external targets. Core ceiling:5,000 requests including excluded preflights (current plan4,880 timed+6preflight),64 in flight,5s client timeout,180s parent wall. The core runner stops the ramp at the end of a phase on any unexpected error; in-flight work is bounded and it never changes production settings. Use Ctrl+C to stop. A nonzero exit, RUNNING, HARNESS_FAILED or missing report is incomplete/failure, never a pass.

## Change/rollback
Only core-run.mjs, core-runner.mts and this evidence bundle were added. Remove/revert their tooling commit to roll back. No schema migrations, runtime limits, provider settings or billing changes. Original AI harness preserved. Backend production release remains9816f7a until explicitly changed.
