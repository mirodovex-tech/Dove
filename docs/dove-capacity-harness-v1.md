# Dove isolated capacity harness v1

> **Historical baseline:** this document's harness-only source/validation claims refer to commit `16f92aa`. The subsequent local `resilience-upstream-v1` branch changes AI runtime protection and extends the harness. See [upstream resilience v1](dove-upstream-resilience-v1.md) for current behaviour and limits; neither milestone implies deployment.

## Status and authorization boundary

Built on production source `8a6beb582ff9fc3efa0a4fba5bd226a1c2a6c11b` in the separate local branch `capacity-harness-v1`. This is tooling, **not a production release**. No application runtime source, provider keys, production databases, billing configuration, quotas or hosted infrastructure were changed. No real AI provider calls were made. Existing live-call allowances remain exhausted.

The goal is to expose failure modes before buying or deploying scaling infrastructure—not to claim 50,000 monthly users or simultaneous generations from a mocked test.

## What is exercised

- Actual Node HTTP sockets and Hono application, signed bearer-token verification and user lookup.
- 64 synthetic Plus/chat actors inserted directly into a new in-memory PGlite database; normal app migrations. Registration/password hashing/login throughput is deliberately excluded.
- Actual configured AI client, slot router, JSON response validation/repair, app admission, chat handler and database work.
- A loopback OpenAI-compatible stub. Distinct markers validate reply association; the stub never calls a real model or executes tools.
- Open-loop scheduled arrivals, client concurrency cap, explicit driver drops, request timeout and phase drain checks.
- Health checks mixed into chat traffic. Health success is never counted as useful chat service.
- Steady traffic, burst, slow provider, same-user contention, provider HTTP 429, provider HTTP 503, provider deadlines, malformed-format repair, recovery.
- A separate real HTTP disconnect probe: abort the client only after the stub starts work, expect a same-user 429 while that work is still running, then verify a successful request after completion. This does not assert that upstream computation stops on a browser abort.

## Safe execution

From the repository's `backend` folder:

```sh
npm ci --ignore-scripts
npm run capacity
npm run capacity -- --profile standard
```

Use `npm.cmd` instead of `npm` in Windows PowerShell if execution policy blocks `npm.ps1`.

Only `quick` (default) and `standard` are supported. No URL, database, API key, arbitrary request count or production target argument is accepted. There is no need for a `.env` file or real credentials.

The parent bootstrap starts a child using an allowlist of OS/path environment variables, a temporary empty dotenv file, a synthetic JWT secret, browser-only TTS and disabled free-fleet discovery. It does **not** inherit `DATABASE_URL`, `DB_*`, provider/cloud keys, `NODE_OPTIONS` or dotenv configuration from the invoking shell. The database is explicitly `:memory:`.

Before app/config imports, a process-local fence restricts `fetch` to exact paths on owned ephemeral `127.0.0.1` HTTP ports and intercepts normal Node socket connections. Redirect following is disabled. The app and stub bind only to IPv4 loopback. TTS is explicitly disabled, video lookup throws, and no provider key is supplied to the app's defaults. Denied attempts fail validation and are reported without recording the attempted destination. **This is defensive tooling, not an OS sandbox for hostile imported code.** Dependency installation still needs npm registry access; the fence applies to the test child, not npm.

The workload has 64 actors, at most 64 client requests in flight, 3-second per-client deadlines, stub-client 1-second per-slot deadlines and a 180-second parent wall-clock limit. Do not run a benchmark concurrently with other PGlite suites if comparing timings. Stop with Ctrl+C. A `RUNNING`, `HARNESS_FAILED`, missing report or nonzero exit means an incomplete/failed run, never a pass.

### Profiles

| Phase | Quick planned | Standard planned | Arrival rate | Stub delay |
|---|---:|---:|---|---:|
| Steady | 24 | 72 | 12 HTTP/s | 40 ms |
| Burst | 64 | 192 | Immediate; 64-client cap | 250 ms |
| Slow provider | 32 | 96 | 32 HTTP/s | 400 ms |
| Duplicate user | 16 | 48 | Immediate; one actor | 200 ms |
| Provider 429 | 16 | 48 | 16 HTTP/s | 30 ms |
| Provider outage | 16 | 48 | 16 HTTP/s | 30 ms |
| Provider deadline | 8 | 8 | 4 HTTP/s | 1,300 ms vs 1,000-ms slot deadline |
| Format repair | 12 | 36 | 8 HTTP/s | 30 ms per call |
| Recovery | 16 | 48 | 12 HTTP/s | 40 ms |

These are planned **HTTP arrivals**, including health probes where specified—not unique users, not all chats. The standard immediate burst intentionally exceeds the driver cap: it attempts only 64 HTTP requests and labels the remaining 128 `generator_dropped`. It does not test 192 simultaneous HTTP requests. Scheduled arrivals are not delayed and quietly queued by the driver when its cap is reached. No long-duration soak, distributed generator or production capacity sweep is included in v1.

## Reports and interpretation

Each run writes `backend/capacity-results/<host-clock-run-id>/report.html` and `report.json`. HTML has no external assets and can be opened offline. Generated reports are gitignored; preserve selected evidence explicitly. Host timestamps identify a run; they are not a trusted calendar/date source (this sandbox's clock differs from the conversation date).

Metrics include:

- Planned arrivals, actual HTTP attempts and driver-dropped arrivals.
- Useful validated replies, admission 503, same-user 429, upstream failures, invalid replies, transport errors and other HTTP errors.
- Useful-answer goodput and fraction, successful-answer p50/p95/p99, all-response latency, scheduled-to-useful latency and dispatch lag.
- Health-probe success and latency separately from useful chat service.
- Per-phase stub calls, attempted response statuses, formatting requests, stub response-preparation latency and connections already closed before the response. **A stub status 200 is not evidence of client receipt**; timeout scenarios intentionally prepare replies after the app has disconnected.
- Maximum simultaneous stub requests, CPU usage (microseconds), sampled RSS/heap (bytes), event-loop delay and client concurrency.
- Explicit pass/fail behavioural checks and sample records containing only synthetic actor numbers, statuses, counts and timings—not credentials, transcripts or response bodies.

A useful reply here means a validated response containing the exact synthetic marker and no actions. It is **not** an intelligence, safety, conversational-quality or tool-delivery evaluation. A phase with zero useful replies has `null` useful latency, not zero milliseconds. Fast errors must not improve a claimed successful-answer p95.

`CHECKS_PASSED_NOT_CAPACITY_CERTIFIED` means the behavioural assertions passed. It does not mean offered load was fully served, no admission rejections occurred, or a production SLO was met. Read the drops, rejection fraction and useful replies, not just the green checks.

The driver, stub, API and embedded database share one process. Resource results include PGlite/WASM, test traffic and stub work; do not use them to size a production replica. `/health` is liveness, not a full useful-service or database-readiness probe. This is not a PostgreSQL connection-pool, network/TLS, multi-replica, distributed quota, cross-region, real provider RPM/TPM or real speech benchmark. Per-slot synthetic deadlines do not add a new whole-workflow deadline to production.

## Windows / Microsoft Edge diagnostic

From `backend`:

```powershell
node scripts/capacity/serve-diagnostic.mjs
```

Open the printed `http://127.0.0.1:<port>/` in a **normal Edge tab**, not an embedded viewer. This static server needs Node but no installed npm dependencies, `.env`, database or Dove login. Ctrl+C stops it. It serves only that page on loopback with no API and no upload endpoint. The HTML can also be downloaded/opened directly for passive checks, but file/iframe restrictions can prevent microphone tests.

1. Inspect passive flags: recognition API, secure context, top-level context, synthesis presence and enumerated voice count. No microphone starts automatically.
2. Optionally read and tick the consent notice, click Start, then speak the displayed synthetic phrase. Stop, permission/error/end, or ten seconds ends the test.
3. Download the local JSON and share it if you want help diagnosing the result. It contains capability flags and event timings/counts; **no audio, transcript text, device IDs, full user-agent or account data**. No results are uploaded automatically.

The browser/vendor speech implementation **may send audio to a vendor service** after the explicit Start. The page cannot guarantee on-device recognition and does not request silent background capture. Use no personal information. Timing begins at the click and includes your own delay before speaking. `processLocally` property detection is only a hint, not proof of local processing. API absence, permission denial, network failures, no-speech and unsupported-language errors are distinguished where exposed. Final-result timestamps are separate from the end event.

The diagnostic cannot measure Dove's app dispatch, model thinking time or first audible response. Chromium mock-browser tests are not Windows/Edge measurements; your actual device result remains pending.

## Validation

```sh
# backend
npm run typecheck
npm run build
npm run capacity:typecheck
npx vitest run tests/capacity-harness.test.ts
npm test

# optional frontend browser behaviour smoke (mock recognition, no microphone)
cd ../frontend
npm ci --ignore-scripts
npx playwright install chromium
# Linux CI may additionally need: npx playwright install-deps chromium
node tests/capacityDiagnostic.browser.mjs
```

Validation observed during implementation: backend 607 tests / 46 files passed, including 8 new harness tests; backend build and both typechecks passed. Quick and standard harness profiles passed behavioural checks. Browser smoke at 390 and 1280 pixels passed consent/no-auto-start, final-without-onend cleanup, permission error, unsupported API, transcript-free export, no page-network requests, no overflow and zero page errors. No actual microphone, Windows machine or real speech service was used by these automated tests.

`npm ci` reported 9 dependency audit findings (5 moderate, 4 high) in the existing backend dependency tree. No package versions or lockfiles were changed by this tooling work; do not run a breaking `audit fix --force` as an unreviewed side task. Triage these separately before a future production release.

## Next scaling milestone

Use this harness to validate a separately reviewed shared-control implementation: atomic admission/reservations across replicas, provider/account-wide quota and cost reconciliation, explicit interactive/deep/speech lanes, workflow deadlines and circuit breakers, idempotent action handling and recovery. Verify real provider RPM/TPM/concurrency and deployment/database limits before sizing. Real upstream tests require a new explicit call/spend allowance; hosted load tests and new infrastructure need separate approval.
