# Dove stress hardening v1 — reviewed release

## Release scope

User explicitly authorized further hardening, app-focused bug review, push and deployment to the main Sevalla app. This release builds on production `8a6beb5`, harness `16f92aa` and upstream resilience `877e76d`. The earlier harness/resilience documents describe their historical local-only milestones; this release incorporates them. Actual hosted status/commit/deployment must be read from the final deployment receipt, not inferred from this document.

No purchases, paid operator AI calls, production load generation, schema migrations, subscription/billing changes, key rotation, production data edits, or staging deployment are part of this release. Existing startup migrations are unchanged; no migration files were added or edited. Prior code/deployment is retained as the code rollback point. A code rollback does not roll back data.

## Findings fixed

1. **Provider alias amplification:** same-origin/exact-credential grouping, circuit breakers and independent eligible fallback from resilience v1. Fast remains at most two candidate attempts, Auto/Deep three; compatibility/repair/tool rounds can still create extra wire calls.
2. **Workflow count did not bound actual provider fanout:** each inferred upstream group now admits at most **8 active routed operations**, including fanout from simulations. Capacity rejection is `503 AI_UPSTREAM_BUSY`, distinct from a circuit pause. No queue grows behind the gate. Active permits decrement even when a stale circuit generation finishes, while old completions cannot close a newer circuit. This is local routed-operation admission, not a verified remote RPM/TPM/token/cost cap.
3. **Voice had no concurrent-work boundary:** shared service gate caps unique buffered/streaming TTS at **8**, including background service entry points. HTTP voice work caps at **16 total / 2 per user**, leaving room for the client's one-clip prefetch. STT has a separate **4 total / 1 per user** lane. Rejected work returns safe busy errors with Retry-After; no unbounded queue.
4. **Streaming leases could otherwise end at headers or hang on abandoned bodies:** voice permits follow actual reads/EOF/cancellation, with 15-second idle, 60-second lifetime and 8 MiB stream limits. Cancellation must settle before releasing local permits; a non-cooperative source retains its permit rather than allowing unlimited replacement work. Local cancellation does not establish that the provider stopped computing/billing.
5. **Warm-up fanout:** Edge metadata warm-up counts pending connections, not just completed sockets, and caps the pool plus pending work at two. Background speech synthesis is Edge-only, best effort and has its own two-work lane; paid providers no longer receive speculative first-sentence synthesis for text-only replies. Foreground synthesis remains subject to the service gate. Warming may be skipped under load.
6. **SSE output backpressure:** one outstanding write and no growing application queue; optional stage/ping/provisional events can be dropped under backpressure. Checked performance-plan and final-result frames remain required. Each write has a 5-second timeout and a 256 KiB data cap. Slow transports are aborted without prematurely releasing running assistant work. Clients still must use checked final output for speech/actions.
7. **Upstream response memory bounds:** count actual bytes before JSON/audio parsing, not merely Content-Length. AI JSON and SSE input are capped at 2 MiB, provider audio/voice JSON at 8 MiB, STT result bodies at 64 KiB. Buffered Edge chunks are capped too. Oversized data is rejected/cancelled rather than accumulated indefinitely.
8. **Counter growth and repeated full scans:** AI minute/day buckets now prune at most once per minute and have 100k-key bounds. Deep and monthly usage counters have retention longer than their respective periods and bounded storage. Active quotas are not evicted to admit new identities; saturation fails closed. Auth attempt buckets are bounded and password-heavy routes have a four-worker lane. These counters still reset on process restart and are not distributed quotas.
9. **Audio upload contract mismatch:** ordinary JSON remains 100 KiB, but the exact transcription route authenticates and acquires STT admission before accepting up to 8.1 MB of JSON, matching the existing base64 schema. Invalid base64 is rejected. The ordinary cap is not relaxed for other endpoints.
10. **Error information exposure:** STT/TTS errors no longer return provider response bodies, and SSE unexpected exceptions no longer return raw internal exception text. Safe AppError codes/messages remain. This is not a complete privacy review of all existing logging.
11. **Alert amplification:** unexpected-error webhook dispatch is single-flight, at most once a minute, with a 3-second fetch deadline; an exception storm no longer starts an unbounded storm of outbound alert requests. Server-side error logs remain available, and notification delivery is not guaranteed.
12. **Frontend error contract:** the API client reads the backend's nested error code correctly and retains bounded numeric Retry-After as metadata, without automatically replaying requests/actions.
13. **Runtime/build/shutdown:** container images move from Node 20 to supported Node 22; local tests/builds ran on Node v22.24.0. Backend-only Docker installs respect the existing script-free dependency install requirement. Docker ignore rules exclude local env files, data, dependencies and generated reports. HTTP receiving/idle socket limits are configured, and shutdown rejects new work, drains existing connections and has a 30-second last-resort exit. An interrupted external action must still be reconciled before retry.

## Validation observed

- Node 22 backend typecheck, build and harness typecheck passed.
- Full backend: **659 tests / 48 files passed**, including 31 resilience tests and 21 additional stress-hardening tests.
- Frontend typecheck/build and **53 unit tests passed** (3 new API error-contract tests).
- Built UI mocked-browser review at **374, 390, 768, 1280 px**: voice controls, final recognition dispatch, checked voice chunking/prefetch, close/cancel/stale-result handling, error recovery and no auto microphone before opening checked; zero page errors. Presence behaviour smoke passed. Real audio decode/playback used synthetic audio; recognition/provider APIs were mocked.
- Stress tests include 1000 gate contenders, 40 simultaneous same-group routed operations (8 workers / 32 busy rejections), 10,000 optional SSE events with one pending write, asynchronous stream cancellation, byte caps, no quota-reset eviction, large authenticated STT bodies, safe error messages and alert coalescing.
- Final isolated standard harness: `2026-12-14T07-32-23-794Z-standard`, all 13 behavioural checks passed. Run IDs use the sandbox clock, not the trusted calendar date. No real provider was contacted.
- Selected synthetic outcomes: steady60/60 useful chat replies; slow54/84 useful with30overload; burst8useful/48overload plus8health (128 extra planned arrivals were driver-dropped, not sent); same-user1useful/47rejections; rate limit42chats→3upstreamfailures+39circuitpauses with3stubcalls; outage same; deadline6chats→6failed calls; repair30chats→60calls/30useful; recovery42/42 useful.
- Compared with baseline, rate-limit/outage stub calls decreased84→3 (96.4%) but useful replies during those failures remained zero. This is protection, not restored availability or a production savings guarantee.
- Actual isolated built-server startup/readiness and SIGTERM smoke on Node22: ready200, clean exit0 in32ms after signal in the selected no-inflight case. This does not prove long-running external actions finish inside the drain deadline.
- Registry audits: backend production dependency tree0findings, frontend production dependency tree0findings; full backend tree9findings (5moderate/4high) in development tooling. No lockfile/dependency version change or force-audit fix was performed. An audit is not a complete application security certification.

## Packaging follow-up

The first cloud build (`7bca82c6-5e16-474e-b514-a83c43941d3f`, commit `3915d3c`) failed before rollout: the new blanket `**/data` Docker exclusion also removed required frontend source JSON. The correction scopes the root exclusion to `backend/data` and backend-only context to `data`. Required frontend source data stays in the context. This build failure was not a passed hosted release. A focused packaging regression check and rebuild accompany the corrected commit.

## Deployment gates and rollback

- Verify remote main still matches reviewed base before a normal fast-forward push; never force-push over another release.
- Deploy only main app `5c33b8a2-7a1f-41ab-a531-95326625fe27` (`https://dove-vqpqz.sevalla.app`), with existing auto-deploy disabled. Confirm success and exact commit via Sevalla, then hosted health/ready and static asset hashes.
- Run read-only hosted browser smoke with non-GET requests intercepted. No production login, model/STT/TTS request, user mutation or load test is needed for this verification.
- Prior rollback point: commit `8a6beb582ff9fc3efa0a4fba5bd226a1c2a6c11b`, deployment `44d251a3-86f3-419a-89f0-e2296e6df7e2`. For rollback use the platform's verified redeploy facility or a reviewed normal revert release; do not force-reset shared main. Data is not rolled back by code rollback.

## Honest remaining limits and next working week

**Not overload-proof, not certified for50kMAU/concurrent replies, and not a real AI/speech latency measurement.** A server can remain healthy while provider-dependent useful answers are unavailable. The tests do not establish production DB/pool limits or intelligence/action quality under real provider load.

Priority1 — shared atomic cross-replica admission, per-user/provider quota/token reservations and spend reconciliation with lease/idempotency rules; do not just multiply replicas or buy keys. Current origin/key groups are conservative inference, not provider-account identities.

Priority2 — verify actual account RPM/TPM/concurrency/429 semantics and measure real latency/cost using a newly approved bounded call/spend allowance; synthetic tests are not a substitute. Wire operator-only useful-answer/error/rejection/circuit metrics and alerts, not just health liveness.

Priority3 — real PostgreSQL connection/lock/query-timeout and startup migration/seed/cleanup review, backup restore rehearsal, and CA-based TLS verification for external DB connections. Current generic public-PG code permits `rejectUnauthorized:false`; this is a code-review concern, not proof of an exploited production connection. No DB TLS or schema change was rushed into this release.

Priority4 — workflow-wide deadlines and cancellation that never release leases or repeat unknown actions while underlying work persists; reconcile stuck action receipts. Existing provider timeouts and six-tool-round cap are not a strict whole-turn deadline. Audit proxy trust/auth fairness, log redaction and the development-toolchain advisories.

Priority5 — Windows/Edge device recognition test and end-to-end speech timing, bounded approved real-DB/hosted soak/canary, rollback drill, and targeted UI performance work. The lazy MomentsLab chunk remains large (~1.7MB uncompressed); it is not evidence that the main chat bundle is that size. Existing typed/mic interaction tests and body/cancel safeguards do not certify every browser/device.

No new store, infrastructure purchase, billing activation, data cutover, or paid live-model allowance is implied by this plan.
